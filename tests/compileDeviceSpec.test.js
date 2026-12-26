import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { toSourceValue } from '../src/product/assembly/matter.js';
import { createCommandRuntime } from '../src/product/assembly/commandRuntime.js';
import { keyboardValue } from '../src/design-system/product/utils/range.js';

const raw = id => JSON.parse(readFileSync(new URL(`../examples/matter/matter-${id}.json`, import.meta.url)));
const runtime = ({ spec, blueprint }) => createCommandRuntime({ trustedSpec: spec, blueprint });
const values = group => Object.fromEntries(group.capabilities.filter(c => c.pattern !== 'Action').map(c => [c.role, c.value]));
const change = (session, capability, value) => session.dispatch({ type: 'set', capabilityId: capability.id, value });

test('nine unmodified device files preserve units, zones and the original values on export', () => {
  for (const [id, kind, expected] of [
    [1, 'light', { brightness: 75, power: true }],
    [2, 'light', { brightness: 79, colorTemperature: 4000 }],
    [3, 'climate', { temperature: 21.5, coolTarget: 24, heatTarget: 20, mode: '냉방' }],
    [4, 'climate', { fanMode: '약풍', fanPercent: 50, temperature: 21, coolTarget: 24 }],
    [5, 'cover', { motion: '정지', position: 50, targetPosition: 50 }],
    [6, 'sensor', { temperature: 23.5, humidity: 45 }],
    ['speaker', 'speaker', { volume: 50, playback: '재생 중' }],
    ['refrigerator', 'fridge', { fridgeTarget: 3, temperature: 3 }],
    ['washer', 'washer', { water: 30, program: 0, washerState: '정지' }],
  ]) {
    const { spec, groups, blueprint, initial } = compileDeviceSpec(raw(id));
    assert.equal(groups[0].kind, kind);
    for (const [role, value] of Object.entries(expected)) assert.equal(values(groups[0])[role], value);
    const saved = JSON.parse(JSON.stringify({ spec, blueprint }));
    assert.deepEqual(compileDeviceSpec(saved.spec, saved.blueprint).initial, initial);
    assert.equal(groups.flatMap(g => g.capabilities).length, spec.capabilities.length);
  }
});

test('thermostat step is in hundredths, with measurements and inactive targets protected', async () => {
  const input = raw(3);
  Object.assign(input.endpoints[0].clusters[0].attributes, { setpointStep: 50, minCoolSetpointLimit: 1600 });
  const compiled = compileDeviceSpec(input);
  const session = runtime(compiled);
  const cap = role => compiled.spec.capabilities.find(c => c.role === role);
  const target = cap('coolTarget');
  assert.equal(target.step, 0.5);
  assert.equal(toSourceValue(target, 24.5), 2450);
  assert.equal((await change(session, target, 24.1)).code, 'INVALID_VALUE');
  assert.equal((await change(session, target, 24.5)).status, 'succeeded');
  assert.deepEqual(session.getValues(), { ...compiled.initial, [target.id]: 24.5 });
  for (const role of ['temperature', 'heatTarget']) assert.equal((await change(session, cap(role), 22)).code, 'READ_ONLY');
});

test('only the freezer target changes, including when endpoint and cluster order change', async () => {
  const source = raw('refrigerator');
  const before = compileDeviceSpec(source);
  source.endpoints.reverse().forEach(ep => ep.clusters.reverse());
  source.deviceName = 'Test';
  const compiled = compileDeviceSpec(source);
  assert.deepEqual(compiled.blueprint.groups, before.blueprint.groups);
  const freezer = compiled.groups.find(g => g.label === '냉동실');
  const target = freezer.capabilities.find(c => c.role === 'fridgeTarget');
  const session = runtime(compiled);
  assert.equal((await change(session, target, -19)).status, 'succeeded');
  assert.deepEqual(session.getValues(), { ...before.initial, [target.id]: -19 });
  const wrong = structuredClone(compiled.blueprint);
  wrong.groups.reverse();
  assert.throws(() => compileDeviceSpec(source, wrong), /Groups/);
});

test('measurement and unit evidence cannot be overridden by a layout or bounds', async () => {
  const compiled = compileDeviceSpec({ capabilities: [
    { id: 'rh', type: 'number', cluster: 'RelativeHumidityMeasurement', unit: '%', value: 45, defaultValue: 50 },
    { id: 'presence', type: 'boolean', matterCluster: 'OccupancySensing', value: false },
    { id: 'unknown', min: 0, max: 1, value: 0 },
  ] });
  const session = runtime(compiled);
  assert.deepEqual(session.getValues(), { rh: 45, presence: false, unknown: 0 });
  for (const cap of compiled.spec.capabilities) assert.equal((await change(session, cap, 1)).code, 'READ_ONLY');
  const { spec, blueprint } = compileDeviceSpec(raw(3));
  blueprint.sections.find(s => s.id === 'primaryControl').nodes[0].props.unit = '°F';
  assert.throws(() => compileDeviceSpec(spec, blueprint), /Unit/);
});

test('two endpoints with identical levels get different control semantics and independent values', async () => {
  const source = raw(1);
  source.endpoints[0].clusters[1].attributes.currentLevel = 127;
  source.endpoints.push({ ...raw('speaker').endpoints[0], endpointId: 2, deviceType: 'Speaker' });
  const compiled = compileDeviceSpec(source);
  const [light, speaker] = compiled.groups;
  assert.equal(values(light).brightness, 50);
  assert.equal(values(speaker).volume, 50);
  const session = runtime(compiled);
  const brightness = light.capabilities.find(c => c.role === 'brightness');
  await change(session, brightness, 80);
  assert.deepEqual(session.getValues(), { ...compiled.initial, [brightness.id]: 80 });
  const color = compileDeviceSpec(raw(2)).spec.capabilities.find(c => c.role === 'colorTemperature');
  assert.equal(toSourceValue(color, 4000), 250);
  assert.ok(toSourceValue(color, 3500) > 250);
  source.endpoints[0].clusters[1].commands = [];
  assert.equal(compileDeviceSpec(source).groups[0].capabilities.find(c => c.role === 'brightness').pattern, 'Info');
});

test('invalid or ambiguous sources fail before a session is created', () => {
  assert.throws(() => compileDeviceSpec({ ...raw(1), capabilities: [] }), /Ambiguous/);
  const source = raw(1);
  source.endpoints.push(source.endpoints[0]);
  assert.throws(() => compileDeviceSpec(source), /duplicate/i);
  assert.equal(keyboardValue('ArrowLeft', 10, 0, 10, 3), 9);
  assert.equal(keyboardValue('ArrowRight', 9, 0, 10, 3), 10);
});
