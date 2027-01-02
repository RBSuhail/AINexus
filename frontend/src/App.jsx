import { lazy, Suspense, useState } from 'react';
import {
  Alert, Button, Center, Container, Loader, Paper, PasswordInput, Stack, Text, TextInput, Title,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { useApi } from './hooks/useApi.js';
import { signIn, useSession } from './hooks/useSession.js';
import Brand from './workspace/Brand.jsx';
import styles from './App.module.css';

const Appearance = lazy(() => import('./workspace/Appearance.jsx'));
const Workspace = lazy(() => import('./Workspace.jsx'));

function SignIn({ onSession }) {
  const [capsLock, setCapsLock] = useState(false);
  const [mode, setMode] = useState('login');
  const { execute, loading: busy, error, reset } = useApi(signIn, 'Authentication failed.');
  const form = useForm({
    initialValues: { email: '', password: '' },
    validate: {
      email: (value) => /.+@.+\..+/.test(value) ? null : 'Enter a valid email',
      password: (value) => value.length >= 12 ? null : 'Use at least 12 characters',
    },
  });

  async function submit(values) {
    if (busy) return;
    let userId;
    try {
      userId = await execute(mode, values);
    } catch {
      return;
    }
    onSession(userId);
  }

  const loggingIn = mode === 'login';
  return (
    <main className={styles.authLayout}>
      <section className={styles.authIntro} aria-labelledby="brand-intro">
        <div className={styles.introHeader}>
          <Brand />
          <Suspense fallback={null}><Appearance /></Suspense>
        </div>
        <div className={styles.introCopy}>
          <p id="brand-intro" className={styles.introTitle}>One workspace for your AI models</p>
          <p>Connect providers, test models with your team, and track gateway usage.</p>
        </div>
      </section>
      <section className={styles.authBody} aria-labelledby="auth-heading">
        <Paper className={styles.authForm}>
          <form onSubmit={form.onSubmit(submit)}>
            <Stack gap="lg">
              <Stack gap="xs">
                <Title order={1} id="auth-heading">{loggingIn ? 'Sign in' : 'Create an account'}</Title>
                <Text c="dimmed" size="sm">
                  {loggingIn ? 'Use your work email to open your workspace.'
                    : 'Use the email address on your invitation. You can enter the code after registration.'}
                </Text>
              </Stack>
              {error && <Alert color="red" role="alert">{error}</Alert>}
              <TextInput label="Email" type="email" placeholder="you@company.com" autoComplete="email" required {...form.getInputProps('email')} />
              <PasswordInput
                label="Password"
                onKeyUp={(event) => setCapsLock(event.getModifierState('CapsLock'))}
                onBlurCapture={() => setCapsLock(false)}
                description={loggingIn ? undefined : 'Use at least 12 characters.'}
                autoComplete={loggingIn ? 'current-password' : 'new-password'}
                visibilityToggleButtonProps={{ 'aria-label': 'Toggle password visibility', tabIndex: 0 }}
                required
                maxLength={128}
                {...form.getInputProps('password')}
              />
              {capsLock && <Text role="status" size="sm" c="var(--nexus-warning)">Caps Lock is on</Text>}
              <Button type="submit" loading={busy}>{loggingIn ? 'Sign in' : 'Register'}</Button>
              <Button
                type="button" variant="subtle" disabled={busy}
                onClick={() => {
                  form.setFieldValue('password', '');
                  form.clearErrors();
                  reset();
                  setMode(loggingIn ? 'register' : 'login');
                }}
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
  const { userId, setUserId, endSession, restoreFailed, retryRestore } = useSession();

  if (restoreFailed) return (
    <Container size={420} className={styles.auth}>
      <Stack>
        <Alert color="red" role="alert">Could not restore your session.</Alert>
        <Button onClick={retryRestore}>
          Retry
        </Button>
      </Stack>
    </Container>
  );
  if (userId === undefined) return <Center component="main" mih="100dvh"><Loader role="status" aria-label="Restoring session" /></Center>;
  if (!userId) return <SignIn onSession={setUserId} />;
  return (
    <Suspense fallback={<Center component="main" mih="100dvh"><span role="status">Loading workspace…</span></Center>}>
      <Workspace key={userId} userId={userId} onSignOut={endSession} />
    </Suspense>
  );
}
