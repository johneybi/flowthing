import { commandSchema } from './schemas.js';
import { hueAndSaturation } from './matter.js';
import { normalizeDeviceSpec } from './validateDeviceSpec.js';
import { classifyCapabilities } from './classifyCapabilities.js';
import { validateBlueprint } from './validateBlueprint.js';
import { createInitialValues } from './assemblyState.js';
import { runReadings, stateRoles } from './taskFacts.js';
import { checkWritable, failure, isObservation, isPower, planColor, planMovement, planSimulation, validateValue } from './deviceCommands.js';

// executeCompound opts in to a single atomic call with both resolved values.
// A scalar adapter cannot acknowledge one half on behalf of the whole pair.
export const simulationAdapter = { execute: async () => {} };

// The host supplies the trusted manifest and transport. Neither comes from AI JSON.
// A runtime owns one immutable spec snapshot; dispose it when switching devices.
export const createCommandRuntime = ({ blueprint, trustedSpec, adapter = simulationAdapter, isOnline = () => true, timeoutMs = 5000, onEvent = () => {} }) => {
  const spec = normalizeDeviceSpec(structuredClone(trustedSpec));
  const layout = structuredClone(blueprint);
  const validation = validateBlueprint(layout, spec);
  if (!validation.ok) throw failure('INVALID_BLUEPRINT', validation.errors.map(issue => issue.message).join('\n'));
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw failure('INVALID_TIMEOUT', 'A positive timeout is required.');
  const capabilities = classifyCapabilities(spec.capabilities);
  const byId = new Map(capabilities.map(capability => [capability.id, capability]));
  const groups = Map.groupBy(capabilities, item => item.groupId);
  const local = adapter === simulationAdapter;
  const supportsCompound = local || typeof adapter.executeCompound === 'function';
  const online = () => spec.isOnline !== false && (typeof isOnline === 'function' ? isOnline() : isOnline);
  const movements = new Map();
  const stale = new Set();
  let values = createInitialValues(layout, spec);
  let active = null;
  let disposed = false;
  let sequence = 0;
  const emit = event => { if (!disposed) onEvent(event); };

  const cancelMovement = position => {
    clearInterval(movements.get(position));
    movements.delete(position);
  };

  // Power changes invalidate evidence, never the last reported values.
  const invalidateGroup = group => {
    for (const item of group) {
      if (item.role === 'position') cancelMovement(item.id);
      if (item.requiresPower !== false && isObservation(item, values[item.id])) stale.add(item.id);
    }
  };
  const endRun = group => {
    for (const item of runReadings(group)) if (values[item.id] != null) stale.add(item.id);
  };
  for (const group of groups.values()) {
    if (group.some(item => isPower(item) && values[item.id] === false)) invalidateGroup(group);
    if (group.some(item => stateRoles.has(item.role) && values[item.id] === '정지')) endRun(group);
  }

  const planCommand = request => {
    if (disposed) throw failure('DISPOSED', '기기 세션이 종료되었습니다.');
    if (active) throw failure('BUSY', '다른 명령을 처리하고 있습니다.');
    if (!online()) throw failure('OFFLINE', '기기 연결이 끊어졌습니다.');
    const capability = byId.get(request.capabilityId);
    if (!capability) throw failure('UNKNOWN_CAPABILITY', '알 수 없는 기능입니다.');
    const group = groups.get(capability.groupId);
    checkWritable(capability, group, values, local ? stale : undefined, supportsCompound);
    const planSet = (target, value) => {
      // UI preflight precedes the user's choice of a value.
      if (target.pattern === 'State' && !target.options?.length) throw failure('INVALID_TARGET', '선택 가능한 값이 없습니다.');
      if (value !== undefined) validateValue(target, value);
      if (target.source?.cluster === 'ColorControl' || target.write === hueAndSaturation) {
        return planColor(target, group, values, value, stale, local);
      }
      if (target.write === 'Toggle' && target.pattern === 'Binary' && value !== undefined &&
          (typeof values[target.id] !== 'boolean' || values[target.id] === value)) {
        throw failure('INVALID_STATE', '현재 상태를 반대로 변경할 때만 전환할 수 있습니다.');
      }
      if (local && target.role === 'targetPosition') return planMovement(group, values, 'set', value, stale);
      return { update: { [target.id]: value } };
    };
    if (request.type === 'set') return planSet(capability, request.value);
    if (capability.pattern !== 'Action') throw failure('NOT_ACTION', '실행 가능한 명령이 아닙니다.');
    const effect = capability.command;
    if (!effect) throw failure('UNSUPPORTED_ACTION', '이 명령을 지원하지 않습니다.');
    if (effect.operation === 'noop') return { update: {} };
    if (effect.operation === 'simulate') {
      if (!local) throw failure('UNSUPPORTED_ACTION', '미리보기에서만 실행할 수 있습니다.');
      return planSimulation(capability, group, values, stale);
    }
    const target = byId.get(effect.targetCapability);
    if (!target || target.groupId !== capability.groupId || target.pattern !== 'Linear' || target.readOnly) {
      throw failure('INVALID_TARGET', '같은 구역에 조절 가능한 숫자 대상이 필요합니다.');
    }
    checkWritable(target, group, values, local ? stale : undefined, supportsCompound);
    const value = effect.operation === 'setMaximum' ? target.max ?? 100 : target.min ?? 0;
    return planSet(target, value);
  };

  const followMovement = ({ position, motion, goal }, id, request) => {
    cancelMovement(position);
    if (values[position] === goal && !stale.has(position)) return;
    const timer = setInterval(() => {
      if (movements.get(position) !== timer) return;
      if (!online()) {
        cancelMovement(position);
        stale.add(motion);
        stale.add(position);
        return;
      }
      const distance = goal - values[position];
      const done = Math.abs(distance) <= 5;
      if (done) {
        cancelMovement(position);
        values[motion] = '정지';
      }
      values[position] = done ? goal : values[position] + Math.sign(distance) * 5;
      stale.delete(position);
      emit({ id, status: 'observed', command: { ...request }, values: { ...values } });
    }, 100);
    movements.set(position, timer);
  };

  return {
    getValues: () => ({ ...values }),
    // These IDs qualify the corresponding values in getValues(). Only a new
    // observation of that field can make it current again.
    getStaleIds: () => [...stale],
    disabledReason(capabilityId) {
      const type = byId.get(capabilityId)?.pattern === 'Action' ? 'invoke' : 'set';
      try {
        planCommand({ type, capabilityId });
        return '';
      } catch (error) {
        return error.message;
      }
    },
    dispose() {
      disposed = true;
      active?.abort();
      for (const timer of movements.values()) clearInterval(timer);
      movements.clear();
    },
    async dispatch(command) {
      const id = ++sequence;
      let controller;
      let timer;
      const started = Date.now();
      try {
        const parsed = commandSchema.safeParse(command);
        if (!parsed.success) throw failure('INVALID_COMMAND', '잘못된 명령 형식입니다.');
        const request = parsed.data;
        const { update, movement, compound, matter } = planCommand(request);
        controller = new AbortController();
        active = controller;
        emit({ id, status: 'pending', command: { ...request } });
        const aborted = new Promise((_, reject) => {
          controller.signal.addEventListener('abort', () => reject(failure(disposed ? 'DISPOSED' : 'TIMEOUT', disposed ? 'The device session has ended.' : 'The command timed out.')), { once: true });
          timer = setTimeout(() => controller.abort(), timeoutMs);
        });
        // Give adapters a detached request and explicitly resolved targets.
        await Promise.race([aborted, Promise.resolve().then(() => {
          if (controller.signal.aborted) throw failure('DISPOSED', 'The device session has ended.');
          const payload = structuredClone({ command: request, update, ...(matter && { matter }) });
          const context = { signal: controller.signal };
          return compound && !local ? adapter.executeCompound(payload, context) : adapter.execute(payload, context);
        })]);
        if (disposed || controller.signal.aborted) throw failure('DISPOSED', 'The device session has ended.');
        if (!online()) throw failure('OFFLINE', '기기 연결이 끊어졌습니다.');
        values = { ...values, ...update };
        for (const key of Object.keys(update)) {
          const item = byId.get(key);
          if (isPower(item) && values[key] === false) invalidateGroup(groups.get(item.groupId));
          else if (local) stale.delete(key);
          if (stateRoles.has(item.role) && values[key] === '정지') endRun(groups.get(item.groupId));
        }
        if (movement) followMovement(movement, id, request);
        const event = { id, status: 'succeeded', command: { ...request }, values: { ...values }, durationMs: Date.now() - started };
        emit(event);
        return event;
      } catch (error) {
        const event = { id, status: 'failed', code: typeof error?.code === 'string' ? error.code : 'EXECUTION_FAILED', message: error instanceof Error ? error.message : 'Command failed.', durationMs: Date.now() - started };
        emit(event);
        return event;
      } finally {
        clearTimeout(timer);
        if (controller && active === controller) active = null;
      }
    },
  };
};
