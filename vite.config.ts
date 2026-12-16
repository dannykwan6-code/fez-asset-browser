import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5178, host: '127.0.0.1' },
  preview: { port: 4178, host: '127.0.0.1' },
});
