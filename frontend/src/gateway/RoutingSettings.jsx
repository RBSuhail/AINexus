import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Group, Paper, Select, Switch, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../hooks/useApi.js';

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
        <Title order={2}>Model fallback</Title>
        <Text size="sm" c="dimmed">Select nexus-auto in the playground to use this policy.</Text>
        <Group gap="xs" aria-label="Saved routing policy">
          <Badge variant="light" tt="none">nexus-auto</Badge>
          <Text size="sm" aria-hidden>→</Text>
          <Badge variant="outline" tt="none">{policy.primary_model ?? 'Routing disabled'}</Badge>
          {policy.fallback_model && <><Text size="xs">On eligible failure →</Text>
            <Badge variant="outline" tt="none">{policy.fallback_model}</Badge></>}
        </Group>
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          <Select label="Primary model" placeholder="Routing disabled" data={options}
            value={primary} clearable disabled={pending} onChange={(value) => {
              setPrimary(value);
              if (!value || value === fallback) setFallback(null);
            }} />
          <Select label="Fallback model" placeholder="No fallback"
            data={options.filter((option) => option.value !== primary)}
            value={fallback} clearable disabled={!primary || pending} onChange={setFallback} />
        </SimpleGrid>
        {error && <Alert color="red" role="alert">{error}</Alert>}
        <Button type="submit" loading={pending}>Save routing</Button>
      </Stack>
    </form>
  );
}

function RateLimitForm({ policy, save }) {
  const [limit, setLimit] = useState(String(policy.rate_limit_override || policy.default_requests_per_minute || 60));
  const [mode, setMode] = useState(policy.rate_limit_override === null ? 'default'
    : policy.rate_limit_override === 0 ? 'off' : 'custom');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const amount = mode === 'default' ? null : mode === 'off' ? 0 : Number(limit);
  const valid = amount === null || (Number.isInteger(amount) && amount >= (mode === 'custom' ? 1 : 0) && amount <= 2147483647);
  const current = policy.requests_per_minute;

  async function submit(event) {
    event.preventDefault();
    if (!valid) return;
    setPending(true);
    setError('');
    try {
      await save({ requests_per_minute: amount });
    } catch (error) {
      if (!(error instanceof SessionExpired)) {
        setError(errorMessage(error, 'Could not save the chat rate limit.'));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Stack>
        <Title order={2}>Chat rate limit</Title>
        <Text size="sm">
          {current > 0
            ? `${current} requests per minute shared by all project keys.`
            : 'Current limit: Off.'}
        </Text>
        <Select label="Rate limit mode" value={mode} onChange={setMode} allowDeselect={false} disabled={pending}
          data={[{ value: 'default', label: `Server default (${policy.default_requests_per_minute || 'off'})` },
            { value: 'custom', label: 'Custom limit' }, { value: 'off', label: 'Off' }]} />
        {mode === 'custom' && <TextInput label="Requests per minute" type="number" min={1} max={2147483647} step={1}
          required value={limit} onChange={(event) => setLimit(event.currentTarget.value)} disabled={pending} />}
        {error && <Alert color="red" role="alert">{error}</Alert>}
        <Button type="submit" loading={pending} disabled={!valid}>Save rate limit</Button>
      </Stack>
    </form>
  );
}

function CacheForm({ ttl, save }) {
  const [enabled, setEnabled] = useState(ttl > 0);
  const [seconds, setSeconds] = useState(String(ttl || 60));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const amount = enabled ? Number(seconds) : 0;
  const valid = Number.isInteger(amount) && amount >= (enabled ? 1 : 0) && amount <= 3600;

  async function submit(event) {
    event.preventDefault();
    if (!valid) return;
    setPending(true);
    setError('');
    try {
      await save({ ttl_seconds: amount });
    } catch (error) {
      if (!(error instanceof SessionExpired)) {
        setError(errorMessage(error, 'Could not save the response cache settings.'));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Stack>
        <Title order={2}>Response cache</Title>
        <Text size="sm">
          {ttl ? `Responses can be reused for ${ttl} seconds by the same gateway key.` : 'Current cache: Off.'}
        </Text>
        <Switch label="Enable response caching" checked={enabled} disabled={pending}
          onChange={(event) => setEnabled(event.currentTarget.checked)} />
        {enabled && <TextInput label="Keep responses for (seconds)" type="number" min={1} max={3600}
          step={1} required value={seconds} disabled={pending}
          onChange={(event) => setSeconds(event.currentTarget.value)}
          description="Caching applies when a model is selected directly." />}
        {error && <Alert color="red" role="alert">{error}</Alert>}
        <Button type="submit" loading={pending} disabled={!valid}>Save cache settings</Button>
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
      queryClient.setQueryData(queryKey, (current) => {
        if (!current) return saved;
        if (url === path) {
          return {
            ...current,
            primary_model: saved.primary_model,
            fallback_model: saved.fallback_model,
          };
        }
        if (url === `${path}/cache`) {
          return { ...current, cache_ttl_seconds: saved.cache_ttl_seconds };
        }
        return {
          ...current,
          requests_per_minute: saved.requests_per_minute,
          rate_limit_override: saved.rate_limit_override,
          default_requests_per_minute: saved.default_requests_per_minute,
        };
      });
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      throw error;
    }
  }

  const models = ['nexus-mock'];
  if (providers.data?.encryption_available) {
    for (const provider of providers.data.providers) {
      if (provider.enabled) models.push(...(provider.gateway_models ?? [`${provider.provider}/${provider.model}`]));
    }
  }

  return (
    <Stack>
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
        <>
          <Paper withBorder p="lg">
            <RoutingForm key={JSON.stringify([policy.data.primary_model, policy.data.fallback_model])}
              policy={policy.data} models={models} save={(data) => save(path, data)} />
          </Paper>
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            <Paper withBorder p="lg">
              <RateLimitForm key={policy.data.rate_limit_override ?? 'default'}
                policy={policy.data} save={(data) => save(`${path}/rate-limit`, data)} />
            </Paper>
            <Paper withBorder p="lg">
              <CacheForm key={policy.data.cache_ttl_seconds} ttl={policy.data.cache_ttl_seconds}
                save={(data) => save(`${path}/cache`, data)} />
            </Paper>
          </SimpleGrid>
        </>
      )}
    </Stack>
  );
}
