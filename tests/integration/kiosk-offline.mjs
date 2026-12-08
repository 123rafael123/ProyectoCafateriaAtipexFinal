import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { build, preview } from 'vite';

const tempRoot = await realpath(tmpdir());
const tempDir = await mkdtemp(join(tempRoot, 'atipax-kiosk-offline-'));
const outDir = join(tempDir, 'dist');
const profileDir = join(tempDir, 'browser');
const base = '/atipax-test/';
const api = createServer((request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', request.headers['access-control-request-headers'] || '*');
  response.setHeader('Content-Type', 'application/json');
  if (request.method === 'OPTIONS') return response.end();
  const resource = new URL(request.url, 'http://localhost').pathname.split('/').at(-1);
  const fixtures = {
    productos: [{ id: 'qa-product', nombre: 'Brownie', precio: 12, stock: 10, categoria_id: 'postres', imagen_url: '/assets/atipax-brownie.jpg' }],
    categorias: [{ id: 'postres', nombre: 'Postres' }],
  };
  response.end(JSON.stringify(fixtures[resource] || []));
});
let server;
let context;
const launch = () => chromium.launchPersistentContext(profileDir, { reducedMotion: 'reduce' });
try {
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:' + api.address().port;
  process.env.VITE_SUPABASE_ANON_KEY = 'test-public';
  await build({ base, build: { outDir }, logLevel: 'error' });
  server = await preview({
    base, build: { outDir }, logLevel: 'error',
    preview: { host: '127.0.0.1', port: 0, strictPort: true },
  });
  const { port } = server.httpServer.address();
  const kiosk = 'http://127.0.0.1:' + port + base + 'kiosco/';
  const model = await fetch(new URL('../voice/vosk-model-small-es-0.42.bin', kiosk), {
    headers: { Range: 'bytes=0-1' },
  });
  assert.equal(model.status, 206);
  assert.deepEqual([...new Uint8Array(await model.arrayBuffer())], [0x1f, 0x8b]);

  context = await launch();

  const first = await context.newPage();
  await first.goto(kiosk);
  await first.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 12000 });
  await expect.poll(() => first.evaluate(async () => {
    for (const key of await caches.keys()) {
      if ((await (await caches.open(key)).keys()).some(({ url }) => url.endsWith('/assets/atipax-brownie.jpg'))) return true;
    }
    return false;
  })).toBe(true);
  await context.close();

  context = await launch();
  await context.setOffline(true);
  const page = await context.newPage();
  await page.goto(kiosk);
  page.setDefaultTimeout(7000);
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  await button('Toca para comenzar').click();
  await button('Para llevar').click();
  const brownie = button(/Brownie/);
  await expect(brownie).toBeVisible();
  await brownie.scrollIntoViewIfNeeded();
  await expect.poll(() => brownie.locator('img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await brownie.click();
  await button(/Ver pedido/).click();
  await expect(page.getByText('Sin internet. Tu pedido sigue aqui.', { exact: false })).toBeVisible();
  await expect(page.locator('.kiosk-review-total')).toContainText('Bs 12.00');
  await expect(button('Confirmar pedido')).toBeDisabled();
  await context.close();
  context = await launch();
  await context.setOffline(true);
  const resumed = await context.newPage();
  await resumed.goto(kiosk);
  await expect(resumed.getByRole('heading', { name: 'Tu pedido', exact: true })).toBeVisible();
  await expect(resumed.getByText('Brownie', { exact: true })).toBeVisible();
  await expect(resumed.locator('.kiosk-review-total')).toContainText('Bs 12.00');
  const confirm = resumed.getByRole('button', { name: 'Confirmar pedido' });
  await expect(confirm).toBeDisabled();
  await context.setOffline(false);
  await expect(confirm).toBeEnabled();
  assert.equal(await resumed.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
  console.log('Kiosco: conserva la carta y recupera el carrito y el total despues de reiniciar sin internet.');
} finally {
  await context?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  await new Promise((resolve) => api.close(resolve));
  const resolved = await realpath(tempDir);
  if (dirname(resolved) === tempRoot && basename(resolved).startsWith('atipax-kiosk-offline-')) {
    await rm(resolved, { recursive: true, force: true });
  }
}

