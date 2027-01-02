import React from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/inter';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './theme.css';
import App from './App.jsx';
import { theme, themeVariables } from './theme.js';

document.documentElement.style.removeProperty('background-color');
sessionStorage.removeItem('nexus_access_token');

const queryClient = new QueryClient();

createRoot(document.getElementById('root')).render(
  <React.StrictMode><QueryClientProvider client={queryClient}><MantineProvider theme={theme} cssVariablesResolver={themeVariables} defaultColorScheme="auto"><Notifications position="bottom-right" autoClose={4500} /><App /></MantineProvider></QueryClientProvider></React.StrictMode>,
);
