import { measureRegions } from './regionLayout.js';
import { placeIndependentLimit, refineFocus } from './presentationContext.js';
import { thermalMode } from './capabilityRelations.js';
import { metricGroups, taskProfile } from './composeTasks.js';
import { alertQuantity, isThreshold, operatingMode, purposeOf, runField, signalKind } from './purpose.js';
import { runReadings, stateRoles } from './taskFacts.js';

// Representation is derived from trusted capabilities, never from a saved layout.
// Preserve non-uniform end points and continuous quantities as ranges.
function controlFor(cap, purpose, task) {
  if (cap.pattern === 'Info' || cap.readOnly) return 'reading';
  if (cap.pattern === 'Binary') return 'switch';
  if (cap.pattern === 'Action') return 'command';
  if (cap.pattern === 'State') {
    return cap.options.length > 6 || cap.options.some(o => String(o.label ?? o.value ?? o).length > 9)
      ? 'list' : 'choices';
  }
  const steps = cap.step > 0 ? Number(((cap.max - cap.min) / cap.step).toPrecision(12)) : Infinity;
  if (task.pattern === 'compare' || ['coolTarget','heatTarget','fridgeTarget'].includes(cap.role)) return 'setpoint';
  if (['level','media','position'].includes(task.pattern)) return 'range';
  if (purpose === 'timer') return steps <= 11 ? 'duration' : 'range';
  if (cap.min < 0 && cap.max === -cap.min && steps <= 50) return 'precision';
  if (Number.isInteger(steps) && steps >= 1 && steps <= 5 &&
      [cap.min, cap.max, cap.step].every(Number.isInteger) &&
      Math.max(String(cap.min).length, String(cap.max).length) <= 3) return 'stages';
  if (cap.step > 0 && steps <= 30 && cap.unit && cap.unit !== '%' &&
      (cap.step !== 1 || /°|℃/.test(cap.unit) || (cap.min < 0 && cap.max > 0))) return 'precision';
  return 'range';
}

// Display affinity only. Keep bindings, labels and permissions independent.
function alignChannels(tasks, byId) {
  const signature = task => {
    const cap = byId.get(task.primaryId);
    if (task.ids.length !== 1 || task.support || task.reason === 'attention' ||
        !['Linear','Info'].includes(cap.pattern) || !cap.unit) return;
    if (cap.label !== cap.id && /\d/.test(cap.label)) {
      return 'channel:' + cap.unit + ' ' + cap.label.replace(/\d+/g,'#');
    }
    if (task.purposes[0].control === 'precision' && cap.min < 0 && cap.max === -cap.min) {
      const subject = cap.subject || (cap.label !== cap.id && cap.label?.match(/^(.{2,}?)\s+/)?.[1]);
      if (subject) return 'offset:' + subject;
    }
  };
  const used = new Set();
  return tasks.flatMap((task,i) => {
    if (used.has(task)) return [];
    const key = signature(task);
    if (!key || byId.get(task.primaryId).pattern !== 'Linear') return [task];
    const placement = key.startsWith('offset:') ? 'offset' : 'channel';
    const peers = tasks.slice(i+1).filter(t => t.priority !== 'primary' && signature(t) === key &&
      (placement === 'offset' || byId.get(t.primaryId).pattern === 'Info') && !used.has(t));
    for (const peer of peers) used.add(peer);
    return [task, ...peers.map(t => ({...t,placement}))];
  });
}

// Legacy v3 layouts can put battery and event state in the same bucket or
// separate a confirmed alarm from its reading. Rebuild only readout tiers
// from their trusted members. Leave the persisted task objects untouched.
function displayTasks(group, byId) {
  const source = group.tasks.flatMap(task => {
    if (task.pattern === 'metrics') {
      const modes = task.ids.filter(id => operatingMode(byId.get(id)));
      if (!modes.length) return [task];
      const ids = task.ids.filter(id => !modes.includes(id));
      return [
        ...(ids.length ? [{ ...task, ids }] : []),
        ...modes.map(id => ({ pattern:'settings', ids:[id], primaryId:id,
          priority:ids.length ? 'secondary' : task.priority })),
      ];
    }
    if (task.pattern !== 'compare') return [task];
    const members = task.ids.map(id => byId.get(id));
    const mode = members.find(c => c.role === 'mode' && c.id !== task.observationId);
    if (!mode || mode.id === task.primaryId) return [task];
    const targets = members.filter(c => c !== mode && c.id !== task.observationId);
    if (thermalMode(group.capabilities, targets) === mode) return [task];
    return [
      { ...task, ids:task.ids.filter(id => id !== mode.id) },
      { pattern:'settings', ids:[mode.id], primaryId:mode.id, priority:'secondary' },
    ];
  });
  const metrics = source.filter(t => t.pattern === 'metrics');
  if (!metrics.length) return source;
  const members = metrics.flatMap(t => t.ids.map(id => byId.get(id)));
  const tiers = metricGroups(members, group.capabilities);
  const importance = new Map(tiers.map(t => [t, taskProfile(t, byId).importance]));
  tiers.sort((a,b) => importance.get(b) - importance.get(a));
  // Keep the existing slots when possible, even if a former tier was split.
  return source.flatMap(t => {
    if (t.pattern !== 'metrics') return [t];
    const i = metrics.indexOf(t);
    const end = t === metrics.at(-1) ? tiers.length : i + 1;
    return tiers.slice(i, end).map((tier, j) => ({
      ...tier, priority:j === 0 ? t.priority : 'secondary',
    }));
  });
}

// A general mode may be useful beside a set of targets even when it cannot
// select any of them. Keep it a separately labelled task with its own owner.
function placeMode(tasks, byId) {
  const comparisons = tasks.filter(t => t.pattern === 'compare');
  if (!comparisons.length || comparisons.some(t => t.ids.some(id => byId.get(id).role === 'mode'))) return;
  const modes = tasks.filter(t => t.ids.length === 1 && operatingMode(byId.get(t.primaryId)));
  if (modes.length !== 1) return;
  const [mode] = modes;
  const cap = byId.get(mode.primaryId);
  if (mode.reason === 'attention') return;
  const targets = comparisons.filter(t => !cap.subject || byId.get(t.primaryId).subject === cap.subject);
  if (!targets.length) return;
  const end = tasks.indexOf(targets.at(-1));
  if (tasks.indexOf(mode) > end) moveAfter(tasks, targets.at(-1), mode, 'setpoint-context');
}

function moveAfter(tasks, anchor, next, placement) {
  tasks.splice(tasks.indexOf(next), 1);
  tasks.splice(tasks.indexOf(anchor) + 1, 0, { ...next, placement });
}

function placeObservationControls(tasks, byId) {
  const leader = tasks[0];
  const observations = leader.ids.map(id => byId.get(id));
  const signals = observations.filter(signalKind);
  const [signal] = signals;
  if (!signals.length && tasks.some(t=>t.placement==='observation-context')) return;
  const modes = tasks.filter(t => t.ids.length === 1 && operatingMode(byId.get(t.primaryId)));
  if (signals.length === 1 && signalKind(signal) === 'quality' && modes.length === 1 &&
      modes[0].reason !== 'attention' && signal.subject === byId.get(modes[0].primaryId).subject) {
    moveAfter(tasks, leader, modes[0], 'observation-context');
  }
  const limits = tasks.filter(t => {
    if (t.pattern !== 'settings' || t.ids.length !== 1 || t.reason === 'attention') return false;
    const control = byId.get(t.primaryId);
    if (control.pattern !== 'Linear' || !control.unit) return false;
    const matches = observations.filter(c => c.unit === control.unit && c.subject === control.subject);
    if (matches.length !== 1) return false;
    if (!signals.length) return !t.support && t.purposes[0].control === 'precision';
    if (signals.length === 1 && signalKind(signal) === 'quality' && isThreshold(control)) {
      // Proximity only. Require the whole measured label, not a unit match
      // or a substring (e.g. NO and NO2). Never infer an alert from a limit.
      const measured = matches[0];
      const label = measured.label?.trim();
      return !!label && label !== measured.id && control.label !== control.id &&
        control.label?.startsWith(label + ' ') && leader.contextIds.includes(measured.id);
    }
    if (signals.length !== 1 || signalKind(signal) !== 'alarm') return false;
    if (!isThreshold(control)) return false;
    const quantity = alertQuantity(signal);
    return quantity && quantity === alertQuantity(matches[0]) &&
      alertQuantity(control, quantity) === quantity && leader.contextIds.includes(matches[0].id);
  });
  const placement = signals.length ? 'threshold-context' : 'same-unit';
  for (const limit of limits.reverse()) {
    // A relevant alert threshold stays accessible even if its generic
    // notification purpose would otherwise send it into folded maintenance.
    if (signals.length) {
      limit.support = false;
      limit.reason = 'control';
    }
    moveAfter(tasks, leader, limit, placement);
  }
}

function describe(group) {
  const byId = new Map(group.capabilities.map(c => [c.id, c]));
  const switches = group.capabilities.filter(c => c.role === 'power');
  const power = switches.length === 1 && (switches[0].pattern === 'Binary' ||
      (switches[0].pattern === 'Info' && typeof switches[0].value === 'boolean'))
    ? switches[0] : null;
  const run = new Set(runReadings(group.capabilities).map(c => c.id));
  const tasks = displayTasks(group, byId).flatMap(task => {
    const ids = task.ids.filter(id => id !== power?.id);
    if (!ids.length) return [];
    const primaryId = ids.includes(task.primaryId) ? task.primaryId : ids[0];
    const projected = { ...task, ids, primaryId };
    const { caps, process, correction, importance } = taskProfile(projected, byId);
    const purposes = caps.map(cap => {
      const purpose = purposeOf(cap);
      const control = controlFor(cap, purpose, task);
      const exact = control === 'range' && cap.step > 0 &&
        ((cap.max-cap.min)/cap.step > 100 || cap.step > 1 && (cap.max-cap.min)/cap.step > 30);
      return { id:cap.id, purpose, control, ...(exact && {exact:true}) };
    });
    const support = importance === 1;
    const reason = correction ? 'attention' : process ? 'process' : task.observationId ? 'paired'
      : support ? 'support' : task.pattern === 'metrics' ? 'observation' : 'control';
    const readingOrder = ['remainingTime', 'progress', 'elapsedTime'];
    const rank = id => readingOrder.indexOf(runField(byId.get(id)));
    const runIds = task.pattern === 'operation' ? ids.filter(id => run.has(id)).sort((a,b) => rank(a)-rank(b)) : [];
    return [{ ...projected, reason, purposes, support, runIds }];
  });
  // Preserve the original bindings. Only adjust scan order when there is
  // a unique anchor, and never move a secondary task ahead of a correction.
  refineFocus(tasks,byId);
  const leader = tasks[0];
  if (leader?.pattern === 'operation' &&
      !tasks.some(t => t.reason === 'attention')) {
    const evidence = tasks.filter(t => t.pattern === 'metrics' && !t.support &&
      t.ids.every(id => {
        const c = byId.get(id);
        return purposeOf(c) === 'instant' && !signalKind(c) && !runField(c) && !stateRoles.has(c.role) &&
          (!c.subject || c.subject === byId.get(leader.primaryId).subject);
      }));
    for (const t of evidence.reverse()) {
      tasks.splice(tasks.indexOf(t),1);
      tasks.splice(1,0,{...t, placement:'process-context'});
    }
  }
  if (leader?.pattern === 'metrics') {
    placeObservationControls(tasks, byId);
    placeIndependentLimit(tasks, byId);
  }
  placeMode(tasks, byId);
  const repeatedReadings = tasks.every(t => t.pattern === 'metrics' &&
    !t.ids.some(id => signalKind(byId.get(id))) && t.reason !== 'attention')
    && tasks.flatMap(t => t.ids).length === 2;
  return { id:group.id, layout:group.layout, ...(power && {powerId:power.id}),
    tasks:alignChannels(tasks,byId), repeatedReadings };
}

// At the reference phone width. Actual reflow uses the panel's container,
// including when a phone-sized view is embedded in a desktop application.
function controlHeight(cap, control) {
  const wrap = Math.floor((cap.label?.length ?? 0) / 18) * 22;
  switch (control) {
    case 'reading': return 30 + wrap;
    case 'switch': case 'duration': return 46 + wrap;
    case 'precision': return 62 + wrap;
    case 'stages': return 104 + wrap;
    case 'choices': return 31 + 54 * Math.ceil(cap.options.length / 3) + wrap;
    case 'list': return 79 + wrap;
    case 'setpoint': return 77 + wrap;
    default: return 98 + wrap;
  }
}

function measureTask(task, byId, compact, peers, mixed) {
  const caps = task.ids.map(id => byId.get(id));
  const has = role => caps.some(c => c.role === role);
  const main = task.priority === 'primary';
  const actions = caps.filter(c => c.pattern === 'Action');
  const extras = task.purposes.filter(p => p.control !== 'command');
  const rows = list => list.reduce((sum,p,i) => sum + (i ? 16 : 0) + controlHeight(byId.get(p.id),p.control), 0);
  const after = list => list.length ? rows(list) + 16 : 0;
  switch (task.pattern) {
    case 'metrics': return caps.length >= 3 ? caps.length * 58 : main ? 122 : caps.length === 1 ? 32 : 66;
    case 'operation': return (compact ? 32 : 84) + (actions.length ? 68 : 0) + (task.runIds.length ? 72 : 0)
      + after(extras.filter(p => p.id !== task.primaryId && !task.runIds.includes(p.id)));
    case 'media':
    case 'level': {
      if (peers) return 274;
      const large = !compact && !mixed && task.pattern === 'level' && has('brightness') && extras[0]?.control !== 'reading';
      return (has('playback') ? 100 : 0) + (actions.length ? (actions.length > 3 ? 148 : 80) : 0)
        + (has('volume') || has('brightness') ? large ? 435 : 104 : 0)
        + (has('colorTemperature') ? 116 : 0);
    }
    case 'position': return (compact ? 82 : caps.some(c => c.source?.cluster === 'WindowCovering') ? 238 : 116)
      + (actions.length === 1 ? 62 : actions.length ? 96 : 0) + (has('targetPosition') ? 116 : 0);
    case 'compare': {
      const target = byId.get(task.primaryId);
      const climate = ['heatTarget','coolTarget','temperatureTarget','humidityTarget'].includes(target.role);
      const dial = !compact && climate;
      const range = !climate && target.role !== 'fridgeTarget' && target.pattern === 'Linear' &&
        (!target.step || (target.max - target.min) / target.step > 30);
      return (dial ? 332 : compact ? 61 : 85) + (task.observationId ? 46 : 0) + (range ? 80 : 0)
        + after(extras.filter(p => p.id !== task.primaryId && p.id !== task.observationId));
    }
    default: return rows(extras) + (actions.length ? 90 : 0)
      + (!compact && main && extras.some(p => p.control === 'range') ? 68 : 0);
  }
}

// Each task has one visual owner even when two independent adjustments
// share a row. Never combine a transport, a readout or additional settings.
function fitsPair(tasks, byId) {
  return tasks.length >= 2 && tasks.slice(0,2).every(t => {
    const cap = byId.get(t.primaryId);
    return t.priority === 'primary' && t.ids.length === 1 && t.reason === 'control'
      && ['level', 'media'].includes(t.pattern) && ['brightness', 'volume'].includes(cap.role)
      && t.purposes[0].control === 'range';
  });
}

function planZone(zone, group, repeated, multiple) {
  const byId = new Map(group.capabilities.map(c => [c.id,c]));
  const peers = fitsPair(zone.tasks, byId);
  const mixed = zone.tasks.filter(t => t.priority === 'primary').length > 1;
  const parallel = repeated && zone.tasks.some(t => t.pattern === 'compare');
  // Only actual peers can change the density of a primary. The budget may
  // tighten surrounding rows and gaps, or disclose support independently.
  const dense = (task, compact) => {
    if (task.priority !== 'primary') return compact;
    if (task.pattern === 'compare') return parallel;
    if (task.pattern === 'level') return zone.parallelLevel === true;
    return task.pattern === 'metrics' && multiple && zone.repeatedReadings;
  };
  const regions = measureRegions(zone, group);
  const canFold = regions.some(r => r.collapsible);
  const index = new Map(zone.tasks.map((t,i) => [t.primaryId,i]));
  const choices = [];
  for (const compact of [false,true]) {
    for (const paired of peers ? [true,false] : [false]) {
      for (const fold of canFold ? [false,true] : [false]) {
        const heights = regions.map(r => {
          if (fold && r.collapsible) return 54;
          if (r.expandable) return 56 * r.count;
          if (r.kind === 'axes') return 104;
          if (r.kind === 'controls' && r.tasks.every(t=>t.items[0]?.pattern === 'Binary')) return 56 * r.count;
          if (['history','maintenance'].includes(r.kind)) return r.count * 40;
          return r.tasks.reduce((sum,t) => {
            const pairedMember = paired && index.get(t.primaryId) < 2;
            if (pairedMember && index.get(t.primaryId) === 1) return sum;
            const projected = { ...t, ids:t.items.map(c=>c.id), purposes:t.purposes.filter(p => t.items.some(c=>c.id===p.id)) };
            const colorHeight = t.colors?.length ? 112 : 0;
            return sum + measureTask(projected, byId, dense(t, compact), pairedMember, mixed) + colorHeight;
          },0);
        });
        const gap = compact ? 16 : 24;
        const row = zone.columns || (multiple && zone.powerId && zone.tasks.length === 1 &&
          zone.tasks[0].pattern === 'metrics' && zone.tasks[0].ids.length === 1);
        let height = row ? 80 : multiple && zone.repeatedReadings ? 86 :
          40 + (multiple && (group.label || zone.powerId) ? 75 : 0);
        let firstBottom, primaryBottom;
        for (const [i, h] of heights.entries()) {
          if (!h || row) continue;
          height += (firstBottom ? gap : 0) + (multiple && zone.repeatedReadings ? 61 : h);
          firstBottom ??= height;
          if (regions[i].tasks.some(t=>t.priority === 'primary')) primaryBottom = height;
        }

        // Budget for the device title and outer margins, once per screen.
        const primaryEnd = (primaryBottom ?? firstBottom ?? height) + 114;
        const penalties = {
          visibility: Math.max(0, Math.ceil((primaryEnd - 760) / 30)),
          scrolling: Math.max(0, Math.ceil((height + 114 - 760) / 55)),
          comparison: parallel && !compact ? 20 : 0,
          repetition: peers && !paired ? 5 : 0,
          density: compact && !parallel && !(multiple && zone.repeatedReadings) ? 2 : 0,
          scan: !compact && multiple && (zone.repeatedReadings || zone.parallelProcess ||
            zone.tasks.some(t=>['position','level'].includes(t.pattern))) ? 3 : 0,
          disclosure: fold ? 2 : 0,
        };
        choices.push({ compact, paired, fold, estimate:height, primaryEnd, penalties,
          cost:Object.values(penalties).reduce((a,b)=>a+b,0) });
      }
    }
  }
  const best = choices.reduce((a,b) => b.cost < a.cost ? b : a);
  const { compact, paired, fold, estimate } = best;
  const tasks = zone.tasks.map(t => ({ ...t, compact:dense(t, compact) }));
  return { ...zone, tasks, compact, paired, fold, estimate,
    reason: parallel ? 'compare-zones' : paired ? 'independent-levels' : compact ? 'density' : 'focus',
    candidates:choices.map(candidate => ({ ...candidate, rejected:candidate !== best })) };
}

export function planScreen(groups) {
  const zones = groups.map(describe);
  const levels = zones.filter((zone, i) => zone.tasks.some(t => t.pattern === 'level' && t.priority === 'primary' &&
    groups[i].capabilities.some(c => c.id === t.primaryId && c.role === 'brightness')));
  if (levels.length > 1) for (const zone of levels) zone.parallelLevel = true;
  const processes = zones.filter(z => z.tasks.some(t => t.pattern === 'operation'));
  if (processes.length > 1) for (const zone of processes) zone.parallelProcess = true;
  // Align repeated readouts without pairing their bindings or assuming a
  // common command. Match on human labels, never on opaque capability IDs.
  const readouts = zones.filter((z,i) => !z.powerId && (z.repeatedReadings ||
    (groups[i].capabilities.length === 1 && z.tasks[0]?.pattern === 'metrics' &&
      z.tasks[0].reason !== 'attention' && !signalKind(groups[i].capabilities[0]))));
  const labels = new Map();
  for (const group of groups) {
    if (!readouts.some(z => z.id === group.id)) continue;
    const unique = new Set(group.capabilities.filter(c => c.label !== c.id).map(c => c.label));
    for (const label of unique) labels.set(label, (labels.get(label) ?? 0) + 1);
  }
  for (const [i,zone] of zones.entries()) {
    if (!readouts.includes(zone)) continue;
    const records = groups[i].capabilities.filter(c => c.pattern === 'Info' && !stateRoles.has(c.role));
    const weight = c => c.label !== c.id ? labels.get(c.label) ?? 0 : 0;
    if (records.length === groups[i].capabilities.length && records.some(c => weight(c) > 1)) {
      // Keep a stable first column as a second quantity is introduced.
      const rank = c => purposeOf(c) !== 'instant' ? 3 : c.role === 'temperature' ? 0 : c.role === 'humidity' ? 1 : 2;
      zone.columns = records.sort((a,b) => weight(b)-weight(a) || rank(a)-rank(b) ||
        a.label.localeCompare(b.label,'ko')).map(c => c.id);
    }
  }
  const repeated = zones.flatMap(z => z.tasks).filter(t => t.pattern === 'compare').length > 1;
  const decisions = zones.map((zone,i) => planZone(zone, groups[i], repeated, groups.length > 1));
  const estimatedHeight = decisions.reduce((h,z) => h + z.estimate, 114 + (groups.length-1)*16);
  return { zones:decisions, estimatedHeight, repeated,
    alternatives: [
      { variant: 'expanded', rejected: decisions.some(z => z.compact), reason: repeated ? 'repeated-scale' : 'estimated-height' },
      { variant: 'compact', rejected: !decisions.some(z => z.compact), reason: 'comparison-or-density' },
    ] };
}
