import ControlErrorBoundary from './ControlErrorBoundary.jsx';
import styles from './AssembledPreview.module.css';
import { renderRegistryNode } from './componentAdapters.jsx';
import { validateBlueprint } from './validateBlueprint.js';

const AssembledPreview = ({ blueprint, trustedSpec, values = {}, onChange = () => {}, onAction = () => {}, onRenderError, live = false, disabled = false, sectionLabels = {} }) => {
  const validation = validateBlueprint(blueprint, trustedSpec);
  if (!validation.ok) return <div role="alert" className={styles.error}>Invalid assembly blueprint.</div>;
  return (
    <div className={styles.devicePreview}>
      <div className={styles.deviceTitle}>
        <span>{blueprint.room}</span>
        <strong>{blueprint.device}</strong>
      </div>
      {blueprint.sections.map((section) => (
        <div className={styles.previewSection} key={section.id}>
          <span className={styles.previewSectionTitle}>{sectionLabels[section.id] ?? section.title}</span>
          <div
            className={section.id === 'actions' ? styles.actionGroup : styles.sectionControls}
            role="group"
            aria-label={sectionLabels[section.id] ?? section.title}
          >
            {section.nodes.map((node) => (
              <ControlErrorBoundary key={node.id} nodeId={node.id} label={node.props.label} resetKey={blueprint} onError={onRenderError}>
                <RegistryNode
                  node={node}
                  deviceName={blueprint.device}
                  values={values}
                  onChange={onChange}
                  onAction={onAction}
                  live={live}
                  disabled={disabled}
                />
              </ControlErrorBoundary>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

export const RegistryNode = ({ node, deviceName, values, onChange, onAction, compact = false, live = false, disabled = false }) => {
  const valueKey = node.props.valueKey;
  const currentValue = values[valueKey];
  return renderRegistryNode({ node, deviceName, currentValue, onChange: onChange ?? (() => {}), onAction: onAction ?? (() => {}), compact, live, disabled });
};


export default AssembledPreview;
