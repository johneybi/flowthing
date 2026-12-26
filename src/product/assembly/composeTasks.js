import { actionFamily, compatibleSubjects, isAdjustment, needsCorrection, setpointRoles, stateRoles, taskFacts } from './taskFacts.js';
import { readingContext, settingPairs, thermalMode } from './capabilityRelations.js';
import { isSupply, isSupport, purposeOf, runField, signalKind } from './purpose.js';

const patterns = ['Linear', 'State', 'Binary', 'Action', 'Info'];
const textOrder = (a, b) => a < b ? -1 : a > b ? 1 : 0;
// Only use opaque ids as the final tie breaker for otherwise identical fields.
const compareItems = (a, b) => Number(needsCorrection(b)) - Number(needsCorrection(a))
  || patterns.indexOf(a.pattern) - patterns.indexOf(b.pattern)
  || textOrder(a.role, b.role) || textOrder(a.subject ?? '', b.subject ?? '')
  || textOrder(a.label, b.label) || textOrder(a.id, b.id);

// Metrics share a visual owner only. Reserve a separate tier for independent
// readings so the addition of a supply or a timer cannot change the headline.
export function metricGroups(items, pool = items) {
  const buckets = new Map();
  const signals = items.filter(signalKind);
  const competing = pool.some(c => stateRoles.has(c.role) || c.role === 'playback' ||
    (c.role === 'motion' && pool.some(other => other.role === 'position')));
  const context = readingContext(signals, items.filter(c =>
    (!competing || c.subject || runField(c) !== 'elapsedTime') && !signalKind(c) && !isSupply(c) &&
    !isSupport(purposeOf(c)) && c.role !== 'power' && !needsCorrection(c)));
  const evidence = new Set([...context.values()].flat());
  const append = (tier, members) => {
    if (!buckets.has(tier)) buckets.set(tier, []);
    buckets.get(tier).push(...members);
  };
  for (const cap of [...items].sort(compareItems)) {
    if (evidence.has(cap)) continue;
    const purpose = purposeOf(cap);
    if (signalKind(cap)) {
      const companions = context.get(cap) ?? [];
      append(needsCorrection(cap) ? 'attention' : 'signal', [cap, ...companions]);
    } else {
      const tier = cap.role === 'power' ? 'power' : needsCorrection(cap) ? 'attention'
        : isSupport(purpose) || isSupply(cap) ? 'support'
        : purpose === 'instant' ? 'reading' : 'regular';
      append(tier, [cap]);
    }
  }
  return [...buckets.values()].map(members => {
    const ids = members.map(c => c.id);
    const contextIds = members.filter(c => evidence.has(c)).map(c => c.id);
    const primaryIds = members.filter(c => !evidence.has(c)).map(c => c.id);
    return { pattern:'metrics', ids, primaryId:ids[0], primaryIds, contextIds };
  });
}

function partition({ items, links, operation }) {
  const pool = [...items].sort(compareItems);
  const left = new Set(pool);
  const tasks = [];
  const one = (role, accept = () => true) => {
    const found = pool.filter(c => c.role === role && left.has(c) && accept(c));
    return found.length === 1 ? found[0] : undefined;
  };
  const actions = pattern => pool.filter(c => left.has(c) && actionFamily(c, pool) === pattern);
  const info = c => c.pattern === 'Info';
  const add = (pattern, members, observation) => {
    const used = members.filter(c => c && left.delete(c));
    if (!used.length) return;
    tasks.push({ pattern, primaryId: used[0].id, ids: used.map(c => c.id),
      ...(observation && { observationId: observation.id }) });
  };

  if (operation.length) add('operation', [operation[0], ...operation.slice(1).sort(compareItems)]);

  const playback = one('playback', info), volume = one('volume', isAdjustment);
  if (playback) add('media', [playback, compatibleSubjects(playback, volume) && volume, ...actions('media')]);

  const position = one('position', info), destination = one('targetPosition', isAdjustment);
  const linked = position && destination && links.some(l => l.observationId === position.id && l.targetId === destination.id);
  if (position) add('position', [position, one('motion', info), linked && destination, ...actions('position')]);

  // Group an alternate setpoint only when both target the same observation.
  const byId = new Map(pool.map(c => [c.id, c]));
  const alternateRole = new Map([['coolTarget', 'heatTarget'], ['heatTarget', 'coolTarget']]);
  const pairedModes = settingPairs(pool);
  for (const target of pool) {
    if (!left.has(target) || !isAdjustment(target) || target.role === 'targetPosition' || signalKind(target)) continue;
    const link = links.find(l => l.targetId === target.id);
    const reading = link && byId.get(link.observationId);
    if (!setpointRoles.has(target.role) && !left.has(reading)) continue;
    const observation = left.has(reading) ? reading : undefined;
    let alternate, mode;
    if (alternateRole.has(target.role)) {
      alternate = observation && one(alternateRole.get(target.role), c => isAdjustment(c) &&
        links.some(l => l.targetId === c.id && l.observationId === observation.id));
      mode = thermalMode(pool, [target, alternate].filter(Boolean), pairedModes);
    }
    add('compare', [target, observation, alternate, mode], observation);
  }

  for (const control of pool) {
    const mode = pairedModes.get(control);
    if (mode && left.has(control) && left.has(mode)) add('settings', [control, mode]);
  }

  if (left.has(volume)) add('media', [volume]);
  const brightness = one('brightness', isAdjustment), color = one('colorTemperature', isAdjustment);
  if (brightness && color && !compatibleSubjects(brightness, color)) {
    add('level', [brightness]);
    add('level', [color]);
  } else if (brightness || color) add('level', [brightness, color]);

  for (const c of left) {
    if (!info(c) || purposeOf(c) === 'mode') add('settings', [c]);
  }
  for (const group of metricGroups([...left], pool)) {
    const { pattern, primaryId, ids } = group;
    tasks.push({ pattern, primaryId, ids });
  }
  return tasks;
}

// Estimate vertical space in a narrow container. This is a selection heuristic,
// not a claim about browser measurements. Reflow itself uses container queries.
export function taskProfile(task, byId) {
  const caps = task.ids.map(id => byId.get(id));
  const command = caps.some(c => c.pattern === 'Action' && c.command);
  const correction = caps.some(needsCorrection);
  const process = ['media', 'operation', 'position'].includes(task.pattern) && command;
  const editable = caps.some(c => !['Info', 'Action'].includes(c.pattern));
  const related = Boolean(task.observationId);
  const purposes = caps.map(purposeOf);
  const support = caps.every((cap, i) => isSupport(purposes[i]) || isSupply(cap));
  const power = caps.every(c => c.role === 'power');
  const reading = task.pattern === 'metrics' && !support && purposes.includes('instant');
  // Numeric shape, unit and the number of remaining settings are weak clues.
  const adjustment = task.pattern === 'settings' &&
    caps.some((c, i) => c.pattern === 'Linear' && purposes[i] === 'adjustment');
  const hero = !support && (adjustment || ['compare', 'level', 'media', 'position', 'operation'].includes(task.pattern));
  const signal = reading && caps.some(signalKind);
  const status = caps.some(c => c.role === 'playback' && c.pattern === 'Info') ||
    reading && !signal && caps.some(c => c.role !== 'power' &&
    (stateRoles.has(c.role) || (c.label !== c.id && /상태$|\bstatus$/i.test(c.label) &&
      !/연결|통신|접속|\b(connection|connectivity|network)\b/i.test(c.label))));
  const importance = correction ? 7 : process ? 6 : related && editable ? 5 :
    task.pattern === 'operation' ? 4.75 : status ? 4.5 : hero ? 4 : signal ? 3.75 :
    power ? 0 : support ? 1 : reading ? 3 : editable || command ? 2.5 : 2;
  const height = (hero ? 220 : 0) + caps.reduce((sum, c) =>
    sum + (c.pattern === 'State' ? Math.ceil((c.options?.length ?? 1) / 3) * 52 : c.pattern === 'Linear' ? 92 : 50)
        + Math.floor(c.label.length / 18) * 20, 0);
  return { task, process, importance, height, correction, hero, caps };
}

export function chooseLayout(tasks, items, preferredId) {
  const byId = new Map(items.map(c => [c.id, c]));
  const profiles = tasks.map(t => taskProfile(t, byId));
  const comparable = profiles.filter(p => p.hero || (p.task.pattern === 'metrics' &&
    p.caps.length > 1 && p.importance > 1 && !p.caps.some(signalKind)));
  const sequence = profiles.some(p => p.process || p.correction);
  const layouts = ['focus'];
  if (comparable.length > 1 || comparable[0]?.task.pattern === 'metrics') layouts.push('compare');
  if (sequence) layouts.push('sequence');
  const candidates = layouts.map(layout => {
    const priority = p => p.importance + (layout === 'sequence' && p.process ? 0.1 : 0)
      + (preferredId && p.task.ids.includes(preferredId) && p.importance < 5 ? 0.2 : 0);
    const sorted = [...profiles].sort((a, b) => priority(b) - priority(a) ||
      (layout === 'compare' ? b.height - a.height : a.height - b.height) || textOrder(a.task.pattern, b.task.pattern));
    const first = sorted[0];
    const second = sorted[1];
    const peers = comparable.length > 1 && first.hero && second?.hero && first.importance === second.importance;
    const readings = first.task.pattern === 'metrics' && first.caps.length > 1 && !first.caps.some(signalKind);
    // A blocked or active process must precede secondary controls. Prefer a
    // comparison grid when peers have similar weight; never bury the first action.
    const priorityCost = (first.correction || first.process) && layout !== 'sequence' ? 1 : 0;
    const scanningCost = layout === 'compare'
      ? (peers || readings ? 0 : 2)
      : (peers || readings ? 1 : 0);
    const overflow = Math.ceil(Math.max(0, first.height - 580) / 200);
    const imbalance = layout === 'compare' && peers ? Math.floor(Math.abs(first.height - second.height) / 200) : 0;
    const penalties = { priority: priorityCost * 10, scanning: scanningCost, overflow, imbalance };
    const cost = Object.values(penalties).reduce((sum, n) => sum + n, 0);
    return { layout, cost, penalties, first: first.task.primaryId,
      tasks: sorted.map(({task, hero, importance}, i) => ({
        ...task, priority: i === 0 || (peers && hero && importance === first.importance) ? 'primary' : 'secondary',
      })) };
  });
  const winner = candidates.reduce((best, c) => c.cost < best.cost ? c : best);
  return { layout: winner.layout, tasks: winner.tasks,
    candidates: candidates.map(({layout, first, cost, penalties}) => ({layout, first, cost, penalties})) };
}

export function composeTasks(capabilities, preferences) {
  return taskFacts(capabilities).map(zone => {
    const { layout, tasks } = chooseLayout(partition(zone), zone.items, preferences?.focusId);
    const byId = new Map(zone.items.map(c => [c.id, c]));
    const bindings = tasks.flatMap(t => t.ids.map(id => ({ id, role: byId.get(id).role })));
    return { id: zone.id, label: zone.label, layout, tasks, bindings };
  });
}
