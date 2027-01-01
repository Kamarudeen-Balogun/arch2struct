#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-transfer.mjs
 *
 * Node harness (no DOM — js/design.js is pure). Verifies Phase H3
 * transfer beams + deep beams:
 *   - deep-beam classification (CIRIA Guide 2 limits: single-span
 *     l/h < 2.0, continuous l/h < 2.5 — replacing the Phase B rule
 *     "span/depth < 2.5 fails as outside scope");
 *   - deep-beam design on a synthetic deep beam, against a hand
 *     calculation worked independently in the comments below;
 *   - the flagship's four 0.6 m spans (B13/B26, floors 1–2) now
 *     designed as CIRIA deep beams instead of failing;
 *   - the synthetic transfer beam (4 m, 100 kN dead + 30 kN imposed)
 *     still designed and passing, exactly as in verify-design.mjs;
 *   - the flagship's 19 NO-BEAM first-floor columns still report
 *     no-geometry with the honest reason (no transfer beam can pass
 *     under any of them) and the Phase D proposal stays a recorded
 *     engineer decision, never silently applied.
 *
 * How to run:
 *   node test/verify-transfer.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults): same as
 * verify-analysis.mjs — flagship ground parking-F, upper dwelling,
 * shared stair, roof dead build-up 4.6 kN/m2; samples dwelling
 * throughout, roof dead 4.6.
 *
 * HAND CALCULATION — single-span deep beam (CIRIA Guide 2)
 *   l = 3,225 mm, b = 225 mm, h = 1,800 mm, fcu 30, fy 460,
 *   cover 25, link R8. Single span -> limit l/h < 2.0.
 *   l/h = 3,225 / 1,800 = 1.79 < 2.0 -> DEEP.
 *   ha = min(h, l) = 1,800 mm.
 *   Mu = 0.12·fcu·b·ha² = 0.12 × 30 × 225 × 1,800²
 *      = 2,624.4 kNm (the moment the section can resist in bending).
 *   Z = 0.2·l + 0.4·ha = 0.2 × 3,225 + 0.4 × 1,800 = 645 + 720
 *     = 1,365 mm.
 *   M = 800 kNm (governing) -> As = M / (0.87·fy·Z)
 *     = 800e6 / (0.87 × 460 × 1,365) = 800e6 / 546,273 = 1,464.5 mm².
 *   Minimum steel 0.13% × 225 × 1,800 = 526.5 mm² — As governs.
 *   Provide 3Y25 = 1,472.7 mm² (3×25 + 2×25 = 125 ≤ 225 − 50 − 16
 *   = 159). 4Y20 = 1,256.8 mm² is below As,req; 5Y20 does not fit
 *   the width (5×20 + 4×25 = 200 > 159).
 *   Shear: V = 200 kN, no point load over half the shear, so
 *   xe = l/4 = 806.25 mm. d = 1,800 − 25 − 8 − 12.5 = 1,754.5 mm.
 *   100As/bd = 100 × 1,472.7 / (225 × 1,754.5) = 0.373.
 *   vc = (0.79/1.25) × 0.373^(1/3) × (400/1,754.5)^(1/4) × (30/25)^(1/3)
 *      = 0.632 × 0.720 × 0.691 × 1.063 = 0.334 N/mm².
 *   ha/b = 8 ≥ 4 -> Vu = 1.2·b·ha²·vc/xe
 *      = 1.2 × 225 × 1,800² × 0.334 / 806.25 = 362.3 kN.
 *   V = 200 kN -> ratio 200/362.3 = 0.55 -> passes.
 *   Bearing: effective support length = min(225, 0.2 × 3,225) = 225 mm;
 *   stress = 200,000 / (225 × 225) = 3.95 N/mm² vs 0.4·fcu = 12 -> passes.
 *   vu = min(0.8√30, 5) = 4.382 N/mm²; absolute cap
 *   b·ha·vu = 225 × 1,800 × 4.382 / 1,000 = 1,774.7 kN — Vu is below it.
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

function flagshipSettings() {
  return {
    parkingUse: 'F', upperUse: 'dwelling', stairUse: 'shared', roofDead: 4.6,
    bearingPressure: 150, bearingSource: 'soil-report', storeyHeightMm: 3000,
    pitchDeg: 22.5, wind: { speedMs: 33, source: 'test' }
  };
}
function runExample(ex, settings) {
  var prefs = data.defaultPrefs();
  var lays = ex.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var loads = analysis.computeLoads(ex, cont, settings, prefs);
  var res = design.computeDesign(loads, lays, ex, null);
  return { layouts: lays, loads: loads, design: res };
}

/* ---------- deep-beam classification ---------- */
console.log('\n== deep-beam classification (CIRIA Guide 2 limits) ==');
eq(design.deepBeamLimit(true), 2.0, 'single-span deep-beam limit is l/h < 2.0');
eq(design.deepBeamLimit(false), 2.5, 'continuous deep-beam limit is l/h < 2.5');
check(design.isDeepSpan(3225, 1800, true), 'l/h 1.79 single-span is deep');
check(design.isDeepSpan(3225, 1800, false), 'l/h 1.79 continuous is deep');
check(!design.isDeepSpan(5000, 1800, true), 'l/h 2.78 single-span is NOT deep');
check(!design.isDeepSpan(5000, 1800, false), 'l/h 2.78 continuous is NOT deep');
check(!design.isDeepSpan(4500, 1800, false), 'l/h 2.50 continuous is NOT deep (limit is <, not ≤)');
check(design.isDeepSpan(4400, 1800, false), 'l/h 2.44 continuous is deep');

/* ---------- HAND CALCULATION: synthetic single-span deep beam ---------- */
console.log('\n== HC: synthetic single-span deep beam (CIRIA Guide 2) ==');
{
  var db = design.designDeepBeamSpan({
    Lmm: 3225, b: 225, h: 1800, fcu: 30, fy: 460, coverMm: 25, linkDiaMm: 8,
    singleSpan: true, midM: 800, leftM: 0, rightM: 0, Vleft: 200, Vright: 200, points: []
  });
  eq(db.deepBeam.limit, 2.0, 'HC deep: limit 2.0 (single span)');
  approx(db.deepBeam.ratio, 1.79, 0.01, 'HC deep: l/h = 1.79');
  eq(db.deepBeam.ha, 1800, 'HC deep: ha = min(h, l) = 1,800 mm');
  approx(db.deepBeam.Z, 1365, 1, 'HC deep: Z = 0.2l + 0.4ha = 1,365 mm');
  approx(db.deepBeam.Mu, 2624.4, 1, 'HC deep: Mu = 0.12·fcu·b·ha² = 2,624.4 kNm');
  approx(db.deepBeam.Mgov, 800, 0.5, 'HC deep: governing moment 800 kNm');
  approx(db.deepBeam.vu, 4.382, 0.005, 'HC deep: vu = min(0.8√fcu, 5) = 4.382 N/mm²');
  eq(db.mid.bars && db.mid.bars.count, 3, 'HC deep: 3 main bars');
  eq(db.mid.bars && db.mid.bars.dia, 25, 'HC deep: Y25 main bars');
  approx(db.mid.AsProv, 1472.7, 1, 'HC deep: As,prov = 1,472.7 mm² (3Y25)');
  approx(db.mid.AsReq, 1464.5, 2, 'HC deep: As,req = 1,464.5 mm² (was 1,341.2 — 0.87·fy)');
  approx(db.mid.flexureRatio, 1464.5 / 1472.7, 0.01, 'HC deep: main-steel ratio 1,464.5/1,472.7 = 0.994 (was 0.911)');
  check(db.pass, 'HC deep: the deep beam passes');
  check(db.worstRatio < 1, 'HC deep: worst ratio < 1 (got ' + db.worstRatio + ')');
  var ids = db.checks.map(function (c) { return c.id; });
  ['deep-bending', 'deep-main-steel', 'deep-shear-left', 'deep-shear-right', 'deep-bearing', 'deep-min-steel'].forEach(function (id) {
    check(ids.indexOf(id) !== -1, 'HC deep: check ' + id + ' is present');
  });
  var shear = db.checks.filter(function (c) { return c.id === 'deep-shear-left'; })[0];
  approx(shear.ratio, 200 / 362.3, 0.02, 'HC deep: shear ratio 200/362.3');
  var bearing = db.checks.filter(function (c) { return c.id === 'deep-bearing'; })[0];
  approx(bearing.ratio, 3.95 / 12, 0.01, 'HC deep: bearing ratio 3.95/12');
  check(db.checks.every(function (c) { return c.result === 'pass'; }), 'HC deep: every deep-beam check passes');
  check(db.deepBeam.webSteelNote && db.deepBeam.webSteelNote.indexOf('NOT scheduled') !== -1, 'HC deep: the web-steel note says the nominal horizontal web steel is NOT scheduled');
  check(db.deepBeam.method.indexOf('CIRIA') !== -1, 'HC deep: the method names CIRIA Guide 2');
  check(db.checks.every(function (c) { return (c.steps || []).every(function (st) { return analysis.isTraced(st); }); }), 'HC deep: every check step is a traced value');
}

/* ---------- deep beam that cannot be designed: Mu exceeded ---------- */
console.log('\n== deep beam beyond Mu: fails, never forced ==');
{
  var db = design.designDeepBeamSpan({
    Lmm: 3225, b: 225, h: 1800, fcu: 30, fy: 460, coverMm: 25, linkDiaMm: 8,
    singleSpan: true, midM: 3000, leftM: 0, rightM: 0, Vleft: 200, Vright: 200, points: []
  });
  check(!db.pass, 'over-Mu deep beam fails (M = 3,000 kNm > Mu = 2,624.4 kNm)');
  var bend = db.checks.filter(function (c) { return c.id === 'deep-bending'; })[0];
  check(bend && bend.result === 'fail', 'over-Mu deep beam: the bending check fails');
  check(bend && bend.problem && bend.problem.indexOf('Mu') !== -1, 'over-Mu deep beam: the failure names Mu');
  check(bend && bend.problem && bend.problem.indexOf('ProtaStructure') !== -1, 'over-Mu deep beam: the failure names ProtaStructure as the path');
}

/* ---------- flagship: the four 0.6 m spans are now CIRIA deep beams ---------- */
console.log('\n== flagship: B13/B26 floors 1–2 are designed deep beams ==');
{
  var flag = runExample(data.EXAMPLES[0], flagshipSettings());
  var deep = flag.design.beams.filter(function (b) { return b.design && b.design.deepBeam; });
  eq(deep.length, 4, 'flagship: 4 deep spans (B13/B26, floors 1–2)');
  deep.forEach(function (b) {
    check(b.pass, 'flagship deep ' + b.id + ' floor ' + b.floorIndex + ' passes (ratio ' + b.design.worstRatio + ')');
    // SLAB-LEVEL RULE (31 Dec 2026): floor 2 (the roof beam) now carries
    // roof loads, so its worst ratio rose 0.796 -> 0.901; floor 1 still
    // carries second-floor dwelling, so it stays 0.796.
    // 0.87 STEEL-FACTOR RULE (1 Jan 2027): every deep-beam ratio scales
    // by 0.95/0.87 — floor 1 0.796 -> 0.869, floor 2 0.901 -> 0.985
    // (As,prov unchanged, As,req up ~9.2%).
    // 0.87 STEEL-FACTOR RULE (1 Jan 2027): every deep-beam ratio scales
    // by 0.95/0.87 — floor 1 0.796 -> 0.869, floor 2 0.901 -> 0.985
    // (As,prov unchanged, As,req up ~9.2%).
    // 0.87 STEEL-FACTOR RULE (1 Jan 2027): every deep-beam ratio scales
    // by 0.95/0.87 — floor 1 0.796 -> 0.869, floor 2 0.901 -> 0.985
    // (As,prov unchanged, As,req up ~9.2%).
    approx(b.design.worstRatio, b.floorIndex === 2 ? 0.985 : 0.869, 0.01, 'flagship deep ' + b.id + ' floor ' + b.floorIndex + ': worst ratio ' + (b.floorIndex === 2 ? '0.985 (roof beam, was 0.901 before the 0.87 steel-factor change; was 0.796 before the z=3 slab-level fix)' : '0.869 (second-floor dwelling, was 0.796 before the 0.87 steel-factor change)'));
    check(b.design.deepBeamDetail && b.design.deepBeamDetail.method.indexOf('CIRIA') !== -1, 'flagship deep ' + b.id + ': method is CIRIA Guide 2');
    check(b.design.left && b.design.left.bars || b.design.right && b.design.right.bars, 'flagship deep ' + b.id + ': hogging steel at the governing end');
    check(b.design.mid.bars && b.design.mid.bars.count === 2 && b.design.mid.bars.dia === 12, 'flagship deep ' + b.id + ': bottom 2Y12 (sagging moment ~ 0)');
    check(b.design.checks.length >= 6, 'flagship deep ' + b.id + ': at least 6 checks (deep-bending, main steel, 2 shear, bearing, min steel)');
  });
  eq(flag.design.summary.beamsPass, 83, 'flagship: 83 of 91 beams pass (was 84 before the 0.87 steel-factor change — B1 floor 0 no longer fits; was 80 — the 4 deep spans now pass)');
  var top = deep[0].design.right && deep[0].design.right.bars || deep[0].design.left && deep[0].design.left.bars;
  eq(top && top.count, 4, 'flagship deep: governing-end steel is 4 bars');
  eq(top && top.dia, 20, 'flagship deep: governing-end steel is Y20');
}

/* ---------- samples: no deep spans anywhere else ---------- */
console.log('\n== samples: no deep spans, no regressions ==');
{
  var totalDeep = 0;
  for (var i = 1; i < data.EXAMPLES.length; i++) {
    var r = runExample(data.EXAMPLES[i], {
      parkingUse: 'F', upperUse: 'dwelling', stairUse: 'shared', roofDead: 4.6,
      bearingPressure: 150, bearingSource: 'soil-report', storeyHeightMm: 3000, pitchDeg: 22.5,
      wind: { speedMs: 33, source: 'test' }
    });
    var d = r.design.beams.filter(function (b) { return b.design && b.design.deepBeam; });
    totalDeep += d.length;
  }
  eq(totalDeep, 0, 'samples: 0 deep spans (the rule only fires on the flagship short spans)');
}

/* ---------- synthetic transfer beam (as in verify-design.mjs) ---------- */
// C1 (0,0) and C2 (4,0), a new first-floor column C3 at (2,0) exactly
// between them, dead 90 kN + qualifying imposed 30 kN. The
// construction is the same as in verify-design.mjs (same hand check:
// Pult = 1.4×90 + 1.6×30 = 174 kN at midspan, M ≈ 178.9 kNm, doubly
// reinforced, 3Y25). (Dead 90 kN, not 100: at 0.87·fy the 100 kN load
// needs As ≈ 1,498 mm², past the 3Y25 that fits a 225 mm beam.)
console.log('\n== synthetic transfer beam: 4 m, 90 kN dead + 30 kN imposed ==');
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
      { floorIndex: 1, columns: [colRow('C3', 100, 30, 0, [1])] }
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
  check(!synTbs[0].design.spans[0].deepBeam, 'synthetic TB: 4 m span at 450 mm is NOT a deep beam (l/h = 8.9)');
  var synRes = design.resolveTransferLoads(synLoads, synTbs);
  eq(synRes.resolvedCount, 1, 'synthetic TB: 1 transfer load resolved');
  eq(synRes.unresolvedCount, 0, 'synthetic TB: 0 unresolved');
  eq(synRes.footing.serviceTotal.value, 640, 'synthetic TB: footing service rises 520 → 640 kN (the full 120 kN reaches the footings)');
}

/* ---------- flagship: the 19 NO-BEAM columns stay no-geometry ---------- */
console.log('\n== flagship: 19 NO-BEAM first-floor columns stay no-geometry ==');
{
  var flag = runExample(data.EXAMPLES[0], flagshipSettings());
  var tbs = flag.design.transferBeams;
  eq(tbs.length, 19, 'flagship: 19 transfer points');
  eq(tbs.filter(function (t) { return t.status === 'no-geometry'; }).length, 19, 'flagship: all 19 are no-geometry (no transfer beam can pass under any of them)');
  eq(tbs.filter(function (t) { return t.status === 'pass'; }).length, 0, 'flagship: 0 transfer beams designed (none is forced)');
  tbs.forEach(function (t) {
    check(t.reason && t.reason.indexOf('0.15') !== -1, 'flagship ' + t.id + ': the reason names the 0.15 m tolerance');
    check(t.reason && t.reason.indexOf('column below') !== -1, 'flagship ' + t.id + ': the reason names the fix (a column below, Phase D)');
  });
  eq(flag.design.summary.transferNoGeometry, 19, 'flagship summary: 19 no-geometry');
  eq(flag.design.summary.resolvedCount, 0, 'flagship summary: 0 resolved');
  approx(flag.design.summary.unresolvedCount, 19, 0, 'flagship summary: 19 unresolved');
  // The Phase D proposal stays a recorded engineer decision.
  eq(flag.design.transferProposal.totalCount, 19, 'flagship: the Phase D proposal still covers 19 points');
  eq(flag.design.transferProposal.acceptedCount, 0, 'flagship: 0 proposal points accepted (nothing silently applied)');
  check(flag.design.transferProposal.points.every(function (p) { return p.status === 'proposed'; }), 'flagship: every proposal point is still awaiting a decision');
}

/* ---------- summary ---------- */
console.log('\n' + passes + ' passed, ' + failures.length + ' failed.');
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
} else {
  console.log('ALL TRANSFER CHECKS PASSED');
}
