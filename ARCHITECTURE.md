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
Internal (sidebar + top bar + mobile bottom bar): `#/app` Dashboard / My
projects, `#/app/new` New project, `#/app/project/:id/editor` Editor,
`#/app/project/:id/frame` Frame view (3D), `#/app/project/:id/report` Review &
report, `#/app/project/:id/export` Export, `#/app/settings` Settings.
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
  storeys: [ Floor, ... ],          // index 0 = Ground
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
      splits a named over-max gap (e.g. "splits 6.65 m gap on h:11.75
      0.4-28.65 (28.25m) into 2.85 m + 3.8 m"). If no candidate exists
      on a run, the over-max span stays and is WARNED — the engine
      never invents a column to fix it.
   Rejected candidates carry a reason: secondary-move, interior-free-
   end, partition-corner, partition-junction, not-needed. Kept columns
   carry reason + reasonText, and the layout returns a `rejected` array
   so the report can say, per floor, why each kept column is needed
   and which removed columns were redundant and why.
   ALTERNATIVES CONSIDERED (measured on the real drawing, upper floors
   — columns / beams / longest / over-max / under-min):
   - A column-at-every-junction (old rule): 62/77/6.65/2/34 — over
     target, columns on partition stubs and door lines.
   - B tutor's redistribution: same columns as the necessity rule on
     this drawing; differs in process (each move recorded
     discontinued→new, engineer decides where no receiver exists).
   - C minimum-spacing merge ≤ 0.60 m: 44/53/5.25/0/20 — in range but
     a count cut: merging the jog pairs deletes the north-middle beams
     (the span is "fixed" by deleting beams), keeps purposeless
     partition-stub junctions, drops/keeps by distance lottery.
   - D1 necessity strict (no jog corners): 24/28/6.65/2/0 — leaves the
     outer wall segments beam-less (only one column each).
   - D2 necessity + jog corners (THIS RULE): 26/32/6.65/2/2 — complete
     frame, every outer wall segment has an edge beam; the two
     under-min warnings are the 0.6 m spine segments across the side-
     wall jogs (continuous-beam artifacts, explained in the warning).
   - F D2 + 0.50 m jog-bridge: 28/34/5.85/0/2 — bridges the 0.45 m
     gap to the north-middle wall, clearing the over-max spans, but
     adds columns at positions the cleaned plan does not contain.
     Strongest alternative; a judgement call for the owner.
   The tutor's pattern is honoured, not deleted: a new column upstairs
   is valid where a beam below is designed to receive it. On the
   owner's drawing the first floor has 6 such justified beam-supported
   new columns (all on the ground spine beams); the other 19 new
   columns have no beam below and are WARNED, never deleted — the
   ground floor is parking with a different grid, so those walls need
   transfer/cantilever beams (analysis Phase B). No true cantilever
   case exists on this drawing; the closest is (28.05, 11.75), 0.15 m
   past the last ground beam end (tolerance boundary), warned NO-BEAM.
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

Six examples, each openable as a full project (editor, 3D frame, report,
export). Store only wall segments + room polygons + labels; the engine
computes columns/beams. Target figures the engine MUST reproduce (asserted
by `test/verify-figures.mjs` — if a layout does not reproduce them, change
the WALLS, never the figures):

| Project | Floors | Target figures (computed by engine) |
|---|---|---|
| 3-bedroom bungalow | 1 | 15 columns, 21 beam spans, longest span 5.6 m |
| 3-storey block — Alagbaka | 3 | 15/15/15 columns = 45 total, 21 spans/floor, longest 5.6 m |
| 2-storey duplex, open-plan ground floor | 2 | 12/12 columns, sitting/dining column-free |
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

A .dwg uploads per storey alongside .dxf (25 MB limit on both). The file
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

After conversion the user picks, per storey: (1) the wall layers, with
LINE/LWPOLYLINE counts per layer (junk layers — G-IMPT, dimension, DIM,
Grids, level markers — unticked by default); (2) ONE view — a real DWG
stacks several drawings in one model space (plans, elevations, sections),
so `detectViews()` finds them by coordinate gaps (Y-bands, then X-clusters)
and the user picks which is this storey; the rest is never fed to the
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
drawing gives 22/26/26 columns (74 total, 90 beam spans) under the
necessity rule in js/engine.js. Test: `node test/dwg-smoke.mjs`.

## Exports (the ProtaStructure contract — from the research report)

- IFC (`js/ifc.js`, `exportIFC(project, layout, prefs)` → string):
  IFC2x3 STEP. IfcProject → IfcSite → IfcBuilding → IfcBuildingStorey per
  floor (elevation = level × storey height). IfcColumn per column (rectangular
  profile = chosen column size, concrete material), IfcBeam per beam
  (rectangular profile = chosen beam size). Correct storey assignment, metre
  units, GlobalIds unique (deterministic from project id + member id — no
  randomness). Discontinued ghosts are NEVER IfcColumn entities.
  Include a header comment stating the file is a proposal, not a design.
- DXF Prota-friendly (`js/dxfexport.js`, `exportProtaDXF(...)` → string):
  Layer `AXES`: LINE gridlines through column centre-lines (labels A,B,C… /
  1,2,3…, never blank). Layer `COLUMNS`: each column as a CLOSED LWPOLYLINE
  rectangle on this ONE unique layer, with the intersection of 2 axes inside
  the column area (axes run through every column centre, so this holds by
  construction). Do NOT export beams as DXF members for Prota import.
- Structural drawing DXF (`exportDrawingDXF(...)`): walls + columns + beams +
  labels (column ids, sizes) + room names + stair treads with UP labels on a
  `STAIRS` layer, for visual checking. (IFC export is columns/beams only —
  no stair entities yet.)
- Every export is a real file download (Blob + anchor download attribute).
  Export buttons show a loading state then a success toast with the file name.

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
Regenerate re-runs the proposal. Regenerate: loading state, then updates
plan + summary + report + frame + export. NEVER invents a column: if the
governing span cannot be shortened, it warns plainly and adds nothing.
Storey tabs switch floors; continuity strip shows new/discontinued status
per floor. Summary: columns, beams, longest span, warnings count.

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
