import fs from 'fs';
import path from 'path';
import { buildStandardBanglaSms } from './banglaSmsTemplate.ts';
import type { GeneratedErosionZone } from './erosionModel.ts';
import { generateErosionEarlyWarning, type GeneratedAlertResult } from './gemini.ts';
import {
  dispatchSmsAlerts,
  isSmsGatewayConfigured,
  type SmsDispatchRecipient,
  type SmsDispatchSummary,
} from './sms.ts';
import { logSecurityEvent } from './security.ts';

export interface ApprovedDirectoryResident {
  id: string;
  fullName: string;
  phoneNumber: string;
  occupation: string;
  district: string;
  zoneId: string;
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

export interface AutoSmsZoneState {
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
  recipients?: AutoSmsRecipientRecord[];
}

export interface AutoSmsZoneStatusView extends AutoSmsZoneState {
  nextRepeatEligibleAt: string;
  cooldownActive: boolean;
}

export interface AutoSmsStatusSummary {
  enabled: boolean;
  gatewayConfigured: boolean;
  repeatHours: number;
  syncedRecipientCount: number;
  syncedAt: string | null;
  lastEvaluatedAt: string | null;
  trackedCriticalZones: AutoSmsZoneStatusView[];
}

export interface AutoSmsProcessResult {
  evaluatedAt: string;
  criticalZonesCount: number;
  triggeredCount: number;
  skippedCooldownCount: number;
  skippedNoRecipientsCount: number;
  clearedCount: number;
  events: Array<{
    zoneId: string;
    zoneName: string;
    action: 'sent' | 'repeat_sent' | 'cooldown_active' | 'no_recipients' | 'disabled' | 'error';
    deliveredCount?: number;
    failedCount?: number;
    nextRepeatEligibleAt?: string;
    error?: string;
  }>;
}

const DATA_DIR = path.resolve(process.cwd(), 'uploads');
const DIRECTORY_FILE = path.join(DATA_DIR, 'auto_sms_directory.json');
const STATE_FILE = path.join(DATA_DIR, 'auto_sms_state.json');

interface PersistedDirectory {
  syncedAt: string;
  residents: ApprovedDirectoryResident[];
}

interface PersistedState {
  lastEvaluatedAt: string | null;
  zones: Record<string, AutoSmsZoneState>;
}

export function getAutoSmsRepeatHours(): number {
  const raw = Number(process.env.AUTO_SMS_REPEAT_HOURS);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 720) {
    return Math.round(raw);
  }
  return 48; // 2 days repeat when a site stays critical
}

export function getAutoSmsRepeatMs(): number {
  return getAutoSmsRepeatHours() * 60 * 60 * 1000;
}

export function isAutoSmsEnabled(): boolean {
  const raw = process.env.AUTO_SMS_ENABLED?.trim().toLowerCase();
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  return true;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function writeJsonSecure(filePath: string, data: unknown): void {
  ensureDataDir();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore chmod errors on non-POSIX filesystems
  }
}

function readJsonFile<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveApprovedDirectory(
  residents: ApprovedDirectoryResident[],
  directoryFilePath = DIRECTORY_FILE,
): { syncedRecipientCount: number; syncedAt: string } {
  const syncedAt = new Date().toISOString();
  const deduped = new Map<string, ApprovedDirectoryResident>();
  for (const r of residents) {
    deduped.set(r.id, {
      id: r.id,
      fullName: r.fullName.trim().slice(0, 120),
      phoneNumber: r.phoneNumber.trim().slice(0, 24),
      occupation: r.occupation.trim().slice(0, 80) || 'Resident',
      district: r.district.trim().slice(0, 80),
      zoneId: r.zoneId.trim().slice(0, 128),
    });
  }
  const payload: PersistedDirectory = {
    syncedAt,
    residents: Array.from(deduped.values()),
  };
  writeJsonSecure(directoryFilePath, payload);
  return { syncedRecipientCount: payload.residents.length, syncedAt };
}

function loadDirectory(directoryFilePath = DIRECTORY_FILE): PersistedDirectory {
  const parsed = readJsonFile<PersistedDirectory>(directoryFilePath);
  if (!parsed || !Array.isArray(parsed.residents)) {
    return { syncedAt: '', residents: [] };
  }
  return parsed;
}

function loadState(stateFilePath = STATE_FILE): PersistedState {
  const parsed = readJsonFile<PersistedState>(stateFilePath);
  if (!parsed || typeof parsed.zones !== 'object' || !parsed.zones) {
    return { lastEvaluatedAt: null, zones: {} };
  }
  return parsed;
}

function saveState(state: PersistedState, stateFilePath = STATE_FILE): void {
  writeJsonSecure(stateFilePath, state);
}

export function isZoneCritical(zone: Pick<GeneratedErosionZone, 'severity' | 'safetyOverride'>): boolean {
  return zone.severity === 'critical' || zone.safetyOverride === true;
}

function matchResidentsForZone(
  residents: ApprovedDirectoryResident[],
  zone: Pick<GeneratedErosionZone, 'id' | 'district'>,
): SmsDispatchRecipient[] {
  const targetDistrict = zone.district.trim().toLowerCase();
  const matched = residents.filter(
    (r) => r.zoneId === zone.id || (targetDistrict && r.district.trim().toLowerCase() === targetDistrict),
  );
  // Deduplicate by normalized digits so a family isn't texted twice if listed under both zoneId and district
  const seenPhones = new Set<string>();
  const unique: SmsDispatchRecipient[] = [];
  for (const r of matched) {
    const key = r.phoneNumber.replace(/[^0-9]/g, '').slice(-10);
    if (key && seenPhones.has(key)) continue;
    if (key) seenPhones.add(key);
    unique.push({
      id: r.id,
      fullName: r.fullName,
      phoneNumber: r.phoneNumber,
      occupation: r.occupation,
    });
  }
  return unique;
}

function buildFallbackBanglaSms(zone: GeneratedErosionZone): string {
  return buildStandardBanglaSms(zone.riverName).slice(0, 580);
}

export function getAutoSmsStatus(options?: {
  directoryFilePath?: string;
  stateFilePath?: string;
  nowMs?: number;
}): AutoSmsStatusSummary {
  const directory = loadDirectory(options?.directoryFilePath ?? DIRECTORY_FILE);
  const state = loadState(options?.stateFilePath ?? STATE_FILE);
  const repeatHours = getAutoSmsRepeatHours();
  const repeatMs = repeatHours * 60 * 60 * 1000;
  const nowMs = options?.nowMs ?? Date.now();

  const trackedCriticalZones: AutoSmsZoneStatusView[] = Object.values(state.zones)
    .map((entry) => {
      const lastMs = Date.parse(entry.lastSentAt);
      const nextMs = Number.isFinite(lastMs) ? lastMs + repeatMs : nowMs;
      return {
        ...entry,
        nextRepeatEligibleAt: new Date(nextMs).toISOString(),
        cooldownActive: Number.isFinite(lastMs) && nowMs - lastMs < repeatMs,
      };
    })
    .sort((a, b) => Date.parse(b.lastSentAt) - Date.parse(a.lastSentAt));

  return {
    enabled: isAutoSmsEnabled(),
    gatewayConfigured: isSmsGatewayConfigured(),
    repeatHours,
    syncedRecipientCount: directory.residents.length,
    syncedAt: directory.syncedAt || null,
    lastEvaluatedAt: state.lastEvaluatedAt,
    trackedCriticalZones,
  };
}

let inFlight = false;

export interface ProcessAutoSmsDeps {
  nowMs?: number;
  repeatMs?: number;
  directoryFilePath?: string;
  stateFilePath?: string;
  enabled?: boolean;
  generateAlert?: (zone: GeneratedErosionZone, targetOccupations: string[]) => Promise<GeneratedAlertResult>;
  dispatchSms?: (recipients: SmsDispatchRecipient[], message: string) => Promise<SmsDispatchSummary>;
}

/**
 * Evaluates scored river corridors and dispatches Bangla SMS immediately for any newly
 * critical site, then repeats automatically every 48 hours (configurable) if the site
 * remains critical. Sites that drop below critical are cleared from cooldown tracking.
 */
export async function processAutoSmsForZones(
  zones: GeneratedErosionZone[],
  deps?: ProcessAutoSmsDeps,
): Promise<AutoSmsProcessResult> {
  const useLock = !deps;
  if (useLock && inFlight) {
    return {
      evaluatedAt: new Date().toISOString(),
      criticalZonesCount: 0,
      triggeredCount: 0,
      skippedCooldownCount: 0,
      skippedNoRecipientsCount: 0,
      clearedCount: 0,
      events: [],
    };
  }
  if (useLock) inFlight = true;

  try {
    const nowMs = deps?.nowMs ?? Date.now();
    const evaluatedAt = new Date(nowMs).toISOString();
    const repeatMs = deps?.repeatMs ?? getAutoSmsRepeatMs();
    const enabled = deps?.enabled ?? isAutoSmsEnabled();
    const directoryFilePath = deps?.directoryFilePath ?? DIRECTORY_FILE;
    const stateFilePath = deps?.stateFilePath ?? STATE_FILE;
    const dispatchFn = deps?.dispatchSms ?? dispatchSmsAlerts;

    const directory = loadDirectory(directoryFilePath);
    const state = loadState(stateFilePath);
    state.lastEvaluatedAt = evaluatedAt;

    const criticalZones = zones.filter(isZoneCritical);
    const criticalIds = new Set(criticalZones.map((z) => z.id));

    // Clear cooldown records for zones that are no longer critical so a future spike alerts immediately
    let clearedCount = 0;
    for (const zoneId of Object.keys(state.zones)) {
      if (!criticalIds.has(zoneId)) {
        delete state.zones[zoneId];
        clearedCount += 1;
      }
    }

    const result: AutoSmsProcessResult = {
      evaluatedAt,
      criticalZonesCount: criticalZones.length,
      triggeredCount: 0,
      skippedCooldownCount: 0,
      skippedNoRecipientsCount: 0,
      clearedCount,
      events: [],
    };

    if (!enabled) {
      saveState(state, stateFilePath);
      for (const z of criticalZones) {
        result.events.push({ zoneId: z.id, zoneName: z.name, action: 'disabled' });
      }
      return result;
    }

    for (const zone of criticalZones) {
      const existing = state.zones[zone.id];
      const lastSentMs = existing ? Date.parse(existing.lastSentAt) : Number.NaN;
      const isRepeat = Boolean(existing && Number.isFinite(lastSentMs));

      if (isRepeat && nowMs - lastSentMs < repeatMs) {
        result.skippedCooldownCount += 1;
        result.events.push({
          zoneId: zone.id,
          zoneName: zone.name,
          action: 'cooldown_active',
          nextRepeatEligibleAt: new Date(lastSentMs + repeatMs).toISOString(),
        });
        continue;
      }

      const recipients = matchResidentsForZone(directory.residents, zone);
      if (recipients.length === 0) {
        result.skippedNoRecipientsCount += 1;
        result.events.push({
          zoneId: zone.id,
          zoneName: zone.name,
          action: 'no_recipients',
        });
        continue;
      }

      try {
        let banglaMessage: string;
        try {
          if (deps?.generateAlert) {
            const drafted = await deps.generateAlert(
              zone,
              Array.from(new Set(recipients.map((r) => r.occupation))),
            );
            banglaMessage = drafted.banglaSms;
          } else {
            const drafted = await generateErosionEarlyWarning({
              name: zone.name,
              district: zone.district,
              upazila: zone.upazila,
              riverName: zone.riverName,
              timeframe: zone.timeframe,
              conditionSummary: isRepeat
                ? `${zone.conditionSummary} (Situation remains critical — follow-up warning.)`
                : zone.conditionSummary,
              physicalScore: zone.physicalScore,
              mlRiskScore: zone.mlRiskScore,
              safetyOverride: zone.safetyOverride,
              hectaresAtRisk: zone.hectaresAtRisk,
              affectedFamilies: zone.affectedFamilies,
              infrastructureNotes: zone.infrastructureNotes,
              targetOccupations: Array.from(new Set(recipients.map((r) => r.occupation))),
            });
            banglaMessage = drafted.banglaSms;
          }
        } catch {
          // Never drop a critical-site alert just because Gemini drafting failed or timed out
          banglaMessage = buildFallbackBanglaSms(zone);
        }

        const summary = await dispatchFn(recipients, banglaMessage);
        const sentAt = new Date(nowMs).toISOString();

        // Only advance the 48-hour cooldown if at least one SMS was accepted/delivered
        if (summary.deliveredCount > 0) {
          const phoneById = new Map(recipients.map((r) => [r.id, r.phoneNumber]));
          const recipientRecords: AutoSmsRecipientRecord[] = summary.receipts.map((rec) => ({
            recipientId: rec.recipientId,
            fullName: rec.fullName,
            phoneNumber: phoneById.get(rec.recipientId) || rec.maskedPhone,
            occupation: rec.occupation,
            status: rec.status,
            providerSid: rec.providerSid,
            error: rec.error,
          }));

          state.zones[zone.id] = {
            zoneId: zone.id,
            zoneName: zone.name,
            district: zone.district,
            severity: zone.severity,
            hybridScore: zone.hybridScore,
            lastSentAt: sentAt,
            recipientCount: summary.totalTargeted,
            deliveredCount: summary.deliveredCount,
            failedCount: summary.failedCount,
            deliveryMode: summary.deliveryMode,
            lastSmsPreview: banglaMessage.slice(0, 280),
            repeatNumber: isRepeat ? (existing?.repeatNumber ?? 1) + 1 : 1,
            recipients: recipientRecords,
          };
          result.triggeredCount += 1;
          result.events.push({
            zoneId: zone.id,
            zoneName: zone.name,
            action: isRepeat ? 'repeat_sent' : 'sent',
            deliveredCount: summary.deliveredCount,
            failedCount: summary.failedCount,
            nextRepeatEligibleAt: new Date(nowMs + repeatMs).toISOString(),
          });
        } else {
          result.events.push({
            zoneId: zone.id,
            zoneName: zone.name,
            action: 'error',
            deliveredCount: 0,
            failedCount: summary.failedCount,
            error: 'Gateway did not deliver any messages for this critical corridor',
          });
        }

        logSecurityEvent('sms_dispatch', {
          severity: summary.deliveredCount > 0 ? 'info' : 'warn',
          reason: isRepeat
            ? 'Auto critical-site repeat SMS evaluated'
            : 'Auto critical-site initial SMS evaluated',
          meta: {
            zoneId: zone.id,
            deliveryMode: summary.deliveryMode,
            totalTargeted: summary.totalTargeted,
            deliveredCount: summary.deliveredCount,
            failedCount: summary.failedCount,
            isRepeat,
          },
        });
      } catch (err) {
        result.events.push({
          zoneId: zone.id,
          zoneName: zone.name,
          action: 'error',
          error: err instanceof Error ? err.message : 'Auto SMS dispatch error',
        });
      }
    }

    saveState(state, stateFilePath);
    return result;
  } finally {
    if (useLock) inFlight = false;
  }
}
