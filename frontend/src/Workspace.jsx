import { useEffect, useState, useCallback } from 'react';
import {
  Alert, AppShell, Burger, Button, Group, Loader, Modal, Paper, Select, SimpleGrid,
  Stack, Text, TextInput, Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowRight, IconFolderPlus, IconLogout } from '@tabler/icons-react';
import { errorMessage, SessionExpired, signOut, workspaceRequest } from './session.js';
import ApiKeys from './gateway/ApiKeys.jsx';
import BillingSettings from './gateway/BillingSettings.jsx';
import ProjectUsage from './gateway/ProjectUsage.jsx';
import Playground from './gateway/Playground.jsx';
import RoutingSettings from './gateway/RoutingSettings.jsx';
import ProviderSettings from './gateway/ProviderSettings.jsx';
import Brand from './workspace/Brand.jsx';
import MembersList from './workspace/MembersList.jsx';
import Navigation, {
  JOIN_PAGE, ORGANIZATION_PAGES, PROJECT_PAGES,
} from './workspace/Navigation.jsx';
import PlatformSetup from './workspace/PlatformSetup.jsx';
import styles from './workspace/Workspace.module.css';

const PAGES = [...PROJECT_PAGES, ...ORGANIZATION_PAGES, JOIN_PAGE];
const PAGE_DETAILS = {
  playground: 'Send a prompt to an enabled model and watch its response stream back.',
  usage: 'Review request activity, token use, and estimated provider costs.',
  keys: 'Issue and revoke the keys clients use to access this project.',
  routing: 'Manage model fallback, request limits, and response caching.',
  providers: 'Connect the model providers available to this organization.',
  billing: 'Set model prices and a monthly budget shared across projects.',
  join: 'Enter the invitation code shared by your team.',
  members: 'See who has access and invite teammates to this organization.',
};

function WorkspaceForm({ label, button, onSubmit, type = 'text', maxLength = 120 }) {
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = new FormData(form).get('value').trim();
    if (!value) return;
    setBusy(true);
    try {
      if (await onSubmit(value)) form.reset();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Stack>
        <TextInput label={label} name="value" required type={type} maxLength={maxLength} />
        <Button type="submit" loading={busy}>{button}</Button>
      </Stack>
    </form>
  );
}

function InvitationForm({ organization, createInvitation }) {
  const [role, setRole] = useState('viewer');
  const [invite, setInvite] = useState(null);
  const roles = [
    { value: 'viewer', label: 'Viewer' },
    { value: 'developer', label: 'Developer' },
  ];
  if (organization.role === 'owner') roles.push({ value: 'admin', label: 'Admin' });

  return (
    <Paper withBorder p="lg">
      <Stack>
        <Title order={3}>Invite a member</Title>
        <Select label="Invitation role" data={roles} value={role} onChange={setRole} allowDeselect={false} />
        <WorkspaceForm
          label="Invitee email" button="Create invitation" type="email" maxLength={320}
          onSubmit={async (email) => {
            const result = await createInvitation({ email, role });
            if (result) setInvite({ ...result, role });
            return result;
          }}
        />
        {invite && (
          <Stack gap="xs" role="status">
            <TextInput label="Invitation code to share" value={invite.code} readOnly />
            <Text size="sm" c="dimmed">
              Role: {invite.role === 'owner' ? 'Owner' : invite.role} · Expires {new Date(invite.expires_at).toLocaleDateString()}
            </Text>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

function OrganizationWorkspace({ userId, request, onSignOut, logout, signingOut }) {
  const selectionKey = `nexus_organization_${userId}`;
  const [selectedId, setSelectedId] = useState(() => sessionStorage.getItem(selectionKey));
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [organizations, setOrganizations] = useState(null);
  const [projects, setProjects] = useState({ organizationId: null, items: null });
  const [organizationError, setOrganizationError] = useState('');
  const [projectError, setProjectError] = useState(null);
  const [reload, setReload] = useState(0);
  const [reloadProjects, setReloadProjects] = useState(0);
  const [page, setPage] = useState('playground');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [projectModal, setProjectModal] = useState(false);
  const organization = organizations?.find((item) => item.id === selectedId) ?? organizations?.[0];
  const organizationId = organization?.id;
  const projectPath = organizationId ? `/organizations/${organizationId}/projects` : null;
  const canCreateProject = ['owner', 'admin', 'developer'].includes(organization?.role);
  const isOrganizationAdministrator = ['owner', 'admin'].includes(organization?.role);

  const handleError = useCallback((error, showError) => {
    if (error instanceof SessionExpired) onSignOut();
    else showError(errorMessage(error, 'Request failed. Try again.'));
  }, [onSignOut]);

  useEffect(() => {
    const controller = new AbortController();
    request({ url: '/organizations', signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setOrganizations(data);
    }).catch((error) => {
      if (!controller.signal.aborted) handleError(error, setOrganizationError);
    });
    return () => controller.abort();
  }, [request, handleError, reload]);

  useEffect(() => {
    if (!projectPath) return;
    const controller = new AbortController();
    request({ url: projectPath, signal: controller.signal }).then((items) => {
      if (!controller.signal.aborted) setProjects({ organizationId, items });
    }).catch((error) => {
      if (!controller.signal.aborted) {
        handleError(error, (message) => setProjectError({ organizationId, message }));
      }
    });
    return () => controller.abort();
  }, [projectPath, organizationId, request, handleError, reloadProjects]);

  function selectOrganization(id) {
    if (!id || id === organizationId) return;
    sessionStorage.setItem(selectionKey, id);
    setSelectedProjectId(null);
    setProjects({ organizationId: null, items: null });
    setProjectError(null);
    setSelectedId(id);
    setPage('playground');
  }

  function addOrganization(data) {
    setOrganizations((current) => [...(current ?? []).filter((item) => item.id !== data.id), data]);
    selectOrganization(data.id);
  }

  async function mutate(url, data, apply) {
    try {
      const result = await request({ url, method: 'post', data });
      apply?.(result);
      return result;
    } catch (error) {
      handleError(error, (message) => notifications.show({ color: 'red', message }));
      return null;
    }
  }

  const visibleProjects = projects.organizationId === organization?.id ? projects.items : null;
  const activeProject = visibleProjects?.find((project) => project.id === selectedProjectId)
    ?? visibleProjects?.[0];
  const projectFailed = Boolean(organization && projectError?.organizationId === organization.id);
  const isProjectPage = PROJECT_PAGES.some((item) => item.id === page);
  const pageOption = PAGES.find((item) => item.id === page);
  let activePage = page;
  if (!organization) activePage = 'join';
  if (organization && ((pageOption?.admin && !isOrganizationAdministrator) || (isProjectPage && !activeProject))) {
    activePage = 'playground';
  }
  const pageLabel = PAGES.find((item) => item.id === activePage).label;
  const projectScope = activeProject ? `${projectPath}/${activeProject.id}` : null;

  function navigate(nextPage) {
    setPage(nextPage);
    setMobileOpen(false);
  }

  function createProject(name) {
    return mutate(projectPath, { name }, (created) => {
      setSelectedProjectId(created.id);
      setProjects((current) => current.organizationId === organizationId
        ? { organizationId, items: [...(current.items ?? []).filter(({ id }) => id !== created.id), created] }
        : current);
      setReloadProjects((count) => count + 1);
      setProjectModal(false);
      navigate('playground');
    });
  }

  function renderContent() {
    switch (activePage) {
      case 'join':
        return (
          <Paper withBorder p="lg" maw={560}>
            <WorkspaceForm label="Invitation code" button="Accept invitation" maxLength={43}
              onSubmit={(code) => mutate('/invitations/accept', { code }, addOrganization)} />
          </Paper>
        );
      case 'members':
        return (
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            <MembersList key={organization.id} userId={userId} organizationId={organization.id}
              request={request} onSignOut={onSignOut} />
            <InvitationForm key={`invite-${organization.id}`} organization={organization}
              createInvitation={(data) => mutate(`/organizations/${organization.id}/invitations`, data)} />
          </SimpleGrid>
        );
      case 'providers':
        return <ProviderSettings key={organization.id} userId={userId} organizationId={organizationId}
          request={request} onSignOut={onSignOut} />;
      case 'billing':
        return <BillingSettings key={organization.id} userId={userId}
          path={`/organizations/${organization.id}/billing`} request={request} onSignOut={onSignOut} />;
      default:
        if (projectFailed) {
          return (
            <Alert color="red" role="alert">
              <Group justify="space-between">
                {projectError.message}
                <Button onClick={() => {
                  setProjectError(null);
                  setReloadProjects((count) => count + 1);
                }}>Retry</Button>
              </Group>
            </Alert>
          );
        }
        if (visibleProjects === null) return <Loader aria-label="Loading project workspace" />;
        if (!activeProject) {
          return (
            <Paper withBorder p="xl" className={styles.emptyPanel}>
              <Stack align="center" gap="sm">
                <span className={styles.emptyIcon}><IconFolderPlus size={26} aria-hidden /></span>
                <Title order={2}>No projects yet</Title>
                <Text c="dimmed">A project holds your gateway keys, routing settings, and usage.</Text>
                {canCreateProject && (
                  <Button rightSection={<IconArrowRight size={16} aria-hidden />}
                    onClick={() => setProjectModal(true)}>Create project</Button>
                )}
              </Stack>
            </Paper>
          );
        }
        if (activePage === 'usage') return <ProjectUsage key={activeProject.id} userId={userId}
          path={`${projectScope}/usage`} request={request} onSignOut={onSignOut} />;
        if (activePage === 'keys') return <ApiKeys key={activeProject.id} userId={userId}
          path={`${projectScope}/api-keys`} request={request} onSignOut={onSignOut} />;
        if (activePage === 'routing') return <RoutingSettings key={activeProject.id} userId={userId}
          organizationId={organizationId} path={`${projectScope}/routing`} request={request} onSignOut={onSignOut} />;
        return <Playground key={activeProject.id} />;
    }
  }

  return (
    <AppShell header={{ height: 64 }} navbar={{ width: 248, breakpoint: 'sm', collapsed: { mobile: !mobileOpen } }}
      padding={0} classNames={{ header: styles.header, navbar: styles.sidebar, main: styles.main }}>
      <AppShell.Header>
        <div className={styles.headerContent}>
          <Group gap="sm" wrap="nowrap" className={styles.headerContext}>
            <Burger hiddenFrom="sm" size="sm" opened={mobileOpen}
              onClick={() => setMobileOpen((value) => !value)} aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen} aria-controls="workspace-menu" />
            <Brand />
            <span className={styles.headerDivider} />
            <Text size="sm" c="dimmed" truncate className={styles.headerWorkspace}>
              {organization?.name ?? 'Workspace'}
            </Text>
          </Group>
          <div className={styles.headerAccount}>
            <Button variant="subtle" color="dark.3" leftSection={<IconLogout size={17} stroke={1.7} aria-hidden />}
              loading={signingOut} onClick={logout}>Sign out</Button>
          </div>
        </div>
      </AppShell.Header>
      <AppShell.Navbar id="workspace-menu">
        <Navigation organization={organization} organizations={organizations}
          selectOrganization={selectOrganization} projects={visibleProjects}
          projectsLoading={Boolean(organization && visibleProjects === null && !projectFailed)}
          activeProject={activeProject} canCreateProject={canCreateProject && visibleProjects !== null}
          createProject={() => { setMobileOpen(false); setProjectModal(true); }}
          selectProject={(id) => {
            setSelectedProjectId(id);
            navigate(PROJECT_PAGES.some((item) => item.id === activePage) ? activePage : 'playground');
          }}
          admin={isOrganizationAdministrator}
          page={activePage} navigate={navigate} />
      </AppShell.Navbar>
      <AppShell.Main>
        <div className={styles.canvas}>
          {organizationError ? (
            <Alert color="red" role="alert">
              <Group justify="space-between">
                {organizationError}
                <Button onClick={() => { setOrganizationError(''); setReload((count) => count + 1); }}>Retry</Button>
              </Group>
            </Alert>
          ) : organizations === null ? <Loader aria-label="Loading organizations" /> : (
            <Stack gap="xl">
              <div className={styles.pageHeading}>
                {activeProject && PROJECT_PAGES.some((item) => item.id === activePage) && (
                  <Text size="sm" c="dimmed" className={styles.projectContext}>Project / {activeProject.name}</Text>
                )}
                <Title order={1}>{pageLabel}</Title>
                <Text c="dimmed" size="sm">{PAGE_DETAILS[activePage]}</Text>
              </div>
              {renderContent()}
            </Stack>
          )}
        </div>
        <Modal title="Create a project" opened={projectModal} onClose={() => setProjectModal(false)} centered>
          <WorkspaceForm label="Project name" button="Create project" onSubmit={createProject} />
        </Modal>
      </AppShell.Main>
    </AppShell>
  );
}

export default function Workspace({ userId, onSignOut }) {
  const [capabilities, setCapabilities] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const request = useCallback((options) => workspaceRequest(userId, options), [userId]);

  useEffect(() => {
    const controller = new AbortController();
    request({ url: '/organizations/capabilities', signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setCapabilities(data);
    }).catch((error) => {
      if (controller.signal.aborted) return;
      if (error instanceof SessionExpired) onSignOut();
      else setError(errorMessage(error, 'Could not load workspace access.'));
    });
    return () => controller.abort();
  }, [request, onSignOut, reload]);

  async function logout() {
    setSigningOut(true);
    try {
      await signOut();
      onSignOut();
    } catch (error) {
      notifications.show({ color: 'red', message: errorMessage(error, 'Could not sign out. Try again.') });
      setSigningOut(false);
    }
  }

  if (!capabilities) {
    return (
      <div className={styles.canvas}>
        {error ? (
          <Alert color="red" role="alert">
            <Group>
              {error}
              <Button onClick={() => { setError(''); setReload((count) => count + 1); }}>Retry</Button>
            </Group>
          </Alert>
        ) : <Loader aria-label="Loading workspace access" />}
      </div>
    );
  }

  const props = { userId, request, onSignOut, logout, signingOut };
  return capabilities.can_create_organization
    ? <PlatformSetup {...props} />
    : <OrganizationWorkspace {...props} />;
}
