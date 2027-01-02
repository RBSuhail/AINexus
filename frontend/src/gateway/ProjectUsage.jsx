import { useEffect, useState } from 'react';
import { Badge, Button, Drawer, Group, Paper, Progress, Select, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../hooks/useApi.js';
import DataTable from '../components/DataTable.jsx';
import { Loading, LoadError } from '../components/Feedback.jsx';
import { duration, formatUsd } from './usage.js';
import styles from './Gateway.module.css';
import RequestTrace from './RequestTrace.jsx';

function ActivityChart({ daily }) {
  const highest = Math.max(1, ...daily.map(({ requests }) => requests));
  return <Stack gap="xs">
    <Title order={2}>Requests by day</Title>
    <div className={styles.requestChart} role="list" aria-label="Daily requests in UTC">
      {daily.map(({ day, requests }) => (
        <div key={day} role="listitem" aria-label={`${day}: ${requests} requests`} title={`${day} · ${requests} requests`}>
          <div style={{ height: `${requests / highest * 100}%` }} />
        </div>
      ))}
    </div>
    <Group justify="space-between" gap="xs">
      <Text size="xs" c="dimmed">{daily[0].day}</Text>
      <Text size="xs" c="dimmed">{daily.at(-1).day} UTC</Text>
    </Group>
  </Stack>;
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

export default function ProjectUsage({ userId, path, request, onSignOut, overview, navigate }) {
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [debouncedSearch] = useDebouncedValue(search.trim(), 250);
  const [trace, setTrace] = useState(null);
  const [days, setDays] = useState('7');
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['project-usage', userId, path, days],
    queryFn: ({ signal }) => request({ url: `${path}?days=${days}`, signal }),
    retry: false,
  });

  const tracePage = useQuery({
    queryKey: ['project-traces', userId, path, days, debouncedSearch, status, page],
    enabled: !overview,
    retry: false,
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ days, search: debouncedSearch, page: String(page) });
      if (status !== 'all') query.set('status', status);
      return request({ url: `${path.slice(0, -"/usage".length)}/traces?${query}`, signal });
    },
  });

  useEffect(() => {
    if (error instanceof SessionExpired || tracePage.error instanceof SessionExpired) onSignOut();
  }, [error, tracePage.error, onSignOut]);

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="end">
        <Select label="Usage period" data={[
          { value: '1', label: 'Last 24 hours' },
          { value: '7', label: 'Last 7 days' },
          { value: '30', label: 'Last 30 days' },
        ]} value={days} onChange={(value) => { setPage(1); setDays(value); }} allowDeselect={false} />
        <Button variant="default" loading={isFetching || tracePage.isFetching} onClick={() => {
          void refetch();
          if (!overview) void tracePage.refetch();
        }}>Refresh usage</Button>
      </Group>
      {isPending && <Loading label="Loading usage…" />}
      {error && !(error instanceof SessionExpired) && (
        <LoadError message={errorMessage(error, 'Could not load project usage.')} retry={refetch} />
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
          {data.daily?.length > 0 && <Paper withBorder p="md"><ActivityChart daily={data.daily} /></Paper>}
          <Paper withBorder p="md">
            <Stack gap="sm">
              <Title order={2}>Request outcomes</Title>
              {data.requests ? <Progress.Root size="lg" aria-label="Request outcomes">
                <Progress.Section color="teal" value={data.completed / data.requests * 100} aria-label={`${data.completed} completed`} />
                <Progress.Section color="red" value={data.failed / data.requests * 100} aria-label={`${data.failed} failed`} />
                <Progress.Section color="gray" value={Math.max(0, data.requests - data.completed - data.failed) / data.requests * 100}
                  aria-label={`${Math.max(0, data.requests - data.completed - data.failed)} other`} />
              </Progress.Root> : <Text size="sm" c="dimmed">No requests in this period.</Text>}
              {overview && <Group><Button variant="light" onClick={() => navigate('usage')}>Explore traces</Button>
                <Button variant="default" onClick={() => navigate('playground')}>Open playground</Button></Group>}
            </Stack>
          </Paper>
          {!overview && <Stack gap="sm">
            <Title order={2}>Project requests</Title>
            <Group align="end">
              <TextInput label="Filter project requests" placeholder="Model or request ID" value={search}
                maxLength={120} onChange={(event) => { setPage(1); setSearch(event.currentTarget.value); }} />
              <Select label="Request status" value={status} allowDeselect={false} onChange={(value) => { setPage(1); setStatus(value); }}
                data={[{ value: 'all', label: 'All statuses' }, 'completed', 'failed', 'running', 'cancelled']} />
            </Group>
            {tracePage.isPending && <Loading label="Loading requests…" />}
            {tracePage.error && !(tracePage.error instanceof SessionExpired) &&
              <LoadError message={errorMessage(tracePage.error, 'Could not load project requests.')} retry={tracePage.refetch} />}
            {tracePage.data && <DataTable label="Project requests" rows={tracePage.data.items}
              pagination={{ page, onChange: setPage, total: tracePage.data.total }}
              empty="No requests match these filters."
              columns={[
                { title: 'Model', render: (item) => <Text size="sm">{item.model}</Text> },
                { title: 'Status', render: (item) => <Badge variant="light" color={item.status === 'completed' ? 'teal' : item.status === 'failed' ? 'red' : 'gray'}>{item.status}</Badge> },
                { title: 'Started', render: (item) => new Date(item.started_at).toLocaleString() },
                { title: 'Duration', render: (item) => item.finished_at ? `${duration(item.started_at, item.finished_at)} ms` : '—' },
                { title: 'Trace', render: (item) => <Button size="xs" variant="subtle" onClick={() => setTrace(item)}>View trace</Button> },
              ]} />}
          </Stack>}
          <Drawer opened={Boolean(trace)} onClose={() => setTrace(null)} title="Request trace" position="right" size="lg">
            {trace && <RequestTrace trace={trace} />}
          </Drawer>
        </>
      )}
    </Stack>
  );
}
