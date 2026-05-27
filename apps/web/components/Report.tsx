'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import { motion } from 'framer-motion';
import { MapPin, FileSearch, Download } from 'lucide-react';
import type { FinalReport } from '@pra/shared';
import { FindingsList } from './FindingsList';

export function Report({ report }: { report: FinalReport }) {
  // Portal target for the print cover. We insert a div as the FIRST child of
  // <body> so the cover renders before all other content in DOM order — and
  // therefore on page 1 when printing.
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let el = document.getElementById('pra-cover-portal');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pra-cover-portal';
      document.body.insertBefore(el, document.body.firstChild);
    }
    setPortalTarget(el);
    return () => {
      // leave the portal node in place for HMR/route re-mount
    };
  }, []);
  const handleDownload = () => {
    // Set doc title so it becomes the suggested PDF filename in the print dialog.
    const previousTitle = document.title;
    const safeAddress = (report.address ?? 'rapport')
      .replace(/[^\w\sæøåÆØÅ-]/g, '')
      .replace(/\s+/g, '_');
    document.title = `Prosper_AI_${safeAddress}`;
    document.body.classList.add('is-printing-report');
    requestAnimationFrame(() => {
      window.print();
      // Restore after the print dialog closes (user cancel or save).
      setTimeout(() => {
        document.body.classList.remove('is-printing-report');
        document.title = previousTitle;
      }, 200);
    });
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="max-w-3xl mx-auto py-12 px-6 print-report"
    >
      {/* The print-only cover page is rendered via a portal to <body> so it
          escapes all parent constraints (framer-motion transforms, Tailwind
          max-width, padding wrappers). See bottom of component for the portal. */}

      {/* Print-only running header — Prosper logo at top of page 2 onwards. */}
      <div className="print-header" aria-hidden>
        <div className="print-header-inner">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.svg" alt="" className="print-logo-mark" />
          <span className="print-wordmark">Prosper AI</span>
          <span className="print-rule" />
          <span className="print-tag">Risk Assessment Report</span>
        </div>
      </div>

      <header className="flex items-start gap-3 pb-8 border-b border-[--color-line]">
        <div className="rounded-xl bg-[--color-accent-soft] text-[--color-accent] p-3 no-print">
          <MapPin className="size-5" />
        </div>
        <div className="flex-1">
          <div className="text-[10px] uppercase tracking-[0.18em] text-[--color-muted]">Eiendom</div>
          <h1 className="text-2xl font-semibold tracking-tight mt-0.5">
            {report.address ?? 'Ukjent adresse'}
          </h1>
          <div className="text-xs text-[--color-muted] mt-1">
            Generert {new Date(report.generatedAt).toLocaleString('no-NO')}
          </div>
        </div>
        <button
          onClick={handleDownload}
          className="no-print inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-[--color-line] bg-[--color-card] hover:bg-stone-50 hover:border-stone-400 transition-colors text-stone-700 font-medium self-start"
          title="Last ned rapporten som PDF — bruk «Lagre som PDF» i utskriftsdialogen"
        >
          <Download className="size-3.5" />
          Last ned PDF
        </button>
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

      {/* Portal the cover to <body> so it lives outside every parent
          container's padding/margin/transform. */}
      {portalTarget && createPortal(
        <section className="print-cover" aria-hidden>
          <div className="print-cover-top">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.svg" alt="" className="print-cover-logo" />
            <div className="print-cover-brand">
              <span className="print-cover-wordmark">Prosper AI</span>
              <span className="print-cover-tagline">Eiendomsanalyse for meglerbransjen</span>
            </div>
          </div>

          <div className="print-cover-body">
            <div className="print-cover-eyebrow">Risk Assessment Report</div>
            <h1 className="print-cover-title">Risikoanalyse av salgsoppgaven</h1>
            <div className="print-cover-subtitle">
              Uavhengig kvalitetssikring før annonsering
            </div>
            <div className="print-cover-address">{report.address ?? 'Eiendom uten registrert adresse'}</div>
          </div>

          <div className="print-cover-foot">
            <p className="print-cover-info">
              Automatisert kartlegging av lovlighetsmangler og dokumentasjonsavvik
              i salgsoppgaven, utført av Prosper AIs spesialistagenter.
            </p>
            <div className="print-cover-meta">
              <span>Generert {new Date(report.generatedAt).toLocaleDateString('no-NO', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
              <span>{report.findings.length} verifiserte funn</span>
            </div>
          </div>
        </section>,
        portalTarget,
      )}
    </motion.article>
  );
}
