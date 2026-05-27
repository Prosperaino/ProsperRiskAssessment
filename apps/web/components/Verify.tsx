'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Camera,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  ImageOff,
  MessageSquare,
  PenLine,
  Quote,
  ThumbsUp,
  X,
} from 'lucide-react';
import type {
  Citation,
  Feedback,
  FeedbackVerdict,
  FinalReport,
  Finding,
} from '@pra/shared';
import { pageImageUrl, setFeedback } from '@/lib/api';
import { cn } from '@/lib/cn';

// ─── Component ─────────────────────────────────────────────────────────────

export function Verify({
  runId,
  report,
  feedbacks: initialFeedbacks,
}: {
  runId: string;
  report: FinalReport;
  feedbacks?: Record<string, Feedback>;
}) {
  const sorted = useMemo(() => {
    const sev = { high: 0, medium: 1, low: 2 };
    return [...report.findings].sort((a, b) => sev[a.severity] - sev[b.severity]);
  }, [report.findings]);

  const [feedbacks, setFeedbacks] = useState<Record<string, Feedback>>(
    initialFeedbacks ?? {},
  );
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [lightbox, setLightbox] = useState<{ src: string; page: number } | null>(null);

  const selected = sorted[selectedIdx];
  const handleVerdict = async (finding: Finding, verdict: FeedbackVerdict) => {
    const existing = feedbacks[finding.id];
    const isToggleOff = existing?.verdict === verdict;
    let next: Feedback | null;
    if (isToggleOff) {
      const hasLinks =
        existing?.linkComments &&
        Object.values(existing.linkComments).some((c) => c.trim());
      next = hasLinks ? { linkComments: existing!.linkComments, ts: Date.now() } : null;
    } else {
      next = {
        verdict,
        comment: existing?.comment,
        linkComments: existing?.linkComments,
        ts: Date.now(),
      };
    }
    setFeedbacks((prev) => {
      const copy = { ...prev };
      if (next === null) delete copy[finding.id];
      else copy[finding.id] = next;
      return copy;
    });
    try {
      await setFeedback(runId, finding.id, next?.verdict, next?.comment, next?.linkComments);
    } catch {
      /* optimistic */
    }
  };

  const handleComment = async (finding: Finding, comment: string) => {
    const existing = feedbacks[finding.id];
    if (!existing) return;
    const next: Feedback = { ...existing, comment, ts: Date.now() };
    setFeedbacks((prev) => ({ ...prev, [finding.id]: next }));
    try {
      await setFeedback(runId, finding.id, next.verdict, comment, next.linkComments);
    } catch {}
  };

  const handleLinkComment = async (finding: Finding, linkIdx: number, comment: string) => {
    const existing = feedbacks[finding.id];
    const linkComments = { ...(existing?.linkComments ?? {}), [linkIdx]: comment };
    if (!comment.trim()) delete linkComments[linkIdx];
    let next: Feedback | null;
    if (existing) {
      next = { ...existing, linkComments, ts: Date.now() };
    } else if (Object.keys(linkComments).length > 0) {
      next = { linkComments, ts: Date.now() };
    } else {
      next = null;
    }
    setFeedbacks((prev) => {
      const copy = { ...prev };
      if (next === null) delete copy[finding.id];
      else copy[finding.id] = next;
      return copy;
    });
    try {
      await setFeedback(runId, finding.id, next?.verdict, next?.comment, next?.linkComments);
    } catch {}
  };

  if (sorted.length === 0) {
    return (
      <div className="max-w-3xl mx-auto py-32 text-center text-sm text-[--color-muted]">
        Ingen funn å verifisere.
      </div>
    );
  }

  return (
    <article className="max-w-5xl mx-auto py-10 px-6">
      {/* Header ──────────────────────────────────────────────────────── */}
      <header className="pb-5 border-b border-[--color-line]">
        <div className="text-[10px] uppercase tracking-[0.18em] text-[--color-muted]">
          Verifiser · Resonementkjeden
        </div>
        <h1 className="text-2xl font-semibold tracking-tight mt-1">
          Faktasjekk per funn
        </h1>
        <p className="text-sm text-[--color-muted] mt-2 leading-relaxed max-w-2xl">
          Hvert funn brytes ned til en kjede av påstander med kilde. Klikk{' '}
          <span className="font-medium text-stone-700">Bestridt</span> på et ledd for å bestride
          det isolert — konklusjonen flagges automatisk under tvil. Avgjørelsen nederst lagres.
        </p>
        <div className="mt-4 flex gap-2 items-center text-[11px] tabular-nums">
          <span className="ml-auto text-[--color-muted]">
            {Object.values(feedbacks).filter((f) => f.verdict).length} / {sorted.length} vurdert
          </span>
        </div>
      </header>

      {/* Finding picker ──────────────────────────────────────────────── */}
      <nav className="mt-6 flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
        {sorted.map((f, idx) => {
          const fb = feedbacks[f.id];
          const active = idx === selectedIdx;
          return (
            <button
              key={f.id}
              onClick={() => setSelectedIdx(idx)}
              className={cn(
                'flex-shrink-0 max-w-[260px] text-left rounded-xl border px-3 py-2 transition-all',
                active
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-[--color-line] bg-[--color-card] hover:border-stone-400',
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded font-semibold',
                    active ? severityActiveCls(f.severity) : severityCls(f.severity),
                  )}
                >
                  {f.severity}
                </span>
                {fb?.verdict && (
                  <VerdictDot
                    verdict={fb.verdict}
                    onWhite={active}
                  />
                )}
                <span
                  className={cn(
                    'text-[10px] tabular-nums',
                    active ? 'text-stone-300' : 'text-[--color-muted]',
                  )}
                >
                  #{idx + 1}
                </span>
              </div>
              <div className="text-xs font-medium mt-1.5 leading-snug line-clamp-2">
                {f.title}
              </div>
            </button>
          );
        })}
      </nav>

      {/* Chain ───────────────────────────────────────────────────────── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={selected.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="mt-2"
        >
          <Chain
            runId={runId}
            finding={selected}
            feedback={feedbacks[selected.id]}
            onVerdict={(v) => handleVerdict(selected, v)}
            onComment={(c) => handleComment(selected, c)}
            onLinkComment={(idx, c) => handleLinkComment(selected, idx, c)}
            onOpenLightbox={(src, page) => setLightbox({ src, page })}
          />
        </motion.div>
      </AnimatePresence>

      {/* Lightbox ────────────────────────────────────────────────────── */}
      {lightbox && (
        <Lightbox
          src={lightbox.src}
          page={lightbox.page}
          onClose={() => setLightbox(null)}
        />
      )}
    </article>
  );
}

// ─── Chain ─────────────────────────────────────────────────────────────────

function Chain({
  runId,
  finding,
  feedback,
  onVerdict,
  onComment,
  onLinkComment,
  onOpenLightbox,
}: {
  runId: string;
  finding: Finding;
  feedback?: Feedback;
  onVerdict: (v: FeedbackVerdict) => void;
  onComment: (c: string) => void;
  onLinkComment: (linkIdx: number, comment: string) => void;
  onOpenLightbox: (src: string, page: number) => void;
}) {
  const citations = finding.citations ?? [];
  const disputedSet = new Set(
    Object.entries(feedback?.linkComments ?? {})
      .filter(([, c]) => c.trim())
      .map(([k]) => Number(k)),
  );
  const hasDisputed = disputedSet.size > 0;
  const conclusionTone =
    feedback?.verdict === 'disagree' || hasDisputed
      ? 'disputed'
      : feedback?.verdict === 'agree'
        ? 'verified'
        : feedback?.verdict === 'follow_up'
          ? 'pending'
          : 'neutral';

  return (
    <div className="mt-6">
      {/* Finding head card */}
      <section className="rounded-2xl border border-[--color-line] bg-[--color-card] p-6">
        <div className="text-[10px] uppercase tracking-[0.14em] text-[--color-muted]">
          Funn · {finding.specialist}
        </div>
        <h2 className="text-xl font-semibold tracking-tight mt-1 leading-snug">
          {finding.title}
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {hasDisputed && (
            <Badge tone="rose">
              <AlertCircle className="size-3" />
              {disputedSet.size} ledd kommentert
            </Badge>
          )}
          <Badge>{citations.length} kilder</Badge>
        </div>
      </section>

      {/* Reasoning chain links */}
      <div className="relative mt-4">
        <div className="absolute left-[27px] top-5 bottom-5 w-0.5 bg-[--color-line]" />
        {citations.map((c, idx) => (
          <Link
            key={`${finding.id}-${idx}`}
            runId={runId}
            citation={c}
            index={idx}
            total={citations.length}
            linkComment={feedback?.linkComments?.[idx] ?? ''}
            onLinkComment={(comment) => onLinkComment(idx, comment)}
            onOpenLightbox={onOpenLightbox}
          />
        ))}
        <div className="relative h-7 flex justify-center items-center">
          <span className="bg-[--color-bg] px-3 text-[10px] uppercase tracking-[0.18em] text-[--color-muted] font-semibold z-10">
            ↓ konklusjon
          </span>
        </div>
      </div>

      {/* Conclusion */}
      <Conclusion
        finding={finding}
        feedback={feedback}
        hasDisputed={hasDisputed}
        disputed={disputedSet}
        tone={conclusionTone}
        onVerdict={onVerdict}
        onComment={onComment}
      />
    </div>
  );
}

// ─── Link ──────────────────────────────────────────────────────────────────

function Link({
  runId,
  citation,
  index,
  total,
  linkComment,
  onLinkComment,
  onOpenLightbox,
}: {
  runId: string;
  citation: Citation;
  index: number;
  total: number;
  linkComment: string;
  onLinkComment: (comment: string) => void;
  onOpenLightbox: (src: string, page: number) => void;
}) {
  const [open, setOpen] = useState(index === 0);
  const [commentOpen, setCommentOpen] = useState(false);
  const isPhoto =
    citation.source === 'image' ||
    /^bilde\s+viser|^foto\b|^bilde\b/i.test(citation.quote.trim());

  const role = roleLabel(citation, index, total);
  const imgUrl = pageImageUrl(runId, citation.page);
  const hasComment = linkComment.trim().length > 0;

  return (
    <article
      className={cn(
        'relative my-3 rounded-2xl border bg-[--color-card] transition-colors',
        hasComment
          ? 'border-rose-400/70 bg-rose-50/40'
          : 'border-[--color-line] hover:border-stone-400',
      )}
    >
      <div className="pl-[60px] pr-5 py-4">
        {/* Pill */}
        <span
          className={cn(
            'absolute left-[14px] top-[18px] z-10 w-[30px] h-[30px] grid place-items-center rounded-lg text-[12px] font-semibold tracking-tight ring-4 ring-[--color-bg]',
            hasComment ? 'bg-rose-600 text-white' : 'bg-stone-900 text-white',
          )}
        >
          L{index + 1}
        </span>

        {/* Head — clickable to expand/collapse */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setOpen((o) => !o)}
          className="w-full flex items-start justify-between gap-3 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold leading-tight">{role}</span>
              {isPhoto && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                  <Camera className="size-3" /> Foto
                </span>
              )}
            </div>
            <div className="text-xs text-[--color-muted] mt-0.5">
              Side {citation.page} · {citation.source}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCommentOpen((o) => !o);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-md border transition-colors',
                hasComment
                  ? 'bg-rose-600 text-white border-rose-600'
                  : commentOpen
                    ? 'bg-stone-100 border-stone-400 text-stone-800'
                    : 'border-[--color-line] text-stone-600 hover:border-stone-400 hover:text-stone-800',
              )}
            >
              <MessageSquare className="size-3" />
              {hasComment ? 'Kommentar ✓' : 'Kommentar'}
            </button>
            {open ? (
              <ChevronDown className="size-4 text-[--color-muted]" />
            ) : (
              <ChevronRight className="size-4 text-[--color-muted]" />
            )}
          </div>
        </div>

        {/* Inline comment box */}
        <AnimatePresence initial={false}>
          {commentOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <LinkCommentInput initial={linkComment} onSave={onLinkComment} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Evidence */}
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-4 pt-4 border-t border-dashed border-[--color-line] grid gap-3 md:grid-cols-[1.2fr_1fr]">
                <PageSnippet
                  src={imgUrl}
                  page={citation.page}
                  onOpenLightbox={() => onOpenLightbox(imgUrl, citation.page)}
                />
                <QuoteCard citation={citation} isPhoto={isPhoto} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </article>
  );
}

// ─── PageSnippet ──────────────────────────────────────────────────────────

function PageSnippet({
  src,
  page,
  onOpenLightbox,
}: {
  src: string;
  page: number;
  onOpenLightbox: () => void;
}) {
  const [error, setError] = useState(false);

  return (
    <div className="rounded-xl border border-[--color-line] bg-stone-50/50 p-2.5">
      <div className="flex items-center justify-between px-1 mb-2 text-[10px] uppercase tracking-wider text-[--color-muted] font-semibold">
        <span>Salgsoppgave — side {page}</span>
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[--color-accent] normal-case tracking-normal font-medium hover:underline"
        >
          åpne <ExternalLink className="size-3" />
        </a>
      </div>
      {error ? (
        <div className="aspect-[1/1.41] grid place-items-center bg-stone-100 rounded-md text-stone-400 text-xs gap-2 flex-col flex">
          <ImageOff className="size-5" />
          Side {page} ikke tilgjengelig
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`Side ${page}`}
          loading="lazy"
          onClick={onOpenLightbox}
          onError={() => setError(true)}
          className="w-full max-h-[480px] object-contain object-top rounded-md border border-stone-200 bg-white cursor-zoom-in shadow-sm hover:shadow-md transition-shadow"
        />
      )}
    </div>
  );
}

// ─── QuoteCard ────────────────────────────────────────────────────────────

function QuoteCard({ citation, isPhoto }: { citation: Citation; isPhoto: boolean }) {
  return (
    <div className="rounded-xl border border-[--color-line] bg-stone-50/50 p-4 flex flex-col">
      <div className="text-[10px] uppercase tracking-wider text-[--color-muted] font-semibold mb-2">
        AI-ekstrahert {isPhoto ? 'observasjon' : 'sitat'} fra side {citation.page}
      </div>
      <blockquote className="flex-1 font-serif italic text-[14px] leading-relaxed text-stone-800">
        <Quote className="inline size-3.5 text-stone-400 mr-1 -mt-1" aria-hidden />
        {citation.quote}
      </blockquote>
      <div className="mt-3 pt-3 border-t border-dotted border-stone-300 text-[11px] text-[--color-muted]">
        <span className="font-medium text-stone-700">Kilde:</span> {citation.source}
        {isPhoto && (
          <>
            <br />
            <span className="font-medium text-stone-700">Type:</span> visuell observasjon
          </>
        )}
      </div>
    </div>
  );
}

// ─── LinkCommentInput ─────────────────────────────────────────────────────

function LinkCommentInput({
  initial,
  onSave,
}: {
  initial: string;
  onSave: (c: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(false);

  return (
    <div className="mt-3 pt-3 border-t border-dashed border-[--color-line]">
      <div className="text-[10px] uppercase tracking-[0.14em] text-[--color-muted] font-semibold mb-1.5">
        Hva tok AI-en feil av i dette leddet?
      </div>
      <textarea
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setSaved(false);
        }}
        onBlur={() => {
          if (value !== initial) {
            onSave(value);
            setSaved(true);
            setTimeout(() => setSaved(false), 1500);
          }
        }}
        placeholder="Beskriv feilen — feil sidetall, gal tolkning, manglende kontekst… (lagres når du klikker utenfor)"
        rows={2}
        className="w-full text-[13px] px-3 py-2 rounded-lg bg-white border border-[--color-line] text-stone-800 placeholder-stone-400 focus:outline-none focus:border-stone-400 resize-none"
      />
      {saved && <div className="mt-1 text-[10px] text-stone-500">Lagret</div>}
    </div>
  );
}

// ─── Conclusion ───────────────────────────────────────────────────────────

function Conclusion({
  finding,
  feedback,
  hasDisputed,
  disputed,
  tone,
  onVerdict,
  onComment,
}: {
  finding: Finding;
  feedback?: Feedback;
  hasDisputed: boolean;
  disputed: Set<number>;
  tone: 'neutral' | 'verified' | 'disputed' | 'pending';
  onVerdict: (v: FeedbackVerdict) => void;
  onComment: (c: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const toneClasses =
    tone === 'disputed'
      ? 'bg-rose-700 text-white'
      : tone === 'verified'
        ? 'bg-emerald-800 text-white'
        : tone === 'pending'
          ? 'bg-amber-700 text-white'
          : 'bg-stone-900 text-white';

  const disputedLinks = [...disputed].sort((a, b) => a - b).map((i) => `L${i + 1}`);

  return (
    <section className={cn('rounded-2xl p-6 pl-[60px] relative mt-2', toneClasses)}>
      <span className="absolute left-[14px] top-[22px] w-[30px] h-[30px] grid place-items-center rounded-lg bg-white text-stone-900 font-semibold ring-4 ring-[--color-bg]">
        ∴
      </span>
      <div className="text-[10px] uppercase tracking-[0.16em] text-white/55 font-semibold">
        Konklusjon
      </div>
      <h3 className="text-lg font-semibold mt-1.5 leading-snug">{finding.title}</h3>

      <div
        className={cn(
          'text-[13px] leading-relaxed text-white/80 mt-3 whitespace-pre-line transition-all',
          expanded ? 'max-h-none' : 'max-h-[8.5em] overflow-hidden',
        )}
      >
        {finding.description}
      </div>
      {finding.description.length > 280 && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="mt-1 text-[11px] text-white/60 hover:text-white/90"
        >
          {expanded ? 'skjul ▴' : 'les hele forklaringen ▾'}
        </button>
      )}

      {hasDisputed && (
        <div className="mt-4 rounded-lg bg-white/10 px-3 py-2 text-[12.5px] leading-relaxed">
          <span className="font-semibold">Under tvil.</span> Bestridte ledd:{' '}
          <span className="font-mono">{disputedLinks.join(', ')}</span> — konklusjonen kan
          ikke legges til grunn uten ny vurdering.
        </div>
      )}

      {/* Verdict bar — persists via setFeedback */}
      <div className="mt-5 pt-4 border-t border-white/15">
        <div className="text-[10px] uppercase tracking-[0.14em] text-white/55 font-semibold mb-2">
          Din vurdering
        </div>
        <div className="flex flex-wrap gap-2">
          <VerdictBtn
            active={feedback?.verdict === 'agree'}
            onClick={() => onVerdict('agree')}
            icon={<ThumbsUp className="size-3.5" />}
            label="Enig"
            tone="agree"
          />
          <VerdictBtn
            active={feedback?.verdict === 'disagree'}
            onClick={() => onVerdict('disagree')}
            icon={<PenLine className="size-3.5" />}
            label="Korriger"
            tone="disagree"
          />
          <VerdictBtn
            active={feedback?.verdict === 'follow_up'}
            onClick={() => onVerdict('follow_up')}
            icon={<AlertCircle className="size-3.5" />}
            label="Trenger oppfølging"
            tone="follow_up"
          />
          {feedback?.ts && (
            <span className="ml-auto text-[10px] text-white/55 tabular-nums self-center">
              lagret{' '}
              {new Date(feedback.ts).toLocaleTimeString('no-NO', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>
        {feedback && (
          <CommentInput
            initial={feedback.comment ?? ''}
            onSave={onComment}
            verdict={feedback.verdict}
          />
        )}
      </div>
    </section>
  );
}

// ─── Lightbox ─────────────────────────────────────────────────────────────

function Lightbox({
  src,
  page,
  onClose,
}: {
  src: string;
  page: number;
  onClose: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      onClick={onClose}
      className="fixed inset-0 bg-stone-950/92 z-50 grid place-items-center p-8"
    >
      <div className="absolute top-4 left-5 text-white/60 text-xs tracking-wider uppercase">
        Side {page}
      </div>
      <button
        onClick={onClose}
        className="absolute top-3 right-4 text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-lg px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
      >
        Lukk <X className="size-3.5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`Side ${page}`}
        onClick={(e) => e.stopPropagation()}
        className="max-w-full max-h-full object-contain rounded-md bg-white shadow-2xl"
      />
    </motion.div>
  );
}

// ─── Small bits ───────────────────────────────────────────────────────────

function VerdictBtn({
  active,
  onClick,
  icon,
  label,
  tone,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  tone: 'agree' | 'disagree' | 'follow_up';
}) {
  const activeCls = {
    agree: 'bg-emerald-500 text-white border-emerald-400',
    disagree: 'bg-rose-500 text-white border-rose-400',
    follow_up: 'bg-amber-400 text-stone-900 border-amber-300',
  }[tone];
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors',
        active
          ? activeCls
          : 'bg-white/10 text-white border-white/15 hover:bg-white/20',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function CommentInput({
  initial,
  onSave,
  verdict,
}: {
  initial: string;
  onSave: (c: string) => void;
  verdict?: FeedbackVerdict;
}) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(false);

  const placeholder =
    verdict === 'disagree'
      ? 'Forklar hva som var feil eller misvisende — f.eks. feil sidetall, gal tolkning, manglende kontekst… (lagres når du klikker utenfor)'
      : 'Begrunnelse, kommentar, eller notat (lagres når du klikker utenfor)…';

  return (
    <div className="mt-3">
      {verdict === 'disagree' && (
        <div className="mb-1.5 text-[10px] uppercase tracking-[0.14em] text-white/55 font-semibold">
          Hva var galt?
        </div>
      )}
      <textarea
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setSaved(false);
        }}
        onBlur={() => {
          if (value !== initial) {
            onSave(value);
            setSaved(true);
            setTimeout(() => setSaved(false), 1500);
          }
        }}
        placeholder={placeholder}
        rows={verdict === 'disagree' ? 3 : 2}
        className="w-full text-[13px] px-3 py-2 rounded-lg bg-white/10 border border-white/15 text-white placeholder-white/40 focus:outline-none focus:border-white/30 resize-none"
      />
      {saved && <div className="mt-1 text-[10px] text-white/70">Lagret</div>}
    </div>
  );
}

function Badge({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'rose';
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border',
        tone === 'rose'
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : 'bg-stone-50 text-stone-600 border-[--color-line]',
      )}
    >
      {children}
    </span>
  );
}


function VerdictDot({ verdict, onWhite }: { verdict: FeedbackVerdict; onWhite: boolean }) {
  const cls = {
    agree: 'bg-emerald-500',
    disagree: 'bg-rose-500',
    follow_up: 'bg-amber-400',
  }[verdict];
  return (
    <span
      className={cn(
        'size-2 rounded-full',
        cls,
        onWhite && 'ring-2 ring-stone-900',
      )}
    />
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function severityCls(s: 'low' | 'medium' | 'high') {
  return {
    high: 'bg-rose-50 text-rose-700',
    medium: 'bg-amber-50 text-amber-700',
    low: 'bg-stone-50 text-stone-600',
  }[s];
}

function severityActiveCls(s: 'low' | 'medium' | 'high') {
  return {
    high: 'bg-rose-500/20 text-rose-200',
    medium: 'bg-amber-500/20 text-amber-200',
    low: 'bg-stone-500/30 text-stone-200',
  }[s];
}

function roleLabel(c: Citation, idx: number, total: number) {
  // Photo evidence
  if (
    c.source === 'image' ||
    /^bilde\s+viser|^foto\b|^bilde\b/i.test(c.quote.trim())
  ) {
    return idx === 0
      ? 'Fysisk bevis i salgsoppgaven'
      : 'Visuelt belegg fra dokumentet';
  }
  // Map / plan
  if (c.source === 'map') return 'Plangrunnlag fra kart';
  if (c.source === 'floorplan') return 'Tegninger og romprogram';
  if (c.source === 'timeline') return 'Tidslinje og byggesakshistorikk';
  // Text
  if (idx === 0) return 'Hovedgrunnlag fra dokumentteksten';
  if (idx === total - 1) return 'Eiendoms- og avtalekontekst';
  return 'Bekreftende dokumentkilde';
}
