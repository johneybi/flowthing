import { commandSchema } from './schemas.js';
import { normalizeDeviceSpec } from './validateDeviceSpec.js';
import { classifyCapabilities } from './classifyCapabilities.js';
import { validateBlueprint } from './validateBlueprint.js';
import { createInitialValues } from './assemblyState.js';
import { clampValue } from '../../design-system/product/utils/range.js';

const failure = (code, message) => Object.assign(new Error(message), { code });

const validateValue = (capability, value) => {
  if (capability.pattern === 'Info' || capability.readOnly) throw failure('READ_ONLY', 'This capability is read-only.');
  if (capability.pattern === 'Binary' && typeof value === 'boolean') return;
  if (capability.pattern === 'State' && capability.options?.some(option => (typeof option === 'object' ? option.value : option) === value)) return;
  if (capability.pattern === 'Linear' && Number.isFinite(value)) {
    const min = capability.min ?? 0, max = capability.max ?? 100;
    if (value === min || value === max) return;
    const stepped = clampValue(value, min, max, capability.step ?? 1);
    if (value >= min && value <= max && Math.abs(value - stepped) <= Math.max(1, Math.abs(value)) * 1e-10) return;
  }
  throw failure('INVALID_VALUE', 'The value is outside the capability contract.');
};

/** Local simulation only. A device adapter must acknowledge or reject execution. */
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
  let values = createInitialValues(layout, spec);
  let active = null;
  let disposed = false;
  let sequence = 0;
  const emit = event => { if (!disposed) onEvent(event); };

  const planCommand = command => {
    const parsed = commandSchema.safeParse(command);
    if (!parsed.success) throw failure('INVALID_COMMAND', 'Invalid command shape.');
    const request = parsed.data;
    const capability = byId.get(request.capabilityId);
    if (!capability) throw failure('UNKNOWN_CAPABILITY', 'Unknown command target.');
    if (capability.pattern === 'Info' || capability.readOnly) throw failure('READ_ONLY', 'This capability is read-only.');
    if (request.type === 'set') {
      validateValue(capability, request.value);
      return { request, update: { [capability.id]: request.value } };
    }
    if (capability.pattern !== 'Action') throw failure('NOT_ACTION', 'This capability is not an action.');
    const effect = capability.command;
    if (!effect) throw failure('UNSUPPORTED_ACTION', 'No execution mapping is configured for this action.');
    if (effect.operation === 'noop') return { request, update: {} };
    const target = byId.get(effect.targetCapability);
    if (!target || target.pattern !== 'Linear' || target.readOnly) throw failure('INVALID_TARGET', 'The action requires a writable numeric target.');
    const value = effect.operation === 'setMaximum' ? target.max ?? 100 : target.min ?? 0;
    validateValue(target, value);
    return { request, update: { [target.id]: value } };
  };

  return {
    getValues: () => ({ ...values }),
    dispose() { disposed = true; active?.abort(); },
    async dispatch(command) {
      const id = ++sequence;
      let controller;
      let timer;
      const started = Date.now();
      try {
        if (disposed) throw failure('DISPOSED', 'The device session has ended.');
        if (active) throw failure('BUSY', 'Another command is pending.');
        if (!isOnline()) throw failure('OFFLINE', 'The device is offline.');
        const { request, update } = planCommand(command);
        controller = new AbortController();
        active = controller;
        emit({ id, status: 'pending', command: request });
        const aborted = new Promise((_, reject) => {
          controller.signal.addEventListener('abort', () => reject(failure(disposed ? 'DISPOSED' : 'TIMEOUT', disposed ? 'The device session has ended.' : 'The command timed out.')), { once: true });
          timer = setTimeout(() => controller.abort(), timeoutMs);
        });
        // Give adapters a detached request and explicitly resolved targets.
        await Promise.race([aborted, Promise.resolve().then(() => {
          if (controller.signal.aborted) throw failure('DISPOSED', 'The device session has ended.');
          return adapter.execute(structuredClone({ command: request, update }), { signal: controller.signal });
        })]);
        if (disposed || controller.signal.aborted) throw failure('DISPOSED', 'The device session has ended.');
        if (!isOnline()) throw failure('OFFLINE', 'The device disconnected before acknowledgement.');
        values = { ...values, ...update };
        const event = { id, status: 'succeeded', command: request, values: { ...values }, durationMs: Date.now() - started };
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
