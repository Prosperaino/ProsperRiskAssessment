'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronRight, Wrench, FileText, Brain } from 'lucide-react';
import type { AgentEntry } from '@/lib/run-state';
import { cn } from '@/lib/cn';

export function Transcript({ agent }: { agent: AgentEntry }) {
  return (
    <div>
      {agent.spawn.hint && (
        <div className="px-4 pt-3 text-xs text-[--color-muted] italic">
          Hint: {agent.spawn.hint}
        </div>
      )}
      {agent.usage && (
        <div className="px-4 pt-3 flex gap-3 text-[11px] text-[--color-muted] tabular-nums">
          <span>
            tokens: {agent.usage.input_tokens.toLocaleString('no-NO')} in /{' '}
            {agent.usage.output_tokens.toLocaleString('no-NO')} out
          </span>
        </div>
      )}
      <div className="px-4 py-3 space-y-2 max-h-[60vh] overflow-y-auto">
        {agent.thinking.map((t, i) => (
          <ThinkingBlock key={`th-${i}`} text={t} />
        ))}
        {agent.toolCalls.map((tc, i) => (
          <ToolCallBlock key={`tc-${tc.id}-${i}`} call={tc} />
        ))}
        {agent.texts.map((t, i) => (
          <TextBlock key={`tx-${i}`} text={t} />
        ))}
        {agent.toolCalls.length === 0 && agent.texts.length === 0 && agent.thinking.length === 0 && (
          <div className="text-sm text-[--color-muted]">Venter på output…</div>
        )}
      </div>
    </div>
  );
}

function ToolCallBlock({ call }: { call: AgentEntry['toolCalls'][number] }) {
  const [open, setOpen] = useState(false);
  const cleanName = call.name.replace(/^mcp__pra__/, '');
  return (
    <div className="rounded-xl border border-[--color-line] bg-[--color-card]">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-[--color-accent-soft]/30 rounded-xl"
      >
        <Wrench className="size-3.5 text-[--color-muted]" />
        <span className="text-xs font-mono">{cleanName}</span>
        <span className="text-[10px] text-[--color-muted] flex-1 truncate">
          {previewInput(call.input)}
        </span>
        <ChevronRight className={cn('size-3.5 text-[--color-muted] transition-transform', open && 'rotate-90')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3 pt-1 text-[11px] font-mono space-y-2">
              <div>
                <div className="text-[10px] uppercase text-[--color-muted] mb-1">Input</div>
                <pre className="whitespace-pre-wrap bg-stone-50 rounded p-2 text-stone-700">
                  {JSON.stringify(call.input, null, 2)}
                </pre>
              </div>
              {call.result !== undefined && (
                <div>
                  <div className="text-[10px] uppercase text-[--color-muted] mb-1">
                    Output {call.isError && '(error)'}
                  </div>
                  <pre className={cn('whitespace-pre-wrap bg-stone-50 rounded p-2 max-h-60 overflow-auto', call.isError && 'text-rose-600')}>
                    {call.result}
                  </pre>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function TextBlock({ text }: { text: string }) {
  return (
    <div className="rounded-xl bg-[--color-card] border border-[--color-line] p-3">
      <div className="flex items-center gap-2 mb-1">
        <FileText className="size-3.5 text-[--color-muted]" />
        <span className="text-[10px] uppercase tracking-wider text-[--color-muted]">Tekst</span>
      </div>
      <p className="text-sm whitespace-pre-wrap leading-relaxed">{text}</p>
    </div>
  );
}

function ThinkingBlock({ text }: { text: string }) {
  return (
    <div className="rounded-xl bg-stone-50 border border-stone-200 p-3">
      <div className="flex items-center gap-2 mb-1">
        <Brain className="size-3.5 text-stone-500" />
        <span className="text-[10px] uppercase tracking-wider text-stone-500">Tenker</span>
      </div>
      <p className="text-xs text-stone-600 italic whitespace-pre-wrap">{text}</p>
    </div>
  );
}

function previewInput(input: unknown): string {
  if (input == null) return '';
  if (typeof input === 'string') return input.slice(0, 80);
  try {
    const s = JSON.stringify(input);
    return s.length > 80 ? s.slice(0, 80) + '…' : s;
  } catch {
    return '';
  }
}
