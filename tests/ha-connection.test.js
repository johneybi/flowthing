import test from 'node:test';
import assert from 'node:assert/strict';
import * as official from 'home-assistant-js-websocket';
import { createHomeAssistantConnection, createHomeAssistantAuth, createHomeAssistantSession } from '../src/product/connections/home-assistant/index.js';

const entity = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const fixture = () => ({
  'cover.blind': entity('cover.blind', 'open', { supported_features: 15, current_position: 40 }),
  'light.lamp': entity('light.lamp', 'on', { supported_color_modes: ['brightness'], brightness: 128 }),
});
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

const fakeSocket = () => {
  const handlers = new Map();
  return {
    connected: true, closed: 0,
    addEventListener(event, handler) { if (!handlers.has(event)) handlers.set(event, new Set()); handlers.get(event).add(handler); },
    removeEventListener(event, handler) { handlers.get(event)?.delete(handler); },
    fire(event) { if (event === 'disconnected') this.connected = false; if (event === 'ready') this.connected = true; for (const handler of handlers.get(event) ?? []) handler(this); },
    close() { this.closed++; this.connected = false; },
    listenerCount: () => [...handlers.values()].reduce((total, listeners) => total + listeners.size, 0),
  };
};

const harness = (overrides = {}) => {
  const socket = fakeSocket();
  const events = [];
  const calls = [];
  let update;
  let unsubscriptions = 0;
  const auth = {};
  const client = {
    ERR_CONNECTION_LOST: official.ERR_CONNECTION_LOST, isConnectionLost: official.isConnectionLost,
    createConnection: async options => { assert.equal(options.auth, auth); return socket; },
    subscribeEntities: (connection, listener) => { assert.equal(connection, socket); update = listener; return () => { unsubscriptions++; }; },
    callService: async (...args) => { calls.push(args); },
    ...overrides,
  };
  const connection = createHomeAssistantConnection({ auth, client });
  connection.subscribe(event => events.push(event));
  return {
    connection, socket, events, calls, client,
    update: states => update(states),
    device: id => events.filter(event => event.type === 'devices').at(-1).devices.find(device => device.id === id),
    unsubscriptions: () => unsubscriptions,
  };
};
const ready = async overrides => { const h = harness(overrides); await h.connection.connect(); h.update(fixture()); return h; };
const request = (h, id, command) => ({ deviceId: id, revision: h.device(id).revision, command });

test('connection publishes full normalized snapshots and readiness only after entities', async () => {
  const h = harness();
  const first = h.connection.connect();
  assert.equal(h.connection.connect(), first);
  await first;
  assert.deepEqual(h.events.filter(event => event.type === 'status').map(event => event.status), ['disconnected', 'connecting', 'syncing']);
  h.update(fixture());
  assert.equal(h.events.at(-1).status, 'ready');
  assert.equal(h.events.at(-2).devices.length, 2);
  const light = h.device('light.lamp');
  h.update({ 'light.lamp': entity('light.lamp', 'off', { supported_color_modes: ['brightness'] }), 'switch.socket': entity('switch.socket', 'on') });
  assert.equal(h.device('cover.blind'), undefined);
  assert.equal(h.device('light.lamp').revision, light.revision);
  assert.deepEqual(h.device('light.lamp').values, { power: false });
  h.connection.disconnect();
});

test('private allowlist submits supported cover and light commands with explicit entity targets', async () => {
  const h = await ready();
  for (const [id, command, domain, service, data] of [
    ['cover.blind', { type: 'invoke', capabilityId: 'open' }, 'cover', 'open_cover', {}],
    ['cover.blind', { type: 'invoke', capabilityId: 'close' }, 'cover', 'close_cover', {}],
    ['cover.blind', { type: 'invoke', capabilityId: 'stop' }, 'cover', 'stop_cover', {}],
    ['cover.blind', { type: 'set', capabilityId: 'position', value: 0 }, 'cover', 'set_cover_position', { position: 0 }],
    ['cover.blind', { type: 'set', capabilityId: 'position', value: 100 }, 'cover', 'set_cover_position', { position: 100 }],
    ['light.lamp', { type: 'set', capabilityId: 'power', value: false }, 'light', 'turn_off', {}],
    ['light.lamp', { type: 'set', capabilityId: 'power', value: true }, 'light', 'turn_on', {}],
    ...[[0, 0], [25, 64], [50, 128], [100, 255]].map(([percent, raw]) => ['light.lamp', { type: 'set', capabilityId: 'brightness', value: percent }, 'light', 'turn_on', { brightness: raw }]),
  ]) {
    const result = await h.connection.execute(request(h, id, command));
    assert.deepEqual(result, { accepted: true, ...request(h, id, command) });
    assert.deepEqual(h.calls.at(-1), [h.socket, domain, service, data, { entity_id: id }]);
  }
  // Service acceptance never manufactures observations or patches the descriptor.
  assert.equal(h.device('cover.blind').values.position, 40);
  assert.equal(h.device('light.lamp').values.brightness, 50);
  h.connection.disconnect();
});

test('commands reject injection, unsupported capabilities, wrong types and values before transport', async () => {
  const h = await ready();
  for (const command of [
    { type: 'invoke', capabilityId: 'turn_on' },
    { type: 'invoke', capabilityId: '__proto__' },
    { type: 'invoke', capabilityId: 'open', service: 'unlock' },
    { type: 'set', capabilityId: 'position', value: 101 },
    { type: 'set', capabilityId: 'position', value: 1.5 },
    { type: 'set', capabilityId: 'position', value: '40' },
    { type: 'set', capabilityId: 'state', value: 'open' },
    { type: 'invoke', capabilityId: 'position' },
    { type: 'set', capabilityId: 'open', value: true },
  ]) await assert.rejects(h.connection.execute(request(h, 'cover.blind', command)));
  for (const command of [{ type: 'set', capabilityId: 'power', value: 1 }, { type: 'invoke', capabilityId: 'power' }, { type: 'set', capabilityId: 'brightness', value: 101 }]) await assert.rejects(h.connection.execute(request(h, 'light.lamp', command)));
  const valid = request(h, 'cover.blind', { type: 'invoke', capabilityId: 'open' });
  await assert.rejects(h.connection.execute({ ...valid, service: 'unlock' }), { code: 'INVALID_COMMAND' });
  await assert.rejects(h.connection.execute({ ...valid, revision: 'stale' }), { code: 'STALE_REVISION' });
  await assert.rejects(h.connection.execute({ ...valid, deviceId: 'lock.door' }), { code: 'UNKNOWN_DEVICE' });
  h.update({ 'cover.blind': entity('cover.blind', 'open', { supported_features: 0 }) });
  await assert.rejects(h.connection.execute(valid), { code: 'STALE_REVISION' });
  await assert.rejects(h.connection.execute(request(h, 'cover.blind', valid.command)), { code: 'UNKNOWN_CAPABILITY' });
  assert.equal(h.calls.length, 0);
  h.connection.disconnect();
});

test('unavailable entities and unsynchronized connections cannot accept writes', async () => {
  const h = await ready();
  const command = request(h, 'light.lamp', { type: 'set', capabilityId: 'power', value: true });
  const states = fixture(); states['light.lamp'].state = 'unavailable'; h.update(states);
  await assert.rejects(h.connection.execute(command), { code: 'UNAVAILABLE' });
  h.socket.fire('disconnected');
  assert.equal(h.device('cover.blind').available, false);
  assert.deepEqual(h.device('cover.blind').values, { position: 40, state: 'open' });
  h.socket.fire('ready');
  assert.equal(h.events.at(-1).status, 'syncing');
  await assert.rejects(h.connection.execute(command), { code: 'OFFLINE' });
  h.update(fixture());
  assert.equal(h.events.at(-1).status, 'ready');
  assert.equal(h.device('light.lamp').revision, command.revision);
  assert.equal(h.calls.length, 0);
  h.connection.disconnect();
});

test('failed transport is unknown, explicit HA rejection stays rejected, no retries', async () => {
  for (const [error, code] of [[official.ERR_CONNECTION_LOST, 'NETWORK_ERROR'], [{ type: 'error', error: { code: official.ERR_CONNECTION_LOST } }, 'NETWORK_ERROR'], [new Error('network'), 'NETWORK_ERROR'], [{ code: 'home_assistant_error', message: 'not allowed' }, 'COMMAND_REJECTED']]) {
    let submissions = 0;
    const h = await ready({ callService: async () => { submissions++; throw error; } });
    await assert.rejects(h.connection.execute(request(h, 'cover.blind', { type: 'invoke', capabilityId: 'stop' })), { code });
    assert.equal(submissions, 1);
    h.connection.disconnect();
  }
});

test('late receipts after disconnect or after a full reconnect remain unknown', async () => {
  for (const reconnect of [false, true]) {
    const service = deferred();
    const h = await ready({ callService: () => service.promise });
    const result = h.connection.execute(request(h, 'cover.blind', { type: 'invoke', capabilityId: 'stop' }));
    if (reconnect) { h.socket.fire('disconnected'); h.socket.fire('ready'); h.update(fixture()); }
    else h.connection.disconnect();
    service.resolve();
    await assert.rejects(result, { code: 'NETWORK_ERROR' });
    h.connection.disconnect();
  }
});

test('disconnect removes listeners, snapshots are detached, unsubscribe removes observer', async () => {
  const h = await ready();
  const received = [];
  const unsubscribe = h.connection.subscribe(event => received.push(event));
  received[1].devices[0].spec.capabilities.length = 0;
  assert.equal(h.device('cover.blind').spec.capabilities.length, 5);
  const count = received.length;
  unsubscribe();
  h.connection.disconnect();
  assert.equal(received.length, count);
  assert.equal(h.socket.listenerCount(), 0);
  assert.equal(h.unsubscriptions(), 1);
  assert.equal(h.socket.closed, 1);
  const events = h.events.length;
  h.update(fixture());
  h.socket.fire('ready');
  assert.equal(h.events.length, events);
});

test('disconnect during initial connect closes late sockets without resurrecting the session', async () => {
  const created = deferred();
  const h = harness({ createConnection: () => created.promise });
  const pending = h.connection.connect();
  h.connection.disconnect();
  created.resolve(h.socket);
  await assert.rejects(pending, { code: 'CONNECT_CANCELLED' });
  assert.equal(h.socket.closed, 1);
  assert.equal(h.socket.listenerCount(), 0);
  assert.deepEqual(h.events.at(-1), { type: 'devices', devices: [] });
});

test('setup and reconnect authentication errors expose status, disable devices and remove listeners', async () => {
  const failing = harness({ subscribeEntities: () => { throw new Error('subscribe failed'); } });
  await assert.rejects(failing.connection.connect());
  assert.equal(failing.socket.listenerCount(), 0);
  assert.equal(failing.events.at(-2).status, 'error');
  const h = await ready();
  h.socket.fire('reconnect-error');
  assert.equal(h.events.at(-2).status, 'error');
  assert.equal(h.device('cover.blind').available, false);
  h.connection.disconnect();
});

test('official 9.8.1 connected guard rejects suspension queue writes and never replays them', async () => {
  const sent = [];
  const handlers = new Map();
  const ws = {
    OPEN: 1, readyState: 1, haVersion: '2026.11.0',
    addEventListener(event, listener) { if (!handlers.has(event)) handlers.set(event, new Set()); handlers.get(event).add(listener); },
    removeEventListener(event, listener) { handlers.get(event)?.delete(listener); },
    close() { this.readyState = 3; for (const listener of handlers.get('close') ?? []) listener(); },
    send(message) {
      const parsed = JSON.parse(message);
      sent.push(parsed);
      // A fake server answers only the deliberately queued diagnostic ping.
      if (parsed.type === 'ping') queueMicrotask(() => { for (const listener of handlers.get('message') ?? []) listener({ data: JSON.stringify({ type: 'pong', id: parsed.id }) }); });
    },
  };
  const reconnected = deferred();
  const socket = new official.Connection(ws, { createSocket: async () => { ws.readyState = 1; reconnected.resolve(); return ws; }, setupRetry: 0 });
  let update;
  const connection = createHomeAssistantConnection({ auth: {}, client: { ...official, createConnection: async () => socket, subscribeEntities: (_socket, listener) => { update = listener; return () => {}; } } });
  let device;
  connection.subscribe(event => { if (event.type === 'devices') device = event.devices[0]; });
  await connection.connect(); update(fixture());
  const command = { deviceId: device.id, revision: device.revision, command: { type: 'invoke', capabilityId: 'stop' } };
  const suspension = deferred();
  socket.suspendReconnectUntil(suspension.promise);
  socket.suspend();
  assert.equal(socket.connected, false);
  suspension.resolve();
  await Promise.resolve(); // Official client now initializes its suspension queue.
  // A non-command ping shows the official sendMessagePromise queue semantics
  // without touching its private fields. Reconnect should replay only this ping.
  const queued = socket.ping();
  await assert.rejects(connection.execute(command), { code: 'OFFLINE' });
  assert.equal(sent.some(message => message.type === 'call_service'), false);
  await reconnected.promise;
  await queued;
  assert.deepEqual(sent.map(message => message.type), ['ping']);
  assert.equal(socket.connected, true);
  connection.disconnect();
  assert.equal(sent.some(message => message.type === 'call_service'), false);
});

test('auth helper forces memory token persistence, supports disconnect and revokes on logout', async () => {
  let options;
  let revocations = 0;
  let disconnected = 0;
  let forbiddenPersistence = 0;
  const auth = { revoke: async () => { revocations++; options.saveTokens(null); } };
  const helper = createHomeAssistantAuth({ client: { getAuth: async input => { options = input; input.saveTokens({ access_token: 'fixture' }); return auth; } }, hassUrl: 'https://ha.example', saveTokens: () => forbiddenPersistence++, loadTokens: async () => { forbiddenPersistence++; } });
  const first = helper.getAuth();
  assert.equal(helper.getAuth(), first);
  assert.equal(await first, auth);
  assert.equal(await helper.getAuth(), auth);
  assert.equal(options.limitHassInstance, true);
  const tokens = await options.loadTokens(); tokens.access_token = 'mutated';
  assert.deepEqual(await options.loadTokens(), { access_token: 'fixture' });
  helper.disconnect({ disconnect: () => disconnected++ });
  assert.deepEqual(await options.loadTokens(), { access_token: 'fixture' });
  await helper.logout({ disconnect: () => disconnected++ });
  options.saveTokens({ access_token: 'late refresh' });
  assert.equal(await options.loadTokens(), null);
  assert.equal(disconnected, 2);
  assert.equal(revocations, 1);
  assert.equal(forbiddenPersistence, 0);
});

test('logout clears local auth even if revocation fails and ignores pending late auth', async () => {
  let options;
  const pending = deferred();
  const helper = createHomeAssistantAuth({ client: { getAuth: input => { options = input; return pending.promise; } } });
  const result = helper.getAuth();
  await helper.logout();
  options.saveTokens({ access_token: 'late' });
  pending.resolve({});
  await assert.rejects(result, /cancelled/);
  assert.equal(await options.loadTokens(), null);
  const failedRevoke = createHomeAssistantAuth({ client: { getAuth: async input => { options = input; input.saveTokens({ access_token: 'fixture' }); return { revoke: async () => { throw new Error('offline'); } }; } } });
  await failedRevoke.getAuth();
  await assert.rejects(failedRevoke.logout(), /offline/);
  assert.equal(await options.loadTokens(), null);
});

test('browser session factory preserves app route through OAuth and supports callback without URL input', async () => {
  for (const callback of [false, true]) {
    let options;
    let replacement;
    let revoked = false;
    const location = { href: `https://flowthing.example/?app=home-assistant&extra=kept${callback ? '&auth_callback=1&code=fixture&state=fixture' : ''}` };
    const session = await createHomeAssistantSession({ url: callback ? '' : 'https://ha.example/', client: { getAuth: async input => { options = input; return { revoke: async () => { revoked = true; } }; }, createConnection() {}, subscribeEntities() {}, callService() {} }, location, history: { replaceState: (_state, _unused, url) => { replacement = url; } } });
    assert.equal(options.hassUrl, callback ? undefined : 'https://ha.example');
    assert.equal(options.limitHassInstance, !callback);
    assert.equal(options.redirectUrl, 'https://flowthing.example/?app=home-assistant&extra=kept');
    assert.equal(replacement, callback ? options.redirectUrl : undefined);
    assert.equal(typeof session.connection.connect, 'function');
    await session.logout();
    assert.equal(revoked, true);
  }
});

test('session factory rejects non-HTTP and credential-bearing instance URLs', async () => {
  for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'https://user:password@ha.example', 'https://ha.example/?token=fixture']) await assert.rejects(createHomeAssistantSession({ url, client: {}, location: { href: 'https://flowthing.example/' } }), TypeError);
});
