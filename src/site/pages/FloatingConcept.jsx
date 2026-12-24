import { useState } from 'react';
import { motion as Motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { ArrowUpRight, ArrowRight, Pause, Play, Menu, X } from 'lucide-react';
import { SystemShut, SunLight } from 'iconoir-react';
import ProductPreview from '../components/ProductPreview.jsx';
import TemperatureControl from '../../design-system/product/components/molecules/Circular/TemperatureControl/TemperatureControl.jsx';
import AdaptiveLightSlider from '../../design-system/product/components/molecules/Linear/AdaptiveLightSlider/AdaptiveLightSliderNew.jsx';
import HorizontalSlider from '../../design-system/product/components/molecules/Linear/HorizontalSlider/HorizontalSlider.jsx';
import Button from '../../design-system/product/components/atoms/Button/Button.jsx';
import Chip from '../../design-system/product/components/atoms/Chip/Chip.jsx';
import LightPreview from '../../product/examples/LightPreview.jsx';
import './FloatingConcept.css';

// The host owns depth and motion; every control inside remains product-owned.
function FloatingObject({ name, depth = 1, pointerX, pointerY, decorative = false, children }) {
  const x = useTransform(pointerX, value => value * depth);
  const y = useTransform(pointerY, value => value * depth);
  return <Motion.div className={`fc-object fc-${name}`} style={{ x, y }}>
    <div className="fc-drift">
      <div className="fc-object-content" inert={decorative || undefined} aria-hidden={decorative || undefined}>
        <ProductPreview>{children}</ProductPreview>
      </div>
    </div>
  </Motion.div>;
}

export default function FloatingConcept({ locale, onNavigate, onLocaleChange }) {
  const ko = locale === 'ko';
  const tr = (a, b) => ko ? a : b;
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [power, setPower] = useState(true);
  const [temperature, setTemperature] = useState(24);
  const [openness, setOpenness] = useState(65);
  const [showcase, setShowcase] = useState('light');
  const [menuOpen, setMenuOpen] = useState(false);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const x = useSpring(pointerX, { stiffness: 45, damping: 24 });
  const y = useSpring(pointerY, { stiffness: 45, damping: 24 });
  const objectProps = { pointerX: x, pointerY: y };

  function resetPointer() { pointerX.set(0); pointerY.set(0); }
  function followPointer(event) {
    if (reduced || paused || event.pointerType !== 'mouse' || event.buttons || event.target.closest('button, [role="slider"]')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    pointerX.set(((event.clientX - rect.left) / rect.width - .5) * 16);
    pointerY.set(((event.clientY - rect.top) / rect.height - .5) * 12);
  }

  return <div className="floating-concept" data-paused={paused || reduced ? 'true' : 'false'}>
    <header className={`fc-header ${menuOpen ? 'is-open' : ''}`}>
      <button className="fc-brand" onClick={() => onNavigate('home')} aria-label="Flowthing home"><span className="fc-logo"/>Flowthing</button>
      <button className="fc-menu-toggle" aria-expanded={menuOpen} aria-label={tr('메뉴 열기', 'Open menu')} onClick={() => setMenuOpen(value => !value)}>{menuOpen ? <X/> : <Menu/>}</button>
      <nav aria-label={tr('사이트 메뉴', 'Site navigation')} onClick={() => setMenuOpen(false)}>
        <button onClick={() => onNavigate('system')}>System</button>
        <button onClick={() => onNavigate('story')}>Story</button>
        <button onClick={() => onNavigate('lab')}>Assembly Lab <ArrowUpRight size={15}/></button>
        <button className="fc-language" onClick={() => onLocaleChange(ko ? 'en' : 'ko')} aria-label={ko ? 'Switch to English' : '한국어로 전환'}>{ko ? 'EN' : 'KR'}</button>
      </nav>
    </header>

    <main className="fc-universe" onPointerMove={followPointer} onPointerLeave={resetPointer}>
      <div className="fc-atmosphere" aria-hidden="true"/>
      <div className="fc-copy">
        <p className="fc-eyebrow"><span/> FLOWTHING DESIGN SYSTEM</p>
        <h1>{tr('작은 스펙에서,', 'A little spec.')}<br/><span>{tr('살아있는 UI로.', 'A living interface.')}</span></h1>
        <p className="fc-description">{tr('기기의 기능을 정의하면,', 'Define what a device can do.')}<br/>{tr('Flowthing의 디자인 언어로 화면이 완성됩니다.', 'Let Flowthing give it an interface.')}</p>
        <button className="fc-cta" onClick={() => onNavigate('lab')}><span>{tr('직접 조립해 보기', 'Try the assembly lab')}</span><span className="fc-cta-arrow"><ArrowUpRight size={19}/></span></button>
      </div>

      <div className="fc-objects" role="group" aria-label={tr('공간에 떠 있는 Flowthing 컴포넌트', 'Floating Flowthing components')}>
        <FloatingObject name="light" depth={1.35} {...objectProps} decorative>
          <div className="fc-light-mount"><AdaptiveLightSlider/></div>
        </FloatingObject>

        <FloatingObject name="temperature" depth={1} {...objectProps}>
          <div className="fc-temperature-mount"><TemperatureControl targetTemp={temperature} currentTemp={21} onChange={setTemperature} gradientId="floating-temperature"/></div>
        </FloatingObject>

        <FloatingObject name="power" depth={1.8} {...objectProps}>
          <div className="fc-power-mount"><Button active={power} aria-label={tr('전원', 'Power')} icon={<SystemShut width={24} height={24}/>} onClick={() => setPower(value => !value)}/></div>
        </FloatingObject>

        <FloatingObject name="curtain" depth={1.2} {...objectProps}>
          <div className="fc-curtain-mount"><HorizontalSlider min={0} max={100} height="80px" value={openness} onChange={setOpenness} aria-label={tr('커튼 열림', 'Curtain openness')} leftIcon={<SunLight width={24} height={24}/>} rightIcon={null} iconFade={false} showValue={false}/></div>
        </FloatingObject>

        <FloatingObject name="modes" depth={.4} {...objectProps} decorative>
          <div className="fc-modes-mount"><Chip label="Auto" active variant="ghost"/><Chip label="Cool" variant="ghost"/><Chip label="Dry" variant="ghost"/></div>
        </FloatingObject>

        <FloatingObject name="card" depth={.3} {...objectProps} decorative>
          <LightPreview name="Lighting" powerLabel="Lighting power" brightnessLabel="Brightness" onLabel="On" offLabel="Off"/>
        </FloatingObject>

        <FloatingObject name="back-dial" depth={.2} {...objectProps} decorative>
          <TemperatureControl targetTemp={22} currentTemp={20} gradientId="floating-back-temperature"/>
        </FloatingObject>
      </div>

      <div className="fc-scene-footer">
        <span className="fc-scene-caption">Defined by code. <span>Felt through design.</span></span>
        <button className="fc-motion-toggle" disabled={reduced} aria-pressed={paused || Boolean(reduced)} aria-label={tr(paused ? '떠다니는 움직임 재생' : '떠다니는 움직임 일시정지', paused ? 'Resume floating motion' : 'Pause floating motion')} onClick={() => { setPaused(value => !value); resetPointer(); }}>
          {paused || reduced ? <Play size={12}/> : <Pause size={12}/>}<span>{reduced ? tr('움직임 줄임', 'Reduced motion') : tr(paused ? '움직임 재생' : '움직임 멈춤', paused ? 'Play motion' : 'Pause motion')}</span>
        </button>
      </div>
    </main>

    <div className="fc-hero-footer"><span>{tr('다른 기기. 같은 디자인 언어.', 'Different devices. One design language.')}</span><button onClick={() => onNavigate('system')}>{tr('시스템 둘러보기', 'Explore the system')}<ArrowRight size={17}/></button><span className="fc-prototype-label">Assembly system / 2026</span></div>

    <section className="fc-transform" aria-labelledby="transform-title">
      <div className="fc-section-intro">
        <p>SPEC → INTERFACE</p>
        <h2 id="transform-title">{tr('몇 줄의 기기 스펙이,\n하나의 완성된 경험으로.', 'A few lines of device spec,\nassembled into a complete experience.')}</h2>
      </div>
      <div className="fc-transform-stage">
        <div className="fc-spec-fragment" aria-label={tr('기기 스펙 예시', 'Device spec example')}>
          <span>device</span><strong>“Curtain”</strong><i/>
          <span>capability</span><strong>“openLevel”</strong><i/>
          <span>range</span><strong>0 — 100%</strong>
        </div>
        <div className="fc-assembly-line" aria-hidden="true"><span/><span/><span/></div>
        <ProductPreview>
          <div className="fc-assembled-card">
            <div><small>Living room</small><strong>Smart curtain</strong></div>
            <b>{Math.round(openness)}%</b>
            <HorizontalSlider min={0} max={100} value={openness} onChange={setOpenness} aria-label={tr('커튼 열림', 'Curtain openness')} leftIcon={<SunLight width={24} height={24}/>} rightIcon={null} iconFade={false} showValue={false}/>
          </div>
        </ProductPreview>
      </div>
      <p className="fc-transform-note">{tr('분류 · 매핑 · 검증을 통과한 컴포넌트만 화면이 됩니다.', 'Only classified, mapped, and validated components reach the screen.')}</p>
    </section>

    <section className="fc-showcase" aria-labelledby="showcase-title">
      <div className="fc-showcase-head">
        <div><p>ONE LANGUAGE, MANY DEVICES</p><h2 id="showcase-title">{tr('기기는 달라도,\n조작의 감각은 이어집니다.', 'Different devices.\nOne continuous language.')}</h2></div>
        <div className="fc-showcase-tabs" role="tablist" aria-label={tr('기기 화면 선택', 'Choose a device screen')}>
          {[['light', tr('조명', 'Lighting')], ['curtain', tr('커튼', 'Curtain')], ['climate', tr('에어컨', 'Climate')]].map(([id, label]) => <button key={id} role="tab" aria-selected={showcase === id} onClick={() => setShowcase(id)}>{label}</button>)}
        </div>
      </div>
      <div className={`fc-device-stage is-${showcase}`}>
        <div className="fc-stage-glow" aria-hidden="true"/>
        <ProductPreview>
          <div className="fc-device-screen">
            <div className="fc-screen-kicker">Living room</div>
            <div className="fc-screen-title">{showcase === 'light' ? 'Main light' : showcase === 'curtain' ? 'Smart curtain' : 'Air conditioner'}</div>
            {showcase === 'light' && <div className="fc-screen-control fc-screen-light"><AdaptiveLightSlider/><div><b>72%</b><span>Brightness</span></div></div>}
            {showcase === 'curtain' && <div className="fc-screen-control fc-screen-curtain"><b>{Math.round(openness)}%</b><span>Openness</span><HorizontalSlider min={0} max={100} value={openness} onChange={setOpenness} aria-label="Curtain openness" leftIcon={<SunLight width={24} height={24}/>} rightIcon={null} iconFade={false} showValue={false}/></div>}
            {showcase === 'climate' && <div className="fc-screen-control fc-screen-climate"><TemperatureControl targetTemp={temperature} currentTemp={21} onChange={setTemperature} gradientId="showcase-temperature"/></div>}
          </div>
        </ProductPreview>
        <span className="fc-stage-index">0{['light', 'curtain', 'climate'].indexOf(showcase) + 1} / 03</span>
      </div>
    </section>

    <section className="fc-details" aria-labelledby="details-title">
      <div className="fc-details-copy"><p>DESIGNED TO BE FELT</p><h2 id="details-title">{tr('조작하는 순간까지\n디자인했습니다.', 'Designed all the way\nto the moment of touch.')}</h2></div>
      <div className="fc-detail-grid">
        <article className="fc-detail-surface"><div className="fc-surface-demo"><ProductPreview><Button active icon={<SystemShut width={28} height={28}/>} aria-label="Power"/></ProductPreview></div><span>01</span><h3>{tr('표면과 깊이', 'Surface & depth')}</h3><p>{tr('빛과 그림자로 조작 가능한 면을 구분합니다.', 'Light and shadow separate actionable surfaces.')}</p></article>
        <article className="fc-detail-handle"><div className="fc-handle-demo" aria-hidden="true"><div className="fc-abstract-handle"><span><i/></span><b><ArrowRight size={18}/></b></div></div><span>02</span><h3>{tr('손잡이의 감각', 'A tangible handle')}</h3><p>{tr('하나의 레일과 손잡이로 이동 방향과 조작의 무게를 표현합니다.', 'One continuous rail and handle express direction and tactile weight.')}</p></article>
        <article className="fc-detail-state"><div className="fc-state-demo" aria-hidden="true"><div className="fc-abstract-state"><span className="fc-state-rest"><i/></span><b><ArrowRight size={18}/></b><span className="fc-state-active"><i/></span></div></div><span>03</span><h3>{tr('상태의 변화', 'State in motion')}</h3><p>{tr('같은 형태가 돌출된 상태에서 눌린 상태로 바뀌며 반응을 만듭니다.', 'The same form shifts from raised to pressed to make state feel physical.')}</p></article>
      </div>
    </section>

    <section className="fc-perspective">
      <p>{tr('설계자의 관점', 'DESIGN PERSPECTIVE')}</p>
      <blockquote>{tr('화면을 하나씩 그리는 대신,\n화면이 일관되게 만들어지는 규칙을 설계했습니다.', 'Rather than draw every screen,\nI designed the rules that make them consistent.')}</blockquote>
      <button onClick={() => onNavigate('story')}>{tr('설계 판단과 범위 보기', 'Read the decisions and scope')}<ArrowRight size={18}/></button>
    </section>

    <section className="fc-final">
      <p>TRY THE SYSTEM</p>
      <h2>{tr('스펙을 바꾸면,\n인터페이스가 답합니다.', 'Change the spec.\nWatch the interface answer.')}</h2>
      <button className="fc-final-cta" onClick={() => onNavigate('lab')}>{tr('Assembly Lab 열기', 'Open Assembly Lab')}<ArrowUpRight size={20}/></button>
      <div className="fc-final-links"><button onClick={() => onNavigate('system')}>System <ArrowRight size={15}/></button><a href="https://github.com/johneybi/flowthing" target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={15}/></a></div>
    </section>

    <footer className="fc-site-footer"><button className="fc-brand" onClick={() => onNavigate('home')}><span className="fc-logo"/>Flowthing</button><span>{tr('규칙으로 조립되는 IoT 인터페이스 시스템', 'An IoT interface system assembled by rules')}</span><span>© 2026</span></footer>
  </div>;
}
