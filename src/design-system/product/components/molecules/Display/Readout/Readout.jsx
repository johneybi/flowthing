import React from 'react';
import styles from './Readout.module.css';

/**
 * Readout Molecule
 * 
 * Displays a value with a unit and a label underneath.
 * Commonly used inside gauges or control panels.
 */
const Readout = ({ 
  value, 
  unit = '°', 
  label,
  valueAs = 'span',
  className = ''
}) => {
  return (
    <div className={`${styles.display} ${className}`}>
      {React.createElement(valueAs, { className: styles.valueWrapper }, value, unit)}
      {label && <span className={styles.label}>{label}</span>}
    </div>
  );
};

export default Readout;
