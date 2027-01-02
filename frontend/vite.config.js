import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backendOrigin = process.env.AINEXUS_API_ORIGIN ?? 'http://localhost:8000';
const proxy = { '/api': backendOrigin, '/v1': backendOrigin, '/health': backendOrigin };

export default defineConfig({ plugins: [react()], server: { proxy }, preview: { proxy } });
