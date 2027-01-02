import { useEffect, useState } from 'react';
import { Alert, Button, Loader, Select, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import CaseForm from '../../evaluations/CaseForm.jsx';
import { errorMessage, SessionExpired } from '../../hooks/useApi.js';
import { renderTemplate, templateVariables } from '../../prompts/template.js';

export function ImportPrompt({ request, path, userId, onSignOut, onImport }) {
  const [promptId, setPromptId] = useState(null);
  const [version, setVersion] = useState(null);
  const [values, setValues] = useState({});
  const list = useQuery({
    queryKey: ['playground-prompts', userId, path],
    queryFn: ({ signal }) => request({ url: path, signal }),
    retry: false,
  });
  const detail = useQuery({
    queryKey: ['playground-prompt', userId, path, promptId], enabled: Boolean(promptId), retry: false,
    queryFn: ({ signal }) => request({ url: `${path}/${promptId}`, signal }),
  });
  const error = list.error ?? detail.error;

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  const publication = detail.data?.versions.find((entry) => String(entry.version) === version);
  const names = publication ? templateVariables(publication.template) : [];
  const content = publication ? renderTemplate(publication.template, values) : '';
  const tooLong = [...content].length > 8192;

  return <Stack gap="sm">
    <Text size="sm" c="dimmed">Choose a published version and fill its variables to insert a user message.</Text>
    {list.isPending && <Loader size="sm" aria-label="Loading prompts" />}
    {error && !(error instanceof SessionExpired) && <Alert color="red" role="alert">
      {errorMessage(error, 'Could not load published prompts.')}
    </Alert>}
    {list.data && <Select label="Prompt template" data={list.data.map(({ id, name }) => ({ value: id, label: name }))}
      value={promptId} searchable onChange={(id) => { setPromptId(id); setVersion(null); setValues({}); }}
      nothingFoundMessage="No prompts found" />}
    {detail.isFetching && <Text c="dimmed" size="sm" role="status">Loading versions…</Text>}
    {detail.data && <Select label="Published version" value={version}
      onChange={(value) => { setVersion(value); setValues({}); }}
      data={detail.data.versions.map(({ version }) => ({ value: String(version), label: `Version ${version}` }))}
      placeholder="Select a version" disabled={!detail.data.versions.length} />}
    {detail.data?.versions.length === 0 && <Text size="sm" c="dimmed">This prompt has no published versions yet.</Text>}
    {names.map((name) => <TextInput key={name} label={name} value={values[name] ?? ''} maxLength={2000}
      onChange={(event) => {
        const value = event.currentTarget.value;
        setValues((current) => ({ ...current, [name]: value }));
      }} />)}
    {tooLong && <Alert color="red">This prompt exceeds the gateway limit of 8,192 characters per message.</Alert>}
    <Button disabled={!publication || tooLong || names.some((name) => !values[name]?.trim())}
      onClick={() => onImport({ role: 'user', content, variables: values,
        source: `${detail.data.name} · v${version}` })}>Insert message</Button>
  </Stack>;
}

export function SaveCase({ request, path, userId, onSignOut, onClose, variables, responseText, busy, setBusy }) {
  const client = useQueryClient();
  const [dataset, setDataset] = useState(null);
  const [error, setError] = useState('');
  const list = useQuery({
    queryKey: ['evaluation-datasets', userId, path],
    queryFn: ({ signal }) => request({ url: path, signal }), retry: false,
  });

  useEffect(() => {
    if (list.error instanceof SessionExpired) onSignOut();
  }, [list.error, onSignOut]);

  async function save(data) {
    if (!dataset || busy) return;
    setBusy(true);
    setError('');
    const datasetPath = `${path}/${dataset}`;
    try {
      await request({ method: 'post', url: `${datasetPath}/cases`, data });
      void client.invalidateQueries({ queryKey: ['evaluation-dataset', userId, datasetPath] });
      notifications.show({ message: 'Evaluation test case saved.', color: 'blue' });
      onClose();
    } catch (failure) {
      if (failure instanceof SessionExpired) onSignOut();
      else setError(errorMessage(failure, 'Could not save the test case.'));
    } finally {
      setBusy(false);
    }
  }

  return <Stack gap="sm">
    <Text size="sm" c="dimmed">Cases run against a published prompt. Review the variables and define the expected behavior for future runs.</Text>
    {(error || (list.error && !(list.error instanceof SessionExpired))) && <Alert color="red" role="alert">
      {error || errorMessage(list.error, 'Could not load datasets.')}
    </Alert>}
    {list.isPending && <Loader aria-label="Loading evaluation datasets" size="sm" />}
    {list.data?.length === 0 && <Text size="sm">Create a dataset in Evaluations first.</Text>}
    {!!list.data?.length && <Select label="Evaluation dataset" data={list.data.map(({ id, name }) => ({ value: id, label: name }))}
      value={dataset} onChange={setDataset} searchable disabled={busy} />}
    {dataset && <CaseForm initialVariables={variables} responseText={responseText}
      onSave={save} onCancel={onClose} busy={busy} />}
  </Stack>;
}
