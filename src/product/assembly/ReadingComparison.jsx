import { bindReadingComparison } from './readingComparison.js';
import styles from './ReadingComparison.module.css';

function ReadingGroup(props) {
  const { rows, primary, Measurement, Notice, display } = props;
  const label = rows[0].cap.label;
  const common = rows.every(({ cap }) => cap.label === label);
  return (
    <section className={primary ? styles.surface : styles.support}>
      {common && <h3>{label}</h3>}
      {rows.map(({ section, cap, ranges }) => (
        <div className={styles.row} key={cap.id} data-stale={cap.stale} data-offline={cap.offline}>
          <span>
            {section.label}
            {!common && <span className={styles.label}>{cap.label}</span>}
          </span>
          {primary ? <Measurement cap={cap} /> : <strong>{display(cap)}</strong>}
          <Notice cap={cap} />
          {ranges?.map(({ period, low, high }) => (
            <div className={styles.range} key={low.id}>
              <span>{period}</span>
              <span>최저 <b>{display(low)}</b></span>
              <span>최고 <b>{display(high)}</b></span>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

export function ReadingColumns(props) {
  const { rows, Measurement, Notice } = props;
  return (
    <div className={styles.surface}>
      <table className={styles.columns}>
        <thead><tr>
          <th scope="col">구역</th>
          {rows[0].cells.map(c => <th scope="col" key={c.id}>{c.label}</th>)}
        </tr></thead>
        <tbody>{rows.map(({section,cells}) => (
          <tr key={section.id}>
            <th scope="row">{section.label}</th>
            {cells.map(c => <td key={c.id}><Measurement cap={c} /><Notice cap={c} /></td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function ReadingComparison({ sections, plan, Measurement, Notice, display }) {
  const { primary, support } = bindReadingComparison(sections, plan);
  const parts = { Measurement, Notice, display };
  return (
    <div className={styles.comparison}>
      <ReadingGroup rows={primary} primary {...parts} />
      {support.map(rows => (
        <ReadingGroup key={rows[0].cap.id} rows={rows} {...parts} />
      ))}
    </div>
  );
}
