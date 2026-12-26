import { useId, useMemo, useState } from 'react';
import { ChevronDown, Sun, Volume2 } from 'lucide-react';
import Chip from '../../design-system/product/components/atoms/Chip/Chip.jsx';
import AdaptiveLightSlider from '../../design-system/product/components/molecules/Linear/AdaptiveLightSlider/AdaptiveLightSliderNew.jsx';
import ColorTemperatureSlider from '../../design-system/product/components/molecules/Linear/ColorTemperatureSlider/ColorTemperatureSlider.jsx';
import { dimRgb, getVisualColorFromTemp, tintFromHue } from '../../design-system/product/utils/light.js';
import { colorLevels, currentLightValue, lightChannels } from './lightPresentation.js';
import { colorModes } from './matter.js';
import { canSlide } from './productPresentation.js';
import { outsideRange } from './taskFacts.js';
import styles from './DevicePanel.module.css';
import light from './LightControls.module.css';

const [hueMode, , temperatureMode] = colorModes;

function lightColor(colors) {
  const { active: mode } = lightChannels(colors);
  const value = role => colors.find(c => c.role === role && currentLightValue(c))?.value;
  if (mode === hueMode) {
    const hue = value('hue'), saturation = value('saturation');
    if (Number.isFinite(hue) && Number.isFinite(saturation)) return tintFromHue(hue, saturation);
  }
  if (mode === temperatureMode || colors.every(c => c.role === 'colorTemperature')) {
    const white = value('colorTemperature');
    if (Number.isFinite(white)) return getVisualColorFromTemp(white);
  }
}

// A live power report can disable the focused native input. Keep keyboard
// navigation at the same reading without making a blocked control operable.
function keepChannelFocus(event) {
  if (event.target.disabled && !event.relatedTarget) {
    event.currentTarget.focus({ preventScroll:true });
  }
}

export default function createLightControls(components) {
  const { EditableValue, Measurement, Notice, Readout, Range, Setting, display } = components;
  function LightRange({ cap, color, hue, vertical = false, aside, tabs, status, circuit }) {
    const [draft, setDraft] = useState(null);
    const values = useMemo(() => colorLevels(cap), [cap]);
    const shown = cap.reason ? cap : { ...cap, value: draft?.id === cap.id ? draft.value : cap.value };
    const props = {
      value: cap.value, min: cap.min, max: cap.max, step: cap.step, values,
      'aria-label': cap.accessibleName, 'aria-valuetext': display(shown), 'aria-description': status || undefined,
      disabled: !!cap.reason,
      onChange: value => setDraft({id:cap.id, value}), onCancel: () => setDraft(null),
      onCommit: value => { setDraft(null); cap.change(value); },
    };
    const label = (cap.off && !cap.stale ? '저장된 ' : '') + cap.label;
    const group = {
      role:'group', 'aria-label':cap.accessibleName, tabIndex:-1, onBlurCapture:keepChannelFocus,
    };
    if (vertical) return <div {...group} className={`${styles.light} ${light.card}`} data-off={cap.off}>
      <div className={`${styles.row} ${light.header}`}>
        <div className={`${styles.lightValue} ${light.primary}`}>
          <EditableValue cap={cap}><Measurement cap={shown} /></EditableValue><span>{label}</span>
        </div>
        {aside && <div className={light.aside}>{aside}</div>}
      </div>
      <div className={`${styles.lightAxis} ${light.axis}`}>
        <span>밝게</span>
        <AdaptiveLightSlider {...props} activeColor={color} inactiveColor={color ? dimRgb(color, 0.7) : undefined} />
        <span>어둡게</span>
      </div>
      <Notice cap={cap} />
    </div>;

    const editable = canSlide(cap);
    return <div {...group} className={`${styles.colorTrack} ${light.track}`} data-kind={cap.role} data-tabs={!!tabs}
      data-neutral={cap.role === 'saturation' && !Number.isFinite(hue)}
      style={{ '--hue': Number.isFinite(hue) ? hue+'deg' : undefined }}>
      <div className={`${styles.row} ${light.heading}`}>
        {circuit && !tabs ? <EditableValue key={cap.id} cap={cap}>
          <span className={light.channelReading}>
            <span>{cap.label}{status && ' · ' + status}</span>
            <Measurement cap={shown} />
          </span>
        </EditableValue> : <>
          {tabs || <span>{cap.label}</span>}
          <div className={light.value}>
            {status && <small>{status}</small>}
            <EditableValue key={cap.id} cap={cap}><strong>{display(shown)}</strong></EditableValue>
          </div>
        </>}
      </div>
      {editable && <ColorTemperatureSlider key={cap.id} {...props} />}
      <Notice cap={cap} />
    </div>;
  }

  function ModeLabel({ mode, active }) {
    if (active) return <>적용 · {display(mode)}</>;
    if (mode?.off && !mode.stale) return <>저장 모드 · {display(mode)}</>;
    return <>적용 미확인{mode?.value != null && ' · ' + display(mode)}</>;
  }

  function ChannelNotice({ cap }) {
    if (!cap.feedback?.message && !outsideRange(cap, cap.value) &&
      !(cap.reason && !cap.sharedReason && !cap.offline)) return null;
    return <div className={light.notice}>
      <strong>{cap.label}</strong>
      <Notice cap={cap} />
    </div>;
  }

  function ColorSummary({ channels }) {
    const { mode, active, white, rgb, needsMode, valueLabel } = channels;
    return <span className={light.summary}>
      {needsMode && <span><ModeLabel mode={mode} active={active} /></span>}
      {[white, rgb].map(group => group.length > 0 && <span key={group[0].id}>
        {group.map((cap, index) => {
          const status = valueLabel(cap);
          const repeated = index > 0 && status === valueLabel(group[index - 1]);
          return <span key={cap.id}>
            {index > 0 && ' · '}{!repeated && status && status + ' '}{cap.label} <strong>{display(cap)}</strong>
          </span>;
        })}
      </span>)}
    </span>;
  }

  function LightColors({ colors, standalone = false, circuit, compactChannels = false }) {
    const channels = lightChannels(colors);
    const { mode, active, white, rgb, both, needsMode, valueLabel } = channels;
    // Initialize once. Power reports and mode changes must not switch editors.
    const [editColor, setEditColor] = useState(active === hueMode);
    const [expanded, setExpanded] = useState(false);
    const editorId = useId();
    const color = both ? editColor : !white.length;
    const controls = color ? rgb : white;
    const hue = rgb.find(c => c.role === 'hue' && currentLightValue(c))?.value;
    const hidden = color ? white : rgb;
    const tabs = both && <div role="group" className={`${styles.chips} ${light.tabs}`} aria-label="조절할 색 선택">
      <Chip label={white[0].label} variant="translucent" className={styles.choice}
        active={!color} onClick={() => setEditColor(false)} />
      <Chip label={rgb[0].label} variant="translucent" className={styles.choice}
        active={color} onClick={() => setEditColor(true)} />
    </div>;
    if (!controls.length) return mode && (standalone
      ? <Readout cap={mode.off && !mode.stale ? {...mode, label:'저장된 색상 모드'} : mode} />
      : <Notice cap={mode} />);

    const collapsed = compactChannels && !expanded;
    const editingApplied = active && active === (color ? hueMode : temperatureMode);
    const editor = <>
      {(needsMode || both && !editingApplied) && <div className={light.context}>
        <span><ModeLabel mode={mode} active={active} /></span>
        {both && <strong>편집 · {controls.map(cap => cap.label).join('·')}</strong>}
      </div>}
      {controls.map((cap, i) =>
        // Keep the chip group focused, but give each slider and dialog its own identity.
        <LightRange key={i} cap={cap} hue={hue} circuit={circuit} tabs={i === 0 && tabs} status={valueLabel(cap)} />
      )}
    </>;
    return <div className={`${styles.colors} ${light.channels}`}>
      {compactChannels ? <>
        <button type="button" className={light.disclosure} aria-expanded={expanded}
          aria-controls={editorId} onClick={() => setExpanded(open => !open)}>
          {collapsed ? <><span className={light.srOnly}>색 조절 </span><ColorSummary channels={channels} /></> : '색 조절'}
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        <div id={editorId} className={light.editor} hidden={collapsed}>{!collapsed && editor}</div>
      </> : editor}
      {mode && <Notice cap={mode} />}
      {(collapsed ? channels.controls : hidden).map(cap => <ChannelNotice key={cap.id} cap={cap} />)}
    </div>;
  }

  function Level({ cap, compact, paired, colors = [], aside }) {
    const mode = colors.length === 1 && colors[0].role === 'colorMode' && colors[0];
    const badge = mode && <span className={styles.modeBadge}>
      <ModeLabel mode={mode} active={lightChannels(colors).active} />
    </span>;
    const slide = canSlide(cap);
    if (cap.role === 'brightness' && slide && !compact && !paired) {
      return <LightRange cap={cap} vertical color={currentLightValue(cap) ? lightColor(colors) : undefined}
        aside={badge ? <>{aside}{badge}</> : aside} />;
    }
    if (!cap.readOnly && !slide) return <><Setting cap={cap} />{badge}{aside}</>;
    const name = <span className={`${styles.levelName} ${light.name}`}>
      {paired && (cap.role === 'volume' ? <Volume2 aria-hidden="true" size={19}/> :
        cap.role === 'brightness' ? <Sun aria-hidden="true" size={19}/> : null)}
      <span>{cap.off && !cap.stale ? '저장된 ' : ''}{cap.label}</span>
      {cap.readOnly && <small>조회 전용</small>}
      {badge}
    </span>;
    if (paired && slide) return (
      <div className={styles.channel}>
        {name}
        <EditableValue cap={cap}><Measurement cap={cap} /></EditableValue>
        <Range cap={cap} vertical />
        <Notice cap={cap} />
        {aside}
      </div>
    );
    const vertical = slide && !compact && ['brightness', 'volume'].includes(cap.role);
    return (
      <div className={styles.stack}>
        <div className={vertical ? styles.pair : styles.slot}>
          <div className={vertical ? styles.stack : styles.row}>
            {name}
            <EditableValue cap={cap}><Measurement cap={cap} /></EditableValue>
          </div>
          {vertical && <Range cap={cap} vertical />}
        </div>
        {!vertical && slide && <Range cap={cap} />}
        <Notice cap={cap} />
        {aside}
      </div>
    );
  }

  return { Level, LightColors };
}
