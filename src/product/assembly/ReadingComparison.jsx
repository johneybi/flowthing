import styles from './ReadingComparison.module.css';

function ReadingGroup(props) {
  const { rows, primary, Measurement, Notice, display } = props;
  const label = rows[0].cap.label;
  const common = rows.every(({ cap }) => cap.label === label);
  return (
    <section className={primary ? styles.surface : styles.support}>
      {common && <h3>{label}</h3>}
      {rows.map(({ section, cap }) => (
        <div className={styles.row} key={cap.id} data-stale={cap.stale} data-offline={cap.offline}>
          <span>
            {section.label}
            {!common && <span className={styles.label}>{cap.label}</span>}
          </span>
          {primary ? <Measurement cap={cap} /> : <strong>{display(cap)}</strong>}
          <Notice cap={cap} />
        </div>
      ))}
    </section>
  );
}

export default function ReadingComparison({ sections, plan, Measurement, Notice, display }) {
  const locations = new Map(sections.map(section => [section.id, section]));
  const bind = refs => refs.map(({ sectionId, id }) => {
    const section = locations.get(sectionId);
    return { section, cap: section.items.find(item => item.id === id) };
  });
  const parts = { Measurement, Notice, display };
  return (
    <div className={styles.comparison}>
      <ReadingGroup rows={bind(plan.primary)} primary {...parts} />
      {plan.support.map(refs => (
        <ReadingGroup key={refs[0].id} rows={bind(refs)} {...parts} />
      ))}
    </div>
  );
}
