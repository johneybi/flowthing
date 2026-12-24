import { componentSchemas } from './schemas.js';
import { isRecord } from './validateDeviceSpec.js';

export const CONTROL_PATTERNS = Object.freeze({ BINARY: 'Binary', LINEAR: 'Linear', STATE: 'State', ACTION: 'Action', INFO: 'Info' });

const finiteRangeErrors = (props, capability) => {
  const errors = [];
  if (!Number.isFinite(props.min) || !Number.isFinite(props.max) || props.min >= props.max || !Number.isFinite(props.max - props.min)) errors.push('Linear controls must have finite min lower than max and finite range width.');
  if (!Number.isFinite(props.step) || props.step <= 0) errors.push('Linear controls must have a positive finite step.');
  if (props.min !== (capability.min ?? 0) || props.max !== (capability.max ?? 100) || props.step !== (capability.step ?? 1)) errors.push('Linear bounds and step must match the trusted capability.');
  return errors;
};

const scalarTypes = new Set(['string', 'number', 'boolean']);
const parseOption = (option) => {
  const value = isRecord(option) ? option.value : option;
  const label = isRecord(option) ? option.label ?? value : value;
  const valueValid = scalarTypes.has(typeof value) && (typeof value !== 'number' || Number.isFinite(value));
  const labelValid = ['string', 'number'].includes(typeof label) && (typeof label !== 'number' || Number.isFinite(label));
  return { value, label, valid: valueValid && labelValid };
};

const stateErrors = (props, capability) => {
  if (!Array.isArray(props.options) || props.options.length === 0) return ['State controls require at least one option.'];
  const expected = capability.options ?? [];
  const errors = [];
  const actualChoices = props.options.map(parseOption);
  const expectedChoices = expected.map(parseOption);
  if (actualChoices.some((choice) => !choice.valid)) errors.push('State options require scalar values and text or finite numeric labels.');
  if (actualChoices.length !== expectedChoices.length || actualChoices.some((choice, index) => {
    const trusted = expectedChoices[index];
    return !trusted || choice.value !== trusted.value || choice.label !== trusted.label;
  })) errors.push('State option values and labels must match the trusted capability.');
  return errors;
};

const contract = (definition) => Object.freeze({ ...definition, propsSchema: componentSchemas[definition.id] });

export const componentContracts = Object.freeze({
  BinaryDeviceCard: contract({ id: 'BinaryDeviceCard', pattern: CONTROL_PATTERNS.BINARY, slots: ['summary'], writable: true, bindingProp: 'valueKey', suitableFor: ['power', 'onOff', 'switch'], description: 'Shows current on/off state and exposes one toggle action.', validateProps: () => [] }),
  HorizontalSlider: contract({ id: 'HorizontalSlider', pattern: CONTROL_PATTERNS.LINEAR, slots: ['primaryControl'], writable: true, bindingProp: 'valueKey', suitableFor: ['openLevel', 'position', 'openness', 'curtain'], description: 'Represents spatial position or openness on a horizontal axis.', validateProps: finiteRangeErrors }),
  LinearSlider: contract({ id: 'LinearSlider', pattern: CONTROL_PATTERNS.LINEAR, slots: ['primaryControl', 'secondaryControl'], writable: true, bindingProp: 'valueKey', suitableFor: ['brightness', 'volume', 'temperature', 'level'], description: 'Represents a continuous or stepped numeric control.', validateProps: finiteRangeErrors }),
  ChipGroup: contract({ id: 'ChipGroup', pattern: CONTROL_PATTERNS.STATE, slots: ['secondaryControl'], writable: true, bindingProp: 'valueKey', suitableFor: ['mode', 'fanMode', 'temperatureMode'], description: 'Represents mutually exclusive states.', validateProps: stateErrors }),
  ActionButton: contract({ id: 'ActionButton', pattern: CONTROL_PATTERNS.ACTION, slots: ['actions'], writable: true, bindingProp: 'actionKey', suitableFor: ['open', 'close', 'pause', 'start', 'stop', 'reset'], description: 'Runs one immediate command separated from state display.', validateProps: () => [] }),
  Readout: contract({ id: 'Readout', pattern: CONTROL_PATTERNS.INFO, slots: ['status'], writable: false, bindingProp: 'valueKey', suitableFor: ['measurement', 'sensor', 'currentTemperature'], description: 'Displays measured or read-only device information.', validateProps: () => [] }),
});

export const getComponentContract = (componentId) => Object.hasOwn(componentContracts, componentId) ? componentContracts[componentId] : undefined;

export const registryByPattern = Object.values(componentContracts).reduce((registry, entry) => {
  registry[entry.pattern] = [...(registry[entry.pattern] ?? []), entry];
  return registry;
}, {});

export const selectComponentId = (_deviceSpec, capability) => {
  if (capability.pattern === CONTROL_PATTERNS.BINARY) return 'BinaryDeviceCard';
  if (capability.pattern === CONTROL_PATTERNS.STATE) return 'ChipGroup';
  if (capability.pattern === CONTROL_PATTERNS.ACTION) return 'ActionButton';
  if (capability.pattern === CONTROL_PATTERNS.INFO) return 'Readout';
  // Presentation selects among numeric controls; it never grants write access.
  // Unspecified intent uses the generic control, independent of names or locale.
  return ['magnitude', 'position'].includes(capability.presentation?.intent) ? 'HorizontalSlider' : 'LinearSlider';
};
