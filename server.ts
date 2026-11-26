import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import {
  generateUrduExplanationForReport,
  runLegalChat,
  runLegalResearch,
  runMapsGrounding,
  verifyOfficialUrl,
} from './server/legalService';
import {
  runHassanSearchAgent,
  runSearchAgentFollowUp,
} from './server/searchAgentService';
import {
  createKnowledgeSource,
  deleteKnowledgeDocument,
  deleteKnowledgeSource,
  getKnowledgeBaseStorageInfo,
  getKnowledgePdfFilePath,
  listKnowledgeDocuments,
  listKnowledgeSources,
  markSourceVerificationCheck,
  saveKnowledgePdfDocument,
  updateKnowledgeDocumentMetadata,
  updateKnowledgeSource,
} from './server/knowledgeBaseStore';
import {
  isSafeHttpUrl,
  validateChatRequest,
  validateMapsQueryRequest,
  validateResearchRequest,
  validateSearchAgentRequest,
} from './src/lib/legalValidation';
import type {
  KnowledgePdfUploadInput,
  KnowledgeSourceInput,
  LegalChatRequest,
  LegalResearchRequest,
  MapsGroundingRequest,
  SearchAgentFollowUpTurn,
  SearchAgentReport,
  SearchAgentRequest,
  StructuredLegalReport,
} from './src/types/legal';

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      jurisdiction: 'Pakistan — Punjab District Judiciary',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Direct official URL verification endpoint (SSRF-safe allowlist)
  app.post('/api/verify-url', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || !isSafeHttpUrl(rawUrl)) {
      res.status(400).json({
        error: 'Please enter a valid public http(s) URL.',
      });
      return;
    }

    try {
      const result = await verifyOfficialUrl(rawUrl);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'URL verification failed.';
      res.status(500).json({ error: message });
    }
  });

  // Main server-side AI Legal Research endpoint
  app.post('/api/research', async (req, res) => {
    const body = req.body as Partial<LegalResearchRequest>;

    const normalizedRequest: LegalResearchRequest = {
      moduleId: body.moduleId || 'legal_research',
      matterTitle: typeof body.matterTitle === 'string' ? body.matterTitle : '',
      forum:
        body.forum ||
        'Punjab District Judiciary — Sessions / ASJ Court',
      offenceSections: typeof body.offenceSections === 'string' ? body.offenceSections : '',
      factsAndContext: typeof body.factsAndContext === 'string' ? body.factsAndContext : '',
      specificQuestions: typeof body.specificQuestions === 'string' ? body.specificQuestions : '',
      citationOrUrlToVerify:
        typeof body.citationOrUrlToVerify === 'string' ? body.citationOrUrlToVerify : undefined,
      draftingReliefType:
        typeof body.draftingReliefType === 'string' ? body.draftingReliefType : undefined,
      includeUrdu: Boolean(body.includeUrdu),
    };

    const validation = validateResearchRequest(normalizedRequest);
    if (!validation.valid) {
      res.status(400).json({
        error: validation.errors.join(' '),
        errors: validation.errors,
      });
      return;
    }

    try {
      const report = await runLegalResearch(normalizedRequest);
      res.json(report);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error running legal research.';
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets to run live legal research.',
        });
        return;
      }

      const lower = message.toLowerCase();
      if (lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('403')) {
        res.status(403).json({
          error:
            'Gemini API key was rejected (403 / invalid key). Please verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error:
            'Gemini API rate limit or quota reached (429). Please retry shortly or check quota in Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
        res.status(503).json({
          error:
            'The Gemini service is temporarily experiencing high demand (503). Please retry your research request in a few moments.',
        });
        return;
      }

      console.error('Legal research API error:', err);
      res.status(500).json({
        error: 'Legal research request failed due to an upstream service error. Please retry shortly.',
      });
    }
  });

  // On-demand Urdu explanation for an already generated report
  app.post('/api/urdu-explanation', async (req, res) => {
    const report = req.body?.report as Partial<StructuredLegalReport> | undefined;
    if (
      !report ||
      typeof report.matterTitle !== 'string' ||
      typeof report.aiLegalAnalysis !== 'string' ||
      !report.aiLegalAnalysis.trim()
    ) {
      res.status(400).json({ error: 'Valid structured report data is required to generate Urdu explanation.' });
      return;
    }

    try {
      const urduExplanation = await generateUrduExplanationForReport(
        report as StructuredLegalReport
      );
      res.json({ urduExplanation });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }
      const lower = message.toLowerCase();
      if (lower.includes('429') || lower.includes('resource_exhausted')) {
        res.status(429).json({
          error: 'Gemini API rate limit or quota reached (429). Please retry shortly.',
        });
        return;
      }
      if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
        res.status(503).json({
          error: 'Gemini service is temporarily experiencing high demand (503). Please retry shortly.',
        });
        return;
      }
      console.error('Urdu explanation API error:', err);
      res.status(500).json({ error: 'Failed to generate Urdu explanation.' });
    }
  });

  // Multi-turn Gemini Legal Assistant Chat endpoint (with optional Google Search grounding)
  app.post('/api/chat', async (req, res) => {
    const body = req.body as Partial<LegalChatRequest>;
    const normalized: LegalChatRequest = {
      message: typeof body.message === 'string' ? body.message : '',
      history: Array.isArray(body.history) ? body.history : [],
      model:
        body.model === 'gemini-3.1-flash-lite'
          ? 'gemini-3.1-flash-lite'
          : 'gemini-4-hydrogen',
      useGoogleSearch: Boolean(body.useGoogleSearch),
      includeUrdu: Boolean(body.includeUrdu),
      activeMatterContext:
        typeof body.activeMatterContext === 'string' ? body.activeMatterContext : undefined,
    };

    const validation = validateChatRequest(normalized);
    if (!validation.valid) {
      res.status(400).json({ error: validation.errors.join(' '), errors: validation.errors });
      return;
    }

    try {
      const result = await runLegalChat(normalized);
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Chat request failed.';
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
        });
        return;
      }
      const lower = message.toLowerCase();
      if (lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('403')) {
        res.status(403).json({
          error: 'Gemini API key was rejected (403 / invalid key). Verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error: 'Gemini API rate limit or quota reached (429). Please retry shortly.',
        });
        return;
      }
      if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
        res.status(503).json({
          error: 'Gemini service is temporarily experiencing high demand (503). Please retry shortly.',
        });
        return;
      }
      console.error('Legal chat API error:', err);
      res.status(500).json({ error: 'Legal assistant chat failed due to an upstream error.' });
    }
  });

  // Google Maps Grounding endpoint (Punjab courts, police stations, PFSA, legal offices)
  app.post('/api/maps-grounding', async (req, res) => {
    const body = req.body as Partial<MapsGroundingRequest>;
    const normalized: MapsGroundingRequest = {
      query: typeof body.query === 'string' ? body.query : '',
      latitude: typeof body.latitude === 'number' ? body.latitude : undefined,
      longitude: typeof body.longitude === 'number' ? body.longitude : undefined,
      locationLabel: typeof body.locationLabel === 'string' ? body.locationLabel : undefined,
    };

    const validation = validateMapsQueryRequest(normalized);
    if (!validation.valid) {
      res.status(400).json({ error: validation.errors.join(' '), errors: validation.errors });
      return;
    }

    try {
      const result = await runMapsGrounding(normalized);
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Google Maps grounding failed.';
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
        });
        return;
      }
      const lower = message.toLowerCase();
      if (lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('403')) {
        res.status(403).json({
          error: 'Gemini API key was rejected (403 / invalid key). Verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error: 'Gemini Google Maps grounding rate limit or quota reached (429). Please retry shortly.',
        });
        return;
      }
      if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
        res.status(503).json({
          error: 'Gemini service is temporarily experiencing high demand (503). Please retry shortly.',
        });
        return;
      }
      console.error('Maps grounding API error:', err);
      res.status(500).json({ error: 'Google Maps grounding request failed. Please retry shortly.' });
    }
  });

  // HASSAN'S AI SEARCH AGENT endpoints
  app.post('/api/search-agent', async (req, res) => {
    const body = req.body as Partial<SearchAgentRequest>;
    const normalized: SearchAgentRequest = {
      question: typeof body.question === 'string' ? body.question : '',
      jurisdiction:
        body.jurisdiction || 'Pakistan — Punjab District Judiciary & LHC',
      mode: body.mode || 'Deep Legal Research',
      targetUrls: Array.isArray(body.targetUrls)
        ? body.targetUrls.filter((u): u is string => typeof u === 'string')
        : [],
      includeUploadedKbPdfs: Boolean(body.includeUploadedKbPdfs),
      includeUrdu: Boolean(body.includeUrdu),
    };

    const validation = validateSearchAgentRequest(normalized);
    if (!validation.valid) {
      res.status(400).json({ error: validation.errors.join(' '), errors: validation.errors });
      return;
    }

    try {
      const report = await runHassanSearchAgent(normalized);
      res.json(report);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Search agent failed.';
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
        });
        return;
      }
      const lower = message.toLowerCase();
      if (lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('403')) {
        res.status(403).json({
          error: 'Gemini API key was rejected (403 / invalid key). Verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error: 'Gemini free-tier quota or rate limit reached (429). Please retry shortly.',
        });
        return;
      }
      console.error('Search Agent API error:', err);
      res.status(500).json({ error: 'Search Agent request failed due to an upstream error. Please retry shortly.' });
    }
  });

  app.post('/api/search-agent/followup', async (req, res) => {
    const report = req.body?.report as Partial<SearchAgentReport> | undefined;
    const history = Array.isArray(req.body?.history)
      ? (req.body.history as SearchAgentFollowUpTurn[])
      : [];
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';

    if (!report || typeof report.question !== 'string' || !question) {
      res.status(400).json({ error: 'Active Search Agent report and follow-up question are required.' });
      return;
    }

    try {
      const result = await runSearchAgentFollowUp({
        report: report as SearchAgentReport,
        history,
        question,
      });
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Follow-up failed.';
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }
      const lower = message.toLowerCase();
      if (lower.includes('429') || lower.includes('resource_exhausted')) {
        res.status(429).json({ error: 'Gemini rate limit reached (429). Please retry shortly.' });
        return;
      }
      console.error('Search Agent follow-up error:', err);
      res.status(500).json({ error: 'Search Agent follow-up failed. Please retry shortly.' });
    }
  });

  // Legal Knowledge Base & Official Sources API
  app.get('/api/knowledge-base', (_req, res) => {
    res.json({
      sources: listKnowledgeSources(),
      documents: listKnowledgeDocuments(),
      storage: getKnowledgeBaseStorageInfo(),
    });
  });

  app.post('/api/knowledge-base/sources', (req, res) => {
    const result = createKnowledgeSource(req.body as KnowledgeSourceInput);
    if (result.errors) {
      res.status(400).json({ error: result.errors.join(' '), errors: result.errors });
      return;
    }
    res.status(201).json(result.source);
  });

  app.put('/api/knowledge-base/sources/:id', (req, res) => {
    const result = updateKnowledgeSource(req.params.id, req.body as KnowledgeSourceInput);
    if (result.notFound) {
      res.status(404).json({ error: 'Source record not found.' });
      return;
    }
    if (result.errors) {
      res.status(400).json({ error: result.errors.join(' '), errors: result.errors });
      return;
    }
    res.json(result.source);
  });

  app.delete('/api/knowledge-base/sources/:id', (req, res) => {
    const deleted = deleteKnowledgeSource(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Source record not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/knowledge-base/sources/:id/verify', async (req, res) => {
    const sources = listKnowledgeSources();
    const target = sources.find((s) => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Source record not found.' });
      return;
    }
    try {
      const urlCheck = await verifyOfficialUrl(target.url);
      const updated = markSourceVerificationCheck(target.id, urlCheck);
      res.json({ source: updated, urlCheck });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Verification check failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post(
    '/api/knowledge-base/documents',
    express.json({ limit: '20mb' }),
    (req, res) => {
      const result = saveKnowledgePdfDocument(req.body as KnowledgePdfUploadInput);
      if (result.errors) {
        res.status(400).json({ error: result.errors.join(' '), errors: result.errors });
        return;
      }
      res.status(201).json(result.document);
    }
  );

  app.patch('/api/knowledge-base/documents/:id', (req, res) => {
    const result = updateKnowledgeDocumentMetadata(req.params.id, req.body || {});
    if (result.notFound) {
      res.status(404).json({ error: 'Document record not found.' });
      return;
    }
    if (result.errors) {
      res.status(400).json({ error: result.errors.join(' '), errors: result.errors });
      return;
    }
    res.json(result.document);
  });

  app.delete('/api/knowledge-base/documents/:id', (req, res) => {
    const deleted = deleteKnowledgeDocument(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Document record not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.get('/api/knowledge-base/documents/:id/file', (req, res) => {
    const found = getKnowledgePdfFilePath(req.params.id);
    if (!found) {
      res.status(404).json({ error: 'PDF file not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${found.fileName}"`);
    res.sendFile(found.filePath);
  });

  // Dev vs Production frontend serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hassan's AI Legal Research Desk listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
