import { useEffect, useRef, useState } from 'react';
import {
  Alert, Badge, Button, Code, CopyButton, Drawer, Group, Modal, NumberInput,
  PasswordInput, Select, Stack, Switch, Text, Title,
} from '@mantine/core';
import { SessionExpired } from '../hooks/useApi.js';
import { exportChatCode, listGatewayModels, MOCK_MODEL } from './chat.js';
import RequestTrace from './RequestTrace.jsx';
import { ImportPrompt, SaveCase } from './playground/ArtifactDialogs.jsx';
import Messages from './playground/Messages.jsx';
import PanelDivider from './playground/PanelDivider.jsx';
import Response from './playground/Response.jsx';
import usePlaygroundRuns from './playground/usePlaygroundRuns.js';
import styles from './playground/Playground.module.css';

const keyPattern = /^nexus_[A-Za-z0-9_-]{43}$/;

export default function Playground({ openKeys, initialPrompt, request, userId, projectScope, canEdit, canReadTrace, onSignOut }) {
  const [messages, setMessages] = useState(() => [{ id: 0, role: 'user', content: initialPrompt ?? '' }]);
  const nextMessage = useRef(1);
  const [connectionOpen, setConnectionOpen] = useState(true);
  const [key, setKey] = useState('');
  const [reload, setReload] = useState(0);
  const [discovery, setDiscovery] = useState(null);
  const [model, setModel] = useState(null);
  const [compare, setCompare] = useState(false);
  const [secondModel, setSecondModel] = useState(null);
  const [maxTokens, setMaxTokens] = useState('');
  const [editorWidth, setEditorWidth] = useState(316);
  const [settingsWidth, setSettingsWidth] = useState(240);
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  const [trace, setTrace] = useState(null);
  const { runs, busy, stop, execute, regenerate, reset, canRegenerate } = usePlaygroundRuns();
  const [caseVariables, setCaseVariables] = useState({});
  const keyReady = keyPattern.test(key);
  const loadingModels = keyReady && discovery === null;
  const models = discovery?.models ?? [];
  const selected = models.includes(model) ? model : models.includes(MOCK_MODEL) ? MOCK_MODEL : models[0];
  const comparisonModel = compare && secondModel !== selected && models.includes(secondModel) ? secondModel : null;
  const tokenLimitValid = maxTokens === '' || (Number.isInteger(maxTokens) && maxTokens >= 1 && maxTokens <= 4096);
  const contentLength = messages.reduce((total, { content }) => total + [...content].length, 0);
  const messagesReady = contentLength <= 65536 && messages.every(({ content }) => content.trim() && [...content].length <= 8192);
  const canSend = !busy && Boolean(selected) && (!compare || Boolean(comparisonModel)) && tokenLimitValid && messagesReady;

  useEffect(() => {
    if (!keyReady) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const available = await listGatewayModels({ key, signal: controller.signal });
        if (!controller.signal.aborted) setDiscovery({ models: available });
      } catch (error) {
        if (!controller.signal.aborted) setDiscovery({ error: error.message || 'Could not load gateway models.' });
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, keyReady, reload]);

  function changeKey(value) {
    if (value === key) return;
    setKey(value);
    setModel(null);
    setSecondModel(null);
    setCompare(false);
    setDiscovery(null);
    reset();
  }

  function update(id, patch) {
    setMessages((current) => current.map((item) => item.id === id ? { ...item,
      ...('content' in patch && item.content !== patch.content ? { source: undefined, variables: undefined } : {}),
      ...patch,
    } : item));
  }

  function insert(message, index) {
    const id = nextMessage.current++;
    const entry = { ...message, id };
    setMessages((current) => {
      if (current.length >= 64) return current;
      const position = index ?? current.length;
      return [...current.slice(0, position), entry, ...current.slice(position)];
    });
  }

  function importMessage(message) {
    if (messages.length === 1 && !messages[0].content.trim()) update(messages[0].id, message);
    else insert(message);
    setDialog(null);
  }

  function move(index, direction) {
    setMessages((current) => {
      const next = [...current];
      const destination = index + direction;
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  }

  const chatMessages = messages.map(({ role, content }) => ({ role, content }));

  function send() {
    if (!canSend) return;
    const imported = messages.filter((message) => message.variables);
    setCaseVariables(imported.length === 1 ? imported[0].variables : {});
    execute(key, { models: comparisonModel ? [selected, comparisonModel] : [selected],
      messages: chatMessages, maxTokens });
  }

  async function loadTrace(id, signal) {
    const filters = new URLSearchParams({ days: '1', search: id });
    try {
      const page = await request({ url: `${projectScope}/traces?${filters}`, signal });
      return page.items.find((item) => item.id === id) ?? null;
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      throw error;
    }
  }

  return <div className={styles.workspace}>
    <header className={styles.toolbar}>
      <Title order={1}>Playground</Title>
      <Group gap="xs">
        <Button variant="default" size="compact-md" onClick={() => setConnectionOpen((open) => !open)}
          aria-expanded={connectionOpen} aria-controls="playground-connection">Connection</Button>
        <Button variant="default" size="compact-md" disabled={busy || !messagesReady || !tokenLimitValid}
          onClick={() => setDialog({ type: 'export' })}>Export code</Button>
        <Button variant="default" size="compact-md" disabled={busy || !canRegenerate || !models.length}
          onClick={() => regenerate(key)}>Regenerate</Button>
        {busy ? <Button color="gray" size="compact-md" onClick={stop}>Stop</Button>
          : <Button size="compact-md" disabled={!canSend} aria-keyshortcuts="Control+Enter Meta+Enter"
              onClick={send}>Send prompt</Button>}
      </Group>
    </header>
    <div className={styles.grid} style={{ '--editor-width': `${editorWidth}px`, '--settings-width': `${settingsWidth}px` }}>
      <Messages messages={messages} busy={busy} update={update} insert={insert} move={move}
        remove={(id) => setMessages((current) => current.filter((item) => item.id !== id))}
        onImport={request ? () => setDialog({ type: 'import' }) : null} onExecute={send} />
      <PanelDivider label="Resize message editor" min={255} max={510} value={editorWidth} onChange={setEditorWidth} />
      <Response runs={runs} userId={userId} projectScope={projectScope} loadTrace={canReadTrace ? loadTrace : null}
        openTrace={setTrace} saveCase={canEdit && !busy ? (text) => setDialog({ type: 'case', text }) : null} />
      <PanelDivider label="Resize model configuration" min={195} max={350} value={settingsWidth}
        onChange={setSettingsWidth} direction={-1} />
      <aside className={styles.panel} aria-labelledby="playground-model">
        <Group className={styles.panelHeader} justify="space-between">
          <Title order={2} id="playground-model">Configuration</Title>
          {!!models.length && <Badge variant="light" color="teal">Connected</Badge>}
        </Group>
        <Stack className={styles.scroll} gap="md">
          <Stack gap="xs" id="playground-connection" hidden={!connectionOpen}>
            <PasswordInput label="Gateway API key" value={key} maxLength={49} autoComplete="off"
              placeholder="nexus_…" onChange={(event) => changeKey(event.currentTarget.value.trim())} disabled={busy}
              visibilityToggleButtonProps={{ 'aria-label': 'Toggle gateway key visibility' }} />
            <Text size="xs" c="dimmed">The key determines which project executes the request. It is held in this page’s memory.</Text>
            {openKeys && <Button variant="subtle" size="compact-sm" onClick={openKeys}>Get API key</Button>}
            {key && !keyReady && <Text size="xs" c="dimmed">Enter the full gateway key to discover models.</Text>}
          </Stack>
          <div aria-live="polite" className={styles.connectionStatus}>
            {loadingModels && <Text size="sm" c="dimmed">Discovering models…</Text>}
            {discovery?.error && <Stack gap="xs"><Alert color="red" role="alert">{discovery.error}</Alert>
              <Button variant="default" size="compact-sm" onClick={() => { setDiscovery(null); setReload((n) => n + 1); }}>
                Retry model discovery
              </Button></Stack>}
            {discovery?.models?.length === 0 && <Text size="sm" c="dimmed">No models are available for this key.</Text>}
          </div>
          <Select label="Model" data={models} value={selected ?? null} onChange={(value) => {
            setModel(value);
            if (value === secondModel) setSecondModel(null);
          }} placeholder="Connect a gateway key" searchable allowDeselect={false} disabled={busy || !models.length} />
          {selected && <Text size="xs" c="dimmed">{selected === MOCK_MODEL
            ? 'The mock model responds offline.' : 'Live requests may incur provider charges.'}</Text>}
          {models.length > 1 && <Switch label="Compare two models" checked={compare} disabled={busy}
            onChange={(event) => setCompare(event.currentTarget.checked)} />}
          {compare && <>
            <Select label="Comparison model" data={models.filter((item) => item !== selected)} value={comparisonModel}
              onChange={setSecondModel} searchable allowDeselect={false} disabled={busy} />
            <Text size="xs" c="dimmed">Each model uses a separate gateway request with its own usage and rate limit impact.</Text>
          </>}
          <NumberInput label="Max output tokens" placeholder="Model default" value={maxTokens} min={1} max={4096}
            allowDecimal={false} allowNegative={false} clampBehavior="none" onChange={setMaxTokens} disabled={busy}
            error={!tokenLimitValid && 'Enter a whole number from 1 to 4,096.'} />
          {contentLength > 65536 && <Alert color="red" role="alert">Messages exceed the 65,536 character request limit.</Alert>}
          <Text size="xs" c="dimmed">Ctrl or ⌘ + Enter sends from the editor.</Text>
        </Stack>
      </aside>
    </div>
    <Modal opened={dialog?.type === 'export'} onClose={() => setDialog(null)} title="Export request" size="lg">
      {dialog?.type === 'export' && <Stack gap="sm">
        <Text size="sm">Set NEXUS_API_KEY in your environment before running the streaming request in Node.js.</Text>
        {(comparisonModel ? [selected, comparisonModel] : [selected ?? MOCK_MODEL]).map((value) => {
          const snippet = exportChatCode({ messages: chatMessages, model: value, maxTokens }, window.location.origin);
          return <Stack key={value} gap="xs">
            <Group justify="space-between"><Text size="sm" fw={600}>{value}</Text>
              <CopyButton value={snippet}>{({ copied, copy }) => <Button variant="light" size="compact-sm"
                onClick={copy}>{copied ? 'Copied' : 'Copy JavaScript'}</Button>}</CopyButton>
            </Group>
            <Code block className={styles.snippet}>{snippet}</Code>
          </Stack>;
        })}
      </Stack>}
    </Modal>
    <Modal opened={dialog?.type === 'import'} onClose={() => setDialog(null)} title="Import published prompt">
      {dialog?.type === 'import' && <ImportPrompt request={request} path={`${projectScope}/prompts`}
        userId={userId} onSignOut={onSignOut} onImport={importMessage} />}
    </Modal>
    <Modal opened={dialog?.type === 'case'} onClose={() => { if (!saving) setDialog(null); }}
      closeOnEscape={!saving} closeOnClickOutside={!saving} title="Save as evaluation test case">
      {dialog?.type === 'case' && <SaveCase request={request} path={`${projectScope}/evaluation-datasets`} userId={userId}
        responseText={dialog.text} onSignOut={onSignOut} onClose={() => setDialog(null)} variables={caseVariables}
        busy={saving} setBusy={setSaving} />}
    </Modal>
    <Drawer opened={Boolean(trace)} onClose={() => setTrace(null)} title="Request trace" position="right" size="lg">
      {trace && <RequestTrace trace={trace} />}
    </Drawer>
  </div>;
}
