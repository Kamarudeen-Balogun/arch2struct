#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-footings.mjs
 *
 * Node harness (no DOM — js/design.js is pure). Verifies Phase D
 * (pad footings, spec §5.4) against:
 *   - Mosley/Bungey Example 3.15, reproduced INDEPENDENTLY below
 *     (400 mm square column, Gk 1050 kN, Qk 300 kN, soil 170 kN/m²,
 *     fcu 35, fy 500 — the Githuku reproduction's materials; the
 *     module takes fcu/fy as inputs). The textbook's own moment
 *     figure could NOT be retrieved from a readable source in this
 *     pass (Scribd only), so the moment below is re-derived from the
 *     ultimate pressure and the 1.30 m cantilever — never copied.
 *     Hand derivation (see the HAND CALCULATION block):
 *       service 1350 kN + 130 assumed = 1480 kN; area 1480/170 =
 *       8.70 m² -> 3.0 × 3.0 m pad; h = 600 mm, self-weight
 *       3×3×0.6×24 = 129.6 kN < 130, so the assumption stands;
 *       ultimate N = 1.4×1050 + 1.6×300 = 1950 kN;
 *       qu = 1950/9 = 216.7 kN/m²; cantilever c = (3.0−0.4)/2 =
 *       1.30 m; M total = qu·B·c²/2 = 216.7×3.0×1.69/2 = 549.3 kNm,
 *       M/m = 183.1 kNm/m; d: Y16 bottom 552 mm, top 536 mm;
 *       K = 0.0173, z capped at 0.95d = 522.5 mm;
 *       As = 737.7 mm²/m, As,min = 780 mm²/m GOVERNS;
 *       Y16 @ 250 = 804.4 mm²/m; band 0.4+3×0.55 = 2.05 m,
 *       8 of 12 bars inside = 0.667 — exactly two-thirds;
 *       punching u1 = 4×(400+2×1.5×544) = 8128 mm, Vt = 1055.4 kN,
 *       Veff = 1213.7 kN, v = 0.274 vs vc = 0.348 — no links;
 *       face v0 = 2.58 vs limit min(0.8√35, 5) = 4.73;
 *       line shear x 0.296 vs vc 0.347 — all PASS at h = 600.
 *     The module's own depth search (no override) picks h = 550 mm
 *     — verified separately below with its own hand-checked figures.
 *     At h = 450 mm the same pad FAILS on line shear (v 0.487 vs vc
 *     0.452) and needs punching links (v 0.665 vs vc 0.459, Eq 29a,
 *     minimum Asv governs: 2252.1 mm², 23 positions of R8 links).
 *   - the flagship FIRST (22 ground columns, 22 footings at the
 *     150 kN/m² TEST bearing pressure — an explicit test input, not a
 *     site default), then the six samples.
 *   - the bearing-pressure gate: no value blocks the design (loads
 *     still run); "assumed" is flagged on every footing.
 *   - the 19 transfer-column proposal: per-point column + footing,
 *     totals before/after, accept-all and reject-one.
 *   - eccentricity: a moment grows the base rectangular (E1), and a
 *     fixed base with too much moment fails on eccentricity alone
 *     (E2 — bearing passes, the base lifts).
 *   - overlap: pads overlapping or within 100 mm are flagged
 *     (combined footing is Phase H — warn only).
 *   - Fix-it: enlarge-150 / deepen-50 improve a forced failure and
 *     are re-verified by a full re-run.
 *   - every footing design step is a traced value (formula +
 *     substituted values + clause), like beams, columns and slabs.
 *
 * How to run:
 *   node test/verify-footings.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults): bearing
 * pressure 150 kN/m², source "soil-report", note "TEST INPUT";
 * flagship ground parking-F, upper dwelling, shared stair, roof dead
 * build-up 4.6 kN/m2; samples dwelling throughout, roof dead 4.6.
 *
 * HAND CALCULATION — Mosley/Bungey Example 3.15 (independent)
 *   Column 400 × 400 mm. Gk 1050 kN, Qk 300 kN, q_allow 170 kN/m².
 *   Materials (Githuku reproduction): fcu 35 N/mm², fy 500 N/mm².
 *   Cover 40 mm (on blinding, Table 3.3).
 *   Service load = 1050 + 300 = 1350 kN. Assumed footing weight
 *   130 kN -> total service 1480 kN. Area = 1480/170 = 8.706 ≈
 *   8.70 m² -> 3.0 × 3.0 m pad (9.0 m²). The module's trial size is
 *   1.1 × 1350/170 = 8.735 m² -> side 2.955 m -> round up to the
 *   next 50 mm -> 3.00 m. Same pad.
 *   h = 600 mm: self-weight = 3 × 3 × 0.6 × 24 = 129.6 kN < 130 kN,
 *   so the 130 kN assumption stands. Bearing (1350+129.6)/9 = 164.4
 *   ≤ 170 kN/m².
 *   Ultimate N = 1.4 × 1050 + 1.6 × 300 = 1470 + 480 = 1950 kN.
 *   qu = 1950/9 = 216.667 kN/m². Cantilever c = (3.0 − 0.4)/2 =
 *   1.30 m. M total = qu·B·c²/2 = 216.667 × 3.0 × 1.30²/2 =
 *   216.667 × 3.0 × 0.845 = 549.3 kNm. M/m = 549.3/3 = 183.1 kNm/m.
 *   d (Y16 bars): dx = 600 − 40 − 8 = 552 mm; dy = 600 − 40 − 16 − 8
 *   = 536 mm; d_avg = 544 mm.
 *   Bending (x/m): K = 183.1e6/(35 × 1000 × 552²) = 0.01717;
 *   z = 552 × (0.5 + √(0.25 − 0.01717/0.9)) = 552 × 0.9901 = 546.6,
 *   capped at 0.95d = 524.4 mm — the module reports z = 524.4 mm
 *   (see the Z NOTE below).
 *   As = 183.1e6/(0.87 × 500 × 524.4) = 802.6 mm²/m;
 *   As,min = 0.0013 × 1000 × 600 = 780 mm²/m — the moment GOVERNS.
 *   Picker (spacing ≤ 300 mm, dias 12/16/20/25, smallest area ≥
 *   802.6): Y16 @ 250 = 804.4 mm²/m (Y20 @ 400 = 785.5 is over the
 *   300 mm spacing limit; Y12 @ 125 = 904.8; Y20 @ 300 = 1047).
 *   Band = 0.4 + 3 × 0.55 = 2.05 m; 8 of 12 bars inside = 0.667 —
 *   exactly two-thirds, so uniform spacing passes.
 *   Punching: u1 = 4 × (400 + 2 × 1.5 × 544) = 4 × 2032 = 8128 mm;
 *   area inside = 2.032² = 4.129 m²; Vt = 1950 − 216.667 × 4.129 =
 *   1055.4 kN; Veff = 1.15 × 1055.4 = 1213.7 kN;
 *   v = 1213.7e3/(8128 × 544) = 0.274 N/mm².
 *   vc: 100As/bd = 100 × 804.4/(1000 × 544) = 0.148 -> clamp 0.15;
 *   (400/544)^(1/4) = 0.926; (35/25)^(1/3) = 1.119;
 *   vc = 0.632 × 0.531 × 0.926 × 1.119 = 0.348 N/mm². v < vc, no links.
 *   Face: u0 = 1600 mm; Veff = 1.15 × 1950 = 2242.5 kN;
 *   v0 = 2242.5e3/(1600 × 544) = 2.58 N/mm²; limit min(0.8√35, 5)
 *   = min(4.73, 5) = 4.73. Pass.
 *   Line shear (x): strip = c − d = 1300 − 552 = 748 mm;
 *   V = 216.667 × 3.0 × 0.748 = 486.2 kN; v = 486.2e3/(3000 × 552)
 *   = 0.294 N/mm²; vc (As 804.4, d 552) = 0.347. Pass.
 *   Z NOTE (revised 1 Jan 2027, 0.87 steel factor): the hand z above
 *   (524.4) now agrees with the module z (524.4). Before the change
 *   the module reported z = 522.5 (first-pass d = 550) because min
 *   steel (780) governed over the moment steel (737.7); at 0.87·fy
 *   the moment steel (802.6) governs, so the module reports the
 *   re-solved z = 524.4. The old 0.4% gap is kept here as history.
 *   H = 450 mm (links case): d_avg = 395 mm (Y12: dx 404, dy 386);
 *   u1 = 4 × (400 + 1185) = 6340 mm; area inside 1.585² = 2.512 m²;
 *   Vt = 1950 − 216.667 × 2.512 = 1405.7 kN; Veff = 1616.6 kN;
 *   v = 1616.6e3/(6340 × 395) = 0.646 N/mm²;
 *   vc (As 1131, d 395): 100As/bd = 0.286 -> 0.659;
 *   (400/395)^(1/4) = 1.003; vc = 0.632 × 0.659 × 1.003 × 1.119 =
 *   0.467 N/mm². v > vc but ≤ 1.6vc (0.747) -> Eq 29a links:
 *   Asv = (0.646 − 0.467) × 6340 × 395/(0.87 × 500) = 1030 mm²;
 *   minimum Asv = 0.4 × 6340 × 395/(0.87 × 500) = 2302.8 mm²
 *   GOVERNS; positions = ceil(2302.8/(2 × 50.3)) = 23;
 *   Asv,prov = 23 × 2 × 50.3 = 2313.8 mm²;
 *   vCap = min(2vc, vc + 0.87·fyv·Asv,prov/(u·d)) =
 *   min(0.934, 0.467 + 0.402) = 0.869 N/mm²; ratio 0.646/0.869 =
 *   0.743. Line shear still fails (x: v 0.481 vs vc 0.461, ratio
 *   1.042; y: v 0.513 vs vc 0.476, ratio 1.078), so the pad as a
 *   whole FAILS at h = 450 — the depth search moves on to 500,
 *   then 550, where it passes.
 *
 * KNOCK-ONS FIXED IN THIS PHASE (recorded here, per the Phase A/C
 * convention):
 *   - Punching perimeter running off the pad: a small pad at a deep
 *     trial depth has its 1.5d perimeter outside the concrete, and
 *     the first version recorded v = 0, capacity 0 and failed 17 of
 *     the flagship's 22 footings with ratio 99. A perimeter off the
 *     pad means no punching failure surface exists inside the
 *     concrete — it now passes at v = 0 with the Table 3.8 vc shown
 *     as the capacity (design.js punchingCheck).
 *   - Band-width column dimension: the two-thirds band for a
 *     direction uses the column dimension PERPENDICULAR to those
 *     bars (x-bars spread across B, band colH + 3d; y-bars spread
 *     across L, band colB + 3d). The first version passed them the
 *     wrong way round — invisible for square columns, wrong for
 *     rectangular ones (design.js designFooting).
 *   - Bearing/eccentricity checks were coupled through the plan
 *     flag, so a footing that failed eccentricity alone also showed
 *     its bearing check as FAIL at ratio 0.83. Each check now
 *     reports its own value (design.js designFooting).
 * KNOCK-ON FROM PHASE F (recorded here, not fixed here — a correct
 *   consequence of the Phase F stair slope-factor fix in
 *   js/analysis.js):
 *   - Flagship footing service total 3586.911 -> 3592.881 kN
 *     (+5.970), ultimate (reduced) 5041.152 -> 5049.510 (+8.358):
 *     the resolved stair load flows down and grew with the slope
 *     factor. Unresolved transfer service 4874.528 -> 4880.498 kN
 *     (the transfer points carry stair load). Worst footing C2
 *     (0.979) -> C14 (0.981): C14's column carries more of the
 *     extra stair load; C2 is unchanged at 0.979. Both pass.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const analysis = require(join(ROOT, 'js', 'analysis.js'));
const design = require(join(ROOT, 'js', 'design.js'));

let passed = 0, failed = 0;
function check(ok, label) {
  if (ok) { passed++; console.log('  PASS  ' + label); }
  else { failed++; console.log('  FAIL  ' + label); }
}
function eq(actual, expected, label) {
  check(actual === expected, label + ' (expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual) + ')');
}
function near(actual, expected, tol, label) {
  check(Math.abs(actual - expected) <= tol, label + ' (expected ' + expected + ' ± ' + tol + ', got ' + actual + ')');
}

/* ---------- shared helpers ---------- */
const prefs = data.defaultPrefs();
const TEST_BEARING = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT — explicit test value, not a site default' };
function runDesign(project, settings) {
  var lays = project.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var loads = analysis.computeLoads(project, cont, settings, prefs);
  var res = design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
function withBearing(project) {
  var p = JSON.parse(JSON.stringify(project));
  p.analysis = p.analysis || {};
  p.analysis.designSettings = Object.assign({}, TEST_BEARING);
  return p;
}
function summarizeFootings(name, run) {
  var fs = run.design.footings, tp = run.design.transferProposal;
  console.log('  ' + name + ': footings ' + fs.passCount + '/' + fs.count + ' pass (' + fs.overlapCount + ' overlap warnings) · proposal ' + tp.totalCount + ' points, ' + tp.acceptedCount + ' accepted, ' + fmt(tp.remainingService) + ' kN service still unresolved');
  run.design.summary.worstFootings.slice(0, 3).forEach(function (w) {
    console.log('    worst footing ' + w.id + ' (' + w.L + ' × ' + w.B + ' × ' + w.h + ' mm, ratio ' + w.ratio + '): ' + (w.reasons.join('; ') || 'passes'));
  });
  return { footings: fs, proposal: tp };
}
function fmt(v) { return (Math.round(v * 1000) / 1000).toString(); }
function walkFootingsTraced(run, label) {
  var bad = [];
  function walk(obj, path) {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) { obj.forEach(function (v, i) { walk(v, path + '[' + i + ']'); }); return; }
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if (k === 'steps' && Array.isArray(v)) {
        v.forEach(function (st, i) {
          if (!analysis.isTraced(st)) bad.push(path + '.steps[' + i + '] is not traced');
        });
      } else if (v && typeof v === 'object') walk(v, path + '.' + k);
    });
  }
  run.design.footings.footings.forEach(function (f) { walk(f, 'footing ' + f.id); });
  run.design.transferProposal.points.forEach(function (p) {
    if (p.footing) walk(p.footing, 'proposal footing ' + p.id);
    walk(p.column, 'proposal column ' + p.id);
  });
  check(bad.length === 0, label + ': every footing design step is traced' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
}

/* ---------- Mosley/Bungey Example 3.15 — hand calculation ---------- */
console.log('\n== Mosley/Bungey Example 3.15 (independent hand calculation) ==');
{
  var ctx = { bearing: design.bearingStatus({ bearingPressure: 170, bearingSource: 'soil-report' }), fcu: 35, fy: 500, coverMm: 40, linkDiaMm: 8, maxFootingSizeMm: 4000, maxFootingDepthMm: 900, unitWeight: 24 };
  var inp = { id: 'T1', x: 0, y: 0, colB: 400, colH: 400, serviceN: 1350, ultN: 1950, ultNRed: 1950, MxUlt: 0, MyUlt: 0 };
  // The arithmetic, before the module: 1350 + 130 = 1480; 1480/170 =
  // 8.70 m²; 1.4×1050 + 1.6×300 = 1950; 1950/9 = 216.7 kN/m²;
  // M = 216.7 × 3.0 × 1.30²/2 = 549.3 kNm total, 183.1 kNm/m.
  near(1350 + 130, 1480, 0.01, 'Ex 3.15: total service load = 1480 kN (1350 + 130 assumed)');
  near(1480 / 170, 8.70, 0.01, 'Ex 3.15: plan area = 8.70 m² (1480/170)');
  near(1.4 * 1050 + 1.6 * 300, 1950, 0.01, 'Ex 3.15: ultimate N = 1950 kN (1.4×1050 + 1.6×300)');
  near(1950 / 9, 216.7, 0.1, 'Ex 3.15: ultimate pressure qu = 216.7 kN/m² (1950/9)');
  near(216.667 * 3.0 * 1.3 * 1.3 / 2, 549.3, 0.5, 'Ex 3.15: moment at the column face = 549.3 kNm total (qu·B·c²/2, c = 1.30 m)');
  near(549.3 / 3, 183.1, 0.2, 'Ex 3.15: moment per metre = 183.1 kNm/m');
  near(3 * 3 * 0.6 * 24, 129.6, 0.01, 'Ex 3.15: self-weight at h = 600 mm = 129.6 kN (< 130 assumed, so the assumption stands)');

  // Pinned at h = 600 mm, the textbook depth.
  var f600 = design.designFooting(inp, ctx, { hMm: 600 });
  eq(f600.L, 3000, 'Ex 3.15 @ 600 mm: base 3000 mm (trial 1.1×1350/170 = 8.74 m² -> side 2.955 m -> round up to 3.00 m)');
  eq(f600.B, 3000, 'Ex 3.15 @ 600 mm: base 3000 × 3000 mm');
  eq(f600.h, 600, 'Ex 3.15 @ 600 mm: depth 600 mm (pinned by override, as in the textbook)');
  near(f600.selfWeight, 129.6, 0.01, 'Ex 3.15 @ 600 mm: self-weight = 129.6 kN');
  near(f600.bearingPressure, 164.4, 0.1, 'Ex 3.15 @ 600 mm: average bearing pressure = 164.4 kN/m² ≤ 170');
  near(f600.xFlex.MperM, 183.1, 0.2, 'Ex 3.15 @ 600 mm: bending moment = 183.1 kNm/m at the column face');
  eq(f600.dx, 552, 'Ex 3.15 @ 600 mm: dx = 552 mm (600 − 40 cover − Y16/2)');
  eq(f600.dy, 536, 'Ex 3.15 @ 600 mm: dy = 536 mm (600 − 40 − 16 − 8, top layer)');
  near(f600.xFlex.AsReq, 802.6, 1, 'Ex 3.15 @ 600 mm: As,req = 802.6 mm²/m (the moment governs over min steel 780 — As = 183.1e6/(0.87×500×524.4) = 802.6; was 780 before the 0.87 steel-factor change, when min steel governed over 737.7)');
  eq(f600.xFlex.bars.dia, 16, 'Ex 3.15 @ 600 mm: module provides Y16 bars (smallest area ≥ 780 at ≤ 300 mm spacing)');
  eq(f600.xFlex.bars.spacing, 250, 'Ex 3.15 @ 600 mm: module provides Y16 @ 250 mm');
  near(f600.xFlex.AsProvPerM, 804.4, 0.5, 'Ex 3.15 @ 600 mm: module provision = 804.4 mm²/m');
  near(f600.xFlex.bars.bandShare, 0.667, 0.01, 'Ex 3.15 @ 600 mm: 8 of 12 bars inside the 2.05 m central band — exactly two-thirds (cl. 3.11.3.2)');
  check(!f600.xFlex.bars.concentrated, 'Ex 3.15 @ 600 mm: uniform spacing satisfies the two-thirds rule — no concentration needed');
  var pg = f600.punching.governing;
  eq(pg.uMm, 8128, 'Ex 3.15 @ 600 mm: punching perimeter u1 = 8128 mm (4 × (400 + 2 × 1.5 × 544))');
  near(pg.Vt, 1055.4, 0.5, 'Ex 3.15 @ 600 mm: net punching shear Vt = 1055.4 kN (1950 − 216.7 × 4.129)');
  near(pg.Veff, 1213.7, 0.5, 'Ex 3.15 @ 600 mm: Veff = 1213.7 kN (1.15 × Vt, cl. 3.7.6)');
  near(pg.v, 0.274, 0.01, 'Ex 3.15 @ 600 mm: punching stress v = 0.274 N/mm²');
  near(pg.vc, 0.348, 0.01, 'Ex 3.15 @ 600 mm: vc = 0.348 N/mm² (Table 3.8 Eq 28, 100As/bd clamped to 0.15)');
  check(pg.v < pg.vc, 'Ex 3.15 @ 600 mm: punching passes with concrete alone — no links');
  eq(pg.links, null, 'Ex 3.15 @ 600 mm: no punching links provided');
  near(f600.faceShear.v0, 2.58, 0.05, 'Ex 3.15 @ 600 mm: column-face shear v0 = 2.58 N/mm²');
  near(f600.faceShear.limit, 4.73, 0.05, 'Ex 3.15 @ 600 mm: face limit = 4.73 N/mm² (min(0.8√35, 5))');
  check(f600.faceShear.ratio < 1, 'Ex 3.15 @ 600 mm: face shear passes (ratio ' + f600.faceShear.ratio + ')');
  near(f600.lineShearX.v, 0.294, 0.01, 'Ex 3.15 @ 600 mm: line shear x v = 0.294 N/mm²');
  near(f600.lineShearX.vc, 0.347, 0.01, 'Ex 3.15 @ 600 mm: line shear x vc = 0.347 N/mm²');
  check(f600.lineShearX.ratio < 1 && f600.lineShearY.ratio < 1, 'Ex 3.15 @ 600 mm: line shear passes both ways (ratios ' + f600.lineShearX.ratio + ', ' + f600.lineShearY.ratio + ')');
  check(f600.pass, 'Ex 3.15 @ 600 mm: the pad PASSES (worst ratio ' + f600.worstRatio + ' — the two-thirds band at exactly 2/3)');
  check(f600.checks.every(function (c) { return c.result === 'pass'; }), 'Ex 3.15 @ 600 mm: all 13 checks pass');
  check(f600.steps.every(function (st) { return analysis.isTraced(st); }), 'Ex 3.15 @ 600 mm: every step is traced');

  // The module's own depth search (no override): starts at 450 mm,
  // fails line shear at 450 and 500, passes at 550 mm.
  var fAuto = design.designFooting(inp, ctx, null);
  eq(fAuto.L, 3000, 'Ex 3.15 auto: base 3000 × 3000 mm');
  eq(fAuto.h, 550, 'Ex 3.15 auto: depth search settles at 550 mm (450 and 500 fail line shear)');
  check(fAuto.pass, 'Ex 3.15 auto: the pad PASSES at h = 550 mm (worst ratio ' + fAuto.worstRatio + ')');
  near(fAuto.xFlex.AsReq, 882.5, 0.5, 'Ex 3.15 auto: As,req = 882.5 mm²/m at h = 550 mm (was 808.2 — dx 502, z 476.9, As = 183.1e6/(0.87×500×476.9) = 882.5)');
  eq(fAuto.xFlex.bars.dia, 16, 'Ex 3.15 auto: Y16 bars at h = 550 mm');
  eq(fAuto.xFlex.bars.spacingBand, 200, 'Ex 3.15 auto: band spacing 200 mm (concentrated — uniform 225 gives only 8 of 14 in the band, 0.571 < 2/3; band 1.906 m holds 10 of 14 = 0.714)');
  eq(fAuto.xFlex.bars.spacingOuter, 200, 'Ex 3.15 auto: outer spacing 200 mm (was 250)');
  check(fAuto.xFlex.bars.concentrated, 'Ex 3.15 auto: bars are concentrated towards the column (band share ' + fAuto.xFlex.bars.bandShare + ' ≥ 2/3)');
  near(fAuto.punching.governing.v, 0.366, 0.01, 'Ex 3.15 auto: punching v = 0.366 N/mm² at h = 550 mm');
  near(fAuto.punching.governing.vc, 0.379, 0.01, 'Ex 3.15 auto: punching vc = 0.379 N/mm² at h = 550 mm');

  // At h = 450 mm the same pad FAILS on line shear and needs
  // punching links (minimum Asv governs — see the header note).
  var f450 = design.designFooting(inp, ctx, { hMm: 450 });
  check(!f450.pass, 'Ex 3.15 @ 450 mm: the pad FAILS (line shear governs)');
  check(f450.failReasons.some(function (r) { return r.indexOf('line shear') !== -1; }), 'Ex 3.15 @ 450 mm: the failure names line shear — "' + f450.failReasons.join('; ') + '"');
  var p450 = f450.punching.governing;
  near(p450.v, 0.646, 0.01, 'Ex 3.15 @ 450 mm: punching v = 0.646 N/mm² (was 0.665 — u 6340 mm, d 395 mm with the Y12 pick)');
  near(p450.vc, 0.467, 0.01, 'Ex 3.15 @ 450 mm: punching vc = 0.467 N/mm² (was 0.459 — As,prov 1131 at Y12 @ 100)');
  check(!!p450.links, 'Ex 3.15 @ 450 mm: punching links are provided (vc < v ≤ 1.6vc)');
  near(p450.links.AsvReq, 2302.8, 1, 'Ex 3.15 @ 450 mm: Asv,req = 2302.8 mm² — the 0.4·u·d/(0.87·fyv) minimum governs over Eq 29a (1030 mm²) (was 2252.1 — u 6340, d 395)');
  near(p450.links.AsvMin, 2302.8, 1, 'Ex 3.15 @ 450 mm: Asv,min = 2302.8 mm² (was 2252.1)');
  eq(p450.links.positions, 23, 'Ex 3.15 @ 450 mm: 23 link positions (ceil(2302.8/(2 × 50.3)))');
  near(p450.links.AsvProv, 2313.8, 1, 'Ex 3.15 @ 450 mm: Asv,prov = 2313.8 mm² (23 × 2 × 50.3)');
  near(p450.vCap, 0.869, 0.01, 'Ex 3.15 @ 450 mm: punching capacity with links = 0.869 N/mm² (was 0.870)');
  near(p450.ratio, 0.743, 0.01, 'Ex 3.15 @ 450 mm: punching ratio with links = 0.743 (was 0.764 — v/vCap = 0.646/0.869)');
  eq(p450.links.formula, 'Asv = (v − vc)·u·d / (0.87·fyv)', 'Ex 3.15 @ 450 mm: links use Eq 29a with 0.87·fyv (verified — the 0.95 figure is the HDB stud system, not the code)');
}

/* ---------- bearing-pressure gate ---------- */
console.log('\n== bearing-pressure gate (no invented default) ==');
{
  check(design.bearingStatus({}).blocked, 'gate: no bearing pressure blocks the footing design');
  check(design.bearingStatus({ bearingPressure: 0 }).blocked, 'gate: zero bearing pressure blocks the footing design');
  check(design.bearingStatus({ bearingPressure: -50 }).blocked, 'gate: negative bearing pressure blocks the footing design');
  check(design.bearingStatus({ bearingPressure: 150, bearingSource: 'soil-report' }).blocked === false, 'gate: 150 kN/m² from a soil report does not block');
  check(design.bearingStatus({ bearingPressure: 150, bearingSource: 'assumed' }).assumed, 'gate: source "assumed" is flagged ASSUMED');
  check(design.bearingStatus({ bearingPressure: 150, bearingSource: 'soil-report' }).assumed === false, 'gate: source "soil-report" is not flagged ASSUMED');
  check(design.bearingStatus({}).message.indexOf('bearing pressure') !== -1, 'gate: the blocked message names the missing bearing pressure in plain words');
}

/* ---------- flagship FIRST ---------- */
console.log('\n== flagship: 2-Storey Apartment Block with Ground-Floor Parking ==');
const flagship = data.EXAMPLES[0];
const flagSettings = analysis.defaultSettings(3);
flagSettings.floorUses = ['parking-F', 'dwelling', 'dwelling'];
flagSettings.stairUse = 'shared-stair';
flagSettings.roof = { deadBuildUp: 4.6, access: false };
var flagRun = runDesign(withBearing(flagship), flagSettings);
var flagSum = summarizeFootings('flagship', flagRun);
eq(flagRun.design.footings.count, 22, 'flagship: 22 footings (one per ground column)');
eq(flagRun.design.footings.passCount, 22, 'flagship: 22 of 22 footings pass at the 150 kN/m² test bearing pressure');
eq(flagRun.design.footings.failCount, 0, 'flagship: 0 footings fail');
eq(flagRun.design.footings.overlapCount, 0, 'flagship: 0 overlap warnings — no two pads touch at 150 kN/m²');
eq(flagRun.design.summary.worstFootings[0].id, 'C9', 'flagship: worst footing is C9 (ratio 0.981 — bearing; was C14 at 0.981 before the z=3 slab-level fix — the corrected load distribution shifts the worst footing to C9)');
near(flagRun.design.summary.worstFootings[0].ratio, 0.981, 0.01, 'flagship: worst footing ratio 0.981');
check(flagRun.design.footings.footings.every(function (f) { return f.h === 450; }), 'flagship: every footing passes at the 450 mm starting depth');
near(flagRun.design.footings.totals.padSelfWeightService, 311.931, 0.01, 'flagship: pad self-weight totals 311.931 kN (service; was 317.979 before the 2026-12-31 stair-geometry correction; was 294.165 before the z=3 slab-level fix — the pads grew with the footing loads)');
near(flagRun.design.footings.totals.serviceWithPads, 4083.702, 0.01, 'flagship: footing service total with pads = 4083.702 kN (3771.771 + 311.931; was 4184.176 before the stair-geometry correction; was 3887.046 before the z=3 slab-level fix)');
check(flagRun.design.footings.footings.every(function (f) { return f.assumed === false; }), 'flagship: no footing is flagged ASSUMED (source is a soil report)');
check(flagRun.design.footings.footings.every(function (f) { return f.bearingAllowable === 150; }), 'flagship: every footing is checked against the 150 kN/m² test bearing pressure');
eq(flagRun.design.transferProposal.totalCount, 19, 'flagship: 19 transfer-column proposal points');
eq(flagRun.design.transferProposal.acceptedCount, 0, 'flagship: 0 proposal points accepted before any decision (nothing applied silently)');
near(flagRun.design.transferProposal.remainingService, 4471.564, 0.01, 'flagship: 4471.564 kN service still unresolved before acceptance (was 4565.989 before the stair-geometry correction; was 4880.498 before the z=3 slab-level fix)');
near(flagRun.design.transferProposal.totalsWithProposal.serviceTotal.value, 3771.771, 0.01, 'flagship: footing service total before acceptance = 3771.771 kN (was 3866.197 before the stair-geometry correction; was 3592.881 before the z=3 slab-level fix)');
check(flagRun.design.transferProposal.points.every(function (p) { return p.status === 'proposed'; }), 'flagship: every proposal point starts as "proposed"');
check(flagRun.design.transferProposal.points.every(function (p) { return p.pass; }), 'flagship: all 19 proposal points pass (column + footing)');
check(flagRun.design.transferProposal.points.every(function (p) { return p.column.b === 225 && p.column.h === 225; }), 'flagship: every proposed column is 225 × 225 mm');
check(flagRun.design.mustVerify.some(function (mv) { return mv.key === 'corner125'; }), 'flagship: must-verify carries corner125 (the 1.25× corner allowance is not applied)');
check(flagRun.design.mustVerify.some(function (mv) { return mv.key === 'shearEnhancement'; }), 'flagship: must-verify carries shearEnhancement (cl. 3.4.5.8/3.4.5.10 enhancement not applied)');
walkFootingsTraced(flagRun, 'flagship');

/* ---------- transfer-column proposal: decisions ---------- */
console.log('\n== transfer-column proposal: accept-all and reject-one ==');
{
  // Accept all 19: the footing totals grow by exactly the resolved load.
  var accProj = withBearing(flagship);
  var decAll = {};
  flagRun.design.transferProposal.points.forEach(function (p) { decAll[p.id] = { status: 'accepted', by: 'B. K. Ayomide', reason: '' }; });
  accProj.analysis.transferProposal = { decisions: decAll };
  var accRun = runDesign(accProj, flagSettings);
  eq(accRun.design.transferProposal.acceptedCount, 19, 'accept-all: 19 of 19 points accepted');
  eq(accRun.design.transferProposal.rejectedCount, 0, 'accept-all: 0 rejected');
  near(accRun.design.transferProposal.added.service, 4471.564, 0.01, 'accept-all: accepted service = 4471.564 kN (was 4565.989 before the stair-geometry correction; was 4880.498 before the z=3 slab-level fix)');
  near(accRun.design.transferProposal.added.ultimateReduced, 6316.8, 0.01, 'accept-all: accepted ultimate (reduced) = 6316.80 kN (was 6448.27 before the stair-geometry correction; was 6867.743 before the z=3 slab-level fix)');
  near(accRun.design.transferProposal.totalsWithProposal.serviceTotal.value, 8243.335, 0.01, 'accept-all: footing service total with the proposal = 8243.335 kN (3771.771 + 4471.564; was 8432.186 before the stair-geometry correction; was 8473.379 before the z=3 slab-level fix)');
  near(accRun.design.transferProposal.totalsWithProposal.ultimateReducedTotal.value, 11633.42, 0.01, 'accept-all: footing ultimate (reduced) with the proposal = 11633.42 kN (5316.620 + 6316.80; was 11890.45 before the stair-geometry correction; was 11917.253 before the z=3 slab-level fix)');
  near(accRun.design.transferProposal.remainingService, 0, 0.01, 'accept-all: 0 kN service still unresolved');
  check(accRun.design.transferProposal.points.every(function (p) { return p.status === 'accepted' && p.decidedBy === 'B. K. Ayomide'; }), 'accept-all: every point records the engineer\u2019s name');
  // The Loads headline numbers come from the same run: the resolution
  // still counts 0 resolved by transfer BEAMS — the proposal is a
  // separate, recorded decision, not a beam.
  eq(accRun.design.resolution.resolvedCount, 0, 'accept-all: transfer-beam resolution is still 0 — the proposal does not pretend to be a beam');
  // Reject one point: it stays unresolved with its reason, the rest
  // of the proposal is untouched.
  var rejProj = withBearing(flagship);
  rejProj.analysis.transferProposal = { decisions: { TC1: { status: 'rejected', by: 'B. K. Ayomide', reason: 'Keep the parking bay clear' } } };
  var rejRun = runDesign(rejProj, flagSettings);
  eq(rejRun.design.transferProposal.rejectedCount, 1, 'reject-one: 1 point rejected');
  eq(rejRun.design.transferProposal.acceptedCount, 0, 'reject-one: 0 accepted');
  near(rejRun.design.transferProposal.remainingService, 4471.564, 0.01, 'reject-one: 4471.564 kN still unresolved — a rejected point stays unresolved (it is not subtracted, it is not resolved; was 4565.989 before the stair-geometry correction; was 4880.498 before the z=3 slab-level fix)');
  var tc1 = rejRun.design.transferProposal.points[0];
  eq(tc1.rejectReason, 'Keep the parking bay clear', 'reject-one: TC1 keeps its rejection reason');
  eq(tc1.decidedBy, 'B. K. Ayomide', 'reject-one: TC1 records the engineer\u2019s name');
  // Accept one point only.
  var oneProj = withBearing(flagship);
  oneProj.analysis.transferProposal = { decisions: { TC1: { status: 'accepted', by: 'B. K. Ayomide', reason: '' } } };
  var oneRun = runDesign(oneProj, flagSettings);
  eq(oneRun.design.transferProposal.acceptedCount, 1, 'accept-one: 1 point accepted');
  near(oneRun.design.transferProposal.added.service, 281.412, 0.01, 'accept-one: accepted service = TC1\u2019s 281.412 kN (was 300.974 before the z=3 slab-level fix)');
  near(oneRun.design.transferProposal.totalsWithProposal.serviceTotal.value, 4053.183, 0.01, 'accept-one: footing service total = 4053.183 kN (3771.771 + 281.412; was 4147.609 before the stair-geometry correction; was 3893.855 before the z=3 slab-level fix)');
}

/* ---------- blocked: no bearing pressure ---------- */
console.log('\n== blocked: no bearing pressure entered ==');
{
  var blockedProj = JSON.parse(JSON.stringify(flagship));
  blockedProj.analysis = {};
  var blockedRun = runDesign(blockedProj, flagSettings);
  check(blockedRun.design.footings.blocked, 'blocked: the footing design is blocked with no bearing pressure');
  eq(blockedRun.design.footings.count, 0, 'blocked: 0 footings designed');
  check(blockedRun.design.footings.blockedReason.indexOf('bearing pressure') !== -1, 'blocked: the reason names the missing bearing pressure in plain words');
  check(blockedRun.design.transferProposal.bearingBlocked, 'blocked: the proposal footings are blocked too');
  check(blockedRun.design.transferProposal.points.every(function (p) { return p.footing === null; }), 'blocked: every proposal point has no footing (not a guessed one)');
  check(blockedRun.design.transferProposal.points.every(function (p) { return p.column && p.column.pass; }), 'blocked: the proposed COLUMNS are still designed — only the footings are blocked');
  eq(blockedRun.design.summary.beamsPass, flagRun.design.summary.beamsPass, 'blocked: beams still run (loads still run — only footings are blocked)');
  // Assumed: the flag follows the source onto every footing.
  var assumedProj = withBearing(flagship);
  assumedProj.analysis.designSettings.bearingSource = 'assumed';
  var assumedRun = runDesign(assumedProj, flagSettings);
  check(assumedRun.design.footings.footings.every(function (f) { return f.assumed === true; }), 'assumed: every footing is flagged ASSUMED when the source is "assumed"');
  check(assumedRun.design.footings.bearing.assumed, 'assumed: the bearing status itself is flagged ASSUMED');
}

/* ---------- eccentricity ---------- */
console.log('\n== eccentricity: the base grows, or the base lifts ==');
{
  var ctx = { bearing: design.bearingStatus({ bearingPressure: 150, bearingSource: 'soil-report' }), fcu: 30, fy: 460, coverMm: 40, linkDiaMm: 8, maxFootingSizeMm: 4000, maxFootingDepthMm: 900, unitWeight: 24 };
  // A 200 kNm moment on a 300 kN column: the trial square cannot hold
  // the resultant in the middle third, so the base grows rectangular.
  var e1 = design.designFooting({ id: 'E1', x: 0, y: 0, colB: 300, colH: 300, serviceN: 300, ultN: 420, ultNRed: 420, MxUlt: 200, MyUlt: 0 }, ctx, null);
  check(e1.B > e1.L, 'eccentricity E1: the base grows rectangular (' + e1.L + ' × ' + e1.B + ' mm) to hold the resultant in the middle third');
  eq(e1.B, 2700, 'eccentricity E1: B grows to 2700 mm');
  near(e1.eccentricity.ey, 0.41, 0.02, 'eccentricity E1: ey = 0.41 m');
  check(e1.bearingMin >= 0, 'eccentricity E1: no part of the base lifts (pmin = ' + e1.bearingMin + ' kN/m² ≥ 0)');
  near(e1.bearingMax, 149.4, 0.5, 'eccentricity E1: pmax = 149.4 kN/m² ≤ 150');
  check(e1.pass, 'eccentricity E1: the enlarged base PASSES');
  // A fixed 2000 × 2000 mm base with a 120 kNm moment: bearing passes
  // (125.1 ≤ 150) but the resultant leaves the middle third — the
  // base lifts, and only the eccentricity check fails.
  var e2 = design.designFooting({ id: 'E2', x: 0, y: 0, colB: 300, colH: 300, serviceN: 200, ultN: 280, ultNRed: 280, MxUlt: 120, MyUlt: 0 }, ctx, { Lmm: 2000, Bmm: 2000 });
  check(!e2.pass, 'eccentricity E2: the fixed base FAILS');
  var bCheck = e2.checks.find(function (c) { return c.id === 'bearing'; });
  var eCheck = e2.checks.find(function (c) { return c.id === 'eccentricity'; });
  check(bCheck.result === 'pass', 'eccentricity E2: the bearing check PASSES on its own (pmax 125.1 ≤ 150) — it is not dragged down by the eccentricity failure');
  check(eCheck.result === 'fail', 'eccentricity E2: the eccentricity check FAILS (ey 0.352 m > B/6 = 0.333 m)');
  near(e2.bearingMin, -3.5, 0.2, 'eccentricity E2: pmin = −3.5 kN/m² < 0 — part of the base lifts');
  check(e2.failReasons.some(function (r) { return r.indexOf('middle third') !== -1; }), 'eccentricity E2: the failure names the middle third — "' + e2.failReasons[0] + '"');
}

/* ---------- overlap: combined footing is Phase H, warn only ---------- */
console.log('\n== overlap: pads too close are flagged, not failed ==');
{
  var a = { id: 'A', x: 0, y: 0, L: 1500, B: 1500, overlap: [] };
  var b = { id: 'B', x: 1.4, y: 0, L: 1500, B: 1500, overlap: [] };
  var c = { id: 'C', x: 3.2, y: 0, L: 1500, B: 1500, overlap: [] };
  var pairs = design.checkFootingOverlaps([a, b, c]);
  eq(pairs.length, 1, 'overlap: one flagged pair (A–B overlap by 100 mm)');
  check(pairs[0].overlap, 'overlap: A–B genuinely overlap (gap −100 mm)');
  eq(a.overlap.length, 1, 'overlap: footing A carries the warning');
  eq(c.overlap.length, 0, 'overlap: footing C (1.7 m from B) carries no warning');
  check(a.overlap[0].note.indexOf('combined footing') !== -1, 'overlap: the warning names the combined-footing fix (Phase H)');
  // Within 100 mm but not overlapping: still flagged.
  var d = { id: 'D', x: 0, y: 0, L: 1500, B: 1500, overlap: [] };
  var e = { id: 'E', x: 1.55, y: 0, L: 1500, B: 1500, overlap: [] };
  var pairs2 = design.checkFootingOverlaps([d, e]);
  eq(pairs2.length, 1, 'overlap: pads 50 mm apart are flagged too (within 100 mm)');
  check(!pairs2[0].overlap, 'overlap: 50 mm apart is a warning, not an overlap');
}

/* ---------- flagship, default settings (H8, 1 Jan 2027) ----------
   The six samples this table covered are deleted. The table is now
   the flagship alone, measured under the same settings
   (defaultSettings + roof 4.6, bearing 150): 22 footings, 22 pass,
   worst C9 at 0.981, 19 transfer proposal points — identical to the
   flagship block above (parking-F ground), because the ground floor
   is ground-bearing so its use does not move the footing loads. */
console.log('\n== flagship, default settings ==');
var expectedFootings = {
  'apartment-3storey': [22, 22, 'C9', 0.981, 19]
};
[data.EXAMPLES[0]].forEach(function (ex) {
  var s = analysis.defaultSettings(ex.storeys.length);
  s.roof = { deadBuildUp: 4.6, access: false };
  var run = runDesign(withBearing(ex), s);
  var sum = summarizeFootings(ex.id, run);
  var exp = expectedFootings[ex.id];
  eq(sum.footings.count, exp[0], ex.id + ': ' + exp[0] + ' footings (one per ground column)');
  eq(sum.footings.passCount, exp[1], ex.id + ': ' + exp[1] + ' of ' + exp[0] + ' footings pass at the 150 kN/m² test bearing pressure');
  eq(run.design.summary.worstFootings[0].id, exp[2], ex.id + ': worst footing is ' + exp[2]);
  near(run.design.summary.worstFootings[0].ratio, exp[3], 0.01, ex.id + ': worst footing ratio ' + exp[3]);
  eq(sum.proposal.totalCount, exp[4], ex.id + ': ' + exp[4] + ' transfer-column proposal points');
  check(run.design.footings.footings.every(function (f) { return f.h === 450; }), ex.id + ': every footing passes at the 450 mm starting depth');
  walkFootingsTraced(run, ex.id);
});
// The flagship's 19 proposal points carry the Phase B transfer loads.
{
  // (H8, 1 Jan 2027: the hall this used is deleted; the flagship is
  // the only example left.)
  var s = analysis.defaultSettings(flagship.storeys.length);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  var run = runDesign(withBearing(flagship), s);
  near(run.design.transferProposal.remainingService, 4471.564, 0.01, 'flagship: 4,471.564 kN service unresolved across its 19 proposal points');
  eq(run.design.transferProposal.points.length, 19, 'flagship: 19 transfer proposal points (one per transfer column)');
  check(run.design.transferProposal.points.every(function (p) { return p.pass; }), 'flagship: all 19 proposal points pass (column + footing)');
}

/* ---------- Fix-it: enlarge-150 / deepen-50, re-verified ---------- */
console.log('\n== Fix-it: enlarge the base, deepen the pad ==');
{
  // Force C13 to fail on bearing by shrinking its base to 1000 mm,
  // then enlarge-150 and re-run: the bearing ratio must improve.
  var c13 = flagRun.design.footings.footings.find(function (f) { return f.id === 'C13'; });
  eq(c13.L, 1700, 'fix-it: C13 starts at 1700 × 1700 mm (service 375.987 kN at 150 kN/m²; was 1750 x 1750, service 407.828 kN before the 2026-12-31 stair-geometry correction — C13 sits at the stairwell edge (17.5, 9.65), so the stair load that used to resolve onto its beam is now unresolved; was 1800 x 1800, service 426.4 kN before the z=3 slab-level fix — the corrected loads shrink the pad)');
  var member = { kind: 'footing', id: 'C13', floorIndex: 0, L: c13.L, B: c13.B, h: c13.h, xFlex: c13.xFlex, yFlex: c13.yFlex, pass: c13.pass };
  var props = design.fixProposalsFor(member, flagRun.design.settings);
  check(props.some(function (p) { return p.id === 'enlarge-150'; }), 'fix-it: a footing offers "Enlarge the base by 150 mm each way"');
  check(props.some(function (p) { return p.id === 'deepen-50'; }), 'fix-it: a footing offers "Deepen the pad by 50 mm"');
  check(props.some(function (p) { return p.id === 'more-steel'; }), 'fix-it: a footing offers "Use more steel in the governing direction"');
  var shrinkProj = withBearing(flagship);
  shrinkProj.analysis.designOverrides = { footings: { C13: { Lmm: 1000, Bmm: 1000, by: 'B. K. Ayomide' } } };
  var shrinkRun = runDesign(shrinkProj, flagSettings);
  var shrunk = shrinkRun.design.footings.footings.find(function (f) { return f.id === 'C13'; });
  check(!shrunk.pass, 'fix-it: C13 shrunk to 1000 × 1000 mm FAILS');
  var bBefore = shrunk.checks.find(function (c) { return c.id === 'bearing'; });
  check(bBefore.result === 'fail', 'fix-it: the shrunk C13 fails on bearing (pmax ' + shrunk.bearingMax + ' kN/m²)');
  var ap = design.applyFixToOverrides(shrinkProj.analysis.designOverrides, { kind: 'footing', id: 'C13', floorIndex: 0, L: 1000, B: 1000, h: shrunk.h, xFlex: shrunk.xFlex, yFlex: shrunk.yFlex, pass: false }, 'enlarge-150', 'B. K. Ayomide', shrinkRun.design.settings);
  check(!!ap.applied, 'fix-it: enlarge-150 applies (' + ap.applied + ')');
  eq(ap.overrides.footings.C13.Lmm, 1150, 'fix-it: enlarge-150 stores L = 1150 mm');
  eq(ap.overrides.footings.C13.Bmm, 1150, 'fix-it: enlarge-150 stores B = 1150 mm');
  eq(ap.overrides.footings.C13.by, 'B. K. Ayomide', 'fix-it: enlarge-150 records the engineer\u2019s name');
  var fixedProj = withBearing(flagship);
  fixedProj.analysis.designOverrides = ap.overrides;
  var fixedRun = runDesign(fixedProj, flagSettings);
  var fixed = fixedRun.design.footings.footings.find(function (f) { return f.id === 'C13'; });
  var bAfter = fixed.checks.find(function (c) { return c.id === 'bearing'; });
  check(bAfter.ratio < bBefore.ratio, 'fix-it: the re-run improves the bearing ratio (' + bBefore.ratio + ' -> ' + bAfter.ratio + ') — every fix is re-verified by a full re-run');
  // Deepen-50 on the Mosley pad at h = 450 (line-shear failure):
  // the fix stores h = 500 and the re-run improves the line ratio.
  var ctx = { bearing: design.bearingStatus({ bearingPressure: 170, bearingSource: 'soil-report' }), fcu: 35, fy: 500, coverMm: 40, linkDiaMm: 8, maxFootingSizeMm: 4000, maxFootingDepthMm: 900, unitWeight: 24 };
  var inp = { id: 'T1', x: 0, y: 0, colB: 400, colH: 400, serviceN: 1350, ultN: 1950, ultNRed: 1950, MxUlt: 0, MyUlt: 0 };
  var f450 = design.designFooting(inp, ctx, { hMm: 450 });
  var ap2 = design.applyFixToOverrides({}, { kind: 'footing', id: 'T1', floorIndex: 0, L: f450.L, B: f450.B, h: 450, xFlex: f450.xFlex, yFlex: f450.yFlex, pass: false }, 'deepen-50', 'B. K. Ayomide', design.defaultDesignSettings());
  eq(ap2.overrides.footings.T1.hMm, 500, 'fix-it: deepen-50 stores h = 500 mm');
  var f500 = design.designFooting(inp, ctx, { hMm: 500 });
  check(f500.lineShearX.ratio < f450.lineShearX.ratio, 'fix-it: deepening to 500 mm improves the line-shear ratio (' + f450.lineShearX.ratio + ' -> ' + f500.lineShearX.ratio + ')');
  var f550 = design.designFooting(inp, ctx, { hMm: 550 });
  check(f550.pass, 'fix-it: deepening to 550 mm clears the pad (the depth search\u2019s own answer)');
}

/* ---------- determinism ---------- */
console.log('\n== determinism ==');
{
  var runA = runDesign(withBearing(flagship), flagSettings);
  var runB = runDesign(withBearing(flagship), flagSettings);
  eq(JSON.stringify(runA.design.summary), JSON.stringify(runB.design.summary), 'flagship: footing design is deterministic (second run, same summary)');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) { console.log('FOOTING CHECKS FAILED'); process.exit(1); }
console.log('ALL FOOTING CHECKS PASSED');
