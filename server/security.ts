import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

// --- Structured Security Logger (Redacts Secrets, Tokens & PII) ---
export type SecurityEventType =
  | 'auth_failure'
  | 'authz_denied'
  | 'rate_limit_exceeded'
  | 'validation_failure'
  | 'payment_event'
  | 'upload_event'
  | 'sms_dispatch'
  | 'ai_request'
  | 'api_error'
  | 'cors_denied'
  | 'model_sync';

const SENSITIVE_KEY_PATTERN = /token|password|secret|authorization|cookie|nid|phone|image|apikey|key/i;

function redactMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      out[k] = v.replace(/[\r\n\t]+/g, ' ').slice(0, 180);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      out[k] = v;
    } else {
      out[k] = typeof v;
    }
  }
  return out;
}

export function logSecurityEvent(
  event: SecurityEventType,
  details: {
    severity: 'info' | 'warn' | 'error';
    path?: string;
    method?: string;
    ip?: string;
    actorUid?: string;
    reason?: string;
    meta?: Record<string, unknown>;
  },
): void {
  const entry = {
    ts: new Date().toISOString(),
    event,
    severity: details.severity,
    method: details.method,
    path: details.path,
    ip: details.ip ? details.ip.slice(0, 64) : undefined,
    actorUid: details.actorUid ? details.actorUid.slice(0, 128) : undefined,
    reason: details.reason ? details.reason.replace(/[\r\n]+/g, ' ').slice(0, 180) : undefined,
    meta: redactMeta(details.meta),
  };
  const line = JSON.stringify(entry);
  if (details.severity === 'error') {
    console.error(`[SECURITY] ${line}`);
  } else if (details.severity === 'warn') {
    console.warn(`[SECURITY] ${line}`);
  } else {
    console.log(`[SECURITY] ${line}`);
  }
}

// --- Memory-Bounded In-Memory Sliding Window Rate Limiter ---
interface RateBucket {
  count: number;
  resetAt: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxKeys: number;

  constructor(windowMs: number, maxRequests: number, maxKeys = 5000) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.maxKeys = maxKeys;
  }

  consume(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    // Prune expired buckets opportunistically when approaching capacity
    if (this.buckets.size >= this.maxKeys) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.resetAt <= now) {
          this.buckets.delete(k);
        }
      }
      if (this.buckets.size >= this.maxKeys) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey) this.buckets.delete(oldestKey);
      }
    }

    const entry = this.buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, retryAfterSec: Math.ceil(this.windowMs / 1000) };
    }

    if (entry.count >= this.maxRequests) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    }

    entry.count += 1;
    return { allowed: true, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
}

export function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function enforceRateLimit(
  limiter: RateLimiter,
  keyFn: (req: Request) => string,
  errorMessage = 'Too many requests. Please try again later.',
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = limiter.consume(keyFn(req));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      logSecurityEvent('rate_limit_exceeded', {
        severity: 'warn',
        method: req.method,
        path: req.path,
        ip: getClientIp(req),
        reason: errorMessage,
      });
      res.status(429).json({ error: errorMessage });
      return;
    }
    next();
  };
}

// --- Security Headers Middleware ---
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  // Enable HSTS when served over HTTPS (or behind HTTPS proxy in production)
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (isHttps || process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Only enforce strict CSP in production so Vite dev inline module scripts still run cleanly
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' https://apis.google.com https://accounts.google.com https://www.gstatic.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://*.googleusercontent.com",
        "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com",
        "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://appleid.apple.com",
        "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.run.app",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
      ].join('; '),
    );
  }

  next();
}

// --- Explicit CORS Allow-List Middleware (No Wildcard Credentials) ---
function buildAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      origins.add(new URL(appUrl).origin);
    } catch {
      // Ignore malformed env value
    }
  }
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of extra) {
    try {
      origins.add(new URL(item).origin);
    } catch {
      // Ignore malformed origin entry
    }
  }
  origins.add('http://localhost:3000');
  origins.add('http://127.0.0.1:3000');
  return origins;
}

export function corsAllowListMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }

  const allowed = buildAllowedOrigins();
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.headers.host;
  let sameHost = false;
  try {
    const parsedOrigin = new URL(origin);
    sameHost = Boolean(host && parsedOrigin.host === host);
  } catch {
    sameHost = false;
  }

  if (sameHost || allowed.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
    return;
  }

  logSecurityEvent('cors_denied', {
    severity: 'warn',
    method: req.method,
    path: req.path,
    ip: getClientIp(req),
    reason: 'Blocked disallowed Origin header',
  });
  res.status(403).json({ error: 'Origin not allowed.' });
}

// --- Input Sanitization Helpers ---
export function stripControlChars(input: string): string {
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

// --- Zod Validation Schemas for All API Routes ---
const safeZoneContextSchema = z.object({
  name: z.string().max(120).optional().default('Unknown Zone'),
  district: z.string().max(80).optional().default(''),
  riverName: z.string().max(60).optional().default(''),
  timeframe: z.string().max(80).optional().default(''),
  severity: z.enum(['critical', 'high', 'moderate', 'monitored']).optional().default('monitored'),
  hybridScore: z.coerce.number().finite().min(0).max(100).optional().default(0),
  hectaresAtRisk: z.coerce.number().finite().min(0).max(1000000).optional().default(0),
  affectedFamilies: z.coerce.number().finite().min(0).max(10000000).optional().default(0),
  conditionSummary: z.string().max(1000).optional().default(''),
});

export const observatoryAskSchema = z.object({
  question: z.string().trim().min(3).max(500),
  zones: z.array(safeZoneContextSchema).max(25).optional().default([]),
});

export const generateAlertSchema = z.object({
  name: z.string().trim().min(2).max(120),
  district: z.string().trim().min(2).max(80),
  upazila: z.string().trim().max(80).optional().default(''),
  riverName: z.string().trim().max(60).optional().default('Jamuna'),
  timeframe: z.string().trim().max(80).optional().default('Current'),
  conditionSummary: z.string().trim().max(1000).optional().default(''),
  physicalScore: z.coerce.number().finite().min(0).max(100).optional().default(0),
  mlRiskScore: z.coerce.number().finite().min(0).max(100).optional().default(0),
  safetyOverride: z.boolean().optional().default(false),
  hectaresAtRisk: z.coerce.number().finite().min(0).max(1000000).optional().default(0),
  affectedFamilies: z.coerce.number().finite().min(0).max(10000000).optional().default(0),
  infrastructureNotes: z.string().trim().max(300).optional().default(''),
  targetOccupations: z.array(z.string().trim().max(80)).max(10).optional().default([]),
});

const smsRecipientSchema = z.object({
  id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  fullName: z.string().trim().min(1).max(120),
  phoneNumber: z.string().trim().regex(/^\+?[0-9\-\s]{8,20}$/),
  occupation: z.string().trim().max(80).optional().default('Resident'),
});

export const smsDispatchSchema = z.object({
  recipients: z.array(smsRecipientSchema).min(1).max(500),
  banglaMessage: z.string().trim().min(5).max(600),
});

export const autoSmsRecipientsSchema = z.object({
  residents: z
    .array(
      smsRecipientSchema.extend({
        district: z.string().trim().min(2).max(80),
        zoneId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
      }),
    )
    .max(500),
});

export const createPaymentSessionSchema = z.object({
  amountBdt: z.coerce.number().finite().min(10).max(50000000),
  paymentMethod: z.enum(['bKash', 'Nagad', 'Card', 'Bank']),
  purposeCategory: z.enum([
    'Emergency Food',
    'Shelter & Boat Evacuation',
    'Sandbag Embankment',
    'Livestock Relocation',
    'Medical Aid',
  ]),
  targetDistrict: z.string().trim().min(2).max(80),
});

export const verifyPaymentSchema = z.object({
  sessionId: z.string().trim().regex(/^PAY-[A-F0-9]{16}$/),
  challengeToken: z.string().trim().regex(/^[a-f0-9]{32}$/),
  walletOrLastFour: z.string().trim().min(3).max(24).regex(/^[0-9A-Za-z\-\s]+$/),
});

export const imageUploadSchema = z.object({
  imageData: z.string().min(40).max(3_200_000),
});

export const communitySuggestionSchema = z.object({
  name: z.string().trim().max(100).optional().default(''),
  location: z.string().trim().max(120).optional().default(''),
  idea: z.string().trim().min(20).max(1000),
  website: z.string().max(200).optional().default(''), // honeypot
});

export const modelSyncSchema = z.object({
  firstYear: z.coerce.number().int().min(2017).max(2030).optional(),
  lastYear: z.coerce.number().int().min(2018).max(2035).optional(),
});

export const modelRunCsvSchema = z.object({
  csvText: z.string().min(40).max(6_500_000),
  filename: z.string().trim().max(120).optional().default('gee_export.csv'),
  passDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const modelScoreCellSchema = z.object({
  land_frac: z.coerce.number().finite().min(0).max(1),
  loss_prev: z.coerce.number().finite().min(0).max(1),
  rain_next_monsoon: z.coerce.number().finite().min(0).max(10000),
  pop_density: z.coerce.number().finite().min(0).max(100000),
});

