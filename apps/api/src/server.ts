import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runPipeline, runDirFor, RUNS_BASE_DIR } from '@pra/agents';
import type { RunEvent } from '@pra/shared';
import { runStore } from './run-store.js';

// Load .env from project root explicitly. Bun normally auto-loads, but if the
// parent shell has ANTHROPIC_API_KEY="" (empty) exported — which happens in
// some agent harnesses — Bun keeps the empty value and never reads .env. We
// override empties here.
loadDotenv(join(import.meta.dir, '..', '..', '..', '.env'));

function loadDotenv(path: string) {
  let text: string;
  try {
    text = readFileSync(path, 'utf-8');
  } catch {
    return;
  }
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m) continue;
    const [, key, raw] = m;
    const value = raw.replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = value;
  }
}

await runStore.loadAll(RUNS_BASE_DIR);

const app = new Hono();

app.use('*', cors({ origin: '*' }));

const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3002';

app.get('/', (c) => {
  return c.html(
    `<!doctype html><html lang="no"><head><meta charset="utf-8"><title>PRA-MA API</title>
<style>body{font:15px/1.6 -apple-system,system-ui,sans-serif;background:#fafaf9;color:#0a0a0a;max-width:560px;margin:80px auto;padding:0 24px}h1{font-size:22px;letter-spacing:-.01em;margin:0 0 8px}p{color:#6b6b6b}code{background:#f3f1ee;padding:2px 6px;border-radius:6px;font:13px ui-monospace,monospace}a{color:#4f46e5;text-decoration:none}a:hover{text-decoration:underline}.row{margin-top:24px}</style></head>
<body>
<h1>PRA-MA API</h1>
<p>Dette er API-et på port 8787 — UI-en ligger på <a href="${WEB_URL}">${WEB_URL}</a>.</p>
<div class="row">
  <p>Endpoints:</p>
  <ul>
    <li><code>GET /health</code></li>
    <li><code>GET /runs</code></li>
    <li><code>GET /runs/:id</code></li>
    <li><code>GET /runs/:id/events</code> (SSE)</li>
    <li><code>POST /runs</code> (multipart, field <code>pdf</code>)</li>
  </ul>
</div>
</body></html>`,
  );
});

app.get('/health', (c) => c.json({ ok: true, ts: Date.now() }));

app.get('/runs', (c) => c.json(runStore.list()));

app.get('/runs/:id', (c) => {
  const r = runStore.get(c.req.param('id'));
  return r ? c.json(r) : c.notFound();
});

app.delete('/runs/:id', async (c) => {
  const id = c.req.param('id');
  if (!runStore.get(id)) return c.notFound();
  await runStore.delete(id);
  return c.json({ ok: true });
});

app.post('/runs', async (c) => {
  const form = await c.req.formData();
  const file = form.get('pdf');
  if (!(file instanceof File)) {
    return c.json({ error: 'Missing pdf file' }, 400);
  }
  const runId = randomUUID();
  const runDir = runDirFor(runId);
  await mkdir(runDir, { recursive: true });
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const pdfPath = join(runDir, safeName);
  await writeFile(pdfPath, new Uint8Array(await file.arrayBuffer()));
  runStore.create(runId, runDir, pdfPath, safeName);

  // Kick off pipeline asynchronously.
  (async () => {
    try {
      await runPipeline({
        runId,
        pdfPath,
        runDir,
        emit: (e) => runStore.push(runId, e as RunEvent),
      });
    } catch (err) {
      runStore.push(runId, {
        type: 'run_failed',
        runId,
        error: (err as Error).message ?? String(err),
        ts: Date.now(),
      });
      console.error('Pipeline failed', err);
    }
  })();

  return c.json({ runId, pdfName: safeName });
});

app.get('/runs/:id/events', (c) => {
  const runId = c.req.param('id');
  const rec = runStore.get(runId);
  if (!rec) return c.notFound();

  return streamSSE(c, async (stream) => {
    // Replay history.
    for (const ev of rec.events) {
      await stream.writeSSE({ data: JSON.stringify(ev), event: ev.type });
    }
    if (rec.status !== 'running') return;

    let active = true;
    const queue: RunEvent[] = [];
    let resolve: (() => void) | null = null;

    const unsub = runStore.subscribe(runId, (ev) => {
      queue.push(ev);
      if (resolve) {
        resolve();
        resolve = null;
      }
    });

    stream.onAbort(() => {
      active = false;
      unsub();
      if (resolve) resolve();
    });

    while (active) {
      while (queue.length > 0) {
        const ev = queue.shift()!;
        await stream.writeSSE({ data: JSON.stringify(ev), event: ev.type });
        if (ev.type === 'report_ready' || ev.type === 'run_failed') {
          unsub();
          return;
        }
      }
      await new Promise<void>((r) => {
        resolve = r;
      });
    }
  });
});

const port = Number(process.env.PORT ?? 8787);
console.log(`PRA-MA API listening on http://localhost:${port}`);

// idleTimeout in seconds. The default (10s) drops file uploads of large PDFs
// and kills SSE connections almost immediately. 0 = no idle timeout.
export default {
  port,
  idleTimeout: 0,
  fetch: app.fetch,
};
