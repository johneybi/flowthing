import { blueprintSchema, schemaIssues, PRODUCT_BLUEPRINT_VERSION } from './schemas.js';
import { getComponentContract, selectComponentId, CONTROL_PATTERNS } from './componentContracts.js';
import { classifyCapabilities } from './classifyCapabilities.js';
import { isRecord, normalizeDeviceSpec } from './validateDeviceSpec.js';
import { legacyProductLayout } from './productLayout.js';
import { validateTasks } from './validateTasks.js';

const allowedSections = new Set(['summary', 'primaryControl', 'secondaryControl', 'actions', 'status']);

export const validateBlueprint = (blueprint, trustedSpec) => {
  const errors = [];
  const warnings = [];
  const result = () => ({ ok: errors.length === 0, errors, warnings });

  let normalizedSpec;
  try {
    normalizedSpec = normalizeDeviceSpec(trustedSpec);
  } catch (error) {
    const detail = error instanceof Error && typeof error.message === 'string' ? error.message : 'invalid trusted input';
    errors.push({ message: `A valid trusted device spec is required: ${detail}` });
    return result();
  }

  const structuralBlueprint = blueprintSchema.safeParse(blueprint);
  if (!structuralBlueprint.success) {
    errors.push(...schemaIssues(structuralBlueprint.error));
    return result();
  }
  if (blueprint.device !== normalizedSpec.device) errors.push({ message: 'Blueprint device must match the trusted device spec.' });
  if (blueprint.room !== normalizedSpec.room) errors.push({ message: 'Blueprint room must match the trusted device spec.' });

  const trustedCapabilities = classifyCapabilities(normalizedSpec.capabilities);
  if (blueprint.schemaVersion === PRODUCT_BLUEPRINT_VERSION) {
    try { errors.push(...validateTasks(blueprint.groups, trustedCapabilities)); }
    catch (error) { errors.push({ message: error.message }); }
  } else if (blueprint.groups) {
    try {
      const expected = legacyProductLayout(trustedCapabilities);
      if (expected.length !== blueprint.groups.length || expected.some((g, i) => {
        const saved = blueprint.groups[i];
        return g.id !== saved.id || g.label !== saved.label || g.kind !== saved.kind ||
          g.bindings.length !== saved.bindings.length || g.bindings.some((b, j) =>
            b.id !== saved.bindings[j].id || b.role !== saved.bindings[j].role);
      })) {
        errors.push({ message: 'Groups, roles and bindings must match the trusted device spec.' });
      }
    } catch (error) { errors.push({ message: error.message }); }
  }
  const capabilitiesByKey = new Map(trustedCapabilities.map((capability) => [capability.id, capability]));
  const boundCapabilities = new Set();
  const nodeIds = new Set();
  const sectionIds = new Set();
  const nodes = [];

  for (const [sectionIndex, section] of blueprint.sections.entries()) {
    if (!isRecord(section)) {
      errors.push({ message: 'Each section must be an object.' });
      continue;
    }
    const validSectionId = typeof section.id === 'string' && allowedSections.has(section.id);
    if (!validSectionId) errors.push({ message: 'Each section requires a recognized string id.' });
    if (typeof section.title !== 'string' || !section.title.trim()) errors.push({ message: validSectionId ? `Section ${section.id} requires a title.` : 'Each section requires a non-empty string title.' });
    if (!Array.isArray(section.nodes)) {
      errors.push({ message: validSectionId ? `Section ${section.id} must contain a nodes array.` : 'Each section must contain a nodes array.' });
      continue;
    }
    if (validSectionId && sectionIds.has(section.id)) errors.push({ message: `Duplicate section: ${section.id}.` });
    if (validSectionId) sectionIds.add(section.id);

    for (const [nodeIndex, node] of section.nodes.entries()) {
      if (!isRecord(node)) {
        errors.push({ message: 'Each node must be an object.' });
        continue;
      }
      nodes.push(node);
      const safeNodeId = typeof node.id === 'string' && node.id.trim() ? node.id : undefined;
      const fail = (message) => errors.push(safeNodeId ? { nodeId: safeNodeId, message } : { message });
      if (!safeNodeId) fail('Each node requires a non-empty string id.');
      if (safeNodeId && nodeIds.has(safeNodeId)) fail(`Duplicate node: ${safeNodeId}.`);
      if (safeNodeId) nodeIds.add(safeNodeId);
      let nodeMetadataValid = true;
      for (const field of ['component', 'pattern', 'slot', 'sourceCapability']) {
        if (typeof node[field] !== 'string' || !node[field].trim()) {
          fail(`${field} must be a non-empty string.`);
          nodeMetadataValid = false;
        }
      }
      if (!nodeMetadataValid) continue;

      const contract = getComponentContract(node.component);
      if (!contract) {
        fail(`${node.component} is not registered in the design system.`);
        continue;
      }
      if (contract.pattern !== node.pattern) fail(`${node.component} is registered for ${contract.pattern}, not ${node.pattern}.`);
      if (!contract.slots.includes(node.slot) || section.id !== node.slot) fail(`${node.component} is not allowed in the requested section and slot.`);
      if (!isRecord(node.props)) {
        fail(`${node.component} requires a props object.`);
        continue;
      }

      const capability = capabilitiesByKey.get(node.sourceCapability);
      if (!capability) {
        fail(`Unknown source capability: ${node.sourceCapability}.`);
        continue;
      }
      if (boundCapabilities.has(capability.id)) fail(`Capability ${capability.id} is bound more than once.`);
      boundCapabilities.add(capability.id);
      if (node.pattern !== capability.pattern) fail(`Node pattern must match trusted capability ${capability.id}.`);
      if (capability.pattern === CONTROL_PATTERNS.LINEAR && capability.presentation && node.component !== selectComponentId(normalizedSpec, capability)) fail('Numeric control must match the explicit presentation intent.');
      if (contract.writable && capability.pattern === CONTROL_PATTERNS.INFO) fail(`Read-only capability ${capability.id} cannot use a writable component.`);

      const props = node.props;
      const structural = contract.propsSchema.safeParse(props);
      if (!structural.success) {
        for (const issue of schemaIssues(structural.error, ['sections', sectionIndex, 'nodes', nodeIndex, 'props'])) errors.push({ ...issue, ...(safeNodeId ? { nodeId: safeNodeId } : {}) });
        continue;
      }
      if (props[contract.bindingProp] !== capability.id) fail(`${contract.bindingProp} must bind to trusted capability ${capability.id}.`);
      if (props.label !== capability.label) fail('Label must match the trusted capability.');
      if ((props.unit ?? '') !== (capability.unit ?? '') && ['Info', 'Linear'].includes(capability.pattern)) fail('Unit must match the trusted capability.');
      if (node.component === 'BinaryDeviceCard' && props.statusKey !== capability.id) fail(`statusKey must bind to trusted capability ${capability.id}.`);
      for (const message of contract.validateProps(props, capability)) fail(message);
    }
  }

  for (const capability of trustedCapabilities) {
    if (!boundCapabilities.has(capability.id)) errors.push({ message: `Trusted capability ${capability.id} is not represented in the blueprint.` });
  }
  if (!nodes.some((node) => node.slot === 'primaryControl')) warnings.push({ message: 'No primary control was generated. This device may be read-only or underspecified.' });
  return result();
};
