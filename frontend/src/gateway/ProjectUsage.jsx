import { useEffect, useState } from 'react';
import { Accordion, Alert, Badge, Button, Group, Paper, Select, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../session.js';
import { formatUsd } from './usage.js';
import styles from './Gateway.module.css';

function RequestTrace({ trace }) {
  const elapsed = trace.finished_at
    ? Date.parse(trace.finished_at) - Date.parse(trace.started_at)
    : null;

  const colors = { completed: 'teal', failed: 'red', running: 'blue', cancelled: 'gray' };
  return (
    <Accordion.Item value={trace.id}>
      <Accordion.Control>
        <Group gap="sm" wrap="wrap">
          <Text size="sm" fw={650} style={{ overflowWrap: 'anywhere' }}>{trace.model}</Text>
          <Badge variant="light" color={colors[trace.status] ?? 'gray'}>{trace.status}</Badge>
          {trace.cached && <Badge variant="light" color="violet">Cache hit</Badge>}
          <Text size="xs" c="dimmed">
            {new Date(trace.started_at).toLocaleString()}
            {elapsed !== null && ` · ${elapsed} ms`}
          </Text>
        </Group>
      </Accordion.Control>
      <Accordion.Panel>
        <Stack gap="xs">
          <Text size="xs" c="dimmed" className={styles.traceIdentity}>{trace.id}</Text>
          {trace.input_tokens !== null && (
            <Text size="sm">{trace.input_tokens} input / {trace.output_tokens} output tokens</Text>
          )}
          {trace.error_code && <Text size="sm">{trace.error_code}</Text>}
          {trace.attempts.map((attempt) => (
            <Text size="sm" key={attempt.number} style={{ overflowWrap: 'anywhere' }}>
              Attempt {attempt.number} · {attempt.model} · {attempt.status}
              {attempt.estimated_usd !== null && ` · ${formatUsd(attempt.estimated_usd)} estimated`}
              {attempt.error_code && ` · ${attempt.error_code}`}
            </Text>
          ))}
        </Stack>
      </Accordion.Panel>
    </Accordion.Item>
  );
}

function Metric({ label, value, detail }) {
  return (
    <Paper withBorder p="md" className={styles.metric}>
      <Stack gap={6}>
        <Text size="sm" fw={550} c="dimmed">{label}</Text>
        <Text className={styles.metricNumber}>{value}</Text>
        <Text size="xs" c="dimmed">{detail}</Text>
      </Stack>
    </Paper>
  );
}

export default function ProjectUsage({ userId, path, request, onSignOut }) {
  const [days, setDays] = useState('7');
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['project-usage', userId, path, days],
    queryFn: ({ signal }) => request({ url: `${path}?days=${days}`, signal }),
    retry: false,
  });

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="end">
        <Select label="Usage period" data={[
          { value: '1', label: 'Last 24 hours' },
          { value: '7', label: 'Last 7 days' },
          { value: '30', label: 'Last 30 days' },
        ]} value={days} onChange={setDays} allowDeselect={false} />
        <Button variant="default" loading={isFetching} onClick={() => refetch()}>Refresh usage</Button>
      </Group>
      {isPending && <Text c="dimmed">Loading usage…</Text>}
      {error && !(error instanceof SessionExpired) && (
        <Alert color="red" role="alert">{errorMessage(error, 'Could not load project usage.')}</Alert>
      )}
      {data && (
        <>
          <SimpleGrid cols={{ base: 2, lg: 4 }} spacing="sm">
            <Metric label="Requests" value={data.requests.toLocaleString()}
              detail={`${data.completed} completed · ${data.failed} failed`} />
            <Metric label="Tokens" value={(data.input_tokens + data.output_tokens).toLocaleString()}
              detail={`${data.input_tokens.toLocaleString()} in / ${data.output_tokens.toLocaleString()} out`} />
            <Metric label="Cache hits" value={data.cache_hits.toLocaleString()} detail="Responses served from cache" />
            <Metric label="Estimated cost" value={formatUsd(data.estimated_usd)}
              detail={data.attempts_without_estimate > 0
                ? `${data.attempts_without_estimate} attempts without an estimate` : 'Priced provider attempts'} />
          </SimpleGrid>
          <Paper withBorder p="lg" className={styles.panel}>
            <Stack>
              <Title order={2}>Recent requests</Title>
              {!data.recent_requests.length ? <Text c="dimmed">No chat requests in this period.</Text> : (
                <Accordion variant="separated">
                  {data.recent_requests.map((trace) => <RequestTrace key={trace.id} trace={trace} />)}
                </Accordion>
              )}
            </Stack>
          </Paper>
        </>
      )}
    </Stack>
  );
}
