import { useEffect, useState, useCallback } from 'react';
import {
  Alert, AppShell, Badge, Button, Container, Group, List, Loader, Paper, Select, SimpleGrid,
  Stack, Text, TextInput, Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconLogout } from '@tabler/icons-react';
import { errorMessage, SessionExpired, signOut, workspaceRequest } from './session.js';
import ApiKeys from './gateway/ApiKeys.jsx';
import Playground from './gateway/Playground.jsx';
import RoutingSettings from './gateway/RoutingSettings.jsx';
import ProviderSettings from './gateway/ProviderSettings.jsx';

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
            if (result) setInvite(result);
            return result;
          }}
        />
        {invite && (
          <Stack gap="xs" role="status">
            <TextInput label="Invitation code to share" value={invite.code} readOnly />
            <Text size="sm" c="dimmed">Expires {new Date(invite.expires_at).toLocaleDateString()}.</Text>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

export default function Workspace({ userId, onSignOut }) {
  const selectionKey = `nexus_organization_${userId}`;
  const [selectedId, setSelectedId] = useState(() => sessionStorage.getItem(selectionKey));
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [organizations, setOrganizations] = useState(null);
  const [projects, setProjects] = useState({ organizationId: null, items: null });
  const [organizationError, setOrganizationError] = useState('');
  const [projectError, setProjectError] = useState(null);
  const [reload, setReload] = useState(0);
  const [reloadProjects, setReloadProjects] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const organization = organizations?.find((item) => item.id === selectedId) ?? organizations?.[0];
  const organizationId = organization?.id;
  const projectPath = organizationId ? `/organizations/${organizationId}/projects` : null;
  const canCreateProject = ['owner', 'admin', 'developer'].includes(organization?.role);
  const isOrganizationAdministrator = ['owner', 'admin'].includes(organization?.role);

  const request = useCallback((options) => workspaceRequest(userId, options), [userId]);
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
    sessionStorage.setItem(selectionKey, id);
    setSelectedProjectId(null);
    setProjects({ organizationId: null, items: null });
    setProjectError(null);
    setSelectedId(id);
  }

  function addOrganization(data) {
    setOrganizations((current) => [...(current ?? []), data]);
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

  const visibleProjects = projects.organizationId === organization?.id ? projects.items : null;
  const activeProject = visibleProjects?.find((project) => project.id === selectedProjectId)
    ?? visibleProjects?.[0];
  return (
    <AppShell header={{ height: 56 }} padding={{ base: 'sm', sm: 'lg' }}>
      <AppShell.Header>
        <Group h="100%" px={{ base: 'sm', sm: 'lg' }} justify="space-between">
          <Text fw={700}>AI Nexus</Text>
          <Button variant="subtle" leftSection={<IconLogout size={16} />} loading={signingOut} onClick={logout}>
            Sign out
          </Button>
        </Group>
      </AppShell.Header>
      <AppShell.Main>
        <Container size="lg">
          <Stack>
            <Title order={1}>Workspace</Title>
            {organizationError && (
              <Alert color="red" role="alert">
                <Group justify="space-between">
                  {organizationError}
                  <Button onClick={() => { setOrganizationError(''); setReload((count) => count + 1); }}>Retry</Button>
                </Group>
              </Alert>
            )}
            {organizations === null && !organizationError && <Loader aria-label="Loading organizations" />}
            {organizations !== null && (
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
                <Stack>
                  <Paper withBorder p="lg">
                    <Stack>
                      <Title order={2}>Organizations</Title>
                      {organization ? (
                        <Group align="end" wrap="wrap">
                          <Select
                            label="Active organization" allowDeselect={false} flex="1"
                            data={organizations.map(({ id, name }) => ({ value: id, label: name }))}
                            value={organization.id} onChange={selectOrganization}
                          />
                          <Badge>{organization.role}</Badge>
                        </Group>
                      ) : <Text c="dimmed">Create an organization or accept an invitation to get started.</Text>}
                      <WorkspaceForm
                        label="Organization name" button="Create organization"
                        onSubmit={(name) => mutate('/organizations', { name }, addOrganization)}
                      />
                    </Stack>
                  </Paper>
                  {organization && isOrganizationAdministrator && (
                    <ProviderSettings key={organization.id} userId={userId} organizationId={organization.id}
                      request={request} onSignOut={onSignOut} />
                  )}
                  <Paper withBorder p="lg">
                    <Stack>
                      <Title order={3}>Join an organization</Title>
                      <WorkspaceForm
                        label="Invitation code" button="Accept invitation" maxLength={43}
                        onSubmit={(code) => mutate('/invitations/accept', { code }, addOrganization)}
                      />
                    </Stack>
                  </Paper>
                </Stack>
                {organization && (
                  <Stack>
                    <Paper withBorder p="lg">
                      <Stack>
                        <Title order={2}>Projects</Title>
                        {projectError?.organizationId === organization.id ? (
                          <Alert color="red" role="alert">
                            <Group justify="space-between">
                              {projectError.message}
                              <Button onClick={() => {
                                setProjectError(null);
                                setReloadProjects((count) => count + 1);
                              }}>Retry</Button>
                            </Group>
                          </Alert>
                        ) : visibleProjects === null ? <Loader aria-label="Loading projects" /> : (
                          visibleProjects.length ? (
                            <List>
                              {visibleProjects.map(({ id, name }) => (
                                <List.Item key={id}>
                                  <Button variant={id === activeProject?.id ? 'light' : 'subtle'} size="xs"
                                    aria-pressed={id === activeProject?.id} maw="100%"
                                    styles={{ label: { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' } }}
                                    onClick={() => setSelectedProjectId(id)}>
                                    {name}
                                  </Button>
                                </List.Item>
                              ))}
                            </List>
                          ) : <Text c="dimmed">No projects yet.</Text>
                        )}
                        {canCreateProject && visibleProjects !== null && (
                          <WorkspaceForm key={organization.id} label="Project name" button="Create project"
                            onSubmit={(name) => mutate(projectPath, { name }, () => {
                              setReloadProjects((count) => count + 1);
                            })}
                          />
                        )}
                      </Stack>
                    </Paper>
                    {activeProject && (
                      <Stack key={activeProject.id}>
                        {isOrganizationAdministrator && (
                          <>
                            <ApiKeys userId={userId} path={`${projectPath}/${activeProject.id}/api-keys`}
                              request={request} onSignOut={onSignOut} />
                            <RoutingSettings userId={userId} organizationId={organizationId}
                              path={`${projectPath}/${activeProject.id}/routing`}
                              request={request} onSignOut={onSignOut} />
                          </>
                        )}
                        <Playground />
                      </Stack>
                    )}
                    {isOrganizationAdministrator && (
                      <InvitationForm
                        key={organization.id} organization={organization}
                        createInvitation={(data) => mutate(`/organizations/${organization.id}/invitations`, data)}
                      />
                    )}
                  </Stack>
                )}
              </SimpleGrid>
            )}
          </Stack>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
