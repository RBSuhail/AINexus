import { Stack, Text, Title } from '@mantine/core';
import { duration, formatUsd } from './usage.js';
import styles from './Gateway.module.css';

export default function RequestTrace({ trace }) {
  const elapsed = duration(trace.started_at, trace.finished_at);
  return <Stack>
    <Text size="sm" className={styles.traceIdentity}>{trace.id}</Text>
    <Text size="sm">{trace.model} · {trace.status}{elapsed === null ? '' : ` · ${elapsed} ms`}</Text>
    <Text size="sm">{trace.input_tokens ?? '—'} input tokens · {trace.output_tokens ?? '—'} output tokens</Text>
    {trace.error_code && <Text c="red" size="sm">{trace.error_code}</Text>}
    <Title order={3}>Provider attempt timeline</Title>
    {!trace.attempts.length && <Text size="sm" c="dimmed">No provider attempts recorded.</Text>}
    {trace.attempts.map((attempt) => {
      const offset = Math.max(0, Date.parse(attempt.started_at) - Date.parse(trace.started_at));
      const length = duration(attempt.started_at, attempt.finished_at);
      return <Stack gap={4} key={attempt.number}>
        <Text size="sm">{attempt.number}. {attempt.model} · {attempt.status}</Text>
        <Text size="xs" c="dimmed">+{offset} ms · {length === null ? 'In progress' : `${length} ms`}
          {attempt.estimated_usd != null && ` · ${formatUsd(attempt.estimated_usd)} estimated`}
          {attempt.error_code && ` · ${attempt.error_code}`}</Text>
        {elapsed > 0 && length !== null && <div className={styles.timelineTrack} aria-hidden>
          <span style={{ insetInlineStart: `${Math.min(100, offset / elapsed * 100)}%`,
            width: `${Math.max(0, Math.min(100 - offset / elapsed * 100, length / elapsed * 100))}%` }} />
        </div>}
      </Stack>;
    })}
  </Stack>;
}
