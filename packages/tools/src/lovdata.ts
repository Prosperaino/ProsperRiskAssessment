/**
 * Lovdata content fetcher.
 *
 * Takes a URL from lovdata.no (e.g. from lovdata_search results) and returns
 * the actual legal text — cleaned and ready for agents to cite verbatim.
 *
 * Confirmed Lovdata HTML structure (2026):
 *   - Law chapters are wrapped in <div ... id="KAPITTEL_...">
 *   - Paragraphs are wrapped in <div class="... paragraf ..." id="PARAGRAF_...">
 *   - Paragraph heading: <h4 class="paragrafHeader"><span class="paragrafValue">§ X-Y.</span>...
 *   - Body text: <p class="... avsnitt ...">
 *   - List items: <table class="... listeItem avsnitt ..."><tr><td>a. ...</td></tr></table>
 *
 * The actual law text starts at the first element with id="KAPITTEL_" or id="PARAGRAF_",
 * which comes after a large block of navigation/TOC HTML.
 */

const FETCH_TIMEOUT_MS = 12_000;
const MAX_CHARS = 8_000;

// Private Use Area Unicode chars used by Lovdata's icon fonts — strip these.
const ICON_FONT_REGEX = /[-]|&#x[EeFf][0-9A-Fa-f]{3};/g;

function htmlToText(html: string): string {
  return html
    // Tables → inline text (Lovdata uses <table> for law list items a/b/c)
    .replace(/<\/t[rd]>/gi, ' ')
    .replace(/<t[rd][^>]*>/gi, '')
    .replace(/<\/table>/gi, '\n')
    .replace(/<table[^>]*>/gi, '')
    // Headings
    .replace(/<h[1-6][^>]*>/gi, '\n\n')
    .replace(/<\/h[1-6]>/gi, ' ')
    // Paragraphs and line breaks
    .replace(/<p[^>]*>/gi, '\n')
    .replace(/<\/p>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    // List items
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/li>/gi, '')
    // Bold / em
    .replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '$1')
    .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '$1')
    // Strip all remaining tags
    .replace(/<[^>]+>/g, '')
    // HTML entities
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    // Icon font characters (Lovdata private use area)
    .replace(ICON_FONT_REGEX, '')
    // Numeric / named HTML entities
    .replace(/&#[xX][0-9A-Fa-f]+;/g, '')
    .replace(/&#\d+;/g, '')
    .replace(/&[a-z]{2,10};/g, '')
    // Whitespace cleanup
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractLegalText(html: string): string {
  // 1. Remove scripts, styles, comments early — reduces noise and speeds up regex.
  let cleaned = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  // 2. Find where the actual law text begins.
  //    Lovdata wraps law text in elements with id="KAPITTEL_…" or id="PARAGRAF_…".
  //    Everything before the first such element is navigation/TOC.
  const legalStartMatch = cleaned.match(/id="(?:KAPITTEL|PARAGRAF)_/);
  if (legalStartMatch?.index !== undefined) {
    // Walk back to the opening < of the enclosing tag so we don't lose the element.
    let startIdx = legalStartMatch.index;
    while (startIdx > 0 && cleaned[startIdx] !== '<') startIdx--;
    cleaned = cleaned.slice(startIdx);
  }

  // 3. Convert to text.
  return htmlToText(cleaned);
}

export async function fetchLovdataContent(url: string): Promise<string> {
  if (!url.includes('lovdata.no')) {
    throw new Error('URL må være fra lovdata.no');
  }

  // Prefer the /dokument/ path format if the caller used the short /lov/ format,
  // because /dokument/ pages tend to have slightly cleaner server-rendered HTML.
  // Both work; we accept whatever the caller passes.
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 PRA-MA/0.2',
      Accept: 'text/html,application/xhtml+xml;q=0.9',
      'Accept-Language': 'no,nb;q=0.9',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!resp.ok) {
    throw new Error(`Lovdata svarte ${resp.status} ${resp.statusText} for ${url}`);
  }

  const html = await resp.text();
  const text = extractLegalText(html);

  if (text.length === 0) {
    throw new Error(
      'Fant ingen lesbar lovtekst på siden — sjekk at URL-en peker til en lov/forskrift og ikke en søkeside.',
    );
  }

  if (text.length > MAX_CHARS) {
    return (
      text.slice(0, MAX_CHARS) +
      `\n\n[… teksten er avkortet til ${MAX_CHARS} tegn. Bruk en §-ankret URL for kortere utdrag, f.eks. https://lovdata.no/lov/2008-06-27-71/§20-1]`
    );
  }

  return text;
}
