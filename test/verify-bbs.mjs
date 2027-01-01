#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-bbs.mjs
 *
 * Node harness (no DOM — js/bbs.js is pure). Verifies Phase H2
 * (BBS collation, spec §6.2/§10 — BBS belongs in Phase H, not
 * Phase G; see analysis-factcheck.md "Phase H2") against:
 *   - the verified source values: bar weights (BS 4449 nominal
 *     kg/m), lap/anchorage lengths (BS 8110 Table 3.27), bending
 *     shapes (BS 8666 shape codes 00/11/21/31/41/51, Table 2
 *     radii and end projections);
 *   - synthetic members designed by designBeamLine / designColumn:
 *     a 1-span beam (2Y16 bottom, R8 links), a 2-span beam
 *     (interior top bars lapped at the support), a fabricated
 *     end-support top bar (shape 11), and the HC8 column
 *     (4Y12, R8 links) with and without its footing;
 *   - the flagship FIRST (611 lines, 231 members, 11,494.59 kg):
 *     (H3 re-pin, 31 Dec 2026: was 10,659.51 kg / 6,278 bars / 4,872.61 kg failed —
 *     the four 0.6 m flagship spans B13/B26 floors 1–2 are now DESIGNED as CIRIA deep
 *     beams instead of failing as outside scope, so their steel changed: top 4Y20 +
 *     bottom 2Y12 per span, and their steel left the FAILED subtotal. Lines stay 581;
 *     Y16 1,987.44 -> 1,977.90 kg, Y25 1,457.60 -> 1,481.48 kg; floor 1 3,649.65 ->
 *     3,657.45 kg, floor 2 4,412.85 -> 4,419.39 kg. The pinned values below are the
 *     re-derived outputs of the new rule, asserted exactly — not weakened.)
 *     (Z=3 SLAB-LEVEL re-pin, 31 Dec 2026: was 581 lines / 226 members /
 *     10,673.85 kg — the 5 z=3 ceiling slabs are now designed members,
 *     adding 32 lines, 5 members and 1,160.61 kg of steel. The pinned
 *     values below are the re-derived outputs of the new rule.)
 *     (0.87 STEEL-FACTOR re-pin, 1 Jan 2027: was 613 lines / 10,993.94 kg /
 *     7,039 bars / 5,357.23 kg failed — at 0.87·fy the steel areas rise ~9.2%:
 *     B1 floor 0 right support and B17 floor 0 left support no longer fit any
 *     bars (As,req 1,514.3 mm² vs 3Y25 1,472.7 mm²), so their top lines drop
 *     out. The pinned values below are the re-derived outputs of the new factor.)
 *     per-member marks, lengths, counts and weights recomputed
 *     independently from the design output and asserted exactly;
 *     per-floor BBS sums to the whole-project BBS; FAILED members
 *     flagged; "length to confirm" lines named;
 *   - the six samples: collation runs, marks unique, per-floor
 *     sums agree with the whole.
 *
 * Test settings (explicit test inputs, not site defaults): same as
 * verify-design.mjs — flagship ground parking-F, upper dwelling,
 * shared stair, roof dead build-up 4.6 kN/m2 — PLUS the footing
 * test input from verify-footings.mjs (bearing 150 kN/m2,
 * soil-report) and the stair test input from verify-stairs.mjs
 * (storeyHeightMm 3000), so footings and stairs are designed, not
 * blocked. Samples use the verify-design sample settings (dwelling
 * throughout, roof dead 4.6, no bearing, no stair height — footings
 * and stairs blocked there, as in verify-design).
 *
 * HAND CALCULATION B1 — bar weights (BS 4449 nominal kg/m;
 * weight = 0.006165 x d^2, rounded to 3 decimals):
 *   Y8 0.395, Y10 0.617, Y12 0.888, Y16 1.578, Y20 2.466, Y25 3.854.
 *
 * HAND CALCULATION B2 — lap lengths (BS 8110 Table 3.27, C30,
 * deformed Type 2 bars; min lap max(15d, 300 mm), cl. 3.12.8):
 *   tension lap 44d, compression lap 36d; anchorage tension 40d,
 *   compression 32d. Top-bar factor x1.4 where cover < 2d.
 *   Y16 tension lap, cover 25 < 32: 44 x 16 x 1.4 = 985.6 -> 986 mm.
 *   Y12 tension lap, cover 25 >= 24: 44 x 12 = 528 mm (no factor).
 *   Y12 compression lap: 36 x 12 = 432 mm. Y6 tension lap:
 *   44 x 6 = 264 < 300 -> 300 mm (minimum governs).
 *
 * HAND CALCULATION B3 — BS 8666 shape lengths (outside sizes;
 * r = Table 2 radius, d = bar size):
 *   51 closed link, A=175 B=400 C=115 r=16 d=8:
 *     2(175+400+115) - 2.5x16 - 5x8 = 1380 - 40 - 40 = 1300 mm.
 *   11 one bend, A=1000 B=200 r=32 d=16:
 *     1000+200 - 0.5x32 - 16 = 1168 mm.
 *   21 U-bar, A=1000 B=500 C=115 r=16 d=8:
 *     1000+500+115 - 16 - 16 = 1583 mm.
 *   31 three bends, A=1000 B=500 C=400 D=115 r=16 d=8:
 *     1000+500+400+115 - 24 - 24 = 1967 mm.
 *   41 four bends, A=1000 B=500 C=400 D=300 E=115 r=16 d=8:
 *     1000+500+400+300+115 - 32 - 32 = 2251 mm.
 *
 * HAND CALCULATION B4 — 1-span beam (designBeamLine, L=5 m,
 * g=10, q=3.75 -> w_ult = 1.4x10 + 1.6x3.75 = 20 kN/m):
 *   midM = wL^2/8 = 62.5 kNm -> 4Y12 (As 452.4 mm2; As,req 408.8 at
 *   0.87·fy — 2Y16 = 402.2 no longer suffices).
 *   v = 0.543, vc = 0.526 N/mm2 -> R8 links @ 300 mm (0.75d cap).
 *   Bottom bars: 5000 + 2x12x12 = 5288 mm; weight
 *     4 x 5.288 x 0.888 = 18.78 kg.
 *   Links: A=225-50=175, B=450-50=400, C=P=115 -> 1300 mm (B3);
 *     count floor(5000/300)+1 = 17; weight 17 x 1.3 x 0.395 = 8.73 kg.
 *
 * HAND CALCULATION B5 — 2-span beam (two 5 m spans, same load):
 *   interior support M = 62.5 kNm -> 4Y12 top bars each side.
 *   Top bar: 0.25x5000 + 225/2 + 528/2 = 1250 + 112.5 + 264
 *     = 1626.5 -> 1627 mm; weight 4 x 1.627 x 0.888 = 5.78 kg.
 *   Bottom bars (midspan 3Y12, As 339.3 mm2): 5000 + 2x12x12
 *     = 5288 mm; weight 3 x 5.288 x 0.888 = 14.09 kg.
 *
 * HAND CALCULATION B6 — end-support top bar (fabricated span
 * design: left support carries 2Y16, L=5 m, joint 225 mm):
 *   shape 11: A = 0.15x5000 + 225/2 - 25 = 837.5 -> 838 mm,
 *   B = 12x16 = 192 mm, r = 32, d = 16:
 *     838 + 192 - 16 - 16 = 998 mm; weight 2 x 0.998 x 1.578 = 3.15 kg.
 *
 * HAND CALCULATION B7 — column (HC8 segment: N=600 kN, M=12 kNm,
 * 225x225, storey 3000 mm -> 4Y12, R8 links @ 125 mm):
 *   net tension check: max M 12 kNm < N x min(b,h)/6
 *     = 600 x 225/6 = 22.5 kNm -> compression lap 36x12 = 432 mm.
 *   With footing (pad 600 mm, cover 40): shape 11, A = 3000+432
 *     = 3432, B = 600-40 = 560, r = 24, d = 12:
 *     3432 + 560 - 12 - 12 = 3968 mm; weight 4 x 3.968 x 0.888 = 14.09 kg.
 *   Without footing: shape 00, 3000+432 = 3432 mm, TO CONFIRM;
 *     weight 4 x 3.432 x 0.888 = 12.19 kg.
 *   Links: A=B=225-50=175, C=115 -> 2(175+175+115) - 40 - 40
 *     = 850 mm; count floor(3000/125)+1 = 25;
 *     weight 25 x 0.85 x 0.395 = 8.39 kg.
 *   Footing steel (pad 1200x1200, cover 40, 8 bars each way):
 *     1200 - 2x40 = 1120 mm; weight 8 x 1.12 x 0.888 = 7.96 kg.
 *
 * How to run:
 *   node test/verify-bbs.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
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
const bbs = require(join(ROOT, 'js', 'bbs.js'));
const reportMod = require(join(ROOT, 'js', 'report.js'));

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
function r2(x) { return Math.round(x * 100) / 100; }

const prefs = data.defaultPrefs();
function runDesign(project, settings) {
  var lays = project.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var loads = analysis.computeLoads(project, cont, settings, prefs);
  var res = design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
// The storey heights the design itself used: the layout height
// with the AN.STANDARDS.storeyHeight fallback (computeDesign
// line 3128) — the BBS must use the same heights, or a column
// length would not match the column that was designed.
function storeyHeightsMm(layouts) {
  return layouts.map(function (l) {
    var h = (typeof l.height === 'number' && isFinite(l.height)) ? l.height : analysis.STANDARDS.storeyHeight;
    return h * 1000;
  });
}
function bbsContext(run) {
  return {
    storeyHeightMm: storeyHeightsMm(run.layouts),
    fcu: run.design.settings.fcu, fy: run.design.settings.fy, coverMm: run.design.coverMm
  };
}
function findLine(B, mark) {
  return B.lines.find(function (l) { return l.mark === mark; }) || null;
}
function findMember(B, kind, id, floorIndex) {
  return B.members.find(function (m) { return m.kind === kind && m.id === id && m.floorIndex === floorIndex; }) || null;
}

/* ---------- HC-B1: bar weights ---------- */
console.log('\n== HC-B1: bar weights (BS 4449 nominal kg/m) ==');
[[6, 0.222], [8, 0.395], [10, 0.617], [12, 0.888], [16, 1.578], [20, 2.466], [25, 3.854], [32, 6.313]].forEach(function (row) {
  eq(bbs.weightPerM(row[0]), row[1], 'bar weight Y/R' + row[0] + ' = ' + row[1] + ' kg/m');
  eq(bbs.BAR_WEIGHTS[row[0]], row[1], 'BAR_WEIGHTS[' + row[0] + '] = ' + row[1]);
});

/* ---------- HC-B2: lap and anchorage lengths ---------- */
console.log('\n== HC-B2: lap / anchorage (BS 8110 Table 3.27) ==');
eq(bbs.lapLength(16, 'tension', { fcu: 30, coverMm: 25, topBar: false }).mm, 704, 'C30 tension lap Y16 = 44x16 = 704 mm (no top-bar factor)');
eq(bbs.lapLength(16, 'tension', { fcu: 30, coverMm: 25, topBar: true }).mm, 986, 'C30 tension lap Y16, cover 25 < 2x16 -> x1.4 -> 986 mm');
eq(bbs.lapLength(12, 'tension', { fcu: 30, coverMm: 25, topBar: true }).mm, 528, 'C30 tension lap Y12, cover 25 >= 2x12 -> no factor -> 528 mm');
eq(bbs.lapLength(12, 'compression', { fcu: 30 }).mm, 432, 'C30 compression lap Y12 = 36x12 = 432 mm');
eq(bbs.lapLength(6, 'tension', { fcu: 30 }).mm, 300, 'C30 tension lap Y6 = 264 mm -> minimum 300 mm governs');
eq(bbs.anchorageLength(16, 'tension', { fcu: 30 }).mm, 640, 'C30 tension anchorage Y16 = 40x16 = 640 mm');
eq(bbs.anchorageLength(12, 'compression', { fcu: 30 }).mm, 384, 'C30 compression anchorage Y12 = 32x12 = 384 mm');
eq(bbs.lapLength(16, 'tension', { fcu: 25 }).mm, 768, 'C25 tension lap Y16 = 48x16 = 768 mm (anchorage 44d + 4d)');
eq(bbs.lapLength(16, 'tension', { fcu: 35 }).mm, 640, 'C35 tension lap Y16 = 40x16 = 640 mm (anchorage 36d + 4d)');
eq(bbs.lapLength(16, 'tension', { fcu: 40 }).mm, 576, 'C40 tension lap Y16 = 36x16 = 576 mm (anchorage 32d + 4d)');
eq(bbs.lapLength(16, 'compression', { fcu: 40 }).mm, 448, 'C40 compression lap Y16 = 28x16 = 448 mm');
var lapFallback = bbs.lapLength(16, 'tension', { fcu: 28 });
eq(lapFallback.fcuUsed, 25, 'fcu 28 is not in the Table 3.27 simplified table -> C25 values used');
check(lapFallback.note && lapFallback.note.indexOf('C25') !== -1, 'fcu fallback carries a note saying so');

/* ---------- HC-B3: BS 8666 shape lengths ---------- */
console.log('\n== HC-B3: BS 8666 shape lengths ==');
eq(bbs.shapeLength('00', { A: 5384 }, 16), 5384, 'shape 00 straight: L = A = 5384 mm');
eq(bbs.shapeLength('11', { A: 1000, B: 200 }, 16), 1168, 'shape 11: 1000+200-16-16 = 1168 mm');
eq(bbs.shapeLength('21', { A: 1000, B: 500, C: 115 }, 8), 1583, 'shape 21 U-bar: 1000+500+115-16-16 = 1583 mm');
eq(bbs.shapeLength('31', { A: 1000, B: 500, C: 400, D: 115 }, 8), 1967, 'shape 31: 1000+500+400+115-24-24 = 1967 mm');
eq(bbs.shapeLength('41', { A: 1000, B: 500, C: 400, D: 300, E: 115 }, 8), 2251, 'shape 41: 1000+500+400+300+115-32-32 = 2251 mm');
eq(bbs.shapeLength('51', { A: 175, B: 400, C: 115 }, 8), 1300, 'shape 51 closed link: 2(175+400+115)-40-40 = 1300 mm');
eq(bbs.shapeLength('99', { A: 100 }, 8), null, 'unknown shape code -> null, never a made-up length');
eq(bbs.bendRadius(8), 16, 'bend radius H8 = 16 mm (2d)');
eq(bbs.bendRadius(16), 32, 'bend radius H16 = 32 mm (2d)');
eq(bbs.bendRadius(20), 70, 'bend radius H20 = 70 mm (3.5d)');
eq(bbs.bendRadius(25), 87, 'bend radius H25 = 87 mm (Table 2 value, not 87.5)');
eq(bbs.endProjection(8, true), 115, 'end projection, links, R8 = 115 mm');
eq(bbs.endProjection(16, true), 210, 'end projection, links, Y16 = 210 mm');
eq(bbs.endProjection(16, false), 130, 'end projection, general, Y16 = 130 mm');

/* ---------- HC-B4: 1-span beam ---------- */
console.log('\n== HC-B4: 1-span beam (5 m, 20 kN/m) ==');
var beamSettings = { fcu: 30, fy: 460, coverMm: 25, beamWidthMm: 225, beamDepthMm: 450, linkDiaMm: 8 };
var d1 = design.designBeamLine(
  [{ beamId: 'S1', L: 5, g: 10, q: 3.75, points: [], x1: 0, y1: 0, x2: 5, y2: 0 }],
  beamSettings, {});
eq(d1.spans[0].midMoment, 62.5, 'HC-B4: midspan moment 62.5 kNm (wL^2/8)');
eq(d1.spans[0].mid.bars.count, 4, 'HC-B4: 4 bottom bars (was 2 — at 0.87·fy As,req 408.8 needs 4Y12; 2Y16 = 402.2 no longer suffices)');
eq(d1.spans[0].mid.bars.dia, 12, 'HC-B4: Y12 bottom bars (was Y16)');
approx(d1.spans[0].links.v, 0.543, 0.005, 'HC-B4: shear stress v = 0.543 N/mm2');
approx(d1.spans[0].links.vc, 0.526, 0.005, 'HC-B4: vc = 0.526 N/mm2 (was 0.507 — As,prov 452.4 at 0.87·fy)');
eq(d1.spans[0].links.linkDia, 8, 'HC-B4: R8 links');
eq(d1.spans[0].links.spacing, 300, 'HC-B4: link spacing 300 mm (0.75d cap)');
{
  var synth = {
    beams: [{ kind: 'beam', id: 'S1', floorIndex: 0, spanIndex: 0, lineIndex: 0, L: 5, x1: 0, y1: 0, x2: 5, y2: 0, horizontal: true, b: 225, h: 450, method: d1.method, methodReasons: [], design: d1.spans[0], pass: true, accepted: null, override: null, transfer: false }],
    columns: [], slabs: [], footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
    settings: { fcu: 30, fy: 460 }, coverMm: 25
  };
  var B1 = bbs.buildBBS(synth, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
  eq(B1.lines.length, 2, 'HC-B4: one bottom line + one link line (no top bars — pinned ends)');
  var bot = findLine(B1, 'F0-S1-B1');
  check(!!bot, 'HC-B4: bottom bar mark F0-S1-B1 exists');
  eq(bot.shape, '00', 'HC-B4: bottom bars are straight (shape 00)');
  eq(bot.diaMm, 12, 'HC-B4: bottom bars Y12 (was Y16)');
  eq(bot.lengthMm, 5288, 'HC-B4: bottom length 5000 + 2x12x12 = 5288 mm (was 5384)');
  eq(bot.count, 4, 'HC-B4: 4 bottom bars (was 2)');
  eq(bot.weightKg, 18.78, 'HC-B4: bottom weight 4 x 5.288 x 0.888 = 18.78 kg (was 16.99)');
  var lk = findLine(B1, 'F0-S1-L1');
  check(!!lk, 'HC-B4: link mark F0-S1-L1 exists');
  eq(lk.shape, '51', 'HC-B4: links are closed links (shape 51)');
  eq(lk.lengthMm, 1300, 'HC-B4: link length 1300 mm (B3)');
  eq(lk.count, 17, 'HC-B4: 17 links (floor(5000/300)+1)');
  eq(lk.weightKg, 8.73, 'HC-B4: link weight 17 x 1.3 x 0.395 = 8.73 kg');
  eq(B1.totalWeightKg, 27.51, 'HC-B4: beam total 18.78 + 8.73 = 27.51 kg (was 25.72)');
}

/* ---------- HC-B5: 2-span beam (interior top bars) ---------- */
console.log('\n== HC-B5: 2-span beam (interior top bars lapped) ==');
var d2 = design.designBeamLine([
  { beamId: 'S1', L: 5, g: 10, q: 3.75, points: [], x1: 0, y1: 0, x2: 5, y2: 0 },
  { beamId: 'S2', L: 5, g: 10, q: 3.75, points: [], x1: 5, y1: 0, x2: 10, y2: 0 }
], beamSettings, {});
eq(d2.spans[0].rightMoment, 62.5, 'HC-B5: interior support moment 62.5 kNm');
eq(d2.spans[0].right.bars.dia, 12, 'HC-B5: interior top bars Y12 (was Y16 — at 0.87·fy As,req 408.8 needs 4Y12)');
eq(d2.spans[0].mid.bars.dia, 12, 'HC-B5: midspan bars Y12');
{
  // The joint column at (5, 0) supplies the joint width W = 225 mm.
  // It carries no bars of its own here — it is only the joint.
  var jointCol = { kind: 'column', id: 'CJ', floorIndex: 0, x: 5, y: 0, design: { b: 225, h: 225 }, pass: true };
  var synth2 = {
    beams: [
      { kind: 'beam', id: 'S1', floorIndex: 0, spanIndex: 0, lineIndex: 0, L: 5, x1: 0, y1: 0, x2: 5, y2: 0, horizontal: true, b: 225, h: 450, method: d2.method, methodReasons: [], design: d2.spans[0], pass: true, accepted: null, override: null, transfer: false },
      { kind: 'beam', id: 'S2', floorIndex: 0, spanIndex: 1, lineIndex: 0, L: 5, x1: 5, y1: 0, x2: 10, y2: 0, horizontal: true, b: 225, h: 450, method: d2.method, methodReasons: [], design: d2.spans[1], pass: true, accepted: null, override: null, transfer: false }
    ],
    columns: [jointCol], slabs: [], footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
    settings: { fcu: 30, fy: 460 }, coverMm: 25
  };
  var B2 = bbs.buildBBS(synth2, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
  var t1 = findLine(B2, 'F0-S1-T1');
  var t2 = findLine(B2, 'F0-S2-T1');
  check(!!t1 && !!t2, 'HC-B5: both interior top-bar marks exist (F0-S1-T1, F0-S2-T1)');
  eq(t1.shape, '00', 'HC-B5: interior top bars are straight (shape 00)');
  eq(t1.lengthMm, 1627, 'HC-B5: top length 1250 + 112.5 + 264 = 1626.5 -> 1627 mm (was 1856 — Y12 lap 528, not Y16 lap 986)');
  eq(t1.lengthMm, t2.lengthMm, 'HC-B5: the two sides of the same support schedule the same length');
  eq(t1.weightKg, 5.78, 'HC-B5: top weight 4 x 1.627 x 0.888 = 5.78 kg (was 5.86)');
  check(t1.note.indexOf('lapped at the support') !== -1, 'HC-B5: top-bar note says the bars are lapped at the support');
  var b0 = findLine(B2, 'F0-S1-B1');
  eq(b0.lengthMm, 5288, 'HC-B5: bottom length 5000 + 2x12x12 = 5288 mm');
  eq(b0.weightKg, 14.09, 'HC-B5: bottom weight 3 x 5.288 x 0.888 = 14.09 kg');
  check(B2.members.some(function (m) { return m.kind === 'column' && m.id === 'CJ' && m.noSteelReason; }),
    'HC-B5: the joint-only column is listed with its no-steel reason, not silently dropped');
}

/* ---------- HC-B6: end-support top bar (shape 11) ---------- */
console.log('\n== HC-B6: end-support top bar (shape 11) ==');
{
  // Fabricated span design (collation unit test): the left end
  // carries 2Y16 top steel, L = 5 m, joint column 225 mm wide.
  // A real continuous beam with a pinned end has no end moment,
  // so no designed beam supplies this case on the flagship.
  var spanDesign = {
    L: 5, b: 225, h: 450,
    mid: { bars: { count: 2, dia: 16, area: 402.2 } },
    left: { bars: { count: 2, dia: 16, area: 402.2 }, compBars: null },
    right: null,
    links: { linkDia: 8, spacing: 300, nominal: false },
    pass: true, failReasons: [], checks: []
  };
  var synth3 = {
    beams: [{ kind: 'beam', id: 'SX', floorIndex: 0, spanIndex: 0, lineIndex: 0, L: 5, x1: 0, y1: 0, x2: 5, y2: 0, horizontal: true, b: 225, h: 450, method: 'coefficients', methodReasons: [], design: spanDesign, pass: true, accepted: null, override: null, transfer: false }],
    columns: [{ kind: 'column', id: 'CJ', floorIndex: 0, x: 0, y: 0, design: { b: 225, h: 225 }, pass: true }],
    slabs: [], footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
    settings: { fcu: 30, fy: 460 }, coverMm: 25
  };
  var B3 = bbs.buildBBS(synth3, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
  var top = findLine(B3, 'F0-SX-T1');
  check(!!top, 'HC-B6: end top-bar mark F0-SX-T1 exists');
  eq(top.shape, '11', 'HC-B6: end top bar bends down into the column (shape 11)');
  eq(top.lengthMm, 998, 'HC-B6: top length 838 + 192 - 16 - 16 = 998 mm (A=838, B=192)');
  eq(top.weightKg, 3.15, 'HC-B6: top weight 2 x 0.998 x 1.578 = 3.15 kg');
  check(top.note.indexOf('Bent down into the end column') !== -1, 'HC-B6: note says the bar bends into the column');
}

/* ---------- HC-B7: column (HC8) with and without its footing ---------- */
console.log('\n== HC-B7: column (HC8: 4Y12, R8 @ 125) ==');
var seg = { floorIndex: 0, colId: 'C1', x: 0, y: 0, N_kN: 600, N_unred_kN: 600,
  storeyHeightMm: 3000, beamDepthMm: 450, bMm: 225, hMm: 225,
  endConds: { x: [1, 1], y: [1, 1] } };
var col = design.designColumn(seg,
  { x: { bottom: 6, top: 12 }, y: { bottom: 0, top: 0 } },
  { fcu: 30, fy: 460, coverMm: 25, linkDiaMm: 8, braced: true }, null);
eq(col.bars.count, 4, 'HC-B7: 4 main bars');
eq(col.bars.dia, 12, 'HC-B7: Y12 main bars');
eq(col.linkSpacing, 125, 'HC-B7: link spacing 125 mm');
{
  var footing = { id: 'F-C1', x: 0, y: 0, L: 1200, B: 1200, h: 600, coverMm: 40,
    xFlex: { bars: { dia: 12, spacing: 150, nTotal: 8 } },
    yFlex: { bars: { dia: 12, spacing: 150, nTotal: 8 } },
    punching: { governing: null }, pass: true, failReasons: [] };
  var colEntry = { kind: 'column', id: 'C1', floorIndex: 0, x: 0, y: 0, design: col, pass: true, accepted: null, override: null };
  var synth4 = {
    beams: [], columns: [colEntry], slabs: [],
    footings: { footings: [footing] }, stairs: { stairs: [] }, transferBeams: [],
    settings: { fcu: 30, fy: 460 }, coverMm: 25
  };
  var B4 = bbs.buildBBS(synth4, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
  var main = findLine(B4, 'F0-C1-M1');
  check(!!main, 'HC-B7: main bar mark F0-C1-M1 exists');
  eq(main.shape, '11', 'HC-B7: starter bars bend into the footing (shape 11)');
  eq(main.lengthMm, 3968, 'HC-B7: main length 3432 + 560 - 12 - 12 = 3968 mm');
  eq(main.weightKg, 14.09, 'HC-B7: main weight 4 x 3.968 x 0.888 = 14.09 kg');
  var lk = findLine(B4, 'F0-C1-L1');
  eq(lk.lengthMm, 850, 'HC-B7: link length 2(175+175+115) - 40 - 40 = 850 mm');
  eq(lk.count, 25, 'HC-B7: 25 links (floor(3000/125)+1)');
  eq(lk.weightKg, 8.39, 'HC-B7: link weight 25 x 0.85 x 0.395 = 8.39 kg');
  var fx = findLine(B4, 'F0-F-C1-X1');
  eq(fx.lengthMm, 1120, 'HC-B7: footing x steel 1200 - 2x40 = 1120 mm');
  eq(fx.count, 8, 'HC-B7: footing x steel 8 bars');
  eq(fx.weightKg, 7.96, 'HC-B7: footing x weight 8 x 1.12 x 0.888 = 7.96 kg');
  // Same column, no footing at its position: the starter bend
  // cannot be scheduled — length to confirm, never invented.
  var synth5 = {
    beams: [], columns: [colEntry], slabs: [],
    footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
    settings: { fcu: 30, fy: 460 }, coverMm: 25
  };
  var B5 = bbs.buildBBS(synth5, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
  var main5 = findLine(B5, 'F0-C1-M1');
  eq(main5.shape, '00', 'HC-B7: no footing -> straight bar (shape 00)');
  eq(main5.lengthMm, 3432, 'HC-B7: no footing -> length is storey + lap only (3432 mm)');
  check(main5.toConfirm, 'HC-B7: no footing -> starter bend marked TO CONFIRM');
  eq(main5.weightKg, 12.19, 'HC-B7: no footing -> weight 4 x 3.432 x 0.888 = 12.19 kg');
  check(main5.note.indexOf('Starter bend into the footing not scheduled') !== -1,
    'HC-B7: no footing -> note says the bend is not scheduled');
}

/* ---------- flagship FIRST ---------- */
console.log('\n== flagship: BBS on the 2-Storey Apartment Block ==');
const flagship = JSON.parse(JSON.stringify(data.EXAMPLES[0]));
flagship.analysis = { designSettings: {
  bearingPressure: 150, bearingSource: 'soil-report',
  bearingSourceNote: 'TEST INPUT — explicit test value, not a site default',
  storeyHeightMm: 3000
} };
const flagSettings = analysis.defaultSettings(3);
flagSettings.floorUses = ['parking-F', 'dwelling', 'dwelling'];
flagSettings.stairUse = 'shared-stair';
flagSettings.roof = { deadBuildUp: 4.6, access: false };
var flagRun = runDesign(flagship, flagSettings);
var flagBBS = bbs.buildBBS(flagRun.design, bbsContext(flagRun));
console.log('  flagship BBS: ' + flagBBS.lines.length + ' lines, ' + flagBBS.members.length + ' members, ' +
  flagBBS.totalWeightKg + ' kg, ' + flagBBS.totalBars + ' bars');
flagBBS.totalsBySize.forEach(function (t) {
  console.log('    ' + t.label + ': ' + t.barCount + ' bars, ' + t.totalLengthM + ' m, ' + t.totalWeightKg + ' kg');
});
eq(flagBBS.lines.length, 611, 'flagship: 611 BBS lines (was 613 before the 0.87 steel-factor change — B1 floor 0 right support and B17 floor 0 left support no longer fit any bars, so their top lines drop out; was 581 before the z=3 slab-level fix — the 5 ceiling slabs add 32 lines)');
eq(flagBBS.members.length, 231, 'flagship: 231 BBS members (was 226 before the z=3 slab-level fix — the 5 ceiling slabs are new members; the ground-bearing ground-floor slabs and the unresolved-room records are still not members, they carry no steel)');
eq(flagBBS.totalWeightKg, 11494.59, 'flagship: total steel 11,494.59 kg (was 10,993.94 before the 0.87 steel-factor change — steel areas rise ~9.2% at 0.87·fy; was 11,834.46 before the 2026-12-31 stair-geometry correction; was 10,673.85 before the z=3 slab-level fix — the 5 ceiling slabs add 1,160.61 kg)');
eq(flagBBS.totalBars, 7234, 'flagship: total 7,234 bars (was 7,039 before the 0.87 steel-factor change; was 7,187 before the stair-geometry correction; was 6,276 before the z=3 slab-level fix)');
eq(flagBBS.failedWeightKg, 5655.76, 'flagship: FAILED members carry 5,655.76 kg (designed steel, not passing design; was 5,357.23 before the 0.87 steel-factor change — B1 floor 0 joins the FAILED set; was 6,089.14 before the stair-geometry correction; was 4,825.03 before the z=3 slab-level fix)');
eq(flagBBS.toConfirmCount, 52, 'flagship: 52 lines marked TO CONFIRM (26 new first-floor columns + 26 top-floor columns)');
eq(flagBBS.toConfirmBars, 228, 'flagship: 228 bars on TO CONFIRM lines (was 220 before the 0.87 steel-factor change; was 224 before the z=3 slab-level fix)');
(function () {
  var bySize = {};
  flagBBS.totalsBySize.forEach(function (t) { bySize[t.label] = t; });
  eq(bySize.R8.totalWeightKg, 1285.25, 'flagship: R8 total 1,285.25 kg (was 1,271.37 before the 0.87 steel-factor change — link spacings tighten as Asv/sv rises; was 1,271.88 before the stair-geometry correction; was 1,277.23 before the z=3 slab-level fix)');
  eq(bySize.Y8.totalWeightKg, 2089.27, 'flagship: Y8 total 2,089.27 kg (was 995.68 before the 0.87 steel-factor change; was 1,054.19 before the stair-geometry correction; was 611.89 before the z=3 slab-level fix)');
  eq(bySize.Y10.totalWeightKg, 977.15, 'flagship: Y10 total 977.15 kg (was 1,794.37 before the 0.87 steel-factor change; was 1,871.79 before the stair-geometry correction; was 1,681.99 before the z=3 slab-level fix)');
  eq(bySize.Y12.totalWeightKg, 2343.66, 'flagship: Y12 total 2,343.66 kg (was 2,724.32 before the 0.87 steel-factor change; was 3,167.12 before the stair-geometry correction; was 2,431.63 before the z=3 slab-level fix)');
  eq(bySize.Y16.totalWeightKg, 2636.34, 'flagship: Y16 total 2,636.34 kg (was 2,208.51 before the 0.87 steel-factor change; was 2,354.81 before the stair-geometry correction; was 1,977.90 before the z=3 slab-level fix)');
  eq(bySize.Y20.totalWeightKg, 754.12, 'flagship: Y20 total 754.12 kg (was 664.17 before the 0.87 steel-factor change; was 713.76 before the stair-geometry correction; was 1,211.73 before the z=3 slab-level fix)');
  eq(bySize.Y25.totalWeightKg, 1408.8, 'flagship: Y25 total 1,408.80 kg (was 1,335.52 before the 0.87 steel-factor change; was 1,400.91 before the stair-geometry correction; was 1,481.48 before the z=3 slab-level fix)');
  eq(bySize.R8.barCount, 3046, 'flagship: R8 3,046 bars (links) (was 3,019 before the 0.87 steel-factor change)');
})();
// Marks unique and stable.
{
  var seen = {};
  var dup = [];
  flagBBS.lines.forEach(function (l) { if (seen[l.mark]) dup.push(l.mark); seen[l.mark] = 1; });
  eq(dup.length, 0, 'flagship: every bar mark is unique');
  check(flagBBS.lines.every(function (l) { return /^F[0-2]-/.test(l.mark); }),
    'flagship: every mark carries its floor prefix (F0/F1/F2)');
}
// Every line is complete or honestly flagged; every weight
// recomputes from count x length x the verified weight per metre.
{
  var bad = [];
  flagBBS.lines.forEach(function (l) {
    if (l.lengthMm == null && !l.toConfirm) bad.push(l.mark + ': null length without TO CONFIRM');
    if (l.lengthMm != null) {
      var w = r2(l.count * (l.lengthMm / 1000) * bbs.weightPerM(l.diaMm));
      if (w !== l.weightKg) bad.push(l.mark + ': weight ' + l.weightKg + ' != recomputed ' + w);
    }
    if (l.lengthMm == null && l.weightKg != null) bad.push(l.mark + ': null length but a weight');
  });
  check(bad.length === 0, 'flagship: every line weight recomputes from count x length x kg/m' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
}
// Per-floor BBS sums to the whole-project BBS (same engine output).
[0, 1, 2].forEach(function (fi) {
  var fb = bbs.bbsForFloor(flagBBS, fi);
  check(fb.lines.every(function (l) { return l.floorIndex === fi; }), 'flagship floor ' + fi + ': per-floor BBS holds only floor ' + fi + ' lines');
  check(fb.members.every(function (m) { return m.floorIndex === fi; }), 'flagship floor ' + fi + ': per-floor BBS holds only floor ' + fi + ' members');
});
eq(bbs.bbsForFloor(flagBBS, 0).totalWeightKg, 3215.01, 'flagship floor 0: 3,215.01 kg (was 3,181.08 before the 0.87 steel-factor change; was 3,404.07 before the stair-geometry correction; was 2,597.01 before the z=3 slab-level fix — the ceiling slabs are floor-0 members)');
eq(bbs.bbsForFloor(flagBBS, 1).totalWeightKg, 3639.71, 'flagship floor 1: 3,639.71 kg (was 3,387.76 before the 0.87 steel-factor change; was 3,657.45 before the stair-geometry correction)');
eq(bbs.bbsForFloor(flagBBS, 2).totalWeightKg, 4639.87, 'flagship floor 2: 4,639.87 kg (was 4,425.10 before the 0.87 steel-factor change; was 4,772.94 before the stair-geometry correction; was 4,419.39 before the z=3 slab-level fix — the roof slabs carry heavier roof loads)');
check(r2([0, 1, 2].reduce(function (a, fi) { return a + bbs.bbsForFloor(flagBBS, fi).totalWeightKg; }, 0)) === flagBBS.totalWeightKg,
  'flagship: per-floor weights sum to the whole-project weight');
check([0, 1, 2].reduce(function (a, fi) { return a + bbs.bbsForFloor(flagBBS, fi).lines.length; }, 0) === flagBBS.lines.length,
  'flagship: per-floor line counts sum to the whole-project count');
// FAILED members are flagged, never drawn as passing: every line
// of a failed member carries failed = true.
{
  var badFailed = [];
  flagBBS.members.forEach(function (m) {
    if (!m.pass) {
      m.lines.forEach(function (l) { if (!l.failed) badFailed.push(l.mark); });
      if (!m.failReasons.length && !m.noSteelReason) badFailed.push(m.id + ': failed with no reason');
    }
  });
  check(badFailed.length === 0, 'flagship: every line of a FAILED member is flagged failed, with a reason' + (badFailed.length ? ' — ' + badFailed.slice(0, 3).join('; ') : ''));
  var failedMembers = flagBBS.members.filter(function (m) { return !m.pass; });
  console.log('  flagship failed members: ' + failedMembers.length + ' of ' + flagBBS.members.length);
}
// Transfer beams: all 19 no-geometry, no steel scheduled.
eq(flagBBS.members.filter(function (m) { return m.kind === 'transfer-beam'; }).length, 19, 'flagship: 19 transfer-beam members');
check(flagBBS.members.filter(function (m) { return m.kind === 'transfer-beam'; }).every(function (m) { return m.lines.length === 0 && m.noSteelReason; }),
  'flagship: every transfer beam has no steel and a stated reason');
// Transfer proposal: 0 accepted — nothing scheduled from it.
check(!flagBBS.members.some(function (m) { return /^NC/.test(m.id); }), 'flagship: no transfer-proposal column scheduled (0 accepted)');
check(flagBBS.notes.some(function (n) { return n.indexOf('only ACCEPTED points are scheduled') !== -1 && n.indexOf('0 accepted') !== -1; }),
  'flagship: BBS note states only accepted proposal points are scheduled (0 accepted)');
// Column starters: 22 ground-floor columns bent into footings.
eq(flagBBS.lines.filter(function (l) { return l.memberKind === 'column' && l.shape === '11'; }).length, 22,
  'flagship: 22 ground-floor column starters (shape 11 into the footing)');
// Stairs: 12 lines, all failed (the 6 flights fail geometry +
// deflection at H = 3000 mm, waist 150 mm — as in verify-stairs).
eq(flagBBS.lines.filter(function (l) { return l.memberKind === 'stair'; }).length, 12, 'flagship: 12 stair lines (6 flights x main + distribution)');
check(flagBBS.lines.filter(function (l) { return l.memberKind === 'stair'; }).every(function (l) { return l.failed; }),
  'flagship: every stair line is flagged FAILED');
// Footings: 22 pads x 2 directions.
eq(flagBBS.lines.filter(function (l) { return l.memberKind === 'footing'; }).length, 44, 'flagship: 44 footing lines (22 pads x 2 directions)');
// One member of each kind, recomputed independently from the
// design output (not from the BBS lines themselves).
{
  // A beam span whose midspan steel governs the bottom group
  // (support compression steel must not be the larger group here,
  // or the BBS line follows the compression bars, not mid.bars).
  var beam0 = flagRun.design.beams.find(function (e) {
    if (!e.design.mid || !e.design.mid.bars) return false;
    var a = e.design.mid.bars.area;
    var lc = e.design.left && e.design.left.compBars ? e.design.left.compBars.area : 0;
    var rc = e.design.right && e.design.right.compBars ? e.design.right.compBars.area : 0;
    return a >= lc && a >= rc;
  });
  var beamLine = findLine(flagBBS, 'F' + beam0.floorIndex + '-' + beam0.id + '-B1');
  var bd = beam0.design.mid.bars;
  eq(beamLine.lengthMm, Math.round(beam0.L * 1000) + 2 * 12 * bd.dia,
    'flagship beam ' + beam0.id + ': bottom length recomputed from the design (L + 2x12d)');
  eq(beamLine.count, bd.count, 'flagship beam ' + beam0.id + ': bottom count is the designed bar count');
  var col0 = flagRun.design.columns.find(function (e) { return e.floorIndex === 0 && e.design.bars; });
  var colLine = findLine(flagBBS, 'F0-' + col0.id + '-M1');
  var ft0 = flagRun.design.footings.footings.find(function (f) { return Math.abs(f.x - col0.x) <= 0.15 && Math.abs(f.y - col0.y) <= 0.15; });
  // Lap kind by the same net-tension rule the collation uses:
  // tension when max design moment exceeds N x min(b,h)/6.
  var mMax0 = Math.max((col0.design.designM && col0.design.designM.x) || 0, (col0.design.designM && col0.design.designM.y) || 0);
  var netTension0 = mMax0 > col0.design.N * Math.min(col0.design.b, col0.design.h) / 6;
  var lap = bbs.lapLength(col0.design.bars.dia, netTension0 ? 'tension' : 'compression', { fcu: 30 });
  eq(colLine.lengthMm, bbs.shapeLength('11', { A: 3000 + lap.mm, B: ft0.h - ft0.coverMm }, col0.design.bars.dia),
    'flagship column ' + col0.id + ': starter length recomputed from storey + lap + footing depth');
  var ftFirst = flagRun.design.footings.footings[0];
  var ftLine = findLine(flagBBS, 'F0-' + ftFirst.id + '-X1');
  eq(ftLine.lengthMm, ftFirst.L - 2 * ftFirst.coverMm, 'flagship footing ' + ftFirst.id + ': x steel recomputed (L - 2xcover)');
  eq(ftLine.count, ftFirst.xFlex.bars.nTotal, 'flagship footing ' + ftFirst.id + ': x steel count is the designed nTotal');
  var st0 = flagRun.design.stairs.stairs[0];
  var stLine = findLine(flagBBS, 'F' + st0.floorIndex + '-' + st0.id + '-M1');
  var devLen = Math.round(st0.design.runMm * st0.design.slope + st0.design.landMm);
  eq(stLine.lengthMm, devLen + 2 * 12 * st0.design.main.bars.dia,
    'flagship stair ' + st0.id + ': main length recomputed (developed length + 2x12d)');
  eq(stLine.count, Math.floor(st0.design.widthMm / st0.design.main.bars.spacing) + 1,
    'flagship stair ' + st0.id + ': main count recomputed from width and spacing');
  var sl0 = flagRun.design.slabs.find(function (e) { return e.design && e.design.positions.xMid && e.design.positions.xMid.bars; });
  var slLine = findLine(flagBBS, 'F' + sl0.floorIndex + '-' + sl0.id + '-X1');
  var xb = sl0.design.positions.xMid.bars;
  eq(slLine.lengthMm, Math.round(sl0.design.lx * 1000 + 2 * 12 * xb.dia),
    'flagship slab ' + sl0.id + ': bottom-x length recomputed (lx + 2x12d)');
  eq(slLine.count, Math.floor(sl0.design.ly * 1000 / xb.spacing) + 1,
    'flagship slab ' + sl0.id + ': bottom-x count recomputed from ly and spacing');
}
check(flagBBS.notes.some(function (n) { return n.indexOf('hanger bars') !== -1; }),
  'flagship: BBS notes say no continuous top steel (hanger bars) is designed');
check(flagBBS.notes.some(function (n) { return n.indexOf('Totals include FAILED members') !== -1; }),
  'flagship: BBS notes say totals include FAILED members');
// (b) Unresolved rooms and ground-bearing slabs are NOT BBS members:
// the sheet list and the BBS member list must agree exactly — a
// member with no steel and no panel is not a member.
check(!flagBBS.members.some(function (m) { return m.id.indexOf('room:') === 0; }),
  'flagship: no unresolved-room record is scheduled as a BBS member');
check(flagBBS.members.filter(function (m) { return m.kind === 'slab'; }).length === 19,
  'flagship: 19 slab members — the designed slabs only (15 ground-bearing ground-floor panels carry no steel and are not members; was 14 before the z=3 slab-level fix — the 5 ceiling slabs are now designed)');
check(flagBBS.notes.some(function (n) { return n.indexOf('Ground-bearing ground-floor slabs carry no reinforcement') !== -1; }),
  'flagship: BBS notes explain why ground-bearing slabs have no lines');
// (c) The unresolved-slab note renders values, never an object:
// unresolvedSlabs is an array of records — concatenating it used to
// print '[object Object]' once per record, on the Detailing page and
// in the BBS CSV.
{
  var unresNote = flagBBS.notes.filter(function (n) { return n.indexOf('Unresolved slab load') === 0; });
  eq(unresNote.length, 1, 'flagship: exactly one unresolved-slab note');
  check(unresNote[0].indexOf('[object Object]') === -1, 'flagship: unresolved-slab note has no [object Object]');
  check(unresNote[0].indexOf('14 item(s)') !== -1 && unresNote[0].indexOf('room:STAIRWELL') !== -1,
    'flagship: unresolved-slab note names the count and the rooms (14 items — STAIRWELL ×2, KITCHEN ×4, DINING ×4, TERRACE ×4; was 2 items, room:Unlabelled before the 1 Jan 2027 plan-drawing fix added the south-band rooms)');
  check(bbs.bbsToCSV(flagBBS).indexOf('[object Object]') === -1, 'flagship: BBS CSV has no [object Object]');
}
// Determinism: a second fresh run gives the same BBS.
{
  var run2 = runDesign(flagship, flagSettings);
  var B2nd = bbs.buildBBS(run2.design, bbsContext(run2));
  eq(B2nd.totalWeightKg, flagBBS.totalWeightKg, 'flagship: BBS is deterministic (second run, same total weight)');
  eq(JSON.stringify(B2nd.lines.map(function (l) { return l.mark; })), JSON.stringify(flagBBS.lines.map(function (l) { return l.mark; })),
    'flagship: BBS is deterministic (second run, same marks in the same order)');
}

/* ---------- CSV export ---------- */
console.log('\n== CSV export ==');
{
  var csv = bbs.bbsToCSV(flagBBS, 'Flagship');
  var rows = csv.split('\r\n').filter(function (r) { return r.length > 0; });
  check(rows[0].indexOf('BAR BENDING SCHEDULE') !== -1, 'CSV: title row');
  var dataRows = rows.filter(function (r) { return /^F[0-2]-/.test(r); });
  eq(dataRows.length, 611, 'CSV: 611 data rows (one per BBS line; was 613 before the 0.87 steel-factor change; was 581 before the z=3 slab-level fix)');
  check(rows.some(function (r) { return r.indexOf('TOTAL,7234,,11494.59') === 0; }), 'CSV: TOTAL row carries 7,234 bars and 11,494.59 kg (was 7,039 bars and 10,993.94 kg before the 0.87 steel-factor change; was 7,187 bars and 11,834.46 kg before the stair-geometry correction; was 6,276 bars and 10,673.85 kg before the z=3 slab-level fix)');
  check(rows.some(function (r) { return r.indexOf(flagBBS.lines[0].mark) === 0; }),
    'CSV: bar marks appear in the data rows (first line ' + flagBBS.lines[0].mark + ')');
  var floorCsv = bbs.bbsToCSV(bbs.bbsForFloor(flagBBS, 1), 'Flagship');
  check(floorCsv.indexOf('Floor 1') !== -1, 'CSV: per-floor file names its floor');
  check(floorCsv.split('\r\n').filter(function (r) { return /^F1-/.test(r); }).length === 206,
    'CSV: floor-1 file holds 206 data rows');
  check(!floorCsv.split('\r\n').some(function (r) { return /^F[02]-/.test(r); }),
    'CSV: floor-1 file holds no other floor’s lines');
}

/* ---------- report wiring (bbsSummary) ---------- */
console.log('\n== report wiring (bbsSummary) ==');
{
  var rep = reportMod.buildReport(flagship, flagRun.layouts, flagRun.loads, flagRun.design, null, flagBBS);
  check(!!rep.bbsSummary, 'report: bbsSummary present when the BBS is passed in');
  eq(rep.bbsSummary.totalWeightKg, 11494.59, 'report: bbsSummary total weight 11,494.59 kg (was 10,993.94 before the 0.87 steel-factor change; was 11,834.46 before the stair-geometry correction; was 10,673.85 before the z=3 slab-level fix)');
  eq(rep.bbsSummary.totalBars, 7234, 'report: bbsSummary 7,234 bars (was 7,039 before the 0.87 steel-factor change; was 7,187 before the stair-geometry correction; was 6,276 before the z=3 slab-level fix)');
  eq(rep.bbsSummary.failedWeightKg, 5655.76, 'report: bbsSummary FAILED weight 5,655.76 kg (was 5,357.23 before the 0.87 steel-factor change; was 6,089.14 before the stair-geometry correction; was 4,825.03 before the z=3 slab-level fix)');
  eq(rep.bbsSummary.toConfirmLines, 52, 'report: bbsSummary 52 lines to confirm');
  eq(rep.bbsSummary.totalsBySize.length, 7, 'report: bbsSummary totals for 7 bar sizes');
  eq(reportMod.walkTraced(rep).length, 0, 'report: every number traced (bbsSummary is plain numbers, never {value} traces)');
  var repNoBBS = reportMod.buildReport(flagship, flagRun.layouts, flagRun.loads, flagRun.design, null);
  eq(repNoBBS.bbsSummary, null, 'report: bbsSummary is null when no BBS is passed in (no crash)');
  var repF1 = reportMod.buildReport(flagship, flagRun.layouts, flagRun.loads, flagRun.design, { floorIndex: 1 }, flagBBS);
  eq(repF1.bbsSummary.scope, 'floor', 'report: per-floor report takes the floor slice of the same BBS');
  eq(repF1.bbsSummary.totalWeightKg, 3639.71, 'report: per-floor bbsSummary is floor 1 (3,639.71 kg) (was 3,387.76 before the 0.87 steel-factor change)');
  eq(reportMod.walkTraced(repF1).length, 0, 'report: per-floor report stays fully traced');
}

/* ---------- flagship, default settings (H8, 1 Jan 2027) ----------
   The six samples this loop ran are deleted. The same generic BBS
   invariants (lines, unique bar marks, per-floor weights/lines sum to
   the whole, every line weight recomputes) now run on the flagship
   under default settings — a different settings combination from the
   flagship block above (parking-F + bearing 150). */
console.log('\n== flagship, default settings ==');
[data.EXAMPLES[0]].forEach(function (ex) {
  var s = analysis.defaultSettings(ex.storeys.length);
  s.roof = { deadBuildUp: 4.6, access: false };
  var run = runDesign(ex, s);
  var B = bbs.buildBBS(run.design, bbsContext(run));
  console.log('  ' + ex.id + ': ' + B.lines.length + ' lines, ' + B.members.length + ' members, ' +
    B.totalWeightKg + ' kg, ' + B.totalBars + ' bars, ' + B.toConfirmCount + ' to-confirm');
  check(B.lines.length > 0, ex.id + ': BBS has lines');
  var seen = {};
  var dup = [];
  B.lines.forEach(function (l) { if (seen[l.mark]) dup.push(l.mark); seen[l.mark] = 1; });
  eq(dup.length, 0, ex.id + ': every bar mark is unique');
  var floorWeight = 0, floorLines = 0;
  for (var fi = 0; fi < ex.storeys.length; fi++) {
    var fb = bbs.bbsForFloor(B, fi);
    floorWeight = r2(floorWeight + fb.totalWeightKg);
    floorLines += fb.lines.length;
  }
  eq(floorWeight, B.totalWeightKg, ex.id + ': per-floor weights sum to the whole-project weight');
  eq(floorLines, B.lines.length, ex.id + ': per-floor line counts sum to the whole-project count');
  var bad = [];
  B.lines.forEach(function (l) {
    if (l.lengthMm == null && !l.toConfirm) bad.push(l.mark);
    if (l.lengthMm != null && r2(l.count * (l.lengthMm / 1000) * bbs.weightPerM(l.diaMm)) !== l.weightKg) bad.push(l.mark);
  });
  check(bad.length === 0, ex.id + ': every line weight recomputes' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
});

/* ---------- result ---------- */
console.log('\n' + passes + ' passed, ' + failures.length + ' failed.');
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
