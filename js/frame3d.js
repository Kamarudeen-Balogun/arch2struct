/* Arch2Struct MVP — isometric 3D frame renderer (SVG).
 *
 * renderFrame(el, project, layoutsByFloor, opts)
 *   el             : container element (a div). Toolbar, SVG, legend and
 *                    inspector are built inside it.
 *   project        : Project (storeys give level + height)
 *   layoutsByFloor : array (or map) of engine layouts, one per floor
 *   opts           : {
 *     height        (default 560)
 *     verifiedIds   — column ids already verified by the engineer
 *     failBeamIds   — beam ids (or 'floor:id') that FAIL the design:
 *                     drawn vermilion (#93000B), never colour alone — the
 *                     inspector / member list still names the failure
 *     failColumnIds — same, for columns
 *     onColumnClick(col, floorIdx)
 *     onBeamClick(beam, floorIdx) — a beam tapped in the frame
 *     onSlabClick({floorIdx, strip, x, y}, pt) — a slab tapped:
 *       strip is the slab strip index, (x, y) the tap's model
 *       point, so the route can resolve the room/panel
 *     onStairClick({floorIdx, flightIdx}, pt) — a stair tapped:
 *       flightIdx is the flight's index in floor.stairs
 *     onVerifyBeam(col, floorIdx)  — if omitted, the store is updated
 *                                    directly (overrides.verifiedNewColumns)
 *     onToast(msg)
 *   }
 * Modes: Isometric / Front / Side / Top (plan from above — the whole
 * layout at once). Wireframe toggle draws every member as an outline
 * (no back-face culling, no filled faces hiding the far side), so all
 * columns and beams are visible without rotating. Slabs toggle hides
 * the slab plates. Every slab plate is cut around the stairwell
 * opening, so the stair flights are visible through the slab in
 * Isometric and Top — a solid plate used to cover the stairwell and
 * hide the stairs entirely. Stairs toggle (on by default) hides or
 * shows the flights. Fit runs on every render (load and resize), so
 * the whole building fits the viewport on a 390px phone.
 * Defect 1 (1 Jan 2027): one member with a non-finite / missing /
 * non-numeric coordinate can never blank the model — bad faces are
 * excluded from the fit and skipped when drawn, and a non-finite
 * transform falls back to the default box (see num3/faceFinite in
 * render()). The bad member is skipped, never repositioned.
 * Defect 1 (3D click-to-inspect, 1 Jan 2027): the tap handler used
 * to read e.target.closest('[data-col-id]') — but pointer capture
 * retargets pointerup to the svg, so e.target is always the svg
 * and every tap fell through to onBackgroundClick. Taps now
 * resolve geometrically from their coordinates (pickAt) against
 * the screen polygons recorded at render time, for columns,
 * beams, slabs and stairs — the same correct-type principle as
 * the 2D plan's pickMemberAt — and the 28px hit lines are gone
 * (they blanketed nearby beams/slabs with the column). Footings
 * and roof truss members are NOT rendered in this view (separate
 * routes), so they have no tap here.
 * Returns a handle: { setLayouts, select, selectBeam, selectSlab,
 *   selectStair, setPreset, setWireframe, setSlabs, setStairs, fit,
 *   zoomBy, destroy }.
 *   (Stage 1: the canvas is always light drafting paper — the
 *   old lightPaper option / setLightPaper handle are gone.)
 *
 * Drag on the background rotates (azimuth / elevation); touch drag
 * rotates too, and a two-finger pinch zooms. Wheel zooms. Presets:
 * Isometric / Front / Side / Top. Zoom +/− with % readout and Reset.
 * Same colour code as the plan, with a legend + words, never colour alone.
 * "Verify beam below" for new columns: marks the column verified and
 * persists it via the store (or the opts callback) so the status updates
 * everywhere (plan, report, export).
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  var NAVY = '#0F172A';
  var BLUE = '#2563EB';
  var GREY = '#9CA3AF';
  var SLAB = '#E5E7EB';
  var SLAB_EDGE = '#CBD5E1';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmt(n, d) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    var p = Math.pow(10, d == null ? 2 : d);
    return String(Math.round(v * p) / p);
  }

  function normLayouts(layoutsByFloor) {
    if (!layoutsByFloor) return [];
    if (Array.isArray(layoutsByFloor)) return layoutsByFloor;
    if (Array.isArray(layoutsByFloor.layouts)) return layoutsByFloor.layouts;
    var out = [];
    Object.keys(layoutsByFloor).sort(function (a, b) { return Number(a) - Number(b); })
      .forEach(function (k) { out.push(layoutsByFloor[k]); });
    return out;
  }

  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('a2s-frame3d-style')) return;
    var s = document.createElement('style');
    s.id = 'a2s-frame3d-style';
    s.textContent =
      '.a2s-frame-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}' +
      '.a2s-frame-toolbar button{min-width:44px;min-height:44px;padding:6px 12px;border:1px solid #E4BEB9;border-radius:4px;background:#fff;color:#1E1B19;font:inherit;cursor:pointer}' +
      '.a2s-frame-toolbar button[aria-pressed="true"]{background:#93000B;color:#fff;border-color:#93000B}' +
      '.a2s-frame-toolbar .a2s-zoom-readout{min-width:52px;text-align:center;font-variant-numeric:tabular-nums}' +
      '.a2s-frame-svg{display:block;width:100%;background:#FFFFFF;border:1px solid #E4BEB9;border-radius:4px;touch-action:none}' +
      '.a2s-frame-svg .a2s-f3-col{cursor:pointer}' +
      '.a2s-inspector{margin-top:12px;border:1px solid #E4BEB9;border-radius:4px;background:#fff;padding:12px 16px}' +
      '.a2s-inspector h3{margin:0 0 8px;font-size:16px;color:#1E1B19}' +
      '.a2s-inspector dl{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:0 0 8px}' +
      '.a2s-inspector dt{color:#5B403D}' +
      '.a2s-inspector dd{margin:0;color:#1E1B19}' +
      '.a2s-inspector button{min-height:44px;padding:8px 16px;border-radius:4px;border:1px solid #93000B;background:#93000B;color:#fff;font:inherit;cursor:pointer}' +
      '.a2s-inspector button:disabled{opacity:.55;cursor:default}';
    document.head.appendChild(s);
  }

  function legendHTML() {
    return '<div class="a2s-legend" role="note" aria-label="Frame legend">' +
      '<span><i style="background:' + NAVY + '"></i>Continuing column</span>' +
      '<span><i style="background:' + BLUE + '"></i>New column — starts here</span>' +
      '<span><i style="background:#fff;border:2px dashed ' + GREY + '"></i>Discontinued — stops below (ghost)</span>' +
      '<span><i style="background:' + SLAB + ';border:1px solid ' + SLAB_EDGE + '"></i>Slab</span>' +
      '<span><i style="background:' + BLUE + '"></i>Stair flight</span>' +
      '<span><i style="background:#00497F;height:2px"></i>Beam</span>' +
      '<span><i style="background:#93000B"></i>Failing member (see Beams / Columns)</span>' +
      '<span><i style="background:#93000B;height:3px"></i>Origin (0, 0, 0) — X/Y/Z axes at the A/1 grid corner, the same reference point as the 2D plan</span>' +
      '</div>';
  }

  function renderFrame(el, project, layoutsByFloor, opts) {
    opts = opts || {};
    var height = opts.height || 560;
    injectStyle();

    if (el._a2sFrame && el._a2sFrame.destroy) el._a2sFrame.destroy();

    var state = {
      project: project,
      layouts: normLayouts(layoutsByFloor),
      theta: 45, phi: 35, mode: 'iso',
      zoom: 1, fitScale: 40, cx: 0, cy: 0,
      selected: null, // {col, floorIdx}
      selectedBeam: null, // {beam, floorIdx}
      selectedSlab: null, // {floorIdx, strip} — the slab strip tapped
      selectedStair: null, // {flightIdx, floorIdx} — the flight tapped
      pickFaces: [], // geometric picking: projected screen polygons
      pickCols: [], // projected column axes (proximity fallback)
      pickBeams: [], // projected beam centrelines (proximity fallback)
      verified: {},
      wireframe: false,
      showSlabs: true,
      showStairs: true, // stairs are visible by default
      failBeams: {},
      failCols: {},
      drag: null,
      listeners: []
    };
    (opts.failBeamIds || []).forEach(function (id) { state.failBeams[id] = true; });
    (opts.failColumnIds || []).forEach(function (id) { state.failCols[id] = true; });
    (opts.verifiedIds || []).forEach(function (id) { state.verified[id] = true; });
    if (project && project.overrides && Array.isArray(project.overrides.verifiedNewColumns)) {
      project.overrides.verifiedNewColumns.forEach(function (id) { state.verified[id] = true; });
    }
    el._a2sFrame = state;

    /* ----- DOM: toolbar (or nothing), svg, legend, inspector ----- */
    // Stitch (31 Dec): NO zoom controls on the CAD Editor at all —
    // zoom stays via keyboard (+/−), wheel and pinch only, with the
    // zoom % as text in the status bar. The app's frame view shows
    // the drawing and nothing else — presets, wireframe, slabs/stairs
    // and zoom live in the ribbon's View tab, so the app passes
    // toolbar:false and nothing is rendered above the drawing.
    // Direct renders keep the toolbar by default, so the component's
    // own tests still exercise it.
    el.innerHTML = '';
    var toolbar = null, readoutEl = null;
    var presetBtns = {};
    if (opts.toolbar !== false) {
      toolbar = document.createElement('div');
      toolbar.className = 'a2s-frame-toolbar';
      toolbar.setAttribute('role', 'toolbar');
      toolbar.setAttribute('aria-label', 'Frame view controls');
      toolbar.innerHTML =
      '<button type="button" data-preset="iso" aria-pressed="true">Isometric</button>' +
      '<button type="button" data-preset="front" aria-pressed="false">Front</button>' +
      '<button type="button" data-preset="side" aria-pressed="false">Side</button>' +
      '<button type="button" data-preset="top" aria-pressed="false">Top</button>' +
      '<button type="button" data-act="wireframe" aria-pressed="false">Wireframe</button>' +
      '<button type="button" data-act="slabs" aria-pressed="true">Slabs</button>' +
      '<button type="button" data-act="stairs" aria-pressed="true">Stairs</button>' +
      '<button type="button" data-act="zoom-out" aria-label="Zoom out">&minus;</button>' +
      '<span class="a2s-zoom-readout" aria-live="polite">100%</span>' +
      '<button type="button" data-act="zoom-in" aria-label="Zoom in">+</button>' +
      '<button type="button" data-act="reset">Reset</button>';
      readoutEl = toolbar.querySelector('.a2s-zoom-readout');
      toolbar.querySelectorAll('[data-preset]').forEach(function (b) { presetBtns[b.getAttribute('data-preset')] = b; });
    }
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'a2s-frame-svg');
    svg.setAttribute('height', String(height));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Isometric 3D structural frame');
    svg.style.height = height + 'px';
    var legendWrap = document.createElement('div');
    legendWrap.innerHTML = legendHTML();
    var inspector = document.createElement('div');
    inspector.className = 'a2s-inspector';
    inspector.setAttribute('aria-live', 'polite');
    if (toolbar) el.appendChild(toolbar);
    el.appendChild(svg);
    el.appendChild(legendWrap.firstChild);
    el.appendChild(inspector);

    function on(target, type, fn, options) {
      target.addEventListener(type, fn, options);
      state.listeners.push([target, type, fn, options]);
    }

    /* ----- projection ----- */
    function viewDir() {
      if (state.mode === 'front') return [0, 1, 0];
      if (state.mode === 'side') return [1, 0, 0];
      if (state.mode === 'top') return [0, 0, 1];
      var th = state.theta * Math.PI / 180;
      return [Math.sin(th), Math.cos(th), 0];
    }

    function project3(x, y, z) {
      if (state.mode === 'front') return [x, -z];
      if (state.mode === 'side') return [y, -z];
      // Top: plan from above, same orientation as the 2D plan
      // (+y down the page), so the whole layout reads at once.
      if (state.mode === 'top') return [x, y];
      var th = state.theta * Math.PI / 180;
      var ph = state.phi * Math.PI / 180;
      var xr = x * Math.cos(th) - y * Math.sin(th);
      var yr = x * Math.sin(th) + y * Math.cos(th);
      return [xr, yr * Math.sin(ph) - z * Math.cos(ph)];
    }

    /* ----- model: boxes -> faces ----- */
    // A box is 8 corners; faces are quads with an outward normal.
    function boxFaces(corners, kind, meta, ghost) {
      // corners order: 0:(x0,y0,z0) 1:(x1,y0,z0) 2:(x1,y1,z0) 3:(x0,y1,z0)
      //               4:(x0,y0,z1) 5:(x1,y0,z1) 6:(x1,y1,z1) 7:(x0,y1,z1)
      var faces = [
        { pts: [4, 5, 6, 7], n: [0, 0, 1] },   // top
        { pts: [0, 1, 5, 4], n: [0, -1, 0] }, // y0 side
        { pts: [2, 3, 7, 6], n: [0, 1, 0] },  // y1 side
        { pts: [1, 2, 6, 5], n: [1, 0, 0] },  // x1 side
        { pts: [3, 0, 4, 7], n: [-1, 0, 0] }  // x0 side
      ];
      var vd = viewDir();
      var out = [];
      faces.forEach(function (f) {
        var dot = f.n[0] * vd[0] + f.n[1] * vd[1] + f.n[2] * vd[2];
        var isTop = f.n[2] === 1;
        var visible;
        // Wireframe shows EVERY face (no culling): the far side is
        // visible without rotating. Top shows only top faces — the
        // plan from above. Otherwise the camera-facing faces only.
        if (state.wireframe) visible = true;
        else if (state.mode === 'top') visible = isTop;
        else if (state.mode === 'iso') visible = isTop ? (state.phi > 2) : (dot > 0.001);
        else visible = isTop ? false : (dot > 0.001);
        if (!visible) return;
        var pts3 = f.pts.map(function (i) { return corners[i]; });
        var cen = [0, 0, 0];
        pts3.forEach(function (p) { cen[0] += p[0] / 4; cen[1] += p[1] / 4; cen[2] += p[2] / 4; });
        // Top view sorts by height (highest last, so the top floor
        // draws over the floors below it); other modes sort by
        // distance along the view direction, far first.
        var depth = state.mode === 'top' ? cen[2] : cen[0] * vd[0] + cen[1] * vd[1] + cen[2] * vd[2] * 0.001;
        out.push({ pts3: pts3, depth: depth, top: isTop, kind: kind, meta: meta, ghost: !!ghost });
      });
      return out;
    }

    function colBoxCorners(col, z0, z1) {
      var w = ((col.size && col.size[0]) || 225) / 1000;
      var h = ((col.size && col.size[1]) || 225) / 1000;
      var x0 = col.x - w / 2, x1 = col.x + w / 2, y0 = col.y - h / 2, y1 = col.y + h / 2;
      return [
        [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
        [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]
      ];
    }

    function beamBoxCorners(bm, z0, z1) {
      var w = ((bm.size && bm.size[0]) || 225) / 1000;
      var dx = bm.x2 - bm.x1, dy = bm.y2 - bm.y1;
      var len = Math.hypot(dx, dy) || 1;
      var px = -dy / len * w / 2, py = dx / len * w / 2;
      return [
        [bm.x1 + px, bm.y1 + py, z0], [bm.x2 + px, bm.y2 + py, z0],
        [bm.x2 - px, bm.y2 - py, z0], [bm.x1 - px, bm.y1 - py, z0],
        [bm.x1 + px, bm.y1 + py, z1], [bm.x2 + px, bm.y2 + py, z1],
        [bm.x2 - px, bm.y2 - py, z1], [bm.x1 - px, bm.y1 - py, z1]
      ];
    }

    function floorBounds(floor) {
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      (floor.walls || []).forEach(function (w) {
        minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
        minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
      });
      if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 10; maxY = 8; }
      return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
    }

    // Fix round 3 Worker 1 (A2, 2 Jan 2027) — the slab plate spans
    // the PRUNED floor footprint, not the raw wall extents: a wall
    // point counts only when it lies within the main cluster's
    // near-field test (the same median + prune-radius test the
    // fit applies to faces), so a stray wall to y = -20 m can no
    // longer stretch the slab plate 25 m past the fitted frame.
    // With no cluster, or when no wall point passes the test, the
    // raw floor bounds stand. For clean data every wall point is
    // inside the radius, so the slab is unchanged.
    function prunedFloorBounds(floor, cluster) {
      var raw = floorBounds(floor);
      if (!cluster || !cluster.median || !cluster.thresh) return raw;
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      function pt(x, y) {
        if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return;
        if (Math.hypot(x - cluster.median.x, y - cluster.median.y) > cluster.thresh) return;
        if (x < minX) minX = x; if (y < minY) minY = y;
        if (x > maxX) maxX = x; if (y > maxY) maxY = y;
      }
      (floor.walls || []).forEach(function (w) { pt(w.x1, w.y1); pt(w.x2, w.y2); });
      if (!isFinite(minX)) return raw;
      return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
    }

    // Elevations are cumulative: the base of floor fi is the SUM of
    // the heights below it. (level × height) only agrees when every
    // floor is the same height — with a taller ground floor it puts
    // the upper floors too low.
    function elevationsOf(storeys) {
      var elevs = [], acc = 0;
      (storeys || []).forEach(function (f, i) {
        elevs[i] = acc;
        acc += (f && typeof f.height === 'number' && isFinite(f.height) && f.height > 0) ? f.height : 3.0;
      });
      return elevs;
    }

    // Stairwell opening for the slab cut: the union of the flight
    // bboxes, extended on the turn end by the landing depth (one
    // flight width — the half-landing depth design.js uses: the
    // neighbouring flight's width), so the flights AND the landing
    // are visible through the slab. For the flagship (flights along
    // +y, 1.5 m wide): x 17.5–20.7, y 6.3–10.2 on the ground floor.
    function stairwellOpening(floor) {
      var flights = floor.stairs || [];
      if (!flights.length) return null;
      var minX0 = Infinity, minY0 = Infinity, maxX1 = -Infinity, maxY1 = -Infinity;
      var maxW = 0;
      flights.forEach(function (f) {
        minX0 = Math.min(minX0, f.x0); minY0 = Math.min(minY0, f.y0);
        maxX1 = Math.max(maxX1, f.x1); maxY1 = Math.max(maxY1, f.y1);
        maxW = Math.max(maxW, f.orientation === 'h' ? (f.x1 - f.x0) : (f.y1 - f.y0));
      });
      var f0 = flights[0];
      if (f0.orientation === 'h' && f0.direction === '+y') maxY1 += maxW;
      else if (f0.orientation === 'h' && f0.direction === '-y') minY0 -= maxW;
      else if (f0.orientation === 'v' && f0.direction === '+x') maxX1 += maxW;
      else if (f0.orientation === 'v' && f0.direction === '-x') minX0 -= maxW;
      return { x0: minX0, y0: minY0, x1: maxX1, y1: maxY1 };
    }

    function collectFaces(cluster) {
      var faces = [];
      var hitLines = [];
      var beamLines = [];
      var storeys = state.project.storeys || [];
      var elevs = elevationsOf(storeys);
      state.layouts.forEach(function (lay, fi) {
        var floor = storeys[fi] || { level: fi, height: 3.0, walls: [] };
        var elev = (elevs[fi] != null) ? elevs[fi] : fi * 3.0;
        var h = floor.height || 3.0;
        var b = prunedFloorBounds(floor, cluster);
        // Slab: thin plate at the top of the storey. Skipped in Top
        // view (a solid plate would cover the whole layout) and when
        // the Slabs toggle is off. The plate is CUT around the
        // stairwell opening (see stairwellOpening) — one solid plate
        // over the whole footprint covered the stairwell and hid the
        // stair flights beneath it in Isometric, so the owner saw no
        // stairs at all. The four strips tile the floor with the
        // stairwell open.
        if (state.showSlabs && state.mode !== 'top') {
          var slabZ1 = elev + h, slabZ0 = elev + h - 0.15;
          var op = stairwellOpening(floor);
          var strips = [];
          if (!op) strips.push([b.minX, b.minY, b.maxX, b.maxY]);
          else {
            var ox0 = Math.max(op.x0, b.minX), ox1 = Math.min(op.x1, b.maxX);
            var oy0 = Math.max(op.y0, b.minY), oy1 = Math.min(op.y1, b.maxY);
            if (ox0 > b.minX) strips.push([b.minX, b.minY, ox0, b.maxY]);
            if (ox1 < b.maxX) strips.push([ox1, b.minY, b.maxX, b.maxY]);
            if (oy0 > b.minY) strips.push([ox0, b.minY, ox1, oy0]);
            if (oy1 < b.maxY) strips.push([ox0, oy1, ox1, b.maxY]);
          }
          strips.forEach(function (r, si) {
            if (r[2] - r[0] <= 0.01 || r[3] - r[1] <= 0.01) return;
            faces = faces.concat(boxFaces([
              [r[0], r[1], slabZ0], [r[2], r[1], slabZ0], [r[2], r[3], slabZ0], [r[0], r[3], slabZ0],
              [r[0], r[1], slabZ1], [r[2], r[1], slabZ1], [r[2], r[3], slabZ1], [r[0], r[3], slabZ1]
            ], 'slab', { floorIdx: fi, strip: si }, false));
          });
        }
        (lay.columns || []).forEach(function (col) {
          // Every column in the layout is real on its storey, including
          // "discontinued" ones (real here, no column above). Ghosts are
          // derived below from columns with no column above.
          faces = faces.concat(boxFaces(colBoxCorners(col, elev, elev + h), 'column', { col: col, floorIdx: fi }, false));
          hitLines.push({ col: col, floorIdx: fi, x: col.x, y: col.y, z0: elev, z1: elev + h });
        });
        (lay.beams || []).forEach(function (bm) {
          var d = ((bm.size && bm.size[1]) || 450) / 1000;
          var z1 = elev + h, z0 = elev + h - d;
          faces = faces.concat(boxFaces(beamBoxCorners(bm, z0, z1), 'beam', { beam: bm, floorIdx: fi }, false));
          // Geometric picking (Defect 1, 3D click-to-inspect): the
          // beam's centreline at mid-depth, for the proximity
          // fallback when no face contains the tap.
          beamLines.push({ beam: bm, floorIdx: fi, x1: bm.x1, y1: bm.y1, x2: bm.x2, y2: bm.y2, z: elev + h - d / 2 });
        });
        // Stair flights, from the floor's stored stair geometry (the
        // cleanup's `stairs` channel — never wall lines). A flight
        // rises riseShare of the storey height from its base; the
        // flights of one stairwell stack in run order, so the lower
        // flight starts at the floor and the upper flight starts at
        // the landing, and the top flight lands on the floor above.
        // Hidden only when the Stairs toggle is off (on by default).
        if (state.showStairs) faces = faces.concat(stairFaces(floor, elev, h, fi));
        // Discontinued ghosts: columns on the floor below with no column above.
        if (fi > 0) {
          var below = state.layouts[fi - 1] || { columns: [] };
          (below.columns || []).forEach(function (bc) {
            var above = (lay.columns || []).some(function (c) {
              return Math.hypot(c.x - bc.x, c.y - bc.y) <= 0.15;
            });
            if (!above) {
              faces = faces.concat(boxFaces(colBoxCorners(bc, elev, elev + h), 'column', { col: bc, floorIdx: fi, ghost: true }, true));
            }
          });
        }
      });
      faces.sort(function (a, b) { return a.depth - b.depth; }); // far first
      return { faces: faces, hitLines: hitLines, beamLines: beamLines };
    }

    // Stair flights as stacked tread boxes. `flight` is one entry of
    // the floor's `stairs` array (cleanup output): orientation,
    // bbox (x0,x1,y0,y1), treads, direction of rise ('+y' etc.),
    // riseShare (fraction of the storey height this flight rises),
    // stairId (flights of one stairwell share an id). The base of a
    // flight is the floor level plus the rise of the flights before
    // it in the same stairwell, in run order opposite to the rise
    // (the flight the user steps onto first is at the start of the
    // rise). Each tread is one thin box, riser high and tread deep.
    function stairFaces(floor, elev, h, fi) {
      var flights = (floor.stairs || []).slice();
      if (!flights.length) return [];
      var byId = {};
      flights.forEach(function (f) { (byId[f.stairId || 0] = byId[f.stairId || 0] || []).push(f); });
      var faces = [];
      Object.keys(byId).forEach(function (id) {
        var group = byId[id];
        group.sort(function (a, b) {
          var aRun = a.orientation === 'h' ? a.y0 : a.x0;
          var bRun = b.orientation === 'h' ? b.y0 : b.x0;
          var dir = (a.direction || '')[0] === '-' ? -1 : 1;
          return (aRun - bRun) * dir;
        });
        var base = elev;
        group.forEach(function (f) {
          // Geometric picking (Defect 1, 3D click-to-inspect):
          // flightIdx is the flight's index in floor.stairs — the
          // design run names the stair ST{fi+1}-F{idx+1}, so the
          // route can open the same pop-up as the plan's stair tap.
          var flightIdx = (floor.stairs || []).indexOf(f);
          var rise = (f.riseShare || 0) * h;
          var n = Math.max(1, f.treads || 1);
          var riser = rise / n;
          var runLen = f.orientation === 'h' ? (f.y1 - f.y0) : (f.x1 - f.x0);
          var run0 = f.orientation === 'h' ? f.y0 : f.x0;
          var tread = runLen / n;
          var dirSign = (f.direction || '')[0] === '-' ? -1 : 1;
          for (var i = 0; i < n; i++) {
            var z0 = base + i * riser, z1 = base + (i + 1) * riser;
            var a0, a1;
            if (dirSign > 0) { a0 = run0 + i * tread; a1 = run0 + (i + 1) * tread; }
            else { a1 = run0 + runLen - i * tread; a0 = run0 + runLen - (i + 1) * tread; }
            var corners;
            if (f.orientation === 'h') {
              corners = [
                [f.x0, a0, z0], [f.x1, a0, z0], [f.x1, a1, z0], [f.x0, a1, z0],
                [f.x0, a0, z1], [f.x1, a0, z1], [f.x1, a1, z1], [f.x0, a1, z1]
              ];
            } else {
              corners = [
                [a0, f.y0, z0], [a1, f.y0, z0], [a1, f.y1, z0], [a0, f.y1, z0],
                [a0, f.y0, z1], [a1, f.y0, z1], [a1, f.y1, z1], [a0, f.y1, z1]
              ];
            }
            faces = faces.concat(boxFaces(corners, 'stair', { flight: f, flightIdx: flightIdx, floorIdx: fi }, false));
          }
          base += rise;
        });
      });
      return faces;
    }

    function isFail(f) {
      if (!f.meta) return false;
      if (f.kind === 'beam' && f.meta.beam) {
        var b = f.meta.beam;
        return !!(state.failBeams[b.id] || state.failBeams[b.floor + ':' + b.id] || state.failBeams[(f.meta.floorIdx) + ':' + b.id]);
      }
      if (f.kind === 'column' && f.meta.col) {
        var c = f.meta.col;
        return !!(state.failCols[c.id] || state.failCols[(f.meta.floorIdx) + ':' + c.id]);
      }
      return false;
    }

    function faceFill(f) {
      // Wireframe: outlines only, so no filled face can hide the
      // members behind it.
      if (state.wireframe) return 'none';
      if (isFail(f)) return f.top ? '#93000B' : '#6E0008';
      if (f.kind === 'slab') return f.top ? SLAB : SLAB_EDGE;
      if (f.kind === 'stair') return f.top ? '#93C5FD' : BLUE;
      if (f.ghost) return 'none';
      if (f.kind === 'beam') return f.top ? '#0061A6' : '#00497F';
      var st = f.meta.col && f.meta.col.status;
      var base = st === 'new' ? BLUE : NAVY;
      return f.top ? base : shade(base, f.depth);
    }

    function shade(hex, depth) { return hex; } // flat faces; depth sort gives the 3D read

    function faceStroke(f) {
      if (isFail(f)) return '#6E0008';
      if (state.selected && f.kind === 'column' && f.meta.col && state.selected.col && f.meta.col.id === state.selected.col.id && f.meta.floorIdx === state.selected.floorIdx) return '#F59E0B';
      if (state.selectedBeam && f.kind === 'beam' && f.meta.beam && f.meta.beam.id === state.selectedBeam.beam.id && f.meta.floorIdx === state.selectedBeam.floorIdx) return '#2563EB';
      if (state.selectedSlab && f.kind === 'slab' && f.meta.floorIdx === state.selectedSlab.floorIdx && f.meta.strip === state.selectedSlab.strip) return '#F59E0B';
      if (state.selectedStair && f.kind === 'stair' && f.meta.floorIdx === state.selectedStair.floorIdx && f.meta.flightIdx === state.selectedStair.flightIdx) return '#F59E0B';
      if (f.ghost) return GREY;
      if (f.kind === 'slab') return SLAB_EDGE;
      if (f.kind === 'stair') return '#1D4ED8';
      if (f.kind === 'beam') return '#00497F';
      return f.meta.col && f.meta.col.status === 'new' ? BLUE : NAVY;
    }

    /* ----- render ----- */
    // Defect 1 (1 Jan 2027): a face is only usable when EVERY model
    // point is a finite number. One bad coordinate — a moved/added
    // column with a missing (JSON drops undefined), NaN or
    // non-numeric-string x/y, a beam with a NaN endpoint — used to
    // poison the fit: Math.min/max over the projected points came
    // out NaN, so fitScale, S, ox and oy were all NaN, fmt() turned
    // every coordinate into '0', and ALL polygons collapsed to the
    // single point 0,0 — a blank canvas, the origin at (0, 0),
    // zoom/Fit changing only the % readout, no error anywhere.
    // A numeric string is not finite enough either: colBoxCorners
    // does col.x + w/2, so a string x concatenates ("12.5" + 0.1125
    // = "12.50.1125") and the projection is NaN. The bad face is
    // excluded from the fit and skipped when drawn; the rest of the
    // model still frames. Nothing is repositioned or invented.
    function num3(p) {
      return p && typeof p[0] === 'number' && typeof p[1] === 'number' && typeof p[2] === 'number' &&
        isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2]);
    }
    function faceFinite(f) {
      var pts = f.pts3 || [];
      if (!pts.length) return false;
      for (var i = 0; i < pts.length; i++) if (!num3(pts[i])) return false;
      return true;
    }
    function mainClusterCols() {
      // The main building = the largest beam-connected cluster of
      // columns. Union-find over every column in the layouts: a
      // beam joins its two end columns, and a column joins the
      // column directly below it (same x,y, 0.15 m tolerance — the
      // same tolerance the ghost logic uses). A stray wall 100 m
      // away forms its own tiny cluster (its two end columns + the
      // beam between them) and must not shrink the fit to ~10% of
      // the canvas; the fit frames the building, not the stray.
      // Returns { cols:Set of the main cluster's column objects,
      // has(fi,x,y) } or null when there are no columns at all.
      var cols = [];
      state.layouts.forEach(function (lay, fi) {
        (lay.columns || []).forEach(function (c) {
          // Defect 1: a column with a non-finite coordinate cannot
          // cluster, frame or draw — keep it out of the medians and
          // the bbox, or one bad column corrupts both (a string x
          // sorts and compares by coercion, a NaN median makes the
          // prune threshold NaN). It is skipped when drawn, below.
          if (c && typeof c.x === 'number' && typeof c.y === 'number' && isFinite(c.x) && isFinite(c.y)) cols.push({ col: c, fi: fi });
        });
      });
      if (!cols.length) return null;
      var parent = cols.map(function (_, i) { return i; });
      function find(i) { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; }
      function union(a, b) { var ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; }
      function colAt(fi, x, y) {
        for (var i = 0; i < cols.length; i++) {
          if (cols[i].fi === fi && Math.hypot(cols[i].col.x - x, cols[i].col.y - y) <= 0.15) return i;
        }
        return -1;
      }
      state.layouts.forEach(function (lay, fi) {
        (lay.beams || []).forEach(function (bm) {
          var a = colAt(fi, bm.x1, bm.y1), b = colAt(fi, bm.x2, bm.y2);
          if (a >= 0 && b >= 0) union(a, b);
        });
      });
      for (var i = 0; i < cols.length; i++) {
        if (cols[i].fi === 0) continue;
        var below = colAt(cols[i].fi - 1, cols[i].col.x, cols[i].col.y);
        if (below >= 0) union(i, below);
      }
      var groups = {};
      cols.forEach(function (_, i) { var r = find(i); (groups[r] = groups[r] || []).push(i); });
      var best = null;
      Object.keys(groups).forEach(function (r) {
        if (!best || groups[r].length > groups[best].length) best = r;
      });
      var idxs = groups[best] || [];
      // Fix 1 (1 Jan, live browser): prune far outliers from the
      // main cluster before the fit uses it. A hand-drawn wall from
      // the building to a point far away joins its far column to
      // the main cluster through its beam, so the cluster's own
      // bbox would span the stray and the fit would shrink the
      // whole model to a sliver at the canvas edge (the live frame
      // showed only the top corner peeking in). The building's
      // columns cluster around the median position (the flagship's
      // farthest corner is ~14 m from the median); a column more
      // than max(20 m, 3x the median distance from the median)
      // away is not part of the building, whatever the beam graph
      // says. The pruned column still DRAWS at its true position —
      // only the fit ignores it, and the user can zoom out to it.
      var set = new Set();
      var bbox = null;
      var medX = null, medY = null, thresh = 0;
      if (idxs.length) {
        var xs = idxs.map(function (i) { return cols[i].col.x; }).sort(function (a, b) { return a - b; });
        var ys = idxs.map(function (i) { return cols[i].col.y; }).sort(function (a, b) { return a - b; });
        medX = xs[Math.floor(xs.length / 2)]; medY = ys[Math.floor(ys.length / 2)];
        var ds = idxs.map(function (i) { return Math.hypot(cols[i].col.x - medX, cols[i].col.y - medY); }).sort(function (a, b) { return a - b; });
        var medD = ds[Math.floor(ds.length / 2)] || 0;
        thresh = Math.max(20, 3 * medD);
        var kept = idxs.filter(function (i) { return Math.hypot(cols[i].col.x - medX, cols[i].col.y - medY) <= thresh; });
        if (!kept.length) kept = idxs;
        kept.forEach(function (i) { set.add(cols[i].col); });
        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        kept.forEach(function (i) {
          var c = cols[i].col;
          if (c.x < minX) minX = c.x; if (c.y < minY) minY = c.y;
          if (c.x > maxX) maxX = c.x; if (c.y > maxY) maxY = c.y;
        });
        bbox = { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
      }
      return {
        cols: set,
        bbox: bbox,
        // Follow-up round Worker 4 (A1/F2): the fit rule below
        // reuses this cluster's own near-field test — the median
        // point and the prune radius — so a face and a column are
        // judged "part of the building" by the same measure.
        median: (medX == null) ? null : { x: medX, y: medY },
        thresh: thresh,
        has: function (fi, x, y) {
          for (var i = 0; i < cols.length; i++) {
            if (cols[i].fi === fi && set.has(cols[i].col) &&
                Math.hypot(cols[i].col.x - x, cols[i].col.y - y) <= 0.15) return true;
          }
          return false;
        }
      };
    }

    function render() {
      var W = svg.clientWidth || (el.clientWidth || 800);
      var H = height;
      // Fix round 3 Worker 1 (A2, 2 Jan 2027) — the cluster is
      // computed BEFORE the faces, so the slab plates are built
      // from the pruned footprint (see prunedFloorBounds) and the
      // draw below can skip the faces the fit skips.
      var cluster = mainClusterCols();
      var data = collectFaces(cluster);
      // Fit (31 Dec, Frame audit #1; hardened 1 Jan, Fix 1;
      // reworked 1 Jan, follow-up Worker 4, A1/F2): the fit frames
      // the whole DRAWN model — columns, beams, stairs AND the
      // slab plates — inside the main cluster's near field, never
      // a far-field stray. Two outlier classes used to shrink the
      // whole model to ~10% of the canvas: (a) a wall span wider
      // than the members — and the slab plate spans the wall
      // footprint, so it inherits the outlier — and (b) a stray
      // wall far from the building, whose two end columns + beam
      // form their own tiny cluster. The old rule fitted the
      // members inside the pruned cluster's column bbox + 5 m and
      // excluded the slab outright, and that left two live
      // failures the harness never caught (it only asserted the
      // model SPANS the canvas, never that it is CONTAINED in it):
      // (1) the live stored copy's stray column C40 (Second floor,
      // 23.15 m, -3.5 m) forms a singleton cluster — no beam joins
      // it to the building — so the bbox + 5 m dropped its faces
      // while the renderer still drew them at their true position:
      // in Side view its face sat 361 px past the left edge, in
      // Top 80 px past the top edge (Node probe, real flagship
      // data + C40, 742 x 520); (2) a stray wall out to C40 makes
      // the roof slab span past the fitted frame — 54 px past the
      // top, 48 px past the right in Iso — so after Fit the model
      // filled the canvas with its top cut off. The rule is now
      // the cluster's OWN near-field test, applied to every face
      // alike: a face counts only when ALL its model points lie
      // within the prune radius (max(20 m, 3x the median column
      // distance from the median)) of the cluster median — the
      // same measure that prunes columns. C40 sits 14.75 m from
      // the flagship median (radius 25.7 m), so its faces and the
      // near-building slab strips count; a beam to a column 100 m
      // away, a wall at y = -20 and a wall at (100, 100) stay
      // outside it, so the far stray still cannot shrink the fit
      // to a sliver. Fix round 3 Worker 1 (A2, 2 Jan 2027) — the
      // far stray is not DRAWN either: the draw below skips the
      // faces that fail this same test, and the slab plate is
      // built from the pruned footprint, so the drawn model is
      // the fitted model and Fit frames it (before, the model
      // drew off-canvas past the fitted frame and Fit changed
      // nothing). A pruned member stays in the data, the tree and
      // the checks. The fit centres the model with 24px padding
      // on every render, so load, Iso and tab switch all re-fit.
      var fitMedian = cluster ? cluster.median : null;
      var fitThresh = cluster ? cluster.thresh : 0;
      function fitFace(f) {
        // Defect 1: a face with a non-finite model point must not
        // frame the fit — see num3/faceFinite above. (NaN
        // comparisons are all false, so without this the bad face
        // sails through the bounds check below and poisons min/max.)
        if (!faceFinite(f)) return false;
        if (!fitMedian) return true;
        var pts = f.pts3 || [];
        if (!pts.length) return true;
        for (var i = 0; i < pts.length; i++) {
          if (Math.hypot(pts[i][0] - fitMedian.x, pts[i][1] - fitMedian.y) > fitThresh) return false;
        }
        return true;
      }
      var fitFellBack = false;
      var all = [];
      data.faces.forEach(function (f) {
        if (!fitFace(f)) return;
        (f.pts3 || []).forEach(function (p) { all.push(project3(p[0], p[1], p[2])); });
      });
      if (!all.length) {
        // No face survived the filter (or no columns at all):
        // fall back to every finite face, then the default.
        // Defect 1: the fallback needs the same finite guard — a
        // bad face here would poison the fit exactly as above.
        // Fix round 3 Worker 1 (A2): remember the fallback, so
        // the draw below does not skip the faces this fit framed.
        fitFellBack = true;
        data.faces.forEach(function (f) {
          if (!faceFinite(f)) return;
          (f.pts3 || []).forEach(function (p) { all.push(project3(p[0], p[1], p[2])); });
        });
      }
      if (!all.length) all = [[0, 0], [10, -8]];
      var minX = Math.min.apply(null, all.map(function (p) { return p[0]; }));
      var maxX = Math.max.apply(null, all.map(function (p) { return p[0]; }));
      var minY = Math.min.apply(null, all.map(function (p) { return p[1]; }));
      var maxY = Math.max.apply(null, all.map(function (p) { return p[1]; }));
      var bw = Math.max(maxX - minX, 0.5), bh = Math.max(maxY - minY, 0.5);
      state.fitScale = Math.min((W - 48) / bw, (H - 48) / bh);
      var S = state.fitScale * state.zoom;
      var ox = (W - bw * S) / 2 - minX * S;
      var oy = (H - bh * S) / 2 - minY * S;
      // Defect 1, belt and braces: if the transform still comes out
      // non-finite (a projected point at Infinity, a zero-size
      // canvas), re-frame on the default box instead of drawing
      // every polygon at 0,0. The model must never blank on a
      // transform the fit could not compute.
      if (!isFinite(state.fitScale) || !isFinite(S) || !isFinite(ox) || !isFinite(oy)) {
        minX = 0; maxX = 10; minY = -8; maxY = 0;
        bw = 10; bh = 8;
        state.fitScale = Math.min((W - 48) / bw, (H - 48) / bh);
        S = state.fitScale * state.zoom;
        ox = (W - bw * S) / 2 - minX * S;
        oy = (H - bh * S) / 2 - minY * S;
      }
      function px(p) { return fmt(p[0] * S + ox, 1) + ',' + fmt(p[1] * S + oy, 1); }

      var s = '';
      // Geometric picking (Defect 1, 3D click-to-inspect): the pick
      // data is rebuilt on every render, beside the drawing — the
      // projected screen polygon of every face actually drawn, plus
      // the column axes and beam centrelines for the proximity
      // fallback. A tap resolves from its coordinates against this
      // data (see pickAt), never from e.target.
      state.pickFaces = [];
      state.pickCols = [];
      state.pickBeams = [];
      data.faces.forEach(function (f) {
        // Fix round 3 Worker 1 (A2, 2 Jan 2027) — draw only the
        // faces the fit frames (the same fitFace test): a face
        // outside the cluster's near field would draw off-canvas
        // past the fitted frame, so after Fit the model stayed
        // cut off and Fit changed nothing. When the fit fell back
        // to every finite face, draw them all (that IS the fit).
        // A skipped face is not pickable either (its pick entry
        // is built in this same loop).
        if (!fitFellBack && !fitFace(f)) return;
        // NOTE: never `.map(project3)` here — Array.map calls its
        // callback as (value, index, array), so project3 would receive
        // the corner array as x, the index as y and the whole corner
        // list as z, and every coordinate would come out NaN (fmt()
        // turns NaN into '0', so every polygon silently collapsed to
        // the single point 0,0 and the canvas looked empty — no error,
        // toolbar and legend intact). Pass the three numbers explicitly.
        var proj = f.pts3.map(function (p) { return project3(p[0], p[1], p[2]); });
        // Defect 1: skip a face whose projected points are not
        // finite (a bad member's faces) instead of drawing it as a
        // degenerate polygon at 0,0. The rest of the model draws.
        for (var pi = 0; pi < proj.length; pi++) {
          if (!isFinite(proj[pi][0]) || !isFinite(proj[pi][1])) return;
        }
        var screenPts = proj.map(function (p) { return [p[0] * S + ox, p[1] * S + oy]; });
        state.pickFaces.push({ pts: screenPts, pts3: f.pts3, kind: f.kind, meta: f.meta, depth: f.depth, ghost: !!f.ghost });
        var pts = proj.map(px).join(' ');
        var dash = f.ghost ? ' stroke-dasharray="5 4"' : '';
        var attrs = '';
        if (f.kind === 'column' && f.meta.col) {
          attrs = ' class="a2s-f3-col" data-col-id="' + esc(f.meta.col.id) + '" data-floor="' + f.meta.floorIdx + '"';
          if (f.meta.ghost) attrs += ' data-ghost="1"';
        }
        if (f.kind === 'beam' && f.meta.beam) {
          attrs = ' class="a2s-f3-beam" data-beam-id="' + esc(f.meta.beam.id) + '" data-floor="' + f.meta.floorIdx + '"';
        }
        // Defect 1 (3D click-to-inspect): slab strips and stair
        // flights carry their floor too (columns/beams already do)
        // — the pick is geometric, but the floor on the face makes
        // a tap's floor auditable in the markup and in tests.
        if (f.kind === 'slab') attrs = ' data-floor="' + f.meta.floorIdx + '"';
        if (f.kind === 'stair') attrs = ' data-floor="' + f.meta.floorIdx + '"';
        // Selected column: amber outline, 2.5px — visible against
        // navy/blue/red fills alike. Selected beam: blue outline,
        // 2.5px. Selected slab strip / stair flight: amber outline,
        // 2.5px. Wireframe: 1.5px outlines.
        var sw = '1';
        if (state.selected && f.kind === 'column' && f.meta.col && state.selected.col && f.meta.col.id === state.selected.col.id && f.meta.floorIdx === state.selected.floorIdx) sw = '2.5';
        else if (state.selectedBeam && f.kind === 'beam' && f.meta.beam && f.meta.beam.id === state.selectedBeam.beam.id && f.meta.floorIdx === state.selectedBeam.floorIdx) sw = '2.5';
        else if (state.selectedSlab && f.kind === 'slab' && f.meta.floorIdx === state.selectedSlab.floorIdx && f.meta.strip === state.selectedSlab.strip) sw = '2.5';
        else if (state.selectedStair && f.kind === 'stair' && f.meta.floorIdx === state.selectedStair.floorIdx && f.meta.flightIdx === state.selectedStair.flightIdx) sw = '2.5';
        else if (state.wireframe) sw = '1.5';
        s += '<polygon points="' + pts + '" fill="' + faceFill(f) + '" stroke="' + faceStroke(f) + '" stroke-width="' + sw + '"' + dash + attrs + '/>';
      });
      // Geometric picking (Defect 1): the column axes and beam
      // centrelines, projected to screen, for the proximity
      // fallback in pickAt. The old 28px-wide invisible hit lines
      // are GONE: drawn after (on top of) every face, they
      // blanketed the model — a tap on a beam or slab near a column
      // axis hit the column's line first and opened a column (the
      // same blanketing class Worker 4 fixed in 2D). A column is
      // still easy to tap: its axis counts within 12px when no face
      // contains the tap, and only for columns with a visible face
      // in this render (an occluded member is not pickable).
      (function () {
        var visibleCols = {}, visibleBeams = {};
        state.pickFaces.forEach(function (pf) {
          if (pf.ghost) return;
          if (pf.kind === 'column' && pf.meta.col) visibleCols[pf.meta.floorIdx + ':' + pf.meta.col.id] = true;
          if (pf.kind === 'beam' && pf.meta.beam) visibleBeams[pf.meta.floorIdx + ':' + pf.meta.beam.id] = true;
        });
        function sp2(p) { return [p[0] * S + ox, p[1] * S + oy]; }
        data.hitLines.forEach(function (hl) {
          if (!visibleCols[hl.floorIdx + ':' + hl.col.id]) return;
          var a = sp2(project3(hl.x, hl.y, hl.z0)), b2 = sp2(project3(hl.x, hl.y, hl.z1));
          if (!isFinite(a[0]) || !isFinite(a[1]) || !isFinite(b2[0]) || !isFinite(b2[1])) return;
          state.pickCols.push({ x1: a[0], y1: a[1], x2: b2[0], y2: b2[1], col: hl.col, floorIdx: hl.floorIdx });
        });
        (data.beamLines || []).forEach(function (bl) {
          if (!visibleBeams[bl.floorIdx + ':' + bl.beam.id]) return;
          var a = sp2(project3(bl.x1, bl.y1, bl.z)), b2 = sp2(project3(bl.x2, bl.y2, bl.z));
          if (!isFinite(a[0]) || !isFinite(a[1]) || !isFinite(b2[0]) || !isFinite(b2[1])) return;
          state.pickBeams.push({ x1: a[0], y1: a[1], x2: b2[0], y2: b2[1], beam: bl.beam, floorIdx: bl.floorIdx });
        });
      })();
      // Stage 3 Item 1 — the 3D origin: the SAME reference point as
      // the 2D plan (the ground floor's A/1 grid corner — first
      // column centrelines, z = 0), with X (vermilion), Y (green)
      // and Z (cobalt) axes, labelled "Origin (0, 0, 0)". Drawn
      // last, on top of the members, pointer-events none so it
      // never steals a member tap. The axes are 2 m long in model
      // units, so they scale with the view. In Top view the Z axis
      // projects to a point (plan from above has no z) — X and Y
      // still draw.
      (function () {
        // Fix round 3 Worker 1 (A2, 2 Jan 2027) — the origin is
        // the A/1 corner of the PRUNED building: the ground
        // floor's columns that belong to the main cluster. A
        // stored wall that adds a far column used to drag the
        // origin (and the "Origin (0, 0, 0)" marker) 20 m off the
        // model. For clean data no column is pruned, so the
        // origin is unchanged.
        var oCols = (state.layouts[0] && state.layouts[0].columns) || [];
        if (cluster && cluster.cols) oCols = oCols.filter(function (c) { return cluster.cols.has(c); });
        if (!oCols.length) {
          state.layouts.forEach(function (lay) { oCols = oCols.concat(lay.columns || []); });
        }
        var oX = 0, oY = 0;
        if (oCols.length) {
          // Defect 1: Math.min over a list holding a NaN (or a
          // string that coerces to NaN) is NaN, which would put the
          // origin at 0,0 with its label off-canvas — take the
          // minimum over finite-number coordinates only.
          var oXs = [], oYs = [];
          oCols.forEach(function (c) {
            if (c && typeof c.x === 'number' && isFinite(c.x)) oXs.push(c.x);
            if (c && typeof c.y === 'number' && isFinite(c.y)) oYs.push(c.y);
          });
          if (oXs.length) oX = Math.min.apply(null, oXs);
          if (oYs.length) oY = Math.min.apply(null, oYs);
        }
        function sp(p) { return [p[0] * S + ox, p[1] * S + oy]; }
        var L = 2;
        var pO = sp(project3(oX, oY, 0));
        var pX = sp(project3(oX + L, oY, 0));
        var pY = sp(project3(oX, oY + L, 0));
        var pZ = sp(project3(oX, oY, L));
        function axis(p, colour) {
          return '<line x1="' + fmt(pO[0], 1) + '" y1="' + fmt(pO[1], 1) + '" x2="' + fmt(p[0], 1) + '" y2="' + fmt(p[1], 1) + '" stroke="' + colour + '" stroke-width="2"/>';
        }
        function axisLabel(p, colour, letter) {
          var dx = p[0] - pO[0], dy = p[1] - pO[1];
          var dl = Math.hypot(dx, dy) || 1;
          var lx = p[0] + dx / dl * 10, ly = p[1] + dy / dl * 10;
          return '<text x="' + fmt(lx, 1) + '" y="' + fmt(ly + 4, 1) + '" font-size="12" font-weight="700" fill="' + colour + '" text-anchor="middle">' + letter + '</text>';
        }
        s += '<g class="a2s-f3-origin" pointer-events="none">';
        s += axis(pX, '#93000B') + axis(pY, '#15803D') + axis(pZ, '#00497F');
        s += axisLabel(pX, '#93000B', 'X') + axisLabel(pY, '#15803D', 'Y') + axisLabel(pZ, '#00497F', 'Z');
        s += '<circle cx="' + fmt(pO[0], 1) + '" cy="' + fmt(pO[1], 1) + '" r="4" fill="#93000B" stroke="#FFFFFF" stroke-width="1"/>';
        s += '<text x="' + fmt(pO[0] + 10, 1) + '" y="' + fmt(pO[1] - 8, 1) + '" font-size="12" font-weight="600" fill="#1E1B19" stroke="#FFFFFF" stroke-width="3" paint-order="stroke">Origin (0, 0, 0)</text>';
        s += '</g>';
      })();
      svg.innerHTML = s;
      svg.setAttribute('aria-label', (state.mode === 'top' ? 'Top view' : state.mode === 'front' ? 'Front view' : state.mode === 'side' ? 'Side view' : 'Isometric view') + ' of the 3D structural frame' + (state.wireframe ? ' (wireframe — all members visible)' : ''));
      if (readoutEl) readoutEl.textContent = Math.round(state.zoom * 100) + '%';
      Object.keys(presetBtns).forEach(function (k) {
        presetBtns[k].setAttribute('aria-pressed', state.mode === k ? 'true' : 'false');
      });
      if (toolbar) {
        var wfBtn = toolbar.querySelector('[data-act="wireframe"]');
        if (wfBtn) wfBtn.setAttribute('aria-pressed', state.wireframe ? 'true' : 'false');
        var slBtn = toolbar.querySelector('[data-act="slabs"]');
        if (slBtn) slBtn.setAttribute('aria-pressed', state.showSlabs ? 'true' : 'false');
        var stBtn = toolbar.querySelector('[data-act="stairs"]');
        if (stBtn) stBtn.setAttribute('aria-pressed', state.showStairs ? 'true' : 'false');
      }
      renderInspector();
      // 3D navigation widget (31 Dec): the host's cube follows the
      // live view — mode, orbit angles and zoom, after every render.
      if (opts.onViewChange) {
        try { opts.onViewChange({ mode: state.mode, theta: state.theta, phi: state.phi, zoom: state.zoom }); } catch (e) { /* the cube update is best-effort */ }
      }
    }

    /* ----- inspector + verify ----- */
    function floorsOf(col) {
      var floors = [];
      state.layouts.forEach(function (lay, fi) {
        if ((lay.columns || []).some(function (c) { return c.id === col.id || Math.hypot(c.x - col.x, c.y - col.y) <= 0.15; })) floors.push(fi);
      });
      return floors;
    }

    function statusWords(col, floorIdx) {
      if (col.status === 'new') return 'New — starts here';
      if (col.status === 'discontinued') return 'Discontinued — stops at this floor (no column above)';
      return 'Continuing';
    }

    function renderInspector() {
      var sel = state.selected;
      if (!sel) {
        inspector.innerHTML = '<h3>Column inspector</h3><p style="margin:0;color:#6B7280">Select a column in the frame to see its details.</p>';
        return;
      }
      var col = sel.col;
      var size = col.size || ((state.project.prefs && state.project.prefs.colSize) || [225, 225]);
      var floors = floorsOf(col).map(function (fi) {
        var f = (state.project.storeys || [])[fi];
        return f ? f.name : ('Floor ' + (fi + 1));
      }).join(', ');
      var verified = !!state.verified[col.id];
      var isNew = col.status === 'new';
      var s = '<h3>Column ' + esc(col.id) + '</h3><dl>' +
        '<dt>Status</dt><dd>' + esc(statusWords(col, sel.floorIdx)) + (verified ? ' — verified by engineer' : '') + '</dd>' +
        '<dt>Size</dt><dd>' + size[0] + ' &times; ' + size[1] + ' mm</dd>' +
        '<dt>Floors</dt><dd>' + esc(floors || '—') + '</dd>' +
        '<dt>Position</dt><dd>' + fmt(col.x, 2) + ' m, ' + fmt(col.y, 2) + ' m</dd>';
      if (isNew) {
        s += '<dt>Support below</dt><dd>' + (col.onBeamBelow ? 'Beam below — needs verification' : 'No beam below found') + '</dd>';
      }
      s += '</dl>';
      if (isNew && !verified) {
        s += '<button type="button" data-act="verify">Verify beam below</button>' +
          '<p style="margin:8px 0 0;color:#6B7280;font-size:13px">Confirms a beam on the floor below carries this column. The verified state is saved and shown in the plan, report and export.</p>';
      } else if (isNew && verified) {
        s += '<p style="margin:0;color:#15803D">Verified — supported by the beam below.</p>';
      }
      inspector.innerHTML = s;
      var vb = inspector.querySelector('[data-act="verify"]');
      if (vb) on(vb, 'click', function () { verifyBeam(col, sel.floorIdx); });
    }

    function toast(msg) {
      if (opts.onToast) return opts.onToast(msg);
      if (A2S.toast) return A2S.toast(msg);
    }

    function verifyBeam(col, floorIdx) {
      state.verified[col.id] = true;
      if (opts.onVerifyBeam) {
        opts.onVerifyBeam(col, floorIdx);
      } else if (A2S.store && A2S.store.getProject && A2S.store.saveProject) {
        try {
          var p = A2S.store.getProject(state.project.id);
          if (p) {
            p.overrides = p.overrides || {};
            p.overrides.verifiedNewColumns = p.overrides.verifiedNewColumns || [];
            if (p.overrides.verifiedNewColumns.indexOf(col.id) === -1) p.overrides.verifiedNewColumns.push(col.id);
            p.updatedAt = new Date().toISOString();
            A2S.store.saveProject(p);
          }
        } catch (err) { /* store unavailable — local state still updates */ }
      }
      toast('Column ' + col.id + ' verified — supported by the beam below.');
      render();
    }

    /* ----- geometric picking (Defect 1, 3D click-to-inspect) ----- */
    // Root cause (1 Jan 2027, live site): the old tap handler read
    // e.target.closest('[data-col-id]') — but the pointerdown
    // handler calls svg.setPointerCapture, which retargets every
    // later pointer event to the svg itself, so on pointerup
    // e.target is ALWAYS the svg, closest() finds nothing, and
    // every tap falls through to onBackgroundClick: clicking a
    // member did nothing (and cleared the selection). The harness
    // never caught it — jsdom does not implement pointer capture,
    // so synthetic events kept their dispatched target. The tap
    // now resolves from its COORDINATES against the pick data
    // recorded at render time (see render()), never from e.target.
    // The same correct-type principle as the 2D plan's geometric
    // pickMemberAt (Worker 4): the member whose true geometry is
    // under the tap wins — a beam tap opens a beam, never a default
    // column — and the 28px hit lines are gone (they blanketed
    // nearby beams/slabs with the column).
    function pickPointInPoly(x, y, pts) {
      var inside = false;
      for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
        if ((yi > y) !== (yj > y)) {
          var xInt = xi + (y - yi) * (xj - xi) / (yj - yi);
          if (xInt > x) inside = !inside;
        }
      }
      return inside;
    }
    function pickDistToSeg(x, y, x1, y1, x2, y2) {
      var dx = x2 - x1, dy = y2 - y1;
      var len2 = dx * dx + dy * dy;
      var t = len2 > 0 ? ((x - x1) * dx + (y - y1) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
    }
    // The tap's model (x, y) on a picked face: the face is a planar
    // quad, so split it into two triangles and interpolate the model
    // point barycentrically. Exact for every face (top faces are one
    // z, side faces are planar). Falls back to the face centroid.
    function faceModelPoint(face, sx, sy) {
      var sp = face.pts, mp = face.pts3;
      var idx = [[0, 1, 2], [0, 2, 3]];
      for (var t = 0; t < idx.length; t++) {
        var a = sp[idx[t][0]], b = sp[idx[t][1]], c = sp[idx[t][2]];
        var ma = mp[idx[t][0]], mb = mp[idx[t][1]], mc = mp[idx[t][2]];
        var d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
        if (Math.abs(d) < 1e-9) continue;
        var w0 = ((b[1] - c[1]) * (sx - c[0]) + (c[0] - b[0]) * (sy - c[1])) / d;
        var w1 = ((c[1] - a[1]) * (sx - c[0]) + (a[0] - c[0]) * (sy - c[1])) / d;
        var w2 = 1 - w0 - w1;
        if (w0 < -0.001 || w1 < -0.001 || w2 < -0.001) continue;
        return { x: w0 * ma[0] + w1 * mb[0] + w2 * mc[0], y: w0 * ma[1] + w1 * mb[1] + w2 * mc[1] };
      }
      var cx = 0, cy = 0;
      mp.forEach(function (p) { cx += p[0] / mp.length; cy += p[1] / mp.length; });
      return { x: cx, y: cy };
    }
    // Resolve a tap (svg pixels) to the member under it, or null.
    // 1) Faces whose projected polygon contains the tap — the
    //    NEAREST one wins (faces draw far first, so the last
    //    containing face is the nearest): a column face over a slab,
    //    a beam over a slab, a tread over a slab. Ghosts
    //    (discontinued echoes, fill none) never pick — a tap on one
    //    is a tap on whatever is behind it. Faces at (exactly) the
    //    same depth are a JOINT tie — the 2D plan's rule applies
    //    (column > beam > stair > slab): in Top view a column's top
    //    face and the beam top face ending at its centre are
    //    coplanar (both depth = elev + h), so without the tie the
    //    beam (drawn later) would win every column-centre tap and
    //    no column could be tapped in Top view at all.
    // 2) No face: the column axis within 12px (half the old hit
    //    line's width), then the beam centreline within 8px —
    //    columns first, the same tie rule as the 2D plan.
    function pickAt(sx, sy) {
      var faces = state.pickFaces || [];
      var KIND_PRI = { column: 4, beam: 3, stair: 2, slab: 1 };
      var hit = null, hitDepth = -Infinity;
      for (var i = 0; i < faces.length; i++) {
        var f = faces[i];
        if (f.ghost) continue;
        if (!pickPointInPoly(sx, sy, f.pts)) continue;
        if (!hit) { hit = f; hitDepth = f.depth; continue; }
        if (f.depth > hitDepth + 1e-9) { hit = f; hitDepth = f.depth; }
        else if (Math.abs(f.depth - hitDepth) <= 1e-9 && (KIND_PRI[f.kind] || 0) > (KIND_PRI[hit.kind] || 0)) { hit = f; }
      }
      if (hit) {
        if (hit.kind === 'column' && hit.meta.col) return { kind: 'column', member: hit.meta.col, floorIdx: hit.meta.floorIdx };
        if (hit.kind === 'beam' && hit.meta.beam) return { kind: 'beam', member: hit.meta.beam, floorIdx: hit.meta.floorIdx };
        if (hit.kind === 'slab') {
          var mp = faceModelPoint(hit, sx, sy);
          return { kind: 'slab', member: { floorIdx: hit.meta.floorIdx, strip: hit.meta.strip, x: mp.x, y: mp.y }, floorIdx: hit.meta.floorIdx, face: hit };
        }
        if (hit.kind === 'stair' && hit.meta) return { kind: 'stair', member: { floorIdx: hit.meta.floorIdx, flightIdx: hit.meta.flightIdx }, floorIdx: hit.meta.floorIdx, face: hit };
        return null;
      }
      var bestCol = null, bestColD = 12;
      (state.pickCols || []).forEach(function (pc) {
        var d = pickDistToSeg(sx, sy, pc.x1, pc.y1, pc.x2, pc.y2);
        if (d <= bestColD) { bestColD = d; bestCol = pc; }
      });
      if (bestCol) return { kind: 'column', member: bestCol.col, floorIdx: bestCol.floorIdx };
      var bestBeam = null, bestBeamD = 8;
      (state.pickBeams || []).forEach(function (pb) {
        var d = pickDistToSeg(sx, sy, pb.x1, pb.y1, pb.x2, pb.y2);
        if (d <= bestBeamD) { bestBeamD = d; bestBeam = pb; }
      });
      if (bestBeam) return { kind: 'beam', member: bestBeam.beam, floorIdx: bestBeam.floorIdx };
      return null;
    }

    /* ----- controls ----- */
    // Follow-up round Worker 4 (A1/F2): a preset snap RE-FRAMES —
    // zoom resets to 1x, like Fit. The old code kept a stale zoom
    // across presets, so after any wheel-zoom a tap on Top (or
    // Front / Side) re-oriented the view but left the model
    // 2x the canvas — almost entirely out of frame, only thin
    // strips at the bottom (Node probe: 323 px overflow at 2x
    // zoom, 742 x 520). A preset is a framing action; zooming back
    // in after it is one wheel step. Orbit (drag) still keeps the
    // zoom — rotating is not re-framing.
    function setPreset(mode) {
      state.mode = mode;
      state.zoom = 1;
      if (mode === 'iso') { state.theta = 45; state.phi = 35; }
      if (mode === 'front') { state.theta = 0; state.phi = 0; }
      if (mode === 'side') { state.theta = 90; state.phi = 0; }
      render();
    }

    function zoomInF() { state.zoom = Math.min(4, state.zoom * 1.25); render(); }
    function zoomOutF() { state.zoom = Math.max(0.25, state.zoom / 1.25); render(); }
    function fitF() { state.zoom = 1; state.mode = 'iso'; state.theta = 45; state.phi = 35; render(); }
    if (toolbar) {
      on(toolbar.querySelector('[data-act="zoom-in"]'), 'click', zoomInF);
      on(toolbar.querySelector('[data-act="zoom-out"]'), 'click', zoomOutF);
      var wfBtn = toolbar.querySelector('[data-act="wireframe"]');
      if (wfBtn) on(wfBtn, 'click', function () {
        state.wireframe = !state.wireframe; render();
      });
      var slBtn = toolbar.querySelector('[data-act="slabs"]');
      if (slBtn) on(slBtn, 'click', function () {
        state.showSlabs = !state.showSlabs; render();
      });
      var stBtn = toolbar.querySelector('[data-act="stairs"]');
      if (stBtn) on(stBtn, 'click', function () {
        state.showStairs = !state.showStairs; render();
      });
      on(toolbar.querySelector('[data-act="reset"]'), 'click', fitF);
      Object.keys(presetBtns).forEach(function (k) {
        on(presetBtns[k], 'click', function () { setPreset(k); });
      });
    }
    // Wheel zoom (0.25x–4x, same clamp as the +/− buttons).
    on(svg, 'wheel', function (e) {
      if (e.preventDefault) e.preventDefault();
      state.zoom = Math.max(0.25, Math.min(4, state.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      render();
    });
    // Right-click drag orbits too (AutoCAD behaviour) — the
    // browser menu must not open over the model while orbiting.
    on(svg, 'contextmenu', function (e) { if (e.preventDefault) e.preventDefault(); });

    // Drag to rotate (background); click a column or beam to select
    // it. Left-drag orbits; right-drag orbits too. Touch drag
    // rotates; a two-finger pinch zooms (the second pointer down
    // starts a pinch and cancels the drag, so a pinch never fires
    // a tap).
    var pointers = {};
    function pinchDist() {
      var ids = Object.keys(pointers);
      if (ids.length < 2) return 0;
      var a = pointers[ids[0]], b = pointers[ids[1]];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }
    on(svg, 'pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      if (e.pointerId != null) pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pointers).length === 2) {
        state.pinch = { d0: pinchDist() || 1, zoom: state.zoom };
        state.drag = null;
        return;
      }
      state.drag = { x: e.clientX, y: e.clientY, theta: state.theta, phi: state.phi, moved: false };
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
    });
    on(svg, 'pointermove', function (e) {
      if (e.pointerId != null && pointers[e.pointerId]) pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (state.pinch && Object.keys(pointers).length === 2) {
        var d = pinchDist();
        if (d > 0) { state.zoom = Math.max(0.25, Math.min(4, state.pinch.zoom * d / state.pinch.d0)); render(); }
        return;
      }
      if (!state.drag) return;
      var dx = e.clientX - state.drag.x, dy = e.clientY - state.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) state.drag.moved = true;
      if (!state.drag.moved) return;
      state.mode = 'iso';
      state.theta = state.drag.theta + dx * 0.4;
      state.phi = Math.max(5, Math.min(80, state.drag.phi - dy * 0.3));
      render();
    });
    on(svg, 'pointerup', function (e) {
      if (e.pointerId != null) delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) state.pinch = null;
      var d = state.drag;
      state.drag = null;
      if (d && !d.moved) {
        // Geometric picking (Defect 1): e.target is NOT read here
        // at all — pointer capture retargets pointerup to the svg,
        // so e.target is always the svg in a real browser and any
        // closest() lookup returns null. The tap resolves from its
        // client coordinates against the pick data recorded at
        // render time (pickAt); the svg rect converts client px to
        // svg px (the stub has no getBoundingClientRect — the
        // fallback is an origin rect, same as the live origin).
        var rect = { left: 0, top: 0 };
        try { if (svg.getBoundingClientRect) rect = svg.getBoundingClientRect() || rect; } catch (e2) { /* keep origin */ }
        var pt = { x: e.clientX - (rect.left || 0), y: e.clientY - (rect.top || 0) };
        var picked = pickAt(pt.x, pt.y);
        if (picked && picked.kind === 'column') {
          state.selected = { col: picked.member, floorIdx: picked.floorIdx };
          state.selectedBeam = null; state.selectedSlab = null; state.selectedStair = null;
          // Stage 3 Item 2 — the click point travels with the tap,
          // so the caller can anchor the member pop-up beside the
          // member that was clicked.
          if (opts.onColumnClick) opts.onColumnClick(picked.member, picked.floorIdx, { x: e.clientX, y: e.clientY });
          // Full re-render, not just the inspector: the selected
          // column's faces pick up the amber outline (#F59E0B).
          render();
          return;
        }
        if (picked && picked.kind === 'beam') {
          state.selectedBeam = { beam: picked.member, floorIdx: picked.floorIdx };
          state.selected = null; state.selectedSlab = null; state.selectedStair = null;
          if (opts.onBeamClick) opts.onBeamClick(picked.member, picked.floorIdx, { x: e.clientX, y: e.clientY });
          // Full re-render: the selected beam's faces pick up the
          // blue outline (#2563EB).
          render();
          return;
        }
        if (picked && picked.kind === 'slab') {
          state.selectedSlab = { floorIdx: picked.floorIdx, strip: picked.member.strip };
          state.selected = null; state.selectedBeam = null; state.selectedStair = null;
          // The route resolves the tap's model (x, y) to the room
          // and slab panel, and opens the same slab pop-up as the
          // plan's room tap.
          if (opts.onSlabClick) opts.onSlabClick(picked.member, { x: e.clientX, y: e.clientY });
          render();
          return;
        }
        if (picked && picked.kind === 'stair') {
          state.selectedStair = { floorIdx: picked.floorIdx, flightIdx: picked.member.flightIdx };
          state.selected = null; state.selectedBeam = null; state.selectedSlab = null;
          // The route builds the ST{fi+1}-F{idx+1} design id and
          // opens the same stair pop-up as the plan's stair tap.
          if (opts.onStairClick) opts.onStairClick(picked.member, { x: e.clientX, y: e.clientY });
          render();
          return;
        }
        // Stage 3 Item 2 — a tap on empty space (no drag, no member
        // under the pointer) is a background click: the caller
        // closes the member pop-up and clears the selection, the
        // same as the plan's background click.
        if (opts.onBackgroundClick) opts.onBackgroundClick();
      }
    });
    on(svg, 'pointercancel', function (e) {
      if (e.pointerId != null) delete pointers[e.pointerId];
      state.drag = null; state.pinch = null;
    });

    render();
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(function () { if (el._a2sFrame === state) render(); });
    }
    // Fit on resize: the fit scale is recomputed from the live width
    // on every render, so a rotation / window resize re-fits the
    // whole building instead of clipping it on a 390px phone.
    if (typeof window !== 'undefined' && window.addEventListener) {
      var resizeTimer = null;
      var onResize = function () {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () { if (el._a2sFrame === state) render(); }, 150);
      };
      window.addEventListener('resize', onResize);
      state.listeners.push([window, 'resize', onResize]);
    }

    function destroy() {
      state.listeners.forEach(function (l) {
        try { l[0].removeEventListener(l[1], l[2], l[3]); } catch (err) { /* already gone */ }
      });
      state.listeners = [];
      if (el._a2sFrame === state) delete el._a2sFrame;
      el.innerHTML = '';
    }

    return {
      setLayouts: function (layouts) { state.layouts = normLayouts(layouts); render(); },
      select: function (colId, floorIdx) {
        var lay = state.layouts[floorIdx || 0] || {};
        var col = (lay.columns || []).find(function (c) { return c.id === colId; }) || null;
        if (col) { state.selected = { col: col, floorIdx: floorIdx || 0 }; state.selectedBeam = null; state.selectedSlab = null; state.selectedStair = null; render(); }
      },
      selectBeam: function (beamId, floorIdx) {
        var lay = state.layouts[floorIdx || 0] || {};
        var bm = (lay.beams || []).find(function (b) { return b.id === beamId; }) || null;
        if (bm) { state.selectedBeam = { beam: bm, floorIdx: floorIdx || 0 }; state.selected = null; state.selectedSlab = null; state.selectedStair = null; render(); }
      },
      // Defect 1 (3D click-to-inspect): a slab strip / stair flight
      // has no member id to look up — the selection is the strip /
      // flight itself, so the handle takes (floorIdx, strip) and
      // (floorIdx, flightIdx) directly.
      selectSlab: function (floorIdx, strip) {
        state.selectedSlab = { floorIdx: floorIdx || 0, strip: strip };
        state.selected = null; state.selectedBeam = null; state.selectedStair = null; render();
      },
      selectStair: function (floorIdx, flightIdx) {
        state.selectedStair = { floorIdx: floorIdx || 0, flightIdx: flightIdx };
        state.selected = null; state.selectedBeam = null; state.selectedSlab = null; render();
      },
      // Stage 3 Item 2 — clear the selection (background tap):
      // the route's onBackgroundClick calls this so the amber /
      // blue outline leaves with the pop-up.
      deselect: function () { state.selected = null; state.selectedBeam = null; state.selectedSlab = null; state.selectedStair = null; render(); },
      setPreset: function (mode) { setPreset(mode); },
      // 3D navigation widget (31 Dec): the live view — mode, orbit
      // angles and zoom — so the cube can follow the model.
      view: function () { return { mode: state.mode, theta: state.theta, phi: state.phi, zoom: state.zoom }; },
      setWireframe: function (on) { state.wireframe = !!on; render(); },
      setSlabs: function (on) { state.showSlabs = !!on; render(); },
      setStairs: function (on) { state.showStairs = !!on; render(); },
      fit: function () { state.zoom = 1; state.mode = 'iso'; state.theta = 45; state.phi = 35; render(); },
      // 3D navigation widget (31 Dec, cube correction): drag the
      // cube itself to orbit — the same 0.4 / 0.3 factors as the
      // canvas drag, so the cube turns under the hand exactly like
      // the model does. Incremental deltas: the caller tracks the
      // last pointer position and passes each move's delta.
      orbit: function (dx, dy) {
        state.mode = 'iso';
        state.theta = (state.theta || 0) + (dx || 0) * 0.4;
        state.phi = Math.max(5, Math.min(80, (state.phi == null ? 35 : state.phi) - (dy || 0) * 0.3));
        render();
      },
      // Frame audit #1: the svg fills the worksheet — the route
      // measures the worksheet body after layout and sets the
      // height here (560 stays the fallback for direct renders).
      setHeight: function (h) {
        if (!isFinite(h) || h < 200) return;
        height = Math.round(h);
        svg.setAttribute('height', String(height));
        svg.style.height = height + 'px';
        render();
      },
      zoomBy: function (f) { state.zoom = Math.max(0.25, Math.min(4, state.zoom * (f || 1))); render(); },
      zoomPct: function () { return Math.round(state.zoom * 100); },
      destroy: destroy
    };
  }

  A2S.frame3d = { renderFrame: renderFrame };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.frame3d;
})();
