import { useEffect, useState } from 'react';
import { Alert, AppShell, Badge, Button, Checkbox, CopyButton, Group, Paper, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage, SessionExpired } from '../hooks/useApi.js';
import WorkspaceHeader from './WorkspaceHeader.jsx';
import styles from './Workspace.module.css';

const path = '/platform/organizations';

function SetupForm({ label, button, type, maxLength, submit }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  async function onSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = new FormData(form).get('value').trim();
    if (!value) return;
    setBusy(true);
    setFailure('');
    try {
      await submit(value);
      form.reset();
    } catch (error) {
      if (!(error instanceof SessionExpired)) {
        setFailure(errorMessage(error, 'Could not complete setup. Try again.'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <Stack>
        <TextInput label={label} name="value" required type={type} maxLength={maxLength} />
        {failure && <Alert color="red" role="alert">{failure}</Alert>}
        <Button type="submit" loading={busy}>{button}</Button>
      </Stack>
    </form>
  );
}

function OwnerInvitation({ inviteOwner }) {
  const [invite, setInvite] = useState(null);

  return (
    <Stack>
      <Text size="sm" c="dimmed">Generating another code replaces the previous owner invitation.</Text>
      <SetupForm label="Owner email" type="email" maxLength={320} button="Generate owner invitation"
        submit={async (email) => setInvite({ ...await inviteOwner(email), email })} />
      {invite && (
        <Stack gap="xs" role="status">
          <TextInput label="Owner invitation code" readOnly value={invite.code} />
          <Group gap="sm">
            <Text size="xs" c="dimmed">
              Share with {invite.email} · Expires {new Date(invite.expires_at).toLocaleDateString()}
            </Text>
            <CopyButton value={invite.code}>
              {({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>
                {copied ? 'Copied' : 'Copy code'}
              </Button>}
            </CopyButton>
          </Group>
        </Stack>
      )}
    </Stack>
  );
}

export default function PlatformSetup({ userId, request, onSignOut, logout, signingOut }) {
  const queryClient = useQueryClient();
  const queryKey = ['platform-organizations', userId];
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => request({ url: path, signal }),
    retry: false,
  });
  const [search, setSearch] = useState('');
  const [pendingOnly, setPendingOnly] = useState(false);
  const matchesSearch = (org) => (!pendingOnly || !org.has_owner)
    && org.name.toLowerCase().includes(search.trim().toLowerCase());
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  async function platformRequest(options) {
    try {
      return await request(options);
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      if (error.response?.status === 409) await refetch();
      throw error;
    }
  }

  return (
    <AppShell header={{ height: 64 }} padding={0} classNames={{ header: styles.header, main: styles.main }}>
      <a className="nexus-skip-link" href="#platform-content">Skip to content</a>
      <WorkspaceHeader breadcrumbs={['Administration', 'Organization setup']}
        account={{ userId, loadProfile: (signal) => api.auth.profile(userId, signal), onSignOut, logout, signingOut, platformAdmin: true }} />
      <AppShell.Main id="platform-content" tabIndex={-1}>
        <div className={styles.canvas}>
          <Stack gap="xl">
            <div className={styles.pageHeading}>
              <Title order={1}>Organization setup</Title>
              <Text c="dimmed" size="sm">Create organizations and hand them over to their first owners.</Text>
            </div>
            <SimpleGrid cols={{ base: 1, md: 2 }} style={{ alignItems: 'start' }}>
              <Paper withBorder p="lg">
                <Stack>
                  <Title order={2}>Create an organization</Title>
                  <SetupForm label="Organization name" maxLength={120} button="Create organization"
                    submit={async (name) => {
                      const created = await platformRequest({ url: path, method: 'post', data: { name } });
                      setSearch('');
                      setExpandedId(created.id);
                      await queryClient.invalidateQueries({ queryKey });
                    }} />
                </Stack>
              </Paper>
              <Stack>
                <Group justify="space-between" gap="xs">
                  <Title order={2}>Organizations</Title>
                  <Button variant="default" size="xs" loading={isFetching} onClick={() => refetch()}>Refresh</Button>
                </Group>
                {isPending && <Text size="sm" c="dimmed">Loading organizations…</Text>}
                {error && !(error instanceof SessionExpired) && (
                  <Alert color="red" role="alert">{errorMessage(error, 'Could not load organizations.')}</Alert>
                )}
                {data?.length === 0 && <Text size="sm" c="dimmed">No organizations yet.</Text>}
                {(data?.length > 1 || search || pendingOnly) && (
                  <Group gap="sm">
                    <TextInput type="search" aria-label="Search organizations" placeholder="Search organizations"
                      style={{ flex: '1 1 14rem' }} value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
                    <Checkbox label="Needs owner" checked={pendingOnly}
                      onChange={(event) => setPendingOnly(event.currentTarget.checked)} />
                  </Group>
                )}
                {data?.length > 0 && !data.some(matchesSearch) && <Text c="dimmed" role="status">No matching organizations.</Text>}
                {data?.map((org) => (
                  <Paper withBorder p="lg" key={org.id} hidden={!matchesSearch(org)}>
                    <Stack gap="sm">
                      <Group justify="space-between" gap="xs">
                        <Title order={3} style={{ overflowWrap: 'anywhere' }}>{org.name}</Title>
                        <Badge variant="light" tt="none" color={org.has_owner ? 'teal' : 'orange'}>
                          {org.has_owner ? 'Owner assigned' : 'Pending owner'}
                        </Badge>
                      </Group>
                      {!org.has_owner && (expandedId === org.id ? (
                        <OwnerInvitation inviteOwner={(email) => platformRequest({
                          url: `${path}/${org.id}/owner-invitation`, method: 'post', data: { email },
                        })} />
                      ) : (
                        <Button variant="light" onClick={() => setExpandedId(org.id)}>Invite owner</Button>
                      ))}
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            </SimpleGrid>
          </Stack>
        </div>
      </AppShell.Main>
    </AppShell>
  );
}
