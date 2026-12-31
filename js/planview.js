/* Arch2Struct MVP — 2D plan renderer (SVG).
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
 *     onColumnClick(col)
 *     onColumnDragEnd(col, x, y, offWall)   — x,y snapped metres; offWall bool
 *     onAddClick(x, y)                       — snapped metres
 *     onBackgroundClick()
 *     onRoomClick(roomIndex)                 — tap on a room polygon
 *       (only when set; a tap in addMode still adds a column, and a
 *       column tap still selects the column — rooms never steal those)
 *     labelMode (default false) — room labelling: unlabelled rooms
 *       draw with a dashed outline so they read as "not labelled yet";
 *       labelled rooms show their name, as always.
 *     layers — { walls, columns, beams, rooms, stairs, ghosts } booleans
 *       (default all true). The toolbar carries one toggle per layer
 *       (ui-redesign-spec §3.5); a layer off hides that element class.
 *     onLayerChange(layers) — called when a toolbar toggle flips.
 *     selectedBeamId — id of the beam to highlight (like selectedId
 *       for columns).
 *     onBeamClick(beam) — tap on a beam's hit stroke. Beams are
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
 *     failBeamIds — beam ids that FAIL the design: drawn red
 *       (#DC2626), so a filtered/failed beam stands out from the
 *       normal grey beam colour — never colour alone, the member
 *       list still names the failure in words.
 *     highlightBeamIds — beam ids in the current filter/selection
 *       set: drawn amber (#D97706), distinct from both normal grey
 *       and failing red. A selected beam stays blue (#2563EB).
 *     failColumnIds — column ids that FAIL the design: drawn red.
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
  var BEAM = '#475569';
  var GRID = '#E5E7EB';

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

  function colBox(col) {
    var size = (col && col.size) || [225, 225];
    return { w: size[0] / 1000, h: size[1] / 1000 };
  }

  /* ---------- geometry helpers (metres, axis-aligned walls) ---------- */

  function floorBounds(floor) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function pt(x, y) {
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

  // Snap a point to the nearest wall intersection / endpoint (0.3 m),
  // else to the nearest wall line (0.3 m), else leave it free.
  function snapPoint(floor, x, y) {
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

  /* ---------- small CSS (scoped, so the plan works before main.css lands) ---------- */

  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('a2s-planview-style')) return;
    var s = document.createElement('style');
    s.id = 'a2s-planview-style';
    s.textContent =
      '.a2s-plan-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}' +
      '.a2s-plan-toolbar button{min-width:44px;min-height:44px;padding:6px 12px;border:1px solid #D1D5DB;border-radius:8px;background:#fff;color:#0F172A;font:inherit;cursor:pointer}' +
      '.a2s-plan-toolbar button[aria-pressed="true"]{background:#0F172A;color:#fff;border-color:#0F172A}' +
      '.a2s-plan-toolbar button:disabled{opacity:.5;cursor:default}' +
      '.a2s-zoom-readout{min-width:52px;text-align:center;font-variant-numeric:tabular-nums}' +
      '.a2s-legend{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;margin-top:8px;font-size:13px;color:#374151}' +
      '.a2s-legend span{display:inline-flex;align-items:center;gap:6px}' +
      '.a2s-legend i{display:inline-block;width:14px;height:14px;border-radius:3px;flex:none}' +
      '.a2s-plan-svg{display:block;width:100%;background:#F3F4F6;border:1px solid #E5E7EB;border-radius:12px;touch-action:none}' +
      '.a2s-plan-svg .pv-col{cursor:pointer}' +
      '.a2s-plan-svg .pv-beam{cursor:pointer}' +
      '.a2s-plan-svg .pv-room{cursor:pointer}' +
      '.a2s-plan-svg .pv-col text{pointer-events:none}';
    document.head.appendChild(s);
  }

  function legendHTML() {
    return '<div class="a2s-legend" role="note" aria-label="Plan legend">' +
      '<span><i style="background:' + NAVY + '"></i>Continuing column</span>' +
      '<span><i style="background:' + BLUE + '"></i>New column — starts here</span>' +
      '<span><i style="background:#fff;border:2px dashed ' + GREY + '"></i>Discontinued — stops below (ghost)</span>' +
      '<span><i style="background:' + NAVY + ';height:3px"></i>Wall</span>' +
      '<span><i style="background:' + BEAM + ';height:2px"></i>Beam</span>' +
      '</div>';
  }

  // Layer visibility: every key defaults on; a partial object only
  // overrides the keys it names, so older callers pass nothing.
  var LAYER_KEYS = ['walls', 'columns', 'beams', 'rooms', 'stairs', 'ghosts'];
  var LAYER_LABELS = { walls: 'Walls', columns: 'Columns', beams: 'Beams', rooms: 'Rooms', stairs: 'Stairs', ghosts: 'Ghosts' };
  function layerState(layers) {
    var out = {};
    LAYER_KEYS.forEach(function (k) { out[k] = true; });
    if (layers && typeof layers === 'object') {
      LAYER_KEYS.forEach(function (k) { if (layers[k] != null) out[k] = !!layers[k]; });
    }
    return out;
  }

  /* ---------- main renderer ---------- */

  function renderPlan(svgEl, floor, layout, opts) {
    opts = opts || {};
    var interactive = opts.interactive !== false;
    var showControls = opts.controls !== false;
    var height = opts.height || 520;

    if (svgEl._a2sPlan && svgEl._a2sPlan.destroy) svgEl._a2sPlan.destroy();

    injectStyle();

    var state = {
      floor: floor || { walls: [], rooms: [] },
      layout: layout || { columns: [], beams: [], warnings: [] },
      opts: opts,
      k: 40, fitK: 40, tx: 0, ty: 0,
      showGrid: opts.showGrid !== false,
      selectedId: opts.selectedId || null,
      selectedBeamId: opts.selectedBeamId || null,
      highlightNew: !!opts.highlightNew,
      layers: layerState(opts.layers),
      addMode: !!opts.addMode,
      drag: null, pan: null, roomTap: null, beamTap: null,
      listeners: [], toolbarEl: null, legendEl: null
    };
    svgEl._a2sPlan = state;

    svgEl.setAttribute('class', 'a2s-plan-svg');
    svgEl.setAttribute('height', String(height));
    svgEl.setAttribute('role', 'img');
    svgEl.setAttribute('aria-label', 'Structural plan');
    svgEl.style.height = height + 'px';

    function on(el, type, fn, options) {
      el.addEventListener(type, fn, options);
      state.listeners.push([el, type, fn, options]);
    }

    /* ----- toolbar + legend ----- */
    var readoutEl = null, gridBtn = null;
    if (showControls) {
      var host = opts.controlsEl || null;
      var toolbar = document.createElement('div');
      toolbar.className = 'a2s-plan-toolbar';
      toolbar.setAttribute('role', 'toolbar');
      toolbar.setAttribute('aria-label', 'Plan controls');
      toolbar.innerHTML =
        '<button type="button" data-act="zoom-out" aria-label="Zoom out">&minus;</button>' +
        '<span class="a2s-zoom-readout" aria-live="polite">100%</span>' +
        '<button type="button" data-act="zoom-in" aria-label="Zoom in">+</button>' +
        '<button type="button" data-act="reset">Reset</button>' +
        '<button type="button" data-act="fit">Fit to width</button>' +
        '<button type="button" data-act="grid" aria-pressed="' + (state.showGrid ? 'true' : 'false') + '">Grid</button>' +
        LAYER_KEYS.map(function (k) {
          return '<button type="button" data-layer="' + k + '" aria-pressed="' + (state.layers[k] ? 'true' : 'false') + '" aria-label="Show or hide ' + LAYER_LABELS[k].toLowerCase() + '">' + LAYER_LABELS[k] + '</button>';
        }).join('');
      readoutEl = toolbar.querySelector('.a2s-zoom-readout');
      gridBtn = toolbar.querySelector('[data-act="grid"]');
      var legend = document.createElement('div');
      legend.innerHTML = legendHTML();
      if (host) {
        host.appendChild(toolbar);
        host.appendChild(legend.firstChild);
      } else {
        svgEl.parentNode.insertBefore(toolbar, svgEl);
        svgEl.parentNode.insertBefore(legend.firstChild, svgEl.nextSibling);
      }
      state.toolbarEl = toolbar;
      state.legendEl = legend.firstChild;
      on(toolbar.querySelector('[data-act="zoom-out"]'), 'click', function () { zoomBy(1 / 1.25); });
      on(toolbar.querySelector('[data-act="zoom-in"]'), 'click', function () { zoomBy(1.25); });
      on(toolbar.querySelector('[data-act="reset"]'), 'click', function () { resetView(); });
      on(toolbar.querySelector('[data-act="fit"]'), 'click', function () { fit(); });
      on(gridBtn, 'click', function () {
        state.showGrid = !state.showGrid;
        gridBtn.setAttribute('aria-pressed', state.showGrid ? 'true' : 'false');
        render();
      });
      toolbar.querySelectorAll('[data-layer]').forEach(function (b) {
        on(b, 'click', function () {
          var key = b.getAttribute('data-layer');
          state.layers[key] = !state.layers[key];
          b.setAttribute('aria-pressed', state.layers[key] ? 'true' : 'false');
          if (opts.onLayerChange) opts.onLayerChange(layerState(state.layers));
          render();
        });
      });
    }

    /* ----- drawing ----- */
    function render() {
      var b = floorBounds(state.floor);
      var hit = 44 / state.k; // 44px hit area in metres
      var s = '';
      s += '<g class="pv-viewport" transform="translate(' + fmt(state.tx, 1) + ',' + fmt(state.ty, 1) + ') scale(' + fmt(state.k, 3) + ')">';
      if (state.showGrid) {
        s += '<g stroke="' + GRID + '" stroke-width="0.02">';
        for (var gx = Math.floor(b.minX); gx <= Math.ceil(b.maxX); gx++) {
          s += '<line x1="' + gx + '" y1="' + fmt(b.minY - 1, 2) + '" x2="' + gx + '" y2="' + fmt(b.maxY + 1, 2) + '"/>';
        }
        for (var gy = Math.floor(b.minY); gy <= Math.ceil(b.maxY); gy++) {
          s += '<line x1="' + fmt(b.minX - 1, 2) + '" y1="' + gy + '" x2="' + fmt(b.maxX + 1, 2) + '" y2="' + gy + '"/>';
        }
        s += '</g>';
      }
      if (state.layers.rooms) (state.floor.rooms || []).forEach(function (r, ri) {
        var poly = (r.polygon || []).map(function (p) { return fmt(p[0], 2) + ',' + fmt(p[1], 2); }).join(' ');
        // Tappable rooms (room labelling): the polygon carries the
        // room index only when a room-click handler is set. In label
        // mode an unlabelled room draws dashed — "not labelled yet",
        // never colour alone. The name text never intercepts the tap
        // (pointer-events none), so tapping the name taps the room.
        var roomAttrs = opts.onRoomClick ? ' data-room-idx="' + ri + '" class="pv-room"' : '';
        var roomDash = (opts.labelMode && (!r.type || r.type === 'Unlabelled')) ? ' stroke-dasharray="0.18 0.12"' : '';
        if (poly) s += '<polygon points="' + poly + '" fill="#EEF2FF" stroke="#C7D2FE" stroke-width="0.02"' + roomDash + roomAttrs + '/>';
        if (r.labelAt) {
          s += '<text x="' + fmt(r.labelAt[0], 2) + '" y="' + fmt(r.labelAt[1], 2) + '" font-size="0.34" font-weight="600" fill="#334155" text-anchor="middle" pointer-events="none">' + esc(r.name || r.type || '') + '</text>';
        }
      });
      if (state.layers.walls) (state.floor.walls || []).forEach(function (w) {
        s += '<line x1="' + fmt(w.x1, 2) + '" y1="' + fmt(w.y1, 2) + '" x2="' + fmt(w.x2, 2) + '" y2="' + fmt(w.y2, 2) + '" stroke="' + NAVY + '" stroke-width="0.07" stroke-linecap="square"/>';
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
        var flights = state.floor.stairs || [];
        var byStair = {};
        flights.forEach(function (f) {
          var k = String(f.stairId != null ? f.stairId : 0);
          (byStair[k] = byStair[k] || []).push(f);
        });
        Object.keys(byStair).forEach(function (k) {
          var group = byStair[k];
          if (group.length < 2) return;
          var minX0 = Math.min.apply(null, group.map(function (f) { return f.x0; }));
          var maxX1 = Math.max.apply(null, group.map(function (f) { return f.x1; }));
          var minY0 = Math.min.apply(null, group.map(function (f) { return f.y0; }));
          var maxY1 = Math.max.apply(null, group.map(function (f) { return f.y1; }));
          var maxW = Math.max.apply(null, group.map(function (f) { return f.orientation === 'h' ? (f.x1 - f.x0) : (f.y1 - f.y0); }));
          var f0 = group[0];
          var lx0, ly0, lw, lh;
          if (f0.orientation === 'h' && f0.direction === '+y') { lx0 = minX0; ly0 = maxY1; lw = maxX1 - minX0; lh = maxW; }
          else if (f0.orientation === 'h' && f0.direction === '-y') { lx0 = minX0; ly0 = minY0 - maxW; lw = maxX1 - minX0; lh = maxW; }
          else if (f0.orientation === 'v' && f0.direction === '+x') { lx0 = maxX1; ly0 = minY0; lw = maxW; lh = maxY1 - minY0; }
          else if (f0.orientation === 'v' && f0.direction === '-x') { lx0 = minX0 - maxW; ly0 = minY0; lw = maxW; lh = maxY1 - minY0; }
          else return;
          s += '<rect x="' + fmt(lx0, 2) + '" y="' + fmt(ly0, 2) + '" width="' + fmt(lw, 2) + '" height="' + fmt(lh, 2) + '" fill="#DBEAFE" stroke="' + BLUE + '" stroke-width="0.04"/>';
        });
        flights.forEach(function (f) {
          s += '<rect x="' + fmt(f.x0, 2) + '" y="' + fmt(f.y0, 2) + '" width="' + fmt(f.x1 - f.x0, 2) + '" height="' + fmt(f.y1 - f.y0, 2) + '" fill="none" stroke="' + BLUE + '" stroke-width="0.05"/>';
          (f.lines || []).forEach(function (l) {
            s += '<line x1="' + fmt(l.x1, 2) + '" y1="' + fmt(l.y1, 2) + '" x2="' + fmt(l.x2, 2) + '" y2="' + fmt(l.y2, 2) + '" stroke="' + BLUE + '" stroke-width="0.05" stroke-linecap="square"/>';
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
          s += '<line x1="' + fmt(ax1, 2) + '" y1="' + fmt(ay1, 2) + '" x2="' + fmt(ax2, 2) + '" y2="' + fmt(ay2, 2) + '" stroke="' + BLUE + '" stroke-width="0.05"/>';
          s += '<polygon points="' + fmt(bx1, 2) + ',' + fmt(by1, 2) + ' ' + fmt(bx2, 2) + ',' + fmt(by2, 2) + ' ' + fmt(hx, 2) + ',' + fmt(hy, 2) + '" fill="' + BLUE + '"/>';
          var lx, ly;
          if (f.orientation === 'h') {
            lx = (f.x0 + f.x1) / 2;
            ly = f.direction === '-y' ? f.y0 : f.y1;
          } else {
            lx = f.direction === '-x' ? f.x0 : f.x1;
            ly = (f.y0 + f.y1) / 2;
          }
          s += '<text x="' + fmt(lx, 2) + '" y="' + fmt(ly, 2) + '" font-size="0.34" font-weight="600" fill="' + BLUE + '" text-anchor="middle">UP</text>';
        });
      }
      if (state.layers.beams) (state.layout.beams || []).forEach(function (bm) {
        // Beams are tappable like columns (ui-redesign-spec §3.5): a
        // wide invisible hit stroke carries the tap, so a 50 mm beam
        // line is still a 44 px target; the visible line never
        // intercepts anything. data-floor is the beam's floor index.
        // Colour (never colour alone — the list names pass/fail in
        // words): normal beam grey #475569; failing beam red #DC2626;
        // filtered-set beam amber #D97706; selected beam blue #2563EB.
        var selBm = state.selectedBeamId === bm.id;
        var failBm = (opts.failBeamIds || []).indexOf(bm.id) !== -1;
        var hiBm = (opts.highlightBeamIds || []).indexOf(bm.id) !== -1;
        var bmStroke = selBm ? BLUE : failBm ? '#DC2626' : hiBm ? '#D97706' : BEAM;
        var bmWidth = selBm ? '0.14' : (failBm || hiBm) ? '0.09' : '0.05';
        s += '<g class="pv-beam" data-beam-id="' + esc(bm.id) + '" data-floor="' + (bm.floor != null ? bm.floor : '') + '">';
        s += '<line x1="' + fmt(bm.x1, 2) + '" y1="' + fmt(bm.y1, 2) + '" x2="' + fmt(bm.x2, 2) + '" y2="' + fmt(bm.y2, 2) + '" stroke="rgba(0,0,0,0)" stroke-width="' + fmt(hit, 3) + '" pointer-events="stroke"/>';
        if (selBm) s += '<line x1="' + fmt(bm.x1, 2) + '" y1="' + fmt(bm.y1, 2) + '" x2="' + fmt(bm.x2, 2) + '" y2="' + fmt(bm.y2, 2) + '" stroke="' + BLUE + '" stroke-width="0.14" stroke-linecap="round"/>';
        s += '<line x1="' + fmt(bm.x1, 2) + '" y1="' + fmt(bm.y1, 2) + '" x2="' + fmt(bm.x2, 2) + '" y2="' + fmt(bm.y2, 2) + '" stroke="' + bmStroke + '" stroke-width="' + bmWidth + '"/>';
        s += '</g>';
      });
      if (state.layers.columns) (state.layout.columns || []).forEach(function (col) {
        var box = colBox(col);
        // A column with status "discontinued" is a REAL column on this
        // floor (it exists here; it just has no column above it). Only
        // layout.ghosts entries are drawn as grey dashed ghosts.
        // Failing column (design): red #DC2626, distinct from the
        // normal navy/blue — the list still names the failure in words.
        var failCol = (opts.failColumnIds || []).indexOf(col.id) !== -1;
        var fill = failCol ? '#DC2626' : col.status === 'new' ? BLUE : NAVY;
        var stroke = failCol ? '#991B1B' : fill;
        var dash = '';
        var sel = state.selectedId === col.id;
        var labelFill = NAVY;
        s += '<g class="pv-col" data-col-id="' + esc(col.id) + '" transform="translate(' + fmt(col.x, 2) + ',' + fmt(col.y, 2) + ')">';
        s += '<rect class="pv-col-hit" x="' + fmt(-hit / 2, 3) + '" y="' + fmt(-hit / 2, 3) + '" width="' + fmt(hit, 3) + '" height="' + fmt(hit, 3) + '" fill="transparent"/>';
        if (sel) s += '<rect x="' + fmt(-box.w / 2 - 0.09, 3) + '" y="' + fmt(-box.h / 2 - 0.09, 3) + '" width="' + fmt(box.w + 0.18, 3) + '" height="' + fmt(box.h + 0.18, 3) + '" fill="none" stroke="' + BLUE + '" stroke-width="0.05"/>';
        // Continuity highlight (editor chip): new columns get an
        // amber ring so they can be pointed at on the plan.
        if (state.highlightNew && col.status === 'new') s += '<rect x="' + fmt(-box.w / 2 - 0.16, 3) + '" y="' + fmt(-box.h / 2 - 0.16, 3) + '" width="' + fmt(box.w + 0.32, 3) + '" height="' + fmt(box.h + 0.32, 3) + '" fill="none" stroke="#F59E0B" stroke-width="0.07"/>';
        s += '<rect x="' + fmt(-box.w / 2, 3) + '" y="' + fmt(-box.h / 2, 3) + '" width="' + fmt(box.w, 3) + '" height="' + fmt(box.h, 3) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="0.03"' + dash + '/>';
        s += '<text x="0" y="' + fmt(-box.h / 2 - 0.12, 3) + '" font-size="0.3" font-weight="600" fill="' + NAVY + '" text-anchor="middle">' + esc(col.id) + '</text>';
        s += '</g>';
      });
      // Discontinued ghosts supplied separately (layout.ghosts) — upper floor.
      if (state.layers.ghosts) (state.layout.ghosts || []).forEach(function (g) {
        var box = colBox(g);
        s += '<g class="pv-col" data-ghost-id="' + esc(g.id) + '" transform="translate(' + fmt(g.x, 2) + ',' + fmt(g.y, 2) + ')">';
        s += '<rect x="' + fmt(-box.w / 2, 3) + '" y="' + fmt(-box.h / 2, 3) + '" width="' + fmt(box.w, 3) + '" height="' + fmt(box.h, 3) + '" fill="#F3F4F6" stroke="' + GREY + '" stroke-width="0.03" stroke-dasharray="0.12 0.08"/>';
        s += '<text x="0" y="' + fmt(-box.h / 2 - 0.12, 3) + '" font-size="0.3" font-weight="600" fill="' + NAVY + '" text-anchor="middle">' + esc(g.id) + '</text>';
        s += '<text x="0" y="' + fmt(box.h / 2 + 0.32, 3) + '" font-size="0.22" fill="#6B7280" text-anchor="middle">stops below</text>';
        s += '</g>';
      });
      s += '</g>';
      svgEl.innerHTML = s;
      updateReadout();
    }

    function updateReadout() {
      if (readoutEl) readoutEl.textContent = Math.round((state.k / state.fitK) * 100) + '%';
    }

    function applyTransform() {
      var vp = svgEl.querySelector('.pv-viewport');
      if (vp) vp.setAttribute('transform', 'translate(' + fmt(state.tx, 1) + ',' + fmt(state.ty, 1) + ') scale(' + fmt(state.k, 3) + ')');
      updateReadout();
    }

    function measure() {
      var w = svgEl.clientWidth || (svgEl.parentNode && svgEl.parentNode.clientWidth) || 800;
      return { w: w, h: height };
    }

    function fit() {
      var m = measure();
      var b = floorBounds(state.floor);
      var bw = Math.max(b.maxX - b.minX, 0.5), bh = Math.max(b.maxY - b.minY, 0.5);
      var k = Math.min((m.w - 48) / bw, (m.h - 48) / bh);
      state.fitK = k;
      state.k = k;
      state.tx = (m.w - bw * k) / 2 - b.minX * k;
      state.ty = (m.h - bh * k) / 2 - b.minY * k;
      render();
    }

    function zoomBy(factor) {
      var m = measure();
      var cx = m.w / 2, cy = m.h / 2;
      var nk = Math.max(state.fitK * 0.25, Math.min(state.fitK * 8, state.k * factor));
      // Keep the centre fixed.
      state.tx = cx - (cx - state.tx) * (nk / state.k);
      state.ty = cy - (cy - state.ty) * (nk / state.k);
      state.k = nk;
      render();
    }

    function resetView() { fit(); }

    /* ----- pointer handling: pan, column drag, add click ----- */
    function toMetres(e) {
      var r = svgEl.getBoundingClientRect();
      return { x: (e.clientX - r.left - state.tx) / state.k, y: (e.clientY - r.top - state.ty) / state.k };
    }

    function findCol(id) {
      return (state.layout.columns || []).find(function (c) { return c.id === id; }) || null;
    }

    function findBeam(id) {
      return (state.layout.beams || []).find(function (b) { return b.id === id; }) || null;
    }

    if (interactive) {
      on(svgEl, 'pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        var colEl = e.target.closest ? e.target.closest('[data-col-id]') : null;
        if (colEl) {
          var col = findCol(colEl.getAttribute('data-col-id'));
          if (!col) return;
          var m = toMetres(e);
          state.drag = { col: col, el: colEl, startX: m.x, startY: m.y, origX: col.x, origY: col.y, moved: false, snap: null };
          try { svgEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
          e.preventDefault();
          return;
        }
        var ghostEl = e.target.closest ? e.target.closest('[data-ghost-id]') : null;
        if (ghostEl) return; // ghosts are not draggable / selectable
        // Beam tap: record the beam under the pointer, like a room
        // tap below. The pan still starts — a drag pans as usual and
        // the tap only fires when the pointer never moved. A column
        // tap above already returned, so a beam tap can never steal
        // a column selection or drag.
        state.beamTap = null;
        if (opts.onBeamClick) {
          var beamEl = e.target.closest ? e.target.closest('[data-beam-id]') : null;
          if (beamEl) {
            var bm = findBeam(beamEl.getAttribute('data-beam-id'));
            if (bm) state.beamTap = { beam: bm };
          }
        }
        // Room tap (labelling): record the room under the pointer.
        // The pan still starts — a drag pans as usual and the tap
        // only fires when the pointer never moved (see pointerup).
        // A column tap above already returned, so a room tap can
        // never steal a column selection or drag.
        state.roomTap = null;
        if (opts.onRoomClick) {
          var roomEl = e.target.closest ? e.target.closest('[data-room-idx]') : null;
          if (roomEl) state.roomTap = { idx: Number(roomEl.getAttribute('data-room-idx')) };
        }
        state.pan = { x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, moved: false };
        try { svgEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      });

      on(svgEl, 'pointermove', function (e) {
        // Workbench status bar (Stage A): report the pointer in
        // model metres so the cursor X/Y can go live. Read-only —
        // it never changes the pan/drag behaviour below.
        if (opts.onCursorMove) {
          try { opts.onCursorMove(toMetres(e)); } catch (err) { /* reporting only */ }
        }
        if (state.drag) {
          var m = toMetres(e);
          var snap = snapPoint(state.floor, m.x, m.y);
          state.drag.snap = snap;
          if (Math.hypot(m.x - state.drag.startX, m.y - state.drag.startY) > 0.05) state.drag.moved = true;
          state.drag.el.setAttribute('transform', 'translate(' + fmt(snap.x, 2) + ',' + fmt(snap.y, 2) + ')');
          return;
        }
        if (state.pan) {
          var dx = e.clientX - state.pan.x, dy = e.clientY - state.pan.y;
          if (Math.abs(dx) + Math.abs(dy) > 2) state.pan.moved = true;
          state.tx = state.pan.tx + dx;
          state.ty = state.pan.ty + dy;
          applyTransform();
        }
      });

      on(svgEl, 'pointerup', function (e) {
        if (state.drag) {
          var d = state.drag;
          state.drag = null;
          if (d.moved && d.snap) {
            var nw = nearestWall(state.floor, d.snap.x, d.snap.y);
            var offWall = !nw || nw.d > 0.05;
            if (opts.onColumnDragEnd) opts.onColumnDragEnd(d.col, d.snap.x, d.snap.y, offWall);
          } else if (opts.onColumnClick) {
            opts.onColumnClick(d.col);
          }
          return;
        }
        if (state.pan) {
          var wasPan = state.pan.moved;
          state.pan = null;
          if (!wasPan) {
            var m = toMetres(e);
            if (state.addMode && opts.onAddClick) {
              var snap = snapPoint(state.floor, m.x, m.y);
              opts.onAddClick(snap.x, snap.y);
            } else if (state.beamTap && opts.onBeamClick) {
              // Beam wins over the room underneath it (a beam runs
              // along a wall / across a room); column already won
              // above by returning early from pointerdown.
              var bt = state.beamTap;
              state.beamTap = null;
              state.roomTap = null;
              opts.onBeamClick(bt.beam);
            } else if (state.roomTap && opts.onRoomClick) {
              var rt = state.roomTap;
              state.roomTap = null;
              opts.onRoomClick(rt.idx);
            } else if (opts.onBackgroundClick) {
              opts.onBackgroundClick();
            }
          }
          state.roomTap = null;
          state.beamTap = null;
        }
      });

      on(svgEl, 'pointercancel', function () { state.drag = null; state.pan = null; state.roomTap = null; state.beamTap = null; });
    }

    function destroy() {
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

    return {
      setLayout: function (lay, fl) {
        if (fl) state.floor = fl;
        if (lay) state.layout = lay;
        render();
      },
      setSelected: function (id) { state.selectedId = id; render(); },
      setSelectedBeam: function (id) { state.selectedBeamId = id; render(); },
      setLayers: function (layers) { state.layers = layerState(layers); render(); },
      setHighlightNew: function (b) { state.highlightNew = !!b; render(); },
      setAddMode: function (b) { state.addMode = !!b; },
      zoomIn: function () { zoomBy(1.25); },
      zoomOut: function () { zoomBy(1 / 1.25); },
      zoomPct: function () { return Math.round((state.k / state.fitK) * 100); },
      reset: resetView,
      fit: fit,
      destroy: destroy
    };
  }

  A2S.planview = {
    renderPlan: renderPlan,
    snapPoint: snapPoint,
    STATUS_LABELS: {
      continuing: 'Continuing column',
      'new': 'New column — starts here',
      discontinued: 'Discontinued — stops below (ghost)'
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.planview;
})();
