import { useEffect, useState } from 'react';
import { compileDeviceSpec } from './compileDeviceSpec.js';
import DeviceView from './DeviceView.jsx';
import styles from './SpecPreview.module.css';

function Preview({ compiled }) {
  const [version, setVersion] = useState(0);
  const [events, setEvents] = useState([]);
  const onEvent = event => setEvents(old => [event, ...old.filter(item => item.id !== event.id)].slice(0, 12));
  const { spec, blueprint, mapping } = compiled;
  const notices = mapping.notices.filter(notice => !notice.endsWith(' · 실행 연결 없음'));
  return <>
    <header className={styles.bar}>
      <span>로컬 시뮬레이션</span>
      <button onClick={() => { setEvents([]); setVersion(n => n + 1); }}>초기화</button>
    </header>
    <DeviceView key={version} spec={spec} blueprint={blueprint} onEvent={onEvent} />
    {notices.length > 0 && <ul className={styles.notices}>
      {notices.map((notice, i) => <li key={i}>{notice}</li>)}
    </ul>}
    <details>
      <summary>명세 매핑과 조작 기록</summary>
      <pre>{JSON.stringify({ events, mapping, blueprint }, null, 2)}</pre>
    </details>
  </>;
}

export default function SpecPreview() {
  const [compiled, setCompiled] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const params = new URLSearchParams(window.location.search);
      if (params.get('preview') !== 'local') return JSON.parse(params.get('spec'));
      const response = await fetch(`${import.meta.env.BASE_URL}__flowthing-preview-spec.json`, { signal: controller.signal });
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
        throw Error('로컬 명세를 찾을 수 없습니다. render:spec 실행 주소를 확인하세요.');
      }
      return response.json();
    }
    load().then(input => {
      if (!controller.signal.aborted) setCompiled(compileDeviceSpec(input));
    }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, []);
  const groups = compiled?.groups ?? [];
  const width = groups.length >= 3 ? 1050 : groups.length > 1 || groups[0]?.layout === 'compare' ? 820 : 490;
  return <main className={styles.preview} style={{'--panel-width': width + 'px'}}>
    {error ? <p role="alert">{error}</p> : compiled ? <Preview compiled={compiled} /> : <p role="status">명세를 읽고 있습니다…</p>}
  </main>;
}
