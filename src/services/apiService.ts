import { auth } from '../lib/firebase';
import type { ErosionZone } from '../types/nodi';

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google first.');
  }
  return user.getIdToken();
}

export async function askObservatoryAi(
  question: string,
  zones: ErosionZone[],
): Promise<{ answer: string; modelUsed: string }> {
  const res = await fetch('/api/ai/observatory-ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      zones: zones.map((z) => ({
        name: z.name,
        district: z.district,
        riverName: z.riverName,
        timeframe: z.timeframe,
        severity: z.severity,
        hybridScore: z.hybridScore,
        hectaresAtRisk: z.hectaresAtRisk,
        affectedFamilies: z.affectedFamilies,
        conditionSummary: z.conditionSummary,
      })),
    }),
  });
  const data = (await res.json()) as { answer?: string; modelUsed?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to reach AI observatory analyst.');
  }
  return { answer: data.answer || '', modelUsed: data.modelUsed || 'gemini-4-hydrogen' };
}

export async function generateEarlyWarningAlert(params: {
  zone: ErosionZone;
  targetOccupations: string[];
}): Promise<{
  hybridRiskScore: number;
  severity: 'critical' | 'high' | 'moderate';
  recommendedAction: string;
  banglaSms: string;
  englishSummary: string;
  ivrVoiceScriptBangla: string;
  modelUsed: string;
}> {
  const token = await getBearerToken();
  const res = await fetch('/api/ai/generate-alert', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: params.zone.name,
      district: params.zone.district,
      upazila: params.zone.upazila,
      riverName: params.zone.riverName,
      timeframe: params.zone.timeframe,
      conditionSummary: params.zone.conditionSummary,
      physicalScore: params.zone.physicalScore,
      mlRiskScore: params.zone.mlRiskScore,
      safetyOverride: params.zone.safetyOverride,
      hectaresAtRisk: params.zone.hectaresAtRisk,
      affectedFamilies: params.zone.affectedFamilies,
      infrastructureNotes: params.zone.infrastructureNotes,
      targetOccupations: params.targetOccupations,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to generate AI warning.');
  }
  return data;
}

export async function dispatchSmsToRecipients(params: {
  recipients: Array<{
    id: string;
    fullName: string;
    phoneNumber: string;
    occupation: string;
  }>;
  banglaMessage: string;
}): Promise<{
  deliveryMode: 'custom_gateway' | 'gateway_preview';
  totalTargeted: number;
  deliveredCount: number;
  failedCount: number;
  dispatchedAt: string;
  receipts: Array<{
    recipientId: string;
    fullName: string;
    maskedPhone: string;
    occupation: string;
    status: 'sent' | 'queued_preview' | 'failed';
    providerSid?: string;
    error?: string;
  }>;
}> {
  const token = await getBearerToken();
  const res = await fetch('/api/sms/dispatch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'SMS dispatch failed.');
  }
  return data;
}

async function getOptionalBearerToken(): Promise<string | null> {
  try {
    return await getBearerToken();
  } catch {
    return null;
  }
}

export async function createDonationCheckoutSession(params: {
  amountBdt: number;
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'Bank';
  purposeCategory: string;
  targetDistrict: string;
}): Promise<{
  sessionId: string;
  challengeToken: string;
  amountBdt: number;
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'Bank';
  expiresAt: string;
}> {
  const token = await getOptionalBearerToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('/api/payments/create-session', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not initiate payment checkout.');
  }
  return data;
}

export async function verifyDonationCheckout(params: {
  sessionId: string;
  challengeToken: string;
  walletOrLastFour: string;
}): Promise<{
  receiptRef: string;
  paymentSignature: string;
  verifiedAt: string;
  amountBdt: number;
  paymentMethod: 'bKash' | 'Nagad' | 'Card' | 'Bank';
  purposeCategory: string;
  targetDistrict: string;
}> {
  const token = await getOptionalBearerToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('/api/payments/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Payment verification failed.');
  }
  return data;
}

export async function uploadSituationImage(
  imageDataUrl: string,
): Promise<{ url: string; mime: string; sizeBytes: number }> {
  const res = await fetch('/api/contact/upload-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageData: imageDataUrl }),
  });
  const data = (await res.json()) as {
    url?: string;
    mime?: string;
    sizeBytes?: number;
    error?: string;
  };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Failed to upload image.');
  }
  return {
    url: data.url,
    mime: data.mime || 'image/jpeg',
    sizeBytes: data.sizeBytes || 0,
  };
}

export async function uploadRiverConditionImage(
  imageDataUrl: string,
): Promise<{ url: string; mime: string; sizeBytes: number }> {
  const token = await getBearerToken();
  const res = await fetch('/api/river-conditions/upload-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ imageData: imageDataUrl }),
  });
  const data = (await res.json()) as {
    url?: string;
    mime?: string;
    sizeBytes?: number;
    error?: string;
  };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Failed to upload river condition image.');
  }
  return {
    url: data.url,
    mime: data.mime || 'image/jpeg',
    sizeBytes: data.sizeBytes || 0,
  };
}

export async function submitSuggestionViaApi(params: {
  name: string;
  location: string;
  idea: string;
  website: string;
}): Promise<{
  ignored: boolean;
  sanitized?: { name: string; location: string; idea: string };
}> {
  const res = await fetch('/api/suggestions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    ignored?: boolean;
    sanitized?: { name: string; location: string; idea: string };
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not submit your idea. Please try again.');
  }
  return {
    ignored: Boolean(data.ignored),
    sanitized: data.sanitized,
  };
}

// --- Erosion Model & Google Earth Engine API Helpers ---

export interface EarthEngineStatus {
  configured: boolean;
  projectIdHint: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: 'idle' | 'ok' | 'error';
  lastSyncError: string | null;
  syncIntervalHours: number;
  lastCellCount: number;
}

export interface ModelRunMetrics {
  source: string;
  isSynthetic: boolean;
  scoredYear: number;
  cellCount: number;
  corridorCount: number;
  labelledRows: number;
  coefficients: Record<string, number>;
  rocAuc?: number;
  prAuc?: number;
  runAt: string;
}

export interface CorridorScoreRow {
  corridor_id: string;
  name: string;
  cells: number;
  high_cells: number;
  physicalScore: number;
  mlRiskScore: number;
  hybridScore: number;
  safetyOverride: boolean;
  severity: 'critical' | 'high' | 'moderate' | 'monitored';
  hectaresAtRisk: number;
  affectedFamilies: number;
  loss_p90: number;
}

export interface ModelAlertCandidate {
  zoneId: string;
  zoneName: string;
  district: string;
  severity: 'critical' | 'high' | 'moderate' | 'monitored';
  hybridScore: number;
  physicalScore: number;
  mlRiskScore: number;
  safetyOverride: boolean;
  reason: string;
}

export interface ModelRunResponse {
  zones: Array<Omit<ErosionZone, 'updatedAt'>>;
  table: CorridorScoreRow[];
  metrics: ModelRunMetrics;
  alertCandidates: ModelAlertCandidate[];
}

export interface ModelStatusResponse {
  earthEngine: EarthEngineStatus;
  hasTrainedModel: boolean;
  activeModelSource: string;
  activeModelTrainedRows: number;
  latestMetrics: ModelRunMetrics | null;
  alertCandidateCount: number;
  latestZonesCount: number;
}

export async function fetchModelStatus(): Promise<ModelStatusResponse> {
  const res = await fetch('/api/model/status');
  const data = (await res.json()) as ModelStatusResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load model status.');
  }
  return data;
}

export async function fetchLatestModelResult(): Promise<{
  available: boolean;
  result: ModelRunResponse | null;
}> {
  const token = await getBearerToken();
  const res = await fetch('/api/model/latest', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json()) as {
    available?: boolean;
    result?: ModelRunResponse | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not fetch latest model run.');
  }
  return { available: Boolean(data.available), result: data.result ?? null };
}

export async function syncModelFromEarthEngine(params?: {
  firstYear?: number;
  lastYear?: number;
}): Promise<ModelRunResponse> {
  const token = await getBearerToken();
  const res = await fetch('/api/model/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params ?? {}),
  });
  const data = (await res.json()) as ModelRunResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Earth Engine sync failed.');
  }
  return data;
}

export async function runModelFromCsv(params: {
  csvText: string;
  filename: string;
  passDate?: string;
}): Promise<ModelRunResponse> {
  const token = await getBearerToken();
  const res = await fetch('/api/model/run-csv', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as ModelRunResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'CSV model run failed.');
  }
  return data;
}

export async function scoreSingleCell(params: {
  land_frac: number;
  loss_prev: number;
  rain_next_monsoon: number;
  pop_density: number;
}): Promise<{
  mlRiskScore: number;
  physicalScore: number;
  hybridScore: number;
  safetyOverride: boolean;
  severity: 'critical' | 'high' | 'moderate' | 'monitored';
  modelSource: string;
  trainedRows: number;
}> {
  const token = await getBearerToken();
  const res = await fetch('/api/model/score-cell', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not score cell.');
  }
  return data;
}

export interface AutoSmsRecipientRecord {
  recipientId: string;
  fullName: string;
  phoneNumber: string;
  occupation: string;
  status: 'sent' | 'queued_preview' | 'failed';
  providerSid?: string;
  error?: string;
}

export interface AutoSmsZoneStatus {
  zoneId: string;
  zoneName: string;
  district: string;
  severity: string;
  hybridScore: number;
  lastSentAt: string;
  recipientCount: number;
  deliveredCount: number;
  failedCount: number;
  deliveryMode: 'custom_gateway' | 'gateway_preview';
  lastSmsPreview: string;
  repeatNumber: number;
  nextRepeatEligibleAt: string;
  cooldownActive: boolean;
  recipients?: AutoSmsRecipientRecord[];
}

export interface AutoSmsStatusResponse {
  enabled: boolean;
  gatewayConfigured: boolean;
  repeatHours: number;
  syncedRecipientCount: number;
  syncedAt: string | null;
  lastEvaluatedAt: string | null;
  trackedCriticalZones: AutoSmsZoneStatus[];
}

export async function syncAutoSmsRecipients(
  residents: Array<{
    id: string;
    fullName: string;
    phoneNumber: string;
    occupation: string;
    district: string;
    zoneId: string;
  }>,
): Promise<{ syncedRecipientCount: number; syncedAt: string }> {
  const token = await getBearerToken();
  const res = await fetch('/api/sms/auto-recipients', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ residents }),
  });
  const data = (await res.json()) as {
    syncedRecipientCount?: number;
    syncedAt?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not sync approved SMS recipients.');
  }
  return {
    syncedRecipientCount: data.syncedRecipientCount ?? 0,
    syncedAt: data.syncedAt || '',
  };
}

export async function fetchAutoSmsStatus(): Promise<AutoSmsStatusResponse> {
  const token = await getBearerToken();
  const res = await fetch('/api/sms/auto-status', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json()) as AutoSmsStatusResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load automatic SMS status.');
  }
  return data;
}



