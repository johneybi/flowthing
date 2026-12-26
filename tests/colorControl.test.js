import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { createCommandRuntime } from '../src/product/assembly/commandRuntime.js';
import { fromMatter, nextColorTemperature, toSourceValue } from '../src/product/assembly/matter.js';

const pair = 'MoveToHueAndSaturation';
const color = (attributes, commands = [pair]) => ({
  clusterId: 768, clusterName: 'ColorControl', attributes, commands,
});
const source = (...clusters) => ({
  deviceType: { name: 'Unknown', id: 55000 },
  endpoints: clusters.map((cluster, index) => ({ endpointId: 41 + index, clusters: [cluster] })),
});
const channels = { currentHue: 0, currentSaturation: 204 };
const white = { colorTemperatureMireds: 250, colorTempPhysicalMinMireds: 153, colorTempPhysicalMaxMireds: 455 };
const set = (session, target, value) => session.dispatch({ type: 'set', capabilityId: target.id, value });
const runtime = ({ spec, blueprint }, adapter) => createCommandRuntime({ trustedSpec: spec, blueprint, adapter });
const role = (compiled, name, endpoint = 41) => compiled.spec.capabilities.find(c =>
  c.source.endpointId === endpoint && c.role === name);

test('reported mode is read-only and independent of the available channels and temperature', async () => {
  for (const [code, label] of ['색상·채도', 'XY 좌표', '색온도'].entries()) {
    const compiled = compileDeviceSpec(source(color({ colorMode: code, ...channels, ...white }, [pair, 'MoveToColorTemperature'])));
    const mode = role(compiled, 'colorMode');
    assert.equal(compiled.initial[mode.id], label);
    assert.equal(toSourceValue(mode, label), code);
    assert.equal((await set(runtime(compiled), mode, 0)).code, 'READ_ONLY');
    assert.equal(role(compiled, 'hue').value, 0);
    assert.equal(role(compiled, 'saturation').value, 80);
    assert.equal(role(compiled, 'colorTemperature').value, 4000);
    assert.deepEqual(compiled.mapping.sources[0].unboundAttributes, []);
    assert.deepEqual(compiled.mapping.sources[0].unboundCommands, []);
    assert.equal(compiled.mapping.controls.find(c => c.role === 'colorMode').permission, 'read-only');
    assert.deepEqual(compileDeviceSpec(JSON.parse(JSON.stringify(compiled.spec)), compiled.blueprint).initial, compiled.initial);
  }
  const absent = compileDeviceSpec(source(color(channels)));
  assert.equal(role(absent, 'colorMode'), undefined);
  const unknown = compileDeviceSpec(source(color({ colorMode: 87 })));
  assert.match(role(unknown, 'colorMode').value, /87/);
  assert.ok(unknown.mapping.notices.some(n => n.includes('colorMode')));
});

test('one compound write preserves the exact partner and uses the latest acknowledged endpoint state', async () => {
  const input = source(color(channels), color({ currentHue: 254, currentSaturation: 0 }));
  input.nodeId = 'node';
  input.endpoints.reverse();
  const compiled = compileDeviceSpec(input);
  const hue = role(compiled, 'hue'), saturation = role(compiled, 'saturation');
  const calls = [];
  const session = runtime(compiled, { executeCompound(payload, { signal }) {
    assert.equal(signal.aborted, false);
    calls.push(payload);
  } });
  const first = await set(session, hue, 180);
  assert.equal(first.status, 'succeeded', first.message);
  assert.deepEqual(calls[0].matter, { nodeId: 'node', endpointId: 41, clusterId: 768, command: pair,
    args: { hue: 127, saturation: 204 } });
  assert.deepEqual(calls[0].update, { [hue.id]: 180, [saturation.id]: 80 });
  assert.equal((await set(session, saturation, 0)).status, 'succeeded');
  assert.deepEqual(calls[1].matter.args, { hue: 127, saturation: 0 });
  assert.equal((await set(session, hue, 360)).status, 'succeeded');
  assert.deepEqual(calls[2].matter.args, { hue: 254, saturation: 0 });
  assert.equal(session.getValues()[role(compiled, 'hue', 42).id], 360);
  assert.equal((await set(session, saturation, 101)).code, 'INVALID_VALUE');
  assert.equal((await set(session, hue, -1)).code, 'INVALID_VALUE');
  assert.equal(calls.length, 3);
});

test('missing, invalid, locked or cross-endpoint channels cannot complete a pair', async () => {
  for (const value of [undefined, null, false, 255, -1, 2.5, '0']) {
    const a = value === undefined ? { currentHue: 0 } : { currentHue: 0, currentSaturation: value };
    const compiled = compileDeviceSpec(source(color(a), color({ currentSaturation: 0 })));
    assert.ok(compiled.spec.capabilities.every(c => c.readOnly && !c.write));
    assert.ok(compiled.mapping.sources.every(s => s.unboundCommands.includes(pair)));
    assert.ok(compiled.mapping.notices.some(n => n.includes(pair)));
    if (value !== undefined) assert.equal(compiled.initial[role(compiled, 'saturation').id], null);
    assert.equal((await set(runtime(compiled), role(compiled, 'hue'), 20)).code, 'READ_ONLY');
  }
  for (const scope of [input => input, input => input.endpoints[0], input => input.endpoints[0].clusters[0]]) {
    const input = source(color(channels));
    scope(input).readonly = true;
    const compiled = compileDeviceSpec(input);
    assert.ok(compiled.spec.capabilities.every(c => c.readOnly));
    assert.equal(compiled.mapping.sources[0].coverage.find(c => c.command === pair).status, 'read-only');
    assert.equal((await set(runtime(compiled), role(compiled, 'saturation'), 30)).code, 'READ_ONLY');
  }
});

test('unavailable power and a missing, invalid or reassigned partner fail preflight', async () => {
  for (const onOff of [false, null]) {
    const input = source(color(channels));
    input.endpoints[0].clusters.push({ clusterId: 6, clusterName: 'OnOff', attributes: { onOff }, commands: ['On', 'Off'] });
    const compiled = compileDeviceSpec(input);
    const hue = role(compiled, 'hue');
    const session = runtime(compiled);
    assert.ok(session.disabledReason(hue.id));
    assert.equal((await set(session, hue, 24)).code, 'POWER_REQUIRED');
  }
  for (const alter of [
    sat => { delete sat.value; sat.defaultValue = 0; },
    sat => { sat.groupId = 'other'; },
    sat => { sat.readOnly = true; },
    sat => { sat.value = 105; },
  ]) {
    const spec = fromMatter(source(color(channels)));
    alter(spec.capabilities.find(c => c.role === 'saturation'));
    const compiled = compileDeviceSpec(spec);
    const hue = role(compiled, 'hue');
    const session = runtime(compiled);
    assert.ok(session.disabledReason(hue.id));
    assert.equal((await set(session, hue, 24)).status, 'failed');
  }
});

test('compound preflight blocks scalar transports and fails without mutating confirmed values', async () => {
  const compiled = compileDeviceSpec(source(color(channels)));
  const hue = role(compiled, 'hue');
  let calls = 0;
  const scalar = runtime(compiled, { execute() { calls++; } });
  assert.ok(scalar.disabledReason(hue.id));
  assert.equal((await set(scalar, hue, 60)).code, 'UNSUPPORTED_COMMAND');
  assert.equal(calls, 0);
  const denied = runtime(compiled, { executeCompound() { calls++; throw Error('declined'); } });
  assert.equal((await set(denied, hue, 60)).status, 'failed');
  assert.equal(calls, 1);
  assert.deepEqual(denied.getValues(), compiled.initial);
  const altered = structuredClone(compiled.spec);
  altered.sources[0].commands = [];
  assert.throws(() => compileDeviceSpec(altered), /ColorControl/);
});

test('single commands require explicit permission and do not require a second channel', async () => {
  const compiled = compileDeviceSpec(source(color(channels, ['MoveToHue'])));
  const calls = [];
  const session = runtime(compiled, { execute(payload) { calls.push(payload); } });
  assert.equal((await set(session, role(compiled, 'hue'), 180)).status, 'succeeded');
  assert.deepEqual(calls[0].matter.args, { hue: 127 });
  assert.equal((await set(session, role(compiled, 'saturation'), 40)).code, 'READ_ONLY');
  assert.equal(calls.length, 1);
});

test('a compound write waits for a single acknowledgement before committing either channel', async () => {
  const compiled = compileDeviceSpec(source(color({ ...channels, colorMode: 2 })));
  const hue = role(compiled, 'hue'), saturation = role(compiled, 'saturation');
  let accept;
  const session = runtime(compiled, { executeCompound: () => new Promise(resolve => { accept = resolve; }) });
  const pending = set(session, hue, 180);
  await Promise.resolve();
  assert.deepEqual(session.getValues(), compiled.initial);
  assert.equal((await set(session, saturation, 60)).code, 'BUSY');
  accept();
  assert.equal((await pending).status, 'succeeded');
  assert.deepEqual(session.getValues(), { ...compiled.initial, [hue.id]: 180 });
  const preview = runtime(compiled);
  assert.equal((await set(preview, hue, 180)).values[role(compiled, 'colorMode').id], '색상·채도');
});

test('temperature requests use physical steps and commit only representable kelvin values', async () => {
  const compiled = compileDeviceSpec(source(color({ ...white, colorMode: 0 }, ['MoveToColorTemperature'])));
  const target = role(compiled, 'colorTemperature');
  const session = runtime(compiled);
  assert.equal(toSourceValue(target, 3999), 250);
  assert.equal((await set(session, target, 3999)).status, 'failed');
  assert.deepEqual(session.getValues(), compiled.initial);
  const writes = [];
  const external = runtime(compiled, { execute: payload => writes.push(payload) });
  assert.equal((await set(external, target, 3999)).status, 'failed');
  assert.equal((await set(external, target, 3985)).status, 'succeeded');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].matter.args, { colorTemperatureMireds: 251 });
  assert.deepEqual(writes[0].update, { [target.id]: 3984 });
  assert.equal(nextColorTemperature(target, 4000, -1), 3984);
  assert.equal(nextColorTemperature(target, 4000, 1), 4016);
  assert.equal(nextColorTemperature(target, target.min, -1), target.min);
  assert.equal(nextColorTemperature(target, target.max, 1), target.max);
  const event = await set(session, target, 3985);
  assert.equal(event.status, 'succeeded', event.message);
  assert.equal(event.values[target.id], 3984);
  assert.equal(event.values[role(compiled, 'colorMode').id], '색온도');
  for (let raw = target.rawMin; raw <= target.rawMax; raw++) {
    assert.equal(toSourceValue(target, Math.round(1e6 / raw)), raw);
  }
  const [precise] = fromMatter(source(color({ colorTemperatureMireds: 3011 }, []))).capabilities;
  assert.equal(toSourceValue(precise, precise.value), 3011);
});

test('coverage distinguishes equivalent commands and metadata from missing user controls', () => {
  const input = source(color({ ...channels, currentX: 2700, featureMap: 1 }, [pair, 'MoveToColor']));
  input.endpoints[0].clusters.unshift({ clusterId: 6, clusterName: 'OnOff',
    attributes: { onOff: true }, commands: ['Toggle', 'Off', 'On'] });
  const { mapping, spec } = compileDeviceSpec(input);
  const [power, light] = mapping.sources;
  assert.equal(power.coverage.find(c => c.command === 'Toggle').status, 'equivalent');
  assert.equal(light.coverage.find(c => c.field === 'featureMap').status, 'metadata');
  assert.equal(light.coverage.find(c => c.command === pair).capabilityIds.length, 2);
  assert.deepEqual(light.unboundAttributes, ['currentX']);
  assert.deepEqual(light.unboundCommands, ['MoveToColor']);
  for (const notices of [spec.notices, mapping.notices]) {
    assert.ok(notices.some(n => n.includes('MoveToColor')));
    assert.ok(notices.some(n => n.includes('currentX')));
    assert.ok(notices.every(n => !/Toggle|featureMap|MoveToHueAndSaturation/.test(n)));
  }
});

test('saved source coverage reports a control removed between mapping and layout', () => {
  const spec = fromMatter(source(color(channels)));
  spec.capabilities = spec.capabilities.filter(c => c.role !== 'saturation');
  const compiled = compileDeviceSpec(spec);
  assert.ok(compiled.mapping.notices.some(n => n.includes(pair)));
  assert.ok(compiled.mapping.notices.some(n => n.includes('currentSaturation')));
  assert.ok(runtime(compiled).disabledReason(role(compiled, 'hue').id));
});
