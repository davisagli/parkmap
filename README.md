# Ultra Field Map

A plain static webpage that displays `data/ultra.geojson` with MapLibre GL and OpenFreeMap tiles.

Features are orange until marked and green afterward. Clicking a polygon toggles its status. Marks are stored in `localStorage` under `ultra-feature-marks`, keyed by the feature's `name` with its GeoJSON `id` as the fallback.

There is no build step and no package manager. MapLibre's browser assets are vendored in `vendor/` so the only runtime network dependency is the OpenFreeMap basemap.

## Run locally

From this directory, start any static HTTP server. For example:

```sh
python3 -m http.server 3000
```

Then open <http://localhost:3000/>.

## Files

- `index.html` — page markup
- `styles.css` — layout and visual design
- `app.js` — map setup, clicks, and local storage
- `data/ultra.geojson` — feature collection
- `vendor/` — MapLibre GL JavaScript, worker, and CSS
