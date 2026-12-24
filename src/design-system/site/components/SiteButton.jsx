import styles from './SiteButton.module.css';

/** Website action; never an IoT device command. */
export default function SiteButton({ children, className = '', ...props }) {
  return <button type="button" className={`${styles.root} ${className}`} {...props}>{children}</button>;
}
