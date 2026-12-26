import { normalizeDeviceSpec } from './validateDeviceSpec.js';
import { classifyCapabilities } from './classifyCapabilities.js';
import { generateBlueprint } from './generateBlueprint.js';
import { validateBlueprint } from './validateBlueprint.js';
import { bindGroups } from './productLayout.js';
import { createInitialValues } from './assemblyState.js';
import { outsideRange, taskFacts } from './taskFacts.js';
import { chooseLayout } from './composeTasks.js';
import { planScreen } from './planScreen.js';
import { derivePanelState } from './derivePanelState.js';
import { planReadingComparison } from './readingComparison.js';
import { describePresentation } from './productPresentation.js';
import { PRODUCT_BLUEPRINT_VERSION } from './schemas.js';

// The source mapper knows which commands are supported. Only the finished
// screen can establish whether their trusted controls were actually placed.
function checkCoverage(sources, screen, controls, notices) {
  const bound = new Map(controls.map(control => [control.id, control]));
  const placed = new Set(screen.zones.flatMap(zone => [zone.powerId, ...zone.tasks.flatMap(task => task.ids)]));
  for (const source of sources) {
    if (!Array.isArray(source?.coverage)) continue;
    for (const entry of source.coverage) {
      if (!['control', 'equivalent', 'display'].includes(entry?.status)) continue;
      const ids = entry.field ? [entry.capabilityId] : entry.capabilityIds;
      const connected = Array.isArray(ids) && ids.length && ids.every(id => {
        const control = bound.get(id);
        if (!control || !placed.has(id) || control.source?.path !== source.path) return false;
        if (entry.field) return control.source.field === entry.field &&
          (entry.status === 'display' || !['read-only', 'unavailable'].includes(control.permission));
        return control.permission === entry.command ||
          (control.permission === 'On/Off' && ['On', 'Off', 'Toggle'].includes(entry.command));
      });
      if (!connected) {
        const path = entry.field ? `attributes.${entry.field}` : `commands[${entry.index}] (${entry.command})`;
        notices.push(`${source.path}.${path} · 화면에 연결된 ${entry.status === 'display' ? '표시' : '조작'} 대상이 없습니다.`);
      }
    }
  }
}

// Revalidate a saved layout against its independent host manifest before binding.
// Never use blueprint.capabilities for rendering, labels, initial state or commands.
export function compileDeviceSpec(input, savedLayout, preferences) {
  const spec = normalizeDeviceSpec(input);
  if (!spec.capabilities.length) throw Error('capabilities: 표시할 기능이 없습니다.');
  let blueprint = savedLayout ?? generateBlueprint(spec, { product: true, preferences });
  const validation = validateBlueprint(blueprint, spec);
  if (!validation.ok) throw Error(validation.errors.map(issue => issue.message).join('\n'));
  // Verify legacy layouts before projecting their source onto v3. An old
  // heuristic must never revive a misleading measurement/target pairing.
  if (blueprint.schemaVersion !== PRODUCT_BLUEPRINT_VERSION) blueprint = generateBlueprint(spec, { product: true });
  const classified = classifyCapabilities(spec.capabilities);
  const groups = bindGroups(blueprint.groups, classified);
  const initial = createInitialValues(blueprint, spec);
  const notices = [...(spec.notices ?? [])];
  const inputWarnings = [];
  const sourceIndex = new Map(classified.map((cap, index) => [cap.id, index]));
  const controls = groups.flatMap(group => group.capabilities.map(cap => {
    if (cap.value == null && cap.defaultValue != null && cap.pattern === 'Linear' &&
        initial[cap.id] !== cap.defaultValue) {
      notices.push(`${cap.label} 기본값 보정 · ${JSON.stringify(cap.defaultValue)} → ${initial[cap.id]}`);
    }
    if (cap.pattern === 'Action' && !cap.command) notices.push(`${cap.label} · 실행 연결 없음`);
    if (outsideRange(cap, cap.value)) inputWarnings.push(`${cap.label} · 전달된 값이 설정 범위를 벗어났습니다.`);
    if (cap.pattern === 'State' && initial[cap.id] != null &&
        !cap.options.some(opt => (opt.value ?? opt) === initial[cap.id])) {
      inputWarnings.push(`${cap.label} · 전달된 값 ${initial[cap.id]}${cap.unit ?? ''}은 선택할 수 없습니다.`);
    }
    return {
      id: cap.id, label: cap.label, source: cap.source ?? { capability: cap.id, path: `capabilities[${sourceIndex.get(cap.id)}]` },
      group: group.id, kind: group.kind, role: cap.role, pattern: cap.pattern,
      unit: cap.unit, initial: initial[cap.id],
      permission: cap.pattern === 'Info' ? 'read-only' : cap.write ?? cap.command?.operation ??
        (cap.pattern === 'Action' ? 'unavailable' : 'device-spec'),
    };
  }));
  const zones = taskFacts(classified);
  const decisions = groups.map((group, index) => {
    const { items, links } = zones[index];
    const { candidates } = chooseLayout(group.tasks, items, preferences?.focusId);
    const unconfirmed = items.filter(c => c.observationId && !links.some(l => l.targetId === c.id));
    for (const c of unconfirmed) notices.push(`${c.label} · 측정 대상의 관계를 확인할 수 없어 별도로 표시합니다.`);
    const separate = items.filter(c => c.pattern === 'Info' && !links.some(l => l.observationId === c.id) &&
      items.some(t => t.pattern === 'Linear' && t.unit && t.unit === c.unit))
      .map(c => ({ id: c.id, reason: 'no-unique-compatible-target' }));
    return { id: group.id, layout: group.layout, candidates, tasks: group.tasks, links, separate,
      proposedFocus: items.find(c => c.id === preferences?.focusId)?.id,
      unconfirmed: unconfirmed.map(c => c.id) };
  });
  const screen = planScreen(groups,{spec});
  if (Array.isArray(spec.sources)) checkCoverage(spec.sources, screen, controls, notices);
  const panel = derivePanelState({ spec, groups, screen, values:initial });
  const presentation = describePresentation(panel);
  const readingComparison = planReadingComparison(panel.sections);
  const mapping = { version: blueprint.schemaVersion, screen, presentation, readingComparison, decisions, controls, notices, inputWarnings, sources: spec.sources ?? [] };
  return { spec, blueprint, groups, mapping, initial, screen };
}
