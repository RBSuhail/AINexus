import { useState } from 'react';
import { AppShell, Button, Container, Group, NavLink, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import axios from 'axios';
import { IconBuilding, IconFolder, IconLogout } from '@tabler/icons-react';
import styles from './App.module.css';

const api = axios.create({ baseURL: '/api/v1' });

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('nexus_access_token'));
  const [mode, setMode] = useState('login');
  const [organization, setOrganization] = useState(null);
  const [busy, setBusy] = useState(false);
  const authForm = useForm({ initialValues: { email: '', password: '' }, validate: { email: (value) => /.+@.+\..+/.test(value) ? null : 'Enter a valid email', password: (value) => value.length >= 12 ? null : 'Use at least 12 characters' } });
  const orgForm = useForm({ initialValues: { name: '' }, validate: { name: (value) => value.trim() ? null : 'Enter a name' } });
  const projectForm = useForm({ initialValues: { name: '' }, validate: { name: (value) => value.trim() ? null : 'Enter a name' } });

  async function authenticate(values) {
    setBusy(true);
    try {
      const { data } = await api.post(`/auth/${mode}`, values);
      sessionStorage.setItem('nexus_access_token', data.access_token);
      setToken(data.access_token);
    } catch (error) {
      notifications.show({ color: 'red', message: error.response?.data?.detail || 'Authentication failed' });
    } finally { setBusy(false); }
  }

  async function createResource(path, values, done) {
    setBusy(true);
    try {
      const { data } = await api.post(path, values, { headers: { Authorization: `Bearer ${token}` } });
      done(data);
      notifications.show({ color: 'green', message: 'Created successfully' });
    } catch (error) {
      notifications.show({ color: 'red', message: error.response?.data?.detail || 'Request failed' });
    } finally { setBusy(false); }
  }

  if (!token) return <Container size={420} className={styles.auth}><Stack gap="lg"><div><Title order={2}>AI Nexus</Title><Text c="dimmed">One Gateway. Multiple Models. Complete Visibility.</Text></div><Paper withBorder p="xl"><form onSubmit={authForm.onSubmit(authenticate)}><Stack><Title order={3}>{mode === 'login' ? 'Sign in' : 'Create an account'}</Title><TextInput label="Email" type="email" {...authForm.getInputProps('email')} /><PasswordInput label="Password" {...authForm.getInputProps('password')} /><Button type="submit" loading={busy}>{mode === 'login' ? 'Sign in' : 'Register'}</Button><Button variant="subtle" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create account' : 'Back to sign in'}</Button></Stack></form></Paper></Stack></Container>;

  return <AppShell navbar={{ width: 230, breakpoint: 'sm' }} header={{ height: 56 }} padding="lg"><AppShell.Header><Group h="100%" px="lg" justify="space-between"><Text fw={700}>AI Nexus</Text><Button variant="subtle" leftSection={<IconLogout size={16} />} onClick={() => { sessionStorage.removeItem('nexus_access_token'); setToken(null); }}>Sign out</Button></Group></AppShell.Header><AppShell.Navbar p="md"><NavLink label="Organizations" leftSection={<IconBuilding size={18} />} active /><NavLink label="Projects" leftSection={<IconFolder size={18} />} disabled={!organization} /></AppShell.Navbar><AppShell.Main><Container size="md"><Stack><div><Title order={2}>Workspace setup</Title><Text c="dimmed">Create an organization and its first project.</Text></div><Paper withBorder p="lg"><form onSubmit={orgForm.onSubmit((values) => createResource('/organizations', values, setOrganization))}><Stack><Title order={4}>Organization</Title><TextInput label="Name" {...orgForm.getInputProps('name')} /><Button type="submit" loading={busy}>Create organization</Button></Stack></form></Paper>{organization && <Paper withBorder p="lg"><form onSubmit={projectForm.onSubmit((values) => createResource(`/organizations/${organization.id}/projects`, values, () => projectForm.reset()))}><Stack><Title order={4}>Project in {organization.name}</Title><TextInput label="Name" {...projectForm.getInputProps('name')} /><Button type="submit" loading={busy}>Create project</Button></Stack></form></Paper>}</Stack></Container></AppShell.Main></AppShell>;
}
