import { AppShell, Group } from '@mantine/core';
import AccountProfile from './AccountProfile.jsx';
import Brand from './Brand.jsx';
import styles from './Workspace.module.css';

export default function WorkspaceHeader({ breadcrumbs, search, menuToggle, account }) {
  return (
    <AppShell.Header className={styles.header}>
      <div className={styles.headerContent}>
        <Group gap="sm" wrap="nowrap" className={styles.headerContext}>
          {menuToggle}
          <Brand compact />
          <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
            <ol>
              {breadcrumbs.filter(Boolean).map((label, index, items) => (
                <li key={index} title={label} aria-current={index === items.length - 1 ? 'page' : undefined}>
                  {label}
                </li>
              ))}
            </ol>
          </nav>
        </Group>
        <div className={styles.headerAccount}>
          {search}
          <AccountProfile {...account} />
        </div>
      </div>
    </AppShell.Header>
  );
}
