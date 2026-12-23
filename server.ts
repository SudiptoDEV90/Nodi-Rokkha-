import './server/loadEnv.ts';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { optionalAuth, requireAdmin, requireAuth, type AuthenticatedRequest } from './server/auth.ts';
import { generateErosionEarlyWarning, queryObservatoryInsights } from './server/gemini.ts';
import { translateBatchSchema, translateTextsToBangla } from './server/translate.ts';
import { dispatchSmsAlerts, isSmsGatewayConfigured } from './server/sms.ts';
import {
  getAutoSmsStatus,
  isAutoSmsEnabled,
  processAutoSmsForZones,
  saveApprovedDirectory,
} from './server/autoSms.ts';
import { createPaymentSession, verifyAndSignPayment } from './server/payments.ts';
import {
  checkUploadRateLimit,
  resolveSafeRiverConditionImage,
  resolveSafeUploadedImage,
  saveUploadedRiverConditionImage,
  saveUploadedSituationImage,
} from './server/uploads.ts';
import {
  autoSmsRecipientsSchema,
  communitySuggestionSchema,
  corsAllowListMiddleware,
  createPaymentSessionSchema,
  enforceRateLimit,
  generateAlertSchema,
  getClientIp,
  imageUploadSchema,
  logSecurityEvent,
  modelRunCsvSchema,
  modelScoreCellSchema,
  modelSyncSchema,
  observatoryAskSchema,
  RateLimiter,
  securityHeadersMiddleware,
  smsDispatchSchema,
  stripControlChars,
  verifyPaymentSchema,
} from './server/security.ts';
import {
  fetchEarthEngineCorridorCells,
  getEarthEngineStatus,
  getSyncIntervalHours,
  isEarthEngineConfigured,
} from './server/earthEngine.ts';
import {
  getActiveBundle,
  getLatestModelResult,
  parseGeeExportCsv,
  scoreOneCell,
  setLatestModelResult,
  trainAndRunModel,
} from './server/erosionModel.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Hide Express fingerprint & trust single reverse proxy (Cloud Run) for accurate req.ip / HTTPS
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global security headers & explicit CORS allow-list
  app.use(securityHeadersMiddleware);
  app.use('/api', corsAllowListMiddleware);

  // Baseline rate limiter for all /api routes (120 req/min per IP)
  const apiGlobalLimiter = new RateLimiter(60 * 1000, 120, 5000);
  const publicAiLimiter = new RateLimiter(15 * 60 * 1000, 12, 4000);
  const adminAiLimiter = new RateLimiter(15 * 60 * 1000, 20, 1000);
  const smsDispatchLimiter = new RateLimiter(15 * 60 * 1000, 10, 1000);
  const paymentLimiter = new RateLimiter(15 * 60 * 1000, 20, 4000);
  const suggestionLimiter = new RateLimiter(60 * 60 * 1000, 5, 5000);
  const modelSyncLimiter = new RateLimiter(15 * 60 * 1000, 10, 500);
  const translateLimiter = new RateLimiter(60 * 1000, 60, 4000);

  app.use('/api', enforceRateLimit(apiGlobalLimiter, getClientIp, 'Rate limit exceeded.'));

  // Default tight JSON body limit (image upload, CSV model runs opt into larger limits; suggestions opts into 16kb)
  app.use((req, res, next) => {
    if (
      req.path === '/api/contact/upload-image' ||
      req.path === '/api/river-conditions/upload-image' ||
      req.path === '/api/suggestions' ||
      req.path === '/api/model/run-csv'
    ) {
      next();
      return;
    }
    express.json({ limit: '256kb' })(req, res, next);
  });

  // Health check (minimal non-sensitive metadata)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      smsGatewayConfigured: isSmsGatewayConfigured(),
      autoSmsEnabled: isAutoSmsEnabled(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Public observatory AI Q&A endpoint (rate-limited + strict Zod schema)
  app.post(
    '/api/ai/observatory-ask',
    enforceRateLimit(
      publicAiLimiter,
      getClientIp,
      'Too many AI questions from your network. Please wait a few minutes.',
    ),
    async (req, res) => {
      const parsed = observatoryAskSchema.safeParse(req.body);
      if (!parsed.success) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          reason: 'Invalid observatory-ask payload',
        });
        res.status(400).json({ error: 'Please enter a valid question (3-500 characters).' });
        return;
      }

      try {
        logSecurityEvent('ai_request', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
        });
        const result = await queryObservatoryInsights(parsed.data.question, parsed.data.zones);
        res.json(result);
      } catch {
        logSecurityEvent('api_error', {
          severity: 'error',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          reason: 'Observatory AI request failed',
        });
        res.status(502).json({ error: 'Unable to process AI inquiry right now.' });
      }
    },
  );

  // Admin: Generate LLM early warning Bangla SMS & IVR alert from river telemetry
  app.post(
    '/api/ai/generate-alert',
    requireAuth,
    requireAdmin,
    enforceRateLimit(
      adminAiLimiter,
      (req) => `ai-admin:${(req as AuthenticatedRequest).user?.uid || getClientIp(req)}`,
      'Too many alert generations. Please wait before generating another.',
    ),
    async (req: AuthenticatedRequest, res) => {
      const parsed = generateAlertSchema.safeParse(req.body);
      if (!parsed.success) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: 'Invalid generate-alert payload',
        });
        res.status(400).json({ error: 'Invalid zone telemetry payload.' });
        return;
      }

      try {
        logSecurityEvent('ai_request', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
        });
        const result = await generateErosionEarlyWarning(parsed.data);
        res.json(result);
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Alert generation failed';
        logSecurityEvent('api_error', {
          severity: 'error',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: rawMsg,
        });
        const userMsg = /timed out/i.test(rawMsg)
          ? 'The AI alert generator timed out. Please click "Analyze Risk & Draft Bangla SMS" again.'
          : /GEMINI_API_KEY|API_KEY_INVALID|PERMISSION_DENIED|403/i.test(rawMsg)
            ? 'Gemini API key issue detected. Please check GEMINI_API_KEY in Settings > Secrets.'
            : /RESOURCE_EXHAUSTED|429/i.test(rawMsg)
              ? 'AI quota limit reached right now. Please wait a moment and try again.'
              : 'Failed to generate early warning alert.';
        res.status(502).json({ error: userMsg });
      }
    },
  );

  // Admin: Dispatch SMS alerts to verified resident phone numbers
  app.post(
    '/api/sms/dispatch',
    requireAuth,
    requireAdmin,
    enforceRateLimit(
      smsDispatchLimiter,
      (req) => `sms:${(req as AuthenticatedRequest).user?.uid || getClientIp(req)}`,
      'SMS dispatch rate limit reached. Please wait before broadcasting again.',
    ),
    async (req: AuthenticatedRequest, res) => {
      const parsed = smsDispatchSchema.safeParse(req.body);
      if (!parsed.success) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: 'Invalid sms dispatch payload',
        });
        res.status(400).json({ error: 'Invalid SMS dispatch request.' });
        return;
      }

      try {
        const summary = await dispatchSmsAlerts(parsed.data.recipients, parsed.data.banglaMessage);
        logSecurityEvent('sms_dispatch', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          meta: {
            deliveryMode: summary.deliveryMode,
            totalTargeted: summary.totalTargeted,
            deliveredCount: summary.deliveredCount,
            failedCount: summary.failedCount,
          },
        });
        res.json(summary);
      } catch {
        logSecurityEvent('api_error', {
          severity: 'error',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: 'SMS dispatch failed',
        });
        res.status(502).json({ error: 'SMS dispatch failed.' });
      }
    },
  );

  // Admin: Sync approved residents so background model runs can send auto-SMS while admin is offline
  app.post(
    '/api/sms/auto-recipients',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res) => {
      const parsed = autoSmsRecipientsSchema.safeParse(req.body);
      if (!parsed.success) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: 'Invalid auto-recipients sync payload',
        });
        res.status(400).json({ error: 'Invalid approved resident directory payload.' });
        return;
      }

      try {
        const synced = saveApprovedDirectory(parsed.data.residents);
        const latest = getLatestModelResult();
        if (latest && latest.zones.length > 0 && synced.syncedRecipientCount > 0) {
          void processAutoSmsForZones(latest.zones).catch(() => {});
        }
        res.json(synced);
      } catch {
        res.status(500).json({ error: 'Could not save approved SMS directory.' });
      }
    },
  );

  // Admin: Inspect automatic critical-site SMS status & 48h cooldown timers (no raw phone numbers exposed)
  app.get(
    '/api/sms/auto-status',
    requireAuth,
    requireAdmin,
    (_req: AuthenticatedRequest, res) => {
      res.json(getAutoSmsStatus());
    },
  );

  // Public or Authenticated Donor: Create secure payment session (no login required)
  app.post(
    '/api/payments/create-session',
    optionalAuth,
    enforceRateLimit(
      paymentLimiter,
      (req) => `pay:${(req as AuthenticatedRequest).user?.uid || getClientIp(req)}`,
      'Too many payment attempts. Please try again shortly.',
    ),
    (req: AuthenticatedRequest, res) => {
      const donorUid = req.user?.uid || 'guest';
      const parsed = createPaymentSessionSchema.safeParse(req.body);
      if (!parsed.success) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: donorUid,
          reason: 'Invalid create-session payload',
        });
        res.status(400).json({ error: 'Invalid donation request parameters.' });
        return;
      }

      try {
        const session = createPaymentSession({
          donorUid,
          amountBdt: Math.round(parsed.data.amountBdt),
          paymentMethod: parsed.data.paymentMethod,
          purposeCategory: parsed.data.purposeCategory,
          targetDistrict: parsed.data.targetDistrict,
        });
        logSecurityEvent('payment_event', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: donorUid,
          meta: { action: 'session_created', amountBdt: Math.round(parsed.data.amountBdt) },
        });
        res.json(session);
      } catch {
        logSecurityEvent('api_error', {
          severity: 'error',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: donorUid,
          reason: 'Payment session creation error',
        });
        res.status(500).json({ error: 'Could not initiate payment.' });
      }
    },
  );

  // Public or Authenticated Donor: Verify & sign donation receipt (no login required)
  app.post(
    '/api/payments/verify',
    optionalAuth,
    enforceRateLimit(
      paymentLimiter,
      (req) => `pay-verify:${(req as AuthenticatedRequest).user?.uid || getClientIp(req)}`,
      'Too many payment verification attempts. Please wait.',
    ),
    (req: AuthenticatedRequest, res) => {
      const donorUid = req.user?.uid || 'guest';
      const parsed = verifyPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: donorUid,
          reason: 'Invalid payment verification payload',
        });
        res.status(400).json({ error: 'Invalid payment verification payload.' });
        return;
      }

      try {
        const verified = verifyAndSignPayment({
          sessionId: parsed.data.sessionId,
          challengeToken: parsed.data.challengeToken,
          donorUid,
          walletOrLastFour: parsed.data.walletOrLastFour,
        });
        logSecurityEvent('payment_event', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: donorUid,
          meta: { action: 'session_verified', receiptRef: verified.receiptRef },
        });
        res.json(verified);
      } catch {
        logSecurityEvent('payment_event', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: donorUid,
          reason: 'Payment verification rejected',
        });
        res.status(400).json({ error: 'Payment verification failed.' });
      }
    },
  );

  // Public (No Login Required): Upload compressed riverbank situation photo (max 2 MB)
  app.post(
    '/api/contact/upload-image',
    express.json({ limit: '4mb' }),
    (req, res) => {
      const ipKey = `contact:${getClientIp(req)}`;
      if (!checkUploadRateLimit(ipKey)) {
        logSecurityEvent('rate_limit_exceeded', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          reason: 'Contact image upload rate limit exceeded',
        });
        res.status(429).json({ error: 'Too many image uploads. Please try again shortly.' });
        return;
      }

      const parsed = imageUploadSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid or oversized image payload.' });
        return;
      }

      try {
        const saved = saveUploadedSituationImage(parsed.data.imageData);
        logSecurityEvent('upload_event', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          meta: { mime: saved.mime, sizeBytes: saved.sizeBytes },
        });
        res.json(saved);
      } catch {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          reason: 'Contact image failed verification',
        });
        res.status(400).json({ error: 'Only valid JPG, PNG, or WebP images under 2 MB are allowed.' });
      }
    },
  );

  // Serve uploaded riverbank situation photo safely
  app.get('/api/contact/images/:filename', (req, res) => {
    const resolved = resolveSafeUploadedImage(req.params.filename);
    if (!resolved) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Content-Type', resolved.mime);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(resolved.filePath);
  });

  // Registered Verified Users Only: Upload River Condition post photo (max 2 MB)
  app.post(
    '/api/river-conditions/upload-image',
    express.json({ limit: '4mb' }),
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const rateKey = `rc:${req.user?.uid || getClientIp(req)}`;
      if (!checkUploadRateLimit(rateKey)) {
        logSecurityEvent('rate_limit_exceeded', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: 'River condition upload rate limit exceeded',
        });
        res.status(429).json({ error: 'Upload limit reached. Please try again shortly.' });
        return;
      }

      const parsed = imageUploadSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid or oversized image payload.' });
        return;
      }

      try {
        const saved = saveUploadedRiverConditionImage(parsed.data.imageData);
        logSecurityEvent('upload_event', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          meta: { mime: saved.mime, sizeBytes: saved.sizeBytes },
        });
        res.json(saved);
      } catch {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: 'River condition image failed verification',
        });
        res.status(400).json({ error: 'Only valid JPG, PNG, or WebP images under 2 MB are allowed.' });
      }
    },
  );

  // Serve uploaded River Condition photo safely
  app.get('/api/river-conditions/images/:filename', (req, res) => {
    const resolved = resolveSafeRiverConditionImage(req.params.filename);
    if (!resolved) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Content-Type', resolved.mime);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved.filePath);
  });

  // Public (No Login Required): Validate, sanitize & rate-limit community prevention suggestions
  app.post(
    '/api/suggestions',
    express.json({ limit: '16kb' }),
    enforceRateLimit(
      suggestionLimiter,
      getClientIp,
      'You have reached the hourly limit of 5 suggestions. Please try again later.',
    ),
    (req, res) => {
      const parsed = communitySuggestionSchema.safeParse(req.body);
      if (!parsed.success) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          reason: 'Invalid community suggestion payload',
        });
        res.status(400).json({
          error: 'Please share an idea between 20 and 1000 characters (optional name max 100, location max 120).',
        });
        return;
      }

      if (parsed.data.website.trim().length > 0) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          reason: 'Honeypot triggered',
        });
        res.json({ ignored: true });
        return;
      }

      const cleanName = stripControlChars(parsed.data.name).slice(0, 100);
      const cleanLocation = stripControlChars(parsed.data.location).slice(0, 120);
      const cleanIdea = stripControlChars(parsed.data.idea).slice(0, 1000);

      if (cleanIdea.length < 20) {
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          reason: 'Sanitized suggestion idea too short',
        });
        res.status(400).json({
          error: 'Please share an idea between 20 and 1000 characters.',
        });
        return;
      }

      res.json({
        ignored: false,
        sanitized: {
          name: cleanName,
          location: cleanLocation,
          idea: cleanIdea,
        },
      });
    },
  );

  // --- Erosion Model & Google Earth Engine Integration Routes ---

  // Public non-sensitive status metadata (no credentials, no PII)
  app.get('/api/model/status', (_req, res) => {
    const latest = getLatestModelResult();
    const activeBundle = getActiveBundle();
    res.json({
      earthEngine: getEarthEngineStatus(),
      hasTrainedModel: Boolean(latest),
      activeModelSource: activeBundle.source,
      activeModelTrainedRows: activeBundle.rows,
      latestMetrics: latest?.metrics ?? null,
      alertCandidateCount: latest?.alertCandidates.length ?? 0,
      latestZonesCount: latest?.zones.length ?? 0,
    });
  });

  // Admin: Retrieve latest cached model run (including scheduled Earth Engine syncs)
  app.get('/api/model/latest', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
    const latest = getLatestModelResult();
    if (!latest) {
      res.json({ available: false, result: null });
      return;
    }
    res.json({
      available: true,
      result: {
        zones: latest.zones,
        table: latest.table,
        metrics: latest.metrics,
        alertCandidates: latest.alertCandidates,
      },
    });
  });

  // Admin: Trigger live Google Earth Engine REST API v1 fetch, retrain hybrid model & return updated zones
  app.post(
    '/api/model/sync',
    requireAuth,
    requireAdmin,
    enforceRateLimit(
      modelSyncLimiter,
      (req) => `model-sync:${(req as AuthenticatedRequest).user?.uid || getClientIp(req)}`,
      'Too many Earth Engine sync requests. Please wait a few minutes before retrying.',
    ),
    async (req: AuthenticatedRequest, res) => {
      if (!isEarthEngineConfigured()) {
        res.status(503).json({
          error:
            'Google Earth Engine credentials are not configured yet. Add GEE_PROJECT_ID, GEE_CLIENT_EMAIL, and GEE_PRIVATE_KEY in server environment secrets, or upload a CSV exported from model/gee_sentinel2_corridors.js.',
        });
        return;
      }

      const parsed = modelSyncSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid sync year range parameters.' });
        return;
      }

      try {
        const { rows, passDate, lastYear } = await fetchEarthEngineCorridorCells(undefined, {
          firstYear: parsed.data.firstYear,
          lastYear: parsed.data.lastYear,
        });
        const result = trainAndRunModel(rows, {
          source: `Google Earth Engine Sentinel-2 + CHIRPS (${lastYear})`,
          isSynthetic: false,
          passDate,
          year: lastYear,
          cellHa: 100,
        });
        setLatestModelResult(result);
        void processAutoSmsForZones(result.zones).catch(() => {});
        logSecurityEvent('model_sync', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          meta: {
            mode: 'earth_engine_live',
            corridors: result.zones.length,
            cells: result.metrics.cellCount,
            alerts: result.alertCandidates.length,
          },
        });
        res.json({
          zones: result.zones,
          table: result.table,
          metrics: result.metrics,
          alertCandidates: result.alertCandidates,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Earth Engine sync failed.';
        logSecurityEvent('model_sync', {
          severity: 'error',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: msg,
        });
        res.status(502).json({ error: msg });
      }
    },
  );

  // Admin: Train and run hybrid model on uploaded CSV exported by model/gee_sentinel2_corridors.js
  app.post(
    '/api/model/run-csv',
    express.json({ limit: '8mb' }),
    requireAuth,
    requireAdmin,
    enforceRateLimit(
      modelSyncLimiter,
      (req) => `model-csv:${(req as AuthenticatedRequest).user?.uid || getClientIp(req)}`,
      'Too many model runs. Please wait a few minutes.',
    ),
    (req: AuthenticatedRequest, res) => {
      const parsed = modelRunCsvSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please upload a valid Earth Engine CSV file (under 6 MB).' });
        return;
      }

      try {
        const safeName = path.basename(parsed.data.filename).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'gee_export.csv';
        const rows = parseGeeExportCsv(parsed.data.csvText);
        const result = trainAndRunModel(rows, {
          source: `CSV upload (${safeName})`,
          isSynthetic: false,
          passDate: parsed.data.passDate,
        });
        setLatestModelResult(result);
        void processAutoSmsForZones(result.zones).catch(() => {});
        logSecurityEvent('model_sync', {
          severity: 'info',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          meta: {
            mode: 'csv_upload',
            corridors: result.zones.length,
            cells: result.metrics.cellCount,
            alerts: result.alertCandidates.length,
          },
        });
        res.json({
          zones: result.zones,
          table: result.table,
          metrics: result.metrics,
          alertCandidates: result.alertCandidates,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to parse or score CSV.';
        logSecurityEvent('validation_failure', {
          severity: 'warn',
          method: req.method,
          path: req.path,
          ip: getClientIp(req),
          actorUid: req.user?.uid,
          reason: msg,
        });
        res.status(400).json({ error: msg });
      }
    },
  );

  // Admin: Single-cell what-if risk scorer using active trained model (or calibrated baseline)
  app.post('/api/model/score-cell', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = modelScoreCellSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter valid numeric cell parameters (land_frac 0-1, loss_prev 0-1, rain >= 0, pop_density >= 0).' });
      return;
    }
    const bundle = getActiveBundle();
    const scored = scoreOneCell(bundle, parsed.data);
    res.json({
      ...scored,
      modelSource: bundle.source,
      trainedRows: bundle.rows,
    });
  });

  // Public site-wide English -> Bangla batch translation (cached on disk, rate-limited)
  app.post(
    '/api/translate',
    enforceRateLimit(
      translateLimiter,
      getClientIp,
      'Too many translation requests. Please wait a moment.',
    ),
    async (req, res) => {
      const parsed = translateBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide between 1 and 50 text items to translate.' });
        return;
      }
      try {
        const result = await translateTextsToBangla(parsed.data.texts);
        res.json(result);
      } catch {
        res.status(502).json({ error: 'Translation service is temporarily unavailable.' });
      }
    },
  );

  // Centralized error handler (prevents HTML stack traces or malformed-JSON leaks)
  app.use((err: Error & { status?: number; type?: string }, req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    logSecurityEvent('api_error', {
      severity: 'error',
      method: req.method,
      path: req.path,
      ip: getClientIp(req),
      reason: 'Unhandled express error',
    });
    res.status(err?.status && err.status >= 400 && err.status < 600 ? err.status : 500).json({
      error: 'An unexpected error occurred.',
    });
  });

  // Vite middleware (development) or static assets (production)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath, { dotfiles: 'deny' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Optional background scheduled Earth Engine sync (runs only when server-side GEE secrets are set)
  if (isEarthEngineConfigured()) {
    const intervalHours = getSyncIntervalHours();
    let syncInFlight = false;
    const runScheduledSync = async () => {
      if (syncInFlight) return;
      syncInFlight = true;
      try {
        const { rows, passDate, lastYear } = await fetchEarthEngineCorridorCells();
        const result = trainAndRunModel(rows, {
          source: `Scheduled Earth Engine Sync (${lastYear})`,
          isSynthetic: false,
          passDate,
          year: lastYear,
          cellHa: 100,
        });
        setLatestModelResult(result);
        await processAutoSmsForZones(result.zones);
        logSecurityEvent('model_sync', {
          severity: 'info',
          reason: 'Scheduled Earth Engine sync completed',
          meta: {
            mode: 'scheduled',
            corridors: result.zones.length,
            cells: result.metrics.cellCount,
            alerts: result.alertCandidates.length,
          },
        });
      } catch (err) {
        logSecurityEvent('model_sync', {
          severity: 'warn',
          reason: err instanceof Error ? err.message : 'Scheduled Earth Engine sync failed',
        });
      } finally {
        syncInFlight = false;
      }
    };

    const startupTimer = setTimeout(() => {
      void runScheduledSync();
    }, 10_000);
    startupTimer.unref();

    const intervalTimer = setInterval(() => {
      void runScheduledSync();
    }, intervalHours * 3600 * 1000);
    intervalTimer.unref();
  }

  // Hourly check so any still-critical corridor whose 48h cooldown expires gets re-alerted automatically
  const autoSmsCheckTimer = setInterval(() => {
    const latest = getLatestModelResult();
    if (latest && latest.zones.length > 0) {
      void processAutoSmsForZones(latest.zones).catch(() => {});
    }
  }, 60 * 60 * 1000);
  autoSmsCheckTimer.unref();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nodi Rokkha server running on http://localhost:${PORT}`);
  });
}

startServer();
