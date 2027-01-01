import { useEffect, useState } from 'react';
import { Alert, Button, Group, Paper, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { errorMessage, SessionExpired } from '../session.js';
import { formatUsd } from './usage.js';
import styles from './Gateway.module.css';

function MoneyInput({ name, label, defaultValue, required, positive = false, description }) {
  return (
    <TextInput name={name} label={label} defaultValue={defaultValue} required={required}
      type="number" min={positive ? '0.000001' : '0'} step="0.000001"
      max="999999.999999" description={description} />
  );
}

export default function BillingSettings({ userId, path, request, onSignOut }) {
  const [saving, setSaving] = useState('');
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['organization-billing', userId, path],
    queryFn: ({ signal }) => request({ url: path, signal }),
    retry: false,
  });

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  async function submit(event, section) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (section === 'prices') values.model = values.model.trim();
    if (section === 'budget') values.monthly_budget_usd ||= null;
    setSaving(section);
    setFailure('');
    setNotice('');
    try {
      await request({
        url: `${path}/${section}`,
        method: section === 'budget' ? 'put' : 'post',
        data: values,
      });
      setNotice(section === 'budget' ? 'Budget saved.' : 'Price version saved.');
      await refetch();
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      else setFailure(errorMessage(error, 'Could not save billing settings.'));
    } finally {
      setSaving('');
    }
  }

  return (
    <Stack gap="lg">
      <Group justify="flex-end">
        <Button variant="default" onClick={() => refetch()}>Refresh billing</Button>
      </Group>
      {isPending && <Text c="dimmed">Loading billing settings…</Text>}
      {error && !(error instanceof SessionExpired) && (
        <Alert color="red" role="alert">{errorMessage(error, 'Could not load billing settings.')}</Alert>
      )}
      {notice && <Text role="status" size="sm">{notice}</Text>}
      {failure && <Alert color="red" role="alert">{failure}</Alert>}
      {data && (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg" style={{ alignItems: 'start' }}>
          <Paper withBorder p="lg" className={styles.panel}>
            <form onSubmit={(event) => submit(event, 'budget')}
              key={data.monthly_budget_usd ?? 'unlimited'}>
              <Stack>
                <Title order={2}>Monthly budget</Title>
                <div>
                  <Text className={styles.metricNumber}>{formatUsd(data.reserved_and_charged_usd)}</Text>
                  <Text c="dimmed" size="sm">Charged or reserved this month (UTC)</Text>
                </div>
                <MoneyInput name="monthly_budget_usd" label="Monthly gateway budget (USD)"
                  defaultValue={data.monthly_budget_usd ?? ''}
                  description="Leave blank for no cap. With a cap set, live models need a price and enough budget for a reservation." />
                <Button type="submit" loading={saving === 'budget'} disabled={saving === 'prices'}>Save budget</Button>
              </Stack>
            </form>
          </Paper>
          <Paper withBorder p="lg" className={styles.panel}>
            <form onSubmit={(event) => submit(event, 'prices')}>
              <Stack>
                <Title order={2}>Model prices</Title>
                {data.prices.map((price) => (
                  <Paper key={price.id} withBorder p="sm">
                    <Text size="sm" fw={650} style={{ overflowWrap: 'anywhere' }}>{price.model}</Text>
                    <Text size="sm" c="dimmed">
                      {formatUsd(price.input_per_million)} input / {formatUsd(price.output_per_million)} output per million tokens
                      {' · '}{formatUsd(price.reservation_usd)} reserved per attempt
                    </Text>
                  </Paper>
                ))}
                <TextInput name="model" label="Configured model ID" placeholder="openai/gpt-4.1-mini"
                  maxLength={120} required />
                <MoneyInput name="input_per_million" label="Input USD per million tokens" required />
                <MoneyInput name="output_per_million" label="Output USD per million tokens" required />
                <MoneyInput name="reservation_usd" label="USD reserved per provider attempt" required positive
                  description="Choose an amount that covers the worst-case request cost at your provider." />
                <Button type="submit" loading={saving === 'prices'} disabled={saving === 'budget'}>Save model price</Button>
              </Stack>
            </form>
          </Paper>
        </SimpleGrid>
      )}
    </Stack>
  );
}
