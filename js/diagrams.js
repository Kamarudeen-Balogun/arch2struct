// Arch2Struct — BMD/SFD diagrams (js/diagrams.js).
//
// Pure module: no DOM, no I/O. Recomputes a beam span's bending
// moment diagram M(x) and shear force diagram V(x) from the analysis
// the engine already ran — never by changing the engine, never from
// invented values.
//
// WHY A RECOMPUTE IS NEEDED (proved 2 Jan 2027, DD3 probe on the
// flagship test run): the design output keeps only the GOVERNING
// (envelope) values per span — max sagging moment, most hogging
// moment at each support, max shear at each end — and each of those
// maxima can come from a DIFFERENT pattern-loading case (all spans
// loaded / alternate odd / alternate even). A single M(x) curve
// cannot be recovered from the envelope alone: only 28 of 91 spans
// satisfy a single-UDL statics check against their own retained
// values (e.g. B17: the equivalent-UDL model gives M(L) off by
// 313 kNm and the midspan moment off by 84 kNm). So the diagrams
// are recomputed from the span LOADS the engine used (the same
// exported spansFromBeamRows + the same loads run) and the
// exported solver / coefficient functions, case by case:
//
//   - substitute-frame lines: solveContinuousBeam(spans) is
//     re-run; the diagram is the case that governs the span's
//     midspan moment, drawn with the solver's own M(x)/V(x)
//     formulas (its 101-point sampling formula). The curve is
//     verified against the retained design values — its maximum
//     must equal the retained midMoment and its end shears must
//     equal that case's retained shears — or the diagram is
//     refused and the member is flagged as a gap.
//   - Table 3.5 coefficient lines: coefficientMoments(spans)
//     gives envelope values, not one load case, so no single
//     case curve exists. The BMD is the quadratic through the
//     three retained moments (left support, midspan, right
//     support) and the SFD is the straight line between the
//     retained end shears — both computed from the member's own
//     governing values, labelled as envelope joins, never as a
//     solved case.
//   - matrix-stiffness ('solver') lines: the frame solver path
//     is not re-run here (it needs the line frame with column
//     stubs); those spans get no diagram — a flagged gap, with
//     the retained key values shown as text instead.
//
// Deep-beam spans keep their analysis diagram (the diagram is
// analysis; the CIRIA design used the same moments) with a note.
//
// A span whose diagram cannot be recomputed or verified is a
// flagged gap in the documents — never a faked curve.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.A2S = root.A2S || {}; root.A2S.diagrams = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // The solver's case loads (design.js solveContinuousBeam /
  // caseLoads): pattern 'all' | 'odd' | 'even' — which spans carry
  // imposed load. Rebuilt here from the same span inputs so the
  // governing case can be drawn exactly as the solver solved it.
  function caseLoads(spans, pattern) {
    return spans.map(function (s, i) {
      var loaded = pattern === 'all' || (pattern === 'odd' && i % 2 === 0) || (pattern === 'even' && i % 2 === 1);
      var w = loaded ? 1.4 * s.g + 1.6 * s.q : 1.0 * s.g;
      var pts = (s.points || []).map(function (p) {
        return { a: p.a, P: loaded ? 1.4 * p.dead + 1.6 * p.imp : 1.0 * p.dead };
      });
      return { L: s.L, w: w, points: pts };
    });
  }

  // Simply-supported moment m0(x) for one span's case loads — the
  // solver's own formula (design.js solveCase): UDL term plus the
  // point-load terms.
  function m0At(ld, x) {
    var m0 = ld.w * x * (ld.L - x) / 2;
    (ld.points || []).forEach(function (p) {
      if (x >= p.a) m0 += p.P * p.a * (ld.L - x) / ld.L;
      else m0 += p.P * x * (ld.L - p.a) / ld.L;
    });
    return m0;
  }
  // Shear V(x) = dM/dx for the same case loads and end moments —
  // the closed form of the derivative of M(x) below, so the two
  // diagrams are statically consistent with each other by
  // construction (V(0) and V(L) are checked against the case's
  // retained shears by the caller).
  function vAt(ld, iL, iR, x) {
    var v = (iR - iL) / ld.L + ld.w * (ld.L - 2 * x) / 2;
    (ld.points || []).forEach(function (p) {
      if (x >= p.a) v += -p.P * p.a / ld.L;
      else v += p.P * (ld.L - p.a) / ld.L;
    });
    return v;
  }
  function mAt(ld, iL, iR, x) {
    return iL * (1 - x / ld.L) + iR * (x / ld.L) + m0At(ld, x);
  }

  // The quadratic through three points (x0,y0), (x1,y1), (x2,y2)
  // — used for coefficient lines, where the three retained moments
  // (left support, midspan, right support) are the only values.
  function quadThrough(x0, y0, x1, y1, x2, y2) {
    var d = (x0 - x1) * (x0 - x2) * (x1 - x2);
    if (!isFinite(d) || Math.abs(d) < 1e-12) return null;
    var a = (x2 * (y1 - y0) + x1 * (y0 - y2) + x0 * (y2 - y1)) / d;
    var b = (x2 * x2 * (y0 - y1) + x1 * x1 * (y2 - y0) + x0 * x0 * (y1 - y2)) / d;
    var c = (x1 * x2 * (x1 - x2) * y0 + x2 * x0 * (x2 - x0) * y1 + x0 * x1 * (x0 - x1) * y2) / d;
    return function (x) { return a * x * x + b * x + c; };
  }

  // beamDiagram(DS, AN, run, beam) — the BMD/SFD data for one
  // per-span beam entry (run.design.beams[]). DS/AN are the design
  // and analysis modules (exported functions only — the engine is
  // never changed, only re-run through its own exports on the same
  // inputs). Returns { ok, ... } or { ok:false, gap, gapReason }.
  function beamDiagram(DS, AN, run, beam) {
    var base = {
      beamId: beam.id, floorIndex: beam.floorIndex, spanIndex: beam.spanIndex,
      L: beam.L, method: beam.method, deepBeam: !!(beam.design && beam.design.deepBeam),
      envelope: beam.design ? {
        midMoment: beam.design.midMoment, leftMoment: beam.design.leftMoment,
        rightMoment: beam.design.rightMoment, shearLeft: beam.design.shearLeft,
        shearRight: beam.design.shearRight
      } : null
    };
    function gap(reason) {
      var out = { ok: false, gap: true, gapReason: reason };
      Object.keys(base).forEach(function (k) { out[k] = base[k]; });
      return out;
    }
    if (!DS || !AN || !run || !run.layouts || !run.loads) {
      return gap('The analysis run is not available, so the diagram cannot be recomputed.');
    }
    if (!beam.design || !isNum(beam.L) || beam.L <= 0) {
      return gap('No design values are retained for this span, so there is nothing to draw the diagram from.');
    }
    if (beam.method === 'solver') {
      return gap('This line was analysed by the matrix-stiffness frame solver — the diagram recompute covers the substitute-frame and Table 3.5 paths only, so no diagram is drawn. The key moments and shears are listed as text.');
    }
    var layout = run.layouts[beam.floorIndex];
    var floorRec = run.loads.perFloor && run.loads.perFloor[beam.floorIndex];
    if (!layout || !floorRec) return gap('The floor layout / loads for this span are missing from the run.');
    var rowsById = {};
    (floorRec.beams || []).forEach(function (r) { rowsById[r.id] = r; });
    var lines = null;
    try { lines = AN.beamLines(layout.beams || []); } catch (e) { lines = null; }
    if (!lines || !lines[beam.lineIndex]) {
      return gap('The beam line for this span could not be rebuilt from the layout, so the span loads are not available.');
    }
    var chain = lines[beam.lineIndex];
    var horiz = AN.isHorizontal(chain[0]);
    var spans = null;
    try { spans = DS.spansFromBeamRows(chain, rowsById, horiz); } catch (e) { spans = null; }
    if (!spans || !spans[beam.spanIndex]) {
      return gap('The span loads for this beam could not be rebuilt from the loads takedown.');
    }
    var si = beam.spanIndex;
    var sp = spans[si];
    var N = 100;
    function finish(out) {
      Object.keys(base).forEach(function (k) { if (out[k] === undefined) out[k] = base[k]; });
      return out;
    }

    if (beam.method === 'coefficients') {
      var gov = null;
      try { gov = DS.coefficientMoments(spans); } catch (e) { gov = null; }
      if (!gov) return gap('The Table 3.5 coefficient moments could not be recomputed for this line.');
      var ML = gov.supportMoments[si], MR = gov.supportMoments[si + 1];
      var MM = gov.spanMoments[si].mid;
      var VL = gov.shears[si].left, VR = gov.shears[si].right;
      if (!isNum(ML) || !isNum(MR) || !isNum(MM) || !isNum(VL) || !isNum(VR)) {
        return gap('The coefficient moments for this span are incomplete.');
      }
      // BMD: the quadratic through the three retained moments.
      var q = quadThrough(0, ML, sp.L / 2, MM, sp.L, MR);
      if (!q) return gap('The three retained moments do not define a bending moment curve.');
      var pts = [];
      var maxM = -Infinity, minM = Infinity, maxV = 0;
      for (var i = 0; i <= N; i++) {
        var x = sp.L * i / N;
        var M = q(x);
        var V = VL + (-VR - VL) * (x / sp.L);
        pts.push({ x: r3(x), M: r3(M), V: r3(V) });
        if (M > maxM) maxM = M;
        if (M < minM) minM = M;
        if (Math.abs(V) > maxV) maxV = Math.abs(V);
      }
      return finish({
        ok: true, caseId: 'coefficients',
        caseLabel: 'Table 3.5 coefficients (BS 8110 3.4.3) — envelope values',
        w: r3(1.4 * sp.g + 1.6 * sp.q),
        points: pts, maxM: r3(maxM), minM: r3(minM), maxV: r3(maxV),
        endM: { left: r3(ML), right: r3(MR) }, endV: { left: r3(VL), right: r3(VR) },
        note: 'The coefficient method gives envelope values, not one load case: the moment curve passes exactly through the three design moments (left support, midspan, right support) and the shear line joins the two design end shears.'
      });
    }

    // Substitute frame: re-run the solver on the same span loads
    // and draw the case that governs this span's midspan moment.
    var solved = null;
    try { solved = DS.solveContinuousBeam(spans); } catch (e) { solved = null; }
    if (!solved || !solved.cases || !solved.cases.length) {
      return gap('The substitute-frame solver could not be re-run for this line.');
    }
    var bestCase = null, bestMid = -Infinity;
    solved.cases.forEach(function (c) {
      var m = c.spanMoments[si] && c.spanMoments[si].mid;
      if (isNum(m) && m > bestMid) { bestMid = m; bestCase = c; }
    });
    if (!bestCase) return gap('No pattern-loading case governs this span.');
    var loads = caseLoads(spans, bestCase.id);
    var ld = loads[si];
    var iL = bestCase.supportMoments[si], iR = bestCase.supportMoments[si + 1];
    if (!isNum(iL) || !isNum(iR)) {
      return gap('The governing case has no support moments for this span.');
    }
    var pts2 = [];
    var maxM2 = -Infinity, minM2 = Infinity, maxV2 = 0, xAtMax = 0;
    for (var j = 0; j <= N; j++) {
      var xx = sp.L * j / N;
      var MM2 = mAt(ld, iL, iR, xx);
      var VV2 = vAt(ld, iL, iR, xx);
      pts2.push({ x: r3(xx), M: r3(MM2), V: r3(VV2) });
      if (MM2 > maxM2) { maxM2 = MM2; xAtMax = xx; }
      if (MM2 < minM2) minM2 = MM2;
      if (Math.abs(VV2) > maxV2) maxV2 = Math.abs(VV2);
    }
    // The solver's single-span branch takes its "midspan" moment
    // as max(wL²/8 + Σ P·a(L−a)/L, sampled max) — the closed-form
    // term adds the UDL moment AT MIDSPAN to the point-load
    // moment AT THE LOAD, two different positions, so for a
    // single span with an off-centre point load the retained
    // value exceeds the true peak of the curve (B9: retained
    // 384.2 kN·m, true peak 372.048 kN·m at the load — a
    // conservative ~3% overstatement in the engine, NOT changed
    // here). Mirror the solver's own value for the verification
    // and state the difference plainly on the diagram.
    var solverMid = maxM2, midQuirk = null;
    if (spans.length === 1) {
      var cf = ld.w * ld.L * ld.L / 8;
      (ld.points || []).forEach(function (p) { cf += p.P * p.a * (ld.L - p.a) / ld.L; });
      solverMid = Math.max(maxM2, cf);
      if (cf - maxM2 > 0.05) {
        midQuirk = 'The design uses ' + r3(cf) + ' kN·m at midspan — the solver’s single-span value adds the UDL midspan moment to the point-load moment at the load (two different positions), so it sits above the true peak of this curve (' + r3(maxM2) + ' kN·m at x = ' + r3(xAtMax) + ' m). The design value is the conservative one; the curve is the true bending moment diagram.';
      }
    }
    // Verification against the retained design values: the drawn
    // curve's maximum must be the retained midspan moment, and its
    // end shears must be the governing case's retained shears.
    // (r3 rounding in the solver bounds the error at ~0.001 kNm;
    // 0.05 kNm is the tolerance.) The design clamps a negative
    // governing midspan moment to 0 (design.js designBeamLine:
    // midM = max(gov, 0)) — a short span between long spans can
    // hog end to end, with no sagging moment at all — so the
    // comparison uses max(curve max, 0), and the diagram notes it.
    var sagMax = Math.max(solverMid, 0);
    var midErr = Math.abs(sagMax - (beam.design.midMoment || 0));
    var vLErr = Math.abs(pts2[0].V - (bestCase.shears[si].left || 0));
    var vRErr = Math.abs(pts2[N].V + (bestCase.shears[si].right || 0));
    if (midErr > 0.05 || vLErr > 0.05 || vRErr > 0.05) {
      return gap('The recomputed diagram does not reproduce the retained design values (midspan moment off by ' +
        r3(midErr) + ' kNm, end shears off by ' + r3(Math.max(vLErr, vRErr)) + ' kN), so no diagram is drawn.');
    }
    return finish({
      ok: true, caseId: bestCase.id, caseLabel: bestCase.label,
      w: r3(ld.w), points: pts2, maxM: r3(maxM2), minM: r3(minM2), maxV: r3(maxV2),
      xAtMaxM: r3(xAtMax), noSagging: maxM2 < 0, solverMid: r3(solverMid), midQuirk: midQuirk,
      endM: { left: r3(iL), right: r3(iR) },
      endV: { left: r3(bestCase.shears[si].left), right: r3(bestCase.shears[si].right) },
      verified: { midErr: r3(midErr), vLErr: r3(vLErr), vRErr: r3(vRErr) },
      note: 'Governing case for the midspan moment: ' + bestCase.label + '. The design envelope values (most hogging at each support, largest shear at each end) can come from other cases — they are listed below the diagram.' +
        (maxM2 < 0 ? ' This span hogs end to end — there is no sagging moment, so the design uses 0 kN·m at midspan.' : '')
    });
  }

  // diagramSvg(diag, beam) — the BMD + SFD as one SVG (two
  // stacked diagrams, sagging positive on the moment diagram).
  // Pure string builder; the curves are the recomputed points.
  function diagramSvg(diag, beam) {
    if (!diag || !diag.ok || !diag.points || !diag.points.length) return '';
    var W = 660, H = 320, padL = 64, padR = 16, padT = 26, padB = 22;
    var plotW = W - padL - padR, plotH = 118;
    var L = diag.L;
    function xPix(x) { return padL + (x / L) * plotW; }
    function yPixM(M, top) {
      var span = Math.max(Math.abs(diag.maxM), Math.abs(diag.minM), 1);
      return top + plotH / 2 - (M / span) * (plotH / 2 - 8);
    }
    function yPixV(V, top) {
      var span = Math.max(diag.maxV, 1);
      return top + plotH / 2 - (V / span) * (plotH / 2 - 8);
    }
    function pathFor(kind, top) {
      var d = '';
      diag.points.forEach(function (p, i) {
        var x = xPix(p.x).toFixed(1);
        var y = (kind === 'M' ? yPixM(p.M, top) : yPixV(p.V, top)).toFixed(1);
        d += (i === 0 ? 'M' : 'L') + x + ' ' + y;
      });
      return d;
    }
    function areaFor(kind, top) {
      var d = pathFor(kind, top);
      var y0 = (top + plotH / 2).toFixed(1);
      return d + 'L' + xPix(L).toFixed(1) + ' ' + y0 + 'L' + xPix(0).toFixed(1) + ' ' + y0 + 'Z';
    }
    function ticks(top, label, unit, fmt) {
      var out = '';
      [0, 0.25, 0.5, 0.75, 1].forEach(function (f) {
        var x = xPix(L * f);
        out += '<line x1="' + x.toFixed(1) + '" y1="' + top + '" x2="' + x.toFixed(1) + '" y2="' + (top + plotH) + '" stroke="#E5E7EB" stroke-width="1"/>' +
          '<text x="' + x.toFixed(1) + '" y="' + (top + plotH + 14) + '" font-size="9" text-anchor="middle" fill="#64748B" font-family="sans-serif">' + fmt(L * f) + '</text>';
      });
      out += '<text x="' + (padL - 8) + '" y="' + (top + 12) + '" font-size="10" text-anchor="end" fill="#0F172A" font-family="sans-serif" font-weight="bold">' + esc(label) + '</text>';
      out += '<text x="' + (padL - 8) + '" y="' + (top + 24) + '" font-size="9" text-anchor="end" fill="#64748B" font-family="sans-serif">' + esc(unit) + '</text>';
      return out;
    }
    var mTop = padT, vTop = padT + plotH + 48;
    var svg = '<svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Bending moment and shear force diagrams for beam ' + esc(beam.id) + ', span ' + diag.L + ' metres" style="max-width:660px;height:auto;display:block">' +
      '<text x="' + padL + '" y="14" font-size="11" fill="#0F172A" font-family="sans-serif" font-weight="bold">Bending moment diagram — ' + esc(beam.id) + ' · span ' + diag.L + ' m · ' + esc(diag.caseLabel) + '</text>' +
      ticks(mTop, 'M', 'kN·m', function (v) { return v.toFixed(2); }) +
      '<line x1="' + padL + '" y1="' + (mTop + plotH / 2) + '" x2="' + (W - padR) + '" y2="' + (mTop + plotH / 2) + '" stroke="#0F172A" stroke-width="1"/>' +
      '<path d="' + areaFor('M', mTop) + '" fill="#DBEAFE" stroke="none"/>' +
      '<path d="' + pathFor('M', mTop) + '" fill="none" stroke="#00497F" stroke-width="2"/>' +
      '<text x="' + (W - padR) + '" y="' + (mTop + plotH / 2 - 6) + '" font-size="10" text-anchor="end" fill="#00497F" font-family="sans-serif">max ' + diag.maxM + ' kN·m · left ' + diag.endM.left + ' · right ' + diag.endM.right + '</text>' +
      '<text x="' + padL + '" y="' + (vTop - 8) + '" font-size="11" fill="#0F172A" font-family="sans-serif" font-weight="bold">Shear force diagram — ' + esc(beam.id) + '</text>' +
      ticks(vTop, 'V', 'kN', function (v) { return v.toFixed(2); }) +
      '<line x1="' + padL + '" y1="' + (vTop + plotH / 2) + '" x2="' + (W - padR) + '" y2="' + (vTop + plotH / 2) + '" stroke="#0F172A" stroke-width="1"/>' +
      '<path d="' + areaFor('V', vTop) + '" fill="#FEE2E2" stroke="none"/>' +
      '<path d="' + pathFor('V', vTop) + '" fill="none" stroke="#93000B" stroke-width="2"/>' +
      '<text x="' + (W - padR) + '" y="' + (vTop + plotH / 2 - 6) + '" font-size="10" text-anchor="end" fill="#93000B" font-family="sans-serif">left ' + diag.endV.left + ' kN · right −' + diag.endV.right + ' kN · UDL ' + diag.w + ' kN/m' + (diag.method === 'coefficients' ? ' (envelope)' : '') + '</text>' +
      '<text x="' + (padL + plotW / 2) + '" y="' + (H - 4) + '" font-size="9" text-anchor="middle" fill="#64748B" font-family="sans-serif">distance along the span (m) — sagging positive on the moment diagram</text>' +
      '</svg>';
    return svg;
  }

  return {
    caseLoads: caseLoads,
    beamDiagram: beamDiagram,
    diagramSvg: diagramSvg,
    quadThrough: quadThrough
  };
});
