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
node test/verify-cleanup.mjs   # wall-cleanup rules on synthetic cases, must exit 0
node test/verify-labelling.mjs # room labelling: mapping, loads/placement/drawings feeds, must exit 0
node test/dwg-smoke.mjs         # DWG conversion on the owner's real file, must exit 0
```

Wall cleanup (`js/cleanup.js`) runs at upload time, before anything is
designed: it merges each wall's two faces into one centreline, drops
non-wall lines (dimensions, hatches, furniture/sanitary blocks, grid
lines, window glass, jamb closers), bridges door/window gaps up to
2.0 m, and classifies stair treads into a separate `stairs` channel
(never walls, never dropped). The cleaned plan is previewed on the New
Project page with a before/after and a removal report by category, and
Generate stays disabled until the user taps "go ahead" on every
uploaded floor. The upload limit is 50 MB (the owner's converted DXF
is 33 MB). Stairs are drawn in the plan view and as flights in the 3D
frame, rising one storey height per floor (3.0 m default; the height
entered on the Loads page when set).

## What v1 does

- Clean DXF parsing in-browser (walls on one layer — LINE/LWPOLYLINE/POLYLINE).
- Any number of storeys — no cap (31 Dec 2026). One plan upload per
  floor, with "Reuse the same plan for repeated floors" per floor; the
  editor's storey tabs scroll horizontally with compact labels.
- .dwg upload in-browser (cadkit-wasm: loader vendored, wasm from the
  jsDelivr CDN) — converts to DXF on the
  device, then a layer picker + one-view picker, trimming, and a
  downloadable converted DXF. Nothing is uploaded.
- Eelish-style placement: columns at wall intersections/corners, BS 8110
  span limits (max 6.0 m, min 2.5 m), room-weight aesthetics
  (Sitting/Dining High, Bedrooms Medium, Kitchen/Toilet Low).
- Room labelling: after the cleaned plan is confirmed, tap a room on the
  plan and pick its use (bedroom, living, kitchen, toilet, corridor,
  stairwell, store) or type a name — or leave it unlabelled. The label
  sets the room's imposed load (BS 6399-1 Table 1), its column weight,
  and its name on the plan and the drawing DXF. Unknown stays unlabelled,
  never guessed. Labels stay editable in the editor; changing one re-runs
  the design and stales the Loads confirmation.
- Continuity check: an upper-floor column with no column below is a new
  column starting there — valid only if a beam below supports it. Never
  "fixed" by adding a column in the room below.
- IFC export (`IfcColumn`/`IfcBeam`) + Prota-friendly DXF export
  (axes layer + column polylines on a single unique layer, 2 axes
  intersecting inside each column).
- Engineer preferences with the standard stated beside every setting;
  going beyond a standard warns by name but is allowed, never blocked.
- Demo-only sign-in (no real auth in v1).

## Analysis (Phases A + B + C — live)

The analysis phase is separate from the v1 proposal layout and lives in
`js/analysis.js` (Phase A: loads + takedown) and `js/design.js` (Phases B
+ C + D: beams + columns + slabs + pad footings), with routes `#/app/project/:id/loads`,
`#/app/project/:id/beams`, `#/app/project/:id/columns`,
`#/app/project/:id/slabs` and `#/app/project/:id/footings`. BS 8110 (1997 edition), design stress 0.95·fy,
fy 460, fcu 30. Every report number carries formula + substituted values
+ clause; nothing is a bare number. Full verified values, must-verify
items and interpretation decisions: `../analysis-factcheck.md`.

- **Phase A — Loads & takedown:** imposed loads per BS 6399-1 Table 1,
  combinations per BS 8110 Table 2.1, Table 2 reductions (categories A–D
  only — parking/storage/plant stay unreduced, enforced in the takedown),
  per-column service/ultimate loads, footing totals. Flagship footing
  totals: service 3586.911 kN, ultimate 5078.177 kN, ultimate reduced
  5041.152 kN.
- **Phase B — Beams + Columns:** Table 3.5 coefficients where the
  conditions hold, else the substitute frame (cl. 3.2.1.2) with pattern
  loading; flexure (3.4.4/3.4.4.4, compression steel shown explicitly),
  shear (Tables 3.7/3.8), deflection (Tables 3.9–3.11), min/max steel
  (Table 3.25 / 3.12.6); columns short/slender per axis, design moment
  per 3.8.3, axial + moment by stress-block interaction, biaxial
  equivalent moment (3.8.4.5). Every member gets a drawn reinforced
  cross-section with its bars, pass/fail per check (words + ratio, never
  colour alone), and one-tap Fix-it that re-runs and re-verifies the
  design. Flagship: beams 78/91 pass, columns 69/74 pass. Beam overrides
  are keyed floor:beamId (fixed in Phase C — a bare beam id used to
  change the beam on every floor; a stored bare key is dropped and named,
  never silently kept).
- **Phase C — Slabs:** two-way panels by BS 8110 Tables 3.13 (simply
  supported, corners free to lift — engineer override only) / 3.14
  (restrained, all nine edge conditions, interpolated between tabulated
  ly/lx); one-way panels (ly/lx ≥ 2) as 1 m strips by Table 3.12; shear
  by Table 3.15 (vs = βv·n·lx, worst edge) against vc Table 3.8 with no
  shear reinforcement in slabs; deflection Tables 3.9/3.10 (basic 26
  restrained / 20 simply supported, MF capped 2.0); torsion steel at
  discontinuous corners (cl. 3.5.3.6: 3/4 of the max midspan steel over
  lx/5, half where one edge is discontinuous); min steel Table 3.25
  (0.13%); max spacing 3d/750 mm. Ground-bearing ground-floor panels are
  listed, not designed; unresolved rooms and panels with no imposed load
  are undesigned with the reason, never guessed. A ground-floor room
  whose walls close but which has no beam on one or more sides is not
  unresolved: the ground slab bears on the ground, so the room is
  recorded as a ground-bearing panel built from its own wall face
  (wall-only edges, the room's own use) — 9 such rooms on the flagship
  ground floor (15 ground panels: 6 beam-closed + 9 room areas), 2
  unresolved rooms left (the stairwell on each upper floor). Slab
  thickness is one thickness per project (default 150 mm) — the "thicken slab" Fix-it
  re-runs the loads (self-weight changes) and the loads confirmation goes
  stale. Flagship: slabs 6/14 pass (floors 1–2: 3/7 each; all 8 failures
  are deflection — 5.35 m spans at 150 mm; thickening to 200 mm clears
  all 14). Hand-calc check: the published Panel 3 worked example
  (2.70 × 5.00 m, n = 11.98 kN/m²) reproduced exactly in
  `test/verify-slabs.mjs`.
- **Phase D — Pad footings:** BS 8110 §3.11 — plan area from service
  loads (1.0Gk + 1.0Qk) over the allowable bearing pressure (1.1×
  self-weight allowance, then the real pad weight iterated in), bending
  at the column face both ways from ultimate loads (K/z/As, min steel
  Table 3.25, real bar arrangements with the two-thirds band,
  cl. 3.11.3.2), punching at 1.5d then 0.75d steps (cl. 3.7.7, links
  Eq 29a/29b with 0.87·fyv, min Asv 0.4·u·d/(0.87·fyv)), column-face
  shear min(0.8·√fcu, 5) N/mm² (cl. 3.7.7.2), line shear at 1.0d
  (cl. 3.11.3.3/3.11.3.4), eccentricity p = N/A·(1 ± 6e/B), e < B/6
  (moments from the Phase B ground-column design). Trial depth starts
  at 450 mm, steps 50 mm; the base grows rectangular where moments
  demand it. Footings are drawn in plan + section with their bars,
  pass/fail per check (words + ratio), and one-tap Fix-it
  (enlarge/deepen/more steel) plus per-footing edit, all re-verified by
  a full re-run. Adjacent pads overlapping or within 100 mm are flagged
  (combined footing is Phase H — warn only). The bearing pressure is a
  REQUIRED engineer input with NO invented default — no value blocks
  the design (loads still run); "assumed" is flagged ASSUMED on every
  card, the report line and every export. Flagship at the 150 kN/m²
  TEST bearing pressure (an explicit test input, not a site default):
  footings 22/22 pass, all at 450 mm, worst C2 ratio 0.979 (bearing),
  0 overlaps, pad self-weight 294.165 kN. Samples: bungalow 15/15,
  alagbaka 15/15, duplex 12/12, terrace 11/11, lshape 13/13, hall 9/9.
  Hand-calc check: Mosley/Bungey Example 3.15 reproduced independently
  in `test/verify-footings.mjs` (3.0 × 3.0 m, h = 600 mm, self-weight
  129.6 kN, M = 549.3 kNm total / 183.1 kNm/m, Y16 @ 250, punching
  v = 0.274 vs vc = 0.348, face 2.58 vs 4.73 — the textbook's own moment
  figure could not be retrieved, so the moment is re-derived, never
  copied).
- **Transfer beams:** a beam introduced at the floor below an upper
  column so the column can rest on it. It must run axis-aligned between
  two columns on one grid line and pass within 0.15 m of the column.
  On the flagship NO transfer beam can be drawn — all 19 first-floor
  columns sit 0.6–1.8 m off every ground column line — so all 19 records
  are no-geometry, 0 resolved, and the 4,874.528 kN stays excluded from
  the footings; the honest fix is a column below on its own footing
  (Phase D). The transfer machinery is proven by a synthetic test in
  `test/verify-design.mjs`.
- **Transfer columns — the Phase D proposal:** a new 225 × 225 ground
  column under EACH of the 19 transfer points, on its own pad footing
  sized from that point's transfer load — each column designed by the
  Phase B column design (nominal moments), each footing by the full
  Phase D design. The proposal is shown as a group with a ground-floor
  plan marking all 19 new columns (the parking-floor impact is visible
  at a glance), per-column/footing designs, and the footing totals
  before/after. Confirmation is per-point (accept all, or accept/reject
  individually) and is recorded with the engineer's name; until accepted
  the loads stay unresolved and excluded, and the Loads page says so.
  Accepting all 19 grows the footing service total from 3,592.881 kN to
  8,473.379 kN (+4,880.498 kN) and the ultimate (reduced) from 5,049.510
  kN to 11,917.253 kN. (An earlier draft of this README quoted the
  pre-Phase-F-slope-fix figures 3,586.911 / 8,461.439 / +4,874.528 kN;
  the live engine computes 4,880.498 kN — see `test/verify-phase-g.mjs`.) The UI also states honestly that a cantilever
  transfer beam was not found viable (nearest ground-column line
  0.6–1.8 m from every transfer point) and is not offered as a one-tap
  fix. The hall's 2 transfer points get the same proposal (141.744 kN).
- **Still must-verify** (flagged in the UI and the report, never stated
  as fact): Table 3.20 unbraced β, Table 3.22 biaxial β, the βa b′
  definition, column link minimum diameter (6 vs 8 mm), the beam link
  0.75d clause wording, the 1.25× corner-pressure allowance (no BS 8110
  clause found — not applied), the cl. 3.4.5.8/3.4.5.10 shear
  enhancement near supports (not applied — the line-shear check uses the
  plain Table 3.8 vc), the ×1.15 span/depth enhancement for stairs
  (ISE manual Table 3 / CECB practice — no BS 8110 clause found, not
  applied), and the design of a landing that spans transverse to its
  flight (not designed in this phase — listed as undesigned). (Phase C
  has no must-verify items left — Tables 3.12/3.13/3.14/3.15, torsion
  cl. 3.5.3.6, min steel, deflection and spacing are all verified; see
  `../analysis-factcheck.md`, Phase C.)
- **Phase E — stairs (live):** every stair flight designed to BS 8110
  §3.10 as a simply supported one-way slab strip — effective span =
  flight run + landing(s) + support breadth/2 at each beam end; waist
  trial from span/d = 20; loads per m² of horizontal area (waist ×
  √(R²+T²)/T + steps 0.5·R·24 + finishes + imposed 3.0 kN/m² shared
  stair); M = wl²/8, V = wl/2; flexure, shear Table 3.8, deflection
  Table 3.9/3.10, distribution steel Table 3.25. The storey height is
  a REQUIRED engineer input with no invented default — the drawing is
  2D plans, so the height cannot be read from it; enter it once on the
  Loads page (Materials & preferences) and the Stairs page pre-fills
  from it; the stair design is blocked until it is entered anywhere,
  exactly like the bearing pressure in Phase D. One waist thickness per project (the loads setting); a
  waist Fix-it re-runs the loads and marks the confirmation stale.
  Flagship at the 3000 mm test height: 0 of 6 flights pass — every
  flight fails deflection at the 150 mm waist and at least one
  geometry check (risers 175.7–188.6 mm, 2R+T up to 673.3 mm); after
  the thicken-waist Fix-it to 300 mm all six pass structurally but
  still fail on geometry. The 144.119 kN unresolved stair load stays
  excluded — Phase E sizes the flights, it does not re-route their
  end reactions. (An earlier draft of this README quoted 132.732 kN,
  the pre-Phase-F-slope-fix figure; the live value is 144.119 kN.) (Verified against the fppengineering half-turn
  worked example — first flight reproduced independently: ultimate
  13.95 kN/m², M 15.98 kNm, V 21.11 kN, K 0.03, vc 0.58 vs v 0.14;
  the example's second flight is internally inconsistent and is not
  asserted; see `../analysis-factcheck.md`, Phase E, and
  `test/verify-stairs.mjs`.)
- **Phase G — reports + exports (live, the last analysis phase):**
  the stepper was complete at Phase G (Loads → Beams → Columns →
  Slabs → Footings → Stairs → Roof → Report); Phase H2 added a
  Detailing step after Roof, before Report. The Report page
  (`#/app/project/:id/report`) shows the verdict, per-phase pass/fail
  with worst members, footing totals before/after the transfer
  proposal, the assumptions box (bearing, wind, storey height,
  covering — each with value + source or ASSUMED flag), the must-verify
  list, and the unresolved items (19 transfer points with their traced
  loads; 2 unresolved rooms — the stairwell on each upper floor, the
  ground floor now resolving as ground-bearing room areas; the stair reconciliation note). The JSON
  report (`<project>-whole-report.json`, plus one-floor-on-its-own)
  carries every number as a traced value (value + source + formula +
  clause + inputs); `test/verify-phase-g.mjs` asserts the walk is
  clean. The PDF is the browser's print-to-PDF: the report page has a
  print stylesheet and the page says plainly "Save as PDF from your
  browser's print dialog" — no file is ever served with a .pdf name
  that is not a PDF. Exports are whole-file AND one-floor-on-its-own
  for multi-floor projects (single-floor: whole only): IFC 2x3
  (columns, beams, slabs, footings, stairs, roof truss IfcMembers,
  accepted-only transfer columns — no rebar, never a proposed column
  the engineer has not accepted), SAF 2.1.0 as a real .xlsx
  (nodes, curve members, surface members, cross-sections, materials,
  supports — no loads, no RelConnects, stated on the page), Prota DXF
  (AXES + COLUMNS + a reference-only BEAMS-REF layer) and the drawing
  DXF (now with a FOOTINGS layer). Import (`#/app/import`, from the
  dashboard): upload an IFC or SAF export from ProtaStructure — the
  native .pst file is proprietary and cannot be imported — and the site
  runs ProtaStructure-style model checks (duplicate members,
  zero-length members, unconnected nodes, members without support,
  overlapping members, columns with no beam/slab, members outside the
  storey range; axis checks and overlapping slabs are honestly
  "not checked" with the reason) with Fix-it buttons, then creates the
  imported model as its own project and runs the site's own design
  checks on it. Round-trips verified: flagship IFC re-imports to 74
  columns / 91 beams / 14 slabs / 22 footings / 6 flights / 624 truss
  members; flagship SAF parses back to the same counts. See
  `../analysis-factcheck.md`, Phase G, and `test/verify-phase-g.mjs`.
  The Report page also carries a BBS summary (Phase H2 — total steel,
  totals by bar size, FAILED weight, lines to confirm) with a link to
  the Detailing page.
- **Phase H1 — frame solver (live):** matrix-stiffness 2D plane-frame
  solver (`js/solver.js`, `test/verify-solver.mjs`, 100 checks), a
  method toggle inside Beams/Columns (coefficients stay the default);
  the solver's governing moments feed the same design checks. A live
  ProtaStructure cross-check is still owed (must-verify
  frameSolverProta). See `../analysis-factcheck.md`, Phase H1.
- **Phase H2 — detailing + BBS (live):** bar bending schedule collation
  (`js/bbs.js`, `test/verify-bbs.mjs`, 197 checks) and detail sheets
  (`js/detailing.js`, `test/verify-detailing.mjs`, 63 checks) — beam
  elevations, column sections + elevations, slab plans, all drawn as
  SVG with the same bar marks as the BBS, the report and the CSV.
  Route `#/app/project/:id/detailing`, a real Detailing step in the
  stepper after Roof, before Report. Bar weights verified against
  BS 4449 tables (Y8 0.395, Y10 0.617, Y12 0.888, Y16 1.578, Y20 2.466,
  Y25 3.854 kg/m); laps per BS 8110 Table 3.27 (44d tension / 36d
  compression at C30, ×1.4 top-bar factor where cover < 2φ);
  curtailment per cl. 3.12.9/3.12.10.3; bending shapes per BS 8666
  shape codes. Lengths that cannot be derived are marked "length to
  confirm", never invented. FAILED members are drawn as FAILED with
  the reason, never as if they passed. Exports: BBS as a real CSV
  (whole-project and one-floor-on-its-own, from the same engine run)
  and detail sheets via the print stylesheet (browser print-to-PDF,
  no fake PDF). The BBS is computed live from the design on every
  render/export, so it cannot go stale. Flagship BBS: 581 lines,
  243 members, 10,659.51 kg, 6,278 bars (R8 1,277.23 kg, Y8 611.89,
  Y10 1,681.99, Y12 2,431.63, Y16 1,987.44, Y20 1,211.73,
  Y25 1,457.60); 52 lines to confirm; FAILED members carry
  4,872.61 kg. See `../analysis-factcheck.md`, Phase H2, and
  `test/verify-bbs.mjs` / `test/verify-detailing.mjs`.
- **Not yet built:** Phase H3 (transfer/deep beams, piles/raft, shear
  walls/cores, lateral, seismic note) — LATER, not this phase. The
  analysis phase (A–G) plus the frame solver (H1) and detailing + BBS
  (H2) are complete.

## What v1 does NOT do

No final sizing — that stays in ProtaStructure. Detailing drawings +
BBS are produced by the site (Phase H2) as a checked design aid, not a
substitute for the checking engineer.

## Samples (all figures computed by the engine from the drawn geometry)

| Project | Figures |
|---|---|
| **2-storey apartment block with ground-floor parking** (flagship — the owner's real drawing, cleaned by Arch2Struct) | 22/26/26 = 74 columns, 27/32/32 = 91 beam spans, longest 6.7 m; 2 stair flights per floor |
| 3-bedroom bungalow | 15 columns, 21 beam spans, longest 5.6 m |
| 2-storey block — Alagbaka | 15/15/15 = 45, 21 spans/floor, 5.6 m |
| 1-storey duplex, open-plan | 12/12 columns |
| Terrace house (party walls) | 11/11 columns |
| L-shaped bungalow | 13 columns, longest 5.6 m |
| First-floor hall over open ground floor | 9/12 = 21; three new columns on the hall beam line — the middle one splits the 7.0 m hall beam 3.5 + 3.5 m over the ground-floor spine beam, the two end ones warned (no beam below); none discontinued; longest 6.0 m, shortest 3.0 m ground / 2.5 m first |

The flagship is the first example on the Examples page and the featured
"Main example" on the landing page (badge + source file
`Complete_2_Storey_CAD_FILE_11_7gl2.dwg` + an "Open it" button into the
editor). Counting rule (owner, 31 Dec 2026): STOREYS count floors above
the ground only, so ground + first + second + roof plan is a 2-storey
building; "floors" counts all levels (3 floors). Its walls, rooms and
stairs are the actual cleaned geometry
from the owner's DWG (generated by
`acceptance/generate-flagship-example.cjs`); the figures above are the
measured engine output on that geometry. Its first/second floors have
2 warned over-max spans each (the 6.7 m north-middle beams — warned,
never silently fixed by adding columns) and its ground floor has 4
under-min spans (1.4–1.45 m core-wall stubs); those are the real numbers,
not hand-tuned targets. Every column carries a reason (frame node,
beam-line end, jog corner or span support) — see `js/engine.js`.

## Layout

- `index.html`, `404.html`, `.nojekyll` — entry points
- `css/main.css` — design system (navy `#0F172A` shell, blue `#2563EB` accent)
- `js/` — `store.js` (state/localStorage), `data.js` (samples: walls+rooms
  only), `geometry.js`, `dxf.js` (parser), `cleanup.js` (wall cleanup:
  face merging, gap bridging, stair classification, removal report),
  `dwg.js` (.dwg → DXF via
  cadkit-wasm: loader vendored in `js/vendor/cadkit/`, wasm from the
  jsDelivr CDN at conversion time), `engine.js` (placement),
  `planview.js`, `frame3d.js`, `ifc.js`, `dxfexport.js`,
  `views-public.js`, `views-app.js`, `app.js` (router)
- `test/` — `verify-figures.mjs` harness, `verify-cleanup.mjs` (cleanup
  rules), `verify-flagship.mjs` (flagship discoverability: landing Main
  example section + Examples card badge/source file + "Open it" route),
  `sample.dxf` fixture,
  `dwg-smoke.mjs` (DWG end-to-end on the owner's real file)
- `ARCHITECTURE.md` — build spec (file layout, data model, contracts)
