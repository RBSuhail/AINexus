import IconTopologyStar3 from '@tabler/icons-react/icons/IconTopologyStar3';
import styles from './Brand.module.css';

export default function Brand({ compact = false }) {
  return (
    <span className={styles.brand} data-compact={compact || undefined}>
      <span className={styles.brandMark}><IconTopologyStar3 size={21} stroke={1.9} aria-hidden /></span>
      <span>AI Nexus</span>
    </span>
  );
}
