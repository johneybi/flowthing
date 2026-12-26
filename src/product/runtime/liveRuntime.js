import { classifyCapability } from '../assembly/classifyCapabilities.js';
import { commandSchema, identifierSchema, scalarSchema } from '../assembly/schemas.js';
import { isRecord, normalizeDeviceSpec } from '../assembly/validateDeviceSpec.js';
import { clampValue } from '../../design-system/product/utils/range.js';

const failure = (code, message) => Object.assign(new Error(message), { code });
const statuses = new Set(['connecting', 'syncing', 'ready', 'disconnected', 'error']);
const dispatchKeys = new Set(['deviceId', 'capabilityId', 'type', 'value']);
const rejectionCodes = new Set(['COMMAND_REJECTED', 'INVALID_COMMAND', 'INVALID_VALUE', 'UNKNOWN_DEVICE', 'UNKNOWN_CAPABILITY', 'READ_ONLY', 'NOT_ACTION', 'STALE_REVISION', 'UNAVAILABLE', 'UNSUPPORTED_COMMAND', 'NOT_AUTHORIZED']);
const validRevision = revision => typeof revision === 'string' || (typeof revision === 'number' && Number.isFinite(revision));
const detached = value => {
  try { return structuredClone(value); } catch { return undefined; }
};
// Window timers require their native receiver in browsers. Do not capture them
// as methods of the injected timer object (that changes their `this` binding).
const defaultTimers = {
  setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
  clearTimeout: handle => globalThis.clearTimeout(handle),
};

const validateCommand = (spec, command) => {
  const capability = spec.capabilities.find(item => item.id === command.capabilityId);
  if (!capability) throw failure('UNKNOWN_CAPABILITY', 'Unknown command target.');
  const pattern = classifyCapability(capability);
  if (pattern === 'Info') throw failure('READ_ONLY', 'This capability is read-only.');
  if (command.type === 'invoke') {
    if (pattern !== 'Action') throw failure('NOT_ACTION', 'This capability is not an action.');
    // Transport mappings belong to the connection, not Blueprint or simulation effects.
    return capability;
  }
  const value = command.value;
  if (pattern === 'Binary' && typeof value === 'boolean') return capability;
  if (pattern === 'State' && capability.options?.some(option => (isRecord(option) ? option.value : option) === value)) return capability;
  if (pattern === 'Linear' && Number.isFinite(value)) {
    const min = capability.min ?? 0, max = capability.max ?? 100;
    const snapped = clampValue(value, min, max, capability.step ?? 1);
    if (value >= min && value <= max && (value === min || value === max || Math.abs(value - snapped) <= Math.max(1, Math.abs(value)) * 1e-10)) return capability;
  }
  throw failure('INVALID_VALUE', 'The value is outside the capability contract.');
};

const validObservation = (capability, value) => {
  if (!scalarSchema.safeParse(value).success) return false;
  // Read-only evidence changes permission, not the underlying value type.
  const readable = { ...capability };
  delete readable.readOnly;
  delete readable.readonly;
  if (readable.kind?.trim().toLowerCase() === 'sensor') delete readable.kind;
  if (readable.cluster === 'TemperatureMeasurement') delete readable.cluster;
  if (readable.matterCluster === 'TemperatureMeasurement') delete readable.matterCluster;
  const pattern = classifyCapability(readable);
  if (pattern === 'Binary') return typeof value === 'boolean';
  if (pattern === 'State') return capability.options?.some(option => (isRecord(option) ? option.value : option) === value) === true;
  if (pattern === 'Action') return false;
  if (pattern === 'Linear') {
    try { validateCommand({ capabilities: [readable] }, { type: 'set', capabilityId: readable.id, value }); return true; } catch { return false; }
  }
  // Generic info permits scalar state text. Explicit numeric metadata still
  // constrains a sensor without inventing default ranges for measurements.
  if (capability.unit || capability.min !== undefined || capability.max !== undefined) {
    return typeof value === 'number' && Number.isFinite(value) && (capability.min === undefined || value >= capability.min) && (capability.max === undefined || value <= capability.max);
  }
  return true;
};

const normalizeDevices = devices => {
  if (!Array.isArray(devices)) throw failure('INVALID_DEVICES', 'A full device snapshot is required.');
  const ids = new Set();
  return devices.map(input => {
    if (!isRecord(input) || !identifierSchema.safeParse(input.id).success || ids.has(input.id) ||
        typeof input.name !== 'string' || !validRevision(input.revision) ||
        typeof input.available !== 'boolean' || !isRecord(input.values)) {
      throw failure('INVALID_DEVICES', 'Invalid or duplicate device descriptor.');
    }
    ids.add(input.id);
    const spec = normalizeDeviceSpec(structuredClone(input.spec));
    const capabilities = new Map(spec.capabilities.map(capability => [capability.id, capability]));
    // Unknown/invalid observations stay absent; never clamp or use spec defaults.
    const values = Object.fromEntries(Object.entries(input.values).filter(([id, value]) => capabilities.has(id) && validObservation(capabilities.get(id), value)));
    const observedAt = isRecord(input.observedAt) && Object.fromEntries(Object.entries(input.observedAt)
      .filter(([id, time]) => Object.hasOwn(values, id) && Number.isFinite(time) && time >= 0));
    return { id: input.id, name: input.name, spec, revision: input.revision, available: input.available, values,
      ...(observedAt && { observedAt }) };
  });
};

/**
 * Observed-state session, independent of any provider and of the simulation runtime.
 *
 * onChange(snapshot) and getSnapshot() expose detached {status, devices, requests}.
 * requests[deviceId] = {id, status, request: {deviceId, revision, command}, ...}.
 * Statuses: queued -> pending -> accepted -> observed (set only), or
 * superseded / unknown / failed. Receipt resolution means acceptance, never state.
 * dispatch() resolves at observed for sets, accepted for invokes, or a terminal
 * status. Validation failures also publish failed for a valid deviceId.
 * An already-observed target with no outstanding work is a validated local no-op.
 * Otherwise only a devices event AFTER sending observes a set. Invokes infer no
 * effects. Receipts must explicitly have accepted:true; malformed receipts leave
 * the outcome unknown. Generic thrown transport errors are ambiguous; a definite
 * rejection uses accepted:false or a known command-validation error code.
 *
 * One transport call per device normally runs at a time; its queue retains only
 * the newest set. A trusted action:'stop' (or id:'stop') bypasses that gate and
 * discards the queue. It cannot cancel a command already sent to the provider.
 * Disconnect, revision change and timeout abandon work without resending it.
 * timers: {setTimeout, clearTimeout} is injectable for deterministic host tests.
 */
/** @param {import('./contracts').LiveRuntimeOptions} options */
export const createLiveRuntime = ({ connection, timeoutMs = 5000, onChange = () => {}, timers = defaultTimers }) => {
  if (!connection || ['connect', 'disconnect', 'subscribe', 'execute'].some(method => typeof connection[method] !== 'function')) throw failure('INVALID_CONNECTION', 'A connection implementing the live contract is required.');
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw failure('INVALID_TIMEOUT', 'A positive timeout is required.');
  if (typeof timers.setTimeout !== 'function' || typeof timers.clearTimeout !== 'function') throw failure('INVALID_TIMERS', 'Both timer functions are required.');
  let status = 'disconnected', devices = [], sequence = 0;
  let started = false, disposed = false, unsubscribe, startPromise;
  const requests = new Map(), operations = new Set(), inFlight = new Map(), queued = new Map();
  const getSnapshot = () => structuredClone({ status, devices, requests: Object.fromEntries(requests) });
  const emit = () => {
    // An observer cannot turn a transport receipt into an unhandled rejection.
    if (!disposed) { try { onChange(getSnapshot()); } catch { /* Observer-owned error. */ } }
  };
  const descriptor = id => devices.find(device => device.id === id);
  const retire = operation => {
    timers.clearTimeout(operation.timer);
    operations.delete(operation);
  };
  const publish = operation => {
    if (requests.get(operation.request.deviceId)?.id === operation.id) requests.set(operation.request.deviceId, operation.state);
  };
  const finish = (operation, result, details = {}) => {
    if (operation.settled) return;
    operation.settled = true;
    operation.state = { id: operation.id, status: result, request: operation.request, ...details };
    publish(operation);
    operation.resolve(structuredClone(operation.state));
    const deviceId = operation.request.deviceId;
    if (inFlight.get(deviceId) !== operation && queued.get(deviceId) !== operation) retire(operation);
    emit();
  };
  const abandonDevice = (deviceId, code, message) => {
    inFlight.delete(deviceId);
    queued.delete(deviceId);
    for (const operation of [...operations]) {
      if (operation.request.deviceId !== deviceId) continue;
      finish(operation, 'unknown', { code, message });
      retire(operation);
    }
  };
  const abandonAll = (code, message) => {
    for (const deviceId of new Set([...operations].map(operation => operation.request.deviceId))) abandonDevice(deviceId, code, message);
  };
  const setStatus = next => {
    status = next;
    if (next !== 'ready') abandonAll('CONNECTION_NOT_READY', 'The connection is no longer ready; command outcome is unknown.');
    emit();
  };
  const receive = event => {
    if (disposed || !started) return;
    if (event?.type === 'status' && statuses.has(event.status)) {
      setStatus(event.status);
    } else if (event?.type === 'devices') {
      try {
        devices = normalizeDevices(event.devices);
      } catch {
        setStatus('error');
        return;
      }
      for (const operation of [...operations]) {
        const device = descriptor(operation.request.deviceId);
        if (!device || !device.available || device.revision !== operation.request.revision) {
          abandonDevice(operation.request.deviceId, 'DEVICE_CHANGED', 'The device is unavailable or its capability revision changed.');
          continue;
        }
        const command = operation.request.command;
        if (!operation.settled && operation.sent && command.type === 'set' &&
            Object.hasOwn(device.values, command.capabilityId) && device.values[command.capabilityId] === command.value) finish(operation, 'observed');
      }
      emit();
    }
  };
  const release = operation => {
    const deviceId = operation.request.deviceId;
    if (inFlight.get(deviceId) !== operation) return;
    inFlight.delete(deviceId);
    if (operation.settled) retire(operation);
    const next = queued.get(deviceId);
    if (next) {
      queued.delete(deviceId);
      send(next);
    }
  };
  const reject = (operation, error) => {
    // A thrown transport error alone cannot prove the provider rejected a write.
    // Providers may identify a definite refusal with accepted:false or a contract
    // validation code. All other errors are ambiguous and must not be retried.
    if (error?.accepted === false || rejectionCodes.has(error?.code)) {
      finish(operation, 'failed', { code: typeof error?.code === 'string' ? error.code : 'EXECUTION_FAILED', message: error instanceof Error ? error.message : 'The connection rejected the command.' });
      release(operation);
    } else abandonDevice(operation.request.deviceId, typeof error?.code === 'string' ? error.code : 'TRANSPORT_LOST', 'Transport outcome is unknown.');
  };
  const send = operation => {
    if (disposed || !operations.has(operation) || operation.settled) return;
    const device = descriptor(operation.request.deviceId);
    if (status !== 'ready' || !device?.available || device.revision !== operation.request.revision) {
      abandonDevice(operation.request.deviceId, 'DEVICE_CHANGED', 'The queued command is no longer valid.');
      return;
    }
    inFlight.set(device.id, operation);
    operation.state = { id: operation.id, status: 'pending', request: operation.request };
    publish(operation);
    emit();
    // Defer execution so callback disposal/supersession cannot start stale work.
    Promise.resolve().then(() => {
      if (!operations.has(operation) || disposed) return;
      if (operation.settled) { release(operation); return; }
      const current = descriptor(operation.request.deviceId);
      if (status !== 'ready' || !current?.available || current.revision !== operation.request.revision) {
        abandonDevice(operation.request.deviceId, 'DEVICE_CHANGED', 'The command is no longer valid before execution.');
        return;
      }
      validateCommand(current.spec, operation.request.command);
      operation.sent = true;
      return connection.execute(structuredClone(operation.request));
    }).then(receipt => {
      if (!operations.has(operation) || disposed) return;
      if (!operation.settled) {
        if (receipt?.accepted === false) {
          reject(operation, failure('COMMAND_REJECTED', 'The connection rejected the command.'));
          return;
        }
        if (receipt?.accepted !== true) {
          abandonDevice(operation.request.deviceId, 'INVALID_RECEIPT', 'No explicit command acceptance was received.');
          return;
        }
        if (operation.request.command.type === 'invoke') finish(operation, 'accepted', { receipt: detached(receipt) });
        else {
          operation.state = { id: operation.id, status: 'accepted', request: operation.request, receipt: detached(receipt) };
          publish(operation);
          emit();
        }
      }
      release(operation);
    }, error => {
      if (!operations.has(operation) || disposed) return;
      if (operation.settled) release(operation);
      else reject(operation, error);
    });
  };

  return {
    getSnapshot,
    start() {
      if (disposed) return Promise.resolve();
      if (started) return startPromise;
      started = true;
      setStatus('connecting');
      try {
        unsubscribe = connection.subscribe(receive);
        if (typeof unsubscribe !== 'function') throw failure('INVALID_SUBSCRIPTION', 'subscribe must return an unsubscribe function.');
        if (disposed) unsubscribe();
        startPromise = Promise.resolve(disposed ? undefined : connection.connect()).catch(() => { if (!disposed) setStatus('error'); });
      } catch {
        setStatus('error');
        startPromise = Promise.resolve();
      }
      return startPromise;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      status = 'disconnected';
      abandonAll('DISPOSED', 'The session ended; command outcome is unknown.');
      if (typeof unsubscribe === 'function') { try { unsubscribe(); } catch { /* Continue transport cleanup. */ } }
      if (started) {
        try { Promise.resolve(connection.disconnect()).catch(() => {}); } catch { /* Cleanup also supports synchronous transports. */ }
      }
    },
    dispatch(input) {
      let request, capability;
      try {
        if (disposed) throw failure('DISPOSED', 'The session has ended.');
        if (!isRecord(input) || Object.keys(input).some(key => !dispatchKeys.has(key)) || !identifierSchema.safeParse(input.deviceId).success) throw failure('INVALID_COMMAND', 'Invalid command shape.');
        const { deviceId, ...candidate } = input;
        const parsed = commandSchema.safeParse(candidate);
        if (!parsed.success) throw failure('INVALID_COMMAND', 'Invalid command shape.');
        const device = descriptor(deviceId);
        if (!device) throw failure('UNKNOWN_DEVICE', 'Unknown device.');
        request = { deviceId, revision: device.revision, command: parsed.data };
        if (status !== 'ready' || !device.available) throw failure('OFFLINE', 'The device connection is not ready.');
        capability = validateCommand(device.spec, parsed.data);
        const noOp = parsed.data.type === 'set' && Object.hasOwn(device.values, parsed.data.capabilityId) && device.values[parsed.data.capabilityId] === parsed.data.value && ![...operations].some(operation => operation.request.deviceId === deviceId);
        const stop = parsed.data.type === 'invoke' && (capability.action?.trim().toLowerCase() === 'stop' || capability.id.trim().toLowerCase() === 'stop');
        if (parsed.data.type === 'invoke' && !stop && inFlight.has(deviceId)) throw failure('BUSY', 'Another command is being sent to this device.');
        if (stop) {
          // Detach old gates before superseding; late receipts cannot unlock stop.
          inFlight.delete(deviceId);
          queued.delete(deviceId);
        } else {
          const previousQueued = queued.get(deviceId);
          if (previousQueued) queued.delete(deviceId);
        }
        for (const previous of [...operations]) {
          if (previous.request.deviceId === deviceId) {
            finish(previous, 'superseded');
            if (inFlight.get(deviceId) !== previous && queued.get(deviceId) !== previous) retire(previous);
          }
        }
        let resolve;
        const result = new Promise(done => { resolve = done; });
        const operation = { id: ++sequence, request, resolve, settled: false, sent: false };
        operation.state = { id: operation.id, status: 'queued', request };
        requests.set(deviceId, operation.state);
        operations.add(operation);
        if (noOp) {
          finish(operation, 'observed');
          return result;
        }
        operation.timer = timers.setTimeout(() => {
          if (!operations.has(operation)) return;
          // A hung transport also abandons its queued target, with no late send.
          if (inFlight.get(deviceId) === operation) abandonDevice(deviceId, 'TIMEOUT', 'Command outcome is unknown after timeout.');
          else {
            if (queued.get(deviceId) === operation) queued.delete(deviceId);
            finish(operation, 'unknown', { code: 'TIMEOUT', message: 'Command outcome is unknown after timeout.' });
            retire(operation);
          }
        }, timeoutMs);
        if (inFlight.has(deviceId)) {
          queued.set(deviceId, operation);
          emit();
        } else send(operation);
        return result;
      } catch (error) {
        const result = { id: ++sequence, status: 'failed', request, code: error?.code ?? 'INVALID_COMMAND', message: error?.message ?? 'Invalid command.' };
        if (!disposed && identifierSchema.safeParse(input?.deviceId).success) {
          requests.set(input.deviceId, result);
          emit();
        }
        return Promise.resolve(detached(result));
      }
    },
  };
};
