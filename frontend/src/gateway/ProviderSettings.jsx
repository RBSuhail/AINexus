import { useEffect, useState } from 'react';
import {
  Alert, Badge, Button, Card, Checkbox, Group, Loader, PasswordInput, SimpleGrid, Stack, Text, TextInput, Title,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../session.js';

const PROVIDERS = [
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'groq', label: 'Groq' },
];

function ProviderForm({ provider, configuration, available, save }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setPending(true);
    setError('');
    try {
      await save(provider.id, {
        model: values.get('model').trim(),
        enabled: values.has('enabled'),
        api_key: values.get('api_key')?.trim() || null,
      });
      form.elements.api_key.value = '';
    } catch (error) {
      if (!(error instanceof SessionExpired)) {
        setError(errorMessage(error, 'Could not save the provider configuration.'));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Card withBorder p="md">
      <form onSubmit={submit}>
        <Stack>
          <Group justify="space-between">
            <Title order={2}>{provider.label}</Title>
            <Badge variant="light" color={available && configuration?.enabled ? 'teal' : 'gray'}>
              {available && configuration?.enabled ? 'Enabled' : 'Off'}
            </Badge>
          </Group>
          {configuration && (
            <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              Gateway model ID · {provider.id}/{configuration.model}
            </Text>
          )}
          <TextInput name="model" label={`${provider.label} model`} defaultValue={configuration?.model}
            required maxLength={100} />
          <PasswordInput name="api_key" aria-label={`${provider.label} API key`}
            label={`${provider.label} API key`} minLength={8} maxLength={1024} autoComplete="off"
            required={!configuration} disabled={!available}
            description={configuration ? 'Leave blank to keep the saved key.' : undefined} />
          <Checkbox name="enabled" label={`Enable ${provider.label} requests`}
            defaultChecked={available && configuration?.enabled} disabled={!available} />
          {error && <Alert color="red" role="alert">{error}</Alert>}
          <Button type="submit" loading={pending} disabled={!available && !configuration}>
            Save {provider.label}
          </Button>
        </Stack>
      </form>
    </Card>
  );
}

export default function ProviderSettings({ userId, organizationId, request, onSignOut }) {
  const path = `/organizations/${organizationId}/providers`;
  const queryKey = ['provider-configurations', userId, organizationId];
  const queryClient = useQueryClient();
  const { data, isPending, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => request({ url: path, signal }),
    retry: false,
  });

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  async function save(provider, data) {
    try {
      const configuration = await request({ url: `${path}/${provider}`, method: 'put', data });
      queryClient.setQueryData(queryKey, (current) => ({
        ...current,
        providers: [...current.providers.filter((item) => item.provider !== provider), configuration],
      }));
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      throw error;
    }
  }

  return (
    <Stack>
      {isPending && <Loader aria-label="Loading provider configurations" />}
      {error && !(error instanceof SessionExpired) && (
        <Alert color="red" role="alert">
          <Stack>
            <Text>{errorMessage(error, 'Could not load provider configurations.')}</Text>
            <Button type="button" variant="default" onClick={() => refetch()}>Retry</Button>
          </Stack>
        </Alert>
      )}
      {data && (
        <>
          {!data.encryption_available && (
            <Alert>Set PROVIDER_ENCRYPTION_KEY on the server to enable live providers.</Alert>
          )}
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
            {PROVIDERS.map((provider) => {
              const configuration = data.providers.find((item) => item.provider === provider.id);
              return <ProviderForm key={`${provider.id}:${configuration?.updated_at ?? ''}`}
                provider={provider} configuration={configuration} available={data.encryption_available} save={save} />;
            })}
          </SimpleGrid>
        </>
      )}
    </Stack>
  );
}
