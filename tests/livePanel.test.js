import test from 'node:test';
import assert from 'node:assert/strict';
import { derivePanelState } from '../src/product/assembly/derivePanelState.js';
import { compileLiveSpec, livePanelState, trackObservations } from '../src/product/assembly/livePanelState.js';

const spec = { device: '오디오', capabilities: [
  { id: 'power', role: 'power', type: 'boolean', value: true },
  { id: 'level', role: 'volume', type: 'range', min: 0, max: 100, step: 5, defaultValue: 85 },
  { id: 'mode', type: 'enum', options: ['A', 'B'], requiresPower: true },
  { id: 'track', type: 'sensor', role: 'playback', value: '재생 중' },
  { id: 'watts', type: 'sensor', unit: 'W', label: '현재 전력' },
  { id: 'play', type: 'action', action: 'play', requiresPower: true },
  { id: 'pause', type: 'action', action: 'pause', requiresPower: true },
  { id: 'other', type: 'sensor', groupId: 'room2', unit: '°C' },
] };
const compiled = compileLiveSpec(spec);
const readings = { power: true, level: 40, mode: 'A', track: '재생 중', watts: 42, other: 23 };
const set = { type: 'set', capabilityId: 'level', value: 50 };
const invoke = { type: 'invoke', capabilityId: 'pause' };
const request = (status, command = set, code) => ({
  id: 5, status, code, request: { deviceId: 'a', revision: 7, command },
});

function fixture({ values = readings, status = 'ready', available = true, state, stale } = {}) {
  const calls = [];
  const device = { id: 'a', revision: 7, name: '오디오', spec, available, values };
  const snapshot = { status, devices: [device], requests: { a: state } };
  const panel = livePanelState({ device, snapshot, compiled, dispatch: input => calls.push(input) }, stale);
  return { panel, calls };
}

test('only detached observations reach the shared panel, including false, zero and missing fields', () => {
  const values = Object.freeze({ power: false, watts: 0 });
  const { panel, calls } = fixture({ values });
  assert.equal(panel.screen, compiled.screen);
  assert.equal(panel.groups, compiled.groups);
  assert.ok(panel.groups.flatMap(group => group.capabilities).every(cap => cap.value == null && cap.defaultValue == null));
  assert.equal(spec.capabilities[1].defaultValue, 85);
  assert.deepEqual(panel.values, values);
  const items = derivePanelState(panel).sections.flatMap(section => section.items);
  assert.equal(items.find(cap => cap.id === 'level').value, undefined);
  assert.equal(items.find(cap => cap.id === 'track').value, undefined);
  assert.deepEqual(calls, []);
});

test('both entry points enforce group permissions, type, range, step and options before dispatch', () => {
  const { panel, calls } = fixture();
  for (const id of ['watts', 'track', 'missing']) {
    assert.ok(panel.disabledReason(id));
    panel.onChange(id, 1);
    panel.onAction(id);
  }
  for (const value of [-5, 42, 105, NaN, '50', undefined]) panel.onChange('level', value);
  panel.onChange('mode', 'invalid');
  panel.onChange('power', 0);
  panel.onChange('pause', true);
  panel.onAction('level');
  assert.deepEqual(calls, []);
  panel.onChange('level', 50);
  panel.onAction('pause');
  assert.deepEqual(calls, [{ deviceId: 'a', ...set }, { deviceId: 'a', ...invoke }]);
  assert.equal(panel.values.level, 40);
  assert.equal(panel.values.track, '재생 중');
});

test('connection, availability and power checks also hold for direct callbacks', () => {
  for (const input of [{ status: 'disconnected' }, { status: 'syncing' }, { available: false },
    { values: { ...readings, power: false } }, { values: {} }]) {
    const { panel, calls } = fixture(input);
    assert.ok(panel.disabledReason('level'));
    assert.ok(panel.disabledReason('play'));
    panel.onChange('level', 50);
    panel.onAction('play');
    assert.deepEqual(calls, []);
    if (input.status || input.available === false) {
      assert.equal(derivePanelState(panel).offline, true);
      panel.onChange('power', false);
      assert.deepEqual(calls, []);
    }
  }
});

test('set acceptance waits for an observation and invoke acceptance never predicts an effect', () => {
  const feedback = (state, values) => fixture({ state, values }).panel.feedback;
  for (const status of ['queued', 'pending', 'accepted']) {
    const { panel, calls } = fixture({ state: request(status) });
    assert.equal(panel.feedback.id, 'level');
    assert.equal(panel.feedback.status, status);
    assert.equal(panel.values.level, 40);
    assert.deepEqual(calls, []);
  }
  assert.match(feedback(request('accepted')).message, /확인 중/);
  assert.equal(feedback(request('observed')), null);
  assert.equal(feedback(request('observed'), { ...readings, level: 50 }).status, 'observed');
  const { panel } = fixture({ state: request('accepted', invoke) });
  assert.equal(panel.feedback.id, 'pause');
  assert.match(panel.feedback.message, /접수/);
  assert.doesNotMatch(panel.feedback.message, /확인 중|완료|성공/);
  assert.equal(panel.values.track, '재생 중');
  assert.equal(feedback(request('observed', invoke)), null);
});

test('timeout, rejection, disconnection and obsolete requests do not imply success or trigger retries', () => {
  for (const [state, message] of [
    [request('unknown', set, 'TIMEOUT'), /시간 초과/],
    [request('failed', set), /변경 실패/],
    [request('failed', invoke), /실패/],
    [request('unknown', invoke, 'CONNECTION_NOT_READY'), /확인할 수 없/],
  ]) {
    const { panel, calls } = fixture({ state });
    assert.match(panel.feedback.message, message);
    assert.deepEqual(calls, []);
  }
  for (const state of [request('superseded'), { status: 'failed' },
    { ...request('accepted'), request: { ...request('accepted').request, revision: '7' } },
    { ...request('accepted'), request: { ...request('accepted').request, deviceId: 'b' } }]) {
    assert.equal(fixture({ state }).panel.feedback, null);
  }
  assert.equal(fixture({ status: 'disconnected', state: request('accepted') }).panel.feedback, null);
});

test('power cycles invalidate only local readings until each field has evidence of change', () => {
  const off = { ...readings, power: false };
  const history = trackObservations(compiled.groups, off);
  assert.deepEqual([...history.stale].sort(), ['track', 'watts']);
  const gap = trackObservations(compiled.groups, { power: true }, history);
  const repeated = trackObservations(compiled.groups, { ...readings }, gap);
  const { panel, calls } = fixture({ stale: repeated.stale });
  assert.deepEqual(panel.values, readings);
  assert.deepEqual(panel.staleIds.sort(), ['track', 'watts']);
  assert.ok(panel.disabledReason('pause'));
  panel.onAction('pause');
  assert.deepEqual(calls, []);
  const changed = trackObservations(compiled.groups, { ...readings, watts: 17 }, repeated);
  assert.deepEqual([...changed.stale], ['track']);
  const fresh = trackObservations(compiled.groups, { ...readings, watts: 17, track: '정지' }, changed);
  assert.equal(fresh.stale.size, 0);
  assert.equal(fixture({ stale: fresh.stale }).panel.disabledReason('play'), '');
});

test('a partial off report cannot revive a pre-outage sample after power returns', () => {
  const before = trackObservations(compiled.groups, readings);
  const off = trackObservations(compiled.groups, { power: false }, before);
  const { panel } = fixture({ values: { power: false }, stale: off.stale });
  assert.deepEqual(panel.values, { power: false });
  assert.deepEqual(panel.staleIds, []);
  const after = trackObservations(compiled.groups, readings, off);
  assert.deepEqual([...after.stale].sort(), ['track', 'watts']);
  assert.equal(before.stale.size, 0);
});

test('only fresh per-field evidence can reconfirm the same reading after power transitions', () => {
  const off = {...readings, power:false};
  const a = trackObservations(compiled.groups, off, undefined, {power:10, watts:9, track:8});
  assert.ok(a.stale.has('watts'));
  const b = trackObservations(compiled.groups, off, a, {power:10, watts:11, track:12});
  assert.deepEqual([...b.stale], ['track']);
  const c = trackObservations(compiled.groups, readings, b, {power:20, watts:11, track:12});
  assert.deepEqual([...c.stale].sort(), ['track','watts']);
  const d = trackObservations(compiled.groups, readings, c, {power:20, watts:21, track:22});
  assert.equal(d.stale.size, 0);
});

test('a pending power change blocks dependent commands without predicting a power value', () => {
  const power = { type: 'set', capabilityId: 'power', value: false };
  for (const status of ['queued', 'pending', 'accepted']) {
    const { panel, calls } = fixture({ state: request(status, power) });
    assert.equal(panel.values.power, true);
    assert.ok(panel.disabledReason('level'));
    panel.onChange('level', 50);
    panel.onAction('pause');
    assert.deepEqual(calls, []);
  }
  assert.equal(fixture({ state: request('failed', power) }).panel.disabledReason('level'), '');
});
