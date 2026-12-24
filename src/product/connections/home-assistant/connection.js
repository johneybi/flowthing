import { commandSchema } from '../../assembly/schemas.js';
import { mapEntities } from './mapping.js';

const failure = (code, message) => Object.assign(new Error(message), { code });
const clone = value => structuredClone(value);

// This resolver is private. No service, domain, target, or service data comes from a blueprint.
const resolveService = (device, command) => {
  const capability = device.spec.capabilities.find(item => item.id === command.capabilityId);
  if (!capability) throw failure('UNKNOWN_CAPABILITY', 'Unknown capability.');
  if (capability.readOnly) throw failure('READ_ONLY', 'This capability is read-only.');
  const domain = device.id.split('.')[0];
  if (domain === 'cover') {
    if (command.type === 'invoke') {
      const services = { open: 'open_cover', close: 'close_cover', stop: 'stop_cover' };
      if (Object.hasOwn(services, command.capabilityId)) return { domain, service: services[command.capabilityId], data: {} };
    }
    if (command.type === 'set' && command.capabilityId === 'position' && Number.isInteger(command.value) && command.value >= 0 && command.value <= 100) {
      return { domain, service: 'set_cover_position', data: { position: command.value } };
    }
  }
  if (domain === 'light' && command.type === 'set') {
    if (command.capabilityId === 'power' && typeof command.value === 'boolean') return { domain, service: command.value ? 'turn_on' : 'turn_off', data: {} };
    if (command.capabilityId === 'brightness' && Number.isInteger(command.value) && command.value >= 0 && command.value <= 100) return { domain, service: 'turn_on', data: { brightness: Math.round(command.value * 255 / 100) } };
  }
  throw failure('INVALID_VALUE', 'The command is outside the capability contract.');
};

export const createHomeAssistantConnection = ({ auth, client }) => {
  if (!auth || !client || !['createConnection', 'subscribeEntities', 'callService'].every(key => typeof client[key] === 'function')) throw new TypeError('Home Assistant auth and the official client module are required.');
  const listeners = new Set();
  let statusEvent = { type: 'status', status: 'disconnected' };
  let devices = [];
  let socket = null;
  let unsubscribeEntities = null;
  let removeSocketListeners = () => {};
  let connecting = null;
  let generation = 0;
  let transportEpoch = 0;

  const deliver = (listener, event) => {
    // A view subscriber must not break transport cleanup or the other subscribers.
    try { listener(clone(event)); } catch { /* Listener failures belong to the view. */ }
  };
  const emit = event => { for (const listener of [...listeners]) deliver(listener, event); };
  const setStatus = (status, message) => {
    statusEvent = { type: 'status', status, ...(message ? { message } : {}) };
    emit(statusEvent);
  };
  const invalidateDevices = () => {
    devices = devices.map(device => ({ ...device, available: false }));
    emit({ type: 'devices', devices });
  };
  const cleanup = () => {
    const oldSocket = socket;
    socket = null;
    removeSocketListeners();
    removeSocketListeners = () => {};
    const unsubscribe = unsubscribeEntities;
    unsubscribeEntities = null;
    try { unsubscribe?.(); } finally { oldSocket?.close(); }
  };

  return {
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('A listener is required.');
      listeners.add(listener);
      deliver(listener, statusEvent);
      if (listeners.has(listener)) deliver(listener, { type: 'devices', devices });
      return () => listeners.delete(listener);
    },
    connect() {
      if (connecting) return connecting;
      if (socket) return Promise.resolve();
      const currentGeneration = ++generation;
      setStatus('connecting');
      const active = () => generation === currentGeneration;
      const work = (async () => {
        try {
          const connection = await client.createConnection({ auth });
          if (!active()) {
            connection.close();
            throw failure('CONNECT_CANCELLED', 'The connection attempt was cancelled.');
          }
          socket = connection;
          const onDisconnected = () => {
            if (!active()) return;
            ++transportEpoch;
            setStatus('disconnected');
            invalidateDevices();
          };
          const onReady = () => { if (active()) setStatus('syncing'); };
          const onError = () => {
            if (!active()) return;
            ++transportEpoch;
            setStatus('error', 'Home Assistant authentication must be renewed.');
            invalidateDevices();
          };
          const handlers = { ready: onReady, disconnected: onDisconnected, 'reconnect-error': onError };
          Object.entries(handlers).forEach(([event, handler]) => connection.addEventListener(event, handler));
          removeSocketListeners = () => Object.entries(handlers).forEach(([event, handler]) => connection.removeEventListener(event, handler));
          setStatus('syncing');
          const unsubscribe = await client.subscribeEntities(connection, states => {
            if (!active() || connection.connected === false || !['syncing', 'ready'].includes(statusEvent.status)) return;
            devices = mapEntities(states);
            emit({ type: 'devices', devices });
            if (active() && statusEvent.status === 'syncing') setStatus('ready');
          });
          if (!active()) {
            unsubscribe();
            throw failure('CONNECT_CANCELLED', 'The connection attempt was cancelled.');
          }
          unsubscribeEntities = unsubscribe;
        } catch (error) {
          if (active()) {
            cleanup();
            setStatus('error', 'Unable to connect to Home Assistant.');
            invalidateDevices();
          }
          throw error;
        }
      })();
      connecting = work.finally(() => { if (active()) connecting = null; });
      return connecting;
    },
    disconnect() {
      ++generation;
      connecting = null;
      try { cleanup(); } finally {
        setStatus('disconnected');
        devices = [];
        emit({ type: 'devices', devices });
      }
    },
    async execute(request) {
      if (statusEvent.status !== 'ready' || !socket || socket.connected !== true) throw failure('OFFLINE', 'Home Assistant is not ready.');
      if (!request || typeof request !== 'object' || Object.keys(request).some(key => !['deviceId', 'revision', 'command'].includes(key))) throw failure('INVALID_COMMAND', 'Invalid command envelope.');
      const parsed = commandSchema.safeParse(request.command);
      if (!parsed.success) throw failure('INVALID_COMMAND', 'Invalid command shape.');
      const device = devices.find(item => item.id === request.deviceId);
      if (!device) throw failure('UNKNOWN_DEVICE', 'Unknown device.');
      if (device.revision !== request.revision) throw failure('STALE_REVISION', 'The device capabilities have changed.');
      if (!device.available) throw failure('UNAVAILABLE', 'The device is unavailable.');
      const command = parsed.data;
      const { domain, service, data } = resolveService(device, command);
      // 9.8.1 has no queue:false option. Its suspension queue exists only without
      // an open socket. No await occurs between the public connected check above
      // and this synchronous helper's sendMessagePromise call.
      // Exactly one submission. HA's result acknowledges acceptance, never an observation.
      const submissionGeneration = generation;
      const submissionEpoch = transportEpoch;
      const submissionSocket = socket;
      try {
        await client.callService(submissionSocket, domain, service, data, { entity_id: device.id });
      } catch (error) {
        // The official library represents connection loss with a numeric code in
        // a typed error message; HA service failures carry explicit string codes.
        const connectionLost = client.isConnectionLost?.(error) || (client.ERR_CONNECTION_LOST !== undefined && (error === client.ERR_CONNECTION_LOST || error?.code === client.ERR_CONNECTION_LOST));
        if (connectionLost || generation !== submissionGeneration || transportEpoch !== submissionEpoch || socket !== submissionSocket || submissionSocket.connected === false || statusEvent.status !== 'ready') throw failure('NETWORK_ERROR', 'The command outcome is unknown after connection loss.');
        if (typeof error?.code === 'string') throw failure('COMMAND_REJECTED', 'Home Assistant rejected the command.');
        throw failure('NETWORK_ERROR', 'The command outcome could not be confirmed.');
      }
      if (generation !== submissionGeneration || transportEpoch !== submissionEpoch || socket !== submissionSocket || submissionSocket.connected === false || statusEvent.status !== 'ready') throw failure('NETWORK_ERROR', 'The command outcome is unknown after connection loss.');
      return { accepted: true, deviceId: device.id, revision: device.revision, command };
    },
  };
};
