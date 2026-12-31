# Arch2Struct MVP — build spec (v1)

Static site only: plain HTML/CSS/JS, no build step, no backend, no paid services.
Deploy target: GitHub Pages, repo `Kamarudeen-Balogun/arch2struct`, site root
`~/workspace/arch2struct/mvp/`. All asset URLs RELATIVE (project Pages base
path is `/arch2struct/`). Hash routing (`#/…`) so deep links work on Pages.

## Design system (from the approved mockup)

- Navy `#0F172A` — top bar, sidebar, headings, primary text on light.
- White `#FFFFFF` — surfaces and page background.
- Blue accent `#2563EB` — primary buttons, active nav, proposed columns.
- Light grey surfaces `#F3F4F6` — cards, panels, canvas background.
- Status colours ONLY for status, always icon + words, never colour alone:
  green pass, amber warning, red fail. Text contrast ≥ 4.5:1.
- Typography: system stack (`-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`); no webfont dependency.
- Touch targets ≥ 44px, 8px gaps. No sideways scroll at 390px. Sticky top bar
  must not cover content. Mobile: bottom tab bar for internal pages; editor
  canvas full-screen with settings in a bottom sheet. Hamburger/menu opens as
  a fixed overlay, never pushes the page down.
- Every action gives feedback: loading state on Generate/Regenerate (button
  disabled + spinner), success toast after export, error next to the problem.
  Confirm before any delete (in-app ConfirmDialog, never `window.confirm`).
- Every page reachable by a visible link (top nav / sidebar / bottom bar /
  footer). Active nav item visibly highlighted.

## Pages (hash routes)

Public (top nav): `#/` landing, `#/how` How it works, `#/examples` Examples,
`#/faq` FAQ, `#/signin` Sign in (demo only), `#/signup` Create account (demo).
The landing features the flagship as a "Main example" section right after
the hero (badge, source DWG filename, journey stages, engine-computed
figures, "Open it" button into the editor — see `js/views-public.js`); the
Examples page flagship card carries the same badge and source filename.
Internal (sidebar + top bar + mobile bottom bar): `#/app` Dashboard / My
projects, `#/app/new` New project, `#/app/project/:id/editor` Editor,
`#/app/project/:id/frame` Frame view (3D), `#/app/project/:id/report` Report
(full project report + JSON downloads), `#/app/project/:id/export` Export,
`#/app/import` Import from ProtaStructure, `#/app/settings` Settings.
Demo auth: sign-in form accepts any email + password ≥ 6 chars, stores a
local session in localStorage, clearly labelled "Demo — no real account in v1".
Sign out clears it. Internal pages redirect to `#/signin` without a session.

## File layout (each builder owns only its files)

```
index.html            shell: top bar, sidebar, bottom bar, <main id="view">, toast root, modal root
404.html              redirect to index.html preserving the hash route
.nojekyll             empty (GitHub Pages: serve files as-is)
css/main.css          all styles
js/store.js           state: session, projects, preferences; localStorage persistence
js/data.js            sample projects (WALLS + ROOMS ONLY — see below) + standards
js/geometry.js        pure geometry utils (no DOM)
js/dxf.js             DXF parser (LINE/LWPOLYLINE/POLYLINE/TEXT, layers, INSUNITS)
js/cleanup.js         wall cleanup (pure, no DOM): double-face centreline merge,
                      gap bridging ≤2.0 m, stair classification, removal report
js/dwg.js             in-browser .dwg → DXF via cadkit-wasm 0.5.8 (loader vendored in js/vendor/cadkit/, wasm from the jsDelivr CDN at conversion time — see “DWG upload”)
js/engine.js          placement engine + continuity + checks (pure, no DOM)
js/planview.js        2D plan renderer (SVG) + column drag/delete/add, room labels
js/frame3d.js         isometric 3D frame renderer (SVG, drag rotate, presets, zoom)
js/ifc.js             IFC2x3 STEP writer (IfcColumn/IfcBeam, storeys)
js/dxfexport.js       Prota-friendly DXF writer + structural drawing DXF
js/views-public.js    landing, how, examples, faq, signin, signup
js/views-app.js       dashboard, new, editor, frame, report, export, settings
js/app.js             hash router, shell wiring, toasts, modal, boot
test/verify-figures.mjs  Node harness: engine on samples, assert target figures
test/verify-cleanup.mjs  Node harness: cleanup rules on synthetic cases
README.md             what it is, how to run locally, v1 boundaries
```

Load order in index.html: geometry, dxf, cleanup, dwg, engine, data, ifc, dxfexport,
planview, frame3d, store, views-public, views-app, app. All scripts are plain
`<script src="js/….js">` (no modules — must also work from `file://`), except
that `js/dwg.js` dynamically imports the vendored cadkit ES module at
conversion time and initialises it with the wasm from the jsDelivr CDN
(`js/dwg.js` CDN_WASM_URL; needs http(s) — from `file://` the DWG path
fails and the page says to upload a .dxf instead).

## Data model (exact shapes — every module uses these)

```js
// A project: walls + rooms are the stored plan geometry; stairs are stored
// too when the floor came from a cleaned upload (or the flagship example).
// Columns/beams are always computed by the engine, never stored as facts.
Project = {
  id: string, name: string, createdAt: string (ISO), updatedAt: string,
  status: "Draft" | "Reviewed" | "Exported",
  storeys: [ Floor, ... ],          // index 0 = Ground; NO storey cap —
                                    // any number of storeys (31 Dec 2026:
                                    // "It must not be capped, it needs to
                                    // be able to do everything"). Named
                                    // floors run Ground–Ninth; beyond
                                    // that the name is "Floor N".
  prefs: Prefs,                      // snapshot of preferences at generation
  overrides: { addedColumns: {floorIdx: [Col]}, removedColumnIds: [string],
               movedColumns: {colId: {x, y}} }   // engineer edits; may be {}
}
Floor = { name: "Ground floor" | "First floor" | ..., level: number (0,1,2…),
          height: number (m, default 3.0),
          walls: [ {x1,y1,x2,y2} ],           // metres, axis-aligned in v1
          rooms: [ {name, type, polygon: [[x,y],…], labelAt: [x,y]} ],
          stairs: [ {orientation, x0,x1,y0,y1, treads, lines, stairId,
                     riseShare, direction} ],  // optional: cleaned uploads
          cleanup: { inputWalls, outputWalls, mergedPairs, ... } }
          // optional: the cleanup report for that floor, see js/cleanup.js
Col = { id: "C1", x, y, floor: number, status: "continuing"|"new"|"discontinued",
        size: [w,h] (mm), onBeamBelow: bool }   // status computed by engine
Beam = { id: "B1", x1,y1,x2,y2, floor, size: [w,h] (mm), span: number (m) }
Prefs = { maxSpan: 6.0, minSpan: 2.5, colSize: [225,225], beamSize: [225,450],
          code: "BS 8110", roomWeights: {"Sitting Room":3,"Dining":3,
          "Bedroom":2,"Kitchen":1,"Toilet":1,"Corridor":1,"Hall":2,"Unlabelled":2} }
```

Standards (shown beside every editable setting; never invented):
- max span: 6.0 m — BS 8110. min span: 2.5 m. Column 225×225 mm.
  Beam 225×450 mm. Design code: BS 8110 (Nigeria). Span/depth: cantilever 7,
  simply supported 20, continuous 26 (guidance only).
- Room weights: Sitting Room / Dining = High (3), Bedroom = Medium (2),
  Kitchen / Toilet / Corridor = Low (1), Hall = Medium (2). Weights are
  editable; dropping a room below its standard weight warns everywhere.
- Settings with no established standard (project name, storeys, profile,
  view controls) say "No standard set" — never invent one.

Preferences rules: the engineer's value drives Generate/Regenerate, plan,
frame, report and exports. Going beyond a standard (max span > 6.0 m, min
span < 2.5 m, smaller column/beam, room below standard weight) shows a clear
warning NAMING the standard, in the control, editor, bell, cards, frame,
report and export — but is always ALLOWED, never blocked. Saved Settings
persist (localStorage) as defaults and pre-fill New Project and the editor.
Yours-vs-standard is stated in report/frame/export wherever they differ.

## Engine rules (js/engine.js — `generateLayout(project, prefs)`)

Input: a Floor's walls + rooms + prefs. Output:
`{ columns: [Col], beams: [Beam], warnings: [Warning], rejected: [Rejected],
stats: {columns, beams, longestSpan, shortestSpan} }` where
`Warning = { level: "warn"|"info", code, message }` and
`Rejected = { x, y, reason, reasonText }` (why a candidate was NOT a column).
Every Col carries `reason` + `reasonText` (why it IS a column).

1. Candidates = wall intersections + wall corners + wall endpoints, snapped
   to a 0.05 m grid, deduplicated. A candidate inside a High-weight room
   polygon (not on a wall line) is forbidden; inside Medium/Low, penalised
   by weight × distance into the room. Candidates on wall lines/corners are
   preferred (cost 0).
2. NECESSITY RULE (selectColumns) — a column exists only where it is
   structurally needed to carry the spans and support the frame, never
   because a wall happens to end there. The old rule ("a column at every
   free wall endpoint, every corner/turn and every T/cross junction")
   gave 39/62/62 columns on the owner's real drawing — 62 over the 15–45
   target on the upper floors, with columns standing on partition stubs
   and door lines that carry nothing. The necessity rule gives 22/26/26
   on the same drawing (74 total), every kept column carrying a named
   reason. Measured breaks that make the rule principled, not tuned:
   structural wall runs are ≥ 6.0 m and the longest non-structural run
   is 5.35 m on the upper floors (break 5.35 → 9.6 m), so maxSpan =
   6.0 m (BS 8110) selects exactly the frame lines; secondary lines
   sit exactly 0.60 m from their primary wall line (next independent
   parallel is 1.45 m away), so a 0.60 m band with ≥ 1.0 m overlap
   identifies them. Selection order:
   a. Secondary-line candidates are REJECTED (moved onto the primary
      wall line, never selected at their own position): a line 0.60 m
      off a structural wall line, overlapping it ≥ 1.0 m, is a door/
      window line — the tutor's door-clash case (Dubeke Consultz,
      "Complete Building (Structural) Design On Prota Structure (Best
      For Beginners)": the column on grid C is moved because it clashes
      with a door on the first floor; a beam is cantilevered to the edge
      to receive it at the first floor, the original marked
      discontinued, the moved one new). The engine has no door geometry
      (the parser skips door blocks), so this geometric form is the
      implementable check; a true door-position check needs parser work
      and is a follow-up, not something to pretend exists.
   b. Frame nodes — a candidate where two structural runs cross — are
      kept (frame-node): the frame's corners and intersections.
   c. Structural-run ends (exact endpoint match) are kept
      (beam-line-end): the end of a beam line.
   d. Hull vertices that are turns or free ends are kept (frame-node):
      the outer frame's corners.
   e. Jog corners — a junction ON a structural run whose cross wall
      runs to a hull vertex — are kept (jog-corner): the wall steps
      (the real 0.60 m side-wall step and 0.45 m north-facade step on
      the owner's drawing), and without them the outer wall segments
      lose their edge beams.
   f. Span supports — per structural run, worst gap first, junction-
      first then nearest midpoint — are kept (span-support): each one
      splits a named over-max gap (e.g. "splits 6.7 m gap on h:11.05
      4.95-33.25 (28.3m) into 2.85 m + 3.85 m"). If no candidate exists
      on a run, the over-max span stays and is WARNED — the engine
      never invents a column to fix it.
   Rejected candidates carry a reason: secondary-move, interior-free-
   end, partition-corner, partition-junction, not-needed. Kept columns
   carry reason + reasonText, and the layout returns a `rejected` array
   so the report can say, per floor, why each kept column is needed
   and which removed columns were redundant and why.
   ALTERNATIVES CONSIDERED (measured on the real drawing, upper floors
   — columns / beams / longest / over-max / under-min):
   - A column-at-every-junction (old rule): 62/77/6.7/2/34 — over
     target, columns on partition stubs and door lines.
   - B tutor's redistribution: same columns as the necessity rule on
     this drawing; differs in process (each move recorded
     discontinued→new, engineer decides where no receiver exists).
   - C minimum-spacing merge ≤ 0.60 m: 44/53/5.25/0/20 — in range but
     a count cut: merging the jog pairs deletes the north-middle beams
     (the span is "fixed" by deleting beams), keeps purposeless
     partition-stub junctions, drops/keeps by distance lottery.
   - D1 necessity strict (no jog corners): 24/28/6.7/2/0 — leaves the
     outer wall segments beam-less (only one column each).
   - D2 necessity + jog corners (THIS RULE): 26/32/6.7/2/2 — complete
     frame, every outer wall segment has an edge beam; the two
     under-min warnings are the 0.6 m spine segments across the side-
     wall jogs (continuous-beam artifacts, explained in the warning).
   - F D2 + 0.50 m jog-bridge: 28/34/5.85/0/2 — bridges the 0.45 m
     gap to the north-middle wall, clearing the over-max spans, but
     adds columns at positions the cleaned plan does not contain.
     Strongest alternative; a judgement call for the owner.
   The tutor's pattern is honoured, not deleted: a new column upstairs
   is valid where a beam below is designed to receive it. On the
   owner's drawing the first floor has 7 such justified beam-supported
   new columns (all on the ground spine beams); the other 19 new
   columns have no beam below and are WARNED, never deleted — the
   ground floor is parking with a different grid, so those walls need
   transfer/cantilever beams (analysis Phase B). No true cantilever
   case exists on this drawing; the closest is (28.05, 11.75), 0.15 m
   past the last ground beam end (tolerance boundary), warned NO-BEAM.
   Phase B (31 Dec 2026) proved no transfer beam can be drawn for any
   of the 19: each sits 0.6–1.8 m off every ground column line, and a
   transfer beam must pass within 0.15 m of the column — so all 19
   stay unresolved and the honest fix is a column below on its own
   footing (Phase D). See `../analysis-factcheck.md`, Phase B section.
3. Beams: connect adjacent columns along wall lines (same x or same y, no
   wall gap between them). Beam span = distance between the two columns.
   A beam segment longer than maxSpan is a warning ("over {maxSpan} m max —
   consider an intermediate column") — the engine does NOT silently add a
   column; it warns and lets the engineer decide. A beam under minSpan
   whose endpoint is a jog-corner carries the note "Short segment of a
   continuous beam across a wall jog, not a standalone span."
4. Multi-storey continuity (per column position, tolerance 0.15 m):
   - column on floor N with a column below on floor N−1 → "continuing".
   - column on floor N with NO column below → "new": valid ONLY if a beam
     on floor N−1 passes under it (within the column footprint) — show as
     info "starts here — supported by beam below", NOT a warning.
   - column on floor N−1 with no column above → "discontinued": show as
     info/ghost on floor N ("stops below"), NOT an error.
   - NEVER "fix" a new column by adding a column in the room below.
5. `generateLayout` must be PURE and deterministic (same input → same
   output). No randomness, no Date, no DOM. All figures shown anywhere
   (counts, spans) come from its output — never hand-typed.

## Sample projects (js/data.js) — WALLS + ROOMS ONLY

Flagship (first in EXAMPLES, id `apartment-3storey`): the owner's own
drawing, source file `Complete_2_Storey_CAD_FILE_11_7gl2.dwg`, ground +
first + second + roof plan. COUNTING RULE (owner, 31 Dec 2026): STOREYS
count floors above the ground only — ground + first + second is a
2-storey building; "floors" counts all levels including ground (3
floors). Floor names (Ground / First / Second) are not storey counts
and never change. The displayed name is the 2-storey name; the
journey stages on the landing (Converted → Cleaned → Columns & beams →
Design & analysis) light up only for stages that exist in the product —
Design & analysis lights up once a project has design output
(`hasDesignOutput()` in `js/views-public.js`); the analysis stepper
inside a project shows Loads, Beams, Columns, Slabs, Footings, Stairs
and Roof and Report all live — the stepper is complete since Phase G
(Loads → Beams → Columns → Slabs → Footings → Stairs → Roof → Report),
with a Detailing step added by Phase H2 after Roof, before Report
(Loads → Beams → Columns → Slabs → Footings → Stairs → Roof →
Detailing → Report).

Six examples, each openable as a full project (editor, 3D frame, report,
export). Store only wall segments + room polygons + labels; the engine
computes columns/beams. Target figures the engine MUST reproduce (asserted
by `test/verify-figures.mjs` — if a layout does not reproduce them, change
the WALLS, never the figures):

| Project | Floors | Target figures (computed by engine) |
|---|---|---|
| 3-bedroom bungalow | 1 | 15 columns, 21 beam spans, longest span 5.6 m |
| 2-storey block — Alagbaka | 3 | 15/15/15 columns = 45 total, 21 spans/floor, longest 5.6 m |
| 1-storey duplex, open-plan ground floor | 2 | 12/12 columns, sitting/dining column-free |
| Terrace house (party walls) | 2 | 11/11 columns |
| L-shaped bungalow | 1 | 13 columns, longest span 5.6 m |
| First-floor hall over open ground floor | 2 | 9/12 columns = 21 total, 12 beams ground / 15 first, longest 6.0 m, shortest 3.0 m ground / 2.5 m first; three new columns on the hall beam line — the middle one (6, 3.5) over the ground-floor spine beam, splitting the 7.0 m hall beam 3.5 + 3.5 m, the two end ones warned (no beam below); none discontinued |

Bungalow rooms (12 m × 9 m; reworked 30 Dec 2026 so no span is under the
2.5 m min span — the brief's 5.0×4.5 sitting room did not fit that rule):
Sitting Room 4.0×5.9 High, Dining 2.5×3.4 High, Bedroom 1 4.0×3.1,
Bedroom 2 2.5×3.1, Bedroom 3 5.5×2.5 Medium, Kitchen 2.5×3.4 Low,
Toilet 3.0×3.4 Low, Corridor 8.0×2.5 Low. All room sizes are the honest
wall loops, computed from the drawn geometry.
The hall example: the middle new column MUST sit over a corridor beam
(Low-weight room, never the sitting room) and the reason (7.0 m → 3.5 +
3.5 m) must be shown wherever the column is shown. The two end new
columns have no beam below and are warned (they need transfer beams).
No column is discontinued on the hall — the ground floor has no column
at (2.5, 0), so there is no ghost upstairs. Reworked 30 Dec 2026: the
old 8.0 m figures could not be clean (end stubs 2.0 m from the outer
walls, corridor band 1.0 m deep — exhaustive search, 2,304 combos, 0
pass), so the figures changed to a 7.0 m beam 2.5 m from each outer wall
with a 2.5 m corridor band; every span is now within 2.5–6.0 m on both
floors and the hall passes the min-span assertion like every other
sample. Do not "fix" the hall by adding columns or moving the beam
without re-checking every hall assertion.

## DXF parsing (js/dxf.js — `parseDXF(text)`)

Parse DXF ASCII (R12–R2018, ENTITIES section). Entities: LINE, LWPOLYLINE,
POLYLINE (incl. VERTEX), TEXT/MTEXT (text + insertion point), INSERT (ignore
in v1, note it). Read layers; read INSUNITS for scale (default mm→m).
Return `{ layers: [name], walls: [{x1,y1,x2,y2,layer}], texts: [{text,x,y}],
units: string, warnings: [] }`. The New Project page lists the layers found
and asks the engineer to pick the wall layer (default: the layer with the
most LINE/LWPOLYLINE length). Room type from TEXT by keyword: sitting/
lounge/parlour → Sitting Room; dining → Dining; bedroom/bed → Bedroom;
kitchen → Kitchen; toilet/bath/wc → Toilet; corridor/passage → Corridor;
hall → Hall; else Unlabelled. Rooms are closed wall loops containing a label
point; unlabelled loops default to Medium weight and are editable in the
editor. Parse errors are reported next to the upload (file name, line
number where known), never as a silent empty plan.

## Wall cleanup (js/cleanup.js — `cleanupWalls(walls, texts)`)

Runs at upload time (after parse + wall-layer selection), never for the
built-in examples. Pure, no DOM, no module-level mutable state: in,
cleaned data out. Merges each wall's two parallel faces (0.20–0.25 m
apart, centre 0.225 m, overlap ≥0.5 m) into one centreline; drops
non-walls (diagonal, <0.5 m, no face partner, jamb closers, grid lines
>20 m); bridges door/window gaps along a wall line up to 2.0 m, never
across a corner or where a perpendicular wall crosses the gap; snaps/
extends endpoints ~0.30 m and merges collinear overlaps so loops close.
Every output is traceable: `{ walls, stairs, report }` with merged
pairs, dropped lines + reasons, bridged gaps. Stairs are classified
into a separate channel (tread-bundle pattern, ~0.30 m spacing; layer
name preferred when present) — never walls, never dropped, never in
the removal report. `removalReport(parsed, result)` names the
parser-skipped categories (INSERT blocks, DIMENSION, HATCH, curves) so
the preview's before/after counts them. The cleaned plan is previewed
on the New Project page; Generate stays disabled until the user taps
“go ahead” on every uploaded floor. Upload limit 50 MB (the owner's
converted DXF is 33 MB). Test: `node test/verify-cleanup.mjs`.

## DWG upload (js/dwg.js — cadkit-wasm 0.5.8, MIT OR Apache-2.0)

A .dwg uploads per floor alongside .dxf (25 MB limit on both). The file
never leaves the device: only the converter binary is downloaded, once,
from the jsDelivr npm CDN — cadkit-wasm's JS loader is vendored in
`js/vendor/cadkit/` (`cadkit_wasm.js`, `LICENSE-MIT`, `LICENSE-APACHE`,
`NOTICE`), but the 2.7 MB `cadkit_wasm_bg.wasm` is NOT in the repo (the
repo tooling cannot push non-UTF-8 files and there are no git credentials
on the build VM), so at conversion time `js/dwg.js` initialises the
loader with `https://cdn.jsdelivr.net/npm/cadkit-wasm@0.5.8/web/cadkit_wasm_bg.wasm`
(exact path inside the published package; 2,686,432 B, SHA-256 pinned in
`test/dwg-smoke.mjs`, which also hash-checks the local vendored copy
against it). The DWG is then converted to DXF in the browser (a few
seconds on a large file — the UI shows progress), then the existing DXF
parser + engine run on the result exactly as for a .dxf. If the CDN
cannot be reached, the user gets a clear message (check the internet
connection, or upload a DXF instead) — the page never fails silently.
Do NOT use dwgdxf — its live conversion was blocked by an execution-risk
check and remains unverified.

After conversion the user picks, per floor: (1) the wall layers, with
LINE/LWPOLYLINE counts per layer (junk layers — G-IMPT, dimension, DIM,
Grids, level markers — unticked by default); (2) ONE view — a real DWG
stacks several drawings in one model space (plans, elevations, sections),
so `detectViews()` finds them by coordinate gaps (Y-bands, then X-clusters)
and the user picks which is this floor; the rest is never fed to the
engine as one plan. "Apply selection & trim" clones the document,
`retainLayers()` the picked layers, `purgeUnused()` (this is what actually
shrinks the file — block definitions such as the G-IMPT 3D-plant junk are
dropped with it), exports the trimmed DXF, parses it, keeps only the
picked view's walls and normalises the origin to 0,0. The trimmed DXF is
downloadable from the page, with its size shown. Trimming matters: the
owner's 4.5 MB DWG converts to an 18.3 MB DXF (the ODA reference converter
writes 33 MB — over the cap), and trimming takes it to ~1.3 MB, so the
25 MB cap does NOT need raising for the in-browser flow. A user
re-uploading an externally converted 33 MB DXF would still be refused —
that is a decision for later, not a silent cap change.

Conversion failures name the reason (corrupt/truncated, not a DWG file,
unsupported version, too large/complex) and point to the DXF fallback
(export a DXF from AutoCAD). INSERTs are NOT exploded: exploding the
owner's file balloons it to 87k entities / 35 MB. No bundler, no special
headers, no COOP/COEP.

Converter vs engine, kept separate: the converter's verdict is only that
layers and wall entities survive (verified on the owner's real DWG:
AC1018, 32 layers, 6,150 entities, A-WALL's 285 LINEs, `line` layer
3,799 wall segments, 0 warnings). The raw double-line drawing on its own
would propose ~639 columns per floor — that is what the cleanup step
(`js/cleanup.js`, see “Wall cleanup”) exists for: after cleanup the same
drawing gives 22/26/26 columns (74 total, 91 beam spans) under the
necessity rule in js/engine.js. Test: `node test/dwg-smoke.mjs`.

## Exports (the ProtaStructure contract — from the research report)

- IFC (`js/ifc.js`, `exportIFC(project, layouts, prefs, {design, loads, floorIndex})` → string):
  IFC2x3 STEP. IfcProject → IfcSite → IfcBuilding → IfcBuildingStorey per
  floor (elevation = level × storey height). IfcColumn per column, IfcBeam
  per beam (rectangular profiles = chosen sizes; the beam extrusion runs
  ALONG the beam — a pre-Phase-G bug extruded beams vertically by the span
  and was fixed in Phase G when the round-trip test caught it), IfcSlab
  `.FLOOR` per designed panel (ground-bearing panels excluded), IfcFooting
  per designed pad (ground floor only), IfcStair + IfcStairFlight per
  designed flight (risers = treads), IfcMember per roof-truss member (top
  floor only), and IfcColumn + IfcFooting for transfer-proposal columns
  ONLY where the engineer accepted them. Correct storey assignment, metre
  units, GlobalIds unique (deterministic from project id + member id — no
  randomness). Discontinued ghosts are NEVER IfcColumn entities.
  PLACEMENT RULE (31 Dec 2026, Prota IFC fix): a member's local placement
  point is RELATIVE to its storey — the storey placement at (0,0,elev)
  carries the elevation. Writing the absolute elevation into the local
  point doubled it (first floor at 6–9 m, second at 12–15 m, truss apex
  at 17 m), so Prota created a spurious storey at 21 m and piled the
  beams onto it. The site's own reader had the same blind spot (it
  dropped PlacementRelTo), so the round-trip never caught it; the reader
  now resolves the full placement chain, and phase-g pins the absolute
  Z per floor (max 11.08 m).
  SOLID POSITION RULE (31 Dec 2026, geometry-doubling fix): the swept
  solid's Position is in the PRODUCT's local system (origin at the
  ObjectPlacement point), NOT in storey coordinates. The writer used
  to reuse the same IFCAXIS2PLACEMENT3D for the solid's Position and
  for the ObjectPlacement's RelativePlacement, so a conformant reader
  added the offset twice and every member's geometry sat at 2x its
  position — beams at Z 5.10/8.10/11.10 (90 of 91 piled onto the top
  storey), slabs a storey up, stair flights outside the building
  (Prota showed no stairs), the 3D scattered. The solid now gets its
  own placement at the product-local origin (0,0,0). The site's own
  reader ignores the solid Position (it reads position from the
  ObjectPlacement only), so the round-trip never caught this either;
  phase-g now pins every solid Position at (0,0,0) and the full
  geometry position (placement + solid Position) against the intended
  coordinates. Known minor offset: a beam's profile is centred on the
  product origin (the soffit), so in Prota the beam sits bd/2 = 0.225 m
  low — it stays inside its storey band, so storey assignment and the
  cross-check are unaffected.
  IfcReinforcingBar is deliberately NOT emitted: whether ProtaStructure
  imports it usefully is still must-verify. Include a header comment
  stating the file is a proposal, not a design.
- SAF (`js/saf.js`, `buildSAF(project, layouts, loads, design, {prefs, floorIndex})` → `{bytes, sheets, counts, omitted, mustVerify}`):
  Structural Analysis Format (saf.guide) as a real `.xlsx` file —
  9 sheets, headers copied verbatim from the official SAF example house
  files (2.0.0 and 2.1.0) and the saf.guide 2.1.0
  spec: Project and Model rows match the official example's rows in the
  example's order (Project 11 rows incl. Created/Last update; Model 20
  rows incl. Status/Owner/Revision number/Created/Last update; Source
  application Arch2Struct, SAF Version 2.0.0
  (declared 2.0.0 because ProtaStructure's importer is labelled 2.0.0;
  the 2.0.0/2.1.0 examples carry identical headers, so the file is valid
  for both readers), Source company, Global coordinate system Z vertical,
  LCS of cross-section ZYX, System of units Metric, National code
  EC-Standard-EN — the official example's value; the design is BS 8110,
  stated on the Export page and in the report, not in this enum);
  StructuralMaterial
  (CONC-C30, TIMBER-C16/C24/TR26; E modulus / G modulus filled — timber
  G is the EN 338 Gmean (C16 540, C24 690, TR26 690) / Poisson
  coefficient / Thermal expansion 1e-05 as a NUMBER); StructuralCrossSection
  (Parametric Rectangle, Parameters 'H;B', A/Iy/Iz empty as in the
  example — the reader derives them); StructuralPointConnection (nodes);
  StructuralCurveMember (30 cols: Column/Beam/TrussChord/TrussDiagonal,
  Begin node / End node, System line Centre, Behaviour Standard for
  frame members / Axial force only for truss, LCS `Y by vector` for
  columns, `Z by vector` for beams/truss); StructuralSurfaceMember
  (23 cols: Plate, Constant thickness, System plane Top, Behaviour
  Isotropic, LCS Type X by vector, Shape Flat); StructuralStorey (one row
  per exported floor); StructuralPointSupport (Fixed, ux/uy/uz/fix/fiy/fiz
  Rigid at footing bases). Every sheet carries a deterministic-UUID Id
  column; node/edge lists use ';' with no space. Root cause, 31 Dec 2026:
  the first export's headers were taken from SAF-using tools' summaries,
  not saf.guide or the example — the curve sheet lacked six REQUIRED
  columns (System line, four Analysis eccentricities, Behaviour in
  analysis) and used 'Beginning node' for 'Begin node', the Material /
  Cross-section / Surface / Support headers were wrong the same way, and
  the Project and StructuralStorey sheets were missing — so
  ProtaStructure's name-based reader found no valid required columns and
  the import closed with no error and no members. The 2.0.0 and 2.1.0
  example files carry identical headers for every sheet emitted here, so
  the file is valid for both readers. Only the concrete E value
  (20 + 0.2·fcu GPa, BS 8110-2) remains must-verify.
  Second round, 31 Dec 2026: the 2.0.0 declaration went live but Chief
  imported a stale 2.1.0 download, so it is still untested; diffing our
  file against the official example with a shared-string-aware parser
  then found four more deviations, all fixed in the same pass —
  National code was EC-BS-EN (not a valid SAF enum; now EC-Standard-EN),
  thermal expansion was the string '1e-05' (now the number 1e-05; the
  xlsx writer's numStr preserves small non-zero values instead of
  rounding them to 0), curve-member LCS was lowercase 'y/z by vector'
  (the spec enum is capital 'Y/Z by vector'), timber G was empty (now
  the EN 338 Gmean), and the Model/Project sheets lacked the example's
  Status/Owner/Revision/Created/Last update rows (now present, empty).
  No extra sheet rides in the file: an earlier build added an
  `A2S Notes` sheet (not a SAF sheet) listing counts, must-verify items
  and omissions — ProtaStructure's SAF reader reads every sheet in the
  workbook, and that sheet broke its import on 31 Dec 2026 ("Cannot find
  column 1", IndexOutOfRangeException: the sheet's first row had a single
  column, and its Must-verify / Not-in-this-file rows were built with a
  broken concat that nested arrays as cells). The notes now live only in
  the export result (`omitted`, `mustVerify`), shown on the Export page
  and in the report. Omitted and stated: RelConnectsStructuralMember
  (connectivity is by shared node names), loads, stairs, footings as members.
  The StructuralMaterial / StructuralCrossSection / StructuralPointSupport
  column headers, concrete E = 20 + 0.2·fcu GPa and Poisson 0.2 are
  must-verify (not verified against the saf.guide 2.1.0 text).
- xlsx (`js/xlsx.js`): the `.xlsx` is built BY HAND — a minimal stored-ZIP
  (method 0, no compression) with SHARED strings (xl/sharedStrings.xml,
  cells carry t="s"), CRC-32, deterministic (fixed DOS date). Decision
  (Phase G): hand-built, NOT SheetJS via CDN — the site is a static
  offline-first site, the files are small, and a CDN dependency would add
  a version/outage risk for a file the engineer trusts. Shared strings are
  REQUIRED, not a style choice: ProtaStructure's SAF reader only resolves
  shared strings — the inlineStr file imported blank there (31 Dec 2026,
  verified with the xlsxwriter test file). `buildWorkbook(sheets)` →
  Uint8Array; `parseWorkbook(bytes, inflate)` reads it back (stored +
  deflated, inline + shared strings) and is used by the test to assert the
  SAF round-trip. The reader is also used by the SAF importer.
- DXF Prota-friendly (`js/dxfexport.js`, `exportProtaDXF(...)` → string): Layer
  `AXES`: LINE gridlines through column centre-lines (labels A,B,C… /
  1,2,3…, never blank). Layer `COLUMNS`: each column as a CLOSED LWPOLYLINE
  rectangle on this ONE unique layer, with the intersection of 2 axes inside
  the column area (axes run through every column centre, so this holds by
  construction). Layer `BEAMS-REF` (Phase G): beam centrelines + a
  reference-only text label — beams are NOT DXF members for Prota import,
  and the layer says so. Per-floor export contains exactly that floor's
  columns (asserted in `test/verify-phase-g.mjs`).
- Structural drawing DXF (`exportDrawingDXF(...)`): walls + columns + beams +
  labels (column ids, sizes) + room names + stair treads with UP labels on a
  `STAIRS` layer, plus a `FOOTINGS` layer (Phase G: pad outlines + labels,
  ground floor) — for visual checking.
- Report (`js/report.js`, `buildReport(project, layouts, loads, design, {floorIndex})`):
  JSON report, `format: 'arch2struct-report/1'`, whole-project or one floor.
  Every number is a traced value (value + source + formula + clause + inputs);
  `walkTraced(report)` must return no violations (asserted in the test).
  Contents: verdict (pass/close/fail; close = worst beam/column ratio > 0.85),
  per-phase summaries, footing totals before/after the transfer proposal
  (from `design.transferProposal.totalsWithProposal`), the assumptions box,
  the must-verify list, unresolved items (19 transfer points with traced
  per-point loads built from the Phase A components — service = Gk + Qk,
  ultimate = 1.4·Gk + 1.6·Qk, reduced applies the Table 2 reduction to the
  reducible part only; unresolved rooms; the stair reconciliation note).
  Per-point loads are built from the Phase A components, never from the
  design point's plain numbers. Two Phase G fixes worth remembering:
  (1) the wind speed lives on `loads.settings.wind`, not `loads.wind`
  (which carries state/message only) — the assumption read "NOT ENTERED"
  for an entered wind speed until this was fixed; (2) the report's
  `members.slabs` must exclude undesigned rooms, or the per-floor slab
  count disagrees with the IFC/SAF exports (8 vs 7 on the first floor) —
  undesigned rooms are unresolved items, not slab members.
- The PDF is the browser's print-to-PDF: the report page
  (`#/app/project/:id/report`) has a print stylesheet (`@media print` in
  `js/views-app.js`: tabs/buttons/stepper hidden, cards unbroken) and the
  page says plainly "Save as PDF from your browser's print dialog". Never
  serve an HTML file with a .pdf name.
- Import (`js/modelimport.js`): `parseIFC(text, fileName)` (STEP parser:
  paren-depth + quote-aware entity walk, placement chain, rectangular
  profiles, storey assignment via RelContainedInSpatialStructure) and
  `parseSAF(bytes, inflate, fileName)` / `parseSAFAsync` (reads the .xlsx
  via `js/xlsx.js`). The placement chain is resolved in FULL — absolute
  point = PlacementRelTo point + RelativePlacement point (31 Dec 2026:
  the old code dropped PlacementRelTo, so it read storey-relative Z as
  absolute and let the writer's doubled Z pass the round-trip).
  Classification trusts the IFC TYPE first
  (IfcColumn/IfcBeam/IfcMember), falling back to the extrusion direction —
  a vertical truss web is a truss member, not a column. `modelChecks(model)`
  mirrors ProtaStructure's Building Model Check: duplicate-members,
  zero-length-members, duplicate-labels, unconnected-nodes,
  members-without-support, overlapping-members, columns-with-no-beam-or-slab,
  members-outside-storey-range, invalid-slab-polygons, small-slabs; axis-checks
  and overlapping-slabs are "not-checked" with the reason. `applyModelFix`
  offers Fix-it for duplicates, zero-length, duplicate labels and missing
  supports (re-run after every fix). `toProject(model, name)` synthesises
  its own project (project isolation — `importedLayouts` are used verbatim,
  never regenerated from walls). A file that is not IFC/SAF, or that fails
  to parse, is rejected with a plain error naming the problem. The native
  ProtaStructure project file (.pst) is proprietary and cannot be imported —
  only its IFC/SAF exports; the import page says so.
- Export granularity (standing rule): for multi-floor projects EVERY download
  offers BOTH whole-file and one-floor-on-its-own (IFC, DXF, SAF, reports
  PDF/JSON); naming `<project>-whole.ifc` / `<project>-ground-floor.ifc` etc.
  (floor names); single-floor projects show whole-project only. The export
  page lists for every file what it contains and what it does NOT contain.
- Every export is a real file download (Blob + anchor download attribute;
  `downloadBytes` for binary .xlsx). Export buttons show a loading state
  then a success toast with the file name.

## 3D frame view (js/frame3d.js)

Isometric SVG projection of the whole frame (all storeys stacked, slabs as
thin plates, columns/beams as 3D members). Stair flights rise between
floors from the stored stair geometry (`floor.stairs`, 3.0 m per floor):
each tread is a thin box, lower flight first, top step landing at the
next floor level. Drag to rotate (pointer events),
presets Isometric / Front / Side, zoom +/− with % readout and Reset. Same
colour code as the plans (navy continuing, blue new, grey dashed
discontinued ghost) with a visible legend + words. Column click → inspector
(id, floors, size, status). "Verify beam below" action for new columns
(confirms the supporting beam; updates status everywhere via the store).

## Editor (js/views-app.js + js/planview.js)

Plan canvas (SVG): wall lines, room labels, columns (squares, 44px hit
areas), beams (lines), grid toggle, zoom + pan + fit-to-width, column click
→ inspector (id, size, floors, status, delete). Drag a column (snaps to
nearest wall line/intersection; moving off a wall warns). Add column (click
"Add column" then click a wall intersection). Delete column (confirm dialog).
Room list with importance selector (High/Medium/Low) — changing it and
Regenerate re-runs the proposal. Tap a room on the plan to label it (see
Room labelling below) — the plan shows the label, and a "Rooms — N of M
labelled" button opens the room list. Regenerate: loading state, then updates
plan + summary + report + frame + export. NEVER invents a column: if the
governing span cannot be shortened, it warns plainly and adds nothing.
Storey tabs switch floors; continuity strip shows new/discontinued status
per floor. Summary: columns, beams, longest span, warnings count.

## Room labelling (js/labels.js — pure, zero dependencies)

A room label is the engineer's answer to "what is this room for?" — picked
by tapping the room, never guessed from size, shape, position or the DXF
(the owner's drawing carries no room-name labels: all 95 parsed texts are
UP, RAMP UP and grid bubbles — there is nothing to harvest). Unknown stays
'Unlabelled'. The labelling step sits after cleanup confirmation ("Go
ahead") and before Generate in New Project, and labels stay editable in
the editor by tapping a room on the plan. Labelling is optional — Generate
is never blocked by unlabelled rooms; they follow the floor's use.

UI (ui-redesign-spec §3.4 — canvas + sheet, never a page of lists): the
cleaned plan fills the card, each closed room tappable; unlabelled rooms
draw dashed with the word "Unlabelled", labelled rooms show their name.
Tapping a room opens a picker sheet (bottom sheet on the phone, centred
modal on desktop; fixed overlay, never pushes content) with the use list
(bedroom, living, kitchen, toilet, corridor, stairwell, store), a typed-name
field, the imposed load + aesthetic weight the use will set (read-only,
shown BEFORE saving, with its BS 6399-1 clause), and an explicit "Leave
unlabelled". A typed name that is itself a use word ("Kitchen") picks that
use as you type; any other typed name ("Mum's room") is only what the
drawings show. A "Rooms — N of M labelled" counter and a room-list modal
(tap a row to jump to that room's picker) are the way to find a room.
Rooms that don't close into panels can't be labelled yet — the UI says so
plainly ("this area has no closed room yet"); that is the panel-closure
item, not this one.

Storage: `project.roomLabels = { [floor]: { [room]: { type, custom, prev } } }`
— `custom` is '' for a standard label (the name IS the type); `prev` is
the room's drawing-derived type + name, saved on first write only, so
clearing a label restores what the drawing said. Labels live on the
project object, so persistence + per-project isolation come free from
store.js (never leak into another project or an example). Room indices
are stable for a project's life (buildRooms runs once at upload, largest
first). A changed drawing invalidates that floor's labels (new file,
layer change, DWG view/apply/change). Reuse floors copy floor 0's labels
(same plan, same rooms, same uses). `applyLabels(project)` re-applies
stored labels idempotently wherever a project is loaded for design.

Mapping (one table in js/labels.js — the single source of truth):

| Type | Weight | BS 6399-1 Table 1 use | Qk |
| --- | --- | --- | --- |
| Sitting Room, Dining | High (3) | dwelling (Cat A) | 1.5 kN/m² |
| Bedroom, Hall | Medium (2) | dwelling / dwelling-corridor (Cat A) | 1.5 |
| Kitchen, Toilet, Store | Low (1) | dwelling (Cat A) | 1.5 |
| Corridor | Low (1) | dwelling-corridor (Cat A) | 1.5 |
| Stairwell | Low (1) | stairUse: shared-stair (Cat C3) 3.0, else dwelling 1.5 | 3.0 / 1.5 |
| Unlabelled | Medium (2) | none — the floor use applies | — |

Rationale (fact-check record: `analysis-factcheck.md`): every room within
a self-contained dwelling is category A, 1.5 kN/m² — sitting, dining,
bedroom, kitchen, toilet and a store room inside the dwelling are all part
of the dwelling unit. A corridor/hall WITHIN a dwelling is the same
category A value; a SHARED corridor in a block of flats is C3, 3.0 — a
label never assumes shared (the picker says so; the Loads-page room-use
override is the correction path). A stairwell follows the project's
stair-use setting (shared-stair 3.0 for the flagship's shared stairs, else
dwelling 1.5 for a stair within one dwelling). No label maps to
'parking-G' or 'other': those have no verified default and must never be
guessed. Stairwell and Store are Low weight like Corridor — circulation
and small service rooms.

Precedence in `analysis.js useAt` (the single extension point): explicit
per-room use on the Loads page > a floor use with NO verified load
('other' / 'parking-G' — the load stays missing, a label never silently
supplies what the engineer marked undetermined) > the label > the floor
use. The Loads page shows a labelled room's derived use in the blank
option ("Label: Bedroom — … (1.5 kN/m²)") — change it there only to
override.

Placement: labelling moves NO column. Rule D2 proposes candidates on wall
lines only, so the engine's columns are identical labelled or not
(verified: flagship 22/26/26 + 27/32/32 unchanged with every room labelled
'Sitting Room', and the same on all six samples). The label's bite is on
the two paths where a column CAN land mid-room: a user-moved or user-added
column. `engine.midRoomViolation(col, rooms, prefs)` returns the High-weight
room a point sits strictly inside (a point ON a wall is 'boundary', never
a violation); the editor toasts it and `applyOverrides` records a
MID_ROOM_HIGH warning — warn, never block. The Loads fingerprint carries
the room types, so relabelling a room after confirming the loads marks
the confirmation stale.

Drawings: the plan view shows the room's name; the drawing DXF ROOMS layer
writes "name — Type" when they differ ("Mum's room — Bedroom"), the type
name for a standard label, 'Unlabelled' otherwise.

Tests: `test/verify-labelling.mjs` (128 checks) — type words, mapping,
set/clear/persistence, loads feed (Stairwell 3.0, Store 1.5, explicit-use
and 'other' precedence), placement feed (mid-room cases + flagship/sample
invariance), DXF feed, relabel re-runs design + stales the confirmation,
unlabelled stays unlabelled. Full suite re-run green with it.

## Store (js/store.js)

localStorage keys under `arch2struct.v1.*`: session, projects (user projects
+ built-in examples are read-only templates — opening one creates a user
copy), preferences (saved defaults). Functions: `getSession/setSession`,
`listProjects`, `getProject(id)`, `saveProject`, `deleteProject`,
`getPrefs/savePrefs`, `defaultPrefs()`. All reads tolerate corrupt JSON
(return defaults, never crash).

## Test harness (test/verify-figures.mjs)

Node-only. Imports engine + data (via a tiny ESM/CJS shim — keep engine and
data loadable in Node: use plain script files that also attach to `window`
in the browser, or UMD-style guards; simplest: write engine/data as
IIFE-attached globals AND `module.exports` when `typeof module !== "undefined"`).
For each sample project: run `generateLayout` per floor, print and assert
the target figures table above (columns per floor, beam spans per floor,
longest span). Exit non-zero on any mismatch. Run with `node
test/verify-figures.mjs`. The figures in the UI must always come from the
engine — the harness is the proof.

## Analysis phase (js/analysis.js + js/design.js)

Pure deterministic UMD modules (no DOM, no dates, no randomness), following
the same traced-value rule as the engine: every report figure is an
`AN.trace(...)` value (formula + substituted inputs + clause); the renderer
refuses bare numbers.

- **Phase A — Loads (`js/analysis.js`, `test/verify-analysis.mjs`, 169
  checks):** `computeLoads(project, layouts, settings, prefs)` — panels,
  beam rows, column rows, unresolved items, footing totals. Table 2
  reductions apply to categories A–D only (parking/storage/plant/roof
  imposed stay unreduced, carried as separate figures through the whole
  takedown). Route `#/app/project/:id/loads`. **Ground-bearing room
  areas (2026-12-31):** panels are beam-closed faces — except on the
  ground floor, where the slab bears on the ground, not on beams. A
  ground-floor room whose walls close but which has no beam on one or
  more sides is recorded as a ground-bearing panel built from the
  room's own wall face (`detectPanels` with `opts.groundBearing`,
  only when the slab is not opted into the frame), with wall-only
  edges and the room's own use; its load is computed, shown, and
  excluded from the frame. No geometry is invented and no beam is
  invented — a room that is not a closed wall loop (the open parking
  bay) gets no panel, and a suspended-floor room with no beam-closed
  panel stays unresolved. On the flagship this closes all 9
  ground-floor rooms (15 ground panels: 6 beam-closed + 9 room areas),
  resolves 416.16 kN of north-band wall load onto the ground slab
  (unresolved wall 732.87 → 316.71 kN), and leaves 2 unresolved rooms
  (the stairwell on each upper floor); the footing totals are
  unchanged (3,592.881 kN service).
- **Phase B — Beams + Columns (`js/design.js`, `test/verify-design.mjs`,
  170 checks; `test/verify-design-ui.cjs`, 94 checks):**
  `computeDesign(loads, layouts, project, designInput)` — beam lines by
  Table 3.5 coefficients or substitute frame, column moments from the
  substitute frame (the UNBALANCED moment, distributed by stiffness —
  never the beam support moment), transfer beams, Fix-it proposals.
  Routes `#/app/project/:id/beams` and `#/app/project/:id/columns`
  (`designRoute` in `js/views-app.js`, shared renderer; member cards with
  drawn SVG cross-sections, per-check pass/fail with words + ratio,
  traced steps, Fix-it buttons and per-member edit forms; every change
  records the engineer's name and re-runs the design from fresh loads).
  **Idempotency rule:** `resolveTransferLoads` mutates the loads object's
  column rows, so every design run — UI re-renders included — starts from
  a fresh `computeLoads` result; the Loads page takedown is never fed a
  mutated object.
- **Phase C — Slabs (`js/design.js`, `test/verify-slabs.mjs`, 121
  checks):** `designSlabPanel(panel, ctx, override)` — two-way panels by
  Tables 3.13/3.14 (Table 3.14 default: a panel cast monolithically into
  concrete beams is restrained; 3.13 only by engineer override), one-way
  panels as 1 m strips by Table 3.12, shear by Table 3.15, torsion steel
  per cl. 3.5.3.6. `computeDesign` adds `slabs[]` member records,
  `unresolvedSlabs`, `droppedBeamOverrides`, per-floor slabs/slabsPass
  and `summary.worstSlabs`. Slab overrides are keyed `floorIndex:panelId`
  (`overrides.slabs`), same as beams and columns. Route
  `#/app/project/:id/slabs` (`slabRoute` in `js/views-app.js`; plan SVG
  with torsion corner patches, two 1 m strip-section SVGs with bars,
  per-check pass/fail with words + ratio, traced steps, Fix-it and
  per-panel edit forms). The Slabs page opens on the first floor with
  suspended slabs to design (the ground floor of a flagship-type project
  has only ground-bearing panels). **Thickness rule:** one thickness per
  project (loads setting, default 150 mm); the thicken-25 Fix-it returns
  a `loadsChange`, the UI writes it to the loads settings and re-runs
  the loads — the loads confirmation goes stale by fingerprint (the
  fingerprint covers `slabThicknessMm`).
- **Phase D — Pad footings (`js/design.js`, `test/verify-footings.mjs`,
  190 checks; `test/verify-design-ui.cjs`, 94 checks):**
  `designFooting(input, ctx, override)` — square pads first (trial
  size from service load / bearing, 1.1× allowance, rounded up to the
  next 50 mm), rectangular where moments demand it; trial depth from
  450 mm in 50 mm steps; checks: bearing (service, real pad weight
  iterated), bending at the column face both ways (ultimate, K/z/As,
  min steel, real bars with the two-thirds band cl. 3.11.3.2),
  punching at 1.5d then 0.75d steps (cl. 3.7.7, links Eq 29a/29b with
  0.87·fyv), column-face shear min(0.8·√fcu, 5) (cl. 3.7.7.2), line
  shear at 1.0d (cl. 3.11.3.3/3.11.3.4), eccentricity p = N/A·(1 ±
  6e/B), e < B/6 (moments from the Phase B ground-column design,
  matched by position). `designFootings` runs every ground column and
  the overlap check (pads overlapping or within 100 mm flagged —
  combined footing is Phase H, warn only); `designTransferColumns`
  builds the proposal (a new 225 × 225 ground column + pad under each
  unresolved transfer point, decisions recorded with the engineer's
  name in `project.analysis.transferProposal.decisions`, nothing
  applied silently). `computeDesign` adds `footings` (blocked flag,
  counts, overlap pairs, worst, pad self-weight totals) and
  `transferProposal` (points, accepted/rejected/pending counts, added
  loads, totals with the proposal). The bearing pressure is a REQUIRED
  engineer input in the design settings (`bearingPressure: null`
  blocks the design; `bearingSource: 'assumed'` is flagged ASSUMED) —
  no soil value is ever invented or defaulted. Footing overrides are
  keyed by ground column id (`overrides.footings`), proposed-column
  footings by the new column id (`NCn`). Route
  `#/app/project/:id/footings` (`footingRoute` in `js/views-app.js`;
  bearing settings card, plan + section SVGs with bars and the
  two-thirds band, proposal section with a ground-floor plan marking
  all new columns and per-point accept/reject, before/after footing
  totals, per-check pass/fail with words + ratio, traced steps, Fix-it
  and per-footing edit forms). The Loads page shows the proposal card
  (counts, remaining service, before/after totals); the Beams/Columns
  summary shows the Footings and proposal lines. Flagship at the
  150 kN/m² test bearing pressure: 22/22 footings pass, 0 overlaps;
  accepting all 19 proposal points moves the footing service total
  3,592.881 → 8,473.379 kN. (An earlier draft quoted 3,586.911 →
  8,461.439 kN — pre-Phase-F-slope-fix figures; the live engine
  computes 4,880.498 kN of transfer load.) Hand-calc check: Mosley/Bungey Example
  3.15 reproduced independently in `test/verify-footings.mjs`.
- **Known limitations (Phase C, 31 Dec 2026):** the beam-override floor
  leak (bare beam-id keys changed the beam on every floor) is FIXED —
  overrides are keyed `floorIndex:beamId`, a stored bare key is dropped
  on load and named in the result (`droppedBeamOverrides`) and on the
  Beams page, and the B17 probe case proves it
  (`test/verify-design.mjs`). The Frame view does not draw transfer
  beams (they live in the design result, not the layout). Two transfer
  points on the same column pair are not yet merged into one combined
  beam. The `method` step trace renders an odd `method = 0` input —
  cosmetic. All three remaining items are stated in the UI where they
  bite and recorded here, not silently fixed.
- **Verification:** `node test/verify-design.mjs` (9 hand calculations:
  singly/doubly reinforced sections, shear, deflection, two- and
  three-span substitute frames, Table 3.5 coefficients, short and slender
  columns, Fix-it re-run, synthetic passing transfer beam) plus the
  flagship and six samples with per-floor pass/fail counts, and
  `node test/verify-slabs.mjs` (the published Panel 3 worked example
  reproduced exactly, flagship + six samples, Fix-it thicken re-runs the
  loads, the 225 mm picker regression). Run every suite before pushing:
  verify-figures, verify-cleanup, verify-storeys, verify-flagship,
  verify-frame, verify-analysis, verify-design, verify-slabs,
  verify-design-ui, dwg-smoke, plus
  `~/workspace/arch2struct/a2s-integration-test.cjs`.

- **Phase E — Stairs (`js/design.js`, `test/verify-stairs.mjs`, 280 checks):**
  `designStairFlight` / `designStairs` — every flight as a simply supported
  one-way slab strip to BS 8110 §3.10 (effective span = run + landings +
  support/2; waist trial span/20; loads per m² of horizontal area; M = wl²/8,
  V = wl/2; flexure, shear Table 3.8, deflection Tables 3.9/3.10, distribution
  steel Table 3.25). The storey height is a REQUIRED engineer input (no
  invented default) — enter it once on the Loads page (Materials &
  preferences); the Stairs page pre-fills from it, and the stair design
  is blocked until a height is entered anywhere. Loads and columns use
  the same height, falling back to the 3.0 m default when blank.
  Flagship at the 3000 mm test height: 0/6 pass (geometry
  fails; structure passes at a 300 mm waist). Must-verify: the ×1.15
  span/depth enhancement (not applied) and the transverse landing (not
  designed). Route `#/app/project/:id/stairs`.
- **Phase F — Roof (`js/design.js`, `test/verify-roof.mjs`, 321 checks):**
  timber truss (BS 5268-2, stated as WITHDRAWN — Nigerian practice still uses
  it) or concrete-slab option. Fink truss by the method of joints, grade
  stresses × K-factors; pitch and wind speed are engineer test inputs
  (22.5° / 33 m/s flagship, 30° / 33 m/s samples). Flagship: 48 trusses at
  602 mm, 13/13 members pass, worst AP1 0.989. Must-verify: BS 5268-2
  withdrawn status, truss joints fabricator-designed, Le = 0.85L, top-chord
  full-UDL bending, chord restraint 400 mm, tie wind upward, K14 width,
  K7 h>300 branch. Route `#/app/project/:id/roof`.
- **Phase G — Reports + Exports (`js/report.js`, `js/saf.js`, `js/xlsx.js`,
  `js/modelimport.js`, `js/ifc.js` + `js/dxfexport.js` extensions,
  `test/verify-phase-g.mjs`):** the last analysis phase. The stepper
  was complete at Phase G (Loads → Beams → Columns → Slabs → Footings
  → Stairs → Roof → Report); Phase H2 added a Detailing step after
  Roof, before Report. Routes `#/app/project/:id/report` (full report + JSON downloads,
  print-to-PDF) and `#/app/import` (IFC/SAF import with model checks and
  Fix-it); the export page (`#/app/project/:id/export`) offers whole-file
  and one-floor-on-its-own for every format. See the Exports section above
  for the per-format coverage and the decisions (hand-built xlsx, print
  stylesheet instead of a PDF engine, type-first IFC classification).
  Verification: flagship IFC round-trip (74/91/14/22/6/624), flagship SAF
  round-trip, per-floor containment on flagship + one sample, report JSON
  fully traced, sample Prota-style IFC with a duplicate column + a
  zero-length beam (checks fire, Fix-it re-runs pass), six samples.
  Run every suite before pushing: verify-figures, verify-cleanup,
  verify-storeys, verify-flagship, verify-frame, verify-analysis,
  verify-design, verify-slabs, verify-footings, verify-stairs, verify-roof,
  verify-phase-g, verify-design-ui, dwg-smoke, plus
  `~/workspace/arch2struct/a2s-integration-test.cjs`.
- **Phase H1 — Frame solver (`js/solver.js`, `test/verify-solver.mjs`,
  100 checks):** matrix-stiffness 2D plane-frame solver, a method
  toggle inside Beams/Columns; 'coefficients' stays the default.
  The solver's governing moments feed the same design checks
  (designBeamLine/designColumn). A live ProtaStructure cross-check is
  still owed (must-verify frameSolverProta).
- **Phase H2 — Detailing + BBS (`js/bbs.js`, `js/detailing.js`,
  `test/verify-bbs.mjs`, 197 checks, `test/verify-detailing.mjs`,
  63 checks):** BBS collation from the design output (bar mark, BS 8666
  shape, size, length, count, weight; project totals by bar size;
  marks F<floor>-<member>-<role><n>, unique, stable, the same on the
  detail sheets, the report and the CSV exports) and SVG detail sheets
  (beam elevations, column section + elevation, slab plans drawn from
  the panel's real corner coordinates). Route
  `#/app/project/:id/detailing` (BBS table + sheets, per member type,
  expandable per member, whole + per-floor); the Report page gains a
  BBS summary (`bbsSummary`, plain numbers, walkTraced stays clean);
  the Export page gains a BBS CSV card (whole + per-floor, real .csv)
  and a detail-sheets print card. Bar weights verified against BS 4449
  tables; laps per BS 8110 Table 3.27; curtailment per cl. 3.12.9 /
  3.12.10.3; shapes per BS 8666:2020. Lengths that cannot be derived
  are "length to confirm", never invented; FAILED members are flagged
  FAILED, never drawn as passing. The BBS is computed live from the
  design on every render/export (whole + per-floor from the same
  buildBBS call), so it cannot go stale. Flagship: 581 lines,
  10,659.51 kg, 6,278 bars; 179 detail sheets. See
  `../analysis-factcheck.md`, Phase H2. The BBS tension is resolved
  here: §10 listed BBS collation under Phase G and §6.2 deferred it —
  BBS belongs in Phase H, and it is built here, not in Phase G.
- **Not built (Phase H3, LATER):** shear walls/cores, piles/raft,
  transfer/deep beams, lateral, seismic note. Also still owed: the
  ProtaStructure cross-check of the solver (frameSolverProta).
