import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, motion as Motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from 'framer-motion';
import { ArrowDown, ArrowRight, Check, Code2, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { RegistryNode } from '../../product/assembly/AssembledPreview.jsx';
import ProductPreview from './ProductPreview.jsx';
import { heroFrame } from './assemblyHeroModel.js';
import './AssemblyHero.css';

const spring = { type: 'spring', stiffness: 270, damping: 30 };

export default function AssemblyHero({ locale, onNavigate, onLocaleChange }) {
  const ko = locale === 'ko';
  const tr = (a, b) => ko ? a : b;
  const reduced = useReducedMotion();
  const progress = useMotionValue(0);
  const [position, setPosition] = useState(0);
  const [intent, setIntent] = useState(false);
  const [inspected, setInspected] = useState(false);
  const [values, setValues] = useState({ power: true, brightness: 60 });
  const run = useRef(null);
  const stageRef = useRef(null);
  const inspectTrigger = useRef(null);
  const frame = heroFrame(position);
  const railScale = useTransform(progress, [0, 1], [0, 1]);
  const signalX = useTransform(progress, [.15, .72], ['0%', '100%']);
  const signalOpacity = useTransform(progress, [0, .15, .3, .63, .78, 1], [0, 0, 1, 1, 0, 0]);
  const auraOpacity = useTransform(progress, [0, .5, .78, 1], [0, .1, .55, .22]);

  useMotionValueEvent(progress, 'change', setPosition);
  useEffect(() => () => run.current?.stop(), []);
  useEffect(() => {
    if (!inspected) return;
    const onKey = event => {
      if (event.key === 'Escape') { setInspected(false); inspectTrigger.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspected]);

  function play(next, replay = false) {
    run.current?.stop();
    setIntent(next);
    if (replay) progress.set(0);
    run.current = animate(progress, next ? 1 : 0, {
      duration: reduced ? 0 : replay ? 2 : 1.45,
      ease: 'linear',
      onComplete: () => {
        if (window.matchMedia('(max-width: 700px)').matches) {
          stageRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
        }
      },
    });
  }
  function scrub(event) {
    run.current?.stop();
    const next = Number(event.target.value) / 100;
    progress.set(next);
    setIntent(next >= .12);
  }
  const phaseCopy = {
    ready: tr('스펙에 기능을 하나 더해 보세요.', 'Add a capability to the spec.'),
    spec: tr('brightness가 스펙에 추가됩니다.', 'brightness joins the specification.'),
    mapping: tr('range를 등록된 LinearSlider에 연결합니다.', 'range maps to the registered LinearSlider.'),
    rendered: tr('같은 규칙으로, 새로운 제어가 조립됩니다.', 'A new control, assembled by the same rules.'),
  };

  return <div className="assembly-home">
    <header className="ah-header">
      <a className="ah-brand" href="#" aria-label="Flowthing home"><span className="logo-circle"/>Flowthing<span className="ah-brand-note">Design system</span></a>
      <nav aria-label={tr('사이트 메뉴', 'Site navigation')}>
        <button onClick={() => onNavigate('atomic')}>{tr('컴포넌트', 'Components')}</button>
        <button onClick={() => onNavigate('lab')}>Assembly Lab <ArrowRight size={13}/></button>
        <a href="https://github.com/johneybi/flowthing">GitHub <ArrowRight size={13}/></a>
        <button className="ah-language" aria-label={ko ? 'Switch to English' : '한국어로 전환'} onClick={() => onLocaleChange(ko ? 'en' : 'ko')}>{ko ? 'EN' : 'KR'}</button>
      </nav>
    </header>

    <main id="hero-main" className="ah-main">
      <section className="ah-experience" aria-labelledby="ah-title">
        <div className="ah-intro">
          <div>
            <p className="ah-eyebrow"><span/> A DESIGN SYSTEM THAT ASSEMBLES</p>
            <h1 id="ah-title">{tr('스펙에서 시작해,', 'Start with a spec.')}<br/><span>{tr('인터페이스가 되다.', 'End with an interface.')}</span></h1>
          </div>
          <p className="ah-description">{tr('무엇을 할 수 있는지 선언하세요.', 'Declare what a device can do.')}<br/>{tr('Flowthing이 컴포넌트를 선택하고,', 'Flowthing selects the components')}<br/>{tr('규칙에 맞는 제어 화면으로 조립합니다.', 'and assembles them into a consistent UI.')}</p>
        </div>

        <div ref={stageRef} className="ah-stage" data-phase={frame.phase}>
          <div className="ah-source">
            <div className="ah-caption"><span>01 / SPEC</span><span className="ah-filename">light.json <Code2 size={13}/></span></div>
            <div className="ah-code" aria-label={tr('기기 스펙 코드', 'Device specification code')}>
              <span className="ah-mobile-excerpt">// capabilities · brightness</span>
              <div className="ah-code-line"><span className="ah-punc">{'{'}</span></div>
              <div className="ah-code-line ah-indent"><span className="ah-key">"device"</span>: <span className="ah-string">"Light"</span>,</div>
              <div className="ah-code-line ah-indent"><span className="ah-key">"capabilities"</span>: <span className="ah-punc">[</span></div>
              <div className="ah-code-capability ah-code-power"><span className="ah-punc">{'{ '}</span><span className="ah-key">"id"</span>: <span className="ah-string">"power"</span>, <span className="ah-power-type"><span className="ah-key">"type"</span>: <span className="ah-string">"boolean"</span><span className="ah-punc">{' }'}{frame.sourceAdded ? ',' : ''}</span></span></div>
              <AnimatePresence initial={false}>
                {frame.sourceAdded && <Motion.div className="ah-code-new" key="brightness-spec" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={reduced ? { duration: 0 } : { duration: .3, ease: [.22, 1, .36, 1] }}>
                  <div className="ah-code-capability"><span className="ah-punc">{'{ '}</span><span className="ah-key">"id"</span>: <span className="ah-string">"brightness"</span>,<br/><span className="ah-align-code"><span className="ah-key">"type"</span>: <span className="ah-string">"range"</span>,</span><br/><span className="ah-align-code"><span className="ah-key">"min"</span>: <span className="ah-number">0</span>, <span className="ah-key">"max"</span>: <span className="ah-number">100</span><span className="ah-punc">{' }'}</span></span></div>
                </Motion.div>}
              </AnimatePresence>
              <div className="ah-code-line ah-indent"><span className="ah-punc">]</span></div>
              <div className="ah-code-line"><span className="ah-punc">{'}'}</span></div>
            </div>
            <div className="ah-source-actions">
              <button className="ah-add" onClick={() => play(!intent)} aria-pressed={intent} aria-label={tr(intent ? 'brightness 스펙 제거' : 'brightness 스펙 추가', intent ? 'Remove brightness spec' : 'Add brightness spec')}>
                <span className="ah-add-icon">{intent ? <Minus size={18}/> : <Plus size={18}/>}</span><span>brightness <span className="ah-add-verb">{tr(intent ? '제거' : '추가', intent ? 'remove' : 'add')}</span></span>
              </button>
              <span className="ah-source-hint">{tr('코드 한 조각이 만드는 변화', 'A small change. A new control.')}</span>
            </div>
            <p className="ah-excerpt">{tr('핵심 스펙 발췌 · 미리보기 초기값 60%', 'Core spec excerpt · preview starts at 60%')}</p>
          </div>

          <div className="ah-transfer" aria-hidden="true">
            <div className="ah-transfer-track"><Motion.div className="ah-signal" style={{ left: signalX, opacity: reduced ? 0 : signalOpacity }}/></div>
              <Motion.div key={frame.phase} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : .2 }} className="ah-transfer-label">
                {frame.phase === 'mapping' ? <><span>range</span><ArrowDown size={14}/><strong>LinearSlider</strong></> : frame.assembled ? <><Check size={16}/><span>{tr('조립됨', 'Assembled')}</span></> : <span>spec → UI</span>}
              </Motion.div>
          </div>

          <div className="ah-output">
            <div className="ah-caption"><span>02 / INTERFACE</span><button ref={inspectTrigger} className="ah-inspect" aria-expanded={inspected} aria-controls="ah-inspector" onClick={() => setInspected(!inspected)}>{tr('구조 살펴보기', 'Inspect')} <Plus size={12}/></button></div>
            <Motion.div className="ah-output-aura" style={{ opacity: auraOpacity }} aria-hidden="true"/>
            <div className="ah-product-position">
              <ProductPreview>
                <Motion.div className="ah-device" layout transition={reduced ? { duration: 0 } : spring}>
                  <Motion.div layout="position" className="ah-device-title"><div><span>Living Room</span><strong>Light</strong></div><span className="ah-device-mark" aria-hidden="true">L / 01</span></Motion.div>
                  <AnimatePresence initial={false}>
                    {frame.nodes.map(node => <Motion.div key={node.id} className={`ah-node ${node.sourceCapability === 'brightness' ? 'ah-node-brightness' : ''}`} data-component={node.component} layout initial={{ height: 0, opacity: 0, y: 14, filter: 'blur(5px)' }} animate={{ height: 'auto', opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ height: 0, opacity: 0, y: 8, filter: 'blur(4px)' }} transition={reduced ? { duration: 0 } : spring}>
                      <div className="ah-node-inner"><RegistryNode compact node={node} deviceName="Light" values={values} onChange={(key, value) => setValues(previous => ({ ...previous, [key]: value }))}/></div>
                    </Motion.div>)}
                  </AnimatePresence>
                  <Motion.div layout="position" className="ah-device-bottom"><span>FLOWTHING</span><span>{String(frame.nodes.length).padStart(2, '0')} controls</span></Motion.div>
                </Motion.div>
              </ProductPreview>
            </div>
            <p className="ah-output-note">{tr('실제 컴포넌트로 렌더링된 로컬 UI', 'Local UI, rendered with real components')}</p>
          </div>
        </div>

        <div className="ah-timeline">
          <button className="ah-replay" aria-label={tr('조립 과정 다시 재생', 'Replay assembly')} onClick={() => play(true, true)}><RotateCcw size={16}/><span>{tr('다시 보기', 'Replay')}</span></button>
          <div className="ah-scrubber">
            <div className="ah-scrubber-visual" aria-hidden="true"><Motion.div style={{ scaleX: railScale }}/></div>
            <input type="range" min="0" max="100" step="1" value={Math.round(position * 100)} onChange={scrub} aria-label={tr('조립 타임라인', 'Assembly timeline')} aria-valuetext={phaseCopy[frame.phase]}/>
            <div className="ah-timeline-labels" aria-hidden="true"><span>{tr('스펙', 'Spec')}</span><span>{tr('매핑', 'Map')}</span><span>{tr('UI', 'UI')}</span></div>
          </div>
          <div className="ah-live-caption" role="status" aria-live="polite" aria-atomic="true">{phaseCopy[frame.phase]}</div>
          <span className="ah-drag-hint">{tr('드래그해서 탐색', 'Drag to explore')}</span>
        </div>

        <AnimatePresence>
          {inspected && <Motion.section id="ah-inspector" className="ah-inspector" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduced ? 0 : .25 }} aria-label={tr('조립 구조', 'Assembly structure')}>
            <div className="ah-inspector-content"><div><p className="ah-eyebrow">UNDER THE SURFACE</p><h2>{tr('새로 그리지 않고, 규칙으로 조립합니다.', 'Assembled by rules. Not drawn from scratch.')}</h2><p>{tr('현재 출력의 실제 Blueprint입니다.', 'The actual blueprint of the current output.')}</p></div><dl>{frame.nodes.map(node => <div key={node.id}><dt>{node.sourceCapability}</dt><dd>{node.component}<small>{node.slot}</small></dd></div>)}</dl><p className="ah-validated"><Check size={14}/>{frame.validation.ok ? tr('등록 컴포넌트 · 배치 · 필수 속성 검증 통과', 'Registry, slots and required props validated') : tr('검증 실패', 'Validation failed')}</p><button className="ah-close" aria-label={tr('구조 닫기', 'Close inspector')} onClick={() => { setInspected(false); inspectTrigger.current?.focus(); }}><X size={18}/></button></div>
          </Motion.section>}
        </AnimatePresence>
      </section>

      <footer className="ah-footer"><div><span className="ah-footer-index">01 — THE SYSTEM</span><p>{tr('화면을 만드는 대신,', 'Not another screen.')}<br/><span>{tr('화면이 만들어지는 방식을 설계했습니다.', 'A way to make every screen.')}</span></p></div><button onClick={() => onNavigate('guardrails')}>{tr('설계 규칙 읽기', 'Read the design rules')}<ArrowRight size={20}/></button><small>{tr('규칙 기반 인터랙티브 데모', 'Rule-based interactive demo')}<br/>{tr('AI · 실제 기기 연결 없음', 'No AI or physical device connection')}</small></footer>
    </main>
  </div>;
}
