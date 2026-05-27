import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunEvent, RunRecord, FinalReport, Feedback } from '@pra/shared';

type Subscriber = (event: RunEvent) => void;

class RunStore {
  private runs = new Map<string, RunRecord>();
  private runDirs = new Map<string, string>();
  private subs = new Map<string, Set<Subscriber>>();
  /** Per-run write queue so we never have two persist writes racing for the same file. */
  private writeChains = new Map<string, Promise<void>>();

  create(runId: string, runDir: string, pdfPath: string, pdfName: string): RunRecord {
    const rec: RunRecord = {
      runId,
      pdfPath,
      pdfName,
      startedAt: Date.now(),
      events: [],
      status: 'running',
    };
    this.runs.set(runId, rec);
    this.runDirs.set(runId, runDir);
    this.subs.set(runId, new Set());
    this.persist(runId);
    return rec;
  }

  get(runId: string) {
    return this.runs.get(runId);
  }

  list(): RunRecord[] {
    return [...this.runs.values()].sort((a, b) => b.startedAt - a.startedAt);
  }

  push(runId: string, event: RunEvent) {
    const rec = this.runs.get(runId);
    if (!rec) return;
    rec.events.push(event);
    if (event.type === 'report_ready') {
      rec.report = event.report;
      const anyFailed = rec.events.some((e) => e.type === 'agent_failed');
      rec.status = anyFailed ? 'done_with_errors' : 'done';
      rec.finishedAt = Date.now();
    } else if (event.type === 'run_failed') {
      rec.status = 'failed';
      rec.finishedAt = Date.now();
    }
    const subs = this.subs.get(runId);
    if (subs) for (const s of subs) s(event);
    this.persist(runId);
  }

  setReport(runId: string, report: FinalReport) {
    const rec = this.runs.get(runId);
    if (rec) {
      rec.report = report;
      this.persist(runId);
    }
  }

  setFeedback(runId: string, findingId: string, feedback: Feedback | null): boolean {
    const rec = this.runs.get(runId);
    if (!rec) return false;
    rec.feedbacks ??= {};
    if (feedback === null) {
      delete rec.feedbacks[findingId];
    } else {
      rec.feedbacks[findingId] = feedback;
    }
    this.persist(runId);
    return true;
  }

  runDir(runId: string): string | undefined {
    return this.runDirs.get(runId);
  }

  subscribe(runId: string, sub: Subscriber): () => void {
    let set = this.subs.get(runId);
    if (!set) {
      set = new Set();
      this.subs.set(runId, set);
    }
    set.add(sub);
    return () => set!.delete(sub);
  }

  async delete(runId: string): Promise<boolean> {
    const dir = this.runDirs.get(runId);
    this.runs.delete(runId);
    this.runDirs.delete(runId);
    this.subs.delete(runId);
    this.writeChains.delete(runId);
    if (dir && existsSync(dir)) {
      await rm(dir, { recursive: true, force: true }).catch((err) => {
        console.warn(`[run-store] failed to remove ${dir}:`, err);
      });
    }
    return true;
  }

  /**
   * Persist the latest snapshot of a run to <runDir>/run.json. Writes are queued
   * per run so a fast event stream can't race with itself. Atomic rename keeps
   * the file consistent if the process dies mid-write.
   */
  private persist(runId: string) {
    const rec = this.runs.get(runId);
    const dir = this.runDirs.get(runId);
    if (!rec || !dir) return;
    const target = join(dir, 'run.json');
    const tmp = `${target}.tmp`;
    const snapshot = JSON.stringify(rec);

    const prev = this.writeChains.get(runId) ?? Promise.resolve();
    const next = prev.then(async () => {
      try {
        await writeFile(tmp, snapshot);
        await rename(tmp, target);
      } catch (err) {
        console.warn(`[run-store] persist failed for ${runId}:`, err);
      }
    });
    this.writeChains.set(runId, next);
  }

  /** Scan the runs base dir at startup and rehydrate every run.json found. */
  async loadAll(baseDir: string) {
    if (!existsSync(baseDir)) {
      await mkdir(baseDir, { recursive: true });
      return;
    }
    let entries: import('node:fs').Dirent[] = [];
    try {
      entries = await readdir(baseDir, { withFileTypes: true });
    } catch (err) {
      console.warn('[run-store] failed to read runs dir', err);
      return;
    }

    let loaded = 0;
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const runDir = join(baseDir, e.name);
      const jsonPath = join(runDir, 'run.json');
      if (!existsSync(jsonPath)) continue;
      try {
        const data = await readFile(jsonPath, 'utf-8');
        const rec = JSON.parse(data) as RunRecord;
        // If a run was still 'running' when the server died, mark it failed so
        // the UI doesn't keep an SSE channel open hoping for events that won't
        // come.
        if (rec.status === 'running') {
          rec.status = 'failed';
          rec.finishedAt = rec.finishedAt ?? Date.now();
          rec.events.push({
            type: 'run_failed',
            runId: rec.runId,
            error: 'Serveren ble restartet før kjøringen var ferdig.',
            ts: Date.now(),
          });
        }
        this.runs.set(rec.runId, rec);
        this.runDirs.set(rec.runId, runDir);
        this.subs.set(rec.runId, new Set());
        loaded++;
      } catch (err) {
        console.warn(`[run-store] skipped ${e.name}:`, err);
      }
    }
    console.log(`[run-store] loaded ${loaded} run(s) from ${baseDir}`);
  }
}

export const runStore = new RunStore();
