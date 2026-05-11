import type { SpecialistKind } from '@pra/shared';
import { MODELS } from '@pra/shared';
import { runAgent, newAgentId, type EventEmitter } from './runner.js';
import { ORCHESTRATOR_PROMPT } from './prompts/orchestrator.js';
import type { PraToolContext } from '@pra/tools';

export interface OrchestratorPlan {
  specialists: Array<{
    kind: SpecialistKind;
    spawn: boolean;
    hint?: string;
  }>;
}

const ALL_KINDS: SpecialistKind[] = [
  'text',
  'floorplan',
  'image',
  'map',
  'timeline',
  'address',
];

function fallbackPlan(): OrchestratorPlan {
  return {
    specialists: ALL_KINDS.map((k) => ({ kind: k, spawn: true })),
  };
}

export async function runOrchestrator(args: {
  runId: string;
  toolCtx: PraToolContext;
  emit: EventEmitter;
}): Promise<{ plan: OrchestratorPlan; agentId: string }> {
  const agentId = newAgentId('orchestrator');

  const userMsg =
    `PDF: ${args.toolCtx.pdfPath}\n\n` +
    `Inspiser PDF-en og avgjør hvilke spesialister som bør spawnes.`;

  const result = await runAgent({
    runId: args.runId,
    agentId,
    spawn: { agentId, kind: 'orchestrator', label: 'Orkestrator' },
    systemPrompt: ORCHESTRATOR_PROMPT,
    userMessage: userMsg,
    toolCtx: args.toolCtx,
    model: MODELS.ORCHESTRATOR,
    maxTurns: 16,
    emit: args.emit,
    captureFindings: false,
  });

  const m = result.text.match(/<plan>([\s\S]*?)<\/plan>/);
  if (!m) return { plan: fallbackPlan(), agentId };
  try {
    const parsed = JSON.parse(m[1].trim()) as OrchestratorPlan;
    // Ensure all kinds covered (default to spawn=true for any missing).
    const seen = new Set(parsed.specialists.map((s) => s.kind));
    for (const k of ALL_KINDS) {
      if (!seen.has(k)) parsed.specialists.push({ kind: k, spawn: true });
    }
    return { plan: parsed, agentId };
  } catch {
    return { plan: fallbackPlan(), agentId };
  }
}
