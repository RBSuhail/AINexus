import { useEffect, useRef, useState } from 'react';
import {
  Alert, Button, CopyButton, Group, Paper, PasswordInput, Select, Stack, Text, Textarea, Title,
} from '@mantine/core';
import { IconArrowUpRight, IconCheck, IconCopy, IconMessage2, IconRefresh, IconSend } from '@tabler/icons-react';
import styles from './Gateway.module.css';
import { listGatewayModels, MOCK_MODEL, streamChat } from './chat.js';

export default function Playground() {
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [models, setModels] = useState([MOCK_MODEL]);
  const [model, setModel] = useState(MOCK_MODEL);
  const [loadingModels, setLoadingModels] = useState(false);
  const activeRequest = useRef(null);
  const modelRequest = useRef(null);

  useEffect(() => () => {
    const controller = activeRequest.current;
    activeRequest.current = null;
    controller?.abort();
    modelRequest.current?.abort();
    modelRequest.current = null;
  }, []);

  function resetModels() {
    modelRequest.current?.abort();
    modelRequest.current = null;
    setModels([MOCK_MODEL]);
    setModel(MOCK_MODEL);
    setLoadingModels(false);
  }

  async function loadModels(event) {
    const input = event.currentTarget.form.elements.key;
    if (!input.reportValidity()) return;
    const key = input.value.trim();
    if (!key) return;
    modelRequest.current?.abort();
    const controller = new AbortController();
    modelRequest.current = controller;
    setError('');
    setLoadingModels(true);
    try {
      const available = await listGatewayModels({ key, signal: controller.signal });
      if (!controller.signal.aborted) {
        setModels(available);
        setModel((current) => available.includes(current) ? current : MOCK_MODEL);
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message || 'Could not load gateway models.');
    } finally {
      if (modelRequest.current === controller) {
        modelRequest.current = null;
        setLoadingModels(false);
      }
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (activeRequest.current) return;
    const values = new FormData(event.currentTarget);
    const prompt = values.get('prompt').trim();
    const key = values.get('key').trim();
    if (!prompt || !key) return;

    const controller = new AbortController();
    activeRequest.current = controller;
    setResult('');
    setError('');
    setBusy(true);
    setStatus('Receiving response…');
    try {
      let cacheHit = false;
      for await (const text of streamChat({
        key, prompt, model, signal: controller.signal,
        onCacheStatus: (value) => { cacheHit = value === 'HIT'; },
      })) {
        if (!controller.signal.aborted) setResult((current) => current + text);
      }
      if (!controller.signal.aborted) setStatus(cacheHit ? 'Response served from cache.' : 'Response finished.');
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error.message || 'The gateway request failed.');
        setStatus('');
      }
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setBusy(false);
        if (controller.signal.aborted) setStatus('Response stopped.');
      }
    }
  }

  return (
    <div className={styles.playground}>
      <Paper withBorder p="lg" className={styles.panel}>
        <Stack gap="lg">
          <Group gap="sm" wrap="nowrap">
            <span className={styles.panelIcon}><IconArrowUpRight size={19} stroke={1.8} aria-hidden /></span>
            <Title order={2}>Request</Title>
          </Group>
          <form onSubmit={submit}>
            <Stack>
              <PasswordInput name="key" label="Gateway API key" required maxLength={49} autoComplete="off"
                placeholder="Paste a project API key" onChange={resetModels}
                description="The key determines which project the request uses." />
              <div className={styles.modelRow}>
                <Select label="Model" data={models} value={model} onChange={setModel}
                  allowDeselect={false} disabled={busy} />
                <Button type="button" variant="default" loading={loadingModels} disabled={busy}
                  leftSection={<IconRefresh size={16} aria-hidden />} onClick={loadModels}>Load models</Button>
              </div>
              <Textarea name="prompt" label="Prompt" required maxLength={8192} autosize minRows={6} maxRows={12}
                placeholder="Enter a message to send to the model…" />
              <Group>
                <Button type="submit" loading={busy} leftSection={<IconSend size={16} aria-hidden />}>
                  Send prompt
                </Button>
                {busy && (
                  <Button type="button" variant="default" onClick={() => activeRequest.current?.abort()}>
                    Stop
                  </Button>
                )}
              </Group>
            </Stack>
          </form>
        </Stack>
      </Paper>
      <Paper withBorder p="lg" className={styles.panel} component="section" aria-labelledby="response-heading">
        <div className={styles.responsePanel}>
          <Group justify="space-between">
            <Group gap="sm" wrap="nowrap">
              <span className={styles.panelIcon}><IconMessage2 size={19} stroke={1.8} aria-hidden /></span>
              <Title order={2} id="response-heading">Response</Title>
            </Group>
            {result && !busy && (
              <CopyButton value={result}>
                {({ copied, copy }) => (
                  <Button variant="subtle" size="xs" onClick={copy}
                    leftSection={copied ? <IconCheck size={15} aria-hidden /> : <IconCopy size={15} aria-hidden />}>
                    {copied ? 'Copied' : 'Copy response'}
                  </Button>
                )}
              </CopyButton>
            )}
          </Group>
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {result && <Text className={styles.responseText}>{result}</Text>}
          {!result && !error && (
            <div className={styles.responseEmpty}>
              <IconMessage2 size={32} stroke={1.45} aria-hidden />
              <Text size="sm">{busy ? 'Waiting for the model…' : 'Send a prompt to see the model reply here.'}</Text>
            </div>
          )}
          <Text size="sm" role="status" className={styles.responseStatus}>{status}</Text>
        </div>
      </Paper>
    </div>
  );
}
