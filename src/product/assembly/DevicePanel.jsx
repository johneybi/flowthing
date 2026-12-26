import { useId, useRef } from 'react';
import {
  AlertTriangle, Bell, ChevronDown, DoorClosed, Droplet, Gauge, Minus, Pause, Play,
  Plus, RotateCcw, SkipBack, SkipForward, Square, Sun, Wind, PersonStanding, Waves,
  Pencil, Thermometer, ArrowLeftRight, ArrowUpDown, WifiOff, ChevronsLeftRight, ChevronsRightLeft, Zap,
} from 'lucide-react';
import { SystemShut } from 'iconoir-react';
import Button from '../../design-system/product/components/atoms/Button/Button.jsx';
import Chip from '../../design-system/product/components/atoms/Chip/Chip.jsx';
import ToggleBtn from '../../design-system/product/components/molecules/ToggleBtn/ToggleBtn.jsx';
import BinaryDeviceCard from '../../design-system/product/components/organisms/Cards/BinaryDeviceCard/BinaryDeviceCard.jsx';
import ProductReadout from '../../design-system/product/components/molecules/Display/Readout/Readout.jsx';
import TemperatureControl from '../../design-system/product/components/molecules/Circular/TemperatureControl/TemperatureControl.jsx';
import ProductScope from '../../design-system/product/ProductScope.jsx';
import { outsideRange, stateRoles } from './taskFacts.js';
import { isThreshold, runField } from './purpose.js';
import { arrange, comparisonFor, dialTarget, hasRange, canSlide, canStep } from './productPresentation.js';
import { colorLevels } from './lightPresentation.js';
import createLightControls from './LightControls.jsx';
import { planReadingComparison } from './readingComparison.js';
import ReadingComparison from './ReadingComparison.jsx';
import { derivePanelState } from './derivePanelState.js';
import { usePanelPlan } from './usePanelPlan.js';
import { clampValue, keyboardValue } from '../../design-system/product/utils/range.js';
import styles from './DevicePanel.module.css';

const actionIcons = new Map([
  ['play', Play], ['pause', Pause], ['stop', Square], ['next', SkipForward],
  ['previous', SkipBack], ['open', ChevronsLeftRight], ['close', ChevronsRightLeft],
  ['start', Play], ['resume', Play], ['reset', RotateCcw],
]);
const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 10 });

function optionsOf(cap) {
  if (!Array.isArray(cap.options)) return [];
  return cap.options.map(option => {
    const { value, label } = typeof option === 'object' && option !== null ? option : { value: option };
    return { value, label: cap.role === 'water' && Number.isFinite(value)
      ? format(cap, value) : String(label ?? format(cap, value)) };
  });
}

function format(cap, value) {
  if (value == null || value === '') return '정보 없음';
  if (typeof value === 'boolean') {
    if (cap.role === 'door') return value ? '열림' : '닫힘';
    if (cap.role === 'alarm') return value ? '발생' : '정상';
    if (cap.role === 'occupancy') return value ? '재실 감지' : '재실 미감지';
    if (cap.role === 'booleanState' || cap.role === 'detection') return value ? '감지됨' : '미감지';
    if (cap.pattern === 'Info' && cap.role === 'other' && cap.label !== cap.id &&
        /감지( 여부)?$|\bdetected$/i.test(cap.label)) return value ? '감지됨' : '미감지';
    return value ? '켜짐' : '꺼짐';
  }
  if (typeof value !== 'number') return String(value);
  if (!Number.isFinite(value)) return '정보 없음';
  const unit = cap.unit || (cap.role === 'water' ? '°C' : '');
  const shown = cap.source?.conversion === 'logLux' ? Number(value.toPrecision(4)) : value;
  return number.format(shown) + (unit && !/^[°%℃가-힣]/.test(unit) ? ' ' : '') + unit;
}

function display(cap) {
  const selected = cap.choices.find(choice => choice.value === cap.value);
  if (selected) return selected.label;
  if (cap.role === 'mode' && [3, 4].includes(cap.value)) return cap.value === 3 ? '냉방' : '난방';
  return format(cap, cap.value);
}

function Measurement({ cap }) {
  const text = display(cap);
  const unit = cap.unit;
  return (
    <strong className={styles.number}>
      {unit && text.endsWith(unit) ? <>{text.slice(0, -unit.length)}<small>{unit}</small></> : text}
    </strong>
  );
}

// Long ranges have more valid values than pixels on the track. A deliberate
// confirmation writes through the same guarded change handler as the slider.
function EditableValue({ cap, children }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const title = useId();
  if (!cap.exact || !canStep(cap)) return children;
  const open = () => {
    input.current.value = String(cap.value);
    input.current.setCustomValidity('');
    dialog.current.showModal();
    input.current.select();
  };
  const apply = event => {
    event.preventDefault();
    const next = input.current.valueAsNumber;
    if (!Number.isFinite(next) || cap.reason) return;
    const levels = colorLevels(cap);
    if (levels && !levels.includes(next)) {
      const closest = levels.reduce((a,b) => Math.abs(next-a) <= Math.abs(next-b) ? a : b);
      input.current.setCustomValidity('기기에서 지원하는 가까운 값은 ' + format(cap, closest) + '입니다.');
      input.current.reportValidity();
      return;
    }
    if (clampValue(next,cap.min,cap.max,cap.step) !== next) {
      input.current.setCustomValidity('조절 간격에 맞는 값을 입력해 주세요.');
      input.current.reportValidity();
      return;
    }
    dialog.current.close();
    cap.change(next);
  };
  return <>
    <button type="button" className={styles.exact} aria-haspopup="dialog" disabled={!!cap.reason}
      aria-label={cap.accessibleName+' 직접 입력'} aria-description={display(cap)} onClick={open}>
      {children}<Pencil size={15} aria-hidden="true"/>
    </button>
    {!cap.reason && <dialog className={styles.editor} ref={dialog} aria-labelledby={title}>
      <form onSubmit={apply}>
        <strong id={title}>{cap.accessibleName}</strong>
        <label>{format(cap,cap.min)} ~ {format(cap,cap.max)}{colorLevels(cap) ? ' · 기기 지원값' : ' · 간격 '+format(cap,cap.step)}
          <input ref={input} type="number" aria-label={cap.accessibleName+' 값'} required
            min={cap.min} max={cap.max} step="any" inputMode="decimal" disabled={!!cap.reason}
            onInput={event => event.currentTarget.setCustomValidity('')} />
        </label>
        <div className={styles.options}>
          <button type="button" className={styles.button} onClick={()=>dialog.current.close()}>취소</button>
          <button type="submit" className={styles.button} disabled={!!cap.reason}>적용</button>
        </div>
      </form>
    </dialog>}
  </>;
}

function fraction(cap) {
  if (!hasRange(cap) || !Number.isFinite(cap.value)) return null;
  return Math.max(0, Math.min(1, (cap.value - cap.min) / (cap.max - cap.min)));
}

function Notice({ cap }) {
  const message = cap.feedback?.message;
  const error = ['error', 'failed', 'failure'].includes(cap.feedback?.status);
  return (
    <>
      {outsideRange(cap, cap.value) && <div className={styles.warning} role="alert">
        설정 범위({format(cap, cap.min)} ~ {format(cap, cap.max)})를 벗어났습니다. 기기 값을 확인해 주세요.
      </div>}
      {cap.reason && !cap.sharedReason && !cap.offline && cap.reason !== message && <div className={styles.reason}>{cap.reason}</div>}
      {message && <div role={error ? 'alert' : 'status'} className={error ? styles.warning : styles.message}>{message}</div>}
    </>
  );
}

function Readout({ cap }) {
  return (
    <div>
      <div className={styles.row}>
        <span>{cap.label}</span>
        <strong>{display(cap)}</strong>
      </div>
      <Notice cap={cap} />
    </div>
  );
}

const metricIcons = {
  humidity: Droplet, temperature: Thermometer, door: DoorClosed, alarm: Bell,
  illuminance: Sun, pressure: Gauge, airQuality: Wind, occupancy: PersonStanding, flow: Waves,
};

function Metric({ cap, showIcon = true }) {
  const Icon = showIcon && (metricIcons[cap.role] ?? (cap.unit === 'W' ? Zap : null));
  return (
    <div className={styles.metric} data-stale={cap.stale} data-alert={cap.role === 'alarm' && cap.value === true}>
      {Icon && <Icon size={24} aria-hidden="true" />}
      <span>{cap.label}</span>
      <Measurement cap={cap} />
      <Notice cap={cap} />
    </div>
  );
}

function Toggle({ cap, local = false, direction }) {
  const power = isPower(cap);
  if (cap.readOnly && cap.role === 'power') return (
    <div className={styles.passive}>
      <span>{cap.label} <b>{display(cap)}</b></span>
      <span>조회 전용</span>
      <Notice cap={cap}/>
    </div>
  );
  if (cap.readOnly) return <Readout cap={cap} />;
  if (typeof cap.value !== 'boolean') return <Readout cap={cap} />;
  const status = cap.label + ' ' + display(cap);
  const change = () => cap.change(!cap.value);
  const switchProps = { role: 'switch', 'aria-label': cap.accessibleName, 'aria-checked': cap.value,
    disabled: !!cap.reason, onClick: change, type: 'button' };
  if (direction) {
    const Icon = direction === 'horizontal' ? ArrowLeftRight : ArrowUpDown;
    return <div>
      <button className={styles.axis} {...switchProps}>
        <Icon size={19} aria-hidden="true" />
        <span>{cap.label}</span>
        <ToggleBtn isOn={cap.value} size="small" />
      </button>
      <Notice cap={cap} />
    </div>;
  }
  return (
    <div className={power ? styles.power : undefined}>
      {power && !local ? <BinaryDeviceCard variant="minimal" status={status} isOn={cap.value}
        switchLabel={cap.accessibleName} disabled={!!cap.reason} icon={<SystemShut aria-hidden="true" />}
        onToggle={change} /> : power ?
        <div className={styles.localPower}>
          <span>{status}</span>
          <Button {...switchProps} active={cap.value} aria-pressed={undefined} icon={<SystemShut aria-hidden="true"/>} />
        </div> :
        <div className={styles.row}>
          <span>{cap.label}</span>
          <button className={styles.toggle} {...switchProps}>
            {display(cap)}<ToggleBtn isOn={cap.value} size="small" />
          </button>
        </div>}
      <Notice cap={cap} />
    </div>
  );
}

function Choices({ cap }) {
  const mismatch = cap.value != null && !cap.choices.some(option => option.value === cap.value);
  const useList = cap.control === 'list';
  const selected = cap.choices.findIndex(o => o.value === cap.value);
  return (
    <div role="group" aria-label={cap.accessibleName} className={styles.stack}>
      <span>{cap.label}</span>
      {useList ? <div className={styles.select}>
        <span aria-hidden="true">{selected < 0 ? '선택하세요' : cap.choices[selected].label}</span>
        <ChevronDown size={20} aria-hidden="true" />
        <select value={selected} aria-label={cap.accessibleName} disabled={!!cap.reason}
          onChange={event => cap.change(cap.choices[event.target.value].value)}>
          <option value={-1} disabled>선택하세요</option>
          {cap.choices.map(({ label }, i) => <option key={i} value={i}>{label}</option>)}
        </select>
      </div> : <div className={styles.chips} data-options={cap.choices.length}>
        {cap.choices.map(({ label, value }) => (
          <Chip key={typeof value + String(value)} variant="translucent" className={styles.choice}
            label={label} active={value === cap.value} disabled={!!cap.reason} onClick={() => cap.change(value)} />
        ))}
      </div>}
      {mismatch && (
        <div className={styles.warning} role="alert">
          <strong><AlertTriangle size={18} aria-hidden="true" />{cap.label} 확인</strong>
          {format(cap, cap.value)} 설정은 지원하지 않습니다.{!cap.reason && ' 위에서 다시 선택해 주세요.'}
        </div>
      )}
      <Notice cap={cap} />
    </div>
  );
}

function Range({ cap, vertical = false }) {
  const { min, max, step = 1, value } = cap;
  const count = Number(((max - min) / step).toPrecision(12));
  const handleKey = event => {
    const large = count > 200 && ['PageUp','PageDown'].includes(event.key);
    const next = large ? clampValue(value + Math.round(count / 10) * step * (event.key === 'PageUp' ? 1 : -1), min, max, step)
      : keyboardValue(event.key, value, min, max, step);
    if (next == null) return;
    event.preventDefault();
    cap.change(next);
  };
  const warmth = cap.role === 'colorTemperature';
  const ticks = !vertical && !warmth && cap.role !== 'targetPosition' &&
    cap.presentation?.intent !== 'position' && Number.isInteger(count) && count >= 2 && count <= 12;
  const opening = cap.role === 'targetPosition' && cap.source?.cluster === 'WindowCovering' && min === 0 && max === 100;
  const ends = warmth ? ['따뜻하게', '차갑게'] : opening ? ['닫힘 0%', '열림 100%'] : [format(cap, cap.min), format(cap, cap.max)];
  return (
    <div className={vertical ? styles.rail : styles.track} data-role={cap.role} data-intent={cap.presentation?.intent}
      style={{ '--fill': (fraction(cap) * 100) + '%' }}>
      {ticks && <div aria-hidden="true" className={styles.ticks}>
        {Array.from({ length: count + 1 }, (_, i) => <i key={i} />)}
      </div>}
      <input type="range" aria-label={cap.accessibleName} aria-valuetext={display(cap)} aria-valuenow={cap.value}
        aria-description={`조절 간격 ${format(cap, step)}`}
        min={min} max={max} step={Number.isInteger(count) ? step : 'any'}
        value={value} disabled={!!cap.reason} aria-orientation={vertical ? 'vertical' : 'horizontal'}
        onKeyDown={handleKey}
        onChange={event => cap.change(clampValue(event.currentTarget.valueAsNumber, min, max, step))} />
      {!vertical && <div className={styles.bounds}>
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>}
    </div>
  );
}

function Stepper({ cap, children }) {
  const description = useId();
  const { min, max, value, step } = cap;
  const adjust = direction => {
    const next = keyboardValue(direction > 0 ? 'ArrowUp' : 'ArrowDown', value, min, max, step);
    const delta = Math.abs(next - value) || step;
    const amount = format(cap, delta);
    const showAmount = !children || (step !== 1 && amount.length <= 6);
    return (
      <button type="button" className={showAmount ? styles.button : styles.round}
        aria-label={cap.accessibleName + (direction > 0 ? ' 올리기' : ' 내리기')}
        title={next === value ? undefined : `${format(cap, next)}로 변경`}
        aria-describedby={description} disabled={!canStep(cap) || !!cap.reason || next === value}
        onClick={() => cap.change(next)}>
        {showAmount ? <span aria-hidden="true">{direction > 0 ? '+' : '−'}{amount}</span>
          : direction > 0 ? <Plus aria-hidden="true" /> : <Minus aria-hidden="true" />}
      </button>
    );
  };
  return (
    <>
      <div className={styles.stepper} data-paired={!children}>
        {adjust(-1)}
        {children}
        {adjust(1)}
      </div>
      <span className={styles.srOnly} id={description}>
        {display(cap)} {hasRange(cap) && format(cap, min) + '부터 ' + format(cap, max) + '까지'}
        {step > 0 && `조절 간격 ${format(cap, step)}`}
      </span>
    </>
  );
}

function Stages({ cap, main }) {
  const count = 1 + (cap.max - cap.min) / cap.step;
  return (
    <div role="group" aria-label={cap.accessibleName} className={styles.stages} data-main={main}>
      <div className={styles.row}>
        <span>{cap.off ? '저장된 ' : ''}{cap.label}</span>
        <Measurement cap={cap} />
      </div>
      <div className={styles.steps} data-count={count} style={{ '--count':count }}>
        {Array.from({length:count}, (_,i) => {
          const value = cap.min + cap.step * i;
          return <button key={value} type="button" aria-label={format(cap, value)}
            aria-pressed={value === cap.value} disabled={!!cap.reason} onClick={() => cap.change(value)}>
            {value}
          </button>;
        })}
      </div>
      <Notice cap={cap} />
    </div>
  );
}

function Duration({ cap }) {
  const { min, max, value, step } = cap;
  const count = Math.ceil(Number(((max-min)/step).toPrecision(12)));
  const values = Array.from({ length:count+1 }, (_,i) => i === count ? max : clampValue(min+i*step,min,max,step));
  return (
    <div className={styles.duration}>
      <div className={styles.row}>
        <span className={styles.levelName}>{cap.off || cap.stale ? '저장된 ' : ''}{cap.label}</span>
        <Stepper cap={cap}>
          <label className={styles.quickPick}>
            <strong aria-hidden="true">{display(cap)}</strong><ChevronDown size={15} aria-hidden="true" />
            <select value={value} disabled={!!cap.reason} aria-label={cap.accessibleName}
              onChange={e => cap.change(Number(e.target.value))}>
              {!values.includes(value) && <option disabled value={value}>{display(cap)}</option>}
              {values.map(v => <option key={v} value={v}>{format(cap,v)}</option>)}
            </select>
          </label>
        </Stepper>
      </div>
      <Notice cap={cap} />
    </div>
  );
}

function processReadings(state, readings) {
  const timed = readings.map(cap => {
    const kind = runField(cap);
    if (kind === 'elapsedTime' && !/경과|elapsed/i.test(cap.label)) return { ...cap, label:/ 시간$/.test(cap.label) ? cap.label.replace(/ 시간$/, ' 경과 시간') : cap.label + ' · 경과' };
    if (kind === 'remainingTime' && !/남은|잔여|remaining/i.test(cap.label)) return { ...cap, label:cap.label + ' · 남은 시간' };
    return cap;
  });
  const active = !state.stale && !state.off && ['작동 중','세탁 중','일시 정지'].includes(state.value);
  const focus = active && timed.find(c => !c.stale && Number.isFinite(c.value));
  return { focus, details:timed.filter(c => c !== focus && !c.stale) };
}

function ProcessStatus({ state, focus, program }) {
  if (!focus) return <Status cap={state} />;
  return <div className={styles.processSummary}>
    <Status cap={state} program={program} />
    <div className={styles.time}>
      <span>{focus.label}</span>
      <Measurement cap={focus} />
      <Notice cap={focus} />
    </div>
  </div>;
}

function Setting({ cap, main = false }) {
  if (cap.readOnly || cap.pattern === 'Info') {
    const setpoint = ['coolTarget','heatTarget','temperatureTarget','humidityTarget','fridgeTarget'].includes(cap.role);
    if (cap.pattern === 'Info' && ['mode','fanMode','program'].includes(cap.role)) {
      return <div className={styles.row}>
        <span className={styles.levelName}>{cap.label} <small>조회 전용</small></span>
        <strong>{display(cap)}</strong>
        <Notice cap={cap} />
      </div>;
    }
    return setpoint ? <div className={styles.passiveTarget}>
      <Readout cap={cap} /><small>조회 전용</small>
    </div> : <Readout cap={cap} />;
  }
  if (cap.control === 'precision' && canStep(cap)) return (
    <div className={styles.precision} data-long={cap.label.length > 8}>
      {cap.label.length > 8 && <span>{cap.label}</span>}
      <Stepper cap={cap}>
        <div className={styles.center}>{cap.label.length <= 8 && <span>{cap.label}</span>}<Measurement cap={cap} /></div>
      </Stepper>
      <Notice cap={cap} />
    </div>
  );
  if (['coolTarget', 'heatTarget', 'fridgeTarget'].includes(cap.role) && canStep(cap)) {
    return (
      <div className={styles.stack}>
        <Stepper cap={cap}><div className={styles.center}><span>{cap.label}</span><strong className={styles.current}>{display(cap)}</strong></div></Stepper>
        <Notice cap={cap} />
      </div>
    );
  }
  if (cap.pattern === 'Binary' && typeof cap.value === 'boolean') return <Toggle cap={cap} />;
  if (cap.pattern === 'State' && cap.choices.length) return <Choices cap={cap} />;
  if (!canSlide(cap)) return <Readout cap={cap} />;

  if (cap.control === 'duration' && canStep(cap)) return <Duration cap={cap} />;
  if (cap.control === 'stages' && canStep(cap)) return <Stages cap={cap} main={main} />;

  if (main) {
    return (
      <div className={styles.magnitude}>
        <span>{cap.label}</span>
        <EditableValue cap={cap}><Measurement cap={cap} /></EditableValue>
        <Range cap={cap} />
        <Notice cap={cap} />
      </div>
    );
  }

  return (
    <div className={styles.stack}>
      <div className={styles.row}>
        <span>{cap.label}</span>
        <EditableValue cap={cap}><strong>{display(cap)}</strong></EditableValue>
      </div>
      <Range cap={cap} />
      <Notice cap={cap} />
    </div>
  );
}

function Status({ cap, program }) {
  if (cap.stale && cap.off) return null;
  const tone = cap.stale ? 'idle' : cap.value === '오류' ? 'error' :
    cap.value === '일시 정지' ? 'paused' : ['재생 중','작동 중','세탁 중'].includes(cap.value) ? 'active' : 'idle';
  return (
    <div className={styles.state} data-tone={tone} data-error={tone === 'error'} aria-live="polite">
      {program ? <span className={styles.program}>{program.label} · {display(program)}</span>
        : <span>{cap.stale ? '동작 상태' : cap.label}</span>}
      <strong className={styles.status} aria-label={program ? cap.label + ' ' + display(cap) : undefined}>{cap.stale ? '확인 필요' : display(cap)}</strong>
      <Notice cap={cap} />
      {program && <Notice cap={program} />}
    </div>
  );
}

const { Level, LightColors } = createLightControls({
  EditableValue, Measurement, Notice, Readout, Range, Setting, display,
});

function Observation({ cap, compact }) {
  return (
    <div className={styles.observation}>
      {!compact && <span>{cap.label}</span>}
      <span className={styles.current}>{compact && '현재 '}{display(cap)}</span>
      <Notice cap={cap} />
    </div>
  );
}

function Ambient({ cap }) {
  return <div className={styles.ambient}>
    <Measurement cap={cap} />
    <span>{cap.label}</span>
    <Notice cap={cap} />
  </div>;
}

function Climate({ target, current, mode, aside }) {
  const heating = target.role === 'heatTarget';
  const present = current && !current.stale && !current.off && Number.isFinite(current.value);
  const linked = mode && !mode.stale && !mode.off;
  return <div className={styles.climate}>
    <div className={styles.climateTop}>
      {current && <div>
        {present && current.label === '현재 온도' ?
          <div className={styles.currentTemp}>현재 {display(current)}</div> :
          <ProductReadout className={styles.observed} value={display(current)} unit="" label={current.label} />}
        <Notice cap={current} />
      </div>}
      {linked && <span className={styles.modeBadge}>{display(mode)} 모드</span>}
      {aside}
    </div>
    <TemperatureControl targetTemp={target.value} currentTemp={present ? current.value : null}
      min={target.min} max={target.max} step={target.step} onChange={target.change}
      label={target.label} unit={target.unit || ''} disabled={!!target.reason}
      increaseLabel={target.accessibleName+' 올리기'} decreaseLabel={target.accessibleName+' 내리기'}
      gradientColors={heating ? [
        {offset:'0%',color:'var(--ref-palette-orange-400)'}, {offset:'100%',color:'var(--ref-palette-yellow-400)'},
      ] : [
        {offset:'0%',color:'var(--sys-color-temp-ac-cool-strong)'}, {offset:'50%',color:'var(--sys-color-temp-ac-cool-mid)'},
        {offset:'100%',color:'var(--sys-color-temp-ac-cool-weak)'},
      ]} />
    <Notice cap={target} />
  </div>;
}

function Comparison({ target, current, mode, dense, aside }) {
  const climate = ['heatTarget', 'coolTarget'].includes(target.role);
  const fine = canStep(target);
  if (!dense && dialTarget(target)) return <Climate target={target} current={current} mode={mode} aside={aside} />;
  const steps = fine ? (target.max - target.min) / target.step : Infinity;
  const slide = canSlide(target) && (!fine || (!climate && target.role !== 'fridgeTarget' && steps > 30));
  const compact = !current?.stale && (climate || target.role === 'fridgeTarget') && current?.label === '현재 온도';
  const sampleFirst = dense || isThreshold(target);
  const readout = <div className={styles.center}>
    <span>{target.off ? '저장된 ' : ''}{target.label}</span>
    <Measurement cap={target} />
  </div>;
  return (
    <div className={styles.comparison} data-compact={dense} data-threshold={isThreshold(target)}>
      {sampleFirst && current && <Observation cap={current} compact={compact} />}
      {fine ? <Stepper cap={target}>{readout}</Stepper> : readout}
      {!sampleFirst && current && <Observation cap={current} compact={compact} />}
      {aside}
      {slide && <Range cap={target} />}
      <Notice cap={target} />
    </div>
  );
}

function Cover({ position, motion, dense }) {
  const percent = (position.cluster ?? position.matterCluster) === 'WindowCovering' &&
    position.unit === '%' && Number.isFinite(position.value)
    ? Math.max(0, Math.min(100, position.value)) : null;
  return (
    <div className={styles.center}>
      {!dense && percent != null && <div className={styles.curtain} aria-hidden="true" style={{ '--opening': percent + '%' }} />}
      <span>{position.label}</span>
      <Measurement cap={position} />
      {motion && !motion.stale && <strong className={styles.status} aria-live="polite">{motion.value === '정지' ? '멈춤' : display(motion)}</strong>}
      <Notice cap={position} />
      {motion && <Notice cap={motion} />}
    </div>
  );
}

const processActions = new Map([
  ['정지', ['start']],
  ['세탁 중', ['pause', 'stop']],
  ['작동 중', ['pause', 'stop']],
  ['일시 정지', ['resume', 'stop']],
]);

function Commands({ actions, media, playback, state, alarmActive, correcting, stationary }) {
  const playing = !playback?.stale && playback?.value === '재생 중';
  const swap = media && (playback?.stale || ['재생 중', '일시 정지', '정지'].includes(playback?.value))
    && actions.filter(cap => cap.action === 'play').length === 1
    && actions.filter(cap => cap.action === 'pause').length === 1;
  const transitions = processActions.get(state?.stale ? '정지' : state?.value);
  const visible = actions.filter(({ action }) => {
    if (action === 'reset' && alarmActive === false) return false;
    if (transitions && ['start', 'pause', 'resume', 'stop'].includes(action)) return transitions.includes(action);
    return !swap || action !== (playing ? 'play' : 'pause');
  });
  if (!visible.length && !actions.some(cap => cap.feedback?.message)) return null;
  const reasons = new Map();
  for (const cap of visible) {
    if (!cap.reason || cap.offline || cap.sharedReason) continue;
    if ((correcting && cap.action === 'start') || stationary) continue;
    const labels = reasons.get(cap.reason) ?? [];
    reasons.set(cap.reason, [...labels, cap.label]);
  }
  const cover = actions.some(cap => cap.action === 'open' || cap.action === 'close');
  const order = media ? ['previous', 'play', 'pause', 'next', 'stop']
    : cover ? ['open', 'stop', 'close'] : ['start', 'pause', 'resume', 'stop'];
  const rank = cap => order.includes(cap.action) ? order.indexOf(cap.action) : order.length;
  if (media || cover || state) visible.sort((a, b) => rank(a) - rank(b));
  const lead = visible.filter(cap => ['start', 'pause', 'resume'].includes(cap.action));
  return (
    <div className={styles.commands} data-media={media} data-process={!!state} data-count={visible.length}>
      {visible.map(cap => {
        const Icon = actionIcons.get(cap.action);
        const primary = media && ['play', 'pause'].includes(cap.action);
        return (
          <button type="button" key={swap && primary ? 'transport'
            : state && lead.length === 1 && cap === lead[0] ? 'transition' : 'command-' + cap.id}
            className={styles.command} data-action={cap.action} disabled={!!cap.reason}
            aria-label={cap.accessibleName} aria-description={cap.reason || undefined}
            title={cap.reason || cap.label} onClick={cap.run}>
            {Icon && <span><Icon aria-hidden="true" size={21} /></span>}
            {cap.label}
          </button>
        );
      })}
      {[...reasons].map(([reason, labels]) => (
        <div className={styles.reason} key={reason}>{labels.length === 1 && !cover && !media ? labels[0] + ' · ' : ''}{reason}</div>
      ))}
      {actions.map(cap => cap.feedback && <Notice key={cap.id} cap={{ ...cap, reason: '' }} />)}
    </div>
  );
}

function Headline({ cap, context }) {
  const Icon = metricIcons[cap.role] ?? (cap.unit === 'W' ? Zap : null);
  const alarm = cap.role === 'alarm' && cap.value === true && !cap.stale;
  const boolean = typeof cap.value === 'boolean';
  const text = display(cap);
  const redundant = boolean && !cap.stale && (
    cap.role === 'occupancy' && /^(재실|재실 감지)$/.test(cap.label) ||
    cap.role === 'door' && /^(문 열림|문 상태|개폐 상태)$/.test(cap.label));
  return <div className={styles.headline} data-alert={alarm} data-stale={cap.stale}>
    {Icon && <Icon size={38} strokeWidth={1.5} aria-hidden="true" />}
    {!redundant && <span>{cap.label}</span>}
    <ProductReadout className={styles.result} valueAs="strong" value={text} unit="" />
    <Notice cap={cap} />
    {context.length > 0 && <div className={styles.evidence}>
      {context.map(c => <Readout key={c.id} cap={c} />)}
    </div>}
  </div>;
}

function Metrics({ readings, passive, main, task }) {
  const lead = task.primaryIds?.length === 1 ? readings.find(c => c.id === task.primaryIds[0])
    : readings.length === 1 ? readings[0] : null;
  if (main && lead && !passive && !stateRoles.has(lead.role)) {
    return <Headline cap={lead} context={readings.filter(c => c !== lead)} />;
  }
  if (passive && readings.length === 1) {
    const cap = readings[0];
    return <div>
      <div className={styles.row}>
        <span className={styles.levelName}><span>{cap.label}</span><small>조회 전용</small></span>
        <strong>{display(cap)}</strong>
      </div>
      <Notice cap={cap} />
    </div>;
  }
  const multiple = readings.filter(c => stateRoles.has(c.role)).length > 1;
  const separate = multiple ? readings.filter(c => runField(c)) : [];
  const statuses = readings.filter(c => c.role !== 'alarm' && c.label !== c.id &&
    typeof c.value === 'string' && /상태$|\bstatus$/i.test(c.label));
  const status = readings.length >= 3 && statuses.length === 1 && !multiple ? statuses[0] : null;
  const visible = readings.filter(c => c !== status && !separate.includes(c));
  const prose = visible.some(c => typeof c.value === 'string' && display(c).length > 5);
  const showIcon = main && !prose;
  return (
    <>
      {status && <div className={styles.statusLine}><Readout cap={status} /></div>}
      <div className={styles.metrics} data-has-status={!!status} data-prose={prose}>
        {visible.map(cap => <Metric key={cap.id} cap={cap} showIcon={showIcon} />)}
      </div>
      {separate.map(c => <div key={c.id} className={styles.unassigned}>
        <Readout cap={c} />
        <span>어느 작업의 값인지 확인할 수 없습니다.</span>
      </div>)}
    </>
  );
}

function TaskBody({ task, alarmActive, main, dense, mixed, paired, circuit, compactChannels, aside, deferColors }) {
  const { pattern, items, primary, observation } = task;
  const unused = new Set(items);
  const take = cap => {
    if (!unused.delete(cap)) return null;
    return cap;
  };
  const find = (...roles) => items.find(cap => unused.has(cap) && roles.includes(cap.role));
  const takeInfo = (...roles) => take(items.find(cap => unused.has(cap) && cap.readOnly && roles.includes(cap.role)));
  const actions = items.filter(cap => cap.pattern === 'Action' && !cap.readOnly);
  actions.forEach(take);
  const media = pattern === 'media';
  const playback = media && takeInfo('playback');
  const state = pattern === 'operation' && takeInfo('operationState', 'washerState');
  const readings = state ? task.runIds.map(id => take(items.find(c => c.id === id && c.readOnly))).filter(Boolean) : [];
  const commands = actions.length > 0 && (
    <Commands actions={actions} media={media} playback={playback} state={state} alarmActive={alarmActive}
      correcting={items.some(cap => cap.attention && cap.pattern === 'State')}
      stationary={items.some(cap => cap.role === 'motion' && cap.value === '정지')} />
  );

  let hero, afterTransport;
  if (pattern === 'compare' && primary && ['Linear', 'Info'].includes(primary.pattern)) {
    const { mode, target, parallel } = comparisonFor(task);
    take(target);
    const current = observation?.pattern === 'Info' && take(observation);
    const other = find('coolTarget', 'heatTarget');
    if (other && parallel) {
      take(other);
      hero = <div className={styles.dual}>
        {current && <Observation cap={current} />}
        <Setting cap={target} />
        <Setting cap={other} />
      </div>;
    } else {
      hero = <Comparison target={target} current={current} mode={mode} dense={dense || target.off} aside={aside} />;
      if (mode?.readOnly && !mode.stale && !mode.off && !dense && !target.off && dialTarget(target)) {
        unused.delete(mode);
      } else if (mode && !mode.readOnly) {
        unused.delete(mode);
        hero = <>{hero}<Setting cap={mode} /></>;
      }
    }
  } else if (pattern === 'level' || media) {
    const level = media ? find('volume') : primary;
    const adjustment = level && unused.has(level) &&
      <Level cap={take(level)} colors={task.colors} compact={dense || mixed || media} paired={paired} aside={aside} />;
    if (playback) {
      hero = <Status cap={playback} />;
      afterTransport = adjustment;
    } else hero = adjustment;
  } else if (pattern === 'position') {
    const position = takeInfo('position');
    const motion = takeInfo('motion');
    hero = position ? <Cover position={position} motion={motion} dense={dense} /> : motion && <Status cap={motion} />;
  } else if (state) {
    const { focus, details } = processReadings(state, readings);
    const programs = [...unused].filter(c => c.role === 'program' && c.readOnly);
    const program = focus && programs.length === 1 && !programs[0].stale && !programs[0].off && take(programs[0]);
    hero = <ProcessStatus state={state} focus={focus} program={program} />;
    afterTransport = details.length > 0 && <div className={styles.processDetails}>
      {details.map(c => <Readout key={c.id} cap={c} />)}
    </div>;
  }

  const metrics = pattern === 'metrics' ? [...unused].filter(cap => cap.readOnly) : [];
  metrics.forEach(take);
  const settings = [...unused];
  const numeric = pattern === 'settings' && main && !task.support ? settings.filter(canSlide) : [];
  const extras = settings.map(cap => (
    <Setting key={cap.id} cap={cap} main={!dense && numeric.length === 1 && cap === numeric[0]} />
  ));
  const prepare = state && (state.stale || state.value === '정지');
  const before = media || pattern === 'position' || (state && !prepare);
  const commandSlot = commands && <div className={styles.slot} key="commands">{commands}</div>;
  return <>
    {hero}
    {task.colors && !deferColors && <LightColors colors={task.colors} circuit={circuit} compactChannels={compactChannels}
      standalone={pattern === 'lightColor'} />}
    {metrics.length > 0 && <Metrics readings={metrics} main={main} task={task} passive={task.placement === 'channel'} />}
    {before ? [commandSlot, ...extras] : [...extras, commandSlot]}
    {afterTransport}
    {readings.filter(c => c.stale).map(c => <Readout key={c.id} cap={c} />)}
  </>;
}

function TimerSetting({ cap }) {
  if (!canSlide(cap)) return <Setting cap={cap} />;
  return <div>
    <details className={styles.timer}>
      <summary>
        <span>{cap.off && !cap.stale ? '저장된 ' : ''}{cap.label}</span>
        <strong>{display(cap)}</strong>
        <ChevronDown size={17} aria-hidden="true" />
      </summary>
      {cap.exact ? <div className={styles.timerEditor}>
        <Range cap={cap} />
        <EditableValue cap={cap}><strong>{display(cap)}</strong></EditableValue>
      </div> : <Range cap={cap} />}
    </details>
    <Notice cap={cap} />
  </div>;
}

function GroupBody({ group, details = false }) {
  const { regions, mixed, paired, detailChannels } = arrange(group);
  const visible = regions.filter(region=>!!(group.separateDetails && region.trailing) === details);
  function renderRegion(region) {
    const { kind, tasks, disclosure, title, context } = region;
    const key = tasks[0].primaryId;
    // Adjacent switches and timers share a row rhythm, even if they are
    // distinct tasks. Measurements keep a separate column for their values.
    const switches = kind === 'controls' && tasks.every(t => t.items.length === 1 && t.items[0].pattern === 'Binary');
    const timer = kind === 'schedule' && (disclosure === 'timer' || tasks.every(t => t.items[0].control === 'duration'));
    let list;
    if (switches || timer) list = 'settings';
    if (!context && (region.secondaryReadings || kind === 'observations')) list = 'readings';
    if (kind === 'axes') return (
      <div className={styles.directions} data-long={tasks.some(t => t.items[0].label.length > 5)} key={key} role="group" aria-label={title}>
        <span>{title}</span>
        <div>{tasks.map(({primaryId, items}, i) =>
          <Toggle key={primaryId} cap={items[0]} direction={i === 0 ? 'horizontal' : 'vertical'} />
        )}</div>
      </div>
    );
    const rows = tasks.map(task => {
      const main = task.priority === 'primary';
      return <div key={task.primaryId} className={styles.task} data-pattern={task.pattern}
        data-kind={kind} data-list={list} data-secondary-readings={region.secondaryReadings} data-main={main} data-support={task.support} data-context={context}
        data-placement={task.placement ?? (region.reason === 'related-duration' ? region.reason : undefined)} data-mixed={mixed}>
        {disclosure === 'timer' ? <TimerSetting cap={task.items[0]} /> :
          <TaskBody task={task} alarmActive={group.alarmActive} main={main} circuit={group.parallelLevel}
            deferColors={detailChannels.includes(task)}
            compactChannels={group.compactChannels} aside={region.aside && <Ambient cap={region.aside} />}
            dense={task.compact ?? group.compact} mixed={mixed} paired={paired && main} />}
      </div>;
    });
    if (disclosure && disclosure !== 'timer') return (
      <details className={styles.more} key={key}>
        <summary>{kind === 'history' ? '사용 기록' : '관리 정보'} · {region.count}개</summary>
        <div className={styles.region}>{rows}</div>
      </details>
    );
    if (rows.length === 1) return rows[0];
    return <div className={styles.region} key={key} data-kind={kind} data-list={list} data-context={context}>{rows}</div>;
  }
  const note = group.shared.map(message =>
    <div key={message} className={styles.shared} role="status">{message}</div>);
  return <>
    {!details && group.off && note}
    {details && detailChannels.map(task=>
      <LightColors key={task.primaryId} colors={task.colors} circuit />)}
    <div className={styles.tasks} data-layout={group.layout} data-paired={paired}>{visible.map(renderRegion)}</div>
    {!details && !group.off && note}
  </>;
}

export default function DevicePanel(props) {
  const { spec, onChange, onAction } = props;
  const panel = useRef(null);
  const screen = usePanelPlan(panel,props);
  const { sections, offline, room } = derivePanelState({ ...props, screen });
  for (const section of sections) {
    for (const cap of [...section.items, section.power].filter(Boolean)) {
      cap.choices = optionsOf(cap);
      cap.change = next => {
        if (!cap.readOnly && !cap.reason && next !== cap.value) onChange(cap.id, next);
      };
      cap.run = () => {
        if (!cap.readOnly && !cap.reason) onAction(cap.id);
      };
    }
  }
  const comparison = planReadingComparison(sections);
  const missing = Array.isArray(spec.sources) ? spec.sources.flatMap(source => {
    const entries = Array.isArray(source?.coverage) ? source.coverage.filter(c => c?.status === 'unsupported') : [];
    if (!entries.length) return [];
    return [{ label: source.cluster === 'ColorControl' ? '조명 색상' : String(source.cluster ?? '기기'),
      items: entries.map(c => c.command || c.field).filter(Boolean).join(', ') }];
  }) : [];
  const power = sections.length === 1 ? sections[0].power : null;
  const alerts = sections.filter(s => s.alarmActive || s.items.some(c => c.attention && c.value === '오류'));
  return (
    <ProductScope className={styles.scope}>
      <div ref={panel} className={styles.screen} lang="ko" data-offline={offline}>
        <div className={styles.header}>
          <div>
            {room && !spec.device.startsWith(room + ' ') && <span>{room}</span>}
            <h2>{spec.device}</h2>
          </div>
        </div>
        {power && <Toggle cap={power} />}
        {offline && <div className={styles.offline} role="status"><WifiOff size={18} aria-hidden="true" />연결 끊김 · 마지막 상태</div>}
        {sections.length > 2 && alerts.length > 0 && <div className={styles.overview}>
          <span role="alert">확인 필요 · {alerts.map(s => s.label).join(', ')}</span>
        </div>}
        {missing.length > 0 &&
          <details className={styles.missing}>
            <summary>일부 기능을 이 화면에서 사용할 수 없습니다</summary>
            {missing.map(({label,items},i) => <p key={i}>{label} · {items}</p>)}
          </details>}
        {comparison ? <ReadingComparison sections={sections} plan={comparison} Measurement={Measurement}
          Notice={Notice} display={display} /> : <div className={styles.groups}>
          {sections.map(group => {
            const localPower = group.power !== power && group.power;
            if (!group.tasks.length && !localPower) return null;
            if (group.columns && !group.items.some(c => c.attention)) return (
              <div role="group" className={styles.readingRow} aria-label={group.label} key={group.id}>
                <h3>{group.label}</h3>
                {group.columns.map(id => <Metric key={id} cap={group.items.find(c => c.id === id)} />)}
              </div>
            );
            return (
              <div role="group" className={styles.panel} data-single={sections.length === 1 && !group.label} data-layout={group.layout} data-compact={group.compact} data-inline={!!group.inline} data-circuit={group.parallelLevel} data-signal={group.groupedSignal}
                data-off={group.off} data-summary={group.repeatedReadings && sections.length > 1} data-parallel={group.parallelProcess}
                aria-label={group.label || spec.device} key={group.id}>
                {(group.label || localPower) && <div className={styles.row}>
                  {group.label && <div>
                    <h3>{group.label}</h3>
                    {group.inline && <div className={styles.inlineReading} data-stale={group.items[0].stale}>
                      <span>{group.items[0].label}</span>
                      <Measurement cap={group.items[0]} />
                    </div>}
                  </div>}
                  {localPower && <Toggle cap={localPower} local />}
                </div>}
                {!group.inline && group.tasks.length > 0 && <GroupBody group={group} />}
              </div>
            );
          })}
        </div>}
        {!comparison && sections.filter(s=>s.separateDetails).map(group=>
          <section key={group.id} className={styles.zoneDetails} data-circuit={group.parallelLevel} aria-label={group.label+' 부가 기능'}>
            <h3>{group.label}</h3>
            <GroupBody group={group} details />
          </section>)}
      </div>
    </ProductScope>
  );
}

function isPower(cap) {
  return cap.role === 'power' && cap.pattern === 'Binary' && !cap.readOnly && typeof cap.value === 'boolean';
}
