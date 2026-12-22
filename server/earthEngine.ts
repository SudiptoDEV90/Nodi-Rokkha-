/**
 * server/earthEngine.ts
 * Live Google Earth Engine REST API v1 client using service-account RS256 OAuth2 JWT.
 *
 * Uses the exact same open satellite datasets as model/gee_sentinel2_corridors.js:
 *  - COPERNICUS/S2_SR_HARMONIZED (dry-season Nov–Mar MNDWI = (B3 - B11)/(B3 + B11))
 *  - UCSB-CHG/CHIRPS/DAILY (monsoon Jun–Sep precipitation sum)
 *  - JRC/GHSL/P2023A/GHS_POP/2020 (population count per cell)
 *
 * Secrets stay strictly in server-side process.env. Never hardcoded, never logged.
 */
import crypto from 'crypto';
import { CORRIDORS, type CellRow, type CorridorMeta } from './erosionModel.ts';

interface GeeCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export interface EarthEngineSyncState {
  configured: boolean;
  projectIdHint: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: 'idle' | 'ok' | 'error';
  lastSyncError: string | null;
  syncIntervalHours: number;
  lastCellCount: number;
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GEE_SCOPE = 'https://www.googleapis.com/auth/earthengine.readonly';
const HALF_DEG = 0.05; // ~5.5 km half-width (~11 km box) matching gee_sentinel2_corridors.js
const MNDWI_THRESHOLD = 0;

const PROJECT_ID_RE = /^[a-z][a-z0-9-]{4,62}$/;

let cachedToken: { token: string; expiresAt: number } | null = null;
let lastSyncAt: string | null = null;
let lastSyncStatus: 'idle' | 'ok' | 'error' = 'idle';
let lastSyncError: string | null = null;
let lastCellCount = 0;

function readGeeCredentials(): GeeCredentials | null {
  const rawJson = process.env.GEE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      const projectId = (process.env.GEE_PROJECT_ID?.trim() || parsed.project_id || '').trim();
      const clientEmail = (parsed.client_email || '').trim();
      const privateKey = (parsed.private_key || '').replace(/\\n/g, '\n').trim();
      if (projectId && PROJECT_ID_RE.test(projectId) && clientEmail && privateKey.includes('BEGIN PRIVATE KEY')) {
        return { projectId, clientEmail, privateKey };
      }
    } catch {
      // Fall through to individual GEE_PROJECT_ID / GEE_CLIENT_EMAIL / GEE_PRIVATE_KEY vars
    }
  }

  const projectId = process.env.GEE_PROJECT_ID?.trim() || '';
  const clientEmail = process.env.GEE_CLIENT_EMAIL?.trim() || '';
  const privateKey = (process.env.GEE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();

  if (projectId && PROJECT_ID_RE.test(projectId) && clientEmail && privateKey.includes('BEGIN PRIVATE KEY')) {
    return { projectId, clientEmail, privateKey };
  }
  return null;
}

export function getSyncIntervalHours(): number {
  const raw = Number(process.env.MODEL_SYNC_INTERVAL_HOURS);
  if (!Number.isFinite(raw) || raw <= 0) return 24;
  return Math.max(1, Math.min(168, Math.round(raw)));
}

export function isEarthEngineConfigured(): boolean {
  return Boolean(readGeeCredentials());
}

export function getEarthEngineStatus(): EarthEngineSyncState {
  const creds = readGeeCredentials();
  const projectIdHint = creds
    ? creds.projectId.length > 8
      ? `${creds.projectId.slice(0, 4)}...${creds.projectId.slice(-3)}`
      : 'configured'
    : null;

  return {
    configured: Boolean(creds),
    projectIdHint,
    lastSyncAt,
    lastSyncStatus,
    lastSyncError,
    syncIntervalHours: getSyncIntervalHours(),
    lastCellCount,
  };
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getGeeAccessToken(creds: GeeCredentials): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt > nowSec + 120) {
    return cachedToken.token;
  }

  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: GEE_SCOPE,
      aud: TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = base64Url(signer.sign(creds.privateKey));
  const jwt = `${signingInput}.${signature}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: jwt,
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`Earth Engine OAuth token exchange failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Earth Engine OAuth response did not include an access token.');
  }
  cachedToken = {
    token: data.access_token,
    expiresAt: nowSec + (data.expires_in || 3600),
  };
  return data.access_token;
}

// --- Earth Engine REST Expression Graph helpers ---
type ExprNode = Record<string, unknown>;
type ValueNode = {
  valueReference?: string;
  constantValue?: unknown;
  functionInvocationValue?: ExprNode;
  dictionaryValue?: { values: Record<string, { valueReference: string }> };
};

function buildExpressionGraph(resultId: string, values: Record<string, ValueNode>) {
  return {
    expression: {
      result: resultId,
      values,
    },
  };
}

/**
 * Computes per-corridor multi-year dry-season Sentinel-2 MNDWI, CHIRPS monsoon rainfall,
 * and GHSL population density sampled at ~500m scale via Earth Engine REST v1 value:compute.
 */
function buildCorridorSampleExpression(corridor: CorridorMeta, firstYear: number, lastYear: number) {
  const minLon = corridor.lon - HALF_DEG;
  const minLat = corridor.lat - HALF_DEG;
  const maxLon = corridor.lon + HALF_DEG;
  const maxLat = corridor.lat + HALF_DEG;

  const vals: Record<string, ValueNode> = {};
  let seq = 0;
  const ref = (node: ValueNode): string => {
    const id = `n${seq++}`;
    vals[id] = node;
    return id;
  };
  const cVal = (v: unknown) => ref({ constantValue: v });
  const call = (functionName: string, args: Record<string, string>) => {
    const mapped: Record<string, { valueReference: string }> = {};
    for (const [k, v] of Object.entries(args)) {
      mapped[k] = { valueReference: v };
    }
    return ref({ functionInvocationValue: { functionName, arguments: mapped } });
  };

  // Corridor AOI rectangle & UTM grid (matches model/gee_sentinel2_corridors.js)
  const aoiId = call('GeometryConstructors.Rectangle', {
    coordinates: cVal([minLon, minLat, maxLon, maxLat]),
    geodesic: cVal(false),
  });
  const utmCode = corridor.lon < 90 ? 'EPSG:32645' : 'EPSG:32646';
  const utmProjId = call('Projection', { crs: cVal(utmCode) });
  // 1000m covering grid averages hundreds of Sentinel-2 pixels per cell while staying fast in REST value:compute
  const gridId = call('Geometry.coveringGrid', {
    geometry: aoiId,
    proj: utmProjId,
    scale: cVal(1000),
  });

  const s2BaseId = cVal('COPERNICUS/S2_SR_HARMONIZED');
  const chirpsBaseId = cVal('UCSB-CHG/CHIRPS/DAILY');
  const popImgId = call('Image.select', {
    input: call('Image.load', { id: cVal('JRC/GHSL/P2023A/GHS_POP/2020') }),
    bandSelectors: cVal(['population_count']),
  });
  let stacked = call('Image.rename', {
    input: popImgId,
    names: cVal(['pop_density']),
  });

  // Build dry-season (Nov..Mar) water & land binary masks for each year (firstYear - 1 .. lastYear)
  const waterIds: Record<number, string> = {};
  const landIds: Record<number, string> = {};
  for (let y = firstYear - 1; y <= lastYear; y++) {
    const coll = call('ImageCollection.load', { id: s2BaseId });
    const filteredBounds = call('Collection.filter', {
      collection: coll,
      filter: call('Filter.intersects', { leftField: cVal('.geo'), rightValue: aoiId }),
    });
    const filteredDate = call('Collection.filter', {
      collection: filteredBounds,
      filter: call('Filter.dateRangeContains', {
        leftValue: call('DateRange', {
          start: cVal(`${y - 1}-11-01`),
          end: cVal(`${y}-04-01`),
        }),
        rightField: cVal('system:time_start'),
      }),
    });
    const filteredCloud = call('Collection.filter', {
      collection: filteredDate,
      filter: call('Filter.lessThan', {
        leftField: cVal('CLOUDY_PIXEL_PERCENTAGE'),
        rightValue: cVal(40),
      }),
    });
    const medianImg = call('ImageCollection.reduce', {
      collection: filteredCloud,
      reducer: call('Reducer.median', {}),
    });
    const mndwi = call('Image.normalizedDifference', {
      input: medianImg,
      bandNames: cVal(['B3_median', 'B11_median']),
    });
    const thresh = call('Image.constant', { value: cVal(MNDWI_THRESHOLD) });
    waterIds[y] = call('Image.gt', { image1: mndwi, image2: thresh });
    landIds[y] = call('Image.lte', { image1: mndwi, image2: thresh });
  }

  // Stack every year's bands onto one multi-band image so ONE reduceRegions returns full features
  for (let yr = firstYear; yr <= lastYear; yr++) {
    const landCur = call('Image.rename', {
      input: landIds[yr],
      names: cVal([`y${yr}_land_frac`]),
    });
    const lossPrev = call('Image.rename', {
      input: call('Image.and', { image1: landIds[yr - 1], image2: waterIds[yr] }),
      names: cVal([`y${yr}_loss_prev`]),
    });

    stacked = call('Image.addBands', {
      dstImg: call('Image.addBands', { dstImg: stacked, srcImg: landCur }),
      srcImg: lossPrev,
    });

    if (yr < lastYear) {
      const lossNext = call('Image.rename', {
        input: call('Image.and', { image1: landIds[yr], image2: waterIds[yr + 1] }),
        names: cVal([`y${yr}_loss_next`]),
      });
      stacked = call('Image.addBands', { dstImg: stacked, srcImg: lossNext });
    }

    const rainColl = call('Collection.filter', {
      collection: call('ImageCollection.load', { id: chirpsBaseId }),
      filter: call('Filter.dateRangeContains', {
        leftValue: call('DateRange', {
          start: cVal(`${yr}-06-01`),
          end: cVal(`${yr}-10-01`),
        }),
        rightField: cVal('system:time_start'),
      }),
    });
    const rainReduced = call('ImageCollection.reduce', {
      collection: rainColl,
      reducer: call('Reducer.sum', {}),
    });
    const rainSum = call('Image.rename', {
      input: call('Image.select', {
        input: rainReduced,
        bandSelectors: cVal(['precipitation_sum']),
      }),
      names: cVal([`y${yr}_rain`]),
    });
    stacked = call('Image.addBands', { dstImg: stacked, srcImg: rainSum });
  }

  // Root node MUST be the FeatureCollection itself so EE REST v1 includes full "features"
  const reducedId = call('Image.reduceRegions', {
    image: stacked,
    collection: gridId,
    reducer: call('Reducer.mean', {}),
    scale: cVal(60),
    tileScale: cVal(4),
  });

  return buildExpressionGraph(reducedId, vals);
}

export async function fetchEarthEngineCorridorCells(
  corridors: ReadonlyArray<CorridorMeta> = CORRIDORS,
  options?: { firstYear?: number; lastYear?: number },
): Promise<{ rows: CellRow[]; passDate: string; lastYear: number }> {
  const creds = readGeeCredentials();
  if (!creds) {
    throw new Error(
      'Google Earth Engine credentials are not configured. Set GEE_PROJECT_ID, GEE_CLIENT_EMAIL, and GEE_PRIVATE_KEY in server environment secrets.',
    );
  }

  const currentYear = new Date().getUTCFullYear();
  const lastYear = options?.lastYear ?? currentYear;
  const firstYear = options?.firstYear ?? Math.max(2021, lastYear - 3);

  try {
    const token = await getGeeAccessToken(creds);
    const allRows: CellRow[] = [];

    for (const corridor of corridors) {
      const payload = buildCorridorSampleExpression(corridor, firstYear, lastYear);
      const endpoint = `https://earthengine.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/value:compute`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(60000),
      });

      if (!res.ok) {
        throw new Error(
          `Earth Engine compute failed for ${corridor.district} (HTTP ${res.status}). Check that Earth Engine API is enabled and your service account is registered.`,
        );
      }

      const data = (await res.json()) as {
        result?: {
          features?: Array<{
            id?: string;
            properties?: Record<string, number | null | undefined>;
          }>;
        };
      };

      const features = data.result?.features || [];
      features.forEach((feat, idx) => {
        const p = feat.properties || {};
        const popRaw = p.pop_density;
        const pop = typeof popRaw === 'number' && Number.isFinite(popRaw) ? Math.max(0, popRaw) : 0;
        const segRaw = feat.id || `cell_${idx}`;

        for (let yr = firstYear; yr <= lastYear; yr++) {
          const lfRaw = p[`y${yr}_land_frac`];
          const lpRaw = p[`y${yr}_loss_prev`];
          const lnRaw = p[`y${yr}_loss_next`];
          const rnRaw = p[`y${yr}_rain`];

          const landFrac = typeof lfRaw === 'number' && Number.isFinite(lfRaw) ? lfRaw : null;
          if (landFrac === null || landFrac <= 0.1) continue;

          const lossPrev = typeof lpRaw === 'number' && Number.isFinite(lpRaw) ? lpRaw : 0;
          const rain = typeof rnRaw === 'number' && Number.isFinite(rnRaw) ? rnRaw : null;
          const lossNext =
            yr < lastYear && typeof lnRaw === 'number' && Number.isFinite(lnRaw) && lnRaw >= 0
              ? lnRaw
              : null;
          const label = lossNext !== null ? (lossNext > 0.05 && landFrac > 0.1 ? 1 : 0) : null;

          allRows.push({
            corridor_id: corridor.id,
            segment_id: `${corridor.id}:${segRaw}`,
            river: corridor.river,
            lat: corridor.lat,
            lon: corridor.lon,
            year: yr,
            land_frac: Math.max(0, Math.min(1, landFrac)),
            loss_prev: Math.max(0, Math.min(1, lossPrev)),
            rain_next_monsoon: rain,
            pop_density: pop,
            loss_next: lossNext,
            label_high_risk: label,
          });
        }
      });
    }

    if (allRows.length === 0) {
      throw new Error('Earth Engine returned zero usable riverbank cells for the selected dry-season window.');
    }

    lastSyncAt = new Date().toISOString();
    lastSyncStatus = 'ok';
    lastSyncError = null;
    lastCellCount = allRows.length;

    return {
      rows: allRows,
      passDate: `${lastYear}-03-31`,
      lastYear,
    };
  } catch (err) {
    lastSyncAt = new Date().toISOString();
    lastSyncStatus = 'error';
    lastSyncError = err instanceof Error ? err.message : 'Earth Engine sync failed.';
    throw err;
  }
}
