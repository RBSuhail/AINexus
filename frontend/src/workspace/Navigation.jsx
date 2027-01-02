import { useEffect, useRef } from 'react';
import IconSearch from '@tabler/icons-react/icons/IconSearch';
import { ActionIcon, Loader, NavLink, Select } from '@mantine/core';
import IconActivity from '@tabler/icons-react/icons/IconActivity';
import IconCreditCard from '@tabler/icons-react/icons/IconCreditCard';
import IconChecklist from '@tabler/icons-react/icons/IconChecklist';
import IconFlask from '@tabler/icons-react/icons/IconFlask';
import IconFolder from '@tabler/icons-react/icons/IconFolder';
import IconKey from '@tabler/icons-react/icons/IconKey';
import IconFileText from '@tabler/icons-react/icons/IconFileText';
import IconPlugConnected from '@tabler/icons-react/icons/IconPlugConnected';
import IconPlus from '@tabler/icons-react/icons/IconPlus';
import IconRoute from '@tabler/icons-react/icons/IconRoute';
import IconUsers from '@tabler/icons-react/icons/IconUsers';
import OrganizationSwitcher from './OrganizationSwitcher.jsx';
import styles from './Workspace.module.css';

export const PROJECT_PAGES = [
  { id: 'overview', label: 'Overview', icon: IconActivity, admin: true },
  { id: 'playground', label: 'Playground', icon: IconFlask },
  { id: 'prompts', label: 'Prompts', icon: IconFileText },
  { id: 'evaluations', label: 'Evaluations', icon: IconChecklist },
  { id: 'usage', label: 'Usage & traces', icon: IconActivity, admin: true },
  { id: 'keys', label: 'API keys', icon: IconKey, admin: true },
  { id: 'routing', label: 'Routing', icon: IconRoute, admin: true },
];

export const ORGANIZATION_PAGES = [
  { id: 'providers', label: 'Providers', icon: IconPlugConnected, admin: true },
  { id: 'billing', label: 'Billing', icon: IconCreditCard, admin: true },
  { id: 'members', label: 'Members', icon: IconUsers, admin: true },
];

export const JOIN_PAGE = { id: 'join', label: 'Join an organization' };

export function ToolSearch({ admin, hasProject, navigate }) {
  const input = useRef(null);
  const pages = [
    ...(hasProject ? PROJECT_PAGES : []), ...ORGANIZATION_PAGES,
  ].filter((item) => !item.admin || admin);

  useEffect(() => {
    function shortcut(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      if (document.querySelector('[role="dialog"]') || !input.current?.getClientRects().length) return;
      event.preventDefault();
      input.current.focus();
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);

  return (
    <Select ref={input} searchable className={styles.toolSearch}
      aria-label="Find a tool" placeholder="Find a tool" aria-keyshortcuts="Control+k Meta+k"
      leftSection={<IconSearch size={16} aria-hidden />} rightSection={<kbd className={styles.shortcut}>⌘ / Ctrl K</kbd>}
      rightSectionWidth={84} rightSectionPointerEvents="none" nothingFoundMessage="No matching tools"
      data={pages.map(({ id, label }) => ({ value: id, label }))} value={null}
      onChange={(id) => { if (id) navigate(id); }}
      renderOption={({ option }) => {
        const Icon = pages.find((item) => item.id === option.value).icon;
        return <><Icon size={17} aria-hidden />{option.label}</>;
      }} />
  );
}

function SectionLinks({ items, active, navigate }) {
  return items.map(({ id, label, icon: Icon }) => (
    <NavLink key={id} component="button" type="button" label={label} active={id === active}
      aria-current={id === active ? 'page' : undefined}
      leftSection={<Icon size={18} stroke={1.65} aria-hidden />}
      className={styles.navLink} onClick={() => navigate(id)} />
  ));
}

export default function Navigation({
  switcher, projects, projectsLoading, activeProject,
  canCreateProject, createProject, selectProject, admin, page, navigate,
}) {
  const organizationPages = ORGANIZATION_PAGES.filter((item) => !item.admin || admin);
  const projectPages = (activeProject ? PROJECT_PAGES : []).filter((item) => !item.admin || admin);
  return (
    <nav className={styles.navigation} aria-label="Workspace">
      {switcher && <OrganizationSwitcher {...switcher} />}
      {switcher?.organization && (
        <div className={styles.navSection}>
          <div className={styles.sectionHeading}>
            <span>Workspace</span>
            {canCreateProject && (
              <ActionIcon aria-label="Create project" title="Create project" variant="subtle"
                size="md" onClick={createProject}><IconPlus size={16} aria-hidden /></ActionIcon>
            )}
          </div>
          {projectsLoading && <Loader size="xs" color="blue.3" aria-label="Loading projects" />}
          {projects?.length === 0 && <p className={styles.noProjects}>No projects yet</p>}
          {projects?.length > 1 ? (
            <Select aria-label="Active project" searchable allowDeselect={false}
              nothingFoundMessage="No matching projects" value={activeProject?.id} onChange={(id) => { if (id) selectProject(id); }}
              data={projects.map(({ id, name }) => ({ value: id, label: name }))}
              size="sm" />
          ) : projects?.map(({ id, name }) => (
            <NavLink key={id} component="button" type="button" label={name} title={name}
              active={id === activeProject?.id} aria-pressed={id === activeProject?.id}
              leftSection={<IconFolder size={17} stroke={1.65} aria-hidden />}
              className={styles.projectLink} onClick={() => selectProject(id)} />
          ))}
          <SectionLinks items={projectPages.filter(({ id }) => ['overview', 'prompts'].includes(id))} active={page} navigate={navigate} />
        </div>
      )}
      {[
        ['AI Gateway', projectPages.filter(({ id }) => ['playground', 'keys', 'routing'].includes(id))],
        ['Observability', projectPages.filter(({ id }) => ['usage', 'evaluations'].includes(id))],
        ['Administration', organizationPages],
      ].map(([label, items]) => items.length > 0 && (
        <div key={label} className={styles.navSection}>
          <div className={styles.sectionHeading}>{label}</div>
          <SectionLinks items={items} active={page} navigate={navigate} />
        </div>
      ))}
    </nav>
  );
}
