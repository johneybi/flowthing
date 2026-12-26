import { normalizeDeviceSpec } from './validateDeviceSpec.js';
import { classifyCapabilities } from './classifyCapabilities.js';
import { CONTROL_PATTERNS, selectComponentId } from './componentContracts.js';

import { BLUEPRINT_SCHEMA_VERSION, PRODUCT_BLUEPRINT_VERSION } from './schemas.js';
import { composeTasks } from './composeTasks.js';
export { BLUEPRINT_SCHEMA_VERSION } from './schemas.js';

const mapCapabilityToNode = (deviceSpec, capability) => {
  const key = capability.id;
  const label = capability.label || capability.id || capability.action || 'Capability';

  if (capability.pattern === CONTROL_PATTERNS.BINARY) {
    return {
      id: `${key}-binary`,
      slot: 'summary',
      pattern: CONTROL_PATTERNS.BINARY,
      component: selectComponentId(deviceSpec, capability),
      props: {
        valueKey: key,
        statusKey: key,
        label,
      },
      sourceCapability: key,
    };
  }

  if (capability.pattern === CONTROL_PATTERNS.LINEAR) {
    return {
      id: `${key}-linear`,
      slot: 'primaryControl',
      pattern: CONTROL_PATTERNS.LINEAR,
      component: selectComponentId(deviceSpec, capability),
      props: {
        valueKey: key,
        label,
        min: capability.min ?? 0,
        max: capability.max ?? 100,
        step: capability.step ?? 1,
        unit: capability.unit || '',
      },
      sourceCapability: key,
    };
  }

  if (capability.pattern === CONTROL_PATTERNS.STATE) {
    return {
      id: `${key}-state`,
      slot: 'secondaryControl',
      pattern: CONTROL_PATTERNS.STATE,
      component: selectComponentId(deviceSpec, capability),
      props: {
        valueKey: key,
        label,
        options: capability.options ?? [],
      },
      sourceCapability: key,
    };
  }

  if (capability.pattern === CONTROL_PATTERNS.ACTION) {
    return {
      id: `${key}-action`,
      slot: 'actions',
      pattern: CONTROL_PATTERNS.ACTION,
      component: selectComponentId(deviceSpec, capability),
      props: {
        actionKey: key,
        label,
      },
      sourceCapability: key,
    };
  }

  return {
    id: `${key}-info`,
    slot: 'status',
    pattern: CONTROL_PATTERNS.INFO,
    component: selectComponentId(deviceSpec, capability),
    props: {
      valueKey: key,
      label,
      unit: capability.unit || '',
    },
    sourceCapability: key,
  };
};

export const generateBlueprint = (deviceSpec, { product = false, preferences } = {}) => {
  const normalizedSpec = normalizeDeviceSpec(deviceSpec);
  const capabilities = classifyCapabilities(normalizedSpec.capabilities);
  const grouped = product || capabilities.some(capability => capability.groupId || capability.role);
  const nodes = capabilities.map((capability) => mapCapabilityToNode(normalizedSpec, capability));

  return {
    schemaVersion: grouped ? PRODUCT_BLUEPRINT_VERSION : BLUEPRINT_SCHEMA_VERSION,
    ...(grouped && { groups: composeTasks(capabilities, preferences) }),
    generator: 'rule-based-assembly',
    device: normalizedSpec.device,
    room: normalizedSpec.room,
    // This snapshot is explanatory metadata only. Validation and command/state
    // authority always come from a separately supplied trusted device spec.
    capabilities,
    sections: [
      {
        id: 'summary',
        title: 'Summary',
        nodes: nodes.filter((node) => node.slot === 'summary'),
      },
      {
        id: 'primaryControl',
        title: 'Primary Control',
        nodes: nodes.filter((node) => node.slot === 'primaryControl'),
      },
      {
        id: 'secondaryControl',
        title: 'State Controls',
        nodes: nodes.filter((node) => node.slot === 'secondaryControl'),
      },
      {
        id: 'actions',
        title: 'Actions',
        nodes: nodes.filter((node) => node.slot === 'actions'),
      },
      {
        id: 'status',
        title: 'Status',
        nodes: nodes.filter((node) => node.slot === 'status'),
      },
    ].filter((section) => section.nodes.length > 0),
  };
};
