import { needsCorrection, runReadings } from './taskFacts.js';
import { planScreen } from './planScreen.js';
import { signalKind } from './purpose.js';

const cleanLocation = value => value?.trim().toLowerCase() === 'unassigned' ? '' : value?.trim();

// The trusted groups own semantics. A plan contains IDs only. In particular a
// display decision never turns a reading into a command or a default into a sample.
export function derivePanelState({ spec, groups, screen = planScreen(groups), values = {},
  disabledReason, feedback, staleIds = [], observedAt = {} }) {
  const offline = spec.isOnline === false;
  const stale = new Set(staleIds);
  const sections = groups.map((group, index) => {
    const zone = screen.zones[index];
    const label = cleanLocation(group.label);
    const powerCap = group.capabilities.find(c => c.id === zone.powerId);
    const powerOff = group.capabilities.some(c => c.role === 'power' && values[c.id] === false);
    const off = powerOff && !group.capabilities.some(c => c.role !== 'power' && c.requiresPower === false);
    const run = new Set(runReadings(group.capabilities).map(c => c.id));
    const controlById = new Map(zone.tasks.flatMap(t => t.purposes.map(p => [p.id, p])));
    const capabilities = group.capabilities.map(cap => {
      const value = values[cap.id];
      const readOnly = cap.readOnly || cap.pattern === 'Info';
      const reason = offline ? '연결 끊김' : !readOnly && disabledReason?.(cap.id);
      const last = stale.has(cap.id) && value != null;
      const text = cap.label || cap.action || cap.command?.action || cap.id;
      const inactive = powerOff && cap.requiresPower !== false && cap.role !== 'power';
      const name = last && run.has(cap.id) ? '이전 기록 · ' + text :
        last ? '마지막 측정 · ' + text.replace(/^현재\s*/, '') :
        inactive && ['mode','fanMode'].includes(cap.role) && !text.includes('설정') ? '저장된 ' + text : text;
      const choice = controlById.get(cap.id);
      return { ...cap, control:choice?.control, exact:choice?.exact, value, readOnly, offline, off:inactive, stale: last, reason, label: name,
        accessibleName: label && groups.length > 1 ? label + ' ' + name : name,
        action: cap.action || cap.command?.action,
        feedback: feedback?.id === cap.id ? feedback : null,
        attention: !last && needsCorrection({...cap, value, defaultValue: undefined}) };
    });
    const power = capabilities.find(c => c.id === powerCap?.id);
    const items = capabilities.filter(c => c !== power);
    const byId = new Map(items.map(c => [c.id, c]));
    const alarms = items.filter(c => c.role === 'alarm');
    const alarmActive = alarms.length === 1 && !alarms[0].stale ? alarms[0].value : undefined;
    const tasks = zone.tasks.flatMap(task => {
      const members = task.ids.map(id => byId.get(id));
      if (members.every(c => c.action === 'reset' && !c.feedback) &&
          alarmActive === false) return [];
      return [{ ...task, items: members, primary: byId.get(task.primaryId),
        observation: byId.get(task.observationId),
        attention: members.some(c => c.attention || c.feedback?.status === 'failed') }];
    });
    // A mode outside the process binding stays a separate control. Bring it
    // before start only when the zone has a single unambiguous idle process.
    const processes = tasks.filter(t => t.pattern === 'operation');
    const modes = tasks.filter(t => t.pattern === 'settings' && !t.placement &&
      t.purposes.every(p => p.purpose === 'mode'));
    if (processes.length === 1 && !tasks.some(t => t.pattern === 'compare') &&
        processes[0].primary.value === '정지' && !processes[0].primary.stale &&
        modes.length === 1 && tasks.indexOf(modes[0]) > tasks.indexOf(processes[0])) {
      tasks.splice(tasks.indexOf(modes[0]), 1);
      tasks.splice(tasks.indexOf(processes[0]), 0, modes[0]);
    }
    const notices = new Map();
    for (const cap of items) {
      if (!cap.reason || offline) continue;
      const list = notices.get(cap.reason) ?? [];
      list.push(cap);
      notices.set(cap.reason, list);
    }
    const shared = [];
    if (powerOff && power && Number.isFinite(observedAt[power.id]) && items.some(c =>
      c.off && c.stale && ['operationState', 'washerState', 'playback', 'motion'].includes(c.role) &&
      ['작동 중', '세탁 중', '재생 중', '열리는 중', '닫히는 중'].includes(c.value) &&
      observedAt[c.id] >= observedAt[power.id])) {
      shared.push('전원과 동작 상태가 일치하지 않습니다. 기기 상태를 확인해 주세요.');
    }
    for (const [message, affected] of notices) {
      if (powerOff && !off && affected.every(cap => cap.off)) continue;
      if (affected.length < 2 && !off) continue;
      if (affected.every(c => c.pattern === 'Action') && !off) continue;
      for (const cap of affected) cap.sharedReason = true;
      shared.push(message);
    }
    // A location's main signal has the same position with or without
    // supporting readings, including when no battery value is supplied.
    const groupedSignal = groups.length > 1 && tasks[0]?.pattern === 'metrics' &&
      tasks[0].primaryIds?.length === 1 && signalKind(byId.get(tasks[0].primaryIds[0])) === 'detection';
    const inline = !groupedSignal && groups.length > 1 && label && items.length === 1 &&
      items[0].pattern === 'Info' && !items[0].attention && tasks[0].pattern === 'metrics';
    return { ...zone, label, power, off, shared, tasks, items, inline, groupedSignal,
      alarmActive };
  });
  // Keep independent zone identities stable while leading with a confirmed
  // process or fault, even when a secondary endpoint was discovered first.
  const urgency = zone => zone.tasks.some(t => t.reason === 'attention') ? 3
    : zone.tasks.some(t => t.reason === 'process') ? 2 : zone.columns ? 1 : 0;
  sections.sort((a,b) => urgency(b) - urgency(a));
  return { sections, room:cleanLocation(spec.room), offline };
}
