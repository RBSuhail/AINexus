import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Group, Paper, PasswordInput, Select, Stack, Text, Textarea, Title } from '@mantine/core';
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
      for await (const text of streamChat({ key, prompt, model, signal: controller.signal })) {
        if (!controller.signal.aborted) setResult((current) => current + text);
      }
      if (!controller.signal.aborted) setStatus('Response finished.');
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
    <Paper withBorder p="lg">
      <Stack>
        <div>
          <Title order={3}>Gateway playground</Title>
          <Text size="sm" c="dimmed">Try the offline mock or an enabled live model.</Text>
        </div>
        <form onSubmit={submit}>
          <Stack>
            <PasswordInput name="key" label="Gateway API key" required maxLength={49} autoComplete="off" onChange={resetModels}
              description="The key determines which project the request uses." />
            <Group align="end" grow>
              <Select label="Model" data={models} value={model} onChange={setModel} allowDeselect={false} />
              <Button type="button" variant="default" loading={loadingModels} disabled={busy}
                onClick={loadModels}>Load models</Button>
            </Group>
            <Textarea name="prompt" label="Prompt" required maxLength={8192} minRows={3} />
            <Group>
              <Button type="submit" loading={busy}>Send prompt</Button>
              {busy && (
                <Button type="button" variant="default" onClick={() => activeRequest.current?.abort()}>
                  Stop
                </Button>
              )}
            </Group>
          </Stack>
        </form>
        {error && <Alert color="red" role="alert">{error}</Alert>}
        {result && (
          <Stack gap="xs">
            <Text fw={600} size="sm">Response</Text>
            <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result}</Text>
          </Stack>
        )}
        <Text size="sm" role="status" c="dimmed">{status}</Text>
      </Stack>
    </Paper>
  );
}
