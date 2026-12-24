import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBlueprint } from '../src/product/assembly/generateBlueprint.js';
import { createCommandRuntime } from '../src/product/assembly/commandRuntime.js';

const manifest = () => ({ device: 'Curtain', capabilities: [
  { id: 'position', type: 'range', min: 10, max: 90, step: 0.5, defaultValue: 40 },
  { id: 'power', type: 'boolean', defaultValue: false },
  { id: 'sensor', type: 'sensor', value: 24 },
  { id: 'mode', type: 'enum', options: ['auto', 'manual'] },
  { id: 'raise', type: 'action', command: { operation: 'setMaximum', targetCapability: 'position' } },
  { id: 'pause', type: 'action', command: { operation: 'noop' } },
  { id: 'unknownAction', type: 'action' },
] });
const runtime = (overrides = {}) => { const spec = manifest(); return createCommandRuntime({ blueprint: generateBlueprint(spec), trustedSpec: spec, ...overrides }); };

test('commands validate targets and values before any transport call', async () => {
  let calls = 0;
  const session = runtime({ adapter: { execute: async () => { calls++; } } });
  for (const [command, code] of [
    [{ type: 'set', capabilityId: 'sensor', value: 30 }, 'READ_ONLY'],
    [{ type: 'set', capabilityId: 'absent', value: 30 }, 'UNKNOWN_CAPABILITY'],
    [{ type: 'set', capabilityId: 'position', value: 91 }, 'INVALID_VALUE'],
    [{ type: 'set', capabilityId: 'position', value: 22.3 }, 'INVALID_VALUE'],
    [{ type: 'set', capabilityId: 'mode', value: 'other' }, 'INVALID_VALUE'],
    [{ type: 'set', capabilityId: 'power', value: 1 }, 'INVALID_VALUE'],
    [{ type: 'invoke', capabilityId: 'position' }, 'NOT_ACTION'],
    [{ type: 'invoke', capabilityId: 'unknownAction' }, 'UNSUPPORTED_ACTION'],
    [{ type: 'invoke', capabilityId: 'raise', targetCapability: 'sensor' }, 'INVALID_COMMAND'],
  ]) assert.equal((await session.dispatch(command)).code, code);
  assert.equal(calls, 0);
  assert.equal(session.getValues().position, 40);
});

test('explicit action mapping commits only after acknowledgement, independent of action names', async () => {
  let acknowledge;
  const events = [];
  const session = runtime({ onEvent: e => events.push(e), adapter: { execute: () => new Promise(resolve => { acknowledge = resolve; }) } });
  const pending = session.dispatch({ type: 'invoke', capabilityId: 'raise' });
  await Promise.resolve();
  assert.equal(events[0].status, 'pending');
  assert.equal(session.getValues().position, 40);
  assert.equal((await session.dispatch({ type: 'set', capabilityId: 'power', value: true })).code, 'BUSY');
  acknowledge();
  assert.equal((await pending).status, 'succeeded');
  assert.equal(session.getValues().position, 90);
});

test('offline, adapter errors and timeout preserve confirmed state', async () => {
  for (const [options, code] of [
    [{ isOnline: () => false }, 'OFFLINE'],
    [{ adapter: { execute: async () => { throw new Error('Transport rejected'); } } }, 'EXECUTION_FAILED'],
    [{ timeoutMs: 10, adapter: { execute: () => new Promise(() => {}) } }, 'TIMEOUT'],
  ]) {
    const session = runtime(options);
    assert.equal((await session.dispatch({ type: 'invoke', capabilityId: 'raise' })).code, code);
    assert.equal(session.getValues().position, 40);
    session.dispose();
  }
});

test('disposing a session discards late acknowledgements and aborts its adapter', async () => {
  let acknowledge, signal;
  const session = runtime({ adapter: { execute: (_, context) => { signal = context.signal; return new Promise(resolve => { acknowledge = resolve; }); } } });
  const pending = session.dispatch({ type: 'invoke', capabilityId: 'raise' });
  await Promise.resolve();
  session.dispose();
  acknowledge();
  assert.equal((await pending).code, 'DISPOSED');
  assert.equal(signal.aborted, true);
  assert.equal(session.getValues().position, 40);
});

test('runtime snapshots cannot be changed by caller or adapter mutations', async () => {
  const trustedSpec = manifest(), blueprint = generateBlueprint(trustedSpec);
  const session = runtime({ trustedSpec, blueprint, adapter: { execute: async payload => { payload.update.position = 999; } } });
  trustedSpec.capabilities[0].max = 999;
  blueprint.sections = [];
  const result = await session.dispatch({ type: 'invoke', capabilityId: 'raise' });
  assert.equal(result.values.position, 90);
  result.values.position = 999;
  assert.equal(session.getValues().position, 90);
});

test('mapping to a read-only target is rejected and losing connectivity prevents commit', async () => {
  const trustedSpec = manifest();
  trustedSpec.capabilities[4].command.targetCapability = 'sensor';
  const session = runtime({ trustedSpec, blueprint: generateBlueprint(trustedSpec) });
  assert.equal((await session.dispatch({ type: 'invoke', capabilityId: 'raise' })).code, 'INVALID_TARGET');
  let online = true;
  const disconnecting = runtime({ isOnline: () => online, adapter: { execute: async () => { online = false; } } });
  assert.equal((await disconnecting.dispatch({ type: 'invoke', capabilityId: 'raise' })).code, 'OFFLINE');
  assert.equal(disconnecting.getValues().position, 40);
});
