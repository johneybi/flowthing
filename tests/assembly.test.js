import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCapability } from '../src/product/assembly/classifyCapabilities.js';
import { componentContracts } from '../src/product/assembly/componentContracts.js';
import { generateBlueprint } from '../src/product/assembly/generateBlueprint.js';
import { validateBlueprint } from '../src/product/assembly/validateBlueprint.js';
import { createInitialValues, getActionUpdate } from '../src/product/assembly/assemblyState.js';
import { clampValue, keyboardValue } from '../src/design-system/product/utils/range.js';

const makeSpec = (...capabilities) => ({ device: 'Device', capabilities });
const assemble = (spec) => generateBlueprint(spec);
const validateAssembly = (spec) => validateBlueprint(assemble(spec), spec);
const range = { id: 'temperature', type: 'range', min: 16, max: 30, step: 0.5, defaultValue: 22.5 };

test('numeric presentation is explicit and independent of device names and binding keys', () => {
  for (const [device, id] of [['Curtain', 'position'], ['커튼', '설정값'], ['Valve', 'travel']]) {
    for (const intent of [undefined, 'numeric-value', 'magnitude', 'level', 'position']) {
      const capability = { id, type: 'range', min: 0, max: 100,
        ...(intent ? { presentation: { intent } } : {}) };
      const spec = { device, capabilities: [capability] };
      const blueprint = assemble(spec);
      assert.equal(blueprint.sections[0].nodes[0].component, ['magnitude', 'position'].includes(intent) ? 'HorizontalSlider' : 'LinearSlider');
      assert.equal(validateBlueprint(blueprint, spec).ok, true);
    }
  }
});

test('presentation rejects malformed hints and cannot change trusted permissions or bounds', () => {
  for (const presentation of [null, 'position', {}, { intent: 'unknown' }, { intent: 'level', min: -100 }]) {
    assert.throws(() => assemble(makeSpec({ ...range, presentation })), /presentation/);
  }
  const spec = makeSpec({ ...range, presentation: { intent: 'position' } });
  const blueprint = assemble(spec);
  blueprint.sections[0].nodes[0].component = 'LinearSlider';
  assert.equal(validateBlueprint(blueprint, spec).ok, false);
  blueprint.sections[0].nodes[0].component = 'HorizontalSlider';
  blueprint.sections[0].nodes[0].props.max = 100;
  assert.equal(validateBlueprint(blueprint, spec).ok, false);
  for (const evidence of [{ readOnly: true }, { kind: 'sensor' }]) {
    const sensor = makeSpec({ ...range, ...evidence, presentation: { intent: 'position' } });
    const readonly = assemble(sensor);
    assert.equal(readonly.sections[0].nodes[0].component, 'Readout');
    assert.equal(validateBlueprint(readonly, sensor).ok, true);
    readonly.sections[0].nodes[0].component = 'HorizontalSlider';
    assert.equal(validateBlueprint(readonly, sensor).ok, false);
  }
});

test('invalid JSON shapes and strict field types are rejected before generation', () => {
  for (const value of [null, [], 42, 'device', {}, { capabilities: {} }, { capabilities: [null] }, { capabilities: [1] }, { device: {}, capabilities: [] }]) assert.throws(() => generateBlueprint(value), Error);
  assert.throws(() => assemble(makeSpec({ id: 'power', type: 'boolean', readOnly: 'true' })), /readOnly/);
  assert.throws(() => assemble(makeSpec({ id: 'mode', type: 'enum', options: false, values: ['auto', 'manual'] })), /options/);
});

test('missing, malformed and duplicate capability keys are rejected', () => {
  for (const capabilities of [[{}], [{ id: ' ' }], [{ id: 2 }], [{ id: 'power' }, { key: 'power' }], [{ id: 'power', label: {} }]]) assert.throws(() => assemble(makeSpec(...capabilities)));
});

test('read-only and sensor evidence fail closed despite writable hints', () => {
  assert.equal(classifyCapability({ cluster: 'TemperatureMeasurement', type: 'number', min: -20 }), 'Info');
  assert.equal(classifyCapability({ type: 'range', readOnly: true }), 'Info');
  assert.equal(classifyCapability({ type: ' ReadOnly ', unit: '%' }), 'Info');
  assert.equal(classifyCapability({ type: ' ONOFF ' }), 'Binary');
  const sensorSpec = makeSpec({ id: 'temperature', cluster: 'TemperatureMeasurement', type: 'number', min: -20, max: 80 });
  const node = assemble(sensorSpec).sections[0].nodes[0];
  assert.equal(node.component, 'Readout');
  assert.equal(node.pattern, 'Info');
  for (const capability of [
    { id: 't', type: 'number', kind: 'sensor', min: 0, max: 100 },
    { id: 't', type: 'number', cluster: 'LevelControl', matterCluster: 'TemperatureMeasurement', min: 0, max: 100 },
  ]) {
    const spec = makeSpec(capability);
    const blueprint = assemble(spec);
    assert.equal(blueprint.sections[0].nodes[0].component, 'Readout');
    assert.equal(blueprint.capabilities[0].readOnly, true);
    assert.equal(validateBlueprint(blueprint, spec).ok, true);
  }
});

test('normalization preserves name as the display label while keeping id as the binding', () => {
  const spec = makeSpec({ id: 'power', name: '거실 조명 전원', type: 'boolean' });
  const node = assemble(spec).sections[0].nodes[0];
  assert.equal(node.sourceCapability, 'power');
  assert.equal(node.props.valueKey, 'power');
  assert.equal(node.props.label, '거실 조명 전원');
});

test('options and values aliases normalize to one stable state contract', () => {
  const optionsSpec = makeSpec({ id: 'mode', type: 'enum', options: ['auto', 'manual'] });
  const valuesSpec = makeSpec({ id: 'mode', type: 'enum', values: ['auto', 'manual'] });
  assert.deepEqual(assemble(optionsSpec).sections, assemble(valuesSpec).sections);
  assert.equal(validateAssembly(valuesSpec).ok, true);
});

test('blueprint validation requires a separately trusted spec', () => {
  const spec = makeSpec(range);
  assert.equal(validateBlueprint(assemble(spec)).ok, false);
  assert.equal(validateBlueprint(assemble(spec), spec).ok, true);
});

test('numeric bounds, step and state options are enforced', () => {
  for (const invalid of [{ min: 30 }, { max: '30' }, { min: NaN }, { max: Infinity }, { min: -1e308, max: 1e308 }, { step: 0 }, { step: -1 }, { step: '0.5' }]) assert.throws(() => assemble(makeSpec({ ...range, ...invalid })));
  assert.ok(componentContracts.LinearSlider.validateProps({ min: -1e308, max: 1e308, step: 1 }, { min: -1e308, max: 1e308, step: 1 }).some((message) => message.includes('finite range width')));
  for (const options of [[], null, 'auto', [null], [{}], [{ value: 'a', label: {} }], ['auto', 'auto']]) {
    const spec = makeSpec({ id: 'mode', type: 'enum', options });
    if (Array.isArray(options) && options.length === 0) assert.equal(validateAssembly(spec).ok, false);
    else assert.throws(() => assemble(spec));
  }
});

test('state option labels must be renderable and match trusted choices', () => {
  const spec = makeSpec({ id: 'mode', type: 'enum', options: [{ value: 'safe', label: 'Safe' }] });
  const blueprint = assemble(spec);
  blueprint.sections[0].nodes[0].props.options[0].label = { toString: null };
  const validation = validateBlueprint(blueprint, spec);
  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((error) => error.code?.startsWith('SCHEMA_') && error.path.includes('options')));
});

test('schema, source bindings, bounds and permissions are checked against trusted input', () => {
  const spec = makeSpec(range);
  const mutations = [
    (blueprint) => { blueprint.schemaVersion = 'flowthing.blueprint.v999'; },
    (blueprint) => { blueprint.sections[0].nodes[0].props.valueKey = 'unknown'; },
    (blueprint) => { blueprint.sections[0].nodes[0].sourceCapability = 'unknown'; },
    (blueprint) => { blueprint.sections[0].nodes[0].props.max = 1000; },
    (blueprint) => { blueprint.sections[0].nodes[0].component = 'Readout'; },
  ];
  for (const mutate of mutations) {
    const blueprint = assemble(spec);
    mutate(blueprint);
    assert.equal(validateBlueprint(blueprint, spec).ok, false);
  }
});

test('malformed blueprint metadata and sections are rejected', () => {
  const spec = makeSpec(range);
  for (const mutate of [
    (blueprint) => { blueprint.device = 3; },
    (blueprint) => { blueprint.room = {}; },
    (blueprint) => { blueprint.sections = {}; },
    (blueprint) => { blueprint.sections[0].title = null; },
    (blueprint) => { blueprint.sections[0].nodes = [null]; },
    (blueprint) => { blueprint.sections[0].id = 'unknown'; },
  ]) {
    const blueprint = assemble(spec);
    mutate(blueprint);
    assert.equal(validateBlueprint(blueprint, spec).ok, false);
  }
});

test('arbitrary JSON metadata returns renderable errors instead of throwing', () => {
  const spec = makeSpec(range);
  const hostileValue = { toString: null };
  for (const mutate of [
    (blueprint) => { blueprint.schemaVersion = hostileValue; },
    (blueprint) => { blueprint.sections[0].id = hostileValue; },
    (blueprint) => { blueprint.sections[0].title = hostileValue; },
    (blueprint) => { blueprint.sections[0].nodes[0].id = hostileValue; },
    (blueprint) => { blueprint.sections[0].nodes[0].component = hostileValue; },
    (blueprint) => { blueprint.sections[0].nodes[0].sourceCapability = hostileValue; },
  ]) {
    const blueprint = assemble(spec);
    mutate(blueprint);
    let validation;
    assert.doesNotThrow(() => { validation = validateBlueprint(blueprint, spec); });
    assert.equal(validation.ok, false);
    assert.ok(validation.errors.every((error) => typeof error.message === 'string' && (error.nodeId === undefined || typeof error.nodeId === 'string')));
  }
});

test('unregistered, inherited, misplaced and duplicate nodes are blocked', () => {
  const spec = makeSpec(range);
  for (const component of ['Unknown', 'constructor', 'toString', '__proto__']) {
    const blueprint = assemble(spec);
    blueprint.sections[0].nodes[0].component = component;
    assert.equal(validateBlueprint(blueprint, spec).ok, false);
  }
  const misplaced = assemble(spec);
  misplaced.sections[0].id = 'status';
  assert.equal(validateBlueprint(misplaced, spec).ok, false);
  const duplicate = assemble(spec);
  duplicate.sections[0].nodes.push({ ...duplicate.sections[0].nodes[0], id: 'duplicate' });
  assert.equal(validateBlueprint(duplicate, spec).ok, false);
});

test('trusted spec, not blueprint capability copies, controls defaults and actions', () => {
  const spec = makeSpec(
    { id: 'position', type: 'range', min: 10, max: 90, defaultValue: 40 },
    { id: 'open', type: 'action', label: 'Open' },
    { id: 'close', type: 'action', label: 'Close' },
  );
  const blueprint = assemble(spec);
  blueprint.capabilities[0].defaultValue = 999;
  blueprint.capabilities[0].max = 999;
  assert.equal(validateBlueprint(blueprint, spec).ok, true);
  assert.equal(createInitialValues(blueprint, spec).position, 40);
  assert.deepEqual(getActionUpdate(blueprint, spec, 'open'), { position: 90 });
  assert.deepEqual(getActionUpdate(blueprint, spec, 'close'), { position: 10 });
});

test('initial state handles aliases, falsy values, clamping and structured info', () => {
  const spec = makeSpec(range, { key: 'power', type: 'boolean', defaultValue: false }, { id: 'mode', type: 'enum', values: [{ value: 0, label: 'Off' }, { value: 1, label: 'On' }] });
  assert.deepEqual(createInitialValues(assemble(spec), spec), { temperature: 22.5, power: false, mode: 0 });
  const clamped = makeSpec({ ...range, defaultValue: 100 });
  assert.equal(createInitialValues(assemble(clamped), clamped).temperature, 30);
  const fallback = makeSpec({ id: 'mode', type: 'enum', values: ['auto', 'manual'], defaultValue: 'bad' });
  assert.equal(createInitialValues(assemble(fallback), fallback).mode, 'auto');
  const info = makeSpec({ id: 'status', type: 'info', value: { online: true } });
  assert.deepEqual(createInitialValues(assemble(info), info), { status: '{"online":true}' });
});

test('commands require trusted action and an unambiguous trusted position', () => {
  const spec = makeSpec({ id: 'position', type: 'range' }, { id: 'openness', type: 'range' }, { id: 'open', type: 'action' });
  assert.deepEqual(getActionUpdate(assemble(spec), spec, 'open'), {});
  assert.deepEqual(getActionUpdate(assemble(spec), spec, 'pause'), {});
});

test('pure contracts carry selection, binding, permission and prop validation rules', () => {
  assert.equal(componentContracts.Readout.writable, false);
  assert.equal(componentContracts.LinearSlider.bindingProp, 'valueKey');
  assert.equal(typeof componentContracts.LinearSlider.validateProps, 'function');
});

test('range stepping preserves decimals, limits and keyboard behavior', () => {
  assert.equal(clampValue(0.30000000000000004, 0, 1, 0.1), 0.3);
  assert.equal(clampValue(22.7, 16, 30, 0.5), 22.5);
  assert.equal(clampValue(-100, 16, 30, 0.5), 16);
  assert.equal(keyboardValue('ArrowRight', 22.5, 16, 30, 0.5), 23);
  assert.equal(keyboardValue('Home', 22.5, 16, 30, 0.5), 16);
  assert.equal(keyboardValue('End', 22.5, 16, 30, 0.5), 30);
  assert.equal(keyboardValue('PageUp', 22.5, 16, 30, 0.5), 27.5);
  assert.equal(keyboardValue('Tab', 22.5, 16, 30, 0.5), null);
});
