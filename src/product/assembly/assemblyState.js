import { normalizeDeviceSpec } from './validateDeviceSpec.js';
import { classifyCapabilities } from './classifyCapabilities.js';
import { validateBlueprint } from './validateBlueprint.js';
import { clampValue } from '../../design-system/product/utils/range.js';

const trustedCapabilities = (trustedSpec) => classifyCapabilities(normalizeDeviceSpec(trustedSpec).capabilities);

export const createInitialValues = (blueprint, trustedSpec) => {
  const validation = validateBlueprint(blueprint, trustedSpec);
  if (!validation.ok) throw new Error(validation.errors.map((error) => error.message).join('\n'));
  return Object.fromEntries(trustedCapabilities(trustedSpec).flatMap((capability) => {
  const key = capability.id;
  const observed = capability.value;
  if (blueprint.groups && observed == null && capability.defaultValue == null && capability.pattern !== 'Action') return [[key, null]];
  if (capability.pattern !== 'Action' && observed != null && typeof observed !== 'object') return [[key, observed]];
  if (capability.pattern === 'Linear') {
    const min = capability.min ?? 0;
    const max = capability.max ?? 100;
    return [[key, clampValue(capability.defaultValue ?? min + (max - min) / 2, min, max, capability.step ?? 1)]];
  }
  if (capability.pattern === 'Binary') return [[key, typeof capability.defaultValue === 'boolean' ? capability.defaultValue : true]];
  if (capability.pattern === 'State') {
    const options = (capability.options ?? []).map((option) => option.value ?? option);
    const preserve = Boolean(blueprint.groups) || options.includes(capability.defaultValue);
    return [[key, preserve ? capability.defaultValue : options[0]]];
  }
  if (capability.pattern === 'Info') {
    const value = capability.value ?? capability.defaultValue ?? '정보 없음';
    return [[key, typeof value === 'object' ? JSON.stringify(value) : value]];
  }
  return [];
  }));
};

// Only simulate a position command when its target is unambiguous.
export const getActionUpdate = (blueprint, trustedSpec, actionKey) => {
  if (!['open', 'close'].includes(actionKey)) return {};
  if (!validateBlueprint(blueprint, trustedSpec).ok) return {};
  const capabilities = trustedCapabilities(trustedSpec);
  if (!capabilities.some((capability) => capability.pattern === 'Action' && capability.id === actionKey)) return {};
  const positions = capabilities.filter((capability) => capability.pattern === 'Linear' && /^(openLevel|position|openness)$/i.test(capability.id));
  if (positions.length !== 1) return {};
  const position = positions[0];
  return { [position.id]: actionKey === 'open' ? position.max ?? 100 : position.min ?? 0 };
};
