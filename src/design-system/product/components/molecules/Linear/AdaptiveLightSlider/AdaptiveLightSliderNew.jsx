import { HalfMoon, SunLight } from 'iconoir-react';
import SliderThumb from '../../../atoms/SliderThumb/SliderThumb.jsx';
import useSlider from './useSlider.js';
import './AdaptiveLightSliderNew.css';

export default function AdaptiveLightSlider({
  min = 0, max = 100, step = 1,
  activeColor = 'rgb(255, 245, 225)',
  inactiveColor = 'rgb(220, 215, 210)',
  'aria-label': label = 'Brightness',
  ...props
}) {
  const { fraction, thumb, inputProps } = useSlider({
    ...props, min, max, step, defaultValue: min, vertical: true, 'aria-label': label,
  });

  // Original glow and icon stops in the 150-unit thumb travel.
  const light = fraction * 150;
  const moon = Math.max(0, 1 - light / 3);
  const glow = light < 1 ? light / 2
    : light < 8 ? 0.5 + (light - 1) * 0.3 / 7
    : 0.8 + (light - 8) * 0.2 / 142;
  const style = {
    '--light-active': activeColor,
    '--light-inactive': inactiveColor,
    '--light-level': `${fraction * 100}%`,
    '--light-position': `${(1 - fraction) * 100}%`,
  };

  return (
    <div className="adaptive-slider-container" style={style}>
      <input {...inputProps} />
      <div className="adaptive-slider-overlay" style={{ opacity: Math.max(0, 1 - light / 8) }} />
      <div className="adaptive-slider-glow" style={{ opacity: glow }} />
      <div className="adaptive-slider-constraints" aria-hidden="true">
        <div className="adaptive-slider-knob-wrapper-v2" ref={thumb}>
          <div className="adaptive-slider-knob-shadow" />
          <SliderThumb className="adaptive-slider-thumb-v2">
            <div className="adaptive-slider-icon-wrapper">
              <SunLight width={24} height={24} color="#333" strokeWidth={2.5} style={{ opacity: 1 - moon }} />
              <HalfMoon width={24} height={24} color="#666" strokeWidth={2} style={{ opacity: moon }} />
            </div>
          </SliderThumb>
        </div>
      </div>
    </div>
  );
}
