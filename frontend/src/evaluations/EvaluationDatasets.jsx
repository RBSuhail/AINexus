import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Group, Loader, Modal, Select, Stack, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import DataTable from '../components/DataTable.jsx';
import { errorMessage, SessionExpired } from '../hooks/useApi.js';
import CaseForm, { CHECK_LABELS } from './CaseForm.jsx';
import panels from '../components/ToolPanels.module.css';

export default function EvaluationDatasets({ path, request, userId, onSignOut, canEdit }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const listKey = ['evaluation-datasets', userId, path];
  const list = useQuery({
    queryKey: listKey, queryFn: ({ signal }) => request({ url: path, signal }),
  });
  const id = list.data?.find((item) => item.id === selected)?.id ?? list.data?.[0]?.id;
  const datasetPath = `${path}/${id}`;
  const detailKey = ['evaluation-dataset', userId, datasetPath];
  const detail = useQuery({
    queryKey: detailKey, enabled: Boolean(id),
    queryFn: ({ signal }) => request({ url: datasetPath, signal }),
  });
  const dataset = detail.data;

  useEffect(() => {
    if (list.error instanceof SessionExpired || detail.error instanceof SessionExpired) onSignOut();
  }, [list.error, detail.error, onSignOut]);

  function open(kind, testCase = null) {
    setError('');
    setName(kind === 'rename' ? dataset.name : '');
    setDialog({ kind, testCase });
  }

  function close() {
    if (!busy) {
      setDialog(null);
      setError('');
    }
  }

  async function mutate(options, onSuccess) {
    setBusy(true);
    setError('');
    try {
      const data = await request(options);
      onSuccess(data);
      setDialog(null);
    } catch (failure) {
      if (failure instanceof SessionExpired) onSignOut();
      else setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function saveDataset(event) {
    event.preventDefault();
    if (!name.trim()) return;
    const create = dialog.kind === 'create';
    mutate({ url: create ? path : datasetPath, method: create ? 'post' : 'put', data: { name } },
      (saved) => {
        queryClient.setQueryData(listKey, (current) => (
          [...(current ?? []).filter((item) => item.id !== saved.id), saved]
            .sort((a, b) => a.name.localeCompare(b.name))
        ));
        if (create) setSelected(saved.id);
        else queryClient.setQueryData(detailKey, (current) => ({ ...current, name: saved.name }));
      });
  }

  function saveCase(data) {
    const testCase = dialog.testCase;
    const url = testCase ? `${datasetPath}/cases/${testCase.id}` : `${datasetPath}/cases`;
    mutate({ url, method: testCase ? 'put' : 'post', data }, (saved) => {
      queryClient.setQueryData(detailKey, (current) => ({
        ...current,
        cases: [...current.cases.filter((item) => item.id !== saved.id), saved]
          .sort((a, b) => a.name.localeCompare(b.name)),
      }));
    });
  }

  function remove() {
    const testCase = dialog.testCase;
    const url = testCase ? `${datasetPath}/cases/${testCase.id}` : datasetPath;
    mutate({ url, method: 'delete' }, () => {
      if (testCase) {
        queryClient.setQueryData(detailKey, (current) => ({
          ...current, cases: current.cases.filter((item) => item.id !== testCase.id),
        }));
      } else {
        queryClient.setQueryData(listKey, (current) => current.filter((item) => item.id !== id));
        setSelected(null);
      }
    });
  }

  const titles = {
    create: 'Create dataset', rename: 'Rename dataset', case: dialog?.testCase ? 'Edit test case' : 'Add test case',
    delete: dialog?.testCase ? 'Delete test case' : 'Delete dataset',
  };

  return (
    <Stack>
      <div className={panels.toolbar}>
        {list.data?.length > 0 && (
          <Select className={panels.toolbarPicker} label="Evaluation dataset" value={id} onChange={setSelected} allowDeselect={false}
            searchable data={list.data.map((item) => ({ value: item.id, label: item.name }))} />
        )}
        {canEdit && <Button onClick={() => open('create')}>Create dataset</Button>}
      </div>
      {(list.isPending || (id && detail.isPending)) && <Loader aria-label="Loading evaluation datasets" />}
      {(list.isError || detail.isError) && <Alert color="red">{errorMessage(list.error ?? detail.error)}</Alert>}
      {list.data?.length === 0 && <Text c="dimmed">This project has no evaluation datasets yet.</Text>}
      {dataset && (
        <Stack>
          <Group justify="space-between">
            <Group gap="sm">
              <Title order={2} style={{ overflowWrap: 'anywhere' }}>{dataset.name}</Title>
              <Badge variant="light" tt="none">{dataset.cases.length} {dataset.cases.length === 1 ? 'case' : 'cases'}</Badge>
            </Group>
            {canEdit && (
              <Group gap="xs">
                <Button variant="subtle" onClick={() => open('rename')}>Rename dataset</Button>
                <Button variant="subtle" color="red" onClick={() => open('delete')}>Delete dataset</Button>
                <Button variant="light" onClick={() => open('case')}>Add test case</Button>
              </Group>
            )}
          </Group>
          <DataTable key={id} label="Evaluation cases" rows={dataset.cases} empty="No test cases yet."
            columns={[
              { title: 'Case', render: (item) => <Text fw={600}>{item.name}</Text> },
              { title: 'Check', render: (item) => CHECK_LABELS[item.check_type] },
              { title: 'Variables', render: (item) => Object.keys(item.variables).join(', ') || '—' },
              { title: 'Expectation', render: (item) => item.rubric
                ? <Stack gap={2}>{item.rubric.criteria.map(({ description, required }) =>
                  <Text key={description} size="xs">{description}{required ? ' (required)' : ''}</Text>)}</Stack>
                : item.expected ?? '—' },
              ...(canEdit ? [{ title: 'Actions', render: (item) => <Group gap={4} wrap="nowrap">
                <Button size="xs" variant="subtle" disabled={busy} onClick={() => open('case', item)}>Edit</Button>
                <Button size="xs" color="red" variant="subtle" disabled={busy} onClick={() => open('delete', item)}>Delete</Button>
              </Group> }] : []),
            ]} />
        </Stack>
      )}
      <Modal opened={Boolean(dialog)} onClose={close} title={titles[dialog?.kind]}
        closeOnEscape={!busy} closeOnClickOutside={!busy} withCloseButton={!busy}>
        <Stack>
          {error && <Alert color="red" role="alert">{error}</Alert>}
          {(dialog?.kind === 'create' || dialog?.kind === 'rename') && (
            <Stack component="form" onSubmit={saveDataset}>
              <TextInput label="Dataset name" value={name} required maxLength={120} disabled={busy}
                onChange={(event) => setName(event.currentTarget.value)} />
              <Group><Button type="submit" loading={busy}>{titles[dialog.kind]}</Button></Group>
            </Stack>
          )}
          {dialog?.kind === 'case' && (
            <CaseForm key={dialog.testCase?.id ?? 'new'} testCase={dialog.testCase} busy={busy}
              onSave={saveCase} onCancel={close} />
          )}
          {dialog?.kind === 'delete' && (
            <>
              <Text>{dialog.testCase
                ? `Delete “${dialog.testCase.name}” from this dataset?`
                : `Delete “${dataset?.name}” and all its test cases?`}</Text>
              <Group>
                <Button color="red" loading={busy} onClick={remove}>{titles.delete}</Button>
                <Button variant="subtle" onClick={close} disabled={busy}>Cancel</Button>
              </Group>
            </>
          )}
        </Stack>
      </Modal>
    </Stack>
  );
}
