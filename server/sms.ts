export interface SmsDispatchRecipient {
  id: string;
  fullName: string;
  phoneNumber: string;
  occupation: string;
}

export interface SmsDispatchReceipt {
  recipientId: string;
  fullName: string;
  maskedPhone: string;
  occupation: string;
  status: 'sent' | 'queued_preview' | 'failed';
  providerSid?: string;
  error?: string;
}

export interface SmsDispatchSummary {
  deliveryMode: 'custom_gateway' | 'gateway_preview';
  totalTargeted: number;
  deliveredCount: number;
  failedCount: number;
  dispatchedAt: string;
  receipts: SmsDispatchReceipt[];
}

export interface SmsGatewayConfig {
  baseUrl: string;
  apiKey: string;
  sendUrl: string;
}

const DEFAULT_RATE_DELAY_MS = 6500; // Respect custom gateway's 10 requests/minute limit
const MAX_RATE_LIMIT_RETRIES = 2;

export function getSmsGatewayConfig(): SmsGatewayConfig | null {
  const rawUrl = process.env.SMS_GATEWAY_URL?.trim();
  const apiKey = process.env.SMS_GATEWAY_KEY?.trim();
  if (!rawUrl || !apiKey) return null;

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const cleanBase = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    return {
      baseUrl: cleanBase,
      apiKey,
      sendUrl: `${cleanBase}/api/send`,
    };
  } catch {
    return null;
  }
}

export function isSmsGatewayConfigured(): boolean {
  return Boolean(getSmsGatewayConfig());
}

export function normalizeBangladeshPhone(raw: string): string | null {
  const digits = raw.replace(/[^0-9+]/g, '');
  if (/^\+8801[3-9][0-9]{8}$/.test(digits)) {
    return digits;
  }
  if (/^8801[3-9][0-9]{8}$/.test(digits)) {
    return `+${digits}`;
  }
  if (/^01[3-9][0-9]{8}$/.test(digits)) {
    return `+88${digits}`;
  }
  if (/^\+[1-9][0-9]{7,14}$/.test(digits)) {
    return digits;
  }
  return null;
}

export function maskPhoneNumber(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 5)}****${clean.slice(-2)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

interface GatewaySendResponse {
  success?: boolean;
  sms_id?: string;
  request_id?: string;
  id?: string;
  message_id?: string;
  status?: string;
  error?: string;
  error_code?: string;
}

// Track last outbound gateway timestamp in-process so back-to-back calls respect 10 req/min
let lastGatewayRequestAt = 0;

async function sendViaCustomGateway(
  config: SmsGatewayConfig,
  phoneNumber: string,
  message: string,
): Promise<{ ok: boolean; providerSid?: string; error?: string }> {
  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt += 1) {
    const elapsed = Date.now() - lastGatewayRequestAt;
    if (lastGatewayRequestAt > 0 && elapsed < DEFAULT_RATE_DELAY_MS) {
      await sleep(DEFAULT_RATE_DELAY_MS - elapsed);
    }

    lastGatewayRequestAt = Date.now();

    try {
      const utf8Payload = Buffer.from(
        JSON.stringify({
          phone_number: phoneNumber,
          message,
        }),
        'utf-8',
      );
      const response = await fetch(config.sendUrl, {
        method: 'POST',
        headers: {
          'X-API-Key': config.apiKey,
          'Content-Type': 'application/json; charset=utf-8',
          Accept: 'application/json',
        },
        body: utf8Payload,
        signal: AbortSignal.timeout(15000),
      });

      let data: GatewaySendResponse = {};
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        data = (await response.json()) as GatewaySendResponse;
      } else {
        const text = await response.text();
        if (text) data = { error: text.slice(0, 120) };
      }

      if (response.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
        await sleep(10_000);
        continue;
      }

      if (response.ok && data.success !== false) {
        const providerSid =
          data.request_id ||
          data.sms_id ||
          data.message_id ||
          data.id ||
          `GW-${Date.now().toString(36).toUpperCase()}`;
        return { ok: true, providerSid: String(providerSid).slice(0, 80) };
      }

      const safeErr =
        typeof data.error === 'string' && data.error.trim().length > 0
          ? data.error.replace(/[\r\n]+/g, ' ').slice(0, 120)
          : `Gateway rejected message (HTTP ${response.status})`;
      return { ok: false, error: safeErr };
    } catch {
      if (attempt < MAX_RATE_LIMIT_RETRIES) {
        await sleep(2000);
        continue;
      }
      return { ok: false, error: 'Custom SMS gateway network timeout or unreachable' };
    }
  }

  return { ok: false, error: 'Custom SMS gateway rate limit exceeded' };
}

export async function dispatchSmsAlerts(
  recipients: SmsDispatchRecipient[],
  banglaMessage: string,
): Promise<SmsDispatchSummary> {
  const gateway = getSmsGatewayConfig();
  const receipts: SmsDispatchReceipt[] = [];
  let deliveredCount = 0;
  let failedCount = 0;

  for (const recipient of recipients) {
    const normalized = normalizeBangladeshPhone(recipient.phoneNumber);
    const masked = maskPhoneNumber(recipient.phoneNumber);

    if (!normalized) {
      failedCount += 1;
      receipts.push({
        recipientId: recipient.id,
        fullName: recipient.fullName,
        maskedPhone: masked,
        occupation: recipient.occupation,
        status: 'failed',
        error: 'Invalid phone format',
      });
      continue;
    }

    if (gateway) {
      const result = await sendViaCustomGateway(gateway, normalized, banglaMessage);
      if (result.ok) {
        deliveredCount += 1;
        receipts.push({
          recipientId: recipient.id,
          fullName: recipient.fullName,
          maskedPhone: masked,
          occupation: recipient.occupation,
          status: 'sent',
          providerSid: result.providerSid,
        });
      } else {
        failedCount += 1;
        receipts.push({
          recipientId: recipient.id,
          fullName: recipient.fullName,
          maskedPhone: masked,
          occupation: recipient.occupation,
          status: 'failed',
          error: result.error || 'SMS gateway error',
        });
      }
    } else {
      deliveredCount += 1;
      receipts.push({
        recipientId: recipient.id,
        fullName: recipient.fullName,
        maskedPhone: masked,
        occupation: recipient.occupation,
        status: 'queued_preview',
        providerSid: `GW-${Date.now().toString(36).toUpperCase()}-${receipts.length + 1}`,
      });
    }
  }

  return {
    deliveryMode: gateway ? 'custom_gateway' : 'gateway_preview',
    totalTargeted: recipients.length,
    deliveredCount,
    failedCount,
    dispatchedAt: new Date().toISOString(),
    receipts,
  };
}
