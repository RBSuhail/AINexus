import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Checkbox, CopyButton, Group, Loader, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog, StatusBadge } from '../workspace/Feedback.jsx';
import DataTable from '../workspace/DataTable.jsx';
import { errorMessage, SessionExpired } from '../session.js';

export default function ApiKeys({ userId, path, request, onSignOut }) {
  const queryClient = useQueryClient();
  const queryKey = ['project-api-keys', userId, path];
  const { data: keys, error, isPending, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => request({ url: path, signal }),
    retry: false,
  });
  const [target, setTarget] = useState(null);
  const [search, setSearch] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  const query = search.trim().toLowerCase();
  const visibleKeys = keys?.filter((key) => (!activeOnly || !key.revoked_at)
    && [key.name, key.prefix].some((value) => value.toLowerCase().includes(query)));
  const [issued, setIssued] = useState(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  async function update(options, onSuccess) {
    setPending(true);
    setFailure('');
    try {
      const result = await request(options);
      onSuccess(result);
      await queryClient.invalidateQueries({ queryKey });
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      else setFailure(errorMessage(error, 'Could not update the project keys.'));
    } finally {
      setPending(false);
    }
  }

  function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = new FormData(form).get('name').trim();
    if (!name) return;
    setIssued(null);
    void update({ url: path, method: 'post', data: { name } }, (result) => {
      setSearch('');
      setIssued({ id: result.id, secret: result.secret });
      form.reset();
    });
  }

  function revoke(id) {
    void update({ url: `${path}/${id}`, method: 'delete' }, () => {
      setTarget(null);
      setIssued((current) => current?.id === id ? null : current);
    });
  }

  return (
    <Paper withBorder p="lg">
      <Stack>
        <Group gap="sm">
          <Title order={2}>Project API keys</Title>
          {keys && <Badge color="teal" variant="light">{keys.filter((key) => !key.revoked_at).length} active</Badge>}
        </Group>
        {isPending && <Loader aria-label="Loading project API keys" />}
        {error && !(error instanceof SessionExpired) && (
          <Alert color="red" role="alert">
            <Group justify="space-between">
              <Text>{errorMessage(error, 'Could not load project keys.')}</Text>
              <Button type="button" variant="default" onClick={() => refetch()}>Retry</Button>
            </Group>
          </Alert>
        )}
        {keys?.length === 0 && <Text c="dimmed">Create your first key to use this project in the playground or an API client.</Text>}
        {keys?.length > 0 && (
          <Group gap="sm">
            <TextInput type="search" aria-label="Search API keys" placeholder="Search by name or prefix"
              style={{ flex: '1 1 15rem' }} value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
            <Checkbox label="Active only" checked={activeOnly} onChange={(event) => setActiveOnly(event.currentTarget.checked)} />
          </Group>
        )}
        {keys?.length > 0 && <DataTable key={JSON.stringify([search, activeOnly])} label="Project API keys" rows={visibleKeys}
          empty="No keys match the current filters." columns={[
            { title: 'Name', render: (key) => key.name },
            { title: 'Prefix', render: (key) => <code>{key.prefix}…</code> },
            { title: 'Created', render: (key) => key.created_at ? new Date(key.created_at).toLocaleDateString() : '—' },
            { title: 'Status', render: (key) => <StatusBadge color={key.revoked_at ? 'gray' : 'teal'} label={key.revoked_at ? 'Revoked' : 'Active'} /> },
            { title: 'Actions', render: (key) => !key.revoked_at && (
              <Button type="button" color="red" variant="subtle" size="xs" disabled={pending}
                aria-label={`Revoke ${key.name}`} onClick={() => { setFailure(''); setTarget(key); }}>Revoke</Button>
            ) },
          ]} />}
        <form onSubmit={create}>
          <Stack>
            <Title order={3}>Issue a new key</Title>
            <TextInput name="name" label="API key name" placeholder="e.g. Support playground" required maxLength={120} />
            <Button type="submit" loading={pending && !target} disabled={Boolean(target)}>Create API key</Button>
          </Stack>
        </form>
        {!target && failure && <Alert color="red" role="alert">{failure}</Alert>}
        <ConfirmDialog opened={Boolean(target)} title="Revoke API key?" confirmLabel="Revoke key"
          pending={pending} error={failure} onClose={() => { setTarget(null); setFailure(''); }}
          onConfirm={() => { if (target) revoke(target.id); }}>
          <Text>Clients using <strong>{target?.name}</strong> ({target?.prefix}…) will lose access immediately.
            This action cannot be undone.</Text>
        </ConfirmDialog>
        {issued && (
          <Stack gap="xs">
            <TextInput label="New API key" value={issued.secret} readOnly
              description="Copy this secret now. It is shown once." />
            <Group>
              <CopyButton value={issued.secret}>
                {({ copied, copy }) => (
                  <Button type="button" variant="light" onClick={copy}>{copied ? 'Copied' : 'Copy API key'}</Button>
                )}
              </CopyButton>
              <Button type="button" variant="subtle" onClick={() => setIssued(null)}>Hide key</Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
