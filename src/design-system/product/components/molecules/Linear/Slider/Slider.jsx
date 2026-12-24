import React, { useState, useRef } from 'react';
import SliderTrack from '../../../atoms/SliderTrack/SliderTrack.jsx';
import SliderThumb from '../../../atoms/SliderThumb/SliderThumb.jsx';
import styles from './Slider.module.css';
import { clampValue, keyboardValue } from '../../../../utils/range.js';

/**
 * Linear Slider Molecule
 * 
 * Combines SliderTrack and SliderThumb to provide a draggable slider.
 * Supports continuous and step-based values.
 * 
 * Props:
 * - value: number (Current value)
 * - min: number (Minimum value)
 * - max: number (Maximum value)
 * - step: number (Optional, step increment. If provided, acts as Step Slider)
 * - onChange: function (Callback with new value)
 */
const Slider = ({ 
  value, 
  min = 0, 
  max = 100, 
  step, 
  onChange,
  className = '',
  showLabels = true,
  disabled = false,
  'aria-label': ariaLabel = 'Value'
}) => {
  const [isActive, setIsActive] = useState(false);
  const trackRef = useRef(null);

  const currentValue = clampValue(value, min, max);
  const percentage = max > min ? ((currentValue - min) / (max - min)) * 100 : 0;
  const validStep = Number.isFinite(step) && step > 0;
  // Dense ranges should not create thousands of overlapping tick labels.
  const tickCount = validStep ? Math.floor((max - min) / step) + 1 : 0;
  const showTicks = tickCount > 0 && tickCount <= 21;
  const pointerId = useRef(null);

  const handleInteract = (clientX) => {
    if (disabled || !trackRef.current || max <= min) return;
    const rect = trackRef.current.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min((clientX - rect.left) / rect.width, 1));
    onChange?.(clampValue(min + ratio * (max - min), min, max, step));
  };

  const handlePointerDown = (event) => {
    if (disabled || !event.isPrimary || event.button !== 0) return;
    pointerId.current = event.pointerId;
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsActive(true);
    handleInteract(event.clientX);
  };
  const handlePointerEnd = (event) => {
    if (pointerId.current !== event.pointerId) return;
    pointerId.current = null;
    setIsActive(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const handleKeyDown = (event) => {
    if (disabled) return;
    const next = keyboardValue(event.key, currentValue, min, max, step);
    if (next !== null) {
      event.preventDefault();
      onChange?.(next);
    }
  };

  return (
    <div 
      className={`${styles.container} ${disabled ? styles.disabled : ''} ${className}`}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={currentValue}
      aria-disabled={disabled}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={(event) => { if (pointerId.current === event.pointerId) handleInteract(event.clientX); }}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
    >
      <SliderTrack ref={trackRef}>
        <div 
          className={styles.fill} 
          style={{ width: `${percentage}%` }} 
        />
        
        {/* Render Step Ticks */}
        {showTicks && (
          <div className={styles.ticks}>
            {Array.from({ length: tickCount }).map((_, i) => {
              const tickValue = min + (i * step);
              if (tickValue > max) return null; // Safety check
              const tickPercent = ((tickValue - min) / (max - min)) * 100;
              
              // Tick is active if it's within the filled range
              const isTickFilled = tickPercent <= percentage;
              
              // Label is active ONLY if it matches the current value
              const isLabelActive = Math.abs(tickValue - value) < 0.001;

              // Check if first or last
              const isFirst = i === 0;
              const isLast = i === Math.floor((max - min) / step);
              const hideTickDot = isFirst || isLast;
              
              return (
                <React.Fragment key={tickValue}>
                  {/* Internal Tick - Shows fill progress. Hidden for first/last. */}
                  {!hideTickDot && (
                    <div 
                      className={`${styles.tick} ${isTickFilled ? styles.active : ''}`}
                      style={{ left: `${tickPercent}%` }}
                    />
                  )}
                  {/* Step Label (Number) - Highlights strictly current value */}
                  {showLabels && <span
                    className={`${styles.label} ${isLabelActive ? styles.active : ''}`}
                    style={{ left: `${tickPercent}%` }}
                  >
                    {tickValue}
                  </span>}
                </React.Fragment>
              );
            })}
          </div>
        )}

        <SliderThumb 
          isActive={isActive}
          style={{ left: `${percentage}%` }}
        />
      </SliderTrack>
    </div>
  );
};

export default Slider;
