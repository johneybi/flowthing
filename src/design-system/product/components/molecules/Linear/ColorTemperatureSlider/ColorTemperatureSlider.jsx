import SliderThumb from '../../../atoms/SliderThumb/SliderThumb.jsx';
import useSlider from '../AdaptiveLightSlider/useSlider.js';
import styles from './ColorTemperatureSlider.module.css';

// values, when provided, are ascending display values derived from the device's
// native steps. Keep the input in display units even when the steps are uneven.
export default function ColorTemperatureSlider({
  values, min = values?.[0] ?? 2700, max = values?.at(-1) ?? 6500, step = 1,
  'aria-label': label = 'Color temperature',
  ...props
}) {
  const { fraction, thumb, inputProps } = useSlider({
    ...props, values, min, max, step, defaultValue: 4000, 'aria-label': label,
  });

  return (
    <div className={styles.container} style={{ '--position': `${fraction * 100}%` }}>
      <input {...inputProps} />
      <div className={styles.knobWrapper} ref={thumb} aria-hidden="true">
        <SliderThumb className={styles.knobRefactored} />
      </div>
    </div>
  );
}
