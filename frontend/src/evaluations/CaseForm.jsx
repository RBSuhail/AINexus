import { useRef, useState } from 'react';
import { Alert, Button, Checkbox, Group, NumberInput, Select, Stack, Text, TextInput, Textarea } from '@mantine/core';
import styles from './Evaluations.module.css';

export const CHECK_LABELS = {
  exact_match: 'Exact match',
  contains_text: 'Contains text',
  valid_json: 'Valid JSON',
  rubric: 'Rubric',
};

const CHECK_OPTIONS = Object.entries(CHECK_LABELS).map(([value, label]) => ({ value, label }));

export default function CaseForm({ testCase, initialVariables, responseText, onSave, onCancel, busy }) {
  const nextId = useRef(0);
  const [variables, setVariables] = useState(() => Object.entries(testCase?.variables ?? initialVariables ?? {})
    .map(([name, value], index) => ({ id: `existing-${index}`, name, value })));
  const [name, setName] = useState(testCase?.name ?? '');
  const [checkType, setCheckType] = useState(testCase?.check_type ?? 'contains_text');
  const [expected, setExpected] = useState(testCase?.expected ?? '');
  const [criteria, setCriteria] = useState(() => (testCase?.rubric?.criteria ?? [])
    .map((criterion, index) => ({ ...criterion, id: `criterion-${index}` })));
  const [passingScore, setPassingScore] = useState(testCase?.rubric?.passing_score ?? 1);
  const [error, setError] = useState('');

  function submit(event) {
    event.preventDefault();
    const entries = variables.map((item) => [item.name.trim(), item.value]);
    if (entries.some(([key]) => !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key))) {
      setError('Use letters, digits, or underscores for variable names. Start with a letter or underscore.');
      return;
    }
    if (new Set(entries.map(([key]) => key)).size !== entries.length) {
      setError('Each variable name must be unique.');
      return;
    }
    if (!name.trim() || (checkType === 'contains_text' && !expected.trim())) {
      setError('Enter a case name and the text to look for.');
      return;
    }
    if (checkType === 'rubric' && (
      !Number.isInteger(passingScore) || passingScore < 1 || passingScore > criteria.length
      || criteria.some((criterion) => !criterion.description.trim())
    )) {
      setError('Enter each criterion and a passing score between 1 and the number of criteria.');
      return;
    }
    setError('');
    onSave({
      name: name.trim(), variables: Object.fromEntries(entries),
      check_type: checkType, expected: ['valid_json', 'rubric'].includes(checkType) ? null : expected,
      ...(checkType === 'rubric' ? { rubric: {
        criteria: criteria.map(({ description, required }) => ({ description: description.trim(), required })),
        passing_score: passingScore,
      } } : {}),
    });
  }

  function changeVariable(id, field, value) {
    setVariables((current) => current.map((item) => item.id === id ? { ...item, [field]: value } : item));
  }

  function addVariable() {
    const id = `new-${nextId.current++}`;
    setVariables((current) => [...current, { id, name: '', value: '' }]);
  }

  function updateCriterion(id, field, value) {
    setCriteria((current) => current.map((item) => item.id === id ? { ...item, [field]: value } : item));
  }

  function addCriterion() {
    const id = `new-criterion-${nextId.current++}`;
    setCriteria((current) => [...current, { id, description: '', required: false }]);
  }

  return (
    <Stack component="form" gap="sm" onSubmit={submit}>
      {error && <Alert color="red" role="alert">{error}</Alert>}
      <TextInput label="Case name" value={name} maxLength={120} required disabled={busy}
        onChange={(event) => setName(event.currentTarget.value)} />
      <Text size="sm" fw={600}>Prompt variables</Text>
      {variables.map(({ id, name, value }, index) => (
        <div key={id} className={styles.variableRow}>
          <TextInput label={`Variable ${index + 1} name`} placeholder="customer_name"
            value={name} maxLength={64} required disabled={busy}
            onChange={(event) => changeVariable(id, 'name', event.currentTarget.value)} />
          <TextInput label={`Variable ${index + 1} value`} value={value} maxLength={2000} disabled={busy}
            onChange={(event) => changeVariable(id, 'value', event.currentTarget.value)} />
          <Button className={styles.variableRemove} variant="subtle" color="red" disabled={busy} aria-label={`Remove variable ${index + 1}`}
            onClick={() => setVariables((current) => current.filter((item) => item.id !== id))}>Remove</Button>
        </div>
      ))}
      <Group>
        <Button variant="light" onClick={addVariable} disabled={busy || variables.length >= 25}>Add variable</Button>
      </Group>
      <Select label="Response check" data={CHECK_OPTIONS} value={checkType} allowDeselect={false}
        onChange={setCheckType} disabled={busy} />
      {(checkType === 'exact_match' || checkType === 'contains_text') && (
        <Stack gap="xs">
          <Textarea label="Expected text" value={expected} maxLength={20000} disabled={busy}
            required={checkType === 'contains_text'}
            description={checkType === 'exact_match' ? 'Match the entire response exactly, including spaces.' : 'Find this text anywhere in the response.'}
            onChange={(event) => setExpected(event.currentTarget.value)} />
          {responseText && responseText.length <= 20000 && <Group>
            <Button variant="subtle" size="compact-sm" disabled={busy} onClick={() => setExpected(responseText)}>
              Use response as expected text
            </Button>
          </Group>}
        </Stack>
      )}
      {checkType === 'rubric' && (
        <>
          <Text size="sm" c="dimmed">Each satisfied criterion earns one point. A required criterion must pass.</Text>
          {criteria.map(({ id, description, required }, index) => (
            <Stack key={id} gap="xs">
              <Textarea label={`Criterion ${index + 1}`} value={description} maxLength={500}
                required disabled={busy} onChange={(event) => updateCriterion(id, 'description', event.currentTarget.value)} />
              <Group justify="space-between">
                <Checkbox label={`Require criterion ${index + 1}`} checked={required} disabled={busy}
                  onChange={(event) => updateCriterion(id, 'required', event.currentTarget.checked)} />
                <Button variant="subtle" color="red" size="xs" disabled={busy}
                  onClick={() => {
                    setCriteria((current) => current.filter((item) => item.id !== id));
                    if (passingScore > criteria.length - 1) setPassingScore(Math.max(1, criteria.length - 1));
                  }}>Remove criterion</Button>
              </Group>
            </Stack>
          ))}
          <Group><Button variant="light" onClick={addCriterion} disabled={busy || criteria.length >= 8}>Add criterion</Button></Group>
          <NumberInput label="Passing score" value={passingScore} onChange={setPassingScore}
            min={1} max={Math.max(1, criteria.length)} allowDecimal={false} disabled={busy} />
        </>
      )}
      <Group>
        <Button type="submit" loading={busy}>{testCase ? 'Save case' : 'Add case'}</Button>
        <Button variant="subtle" disabled={busy} onClick={onCancel}>Cancel</Button>
      </Group>
    </Stack>
  );
}
