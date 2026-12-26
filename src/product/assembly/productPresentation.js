import { regionIds, regionsFor } from './regionLayout.js';
import { outsideRange } from './taskFacts.js';

export function hasRange(cap) {
  return Number.isFinite(cap.min) && Number.isFinite(cap.max) && cap.max > cap.min;
}

export function canSlide(cap) {
  return cap.pattern === 'Linear' && !cap.readOnly && hasRange(cap) && Number.isFinite(cap.value) && !outsideRange(cap, cap.value);
}

export function canStep(cap) {
  return canSlide(cap) && Number.isFinite(cap.step) && cap.step > 0;
}

export function dialTarget(cap) {
  return ['heatTarget','coolTarget','temperatureTarget','humidityTarget'].includes(cap.role) && canStep(cap)
    && (cap.label?.length ?? 0) <= 18 && (cap.unit?.length ?? 0) <= 4 &&
    [cap.min,cap.max,cap.value,cap.step].every(n=>String(n).length <= 6);
}

// A reported system mode can select a target only inside an already validated comparison.
export function comparisonFor({ items, primary }) {
  const mode = items.find(c => c.role === 'mode');
  const thermal = items.filter(c => ['coolTarget', 'heatTarget'].includes(c.role));
  const active = mode && !mode.stale && !mode.off && thermal.includes(primary)
    ? thermal.find(c => c.role === 'heatTarget' ? [4,'난방'].includes(mode.value) : [3,'냉방'].includes(mode.value))
    : null;
  return { mode, target:active || primary, parallel:!active && thermal.length > 1 };
}

export function arrange(group) {
  const regions = regionsFor(group);
  const tasks = regions.flatMap(region => region.tasks);
  const mixed = tasks.filter(t => t.priority === 'primary').length > 1;
  const paired = group.paired && tasks.length >= 2 && tasks.slice(0,2).every(t => canSlide(t.primary));
  const detailChannels = group.parallelLevel && group.separateDetails ? tasks.filter(t =>
    t.pattern === 'level' && t.priority === 'primary' && t.colors?.some(c=>c.role !== 'colorMode')) : [];
  return { tasks, mixed, paired, regions, detailChannels };
}

// Explain the initial layout using the same conditions as the renderer.
// Never deserialize this diagnostic projection as a command or a binding.
export function describePresentation({ sections }) {
  return sections.map(group => {
    const { tasks, mixed, paired, regions, detailChannels } = arrange(group);
    const regionByTask = new Map(regions.flatMap((r,i) => r.tasks.map(t => [t,i])));
    return {
      zone:group.id,
      compactChannels:group.compactChannels,
      regions: regions.map(r => ({
        kind:r.kind, reason:r.reason, ids:regionIds(r), disclosure:r.disclosure,
        ...(group.separateDetails && r.trailing && { placement:'zone-details' }),
        ...(r.aside && { ambientId:r.aside.id }),
        ...(r.tasks[0].placement && { proximity:r.tasks[0].placement }),
        writableIds:r.tasks.flatMap(t => [...t.items, ...(t.colors ?? [])]
          .filter(c => !c.readOnly && c.pattern !== 'Info').map(c => c.id)),
        references:r.tasks.flatMap(t => [t.observationId, ...(t.contextIds ?? [])].filter(Boolean)),
        ...(r.secondaryReadings && {secondaryReadings:true}),
        ...(r.title && {title:r.title}), ...(r.context && {placement:'process-context'}),
      })),
      power:group.power && { id:group.power.id, component:group.power.readOnly || typeof group.power.value !== 'boolean'
        ? 'Readout' : sections.length === 1 ? 'BinaryDeviceCard' : 'Button' },
      tasks: tasks.map(task => {
        const { primary, items, colors = [], pattern, reason } = task;
        const compact = task.compact ?? group.compact;
        const main = task.priority === 'primary';
        let component = pattern, focus = primary?.id;
        if (pattern === 'compare') {
          const { target, parallel } = comparisonFor(task);
          focus = target.id;
          component = parallel ? 'parallel' : !compact && !target.off && dialTarget(target)
            ? 'TemperatureControl' : canStep(target) ? 'Stepper' : canSlide(target) ? 'Range' : 'Readout';
        } else if (pattern === 'level') {
          component = !canSlide(primary) ? 'Readout' : primary.role === 'brightness' && !compact && !mixed && !(paired && main)
            ? 'AdaptiveLightSlider' : 'Range';
        } else if (pattern === 'metrics') component = 'Readout';
        else if (pattern === 'operation') component = 'ProcessStatus';
        else if (pattern === 'settings' && primary.pattern === 'State' && !primary.readOnly) component = 'Choices';
        const region = regionByTask.get(task);
        return { component, focus, region, reason, compact, ids:items.map(c => c.id),
          ...(detailChannels.includes(task) && { colorPlacement:'zone-details' }),
          colors:colors.map(c => ({ id:c.id, component:canSlide(c) ? 'ColorTemperatureSlider' : 'Readout' })),
          disclosure:!!regions[region].disclosure };
      }),
    };
  });
}
