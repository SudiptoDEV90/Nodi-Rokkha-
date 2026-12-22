#!/usr/bin/env python3
"""Run the trained Nodi Rokkha model on fresh satellite data and write the files the web app needs.

  python run_model.py --data gee_export.csv                  # use a saved model (nodi_rokkha_model.joblib)
  python run_model.py --data gee_export.csv --retrain        # retrain on this CSV first
  python run_model.py --demo                                 # synthetic demo data, to see the output
"""
import argparse, sys
import nodi_model_core as core

ap = argparse.ArgumentParser()
ap.add_argument("--data", help="CSV exported by gee_sentinel2_corridors.js")
ap.add_argument("--model", default="nodi_rokkha_model.joblib")
ap.add_argument("--retrain", action="store_true")
ap.add_argument("--demo", action="store_true")
a = ap.parse_args()
if not (a.data or a.demo):
    sys.exit("Give --data <csv> or --demo")

cells = core.make_synthetic() if a.demo else core.load_export(a.data)
source = "synthetic demo data" if a.demo else f"Earth Engine export {a.data}"
try:
    bundle = None if (a.retrain or a.demo) else core.load_bundle(a.model)
except FileNotFoundError:
    sys.exit(f"No saved model at {a.model}. Run with --retrain, or train in the notebook first.")
if bundle is None:
    bundle = core.fit_cell_model(cells, source); core.save_bundle(bundle, a.model)
zones, table, _ = core.run_model(bundle, cells)
core.write_outputs(zones)
print(table[["name", "physicalScore", "mlRiskScore", "hybridScore", "safetyOverride", "severity", "hectaresAtRisk", "affectedFamilies"]].to_string(index=False))
print("\nWrote erosion_zones.json and erosion_zones.ts")
