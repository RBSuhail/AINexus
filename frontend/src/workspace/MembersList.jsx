import { useEffect, useState } from 'react';
import { Badge, Group, Paper, Stack, TextInput, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import DataTable from './DataTable.jsx';
import { LoadError, Loading } from './Feedback.jsx';
import { errorMessage, SessionExpired } from '../session.js';

export default function MembersList({ organizationId, userId, request, onSignOut }) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['organization-members', userId, organizationId],
    queryFn: ({ signal }) => request({ url: `/organizations/${organizationId}/members`, signal }),
    retry: false,
  });

  const invitations = useQuery({
    queryKey: ['pending-invitations', userId, organizationId],
    queryFn: ({ signal }) => request({ url: `/organizations/${organizationId}/invitations`, signal }),
    retry: false,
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
          rows={invitations.data.map((item, index) => ({ ...item, id: index }))} empty="No pending invitations."
          columns={[
            { title: 'Invitee', render: (item) => item.email },
            { title: 'Role', render: (item) => <Badge variant="light" tt="capitalize">{item.role}</Badge> },
            { title: 'Expires', render: (item) => new Date(item.expires_at).toLocaleDateString() },
          ]} />}
      </Stack>
    </Paper>
  );
}
