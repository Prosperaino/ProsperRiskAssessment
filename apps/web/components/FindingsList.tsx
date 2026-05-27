'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { ShieldAlert, Shield, ShieldCheck } from 'lucide-react';
import type { Finding } from '@pra/shared';
import { cn } from '@/lib/cn';

const SEV_STYLES = {
  high: { bg: 'bg-rose-50', text: 'text-rose-700', ring: 'ring-rose-200', icon: ShieldAlert },
  medium: { bg: 'bg-amber-50', text: 'text-amber-700', ring: 'ring-amber-200', icon: Shield },
  low: { bg: 'bg-stone-50', text: 'text-stone-600', ring: 'ring-stone-200', icon: ShieldCheck },
} as const;

export function FindingsList({ findings }: { findings: Finding[] }) {
  const sorted = [...findings].sort((a, b) => {
    const sev = { high: 0, medium: 1, low: 2 };
    const sa = sev[a.severity];
    const sb = sev[b.severity];
    if (sa !== sb) return sa - sb;
    return (b.confidence ?? 0) - (a.confidence ?? 0);
  });

  return (
    <div className="space-y-3">
      <AnimatePresence>
        {sorted.map((f) => {
          const sev = SEV_STYLES[f.severity];
          const SevIcon = sev.icon;
          return (
            <motion.div
              key={f.id}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                'rounded-2xl border border-[--color-line] bg-[--color-card] p-4',
                f.status === 'rejected' && 'opacity-60',
              )}
            >
              <div className="flex items-start gap-3">
                <div className={cn('rounded-xl p-2 ring-1', sev.bg, sev.ring)}>
                  <SevIcon className={cn('size-4', sev.text)} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-semibold leading-tight">{f.title}</h3>
                  </div>
                  <p className="text-sm text-stone-700 mt-1.5 leading-relaxed">{f.description}</p>
                  {f.citations.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {f.citations.map((c, i) => (
                        <div key={i} className="text-xs text-[--color-muted]">
                          <span className="font-medium">side {c.page}</span>
                          {' — '}
                          <span className="italic">"{c.quote.slice(0, 220)}"</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {f.criticNotes && f.criticNotes.length > 0 && (
                    <details className="mt-2">
                      <summary className="text-[11px] text-[--color-muted] cursor-pointer hover:text-[--color-fg]">
                        QC-noter
                      </summary>
                      <ul className="mt-1 space-y-1 text-[11px] text-stone-600">
                        {f.criticNotes.map((n, i) => (
                          <li key={i} className="pl-3 border-l-2 border-stone-200">{n}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
      {findings.length === 0 && (
        <div className="text-sm text-[--color-muted] text-center py-12">
          Ingen funn registrert ennå.
        </div>
      )}
    </div>
  );
}
