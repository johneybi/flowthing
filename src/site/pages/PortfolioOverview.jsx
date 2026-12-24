import { createElement } from 'react';
import { ArrowRight, FileJson, ShieldCheck, Blocks, Code2 } from 'lucide-react';
import { generateBlueprint } from '../../product/assembly/generateBlueprint.js';
import { validateBlueprint } from '../../product/assembly/validateBlueprint.js';
import SiteButton from '../../design-system/site/components/SiteButton.jsx';
import ProductPreview from '../components/ProductPreview.jsx';
import LightPreview from '../../product/examples/LightPreview.jsx';
import './PortfolioOverview.css';

const spec = { device: 'Light', room: 'Living Room', capabilities: [
  { id: 'power', type: 'boolean', label: 'Power', defaultValue: true },
  { id: 'brightness', type: 'range', label: 'Brightness', min: 0, max: 100, unit: '%', defaultValue: 60 },
] };
const blueprint = generateBlueprint(spec);
const validation = validateBlueprint(blueprint, spec);

export default function PortfolioOverview({ locale, onNavigate }) {
  const ko = locale === 'ko';
  const tr = (a, b) => ko ? a : b;
  return <article className="portfolio">
    <section className="portfolio-hero" aria-labelledby="portfolio-title">
      <div className="portfolio-intro">
        <p className="portfolio-eyebrow">DESIGN SYSTEM · INTERACTIVE CASE STUDY</p>
        <h1 id="portfolio-title">Flowthing<span>{tr('기기의 기능에서,\n일관된 제어 경험으로.', 'From device capabilities\nto consistent controls.')}</span></h1>
        <p className="portfolio-lead">{tr('기기 명세를 읽고, 알맞은 컴포넌트를 선택하고, 조립 규칙을 검증합니다. 다양한 IoT 기기를 하나의 디자인 언어로 연결하는 시스템입니다.', 'Read device specifications, select suitable components, and validate their composition. One design language for different IoT devices.')}</p>
        <p className="portfolio-scope">Design system · Interaction design · React</p>
        <div className="portfolio-actions">
          <SiteButton onClick={() => onNavigate('assembly')}>{tr('Assembly Demo 실행', 'Try Assembly Demo')} <ArrowRight size={18}/></SiteButton>
          <a href="#design-decisions">{tr('설계 과정 읽기', 'Read the decisions')}</a>
        </div>
      </div>
      <div className="assembly-story">
        <div className="story-heading"><span>{tr('하나의 조명, 세 단계', 'One light, three steps')}</span><small>{tr('직접 조작할 수 있는 예시', 'An interactive example')}</small></div>
        <ol className="story-steps">
          <li className="story-step"><p className="step-number">01 · INPUT</p><h2><FileJson size={20}/>{tr('기기 명세', 'Device specification')}</h2><p className="step-description">{tr('이 기기는 무엇을 할 수 있나요?', 'What can this device do?')}</p><div className="spec-summary"><strong>{tr('거실 조명', 'Living room light')}</strong><dl><div><dt>{tr('전원', 'Power')}</dt><dd>On / Off</dd></div><div><dt>{tr('밝기', 'Brightness')}</dt><dd>0–100%</dd></div></dl></div></li>
          <li className="story-step"><p className="step-number">02 · ASSEMBLY</p><h2><Blocks size={20}/>{tr('판단과 검증', 'Map and validate')}</h2><p className="step-description">{tr('기능에 맞는 제어를 선택합니다.', 'Choose a control for each capability.')}</p><div className="mapping-row"><span>{tr('전원', 'Power')}</span><ArrowRight size={16}/><strong>{tr('켜기·끄기', 'Toggle')}</strong></div><div className="mapping-row"><span>{tr('밝기', 'Brightness')}</span><ArrowRight size={16}/><strong>{tr('슬라이더', 'Slider')}</strong></div><p className="validation-note"><ShieldCheck size={17}/>{validation.ok ? tr('등록 컴포넌트 · 배치 · 필수 속성 통과', 'Registry, slots and required props passed') : tr('검증 실패', 'Validation failed')}</p></li>
          <li className="story-step story-result"><p className="step-number">03 · RESULT</p><h2>{tr('조립된 제어 화면', 'Assembled controls')}</h2><p className="step-description">{tr('전원을 누르고 밝기를 움직여 보세요.', 'Toggle the power and adjust brightness.')}</p><ProductPreview><LightPreview name={tr('거실 조명', 'Living room light')} powerLabel={tr('거실 조명 전원', 'Living room light power')} brightnessLabel={tr('거실 조명 밝기', 'Living room brightness')} onLabel={tr('켜짐', 'On')} offLabel={tr('꺼짐', 'Off')}/></ProductPreview><small>{tr('로컬 시뮬레이션 · 실제 기기에 연결되지 않습니다.', 'Local simulation · no physical device connected.')}</small></li>
        </ol>
        <details className="assembly-details"><summary>{tr('조립 과정 자세히 보기', 'Inspect the assembly process')}</summary><p>Device Spec → Classifier → Registry → Blueprint → Validator → Renderer</p><p>{tr('아래는 실제 생성기가 만든 컴포넌트 매핑입니다. 히어로는 이 명세의 조명 동작을 설명하는 예시이며, 전체 조립 결과는 Assembly Demo에서 확인할 수 있습니다.', 'Below is the actual generator output. This hero illustrates the light specification; explore full assembly in the demo.')}</p><pre>{JSON.stringify(blueprint.sections.map(section => ({ slot: section.id, components: section.nodes.map(node => node.component) })), null, 2)}</pre></details>
      </div>
    </section>
    <div className="portfolio-evidence">
      {[[ShieldCheck, 'Guardrails', tr('등록된 컴포넌트, 허용된 배치, 필수 속성을 코드로 검증합니다.', 'Code validates registered components, allowed slots and required props.')], [Blocks, 'Component reuse', tr('전원·수치·선택·명령·정보를 재사용 가능한 패턴으로 분류합니다.', 'Capabilities map to reusable binary, linear, state, action and info patterns.')], [Code2, 'Working prototype', tr('명세를 수정하고 UI와 검증 결과의 변화를 직접 확인합니다.', 'Edit specifications and inspect changes in the UI and validation results.')]].map(([Icon, title, body]) => <section key={title}>{createElement(Icon, { size: 25 })}<div><h2>{title}</h2><p>{body}</p></div></section>)}
    </div>
    <section id="design-decisions" className="portfolio-decisions"><p className="portfolio-eyebrow">DESIGN DECISIONS</p><h2>{tr('화면을 넘어, 조립 규칙을 설계하다.', 'Designing the rules behind the screens.')}</h2><div className="decision-grid">
      <section><span>01 / {tr('문제', 'Problem')}</span><h3>{tr('기기는 달라도, 조작은 익숙하게', 'Different devices, familiar controls')}</h3><p>{tr('기기마다 화면을 따로 만들면 같은 기능도 다른 방식으로 표현됩니다. 기능을 공통 제어 패턴으로 묶어 일관된 경험을 만드는 것을 목표로 삼았습니다.', 'Separate device screens can express the same capability differently. Shared control patterns provide a foundation for consistency.')}</p></section>
      <section><span>02 / {tr('선택', 'Decision')}</span><h3>{tr('선택 가능한 컴포넌트를 먼저 정의', 'Define the available components')}</h3><p>{tr('Registry가 패턴과 컴포넌트의 관계를 정의하고, Blueprint가 배치를 표현합니다. 새 기기를 추가할 때도 같은 선택·검증 규칙을 적용할 수 있습니다.', 'The registry defines component mappings; blueprints express placement. New device specifications follow the same selection and validation rules.')}</p><button onClick={() => onNavigate('guardrails')}>{tr('검증 규칙 살펴보기', 'Explore guardrails')} <ArrowRight size={16}/></button></section>
      <section><span>03 / {tr('현재 범위', 'Current scope')}</span><h3>{tr('규칙 기반 프로토타입으로 검증', 'A rule-based prototype')}</h3><p>{tr('현재는 결정적인 규칙 기반 생성기와 로컬 제어 시뮬레이션을 구현했습니다. LLM 연결, 실제 IoT 통신, 사용자 연구를 통한 효과 측정은 향후 과제입니다.', 'The current implementation uses a deterministic generator and local simulations. LLM integration, physical device communication and user-study outcomes remain future work.')}</p><a href="https://github.com/johneybi/flowthing">{tr('GitHub에서 코드 보기', 'View source on GitHub')} <ArrowRight size={16}/></a></section>
    </div></section>
  </article>;
}
