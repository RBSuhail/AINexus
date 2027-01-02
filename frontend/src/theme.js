import { createTheme } from '@mantine/core';

export const theme = createTheme({
  primaryColor: 'nexus',
  colors: {
    nexus: ['#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa',
      '#3b82f6', '#3170f1', '#2563eb', '#1d4ed8', '#1e40af'],
    dark: ['#e2e8f0', '#cbd5e1', '#a6b6cd', '#64748b', '#42536b',
      '#2c3b52', '#1c293f', '#131e31', '#0b1322', '#070e1b'],
  },
  primaryShade: 7,
  defaultRadius: 'sm',
  spacing: { xs: '0.5rem', sm: '0.75rem', md: '1rem', lg: '1.25rem', xl: '2rem' },
  fontFamily: 'Inter Variable, system-ui, sans-serif',
  headings: {
    fontWeight: '700',
    sizes: { h2: { fontSize: '1.2rem' }, h3: { fontSize: '1.17rem' }, h4: { fontSize: '1rem' } },
  },
});

export const themeVariables = () => ({
  variables: {},
  light: {
    "--nexus-sidebar": "#0f172a",
    "--nexus-canvas": "#f8fafc",
    "--nexus-surface": "#fff",
    "--nexus-inset": "#f8fafc",
    "--nexus-ink": "#0f172a",
    "--nexus-accent": "#1d4ed8",
    "--nexus-border": "#e2e8f0",
    "--nexus-tint": "#eaf1ff",
    "--nexus-success": "#047857",
    "--nexus-warning": "#92400e",
    "--nexus-danger": "#b91c1c",
    "--nexus-shadow": "0 1px 3px #0f172a0a",
    "--mantine-color-placeholder": "#64748b",
    "--mantine-color-dimmed": "#475569",
  },
  dark: {
    "--nexus-sidebar": "#080f1c",
    "--nexus-canvas": "#0b1322",
    "--nexus-surface": "#131e31",
    "--nexus-inset": "#101a2b",
    "--nexus-ink": "#f1f5f9",
    "--nexus-accent": "#93c5fd",
    "--nexus-border": "#2c3b52",
    "--nexus-tint": "#1b3358",
    "--nexus-success": "#5eead4",
    "--nexus-warning": "#fbbf24",
    "--nexus-danger": "#fca5a5",
    "--nexus-shadow": "0 1px 3px #0002",
    "--mantine-color-dimmed": "#a6b6cd",
    "--mantine-color-placeholder": "#99abc4",
    "--mantine-color-default-border": "#42536b",
  },
});
