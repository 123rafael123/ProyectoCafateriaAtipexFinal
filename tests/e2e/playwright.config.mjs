import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const port = process.env.PLAYWRIGHT_PORT || '4173';
const baseURL = 'http://127.0.0.1:' + port;

export default defineConfig({
  testDir: '.',
  use: { baseURL, browserName: 'chromium', reducedMotion: 'reduce' },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port ' + port + ' --strictPort',
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    url: baseURL,
    env: { VITE_SUPABASE_URL: baseURL, VITE_SUPABASE_ANON_KEY: 'test-public' },
  },
});
