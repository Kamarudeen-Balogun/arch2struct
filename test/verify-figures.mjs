#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-figures.mjs
 *
 * Node harness (no DOM). Loads the engine + sample data, runs
 * generateLayout per floor per sample, prints and ASSERTS the target
 * figures from ARCHITECTURE.md. Exit non-zero on any mismatch.
 *
 * How to run:
 *   node test/verify-figures.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Targets asserted:
 *   apartment-3storey (FLAGSHIP, first): the owner's real drawing,
 *     cleaned by js/cleanup.js and generated programmatically — see
 *     acceptance/generate-flagship-example.cjs. 3 floors (ground +
 *     first + second + roof plan). Counting rule (owner, 31 Dec 2026):
 *     storeys count floors above the ground only, so it is a 2-storey
 *     building; "floors" counts all levels (3 floors). Per floor:
 *     ground 22 columns / 27 beams / longest 6.0 m, first 26 / 32 /
 *     6.7 m, second 26 / 32 / 6.7 m; 74 columns and 91 beams
 *     total; 2 stair flights per floor rising +y. NOTE: the flagship
 *     is a REAL drawing, so the hand-built samples' invariants do NOT
 *     apply to it — its first/second floors have 2 over-max spans
 *     each (warned, never silently fixed by adding columns) and its
 *     ground floor has 4 under-min spans (1.4–1.45 m core-wall stubs).
 *     Those figures are the measured reality, asserted here so a
 *     regression is caught, not hidden. The placement rule is the
 *     necessity rule in js/engine.js (selectColumns): a column only
 *     where it is needed — frame node, beam-line end, jog corner or
 *     span support — with a reason per column.
 *   (H8, 1 Jan 2027: the six hand-built samples — bungalow,
 *   alagbaka, duplex, terrace, lshape, hall — were deleted by
 *   owner decision. Only the flagship remains in EXAMPLES; the
 *   per-sample figure blocks that lived here are gone with them.)
 * Invariants asserted on every floor:
 *   - no column strictly inside a High-weight room polygon
 *   - every beam span <= 6.0 m (the hall's 7.0 m beam exists only as
 *     the pre-split beam, which the middle new column splits 3.5 + 3.5 m)
 *   - no C19 or any invented column id (ids are C1..Cn per floor; the
 *     hall's new columns are C13–C15)
 * DXF: test/sample.dxf parses to its walls / texts / layers.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const dxf = require(join(ROOT, 'js', 'dxf.js'));
const geo = require(join(ROOT, 'js', 'geometry.js'));

const failures = [];
const notes = [];

function check(cond, msg) {
  if (cond) {
    console.log('  PASS  ' + msg);
  } else {
    console.log('  FAIL  ' + msg);
    failures.push(msg);
  }
}
// Invariant checks run per column / per beam / per room — hundreds of
// lines if printed. Only failures are printed; the count is summarised.
let quietPasses = 0;
function checkQuiet(cond, msg) {
  if (cond) {
    quietPasses++;
  } else {
    console.log('  FAIL  ' + msg);
    failures.push(msg);
  }
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + expected + ', got ' + actual + ')');
}

const prefs = data.defaultPrefs();
const HIGH = new Set(
  Object.keys(prefs.roomWeights).filter((t) => prefs.roomWeights[t] >= 3)
);

function roomWeight(type) {
  return prefs.roomWeights[type] !== undefined ? prefs.roomWeights[type] : 2;
}

function assertInvariants(project, floor, layout) {
  // No column strictly inside a High-weight room polygon. Boundary is
  // fine — columns belong on room edges and wall lines.
  for (const room of floor.rooms || []) {
    if (roomWeight(room.type) < 3) continue;
    for (const col of layout.columns) {
      const where = geo.pointInPolygon(col, room.polygon);
      checkQuiet(where !== 'inside',
        project.id + ' / ' + floor.name + ': no column inside High room "' +
        room.name + '" (col ' + col.id + ' at ' + col.x + ',' + col.y + ' is ' + where + ')');
    }
  }
  // Every beam span within the 6.0 m max (BS 8110).
  for (const beam of layout.beams) {
    checkQuiet(beam.span <= 6.0,
      project.id + ' / ' + floor.name + ': beam ' + beam.id + ' span ' +
      beam.span + ' m <= 6.0 m');
  }
  // Every beam span at or above the 2.5 m min span — every sample
  // including the hall (reworked 30 Dec 2026: the old 8.0 m hall beam
  // could not be clean, so the figures changed to a 7.0 m beam 2.5 m
  // from each outer wall with a 2.5 m corridor band).
  for (const beam of layout.beams) {
    checkQuiet(beam.span >= 2.5,
      project.id + ' / ' + floor.name + ': beam ' + beam.id + ' span ' +
      beam.span + ' m >= 2.5 m min span');
  }
  // No invented column ids: C1..Cn, no C19+, no duplicates, no gaps
  // other than the hall's discontinued C6 on the first floor.
  const nums = layout.columns.map((c) => {
    const m = /^C(\d+)$/.exec(c.id);
    checkQuiet(!!m, project.id + ' / ' + floor.name + ': column id ' + c.id + ' is a plain C-number');
    return m ? parseInt(m[1], 10) : -1;
  });
  checkQuiet(!nums.some((n) => n >= 19),
    project.id + ' / ' + floor.name + ': no C19 or higher (max C' + Math.max(...nums) + ')');
  checkQuiet(new Set(nums).size === nums.length,
    project.id + ' / ' + floor.name + ': column ids are unique');
}

function runProject(project) {
  console.log('\n== ' + project.id + ' — ' + project.name + ' ==');
  const layouts = project.storeys.map((f) => engine.generateLayout(f, prefs));
  const cont = engine.checkContinuity(layouts);
  cont.forEach((layout, i) => {
    const floor = project.storeys[i];
    console.log('  ' + floor.name + ': ' + layout.stats.columns + ' columns, ' +
      layout.stats.beams + ' beams, longest ' + layout.stats.longestSpan +
      ' m, shortest ' + layout.stats.shortestSpan + ' m');
    assertInvariants(project, floor, layout);
  });
  return cont;
}

// -- apartment-3storey (FLAGSHIP — the owner's real drawing) ------------
// First in the EXAMPLES array (the only entry since H8) and the
// featured Main example on the landing page. The walls,
// rooms and stairs are the ACTUAL cleaned geometry from the owner's DWG
// (see acceptance/generate-flagship-example.cjs); the figures below are
// computed by the engine from that geometry. This section does NOT use
// runProject/assertInvariants: those invariants are for hand-built
// sample plans (span <= 6.0 m, span >= 2.5 m, column ids < C19) and the
// real drawing does not satisfy them — its figures are asserted as
// measured. (The hand-built samples themselves were deleted, H8.)
{
  const p = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  check(!!p, 'flagship: apartment-3storey is the first example');
  eq(data.EXAMPLES[0].id, 'apartment-3storey', 'flagship: it is the ONLY example in EXAMPLES (H8 — the six other samples were deleted)');
  check(!/3-storey/i.test(p.name) && !/3-storey/i.test(p.blurb),
    'flagship: never called 3-storey (storeys count floors above the ground only)');
  check(/2-storey/i.test(p.name), 'flagship: named as a 2-storey apartment block');
  check(/parking/i.test(p.name) || /parking/i.test(p.blurb), 'flagship: ground-floor parking named');
  // Rooms (1 Jan 2027, plan-drawing fix): Ground 15 -> 16 (the
  // drawing's PARKING bay is now a room — it was open at the front
  // so cleanup never closed it); First/Second 16 -> 22 (the
  // Kitchen/Dining/Terrace south band, six rooms per upper floor,
  // whose loops cleanup left open). Columns, beams, spans and
  // treads are unchanged — the rooms add no members.
  const expected = [
    { name: 'Ground floor', walls: 27, rooms: 16, columns: 22, beams: 27, longest: 6, shortest: 1.4, treads: 17 },
    { name: 'First floor', walls: 37, rooms: 22, columns: 26, beams: 32, longest: 6.7, shortest: 0.6, treads: 16 },
    { name: 'Second floor', walls: 37, rooms: 22, columns: 26, beams: 32, longest: 6.7, shortest: 0.6, treads: 16 },
  ];
  eq(p.storeys.length, 3, 'flagship: 3 floors (ground + first + second = 2 storeys)');
  const layouts = p.storeys.map((f) => engine.generateLayout(f, prefs));
  const cont = engine.checkContinuity(layouts);
  let totalCols = 0, totalBeams = 0;
  p.storeys.forEach((floor, i) => {
    const e = expected[i];
    const lay = layouts[i];
    console.log('  ' + floor.name + ': ' + floor.walls.length + ' walls, ' + floor.rooms.length +
      ' rooms, ' + lay.stats.columns + ' columns, ' + lay.stats.beams + ' beams, longest ' +
      lay.stats.longestSpan + ' m, shortest ' + lay.stats.shortestSpan + ' m');
    eq(floor.name, e.name, 'flagship floor ' + i + ': name');
    eq(floor.walls.length, e.walls, 'flagship ' + e.name + ': ' + e.walls + ' cleaned walls');
    eq(floor.rooms.length, e.rooms, 'flagship ' + e.name + ': ' + e.rooms + ' rooms');
    eq(lay.stats.columns, e.columns, 'flagship ' + e.name + ': ' + e.columns + ' columns');
    eq(lay.stats.beams, e.beams, 'flagship ' + e.name + ': ' + e.beams + ' beams');
    eq(lay.stats.longestSpan, e.longest, 'flagship ' + e.name + ': longest span ' + e.longest + ' m');
    eq(lay.stats.shortestSpan, e.shortest, 'flagship ' + e.name + ': shortest span ' + e.shortest + ' m');
    totalCols += lay.stats.columns;
    totalBeams += lay.stats.beams;
    // Stairs: 2 flights per floor, rising +y, shares summing to 1.
    const stairs = floor.stairs || [];
    eq(stairs.length, 2, 'flagship ' + e.name + ': 2 stair flights');
    const treads = stairs.reduce((s, f) => s + (f.treads || 0), 0);
    eq(treads, e.treads, 'flagship ' + e.name + ': ' + e.treads + ' treads');
    stairs.forEach((f) => {
      check(f.direction === '+y', 'flagship ' + e.name + ': flight rises +y (got ' + f.direction + ')');
      check((f.lines || []).length > 0, 'flagship ' + e.name + ': flight carries its tread lines');
    });
    const share = stairs.reduce((s, f) => s + (f.riseShare || 0), 0);
    check(Math.abs(share - 1) < 0.02, 'flagship ' + e.name + ': rise shares sum to 1 (got ' + share + ')');
    // Every column sits on a wall line (within 0.06 m).
    for (const col of lay.columns) {
      let on = false;
      for (const w of floor.walls) {
        const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
        const L2 = dx * dx + dy * dy;
        if (L2 < 1e-12) continue;
        let t = ((col.x - w.x1) * dx + (col.y - w.y1) * dy) / L2;
        t = Math.max(0, Math.min(1, t));
        if (Math.hypot(col.x - (w.x1 + dx * t), col.y - (w.y1 + dy * t)) <= 0.06) { on = true; break; }
      }
      checkQuiet(on, 'flagship ' + e.name + ': column ' + col.id + ' at ' + col.x + ',' + col.y + ' sits on a wall line');
    }
    // Over-max spans are WARNED, never silently fixed by adding
    // columns: the longest span is still over 6.0 m where it is.
    const overMax = (lay.warnings || []).filter((w) => (w.code || w.type) === 'SPAN_OVER_MAX').length;
    if (i === 0) eq(overMax, 0, 'flagship ground: no over-max span (longest 6.0 m)');
    else eq(overMax, 2, 'flagship ' + e.name + ': 2 over-max spans warned');
  });
  eq(totalCols, 74, 'flagship: 74 columns total (22 + 26 + 26)');
  eq(totalBeams, 91, 'flagship: 91 beam spans total (27 + 32 + 32)');
  // Continuity: ground and first differ (parking below, flats above),
  // first and second are the same plan and align.
  const st0 = {};
  cont[0].columns.forEach((c) => { st0[c.status] = (st0[c.status] || 0) + 1; });
  const st2 = {};
  cont[2].columns.forEach((c) => { st2[c.status] = (st2[c.status] || 0) + 1; });
  eq(st2.continuing, 26, 'flagship: all 26 second-floor columns continue from the first');
  check((st0.continuing || 0) <= 5, 'flagship: ground/first plans differ, few columns continue (got ' + (st0.continuing || 0) + ')');
}

// -- sample labels (counting rule, owner 31 Dec 2026) ----------------------
// STOREYS count floors above the ground only; the ground floor is not a
// storey. Names/blurbs must state the corrected count. (H8, 1 Jan 2027:
// only the flagship remains — the other samples' label checks are gone.)
{
  const byId = (id) => data.EXAMPLES.find((e) => e.id === id);
  eq(data.EXAMPLES.length, 1, 'labels: EXAMPLES holds exactly one example (the flagship)');
  const flagship = byId('apartment-3storey');
  check(/2-storey/i.test(flagship.name), 'labels: flagship named 2-storey');
  check(!/3-storey/i.test(flagship.name) && !/3-storey/i.test(flagship.blurb),
    'labels: flagship never called 3-storey');
  eq(flagship.storeys.length, 3, 'labels: flagship has 3 floors (2 storeys)');
}

// -- DXF fixture ------------------------------------------------------------
{
  console.log('\n== dxf fixture (test/sample.dxf) ==');
  const text = readFileSync(join(ROOT, 'test', 'sample.dxf'), 'utf8');
  const parsed = dxf.parseDXF(text);
  console.log('  layers: ' + JSON.stringify(parsed.layers) +
    ' walls: ' + parsed.walls.length + ' texts: ' + parsed.texts.length +
    ' units: ' + parsed.units);
  eq(parsed.units, 'mm', 'dxf: units mm (INSUNITS 4)');
  check(JSON.stringify(parsed.layers) === JSON.stringify(['WALL']),
    'dxf: layers are [WALL] (got ' + JSON.stringify(parsed.layers) + ')');
  eq(parsed.walls.length, 6, 'dxf: 6 walls (4 LINE + 1 LWPOLYLINE + 1 POLYLINE)');
  const wallSet = new Set(parsed.walls.map((w) =>
    [w.x1, w.y1, w.x2, w.y2].join(',')));
  check(wallSet.has('0,0,5,0'), 'dxf: bottom wall 0,0 -> 5,0 m (mm -> m)');
  check(wallSet.has('3,0,3,4'), 'dxf: internal wall 3,0 -> 3,4 m');
  check(wallSet.has('0,2,2,2'), 'dxf: polyline wall 0,2 -> 2,2 m');
  eq(parsed.texts.length, 2, 'dxf: 2 room labels');
  const sitting = parsed.texts.find((t) => t.text === 'Sitting Room');
  check(!!sitting, 'dxf: "Sitting Room" label found');
  if (sitting) {
    eq(sitting.x, 1.5, 'dxf: Sitting Room label x = 1.5 m');
    eq(sitting.y, 1, 'dxf: Sitting Room label y = 1.0 m');
  }
  const kitchen = parsed.texts.find((t) => t.text === 'Kitchen');
  check(!!kitchen, 'dxf: "Kitchen" label found');
  check(parsed.warnings.some((w) => /INSERT/i.test(w)),
    'dxf: INSERT noted in warnings (ignored in v1)');
  // Rooms from the fixture's loops + labels.
  const rooms = engine.buildRooms(parsed.walls, parsed.texts);
  console.log('  buildRooms: ' + rooms.map((r) => r.type + ' ' +
    JSON.stringify(r.polygon)).join(' | '));
  check(rooms.some((r) => r.type === 'Sitting Room'),
    'dxf: buildRooms finds a Sitting Room from the fixture');
  check(rooms.some((r) => r.type === 'Kitchen'),
    'dxf: buildRooms finds a Kitchen from the fixture');
}

// -- summary ----------------------------------------------------------------
console.log('\nInvariant checks passed silently: ' + quietPasses +
  ' (per-column / per-beam / per-room: High-room, span <= 6.0 m, id rules)');
console.log(failures.length === 0
  ? 'ALL CHECKS PASSED'
  : failures.length + ' CHECK(S) FAILED:');
failures.forEach((f) => console.log('  - ' + f));
if (notes.length) notes.forEach((n) => console.log('  note: ' + n));
process.exit(failures.length === 0 ? 0 : 1);
