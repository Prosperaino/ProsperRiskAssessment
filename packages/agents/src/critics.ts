import type { Finding, Severity } from '@pra/shared';
import { MODELS } from '@pra/shared';
import { runAgent, newAgentId, type EventEmitter } from './runner.js';
import {
  CROSS_REFERENCE_CRITIC_PROMPT,
  ADVERSARIAL_CRITIC_PROMPT,
  SEVERITY_RERATER_PROMPT,
} from './prompts/critics.js';
import type { PraToolContext } from '@pra/tools';

interface VerdictBase {
  notes: string;
  confidence?: number;
}
interface CrossRefVerdict extends VerdictBase { verified: boolean; confidence: number; }
interface AdversarialVerdict extends VerdictBase { upheld: boolean; confidence: number; }
interface SeverityVerdict { severity: Severity; notes: string; }

function parseVerdict<T>(text: string): T | null {
  const m = text.match(/<verdict>([\s\S]*?)<\/verdict>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1].trim()) as T;
  } catch {
    return null;
  }
}

function findingToBrief(f: Finding): string {
  return JSON.stringify(
    {
      title: f.title,
      description: f.description,
      severity: f.severity,
      category: f.category,
      citations: f.citations,
    },
    null,
    2,
  );
}

export interface CritiqueArgs {
  runId: string;
  finding: Finding;
  toolCtx: PraToolContext;
  emit: EventEmitter;
}

async function runCritic<T>(opts: {
  args: CritiqueArgs;
  kind: 'cross_ref_critic' | 'adversarial_critic' | 'severity_rerater';
  label: string;
  systemPrompt: string;
}): Promise<{ raw: string; verdict: T | null; agentId: string }> {
  const agentId = newAgentId(opts.kind);
  // Adversarial gets a bigger budget — it actively tries to refute the finding,
  // often pulling in lovdata + multiple page renders, and 20 turns wasn't enough.
  const maxTurns = opts.kind === 'adversarial_critic' ? 40 : 20;
  const userMsg = `Funn å vurdere:\n\n${findingToBrief(opts.args.finding)}\n\nSe på sitatet i citations og verifiser mot dokumentet.\n\nVIKTIG: Du har maks ${maxTurns} turer. Hent kun det du trenger fra dokumentet, så avslutt med <verdict>...</verdict>.`;
  try {
    const result = await runAgent({
      runId: opts.args.runId,
      agentId,
      spawn: {
        agentId,
        kind: opts.kind,
        label: `${opts.label}: ${opts.args.finding.title.slice(0, 40)}`,
        findingId: opts.args.finding.id,
      },
      systemPrompt: opts.systemPrompt,
      userMessage: userMsg,
      toolCtx: opts.args.toolCtx,
      model: MODELS.CRITIC,
      maxTurns,
      emit: opts.args.emit,
      captureFindings: false,
    });
    return { raw: result.text, verdict: parseVerdict<T>(result.text), agentId };
  } catch (err) {
    // Maxturns or transient error — return null verdict; caller treats as inconclusive.
    return { raw: '', verdict: null, agentId };
  }
}

export async function critiqueFinding(args: CritiqueArgs): Promise<Finding> {
  // Run all three critics sequentially (so the UI shows them appearing in order).
  // We could parallelize, but the agent-tree visual is clearer this way and
  // each critic only takes a few turns.
  const [crossRef, adv, sev] = await Promise.all([
    runCritic<CrossRefVerdict>({
      args,
      kind: 'cross_ref_critic',
      label: 'Cross-ref',
      systemPrompt: CROSS_REFERENCE_CRITIC_PROMPT,
    }),
    runCritic<AdversarialVerdict>({
      args,
      kind: 'adversarial_critic',
      label: 'Adversarial',
      systemPrompt: ADVERSARIAL_CRITIC_PROMPT,
    }),
    runCritic<SeverityVerdict>({
      args,
      kind: 'severity_rerater',
      label: 'Severity',
      systemPrompt: SEVERITY_RERATER_PROMPT,
    }),
  ]);

  const verifiedConf = crossRef.verdict?.confidence ?? 0.5;
  const verifiedOk = crossRef.verdict?.verified ?? true;
  const upheldConf = adv.verdict?.confidence ?? 0.5;
  const upheld = adv.verdict?.upheld ?? true;

  let confidence = (verifiedConf + upheldConf) / 2;
  if (!verifiedOk) confidence = Math.min(confidence, 0.2);
  if (!upheld) confidence = Math.min(confidence, 0.3);

  const notes: string[] = [];
  if (crossRef.verdict?.notes) notes.push(`Cross-ref: ${crossRef.verdict.notes}`);
  if (adv.verdict?.notes) notes.push(`Adversarial: ${adv.verdict.notes}`);
  if (sev.verdict?.notes) notes.push(`Severity: ${sev.verdict.notes}`);

  const newSeverity = sev.verdict?.severity ?? args.finding.severity;

  const status: Finding['status'] =
    !verifiedOk || !upheld
      ? 'rejected'
      : newSeverity !== args.finding.severity
        ? 'downgraded'
        : 'verified';

  const updated: Finding = {
    ...args.finding,
    confidence: Math.max(0, Math.min(1, confidence)),
    severity: newSeverity,
    status,
    criticNotes: notes,
  };

  args.emit({
    type: 'critic_update',
    runId: args.runId,
    findingId: args.finding.id,
    patch: {
      confidence: updated.confidence,
      severity: updated.severity,
      status: updated.status,
      criticNotes: updated.criticNotes,
    },
  });

  return updated;
}
