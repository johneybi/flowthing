import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommandRuntime } from '../src/product/assembly/commandRuntime.js';
import { generateBlueprint } from '../src/product/assembly/generateBlueprint.js';

const session = (capabilities, { spec = {}, ...overrides } = {}) => {
  const trustedSpec = { device: 'Fixture', ...spec, capabilities: capabilities.map(cap => ({ groupId: 'a', ...cap })) };
  return createCommandRuntime({ trustedSpec, blueprint: generateBlueprint(trustedSpec), ...overrides });
};
const info = (role, value) => ({ id: role, type: 'info', role, value });
const action = name => ({ id: name, type: 'action', role: 'action', action: name, command: { operation: 'simulate', action: name } });
const invoke = capabilityId => ({ type: 'invoke', capabilityId });
const set = (capabilityId, value) => ({ type: 'set', capabilityId, value });
const blocked = async (runtime, command) => {
  const reason = runtime.disabledReason(command.capabilityId);
  assert.match(reason, /[가-힣]/);
  const before = runtime.getValues();
  const result = await runtime.dispatch(command);
  assert.equal(result.status, 'failed');
  assert.equal(result.message, reason);
  assert.deepEqual(runtime.getValues(), before);
};
const run = async (runtime, command) => {
  assert.equal(runtime.disabledReason(command.capabilityId), '');
  const result = await runtime.dispatch(command);
  assert.equal(result.status, 'succeeded', result.message);
  return result.values;
};

test('media transitions use the local endpoint and require a real track list for navigation', async () => {
  const runtime = session([
    { ...info('playback', '재생 중'), id: 'other', groupId: 'b' },
    info('playback', '정지'), ...['play', 'pause', 'stop', 'previous', 'next'].map(action),
  ]);
  for (const id of ['pause', 'previous', 'next', 'stop']) await blocked(runtime, invoke(id));
  for (const [id, state] of [['play', '재생 중'], ['pause', '일시 정지'], ['play', '재생 중'], ['stop', '정지']]) {
    assert.deepEqual(await run(runtime, invoke(id)), { playback: state, other: '재생 중' });
  }
});

test('offline, unpowered, ambiguous and simulation-only commands fail before transport', async () => {
  let calls = 0;
  const adapter = { execute: async () => { calls++; } };
  const power = { type: 'boolean', role: 'power', id: 'switch', value: false };
  const volume = { type: 'range', id: 'volume', requiresPower: true };
  const runtime = session([
    power, volume, { ...power, id: 'other', groupId: 'b', value: true },
    info('playback', '정지'), action('play'), { type: 'action', id: 'unknown' },
    { type: 'action', id: 'max', command: { operation: 'setMaximum', targetCapability: 'volume' } },
  ], { adapter });
  for (const request of [invoke('play'), invoke('unknown'), set('volume', 60), invoke('max')]) await blocked(runtime, request);
  await blocked(session([volume, { ...power, groupId: 'b', value: true }], { adapter }), set('volume', 60));
  await blocked(session([power], { isOnline: false, adapter }), set('switch', true));
  await blocked(session([power], { spec: { isOnline: false }, adapter }), set('switch', true));
  const ambiguous = session([info('playback', '정지'), { ...info('playback', '정지'), id: 'second' }, action('play')]);
  await blocked(ambiguous, invoke('play'));
  assert.equal(calls, 0);
  await run(runtime, set('switch', true));
  await run(runtime, set('volume', 60));
  assert.equal(calls, 2);
});

test('legacy noop and numeric commands retain explicit adapter payloads', async () => {
  const sent = [];
  const runtime = session([
    { id: 'level', type: 'range', min: 10, max: 90, value: 30 },
    { id: 'play', type: 'action', command: { operation: 'noop' } },
    { id: 'raise', type: 'action', command: { operation: 'setMaximum', targetCapability: 'level' } },
    { id: 'other', groupId: 'b', type: 'action', command: { operation: 'setMinimum', targetCapability: 'level' } },
  ], { adapter: { execute: async payload => sent.push(payload) } });
  await blocked(runtime, invoke('other'));
  assert.equal((await run(runtime, invoke('play'))).level, 30);
  assert.equal((await run(runtime, invoke('raise'))).level, 90);
  assert.deepEqual(sent, [{ command: invoke('play'), update: {} }, { command: invoke('raise'), update: { level: 90 } }]);
});

test('washer preserves unsupported observed water until corrected and checks each transition', async () => {
  const runtime = session([
    info('washerState', '정지'),
    { id: 'program', type: 'enum', role: 'program', options: ['Normal', 'Heavy'], value: 'Normal' },
    { id: 'water', type: 'enum', role: 'water', options: [{ value: 20 }, 40, 60], value: 30 },
    ...['start', 'pause', 'resume', 'stop'].map(action),
  ]);
  assert.equal(runtime.getValues().water, 30);
  await blocked(runtime, invoke('start'));
  await blocked(runtime, invoke('resume'));
  assert.equal((await runtime.dispatch(set('water', 30))).code, 'INVALID_VALUE');
  await run(runtime, set('water', 20));
  await run(runtime, set('program', 'Heavy'));
  assert.equal((await run(runtime, invoke('start'))).washerState, '세탁 중');
  await blocked(runtime, set('program', 'Normal'));
  assert.equal((await run(runtime, invoke('pause'))).washerState, '일시 정지');
  await blocked(runtime, set('water', 40));
  assert.equal((await run(runtime, invoke('resume'))).washerState, '세탁 중');
  assert.deepEqual(await run(runtime, invoke('stop')), { washerState: '정지', water: 20, program: 'Heavy' });
});

test('reset clears an active alarm only in the requested group', async () => {
  const runtime = session([info('alarm', true), { ...info('alarm', true), id: 'other', groupId: 'b' }, action('reset')]);
  assert.deepEqual(await run(runtime, invoke('reset')), { alarm: false, other: true });
  await blocked(runtime, invoke('reset'));
  await blocked(session([action('reset')]), invoke('reset'));
});

const curtain = [info('position', 50), info('motion', '정지'), ...['open', 'stop', 'close'].map(action)];
const target = { type: 'range', id: 'goal', role: 'targetPosition', value: 50, min: 0, max: 100 };

test('curtain reports movement, stops at the observed position and cancels timers on disposal', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const events = [];
  const runtime = session([...curtain, target], { onEvent: event => events.push(event) });
  await blocked(runtime, invoke('stop'));
  assert.deepEqual(await run(runtime, invoke('open')), { position: 50, goal: 100, motion: '열리는 중' });
  t.mock.timers.tick(200);
  const observed = events.at(-1);
  assert.equal(observed.status, 'observed');
  assert.ok(observed.values.position > 50 && observed.values.position < 100);
  const stopped = await run(runtime, invoke('stop'));
  assert.equal(stopped.goal, observed.values.position);
  assert.equal(stopped.motion, '정지');
  t.mock.timers.tick(2000);
  assert.deepEqual(runtime.getValues(), stopped);
  assert.equal((await run(runtime, set('goal', 25))).motion, '닫히는 중');
  t.mock.timers.tick(2000);
  assert.deepEqual(runtime.getValues(), { position: 25, goal: 25, motion: '정지' });
  await run(runtime, invoke('close'));
  runtime.dispose();
  const count = events.length;
  t.mock.timers.tick(2000);
  assert.equal(events.length, count);
  assert.equal(runtime.getValues().position, 25);
});

test('command-only curtain can reverse and finish at each endpoint without granting a slider', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const runtime = session(curtain);
  await run(runtime, invoke('open'));
  t.mock.timers.tick(100);
  await run(runtime, invoke('close'));
  t.mock.timers.tick(2500);
  assert.deepEqual(runtime.getValues(), { position: 0, motion: '정지' });
  await blocked(runtime, invoke('close'));
  await run(runtime, invoke('open'));
  t.mock.timers.tick(2500);
  assert.deepEqual(runtime.getValues(), { position: 100, motion: '정지' });
  const readout = session([...curtain, info('targetPosition', 50)]);
  await blocked(readout, set('targetPosition', 75));
  await run(readout, invoke('close'));
  t.mock.timers.tick(2500);
  assert.deepEqual(readout.getValues(), { position: 0, targetPosition: 0, motion: '정지' });
  await blocked(session([...curtain, { ...target, max: 90 }]), invoke('open'));
  await blocked(session([info('motion', '정지'), action('open'), { ...info('position', 50), groupId: 'b' }]), invoke('open'));
});
