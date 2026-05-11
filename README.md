# PRA — Managed Agents

Multi-agent norsk eiendomsanalyse bygd på Claude Agent SDK.

```
PDF → Orkestrator (Opus) → 6 spesialister (Sonnet, parallel) →
       3 kritikere per finding (Opus) → Synthesizer (Opus) → Rapport
```

## Oppsett

`.env` må inneholde `ANTHROPIC_API_KEY`. Så:

```bash
bun install
```

## Kjør

```bash
# I to terminaler:
bun run dev:api                          # http://localhost:8787
cd apps/web && bun run dev               # http://localhost:3002  ← åpne denne

# Eller test pipeline direkte mot en PDF:
bun apps/api/src/test-run.ts /full/path/to/report.pdf
```

## Struktur

- `apps/api` — Hono server + SSE event stream
- `apps/web` — Next.js 15 + Tailwind + shadcn-style komponenter
- `packages/agents` — orchestrator, specialists, critics, synthesizer
- `packages/tools` — PDF, vision, Lovdata, MCP-server
- `packages/shared` — types + event schema

## Modeller

- Orkestrator, kritikere, synthesizer: `claude-opus-4-7`
- Spesialister (6 stk, parallelle): `claude-sonnet-4-6`

Justeres i `packages/shared/src/index.ts`.
