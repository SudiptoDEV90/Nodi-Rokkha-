#!/usr/bin/env python3
"""
Put the model's erosion zones into src/data/seedData.ts

  python model/apply_model_zones.py model/output/erosion_zones.json

erosion_zones.json comes from the training notebook (Nodi_Rokkha_Model_Train_and_Run.ipynb) or run_model.py.
Only the BASELINE_EROSION_ZONES array is replaced. Site config, milestones and events are left alone.
A backup is saved next to the file as seedData.ts.bak first.

Use output from REAL Earth Engine data. The notebook's demo mode uses synthetic numbers, so do not seed those.
Afterwards open the Admin CMS and run the "initialize baseline" action so Firestore gets the new zones.
"""
import json, re, shutil, sys
from pathlib import Path

REQUIRED = ["id", "name", "district", "upazila", "riverName", "timeframe", "conditionSummary", "severity", "physicalScore",
            "mlRiskScore", "hybridScore", "safetyOverride", "hectaresAtRisk", "affectedFamilies", "infrastructureNotes",
            "latitude", "longitude", "satellitePassDate"]

def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    zones = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    if not isinstance(zones, list) or not zones:
        sys.exit("The JSON file must contain a non-empty list of zones.")
    for z in zones:
        missing = [k for k in REQUIRED if k not in z]
        if missing:
            sys.exit(f"Zone {z.get('id', '?')} is missing fields: {', '.join(missing)}")

    seed = Path(__file__).resolve().parent.parent / "src" / "data" / "seedData.ts"
    text = seed.read_text(encoding="utf-8")
    pattern = re.compile(r"(export const BASELINE_EROSION_ZONES: ErosionZone\[\] = )\[.*?\n\];", re.S)
    if len(pattern.findall(text)) != 1:
        sys.exit("Could not find the BASELINE_EROSION_ZONES array in seedData.ts. Has the file changed shape?")

    shutil.copyfile(seed, seed.with_suffix(".ts.bak"))
    body = json.dumps(zones, ensure_ascii=False, indent=2)
    seed.write_text(pattern.sub(lambda m: m.group(1) + body + ";", text, count=1), encoding="utf-8")
    print(f"Replaced BASELINE_EROSION_ZONES with {len(zones)} zones. Backup: {seed.with_suffix('.ts.bak').name}")

main()
