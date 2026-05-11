import type { SpecialistKind } from '@pra/shared';
import { MODELS } from '@pra/shared';
import { runAgent, newAgentId, type EventEmitter } from './runner.js';
import {
  TEXT_ANALYSIS_PROMPT,
  FLOORPLAN_ANALYSIS_PROMPT,
  IMAGE_ANALYSIS_PROMPT,
  MAP_ANALYSIS_PROMPT,
  TIMELINE_ANALYSIS_PROMPT,
  ADDRESS_PROMPT,
} from './prompts/specialists.js';
import type { PraToolContext } from '@pra/tools';

const SPECIALIST_PROMPTS: Record<SpecialistKind, string> = {
  text: TEXT_ANALYSIS_PROMPT,
  floorplan: FLOORPLAN_ANALYSIS_PROMPT,
  image: IMAGE_ANALYSIS_PROMPT,
  map: MAP_ANALYSIS_PROMPT,
  timeline: TIMELINE_ANALYSIS_PROMPT,
  address: ADDRESS_PROMPT,
};

const SPECIALIST_LABELS: Record<SpecialistKind, string> = {
  text: 'Tekstanalyse',
  floorplan: 'Plantegninger',
  image: 'Bilder',
  map: 'Kart & satellitt',
  timeline: 'Tidslinje',
  address: 'Adresse',
};

export interface SpecialistRunInput {
  kind: SpecialistKind;
  runId: string;
  toolCtx: PraToolContext;
  hint?: string;
  emit: EventEmitter;
}

export async function runSpecialist(input: SpecialistRunInput) {
  const agentId = newAgentId(input.kind);
  const sys = SPECIALIST_PROMPTS[input.kind];
  const userMsg =
    `PDF-fil å analysere: ${input.toolCtx.pdfPath}\n` +
    `Page-images-mappe: ${input.toolCtx.pageImagesDir}\n` +
    (input.hint ? `\nHint fra orkestrator: ${input.hint}\n` : '') +
    `\nStart med pdf_inspect, jobb deg gjennom relevante sider, og rapporter findings via record_finding.`;

  return runAgent({
    runId: input.runId,
    agentId,
    spawn: {
      agentId,
      kind: input.kind,
      label: SPECIALIST_LABELS[input.kind],
      hint: input.hint,
    },
    systemPrompt: sys,
    userMessage: userMsg,
    toolCtx: input.toolCtx,
    model: MODELS.SPECIALIST,
    maxTurns: 80,
    emit: input.emit,
  });
}
