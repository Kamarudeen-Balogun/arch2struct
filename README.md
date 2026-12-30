# Arch2Struct — MVP (v1)

Turns an architectural drawing into a structural drawing: upload a plan,
get proposed beams and columns in the best places without spoiling the
aesthetics, and export to ProtaStructure (IFC + Prota-friendly DXF).

Static site only — plain HTML/CSS/JS, no build step, no backend.
Deploys on GitHub Pages as plain files.

## Run locally

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/
```

## Verify

```sh
node test/verify-figures.mjs   # sample figures + invariants, must exit 0
node test/dwg-smoke.mjs         # DWG conversion on the owner's real file, must exit 0
```

## What v1 does

- Clean DXF parsing in-browser (walls on one layer — LINE/LWPOLYLINE/POLYLINE).
- .dwg upload in-browser (cadkit-wasm: loader vendored, wasm from the
  jsDelivr CDN) — converts to DXF on the
  device, then a layer picker + one-view picker, trimming, and a
  downloadable converted DXF. Nothing is uploaded.
- Eelish-style placement: columns at wall intersections/corners, BS 8110
  span limits (max 6.0 m, min 2.5 m), room-weight aesthetics
  (Sitting/Dining High, Bedrooms Medium, Kitchen/Toilet Low).
- Continuity check: an upper-floor column with no column below is a new
  column starting there — valid only if a beam below supports it. Never
  "fixed" by adding a column in the room below.
- IFC export (`IfcColumn`/`IfcBeam`) + Prota-friendly DXF export
  (axes layer + column polylines on a single unique layer, 2 axes
  intersecting inside each column).
- Engineer preferences with the standard stated beside every setting;
  going beyond a standard warns by name but is allowed, never blocked.
- Demo-only sign-in (no real auth in v1).

## What v1 does NOT do

No analysis, sizing or detailing — that stays in ProtaStructure.

## Samples (all figures computed by the engine from the drawn geometry)

| Project | Figures |
|---|---|
| 3-bedroom bungalow | 18 columns, 26 beam spans, longest 5.6 m |
| 3-storey block — Alagbaka | 18/18/18 = 54, 26 spans/floor, 5.6 m |
| 2-storey duplex, open-plan | 14/14 columns |
| Terrace house (party walls) | 11/11 columns |
| L-shaped bungalow | 15 columns, longest 5.6 m |
| First-floor hall over open ground floor | 17/17 = 34; new column C18 splits the 7.0 m hall beam 3.5 + 3.5 m; C2 discontinued; longest 6.0 m, shortest 2.5 m |

## Layout

- `index.html`, `404.html`, `.nojekyll` — entry points
- `css/main.css` — design system (navy `#0F172A` shell, blue `#2563EB` accent)
- `js/` — `store.js` (state/localStorage), `data.js` (samples: walls+rooms
  only), `geometry.js`, `dxf.js` (parser), `dwg.js` (.dwg → DXF via
  cadkit-wasm: loader vendored in `js/vendor/cadkit/`, wasm from the
  jsDelivr CDN at conversion time), `engine.js` (placement),
  `planview.js`, `frame3d.js`, `ifc.js`, `dxfexport.js`,
  `views-public.js`, `views-app.js`, `app.js` (router)
- `test/` — `verify-figures.mjs` harness, `sample.dxf` fixture,
  `dwg-smoke.mjs` (DWG end-to-end on the owner's real file)
- `ARCHITECTURE.md` — build spec (file layout, data model, contracts)
