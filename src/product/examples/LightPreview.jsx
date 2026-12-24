import { useState } from 'react';
import { LightBulb } from 'iconoir-react';
import Button from '../../design-system/product/components/atoms/Button/Button.jsx';
import Slider from '../../design-system/product/components/molecules/Linear/Slider/Slider.jsx';
import styles from './LightPreview.module.css';

/** Product example; the host supplies localization, never product styling. */
export default function LightPreview({ name, powerLabel, brightnessLabel, onLabel, offLabel }) {
  const [power, setPower] = useState(true);
  const [brightness, setBrightness] = useState(60);
  return <div className={styles.card}>
    <div className={styles.heading}>
      <strong>{name}</strong>
      <Button active={power} icon={<LightBulb width={24} height={24}/>}
        aria-label={powerLabel} onClick={() => setPower(value => !value)}/>
    </div>
    <div className={styles.status}><span>{power ? onLabel : offLabel}</span><output>{brightness}%</output></div>
    <Slider value={brightness} onChange={setBrightness} min={0} max={100} step={1} aria-label={brightnessLabel}/>
  </div>;
}
