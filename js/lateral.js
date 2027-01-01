// Arch2Struct — Phase H3: non-ordinary members + lateral.
//
// Combined footings, rafts, pile caps, shear walls, wind/lateral
// analysis and the seismic note.
//
// Sources (verified before building — see
// ~/workspace/arch2struct/analysis-factcheck.md, "Phase H3" section):
//   - Deep beams: CIRIA Guide 2 (in js/design.js, not here).
//   - Pile caps: BS 8110 cl. 3.11.4 — truss analogy
//     T = ΣR·x/d per side, As = T/(0.87·fy); shear section 0.2D inside
//     the pile face, vc enhanced 2d/av; column-face limit
//     min(0.85√fcu, 5).
//   - Combined footings: centroid under the resultant (uniform
//     pressure), rectangular only, inverted beam; bending / shear /
//     punching per BS 8110 §3.11 / §3.4.4 / §3.4.5.
//   - Rafts: rigid (conventional) strip method — resultant central,
//     corner pressures q = ΣP/A ± ΣP·ex/Zy ± ΣP·ey/Zx ≤ qa, strips
//     between column lines as continuous beams.
//   - Shear walls: BS 8110 §3.9 — wall = length > 4 × thickness;
//     in-plane flexure by the §3.4.4 machinery, horizontal shear steel
//     from Table 3.8 vc, min vertical 0.4% / horizontal 0.25% (cl. 3.12.5).
//   - Wind: BS 6399-2 — Vs = Vb·Sa·Sd·Ss·Sp, Ve = Vs·Sb,
//     qs = 0.613·Ve², net pressure 0.85·qs·(CpeW − CpeL)·Ca·(1 + Cr);
//     storey shear = sum of floor forces above; overturning
//     ΣF·h vs resisting W·B/2.
//   - Seismic: NOTE only — no Nigerian code value exists (see
//     seismicNote). No coefficients are invented anywhere in this file.
//
// The design module (js/design.js) is resolved LAZILY at call time
// (design.js does the same for this module) so neither file needs the
// other at load time and no circular-load failure is possible.
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;
  var AN = null;
  if (typeof require !== 'undefined') {
    try { AN = require('./analysis.js'); } catch (e) { AN = null; }
  }
  if (!AN && root.A2S && root.A2S.analysis) AN = root.A2S.analysis;
  if (!AN) throw new Error('js/lateral.js needs js/analysis.js (trace helpers) — load analysis.js first.');

  // The design module is needed for flexure / shear / bar helpers.
  // Resolved lazily at each call so the browser (where design.js is
  // loaded before lateral.js) and Node (where require works) both work.
  function designModule() {
    var D = null;
    if (typeof require !== 'undefined') {
      try { D = require('./design.js'); } catch (e) { D = null; }
    }
    if (!D && root.A2S && root.A2S.design) D = root.A2S.design;
    return D;
  }

  function r3(v) { return Math.round(v * 1000) / 1000; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function trace(v, unit, source, formula, clause, inputs) { return AN.trace(v, unit, source, formula, clause, inputs); }
  function inp(n, v, u, s) { return AN.inp(n, v, u, s); }
  function ceilTo(v, step) { return Math.ceil(v / step) * step; }
  function floorTo(v, step) { return Math.floor(v / step) * step; }

  function pushCheck(checks, id, label, demand, capacity, ratio, pass, clause, steps, problem, fix) {
    checks.push({ id: id, label: label, demand: demand, capacity: capacity, ratio: r3(ratio), result: pass ? 'pass' : 'fail', clause: clause, steps: steps || [], problem: problem || null, fix: fix || null });
  }
  function worstRatio(checks) {
    var w = 0;
    checks.forEach(function (c) { if (c.ratio > w) w = c.ratio; });
    return r3(w);
  }
  function failReasons(checks) {
    var out = [];
    checks.forEach(function (c) { if (c.result === 'fail' && c.problem && out.indexOf(c.problem) < 0) out.push(c.problem); });
    return out;
  }

  // Must-verify notes for the H3 rules. Where the design module is
  // available its MUST_VERIFY entries are used instead (single source);
  // the copies here are the fallback so the lateral module can stand
  // alone in tests that load it without design.js.
  var MUST_VERIFY_H3 = {
    ciriaDeepBeam1997: 'Deep beams are designed by the CIRIA Guide 2 method, written to BS 8110:1985 (0.87·fy); the module applies the CIRIA formulas (Mu = 0.12·fcu·b·ha², Z = 0.2·l + 0.4·ha single-span / 0.2·l + 0.3·ha continuous) with the settled 0.87·fy design stress (Amendment 3, γm,steel = 1.15) and 1997-edition vc — the CIRIA text uses 0.87·fy (1985), so the CIRIA formulas now align with the settled factor; confirm the Mu coefficient and the Z formulas against the 1997 edition text. The applied moments come from the Table 3.5 / substitute-frame line analysis (beam theory), which a deep beam does not strictly follow.',
    pileCapFace085: 'Pile-cap column-face maximum shear min(0.85√fcu, 5 N/mm²) (build-construct, citing BS 8110 cl. 3.11.4) vs the pad-footing face limit min(0.8√fcu, 5) — confirm 0.85 against the code text.',
    pileCapShearEnhancementCap: 'The 2d/av enhancement of vc at the pile-cap 0.2D shear section (BS 8110 cl. 3.11.4.4) is applied uncapped except for the absolute min(0.8√fcu, 5) check — confirm whether the code caps the enhanced vc.',
    raftRigidCheck: 'The raft is designed by the rigid (conventional) strip method, which assumes the raft is rigid. The 1.75/λ rigidity check needs the subgrade modulus ks, which the site does not hold — the engineer must confirm rigidity, or the raft is a ProtaStructure handoff.',
    raftStripUniform: 'Raft strip moments use the maximum corner ultimate pressure for every strip (conservative) rather than the linear pressure at each strip — confirm against a worked raft example.',
    shearWallFlexureCouple: 'Shear-wall in-plane flexure is designed with the beam flexure machinery (K/z/As, BS 8110 cl. 3.4.4) with the steel concentrated as end-zone steel — confirm against a BS 8110 §3.9 worked example; the end-zone width (max(225 mm, 0.15·Lw)) is a module detailing choice.',
    shearWallLe: 'Shear-wall effective height le = 0.75 × storey height (braced, monolithic, BS 8110 Table 3.19 end condition 1/1) is assumed for the slenderness check — confirm the §3.9.3 le rule for walls against the code text.',
    shearWallVcAxial: 'The HKIE enhanced-vc formula for walls under axial load was not used (its printed form is garbled in the available copy) — the plain Table 3.8 vc is used instead, which is conservative where axial compression helps; confirm the enhanced formula against the code text.',
    windCpTable5: 'Wind pressure coefficients Cpe windward +0.7 / leeward −0.3 are simplified defaults — confirm the exact values against BS 6399-2 Table 5 for the building\'s H/W.',
    windFrameShare: 'Where shear walls exist, walls are checked as if they take the full storey shear among themselves (shares by stiffness sum to 1); the frame\'s share is not computed and the frame lateral check stays a ProtaStructure handoff.',
    seismicNote: 'No Nigerian seismic design value (zone factor, PGA, response spectrum) was found in a design code — the 0.15g (Nature paper) and 0.05g (Abuja study) figures are papers\' classifications / assumptions, not code values, and are NOT used as design inputs. The seismic note is a note, not a design.'
  };
  function mvNote(key) {
    var D = designModule();
    if (D && D.MUST_VERIFY && D.MUST_VERIFY[key]) return D.MUST_VERIFY[key];
    return MUST_VERIFY_H3[key] || '';
  }
  function mvEntry(key) { return { key: key, note: mvNote(key) }; }

  // ------------------------------------------------------------------
  // Combined footing
  // ------------------------------------------------------------------
  // Two columns on one axis-aligned grid line, one rectangular pad
  // whose centroid sits under the service resultant (uniform pressure).
  // Rectangular only; trapezoidal is outside scope.
  // colA, colB: { id, x, y (m), colB, colH (mm), serviceN, ultN,
  //   ultNRed, MxUlt, MyUlt } — serviceN/ultN in kN, moments in kNm.
  // ctx: { bearingPressure (kN/m²), bearingAssumed, bearingSource,
  //   fcu, fy, coverMm, linkDiaMm, maxFootingSizeMm,
  //   maxFootingDepthMm, maxCombinedLengthMm }.
  function designCombinedFooting(colA, colB, ctx) {
    var D = designModule();
    var checks = [];
    var steps = [];
    var id = 'CF-' + colA.id + '-' + colB.id;
    var base = { id: id, kind: 'combined', columns: [colA.id, colB.id], colB: colA.colB, colH: colA.colH, coverMm: ctx.coverMm, checks: checks, steps: steps, mustVerify: [], outsideScope: null, selfWeight: 0, bearingMax: 0, bearingPressure: 0, bearingAllowable: ctx.bearingPressure, assumed: !!ctx.bearingAssumed, bearingSource: ctx.bearingSource || '' };
    if (!D) {
      base.outsideScope = 'design module unavailable — combined footing cannot be designed.';
      pushCheck(checks, 'combined-module', 'Design module', 'unavailable', '—', 99, false, '—', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      return base;
    }
    // Axis-aligned on one grid line?
    var dx = Math.abs(colB.x - colA.x), dy = Math.abs(colB.y - colA.y);
    var horizontal = dy < 0.01 && dx >= 0.01;
    var vertical = dx < 0.01 && dy >= 0.01;
    if (!horizontal && !vertical) {
      base.outsideScope = 'Columns ' + colA.id + ' and ' + colB.id + ' are not on one axis-aligned grid line (offset ' + r2(dx) + ' m × ' + r2(dy) + ' m) — a rectangular combined footing needs one grid line. Design in ProtaStructure.';
      pushCheck(checks, 'combined-geometry', 'Combined-footing geometry', 'offset ' + r2(dx) + ' m × ' + r2(dy) + ' m', 'one grid line', 99, false, 'BS 8110 §3.11 (rectangular combined)', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      return base;
    }
    var S = horizontal ? dx : dy; // centre-to-centre, m
    var first = horizontal ? (colA.x < colB.x ? colA : colB) : (colA.y < colB.y ? colA : colB);
    var second = first === colA ? colB : colA;
    var PA = first.serviceN, PB = second.serviceN;
    var PAu = first.ultN, PBu = second.ultN;
    var R = PA + PB;
    var xBar = PB * S / R; // resultant from the first column, m
    var o1 = 0.300; // minimum edge projection, m
    var L = 2 * (xBar + o1); // centroid under the resultant
    var o2 = L - S - o1;
    steps.push(trace(L, 'm', 'resultant geometry', 'L = 2·(x̄ + o1) = 2·(' + r3(xBar) + ' + 0.300)', 'combined-footing centroid rule', [inp('x̄ (resultant from ' + first.id + ')', r3(xBar), 'm'), inp('o1 (edge projection)', 0.3, 'm'), inp('S (column centres)', r3(S), 'm')]));
    if (o2 < 0.150) {
      base.outsideScope = 'The resultant sits so far from the second column that the rectangular pad needs a ' + Math.round(o2 * 1000) + ' mm projection on the far side (minimum 150 mm) — a trapezoidal footing is needed. Design in ProtaStructure.';
      pushCheck(checks, 'combined-geometry', 'Combined-footing geometry', 'far projection ' + Math.round(o2 * 1000) + ' mm', '≥ 150 mm', 99, false, 'rectangular combined footing', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      base.L = r3(L); base.B = 0; base.h = 0; base.x = r3((first.x + second.x) / 2); base.y = r3((first.y + second.y) / 2);
      base.direction = horizontal ? 'x' : 'y';
      return base;
    }
    if (L * 1000 > ctx.maxCombinedLengthMm) {
      base.outsideScope = 'Combined footing length ' + Math.round(L * 1000) + ' mm exceeds the module limit ' + ctx.maxCombinedLengthMm + ' mm — a combined footing this long is outside scope. Design in ProtaStructure.';
      pushCheck(checks, 'combined-length', 'Combined-footing length', Math.round(L * 1000) + ' mm', '≤ ' + ctx.maxCombinedLengthMm + ' mm', 99, false, 'module limit', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      base.L = r3(L); base.B = 0; base.h = 0; base.x = r3((first.x + second.x) / 2); base.y = r3((first.y + second.y) / 2);
      base.direction = horizontal ? 'x' : 'y';
      return base;
    }
    // Width from the service resultant + 10% self-weight allowance,
    // then re-checked with the real weight (same pattern as pads).
    // Deepening a footing makes its weight (and bearing pressure)
    // WORSE, so a bearing failure is fixed by WIDENING, not by
    // deepening: the search runs over widths (50 mm steps) and, for
    // each width, over depths (300 mm to the module max, 50 mm steps).
    var B0 = ceilTo((R * 1.1 / ctx.bearingPressure) / L * 1000, 50) / 1000; // m
    var centre = horizontal ? { x: first.x + L / 2 - o1, y: first.y } : { x: first.x, y: first.y + L / 2 - o1 };
    base.x = r3(centre.x); base.y = r3(centre.y); base.direction = horizontal ? 'x' : 'y';
    base.L = r3(L);
    var best = null, bestB = B0;
    for (var B = B0; B * 1000 <= ctx.maxFootingSizeMm; B = Math.round((B * 1000 + 50)) / 1000) {
      for (var h = 300; h <= ctx.maxFootingDepthMm; h += 50) {
        var cand = combinedTry(first, second, S, o1, L, B, h, ctx, D, horizontal);
        cand.h = h; cand.B = B;
        if (cand.pass) { best = cand; bestB = B; break; }
        if (!best || cand.worstRatio < best.worstRatio) { best = cand; bestB = B; }
      }
      if (best && best.pass) break;
    }
    if (!best) {
      pushCheck(checks, 'combined-width', 'Combined-footing width', 'bearing fails at every width', '≤ ' + ctx.maxFootingSizeMm + ' mm', 99, false, 'module limit', [], 'Bearing fails even at the maximum width ' + ctx.maxFootingSizeMm + ' mm — use piles or a raft.');
      base.pass = false; base.worstRatio = 99; base.failReasons = failReasons(checks);
      base.L = r3(L); base.B = r3(B0); base.h = 0;
      return base;
    }
    base.B = r3(bestB);
    var c = best;
    base.h = c.h;
    base.selfWeight = c.selfWeight;
    base.bearingMax = c.bearingMax; base.bearingPressure = c.bearingMax;
    base.xFlex = c.xFlex; base.topFlex = c.topFlex; base.yFlex = c.yFlex;
    base.topLengthMm = c.topLengthMm;
    base.dx = c.dx; base.dy = c.dy;
    base.checks = c.checks;
    base.steps = steps.concat(c.steps);
    base.pass = c.pass; base.worstRatio = c.worstRatio; base.failReasons = c.failReasons;
    return base;
  }

  // One trial depth for a combined footing. Returns the full check set.
  function combinedTry(first, second, S, o1, L, B, h, ctx, D, horizontal) {
    var checks = [];
    var steps = [];
    var fcu = ctx.fcu, fy = ctx.fy, cover = ctx.coverMm, linkDia = ctx.linkDiaMm;
    var W = L * B * h * 24 / 1000; // kN (L,B in m, h in mm) (24 kN/m³)
    var PA = first.serviceN, PB = second.serviceN;
    var R = PA + PB;
    var qSer = (R + W) / (L * B);
    steps.push(trace(qSer, 'kN/m²', 'bearing pressure', 'q = (R + W)/(L·B)', 'BS 8110 §3.11', [inp('R (service resultant)', r1(R), 'kN'), inp('W (self weight)', r1(W), 'kN'), inp('L', r2(L), 'm'), inp('B', r2(B), 'm')]));
    var qAllow = ctx.bearingPressure;
    pushCheck(checks, 'combined-bearing', 'Bearing pressure', 'q = ' + r1(qSer) + ' kN/m²', 'qa = ' + qAllow + ' kN/m²', qSer / qAllow, qSer <= qAllow, 'BS 8110 §3.11', steps, qSer > qAllow ? 'bearing pressure ' + r1(qSer) + ' kN/m² exceeds the allowable ' + qAllow + ' kN/m² — widen the footing or use piles' : null, 'widen the footing or use piles');
    // Ultimate uniform pressure (self weight factored 1.4).
    var Ru = first.ultN + second.ultN;
    var qUlt = (Ru + 1.4 * W) / (L * B);
    var w = qUlt * B; // kN/m along the length
    // Reactions from equilibrium (supports at o1 and o1+S from the
    // left edge; UDL over the whole length).
    var RB = w * L * (L / 2 - o1) / S;
    var RA = w * L - RB;
    // Moment diagram, 201 stations. Sagging positive.
    var n = 200;
    var Ms = [];
    var maxSag = 0, maxHog = 0, xFirstHog = null, xLastHog = null;
    for (var i = 0; i <= n; i++) {
      var x = L * i / n;
      var M = -w * x * x / 2;
      if (x > o1) M += RA * (x - o1);
      if (x > o1 + S) M += RB * (x - o1 - S);
      Ms.push(M);
      if (M > maxSag) maxSag = M;
      if (M < maxHog) maxHog = M;
      if (M < -0.5) { if (xFirstHog === null) xFirstHog = x; xLastHog = x; }
    }
    var BMm = Math.round(B * 1000);
    var flexBot = D.designFlexure(maxSag, BMm, h, fcu, fy, cover, linkDia);
    var flexTop = D.designFlexure(Math.abs(maxHog), BMm, h, fcu, fy, cover, linkDia);
    var topLen = 0;
    if (xFirstHog !== null && flexTop.bars) {
      topLen = Math.ceil(((xLastHog - xFirstHog) * 1000 + 2 * 12 * flexTop.bars.dia) / 50) * 50;
    }
    pushCheck(checks, 'combined-long-sag', 'Longitudinal sagging (bottom steel)', 'M = ' + r1(maxSag) + ' kNm', flexBot.bars ? 'provided ' + flexBot.bars.count + 'Y' + flexBot.bars.dia + ' = ' + r1(flexBot.AsProv) + ' mm²' : 'no bars fit', flexBot.bars ? flexBot.flexureRatio : 99, !!flexBot.bars && flexBot.flexureRatio <= 1, 'BS 8110 3.4.4 (inverted beam)', flexBot.steps, !flexBot.bars ? 'no bar arrangement fits the width for ' + r1(flexBot.AsReq) + ' mm²' : (flexBot.flexureRatio > 1 ? 'sagging steel ' + r1(flexBot.AsProv) + ' mm² is below the required ' + r1(flexBot.AsReq) + ' mm²' : null), 'deepen the footing or widen it');
    pushCheck(checks, 'combined-long-hog', 'Longitudinal hogging (top steel)', 'M = ' + r1(Math.abs(maxHog)) + ' kNm', flexTop.bars ? 'provided ' + flexTop.bars.count + 'Y' + flexTop.bars.dia + ' = ' + r1(flexTop.AsProv) + ' mm²' : 'no bars fit', flexTop.bars ? flexTop.flexureRatio : 99, !!flexTop.bars && flexTop.flexureRatio <= 1, 'BS 8110 3.4.4 (inverted beam)', flexTop.steps, !flexTop.bars ? 'no bar arrangement fits the width for ' + r1(flexTop.AsReq) + ' mm²' : (flexTop.flexureRatio > 1 ? 'hogging steel ' + r1(flexTop.AsProv) + ' mm² is below the required ' + r1(flexTop.AsReq) + ' mm²' : null), 'deepen the footing or widen it');
    // Transverse steel under each column (per metre), heaviest governs.
    var trans = [];
    [first, second].forEach(function (col) {
      var colW = horizontal ? col.colH : col.colB; // across the width
      var c = (B - colW / 1000) / 2;
      var mPerM = qUlt * c * c / 2;
      var fl = D.designFootingFlexure(mPerM, h, fcu, fy, cover, 'transverse', colW, BMm, null);
      trans.push({ col: col.id, flex: fl, c: c });
    });
    var yFlex = trans[0].flex;
    if (trans[1] && trans[1].flex.AsReq > yFlex.AsReq) yFlex = trans[1].flex;
    pushCheck(checks, 'combined-transverse', 'Transverse steel under each column', 'M = ' + r1(Math.max(trans[0].flex.MperM, trans[1] ? trans[1].flex.MperM : 0)) + ' kNm/m', yFlex.bars ? 'provided ' + yFlex.bars.count + 'Y' + yFlex.bars.dia + ' /m' : 'no bars fit', yFlex.bars ? yFlex.flexureRatio : 99, !!yFlex.bars && yFlex.flexureRatio <= 1, 'BS 8110 3.4.4 / 3.11', yFlex.steps, !yFlex.bars ? 'no transverse bar arrangement fits' : (yFlex.flexureRatio > 1 ? 'transverse steel is below the required area' : null), 'deepen the footing');
    // Line shear at 1.0d from each column face (inverted beam).
    var dBot = flexBot.d;
    var d = dBot / 1000; // m
    var vA = Math.abs(RA - w * (o1 + d));
    var vB = Math.abs(RA - w * (o1 + S - d));
    var Vmax = Math.max(vA, vB);
    var v = Vmax * 1000 / (BMm * dBot);
    var vcRes = D.shearVc(flexBot.AsProv, BMm, dBot, fcu);
    var vc = vcRes.vc;
    pushCheck(checks, 'combined-shear', 'Line shear (1.0d from the column face)', 'v = ' + r3(v) + ' N/mm²', 'vc = ' + r3(vc) + ' N/mm²', vc > 0 ? v / vc : 99, v <= vc, 'BS 8110 3.4.5 / Table 3.8', vcRes.steps, v > vc ? 'line shear ' + r3(v) + ' N/mm² exceeds vc ' + r3(vc) + ' N/mm²' : null, 'deepen the footing');
    // Punching under each column (same machinery as pads).
    [first, second].forEach(function (col) {
      var p = D.punchingCheck(col.ultN, qUlt, col.colB, col.colH, Math.round(L * 1000), BMm, Math.round((flexBot.d + yFlex.d) / 2), yFlex.AsProvPerM || 0, fcu, fy, linkDia);
      var g = p.governing || { v: 0, vc: 0, ratio: 0, steps: [] };
      // A negative net shear (upward pressure inside the perimeter
      // exceeds the column load) means no punching shear at all.
      var gv = Math.max(0, g.v);
      pushCheck(checks, 'combined-punching-' + col.id, 'Punching under ' + col.id, 'v = ' + r3(gv) + ' N/mm²', 'vc = ' + r3(g.vc) + ' N/mm²', Math.max(0, p.worstRatio), p.pass, 'BS 8110 3.7.7 / 3.11', g.steps || [], p.pass ? null : 'punching shear under ' + col.id + ' exceeds the capacity', 'deepen the footing or enlarge the column');
    });
    var pass = checks.every(function (c) { return c.result === 'pass'; });
    return {
      h: h, selfWeight: r2(W), bearingMax: r1(qSer),
      xFlex: flexBot, topFlex: flexTop, yFlex: yFlex, topLengthMm: topLen,
      dx: r3(RA), dy: r3(RB), checks: checks, steps: steps,
      pass: pass, worstRatio: worstRatio(checks), failReasons: failReasons(checks)
    };
  }

  // ------------------------------------------------------------------
  // Raft / mat foundation
  // ------------------------------------------------------------------
  // Rigid (conventional) strip method: plan = column extents + edge
  // margin; resultant must sit centrally (qmin ≥ 0); strips between
  // column lines are continuous beams loaded by the maximum corner
  // ultimate pressure (conservative — see must-verify raftStripUniform).
  // cols: [{ id, x, y, colB, colH, serviceN, ultN }].
  // ctx: { bearingPressure, bearingAssumed, bearingSource, fcu, fy,
  //   coverMm, linkDiaMm, raftEdgeMm, maxFootingDepthMm }.
  function designRaft(cols, ctx) {
    var D = designModule();
    var checks = [];
    var steps = [];
    var base = { id: 'RF1', kind: 'raft', coverMm: ctx.coverMm, checks: checks, steps: steps, mustVerify: [mvEntry('raftRigidCheck'), mvEntry('raftStripUniform')], outsideScope: null, selfWeight: 0, bearingMax: 0, bearingMin: 0, bearingPressure: 0, bearingAllowable: ctx.bearingPressure, assumed: !!ctx.bearingAssumed, bearingSource: ctx.bearingSource || '' };
    if (!D) {
      base.outsideScope = 'design module unavailable — raft cannot be designed.';
      pushCheck(checks, 'raft-module', 'Design module', 'unavailable', '—', 99, false, '—', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      return base;
    }
    if (!cols || cols.length < 2) {
      base.outsideScope = 'A raft needs at least two columns — with one column a pad footing is the answer.';
      pushCheck(checks, 'raft-geometry', 'Raft geometry', cols ? cols.length + ' column(s)' : 'no columns', '≥ 2 columns', 99, false, '—', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      return base;
    }
    var edge = (ctx.raftEdgeMm || 500) / 1000; // m
    var xs = cols.map(function (c) { return c.x; });
    var ys = cols.map(function (c) { return c.y; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var L = (maxX - minX) + 2 * edge;
    var B = (maxY - minY) + 2 * edge;
    var cx = minX - edge + L / 2, cy = minY - edge + B / 2;
    var P = 0, Pu = 0, mx = 0, my = 0;
    cols.forEach(function (c) { P += c.serviceN; Pu += c.ultN; mx += c.serviceN * c.x; my += c.serviceN * c.y; });
    var xBar = mx / P, yBar = my / P;
    var ex = xBar - cx, ey = yBar - cy;
    var A = L * B;
    steps.push(trace(P, 'kN', 'service resultant', 'ΣP over ' + cols.length + ' columns', 'BS 8110 §3.11 (raft)', [inp('ΣP (service)', r1(P), 'kN'), inp('resultant (x̄, ȳ)', '(' + r3(xBar) + ', ' + r3(yBar) + ')', 'm'), inp('centroid (cx, cy)', '(' + r3(cx) + ', ' + r3(cy) + ')', 'm'), inp('eccentricity (ex, ey)', '(' + r3(ex) + ', ' + r3(ey) + ')', 'm')]));
    var best = null;
    for (var h = 300; h <= 1000; h += 50) {
      var cand = raftTry(cols, L, B, cx, cy, ex, ey, P, Pu, A, h, ctx, D);
      cand.h = h;
      if (cand.pass) { best = cand; break; }
      if (!best || cand.worstRatio < best.worstRatio) best = cand;
    }
    var c = best;
    base.L = r3(L); base.B = r3(B); base.h = c.h;
    base.x = r3(cx); base.y = r3(cy);
    base.selfWeight = c.selfWeight;
    base.bearingMax = c.bearingMax; base.bearingMin = c.bearingMin; base.bearingPressure = c.bearingAvg;
    base.xFlexBottom = c.xFlexBottom; base.xFlexTop = c.xFlexTop;
    base.yFlexBottom = c.yFlexBottom; base.yFlexTop = c.yFlexTop;
    base.strips = c.strips;
    base.checks = c.checks;
    base.steps = steps.concat(c.steps);
    base.pass = c.pass; base.worstRatio = c.worstRatio; base.failReasons = c.failReasons;
    return base;
  }

  function raftTry(cols, L, B, cx, cy, ex, ey, P, Pu, A, h, ctx, D) {
    var checks = [];
    var steps = [];
    var fcu = ctx.fcu, fy = ctx.fy, cover = ctx.coverMm, linkDia = ctx.linkDiaMm;
    var W = L * B * h * 24 / 1000; // kN (L,B in m, h in mm)
    var Ptot = P + W;
    var Putot = Pu + 1.4 * W;
    var qAvg = Ptot / A;
    // Corner pressures (service): q = P/A·(1 ± 6ex/L ± 6ey/B).
    var qMax = qAvg * (1 + 6 * Math.abs(ex) / L + 6 * Math.abs(ey) / B);
    var qMin = qAvg * (1 - 6 * Math.abs(ex) / L - 6 * Math.abs(ey) / B);
    steps.push(trace(qMax, 'kN/m²', 'maximum corner pressure', 'qmax = ΣP/A·(1 + 6|ex|/L + 6|ey|/B)', 'rigid raft method', [inp('ΣP + self weight', r1(Ptot), 'kN'), inp('A', r2(A), 'm²'), inp('ex', r3(ex), 'm'), inp('ey', r3(ey), 'm')]));
    pushCheck(checks, 'raft-bearing', 'Bearing pressure (maximum corner)', 'qmax = ' + r1(qMax) + ' kN/m²', 'qa = ' + ctx.bearingPressure + ' kN/m²', qMax / ctx.bearingPressure, qMax <= ctx.bearingPressure, 'BS 8110 §3.11', steps, qMax > ctx.bearingPressure ? 'maximum corner pressure ' + r1(qMax) + ' kN/m² exceeds the allowable ' + ctx.bearingPressure + ' kN/m² — enlarge the raft or use piles' : null, 'enlarge the raft or use piles');
    pushCheck(checks, 'raft-uplift', 'No uplift (minimum corner pressure)', 'qmin = ' + r1(qMin) + ' kN/m²', '≥ 0 kN/m²', qMin < 0 ? 99 : 0, qMin >= 0, 'rigid raft method', steps, qMin < 0 ? 'the resultant is too far off-centre — part of the raft would lift. Move the raft edge or re-balance the columns' : null, 'move the raft edge or re-balance the columns');
    // Ultimate corner pressure, scaled from the service values.
    var qUltMax = qMax * Putot / Ptot;
    var qUltAvg = Putot / A;
    // Strips in each direction. A strip is a continuous beam over the
    // column lines in that direction, loaded by qUltMax (the maximum
    // corner pressure — conservative for every strip).
    var strips = [];
    var edgeM = (ctx.raftEdgeMm || 500) / 1000;
    var xLo = Math.min.apply(null, cols.map(function (c) { return c.x; })) - edgeM;
    var xHi = Math.max.apply(null, cols.map(function (c) { return c.x; })) + edgeM;
    var yLo = Math.min.apply(null, cols.map(function (c) { return c.y; })) - edgeM;
    var yHi = Math.max.apply(null, cols.map(function (c) { return c.y; })) + edgeM;
    ['x', 'y'].forEach(function (dir) {
      // A line of columns at constant x is a strip spanning in y (and
      // vice versa); its width is measured on the line axis.
      var spanDir = dir === 'x' ? 'y' : 'x';
      var lo = dir === 'x' ? xLo : yLo, hi = dir === 'x' ? xHi : yHi;
      var lines = uniqueSorted(cols.map(function (c) { return dir === 'x' ? c.x : c.y; }));
      lines.forEach(function (line, li) {
        var lineCols = cols.filter(function (c) { return (dir === 'x' ? c.x : c.y) === line; })
          .sort(function (a, b) { return (dir === 'x' ? a.y - b.y : a.x - b.x); });
        if (lineCols.length < 2) return; // single-column line: no span
        var width;
        if (lines.length === 1) width = dir === 'x' ? B : L;
        else if (li === 0) width = (lines[1] - lines[0]) / 2 + (line - lo);
        else if (li === lines.length - 1) width = (lines[li] - lines[li - 1]) / 2 + (hi - line);
        else width = (lines[li + 1] - lines[li - 1]) / 2;
        var spans = [];
        for (var k = 0; k < lineCols.length - 1; k++) {
          var sLen = Math.abs((dir === 'x' ? lineCols[k + 1].y - lineCols[k].y : lineCols[k + 1].x - lineCols[k].x));
          if (sLen < 0.05) continue;
          spans.push({ L: sLen, g: qUltMax * width / 1.4, q: 0, points: [] });
        }
        if (!spans.length) return;
        var sol = D.solveContinuousBeam(spans);
        strips.push({ dir: spanDir, line: line, width: r3(width), spans: spans, solution: sol });
      });
    });
    // Worst sagging / hogging per metre in each direction.
    function worstFlex(dir, sagging) {
      var worstM = 0, worstSol = null;
      strips.filter(function (s) { return s.dir === dir; }).forEach(function (s) {
        var moments = sagging ? s.solution.governing.spanMoments : s.solution.governing.supportMoments;
        moments.forEach(function (m) {
          var val = sagging ? m.mid : m; // span moments are {mid}, supports are plain numbers
          var perM = Math.abs(val) / s.width;
          if (perM > worstM) { worstM = perM; worstSol = s; }
        });
      });
      if (!worstM) {
        // No moment in this face (e.g. single-span strips never hog):
        // the face still gets the 0.13% minimum steel.
        var flMin = D.designFlexure(0, 1000, h, fcu, fy, cover, linkDia);
        return { flex: flMin, M: 0, strip: null, minOnly: true };
      }
      var fl = D.designFlexure(worstM, 1000, h, fcu, fy, cover, linkDia);
      return { flex: fl, M: r1(worstM), strip: worstSol ? worstSol.line : null };
    }
    var xb = worstFlex('x', true), xt = worstFlex('x', false);
    var yb = worstFlex('y', true), yt = worstFlex('y', false);
    function flexCheck(id, label, wf, face) {
      if (!wf) {
        pushCheck(checks, id, label, 'no spans in this direction', '—', 0, true, 'BS 8110 3.4.4', [], null);
        return null;
      }
      var fl = wf.flex;
      pushCheck(checks, id, label, 'M = ' + r1(wf.M) + ' kNm/m', fl.bars ? 'provided ' + fl.bars.count + 'Y' + fl.bars.dia + ' /m = ' + r1(fl.AsProv) + ' mm²/m' : 'no bars fit', fl.bars ? fl.flexureRatio : 99, !!fl.bars && fl.flexureRatio <= 1, 'BS 8110 3.4.4', fl.steps, !fl.bars ? 'no bar arrangement fits 1 m of raft at ' + h + ' mm deep for ' + r1(fl.AsReq) + ' mm²/m' : (fl.flexureRatio > 1 ? face + ' steel ' + r1(fl.AsProv) + ' mm²/m is below the required ' + r1(fl.AsReq) + ' mm²/m' : null), 'deepen the raft');
      return fl;
    }
    var xBot = flexCheck('raft-x-bottom', 'Raft bottom steel (x strips)', xb, 'bottom');
    var xTop = flexCheck('raft-x-top', 'Raft top steel (x strips)', xt, 'top');
    var yBot = flexCheck('raft-y-bottom', 'Raft bottom steel (y strips)', yb, 'bottom');
    var yTop = flexCheck('raft-y-top', 'Raft top steel (y strips)', yt, 'top');
    // Line shear: worst strip shear, per metre, against vc.
    var vMax = 0, vStrip = null;
    strips.forEach(function (s) {
      s.solution.governing.shears.forEach(function (sh) {
        var v = Math.max(Math.abs(sh.left), Math.abs(sh.right)) / s.width;
        if (v > vMax) { vMax = v; vStrip = s; }
      });
    });
    var dBot = xBot ? xBot.d : (yBot ? yBot.d : h - cover - 25);
    var asPerM = xBot ? xBot.AsProv : 0;
    if (vStrip) {
      var vVal = vMax * 1000 / (1000 * dBot);
      var vcRes = D.shearVc(asPerM, 1000, dBot, fcu);
      pushCheck(checks, 'raft-shear', 'Line shear (worst strip)', 'v = ' + r3(vVal) + ' N/mm²', 'vc = ' + r3(vcRes.vc) + ' N/mm²', vcRes.vc > 0 ? vVal / vcRes.vc : 99, vVal <= vcRes.vc, 'BS 8110 3.4.5 / Table 3.8', vcRes.steps, vVal > vcRes.vc ? 'line shear ' + r3(vVal) + ' N/mm² exceeds vc ' + r3(vcRes.vc) + ' N/mm²' : null, 'deepen the raft');
    }
    // Punching under the heaviest column.
    var heavy = cols.slice().sort(function (a, b) { return b.ultN - a.ultN; })[0];
    var p = D.punchingCheck(heavy.ultN, qUltAvg, heavy.colB, heavy.colH, Math.round(L * 1000), Math.round(B * 1000), Math.round(dBot), asPerM, fcu, fy, linkDia);
    var pg = p.governing || { v: 0, vc: 0, steps: [] };
    var pgv = Math.max(0, pg.v);
    pushCheck(checks, 'raft-punching', 'Punching under the heaviest column (' + heavy.id + ')', 'v = ' + r3(pgv) + ' N/mm²', 'vc = ' + r3(pg.vc) + ' N/mm²', Math.max(0, p.worstRatio), p.pass, 'BS 8110 3.7.7 / 3.11', pg.steps || [], p.pass ? null : 'punching shear under ' + heavy.id + ' exceeds the capacity', 'deepen the raft or enlarge the column');
    var pass = checks.every(function (c) { return c.result === 'pass'; });
    return {
      h: h, selfWeight: r2(W), bearingMax: r1(qMax), bearingMin: r1(qMin), bearingAvg: r1(qAvg),
      xFlexBottom: xBot, xFlexTop: xTop, yFlexBottom: yBot, yFlexTop: yTop,
      strips: strips.map(function (s) { return { dir: s.dir, line: s.line, width: s.width, spans: s.spans.length }; }),
      checks: checks, steps: steps,
      pass: pass, worstRatio: worstRatio(checks), failReasons: failReasons(checks)
    };
  }
  function uniqueSorted(arr) {
    var out = [];
    arr.slice().sort(function (a, b) { return a - b; }).forEach(function (v) {
      if (!out.length || Math.abs(v - out[out.length - 1]) > 0.001) out.push(v);
    });
    return out;
  }

  // ------------------------------------------------------------------
  // Pile cap
  // ------------------------------------------------------------------
  // Pile capacity is a REQUIRED engineer input (no default): the site
  // designs the CAP only — the piles themselves (structural and
  // geotechnical capacity) are the piling engineer's. The cap is
  // designed by the BS 8110 cl. 3.11.4 truss analogy: T = ΣR·x/d over
  // the piles on one side, As = T/(0.87·fy). Pile spacing 3D,
  // centre-to-edge 1D. Punching is NOT checked: at 3D spacing it is
  // not triggered (stated on the card).
  // col: { id, x, y, colB, colH (mm), serviceN, ultN, ultNRed,
  //   MxUlt, MyUlt }. ctx: { fcu, fy, coverMm, linkDiaMm,
  //   pileCapacityKN, pileDiaMm, pileSource, maxFootingDepthMm }.
  function designPileCap(col, ctx) {
    var D = designModule();
    var checks = [];
    var steps = [];
    var base = { id: 'PC-' + col.id, kind: 'pile-cap', colId: col.id, x: col.x, y: col.y, colB: col.colB, colH: col.colH, coverMm: ctx.coverMm, checks: checks, steps: steps, mustVerify: [mvEntry('pileCapFace085'), mvEntry('pileCapShearEnhancementCap')], outsideScope: null, blocked: false, blockedReason: '', selfWeight: 0, pileDiaMm: ctx.pileDiaMm || 450, pileCapacityKN: ctx.pileCapacityKN, pileSource: ctx.pileSource || '' };
    if (!D) {
      base.outsideScope = 'design module unavailable — pile cap cannot be designed.';
      pushCheck(checks, 'pilecap-module', 'Design module', 'unavailable', '—', 99, false, '—', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      return base;
    }
    if (!isNum(ctx.pileCapacityKN) || ctx.pileCapacityKN <= 0) {
      base.blocked = true;
      base.blockedReason = 'No pile capacity entered — pile-cap design is blocked. Enter the allowable pile capacity (kN) with its source (piling engineer / load test / geotechnical report) on the Footings page. The site never invents a pile capacity.';
      pushCheck(checks, 'pilecap-capacity', 'Pile capacity', 'not entered', 'required input', 99, false, 'BS 8110 §3.11 (pile caps)', [], base.blockedReason);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.blockedReason];
      return base;
    }
    var Dia = ctx.pileDiaMm || 450; // mm
    var s = 3 * Dia / 1000; // pile spacing, m (3D)
    var n = Math.ceil(col.serviceN / ctx.pileCapacityKN);
    if (n > 6) {
      base.outsideScope = 'The service load ' + Math.round(col.serviceN) + ' kN needs ' + n + ' piles at ' + ctx.pileCapacityKN + ' kN each — more than the 6-pile module limit. A larger pile, higher capacity, or a raft is the fix; otherwise design in ProtaStructure.';
      pushCheck(checks, 'pilecap-count', 'Number of piles', n + ' piles needed', '≤ 6 piles', 99, false, 'module limit', [], base.outsideScope);
      base.nPiles = n; base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      return base;
    }
    var layouts = {
      1: [[0, 0]],
      2: [[-s / 2, 0], [s / 2, 0]],
      3: [[0, s / Math.sqrt(3)], [-s / 2, -s / (2 * Math.sqrt(3))], [s / 2, -s / (2 * Math.sqrt(3))]],
      4: [[-s / 2, -s / 2], [s / 2, -s / 2], [-s / 2, s / 2], [s / 2, s / 2]],
      5: [[-s / 2, -s / 2], [s / 2, -s / 2], [-s / 2, s / 2], [s / 2, s / 2], [0, 0]],
      6: [[-s, -s / 2], [0, -s / 2], [s, -s / 2], [-s, s / 2], [0, s / 2], [s, s / 2]]
    };
    var piles = layouts[n].map(function (p) { return { x: r3(p[0]), y: r3(p[1]) }; });
    var edge = Dia / 1000; // centre-to-edge = 1D
    var spanX = Math.max.apply(null, piles.map(function (p) { return p.x; })) - Math.min.apply(null, piles.map(function (p) { return p.x; }));
    var spanY = Math.max.apply(null, piles.map(function (p) { return p.y; })) - Math.min.apply(null, piles.map(function (p) { return p.y; }));
    var L = spanX + 2 * edge, B = spanY + 2 * edge;
    var h0 = Math.max(600, ceilTo(2.2 * Dia, 50));
    var best = null;
    for (var h = h0; h <= 1500; h += 50) {
      var cand = pileCapTry(col, piles, L, B, h, Dia, ctx, D);
      cand.h = h;
      if (cand.pass) { best = cand; break; }
      if (!best || cand.worstRatio < best.worstRatio) best = cand;
    }
    var c = best;
    base.nPiles = n; base.piles = c.piles;
    base.L = r3(L); base.B = r3(B); base.h = c.h;
    base.selfWeight = c.selfWeight;
    base.maxPileReactionSer = c.maxPileReactionSer;
    base.xFlex = c.xFlex; base.yFlex = c.yFlex;
    base.checks = c.checks;
    base.steps = steps.concat(c.steps);
    base.pass = c.pass; base.worstRatio = c.worstRatio; base.failReasons = c.failReasons;
    base.punchingNote = 'Punching is not checked: at 3D pile spacing the BS 8110 cl. 3.11.4.5 punching check is not triggered (the column-face shear check governs).';
    return base;
  }

  function pileCapTry(col, piles, L, B, h, Dia, ctx, D) {
    var checks = [];
    var steps = [];
    var fcu = ctx.fcu, fy = ctx.fy, cover = ctx.coverMm, linkDia = ctx.linkDiaMm;
    var W = L * B * h * 24 / 1000; // kN (L,B in m, h in mm)
    var Nser = col.serviceN + W;
    var Nult = col.ultN + 1.4 * W;
    // Column moments scale with the load (service ≈ ultimate ×
    // Nser/Nult) — the same proportion used for pad footings.
    var scale = Nser / Nult;
    var MxSer = (col.MxUlt || 0) * scale, MySer = (col.MyUlt || 0) * scale;
    var n = piles.length;
    var sx2 = 0, sy2 = 0;
    piles.forEach(function (p) { sx2 += p.x * p.x; sy2 += p.y * p.y; });
    function reactions(N, Mx, My) {
      return piles.map(function (p) {
        var r = N / n;
        if (sx2 > 0) r += My * p.x / sx2;
        if (sy2 > 0) r += Mx * p.y / sy2;
        return r;
      });
    }
    var rSer = reactions(Nser, MxSer, MySer);
    var rUlt = reactions(Nult, col.MxUlt || 0, col.MyUlt || 0);
    var maxSer = Math.max.apply(null, rSer);
    var minSer = Math.min.apply(null, rSer);
    steps.push(trace(maxSer, 'kN', 'maximum pile reaction (service)', 'R = N/n ± Mx·y/Σy² ± My·x/Σx²', 'BS 8110 3.11.4 (truss analogy)', [inp('N (service, incl. cap)', r1(Nser), 'kN'), inp('n piles', n, ''), inp('Mx (service)', r1(MxSer), 'kNm'), inp('My (service)', r1(MySer), 'kNm')]));
    pushCheck(checks, 'pilecap-reaction', 'Pile reactions within capacity', 'max R = ' + r1(maxSer) + ' kN' + (minSer < 0 ? ' (min R = ' + r1(minSer) + ' kN — uplift)' : ''), 'capacity ' + ctx.pileCapacityKN + ' kN', maxSer / ctx.pileCapacityKN, maxSer <= ctx.pileCapacityKN && minSer >= 0, 'BS 8110 §3.11', steps, maxSer > ctx.pileCapacityKN ? 'maximum pile reaction ' + r1(maxSer) + ' kN exceeds the capacity ' + ctx.pileCapacityKN + ' kN — add piles or use a larger pile' : (minSer < 0 ? 'one pile is in tension (' + r1(minSer) + ' kN) — piles cannot take tension without a design for it' : null), 'add piles or use a larger pile');
    // Truss analogy: effective depth from an assumed 25 mm main bar.
    var d = h - cover - linkDia - 12.5;
    function tie(dir) {
      var sum = 0;
      piles.forEach(function (p, i) {
        var coord = dir === 'x' ? p.x : p.y;
        if (coord > 0.001) sum += rUlt[i] * coord;
      });
      return sum / (d / 1000); // kN
    }
    var Tx = tie('x'), Ty = tie('y');
    var BMm = Math.round(B * 1000), LMm = Math.round(L * 1000);
    function tieSteel(T, widthMm) {
      var AsReq = Math.max(T * 1000 / (0.87 * fy), 0.0013 * widthMm * d);
      var bars = D.pickBars(AsReq, widthMm, cover, linkDia, 10);
      return { AsReq: r1(AsReq), bars: bars, AsProv: bars ? r1(bars.count * D.BAR_AREAS[bars.dia]) : 0, d: d };
    }
    var xSteel = tieSteel(Tx, BMm);
    var ySteel = tieSteel(Ty, LMm);
    pushCheck(checks, 'pilecap-tie-x', 'Tie steel (x direction)', 'T = ' + r1(Tx) + ' kN → As,req = ' + r1(xSteel.AsReq) + ' mm²', xSteel.bars ? 'provided ' + xSteel.bars.count + 'Y' + xSteel.bars.dia + ' = ' + r1(xSteel.AsProv) + ' mm²' : 'no bars fit', xSteel.bars ? xSteel.AsReq / xSteel.AsProv : 99, !!xSteel.bars && xSteel.AsReq <= xSteel.AsProv, 'BS 8110 3.11.4.2 (T = ΣR·x/d)', steps, !xSteel.bars ? 'no tie-bar arrangement fits the cap width for ' + r1(xSteel.AsReq) + ' mm²' : (xSteel.AsReq > xSteel.AsProv ? 'tie steel is below the required area' : null), 'deepen the cap or widen it');
    pushCheck(checks, 'pilecap-tie-y', 'Tie steel (y direction)', 'T = ' + r1(Ty) + ' kN → As,req = ' + r1(ySteel.AsReq) + ' mm²', ySteel.bars ? 'provided ' + ySteel.bars.count + 'Y' + ySteel.bars.dia + ' = ' + r1(ySteel.AsProv) + ' mm²' : 'no bars fit', ySteel.bars ? ySteel.AsReq / ySteel.AsProv : 99, !!ySteel.bars && ySteel.AsReq <= ySteel.AsProv, 'BS 8110 3.11.4.2 (T = ΣR·x/d)', steps, !ySteel.bars ? 'no tie-bar arrangement fits the cap width for ' + r1(ySteel.AsReq) + ' mm²' : (ySteel.AsReq > ySteel.AsProv ? 'tie steel is below the required area' : null), 'deepen the cap or widen it');
    // Shear at the section 0.2D inside the pile face (cl. 3.11.4.3),
    // with vc enhanced 2d/av (cl. 3.11.4.4).
    function shearCheck(dir) {
      var capWidth = dir === 'x' ? BMm : LMm;
      var colHalf = (dir === 'x' ? col.colB : col.colH) / 2;
      var coords = piles.map(function (p) { return Math.abs(dir === 'x' ? p.x : p.y); }).filter(function (v) { return v > 0.001; });
      if (!coords.length) return null; // single pile: no shear section
      var pileCoord = Math.min.apply(null, coords);
      var xSec = pileCoord * 1000 - 0.3 * Dia; // 0.2D inside the pile face
      var av = xSec - colHalf; // mm from the column face
      if (av <= 0) return { v: 0, vc: 0, ratio: 0, pass: true, steps: [] };
      var V = 0;
      piles.forEach(function (p, i) {
        var coord = Math.abs(dir === 'x' ? p.x : p.y) * 1000;
        if (coord >= xSec) V += rUlt[i];
      });
      var v = V * 1000 / (capWidth * d);
      var asProv = (dir === 'x' ? xSteel.AsProv : ySteel.AsProv);
      var vcRes = D.shearVc(asProv, capWidth, d, fcu);
      var vcEnh = vcRes.vc * 2 * d / av;
      var vCap = Math.min(vcEnh, Math.min(0.8 * Math.sqrt(fcu), 5));
      return { v: v, vc: vCap, vcPlain: vcRes.vc, av: av, ratio: vCap > 0 ? v / vCap : 99, pass: v <= vCap, steps: vcRes.steps };
    }
    var sx = shearCheck('x'), sy = shearCheck('y');
    if (sx) pushCheck(checks, 'pilecap-shear-x', 'Shear at 0.2D inside the pile face (x)', 'v = ' + r3(sx.v) + ' N/mm²', 'vc (enhanced 2d/av) = ' + r3(sx.vc) + ' N/mm²', sx.ratio, sx.pass, 'BS 8110 3.11.4.3–4', sx.steps || [], sx.pass ? null : 'shear ' + r3(sx.v) + ' N/mm² exceeds the enhanced vc ' + r3(sx.vc) + ' N/mm²', 'deepen the cap');
    if (sy) pushCheck(checks, 'pilecap-shear-y', 'Shear at 0.2D inside the pile face (y)', 'v = ' + r3(sy.v) + ' N/mm²', 'vc (enhanced 2d/av) = ' + r3(sy.vc) + ' N/mm²', sy.ratio, sy.pass, 'BS 8110 3.11.4.3–4', sy.steps || [], sy.pass ? null : 'shear ' + r3(sy.v) + ' N/mm² exceeds the enhanced vc ' + r3(sy.vc) + ' N/mm²', 'deepen the cap');
    // Column-face shear (cl. 3.11.4.2): v0 = Nult/(u·d).
    var uCol = 2 * (col.colB + col.colH);
    var v0 = Nult * 1000 / (uCol * d);
    var v0Cap = Math.min(0.85 * Math.sqrt(fcu), 5);
    pushCheck(checks, 'pilecap-face', 'Column-face shear', 'v0 = ' + r3(v0) + ' N/mm²', 'limit min(0.85√fcu, 5) = ' + r3(v0Cap) + ' N/mm²', v0 / v0Cap, v0 <= v0Cap, 'BS 8110 3.11.4.2', steps, v0 > v0Cap ? 'column-face shear ' + r3(v0) + ' N/mm² exceeds ' + r3(v0Cap) + ' N/mm²' : null, 'deepen the cap or enlarge the column');
    var pass = checks.every(function (c) { return c.result === 'pass'; });
    return {
      h: h, selfWeight: r2(W), maxPileReactionSer: r1(maxSer),
      piles: piles.map(function (p, i) { return { x: p.x, y: p.y, Rser: r1(rSer[i]), Rult: r1(rUlt[i]) }; }),
      xFlex: { bars: xSteel.bars, AsReq: xSteel.AsReq, AsProv: xSteel.AsProv, d: d, T: r1(Tx) },
      yFlex: { bars: ySteel.bars, AsReq: ySteel.AsReq, AsProv: ySteel.AsProv, d: d, T: r1(Ty) },
      checks: checks, steps: steps,
      pass: pass, worstRatio: worstRatio(checks), failReasons: failReasons(checks)
    };
  }

  // ------------------------------------------------------------------
  // Shear wall (BS 8110 §3.9)
  // ------------------------------------------------------------------
  // A wall is a shear wall only when the ENGINEER designates it — this
  // module never invents one from ordinary walls. In-plane flexure
  // uses the §3.4.4 machinery with the steel concentrated in end
  // zones; horizontal shear steel comes from Table 3.8 vc.
  // wall: { id, floorIndex, x1, y1, x2, y2, thicknessMm, axialKN }.
  // load: { V (kN), M (kNm), N (kN), H (storey height, m) }.
  // ctx: { fcu, fy, coverMm, linkDiaMm }.
  function designShearWall(wall, load, ctx) {
    var D = designModule();
    var checks = [];
    var steps = [];
    var Lw = Math.round(Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) * 1000); // mm
    var t = wall.thicknessMm || 225;
    var H = load.H || 3;
    var base = { id: wall.id || ('WALL-' + wall.floorIndex + '-' + wall.wallIndex), kind: 'shear-wall', floorIndex: wall.floorIndex, x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2, lengthMm: Lw, thicknessMm: t, H: H, N: load.N || 0, V: load.V || 0, M: load.M || 0, checks: checks, steps: steps, mustVerify: [mvEntry('shearWallFlexureCouple'), mvEntry('shearWallLe'), mvEntry('shearWallVcAxial')], outsideScope: null };
    if (!D) {
      base.outsideScope = 'design module unavailable — shear wall cannot be designed.';
      pushCheck(checks, 'wall-module', 'Design module', 'unavailable', '—', 99, false, '—', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      return base;
    }
    if (Lw <= 4 * t) {
      base.outsideScope = 'This element is ' + Lw + ' mm long and ' + t + ' mm thick (L/t = ' + r1(Lw / t) + ') — a wall needs length > 4 × thickness (BS 8110 cl. 1.2.4) before it can be designed as a shear wall.';
      pushCheck(checks, 'wall-geometry', 'Wall geometry', 'L/t = ' + r1(Lw / t), 'L/t > 4', 99, false, 'BS 8110 cl. 1.2.4', [], base.outsideScope);
      base.pass = false; base.worstRatio = 99; base.failReasons = [base.outsideScope];
      return base;
    }
    var fcu = ctx.fcu, fy = ctx.fy, cover = ctx.coverMm, linkDia = ctx.linkDiaMm;
    // Slenderness (out-of-plane): le = 0.75 × storey height for a
    // braced wall monolithic with the slabs above and below.
    var le = 0.75 * H * 1000;
    var slender = le / t;
    steps.push(trace(slender, '', 'slenderness ratio', 'le/t = 0.75·H/t', 'BS 8110 §3.9.3', [inp('le', Math.round(le), 'mm'), inp('t', t, 'mm')]));
    pushCheck(checks, 'wall-slenderness', 'Slenderness (out-of-plane)', 'le/t = ' + r1(slender), '≤ 15 (short wall)', slender / 15, slender <= 15, 'BS 8110 §3.9.3', steps, slender > 15 ? 'the wall is slender (le/t = ' + r1(slender) + ') — out-of-plane buckling governs and the wall is outside scope' : null, 'thicken the wall or design in ProtaStructure');
    // In-plane flexure: K/z/As by the §3.4.4 machinery, steel in the
    // end zones (max(225 mm, 0.15·Lw) each end).
    var flex = D.designFlexure(Math.abs(load.M || 0), t, Lw, fcu, fy, cover, linkDia);
    var zoneW = Math.max(225, Math.round(0.15 * Lw));
    // The pure moment steel — designFlexure's AsReq carries the beam
    // 0.13% minimum, which does not apply to a wall: the wall's own
    // minimum (0.4% vertical, checked separately) governs instead.
    var asMoment = Math.abs(load.M || 0) > 0 ? Math.abs(load.M || 0) * 1e6 / (0.87 * fy * flex.z) : 0;
    var endReq = asMoment / 2;
    var endBars = D.pickBars(endReq, zoneW, cover, linkDia, 8);
    var endProv = endBars ? endBars.count * D.BAR_AREAS[endBars.dia] : 0;
    var minVert = 0.004 * t * Lw;
    var distReq = Math.max(0, minVert - 2 * endProv);
    // Distributed vertical steel: Y12 bars; spacing from the
    // remaining area per metre (≤ 300 mm, ≥ 75 mm).
    var dist = null;
    if (distReq > 0) {
      var perM = distReq / (Lw / 1000);
      var spacing = Math.floor((D.BAR_AREAS[12] / (perM / 1000)) / 25) * 25;
      spacing = clamp(spacing, 75, 300);
      var count = Math.max(2, Math.floor(Lw / spacing) + 1);
      dist = { dia: 12, spacingMm: spacing, count: count, AsProv: r1(count * D.BAR_AREAS[12]) };
    }
    var totalVert = 2 * endProv + (dist ? dist.AsProv : 0);
    pushCheck(checks, 'wall-flexure', 'In-plane flexure (end-zone steel)', 'M = ' + r1(Math.abs(load.M || 0)) + ' kNm → As,req = ' + r1(asMoment) + ' mm²', endBars ? 'provided ' + endBars.count + 'Y' + endBars.dia + ' each end = ' + r1(2 * endProv) + ' mm²' : 'no end-zone bars fit', endBars ? asMoment / (2 * endProv) : 99, !!endBars && asMoment <= 2 * endProv, 'BS 8110 3.4.4 / §3.9', flex.steps, !endBars ? 'no end-zone bar arrangement fits ' + zoneW + ' mm for ' + r1(endReq) + ' mm²' : (asMoment > 2 * endProv ? 'end-zone steel is below the required area' : null), 'lengthen the wall or thicken it');
    pushCheck(checks, 'wall-min-vert', 'Minimum vertical steel (0.4%)', 'As,min = ' + r1(minVert) + ' mm²', 'provided ' + r1(totalVert) + ' mm²', totalVert > 0 ? minVert / totalVert : 99, totalVert >= minVert, 'BS 8110 3.12.5', steps, totalVert < minVert ? 'vertical steel ' + r1(totalVert) + ' mm² is below the 0.4% minimum ' + r1(minVert) + ' mm²' : null, 'add distributed vertical steel');
    pushCheck(checks, 'wall-max-steel', 'Maximum vertical steel (4%)', 'As = ' + r1(totalVert) + ' mm²', 'max 4% = ' + r1(0.04 * t * Lw) + ' mm²', totalVert / (0.04 * t * Lw), totalVert <= 0.04 * t * Lw, 'BS 8110 3.12.5', steps, totalVert > 0.04 * t * Lw ? 'vertical steel exceeds the 4% maximum' : null, 'lengthen the wall or thicken it');
    // In-plane shear: v = V/(t·d), d from the flexure effective depth.
    var d = flex.d;
    var v = (load.V || 0) * 1000 / (t * d);
    var vcRes = D.shearVc(totalVert, t, d, fcu);
    var vc = vcRes.vc;
    // Horizontal steel: Asv/sv per mm of height.
    var minHoriz = 0.0025 * t; // mm² per mm of height (fy 460)
    var reqPerMm = v > vc ? t * (v - vc) / (0.87 * fy) : minHoriz;
    var horiz = null;
    [10, 12].forEach(function (dia) {
      if (horiz) return;
      var spacing = Math.floor((2 * D.BAR_AREAS[dia] / reqPerMm) / 25) * 25;
      if (spacing >= 75 && spacing <= 300) horiz = { dia: dia, spacingMm: Math.min(spacing, 300), AsvPerSv: r3(2 * D.BAR_AREAS[dia] / Math.min(spacing, 300)) };
    });
    if (!horiz) {
      // Even the largest spacing that fits is below 75 mm: the demand
      // is beyond what horizontal steel can reasonably carry.
      horiz = { dia: 12, spacingMm: 75, AsvPerSv: r3(2 * D.BAR_AREAS[12] / 75), insufficient: true };
    }
    pushCheck(checks, 'wall-shear', 'In-plane shear', 'v = ' + r3(v) + ' N/mm²', 'vc = ' + r3(vc) + ' N/mm² + horizontal steel', vc > 0 ? v / Math.max(vc, 0.01) : 99, v <= vc || !horiz.insufficient, 'BS 8110 Table 3.8 / §3.9', vcRes.steps, (v > vc && horiz.insufficient) ? 'in-plane shear ' + r3(v) + ' N/mm² needs horizontal steel closer than 75 mm — the wall is outside scope' : null, 'lengthen the wall or thicken it');
    pushCheck(checks, 'wall-min-horiz', 'Minimum horizontal steel (0.25%)', 'Asv/sv required = ' + r3(reqPerMm) + ' mm²/mm', 'provided ' + horiz.dia + ' mm @ ' + horiz.spacingMm + ' mm = ' + r3(horiz.AsvPerSv) + ' mm²/mm', reqPerMm > 0 ? reqPerMm / horiz.AsvPerSv : 0, horiz.AsvPerSv >= reqPerMm && !horiz.insufficient, 'BS 8110 3.12.5', steps, horiz.AsvPerSv < reqPerMm ? 'horizontal steel is below the required Asv/sv' : null, 'use larger bars or closer spacing');
    base.endBars = endBars; base.endZoneMm = zoneW;
    base.distBars = dist; base.horizBars = horiz;
    base.flexure = flex;
    base.outOfPlaneNote = 'Out-of-plane bending is NOT designed here — a wall loaded out of plane is a ProtaStructure handoff.';
    base.pass = checks.every(function (c) { return c.result === 'pass'; });
    base.worstRatio = worstRatio(checks);
    base.failReasons = failReasons(checks);
    return base;
  }

  // ------------------------------------------------------------------
  // Wind / lateral
  // ------------------------------------------------------------------
  // BS 6399-2. No wind speed may be invented: if the project has none
  // entered, the lateral check is blocked with the reason.
  // args: { Vb (m/s), Sb (required), altitudeM, CpeW, CpeL, Ca,
  //   floors: [{ heightM, widthX, widthY }], W (kN, service to
  //   footings), extentX, extentY (m), walls: [{...shear wall...}] }.
  function windLateral(args) {
    var D = designModule();
    var base = { blocked: false, blockedReason: '', Vb: args.Vb, Sb: args.Sb, Vs: 0, Ve: 0, qs: 0, pNet: 0, Cr: 0, directions: {}, wallsDesigned: [], frameOnly: false, mustVerify: [mvEntry('windCpTable5'), mvEntry('windFrameShare')] };
    if (!isNum(args.Vb) || args.Vb <= 0) {
      base.blocked = true;
      base.blockedReason = 'No wind speed entered — the lateral (wind) check is blocked. Enter the basic wind speed (m/s) with its source on the Loads page. The site never invents a wind speed, and a gravity-only frame must not be presented as wind-checked.';
      return base;
    }
    if (!isNum(args.Sb) || args.Sb <= 0) {
      base.blocked = true;
      base.blockedReason = 'No site wind factor Sb entered — the lateral check is blocked. Sb comes from BS 6399-2 Table 4 (site altitude and distance from the sea); enter it on the Lateral page. The site does not reproduce Table 4 and never guesses Sb.';
      return base;
    }
    var alt = args.altitudeM || 0;
    var Sa = 1 + 0.001 * alt;
    var Vs = args.Vb * Sa * 1 * 1 * 1; // Sd = Ss = Sp = 1.0 (stated)
    var Ve = Vs * args.Sb;
    var qs = 0.613 * Ve * Ve / 1000; // kN/m²
    var H = 0;
    args.floors.forEach(function (f) { H += f.heightM; });
    var Hr = Math.max(H, 0.1);
    var Cr = Math.pow(Hr / 0.1, 0.75) / (800 * Math.log10(Hr / 0.1));
    var CpeW = isNum(args.CpeW) ? args.CpeW : 0.7;
    var CpeL = isNum(args.CpeL) ? args.CpeL : -0.3;
    var Ca = isNum(args.Ca) ? args.Ca : 1.0;
    var pNet = 0.85 * qs * (CpeW - CpeL) * Ca * (1 + Cr);
    base.Vs = r2(Vs); base.Ve = r2(Ve); base.qs = r3(qs); base.pNet = r3(pNet); base.Cr = r3(Cr);
    base.inputs = { Sa: r3(Sa), Sd: 1, Ss: 1, Sp: 1, CpeW: CpeW, CpeL: CpeL, Ca: Ca, altitudeM: alt };
    base.note = 'Sd = Ss = Sp = 1.0 (no direction, season or probability factor applied — the engineer may enter them if the project needs them). Cpe +0.7 / −0.3 are simplified defaults — see must-verify windCpTable5.';
    var levels = [];
    var z = 0;
    args.floors.forEach(function (f, i) {
      z += f.heightM;
      levels.push({ floorIndex: i, heightM: f.heightM, z: z, widthX: f.widthX, widthY: f.widthY });
    });
    function dirResult(dir) {
      // Wind in the x direction pushes on the y-facing facade.
      var widthKey = dir === 'x' ? 'widthY' : 'widthX';
      var extentKey = dir === 'x' ? 'extentX' : 'extentY';
      var forces = levels.map(function (lv, i) {
        var trib = lv.heightM / 2 + (i < levels.length - 1 ? levels[i + 1].heightM / 2 : 0);
        // The ground floor level also takes half the storey below it
        // (there is none) — its tributary is half its own height plus
        // half the storey above; the top level takes half the top storey.
        return { floorIndex: lv.floorIndex, z: lv.z, tributaryM: r3(trib), forceKN: r2(pNet * lv[widthKey] * trib) };
      });
      var baseShear = 0, over = 0;
      forces.forEach(function (f) { baseShear += f.forceKN; over += f.forceKN * f.z; });
      var storeyShears = levels.map(function (lv, i) {
        var s = 0;
        for (var j = i; j < forces.length; j++) s += forces[j].forceKN;
        return { floorIndex: lv.floorIndex, shearKN: r2(s) };
      });
      var Bdir = args[extentKey] || 1;
      var resisting = args.W * Bdir / 2;
      var ratio = over / resisting;
      var walls = (args.walls || []).filter(function (w) {
        var alongX = Math.abs(w.y2 - w.y1) < 0.01;
        return dir === 'x' ? alongX : !alongX;
      });
      var wallResults = [];
      if (walls.length) {
        var Isum = 0;
        walls.forEach(function (w) {
          var Lw = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
          w._I = (w.thicknessMm / 1000) * Math.pow(Lw, 3) / 12;
          Isum += w._I;
        });
        walls.forEach(function (w) {
          var share = Isum > 0 ? w._I / Isum : 0;
          var V = baseShear * share;
          var M = 0;
          forces.forEach(function (f) { M += f.forceKN * share * f.z; });
          wallResults.push({ wallId: w.id || ('WALL-' + w.floorIndex + '-' + w.wallIndex), share: r3(share), V: r2(V), M: r2(M) });
        });
      }
      return {
        baseShearKN: r2(baseShear), overturningKNm: r2(over), resistingKNm: r2(resisting),
        ratio: r3(ratio), pass: ratio <= 1,
        forces: forces, storeyShears: storeyShears,
        walls: wallResults, frameOnly: walls.length === 0
      };
    }
    base.directions = { x: dirResult('x'), y: dirResult('y') };
    base.frameOnly = !args.walls || args.walls.length === 0;
    base.frameNote = base.frameOnly
      ? 'No shear walls are designated, so the lateral check is frame-only: the wind forces, storey shears and overturning above are the DEMAND on the frame, but the frame\'s lateral resistance is NOT checked here — the gravity frame was not designed for wind moments. Where wind governs, the lateral design is a ProtaStructure handoff.'
      : 'Shear walls take the storey shear among themselves in proportion to stiffness (I = t·L³/12). The frame\'s share is not computed — the frame lateral check stays a ProtaStructure handoff.';
    return base;
  }

  // ------------------------------------------------------------------
  // Seismic note (NOTE only — no design, no invented coefficients)
  // ------------------------------------------------------------------
  function seismicNote() {
    return {
      title: 'Seismic — note only (Nigeria is low-seismic, not zero-seismic)',
      lines: [
        'Nigeria is a low-seismic region: tremors of magnitude 3.5–4.5 have been recorded (first in 1933), mostly in the south-west, Cross River, Gombe and Benue areas along the Ifewara–Zungeru fault system, with intensities around MMI III–VI. No Nigerian design code gives a seismic zone factor, design PGA or response spectrum — none is used here, and none is invented.',
        'What this means for this building: there is no seismic force to design for in this module. The detailing already in the design helps if a tremor occurs — continuous bottom steel through supports, links at ≤ 0.75d, lap lengths per BS 8110 Table 3.27, and column links at ≤ 12 × the smallest main bar — but that is good practice, not a seismic design.',
        'Full seismic design (demand, detailing class, ductility checks) is a ProtaStructure handoff. If a local authority or client asks for a seismic check, the engineer must agree the demand with them first — the site will not supply a number.'
      ],
      sources: [
        'NIPES Journal of Engineering and Technology Studies 3(3) 2021 — Nigerian seismicity review (tremors M3.5–4.5, Ifewara–Zungeru fault, MMI III–VI).',
        'Scientific Reports 14:20554 (2024) — seismic hazard assessment of Nigeria (Zone II / MMI classification and a 0.15g figure are the paper\'s classification, NOT a code value, and are not used as design inputs).',
        'ResearchGate — seismic response of a 10-storey building in Abuja (Eurocode 8 equivalent-static study assuming 0.05g — a study assumption, NOT a code value, and not used as a design input).'
      ],
      mustVerify: [mvEntry('seismicNote')]
    };
  }

  // ------------------------------------------------------------------
  // computeH3 — the H3 integration point, called from design.js.
  // ------------------------------------------------------------------
  // loads: the Phase A loads object. layouts: per-floor layouts.
  // design: the computeDesign result being assembled (footings,
  //   transferBeams, summary, settings). project: the project.
  function computeH3(loads, layouts, design, project) {
    var D = designModule();
    var ds = design.settings || {};
    var fcu = (loads.settings && loads.settings.fcu) || 30;
    var fy = (loads.settings && loads.settings.fy) || 460;
    var coverMm = design.coverMm || 25;
    var linkDia = 8;
    var out = {
      combinedFootings: [], combinedNoPartner: [], rafts: [], pileCaps: [],
      shearWalls: [], lateral: null, seismic: seismicNote(),
      footingsByType: { pad: 0, combined: 0, raft: 0, piles: 0 },
      mustVerify: [mvEntry('seismicNote')],
      blocked: []
    };
    // Ground-floor columns with their loads.
    var groundRows = (loads.perFloor && loads.perFloor[0] && loads.perFloor[0].columns) || [];
    var pads = (design.footings && design.footings.footings) || [];
    function padFor(id) {
      for (var i = 0; i < pads.length; i++) if (pads[i].id === id) return pads[i];
      return null;
    }
    var cols = groundRows.map(function (row) {
      var pad = padFor(row.id);
      // The moment at the footing is the BOTTOM design moment of the
      // ground column segment (same rule as designFootings in design.js).
      var seg = null;
      (design.columns || []).forEach(function (c) { if (c.id === row.id && c.floorIndex === 0) seg = c; });
      var MxUlt = 0, MyUlt = 0;
      if (seg && seg.design && seg.design.designM) {
        MxUlt = Math.abs(seg.design.designM.x.bottom || 0) >= Math.abs(seg.design.designM.x.top || 0)
          ? (seg.design.designM.x.bottom || 0) : (seg.design.designM.x.top || 0);
        MyUlt = Math.abs(seg.design.designM.y.bottom || 0) >= Math.abs(seg.design.designM.y.top || 0)
          ? (seg.design.designM.y.bottom || 0) : (seg.design.designM.y.top || 0);
      }
      return {
        id: row.id, x: row.x, y: row.y,
        colB: pad ? pad.colB : (row.colB || 225), colH: pad ? pad.colH : (row.colH || 225),
        serviceN: (row.serviceLoad && row.serviceLoad.value) || 0,
        ultN: (row.ultimateLoad && row.ultimateLoad.value) || 0,
        ultNRed: (row.ultimateLoadReduced && row.ultimateLoadReduced.value) || 0,
        MxUlt: MxUlt, MyUlt: MyUlt, pad: pad
      };
    });
    var footingTypes = ds.footingTypes || {};
    function typeOf(colId) { return footingTypes[colId] || 'pad'; }
    var bearing = design.footings && design.footings.bearing ? design.footings.bearing : null;
    var bearingBlocked = !design.footings || design.footings.blocked;
    var ctx = {
      bearingPressure: bearing && isNum(bearing.pressure) ? bearing.pressure : 0,
      bearingAssumed: bearing ? !!bearing.assumed : false,
      bearingSource: bearing ? bearing.source : '',
      fcu: fcu, fy: fy, coverMm: coverMm, linkDiaMm: linkDia,
      maxFootingSizeMm: 3000, maxFootingDepthMm: 1200, maxCombinedLengthMm: ds.maxCombinedLengthMm || 8000,
      pileCapacityKN: ds.pileCapacityKN, pileDiaMm: ds.pileDiaMm || 450, pileSource: ds.pileSource || '',
      raftEdgeMm: ds.raftEdgeMm || 500
    };
    // ---- Foundations ------------------------------------------------
    var replaced = {}; // column id -> footing kind that replaces its pad
    var overlapPairs = (design.footings && design.footings.overlapPairs) || [];
    if (!bearingBlocked) {
      // Combined footings for overlapping pairs where either column
      // chooses 'combined' (a pad cannot overlap a combined footing).
      overlapPairs.forEach(function (pair) {
        var a = cols.filter(function (c) { return c.id === pair.a; })[0];
        var b = cols.filter(function (c) { return c.id === pair.b; })[0];
        if (!a || !b) return;
        if (typeOf(a.id) === 'combined' || typeOf(b.id) === 'combined') {
          var cf = designCombinedFooting(a, b, ctx);
          out.combinedFootings.push(cf);
          replaced[a.id] = 'combined'; replaced[b.id] = 'combined';
        }
      });
      // 'combined' chosen with no overlapping partner: keep the pad
      // and say so plainly.
      cols.forEach(function (c) {
        if (typeOf(c.id) === 'combined' && !replaced[c.id]) {
          out.combinedNoPartner.push({ colId: c.id, reason: 'Column ' + c.id + ' is set to combined footing, but no other pad overlaps it — a combined footing needs two columns. The pad footing stands, and the choice is recorded here rather than silently dropped.' });
        }
      });
      // Raft: any column choosing 'raft' gives ONE raft for the whole
      // building, replacing every pad.
      if (cols.some(function (c) { return typeOf(c.id) === 'raft'; })) {
        var raft = designRaft(cols, ctx);
        out.rafts.push(raft);
        cols.forEach(function (c) { replaced[c.id] = 'raft'; });
        out.mustVerify.push(mvEntry('raftRigidCheck'));
        out.mustVerify.push(mvEntry('raftStripUniform'));
      }
      // Pile caps, per column.
      cols.forEach(function (c) {
        if (typeOf(c.id) === 'piles' && !replaced[c.id]) {
          var pc = designPileCap(c, ctx);
          out.pileCaps.push(pc);
          replaced[c.id] = 'piles';
          out.mustVerify.push(mvEntry('pileCapFace085'));
          out.mustVerify.push(mvEntry('pileCapShearEnhancementCap'));
        }
      });
    } else {
      if (cols.some(function (c) { return typeOf(c.id) !== 'pad'; })) {
        out.blocked.push('Footing types other than pad are chosen, but no bearing pressure is entered — combined, raft and pile-cap design are blocked until the bearing pressure is entered on the Footings page.');
      }
    }
    cols.forEach(function (c) {
      var k = replaced[c.id] || 'pad';
      out.footingsByType[k] = (out.footingsByType[k] || 0) + 1;
    });
    // Deep beams in the design carry the CIRIA must-verify key.
    if ((design.beams || []).some(function (b) { return b.design && b.design.deepBeam; })) {
      out.mustVerify.push(mvEntry('ciriaDeepBeam1997'));
    }
    // ---- Shear walls + lateral --------------------------------------
    var walls = (project && project.analysis && project.analysis.shearWalls) || [];
    // Storey heights live on the project storeys (the generated
    // layouts do not carry a height); fall back to 3.0 m per storey.
    var storeyHeights = layouts.map(function (lay, i) {
      var st = project && project.storeys && project.storeys[i];
      if (st && isNum(st.height)) return st.height;
      if (isNum(lay.height)) return lay.height;
      return 3;
    });
    var bbox = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    cols.forEach(function (c) {
      if (c.x < bbox.minX) bbox.minX = c.x;
      if (c.x > bbox.maxX) bbox.maxX = c.x;
      if (c.y < bbox.minY) bbox.minY = c.y;
      if (c.y > bbox.maxY) bbox.maxY = c.y;
    });
    var W = (loads.totals && loads.totals.footing && loads.totals.footing.serviceTotal) ? loads.totals.footing.serviceTotal.value : 0;
    var windArgs = {
      Vb: loads.settings && loads.settings.wind ? loads.settings.wind.speedMs : null,
      Sb: ds.windSb, altitudeM: ds.windAltitudeM || 0,
      CpeW: ds.windCpeW, CpeL: ds.windCpeL, Ca: 1.0,
      floors: layouts.map(function (lay, i) {
        return { heightM: storeyHeights[i] || 3, widthX: bbox.maxX - bbox.minX, widthY: bbox.maxY - bbox.minY };
      }),
      W: W, extentX: bbox.maxX - bbox.minX, extentY: bbox.maxY - bbox.minY,
      walls: walls
    };
    var lat = windLateral(windArgs);
    out.lateral = lat;
    if (!lat.blocked) {
      out.mustVerify.push(mvEntry('windCpTable5'));
      if (walls.length) out.mustVerify.push(mvEntry('windFrameShare'));
      // Design each designated wall with its share of the lateral load.
      ['x', 'y'].forEach(function (dir) {
        (lat.directions[dir].walls || []).forEach(function (wr) {
          var w = null;
          walls.forEach(function (ww) { if ((ww.id || ('WALL-' + ww.floorIndex + '-' + ww.wallIndex)) === wr.wallId) w = ww; });
          if (!w) return;
          // le uses the STOREY height: the wall is braced at each
          // floor by the slabs, so the effective height is per storey,
          // not the total building height.
          var H = storeyHeights[w.floorIndex] || 3;
          var des = designShearWall(w, { V: wr.V, M: wr.M, N: w.axialKN || 0, H: H }, ctx);
          des.share = wr.share;
          des.windDir = dir;
          out.shearWalls.push(des);
          out.mustVerify.push(mvEntry('shearWallFlexureCouple'));
          out.mustVerify.push(mvEntry('shearWallLe'));
          out.mustVerify.push(mvEntry('shearWallVcAxial'));
        });
      });
    } else {
      // Walls are designated but the wind is not entered: list them as
      // undesignable for the honest reason.
      walls.forEach(function (w) {
        out.shearWalls.push({
          id: w.id || ('WALL-' + w.floorIndex + '-' + w.wallIndex), kind: 'shear-wall',
          floorIndex: w.floorIndex, x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2,
          lengthMm: Math.round(Math.hypot(w.x2 - w.x1, w.y2 - w.y1) * 1000),
          thicknessMm: w.thicknessMm || 225, blocked: true,
          blockedReason: lat.blockedReason,
          checks: [], steps: [], mustVerify: [], pass: false, worstRatio: 99,
          failReasons: [lat.blockedReason]
        });
      });
    }
    // De-duplicate the must-verify keys, keeping first-seen order.
    var seen = {};
    out.mustVerify = out.mustVerify.filter(function (e) {
      if (seen[e.key]) return false;
      seen[e.key] = true;
      return true;
    });
    return out;
  }

  var api = {
    designCombinedFooting: designCombinedFooting,
    designRaft: designRaft,
    designPileCap: designPileCap,
    designShearWall: designShearWall,
    windLateral: windLateral,
    seismicNote: seismicNote,
    computeH3: computeH3,
    MUST_VERIFY_H3: MUST_VERIFY_H3
  };
  A2S.lateral = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
