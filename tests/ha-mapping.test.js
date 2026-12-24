import test from 'node:test';
import assert from 'node:assert/strict';
import { mapEntities } from '../src/product/connections/home-assistant/index.js';
import { validateDeviceSpec } from '../src/product/assembly/validateDeviceSpec.js';

// Official HA fields/feature values: cover/const.py; light entity color modes.
const entity = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const cover = (attributes = {}, state = 'open') => mapEntities({ 'cover.blind': entity('cover.blind', state, { supported_features: 15, ...attributes }) })[0];
const light = (attributes = {}, state = 'on') => mapEntities({ 'light.lamp': entity('light.lamp', state, attributes) })[0];
const capabilityIds = device => device.spec.capabilities.map(capability => capability.id);

test('cover feature flags map independently to valid Flowthing capabilities', () => {
  for (const [flags, expected] of [[0, ['state']], [1, ['open', 'state']], [2, ['close', 'state']], [4, ['position', 'state']], [8, ['stop', 'state']], [15, ['position', 'open', 'close', 'stop', 'state']], [240, ['state']]]) {
    const device = cover({ supported_features: flags });
    assert.deepEqual(capabilityIds(device), expected);
    assert.deepEqual(validateDeviceSpec(device.spec), []);
  }
  assert.deepEqual(capabilityIds(cover({ supported_features: '15' })), ['state']);
  assert.deepEqual(capabilityIds(cover({ supported_features: -1 })), ['state']);
});

test('cover position is observed only when present, valid and supported', () => {
  const missing = cover();
  assert.equal(Object.hasOwn(missing.values, 'position'), false);
  assert.equal(Object.hasOwn(missing.spec.capabilities[0], 'defaultValue'), false);
  assert.deepEqual(missing.spec.capabilities[0].presentation, { intent: 'magnitude' });
  for (const value of [0, 43, 100]) assert.equal(cover({ current_position: value }).values.position, value);
  for (const value of [null, undefined, '40', -1, 101, 40.5, NaN]) assert.equal(Object.hasOwn(cover({ current_position: value }).values, 'position'), false);
  assert.equal(Object.hasOwn(cover({ supported_features: 0, current_position: 50 }).values, 'position'), false);
  assert.equal(Object.hasOwn(cover({}, 'closed').values, 'position'), false);
});

test('light color modes declare brightness, legacy feature bits and values do not grant it', () => {
  for (const mode of ['brightness', 'color_temp', 'hs', 'xy', 'rgb', 'rgbw', 'rgbww', 'white']) {
    const device = light({ supported_color_modes: [mode] });
    assert.deepEqual(capabilityIds(device), ['power', 'brightness']);
    assert.deepEqual(validateDeviceSpec(device.spec), []);
    assert.equal(Object.hasOwn(device.values, 'brightness'), false);
    assert.equal(device.spec.capabilities[1].unit, '%');
    assert.deepEqual(device.spec.capabilities[1].presentation, { intent: 'magnitude' });
  }
  for (const modes of [undefined, null, 'brightness', [], ['onoff'], ['unknown'], ['invented']]) assert.deepEqual(capabilityIds(light({ supported_color_modes: modes, supported_features: 1, brightness: 128 })), ['power']);
});

test('brightness normalizes HA byte values to integer percent without fabricating missing values', () => {
  for (const [raw, percent] of [[0, 0], [1, 0], [64, 25], [128, 50], [254, 100], [255, 100]]) assert.equal(light({ supported_color_modes: ['brightness'], brightness: raw }).values.brightness, percent);
  for (const raw of [undefined, null, -1, 256, '128', NaN, 12.5]) assert.equal(Object.hasOwn(light({ supported_color_modes: ['brightness'], brightness: raw }).values, 'brightness'), false);
  const off = light({ supported_color_modes: ['brightness'] }, 'off');
  assert.deepEqual(off.values, { power: false });
});

test('unknown, unavailable and unrecognized domain states invalidate observations', () => {
  for (const state of ['unknown', 'unavailable', 'unexpected', '', null]) {
    for (const device of [cover({ current_position: 40 }, state), light({ supported_color_modes: ['brightness'], brightness: 128 }, state)]) {
      assert.equal(device.available, false);
      assert.deepEqual(device.values, {});
    }
  }
  for (const state of ['open', 'closed', 'opening', 'closing']) assert.equal(cover({}, state).available, true);
  for (const state of ['on', 'off']) assert.equal(light({}, state).available, true);
});

test('revision follows the spec only and does not follow values or availability', () => {
  const original = cover({ current_position: 25, friendly_name: '거실 커튼' });
  assert.equal(original.revision, cover({ current_position: 75, friendly_name: '거실 커튼' }, 'closing').revision);
  assert.equal(original.revision, cover({ current_position: null, friendly_name: '거실 커튼' }, 'unavailable').revision);
  assert.notEqual(original.revision, cover({ supported_features: 3, friendly_name: '거실 커튼' }).revision);
  const dimmer = light({ supported_color_modes: ['brightness'], brightness: 128 });
  assert.equal(dimmer.revision, light({ supported_color_modes: ['rgb'], brightness: 255 }, 'off').revision);
  assert.notEqual(dimmer.revision, light({ supported_color_modes: ['onoff'] }).revision);
});

test('mapping is detached, deterministic and excludes unsupported domains and mismatched IDs', () => {
  const states = {
    'light.lamp': entity('light.lamp', 'on', { friendly_name: '조명' }),
    'cover.blind': entity('cover.blind', 'open', { supported_features: 15 }),
    'switch.socket': entity('switch.socket', 'on'),
    'light.mismatch': entity('switch.socket', 'on'),
    'light.broken': null,
  };
  const devices = mapEntities(states);
  assert.deepEqual(devices.map(device => device.id), ['cover.blind', 'light.lamp']);
  devices[0].spec.capabilities.length = 0;
  assert.equal(mapEntities(states)[0].spec.capabilities.length, 5);
  assert.equal(mapEntities(states)[1].name, '조명');
  assert.deepEqual(mapEntities(null), []);
  assert.deepEqual(mapEntities([]), []);
});
