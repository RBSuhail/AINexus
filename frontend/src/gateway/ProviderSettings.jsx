import { useEffect, useState } from 'react';
import {
  Alert, Badge, Button, Card, Checkbox, Drawer, Group, Loader, PasswordInput, SimpleGrid, Stack, Text, TextInput, Title,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatUsd } from './usage.js';
import { errorMessage, SessionExpired } from '../hooks/useApi.js';

const PROVIDERS = [
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'groq', label: 'Groq' },
];

function ProviderForm({ provider, configuration, available, catalogModels, modelOptions, save, onSaved, onPending }) {
  const supportsSelection = catalogModels.length > 0;
  const [model, setModel] = useState(catalogModels.includes(configuration?.model) ? '' : configuration?.model ?? '');
  const enabledModels = (configuration?.gateway_models ?? []).map((alias) => alias.slice(provider.id.length + 1));
  const modelName = model.trim();
  const options = modelOptions.filter((item) => catalogModels.includes(item.model) || item.model === modelName);
  if (modelName && !options.some((item) => item.model === modelName)) {
    options.push({ model: modelName, input_per_million: null, output_per_million: null });
  }
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setPending(true);
    onPending(true);
    setError('');
    try {
      await save(provider.id, {
        model: modelName || (catalogModels.includes(configuration?.model) ? configuration.model : catalogModels[0]),
        enabled: values.has('enabled'),
        ...(supportsSelection && available ? { selected_models: values.getAll('selected_models') } : {}),
        api_key: values.get('api_key')?.trim() || null,
      });
      form.elements.api_key.value = '';
      onSaved();
    } catch (error) {
      if (!(error instanceof SessionExpired)) {
        setError(errorMessage(error, 'Could not save the provider configuration.'));
      }
    } finally {
      setPending(false);
      onPending(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Stack>
          <TextInput name="model" label={supportsSelection ? 'Custom model ID' : `${provider.label} model`}
            value={model} onChange={(event) => setModel(event.currentTarget.value)}
            description={supportsSelection ? 'Optional. Add an upstream model ID to the choices below.' : undefined}
            required={!supportsSelection} maxLength={100} />
          <PasswordInput name="api_key" aria-label={`${provider.label} API key`}
            label={`${provider.label} API key`}
            visibilityToggleButtonProps={{ 'aria-label': `Toggle ${provider.label} key visibility` }} minLength={8} maxLength={1024} autoComplete="off"
            required={!configuration} disabled={!available}
            description={configuration ? 'Leave blank to keep the saved key.' : undefined} />
          <Checkbox name="enabled" label={`Enable ${provider.label} requests`}
            defaultChecked={available && configuration?.enabled} disabled={!available} />
          {supportsSelection && <Stack component="fieldset" gap="sm" p="sm" disabled={!available || pending}>
            <Text component="legend" fw={600} size="sm">Models</Text>
            <Text size="xs" c="dimmed">Select the models to make available to this organization.</Text>
            {options.map((option) => (
              <Checkbox key={option.model} name="selected_models" value={option.model} label={option.model}
                defaultChecked={enabledModels.includes(option.model)}
                description={option.input_per_million == null || option.output_per_million == null
                  ? 'Price not configured'
                  : `${formatUsd(option.input_per_million)} input · ${formatUsd(option.output_per_million)} output per million tokens`} />
            ))}
          </Stack>}
          {error && <Alert color="red" role="alert">{error}</Alert>}
          <Button mt="auto" type="submit" loading={pending} disabled={!available && !configuration}>
            Save {provider.label}
          </Button>
      </Stack>
    </form>
  );
}

export default function ProviderSettings({ userId, organizationId, request, onSignOut }) {
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);
  const path = `/organizations/${organizationId}/providers`;
  const queryKey = ['provider-configurations', userId, organizationId];
  const queryClient = useQueryClient();
  const { data, isPending, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => request({ url: path, signal }),
    retry: false,
  });

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  async function save(provider, data) {
    try {
      const configuration = await request({ url: `${path}/${provider}`, method: 'put', data });
      queryClient.setQueryData(queryKey, (current) => ({
        ...current,
        providers: [...current.providers.filter((item) => item.provider !== provider), configuration],
      }));
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['organization-billing', userId] });
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      throw error;
    }
  }

  const configuration = data?.providers.find(({ provider }) => provider === selected?.id);

  return (
    <Stack>
      {isPending && <Loader aria-label="Loading provider configurations" />}
      {error && !(error instanceof SessionExpired) && (
        <Alert color="red" role="alert">
          <Stack>
            <Text>{errorMessage(error, 'Could not load provider configurations.')}</Text>
            <Button type="button" variant="default" onClick={() => refetch()}>Retry</Button>
          </Stack>
        </Alert>
      )}
      {data && (
        <>
          {!data.encryption_available && (
            <Alert>Set PROVIDER_ENCRYPTION_KEY on the server to enable live providers.</Alert>
          )}
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
            {PROVIDERS.map((provider) => {
              const record = data.providers.find((item) => item.provider === provider.id);
              return <Card withBorder p="md" key={provider.id}>
                <Stack gap="sm">
                  <Group justify="space-between"><Title order={2}>{provider.label}</Title>
                    <Badge variant="light" color={record?.enabled && data.encryption_available ? 'teal' : 'gray'}>
                      {record?.enabled && data.encryption_available ? 'Enabled' : record ? 'Disabled' : 'Unconfigured'}
                    </Badge>
                  </Group>
                  {record && <Text size="sm" c="dimmed">
                    {(record.gateway_models ?? [provider.id + '/' + record.model]).join(' · ') || 'No models selected'}
                  </Text>}
                  <Button variant="default" onClick={() => setSelected(provider)} disabled={!data.encryption_available && !record}>
                    Configure {provider.label}
                  </Button>
                </Stack>
              </Card>;
            })}
          </SimpleGrid>
          <Drawer opened={Boolean(selected)} onClose={() => { if (!saving) setSelected(null); }}
            closeOnEscape={!saving} closeOnClickOutside={!saving} withCloseButton={!saving}
            position="right" title={selected ? `Configure ${selected.label}` : 'Configure provider'}>
            {selected && <ProviderForm key={selected.id} provider={selected} configuration={configuration}
              available={data.encryption_available} catalogModels={data.catalog_models?.[selected.id] ?? []} modelOptions={data.model_options?.[selected.id] ?? []}
              save={save} onSaved={() => setSelected(null)} onPending={setSaving} />}
          </Drawer>
        </>
      )}
    </Stack>
  );
}
