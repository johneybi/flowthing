import { planSections } from './sectionPlan.js';
import { placeAmbient } from './presentationContext.js';
import { lightPresentation } from './lightPresentation.js';
import { isSupply, purposeOf, runField, signalKind } from './purpose.js';

// These are visual relationships only. A task (including its original
// capabilities and their command paths) is never split between sections.
const readingsOnly = region => region.tasks.every(t => t.pattern === 'metrics' &&
  t.items.every(c => c.pattern === 'Info' && !signalKind(c) && !runField(c)));

function followsProcess(region, leader, group) {
  if (leader?.tasks.length !== 1 || leader.tasks[0].pattern !== 'operation' ||
      region.kind !== 'observations' || !readingsOnly(region) ||
      group.tasks.filter(t => t.pattern === 'operation').length !== 1) return false;
  const state = leader.tasks[0].primary;
  return region.tasks.every(t => t.items.every(c => c.subject === state.subject &&
    c.source?.endpointId === state.source?.endpointId && !isSupply(c) && purposeOf(c) === 'instant'));
}

function formatRegion(region, group, preceding) {
  const {kind, tasks} = region;
  const count = tasks.reduce((n,t) => n + t.items.length, 0);
  const placement = tasks[0].placement;
  const context = placement === 'process-context' || followsProcess(region,preceding,group);
  const secondaryReadings = tasks.every(t => t.priority === 'secondary' && t.pattern === 'metrics' &&
    t.items.every(c => isSupply(c) || ['history', 'maintenance'].includes(purposeOf(c))));
  const archive = kind === 'history' || kind === 'maintenance';
  // Keep infrequent details accessible by name. A single reading or an
  // unrelated collection of controls is never swallowed by a general fold.
  const collapsible = archive && count >= 3 && readingsOnly(region) &&
    tasks.every(t => !t.attention && !t.items.some(c => c.feedback?.message || c.attention));
  const expandable = kind === 'schedule' && (group.items.length >= 4 || group.repeatedControl) &&
    tasks.every(t => t.items.length === 1 && t.items[0].pattern === 'Linear' &&
      t.items[0].control === 'range' && !t.items[0].readOnly);
  const trailing = !!group.repeatedControl && ['schedule','controls','history','maintenance'].includes(kind) &&
    tasks.every(t => t.priority === 'secondary' && !t.placement && !t.colors &&
      t.items.every(c => !signalKind(c) && c.role !== 'mode' && !runField(c) &&
        (c.pattern === 'Binary' || t.support)));
  return {
    trailing,
    ...region, context, secondaryReadings, collapsible, expandable,
    disclosure: expandable ? 'timer' : collapsible && group.fold ? kind : null,
    count,
  };
}

export function regionsFor(group) {
  const tasks = lightPresentation(group.tasks);
  const regions = placeAmbient(planSections(group,tasks),group);
  return regions.map((r,i) => formatRegion(r,group,regions[i-1]));
}

// Build the same task view used by the renderer before costing candidate
// heights. No sample values or pending requests are required for grouping.
export function measureRegions(zone, group) {
  const byId = new Map(group.capabilities.map(c => [c.id,c]));
  const tasks = zone.tasks.map(task => {
    const items = task.purposes.map(p => ({...byId.get(p.id),control:p.control}));
    return { ...task, items, primary:byId.get(task.primaryId) };
  });
  return regionsFor({ ...zone, items:group.capabilities.filter(c=>c.id !== zone.powerId), tasks });
}

export function regionIds(region) {
  return [...region.tasks.flatMap(t => [...t.items,...(t.colors ?? [])].map(c => c.id)),
    ...(region.aside ? [region.aside.id] : [])];
}
