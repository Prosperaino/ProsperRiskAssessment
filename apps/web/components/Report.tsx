'use client';

import ReactMarkdown from 'react-markdown';
import { motion } from 'framer-motion';
import { MapPin, FileSearch } from 'lucide-react';
import type { FinalReport } from '@pra/shared';
import { FindingsList } from './FindingsList';

export function Report({ report }: { report: FinalReport }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="max-w-3xl mx-auto py-12 px-6"
    >
      <header className="flex items-start gap-3 pb-8 border-b border-[--color-line]">
        <div className="rounded-xl bg-[--color-accent-soft] text-[--color-accent] p-3">
          <MapPin className="size-5" />
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-[--color-muted]">Eiendom</div>
          <h1 className="text-2xl font-semibold tracking-tight mt-0.5">
            {report.address ?? 'Ukjent adresse'}
          </h1>
          <div className="text-xs text-[--color-muted] mt-1">
            Generert {new Date(report.generatedAt).toLocaleString('no-NO')}
          </div>
        </div>
      </header>

      {report.intro && (
        <section className="prose prose-stone max-w-none mt-8 prose-p:text-[15px] prose-p:leading-relaxed">
          <ReactMarkdown>{report.intro}</ReactMarkdown>
        </section>
      )}

      <section className="mt-10">
        <div className="flex items-center gap-2 mb-4">
          <FileSearch className="size-4 text-[--color-muted]" />
          <h2 className="text-sm uppercase tracking-[0.18em] text-[--color-muted]">
            Identifiserte mangler
          </h2>
          <span className="text-xs text-[--color-muted]">({report.findings.length})</span>
        </div>
        <FindingsList findings={report.findings} />
      </section>

      {report.summary && (
        <section className="mt-12 pt-8 border-t border-[--color-line]">
          <h2 className="text-sm uppercase tracking-[0.18em] text-[--color-muted] mb-3">Oppsummering</h2>
          <div className="prose prose-stone max-w-none prose-p:text-[15px] prose-p:leading-relaxed">
            <ReactMarkdown>{report.summary}</ReactMarkdown>
          </div>
        </section>
      )}
    </motion.article>
  );
}
