import React from 'react';
import styles from './Chip.module.css';

const Chip = ({ 
  label, 
  active = false, 
  disabled = false,
  variant = 'solid', // 'solid' | 'ghost'
  onClick,
  className = '',
  style = {}
}) => {
  const Component = onClick ? 'button' : 'span';
  return (
    <Component
      type={onClick ? 'button' : undefined}
      disabled={onClick ? disabled : undefined}
      aria-pressed={onClick ? active : undefined}
      className={`
        ${styles.chip} 
        ${styles[variant]} 
        ${active ? styles.active : ''} 
        ${className}
      `}
      onClick={onClick}
      style={style}
    >
      {label}
    </Component>
  );
};

export default Chip;
