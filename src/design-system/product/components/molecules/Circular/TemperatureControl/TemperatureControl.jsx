import { useId } from 'react';
import { Minus, Plus } from 'iconoir-react';
import { clampValue } from '../../../../utils/range.js';
import { stepRange } from '../../Linear/AdaptiveLightSlider/stepRange.js';
import IndicatorDot from '../../../atoms/IndicatorDot/IndicatorDot.jsx';
import CircularGauge from '../Gauge/CircularGauge.jsx';
import Readout from '../../Display/Readout/Readout.jsx';
import { Action } from '../../Binary/index.js';
import styles from './TemperatureControl.module.css';

// Keep the original gauge coordinate system. SVG and indicators scale together.
const size = 300;
const center = size / 2;
const strokeWidth = 24;
const radius = center - strokeWidth / 2;
const startAngle = 135;
const totalAngle = 270;
const trackLength = 2 * Math.PI * radius * totalAngle / 360;

function indicatorPosition(fraction) {
  const angle = (startAngle + fraction * totalAngle) * Math.PI / 180;
  return {
    left: `${50 + 100 * radius / size * Math.cos(angle)}%`,
    top: `${50 + 100 * radius / size * Math.sin(angle)}%`,
  };
}

export default function TemperatureControl({
  targetTemp, currentTemp, onChange, min = 18, max = 30, step = 1, disabled = false,
  label = '설정 온도', unit = '°',
  increaseLabel = 'Increase temperature', decreaseLabel = 'Decrease temperature',
  gradientColors, gradientId = 'tempGradient',
}) {
  const id = useId();
  const validRange = Number.isFinite(min) && Number.isFinite(max) &&
    Number.isFinite(max - min) && max > min;
  const hasTarget = Number.isFinite(targetTemp);
  const canAdjust = validRange && hasTarget && Number.isFinite(step) && step > 0 &&
    !disabled && typeof onChange === 'function';
  const position = temp => (clampValue(temp, min, max) - min) / (max - min);
  const target = validRange && hasTarget ? position(targetTemp) : null;
  const current = validRange && Number.isFinite(currentTemp) ? position(currentTemp) : null;
  const compare = current !== null && target !== null;
  // Reserve the widest reachable number, including a possible sign and
  // fractional part. The controls must not jump as a digit appears.
  const digits = Math.max(...[min, max, step, targetTemp].filter(Number.isFinite)
    .map(n => String(n).split('.')[1]?.length ?? 0));
  const integer = Math.max(...[min, max, targetTemp].filter(Number.isFinite)
    .map(n => String(Math.trunc(Math.abs(n))).length));
  const width = integer + (min < 0 ? 1 : 0) + (digits ? digits + 0.5 : 0);
  const layout = width > 4 || unit.length > 2 || label?.length > 9 ? 'stack'
    : width > 2 ? 'fraction' : 'short';

  const range = stepRange(min, max, step);
  function adjust(increase) {
    const next = range.keyValue(increase ? 'ArrowUp' : 'ArrowDown', targetTemp);
    const blocked = !canAdjust || (increase ? targetTemp >= max : targetTemp <= min) || next === targetTemp;
    return (
      <Action
        type="button"
        disabled={blocked}
        aria-label={increase ? increaseLabel : decreaseLabel}
        aria-describedby={id}
        aria-pressed={undefined}
        onClick={() => { if (!blocked) onChange(next); }}
        icon={increase ? <Plus width={24} height={24} /> : <Minus width={24} height={24} />}
      />
    );
  }

  return (
    <div className={styles.container} role="group" aria-label={label || undefined} aria-disabled={!canAdjust}>
      <div className={styles.gauge} aria-hidden="true">
        <CircularGauge
          size={size}
          radius={radius}
          center={center}
          strokeWidth={strokeWidth}
          startAngle={startAngle}
          totalAngle={totalAngle}
          circumference={2 * Math.PI * radius}
          segmentLength={compare ? Math.abs(target - current) * trackLength : 0}
          offsetLength={compare ? Math.min(target, current) * trackLength : 0}
          gradientColors={gradientColors}
          gradientId={`${gradientId}-${id}`}
        />
        {current !== null && (
          <div className={styles.indicatorWrapper} style={indicatorPosition(current)}>
            <IndicatorDot variant="current" />
          </div>
        )}
        {target !== null && (
          <div className={styles.indicatorWrapper} style={indicatorPosition(target)}>
            <IndicatorDot variant="target" />
          </div>
        )}
      </div>

      <div className={styles.controls} data-layout={layout}>
        {adjust(false)}
        <div className={styles.readout} id={id} aria-live="polite" aria-atomic="true">
          <Readout value={hasTarget ? String(targetTemp) : '—'} valueAs="strong"
            unit={hasTarget && unit ? <small>{unit}</small> : ''} label={label} />
        </div>
        {adjust(true)}
      </div>
    </div>
  );
}
