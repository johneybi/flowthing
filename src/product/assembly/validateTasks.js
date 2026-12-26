import { actionFamily, isAdjustment, needsCorrection, setpointRoles, taskFacts } from './taskFacts.js';

// Validate a layout as a set of invariants. Deliberately does not import the
// composer, its ordering heuristics, scoring, or any proposed capability copy.
export function validateTasks(groups, capabilities) {
  const errors = [];
  const fail = message => errors.push({ message });
  const zones = taskFacts(capabilities);
  if (groups.length !== zones.length) fail('Groups must cover every trusted endpoint.');
  for (const [i, zone] of zones.entries()) {
    const group = groups[i];
    if (!group || group.id !== zone.id || group.label !== zone.label) {
      fail('Groups must preserve endpoint identity and labels.');
      continue;
    }
    const items = new Map(zone.items.map(c => [c.id, c]));
    const bound = new Set();
    for (const binding of group.bindings) {
      if (bound.has(binding.id) || items.get(binding.id)?.role !== binding.role) fail('Duplicate or mismatched role binding.');
      bound.add(binding.id);
    }
    if (bound.size !== items.size) fail('Missing endpoint binding.');
    const owned = new Set();
    if (group.tasks[0].priority !== 'primary') fail('A group must lead with its primary task.');
    if (group.layout === 'sequence' && !group.tasks.some(t => ['operation', 'media', 'position'].includes(t.pattern) ||
      t.ids.some(id => items.has(id) && needsCorrection(items.get(id))))) fail('No state or process to sequence.');
    for (const task of group.tasks) {
      for (const id of task.ids) {
        if (owned.has(id)) fail(`Duplicate task binding: ${id}.`);
        owned.add(id);
      }
      if (task.ids.some(id => !items.has(id)) || !task.ids.includes(task.primaryId)) {
        fail('Task contains a missing or cross-endpoint capability.');
        continue;
      }
      const members = task.ids.map(id => items.get(id));
      const main = items.get(task.primaryId);
      if (!accepts(task, main, members, zone)) fail(`Invalid ${task.pattern} relationship for ${task.primaryId}.`);
    }
    if (zone.items.some(c => !owned.has(c.id))) fail('Task coverage is incomplete.');
  }
  return errors;
}

function accepts(task, main, members, zone) {
  const { pattern, observationId } = task;
  const has = (role, type) => members.some(c => c.role === role && c.pattern === type);
  const linked = target => zone.links.some(l => l.targetId === target.id && l.observationId === observationId);
  if (observationId !== undefined && (pattern !== 'compare' || !members.some(c => c.id === observationId && c.pattern === 'Info'))) return false;
  const nonCommands = members.filter(c => c.pattern !== 'Action');
  if (pattern === 'settings') return true; // Lossless, individually labelled controls.
  if (pattern === 'metrics') return members.every(c => c.pattern === 'Info');
  // Readings may share the fallback role. Check their actual membership in
  // the trusted operation instead of treating role names as unique keys.
  if (pattern === 'operation') return main === zone.operation[0] && members.every(c => zone.operation.includes(c));
  if (members.some(c => c.pattern === 'Action' && actionFamily(c, zone.items) !== pattern)) return false;
  if (new Set(nonCommands.map(c => c.role)).size !== nonCommands.length && pattern !== 'compare') return false;
  switch (pattern) {
    case 'compare': {
      if (!isAdjustment(main)) return false;
      if (observationId !== undefined ? !linked(main) : !setpointRoles.has(main.role)) return false;
      const thermal = ['coolTarget', 'heatTarget'].includes(main.role);
      const extraRoles = members.filter(c => c !== main && c.id !== observationId).map(c => c.role);
      if (new Set(extraRoles).size !== extraRoles.length) return false;
      return members.every(c => {
        if (c === main || c.id === observationId) return true;
        if (!thermal) return false;
        if (c.role === 'mode') return ['Info', 'State'].includes(c.pattern);
        return isAdjustment(c) && c.role === (main.role === 'heatTarget' ? 'coolTarget' : 'heatTarget') && linked(c);
      });
    }
    case 'level':
      return nonCommands.every(c => isAdjustment(c) && ['brightness', 'colorTemperature'].includes(c.role));
    case 'media':
      return (members.length === nonCommands.length || has('playback', 'Info')) &&
        ['playback', 'volume'].includes(main.role) && nonCommands.every(c =>
        c.role === 'playback' ? c.pattern === 'Info' : c.role === 'volume' && isAdjustment(c));
    case 'position':
      return main.role === 'position' && has('position', 'Info') && nonCommands.every(c =>
        c === main || (c.role === 'motion' && c.pattern === 'Info') || (c.role === 'targetPosition' && isAdjustment(c) &&
          zone.links.some(l => l.targetId === c.id && l.observationId === main.id)));
    default: return false;
  }
}
