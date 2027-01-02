import { useState } from 'react';
import { Alert, Badge, Button, Code, CopyButton, Group, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MOCK_MODEL } from '../chat.js';
import { formatUsd } from '../usage.js';
import styles from './Playground.module.css';

const formats = ['Markdown', 'Raw', 'JSON'];

export function inspectJson(text) {
  const fenced = text.trim().match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i);
  return JSON.stringify(JSON.parse(fenced?.[1] ?? text), null, 2);
}

function ResponseBody({ text, format, streaming }) {
  if (format === 'Markdown') return <div className={styles.markdown}>
    <Markdown skipHtml disallowedElements={['img']} remarkPlugins={[remarkGfm]}
      components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}>
      {text}
    </Markdown>
  </div>;
  if (format === 'Raw') return <pre className={styles.raw}>{text}</pre>;
  try {
    return <Code block className={styles.raw}>{inspectJson(text)}</Code>;
  } catch {
    return <Stack gap="xs">
      <Text size="sm" c="dimmed">{streaming ? 'Waiting for complete JSON.' : 'The response is not valid JSON.'}</Text>
      <pre className={styles.raw}>{text}</pre>
    </Stack>;
  }
}

function traceCost(trace) {
  if (trace?.cached) return formatUsd(0);
  if (!trace?.attempts.length || trace.attempts.some((attempt) => attempt.estimated_usd == null)) return 'Unavailable';
  return formatUsd(trace.attempts.reduce((sum, attempt) => sum + Number(attempt.estimated_usd), 0));
}

function RunView({ run, loadTrace, openTrace, saveCase, index, userId, projectScope }) {
  const [format, setFormat] = useState('Markdown');
  const traceQuery = useQuery({
    queryKey: ['playground-trace', userId, projectScope, run.id],
    enabled: Boolean(loadTrace && run.id && run.status !== 'streaming'),
    queryFn: ({ signal }) => loadTrace(run.id, signal),
    retry: false,
    refetchInterval: ({ state }) => state.data?.status === 'running' && state.dataUpdateCount < 5 ? 400 : false,
  });
  const trace = traceQuery.data;
  const recordedModel = trace?.attempts.at(-1)?.model;
  const model = recordedModel ?? run.resolvedModel ?? run.model;
  const mock = model === MOCK_MODEL;
  const streaming = run.status === 'streaming';
  const metrics = [
    ['Elapsed (client)', run.latency == null ? '—' : `${run.latency.toLocaleString()} ms`],
    ['Input tokens', run.usage?.prompt_tokens?.toLocaleString() ?? '—'],
    ['Output tokens', run.usage?.completion_tokens?.toLocaleString() ?? '—'],
    ['Estimated cost', trace?.status === 'running' ? 'Pending' : traceQuery.isFetching ? 'Loading…' : traceCost(trace)],
    ['Cache', { HIT: 'Hit', MISS: 'Miss' }[run.cache] ?? 'Not reported'],
    ['Finish reason', run.finishReason ?? '—'],
    ['Request ID', run.id ?? '—'],
  ];

  return <section className={styles.run} aria-label={`Result ${index + 1}`}>
    <Stack gap="sm">
      <Group justify="space-between" gap="xs">
        <Text fw={600} size="sm" className={styles.wrap}>{model}</Text>
        <Badge variant="light" color={mock ? 'gray' : undefined}>{mock ? 'Offline mock' : 'Gateway'}</Badge>
      </Group>
      {model !== run.model && <Text size="xs" c="dimmed">Requested {run.model}</Text>}
      <Group justify="space-between" gap="xs">
        <SegmentedControl aria-label={`Response ${index + 1} format`} size="xs"
          data={formats} value={format} onChange={setFormat} />
        {run.text && !streaming && <CopyButton value={run.text}>
          {({ copied, copy }) => <Button size="compact-sm" variant="subtle" onClick={copy}>
            {copied ? 'Copied' : 'Copy response'}
          </Button>}
        </CopyButton>}
      </Group>
      <Text role="status" size="sm" c="dimmed">{{
        streaming: run.text ? 'Receiving response…' : 'Waiting for the model…',
        stopped: 'Response stopped.', failed: 'Request failed.', completed: 'Completed',
      }[run.status]}</Text>
      {run.error && <Alert color="red" role="alert">{run.error}</Alert>}
      {run.text && <ResponseBody text={run.text} format={format} streaming={streaming} />}
      {!run.text && run.status === 'completed' && <Text size="sm" c="dimmed">The model returned no text.</Text>}
      <dl className={styles.metrics}>
        {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {traceQuery.isError && <Text size="xs" c="dimmed">Could not read this request’s trace.</Text>}
      {loadTrace && run.id && !trace && !streaming && !traceQuery.isFetching && (
        <Text size="xs" c="dimmed">Trace access requires a recorded request in the selected project.</Text>
      )}
      <Group gap="xs">
        {trace && <Button size="compact-sm" variant="default" onClick={() => openTrace(trace)}>View trace</Button>}
        {saveCase && run.text && run.status === 'completed' && <Button size="compact-sm" variant="default"
          onClick={() => saveCase(run.text)}>Save as evaluation test case</Button>}
      </Group>
    </Stack>
  </section>;
}

export default function Response({ runs, ...props }) {
  return <section className={styles.panel} aria-labelledby="playground-response">
    <Group className={styles.panelHeader} justify="space-between">
      <Title order={2} id="playground-response">Response</Title>
      {runs.length === 2 && <Text size="xs" c="dimmed">Model comparison</Text>}
    </Group>
    {runs.length > 0 ? <div className={styles.results} data-compare={runs.length > 1}>
      {runs.map((run, index) => <RunView key={index} run={run} index={index} {...props} />)}
    </div> : <div className={styles.empty}>
      <Text fw={600}>Your response will appear here</Text>
      <Text size="sm" c="dimmed">Connect a gateway key, choose a model, and send a message.</Text>
    </div>}
  </section>;
}
