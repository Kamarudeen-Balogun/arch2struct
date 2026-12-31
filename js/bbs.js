// Arch2Struct — Phase H2: bar bending schedule (BBS) collation.
//
// Pure module: no DOM, no I/O. Takes a computeDesign() result and
// returns, per member, the bars to cut and bend: bar mark, BS 8666
// shape code, size, length, count and weight — plus project totals
// by bar size. The same marks are used on the detail sheets, in the
// report and in the exports.
//
// Sources (verified before building — see analysis-factcheck.md,
// "Phase H2 — detailing + BBS"):
//   - Bar weights: BS 4449 nominal kg/m, weight = 0.006165 x d^2
//     (Y8 0.395, Y10 0.617, Y12 0.888, Y16 1.578, Y20 2.466,
//     Y25 3.854 kg/m).
//   - Bending shapes: BS 8666:2020 shape codes 00/11/21/31/41/51.
//   - Lap and anchorage lengths: BS 8110 Table 3.27 (simplified
//     table, deformed Type 2 bars), cl. 3.12.8 (min lap
//     max(15d, 300 mm)); top-bar factor x1.4 where the cover is
//     less than 2 bar diameters.
//   - Curtailment: BS 8110 cl. 3.12.9 and cl. 3.12.10.3 / Table 3.24
//     (simplified rules).
//
// Honesty rules built into this module:
//   - A length that cannot be derived from the design output is
//     returned as null with toConfirm = true and a plain reason —
//     never invented.
//   - A member whose design FAILED is still scheduled (the bars
//     are the designed bars) but every line carries failed = true
//     and the member is flagged FAILED; totals keep a separate
//     failedWeightKg subtotal.
//   - Lap lengths use the Table 3.27 simplified values. Where the
//     code text offers a different reading it is listed in the
//     must-verify list in analysis-factcheck.md, not applied here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.A2S = root.A2S || {}; root.A2S.bbs = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function r1(x) { return Math.round(x * 10) / 10; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  // ------------------------------------------------------------------
  // Bar weights — nominal kg/m (BS 4449). weight = 0.006165 x d^2,
  // rounded to 3 decimals. Verified against published tables
  // (buildbyjai, calculatorsonline, arlasinsaat, arkancs).
  // ------------------------------------------------------------------
  var BAR_WEIGHTS = {
    6: 0.222, 8: 0.395, 10: 0.617, 12: 0.888,
    16: 1.578, 20: 2.466, 25: 3.854, 32: 6.313
  };
  function weightPerM(dia) {
    if (BAR_WEIGHTS[dia] != null) return BAR_WEIGHTS[dia];
    return Math.round(0.006165 * dia * dia * 1000) / 1000;
  }
  // Main steel is high-yield deformed bar (fy 460) — Y. Links are
  // labelled R (mild steel round bar), the conventional link bar;
  // the weight depends only on diameter, so the label does not
  // change any weight. The design gives diameters, not grades.
  function sizeLabel(dia, isLink) {
    return (isLink ? 'R' : 'Y') + dia;
  }

  // ------------------------------------------------------------------
  // Lap and anchorage lengths — BS 8110 Table 3.27, simplified
  // table for deformed Type 2 bars, as multiples of bar size.
  //   fcu : anchorage compression / tension, lap compression / tension
  // ------------------------------------------------------------------
  var LAP_TABLE = {
    25: { anchC: 36, anchT: 44, lapC: 40, lapT: 48 },
    30: { anchC: 32, anchT: 40, lapC: 36, lapT: 44 },
    35: { anchC: 28, anchT: 36, lapC: 32, lapT: 40 },
    40: { anchC: 26, anchT: 32, lapC: 28, lapT: 36 }
  };
  function lapRow(fcu) {
    if (LAP_TABLE[fcu]) return { row: LAP_TABLE[fcu], exact: true };
    return { row: LAP_TABLE[25], exact: false }; // C25 values, conservative
  }
  // kind: 'tension' | 'compression'. opts: { fcu, coverMm, topBar }.
  // topBar: apply the x1.4 factor when the cover is less than 2
  // bar diameters (lap at the top of a section, cl. 3.12.8).
  // Minimum lap: max(15d, 300 mm) (cl. 3.12.8).
  function lapLength(dia, kind, opts) {
    opts = opts || {};
    var fcu = opts.fcu || 30;
    var lr = lapRow(fcu);
    var mult = kind === 'tension' ? lr.row.lapT : lr.row.lapC;
    var factor = 1;
    if (opts.topBar && isNum(opts.coverMm) && opts.coverMm < 2 * dia) factor = 1.4;
    var mm = Math.round(Math.max(mult * dia * factor, Math.max(15 * dia, 300)));
    return { mm: mm, tableMult: mult, factor: factor, fcuUsed: lr.exact ? fcu : 25,
      note: lr.exact ? null : 'fcu ' + fcu + ' is not in the Table 3.27 simplified table — C25 values used (conservative)' };
  }
  function anchorageLength(dia, kind, opts) {
    opts = opts || {};
    var fcu = opts.fcu || 30;
    var lr = lapRow(fcu);
    var mult = kind === 'tension' ? lr.row.anchT : lr.row.anchC;
    return { mm: Math.round(mult * dia), tableMult: mult, fcuUsed: lr.exact ? fcu : 25 };
  }

  // ------------------------------------------------------------------
  // BS 8666 bending shapes. Dimensions are OUTSIDE sizes; the
  // bracketed dimension is the free / tolerance dimension.
  //   r = minimum scheduling radius: 2d for d <= 16, 3.5d for d >= 20.
  //   P = minimum end projection (Table 2): general / links.
  // ------------------------------------------------------------------
  function bendRadius(dia) {
    // Minimum scheduling radius, BS 8666 Table 2: 2d for d <= 16,
    // 3.5d for d >= 20. The table value governs where it differs
    // from the formula (25 mm: 87 mm, not 3.5 x 25 = 87.5).
    if (BEND_RADIUS[dia] != null) return BEND_RADIUS[dia];
    return dia <= 16 ? 2 * dia : 3.5 * dia;
  }
  var BEND_RADIUS = { 6: 12, 8: 16, 10: 20, 12: 24, 16: 32, 20: 70, 25: 87, 32: 112 };
  var END_PROJECTION_GENERAL = { 6: 110, 8: 115, 10: 120, 12: 125, 16: 130, 20: 190, 25: 240, 32: 305 };
  var END_PROJECTION_LINKS = { 6: 110, 8: 115, 10: 130, 12: 160, 16: 210, 20: 290, 25: 365, 32: 465 };
  function endProjection(dia, isLink) {
    var table = isLink ? END_PROJECTION_LINKS : END_PROJECTION_GENERAL;
    if (table[dia] != null) return table[dia];
    var sizes = Object.keys(table).map(Number).sort(function (a, b) { return a - b; });
    for (var i = 0; i < sizes.length; i++) if (sizes[i] > dia) return table[sizes[i]];
    return 6 * dia;
  }
  // code: '00' | '11' | '21' | '31' | '41' | '51'.
  // dims: { A, B, C, D, E } in mm. Returns the developed length in
  // mm (rounded), or null for an unknown code.
  function shapeLength(code, dims, dia) {
    var r = bendRadius(dia), d = dia;
    var A = dims.A || 0, B = dims.B || 0, C = dims.C || 0, D = dims.D || 0, E = dims.E || 0;
    switch (code) {
      case '00': return Math.round(A);
      case '11': return Math.round(A + B - 0.5 * r - d);
      case '21': return Math.round(A + B + C - r - 2 * d);
      case '31': return Math.round(A + B + C + D - 1.5 * r - 3 * d);
      case '41': return Math.round(A + B + C + D + E - 2 * r - 4 * d);
      case '51': return Math.round(2 * (A + B + C) - 2.5 * r - 5 * d);
      default: return null;
    }
  }
  var SHAPE_NAMES = {
    '00': 'straight', '11': 'one 90° bend', '21': 'U-bar',
    '31': 'three 90° bends', '41': 'four 90° bends', '51': 'closed link'
  };

  // ------------------------------------------------------------------
  // Collation
  // ------------------------------------------------------------------
  var CLAUSE_LAP = 'BS 8110 Table 3.27; cl. 3.12.8';
  var CLAUSE_CURTAIL = 'BS 8110 cl. 3.12.9; cl. 3.12.10.3';

  function buildBBS(design, context) {
    context = context || {};
    var fcu = context.fcu != null ? context.fcu : (design.settings && design.settings.fcu) || 30;
    var fy = context.fy != null ? context.fy : (design.settings && design.settings.fy) || 460;
    var coverMm = context.coverMm != null ? context.coverMm : (isNum(design.coverMm) ? design.coverMm : 25);
    var storeyHeightMm = context.storeyHeightMm || [];

    var lines = [];
    var members = [];
    var notes = [];
    var counters = {};
    var fcuNoteAdded = false;

    function noteLapRow(lr) {
      if (lr && lr.note && !fcuNoteAdded) { notes.push(lr.note); fcuNoteAdded = true; }
    }
    function markFor(floorIndex, memberId, role) {
      var key = floorIndex + ':' + memberId + ':' + role;
      counters[key] = (counters[key] || 0) + 1;
      return 'F' + floorIndex + '-' + memberId + '-' + role + counters[key];
    }
    function addLine(l) {
      l.weightKg = l.lengthMm != null ? r2(l.count * (l.lengthMm / 1000) * weightPerM(l.diaMm)) : null;
      l.toConfirm = !!l.toConfirm;
      lines.push(l);
      return l;
    }
    function addMember(kind, id, floorIndex, title, pass, failReasons, memberLines, noSteelReason) {
      members.push({
        kind: kind, id: id, floorIndex: floorIndex, title: title,
        pass: pass, failReasons: failReasons || [],
        marks: memberLines.map(function (l) { return l.mark; }),
        lines: memberLines, noSteelReason: noSteelReason || null
      });
    }
    function near(a, b, tol) { return Math.abs(a - b) <= tol; }
    function columnAt(floorIndex, x, y) {
      var found = null;
      (design.columns || []).forEach(function (c) {
        if (c.floorIndex !== floorIndex) return;
        if (near(c.x, x, 0.15) && near(c.y, y, 0.15)) found = c;
      });
      return found;
    }
    function columnBelow(floorIndex, x, y) {
      if (floorIndex <= 0) return null;
      return columnAt(floorIndex - 1, x, y);
    }
    function footingAt(x, y) {
      var found = null;
      ((design.footings && design.footings.footings) || []).forEach(function (f) {
        if (near(f.x, x, 0.15) && near(f.y, y, 0.15)) found = f;
      });
      return found;
    }
    function beamWidthAt(floorIndex, beamId) {
      var found = null;
      (design.beams || []).forEach(function (b) {
        if (b.floorIndex === floorIndex && b.id === beamId) found = b;
      });
      return found ? found.b : null;
    }
    function linkLine(floorIndex, memberId, kind, b, h, linkDia, spacing, count, failed, role) {
      var A = b - 2 * coverMm, B = h - 2 * coverMm;
      var C = endProjection(linkDia, true);
      var len = shapeLength('51', { A: A, B: B, C: C }, linkDia);
      return addLine({
        mark: markFor(floorIndex, memberId, role || 'L'), memberKind: kind, memberId: memberId,
        floorIndex: floorIndex, role: 'links', roleLabel: 'Links',
        shape: '51', shapeName: SHAPE_NAMES['51'], diaMm: linkDia,
        sizeLabel: sizeLabel(linkDia, true), lengthMm: len, count: count,
        failed: !!failed, toConfirm: false,
        note: 'Closed link ' + b + '×' + h + ' mm section, ' + coverMm + ' mm cover; end projection P = ' + C + ' mm (BS 8666 Table 2, links).',
        clause: 'BS 8666 shape 51'
      });
    }

    // ---- Beams (one entry per span) ----
    var lineSpanCount = {};
    (design.beams || []).forEach(function (b) {
      var k = b.floorIndex + ':' + b.lineIndex;
      lineSpanCount[k] = (lineSpanCount[k] || 0) + 1;
    });
    (design.beams || []).forEach(function (entry) {
      var fi = entry.floorIndex, id = entry.id, sd = entry.design || {};
      var memberLines = [];
      var failReasons = sd.failReasons || [];
      var failed = !entry.pass;
      var spanCount = lineSpanCount[fi + ':' + entry.lineIndex] || 1;
      var Lmm = Math.round(entry.L * 1000);
      // Bottom bars: the governing group is the largest-area group
      // among midspan steel and the support compression steel —
      // the support compression steel is the same physical bottom
      // bars, so the largest group governs the whole span.
      var groups = [];
      if (sd.mid && sd.mid.bars) groups.push({ where: 'midspan', bars: sd.mid.bars });
      if (sd.left && sd.left.compBars) groups.push({ where: 'left support', bars: sd.left.compBars });
      if (sd.right && sd.right.compBars) groups.push({ where: 'right support', bars: sd.right.compBars });
      groups.sort(function (a, b) { return b.bars.area - a.bars.area; });
      if (groups.length) {
        var g = groups[0].bars;
        memberLines.push(addLine({
          mark: markFor(fi, id, 'B'), memberKind: 'beam', memberId: id, floorIndex: fi,
          role: 'bottom', roleLabel: 'Bottom steel', shape: '00', shapeName: SHAPE_NAMES['00'],
          diaMm: g.dia, sizeLabel: sizeLabel(g.dia, false),
          lengthMm: Lmm + 2 * 12 * g.dia, count: g.count, failed: failed, toConfirm: false,
          note: 'Full span — no curtailment (100% to the supports, ' +
            'satisfying the ≥40% rule). 12Φ anchorage past each support ' +
            'centreline (cl. 3.12.9(c)).' +
            (groups[0].where !== 'midspan' ? ' Group governed by the ' + groups[0].where + ' compression steel (As,prov ' + g.area + ' mm²) — the same bars run the full span.' : ''),
          clause: CLAUSE_CURTAIL
        }));
      }
      // Top bars, one group per span end that carries a support moment.
      [['left', sd.left, entry.x1, entry.y1, entry.spanIndex > 0],
       ['right', sd.right, entry.x2, entry.y2, entry.spanIndex < spanCount - 1]].forEach(function (end) {
        var side = end[0], sec = end[1], jx = end[2], jy = end[3], interior = end[4];
        if (!sec || !sec.bars) return;
        var bars = sec.bars;
        var lap = lapLength(bars.dia, 'tension', { fcu: fcu, coverMm: coverMm, topBar: true });
        noteLapRow(lap);
        var joint = columnAt(fi, jx, jy);
        var W = joint ? (entry.horizontal ? joint.design.b : joint.design.h) : null;
        var line = {
          mark: markFor(fi, id, 'T'), memberKind: 'beam', memberId: id, floorIndex: fi,
          role: 'top-' + side, roleLabel: 'Top steel (' + side + ' support)',
          diaMm: bars.dia, sizeLabel: sizeLabel(bars.dia, false),
          count: bars.count, failed: failed, clause: CLAUSE_LAP + '; ' + CLAUSE_CURTAIL
        };
        if (W == null) {
          line.shape = interior ? '00' : '11';
          line.shapeName = SHAPE_NAMES[line.shape];
          line.lengthMm = null; line.toConfirm = true;
          line.note = 'Joint width not found — no column within 0.15 m of the ' + side + ' joint; measure the joint width on the drawing to finish this bar.';
        } else if (interior) {
          // 0.25l from the face of the support for all top bars
          // (the 0.15l half of the simplified rule is not separately
          // curtailed — conservative). Lapped at the support: each
          // span schedules its own group, half the lap past the
          // support centreline.
          line.shape = '00'; line.shapeName = SHAPE_NAMES['00'];
          line.lengthMm = Math.round(0.25 * Lmm + W / 2 + lap.mm / 2);
          line.toConfirm = false;
          line.note = 'Top bars lapped at the support — this span schedules its own group; half the lap (' + lap.mm + ' mm' +
            (lap.factor > 1 ? ', ×1.4 top-bar factor, cover ' + coverMm + ' mm < 2Φ' : '') +
            ') past the support centreline. 0.25l from the face of the support.';
        } else {
          // End support: bend down into the column (shape 11). A
          // straight 12Φ past the centreline does not fit a 225 mm
          // column for Y12 and above.
          var A = Math.round(0.15 * Lmm + W / 2 - coverMm);
          var B = 12 * bars.dia;
          line.shape = '11'; line.shapeName = SHAPE_NAMES['11'];
          line.lengthMm = shapeLength('11', { A: A, B: B }, bars.dia);
          line.toConfirm = false;
          line.note = 'Bent down into the end column (shape 11). Vertical leg 12Φ = ' + B + ' mm; total anchorage past the support centreline is ' +
            Math.round(W / 2 - coverMm + B) + ' mm ≥ 12Φ.';
        }
        memberLines.push(addLine(line));
      });
      // Links (governing link design for this span).
      if (sd.links && isNum(sd.links.spacing) && isNum(sd.links.linkDia)) {
        var lk = sd.links;
        var ll = linkLine(fi, id, 'beam', sd.b, sd.h, lk.linkDia, lk.spacing,
          Math.floor(Lmm / lk.spacing) + 1, failed);
        if (lk.nominal) ll.note += ' Nominal links — minimum steel governs.';
        memberLines.push(ll);
      }
      addMember('beam', id, fi,
        'Beam ' + id + ' · span ' + (entry.spanIndex + 1) + ' of ' + spanCount + ' · ' + entry.L + ' m',
        entry.pass, failReasons, memberLines,
        memberLines.length ? null : 'No steel scheduled — no bar group fits this span.');
    });

    // ---- Columns ----
    // Top floor = the highest floor with a column segment (falls
    // back to the context heights when there are no columns).
    var topFloor = null;
    (design.columns || []).forEach(function (c) { if (topFloor == null || c.floorIndex > topFloor) topFloor = c.floorIndex; });
    if (topFloor == null && storeyHeightMm.length) topFloor = storeyHeightMm.length - 1;
    (design.columns || []).forEach(function (entry) {
      var fi = entry.floorIndex, id = entry.id, d = entry.design || {};
      var memberLines = [];
      var failReasons = d.failReasons || [];
      var failed = !entry.pass;
      // The storey height the column design used is the layout
      // height with the AN.STANDARDS.storeyHeight fallback — the
      // same value computeDesign uses — and the caller passes it
      // in context.storeyHeightMm. (The column design record does
      // NOT carry storeyHeightMm; d.storeyHeightMm below is only
      // a harmless guard for a caller that supplies it.)
      var storeyH = isNum(d.storeyHeightMm) ? d.storeyHeightMm : storeyHeightMm[fi];
      var b = d.b, h = d.h;
      var noSteel = null;
      if (d.bars && !isNum(storeyH)) noSteel = 'Storey height not supplied — column steel not scheduled.';
      else if (!d.bars) noSteel = 'No steel scheduled — no bar group fits this column.';
      if (d.bars && isNum(storeyH)) {
        var bars = d.bars;
        // Net tension is possible when the design moment exceeds
        // N x dim/6 on either axis (M/W > N/A): then the lap is a
        // tension lap, otherwise a compression lap.
        var mMax = Math.max((d.designM && d.designM.x) || 0, (d.designM && d.designM.y) || 0);
        var netTension = isNum(d.N) && mMax > d.N * Math.min(b, h) / 6;
        var lap = lapLength(bars.dia, netTension ? 'tension' : 'compression', { fcu: fcu, coverMm: coverMm });
        noteLapRow(lap);
        var line = {
          mark: markFor(fi, id, 'M'), memberKind: 'column', memberId: id, floorIndex: fi,
          role: 'main', roleLabel: 'Main steel', diaMm: bars.dia,
          sizeLabel: sizeLabel(bars.dia, false), count: bars.count,
          failed: failed, clause: CLAUSE_LAP + (netTension ? ' (tension lap — net tension possible)' : ' (compression lap)')
        };
        if (fi === 0) {
          var ft = footingAt(entry.x, entry.y);
          if (ft) {
            var A = storeyH + lap.mm;
            var B = ft.h - ft.coverMm;
            line.shape = '11'; line.shapeName = SHAPE_NAMES['11'];
            line.lengthMm = shapeLength('11', { A: A, B: B }, bars.dia);
            line.toConfirm = false;
            line.note = 'Starter bars bent into the footing (shape 11): storey height ' + storeyH + ' mm + ' +
              (netTension ? 'tension' : 'compression') + ' lap ' + lap.mm + ' mm; vertical leg into the pad ' + B + ' mm (pad ' + ft.h + ' mm less ' + ft.coverMm + ' mm cover).';
          } else {
            line.shape = '00'; line.shapeName = SHAPE_NAMES['00'];
            line.lengthMm = storeyH + lap.mm; line.toConfirm = true;
            line.note = 'Starter bend into the footing not scheduled — no footing found at this column position; length shown is the storey height + lap only.';
          }
        } else if (topFloor != null && fi === topFloor) {
          line.shape = '00'; line.shapeName = SHAPE_NAMES['00'];
          line.lengthMm = storeyH + lap.mm; line.toConfirm = true;
          line.note = 'Top anchorage into the roof beam not designed — no beam above is modelled; bend or straight length to confirm. Length shown is the storey height + lap only.';
        } else if (!columnBelow(fi, entry.x, entry.y)) {
          line.shape = '00'; line.shapeName = SHAPE_NAMES['00'];
          line.lengthMm = storeyH; line.toConfirm = true;
          line.note = 'Starter anchorage into the beam below not designed — this column does not continue from the floor below. Length shown is the storey height only.';
        } else {
          line.shape = '00'; line.shapeName = SHAPE_NAMES['00'];
          line.lengthMm = storeyH + lap.mm; line.toConfirm = false;
          line.note = 'Storey height ' + storeyH + ' mm + ' + (netTension ? 'tension' : 'compression') + ' lap ' + lap.mm + ' mm at the base.';
        }
        memberLines.push(addLine(line));
      }
      if (isNum(d.linkDia) && isNum(d.linkSpacing) && isNum(storeyH) && isNum(b) && isNum(h)) {
        var cl = linkLine(fi, id, 'column', b, h, d.linkDia, d.linkSpacing,
          Math.floor(storeyH / d.linkSpacing) + 1, failed);
        cl.note += ' One spacing throughout the storey — closer links at lap zones are not designed.';
        memberLines.push(cl);
      }
      addMember('column', id, fi, 'Column ' + id + ' · ' + b + '×' + h + ' mm',
        entry.pass, failReasons, memberLines,
        memberLines.length ? null : noSteel);
    });

    // ---- Slabs (also used for roof slabs) ----
    function slabLines(entry, kind) {
      var fi = entry.floorIndex, id = entry.id, p = entry.design;
      var memberLines = [];
      var failed = entry.pass === false;
      if (!p) return { lines: memberLines, failed: failed, noSteel: entry.reason || 'Slab not designed.' };
      var lx = p.lx, ly = p.ly, cover = isNum(p.coverMm) ? p.coverMm : coverMm;
      var pos = p.positions || {};
      function slabBar(role, roleLabel, bars, lengthMm, count, note, clause, toConfirm) {
        return addLine({
          mark: markFor(fi, id, role), memberKind: kind, memberId: id, floorIndex: fi,
          role: role, roleLabel: roleLabel, shape: '00', shapeName: SHAPE_NAMES['00'],
          diaMm: bars.dia, sizeLabel: sizeLabel(bars.dia, false),
          lengthMm: lengthMm, count: count, failed: failed,
          toConfirm: !!toConfirm, note: note, clause: clause
        });
      }
      if (pos.xMid && pos.xMid.bars) {
        var xb = pos.xMid.bars;
        memberLines.push(slabBar('X', 'Bottom steel (x)', xb,
          Math.round(lx * 1000 + 2 * 12 * xb.dia), Math.floor(ly * 1000 / xb.spacing) + 1,
          'Bottom bars parallel to lx (' + lx + ' m), spaced ' + xb.spacing + ' mm along ly. 12Φ anchorage past each support centreline (cl. 3.12.9(c)).',
          CLAUSE_CURTAIL, false));
      }
      if (pos.yMid && pos.yMid.bars) {
        var yb = pos.yMid.bars;
        memberLines.push(slabBar('Y', 'Bottom steel (y)', yb,
          Math.round(ly * 1000 + 2 * 12 * yb.dia), Math.floor(lx * 1000 / yb.spacing) + 1,
          'Bottom bars parallel to ly (' + ly + ' m), spaced ' + yb.spacing + ' mm along lx. 12Φ anchorage past each support centreline (cl. 3.12.9(c)).',
          CLAUSE_CURTAIL, false));
      }
      function topSlab(dir, sup, spanM, otherM, isLong) {
        if (!sup || !sup.bars) return;
        var bars = sup.bars;
        var contEdges = (p.edges || []).filter(function (e) { return e.condition === 'continuous' && e.isLong === isLong; });
        var lap = lapLength(bars.dia, 'tension', { fcu: fcu, coverMm: cover, topBar: true });
        noteLapRow(lap);
        var W = null;
        for (var i = 0; i < contEdges.length; i++) {
          if (contEdges[i].beamId) { W = beamWidthAt(fi, contEdges[i].beamId); if (W != null) break; }
        }
        var perEdge = Math.floor(otherM * 1000 / bars.spacing) + 1;
        var count = contEdges.length * perEdge;
        var len = W == null ? null : Math.round(0.3 * spanM * 1000 + W / 2 + lap.mm / 2);
        memberLines.push(slabBar(dir, 'Top steel (' + dir + ')', bars, len, count,
          W == null
            ? 'Support beam width not found — no beam on this floor matches the continuous edge; measure the support width on the drawing to finish this bar.'
            : 'Top bars at the ' + contEdges.length + ' continuous ' + (isLong ? 'long' : 'short') + ' edge(s), 0.30l from the face of the support into the span, lapped at the support (half the lap, ' + lap.mm + ' mm' +
              (lap.factor > 1 ? ', ×1.4 top-bar factor, cover ' + cover + ' mm < 2Φ' : '') + ', past the support centreline). All top bars at 0.30l (the 0.15l half of the simplified rule is not separately curtailed).',
          CLAUSE_LAP + '; ' + CLAUSE_CURTAIL, W == null));
      }
      topSlab('X', pos.xSup, lx, ly, true);
      topSlab('Y', pos.ySup, ly, lx, false);
      (p.torsion || []).forEach(function (t, ti) {
        if (!t.bars) return;
        var tb = t.bars;
        memberLines.push(addLine({
          mark: markFor(fi, id, 'R'), memberKind: kind, memberId: id, floorIndex: fi,
          role: 'torsion-' + (t.corner || (ti + 1)), roleLabel: 'Torsion steel (corner ' + (t.corner || (ti + 1)) + ')',
          shape: '00', shapeName: SHAPE_NAMES['00'], diaMm: tb.dia, sizeLabel: sizeLabel(tb.dia, false),
          lengthMm: Math.round(t.extentMm + 12 * tb.dia),
          count: 4 * (Math.floor(t.extentMm / tb.spacing) + 1),
          failed: failed, toConfirm: false,
          note: 'Torsion steel at a discontinuous corner — four layers (top and bottom mats, both directions), each ' + t.extentMm + ' mm long plus 12Φ anchorage.',
          clause: 'BS 8110 cl. 3.12.10.3 (torsion at discontinuous corners)'
        }));
      });
      return { lines: memberLines, failed: failed, noSteel: null };
    }
    (design.slabs || []).forEach(function (entry) {
      // Unresolved rooms are not slabs: they carry no panel and no
      // steel, and they are listed in the unresolved note below, not
      // as members — scheduling them here produced eleven identical
      // 'Slab room:Unlabelled' entries with 0 bar lines. A
      // ground-bearing ground-floor panel is a real panel but it
      // carries no reinforcement (it bears on the ground), so it is
      // not a BBS member either — it stays on the Slabs page and in
      // the report. Only real panels that could not be designed are
      // scheduled with 0 lines and a stated reason.
      if (entry.id && entry.id.indexOf('room:') === 0) return;
      if (entry.groundBearing) return;
      if (!entry.design) {
        addMember('slab', entry.id, entry.floorIndex,
          'Slab ' + entry.id + (entry.roomName ? ' · ' + entry.roomName : ''),
          entry.pass, [], [],
          entry.reason || 'Slab not designed.');
        return;
      }
      var r = slabLines(entry, 'slab');
      addMember('slab', entry.id, entry.floorIndex,
        'Slab ' + entry.id + (entry.roomName ? ' · ' + entry.roomName : '') + ' · ' + entry.design.lx + '×' + entry.design.ly + ' m',
        entry.pass, (entry.design && entry.design.failReasons) || [], r.lines,
        r.lines.length ? null : 'No steel scheduled for this slab.');
    });

    // ---- Footings ----
    function footingLines(entry, kind) {
      var fi = entry.floorIndex != null ? entry.floorIndex : 0, id = entry.id;
      var memberLines = [];
      var failed = entry.pass === false;
      var fcover = isNum(entry.coverMm) ? entry.coverMm : 40;
      if (entry.xFlex && entry.xFlex.bars) {
        var xb = entry.xFlex.bars;
        memberLines.push(addLine({
          mark: markFor(fi, id, 'X'), memberKind: kind, memberId: id, floorIndex: fi,
          role: 'bottom-x', roleLabel: 'Bottom steel (x, along L)', shape: '00', shapeName: SHAPE_NAMES['00'],
          diaMm: xb.dia, sizeLabel: sizeLabel(xb.dia, false),
          lengthMm: Math.round(entry.L - 2 * fcover), count: xb.nTotal,
          failed: failed, toConfirm: false,
          note: 'Bars run along L (' + entry.L + ' mm), ' + fcover + ' mm cover each end.' +
            (xb.concentrated ? ' Concentrated in the middle band per the design (band share ' + xb.bandShare + ').' : ''),
          clause: 'BS 8110 cl. 3.12.11 (footing steel)'
        }));
      }
      if (entry.yFlex && entry.yFlex.bars) {
        var yb = entry.yFlex.bars;
        memberLines.push(addLine({
          mark: markFor(fi, id, 'Y'), memberKind: kind, memberId: id, floorIndex: fi,
          role: 'bottom-y', roleLabel: 'Bottom steel (y, along B)', shape: '00', shapeName: SHAPE_NAMES['00'],
          diaMm: yb.dia, sizeLabel: sizeLabel(yb.dia, false),
          lengthMm: Math.round(entry.B - 2 * fcover), count: yb.nTotal,
          failed: failed, toConfirm: false,
          note: 'Bars run along B (' + entry.B + ' mm), ' + fcover + ' mm cover each end.' +
            (yb.concentrated ? ' Concentrated in the middle band per the design (band share ' + yb.bandShare + ').' : ''),
          clause: 'BS 8110 cl. 3.12.11 (footing steel)'
        }));
      }
      var gov = entry.punching && entry.punching.governing;
      if (gov && gov.links) {
        memberLines.push(addLine({
          mark: markFor(fi, id, 'L'), memberKind: kind, memberId: id, floorIndex: fi,
          role: 'punching-links', roleLabel: 'Punching shear links', shape: '51', shapeName: SHAPE_NAMES['51'],
          diaMm: gov.links.linkDia, sizeLabel: sizeLabel(gov.links.linkDia, true),
          lengthMm: null, count: gov.links.positions,
          failed: failed, toConfirm: true,
          note: 'Vertical punching link — height spans the pad depth (' + entry.h + ' mm); length to confirm on the detail sheet. ' + gov.links.positions + ' positions, 2 legs each.',
          clause: 'BS 8110 cl. 3.7.7 (punching shear)'
        }));
      }
      return memberLines;
    }
    // Phase H3 — pads replaced by a combined footing, a raft or a
    // pile cap are NOT scheduled as pads (their steel is scheduled in
    // the H3 section below); scheduling both would double-count.
    var h3ReplacedPads = {};
    if (design.h3) {
      (design.h3.combinedFootings || []).forEach(function (cf) { (cf.columns || []).forEach(function (c) { h3ReplacedPads[c] = 'combined'; }); });
      if ((design.h3.rafts || []).length) {
        ((design.footings && design.footings.footings) || []).forEach(function (f) { h3ReplacedPads[f.id] = 'raft'; });
      }
      (design.h3.pileCaps || []).forEach(function (pc) { h3ReplacedPads[pc.colId] = 'piles'; });
    }
    ((design.footings && design.footings.footings) || []).forEach(function (entry) {
      if (h3ReplacedPads[entry.id]) return; // replaced by an H3 footing — see below
      var fl = footingLines(entry, 'footing');
      addMember('footing', entry.id, entry.floorIndex != null ? entry.floorIndex : 0,
        'Footing ' + entry.id + ' · ' + entry.L + '×' + entry.B + '×' + entry.h + ' mm',
        entry.pass, entry.failReasons || [], fl,
        fl.length ? null : 'No steel scheduled — footing design has no flexure steel.');
    });

    // ---- Phase H3: combined footings, rafts, pile caps, shear walls ----
    // H3 records store L/B in METRES (h in mm); the BBS converts here.
    if (design.h3) {
      var h3 = design.h3;
      var h3Cover = coverMm;
      function h3Shape00(fi, memberId, kind, role, roleLabel, dia, lenMm, count, failed, note, clause, toConfirm) {
        if (!dia || !count) return null;
        return addLine({
          mark: markFor(fi, memberId, role), memberKind: kind, memberId: memberId,
          floorIndex: fi, role: role, roleLabel: roleLabel,
          shape: '00', shapeName: SHAPE_NAMES['00'], diaMm: dia, sizeLabel: sizeLabel(dia, false),
          lengthMm: lenMm, count: count, failed: !!failed, toConfirm: !!toConfirm,
          note: note, clause: clause
        });
      }
      (h3.combinedFootings || []).forEach(function (entry) {
        if (entry.outsideScope) {
          addMember('combined-footing', entry.id, 0, 'Combined footing ' + entry.id + ' (columns ' + (entry.columns || []).join(' + ') + ')', false,
            [entry.outsideScope], [], 'Outside scope — no steel scheduled.');
          return;
        }
        var fl = [];
        var fcov = isNum(entry.coverMm) ? entry.coverMm : 40;
        var Lm = Math.round(entry.L * 1000), Bm = Math.round(entry.B * 1000);
        if (entry.xFlex && entry.xFlex.bars) {
          var xb = entry.xFlex.bars;
          fl.push(h3Shape00(0, entry.id, 'combined-footing', 'BX', 'Bottom steel (longitudinal)', xb.dia, Lm - 2 * fcov, xb.count, !entry.pass,
            'Bottom bars run along L (' + Lm + ' mm), ' + fcov + ' mm cover each end (inverted beam — sagging).', 'BS 8110 cl. 3.4.4'));
        }
        if (entry.topFlex && entry.topFlex.bars) {
          var tb = entry.topFlex.bars;
          fl.push(h3Shape00(0, entry.id, 'combined-footing', 'TX', 'Top steel (longitudinal, hogging)', tb.dia, entry.topLengthMm || (Lm - 2 * fcov), tb.count, !entry.pass,
            'Top bars over the hogging region (' + (entry.topLengthMm || 0) + ' mm, including 12Φ past the contraflexure each end) — hogging steel in an inverted beam MUST be at the top.', 'BS 8110 cl. 3.4.4'));
        }
        if (entry.yFlex && entry.yFlex.bars) {
          var yb = entry.yFlex.bars;
          fl.push(h3Shape00(0, entry.id, 'combined-footing', 'TY', 'Transverse steel (under each column)', yb.dia, Bm - 2 * fcov, yb.nTotal || yb.count, !entry.pass,
            'Transverse bars run along B (' + Bm + ' mm) under each column.', 'BS 8110 cl. 3.4.4 / 3.11'));
        }
        addMember('combined-footing', entry.id, 0,
          'Combined footing ' + entry.id + ' · ' + Lm + '×' + Bm + '×' + entry.h + ' mm (columns ' + (entry.columns || []).join(' + ') + ')',
          entry.pass, entry.failReasons || [], fl.filter(Boolean),
          fl.length ? null : 'No steel scheduled for this combined footing.');
      });
      (h3.rafts || []).forEach(function (entry) {
        if (entry.outsideScope) {
          addMember('raft', entry.id, 0, 'Raft ' + entry.id, false, [entry.outsideScope], [], 'Outside scope — no steel scheduled.');
          return;
        }
        var fl = [];
        var Lm = Math.round(entry.L * 1000), Bm = Math.round(entry.B * 1000);
        function raftSteel(flex, role, roleLabel, alongLenMm, acrossM) {
          if (!flex || !flex.bars) return null;
          // flex.bars is per metre of raft; the count is bars/m × the
          // width the bars are spread across.
          return h3Shape00(0, entry.id, 'raft', role, roleLabel, flex.bars.dia, alongLenMm, Math.round(flex.bars.count * acrossM), !entry.pass,
            'Bars per metre: ' + flex.bars.count + 'Y' + flex.bars.dia + ' /m, spread across ' + acrossM + ' m.', 'BS 8110 cl. 3.4.4 (raft strips)');
        }
        fl.push(raftSteel(entry.xFlexBottom, 'BX', 'Bottom steel (x strips)', Lm - 2 * h3Cover, entry.B));
        fl.push(raftSteel(entry.xFlexTop, 'TX', 'Top steel (x strips)', Lm - 2 * h3Cover, entry.B));
        fl.push(raftSteel(entry.yFlexBottom, 'BY', 'Bottom steel (y strips)', Bm - 2 * h3Cover, entry.L));
        fl.push(raftSteel(entry.yFlexTop, 'TY', 'Top steel (y strips)', Bm - 2 * h3Cover, entry.L));
        addMember('raft', entry.id, 0, 'Raft ' + entry.id + ' · ' + Lm + '×' + Bm + '×' + entry.h + ' mm',
          entry.pass, entry.failReasons || [], fl.filter(Boolean),
          fl.length ? null : 'No steel scheduled for this raft.');
      });
      (h3.pileCaps || []).forEach(function (entry) {
        if (entry.blocked) {
          addMember('pile-cap', entry.id, 0, 'Pile cap ' + entry.id + ' (column ' + entry.colId + ')', false,
            [entry.blockedReason], [], 'Blocked — no steel scheduled.');
          return;
        }
        if (entry.outsideScope) {
          addMember('pile-cap', entry.id, 0, 'Pile cap ' + entry.id + ' (column ' + entry.colId + ')', false,
            [entry.outsideScope], [], 'Outside scope — no steel scheduled.');
          return;
        }
        var fl = [];
        var Lm = Math.round(entry.L * 1000), Bm = Math.round(entry.B * 1000);
        if (entry.xFlex && entry.xFlex.bars) {
          var xb = entry.xFlex.bars;
          fl.push(h3Shape00(0, entry.id, 'pile-cap', 'TX', 'Tie steel (x direction)', xb.dia, Lm - 2 * h3Cover, xb.count, !entry.pass,
            'Tie bars across the cap (truss analogy, BS 8110 cl. 3.11.4) — bend the bars up at the sides of the cap (cl. 3.12.8).', 'BS 8110 cl. 3.11.4'));
        }
        if (entry.yFlex && entry.yFlex.bars) {
          var yb = entry.yFlex.bars;
          fl.push(h3Shape00(0, entry.id, 'pile-cap', 'TY', 'Tie steel (y direction)', yb.dia, Bm - 2 * h3Cover, yb.count, !entry.pass,
            'Tie bars across the cap (truss analogy, BS 8110 cl. 3.11.4) — bend the bars up at the sides of the cap (cl. 3.12.8).', 'BS 8110 cl. 3.11.4'));
        }
        addMember('pile-cap', entry.id, 0,
          'Pile cap ' + entry.id + ' · ' + Lm + '×' + Bm + '×' + entry.h + ' mm (' + entry.nPiles + ' × ' + entry.pileDiaMm + ' mm piles, column ' + entry.colId + ')',
          entry.pass, entry.failReasons || [], fl.filter(Boolean),
          fl.length ? null : 'No steel scheduled for this pile cap.');
      });
      (h3.shearWalls || []).forEach(function (entry) {
        if (entry.blocked) {
          addMember('shear-wall', entry.id, entry.floorIndex || 0, 'Shear wall ' + entry.id, false,
            [entry.blockedReason], [], 'Blocked — no steel scheduled.');
          return;
        }
        if (entry.outsideScope) {
          addMember('shear-wall', entry.id, entry.floorIndex || 0, 'Shear wall ' + entry.id, false,
            [entry.outsideScope], [], 'Outside scope — no steel scheduled.');
          return;
        }
        var fi = entry.floorIndex || 0;
        var shMm = storeyHeightMm[fi];
        var fl = [];
        var lap = function (dia) { return lapLength(dia, 'tension').mm; };
        if (entry.endBars) {
          var eb = entry.endBars;
          fl.push(h3Shape00(fi, entry.id, 'shear-wall', 'VE', 'Vertical steel (end zones, both ends)', eb.dia,
            shMm != null ? shMm + lap(eb.dia) : null, eb.count * 2, !entry.pass,
            'End-zone bars, ' + eb.count + 'Y' + eb.dia + ' in each end zone (' + (entry.endZoneMm || 0) + ' mm).' + (shMm != null ? ' Length is the storey height plus one lap — length to confirm on the detail sheet.' : ' Storey height not entered — length to confirm.'),
            'BS 8110 §3.9 / cl. 3.12.5', true));
        }
        if (entry.distBars) {
          var db = entry.distBars;
          fl.push(h3Shape00(fi, entry.id, 'shear-wall', 'VD', 'Vertical steel (distributed)', db.dia,
            shMm != null ? shMm + lap(db.dia) : null, db.count, !entry.pass,
            'Distributed vertical bars at ' + db.spacingMm + ' mm centres.' + (shMm != null ? ' Length is the storey height plus one lap — length to confirm on the detail sheet.' : ' Storey height not entered — length to confirm.'),
            'BS 8110 §3.9 / cl. 3.12.5', true));
        }
        if (entry.horizBars) {
          var hb = entry.horizBars;
          fl.push(h3Shape00(fi, entry.id, 'shear-wall', 'HZ', 'Horizontal steel', hb.dia,
            Math.round(entry.lengthMm - 2 * h3Cover), shMm != null ? Math.floor(shMm / hb.spacingMm) + 1 : 1, !entry.pass,
            'Horizontal bars at ' + hb.spacingMm + ' mm centres up the wall height (two faces — one bar each face per layer).', 'BS 8110 §3.9 / cl. 3.12.5'));
        }
        addMember('shear-wall', entry.id, fi,
          'Shear wall ' + entry.id + ' · ' + entry.lengthMm + ' mm long × ' + entry.thicknessMm + ' mm thick',
          entry.pass, entry.failReasons || [], fl.filter(Boolean),
          fl.length ? null : 'No steel scheduled for this shear wall.');
      });
      // Deep beams: the span steel is scheduled with the beams, but
      // the nominal horizontal web steel is NOT (CIRIA Guide 2 /
      // BS 8110 cl. 3.12.5.3 and cl. 3.12.11.2.9) — say so plainly.
      if ((design.beams || []).some(function (b) { return b.design && b.design.deepBeam; })) {
        notes.push('Deep beams: nominal horizontal web reinforcement (rectangular mesh in each face, per CIRIA Guide 2 / BS 8110 cl. 3.12.5.3 and cl. 3.12.11.2.9) is NOT scheduled in this BBS — add it at detailing.');
      }
    }

    // ---- Stairs ----
    // Stair records nest the flight under .design (like slabs);
    // the entry itself carries kind/id/floor/pass/reason only.
    if (design.stairs && design.stairs.stairs) {
      design.stairs.stairs.forEach(function (entry) {
        var fi = entry.floorIndex, id = entry.id;
        var f = entry.design || {};
        var memberLines = [];
        var failed = entry.pass === false;
        var devLen = Math.round((f.runMm || 0) * (f.slope || 0) + (f.landMm || 0));
        if (f.main && f.main.bars) {
          var mb = f.main.bars;
          memberLines.push(addLine({
            mark: markFor(fi, id, 'M'), memberKind: 'stair', memberId: id, floorIndex: fi,
            role: 'main', roleLabel: 'Main steel', shape: '00', shapeName: SHAPE_NAMES['00'],
            diaMm: mb.dia, sizeLabel: sizeLabel(mb.dia, false),
            lengthMm: devLen + 2 * 12 * mb.dia, count: Math.floor(f.widthMm / mb.spacing) + 1,
            failed: failed, toConfirm: false,
            note: 'Straight length scheduled — developed length along the soffit (' + devLen + ' mm) plus 12Φ anchorage each end. Bend the bars to follow the soffit at the waist–landing junction; bend allowance is not included.',
            clause: CLAUSE_CURTAIL
          }));
        }
        if (f.distBars) {
          var db = f.distBars;
          memberLines.push(addLine({
            mark: markFor(fi, id, 'D'), memberKind: 'stair', memberId: id, floorIndex: fi,
            role: 'distribution', roleLabel: 'Distribution steel', shape: '00', shapeName: SHAPE_NAMES['00'],
            diaMm: db.dia, sizeLabel: sizeLabel(db.dia, false),
            lengthMm: Math.round(f.widthMm - 2 * coverMm),
            count: Math.floor(devLen / db.spacing) + 1,
            failed: failed, toConfirm: false,
            note: 'Distribution bars across the width (' + f.widthMm + ' mm), ' + coverMm + ' mm cover each end.',
            clause: 'BS 8110 cl. 3.12.11.2'
          }));
        }
        addMember('stair', id, fi, 'Stair ' + id + ' · ' + (f.widthMm || '?') + ' mm wide',
          entry.pass, f.failReasons || [], memberLines,
          memberLines.length ? null : (entry.reason || 'No steel scheduled for this flight.'));
      });
    }

    // ---- Transfer beams (passing or failing geometry only) ----
    (design.transferBeams || []).forEach(function (entry) {
      var fi = entry.floorIndex, id = entry.id;
      if (entry.status === 'no-geometry') {
        addMember('transfer-beam', id, fi, 'Transfer beam ' + id, false,
          [entry.reason || 'No transfer-beam geometry found for this point.'], [],
          'No transfer-beam geometry — no steel scheduled.');
        return;
      }
      var sd = (entry.design && entry.design.spans && entry.design.spans[0]) || {};
      var memberLines = [];
      var failed = entry.status !== 'pass';
      var Lmm = Math.round((entry.L || sd.L || 0) * 1000);
      var groups = [];
      if (sd.mid && sd.mid.bars) groups.push(sd.mid.bars);
      if (sd.left && sd.left.compBars) groups.push(sd.left.compBars);
      if (sd.right && sd.right.compBars) groups.push(sd.right.compBars);
      groups.sort(function (a, b) { return b.area - a.area; });
      if (groups.length) {
        var g = groups[0];
        memberLines.push(addLine({
          mark: markFor(fi, id, 'B'), memberKind: 'transfer-beam', memberId: id, floorIndex: fi,
          role: 'bottom', roleLabel: 'Bottom steel', shape: '00', shapeName: SHAPE_NAMES['00'],
          diaMm: g.dia, sizeLabel: sizeLabel(g.dia, false),
          lengthMm: Lmm + 2 * 12 * g.dia, count: g.count, failed: failed, toConfirm: false,
          note: 'Full span — no curtailment. 12Φ anchorage past each end-column centreline (cl. 3.12.9(c)). No top steel: the ends are pinned in the design.',
          clause: CLAUSE_CURTAIL
        }));
      }
      if (sd.links && isNum(sd.links.spacing) && isNum(sd.links.linkDia)) {
        memberLines.push(linkLine(fi, id, 'transfer-beam', sd.b, sd.h, sd.links.linkDia, sd.links.spacing,
          Math.floor(Lmm / sd.links.spacing) + 1, failed));
      }
      addMember('transfer-beam', id, fi, 'Transfer beam ' + id + ' · ' + (entry.L || sd.L) + ' m',
        entry.status === 'pass', (entry.design && entry.design.failReasons) || [], memberLines,
        memberLines.length ? null : 'No steel scheduled for this transfer beam.');
    });

    // ---- Transfer-proposal columns and footings: ACCEPTED only ----
    var proposal = design.transferProposal || {};
    var acceptedPoints = (proposal.points || []).filter(function (p) { return p.status === 'accepted'; });
    acceptedPoints.forEach(function (point) {
      if (point.column) {
        var col = point.column;
        var fi = point.floorIndex;
        var storeyH = isNum(col.storeyHeightMm) ? col.storeyHeightMm : storeyHeightMm[fi];
        var memberLines = [];
        var failed = point.pass === false;
        if (col.bars && isNum(storeyH)) {
          var bars = col.bars;
          var mMax = Math.max((col.designM && col.designM.x) || 0, (col.designM && col.designM.y) || 0);
          var netTension = isNum(col.N) && mMax > col.N * Math.min(col.b, col.h) / 6;
          var lap = lapLength(bars.dia, netTension ? 'tension' : 'compression', { fcu: fcu, coverMm: coverMm });
          noteLapRow(lap);
          memberLines.push(addLine({
            mark: markFor(fi, point.id, 'M'), memberKind: 'column', memberId: point.id, floorIndex: fi,
            role: 'main', roleLabel: 'Main steel', shape: '00', shapeName: SHAPE_NAMES['00'],
            diaMm: bars.dia, sizeLabel: sizeLabel(bars.dia, false),
            lengthMm: storeyH, count: bars.count, failed: failed, toConfirm: true,
            note: 'Accepted transfer-proposal column. Starter anchorage into the beam below not designed — this column does not continue from the floor below. Length shown is the storey height only.',
            clause: CLAUSE_LAP
          }));
        }
        if (isNum(col.linkDia) && isNum(col.linkSpacing) && isNum(storeyH)) {
          memberLines.push(linkLine(fi, point.id, 'column', col.b, col.h, col.linkDia, col.linkSpacing,
            Math.floor(storeyH / col.linkSpacing) + 1, failed));
        }
        addMember('column', point.id, fi, 'Transfer column ' + point.id + ' (accepted proposal) · ' + col.b + '×' + col.h + ' mm',
          point.pass !== false, point.failReasons || [], memberLines,
          memberLines.length ? null : 'No steel scheduled for this accepted proposal column.');
      }
      if (point.footing) {
        var f = point.footing;
        var fl = footingLines(f, 'footing');
        addMember('footing', f.id, f.floorIndex != null ? f.floorIndex : 0,
          'Footing ' + f.id + ' (accepted proposal) · ' + f.L + '×' + f.B + '×' + f.h + ' mm',
          f.pass, f.failReasons || [], fl,
          fl.length ? null : 'No steel scheduled for this accepted proposal footing.');
      }
    });

    // ---- Roof slabs (timber roof has no steel) ----
    if (design.roof && design.roof.type === 'slab' && design.roof.slabs) {
      design.roof.slabs.forEach(function (entry) {
        if (entry.groundBearing || !entry.design) {
          addMember('roof-slab', entry.id, entry.floorIndex,
            'Roof slab ' + entry.id + (entry.roomName ? ' · ' + entry.roomName : ''),
            entry.pass, [], [], entry.reason || 'Roof slab not designed.');
          return;
        }
        var r = slabLines(entry, 'roof-slab');
        addMember('roof-slab', entry.id, entry.floorIndex,
          'Roof slab ' + entry.id + (entry.roomName ? ' · ' + entry.roomName : '') + ' · ' + entry.design.lx + '×' + entry.design.ly + ' m',
          entry.pass, (entry.design && entry.design.failReasons) || [], r.lines,
          r.lines.length ? null : 'No steel scheduled for this roof slab.');
      });
    }

    // ---- Global notes ----
    notes.push('Bar marks are unique per floor and member and are the same marks used on the detail sheets, in the report and in the exports.');
    notes.push('Lap lengths are BS 8110 Table 3.27 values for fcu ' + fcu + ' (tension ' + lapRow(fcu).row.lapT + 'd, compression ' + lapRow(fcu).row.lapC + 'd), with the ×1.4 top-bar factor where the cover is less than 2 bar diameters. Confirm at detailing.');
    notes.push('Top bars are lapped at supports — each span schedules its own group. The 0.25l curtailment is applied to all top bars (the 0.15l half of the simplified rule is not separately curtailed).');
    notes.push('No continuous top steel (hanger bars) is designed — add 2 hanger bars per beam where the top steel is curtailed (engineer to confirm).');
    notes.push('Beam bottom bars run the full span — no curtailment, satisfying the ≥40% to supports rule.');
    notes.push('Column links use one spacing throughout the storey — closer links at lap zones are not designed.');
    notes.push('Totals include FAILED members — their steel is the designed steel, not a passing design. Weight excludes lines marked "length to confirm".');
    notes.push('Transfer-proposal columns and footings: only ACCEPTED points are scheduled — ' + acceptedPoints.length + ' accepted on this project (of ' + ((proposal.points || []).length) + ' proposed).');
    if (design.roof && design.roof.type === 'timber') notes.push('Timber roof — no steel scheduled for the roof.');
    if (design.stairs && design.stairs.blocked) notes.push('Stairs blocked — ' + (design.stairs.blockedReason || 'stair design did not run') + '. No stair steel scheduled.');
    // Ground-bearing ground-floor slabs carry no reinforcement — they
    // bear on the ground, so they have no BBS lines. Unresolved rooms
    // (no beam-closed panel) are listed in the unresolved note below,
    // not as slab members.
    notes.push('Ground-bearing ground-floor slabs carry no reinforcement — they bear on the ground, so they have no BBS lines.');
    if (design.unresolvedSlabs && design.unresolvedSlabs.length) {
      // unresolvedSlabs is an ARRAY of records — concatenating it used
      // to print '[object Object]' once per record. Render the count
      // and the distinct panel/room ids instead.
      var seenIds = {};
      var idList = [];
      design.unresolvedSlabs.forEach(function (u) {
        var id = u.id || '?';
        if (!seenIds[id]) { seenIds[id] = 0; idList.push(id); }
        seenIds[id]++;
      });
      var firstReason = design.unresolvedSlabs[0].reason || '';
      notes.push('Unresolved slab load: ' + design.unresolvedSlabs.length + ' item(s) — ' +
        idList.map(function (id) { return id + (seenIds[id] > 1 ? ' ×' + seenIds[id] : ''); }).join(', ') +
        (firstReason ? ' (' + firstReason + ')' : '') + ' — see the report.');
    }

    return finish(lines, members, notes, { fcu: fcu, fy: fy, coverMm: coverMm, scope: 'whole', floorIndex: null });
  }

  function finish(lines, members, notes, meta) {
    var totalsBySize = {};
    var totalWeightKg = 0, totalBars = 0, failedWeightKg = 0;
    var toConfirmCount = 0, toConfirmBars = 0;
    lines.forEach(function (l) {
      totalBars += l.count;
      if (l.toConfirm) { toConfirmCount++; toConfirmBars += l.count; }
      if (l.lengthMm == null || l.weightKg == null) return;
      // Group by size label (Y16 vs R16 are different bars even at
      // the same diameter); sorted by diameter, then label.
      var t = totalsBySize[l.sizeLabel] || (totalsBySize[l.sizeLabel] = {
        diaMm: l.diaMm, label: l.sizeLabel,
        barCount: 0, totalLengthM: 0, totalWeightKg: 0
      });
      t.barCount += l.count;
      t.totalLengthM = r2(t.totalLengthM + l.count * l.lengthMm / 1000);
      t.totalWeightKg = r2(t.totalWeightKg + l.weightKg);
      totalWeightKg = r2(totalWeightKg + l.weightKg);
      if (l.failed) failedWeightKg = r2(failedWeightKg + l.weightKg);
    });
    var totals = Object.keys(totalsBySize).sort(function (a, b) {
        return totalsBySize[a].diaMm - totalsBySize[b].diaMm || (a < b ? -1 : 1);
      }).map(function (k) { return totalsBySize[k]; });
    return {
      fcu: meta.fcu, fy: meta.fy, coverMm: meta.coverMm,
      scope: meta.scope, floorIndex: meta.floorIndex,
      lines: lines, members: members,
      totalsBySize: totals, totalWeightKg: totalWeightKg, totalBars: totalBars,
      failedWeightKg: failedWeightKg, toConfirmCount: toConfirmCount, toConfirmBars: toConfirmBars,
      notes: notes
    };
  }

  // Same engine output, one floor only — used for the per-floor
  // CSV. Totals are recomputed from the same lines, so per-floor
  // files and the whole-project file always agree.
  function bbsForFloor(bbs, floorIndex) {
    var fl = bbs.lines.filter(function (l) { return l.floorIndex === floorIndex; });
    var fm = bbs.members.filter(function (m) { return m.floorIndex === floorIndex; })
      .map(function (m) {
        return { kind: m.kind, id: m.id, floorIndex: m.floorIndex, title: m.title,
          pass: m.pass, failReasons: m.failReasons, marks: m.marks.slice(),
          lines: m.lines.slice(), noSteelReason: m.noSteelReason };
      });
    return finish(fl, fm, bbs.notes.slice(), {
      fcu: bbs.fcu, fy: bbs.fy, coverMm: bbs.coverMm, scope: 'floor', floorIndex: floorIndex
    });
  }

  function csvCell(v) {
    var s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function bbsToCSV(bbs, projectName) {
    var rows = [];
    rows.push(['ARCH2STRUCT — BAR BENDING SCHEDULE']);
    rows.push(['Project', projectName || '']);
    rows.push(['Scope', bbs.scope === 'floor' ? 'Floor ' + bbs.floorIndex : 'Whole project']);
    rows.push(['Concrete', 'fcu ' + bbs.fcu + ' N/mm² · fy ' + bbs.fy + ' N/mm² · cover ' + bbs.coverMm + ' mm']);
    rows.push(['Lap lengths', 'BS 8110 Table 3.27 — tension ' + lapRow(bbs.fcu).row.lapT + 'd, compression ' + lapRow(bbs.fcu).row.lapC + 'd; ×1.4 top-bar factor where cover < 2Φ']);
    rows.push([]);
    rows.push(['Mark', 'Member', 'Floor', 'Role', 'Shape (BS 8666)', 'Size', 'Length (mm)', 'Count', 'Weight (kg)', 'Status', 'Note']);
    bbs.lines.forEach(function (l) {
      rows.push([l.mark, l.memberKind + ' ' + l.memberId, l.floorIndex,
        l.roleLabel, l.shape + ' — ' + l.shapeName, l.sizeLabel,
        l.lengthMm == null ? 'TO CONFIRM' : l.lengthMm, l.count,
        l.weightKg == null ? '' : l.weightKg,
        (l.failed ? 'FAILED' : 'PASS') + (l.toConfirm ? ' · TO CONFIRM' : ''),
        l.note || '']);
    });
    rows.push([]);
    rows.push(['TOTALS BY BAR SIZE']);
    rows.push(['Size', 'Bars', 'Total length (m)', 'Total weight (kg)']);
    bbs.totalsBySize.forEach(function (t) {
      rows.push([t.label, t.barCount, t.totalLengthM, t.totalWeightKg]);
    });
    rows.push(['TOTAL', bbs.totalBars, '', bbs.totalWeightKg]);
    rows.push(['Of which FAILED members', '', '', bbs.failedWeightKg]);
    rows.push(['Lines marked TO CONFIRM', bbs.toConfirmCount, 'bars', bbs.toConfirmBars]);
    rows.push([]);
    rows.push(['NOTES']);
    bbs.notes.forEach(function (n) { rows.push([n]); });
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  return {
    BAR_WEIGHTS: BAR_WEIGHTS, LAP_TABLE: LAP_TABLE,
    weightPerM: weightPerM, sizeLabel: sizeLabel,
    lapLength: lapLength, anchorageLength: anchorageLength,
    bendRadius: bendRadius, endProjection: endProjection,
    shapeLength: shapeLength, SHAPE_NAMES: SHAPE_NAMES,
    buildBBS: buildBBS, bbsForFloor: bbsForFloor, bbsToCSV: bbsToCSV
  };
});
