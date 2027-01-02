import { useEffect, useId, useRef, useState } from 'react';
import {
  Alert, Badge, Button, Group, Input, Loader, Modal, Paper, Select, SimpleGrid, Stack, Tabs, Text, TextInput, Textarea, Title,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../hooks/useApi.js';
import { renderTemplate, templateDiff, templateVariables } from './template.js';
import panels from '../components/ToolPanels.module.css';
import editor from './PromptEditor.module.css';

function HighlightedTemplate({ text }) {
  return text.split(/(\{\{\s*[A-Za-z_][A-Za-z0-9_]*\s*\}\})/g).map((part, index) =>
    index % 2 ? <mark className={editor.variable} key={index}>{part}</mark> : part);
}

function TemplateText({ children }) {
  return <pre className={`${panels.code} ${panels.inset}`}><HighlightedTemplate text={children} /></pre>;
}

function TemplateEditor({ value, onChange, readOnly, disabled }) {
  const id = useId();
  const backdrop = useRef(null);

  return <Input.Wrapper id={id} label="Draft template" description="Use {{name}} for template variables. Save with Ctrl or ⌘ + S.">
    <div className={editor.editorShell}>
      <pre className={editor.editorBackdrop} ref={backdrop} aria-hidden>
        <HighlightedTemplate text={value} />{' '}
      </pre>
      <textarea id={id} aria-describedby={`${id}-description`} className={editor.editor} rows={10}
        maxLength={20000} value={value} readOnly={readOnly} disabled={disabled} spellCheck={false}
        onChange={(event) => onChange(event.currentTarget.value)}
        onScroll={(event) => { backdrop.current.scrollTop = event.currentTarget.scrollTop; }}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !readOnly) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }} />
    </div>
  </Input.Wrapper>;
}

function PromptEditor({ initial, path, request, reportError, reload, updateDetail, canEdit, openPlayground, openEvaluation }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial.draft);
  const [versions, setVersions] = useState(initial.versions);
  const [version, setVersion] = useState(initial.versions[0]?.version.toString() ?? null);
  const [comparison, setComparison] = useState(null);
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const dirty = draft !== saved.draft;
  const selectedVersion = versions.find((item) => String(item.version) === version);
  const comparedVersion = versions.find((item) => String(item.version) === comparison);
  const options = versions.map((item) => ({ value: String(item.version), label: `Version ${item.version}` }));
  const variables = templateVariables(draft);
  const missing = variables.filter((name) => !Object.hasOwn(values, name) || !values[name]);
  const preview = renderTemplate(draft, values);

  async function run(action) {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      reportError(error);
    } finally {
      setBusy(false);
    }
  }

  function saveDraft(event) {
    event.preventDefault();
    if (busy || !dirty || !draft.trim() || !canEdit) return;
    run(async () => {
      const result = await request({
        url: `${path}/draft`, method: 'put', data: { draft, draft_revision: saved.draft_revision },
      });
      updateDetail((current) => ({ ...current, ...result }));
      setSaved(result);
      setDraft(result.draft);
      setMessage('Draft saved.');
    });
  }

  function publish() {
    run(async () => {
      const result = await request({
        url: `${path}/versions`, method: 'post', data: { draft_revision: saved.draft_revision },
      });
      const published = [result, ...versions.filter((item) => item.version !== result.version)];
      updateDetail((current) => ({ ...current, versions: published }));
      setVersions(published);
      setVersion(String(result.version));
      setMessage(`Version ${result.version} published.`);
    });
  }

  return (
    <Tabs defaultValue="draft" keepMounted={false}>
      <Tabs.List mb="md"><Tabs.Tab value="draft">Draft editor</Tabs.Tab>
        <Tabs.Tab value="versions">Version history ({versions.length})</Tabs.Tab></Tabs.List>
      <Tabs.Panel value="draft">
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Paper withBorder p="lg" className={panels.panel}>
          <Stack component="form" onSubmit={saveDraft}>
            <Group justify="space-between" align="start">
              <Title order={2} style={{ overflowWrap: 'anywhere' }}>{saved.name}</Title>
              <Badge color={dirty ? 'orange' : 'indigo'} variant="light" tt="none">
                {dirty ? 'Unsaved draft' : `Draft revision ${saved.draft_revision}`}
              </Badge>
            </Group>
            <TemplateEditor value={draft} onChange={(value) => { setDraft(value); setMessage(''); }}
              readOnly={!canEdit} disabled={busy} />
            {canEdit && (
              <Group className={editor.stickyActions}>
                <Button type="submit" disabled={busy || !dirty || !draft.trim()}>Save draft</Button>
                <Button variant="light" onClick={publish}
                  disabled={busy || dirty || versions[0]?.template === saved.draft}>Publish version</Button>
                <Button variant="subtle" onClick={() => run(reload)} disabled={busy}>
                  {dirty ? 'Discard changes and reload' : 'Reload prompt'}
                </Button>
              </Group>
            )}
            {message && <Text role="status" size="sm">{message}</Text>}
          </Stack>
        </Paper>
        <Paper withBorder p="lg" className={panels.panel}>
          <Stack>
            <Group justify="space-between">
              <Title order={2}>Template preview</Title>
              <Badge color="gray" variant="light" tt="none">Local preview</Badge>
            </Group>
            {variables.map((name) => (
              <TextInput key={name} label={name} placeholder="Sample value" maxLength={1000}
                value={Object.hasOwn(values, name) ? values[name] : ''}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setValues((current) => ({ ...current, [name]: value }));
                }} />
            ))}
            {missing.length > 0 && (
              <Text size="sm" c="dimmed">Add sample values for {missing.join(', ')} to complete the preview.</Text>
            )}
            <TemplateText>{preview}</TemplateText>
            <Button variant="light" disabled={missing.length > 0 || !preview.trim() || [...preview.trim()].length > 8192}
              onClick={() => openPlayground(preview)}>Open rendered prompt in playground</Button>
          </Stack>
        </Paper>
      </SimpleGrid>
      </Tabs.Panel>
      <Tabs.Panel value="versions">
      <Paper withBorder p="lg" className={panels.panel}>
        <Stack>
          <Group justify="space-between">
            <Title order={2}>Published versions</Title>
            {versions.length > 0 && <Badge variant="light" tt="none">{versions.length} published</Badge>}
          </Group>
          {versions.length === 0 ? <Text size="sm" c="dimmed">No published versions yet.</Text> : (
            <>
              <Group align="end">
                <Select label="Version" data={options} value={version}
                  onChange={(next) => {
                    setVersion(next);
                    if (comparison === next) setComparison(null);
                  }} allowDeselect={false} />
                <Select label="Compare with" disabled={versions.length < 2}
                  placeholder={versions.length < 2 ? 'Publish another version' : 'Choose a version'}
                  data={options.filter((item) => item.value !== version)} value={comparison}
                  onChange={setComparison} clearable />
                {canEdit && selectedVersion && (
                  <Button variant="light" disabled={busy || dirty || draft === selectedVersion.template}
                    onClick={() => { setDraft(selectedVersion.template); setMessage(''); }}>
                    Copy into draft
                  </Button>
                )}
                {canEdit && selectedVersion && <Button variant="subtle"
                  onClick={() => openEvaluation(saved.id, String(selectedVersion.version))}>Evaluate version</Button>}
              </Group>
              {comparedVersion && selectedVersion && <pre aria-label="Version diff" className={`${panels.code} ${panels.inset}`}>
                {templateDiff(comparedVersion.template, selectedVersion.template).map(([change, line], index) => (
                  <span key={index} data-change={change} className={editor.diffLine}>{change} {line}{'\n'}</span>
                ))}
              </pre>}
              <SimpleGrid cols={{ base: 1, md: comparedVersion ? 2 : 1 }}>
                {[selectedVersion, comparedVersion].map((entry, index) => entry && (
                  <Stack key={index} gap="xs">
                    <Group gap="xs">
                      <Text size="sm" fw={600}>Version {entry.version}</Text>
                      {entry.published_at && <Text size="xs" c="dimmed">
                        {new Date(entry.published_at).toLocaleDateString()}
                      </Text>}
                    </Group>
                    <TemplateText>{entry.template}</TemplateText>
                  </Stack>
                ))}
              </SimpleGrid>
            </>
          )}
        </Stack>
      </Paper>
      </Tabs.Panel>
    </Tabs>
  );
}

export default function PromptLibrary({ path, request, userId, onSignOut, canEdit, openPlayground, openEvaluation }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(null);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('');
  const [creating, setCreating] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [error, setError] = useState('');
  const [editorRevision, setEditorRevision] = useState(0);
  const listKey = ['prompts', userId, path];
  const list = useQuery({
    queryKey: listKey, queryFn: ({ signal }) => request({ url: path, signal }),
  });
  const id = selected ?? list.data?.[0]?.id;
  const detailPath = `${path}/${id}`;
  const detailKey = ['prompt', userId, detailPath];
  const detail = useQuery({
    queryKey: detailKey, enabled: Boolean(id), staleTime: Infinity,
    queryFn: ({ signal }) => request({ url: detailPath, signal }),
  });

  useEffect(() => {
    if (list.error instanceof SessionExpired || detail.error instanceof SessionExpired) onSignOut();
  }, [list.error, detail.error, onSignOut]);

  function reportError(failure) {
    if (failure instanceof SessionExpired) onSignOut();
    else setError(errorMessage(failure, 'Could not save the prompt.'));
  }

  async function create(event) {
    event.preventDefault();
    if (!name.trim() || !template.trim()) return;
    setCreating(true);
    setCreateError('');
    try {
      const result = await request({ url: path, method: 'post', data: { name, draft: template } });
      queryClient.setQueryData(listKey, (current) => [
        ...(current ?? []), { id: result.id, name: result.name },
      ].sort((a, b) => a.name.localeCompare(b.name)));
      setSelected(result.id);
      setName('');
      setTemplate('');
      setCreateOpen(false);
    } catch (failure) {
      if (failure instanceof SessionExpired) onSignOut();
      else setCreateError(errorMessage(failure, 'Could not create the prompt.'));
    } finally {
      setCreating(false);
    }
  }

  async function reload() {
    setError('');
    await detail.refetch({ throwOnError: true });
    setEditorRevision((current) => current + 1);
  }

  return (
    <Stack>
      {error && <Alert color="red" withCloseButton onClose={() => setError('')}>{error}</Alert>}
      {(list.isError || detail.isError) && <Alert color="red">{errorMessage(list.error ?? detail.error)}</Alert>}
      {(list.isPending || (id && detail.isPending)) && <Loader aria-label="Loading prompts" />}
      <div className={panels.toolbar}>
        {list.data?.length > 0 && (
          <Select className={panels.toolbarPicker} label="Project prompt" data={list.data.map((entry) => ({ value: entry.id, label: entry.name }))}
            value={id} onChange={(value) => { setSelected(value); setError(''); }} allowDeselect={false}
            searchable />
        )}
        {canEdit && <Button onClick={() => { setCreateError(''); setCreateOpen(true); }}>New prompt</Button>}
      </div>
      {detail.data && (
        <PromptEditor key={`${id}:${editorRevision}`} initial={detail.data} path={detailPath}
          openPlayground={openPlayground} openEvaluation={openEvaluation} request={request} reportError={reportError} reload={reload} canEdit={canEdit}
          updateDetail={(update) => queryClient.setQueryData(detailKey, update)} />
      )}
      {list.data?.length === 0 && <Text c="dimmed">No prompts have been created for this project.</Text>}
      {canEdit && (
        <Modal opened={createOpen} title="Create a prompt" onClose={() => { if (!creating) setCreateOpen(false); }}
          closeOnClickOutside={!creating} closeOnEscape={!creating} withCloseButton={!creating}>
          <Stack component="form" onSubmit={create}>
            {createError && <Alert color="red" role="alert">{createError}</Alert>}
            <TextInput label="Prompt name" required maxLength={120} value={name} data-autofocus
              onChange={(event) => setName(event.currentTarget.value)} />
            <Textarea label="Initial template" required minRows={3} maxLength={20000} value={template}
              onChange={(event) => setTemplate(event.currentTarget.value)} />
            <Group><Button type="submit" loading={creating}>Create prompt</Button></Group>
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}
