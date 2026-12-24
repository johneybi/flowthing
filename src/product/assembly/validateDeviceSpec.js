import { deviceSpecSchema, schemaIssues } from './schemas.js';
export const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const getCapabilityKey = (capability) => capability?.id ?? capability?.name ?? capability?.key;

const readOnlyTypes = new Set(['measurement', 'sensor', 'readonly', 'info']);
const readOnlyClusters = new Set(['TemperatureMeasurement']);

const normalizedHint = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';

export const hasReadOnlyEvidence = (capability) => (
  capability?.readOnly === true ||
  capability?.readonly === true ||
  [capability?.type, capability?.kind].some((value) => readOnlyTypes.has(normalizedHint(value))) ||
  [capability?.cluster, capability?.matterCluster].some((value) => readOnlyClusters.has(value))
);

const inspectDeviceSpec = (spec) => {
  const errors = [];
  const structural = deviceSpecSchema.safeParse(spec);
  if (!structural.success) return {
    errors: schemaIssues(structural.error).map(issue => `${issue.path || 'spec'}: ${issue.message}`),
    value: null,
  };
  spec = structural.data;

  const keys = new Set();
  const capabilities = spec.capabilities.map((capability, index) => {
    const prefix = `capabilities[${index}]`;
    if (!isRecord(capability)) {
      errors.push(`${prefix} must be an object.`);
      return capability;
    }
    const key = getCapabilityKey(capability);
    if (typeof key !== 'string' || !key.trim()) errors.push(`${prefix} requires a non-empty id, name, or key.`);
    else if (keys.has(key)) errors.push(`${prefix} has duplicate key: ${key}.`);
    else keys.add(key);
    if (capability.readOnly !== undefined && capability.readonly !== undefined && capability.readOnly !== capability.readonly) errors.push(`${prefix}.readOnly and ${prefix}.readonly conflict.`);
    const effectiveMin = capability.min ?? 0;
    const effectiveMax = capability.max ?? 100;
    if ((capability.min !== undefined || capability.max !== undefined) && Number.isFinite(effectiveMin) && Number.isFinite(effectiveMax)) {
      if (effectiveMin >= effectiveMax) errors.push(`${prefix}.min must be lower than max.`);
      else if (!Number.isFinite(effectiveMax - effectiveMin)) errors.push(`${prefix} range width must be finite.`);
    }
    const choices = capability.options ?? capability.values;
    if (choices) {
      const values = choices.map(option => isRecord(option) ? option.value : option);
      if (new Set(values).size !== values.length) errors.push(`${prefix} option values must be unique.`);
    }
    if (capability.options !== undefined && capability.values !== undefined) errors.push(`${prefix} must use either options or values, not both.`);

    const options = capability.options ?? capability.values;
    const normalized = { ...capability, id: key, label: capability.label || capability.name || key };
    delete normalized.name;
    delete normalized.key;
    delete normalized.readonly;
    delete normalized.values;
    if (capability.readOnly !== undefined || capability.readonly !== undefined || hasReadOnlyEvidence(capability)) normalized.readOnly = hasReadOnlyEvidence(capability);
    if (Array.isArray(options)) normalized.options = options.map((option) => isRecord(option) ? { ...option } : option);
    return normalized;
  });

  return { errors, value: { ...spec, device: spec.device ?? spec.deviceType ?? 'Device', room: spec.room ?? 'Unassigned', capabilities } };
};

export const validateDeviceSpec = (spec) => inspectDeviceSpec(spec).errors;

export const normalizeDeviceSpec = (spec) => {
  const result = inspectDeviceSpec(spec);
  if (result.errors.length) throw new Error(result.errors.join('\n'));
  return result.value;
};
