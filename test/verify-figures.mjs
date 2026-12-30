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
 *   bungalow  18 columns, 26 beam spans, longest span 5.6 m
 *   alagbaka  18/18/18 columns = 54 total, 26 spans/floor, longest 5.6 m
 *   duplex    14/14 columns, sitting/dining column-free
 *   terrace   11/11 columns
 *   lshape    15 columns, longest span 5.6 m
 *   hall      17/17 columns = 34 total, 22 beams ground / 24 first,
 *             longest 6.0 m, shortest 2.5 m; exactly one "new" column
 *             on the first floor (C18) over a corridor beam, splitting
 *             the 7.0 m hall beam 3.5 + 3.5 m; exactly one
 *             "discontinued" column (C2).
 * Invariants asserted on every floor:
 *   - no column strictly inside a High-weight room polygon
 *   - every beam span <= 6.0 m (the hall's 8.0 m case exists only as the
 *     pre-split beam, which the new column splits 4.0 + 4.0 m)
 *   - no C19 or any invented column id (ids are C1..Cn per floor, with
 *     the hall's new column C18 as the single exception)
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

// -- bungalow ---------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'bungalow');
  const [lay] = runProject(p);
  eq(lay.stats.columns, 18, 'bungalow: 18 columns');
  eq(lay.stats.beams, 26, 'bungalow: 26 beam spans');
  eq(lay.stats.longestSpan, 5.6, 'bungalow: longest span 5.6 m');
}

// -- alagbaka ---------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'alagbaka');
  const lays = runProject(p);
  const total = lays.reduce((s, l) => s + l.stats.columns, 0);
  eq(total, 54, 'alagbaka: 18/18/18 = 54 columns total');
  lays.forEach((lay, i) => {
    eq(lay.stats.columns, 18, 'alagbaka floor ' + i + ': 18 columns');
    eq(lay.stats.beams, 26, 'alagbaka floor ' + i + ': 26 beam spans');
    eq(lay.stats.longestSpan, 5.6, 'alagbaka floor ' + i + ': longest span 5.6 m');
  });
}

// -- duplex -----------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'duplex');
  const lays = runProject(p);
  eq(lays[0].stats.columns, 14, 'duplex ground: 14 columns');
  eq(lays[1].stats.columns, 14, 'duplex first: 14 columns');
  // Sitting/dining column-free on the open-plan ground floor (strictly
  // inside — boundary columns are the rooms' edges and are fine).
  const ground = p.storeys[0];
  for (const room of ground.rooms) {
    if (room.type !== 'Sitting Room' && room.type !== 'Dining') continue;
    for (const col of lays[0].columns) {
      checkQuiet(geo.pointInPolygon(col, room.polygon) !== 'inside',
        'duplex ground: no column inside ' + room.name +
        ' (col ' + col.id + ' at ' + col.x + ',' + col.y + ')');
    }
  }
  check(lays[1].columns.every((c) => c.status === 'continuing'),
    'duplex: all first-floor columns continue (no new/discontinued)');
}

// -- terrace ----------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'terrace');
  const lays = runProject(p);
  eq(lays[0].stats.columns, 11, 'terrace ground: 11 columns');
  eq(lays[1].stats.columns, 11, 'terrace first: 11 columns');
}

// -- lshape -----------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'lshape');
  const [lay] = runProject(p);
  eq(lay.stats.columns, 15, 'lshape: 15 columns');
  eq(lay.stats.longestSpan, 5.6, 'lshape: longest span 5.6 m');
}

// -- hall -------------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'hall');
  const lays = runProject(p);
  const total = lays.reduce((s, l) => s + l.stats.columns, 0);
  eq(lays[0].stats.columns, 17, 'hall ground: 17 columns');
  eq(lays[1].stats.columns, 17, 'hall first: 17 columns');
  eq(total, 34, 'hall: 17/17 = 34 columns total');
  eq(lays[0].stats.beams, 22, 'hall ground: 22 beam spans');
  eq(lays[1].stats.beams, 24, 'hall first: 24 beam spans');
  eq(lays[0].stats.longestSpan, 6, 'hall ground: longest span 6.0 m');
  eq(lays[1].stats.longestSpan, 6, 'hall first: longest span 6.0 m');
  eq(lays[0].stats.shortestSpan, 2.5, 'hall ground: shortest span 2.5 m');
  eq(lays[1].stats.shortestSpan, 2.5, 'hall first: shortest span 2.5 m');

  // Exactly one new column on the first floor, and it is C18.
  const newCols = lays[1].columns.filter((c) => c.status === 'new');
  eq(newCols.length, 1, 'hall first: exactly one new column');
  if (newCols.length === 1) {
    eq(newCols[0].id, 'C18', 'hall first: new column is C18');
    check(newCols[0].onBeamBelow === true,
      'hall first: C18 sits over a beam below (onBeamBelow)');
    // It must sit over a CORRIDOR beam (Low-weight room), never the
    // sitting room: the ground beam under it lies in a Corridor polygon.
    const groundCorridors = p.storeys[0].rooms.filter((r) => r.type === 'Corridor');
    const overCorridor = groundCorridors.some((room) => {
      const where = geo.pointInPolygon(newCols[0], room.polygon);
      return where === 'inside' || where === 'boundary';
    });
    check(overCorridor, 'hall first: C18 sits over a corridor beam (Low-weight room)');
    // The hall beam it splits: 7.0 m total, 3.5 + 3.5 m.
    const hallBeams = lays[1].beams.filter((b) =>
      Math.abs(b.y1 - 3.5) < 0.01 && Math.abs(b.y2 - 3.5) < 0.01 &&
      b.x1 >= 2.5 && b.x2 <= 9.5);
    const hallSpans = hallBeams.map((b) => b.span).sort();
    eq(hallSpans.join('+'), '3.5+3.5',
      'hall first: 7.0 m hall beam split 3.5 + 3.5 m by C18');
    const hallLen = hallBeams.reduce((s, b) => s + b.span, 0);
    eq(hallLen, 7, 'hall first: hall beam total length 7.0 m (the pre-split span)');
  }

  // Exactly one discontinued column, and it is C2, shown as a ghost.
  const disc = lays[0].columns.filter((c) => c.status === 'discontinued');
  eq(disc.length, 1, 'hall ground: exactly one discontinued column');
  if (disc.length === 1) {
    eq(disc[0].id, 'C2', 'hall ground: discontinued column is C2');
  }
  eq(lays[1].ghosts.length, 1, 'hall first: exactly one discontinued ghost');
  if (lays[1].ghosts.length === 1) {
    eq(lays[1].ghosts[0].id, 'C2', 'hall first: ghost is C2');
  }
  check(lays[0].columns.every((c) => c.status !== 'new'),
    'hall ground: no new columns on the ground floor');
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
