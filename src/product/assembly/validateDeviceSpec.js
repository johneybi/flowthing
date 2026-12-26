import { deviceSpecSchema, schemaIssues } from './schemas.js';
import { fromMatter, hueAndSaturation } from './matter.js';
export const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const getCapabilityKey = (capability) => capability?.id ?? capability?.name ?? capability?.key;

const readOnlyTypes = new Set(['measurement', 'sensor', 'readonly', 'info']);
const readOnlyClusters = new Set(['temperaturemeasurement', 'relativehumiditymeasurement', 'occupancysensing',
  'illuminancemeasurement', 'pressuremeasurement', 'flowmeasurement', 'booleanstate', 'airquality']);

const normalizedHint = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';

// Rehydrating a saved Matter manifest must not turn a report into a
// range merely because the classifier recognizes its cluster.
const colorWrites = new Map([
  ['currentHue', ['MoveToHue', hueAndSaturation]],
  ['currentSaturation', ['MoveToSaturation', hueAndSaturation]],
  ['colorTemperatureMireds', ['MoveToColorTemperature']],
]);

function permitsColorWrite(capability, sources) {
  const { source, write } = capability;
  if (!colorWrites.get(source.field)?.includes(write) || !Array.isArray(sources)) return false;
  const matches = sources.filter(s => s?.endpointId === source.endpointId && s?.clusterId === source.clusterId);
  const [cluster] = matches;
  return matches.length === 1 && cluster.cluster === 'ColorControl' && !cluster.readOnly && !cluster.readonly &&
    capability.type === 'range' && cluster.attributes?.[source.field] != null &&
    Array.isArray(cluster.commands) && cluster.commands.includes(write);
}

export const hasReadOnlyEvidence = (capability) => (
  capability?.role === 'colorMode' ||
  capability?.readOnly === true ||
  capability?.readonly === true ||
  [capability?.type, capability?.kind].some((value) => readOnlyTypes.has(normalizedHint(value))) ||
  [capability?.cluster, capability?.matterCluster].some(value => readOnlyClusters.has(normalizedHint(value)) || normalizedHint(value).endsWith('measurement'))
);

const inspectDeviceSpec = (spec) => {
  const errors = [];
  if (isRecord(spec) && ('endpoints' in spec || isRecord(spec.deviceType))) {
    if ('capabilities' in spec) return { errors: ['Ambiguous input: endpoints and capabilities cannot be combined.'], value: null };
    try { spec = fromMatter(spec); }
    catch (error) { return { errors: [error.message], value: null }; }
  }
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
    if (!hasReadOnlyEvidence(capability)) {
      for (const field of ['value', 'defaultValue']) {
        const value = capability[field];
        if (value != null && typeof value === 'object') errors.push(`${prefix}.${field} must be a scalar for a control.`);
      }
    }
    if (typeof key === 'string' && key.length > 150) errors.push(`${prefix} key is too long.`);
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
    if (capability.source?.cluster === 'ColorControl' && !hasReadOnlyEvidence(capability) &&
        !permitsColorWrite(capability, spec.sources)) {
      errors.push(`${prefix}.write requires a permitted ColorControl command on the same endpoint.`);
    }
    delete normalized.name;
    delete normalized.key;
    delete normalized.readonly;
    delete normalized.values;
    if (capability.readOnly !== undefined || capability.readonly !== undefined || hasReadOnlyEvidence(capability)) normalized.readOnly = hasReadOnlyEvidence(capability);
    if (Array.isArray(options)) normalized.options = options.map((option) => isRecord(option) ? { ...option } : option);
    return normalized;
  });

  return { errors, value: { ...spec, device: spec.device ?? spec.deviceType ?? 'Device', room: spec.room?.trim() || 'Unassigned', capabilities } };
};

export const validateDeviceSpec = (spec) => inspectDeviceSpec(spec).errors;

export const normalizeDeviceSpec = (spec) => {
  const result = inspectDeviceSpec(spec);
  if (result.errors.length) throw new Error(result.errors.join('\n'));
  return result.value;
};
