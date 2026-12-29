import { defineConfig } from 'eslint/config';
import react from 'eslint-plugin-react';

export default defineConfig([{ files: ['src/**/*.{js,jsx}', '*.js'], plugins: { react }, languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } }, globals: { document: 'readonly', sessionStorage: 'readonly' } }, rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^React$' }], 'react/jsx-uses-vars': 'error' } }]);
