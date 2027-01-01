import { ActionIcon, Badge, Loader, NavLink, Select, Text } from '@mantine/core';
import {
  IconActivity, IconCreditCard, IconFlask, IconFolder, IconKey,
  IconDoorEnter, IconPlugConnected, IconPlus, IconRoute, IconUsers,
} from '@tabler/icons-react';
import styles from './Workspace.module.css';

export const PROJECT_PAGES = [
  { id: 'playground', label: 'Playground', icon: IconFlask },
  { id: 'usage', label: 'Usage & traces', icon: IconActivity, admin: true },
  { id: 'keys', label: 'API keys', icon: IconKey, admin: true },
  { id: 'routing', label: 'Routing', icon: IconRoute, admin: true },
];

export const ORGANIZATION_PAGES = [
  { id: 'providers', label: 'Providers', icon: IconPlugConnected, admin: true },
  { id: 'billing', label: 'Billing', icon: IconCreditCard, admin: true },
  { id: 'members', label: 'Members', icon: IconUsers, admin: true },
];

export const JOIN_PAGE = { id: 'join', label: 'Join an organization', icon: IconDoorEnter };

function SectionLinks({ items, active, navigate }) {
  return items.map(({ id, label, icon: Icon }) => (
    <NavLink key={id} component="button" type="button" label={label} active={id === active}
      aria-current={id === active ? 'page' : undefined}
      leftSection={<Icon size={18} stroke={1.65} aria-hidden />}
      className={styles.navLink} onClick={() => navigate(id)} />
  ));
}

export default function Navigation({
  organization, organizations, selectOrganization, projects, projectsLoading, activeProject,
  canCreateProject, createProject, selectProject, admin, page, navigate,
}) {
  const organizationPages = ORGANIZATION_PAGES.filter((item) => !item.admin || admin);
  const projectPages = PROJECT_PAGES.filter((item) => !item.admin || admin);
  return (
    <nav className={styles.navigation} aria-label="Workspace">
      {organization && (
        <div className={styles.sidebarContext}>
          <div className={styles.contextLabel}>
            <Text component="span" size="xs" fw={600}>Organization</Text>
            <Badge size="xs" variant="outline" color="cyan.3" tt="none"
              aria-label={`Organization role: ${organization.role}`}>
              {organization.role.charAt(0).toUpperCase() + organization.role.slice(1)}
            </Badge>
          </div>
          {organizations.length > 1 ? (
            <Select aria-label="Active organization" placeholder="Choose an organization"
              allowDeselect={false}
              data={organizations.map(({ id, name }) => ({ value: id, label: name }))}
              value={organization.id} onChange={selectOrganization}
              classNames={{ input: styles.organizationSelect }} />
          ) : <Text size="sm" fw={650} className={styles.organizationName}>{organization.name}</Text>}
        </div>
      )}

      {organization && (
        <div className={styles.navSection}>
          <div className={styles.sectionHeading}>
            <span>Projects</span>
            {canCreateProject && (
              <ActionIcon aria-label="Create project" title="Create project" variant="subtle"
                color="gray.3" size="sm" onClick={createProject}>
                <IconPlus size={16} aria-hidden />
              </ActionIcon>
            )}
          </div>
          {projectsLoading && <Loader size="xs" color="blue.3" aria-label="Loading projects" />}
          {projects?.length === 0 && <p className={styles.noProjects}>No projects yet</p>}
          {projects?.map(({ id, name }) => (
            <NavLink key={id} component="button" type="button" label={name}
              active={id === activeProject?.id} aria-pressed={id === activeProject?.id}
              leftSection={<IconFolder size={17} stroke={1.65} aria-hidden />}
              className={styles.projectLink} onClick={() => selectProject(id)} />
          ))}
        </div>
      )}

      {activeProject && (
        <div className={styles.navSection}>
          <div className={styles.sectionHeading}>Project tools</div>
          <SectionLinks items={projectPages} active={page} navigate={navigate} />
        </div>
      )}

      {organizationPages.length > 0 && (
        <div className={styles.navSection}>
          <div className={styles.sectionHeading}>Organization settings</div>
          <SectionLinks items={organizationPages} active={page} navigate={navigate} />
        </div>
      )}
      <div className={styles.navSection}>
        <div className={styles.sectionHeading}>Workspace access</div>
        <SectionLinks items={[JOIN_PAGE]} active={page} navigate={navigate} />
      </div>
    </nav>
  );
}
