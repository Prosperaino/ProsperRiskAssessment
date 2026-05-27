export type Severity = 'low' | 'medium' | 'high';

export type FindingCategory =
  | 'illegal_rental'
  | 'unauthorized_changes'
  | 'unauthorized_terrace'
  | 'illegal_split'
  | 'boundary_violation'
  | 'heritage_conflict'
  | 'utilization_breach'
  | 'unknown';

export type SpecialistKind =
  | 'text'
  | 'floorplan'
  | 'image'
  | 'map'
  | 'timeline'
  | 'address';

export interface Citation {
  page: number;
  quote: string;
  source: 'document_text' | 'image' | 'floorplan' | 'map' | 'timeline';
}

export interface Finding {
  id: string;
  agentId: string;
  specialist: SpecialistKind;
  title: string;
  description: string;
  severity: Severity;
  category: FindingCategory;
  citations: Citation[];
  confidence: number; // 0..1, set by critics
  status?: 'pending' | 'verified' | 'rejected' | 'downgraded';
  criticNotes?: string[];
}

export interface AgentSpawn {
  agentId: string;
  kind: SpecialistKind | 'orchestrator' | 'cross_ref_critic' | 'adversarial_critic' | 'severity_rerater' | 'synthesizer';
  label: string;
  hint?: string;
  /** For critics: the finding id being critiqued. Used by the UI to group QC under the originating specialist. */
  findingId?: string;
}

export type DistributedOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;
export type RunEventInput = DistributedOmit<RunEvent, 'ts'>;

export type RunEvent =
  | { type: 'run_started'; runId: string; pdfPath: string; ts: number }
  | { type: 'agent_spawned'; runId: string; agent: AgentSpawn; ts: number }
  | { type: 'agent_text'; runId: string; agentId: string; text: string; ts: number }
  | { type: 'agent_thinking'; runId: string; agentId: string; text: string; ts: number }
  | { type: 'tool_call'; runId: string; agentId: string; toolId: string; name: string; input: unknown; ts: number }
  | { type: 'tool_result'; runId: string; agentId: string; toolId: string; output: string; isError?: boolean; ts: number }
  | { type: 'agent_finding'; runId: string; agentId: string; finding: Finding; ts: number }
  | { type: 'agent_done'; runId: string; agentId: string; durationMs: number; usage?: { input_tokens: number; output_tokens: number }; ts: number }
  | { type: 'agent_failed'; runId: string; agentId: string; durationMs: number; error: string; ts: number }
  | { type: 'critic_update'; runId: string; findingId: string; patch: Partial<Finding>; ts: number }
  | { type: 'report_ready'; runId: string; report: FinalReport; ts: number }
  | { type: 'run_failed'; runId: string; error: string; ts: number };

export interface FinalReport {
  address: string | null;
  intro: string;
  findings: Finding[];
  summary: string;
  generatedAt: number;
}

export type FeedbackVerdict = 'agree' | 'disagree' | 'follow_up';

export interface Feedback {
  verdict?: FeedbackVerdict;
  comment?: string;
  /** Per-citation-link comments keyed by link index (0-based). */
  linkComments?: Record<number, string>;
  ts: number;
}

export interface RunRecord {
  runId: string;
  pdfPath: string;
  pdfName: string;
  startedAt: number;
  finishedAt?: number;
  events: RunEvent[];
  report?: FinalReport;
  status: 'running' | 'done' | 'done_with_errors' | 'failed';
  /** Per-finding user feedback (agree/disagree/follow-up + optional comment). */
  feedbacks?: Record<string, Feedback>;
}

export const MODELS = {
  ORCHESTRATOR: 'claude-opus-4-7',
  CRITIC: 'claude-opus-4-7',
  SYNTHESIZER: 'claude-opus-4-7',
  SPECIALIST: 'claude-sonnet-4-6',
} as const;

export const CONFIDENCE_THRESHOLD = 0.7;
