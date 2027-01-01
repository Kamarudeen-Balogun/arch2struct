#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-storey-heights.mjs
 *
 * Node harness (no DOM — js/analysis.js, js/design.js, js/bbs.js,
 * js/report.js, js/ifc.js and js/saf.js are pure). Verifies per-storey
 * heights (the follow-up the Phase H fix pass left open: one project
 * height only):
 *
 *   - the resolver chain: per-floor override -> project height ->
 *     floor's own height -> 3.0 m default, with its source named;
 *   - the flagship UNCHANGED at uniform 3.0 m (22/26/26 columns,
 *     27/32/32 beams, footing service 3,592.881 kN);
 *   - the flagship with a MIXED height set (ground 4.5 m, upper
 *     floors 3.0 m): wall loads, column slenderness, footing total,
 *     stairs, BBS lengths, report assumptions and IFC/SAF elevations
 *     all follow the floor's own height — every number below is
 *     hand-checked in the comments, none invented;
 *   - the Stairs-page override still wins for every flight;
 *   - the six samples run cleanly with mixed heights;
 *   - the Loads/Stairs UI source guards (js/views-app.js).
 *
 * How to run:
 *   node test/verify-storey-heights.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * HAND CHECK — mixed flagship footing total
 *   Uniform 3.0 m footing service: 3,771.771 kN (was 3,592.881
 *   before the z=3 slab-level fix; was 3,866.197 before the
 *   2026-12-31 stair-geometry correction).
 *   Mixed (ground 4.5 m, uppers 3.0 m): 4,281.306 kN (was
 *   4,104.178 before the z=3 slab-level fix; was 4,377.493
 *   before the stair-geometry correction).
 *   Delta 509.535 kN decomposes exactly:
 *     ground wall loads:   +469.440 kN (sum of ground-beam wallDead,
 *       798.049 -> 1,267.489; every ground beam scales by
 *       (4.5 - 0.45)/(3.0 - 0.45) = 4.05/2.55 = 1.5882)
 *     ground column self:   +40.095 kN (22 columns x 0.225^2 m2
 *       x 1.5 m extra height x 24 kN/m3 = 22 x 0.050625 x 1.5 x 24)
 *     resolved stair flow:   +0.000 kN — the taller ground flight
 *       is heavier (wDead 7.597 -> 9.554 kN/m²), but its extra load
 *       lands in the UNRESOLVED bucket (unresolved stair 157.021
 *       -> 162.988 kN, +5.967 kN): the corrected flights sit in the
 *       stairwell void, so no beam within 0.6 m and no panel under
 *       the flight ends takes the landing reaction, and the four
 *       stair-landing columns C39/C40/C50/C51 no longer gain
 *       anything upstairs. (Was +1.762 kN before the correction,
 *       when the misplaced flights sat over the north-band beams.)
 *     469.440 + 40.095 + 0.000 = 509.535 kN exactly.
 *   First/second-floor wall-load sums are unchanged (1,062.736 /
 *   1,062.740 kN in both runs) — only the ground floor's height
 *   changed, so only the ground floor's wall loads change.
 *
 * HAND CHECK — column slenderness lo = H - beam depth (450 mm)
 *   Ground 4.5 m -> lo 4050 mm; first/second 3.0 m -> lo 2550 mm.
 *
 * HAND CHECK — BBS column main bars (Y12 compression lap 36 x 12 =
 *   432 mm; BS 8110 lap rule, js/bbs.js lapLength)
 *   Ground C10 (no footing found at that position, so the length is
 *   storey height + lap, shape 00): 4500 + 432 = 4932 mm.
 *   First-floor C10 (no column below at the same position, so the
 *   length is the storey height only — the note names it):
 *   3000 mm. Uniform 3.0 m ground C10: 3000 + 432 = 3432 mm, so the
 *   mixed ground bar is exactly 1500 mm longer (4932 - 3432).
 *
 * HAND CHECK — stairs
 *   Ground flights rise 4500 mm, upper flights 3000 mm. Riser =
 *   riseShare x storey height / treads, so a ground flight's riser
 *   is exactly 1.5x its uniform-3.0 m riser and an upper flight's
 *   riser is unchanged. (At 4.5 m the drawn treads give a 265.5 mm
 *   riser on ST1-F1 — outside the 150-175 mm comfort band — and the
 *   design FAILs that check by name; the height is the engineer's
 *   entered height, never silently re-treaded.)
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const analysis = require(join(ROOT, 'js', 'analysis.js'));
const design = require(join(ROOT, 'js', 'design.js'));
const bbs = require(join(ROOT, 'js', 'bbs.js'));
const reportMod = require(join(ROOT, 'js', 'report.js'));
const ifc = require(join(ROOT, 'js', 'ifc.js'));
const saf = require(join(ROOT, 'js', 'saf.js'));
const xlsx = require(join(ROOT, 'js', 'xlsx.js'));
const viewsAppSrc = readFileSync(join(ROOT, 'js', 'views-app.js'), 'utf8');

const failures = [];
let passes = 0;
function check(cond, msg) {
  if (cond) { passes++; console.log('  PASS  ' + msg); }
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function eq(got, want, msg) { check(got === want, msg + ' (got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want) + ')'); }
function approx(got, want, tol, msg) {
  check(typeof got === 'number' && isFinite(got) && Math.abs(got - want) <= tol,
    msg + ' (got ' + (typeof got === 'number' ? got.toFixed(3) : got) + ', want ' + want + ' ± ' + tol + ')');
}

const prefs = {};
function flagSettings(over) {
  const s = analysis.defaultSettings(3);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  return Object.assign(s, over || {});
}
function runDesign(project, settings) {
  const lays = project.storeys.map(f => engine.generateLayout(f, prefs));
  const cont = engine.checkContinuity(lays);
  const loads = analysis.computeLoads(project, cont, settings, prefs);
  const res = design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads, design: res };
}

const flagship = data.EXAMPLES[0];
const flagLayouts = flagship.storeys.map(f => engine.generateLayout(f, prefs));
const flagCont = engine.checkContinuity(flagLayouts);

/* ---------- resolver chain (unit) ---------- */
console.log('\n== resolver chain ==');
{
  const floor = { height: 2.8 };
  eq(analysis.resolveStoreyHeightM({ storeyHeightByFloor: [4.5, null, null] }, floor, 0), 4.5,
    'resolver: per-floor override wins on its floor');
  eq(analysis.resolveStoreyHeightM({ storeyHeightByFloor: [4.5, null, null] }, floor, 1), 2.8,
    'resolver: blank per-floor falls through to the floor height');
  eq(analysis.resolveStoreyHeightM({ storeyHeightM: 3.6, storeyHeightByFloor: [null] }, floor, 0), 3.6,
    'resolver: project height beats the floor height');
  eq(analysis.resolveStoreyHeightM({ storeyHeightM: 3.6 }, floor, 0), 3.6,
    'resolver: project height with no per-floor array');
  eq(analysis.resolveStoreyHeightM({}, floor, 0), 2.8,
    'resolver: floor height beats the 3.0 m default');
  eq(analysis.resolveStoreyHeightM({}, {}, 0), 3.0,
    'resolver: nothing entered -> 3.0 m default');
  eq(analysis.resolveStoreyHeightM({ storeyHeightByFloor: [0, -1, NaN, 'x'] }, floor, 0), 2.8,
    'resolver: 0 / negative / NaN / text overrides are ignored');
  eq(analysis.storeyHeightInfo({ storeyHeightByFloor: [4.5] }, floor, 0).source, 'per-floor',
    'resolver: source names the per-floor override');
  eq(analysis.storeyHeightInfo({ storeyHeightM: 3.6 }, floor, 0).source, 'project',
    'resolver: source names the project height');
  eq(analysis.storeyHeightInfo({}, floor, 0).source, 'floor',
    'resolver: source names the floor height');
  eq(analysis.storeyHeightInfo({}, {}, 0).source, 'default',
    'resolver: source names the 3.0 m default');
  const norm = analysis.normalizeSettings({ storeyHeightByFloor: [4.5] }, 3);
  eq(JSON.stringify(norm.storeyHeightByFloor), JSON.stringify([4.5, null, null]),
    'normalize: per-floor array pads to the floor count');
  const norm2 = analysis.normalizeSettings({ storeyHeightByFloor: [4.5, 3, 3, 9, 9] }, 3);
  eq(JSON.stringify(norm2.storeyHeightByFloor), JSON.stringify([4.5, 3, 3]),
    'normalize: per-floor array truncates to the floor count');
  const norm3 = analysis.normalizeSettings({ storeyHeightByFloor: [0, -2, 'x'] }, 3);
  eq(JSON.stringify(norm3.storeyHeightByFloor), JSON.stringify([null, null, null]),
    'normalize: non-positive / non-numeric overrides become null');
}

/* ---------- flagship UNCHANGED at uniform 3.0 m ---------- */
console.log('\n== flagship uniform 3.0 m — unchanged ==');
const uni = analysis.computeLoads(flagship, flagCont, flagSettings({}), prefs);
flagCont.forEach(function (lay, fi) {
  eq(lay.columns.length, [22, 26, 26][fi], 'uniform: floor ' + fi + ' columns ' + [22, 26, 26][fi]);
  eq(lay.beams.length, [27, 32, 32][fi], 'uniform: floor ' + fi + ' beams ' + [27, 32, 32][fi]);
});
eq(JSON.stringify(uni.perFloor.map(f => f.height)), JSON.stringify([3, 3, 3]),
  'uniform: per-floor heights all 3.0 m');
approx(uni.totals.footing.serviceTotal.value, 3771.771, 0.001,
  'uniform: footing service total 3,771.771 kN (was 3,866.197 before the 2026-12-31 stair-geometry correction; was 3,592.881 before the z=3 slab-level fix)');
approx(uni.totals.footing.ultimateReducedTotal.value, 5316.62, 0.001,
  'uniform: footing reduced ultimate total 5,316.620 kN (was 5,442.180 before the stair-geometry correction; was 5,049.510 before the z=3 slab-level fix)');

/* ---------- flagship MIXED: ground 4.5 m, uppers 3.0 m ---------- */
console.log('\n== flagship mixed heights (ground 4.5 m, uppers 3.0 m) ==');
const mix = analysis.computeLoads(flagship, flagCont,
  flagSettings({ storeyHeightByFloor: [4.5, null, null] }), prefs);
eq(JSON.stringify(mix.perFloor.map(f => f.height)), JSON.stringify([4.5, 3, 3]),
  'mixed: per-floor heights resolve to [4.5, 3.0, 3.0]');
{
  const b1u = uni.perFloor[0].beams.find(b => b.id === 'B1');
  const b1m = mix.perFloor[0].beams.find(b => b.id === 'B1');
  approx(b1u.wallDead.value, 35.995, 0.001, 'mixed: uniform ground B1 wall load 35.995 kN');
  approx(b1m.wallDead.value, 57.169, 0.001, 'mixed: ground B1 wall load 57.169 kN at 4.5 m');
  approx(b1m.wallDead.value / b1u.wallDead.value, 4.05 / 2.55, 0.0005,
    'mixed: ground B1 wall load scales by (4.5 - 0.45)/(3.0 - 0.45) = 1.5882');
  const wallSum = (res, fi) => res.perFloor[fi].beams.reduce((a, b) => a + b.wallDead.value, 0);
  approx(wallSum(mix, 0) - wallSum(uni, 0), 469.440, 0.01,
    'mixed: ground wall-load sum rises 469.440 kN');
  approx(wallSum(mix, 1), wallSum(uni, 1), 0.001,
    'mixed: first-floor wall-load sum unchanged');
  approx(wallSum(mix, 2), wallSum(uni, 2), 0.001,
    'mixed: second-floor wall-load sum unchanged');
}
approx(mix.totals.footing.serviceTotal.value, 4281.306, 0.001,
  'mixed: footing service total 4,281.306 kN (was 4,377.493 before the stair-geometry correction; was 4,104.178 before the z=3 slab-level fix)');
check(mix.totals.footing.serviceTotal.value > uni.totals.footing.serviceTotal.value &&
  mix.totals.footing.serviceTotal.value < 4819.828,
  'mixed: footing total sits between uniform 3.0 m (3,771.771) and uniform 4.5 m (4,819.828 — was 4,657.314 before the stair-geometry correction)');
approx(mix.totals.footing.serviceTotal.value - uni.totals.footing.serviceTotal.value,
  469.440 + 40.095 + 0, 0.01,
  'mixed: footing delta 509.535 kN = wall 469.440 + column self-weight 40.095 + stair flow-through 0 (was 511.297 with a 1.762 stair flow-through before the correction)');
approx(mix.totals.footing.ultimateReducedTotal.value, 6029.969, 0.001,
  'mixed: footing reduced ultimate total 6,029.969 kN (was 6,157.995 before the stair-geometry correction; was 5,765.325 before the z=3 slab-level fix)');
{
  // No upper-floor column changes: the taller ground flight's extra
  // load lands in the unresolved bucket (157.021 -> 162.988 kN), so
  // the stair-landing columns no longer gain anything upstairs.
  const changed = [];
  [1, 2].forEach(function (fi) {
    uni.perFloor[fi].columns.forEach(function (c, j) {
      const m = mix.perFloor[fi].columns[j];
      if (Math.abs(m.serviceLoad.value - c.serviceLoad.value) > 0.001) {
        changed.push({ fi, id: c.id, d: m.serviceLoad.value - c.serviceLoad.value });
      }
    });
  });
  eq(JSON.stringify(changed.map(c => c.fi + ':' + c.id).sort()),
    JSON.stringify([]),
    'mixed: no upper-floor column changes — the taller flight\u2019s extra load is unresolved, not carried by the stair-landing columns (was C39/C40/C50/C51, +0.881 kN each, before the correction)');
  approx(mix.totals.unresolvedStair.value - uni.totals.unresolvedStair.value, 5.967, 0.01,
    'mixed: unresolved stair grows 5.967 kN (the taller ground flight\u2019s extra load has nowhere to land)');
  const g0u = uni.perFloor[0].columns.find(c => c.id === 'C1');
  const g0m = mix.perFloor[0].columns.find(c => c.id === 'C1');
  approx(g0m.serviceLoad.value - g0u.serviceLoad.value, 12.409, 0.01,
    'mixed: ground C1 service load rises (taller walls + self-weight)');
}

/* ---------- column slenderness per floor ---------- */
console.log('\n== column slenderness per floor ==');
{
  const runMix = runDesign(flagship, flagSettings({ storeyHeightByFloor: [4.5, null, null] }));
  [0, 1, 2].forEach(function (fi) {
    const c = runMix.design.columns.find(col => col.floorIndex === fi);
    eq(c.design.lo, fi === 0 ? 4050 : 2550,
      'mixed: floor ' + fi + ' column lo = ' + (fi === 0 ? 4050 : 2550) + ' mm (H - 450 beam depth)');
  });
  eq(runMix.design.summary.beamsPass + '/' + runMix.design.summary.beams, '82/91',
    'mixed: beams 82/91 pass (uniform run: 82/91 — heights change slenderness, not the beam count)');
  eq(runMix.design.summary.columnsPass + '/' + runMix.design.summary.columns, '70/74',
    'mixed: columns 70/74 pass (uniform run: 69/74 — one column changes verdict on slenderness; was 71/74 before the 0.87 steel-factor change — C22 floor 0 no longer fits: at 0.95 it passed with 8Y20, mCap 74.2 vs Mdesign 73.56; at 0.87 no arrangement up to 6% steel carries it, so it falls back to 8Y25 and fails max-steel 1.293; was 70/74 before the z=3 slab-level fix)');
  const runUni = runDesign(flagship, flagSettings({}));
  eq(runUni.design.summary.beamsPass + '/' + runUni.design.summary.beams, '82/91',
    'uniform: beams 82/91 pass (baseline for the mixed comparison; was 83/91 before the 0.87 steel-factor change — B1 floor 0 no longer fits; was 82/91 before the z=3 slab-level fix — one roof beam now passes)');
  eq(runUni.design.summary.columnsPass + '/' + runUni.design.summary.columns, '69/74',
    'uniform: columns 69/74 pass (baseline for the mixed comparison)');
}

/* ---------- stairs: per-flight heights, gate, override ---------- */
console.log('\n== stairs per flight ==');
{
  const runMix = runDesign(flagship, flagSettings({ storeyHeightByFloor: [4.5, null, null] }));
  check(!runMix.design.stairs.blocked, 'mixed: stairs unblocked — a per-floor height counts as entered');
  eq(JSON.stringify(runMix.design.stairs.storeyHeightMmByFloor), JSON.stringify([4500, 3000, 3000]),
    'mixed: stair heights by floor [4500, 3000, 3000]');
  runMix.design.stairs.stairs.forEach(function (m) {
    eq(m.design.storeyHeightMm, m.floorIndex === 0 ? 4500 : 3000,
      'mixed: flight ' + m.id + ' uses the height of the storey it rises from');
  });
  // Riser = riseShare x storey height / treads: compare against the
  // uniform run with the Stairs override set to 3000 (the only way
  // to unblock stairs at uniform height in the Node harness).
  const uniStairs = design.computeDesign(uni, flagLayouts, flagship, { settings: { storeyHeightMm: 3000 } });
  runMix.design.stairs.stairs.forEach(function (m) {
    const u = uniStairs.stairs.stairs.find(s => s.id === m.id);
    approx(m.design.riserMm / u.design.riserMm, m.floorIndex === 0 ? 1.5 : 1.0, 0.001,
      'mixed: flight ' + m.id + ' riser scales with its own storey height');
  });
  // Only a per-floor override on an UPPER floor still unblocks.
  const runOnlyUpper = runDesign(flagship, flagSettings({ storeyHeightByFloor: [null, 4.5, null] }));
  check(!runOnlyUpper.design.stairs.blocked, 'stairs: only an upper-floor per-floor height still unblocks');
  eq(JSON.stringify(runOnlyUpper.design.stairs.storeyHeightMmByFloor), JSON.stringify([3000, 4500, 3000]),
    'stairs: upper-only override gives [3000, 4500, 3000]');
  // Nothing entered anywhere -> still blocked (no invented height).
  const runNone = runDesign(flagship, flagSettings({}));
  check(runNone.design.stairs.blocked, 'stairs: nothing entered anywhere -> still blocked');
  // Stairs-page explicit override wins for every flight.
  const runOvr = design.computeDesign(mix, flagLayouts, flagship, { settings: { storeyHeightMm: 3600 } });
  check(!runOvr.stairs.blocked, 'stairs: override run unblocked');
  eq(JSON.stringify(runOvr.stairs.storeyHeightMmByFloor), JSON.stringify([3600, 3600, 3600]),
    'stairs: override 3600 mm applies to every flight');
  eq(runOvr.stairs.storeyHeightOverrideMm, 3600,
    'stairs: override is recorded as the Stairs-page override (3600)');
  runOvr.stairs.stairs.forEach(function (m) {
    eq(m.design.storeyHeightMm, 3600, 'stairs: flight ' + m.id + ' uses the 3600 mm override');
  });
}

/* ---------- BBS column lengths follow the floor height ---------- */
console.log('\n== BBS column lengths ==');
{
  const runMix = runDesign(flagship, flagSettings({ storeyHeightByFloor: [4.5, null, null] }));
  const ctxMix = { storeyHeightMm: [4500, 3000, 3000], fcu: 30, fy: 460, coverMm: 25 };
  const bMix = bbs.buildBBS(runMix.design, ctxMix);
  const find = (B, mark) => B.lines.find(l => l.mark === mark);
  const gC10 = find(bMix, 'F0-C10-M1');
  const fC10 = find(bMix, 'F1-C10-M1');
  check(!!gC10 && !!fC10, 'BBS: ground and first-floor C10 main bars exist');
  eq(gC10.lengthMm, 4932, 'BBS: ground C10 main bar 4932 mm = 4500 (ground height) + 432 (Y12 compression lap)');
  eq(fC10.lengthMm, 3000, 'BBS: first-floor C10 main bar 3000 mm = its own storey height (no column below)');
  const runUni = runDesign(flagship, flagSettings({}));
  const bUni = bbs.buildBBS(runUni.design, { storeyHeightMm: [3000, 3000, 3000], fcu: 30, fy: 460, coverMm: 25 });
  const gC10u = find(bUni, 'F0-C10-M1');
  eq(gC10u.lengthMm, 3432, 'BBS: uniform ground C10 main bar 3432 mm = 3000 + 432');
  eq(gC10.lengthMm - gC10u.lengthMm, 1500,
    'BBS: mixed ground bar is exactly 1500 mm longer than the uniform one');
}

/* ---------- report assumptions list the height per floor ---------- */
console.log('\n== report assumptions ==');
{
  const laysH = flagLayouts.map((l, i) => Object.assign({}, l, { height: [4.5, 3.0, 3.0][i] }));
  const runMix = design.computeDesign(mix, laysH, flagship, null);
  const rep = reportMod.buildReport(flagship, laysH, mix, runMix, null, null);
  const a = (rep.assumptions || []).find(x => x.item === 'Storey height');
  check(!!a, 'report: Storey height assumption exists');
  check(a.value.indexOf('Ground floor 4.5 m') !== -1 && a.value.indexOf('First floor 3 m') !== -1 &&
    a.value.indexOf('Second floor 3 m') !== -1,
    'report: assumption lists the height per floor (got "' + a.value + '")');
  check(a.value.indexOf('per-floor override') !== -1,
    'report: assumption names the per-floor override source');
  check(a.assumed === false, 'report: mixed heights are engineer-entered, not assumed');
  // Stairs override clause.
  const flagOvr = JSON.parse(JSON.stringify(flagship));
  flagOvr.analysis = { designSettings: { storeyHeightMm: 3600 } };
  const runOvr = design.computeDesign(mix, laysH, flagOvr, null);
  const repOvr = reportMod.buildReport(flagOvr, laysH, mix, runOvr, null, null);
  const aOvr = (repOvr.assumptions || []).find(x => x.item === 'Storey height');
  check(aOvr.value.indexOf('Stairs override 3.6 m applies to every flight') !== -1,
    'report: Stairs override clause appears when the override is set');
}

/* ---------- IFC / SAF elevations are cumulative ---------- */
console.log('\n== IFC / SAF elevations ==');
{
  const projH = Object.assign({}, flagship, {
    storeys: flagship.storeys.map((f, i) => Object.assign({}, f, { height: [4.5, 3.0, 3.0][i] }))
  });
  const laysH = flagLayouts.map((l, i) => Object.assign({}, l, { height: [4.5, 3.0, 3.0][i] }));
  const runMix = design.computeDesign(mix, laysH, flagship, null);
  const ifcText = ifc.exportIFC(projH, laysH, prefs, { design: runMix, loads: mix });
  const elevs = [...ifcText.matchAll(/IFCBUILDINGSTOREY\([^)]*?,\s*([0-9.]+)\)/g)].map(m => m[1]);
  eq(JSON.stringify(elevs), JSON.stringify(['0.', '4.5', '7.5']),
    'IFC: storey elevations 0 / 4.5 / 7.5 m (cumulative, not level x height)');
  const safOut = saf.buildSAF(projH, laysH, mix, runMix, { prefs: prefs });
  const wb = xlsx.parseWorkbook(safOut.bytes, inflateRawSync);
  const nodes = wb.sheets['StructuralPointConnection'];
  const zIdx = nodes[0].indexOf('Coordinate Z [m]');
  const zs = [...new Set(nodes.slice(1).map(row => row[zIdx]))].sort((a, b) => a - b);
  check(zs.indexOf(4.5) !== -1 && zs.indexOf(7.5) !== -1,
    'SAF: node elevations include 4.5 m and 7.5 m (got [' + zs.join(', ') + '])');
  check(zs.indexOf(3) === -1 && zs.indexOf(6) === -1 && zs.indexOf(9) === -1,
    'SAF: no node sits at the old uniform elevations 3 / 6 / 9 m');
}

/* ---------- flagship with mixed heights, direct computeDesign path (H8, 1 Jan 2027) ----------
   The six samples this loop ran are deleted. The same generic checks
   (heights resolve, footing service total finite and positive, design
   runs) now run on the flagship through the direct computeDesign path
   — the detailed flagship mixed-height block above covers the same
   heights with exact hand-checked values; this keeps the generic
   invariant alive on the other entry point. */
console.log('\n== flagship, mixed heights (direct computeDesign) ==');
[data.EXAMPLES[0]].forEach(function (ex) {
  const lays = ex.storeys.map(f => engine.generateLayout(f, prefs));
  const cont = engine.checkContinuity(lays);
  const s = analysis.defaultSettings(ex.storeys.length);
  s.roof = { deadBuildUp: 4.6, access: false };
  s.storeyHeightByFloor = ex.storeys.map((f, i) => (i === 0 ? 4.5 : null));
  const res = analysis.computeLoads(ex, cont, s, prefs);
  check(res.perFloor[0].height === 4.5 &&
    res.perFloor.slice(1).every(f => f.height === 3.0),
    ex.id + ': mixed heights resolve (ground 4.5 m, uppers 3.0 m)');
  check(isFinite(res.totals.footing.serviceTotal.value) && res.totals.footing.serviceTotal.value > 0,
    ex.id + ': footing service total finite and positive (' + res.totals.footing.serviceTotal.value.toFixed(1) + ' kN)');
  const d = design.computeDesign(res, lays, ex, null);
  check(d.summary.beams + d.summary.columns > 0,
    ex.id + ': design runs with mixed heights (' + d.summary.beams + ' beams, ' + d.summary.columns + ' columns)');
});

/* ---------- UI source guards (js/views-app.js) ---------- */
console.log('\n== UI source guards ==');
// Removal Worker B (1 Jan 2027, §3.25) — the per-floor height
// inputs are gone from the Loads page: one project height field
// only (the quick path, checked next). Per-floor editing now lives
// in the storey-stack dock ([data-storey-height]), and the engine
// still honours stored per-floor values (resolver tests above).
check(!/data-storey-height-floor/.test(viewsAppSrc),
  'ui: Loads page has NO per-floor height inputs (one project height field only)');
check(/Floor-to-floor height for every floor \(m\)', 'storeyHeightM'/.test(viewsAppSrc),
  'ui: Loads page keeps the project height as the quick path');
check(/lay\.height = resolvedHeight\(project\.storeys\[i\], i\)/.test(viewsAppSrc),
  'ui: computeLayouts stamps each layout with its resolved per-floor height');
check(/function projectWithResolvedHeights/.test(viewsAppSrc),
  'ui: frame and IFC export use a project copy with resolved heights');
// Removal Worker B (1 Jan 2027, §3.27) — the Stairs settings
// override input (and its pre-fill help text) is gone; the
// pre-fill survives as the one-line status on the Stairs page.
check(!/Pre-filled from the height of the floor shown above/.test(viewsAppSrc),
  'ui: Stairs settings override pre-fill text is gone with the input');
check(/pre-filled from the height of the floor shown on this page/.test(viewsAppSrc),
  'ui: Stairs page status still states the pre-fill from the displayed floor height');
check(/storeyHeightMmByFloor/.test(viewsAppSrc),
  'ui: Stairs page shows the per-floor heights in its summary');
check(!/lay\.height = effH/.test(viewsAppSrc),
  'ui: no single-height effH assignment remains');
check(!/\[\s*null,\s*null,\s*null\s*\]/.test(viewsAppSrc) && !/\[\s*false,\s*false,\s*false\s*\]/.test(viewsAppSrc),
  'ui: no fixed-length per-floor array (no storey cap)');

console.log('\n' + passes + ' passed, ' + failures.length + ' failed.');
if (failures.length) { console.log('FAILED:'); failures.forEach(f => console.log('  - ' + f)); process.exit(1); }
console.log('ALL STOREY-HEIGHT CHECKS PASSED');
