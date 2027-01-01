import { useEffect } from 'react';
import { Alert, Badge, Button, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../session.js';

export default function MembersList({ organizationId, userId, request, onSignOut }) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['organization-members', userId, organizationId],
    queryFn: ({ signal }) => request({ url: `/organizations/${organizationId}/members`, signal }),
    retry: false,
  });

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  return (
    <Paper withBorder p="lg">
      <Stack>
        <Title order={2}>Current members</Title>
        {isPending && <Loader size="sm" aria-label="Loading members" />}
        {error && !(error instanceof SessionExpired) && (
          <Alert color="red" role="alert">
            <Stack gap="sm">
              <Text>{errorMessage(error, 'Could not load members.')}</Text>
              <Button variant="default" onClick={() => refetch()}>Retry</Button>
            </Stack>
          </Alert>
        )}
        {data?.map(({ id, email, role }) => (
          <Group key={id} justify="space-between" gap="xs">
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>{email}</Text>
            <Badge variant="light" tt="none"
              color={role === 'owner' || role === 'admin' ? 'indigo' : 'gray'}>
              {role.charAt(0).toUpperCase() + role.slice(1)}
            </Badge>
          </Group>
        ))}
      </Stack>
    </Paper>
  );
}
