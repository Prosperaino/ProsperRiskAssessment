'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { UploadCloud, FileText, Loader2, Trash2 } from 'lucide-react';
import { listRuns, uploadPdf, deleteRun } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { RunRecord } from '@pra/shared';

export default function Home() {
  const router = useRouter();
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<RunRecord[]>([]);

  useEffect(() => {
    listRuns().then(setRecent).catch(() => {});
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        alert('Bare PDF-filer er støttet.');
        return;
      }
      setBusy(true);
      try {
        const { runId } = await uploadPdf(file);
        router.push(`/runs/${runId}`);
      } catch (e) {
        setBusy(false);
        alert((e as Error).message);
      }
    },
    [router],
  );

  return (
    <main className="min-h-screen flex flex-col items-center px-6">
      <header className="w-full max-w-5xl pt-12 pb-8 flex items-center">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.svg" alt="Prosper AI" className="h-12 w-auto" />
          <div>
            <div className="text-2xl font-semibold tracking-tight leading-none">Prosper AI</div>
            <div className="text-[11px] tracking-[0.18em] uppercase text-[--color-muted] mt-1.5">
              Prosper Risk Assessment
            </div>
          </div>
        </div>
      </header>

      <section className="w-full max-w-3xl mt-8">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="text-center"
        >
          <h1 className="text-[44px] leading-[1.05] font-semibold tracking-tight">
            Last opp en eiendomsrapport.
            <br />
            <span className="text-[--color-muted]">Få en analyse på minutter.</span>
          </h1>
        </motion.div>

        <motion.label
          htmlFor="file"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files[0];
            if (f) handleFile(f);
          }}
          className={cn(
            'mt-12 block rounded-3xl border border-dashed transition-all cursor-pointer',
            'p-16 text-center select-none',
            drag
              ? 'border-[--color-accent] bg-[--color-accent-soft]'
              : 'border-[--color-line] bg-[--color-card] hover:border-[--color-accent]/60',
            busy && 'pointer-events-none opacity-60',
          )}
        >
          <input
            id="file"
            type="file"
            accept="application/pdf"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />
          <AnimatePresence mode="wait">
            {busy ? (
              <motion.div
                key="busy"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col items-center gap-3"
              >
                <Loader2 className="size-8 animate-spin text-[--color-accent]" />
                <p className="text-sm text-[--color-muted]">Starter analyse…</p>
              </motion.div>
            ) : (
              <motion.div
                key="idle"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col items-center gap-3"
              >
                <UploadCloud className="size-9 text-[--color-muted]" strokeWidth={1.6} />
                <p className="text-base font-medium">Slipp PDF her, eller klikk for å velge</p>
                <p className="text-xs text-[--color-muted]">Salgsoppgave, tilstandsrapport, plantegninger</p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.label>
      </section>

      {/* Run row component is defined below */}
      {recent.length > 0 && (
        <section className="w-full max-w-3xl mt-16 mb-16">
          <h2 className="text-xs uppercase tracking-[0.18em] text-[--color-muted] mb-4">Tidligere kjøringer</h2>
          <ul className="divide-y divide-[--color-line] rounded-2xl border border-[--color-line] bg-[--color-card] overflow-hidden">
            <AnimatePresence initial={false}>
              {recent.map((r) => (
                <RunRow
                  key={r.runId}
                  run={r}
                  onDeleted={() =>
                    setRecent((prev) => prev.filter((x) => x.runId !== r.runId))
                  }
                />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}
    </main>
  );
}

function RunRow({ run, onDeleted }: { run: RunRecord; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const STATUS_LABEL: Record<RunRecord['status'], string> = {
    running: 'pågår',
    done: 'ferdig',
    done_with_errors: 'ferdig m/feil',
    failed: 'feilet',
  };

  return (
    <motion.li
      layout
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="group relative"
    >
      <a
        href={`/runs/${run.runId}`}
        className="flex items-center gap-3 px-5 py-4 hover:bg-[--color-accent-soft]/40 transition-colors"
      >
        <FileText className="size-4 text-[--color-muted] shrink-0" />
        <span className="font-medium text-sm flex-1 truncate">{run.pdfName}</span>
        <span
          className={cn(
            'text-[11px] px-2 py-0.5 rounded-full shrink-0',
            run.status === 'done' && 'bg-emerald-50 text-emerald-700',
            run.status === 'done_with_errors' && 'bg-amber-50 text-amber-800',
            run.status === 'running' && 'bg-amber-50 text-amber-700',
            run.status === 'failed' && 'bg-rose-50 text-rose-700',
          )}
        >
          {STATUS_LABEL[run.status]}
        </span>
        <span className="text-xs text-[--color-muted] shrink-0 tabular-nums">
          {new Date(run.startedAt).toLocaleString('no-NO', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      </a>
      <div className="absolute top-1/2 right-3 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity">
        {confirm ? (
          <div className="flex items-center gap-1 bg-[--color-card] rounded-full border border-[--color-line] px-1 py-0.5 shadow-sm">
            <span className="text-[11px] text-[--color-muted] px-2">Slette?</span>
            <button
              onClick={async (e) => {
                e.stopPropagation();
                setDeleting(true);
                try {
                  await deleteRun(run.runId);
                  onDeleted();
                } catch {
                  setDeleting(false);
                  setConfirm(false);
                }
              }}
              disabled={deleting}
              className="text-[11px] px-2 py-1 rounded-full bg-rose-600 text-white hover:bg-rose-700 transition-colors disabled:opacity-50"
            >
              {deleting ? '…' : 'Ja'}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setConfirm(false);
              }}
              className="text-[11px] px-2 py-1 rounded-full text-[--color-muted] hover:text-[--color-fg]"
            >
              Avbryt
            </button>
          </div>
        ) : (
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setConfirm(true);
            }}
            className="p-1.5 rounded-full text-[--color-muted] hover:text-rose-600 hover:bg-rose-50 transition-colors"
            aria-label="Slett kjøring"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>
    </motion.li>
  );
}
