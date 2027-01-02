import DataTable from '../components/DataTable.jsx';
import { MOCK_MODEL } from '../gateway/chat.js';
import { templateVariables } from '../prompts/template.js';
import { useEffect, useState } from 'react';
import {
  Alert, Drawer, Badge, Button, Group, Loader, Paper, PasswordInput, SegmentedControl, Select, SimpleGrid, Stack, Text, Title,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../hooks/useApi.js';
import { CHECK_LABELS } from './CaseForm.jsx';
import panels from '../components/ToolPanels.module.css';
import styles from './Evaluations.module.css';

const STATUS_LABELS = { passed: 'Passed', failed: 'Failed', error: 'Error' };
const STATUS_COLORS = { passed: 'teal', failed: 'red', error: 'orange' };
const RESULT_ERRORS = {
  missing_variables: 'The case is missing template variables.',
  input_too_long: 'The rendered template exceeds the input limit for this run.',
  incomplete_response: 'The model did not produce a complete response.',
  budget_exceeded: 'The organization monthly budget has been reached.',
  model_price_required: 'Configure pricing for this model before running it with a budget.',
  rate_limited: 'The project reached its gateway rate limit.',
  gateway_key_invalid: 'The project gateway key is no longer valid.',
  provider_unavailable: 'The selected provider is unavailable.',
  provider_error: 'The provider could not complete this case.',
  time_limit: 'The live run reached its time limit.',
  invalid_judgment: 'The judge did not return one valid verdict for every criterion.',
  judge_input_too_long: 'The task, answer, and rubric exceeded the judge input limit.',
};

function ResultText({ children }) {
  return (
    <pre className={panels.code}>{children}</pre>
  );
}

function sameCaseInput(left, right) {
  const valuesEqual = Object.keys(left.variables).length === Object.keys(right.variables).length
    && Object.entries(left.variables).every(([key, value]) => Object.hasOwn(right.variables, key) && right.variables[key] === value);
  return valuesEqual && left.check_type === right.check_type && left.expected === right.expected
    && JSON.stringify(left.rubric ?? null) === JSON.stringify(right.rubric ?? null);
}

function CaseComparison({ current, baseline }) {
  const [selected, setSelected] = useState(null);
  const currentCases = new Map(current.results.map((item) => [item.id, item]));
  const baselineCases = new Map(baseline.results.map((item) => [item.id, item]));
  const rows = [...new Set([...currentCases.keys(), ...baselineCases.keys()])].map((id) => {
    const candidate = currentCases.get(id);
    const reference = baselineCases.get(id);
    return { id, candidate, reference, name: (candidate ?? reference).name };
  });

  function verdict(item) {
    return item ? <Badge variant="light" color={STATUS_COLORS[item.status]}>{STATUS_LABELS[item.status]}</Badge>
      : <Text size="xs" c="dimmed">Absent</Text>;
  }

  return <>
    <DataTable label="Case comparison" rows={rows} columns={[
      { title: 'Case', render: (row) => <Button variant="subtle" size="xs" onClick={() => setSelected(row)}>{row.name}</Button> },
      { title: 'Baseline', render: (row) => verdict(row.reference) },
      { title: 'Selected run', render: (row) => verdict(row.candidate) },
      { title: 'Case inputs', render: (row) => {
        if (!row.reference || !row.candidate) return 'Only in one run';
        return sameCaseInput(row.reference, row.candidate) ? 'Same' : 'Changed';
      } },
    ]} />
    <Drawer opened={Boolean(selected)} onClose={() => setSelected(null)}
      title={selected ? `Compare ${selected.name}` : 'Compare case'} size="xl" position="right">
      {selected && <SimpleGrid cols={{ base: 1, md: 2 }}>
        {[
          { label: 'Baseline', run: baseline, item: selected.reference },
          { label: 'Selected run', run: current, item: selected.candidate },
        ].map(({ label, run, item }) => <Stack key={label} gap="sm">
          <Title order={3}>{label}</Title>
          <Text size="sm" c="dimmed">Version {run.prompt_version} · {run.model === MOCK_MODEL ? 'Offline mock' : run.model}</Text>
          {verdict(item)}
          {item?.error && <Text size="sm" c="red">{RESULT_ERRORS[item.error] ?? item.error}</Text>}
          <div className={panels.inset}><ResultText>{item?.output ?? 'No output recorded.'}</ResultText></div>
        </Stack>)}
      </SimpleGrid>}
    </Drawer>
  </>;
}

function RunResults({ run }) {
  const [selectedCase, setSelectedCase] = useState(null);
  const [filter, setFilter] = useState('all');
  const results = filter === 'all' ? run.results : run.results.filter((item) => item.status === filter);
  return (
    <Stack>
      <div className={styles.resultHeader}>
        <Title order={3}>{run.dataset_name}</Title>
        <Text size="sm" c="dimmed">{run.prompt_name} · Version {run.prompt_version} · {run.model}</Text>
        <Badge variant="light" color={run.model === MOCK_MODEL ? 'gray' : 'blue'}>
          {run.model === MOCK_MODEL ? 'Offline mock' : 'Live model'}
        </Badge>
        {run.judge_model && <Text size="sm" c="dimmed">Judge model: {run.judge_model}</Text>}
      </div>
      <div className={styles.scorecards} role="group" aria-label="Run totals">
        <Text size="sm" fw={700} data-status="passed" className={styles.scorecard}>{run.passed} passed</Text>
        <Text size="sm" fw={700} data-status="failed" className={styles.scorecard}>{run.failed} failed</Text>
        <Text size="sm" fw={700} data-status="error" className={styles.scorecard}>{run.errors} errors</Text>
      </div>
      <Group justify="space-between" align="end">
        <Text fw={600}>Case results</Text>
        <Select aria-label="Filter cases by result" size="sm" value={filter} allowDeselect={false} onChange={setFilter}
          data={[
            { value: 'all', label: 'All cases' }, { value: 'passed', label: 'Passed' },
            { value: 'failed', label: 'Failed' }, { value: 'error', label: 'Errors' },
          ]} />
      </Group>
      <DataTable key={filter} label="Evaluation results" rows={results} empty="No cases match this filter."
        columns={[
          { title: 'Case', render: (result) => <Button size="xs" variant="subtle"
            onClick={() => setSelectedCase(result)}>{result.name}</Button> },
          { title: 'Result', render: (result) =>
            <Badge variant="light" color={STATUS_COLORS[result.status]}>{STATUS_LABELS[result.status]}</Badge> },
          { title: 'Check', render: (result) => CHECK_LABELS[result.check_type] },
          { title: 'Duration', render: (result) => result.duration_ms == null ? '—' : `${result.duration_ms} ms` },
        ]} />
      <Drawer opened={Boolean(selectedCase)} position="right" size="lg" onClose={() => setSelectedCase(null)}
        title={selectedCase?.name ?? 'Evaluation result'}>
        {selectedCase && (
              <Stack gap="sm">
                <Text size="sm" fw={600}>{CHECK_LABELS[selectedCase.check_type]}</Text>
                {selectedCase.error && <Alert color="orange">
                  {selectedCase.error_stage === 'judge' && 'Judge: '}{RESULT_ERRORS[selectedCase.error]} {selectedCase.missing_variables.join(', ')}
                </Alert>}
                {Object.keys(selectedCase.variables).length > 0 && <div className={panels.inset}>
                  <Text size="xs" fw={700} mb={4}>Variables</Text>
                  {Object.entries(selectedCase.variables).map(([name, value]) => (
                    <ResultText key={name}>{name} = {value}</ResultText>
                  ))}
                </div>}
                <SimpleGrid cols={{ base: 1, md: selectedCase.expected !== null && selectedCase.output !== null ? 2 : 1 }}>
                  {selectedCase.expected !== null && <Stack gap={4} className={`${panels.inset} ${styles.resultBlock}`}>
                    <Text size="sm" fw={600}>Expected text</Text>
                    <ResultText>{selectedCase.expected || '(empty response)'}</ResultText>
                  </Stack>}
                  {selectedCase.output !== null && <Stack gap={4} className={`${panels.inset} ${styles.resultBlock}`}>
                    <Text size="sm" fw={600}>Model response</Text>
                    <ResultText>{selectedCase.output || '(empty response)'}</ResultText>
                  </Stack>}
                </SimpleGrid>
                {selectedCase.rubric_score != null && (
                  <Stack gap="xs">
                    <Text fw={600} size="sm">
                      Rubric score {selectedCase.rubric_score}/{selectedCase.rubric.criteria.length} · Passing score {selectedCase.rubric.passing_score}
                    </Text>
                    {selectedCase.criterion_results.map((verdict) => {
                      const criterion = selectedCase.rubric.criteria[verdict.criterion - 1];
                      return (
                        <div key={verdict.criterion} className={styles.criterion}>
                          <Group gap="xs">
                            <Badge variant="light" color={verdict.passed ? 'teal' : 'red'} tt="none">
                              {verdict.passed ? 'Met' : 'Unmet'}
                            </Badge>
                            <Text size="sm">{criterion.description}{criterion.required ? ' (required)' : ''}</Text>
                          </Group>
                          <Text size="sm" c="dimmed">{verdict.reason}</Text>
                        </div>
                      );
                    })}
                  </Stack>
                )}
                <Group gap="sm">
                  {selectedCase.prompt_tokens != null && (
                    <Text size="xs" c="dimmed">{selectedCase.prompt_tokens} input tokens · {selectedCase.completion_tokens} output tokens</Text>
                  )}
                  {selectedCase.duration_ms != null && <Text size="xs" c="dimmed">{selectedCase.duration_ms} ms</Text>}
                  {selectedCase.request_id && <Text size="xs" c="dimmed">Trace {selectedCase.request_id}</Text>}
                  {selectedCase.judge_request_id && <Text size="xs" c="dimmed">Judge trace {selectedCase.judge_request_id}</Text>}
                </Group>
              </Stack>
        )}
      </Drawer>
    </Stack>
  );
}

function RunForm({ path, request, userId, onSignOut, onCreated, initialPrompt }) {
  const [datasetId, setDatasetId] = useState(null);
  const [promptId, setPromptId] = useState(initialPrompt?.promptId ?? null);
  const [version, setVersion] = useState(initialPrompt?.version ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('mock');
  const [gatewayKey, setGatewayKey] = useState('');
  const [loadingModels, setLoadingModels] = useState(false);
  const [availableModels, setAvailableModels] = useState([]);
  const [liveModel, setLiveModel] = useState(null);
  const [judgeModel, setJudgeModel] = useState(null);
  const live = mode === 'live';
  const datasetPath = `${path}/evaluation-datasets`;
  const promptPath = `${path}/prompts`;
  const datasets = useQuery({
    queryKey: ['evaluation-datasets', userId, datasetPath],
    queryFn: ({ signal }) => request({ url: datasetPath, signal }),
  });
  const prompts = useQuery({
    queryKey: ['prompts', userId, promptPath],
    queryFn: ({ signal }) => request({ url: promptPath, signal }),
  });
  const selectedDataset = datasets.data?.some((item) => item.id === datasetId) ? datasetId : datasets.data?.[0]?.id;
  const datasetDetailPath = `${datasetPath}/${selectedDataset}`;
  const dataset = useQuery({
    queryKey: ['evaluation-dataset', userId, datasetDetailPath], enabled: Boolean(selectedDataset),
    queryFn: ({ signal }) => request({ url: datasetDetailPath, signal }),
  });
  const needsJudge = dataset.data?.cases.some((item) => item.check_type === 'rubric');
  const selectedPrompt = prompts.data?.some((item) => item.id === promptId) ? promptId : prompts.data?.[0]?.id;
  const selectedPromptPath = `${promptPath}/${selectedPrompt}`;
  const prompt = useQuery({
    queryKey: ['prompt', userId, selectedPromptPath], enabled: Boolean(selectedPrompt),
    queryFn: ({ signal }) => request({ url: selectedPromptPath, signal }),
  });
  const versions = prompt.data?.versions ?? [];
  const selectedVersion = versions.some((item) => String(item.version) === version)
    ? version : versions[0]?.version.toString();

  useEffect(() => {
    if ([datasets.error, dataset.error, prompts.error, prompt.error].some((failure) => failure instanceof SessionExpired)) onSignOut();
  }, [datasets.error, dataset.error, prompts.error, prompt.error, onSignOut]);

  async function loadModels() {
    if (!gatewayKey.trim()) return;
    setLoadingModels(true);
    setError('');
    setLiveModel(null);
    setJudgeModel(null);
    setAvailableModels([]);
    try {
      const models = await request({
        url: `${path}/evaluation-runs/models`, method: 'post', data: { gateway_key: gatewayKey.trim() },
      });
      setAvailableModels(models);
      if (models.length === 1) {
        setLiveModel(models[0]);
        setJudgeModel(models[0]);
      }
      if (!models.length) setError('No live models are enabled for this gateway key.');
    } catch (failure) {
      if (failure instanceof SessionExpired) onSignOut();
      else setError(errorMessage(failure, 'Could not load live models.'));
    } finally {
      setLoadingModels(false);
    }
  }

  const limit = live ? 10 : 50;
  const count = dataset.data?.cases.length;
  const caseWarning = count === 0 ? 'Add a test case to this dataset before running it.'
    : count > limit ? `This dataset has ${count} cases. Choose a dataset with up to ${limit} cases.` : '';
  const template = versions.find((item) => String(item.version) === selectedVersion)?.template;
  const requiredVariables = typeof template === 'string' ? templateVariables(template) : [];
  const incompatible = (dataset.data?.cases ?? []).filter((item) =>
    requiredVariables.some((name) => !Object.hasOwn(item.variables ?? {}, name)));
  const cannotRun = incompatible.length > 0 || Boolean(caseWarning) || !selectedDataset || dataset.isPending || dataset.isError || !selectedPrompt || !selectedVersion
    || (live && (!liveModel || loadingModels)) || (needsJudge && (!live || !judgeModel));

  async function submit(event) {
    event.preventDefault();
    if (cannotRun) return;
    setError('');
    setBusy(true);
    try {
      const run = await request({
        url: `${path}/evaluation-runs`, method: 'post',
        timeout: { response: 60_000, deadline: 65_000 },
        data: {
          dataset_id: selectedDataset, prompt_id: selectedPrompt, prompt_version: Number(selectedVersion),
          ...(live ? { model: liveModel, gateway_key: gatewayKey.trim() } : {}),
          ...(needsJudge ? { judge_model: judgeModel } : {}),
        },
      });
      onCreated(run);
    } catch (failure) {
      if (failure instanceof SessionExpired) onSignOut();
      else setError(errorMessage(failure, 'Could not start the evaluation run.'));
    } finally {
      setBusy(false);
    }
  }

  const queryError = datasets.error ?? dataset.error ?? prompts.error ?? prompt.error;

  return (
    <Paper withBorder p="lg" className={panels.panel}>
      <Stack component="form" onSubmit={submit}>
        <Group justify="space-between" align="start">
          <Title order={2}>Run evaluation</Title>
          <SegmentedControl aria-label="Evaluation provider" value={mode} onChange={(value) => {
            setMode(value);
            setError('');
          }} disabled={busy || loadingModels} data={[
            { label: 'Offline mock', value: 'mock' }, { label: 'Live model', value: 'live' },
          ]} />
        </Group>
        <Text size="sm" c="dimmed">{live
          ? 'Live runs can incur provider charges. Each run is limited to 10 cases, 1,024 output tokens per case, and 45 seconds.'
          : 'The mock echoes the rendered prompt with a “Mock response:” prefix. Each mock run supports up to 50 cases.'}</Text>
        {(error || queryError) && <Alert color="red" role="alert">{error || errorMessage(queryError, 'Could not load evaluation options.')}</Alert>}
        {(datasets.isPending || prompts.isPending) && <Loader aria-label="Loading run options" />}
        <SimpleGrid cols={{ base: 1, md: 3 }}>
          <Select label="Dataset" data={datasets.data?.map((item) => ({ value: item.id, label: item.name }))}
            value={selectedDataset ?? null} onChange={setDatasetId} allowDeselect={false} disabled={busy}
            placeholder="Create a dataset first" />
          <Select label="Prompt" data={prompts.data?.map((item) => ({ value: item.id, label: item.name }))}
            value={selectedPrompt ?? null} onChange={(value) => { setPromptId(value); setVersion(null); }}
            allowDeselect={false} disabled={busy} placeholder="Create a prompt first" />
          <Select label="Published version" data={versions.map((item) => ({
            value: String(item.version), label: `Version ${item.version}`,
          }))}
            value={selectedVersion ?? null} onChange={setVersion} allowDeselect={false} disabled={busy}
            placeholder={prompt.isFetching ? 'Loading versions' : 'Publish a draft first'} />
        </SimpleGrid>
        {live && (
          <SimpleGrid cols={{ base: 1, md: needsJudge ? 3 : 2 }}>
            <Stack gap="xs">
              <PasswordInput label="Project gateway key" autoComplete="off" value={gatewayKey}
                disabled={busy || loadingModels} onChange={(event) => {
                  setGatewayKey(event.currentTarget.value);
                  setAvailableModels([]);
                  setLiveModel(null);
                  setJudgeModel(null);
                }} />
              <Button variant="light" onClick={loadModels} loading={loadingModels}
                disabled={busy || !gatewayKey.trim()}>Load live models</Button>
            </Stack>
            <Select label="Live model" value={liveModel} data={availableModels} searchable placeholder={availableModels.length ? 'Choose a model' : 'Load models first'} onChange={setLiveModel}
              disabled={busy || loadingModels || !availableModels.length} />
            {needsJudge && <Select label="Judge model" value={judgeModel} data={availableModels} searchable placeholder={availableModels.length ? 'Choose a model' : 'Load models first'}
              description="Use the same judge when comparing models."
              onChange={setJudgeModel} disabled={busy || loadingModels || !availableModels.length} />}
          </SimpleGrid>
        )}
        {needsJudge && <Text size="sm" c="dimmed">{live
          ? 'Rubric cases make one additional model call to score each answer.'
          : 'This dataset includes rubric cases. Select Live model to choose a judge.'}</Text>}
        {incompatible.length > 0 && <Alert color="orange" role="alert">
          {incompatible.length} cases lack one or more required variables ({requiredVariables.join(', ')}).
          Update those cases or select another prompt version.
        </Alert>}
        {caseWarning && <Alert color="orange" role="status">{caseWarning}</Alert>}
        <Group>
          <Button type="submit" loading={busy} disabled={cannotRun}>
            {live ? 'Run with live model' : 'Run with mock'}
          </Button>
          {count > 0 && !caseWarning && <Text size="sm" c="dimmed">{count} {count === 1 ? 'case' : 'cases'} · Limit {limit}</Text>}
        </Group>
      </Stack>
    </Paper>
  );
}

export default function EvaluationRuns({ path, request, userId, onSignOut, canEdit, initialPrompt }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(null);
  const [comparisonId, setComparisonId] = useState(null);
  const runsPath = `${path}/evaluation-runs`;
  const listKey = ['evaluation-runs', userId, runsPath];
  const history = useQuery({
    queryKey: listKey, queryFn: ({ signal }) => request({ url: runsPath, signal }),
  });
  const id = selected ?? history.data?.[0]?.id;
  const detailPath = `${runsPath}/${id}`;
  const result = useQuery({
    queryKey: ['evaluation-run', userId, detailPath], enabled: Boolean(id), staleTime: Infinity,
    queryFn: ({ signal }) => request({ url: detailPath, signal }),
  });

  const comparable = (history.data ?? []).filter((item) => item.id !== id && result.data
    && item.dataset_id === result.data.dataset_id && item.prompt_id === result.data.prompt_id
    && item.dataset_id && item.prompt_id);
  const baseline = comparable.find((item) => item.id === comparisonId);
  const baselinePath = `${runsPath}/${baseline?.id}`;
  const baselineDetail = useQuery({
    queryKey: ['evaluation-run', userId, baselinePath], enabled: Boolean(baseline), staleTime: Infinity,
    queryFn: ({ signal }) => request({ url: baselinePath, signal }),
  });

  useEffect(() => {
    if ([history.error, result.error, baselineDetail.error].some((failure) => failure instanceof SessionExpired)) onSignOut();
  }, [history.error, result.error, baselineDetail.error, onSignOut]);

  function onCreated(run) {
    queryClient.setQueryData(['evaluation-run', userId, `${runsPath}/${run.id}`], run);
    queryClient.setQueryData(listKey, (current) => [run, ...(current ?? [])].slice(0, 25));
    setSelected(run.id);
    setComparisonId(null);
    void queryClient.invalidateQueries({ queryKey: listKey });
  }

  return (
    <Stack>
      {canEdit && <RunForm initialPrompt={initialPrompt} path={path} request={request} userId={userId} onSignOut={onSignOut} onCreated={onCreated} />}
      <Paper withBorder p="lg" className={panels.panel}>
        <Stack>
          <Title order={2}>Recent runs</Title>
          {(history.isPending || (id && result.isPending)) && <Loader aria-label="Loading evaluation runs" />}
          {(history.error || result.error) && <Alert color="red">{errorMessage(history.error ?? result.error, 'Could not load evaluation runs.')}</Alert>}
          {history.data?.length === 0 && <Text c="dimmed">No evaluation runs yet.</Text>}
          {history.data?.length > 0 && (
            <Select label="Saved run" data={history.data.map((item) => ({
              value: item.id,
              label: `${item.model} · ${item.dataset_name} · ${item.prompt_name} v${item.prompt_version} · ${new Date(item.created_at).toLocaleString()}`,
            }))} value={id} onChange={(value) => { setSelected(value); setComparisonId(null); }} allowDeselect={false} searchable />
          )}
          {comparable.length > 0 && <Select label="Compare with saved run" clearable searchable value={comparisonId}
            onChange={setComparisonId} data={comparable.map((item) => ({ value: item.id,
              label: `v${item.prompt_version} · ${item.model} · ${new Date(item.created_at).toLocaleString()}`,
            }))} />}
          {baseline && <Stack gap="xs">
            <Text size="xs" c="dimmed">Saved runs reflect the dataset and settings used at run time.</Text>
            <DataTable rows={[result.data, baseline]} label="Run comparison" columns={[
              { title: 'Version', render: (item) => `v${item.prompt_version}` },
              { title: 'Model', render: (item) => item.model === MOCK_MODEL ? 'Offline mock' : item.model },
              { title: 'Judge', render: (item) => item.judge_model ?? '—' },
              { title: 'Passed', render: (item) => item.passed },
              { title: 'Failed', render: (item) => item.failed },
              { title: 'Errors', render: (item) => item.errors },
            ]} />
            {baselineDetail.isPending && <Loader size="sm" aria-label="Loading baseline cases" />}
            {baselineDetail.error && !(baselineDetail.error instanceof SessionExpired) && (
              <Alert color="red" role="alert">{errorMessage(baselineDetail.error, 'Could not load baseline cases.')}</Alert>
            )}
            {baselineDetail.data && <CaseComparison key={`${id}:${baseline.id}`}
              current={result.data} baseline={baselineDetail.data} />}
          </Stack>}
          {result.data && <RunResults key={id} run={result.data} />}
        </Stack>
      </Paper>
    </Stack>
  );
}
