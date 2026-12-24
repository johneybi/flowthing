import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveRuntime } from '../src/product/runtime/liveRuntime.js';

const spec = () => ({ device: 'Fixture curtain', capabilities: [
  { id: 'position', type: 'range', min: 10, max: 90, step: 0.5, defaultValue: 40 },
  { id: 'power', type: 'boolean', defaultValue: false },
  { id: 'mode', type: 'enum', options: ['auto', { value: false, label: 'Disabled' }] },
  { id: 'sensor', type: 'range', readOnly: true, min: 0, max: 100, value: 24 },
  { id: 'kindSensor', type: 'range', kind: 'sensor' },
  { id: 'clusterSensor', type: 'range', matterCluster: 'TemperatureMeasurement' },
  { id: 'open', type: 'action' },
  { id: 'stop', type: 'action' },
  { id: 'halt', type: 'action', action: 'stop' },
] });
const device = (id = 'curtain', values = { position: 40 }, extra = {}) => ({ id, name: id, spec: spec(), revision: 'r1', available: true, values, ...extra });
const set = (value, deviceId = 'curtain', capabilityId = 'position') => ({ deviceId, type: 'set', capabilityId, value });
const invoke = (capabilityId = 'open', deviceId = 'curtain') => ({ deviceId, type: 'invoke', capabilityId });
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

const clock = () => {
  let now = 0, sequence = 0;
  const tasks = new Map();
  return {
    setTimeout(callback, duration) { const id = ++sequence; tasks.set(id, { at: now + duration, callback }); return id; },
    clearTimeout(id) { tasks.delete(id); },
    advance(duration) {
      now += duration;
      for (const [id, task] of [...tasks].sort((a, b) => a[1].at - b[1].at)) {
        if (task.at <= now && tasks.has(id)) { tasks.delete(id); task.callback(); }
      }
    },
    get size() { return tasks.size; },
  };
};
const fixture = (t, initialDevices = [device()], options = {}) => {
  const timers = clock(), order = [], calls = [], changes = [];
  let listener, disconnects = 0, unsubscribes = 0;
  const connection = {
    subscribe(callback) { order.push('subscribe'); listener = callback; return () => { unsubscribes++; listener = null; }; },
    connect() { order.push('connect'); listener({ type: 'devices', devices: initialDevices }); listener({ type: 'status', status: 'ready' }); },
    disconnect() { disconnects++; },
    execute(request) { return new Promise((resolve, reject) => { calls.push({ request, resolve, reject }); }); },
  };
  const runtime = createLiveRuntime({ connection, timers, timeoutMs: 100, onChange: snapshot => changes.push(snapshot), ...options });
  t.after(() => runtime.dispose());
  return {
    runtime, connection, timers, order, calls, changes,
    emit: event => listener?.(event),
    devices: devices => listener?.({ type: 'devices', devices }),
    status: status => listener?.({ type: 'status', status }),
    get disconnects() { return disconnects; },
    get unsubscribes() { return unsubscribes; },
  };
};
const latest = (f, id = 'curtain') => f.runtime.getSnapshot().requests[id];

test('subscribes before connect; start is idempotent and snapshots stay detached', async t => {
  const f = fixture(t);
  assert.deepEqual(f.runtime.getSnapshot(), { status: 'disconnected', devices: [], requests: {} });
  await f.runtime.start();
  await f.runtime.start();
  assert.deepEqual(f.order, ['subscribe', 'connect']);
  assert.equal(f.runtime.getSnapshot().status, 'ready');
  const snapshot = f.runtime.getSnapshot();
  snapshot.devices[0].spec.capabilities[0].max = 999;
  snapshot.devices[0].values.position = 999;
  f.changes.at(-1).devices.length = 0;
  assert.equal(f.runtime.getSnapshot().devices[0].values.position, 40);
  assert.equal(f.runtime.getSnapshot().devices[0].spec.capabilities[0].max, 90);
});

test('full snapshots replace values, omit unknowns, and never consult manifest defaults', async t => {
  const initial = device('curtain', { position: null, power: undefined, sensor: NaN, foreign: 3 });
  const f = fixture(t, [initial]);
  await f.runtime.start();
  assert.deepEqual(f.runtime.getSnapshot().devices[0].values, {});
  f.devices([device('curtain', { power: false })]);
  assert.deepEqual(f.runtime.getSnapshot().devices[0].values, { power: false });
  f.devices([]);
  assert.deepEqual(f.runtime.getSnapshot().devices, []);
});

test('acceptance never predicts values; only a later observation completes a set', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const result = f.runtime.dispatch(set(60));
  await flush();
  assert.equal(latest(f).status, 'pending');
  assert.deepEqual(f.calls[0].request, { deviceId: 'curtain', revision: 'r1', command: { type: 'set', capabilityId: 'position', value: 60 } });
  f.calls[0].resolve({ accepted: true, values: { position: 60 } });
  await flush();
  assert.equal(latest(f).status, 'accepted');
  assert.equal(f.runtime.getSnapshot().devices[0].values.position, 40);
  f.devices([device('curtain', { position: 59.5 })]);
  assert.equal(latest(f).status, 'accepted');
  f.devices([device('curtain', { position: 60 })]);
  assert.equal((await result).status, 'observed');
  assert.equal(latest(f).status, 'observed');
  assert.equal(f.timers.size, 0);
});

test('observation before receipt wins over either a late receipt or a late rejection', async t => {
  for (const rejects of [false, true]) {
    const f = fixture(t);
    await f.runtime.start();
    const result = f.runtime.dispatch(set(60));
    await flush();
    f.devices([device('curtain', { position: 60 })]);
    assert.equal((await result).status, 'observed');
    if (rejects) f.calls[0].reject(new Error('Receipt transport lost'));
    else f.calls[0].resolve({ accepted: true });
    await flush();
    assert.equal(latest(f).status, 'observed');
    assert.equal(f.timers.size, 0);
  }
});

test('an already-observed target is a validated local no-op', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const result = f.runtime.dispatch(set(40));
  assert.equal((await result).status, 'observed');
  await flush();
  assert.equal(latest(f).status, 'observed');
  assert.equal(f.calls.length, 0);
  assert.equal(f.timers.size, 0);
});

test('a pre-send event is not command evidence and delay never infers completion', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const result = f.runtime.dispatch(set(60));
  // A snapshot before execute runs is not evidence about this command.
  f.devices([device('curtain', { position: 60 })]);
  await flush();
  f.calls[0].resolve({ accepted: true });
  await flush();
  assert.equal(latest(f).status, 'accepted');
  f.timers.advance(100);
  assert.equal((await result).status, 'unknown');
  assert.equal(latest(f).code, 'TIMEOUT');
});

test('trusted contracts reject readonly, malformed, wrong types, bounds, steps and arbitrary services', async t => {
  const f = fixture(t);
  await f.runtime.start();
  for (const [command, code] of [
    [set(30, 'curtain', 'sensor'), 'READ_ONLY'],
    [set(30, 'curtain', 'kindSensor'), 'READ_ONLY'],
    [set(30, 'curtain', 'clusterSensor'), 'READ_ONLY'],
    [set(30, 'curtain', 'missing'), 'UNKNOWN_CAPABILITY'],
    [set(91), 'INVALID_VALUE'], [set(9.5), 'INVALID_VALUE'], [set(20.3), 'INVALID_VALUE'],
    [set('20'), 'INVALID_VALUE'], [set(Infinity), 'INVALID_COMMAND'],
    [set(1, 'curtain', 'power'), 'INVALID_VALUE'],
    [set('other', 'curtain', 'mode'), 'INVALID_VALUE'],
    [invoke('position'), 'NOT_ACTION'], [set(1, 'curtain', 'open'), 'INVALID_VALUE'],
    [{ ...invoke(), service: 'homeassistant.restart' }, 'INVALID_COMMAND'],
    [{ ...invoke(), value: 1 }, 'INVALID_COMMAND'],
    [{ ...set(30), revision: 'forged' }, 'INVALID_COMMAND'],
    [set(30, 'missing'), 'UNKNOWN_DEVICE'],
  ]) {
    const result = await f.runtime.dispatch(command);
    assert.equal(result.status, 'failed');
    assert.equal(result.code, code);
    assert.equal(latest(f, command.deviceId).code, code);
  }
  assert.equal(f.calls.length, 0);
  assert.equal(f.timers.size, 0);
});

test('boolean, enum, decimal step, and endpoints use the existing capability contracts', async t => {
  for (const [command, values] of [
    [set(true, 'curtain', 'power'), { power: true }],
    [set(false, 'curtain', 'mode'), { mode: false }],
    [set(10), { position: 10 }], [set(90), { position: 90 }], [set(20.5), { position: 20.5 }],
  ]) {
    const f = fixture(t);
    await f.runtime.start();
    const result = f.runtime.dispatch(command);
    await flush();
    f.devices([device('curtain', values)]);
    f.calls[0].resolve({ accepted: true });
    assert.equal((await result).status, 'observed');
  }
});

test('invoke receipt is accepted only and never simulates an action effect', async t => {
  const d = device();
  d.spec.capabilities.find(c => c.id === 'open').command = { operation: 'setMaximum', targetCapability: 'position' };
  const f = fixture(t, [d]);
  await f.runtime.start();
  const result = f.runtime.dispatch(invoke());
  await flush();
  f.calls[0].resolve({ accepted: true });
  assert.equal((await result).status, 'accepted');
  assert.equal(f.runtime.getSnapshot().devices[0].values.position, 40);
  f.timers.advance(1000);
  assert.equal(latest(f).status, 'accepted');
  assert.equal(f.timers.size, 0);
});

test('devices execute independently and ordinary invokes on a busy device fail safely', async t => {
  const f = fixture(t, [device(), device('lamp')]);
  await f.runtime.start();
  const curtain = f.runtime.dispatch(set(60));
  const lamp = f.runtime.dispatch(set(70, 'lamp'));
  await flush();
  assert.equal(f.calls.length, 2);
  assert.equal((await f.runtime.dispatch(invoke())).code, 'BUSY');
  assert.equal(latest(f).status, 'failed');
  f.devices([device('curtain', { position: 60 }), device('lamp', { position: 70 })]);
  assert.equal((await curtain).status, 'observed');
  assert.equal((await lamp).status, 'observed');
  // The older observation cannot overwrite the newer failed invocation.
  assert.equal(latest(f).code, 'BUSY');
  assert.equal(latest(f, 'lamp').status, 'observed');
});

test('same-device queue retains latest set; older receipt never overwrites it', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const first = f.runtime.dispatch(set(50));
  await flush();
  const middle = f.runtime.dispatch(set(60));
  const last = f.runtime.dispatch(set(70));
  assert.equal((await first).status, 'superseded');
  assert.equal((await middle).status, 'superseded');
  assert.equal(latest(f).status, 'queued');
  assert.equal(f.calls.length, 1);
  f.devices([device('curtain', { position: 70 })]);
  assert.equal(latest(f).status, 'queued');
  f.calls[0].resolve({ accepted: true });
  await flush();
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].request.command.value, 70);
  assert.equal(latest(f).status, 'pending');
  f.calls[1].resolve({ accepted: true });
  await flush();
  f.devices([device('curtain', { position: 70 })]);
  assert.equal((await last).status, 'observed');
  assert.equal(f.timers.size, 0);
});

test('new set supersedes an accepted target while waiting for observation', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const first = f.runtime.dispatch(set(50));
  await flush();
  f.calls[0].resolve({ accepted: true });
  await flush();
  const second = f.runtime.dispatch(set(60));
  assert.equal((await first).status, 'superseded');
  await flush();
  f.devices([device('curtain', { position: 50 })]);
  assert.equal(latest(f).status, 'pending');
  f.devices([device('curtain', { position: 60 })]);
  assert.equal((await second).status, 'observed');
});

test('stop runs immediately, drops queued target, and ignores old responses', async t => {
  for (const capability of ['stop', 'halt']) {
    const f = fixture(t);
    await f.runtime.start();
    const moving = f.runtime.dispatch(set(50));
    await flush();
    const queued = f.runtime.dispatch(set(70));
    const stop = f.runtime.dispatch(invoke(capability));
    assert.equal((await moving).status, 'superseded');
    assert.equal((await queued).status, 'superseded');
    await flush();
    assert.equal(f.calls.length, 2);
    assert.equal(f.calls[1].request.command.capabilityId, capability);
    f.calls[0].reject(new Error('Old receipt lost'));
    await flush();
    assert.equal(latest(f).status, 'pending');
    f.calls[1].resolve({ accepted: true });
    assert.equal((await stop).status, 'accepted');
    f.timers.advance(1000);
    assert.equal(f.calls.length, 2);
    assert.equal(latest(f).status, 'accepted');
  }
});

test('timeout abandons a hung command and queued target without any automatic send', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const first = f.runtime.dispatch(set(50));
  await flush();
  const last = f.runtime.dispatch(set(70));
  assert.equal((await first).status, 'superseded');
  f.timers.advance(100);
  assert.equal((await last).status, 'unknown');
  assert.equal(latest(f).code, 'TIMEOUT');
  f.calls[0].resolve({ accepted: true });
  await flush();
  assert.equal(f.calls.length, 1);
  assert.equal(latest(f).status, 'unknown');
  assert.equal(f.timers.size, 0);
});

test('late observations update values after timeout without claiming command completion', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const result = f.runtime.dispatch(set(60));
  await flush();
  f.calls[0].resolve({ accepted: true });
  await flush();
  f.timers.advance(100);
  assert.equal((await result).status, 'unknown');
  f.devices([device('curtain', { position: 60 })]);
  assert.equal(f.runtime.getSnapshot().devices[0].values.position, 60);
  assert.equal(latest(f).status, 'unknown');
});

test('disconnect abandons requests; reconnect never replays them', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const result = f.runtime.dispatch(set(60));
  await flush();
  f.status('disconnected');
  assert.equal((await result).status, 'unknown');
  assert.equal((await f.runtime.dispatch(set(70))).code, 'OFFLINE');
  f.status('syncing');
  f.devices([device('curtain', {})]);
  f.status('ready');
  f.calls[0].resolve({ accepted: true });
  await flush();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.runtime.getSnapshot().devices[0].values, {});
  assert.equal(f.timers.size, 0);
});

test('revision, removal and unavailable invalidate pending commands; value updates do not', async t => {
  for (const replacement of [[], [device('curtain', {}, { revision: 'r2' })], [device('curtain', {}, { available: false })]]) {
    const f = fixture(t);
    await f.runtime.start();
    const result = f.runtime.dispatch(set(60));
    await flush();
    f.devices([device('curtain', { position: 45 })]);
    assert.equal(latest(f).status, 'pending');
    assert.equal(f.runtime.getSnapshot().devices[0].revision, 'r1');
    f.devices(replacement);
    assert.equal((await result).status, 'unknown');
    assert.equal(latest(f).code, 'DEVICE_CHANGED');
    f.calls[0].resolve({ accepted: true });
    await flush();
    assert.equal(latest(f).status, 'unknown');
    assert.equal(f.timers.size, 0);
  }
});

test('explicit receipt rejection fails; ambiguous thrown transport errors stay unknown', async t => {
  for (const [rejects, response, expected, code] of [
    [false, { accepted: false }, 'failed', 'COMMAND_REJECTED'],
    [true, Object.assign(new Error('Refused'), { accepted: false, code: 'DENIED' }), 'failed', 'DENIED'],
    [true, Object.assign(new Error('Stale'), { code: 'STALE_REVISION' }), 'failed', 'STALE_REVISION'],
    [true, Object.assign(new Error('Socket lost'), { code: 'OFFLINE' }), 'unknown', 'OFFLINE'],
    [true, new Error('Unclassified network error'), 'unknown', 'TRANSPORT_LOST'],
  ]) {
    const f = fixture(t);
    await f.runtime.start();
    const result = f.runtime.dispatch(set(60));
    await flush();
    f.calls[0][rejects ? 'reject' : 'resolve'](response);
    const state = await result;
    assert.equal(state.status, expected);
    assert.equal(state.code, code);
    assert.equal(latest(f).status, expected);
    assert.equal(f.runtime.getSnapshot().devices[0].values.position, 40);
    assert.equal(f.timers.size, 0);
  }
});

test('dispose clears timers/subscription, resolves pending requests and ignores late callbacks', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const result = f.runtime.dispatch(set(60));
  await flush();
  f.runtime.dispose();
  f.runtime.dispose();
  assert.equal((await result).status, 'unknown');
  assert.equal(f.timers.size, 0);
  assert.equal(f.disconnects, 1);
  assert.equal(f.unsubscribes, 1);
  const snapshot = f.runtime.getSnapshot(), count = f.changes.length;
  f.calls[0].resolve({ accepted: true });
  f.devices([device('curtain', { position: 60 })]);
  await flush();
  await f.runtime.start();
  assert.deepEqual(f.runtime.getSnapshot(), snapshot);
  assert.equal(f.changes.length, count);
  assert.equal((await f.runtime.dispatch(set(70))).code, 'DISPOSED');
});

test('dispose during pending notification prevents the transport call', async t => {
  let runtime;
  const f = fixture(t, [device()], { onChange: snapshot => { if (snapshot.requests.curtain?.status === 'pending') runtime.dispose(); } });
  runtime = f.runtime;
  await runtime.start();
  assert.equal((await runtime.dispatch(set(60))).status, 'unknown');
  await flush();
  assert.equal(f.calls.length, 0);
  assert.equal(f.timers.size, 0);
});

test('bad provider snapshots fail closed and start failures do not reject unhandled', async t => {
  const f = fixture(t);
  await f.runtime.start();
  const result = f.runtime.dispatch(set(60));
  await flush();
  f.devices([device(), device()]);
  assert.equal(f.runtime.getSnapshot().status, 'error');
  assert.equal((await result).status, 'unknown');
  const broken = fixture(t);
  broken.connection.connect = () => Promise.reject(new Error('Unavailable'));
  await broken.runtime.start();
  assert.equal(broken.runtime.getSnapshot().status, 'error');
  assert.equal(broken.timers.size, 0);
});

test('receipt must explicitly accept; malformed receipts are unknown without a retry', async t => {
  for (const receipt of [undefined, null, {}, true, { accepted: 1 }, { accepted: 'true' }]) {
    const f = fixture(t);
    await f.runtime.start();
    const result = f.runtime.dispatch(set(60));
    await flush();
    f.calls[0].resolve(receipt);
    assert.equal((await result).status, 'unknown');
    assert.equal(latest(f).code, 'INVALID_RECEIPT');
    assert.equal(f.timers.size, 0);
    f.timers.advance(1000);
    assert.equal(f.calls.length, 1);
  }
});

test('invalid observed types, enum choices, bounds and steps are omitted, never clamped', async t => {
  const f = fixture(t, [device('curtain', { position: 100, power: 1, mode: 'invalid', sensor: 101, open: true })]);
  await f.runtime.start();
  assert.deepEqual(f.runtime.getSnapshot().devices[0].values, {});
  f.devices([device('curtain', { position: 20.3, power: 'false', mode: 0, sensor: '25' })]);
  assert.deepEqual(f.runtime.getSnapshot().devices[0].values, {});
  f.devices([device('curtain', { position: 20.5, power: false, mode: false, sensor: 25 })]);
  assert.deepEqual(f.runtime.getSnapshot().devices[0].values, { position: 20.5, power: false, mode: false, sensor: 25 });
});

test('uncloneable malformed dispatch inputs resolve safely and publish errors where possible', async t => {
  const f = fixture(t);
  await f.runtime.start();
  for (const input of [undefined, null, () => {}, { ...set(60), value: () => {} }, { ...set(60), service: () => {} }]) {
    const result = await f.runtime.dispatch(input);
    assert.equal(result.status, 'failed');
    assert.equal(result.code, 'INVALID_COMMAND');
    if (input?.deviceId) assert.equal(latest(f).status, 'failed');
  }
  assert.equal(f.calls.length, 0);
});

test('revalidates current availability/status/revision immediately before execute', async t => {
  for (const change of [
    f => f.devices([device('curtain', {}, { available: false })]),
    f => f.status('disconnected'),
    f => f.devices([device('curtain', {}, { revision: 'r2' })]),
    f => { const d = device(); d.spec.capabilities[0].max = 50; f.devices([d]); },
  ]) {
    const f = fixture(t);
    await f.runtime.start();
    const result = f.runtime.dispatch(set(60));
    change(f);
    await flush();
    const state = await result;
    assert.ok(['unknown', 'failed'].includes(state.status));
    assert.equal(f.calls.length, 0);
    assert.equal(f.timers.size, 0);
  }
});

test('onChange may invalidate availability before execute without an unhandled rejection', async t => {
  let f, injected = false;
  f = fixture(t, [device()], { onChange: snapshot => {
    if (!injected && snapshot.requests.curtain?.status === 'pending') {
      injected = true;
      f.devices([device('curtain', {}, { available: false })]);
    }
  } });
  await f.runtime.start();
  assert.equal((await f.runtime.dispatch(set(60))).status, 'unknown');
  await flush();
  assert.equal(f.calls.length, 0);
  assert.equal(f.timers.size, 0);
});

test('caller/provider mutation cannot alter queued payload, receipt, or returned state', async t => {
  const initial = device(), f = fixture(t, [initial]);
  await f.runtime.start();
  initial.spec.capabilities[0].max = 999;
  const input = set(60), result = f.runtime.dispatch(input);
  input.value = 999;
  await flush();
  assert.equal(f.calls[0].request.command.value, 60);
  f.calls[0].request.command.value = 999;
  const receipt = { accepted: true, metadata: { id: 1 } };
  f.calls[0].resolve(receipt);
  await flush();
  receipt.metadata.id = 999;
  assert.equal(latest(f).receipt.metadata.id, 1);
  f.devices([device('curtain', { position: 60 })]);
  const state = await result;
  state.request.command.value = 999;
  assert.equal(latest(f).request.command.value, 60);
});

test('default timers preserve the native global receiver required by browsers', async t => {
  const originalSet = globalThis.setTimeout, originalClear = globalThis.clearTimeout, timers = clock();
  let f;
  try {
    globalThis.setTimeout = function (callback, delay) {
      assert.equal(this, globalThis, 'setTimeout must use the native global receiver');
      return timers.setTimeout(callback, delay);
    };
    globalThis.clearTimeout = function (handle) {
      assert.equal(this, globalThis, 'clearTimeout must use the native global receiver');
      timers.clearTimeout(handle);
    };
    f = fixture(t, [device()], { timers: undefined });
    await f.runtime.start();
    const result = f.runtime.dispatch(set(60));
    await flush();
    assert.equal(f.calls.length, 1);
    assert.equal(latest(f).status, 'pending');
    f.calls[0].resolve({ accepted: true });
    await flush();
    f.devices([device('curtain', { position: 60 })]);
    assert.equal((await result).status, 'observed');
    assert.equal(timers.size, 0);
  } finally {
    f?.runtime.dispose();
    globalThis.setTimeout = originalSet;
    globalThis.clearTimeout = originalClear;
  }
});
