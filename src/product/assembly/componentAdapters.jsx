// @ts-check
/* eslint-disable react-refresh/only-export-components -- adapter registry is intentionally colocated with its React adapters */
import { useEffect, useRef, useState } from 'react';
import { NavArrowLeft, NavArrowRight, Pause, SystemShut } from 'iconoir-react';
import BinaryDeviceCard from '../../design-system/product/components/organisms/Cards/BinaryDeviceCard/BinaryDeviceCard.jsx';
import HorizontalSlider from '../../design-system/product/components/molecules/Linear/HorizontalSlider/HorizontalSlider.jsx';
import Slider from '../../design-system/product/components/molecules/Linear/Slider/Slider.jsx';
import Chip from '../../design-system/product/components/atoms/Chip/Chip.jsx';
import Button from '../../design-system/product/components/atoms/Button/Button.jsx';
import Readout from '../../design-system/product/components/molecules/Display/Readout/Readout.jsx';
import styles from './AssembledPreview.module.css';

/** @param {import('./types').AdapterContext<'BinaryDeviceCard'>} context */
const BinaryAdapter = ({ node, deviceName, currentValue, onChange, compact, disabled }) => (
  <BinaryDeviceCard location={undefined} onClick={undefined} isConnected={!disabled} name={node.props.label || deviceName} status={currentValue ? 'On' : 'Off'} isOn={Boolean(currentValue)} onToggle={() => onChange(node.props.valueKey, !currentValue)} icon={<SystemShut width={24} height={24} />} variant="minimal" className={compact ? styles.compactBinary : ''} />
);

/** @param {import('./types').AdapterContext<'HorizontalSlider' | 'LinearSlider'>} context */
const NumericAdapter = ({ node, currentValue, onChange, compact, live, disabled }) => {
  const [draft, setDraft] = useState(/** @type {number | undefined} */ (undefined));
  const draftRef = useRef(/** @type {number | undefined} */ (undefined));
  const dragging = useRef(false);
  const timer = useRef(/** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined));
  const latest = useRef({ onChange, disabled, node });
  useEffect(() => { latest.current = { onChange, disabled, node }; });
  useEffect(() => {
    if (disabled) {
      clearTimeout(timer.current);
      draftRef.current = undefined;
      dragging.current = false;
    }
    return () => clearTimeout(timer.current);
  }, [disabled]);
  const commit = () => {
    clearTimeout(timer.current);
    const next = draftRef.current;
    draftRef.current = undefined;
    setDraft(undefined);
    if (!latest.current.disabled && next !== undefined) latest.current.onChange(latest.current.node.props.valueKey, next);
  };
  const cancel = () => {
    clearTimeout(timer.current);
    dragging.current = false;
    draftRef.current = undefined;
    setDraft(undefined);
  };
  /** @param {number} next */
  const change = next => {
    if (disabled) return;
    if (!live) { onChange(node.props.valueKey, next); return; }
    draftRef.current = next;
    setDraft(next);
    clearTimeout(timer.current);
    if (!dragging.current) timer.current = setTimeout(commit, 250);
  };
  const value = !disabled && draft !== undefined ? draft : currentValue;
  const numericValue = Number(value ?? 0);
  const props = { min: node.props.min, max: node.props.max, value: numericValue, step: node.props.step,
    'aria-label': node.props.label, onChange: change, disabled };
  return (
    <div className={`${styles.controlBlock} ${compact ? styles.compactBlock : ''}`}
      onPointerDownCapture={() => { if (live && !disabled) { clearTimeout(timer.current); dragging.current = true; } }}
      onPointerUp={() => { if (live && dragging.current) { dragging.current = false; commit(); } }}
      onPointerCancel={cancel}
      onLostPointerCapture={() => { if (dragging.current) cancel(); }}>
      <Readout value={numericValue} unit={node.props.unit} label={node.props.label} />
      {live && draft !== undefined && !disabled && <span className={styles.draftHint}>설정할 값 · 현재 {String(currentValue ?? '확인 중')}{node.props.unit}</span>}
      {node.component === 'HorizontalSlider'
        ? <HorizontalSlider {...props} showIcons={false} iconFade={false} showValue={false} />
        : <Slider {...props} className={compact ? styles.compactSlider : ''} showLabels={false} />}
    </div>
  );
};

/** @param {import('./types').AdapterContext<'ChipGroup'>} context */
const StateAdapter = ({ node, currentValue, onChange, disabled }) => (
  <div className={styles.chipGroup}>
    {node.props.options.map((option) => {
      const optionValue = typeof option === 'object' ? option.value : option;
      const optionLabel = String(typeof option === 'object' && 'label' in option ? option.label : optionValue);
      return <Chip key={`${typeof optionValue}-${optionValue}`} label={optionLabel} variant="ghost" active={currentValue === optionValue} onClick={disabled ? undefined : () => onChange(node.props.valueKey, optionValue)} />;
    })}
  </div>
);

/** @param {import('./types').AdapterContext<'ActionButton'>} context */
const ActionAdapter = ({ node, onAction, disabled }) => {
  /** @type {Record<string, import('react').ReactElement>} */
  const iconMap = { close: <NavArrowLeft width={24} height={24} />, pause: <Pause width={24} height={24} />, stop: <Pause width={24} height={24} />, open: <NavArrowRight width={24} height={24} /> };
  return (
    <div className={styles.actionButton}>
      <Button disabled={disabled} children={undefined} icon={Object.hasOwn(iconMap, node.props.actionKey) ? iconMap[node.props.actionKey] : <SystemShut width={24} height={24} />} aria-label={node.props.label} aria-pressed={undefined} onClick={() => onAction(node.props.actionKey, node.props.label)} />
      <span>{node.props.label}</span>
    </div>
  );
};

/** @param {import('./types').AdapterContext<'Readout'>} context */
const ReadoutAdapter = ({ node, currentValue }) => <Readout value={currentValue} unit={node.props.unit} label={node.props.label} />;

/** @type {import('./types').AdapterRegistry} */
export const reactComponentAdapters = Object.freeze({
  BinaryDeviceCard: BinaryAdapter,
  HorizontalSlider: NumericAdapter,
  LinearSlider: NumericAdapter,
  ChipGroup: StateAdapter,
  ActionButton: ActionAdapter,
  Readout: ReadoutAdapter,
});

/** @param {any} context */
export const renderRegistryNode = (context) => {
  if (context.live && context.node.component !== 'ActionButton' && (context.currentValue === undefined || context.currentValue === null)) {
    return <div className={styles.controlBlock}><Readout label={context.node.props.label} value="확인 중" unit="" /></div>;
  }
  const Adapter = Object.hasOwn(reactComponentAdapters, context.node.component) ? reactComponentAdapters[/** @type {import('./types').ComponentId} */ (context.node.component)] : undefined;
  return Adapter ? <Adapter key={`${context.node.id}:${Boolean(context.disabled)}`} {...context} /> : <div className={styles.error}>Unregistered component: {context.node.component}</div>;
};
