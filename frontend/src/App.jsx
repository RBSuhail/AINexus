import { useEffect, useState } from 'react';
import {
  Alert, Button, Center, Container, Loader, Paper, PasswordInput, Stack, TextInput, Title,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { authenticate, errorMessage, refreshSession } from './session.js';
import Workspace from './Workspace.jsx';
import Brand from './workspace/Brand.jsx';
import styles from './App.module.css';

function SignIn({ onSession }) {
  const [mode, setMode] = useState('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const form = useForm({
    initialValues: { email: '', password: '' },
    validate: {
      email: (value) => /.+@.+\..+/.test(value) ? null : 'Enter a valid email',
      password: (value) => value.length >= 12 ? null : 'Use at least 12 characters',
    },
  });

  async function submit(values) {
    setBusy(true);
    setError('');
    try {
      onSession(await authenticate(mode, values));
    } catch (error) {
      setError(errorMessage(error, 'Authentication failed'));
    } finally {
      setBusy(false);
    }
  }

  const loggingIn = mode === 'login';
  return (
    <main className={styles.authLayout}>
      <section className={styles.authIntro} aria-labelledby="brand-intro">
        <Brand />
        <div className={styles.introCopy}>
          <Title order={2} id="brand-intro">One workspace for your AI models</Title>
          <p>Connect providers, test models with your team, and track gateway usage.</p>
        </div>
      </section>
      <section className={styles.authBody} aria-labelledby="auth-heading">
        <Paper className={styles.authForm}>
          <form onSubmit={form.onSubmit(submit)}>
            <Stack gap="lg">
              <Title order={1} id="auth-heading">{loggingIn ? 'Sign in' : 'Create an account'}</Title>
              {error && <Alert color="red" role="alert">{error}</Alert>}
              <TextInput label="Email" type="email" autoComplete="email" required {...form.getInputProps('email')} />
              <PasswordInput
                label="Password"
                autoComplete={loggingIn ? 'current-password' : 'new-password'}
                visibilityToggleButtonProps={{ 'aria-label': 'Toggle password visibility', tabIndex: 0 }}
                required
                maxLength={128}
                {...form.getInputProps('password')}
              />
              <Button type="submit" loading={busy}>{loggingIn ? 'Sign in' : 'Register'}</Button>
              <Button
                type="button" variant="subtle" disabled={busy}
                onClick={() => { setError(''); setMode(loggingIn ? 'register' : 'login'); }}
              >
                {loggingIn ? 'Create account' : 'Back to sign in'}
              </Button>
            </Stack>
          </form>
        </Paper>
      </section>
    </main>
  );

}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    refreshSession().then((data) => {
      if (!cancelled) setSession(data);
    }).catch(() => {
      if (!cancelled) setRestoreFailed(true);
    });
    return () => { cancelled = true; };
  }, [restoreAttempt]);

  if (restoreFailed) return (
    <Container size={420} className={styles.auth}>
      <Stack>
        <Alert color="red" role="alert">Could not restore your session.</Alert>
        <Button onClick={() => { setRestoreFailed(false); setRestoreAttempt((count) => count + 1); }}>
          Retry
        </Button>
      </Stack>
    </Container>
  );
  if (session === undefined) return <Center mih="100dvh"><Loader aria-label="Restoring session" /></Center>;
  if (!session) return <SignIn onSession={setSession} />;
  return <Workspace key={session.user_id} userId={session.user_id} onSignOut={() => setSession(null)} />;
}
