import { useEffect, useReducer } from 'react';
import type { RunEvent, AgentSpawn, Finding, FinalReport } from '@pra/shared';
import { streamEvents } from './api';

export interface AgentEntry {
  spawn: AgentSpawn;
  status: 'running' | 'done' | 'failed';
  startedAt: number;
  toolCalls: Array<{ id: string; name: string; input: unknown; result?: string; isError?: boolean }>;
  texts: string[];
  thinking: string[];
  durationMs?: number;
  usage?: { input_tokens: number; output_tokens: number };
  findings: string[]; // finding IDs
  error?: string;
}

export interface RunState {
  status: 'loading' | 'running' | 'done' | 'done_with_errors' | 'failed';
  pdfPath?: string;
  agents: Record<string, AgentEntry>;
  agentOrder: string[];
  findings: Record<string, Finding>;
  findingOrder: string[];
  report?: FinalReport;
  error?: string;
}

type Action = { type: 'event'; event: RunEvent } | { type: 'reset' };

function reducer(state: RunState, action: Action): RunState {
  if (action.type === 'reset') {
    return {
      status: 'loading',
      agents: {},
      agentOrder: [],
      findings: {},
      findingOrder: [],
    };
  }
  const ev = action.event;
  switch (ev.type) {
    case 'run_started':
      return { ...state, status: 'running', pdfPath: ev.pdfPath };
    case 'agent_spawned': {
      const id = ev.agent.agentId;
      if (state.agents[id]) return state;
      return {
        ...state,
        agents: {
          ...state.agents,
          [id]: {
            spawn: ev.agent,
            status: 'running',
            startedAt: ev.ts,
            toolCalls: [],
            texts: [],
            thinking: [],
            findings: [],
          },
        },
        agentOrder: [...state.agentOrder, id],
      };
    }
    case 'agent_text': {
      const a = state.agents[ev.agentId];
      if (!a) return state;
      return {
        ...state,
        agents: { ...state.agents, [ev.agentId]: { ...a, texts: [...a.texts, ev.text] } },
      };
    }
    case 'agent_thinking': {
      const a = state.agents[ev.agentId];
      if (!a) return state;
      return {
        ...state,
        agents: { ...state.agents, [ev.agentId]: { ...a, thinking: [...a.thinking, ev.text] } },
      };
    }
    case 'tool_call': {
      const a = state.agents[ev.agentId];
      if (!a) return state;
      if (a.toolCalls.some((t) => t.id === ev.toolId)) return state;
      return {
        ...state,
        agents: {
          ...state.agents,
          [ev.agentId]: {
            ...a,
            toolCalls: [...a.toolCalls, { id: ev.toolId, name: ev.name, input: ev.input }],
          },
        },
      };
    }
    case 'tool_result': {
      const a = state.agents[ev.agentId];
      if (!a) return state;
      return {
        ...state,
        agents: {
          ...state.agents,
          [ev.agentId]: {
            ...a,
            toolCalls: a.toolCalls.map((t) =>
              t.id === ev.toolId ? { ...t, result: ev.output, isError: ev.isError } : t,
            ),
          },
        },
      };
    }
    case 'agent_finding': {
      const a = state.agents[ev.agentId];
      if (!a) return state;
      if (state.findings[ev.finding.id]) return state;
      return {
        ...state,
        agents: {
          ...state.agents,
          [ev.agentId]: { ...a, findings: [...a.findings, ev.finding.id] },
        },
        findings: { ...state.findings, [ev.finding.id]: ev.finding },
        findingOrder: [...state.findingOrder, ev.finding.id],
      };
    }
    case 'agent_done': {
      const a = state.agents[ev.agentId];
      if (!a) return state;
      return {
        ...state,
        agents: {
          ...state.agents,
          [ev.agentId]: { ...a, status: 'done', durationMs: ev.durationMs, usage: ev.usage },
        },
      };
    }
    case 'agent_failed': {
      const a = state.agents[ev.agentId];
      if (!a) return state;
      return {
        ...state,
        agents: {
          ...state.agents,
          [ev.agentId]: { ...a, status: 'failed', durationMs: ev.durationMs, error: ev.error },
        },
      };
    }
    case 'critic_update': {
      const f = state.findings[ev.findingId];
      if (!f) return state;
      return {
        ...state,
        findings: { ...state.findings, [ev.findingId]: { ...f, ...ev.patch } },
      };
    }
    case 'report_ready': {
      const anyFailed = Object.values(state.agents).some((a) => a.status === 'failed');
      return { ...state, status: anyFailed ? 'done_with_errors' : 'done', report: ev.report };
    }
    case 'run_failed':
      return { ...state, status: 'failed', error: ev.error };
    default:
      return state;
  }
}

export function useRun(runId: string) {
  const [state, dispatch] = useReducer(reducer, {
    status: 'loading',
    agents: {},
    agentOrder: [],
    findings: {},
    findingOrder: [],
  });

  useEffect(() => {
    // SSE replays all stored events first, then streams new ones if the run is
    // still running, then closes. So this single source covers both finished
    // and in-progress runs without double-dispatching.
    const close = streamEvents(runId, (ev) =>
      dispatch({ type: 'event', event: ev }),
    );
    return () => close();
  }, [runId]);

  return state;
}
