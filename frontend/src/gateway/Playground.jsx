import { useEffect, useRef, useState } from 'react';
import {
  Alert, Badge, Button, Code, CopyButton, Group, Modal, NumberInput, Paper, PasswordInput, Select, Stack, Text, Textarea, Title,
} from '@mantine/core';
import IconArrowUpRight from '@tabler/icons-react/icons/IconArrowUpRight';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import IconMessage2 from '@tabler/icons-react/icons/IconMessage2';
import IconRefresh from '@tabler/icons-react/icons/IconRefresh';
import IconSend from '@tabler/icons-react/icons/IconSend';
import styles from './Gateway.module.css';
import panel from '../workspace/ToolPanels.module.css';
import { exportChatCode, listGatewayModels, MOCK_MODEL, streamChat } from './chat.js';

const examples = [
  ['Explain a concept', 'Explain how a solar panel turns sunlight into electricity in three short bullets.'],
  ['Extract JSON', 'Extract the customer, issue and urgency as JSON. Sam cannot sign in and has a demo in 10 minutes.'],
  ['Write a reply', 'Write a friendly two-sentence reply to a customer whose order arrived damaged. Offer a replacement.'],
];

export default function Playground({ openKeys, initialPrompt }) {
  const [result, setResult] = useState('');
  const [prompt, setPrompt] = useState(initialPrompt ?? '');
  const [extraMessages, setExtraMessages] = useState([]);
  const [role, setRole] = useState('user');
  const [maxTokens, setMaxTokens] = useState('');
  const [exportCode, setExportCode] = useState(null);
  const [usage, setUsage] = useState(null);
  const nextMessage = useRef(0);
  const [responseModel, setResponseModel] = useState('');
  const promptInput = useRef(null);
  const [modelError, setModelError] = useState('');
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

  function insertExample(text) {
    setPrompt(text);
    promptInput.current?.focus();
  }

  function clearResponse() {
    setUsage(null);
    setResult('');
    setResponseModel('');
    setError('');
    setStatus('');
  }

  function resetModels() {
    modelRequest.current?.abort();
    modelRequest.current = null;
    setModelError('');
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
    setModelError('');
    setLoadingModels(true);
    try {
      const available = await listGatewayModels({ key, signal: controller.signal });
      if (!controller.signal.aborted) {
        setModels(available);
        setModel((current) => available.includes(current) ? current : MOCK_MODEL);
      }
    } catch (error) {
      if (!controller.signal.aborted) setModelError(error.message || 'Could not load gateway models.');
    } finally {
      if (modelRequest.current === controller) {
        modelRequest.current = null;
        setLoadingModels(false);
      }
    }
  }

  const messages = [
    ...extraMessages.map(({ role, content }) => ({ role, content: content.trim() })),
    { role, content: prompt.trim() },
  ];
  const validMessages = messages.every(({ content }) => content.length > 0 && [...content].length <= 8192)
    && messages.reduce((sum, { content }) => sum + [...content].length, 0) <= 65536;
  const validLimit = maxTokens === '' || (Number.isInteger(maxTokens) && maxTokens >= 1 && maxTokens <= 4096);
  const roles = ['system', 'developer', 'user', 'assistant'];

  function updateMessage(id, patch) {
    setExtraMessages((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  async function submit(event) {
    event.preventDefault();
    if (activeRequest.current || modelRequest.current) return;
    const values = new FormData(event.currentTarget);
    const key = values.get('key').trim();
    if (!validMessages || !validLimit || !key) return;

    const controller = new AbortController();
    activeRequest.current = controller;
    setUsage(null);
    setResult('');
    setResponseModel(model);
    setError('');
    setBusy(true);
    const started = performance.now();
    setStatus('Receiving response…');
    try {
      let cacheHit = false;
      for await (const text of streamChat({
        key, messages, model, maxTokens, signal: controller.signal,
          onUsage: setUsage, onModel: setResponseModel,
        onCacheStatus: (value) => { cacheHit = value === 'HIT'; },
      })) {
        if (!controller.signal.aborted) setResult((current) => current + text);
      }
      if (!controller.signal.aborted) {
        const seconds = ((performance.now() - started) / 1000).toFixed(2);
        setStatus(`${cacheHit ? 'Cache hit' : 'Completed'} · ${seconds} s`);
      }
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
          <Group justify="space-between" gap="xs">
            <Group gap="sm" wrap="nowrap">
              <span className={styles.panelIcon}><IconArrowUpRight size={19} stroke={1.8} aria-hidden /></span>
              <Title order={2}>Request</Title>
            </Group>
            {openKeys && !prompt && !responseModel && (
              <Button size="compact-sm" variant="subtle" onClick={openKeys}>Get API key</Button>
            )}
          </Group>
          <form onSubmit={submit}>
            <Stack>
              <Stack gap="sm" className={panel.inset}>
                <PasswordInput name="key" label="Gateway API key" required maxLength={49} autoComplete="off"
                  placeholder="Paste a key for this project" onChange={resetModels} disabled={busy}
                  visibilityToggleButtonProps={{ 'aria-label': 'Toggle gateway key visibility' }} />
                <div className={styles.modelRow}>
                  <Select label="Model" data={models} value={model} onChange={setModel}
                    allowDeselect={false} searchable disabled={busy || loadingModels} />
                  <Button type="button" variant="default" loading={loadingModels} disabled={busy}
                    leftSection={<IconRefresh size={16} aria-hidden />} onClick={loadModels}>Load models</Button>
                </div>
                {modelError && <Alert color="red" role="alert">{modelError}</Alert>}
                <Text size="xs" c="dimmed">{model === MOCK_MODEL
                  ? 'The mock model replies offline. Load models to see live options for this key.'
                  : 'Live requests may incur provider charges.'}</Text>
              </Stack>
              {extraMessages.map((message, index) => <Stack key={message.id} gap="xs">
                <Group align="end">
                  <Select label={`Message ${index + 1} role`} value={message.role} data={roles} allowDeselect={false}
                    disabled={busy} onChange={(nextRole) => updateMessage(message.id, { role: nextRole })} />
                  <Button variant="subtle" disabled={busy}
                    onClick={() => setExtraMessages((items) => items.filter(({ id }) => id !== message.id))}>Remove message {index + 1}</Button>
                </Group>
                <Textarea label={`Message ${index + 1}`} required maxLength={8192} autosize minRows={2}
                  disabled={busy} value={message.content}
                  onChange={(event) => updateMessage(message.id, { content: event.currentTarget.value })} />
              </Stack>)}
              <Group align="end">
                <Button variant="default" disabled={busy || extraMessages.length >= 63} onClick={() => {
                  const id = ++nextMessage.current;
                  setExtraMessages((items) => [...items, { id, role: items.length ? 'user' : 'system', content: '' }]);
                }}>Add preceding message</Button>
                <Select label="Prompt role" value={role} onChange={setRole} data={roles} allowDeselect={false} disabled={busy} />
                <NumberInput label="Max output tokens" placeholder="Default" value={maxTokens} min={1} max={4096}
                  allowDecimal={false} allowNegative={false} onChange={setMaxTokens} disabled={busy} />
              </Group>
              <Textarea ref={promptInput} name="prompt" label="Prompt" required maxLength={8192}
                autosize minRows={4} maxRows={12} value={prompt} onChange={(event) => setPrompt(event.currentTarget.value)}
                disabled={busy} placeholder="Enter a message to send to the model…"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }} />
              <Group justify="space-between" gap="xs">
                <Button type="button" variant="subtle" size="compact-sm" disabled={busy}
                  onClick={() => insertExample(prompt ? '' : examples[0][1])}>
                  {prompt ? 'Clear prompt' : 'Use sample prompt'}
                </Button>
                <Text c="dimmed" size="xs" aria-hidden>{prompt.length.toLocaleString()} / 8,192</Text>
              </Group>
              <Group>
                <Button type="submit" loading={busy} disabled={loadingModels || !validMessages || !validLimit} aria-keyshortcuts="Control+Enter Meta+Enter" leftSection={<IconSend size={16} aria-hidden />}>
                  Send prompt
                </Button>
                <Button variant="default" disabled={busy || !validMessages || !validLimit}
                  onClick={() => setExportCode(exportChatCode({ messages, model, maxTokens }, window.location.origin))}>Export code</Button>
                {!busy && <Text size="xs" c="dimmed" visibleFrom="sm">Ctrl or ⌘ + Enter</Text>}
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
          {responseModel && (
            <Group justify="space-between" gap="xs">
              <Badge variant="light" tt="none" title={responseModel}>{responseModel}</Badge>
              {!busy && <Button variant="subtle" size="compact-sm" onClick={clearResponse}>Clear response</Button>}
            </Group>
          )}
          {result && <Text className={`${styles.responseText} ${panel.inset}`}>{result}</Text>}
          {!result && !error && (
            <div className={styles.responseEmpty}>
              <span className={styles.responseIcon}><IconMessage2 size={28} stroke={1.5} aria-hidden /></span>
              <Text fw={600} c="var(--nexus-ink)">{busy ? 'Waiting for the model…' : 'Your response will appear here'}</Text>
              {!busy && !prompt && (
                <Stack gap="xs" w="100%" maw={300}>
                  <Text size="sm" mb="xs">Start with a sample prompt</Text>
                  {examples.map(([label, text]) => (
                    <Button key={label} variant="default" justify="space-between" onClick={() => insertExample(text)}
                      rightSection={<IconArrowUpRight size={16} aria-hidden />}>{label}</Button>
                  ))}
                </Stack>
              )}
            </div>
          )}
          {usage && <Text size="sm" c="dimmed">{usage.prompt_tokens} input · {usage.completion_tokens} output tokens</Text>}
          {responseModel === MOCK_MODEL && <Badge variant="light" color="gray">Offline mock</Badge>}
          <Text size="sm" role="status" className={styles.responseStatus}>{status}</Text>
        </div>
      </Paper>
      <Modal opened={exportCode !== null} onClose={() => setExportCode(null)} title="Export request · JavaScript">
        <Stack>
          <Text size="sm">Set NEXUS_API_KEY in your environment before running this snippet in Node.js.</Text>
          <Code block>{exportCode}</Code>
          <CopyButton value={exportCode ?? ''}>{({ copied, copy }) =>
            <Button variant="light" onClick={copy}>{copied ? 'Copied' : 'Copy JavaScript'}</Button>}</CopyButton>
        </Stack>
      </Modal>
    </div>
  );
}
