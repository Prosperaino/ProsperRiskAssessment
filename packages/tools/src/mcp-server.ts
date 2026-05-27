import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { join } from 'node:path';
import { inspectPdf, getPageText, renderPage } from './pdf.js';
import { analyzeImage } from './vision.js';
import { lookupMatrikkel } from './matrikkel.js';
import { fetchLovdataContent } from './lovdata.js';

export interface PraToolContext {
  pdfPath: string;
  pageImagesDir: string;
}

export function createPraMcpServer(ctx: PraToolContext) {
  const pdfInspectTool = tool(
    'pdf_inspect',
    'Inspect the property report PDF. Returns total pages, metadata, and a 240-char snippet of each page so you can pick which pages need deeper analysis.',
    {},
    async () => {
      const r = await inspectPdf(ctx.pdfPath);
      return {
        content: [{ type: 'text', text: JSON.stringify(r, null, 2) }],
      };
    },
  );

  const pdfPageTextTool = tool(
    'pdf_get_page_text',
    'Get the full extracted text of a single PDF page (1-indexed). Use this to read text content of a specific page.',
    { page: z.number().int().min(1).describe('1-indexed page number') },
    async ({ page }) => {
      const text = await getPageText(ctx.pdfPath, page);
      return { content: [{ type: 'text', text }] };
    },
  );

  const pdfRenderPageTool = tool(
    'pdf_render_page',
    'Render a PDF page to a PNG image and return its file path. Use this before analyze_image to inspect a page visually (floorplans, photos, maps).',
    { page: z.number().int().min(1) },
    async ({ page }) => {
      const r = await renderPage(ctx.pdfPath, page, ctx.pageImagesDir);
      return { content: [{ type: 'text', text: JSON.stringify({ pngPath: r.pngPath, page: r.page }) }] };
    },
  );

  const analyzeImageTool = tool(
    'analyze_image',
    'Run Claude vision analysis on a rendered PDF page or any local image file. Use this to inspect floorplans, photos, maps, satellite overlays. Provide a focused prompt about what to look for.',
    {
      imagePath: z.string().describe('Absolute path to the PNG/JPG file (e.g. from pdf_render_page).'),
      prompt: z.string().describe('Specific question about the image, in Norwegian.'),
    },
    async ({ imagePath, prompt }) => {
      const result = await analyzeImage({ imagePath, prompt });
      return { content: [{ type: 'text', text: result }] };
    },
  );

  const lovdataSearchTool = tool(
    'lovdata_search',
    'Search lovdata.no for relevant Norwegian property law / regulations. Returns top hits with URLs. Follow up with lovdata_fetch to read the actual legal text.',
    { query: z.string().describe('Search query in Norwegian, e.g. "byggesøknad terrasse plan- og bygningsloven"') },
    async ({ query }) => {
      const url = `https://lovdata.no/sok?q=${encodeURIComponent(query)}`;
      try {
        const r = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 PRA-MA/0.1' },
        });
        const html = await r.text();
        const matches = [...html.matchAll(/<a[^>]+href="(\/(?:lov|forskrift|dokument)\/[^"]+)"[^>]*>([^<]{8,200})<\/a>/g)]
          .slice(0, 10)
          .map((m) => ({ url: `https://lovdata.no${m[1]}`, title: m[2].trim() }));
        return {
          content: [{ type: 'text', text: JSON.stringify({ query, results: matches }, null, 2) }],
        };
      } catch (e) {
        return {
          content: [{ type: 'text', text: `Lovdata search failed: ${(e as Error).message}` }],
          isError: true,
        };
      }
    },
  );

  const lovdataFetchTool = tool(
    'lovdata_fetch',
    'Fetch and extract the actual legal text from a lovdata.no URL (e.g. from lovdata_search results). Returns clean Norwegian law text you can cite verbatim in findings. Use a §-anchored URL (e.g. /lov/2008-06-27-71/§20-1) to get just one section instead of the full act.',
    { url: z.string().url().describe('Full lovdata.no URL, e.g. "https://lovdata.no/lov/2008-06-27-71/§20-1"') },
    async ({ url }) => {
      try {
        const text = await fetchLovdataContent(url);
        return { content: [{ type: 'text', text }] };
      } catch (e) {
        return {
          content: [{ type: 'text', text: `lovdata_fetch feilet: ${(e as Error).message}` }],
          isError: true,
        };
      }
    },
  );

  const matrikkelLookupTool = tool(
    'matrikkel_lookup',
    'Look up a Norwegian property in the national Matrikkel register via Kartverket\'s public API. Returns the official matrikkel numbers (gnr/bnr/kommunenr), municipality, and a seeiendom.kartverket.no link for further manual research. NOTE: building type, approved use (bolig/næring), and registered area require a paid Kartverket API agreement and are not returned here — use the seeiendom link for those details.',
    {
      address: z.string().describe('Full street address to look up, e.g. "Øvre Langgate 41A, Tønsberg" or "Karl Johans gate 1, Oslo". Include municipality name for best results.'),
    },
    async ({ address }) => {
      try {
        const result = await lookupMatrikkel(address);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e) {
        return {
          content: [{ type: 'text', text: `matrikkel_lookup feilet: ${(e as Error).message}` }],
          isError: true,
        };
      }
    },
  );

  const recordFindingTool = tool(
    'record_finding',
    'Record a single legality finding. Call this once per discrete issue you discover. Use empty citations array only when you genuinely have no source citation. Severity: low|medium|high.',
    {
      title: z.string().describe('Short title of the finding, in Norwegian.'),
      description: z.string().describe('Detailed description of what you found and why it is a problem, in Norwegian.'),
      severity: z.enum(['low', 'medium', 'high']),
      category: z.enum([
        'illegal_rental',
        'unauthorized_changes',
        'unauthorized_terrace',
        'illegal_split',
        'boundary_violation',
        'heritage_conflict',
        'utilization_breach',
        'unknown',
      ]),
      citations: z
        .array(
          z.object({
            page: z.number().int().min(1),
            quote: z.string().describe('Exact quote from the source supporting this finding (or short description for visual sources).'),
            source: z.enum(['document_text', 'image', 'floorplan', 'map', 'timeline']),
          }),
        )
        .describe('At least one citation is strongly preferred. Empty array only if truly no source.'),
    },
    async (input) => {
      // Findings are intercepted by the agent runner via stream parsing of tool_use blocks.
      // This handler just acknowledges so the model continues.
      return {
        content: [{ type: 'text', text: `Finding recorded: ${input.title}` }],
      };
    },
  );

  const server = createSdkMcpServer({
    name: 'pra',
    version: '0.1.0',
    tools: [
      pdfInspectTool,
      pdfPageTextTool,
      pdfRenderPageTool,
      analyzeImageTool,
      lovdataSearchTool,
      lovdataFetchTool,
      matrikkelLookupTool,
      recordFindingTool,
    ],
  });

  return { server, toolNames: [
    'mcp__pra__pdf_inspect',
    'mcp__pra__pdf_get_page_text',
    'mcp__pra__pdf_render_page',
    'mcp__pra__analyze_image',
    'mcp__pra__lovdata_search',
    'mcp__pra__lovdata_fetch',
    'mcp__pra__matrikkel_lookup',
    'mcp__pra__record_finding',
  ] };
}

export function pageImagesDirFor(runDir: string) {
  return join(runDir, 'page-images');
}
