import { createHomeAssistantConnection } from '../home-assistant/connection.js';

const initialStates = () => ({
  'cover.demo_curtain': {
    entity_id: 'cover.demo_curtain', state: 'open',
    attributes: { friendly_name: '가상 거실 커튼', supported_features: 15, current_position: 35 },
  },
  'light.demo_light': {
    entity_id: 'light.demo_light', state: 'on',
    attributes: { friendly_name: '가상 거실 조명', supported_color_modes: ['brightness'], brightness: 153 },
  },
});

/** In-memory HA-shaped events exercise the same mapping and connection adapter. */
export function createDemoController({ observationDelay = 600 } = {}) {
  let current = null;
  const publish = () => {
    if (current?.socket.connected) current.subscribers.forEach(listener => listener(structuredClone(current.states)));
  };
  const emitSocket = event => current?.handlers.get(event)?.forEach(listener => listener());

  return {
    createSession() {
      const state = { states: initialStates(), subscribers: new Set(), handlers: new Map(), timers: new Map(), rejectNext: false };
      const socket = {
        connected: true,
        addEventListener(event, listener) {
          if (!state.handlers.has(event)) state.handlers.set(event, new Set());
          state.handlers.get(event).add(listener);
        },
        removeEventListener(event, listener) { state.handlers.get(event)?.delete(listener); },
        close() {
          this.connected = false;
          state.timers.forEach(timer => clearTimeout(timer));
          state.timers.clear();
          state.subscribers.clear();
          state.handlers.clear();
          if (current === state) current = null;
        },
      };
      state.socket = socket;
      current = state;
      const client = {
        async createConnection() { return socket; },
        subscribeEntities(_socket, listener) {
          state.subscribers.add(listener);
          listener(structuredClone(state.states));
          return () => state.subscribers.delete(listener);
        },
        async callService(_socket, domain, service, data, target) {
          if (state.rejectNext) {
            state.rejectNext = false;
            throw Object.assign(new Error('Simulated rejection'), { code: 'DEMO_REJECTED' });
          }
          const id = target.entity_id;
          clearTimeout(state.timers.get(id));
          // Acceptance and a later observation are separate events.
          const timer = setTimeout(() => {
            state.timers.delete(id);
            if (current !== state || !socket.connected) return;
            const entity = state.states[id];
            if (domain === 'cover') {
              if (service === 'set_cover_position') entity.attributes.current_position = data.position;
              if (service === 'open_cover') entity.attributes.current_position = 100;
              if (service === 'close_cover') entity.attributes.current_position = 0;
              entity.state = entity.attributes.current_position === 0 ? 'closed' : 'open';
            } else {
              entity.state = service === 'turn_off' ? 'off' : 'on';
              if (data.brightness !== undefined) entity.attributes.brightness = data.brightness;
            }
            publish();
          }, observationDelay);
          state.timers.set(id, timer);
        },
      };
      const connection = createHomeAssistantConnection({ auth: {}, client });
      return { connection, logout: () => connection.disconnect() };
    },
    observe() {
      if (!current) return;
      current.states['cover.demo_curtain'].state = 'open';
      current.states['cover.demo_curtain'].attributes.current_position = 72;
      publish();
    },
    unknown() {
      if (!current) return;
      delete current.states['cover.demo_curtain'].attributes.current_position;
      publish();
    },
    offline() {
      if (!current) return;
      current.states['cover.demo_curtain'].state = 'unavailable';
      publish();
    },
    drop() {
      if (!current) return;
      current.socket.connected = false;
      current.timers.forEach(timer => clearTimeout(timer));
      current.timers.clear();
      emitSocket('disconnected');
    },
    restore() {
      if (!current) return;
      current.socket.connected = true;
      current.states['cover.demo_curtain'].state = 'open';
      current.states['cover.demo_curtain'].attributes.current_position = 35;
      emitSocket('ready');
      publish();
    },
    rejectNext() { if (current) current.rejectNext = true; },
  };
}
