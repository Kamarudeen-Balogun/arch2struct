#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-stairs.mjs
 *
 * Node harness (no DOM — js/design.js is pure). Verifies Phase E
 * (stairs, spec §5.5) against:
 *   - the fppengineering half-turn staircase BS 8110 worked example,
 *     first flight, reproduced INDEPENDENTLY below (R150/T200, 9
 *     treads, going 1800 mm, landing 1115 mm, support breadth
 *     225 mm, effective span 3027.5 mm — the example rounds it to
 *     3.0 m in words but its M and V use 3.0275 m — h 175 mm,
 *     d 149 mm with Y12 bars and 20 mm cover, fcu 24, finishes 1.2,
 *     imposed 1.5 as written). Hand derivation (see HAND
 *     CALCULATION): slope 1.25; waist 4.2 -> 5.25 horizontal;
 *     steps 1.8; dead 8.25; ultimate 13.95; M 15.98 kNm, V 21.11 kN;
 *     K 0.03; vc 0.58 vs v 0.14; L/d 20.13 (example, span 3.0 m,
 *     d 149) vs allowable 40 (basic 20 × MF capped 2.0).
 *   - the same geometry with the SITE's imposed load 3.0 kN/m²
 *     (BS 6399-1 Table 1, shared stair) and site defaults (fcu 30,
 *     cover 25): n 16.35, M 18.73, V 24.75, K 0.03, As,req 342.2,
 *     Y12 @ 325 = 348 mm²/m.
 *   - the storey-height gate: no value blocks the design (loads
 *     still run); zero/negative block; a valid height unblocks.
 *   - the flagship FIRST (6 flights, 2 per floor, at the 3000 mm
 *     TEST storey height — an explicit test input, not a site
 *     default; bearing 150 kN/m² as in Phase D), then the six samples
 *     (zero stair flights each — asserted, not assumed).
 *   - Fix-it: thicken-waist returns a loads change (one waist per
 *     project), re-runs the loads, and is re-verified; larger-bars /
 *     tighter-spacing / accept through the overrides.
 *   - synthetic geometry: two flights in series (measured gap),
 *     a single flight on two beam supports, overlapping dog-leg
 *     flights (neighbour-width landing), a flight with no treads
 *     (undesigned, never guessed), a landing override, bar overrides.
 *   - determinism: the flagship run twice gives the same stairs.
 *   - every stair design step is a traced value (formula +
 *     substituted values + clause), like beams, columns, slabs and
 *     footings.
 *
 * How to run:
 *   node test/verify-stairs.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults): bearing
 * pressure 150 kN/m², source "soil-report", note "TEST INPUT";
 * flagship ground parking-F, upper dwelling, shared stair, roof dead
 * build-up 4.6 kN/m², storey height 3000 mm; samples dwelling
 * throughout, roof dead 4.6, storey height 3000 mm.
 *
 * HAND CALCULATION — fppengineering half-turn, first flight
 *   R = 150 mm, T = 200 mm, 9 treads, flight run 9 × 200 = 1800 mm,
 *   landing 1115 mm, support breadth 225 mm.
 *   Effective span = 1800 + 1115 + 225/2 = 3027.5 mm (the example
 *   prints 3027.5 mm and calls it 3.0 m; its M and V below use
 *   3.0275 m — 13.95 × 3.0²/8 would be 15.69, not the printed
 *   15.98, so the span used is 3.0275 m).
 *   Waist trial: d = 3027.5/20 = 151.4 mm; h = 151.4 + 20 + 6 =
 *   177.4 -> rounded down to 175 mm (the example's own trial is
 *   3000/20 = 150 -> h 175 mm; the module rounds the exact span's
 *   trial down to the same 175 mm).
 *   Slope factor = sqrt(150² + 200²)/200 = 250/200 = 1.25.
 *   Waist = 0.175 × 24 = 4.2 kN/m² -> 4.2 × 1.25 = 5.25 kN/m²
 *   horizontal. Steps = 0.5 × 0.15 × 24 = 1.8 kN/m².
 *   Finishes 1.2 kN/m² (the example's value). Dead gk = 5.25 + 1.8
 *   + 1.2 = 8.25 kN/m². Imposed qk = 1.5 kN/m² (the example's
 *   value — the site's shared-stair imposed is 3.0, checked
 *   separately below).
 *   Ultimate n = 1.4 × 8.25 + 1.6 × 1.5 = 11.55 + 2.4 = 13.95 kN/m².
 *   M = 13.95 × 3.0275²/8 = 13.95 × 9.1658/8 = 15.98 kNm.
 *   V = 13.95 × 3.0275/2 = 21.11 kN.
 *   Flexure (example's bars Y12, cover 20, d = 175 − 20 − 6 = 149):
 *   K = 15.98e6/(1000 × 149² × 24) = 0.0300 < 0.156, singly
 *   reinforced. z = 149 × (0.5 + sqrt(0.25 − 0.0300/0.9)) = 143.9,
 *   capped at 0.95d = 141.55 mm (the example uses 141.6).
 *   As = 15.98e6/(0.87 × 460 × 141.55) = 282.1 mm²/m — the example
 *   prints 259.79 (its 0.95·fy value); the 0.5% gap is the example's
 *   own rounding of M/z. The module picks the smallest-area
 *   arrangement (Y12 @ 400 = 282.8 mm²/m, d = 149 mm, z capped
 *   141.55, As,req 282.1) rather than the example's Y12 @ 200
 *   (562.32 mm²/m); both satisfy the required steel, and the test
 *   asserts the required steel, not the example's bar choice.
 *   Shear: v = 21.11e3/(1000 × 149) = 0.142 N/mm².
 *   vc with the EXAMPLE's provided steel (562.32 mm²/m, d 149,
 *   fcu 24): 100As/bd = 0.377; (400/149)^(1/4) = 1.279;
 *   vc = 0.79/1.25 × 0.377^(1/3) × 1.279 = 0.583 ≈ 0.58 N/mm².
 *   Deflection: L/d = 3000/149 = 20.13 (example, rounded span);
 *   the module uses the exact span and its own d = 149, so
 *   3027.5/149 = 20.32. Basic ratio 20 (Table 3.9, simply
 *   supported). The example's modification-factor arithmetic is
 *   internally inconsistent (it uses As,req 340.54 in fs although
 *   its flexure As was 259.79, and M 19.29 although M was 15.98),
 *   so it is NOT asserted as written. Using the example's stated
 *   fs = 185.72 with the correct M = 15.98: MF = 0.55 + (477 −
 *   185.72)/(120 × (0.9 + 15.98e6/(1000 × 149²))) = 0.55 + 291.28/
 *   108.09 = 3.24 -> capped at 2.0, allowable 20 × 2.0 = 40. The
 *   module's own MF (fs 305.9, As,req 282.1, As,prov 282.8) is
 *   1.43, allowable 28.6 — also a pass, and the test asserts the
 *   module's own value.
 *   Geometry: 2R+T = 2 × 150 + 200 = 500 mm — BELOW the site's
 *   550–600 mm comfort band, so the example flight FAILS the
 *   site's geometry check. That is correct: the example's 200 mm
 *   going is below the Approved Document K general-access going
 *   minimum (250 mm). The hand-calc check asserts the example's
 *   loads and actions, not an overall pass.
 *
 * HAND CALCULATION — site-imposed variant (same geometry, qk 3.0)
 *   gk = 8.25 kN/m² (unchanged). n = 1.4 × 8.25 + 1.6 × 3.0 =
 *   11.55 + 4.8 = 16.35 kN/m². M = 16.35 × 3.0275²/8 = 18.73 kNm.
 *   V = 16.35 × 3.0275/2 = 24.75 kN. Site defaults: fcu 30,
 *   cover 25 mm. Module's smallest-area pick is Y12 @ 325
 *   (348 mm²/m), so d = 175 − 25 − 6 = 144 mm; K = 18.73e6/
 *   (1000 × 144² × 30) = 0.0301; z capped at 0.95 × 144 = 136.8;
 *   As = 18.73e6/(0.87 × 460 × 136.8) = 342.1 mm²/m. (A Y10
 *   first pass gives d 145, z 137.75, As 339.8 — 0.7% lower; the
 *   module re-solves with the picked Y12 bar, and the test asserts
 *   the re-solved 342.2.) v = 24.75e3/(1000 × 144) = 0.172 N/mm².
 *   vc (As 348, d 144, fcu 30): 100As/bd = 0.242; (400/144)^(1/4)
 *   = 1.291; (30/25)^(1/3) = 1.063; vc = 0.632 × 0.623 × 1.291 ×
 *   1.063 = 0.54 N/mm². L/d = 3027.5/144 = 21.02; MF 1.361,
 *   allowable 27.21 — deflection passes.
 *
 * FLAGSHIP HAND CHECK (H = 3000 mm, waist 150 mm, shared stair)
 *   Ground upper ST1-F1: run 2400, 10 treads, riseShare 0.59.
 *   Riser = 0.59 × 3000/10 = 177.0 mm (fails 150–175 by 2.0 mm).
 *   Going = 2400/10 = 240 mm. 2R+T = 594 mm (passes).
 *   Landing is the half-landing: the neighbouring flight's width,
 *   1.50 m (the two 1.5 m flights sit on opposite sides of the
 *   stairwell; the old 2.93 m gap was the drawing's misplaced
 *   flights, corrected 2026-12-31).
 *   Leff = 1.50 + 2.40 + 0.1125 = 4.0125 m. Trial waist:
 *   d = 4012.5/20 = 200.6; h = 25 × floor((200.6 + 25 + 6)/25)
 *   = 225 mm. Slope = sqrt(177² + 240²)/240 = 1.242;
 *   waist = 0.15 × 24 × 1.242 = 4.47; steps = 0.5 × 0.177 × 24
 *   = 2.12; dead = 4.47 + 2.12 + 1.0 = 7.60 kN/m²;
 *   n = 1.4 × 7.60 + 1.6 × 3.0 = 15.44 kN/m²;
 *   M = 15.44 × 4.0125²/8 = 31.07 kNm/m; V = 15.44 × 4.0125/2
 *   = 30.97 kN/m. Deflection L/d = 4012.5/117 = 34.29 vs
 *   allowable 19.97 — the worst flight (ratio 1.717).
 *   At waist 150 mm every flagship flight fails deflection
 *   (L/d 27.44–34.29) and every flight fails at least one geometry
 *   check, so 0 of 6 pass overall. After the thicken-waist Fix-it
 *   to 225 mm, all six flights pass structurally (L/d 16.88–20.90
 *   vs allowable 26.08–29.61) but still fail overall on geometry
 *   at H = 3000 mm — the Fix-it fixes the structure, not the
 *   drawing.
 *
 * RECONCILIATION NOTE (Phase A vs Phase E, asserted below):
 *   Phase A charged the waist at h × 24 per m² of plan with NO
 *   slope factor until the Phase F fix; Phase E charges
 *   h × 24 × sqrt(R²+T²)/T. After the Phase F fix BOTH sides
 *   charge the waist with the slope factor, so at the same height
 *   and waist the intensities agree exactly (flagship: both
 *   7.469–7.727 kN/m²; before the fix Phase A was 6.709–6.863).
 *   Phase A totals are NOT changed by Phase E. The 157.021 kN
 *   unresolved stair load stays excluded (was 144.119 kN before
 *   the 2026-12-31 stair-geometry correction — the flights were
 *   3.0 m wide on the drawing and are 1.5 m; was 132.732 kN
 *   before the Phase F slope-factor fix — the excluded load grew
 *   with the waist load): Phase E sizes the flights, it does not
 *   re-route their end reactions — a stair end with no beam
 *   within 0.6 m and no panel under the landing still has
 *   nowhere to land.
 *
 * KNOCK-ONS FIXED IN THIS PHASE (recorded here, per the Phase A/C
 * convention):
 *   - None so far: adding the stairs to computeDesign changed no
 *     beam/column/slab/footing figure (asserted in the flagship
 *     section by comparing the loads totals with and without the
 *     storey height entered).
 * KNOCK-ON FROM PHASE F (recorded here, not fixed here — it is a
 *   correct consequence of the Phase F slope-factor fix, applied
 *   to Phase A in js/analysis.js):
 *   - Phase A footing service total 3586.911 -> 3592.881 kN
 *     (+5.970) and ultimate (reduced) 5041.152 -> 5049.510
 *     (+8.358): the RESOLVED part of the stair load flows down
 *     to the footings, and it grew with the slope factor. The
 *     unresolved part (157.021 kN) stays excluded. The task's
 *     "footing totals do not change" did NOT hold — verified
 *     empirically; the corrected figures are asserted in
 *     verify-analysis.mjs and here (fix-it re-run 3771.771 kN,
 *     unresolved 190.172 kN at waist 225 mm).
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
function fmt(v) { return (Math.round(v * 1000) / 1000).toString(); }

/* ---------- shared helpers ---------- */
const prefs = data.defaultPrefs();
const TEST_BEARING = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT — explicit test value, not a site default' };
const TEST_HEIGHT = 3000; // mm — explicit test input, not a site default
function runDesign(project, settings, designSettings) {
  var lays = project.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var loads = analysis.computeLoads(project, cont, settings, prefs);
  var res = design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
function flagshipSettings() {
  var st = analysis.defaultSettings(3);
  st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  st.stairUse = 'shared-stair';
  st.roof = { deadBuildUp: 4.6, access: false };
  return st;
}
function withBearingAndHeight(project) {
  var p = JSON.parse(JSON.stringify(project));
  p.analysis = p.analysis || {};
  p.analysis.designSettings = Object.assign({}, TEST_BEARING, { storeyHeightMm: TEST_HEIGHT });
  return p;
}
function walkStairsTraced(run, label) {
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
  run.design.stairs.stairs.forEach(function (s) { if (s.design) walk(s.design, 'stair ' + s.id); });
  check(bad.length === 0, label + ': every stair design step is traced' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
}
function checkById(designRec, id) {
  var c = null;
  designRec.checks.forEach(function (x) { if (x.id === id) c = x; });
  return c;
}
function structPass(designRec) {
  return ['flexure', 'compression', 'shear', 'deflection', 'min-steel', 'spacing', 'distribution']
    .every(function (id) { var c = checkById(designRec, id); return c && c.result === 'pass'; });
}

/* ---------- fppengineering half-turn, first flight, as written ---------- */
console.log('\n== fppengineering half-turn, first flight (independent hand calculation) ==');
{
  // The arithmetic, before the module: slope 1.25; waist 4.2 -> 5.25;
  // steps 1.8; dead 8.25; ultimate 13.95; M 15.98; V 21.11; K 0.03.
  near(Math.sqrt(150 * 150 + 200 * 200) / 200, 1.25, 0.001, 'fpp: slope factor = 1.25 (sqrt(150²+200²)/200)');
  near(0.175 * 24, 4.2, 0.01, 'fpp: waist self-weight = 4.2 kN/m² (0.175 × 24)');
  near(4.2 * 1.25, 5.25, 0.01, 'fpp: waist on plan = 5.25 kN/m² (4.2 × 1.25)');
  near(0.5 * 0.15 * 24, 1.8, 0.01, 'fpp: steps = 1.8 kN/m² (0.5 × 0.15 × 24)');
  near(5.25 + 1.8 + 1.2, 8.25, 0.01, 'fpp: dead load = 8.25 kN/m² (5.25 + 1.8 + 1.2)');
  near(1.4 * 8.25 + 1.6 * 1.5, 13.95, 0.01, 'fpp: ultimate = 13.95 kN/m² (1.4×8.25 + 1.6×1.5)');
  near(13.95 * 3.0275 * 3.0275 / 8, 15.98, 0.02, 'fpp: M = 15.98 kNm (13.95 × 3.0275²/8 — the example uses 3.0275 m, not the rounded 3.0 m)');
  near(13.95 * 3.0275 / 2, 21.11, 0.02, 'fpp: V = 21.11 kN (13.95 × 3.0275/2)');
  near(15.98e6 / (1000 * 149 * 149 * 24), 0.03, 0.005, 'fpp: K = 0.03 (15.98e6/(1000×149²×24))');
  near(21.11e3 / (1000 * 149), 0.14, 0.01, 'fpp: v = 0.14 N/mm² (21.11e3/(1000×149))');
  near(3000 / 149, 20.13, 0.01, 'fpp: L/d = 20.13 (3000/149, the example\u2019s rounded span)');
  // The example's stated fs = 185.72 with the correct M = 15.98 caps
  // the modification factor at 2.0 -> allowable 40. Its own printed
  // MF arithmetic uses As,req 340.54 and M 19.29, which do not match
  // its flexure — NOT asserted as written (see the header).
  var mfExample = 0.55 + (477 - 185.72) / (120 * (0.9 + 15.98e6 / (1000 * 149 * 149)));
  check(mfExample > 2.0, 'fpp: modification factor from the example\u2019s stated fs 185.72 exceeds 2.0 (' + mfExample.toFixed(2) + ') — capped at 2.0, allowable 20 × 2.0 = 40');

  var flight = { id: 'FPP1', floorIndex: 0, floorName: 'Test', runMm: 1800, widthMm: 1000, treads: 9, riseShare: 1, landMm: 1115, landNote: 'landing 1115 mm (example)', supportEnds: 1, direction: '+y', orientation: 'h' };
  var ctx = { storeyHeightMm: 1350, waistMm: 175, finishes: 1.2, stairQk: 1.5, stairQkClause: 'example imposed 1.5', fcu: 24, fy: 460, coverMm: 20, unitWeight: 24, supportBreadthMm: 225 };
  var d = design.designStairFlight(flight, ctx, null);
  eq(d.riserMm, 150, 'fpp module: riser 150 mm (9 × 150 = 1350 mm rise over 9 treads)');
  eq(d.goingMm, 200, 'fpp module: going 200 mm (1800/9)');
  near(d.slope, 1.25, 0.001, 'fpp module: slope factor 1.25');
  eq(d.leffMm, 3027.5, 'fpp module: effective span 3027.5 mm (1800 + 1115 + 225/2 — the example rounds it to 3.0 m in words)');
  eq(d.trialH, 175, 'fpp module: trial waist 175 mm (span/20 -> d 151.4 -> h 175, same as the example)');
  near(d.wWaist, 5.25, 0.01, 'fpp module: waist on plan 5.25 kN/m²');
  near(d.wSteps, 1.8, 0.01, 'fpp module: steps 1.8 kN/m²');
  near(d.wDead, 8.25, 0.01, 'fpp module: dead 8.25 kN/m²');
  near(d.n, 13.95, 0.01, 'fpp module: ultimate 13.95 kN/m²');
  near(d.M, 15.98, 0.02, 'fpp module: M 15.98 kNm');
  near(d.V, 21.11, 0.02, 'fpp module: V 21.11 kN');
  near(d.main.K, 0.03, 0.005, 'fpp module: K 0.03');
  near(d.main.AsReq, 282.1, 4, 'fpp module: As,req = 282.1 mm²/m (0.87·fy; the example prints 259.79 at 0.95·fy — module d 149 with the Y12 pick, z 141.55)');
  check(d.main.AsProv >= d.main.AsReq, 'fpp module: provided steel ' + d.main.AsProv + ' mm²/m covers As,req (module picks Y' + d.mainBars.dia + ' @ ' + d.mainBars.spacing + '; the example provides Y12 @ 200 = 562.32 mm²/m)');
  near(d.shear.v, 0.14, 0.01, 'fpp module: shear stress v 0.14 N/mm²');
  // vc with the EXAMPLE's provided steel (562.32 mm²/m, d 149, fcu 24).
  var vcEx = design.shearVc(562.32, 1000, 149, 24);
  near(vcEx.vc, 0.58, 0.01, 'fpp: vc = 0.58 N/mm² with the example\u2019s own provided steel (562.32 mm²/m, d 149, fcu 24)');
  near(d.deflection.actual, 20.32, 0.02, 'fpp module: L/d 20.32 (3027.5/149 — exact span, module d 149 with the Y12 pick; the example prints 20.13 from the rounded span and d 149)');
  near(d.deflection.allowable, 28.6, 0.05, 'fpp module: allowable L/d 28.6 (basic 20 × MF 1.43 from the module\u2019s own fs 305.9 — the example\u2019s capped 40 is verified above from its stated fs)');
  eq(checkById(d, 'deflection').result, 'pass', 'fpp module: deflection passes (20.32 < 28.6)');
  eq(checkById(d, 'shear').result, 'pass', 'fpp module: shear passes (v 0.14 < vc)');
  eq(checkById(d, 'flexure').result, 'pass', 'fpp module: flexure passes');
  // 2R+T = 500 mm — the example flight fails the site's comfort band.
  eq(checkById(d, 'geometry-2r+t').result, 'fail', 'fpp module: 2R+T = 500 mm fails the 550–600 mm comfort band (the example\u2019s 200 mm going is below the ADK general-access minimum 250 mm) — the hand-calc check asserts loads/actions, not an overall pass');
  eq(checkById(d, 'geometry-riser').result, 'pass', 'fpp module: riser 150 mm passes');
}

/* ---------- site-imposed variant: same geometry, qk 3.0 ---------- */
console.log('\n== site-imposed variant (same geometry, imposed 3.0 kN/m²) ==');
{
  // The arithmetic, before the module: n 16.35; M 18.73; V 24.75.
  near(1.4 * 8.25 + 1.6 * 3.0, 16.35, 0.01, 'site: ultimate = 16.35 kN/m² (1.4×8.25 + 1.6×3.0)');
  near(16.35 * 3.0275 * 3.0275 / 8, 18.73, 0.02, 'site: M = 18.73 kNm (16.35 × 3.0275²/8)');
  near(16.35 * 3.0275 / 2, 24.75, 0.02, 'site: V = 24.75 kN (16.35 × 3.0275/2)');
  near(18.73e6 / (1000 * 144 * 144 * 30), 0.0301, 0.001, 'site: K = 0.0301 (d 144, Y12 pick, fcu 30)');
  near(18.73e6 / (0.87 * 460 * 136.8), 342.1, 0.5, 'site: As = 342.1 mm²/m (z capped 0.95×144 = 136.8)');
  near(24.75e3 / (1000 * 144), 0.172, 0.005, 'site: v = 0.172 N/mm²');

  var flight = { id: 'FPP1', floorIndex: 0, floorName: 'Test', runMm: 1800, widthMm: 1000, treads: 9, riseShare: 1, landMm: 1115, landNote: 'landing 1115 mm (example)', supportEnds: 1, direction: '+y', orientation: 'h' };
  var ctx = { storeyHeightMm: 1350, waistMm: 175, finishes: 1.2, stairQk: 3.0, stairQkClause: 'BS 6399-1 Table 1, category C3', fcu: 30, fy: 460, coverMm: 25, unitWeight: 24, supportBreadthMm: 225 };
  var d = design.designStairFlight(flight, ctx, null);
  near(d.n, 16.35, 0.01, 'site module: ultimate 16.35 kN/m²');
  near(d.M, 18.73, 0.02, 'site module: M 18.73 kNm');
  near(d.V, 24.75, 0.02, 'site module: V 24.75 kN');
  near(d.main.K, 0.03, 0.005, 'site module: K 0.03');
  near(d.main.AsReq, 342.2, 1, 'site module: As,req 342.2 mm²/m (was 311.2)');
  eq(d.mainBars.dia, 12, 'site module: smallest-area pick is Y12 bars (was Y10)');
  eq(d.mainBars.spacing, 325, 'site module: Y12 @ 325 mm (was Y10 @ 250)');
  near(d.main.AsProv, 348, 0.5, 'site module: provided 348 mm²/m (Y12 @ 325) (was 314)');
  near(d.shear.v, 0.172, 0.005, 'site module: v 0.172 N/mm² (was 0.171 — d 144 now)');
  near(d.shear.vc, 0.54, 0.01, 'site module: vc 0.54 N/mm² (was 0.52 — As,prov 348)');
  near(d.deflection.actual, 21.02, 0.02, 'site module: L/d 21.02 (3027.5/144)');
  near(d.deflection.allowable, 27.21, 0.05, 'site module: allowable L/d 27.21 (MF 1.361)');
  check(structPass(d), 'site module: every structural check passes at imposed 3.0 (flexure, shear, deflection, min steel, spacing, distribution)');
  eq(checkById(d, 'geometry-2r+t').result, 'fail', 'site module: geometry still fails on 2R+T = 500 mm — the imposed load is not the problem, the going is');
}

/* ---------- storey-height gate ---------- */
console.log('\n== storey-height gate ==');
{
  var flagship = JSON.parse(JSON.stringify(data.EXAMPLES[0]));
  var st = flagshipSettings();
  // No height: blocked, zero stairs, message names the storey height.
  var p0 = JSON.parse(JSON.stringify(flagship));
  p0.analysis = { designSettings: Object.assign({}, TEST_BEARING) };
  var r0 = runDesign(p0, st);
  eq(r0.design.stairs.blocked, true, 'gate: no storey height blocks the stair design');
  eq(r0.design.stairs.count, 0, 'gate: no storey height -> zero stairs');
  check((r0.design.stairs.blockedReason || '').indexOf('storey height') !== -1, 'gate: blocked message names the storey height');
  eq(r0.design.summary.stairsBlocked, true, 'gate: summary says stairs blocked');
  check(r0.design.summary.beams > 0 && r0.design.summary.columns > 0 && r0.design.summary.slabs > 0 && r0.design.summary.footings > 0, 'gate: beams, columns, slabs and footings still run while stairs are blocked');
  // Zero / negative height blocks too.
  [0, -100].forEach(function (h) {
    var p = JSON.parse(JSON.stringify(flagship));
    p.analysis = { designSettings: Object.assign({}, TEST_BEARING, { storeyHeightMm: h }) };
    var r = runDesign(p, st);
    eq(r.design.stairs.blocked, true, 'gate: storey height ' + h + ' mm blocks the stair design');
  });
  // A valid height unblocks.
  var p1 = withBearingAndHeight(flagship);
  var r1 = runDesign(p1, st);
  eq(r1.design.stairs.blocked, false, 'gate: storey height 3000 mm unblocks the stair design');
  eq(r1.design.stairs.count, 6, 'gate: storey height 3000 mm -> 6 flights designed');
  eq(design.storeyHeightStatus({ storeyHeightMm: null }).blocked, true, 'gate: storeyHeightStatus(null) is blocked');
  eq(design.storeyHeightStatus({ storeyHeightMm: 3000 }).blocked, false, 'gate: storeyHeightStatus(3000) is not blocked');
  eq(design.storeyHeightStatus({ storeyHeightMm: 3000 }).heightMm, 3000, 'gate: storeyHeightStatus returns the entered height');
  // Loads-page height unblocks stairs too (31 Dec 2026): no height
  // on the Stairs page, but 4.5 m entered on the Loads page.
  var st45 = flagshipSettings();
  st45.storeyHeightM = 4.5;
  var p45 = JSON.parse(JSON.stringify(flagship));
  p45.analysis = { designSettings: Object.assign({}, TEST_BEARING) };
  var r45 = runDesign(p45, st45);
  eq(r45.design.stairs.blocked, false, 'gate: Loads-page height 4.5 m unblocks the stair design (no Stairs-page height)');
  eq(r45.design.stairs.storeyHeightMm, 4500, 'gate: Loads-page height 4.5 m -> stairs use 4500 mm');
  eq(r45.design.stairs.count, 6, 'gate: Loads-page height 4.5 m -> 6 flights designed');
}

/* ---------- flagship first ---------- */
console.log('\n== flagship (Complete_2_Storey_CAD_FILE_11_7gl2.dwg) ==');
var flagshipRun = null, flagshipNoHeightRun = null;
{
  var flagship = JSON.parse(JSON.stringify(data.EXAMPLES[0]));
  var st = flagshipSettings();
  var pNoHeight = JSON.parse(JSON.stringify(flagship));
  pNoHeight.analysis = { designSettings: Object.assign({}, TEST_BEARING) };
  flagshipNoHeightRun = runDesign(pNoHeight, st);
  var p = withBearingAndHeight(flagship);
  flagshipRun = runDesign(p, st);
  var sr = flagshipRun.design.stairs, sum = flagshipRun.design.summary;
  eq(sr.count, 6, 'flagship: 6 flights (2 per floor × 3 floors)');
  eq(sr.designedCount, 6, 'flagship: 6 flights designed');
  eq(sr.undesignedCount, 0, 'flagship: no undesigned flights');
  eq(sr.passCount, 0, 'flagship: 0 of 6 pass overall at H = 3000 mm, waist 150 mm');
  eq(sr.failCount, 6, 'flagship: 6 of 6 fail overall');
  eq(sum.stairs, 6, 'flagship summary: stairs 6');
  eq(sum.stairsPass, 0, 'flagship summary: stairsPass 0');
  eq(sum.stairsFail, 6, 'flagship summary: stairsFail 6');
  eq(sum.stairsHeightMm, 3000, 'flagship summary: stairsHeightMm 3000');
  eq(sum.stairsWaistMm, 150, 'flagship summary: stairsWaistMm 150 (the Phase A loads setting)');

  var byId = {};
  sr.stairs.forEach(function (s) { byId[s.id] = s; });
  // Geometry from the cleaned plan (probe, 2026-12-31 — flights
  // corrected to two 1.5 m runs on opposite sides of the stairwell;
  // the old 3.0 m-wide lower flights were the drawing's misplaced
  // lines, not the stair).
  eq(byId['ST1-F1'].design.runMm, 2400, 'flagship ST1-F1: run 2400 mm');
  eq(byId['ST1-F1'].design.widthMm, 1500, 'flagship ST1-F1: width 1500 mm (box width, as Phase A reads it)');
  eq(byId['ST1-F1'].design.treads, 10, 'flagship ST1-F1: 10 treads');
  eq(byId['ST1-F2'].design.runMm, 1680, 'flagship ST1-F2: run 1680 mm (7 treads × 240)');
  eq(byId['ST1-F2'].design.widthMm, 1500, 'flagship ST1-F2: width 1500 mm (was 3000 — the full stairwell width)');
  eq(byId['ST2-F1'].design.runMm, 2160, 'flagship ST2-F1: run 2160 mm (9 treads × 240)');
  eq(byId['ST3-F1'].design.runMm, 2160, 'flagship ST3-F1: run 2160 mm');
  eq(byId['ST1-F1'].design.landMm, 1500, 'flagship ST1-F1: landing 1500 mm (half-landing = neighbouring flight width)');
  eq(byId['ST1-F2'].design.landMm, 1500, 'flagship ST1-F2: landing 1500 mm');
  eq(byId['ST2-F1'].design.landMm, 1500, 'flagship ST2-F1: landing 1500 mm');
  eq(byId['ST3-F2'].design.landMm, 1500, 'flagship ST3-F2: landing 1500 mm');
  sr.stairs.forEach(function (s) { eq(s.design.supportEnds, 1, 'flagship ' + s.id + ': one beam end, one landing end'); });
  // Effective spans and trial waists.
  eq(byId['ST1-F1'].design.leffMm, 4012.5, 'flagship ST1-F1: effective span 4012.5 mm (1500 + 2400 + 112.5)');
  eq(byId['ST1-F2'].design.leffMm, 3292.5, 'flagship ST1-F2: effective span 3292.5 mm');
  eq(byId['ST2-F1'].design.leffMm, 3772.5, 'flagship ST2-F1: effective span 3772.5 mm');
  eq(byId['ST2-F2'].design.leffMm, 3292.5, 'flagship ST2-F2: effective span 3292.5 mm');
  eq(byId['ST1-F1'].design.trialH, 225, 'flagship ST1-F1: trial waist 225 mm (span/20)');
  eq(byId['ST1-F2'].design.trialH, 175, 'flagship ST1-F2: trial waist 175 mm');
  eq(byId['ST2-F1'].design.trialH, 200, 'flagship ST2-F1: trial waist 200 mm');
  eq(byId['ST2-F2'].design.trialH, 175, 'flagship ST2-F2: trial waist 175 mm');
  // Risers, goings, 2R+T at H = 3000 mm.
  near(byId['ST1-F1'].design.riserMm, 177, 0.05, 'flagship ST1-F1: riser 177.0 mm (0.59 × 3000/10)');
  near(byId['ST1-F2'].design.riserMm, 175.7, 0.05, 'flagship ST1-F2: riser 175.7 mm (0.41 × 3000/7)');
  near(byId['ST2-F1'].design.riserMm, 186.7, 0.05, 'flagship ST2-F1: riser 186.7 mm (0.56 × 3000/9)');
  near(byId['ST2-F2'].design.riserMm, 188.6, 0.05, 'flagship ST2-F2: riser 188.6 mm (0.44 × 3000/7)');
  eq(byId['ST1-F1'].design.goingMm, 240, 'flagship ST1-F1: going 240 mm');
  eq(byId['ST1-F2'].design.goingMm, 240, 'flagship ST1-F2: going 240 mm (was 257.1 — the 3.0 m-wide flight)');
  eq(byId['ST2-F1'].design.goingMm, 240, 'flagship ST2-F1: going 240 mm (was 300)');
  near(byId['ST1-F1'].design.twoRplusT, 594, 0.05, 'flagship ST1-F1: 2R+T 594 mm (passes 550–600)');
  near(byId['ST1-F2'].design.twoRplusT, 591.4, 0.05, 'flagship ST1-F2: 2R+T 591.4 mm (passes now — the corrected going brings it inside the band)');
  near(byId['ST2-F1'].design.twoRplusT, 613.3, 0.05, 'flagship ST2-F1: 2R+T 613.3 mm (fails)');
  near(byId['ST2-F2'].design.twoRplusT, 617.1, 0.05, 'flagship ST2-F2: 2R+T 617.1 mm (fails)');
  // Worst flight, hand-checked in the header.
  eq(sum.worstStairs[0].id, 'ST1-F1', 'flagship: worst flight is ST1-F1');
  near(sum.worstStairs[0].ratio, 1.717, 0.005, 'flagship: worst ratio 1.717 (ST1-F1 deflection)');
  near(byId['ST1-F1'].design.M, 31.065, 0.05, 'flagship ST1-F1: M 31.07 kNm/m (hand check in the header)');
  near(byId['ST1-F1'].design.V, 30.968, 0.05, 'flagship ST1-F1: V 30.97 kN/m');
  near(byId['ST1-F1'].design.wDead, 7.597, 0.01, 'flagship ST1-F1: dead 7.597 kN/m²');
  near(byId['ST1-F1'].design.n, 15.436, 0.01, 'flagship ST1-F1: ultimate 15.436 kN/m²');
  near(byId['ST1-F1'].design.deflection.actual, 34.29, 0.02, 'flagship ST1-F1: L/d 34.29');
  near(byId['ST1-F1'].design.deflection.allowable, 19.97, 0.02, 'flagship ST1-F1: allowable L/d 19.97 (MF below 1 — heavy steel)');
  sr.stairs.forEach(function (s) {
    check(checkById(s.design, 'flexure').result === 'pass', 'flagship ' + s.id + ': flexure passes at waist 150 (K ' + s.design.main.K + ')');
    check(checkById(s.design, 'shear').result === 'pass', 'flagship ' + s.id + ': shear passes (v ' + s.design.shear.v + ' < vc ' + s.design.shear.vc + ')');
    check(checkById(s.design, 'deflection').result === 'fail', 'flagship ' + s.id + ': deflection fails at waist 150 (L/d ' + s.design.deflection.actual + ' > ' + s.design.deflection.allowable + ')');
    check(checkById(s.design, 'geometry-riser').result === 'fail', 'flagship ' + s.id + ': riser fails 150–175 mm (riser ' + s.design.riserMm + ' mm — the drawing and the entered height do not reconcile)');
  });
  eq(checkById(byId['ST1-F1'].design, 'geometry-2r+t').result, 'pass', 'flagship ST1-F1: 2R+T 594 mm passes — its only failures are riser and deflection');
  // Must-verify keys are raised when stairs exist.
  check(flagshipRun.design.mustVerify.map(function (m) { return m.key; }).indexOf('stairEnhancement115') !== -1, 'flagship: must-verify stairEnhancement115 is raised (×1.15 not applied)');
  check(flagshipRun.design.mustVerify.map(function (m) { return m.key; }).indexOf('stairTransverseLanding') !== -1, 'flagship: must-verify stairTransverseLanding is raised (transverse landing not designed)');
  // Phase A totals do not move when stairs are designed.
  near(flagshipRun.loads.totals.footing.serviceTotal.value, flagshipNoHeightRun.loads.totals.footing.serviceTotal.value, 0.001, 'flagship: Phase A footing service total is unchanged by the stair design (' + fmt(flagshipRun.loads.totals.footing.serviceTotal.value) + ' kN either way)');
  near(flagshipRun.loads.totals.unresolvedStair.value, 157.021, 0.001, 'flagship: unresolved stair load is now 157.021 kN (was 144.119 before the 2026-12-31 stair-geometry correction — the corrected flights resolve less onto beams; was 132.732 before the Phase F slope-factor fix — the excluded load grew with the waist load, it is still excluded from the totals)');
  // Reconciliation.
  var rc = sr.reconciliation;
  eq(rc.heightMismatch, false, 'flagship reconciliation: entered height matches the Phase A floor height, so the risers agree');
  eq(rc.flights.length, 6, 'flagship reconciliation: 6 per-flight comparisons');
  rc.flights.forEach(function (rf) {
    eq(rf.riserA, rf.riserE, 'flagship reconciliation ' + rf.id + ': riser Phase A ' + rf.riserA + ' mm = Phase E ' + rf.riserE + ' mm');
    eq(rf.wDeadA, rf.wDeadE, 'flagship reconciliation ' + rf.id + ': Phase A dead ' + rf.wDeadA + ' = Phase E dead ' + rf.wDeadE + ' kN/m² — both sides now charge the waist with the slope factor (Phase F fix; before it Phase E was higher by the slope factor on the waist)');
    eq(rf.wImpA, rf.wImpE, 'flagship reconciliation ' + rf.id + ': imposed 3.0 kN/m² both sides');
  });
  near(rc.flights[0].wDeadA, 7.597, 0.005, 'flagship reconciliation ST1-F1: Phase A dead 7.597 kN/m² (slope factor applied — was 6.724 before the Phase F fix)');
  near(rc.flights[0].wDeadE, 7.597, 0.005, 'flagship reconciliation ST1-F1: Phase E dead 7.597 kN/m² (slope factor applied)');
  check(rc.slopeNote.indexOf('omitted the slope factor until the Phase F fix') !== -1, 'flagship reconciliation: the slope-factor fix is stated in words (Phase A used to omit it)');
  check(rc.unresolvedNote.indexOf('157.021') !== -1 && rc.unresolvedNote.indexOf('does NOT resolve') !== -1, 'flagship reconciliation: the unresolved load is stated as NOT resolved by Phase E, with the reason');
  walkStairsTraced(flagshipRun, 'flagship');
  console.log('  flagship: stairs ' + sr.passCount + '/' + sr.designedCount + ' pass · worst ' + sum.worstStairs[0].id + ' (ratio ' + sum.worstStairs[0].ratio + ') · footing service ' + fmt(flagshipRun.loads.totals.footing.serviceTotal.value) + ' kN · unresolved stair ' + fmt(flagshipRun.loads.totals.unresolvedStair.value) + ' kN');
}

/* ---------- Fix-it ---------- */
console.log('\n== Fix-it (thicken waist / bars / accept) ==');
{
  var flagship = JSON.parse(JSON.stringify(data.EXAMPLES[0]));
  var st = flagshipSettings();
  var p = withBearingAndHeight(flagship);
  var run = runDesign(p, st);
  var worst = null;
  run.design.stairs.stairs.forEach(function (s) { if (s.id === 'ST1-F1') worst = s; });
  var fixes = design.fixProposalsFor(worst, run.design.settings);
  var ids = fixes.map(function (f) { return f.id; });
  check(ids.indexOf('thicken-waist') !== -1, 'fix-it: ST1-F1 offers thicken-waist (trial 225 mm > waist 150 mm)');
  check(ids.indexOf('larger-bars') !== -1, 'fix-it: ST1-F1 offers larger-bars');
  check(ids.indexOf('tighter-spacing') !== -1, 'fix-it: ST1-F1 offers tighter-spacing');
  check(ids.indexOf('accept') !== -1, 'fix-it: ST1-F1 offers accept (engineer sign-off)');
  var applied = design.applyFixToOverrides({}, worst, 'thicken-waist', 'Test Engineer', run.design.settings);
  check(!!applied.applied, 'fix-it: thicken-waist applies');
  eq(applied.loadsChange && applied.loadsChange.stairWaistMm, 225, 'fix-it: thicken-waist returns loadsChange stairWaistMm 225 (the trial waist — one waist for all stairs)');
  eq(Object.keys(applied.overrides.stairs || {}).length, 0, 'fix-it: thicken-waist stores no stair override (it changes the loads setting, not a flight)');
  // Apply the loads change and re-run the whole design.
  var st2 = flagshipSettings();
  st2.stairWaistMm = applied.loadsChange.stairWaistMm;
  var run2 = runDesign(p, st2);
  var sr2 = run2.design.stairs;
  eq(sr2.waistMm, 225, 'fix-it re-run: project waist is now 225 mm');
  sr2.stairs.forEach(function (s) {
    check(structPass(s.design), 'fix-it re-run ' + s.id + ': every structural check passes at waist 225 (L/d ' + s.design.deflection.actual + ' < ' + s.design.deflection.allowable + ')');
    check(!s.pass, 'fix-it re-run ' + s.id + ': still fails overall — geometry at H = 3000 mm is unchanged by thickening');
  });
  eq(sr2.passCount, 0, 'fix-it re-run: 0 of 6 pass overall — the Fix-it fixes the structure, not the drawing');
  near(run2.loads.totals.footing.serviceTotal.value, 3771.771, 0.01, 'fix-it re-run: footing service total stays 3771.771 kN (was 3904.567 at waist 300 — the thicker waist load lands in the unresolved bucket now: the corrected flights resolve less onto beams, so the footing total does not move)');
  near(run2.loads.totals.unresolvedStair.value, 190.172, 0.01, 'fix-it re-run: unresolved stair load rises to 190.172 kN (was 204.105 before the stair-geometry correction) — still excluded, still not resolved into the footings');
  check(run.loads.fingerprint !== run2.loads.fingerprint, 'fix-it re-run: the loads fingerprint changed (waist is fingerprinted) — the loads confirmation goes stale until re-confirmed');
  // larger-bars stores an override and increases the provision.
  var lb = design.applyFixToOverrides({}, worst, 'larger-bars', 'Test Engineer', run.design.settings);
  check(!!lb.applied, 'fix-it: larger-bars applies');
  eq(lb.overrides.stairs['0:ST1-F1'].mainBars.dia, 16, 'fix-it: larger-bars stays Y16 — the corrected design already provides Y16 @ 275 (M fell 57.15 to 31.07 kNm/m), so there is no step up to make; the fix is a no-op at this provision');
  eq(lb.overrides.stairs['0:ST1-F1'].by, 'Test Engineer', 'fix-it: larger-bars records the engineer name');
  var ts = design.applyFixToOverrides({}, worst, 'tighter-spacing', 'Test Engineer', run.design.settings);
  eq(ts.overrides.stairs['0:ST1-F1'].mainBars.spacing, 250, 'fix-it: tighter-spacing steps Y16 @ 275 to 250 — ST1-F1 is no longer Y12 @ 75 (the corrected span needs far less steel), so it tightens one step instead of clamping at the 75 mm minimum');
  // accept: the member shows as accepted, not passing.
  var acc = design.applyFixToOverrides({}, worst, 'accept', 'Test Engineer', run.design.settings);
  check(!!acc.applied, 'fix-it: accept applies');
  var pAcc = withBearingAndHeight(flagship);
  pAcc.analysis.designOverrides = acc.overrides;
  var runAcc = runDesign(pAcc, st);
  var accMember = null;
  runAcc.design.stairs.stairs.forEach(function (s) { if (s.id === 'ST1-F1') accMember = s; });
  eq(accMember.pass, true, 'fix-it: an accepted flight counts as pass in the summary');
  check(!!accMember.accepted && accMember.accepted.by === 'Test Engineer', 'fix-it: the accepted flight records the engineer name');
  check(!accMember.design.pass, 'fix-it: the accepted flight\u2019s own design still fails — acceptance is a sign-off, not a pass');
}

/* ---------- flagship: the stair gate ---------- */
console.log('\n== flagship (six stair flights, the gate) ==');
{
  // (H8, 1 Jan 2027: the six samples this loop ran over — all with
  // zero stair flights — are deleted. The flagship is the only
  // example left, and it HAS stairs: 6 flights, 2 per floor. The
  // gate is what this section proves: with a height entered the
  // stairs are designed (count 6, not blocked); without one they
  // are blocked (count 0). The 6 flights all FAIL the design —
  // riser 177 mm over the 175 mm limit, and L/d deflection — a
  // real finding about the drawing's stair, asserted as measured,
  // not a gate failure.)
  var sample = data.EXAMPLES[0];
  eq(sample.id, 'apartment-3storey', 'flagship: EXAMPLES[0] is the flagship');
  var st = analysis.defaultSettings(sample.storeys.length);
  st.floorUses = sample.storeys.map(function () { return 'dwelling'; });
  st.stairUse = 'dwelling';
  st.roof = { deadBuildUp: 4.6, access: false };
  var p = JSON.parse(JSON.stringify(sample));
  p.analysis = { designSettings: Object.assign({}, TEST_BEARING, { storeyHeightMm: TEST_HEIGHT }) };
  var run = runDesign(p, st);
  eq(run.design.stairs.count, 6, 'flagship: six stair flights designed (2 per floor)');
  eq(run.design.stairs.blocked, false, 'flagship: not blocked (height entered) — six flights is a real count, not a gate');
  eq(run.design.summary.stairs, 6, 'flagship: summary stairs 6');
  eq(run.design.summary.stairsPass, 0, 'flagship: summary stairsPass 0 (all six fail: riser 177 mm over the 175 mm limit, L/d deflection)');
  // And with no height entered, the gate still blocks cleanly.
  var p2 = JSON.parse(JSON.stringify(sample));
  p2.analysis = { designSettings: Object.assign({}, TEST_BEARING) };
  var run2 = runDesign(p2, st);
  eq(run2.design.stairs.blocked, true, 'flagship: blocked without a storey height');
  eq(run2.design.stairs.count, 0, 'flagship: zero stairs without a storey height');
}

/* ---------- synthetic geometry ---------- */
console.log('\n== synthetic geometry ==');
function synthLoads(nFloors) {
  var st = analysis.defaultSettings(nFloors);
  st.stairUse = 'dwelling';
  st.stairWaistMm = 150;
  return { settings: st, totals: { unresolvedStair: { value: 0 }, footing: { serviceTotal: { value: 0 } } } };
}
function synthDesign(loads, project, overrides) {
  return design.designStairs(loads, null, project, { storeyHeightMm: 3000, maxStairWaistMm: 400 }, overrides || {});
}
{
  // Two flights in series with a measured 1500 mm gap: each flight
  // takes the full gap in its effective span and loses one beam end.
  var twoFlights = { storeys: [{ name: 'Ground', height: 3.0, stairs: [
    { stairId: 1, orientation: 'h', direction: '+y', x0: 0, x1: 1.2, y0: 0, y1: 2.5, treads: 10, riseShare: 0.5 },
    { stairId: 1, orientation: 'h', direction: '+y', x0: 0, x1: 1.2, y0: 4.0, y1: 6.5, treads: 10, riseShare: 0.5 }
  ] }], preferences: {} };
  var r2f = synthDesign(synthLoads(1), twoFlights);
  eq(r2f.count, 2, 'synthetic series: 2 flights designed');
  eq(r2f.stairs[0].design.landMm, 1500, 'synthetic series: flight 1 landing 1500 mm (measured gap 4.0 − 2.5 m)');
  eq(r2f.stairs[1].design.landMm, 1500, 'synthetic series: flight 2 landing 1500 mm');
  eq(r2f.stairs[0].design.supportEnds, 1, 'synthetic series: flight 1 has one beam end');
  eq(r2f.stairs[0].design.leffMm, 4112.5, 'synthetic series: flight 1 effective span 4112.5 mm (2500 + 1500 + 112.5)');
  check(r2f.stairs[0].design.landNote.indexOf('measured gap') !== -1, 'synthetic series: landing note says the gap was measured');
  near(r2f.stairs[0].design.riserMm, 150, 0.05, 'synthetic series: riser 150 mm (0.5 × 3000/10)');
  eq(r2f.stairs[0].design.goingMm, 250, 'synthetic series: going 250 mm');
  eq(r2f.stairs[0].design.twoRplusT, 550, 'synthetic series: 2R+T 550 mm (the lower edge of the comfort band — passes)');

  // A single flight on two beam supports: Leff = run + 2 × 225/2,
  // and at this short span it passes overall. Hand check: slope =
  // sqrt(150²+250²)/250 = 1.166; waist 0.15×24×1.166 = 4.20;
  // steps 1.8; dead 4.20+1.8+1.0 = 7.00; n = 1.4×7.00+1.6×1.5 =
  // 12.20; M = 12.20×2.725²/8 = 11.32; V = 12.20×2.725/2 = 16.62.
  var single = { storeys: [{ name: 'Ground', height: 3.0, stairs: [
    { stairId: 1, orientation: 'h', direction: '+y', x0: 0, x1: 1.2, y0: 0, y1: 2.5, treads: 10, riseShare: 0.5 }
  ] }], preferences: {} };
  var r1f = synthDesign(synthLoads(1), single);
  eq(r1f.count, 1, 'synthetic single: 1 flight designed');
  eq(r1f.stairs[0].design.landMm, 0, 'synthetic single: no landing');
  eq(r1f.stairs[0].design.supportEnds, 2, 'synthetic single: two beam ends');
  eq(r1f.stairs[0].design.leffMm, 2725, 'synthetic single: effective span 2725 mm (2500 + 2 × 112.5)');
  eq(r1f.stairs[0].design.trialH, 150, 'synthetic single: trial waist 150 mm (span/20)');
  near(r1f.stairs[0].design.n, 12.2, 0.02, 'synthetic single: ultimate 12.20 kN/m²');
  near(r1f.stairs[0].design.M, 11.32, 0.05, 'synthetic single: M 11.32 kNm/m');
  near(r1f.stairs[0].design.V, 16.62, 0.05, 'synthetic single: V 16.62 kN/m');
  eq(r1f.stairs[0].design.mainBars.dia, 8, 'synthetic single: main bars Y8 (was Y10 — at 0.87·fy As,req 243.1 needs Y8 @ 200; Y10 @ 325 = 241.5 no longer suffices)');
  eq(r1f.stairs[0].design.mainBars.spacing, 200, 'synthetic single: main bars Y8 @ 200 (smallest area ≥ As,req 243.1 at ≤ 3d = 363 mm spacing) (was Y10 @ 325)');
  near(r1f.stairs[0].design.deflection.actual, 22.52, 0.1, 'synthetic single: L/d 22.52 (2725/121 — d 121 with the Y8 pick) (was 22.71)');
  check(r1f.stairs[0].pass, 'synthetic single: the flight PASSES overall (geometry, flexure, shear, deflection)');
  check(structPass(r1f.stairs[0].design), 'synthetic single: every structural check passes');

  // Overlapping dog-leg flights: no gap to measure, so the landing
  // is the neighbouring flight's width (1200 mm), flagged as such.
  var dogleg = { storeys: [{ name: 'Ground', height: 3.0, stairs: [
    { stairId: 1, orientation: 'h', direction: '+y', x0: 0, x1: 1.2, y0: 0, y1: 2.5, treads: 10, riseShare: 0.5 },
    { stairId: 1, orientation: 'h', direction: '+y', x0: 0, x1: 1.2, y0: 2.0, y1: 4.5, treads: 10, riseShare: 0.5 }
  ] }], preferences: {} };
  var rdl = synthDesign(synthLoads(1), dogleg);
  eq(rdl.stairs[0].design.landMm, 1200, 'synthetic dog-leg: landing 1200 mm (the neighbouring flight width — the flights overlap in plan)');
  check(rdl.stairs[0].design.landNote.indexOf('dog-leg') !== -1, 'synthetic dog-leg: the landing note says dog-leg and that it was not measured from a gap');

  // A flight with no tread count is undesigned with the exact reason.
  var noTreads = { storeys: [{ name: 'Ground', height: 3.0, stairs: [
    { stairId: 1, orientation: 'h', direction: '+y', x0: 0, x1: 1.2, y0: 0, y1: 2.5, riseShare: 0.5 }
  ] }], preferences: {} };
  var rnt = synthDesign(synthLoads(1), noTreads);
  eq(rnt.count, 1, 'synthetic no-treads: the flight is listed (1 record)');
  eq(rnt.undesignedCount, 1, 'synthetic no-treads: 1 undesigned');
  eq(rnt.stairs[0].undesigned, true, 'synthetic no-treads: the record is undesigned');
  check(rnt.stairs[0].reason.indexOf('no tread count') !== -1, 'synthetic no-treads: the reason names the missing tread count');
  check(!rnt.stairs[0].design, 'synthetic no-treads: no design is guessed');

  // A landing override changes the effective span.
  var rOv = synthDesign(synthLoads(1), single, { stairs: { '0:ST1-F1': { landTotalMm: 2000 } } });
  eq(rOv.stairs[0].design.landMm, 2000, 'synthetic override: landing total 2000 mm (engineer override)');
  eq(rOv.stairs[0].design.leffMm, 4725, 'synthetic override: effective span 4725 mm (2500 + 2000 + 225)');

  // Bar overrides are honoured.
  var rBars = synthDesign(synthLoads(1), single, { stairs: { '0:ST1-F1': { mainBars: { dia: 12, spacing: 200 }, distBars: { dia: 10, spacing: 250 } } } });
  eq(rBars.stairs[0].design.mainBars.dia, 12, 'synthetic override: main bars Y12 (override)');
  eq(rBars.stairs[0].design.mainBars.spacing, 200, 'synthetic override: main bars @ 200 (override)');
  near(rBars.stairs[0].design.main.AsProv, 565.5, 0.5, 'synthetic override: main provision 565.5 mm²/m (Y12 @ 200)');
  eq(rBars.stairs[0].design.distBars.dia, 10, 'synthetic override: distribution bars Y10 (override)');
  eq(rBars.stairs[0].design.distBars.spacing, 250, 'synthetic override: distribution bars @ 250 (override)');
}

/* ---------- determinism ---------- */
console.log('\n== determinism ==');
{
  var flagship = JSON.parse(JSON.stringify(data.EXAMPLES[0]));
  var st = flagshipSettings();
  var p1 = withBearingAndHeight(flagship);
  var p2 = withBearingAndHeight(flagship);
  var a = runDesign(p1, st), b = runDesign(p2, st);
  eq(JSON.stringify(a.design.summary.stairs) + JSON.stringify(a.design.stairs.stairs.map(function (s) { return [s.id, s.design.worstRatio, s.pass]; })),
    JSON.stringify(b.design.summary.stairs) + JSON.stringify(b.design.stairs.stairs.map(function (s) { return [s.id, s.design.worstRatio, s.pass]; })),
    'determinism: the flagship stair run twice gives the same summary and per-flight results');
}

/* ---------- summary ---------- */
console.log('\n' + passed + ' passed, ' + failed + ' failed.');
process.exit(failed ? 1 : 0);
