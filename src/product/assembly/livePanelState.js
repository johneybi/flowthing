import { compileDeviceSpec } from './compileDeviceSpec.js';
import { checkWritable, isObservation, isPower, validateValue } from './deviceCommands.js';
import { actionFamily, runReadings, stateRoles } from './taskFacts.js';

export function compileLiveSpec(spec) {
  // Manifest samples and defaults must not participate in layout or readouts.
  const capabilities = spec.capabilities.map(cap => {
    const definition = { ...cap };
    delete definition.value;
    delete definition.defaultValue;
    return definition;
  });
  try {
    return compileDeviceSpec({ ...spec, capabilities });
  } catch {
    // A runtime-valid descriptor may have no panel bindings.
    return null;
  }
}

function requestFeedback(state, device, online) {
  const request = state?.request;
  if (!request || request.deviceId !== device.id || request.revision !== device.revision) return null;
  const { capabilityId: id, type, value } = request.command;
  const { status, code } = state;
  const setting = type === 'set';
  switch (status) {
    case 'queued':
      return online && setting ? { id, status, message: '변경 요청 대기 중' } : null;
    case 'pending':
      return online ? { id, status, message: setting ? '변경 요청 중' : '실행 요청 중' } : null;
    case 'accepted':
      return online ? { id, status, message: setting ? '변경 요청 접수 · 기기 값 확인 중' : '실행 요청 접수' } : null;
    case 'observed':
      return online && setting && device.values[id] === value
        ? { id, status, message: '기기에서 요청한 값 확인' } : null;
    case 'unknown':
      return { id, status, message: code === 'TIMEOUT'
        ? '응답 시간 초과 · 요청 결과를 확인할 수 없습니다.'
        : '요청 결과를 확인할 수 없습니다.' };
    case 'failed':
      return { id, status, message: code === 'OFFLINE' ? '연결 끊김 · 요청 실패'
        : setting ? '변경 실패' : '실행 요청 실패' };
    default:
      return null;
  }
}

// Without device timestamps, an unchanged snapshot isn't proof of freshness.
// Keep evidence across omitted fields without adding it to displayed values.
export function trackObservations(groups, values, previous, observedAt = {}) {
  const samples = new Map(previous?.samples);
  const stale = new Set(previous?.stale);
  const clocks = new Map(previous?.clocks);
  const suppliesById = new Map(previous?.suppliesById);
  const transitions = new Map(previous?.transitions);
  for (const { capabilities } of groups) {
    const supplies = capabilities.filter(isPower);
    const powered = supplies.every(cap => values[cap.id] === true);
    const supply = supplies.length === 1 ? supplies[0].id : undefined;
    if (supply && suppliesById.get(supply) !== values[supply]) {
      suppliesById.set(supply, values[supply]);
      transitions.set(supply, observedAt[supply]);
    }
    const powerAt = transitions.get(supply);
    for (const cap of capabilities) {
      const value = values[cap.id];
      const last = samples.get(cap.id);
      if (cap.requiresPower === false || !isObservation(cap, value ?? last)) {
        stale.delete(cap.id);
        samples.delete(cap.id);
        continue;
      }
      const time = observedAt[cap.id];
      const stamped = Number.isFinite(time) && Number.isFinite(powerAt);
      const newer = stamped && time > powerAt && time >= (clocks.get(cap.id) ?? 0);
      const advanced = Number.isFinite(time) && time > (clocks.get(cap.id) ?? -1);
      const process = stateRoles.has(cap.role) || ['motion','playback'].includes(cap.role);
      if (!powered && (!newer || process)) stale.add(cap.id);
      else if (stamped && (time < powerAt || time < clocks.get(cap.id))) stale.add(cap.id);
      else if (value != null && (stamped ? newer && advanced : advanced || value !== last)) stale.delete(cap.id);
      if (Number.isFinite(time)) clocks.set(cap.id, Math.max(time, clocks.get(cap.id) ?? 0));
      if (value != null) samples.set(cap.id, value);
    }
    if (capabilities.some(c => stateRoles.has(c.role) && values[c.id] === '정지')) {
      for (const item of runReadings(capabilities)) stale.add(item.id);
    }
  }
  return { samples, stale, clocks, transitions, suppliesById };
}

export function livePanelState({ snapshot, device, compiled, dispatch }, stale = new Set()) {
  const { spec, groups, screen } = compiled;
  const { values } = device;
  const online = snapshot.status === 'ready' && device.available && spec.isOnline !== false;
  const state = snapshot.requests[device.id];
  const feedback = requestFeedback(state, device, online);
  const changingPower = feedback && state.request.command.type === 'set' &&
    ['queued', 'pending', 'accepted'].includes(feedback.status);
  const targets = new Map();
  for (const { capabilities } of groups) {
    for (const cap of capabilities) targets.set(cap.id, { cap, group: capabilities });
  }

  function disabledReason(id) {
    if (!online) return '기기 연결을 확인해 주세요.';
    if (typeof dispatch !== 'function') return '제어 연결을 확인해 주세요.';
    const target = targets.get(id);
    if (!target) return '알 수 없는 기능입니다.';
    const { cap, group } = target;
    if (changingPower && (cap.requiresPower ?? !isPower(cap)) &&
        group.some(item => isPower(item) && item.id === feedback.id)) {
      return '전원 상태를 확인하고 있습니다.';
    }
    try {
      checkWritable(cap, group, values);
    } catch (error) {
      return error.message;
    }
    if (cap.pattern === 'Binary' && typeof values[id] !== 'boolean') return '현재 상태를 확인해 주세요.';
    if (cap.pattern === 'State' && !cap.options?.length) return '선택 가능한 값이 없습니다.';
    if (cap.pattern === 'Action' || ['program', 'water'].includes(cap.role)) {
      const family = actionFamily(cap, group);
      const waiting = group.some(item => (stale.has(item.id) || values[item.id] == null) && (
        (family === 'operation' && stateRoles.has(item.role)) ||
        (family === 'media' && item.role === 'playback') ||
        (family === 'position' && item.role === 'motion') ||
        (['program', 'water'].includes(cap.role) && item.role === 'washerState')
      ));
      if (waiting) return '새 동작 상태를 확인한 후 실행해 주세요.';
    }
    return '';
  }

  function onChange(capabilityId, value) {
    if (disabledReason(capabilityId)) return;
    const { cap } = targets.get(capabilityId);
    if (cap.pattern === 'Action' || values[capabilityId] === value) return;
    try {
      validateValue(cap, value);
    } catch {
      return;
    }
    return dispatch({ deviceId: device.id, type: 'set', capabilityId, value });
  }

  function onAction(capabilityId) {
    if (disabledReason(capabilityId) || targets.get(capabilityId).cap.pattern !== 'Action') return;
    return dispatch({ deviceId: device.id, type: 'invoke', capabilityId });
  }

  return {
    spec: { ...spec, isOnline: online }, groups, screen, values,
    staleIds: [...stale].filter(id => Object.hasOwn(values, id)), observedAt: device.observedAt,
    feedback, disabledReason, onChange, onAction,
  };
}
