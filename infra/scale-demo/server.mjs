import { fork } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { build, preview } from 'vite';

const host = '127.0.0.1';
const port = Number(process.env.ATIPAX_DEMO_PORT || 4185);
const root = fileURLToPath(new URL('../../', import.meta.url));
const outDir = 'node_modules/.cache/atipax-demo';
const settings = {
  root, base: '/', logLevel: 'error',
  build: { outDir, emptyOutDir: true },
};
const childArgs = ['--replica'];

if (process.argv.includes('--replica')) {
  const app = await preview({ ...settings, preview: { host, port: 0, strictPort: true } });
  process.on('disconnect', () => app.httpServer.close(() => process.exit(0)));
  process.send({ port: app.httpServer.address().port });
} else {
  await startDemo();
}

async function startDemo() {
  process.env.VITE_PUBLIC_DEMO = 'true';
  await build(settings);
  const page = await readFile(new URL('./panel.html', import.meta.url));
  const replicas = new Map();
  const events = [];
  let nextReplica = 0;
  let active = 0;
  let completed = 0;
  let peak = 0;
  let lastBusy = Date.now();
  let closing = false;
  let spawnError = '';
  let burst = null;

  const log = (message) => {
    events.unshift({ time: new Date().toISOString(), message });
    events.splice(12);
  };

  function addReplica() {
    const id = ++nextReplica;
    const child = fork(fileURLToPath(import.meta.url), childArgs, { stdio: ['ignore','ignore','inherit','ipc'] });
    const replica = { id, child, port: null, active: 0, completed: 0 };
    replicas.set(id, replica);
    const startup = setTimeout(() => child.kill(), 10_000);
    child.on('message', ({ port }) => {
      clearTimeout(startup);
      replica.port = port;
      spawnError = '';
      log('Replica ' + id + ' lista');
    });
    child.on('error', (error) => { spawnError = error.message; });
    child.on('exit', () => {
      clearTimeout(startup);
      replicas.delete(id);
      if (!closing) log('Replica ' + id + ' retirada');
    });
  }

  addReplica();
  const controller = setInterval(() => {
    const desired = Math.min(5, Math.max(1, Math.ceil(active / 4)));
    if (desired > replicas.size) {
      for (let i = replicas.size; i < desired; i++) addReplica();
    } else if (Date.now() - lastBusy > 4000 && replicas.size > 1) {
      const idle = [...replicas.values()].reverse().find((replica) => replica.port && !replica.active && !replica.child.killed);
      idle?.child.kill();
    }
  }, 400);

  const server = createServer(async (incoming, outgoing) => {
    const pathname = new URL(incoming.url, 'http://127.0.0.1').pathname;
    if (pathname === '/_demo/burst' && incoming.method === 'POST' && incoming.headers['x-atipax-demo'] === 'start') {
      if (burst?.running) { outgoing.writeHead(409).end(); return; }
      burst = { running: true, ok: 0, failed: 0 };
      void runBurst(server.address().port, burst);
      outgoing.writeHead(202).end();
      return;
    }
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      outgoing.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    if (pathname === '/_demo/') {
      outgoing.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
      return;
    }
    if (pathname === '/_demo/status') {
      const state = {
        active, completed, peak, events, spawnError, burst, starting: [...replicas.values()].filter(({ port }) => !port).length,
        replicas: [...replicas.values()].filter(({ port, child }) => port && !child.killed)
          .map(({ id, active, completed }) => ({ id, active, completed })),
      };
      outgoing.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(state));
      return;
    }

    const simulated = pathname === '/_demo/visit';
    const candidates = [...replicas.values()].filter(({ port, child }) => port && !child.killed);
    candidates.sort((a,b) => a.active - b.active || a.completed - b.completed);
    const backend = candidates[0];
    if (!backend) {
      outgoing.writeHead(503, { 'retry-after': '1' }).end('Iniciando Atipax. Reintenta en un segundo.');
      return;
    }
    active++;
    backend.active++;
    peak = Math.max(peak, active);
    lastBusy = Date.now();
    outgoing.once('close', () => {
      active--;
      backend.active--;
      lastBusy = Date.now();
      if (outgoing.writableFinished && outgoing.statusCode < 400) {
        completed++;
        backend.completed++;
      }
    });
    // Controlled latency makes concurrent requests observable on a single PC.
    if (simulated) await delay(180);
    if (outgoing.destroyed) return;

    const upstream = request({
      host, port: backend.port, path: simulated ? '/' : incoming.url, method: incoming.method,
      headers: { ...incoming.headers, host: host + ':' + backend.port },
    }, (response) => {
      outgoing.writeHead(response.statusCode, { ...response.headers, 'x-atipax-replica': String(backend.id) });
      response.on('error', () => outgoing.destroy());
      response.pipe(outgoing);
    });
    upstream.on('error', () => {
      if (outgoing.headersSent) outgoing.destroy();
      else outgoing.writeHead(502).end('Replica no disponible.');
    });
    outgoing.on('close', () => upstream.destroy());
    upstream.end();
  });


  async function runBurst(localPort, result) {
    const until = Date.now() + 8000;
    const target = 'http://' + host + ':' + localPort + '/_demo/visit';
    await Promise.all(Array.from({ length: 20 }, async () => {
      while (!closing && Date.now() < until) {
        try {
          const response = await fetch(target, { signal: AbortSignal.timeout(2000) });
          await response.arrayBuffer();
          if (response.ok) result.ok++;
          else result.failed++;
        } catch { result.failed++; }
      }
    }));
    result.running = false;
  }

  function shutdown() {
    if (closing) return;
    closing = true;
    clearInterval(controller);
    for (const { child } of replicas.values()) child.kill();
    server.close();
  }
  server.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
    shutdown();
  });
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  server.listen(port, host, () => console.log('Demo Atipax: http://' + host + ':' + server.address().port + '/_demo/'));
}
