import { useState } from 'react';
import { Alert, Button, Paper, Stack, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { errorMessage, SessionExpired } from '../session.js';
import styles from './Workspace.module.css';

export default function JoinOrganization({ request, onJoined, onSignOut, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const form = useForm({
    initialValues: { code: '' },
    validate: {
      code: (value) => /^[A-Za-z0-9_-]{43}$/.test(value.trim())
        ? null : 'Enter the full 43-character invitation code.',
    },
  });

  async function submit({ code }) {
    if (busy) return;
    setBusy(true);
    setFailure('');
    try {
      const organization = await request({ url: '/invitations/accept', method: 'post', data: { code: code.trim() } });
      onJoined(organization);
    } catch (error) {
      if (error instanceof SessionExpired) onSignOut();
      else setFailure(errorMessage(error, 'Could not accept the invitation. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Paper withBorder p="lg" className={styles.joinPanel}>
      <form onSubmit={form.onSubmit(submit)} noValidate aria-busy={busy}>
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            Use the account email your organization admin invited. If the code has expired, ask them for a new one.
          </Text>
          <TextInput label="Invitation code" required autoComplete="off" autoCapitalize="none"
            spellCheck={false} disabled={busy} {...form.getInputProps('code')} />
          {failure && <Alert color="red" role="alert">{failure}</Alert>}
          <div className={styles.formActions}>
            <Button type="submit" loading={busy}>Accept invitation</Button>
            {onCancel && <Button variant="default" disabled={busy} onClick={onCancel}>Cancel</Button>}
          </div>
        </Stack>
      </form>
    </Paper>
  );
}
