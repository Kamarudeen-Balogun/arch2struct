#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-design.mjs
 *
 * Node harness (no DOM — js/design.js is pure). Verifies Phase B
 * (beams + columns, spec §5.1/§5.2) against:
 *   - SEVEN hand calculations worked independently in the comments below
 *     and asserted exactly (singly + doubly reinforced sections, shear
 *     vc + links, deflection, 2-span and 3-span substitute-frame
 *     solutions, Table 3.5 coefficients, a short column and a slender
 *     column);
 *   - the flagship (91 beam spans, 74 column segments): every beam
 *     and column gets a full design, pass/fail counts are recorded
 *     per floor, and the worst members are named. (H8, 1 Jan 2027:
 *     the six hand-built samples this also ran over are deleted —
 *     the flagship is the only example left.)
 *   - the transfer beams: one per unresolved transfer, designed and
 *     resolved into the footing totals; the Loads headline count moves.
 *   - Fix-it: a fix is applied, the design re-runs, the new result is
 *     shown — and an accepted member is recorded, not passed.
 *   - Phase C prerequisites (added 2026-12-31): the beam-override
 *     floor leak is fixed — overrides are keyed floorIndex:beamId, a
 *     bare beam-id key is DROPPED on load (never silently kept), and
 *     the B17 probe case proves floor 0's fix leaves floors 1 and 2
 *     untouched; and the degenerate worstRatio when no bars fit is
 *     the 99 sentinel ("no bars fit"), not the minimum-steel area in
 *     mm² (deepening used to make it RISE, 131.6 -> 146.3). The
 *     accept test below uses the floor-qualified key for that reason.
 *
 * How to run:
 *   node test/verify-design.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults): same as
 * verify-analysis.mjs — flagship ground parking-F, upper dwelling,
 * shared stair, roof dead build-up 4.6 kN/m2; samples dwelling
 * throughout, roof dead 4.6.
 *
 * HAND CALCULATION 1 — singly reinforced section (BS 8110 3.4.4)
 *   M = 93.75 kNm, b = 225, h = 450, fcu 30, fy 460, cover 25, link R8.
 *   d = 450 − 25 − 8 − 8 = 409 mm (Y16 tension bars).
 *   K = 93.75e6 / (30 × 225 × 409²) = 93.75e6 / 1.1291e9 = 0.0830 < 0.156
 *     -> singly reinforced.
 *   z = 409 × (0.5 + √(0.25 − 0.0830/0.9)) = 409 × (0.5 + √0.1578)
 *     = 409 × 0.8972 = 367.0 mm (≤ 0.95d = 388.6).
 *   As = 93.75e6 / (0.87 × 460 × 367.0) = 93.75e6 / 146,873 = 638.4 mm². (0.87·fy, Amendment 3 — owner decision 1 Jan 2027; was 584.6 mm² at 0.95·fy.)
 *   Minimum steel 0.13% × 225 × 450 = 131.6 mm² — As governs.
 *   Provide 4Y16 = 804.4 mm² (4×16 + 3×25 = 139 ≤ 225 − 50 − 16 = 159) — 3Y16 = 603.3 mm² no longer suffices.
 *
 * HAND CALCULATION 2 — doubly reinforced section (BS 8110 3.4.4.4)
 *   M = 258.5 kNm, b = 300, h = 450, fcu 30, fy 460, cover 25, link R8.
 *   First pass with Y16 bars: d = 409 mm; K = 0.172 > 0.156 -> doubly
 *   reinforced; As ≈ 1,838 mm² -> 4Y25. The design then re-runs with
 *   the chosen Y25 bars, so the reported effective depth is
 *   d = 450 − 25 − 8 − 12.5 = 404.5 mm:
 *   K = 258.5e6 / (30 × 300 × 404.5²) = 0.1756 > 0.156.
 *   z = 404.5 × (0.5 + √(0.25 − 0.156/0.9)) = 404.5 × 0.7769 = 314.25 mm.
 *   Mu = 0.156 × 30 × 300 × 404.5² = 229.72 kNm.
 *   As' = (258.5 − 229.72)e6 / (0.87 × 460 × (404.5 − 39)) = 28.78e6 / 146,273
 *       = 196.7 mm²; minimum compression steel 0.2% × 300 × 450 = 270 mm²
 *       governs the bars: 3Y12 = 339.3 mm², d' = 25 + 8 + 6 = 39 mm.
 *   As = 229.72e6 / (0.87 × 460 × 314.25) + 196.7 = 1,826.7 + 196.7
 *      = 2,023.4 mm². Provide 5Y25 = 2,454.5 mm²
 *      (5×25 + 4×25 = 225 ≤ 300 − 50 − 16 = 234) — 4Y25 = 1,963.6 mm² no longer suffices.
 *   x = (404.5 − 314.25)/0.45 = 200.6 mm; d'/x = 39/200.6 = 0.194 ≤ 0.37
 *     -> the compression steel yields, the 0.87·fy stress stands.
 *
 * HAND CALCULATION 3 — shear (BS 8110 Table 3.8 + Table 3.7)
 *   Section of HC1, As = 804.4 mm² (4Y16), V = 75 kN.
 *   100As/bd = 100 × 804.4 / (225 × 409) = 0.874.
 *   vc = (0.79/1.25) × 0.874^(1/3) × (400/409)^(1/4) × (30/25)^(1/3)
 *      = 0.632 × 0.9561 × 0.9944 × 1.0627 = 0.639 N/mm².
 *   v = 75,000 / (225 × 409) = 0.815 N/mm². vc + 0.4 = 0.981 > v
 *     -> nominal links: Asv/sv = 0.4 × 225 / (0.87 × 460) = 0.225 mm²/mm.
 *   R8 2-leg = 100.6 mm² -> sv = 100.6 / 0.225 = 447 mm, capped at
 *   0.75d = 306.8 mm -> R8 @ 300 mm.
 *
 * HAND CALCULATION 4 — deflection (BS 8110 Tables 3.9–3.11, 1997)
 *   Section of HC1, simply supported, L = 5,000 mm, M = 93.75 kNm.
 *   fs = 2 × 460 × 638.4 / (3 × 804.4) = 243.4 N/mm².
 *   M/bd² = 93.75e6 / (225 × 409²) = 2.491 N/mm².
 *   MF tension = 0.55 + (477 − 243.4) / (120 × (0.9 + 2.491)) = 1.124.
 *   MF compression = 1.0 (no compression steel).
 *   Allowable L/d = 20 × 1.124 = 22.48; actual L/d = 5,000/409 = 12.22.
 *
 * HAND CALCULATION 5 — substitute frame, 2 equal spans (slope-deflection)
 *   Two spans × 5.0 m, w(ult) = 20 kN/m on both, pinned outer ends.
 *   All-loaded case: interior support moment = −wL²/8 = −62.5 kNm;
 *   midspan sagging = 31.25 kNm; outer reaction 37.5 kN; interior
 *   reaction 125 kN (62.5 kN from each span).
 *   The GOVERNING sagging moment and outer shear come from the alternate
 *   pattern case (one span at 1.4Gk+1.6Qk, the other at 1.0Gk): the
 *   interior moment drops to −53.57 kNm, so the loaded span's sagging
 *   moment peaks off-centre at 38.58 kNm (M(x) = 39.29x − 10x², max at
 *   x = 1.964 m) and its outer reaction rises to 39.29 kN.
 *   (w(ult) = 20 is entered as g = 20/1.4 = 14.286 kN/m characteristic,
 *   q = 0, so the solver's 1.4Gk combination gives 20 kN/m.)
 *
 * HAND CALCULATION 6 — substitute frame, 3 equal spans
 *   Three spans × 5.0 m, w(ult) = 20 kN/m on all spans, pinned ends.
 *   All-loaded case: interior support moments = −0.1 × wL² = −50 kNm
 *   each; outer reactions = 0.4 × wL = 40 kN; first interior reactions
 *   = 1.1 × wL = 110 kN (60 kN from the end span, 50 kN from the
 *   middle span). End-span midspan = wL²/8 − 50/2 = 37.5 kNm;
 *   middle-span midspan = 62.5 − 50 = 12.5 kNm.
 *   The GOVERNING sagging moments and outer shear come from the
 *   alternate pattern cases: end-span sagging peaks at 42.90 kNm and
 *   the outer reaction rises to 41.43 kN (odd spans loaded: the far
 *   interior moment drops to −42.86 kNm, M(x) = 41.43x − 10x², max at
 *   x = 2.072 m); middle-span sagging peaks at 19.64 kNm (even span
 *   loaded: end moments −42.86 kNm, M(x) = −42.86 + 50x − 10x², max
 *   at midspan).
 *
 * HAND CALCULATION 7 — Table 3.5 coefficients (BS 8110 cl. 3.4.3)
 *   Three spans × 5.0 m, F = w × L = 20 × 5 = 100 kN per span.
 *   End-span sagging 0.09 × F × L = 45 kNm; first interior support
 *   −0.11 × F × L = −55 kNm (both interior supports of a 3-span beam
 *   are "first interior" supports — each sits next to an end span);
 *   interior-span sagging 0.07 × F × L = 35 kNm.
 *   The −0.08 × F × L "interior support" value applies only to a
 *   support between two interior spans (4+ spans): for four spans the
 *   middle support is −0.08 × 100 × 5 = −40 kNm.
 *   Shears: outer 0.45F = 45 kN; first interior 0.60F = 60 kN;
 *   interior 0.55F = 55 kN.
 *
 * HAND CALCULATION 8 — short braced column (BS 8110 3.8.1–3.8.4)
 *   225×225, storey height 3.0 m, beam depth 450 mm, ends 1/1 braced.
 *   lo = 3,000 − 450 = 2,550 mm; le = 0.75 × 2,550 = 1,912.5 mm;
 *   le/h = 8.5 < 15 -> short. N = 600 kN (ultimate, reduced);
 *   end moments 6 kNm (bottom) and 12 kNm (top).
 *   emin = 0.05 × 225 = 11.25 mm; emin·N = 6.75 kNm.
 *   Mi = 0.4 × 6 + 0.6 × 12 = 9.6 kNm (≥ 0.4 × 12 = 4.8).
 *   Design moment = max(12, 9.6, 6, 6.75) = 12 kNm.
 *   Minimum steel 0.4% × 225 × 225 = 202.5 mm² -> 4Y12 = 452.4 mm².
 *
 * HAND CALCULATION 9 — slender braced column (BS 8110 3.8.3)
 *   Same section and moments as HC8, storey height 6.0 m.
 *   lo = 6,000 − 450 = 5,550 mm; le = 0.75 × 5,550 = 4,162.5 mm;
 *   le/h = 18.5 ≥ 15 -> slender on BOTH axes (square section).
 *   βa = (1/2000) × 18.5² = 0.1711.
 *   The additional moment is computed on every slender axis (the letter
 *   of 3.8.3 — Madd depends on slenderness and load, not on the applied
 *   moment), so the y-axis also gets Madd even though it has no applied
 *   moment, and the biaxial combination (3.8.4.5) then applies:
 *   With 4Y12 (452.4 mm²): Nuz = 864,488 N; Nbal = 310,500 N;
 *     K = (864,488 − 600,000)/(864,488 − 310,500) = 0.477;
 *     au = 0.1711 × 0.477 × 225 = 18.38 mm; Madd = 11.03 kNm.
 *     Mx = max(12, 9.6 + 11.03, 6 + 5.51) = 20.63 kNm;
 *     My = max(0, 0 + 11.03, 0 + 5.51) = 11.03 kNm.
 *     β = 1 − 600,000/(6 × 225 × 225 × 30) = 0.934;
 *     M' = 20.63 + 0.934 × 11.03 = 30.93 kNm — but 4Y12 carries only
 *     21.2 kNm at N = 600 kN (interaction curve), so 4Y12 FAILS.
 *   With 4Y20 (1,256.8 mm²): Nuz = 1,186,409 N;
 *     K = (1,186,409 − 600,000)/(1,186,409 − 310,500) = 0.669;
 *     au = 0.1711 × 0.669 × 225 = 25.77 mm; Madd = 15.46 kNm.
 *     Mx = max(12, 9.6 + 15.46, 6 + 7.73) = 25.06 kNm;
 *     My = 15.46 kNm; M' = 25.06 + 0.934 × 15.46 = 39.49 kNm.
 *     4Y20 carries 40.8 kNm at N = 600 kN -> PASSES with 4Y20.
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

const failures = [];
let passes = 0;
function check(cond, msg) {
  if (cond) { passes++; console.log('  PASS  ' + msg); }
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual) + ')');
}
function approx(actual, expected, tol, msg) {
  check(Math.abs(actual - expected) <= tol, msg + ' (expected ' + expected + ' ± ' + tol + ', got ' + actual + ')');
}

/* ---------- HAND CALCULATION 1: singly reinforced section ---------- */
console.log('\n== HC1: singly reinforced section (3.4.4) ==');
{
  var s = design.designFlexure(93.75, 225, 450, 30, 460, 25, 8);
  approx(s.K, 0.083, 0.001, 'HC1: K = 0.083');
  check(s.singly, 'HC1: K < 0.156 -> singly reinforced');
  approx(s.z, 367.0, 1.0, 'HC1: z = 367.0 mm');
  approx(s.AsReq, 638.4, 2.0, 'HC1: As,req = 638.4 mm² (0.87·fy)');
  eq(s.bars && s.bars.count, 4, 'HC1: 4 bars (3Y16 no longer suffices)');
  eq(s.bars && s.bars.dia, 16, 'HC1: Y16 bars');
  approx(s.AsProv, 804.4, 1.0, 'HC1: As,prov = 804.4 mm² (4Y16)');
  approx(s.flexureRatio, 638.4 / 804.4, 0.01, 'HC1: flexure ratio As,req/As,prov');
  approx(s.minSteel, 131.6, 0.5, 'HC1: As,min = 131.6 mm² (Table 3.25)');
  check(s.steps.every(function (st) { return analysis.isTraced(st); }), 'HC1: every step is a traced value (formula + substituted values + clause)');
}

/* ---------- HAND CALCULATION 2: doubly reinforced section ---------- */
console.log('\n== HC2: doubly reinforced section (3.4.4.4) ==');
{
  var s = design.designFlexure(258.5, 300, 450, 30, 460, 25, 8);
  approx(s.K, 0.176, 0.002, 'HC2: K = 0.176 (d = 404.5 mm with the chosen Y25 bars)');
  check(!s.singly, 'HC2: K > 0.156 -> doubly reinforced');
  approx(s.z, 314.25, 1.0, 'HC2: z = 314.25 mm (0.775d at the K\' limit)');
  approx(s.AsCompReq, 196.7, 3.0, 'HC2: As\',req = 196.7 mm² (0.87·fy)');
  eq(s.compBars && s.compBars.count, 3, 'HC2: 3 compression bars (0.2% minimum governs the bars)');
  eq(s.compBars && s.compBars.dia, 12, 'HC2: Y12 compression bars');
  approx(s.AsReq, 2023.4, 5.0, 'HC2: As,req = 2,023.4 mm² (0.87·fy)');
  eq(s.bars && s.bars.count, 5, 'HC2: 5 tension bars (4Y25 no longer suffices)');
  eq(s.bars && s.bars.dia, 25, 'HC2: Y25 tension bars');
  check(s.compYields === true, 'HC2: compression steel yields (d\'/x = 0.192 ≤ 0.37)');
}

/* ---------- HAND CALCULATION 3: shear ---------- */
console.log('\n== HC3: shear vc + links (Tables 3.8 / 3.7) ==');
{
  var vc = design.shearVc(804.4, 225, 409, 30); // HC1's new 4Y16 As,prov
  approx(vc.vc, 0.639, 0.005, 'HC3: vc = 0.639 N/mm² (100As/bd now 0.874)');
  approx(vc.ratio, 0.874, 0.005, 'HC3: 100As/bd = 0.874%');
  var links = design.designLinks(75, 225, 409, vc.vc, 460, null, 8, 30);
  approx(links.v, 0.815, 0.005, 'HC3: v = 0.815 N/mm²');
  check(!links.nominal, 'HC3: v ≤ vc + 0.4 -> nominal links (not designed)');
  eq(links.linkDia, 8, 'HC3: R8 links');
  eq(links.spacing, 300, 'HC3: R8 @ 300 mm (capped at 0.75d)');
  check(links.ratio <= 1, 'HC3: shear ratio ≤ 1 (passes)');
  var links2 = design.designLinks(150, 225, 409, vc.vc, 460, null, 8, 30);
  check(links2.nominal, 'HC3: V = 150 kN -> designed links (v > vc + 0.4)');
  check(links2.spacing < 300, 'HC3: designed links are closer than nominal');
}

/* ---------- HAND CALCULATION 4: deflection ---------- */
console.log('\n== HC4: deflection (Tables 3.9–3.11) ==');
{
  var d = design.deflectionCheck(5000, 409, 225, 93.75, 638.4, 804.4, 0, 'simply-supported');
  approx(d.fs, 243.4, 1.0, 'HC4: fs = 243.4 N/mm² (0.87·fy steel)');
  approx(d.mfTension, 1.124, 0.01, 'HC4: tension modification factor = 1.124');
  approx(d.allowable, 22.48, 0.1, 'HC4: allowable L/d = 22.48');
  approx(d.actual, 12.22, 0.05, 'HC4: actual L/d = 12.22');
  check(d.ratio <= 1, 'HC4: deflection passes (ratio ' + d.ratio + ')');
  var d2 = design.deflectionCheck(7000, 409, 225, 93.75, 638.4, 804.4, 0, 'simply-supported');
  check(d2.ratio <= 1, 'HC4: L = 7.0 m still passes at this steel');
}

/* ---------- HAND CALCULATION 5: substitute frame, 2 spans ---------- */
console.log('\n== HC5: substitute frame, 2 equal spans ==');
{
  var g = 20 / 1.4; // characteristic dead so 1.4Gk = 20 kN/m ultimate
  var res = design.solveContinuousBeam([
    { L: 5, g: g, q: 0, points: [] },
    { L: 5, g: g, q: 0, points: [] }
  ]);
  var gov = res.governing;
  approx(gov.supportMoments[1], -62.5, 0.1, 'HC5: interior support moment −62.5 kNm (all-loaded case)');
  approx(gov.spanMoments[0].mid, 38.58, 0.1, 'HC5: span 1 governing sagging 38.58 kNm (alternate pattern case)');
  approx(gov.spanMoments[1].mid, 38.58, 0.1, 'HC5: span 2 governing sagging 38.58 kNm (alternate pattern case)');
  approx(gov.shears[0].left, 39.29, 0.1, 'HC5: governing outer shear 39.29 kN (alternate pattern case)');
  approx(gov.shears[0].right, 62.5, 0.1, 'HC5: interior shear 62.5 kN (all-loaded case)');
  eq(gov.supportMoments[0], 0, 'HC5: outer support moment 0 (pinned)');
  eq(gov.supportMoments[2], 0, 'HC5: outer support moment 0 (pinned)');
  check(res.cases.length === 3, 'HC5: three pattern cases (all / odd / even)');
}

/* ---------- HAND CALCULATION 6: substitute frame, 3 spans ---------- */
console.log('\n== HC6: substitute frame, 3 equal spans ==');
{
  var g = 20 / 1.4;
  var res = design.solveContinuousBeam([
    { L: 5, g: g, q: 0, points: [] },
    { L: 5, g: g, q: 0, points: [] },
    { L: 5, g: g, q: 0, points: [] }
  ]);
  var gov = res.governing;
  approx(gov.supportMoments[1], -50, 0.1, 'HC6: first interior support −50 kNm (all-loaded case)');
  approx(gov.supportMoments[2], -50, 0.1, 'HC6: second interior support −50 kNm (all-loaded case)');
  approx(gov.shears[0].left, 41.43, 0.1, 'HC6: governing outer reaction 41.43 kN (alternate pattern case)');
  approx(gov.shears[0].right, 60, 0.1, 'HC6: first interior reaction from span 1 = 60 kN (total 110 kN with span 2)');
  approx(gov.shears[1].left, 50, 0.1, 'HC6: span 2 left shear 50 kN');
  approx(gov.spanMoments[0].mid, 42.90, 0.1, 'HC6: end-span governing sagging 42.90 kNm (alternate pattern case)');
  approx(gov.spanMoments[1].mid, 19.64, 0.1, 'HC6: middle-span governing sagging 19.64 kNm (alternate pattern case)');
}

/* ---------- HAND CALCULATION 7: Table 3.5 coefficients ---------- */
console.log('\n== HC7: Table 3.5 coefficients ==');
{
  var g = 20 / 1.4;
  var spans = [
    { L: 5, g: g, q: 0, points: [] },
    { L: 5, g: g, q: 0, points: [] },
    { L: 5, g: g, q: 0, points: [] }
  ];
  var c = design.coefficientsApply(spans);
  check(c.applies, 'HC7: coefficients apply (3 equal spans, Qk ≤ Gk, no point loads)');
  var m = design.coefficientMoments(spans);
  approx(m.spanMoments[0].mid, 45, 0.1, 'HC7: end-span sagging 45 kNm (0.09FL)');
  approx(m.supportMoments[1], -55, 0.1, 'HC7: first interior support −55 kNm (−0.11FL)');
  approx(m.spanMoments[1].mid, 35, 0.1, 'HC7: interior-span sagging 35 kNm (0.07FL)');
  approx(m.supportMoments[2], -55, 0.1, 'HC7: second interior support of a 3-span beam is also a first interior support (−0.11FL, not −0.08FL)');
  var m4 = design.coefficientMoments([
    { L: 5, g: g, q: 0, points: [] },
    { L: 5, g: g, q: 0, points: [] },
    { L: 5, g: g, q: 0, points: [] },
    { L: 5, g: g, q: 0, points: [] }
  ]);
  approx(m4.supportMoments[2], -40, 0.1, 'HC7: middle support of a 4-span beam is an interior support (−0.08FL = −40 kNm)');
  approx(m4.supportMoments[1], -55, 0.1, 'HC7: 4-span beam first interior support −55 kNm (−0.11FL)');
  approx(m.shears[0].left, 45, 0.1, 'HC7: outer shear 45 kN (0.45F)');
  approx(m.shears[0].right, 60, 0.1, 'HC7: first interior shear 60 kN (0.60F)');
  approx(m.shears[1].left, 55, 0.1, 'HC7: interior shear 55 kN (0.55F)');
  var c2 = design.coefficientsApply([
    { L: 5, g: 10, q: 0, points: [] },
    { L: 6, g: 10, q: 0, points: [] },
    { L: 5, g: 10, q: 0, points: [] }
  ]);
  check(!c2.applies && c2.reasons.some(function (r) { return r.indexOf('15%') !== -1; }), 'HC7: spans differing > 15% -> coefficients do NOT apply (substitute frame instead)');
  var c3 = design.coefficientsApply([
    { L: 5, g: 5, q: 10, points: [] },
    { L: 5, g: 5, q: 10, points: [] },
    { L: 5, g: 5, q: 10, points: [] }
  ]);
  check(!c3.applies && c3.reasons.some(function (r) { return r.indexOf('exceeds dead') !== -1; }), 'HC7: Qk > Gk -> coefficients do NOT apply');
  var c4 = design.coefficientsApply([
    { L: 5, g: 14.286, q: 0, points: [{ a: 2.5, dead: 50, imp: 0 }] },
    { L: 5, g: 14.286, q: 0, points: [] },
    { L: 5, g: 14.286, q: 0, points: [] }
  ]);
  check(!c4.applies && c4.reasons.some(function (r) { return r.indexOf('point load') !== -1; }), 'HC7: significant point load -> coefficients do NOT apply');
}

/* ---------- HAND CALCULATION 8: short braced column ---------- */
console.log('\n== HC8: short braced column ==');
{
  var seg = { floorIndex: 0, colId: 'C1', x: 0, y: 0, N_kN: 600, N_unred_kN: 600,
    storeyHeightMm: 3000, beamDepthMm: 450, bMm: 225, hMm: 225,
    endConds: { x: [1, 1], y: [1, 1] } };
  var col = design.designColumn(seg,
    { x: { bottom: 6, top: 12 }, y: { bottom: 0, top: 0 } },
    { fcu: 30, fy: 460, coverMm: 25, linkDiaMm: 8, braced: true }, null);
  check(!col.perAxis.x.slender, 'HC8: le/h = 8.5 < 15 -> short');
  approx(col.perAxis.x.leMm, 1912.5, 1, 'HC8: le = 1,912.5 mm (β = 0.75, ends 1/1)');
  approx(col.designM.x, 12, 0.1, 'HC8: design moment = 12 kNm');
  eq(col.bars.count, 4, 'HC8: 4 bars (minimum steel governs)');
  eq(col.bars.dia, 12, 'HC8: Y12 bars');
  check(col.pass, 'HC8: column passes');
  check(col.checks.every(function (c) { return c.result === 'pass'; }), 'HC8: every check passes');
  eq(col.linkSpacing, 125, 'HC8: link spacing 125 mm (12 × 12 mm = 144 mm, rounded down to 25 mm steps, ≤ 225 mm)');
}

/* ---------- HAND CALCULATION 9: slender braced column ---------- */
console.log('\n== HC9: slender braced column ==');
{
  var seg = { floorIndex: 0, colId: 'C1', x: 0, y: 0, N_kN: 600, N_unred_kN: 600,
    storeyHeightMm: 6000, beamDepthMm: 450, bMm: 225, hMm: 225,
    endConds: { x: [1, 1], y: [1, 1] } };
  var col = design.designColumn(seg,
    { x: { bottom: 6, top: 12 }, y: { bottom: 0, top: 0 } },
    { fcu: 30, fy: 460, coverMm: 25, linkDiaMm: 8, braced: true }, null);
  check(col.perAxis.x.slender, 'HC9: le/h = 18.5 ≥ 15 -> slender');
  approx(col.perAxis.x.betaA, 0.171, 0.002, 'HC9: βa = 0.171');
  approx(col.perAxis.x.Madd, 15.46, 0.5, 'HC9: Madd = 15.46 kNm (with the chosen 4Y20 steel, K = 0.669)');
  approx(col.designM.x, 39.49, 0.5, 'HC9: biaxial design moment M\' = 39.49 kNm');
  eq(col.bars.count, 4, 'HC9: 4 bars');
  eq(col.bars.dia, 20, 'HC9: Y20 bars (4Y12 fails: M\' = 30.93 kNm > 21.2 kNm capacity)');
  check(col.pass, 'HC9: slender column passes with 4Y20 (capacity 40.8 kNm at N = 600 kN)');
}

/* ---------- shared helpers for the project runs ---------- */
const prefs = data.defaultPrefs();
function runDesign(project, settings) {
  var lays = project.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var loads = analysis.computeLoads(project, cont, settings, prefs);
  var res = design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
function summarize(name, run) {
  var s = run.design.summary;
  console.log('  ' + name + ': beams ' + s.beamsPass + '/' + s.beams + ' pass, columns ' + s.columnsPass + '/' + s.columns + ' pass, transfer ' + s.transferPass + '/' + s.transferBeams + ' pass (' + s.transferNoGeometry + ' no-geometry), resolved ' + s.resolvedCount + ', unresolved ' + s.unresolvedCount);
  s.perFloor.forEach(function (pf) {
    console.log('    floor ' + pf.floorIndex + ': beams ' + pf.beamsPass + '/' + pf.beams + ', columns ' + pf.columnsPass + '/' + pf.columns);
  });
  s.worstBeams.slice(0, 3).forEach(function (w) {
    console.log('    worst beam ' + w.id + ' (floor ' + w.floorIndex + ', ratio ' + w.ratio + '): ' + (w.reasons.join('; ') || 'passes'));
  });
  s.worstColumns.slice(0, 3).forEach(function (w) {
    console.log('    worst column ' + w.id + ' (floor ' + w.floorIndex + ', ratio ' + w.ratio + '): ' + (w.reasons.join('; ') || 'passes'));
  });
  return s;
}
function walkDesignTraced(run, label) {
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
  run.design.beams.forEach(function (b) { walk(b.design, 'beam ' + b.id); });
  run.design.columns.forEach(function (c) { walk(c.design, 'column ' + c.id); });
  check(bad.length === 0, label + ': every design step is traced' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
}

/* ---------- flagship FIRST ---------- */
console.log('\n== flagship: 2-Storey Apartment Block with Ground-Floor Parking ==');
const flagship = data.EXAMPLES[0];
const flagSettings = analysis.defaultSettings(3);
flagSettings.floorUses = ['parking-F', 'dwelling', 'dwelling'];
flagSettings.stairUse = 'shared-stair';
flagSettings.roof = { deadBuildUp: 4.6, access: false };
var flagRun = runDesign(flagship, flagSettings);
var flagSum = summarize('flagship', flagRun);
eq(flagSum.beams, 91, 'flagship: 91 beam spans designed');
eq(flagSum.columns, 74, 'flagship: 74 column segments designed');
eq(flagSum.transferBeams, 19, 'flagship: 19 transfer beams (one per unresolved transfer)');
check(flagSum.transferPass + flagSum.transferFail + flagSum.transferNoGeometry === 19, 'flagship: every transfer beam has a status');
check(flagSum.resolvedCount + flagSum.unresolvedCount === 19, 'flagship: resolved + unresolved = 19 transfer loads');
// The honest flagship outcome: NO transfer beam geometry exists. The 19
// first-floor columns sit 0.6–1.8 m off every ground column line, so no
// axis-aligned beam between two ground columns can pass within the 0.15 m
// bearing tolerance of any of them. All 19 records are no-geometry, nothing
// resolves, and the footing totals are unchanged — the 4,874.5 kN stays
// excluded, and the fix is a column below on its own footing (Phase D).
// The transfer-beam machinery is proven by the synthetic test below.
eq(flagSum.transferNoGeometry, 19, 'flagship: all 19 transfer beams are no-geometry (no beam can bear the columns)');
eq(flagSum.resolvedCount, 0, 'flagship: 0 transfer loads resolved');
eq(flagSum.unresolvedCount, 19, 'flagship: 19 transfer loads unresolved');
var ftBefore = flagRun.loads.totals.footing;
var ftAfter = flagRun.design.resolution.footing;
console.log('  footing before resolution: service ' + ftBefore.serviceTotal.value + ' kN, ultimate reduced ' + ftBefore.ultimateReducedTotal.value + ' kN');
console.log('  footing after resolution:  service ' + ftAfter.serviceTotal.value + ' kN, ultimate reduced ' + ftAfter.ultimateReducedTotal.value + ' kN');
console.log('  unresolved transfer service still excluded: ' + flagRun.design.resolution.unresolvedService + ' kN');
check(Math.abs(ftAfter.serviceTotal.value - ftBefore.serviceTotal.value) < 0.05, 'flagship: footing service total unchanged (nothing resolved)');
check(Math.abs(ftAfter.ultimateReducedTotal.value - ftBefore.ultimateReducedTotal.value) < 0.05, 'flagship: footing ultimate (reduced) total unchanged (nothing resolved)');
eq(flagRun.design.resolution.unresolvedService, 4471.564, 'flagship: all 4,471.564 kN of transfer service stays excluded (was 4,565.989 before the stair-geometry correction; was 4,880.498 before the z=3 slab-level fix — the first-floor load now reaches the footings through the ceiling, so less is stranded on transfer columns)');
check(flagRun.design.transferBeams.every(function (t) { return t.nearestLine >= 0.6 && t.reason.indexOf('column below') !== -1; }), 'flagship: every transfer record names its nearest ground-column line (≥ 0.6 m) and the column-below fix');
walkDesignTraced(flagRun, 'flagship');
// Every beam and column member has a full design with checks.
check(flagRun.design.beams.every(function (b) { return b.design.checks.length >= 5; }), 'flagship: every beam has ≥ 5 checks (flexure, shear, deflection, min/max steel)');
check(flagRun.design.columns.every(function (c) { return c.design.checks.length >= 6; }), 'flagship: every column has ≥ 6 checks (classification, axial, interaction, min/max steel, links)');
check(flagRun.design.beams.every(function (b) { return (b.design.mid && b.design.mid.bars) || (!b.pass && b.design.failReasons.length > 0); }), 'flagship: every beam either has a real bar arrangement or fails with a named problem (no silent bare As)');
check(flagRun.design.columns.every(function (c) { return c.design.bars && c.design.bars.count >= 4; }), 'flagship: every column has a real bar arrangement');
// Determinism: a second fresh run gives the same summary.
var flagRun2 = runDesign(flagship, flagSettings);
eq(JSON.stringify(flagRun2.design.summary), JSON.stringify(flagSum), 'flagship: design is deterministic (second run, same summary)');
// Must-verify flags travel with the result.
check(!flagRun.design.mustVerify.some(function (m) { return m.key === 'linkDia6'; }), 'flagship: link-diameter must-verify is NOT flagged (6 mm verified, Phase H2)');
check(flagRun.design.mustVerify.some(function (m) { return m.key === 'betaA'; }), 'flagship: βa must-verify is flagged');
// ONE project height (31 Dec 2026): a Loads-page storeyHeightM of
// 4.5 m drives column slenderness — lo = 4500 − 450 = 4050 mm —
// while the default (no height entered) stays at 3.0 m (lo 2550).
{
  var st45d = Object.assign({}, flagSettings, { storeyHeightM: 4.5 });
  var run45 = runDesign(flagship, st45d);
  var c45 = run45.design.columns.find(function (c) { return c.floorIndex === 0; });
  eq(c45.design.lo, 4050, '4.5 m: ground column lo = 4050 mm (4500 − 450 beam depth)');
  var c0 = flagRun.design.columns.find(function (c) { return c.floorIndex === 0; });
  eq(c0.design.lo, 2550, 'default: ground column lo = 2550 mm (3000 − 450) when no height entered');
}
check(flagRun.design.windNote.indexOf('gravity-only') !== -1, 'flagship: wind note states column moments are gravity-only');

/* ---------- Fix-it on the flagship ---------- */
console.log('\n== Fix-it: apply a fix, re-run, show the new result ==');
{
  var failing = flagRun.design.beams.filter(function (b) { return !b.pass; });
  console.log('  flagship failing beams: ' + failing.length);
  if (failing.length > 0) {
    var worst = failing[0];
    var proposals = design.fixProposalsFor(worst, flagRun.design.settings);
    check(proposals.some(function (p) { return p.id === 'deepen-50'; }), 'Fix-it: a failing beam offers "Deepen the beam by 50 mm"');
    var applied = design.applyFixToOverrides({}, worst, 'deepen-50', 'B. K. Ayomide', flagRun.design.settings);
    check(applied.applied && applied.applied.indexOf('Depth') === 0, 'Fix-it: applying "deepen-50" records the change (' + applied.applied + ')');
    var project2 = JSON.parse(JSON.stringify(flagship));
    project2.analysis = { designOverrides: applied.overrides, designSettings: flagRun.design.settings };
    var run2 = runDesign(project2, flagSettings);
    var fixed = run2.design.beams.find(function (b) { return b.id === worst.id && b.floorIndex === worst.floorIndex; });
    eq(fixed.design.h, worst.design.h + 50, 'Fix-it: the re-run designs the beam 50 mm deeper');
    eq(fixed.override.by, 'B. K. Ayomide', 'Fix-it: the override records the engineer\'s name');
    console.log('  ' + worst.id + ': was ' + (worst.pass ? 'pass' : 'FAIL') + ' (ratio ' + worst.design.worstRatio + '), after deepen-50: ' + (fixed.pass ? 'pass' : 'FAIL') + ' (ratio ' + fixed.design.worstRatio + ')');
  } else {
    console.log('  (no failing flagship beam to fix — Fix-it exercised on the hall sample below)');
  }
  // Accept-as-is records the engineer, never a pass. The override key is
  // floor-qualified (Phase C floor-leak fix): a bare beam id would change
  // the beam on every floor.
  var anyBeam = flagRun.design.beams[0];
  var acc = design.applyFixToOverrides({}, anyBeam, 'accept', 'B. K. Ayomide', flagRun.design.settings);
  check(acc.overrides.beams[anyBeam.floorIndex + ':' + anyBeam.id].accepted.by === 'B. K. Ayomide', 'Fix-it: "accept" records the engineer\'s name on the member (key ' + anyBeam.floorIndex + ':' + anyBeam.id + ')');
  check(!acc.overrides.beams[anyBeam.id], 'Fix-it: "accept" stores NO bare beam-id key');
}

/* ---------- Phase C prerequisite 1: beam override floor leak ---------- */
// Coordinator probe case: B17 floor 0, deepen-50 + widen-75 + deepen-50,
// re-running after each fix (the UI pattern) -> 550×300 and passing,
// while B17 on floors 1 and 2 stays 450×225 with its original pass
// state. Before the fix the bare-id key changed all three floors.
console.log('\n== Phase C prereq 1: beam override floor leak ==');
{
  var b17f0 = flagRun.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 0; });
  var b17f1 = flagRun.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 1; });
  var b17f2 = flagRun.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 2; });
  check(!!b17f0 && !!b17f1 && !!b17f2, 'B17 exists on all three flagship floors');
  check(b17f0 && b17f0.design.h === 450 && b17f0.design.b === 225, 'B17 floor 0 starts 450×225');
  check(b17f0 && !b17f0.pass, 'B17 floor 0 starts FAILING (ratio ' + (b17f0 && b17f0.design.worstRatio) + ')');
  var f1Pass = b17f1 && b17f1.pass, f1Ratio = b17f1 && b17f1.design.worstRatio;
  var f2Pass = b17f2 && b17f2.pass, f2Ratio = b17f2 && b17f2.design.worstRatio;
  var ovs = {}, cur = b17f0, proj = JSON.parse(JSON.stringify(flagship)), runX = null;
  ['deepen-50', 'widen-75', 'deepen-50'].forEach(function (fixId) {
    var ap = design.applyFixToOverrides(ovs, cur, fixId, 'B. K. Ayomide', flagRun.design.settings);
    ovs = ap.overrides;
    proj.analysis = { designOverrides: ovs, designSettings: flagRun.design.settings };
    runX = runDesign(proj, flagSettings);
    cur = runX.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 0; });
  });
  eq(cur.design.h, 550, 'B17 floor 0 after deepen+widen+deepen: depth 550 mm');
  eq(cur.design.b, 300, 'B17 floor 0 after deepen+widen+deepen: width 300 mm');
  check(cur.pass, 'B17 floor 0 after deepen+widen+deepen: PASSES (ratio ' + cur.design.worstRatio + ')');
  check(Math.abs(cur.design.worstRatio - 0.969) < 0.02, 'B17 floor 0 final ratio ≈ 0.969 (got ' + cur.design.worstRatio + ')');
  var after1 = runX.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 1; });
  var after2 = runX.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 2; });
  eq(after1.design.h, 450, 'B17 floor 1 stays 450 mm deep after the floor-0 fix');
  eq(after1.design.b, 225, 'B17 floor 1 stays 225 mm wide after the floor-0 fix');
  eq(after2.design.h, 450, 'B17 floor 2 stays 450 mm deep after the floor-0 fix');
  eq(after2.design.b, 225, 'B17 floor 2 stays 225 mm wide after the floor-0 fix');
  check(after1.pass === f1Pass && after1.design.worstRatio === f1Ratio, 'B17 floor 1 keeps its original pass state/ratio (' + f1Pass + '/' + f1Ratio + ')');
  check(after2.pass === f2Pass && after2.design.worstRatio === f2Ratio, 'B17 floor 2 keeps its original pass state/ratio (' + f2Pass + '/' + f2Ratio + ')');
  check(Object.keys(ovs.beams).length === 1 && ovs.beams['0:B17'], 'stored beam overrides: only the qualified key 0:B17 (keys: ' + Object.keys(ovs.beams).join(', ') + ')');
  // A legacy bare-id override is dropped on load, never silently kept.
  var norm = design.normalizeBeamOverrides({ beams: { B17: { depthMm: 550 } }, columns: {} });
  eq(norm.dropped.join(','), 'B17', 'normalizeBeamOverrides drops a bare beam-id key and names it');
  check(Object.keys(norm.overrides.beams).length === 0, 'normalizeBeamOverrides keeps no bare beam-id key');
  var runLegacy = runDesign((function () { var p = JSON.parse(JSON.stringify(flagship)); p.analysis = { designOverrides: { beams: { B17: { depthMm: 550 } } }, designSettings: flagRun.design.settings }; return p; })(), flagSettings);
  eq(runLegacy.design.droppedBeamOverrides.join(','), 'B17', 'computeDesign reports the dropped bare key');
  var b17legacy = runLegacy.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 0; });
  eq(b17legacy.design.h, 450, 'a dropped bare-key override changes nothing (B17 floor 0 stays 450 mm)');
}

/* ---------- Phase C prerequisite 2: worstRatio when no bars fit ---------- */
// When the required steel fits no bar arrangement AsProv = 0 and the
// min-steel check ratio must be the 99 sentinel ("no bars fit"), never
// the minimum-steel area in mm² — deepening used to make it RISE
// (131.6 -> 146.3), which misleads.
console.log('\n== Phase C prereq 2: worstRatio when no bars fit ==');
{
  var noFit = flagRun.design.beams.filter(function (b) { return b.design.noBarsFit; });
  check(noFit.length > 0, 'flagship has at least one beam with no bar arrangement fitting (' + noFit.length + ' found)');
  if (noFit.length > 0) {
    var nf = noFit[0];
    var minSteelCheck = nf.design.checks.find(function (c) { return c.id === 'min-steel'; });
    eq(minSteelCheck.ratio, 99, nf.id + ' floor ' + nf.floorIndex + ': min-steel ratio is the 99 sentinel, not the min-steel area (' + minSteelCheck.demand + ')');
    check(minSteelCheck.problem && minSteelCheck.problem.indexOf('0 mm²') !== -1, nf.id + ': the fail text still names the problem ("provided steel 0 mm² is below the Table 3.25 minimum")');
    var ap2 = design.applyFixToOverrides({}, nf, 'deepen-50', 'B. K. Ayomide', flagRun.design.settings);
    var proj2 = JSON.parse(JSON.stringify(flagship));
    proj2.analysis = { designOverrides: ap2.overrides, designSettings: flagRun.design.settings };
    var run3 = runDesign(proj2, flagSettings);
    var nf2 = run3.design.beams.find(function (b) { return b.id === nf.id && b.floorIndex === nf.floorIndex; });
    var minSteelCheck2 = nf2.design.checks.find(function (c) { return c.id === 'min-steel'; });
    eq(minSteelCheck2.ratio, 99, nf.id + ': after deepen-50 the min-steel ratio stays 99 (was 131.6 -> 146.3 before the fix)');
    console.log('  ' + nf.id + ' floor ' + nf.floorIndex + ': no-bars-fit min-steel ratio 99 before and after deepen-50');
  }
}

/* ---------- flagship (the only example left, H8) ---------- */
console.log('\n== flagship ==');
{
  var ex = data.EXAMPLES[0];
  eq(ex.id, 'apartment-3storey', 'flagship: EXAMPLES[0] is the flagship');
  var s = analysis.defaultSettings(ex.storeys.length);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  var run = runDesign(ex, s);
  var sum = summarize(ex.id, run);
  var layBeams = run.layouts.reduce(function (a, l) { return a + l.beams.length; }, 0);
  var layCols = run.layouts.reduce(function (a, l) { return a + l.columns.length; }, 0);
  eq(sum.beams, layBeams, ex.id + ': every layout beam is designed (' + layBeams + ')');
  eq(sum.columns, layCols, ex.id + ': every layout column is designed (' + layCols + ')');
  check(sum.resolvedCount + sum.unresolvedCount === (run.loads.unresolved.transfers || []).length, ex.id + ': resolved + unresolved = unresolved transfers from the takedown');
  eq(sum.beams, 91, 'flagship: 91 beams designed');
  eq(sum.columns, 74, 'flagship: 74 columns designed');
  eq(sum.resolvedCount, 0, 'flagship: 0 transfer loads resolved');
  eq(sum.unresolvedCount, 19, 'flagship: 19 transfer loads unresolved');
  walkDesignTraced(run, ex.id);
}
// The flagship: its 19 unresolved transfer columns each get a transfer
// record, but all are no-geometry too — none sits within 0.15 m of a
// ground-column line — so nothing resolves there either.
{
  // (flagship is already data.EXAMPLES[0], declared above.)
  var s = analysis.defaultSettings(3);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  var run = runDesign(flagship, s);
  eq(run.design.transferBeams.length, 19, 'flagship: 19 transfer beams (one per unresolved transfer)');
  run.design.transferBeams.forEach(function (tb) {
    eq(tb.status, 'no-geometry', 'flagship: transfer beam ' + tb.id + ' is no-geometry (nearest line ' + tb.nearestLine + ' m)');
  });
  eq(run.design.resolution.resolvedCount, 0, 'flagship: 0 transfer loads resolved');
  console.log('  flagship transfer beams: ' + run.design.transferBeams.map(function (t) { return t.id + ' ' + t.status + ' (nearest line ' + t.nearestLine + ' m)'; }).join('; '));
  var failing = run.design.beams.filter(function (b) { return !b.pass; });
  if (failing.length > 0) {
    var worst = failing[0];
    var applied = design.applyFixToOverrides({}, worst, 'deepen-50', 'B. K. Ayomide', run.design.settings);
    var project2 = JSON.parse(JSON.stringify(flagship));
    project2.analysis = { designOverrides: applied.overrides, designSettings: run.design.settings };
    var run2 = runDesign(project2, s);
    var fixed = run2.design.beams.find(function (b) { return b.id === worst.id && b.floorIndex === worst.floorIndex; });
    eq(fixed.design.h, worst.design.h + 50, 'flagship Fix-it: the re-run designs the beam 50 mm deeper');
    console.log('  flagship ' + worst.id + ': was FAIL (ratio ' + worst.design.worstRatio + '), after deepen-50: ' + (fixed.pass ? 'pass' : 'FAIL') + ' (ratio ' + fixed.design.worstRatio + ')');
  }
}

/* ---------- synthetic transfer beam: the machinery proven where geometry allows ---------- */
// No real project has a transfer point within 0.15 m of a ground-column
// line, so the passing path is proven on a synthetic one: ground columns
// C1 (0,0) and C2 (4,0), a new first-floor column C3 at (2,0) exactly
// between them, dead 100 kN + qualifying imposed 30 kN. Hand check:
// Pult = 1.4×90 + 1.6×30 = 174 kN at midspan; M ≈ 174×4/4 + 2.43×4²/8
// = 178.9 kNm; K = 178.9e6/(30×225×404.5²) = 0.162 > 0.156 (doubly);
// As' ≈ 44 mm² → minimum compression steel 202.5 mm² governs (2Y12);
// As ≈ 1,415 mm² → 3Y25 (1,472.7 mm²). The load must flow half/half to
// C1 and C2 and the footing service total must rise by exactly 120 kN.
// (Dead 90 kN, not 100: at 0.87·fy the 100 kN load needs As ≈ 1,498 mm²,
// past the 3Y25 that fits a 225 mm beam — the passing path is proven
// with the 90 kN load instead; the machinery is unchanged.)
console.log('\n== synthetic transfer beam (geometry that works) ==');
{
  var T = analysis.trace;
  function colRow(id, gk, qk, redPct, qual) {
    return {
      id: id, gk: T(gk, 'kN', 'computed', 'synthetic ground-column dead load', 'BS 8110 Table 2.1', []),
      qk: T(qk, 'kN', 'computed', 'synthetic qualifying imposed load', 'BS 6399-1 Table 1', []),
      qkNonReducible: T(0, 'kN', 'computed', 'no non-qualifying imposed load', 'BS 6399-1 cl. 6.1', []),
      qkRoof: T(0, 'kN', 'computed', 'no roof imposed load', 'BS 6399-1 Table 1', []),
      qkReduced: T(qk * (1 - redPct / 100), 'kN', 'computed', 'Qk × (1 − ' + redPct / 100 + ')', 'BS 6399-1 Table 2', []),
      serviceLoad: T(gk + qk, 'kN', 'computed', 'Gk + Qk', 'BS 8110 Table 2.1 (1.0)', []),
      ultimateLoad: T(1.4 * gk + 1.6 * qk, 'kN', 'computed', '1.4Gk + 1.6Qk', 'BS 8110 Table 2.1', []),
      ultimateLoadReduced: T(1.4 * gk + 1.6 * qk * (1 - redPct / 100), 'kN', 'computed', '1.4Gk + 1.6Qk(1 − reduction)', 'BS 6399-1 Table 2 + BS 8110 Table 2.1', []),
      reductionPct: T(redPct, '%', 'standard', 'Table 2 reduction for ' + qual.length + ' qualifying floor(s)', 'BS 6399-1 Table 2', []),
      floorsCarried: qual.length, qualifyingFloors: qual.slice()
    };
  }
  var synLoads = {
    settings: { fcu: 30, fy: 460, exposure: 'mild', unitWeight: 24 },
    perFloor: [
      {
        floorIndex: 0,
        columns: [colRow('C1', 200, 60, 0, [1]), colRow('C2', 200, 60, 0, [1])],
        unresolvedTransfers: [{
          source: 'Column C3 — no beam below', x: 2, y: 0,
          dead: T(90, 'kN', 'computed', 'synthetic transfer dead load', 'Spec §3.4.3', []),
          imp: T(30, 'kN', 'computed', 'synthetic transfer imposed load', 'BS 6399-1 Table 1', []),
          impReducible: T(30, 'kN', 'computed', 'qualifying (dwelling) imposed load', 'BS 6399-1 Table 2', []),
          impNonReducible: T(0, 'kN', 'computed', 'no non-qualifying imposed load', 'BS 6399-1 cl. 6.1', []),
          impRoof: T(0, 'kN', 'computed', 'no roof imposed load', 'BS 6399-1 Table 1', [])
        }]
      },
      { floorIndex: 1, columns: [colRow('C3', 90, 30, 0, [1])] }
    ],
    totals: { footing: { serviceTotal: T(520, 'kN', 'computed', 'sum of ground-column service loads', 'BS 8110 Table 2.1 (1.0)', []), ultimateReducedTotal: T(752, 'kN', 'computed', 'sum of ground-column reduced ultimate loads', 'BS 6399-1 Table 2 + BS 8110 Table 2.1', []) } }
  };
  var synLayouts = [
    { floorIndex: 0, columns: [{ id: 'C1', x: 0, y: 0, size: [225, 225] }, { id: 'C2', x: 4, y: 0, size: [225, 225] }], beams: [] },
    { floorIndex: 1, columns: [{ id: 'C3', x: 2, y: 0, size: [225, 225] }], beams: [] }
  ];
  var synSettings = design.normalizeDesignSettings(null, {});
  var synTbs = design.designTransferBeams(synLoads, synLayouts, synSettings, {});
  eq(synTbs.length, 1, 'synthetic TB: one transfer beam for the one unresolved transfer');
  eq(synTbs[0].status, 'pass', 'synthetic TB: the beam passes (midspan M ≈ 178.9 kNm, doubly reinforced)');
  eq(synTbs[0].aId + '–' + synTbs[0].bId, 'C1–C2', 'synthetic TB: spans C1–C2');
  eq(synTbs[0].L, 4, 'synthetic TB: span 4 m');
  check(synTbs[0].design.spans[0].mid.bars && synTbs[0].design.spans[0].mid.bars.count === 3 && synTbs[0].design.spans[0].mid.bars.dia === 25, 'synthetic TB: midspan 3Y25 (As,prov 1,472.7 mm² ≥ As,req ≈ 1,415 mm²)');
  check(synTbs[0].design.spans[0].mid.compBars && synTbs[0].design.spans[0].mid.compBars.count === 2, 'synthetic TB: compression steel present (K = 0.171 > 0.156 → 2Y12 minimum)');
  var synRes = design.resolveTransferLoads(synLoads, synTbs);
  eq(synRes.resolvedCount, 1, 'synthetic TB: 1 transfer load resolved');
  eq(synRes.unresolvedCount, 0, 'synthetic TB: 0 unresolved');
  eq(synRes.unresolvedService, 0, 'synthetic TB: no transfer service left excluded');
  eq(synRes.footing.serviceTotal.value, 640, 'synthetic TB: footing service rises 520 → 640 kN (the full 120 kN reaches the footings)');
  eq(synRes.footing.ultimateReducedTotal.value, 926, 'synthetic TB: footing ultimate (reduced) rises 752 → 926 kN (1.4×90 + 1.6×30)');
  eq(synLoads.perFloor[0].columns[0].gk.value, 245, 'synthetic TB: C1 dead load rises by half the transfer (90/2)');
  eq(synLoads.perFloor[0].columns[0].serviceLoad.value, 320, 'synthetic TB: C1 service rises by half the transfer (120/2)');
  eq(synLoads.perFloor[0].columns[1].serviceLoad.value, 320, 'synthetic TB: C2 service rises by half the transfer (120/2)');
}

console.log('\n' + passes + ' passed, ' + failures.length + ' failed.');
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
console.log('ALL DESIGN CHECKS PASSED');
