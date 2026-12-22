import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getClientIp, logSecurityEvent } from './security.ts';

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
};

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);

const DEFAULT_PRIMARY_ADMIN_EMAIL = 'sudiptomondal708@gmail.com';

function normalizeEmailValue(raw: string | undefined): string {
  return (raw || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim()
    .toLowerCase();
}

export const PRIMARY_ADMIN_EMAIL =
  normalizeEmailValue(process.env.PRIMARY_ADMIN_EMAIL) || DEFAULT_PRIMARY_ADMIN_EMAIL;

function getAllowedAdminEmails(): Set<string> {
  const allowed = new Set<string>([DEFAULT_PRIMARY_ADMIN_EMAIL, PRIMARY_ADMIN_EMAIL]);
  const extraAdmins = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => normalizeEmailValue(e))
    .filter(Boolean);
  for (const email of extraAdmins) {
    allowed.add(email);
  }
  return allowed;
}

function getVerifiedTokenEmail(decoded: DecodedIdToken): string {
  const direct = normalizeEmailValue(decoded.email);
  if (direct) return direct;
  const identities = decoded.firebase?.identities as { email?: unknown } | undefined;
  const firstIdentityEmail = Array.isArray(identities?.email) ? identities.email[0] : undefined;
  return typeof firstIdentityEmail === 'string' ? normalizeEmailValue(firstIdentityEmail) : '';
}

export interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    logSecurityEvent('auth_failure', {
      severity: 'warn',
      method: req.method,
      path: req.path,
      ip: getClientIp(req),
      reason: 'Missing Bearer token',
    });
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token || token.length > 4096) {
    logSecurityEvent('auth_failure', {
      severity: 'warn',
      method: req.method,
      path: req.path,
      ip: getClientIp(req),
      reason: 'Malformed Bearer token',
    });
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      logSecurityEvent('authz_denied', {
        severity: 'warn',
        method: req.method,
        path: req.path,
        ip: getClientIp(req),
        actorUid: decoded.uid,
        reason: 'Email not verified',
      });
      res.status(403).json({ error: 'Verified email account required.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    logSecurityEvent('auth_failure', {
      severity: 'warn',
      method: req.method,
      path: req.path,
      ip: getClientIp(req),
      reason: 'Invalid or expired ID token',
    });
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token || token.length > 4096) {
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (decoded.email_verified) {
      req.user = decoded;
    }
  } catch {
    // Proceed as guest if optional token is invalid/expired
  }
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const email = getVerifiedTokenEmail(req.user);
  const allowedAdmins = getAllowedAdminEmails();

  if (!email || !allowedAdmins.has(email)) {
    logSecurityEvent('authz_denied', {
      severity: 'warn',
      method: req.method,
      path: req.path,
      ip: getClientIp(req),
      actorUid: req.user.uid,
      reason: 'Non-admin attempted admin endpoint',
      meta: {
        hasEmail: Boolean(email),
        hasEnvPrimary: Boolean(process.env.PRIMARY_ADMIN_EMAIL),
      },
    });
    res.status(403).json({ error: 'Administrator privileges required for this action.' });
    return;
  }
  next();
}
