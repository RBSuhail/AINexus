import React from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider, createTheme } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import App from './App.jsx';

sessionStorage.removeItem('nexus_access_token');

const theme = createTheme({ primaryColor: 'blue', defaultRadius: 'sm', fontFamily: 'Inter, system-ui, sans-serif' });
const queryClient = new QueryClient();

createRoot(document.getElementById('root')).render(
  <React.StrictMode><QueryClientProvider client={queryClient}><MantineProvider theme={theme}><Notifications /><App /></MantineProvider></QueryClientProvider></React.StrictMode>,
);
