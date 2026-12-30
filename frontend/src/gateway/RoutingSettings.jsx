import { useEffect, useState } from 'react';
import { Alert, Button, Paper, Select, Stack, Text, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../session.js';

function RoutingForm({ policy, models, save }) {
  const [primary, setPrimary] = useState(policy.primary_model);
  const [fallback, setFallback] = useState(policy.fallback_model);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const options = [...new Set([...models, primary, fallback].filter(Boolean))].map((model) => ({
    value: model,
    label: models.includes(model) ? model : `${model} (unavailable)`,
    disabled: !models.includes(model),
  }));

  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await save({ primary_model: primary, fallback_model: fallback });
    } catch (error) {
      if (!(error instanceof SessionExpired)) {
        setError(errorMessage(error, 'Could not save the routing policy.'));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Stack>
        <Text size="sm" c="dimmed">Select nexus-auto in the playground to use this policy.</Text>
        <Select label="Primary model" placeholder="Routing disabled" data={options}
          value={primary} clearable disabled={pending} onChange={(value) => {
            setPrimary(value);
            if (!value || value === fallback) setFallback(null);
          }} />
        <Select label="Fallback model" placeholder="No fallback"
          data={options.filter((option) => option.value !== primary)}
          value={fallback} clearable disabled={!primary || pending} onChange={setFallback} />
        {error && <Alert color="red" role="alert">{error}</Alert>}
        <Button type="submit" loading={pending}>Save routing</Button>
      </Stack>
    </form>
  );
}

export default function RoutingSettings({ path, userId, organizationId, request, onSignOut }) {
  const queryClient = useQueryClient();
  const queryKey = ['routing-policy', userId, path];
  const policy = useQuery({
    queryKey,
    queryFn: ({ signal }) => request({ url: path, signal }),
    retry: false,
  });
  const providers = useQuery({
    queryKey: ['provider-configurations', userId, organizationId],
    queryFn: ({ signal }) => request({ url: `/organizations/${organizationId}/providers`, signal }),
    retry: false,
  });

  useEffect(() => {
    if (policy.error instanceof SessionExpired) onSignOut();
  }, [policy.error, onSignOut]);

  async function save(url, data) {
    try {
      const saved = await request({ url, method: 'put', data });
      queryClient.setQueryData(queryKey, saved);
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      throw error;
    }
  }

  const models = ['nexus-mock'];
  if (providers.data?.encryption_available) {
    for (const provider of providers.data.providers) {
      if (provider.enabled) models.push(`${provider.provider}/${provider.model}`);
    }
  }

  return (
    <Paper withBorder p="lg">
      <Stack>
        <Title order={3}>Project routing</Title>
        {policy.isPending && <Text size="sm">Loading routing policy…</Text>}
        {policy.error && !(policy.error instanceof SessionExpired) && (
          <Alert color="red" role="alert">
            <Stack>
              <Text>{errorMessage(policy.error, 'Could not load the routing policy.')}</Text>
              <Button type="button" variant="default" onClick={() => policy.refetch()}>Retry</Button>
            </Stack>
          </Alert>
        )}
        {policy.data && (
          <RoutingForm key={JSON.stringify(policy.data)}
            policy={policy.data} models={models} save={(data) => save(path, data)} />
        )}
      </Stack>
    </Paper>
  );
}
