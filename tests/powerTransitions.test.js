import assert from 'node:assert/strict';
import test from 'node:test';
import { createCommandRuntime } from '../src/product/assembly/commandRuntime.js';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';

const session = (capabilities, options = {}) => {
  const { spec, blueprint } = compileDeviceSpec({ device: 'Fixture', capabilities });
  return createCommandRuntime({ trustedSpec: spec, blueprint, ...options });
};
const power = value => ({ id: 'supply', role: 'power', type: 'switch', value });
const reading = (id, value, role = 'other') => ({ id, type: 'sensor', role, value });
const simulate = action => ({ id: action, type: 'action', command: { operation: 'simulate', action } });
const set = (capabilityId, value) => ({ type: 'set', capabilityId, value });
const invoke = capabilityId => ({ type: 'invoke', capabilityId });
const run = async (runtime, command) => {
  assert.equal(runtime.disabledReason(command.capabilityId), '');
  const result = await runtime.dispatch(command);
  assert.equal(result.status, 'succeeded', result.message);
  return result.values;
};
const blocked = async (runtime, command, code) => {
  const reason = runtime.disabledReason(command.capabilityId);
  assert.ok(reason);
  const before = runtime.getValues();
  const stale = runtime.getStaleIds();
  const result = await runtime.dispatch(command);
  assert.equal(result.code, code);
  assert.equal(result.message, reason);
  assert.deepEqual(runtime.getValues(), before);
  assert.deepEqual(runtime.getStaleIds(), stale);
};

test('initially off and switched off retain endpoint readings, settings and confirmed alerts across repower', async () => {
  for (const on of [false, true]) {
    const runtime = session([
      power(on), reading('watts', 42), reading('sample', 0), reading('humidity', 51, 'humidity'),
      reading('setpoint', 60, 'humidityTarget'), reading('warning', true, 'alarm'),
      reading('fault', '오류', 'operationState'), { ...reading('missing', null), type: 'measurement' },
      { id: 'timer', type: 'range', value: 15, requiresPower: false },
      { ...reading('independent', 18), requiresPower: false },
      { ...power(true), id: 'supply2', groupId: 'b' },
      { ...reading('outside', 22), groupId: 'b' },
      { id: 'slider', groupId: 'b', type: 'range', value: 11, requiresPower: true },
    ]);
    const initial = runtime.getValues();
    if (on) {
      assert.deepEqual(runtime.getStaleIds(), []);
      await run(runtime, set('supply', false));
    }
    const stale = ['watts', 'sample', 'humidity'];
    runtime.getStaleIds().push('outside');
    assert.deepEqual(runtime.getStaleIds(), stale);
    assert.deepEqual(runtime.getValues(), { ...initial, supply: false });
    await run(runtime, set('timer', 20));
    await run(runtime, set('slider', 45));
    await run(runtime, set('supply', true));
    assert.deepEqual(runtime.getValues(), { ...initial, supply: true, timer: 20, slider: 45 });
    assert.deepEqual(runtime.getStaleIds(), stale);
  }
});

test('confirmed alarms survive power loss until an explicitly supported reset', async () => {
  const runtime = session([
    power(true), reading('warning', true, 'alarm'), reading('door', false, 'door'),
    { ...simulate('reset'), requiresPower: false },
  ]);
  await run(runtime, set('supply', false));
  assert.equal(runtime.getValues().warning, true);
  assert.deepEqual(runtime.getStaleIds(), ['door']);
  assert.equal((await run(runtime, invoke('reset'))).warning, false);
  await run(runtime, set('supply', true));
  assert.deepEqual(runtime.getStaleIds(), ['door']);
});

test('a rejected power write preserves observations and an acknowledgement cannot simulate a fresh cycle', async () => {
  let rejected = true;
  const runtime = session([power(true), reading('track', '재생 중', 'playback'), simulate('play')], {
    adapter: { execute: async () => { if (rejected) throw Error('Rejected'); } },
  });
  const result = await runtime.dispatch(set('supply', false));
  assert.equal(result.status, 'failed');
  assert.deepEqual(runtime.getValues(), { supply: true, track: '재생 중' });
  assert.deepEqual(runtime.getStaleIds(), []);
  rejected = false;
  await run(runtime, set('supply', false));
  await run(runtime, set('supply', true));
  assert.deepEqual(runtime.getStaleIds(), ['track']);
  await blocked(runtime, invoke('play'), 'UNSUPPORTED_ACTION');
});

test('a stale cycle cannot grant a missing start action or turn a noop into an observation', async () => {
  const runtime = session([
    power(false), reading('phase', '일시 정지', 'operationState'), simulate('resume'), simulate('stop'),
    { id: 'start', type: 'action', command: { operation: 'noop' } },
  ]);
  await run(runtime, set('supply', true));
  await run(runtime, invoke('start'));
  await blocked(runtime, invoke('resume'), 'INVALID_STATE');
  await blocked(runtime, invoke('stop'), 'INVALID_STATE');
  assert.deepEqual(runtime.getStaleIds(), ['phase']);
});

test('only explicit off support permits writes, including mapped targets and Matter levels', async () => {
  const runtime = session([
    power(false), { id: 'speed', type: 'range', value: 23 },
    { id: 'mode', type: 'enum', options: ['a', 'b'], value: 'b' },
    { id: 'switch', type: 'boolean', value: false },
    { id: 'raise', type: 'action', requiresPower: false, command: { operation: 'setMaximum', targetCapability: 'speed' } },
    { id: 'setting', type: 'range', value: 40, requiresPower: false },
    { id: 'unrelated', groupId: 'b', type: 'range', value: 10 },
    { id: 'dependent', groupId: 'b', type: 'range', value: 20, requiresPower: true },
  ]);
  for (const command of [set('speed', 15), set('mode', 'a'), set('switch', true), invoke('raise'), set('dependent', 30)]) {
    await blocked(runtime, command, 'POWER_REQUIRED');
  }
  await run(runtime, set('setting', 25));
  await run(runtime, set('unrelated', 5));
  await run(runtime, set('supply', true));
  await run(runtime, invoke('raise'));

  const { spec, blueprint } = compileDeviceSpec({
    deviceType: { id: 61000, name: 'Fixture' },
    endpoints: [{ endpointId: 32, clusters: [
      { clusterId: 6, clusterName: 'OnOff', attributes: { onOff: false }, commands: ['On', 'Off'] },
      { clusterId: 8, clusterName: 'LevelControl', attributes: { currentLevel: 127 }, commands: ['MoveToLevel'] },
      { clusterId: 1026, clusterName: 'TemperatureMeasurement', attributes: { measuredValue: 2200 } },
    ] }],
  });
  const matter = createCommandRuntime({ blueprint, trustedSpec: spec });
  const id = cluster => spec.capabilities.find(c => c.cluster === cluster).id;
  assert.deepEqual(matter.getStaleIds(), [id('TemperatureMeasurement')]);
  await blocked(matter, set(id('LevelControl'), 75), 'POWER_REQUIRED');
  await run(matter, set(id('OnOff'), true));
  await run(matter, set(id('LevelControl'), 75));
  assert.deepEqual(matter.getStaleIds(), [id('TemperatureMeasurement')]);
});

test('only a new modeled start clears stale operation evidence and authorizes another cycle', async () => {
  for (const [role, running, start] of [
    ['operationState', '작동 중', 'start'], ['washerState', '세탁 중', 'start'], ['playback', '재생 중', 'play'],
  ]) {
    const runtime = session([
      power(true), reading('phase', running, role), reading('remaining', 27),
      ...[start, 'pause', 'stop', 'resume'].map(simulate),
    ]);
    await run(runtime, set('supply', false));
    await blocked(runtime, invoke(start), 'POWER_REQUIRED');
    await run(runtime, set('supply', true));
    assert.equal(runtime.getValues().phase, running);
    for (const name of ['pause', 'stop']) await blocked(runtime, invoke(name), 'INVALID_STATE');
    assert.deepEqual(runtime.getStaleIds(), ['phase', 'remaining']);
    await run(runtime, invoke(start));
    assert.deepEqual(runtime.getStaleIds(), ['remaining']);
    await run(runtime, invoke('pause'));
    await run(runtime, set('supply', false));
    await run(runtime, set('supply', true));
    if (start === 'start') await blocked(runtime, invoke('resume'), 'INVALID_STATE');
    await blocked(runtime, invoke('stop'), 'INVALID_STATE');
    assert.equal(runtime.getValues().phase, '일시 정지');
    assert.equal((await run(runtime, invoke(start))).phase, running);
    await run(runtime, invoke('stop'));
  }
});

test('repower allows correcting a washer setting without manufacturing an idle observation or clearing faults', async () => {
  const fixture = value => session([
    power(false), reading('phase', value, 'washerState'), simulate('start'),
    { id: 'temperature', type: 'enum', role: 'water', options: [20, 40], value: 30 },
  ]);
  const runtime = fixture('세탁 중');
  await run(runtime, set('supply', true));
  await blocked(runtime, invoke('start'), 'INVALID_STATE');
  await run(runtime, set('temperature', 40));
  assert.deepEqual(runtime.getStaleIds(), ['phase']);
  assert.equal(runtime.getValues().phase, '세탁 중');
  await run(runtime, invoke('start'));
  assert.deepEqual(runtime.getStaleIds(), []);
  for (const value of ['오류', '알 수 없음']) {
    const fault = fixture(value);
    await run(fault, set('supply', true));
    await blocked(fault, invoke('start'), 'INVALID_STATE');
  }
});

test('power cancels only its own movement and a new position requires a fresh simulated tick', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const observed = [];
  const zone = prefix => [
    power(true), reading('where', 45, 'position'), reading('status', '정지', 'motion'),
    { id: 'goal', role: 'targetPosition', type: 'range', value: 45 },
    simulate('open'), simulate('stop'),
  ].map(cap => ({ ...cap, id: prefix + cap.id, groupId: prefix }));
  const runtime = session([...zone('a'), ...zone('b')], {
    onEvent: event => { if (event.status === 'observed') observed.push(event.command.capabilityId); },
  });
  t.after(() => runtime.dispose());
  await run(runtime, invoke('aopen'));
  await run(runtime, invoke('bopen'));
  t.mock.timers.tick(100);
  const last = runtime.getValues();
  await run(runtime, set('asupply', false));
  await blocked(runtime, set('agoal', 65), 'POWER_REQUIRED');
  await run(runtime, set('asupply', true));
  await blocked(runtime, invoke('astop'), 'INVALID_STATE');
  t.mock.timers.tick(2000);
  assert.equal(observed.filter(id => id === 'aopen').length, 1);
  assert.deepEqual(runtime.getValues(), { ...last, bwhere: 100, bstatus: '정지' });
  assert.deepEqual(runtime.getStaleIds(), ['awhere', 'astatus']);
  await run(runtime, set('agoal', 25));
  assert.deepEqual(runtime.getStaleIds(), ['awhere']);
  t.mock.timers.tick(100);
  assert.deepEqual(runtime.getStaleIds(), []);
  assert.equal(runtime.getValues().awhere, last.awhere - 5);
  await run(runtime, invoke('astop'));
});
