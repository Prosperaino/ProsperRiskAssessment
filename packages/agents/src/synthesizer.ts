import type { Finding, FinalReport, Citation, Severity } from '@pra/shared';
import { MODELS, CONFIDENCE_THRESHOLD } from '@pra/shared';
import { randomUUID } from 'node:crypto';
import { runAgent, newAgentId, type EventEmitter } from './runner.js';
import { SYNTHESIZER_PROMPT } from './prompts/orchestrator.js';
import type { PraToolContext } from '@pra/tools';

const SEVERITY_RANK: Record<Severity, number> = { low: 0, medium: 1, high: 2 };

/** Best severity among matches (high > medium > low). */
function maxSeverity(findings: Finding[]): Severity {
  let best: Severity = 'low';
  for (const f of findings) if (SEVERITY_RANK[f.severity] > SEVERITY_RANK[best]) best = f.severity;
  return best;
}

/** Loose word-set overlap to match consolidated headers back to raw findings. */
function titleOverlap(a: string, b: string): number {
  const norm = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-zæøå0-9 ]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3),
    );
  const sa = norm(a);
  const sb = norm(b);
  if (!sa.size || !sb.size) return 0;
  let hit = 0;
  for (const w of sa) if (sb.has(w)) hit++;
  return hit / Math.max(sa.size, sb.size);
}

interface ConsolidatedBlock {
  title: string;
  body: string;
  isVerificationGap: boolean;
}

/**
 * Extract the "### N. <Title>" subsections under "## Mangler" and
 * "## Verifikasjonspunkter" from the synthesizer's markdown.
 *
 * Line-based parser: regex with arbitrary end-of-string anchors is fragile
 * across multi-section markdown, so we walk lines and accumulate.
 */
function extractConsolidatedBlocks(md: string): ConsolidatedBlock[] {
  const blocks: ConsolidatedBlock[] = [];
  let section: 'Mangler' | 'Verifikasjonspunkter' | null = null;
  let title: string | null = null;
  let body: string[] = [];

  const flush = () => {
    if (title && section) {
      blocks.push({
        title,
        body: body.join('\n').trim(),
        isVerificationGap: section === 'Verifikasjonspunkter',
      });
    }
    title = null;
    body = [];
  };

  for (const line of md.split('\n')) {
    const h2 = line.match(/^##\s+(Mangler|Verifikasjonspunkter)\s*$/);
    if (h2) {
      flush();
      section = h2[1] as 'Mangler' | 'Verifikasjonspunkter';
      continue;
    }
    if (/^##\s+/.test(line)) {
      flush();
      section = null;
      continue;
    }
    if (!section) continue;
    const h3 = line.match(/^###\s+(?:\d+\.\s*)?(.+?)\s*$/);
    if (h3) {
      flush();
      title = h3[1].trim();
      continue;
    }
    if (title) body.push(line);
  }
  flush();
  return blocks;
}

/** Pull page numbers + quoted text out of a markdown block's Kilde lines. */
function extractCitations(body: string): Citation[] {
  const cites: Citation[] = [];
  // Match patterns like: side 12, side 12-13, side 12/13, side 12 (bilde), etc.
  const lineRegex = /side\s+(\d+)[^"«]*[—\-:]\s*[«"]([^»"]{4,300})[»"]/gi;
  let m: RegExpExecArray | null;
  while ((m = lineRegex.exec(body)) !== null) {
    cites.push({
      page: parseInt(m[1], 10),
      quote: m[2].trim(),
      source: 'document_text',
    });
  }
  return cites;
}

/**
 * Parse the synthesizer's markdown into consolidated Finding objects and
 * attribute each one to its source raw findings (for severity, criticNotes,
 * specialist provenance).
 */
function consolidateFindings(md: string, raw: Finding[], agentId: string): Finding[] {
  const blocks = extractConsolidatedBlocks(md);
  if (blocks.length === 0) return raw; // fallback: nothing parsed, keep raw

  return blocks.map((block): Finding => {
    // Match each raw finding to this block by title word overlap.
    const matches = raw
      .map((f) => ({ f, score: titleOverlap(f.title, block.title) }))
      .filter((x) => x.score >= 0.25)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.f);

    // Citations: prefer those parsed from the block body; if none, fall back
    // to citations from the matched raw findings.
    const parsedCites = extractCitations(block.body);
    const citations =
      parsedCites.length > 0
        ? parsedCites
        : matches.flatMap((m) => m.citations).slice(0, 6);

    const severity = block.isVerificationGap ? 'low' : matches.length ? maxSeverity(matches) : 'medium';
    const category = matches[0]?.category ?? 'unknown';
    const confidence =
      matches.length > 0
        ? matches.reduce((s, m) => s + m.confidence, 0) / matches.length
        : 0.8;
    const criticNotes = Array.from(
      new Set(matches.flatMap((m) => m.criticNotes ?? []).filter(Boolean)),
    );
    const specialist = matches[0]?.specialist ?? 'text';

    return {
      id: randomUUID(),
      agentId,
      specialist,
      title: block.title,
      description: block.body
        .replace(/^\s*-\s*\*\*Beskrivelse\*\*:\s*/im, '')
        .split(/\n\s*-\s*\*\*/)[0]
        .trim()
        .slice(0, 2000),
      severity,
      category,
      citations,
      confidence,
      status: 'verified',
      criticNotes,
    };
  });
}

export async function runSynthesizer(args: {
  runId: string;
  findings: Finding[];
  toolCtx: PraToolContext;
  emit: EventEmitter;
}): Promise<FinalReport> {
  const agentId = newAgentId('synthesizer');

  // Only accept findings that critics have actively VERIFIED.
  // 'downgraded' (severity changed) is still accepted; 'rejected' and 'pending'
  // are not. Address findings come through as 'verified' from the pipeline.
  const accepted = args.findings.filter(
    (f) =>
      (f.status === 'verified' || f.status === 'downgraded') &&
      f.confidence >= CONFIDENCE_THRESHOLD,
  );

  // Address comes from the address-specialist; pick the first one that looks like
  // a street address (contains a digit). Anything else from the address agent
  // gets folded back into the issues list.
  const addressFinding =
    accepted.find(
      (f) => f.specialist === 'address' && f.title.toLowerCase().includes('adresse') && /\d/.test(f.description),
    ) ??
    accepted.find((f) => f.specialist === 'address' && /\d/.test(f.description));
  const address = addressFinding?.description ?? null;
  const issues = accepted.filter((f) => f.id !== addressFinding?.id);

  const userMsg =
    `Adresse: ${address ?? '(ikke funnet)'}\n\n` +
    `Verifiserte funn (${issues.length} stk):\n` +
    JSON.stringify(
      issues.map((f) => ({
        title: f.title,
        description: f.description,
        severity: f.severity,
        category: f.category,
        confidence: f.confidence,
        citations: f.citations,
        criticNotes: f.criticNotes,
      })),
      null,
      2,
    );

  const result = await runAgent({
    runId: args.runId,
    agentId,
    spawn: { agentId, kind: 'synthesizer', label: 'Sluttrapport' },
    systemPrompt: SYNTHESIZER_PROMPT,
    userMessage: userMsg,
    toolCtx: args.toolCtx,
    model: MODELS.SYNTHESIZER,
    maxTurns: 4,
    emit: args.emit,
    captureFindings: false,
  });

  // Heuristic split: try to find "## Innledning" and "## Oppsummering" in markdown.
  const md = result.text;
  const introMatch = md.match(/##\s*Innledning\s*\n([\s\S]*?)(?=\n##\s|$)/);
  const summaryMatch = md.match(/##\s*Oppsummering[^\n]*\n([\s\S]*?)(?=\n##\s|$)/);

  // Replace the flat raw findings with the consolidated ones extracted from
  // the markdown so the UI's FindingsList matches the rendered report.
  const consolidated = consolidateFindings(md, issues, agentId);

  const report: FinalReport = {
    address,
    intro: introMatch?.[1].trim() ?? md.slice(0, 400),
    findings: consolidated,
    summary: summaryMatch?.[1].trim() ?? '',
    generatedAt: Date.now(),
  };

  args.emit({ type: 'report_ready', runId: args.runId, report });
  return report;
}
