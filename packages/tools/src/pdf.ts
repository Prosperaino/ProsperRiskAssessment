import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import {
  getDocumentProxy,
  extractText,
  renderPageAsImage,
  getMeta,
} from 'unpdf';

export interface PdfInspection {
  pdfPath: string;
  totalPages: number;
  meta: Record<string, unknown>;
  pageSummaries: Array<{
    page: number;
    chars: number;
    snippet: string;
  }>;
}

const bytesCache = new Map<string, Uint8Array>();
const docCache = new Map<string, Awaited<ReturnType<typeof getDocumentProxy>>>();

async function loadBytes(pdfPath: string): Promise<Uint8Array> {
  let bytes = bytesCache.get(pdfPath);
  if (!bytes) {
    const buf = await readFile(pdfPath);
    bytes = new Uint8Array(buf);
    bytesCache.set(pdfPath, bytes);
  }
  return bytes;
}

async function loadDoc(pdfPath: string) {
  let doc = docCache.get(pdfPath);
  if (!doc) {
    const bytes = await loadBytes(pdfPath);
    // Clone bytes because pdfjs takes ownership of the underlying buffer.
    doc = await getDocumentProxy(new Uint8Array(bytes));
    docCache.set(pdfPath, doc);
  }
  return doc;
}

export async function inspectPdf(pdfPath: string): Promise<PdfInspection> {
  const doc = await loadDoc(pdfPath);
  const meta = await getMeta(doc);
  const { text } = await extractText(doc, { mergePages: false });
  return {
    pdfPath,
    totalPages: doc.numPages,
    meta: meta.info ?? {},
    pageSummaries: text.map((t, i) => ({
      page: i + 1,
      chars: t.length,
      snippet: t.slice(0, 240).replace(/\s+/g, ' ').trim(),
    })),
  };
}

export async function getPageText(pdfPath: string, page: number): Promise<string> {
  const doc = await loadDoc(pdfPath);
  const { text } = await extractText(doc, { mergePages: false });
  const idx = page - 1;
  if (idx < 0 || idx >= text.length) {
    throw new Error(`Page ${page} out of range (1..${text.length})`);
  }
  return text[idx];
}

export async function getAllText(pdfPath: string): Promise<string[]> {
  const doc = await loadDoc(pdfPath);
  const { text } = await extractText(doc, { mergePages: false });
  return text;
}

export interface RenderedPage {
  page: number;
  pngPath: string;
  width: number;
  height: number;
}

// Anthropic's many-image request limit: each image's longest side must be
// ≤ 2000px. We keep a safety margin to avoid hitting the boundary when an
// agent's conversation accumulates several rendered pages.
const MAX_IMAGE_DIM = 1800;

export async function renderPage(
  pdfPath: string,
  page: number,
  outDir: string,
  scale = 1.5,
): Promise<RenderedPage> {
  await mkdir(outDir, { recursive: true });
  const pngPath = join(outDir, `${basename(pdfPath, '.pdf')}_p${page}.png`);
  if (existsSync(pngPath)) {
    // Cached file may have been rendered before the dimension cap was added.
    // Read the PNG IHDR (bytes 16..23 = big-endian width/height) and discard
    // it if either side exceeds the cap, so we re-render at a safe scale.
    try {
      const head = await readFile(pngPath);
      if (head.length >= 24 && head[0] === 0x89 && head[1] === 0x50) {
        const w = head.readUInt32BE(16);
        const h = head.readUInt32BE(20);
        if (Math.max(w, h) <= MAX_IMAGE_DIM) {
          return { page, pngPath, width: w, height: h };
        }
        await unlink(pngPath);
      } else {
        return { page, pngPath, width: 0, height: 0 };
      }
    } catch {
      // Fall through and re-render.
    }
  }
  // Cap scale based on the page's native dimensions so the rendered PNG
  // never exceeds MAX_IMAGE_DIM on its longest side. Without this, large or
  // long-format pages (A3, scanned splices) blow past the API limit and the
  // whole specialist run aborts with "exceeds the dimension limit".
  const doc = await loadDoc(pdfPath);
  const pageProxy = await doc.getPage(page);
  const baseViewport = pageProxy.getViewport({ scale: 1 });
  const longest = Math.max(baseViewport.width, baseViewport.height);
  const maxScale = MAX_IMAGE_DIM / longest;
  const effectiveScale = Math.min(scale, maxScale);

  const bytes = await loadBytes(pdfPath);
  const buf = await renderPageAsImage(new Uint8Array(bytes), page, {
    scale: effectiveScale,
    canvasImport: () => import('@napi-rs/canvas') as any,
  });
  await writeFile(pngPath, Buffer.from(buf));
  return {
    page,
    pngPath,
    width: Math.round(baseViewport.width * effectiveScale),
    height: Math.round(baseViewport.height * effectiveScale),
  };
}

export async function renderAllPages(
  pdfPath: string,
  outDir: string,
  scale = 1.5,
): Promise<RenderedPage[]> {
  const doc = await loadDoc(pdfPath);
  const out: RenderedPage[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    out.push(await renderPage(pdfPath, p, outDir, scale));
  }
  return out;
}
