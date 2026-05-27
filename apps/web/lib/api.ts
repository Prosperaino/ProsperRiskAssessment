import type { RunEvent, RunRecord, FeedbackVerdict } from '@pra/shared';

// Hit the API server directly. Going through the Next.js dev proxy caps
// uploads at 10 MB (15.5 default), so a 30 MB salgsoppgave dies with 500.
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8787';

export async function uploadPdf(file: File): Promise<{ runId: string; pdfName: string }> {
  const fd = new FormData();
  fd.append('pdf', file);
  const r = await fetch(`${API}/runs`, { method: 'POST', body: fd });
  if (!r.ok) throw new Error(`Upload failed: ${r.status}`);
  return r.json();
}

export async function getRun(runId: string): Promise<RunRecord> {
  const r = await fetch(`${API}/runs/${runId}`);
  if (!r.ok) throw new Error('Not found');
  return r.json();
}

export async function listRuns(): Promise<RunRecord[]> {
  const r = await fetch(`${API}/runs`);
  return r.json();
}

export async function deleteRun(runId: string): Promise<void> {
  const r = await fetch(`${API}/runs/${runId}`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`Delete failed: ${r.status}`);
}

export async function setFeedback(
  runId: string,
  findingId: string,
  verdict: FeedbackVerdict | null | undefined,
  comment?: string,
  linkComments?: Record<number, string>,
): Promise<void> {
  const hasContent =
    verdict != null ||
    !!comment ||
    (linkComments && Object.values(linkComments).some((c) => c.trim()));
  const body = hasContent ? { verdict, comment, linkComments } : null;
  const r = await fetch(`${API}/runs/${runId}/feedback/${findingId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Feedback failed: ${r.status}`);
}

export function pageImageUrl(runId: string, page: number): string {
  return `${API}/runs/${runId}/page-image/${page}`;
}

export function streamEvents(
  runId: string,
  onEvent: (e: RunEvent) => void,
  onClose?: () => void,
): () => void {
  const es = new EventSource(`${API}/runs/${runId}/events`);
  const types = [
    'run_started',
    'agent_spawned',
    'agent_text',
    'agent_thinking',
    'tool_call',
    'tool_result',
    'agent_finding',
    'agent_done',
    'agent_failed',
    'critic_update',
    'report_ready',
    'run_failed',
  ];
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    es.close();
    onClose?.();
  };
  for (const t of types) {
    es.addEventListener(t, (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        onEvent(parsed);
        // Server returns the SSE stream after replaying terminal events on a
        // finished run. EventSource would auto-reconnect and replay everything
        // again — duplicating findings — so we must close it ourselves.
        if (parsed.type === 'report_ready' || parsed.type === 'run_failed') {
          close();
        }
      } catch {}
    });
  }
  es.onerror = () => close();
  return close;
}
