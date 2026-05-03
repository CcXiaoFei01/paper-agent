import { XMLParser } from "fast-xml-parser";

import type { ArxivPaperRecord } from "./types";

const ARXIV_USER_AGENT = "paper-agent/0.1.0";
const REQUEST_TIMEOUT_MS = 12000;
const RETRYABLE_STATUS_CODES = new Set([408, 425, 429, 500, 502, 503, 504]);
const PAPER_CACHE_TTL_MS = 1000 * 60 * 60 * 6;
const FEED_CACHE_TTL_MS = 1000 * 60 * 10;
const paperCache = new Map<string, { expiresAt: number; value: ArxivPaperRecord | null }>();
const feedCache = new Map<string, { expiresAt: number; value: ArxivPaperRecord[] }>();

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  trimValues: true
});

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getCachedValue<T>(cache: Map<string, { expiresAt: number; value: T }>, key: string) {
  const entry = cache.get(key);

  if (!entry) {
    return undefined;
  }

  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }

  return entry.value;
}

function setCachedValue<T>(
  cache: Map<string, { expiresAt: number; value: T }>,
  key: string,
  value: T,
  ttlMs: number
) {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (!value) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function decodeHtmlEntities(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function stripHtmlTags(value: string) {
  return normalizeWhitespace(decodeHtmlEntities(value.replace(/<[^>]+>/g, " ")));
}

function toText(value: unknown): string {
  if (typeof value === "string") {
    return normalizeWhitespace(value);
  }

  if (value && typeof value === "object" && "#text" in value) {
    const text = (value as { "#text"?: string })["#text"];
    return typeof text === "string" ? normalizeWhitespace(text) : "";
  }

  return "";
}

function getObjectField(input: unknown, key: string) {
  if (input && typeof input === "object" && key in input) {
    return (input as Record<string, unknown>)[key];
  }

  return undefined;
}

function getPdfUrl(links: Array<Record<string, unknown>>, fallbackId: string) {
  const pdfLink = links.find((link) => link.title === "pdf" || link.type === "application/pdf");
  const href = typeof pdfLink?.href === "string" ? pdfLink.href : "";

  return href || `${fallbackId.replace("/abs/", "/pdf/")}.pdf`;
}

function mapEntriesToPapers(entries: Array<Record<string, unknown>>): ArxivPaperRecord[] {
  return entries
    .map((entry) => {
      const id = toText(entry.id);
      const title = toText(entry.title);
      const summary = toText(entry.summary);
      const categories = asArray(entry.category).map((item) => {
        const term = getObjectField(item, "term");
        return typeof term === "string" ? term : "";
      });
      const links = asArray(entry.link).filter(
        (item): item is Record<string, unknown> => typeof item === "object" && item !== null
      );
      const authors = asArray(entry.author).map((item) => toText(getObjectField(item, "name")));

      return {
        source: "arxiv" as const,
        sourcePaperId: id.split("/abs/").pop() ?? id,
        title,
        abstract: summary,
        authors: authors.filter(Boolean),
        publishedAt: entry.published ? new Date(toText(entry.published)) : null,
        sourceUrl: id,
        pdfUrl: getPdfUrl(links, id),
        primaryCategory: categories.find(Boolean) ?? null
      };
    })
    .filter((paper) => paper.sourcePaperId && paper.title);
}

async function fetchArxivResponse(url: string) {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": ARXIV_USER_AGENT
        },
        cache: "no-store",
        signal: controller.signal
      });

      if (!RETRYABLE_STATUS_CODES.has(response.status) || attempt === maxAttempts) {
        return response;
      }

      const retryAfterHeader = response.headers.get("retry-after");
      const retryAfterSeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : Number.NaN;
      const delayMs =
        Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
          ? retryAfterSeconds * 1000
          : 800 * 2 ** (attempt - 1);

      await sleep(delayMs);
    } catch (error) {
      const isAbortError = error instanceof Error && error.name === "AbortError";

      if (attempt === maxAttempts) {
        throw error;
      }

      await sleep(isAbortError ? 800 * attempt : 500 * attempt);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error("arXiv request failed");
}

async function fetchArxivFeed(url: string) {
  const cached = getCachedValue(feedCache, url);

  if (cached !== undefined) {
    return cached;
  }

  const response = await fetchArxivResponse(url);

  if (!response.ok) {
    throw new Error(`arXiv fetch failed: ${response.status}`);
  }

  const xml = await response.text();
  const parsed = parser.parse(xml) as {
    feed?: {
      entry?: Array<Record<string, unknown>> | Record<string, unknown>;
    };
  };

  const entries = asArray(parsed.feed?.entry);
  const papers = mapEntriesToPapers(entries);
  setCachedValue(feedCache, url, papers, FEED_CACHE_TTL_MS);

  return papers;
}

function readMetaContents(html: string, name: string) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]*name=["']${escapedName}["'][^>]*content=["']([\\s\\S]*?)["'][^>]*>`,
      "gi"
    ),
    new RegExp(
      `<meta[^>]*content=["']([\\s\\S]*?)["'][^>]*name=["']${escapedName}["'][^>]*>`,
      "gi"
    )
  ];

  const values: string[] = [];

  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const content = match[1] ? decodeHtmlEntities(match[1]).trim() : "";

      if (content) {
        values.push(content);
      }
    }
  }

  return values;
}

function readMetaContent(html: string, name: string) {
  return readMetaContents(html, name)[0] ?? null;
}

function readBlockquoteAbstract(html: string) {
  const match = html.match(
    /<blockquote[^>]*class=["'][^"']*abstract[^"']*["'][^>]*>([\s\S]*?)<\/blockquote>/i
  );

  if (!match?.[1]) {
    return null;
  }

  return stripHtmlTags(match[1].replace(/<span[^>]*class=["']descriptor["'][^>]*>[\s\S]*?<\/span>/i, ""));
}

function readPrimaryCategory(html: string) {
  const subjectMatch = html.match(
    /<span[^>]*class=["'][^"']*primary-subject[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
  );

  if (subjectMatch?.[1]) {
    return stripHtmlTags(subjectMatch[1]);
  }

  const codeMatch = html.match(/\[(cs\.[A-Z]{2}|cs\.[A-Z]{1,3}|stat\.[A-Z]{2}|math\.[A-Z]{2,5})\]/i);
  return codeMatch?.[1] ?? null;
}

async function fetchArxivPaperFromAbsPage(normalizedId: string): Promise<ArxivPaperRecord | null> {
  const sourceUrl = `https://arxiv.org/abs/${normalizedId}`;
  const response = await fetchArxivResponse(sourceUrl);

  if (!response.ok) {
    throw new Error(`arXiv page fetch failed: ${response.status}`);
  }

  const html = await response.text();
  const title =
    readMetaContent(html, "citation_title") ??
    stripHtmlTags(html.match(/<h1[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
  const authors = readMetaContents(html, "citation_author");
  const abstract =
    readMetaContent(html, "citation_abstract") ??
    readBlockquoteAbstract(html) ??
    readMetaContent(html, "description") ??
    "";
  const publishedRaw =
    readMetaContent(html, "citation_date") ??
    html.match(/\[\s*v1\s*\][^<\n]*?(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/i)?.[1] ??
    null;
  const pdfUrl = readMetaContent(html, "citation_pdf_url") ?? `https://arxiv.org/pdf/${normalizedId}.pdf`;
  const primaryCategory =
    readMetaContent(html, "citation_arxiv_primary_category") ?? readPrimaryCategory(html);

  if (!title) {
    return null;
  }

  return {
    source: "arxiv",
    sourcePaperId: normalizedId,
    title,
    abstract: normalizeWhitespace(abstract),
    authors,
    publishedAt: publishedRaw ? new Date(publishedRaw) : null,
    sourceUrl,
    pdfUrl,
    primaryCategory: primaryCategory ? normalizeWhitespace(primaryCategory) : null
  };
}

export function normalizeArxivInput(input: string) {
  const trimmed = input.trim();
  const match = trimmed.match(/(\d{4}\.\d{4,5})(v\d+)?/i);

  if (!match) {
    return null;
  }

  const baseId = match[1];
  const versionSuffix = match[2] ?? "";

  return {
    normalizedId: `${baseId}${versionSuffix}`,
    baseId
  };
}

export async function fetchLatestArxivPapers(options?: {
  maxResults?: number;
  categories?: string[];
}): Promise<ArxivPaperRecord[]> {
  const maxResults = options?.maxResults ?? 20;
  const categories = options?.categories ?? [
    "cs.AI",
    "cs.CL",
    "cs.CV",
    "cs.CR",
    "cs.DB",
    "cs.IR",
    "cs.LG",
    "cs.OS",
    "cs.DC"
  ];

  const categoryQuery = categories.map((category) => `cat:${category}`).join("+OR+");
  const url =
    `https://export.arxiv.org/api/query?search_query=${categoryQuery}` +
    `&sortBy=submittedDate&sortOrder=descending&start=0&max_results=${maxResults}`;

  return fetchArxivFeed(url);
}

export async function fetchArxivPaperById(input: string): Promise<ArxivPaperRecord | null> {
  const normalized = normalizeArxivInput(input);

  if (!normalized) {
    return null;
  }

  const cached = getCachedValue(paperCache, normalized.normalizedId);

  if (cached !== undefined) {
    return cached;
  }

  const isAbsStyleInput =
    /arxiv\.org\/(abs|html)\//i.test(input) || /^https?:\/\/arxiv\.org\//i.test(input);
  const url = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(normalized.normalizedId)}`;
  const attempts: Array<() => Promise<ArxivPaperRecord | null>> = isAbsStyleInput
    ? [
        () => fetchArxivPaperFromAbsPage(normalized.normalizedId),
        async () => {
          const papers = await fetchArxivFeed(url);
          return papers[0] ?? null;
        }
      ]
    : [
        async () => {
          const papers = await fetchArxivFeed(url);
          return papers[0] ?? null;
        },
        () => fetchArxivPaperFromAbsPage(normalized.normalizedId)
      ];

  let lastError: unknown;

  for (const attempt of attempts) {
    try {
      const paper = await attempt();

      if (paper) {
        setCachedValue(paperCache, normalized.normalizedId, paper, PAPER_CACHE_TTL_MS);
        return paper;
      }
    } catch (error) {
      lastError = error;
      // Try the next strategy before surfacing the error.
    }
  }

  if (lastError) {
    throw lastError;
  }

  setCachedValue(paperCache, normalized.normalizedId, null, Math.min(PAPER_CACHE_TTL_MS, 1000 * 60 * 10));
  return null;
}
