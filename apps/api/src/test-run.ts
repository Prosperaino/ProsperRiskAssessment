import { randomUUID } from 'node:crypto';
import { mkdir, copyFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { runPipeline, runDirFor } from '@pra/agents';
import type { RunEvent } from '@pra/shared';

const sample = process.argv[2] ??
  '/Users/fredrikskauen/projects/batch_fe3f6660-e330-44ac-b040-8f3eb88884ac_reports (1)/report_Solbakken_25_3475_Sætre_20250910.pdf';

const runId = randomUUID();
const runDir = runDirFor(runId);
await mkdir(runDir, { recursive: true });

const localPdf = join(runDir, basename(sample));
await copyFile(sample, localPdf);

console.log(`\n[run ${runId}] PDF: ${localPdf}\n`);

const stats: Record<string, number> = {};

const start = Date.now();
const result = await runPipeline({
  runId,
  pdfPath: localPdf,
  runDir,
  emit: (e) => {
    const ev = e as RunEvent;
    stats[ev.type] = (stats[ev.type] ?? 0) + 1;
    switch (ev.type) {
      case 'agent_spawned':
        console.log(`  spawn  ${ev.agent.kind.padEnd(20)} ${ev.agent.label}`);
        break;
      case 'tool_call':
        console.log(`  tool   ${ev.agentId.padEnd(28)} ${ev.name}`);
        break;
      case 'agent_finding':
        console.log(`  ★finding ${ev.finding.severity.toUpperCase().padEnd(6)} ${ev.finding.title}`);
        break;
      case 'critic_update':
        console.log(`  critic ${ev.findingId.slice(0, 8)} → ${JSON.stringify(ev.patch)}`);
        break;
      case 'agent_done':
        console.log(`  done   ${ev.agentId.padEnd(28)} ${ev.durationMs}ms  in=${ev.usage?.input_tokens ?? '?'} out=${ev.usage?.output_tokens ?? '?'}`);
        break;
      case 'report_ready':
        console.log(`  REPORT READY`);
        break;
      case 'run_failed':
        console.error(`  FAILED ${ev.error}`);
        break;
    }
  },
});

const dur = Date.now() - start;
console.log(`\n--- DONE in ${(dur / 1000).toFixed(1)}s ---`);
console.log('Stats:', stats);
console.log('\nFinal report:');
console.log(JSON.stringify(result.report, null, 2));
