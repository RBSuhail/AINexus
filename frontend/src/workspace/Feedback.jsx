import { Alert, Badge, Button, Group, Loader, Modal, Stack, Text, Title } from '@mantine/core';

export function PageHeader({ title, description }) {
  return <div><Title order={1} size="h2">{title}</Title>
    {description && <Text size="sm" c="dimmed" mt={4}>{description}</Text>}
  </div>;
}

export function Loading({ label }) {
  return <Group role="status" gap="xs"><Loader size="xs" aria-hidden /><Text size="sm">{label}</Text></Group>;
}

export function LoadError({ message, retry }) {
  return <Alert role="alert" color="red"><Group justify="space-between">
    <Text size="sm">{message}</Text>
    {retry && <Button size="xs" variant="default" onClick={retry}>Retry</Button>}
  </Group></Alert>;
}

export function StatusBadge({ label, color = 'gray' }) {
  return <Badge color={color} variant="light" tt="none">{label}</Badge>;
}

export function ConfirmDialog({ opened, title, children, confirmLabel, pending, error, onConfirm, onClose }) {
  function close() {
    if (!pending) onClose();
  }

  return <Modal opened={opened} title={title} centered onClose={close}
    withCloseButton={!pending} closeOnEscape={!pending} closeOnClickOutside={!pending}>
    <Stack>
      {children}
      {error && <LoadError message={error} />}
      <Group justify="flex-end">
        <Button variant="default" data-autofocus disabled={pending} onClick={close}>Cancel</Button>
        <Button color="red" loading={pending} onClick={onConfirm}>{confirmLabel}</Button>
      </Group>
    </Stack>
  </Modal>;
}
