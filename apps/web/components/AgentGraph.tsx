'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, CheckCircle2, AlertTriangle, MinusCircle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { AgentEntry } from '@/lib/run-state';
import type { Finding } from '@pra/shared';
import { Transcript } from './Transcript';

const KIND_LABELS: Record<string, string> = {
  orchestrator: 'Orkestrator',
  text: 'Tekst',
  floorplan: 'Plantegning',
  image: 'Bilder',
  map: 'Kart',
  timeline: 'Tidslinje',
  address: 'Adresse',
  cross_ref_critic: 'Sitatsjekk',
  adversarial_critic: 'Motargument',
  severity_rerater: 'Alvor',
  synthesizer: 'Sluttrapport',
};

const TIER: Record<string, number> = {
  orchestrator: 0,
  text: 1, floorplan: 1, image: 1, map: 1, timeline: 1, address: 1,
  cross_ref_critic: 2, adversarial_critic: 2, severity_rerater: 2,
  synthesizer: 3,
};

const TIER_LABELS = ['Orkestrator', 'Spesialister', '', 'Sluttrapport'];

interface Props {
  agents: Record<string, AgentEntry>;
  agentOrder: string[];
  expandedId: string | null;
  onToggle: (id: string) => void;
  findings: Record<string, Finding>;
  findingOrder: string[];
}

export function AgentGraph({
  agents,
  agentOrder,
  expandedId,
  onToggle,
  findings,
  findingOrder,
}: Props) {
  const tiers: AgentEntry[][] = [[], [], [], []];
  for (const id of agentOrder) {
    const a = agents[id];
    const t = TIER[a.spawn.kind] ?? 1;
    tiers[t].push(a);
  }

  // Index critics by findingId for fast lookup.
  const criticsByFinding: Record<string, AgentEntry[]> = {};
  for (const c of tiers[2]) {
    const fid = c.spawn.findingId;
    if (!fid) continue;
    (criticsByFinding[fid] ??= []).push(c);
  }

  // Index findings by specialist agentId.
  const findingsByAgent: Record<string, Finding[]> = {};
  for (const fid of findingOrder) {
    const f = findings[fid];
    if (!f) continue;
    (findingsByAgent[f.agentId] ??= []).push(f);
  }

  return (
    <div className="flex flex-col gap-10">
      {tiers.map((row, i) => {
        // Skip tier 2 (critics) — they're rendered inside each specialist row.
        if (i === 2) return null;
        if (row.length === 0) return null;
        return (
          <section key={i}>
            {TIER_LABELS[i] && (
              <div className="text-[10px] uppercase tracking-[0.18em] text-[--color-muted] mb-3">
                {TIER_LABELS[i]}
              </div>
            )}
            <div className="flex flex-col gap-2">
              <AnimatePresence initial={false}>
                {row.map((a) => {
                  const myFindings = findingsByAgent[a.spawn.agentId] ?? [];
                  const qcRunning = myFindings.some((f) =>
                    (criticsByFinding[f.id] ?? []).some((c) => c.status === 'running'),
                  );
                  return (
                    <AgentRow
                      key={a.spawn.agentId}
                      agent={a}
                      expanded={expandedId === a.spawn.agentId}
                      onToggle={() => onToggle(a.spawn.agentId)}
                      findings={myFindings}
                      criticsByFinding={criticsByFinding}
                      agents={agents}
                      qcRunning={qcRunning}
                    />
                  );
                })}
              </AnimatePresence>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function AgentRow({
  agent,
  expanded,
  onToggle,
  findings,
  criticsByFinding,
  agents,
  qcRunning,
}: {
  agent: AgentEntry;
  expanded: boolean;
  onToggle: () => void;
  findings: Finding[];
  criticsByFinding: Record<string, AgentEntry[]>;
  agents: Record<string, AgentEntry>;
  qcRunning: boolean;
}) {
  const isSpecialist = ['text', 'floorplan', 'image', 'map', 'timeline', 'address'].includes(
    agent.spawn.kind,
  );
  const hasQc = isSpecialist && findings.length > 0;
  const running = agent.status === 'running';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        'relative rounded-2xl border bg-[--color-card] overflow-hidden transition-colors',
        expanded
          ? 'border-[--color-accent]/60 shadow-sm'
          : running
            ? 'border-[--color-accent]/30'
            : 'border-[--color-line] hover:border-[--color-accent]/40',
      )}
    >
      {running && <ScanningStripe />}
      {qcRunning && !running && <ScanningStripe position="bottom" color="#5c1429" />}
      <button
        onClick={onToggle}
        className="relative w-full flex items-center gap-3 px-4 py-3 text-left"
      >
        <StatusDot status={agent.status} />
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-medium">
              {KIND_LABELS[agent.spawn.kind] ?? agent.spawn.kind}
            </span>
            {qcRunning && (
              <motion.span
                className="text-[10px] uppercase tracking-[0.16em] text-[#5c1429]"
                animate={{ opacity: [0.55, 1, 0.55] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
              >
                kontrollerer
              </motion.span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[--color-muted] tabular-nums">
          {agent.toolCalls.length > 0 && <span>{agent.toolCalls.length} verktøy</span>}
          {agent.findings.length > 0 && (
            <motion.span
              className="text-[#5c1429] font-medium tabular-nums"
              animate={qcRunning ? { opacity: [0.55, 1, 0.55] } : { opacity: 1 }}
              transition={
                qcRunning
                  ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
                  : { duration: 0.2 }
              }
            >
              {agent.findings.length}
            </motion.span>
          )}
          <Duration agent={agent} />
        </div>
        <ChevronDown
          className={cn(
            'size-4 text-[--color-muted] transition-transform',
            expanded && 'rotate-180',
          )}
        />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="expand"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-[--color-line]"
          >
            <Transcript agent={agent} />
            {hasQc && (
              <QcSection
                findings={findings}
                criticsByFinding={criticsByFinding}
                agents={agents}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Duration({ agent }: { agent: AgentEntry }) {
  if (agent.durationMs !== undefined) {
    return <span className="tabular-nums">{(agent.durationMs / 1000).toFixed(1)}s</span>;
  }
  if (agent.status === 'running') {
    return <Spinner />;
  }
  return null;
}

/**
 * Minimal Apple-ish spinner: a thin ring with a single short arc rotating.
 * Uses CSS conic-gradient + a mask so the stroke is uniformly thin.
 */
function Spinner() {
  return (
    <span
      aria-label="Jobber"
      className="inline-block size-3 rounded-full animate-spin"
      style={{
        background:
          'conic-gradient(from 0deg, transparent 0%, transparent 65%, var(--color-accent) 100%)',
        WebkitMask: 'radial-gradient(circle, transparent 50%, #000 52%)',
        mask: 'radial-gradient(circle, transparent 50%, #000 52%)',
        animationDuration: '0.9s',
      }}
    />
  );
}

/**
 * A subtle horizontal gradient stripe that sweeps along an edge of a row,
 * giving an "actively scanning" feel without being noisy. Defaults to the top
 * edge in indigo (specialist's own work). Use `position="bottom"` and a
 * burgundy color to indicate downstream QC activity instead.
 */
function ScanningStripe({
  position = 'top',
  color,
}: {
  position?: 'top' | 'bottom';
  color?: string;
}) {
  const gradient = color
    ? `linear-gradient(to right, transparent, ${color}, transparent)`
    : undefined;
  return (
    <span
      aria-hidden
      className={cn(
        'absolute left-0 right-0 h-px overflow-hidden pointer-events-none',
        position === 'top' ? 'top-0' : 'bottom-0',
      )}
    >
      <motion.span
        className={cn(
          'block h-full w-1/3',
          !color && 'bg-gradient-to-r from-transparent via-[--color-accent] to-transparent',
        )}
        style={gradient ? { background: gradient } : undefined}
        animate={{ x: ['-100%', '400%'] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      />
    </span>
  );
}

function QcSection({
  findings,
  criticsByFinding,
  agents,
}: {
  findings: Finding[];
  criticsByFinding: Record<string, AgentEntry[]>;
  agents: Record<string, AgentEntry>;
}) {
  // Total critic activity across all this specialist's findings.
  const allCritics = findings.flatMap((f) => criticsByFinding[f.id] ?? []);
  const runningCount = allCritics.filter((c) => c.status === 'running').length;
  const doneCount = allCritics.filter((c) => c.status === 'done').length;
  const verifiedCount = findings.filter((f) => f.status === 'verified').length;
  const rejectedCount = findings.filter((f) => f.status === 'rejected').length;
  const isActive = runningCount > 0;

  return (
    <div className="relative border-t border-[--color-line] bg-stone-50/40 px-4 py-3 space-y-2">
      {isActive && <ScanningStripe />}
      <div className="flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-[0.18em] text-[--color-muted]">
          Kvalitetskontroll — {findings.length} funn
        </span>
        <span className="flex-1" />
        {isActive ? (
          <span className="inline-flex items-center gap-1.5 text-[10px] text-[--color-accent]">
            <Loader2 className="size-3 animate-spin" />
            <span className="tabular-nums">
              {runningCount} pågår · {doneCount}/{allCritics.length} ferdig
            </span>
          </span>
        ) : (
          allCritics.length > 0 && (
            <span className="text-[10px] text-[--color-muted] tabular-nums">
              {verifiedCount} verifisert · {rejectedCount} avvist
            </span>
          )
        )}
      </div>
      {findings.map((f) => (
        <FindingQcRow
          key={f.id}
          finding={f}
          critics={criticsByFinding[f.id] ?? []}
          agents={agents}
        />
      ))}
    </div>
  );
}

function FindingQcRow({
  finding,
  critics,
  agents,
}: {
  finding: Finding;
  critics: AgentEntry[];
  agents: Record<string, AgentEntry>;
}) {
  const [open, setOpen] = useState(false);
  const doneCount = critics.filter((c) => c.status === 'done').length;
  const allDone = critics.length > 0 && doneCount === critics.length;
  const anyRunning = critics.some((c) => c.status === 'running');
  const status = finding.status ?? 'pending';

  return (
    <div
      className={cn(
        'relative rounded-xl border bg-[--color-card] overflow-hidden',
        anyRunning ? 'border-[--color-accent]/30' : 'border-[--color-line]',
      )}
    >
      {anyRunning && <ScanningStripe />}
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left"
      >
        <StatusBadge status={status} />
        <span className="text-xs font-medium flex-1 truncate">{finding.title}</span>
        <span className="text-[11px] text-[--color-muted] tabular-nums">
          {critics.length > 0 ? (
            anyRunning ? (
              <span className="text-[--color-accent]">
                {doneCount}/{critics.length} kritikere
              </span>
            ) : (
              <>
                {doneCount}/{critics.length} kritikere
              </>
            )
          ) : (
            <span className="text-[--color-muted]">venter…</span>
          )}
        </span>
        {finding.confidence !== undefined && allDone && (
          <span className="text-[11px] text-[--color-muted] tabular-nums">
            konf {(finding.confidence * 100).toFixed(0)}%
          </span>
        )}
        <ChevronDown
          className={cn(
            'size-3.5 text-[--color-muted] transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-[--color-line]"
          >
            <div className="px-3 py-3 space-y-2">
              <div className="text-[11px] text-stone-700 leading-relaxed">
                {finding.description}
              </div>
              {finding.criticNotes && finding.criticNotes.length > 0 && (
                <ul className="space-y-1.5">
                  {finding.criticNotes.map((n, i) => (
                    <li
                      key={i}
                      className="text-[11px] text-stone-600 pl-3 border-l-2 border-stone-200"
                    >
                      {n}
                    </li>
                  ))}
                </ul>
              )}
              {critics.length > 0 && (
                <div className="pt-2 border-t border-[--color-line] space-y-1">
                  {critics.map((c) => (
                    <CriticMiniRow key={c.spawn.agentId} agent={c} />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CriticMiniRow({ agent }: { agent: AgentEntry }) {
  const [open, setOpen] = useState(false);
  const running = agent.status === 'running';
  return (
    <div className={cn('rounded-md', running && 'bg-[--color-accent-soft]/30')}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-2 py-1 hover:bg-stone-50 rounded text-left"
      >
        <StatusDot status={agent.status} />
        <span className="text-[11px] font-medium">
          {KIND_LABELS[agent.spawn.kind] ?? agent.spawn.kind}
        </span>
        <span className="text-[10px] text-[--color-muted] flex-1" />
        {agent.toolCalls.length > 0 && (
          <span className="text-[10px] text-[--color-muted] tabular-nums">
            {agent.toolCalls.length} verktøy
          </span>
        )}
        <span className="text-[10px] tabular-nums">
          <Duration agent={agent} />
        </span>
        <ChevronDown
          className={cn(
            'size-3 text-[--color-muted] transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <Transcript agent={agent} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StatusBadge({ status }: { status: NonNullable<Finding['status']> }) {
  const map = {
    pending: { Icon: MinusCircle, cls: 'text-stone-500' },
    verified: { Icon: CheckCircle2, cls: 'text-emerald-600' },
    rejected: { Icon: AlertTriangle, cls: 'text-rose-600' },
    downgraded: { Icon: AlertTriangle, cls: 'text-amber-600' },
  } as const;
  const { Icon, cls } = map[status];
  return <Icon className={cn('size-3.5 shrink-0', cls)} />;
}

function StatusDot({ status }: { status: 'running' | 'done' | 'failed' }) {
  const color =
    status === 'done'
      ? 'bg-emerald-500'
      : status === 'failed'
        ? 'bg-rose-500'
        : 'bg-[--color-accent]';
  return (
    <span className="relative inline-flex shrink-0">
      <motion.span
        className={cn('inline-block size-2 rounded-full', color)}
        animate={
          status === 'running'
            ? { scale: [1, 1.15, 1], opacity: [0.85, 1, 0.85] }
            : { scale: 1, opacity: 1 }
        }
        transition={
          status === 'running'
            ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 0.2 }
        }
      />
      {status === 'running' && (
        <motion.span
          className="absolute inset-0 rounded-full bg-[--color-accent]"
          animate={{ scale: [1, 2.6], opacity: [0.55, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
        />
      )}
    </span>
  );
}
