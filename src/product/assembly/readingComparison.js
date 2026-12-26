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

// A generic history role must name the physical quantity. A shared unit
// (especially %) and a shared subject alone cannot identify the reading.
const quantities = new Map([
  ['temperature', /온도|\btemperature\b/i],
  ['humidity', /습도|\bhumidity\b/i],
  ['pressure', /압력|기압|\bpressure\b/i],
  ['flow', /유량|\bflow\b/i],
  ['illuminance', /조도|\billuminance\b/i],
  ['voltage', /전압|\bvoltage\b/i],
  ['current', /전류|\bcurrent\b/i],
  ['concentration', /농도|\b(concentration|pm\s?\d+|co2|voc)\b/i],
  ['other', /전력|\bpower\b/i],
]);

function isMeasurement(cap) {
  if (!cap.unit?.trim()) return false;
  if (cap.role === 'other') return /^[kMGm]?W$/.test(cap.unit);
  return quantities.has(cap.role);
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

// Only remove recognized time and extremum qualifiers. The remaining text
// must still identify the same measurement, including every subject qualifier.
const periodMarker = /(?:^| )(오늘|어제|당일|금일|일간|주간|월간|이번 주|지난 주|이번 달|지난 달|최근 \d+시간|today|yesterday|daily|weekly|monthly|last \d+ hours?)(?= |$)/gi;
const extreme = /(?:^| )(최저|최고|최소|최대|min(?:imum)?|max(?:imum)?)(?= |$)/gi;

function readingLabel(cap) {
  return cap.label.trim().replace(/\s+/g, ' ')
    .replace(/(현재|최저|최고|최소|최대)(?=온도|습도|압력|유량|조도|전력|전압|전류|농도)/g, '$1 ');
}

function historyLabel(cap) {
  const label = readingLabel(cap);
  const periods = [...label.matchAll(periodMarker)];
  const limits = [...label.matchAll(extreme)];
  if (periods.length !== 1 || limits.length !== 1) return;
  return {
    period: periods[0][1],
    low: /^(최저|최소|min)/i.test(limits[0][1]),
    name: label.replace(periodMarker, ' ').replace(extreme, ' ').trim().replace(/\s+/g, ' '),
  };
}

function available(cap) {
  return Number.isFinite(cap.value) && !cap.choices?.length && !cap.stale && !cap.offline &&
    !cap.off && !cap.reason && !cap.feedback && !cap.attention;
}

// Reuse the panel's two data columns. Sharing a header is safe only if
// every row is complete and the heading describes the same measurement.
export function bindReadingColumns(sections) {
  if (sections.length < 2) return null;
  const locations = new Set();
  const rows = [];
  for (const section of sections) {
    const location = section.label?.trim().normalize('NFKC').toLowerCase();
    if (!location || locations.has(location) || section.columns?.length !== 2 ||
        section.items.length !== 2 || section.power || section.shared?.length) return null;
    locations.add(location);
    const cells = section.columns.map(id => section.items.find(c => c.id === id));
    if (cells.some(c => !c || !isReading(c) || !isMeasurement(c) || !available(c) ||
        purposeOf(c) !== 'instant') || cells[0].label === cells[1].label) return null;
    if (rows.length && cells.some((c,i) => metricKey(c,false) !== metricKey(rows[0].cells[i],false))) return null;
    rows.push({section,cells});
  }
  return rows;
}

function matchesReading(current, cap) {
  return cap.role === 'history' && current.unit === cap.unit &&
    current.subject === cap.subject && current.quantity === cap.quantity &&
    current.source?.nodeId === cap.source?.nodeId && current.source?.endpointId === cap.source?.endpointId &&
    current.source?.conversion === cap.source?.conversion;
}

function rangesFor(current, records) {
  if (!available(current)) return [];
  const name = readingLabel(current).replace(/^(현재\s*|current\s+)/i, '');
  if (!quantities.get(current.role)?.test(name) || name.match(extreme) || name.match(periodMarker)) return [];

  const byPeriod = new Map();
  for (const { cap } of records) {
    if (!matchesReading(current, cap)) continue;
    const parsed = historyLabel(cap);
    if (!parsed || parsed.name !== name) continue;
    if (!byPeriod.has(parsed.period)) byPeriod.set(parsed.period, { lows: [], highs: [] });
    const group = byPeriod.get(parsed.period);
    if (parsed.low) group.lows.push(cap);
    else group.highs.push(cap);
  }

  const ranges = [];
  for (const [period, { lows, highs }] of byPeriod) {
    if (lows.length !== 1 || highs.length !== 1) continue;
    const [low] = lows;
    const [high] = highs;
    if (!available(low) || !available(high) || low.value > high.value || low.period !== high.period) continue;
    ranges.push({ period, low, high });
  }
  return ranges;
}

// Resolve the ID-only plan against this render's samples. Unpaired records
// retain their original groups, labels, notices and location order.
export function bindReadingComparison(sections, plan) {
  const locations = new Map(sections.map(section => [section.id, section]));
  const bind = ({ sectionId, id }) => {
    const section = locations.get(sectionId);
    return { section, cap: section.items.find(item => item.id === id) };
  };
  const support = plan.support.map(refs => refs.map(bind));
  // Use the plan's shared metric order even when a location lists its items in reverse.
  const records = new Map();
  for (const row of support.flat()) {
    if (!records.has(row.section)) records.set(row.section,[]);
    records.get(row.section).push(row);
  }
  const primary = plan.primary.map(bind);
  const paired = new Set();
  for (const row of primary) {
    row.ranges = rangesFor(row.cap, records.get(row.section) ?? []);
    for (const { low, high } of row.ranges) {
      paired.add(low);
      paired.add(high);
    }
  }
  return {
    primary,
    support: support.map(rows => rows.filter(({ cap }) => !paired.has(cap))).filter(rows => rows.length),
  };
}
