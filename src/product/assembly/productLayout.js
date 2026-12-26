// Frozen v2 projection for validating existing files only. New screens use v3 tasks.
const roleOrder = ['power', 'temperature', 'humidity', 'coolTarget', 'heatTarget', 'temperatureTarget', 'mode',
  'fanMode', 'fanPercent', 'brightness', 'colorTemperature', 'volume', 'playback',
  'fridgeTarget', 'door', 'alarm', 'position', 'motion', 'targetPosition',
  'washerState', 'program', 'water', 'action', 'other'];
const sensorRoles = new Map([['TemperatureMeasurement', 'temperature'], ['RelativeHumidityMeasurement', 'humidity']]);
const patterns = ['Binary', 'Linear', 'State', 'Action', 'Info'];

function roleOf(cap) {
  if (roleOrder.includes(cap.role)) return cap.role;
  if (cap.pattern === 'Info') return sensorRoles.get(cap.cluster ?? cap.matterCluster) ?? 'other';
  if (cap.pattern === 'Action') return 'action';
  if (cap.pattern === 'Binary' && (cap.cluster ?? cap.matterCluster) === 'OnOff') return 'power';
  return 'other';
}

// Pair compatible values only when they are unique within the same zone.
// Presentation never grants permission or determines a heating/cooling mode.
function describeGroup(items) {
  const described = items.map(cap => ({ ...cap, role: roleOf(cap) }));
  const unique = (pattern, unit) => {
    const candidates = described.filter(c => c.pattern === pattern && c.unit === unit);
    return candidates.length === 1 ? candidates[0] : null;
  };
  const target = unique('Linear', '°C');
  const current = unique('Info', '°C');
  if (target?.role === 'other' && current && ['temperature', 'other'].includes(current.role)) {
    target.role = 'temperatureTarget';
    current.role = 'temperature';
  }
  const white = unique('Linear', 'K');
  const brightness = unique('Linear', '%');
  if (white?.role === 'other' && brightness?.role === 'other' && brightness.presentation?.intent === 'magnitude') {
    brightness.role = 'brightness';
    white.role = 'colorTemperature';
  }
  return described;
}

function kindOf(items) {
  const roles = new Set(items.map(c => c.role));
  if (roles.has('washerState') || roles.has('water')) return 'washer';
  if (roles.has('fridgeTarget')) return 'fridge';
  if (roles.has('coolTarget') || roles.has('heatTarget') || roles.has('temperatureTarget')) return 'climate';
  if (roles.has('position') || roles.has('targetPosition')) return 'cover';
  if (roles.has('volume') || roles.has('playback')) return 'speaker';
  if (roles.has('brightness') || roles.has('colorTemperature')) return 'light';
  return items.every(c => c.pattern === 'Info') ? 'sensor' : 'generic';
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function legacyProductLayout(capabilities) {
  const groups = new Map();
  for (const cap of capabilities) {
    const id = cap.groupId ?? 'device';
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(cap);
  }
  return [...groups].sort(([a], [b]) => compare(a, b)).map(([id, items]) => {
    const labels = new Set(items.map(c => c.groupLabel).filter(Boolean));
    if (labels.size > 1) throw Error(`${id}: conflicting group labels`);
    const label = [...labels][0] ?? (groups.size > 1 ? id : '');
    const sorted = describeGroup(items).sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role)
      || patterns.indexOf(a.pattern) - patterns.indexOf(b.pattern)
      || compare(a.id, b.id));
    return { id, label, kind: kindOf(sorted), bindings: sorted.map(({ id, role }) => ({ id, role })) };
  });
}

export function bindGroups(groups, classified) {
  const byId = new Map(classified.map(c => [c.id, c]));
  return groups.map(({ bindings, ...group }) => ({
    ...group,
    kind: group.kind ?? summaryKind(group.tasks, bindings),
    capabilities: bindings.map(({ id, role }) => {
      const cap = byId.get(id);
      const bounds = cap.pattern === 'Linear' ? { min: 0, max: 100, step: 1 } : {};
      return { ...bounds, ...cap, role };
    }),
  }));
}

// Compatibility metadata for v2 consumers. V3 rendering uses every task.
function summaryKind(tasks, bindings) {
  const roles = new Set(bindings.map(b => b.role));
  const core = tasks.filter(task => !['metrics', 'settings'].includes(task.pattern));
  if (new Set(core.map(t => t.pattern)).size > 1) return 'mixed';
  switch (core[0]?.pattern) {
    case 'compare': return roles.has('fridgeTarget') ? 'fridge'
      : ['coolTarget', 'heatTarget', 'temperatureTarget'].some(role => roles.has(role)) ? 'climate' : 'generic';
    case 'operation': return roles.has('washerState') ? 'washer' : 'generic';
    case 'media': return 'speaker';
    case 'level': return 'light';
    case 'position': return 'cover';
    default: return tasks.every(t => t.pattern === 'metrics') ? 'sensor' : 'generic';
  }
}
