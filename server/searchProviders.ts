import fs from 'node:fs';
import type {
  OpenedDocumentSummary,
  SearchAgentMode,
  SearchProviderAttempt,
} from '../src/types/legal';
import {
  extractDomain,
  extractReadableTextFromHtml,
  isOfficialPakistanDomain,
  isSafeHttpUrl,
} from '../src/lib/legalValidation';
import {
  getKnowledgePdfFilePath,
  listKnowledgeDocuments,
  listKnowledgeSources,
} from './knowledgeBaseStore';

export interface ProviderSearchResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  providerId: string;
  isOfficialPakistanSource: boolean;
}

export interface SearchProviderOptions {
  officialOnly: boolean;
  comparative: boolean;
  mode: SearchAgentMode;
}

export interface LegalSearchProvider {
  id: string;
  label: string;
  costTier: 'FREE_TIER' | 'FREE_OPEN_API' | 'LOCAL';
  isConfigured(): boolean;
  search(
    queries: string[],
    options: SearchProviderOptions
  ): Promise<{
    results: ProviderSearchResult[];
    attempt: SearchProviderAttempt;
  }>;
}

const BROWSER_UA =
  'Mozilla/5.0 (compatible; HassanLegalResearchDesk/1.0; +https://pakistancode.gov.pk/)';

/**
 * Free, zero-API-key open reference provider (Wikipedia OpenSearch / Query API)
 * plus optional Legislation.gov.uk open API in Comparative/International mode.
 * Never fabricates results; returns only genuine HTTP 200 search hits.
 */
export class OpenReferenceApiProvider implements LegalSearchProvider {
  id = 'open-reference-api';
  label = 'Open Reference Search API (Wikipedia / UK Legislation Free API)';
  costTier = 'FREE_OPEN_API' as const;

  isConfigured(): boolean {
    return true;
  }

  async search(
    queries: string[],
    options: SearchProviderOptions
  ): Promise<{ results: ProviderSearchResult[]; attempt: SearchProviderAttempt }> {
    if (options.officialOnly) {
      return {
        results: [],
        attempt: {
          providerId: this.id,
          providerLabel: this.label,
          costTier: this.costTier,
          executed: false,
          succeeded: false,
          resultCount: 0,
          note: 'Skipped in Official Sources Only mode (restricted strictly to official .gov.pk portals & uploaded official PDFs).',
        },
      };
    }

    const primaryQuery = (queries[0] || '').trim();
    if (!primaryQuery) {
      return {
        results: [],
        attempt: {
          providerId: this.id,
          providerLabel: this.label,
          costTier: this.costTier,
          executed: false,
          succeeded: false,
          resultCount: 0,
          note: 'No query provided.',
        },
      };
    }

    const results: ProviderSearchResult[] = [];
    const seenUrls = new Set<string>();
    const notes: string[] = [];

    // 1. Wikipedia Free Open JSON API
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        primaryQuery.slice(0, 160)
      )}&srlimit=4&format=json`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': BROWSER_UA },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          query?: {
            search?: Array<{ title?: string; pageid?: number; snippet?: string }>;
          };
        };
        const hits = Array.isArray(data?.query?.search) ? data.query.search : [];
        const queryLower = primaryQuery.toLowerCase();
        const filteredHits = hits.filter((hit) => {
          const t = (hit?.title || '').toLowerCase();
          if (!t) return false;
          // Exclude irrelevant foreign-specific titles in Pakistani domestic queries
          if (!options.comparative && t.includes('in india') && !queryLower.includes('india')) {
            return false;
          }
          return true;
        });

        for (const hit of filteredHits) {
          if (!hit?.title) continue;
          const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
            hit.title.replace(/\s+/g, '_')
          )}`;
          if (!seenUrls.has(pageUrl) && isSafeHttpUrl(pageUrl)) {
            seenUrls.add(pageUrl);
            const cleanSnippet = (hit.snippet || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            results.push({
              title: `${hit.title} — Secondary Background Reference`,
              url: pageUrl,
              domain: 'en.wikipedia.org',
              snippet: cleanSnippet,
              providerId: this.id,
              isOfficialPakistanSource: false,
            });
          }
        }
        notes.push(`Wikipedia API returned ${filteredHits.length} relevant background hit(s).`);
      } else {
        notes.push(`Wikipedia API returned HTTP ${res.status}.`);
      }
    } catch (err) {
      notes.push(
        `Open reference API unavailable (${err instanceof Error ? err.message : 'network error'}).`
      );
    } finally {
      clearTimeout(timer);
    }

    // 2. If Comparative/International mode, also check free UK Legislation Atom/Feed if reachable
    if (options.comparative) {
      const legController = new AbortController();
      const legTimer = setTimeout(() => legController.abort(), 5000);
      try {
        const legUrl = `https://www.legislation.gov.uk/search?title=${encodeURIComponent(
          primaryQuery.slice(0, 80)
        )}`;
        const legRes = await fetch(legUrl, {
          signal: legController.signal,
          headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' },
        });
        if (legRes.ok) {
          const html = (await legRes.text()).slice(0, 24000);
          const { title, excerpt } = extractReadableTextFromHtml(html);
          if (!seenUrls.has(legUrl)) {
            seenUrls.add(legUrl);
            results.push({
              title: title || 'UK Legislation Official Search',
              url: legUrl,
              domain: 'legislation.gov.uk',
              snippet: excerpt.slice(0, 240),
              providerId: this.id,
              isOfficialPakistanSource: false,
            });
          }
          notes.push('legislation.gov.uk returned HTTP 200.');
        } else {
          notes.push(`legislation.gov.uk returned HTTP ${legRes.status}.`);
        }
      } catch {
        notes.push('legislation.gov.uk could not be reached.');
      } finally {
        clearTimeout(legTimer);
      }
    }

    return {
      results,
      attempt: {
        providerId: this.id,
        providerLabel: this.label,
        costTier: this.costTier,
        executed: true,
        succeeded: results.length > 0,
        resultCount: results.length,
        note: notes.join(' ') || 'Executed open reference search.',
      },
    };
  }
}

/**
 * Extensible free adapter for a self-hosted SearXNG JSON search engine instance
 * (configured via optional SEARXNG_BASE_URL environment variable — zero paid APIs).
 */
export class OptionalSearxngProvider implements LegalSearchProvider {
  id = 'searxng-free-instance';
  label = 'Self-Hosted SearXNG Free Search Provider';
  costTier = 'FREE_OPEN_API' as const;

  isConfigured(): boolean {
    const base = (process.env.SEARXNG_BASE_URL || '').trim();
    return Boolean(base && isSafeHttpUrl(base));
  }

  async search(
    queries: string[],
    options: SearchProviderOptions
  ): Promise<{ results: ProviderSearchResult[]; attempt: SearchProviderAttempt }> {
    const base = (process.env.SEARXNG_BASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !isSafeHttpUrl(base)) {
      return {
        results: [],
        attempt: {
          providerId: this.id,
          providerLabel: this.label,
          costTier: this.costTier,
          executed: false,
          succeeded: false,
          resultCount: 0,
          note: 'Not configured (optional SEARXNG_BASE_URL environment secret not set).',
        },
      };
    }

    const q = (queries[0] || '').trim();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const target = `${base}/search?q=${encodeURIComponent(q)}&format=json`;
      const res = await fetch(target, {
        signal: controller.signal,
        headers: { 'User-Agent': BROWSER_UA },
      });
      if (!res.ok) {
        return {
          results: [],
          attempt: {
            providerId: this.id,
            providerLabel: this.label,
            costTier: this.costTier,
            executed: true,
            succeeded: false,
            resultCount: 0,
            note: `SearXNG endpoint returned HTTP ${res.status}.`,
          },
        };
      }
      const data = (await res.json()) as {
        results?: Array<{ title?: string; url?: string; content?: string }>;
      };
      const rawResults = Array.isArray(data?.results) ? data.results : [];
      const mapped: ProviderSearchResult[] = [];
      for (const item of rawResults) {
        if (!item?.url || !isSafeHttpUrl(item.url)) continue;
        const isOfficial = isOfficialPakistanDomain(item.url);
        if (options.officialOnly && !isOfficial) continue;
        mapped.push({
          title: (item.title || extractDomain(item.url)).trim(),
          url: item.url.trim(),
          domain: extractDomain(item.url),
          snippet: (item.content || '').trim().slice(0, 320),
          providerId: this.id,
          isOfficialPakistanSource: isOfficial,
        });
        if (mapped.length >= 8) break;
      }

      return {
        results: mapped,
        attempt: {
          providerId: this.id,
          providerLabel: this.label,
          costTier: this.costTier,
          executed: true,
          succeeded: mapped.length > 0,
          resultCount: mapped.length,
          note: `SearXNG returned ${mapped.length} filtered result(s).`,
        },
      };
    } catch (err) {
      return {
        results: [],
        attempt: {
          providerId: this.id,
          providerLabel: this.label,
          costTier: this.costTier,
          executed: true,
          succeeded: false,
          resultCount: 0,
          note: `SearXNG fetch failed (${err instanceof Error ? err.message : 'network error'}).`,
        },
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Local Legal Knowledge Base directory & uploaded PDF catalog provider.
 */
export class KnowledgeBaseCatalogProvider implements LegalSearchProvider {
  id = 'local-knowledge-base';
  label = 'Legal Knowledge Base (Official Directory & Uploaded PDFs)';
  costTier = 'LOCAL' as const;

  isConfigured(): boolean {
    return true;
  }

  async search(
    queries: string[]
  ): Promise<{ results: ProviderSearchResult[]; attempt: SearchProviderAttempt }> {
    const combinedTokens = queries
      .join(' ')
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    const sources = listKnowledgeSources();
    const docs = listKnowledgeDocuments();

    const matchedSources = sources.filter((src) => {
      if (combinedTokens.length === 0) return true;
      const hay = `${src.title} ${src.institution} ${src.jurisdiction} ${src.sourceCategory} ${src.notes}`.toLowerCase();
      return combinedTokens.some((tok) => hay.includes(tok));
    });

    const targetSources = matchedSources.length > 0 ? matchedSources.slice(0, 4) : sources.slice(0, 3);
    const results: ProviderSearchResult[] = targetSources.map((src) => ({
      title: `${src.title} (${src.institution})`,
      url: src.url,
      domain: extractDomain(src.url),
      snippet: `[${src.verificationStatus} · ${src.amendmentStatus}] ${src.notes}`.slice(0, 260),
      providerId: this.id,
      isOfficialPakistanSource: isOfficialPakistanDomain(src.url),
    }));

    return {
      results,
      attempt: {
        providerId: this.id,
        providerLabel: this.label,
        costTier: this.costTier,
        executed: true,
        succeeded: results.length > 0 || docs.length > 0,
        resultCount: results.length,
        note: `Matched ${results.length} Knowledge Base source record(s) and found ${docs.length} uploaded PDF document(s).`,
      },
    };
  }
}

/**
 * SSRF-safe server-side webpage & PDF reader.
 * Strictly validates public http(s) URLs and never fakes inaccessible sites.
 */
export async function readAccessibleUrlContent(rawUrl: string): Promise<OpenedDocumentSummary> {
  const url = rawUrl.trim();
  const domain = extractDomain(url);
  if (!isSafeHttpUrl(url)) {
    return {
      url,
      title: domain || 'Invalid URL',
      domain,
      accessible: false,
      httpStatus: null,
      contentType: '',
      isPdf: false,
      excerpt: '',
      note: 'Blocked by SSRF safety filter (must be a public http/https URL).',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);

  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/pdf,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    });

    if (!isSafeHttpUrl(response.url || url)) {
      return {
        url,
        title: domain,
        domain,
        accessible: false,
        httpStatus: response.status,
        contentType: '',
        isPdf: false,
        excerpt: '',
        note: 'Redirect target blocked by SSRF safety filter.',
      };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const isPdf = contentType.includes('pdf') || url.toLowerCase().endsWith('.pdf');

    if (!response.ok) {
      return {
        url,
        title: domain,
        domain,
        accessible: false,
        httpStatus: response.status,
        contentType,
        isPdf,
        excerpt: '',
        note: `Host denied or failed access (HTTP ${response.status}).`,
      };
    }

    if (isPdf) {
      const arrayBuf = await response.arrayBuffer();
      const buf = Buffer.from(arrayBuf.slice(0, 1024 * 1024)); // Cap read to 1 MB
      const hasPdfHeader = buf.subarray(0, 5).toString('ascii') === '%PDF-';
      const asciiView = buf.toString('latin1');
      const pageMatches = asciiView.match(/\/Type\s*\/Page\b/g);
      const estimatedPages = pageMatches ? pageMatches.length : null;
      return {
        url,
        title: `PDF Document (${domain})`,
        domain,
        accessible: true,
        httpStatus: response.status,
        contentType: contentType || 'application/pdf',
        isPdf: true,
        excerpt: hasPdfHeader
          ? `Valid PDF binary downloaded (${buf.length.toLocaleString()} bytes inspected${
              estimatedPages ? `, ~${estimatedPages} page object(s)` : ''
            }). Inspect full PDF directly in browser or upload to Knowledge Base for full analysis.`
          : `Resource responded with HTTP ${response.status} (${buf.length} bytes) without standard %PDF- header.`,
        note: `Accessible PDF retrieved (HTTP ${response.status}).`,
      };
    }

    const html = (await response.text()).slice(0, 65536);
    const { title, excerpt } = extractReadableTextFromHtml(html);
    return {
      url,
      title: title || domain,
      domain,
      accessible: true,
      httpStatus: response.status,
      contentType: contentType || 'text/html',
      isPdf: false,
      excerpt,
      note: `Webpage read cleanly (HTTP ${response.status}).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network failure';
    return {
      url,
      title: domain || 'Unreachable Host',
      domain,
      accessible: false,
      httpStatus: null,
      contentType: '',
      isPdf: url.toLowerCase().endsWith('.pdf'),
      excerpt: '',
      note: `Could not open URL from server (${msg}).`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getReadableUploadedKbPdfs(maxDocs = 2, maxBytesEach = 3 * 1024 * 1024) {
  const docs = listKnowledgeDocuments();
  const attached: Array<{
    id: string;
    title: string;
    version: string;
    authenticityStatus: typeof docs[number]['authenticityStatus'];
    amendmentStatus: typeof docs[number]['amendmentStatus'];
    base64Data: string;
  }> = [];

  for (const doc of docs) {
    if (attached.length >= maxDocs) break;
    const found = getKnowledgePdfFilePath(doc.id);
    if (!found) continue;
    try {
      const stat = fs.statSync(found.filePath);
      if (stat.size > maxBytesEach) continue;
      const buf = fs.readFileSync(found.filePath);
      attached.push({
        id: doc.id,
        title: doc.legislationTitle,
        version: doc.version,
        authenticityStatus: doc.authenticityStatus,
        amendmentStatus: doc.amendmentStatus,
        base64Data: buf.toString('base64'),
      });
    } catch {
      // Skip unreadable file safely
    }
  }

  return attached;
}
