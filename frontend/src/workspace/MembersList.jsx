import { useEffect, useState } from 'react';
import { Badge, Button, Group, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import DataTable from '../components/DataTable.jsx';
import { ConfirmDialog, LoadError, Loading } from '../components/Feedback.jsx';
import { errorMessage, SessionExpired } from '../hooks/useApi.js';

export default function MembersList({ organizationId, userId, role, request, onSignOut }) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['organization-members', userId, organizationId],
    queryFn: ({ signal }) => request({ url: `/organizations/${organizationId}/members`, signal }),
    retry: false,
  });

  const [target, setTarget] = useState(null);
  const queryClient = useQueryClient();
  const invitationsKey = ['pending-invitations', userId, organizationId];
  const invitations = useQuery({
    queryKey: invitationsKey,
    queryFn: ({ signal }) => request({ url: `/organizations/${organizationId}/invitations`, signal }),
    retry: false,
  });

  const revoke = useMutation({
    mutationFn: (id) => request({ url: `/organizations/${organizationId}/invitations/${id}`, method: 'delete' }),
    onSuccess: async (_, id) => {
      queryClient.setQueryData(invitationsKey, (rows = []) => rows.filter((row) => row.id !== id));
      await queryClient.invalidateQueries({ queryKey: invitationsKey });
      setTarget(null);
      notifications.show({ title: 'Invitation revoked', message: 'The invitation code can no longer be used.' });
    },
    onError: (failure) => { if (failure instanceof SessionExpired) onSignOut(); },
  });

  useEffect(() => {
    if (error instanceof SessionExpired || invitations.error instanceof SessionExpired) onSignOut();
  }, [error, invitations.error, onSignOut]);

  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const members = data?.filter(({ email, role }) => email.toLowerCase().includes(query) || role.includes(query));

  return (
    <Paper withBorder p="lg">
      <Stack>
        <Group gap="xs">
          <Title order={2}>Current members</Title>
          {data && <Badge variant="light">{data.length}</Badge>}
        </Group>
        {data?.length > 1 && (
          <TextInput type="search" aria-label="Search members" placeholder="Search by email or role"
            value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
        )}
        {isPending && <Loading label="Loading members…" />}
        {error && !(error instanceof SessionExpired) &&
          <LoadError message={errorMessage(error, 'Could not load members.')} retry={refetch} />}
        {members && <DataTable key={search} label="Organization members" rows={members}
          columns={[
            { title: 'Email', render: (member) => member.email },
            { title: 'Role', render: (member) => <Badge variant="light" tt="capitalize">{member.role}</Badge> },
          ]} />}
        <Title order={3}>Pending invitations</Title>
        {invitations.isPending && <Loading label="Loading invitations…" />}
        {invitations.isError && !(invitations.error instanceof SessionExpired) &&
          <LoadError message={errorMessage(invitations.error, 'Could not load invitations.')} retry={invitations.refetch} />}
        {invitations.data && <DataTable label="Pending invitations"
          rows={invitations.data} empty="No pending invitations."
          columns={[
            { title: 'Invitee', render: (item) => item.email },
            { title: 'Role', render: (item) => <Badge variant="light" tt="capitalize">{item.role}</Badge> },
            { title: 'Expires', render: (item) => new Date(item.expires_at).toLocaleDateString() },
            { title: 'Actions', render: (item) => (item.role !== 'admin' || role === 'owner') && (
              <Button size="xs" variant="subtle" color="red" onClick={() => { revoke.reset(); setTarget(item); }}>
                Revoke
              </Button>
            ) },
          ]} />}
        <ConfirmDialog opened={Boolean(target)} title="Revoke invitation?" confirmLabel="Revoke invitation"
          pending={revoke.isPending} onClose={() => setTarget(null)}
          error={revoke.error ? errorMessage(revoke.error, 'Could not revoke the invitation.') : undefined}
          onConfirm={() => { if (target) revoke.mutate(target.id); }}>
          <Text size="sm">The invitation for {target?.email} will no longer be usable.</Text>
        </ConfirmDialog>
      </Stack>
    </Paper>
  );
}
