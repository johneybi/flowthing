import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers';
import { createHomeAssistantConnection } from '../src/product/connections/home-assistant/connection.js';
import { createLiveRuntime } from '../src/product/runtime/liveRuntime.js';
import { generateBlueprint } from '../src/product/assembly/generateBlueprint.js';
import { validateBlueprint } from '../src/product/assembly/validateBlueprint.js';

test('HA mapping, observed runtime and assembly agree for cover and light without renderer branches', async () => {
  const states = {
    'cover.room': { entity_id: 'cover.room', state: 'open', attributes: { friendly_name: '커튼', supported_features: 15, current_position: 30 } },
    'light.room': { entity_id: 'light.room', state: 'on', attributes: { friendly_name: '조명', supported_color_modes: ['brightness'], brightness: 51 } },
  };
  const calls = [];
  let deliver;
  const socket = { connected: true, addEventListener() {}, removeEventListener() {}, close() { this.connected = false; } };
  const client = {
    async createConnection() { return socket; },
    subscribeEntities(_socket, callback) { deliver = callback; callback(states); return () => { deliver = null; }; },
    async callService(_socket, domain, service, data, target) { calls.push({ domain, service, data, target }); },
  };
  const connection = createHomeAssistantConnection({ auth: {}, client });
  const runtime = createLiveRuntime({ connection });
  try {
    await runtime.start();
    assert.equal(runtime.getSnapshot().status, 'ready');
    for (const descriptor of runtime.getSnapshot().devices) {
      assert.equal(validateBlueprint(generateBlueprint(descriptor.spec), descriptor.spec).ok, true);
    }
    const cover = runtime.dispatch({ deviceId: 'cover.room', type: 'set', capabilityId: 'position', value: 75 });
    const light = runtime.dispatch({ deviceId: 'light.room', type: 'set', capabilityId: 'brightness', value: 50 });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(runtime.getSnapshot().devices.find(item => item.id === 'cover.room').values.position, 30);
    assert.equal(runtime.getSnapshot().devices.find(item => item.id === 'light.room').values.brightness, 20);
    assert.deepEqual(calls, [
      { domain: 'cover', service: 'set_cover_position', data: { position: 75 }, target: { entity_id: 'cover.room' } },
      { domain: 'light', service: 'turn_on', data: { brightness: 128 }, target: { entity_id: 'light.room' } },
    ]);
    states['cover.room'].attributes.current_position = 75;
    states['light.room'].attributes.brightness = 128;
    deliver(states);
    assert.equal((await cover).status, 'observed');
    assert.equal((await light).status, 'observed');
  } finally {
    runtime.dispose();
  }
  assert.equal(deliver, null);
});
