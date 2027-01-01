#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-slabs.mjs
 *
 * Node harness (no DOM — js/design.js is pure). Verifies Phase C
 * (slabs, spec §5.3) against:
 *   - the published Panel 3 worked example, reproduced independently
 *     below and asserted exactly (2.70 × 5.00 m, ly/lx = 1.85, Table 3.14
 *     two adjacent edges discontinuous, n = 11.98 kN/m²): βsx midspan
 *     0.067, support 0.089, βsy 0.034/0.045; msx = 5.9, msy = 3.0,
 *     hogging 7.8/3.9 kNm/m; 175 mm slab, d = 150 mm, As = 94 mm²/m,
 *     min steel 228 mm²/m governs, deflection actual 18 vs allowable 52,
 *     torsion steel lx/5 = 540 mm, 3/4 of the max midspan steel, shear
 *     βv = 0.582, vs = 18.8 kN/m.
 *     PICKER NOTE: the walkthrough provides H10 @ 200 = 393 mm²/m, but
 *     the module picks the SMALLEST-AREA arrangement that satisfies
 *     As,req and the spacing limit, so it provides H10 @ 325 = 242 mm²/m
 *     (241.5; H8 @ 200 = 251.5 is more steel). Both satisfy the
 *     requirement (As,req = 228); the walkthrough's choice is a valid
 *     alternative, not the minimum. The test asserts the computed
 *     figures exactly, asserts the module provision satisfies
 *     As,prov ≥ 228 with spacing ≤ 3d, and verifies H10 @ 200 = 393
 *     arithmetically (5 × 78.5) as the alternative.
 *     DEFLECTION NOTE: the walkthrough's fs = 73 N/mm² uses the
 *     moment-required steel (94 mm²/m) in fs = 2/3·fy·As,req/As,prov;
 *     the module uses the governing As,req (228, min steel governs)
 *     and its own As,prov (242), giving fs ≈ 289 and MF ≈ 1.90, so
 *     the allowable is 49.4 instead of 52. Conservative; the verdict
 *     is the same.
 *   - Table 3.13 closed form at the table ends (1.0 and 2.0) and the
 *     nine-case slabCase() mapping (plus the 'irregular' fallback).
 *   - the flagship FIRST (6/7/7 panels; floor 0 ground-bearing, floors
 *     1–2 designed), then the six samples: per-floor pass/fail counts
 *     and the worst panels are recorded.
 *   - Fix-it: a 100 mm slab is forced to fail, thicken-25 returns a
 *     loads change (100 -> 125 mm) and the re-run improves; a
 *     tighter-spacing fix narrows the governing bars.
 *   - undesigned: a floor use with no imposed load ('other', no custom
 *     value) leaves every panel undesigned with the reason, never guessed.
 *   - every slab design step is a traced value (formula + substituted
 *     values + clause), like beams and columns.
 *
 * How to run:
 *   node test/verify-slabs.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults): same as
 * verify-design.mjs — flagship ground parking-F, upper dwelling,
 * shared stair, roof dead build-up 4.6 kN/m2; samples dwelling
 * throughout, roof dead 4.6.
 *
 * HAND CALCULATION — Panel 3 (RC Design Walkthrough, verified
 * independently against structura.ng + the IStructE "Restrained slabs"
 * note; see analysis-factcheck.md, Phase C section)
 *   Panel 2.70 × 5.00 m, ly/lx = 5.00/2.70 = 1.85. Two adjacent edges
 *   discontinuous (one long, one short); the other two continuous.
 *   n = 11.98 kN/m² (gk 5.70: self 0.175 × 24 = 4.20 + finishes;
 *   qk 2.50; n = 1.4 × 5.70 + 1.6 × 2.50).
 *   Table 3.14, two-adjacent: βsx midspan interpolates 0.065 (1.75) ->
 *   0.070 (2.0) at t = 0.4: 0.065 + 0.4 × 0.005 = 0.067.
 *   βsx support: 0.087 + 0.4 × 0.006 = 0.089. βsy midspan 0.034,
 *   support 0.045 (independent of ly/lx).
 *   n·lx² = 11.98 × 2.70² = 11.98 × 7.29 = 87.33 kNm/m.
 *   msx midspan = 0.067 × 87.33 = 5.85 ≈ 5.9 kNm/m.
 *   msy midspan = 0.034 × 87.33 = 2.97 ≈ 3.0 kNm/m.
 *   hogging (long edge) = 0.089 × 87.33 = 7.77 ≈ 7.8 kNm/m.
 *   hogging (short edge) = 0.045 × 87.33 = 3.93 ≈ 3.9 kNm/m.
 *   h = 175 mm, cover 20, H10 bars: d = 175 − 20 − 5 = 150 mm.
 *   K = 5.85e6 / (1000 × 150² × 30) = 5.85e6 / 6.75e8 = 0.00867 < 0.156.
 *   z = 150 × (0.5 + √(0.25 − 0.00867/0.9)) = 150 × 0.9903 = 148.5 mm,
 *   capped at 0.95d = 142.5 mm.
 *   As = 5.85e6 / (0.87 × 460 × 142.5) = 5.85e6 / 57,029 = 102.6 mm²/m.
 *   As,min = 0.13% × 1000 × 175 = 227.5 ≈ 228 mm²/m — governs.
 *   Deflection: actual lx/d = 2700/150 = 18.0; basic 26 (restrained);
 *   walkthrough MF = 2.0 (capped), allowable 52.
 *   Torsion: lx/5 = 2700/5 = 540 mm; 3/4 of the max midspan steel
 *   (0.75 × 228 = 171, floored at As,min 228) at the both-discontinuous
 *   corner; half that (0.375 × 228 = 85.5) at one-edge corners.
 *   Shear: worst edge is the continuous long edge, βv = 0.582
 *   (0.57 at 1.75 -> 0.60 at 2.0, t = 0.4: 0.57 + 0.4 × 0.03);
 *   vs = 0.582 × 11.98 × 2.70 = 18.83 ≈ 18.8 kN/m.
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
function runDesign(project, settings) {
  var lays = project.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var loads = analysis.computeLoads(project, cont, settings, prefs);
  var res = design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
function summarizeSlabs(name, run) {
  var s = run.design.summary;
  console.log('  ' + name + ': slabs ' + s.slabsPass + '/' + s.slabs + ' pass (' + s.slabsGroundBearing + ' ground-bearing, ' + s.slabsUndesigned + ' undesigned)');
  s.perFloor.forEach(function (pf) {
    console.log('    floor ' + pf.floorIndex + ': slabs ' + (pf.slabsPass || 0) + '/' + (pf.slabs || 0));
  });
  s.worstSlabs.slice(0, 3).forEach(function (w) {
    console.log('    worst slab ' + w.id + ' (floor ' + w.floorIndex + ', ratio ' + w.ratio + '): ' + (w.reasons.join('; ') || 'passes'));
  });
  return s;
}
function walkSlabsTraced(run, label) {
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
  run.design.slabs.forEach(function (s) { if (s.design) walk(s.design, 'slab ' + s.id + ' floor ' + s.floorIndex); });
  check(bad.length === 0, label + ': every slab design step is traced' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
}

/* ---------- Panel 3 hand calculation ---------- */
console.log('\n== Panel 3 hand calculation (Table 3.14, two adjacent edges discontinuous) ==');
{
  var panel3 = {
    id: 'S3', lx: 2.7, ly: 5.0, ratio: 5.0 / 2.7, type: 'two-way', rectangular: true,
    area: 13.5,
    edges: [
      { length: 5.0, condition: 'simply supported' }, // long edge, discontinuous
      { length: 2.7, condition: 'simply supported' }, // short edge, discontinuous
      { length: 5.0, condition: 'continuous' },       // long edge, continuous
      { length: 2.7, condition: 'continuous' }        // short edge, continuous
    ],
    corners: [[0, 0], [5, 0], [5, 2.7], [0, 2.7]]
  };
  var ctx3 = { n: 11.98, gk: 5.70, qk: 2.50, h: 175, fcu: 30, fy: 460, coverMm: 20 };
  var d3 = design.designSlabPanel(panel3, ctx3, null);
  eq(d3.caseKey, 'two-adjacent', 'Panel 3: case is two adjacent edges discontinuous');
  eq(d3.table, '3.14', 'Panel 3: Table 3.14 (restrained — cast into concrete beams)');
  near(d3.moments.betaSxMid, 0.067, 0.001, 'Panel 3: βsx midspan = 0.067');
  near(d3.moments.betaSxSup, 0.089, 0.001, 'Panel 3: βsx support = 0.089');
  near(d3.moments.betaSyMid, 0.034, 0.001, 'Panel 3: βsy midspan = 0.034');
  near(d3.moments.betaSySup, 0.045, 0.001, 'Panel 3: βsy support = 0.045');
  near(d3.moments.mxMid, 5.9, 0.1, 'Panel 3: msx midspan = 5.9 kNm/m');
  near(d3.moments.myMid, 3.0, 0.1, 'Panel 3: msy midspan = 3.0 kNm/m');
  near(d3.moments.mxSup, 7.8, 0.1, 'Panel 3: hogging at the long edge = 7.8 kNm/m');
  near(d3.moments.mySup, 3.9, 0.1, 'Panel 3: hogging at the short edge = 3.9 kNm/m');
  eq(d3.positions.xMid.d, 150, 'Panel 3: d = 150 mm (175 − 20 cover − H10/2)');
  near(d3.positions.xMid.K, 0.0087, 0.001, 'Panel 3: K = 0.0087 < 0.156 (singly reinforced)');
  check(!d3.positions.xMid.compressionRequired, 'Panel 3: no compression steel required');
  // As from the moment alone (before the min-steel floor): M/(0.87·fy·z).
  var asMoment = d3.moments.mxMid * 1e6 / (0.87 * 460 * d3.positions.xMid.z);
  near(asMoment, 102.6, 2, 'Panel 3: As from the moment = 102.6 mm²/m (was 94 — 0.87·fy)');
  near(d3.positions.xMid.AsReq, 228, 1, 'Panel 3: As,req = 228 mm²/m (min steel governs)');
  near(d3.positions.xMid.minSteel, 227.5, 0.5, 'Panel 3: As,min = 0.13% × 1000 × 175 = 227.5 mm²/m');
  eq(d3.positions.xMid.bars.dia, 10, 'Panel 3: module provides H10 bars (smallest area satisfying As,req — see picker note)');
  eq(d3.positions.xMid.bars.spacing, 325, 'Panel 3: module provides H10 @ 325 mm (241.5 mm²/m)');
  near(d3.positions.xMid.AsProv, 241.5, 1, 'Panel 3: module provision = 241.5 mm²/m');
  check(d3.positions.xMid.AsProv >= 228, 'Panel 3: module provision ' + d3.positions.xMid.AsProv + ' mm²/m ≥ As,req 228');
  check(d3.positions.xMid.bars.spacing <= d3.positions.xMid.maxSpacing, 'Panel 3: spacing 325 mm ≤ max ' + d3.positions.xMid.maxSpacing + ' mm (3d/750)');
  near(5 * design.BAR_AREAS[10], 393, 1, 'Panel 3: the walkthrough alternative H10 @ 200 = 393 mm²/m (5 × 78.5)');
  check(393 >= 228, 'Panel 3: H10 @ 200 = 393 mm²/m also satisfies As,req 228 (valid alternative)');
  near(d3.deflection.actual, 18, 0.05, 'Panel 3: deflection actual lx/d = 18');
  near(d3.deflection.allowable, 49.4, 0.5, 'Panel 3: deflection allowable ≈ 49.4 (26 × MF 1.90; walkthrough 52 — see deflection note)');
  check(d3.deflection.ratio < 1, 'Panel 3: deflection passes (ratio ' + d3.deflection.ratio + ')');
  eq(d3.torsionExtentMm, 540, 'Panel 3: torsion steel extends lx/5 = 540 mm');
  var bothDisc = d3.torsion.filter(function (t) { return t.discontinuousEdges === 2; });
  var oneDisc = d3.torsion.filter(function (t) { return t.discontinuousEdges === 1; });
  eq(bothDisc.length, 1, 'Panel 3: one corner has both edges discontinuous');
  eq(oneDisc.length, 2, 'Panel 3: two corners have one edge discontinuous');
  near(bothDisc[0].AsReq, 228, 1, 'Panel 3: both-discontinuous corner As,req = 228 mm²/m (3/4 of max midspan steel, floored at As,min)');
  near(oneDisc[0].AsReq, 85.5, 1, 'Panel 3: one-edge corner As,req = 85.5 mm²/m (half of 3/4 — no As,min floor, per the worked example)');
  near(d3.shear.betaV, 0.582, 0.002, 'Panel 3: shear βv = 0.582 (continuous long edge)');
  near(d3.shear.V, 18.8, 0.1, 'Panel 3: shear vs = 18.8 kN/m');
  check(d3.shear.ratio < 1, 'Panel 3: shear passes (ratio ' + d3.shear.ratio + ')');
  check(d3.pass, 'Panel 3: panel PASSES (worst ratio ' + d3.worstRatio + ')');
  near(d3.worstRatio, 0.942, 0.01, 'Panel 3: worst ratio ≈ 0.942 (flexure/min-steel at As,req/As,prov = 227.5/241.5)');
  check(d3.steps.every(function (st) { return analysis.isTraced(st); }), 'Panel 3: every step is traced');
}

/* ---------- Table 3.13 closed form + case mapping ---------- */
console.log('\n== Table 3.13 closed form + slabCase() mapping ==');
{
  var a1 = design.table313(1.0);
  near(a1.sx, 0.062, 0.001, 'Table 3.13 at ly/lx = 1.0: αsx = 0.062');
  near(a1.sy, 0.062, 0.001, 'Table 3.13 at ly/lx = 1.0: αsy = 0.062');
  var a2 = design.table313(2.0);
  near(a2.sx, 0.118, 0.001, 'Table 3.13 at ly/lx = 2.0: αsx = 0.118');
  near(a2.sy, 0.029, 0.001, 'Table 3.13 at ly/lx = 2.0: αsy = 0.029');
  eq(design.slabCase(0, 0), 'interior', 'slabCase(0,0) = interior');
  eq(design.slabCase(1, 0), 'one-short', 'slabCase(1,0) = one-short');
  eq(design.slabCase(0, 1), 'one-long', 'slabCase(0,1) = one-long');
  eq(design.slabCase(1, 1), 'two-adjacent', 'slabCase(1,1) = two-adjacent');
  eq(design.slabCase(2, 0), 'two-short', 'slabCase(2,0) = two-short');
  eq(design.slabCase(0, 2), 'two-long', 'slabCase(0,2) = two-long');
  eq(design.slabCase(2, 1), 'three-one-long', 'slabCase(2,1) = three-one-long');
  eq(design.slabCase(1, 2), 'three-one-short', 'slabCase(1,2) = three-one-short');
  eq(design.slabCase(2, 2), 'four-discontinuous', 'slabCase(2,2) = four-discontinuous');
  eq(design.slabCase(3, 0), 'irregular', 'slabCase(3,0) = irregular (non-rectangular fallback)');
  // Table 3.13 by override only: same panel, corners free to lift.
  var panel313 = {
    id: 'S3', lx: 2.7, ly: 5.0, ratio: 5.0 / 2.7, type: 'two-way', rectangular: true, area: 13.5,
    edges: [
      { length: 5.0, condition: 'simply supported' }, { length: 2.7, condition: 'simply supported' },
      { length: 5.0, condition: 'continuous' }, { length: 2.7, condition: 'continuous' }
    ],
    corners: [[0, 0], [5, 0], [5, 2.7], [0, 2.7]]
  };
  var d313 = design.designSlabPanel(panel313, { n: 11.98, gk: 5.70, qk: 2.50, h: 175, fcu: 30, fy: 460, coverMm: 20 }, { table: '3.13' });
  eq(d313.table, '3.13', 'Table 3.13 override is honoured');
  eq(d313.moments.mxSup, null, 'Table 3.13: no support moments (corners free to lift)');
  eq(d313.torsion.length, 0, 'Table 3.13: no torsion steel');
  eq(d313.deflection.basic, 20, 'Table 3.13: basic L/d is 20 (simply supported)');
}

/* ---------- flagship FIRST ---------- */
console.log('\n== flagship: 2-Storey Apartment Block with Ground-Floor Parking ==');
const flagship = data.EXAMPLES[0];
const flagSettings = analysis.defaultSettings(3);
flagSettings.floorUses = ['parking-F', 'dwelling', 'dwelling'];
flagSettings.stairUse = 'shared-stair';
flagSettings.roof = { deadBuildUp: 4.6, access: false };
var flagRun = runDesign(flagship, flagSettings);
var flagSum = summarizeSlabs('flagship', flagRun);
eq(flagSum.slabs, 19, 'flagship: 19 suspended slabs designed (5 z=3 ceiling + 7 z=6 + 7 z=9 roof; was 14 before the z=3 slab-level fix)');
eq(flagSum.slabsPass, 8, 'flagship: 8 of 19 slabs pass at 150 mm (floor 0 ceiling 4/5, floor 1 3/7, floor 2 roof 1/7 — the failures are all deflection, long spans at 150 mm, and the roof slabs carry the heavy 4.6 build-up)');
eq(flagSum.slabsFail, 11, 'flagship: 11 of 19 slabs fail at 150 mm (was 8 of 14 before the z=3 slab-level fix)');
eq(flagRun.design.summary.worstSlabs[0].id, 'S2', 'flagship: worst slab is S2 (floor 2 roof, ratio 1.778 — deflection; was floor 1 S2 at 1.691 before the z=3 slab-level fix, when the roof slabs carried dwelling loads)');
near(flagRun.design.summary.worstSlabs[0].ratio, 1.778, 0.01, 'flagship: worst slab ratio 1.778 (was 1.813 before the 0.87 steel-factor change; was 1.691 before the z=3 slab-level fix — the roof slab now carries the 4.6 build-up)');
eq(flagSum.slabsGroundBearing, 16, 'flagship: 16 ground-floor panels are ground-bearing, not designed (6 beam-closed + 10 ground-bearing room areas — panel closure, 2026-12-31; the 10th room area is the PARKING bay, 1 Jan 2027 plan-drawing fix)');
eq(flagSum.slabsUndesigned, 14, 'flagship: 14 undesigned (1 Jan 2027, plan-drawing fix — the stairwell room on each upper floor plus the six new south-band rooms per upper floor: Kitchen, Dining, Terrace x2 — no beam-closed slab panel covers them yet, so their slabs are undesigned until the beam layout closes their faces)');
eq(flagRun.design.summary.perFloor[0].slabs || 0, 5, 'flagship floor 0: 5 suspended slabs (the z=3 ceiling panels; was 0 before the z=3 slab-level fix — the ground floor had no suspended slabs)');
eq(flagRun.design.summary.perFloor[1].slabs, 7, 'flagship floor 1: 7 slabs');
eq(flagRun.design.summary.perFloor[2].slabs, 7, 'flagship floor 2: 7 slabs');
var flagGround = flagRun.design.slabs.filter(function (s) { return s.groundBearing; });
check(flagGround.length === 16 && flagGround.every(function (s) { return s.design === null && s.reason.indexOf('Ground-bearing') === 0; }), 'flagship: ground-bearing slabs are listed, not designed, with the reason');
var flagUnd = flagRun.design.unresolvedSlabs;
eq(flagUnd.length, 14, 'flagship: 14 unresolved slab records');
check(flagUnd.every(function (s) { return s.reason && s.reason.length > 0; }), 'flagship: every undesigned slab names its reason');
walkSlabsTraced(flagRun, 'flagship');

/* ---------- six samples ---------- */
console.log('\n== flagship ==');
// Exact pass counts at the 150 mm default (recorded from the run;
// every failure below is deflection — a long span at 150 mm — never
// flexure, shear or torsion). (H8, 1 Jan 2027: the six samples this
// loop ran over are deleted — the flagship is the only example left.)
{
  var ex = data.EXAMPLES[0];
  eq(ex.id, 'apartment-3storey', 'flagship: EXAMPLES[0] is the flagship');
  var s = analysis.defaultSettings(ex.storeys.length);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  var run = runDesign(ex, s);
  var sum = summarizeSlabs(ex.id, run);
  eq(sum.slabsPass, 8, ex.id + ': 8 of 19 slabs pass');
  eq(sum.slabs, 19, ex.id + ': 19 slabs designed');
  var layPanels = run.loads.perFloor.reduce(function (a, f) { return a + f.panels.length; }, 0);
  var layGround = run.loads.perFloor.reduce(function (a, f) { return a + f.panels.filter(function (p) { return p.groundBearing; }).length; }, 0);
  var layUnres = run.loads.perFloor.reduce(function (a, f) { return a + f.unresolvedRooms.length; }, 0);
  eq(sum.slabs + sum.slabsGroundBearing, layPanels, ex.id + ': designed + ground-bearing = Phase A panels (' + layPanels + ')');
  eq(sum.slabsUndesigned, layUnres, ex.id + ': undesigned = unresolved rooms (' + layUnres + ')');
  check(run.design.slabs.every(function (sl) { return sl.design === null || sl.design.table === '3.14' || sl.design.table === '3.13'; }), ex.id + ': every slab names its table');
  walkSlabsTraced(run, ex.id);
}

/* ---------- picker regression: the 225 mm no-bars-fit bug ---------- */
// 2026-12-31: at 225 mm the flagship S2 long-span midspan needed
// 305.7 mm²/m and reported "no bar arrangement fits" although H10 @ 250
// = 314 mm²/m fits easily. Cause: designSlabPosition used the global
// smallest-area picker inside the per-diameter solve loop and only
// accepted the candidate when its diameter matched the solve's — for
// slightly different AsReq/d per diameter no iteration matched. Fixed
// by picking per diameter (largest spacing that satisfies AsReq for
// that diameter) and taking the smallest area across diameters.
console.log('\n== picker regression: 225 mm must fit ==');
{
  var s225 = analysis.defaultSettings(3);
  s225.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s225.stairUse = 'shared-stair';
  s225.roof = { deadBuildUp: 4.6, access: false };
  s225.slabThicknessMm = 225;
  var run225 = runDesign(flagship, s225);
  eq(run225.design.summary.slabsPass, 19, 'flagship @ 225 mm: 19 of 19 slabs pass (was 14 of 14 before the z=3 slab-level fix)');
  var s2_225 = run225.design.slabs.find(function (sl) { return sl.id === 'S2' && sl.floorIndex === 1; });
  check(s2_225.design.positions.yMid.bars && s2_225.design.positions.yMid.AsProv >= s2_225.design.positions.yMid.AsReq, 'flagship @ 225 mm: S2 long-span midspan bars fit (' + (s2_225.design.positions.yMid.bars ? 'H' + s2_225.design.positions.yMid.bars.dia + ' @ ' + s2_225.design.positions.yMid.bars.spacing + ' = ' + s2_225.design.positions.yMid.AsProv + ' mm²/m' : 'none') + ' ≥ As,req ' + s2_225.design.positions.yMid.AsReq + ')');
  // The thickness curve is monotonic: 150 -> 8/19, 175 -> 11/19 with a
  // better worst ratio, 200 -> 17/19 (was 6/14, 6/14, 14/14 before the
  // z=3 slab-level fix — the roof slabs now carry the heavy build-up, so
  // 2 still fail at 200 mm).
  var s175 = analysis.defaultSettings(3);
  s175.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s175.stairUse = 'shared-stair';
  s175.roof = { deadBuildUp: 4.6, access: false };
  s175.slabThicknessMm = 175;
  var run175 = runDesign(flagship, s175);
  eq(run175.design.summary.slabsPass, 11, 'flagship @ 175 mm: 11 of 19 slabs pass (was 6 of 14 before the z=3 slab-level fix)');
  check(run175.design.summary.worstSlabs[0].ratio < 1.778, 'flagship @ 175 mm: worst ratio improves on 150 mm (' + run175.design.summary.worstSlabs[0].ratio + ' < 1.778)');
  var s200 = analysis.defaultSettings(3);
  s200.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s200.stairUse = 'shared-stair';
  s200.roof = { deadBuildUp: 4.6, access: false };
  s200.slabThicknessMm = 200;
  var run200 = runDesign(flagship, s200);
  eq(run200.design.summary.slabsPass, 17, 'flagship @ 200 mm: 17 of 19 slabs pass (was 14 of 14 before the z=3 slab-level fix — 2 roof slabs still fail at 200 mm)');
}

/* ---------- Fix-it: thicken the slab re-runs the loads ---------- */
// A 100 mm slab is forced to fail somewhere on the flagship; thicken-25
// must return a loads change (100 -> 125 mm), and the re-run with the
// new thickness must improve the result. The thickness is one per
// project, so the loads (self-weight) change with it.
console.log('\n== Fix-it: thicken-25 re-runs the loads ==');
{
  var thinSettings = analysis.defaultSettings(3);
  thinSettings.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  thinSettings.stairUse = 'shared-stair';
  thinSettings.roof = { deadBuildUp: 4.6, access: false };
  thinSettings.slabThicknessMm = 100;
  var thinRun = runDesign(flagship, thinSettings);
  var thinSum = summarizeSlabs('flagship @ 100 mm', thinRun);
  check(thinSum.slabsFail > 0, 'flagship @ 100 mm: at least one slab fails (' + thinSum.slabsFail + ' fail)');
  var thinWorst = thinRun.design.summary.worstSlabs[0];
  var thinMember = thinRun.design.slabs.find(function (s) { return s.id === thinWorst.id && s.floorIndex === thinWorst.floorIndex && !s.groundBearing && !s.undesigned; });
  var props = design.fixProposalsFor(thinMember, thinRun.design.settings);
  check(props.some(function (p) { return p.id === 'thicken-25'; }), 'Fix-it: a failing slab offers "Thicken the slab by 25 mm"');
  var ap = design.applyFixToOverrides({}, thinMember, 'thicken-25', 'B. K. Ayomide', thinRun.design.settings);
  eq(ap.loadsChange && ap.loadsChange.slabThicknessMm, 125, 'Fix-it: thicken-25 returns a loads change 100 -> 125 mm');
  check(!ap.overrides.slabs || Object.keys(ap.overrides.slabs).length === 0, 'Fix-it: thicken-25 stores no per-panel override (one thickness per project)');
  var thickSettings = analysis.defaultSettings(3);
  thickSettings.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  thickSettings.stairUse = 'shared-stair';
  thickSettings.roof = { deadBuildUp: 4.6, access: false };
  thickSettings.slabThicknessMm = ap.loadsChange.slabThicknessMm;
  var thickRun = runDesign(flagship, thickSettings);
  var thickSum = summarizeSlabs('flagship @ 125 mm', thickRun);
  check(thickSum.slabsFail <= thinSum.slabsFail, 'flagship @ 125 mm: no more failures than @ 100 mm (' + thickSum.slabsFail + ' vs ' + thinSum.slabsFail + ')');
  var thickWorst = thickRun.design.summary.worstSlabs[0];
  check(thickWorst.ratio < thinWorst.ratio, 'flagship @ 125 mm: worst ratio improves (' + thinWorst.ratio + ' -> ' + thickWorst.ratio + ')');
  console.log('  worst slab @ 100 mm: ' + thinWorst.id + ' floor ' + thinWorst.floorIndex + ' ratio ' + thinWorst.ratio + ' -> @ 125 mm: ' + thickWorst.id + ' floor ' + thickWorst.floorIndex + ' ratio ' + thickWorst.ratio);
  // Tighter spacing narrows the governing bars on the re-run.
  var govBefore = thinMember.design.governingPosition;
  if (govBefore && govBefore.bars) {
    var ap2 = design.applyFixToOverrides({}, thinMember, 'tighter-spacing', 'B. K. Ayomide', thinRun.design.settings);
    var proj2 = JSON.parse(JSON.stringify(flagship));
    proj2.analysis = { designOverrides: ap2.overrides, designSettings: thinRun.design.settings };
    var run2 = runDesign(proj2, thinSettings);
    var fixed2 = run2.design.slabs.find(function (s) { return s.id === thinMember.id && s.floorIndex === thinMember.floorIndex; });
    var govField = { xMid: 'xBars', yMid: 'yBars', xSup: 'topXBars', ySup: 'topYBars' }[govBefore.key];
    var stored = ap2.overrides.slabs[thinMember.floorIndex + ':' + thinMember.id];
    check(stored && stored[govField] && stored[govField].spacing === govBefore.bars.spacing - 25, 'Fix-it: tighter-spacing stores ' + govField + ' at ' + (govBefore.bars.spacing - 25) + ' mm (was ' + govBefore.bars.spacing + ')');
    console.log('  tighter-spacing on ' + thinMember.id + ' floor ' + thinMember.floorIndex + ': ' + govBefore.label + ' ' + govBefore.bars.dia + ' @ ' + govBefore.bars.spacing + ' -> @ ' + (govBefore.bars.spacing - 25));
  }
}

/* ---------- undesigned: no imposed load, never guessed ---------- */
console.log('\n== undesigned: floor use with no imposed load ==');
{
  // The flagship (H8 — the duplex this used is deleted): floor 0 is
  // ground-bearing, floor 1's seven suspended panels have no imposed
  // load and must be undesigned, never guessed.
  // SLAB-LEVEL RULE (31 Dec 2026): the flagship has TWO suspended
  // sets — the z=3 ceiling panels (floor 0, carrying the first
  // floor's 'other' use, qk null -> undesigned) and the z=9 roof
  // panels (floor 2, carrying roof, Qk 0.75 -> designed). So 7 slabs
  // are designed (the roof panels) and the 5 ceiling panels stay
  // undesigned for want of an imposed load. The roof imposed is a
  // real load, not a guess. Floor 1's 7 suspended panels are also
  // undesigned (qk null), and the 14 unresolved south-band rooms
  // (7 per upper floor) are undesigned for want of a panel.
  // (flagship is already data.EXAMPLES[0], declared above.)
  var s = analysis.defaultSettings(3);
  s.floorUses = ['other', 'other', 'other']; // 'other' with no custom Qk -> qk is null
  s.roof = { deadBuildUp: 4.6, access: false };
  var run = runDesign(flagship, s);
  eq(run.design.summary.slabs, 7, 'flagship with use "other" and no custom Qk: 7 slabs designed (the z=9 roof panels — roof Qk 0.75 is a real load; was 0 before the z=3 slab-level fix, when the top floor carried "other")');
  check(run.design.slabs.filter(function (sl) { return sl.floorIndex === 0 && !sl.groundBearing; }).every(function (sl) { return sl.undesigned; }),
    'flagship with use "other": every z=3 ceiling panel stays undesigned (no imposed load), none guessed');
  check(run.design.slabs.filter(function (sl) { return sl.floorIndex === 1 && !sl.groundBearing; }).every(function (sl) { return sl.undesigned; }),
    'flagship with use "other": every first-floor suspended panel stays undesigned (no imposed load), none guessed');
  eq(run.design.slabs.filter(function (sl) { return sl.floorIndex === 2 && !sl.undesigned; }).length, 7,
    'flagship with use "other": 7 z=9 roof panels are designed (roof imposed 0.75 is a real load)');
  check(run.design.slabs.every(function (sl) { return sl.undesigned || sl.groundBearing || sl.floorIndex === 2; }),
    'flagship with use "other": every panel is undesigned, ground-bearing, or a roof panel — no load is guessed');
  var qkNull = run.design.unresolvedSlabs.filter(function (sl) { return sl.reason && sl.reason.indexOf('imposed load') !== -1; });
  eq(qkNull.length, 12, 'flagship with use "other": 12 suspended panels undesigned for want of an imposed load');
  check(run.design.unresolvedSlabs.every(function (sl) { return sl.reason && sl.reason.length > 0; }), 'flagship with use "other": every undesigned panel names its reason');
  console.log('  flagship "other": ' + run.design.summary.slabsUndesigned + ' undesigned, ' + run.design.summary.slabsGroundBearing + ' ground-bearing');
}

/* ---------- determinism ---------- */
console.log('\n== determinism ==');
{
  var runA = runDesign(flagship, flagSettings);
  var runB = runDesign(flagship, flagSettings);
  eq(JSON.stringify(runA.design.summary), JSON.stringify(runB.design.summary), 'flagship: slab design is deterministic (second run, same summary)');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) { console.log('SLAB CHECKS FAILED'); process.exit(1); }
console.log('ALL SLAB CHECKS PASSED');
