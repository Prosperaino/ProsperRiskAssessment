import type { Finding, FinalReport, RunEventInput } from '@pra/shared';
import { runOrchestrator } from './orchestrator.js';
import { runSpecialist } from './specialists.js';
import { critiqueFinding } from './critics.js';
import { runSynthesizer } from './synthesizer.js';
import { type PraToolContext, pageImagesDirFor, renderPage } from '@pra/tools';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';

export interface PipelineInput {
  runId: string;
  pdfPath: string;
  runDir: string;
  emit: (e: RunEventInput) => void;
}

export interface PipelineResult {
  report: FinalReport;
  rawFindings: Finding[];
  finalFindings: Finding[];
}

export async function runPipeline(input: PipelineInput): Promise<PipelineResult> {
  const pageImagesDir = pageImagesDirFor(input.runDir);
  await mkdir(pageImagesDir, { recursive: true });

  const toolCtx: PraToolContext = {
    pdfPath: input.pdfPath,
    pageImagesDir,
  };

  const emitWithTs: (e: RunEventInput) => void = (e) =>
    input.emit({ ...(e as any), ts: Date.now() });

  emitWithTs({ type: 'run_started', runId: input.runId, pdfPath: input.pdfPath });

  // 1) Orchestrator
  const { plan } = await runOrchestrator({
    runId: input.runId,
    toolCtx,
    emit: emitWithTs,
  });

  // 2) Specialists in parallel — use allSettled so one failure doesn't kill the run.
  const settled = await Promise.allSettled(
    plan.specialists
      .filter((s) => s.spawn)
      .map((s) =>
        runSpecialist({
          kind: s.kind,
          runId: input.runId,
          toolCtx,
          hint: s.hint,
          emit: emitWithTs,
        }),
      ),
  );

  const rawFindings = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value.findings : []));

  // 3) Critics — per finding, all 3 critics in parallel.
  // Address findings are metadata, not legality claims, so we skip critique
  // and pass them through with full confidence.
  const isAddressFinding = (f: Finding) =>
    f.specialist === 'address' && f.title.toLowerCase().includes('adresse');

  // Verification-gap findings flag that lovlighet can't be confirmed from the
  // PDF (e.g. takstman certifies "tegninger stemmer" but tegninger weren't
  // shown). Critics reject these because they don't claim a concrete avvik —
  // but that's exactly the point: megler needs the warning. Bypass critique
  // and pass them through at the synthesizer threshold so they always appear.
  const isVerificationGap = (f: Finding) =>
    f.title.toLowerCase().startsWith('verifikasjonsgap:');

  const finalFindings = await Promise.all(
    rawFindings.map((f) => {
      if (isAddressFinding(f)) {
        return Promise.resolve({ ...f, confidence: 1, status: 'verified' as const });
      }
      if (isVerificationGap(f)) {
        return Promise.resolve({
          ...f,
          confidence: 0.8,
          severity: 'low' as const,
          status: 'verified' as const,
          criticNotes: ['Bypass: verifikasjonsgap — flagget som advarsel uten kritikerverifisering'],
        });
      }
      return critiqueFinding({ runId: input.runId, finding: f, toolCtx, emit: emitWithTs });
    }),
  );

  // 4) Synthesizer
  const report = await runSynthesizer({
    runId: input.runId,
    findings: finalFindings,
    toolCtx,
    emit: emitWithTs,
  });

  // 5) Ensure every cited page has a rendered PNG. Specialists only render
  // pages they visually inspect; text-only citations would otherwise leave
  // gaps in the faktasjekk-UI. renderPage is idempotent and caches on disk.
  const citedPages = new Set<number>();
  for (const f of report.findings) {
    for (const c of f.citations ?? []) {
      if (typeof c.page === 'number') citedPages.add(c.page);
    }
  }
  if (citedPages.size > 0) {
    await Promise.all(
      [...citedPages].map((p) =>
        renderPage(input.pdfPath, p, pageImagesDir).catch((err) => {
          console.warn(`[pipeline] failed to render cited page ${p}:`, (err as Error).message);
        }),
      ),
    );
  }

  return { report, rawFindings, finalFindings };
}

// Resolve the project root via the @pra/agents package location, so paths
// don't depend on whatever cwd happens to be when the script starts.
// pipeline.ts lives at packages/agents/src/, so 3 levels up = project root.
const __dirname_polyfill = new URL('.', import.meta.url).pathname;
const PROJECT_ROOT = join(__dirname_polyfill, '..', '..', '..');

export const RUNS_BASE_DIR = process.env.PRA_RUNS_DIR ?? join(PROJECT_ROOT, 'runs');

export function runDirFor(runId: string): string {
  return join(RUNS_BASE_DIR, runId);
}
