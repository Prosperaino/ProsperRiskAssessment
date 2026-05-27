import { query, type Options } from '@anthropic-ai/claude-agent-sdk';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  Finding,
  RunEventInput,
  SpecialistKind,
  AgentSpawn,
} from '@pra/shared';
import { MODELS } from '@pra/shared';
import { createPraMcpServer, type PraToolContext } from '@pra/tools';

// Claude Code prefers OAuth credentials in $HOME/.claude.json over
// ANTHROPIC_API_KEY when both are present, which means the spawned subprocess
// bills against whoever ran `claude login` locally — not the API account whose
// key is in .env. Point HOME at an empty sandbox so the subprocess can't find
// any OAuth state and falls through to ANTHROPIC_API_KEY.
const CLAUDE_SANDBOX_HOME = join(tmpdir(), 'pra-claude-sandbox');
mkdirSync(CLAUDE_SANDBOX_HOME, { recursive: true });

export type EventEmitter = (e: RunEventInput) => void;

export interface AgentRunInput {
  runId: string;
  agentId: string;
  spawn: AgentSpawn;
  systemPrompt: string;
  userMessage: string;
  toolCtx: PraToolContext;
  model: string;
  maxTurns?: number;
  emit: EventEmitter;
  /**
   * If true, parse `record_finding` tool calls and emit `agent_finding` events.
   * Defaults to true for specialists.
   */
  captureFindings?: boolean;
}

export interface AgentRunResult {
  text: string;
  findings: Finding[];
  durationMs: number;
  usage?: { input_tokens: number; output_tokens: number };
}

const ts = () => Date.now();

export async function runAgent(input: AgentRunInput): Promise<AgentRunResult> {
  const start = Date.now();
  const { server: mcp, toolNames } = createPraMcpServer(input.toolCtx);

  input.emit({ type: 'agent_spawned', runId: input.runId, agent: input.spawn });

  const findings: Finding[] = [];
  let aggregatedText = '';
  let usage: AgentRunResult['usage'];

  const opts: Options = {
    model: input.model,
    systemPrompt: input.systemPrompt,
    maxTurns: input.maxTurns ?? 30,
    permissionMode: 'bypassPermissions',
    mcpServers: { pra: mcp },
    // No built-in tools — agents must use the MCP server exclusively.
    // Giving agents Bash/Read/Glob caused them to bypass mcp__pra__pdf_*
    // tools and attempt to render PDFs directly via shell (python fitz,
    // pdftoppm etc.), wasting turns and producing inconsistent results.
    tools: [],
    allowedTools: toolNames,
    env: {
      ...process.env,
      HOME: CLAUDE_SANDBOX_HOME,
      ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    },
  };

  const q = query({ prompt: input.userMessage, options: opts });

  try {
  for await (const msg of q) {
    if (msg.type === 'assistant') {
      for (const block of msg.message.content) {
        if (block.type === 'text') {
          aggregatedText += block.text;
          input.emit({
            type: 'agent_text',
            runId: input.runId,
            agentId: input.agentId,
            text: block.text,
          });
        } else if (block.type === 'thinking') {
          input.emit({
            type: 'agent_thinking',
            runId: input.runId,
            agentId: input.agentId,
            text: (block as any).thinking ?? '',
          });
        } else if (block.type === 'tool_use') {
          input.emit({
            type: 'tool_call',
            runId: input.runId,
            agentId: input.agentId,
            toolId: block.id,
            name: block.name,
            input: block.input,
          });

          if (
            (input.captureFindings ?? true) &&
            block.name === 'mcp__pra__record_finding'
          ) {
            const finput = block.input as any;
            const finding: Finding = {
              id: randomUUID(),
              agentId: input.agentId,
              specialist: input.spawn.kind as SpecialistKind,
              title: String(finput.title ?? ''),
              description: String(finput.description ?? ''),
              severity: finput.severity ?? 'medium',
              category: finput.category ?? 'unknown',
              citations: Array.isArray(finput.citations) ? finput.citations : [],
              confidence: 0.5,
              status: 'pending',
            };
            findings.push(finding);
            input.emit({
              type: 'agent_finding',
              runId: input.runId,
              agentId: input.agentId,
              finding,
            });
          }
        }
      }
    } else if (msg.type === 'user') {
      // Tool results come back as user messages with tool_result blocks.
      const content = msg.message.content;
      if (Array.isArray(content)) {
        for (const b of content) {
          if (typeof b === 'object' && b !== null && (b as any).type === 'tool_result') {
            const tr = b as any;
            const text = Array.isArray(tr.content)
              ? tr.content.map((c: any) => c.text ?? '').join('\n')
              : String(tr.content ?? '');
            input.emit({
              type: 'tool_result',
              runId: input.runId,
              agentId: input.agentId,
              toolId: tr.tool_use_id,
              output: text.slice(0, 4000),
              isError: tr.is_error,
            });
          }
        }
      }
    } else if (msg.type === 'result') {
      usage = {
        input_tokens: msg.usage.input_tokens,
        output_tokens: msg.usage.output_tokens,
      };
    }
  }
  } catch (err) {
    const durationMs = Date.now() - start;
    input.emit({
      type: 'agent_failed',
      runId: input.runId,
      agentId: input.agentId,
      durationMs,
      error: err instanceof Error ? err.message : String(err),
    });
    // Don't rethrow: partial findings registered via record_finding before the
    // crash are real and should still flow downstream to critics + synthesizer.
    return { text: aggregatedText, findings, durationMs, usage };
  }

  const durationMs = Date.now() - start;
  input.emit({
    type: 'agent_done',
    runId: input.runId,
    agentId: input.agentId,
    durationMs,
    usage,
  });

  return { text: aggregatedText, findings, durationMs, usage };
}

export function newAgentId(prefix: string) {
  return `${prefix}_${randomUUID().slice(0, 8)}`;
}

export { MODELS };
