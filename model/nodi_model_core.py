"""
nodi_model_core.py  -  Nodi Rokkha hybrid erosion model (train + run)

One module used by the Colab notebook AND by run_model.py, so what you test is what you deploy.

Pipeline
  1. A small logistic regression scores every 500 m riverbank cell (the "ML risk layer").
  2. Each cell also gets a physical score from how much land turned to water last year.
  3. Cells are rolled up into corridors (the app's "erosion zones"). Each corridor gets
     physicalScore, mlRiskScore, hybridScore (0-100), safetyOverride, severity,
     hectaresAtRisk and affectedFamilies, in exactly the shape of the app's ErosionZone type.
"""
import json
import math
import re
from datetime import date

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

FEATURES = ["land_frac", "loss_prev", "rain_next_monsoon", "pop_density"]
LABEL = "label_high_risk"

# ---- taken from the web app (server/gemini.ts and AdminCmsPanel.tsx): do not change unless the app changes
W_PHYS, W_ML = 0.55, 0.45               # normal hybrid blend
W_PHYS_OVR, W_ML_OVR = 0.65, 0.35       # blend when the safety override is on
OVERRIDE_FLOOR = 85                     # with the override on, hybrid is never below this

# ---- choices made in this model (tune them, then re-run)
PHYS_SATURATION = 0.10      # losing 10% of a 500 m cell in a year = physical score 100
OVERRIDE_PHYSICAL = 80      # corridor physicalScore at or above this switches the safety override on
CELL_HIGH_HYBRID = 55       # a cell counts as High risk (for hectares and families) at or above this
TOP_SHARE = 0.20            # corridor ML score = mean ML risk of the worst 20% of its cells
SEVERITY_CUTS = (("critical", 80), ("high", 65), ("moderate", 45))   # below the last cut: "monitored"
CELL_HA = 25                # a 500 m x 500 m cell is 25 hectares
HOUSEHOLD_SIZE = 4.5        # ASSUMPTION: people per household. Replace with the local average.

CORRIDORS = [
  {
    "id": "gaibandha-fulchhari-2026",
    "name": "Fulchhari — Kamarjani Jamuna Reach",
    "district": "Gaibandha",
    "upazila": "Fulchhari",
    "river": "Jamuna",
    "timeframe": "Monsoon 2026 Forecast (CEGIS)",
    "infra": "2 schools, 3 mosques, 1 community clinic, 4.2 km earthen embankment",
    "lat": 25.1956,
    "lon": 89.6228
  },
  {
    "id": "sirajganj-kazipur-2026",
    "name": "Kazipur — Meghai Char Embankment",
    "district": "Sirajganj",
    "upazila": "Kazipur",
    "river": "Jamuna",
    "timeframe": "July–September 2026 Monsoon Window",
    "infra": "1 cyclone shelter approach road, 2 rural markets, 180 tube wells",
    "lat": 24.6435,
    "lon": 89.6512
  },
  {
    "id": "shariatpur-naria-2024",
    "name": "Naria — Mulfatganj Padma Right Bank",
    "district": "Shariatpur",
    "upazila": "Naria",
    "river": "Padma",
    "timeframe": "August–October 2024 (Historical & Ongoing Watch)",
    "infra": "Upazila health complex perimeter, ferry ghat, 1.8 km paved road",
    "lat": 23.3045,
    "lon": 90.3982
  },
  {
    "id": "kurigram-chilmari-2025",
    "name": "Chilmari — Ramna Brahmaputra Bend",
    "district": "Kurigram",
    "upazila": "Chilmari",
    "river": "Jamuna",
    "timeframe": "June–September 2025–2026 Active Season",
    "infra": "Chilmari river port approach, 3 primary schools, cattle grazing chars",
    "lat": 25.5567,
    "lon": 89.6714
  },
  {
    "id": "chandpur-haimchar-2025",
    "name": "Haimchar — Lower Meghna Confluence",
    "district": "Chandpur",
    "upazila": "Haimchar",
    "river": "Meghna",
    "timeframe": "September–November 2025 Tidal Surge Window",
    "infra": "Fish landing station, 1 madrasa, coastal polder toe",
    "lat": 23.0715,
    "lon": 90.6311
  },
  {
    "id": "lalmonirhat-hatibandha-2024",
    "name": "Hatibandha — Teesta Barrage Downstream",
    "district": "Lalmonirhat",
    "upazila": "Hatibandha",
    "river": "Teesta",
    "timeframe": "July–August 2024 Flash Flood & 2026 Watch",
    "infra": "2 rural culverts, agricultural seedbeds, 1 community clinic",
    "lat": 26.1128,
    "lon": 89.1376
  }
]


# ------------------------------------------------------------------ small helpers
def js_round(x):
    """Round half up like JavaScript Math.round, so numbers match the web app exactly."""
    return np.floor(np.asarray(x, dtype=float) + 0.5)


def blend(phys100, ml100, override):
    """The app's hybrid formula. Inputs and output are on a 0-100 scale."""
    phys100, ml100, override = np.asarray(phys100, float), np.asarray(ml100, float), np.asarray(override, bool)
    normal = js_round(W_PHYS * phys100 + W_ML * ml100)
    forced = np.maximum(OVERRIDE_FLOOR, js_round(W_PHYS_OVR * phys100 + W_ML_OVR * ml100))
    return np.where(override, forced, normal)


def severity_of(hybrid):
    for name, cut in SEVERITY_CUTS:
        if hybrid >= cut:
            return name
    return "monitored"


def physical100(loss_prev):
    return 100 * np.clip(np.asarray(loss_prev, float) / PHYS_SATURATION, 0, 1)


def haversine_km(lat1, lon1, lat2, lon2):
    p1, p2 = np.radians(lat1), np.radians(lat2)
    a = np.sin((p2 - p1) / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(np.radians(lon2 - lon1) / 2) ** 2
    return 2 * 6371 * np.arcsin(np.sqrt(a))


# ------------------------------------------------------------------ data
def make_synthetic(corridors=None, seed=7, cells=60, years=range(2021, 2027)):
    """DEMO data. Labels come from a formula, so scores on it only prove the code runs."""
    corridors = corridors or CORRIDORS
    vuln = {"gaibandha-fulchhari-2026": 2.1, "kurigram-chilmari-2025": 1.7, "sirajganj-kazipur-2026": 1.0,
            "shariatpur-naria-2024": 0.9, "chandpur-haimchar-2025": 0.25, "lalmonirhat-hatibandha-2024": 0.05}
    rng, rows = np.random.default_rng(seed), []
    for c in corridors:
        for i in range(cells):
            v = vuln.get(c["id"], 0.8) + rng.normal(0, 0.5)
            lat, lon = c["lat"] + rng.uniform(-.045, .045), c["lon"] + rng.uniform(-.045, .045)
            pop = rng.lognormal(1.0, 0.9)
            for y in years:
                rain = float(np.clip(rng.normal(1250, 260), 600, 2200))
                lp = float(np.clip(.01 + .035 * v + rng.normal(0, .02), 0, .5))
                land = float(np.clip(.55 + rng.normal(0, .15) - .6 * lp, .05, .98))
                z = -2.4 + 16 * lp + .0022 * (rain - 1250) + 1.8 * (land - .5) + .3 * v
                lab = np.nan if y == max(years) else float(rng.random() < 1 / (1 + np.exp(-z)))
                rows.append([c["id"], f"{c['id']}:{i:03d}", c["river"], lat, lon, y, land, lp, rain, pop, lab])
    return pd.DataFrame(rows, columns=["corridor_id", "segment_id", "river", "lat", "lon", "year"] + FEATURES + [LABEL])


def load_export(path, corridors=None):
    """Read the CSV exported by gee_sentinel2_corridors.js (one row per 500 m cell per year)."""
    corridors = corridors or CORRIDORS
    df = pd.read_csv(path)
    need = {"segment_id", "river", "lat", "lon", "year"} | set(FEATURES) | ({LABEL} if LABEL in df else {"loss_next"})
    if need - set(df.columns):
        raise ValueError("Not a Nodi Rokkha export. Missing columns: " + ", ".join(sorted(need - set(df.columns))))
    if "corridor_id" not in df:   # older exports: attach each cell to the nearest corridor within 15 km
        d = np.stack([haversine_km(df.lat.values, df.lon.values, c["lat"], c["lon"]) for c in corridors])
        df["corridor_id"] = np.array([c["id"] for c in corridors])[d.argmin(0)]
        df = df[d.min(0) <= 15].copy()
    df["rain_next_monsoon"] = df["rain_next_monsoon"].fillna(df.groupby("segment_id")["rain_next_monsoon"].transform("mean"))
    df = df.dropna(subset=FEATURES).copy()
    df["segment_id"] = df["corridor_id"].astype(str) + ":" + df["segment_id"].astype(str)
    if LABEL not in df:
        lab = ((df["loss_next"] > .05) & (df["land_frac"] > .1)).astype(float)
        df[LABEL] = lab.where(df["loss_next"].notna())          # stays empty for the newest year
    return df[df["land_frac"] > .1]


# ------------------------------------------------------------------ model
def fit_cell_model(df, source="unknown"):
    """Train the ML layer on every labelled row and return a bundle that run_model() can use."""
    lab = df[df[LABEL].notna()]
    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000)).fit(lab[FEATURES], lab[LABEL].astype(int))
    return dict(model=model, features=FEATURES, source=source, rows=int(len(lab)),
                rain_clim=lab.groupby("segment_id")["rain_next_monsoon"].mean().to_dict(),
                rain_mean=float(lab["rain_next_monsoon"].mean()),
                coefficients=dict(zip(FEATURES, [round(float(c), 3) for c in model[-1].coef_[0]])))


def score_cells(bundle, cells):
    """Add ml100, phys100, cell_override, cell_hybrid to a copy of the cell table."""
    c = cells.copy()
    c["rain_next_monsoon"] = c["segment_id"].map(bundle["rain_clim"]).fillna(c["rain_next_monsoon"]).fillna(bundle["rain_mean"])
    c["ml100"] = 100 * bundle["model"].predict_proba(c[FEATURES])[:, 1]
    c["phys100"] = physical100(c["loss_prev"])
    c["cell_override"] = c["phys100"] >= OVERRIDE_PHYSICAL
    c["cell_hybrid"] = blend(c["phys100"], c["ml100"], c["cell_override"])
    return c


def corridor_table(scored, corridors=None):
    """Roll scored cells up to one row per corridor (the app's ErosionZone numbers)."""
    corridors = {c["id"]: c for c in (corridors or CORRIDORS)}
    rows = []
    for cid, g in scored.groupby("corridor_id"):
        n_top = max(1, math.ceil(len(g) * TOP_SHARE))
        physical = int(js_round(physical100(np.percentile(g["loss_prev"], 90))))
        ml = int(js_round(np.sort(g["ml100"].to_numpy())[::-1][:n_top].mean()))
        override = physical >= OVERRIDE_PHYSICAL
        hybrid = int(blend(physical, ml, override))
        hi = g[g["cell_hybrid"] >= CELL_HIGH_HYBRID]
        rows.append(dict(corridor_id=cid, name=corridors.get(cid, {}).get("name", cid), cells=len(g), high_cells=len(hi),
                         physicalScore=physical, mlRiskScore=ml, hybridScore=hybrid, safetyOverride=bool(override),
                         severity=severity_of(hybrid), hectaresAtRisk=int(js_round(hi["land_frac"].sum() * CELL_HA)),
                         affectedFamilies=int(js_round((hi["pop_density"] * CELL_HA).sum() / HOUSEHOLD_SIZE)),
                         loss_p90=float(np.percentile(g["loss_prev"], 90))))
    return pd.DataFrame(rows).sort_values("hybridScore", ascending=False).reset_index(drop=True)


# ------------------------------------------------------------------ output for the web app
def validate_zone(z):
    """Same checks as isValidErosionZone() in firestore.rules. Returns a list of problems (empty = fine)."""
    bad = []
    def sz(k, lo, hi):
        if not (isinstance(z.get(k), str) and lo <= len(z[k]) <= hi):
            bad.append(f"{k} must be text of {lo}-{hi} characters")
    def num(k, lo, hi):
        if not (isinstance(z.get(k), (int, float)) and not isinstance(z.get(k), bool) and lo <= z[k] <= hi):
            bad.append(f"{k} must be a number from {lo} to {hi}")
    for k, lo, hi in [("name", 2, 120), ("district", 2, 80), ("upazila", 2, 80), ("riverName", 2, 60), ("timeframe", 2, 80),
                      ("conditionSummary", 5, 1000), ("infrastructureNotes", 0, 300), ("satellitePassDate", 4, 40)]:
        sz(k, lo, hi)
    for k, lo, hi in [("physicalScore", 0, 100), ("mlRiskScore", 0, 100), ("hybridScore", 0, 100), ("hectaresAtRisk", 0, 1e6),
                      ("affectedFamilies", 0, 1e7), ("latitude", 20, 27), ("longitude", 88, 93)]:
        num(k, lo, hi)
    if z.get("severity") not in ("critical", "high", "moderate", "monitored"):
        bad.append("severity must be critical, high, moderate or monitored")
    if not isinstance(z.get("safetyOverride"), bool):
        bad.append("safetyOverride must be true or false")
    return bad


def to_zone_records(table, scored, corridors=None, year=None, pass_date=None, source=""):
    corridors = {c["id"]: c for c in (corridors or CORRIDORS)}
    year = int(year or scored["year"].max())
    pass_date = pass_date or f"{year}-03-31"      # end of the dry-season composite, not a single satellite pass
    out = []
    for r in table.itertuples():
        c = corridors[r.corridor_id]
        summary = (f"Model run on {source or 'supplied data'}: {r.high_cells} of {r.cells} cells (500 m) rated High. "
                   f"Land lost to water last dry season reaches {r.loss_p90 * 100:.1f}% of a cell at the 90th percentile. "
                   f"{'Safety override active: severe bank retreat detected. ' if r.safetyOverride else ''}"
                   "Machine-written summary, please review before publishing.")
        out.append(dict(id=c["id"], name=c["name"], district=c["district"], upazila=c["upazila"], riverName=c["river"],
                        timeframe=c["timeframe"], conditionSummary=summary[:1000], severity=r.severity,
                        physicalScore=int(r.physicalScore), mlRiskScore=int(r.mlRiskScore), hybridScore=int(r.hybridScore),
                        safetyOverride=bool(r.safetyOverride), hectaresAtRisk=int(r.hectaresAtRisk),
                        affectedFamilies=int(r.affectedFamilies), infrastructureNotes=c["infra"][:300],
                        latitude=round(c["lat"], 4), longitude=round(c["lon"], 4), satellitePassDate=pass_date))
    return out


def run_model(bundle, cells, corridors=None, year=None, pass_date=None):
    """Score the newest year of cell data and return (zone records, corridor table, scored cells)."""
    year = int(year or cells["year"].max())
    scored = score_cells(bundle, cells[cells["year"] == year])
    table = corridor_table(scored, corridors)
    zones = to_zone_records(table, scored, corridors, year, pass_date, bundle.get("source", ""))
    problems = {z["id"]: validate_zone(z) for z in zones if validate_zone(z)}
    if problems:
        raise ValueError(f"Records the app would reject: {problems}")
    return zones, table, scored


def score_one_cell(bundle, land_frac, loss_prev, rain, pop_density):
    """What-if for a single 500 m cell."""
    x = pd.DataFrame([[land_frac, loss_prev, rain, pop_density]], columns=FEATURES)
    ml, ph = float(100 * bundle["model"].predict_proba(x)[:, 1][0]), float(physical100(loss_prev))
    ov = ph >= OVERRIDE_PHYSICAL
    h = int(blend(ph, ml, ov))
    return dict(mlRiskScore=round(ml), physicalScore=round(ph), hybridScore=h, safetyOverride=bool(ov), severity=severity_of(h))


def save_bundle(bundle, path="nodi_rokkha_model.joblib"):
    joblib.dump(bundle, path)


def load_bundle(path="nodi_rokkha_model.joblib"):
    return joblib.load(path)


def write_outputs(zones, json_path="erosion_zones.json", ts_path="erosion_zones.ts"):
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(zones, f, ensure_ascii=False, indent=2)
    with open(ts_path, "w", encoding="utf-8") as f:   # same shape as BASELINE_EROSION_ZONES in src/data/seedData.ts
        f.write("import type { ErosionZone } from '../types/nodi';\n\n// Generated by nodi_model_core.py on " + date.today().isoformat() +
                "\nexport const MODEL_EROSION_ZONES: ErosionZone[] = " + json.dumps(zones, ensure_ascii=False, indent=2) + ";\n")
