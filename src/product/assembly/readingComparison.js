import { isSupply, purposeOf, signalKind } from './purpose.js';

// A role or unit on its own is insufficient. Match the complete measurement
// label (including period), subject, quantity and exact unit across locations.
function metricKey(cap, hasStale) {
  // derivePanelState drops the current qualifier when marking a last sample.
  // Keep the actual display label on the bound capability.
  const label = cap.stale ? cap.label.replace(/^마지막 측정 · /, '') :
    hasStale ? cap.label.replace(/^현재\s*/, '') : cap.label;
  return JSON.stringify([cap.role, cap.quantity, cap.subject, cap.unit, label]);
}

function isReading(cap) {
  return cap.pattern === 'Info' && cap.readOnly && (!cap.control || cap.control === 'reading') &&
    !cap.command && !cap.write && !cap.writable && !cap.action && !cap.observationId &&
    !cap.attention && !signalKind(cap) && cap.role !== 'power' &&
    cap.label?.trim() && cap.label !== cap.id;
}

function isMeasurement(cap) {
  if (!cap.unit?.trim()) return false;
  if (cap.role === 'other') return /^[kMGm]?W$/.test(cap.unit);
  return ['temperature', 'humidity', 'pressure', 'flow', 'illuminance', 'voltage', 'current',
    'concentration'].includes(cap.role);
}

// The IDs are a projection of the bound panel, never snapshots of its values.
export function planReadingComparison(sections) {
  if (!Array.isArray(sections) || sections.length < 2) return null;
  const hasStale = sections.some(section => section.items.some(cap => cap.stale));
  const locations = new Set();
  const zones = new Set();
  const ids = new Set();
  const primary = [];
  const history = new Map();
  const supplies = new Map();
  let measurement;
  for (const section of sections) {
    const location = section.label?.trim().normalize('NFKC').toLowerCase();
    if (!location || locations.has(location) || zones.has(section.id) || section.power || section.powerId ||
        section.off || section.alarmActive || section.shared?.length ||
        section.tasks.some(task => task.pattern !== 'metrics' || task.reason === 'attention')) return null;
    locations.add(location);
    zones.add(section.id);

    const seen = new Set();
    let current;
    for (const cap of section.items) {
      if (!isReading(cap) || ids.has(cap.id) || (cap.groupId && cap.groupId !== section.id)) return null;
      ids.add(cap.id);
      const key = metricKey(cap, hasStale);
      if (seen.has(key)) return null;
      seen.add(key);
      const ref = { sectionId: section.id, id: cap.id };
      const purpose = purposeOf(cap);
      if (purpose === 'history' || purpose === 'maintenance' || isSupply(cap)) {
        const groups = purpose === 'history' ? history : supplies;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(ref);
      } else {
        // Leave simultaneous quantities in the panel's existing matching columns.
        if (current || purpose !== 'instant' || !isMeasurement(cap)) return null;
        if (measurement && measurement !== key) return null;
        measurement = key;
        current = ref;
      }
    }
    if (!current) return null;
    primary.push(current);
  }
  return { primary, support: [...history.values(), ...supplies.values()] };
}
