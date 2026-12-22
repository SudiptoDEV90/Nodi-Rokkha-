import crypto from 'crypto';

const ephemeralFallbackSecret = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.PAYMENT_SIGNING_SECRET?.trim() || ephemeralFallbackSecret;
}

export interface PaymentSessionRequest {
  donorUid: string;
  amountBdt: number;
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'Bank';
  purposeCategory: string;
  targetDistrict: string;
}

export interface PaymentSessionResponse {
  sessionId: string;
  challengeToken: string;
  amountBdt: number;
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'Bank';
  expiresAt: string;
}

interface PendingSession {
  donorUid: string;
  amountBdt: number;
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'Bank';
  purposeCategory: string;
  targetDistrict: string;
  challengeToken: string;
  expiresAtMs: number;
}

const pendingSessions = new Map<string, PendingSession>();
const MAX_PENDING_SESSIONS = 1000;

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createPaymentSession(req: PaymentSessionRequest): PaymentSessionResponse {
  // Prune expired sessions
  const now = Date.now();
  for (const [key, value] of pendingSessions.entries()) {
    if (value.expiresAtMs < now) {
      pendingSessions.delete(key);
    }
  }
  if (pendingSessions.size >= MAX_PENDING_SESSIONS) {
    const oldestKey = pendingSessions.keys().next().value;
    if (oldestKey) pendingSessions.delete(oldestKey);
  }

  const sessionId = `PAY-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
  const challengeToken = crypto.randomBytes(16).toString('hex');
  const expiresAtMs = now + 15 * 60 * 1000;

  pendingSessions.set(sessionId, {
    donorUid: req.donorUid,
    amountBdt: req.amountBdt,
    paymentMethod: req.paymentMethod,
    purposeCategory: req.purposeCategory,
    targetDistrict: req.targetDistrict,
    challengeToken,
    expiresAtMs,
  });

  return {
    sessionId,
    challengeToken,
    amountBdt: req.amountBdt,
    paymentMethod: req.paymentMethod,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

export function verifyAndSignPayment(params: {
  sessionId: string;
  challengeToken: string;
  donorUid: string;
  walletOrLastFour: string;
}): {
  receiptRef: string;
  paymentSignature: string;
  verifiedAt: string;
  amountBdt: number;
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'Bank';
  purposeCategory: string;
  targetDistrict: string;
} {
  const session = pendingSessions.get(params.sessionId);
  if (!session) {
    throw new Error('Payment session not found or already completed.');
  }
  if (session.expiresAtMs < Date.now()) {
    pendingSessions.delete(params.sessionId);
    throw new Error('Payment session expired. Please initiate a new contribution.');
  }
  if (session.donorUid !== params.donorUid) {
    throw new Error('Payment verification failed.');
  }
  if (!timingSafeHexEqual(session.challengeToken, params.challengeToken)) {
    throw new Error('Payment verification failed.');
  }

  const sanitizedLastFour = params.walletOrLastFour.replace(/[^0-9A-Za-z]/g, '').slice(-4);
  if (sanitizedLastFour.length < 3) {
    throw new Error('Please provide a valid mobile wallet / card last digits confirmation.');
  }

  pendingSessions.delete(params.sessionId);

  const receiptRef = `NRBD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const verifiedAt = new Date().toISOString();

  const payloadToSign = `${receiptRef}|${session.donorUid}|${session.amountBdt}|${session.paymentMethod}|${verifiedAt}`;
  const paymentSignature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadToSign)
    .digest('hex');

  return {
    receiptRef,
    paymentSignature,
    verifiedAt,
    amountBdt: session.amountBdt,
    paymentMethod: session.paymentMethod,
    purposeCategory: session.purposeCategory,
    targetDistrict: session.targetDistrict,
  };
}
