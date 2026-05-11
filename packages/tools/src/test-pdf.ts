import { inspectPdf, renderPage } from './pdf.js';

const sample = '/Users/fredrikskauen/projects/batch_fe3f6660-e330-44ac-b040-8f3eb88884ac_reports (1)/report_Solbakken_25_3475_Sætre_20250910.pdf';

const r = await inspectPdf(sample);
console.log('Pages:', r.totalPages);
console.log('Meta:', JSON.stringify(r.meta).slice(0, 200));
console.log('First 3 page snippets:');
for (const p of r.pageSummaries.slice(0, 3)) {
  console.log(`  p${p.page} (${p.chars} chars): ${p.snippet}`);
}

const rendered = await renderPage(sample, 1, '/tmp/pra-test-renders');
console.log('Rendered p1 ->', rendered.pngPath);
