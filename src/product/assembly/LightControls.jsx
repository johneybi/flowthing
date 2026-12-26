import { useMemo, useState } from 'react';
import { Sun, Volume2 } from 'lucide-react';
import Chip from '../../design-system/product/components/atoms/Chip/Chip.jsx';
import AdaptiveLightSlider from '../../design-system/product/components/molecules/Linear/AdaptiveLightSlider/AdaptiveLightSliderNew.jsx';
import ColorTemperatureSlider from '../../design-system/product/components/molecules/Linear/ColorTemperatureSlider/ColorTemperatureSlider.jsx';
import { dimRgb, getVisualColorFromTemp, tintFromHue } from '../../design-system/product/utils/light.js';
import { colorLevels } from './lightPresentation.js';
import { colorModes } from './matter.js';
import { canSlide } from './productPresentation.js';
import { outsideRange } from './taskFacts.js';
import styles from './DevicePanel.module.css';
import light from './LightControls.module.css';

const [hueMode, , temperatureMode] = colorModes;

function current(cap) {
  return cap && !cap.stale && !cap.off && !cap.offline && !outsideRange(cap, cap.value);
}

function activeMode(mode) {
  return current(mode) && colorModes.includes(mode.value) ? mode.value : null;
}

function lightColor(colors) {
  const mode = activeMode(colors.find(c => c.role === 'colorMode'));
  const value = role => colors.find(c => c.role === role && current(c))?.value;
  if (mode === hueMode) {
    const hue = value('hue'), saturation = value('saturation');
    if (Number.isFinite(hue) && Number.isFinite(saturation)) return tintFromHue(hue, saturation);
  }
  if (mode === temperatureMode || colors.every(c => c.role === 'colorTemperature')) {
    const white = value('colorTemperature');
    if (Number.isFinite(white)) return getVisualColorFromTemp(white);
  }
}

export default function createLightControls(components) {
  const { EditableValue, Measurement, Notice, Readout, Range, Setting, display } = components;
  function LightRange({ cap, color, hue, vertical = false, badge, tabs, saved, circuit }) {
    const [draft, setDraft] = useState(null);
    const values = useMemo(() => colorLevels(cap), [cap]);
    const shown = cap.reason ? cap : { ...cap, value: draft?.id === cap.id ? draft.value : cap.value };
    const props = {
      value: cap.value, min: cap.min, max: cap.max, step: cap.step, values,
      'aria-label': cap.accessibleName, 'aria-valuetext': display(shown), disabled: !!cap.reason,
      onChange: value => setDraft({id:cap.id, value}), onCancel: () => setDraft(null),
      onCommit: value => { setDraft(null); cap.change(value); },
    };
    const label = (cap.off && !cap.stale ? '저장된 ' : '') + cap.label;
    if (vertical) return <div className={`${styles.light} ${light.card}`} data-off={cap.off}>
      <div className={`${styles.row} ${light.header}`}>
        <div className={styles.lightValue}>
          <EditableValue cap={cap}><Measurement cap={shown} /></EditableValue><span>{label}</span>
        </div>
        {badge}
      </div>
      <div className={`${styles.lightAxis} ${light.axis}`}>
        <span>밝게</span>
        <AdaptiveLightSlider {...props} activeColor={color} inactiveColor={color ? dimRgb(color, 0.7) : undefined} />
        <span>어둡게</span>
      </div>
      <Notice cap={cap} />
    </div>;

    const editable = canSlide(cap);
    return <div className={`${styles.colorTrack} ${light.track}`} data-kind={cap.role} data-tabs={!!tabs}
      data-neutral={cap.role === 'saturation' && !Number.isFinite(hue)}
      style={{ '--hue': Number.isFinite(hue) ? hue+'deg' : undefined }}>
      <div className={`${styles.row} ${light.heading}`}>
        {circuit && !tabs ? <EditableValue key={cap.id} cap={cap}>
          <span className={light.channelReading}>
            <span>{cap.label}{saved && ' · ' + saved}</span>
            <Measurement cap={shown} />
          </span>
        </EditableValue> : <>
          {tabs || <span>{cap.label}</span>}
          <div className={light.value}>
            {saved && <small>{saved}</small>}
            <EditableValue key={cap.id} cap={cap}><strong>{display(shown)}</strong></EditableValue>
          </div>
        </>}
      </div>
      {editable && <ColorTemperatureSlider key={cap.id} {...props} />}
      <Notice cap={cap} />
    </div>;
  }

  function LightColors({ colors, standalone = false, circuit }) {
    const mode = colors.find(c => c.role === 'colorMode');
    const active = activeMode(mode);
    const white = colors.filter(c => c.role === 'colorTemperature');
    const rgb = ['hue', 'saturation'].flatMap(role => colors.filter(c => c.role === role));
    const both = white.length > 0 && rgb.length > 0;
    // Choosing an editor never selects a device mode or changes the brightness tint.
    const [editColor, setEditColor] = useState(active === hueMode);
    const color = both ? editColor : !white.length;
    const controls = color ? rgb : white;
    const hue = rgb.find(c => c.role === 'hue' && current(c))?.value;
    const hidden = color ? white : rgb;
    const inactive = active && active !== (color ? hueMode : temperatureMode);
    const tabs = both && <div role="group" className={`${styles.chips} ${light.tabs}`} aria-label="조절할 색 선택">
      <Chip label={white[0].label} variant="translucent" className={styles.choice}
        active={!color} onClick={() => setEditColor(false)} />
      <Chip label={rgb[0].label} variant="translucent" className={styles.choice}
        active={color} onClick={() => setEditColor(true)} />
    </div>;
    if (!controls.length && !standalone) return mode && <Notice cap={mode} />;
    return <div className={`${styles.colors} ${light.channels}`}>
      {standalone && mode && <Readout cap={mode.off && !mode.stale ? {...mode, label:'저장된 색상 모드'} : mode} />}
      {!standalone && mode && <Notice cap={mode} />}
      {controls.map((cap, i) => {
        const saved = cap.stale || cap.value == null ? null :
          cap.off || inactive ? '저장값' : both && !active ? '설정값' : null;
        // Keep the chip group focused, but give each slider and dialog its own identity.
        return <LightRange key={i} cap={cap} hue={hue} circuit={circuit} tabs={i === 0 && tabs} saved={saved} />;
      })}
      {hidden.filter(cap => cap.feedback?.message || cap.reason || outsideRange(cap, cap.value))
        .map(cap => <Notice key={cap.id} cap={cap} />)}
    </div>;
  }

  function Level({ cap, compact, paired, colors = [] }) {
    const mode = colors.find(c => c.role === 'colorMode');
    const active = activeMode(mode);
    const badge = mode && <span className={styles.modeBadge}>
      {active ? '현재' : mode.off && !mode.stale ? '저장된 색상 모드' : mode.label} · {display(mode)}
    </span>;
    const slide = canSlide(cap);
    if (cap.role === 'brightness' && slide && !compact && !paired) {
      return <LightRange cap={cap} vertical color={current(cap) ? lightColor(colors) : undefined} badge={badge} />;
    }
    if (!cap.readOnly && !slide) return <><Setting cap={cap} />{badge}</>;
    const name = <span className={`${styles.levelName} ${light.name}`}>
      {cap.role === 'volume' ? <Volume2 aria-hidden="true" size={19}/> :
        cap.role === 'brightness' ? <Sun aria-hidden="true" size={19}/> : null}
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
      </div>
    );
  }

  return { Level, LightColors };
}
