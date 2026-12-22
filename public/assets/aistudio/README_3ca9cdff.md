# model/  (Nodi Rokkha risk model)

Trains and runs the hybrid erosion model and produces the erosion zones your app shows. It is separate from the web
app: nothing here is imported by `src/` or `server/`.

| File | What it is |
| --- | --- |
| Nodi_Rokkha_Model_Train_and_Run.ipynb | Open in Google Colab. Trains, tests and runs the model, and writes `erosion_zones.json`. |
| nodi_model_core.py | The model code (the notebook saves the same file). |
| run_model.py | Runs the saved model on a new CSV without Colab. |
| gee_sentinel2_corridors.js | Paste into code.earthengine.google.com to export the satellite data as a CSV. |
| apply_model_zones.py | Puts `erosion_zones.json` into `src/data/seedData.ts` (makes a .bak first). |
| data/ | Put the Earth Engine CSV here. |
| output/ | Results: `erosion_zones.json`, `nodi_rokkha_model.joblib`. |

## One-time setup
1. In the project's `tsconfig.json` change `"exclude": ["dist"]` to `"exclude": ["dist", "model"]`
   (otherwise the generated `erosion_zones.ts` fails `npm run lint`).
2. Add to `.gitignore`:  `model/data/`  and  `model/output/*.joblib`
3. Never put this folder inside `public/`: that folder is published with the site.

## Use
1. Run `gee_sentinel2_corridors.js` in Earth Engine, download the CSV from Drive into `data/`.
2. Colab: open the notebook, set `USE_REAL_DATA = True`, Run all, upload the CSV, download the results into `output/`.
   Or locally (pip install pandas scikit-learn joblib):
   `cd model/output && python ../run_model.py --data ../data/gee_export.csv --retrain`
3. From the project root: `python model/apply_model_zones.py model/output/erosion_zones.json`
4. Admin CMS > initialize baseline, so Firestore gets the new zones.

Run the notebook on its demo mode first to see the output. Demo numbers are synthetic: never seed them into the app.
