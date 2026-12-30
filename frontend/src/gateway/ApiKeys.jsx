import { useEffect, useState } from 'react';
import { Alert, Badge, Button, CopyButton, Group, Loader, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../session.js';

export default function ApiKeys({ userId, path, request, onSignOut }) {
  const queryClient = useQueryClient();
  const queryKey = ['project-api-keys', userId, path];
  const { data: keys, error, isPending, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => request({ url: path, signal }),
    retry: false,
  });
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
      setIssued({ id: result.id, secret: result.secret });
      form.reset();
    });
  }

  function revoke(id) {
    void update({ url: `${path}/${id}`, method: 'delete' }, () => {
      setIssued((current) => current?.id === id ? null : current);
    });
  }

  return (
    <Paper withBorder p="lg">
      <Stack>
        <Title order={3}>Project API keys</Title>
        {isPending && <Loader aria-label="Loading project API keys" />}
        {error && !(error instanceof SessionExpired) && (
          <Alert color="red" role="alert">
            <Group justify="space-between">
              <Text>{errorMessage(error, 'Could not load project keys.')}</Text>
              <Button type="button" variant="default" onClick={() => refetch()}>Retry</Button>
            </Group>
          </Alert>
        )}
        {keys?.length === 0 && <Text c="dimmed">No API keys yet.</Text>}
        {keys?.map((key) => (
          <Group key={key.id} justify="space-between" align="start">
            <div>
              <Text fw={600} style={{ overflowWrap: 'anywhere' }}>{key.name}</Text>
              <Text c="dimmed" size="sm">{key.prefix}…</Text>
            </div>
            {key.revoked_at ? <Badge color="gray">Revoked</Badge> : (
              <Button type="button" color="red" variant="subtle" size="xs" disabled={pending}
                aria-label={`Revoke ${key.name}`} onClick={() => revoke(key.id)}>Revoke</Button>
            )}
          </Group>
        ))}
        <form onSubmit={create}>
          <Stack>
            <TextInput name="name" label="API key name" required maxLength={120} />
            <Button type="submit" loading={pending}>Create API key</Button>
          </Stack>
        </form>
        {failure && <Alert color="red" role="alert">{failure}</Alert>}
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
