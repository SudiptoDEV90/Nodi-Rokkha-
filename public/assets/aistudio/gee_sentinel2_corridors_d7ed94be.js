// Nodi Rokkha - Sentinel-2 erosion export for ALL corridors (paste into code.earthengine.google.com)
// One row per 500 m cell per year, for a ~11 km box around each corridor of the web app.
// The CSV feeds the Colab notebook "Nodi_Rokkha_Model_Train_and_Run.ipynb" (USE_REAL_DATA = True).
//
// Idea: compare DRY-SEASON water maps (Nov-Mar) from one year to the next. Using the same season every year
// removes the normal flood/low-water swing, so land that becomes water is real bank loss.
//   water = MNDWI > 0, MNDWI = (green - SWIR1) / (green + SWIR1), Sentinel-2 surface reflectance
//   "year y" = dry season Nov (y-1) to Mar (y)
// Sources (all open): COPERNICUS/S2_SR_HARMONIZED, UCSB-CHG/CHIRPS/DAILY, JRC/GHSL/P2023A/GHS_POP/2020.
// Check the dataset names in the Earth Engine catalog if the editor says one was not found.

// Corridors = the points in the web app's seed data. Add or remove rows freely.
var corridors = [
  {id: 'gaibandha-fulchhari-2026', river: 'Jamuna', lat: 25.1956, lon: 89.6228},
  {id: 'sirajganj-kazipur-2026', river: 'Jamuna', lat: 24.6435, lon: 89.6512},
  {id: 'shariatpur-naria-2024', river: 'Padma', lat: 23.3045, lon: 90.3982},
  {id: 'kurigram-chilmari-2025', river: 'Jamuna', lat: 25.5567, lon: 89.6714},
  {id: 'chandpur-haimchar-2025', river: 'Meghna', lat: 23.0715, lon: 90.6311},
  {id: 'lalmonirhat-hatibandha-2024', river: 'Teesta', lat: 26.1128, lon: 89.1376}
];

var HALF = 0.05;          // half-width of each box in degrees (0.05 = about 5.5 km, so a box is ~11 km across)
var FIRST = 2021;         // first season-year exported
var LAST = 2026;          // newest season-year: the one the model scores. It has no loss_next yet.
var MNDWI_T = 0;          // water threshold. If sandbars show as water try 0.1; if water is missed try -0.1
var ONLY = null;          // e.g. 'gaibandha-fulchhari-2026' to test one corridor first, or null for all

var chirps = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').select('precipitation');
var pop = ee.Image('JRC/GHSL/P2023A/GHS_POP/2020').select('population_count');

function seasonComposite(y, aoi) {   // dry-season median, with clouds, shadow, cirrus and snow masked by the SCL band
  return ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(aoi)
    .filterDate((y - 1) + '-11-01', y + '-04-01')
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 40))
    .map(function (img) {
      var scl = img.select('SCL');
      return img.updateMask(scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10)).and(scl.neq(11)));
    })
    .median();
}

function corridorTable(c) {
  var aoi = ee.Geometry.Rectangle([c.lon - HALF, c.lat - HALF, c.lon + HALF, c.lat + HALF]);
  var utm = c.lon < 90 ? 'EPSG:32645' : 'EPSG:32646';             // UTM zone 45N west of 90E, 46N east of it
  var grid = aoi.coveringGrid(ee.Projection(utm), 500);           // 500 m cells
  var water = {}, land = {};
  for (var y = FIRST - 1; y <= LAST; y++) {
    var m = seasonComposite(y, aoi).normalizedDifference(['B3', 'B11']);
    water[y] = m.gt(MNDWI_T); land[y] = m.lte(MNDWI_T);
  }
  var parts = [];
  for (var yr = FIRST; yr <= LAST; yr++) {
    var rain = chirps.filterDate(yr + '-06-01', yr + '-10-01').sum().rename('rain_next_monsoon');   // monsoon after this dry season
    var lossNext = (yr < LAST)
      ? land[yr].and(water[yr + 1]).rename('loss_next')              // LABEL source: eroded by the next dry season
      : ee.Image(0).updateMask(ee.Image(0)).rename('loss_next');      // newest year: not known yet, left empty
    var stack = ee.Image.cat([land[yr].rename('land_frac'), land[yr - 1].and(water[yr]).rename('loss_prev'),
                              lossNext, rain, pop.rename('pop_density')]);
    var fc = stack.reduceRegions({collection: grid, reducer: ee.Reducer.mean(), scale: 20, tileScale: 4});
    parts.push(fc.map((function (year) {
      return function (f) {
        var xy = f.geometry().centroid(1).coordinates();
        return f.set({year: year, corridor_id: c.id, river: c.river, segment_id: f.get('system:index'),
                      lon: xy.get(0), lat: xy.get(1)});
      };
    })(yr)));
  }
  return {table: ee.FeatureCollection(parts).flatten(), aoi: aoi, land: land, water: water};
}

var used = corridors.filter(function (c) { return !ONLY || c.id === ONLY; });
var tables = used.map(corridorTable);
var all = ee.FeatureCollection(tables.map(function (t) { return t.table; })).flatten();

// ---- look at the result before exporting -----------------------------------------------------
Map.centerObject(tables[0].aoi, 11);
tables.forEach(function (t, i) {
  Map.addLayer(t.aoi, {color: 'yellow'}, 'Box: ' + used[i].id, i === 0);
  Map.addLayer(t.water[LAST].selfMask(), {palette: ['0000ff']}, 'Water ' + LAST + ': ' + used[i].id, i === 0);
  Map.addLayer(t.land[LAST - 1].and(t.water[LAST]).selfMask(), {palette: ['red']}, 'Land lost to ' + LAST + ': ' + used[i].id, i === 0);
});
print('Corridors exported:', used.length);

Export.table.toDrive({
  collection: all, description: 'gee_sentinel2_corridors', fileFormat: 'CSV',
  selectors: ['corridor_id', 'segment_id', 'river', 'lat', 'lon', 'year', 'land_frac', 'loss_prev',
              'loss_next', 'rain_next_monsoon', 'pop_density']
});
// Then: Tasks tab -> Run -> download the CSV from Google Drive -> upload it in the notebook (USE_REAL_DATA = True).
// If the task fails with a memory or time-out error, set ONLY to one corridor, export it, and repeat per corridor,
// then merge the CSVs (the notebook accepts a merged file).
