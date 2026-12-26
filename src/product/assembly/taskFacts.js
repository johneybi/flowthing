import { inferRelations } from './capabilityRelations.js';
import { runField } from './purpose.js';

const clusterRoles = new Map([
  ['TemperatureMeasurement', 'temperature'], ['RelativeHumidityMeasurement', 'humidity'],
  ['OnOff', 'power'],
]);

// These are source facts. Never consult a proposed layout to determine a label,
// command, endpoint, read permission or relationship.
export function taskFacts(capabilities) {
  const zones = new Map();
  for (const cap of capabilities) {
    const id = cap.groupId ?? 'device';
    if (!zones.has(id)) zones.set(id, []);
    const role = cap.role ?? clusterRoles.get(cap.cluster ?? cap.matterCluster)
      ?? (cap.pattern === 'Action' ? 'action' : 'other');
    zones.get(id).push({ ...cap, role });
  }
  return [...zones].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([id, items]) => {
    const labels = new Set(items.map(c => c.groupLabel).filter(Boolean));
    if (labels.size > 1) throw Error(`${id}: conflicting group labels`);
    const label = [...labels][0] ?? (zones.size > 1 ? id : '');
    const links = inferRelations(items);
    return { id, label, items, links, operation: operationMembers(items) };
  });
}

export const setpointRoles = new Set(['coolTarget', 'heatTarget', 'temperatureTarget', 'humidityTarget', 'fridgeTarget']);
export const stateRoles = new Set(['operationState', 'washerState']);

function operationState(items) {
  const states = items.filter(c => stateRoles.has(c.role));
  return states.length === 1 && states[0].pattern === 'Info' ? states[0] : undefined;
}

// Labels can qualify a readout, never authorize an action. Do not apply the
// previous run's time to a timer setting or a different process in the zone.
export function runReadings(items) {
  const state = operationState(items);
  if (!state) return [];
  const claimed = new Set(items.map(c => c.observationId).filter(Boolean));
  const competing = items.some(c => ['playback', 'motion'].includes(c.role) && c.pattern === 'Info');
  const fields = new Map();
  for (const c of items) {
    if (c.pattern !== 'Info' || c.requiresPower === false || c.readOnly === false ||
        c.writable || c.write || c.command || c.observationId || claimed.has(c.id)) continue;
    const field = runField(c);
    if (!field || (c.subject && c.subject !== state.subject) || (competing && !c.subject)) continue;
    // Two readings of the same kind may describe separate runs. Never choose
    // between them by display order, value, or opaque identifier.
    fields.set(field, fields.has(field) ? null : c);
  }
  return [...fields.values()].filter(Boolean);
}

function operationMembers(items) {
  const state = operationState(items);
  if (!state) return [];
  const setup = ['program', 'water'].flatMap(role => {
    const choices = items.filter(c => c.role === role && c.pattern !== 'Action');
    return choices.length === 1 && compatibleSubjects(state, choices[0]) ? choices : [];
  });
  return [state, ...runReadings(items), ...setup,
    ...items.filter(c => actionFamily(c, items) === 'operation' && compatibleSubjects(state, c))];
}

export function compatibleSubjects(a, b) {
  return !a?.subject || !b?.subject || a.subject === b.subject;
}

export const isAdjustment = c => ['Linear', 'Info'].includes(c.pattern);

const actionFamilies = new Map([['MediaPlayback', 'media'], ['OperationalState', 'operation'], ['WindowCovering', 'position']]);

export function actionFamily(cap, items) {
  if (cap.pattern !== 'Action') return null;
  const name = cap.command?.action ?? cap.action;
  const matches = [];
  if (['start', 'pause', 'resume', 'stop'].includes(name) && items.some(c => stateRoles.has(c.role))) matches.push('operation');
  if (['play', 'pause', 'previous', 'next', 'stop'].includes(name) && items.some(c => c.role === 'playback')) matches.push('media');
  if (['open', 'stop', 'close'].includes(name) && items.some(c => c.role === 'motion')) matches.push('position');
  const cluster = cap.cluster ?? cap.matterCluster;
  const specific = actionFamilies.get(cluster);
  if (specific) return matches.includes(specific) ? specific : null;
  return matches.length === 1 ? matches[0] : null;
}

export function outsideRange(cap, value) {
  return cap.pattern === 'Linear' && value != null &&
    (!Number.isFinite(value) || value < (cap.min ?? 0) || value > (cap.max ?? 100));
}

export function needsCorrection(cap) {
  const value = cap.value ?? cap.defaultValue;
  if (outsideRange(cap, cap.value)) return true;
  if (cap.pattern === 'Info' && (stateRoles.has(cap.role) && value === '오류' ||
      cap.role === 'alarm' && value === true)) return true;
  return cap.pattern === 'State' && value != null && !cap.options?.some(o => (o.value ?? o) === value);
}
