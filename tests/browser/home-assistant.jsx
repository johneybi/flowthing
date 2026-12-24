import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import HomeAssistantScreen from '../../src/product/screens/HomeAssistant/HomeAssistantScreen.jsx';
import '../../src/index.css';
import '../../src/design-system/foundations/primitives.css';

const originalDevices = () => [{
  id: 'cover.living_room', name: '거실 커튼', revision: 'curtain-v1', available: true,
  spec: { device: '거실 커튼', room: '거실', capabilities: [
    { id: 'position', label: '열림 위치', type: 'range', min: 0, max: 100, step: 1, unit: '%', presentation: { intent: 'numeric-value' } },
    { id: 'stop', label: '정지', type: 'action', action: 'stop' },
    { id: 'battery', label: '배터리', type: 'number', kind: 'sensor', unit: '%' },
    { id: 'motion', label: '동작 상태', type: 'text', kind: 'sensor' },
  ] }, values: { position: 35, battery: 82, motion: '정지 상태' },
}, {
  id: 'fan.bedroom', name: '침실 선풍기', revision: 'fan-v1', available: true,
  spec: { device: '침실 선풍기', room: '침실', capabilities: [
    { id: 'speed', label: '바람 세기', type: 'range', min: 0, max: 100, step: 5, unit: '%', presentation: { intent: 'magnitude' } },
  ] }, values: { speed: 45 },
}];

const fixture = {
  sessions: [], commands: [], pendingFactories: [], rejectedCommands: [], rejectNext: false, rejectLogin: false, holdNextCommand: false,
  holdSession: new URLSearchParams(window.location.search).has('pending'),
  devices: originalDevices(),
  emit(event) {
    const session = this.sessions.at(-1);
    session?.listeners.forEach((listener) => listener(structuredClone(event)));
  },
  publish() { this.emit({ type: 'devices', devices: this.devices }); },
  external(value = 72) { this.devices[0].values.position = value; this.publish(); },
  unknown() { delete this.devices[0].values.position; delete this.devices[0].values.battery; this.publish(); },
  offline() { this.devices[0].available = false; this.publish(); },
  drop() { this.emit({ type: 'status', status: 'disconnected' }); },
  ready() { this.devices[0].available = true; this.publish(); this.emit({ type: 'status', status: 'ready' }); },
  revise() {
    this.devices[0].revision = 'curtain-v2';
    this.devices[0].spec.capabilities[0].max = 80;
    this.publish();
  },
  remove() { this.devices = this.devices.slice(1); this.publish(); },
  empty() { this.devices = []; this.publish(); },
  release() { this.pendingFactories.splice(0).forEach((resolve) => resolve()); },
  rejectHeld() { this.rejectedCommands.splice(0).forEach((reject) => reject(new Error('simulated late rejection'))); },
};
window.haFixture = fixture;

async function createSession({ url }) {
  if (fixture.rejectLogin) throw new Error('fixture-only secret must never appear in the screen');
  const session = { url, listeners: new Set(), connectCalls: 0, disconnectCalls: 0, logoutCalls: 0 };
  fixture.sessions.push(session);
  if (fixture.holdSession) await new Promise((resolve) => fixture.pendingFactories.push(resolve));
  return {
    connection: {
      subscribe(listener) {
        session.listeners.add(listener);
        return () => session.listeners.delete(listener);
      },
      async connect() {
        session.connectCalls++;
        const emit = (event) => session.listeners.forEach((listener) => listener(structuredClone(event)));
        emit({ type: 'status', status: 'connecting' });
        emit({ type: 'status', status: 'syncing' });
        emit({ type: 'devices', devices: fixture.devices });
        emit({ type: 'status', status: 'ready' });
      },
      async disconnect() { session.disconnectCalls++; },
      async execute(request) {
        fixture.commands.push(structuredClone(request));
        if (fixture.holdNextCommand) {
          fixture.holdNextCommand = false;
          return new Promise((_resolve, reject) => fixture.rejectedCommands.push(reject));
        }
        if (fixture.rejectNext) {
          fixture.rejectNext = false;
          throw Object.assign(new Error('fixture-only rejection detail must never appear in the screen'), { code: 'COMMAND_REJECTED' });
        }
        // Receipt deliberately does not mutate observations. Tests must inject a
        // separate devices event to demonstrate state confirmation.
        return { accepted: true, id: `simulated-${fixture.commands.length}` };
      },
    },
    async logout() { session.logoutCalls++; },
  };
}

export default function Harness() {
  const [visible, setVisible] = useState(true);
  return <>
    <aside aria-label="시뮬레이션 도구" style={{ padding: '16px', background: '#fff3d6', fontFamily: 'sans-serif' }}>
      <strong>시뮬레이션 · 실제 Home Assistant나 하드웨어에 연결하지 않습니다.</strong>
      <p>아래 도구는 브라우저 검증을 위한 가상 상태 이벤트를 보냅니다.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={() => fixture.external()}>외부 값 수신</button>
        <button onClick={() => fixture.unknown()}>알 수 없는 값</button>
        <button onClick={() => fixture.offline()}>기기 오프라인</button>
        <button onClick={() => fixture.drop()}>연결 끊김</button>
        <button onClick={() => { fixture.rejectNext = true; }}>다음 요청 거절</button>
        <button onClick={() => setVisible((value) => !value)}>화면 표시 전환</button>
      </div>
    </aside>
    {visible && <HomeAssistantScreen createSession={createSession} />}
  </>;
}

createRoot(document.getElementById('root')).render(<StrictMode><Harness /></StrictMode>);
