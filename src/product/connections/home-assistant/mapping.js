// HA field/flag sources are recorded in README.md beside this adapter.
const coverFeatures = { open: 1, close: 2, position: 4, stop: 8 };
const brightnessModes = new Set(['brightness', 'color_temp', 'hs', 'xy', 'rgb', 'rgbw', 'rgbww', 'white']);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const percentage = value => Number.isInteger(value) && value >= 0 && value <= 100;
const brightness = value => Number.isInteger(value) && value >= 0 && value <= 255;

const mapCover = (entity, attributes, available) => {
  const flags = Number.isSafeInteger(attributes.supported_features) && attributes.supported_features >= 0 ? attributes.supported_features : 0;
  const capabilities = [];
  const values = {};
  if (flags & coverFeatures.position) {
    // Explicit mapper default: this control describes perceived open extent.
    capabilities.push({ id: 'position', label: '열림 정도', type: 'range', min: 0, max: 100, step: 1, unit: '%', presentation: { intent: 'magnitude' } });
    if (available && percentage(attributes.current_position)) values.position = attributes.current_position;
  }
  for (const [id, label] of [['open', '열기'], ['close', '닫기'], ['stop', '정지']]) {
    if (flags & coverFeatures[id]) capabilities.push({ id, label, type: 'action' });
  }
  capabilities.push({ id: 'state', label: '상태', type: 'info', readOnly: true });
  if (available && ['open', 'closed', 'opening', 'closing'].includes(entity.state)) values.state = entity.state;
  return { capabilities, values };
};

const mapLight = (entity, attributes, available) => {
  const capabilities = [{ id: 'power', label: '전원', type: 'boolean' }];
  const values = {};
  if (available && ['on', 'off'].includes(entity.state)) values.power = entity.state === 'on';
  // Modern HA declares dimming through color modes, not LightEntityFeature bits.
  // Do not infer write permissions from a brightness observation or an effect.
  if (Array.isArray(attributes.supported_color_modes) && attributes.supported_color_modes.some(mode => brightnessModes.has(mode))) {
    capabilities.push({ id: 'brightness', label: '밝기', type: 'range', min: 0, max: 100, step: 1, unit: '%', presentation: { intent: 'magnitude' } });
    if (available && brightness(attributes.brightness)) values.brightness = Math.round(attributes.brightness * 100 / 255);
  }
  return { capabilities, values };
};

/** Normalize the official subscribeEntities dictionary. Unknown observations stay absent. */
export const mapEntities = states => {
  if (!record(states)) return [];
  return Object.entries(states).sort(([a], [b]) => a.localeCompare(b)).flatMap(([id, entity]) => {
    if (!/^(cover|light)\.[a-z0-9_]+$/.test(id) || !record(entity) || entity.entity_id !== id) return [];
    const domain = id.split('.')[0];
    const attributes = record(entity.attributes) ? entity.attributes : {};
    const name = typeof attributes.friendly_name === 'string' && attributes.friendly_name.trim() ? attributes.friendly_name : id;
    const available = (domain === 'cover' ? ['open', 'closed', 'opening', 'closing'] : ['on', 'off']).includes(entity.state);
    const { capabilities, values } = domain === 'cover' ? mapCover(entity, attributes, available) : mapLight(entity, attributes, available);
    const spec = { device: name, room: 'Unassigned', capabilities };
    // A lossless spec fingerprint avoids collisions and does not depend on observations.
    return [{ id, name, spec, revision: `ha.v1:${JSON.stringify(spec)}`, available, values }];
  });
};
