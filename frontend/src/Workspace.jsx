import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, AppShell, Burger, Button, CopyButton, Group, Loader, Modal, Paper, Select, SimpleGrid,
  Stack, Text, TextInput, Title,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import IconArrowRight from '@tabler/icons-react/icons/IconArrowRight';
import IconFolderPlus from '@tabler/icons-react/icons/IconFolderPlus';
import { errorMessage, SessionExpired, signOut, workspaceRequest } from './session.js';
import Playground from './gateway/Playground.jsx';
import JoinOrganization from './workspace/JoinOrganization.jsx';
import WorkspaceHeader from './workspace/WorkspaceHeader.jsx';
import { PageHeader } from './workspace/Feedback.jsx';
import Navigation, {
  JOIN_PAGE, ORGANIZATION_PAGES, PROJECT_PAGES, ToolSearch,
} from './workspace/Navigation.jsx';
import styles from './workspace/Workspace.module.css';

const ApiKeys = lazy(() => import('./gateway/ApiKeys.jsx'));
const BillingSettings = lazy(() => import('./gateway/BillingSettings.jsx'));
const ProjectUsage = lazy(() => import('./gateway/ProjectUsage.jsx'));
const PromptLibrary = lazy(() => import('./prompts/PromptLibrary.jsx'));
const EvaluationWorkspace = lazy(() => import('./evaluations/EvaluationWorkspace.jsx'));
const RoutingSettings = lazy(() => import('./gateway/RoutingSettings.jsx'));
const ProviderSettings = lazy(() => import('./gateway/ProviderSettings.jsx'));
const MembersList = lazy(() => import('./workspace/MembersList.jsx'));
const PlatformSetup = lazy(() => import('./workspace/PlatformSetup.jsx'));

const PAGES = [...PROJECT_PAGES, ...ORGANIZATION_PAGES, JOIN_PAGE];
const PAGE_DETAILS = {
  overview: 'Gateway activity for the selected project.',
  playground: 'Test a model with a project key.',
  prompts: 'Draft templates, preview variables, and publish versions for this project.',
  evaluations: 'Manage test cases and run them against published prompts.',
  usage: 'Review request activity, token use, and estimated provider costs.',
  keys: 'Issue and revoke the keys clients use to access this project.',
  routing: 'Manage model fallback, request limits, and response caching.',
  providers: 'Connect the model providers available to this organization.',
  billing: 'Set model prices and a monthly budget shared across projects.',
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
            <Group align="end" gap="xs">
              <TextInput label="Invitation code to share" value={invite.code} readOnly flex={1} />
              <CopyButton value={invite.code}>
                {({ copied, copy }) => (
                  <Button variant="light" onClick={copy}>{copied ? 'Copied' : 'Copy code'}</Button>
                )}
              </CopyButton>
            </Group>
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
  const queryClient = useQueryClient();
  const selectionKey = `nexus_organization_${userId}`;
  const [selectedId, setSelectedId] = useState(() => sessionStorage.getItem(selectionKey));
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [organizations, setOrganizations] = useState(null);
  const [projects, setProjects] = useState({ organizationId: null, items: null });
  const [organizationError, setOrganizationError] = useState('');
  const [projectError, setProjectError] = useState(null);
  const [reload, setReload] = useState(0);
  const [reloadProjects, setReloadProjects] = useState(0);
  const [handoff, setHandoff] = useState(null);
  const [page, setPage] = useState('playground');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [projectModal, setProjectModal] = useState(false);
  const main = useRef(null);
  const menuButton = useRef(null);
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
    navigate('playground');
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
  const pageLabel = activePage === 'playground' && !activeProject
    ? 'Projects' : PAGES.find((item) => item.id === activePage).label;
  const projectScope = activeProject ? `${projectPath}/${activeProject.id}` : null;

  function navigate(nextPage, payload = null) {
    setHandoff(payload && { ...payload, projectScope });
    setPage(nextPage);
    setMobileOpen(false);
    main.current?.focus({ preventScroll: true });
    main.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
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
        return <JoinOrganization request={request} onSignOut={onSignOut}
          onCancel={organization ? () => navigate('playground') : undefined}
          onJoined={(joined) => {
            addOrganization(joined);
            navigate('playground');
            notifications.show({ title: 'Invitation accepted', message: `You joined ${joined.name}.` });
          }} />;
      case 'members':
        return (
          <SimpleGrid cols={{ base: 1, lg: 2 }} style={{ alignItems: 'start' }}>
            <MembersList key={organization.id} userId={userId} organizationId={organization.id}
              request={request} onSignOut={onSignOut} />
            <InvitationForm key={`invite-${organization.id}`} organization={organization}
              createInvitation={(data) => mutate(`/organizations/${organization.id}/invitations`, data, () => {
                void queryClient.invalidateQueries({ queryKey: ['pending-invitations', userId, organization.id] });
              })} />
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
                <Text c="dimmed">{canCreateProject
                  ? 'Create a project to configure your gateway and track usage.'
                  : 'Ask an organization admin to create a project.'}</Text>
                {canCreateProject && (
                  <Button rightSection={<IconArrowRight size={16} aria-hidden />}
                    onClick={() => setProjectModal(true)}>Create project</Button>
                )}
              </Stack>
            </Paper>
          );
        }
        if (activePage === 'prompts') return <PromptLibrary key={activeProject.id} userId={userId}
          openPlayground={(prompt) => navigate('playground', { prompt })}
          openEvaluation={(promptId, version) => navigate('evaluations', { promptId, version })}
          path={`${projectScope}/prompts`} request={request} onSignOut={onSignOut} canEdit={canCreateProject} />;
        if (activePage === 'evaluations') return <EvaluationWorkspace key={activeProject.id} userId={userId}
          initialPrompt={handoff?.projectScope === projectScope ? handoff : null}
          path={projectScope} request={request} onSignOut={onSignOut} canEdit={canCreateProject} />;
        if (activePage === 'overview' || activePage === 'usage') return <ProjectUsage key={activeProject.id} userId={userId}
          path={`${projectScope}/usage`} overview={activePage === 'overview'} navigate={navigate} request={request} onSignOut={onSignOut} />;
        if (activePage === 'keys') return <ApiKeys key={activeProject.id} userId={userId}
          path={`${projectScope}/api-keys`} request={request} onSignOut={onSignOut} />;
        if (activePage === 'routing') return <RoutingSettings key={activeProject.id} userId={userId}
          organizationId={organizationId} path={`${projectScope}/routing`} request={request} onSignOut={onSignOut} />;
        return <Playground key={activeProject.id} initialPrompt={handoff?.projectScope === projectScope ? handoff.prompt : undefined}
          openKeys={isOrganizationAdministrator ? () => navigate('keys') : undefined} />;
    }
  }

  const switcher = organizations && { organization, organizations, selectOrganization, join: () => navigate('join') };

  return (
    <AppShell header={{ height: 64 }} navbar={{ width: 248, breakpoint: 'sm', collapsed: { mobile: !mobileOpen } }}
      padding={0} classNames={{ header: styles.header, navbar: styles.sidebar, main: styles.main }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && mobileOpen) {
          setMobileOpen(false);
          menuButton.current?.focus();
        }
      }}>
      <a className="nexus-skip-link" href="#workspace-content" onClick={() => setMobileOpen(false)}>
        Skip to content
      </a>
      <WorkspaceHeader
        breadcrumbs={[organization?.name ?? 'Workspace', isProjectPage && activeProject?.name, pageLabel]}
        menuToggle={<Burger ref={menuButton} className={styles.menuButton} hiddenFrom="sm" size="sm" opened={mobileOpen}
          onClick={() => setMobileOpen((value) => !value)} aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen} aria-controls="workspace-menu" />}
        search={organization && <ToolSearch admin={isOrganizationAdministrator} hasProject={Boolean(activeProject)}
          navigate={navigate} />}
        account={{ userId, request, onSignOut, switcher, logout, signingOut,
          openKeys: activeProject && isOrganizationAdministrator ? () => navigate('keys') : undefined }}
      />
      <AppShell.Navbar id="workspace-menu" data-menu-open={mobileOpen}>
        <Navigation switcher={switcher} projects={visibleProjects}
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
      <AppShell.Main id="workspace-content" ref={main} tabIndex={-1}>
        <div className={styles.canvas}>
          {organizationError ? (
            <Alert color="red" role="alert">
              <Group justify="space-between">
                {organizationError}
                <Button onClick={() => { setOrganizationError(''); setReload((count) => count + 1); }}>Retry</Button>
              </Group>
            </Alert>
          ) : organizations === null ? <Loader aria-label="Loading organizations" /> : (
            <Stack gap="lg">
              <PageHeader title={pageLabel}
                description={(activePage !== 'playground' || activeProject) ? PAGE_DETAILS[activePage] : undefined} />
              <Suspense fallback={<Text size="sm" role="status">Loading {pageLabel.toLowerCase()}…</Text>}>
                {renderContent()}
              </Suspense>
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
    ? <Suspense fallback={<div className={styles.canvas} role="status">Loading organization setup…</div>}>
        <PlatformSetup {...props} />
      </Suspense>
    : <OrganizationWorkspace {...props} />;
}
