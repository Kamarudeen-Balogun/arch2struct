#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-cleanup.mjs
 *
 * Node harness (no DOM). Loads js/cleanup.js (+ geometry) and asserts
 * the wall-cleanup rules on synthetic cases with known geometry, plus
 * the removal-report categories. Exit non-zero on any mismatch.
 *
 * How to run:
 *   node test/verify-cleanup.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Thresholds asserted (measured on the owner's real drawing — see the
 * cleanup module header and the acceptance run):
 *   face-pair merge distance 0.20–0.25 m (centre 0.225), overlap >= 0.5 m
 *   minimum keepable segment 0.5 m
 *   gap-bridge maximum 2.0 m (max true opening 1.88 m, min inter-wall
 *   gap 2.18 m — clean empty band 1.9–2.2 m)
 *   endpoint snap / T-extension ~0.30 m
 *   grid line: length > 20 m
 *   stair treads: parallel lines 0.25–0.35 m apart, >= 3 in a chain
 *
 * Cases:
 *   double wall -> one centreline (faces at 0 and 0.22 m)
 *   1.8 m window/door gap bridged; 2.5 m inter-wall gap NOT bridged
 *   window bundle (face/glass/face) -> one wall, glass dropped
 *   stair treads -> stairs channel (not walls, not dropped), UP label
 *     sets the direction of rise
 *   jamb closer -> dropped (reason 'jamb-closer')
 *   grid line (> 20 m) -> dropped (reason 'grid')
 *   isolated single line -> dropped, never turned into a wall
 *   S-STRS layer -> stairs channel even without a bundle pattern
 *   removalReport -> parser-skipped categories named by count
 *   no module-level mutable state -> two calls are independent
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const cleanup = require(join(ROOT, 'js', 'cleanup.js'));

const failures = [];
function check(cond, msg) {
  if (cond) console.log('  PASS  ' + msg);
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + expected + ', got ' + actual + ')');
}
function near(actual, expected, tol, msg) {
  check(Math.abs(actual - expected) <= tol, msg + ' (expected ' + expected + ' ± ' + tol + ', got ' + actual + ')');
}
function hasWall(walls, x1, y1, x2, y2, msg) {
  const found = walls.some((w) =>
    Math.abs(w.x1 - x1) < 0.011 && Math.abs(w.y1 - y1) < 0.011 &&
    Math.abs(w.x2 - x2) < 0.011 && Math.abs(w.y2 - y2) < 0.011);
  check(found, msg + ' (wall ' + x1 + ',' + y1 + ' -> ' + x2 + ',' + y2 + ' present)');
}
function noWallNear(walls, y, tol, msg) {
  const found = walls.some((w) =>
    (Math.abs(w.y1 - y) < tol && Math.abs(w.y2 - y) < tol) ||
    (Math.abs(w.x1 - y) < tol && Math.abs(w.x2 - y) < tol));
  check(!found, msg);
}

// -- 1. double wall -> one centreline --------------------------------------
{
  console.log('\n== double wall ==');
  // Two faces 0.22 m apart, 10 m long, with a 1.8 m gap in both faces
  // (a window/door opening): the faces are split 0–4 and 5.8–10.
  const walls = [
    { x1: 0, y1: 0, x2: 4, y2: 0, layer: 'line' },
    { x1: 5.8, y1: 0, x2: 10, y2: 0, layer: 'line' },
    { x1: 0, y1: 0.22, x2: 4, y2: 0.22, layer: 'line' },
    { x1: 5.8, y1: 0.22, x2: 10, y2: 0.22, layer: 'line' },
  ];
  const out = cleanup.cleanupWalls(walls, []);
  eq(out.walls.length, 1, 'double wall: one centreline out');
  hasWall(out.walls, 0, 0.11, 10, 0.11, 'double wall: centreline at 0.11 m, bridged across the 1.8 m gap');
  eq(out.report.mergedPairs, 2, 'double wall: 2 face pairs merged');
  check(out.report.bridgedGaps >= 1, 'double wall: the 1.8 m gap was bridged (got ' + out.report.bridgedGaps + ')');
  near(out.report.recoveredLengthM, 10, 0.05, 'double wall: recovered length 10 m');
}

// -- 2. 2.5 m inter-wall gap NOT bridged ------------------------------------
{
  console.log('\n== gap bridging limits ==');
  // Two separate walls on the same line, 2.5 m apart (an inter-wall
  // gap, not an opening): each is a double wall, so both survive.
  const walls = [
    { x1: 0, y1: 0, x2: 4, y2: 0, layer: 'line' },
    { x1: 0, y1: 0.22, x2: 4, y2: 0.22, layer: 'line' },
    { x1: 6.5, y1: 0, x2: 10, y2: 0, layer: 'line' },
    { x1: 6.5, y1: 0.22, x2: 10, y2: 0.22, layer: 'line' },
  ];
  const out = cleanup.cleanupWalls(walls, []);
  eq(out.walls.length, 2, '2.5 m gap: two walls out, not joined');
  hasWall(out.walls, 0, 0.11, 4, 0.11, '2.5 m gap: first wall kept');
  hasWall(out.walls, 6.5, 0.11, 10, 0.11, '2.5 m gap: second wall kept');
  eq(out.report.bridgedGaps, 0, '2.5 m gap: nothing bridged');
}

// -- 3. window bundle -> one wall, glass dropped ---------------------------
{
  console.log('\n== window bundle ==');
  // Face / glass / face: faces at 0 and 0.22 m, a glass line at 0.11 m.
  // The glass sits BETWEEN the faces — the pair is still a wall (the
  // old "line between faces" veto was measured wrong and reverted).
  const walls = [
    { x1: 0, y1: 0, x2: 8, y2: 0, layer: 'line' },
    { x1: 0, y1: 0.22, x2: 8, y2: 0.22, layer: 'line' },
    { x1: 0, y1: 0.11, x2: 8, y2: 0.11, layer: 'line' },
  ];
  const out = cleanup.cleanupWalls(walls, []);
  eq(out.walls.length, 1, 'window bundle: one wall out');
  hasWall(out.walls, 0, 0.11, 8, 0.11, 'window bundle: centreline at 0.11 m');
  noWallNear(out.walls, 0, 0.05, 'window bundle: no wall at the lower face line');
  noWallNear(out.walls, 0.22, 0.05, 'window bundle: no wall at the upper face line');
  check(out.report.droppedLines.some((d) => d.reason === 'no-partner' || d.reason === 'unpaired'),
    'window bundle: the glass line was dropped, not made a wall');
}

// -- 4. stair treads -> stairs channel, UP label sets direction ------------
{
  console.log('\n== stair treads ==');
  // Four treads at 0.30 m spacing, x 12–15, rising +y (UP label at
  // the top end). They must become a flight — never a wall, never
  // dropped — and the flight must carry the tread count and the
  // direction of rise.
  const walls = [
    { x1: 12, y1: 8.3, x2: 15, y2: 8.3, layer: 'line' },
    { x1: 12, y1: 8.6, x2: 15, y2: 8.6, layer: 'line' },
    { x1: 12, y1: 8.9, x2: 15, y2: 8.9, layer: 'line' },
    { x1: 12, y1: 9.2, x2: 15, y2: 9.2, layer: 'line' },
  ];
  const out = cleanup.cleanupWalls(walls, [{ text: 'UP', x: 13.5, y: 9.5 }]);
  eq(out.walls.length, 0, 'stair treads: no walls out');
  eq(out.stairs.length, 1, 'stair treads: one flight');
  eq(out.stairs[0].treads, 4, 'stair treads: flight has 4 treads');
  eq(out.stairs[0].direction, '+y', 'stair treads: direction +y from the UP label');
  eq(out.report.stairsKept, 1, 'stair treads: stairsKept 1');
  check(!out.report.droppedLines.some((d) => d.reason === 'stair-bundle'),
    'stair treads: no stair-bundle drop reason (stairs are never removed)');
  // A glass line between treads must not break the flight (the chain
  // may skip intervening positions).
  const withGlass = walls.concat([{ x1: 12, y1: 8.45, x2: 15, y2: 8.45, layer: 'line' }]);
  const out2 = cleanup.cleanupWalls(withGlass, [{ text: 'UP', x: 13.5, y: 9.5 }]);
  eq(out2.stairs.length, 1, 'stair treads: glass line between treads does not break the flight');
  eq(out2.stairs[0].treads, 4, 'stair treads: still 4 treads with the glass line present');
}

// -- 5. S-STRS layer -> stairs channel -------------------------------------
{
  console.log('\n== S-STRS layer ==');
  const walls = [
    { x1: 5, y1: 3, x2: 8, y2: 3, layer: 'S-STRS' },
    { x1: 5, y1: 3.3, x2: 8, y2: 3.3, layer: 'S-STRS' },
    { x1: 5, y1: 3.6, x2: 8, y2: 3.6, layer: 'S-STRS' },
  ];
  const out = cleanup.cleanupWalls(walls, []);
  eq(out.stairs.length, 1, 'S-STRS: one flight from the stair layer');
  eq(out.walls.length, 0, 'S-STRS: no walls from the stair layer');
}

// -- 6. jamb closer dropped --------------------------------------------------
{
  console.log('\n== jamb closer ==');
  // A short (0.60 m) segment spanning a >= 3-line window bundle is a
  // window jamb, not a wall face: its twin 0.23 m away would otherwise
  // pair into a false 0.60 m wall.
  const walls = [
    // The window bundle (H lines at 6.91 / 6.98 / 7.13 / 7.36 / 7.51).
    { x1: 0, y1: 6.91, x2: 10, y2: 6.91, layer: 'line' },
    { x1: 0, y1: 6.98, x2: 10, y2: 6.98, layer: 'line' },
    { x1: 0, y1: 7.13, x2: 10, y2: 7.13, layer: 'line' },
    { x1: 0, y1: 7.36, x2: 10, y2: 7.36, layer: 'line' },
    { x1: 0, y1: 7.51, x2: 10, y2: 7.51, layer: 'line' },
    // Two jamb closers, 0.23 m apart, spanning the full band.
    { x1: 4, y1: 6.91, x2: 4, y2: 7.51, layer: 'line' },
    { x1: 4.23, y1: 6.91, x2: 4.23, y2: 7.51, layer: 'line' },
  ];
  const out = cleanup.cleanupWalls(walls, []);
  check(out.report.droppedLines.some((d) => d.reason === 'jamb-closer'),
    'jamb closer: at least one closer dropped as jamb-closer');
  const closerWalls = out.walls.filter((w) => Math.abs(w.x1 - 4.11) < 0.05 && Math.abs(w.x2 - 4.11) < 0.05);
  eq(closerWalls.length, 0, 'jamb closer: no false 0.60 m wall at the jamb pair');
}

// -- 7. grid line dropped ----------------------------------------------------
{
  console.log('\n== grid line ==');
  const walls = [
    { x1: 0, y1: 0, x2: 24, y2: 0, layer: 'Grids' },
    { x1: 0, y1: 0, x2: 8, y2: 0, layer: 'line' },
    { x1: 0, y1: 0.22, x2: 8, y2: 0.22, layer: 'line' },
  ];
  const out = cleanup.cleanupWalls(walls, []);
  check(out.report.dropped.grid >= 1, 'grid line: the 24 m line dropped as grid');
  eq(out.walls.length, 1, 'grid line: the real wall still survives');
}

// -- 8. isolated line dropped (no invention) ---------------------------------
{
  console.log('\n== no invention ==');
  const walls = [
    { x1: 3, y1: 3, x2: 9, y2: 3, layer: 'line' },
  ];
  const out = cleanup.cleanupWalls(walls, []);
  eq(out.walls.length, 0, 'isolated line: no wall out');
  check(out.report.dropped['no-partner'] >= 1, 'isolated line: dropped as no-partner');
  eq(out.report.bridgedGaps, 0, 'isolated line: nothing bridged');
  eq(out.stairs.length, 0, 'isolated line: no stair invented');
}

// -- 9. short + diagonal dropped ---------------------------------------------
{
  console.log('\n== short and diagonal ==');
  const walls = [
    { x1: 0, y1: 0, x2: 0.3, y2: 0, layer: 'line' },
    { x1: 0, y1: 0, x2: 5, y2: 5, layer: 'line' },
    { x1: 0, y1: 2, x2: 8, y2: 2, layer: 'line' },
    { x1: 0, y1: 2.22, x2: 8, y2: 2.22, layer: 'line' },
  ];
  const out = cleanup.cleanupWalls(walls, []);
  check(out.report.dropped.short >= 1, 'short: the 0.30 m segment dropped as short');
  check(out.report.dropped.diagonal >= 1, 'diagonal: the 45-degree line dropped as diagonal');
  eq(out.walls.length, 1, 'short/diagonal: the real wall still survives');
}

// -- 10. removalReport categories --------------------------------------------
{
  console.log('\n== removal report ==');
  const parsed = {
    walls: [],
    texts: [
      { text: 'Sitting Room', x: 2, y: 2 },
      { text: 'UP', x: 5, y: 5 },
      { text: '175mm RISERS X 300mm TREADS', x: 6, y: 6 },
      { text: 'NGL +0.00', x: 1, y: 1 },
      { text: 'SECTION A-A', x: 9, y: 9 },
    ],
    skipped: { INSERT: 12, DIMENSION: 7, HATCH: 3, CIRCLE: 5, ARC: 1, SPLINE: 2, ATTRIB: 1 },
  };
  const result = {
    report: {
      inputWalls: 10, outputWalls: 2, mergedPairs: 1, bridgedGaps: 0,
      stairsKept: 1, stairTreads: 4,
      dropped: { diagonal: 1, short: 2, grid: 0, 'jamb-closer': 1, 'no-partner': 3, unpaired: 1, 'duplicate-parallel': 0, fragment: 0, duplicate: 0 },
    },
  };
  const rep = cleanup.removalReport(parsed, result);
  eq(rep.categories.blocks, 12, 'removalReport: INSERT blocks counted');
  eq(rep.categories.dimensions, 7, 'removalReport: DIMENSION counted');
  eq(rep.categories.hatches, 3, 'removalReport: HATCH counted');
  eq(rep.categories.curves, 8, 'removalReport: ARC+CIRCLE+SPLINE counted as curves');
  eq(rep.categories.otherEntities, 1, 'removalReport: ATTRIB counted as other');
  eq(rep.categories.annotations, 2, 'removalReport: non-room, non-stair texts are annotations');
  eq(rep.categories.nonWallLines, 8, 'removalReport: non-wall lines are the cleanup drops');
  eq(rep.keptRoomLabels, 1, 'removalReport: the room label is kept, not an annotation');
  eq(rep.keptStairLabels, 2, 'removalReport: UP + stair note are kept as stair labels');
  eq(rep.keptStairs, 1, 'removalReport: stairs are kept, never removed');
}

// -- 11. no module-level mutable state ---------------------------------------
{
  console.log('\n== no shared state ==');
  const a = cleanup.cleanupWalls([
    { x1: 0, y1: 0, x2: 8, y2: 0, layer: 'line' },
    { x1: 0, y1: 0.22, x2: 8, y2: 0.22, layer: 'line' },
  ], []);
  const b = cleanup.cleanupWalls([
    { x1: 0, y1: 0, x2: 4, y2: 0, layer: 'line' },
  ], []);
  eq(a.walls.length, 1, 'no shared state: first call still returns its own wall');
  eq(b.walls.length, 0, 'no shared state: second call (isolated line) returns no wall');
  eq(b.report.mergedPairs, 0, 'no shared state: second call reports no merged pairs');
  check(a.report !== b.report, 'no shared state: reports are separate objects');
}

// -- summary ------------------------------------------------------------------
console.log(failures.length === 0
  ? '\nALL CLEANUP CHECKS PASSED'
  : '\n' + failures.length + ' CLEANUP CHECK(S) FAILED:');
failures.forEach((f) => console.log('  - ' + f));
process.exit(failures.length === 0 ? 0 : 1);
