import assert from 'node:assert/strict';
import test from 'node:test';
import { fromMatter, toSourceValue } from '../src/product/assembly/matter.js';
import { normalizeDeviceSpec } from '../src/product/assembly/validateDeviceSpec.js';
import { classifyCapabilities } from '../src/product/assembly/classifyCapabilities.js';
import { planSimulation } from '../src/product/assembly/deviceCommands.js';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { createCommandRuntime } from '../src/product/assembly/commandRuntime.js';

const raw = (...clusters) => ({
  deviceType: { id: 61000, name: 'Appliance' },
  endpoints: [{ endpointId: 17, clusters }],
});
const operation = (operationalState, commands = ['Start', 'Pause', 'Resume', 'Stop']) => ({
  clusterId: 96, clusterName: 'OperationalState', attributes: { operationalState }, commands,
});
const media = { clusterId: 1286, clusterName: 'MediaPlayback', attributes: { currentState: 0 }, commands: ['Pause', 'Stop'] };

test('generic state codes, advertised actions and missing room survive normalization', () => {
  for (const [code, value] of ['정지', '작동 중', '일시 정지', '오류'].entries()) {
    const input = raw(operation(code, ['Pause', 'Stop', 'Play', 'Unknown']));
    input.deviceName = 'LaundryWasher';
    const spec = fromMatter(input);
    assert.equal(Object.hasOwn(spec, 'room'), false);
    assert.equal(normalizeDeviceSpec(input).room, 'Unassigned');
    const [state, ...actions] = spec.capabilities;
    assert.equal(state.role, 'operationState');
    assert.equal(state.value, value);
    assert.deepEqual(actions.map(item => item.action), code === 3 ? [] : ['pause', 'stop']);
    assert.deepEqual(spec.sources[0].unboundCommands, code === 3 ? input.endpoints[0].clusters[0].commands : ['Play', 'Unknown']);
  }
  assert.equal(fromMatter({ ...raw(operation(0)), location: '  ' }).room, undefined);
  assert.equal(fromMatter({ ...raw(operation(0)), location: '  실내  ' }).room, '실내');
});

test('washer evidence is endpoint-local and independent of cluster order', () => {
  const input = raw(operation(1), { clusterId: 83, clusterName: 'LaundryWasherMode' });
  input.endpoints.push({ endpointId: 23, clusters: [operation(1)] });
  const roles = () => fromMatter(input).capabilities.filter(c => c.cluster === 'OperationalState' && !c.action)
    .map(c => [c.role, c.value]);
  assert.deepEqual(roles(), [['washerState', '세탁 중'], ['operationState', '작동 중']]);
  input.endpoints[0].clusters.reverse();
  input.endpoints[1].deviceType = { id: 0x0073, name: 'Appliance' };
  assert.deepEqual(roles(), [['washerState', '세탁 중'], ['washerState', '세탁 중']]);
});

test('missing, unknown, faulted and read-only states cannot grant local actions', () => {
  for (const cluster of [
    operation(99), { ...operation(0), attributes: {} }, { ...operation(0), readOnly: true },
    { ...operation(1), attributes: { operationalState: 1, operationalError: { errorStateID: 2 } } },
  ]) {
    const spec = fromMatter(raw(cluster, media));
    assert.ok(!spec.capabilities.some(c => c.cluster === 'OperationalState' && c.command));
    assert.deepEqual(spec.sources[0].unboundCommands, cluster.commands);
  }
});

test('operation and playback commands resolve independently even on a shared endpoint', () => {
  const group = classifyCapabilities(fromMatter(raw(media, operation(0))).capabilities);
  const state = group.find(c => c.role === 'operationState');
  const playback = group.find(c => c.role === 'playback');
  const values = { [state.id]: state.value, [playback.id]: playback.value };
  const invoke = (cluster, action) => {
    const cap = group.find(c => c.cluster === cluster && c.action === action);
    return planSimulation(cap, group, values).update;
  };
  for (const [action, value] of [['start', '작동 중'], ['pause', '일시 정지'], ['resume', '작동 중'], ['stop', '정지']]) {
    const update = invoke('OperationalState', action);
    assert.deepEqual(update, { [state.id]: value });
    Object.assign(values, update);
    assert.throws(() => invoke('OperationalState', action), { code: 'INVALID_STATE' });
  }
  assert.deepEqual(invoke('MediaPlayback', 'stop'), { [playback.id]: '정지' });
  const pause = group.find(c => c.cluster === 'OperationalState' && c.action === 'pause');
  const running = { [state.id]: '작동 중', [playback.id]: '재생 중' };
  for (const cluster of [undefined, 'Unknown']) {
    assert.throws(() => planSimulation({ ...pause, cluster }, group, running), { code: 'INVALID_TARGET' });
  }
  const washer = { ...state, id: 'another', role: 'washerState' };
  assert.throws(() => planSimulation(pause, [...group, washer], running), { code: 'INVALID_TARGET' });
  assert.throws(() => planSimulation(pause, group, { ...running, [state.id]: '세탁 중' }), { code: 'INVALID_STATE' });
  const start = group.find(c => c.action === 'start');
  const water = { id: 'setting', pattern: 'State', role: 'water', options: [20, 40] };
  assert.deepEqual(planSimulation(start, [...group, water], values).update, { [state.id]: '작동 중' });
  assert.throws(() => planSimulation(start, [washer, water], { [washer.id]: '정지' }), { code: 'INVALID_STATE' });
});

test('local dispatch and preflight agree on state transitions and toggle-only writes', async () => {
  const toggle = { clusterName: 'OnOff', clusterId: 6, attributes: { onOff: false }, commands: ['Toggle'] };
  const { spec, blueprint } = compileDeviceSpec(raw(operation(0), toggle));
  const runtime = createCommandRuntime({ trustedSpec: spec, blueprint });
  const state = spec.capabilities.find(c => c.role === 'operationState');
  const power = spec.capabilities.find(c => c.role === 'power');
  const setPower = value => runtime.dispatch({ type: 'set', capabilityId: power.id, value });
  assert.equal((await setPower(false)).status, 'failed');
  assert.equal((await setPower(true)).status, 'succeeded');
  assert.equal((await setPower(true)).status, 'failed');
  for (const [action, expected] of [['start', '작동 중'], ['pause', '일시 정지'], ['resume', '작동 중'], ['stop', '정지']]) {
    const capabilityId = spec.capabilities.find(c => c.action === action).id;
    const request = { type: 'invoke', capabilityId };
    assert.equal(runtime.disabledReason(capabilityId), '');
    const result = await runtime.dispatch(request);
    assert.equal(result.status, 'succeeded', result.message);
    assert.equal(result.values[state.id], expected);
    const blocked = runtime.disabledReason(capabilityId);
    assert.ok(blocked);
    assert.equal((await runtime.dispatch(request)).message, blocked);
    assert.equal(runtime.getValues()[state.id], expected);
  }
  runtime.dispose();
});

test('partial and entirely unsupported sources retain field and command diagnostics', () => {
  const custom = { clusterName: 'Unmapped', clusterId: 62000, attributes: { reading: 0 }, commands: ['Fetch'] };
  const partial = operation(1, ['Pause', 'Calibrate']);
  partial.attributes.Pause = false;
  const { sources, capabilities } = fromMatter(raw(partial, custom));
  assert.equal(capabilities.length, 2);
  assert.deepEqual(sources[0].unboundAttributes, ['Pause']);
  assert.deepEqual(sources[0].unboundCommands, ['Calibrate']);
  assert.deepEqual(sources[1].unboundAttributes, ['reading']);
  assert.deepEqual(sources[1].unboundCommands, ['Fetch']);
  assert.throws(() => fromMatter(raw(custom)), error => {
    assert.match(error.message, /Unmapped/);
    assert.match(error.message, /endpoints\[0\]\.clusters\[0\]\.attributes\.reading/);
    assert.match(error.message, /commands\[0\].*Fetch/);
    assert.deepEqual(error.sources[0].attributes, custom.attributes);
    return true;
  });
});

test('standard measurements preserve units and permissions alongside a toggle-only endpoint', () => {
  const input = raw(
    { clusterName: 'PressureMeasurement', clusterId: 1027, attributes: { measuredValue: 1013 } },
    { clusterName: 'FlowMeasurement', clusterId: 1028, attributes: { measuredValue: 32 } },
    { clusterName: 'IlluminanceMeasurement', clusterId: 1024, attributes: { measuredValue: 20001 } },
    { clusterName: 'BooleanState', clusterId: 69, attributes: { stateValue: false }, commands: ['Toggle'] },
    { clusterName: 'OccupancySensing', clusterId: 1030, attributes: { occupancy: 1 } },
    { clusterName: 'AirQuality', clusterId: 91, attributes: { airQuality: 1 } },
    { clusterName: 'OnOff', clusterId: 6, attributes: { onOff: false }, commands: ['Toggle'] },
  );
  const caps = classifyCapabilities(normalizeDeviceSpec(input).capabilities);
  const get = role => caps.find(c => c.role === role);
  for (const [role, value, unit] of [['pressure', 1013, 'hPa'], ['flow', 3.2, 'm³/h'], ['illuminance', 100, 'lx']]) {
    assert.equal(get(role).value, value);
    assert.equal(get(role).unit, unit);
    const source = input.endpoints[0].clusters.find(c => c.clusterName === get(role).cluster);
    assert.equal(toSourceValue(get(role), value), source.attributes.measuredValue);
  }
  assert.equal(get('booleanState').value, false);
  assert.equal(get('occupancy').value, true);
  assert.equal(get('airQuality').value, '좋음');
  assert.ok(caps.filter(c => c.role !== 'power').every(c => c.readOnly && c.pattern === 'Info'));
  assert.equal(get('power').pattern, 'Binary');
  assert.equal(get('power').write, 'Toggle');
});
