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
 *   bungalow  15 columns, 21 beam spans, longest span 5.6 m
 *   alagbaka  15/15/15 columns = 45 total, 21 spans/floor, longest 5.6 m
 *   duplex    12/12 columns, sitting/dining column-free
 *   terrace   11/11 columns
 *   lshape    13 columns, longest span 5.6 m
 *   hall      9/12 columns = 21 total, 12 beams ground / 15 first,
 *             longest 6.0 m, shortest 3.0 m ground / 2.5 m first;
 *             three "new" columns on the first floor on the hall beam
 *             line — the middle one (6, 3.5) over the ground-floor
 *             spine beam, splitting the 7.0 m hall beam 3.5 + 3.5 m,
 *             the two end ones warned (no beam below); none
 *             discontinued.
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
// First in the EXAMPLES array and first on the Examples page. The walls,
// rooms and stairs are the ACTUAL cleaned geometry from the owner's DWG
// (see acceptance/generate-flagship-example.cjs); the figures below are
// computed by the engine from that geometry. This section does NOT use
// runProject/assertInvariants: those invariants are for the hand-built
// samples (span <= 6.0 m, span >= 2.5 m, column ids < C19) and the real
// drawing does not satisfy them — its figures are asserted as measured.
{
  const p = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  check(!!p, 'flagship: apartment-3storey is the first example');
  eq(data.EXAMPLES[0].id, 'apartment-3storey', 'flagship: it is FIRST in EXAMPLES (ahead of the bungalow)');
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

// -- bungalow ---------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'bungalow');
  const [lay] = runProject(p);
  eq(lay.stats.columns, 15, 'bungalow: 15 columns');
  eq(lay.stats.beams, 21, 'bungalow: 21 beam spans');
  eq(lay.stats.longestSpan, 5.6, 'bungalow: longest span 5.6 m');
}

// -- alagbaka ---------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'alagbaka');
  const lays = runProject(p);
  const total = lays.reduce((s, l) => s + l.stats.columns, 0);
  eq(total, 45, 'alagbaka: 15/15/15 = 45 columns total');
  lays.forEach((lay, i) => {
    eq(lay.stats.columns, 15, 'alagbaka floor ' + i + ': 15 columns');
    eq(lay.stats.beams, 21, 'alagbaka floor ' + i + ': 21 beam spans');
    eq(lay.stats.longestSpan, 5.6, 'alagbaka floor ' + i + ': longest span 5.6 m');
  });
}

// -- duplex -----------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'duplex');
  const lays = runProject(p);
  eq(lays[0].stats.columns, 12, 'duplex ground: 12 columns');
  eq(lays[1].stats.columns, 12, 'duplex first: 12 columns');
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
  eq(lay.stats.columns, 13, 'lshape: 13 columns');
  eq(lay.stats.longestSpan, 5.6, 'lshape: longest span 5.6 m');
}

// -- hall -------------------------------------------------------------------
{
  const p = data.EXAMPLES.find((e) => e.id === 'hall');
  const lays = runProject(p);
  const total = lays.reduce((s, l) => s + l.stats.columns, 0);
  eq(lays[0].stats.columns, 9, 'hall ground: 9 columns');
  eq(lays[1].stats.columns, 12, 'hall first: 12 columns');
  eq(total, 21, 'hall: 9/12 = 21 columns total');
  eq(lays[0].stats.beams, 12, 'hall ground: 12 beam spans');
  eq(lays[1].stats.beams, 15, 'hall first: 15 beam spans');
  eq(lays[0].stats.longestSpan, 6, 'hall ground: longest span 6.0 m');
  eq(lays[1].stats.longestSpan, 6, 'hall first: longest span 6.0 m');
  eq(lays[0].stats.shortestSpan, 3, 'hall ground: shortest span 3.0 m');
  eq(lays[1].stats.shortestSpan, 2.5, 'hall first: shortest span 2.5 m');

  // Three new columns on the first floor, all on the hall beam line
  // (2.5, 3.5) - (9.5, 3.5). The middle one is over the ground-floor
  // spine beam; the two end ones have no beam below and are warned.
  const newCols = lays[1].columns.filter((c) => c.status === 'new');
  eq(newCols.length, 3, 'hall first: exactly three new columns');
  if (newCols.length === 3) {
    eq(newCols.map((c) => c.id).join(','), 'C13,C14,C15',
      'hall first: new columns are C13, C14, C15');
    eq(newCols.map((c) => c.x + ',' + c.y).join(' | '), '2.5,3.5 | 6,3.5 | 9.5,3.5',
      'hall first: new columns sit on the hall beam line');
    const mid = newCols[1];
    check(mid.onBeamBelow === true,
      'hall first: middle new column (6, 3.5) sits over a beam below (onBeamBelow)');
    // It must sit over a CORRIDOR beam (Low-weight room), never the
    // sitting room: the ground beam under it lies in a Corridor polygon.
    const groundCorridors = p.storeys[0].rooms.filter((r) => r.type === 'Corridor');
    const overCorridor = groundCorridors.some((room) => {
      const where = geo.pointInPolygon(mid, room.polygon);
      return where === 'inside' || where === 'boundary';
    });
    check(overCorridor, 'hall first: middle new column sits over a corridor beam (Low-weight room)');
    check(newCols[0].onBeamBelow === false && newCols[2].onBeamBelow === false,
      'hall first: end new columns (2.5, 3.5) and (9.5, 3.5) have no beam below');
    const noBeamWarns = (lays[1].warnings || []).filter((w) => w.code === 'NEW_COLUMN_NO_BEAM').length;
    eq(noBeamWarns, 2, 'hall first: 2 NEW_COLUMN_NO_BEAM warnings (the end columns)');
    // The hall beam it splits: 7.0 m total, 3.5 + 3.5 m.
    const hallBeams = lays[1].beams.filter((b) =>
      Math.abs(b.y1 - 3.5) < 0.01 && Math.abs(b.y2 - 3.5) < 0.01 &&
      b.x1 >= 2.5 && b.x2 <= 9.5);
    const hallSpans = hallBeams.map((b) => b.span).sort();
    eq(hallSpans.join('+'), '3.5+3.5',
      'hall first: 7.0 m hall beam split 3.5 + 3.5 m by the middle new column');
    const hallLen = hallBeams.reduce((s, b) => s + b.span, 0);
    eq(hallLen, 7, 'hall first: hall beam total length 7.0 m (the pre-split span)');
  }

  // No discontinued column: the ground floor has no column at (2.5, 0)
  // — its south wall runs 0–6–12 as two 6.0 m spans — so there is
  // nothing to discontinue and no ghost upstairs.
  const disc = lays[0].columns.filter((c) => c.status === 'discontinued');
  eq(disc.length, 0, 'hall ground: no discontinued column');
  eq(lays[1].ghosts.length, 0, 'hall first: no discontinued ghost');
  check(lays[0].columns.every((c) => c.status !== 'new'),
    'hall ground: no new columns on the ground floor');
}

// -- sample labels (counting rule, owner 31 Dec 2026) ----------------------
// STOREYS count floors above the ground only; the ground floor is not a
// storey. Names/blurbs must state the corrected count, and a ground-only
// sample must carry no storey wording at all.
{
  const byId = (id) => data.EXAMPLES.find((e) => e.id === id);
  const flagship = byId('apartment-3storey');
  check(/2-storey/i.test(flagship.name), 'labels: flagship named 2-storey');
  check(!/3-storey/i.test(flagship.name) && !/3-storey/i.test(flagship.blurb),
    'labels: flagship never called 3-storey');
  eq(flagship.storeys.length, 3, 'labels: flagship has 3 floors (2 storeys)');
  const alagbaka = byId('alagbaka');
  eq(alagbaka.storeys.length, 3, 'labels: Alagbaka has 3 floors (ground + first + second)');
  check(/2-storey/i.test(alagbaka.name), 'labels: Alagbaka named 2-storey');
  check(!/3-storey/i.test(alagbaka.name) && !/3-storey/i.test(alagbaka.blurb),
    'labels: Alagbaka never called 3-storey');
  const duplex = byId('duplex');
  eq(duplex.storeys.length, 2, 'labels: duplex has 2 floors (ground + first = 1 storey)');
  check(/1-storey/i.test(duplex.name), 'labels: duplex named 1-storey');
  check(!/2-storey/i.test(duplex.name) && !/two-storey/i.test(duplex.blurb || ''),
    'labels: duplex never called 2-storey');
  const terrace = byId('terrace');
  eq(terrace.storeys.length, 2, 'labels: terrace has 2 floors (ground + first = 1 storey)');
  check(/one-storey/i.test(terrace.blurb), 'labels: terrace blurb says one-storey');
  check(!/2-storey/i.test(terrace.name) && !/two-storey/i.test(terrace.blurb || ''),
    'labels: terrace never called 2-storey');
  const hall = byId('hall');
  eq(hall.storeys.length, 2, 'labels: hall has 2 floors (ground + first = 1 storey)');
  check(!/2-storey/i.test(hall.name) && !/two-storey/i.test(hall.blurb || ''),
    'labels: hall never called 2-storey');
  const bungalow = byId('bungalow');
  eq(bungalow.storeys.length, 1, 'labels: bungalow has 1 floor (ground only)');
  check(!/storey/i.test(bungalow.name) && !/storey/i.test(bungalow.blurb),
    'labels: bungalow carries no storey wording');
  const lshape = byId('lshape');
  eq(lshape.storeys.length, 1, 'labels: L-shaped bungalow has 1 floor (ground only)');
  check(!/storey/i.test(lshape.name) && !/storey/i.test(lshape.blurb),
    'labels: L-shaped bungalow carries no storey wording');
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
