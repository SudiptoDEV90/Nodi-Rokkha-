import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  CloudDownload,
  MessageSquareWarning,
  RefreshCw,
  Satellite,
  Send,
  Upload,
} from 'lucide-react';
import type { ErosionZone } from '../types/nodi';
import { upsertErosionZone } from '../services/firestoreService';
import {
  fetchAutoSmsStatus,
  fetchLatestModelResult,
  fetchModelStatus,
  runModelFromCsv,
  scoreSingleCell,
  syncModelFromEarthEngine,
  type AutoSmsStatusResponse,
  type ModelRunResponse,
  type ModelStatusResponse,
} from '../services/apiService';

interface ModelEarthEngineTabProps {
  zones: ErosionZone[];
  zonesInDatabase: boolean;
  onJumpToAlert: (zoneId: string, zoneName: string, zoneOverride?: ErosionZone) => void;
  onFeedback: (msg: { type: 'ok' | 'err'; text: string } | null) => void;
}

const SEVERITY_BADGE: Record<string, string> = {
  critical: 'bg-[#c23b2b]/12 text-[#8f2418] border-[#c23b2b]/25',
  high: 'bg-amber-50 text-amber-900 border-amber-200',
  moderate: 'bg-sky-50 text-sky-900 border-sky-200',
  monitored: 'bg-stone-100 text-stone-700 border-stone-200',
};

export function ModelEarthEngineTab({
  zones,
  zonesInDatabase,
  onJumpToAlert,
  onFeedback,
}: ModelEarthEngineTabProps) {
  const [status, setStatus] = useState<ModelStatusResponse | null>(null);
  const [autoSms, setAutoSms] = useState<AutoSmsStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [runResult, setRunResult] = useState<ModelRunResponse | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [publishingZones, setPublishingZones] = useState(false);
  const [passDate, setPassDate] = useState('');

  // Single-cell what-if scorer state
  const [cellForm, setCellForm] = useState({
    land_frac: 0.72,
    loss_prev: 0.085,
    rain_next_monsoon: 1450,
    pop_density: 6.5,
  });
  const [cellScoring, setCellScoring] = useState(false);
  const [cellScore, setCellScore] = useState<{
    mlRiskScore: number;
    physicalScore: number;
    hybridScore: number;
    safetyOverride: boolean;
    severity: string;
    modelSource: string;
    trainedRows: number;
  } | null>(null);

  const loadStatusAndLatest = async () => {
    setStatusLoading(true);
    try {
      const [s, smsStat] = await Promise.all([
        fetchModelStatus(),
        fetchAutoSmsStatus().catch(() => null),
      ]);
      setStatus(s);
      if (smsStat) setAutoSms(smsStat);
      if (s.hasTrainedModel) {
        const latest = await fetchLatestModelResult();
        if (latest.available && latest.result) {
          setRunResult(latest.result);
        }
      }
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load model status.',
      });
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    void loadStatusAndLatest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSyncFromEarthEngine = async () => {
    setSyncing(true);
    onFeedback(null);
    try {
      const result = await syncModelFromEarthEngine();
      setRunResult(result);
      const [updatedStatus, smsStat] = await Promise.all([
        fetchModelStatus(),
        fetchAutoSmsStatus().catch(() => null),
      ]);
      setStatus(updatedStatus);
      if (smsStat) setAutoSms(smsStat);
      onFeedback({
        type: 'ok',
        text: `Synced ${result.metrics.cellCount} satellite cells from Earth Engine and scored ${result.zones.length} corridors (${result.alertCandidates.length} alert candidates). Critical corridors automatically trigger Bangla SMS with a 48h repeat rule.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Earth Engine sync failed.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleLoadLatest = async () => {
    onFeedback(null);
    try {
      const latest = await fetchLatestModelResult();
      if (!latest.available || !latest.result) {
        onFeedback({
          type: 'ok',
          text: 'No new Earth Engine or CSV run is cached on the server yet. Showing your currently active Observatory corridors below — upload an Earth Engine CSV or configure GEE secrets to run a fresh forecast.',
        });
        return;
      }
      setRunResult(latest.result);
      onFeedback({
        type: 'ok',
        text: `Loaded latest run from ${latest.result.metrics.source} (${latest.result.zones.length} corridors).`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not fetch latest model run.',
      });
    }
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv')) {
      onFeedback({ type: 'err', text: 'Please select a .csv file exported from gee_sentinel2_corridors.js.' });
      return;
    }
    if (file.size > 6_000_000) {
      onFeedback({ type: 'err', text: 'CSV file must be smaller than 6 MB.' });
      return;
    }

    setUploadingCsv(true);
    onFeedback(null);
    try {
      const csvText = await file.text();
      const result = await runModelFromCsv({
        csvText,
        filename: file.name,
        passDate: passDate.trim() || undefined,
      });
      setRunResult(result);
      const [updatedStatus, smsStat] = await Promise.all([
        fetchModelStatus(),
        fetchAutoSmsStatus().catch(() => null),
      ]);
      setStatus(updatedStatus);
      if (smsStat) setAutoSms(smsStat);
      onFeedback({
        type: 'ok',
        text: `Trained & scored ${result.metrics.cellCount} cells across ${result.zones.length} corridors from ${file.name}. Critical sites trigger automatic Bangla SMS (48h repeat if unchanged).`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to process Earth Engine CSV.',
      });
    } finally {
      setUploadingCsv(false);
    }
  };

  const handlePublishZones = async () => {
    if (!runResult || runResult.zones.length === 0) return;
    setPublishingZones(true);
    onFeedback(null);
    try {
      for (const zone of runResult.zones) {
        await upsertErosionZone(zone);
      }
      onFeedback({
        type: 'ok',
        text: `Published ${runResult.zones.length} updated erosion zones to Firestore. The live Observatory, map, and AI alert pipeline now reflect this model run.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to publish updated zones to Firestore.',
      });
    } finally {
      setPublishingZones(false);
    }
  };

  const handleScoreCell = async (e: React.FormEvent) => {
    e.preventDefault();
    setCellScoring(true);
    onFeedback(null);
    try {
      const scored = await scoreSingleCell(cellForm);
      setCellScore(scored);
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not score cell.',
      });
    } finally {
      setCellScoring(false);
    }
  };

  const ee = status?.earthEngine;

  // Derive fallback display rows from currently active Observatory zones so results are immediately inspectable
  const activeAlertCandidates = runResult
    ? runResult.alertCandidates
    : [...zones]
        .filter((z) => z.safetyOverride || z.severity === 'critical' || z.severity === 'high')
        .sort((a, b) => b.hybridScore - a.hybridScore)
        .map((z) => ({
          zoneId: z.id,
          zoneName: z.name,
          district: z.district,
          severity: z.severity,
          hybridScore: z.hybridScore,
          physicalScore: z.physicalScore,
          mlRiskScore: z.mlRiskScore,
          safetyOverride: z.safetyOverride,
          reason: z.safetyOverride
            ? 'Safety override active (severe physical bank retreat)'
            : z.severity === 'critical'
              ? 'Critical hybrid erosion risk (>= 80/100)'
              : 'High hybrid erosion risk (>= 65/100)',
        }));

  return (
    <div className="space-y-6">
      {/* Row 1: Earth Engine Sync Status + CSV Upload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Earth Engine Connection Card */}
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-[#0e5a6d]/10 text-[#0e5a6d] shrink-0">
                <Satellite className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold text-stone-900">
                  Google Earth Engine Live Sync
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Fetches Sentinel-2 dry-season MNDWI, CHIRPS monsoon rainfall, and GHSL population
                  density, retrains the hybrid model, and flags corridors needing Bangla alerts.
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium shrink-0 ${
                ee?.configured
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {statusLoading
                ? 'Checking...'
                : ee?.configured
                  ? 'Earth Engine Connected'
                  : 'Awaiting GEE Secrets'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
              <div className="text-stone-500 text-[11px]">Sync Interval</div>
              <div className="font-mono font-semibold text-stone-900 mt-0.5">
                {ee ? `Every ${ee.syncIntervalHours}h` : '—'}
              </div>
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
              <div className="text-stone-500 text-[11px]">Last Sync</div>
              <div className="font-mono font-semibold text-stone-900 mt-0.5 truncate">
                {ee?.lastSyncAt ? new Date(ee.lastSyncAt).toLocaleDateString() : 'Not yet'}
              </div>
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
              <div className="text-stone-500 text-[11px]">Last Cells</div>
              <div className="font-mono font-semibold text-stone-900 mt-0.5">
                {ee?.lastCellCount ? ee.lastCellCount.toLocaleString() : '0'}
              </div>
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
              <div className="text-stone-500 text-[11px]">Trained Rows</div>
              <div className="font-mono font-semibold text-stone-900 mt-0.5">
                {status?.activeModelTrainedRows
                  ? status.activeModelTrainedRows.toLocaleString()
                  : 'Baseline'}
              </div>
            </div>
          </div>

          {!ee?.configured && !statusLoading && (
            <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              To enable automatic live Earth Engine syncing, add server environment secrets{' '}
              <span className="font-mono font-semibold">GEE_PROJECT_ID</span>,{' '}
              <span className="font-mono font-semibold">GEE_CLIENT_EMAIL</span>, and{' '}
              <span className="font-mono font-semibold">GEE_PRIVATE_KEY</span> (optional:{' '}
              <span className="font-mono font-semibold">MODEL_SYNC_INTERVAL_HOURS</span>). Secrets
              are never entered in this browser UI. You can upload an exported Earth Engine CSV on
              the right anytime.
            </div>
          )}

          {ee?.lastSyncError && (
            <div className="p-3 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
              Last sync issue: {ee.lastSyncError}
            </div>
          )}

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={syncing || !ee?.configured}
              onClick={() => void handleSyncFromEarthEngine()}
              className="px-4 py-2.5 min-h-[42px] text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 inline-flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing Earth Engine...' : 'Sync from Earth Engine Now'}
            </button>
            <button
              type="button"
              onClick={() => void handleLoadLatest()}
              className="px-4 py-2.5 min-h-[42px] text-xs font-medium text-stone-800 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 inline-flex items-center gap-2"
            >
              <CloudDownload className="w-3.5 h-3.5" />
              Load Latest Run
            </button>
          </div>
        </div>

        {/* Upload Earth Engine CSV Card */}
        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-lg bg-stone-100 text-stone-700 shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-stone-900">
                Upload Earth Engine CSV
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Train and score immediately using a CSV exported by{' '}
                <span className="font-mono">model/gee_sentinel2_corridors.js</span>.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-stone-600 mb-1">
              Optional Satellite Pass Date (YYYY-MM-DD)
            </label>
            <input
              type="text"
              placeholder="e.g. 2026-03-31"
              value={passDate}
              onChange={(e) => setPassDate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
            />
          </div>

          <label
            className={`w-full px-4 py-3 min-h-[44px] rounded-lg border border-dashed text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              uploadingCsv
                ? 'bg-stone-100 border-stone-300 text-stone-500'
                : 'bg-stone-50 border-[#0e5a6d]/40 text-[#0e5a6d] hover:bg-[#0e5a6d]/5'
            }`}
          >
            <Upload className="w-4 h-4" />
            {uploadingCsv ? 'Training & Scoring CSV...' : 'Choose Earth Engine .csv File (max 6 MB)'}
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              disabled={uploadingCsv}
              onChange={(e) => void handleCsvFileChange(e)}
            />
          </label>

          <p className="text-[11px] text-stone-500 leading-relaxed">
            Hybrid formula: <span className="font-mono">0.55 × Physical + 0.45 × ML</span> (with
            safety override floor <span className="font-mono">≥ 85</span> when Physical ≥ 80).
          </p>
        </div>
      </div>

      {/* Row 2: Model Run Output & Publish Table (or Current Observatory Zones before first fresh run) */}
      {runResult ? (
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 mb-1">
                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                  New Model Run — Ready to Publish
                </span>
              </div>
              <h3 className="font-display text-lg font-semibold text-stone-900">
                Scored Corridors ({runResult.metrics.scoredYear})
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Source: {runResult.metrics.source} · {runResult.metrics.cellCount.toLocaleString()}{' '}
                cells · {runResult.metrics.labelledRows.toLocaleString()} labelled training rows
                {runResult.metrics.rocAuc !== undefined && (
                  <> · Time-split ROC-AUC {runResult.metrics.rocAuc}</>
                )}
                {runResult.metrics.prAuc !== undefined && (
                  <> · PR-AUC {runResult.metrics.prAuc}</>
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={publishingZones}
              onClick={() => void handlePublishZones()}
              className="px-4 py-2.5 min-h-[42px] text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 inline-flex items-center gap-2 shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              {publishingZones ? 'Publishing...' : 'Publish Updated Zones to Firestore'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500 text-[11px]">
                  <th className="py-2 pr-4 font-medium">Corridor</th>
                  <th className="py-2 px-2 font-medium text-right">Phys</th>
                  <th className="py-2 px-2 font-medium text-right">ML</th>
                  <th className="py-2 px-2 font-medium text-right">Hybrid</th>
                  <th className="py-2 px-2 font-medium">Severity</th>
                  <th className="py-2 px-2 font-medium text-right">Ha at Risk</th>
                  <th className="py-2 px-2 font-medium text-right">Families</th>
                  <th className="py-2 pl-2 font-medium text-right">p90 Loss</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {runResult.table.map((row) => (
                  <tr key={row.corridor_id} className="hover:bg-stone-50">
                    <td className="py-2.5 pr-4">
                      <div className="font-medium text-stone-900">{row.name}</div>
                      <div className="text-[11px] text-stone-500 font-mono">
                        {row.high_cells}/{row.cells} high cells
                        {row.safetyOverride ? ' · OVERRIDE ACTIVE' : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                      {row.physicalScore}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                      {row.mlRiskScore}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-stone-900">
                      {row.hybridScore}
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium capitalize ${
                          SEVERITY_BADGE[row.severity] || SEVERITY_BADGE.monitored
                        }`}
                      >
                        {row.severity}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                      {row.hectaresAtRisk.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                      {row.affectedFamilies.toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                      {(row.loss_p90 * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Coefficients summary */}
          <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-mono text-stone-600">
            <span className="text-stone-500">Standardized weights:</span>
            {Object.entries(runResult.metrics.coefficients).map(([feat, val]) => (
              <span
                key={feat}
                className="px-2 py-0.5 bg-stone-100 border border-stone-200 rounded"
              >
                {feat}: {val >= 0 ? `+${val.toFixed(3)}` : val.toFixed(3)}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-2 mb-1">
                <span className="px-2 py-0.5 rounded bg-stone-100 border border-stone-200 text-[10px] font-semibold uppercase tracking-wide text-stone-600">
                  {zonesInDatabase ? 'Currently Published in Firestore' : 'Baseline Observatory Data'}
                </span>
              </div>
              <h3 className="font-display text-lg font-semibold text-stone-900">
                Active Corridor Scores ({zones.length})
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Showing your current live Observatory zones below. Sync from Earth Engine or upload
                a CSV exported from <span className="font-mono">model/gee_sentinel2_corridors.js</span>{' '}
                to compute and preview a new model run before publishing.
              </p>
            </div>
          </div>

          {zones.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500 text-[11px]">
                    <th className="py-2 pr-4 font-medium">Corridor</th>
                    <th className="py-2 px-2 font-medium text-right">Phys</th>
                    <th className="py-2 px-2 font-medium text-right">ML</th>
                    <th className="py-2 px-2 font-medium text-right">Hybrid</th>
                    <th className="py-2 px-2 font-medium">Severity</th>
                    <th className="py-2 px-2 font-medium text-right">Ha at Risk</th>
                    <th className="py-2 px-2 font-medium text-right">Families</th>
                    <th className="py-2 pl-2 font-medium text-right">Pass Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {[...zones]
                    .sort((a, b) => b.hybridScore - a.hybridScore)
                    .map((z) => (
                      <tr key={z.id} className="hover:bg-stone-50">
                        <td className="py-2.5 pr-4">
                          <div className="font-medium text-stone-900">{z.name}</div>
                          <div className="text-[11px] text-stone-500">
                            {z.district} · {z.riverName}
                            {z.safetyOverride ? ' · OVERRIDE ACTIVE' : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {z.physicalScore}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {z.mlRiskScore}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-stone-900">
                          {z.hybridScore}
                        </td>
                        <td className="py-2.5 px-2">
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium capitalize ${
                              SEVERITY_BADGE[z.severity] || SEVERITY_BADGE.monitored
                            }`}
                          >
                            {z.severity}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {z.hectaresAtRisk.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {z.affectedFamilies.toLocaleString()}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-stone-600">
                          {z.satellitePassDate}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Row 3: Alert Candidates + Single-Cell What-If Scorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Alert Candidates */}
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#c23b2b]" />
            <h3 className="font-display text-lg font-semibold text-stone-900">
              Alert Candidates ({activeAlertCandidates.length})
            </h3>
          </div>
          <p className="text-xs text-stone-500">
            Corridors rated <strong>Critical (≥ 80)</strong> or under <strong>Safety Override</strong>{' '}
            trigger automatic Bangla SMS immediately to matching verified residents and repeat every{' '}
            {autoSms?.repeatHours ?? 48} hours while unchanged. High-risk corridors can also be
            reviewed and sent manually below.
          </p>

          {activeAlertCandidates.length === 0 ? (
            <div className="p-4 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-600">
              No corridors exceeded the alert threshold.
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {activeAlertCandidates.map((cand) => (
                <div
                  key={cand.zoneId}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-900 flex items-center gap-2">
                      {cand.zoneName}
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-medium capitalize ${
                          SEVERITY_BADGE[cand.severity] || SEVERITY_BADGE.high
                        }`}
                      >
                        {cand.severity} · {cand.hybridScore}/100
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 mt-0.5">{cand.reason}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const fromRun = runResult?.zones.find((z) => z.id === cand.zoneId);
                      const override: ErosionZone | undefined = fromRun
                        ? { ...fromRun }
                        : zones.find((z) => z.id === cand.zoneId);
                      onJumpToAlert(cand.zoneId, cand.zoneName, override);
                    }}
                    className="px-3 py-2 min-h-[36px] text-xs font-medium text-white bg-[#c23b2b] rounded-lg hover:bg-[#9f2c1f] inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Draft Bangla SMS Alert
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Single-Cell What-If Scorer */}
        <form
          onSubmit={(e) => void handleScoreCell(e)}
          className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#0e5a6d]" />
            <h3 className="font-display text-lg font-semibold text-stone-900">
              Single-Cell What-If Scorer
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-stone-600 mb-1">land_frac (0–1)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={cellForm.land_frac}
                onChange={(e) => setCellForm({ ...cellForm, land_frac: Number(e.target.value) })}
                className="w-full px-2.5 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-600 mb-1">loss_prev (0–1)</label>
              <input
                type="number"
                step="0.005"
                min="0"
                max="1"
                value={cellForm.loss_prev}
                onChange={(e) => setCellForm({ ...cellForm, loss_prev: Number(e.target.value) })}
                className="w-full px-2.5 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-600 mb-1">rain_next_monsoon (mm)</label>
              <input
                type="number"
                step="10"
                min="0"
                max="10000"
                value={cellForm.rain_next_monsoon}
                onChange={(e) =>
                  setCellForm({ ...cellForm, rain_next_monsoon: Number(e.target.value) })
                }
                className="w-full px-2.5 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-600 mb-1">pop_density (/ha)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100000"
                value={cellForm.pop_density}
                onChange={(e) => setCellForm({ ...cellForm, pop_density: Number(e.target.value) })}
                className="w-full px-2.5 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={cellScoring}
            className="w-full px-4 py-2.5 min-h-[40px] text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50"
          >
            {cellScoring ? 'Scoring...' : 'Score Cell Risk'}
          </button>

          {cellScore && (
            <div className="p-3.5 rounded-lg bg-stone-50 border border-stone-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-stone-700">Hybrid Risk Score</span>
                <span className="font-mono font-semibold text-base text-stone-900">
                  {cellScore.hybridScore}/100
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-stone-600">
                <span>Phys {cellScore.physicalScore}</span>
                <span>·</span>
                <span>ML {cellScore.mlRiskScore}</span>
                <span>·</span>
                <span className="capitalize">{cellScore.severity}</span>
                {cellScore.safetyOverride && (
                  <span className="text-[#8f2418] font-semibold">· OVERRIDE</span>
                )}
              </div>
              <div className="text-[10px] text-stone-500">
                {cellScore.trainedRows > 0
                  ? `Scored using trained model (${cellScore.trainedRows} rows)`
                  : 'Scored using calibrated baseline (upload CSV or sync GEE to retrain)'}
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Row 4: Automatic Critical-Site SMS Status & 48h Repeat Tracker */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-lg bg-[#c23b2b]/10 text-[#c23b2b] shrink-0">
              <MessageSquareWarning className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-stone-900">
                Automatic Critical-Site Bangla SMS
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Sends immediately via your custom SMS API gateway when the model flags a critical
                site, then repeats every {autoSms?.repeatHours ?? 48} hours if it remains critical.
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium shrink-0 ${
              autoSms?.gatewayConfigured && autoSms.enabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {autoSms?.gatewayConfigured
              ? autoSms.enabled
                ? 'Custom SMS Gateway Live'
                : 'Auto-SMS Paused'
              : 'Gateway Preview Mode'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
            <div className="text-stone-500 text-[11px]">Repeat Cooldown</div>
            <div className="font-mono font-semibold text-stone-900 mt-0.5">
              Every {autoSms?.repeatHours ?? 48}h
            </div>
          </div>
          <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
            <div className="text-stone-500 text-[11px]">Synced Verified Phones</div>
            <div className="font-mono font-semibold text-stone-900 mt-0.5">
              {autoSms ? autoSms.syncedRecipientCount.toLocaleString() : '—'}
            </div>
          </div>
          <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
            <div className="text-stone-500 text-[11px]">Active Critical Alerts</div>
            <div className="font-mono font-semibold text-stone-900 mt-0.5">
              {autoSms ? autoSms.trackedCriticalZones.length : 0}
            </div>
          </div>
          <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
            <div className="text-stone-500 text-[11px]">Last Checked</div>
            <div className="font-mono font-semibold text-stone-900 mt-0.5 truncate">
              {autoSms?.lastEvaluatedAt
                ? new Date(autoSms.lastEvaluatedAt).toLocaleDateString()
                : 'Not yet'}
            </div>
          </div>
        </div>

        {autoSms && autoSms.trackedCriticalZones.length > 0 ? (
          <div className="space-y-3">
            {autoSms.trackedCriticalZones.map((item) => (
              <div
                key={item.zoneId}
                className="p-3.5 text-xs border border-stone-200 rounded-lg bg-stone-50/50 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-stone-900">
                      {item.zoneName} ({item.district}) · Hybrid {item.hybridScore}/100
                    </div>
                    <div className="text-[11px] text-stone-500 font-mono mt-0.5">
                      Alert #{item.repeatNumber} · Sent {item.deliveredCount}/{item.recipientCount} ·{' '}
                      Last: {new Date(item.lastSentAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-stone-600">
                    {item.cooldownActive
                      ? `Next repeat after ${new Date(item.nextRepeatEligibleAt).toLocaleString()}`
                      : 'Eligible to repeat on next check'}
                  </div>
                </div>

                {item.lastSmsPreview && (
                  <div className="p-2.5 rounded-md bg-white border border-stone-200 font-bengali text-stone-800 leading-relaxed">
                    {item.lastSmsPreview}
                  </div>
                )}

                {item.recipients && item.recipients.length > 0 && (
                  <div className="overflow-x-auto bg-white border border-stone-200 rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-stone-200 text-stone-500 bg-stone-50">
                          <th className="py-1.5 px-3 font-medium">Member</th>
                          <th className="py-1.5 px-3 font-medium">Phone Number</th>
                          <th className="py-1.5 px-3 font-medium">Occupation</th>
                          <th className="py-1.5 px-3 font-medium text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {item.recipients.map((rec) => (
                          <tr key={`${item.zoneId}-${rec.recipientId}`}>
                            <td className="py-1.5 px-3 font-medium text-stone-900">
                              {rec.fullName}
                            </td>
                            <td className="py-1.5 px-3 font-mono text-stone-800">
                              {rec.phoneNumber}
                            </td>
                            <td className="py-1.5 px-3 text-stone-600">{rec.occupation}</td>
                            <td className="py-1.5 px-3 text-right">
                              <span
                                className={`inline-block px-2 py-0.5 rounded font-mono text-[10px] font-semibold ${
                                  rec.status === 'failed'
                                    ? 'bg-[#c23b2b]/10 text-[#8f2418]'
                                    : 'bg-emerald-50 text-emerald-800'
                                }`}
                              >
                                {rec.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-stone-500">
            No critical-site auto-SMS dispatches recorded yet. Once approved resident numbers are
            synced and a model run detects a critical corridor, alerts dispatch automatically.
          </p>
        )}
      </div>
    </div>
  );
}
