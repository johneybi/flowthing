import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ProductScope from '../../../design-system/product/ProductScope.jsx';
import AssembledPreview from '../../assembly/AssembledPreview.jsx';
import { generateBlueprint } from '../../assembly/generateBlueprint.js';
import { createLiveRuntime } from '../../runtime/liveRuntime.js';
import styles from './HomeAssistantScreen.module.css';

const EMPTY_SNAPSHOT = { status: 'disconnected', devices: [], requests: {} };
const STATUS_LABELS = {
  disconnected: '연결 안 됨', connecting: '연결 중', syncing: '기기 불러오는 중',
  ready: '연결됨', error: '연결 오류',
};
const SECTION_LABELS = {
  summary: '전원', primaryControl: '기기 조절', secondaryControl: '모드', actions: '동작', status: '측정값',
};
const REQUEST_LABELS = {
  queued: '요청을 대기하고 있어요.',
  pending: '요청을 보내고 있어요.',
  accepted: '요청이 접수되었어요. 실제 동작 완료를 뜻하지는 않아요.',
  observed: '요청한 값이 기기 상태에 반영되었어요.',
  superseded: '새 요청으로 바뀌었어요.',
  unknown: '요청 결과를 확인하지 못했어요. 기기 상태를 확인해 주세요.',
  failed: '요청을 처리하지 못했어요. 연결과 기기 상태를 확인한 뒤 다시 시도해 주세요.',
};

// Only transport cleanup is automatic. Logging out can revoke an otherwise valid
// session, so it is reserved for the explicit logout button.
async function releaseSession(active) {
  try {
    if (active?.runtime) await active.runtime.dispose();
    else await active?.session?.connection?.disconnect();
  } catch { /* A failed transport cleanup must not expose authentication details. */ }
}

function DevicePreview({ device, status, dispatch }) {
  // Snapshot descriptors are detached objects. Compare the spec content so a
  // values-only event cannot rebuild the blueprint or interrupt an interaction.
  const specKey = JSON.stringify(device.spec);
  const compiled = useMemo(() => {
    const spec = JSON.parse(specKey);
    try { return { spec, blueprint: generateBlueprint(spec) }; }
    catch { return null; }
  }, [specKey]);
  if (!compiled) return <p role="alert" className={styles.error}>이 기기의 제어 화면을 만들 수 없어요.</p>;
  return <AssembledPreview
    blueprint={compiled.blueprint}
    trustedSpec={compiled.spec}
    live
    disabled={status !== 'ready' || !device.available}
    values={device.values}
    sectionLabels={SECTION_LABELS}
    onChange={(capabilityId, value) => dispatch({ deviceId: device.id, type: 'set', capabilityId, value })}
    onAction={(capabilityId) => dispatch({ deviceId: device.id, type: 'invoke', capabilityId })}
  />;
}

/** Standalone product screen. Authentication and transport are injected by the host. */
export default function HomeAssistantScreen({ createSession, simulation = false, simulationTools }) {
  const [url, setUrl] = useState('');
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [localFailure, setLocalFailure] = useState(null);
  const [canLogout, setCanLogout] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const active = useRef(null);
  const generation = useRef(0);
  const dispatchSequence = useRef(0);
  const invalidate = useCallback(() => ++generation.current, []);

  const beginConnection = useCallback(async (address) => {
    const attempt = invalidate();
    const previous = active.current;
    active.current = null;
    setOpening(true);
    setError('');
    setLocalFailure(null);
    setCanLogout(false);
    setHasSession(false);
    setSnapshot({ ...EMPTY_SNAPSHOT, status: 'connecting' });
    await releaseSession(previous);
    if (attempt !== generation.current) return;
    let created;
    try {
      created = { session: await createSession({ url: address }) };
      if (attempt !== generation.current) {
        await releaseSession(created);
        return;
      }
      created.runtime = createLiveRuntime({
        connection: created.session.connection,
        onChange: (next) => {
          if (attempt === generation.current) setSnapshot(next);
        },
      });
      active.current = created;
      setHasSession(true);
      setSnapshot(created.runtime.getSnapshot());
      setCanLogout(typeof created.session.logout === 'function');
      await created.runtime.start();
    } catch {
      await releaseSession(created);
      if (attempt === generation.current) {
        active.current = null;
        setHasSession(false);
        setCanLogout(false);
        setSnapshot({ ...EMPTY_SNAPSHOT, status: 'error' });
        setError('연결하지 못했어요. 주소와 로그인 상태를 확인한 뒤 다시 시도해 주세요.');
      }
    } finally {
      if (attempt === generation.current) setOpening(false);
    }
  }, [createSession, invalidate]);

  useEffect(() => {
    const lease = invalidate();
    // Normal visits never launch authentication. An OAuth callback can resume
    // with an empty URL; the injected session factory owns callback validation.
    if (!simulation && new URLSearchParams(window.location.search).get('auth_callback') === '1' && typeof createSession === 'function') {
      Promise.resolve().then(() => {
        if (generation.current === lease) void beginConnection('');
      });
    }
    return () => {
      invalidate();
      const previous = active.current;
      active.current = null;
      void releaseSession(previous);
    };
  }, [beginConnection, createSession, invalidate, simulation]);

  const disconnect = async (logout = false) => {
    const attempt = invalidate();
    const previous = active.current;
    active.current = null;
    setSnapshot(EMPTY_SNAPSHOT);
    setOpening(false);
    setCanLogout(false);
    setHasSession(false);
    setLocalFailure(null);
    setError('');
    await releaseSession(previous);
    if (logout && typeof previous?.session?.logout === 'function') {
      try { await previous.session.logout(); }
      catch {
        if (attempt === generation.current) setError('연결은 해제했지만 로그아웃을 확인하지 못했어요.');
      }
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (simulation) { void beginConnection(''); return; }
    const address = url.trim();
    try {
      const parsed = new URL(address);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error();
    } catch {
      setError('http:// 또는 https://로 시작하는 서버 주소를 입력해 주세요. 로그인 정보는 주소에 넣지 마세요.');
      return;
    }
    void beginConnection(address);
  };

  const dispatch = async (command) => {
    const current = active.current;
    if (!current) return;
    const sequence = ++dispatchSequence.current;
    setLocalFailure(null);
    try {
      const result = await current.runtime.dispatch(command);
      if (active.current === current && sequence === dispatchSequence.current && result.status === 'failed') {
        setLocalFailure({ deviceId: command.deviceId, request: result });
      }
    } catch {
      if (active.current === current && sequence === dispatchSequence.current) setLocalFailure({ deviceId: command.deviceId, request: { status: 'failed' } });
    }
  };

  const devices = snapshot.devices;
  const device = devices.find((item) => item.id === selectedId) ?? devices[0];
  const request = device && (localFailure?.deviceId === device.id ? localFailure.request : snapshot.requests[device.id]);
  const busy = opening || ['connecting', 'syncing'].includes(snapshot.status);
  const connected = snapshot.status === 'ready';

  return <ProductScope>
    <main className={styles.page}>
      <div className={styles.content}>
        <header className={styles.header}>
          <a className={styles.brand} href={import.meta.env.BASE_URL}>Flowthing 홈</a>
          <h1>{simulation ? '가상 기기로 체험하기' : '우리 집 기기 연결하기'}</h1>
          <p className={styles.description}>{simulation ? '시뮬레이션 · 합성 기기 데이터로 조립 UI와 상태 변화를 체험합니다. 실제 서버나 기기에 연결하지 않습니다.' : 'Home Assistant에 연결하면 지원하는 기기의 상태를 보고 Flowthing에서 조작할 수 있어요.'}</p>
        </header>
        <section className={styles.panel} aria-labelledby="ha-connection-title">
          <h2 id="ha-connection-title">{simulation ? '모의 연결' : 'Home Assistant 연결'}</h2>
          <form className={styles.form} onSubmit={submit}>
            {!simulation && <label htmlFor="ha-address">서버 주소</label>}
            <div className={styles.formRow}>
              {!simulation && <input id="ha-address" className={styles.input} value={url} onChange={(event) => setUrl(event.target.value)}
                placeholder="http://homeassistant.local:8123" type="url" autoComplete="off" spellCheck={false}
                aria-describedby="ha-address-hint" disabled={busy} />}
              <button className={styles.button} type="submit" disabled={busy || typeof createSession !== 'function'}>
                {busy ? '연결 중…' : connected ? '다시 연결' : simulation ? '데모 시작' : '로그인하고 연결'}
              </button>
            </div>
            <p className={styles.hint} id="ha-address-hint">{simulation ? '데모 시작을 누른 뒤 커튼과 조명을 선택해 조작해 보세요.' : '서버 주소를 입력하면 Home Assistant 로그인으로 이어져요.'}</p>
          </form>
          <div className={styles.connectionState}>
            <p className={styles.status} role="status" aria-label="연결 상태" data-status={snapshot.status}>
              <span className={styles.dot} aria-hidden="true" />{STATUS_LABELS[snapshot.status] ?? '연결 상태 확인 중'}
            </p>
            {(busy || hasSession) && <button className={`${styles.button} ${styles.secondary}`} type="button" onClick={() => void disconnect()}>연결 해제</button>}
            {canLogout && <button className={`${styles.button} ${styles.secondary}`} type="button" onClick={() => void disconnect(true)}>로그아웃</button>}
          </div>
          {typeof createSession !== 'function' && <p className={styles.hint}>연결 기능을 준비하고 있어요.</p>}
          {error && <p className={styles.error} role="alert">{error}</p>}
          {!error && snapshot.status === 'error' && <p className={styles.error} role="alert">연결에 문제가 있어요. 다시 연결해 주세요.</p>}
        </section>

        {simulation && <section className={`${styles.panel} ${styles.simulation}`} aria-label="시뮬레이션 도구">
          <h2>상태 변화 실험</h2>
          <p className={styles.hint}>커튼의 외부 값, 미확인 상태, 오프라인과 연결 복구를 재현합니다. 요청 결과는 기기 제어 아래에 표시됩니다.</p>
          <div className={styles.simulationTools}>{simulationTools}</div>
        </section>}
        <div className={styles.workspace}>
          <section className={styles.panel} aria-labelledby="ha-devices-title">
            <h2 id="ha-devices-title">우리 집 기기</h2>
            {devices.length > 0 ? <>
              <div className={styles.selector}>
                <label htmlFor="ha-device">지원하는 기기 {devices.length}개</label>
                <select id="ha-device" className={styles.select} value={device.id} onChange={(event) => { setSelectedId(event.target.value); setLocalFailure(null); }}>
                  {devices.map((item) => <option key={item.id} value={item.id}>{item.name}{item.available ? '' : ' · 오프라인'}</option>)}
                </select>
              </div>
              <p className={styles.deviceStatus}>{!connected ? '연결이 복구되면 기기를 조작할 수 있어요.' : device.available ? '기기 상태를 받고 있어요.' : '기기가 오프라인이에요. 연결이 복구되면 조작할 수 있어요.'}</p>
            </> : <p className={styles.hint}>{connected ? '지원하는 기기가 없어요. Home Assistant의 기기와 지원 기능을 확인해 주세요.' : '연결하면 지원하는 기기가 여기에 표시돼요.'}</p>}
          </section>
          <section className={`${styles.panel} ${styles.preview}`} aria-labelledby="ha-control-title">
            <h2 id="ha-control-title">기기 제어</h2>
            <p className={styles.hint}>상태는 기기에서 전달된 값으로 표시해요.</p>
            <div className={styles.previewBody}>
              {device ? <DevicePreview key={JSON.stringify([device.id, device.revision])} device={device} status={snapshot.status} dispatch={dispatch} />
                : <p className={styles.empty}>연결 후 기기를 선택해 주세요.</p>}
            </div>
            <div className={styles.request}>
              <h3>요청 상태</h3>
              <p role="status" aria-label="요청 상태">{REQUEST_LABELS[request?.status] ?? '아직 보낸 요청이 없어요.'}</p>
            </div>
          </section>
        </div>
      </div>
    </main>
  </ProductScope>;
}
