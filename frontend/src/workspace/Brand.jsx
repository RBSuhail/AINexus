import { IconTopologyStar3 } from '@tabler/icons-react';
import styles from './Workspace.module.css';

export default function Brand() {
  return (
    <span className={styles.brand}>
      <span className={styles.brandMark}><IconTopologyStar3 size={21} stroke={1.9} aria-hidden /></span>
      <span>AI Nexus</span>
    </span>
  );
}
