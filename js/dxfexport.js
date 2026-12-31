/* Arch2Struct MVP — DXF writers.
 *
 * exportProtaDXF(project, layoutsByFloor, prefs, opts) -> string
 *   ProtaStructure-friendly DXF. Two layers only:
 *     AXES    — LINE gridlines through every column centre-line, labelled
 *               A, B, C, ... (vertical) and 1, 2, 3, ... (horizontal).
 *               Labels are never blank; past Z they run AA, AB, ...
 *     COLUMNS — each column as one CLOSED LWPOLYLINE rectangle on this
 *               ONE unique layer. Two axes intersect inside every column
 *               (axes run through every column centre, so this holds by
 *               construction).
 *   Beams are NOT exported as DXF members for Prota import. Phase G
 *   adds a BEAMS-REF layer: beam centrelines for reference only
 *   (Prota's guidance says model beams natively — the DXF beams are
 *   reference only, labelled as such, never presented as importable
 *   members). opts.floorIndex exports exactly one floor.
 *
 * exportDrawingDXF(project, layoutsByFloor, prefs, opts) -> string
 *   Structural drawing DXF for visual checking: walls + columns + beams
 *   + labels (column ids, sizes) + room names. Discontinued ghosts appear
 *   here ONLY as labelled ghost annotations on the GHOSTS layer, never as
 *   columns. Phase G adds a FOOTINGS layer (pad outlines, from
 *   opts.design when supplied) and a STAIRS layer (already there).
 *   opts.floorIndex exports exactly one floor.
 *
 * Both writers use metres ($INSUNITS 6). Deterministic output.
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  function fmt(n, d) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    var p = Math.pow(10, d == null ? 3 : d);
    return String(Math.round(v * p) / p);
  }

  // Room text for the drawing DXF (room labelling): the room's name
  // plus its use when they differ — e.g. "Mum's room — Bedroom" for
  // a typed name, "Bedroom" when the label IS the use, 'Unlabelled'
  // when the room has no label. The plan view shows the same name.
  function roomLabelText(r) {
    var name = (r && r.name) || '';
    var type = (r && r.type) || '';
    if (!name) return type || '';
    if (type && type !== 'Unlabelled' && name !== type) return name + ' — ' + type;
    return name || type;
  }

  function normLayouts(layoutsByFloor) {
    if (!layoutsByFloor) return [];
    if (Array.isArray(layoutsByFloor)) return layoutsByFloor;
    if (Array.isArray(layoutsByFloor.layouts)) return layoutsByFloor.layouts;
    if (layoutsByFloor.columns) return [layoutsByFloor];
    var out = [];
    Object.keys(layoutsByFloor).sort(function (a, b) { return Number(a) - Number(b); })
      .forEach(function (k) { out.push(layoutsByFloor[k]); });
    return out;
  }

  // 0 -> A, 25 -> Z, 26 -> AA, 27 -> AB, ...
  function columnLabel(i) {
    var s = '';
    var n = i;
    do {
      s = String.fromCharCode(65 + (n % 26)) + s;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return s;
  }

  /* ---------- minimal DXF writer ---------- */

  function DXF() {
    this.body = [];
  }
  DXF.prototype.code = function (c, v) {
    var cs = String(c);
    while (cs.length < 3) cs = ' ' + cs;
    this.body.push(cs);
    this.body.push(String(v));
  };
  DXF.prototype.section = function (name) {
    this.code(0, 'SECTION');
    this.code(2, name);
  };
  DXF.prototype.endSection = function () { this.code(0, 'ENDSEC'); };
  DXF.prototype.line = function (layer, x1, y1, x2, y2) {
    this.code(0, 'LINE');
    this.code(8, layer);
    this.code(10, fmt(x1)); this.code(20, fmt(y1)); this.code(30, '0');
    this.code(11, fmt(x2)); this.code(21, fmt(y2)); this.code(31, '0');
  };
  DXF.prototype.text = function (layer, x, y, height, value) {
    this.code(0, 'TEXT');
    this.code(8, layer);
    this.code(10, fmt(x)); this.code(20, fmt(y)); this.code(30, '0');
    this.code(40, fmt(height));
    this.code(1, value);
  };
  DXF.prototype.lwpoly = function (layer, pts, closed) {
    this.code(0, 'LWPOLYLINE');
    this.code(8, layer);
    this.code(90, pts.length);
    this.code(70, closed ? 1 : 0);
    pts.forEach(function (p) {
      this.code(10, fmt(p[0]));
      this.code(20, fmt(p[1]));
    }, this);
  };
  DXF.prototype.toString = function () { return this.body.join('\n') + '\n'; };

  function headerAndTables(layers) {
    var d = new DXF();
    d.section('HEADER');
    d.code(9, '$ACADVER'); d.code(1, 'AC1009');
    d.code(9, '$INSUNITS'); d.code(70, 6); // metres
    d.endSection();
    d.section('TABLES');
    d.code(0, 'TABLE'); d.code(2, 'LAYER'); d.code(70, layers.length);
    layers.forEach(function (name) {
      d.code(0, 'LAYER');
      d.code(2, name);
      d.code(70, 0);
      d.code(62, 7);
      d.code(6, 'Continuous');
    });
    d.code(0, 'ENDTAB');
    d.endSection();
    return d;
  }

  function allColumns(layouts) {
    var cols = [];
    layouts.forEach(function (lay, fi) {
      // Every entry in layout.columns is a real column on its storey,
      // including "discontinued" ones (real here, no column above).
      // Ghosts live in layout.ghosts and are never columns here.
      (lay.columns || []).forEach(function (c) {
        cols.push({ col: c, floorIdx: fi });
      });
    });
    return cols;
  }

  function uniqueSorted(values) {
    var seen = {};
    var out = [];
    values.forEach(function (v) {
      var k = Math.round(v * 100) / 100;
      if (!seen[k]) { seen[k] = true; out.push(k); }
    });
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /* ---------- Prota-friendly DXF ---------- */

  function exportProtaDXF(project, layoutsByFloor, prefs, opts) {
    opts = opts || {};
    prefs = prefs || (project && project.prefs) || {};
    var layouts = normLayouts(layoutsByFloor);
    if (opts.floorIndex != null) layouts = layouts.filter(function (l, i) { return i === opts.floorIndex; });
    var cols = allColumns(layouts);
    var d = headerAndTables(['AXES', 'COLUMNS', 'BEAMS-REF']);
    d.section('ENTITIES');

    var xs = uniqueSorted(cols.map(function (c) { return c.col.x; }));
    var ys = uniqueSorted(cols.map(function (c) { return c.col.y; }));
    var minX = xs.length ? xs[0] : 0, maxX = xs.length ? xs[xs.length - 1] : 10;
    var minY = ys.length ? ys[0] : 0, maxY = ys.length ? ys[ys.length - 1] : 8;
    var ext = 1.5;

    // Vertical gridlines (x = constant) labelled A, B, C, ..., AA, AB, ...
    xs.forEach(function (x, i) {
      d.line('AXES', x, minY - ext, x, maxY + ext);
      d.text('AXES', x + 0.12, maxY + ext - 0.35, 0.35, columnLabel(i));
      d.text('AXES', x + 0.12, minY - ext + 0.12, 0.35, columnLabel(i));
    });
    // Horizontal gridlines (y = constant) labelled 1, 2, 3, ...
    ys.forEach(function (y, i) {
      d.line('AXES', minX - ext, y, maxX + ext, y);
      d.text('AXES', maxX + ext - 0.55, y + 0.12, 0.35, String(i + 1));
      d.text('AXES', minX - ext + 0.12, y + 0.12, 0.35, String(i + 1));
    });

    // Columns: one CLOSED LWPOLYLINE rectangle each, on the COLUMNS layer.
    cols.forEach(function (entry) {
      var c = entry.col;
      var size = c.size || prefs.colSize || [225, 225];
      var hw = size[0] / 2000, hh = size[1] / 2000;
      d.lwpoly('COLUMNS', [
        [c.x - hw, c.y - hh], [c.x + hw, c.y - hh],
        [c.x + hw, c.y + hh], [c.x - hw, c.y + hh]
      ], true);
    });

    // Beam centrelines, reference only (never importable members).
    layouts.forEach(function (lay) {
      (lay.beams || []).forEach(function (bm) {
        d.line('BEAMS-REF', bm.x1, bm.y1, bm.x2, bm.y2);
      });
    });
    if (layouts.length) d.text('BEAMS-REF', minX, maxY + 2.2, 0.35, 'BEAMS-REF: centrelines for reference only - model beams natively in ProtaStructure');

    d.endSection();
    d.code(0, 'EOF');
    return d.toString();
  }

  /* ---------- structural drawing DXF (visual checking) ---------- */

  function exportDrawingDXF(project, layoutsByFloor, prefs, opts) {
    opts = opts || {};
    prefs = prefs || (project && project.prefs) || {};
    var layouts = normLayouts(layoutsByFloor);
    var storeys = (project && project.storeys) || [];
    var design = opts.design || null;
    var floorIdxs = layouts.map(function (l, i) { return i; });
    if (opts.floorIndex != null) floorIdxs = floorIdxs.filter(function (i) { return i === opts.floorIndex; });
    var d = headerAndTables(['WALLS', 'COLUMNS', 'BEAMS', 'LABELS', 'ROOMS', 'GHOSTS', 'STAIRS', 'FOOTINGS']);
    d.section('ENTITIES');

    floorIdxs.forEach(function (fi) {
      var floor = storeys[fi] || {};
      var lay = layouts[fi] || { columns: [], beams: [] };
      var dy = 0; // all floors drawn at their real plan coordinates (one drawing per project, floors overlaid by storey label below)
      // Walls
      (floor.walls || []).forEach(function (w) {
        d.line('WALLS', w.x1, w.y1 + dy, w.x2, w.y2 + dy);
      });
      // Stair treads + UP label (stairs are kept in their own channel by
      // cleanup — never walls, never dropped; see js/cleanup.js).
      (floor.stairs || []).forEach(function (f) {
        (f.lines || []).forEach(function (l) {
          d.line('STAIRS', l.x1, l.y1 + dy, l.x2, l.y2 + dy);
        });
        var upX, upY;
        if (f.orientation === 'h') { upX = (f.x0 + f.x1) / 2; upY = (f.direction === '+y' ? f.y1 : f.y0); }
        else { upX = (f.direction === '+x' ? f.x1 : f.x0); upY = (f.y0 + f.y1) / 2; }
        d.text('STAIRS', upX, upY + dy, 0.35, 'UP');
      });
      // Room names (label + use — see roomLabelText)
      (floor.rooms || []).forEach(function (r) {
        if (r.labelAt) d.text('ROOMS', r.labelAt[0], r.labelAt[1] + dy, 0.35, roomLabelText(r));
      });
      // Storey label
      d.text('LABELS', 0, (floor.walls && floor.walls.length ? Math.min.apply(null, floor.walls.map(function (w) { return Math.min(w.y1, w.y2); })) : 0) - 1.2, 0.4, floor.name || ('Floor ' + (fi + 1)));
      // Beams
      (lay.beams || []).forEach(function (bm) {
        d.line('BEAMS', bm.x1, bm.y1 + dy, bm.x2, bm.y2 + dy);
      });
      // Columns + labels (every entry is a real column on this storey,
      // including "discontinued" ones — they exist here, they just stop).
      (lay.columns || []).forEach(function (c) {
        var size = c.size || prefs.colSize || [225, 225];
        var hw = size[0] / 2000, hh = size[1] / 2000;
        d.lwpoly('COLUMNS', [
          [c.x - hw, c.y - hh + dy], [c.x + hw, c.y - hh + dy],
          [c.x + hw, c.y + hh + dy], [c.x - hw, c.y + hh + dy]
        ], true);
        var label = c.id + ' ' + size[0] + 'x' + size[1];
        if (c.status === 'new') label += ' (new - starts here)';
        d.text('LABELS', c.x + hw + 0.1, c.y + dy, 0.3, label);
      });
      // Discontinued ghosts: labelled annotations ONLY, never columns.
      var ghosts = lay.ghosts || [];
      // Also derive from columns below with no column above.
      if (fi > 0) {
        var below = (layouts[fi - 1] || { columns: [] }).columns || [];
        below.forEach(function (bc) {
          var above = (lay.columns || []).some(function (c) { return Math.hypot(c.x - bc.x, c.y - bc.y) <= 0.15; });
          if (!above && !ghosts.some(function (g) { return g.id === bc.id; })) ghosts.push(bc);
        });
      }
      ghosts.forEach(function (g) {
        var size = g.size || prefs.colSize || [225, 225];
        var hw = size[0] / 2000, hh = size[1] / 2000;
        d.lwpoly('GHOSTS', [
          [g.x - hw, g.y - hh + dy], [g.x + hw, g.y - hh + dy],
          [g.x + hw, g.y + hh + dy], [g.x - hw, g.y + hh + dy]
        ], true);
        d.text('GHOSTS', g.x + hw + 0.1, g.y + dy, 0.3, g.id + ' - discontinued, stops below (ghost, not a column)');
      });
      // Footing outlines (ground floor only, from the design when run).
      if (fi === 0 && design && design.footings && design.footings.footings) {
        design.footings.footings.forEach(function (f) {
          var hw = f.L / 2000, hh = f.B / 2000;
          d.lwpoly('FOOTINGS', [
            [f.x - hw, f.y - hh + dy], [f.x + hw, f.y - hh + dy],
            [f.x + hw, f.y + hh + dy], [f.x - hw, f.y + hh + dy]
          ], true);
          d.text('FOOTINGS', f.x + hw + 0.1, f.y + dy, 0.3, f.id + ' ' + f.L + 'x' + f.B + 'x' + f.h);
        });
      }
    });

    d.endSection();
    d.code(0, 'EOF');
    return d.toString();
  }

  A2S.dxfexport = {
    exportProtaDXF: exportProtaDXF,
    exportDrawingDXF: exportDrawingDXF,
    columnLabel: columnLabel
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.dxfexport;
})();
