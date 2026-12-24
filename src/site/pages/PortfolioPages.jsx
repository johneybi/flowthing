import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, Menu, X } from 'lucide-react';
import { SystemShut, SunLight } from 'iconoir-react';
import ProductPreview from '../components/ProductPreview.jsx';
import MobilePhoneShell from '../components/MobilePhoneShell.jsx';
import Button from '../../design-system/product/components/atoms/Button/Button.jsx';
import Chip from '../../design-system/product/components/atoms/Chip/Chip.jsx';
import TemperatureControl from '../../design-system/product/components/molecules/Circular/TemperatureControl/TemperatureControl.jsx';
import HorizontalSlider from '../../design-system/product/components/molecules/Linear/HorizontalSlider/HorizontalSlider.jsx';
import AirConditionerControl from '../../product/screens/AirConditionerControl/AirConditionerControl.jsx';
import LightingControl from '../../product/screens/LightingControl/LightingControl.jsx';
import SmartCurtainControl from '../../product/screens/SmartCurtainControl/SmartCurtainControl.jsx';
import AssemblyDemo from './AssemblyDemo/AssemblyDemo.jsx';
import './PortfolioPages.css';

const copy = (locale, ko, en) => locale === 'ko' ? ko : en;

export function PortfolioHeader({ locale, page, onNavigate, onLocaleChange }) {
  const [open, setOpen] = useState(false);
  return <header className={`pf-header ${open ? 'is-open' : ''}`}>
    <button className="pf-brand" onClick={() => onNavigate('home')} aria-label="Flowthing home"><span/>Flowthing</button>
    <button className="pf-menu" aria-expanded={open} aria-label={copy(locale, '메뉴 열기', 'Open menu')} onClick={() => setOpen(value => !value)}>{open ? <X/> : <Menu/>}</button>
    <nav aria-label={copy(locale, '사이트 메뉴', 'Site navigation')} onClick={() => setOpen(false)}>
      {[['system', 'System'], ['story', 'Story'], ['lab', 'Assembly Lab']].map(([item, label]) => <button key={item} className={page === item ? 'active' : ''} onClick={() => onNavigate(item)}>{label}{item === 'lab' && <ArrowUpRight size={14}/>}</button>)}
      <button className="pf-language" onClick={() => onLocaleChange(locale === 'ko' ? 'en' : 'ko')}>{locale === 'ko' ? 'EN' : 'KR'}</button>
    </nav>
  </header>;
}

function PageFooter({ locale, onNavigate }) {
  return <footer className="pf-footer"><button className="pf-brand" onClick={() => onNavigate('home')}><span/>Flowthing</button><p>{copy(locale, '규칙으로 조립되는 IoT 인터페이스 시스템', 'An IoT interface system assembled by rules')}</p><div><button onClick={() => onNavigate('system')}>System</button><button onClick={() => onNavigate('story')}>Story</button><a href="https://github.com/johneybi/flowthing" target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={13}/></a></div></footer>;
}

export function SystemPage({ locale, onNavigate, onLocaleChange }) {
  const [temp, setTemp] = useState(24);
  const [level, setLevel] = useState(64);
  const [power, setPower] = useState(true);
  const [selectedScreen, setSelectedScreen] = useState(null);
  const groups = [
    ['01', 'Foundations', 'foundations'],
    ['02', 'Controls', 'controls'],
    ['03', 'Patterns', 'patterns'],
    ['04', 'Screens', 'screens'],
    ['05', 'Assembly rules', 'assembly-rules'],
  ];
  const patterns = [
    ['boolean', 'Binary', 'Button · Toggle', copy(locale, '켜짐과 꺼짐처럼 두 상태를 전환합니다.', 'Switches between two states such as on and off.')],
    ['range', 'Linear', 'Slider', copy(locale, '최솟값과 최댓값 사이의 연속 값을 조절합니다.', 'Adjusts a continuous value between defined bounds.')],
    ['enum', 'State', 'Chip · Dropdown', copy(locale, '정해진 옵션 중 하나의 상태를 선택합니다.', 'Selects one state from a defined option set.')],
    ['command', 'Action', 'Action button', copy(locale, '현재 상태와 분리된 즉시 명령을 실행합니다.', 'Runs an immediate command separate from state.')],
    ['readOnly', 'Info', 'Readout', copy(locale, '조작할 수 없는 센서 값을 표시합니다.', 'Displays a sensor value that cannot be controlled.')],
  ];
  const contracts = [
    ['BinaryDeviceCard', 'Binary', 'summary', 'statusKey · valueKey', 'Yes'],
    ['HorizontalSlider', 'Linear', 'primaryControl', 'valueKey · min · max', 'Yes'],
    ['LinearSlider', 'Linear', 'primary / secondary', 'valueKey · min · max', 'Yes'],
    ['ChipGroup', 'State', 'secondaryControl', 'valueKey · options', 'Yes'],
    ['ActionButton', 'Action', 'actions', 'actionKey · label', 'Yes'],
    ['Readout', 'Info', 'status', 'valueKey', 'No'],
  ];
  const screenRows = [
    ['Lighting', 'summary', 'BinaryDeviceCard', 'power'],
    ['Lighting', 'primaryControl', 'LinearSlider', 'brightness'],
    ['Lighting', 'secondaryControl', 'ChipGroup', 'mode'],
    ['Curtain', 'primaryControl', 'HorizontalSlider', 'openness'],
    ['Curtain', 'actions', 'ActionButton', 'open · pause · close'],
    ['Climate', 'summary', 'BinaryDeviceCard', 'power'],
    ['Climate', 'primaryControl', 'LinearSlider', 'targetTemperature'],
    ['Climate', 'secondaryControl', 'ChipGroup', 'mode'],
  ];
  const productScreens = [
    ['Lighting', 'Binary · Linear · State', 'lighting', LightingControl],
    ['Curtain', 'Linear · Action', 'curtain', SmartCurtainControl],
    ['Climate', 'Binary · Circular · State', 'climate', AirConditionerControl],
  ];
  const activeProductScreen = productScreens.find(([, , id]) => id === selectedScreen);

  useEffect(() => {
    if (!selectedScreen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = event => {
      if (event.key === 'Escape') setSelectedScreen(null);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [selectedScreen]);
  return <div className="pf-page pf-system-page">
    <PortfolioHeader locale={locale} page="system" onNavigate={onNavigate} onLocaleChange={onLocaleChange}/>
    <div className="sd-layout">
      <aside className="sd-sidebar">
        <div className="sd-sidebar-title"><span>FLOWTHING</span><strong>System</strong></div>
        <nav aria-label={copy(locale, '시스템 문서 목차', 'System documentation')}>
          {groups.map(([number, title, id]) => <a href={`#${id}`} key={id}><span>{number}</span>{title}</a>)}
        </nav>
        <button className="sd-playground-link" onClick={() => onNavigate('lab')}>Assembly Lab <ArrowUpRight size={14}/></button>
        <p>Local ruleset · v0.1</p>
      </aside>

      <main className="sd-content">
        <header className="sd-doc-header">
          <p>DESIGN SYSTEM / OVERVIEW</p>
          <h1>{copy(locale, 'Flowthing Assembly System', 'Flowthing Assembly System')}</h1>
          <p>{copy(locale, '기기 스펙을 조작 패턴으로 분류하고, 등록된 컴포넌트와 검증 규칙으로 일관된 제품 UI를 조립합니다.', 'Classifies device specs into control patterns and assembles consistent product UI from registered components and validation rules.')}</p>
          <div className="sd-pipeline"><code>Device spec</code><ArrowRight size={14}/><code>Pattern</code><ArrowRight size={14}/><code>Component</code><ArrowRight size={14}/><code>Validated UI</code></div>
        </header>

        <section className="sd-section" id="foundations">
          <div className="sd-section-head"><span>01</span><div><h2>Foundations</h2><p>{copy(locale, '제품 전체가 공유하는 색, 타입, 간격, 표면의 의미 체계입니다.', 'The shared semantic system for color, type, spacing, and surface.')}</p></div></div>
          <div className="sd-note"><strong>{copy(locale, '경계 원칙', 'Boundary principle')}</strong><p>{copy(locale, '제품 토큰과 사이트 표현 토큰은 분리합니다. 제품 컴포넌트는 ProductScope 안에서만 제품 토큰을 사용합니다.', 'Product tokens stay separate from site presentation tokens. Product components consume product tokens only inside ProductScope.')}</p></div>
          <div className="sd-token-table">
            <div className="sd-table-head"><span>Token</span><span>{copy(locale, '역할', 'Role')}</span><span>{copy(locale, '예시', 'Example')}</span></div>
            <div><code>--ref-palette-*</code><span>Primitive</span><i className="sd-swatch sd-swatch-ref"/></div>
            <div><code>--sys-color-*</code><span>Semantic</span><i className="sd-swatch sd-swatch-system"/></div>
            <div><code>--comp-*</code><span>Component</span><i className="sd-surface-swatch"/></div>
          </div>
          <div className="sd-doc-grid">
            <article>
              <p className="sd-eyebrow">TYPE SCALE</p>
              <h3>{copy(locale, '역할이 먼저인 타입 체계', 'A role-first type system')}</h3>
              <dl className="sd-type-scale">
                <div><dt>Display</dt><dd>48 / 36</dd></div><div><dt>Heading</dt><dd>28 / 20</dd></div><div><dt>Body</dt><dd>18 / 16 / 14</dd></div><div><dt>Detail</dt><dd>12</dd></div>
              </dl>
            </article>
            <article>
              <p className="sd-eyebrow">TOKEN FLOW</p>
              <h3>{copy(locale, '원시값을 직접 소비하지 않습니다.', 'Components do not consume raw values.')}</h3>
              <div className="sd-code-flow"><code>--ref-palette-*</code><span>→</span><code>--sys-color-*</code><span>→</span><code>--comp-*</code></div>
              <p>{copy(locale, '참조 팔레트가 의미 토큰을 만들고, 컴포넌트 토큰이 실제 상태와 표면에 적용됩니다.', 'Reference palettes feed semantic tokens; component tokens apply them to states and surfaces.')}</p>
            </article>
          </div>
          <div className="sd-subsection">
            <div className="sd-subsection-title"><h3>Surface &amp; elevation</h3><p>{copy(locale, '깊이는 장식이 아니라 조작 가능성과 상태를 구분하는 신호입니다.', 'Depth signals affordance and state rather than decoration.')}</p></div>
            <div className="sd-state-row"><div><i className="surface-flat"/><strong>Flat</strong><span>{copy(locale, '읽기 전용·배경', 'Read-only · background')}</span></div><div><i className="surface-raised"/><strong>Raised</strong><span>{copy(locale, '조작 가능', 'Interactive')}</span></div><div><i className="surface-pressed"/><strong>Pressed</strong><span>{copy(locale, '선택·활성', 'Selected · active')}</span></div><div><i className="surface-disabled"/><strong>Disabled</strong><span>{copy(locale, '비활성', 'Unavailable')}</span></div></div>
          </div>
        </section>

        <section className="sd-section" id="controls">
          <div className="sd-section-head"><span>02</span><div><h2>Controls</h2><p>{copy(locale, '제품에서 반복해서 사용하는 실제 조작 단위입니다. 아래 예시는 동작합니다.', 'Reusable product controls. The examples below are interactive.')}</p></div></div>
          <ProductPreview><div className="sd-control-grid">
            <article><header><strong>Binary</strong><code>Button</code></header><div><Button active={power} onClick={() => setPower(value => !value)} icon={<SystemShut width={25} height={25}/>} aria-label="Power"/></div><footer>{power ? 'On' : 'Off'}</footer></article>
            <article><header><strong>Circular</strong><code>TemperatureControl</code></header><div className="sd-dial-example"><TemperatureControl targetTemp={temp} currentTemp={21} onChange={setTemp} gradientId="system-temperature"/></div><footer>{temp}°C</footer></article>
            <article><header><strong>Linear</strong><code>HorizontalSlider</code></header><div className="sd-slider-example"><HorizontalSlider min={0} max={100} value={level} onChange={setLevel} aria-label="Level" leftIcon={<SunLight width={23} height={23}/>} rightIcon={null} iconFade={false} showValue={false}/></div><footer>{Math.round(level)}%</footer></article>
          </div></ProductPreview>
          <div className="sd-subsection">
            <div className="sd-subsection-title"><h3>Component contracts</h3><p>{copy(locale, 'Registry가 허용하는 패턴, 슬롯, 필수 바인딩입니다.', 'Patterns, slots, and bindings permitted by the registry.')}</p></div>
            <div className="sd-data-table sd-contract-table">
              <div className="sd-table-head"><span>Component</span><span>Pattern</span><span>Slot</span><span>Required props</span><span>Write</span></div>
              {contracts.map(row => <div key={row[0]}>{row.map((cell, index) => index === 0 || index === 3 ? <code key={cell}>{cell}</code> : <span key={cell}>{cell}</span>)}</div>)}
            </div>
          </div>
          <div className="sd-check-grid">
            <article><strong>{copy(locale, 'Lab 슬라이더 키보드 조작', 'Lab slider keyboard controls')}</strong><p>{copy(locale, '방향키는 step만큼, PageUp/PageDown은 10단계씩 이동합니다. Home/End는 최솟값·최댓값을 선택합니다. step 0.5처럼 소수 간격도 지원합니다.', 'Arrow keys move one step; PageUp/PageDown move ten. Home/End select the bounds. Decimal increments such as step 0.5 are supported.')}</p></article>
            <article><strong>{copy(locale, '범위 보존', 'Range integrity')}</strong><p>{copy(locale, '슬라이더는 신뢰된 capability의 min, max, step을 그대로 사용합니다.', 'Sliders retain the trusted capability min, max, and step.')}</p></article>
            <article><strong>{copy(locale, '읽기 전용 보호', 'Read-only safety')}</strong><p>{copy(locale, '센서·측정값은 writable 컨트롤에 연결할 수 없습니다.', 'Sensor and measurement values cannot bind to writable controls.')}</p></article>
          </div>
        </section>

        <section className="sd-section" id="patterns">
          <div className="sd-note"><strong>{copy(locale, '센서 정보가 우선', 'Sensor evidence takes priority')}</strong><p>{copy(locale, 'type / kind 또는 cluster / matterCluster 중 어디에든 센서 정보가 있으면 Info로 분류합니다. 예를 들어 type: number + kind: sensor는 슬라이더가 아닌 읽기 전용 Readout이 됩니다. readOnly / readonly도 같은 보호 규칙을 적용합니다.', 'Sensor evidence in type / kind or cluster / matterCluster classifies the capability as Info. For example, type: number + kind: sensor produces a read-only Readout. readOnly / readonly apply the same protection.')}</p></div>
          <div className="sd-section-head"><span>03</span><div><h2>Patterns</h2><p>{copy(locale, '기기 이름이 아니라 Capability의 성격이 컨트롤을 결정합니다.', 'Capability behavior—not device name—determines the control.')}</p></div></div>
          <div className="sd-pattern-table" role="table">
            <div className="sd-table-head" role="row"><span>Input type</span><span>Pattern</span><span>Component</span><span>{copy(locale, '규칙', 'Rule')}</span></div>
            {patterns.map(([type, pattern, component, rule]) => <div role="row" key={pattern}><code>{type}</code><strong>{pattern}</strong><span>{component}</span><p>{rule}</p></div>)}
          </div>
          <div className="sd-subsection">
            <div className="sd-subsection-title"><h3>{copy(locale, '입력 조건', 'Input requirements')}</h3><p>{copy(locale, '분류 이름만 맞아서는 충분하지 않습니다. 각 패턴이 가져야 할 신뢰 가능한 정보가 있습니다.', 'A matching label is not enough. Every pattern requires trusted input evidence.')}</p></div>
            <div className="sd-requirements">
              <div><strong>Binary</strong><p>boolean / current state</p></div><div><strong>Linear</strong><p>finite min &lt; max / step &gt; 0</p></div><div><strong>State</strong><p>non-empty / unique options</p></div><div><strong>Action</strong><p>command id / label</p></div><div><strong>Info</strong><p>readOnly / sensor evidence</p></div>
            </div>
            <div className="sd-note sd-note-compact"><strong>{copy(locale, '선택 예외', 'Selection detail')}</strong><p>{copy(locale, '수치 표현 의도를 presentation.intent에 명시합니다. magnitude는 채워진 정도를, numeric-value는 목표값을 나타내며, 생략하면 LinearSlider를 사용합니다.', 'Declare presentation.intent explicitly. magnitude represents extent, numeric-value represents a target value, and an omitted intent uses LinearSlider.')}</p></div>
          </div>
        </section>

        <section className="sd-section" id="screens">
          <div className="sd-section-head"><span>04</span><div><h2>Screens</h2><p>{copy(locale, '같은 규칙과 컴포넌트를 기기 맥락에 맞게 조합한 결과입니다.', 'The same rules and components composed for different device contexts.')}</p></div></div>
          <div className="sd-screen-list">{productScreens.map(([name, meta, id], index) => <button className="sd-screen-link" type="button" key={name} onClick={() => setSelectedScreen(id)} aria-haspopup="dialog" aria-label={copy(locale, `${name} 제품 화면 미리보기`, `Preview ${name} product screen`)}><div className={`sd-screen-glyph glyph-${index}`}><i/></div><div><span>Living room</span><h3>{name}</h3><p>{meta}</p></div><ArrowRight size={16}/></button>)}</div>
          <div className="sd-subsection">
            <div className="sd-subsection-title"><h3>{copy(locale, '화면 조립표', 'Screen composition matrix')}</h3><p>{copy(locale, '화면은 고정 템플릿이 아니라, 정해진 슬롯에 검증된 노드를 배치한 결과입니다.', 'A screen is the result of placing validated nodes into defined slots—not a fixed template.')}</p></div>
            <div className="sd-data-table sd-screen-table"><div className="sd-table-head"><span>Screen</span><span>Slot</span><span>Component</span><span>Binding</span></div>{screenRows.map((row, index) => <div key={`${row[0]}-${row[1]}`} className={index === 0 || screenRows[index - 1][0] !== row[0] ? 'is-group-start' : ''}>{row.map((cell, cellIndex) => cellIndex > 1 ? <code key={cell}>{cell}</code> : <span key={cell}>{cell}</span>)}</div>)}</div>
          </div>
          <div className="sd-slot-strip"><span>summary</span><span>primaryControl</span><span>secondaryControl</span><span>actions</span><span>status</span></div>
        </section>

        <section className="sd-section" id="assembly-rules">
          <div className="sd-note"><strong>{copy(locale, '원본 명세와 독립 대조', 'Independent source validation')}</strong><p>{copy(locale, 'Blueprint 안의 capability 복사본을 권한 근거로 삼지 않습니다. 별도로 보관한 원본 명세와 범위·선택지·바인딩·읽기/쓰기 권한을 대조하고, 초기값과 명령의 대상도 원본에서 결정합니다.', 'Capability copies inside a blueprint are not an authority. Bounds, options, bindings, and read/write permissions are checked against the separately retained source spec. Defaults and command targets also come from that source.')}</p></div>
          <div className="sd-section-head"><span>05</span><div><h2>Assembly rules</h2><p>{copy(locale, '자유 생성이 아니라 분류·매핑·검증을 거친 조립만 허용합니다.', 'Only classified, mapped, and validated assembly is allowed—not free generation.')}</p></div></div>
          <ol className="sd-rule-list"><li><span>01</span><div><strong>Normalize &amp; validate spec</strong><p>{copy(locale, '중복 키, 잘못된 범위, 비어 있는 옵션을 먼저 차단합니다.', 'Reject duplicate keys, invalid ranges, and empty option sets first.')}</p></div></li><li><span>02</span><div><strong>Classify</strong><p>{copy(locale, 'Capability를 Binary, Linear, State, Action, Info로 분류합니다.', 'Classify capabilities as Binary, Linear, State, Action, or Info.')}</p></div></li><li><span>03</span><div><strong>Map to registry</strong><p>{copy(locale, '등록된 컴포넌트와 허용된 slot만 선택합니다.', 'Select only registered components and allowed slots.')}</p></div></li><li><span>04</span><div><strong>Generate blueprint</strong><p>{copy(locale, '기기·방·section·node·binding 정보를 하나의 구조로 만듭니다.', 'Create one structure containing device, room, section, node, and binding data.')}</p></div></li><li><span>05</span><div><strong>Validate blueprint</strong><p>{copy(locale, '패턴, 필수 props, 중복 binding, 신뢰된 스펙과의 일치를 검사합니다.', 'Check patterns, required props, duplicate bindings, and trusted-spec alignment.')}</p></div></li><li><span>06</span><div><strong>Render</strong><p>{copy(locale, '검증을 통과한 Blueprint만 제품 컴포넌트로 렌더링합니다.', 'Render only blueprints that pass validation.')}</p></div></li></ol>
          <div className="sd-subsection">
            <div className="sd-subsection-title"><h3>{copy(locale, '검증 경계', 'Validation boundary')}</h3><p>{copy(locale, '허용 여부를 예시로 보면 규칙의 역할이 더 분명해집니다.', 'Allowed and blocked examples make the boundary explicit.')}</p></div>
            <div className="sd-boundary-grid">
              <article><span className="is-allowed">ALLOWED</span><ul><li>{copy(locale, '등록된 컴포넌트 + 허용된 slot', 'Registered component + allowed slot')}</li><li>{copy(locale, '신뢰된 min / max / step', 'Trusted min / max / step')}</li><li>{copy(locale, 'Capability마다 하나의 binding', 'One binding per capability')}</li></ul></article>
              <article><span className="is-blocked">BLOCKED</span><ul><li>{copy(locale, '알 수 없는 컴포넌트·section', 'Unknown component or section')}</li><li>{copy(locale, '패턴 또는 slot 불일치', 'Pattern or slot mismatch')}</li><li>{copy(locale, 'readOnly 값에 writable 컨트롤', 'Writable control bound to read-only data')}</li><li>{copy(locale, '누락·중복된 capability binding', 'Missing or duplicate capability binding')}</li></ul></article>
            </div>
          </div>
          <div className="sd-note sd-note-compact"><strong>{copy(locale, '현재 범위', 'Current scope')}</strong><p>{copy(locale, '이 데모는 로컬 규칙 기반 생성기입니다. AI 모델이나 물리 기기 연결 없이, 저장소 안의 Registry와 validator 동작을 보여줍니다.', 'This demo is a local, rule-based generator. It demonstrates the repository registry and validators without an AI model or physical-device connection.')}</p></div>
          <button className="sd-primary-link" onClick={() => onNavigate('lab')}>{copy(locale, 'Assembly Lab에서 규칙 확인', 'Verify the rules in Assembly Lab')}<ArrowUpRight size={16}/></button>
        </section>
      </main>
    </div>
    {activeProductScreen && (() => {
      const [name, , , ScreenComponent] = activeProductScreen;
      return <div className="sd-preview-overlay" role="dialog" aria-modal="true" aria-label={copy(locale, `${name} 제품 화면 미리보기`, `${name} product screen preview`)} onMouseDown={event => event.target === event.currentTarget && setSelectedScreen(null)}>
        <div className="sd-preview-window">
          <header><div><span>INTERACTIVE SCREEN</span><strong>{name}</strong></div><button type="button" onClick={() => setSelectedScreen(null)} aria-label={copy(locale, '미리보기 닫기', 'Close preview')}><X size={18}/></button></header>
          <div className="sd-preview-canvas"><MobilePhoneShell><ProductPreview><ScreenComponent onNavigate={() => setSelectedScreen(null)}/></ProductPreview></MobilePhoneShell></div>
        </div>
      </div>;
    })()}
    <PageFooter locale={locale} onNavigate={onNavigate}/>
  </div>;
}

export function StoryPage({ locale, onNavigate, onLocaleChange }) {
  const items = [
    ['01', copy(locale, '문제', 'Problem'), copy(locale, '기기마다 화면을 따로 만들면, 같은 기능도 다른 방식으로 표현되고 확장할수록 일관성을 유지하기 어려워집니다.', 'When every device screen is made independently, identical capabilities drift into different controls and consistency erodes with scale.')],
    ['02', copy(locale, '목표와 제약', 'Goal & constraints'), copy(locale, '스펙에서 예측 가능한 UI를 만들되, 새로운 스타일을 임의 생성하지 않고 등록된 토큰과 컴포넌트만 사용합니다.', 'Create predictable UI from specs without inventing styles—only registered tokens and components are allowed.')],
    ['03', copy(locale, '핵심 판단', 'Core decision'), copy(locale, '기능을 Binary, Linear, State, Action, Info로 분류하고, 조립 결과를 별도로 보관한 원본 명세와 대조했습니다. 센서 정보가 있으면 읽기 전용으로 처리하며, 원본의 범위·선택지·권한을 벗어난 조립은 차단합니다.', 'Capabilities are classified as Binary, Linear, State, Action, or Info, then the assembly is checked against the separately retained source spec. Sensor evidence enforces read-only behavior; assemblies that violate source bounds, options, or permissions are blocked.')],
    ['04', copy(locale, '구현 범위', 'Implemented scope'), copy(locale, '분류기, 컴포넌트 계약, Blueprint 생성·검증, React 렌더러와 명령 런타임을 구현했습니다. Home Assistant의 커튼·조명 변환기와 관측 상태 런타임은 합성 데이터로 체험할 수 있습니다.', 'The repository implements classification, component contracts, blueprint validation, a React renderer and command runtimes. Synthetic devices exercise the Home Assistant cover/light adapter and observed-state runtime.')],
    ['05', copy(locale, '한계', 'Boundaries'), copy(locale, '공개 데모는 규칙 기반 조립과 합성 기기 상태를 사용합니다. 실제 AI 모델 호출, 물리 기기 검증과 사용자 성과 검증은 향후 과제로 남아 있습니다.', 'The public demo uses rule-based assembly and synthetic device states. AI model calls, physical-device validation and user outcome studies remain future work.')],
  ];
  return <div className="pf-page pf-story-page">
    <PortfolioHeader locale={locale} page="story" onNavigate={onNavigate} onLocaleChange={onLocaleChange}/>
    <main>
      <section className="pf-story-hero"><p>CASE STORY</p><h1>{copy(locale, '화면을 늘리는 대신,\n일관성을 만드는 구조.', 'A structure where consistency grows,\nnot just the number of screens.')}</h1><div><span>Flowthing / Assembly design system</span><p>{copy(locale, '저장소에서 확인 가능한 설계 판단과 구현 범위를 중심으로 정리했습니다.', 'A repository-grounded account of the design decisions and implemented scope.')}</p></div></section>
      <section className="pf-story-flow">{items.map(([number, title, body]) => <article key={number}><span>{number}</span><h2>{title}</h2><p>{body}</p></article>)}</section>
      <section className="pf-story-role"><p>ROLE</p><h2>{copy(locale, '이 프로젝트에서 확인되는 역할', 'The role evidenced in this project')}</h2><div><strong>{copy(locale, '시스템 설계 · 제품 UI · 프론트엔드 프로토타이핑', 'System design · Product UI · Frontend prototyping')}</strong><p>{copy(locale, '기존 팀 작업의 제품 UI·디자인·컴포넌트를 기반으로 홈페이지와 조립·연결 런타임을 발전시켰습니다. 초기 기여와 개발 이력은 README의 IotDesignsystem 링크에서 확인할 수 있습니다.', 'The homepage and assembly/connection runtimes build on the earlier team UI, design and components. The README links to IotDesignsystem for the original contributions and development history.')}</p></div></section>
      <section className="pf-story-close"><p>NEXT</p><h2>{copy(locale, '설명보다 작동으로\n확인해 보세요.', 'See it work,\nnot just explained.')}</h2><button onClick={() => onNavigate('lab')}>{copy(locale, 'Assembly Lab 열기', 'Open Assembly Lab')}<ArrowUpRight size={17}/></button></section>
    </main>
    <PageFooter locale={locale} onNavigate={onNavigate}/>
  </div>;
}

export function LabPage({ locale, onNavigate, onLocaleChange }) {
  return <div className="pf-page pf-playground-page"><PortfolioHeader locale={locale} page="lab" onNavigate={onNavigate} onLocaleChange={onLocaleChange}/><main className="pf-playground"><AssemblyDemo locale={locale}/></main><PageFooter locale={locale} onNavigate={onNavigate}/></div>;
}
