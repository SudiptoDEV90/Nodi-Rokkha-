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
  deliveryMode: 'twilio_live' | 'android_gateway' | 'gateway_preview';
  totalTargeted: number;
  deliveredCount: number;
  failedCount: number;
  dispatchedAt: string;
  receipts: SmsDispatchReceipt[];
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

export async function dispatchSmsAlerts(
  recipients: SmsDispatchRecipient[],
  banglaMessage: string,
): Promise<SmsDispatchSummary> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const fromNumber = process.env.TWILIO_PHONE_NUMBER?.trim();
  const isTwilioConfigured = Boolean(sid && token && fromNumber);
  // Optional: send through an Android phone running SMS-Gateway-Free (uses the phone's own SIM).
  const gatewayUrl = process.env.SMS_GATEWAY_URL?.trim().replace(/\/+$/, '');
  const gatewayKey = process.env.SMS_GATEWAY_KEY?.trim();
  const isAndroidGatewayConfigured = Boolean(gatewayUrl && gatewayKey);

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

    if (isAndroidGatewayConfigured && gatewayUrl && gatewayKey) {
      try {
        const response = await fetch(`${gatewayUrl}/api/send`, {
          method: 'POST',
          headers: {
            'X-API-Key': gatewayKey,
            'Content-Type': 'application/json; charset=utf-8',
            Accept: 'application/json',
          },
          body: Buffer.from(JSON.stringify({ phone_number: normalized, message: banglaMessage }), 'utf-8'),
          signal: AbortSignal.timeout(15000),
        });
        if (response.ok) {
          deliveredCount += 1;
          receipts.push({
            recipientId: recipient.id,
            fullName: recipient.fullName,
            maskedPhone: masked,
            occupation: recipient.occupation,
            status: 'sent',
            providerSid: `AND-${Date.now().toString(36).toUpperCase()}-${receipts.length + 1}`,
          });
        } else {
          failedCount += 1;
          receipts.push({
            recipientId: recipient.id,
            fullName: recipient.fullName,
            maskedPhone: masked,
            occupation: recipient.occupation,
            status: 'failed',
            error: `Android gateway rejected message (HTTP ${response.status})`,
          });
        }
      } catch {
        failedCount += 1;
        receipts.push({
          recipientId: recipient.id,
          fullName: recipient.fullName,
          maskedPhone: masked,
          occupation: recipient.occupation,
          status: 'failed',
          error: 'Android gateway unreachable (check phone, Wi-Fi and SMS_GATEWAY_URL)',
        });
      }
    } else if (isTwilioConfigured && sid && token && fromNumber) {
      try {
        const auth = Buffer.from(`${sid}:${token}`).toString('base64');
        const body = new URLSearchParams({
          To: normalized,
          From: fromNumber,
          Body: banglaMessage,
        });

        const response = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body.toString(),
            signal: AbortSignal.timeout(15000),
          },
        );

        const data = (await response.json()) as { sid?: string };
        if (response.ok && data.sid) {
          deliveredCount += 1;
          receipts.push({
            recipientId: recipient.id,
            fullName: recipient.fullName,
            maskedPhone: masked,
            occupation: recipient.occupation,
            status: 'sent',
            providerSid: data.sid,
          });
        } else {
          failedCount += 1;
          receipts.push({
            recipientId: recipient.id,
            fullName: recipient.fullName,
            maskedPhone: masked,
            occupation: recipient.occupation,
            status: 'failed',
            error: `SMS provider rejected message (HTTP ${response.status})`,
          });
        }
      } catch {
        failedCount += 1;
        receipts.push({
          recipientId: recipient.id,
          fullName: recipient.fullName,
          maskedPhone: masked,
          occupation: recipient.occupation,
          status: 'failed',
          error: 'SMS delivery network timeout or error',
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
    deliveryMode: isAndroidGatewayConfigured ? 'android_gateway' : isTwilioConfigured ? 'twilio_live' : 'gateway_preview',
    totalTargeted: recipients.length,
    deliveredCount,
    failedCount,
    dispatchedAt: new Date().toISOString(),
    receipts,
  };
}
