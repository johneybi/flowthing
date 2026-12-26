import { clampValue } from '../../design-system/product/utils/range.js';
import { colorModes, hueAndSaturation, reportedColorValue, toSourceValue } from './matter.js';
import { setpointRoles, stateRoles } from './taskFacts.js';

export const failure = (code, message) => Object.assign(new Error(message), { code });
const invalidTarget = () => failure('INVALID_TARGET', '같은 구역에서 명령 대상을 확인할 수 없습니다.');
const invalidState = message => failure('INVALID_STATE', message);
const validOption = (capability, value) => capability.options?.some(option => (option.value ?? option) === value);

export const validateValue = (capability, value) => {
  if (capability.pattern === 'Binary' && typeof value === 'boolean') return;
  if (capability.pattern === 'State' && validOption(capability, value)) return;
  if (capability.pattern === 'Linear' && Number.isFinite(value)) {
    const min = capability.min ?? 0, max = capability.max ?? 100;
    if (value === min || value === max) return;
    const stepped = clampValue(value, min, max, capability.step ?? 1);
    if (value >= min && value <= max && Math.abs(value - stepped) <= Math.max(1, Math.abs(value)) * 1e-10) return;
  }
  throw failure('INVALID_VALUE', '허용된 값과 범위를 확인해 주세요.');
};

// Resolve roles from the trusted endpoint only. Ambiguous effects must fail closed.
const findRole = (group, role, pattern) => {
  const matches = group.filter(item => item.role === role);
  if (matches.length > 1 || (matches.length && pattern && matches[0].pattern !== pattern)) throw invalidTarget();
  return matches[0];
};

export const isPower = item => item.role === 'power' ||
  (item.role == null && (item.cluster ?? item.matterCluster) === 'OnOff');

// A setting may be exposed as Info when its write command is unavailable.
const settings = new Set([...setpointRoles, 'targetPosition', 'program', 'water', 'mode', 'fanMode',
  'brightness', 'colorTemperature', 'hue', 'saturation', 'volume', 'setting', 'setpoint', 'target']);

export const isObservation = (item, value) => {
  if (item.pattern !== 'Info' || value == null || isPower(item)) return false;
  if (settings.has(item.role) || item.observationId) return false;
  if (item.role === 'alarm' && value === true) return false;
  if (stateRoles.has(item.role) && value === '오류') return false;
  return !['temperatureSetpoint', 'operationalError', 'currentLevel'].includes(item.source?.field);
};

export const checkWritable = (capability, group, values, stale, supportsCompound = false) => {
  if (capability.pattern === 'Info' || capability.readOnly) throw failure('READ_ONLY', '읽기 전용입니다.');
  if (capability.write === hueAndSaturation && !supportsCompound) {
    throw failure('UNSUPPORTED_COMMAND', '색상과 채도를 한 번에 전송할 수 없습니다.');
  }
  // Without a supply, only an explicit dependency requires one. With a
  // supply, only an explicit opt-out permits a dependent write while off.
  if (capability.requiresPower ?? !isPower(capability)) {
    const supplies = group.filter(isPower);
    if (supplies.length > 1) throw invalidTarget();
    const [power] = supplies;
    if ((!power && capability.requiresPower) || (power && values[power.id] !== true)) {
      throw failure('POWER_REQUIRED', '먼저 전원을 켜 주세요.');
    }
  }
  if (['program', 'water'].includes(capability.role)) {
    const washer = findRole(group, 'washerState', 'Info');
    if (washer && !canBeginCycle(washer, values, stale)) throw invalidState('세탁을 정지한 후 설정을 변경해 주세요.');
  }
};

const colorFields = new Map([
  ['hue', 'currentHue'], ['saturation', 'currentSaturation'],
  ['colorTemperature', 'colorTemperatureMireds'], ['colorMode', 'colorMode'],
]);

// A shared role or group label alone cannot establish a Matter command target.
function colorMember(group, target, role) {
  const item = findRole(group, role);
  if (!item) return;
  const source = item.source;
  if (!colorFields.has(role) || item.groupId !== target.groupId || item.cluster !== 'ColorControl' || source?.cluster !== item.cluster ||
      source.clusterId !== 768 || !Number.isInteger(source.endpointId) || source.endpointId < 0 ||
      source.endpointId !== target.source?.endpointId || source.nodeId !== target.source.nodeId ||
      source.field !== colorFields.get(role)) throw invalidTarget();
  return item;
}

export function planColor(target, group, values, value, stale, local) {
  if (colorMember(group, target, target.role) !== target || target.pattern !== 'Linear') throw invalidTarget();
  const { endpointId, clusterId, nodeId } = target.source;
  const compound = target.write === hueAndSaturation;
  const members = compound ? ['hue', 'saturation'].map(role => colorMember(group, target, role)) : [target];
  const temperature = target.role === 'colorTemperature';
  const args = {}, update = {};
  for (const item of members) {
    if (!item || item.pattern !== 'Linear' || item.readOnly || !item.write) throw invalidTarget();
    const current = values[item.id];
    if (item.value == null || current == null || stale.has(item.id)) throw invalidState('같은 구역의 현재 색상 값을 확인해 주세요.');
    const next = item === target && value !== undefined ? value : current;
    validateValue(item, next);
    const raw = toSourceValue(item, next);
    if (!Number.isInteger(raw) || (temperature ? raw < 1 || raw > 0xfeff : raw < 0 || raw > 254)) throw invalidTarget();
    if (temperature && value !== undefined && raw === toSourceValue(item, current)) {
      throw invalidState('기기에 전달할 값이 현재 설정과 같습니다.');
    }
    const reported = reportedColorValue(item, raw);
    if (!Number.isFinite(reported)) throw invalidTarget();
    args[temperature ? 'colorTemperatureMireds' : item.role] = raw;
    update[item.id] = reported;
  }
  // Only the simulator models the mode transition. An adapter's receipt
  // does not tell us which mode a physical device currently reports.
  if (local) {
    const mode = colorMember(group, target, 'colorMode');
    if (mode) update[mode.id] = colorModes[temperature ? 2 : 0];
  }
  return { update, compound, matter: { ...(nodeId !== undefined && { nodeId }), endpointId, clusterId, command: target.write, args } };
}

export const planMovement = (group, values, action, destination, stale) => {
  const position = findRole(group, 'position', 'Info');
  const motion = findRole(group, 'motion', 'Info');
  const target = findRole(group, 'targetPosition');
  if (!position || !motion) throw invalidTarget();
  if (target && !['Info', 'Linear'].includes(target.pattern)) throw invalidTarget();
  const current = values[position.id];
  if (!Number.isFinite(current) || current < 0 || current > 100) throw invalidTarget();
  if (target?.pattern === 'Linear') checkWritable(target, group, values);
  if (action === 'set' && destination === undefined) return;
  const stopping = action === 'stop';
  if (stopping && (stale?.has(motion.id) || !['열리는 중', '닫히는 중'].includes(values[motion.id]))) {
    throw invalidState('이동 중에만 정지할 수 있습니다.');
  }
  const goal = stopping ? current : destination;
  if (!Number.isFinite(goal) || goal < 0 || goal > 100) throw invalidTarget();
  if (target?.pattern === 'Linear' && !stopping) validateValue(target, goal);
  if (['open', 'close'].includes(action) && current === goal && !stale?.has(position.id) && values[motion.id] === '정지') {
    throw invalidState('이미 해당 위치에 있습니다.');
  }
  const direction = goal > current ? '열리는 중' : goal < current ? '닫히는 중' : '정지';
  return {
    update: { ...(target && { [target.id]: goal }), [motion.id]: direction },
    movement: { position: position.id, motion: motion.id, goal },
  };
};

const operationTransitions = running => ({
  start: [['정지'], running],
  pause: [[running], '일시 정지'],
  resume: [['일시 정지'], running],
  stop: [[running, '일시 정지'], '정지'],
});

const transitions = {
  playback: {
    play: [['정지', '일시 정지'], '재생 중'],
    pause: [['재생 중'], '일시 정지'],
    stop: [['재생 중', '일시 정지'], '정지'],
  },
  washerState: operationTransitions('세탁 중'),
  operationState: operationTransitions('작동 중'),
};

// A new local cycle may use a modeled start edge. Never publish a synthetic
// stopped state or let the previous cycle authorize pause, resume or stop.
const canBeginCycle = (state, values, stale) => {
  const previous = values[state.id];
  if (!stale?.has(state.id)) return previous === '정지';
  return Object.values(transitions[state.role]).some(([allowed]) => allowed.includes(previous));
};

const actionRoles = new Map([
  ['MediaPlayback', ['playback']], ['OperationalState', ['washerState', 'operationState']],
  ['WindowCovering', ['motion']],
]);

const clusterOf = item => {
  if (item.cluster != null && item.matterCluster != null && item.cluster !== item.matterCluster) throw invalidTarget();
  return item.cluster ?? item.matterCluster;
};

export const planSimulation = (capability, group, values, stale) => {
  const { action } = capability.command;
  if (capability.action && capability.action !== action) throw invalidTarget();
  const cluster = clusterOf(capability);
  if (action === 'previous' || action === 'next') throw failure('UNSUPPORTED_ACTION', '곡 목록이 없어 곡을 변경할 수 없습니다.');
  if (action === 'reset') {
    if (cluster != null && cluster !== 'RefrigeratorAlarm') throw invalidTarget();
    const alarm = findRole(group, 'alarm', 'Info');
    if (!alarm) throw invalidTarget();
    if (values[alarm.id] !== true) throw invalidState('해제할 경보가 없습니다.');
    return { update: { [alarm.id]: false } };
  }

  // A shared endpoint may expose more than one kind of pause or stop.
  const candidates = cluster == null ? ['motion', ...Object.keys(transitions)] : actionRoles.get(cluster);
  if (!candidates) throw invalidTarget();
  const roles = candidates.filter(role => {
    const supports = role === 'motion' ? ['open', 'close', 'stop'].includes(action) : Object.hasOwn(transitions[role], action);
    return supports && group.some(item => item.role === role);
  });
  if (roles.length !== 1) throw invalidTarget();
  const [role] = roles;
  if (role === 'motion') return planMovement(group, values, action, action === 'open' ? 100 : 0, stale);
  const state = findRole(group, role, 'Info');
  const stateCluster = clusterOf(state);
  if (stateCluster != null && !actionRoles.get(stateCluster)?.includes(role)) throw invalidTarget();
  const [allowed, next] = transitions[role][action];
  if (stale?.has(state.id)) {
    if (!allowed.includes('정지') || !canBeginCycle(state, values, stale)) {
      throw invalidState('이전 동작 상태를 확인할 수 없습니다. 새로 시작해 주세요.');
    }
  } else if (!allowed.includes(values[state.id])) throw invalidState('현재 상태에서는 실행할 수 없습니다.');
  if (role === 'washerState' && action === 'start') {
    for (const setting of group.filter(item => item.pattern === 'State' && ['program', 'water'].includes(item.role))) {
      if (!validOption(setting, values[setting.id])) {
        throw invalidState(setting.role === 'water' ? '허용된 세탁 온도를 선택해 주세요.' : '세탁 코스를 선택해 주세요.');
      }
    }
  }
  return { update: { [state.id]: next } };
};
