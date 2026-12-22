/**
 * server/erosionModel.ts
 * Exact TypeScript port of model/nodi_model_core.py — Nodi Rokkha hybrid erosion model.
 *
 * Uses the exact same constants, StandardScaler + L2-regularized LogisticRegression
 * (solved via IRLS / Newton-Raphson with exact 5x5 Gaussian elimination), hybrid blend,
 * safety override, severity cutoffs, and Firestore validation rules as the Python kit.
 */

export const MODEL_FEATURES = [
  'land_frac',
  'loss_prev',
  'rain_next_monsoon',
  'pop_density',
] as const;

// Constants mirrored from web app (server/gemini.ts & AdminCmsPanel.tsx)
export const W_PHYS = 0.55;
export const W_ML = 0.45;
export const W_PHYS_OVR = 0.65;
export const W_ML_OVR = 0.35;
export const OVERRIDE_FLOOR = 85;

// Model configuration mirrored from nodi_model_core.py
export const PHYS_SATURATION = 0.1;
export const OVERRIDE_PHYSICAL = 80;
export const CELL_HIGH_HYBRID = 55;
export const TOP_SHARE = 0.2;
export const SEVERITY_CUTS: ReadonlyArray<readonly [SeverityLevel, number]> = [
  ['critical', 80],
  ['high', 65],
  ['moderate', 45],
];
export const CELL_HA = 25;
export const HOUSEHOLD_SIZE = 4.5;

const MAX_CSV_ROWS = 50_000;

export type SeverityLevel = 'critical' | 'high' | 'moderate' | 'monitored';

export interface CorridorMeta {
  id: string;
  name: string;
  district: string;
  upazila: string;
  river: string;
  timeframe: string;
  infra: string;
  lat: number;
  lon: number;
}

export const CORRIDORS: ReadonlyArray<CorridorMeta> = [
  {
    id: 'gaibandha-fulchhari-2026',
    name: 'Fulchhari — Kamarjani Jamuna Reach',
    district: 'Gaibandha',
    upazila: 'Fulchhari',
    river: 'Jamuna',
    timeframe: 'Monsoon 2026 Forecast (CEGIS)',
    infra: '2 schools, 3 mosques, 1 community clinic, 4.2 km earthen embankment',
    lat: 25.1956,
    lon: 89.6228,
  },
  {
    id: 'sirajganj-kazipur-2026',
    name: 'Kazipur — Meghai Char Embankment',
    district: 'Sirajganj',
    upazila: 'Kazipur',
    river: 'Jamuna',
    timeframe: 'July–September 2026 Monsoon Window',
    infra: '1 cyclone shelter approach road, 2 rural markets, 180 tube wells',
    lat: 24.6435,
    lon: 89.6512,
  },
  {
    id: 'shariatpur-naria-2024',
    name: 'Naria — Mulfatganj Padma Right Bank',
    district: 'Shariatpur',
    upazila: 'Naria',
    river: 'Padma',
    timeframe: 'August–October 2024 (Historical & Ongoing Watch)',
    infra: 'Upazila health complex perimeter, ferry ghat, 1.8 km paved road',
    lat: 23.3045,
    lon: 90.3982,
  },
  {
    id: 'kurigram-chilmari-2025',
    name: 'Chilmari — Ramna Brahmaputra Bend',
    district: 'Kurigram',
    upazila: 'Chilmari',
    river: 'Jamuna',
    timeframe: 'June–September 2025–2026 Active Season',
    infra: 'Chilmari river port approach, 3 primary schools, cattle grazing chars',
    lat: 25.5567,
    lon: 89.6714,
  },
  {
    id: 'chandpur-haimchar-2025',
    name: 'Haimchar — Lower Meghna Confluence',
    district: 'Chandpur',
    upazila: 'Haimchar',
    river: 'Meghna',
    timeframe: 'September–November 2025 Tidal Surge Window',
    infra: 'Fish landing station, 1 madrasa, coastal polder toe',
    lat: 23.0715,
    lon: 90.6311,
  },
  {
    id: 'lalmonirhat-hatibandha-2024',
    name: 'Hatibandha — Teesta Barrage Downstream',
    district: 'Lalmonirhat',
    upazila: 'Hatibandha',
    river: 'Teesta',
    timeframe: 'July–August 2024 Flash Flood & 2026 Watch',
    infra: '2 rural culverts, agricultural seedbeds, 1 community clinic',
    lat: 26.1128,
    lon: 89.1376,
  },
];

export interface CellRow {
  corridor_id: string;
  segment_id: string;
  river: string;
  lat: number;
  lon: number;
  year: number;
  land_frac: number;
  loss_prev: number;
  rain_next_monsoon: number | null;
  pop_density: number;
  loss_next?: number | null;
  label_high_risk?: number | null;
}

export interface ScoredCell extends CellRow {
  rain_filled: number;
  ml100: number;
  phys100: number;
  cell_override: boolean;
  cell_hybrid: number;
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
  severity: SeverityLevel;
  hectaresAtRisk: number;
  affectedFamilies: number;
  loss_p90: number;
}

export interface GeneratedErosionZone {
  id: string;
  name: string;
  district: string;
  upazila: string;
  riverName: string;
  timeframe: string;
  conditionSummary: string;
  severity: SeverityLevel;
  physicalScore: number;
  mlRiskScore: number;
  hybridScore: number;
  safetyOverride: boolean;
  hectaresAtRisk: number;
  affectedFamilies: number;
  infrastructureNotes: string;
  latitude: number;
  longitude: number;
  satellitePassDate: string;
}

export interface ModelBundle {
  source: string;
  trainedAt: string;
  rows: number;
  means: [number, number, number, number];
  stds: [number, number, number, number];
  weights: [number, number, number, number];
  intercept: number;
  rainClim: Record<string, number>;
  rainMean: number;
  coefficients: Record<(typeof MODEL_FEATURES)[number], number>;
}

export interface ModelRunMetrics {
  source: string;
  isSynthetic: boolean;
  scoredYear: number;
  cellCount: number;
  corridorCount: number;
  labelledRows: number;
  coefficients: Record<(typeof MODEL_FEATURES)[number], number>;
  rocAuc?: number;
  prAuc?: number;
  runAt: string;
}

export interface AlertCandidate {
  zoneId: string;
  zoneName: string;
  district: string;
  severity: SeverityLevel;
  hybridScore: number;
  physicalScore: number;
  mlRiskScore: number;
  safetyOverride: boolean;
  reason: string;
}

export interface ModelRunResult {
  zones: GeneratedErosionZone[];
  table: CorridorScoreRow[];
  metrics: ModelRunMetrics;
  alertCandidates: AlertCandidate[];
  bundle: ModelBundle;
}

// --- Core numeric helpers (matching nodi_model_core.py exactly) ---
export function jsRound(x: number): number {
  return Math.floor(x + 0.5);
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function physical100(lossPrev: number): number {
  return 100 * clamp(lossPrev / PHYS_SATURATION, 0, 1);
}

export function blendScores(phys: number, ml: number, override: boolean): number {
  if (override) {
    return Math.max(OVERRIDE_FLOOR, jsRound(W_PHYS_OVR * phys + W_ML_OVR * ml));
  }
  return jsRound(W_PHYS * phys + W_ML * ml);
}

export function severityOf(hybrid: number): SeverityLevel {
  for (const [name, cut] of SEVERITY_CUTS) {
    if (hybrid >= cut) return name;
  }
  return 'monitored';
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dp = p2 - p1;
  const dl = toRad(lon2 - lon1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

function sigmoid(z: number): number {
  if (z >= 0) {
    const e = Math.exp(-z);
    return 1 / (1 + e);
  }
  const e = Math.exp(z);
  return e / (1 + e);
}

function percentile(values: number[], pct: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const idx = (pct / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

// --- Linear algebra helper: solve small dense symmetric linear system (Gaussian elimination with partial pivoting) ---
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > best) {
        best = val;
        pivot = r;
      }
    }
    if (best < 1e-12) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

// --- Fit Standardized L2-Regularized Logistic Regression (C = 1.0, lambda = 1.0 on weights, unpenalized intercept) ---
export function fitCellModel(rows: CellRow[], source: string): ModelBundle {
  const labelled = rows.filter(
    (r) =>
      r.label_high_risk !== undefined &&
      r.label_high_risk !== null &&
      Number.isFinite(r.label_high_risk),
  );
  if (labelled.length < 10) {
    throw new Error(
      `Need at least 10 labelled cell-year rows to train the model (got ${labelled.length}).`,
    );
  }

  // Fill rain climatology by segment_id, fallback to global mean
  const rainSumBySeg = new Map<string, { sum: number; count: number }>();
  let globalRainSum = 0;
  let globalRainCount = 0;
  for (const r of labelled) {
    if (r.rain_next_monsoon !== null && Number.isFinite(r.rain_next_monsoon)) {
      const cur = rainSumBySeg.get(r.segment_id) || { sum: 0, count: 0 };
      cur.sum += r.rain_next_monsoon;
      cur.count += 1;
      rainSumBySeg.set(r.segment_id, cur);
      globalRainSum += r.rain_next_monsoon;
      globalRainCount += 1;
    }
  }
  const rainMean = globalRainCount > 0 ? globalRainSum / globalRainCount : 1250;
  const rainClim: Record<string, number> = {};
  for (const [seg, entry] of rainSumBySeg.entries()) {
    rainClim[seg] = entry.sum / entry.count;
  }

  const X: [number, number, number, number][] = labelled.map((r) => [
    r.land_frac,
    r.loss_prev,
    r.rain_next_monsoon !== null && Number.isFinite(r.rain_next_monsoon)
      ? r.rain_next_monsoon
      : (rainClim[r.segment_id] ?? rainMean),
    r.pop_density,
  ]);
  const y = labelled.map((r) => (Number(r.label_high_risk) >= 0.5 ? 1 : 0));

  const n = X.length;
  const means: [number, number, number, number] = [0, 0, 0, 0];
  for (const row of X) {
    for (let j = 0; j < 4; j++) means[j] += row[j];
  }
  for (let j = 0; j < 4; j++) means[j] /= n;

  const stds: [number, number, number, number] = [0, 0, 0, 0];
  for (const row of X) {
    for (let j = 0; j < 4; j++) stds[j] += (row[j] - means[j]) ** 2;
  }
  for (let j = 0; j < 4; j++) {
    const s = Math.sqrt(stds[j] / n);
    stds[j] = s > 1e-8 ? s : 1;
  }

  const Xs = X.map((row) => [
    (row[0] - means[0]) / stds[0],
    (row[1] - means[1]) / stds[1],
    (row[2] - means[2]) / stds[2],
    (row[3] - means[3]) / stds[3],
  ]);

  // Handle degenerate single-class label edge case cleanly
  const posCount = y.reduce<number>((a, b) => a + b, 0);
  let weights: [number, number, number, number] = [0, 0, 0, 0];
  let intercept = 0;

  if (posCount === 0 || posCount === n) {
    const p = clamp(posCount / n, 0.01, 0.99);
    intercept = Math.log(p / (1 - p));
  } else {
    // theta = [w0, w1, w2, w3, b], L2 penalty lambda = 1.0 on w0..w3 (matches sklearn C=1.0)
    const lambda = 1.0;
    const theta = [0, 0, 0, 0, Math.log(posCount / (n - posCount))];

    for (let iter = 0; iter < 30; iter++) {
      const grad = [0, 0, 0, 0, 0];
      const H = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);

      for (let i = 0; i < n; i++) {
        const xi = Xs[i];
        const z =
          theta[0] * xi[0] +
          theta[1] * xi[1] +
          theta[2] * xi[2] +
          theta[3] * xi[3] +
          theta[4];
        const p = sigmoid(z);
        const w = Math.max(p * (1 - p), 1e-6);
        const diff = p - y[i];
        const phi = [xi[0], xi[1], xi[2], xi[3], 1];

        for (let j = 0; j < 5; j++) {
          grad[j] += diff * phi[j];
          for (let k = j; k < 5; k++) {
            H[j][k] += w * phi[j] * phi[k];
          }
        }
      }

      for (let j = 0; j < 5; j++) {
        for (let k = 0; k < j; k++) H[j][k] = H[k][j];
        if (j < 4) {
          grad[j] += lambda * theta[j];
          H[j][j] += lambda;
        } else {
          H[j][j] += 1e-6;
        }
      }

      const step = solveLinearSystem(H, grad);
      if (!step) break;
      let maxStep = 0;
      for (let j = 0; j < 5; j++) {
        const clampedStep = clamp(step[j], -4, 4);
        theta[j] -= clampedStep;
        if (Math.abs(clampedStep) > maxStep) maxStep = Math.abs(clampedStep);
      }
      if (maxStep < 1e-6) break;
    }

    weights = [theta[0], theta[1], theta[2], theta[3]];
    intercept = theta[4];
  }

  return {
    source,
    trainedAt: new Date().toISOString(),
    rows: n,
    means,
    stds,
    weights,
    intercept,
    rainClim,
    rainMean,
    coefficients: {
      land_frac: Number(weights[0].toFixed(3)),
      loss_prev: Number(weights[1].toFixed(3)),
      rain_next_monsoon: Number(weights[2].toFixed(3)),
      pop_density: Number(weights[3].toFixed(3)),
    },
  };
}

function predictProba(
  bundle: ModelBundle,
  landFrac: number,
  lossPrev: number,
  rain: number,
  popDensity: number,
): number {
  const x = [landFrac, lossPrev, rain, popDensity];
  let z = bundle.intercept;
  for (let j = 0; j < 4; j++) {
    z += bundle.weights[j] * ((x[j] - bundle.means[j]) / bundle.stds[j]);
  }
  return sigmoid(z);
}

export function scoreCells(bundle: ModelBundle, cells: CellRow[]): ScoredCell[] {
  return cells.map((c) => {
    const rainFilled =
      bundle.rainClim[c.segment_id] ??
      (c.rain_next_monsoon !== null && Number.isFinite(c.rain_next_monsoon)
        ? c.rain_next_monsoon
        : bundle.rainMean);
    const ml100 = 100 * predictProba(bundle, c.land_frac, c.loss_prev, rainFilled, c.pop_density);
    const phys100 = physical100(c.loss_prev);
    const cellOverride = phys100 >= OVERRIDE_PHYSICAL;
    const cellHybrid = blendScores(phys100, ml100, cellOverride);
    return {
      ...c,
      rain_filled: rainFilled,
      ml100,
      phys100,
      cell_override: cellOverride,
      cell_hybrid: cellHybrid,
    };
  });
}

export function computeCorridorTable(
  scored: ScoredCell[],
  corridors: ReadonlyArray<CorridorMeta> = CORRIDORS,
  cellHa = CELL_HA,
): CorridorScoreRow[] {
  const byId = new Map<string, ScoredCell[]>();
  for (const s of scored) {
    const list = byId.get(s.corridor_id) || [];
    list.push(s);
    byId.set(s.corridor_id, list);
  }
  const metaMap = new Map(corridors.map((c) => [c.id, c]));

  const rows: CorridorScoreRow[] = [];
  for (const [cid, group] of byId.entries()) {
    const nTop = Math.max(1, Math.ceil(group.length * TOP_SHARE));
    const lossVals = group.map((g) => g.loss_prev);
    const lossP90 = percentile(lossVals, 90);
    const physical = jsRound(physical100(lossP90));
    const topMl = group
      .map((g) => g.ml100)
      .sort((a, b) => b - a)
      .slice(0, nTop);
    const ml = jsRound(topMl.reduce((a, b) => a + b, 0) / topMl.length);
    const override = physical >= OVERRIDE_PHYSICAL;
    const hybrid = blendScores(physical, ml, override);
    const highCells = group.filter((g) => g.cell_hybrid >= CELL_HIGH_HYBRID);
    const hectaresAtRisk = jsRound(
      highCells.reduce((acc, g) => acc + g.land_frac, 0) * cellHa,
    );
    const affectedFamilies = jsRound(
      highCells.reduce((acc, g) => acc + g.pop_density * cellHa, 0) / HOUSEHOLD_SIZE,
    );

    rows.push({
      corridor_id: cid,
      name: metaMap.get(cid)?.name || cid,
      cells: group.length,
      high_cells: highCells.length,
      physicalScore: physical,
      mlRiskScore: ml,
      hybridScore: hybrid,
      safetyOverride: override,
      severity: severityOf(hybrid),
      hectaresAtRisk,
      affectedFamilies,
      loss_p90: lossP90,
    });
  }
  return rows.sort((a, b) => b.hybridScore - a.hybridScore);
}

// --- Exact Firestore isValidErosionZone() validation parity ---
export function validateZoneRecord(z: GeneratedErosionZone): string[] {
  const bad: string[] = [];
  const checkStr = (k: keyof GeneratedErosionZone, lo: number, hi: number) => {
    const v = z[k];
    if (typeof v !== 'string' || v.length < lo || v.length > hi) {
      bad.push(`${k} must be text of ${lo}-${hi} chars`);
    }
  };
  const checkNum = (k: keyof GeneratedErosionZone, lo: number, hi: number) => {
    const v = z[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) {
      bad.push(`${k} must be a number in [${lo}, ${hi}]`);
    }
  };
  checkStr('name', 2, 120);
  checkStr('district', 2, 80);
  checkStr('upazila', 2, 80);
  checkStr('riverName', 2, 60);
  checkStr('timeframe', 2, 80);
  checkStr('conditionSummary', 5, 1000);
  checkStr('infrastructureNotes', 0, 300);
  checkStr('satellitePassDate', 4, 40);
  checkNum('physicalScore', 0, 100);
  checkNum('mlRiskScore', 0, 100);
  checkNum('hybridScore', 0, 100);
  checkNum('hectaresAtRisk', 0, 1_000_000);
  checkNum('affectedFamilies', 0, 10_000_000);
  checkNum('latitude', 20, 27);
  checkNum('longitude', 88, 93);
  if (!['critical', 'high', 'moderate', 'monitored'].includes(z.severity)) {
    bad.push('severity invalid');
  }
  if (typeof z.safetyOverride !== 'boolean') {
    bad.push('safetyOverride must be boolean');
  }
  return bad;
}

export function toZoneRecords(
  table: CorridorScoreRow[],
  year: number,
  source: string,
  passDate?: string,
  corridors: ReadonlyArray<CorridorMeta> = CORRIDORS,
): GeneratedErosionZone[] {
  const metaMap = new Map(corridors.map((c) => [c.id, c]));
  const effectivePassDate = passDate || `${year}-03-31`;

  const out: GeneratedErosionZone[] = [];
  for (const r of table) {
    const c = metaMap.get(r.corridor_id);
    if (!c) continue;
    const summary =
      `Model run on ${source || 'supplied data'}: ${r.high_cells} of ${r.cells} cells (500 m) rated High. ` +
      `Land lost to water last dry season reaches ${(r.loss_p90 * 100).toFixed(1)}% of a cell at the 90th percentile. ` +
      `${r.safetyOverride ? 'Safety override active: severe bank retreat detected. ' : ''}` +
      'Machine-written summary — review before publishing SMS alerts.';

    const rec: GeneratedErosionZone = {
      id: c.id,
      name: c.name,
      district: c.district,
      upazila: c.upazila,
      riverName: c.river,
      timeframe: c.timeframe,
      conditionSummary: summary.slice(0, 1000),
      severity: r.severity,
      physicalScore: r.physicalScore,
      mlRiskScore: r.mlRiskScore,
      hybridScore: r.hybridScore,
      safetyOverride: r.safetyOverride,
      hectaresAtRisk: r.hectaresAtRisk,
      affectedFamilies: r.affectedFamilies,
      infrastructureNotes: c.infra.slice(0, 300),
      latitude: Number(c.lat.toFixed(4)),
      longitude: Number(c.lon.toFixed(4)),
      satellitePassDate: effectivePassDate.slice(0, 40),
    };
    const probs = validateZoneRecord(rec);
    if (probs.length > 0) {
      throw new Error(`Zone ${rec.id} failed Firestore rule validation: ${probs.join('; ')}`);
    }
    out.push(rec);
  }
  return out;
}

// --- Optional ROC-AUC / PR-AUC time-split validation (when >= 3 labelled years exist) ---
function computeRocAuc(yTrue: number[], scores: number[]): number | undefined {
  const pos = yTrue.filter((y) => y === 1).length;
  const neg = yTrue.length - pos;
  if (pos === 0 || neg === 0) return undefined;
  const pairs = scores.map((s, i) => ({ s, y: yTrue[i] })).sort((a, b) => b.s - a.s);
  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let auc = 0;
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].y === 1) tp += 1;
    else fp += 1;
    if (i === pairs.length - 1 || pairs[i + 1].s !== pairs[i].s) {
      auc += (fp - prevFp) * ((tp + prevTp) / 2);
      prevTp = tp;
      prevFp = fp;
    }
  }
  return Number((auc / (pos * neg)).toFixed(3));
}

function computePrAuc(yTrue: number[], scores: number[]): number | undefined {
  const pos = yTrue.filter((y) => y === 1).length;
  if (pos === 0 || pos === yTrue.length) return undefined;
  const pairs = scores.map((s, i) => ({ s, y: yTrue[i] })).sort((a, b) => b.s - a.s);
  let tp = 0;
  let fp = 0;
  let ap = 0;
  let prevRecall = 0;
  for (const p of pairs) {
    if (p.y === 1) tp += 1;
    else fp += 1;
    const recall = tp / pos;
    const precision = tp / (tp + fp);
    ap += (recall - prevRecall) * precision;
    prevRecall = recall;
  }
  return Number(ap.toFixed(3));
}

export function identifyAlertCandidates(zones: GeneratedErosionZone[]): AlertCandidate[] {
  return zones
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
        ? 'Safety override triggered (severe physical bank retreat)'
        : z.severity === 'critical'
          ? 'Critical hybrid erosion risk (>= 80/100)'
          : 'High hybrid erosion risk (>= 65/100)',
    }));
}

export function trainAndRunModel(
  allRows: CellRow[],
  options: {
    source: string;
    isSynthetic?: boolean;
    existingBundle?: ModelBundle | null;
    passDate?: string;
    year?: number;
    cellHa?: number;
  },
): ModelRunResult {
  const usable = allRows.filter((r) => r.land_frac > 0.1);
  if (usable.length === 0) {
    throw new Error('No riverbank cells with land_frac > 0.1 were found in the dataset.');
  }

  // Optional time-split validation on labelled years
  const labelledYears = Array.from(
    new Set(
      usable
        .filter((r) => r.label_high_risk !== null && r.label_high_risk !== undefined)
        .map((r) => r.year),
    ),
  ).sort((a, b) => a - b);

  let rocAuc: number | undefined;
  let prAuc: number | undefined;
  if (!options.existingBundle && labelledYears.length >= 3) {
    const splitYear = labelledYears[labelledYears.length - 1];
    const trainRows = usable.filter((r) => r.year < splitYear && r.label_high_risk != null);
    const testRows = usable.filter((r) => r.year === splitYear && r.label_high_risk != null);
    if (trainRows.length >= 20 && testRows.length >= 10) {
      const testLabels = testRows.map((r) => (Number(r.label_high_risk) >= 0.5 ? 1 : 0));
      const uniqueLabels = new Set(testLabels);
      if (uniqueLabels.size === 2) {
        try {
          const valBundle = fitCellModel(trainRows, 'time-split-validation');
          const valScored = scoreCells(valBundle, testRows);
          const valScores = valScored.map((s) => s.cell_hybrid / 100);
          rocAuc = computeRocAuc(testLabels, valScores);
          prAuc = computePrAuc(testLabels, valScores);
        } catch {
          // Skip metrics if validation fold is degenerate
        }
      }
    }
  }

  const bundle = options.existingBundle ?? fitCellModel(usable, options.source);
  const scoredYear = options.year ?? Math.max(...usable.map((r) => r.year));
  const yearCells = usable.filter((r) => r.year === scoredYear);
  const scored = scoreCells(bundle, yearCells);
  const table = computeCorridorTable(scored, CORRIDORS, options.cellHa ?? CELL_HA);
  const zones = toZoneRecords(table, scoredYear, options.source, options.passDate);
  const alertCandidates = identifyAlertCandidates(zones);

  const metrics: ModelRunMetrics = {
    source: options.source,
    isSynthetic: Boolean(options.isSynthetic),
    scoredYear,
    cellCount: scored.length,
    corridorCount: zones.length,
    labelledRows: bundle.rows,
    coefficients: bundle.coefficients,
    rocAuc,
    prAuc,
    runAt: new Date().toISOString(),
  };

  return { zones, table, metrics, alertCandidates, bundle };
}

export function scoreOneCell(
  bundle: ModelBundle,
  input: { land_frac: number; loss_prev: number; rain_next_monsoon: number; pop_density: number },
): {
  mlRiskScore: number;
  physicalScore: number;
  hybridScore: number;
  safetyOverride: boolean;
  severity: SeverityLevel;
} {
  const ml = 100 * predictProba(bundle, input.land_frac, input.loss_prev, input.rain_next_monsoon, input.pop_density);
  const ph = physical100(input.loss_prev);
  const ov = ph >= OVERRIDE_PHYSICAL;
  const h = blendScores(ph, ml, ov);
  return {
    mlRiskScore: Math.round(ml),
    physicalScore: Math.round(ph),
    hybridScore: h,
    safetyOverride: ov,
    severity: severityOf(h),
  };
}

// --- Safe RFC-4180 CSV parser for gee_sentinel2_corridors.js exports ---
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseGeeExportCsv(
  csvText: string,
  corridors: ReadonlyArray<CorridorMeta> = CORRIDORS,
): CellRow[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }
  if (lines.length - 1 > MAX_CSV_ROWS) {
    throw new Error(`CSV exceeds maximum allowed row limit (${MAX_CSV_ROWS.toLocaleString()}).`);
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.replace(/^"|"$/g, '').trim());
  const idx = new Map<string, number>();
  headers.forEach((h, i) => idx.set(h, i));

  const hasLabelCol = idx.has('label_high_risk');
  const required = ['segment_id', 'river', 'lat', 'lon', 'year', ...MODEL_FEATURES, hasLabelCol ? 'label_high_risk' : 'loss_next'];
  const missing = required.filter((k) => !idx.has(k));
  if (missing.length > 0) {
    throw new Error(`Missing required Earth Engine CSV columns: ${missing.join(', ')}`);
  }

  const parseOptNum = (val: string | undefined): number | null => {
    if (val === undefined || val === '' || val.toLowerCase() === 'nan' || val.toLowerCase() === 'null') {
      return null;
    }
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  const rows: CellRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const lat = parseOptNum(cols[idx.get('lat')!]);
    const lon = parseOptNum(cols[idx.get('lon')!]);
    const year = parseOptNum(cols[idx.get('year')!]);
    const landFrac = parseOptNum(cols[idx.get('land_frac')!]);
    const lossPrev = parseOptNum(cols[idx.get('loss_prev')!]);
    const rain = parseOptNum(cols[idx.get('rain_next_monsoon')!]);
    const pop = parseOptNum(cols[idx.get('pop_density')!]);

    if (lat === null || lon === null || year === null || landFrac === null || lossPrev === null || pop === null) {
      continue;
    }

    let corridorId = idx.has('corridor_id') ? (cols[idx.get('corridor_id')!] || '').trim() : '';
    if (!corridorId) {
      let bestId = '';
      let bestDist = Infinity;
      for (const c of corridors) {
        const d = haversineKm(lat, lon, c.lat, c.lon);
        if (d < bestDist) {
          bestDist = d;
          bestId = c.id;
        }
      }
      if (bestDist > 15 || !bestId) continue;
      corridorId = bestId;
    }

    const rawSeg = (cols[idx.get('segment_id')!] || `cell_${i}`).trim();
    const river = (cols[idx.get('river')!] || '').trim();
    const lossNext = idx.has('loss_next') ? parseOptNum(cols[idx.get('loss_next')!]) : null;
    let label: number | null = null;
    if (hasLabelCol) {
      label = parseOptNum(cols[idx.get('label_high_risk')!]);
    } else if (lossNext !== null) {
      label = lossNext > 0.05 && landFrac > 0.1 ? 1 : 0;
    }

    rows.push({
      corridor_id: corridorId,
      segment_id: `${corridorId}:${rawSeg}`,
      river,
      lat,
      lon,
      year: Math.round(year),
      land_frac: clamp(landFrac, 0, 1),
      loss_prev: clamp(lossPrev, 0, 1),
      rain_next_monsoon: rain,
      pop_density: Math.max(0, pop),
      loss_next: lossNext,
      label_high_risk: label,
    });
  }

  if (rows.length === 0) {
    throw new Error('No valid numeric rows remained after parsing the Earth Engine CSV.');
  }

  // Fill missing rain_next_monsoon from segment mean (matches nodi_model_core.py)
  const rainAgg = new Map<string, { sum: number; count: number }>();
  for (const r of rows) {
    if (r.rain_next_monsoon !== null) {
      const cur = rainAgg.get(r.segment_id) || { sum: 0, count: 0 };
      cur.sum += r.rain_next_monsoon;
      cur.count += 1;
      rainAgg.set(r.segment_id, cur);
    }
  }
  for (const r of rows) {
    if (r.rain_next_monsoon === null) {
      const agg = rainAgg.get(r.segment_id);
      if (agg) r.rain_next_monsoon = agg.sum / agg.count;
    }
  }

  return rows.filter((r) => r.land_frac > 0.1 && r.rain_next_monsoon !== null);
}

// --- In-memory latest model state (updated on live GEE sync or admin CSV run) ---
let latestModelResult: ModelRunResult | null = null;
let latestBundle: ModelBundle | null = null;

// Conservative baseline logistic bundle calibrated purely from the app's physical/ML heuristics
// so the single-cell what-if scorer works safely before the first real CSV/GEE run is uploaded.
const BASELINE_BUNDLE: ModelBundle = {
  source: 'Baseline heuristic calibration (upload real Earth Engine CSV or connect GEE to retrain)',
  trainedAt: '2026-06-14T00:00:00.000Z',
  rows: 0,
  means: [0.55, 0.045, 1250, 3.2],
  stds: [0.18, 0.032, 260, 2.8],
  weights: [0.42, 1.35, 0.58, 0.24],
  intercept: -0.35,
  rainClim: {},
  rainMean: 1250,
  coefficients: {
    land_frac: 0.42,
    loss_prev: 1.35,
    rain_next_monsoon: 0.58,
    pop_density: 0.24,
  },
};

export function getActiveBundle(): ModelBundle {
  return latestBundle ?? BASELINE_BUNDLE;
}

export function getLatestModelResult(): ModelRunResult | null {
  return latestModelResult;
}

export function setLatestModelResult(result: ModelRunResult): void {
  latestModelResult = result;
  latestBundle = result.bundle;
}
