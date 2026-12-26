import { isThreshold, isSupply, purposeOf, signalKind, words } from './purpose.js';
import { sameScope } from './sectionPlan.js';
import { readingContext } from './capabilityRelations.js';

function splitReadings(task, first) {
  const slice = ids => ({ ...task, ids, primaryId:ids[0],
    primaryIds:task.primaryIds.filter(id=>ids.includes(id)),
    contextIds:task.contextIds.filter(id=>ids.includes(id)),
    purposes:task.purposes.filter(p=>ids.includes(p.id)) });
  return [slice(first), { ...slice(task.ids.filter(id=>!first.includes(id))), priority:'secondary' }];
}

// Resolve ties only in the display projection. In particular, a short
// on/off label is not a reason to lead with a peripheral switch.
export function refineFocus(tasks, byId) {
  const [first] = tasks;
  if (!first || tasks.filter(t=>t.priority==='primary').length !== 1) return;
  const cap = t => byId.get(t.primaryId);
  if (first.pattern === 'settings' && first.reason !== 'attention' && cap(first).pattern === 'Binary') {
    const adjustments = tasks.filter(t=>t.pattern === 'settings' && t.ids.length === 1 &&
      cap(t).pattern === 'State' && !cap(t).readOnly && t.purposes[0].purpose === 'adjustment' &&
      sameScope(cap(t),cap(first)));
    if (adjustments.length === 1) {
      const [preferred] = adjustments;
      first.priority = 'secondary';
      preferred.priority = 'primary';
      tasks.splice(tasks.indexOf(preferred),1);
      tasks.unshift(preferred);
    }
  }
  if (first.pattern !== 'metrics') return;
  const readings = first.ids.map(id=>byId.get(id));
  const signals = readings.filter(signalKind);
  const alarms = signals.filter(c=>signalKind(c)==='alarm');
  if (alarms.length === 1 && signals.length > 1 && first.reason !== 'attention') {
    const [alarm] = alarms;
    const related = readingContext(signals,readings.filter(c=>first.contextIds.includes(c.id))).get(alarm) ?? [];
    if (related.length && related.length === first.contextIds.length) {
      tasks.splice(0,1,...splitReadings(first,[alarm.id,...related.map(c=>c.id)]));
    }
  } else if (!signals.length && first.reason === 'observation' && readings.length > 1) {
    // Derived electrical readings and environmental telemetry may arrive
    // alongside a single direct measurement of the controlled output.
    const output = readings.filter(c=>c.role === 'fanPercent' || /^[kmM]?W$/.test(c.unit));
    if (output.length === 1 && readings.every(c=>c===output[0] || ['temperature','humidity',
      'current','voltage'].includes(c.role) || ['V','A'].includes(c.unit))) {
      tasks.splice(0,1,...splitReadings(first,[output[0].id]));
    }
  }
  const modes = tasks.filter(t=>t.pattern === 'settings' && t.ids.length === 1 &&
    (cap(t).pattern === 'Binary' && cap(t).role === 'mode' ||
      cap(t).pattern === 'Info' && cap(t).role === 'fanMode' && cap(first).role === 'fanPercent') &&
      t.reason !== 'attention');
  if (modes.length === 1 && tasks[0].ids.every(id=>sameScope(byId.get(id),cap(modes[0])))) {
    const [mode] = modes;
    tasks.splice(tasks.indexOf(mode),1);
    tasks.splice(1,0,{...mode,placement:'observation-context'});
  }
}

// Proximity only. Never add an observationId, an alarm cause or a command.
// A task with verified context or ambiguous scope remains intact.
export function placeIndependentLimit(tasks, byId) {
  const [event] = tasks;
  if (event.ids.length !== 1 || !['alarm','quality'].includes(signalKind(byId.get(event.primaryId))) ||
      tasks.some(t => t.placement || (t !== event && t.reason === 'attention'))) return;
  const limits = tasks.filter(t => t.pattern === 'settings' && t.ids.length === 1 &&
    t.priority === 'secondary' && (isThreshold(byId.get(t.primaryId)) || byId.get(t.primaryId).role === 'threshold'));
  if (limits.length !== 1) return;
  const [limit] = limits;
  const control = byId.get(limit.primaryId);
  const unit = control.unit || (control.pattern === 'State' && control.subject &&
    control.options.map(o=>String(o.label ?? o.value ?? o).trim().match(/^[+−-]?[\d,.]+\s*([^\d\s.,]+)$/)?.[1])
      .reduce((a,b)=>a === b ? a : null));
  if (!unit || control.observationId || !sameScope(control,byId.get(event.primaryId))) return;
  const matches = [...byId.values()].filter(c => c.pattern === 'Info' &&
    c.unit === unit && sameScope(control,c) && !isSupply(c) && purposeOf(c) === 'instant');
  if (matches.length !== 1) return;
  const [sample] = matches;
  if (signalKind(sample) || sample.label === sample.id || sample.observationId) return;
  // Explicit quantities must agree. For unit-only affinity restrict the
  // visual suggestion to physical dimensions with a single clear reading.
  if (control.quantity && words(control.quantity) !== words(sample.quantity || sample.role)) return;
  const dimension = /^(ppm|ppb|[μµm]g\/m[³3])$/i.test(unit) ? 'concentration'
    : /^(°[CF]|℃)$/.test(unit) ? 'temperature' : null;
  if (!control.quantity && (sample.role !== dimension || /온도|습도|temperature|humidity/i.test(control.label) &&
      !(dimension === 'temperature' && !/습도|humidity/i.test(control.label)))) return;
  const source = tasks.find(t => t.pattern === 'metrics' && t.priority === 'secondary' &&
    t.ids.includes(sample.id) && !t.contextIds?.length && t.ids.every(id => !signalKind(byId.get(id))));
  if (!source) return;
  const [reading,rest] = source.ids.length === 1 ? [source] : splitReadings(source,[sample.id]);
  tasks.splice(tasks.indexOf(source),1,...(rest ? [rest] : []));
  tasks.splice(tasks.indexOf(limit),1);
  tasks.splice(1,0,{ ...reading, placement:'independent-sample' },
    { ...limit, placement:'independent-limit' });
}

// The secondary measurement keeps its own ID, permissions, label and notice.
// Attach only to a unique, same-scope primary with an unused header slot.
export function placeAmbient(regions, group) {
  if (group.parallelLevel || group.columns || group.paired || group.parallelProcess) return regions;
  const [first] = regions;
  if (first?.kind !== 'primary' || regions.filter(r => r.kind === 'primary').length !== 1) return regions;
  const [main] = first.tasks;
  const cap = main.primary;
  const climate = main.pattern === 'compare' && main.observationId &&
    ['temperatureTarget','coolTarget','heatTarget','humidityTarget'].includes(cap.role) &&
    !main.items.some(c => c.role === 'mode') && !main.compact &&
    main.items.filter(c => ['heatTarget','coolTarget'].includes(c.role)).length <= 1;
  const light = main.pattern === 'level' && cap.role === 'brightness' &&
    !main.colors?.some(c => c.role === 'colorMode');
  if (!climate && !light) return regions;
  const role = light ? 'illuminance' : cap.role === 'humidityTarget' ? 'temperature' : 'humidity';
  const matches = regions.filter(r => r.kind === 'observations' && r.tasks.some(t =>
    t.items.some(c => c.role === role && sameScope(c,cap))));
  if (matches.length !== 1) return regions;
  const [region] = matches;
  const [task] = region.tasks;
  if (region.tasks.length !== 1 || task.items.length !== 1 || task.placement || task.attention ||
      task.primary.label === task.primary.id || task.primary.label.length > 12) return regions;
  return [{ ...first, aside:task.primary, reason:'primary-with-ambient' },
    ...regions.slice(1).filter(r => r !== region)];
}
