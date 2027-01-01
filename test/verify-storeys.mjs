#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-storeys.mjs
 *
 * Node harness (no DOM). Proves the site has NO storey cap: it builds a
 * 5-floor project (4 storeys above ground) from the Alagbaka sample plan
 * (floors 4 and 5 reuse the top floor's walls, exactly as the New Project
 * "Reuse the same plan for repeated floors" path does) and asserts the
 * engine, continuity and exports all work at five floors — and that
 * nothing in the app code hard-codes a storey count.
 *
 * How to run:
 *   node test/verify-storeys.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Figures asserted (computed from the geometry by the probe run, never
 * asserted first): every floor 15 columns / 21 beams, longest span
 * 5.6 m, shortest 2.5 m; all 15 columns continuing on every floor
 * above ground (identical plans), no new, no discontinued, no ghosts,
 * no warnings; 75 columns and 105 beams total. IFC: 5 floors at
 * elevations 0/3/6/9/12 m, 75 IfcColumns, 105 IfcBeams, each floor's
 * containment block holding exactly that floor's 36 members. DXF:
 * Prota 75 column rectangles; drawing 75 column rectangles, all five
 * storey labels, 'C1 225x225' once per floor.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const ifc = require(join(ROOT, 'js', 'ifc.js'));
const dxfexport = require(join(ROOT, 'js', 'dxfexport.js'));

const failures = [];

function check(cond, msg) {
  if (cond) {
    console.log('  PASS  ' + msg);
  } else {
    console.log('  FAIL  ' + msg);
    failures.push(msg);
  }
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + expected + ', got ' + actual + ')');
}
function countOccurrences(text, re) {
  return (text.match(re) || []).length;
}

const prefs = data.defaultPrefs();
const clone = (o) => JSON.parse(JSON.stringify(o));

// -- 4-storey project: Alagbaka plan, floors 4 + 5 reuse the top floor --
const base = data.EXAMPLES.find((e) => e.id === 'alagbaka');
check(!!base, 'alagbaka sample exists');
const storeys = base.storeys.map(clone);
[['Third floor', 3], ['Fourth floor', 4]].forEach(([name, level]) => {
  const f = clone(base.storeys[2]);
  f.name = name;
  f.level = level;
  storeys.push(f);
});
eq(storeys.length, 5, '4-storey project: 5 floors built (ground + 4 above)');

const project = {
  id: 'alagbaka-4storey', name: 'Alagbaka 4-storey',
  createdAt: '2026-12-31T00:00:00.000Z', updatedAt: '2026-12-31T00:00:00.000Z',
  status: 'Draft', storeys, prefs, overrides: {}
};

console.log('\n== engine at 5 floors (4 storeys) ==');
const layouts = engine.checkContinuity(storeys.map((f) => engine.generateLayout(f, prefs)));
let totalCols = 0, totalBeams = 0;
layouts.forEach((lay, i) => {
  const floor = storeys[i];
  console.log('  ' + floor.name + ': ' + lay.stats.columns + ' columns, ' +
    lay.stats.beams + ' beams, longest ' + lay.stats.longestSpan +
    ' m, shortest ' + lay.stats.shortestSpan + ' m');
  eq(lay.stats.columns, 15, floor.name + ': 15 columns');
  eq(lay.stats.beams, 21, floor.name + ': 21 beam spans');
  eq(lay.stats.longestSpan, 5.6, floor.name + ': longest span 5.6 m');
  eq(lay.stats.shortestSpan, 2.5, floor.name + ': shortest span 2.5 m');
  totalCols += lay.stats.columns;
  totalBeams += lay.stats.beams;
  // Continuity across all five floors: identical plans, so every column
  // above ground continues the one below — none new, none discontinued.
  const st = {};
  lay.columns.forEach((c) => { st[c.status] = (st[c.status] || 0) + 1; });
  eq(st.continuing || 0, 15, floor.name + ': all 15 columns continuing');
  eq(st.new || 0, 0, floor.name + ': no new columns');
  eq(st.discontinued || 0, 0, floor.name + ': no discontinued columns');
  eq((lay.ghosts || []).length, 0, floor.name + ': no discontinued ghosts');
  eq((lay.warnings || []).length, 0, floor.name + ': no warnings');
  // Column positions match the floor below exactly (continuity is by
  // position, tolerance 0.15 m — identical plans must align exactly).
  if (i > 0) {
    const below = layouts[i - 1].columns;
    const aligned = lay.columns.every((c) =>
      below.some((b) => Math.hypot(c.x - b.x, c.y - b.y) <= 0.15));
    check(aligned, floor.name + ': every column aligns with the floor below');
  }
});
eq(totalCols, 75, '5 floors: 15 x 5 = 75 columns total');
eq(totalBeams, 105, '5 floors: 21 x 5 = 105 beam spans total');

// -- IFC export at 5 floors -----------------------------------------------
console.log('\n== IFC export at 5 floors ==');
const ifcText = ifc.exportIFC(project, layouts, prefs);
eq(countOccurrences(ifcText, /IFCBUILDINGSTOREY\(/g), 5, 'IFC: 5 IFCBUILDINGSTOREY entities (one per floor)');
eq(countOccurrences(ifcText, /IFCCOLUMN\(/g), 75, 'IFC: 75 IfcColumns');
eq(countOccurrences(ifcText, /IFCBEAM\(/g), 105, 'IFC: 105 IfcBeams');
const elevations = ifcText.split('\n')
  .filter((l) => l.includes('IFCBUILDINGSTOREY('))
  .map((l) => l.match(/\.ELEMENT\.,([^)]+)\)/)[1]);
eq(elevations.join(','), '0.,3.,6.,9.,12.', 'IFC: floor elevations 0/3/6/9/12 m');
// Per-floor containment: each IFCRELCONTAINEDINSPATIALSTRUCTURE block
// holds exactly that floor's members (15 columns + 21 beams = 36) —
// no floor's members leak into another floor's block.
const blocks = ifcText.match(/IFCRELCONTAINEDINSPATIALSTRUCTURE\([^;]*\);/g) || [];
eq(blocks.length, 5, 'IFC: 5 per-floor containment blocks');
blocks.forEach((b, i) => {
  const m = b.match(/\(\s*((?:#\d+,?)+)\s*\)\s*,\s*#\d+\)/);
  check(!!m, 'IFC: containment block ' + i + ' parses');
  if (m) eq(m[1].split(',').length, 36, 'IFC: block ' + i + ' (' + storeys[i].name + ') holds only that floor\'s 36 members');
});

// -- DXF exports at 5 floors --------------------------------------------
console.log('\n== DXF exports at 5 floors ==');
const prota = dxfexport.exportProtaDXF(project, layouts, prefs);
eq(countOccurrences(prota, /LWPOLYLINE/g), 75, 'Prota DXF: 75 column rectangles (15 x 5)');
const drawing = dxfexport.exportDrawingDXF(project, layouts, prefs);
eq(countOccurrences(drawing, /LWPOLYLINE/g), 75, 'Drawing DXF: 75 column rectangles (15 x 5)');
['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor']
  .forEach((n) => check(drawing.includes(n), 'Drawing DXF: floor label "' + n + '" present'));
eq(countOccurrences(drawing, /C1 225x225/g), 5, 'Drawing DXF: column C1 labelled once per floor (x5)');

// -- No storey cap in the app code ---------------------------------------
// Regression guards: the picker, state and tabs must not hard-code any
// storey count. These read the source (no DOM in Node) — the engine
// assertions above are the behavioural proof; these catch a cap
// creeping back into the UI code.
console.log('\n== no-cap guards (js/views-app.js source) ==');
const viewsAppSrc = readFileSync(join(ROOT, 'js', 'views-app.js'), 'utf8');
check(!/MAX_STOREYS|MAX_FLOORS|MAX_STOREY/i.test(viewsAppSrc),
  'no-cap: no MAX_STOREYS (or any max-storey constant) in views-app.js');
check(!/\[null, null, null\]|\[false, false, false\]/.test(viewsAppSrc),
  'no-cap: no fixed-length-3 per-floor state arrays');
// [0, 1, 2] buttons are allowed ONLY as quick picks beside the number
// input, which is the real control — never as the picker itself. The
// numbers are STOREYS above ground (0 = ground floor only).
check(!/\[0, 1, 2\]/.test(viewsAppSrc) || /data-storeys-input/.test(viewsAppSrc),
  'no-cap: [0, 1, 2] buttons are only quick picks — the number input is the real control');
check(/ensureFloorSlots/.test(viewsAppSrc) &&
  /function ensureFloorSlots\(state\) \{[\s\S]*?floorCountForStoreys\(state\.storeys\)/.test(viewsAppSrc),
  'no-cap: per-floor state grows dynamically with the chosen count (storeys + 1)');
const storeysInput = viewsAppSrc.split('\n').find((l) => l.includes('id="np-storeys"'));
check(!!storeysInput, 'no-cap: storey number input exists');
if (storeysInput) {
  check(/type="number"/.test(storeysInput), 'no-cap: storey control is a number input');
  check(/min="0"/.test(storeysInput), 'no-cap: storey input minimum is 0 (ground floor only)');
  check(!/max="/.test(storeysInput), 'no-cap: storey input has NO maximum');
}
check(/data-act="storeys-minus"/.test(viewsAppSrc) && /data-act="storeys-plus"/.test(viewsAppSrc),
  'no-cap: − / + steppers present');
check(/a2s-storey-tabs/.test(viewsAppSrc) && /overflow-x:auto/.test(viewsAppSrc),
  'no-cap: storey tabs are a horizontally scrollable tablist');
check(/scrollIntoView/.test(viewsAppSrc),
  'no-cap: active storey tab is scrolled into view');
check(/FLOOR_NAMES\[i\] \|\| \('Floor ' \+ \(i \+ 1\)\)/.test(viewsAppSrc),
  'no-cap: floor-name fallback ("Floor N") is the unbounded path');
// Named floors run to Ninth; the fallback covers everything beyond.
const names = viewsAppSrc.match(/var FLOOR_NAMES = \[([\s\S]*?)\];/);
check(!!names && (names[1].match(/'/g) || []).length >= 20,
  'no-cap: named floor list runs Ground–Ninth (10 names)');

// -- Per-storey heights reach the layouts --------------------------
// Per-floor overrides (Loads page) resolve per floor: computeLayouts
// stamps each layout with its resolved height (per-floor override →
// project height → floor's own height → 3.0 m), so design.js
// slenderness and analysis.js wall loads both use the entered height.
console.log('\n== per-storey-height guards (js/views-app.js source) ==');
check(/function computeLayouts\(project\) \{[\s\S]*?resolveStoreyHeightM/.test(viewsAppSrc),
  'per-floor: computeLayouts resolves heights per floor');
check(/lay\.height = resolvedHeight\(project\.storeys\[i\], i\)/.test(viewsAppSrc),
  'per-floor: computeLayouts stamps each layout with its resolved height');
check(/Floor-to-floor height for every floor \(m\)', 'storeyHeightM'/.test(viewsAppSrc),
  'per-floor: Loads page keeps the project height as the quick path');
// Removal Worker B (1 Jan 2027, §3.25) — the per-floor height
// inputs are gone from the Loads page: one project height field
// only. Per-floor editing now lives in the storey-stack dock
// ([data-storey-height]); the engine still honours stored
// per-floor values (resolver tests above).
check(!/data-storey-height-floor/.test(viewsAppSrc),
  'per-floor: Loads page has NO per-floor height inputs');
// Removal Worker B (1 Jan 2027, §3.27) — the Stairs settings
// override input (and its pre-fill help text) is gone; the
// pre-fill survives as the one-line status on the Stairs page.
check(!/Pre-filled from the height of the floor shown above/.test(viewsAppSrc),
  'per-floor: Stairs settings override pre-fill text is gone with the input');
check(/pre-filled from the height of the floor shown on this page/.test(viewsAppSrc),
  'per-floor: Stairs page status still states the pre-fill from the displayed floor height');
check(/projectWithResolvedHeights/.test(viewsAppSrc),
  'per-floor: frame and IFC export use a project copy with resolved heights');

// -- Picker mapping (counting rule, owner 31 Dec 2026) ---------------------
// STOREYS count floors above the ground only. The number picked is
// storeys above ground; the floor list created is Ground + that many
// upper floors. The mapping lives in floorCountForStoreys() and is
// exercised here in Node (the route itself is DOM-bound, so the pure
// function is the tested unit; the source guards below prove every
// floor loop in the route uses it).
console.log('\n== picker mapping (storeys above ground -> floors) ==');
globalThis.window = globalThis;
const viewsApp = require(join(ROOT, 'js', 'views-app.js'));
eq(typeof viewsApp.floorCountForStoreys, 'function', 'picker: floorCountForStoreys exposed for Node');
eq(viewsApp.floorCountForStoreys(0), 1, 'picker: 0 storeys -> 1 floor (ground only, a bungalow)');
eq(viewsApp.floorCountForStoreys(1), 2, 'picker: 1 storey -> Ground + First');
eq(viewsApp.floorCountForStoreys(2), 3, 'picker: 2 storeys -> Ground + First + Second');
eq(viewsApp.floorCountForStoreys(5), 6, 'picker: 5 storeys -> 6 floors');
eq(viewsApp.floorCountForStoreys(-1), 1, 'picker: below 0 clamps to ground only');
eq(viewsApp.floorCountForStoreys('2'), 3, 'picker: string input coerces (number input value)');
eq(viewsApp.storeyCountOf({ storeys: [{}, {}, {}] }), 2, 'picker: 3 floors = 2 storeys');
eq(viewsApp.storeyCountOf({ storeys: [{}] }), 0, 'picker: 1 floor = 0 storeys (ground only)');
eq(viewsApp.storeyLabel({ storeys: [{}] }), 'Ground floor only', 'picker: bungalow card says "Ground floor only"');
eq(viewsApp.storeyLabel({ storeys: [{}, {}] }), '1 storey', 'picker: 2-floor card says "1 storey"');
eq(viewsApp.storeyLabel({ storeys: [{}, {}, {}] }), '2 storeys', 'picker: 3-floor card says "2 storeys"');
check(/Storeys \(above the ground floor\)/.test(viewsAppSrc),
  'picker: label reads "Storeys (above the ground floor)"');
check(/Ground floor is always included/.test(viewsAppSrc),
  'picker: hint states the ground floor is always included');
check(/name: '', storeys: 1,/.test(viewsAppSrc),
  'picker: default is 1 storey (Ground + First)');
check(!/< state\.storeys/.test(viewsAppSrc),
  'picker: no floor loop counts state.storeys directly');
const floorLoops = (viewsAppSrc.match(/floorCountForStoreys\(state\.storeys\)/g) || []).length;
check(floorLoops >= 7, 'picker: every floor loop uses floorCountForStoreys(state.storeys) (found ' + floorLoops + ')');

// -- summary ----------------------------------------------------------------
console.log(failures.length === 0
  ? '\nALL CHECKS PASSED'
  : '\n' + failures.length + ' CHECK(S) FAILED:');
failures.forEach((f) => console.log('  - ' + f));
process.exit(failures.length === 0 ? 0 : 1);
