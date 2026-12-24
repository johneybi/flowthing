import { CONTROL_PATTERNS } from './componentContracts.js';
import { hasReadOnlyEvidence } from './validateDeviceSpec.js';

const linearTypes = new Set(['range', 'number', 'level', 'temperature']);
const binaryTypes = new Set(['boolean', 'binary', 'onoff', 'switch']);
const stateTypes = new Set(['enum', 'state', 'mode']);
const actionTypes = new Set(['action', 'command']);
const infoTypes = new Set(['measurement', 'sensor', 'readonly', 'info']);

const clusterPatternMap = {
  OnOff: CONTROL_PATTERNS.BINARY,
  LevelControl: CONTROL_PATTERNS.LINEAR,
  ColorControl: CONTROL_PATTERNS.LINEAR,
  WindowCovering: CONTROL_PATTERNS.LINEAR,
  Thermostat: CONTROL_PATTERNS.LINEAR,
  MediaPlayback: CONTROL_PATTERNS.ACTION,
  ModeSelect: CONTROL_PATTERNS.STATE,
  TemperatureMeasurement: CONTROL_PATTERNS.INFO,
};

export const classifyCapability = (capability) => {
  const typeHints = [capability.type, capability.kind].filter((value) => typeof value === 'string').map((value) => value.trim().toLowerCase());
  const clusterHints = [capability.cluster, capability.matterCluster].filter((value) => typeof value === 'string');
  const type = typeHints[0] ?? '';
  const clusterPatterns = clusterHints.filter((cluster) => Object.hasOwn(clusterPatternMap, cluster)).map((cluster) => clusterPatternMap[cluster]);
  const clusterPattern = clusterPatterns[0];

  // Read-only evidence always wins over writable type hints.
  if (hasReadOnlyEvidence(capability) || typeHints.some((hint) => infoTypes.has(hint)) || clusterPatterns.includes(CONTROL_PATTERNS.INFO)) return CONTROL_PATTERNS.INFO;

  if (binaryTypes.has(type)) return CONTROL_PATTERNS.BINARY;
  if (linearTypes.has(type)) return CONTROL_PATTERNS.LINEAR;
  if (stateTypes.has(type)) return CONTROL_PATTERNS.STATE;
  if (actionTypes.has(type)) return CONTROL_PATTERNS.ACTION;

  if (clusterPattern) return clusterPattern;

  if (Array.isArray(capability.options) || Array.isArray(capability.values)) {
    return CONTROL_PATTERNS.STATE;
  }

  if (
    typeof capability.min === 'number' ||
    typeof capability.max === 'number' ||
    capability.unit
  ) {
    return CONTROL_PATTERNS.LINEAR;
  }


  return CONTROL_PATTERNS.INFO;
};

export const classifyCapabilities = (capabilities = []) =>
  capabilities.map((capability) => ({
    ...capability,
    pattern: classifyCapability(capability),
  }));
