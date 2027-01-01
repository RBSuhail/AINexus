import React from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider, createTheme } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './theme.css';
import App from './App.jsx';

sessionStorage.removeItem('nexus_access_token');

const theme = createTheme({
  primaryColor: 'indigo',
  primaryShade: 7,
  defaultRadius: 'md',
  fontFamily: 'Inter, system-ui, sans-serif',
  headings: {
    fontWeight: '700',
    sizes: { h2: { fontSize: '1.2rem' }, h3: { fontSize: '1.17rem' }, h4: { fontSize: '1rem' } },
  },
});
const queryClient = new QueryClient();

createRoot(document.getElementById('root')).render(
  <React.StrictMode><QueryClientProvider client={queryClient}><MantineProvider theme={theme}><Notifications /><App /></MantineProvider></QueryClientProvider></React.StrictMode>,
);
