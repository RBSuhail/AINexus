import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Checkbox, CopyButton, Group, Loader, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog, StatusBadge } from '../components/Feedback.jsx';
import DataTable from '../components/DataTable.jsx';
import { errorMessage, SessionExpired } from '../hooks/useApi.js';

export default function ApiKeys({ userId, path, request, onSignOut }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  const [query] = useDebouncedValue(search.trim(), 250);
  const queryClient = useQueryClient();
  const queryKey = ['project-api-keys', userId, path];
  const { data, error, isPending, refetch } = useQuery({
    queryKey: [...queryKey, page, query, activeOnly],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ page: String(page), search: query, active_only: String(activeOnly) });
      return request({ url: `${path}/page?${params}`, signal });
    },
    retry: false,
  });
  const [target, setTarget] = useState(null);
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
      setPage(1);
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
          {data && <Badge color="teal" variant="light">{data.active} active</Badge>}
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
        <Group gap="sm">
            <TextInput type="search" aria-label="Search API keys" placeholder="Search by name or prefix"
              style={{ flex: '1 1 15rem' }} maxLength={120} value={search} onChange={(event) => { setPage(1); setSearch(event.currentTarget.value); }} />
            <Checkbox label="Active only" checked={activeOnly} onChange={(event) => { setPage(1); setActiveOnly(event.currentTarget.checked); }} />
        </Group>
        {data && <DataTable label="Project API keys" rows={data.items}
          pagination={{ page, total: data.total, onChange: setPage }}
          empty={query || activeOnly ? 'No keys match the current filters.' : 'No API keys yet.'} columns={[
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
