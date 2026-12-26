import { alertQuantity, isAirMeasurement, isSupport, purposeOf, runField, signalKind, words } from './purpose.js';

const targetRoles = new Map([
  ['coolTarget', 'temperature'], ['heatTarget', 'temperature'],
  ['fridgeTarget', 'temperature'], ['temperatureTarget', 'temperature'],
  ['humidityTarget', 'humidity'], ['targetPosition', 'position'],
]);
const observationRoles = new Set(targetRoles.values());

// Only whole quantity words have aliases. Preserve every subject word, including
// qualifiers and zone numbers. Unknown quantities can be supplied as metadata.
const aliases = new Map([
  ['온도', 'temperature'], ['temp', 'temperature'], ['습도', 'humidity'],
  ['위치', 'position'], ['압력', 'pressure'], ['속도', 'speed'], ['풍속', 'airspeed'],
  ['유량', 'flow'], ['수위', 'level'], ['밝기', 'brightness'], ['조도', 'illuminance'],
  ['농도', 'concentration'], ['수분', 'moisture'], ['음량', 'volume'], ['전력', 'power'],
  ['전압', 'voltage'], ['길이', 'length'], ['무게', 'weight'], ['풍량', 'airflow'],
  ['주파수', 'frequency'], ['거리', 'distance'], ['염도', 'salinity'], ['개도', 'opening'],
]);
const quantities = new Set(aliases.values());

// Only strip known control nouns. Shared prefixes, units and generic "mode"
// labels do not identify a subject. Never tokenize a fallback identifier.
const modeSuffix = /(?:\s+mode|\s*모드)$/u;
const levelSuffix = /(?:\s+(?:intensity|strength|speed|level|output|brightness|volume)|\s*(?:세기|강도|속도|밝기|음량|출력))$/u;

function settingFacts(cap) {
  const purpose = purposeOf(cap);
  if (isSupport(purpose) || cap.role === 'power' || cap.observationId !== undefined) return;
  const subject = cap.subject?.trim() || undefined;
  const mode = purpose === 'mode' || modeSuffix.test(words(cap.role)) ||
    (subject && cap.pattern === 'State' && purpose === 'unknown');
  if (mode ? cap.pattern !== 'State' : !['Linear', 'State'].includes(cap.pattern)) return;
  const label = cap.label === cap.id ? '' : words(cap.label);
  const suffix = mode ? modeSuffix : levelSuffix;
  const subjects = [label, words(cap.quantity), words(cap.role)].filter(t => suffix.test(t))
    .map(t => t.replace(suffix, '').trim()).filter(Boolean);
  if (new Set(subjects).size > 1 || (!subject && !subjects.length)) return;
  return { cap, mode, subject, name: subjects[0] };
}

// Resolve both ends against the original pool, before any task consumes a
// control. Removing an ambiguous candidate must never manufacture a match.
export function settingPairs(items) {
  const settings = items.map(settingFacts).filter(Boolean);
  const modes = settings.filter(s => s.mode);
  const adjustments = settings.filter(s => !s.mode);
  const matches = new Map();
  const claim = (from, to) => matches.set(from, matches.has(from) ? null : to);
  for (const adjustment of adjustments) {
    for (const mode of modes) {
      if (adjustment.subject !== mode.subject) continue;
      if (adjustment.name && mode.name && adjustment.name !== mode.name) continue;
      claim(adjustment, mode);
      claim(mode, adjustment);
    }
  }
  const pairs = new Map();
  for (const adjustment of adjustments) {
    const mode = matches.get(adjustment);
    if (mode && matches.get(mode) === adjustment) pairs.set(adjustment.cap, mode.cap);
  }
  return pairs;
}

// An embedded mode can select a target in the renderer. Only accept the
// entire set of targets it describes, with a unique mode in the original pool.
export function thermalMode(items, targets, pairs = settingPairs(items)) {
  const applies = (mode, target) => {
    if (mode.subject && target.subject && mode.subject !== target.subject) return false;
    const cluster = mode.cluster ?? mode.matterCluster;
    const source = target.cluster ?? target.matterCluster;
    if (cluster && source && cluster !== source) return false;
    return (mode.subject && mode.subject === target.subject) ||
      (cluster === 'Thermostat' && source === cluster);
  };
  const modes = items.filter(c => c.role === 'mode' && ['Info', 'State'].includes(c.pattern) &&
    targets.some(t => applies(c, t)));
  const [mode] = modes;
  if (modes.length !== 1 || !targets.every(t => applies(mode, t))) return;
  if (items.some(c => !targets.includes(c) && (pairs.get(c) === mode ||
      (targetRoles.has(c.role) && applies(mode, c))))) return;
  return mode;
}

// This is adjacency evidence only. A representative event never grants a
// command, declares a cause, or consumes a target's observation.
export function readingContext(signals, readings) {
  const result = new Map();
  for (const reading of readings) {
    const elapsed = runField(reading) === 'elapsedTime';
    const air = isAirMeasurement(reading);
    if (reading.readOnly === false || reading.writable || reading.command || reading.write || reading.observationId) continue;
    const candidates = signals.filter(signal => {
      if (signal.subject && reading.subject && signal.subject !== reading.subject) return false;
      if (signal.observationId !== undefined) return signal.observationId === reading.id;
      if (signal.subject !== reading.subject) return false;
      const kind = signalKind(signal);
      if (elapsed) return kind === 'detection' || kind === 'alarm';
      if (kind === 'quality' && air) return true;
      if (kind !== 'alarm') return false;
      const source = alertQuantity(signal);
      return source && source === alertQuantity(reading) && purposeOf(reading) === 'instant';
    });
    if (candidates.length !== 1) continue;
    const [owner] = candidates;
    const peers = result.get(owner) ?? [];
    peers.push(reading);
    result.set(owner, peers);
  }
  for (const [signal, peers] of result) {
    // The overall quality rating may have several contributing pollutants.
    // An event duration or a specific alarm measurement must be unique.
    const timers = peers.filter(c => runField(c) === 'elapsedTime');
    const measures = peers.filter(c => !timers.includes(c));
    result.set(signal, [
      ...(timers.length === 1 ? timers : []),
      ...(signalKind(signal) === 'quality' || measures.length === 1 ? measures : []),
    ]);
  }
  return result;
}

const normalize = value => (value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
const targets = new Set(['target', 'desired', 'goal', 'set', 'setting', 'setpoint', '목표', '설정', '희망', '설정값', '목표값']);
const readings = new Set(['current', 'actual', 'measured', 'present', '현재', '측정', '실측', '측정값', '현재값']);
const modifiers = new Set(['value', 'reading', 'sensor', '값', '센서']);

// A target marker can occur before or after the subject. Once modifiers are
// removed, the final word must name a quantity and the entire subject must match.
function labelFacts(item) {
  // DeviceSpec uses the identifier as a fallback display label.
  const label = item.label === item.id ? '' : normalize(item.label);
  const words = label.replace(/[\s_():-]+/gu, ' ').trim()
    .replace(/\bset point\b/gu, 'setpoint')
    .replace(/\bflow rate\b/gu, 'flow')
    .replace(/(^| )(현재|측정|실측|목표|설정|희망)(온도|습도|위치|압력|속도)(?= |$)/gu, '$1$2 $3')
    .split(' ');
  const terms = words.filter(word => !targets.has(word) && !readings.has(word) && !modifiers.has(word));
  const noun = terms.pop();
  const quantity = aliases.get(noun) ?? noun;
  return {
    target: words.some(word => targets.has(word)),
    reading: words.some(word => readings.has(word)),
    quantity: quantities.has(quantity) ? quantity : '',
    subject: terms.join(' '),
  };
}

function facts(item) {
  const label = labelFacts(item);
  const targetRole = targetRoles.get(item.role);
  const observationRole = observationRoles.has(item.role) ? item.role : '';
  const linked = item.observationId !== undefined;
  const subject = item.subject?.trim();
  const quantity = item.quantity?.trim();
  const metadata = !!subject && !!quantity;
  const measure = normalize(quantity);
  const known = new Set([targetRole, observationRole, aliases.get(measure) ?? measure, label.quantity].filter(Boolean));
  const unit = (item.unit ?? '').normalize('NFKC').trim();
  const [physicalQuantity] = known;
  return {
    id: item.id, role: item.role, observationId: item.observationId,
    unit, subject, quantity, physicalQuantity, label, metadata,
    conflict: known.size > 1 || (physicalQuantity === 'temperature' && unit === '%') ||
      (physicalQuantity && physicalQuantity !== 'temperature' && ['°C', '°F'].includes(unit)),
    target: ['Linear', 'State', 'Info'].includes(item.pattern) && !observationRole && !label.reading &&
      (targetRole || linked || (item.pattern === 'Linear' && (label.target || metadata))),
    observation: item.pattern === 'Info' && !targetRole && !linked && !label.target &&
      item.readOnly !== false && !item.writable && !item.write && !item.command,
  };
}

function evidenceFor(target, observation) {
  if (target.conflict || observation.conflict) return;
  if (target.unit && observation.unit && target.unit !== observation.unit) return;
  if (target.physicalQuantity && observation.physicalQuantity && target.physicalQuantity !== observation.physicalQuantity) return;
  if (target.quantity && observation.quantity && target.quantity !== observation.quantity) return;
  if (target.subject && observation.subject && target.subject !== observation.subject) return;
  const differentLabels = target.label.quantity && observation.label.quantity &&
    target.label.subject !== observation.label.subject;
  if (target.observationId !== undefined) {
    // A missing qualifier is not a contradiction for an explicit link.
    // Two different named subjects are still disqualifying.
    if (differentLabels && target.label.subject && observation.label.subject) return;
    if (target.observationId === observation.id) return 'declared';
    return;
  }
  if (differentLabels || target.subject !== observation.subject) return;
  if (targetRoles.has(target.role) && targetRoles.get(target.role) === observation.role) return 'role';
  if (target.metadata && observation.metadata) return 'semantic';
  if (target.label.target && target.label.quantity && target.label.quantity === observation.label.quantity) return 'semantic';
}

/**
 * Resolve one classified physical group. A declared ID is binding. Otherwise
 * require paired roles, exact subject and quantity metadata, or matching labels.
 * Count all claims before discarding ties so an ambiguous target cannot make a
 * competing target appear unique. Heating and cooling may share a reading.
 */
export function inferRelations(items) {
  const capabilities = items.map(facts);
  const observations = capabilities.filter(item => item.observation);
  const candidates = [];
  const owners = new Map();
  for (const target of capabilities.filter(item => item.target)) {
    const matches = [];
    for (const observation of observations) {
      const evidence = evidenceFor(target, observation);
      if (!evidence) continue;
      matches.push({ targetId: target.id, observationId: observation.id, evidence });
      if (!owners.has(observation.id)) owners.set(observation.id, new Set());
      owners.get(observation.id).add(target);
    }
    if (matches.length === 1) candidates.push(matches[0]);
  }
  const pairs = [];
  for (const pair of candidates) {
    const claimants = owners.get(pair.observationId);
    const roles = new Set([...claimants].map(item => item.role));
    if (claimants.size === 1 || (claimants.size === 2 && roles.has('coolTarget') && roles.has('heatTarget'))) {
      pairs.push(pair);
    }
  }
  return pairs.sort((a, b) => a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0);
}
