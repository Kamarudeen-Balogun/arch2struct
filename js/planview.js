/* Arch2Struct MVP — 2D plan renderer (SVG).
 *
 * PLAN ORIENTATION (1 Jan 2027, plan-drawing fix): the model is
 * CAD y-up (model +y runs UP the architectural drawing) and the
 * render flips y at the entry (flipFloor / flipLayout), so model
 * +y renders UP-screen — the drawing's high-y rooms (helpers,
 * kitchen band) sit ABOVE the low-y rooms (parking, sitting
 * rooms), grid numbers increase upward, and the origin is the
 * A/1 corner at the BOTTOM-LEFT. All internal geometry runs in
 * the flipped render coordinates; every value that leaves the
 * renderer (onOrigin, getOrigin, onCursorMove, onColumnDragEnd,
 * onDrawColumn, onDrawWall, onAddClick, onViewChange /
 * initialView) is converted back to MODEL coordinates, and the
 * caller's floor/layout are never mutated. getView() is the one
 * exception: it returns the live viewport transform (k, tx, ty)
 * in render coordinates, for the caller's zoom maths.
 *
 * renderPlan(svgEl, floor, layout, opts)
 *   floor  : { walls: [{x1,y1,x2,y2}], rooms: [{name, type, polygon, labelAt}] } (metres)
 *   layout : { columns: [Col], beams: [Beam], warnings: [] } (engine output)
 *   opts   : {
 *     interactive   (default true)  — clicks, drag, pan, zoom
 *     controls      (default true)  — toolbar + legend; false for thumbnails
 *     controlsEl    — element to host the toolbar + legend (else inserted before svg)
 *     height        (default 520)   — svg height in px
 *     showGrid      (default true)
 *     selectedId    — id of the column to highlight
 *     addMode       (default false) — background click adds a column
 *     onColumnClick(col, point)
 *     onColumnDragEnd(col, x, y, offWall)   — x,y snapped metres; offWall bool
 *     onAddClick(x, y)                       — snapped metres
 *     onBackgroundClick()
 *     onRoomClick(roomIndex, point)          — tap on a room polygon
 *       (only when set; a tap in addMode still adds a column, and a
 *       column tap still selects the column — rooms never steal those)
 *     onWallClick(wallIndex, point)          — (Stage 3 Item 2) tap
 *       on a wall's hit stroke; wallIndex is the wall's index in
 *       floor.walls. Priority: column > beam > wall > stair > room.
 *     onStairClick(flightIndex, point)       — (Stage 3 Item 2) tap
 *       on a stair flight / landing; flightIndex is the flight's
 *       index in floor.stairs (stored order, the same index the
 *       design run uses for the stair id). A tap on a landing
 *       selects the stair's first flight.
 *     (Stage 3 Item 2) every tap callback takes the click point
 *       {x, y} (client pixels) as its last argument, so the caller
 *       can anchor the member pop-up beside the member clicked.
 *     labelMode (default false) — room labelling: unlabelled rooms
 *       draw with a dashed outline so they read as "not labelled yet";
 *       labelled rooms show their name, as always.
 *     hideUnlabelledNames (default false) — the landing flagship
 *       preview only: rooms with no name draw no label text at all
 *       (never the word "Unlabelled"); the editor does not pass it.
 *     layers — { walls, columns, beams, rooms, stairs, ghosts,
 *       dimensions, gridlabels, roomloads, momentcurves } booleans
 *       (defaults: all true except momentcurves, which is false).
 *       The toolbar carries one toggle per layer
 *       (ui-redesign-spec §3.5); a layer off hides that element class.
 *     onLayerChange(layers) — called when a toolbar toggle flips.
 *     dimensions — overall width/depth dimension lines, read from
 *       the floor extents (never hardcoded). gridlabels — gridlines
 *       through this floor's column centres (the same convention as
 *       the Prota DXF AXES layer: x-lines lettered A, B, C…,
 *       y-lines numbered 1, 2, 3…); with no columns there is no
 *       grid to label, so nothing is drawn — never an invented grid.
 *     roomLoads — [{x, y, text}] imposed-load labels per room,
 *       supplied by the caller from the real room uses (never
 *       computed here — the plan never invents a load).
 *     momentCurve — {x1,y1,x2,y2,left,mid,right} (kNm) for the
 *       selected beam: support + midspan moments from the real
 *       design run. The curve between the three real anchor values
 *       is the parabolic shape for a uniformly loaded span (stated
 *       in the legend); with no curve supplied nothing is drawn.
 *     rulers (default true with controls) — horizontal + vertical
 *       metre rulers that track the current pan/zoom (they are
 *       redrawn on every pan and zoom, never a fixed scale).
 *     (Stage 1: the canvas is always light drafting paper —
 *       white background, dashed #E4BEB9 grid; the old
 *       lightPaper option / setLightPaper handle are gone.)
 *     drawTool — 'select' | 'pan' | 'wall' | 'column' (default
 *       'select'; addMode:true is the old spelling of 'column').
 *       Wall: tap the first end, tap (or drag to) the second end —
 *       ghost line preview while aiming; the ends snap with
 *       snapDrawPoint and the wall is axis-aligned, at least 0.5 m
 *       long. Column: tap to place, ghost column preview while
 *       aiming. Placement calls onDrawColumn(x, y) /
 *       onDrawWall(x1, y1, x2, y2) with snapped metres — the caller
 *       owns the model (the plan never writes the model itself).
 *       onDrawStart(kind) fires when a wall's first end is set, so
 *       the caller can say "tap the second end". Pan: drag always
 *       pans, never drags a column.
 *     initialView — { ratio, cx, cy } (Stage H): a view saved
 *       through onViewChange, restored on first paint so a tab
 *       switch never resets the pan/zoom. The ratio is k/fitK and
 *       (cx, cy) is the model point at the viewport centre, so the
 *       restore survives a container-width change.
 *     onViewChange(view) — (Stage H) called whenever the pan/zoom
 *       changes, with the same { ratio, cx, cy } shape.
 *     onOrigin(origin) — (Stage 3 Item 1) called on every render
 *       with the plan origin { x, y } in model metres: the A/1 grid
 *       corner (first x- and y-column centrelines), or the floor
 *       bounds corner when there are no columns. The status bar
 *       measures its X/Y from this point, not from the model's
 *       (0,0) — the flagship's A/1 sits at (5.55, 4.95) m.
 *   }
 * Returns a handle: { setLayout, setSelected, setSelectedBeam,
 *   setLayers, setHighlightNew, setAddMode, setDrawTool,
 *   getDrawTool, setGrid, getView, getOrigin, zoomIn, zoomOut,
 *   zoomAt, zoomPct, reset, fit, setHeight, destroy }.
 *     getOrigin() — the plan origin { x, y } (model metres).
 *     snapPoint / snapDrawPoint — pure functions of the floor
 *       and point passed in, coordinate-system-agnostic: a model
 *       floor in gives model coordinates out; the renderer passes
 *       its flipped floor internally and gets flipped coordinates
 *       back. They never flip anything themselves.
 *     fit() — the user's Fit: a fresh fit that clears any saved
 *       view first, so Fit always re-centres. (The internal fit
 *       used by first paint and setHeight keeps the saved view.)
 *     setHeight(h) — size the svg to the real worksheet height
 *       (the host measures the worksheet body) and re-fit,
 *       keeping the user's view across the resize. Ignores a
 *       non-finite height or one under 120 px.
 *     Pan clamping — a drag / pinch / zoom can move the plan but
 *       never off the canvas: at least 120 px of the plan stays
 *       visible on every side. The clamp never fights Fit (a
 *       fitted view is already centred).
 *     Finite guards — a member with a non-finite coordinate
 *       (string, NaN, Infinity, missing) is skipped from the fit,
 *       the origin and the drawing, never repositioned: one bad
 *       coordinate cannot poison the fit or the origin.
 *     zoomAt(cx, cy, factor) — (Stage 3 Item 1) zoom centred on the
 *       screen point (cx, cy) in svg pixels: the model point under
 *       the cursor stays put. The wheel handler uses it; the +/−
 *       keys and buttons use zoomIn/zoomOut (viewport centre).
 *     selectedBeamId — id of the beam to highlight (like selectedId
 *       for columns).
 *     onBeamClick(beam, point) — tap on a beam's hit stroke. Beams are
 *       tappable like columns (invisible wide transparent hit stroke,
 *       data-beam-id + data-floor); a beam tap never steals a column
 *     onCursorMove({x, y}) — pointer position in model metres, on
 *       every pointermove (workbench status-bar cursor X/Y; read-only).
 *     Handle also carries zoomPct() — the zoom as a percentage of
 *       the fitted view (100% = fit), for the status bar.
 *       tap or drag, and never steals a room tap (beam wins over the
 *       room underneath it, column wins over the beam).
 *     highlightNew (default false) — outline every new column, so the
 *       continuity chip can point at them on the plan.
 *     failBeamIds — beam ids that FAIL the design: drawn
 *       vermilion (#93000B), so a filtered/failed beam stands out
 *       from the normal cobalt beam colour — never colour alone,
 *       the member list still names the failure in words.
 *     highlightBeamIds — beam ids in the current filter/selection
 *       set: drawn amber (#D97706), distinct from both normal grey
 *       and failing red. A selected beam stays blue (#2563EB).
 *     highlightColIds — column ids in the same set: an amber ring.
 *     highlightWalls / highlightStairs — the whole walls / stairs
 *       sets draw amber. highlightRoomIdxs — room indexes (slabs)
 *       draw amber. All four are the structure tree's doing: the
 *       legend names the highlight in words, never colour alone.
 *     failColumnIds — column ids that FAIL the design: drawn red.
 *     overlay — the storey overlay (J1, 1 Jan 2027): { currentFloor,
 *       storeys: [{ floorIndex, name, floor, layout }] } where floor /
 *       layout are the OTHER storeys' real model data (effective floor
 *       + layout incl. overrides, exactly what the plan shows for
 *       those floors). The other storeys draw ghosted — thin lines,
 *       low opacity, each storey in its own fixed colour (Ground
 *       teal, First violet, Second pink; the colour always means the
 *       same storey) — UNDER the current storey, which stays full
 *       opacity on top. No overlay opt (or an empty storeys list)
 *       means the plain single-storey plan. The overlay is a view,
 *       never an edit: it never changes the model, and the ghosted
 *       members are never pickable (pointer-events none, and
 *       pickMemberAt only ever reads the current floor).
 *     overlayMisaligned(currentCols, belowCols, belowBeams) —
 *       the columns on the current floor with no column directly
 *       below them (the storey below's columns, within
 *       OVERLAY_ALIGN_TOL). They draw with a dashed red ring + a
 *       "!" badge and the legend names them in words with the
 *       count — never colour alone. A column with no column below
 *       is NOT automatically a problem: the legend also says how
 *       many sit over a beam below (the beam carries them) and how
 *       many have no beam below (they need a transfer beam or a
 *       column below). The alignment tolerance is OVERLAY_ALIGN_TOL
 *       (0.15 m) — the engine's own column-continuity tolerance
 *       (CONTINUITY_TOL, engine.js), so the highlight agrees
 *       exactly with the plan's "New column — starts here" status
 *       instead of inventing a second definition of aligned. The
 *       0.06 m in rebuildBeams is column-to-WALL matching (is the
 *       column on a wall line), a different check. The beam-below
 *       check uses OVERLAY_BEAM_TOL (0.15 m) — the engine's
 *       BEAM_SUPPORT_TOL. On the flagship the counts are the same
 *       at 0.06 / 0.10 / 0.15 m (the offsets are metres, not
 *       centimetres), so the tolerance does not move the result
 *       there.
 *       Worker 9 follow-up, 1 Jan 2027 (J1): the "!" badge is
 *       sized in SCREEN px (16 px across, 12 px "!"), the overlay
 *       count is the FIRST full-width line of the legend (it was
 *       last and wrapped out of sight live), and the discontinued
 *       "stops below" ghosts draw ONLY while the overlay is on —
 *       they are cross-storey marks, so the plain single-storey
 *       plan shows only its own members and OFF returns exactly
 *       to it (zero ghost labels).
 *   }
 * Returns a handle: { setLayout, setSelected, setSelectedBeam,
 *   setLayers, setHighlightNew, setAddMode, zoomIn, zoomOut,
 *   zoomPct, reset, fit, destroy }.
 *
 * Colour code (never colour alone — legend carries words):
 *   continuing  navy #0F172A   | new  blue #2563EB
 *   discontinued grey dashed ghost, labelled "stops below"
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  var NAVY = '#0F172A';
  var BLUE = '#2563EB';
  var GREY = '#9CA3AF';
  var BEAM = '#00497F';
  var GRID = '#E4BEB9';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmt(n, d) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    return String(Math.round(v * Math.pow(10, d == null ? 2 : d)) / Math.pow(10, d == null ? 2 : d));
  }

  // Fix round (defects 2/10, 1 Jan) — the finite-number guard,
  // Worker 1's frame pattern (num3/faceFinite) applied to the plan
  // fit path: a coordinate is only a coordinate when it is a real
  // finite NUMBER. A string, NaN, Infinity, null or a missing key
  // is not a position — the member is skipped, never repositioned
  // or invented, and it can never poison the fit, the origin or
  // the drawing. (The frame's num3 is the 3D twin of this.)
  function num2(v) { return typeof v === 'number' && isFinite(v); }

  function colBox(col) {
    var size = (col && col.size) || [225, 225];
    return { w: size[0] / 1000, h: size[1] / 1000 };
  }

  /* ---------- geometry helpers (metres, axis-aligned walls) ---------- */

  function floorBounds(floor) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function pt(x, y) {
      if (!num2(x) || !num2(y)) return;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    (floor.walls || []).forEach(function (w) { pt(w.x1, w.y1); pt(w.x2, w.y2); });
    (floor.rooms || []).forEach(function (r) {
      (r.polygon || []).forEach(function (p) { pt(p[0], p[1]); });
      if (r.labelAt) pt(r.labelAt[0], r.labelAt[1]);
    });
    if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 10; maxY = 8; }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  // Fix round 3 Worker 1 (A2, 2 Jan 2027) — the pruned structural
  // column set, shared by the fit AND the drawing. The fit
  // (fitBounds) has pruned far columns since Fix 1/2, but the
  // drawing still used every column — so a stray column 20 m out
  // moved the A/1 origin, added a gridline + bubble at its
  // position, and drew itself off-canvas while the fit framed the
  // building: the plan loaded with its furniture cut off at the
  // canvas bottom and Fit changed nothing, because the fit was
  // already correct for the building. The drawing now frames the
  // same columns the fit frames. A column more than max(20 m, 3x
  // the median distance from the median column position) away is
  // not part of the building for framing or drawing purposes; it
  // stays in the data, the tree and the checks — only the plan
  // drawing skips it. With fewer than 3 columns, or when the
  // prune would keep nothing, every finite column counts.
  function prunedCols(layout) {
    var cols = ((layout && layout.columns) || []).filter(function (c) { return num2(c.x) && num2(c.y); });
    if (cols.length < 3) return cols;
    var cxs = cols.map(function (c) { return c.x; }).sort(function (a, b) { return a - b; });
    var cys = cols.map(function (c) { return c.y; }).sort(function (a, b) { return a - b; });
    var medX = cxs[Math.floor(cxs.length / 2)], medY = cys[Math.floor(cys.length / 2)];
    var ds = cols.map(function (c) { return Math.hypot(c.x - medX, c.y - medY); }).sort(function (a, b) { return a - b; });
    var medD = ds[Math.floor(ds.length / 2)] || 0;
    var thresh = Math.max(20, 3 * medD);
    var kept = cols.filter(function (c) { return Math.hypot(c.x - medX, c.y - medY) <= thresh; });
    return kept.length ? kept : cols;
  }

  // Fix round 3 Worker 1 (A2, 2 Jan 2027) — clip a model segment
  // to the framed rect (the padded fit bounds, Liang–Barsky). A
  // wall or beam that runs from the building to a far point draws
  // only its in-frame part, a stub at the frame edge; a segment
  // wholly outside the frame draws nothing. Returns
  // [x1, y1, x2, y2] or null. A null rect means "no frame known":
  // the segment draws whole.
  function clipSegToRect(x1, y1, x2, y2, r) {
    if (!r) return [x1, y1, x2, y2];
    var dx = x2 - x1, dy = y2 - y1;
    var t0 = 0, t1 = 1;
    var p = [-dx, dx, -dy, dy];
    var q = [x1 - r.minX, r.maxX - x1, y1 - r.minY, r.maxY - y1];
    for (var i = 0; i < 4; i++) {
      if (p[i] === 0) { if (q[i] < 0) return null; }
      else {
        var t = q[i] / p[i];
        if (p[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
        else { if (t < t0) return null; if (t < t1) t1 = t; }
      }
    }
    return [x1 + dx * t0, y1 + dy * t0, x1 + dx * t1, y1 + dy * t1];
  }

  // Fix 1/2 (1 Jan, live browser) — the bounds the FIT uses, not
  // the bounds the drawing uses. The fit frames the STRUCTURAL
  // members: columns + beams define the extent, and wall / room /
  // label points count only when they lie within 3 m of it, so
  // veranda walls at the building edge still count and a stray
  // hand-drawn wall 20 m away does not. The old fit used
  // floorBounds directly, so one stored wall above the building
  // dragged the whole plan to the bottom of a tall sheet (the live
  // editor showed -20 m on the ruler and the plan sitting low).
  // Fix round 3 Worker 1 (A2, 2 Jan 2027) — the drawing now uses
  // these same bounds (see render()): the grid, the dimensions
  // and the walls are framed by the fit bounds, so a stray wall
  // can no longer stretch the furniture off the canvas while the
  // fit frames the building. With no columns/beams the floor
  // bounds stand, so a wall-only floor still fits.
  function fitBounds(floor, layout) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function pt(x, y) {
      if (!num2(x) || !num2(y)) return;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    // Finite-only columns: one bad coordinate used to poison the
    // median and the prune threshold (a NaN threshold keeps
    // nothing, so the fallback framed every column including the
    // strays and the fit halved) and to drag the origin to NaN.
    var beams = (layout && layout.beams) || [];
    // Prune far outliers from the structural extent (prunedCols —
    // the same median-distance rule as the 3D frame's main
    // cluster): a column more than max(20 m, 3x the median
    // distance from the median column position) away is not part
    // of the building for framing purposes.
    var useCols = prunedCols(layout);
    useCols.forEach(function (c) { pt(c.x, c.y); });
    // A beam counts only when both ends sit near the surviving
    // columns — a beam from the building to a pruned column must
    // not reintroduce the outlier through its far end.
    var near0 = isFinite(minX) ? { minX: minX - 3, minY: minY - 3, maxX: maxX + 3, maxY: maxY + 3 } : null;
    beams.forEach(function (b) {
      if (!num2(b.x1) || !num2(b.y1) || !num2(b.x2) || !num2(b.y2)) return;
      if (near0 && b.x1 >= near0.minX && b.x1 <= near0.maxX && b.y1 >= near0.minY && b.y1 <= near0.maxY &&
          b.x2 >= near0.minX && b.x2 <= near0.maxX && b.y2 >= near0.minY && b.y2 <= near0.maxY) {
        pt(b.x1, b.y1); pt(b.x2, b.y2);
      }
    });
    if (!isFinite(minX)) return floorBounds(floor);
    var near = { minX: minX - 3, minY: minY - 3, maxX: maxX + 3, maxY: maxY + 3 };
    function nearPt(x, y) {
      if (!num2(x) || !num2(y)) return;
      if (x >= near.minX && x <= near.maxX && y >= near.minY && y <= near.maxY) pt(x, y);
    }
    (floor.walls || []).forEach(function (w) { nearPt(w.x1, w.y1); nearPt(w.x2, w.y2); });
    (floor.rooms || []).forEach(function (r) {
      (r.polygon || []).forEach(function (p) { nearPt(p[0], p[1]); });
      if (r.labelAt) nearPt(r.labelAt[0], r.labelAt[1]);
    });
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  /* ---------- plan orientation (1 Jan 2027, plan-drawing fix) ----------
   * The architectural drawing is CAD y-up: model +y runs UP the
   * drawing (grid numbers increase upward, the helpers sit above
   * the parking). SVG y runs DOWN the screen. The old code drew
   * model +y down-screen, so the plan rendered upside-down vs the
   * drawing — the import preview (views-app.js cleanedPreviewSVG)
   * flips with scale(1,-1) and shows it the right way up, the
   * main plan did not. The flip lives HERE, at the renderer's
   * entry: the floor/layout are deep-copied with every y negated,
   * all internal geometry (fit, pan, clamp, snap, ghosts, rulers)
   * runs in the flipped render coordinates, and every value that
   * leaves the renderer — onOrigin, getOrigin, onCursorMove,
   * onColumnDragEnd, onDrawColumn, onDrawWall, onAddClick,
   * onViewChange / initialView — is converted back to MODEL
   * coordinates (model +y up). The caller's floor/layout objects
   * are NEVER mutated: a flip at import would mirror the DXF
   * export against the original DWG, so the model stays y-up and
   * only the render flips. The 3D frame (frame3d.js) is NOT
   * flipped in this round — it keeps the old orientation and so
   * disagrees with the corrected 2D plan until it is flipped too
   * (known follow-up, see the build log). */
  function flipFloor(floor) {
    if (!floor) return { walls: [], rooms: [] };
    var out = { walls: [], rooms: [], stairs: [] };
    Object.keys(floor).forEach(function (k) {
      if (k !== 'walls' && k !== 'rooms' && k !== 'stairs') out[k] = floor[k];
    });
    (floor.walls || []).forEach(function (w) {
      out.walls.push({ x1: w.x1, y1: -w.y1, x2: w.x2, y2: -w.y2, handPlaced: w.handPlaced });
    });
    (floor.rooms || []).forEach(function (r) {
      var nr = {};
      Object.keys(r).forEach(function (k) { if (k !== 'polygon' && k !== 'labelAt') nr[k] = r[k]; });
      nr.polygon = (r.polygon || []).map(function (p) { return [p[0], -p[1]]; });
      if (r.labelAt) nr.labelAt = [r.labelAt[0], -r.labelAt[1]];
      out.rooms.push(nr);
    });
    (floor.stairs || []).forEach(function (f) {
      var nf = {};
      Object.keys(f).forEach(function (k) { if (k !== 'lines' && k !== 'y0' && k !== 'y1' && k !== 'direction') nf[k] = f[k]; });
      // The bbox flips (y0' = -y1, y1' = -y0, so y0' <= y1'
      // still holds) and the direction of rise flips with it, so
      // the landing and the UP arrow land on the same (model)
      // high end they always did — only the screen side changes.
      nf.y0 = -f.y1; nf.y1 = -f.y0;
      nf.direction = f.direction === '+y' ? '-y' : f.direction === '-y' ? '+y' : f.direction;
      nf.lines = (f.lines || []).map(function (l) { return { x1: l.x1, y1: -l.y1, x2: l.x2, y2: -l.y2 }; });
      out.stairs.push(nf);
    });
    return out;
  }
  function flipLayout(layout) {
    if (!layout) return { columns: [], beams: [], warnings: [] };
    var out = {};
    Object.keys(layout).forEach(function (k) { if (k !== 'columns' && k !== 'beams' && k !== 'ghosts') out[k] = layout[k]; });
    out.columns = (layout.columns || []).map(function (c) {
      var nc = {}; Object.keys(c).forEach(function (k) { if (k !== 'y') nc[k] = c[k]; }); nc.y = -c.y; return nc;
    });
    out.beams = (layout.beams || []).map(function (b) {
      var nb = {}; Object.keys(b).forEach(function (k) { if (k !== 'y1' && k !== 'y2') nb[k] = b[k]; }); nb.y1 = -b.y1; nb.y2 = -b.y2; return nb;
    });
    out.ghosts = (layout.ghosts || []).map(function (g) {
      var ng = {}; Object.keys(g).forEach(function (k) { if (k !== 'y') ng[k] = g[k]; }); ng.y = -g.y; return ng;
    });
    return out;
  }
  // Room-load labels and the moment curve arrive in model
  // coordinates (the caller's numbers); the render flips them
  // into its own coordinates. The curve's normal is computed
  // from the flipped endpoints, so it mirrors with the plan.
  function flipRoomLoads(loads) {
    if (!loads) return null;
    return loads.map(function (rl) {
      if (rl == null) return rl;
      return { x: rl.x, y: -rl.y, text: rl.text };
    });
  }
  function flipMomentCurve(mc) {
    if (!mc) return null;
    return { x1: mc.x1, y1: -mc.y1, x2: mc.x2, y2: -mc.y2, left: mc.left, mid: mc.mid, right: mc.right };
  }
  // A render-coordinate point back to model coordinates (model
  // +y up): the single conversion every callback uses, so no
  // callback can leak a flipped y to the caller.
  function toModelPt(p) { return { x: p.x, y: -p.y }; }

  /* ---------- storey overlay (J1, 1 Jan 2027) ----------
   * The overlay ghosts the OTHER storeys onto the current plan so
   * the engineer can compare column positions across floors. It
   * uses the REAL model data for each storey (the caller's
   * effective floor + layout, overrides included) and the SAME
   * model coordinates + the SAME Y-flip as the current plan, so
   * the ghosts align with the plan they overlay — the flip runs
   * here, at the entry, through the same flipFloor / flipLayout
   * the current floor goes through. Colours are fixed per floor
   * index (not per position in the list), so a colour always
   * means the same storey, whichever floor is current.
   * Alignment: OVERLAY_ALIGN_TOL (0.15 m) is the engine's own
   * column-continuity tolerance (CONTINUITY_TOL, engine.js) — a
   * column counts as aligned with the storey below when a column
   * below sits within 0.15 m of its centre. The beam-below check
   * uses OVERLAY_BEAM_TOL (0.15 m), the engine's BEAM_SUPPORT_TOL. */
  var OVERLAY_ALIGN_TOL = 0.15;
  var OVERLAY_BEAM_TOL = 0.15;
  var OVERLAY_COLORS = ['#0F766E', '#6D28D9', '#BE185D'];
  var OVERLAY_HI = '#DC2626';
  // Worker 9 follow-up, 1 Jan 2027 (J1) — the "!" badge is a
  // SCREEN-space mark: a fixed model size rendered 8.6 px across
  // at desktop fit and 3.3 px at 390 px — illegible. The badge is
  // 16 px across with a 12 px "!" at any zoom or width (r/font
  // are divided by the live scale where the badge is drawn).
  var OVERLAY_HI_BADGE_PX = 16;
  var OVERLAY_HI_FONT_PX = 12;
  function overlayColorFor(floorIndex) {
    var i = (typeof floorIndex === 'number' && isFinite(floorIndex)) ? Math.abs(Math.floor(floorIndex)) : 0;
    return OVERLAY_COLORS[i % OVERLAY_COLORS.length];
  }
  function overlayBeamUnder(beams, x, y) {
    var list = beams || [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!num2(b.x1) || !num2(b.y1) || !num2(b.x2) || !num2(b.y2)) continue;
      if (distToSegment(x, y, b.x1, b.y1, b.x2, b.y2).d <= OVERLAY_BEAM_TOL) return true;
    }
    return false;
  }
  // Pure: the current floor's columns with no column directly
  // below them (within tol, default OVERLAY_ALIGN_TOL). Each
  // result carries overBeam — whether a beam on the floor below
  // passes under it (within OVERLAY_BEAM_TOL), i.e. whether the
  // column is carried by a transfer beam or stands with nothing
  // below it. Never adds, moves or removes a column.
  function overlayMisaligned(currentCols, belowCols, belowBeams, tol) {
    var t = (typeof tol === 'number' && isFinite(tol) && tol > 0) ? tol : OVERLAY_ALIGN_TOL;
    var out = [];
    (currentCols || []).forEach(function (c) {
      if (!num2(c.x) || !num2(c.y)) return;
      var aligned = (belowCols || []).some(function (bc) {
        return num2(bc.x) && num2(bc.y) && Math.hypot(bc.x - c.x, bc.y - c.y) <= t;
      });
      if (!aligned) out.push({ id: c.id, x: c.x, y: c.y, overBeam: overlayBeamUnder(belowBeams, c.x, c.y) });
    });
    return out;
  }
  // Normalise the caller's overlay (model coordinates) into the
  // flipped render copies, exactly like the current floor/layout.
  // A storey with no floor/layout draws nothing, never invented.
  function flipOverlay(overlay) {
    if (!overlay || !Array.isArray(overlay.storeys)) return null;
    var storeys = [];
    overlay.storeys.forEach(function (st) {
      if (!st || typeof st.floorIndex !== 'number') return;
      storeys.push({
        floorIndex: st.floorIndex,
        name: st.name || ('Floor ' + (st.floorIndex + 1)),
        color: overlayColorFor(st.floorIndex),
        floor: flipFloor(st.floor || { walls: [], rooms: [] }),
        layout: flipLayout(st.layout || { columns: [], beams: [], warnings: [] })
      });
    });
    if (!storeys.length) return null;
    return { currentFloor: overlay.currentFloor, storeys: storeys };
  }
  // The misaligned columns for the current floor, from the
  // normalised overlay: the storey directly below (currentFloor -
  // 1) supplies the columns and beams to compare against. Ground
  // has no storey below, so it never highlights.
  function overlayHighlights(overlay, currentCols) {
    if (!overlay) return [];
    var below = null;
    overlay.storeys.forEach(function (st) {
      if (st.floorIndex === overlay.currentFloor - 1) below = st;
    });
    if (!below) return [];
    return overlayMisaligned(currentCols, below.layout.columns, below.layout.beams);
  }

  // Wall endpoints + wall-line intersections = snap candidates.
  function snapCandidates(floor) {
    var pts = [];
    var walls = floor.walls || [];
    function add(x, y) {
      for (var i = 0; i < pts.length; i++) {
        if (Math.abs(pts[i][0] - x) < 0.01 && Math.abs(pts[i][1] - y) < 0.01) return;
      }
      pts.push([x, y]);
    }
    walls.forEach(function (w) { add(w.x1, w.y1); add(w.x2, w.y2); });
    for (var i = 0; i < walls.length; i++) {
      for (var j = i + 1; j < walls.length; j++) {
        var a = walls[i], b = walls[j];
        var aVert = Math.abs(a.x1 - a.x2) < 0.001;
        var bVert = Math.abs(b.x1 - b.x2) < 0.001;
        if (aVert === bVert) continue;
        var v = aVert ? a : b;
        var h = aVert ? b : a;
        var x = v.x1, y = h.y1;
        var vMin = Math.min(v.y1, v.y2) - 0.01, vMax = Math.max(v.y1, v.y2) + 0.01;
        var hMin = Math.min(h.x1, h.x2) - 0.01, hMax = Math.max(h.x1, h.x2) + 0.01;
        if (y >= vMin && y <= vMax && x >= hMin && x <= hMax) add(x, y);
      }
    }
    return pts;
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    var cx = x1 + t * dx, cy = y1 + t * dy;
    return { d: Math.hypot(px - cx, py - cy), x: cx, y: cy };
  }

  function nearestWall(floor, x, y) {
    var best = null;
    (floor.walls || []).forEach(function (w) {
      var r = distToSegment(x, y, w.x1, w.y1, w.x2, w.y2);
      if (!best || r.d < best.d) best = r;
    });
    return best;
  }

  // Distance from a point to an axis-aligned rect: 0 inside, else
  // the Euclidean distance to the nearest edge / corner.
  function distToRect(px, py, x0, y0, x1, y1) {
    var dx = Math.max(x0 - px, 0, px - x1);
    var dy = Math.max(y0 - py, 0, py - y1);
    return Math.hypot(dx, dy);
  }

  // Point in polygon (ray casting), the fallback when
  // A2S.geometry is not loaded yet — the same answer as
  // geometry.pointInPolygon.
  function pointInPolyLocal(x, y, polygon) {
    var pts = (polygon || []).map(function (v) { return Array.isArray(v) ? { x: v[0], y: v[1] } : v; });
    var n = pts.length, inside = false;
    if (n < 3) return false;
    for (var j = 0; j < n; j++) {
      var c = pts[j], d = pts[(j + 1) % n];
      if ((c.y > y) !== (d.y > y)) {
        var xInt = c.x + (y - c.y) * (d.x - c.x) / (d.y - c.y);
        if (xInt > x) inside = !inside;
      }
    }
    return inside;
  }
  function pointInPoly(x, y, polygon) {
    var geo = A2S.geometry;
    if (geo && geo.pointInPolygon) {
      var r = geo.pointInPolygon({ x: x, y: y }, polygon);
      return r === 'inside' || r === 'boundary';
    }
    return pointInPolyLocal(x, y, polygon);
  }

  // The landing rect for a dog-legged stair group (two flights
  // joined by a half-landing): the same rect the render draws, so
  // picking and drawing can never disagree about where the landing
  // is. Null for a lone flight (no landing) or an unknown
  // orientation. The landing spans the full stairwell width and
  // one flight-width beyond the flights' high end (the half-
  // landing depth design.js uses: the neighbouring flight's width).
  function stairLandingRect(group) {
    if (!group || group.length < 2) return null;
    var minX0 = Math.min.apply(null, group.map(function (f) { return f.x0; }));
    var maxX1 = Math.max.apply(null, group.map(function (f) { return f.x1; }));
    var minY0 = Math.min.apply(null, group.map(function (f) { return f.y0; }));
    var maxY1 = Math.max.apply(null, group.map(function (f) { return f.y1; }));
    var maxW = Math.max.apply(null, group.map(function (f) { return f.orientation === 'h' ? (f.x1 - f.x0) : (f.y1 - f.y0); }));
    var f0 = group[0];
    if (f0.orientation === 'h' && f0.direction === '+y') return { x0: minX0, y0: maxY1, x1: maxX1, y1: maxY1 + maxW };
    if (f0.orientation === 'h' && f0.direction === '-y') return { x0: minX0, y0: minY0 - maxW, x1: maxX1, y1: minY0 };
    if (f0.orientation === 'v' && f0.direction === '+x') return { x0: maxX1, y0: minY0, x1: maxX1 + maxW, y1: maxY1 };
    if (f0.orientation === 'v' && f0.direction === '-x') return { x0: minX0 - maxW, y0: minY0, x1: minX0, y1: maxY1 };
    return null;
  }

  // Snap a point to the nearest wall intersection / endpoint (0.3 m),
  // else to the nearest wall line (0.3 m), else leave it free.
  // Stage 2 — the snap toggle: when the editor passes snap:false,
  // no candidate snapping happens at all — the point only rounds to
  // the 0.05 m grid, so the engineer can place exactly where tapped.
  var snapEnabled = true;
  function snapPoint(floor, x, y) {
    if (!snapEnabled) return { x: Math.round(x * 20) / 20, y: Math.round(y * 20) / 20, onWall: false, offWall: false, snapped: false };
    var cands = snapCandidates(floor);
    var best = null, bestD = 0.3;
    cands.forEach(function (c) {
      var d = Math.hypot(c[0] - x, c[1] - y);
      if (d <= bestD) { bestD = d; best = c; }
    });
    if (best) return { x: Math.round(best[0] * 20) / 20, y: Math.round(best[1] * 20) / 20, onWall: true, snapped: true };
    var nw = nearestWall(floor, x, y);
    if (nw && nw.d <= 0.3) {
      return { x: Math.round(nw.x * 20) / 20, y: Math.round(nw.y * 20) / 20, onWall: true, snapped: true };
    }
    var off = !nw || nw.d > 0.05;
    return { x: Math.round(x * 20) / 20, y: Math.round(y * 20) / 20, onWall: false, offWall: off, snapped: false };
  }

  // Snap a point for the DRAW tools (Stage F): to the nearest wall
  // intersection / endpoint within 0.28 m, else to the 0.05 m grid.
  // (The older snapPoint, used by column drag and the original
  // Add-column tap, also snaps to a wall line within 0.30 m — the
  // draw tools deliberately do not: a hand-placed member snaps to
  // an intersection or to the grid, never onto a wall line it
  // merely passes near.)
  function snapDrawPoint(floor, x, y) {
    if (!snapEnabled) return { x: Math.round(x * 20) / 20, y: Math.round(y * 20) / 20, snapped: false };
    var cands = snapCandidates(floor);
    var best = null, bestD = 0.28;
    cands.forEach(function (c) {
      var d = Math.hypot(c[0] - x, c[1] - y);
      if (d <= bestD) { bestD = d; best = c; }
    });
    if (best) return { x: Math.round(best[0] * 20) / 20, y: Math.round(best[1] * 20) / 20, snapped: true };
    return { x: Math.round(x * 20) / 20, y: Math.round(y * 20) / 20, snapped: false };
  }

  // Grid letters, same convention as the Prota DXF AXES layer
  // (dxfexport.js): A, B, C, …, Z, AA, AB, …
  function gridLetter(i) {
    var s = '';
    var n = i;
    do {
      s = String.fromCharCode(65 + (n % 26)) + s;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return s;
  }

  // Distinct sorted values (0.01 m tolerance) — the column
  // centre-lines for the grid labels.
  function uniqueSorted(values) {
    var seen = {};
    var out = [];
    values.forEach(function (v) {
      // A non-finite coordinate is not a gridline: without this a
      // single NaN column sorted first and the origin went NaN.
      if (!num2(v)) return;
      var k = Math.round(v * 100) / 100;
      if (!seen[k]) { seen[k] = true; out.push(k); }
    });
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  // Worker 3 follow-up, 1 Jan 2027 (E2) — grid-bubble stagger.
  // The flagship's upper floors step 0.6 m out at the lower band,
  // so two column centrelines sit 0.60 m apart (A/B at 4.95/5.55,
  // I/J at 32.65/33.25) and two rows sit 0.45 m apart (rows 3/4 at
  // y 15.30/15.75): the fixed r=0.3 m bubbles (diameter 0.6 m)
  // touch or overlap on a single row/column, and the column
  // labels above two 0.6 m-apart columns ('C35 C36', 'C43 C44')
  // collide the same way. The columns are NOT misplaced — they
  // sit on real walls (the stepped outline is in the drawing, see
  // the DXF wall extents) — so the fix is in the label placement,
  // not the geometry: bubbles on a tight run alternate between a
  // near row/column and a far one 0.75 m further out, so two
  // neighbouring bubbles are never on the same row. A line is
  // "tight" when the gap to the previous line is under 0.7 m
  // (bubble diameter 0.6 m + 0.1 m clearance); the first line of
  // a run stays near. Returns an array of 0 (near) / 1 (far), one
  // entry per value, in the same order.
  var GRID_STAGGER_GAP = 0.7, GRID_STAGGER_OFF = 0.75;
  function gridStagger(values) {
    var out = [];
    for (var i = 0; i < values.length; i++) {
      if (i > 0 && (values[i] - values[i - 1]) < GRID_STAGGER_GAP) out.push(1 - out[i - 1]);
      else out.push(0);
    }
    return out;
  }

  /* ---------- small CSS (scoped, so the plan works before main.css lands) ---------- */

  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('a2s-planview-style')) return;
    var s = document.createElement('style');
    s.id = 'a2s-planview-style';
    s.textContent =
      '.a2s-legend{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;margin-top:8px;font-size:13px;color:#5B403D}' +
      '.a2s-legend span{display:inline-flex;align-items:center;gap:6px}' +
      '.a2s-legend i{display:inline-block;width:14px;height:14px;border-radius:3px;flex:none}' +
      '.a2s-plan-svg{display:block;width:100%;background:#FFFFFF;border:1px solid #E4BEB9;border-radius:4px;touch-action:none}' +
      '.a2s-plan-svg .pv-rulers text{font-family:"Space Mono",ui-monospace,SFMono-Regular,Menlo,monospace}' +
      '.a2s-plan-svg .pv-col{cursor:pointer}' +
      '.a2s-plan-svg .pv-beam{cursor:pointer}' +
      '.a2s-plan-svg .pv-room{cursor:pointer}' +
      '.a2s-plan-svg .pv-col text{pointer-events:none}';
    document.head.appendChild(s);
  }

  function legendHTML() {
    return '<div class="a2s-legend" role="note" aria-label="Plan legend">' +
      legendSpansHTML() +
      '</div>';
  }
  // Fix round 3 Worker 4 (J1, 2 Jan 2027) — the static key, spans
  // only (no wrapper): updateLegend writes the count + these spans
  // into the legend element itself, so the wrapper must not nest
  // inside itself (the old updateLegend put a whole legendHTML()
  // div inside the legend div).
  function legendSpansHTML() {
    return '<span><i style="background:' + NAVY + '"></i>Continuing column</span>' +
      '<span><i style="background:' + BLUE + '"></i>New column — starts here</span>' +
      '<span><i style="background:#fff;border:2px dashed ' + GREY + '"></i>Discontinued — stops below (ghost)</span>' +
      '<span><i style="background:' + NAVY + ';height:3px"></i>Wall</span>' +
      '<span><i style="background:' + BEAM + ';height:2px"></i>Beam</span>';
  }

  // Layer visibility: every key defaults on except momentcurves
  // (a bending-moment diagram only ever belongs to the selected
  // beam — off until the engineer asks for it). A partial object
  // only overrides the keys it names, so older callers pass nothing.
  var LAYER_KEYS = ['walls', 'columns', 'beams', 'rooms', 'stairs', 'ghosts', 'dimensions', 'gridlabels', 'roomloads', 'momentcurves'];
  var LAYER_LABELS = { walls: 'Walls', columns: 'Columns', beams: 'Beams', rooms: 'Rooms', stairs: 'Stairs', ghosts: 'Ghosts', dimensions: 'Dimensions', gridlabels: 'Grid labels', roomloads: 'Room Loads', momentcurves: 'Moment Curves' };
  var LAYER_DEFAULTS = { walls: true, columns: true, beams: true, rooms: true, stairs: true, ghosts: true, dimensions: true, gridlabels: true, roomloads: true, momentcurves: false };
  function layerState(layers) {
    var out = {};
    LAYER_KEYS.forEach(function (k) { out[k] = LAYER_DEFAULTS[k]; });
    if (layers && typeof layers === 'object') {
      LAYER_KEYS.forEach(function (k) { if (layers[k] != null) out[k] = !!layers[k]; });
    }
    return out;
  }

  /* ---------- main renderer ---------- */

  function renderPlan(svgEl, floor, layout, opts) {
    opts = opts || {};
    // Stage 2 — snap toggle, from the editor (wbState.snapOn).
    snapEnabled = opts.snap !== false;
    var interactive = opts.interactive !== false;
    var showControls = opts.controls !== false;
    var height = opts.height || 520;

    if (svgEl._a2sPlan && svgEl._a2sPlan.destroy) svgEl._a2sPlan.destroy();

    injectStyle();

    var state = {
      floor: flipFloor(floor || { walls: [], rooms: [] }),
      layout: flipLayout(layout || { columns: [], beams: [], warnings: [] }),
      // The caller's model floor/layout, unflipped: the callbacks
      // (column/beam taps and drags) hand the caller its own
      // objects back, never the flipped render copies.
      modelFloor: floor || { walls: [], rooms: [] },
      modelLayout: layout || { columns: [], beams: [], warnings: [] },
      // Room loads and the moment curve arrive in model
      // coordinates; the render flips them (see flipRoomLoads /
      // flipMomentCurve) and reads only these copies.
      roomLoads: flipRoomLoads(opts.roomLoads),
      momentCurve: flipMomentCurve(opts.momentCurve),
      opts: opts,
      k: 40, fitK: 40, tx: 0, ty: 0,
      showGrid: opts.showGrid !== false,
      showRulers: opts.rulers !== false,
      drawTool: opts.drawTool || (opts.addMode ? 'column' : 'select'),
      wallStart: null, wallDragged: false, ghost: null,
      selectedId: opts.selectedId || null,
      selectedBeamId: opts.selectedBeamId || null,
      highlightNew: !!opts.highlightNew,
      layers: layerState(opts.layers),
      addMode: !!opts.addMode,
      drag: null, pan: null, roomTap: null, beamTap: null, wallTap: null, stairTap: null,
      pointers: {}, pinch: null, origin: null,
      listeners: [], toolbarEl: null, legendEl: null,
      // Storey overlay (J1): the OTHER storeys, flipped into
      // render coordinates at the entry like the current floor.
      overlay: flipOverlay(opts.overlay),
      overlayHi: []
    };
    svgEl._a2sPlan = state;
    // The misaligned columns for this floor, from the overlay's
    // storey below — recomputed whenever the overlay or the layout
    // changes (see setLayout / setOverlay).
    state.overlayHi = overlayHighlights(state.overlay, state.layout.columns);

    svgEl.setAttribute('class', 'a2s-plan-svg');
    svgEl.setAttribute('height', String(height));
    svgEl.setAttribute('role', 'img');
    svgEl.setAttribute('aria-label', 'Structural plan');
    svgEl.style.height = height + 'px';

    function on(el, type, fn, options) {
      el.addEventListener(type, fn, options);
      state.listeners.push([el, type, fn, options]);
    }

    /* ----- legend ----- */
    // Stage 3 Item 1 (owner 31 Dec ~23:40 — OVERRIDES the Stitch
    // "no zoom controls" rule below): ONE compact floating zoom
    // control (+/−/Fit + live %) sits in a corner of the worksheet,
    // owned by the workbench shell (views-app.js renders it beside
    // the sheet and drives it through this handle's zoomIn /
    // zoomOut / fit / zoomPct). Wheel (cursor-centred), pinch and
    // the +/− keys still work, as before. The worksheet rule still
    // holds: that single corner cluster, nothing else stacked on
    // the drawing. Grid + the layer toggles live in the properties
    // panel's LAYER VISIBILITY section (the app drives them through
    // setLayers / setGrid). The legend stays — it is the drawing's
    // own key, not a control — and sits BELOW the plan.
    if (showControls) {
      var host = opts.controlsEl || null;
      var legend = document.createElement('div');
      legend.innerHTML = legendHTML();
      // The legend is the drawing's key: below the plan, never a
      // row of controls above it. (A standalone svg with no parent
      // — a thumbnail render — takes the legend in the host instead.
      // appendChild is the fallback when insertBefore is missing:
      // the svg is the last child, so appending lands the legend
      // right below the plan.)
      // Fix round 3 Worker 4 (J1, 2 Jan 2027) — capture the node
      // BEFORE moving it: insertBefore / appendChild MOVE the node
      // out of its temporary parent in a real browser, so
      // legend.firstChild is null after the move and legendEl
      // stayed null forever — updateLegend() early-returned and
      // the overlay count never reached the DOM (the live re-check
      // of 2 Jan ~00:49 WAT found NO legend count anywhere). The
      // DOM-stub harness masked it: its appendChild never
      // detached, so firstChild still answered in the harness and
      // verify-fix-round2-w9.cjs passed while the live site was
      // broken. Capture first, move second, store the live node.
      var legendNode = legend.firstChild;
      if (svgEl.parentNode && typeof svgEl.parentNode.insertBefore === 'function') svgEl.parentNode.insertBefore(legendNode, svgEl.nextSibling);
      else if (svgEl.parentNode && typeof svgEl.parentNode.appendChild === 'function') svgEl.parentNode.appendChild(legendNode);
      else if (host) host.appendChild(legendNode);
      state.legendEl = legendNode;
    }

    /* ----- drawing ----- */
    function render() {
      // Fix round 3 Worker 1 (A2, 2 Jan 2027) — the drawing frames
      // the same bounds the fit frames (fitBounds, not the raw
      // floorBounds): the grid, the gridlines and bubbles, the
      // dimensions and the origin are all computed from the PRUNED
      // structural columns, and wall / beam segments are clipped
      // to the padded fit bounds, so a stray wall 20 m out can no
      // longer stretch the furniture off the canvas while the fit
      // frames the building — the live failure, where the depth
      // dimension read 33.95 m for a 9.01 m building, the wall and
      // the dimension line ran 25 m past the canvas bottom, and
      // Fit changed nothing because the fit was already correct.
      // A pruned column draws nowhere on the plan; it stays in the
      // data, the tree and the checks.
      var b = fitBounds(state.floor, state.layout);
      var drawCols = prunedCols(state.layout);
      var drawColSet = new Set();
      drawCols.forEach(function (c) { drawColSet.add(c); });
      var clipR = paddedFitBounds();
      // Stage 3 Item 1 — the plan origin: the A/1 grid corner, the
      // intersection of the first x-gridline (letter A) and the
      // first y-gridline (number 1) — the first column centrelines.
      // The flagship's A/1 is at (5.55, 4.95) m, NOT at the model's
      // (0,0): the status-bar X/Y are measured from this point.
      // With no columns there is no grid, so the origin falls back
      // to the floor-bounds corner — bottom-left on screen, which
      // is (minX, maxY) in the flipped render coordinates.
      var oCols = drawCols;
      var oXs = uniqueSorted(oCols.map(function (c) { return c.x; }));
      var oYs = uniqueSorted(oCols.map(function (c) { return c.y; }));
      // Internal (flipped) origin: the A/1 grid corner — the
      // first x-centreline and the first y-centreline. The
      // columns are flipped, so the first y-centreline (model
      // smallest y, the BOTTOM of the drawing) is the LARGEST
      // flipped y: oYs[oYs.length - 1]. With no columns the
      // fallback is the floor-bounds corner, bottom-left on
      // screen: (minX, maxY) in flipped coordinates.
      var originI = (oXs.length && oYs.length) ? { x: oXs[0], y: oYs[oYs.length - 1] } : { x: b.minX, y: b.maxY };
      // The MODEL origin is what leaves the renderer (onOrigin /
      // getOrigin / the status bar): the A/1 corner in model
      // metres — the flagship's A/1 is at (5.55, 4.95) m, NOT at
      // the model's (0,0). The status-bar X/Y are measured from
      // this point, right and UP.
      var origin = { x: originI.x, y: -originI.y };
      state.origin = origin;
      state.originI = originI;
      if (opts.onOrigin) { try { opts.onOrigin({ x: origin.x, y: origin.y }); } catch (e) { /* reporting only */ } }
      var hit = 44 / state.k; // 44px hit area in metres
      var s = '';
      s += '<g class="pv-viewport" transform="translate(' + fmt(state.tx, 1) + ',' + fmt(state.ty, 1) + ') scale(' + fmt(state.k, 3) + ')">';
      if (state.showGrid) {
        var gridStroke = GRID;
        s += '<g stroke="' + gridStroke + '" stroke-width="0.02" stroke-dasharray="0.12 0.12">';
        for (var gx = Math.floor(b.minX); gx <= Math.ceil(b.maxX); gx++) {
          s += '<line x1="' + gx + '" y1="' + fmt(b.minY - 1, 2) + '" x2="' + gx + '" y2="' + fmt(b.maxY + 1, 2) + '"/>';
        }
        for (var gy = Math.floor(b.minY); gy <= Math.ceil(b.maxY); gy++) {
          s += '<line x1="' + fmt(b.minX - 1, 2) + '" y1="' + gy + '" x2="' + fmt(b.maxX + 1, 2) + '" y2="' + gy + '"/>';
        }
        s += '</g>';
      }
      // Stage F — grid labels: gridlines through this floor's
      // column centres (the Prota DXF AXES convention: x-lines
      // lettered A, B, C…, y-lines numbered 1, 2, 3…), with a
      // numbered/lettered bubble at each end. No columns means no
      // gridlines and no labels — never an invented grid.
      if (state.layers.gridlabels) {
        var gxs = uniqueSorted(drawCols.map(function (c) { return c.x; }));
        var gys = uniqueSorted(drawCols.map(function (c) { return c.y; }));
        // Worker 3 follow-up, 1 Jan 2027 (E2) — stagger the
        // bubbles on tight runs (see gridStagger): a far bubble
        // sits 0.75 m further out, and its gridline extends to
        // it, so the bubble stays connected to its line.
        var gxStag = gridStagger(gxs), gyStag = gridStagger(gys);
        if (gxs.length || gys.length) {
          var gExt = 0.6;
          s += '<g class="pv-gridlines" stroke="#E4BEB9" stroke-width="0.015" stroke-dasharray="0.08 0.08">';
          gxs.forEach(function (x, i) {
            var yTop = gxStag[i] ? b.minY - 0.85 - GRID_STAGGER_OFF : b.minY - gExt;
            s += '<line x1="' + fmt(x, 2) + '" y1="' + fmt(yTop, 2) + '" x2="' + fmt(x, 2) + '" y2="' + fmt(b.maxY + gExt, 2) + '"/>';
          });
          gys.forEach(function (y, i) {
            var xLeft = gyStag[i] ? b.minX - 0.85 - GRID_STAGGER_OFF : b.minX - gExt;
            s += '<line x1="' + fmt(xLeft, 2) + '" y1="' + fmt(y, 2) + '" x2="' + fmt(b.maxX + gExt, 2) + '" y2="' + fmt(y, 2) + '"/>';
          });
          s += '</g>';
          // Bubbles sit just outside the extents (the fit pads for
          // them): letters along the top for the x-lines, numbers
          // along the left for the y-lines. The bubbles sit 0.85 m
          // out (1 Jan 2027, plan-drawing fix) — the old 0.55 m
          // put the bubble circle on top of the top-row column
          // labels, whose glyphs reach 0.44 m above the plan edge:
          // a bubble centre needs 0.74 m of clearance, 0.85 m
          // leaves a 0.11 m gap. Numbers increase UPWARD, like the
          // drawing: the y-gridlines are ascending in flipped
          // coordinates (top to bottom on screen), so the number
          // at index i is (count - i) — 1 at the bottom.
          var gbY = b.minY - 0.85, gbX = b.minX - 0.85;
          gxs.forEach(function (x, i) {
            var cy = gbY - gxStag[i] * GRID_STAGGER_OFF;
            s += '<g class="pv-gridlabel"><circle cx="' + fmt(x, 2) + '" cy="' + fmt(cy, 2) + '" r="0.3" fill="#fff" stroke="' + NAVY + '" stroke-width="0.03"/>' +
              '<text x="' + fmt(x, 2) + '" y="' + fmt(cy + 0.1, 2) + '" font-size="0.3" font-weight="600" fill="' + NAVY + '" text-anchor="middle">' + gridLetter(i) + '</text></g>';
          });
          gys.forEach(function (y, i) {
            var cx = gbX - gyStag[i] * GRID_STAGGER_OFF;
            s += '<g class="pv-gridlabel"><circle cx="' + fmt(cx, 2) + '" cy="' + fmt(y, 2) + '" r="0.3" fill="#fff" stroke="' + NAVY + '" stroke-width="0.03"/>' +
              '<text x="' + fmt(cx, 2) + '" y="' + fmt(y + 0.1, 2) + '" font-size="0.3" font-weight="600" fill="' + NAVY + '" text-anchor="middle">' + (gys.length - i) + '</text></g>';
          });
        }
      }
      // Rooms draw in TWO passes (1 Jan 2027, plan-drawing fix):
      // pass 1 paints every room polygon, pass 2 paints every
      // room label on top. The old single loop interleaved them
      // (polygon, label, polygon, label…), so a later room's
      // opaque fill painted over an earlier room's label — the
      // "HELPER" of HELPER'S ROOM - 2 and the "H" of HELPER'S
      // ROOM - 4 were hidden under the neighbouring TERRACE
      // fills. A label can never sit under a fill now.
      if (state.layers.rooms) (state.floor.rooms || []).forEach(function (r, ri) {
        // A room whose polygon has a bad point is skipped whole —
        // dropping the point would invent a different room shape.
        var polyPts = r.polygon || [];
        var polyOk = polyPts.every(function (p) { return p && num2(p[0]) && num2(p[1]); });
        var poly = polyOk ? polyPts.map(function (p) { return fmt(p[0], 2) + ',' + fmt(p[1], 2); }).join(' ') : '';
        // Tappable rooms (room labelling): the polygon carries the
        // room index only when a room-click handler is set. In label
        // mode an unlabelled room draws dashed — "not labelled yet",
        // never colour alone. The name text never intercepts the tap
        // (pointer-events none), so tapping the name taps the room.
        var roomAttrs = opts.onRoomClick ? ' data-room-idx="' + ri + '" class="pv-room"' : '';
        var roomDash = (opts.labelMode && (!r.type || r.type === 'Unlabelled')) ? ' stroke-dasharray="0.18 0.12"' : '';
        // Structure-tree highlight: the highlighted rooms/slabs draw
        // amber (never colour alone — the tree names the group).
        var roomHi = (opts.highlightRoomIdxs || []).indexOf(ri) !== -1;
        var roomStroke = roomHi ? '#D97706' : '#C7D2FE';
        var roomWidth = roomHi ? '0.06' : '0.02';
        if (poly) s += '<polygon points="' + poly + '" fill="#EEF2FF" stroke="' + roomStroke + '" stroke-width="' + roomWidth + '"' + roomDash + roomAttrs + '/>';
      });
      if (state.layers.rooms) (state.floor.rooms || []).forEach(function (r) {
        if (r.labelAt && num2(r.labelAt[0]) && num2(r.labelAt[1])) {
          // Fix round 3 Worker 1 (A2) — a room label whose anchor
          // sits outside the framed rect is a far label: it would
          // draw off-canvas while the fit frames the building.
          if (clipR && (r.labelAt[0] < clipR.minX || r.labelAt[0] > clipR.maxX || r.labelAt[1] < clipR.minY || r.labelAt[1] > clipR.maxY)) return;
          // Worker 7 (landing retouch, 1 Jan 2027): the landing
          // flagship preview must show the real room names, never
          // the word "Unlabelled" — a room with no name in the
          // drawing draws its polygon and no label text (the name
          // is not invented, and "Unlabelled" is not a room name).
          // Only the landing preview passes hideUnlabelledNames;
          // the editor keeps the "Unlabelled" text so an unlabelled
          // room stays identifiable there.
          var labelText = r.name || r.type || '';
          if (opts.hideUnlabelledNames && (!labelText || labelText === 'Unlabelled')) return;
          s += '<text x="' + fmt(r.labelAt[0], 2) + '" y="' + fmt(r.labelAt[1], 2) + '" font-size="0.34" font-weight="600" fill="#334155" text-anchor="middle" pointer-events="none">' + esc(labelText) + '</text>';
        }
      });
      // Storey overlay (J1) — the OTHER storeys, ghosted, drawn
      // AFTER the current floor's room fills (so a fill never
      // hides a ghost member) and BEFORE the current floor's
      // walls / beams / columns (so the current storey stays full
      // opacity on top). Ghosts are thin lines, low opacity, no
      // labels — the highlight is the only strong mark. The group
      // is pointer-events none and carries no data-col-id /
      // data-beam-id / data-wall-idx, so a ghost can never be
      // picked, dragged or mistaken for a member of this floor;
      // pickMemberAt only ever reads the current floor. The ghost
      // coordinates are the flipped render coordinates of the
      // real model positions, so they align with the current plan
      // under the Y-flip exactly as the current members do.
      if (state.overlay) {
        s += '<g class="pv-overlay" pointer-events="none">';
        state.overlay.storeys.forEach(function (st) {
          s += '<g class="pv-overlay-storey" data-overlay-floor="' + st.floorIndex + '" opacity="0.55">';
          (st.floor.walls || []).forEach(function (w) {
            if (!num2(w.x1) || !num2(w.y1) || !num2(w.x2) || !num2(w.y2)) return;
            s += '<line x1="' + fmt(w.x1, 2) + '" y1="' + fmt(w.y1, 2) + '" x2="' + fmt(w.x2, 2) + '" y2="' + fmt(w.y2, 2) + '" stroke="' + st.color + '" stroke-width="0.04" opacity="0.45"/>';
          });
          (st.layout.beams || []).forEach(function (bm) {
            if (!num2(bm.x1) || !num2(bm.y1) || !num2(bm.x2) || !num2(bm.y2)) return;
            s += '<line x1="' + fmt(bm.x1, 2) + '" y1="' + fmt(bm.y1, 2) + '" x2="' + fmt(bm.x2, 2) + '" y2="' + fmt(bm.y2, 2) + '" stroke="' + st.color + '" stroke-width="0.03" opacity="0.5"/>';
          });
          (st.layout.columns || []).forEach(function (col) {
            if (!num2(col.x) || !num2(col.y)) return;
            var box = colBox(col);
            s += '<g class="pv-overlay-col" data-overlay-col-id="' + esc(col.id) + '" transform="translate(' + fmt(col.x, 2) + ',' + fmt(col.y, 2) + ')">' +
              '<rect x="' + fmt(-box.w / 2, 3) + '" y="' + fmt(-box.h / 2, 3) + '" width="' + fmt(box.w, 3) + '" height="' + fmt(box.h, 3) + '" fill="none" stroke="' + st.color + '" stroke-width="0.04"/>' +
              '</g>';
          });
          s += '</g>';
        });
        s += '</g>';
      }
      if (state.layers.walls) (state.floor.walls || []).forEach(function (w, wi) {
        // A wall with a bad end is skipped, never drawn at 0.
        if (!num2(w.x1) || !num2(w.y1) || !num2(w.x2) || !num2(w.y2)) return;
        // Fix round 3 Worker 1 (A2) — clip the wall to the framed
        // rect: a wall running from the building to a far point
        // draws only its in-frame stub, and a wall wholly outside
        // the frame draws nothing. The tap target follows the
        // visible stub.
        var wc = clipSegToRect(w.x1, w.y1, w.x2, w.y2, clipR);
        if (!wc) return;
        var wx1 = wc[0], wy1 = wc[1], wx2 = wc[2], wy2 = wc[3];
        // A hand-placed wall (Stage F draw tool) draws blue, so the
        // engineer can tell it from a drawing wall at a glance —
        // the legend says so in words, never colour alone.
        // Structure-tree highlight: highlighted walls draw amber.
        // Stage 3 Item 2 — walls are tappable like beams: a wide
        // invisible hit stroke carries the tap (data-wall-idx is
        // the wall's index in floor.walls), so a 0.07 m wall line
        // is still a 44 px target.
        var wStroke = w.handPlaced ? BLUE : (opts.highlightWalls ? '#D97706' : NAVY);
        s += '<g class="pv-wall" data-wall-idx="' + wi + '">';
        s += '<line x1="' + fmt(wx1, 2) + '" y1="' + fmt(wy1, 2) + '" x2="' + fmt(wx2, 2) + '" y2="' + fmt(wy2, 2) + '" stroke="rgba(0,0,0,0)" stroke-width="' + fmt(hit, 3) + '" pointer-events="stroke"/>';
        s += '<line x1="' + fmt(wx1, 2) + '" y1="' + fmt(wy1, 2) + '" x2="' + fmt(wx2, 2) + '" y2="' + fmt(wy2, 2) + '" stroke="' + wStroke + '" stroke-width="0.07" stroke-linecap="square"/>';
        s += '</g>';
      });
      // Stage F — Room Loads layer: the imposed load per room, as
      // text under the room name. The values arrive in
      // opts.roomLoads from the caller (real room uses); with none
      // supplied nothing is drawn — the plan never invents a load.
      if (state.layers.roomloads && state.roomLoads) (state.roomLoads || []).forEach(function (rl) {
        if (rl == null || !isFinite(rl.x) || !isFinite(rl.y) || !rl.text) return;
        // Fix round 3 Worker 1 (A2) — a load text outside the
        // framed rect would draw off-canvas.
        if (clipR && (rl.x < clipR.minX || rl.x > clipR.maxX || rl.y < clipR.minY || rl.y > clipR.maxY)) return;
        s += '<text class="pv-roomload" x="' + fmt(rl.x, 2) + '" y="' + fmt(rl.y + 0.5, 2) + '" font-size="0.28" font-weight="600" fill="#1E40AF" text-anchor="middle" pointer-events="none">' + esc(rl.text) + '</text>';
      });
      // Stair flights (from the floor's stored `stairs` — the cleanup
      // channel). Each flight draws as its own run — outline (its
      // bbox), tread lines, an UP arrow in the direction of rise —
      // and the two flights of a dog-legged stair are joined by a
      // landing rectangle between them, so the stair reads as two
      // distinct runs on opposite sides of the stairwell, never one
      // central run. The landing spans the full stairwell width and
      // one flight-width beyond the flights' high end (the half-
      // landing depth design.js uses: the neighbouring flight's
      // width).
      if (state.layers.stairs) {
        // Structure-tree highlight: highlighted flights draw amber.
        var stCol = opts.highlightStairs ? '#D97706' : BLUE;
        var flights = state.floor.stairs || [];
        var byStair = {};
        flights.forEach(function (f) {
          // A flight with a bad bbox is skipped, never drawn at 0.
          if (!num2(f.x0) || !num2(f.y0) || !num2(f.x1) || !num2(f.y1)) return;
          var k = String(f.stairId != null ? f.stairId : 0);
          (byStair[k] = byStair[k] || []).push(f);
        });
        Object.keys(byStair).forEach(function (k) {
          var group = byStair[k];
          if (group.length < 2) return;
          // The landing rect is shared with the picker
          // (stairLandingRect), so drawing and picking agree.
          var land = stairLandingRect(group);
          if (!land) return;
          // Stage 3 Item 2 — the landing is tappable: it selects
          // the stair's first flight (group[0]), so the landing
          // opens the same stair pop-up as the flights.
          var landIdx = flights.indexOf(group[0]);
          s += '<rect data-stair-idx="' + landIdx + '" x="' + fmt(land.x0, 2) + '" y="' + fmt(land.y0, 2) + '" width="' + fmt(land.x1 - land.x0, 2) + '" height="' + fmt(land.y1 - land.y0, 2) + '" fill="#DBEAFE" stroke="' + stCol + '" stroke-width="0.04"/>';
        });
        flights.forEach(function (f, fIdx) {
          if (!num2(f.x0) || !num2(f.y0) || !num2(f.x1) || !num2(f.y1)) return;
          // Stage 3 Item 2 — each flight is tappable: a transparent
          // hit rect covers the flight (the outline rect is
          // fill="none", so only its thin stroke would catch a
          // tap). data-stair-idx is the flight's index in
          // floor.stairs, in stored order — the same index the
          // design run uses for the stair id ST{fi+1}-F{idx+1}.
          s += '<rect data-stair-idx="' + fIdx + '" x="' + fmt(f.x0, 2) + '" y="' + fmt(f.y0, 2) + '" width="' + fmt(f.x1 - f.x0, 2) + '" height="' + fmt(f.y1 - f.y0, 2) + '" fill="rgba(0,0,0,0)" stroke="none"/>';
          s += '<rect x="' + fmt(f.x0, 2) + '" y="' + fmt(f.y0, 2) + '" width="' + fmt(f.x1 - f.x0, 2) + '" height="' + fmt(f.y1 - f.y0, 2) + '" fill="none" stroke="' + stCol + '" stroke-width="0.05"/>';
          (f.lines || []).forEach(function (l) {
            if (!num2(l.x1) || !num2(l.y1) || !num2(l.x2) || !num2(l.y2)) return;
            s += '<line x1="' + fmt(l.x1, 2) + '" y1="' + fmt(l.y1, 2) + '" x2="' + fmt(l.x2, 2) + '" y2="' + fmt(l.y2, 2) + '" stroke="' + stCol + '" stroke-width="0.05" stroke-linecap="square"/>';
          });
          // UP arrow along the direction of rise, centred on the flight.
          // (bx1,by1)/(bx2,by2) are the arrowhead's base corners —
// behind the apex, toward the tail.
          var cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
          var ax1, ay1, ax2, ay2, hx, hy, bx1, by1, bx2, by2;
          if (f.orientation === 'h' && f.direction === '+y') { ax1 = cx; ay1 = f.y0 + 0.25; ax2 = cx; ay2 = f.y1 - 0.25; hx = cx; hy = f.y1 - 0.25; bx1 = cx - 0.12; by1 = hy - 0.2; bx2 = cx + 0.12; by2 = hy - 0.2; }
          else if (f.orientation === 'h' && f.direction === '-y') { ax1 = cx; ay1 = f.y1 - 0.25; ax2 = cx; ay2 = f.y0 + 0.25; hx = cx; hy = f.y0 + 0.25; bx1 = cx - 0.12; by1 = hy + 0.2; bx2 = cx + 0.12; by2 = hy + 0.2; }
          else if (f.orientation === 'v' && f.direction === '+x') { ax1 = f.x0 + 0.25; ay1 = cy; ax2 = f.x1 - 0.25; ay2 = cy; hx = f.x1 - 0.25; hy = cy; bx1 = hx - 0.2; by1 = cy - 0.12; bx2 = hx - 0.2; by2 = cy + 0.12; }
          else { ax1 = f.x1 - 0.25; ay1 = cy; ax2 = f.x0 + 0.25; ay2 = cy; hx = f.x0 + 0.25; hy = cy; bx1 = hx + 0.2; by1 = cy - 0.12; bx2 = hx + 0.2; by2 = cy + 0.12; }
          s += '<line x1="' + fmt(ax1, 2) + '" y1="' + fmt(ay1, 2) + '" x2="' + fmt(ax2, 2) + '" y2="' + fmt(ay2, 2) + '" stroke="' + stCol + '" stroke-width="0.05"/>';
          s += '<polygon points="' + fmt(bx1, 2) + ',' + fmt(by1, 2) + ' ' + fmt(bx2, 2) + ',' + fmt(by2, 2) + ' ' + fmt(hx, 2) + ',' + fmt(hy, 2) + '" fill="' + stCol + '"/>';
          var lx, ly;
          if (f.orientation === 'h') {
            lx = (f.x0 + f.x1) / 2;
            ly = f.direction === '-y' ? f.y0 : f.y1;
          } else {
            lx = f.direction === '-x' ? f.x0 : f.x1;
            ly = (f.y0 + f.y1) / 2;
          }
          s += '<text x="' + fmt(lx, 2) + '" y="' + fmt(ly, 2) + '" font-size="0.34" font-weight="600" fill="' + stCol + '" text-anchor="middle">UP</text>';
        });
      }
      if (state.layers.beams) (state.layout.beams || []).forEach(function (bm) {
        // A beam with a bad end is skipped, never drawn at 0.
        if (!num2(bm.x1) || !num2(bm.y1) || !num2(bm.x2) || !num2(bm.y2)) return;
        // Fix round 3 Worker 1 (A2) — clip the beam to the framed
        // rect, as for walls: a beam to a pruned far column draws
        // only its in-frame stub, never a line off the canvas.
        var bc = clipSegToRect(bm.x1, bm.y1, bm.x2, bm.y2, clipR);
        if (!bc) return;
        var bx1 = bc[0], by1 = bc[1], bx2 = bc[2], by2 = bc[3];
        // Beams are tappable like columns (ui-redesign-spec §3.5): a
        // wide invisible hit stroke carries the tap, so a 50 mm beam
        // line is still a 44 px target; the visible line never
        // intercepts anything. data-floor is the beam's floor index.
        // Colour (never colour alone — the list names pass/fail in
        // words): normal beam cobalt #00497F; failing beam vermilion #93000B;
        // filtered-set beam amber #D97706; selected beam blue #2563EB.
        var selBm = state.selectedBeamId === bm.id;
        var failBm = (opts.failBeamIds || []).indexOf(bm.id) !== -1;
        var hiBm = (opts.highlightBeamIds || []).indexOf(bm.id) !== -1;
        var bmStroke = selBm ? BLUE : failBm ? '#93000B' : hiBm ? '#D97706' : BEAM;
        var bmWidth = selBm ? '0.14' : (failBm || hiBm) ? '0.09' : '0.05';
        s += '<g class="pv-beam" data-beam-id="' + esc(bm.id) + '" data-floor="' + (bm.floor != null ? bm.floor : '') + '">';
        s += '<line x1="' + fmt(bx1, 2) + '" y1="' + fmt(by1, 2) + '" x2="' + fmt(bx2, 2) + '" y2="' + fmt(by2, 2) + '" stroke="rgba(0,0,0,0)" stroke-width="' + fmt(hit, 3) + '" pointer-events="stroke"/>';
        if (selBm) s += '<line x1="' + fmt(bx1, 2) + '" y1="' + fmt(by1, 2) + '" x2="' + fmt(bx2, 2) + '" y2="' + fmt(by2, 2) + '" stroke="' + BLUE + '" stroke-width="0.14" stroke-linecap="round"/>';
        s += '<line x1="' + fmt(bx1, 2) + '" y1="' + fmt(by1, 2) + '" x2="' + fmt(bx2, 2) + '" y2="' + fmt(by2, 2) + '" stroke="' + bmStroke + '" stroke-width="' + bmWidth + '"/>';
        s += '</g>';
      });
      // Stage F — Moment Curves layer (OFF by default): the
      // bending-moment diagram on the selected beam, from the real
      // design run. The three anchor values — left support, midspan,
      // right support — are the design's own moments (kNm); the
      // curve between them is the parabolic shape for a uniformly
      // loaded span, stated in the legend. With no curve supplied
      // (no beam selected, or the beam undesigned) nothing is drawn.
      if (state.layers.momentcurves && state.momentCurve) {
        var mc = state.momentCurve;
        var mcL = Math.hypot(mc.x2 - mc.x1, mc.y2 - mc.y1);
        var mcMax = Math.max(Math.abs(mc.left || 0), Math.abs(mc.mid || 0), Math.abs(mc.right || 0));
        if (mcL > 0.01 && mcMax > 0 && isFinite(mc.left) && isFinite(mc.mid) && isFinite(mc.right)) {
          var mcScale = 0.9 / mcMax; // metres of offset per kNm — the largest |M| draws 0.9 m off the beam
          var mcNx = -(mc.y2 - mc.y1) / mcL, mcNy = (mc.x2 - mc.x1) / mcL;
          var mcPts = [];
          for (var mi = 0; mi <= 20; mi++) {
            var mt = mi / 20;
            var mVal = mc.left + (mc.right - mc.left) * mt + 4 * (mc.mid - (mc.left + mc.right) / 2) * mt * (1 - mt);
            var bx = mc.x1 + (mc.x2 - mc.x1) * mt, by = mc.y1 + (mc.y2 - mc.y1) * mt;
            mcPts.push(fmt(bx + mcNx * mVal * mcScale, 3) + ',' + fmt(by + mcNy * mVal * mcScale, 3));
          }
          s += '<g class="pv-moment"><polyline points="' + mcPts.join(' ') + '" fill="none" stroke="' + BLUE + '" stroke-width="0.06"/>';
          [[0, mc.left], [0.5, mc.mid], [1, mc.right]].forEach(function (a) {
            var at = a[0], av = a[1];
            var ax = mc.x1 + (mc.x2 - mc.x1) * at + mcNx * av * mcScale;
            var ay = mc.y1 + (mc.y2 - mc.y1) * at + mcNy * av * mcScale;
            s += '<circle cx="' + fmt(ax, 3) + '" cy="' + fmt(ay, 3) + '" r="0.05" fill="' + BLUE + '"/>' +
              '<text x="' + fmt(ax, 3) + '" y="' + fmt(ay - 0.12, 3) + '" font-size="0.26" font-weight="600" fill="' + BLUE + '" text-anchor="middle">' + fmt(av, 1) + (at === 0.5 ? ' kNm' : '') + '</text>';
          });
          s += '</g>';
        }
      }
      // Worker 3 follow-up, 1 Jan 2027 (E2) — column-label
      // stagger. Two columns on one row 0.60 m apart (the stepped
      // outline's C9/C10 and C17/C18 on the upper floors) carry
      // labels ~0.54 m wide above their columns, so the labels
      // collide ('C35 C36', 'C43 C44' on the live site). Same rule
      // as the grid bubbles: on a tight run (gap < 0.7 m) the
      // labels alternate above / below the column, so neighbours
      // never share a side. The origin-corner column always labels
      // below (the plan-drawing fix: its label would sit under the
      // Y arrow); it counts as the 'below' side for the run.
      var colLabelBelow = {};
      (function () {
        var byY = {};
        drawCols.forEach(function (c) {
          if (!num2(c.x) || !num2(c.y)) return;
          var k = Math.round(c.y * 100) / 100;
          (byY[k] = byY[k] || []).push(c);
        });
        Object.keys(byY).forEach(function (k) {
          var row = byY[k].sort(function (a, b) { return a.x - b.x; });
          var prevX = null, prevBelow = false;
          row.forEach(function (c) {
            var atO = state.originI && Math.abs(c.x - state.originI.x) < 1e-9 && Math.abs(c.y - state.originI.y) < 1e-9;
            var below;
            if (atO) below = true;
            else if (prevX != null && (c.x - prevX) < GRID_STAGGER_GAP) below = !prevBelow;
            else below = false;
            colLabelBelow[c.id] = below;
            prevX = c.x; prevBelow = below;
          });
        });
      })();
      if (state.layers.columns) (state.layout.columns || []).forEach(function (col) {
        // A column with a bad position is skipped, never drawn at
        // 0 — the old code drew it as a phantom at the origin.
        if (!num2(col.x) || !num2(col.y)) return;
        // Fix round 3 Worker 1 (A2) — a pruned far column draws
        // nowhere on the plan (see prunedCols): it would sit
        // off-canvas while the fit frames the building.
        if (!drawColSet.has(col)) return;
        var box = colBox(col);
        // A column with status "discontinued" is a REAL column on this
        // floor (it exists here; it just has no column above it). Only
        // layout.ghosts entries are drawn as grey dashed ghosts.
        // Failing column (design): vermilion #93000B, distinct from the
        // normal navy/blue — the list still names the failure in words.
        var failCol = (opts.failColumnIds || []).indexOf(col.id) !== -1;
        var fill = failCol ? '#93000B' : col.status === 'new' ? BLUE : NAVY;
        var stroke = failCol ? '#6E0008' : fill;
        var dash = '';
        var sel = state.selectedId === col.id;
        // Structure-tree highlight: the highlighted columns get an
        // amber ring, the same amber the highlighted beams draw.
        var hiCol = (opts.highlightColIds || []).indexOf(col.id) !== -1;
        var labelFill = NAVY;
        s += '<g class="pv-col" data-col-id="' + esc(col.id) + '" transform="translate(' + fmt(col.x, 2) + ',' + fmt(col.y, 2) + ')">';
        s += '<rect class="pv-col-hit" x="' + fmt(-hit / 2, 3) + '" y="' + fmt(-hit / 2, 3) + '" width="' + fmt(hit, 3) + '" height="' + fmt(hit, 3) + '" fill="transparent"/>';
        if (sel) s += '<rect x="' + fmt(-box.w / 2 - 0.09, 3) + '" y="' + fmt(-box.h / 2 - 0.09, 3) + '" width="' + fmt(box.w + 0.18, 3) + '" height="' + fmt(box.h + 0.18, 3) + '" fill="none" stroke="' + BLUE + '" stroke-width="0.05"/>';
        if (hiCol) s += '<rect x="' + fmt(-box.w / 2 - 0.16, 3) + '" y="' + fmt(-box.h / 2 - 0.16, 3) + '" width="' + fmt(box.w + 0.32, 3) + '" height="' + fmt(box.h + 0.32, 3) + '" fill="none" stroke="#D97706" stroke-width="0.07"/>';
        // Continuity highlight (editor chip): new columns get an
        // amber ring so they can be pointed at on the plan.
        if (state.highlightNew && col.status === 'new') s += '<rect x="' + fmt(-box.w / 2 - 0.16, 3) + '" y="' + fmt(-box.h / 2 - 0.16, 3) + '" width="' + fmt(box.w + 0.32, 3) + '" height="' + fmt(box.h + 0.32, 3) + '" fill="none" stroke="#F59E0B" stroke-width="0.07"/>';
        s += '<rect x="' + fmt(-box.w / 2, 3) + '" y="' + fmt(-box.h / 2, 3) + '" width="' + fmt(box.w, 3) + '" height="' + fmt(box.h, 3) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="0.03"' + dash + '/>';
        // The column ON the origin (the A/1 corner) has its label
        // BELOW it (1 Jan 2027, plan-drawing fix): the label
        // normally sits above the column, exactly where the
        // origin's Y arrow now runs up-screen — the arrow would
        // strike through "C1". Below, the glyphs (baseline
        // box.h/2 + 0.42, i.e. 0.53 m below the centre) clear the
        // width dimension line at 0.55 m below the plan edge.
        // Worker 3 follow-up, 1 Jan 2027 (E2): the same below
        // side is used for the second label of a tight pair
        // (colLabelBelow, above) — a below label sits inside the
        // room under the column, clear of the wall/beam line
        // 0.52 m above it and of the room's own label.
        var labY = colLabelBelow[col.id] ? box.h / 2 + 0.42 : -box.h / 2 - 0.12;
        s += '<text x="0" y="' + fmt(labY, 3) + '" font-size="0.3" font-weight="600" fill="' + NAVY + '" text-anchor="middle">' + esc(col.id) + '</text>';
        s += '</g>';
      });
      // Discontinued ghosts supplied separately (layout.ghosts) — upper floor.
      // Worker 9 follow-up, 1 Jan 2027 (J1) — these are CROSS-STOREY
      // marks (the floor below's columns that stop here), the same
      // family as the overlay ghosts, so they draw ONLY while the
      // storey overlay is on. Before, they drew in every render of
      // an upper floor (First: all 22 ground columns, C1–C22), so
      // turning the overlay OFF left 22 "stops below" labels on the
      // plan and OFF never looked like the single-storey plan. The
      // engine still computes them (and the Checks pages still list
      // them in words); only the plain-plan drawing is gated. The
      // Ghosts layer toggle still gates them within the overlay.
      if (state.overlay && state.layers.ghosts) (state.layout.ghosts || []).forEach(function (g) {
        if (!num2(g.x) || !num2(g.y)) return;
        var box = colBox(g);
        s += '<g class="pv-col" data-ghost-id="' + esc(g.id) + '" transform="translate(' + fmt(g.x, 2) + ',' + fmt(g.y, 2) + ')">';
        s += '<rect x="' + fmt(-box.w / 2, 3) + '" y="' + fmt(-box.h / 2, 3) + '" width="' + fmt(box.w, 3) + '" height="' + fmt(box.h, 3) + '" fill="#F3F4F6" stroke="' + GREY + '" stroke-width="0.03" stroke-dasharray="0.12 0.08"/>';
        s += '<text x="0" y="' + fmt(-box.h / 2 - 0.12, 3) + '" font-size="0.3" font-weight="600" fill="' + NAVY + '" text-anchor="middle">' + esc(g.id) + '</text>';
        s += '<text x="0" y="' + fmt(box.h / 2 + 0.32, 3) + '" font-size="0.22" fill="#6B7280" text-anchor="middle">stops below</text>';
        s += '</g>';
      });
      // Storey overlay (J1) — the misaligned-column highlight,
      // drawn on top of everything except the dimensions and the
      // origin marker, so it is the one strong mark on the plan:
      // a dashed red ring around the column + a "!" badge at its
      // top-right corner. Never colour alone — the legend names
      // the count and what it means in words. Non-interactive
      // (pointer-events none): the highlight marks a column of
      // THIS floor, which keeps its own tap behaviour; the badge
      // adds no new tap target.
      if (state.overlay && state.overlayHi.length) {
        // Worker 9 follow-up, 1 Jan 2027 (J1) — the badge is a
        // SCREEN-space mark, not a model mark: a fixed 0.17 m
        // circle rendered 8.6 px across at desktop fit (k 25.3)
        // and 3.3 px at 390 px (k 9.6) — illegible. Size it from
        // the live scale so it is 16 px across with a 12 px "!"
        // at any zoom or width: r = 8/k m, font = 12/k m.
        // state.k is the fitted/live scale here (fit() sets it
        // before render(); zoomAt/zoomBy re-render, so a zoom
        // rebuilds the badge at the new scale — it never drifts).
        var hiK = (isFinite(state.k) && state.k > 0) ? state.k : 40;
        var hiR = (OVERLAY_HI_BADGE_PX / 2) / hiK;
        var hiFont = OVERLAY_HI_FONT_PX / hiK;
        var hiDy = (OVERLAY_HI_FONT_PX * 0.35) / hiK;
        var hiStroke = 1.5 / hiK;
        s += '<g class="pv-overlay-hi" pointer-events="none">';
        state.overlayHi.forEach(function (h) {
          if (!num2(h.x) || !num2(h.y)) return;
          var hb = colBox({ size: [225, 225] });
          // The ring follows the real column size of the member
          // it marks, read off the current layout when known.
          var hc = null;
          (state.layout.columns || []).forEach(function (c) { if (c.id === h.id) hc = c; });
          if (hc) hb = colBox(hc);
          var hx = h.x, hy = h.y;
          s += '<g class="pv-overlay-hi-col" data-overlay-hi-id="' + esc(h.id) + '" transform="translate(' + fmt(hx, 2) + ',' + fmt(hy, 2) + ')">';
          s += '<rect x="' + fmt(-hb.w / 2 - 0.16, 3) + '" y="' + fmt(-hb.h / 2 - 0.16, 3) + '" width="' + fmt(hb.w + 0.32, 3) + '" height="' + fmt(hb.h + 0.32, 3) + '" fill="none" stroke="' + OVERLAY_HI + '" stroke-width="0.08" stroke-dasharray="0.14 0.1"/>';
          s += '<circle cx="' + fmt(hb.w / 2 + 0.16, 3) + '" cy="' + fmt(-hb.h / 2 - 0.16, 3) + '" r="' + fmt(hiR, 4) + '" fill="' + OVERLAY_HI + '" stroke="#FFFFFF" stroke-width="' + fmt(hiStroke, 4) + '"/>';
          s += '<text x="' + fmt(hb.w / 2 + 0.16, 3) + '" y="' + fmt(-hb.h / 2 - 0.16 + hiDy, 3) + '" font-size="' + fmt(hiFont, 4) + '" font-weight="700" fill="#FFFFFF" text-anchor="middle">!</text>';
          s += '</g>';
        });
        s += '</g>';
      }
      // Stage F — Dimensions layer: overall width and depth in
      // metres, read from the real model extents (never hardcoded).
      // The lines sit outside the extents (the fit pads for them).
      // The width line sits BELOW the plan on screen (flipped
      // coordinates: the largest y is the bottom). The depth line
      // sits on the RIGHT (1 Jan 2027, plan-drawing fix) — the old
      // left-side line ran through the left number bubbles and its
      // rotated text overlapped them near C1.
      if (state.layers.dimensions) {
        var dOff = 0.55, dTick = 0.18;
        var dW = fmt(b.maxX - b.minX, 2), dD = fmt(b.maxY - b.minY, 2);
        var dY = b.maxY + dOff, dX = b.maxX + dOff;
        s += '<g class="pv-dimensions" stroke="' + NAVY + '" stroke-width="0.03" fill="' + NAVY + '">';
        s += '<line x1="' + fmt(b.minX, 2) + '" y1="' + fmt(dY, 2) + '" x2="' + fmt(b.maxX, 2) + '" y2="' + fmt(dY, 2) + '"/>';
        s += '<line x1="' + fmt(b.minX, 2) + '" y1="' + fmt(dY - dTick, 2) + '" x2="' + fmt(b.minX, 2) + '" y2="' + fmt(dY + dTick, 2) + '"/>';
        s += '<line x1="' + fmt(b.maxX, 2) + '" y1="' + fmt(dY - dTick, 2) + '" x2="' + fmt(b.maxX, 2) + '" y2="' + fmt(dY + dTick, 2) + '"/>';
        s += '<text x="' + fmt((b.minX + b.maxX) / 2, 2) + '" y="' + fmt(dY - 0.12, 2) + '" font-size="0.34" font-weight="600" text-anchor="middle" stroke="none">' + dW + ' m</text>';
        s += '<line x1="' + fmt(dX, 2) + '" y1="' + fmt(b.minY, 2) + '" x2="' + fmt(dX, 2) + '" y2="' + fmt(b.maxY, 2) + '"/>';
        s += '<line x1="' + fmt(dX - dTick, 2) + '" y1="' + fmt(b.minY, 2) + '" x2="' + fmt(dX + dTick, 2) + '" y2="' + fmt(b.minY, 2) + '"/>';
        s += '<line x1="' + fmt(dX - dTick, 2) + '" y1="' + fmt(b.maxY, 2) + '" x2="' + fmt(dX + dTick, 2) + '" y2="' + fmt(b.maxY, 2) + '"/>';
        // The rotated text reads bottom-to-top; rotate(-90) puts
        // the glyphs between the line and the anchor, so the
        // anchor sits 0.46 m right of the line (glyphs 0.22–0.46 m
        // right of it, outer edge maxX + 1.01 m — inside the 1.1 m
        // right fit pad).
        s += '<text x="' + fmt(dX + 0.46, 2) + '" y="' + fmt((b.minY + b.maxY) / 2, 2) + '" font-size="0.34" font-weight="600" text-anchor="middle" stroke="none" transform="rotate(-90 ' + fmt(dX + 0.46, 2) + ' ' + fmt((b.minY + b.maxY) / 2, 2) + ')">' + dD + ' m</text>';
        s += '</g>';
      }
      // Stage 3 Item 1 — the origin marker (AutoCAD UCS / Prota
      // origin style): X (vermilion) and Y (green) axes from the
      // A/1 corner, labelled "Origin (0, 0)". It lives INSIDE the
      // viewport group, so it pans and zooms with the drawing, and
      // is drawn LAST (on top of the grid and the members) with
      // pointer-events none, so it never steals a column tap.
      // Model +y runs UP the drawing (1 Jan 2027, plan-drawing
      // fix), so the Y arrow points UP-screen from the bottom-left
      // A/1 corner — the old code pointed it down-screen from a
      // top-left corner, upside-down vs the drawing. The "Origin
      // (0, 0)" text sits 0.9 m right of the corner so the Y arrow
      // never crosses it, and the corner column's label moves
      // below the column (see the column loop) for the same reason.
      (function () {
        var ox = originI.x, oy = originI.y;
        var oS = '<g class="pv-origin" pointer-events="none">';
        oS += '<line x1="' + fmt(ox, 2) + '" y1="' + fmt(oy, 2) + '" x2="' + fmt(ox + 1.0, 2) + '" y2="' + fmt(oy, 2) + '" stroke="#93000B" stroke-width="0.06"/>';
        oS += '<polygon points="' + fmt(ox + 1.0, 2) + ',' + fmt(oy, 2) + ' ' + fmt(ox + 0.88, 2) + ',' + fmt(oy - 0.09, 2) + ' ' + fmt(ox + 0.88, 2) + ',' + fmt(oy + 0.09, 2) + '" fill="#93000B"/>';
        oS += '<text x="' + fmt(ox + 1.18, 2) + '" y="' + fmt(oy + 0.1, 2) + '" font-size="0.3" font-weight="700" fill="#93000B" text-anchor="middle">X</text>';
        oS += '<line x1="' + fmt(ox, 2) + '" y1="' + fmt(oy, 2) + '" x2="' + fmt(ox, 2) + '" y2="' + fmt(oy - 1.0, 2) + '" stroke="#15803D" stroke-width="0.06"/>';
        oS += '<polygon points="' + fmt(ox, 2) + ',' + fmt(oy - 1.0, 2) + ' ' + fmt(ox - 0.09, 2) + ',' + fmt(oy - 0.88, 2) + ' ' + fmt(ox + 0.09, 2) + ',' + fmt(oy - 0.88, 2) + '" fill="#15803D"/>';
        oS += '<text x="' + fmt(ox + 0.14, 2) + '" y="' + fmt(oy - 1.28, 2) + '" font-size="0.3" font-weight="700" fill="#15803D" text-anchor="middle">Y</text>';
        oS += '<circle cx="' + fmt(ox, 2) + '" cy="' + fmt(oy, 2) + '" r="0.12" fill="#93000B" stroke="#FFFFFF" stroke-width="0.03"/>';
        oS += '<text x="' + fmt(ox + 0.9, 2) + '" y="' + fmt(oy - 0.45, 2) + '" font-size="0.28" font-weight="600" fill="' + NAVY + '" stroke="#FFFFFF" stroke-width="0.06" paint-order="stroke">Origin (0, 0)</text>';
        oS += '</g>';
        s += oS;
      })();
      s += '</g>';
      // Stage F — rulers: a screen-space group (outside the
      // viewport transform) filled by updateRulers() from the
      // current pan/zoom — on every render and on every pan.
      // Stage 3 Item 2 (finding 4) — the rulers are read-only
      // decorations: pointer-events="none" so the opaque ruler
      // strip can never swallow a tap on the top-edge / left-edge
      // beam underneath it. Before this, a click on the top beam
      // hit the ruler rect and did nothing.
      if (state.showRulers) s += '<g class="pv-rulers" pointer-events="none"></g>';
      svgEl.innerHTML = s;
      updateRulers();
      updateLegend();
      // Stage H — report the live view so the host can keep it
      // across a tab switch / re-render (see reportView below).
      reportView();
    }

    // Stage F — rulers that track the view transform. The label
    // step is the smallest of 1/2/5/10/20/50 m that keeps labels
    // at least 48 px apart, so the ruler never crowds at 390 px
    // and never goes sparse when zoomed in. The labels are
    // ORIGIN-RELATIVE (1 Jan 2027, plan-drawing fix): 0 sits at
    // the plan's A/1 corner, the horizontal ruler reads right
    // from it and the vertical ruler reads UP from it — the same
    // numbers the status-bar cursor shows, which already measures
    // from the origin. The old absolute model metres put the
    // plan's left edge at 5.55 m on the ruler and ran the ruler
    // to 35 m for a 27.1 m building.
    function updateRulers() {
      if (!state.showRulers) return;
      var g = svgEl.querySelector ? svgEl.querySelector('.pv-rulers') : null;
      if (!g) return;
      var m = measure();
      var x0 = -state.tx / state.k, x1 = (m.w - state.tx) / state.k;
      var y0 = -state.ty / state.k, y1 = (m.h - state.ty) / state.k;
      var steps = [1, 2, 5, 10, 20, 50];
      var lab = steps[steps.length - 1], si;
      for (si = 0; si < steps.length; si++) {
        if (steps[si] * state.k >= 48) { lab = steps[si]; break; }
      }
      var tick = lab >= 2 ? lab / 2 : 0.5;
      var bg = '#FFFFFF';
      var s = '';
      s += '<rect x="0" y="0" width="' + m.w + '" height="20" fill="' + bg + '"/>';
      s += '<rect x="0" y="20" width="20" height="' + Math.max(0, m.h - 20) + '" fill="' + bg + '"/>';
      // Rulers are ORIGIN-RELATIVE (1 Jan 2027, plan-drawing
      // fix): 0 sits at the plan's A/1 corner, the horizontal
      // ruler reads right from it and the vertical ruler reads UP
      // from it — the same numbers the status-bar cursor shows.
      // The ticks are placed at origin-relative values: the
      // horizontal tick at value v sits at flipped x = ox + v;
      // the vertical tick at value v sits at flipped y = oy - v
      // (model y increases upward, so the flipped y DEcreases as
      // the value grows). The old absolute model metres put the
      // plan's left edge at 5.55 m and ran the ruler to 35 m for
      // a 27.1 m building.
      var ox = state.originI ? state.originI.x : 0;
      var oy = state.originI ? state.originI.y : 0;
      var i, v, sx, sy, major;
      for (i = Math.ceil((x0 - ox) / tick); i * tick <= (x1 - ox) + 1e-9; i++) {
        v = i * tick;
        sx = state.tx + (ox + v) * state.k;
        major = Math.abs(v / lab - Math.round(v / lab)) < 1e-9;
        s += '<line x1="' + sx.toFixed(1) + '" y1="' + (major ? 8 : 13) + '" x2="' + sx.toFixed(1) + '" y2="20" stroke="#8F6F6C" stroke-width="1"/>';
        if (major) s += '<text x="' + (sx + 2).toFixed(1) + '" y="13" font-size="9" fill="#8F6F6C">' + fmt(v, 0) + '</text>';
      }
      for (i = Math.ceil((oy - y1) / tick); i * tick <= (oy - y0) + 1e-9; i++) {
        v = i * tick;
        sy = state.ty + (oy - v) * state.k;
        major = Math.abs(v / lab - Math.round(v / lab)) < 1e-9;
        s += '<line x1="' + (major ? 8 : 13) + '" y1="' + sy.toFixed(1) + '" x2="20" y2="' + sy.toFixed(1) + '" stroke="#8F6F6C" stroke-width="1"/>';
        if (major) s += '<text x="13" y="' + (sy - 2).toFixed(1) + '" font-size="9" fill="#8F6F6C" text-anchor="middle" transform="rotate(-90 13 ' + sy.toFixed(1) + ')">' + fmt(v, 0) + '</text>';
      }
      g.innerHTML = s;
    }

    // Legend notes for the Stage F overlays (words, never colour
    // alone): a blue wall is engineer-placed; the moment curve's
    // interpolation is stated, not hidden.
    function updateLegend() {
      if (!state.legendEl) return;
      var notes = '';
      var handWalls = (state.floor.walls || []).some(function (w) { return w.handPlaced; });
      if (handWalls) notes += '<span><i style="background:' + BLUE + ';height:3px"></i>Blue wall — placed by the engineer</span>';
      // Structure-tree highlight, in words (never colour alone).
      var hiAny = (opts.highlightColIds && opts.highlightColIds.length) || (opts.highlightBeamIds && opts.highlightBeamIds.length) || opts.highlightWalls || (opts.highlightRoomIdxs && opts.highlightRoomIdxs.length) || opts.highlightStairs;
      if (hiAny) notes += '<span><i style="background:#D97706;height:3px"></i>Amber — highlighted from the structure tree</span>';
      // Stage 3 Item 1 — the origin, in words (never colour alone):
      // the A/1 grid corner is the datum for the status-bar X/Y.
      if (state.origin) notes += '<span><i style="background:#93000B;height:3px"></i>Origin (0, 0) — the A/1 grid corner; X/Y in the status bar are measured from it.</span>';
      if (opts.momentCurve) notes += '<span>Moment curve: support + midspan moments from the design run (kNm); the curve between them is the parabolic shape for a uniformly loaded span.</span>';
      // Storey overlay (J1), in words (never colour alone): the
      // misaligned-column count with the beam-below split for THIS
      // floor leads (first, full-width, bold), then one count line
      // per ghosted floor — a column with no column below is
      // carried by the beam below it when one passes under it, and
      // needs a transfer beam or a column below when none does.
      // Worker 9 follow-up, 1 Jan 2027 (J1) — the overlay count
      // is the FIRST line of the legend, full-width, not the last
      // note appended after the static entries: the count WAS in
      // the legend DOM (updateLegend computed it from the live
      // overlayHi), but appended last in a wrapping flex legend
      // below the plan inside the overflow:hidden worksheet, so
      // on the live 1920x897 layout it wrapped below the visible
      // first row and the user saw only the five static entries.
      // First cannot be clipped below the fold. The numbers come
      // from the live overlayHi (the engine's numbers for this
      // floor), never hardcoded.
      // Fix round 3 Worker 4 (J1, 2 Jan 2027) — the lead names the
      // floor ("First floor — 26 columns…"): the 2 Jan ~00:49 WAT
      // live re-check found no count at all, and a bare count
      // never says which floor it belongs to. Each ghosted floor
      // gets its own count line too, from the same live
      // overlayMisaligned numbers for that floor against the floor
      // below it (the current floor's layout when that floor is
      // directly below the ghost, else the ghost below it) — so
      // the legend states the split per overlaid floor on any
      // drawing. The count lines carry class a2s-ov-count: at
      // <=899px the phone rule shows ONLY them (see views-app.js),
      // so the count is visible at 393px without hunting. The
      // legend element itself carries a2s-legend-overlay while
      // the overlay is on, which is what the phone rule keys on.
      var lead = '';
      var ghostLines = '';
      if (state.overlay) {
        var curName = (state.floor && state.floor.name) || ('Floor ' + ((state.overlay.currentFloor || 0) + 1));
        var hi = state.overlayHi || [];
        if (hi.length) {
          var overBeam = hi.filter(function (h) { return h.overBeam; }).length;
          var noBeam = hi.length - overBeam;
          var continuing = (state.layout.columns || []).length - hi.length;
          lead += '<span class="a2s-ov-count" style="flex-basis:100%;font-weight:600"><i style="background:' + OVERLAY_HI + ';height:3px"></i>! ' + esc(curName) + ' — ' + hi.length + ' column' + (hi.length === 1 ? '' : 's') + ' with no column below — ' + overBeam + ' over a beam below, ' + noBeam + ' with no beam below (needs a transfer beam or a column below) · ' + continuing + ' continue' + (continuing === 1 ? 's' : '') + ' from below</span>';
        } else {
          var nCols = (state.layout.columns || []).length;
          lead += '<span class="a2s-ov-count" style="flex-basis:100%;font-weight:600">' + esc(curName) + ' — All ' + nCols + ' columns continue from the floor below — none highlighted.</span>';
        }
        state.overlay.storeys.forEach(function (st) {
          var cols = (st.layout.columns || []);
          var line = '';
          if (st.floorIndex === 0) {
            line = esc(st.name) + ' — ' + cols.length + ' column' + (cols.length === 1 ? '' : 's') + ', no floor below';
          } else {
            var belowLay = null;
            state.overlay.storeys.forEach(function (o) { if (o.floorIndex === st.floorIndex - 1) belowLay = o.layout; });
            if (!belowLay && st.floorIndex - 1 === state.overlay.currentFloor) belowLay = state.layout;
            if (belowLay) {
              var ghi = overlayMisaligned(cols, belowLay.columns, belowLay.beams);
              if (ghi.length) {
                var gover = ghi.filter(function (h) { return h.overBeam; }).length;
                line = esc(st.name) + ' — ' + ghi.length + ' column' + (ghi.length === 1 ? '' : 's') + ' with no column below — ' + gover + ' over a beam below, ' + (ghi.length - gover) + ' with no beam below';
              } else {
                line = esc(st.name) + ' — all ' + cols.length + ' columns continue from below';
              }
            }
          }
          if (line) ghostLines += '<span class="a2s-ov-count" style="flex-basis:100%"><i style="background:' + st.color + ';height:3px"></i>' + line + '</span>';
        });
        state.overlay.storeys.forEach(function (st) {
          notes += '<span><i style="background:' + st.color + ';height:3px"></i>' + esc(st.name) + ' — ghosted overlay</span>';
        });
      }
      state.legendEl.className = 'a2s-legend' + (state.overlay ? ' a2s-legend-overlay' : '');
      state.legendEl.innerHTML = lead + ghostLines + legendSpansHTML() + notes;
    }

    function applyTransform() {
      // Every live transform (pan drag, pinch) passes through
      // here, so the clamp is enforced on every move — the plan
      // can never be dragged off the canvas mid-drag.
      clampPan();
      var vp = svgEl.querySelector('.pv-viewport');
      if (vp) vp.setAttribute('transform', 'translate(' + fmt(state.tx, 1) + ',' + fmt(state.ty, 1) + ') scale(' + fmt(state.k, 3) + ')');
      updateRulers();
    }

    function measure() {
      // Fix round (defect 2) — the fit measures the svg as it is
      // RENDERED, not as it was constructed: the old code returned
      // the fixed construction height (520) whatever the worksheet
      // really was, so on a taller worksheet the fit computed
      // against 520 px and the plan sat small in the middle. The
      // fallback keeps thumbnails (no layout) on the old numbers.
      var w = svgEl.clientWidth || (svgEl.parentNode && svgEl.parentNode.clientWidth) || 800;
      var h = svgEl.clientHeight || height;
      return { w: w, h: h };
    }

    /* ----- Fix round (defect 10) — pan clamping -----
     * A drag can move the plan, but never off the canvas: at least
     * 120 px of the plan stays visible on every side, so it is
     * always reachable. The clamp frames the unpadded structural
     * bounds (fitBounds — the plan itself, not its dimension /
     * gridlabel pads), in screen pixels at the current scale.
     * It runs on every transform (pan, pinch, zoom, fit), so no
     * path can leave the plan stranded; a fitted view is already
     * centred, so the clamp is a no-op there and never fights
     * Fit. A corrupt (non-finite) scale or bound disables the
     * clamp for that call instead of inventing a position. */
    var PAN_MARGIN = 120;
    function clampPan() {
      var m = measure();
      if (!num2(state.k) || state.k <= 0 || !num2(state.tx) || !num2(state.ty)) return;
      var b = fitBounds(state.floor, state.layout);
      if (!b || !num2(b.minX) || !num2(b.minY) || !num2(b.maxX) || !num2(b.maxY)) return;
      var x0 = b.minX * state.k + state.tx, x1 = b.maxX * state.k + state.tx;
      var y0 = b.minY * state.k + state.ty, y1 = b.maxY * state.k + state.ty;
      if (x0 > m.w - PAN_MARGIN) state.tx -= x0 - (m.w - PAN_MARGIN);
      if (x1 < PAN_MARGIN) state.tx += PAN_MARGIN - x1;
      if (y0 > m.h - PAN_MARGIN) state.ty -= y0 - (m.h - PAN_MARGIN);
      if (y1 < PAN_MARGIN) state.ty += PAN_MARGIN - y1;
    }

    /* ----- Stage H — the plan pan/zoom survives a tab switch -----
     * The host saves the view through opts.onViewChange and passes
     * it back as opts.initialView on the next render. The view is
     * a zoom ratio + the model point at the viewport centre, so it
     * survives a container-width change (phone rotation, desktop
     * resize) — raw pixels would not. The saved view applies only
     * on the first paint sequence (the initial fit + the settle
     * re-fit); the first user pan / zoom / fit clears it, so Fit
     * always means fit. Pan reports on pointerup (the drag only
     * calls applyTransform, never render). */
    function validSavedView(v) {
      return !!v && isFinite(v.ratio) && v.ratio >= 0.25 && v.ratio <= 8 && isFinite(v.cx) && isFinite(v.cy);
    }
    var restoreView = validSavedView(opts.initialView) ? opts.initialView : null;
    function viewNow() {
      var m = measure();
      // The view is reported in MODEL coordinates (model +y up):
      // the internal render cy is negated, so a saved view
      // restores the same model point after the flip — the
      // host saves { ratio, cx, cy } and passes it back as
      // initialView, and the round-trip must be exact.
      return { ratio: state.fitK ? state.k / state.fitK : 1, cx: (m.w / 2 - state.tx) / state.k, cy: -((m.h / 2 - state.ty) / state.k) };
    }
    var lastReportedView = null;
    function reportView() {
      if (!opts.onViewChange) return;
      var v = viewNow();
      if (lastReportedView && Math.abs(v.ratio - lastReportedView.ratio) < 0.001 && Math.abs(v.cx - lastReportedView.cx) < 0.01 && Math.abs(v.cy - lastReportedView.cy) < 0.01) return;
      lastReportedView = v;
      try { opts.onViewChange(v); } catch (e) { /* reporting only */ }
    }
    function applyRestoreView() {
      if (!restoreView) return;
      var m = measure();
      var k = Math.max(state.fitK * 0.25, Math.min(state.fitK * 8, state.fitK * restoreView.ratio));
      state.k = k;
      state.tx = m.w / 2 - restoreView.cx * k;
      // The saved cy is a MODEL y (model +y up); the internal
      // render cy is its negation, so the restore adds it.
      state.ty = m.h / 2 + restoreView.cy * k;
    }
    function clearRestore() { restoreView = null; }

    // Worker 1 follow-up, 1 Jan 2027 (A2) — the padded fit bounds,
    // extracted from fit() so the restore gate below and setHeight
    // can test a restored view against the same extents the fit
    // frames: structural bounds plus the dimension / gridlabel pads.
    // Stage F — the dimensions and grid labels live OUTSIDE the
    // extents, so the fit pads for them. The pads (1 Jan 2027,
    // plan-drawing fix): the width dimension sits below the plan
    // (bottom pad 1.1), the depth dimension sits on the RIGHT
    // (right pad 1.1 — its rotated text reaches maxX + 1.01),
    // the letter bubbles sit 0.85 m above the plan with a 0.3 m
    // radius (top pad 1.15) and the number bubbles 0.85 m left
    // of it (left pad 1.15). The old pads (dimensions left +
    // bottom 1.1, gridlabels top 0.95) framed the old left-side
    // depth dimension and the old 0.55 m bubbles, which
    // overlapped the column labels. Without the pad the fit
    // would clip the very lines it was asked to show.
    // Returned in flipped render coords (the coords fit() centres
    // in), with bw/bh the padded spans.
    function paddedFitBounds() {
      var b = fitBounds(state.floor, state.layout);
      if (!b || !num2(b.minX) || !num2(b.minY) || !num2(b.maxX) || !num2(b.maxY)) return null;
      var padL = 0, padR = 0, padT = 0, padB = 0;
      if (state.layers.dimensions) { padB += 1.1; padR += 1.1; }
      if (state.layers.gridlabels) {
        padT += 1.15; if (padL < 1.15) padL = 1.15;
        // Worker 3 follow-up, 1 Jan 2027 (E2): a staggered
        // bubble sits 0.85 + 0.75 m out with a 0.3 m radius, so
        // the pad on its side must reach 1.90 m or the fit clips
        // it. Only raised when a tight run actually staggers —
        // the ground floor has none, so its fit is unchanged.
        var gxsP = uniqueSorted((state.layout.columns || []).map(function (c) { return c.x; }));
        var gysP = uniqueSorted((state.layout.columns || []).map(function (c) { return c.y; }));
        if (gridStagger(gxsP).indexOf(1) !== -1 && padT < 1.9) padT = 1.9;
        if (gridStagger(gysP).indexOf(1) !== -1 && padL < 1.9) padL = 1.9;
      }
      var minX = b.minX - padL, maxX = b.maxX + padR, minY = b.minY - padT, maxY = b.maxY + padB;
      return { minX: minX, maxX: maxX, minY: minY, maxY: maxY, bw: Math.max(maxX - minX, 0.5), bh: Math.max(maxY - minY, 0.5) };
    }

    function fit() {
      var m = measure();
      // Stage 3 Item 1 — the zoom % is always a real value, so the
      // fit can never produce a non-positive or non-finite scale:
      // a zero-size viewport falls back to the default canvas size
      // and the scale clamps to at least 0.1 px/m.
      var mw = (m.w && isFinite(m.w) && m.w > 0) ? m.w : 800;
      var mh = (m.h && isFinite(m.h) && m.h > 0) ? m.h : height;
      // The height AND width this fit was computed for: setHeight
      // needs them to tell a fit for the OLD size from a user pan
      // (below). A fit always centres the padded bounds, but a
      // fit seen through a different-size window reports a
      // shifted centre — the shift is (new - old) / (2k) per axis.
      state.fitW = mw;
      state.fitH = mh;
      // Fix 1/2 — fit to the structural bounds (fitBounds), not
      // the raw floor bounds: a stray wall must not drag the fit.
      var b = paddedFitBounds();
      var minX = b.minX, maxX = b.maxX, minY = b.minY, maxY = b.maxY;
      var bw = b.bw, bh = b.bh;
      // Fix round (defect 2) — the fit bounds are finite by
      // construction now (fitBounds / floorBounds guard), but a
      // corrupt scale still falls back to 40 px/m instead of
      // poisoning the view.
      var k = Math.max(0.1, Math.min((mw - 48) / bw, (mh - 48) / bh));
      if (!isFinite(k) || k <= 0) k = 40;
      state.fitK = k;
      state.k = k;
      state.tx = (mw - bw * k) / 2 - minX * k;
      state.ty = (mh - bh * k) / 2 - minY * k;
      // The fresh fit, kept so a broken restore can fall back to it.
      var fk = k, ftx = state.tx, fty = state.ty;
      applyRestoreView();
      // Worker 1 follow-up, 1 Jan 2027 (A2) — the old Gap-1 test
      // only discarded a saved view with ZERO overlap, so a stale
      // view that kept 1 px of the plan on-canvas was honoured
      // forever: the live reopen offset (X -1492 · Y 11352, 38%
      // of the plan visible) and the zoomed-out reload
      // (ratio 0.41, a small rectangle filling 9% of the
      // worksheet) both survived every load. A restored view is
      // honoured only if it keeps the plan visible (see
      // restoreKeepsPlanVisible); anything else falls back to the
      // fresh fit — and render() reports it, so the stale view is
      // overwritten, not restored again. This supersedes the Gap-1
      // comment in verify-design-ui.cjs, which called a ratio-0.32
      // restore legitimate: the live evidence shows it is the
      // small-rectangle bug, not a legitimate restore.
      if (restoreView && !restoreKeepsPlanVisible()) {
        clearRestore();
        state.k = fk; state.tx = ftx; state.ty = fty;
      }
      clampPan();
      render();
    }

    // Worker 1 follow-up, 1 Jan 2027 (A2) — does a restored view
    // keep the plan visible, measured on the CURRENT transform
    // against the padded fit bounds (plan + title + rulers +
    // dimensions). Thresholds are measured on the real flagship:
    // the live stale reopen is 38% visible (discarded, 7 points
    // below the bar); the pinned +10 m deliberate pan is ~74%
    // visible (kept, 9 points above it); the live zoomed-out
    // reload fills 35% of the worksheet (discarded); a fresh fit
    // is 100% visible and fills 85–93%; a cross-width restore
    // (a 390 px fit restored at 1280 px) is 74% visible
    // (discarded by the zoomed-out bar). A zoomed-in detail is
    // honoured only when the viewport centre is on the plan, so a
    // zoom into empty space is not mistaken for a view of it.
    function restoreKeepsPlanVisible() {
      var m = measure();
      if (!num2(state.k) || state.k <= 0 || !num2(state.tx) || !num2(state.ty)) return false;
      var b = paddedFitBounds();
      if (!b) return false;
      var mw = (m.w && isFinite(m.w) && m.w > 0) ? m.w : 800;
      var mh = (m.h && isFinite(m.h) && m.h > 0) ? m.h : height;
      var ratio = state.fitK ? state.k / state.fitK : 1;
      if (ratio > 1.05) {
        var cxR = (mw / 2 - state.tx) / state.k, cyR = (mh / 2 - state.ty) / state.k;
        return cxR >= b.minX && cxR <= b.maxX && cyR >= b.minY && cyR <= b.maxY;
      }
      var x0 = b.minX * state.k + state.tx, x1 = b.maxX * state.k + state.tx;
      var y0 = b.minY * state.k + state.ty, y1 = b.maxY * state.k + state.ty;
      var ow = Math.max(0, Math.min(x1, mw) - Math.max(x0, 0));
      var oh = Math.max(0, Math.min(y1, mh) - Math.max(y0, 0));
      var area = Math.max((x1 - x0) * (y1 - y0), 1e-9);
      var vis = (ow * oh) / area;
      var span = Math.max((x1 - x0) / mw, (y1 - y0) / mh);
      // At ~fit zoom a partial view is the user's deliberate pan;
      // a zoomed-out restore must be essentially whole and
      // filling, or it is the small-rectangle-after-reload.
      if (ratio <= 0.9) return vis >= 0.95 && span >= 0.70;
      return vis >= 0.65 && span >= 0.50;
    }

    // Worker 1 follow-up, 1 Jan 2027 (A2) — the old code captured
    // the live view, fitted, then UNCONDITIONALLY restored it, so
    // setHeight resurrected even a view fit() had just discarded
    // as stale (the reload small-rectangle and the reopen offset
    // survived every ResizeObserver fire), and re-restoring a
    // fresh fit for the OLD height after the height changed
    // shifted the plan down ~43 px and clipped its bottom 6 px.
    // Now: a view that is the fresh fit for the size it was
    // computed at is NOT restored — fit() already centred it for
    // the new height (the expected-centre test below accounts for
    // the size change). A deliberate pan or real zoom is restored,
    // but gated by the same visibility rule as fit(): if it does
    // not keep the plan visible at the new size, the fresh fit
    // wins. Trade-off, accepted: a sub-2 m pan at ~100% is
    // re-centred on resize instead of preserved.
    function setHeight(h) {
      if (!num2(h) || h < 120) return;
      // The view below is captured against the OLD size, so the
      // near-fit test must compare it against the fit FOR THAT
      // SIZE, not for the new one. A fit always centres the
      // padded bounds — but seen through a different-size window
      // it reports a shifted centre: the shift is (new - old) /
      // (2k) per axis, 15 m sideways for an 800 px fit seen at
      // 1568 px, 4.5 m down for a 520 px fit seen at 360 px. The
      // old size is the size the CURRENT fit was computed for
      // (state.fitW/fitH), not the height variable: the variable
      // already holds the new height after the first setHeight
      // call, while the view still comes from a fit for the old
      // layout size. Without this the old fit was "restored" and
      // sat 80 px low, clipping the plan's bottom 4 px at 629 px
      // (floors 1/2) — and, on the route, an 800 px fallback fit
      // restored at 1568 px left the plan 480 px off-centre.
      // A deliberate pan/zoom survives: it differs from the
      // expected fit centre by the pan itself, whatever the size.
      var oldFitW = state.fitW, oldFitH = state.fitH, oldK = state.k;
      height = h;
      svgEl.setAttribute('height', String(h));
      svgEl.style.height = h + 'px';
      // mNow must be measured AFTER the height assignment, so it
      // agrees with viewNow() below: the two read the same
      // measure (clientHeight, falling back to the height just
      // set), and the expected-centre arithmetic below only holds
      // when the capture window and the expected window match.
      var mNow = measure();
      var v = viewNow();
      fit();
      if (v && validSavedView(v)) {
        var b = paddedFitBounds();
        if (b) {
          var bcx = (b.minX + b.maxX) / 2, bcy = -((b.minY + b.maxY) / 2);
          // The centre a fit for the OLD size reports through the
          // CURRENT window: the bounds centre plus the size-change
          // shift. (The y shift is negative: model +y is up, so a
          // shorter window reports the centre lower in model y.)
          var expCx = bcx, expCy = bcy;
          if (num2(oldK) && oldK > 0 && num2(oldFitW) && num2(oldFitH)) {
            expCx = bcx + ((mNow.w || 800) - oldFitW) / (2 * oldK);
            expCy = bcy - ((mNow.h || height) - oldFitH) / (2 * oldK);
          }
          var isNearFit = Math.abs(v.ratio - 1) <= 0.02 && Math.abs(v.cx - expCx) <= 2 && Math.abs(v.cy - expCy) <= 2;
          if (!isNearFit) {
            restoreView = v;
            applyRestoreView();
            if (!restoreKeepsPlanVisible()) { clearRestore(); fit(); }
            else { clampPan(); render(); }
          }
        }
      }
    }

    // Stage 3 Item 1 — zoom centred on a screen point (svg pixels):
    // the model point under the cursor stays put, like Prota. The
    // wheel handler uses it; zoomBy (below) is the viewport-centre
    // version for the +/− keys and buttons. The scale clamps to
    // 0.25×–8× the fitted scale, so the drawing can never invert
    // or vanish.
    function fitKGuard() {
      if (!isFinite(state.fitK) || state.fitK <= 0) state.fitK = (isFinite(state.k) && state.k > 0) ? state.k : 40;
    }
    function zoomAt(cx, cy, factor) {
      clearRestore();
      if (!isFinite(factor) || factor <= 0) return;
      fitKGuard();
      // A corrupt scale recovers to the fitted scale instead of
      // dividing the view by zero or NaN.
      if (!isFinite(state.k) || state.k <= 0) state.k = state.fitK;
      var nk = Math.max(state.fitK * 0.25, Math.min(state.fitK * 8, state.k * factor));
      if (nk === state.k) return;
      state.tx = cx - (cx - state.tx) * (nk / state.k);
      state.ty = cy - (cy - state.ty) * (nk / state.k);
      state.k = nk;
      clampPan();
      render();
    }

    function zoomBy(factor) {
      clearRestore();
      if (!isFinite(factor) || factor <= 0) return;
      fitKGuard();
      if (!isFinite(state.k) || state.k <= 0) state.k = state.fitK;
      var m = measure();
      var cx = m.w / 2, cy = m.h / 2;
      var nk = Math.max(state.fitK * 0.25, Math.min(state.fitK * 8, state.k * factor));
      // Keep the centre fixed.
      state.tx = cx - (cx - state.tx) * (nk / state.k);
      state.ty = cy - (cy - state.ty) * (nk / state.k);
      state.k = nk;
      clampPan();
      render();
    }

    function resetView() { clearRestore(); fit(); }

    /* ----- Stage F — draw-tool ghost preview ----- */
    // The ghost lives INSIDE the viewport group (model coordinates,
    // so it tracks pan/zoom) and is drawn/removed directly — never
    // through a full re-render, or aiming would flicker.
    function ghostGroup() {
      var vp = svgEl.querySelector ? svgEl.querySelector('.pv-viewport') : null;
      if (!vp) return null;
      var g = null;
      try { g = vp.querySelector ? vp.querySelector('.pv-ghost') : null; } catch (err) { g = null; }
      if (!g) {
        g = document.createElementNS ? document.createElementNS('http://www.w3.org/2000/svg', 'g') : document.createElement('g');
        g.setAttribute('class', 'pv-ghost');
        vp.appendChild(g);
      }
      return g;
    }
    function setGhost(gh) {
      state.ghost = gh;
      var g = ghostGroup();
      if (!g) return;
      if (!gh) { g.innerHTML = ''; return; }
      if (gh.kind === 'column') {
        var box = colBox({ size: (state.opts && state.opts.colSize) || [225, 225] });
        g.innerHTML = '<rect x="' + fmt(gh.x - box.w / 2, 3) + '" y="' + fmt(gh.y - box.h / 2, 3) + '" width="' + fmt(box.w, 3) + '" height="' + fmt(box.h, 3) + '" fill="none" stroke="' + BLUE + '" stroke-width="0.05" stroke-dasharray="0.12 0.08"/>' +
          '<text x="' + fmt(gh.x, 2) + '" y="' + fmt(gh.y - box.h / 2 - 0.12, 3) + '" font-size="0.3" font-weight="600" fill="' + BLUE + '" text-anchor="middle">new column</text>';
      } else {
        g.innerHTML = '<line x1="' + fmt(gh.x1, 2) + '" y1="' + fmt(gh.y1, 2) + '" x2="' + fmt(gh.x2, 2) + '" y2="' + fmt(gh.y2, 2) + '" stroke="' + BLUE + '" stroke-width="0.07" stroke-dasharray="0.18 0.12"/>';
      }
    }
    function clearGhost() {
      state.ghost = null;
      var vp = svgEl.querySelector ? svgEl.querySelector('.pv-viewport') : null;
      if (!vp) return;
      var g = null;
      try { g = vp.querySelector ? vp.querySelector('.pv-ghost') : null; } catch (err) { g = null; }
      if (g && g.parentNode) g.parentNode.removeChild(g);
    }
    // Complete a wall: axis-aligned (the longer axis wins), at
    // least 0.5 m long. A shorter wall is not placed — the caller
    // hears about it through onDrawInvalid, never silently.
    function finishWall(end) {
      var st = state.wallStart;
      state.wallStart = null;
      state.wallDragged = false;
      state.wallEnd = null;
      clearGhost();
      if (!st || !end) return;
      var dx = end.x - st.x, dy = end.y - st.y;
      var x1, y1, x2, y2;
      if (Math.abs(dx) >= Math.abs(dy)) { x1 = st.x; y1 = st.y; x2 = end.x; y2 = st.y; }
      else { x1 = st.x; y1 = st.y; x2 = st.x; y2 = end.y; }
      if (Math.hypot(x2 - x1, y2 - y1) < 0.5) {
        if (opts.onDrawInvalid) opts.onDrawInvalid('wall-too-short');
        return;
      }
      if (opts.onDrawWall) { var mw = toModelPt({ x: x1, y: y1 }); var mw2 = toModelPt({ x: x2, y: y2 }); opts.onDrawWall(mw.x, mw.y, mw2.x, mw2.y); }
    }
    function applyDrawTool(tool) {
      var t = (tool === 'pan' || tool === 'wall' || tool === 'column') ? tool : 'select';
      state.drawTool = t;
      state.addMode = t === 'column';
      state.wallStart = null;
      state.wallDragged = false;
      state.wallEnd = null;
      clearGhost();
    }

    /* ----- pointer handling: pan, column drag, add click ----- */
    // toMetres returns INTERNAL (flipped render) coordinates —
    // the snap, the drag and the ghosts all run in the render
    // frame. Every value that LEAVES the renderer through a
    // callback (onCursorMove, onColumnDragEnd, onDrawColumn,
    // onDrawWall, onAddClick) is converted back to MODEL
    // coordinates with toModelPt at the call site, so the caller
    // never sees a flipped y.
    function toMetres(e) {
      var r = svgEl.getBoundingClientRect();
      // A corrupt scale falls back to 40 px/m, so the cursor and
      // drag coordinates can never go Infinity / NaN.
      var k = (isFinite(state.k) && state.k > 0) ? state.k : 40;
      return { x: (e.clientX - r.left - state.tx) / k, y: (e.clientY - r.top - state.ty) / k };
    }

    function findCol(id) {
      return (state.layout.columns || []).find(function (c) { return c.id === id; }) || null;
    }

    function findBeam(id) {
      return (state.layout.beams || []).find(function (b) { return b.id === id; }) || null;
    }

    // The caller's own (model, unflipped) column/beam for a tap
    // or a drag: the callbacks hand the caller its own objects
    // back, never the flipped render copies (same id, size and
    // status — only the y differs, and the caller must see the
    // model y).
    function findModelCol(id) {
      return (state.modelLayout.columns || []).find(function (c) { return c.id === id; }) || null;
    }

    function findModelBeam(id) {
      return (state.modelLayout.beams || []).find(function (b) { return b.id === id; }) || null;
    }

    // Fix round (defect 5, 1 Jan 2027) — GEOMETRIC picking: the
    // member under the cursor, from its coordinates, never from
    // e.target. ROOT CAUSE of "every click shows a column": the
    // old picking read the topmost SVG element under the pointer,
    // and the 44 px hit areas blanketed the plan at fit zoom — a
    // 44 px column rect is ~3.5 m on a phone (hit = 44/k), beams
    // and walls carry 44 px hit strokes, and columns paint last —
    // so any tap near a joint read as a column, and no tap could
    // ever reach a room polygon (every point of a 3.5 m room is
    // within 1.75 m of a wall or beam). The pick below measures
    // the tap point against each member's TRUE shape instead:
    //   - column: distance to the true 225 mm rect (0 inside);
    //   - beam: distance to the centreline less the half-width
    //     (0 on the beam's true section);
    //   - stair: distance to a flight bbox or its landing rect;
    //   - wall: distance to the wall line less the half-thickness
    //     (150 mm blockwork — drawing walls carry no thickness);
    //   - room (slab): containment — the room the point sits in.
    //     It ranks BETWEEN the two member tiers (Worker 12, G1,
    //     1 Jan 2027 — see pickMemberAt): a tap inside a room but
    //     only NEAR a member is a room tap, not a member tap.
    // The winner is decided in three tiers:
    //   1. inside a member's TRUE shape (distance 0 after the
    //      half-size) — the member the cursor is actually on;
    //   2. inside a room polygon — the slab;
    //   3. within PICK_CAP_PX (8 px) of a member but in no room —
    //      the nearest member, so a tap just outside the building
    //      still lands on the edge beam / wall it aims at.
    // Exact ties resolve by specificity — column, beam, stair,
    // wall — so a tap on a beam that runs along a wall reads as
    // the beam, and a tap on the joint reads as the column. All
    // in INTERNAL (flipped) coordinates: the same space
    // toMetres returns and the rendered layout/floor live in, so
    // the Y-flip cannot move the pick. Returns
    // {kind:'column',col} | {kind:'beam',beam} |
    // {kind:'stair',idx} | {kind:'wall',idx} | {kind:'room',idx}
    // | null (background).
    var PICK_CAP_PX = 8;
    function pickMemberAt(mx, my) {
      var k = (isFinite(state.k) && state.k > 0) ? state.k : 40;
      var cap = PICK_CAP_PX / k; // the 8 px cap, in metres
      var floor = state.floor || {};
      var layout = state.layout || {};
      var PRIOR = { column: 0, beam: 1, stair: 2, wall: 3 };
      var bestTrue = null, bestNear = null;
      function pickBest(best, kind, d, val) {
        if (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) <= 1e-9 && PRIOR[kind] < PRIOR[best.kind])) return { kind: kind, d: d, val: val };
        return best;
      }
      function consider(kind, d, val) {
        if (d == null || !isFinite(d)) return;
        // Tier 1 — the tap is ON the member's true shape.
        if (d <= 0) bestTrue = pickBest(bestTrue, kind, d, val);
        // Tier 3 — the tap is NEAR the member (within the cap).
        if (d <= cap) bestNear = pickBest(bestNear, kind, d, val);
      }
      (layout.columns || []).forEach(function (c) {
        if (!num2(c.x) || !num2(c.y)) return;
        var box = colBox(c);
        consider('column', distToRect(mx, my, c.x - box.w / 2, c.y - box.h / 2, c.x + box.w / 2, c.y + box.h / 2), c);
      });
      (layout.beams || []).forEach(function (b) {
        if (!num2(b.x1) || !num2(b.y1) || !num2(b.x2) || !num2(b.y2)) return;
        var halfW = ((b.size && num2(b.size[0]) ? b.size[0] : 225) / 1000) / 2;
        var r = distToSegment(mx, my, b.x1, b.y1, b.x2, b.y2);
        consider('beam', Math.max(0, r.d - halfW), b);
      });
      var flights = floor.stairs || [];
      var byStair = {};
      flights.forEach(function (f, fi) {
        if (!num2(f.x0) || !num2(f.y0) || !num2(f.x1) || !num2(f.y1)) return;
        consider('stair', distToRect(mx, my, f.x0, f.y0, f.x1, f.y1), fi);
        var gk = String(f.stairId != null ? f.stairId : 0);
        (byStair[gk] = byStair[gk] || []).push(f);
      });
      Object.keys(byStair).forEach(function (gk) {
        var land = stairLandingRect(byStair[gk]);
        if (!land) return;
        consider('stair', distToRect(mx, my, land.x0, land.y0, land.x1, land.y1), flights.indexOf(byStair[gk][0]));
      });
      (floor.walls || []).forEach(function (w, wi) {
        if (!num2(w.x1) || !num2(w.y1) || !num2(w.x2) || !num2(w.y2)) return;
        var r = distToSegment(mx, my, w.x1, w.y1, w.x2, w.y2);
        consider('wall', Math.max(0, r.d - 0.075), wi);
      });
      function asPick(best) {
        if (best.kind === 'column') return { kind: 'column', col: best.val };
        if (best.kind === 'beam') return { kind: 'beam', beam: best.val };
        if (best.kind === 'stair') return { kind: 'stair', idx: best.val };
        return { kind: 'wall', idx: best.val };
      }
      // Tier 1 — the tap is on a member's true shape.
      if (bestTrue) return asPick(bestTrue);
      // Tier 2 — the tap is inside a room (the slab), even when
      // a beam / wall runs nearby: the old code only consulted
      // the room after the near-member sweep, so the 8 px cap
      // (0.25 m at fit, 0.70 m at 41% zoom) stole every room
      // centre within that band of a beam — on the flagship that
      // made whole narrow rooms unpickable and, at the 41% zoom
      // of the live 1 Jan 14:42 re-check, a click at the centre
      // of upper-floor room 11 picked Beam B17 (0.587 m from
      // B17's section, inside the 0.704 m cap). A tap that is
      // not on the beam is a room tap.
      var roomIdx = -1;
      (floor.rooms || []).forEach(function (r, ri) {
        if (roomIdx !== -1) return;
        var poly = r.polygon || [];
        if (poly.length >= 3 && pointInPoly(mx, my, poly)) roomIdx = ri;
      });
      if (roomIdx !== -1) return { kind: 'room', idx: roomIdx };
      // Tier 3 — near a member but in no room: the nearest one.
      if (bestNear) return asPick(bestNear);
      return null;
    }
    // A tap on a discontinued ghost column is a dead tap (no pan,
    // no pick), as before — the ghost is not a member of this floor.
    function isGhostAt(mx, my) {
      var k = (isFinite(state.k) && state.k > 0) ? state.k : 40;
      var cap = PICK_CAP_PX / k;
      var hitGhost = false;
      (state.layout.ghosts || []).forEach(function (g) {
        if (hitGhost || !num2(g.x) || !num2(g.y)) return;
        var box = colBox(g);
        if (distToRect(mx, my, g.x - box.w / 2, g.y - box.h / 2, g.x + box.w / 2, g.y + box.h / 2) <= cap) hitGhost = true;
      });
      return hitGhost;
    }

    // Fix round (middle-mouse pan) — the pan update, absolute from
    // the press point, shared by pointermove and the mousemove
    // backup below. Absolute (not incremental) so a move delivered
    // as both pointermove and mousemove computes the same offset
    // and can never double-apply. applyTransform clamps (defect
    // 10), so the middle-button drag is clamped too.
    function panTo(e) {
      if (!state.pan) return;
      var dx = e.clientX - state.pan.x, dy = e.clientY - state.pan.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) state.pan.moved = true;
      state.tx = state.pan.tx + dx;
      state.ty = state.pan.ty + dy;
      applyTransform();
    }

    if (interactive) {
      on(svgEl, 'pointerdown', function (e) {
        // Stage 3 Item 1 — two-pointer pinch: the second pointer
        // down starts a pinch (the drag/pan in progress is cancelled,
        // so a pinch never fires a tap or drags a column). The
        // anchor is the midpoint between the two pointers, in svg
        // pixels; the model point under it stays put (see
        // pointermove). A pointer without an id cannot pinch (the
        // stub's synthetic events carry none — single-pointer only).
        if (e.pointerId != null) {
          state.pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
          if (Object.keys(state.pointers).length === 2) {
            var pIds = Object.keys(state.pointers);
            var pa0 = state.pointers[pIds[0]], pb0 = state.pointers[pIds[1]];
            var r0 = svgEl.getBoundingClientRect();
            state.drag = null; state.pan = null; state.roomTap = null; state.beamTap = null; state.wallTap = null; state.stairTap = null;
            state.pinch = {
              d0: Math.hypot(pa0.x - pb0.x, pa0.y - pb0.y) || 1,
              k0: state.k,
              ax: (pa0.x + pb0.x) / 2 - (r0.left || 0),
              ay: (pa0.y + pb0.y) / 2 - (r0.top || 0),
              tx0: state.tx, ty0: state.ty
            };
            if (e.preventDefault) e.preventDefault();
            return;
          }
        }
        // Stage 3 Item 1 — middle-mouse drag pans (AutoCAD /
        // Prota): it starts a pan whatever the tool, even over a
        // column, and never selects or drags one. preventDefault
        // stops the browser's middle-click autoscroll.
        if (e.pointerType === 'mouse' && e.button === 1) {
          state.pan = { x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, moved: false };
          try { svgEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
          if (e.preventDefault) e.preventDefault();
          return;
        }
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        // Stage F — draw tools + pan mode. In a draw tool the
        // pointer never starts a column drag or a pan: a tap places
        // (column) or sets/completes an end (wall). In pan mode the
        // pointer always pans, even over a column.
        if (state.drawTool === 'column') {
          var cm0 = toMetres(e);
          var cs0 = snapDrawPoint(state.floor, cm0.x, cm0.y);
          var cm0m = toModelPt(cs0);
          if (opts.onDrawColumn) opts.onDrawColumn(cm0m.x, cm0m.y);
          else if (opts.onAddClick) opts.onAddClick(cm0m.x, cm0m.y);
          e.preventDefault();
          return;
        }
        if (state.drawTool === 'wall') {
          var wm0 = toMetres(e);
          var ws0 = snapDrawPoint(state.floor, wm0.x, wm0.y);
          if (!state.wallStart) {
            state.wallStart = ws0;
            state.wallDragged = false;
            setGhost({ kind: 'wall', x1: ws0.x, y1: ws0.y, x2: ws0.x, y2: ws0.y });
            if (opts.onDrawStart) opts.onDrawStart('wall');
          } else {
            finishWall(ws0);
          }
          e.preventDefault();
          return;
        }
        if (state.drawTool === 'pan') {
          state.pan = { x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, moved: false };
          try { svgEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
          return;
        }
        // Fix round (defect 5, 1 Jan 2027) — GEOMETRIC picking.
        // The tap is resolved from its coordinates (pickMemberAt),
        // never from e.target: the old DOM picking read the
        // topmost element under the pointer, and the 44 px hit
        // areas blanketed the plan at fit zoom — so any tap near
        // a joint read as a column and no tap could ever reach a
        // room. The pick is the member whose TRUE shape the point
        // is on / nearest to, so a tap opens the member actually
        // under the cursor, of the correct type.
        var pickM = toMetres(e);
        var pick = pickMemberAt(pickM.x, pickM.y);
        if (pick && pick.kind === 'column') {
          var col = findCol(pick.col.id);
          if (!col) return;
          var colEl = null;
          try { colEl = svgEl.querySelector('[data-col-id="' + col.id + '"]'); } catch (err) { colEl = null; }
          if (!colEl) return;
          state.drag = { col: col, modelCol: findModelCol(col.id) || col, el: colEl, startX: pickM.x, startY: pickM.y, origX: col.x, origY: col.y, moved: false, snap: null };
          try { svgEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
          e.preventDefault();
          return;
        }
        // Ghosts are not draggable / selectable — a tap on one is
        // a dead tap (no pan, no pick), as before.
        if (isGhostAt(pickM.x, pickM.y)) return;
        // The tap is recorded for pointerup; the pan still starts
        // — a drag pans as usual and the tap only fires when the
        // pointer never moved. The pick already resolved the
        // winner, so at most one tap is ever recorded.
        state.beamTap = null;
        state.wallTap = null;
        state.stairTap = null;
        state.roomTap = null;
        if (pick && pick.kind === 'beam' && opts.onBeamClick) {
          var bm = findBeam(pick.beam.id);
          if (bm) state.beamTap = { beam: bm };
        } else if (pick && pick.kind === 'wall' && opts.onWallClick) {
          state.wallTap = { idx: pick.idx };
        } else if (pick && pick.kind === 'stair' && opts.onStairClick) {
          state.stairTap = { idx: pick.idx };
        } else if (pick && pick.kind === 'room' && opts.onRoomClick) {
          state.roomTap = { idx: pick.idx };
        }
        state.pan = { x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, moved: false };
        try { svgEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      });

      on(svgEl, 'pointermove', function (e) {
        // Workbench status bar (Stage A): report the pointer in
        // model metres so the cursor X/Y can go live. Read-only —
        // it never changes the pan/drag behaviour below.
        if (opts.onCursorMove) {
          try { opts.onCursorMove(toModelPt(toMetres(e))); } catch (err) { /* reporting only */ }
        }
        // Stage 3 Item 1 — pinch zoom: the scale follows the
        // finger distance from the pinch start, anchored on the
        // midpoint, clamped 0.25×–8× the fitted scale. The viewport
        // transform updates live (no full re-render per move); the
        // view is reported when the pinch ends (pointerup).
        if (e.pointerId != null && state.pointers[e.pointerId]) state.pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (state.pinch && Object.keys(state.pointers).length === 2) {
          var pIds = Object.keys(state.pointers);
          var pa = state.pointers[pIds[0]], pb = state.pointers[pIds[1]];
          var pd = Math.hypot(pa.x - pb.x, pa.y - pb.y);
          if (pd > 0 && state.pinch.d0 > 0) {
            fitKGuard();
            var nk = Math.max(state.fitK * 0.25, Math.min(state.fitK * 8, state.pinch.k0 * pd / state.pinch.d0));
            state.tx = state.pinch.ax - (state.pinch.ax - state.pinch.tx0) * (nk / state.pinch.k0);
            state.ty = state.pinch.ay - (state.pinch.ay - state.pinch.ty0) * (nk / state.pinch.k0);
            state.k = nk;
            applyTransform();
          }
          return;
        }
        if (state.drag) {
          var m = toMetres(e);
          var snap = snapPoint(state.floor, m.x, m.y);
          state.drag.snap = snap;
          if (Math.hypot(m.x - state.drag.startX, m.y - state.drag.startY) > 0.05) state.drag.moved = true;
          state.drag.el.setAttribute('transform', 'translate(' + fmt(snap.x, 2) + ',' + fmt(snap.y, 2) + ')');
          return;
        }
        // Stage F — ghost preview while aiming a draw tool. The
        // column ghost follows the pointer; the wall ghost runs
        // from the first end to the snapped pointer.
        if (state.drawTool === 'column') {
          var cm = toMetres(e);
          var cs = snapDrawPoint(state.floor, cm.x, cm.y);
          setGhost({ kind: 'column', x: cs.x, y: cs.y });
        } else if (state.drawTool === 'wall' && state.wallStart) {
          var wm = toMetres(e);
          var ws = snapDrawPoint(state.floor, wm.x, wm.y);
          if (Math.hypot(ws.x - state.wallStart.x, ws.y - state.wallStart.y) > 0.15) state.wallDragged = true;
          state.wallEnd = ws;
          setGhost({ kind: 'wall', x1: state.wallStart.x, y1: state.wallStart.y, x2: ws.x, y2: ws.y });
        }
        panTo(e);
      });

      on(svgEl, 'pointerup', function (e) {
        // Stage 3 Item 1 — a pinch ends here: the last writer is
        // the finished zoom, so clear any pending restore and
        // report the view (the zoom % follows). A pinch never fires
        // a tap, a column drag or a background click.
        var wasPinch = !!state.pinch;
        if (e.pointerId != null) delete state.pointers[e.pointerId];
        if (state.pinch && Object.keys(state.pointers).length < 2) {
          state.pinch = null;
          clearRestore(); reportView();
        }
        if (wasPinch) { state.drag = null; state.pan = null; state.roomTap = null; state.beamTap = null; state.wallTap = null; state.stairTap = null; return; }
        if (state.drag) {
          var d = state.drag;
          state.drag = null;
          if (d.moved && d.snap) {
            var nw = nearestWall(state.floor, d.snap.x, d.snap.y);
            var offWall = !nw || nw.d > 0.05;
            // The snapped point and the column go to the caller in
            // MODEL coordinates — a flipped y here would write a
            // mirrored column into the project overrides.
            var dm = toModelPt(d.snap);
            if (opts.onColumnDragEnd) opts.onColumnDragEnd(d.modelCol || d.col, dm.x, dm.y, offWall);
          } else if (opts.onColumnClick) {
            // Stage 3 Item 2 — the click point travels with the
            // tap, so the caller can anchor the member pop-up
            // beside the member that was clicked.
            opts.onColumnClick(d.modelCol || d.col, { x: e.clientX, y: e.clientY });
          }
          return;
        }
        // Stage F — a wall DRAG completes on pointerup; a tap-tap
        // wall completes on the second pointerdown instead (above),
        // so a plain tap only sets the first end.
        if (state.drawTool === 'wall' && state.wallStart && state.wallDragged) {
          var we = state.wallEnd || snapDrawPoint(state.floor, toMetres(e).x, toMetres(e).y);
          finishWall(we);
          return;
        }
        if (state.pan) {
          var wasPan = state.pan.moved;
          state.pan = null;
          // Stage H — a finished pan is a view change: clear any
          // pending restore and report the view, or the next
          // re-render would snap back to the pre-pan view.
          if (wasPan) { clearRestore(); reportView(); }
          if (!wasPan) {
            var m = toMetres(e);
            if (state.addMode && opts.onAddClick) {
              var snap = snapPoint(state.floor, m.x, m.y);
              var sm = toModelPt(snap);
              opts.onAddClick(sm.x, sm.y);
            } else if (state.beamTap && opts.onBeamClick) {
              // Beam wins over the room underneath it (a beam runs
              // along a wall / across a room); column already won
              // above by returning early from pointerdown.
              var bt = state.beamTap;
              state.beamTap = null;
              state.roomTap = null;
              state.wallTap = null;
              state.stairTap = null;
              opts.onBeamClick(findModelBeam(bt.beam.id) || bt.beam, { x: e.clientX, y: e.clientY });
            } else if (state.wallTap && opts.onWallClick) {
              // Stage 3 Item 2 — wall wins over the room / stair
              // underneath it (a wall runs along a room edge); a
              // beam already won above.
              var wt = state.wallTap;
              state.wallTap = null;
              state.roomTap = null;
              state.stairTap = null;
              opts.onWallClick(wt.idx, { x: e.clientX, y: e.clientY });
            } else if (state.stairTap && opts.onStairClick) {
              // Stage 3 Item 2 — a stair flight wins over the room
              // underneath it; a beam / wall already won above.
              var st = state.stairTap;
              state.stairTap = null;
              state.roomTap = null;
              opts.onStairClick(st.idx, { x: e.clientX, y: e.clientY });
            } else if (state.roomTap && opts.onRoomClick) {
              var rt = state.roomTap;
              state.roomTap = null;
              opts.onRoomClick(rt.idx, { x: e.clientX, y: e.clientY });
            } else if (opts.onBackgroundClick) {
              opts.onBackgroundClick();
            }
          }
          state.roomTap = null;
          state.beamTap = null;
          state.wallTap = null;
          state.stairTap = null;
        }
      });

      on(svgEl, 'pointercancel', function (e) {
        if (e && e.pointerId != null) delete state.pointers[e.pointerId];
        state.drag = null; state.pan = null; state.roomTap = null; state.beamTap = null; state.wallTap = null; state.stairTap = null; state.pinch = null;
      });

      // Fix round (middle-mouse pan, Prota parity) — the middle
      // button is handled on the mouse events themselves. Canceling
      // pointerdown does not reliably stop Chrome's middle-click
      // autoscroll: the autoscroll is the default action of the
      // compatibility mousedown, so when it starts the sheet scrolls
      // (or the drag is swallowed) and the plan never pans — which
      // is what the owner reported live, even though the pointerdown
      // path above is correct. So mousedown (button 1) prevents the
      // default (no autoscroll) and starts the pan whatever the
      // tool, mousemove drives it while the middle button is held
      // (bit 4 of buttons), and mouseup ends it. A mousedown for
      // the same press simply re-starts the pan pointerdown already
      // started, with identical values; pointerup normally ends it
      // first, so mouseup is a backup. Left-drag pan and wheel-roll
      // zoom are NOT changed here — both were confirmed working
      // live (1 Jan 2027 07:11–07:15 WAT).
      on(svgEl, 'mousedown', function (e) {
        if (e.button !== 1) return;
        if (e.preventDefault) e.preventDefault();
        state.pan = { x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, moved: false };
      });
      on(svgEl, 'mousemove', function (e) {
        if (!state.pan || !((e.buttons || 0) & 4)) return;
        panTo(e);
      });
      on(svgEl, 'mouseup', function (e) {
        if (e.button !== 1 || !state.pan) return;
        var wasPan = state.pan.moved;
        state.pan = null;
        if (wasPan) { clearRestore(); reportView(); }
      });

      // Stage 3 Item 1 — wheel zoom, centred on the cursor: the
      // model point under the pointer stays put (zoomAt), like
      // Prota. { passive: false } so preventDefault can stop the
      // page scrolling under the drawing. Works in every draw tool.
      on(svgEl, 'wheel', function (e) {
        if (e.preventDefault) e.preventDefault();
        var r = svgEl.getBoundingClientRect();
        var cx = (e.clientX != null ? e.clientX : 0) - (r.left || 0);
        var cy = (e.clientY != null ? e.clientY : 0) - (r.top || 0);
        zoomAt(cx, cy, (e.deltaY || 0) < 0 ? 1.12 : 1 / 1.12);
      }, { passive: false });
    }

    function destroy() {
      // Worker 14 follow-up, 1 Jan 2027 (M6) — disconnect the
      // thumbnail resize observer, so a later resize cannot touch
      // a dead render (and a storey-switch re-render, which
      // destroys the old state first, leaves no stale observer).
      if (state.planRO && state.planRO.disconnect) { try { state.planRO.disconnect(); } catch (err) { /* already gone */ } }
      state.listeners.forEach(function (l) {
        try { l[0].removeEventListener(l[1], l[2], l[3]); } catch (err) { /* already gone */ }
      });
      state.listeners = [];
      if (state.toolbarEl && state.toolbarEl.parentNode) state.toolbarEl.parentNode.removeChild(state.toolbarEl);
      if (state.legendEl && state.legendEl.parentNode) state.legendEl.parentNode.removeChild(state.legendEl);
      if (svgEl._a2sPlan === state) delete svgEl._a2sPlan;
      svgEl.innerHTML = '';
    }

    // First paint: measure after layout settles so clientWidth is real.
    fit();
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(function () { if (svgEl._a2sPlan === state) fit(); });
    }

    // Worker 14 follow-up, 1 Jan 2027 (M6) — a read-only thumbnail
    // (the landing preview, the dashboard card) has no host resize
    // path: the editor's plan gets a ResizeObserver -> setHeight
    // from its host (views-app.js) and the 3D frame has its own
    // resize listener, but a thumbnail's fit was computed once at
    // first paint and never revisited, so narrowing the viewport
    // after load left the plan fitted for the old width (live:
    // loaded at a ~687 px card, narrowed to 629 px — the padded
    // right edge sat 18.9 px past the viewport and the ruler "30"
    // label off-screen; narrowed to 390 px it was 257.9 px past).
    // The observer re-runs the same fit() (fresh fit, then render)
    // whenever the svg's box changes, for ANY project and ANY size.
    // Interactive renders are excluded: the editor owns its resize
    // through setHeight and its restore-view logic, and this must
    // not fight it. ResizeObserver is best-effort; destroy()
    // disconnects it.
    if (!interactive && typeof ResizeObserver !== 'undefined') {
      try {
        state.planRO = new ResizeObserver(function () { if (svgEl._a2sPlan === state) fit(); });
        state.planRO.observe(svgEl);
      } catch (e) { /* ResizeObserver is best-effort */ }
    }

    return {
      setLayout: function (lay, fl) {
        // The new floor/layout arrive in MODEL coordinates and
        // are flipped at the entry, like the initial render —
        // the internal state is always the flipped render copy,
        // and the model copies are kept for the callbacks.
        if (fl) { state.floor = flipFloor(fl); state.modelFloor = fl; }
        if (lay) { state.layout = flipLayout(lay); state.modelLayout = lay; }
        state.wallStart = null;
        state.wallDragged = false;
        state.wallEnd = null;
        clearGhost();
        // The overlay's ghost storeys are unchanged by a
        // same-floor layout refresh, but the highlight depends on
        // the current floor's columns, so it is recomputed.
        state.overlayHi = overlayHighlights(state.overlay, state.layout.columns);
        render();
      },
      // Storey overlay (J1): replace the overlay (null turns it
      // off) and re-render. The caller passes model coordinates;
      // the flip runs at the entry, like renderPlan's opts.
      setOverlay: function (overlay) {
        state.overlay = flipOverlay(overlay);
        state.overlayHi = overlayHighlights(state.overlay, state.layout.columns);
        render();
      },
      getOverlayHighlights: function () {
        // Model coordinates (like every value that leaves the
        // renderer): the internal highlight runs in flipped
        // render coordinates, so the y is negated back here.
        return (state.overlayHi || []).map(function (h) { return { id: h.id, x: h.x, y: -h.y, overBeam: !!h.overBeam }; });
      },
      setSelected: function (id) { state.selectedId = id; render(); },
      setSelectedBeam: function (id) { state.selectedBeamId = id; render(); },
      setLayers: function (layers) {
        var next = layerState(layers);
        var refit = (next.dimensions !== state.layers.dimensions) || (next.gridlabels !== state.layers.gridlabels);
        state.layers = next;
        // Keep the toolbar buttons honest when the layers change
        // from outside the toolbar (keyboard shortcuts).
        if (state.toolbarEl && state.toolbarEl.querySelectorAll) {
          state.toolbarEl.querySelectorAll('[data-layer]').forEach(function (b) {
            var k = b.getAttribute('data-layer');
            if (k && state.layers[k] != null) b.setAttribute('aria-pressed', state.layers[k] ? 'true' : 'false');
          });
        }
        if (refit) { clearRestore(); fit(); } else render();
      },
      setHighlightNew: function (b) { state.highlightNew = !!b; render(); },
      setAddMode: function (b) { applyDrawTool(b ? 'column' : 'select'); },
      setDrawTool: function (tool) { applyDrawTool(tool); },
      getDrawTool: function () { return state.drawTool; },
      setGrid: function (b) { state.showGrid = !!b; render(); },
      getView: function () { return { k: state.k, tx: state.tx, ty: state.ty, fitK: state.fitK }; },
      getOrigin: function () { return state.origin ? { x: state.origin.x, y: state.origin.y } : null; },
      zoomIn: function () { zoomBy(1.25); },
      zoomOut: function () { zoomBy(1 / 1.25); },
      zoomAt: zoomAt,
      zoomPct: function () { return Math.round((state.k / state.fitK) * 100); },
      reset: resetView,
      // Fix round (defect 2) — the exposed fit IS the user's Fit
      // (ribbon View → Fit, the corner control): it clears any
      // saved view first, so Fit always means a fresh fit, never a
      // restore of the panned view. The internal fit() keeps the
      // saved view for first paint and resize (setHeight).
      fit: resetView,
      // Fix round (defect 2) — size the svg to the real worksheet.
      setHeight: setHeight,
      destroy: destroy
    };
  }

  A2S.planview = {
    renderPlan: renderPlan,
    snapPoint: snapPoint,
    snapDrawPoint: snapDrawPoint,
    gridLetter: gridLetter,
    // Worker 3 follow-up, 1 Jan 2027 (E2) — the bubble-stagger
    // rule, exported so the harness can check it directly.
    gridStagger: gridStagger,
    GRID_STAGGER_GAP: GRID_STAGGER_GAP,
    GRID_STAGGER_OFF: GRID_STAGGER_OFF,
    // Storey overlay (J1): the alignment tolerance (m), the
    // beam-below tolerance (m), the per-storey ghost colours and
    // the pure misalignment check — exported so the harness (and
    // the editor) can use the same numbers as the renderer.
    OVERLAY_ALIGN_TOL: OVERLAY_ALIGN_TOL,
    OVERLAY_BEAM_TOL: OVERLAY_BEAM_TOL,
    // Worker 9 follow-up, 1 Jan 2027 (J1) — the "!" badge size in
    // screen px (diameter / glyph height); the renderer divides by
    // the live scale so the badge stays this big at any zoom/width.
    OVERLAY_HI_BADGE_PX: OVERLAY_HI_BADGE_PX,
    OVERLAY_HI_FONT_PX: OVERLAY_HI_FONT_PX,
    overlayColorFor: overlayColorFor,
    overlayMisaligned: overlayMisaligned,
    STATUS_LABELS: {
      continuing: 'Continuing column',
      'new': 'New column — starts here',
      discontinued: 'Discontinued — stops below (ghost)'
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.planview;
})();
