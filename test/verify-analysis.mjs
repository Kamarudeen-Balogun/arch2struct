#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-analysis.mjs
 *
 * Node harness (no DOM — js/analysis.js is pure). Verifies Phase A
 * (loads + takedown, spec §3) against:
 *   - TWO hand calculations worked independently in the comments below
 *     (one two-way panel, one one-way panel) and asserted exactly;
 *   - the flagship (22/26/26 columns, 27/32/32 beams): panels
 *     resolve where the plan closes them, the load balance closes
 *     to ~0, and nothing invents a load path (unresolved items
 *     stay unresolved). (H8, 1 Jan 2027: the six hand-built
 *     samples this also ran over are deleted — the flagship is
 *     the only example left, and it does NOT resolve every room:
 *     the south-band upper rooms are unresolved, asserted as
 *     measured below.)
 *
 * How to run:
 *   node test/verify-analysis.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults):
 *   - flagship: ground floor use parking-F (2.5 kN/m2), upper floors
 *     dwelling (1.5), shared stair (3.0), roof dead build-up 4.6 kN/m2
 *     (150 mm slab 3.6 + finishes 1.0 — entered for the test, not a
 *     site default: the site never invents a roof build-up).
 *
 * HAND CALCULATION 1 — two-way panel, single storey, 6.0 x 4.0 m
 *   Columns C1(0,0) C2(6,0) C3(6,4) C4(0,4); beams on all four sides;
 *   walls on all four sides; one room, dwelling; slab 150 mm;
 *   finishes 1.0; fcu 30; fy 460; column 225x225; beam 225x450.
 *   Panel: lx 4.0, ly 6.0, ratio 1.5 < 2 -> two-way. Area 24 m2.
 *   Slab Gk = 0.15 x 24 + 1.0 = 3.6 + 1.0 = 4.6 kN/m2. Qk = 1.5.
 *   w(service) = 6.1 kN/m2 -> panel 146.4 kN.
 *   w(ultimate) = 1.4 x 4.6 + 1.6 x 1.5 = 6.44 + 2.4 = 8.84 -> 212.16 kN.
 *   Two-way 45-degree yield-line: long side (6 m) gets lx(2ly-lx)/4 =
 *   4 x 8 / 4 = 8 m2 (1/3 of the panel); short side (4 m) gets
 *   lx^2/4 = 4 m2 (1/6).
 *   Long beam: slab dead 4.6 x 8 = 36.8, slab imp 1.5 x 8 = 12.0;
 *     wall 3.0 x (3.0 - 0.45) x 6 = 7.65 x 6 = 45.9;
 *     self 0.225 x 0.45 x 24 x 6 = 2.43 x 6 = 14.58.
 *     Dead total 36.8 + 45.9 + 14.58 = 97.28; end reaction (service)
 *     = 97.28/2 + 12.0/2 = 48.64 + 6.0 = 54.64 kN.
 *     Ultimate = 1.4 x 48.64 + 1.6 x 6.0 = 68.096 + 9.6 = 77.696 kN.
 *   Short beam: slab dead 4.6 x 4 = 18.4, imp 1.5 x 4 = 6.0;
 *     wall 7.65 x 4 = 30.6; self 2.43 x 4 = 9.72.
 *     Dead total 18.4 + 30.6 + 9.72 = 58.72; end reaction (service)
 *     = 29.36 + 3.0 = 32.36 kN.
 *     Ultimate = 1.4 x 29.36 + 1.6 x 3.0 = 41.104 + 4.8 = 45.904 kN.
 *   Corner column C1: beams 54.64 + 32.36 = 87.0 service;
 *     column self 0.225^2 x 3.0 x 24 = 3.645 kN.
 *     Service total = 90.645 kN. Gk = 48.64 + 29.36 + 3.645 = 81.645;
 *     Qk = 6.0 + 3.0 = 9.0. Ultimate = 1.4 x 81.645 + 1.6 x 9.0
 *     = 114.303 + 14.4 = 128.703 kN.
 *     Slab area carried = 24 x (1/3 / 2 + 1/6 / 2) = 24 x 1/4 = 6.0 m2.
 *     Floors carried = 0 -> Table 2 reduction 0%.
 *
 * HAND CALCULATION 2 — one-way panel, single storey, 8.0 x 3.0 m
 *   Same build-up; panel lx 3.0, ly 8.0, ratio 2.67 >= 2 -> one-way.
 *   Panel total service 146.4 kN; each long beam gets half = 73.2
 *   (dead 4.6 x 12 = 55.2, imp 1.5 x 12 = 18.0). Short beams get 0 slab.
 *   Long beam: wall 7.65 x 8 = 61.2; self 2.43 x 8 = 19.44.
 *     Dead total 55.2 + 61.2 + 19.44 = 135.84; end reaction (service)
 *     = 67.92 + 9.0 = 76.92 kN.
 *   Short beam: wall 7.65 x 3 = 22.95; self 2.43 x 3 = 7.29.
 *     Dead total 30.24; end reaction (service) = 15.12 kN.
 *   Corner column: 76.92 + 15.12 = 92.04 + 3.645 = 95.685 kN service.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const analysis = require(join(ROOT, 'js', 'analysis.js'));

const failures = [];
let passes = 0;
function check(cond, msg) {
  if (cond) { passes++; console.log('  PASS  ' + msg); }
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function approx(actual, expected, tol, msg) {
  check(Math.abs(actual - expected) <= tol, msg + ' (expected ' + expected + ', got ' + actual + ')');
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + expected + ', got ' + actual + ')');
}

const prefs = data.defaultPrefs();

/* ---------- traceability walker ----------
 * Every number in the takedown rows, the beam lines and the totals must
 * sit inside a traced value ({ value, source, formula, clause, inputs })
 * — as its .value or inside its .inputs[].value. Plain numbers are
 * allowed ONLY for geometry (positions, corners, distances along a beam)
 * and for counts/indices (floorIndex, spanIndex, floorsCarried). */
const GEO_KEYS = new Set(['x', 'y', 'x1', 'y1', 'x2', 'y2', 'corners', 'centroid', 'from', 'to', 'at', 'a', 'lx', 'ly', 'ratio', 'area', 'length', 'floorIndex', 'spanIndex', 'floorsCarried', 'qualifyingFloors', 'index', 'wallIndex', 'roomIndex']);
function walkTraced(node, path, inTraced) {
  if (node === null || node === undefined) return;
  if (typeof node === 'number') {
    if (!inTraced) {
      check(false, 'Bare number at ' + path + ' = ' + node + ' — every report figure must be traced');
    }
    return;
  }
  if (Array.isArray(node)) {
    node.forEach(function (v, i) { walkTraced(v, path + '[' + i + ']', inTraced); });
    return;
  }
  if (typeof node === 'object') {
    if (analysis.isTraced(node)) {
      // Inside a traced value: .value is the figure; .inputs hold named
      // numbers (also traced by construction — recurse as traced).
      walkTraced(node.value, path + '.value', true);
      (node.inputs || []).forEach(function (ip, i) {
        if (typeof ip.value === 'number') return; // named input, allowed
        walkTraced(ip.value, path + '.inputs[' + i + ']', true);
      });
      return;
    }
    Object.keys(node).forEach(function (k) {
      if (GEO_KEYS.has(k)) return;
      walkTraced(node[k], path + '.' + k, inTraced);
    });
  }
}

/* ---------- synthetic single-room project ---------- */
function synthProject(lx, ly) {
  // One rectangular room, columns at the corners, beams + walls on all
  // four sides. lx = short side (x), ly = long side (y)? No — x runs
  // 0..lx along the bottom, y runs 0..ly up the side. Panel lx/ly are
  // derived from the edge lengths, so orientation does not matter.
  var floor = {
    name: 'Ground floor', level: 0, height: 3.0,
    walls: [
      { x1: 0, y1: 0, x2: lx, y2: 0 },
      { x1: lx, y1: 0, x2: lx, y2: ly },
      { x1: lx, y1: ly, x2: 0, y2: ly },
      { x1: 0, y1: ly, x2: 0, y2: 0 }
    ],
    rooms: [{ name: 'Room', type: 'Unlabelled', polygon: [[0, 0], [lx, 0], [lx, ly], [0, ly]], labelAt: [lx / 2, ly / 2] }]
  };
  var layout = {
    columns: [
      { id: 'C1', x: 0, y: 0, floor: 0, status: 'continuing', size: [225, 225] },
      { id: 'C2', x: lx, y: 0, floor: 0, status: 'continuing', size: [225, 225] },
      { id: 'C3', x: lx, y: ly, floor: 0, status: 'continuing', size: [225, 225] },
      { id: 'C4', x: 0, y: ly, floor: 0, status: 'continuing', size: [225, 225] }
    ],
    beams: [
      { id: 'B1', x1: 0, y1: 0, x2: lx, y2: 0, floor: 0, size: [225, 450], span: lx },
      { id: 'B2', x1: lx, y1: 0, x2: lx, y2: ly, floor: 0, size: [225, 450], span: ly },
      { id: 'B3', x1: lx, y1: ly, x2: 0, y2: ly, floor: 0, size: [225, 450], span: lx },
      { id: 'B4', x1: 0, y1: ly, x2: 0, y2: 0, floor: 0, size: [225, 450], span: ly }
    ],
    warnings: [], stats: {}
  };
  return { project: { name: 'Synthetic', storeys: [floor] }, layouts: [layout] };
}

console.log('\n== hand calculation 1 — two-way panel 6.0 x 4.0 m ==');
{
  var s = synthProject(6, 4);
  var settings = analysis.defaultSettings(1);
  // A single ground floor slab is ground-bearing by default, so the hand
  // calculation opts in to a carried slab (groundSlabCarried) — otherwise
  // the slab load correctly never reaches the beams.
  settings.groundSlabCarried = true;
  var res = analysis.computeLoads(s.project, s.layouts, settings, prefs);
  var fl = res.perFloor[0];
  eq(fl.panels.length, 1, 'one panel detected');
  eq(fl.panels[0].type, 'two-way', 'panel is two-way (ly/lx 1.5 < 2)');
  approx(fl.panels[0].ratio, 1.5, 0.01, 'panel ratio 1.5');
  approx(fl.panels[0].area, 24, 0.01, 'panel area 24 m2');
  eq(fl.unresolvedRooms.length, 0, 'no unresolved rooms');
  var longBeam = fl.beams.find(function (b) { return b.length.value === 6; });
  var shortBeam = fl.beams.find(function (b) { return b.length.value === 4; });
  check(!!longBeam && !!shortBeam, 'long (6 m) and short (4 m) beams found');
  approx(longBeam.reactionLeft.service.value, 54.64, 0.01, 'HAND CALC: long beam end reaction (service) 54.64 kN');
  approx(longBeam.reactionLeft.ultimate.value, 77.696, 0.01, 'HAND CALC: long beam end reaction (ultimate) 77.696 kN');
  approx(longBeam.slabDead.value, 36.8, 0.01, 'long beam slab dead 36.8 kN');
  approx(longBeam.slabImp.value, 12.0, 0.01, 'long beam slab imposed 12.0 kN');
  approx(longBeam.wallDead.value, 45.9, 0.01, 'long beam wall load 45.9 kN');
  approx(longBeam.selfWeight.value, 14.58, 0.01, 'long beam self-weight 14.58 kN');
  approx(shortBeam.reactionLeft.service.value, 32.36, 0.01, 'HAND CALC: short beam end reaction (service) 32.36 kN');
  approx(shortBeam.reactionLeft.ultimate.value, 45.904, 0.01, 'HAND CALC: short beam end reaction (ultimate) 45.904 kN');
  var c1 = fl.columns.find(function (c) { return c.id === 'C1'; });
  approx(c1.serviceLoad.value, 90.645, 0.01, 'HAND CALC: corner column service load 90.645 kN');
  approx(c1.ultimateLoad.value, 128.703, 0.01, 'HAND CALC: corner column ultimate load 128.703 kN');
  approx(c1.gk.value, 81.645, 0.01, 'corner column Gk 81.645 kN');
  approx(c1.qk.value, 9.0, 0.01, 'corner column Qk 9.0 kN');
  approx(c1.slabArea.value, 6.0, 0.01, 'corner column slab area 6.0 m2');
  eq(c1.reductionPct.value, 0, 'single storey: Table 2 reduction 0%');
  approx(res.totals.balanceResidual.value, 0, 0.05, 'load balance closes to ~0');
  // Pattern loading: all-spans governs for tributary reactions.
  eq(longBeam.patternCases.left.governing, 'all spans loaded', 'pattern: all spans loaded governs');
  check(longBeam.patternCases.left.all.value >= longBeam.patternCases.left.odd.value, 'pattern: all >= alternate (odd)');
  // Roof: no build-up entered -> excluded, warned.
  check(res.warnings.some(function (w) { return w.indexOf('Roof dead load has not been entered') !== -1; }), 'roof dead load missing -> warned, not invented');
  // Finishes per room type: a per-use value beats the per-floor/global one.
  var sF = synthProject(6, 4);
  var fSettings = analysis.defaultSettings(1);
  fSettings.groundSlabCarried = true;
  fSettings.finishesByUse = { dwelling: 2.0 };
  var fRes = analysis.computeLoads(sF.project, sF.layouts, fSettings, prefs);
  var fBeam = fRes.perFloor[0].beams.find(function (b) { return b.length.value === 6; });
  approx(fBeam.slabDead.value, 44.8, 0.01, 'finishes per room type: dwelling 2.0 -> slab dead (3.6 + 2.0) x 8 = 44.8 kN');
}

console.log('\n== hand calculation 2 — one-way panel 8.0 x 3.0 m ==');
{
  var s2 = synthProject(8, 3);
  var settings2 = analysis.defaultSettings(1);
  settings2.groundSlabCarried = true; // carried slab, see hand calc 1
  var res2 = analysis.computeLoads(s2.project, s2.layouts, settings2, prefs);
  var fl2 = res2.perFloor[0];
  eq(fl2.panels[0].type, 'one-way', 'panel is one-way (ly/lx 2.67 >= 2)');
  var long2 = fl2.beams.find(function (b) { return b.length.value === 8; });
  var short2 = fl2.beams.find(function (b) { return b.length.value === 3; });
  approx(long2.reactionLeft.service.value, 76.92, 0.01, 'HAND CALC: one-way long beam end reaction (service) 76.92 kN');
  approx(long2.slabImp.value, 18.0, 0.01, 'one-way long beam slab imposed 18.0 kN (half the panel)');
  approx(short2.slabDead.value, 0, 0.01, 'one-way short beam carries no slab load');
  var c12 = fl2.columns.find(function (c) { return c.id === 'C1'; });
  approx(c12.serviceLoad.value, 95.685, 0.01, 'HAND CALC: one-way corner column service load 95.685 kN');
  approx(res2.totals.balanceResidual.value, 0, 0.05, 'load balance closes to ~0');
}

console.log('\n== three-storey synthetic — Table 2 reduction, beams unreduced ==');
{
  // Three identical 6x4 floors, columns aligned. The ground-floor slab is
  // ground-bearing, so the ground column carries the first + second floor
  // imposed loads = 2 floors carried -> 10% reduction. The beams still take
  // the FULL imposed load (Table 2 is columns/foundations only).
  var one = synthProject(6, 4);
  var floors = [0, 1, 2].map(function (i) {
    return Object.assign({}, one.project.storeys[0], { name: ['Ground floor', 'First floor', 'Second floor'][i], level: i });
  });
  var layouts = [0, 1, 2].map(function (i) {
    var lay = JSON.parse(JSON.stringify(one.layouts[0]));
    lay.columns.forEach(function (c) { c.floor = i; });
    lay.beams.forEach(function (b) { b.floor = i; });
    return lay;
  });
  var three = { project: { name: 'Synthetic 3-storey', storeys: floors }, layouts: layouts };
  var res3 = analysis.computeLoads(three.project, three.layouts, analysis.defaultSettings(3), prefs);
  var ground = res3.perFloor[0];
  var first = res3.perFloor[1];
  var second = res3.perFloor[2];
  var gC1 = ground.columns.find(function (c) { return c.id === 'C1'; });
  var fC1 = first.columns.find(function (c) { return c.id === 'C1'; });
  var sC1 = second.columns.find(function (c) { return c.id === 'C1'; });
  eq(gC1.floorsCarried, 2, 'ground column carries 2 floors (first + second; ground slab is ground-bearing)');
  eq(gC1.reductionPct.value, 10, 'ground column: Table 2 reduction 10%');
  approx(gC1.qk.value, 18.0, 0.01, 'ground column Qk unreduced 18.0 kN (9.0 per carried floor)');
  approx(gC1.qkReduced.value, 16.2, 0.01, 'ground column Qk reduced 16.2 kN');
  // SLAB-LEVEL RULE (31 Dec 2026): a slab carries the loads of the floor
  // that stands ON it — the z=3 ceiling carries the first floor, the z=6
  // panels the second floor, the z=9 panels roof only. So the first-floor
  // column carries only the second floor (1 qualifying floor, 0%) and the
  // second-floor column carries roof only (0 qualifying floors, 0%) — the
  // first floor's load reaches the ground column through the ceiling, not
  // through the first-floor column. (Before the fix, every floor's panels
  // carried that floor's own loads, so the first-floor column carried 2
  // floors and the second-floor column 1.)
  eq(fC1.floorsCarried, 1, 'first-floor column carries 1 qualifying floor (second only — the first floor stands on the z=3 ceiling, carried by the ground column)');
  eq(fC1.reductionPct.value, 0, 'first-floor column: Table 2 reduction 0% (1 qualifying floor)');
  eq(sC1.floorsCarried, 0, 'second-floor column carries 0 qualifying floors (roof only — roof imposed is never reduced)');
  eq(sC1.reductionPct.value, 0, 'second-floor column: Table 2 reduction 0%');
  // BEAMS UNREDUCED: the first-floor beam (z=6) now carries the second
  // floor's dwelling imposed in full (12.0 kN); the second-floor beam
  // (z=9) carries roof only — slab imposed 0, roof imposed 6.0 kN.
  var fBeam = first.beams.find(function (b) { return b.length.value === 6; });
  approx(fBeam.slabImp.value, 12.0, 0.01, 'BEAMS UNREDUCED: first-floor long beam slab imposed is the full 12.0 kN (second floor dwelling)');
  approx(fBeam.reactionLeft.ultimate.value, 77.696, 0.01, 'beam ultimate uses the FULL imposed load (moments use unreduced, cl. 6.2 NOTE)');
  var sBeam = second.beams.find(function (b) { return b.length.value === 6; });
  approx(sBeam.slabImp.value, 0, 0.01, 'second-floor long beam slab imposed is 0 (it carries roof, not dwelling)');
  approx(sBeam.roofImp.value, 6.0, 0.01, 'second-floor long beam roof imposed is the full 6.0 kN (0.75 x 8)');
  check(gC1.serviceLoad.value > fC1.serviceLoad.value && fC1.serviceLoad.value > sC1.serviceLoad.value, 'accumulation grows downward: ground > first > second');
  approx(res3.totals.balanceResidual.value, 0, 0.05, 'load balance closes to ~0');
}

console.log('\n== three-storey synthetic — Table 2, categories A–D only (cl. 6.1) ==');
{
  // Same three 6x4 floors, but the FIRST floor is parking (category F,
  // 2.5 kN/m2) and the second is dwelling. The ground column carries
  // parking imposed from the first floor and dwelling imposed from the
  // second — but Table 2 (BS 6399-1 cl. 6.1/6.2) reduces ONLY the
  // qualifying part (categories A–D) and counts ONLY the qualifying
  // floors. Old (Phase A) behaviour reduced ALL imposed by 10% for
  // "2 floors carried"; the fix gives 0% (1 qualifying floor) and
  // leaves the parking 15.0 kN at full value.
  // Corner column shares (two-way 6x4 panel, 24 m2): dwelling 1.5 ->
  // 9.0 kN per floor; parking 2.5 -> 15.0 kN per floor.
  var oneP = synthProject(6, 4);
  var floorsP = [0, 1, 2].map(function (i) {
    return Object.assign({}, oneP.project.storeys[0], { name: ['Ground floor', 'First floor', 'Second floor'][i], level: i });
  });
  var layoutsP = [0, 1, 2].map(function (i) {
    var lay = JSON.parse(JSON.stringify(oneP.layouts[0]));
    lay.columns.forEach(function (c) { c.floor = i; });
    lay.beams.forEach(function (b) { b.floor = i; });
    return lay;
  });
  var threeP = { project: { name: 'Synthetic 3-storey parking', storeys: floorsP }, layouts: layoutsP };
  var setP = analysis.defaultSettings(3);
  setP.floorUses = ['dwelling', 'parking-F', 'dwelling'];
  var resP = analysis.computeLoads(threeP.project, threeP.layouts, setP, prefs);
  var gP = resP.perFloor[0].columns.find(function (c) { return c.id === 'C1'; });
  var fP = resP.perFloor[1].columns.find(function (c) { return c.id === 'C1'; });
  var sP = resP.perFloor[2].columns.find(function (c) { return c.id === 'C1'; });
  eq(gP.floorsCarried, 1, 'TABLE 2 FIX: ground column carries 1 QUALIFYING floor (second, dwelling) — the parking floor does not count');
  eq(gP.reductionPct.value, 0, 'TABLE 2 FIX: ground column reduction 0% (1 qualifying floor), not 10%');
  approx(gP.qk.value, 9.0, 0.01, 'TABLE 2 FIX: ground column qualifying Qk 9.0 kN (dwelling only)');
  approx(gP.qkNonReducible.value, 15.0, 0.01, 'TABLE 2 FIX: ground column non-qualifying Qk 15.0 kN (parking, full value)');
  approx(gP.qkReduced.value, 9.0, 0.01, 'TABLE 2 FIX: reduced Qk = 9.0 kN — the parking 15.0 kN is NOT reduced');
  approx(gP.ultimateLoadReduced.value, 1.4 * gP.gk.value + 1.6 * (9.0 + 15.0 + gP.qkRoof.value), 0.05, 'TABLE 2 FIX: reduced ultimate = 1.4Gk + 1.6(Qk qualifying reduced + Qk non-qualifying + roof Qk)');
  eq(fP.floorsCarried, 1, 'TABLE 2 FIX: first-floor column carries 1 qualifying floor (second)');
  approx(fP.qk.value, 9.0, 0.01, 'TABLE 2 FIX: first-floor column qualifying Qk 9.0 kN (second floor, dwelling)');
  // SLAB-LEVEL RULE (31 Dec 2026): the first floor's parking load stands
  // on the z=3 ceiling, carried by the GROUND column — the first-floor
  // column never sees it, so its non-qualifying Qk is 0 (was 15.0 when
  // the z=6 panels carried the first floor's own loads).
  approx(fP.qkNonReducible.value, 0, 0.01, 'TABLE 2 FIX: first-floor column non-qualifying Qk 0 kN (the parking load is on the z=3 ceiling, carried by the ground column)');
  // The second-floor column carries roof only now (the second floor's
  // dwelling load is on the z=6 panels, carried by the first-floor
  // column), so its qualifying Qk is 0 (was 9.0).
  approx(sP.qk.value, 0, 0.01, 'TABLE 2 FIX: second-floor column qualifying Qk 0 kN (roof only — the second floor stands on the z=6 panels)');
  eq(sP.floorsCarried, 0, 'TABLE 2 FIX: second-floor column carries 0 qualifying floors (roof only)');
  // Beams still take the FULL load (Table 2 never touches beams) — but the
  // parking load is now on the GROUND beam (z=3 ceiling), and the
  // first-floor beam (z=6) carries the second floor's dwelling in full.
  var gBeam = resP.perFloor[0].beams.find(function (b) { return b.length.value === 6; });
  approx(gBeam.slabImp.value, 20.0, 0.01, 'TABLE 2 FIX: ground long beam slab imposed is the full parking load (2.5 x 8 = 20.0 kN, via the z=3 ceiling)');
  approx(gBeam.slabImpNonReducible.value, 20.0, 0.01, 'TABLE 2 FIX: the beam parking load is recorded non-reducible');
  approx(gBeam.slabImpReducible.value, 0, 0.01, 'TABLE 2 FIX: no reducible imposed on the parking (ground) beam');
  var pBeam = resP.perFloor[1].beams.find(function (b) { return b.length.value === 6; });
  approx(pBeam.slabImp.value, 12.0, 0.01, 'TABLE 2 FIX: first-floor long beam slab imposed is the full dwelling load (1.5 x 8 = 12.0 kN, second floor)');
  approx(pBeam.slabImpReducible.value, 12.0, 0.01, 'TABLE 2 FIX: the first-floor beam dwelling load is reducible');
  approx(pBeam.slabImpNonReducible.value, 0, 0.01, 'TABLE 2 FIX: no non-reducible imposed on the first-floor beam');
  approx(resP.totals.balanceResidual.value, 0, 0.05, 'TABLE 2 FIX: load balance still closes to ~0');
}

console.log('\n== standards: cover, reduction, wind, category G ==');
{
  var cov = analysis.coverFor('Mild', 30);
  check(cov.permitted && cov.coverMm === 25, 'cover C30 / Mild = 25 mm (BS 8110 Table 3.3)');
  var cov2 = analysis.coverFor('Moderate', 30);
  check(!cov2.permitted && cov2.lowestGrade === 35 && cov2.message.indexOf('C30 is not permitted for Moderate exposure') !== -1, 'cover C30 / Moderate is a teaching flag, lowest grade C35');
  check(analysis.coverFor('Severe', 40).coverMm === 40, 'cover C40 / Severe = 40 mm');
  check(analysis.coverFor('Most severe', 50).coverMm === 50, 'cover C50 / Most severe = 50 mm');
  eq(analysis.reductionFor(1), 0, 'Table 2: 1 floor -> 0%');
  eq(analysis.reductionFor(2), 0.10, 'Table 2: 2 floors -> 10%');
  eq(analysis.reductionFor(3), 0.20, 'Table 2: 3 floors -> 20%');
  eq(analysis.reductionFor(4), 0.30, 'Table 2: 4 floors -> 30%');
  eq(analysis.reductionFor(5), 0.40, 'Table 2: 5 floors -> 40%');
  eq(analysis.reductionFor(10), 0.40, 'Table 2: 10 floors -> 40%');
  eq(analysis.reductionFor(11), 0.50, 'Table 2: over 10 floors -> 50%');
  var w0 = analysis.windStatus(analysis.defaultSettings(1));
  check(w0.state === 'missing' && w0.blocked, 'wind missing -> wind checks BLOCKED, no speed invented');
  var sNg = analysis.defaultSettings(1);
  sNg.wind.notGoverning = true;
  var w1 = analysis.windStatus(sNg);
  check(w1.state === 'not-governing' && !w1.blocked, 'wind "not governing" recorded as an assumption');
  var sW = analysis.defaultSettings(1);
  sW.wind.speedMs = 28; sW.wind.source = 'BS 6399-2 map';
  check(analysis.windStatus(sW).state === 'entered', 'wind speed + source entered');
  // Category G: no default.
  var g = synthProject(6, 4);
  var gs = analysis.defaultSettings(1);
  gs.floorUses = ['parking-G'];
  var gres = analysis.computeLoads(g.project, g.layouts, gs, prefs);
  eq(gres.perFloor[0].panels[0].qk, null, 'parking category G: no imposed load default');
  check(gres.warnings.some(function (w) { return w.indexOf('to be determined') !== -1; }), 'category G warns "to be determined", asks the engineer');
  // 150 mm wall: derived, labelled, never presented as published.
  var wt = analysis.WALL_TYPES['sandcrete-150'];
  check(wt.weight === 2.4 && wt.derived === true && wt.verified === false, '150 mm wall 2.4 kN/m2 is DERIVED with its working, not a published value');
  eq(analysis.WALL_TYPES['sandcrete-225'].weight, 3.0, '225 mm sandcrete wall 3.0 kN/m2 (verified)');
  // Deviations warn by name but stay allowed.
  var dv = analysis.defaultSettings(1);
  dv.finishes = 0.5; dv.fcu = 25;
  var dw = analysis.validateSettings(dv);
  check(dw.some(function (w) { return w.indexOf('below the standard 1 kN/m²') !== -1; }), 'finishes below 1.0 warns by name');
  check(dw.some(function (w) { return w.indexOf('below the standard C30') !== -1; }), 'fcu below C30 warns by name');
}

console.log('\n== traceability: renderer refuses bare numbers ==');
{
  var threw = false;
  try { analysis.renderTraced(42); } catch (e) { threw = /bare number/.test(e.message); }
  check(threw, 'renderTraced(42) throws — bare numbers refused');
  var threw2 = false;
  try { analysis.renderTraced({ value: 12.3 }); } catch (e) { threw2 = /bare number/.test(e.message); }
  check(threw2, 'renderTraced({value}) without source/formula/clause/inputs throws');
  var t = analysis.trace(12.345, 'kN', 'computed', 'x + y', 'BS 8110 Table 2.1', [analysis.inp('x', 10, 'kN', 'input')]);
  eq(analysis.renderTraced(t), '12.35 kN', 'renderTraced formats a traced value');
  check(analysis.isTraced(t) && !analysis.isTraced(42) && !analysis.isTraced({ value: 1 }), 'isTraced distinguishes traced values');
}

/* ---------- flagship ---------- */
console.log('\n== flagship: 2-Storey Apartment Block with Ground-Floor Parking ==');
const flagship = data.EXAMPLES[0];
const flagLayouts = flagship.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
const flagCont = engine.checkContinuity(flagLayouts);
const flagSettings = analysis.defaultSettings(3);
flagSettings.floorUses = ['parking-F', 'dwelling', 'dwelling'];
flagSettings.stairUse = 'shared-stair';
flagSettings.roof = { deadBuildUp: 4.6, access: false };
const flag = analysis.computeLoads(flagship, flagCont, flagSettings, prefs);

eq(flag.floors, 3, 'flagship has 3 floors');
eq(flag.storeysAboveGround, 2, 'flagship is a 2-storey building (storeys count floors ABOVE ground)');
flagCont.forEach(function (lay, fi) {
  eq(lay.columns.length, [22, 26, 26][fi], 'flagship floor ' + fi + ' columns ' + [22, 26, 26][fi]);
  eq(lay.beams.length, [27, 32, 32][fi], 'flagship floor ' + fi + ' beams ' + [27, 32, 32][fi] + ' (27 on the ground after the NE beam restoration)');
});
// Ground-floor panel closure (2026-12-31, method change): the 9
// north-band rooms that no beam-closed panel covered are now
// ground-bearing room-area panels built from their own wall faces
// (detectPanels opts.groundBearing) — 6 beam-closed + 9 room areas =
// 15 panels, 0 unresolved rooms. The footing totals are unchanged:
// the ground slab stays excluded from the frame.
// (1 Jan 2027, plan-drawing fix: the drawing's PARKING bay is now
// a room, so it adds a 10th room-area panel — 16 ground-bearing +
// 5 ceiling = 21 panels, 141.53 m² of room areas — and the 1.79 m
// south-wall stub at the open parking bay now bears on that panel,
// so there are 0 unresolved walls left.)
// Z=3 CEILING (31 Dec 2026): the ground floor ALSO carries 5 suspended
// ceiling panels (CE1–CE5, the beam-closed faces S2–S6 minus the
// stairwell S1) at z=3 — the first floor's floor. So the ground floor
// has 21 panels: 16 ground-bearing (z=0) + 5 ceiling (z=3).
eq(flag.perFloor[0].panels.length, 21, 'ground floor: 21 panels (16 ground-bearing + 5 z=3 ceiling panels CE1–CE5)');
eq(flag.perFloor[1].panels.length, 7, 'first floor: 7 panels');
eq(flag.perFloor[2].panels.length, 7, 'second floor: 7 panels');
{
  var ceil = flag.perFloor[0].panels.filter(function (p) { return p.ceiling; });
  eq(ceil.length, 5, 'ground floor: 5 ceiling panels (6 beam-closed minus the stairwell S1)');
  eq(ceil.map(function (p) { return p.id; }).join(','), 'CE1,CE2,CE3,CE4,CE5', 'ground floor: ceiling panels are CE1–CE5');
  eq(ceil.map(function (p) { return p.ceilingOf; }).join(','), 'S2,S3,S4,S5,S6', 'ground floor: ceiling panels copy beam-closed faces S2–S6 (S1 is the stairwell void)');
  approx(ceil.reduce(function (a, p) { return a + p.area; }, 0), 72.73, 0.01, 'ground floor: ceiling panels cover 72.73 m² (first floor area that beams enclose)');
  check(ceil.every(function (p) { return !p.groundBearing && p.use === 'dwelling' && p.qk === 1.5; }),
    'ground floor: every ceiling panel is suspended and carries first-floor dwelling loads (Qk 1.5)');
  // Stairwell exclusion: no ceiling panel overlaps the stairwell void
  // (x 17.5–20.7, y 6.3–11.05).
  var sw = { x0: 17.5, x1: 20.7, y0: 6.3, y1: 11.05 };
  check(ceil.every(function (p) {
    var xs = p.corners.map(function (c) { return c[0]; }), ys = p.corners.map(function (c) { return c[1]; });
    return !(Math.min.apply(null, xs) < sw.x1 && Math.max.apply(null, xs) > sw.x0 && Math.min.apply(null, ys) < sw.y1 && Math.max.apply(null, ys) > sw.y0);
  }), 'ground floor: no ceiling panel overlaps the stairwell void (it stays open)');
  // The z=6 panels now carry the SECOND floor (same dwelling loads, so
  // their values are unchanged) and the z=9 panels carry roof only.
  check(flag.perFloor[1].panels.every(function (p) { return p.use === 'dwelling' && p.qk === 1.5; }),
    'first floor: z=6 panels carry second-floor dwelling loads (Qk 1.5)');
  check(flag.perFloor[2].panels.every(function (p) { return p.use === 'roof-no-access' && p.qk === 0.75 && p.roomName === 'Roof'; }),
    'second floor: z=9 panels carry roof only (Qk 0.75, room Roof)');
}
eq(flag.perFloor[0].unresolvedRooms.length, 0, 'ground floor: 0 unresolved rooms (the north parking band now resolves as ground-bearing room areas)');
eq(flag.perFloor[1].unresolvedRooms.length, 7, 'first floor: 7 unresolved rooms (1 Jan 2027, plan-drawing fix — the stairwell + the six new south-band rooms: Kitchen, Dining, Terrace x2 — have no beam-closed slab panel, so they are unresolved until the beam layout closes their faces)');
eq(flag.perFloor[2].unresolvedRooms.length, 7, 'second floor: 7 unresolved rooms (same south-band rooms as the first floor)');
// The 10 room-area panels are honest room faces, not invented beams:
// ids continue S7–S16, areas are exactly the 10 room areas, every edge
// is wall-supported (beamId null), and the wall loads that stood on
// those rooms now reach the ground slab instead of staying unresolved.
{
  var roomFace = flag.perFloor[0].panels.filter(function (p) { return p.roomFace; });
  eq(roomFace.length, 10, 'ground floor: 10 ground-bearing room-area panels');
  eq(roomFace.map(function (p) { return p.id; }).join(','), 'S7,S8,S9,S10,S11,S12,S13,S14,S15,S16', 'ground floor: room-area panels are S7–S16');
  approx(roomFace.reduce(function (a, p) { return a + p.area; }, 0), 141.53, 0.01, 'ground floor: room-area panels cover 141.53 m² (the 10 room areas, incl. the 56.17 m² PARKING bay)');
  check(roomFace.every(function (p) { return p.groundBearing && p.edges.every(function (e) { return e.beamId == null; }); }),
    'ground floor: every room-area panel is ground-bearing with wall-only edges (no beam invented)');
  approx(flag.totals.unresolvedWall.value, 300.60, 0.01, 'flagship: unresolved wall load 300.60 kN (was 316.71 — the parking-bay stub wall now bears on the PARKING ground-bearing panel)');
  eq(flag.perFloor[0].unresolvedWalls.length, 0, 'ground floor: 0 unresolved walls left (1 Jan 2027 — the 1.79 m south-wall stub at the open parking bay now stands on the PARKING room-area panel)');
  approx(flag.totals.groundSlabExcluded.value, 2060.30, 0.01, 'flagship: ground-slab excluded load 2,060.30 kN (was 1,645.383 — the 10 room areas + their wall loads, still excluded from the frame)');
}
// Wind blocks wind checks but NOT the gravity takedown.
check(flag.wind.state === 'missing' && flag.wind.blocked, 'flagship wind missing -> wind checks blocked');
check(flag.totals.footing.serviceTotal.value > 3000, 'gravity takedown still runs with wind missing (footing service > 3000 kN)');
// Accumulation uses the floor count (3), never the picker number (2).
{
  var c37f2 = flag.perFloor[2].columns.find(function (c) { return c.id === 'C37'; });
  var c37f1 = flag.perFloor[1].columns.find(function (c) { return c.id === 'C37'; });
  check(c37f2 && c37f1, 'C37 exists on first and second floors');
  check(c37f1.serviceLoad.value > c37f2.serviceLoad.value, 'C37 accumulates downward: first floor ' + (c37f1 && c37f1.serviceLoad.value) + ' > second floor ' + (c37f2 && c37f2.serviceLoad.value));
  // SLAB-LEVEL RULE (31 Dec 2026): the second-floor column carries roof
  // only (0 qualifying floors), and the first-floor column carries the
  // second floor only (1 qualifying floor) — the first floor's load is on
  // the z=3 ceiling, carried by the ground column. So both are 0%.
  eq(c37f2.floorsCarried, 0, 'C37 second floor: 0 floors carried (roof only)');
  eq(c37f2.reductionPct.value, 0, 'C37 second floor: 0% (0 qualifying floors)');
  eq(c37f1.floorsCarried, 1, 'C37 first floor: 1 floor carried (second only)');
  eq(c37f1.reductionPct.value, 0, 'C37 first floor: 0% (1 qualifying floor)');
  approx(c37f1.qkReduced.value, c37f1.qk.value, 0.01, 'C37 first floor: reduced Qk = unreduced Qk (1 floor -> 0% reduction)');
  approx(c37f1.ultimateLoadReduced.value, 1.4 * c37f1.gk.value + 1.6 * (c37f1.qkReduced.value + c37f1.qkRoof.value), 0.05, 'C37 first floor: reduced ultimate = 1.4Gk + 1.6(Qk reduced + roof Qk)');
}
// The takedown is honest about what has no load path: the upper grid
// does not align with the ground grid, and the placement engine itself
// warns for exactly these columns (NEW_COLUMN_NO_BEAM).
{
  var engineNoBeam = 0;
  flagCont.forEach(function (lay) {
    (lay.warnings || []).forEach(function (w) { if (w.code === 'NEW_COLUMN_NO_BEAM') engineNoBeam++; });
  });
  eq(flag.unresolved.transfers.length, engineNoBeam, 'unresolved transfers (' + flag.unresolved.transfers.length + ') match the engine\'s own no-beam-below warnings (' + engineNoBeam + ')');
  check(flag.totals.unresolvedTransfer.value > 4000, 'unresolved transfer load is large and reported, not hidden (>' + flag.totals.unresolvedTransfer.value.toFixed(0) + ' kN service)');
  check(flag.totals.footing.serviceTotal.value < 4000, 'footing total excludes the unresolved transfer load (it has no path to the footings)');
}
// No unresolved room gets a load from a guessed boundary: every
// unresolved room centroid lies outside every detected panel.
{
  let bad = 0;
  flag.perFloor.forEach(function (fl) {
    fl.unresolvedRooms.forEach(function (r) {
      fl.panels.forEach(function (p) {
        // point-in-polygon on the panel corners
        var x = r.centroid[0], y = r.centroid[1], inside = false, poly = p.corners;
        for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
        }
        if (inside) bad++;
      });
    });
  });
  eq(bad, 0, 'no unresolved room centroid lies inside any panel — no load from a guessed boundary');
}
// Traceability across the whole flagship takedown.
{
  const before = failures.length;
  flag.perFloor.forEach(function (fl, fi) {
    walkTraced(fl.columns, 'flagship floor ' + fi + ' columns', false);
    walkTraced(fl.beams, 'flagship floor ' + fi + ' beams', false);
  });
  walkTraced(flag.totals, 'flagship totals', false);
  // The unresolved lists are report figures too — every load in them must
  // be traced (this caught bare numbers in the transfer/stair lists).
  walkTraced(flag.unresolved.transfers, 'flagship unresolved transfers', false);
  walkTraced(flag.unresolved.stairs, 'flagship unresolved stairs', false);
  walkTraced(flag.unresolved.walls, 'flagship unresolved walls', false);
  walkTraced(flag.unresolved.roof, 'flagship unresolved roof', false);
  check(failures.length === before, 'every flagship takedown figure is traced (no bare numbers)');
}
approx(flag.totals.balanceResidual.value, 0, 0.05, 'flagship load balance closes to ~0');
// SLAB-LEVEL RULE (31 Dec 2026): the totals moved — service
// 3592.881 -> 3866.197 (+273.316 kN), ultimate (reduced) 5049.510 ->
// 5442.180 (+392.670 kN). The reason is a load-path correction, not a
// new load: the old model charged the first floor's dwelling + finishes
// (443.653 kN service) to the z=6 panels, whose load partly sat on the
// 19 transfer columns with no path to the footings. The z=3 ceiling
// puts that load on the ground beams and ground columns, so it now
// reaches the footings; the unresolved transfer load fell by 314.509 kN
// (4880.498 -> 4565.989). Conservation: introduced load change −41.2
// (self +262, finishes −121, dwelling imposed −182, roof 0) = footing
// +273.3 + transfer −314.5, balance residual 0. The old footing total
// UNDERSTATED the footings; the new one is correct.
// STAIR-GEOMETRY CORRECTION (31 Dec 2026): the totals moved again —
// service 3866.197 -> 3771.771 (−94.426 kN), ultimate (reduced)
// 5442.180 -> 5316.620 (−125.560 kN), transfer excluded 3987.284 ->
// 3892.859 (−94.425 kN), unresolved stair 144.119 -> 157.021 kN
// (+12.902 kN). The flights were 3.0 m wide on the drawing and are
// 1.5 m, so the stair load itself is smaller; the part that used to
// resolve onto beams/transfer columns fell, and a little more of it
// is now unresolved. The footing + transfer + stair deltas
// (−94.426 −94.425 +12.902 = −175.949 kN) are the smaller stair load.
approx(flag.totals.footing.serviceTotal.value, 3771.771, 1.0, 'flagship footing service total ~3771.771 kN (was 3866.197 before the 2026-12-31 stair-geometry correction — the 1.5 m flights carry less load; was 3592.881 before the z=3 slab-level fix — the first-floor load now reaches the footings through the ceiling; see the note below)');
approx(flag.totals.footing.ultimateReducedTotal.value, 5316.62, 1.0, 'flagship footing ultimate (reduced) total ~5316.620 kN (was 5442.180 before the stair-geometry correction; was 5049.510 before the z=3 slab-level fix)');
// EXAMPLE'S OWN SETTINGS (31 Dec 2026): the flagship example pins
// the loads settings that are FACTS about the building — ground floor
// parking-F, upper floors dwelling, shared stairs — so a fresh copy
// opened from the Examples page computes with them, not with the
// 'dwelling everywhere' defaults. The roof dead build-up is NOT
// pinned (engineer input), so a fresh copy with no roof entered gives
// 3,458.351 kN, not the test-settings 3,771.771 kN — the remaining
// 313.420 kN is the resolved part of the unentered roof build-up
// (the rest of the build-up load is stuck on transfer columns).
// Decomposition (fresh defaults -> test settings): footing +313.421 =
// roof build-up (resolved part);
// 4.6 (+364.522) + shared-stair (+13.500); parking-F contributes 0 to
// the footing total (ground-bearing ground slab). Transfer +686.554 =
// roof (+673.054) + shared-stair (+13.500); stair +20.250 =
// shared-stair only; wall 0.
{
  var exSettings = analysis.normalizeSettings((data.EXAMPLES[0].analysis && data.EXAMPLES[0].analysis.settings) || null, 3);
  eq(JSON.stringify(exSettings.floorUses), JSON.stringify(['parking-F', 'dwelling', 'dwelling']),
    'flagship example pins floor uses parking-F / dwelling / dwelling (ground floor is parking, upper floors are flats)');
  eq(exSettings.stairUse, 'shared-stair', 'flagship example pins shared stairs (stairs serve a block of flats)');
  check(exSettings.roof.deadBuildUp == null, 'flagship example does NOT pin the roof dead build-up (engineer input)');
  // SLAB-LEVEL RULE (31 Dec 2026): fresh copy footing 3228.359 ->
  // 3552.776 (+324.417 kN) and transfer 4207.444 -> 3987.284
  // (−220.160 kN). The first-floor dwelling + finishes now sit on the
  // z=3 ceiling and reach the footings through the ground beams (the
  // same load-path correction as the test settings), and the roof
  // imposed (0.75) is now counted even when the build-up is not entered
  // (previously NO roof load was counted when the build-up was null).
  // STAIR-GEOMETRY CORRECTION (31 Dec 2026): fresh copy footing
  // 3552.776 -> 3458.351 (−94.425 kN), transfer 3987.284 -> 3892.859
  // (−94.425 kN), unresolved stair 144.119 -> 157.021 kN — the 1.5 m
  // flights carry less load (see the note above).
  var freshCopy = analysis.computeLoads(flagship, flagCont, exSettings, prefs);
  approx(freshCopy.totals.footing.serviceTotal.value, 3458.351, 0.05,
    'fresh copy of the flagship (pinned uses, no roof entered): footing service 3,458.351 kN (was 3,552.776 before the stair-geometry correction; was 3,228.359 before the z=3 slab-level fix)');
  approx(freshCopy.totals.unresolvedTransfer.value, 3892.859, 0.05,
    'fresh copy: transfer excluded 3,892.859 kN (was 3,987.284 before the stair-geometry correction; was 4,207.444 before the z=3 slab-level fix)');
  approx(freshCopy.totals.unresolvedStair.value, 157.021, 0.05,
    'fresh copy: stair excluded 157.021 kN (shared-stair, matches the test settings)');
}
// The reduced footing total is the sum of the ground-floor reduced
// ultimate loads — checked independently, not by re-reading the total.
{
  var sumRed = 0;
  flag.perFloor[0].columns.forEach(function (c) { sumRed += c.ultimateLoadReduced.value; });
  approx(flag.totals.footing.ultimateReducedTotal.value, sumRed, 0.05, 'footing reduced total = sum of ground-floor reduced ultimate loads');
}
// TABLE 2 FIX (Phase B): the flagship footing totals are UNCHANGED by
// the fix — service 3586.9, ultimate (reduced) 5041.2 at the time —
// because the flagship's parking load sits on the ground-bearing
// ground slab and never reaches a column; every imposed load that
// does reach a column is dwelling (category A, qualifying). The fix
// is proven by the synthetic parking test above, not by a flagship
// move.
// PHASE F SLOPE-FACTOR FIX: the totals DID move here — service
// 3586.911 -> 3592.881 (+5.970 kN), ultimate (reduced) 5041.152 ->
// 5049.510 (+8.358 kN). The reason is the stair slope factor: Phase A
// used to charge the waist at h × 24 with no slope factor; with the
// factor the stair dead load rises, and the RESOLVED part of it (the
// stair ends that land on beams) flows down to the footings. The
// UNRESOLVED part (157.021 kN) stays excluded — it has no load path.
// So the task's "footing totals do not change" does NOT hold: the
// resolved stair load was always in the totals, and it grew. The
// numbers above are the corrected ones, asserted with the reason.
// REGRESSION CHECK (Phase F prerequisite fix 2): the two flights of
// one stair must have DISTINCT stair derivations — before the fix
// both flights shared stairId 1 and the later flight overwrote the
// earlier in the stairDerivations map.
{
  var derivKeys = Object.keys(flag.stairDerivations);
  eq(derivKeys.length, 6, 'stair derivations: 6 distinct keys for 6 flagship flights (2 per floor × 3 floors)');
  eq(derivKeys.slice().sort().join(','), 'ST1-F1,ST1-F2,ST2-F1,ST2-F2,ST3-F1,ST3-F2', 'stair derivations: keys are per flight (ST<floor>-F<flight>), not per stair');
  check(derivKeys.every(function (k) { return flag.stairDerivations[k].label && flag.stairDerivations[k].wDead; }), 'stair derivations: every key carries its label and traced dead load');
  approx(flag.stairDerivations['ST1-F1'].wDead.value, 7.597, 0.005, 'stair derivations ST1-F1: dead 7.597 kN/m² WITH the slope factor (waist 0.15 × 24 × 1.243 + steps 2.12 + finishes 1.0)');
  approx(flag.stairDerivations['ST1-F1'].slope, 1.243, 0.005, 'stair derivations ST1-F1: slope factor 1.243 (√(177²+240²)/240)');
  approx(flag.totals.unresolvedStair.value, 157.021, 0.01, 'flagship unresolved stair load is 157.021 kN (was 144.119 before the 2026-12-31 stair-geometry correction; was 132.732 before the slope-factor fix — the excluded load grew with the waist load, it is still excluded)');
}
{
  var anyNonRed = 0;
  flag.perFloor.forEach(function (fl) {
    fl.columns.forEach(function (c) { anyNonRed += c.qkNonReducible.value; });
  });
  approx(anyNonRed, 0, 0.01, 'TABLE 2 FIX: no non-qualifying imposed load reaches any flagship column (ground parking is on the ground-bearing slab)');
  var gC2 = flag.perFloor[0].columns.find(function (c) { return c.id === 'C2'; });
  // SLAB-LEVEL RULE (31 Dec 2026): C2 qualifies only floor 1 (the
  // second floor) now. The first floor's dwelling load is on the z=3
  // ceiling, and C2's ground beams do not bound a ceiling panel — C2
  // sits outside the beam-closed ceiling area, so it receives no
  // reducible imposed from the ceiling. (Was '1,2' when the z=6 panels
  // carried the first floor's own loads.)
  eq(gC2.qualifyingFloors.join(','), '1', 'TABLE 2 FIX: flagship ground column C2 qualifies floor 1 only (second, dwelling — the first floor is on the z=3 ceiling, which C2 does not carry)');
}
// Fingerprint + confirmation gate.
{
  var fp1 = flag.fingerprint;
  var again = analysis.computeLoads(flagship, flagCont, flagSettings, prefs);
  eq(again.fingerprint, fp1, 'same settings + layout -> same fingerprint');
  var changed = analysis.defaultSettings(3);
  changed.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  changed.stairUse = 'shared-stair';
  changed.roof = { deadBuildUp: 4.6, access: false };
  changed.finishes = 1.2;
  var resChanged = analysis.computeLoads(flagship, flagCont, changed, prefs);
  check(resChanged.fingerprint !== fp1, 'changing a load changes the fingerprint');
  var st = analysis.isConfirmationStale(flag, { fingerprint: fp1 });
  check(st.confirmed && !st.stale, 'confirmation with the matching fingerprint is confirmed');
  var st2 = analysis.isConfirmationStale(resChanged, { fingerprint: fp1 });
  check(!st2.confirmed && st2.stale, 'confirmation goes stale after a load change');
  var st3 = analysis.isConfirmationStale(flag, null);
  check(!st3.confirmed && !st3.stale, 'no confirmation yet -> "not confirmed", not stale');
}

/* ---------- flagship at 4.5 m storey height ---------- */
// ONE project height (31 Dec 2026): a Loads-page storeyHeightM of
// 4.5 m governs every floor — wall loads scale with (height − beam
// depth), and the 3.0 m default applies when nothing is entered.
console.log('\n== flagship at 4.5 m storey height ==');
{
  var st45 = analysis.defaultSettings(3);
  st45.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  st45.stairUse = 'shared-stair';
  st45.roof = { deadBuildUp: 4.6, access: false };
  st45.storeyHeightM = 4.5;
  var flag45 = analysis.computeLoads(flagship, flagCont, st45, prefs);
  eq(flag45.perFloor[0].height, 4.5, '4.5 m: ground per-floor height 4.5');
  eq(flag45.perFloor[1].height, 4.5, '4.5 m: first per-floor height 4.5');
  eq(flag45.perFloor[2].height, 4.5, '4.5 m: second per-floor height 4.5');
  var b1base = flag.perFloor[0].beams.find(function (b) { return b.id === 'B1'; });
  var b145 = flag45.perFloor[0].beams.find(function (b) { return b.id === 'B1'; });
  approx(b145.wallDead.value, b1base.wallDead.value * (4.5 - 0.45) / (3.0 - 0.45), 0.01, '4.5 m: ground B1 wall load scales with (height − beam depth)');
  eq(flag.perFloor[0].height, 3, 'default: ground per-floor height 3.0 when no height entered');
}

/* ---------- flagship (the only example left, H8) ---------- */
console.log('\n== flagship ==');
{
  var ex = data.EXAMPLES[0];
  eq(ex.id, 'apartment-3storey', 'flagship: EXAMPLES[0] is the flagship');
  var lays = ex.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var s = analysis.defaultSettings(ex.storeys.length);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  var res = analysis.computeLoads(ex, cont, s, prefs);
  var panels = res.perFloor.reduce(function (a, f) { return a + f.panels.length; }, 0);
  check(panels > 0, ex.id + ': panels detected (' + panels + ')');
  eq(panels, 35, 'flagship: 35 panels (21 ground + 7 + 7)');
  // The flagship does NOT resolve every room (measured, not a
  // failure): the south-band upper rooms — Kitchen/Dining/Terrace
  // plus the STAIRWELL — sit outside any beam-closed panel, so no
  // slab load is distributed from them. Assert the measured count
  // per floor so a regression is caught, not hidden.
  eq(res.perFloor[0].unresolvedRooms.length, 0, 'flagship ground: every room resolves to a panel');
  eq(res.perFloor[1].unresolvedRooms.length, 7, 'flagship first: 7 unresolved rooms (south band + stairwell)');
  eq(res.perFloor[2].unresolvedRooms.length, 7, 'flagship second: 7 unresolved rooms (south band + stairwell)');
  approx(res.totals.balanceResidual.value, 0, 0.05, ex.id + ': load balance closes (residual ' + res.totals.balanceResidual.value + ' kN)');
  check(isFinite(res.totals.footing.serviceTotal.value) && res.totals.footing.serviceTotal.value > 0, ex.id + ': footing service total finite and positive (' + res.totals.footing.serviceTotal.value.toFixed(1) + ' kN)');
  approx(res.totals.footing.serviceTotal.value, 3771.771, 0.5, 'flagship: footing service total 3,771.771 kN (measured)');
  walkTraced(res.totals, ex.id + ' totals', false);
}
// The flagship: 19 transfer columns (first floor columns with no
// column below and no beam below) — their load is unresolved, with
// no path to the footings until the transfer proposal is accepted.
{
  // (flagship is already data.EXAMPLES[0], declared above.)
  var lays = flagship.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var s = analysis.defaultSettings(3);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  var res = analysis.computeLoads(flagship, cont, s, prefs);
  eq(res.unresolved.transfers.length, 19, 'flagship: exactly the 19 transfer columns are unresolved transfers');
  approx(res.totals.unresolvedTransfer.value, 4471.564, 1.0, 'flagship: unresolved transfer load ~4,471.564 kN (the 19 transfer columns)');
}

console.log('\n' + passes + ' passed, ' + failures.length + ' failed.');
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
console.log('ALL ANALYSIS CHECKS PASSED');
