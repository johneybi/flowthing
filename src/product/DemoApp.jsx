import { useMemo } from 'react';
import HomeAssistantScreen from './screens/HomeAssistant/HomeAssistantScreen.jsx';
import { createDemoController } from './connections/demo/session.js';

export default function DemoApp() {
  const simulator = useMemo(() => createDemoController(), []);
  return <HomeAssistantScreen createSession={simulator.createSession} simulation simulationTools={<>
    <button type="button" onClick={simulator.observe}>외부 값 수신</button>
    <button type="button" onClick={simulator.unknown}>알 수 없는 값</button>
    <button type="button" onClick={simulator.offline}>기기 오프라인</button>
    <button type="button" onClick={simulator.drop}>연결 끊김</button>
    <button type="button" onClick={simulator.restore}>모의 연결 복구</button>
    <button type="button" onClick={simulator.rejectNext}>다음 요청 거절</button>
  </>} />;
}
