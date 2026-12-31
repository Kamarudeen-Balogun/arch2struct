#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-labelling.mjs
 *
 * Node harness (no DOM). Verifies room labelling — the step after
 * cleanup, before Generate — on the owner's real drawing FIRST
 * (the flagship: 2-storey apartment, ground + first + second,
 * ground-floor parking), then the six samples:
 *   - typeFromName: the words that map to a type (and the ones that
 *     must NOT: "storey" is not a Store, "Mum's room" is not a type).
 *   - the use -> BS 6399-1 Table 1 mapping (dwelling 1.5,
 *     dwelling-corridor 1.5, shared-stair 3.0) and the aesthetic
 *     weights (living/dining High, bedroom Medium, kitchen/toilet/
 *     corridor/stairwell/store Low, Unlabelled Medium).
 *   - setLabel / clearLabel: storage, custom names, prev restore,
 *     floor isolation, persistence (JSON round-trip + applyLabels),
 *     out-of-range and unknown types never crash or invent.
 *   - the loads feed: a labelled Stairwell's panels use shared-stair
 *     (3.0, was dwelling 1.5) and the footing total rises; a labelled
 *     Store on the parking ground floor uses dwelling (1.5, was
 *     parking-F 2.5); an explicit Loads-page room use beats the label.
 *   - the placement feed: midRoomViolation (inside a High room, on
 *     the wall, outside, Medium, Unlabelled, engineer-lowered weight)
 *     and flagship invariance — labelling every room 'Sitting Room'
 *     moves NO column and NO beam (rule D2 proposes wall-line
 *     candidates only; labelling protects the living room from
 *     user-moved/added columns, it does not move D2 columns).
 *   - the drawings feed: the drawing DXF carries the label name
 *     ("Mum's room — Bedroom" for a typed name, the type name for a
 *     standard label).
 *   - relabel re-runs design: Stairwell -> Bedroom flips the panel
 *     use back and the footing total returns to baseline, while the
 *     fingerprint differs (the Loads confirmation goes stale).
 *   - unlabelled stays unlabelled: labelling one room changes
 *     nothing about the others.
 *
 * How to run:
 *   node test/verify-labelling.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults): flagship
 * floor uses parking-F / dwelling / dwelling, shared stairs, roof
 * dead build-up 4.6 kN/m2 — the same settings verify-analysis uses.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const labels = require(join(ROOT, 'js', 'labels.js'));
const geometry = require(join(ROOT, 'js', 'geometry.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const analysis = require(join(ROOT, 'js', 'analysis.js'));
const dxfexport = require(join(ROOT, 'js', 'dxfexport.js'));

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
  check(Math.abs(actual - expected) <= tol, msg + ' (expected ' + expected + ', got ' + actual + ')');
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

const prefs = data.defaultPrefs();

function flagshipLayouts(project) {
  var lays = project.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  return engine.checkContinuity(lays);
}
function flagshipSettings() {
  var s = analysis.defaultSettings(3);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  return s;
}
// Panels whose centroid falls inside room (fi, ri) on this floor.
function panelsInRoom(result, fi, room) {
  var fl = result.perFloor[fi];
  if (!fl) return [];
  return (fl.panels || []).filter(function (p) {
    var c = polyCentroid(p.corners);
    return geometry.pointInPolygon({ x: c[0], y: c[1] }, room.polygon) === 'inside';
  });
}
function polyCentroid(poly) {
  var cx = 0, cy = 0;
  poly.forEach(function (p) { cx += p[0]; cy += p[1]; });
  return [cx / poly.length, cy / poly.length];
}
// First room on floor fi that contains at least one beam-closed panel.
function roomWithPanels(project, result, fi) {
  var rooms = project.storeys[fi].rooms || [];
  for (var ri = 0; ri < rooms.length; ri++) {
    if (panelsInRoom(result, fi, rooms[ri]).length) return ri;
  }
  return -1;
}
// SLAB-LEVEL RULE (31 Dec 2026): a room's label drives the loads of the
// slab BELOW that floor — the first floor's rooms drive the z=3 ceiling
// panels on the ground floor, the second floor's rooms drive the z=6
// panels on the first floor. So a first-floor room's label is checked
// against the ceiling panels on floor 0 whose centroid falls inside it.
function ceilingPanelsInRoom(result, room) {
  var fl = result.perFloor[0];
  if (!fl) return [];
  return (fl.panels || []).filter(function (p) {
    if (!p.ceiling) return false;
    var c = polyCentroid(p.corners);
    return geometry.pointInPolygon({ x: c[0], y: c[1] }, room.polygon) === 'inside';
  });
}

/* ---------- typeFromName ---------- */
console.log('\n== typeFromName: words that map, words that must not ==');
eq(labels.typeFromName('BEDROOM 1'), 'Bedroom', "typeFromName('BEDROOM 1') -> Bedroom");
eq(labels.typeFromName('living room'), 'Sitting Room', "typeFromName('living room') -> Sitting Room");
eq(labels.typeFromName('Stairwell'), 'Stairwell', "typeFromName('Stairwell') -> Stairwell");
eq(labels.typeFromName('STORE'), 'Store', "typeFromName('STORE') -> Store");
eq(labels.typeFromName("Mum's room"), 'Unlabelled', "typeFromName(\"Mum's room\") -> Unlabelled (a name is not a use)");
eq(labels.typeFromName(''), 'Unlabelled', "typeFromName('') -> Unlabelled");
eq(labels.typeFromName('storey'), 'Unlabelled', "typeFromName('storey') -> Unlabelled (word boundary: a storey is not a Store)");
eq(labels.typeFromName('stair hall'), 'Stairwell', "typeFromName('stair hall') -> Stairwell (stair before hall)");
eq(labels.typeFromName('corridor'), 'Corridor', "typeFromName('corridor') -> Corridor");
eq(labels.typeFromName('dining'), 'Dining', "typeFromName('dining') -> Dining");
// The engine's own classifier agrees — one source of words.
eq(engine.roomTypeFromLabel('BEDROOM 1'), 'Bedroom', "engine.roomTypeFromLabel('BEDROOM 1') -> Bedroom");
eq(engine.roomTypeFromLabel('STORE'), 'Store', "engine.roomTypeFromLabel('STORE') -> Store");
eq(engine.roomTypeFromLabel('Stairwell'), 'Stairwell', "engine.roomTypeFromLabel('Stairwell') -> Stairwell");
eq(engine.roomTypeFromLabel('storey'), 'Unlabelled', "engine.roomTypeFromLabel('storey') -> Unlabelled");

/* ---------- mapping: use + weight ---------- */
console.log('\n== mapping: use key (BS 6399-1 Table 1) + aesthetic weight ==');
eq(labels.useKeyForType('Sitting Room', 'dwelling'), 'dwelling', 'Sitting Room -> dwelling');
eq(labels.useKeyForType('Dining', 'dwelling'), 'dwelling', 'Dining -> dwelling');
eq(labels.useKeyForType('Bedroom', 'dwelling'), 'dwelling', 'Bedroom -> dwelling');
eq(labels.useKeyForType('Kitchen', 'dwelling'), 'dwelling', 'Kitchen -> dwelling');
eq(labels.useKeyForType('Toilet', 'dwelling'), 'dwelling', 'Toilet -> dwelling');
eq(labels.useKeyForType('Store', 'dwelling'), 'dwelling', 'Store -> dwelling (a store room inside the dwelling is part of the dwelling unit)');
eq(labels.useKeyForType('Corridor', 'dwelling'), 'dwelling-corridor', 'Corridor -> dwelling-corridor');
eq(labels.useKeyForType('Hall', 'dwelling'), 'dwelling-corridor', 'Hall -> dwelling-corridor');
eq(labels.useKeyForType('Stairwell', 'dwelling'), 'dwelling', 'Stairwell + dwelling stairs -> dwelling (1.5)');
eq(labels.useKeyForType('Stairwell', 'shared-stair'), 'shared-stair', 'Stairwell + shared stairs -> shared-stair (3.0)');
eq(labels.useKeyForType('Unlabelled', 'dwelling'), null, 'Unlabelled -> null (the floor use applies, never a guessed load)');
eq(labels.useKeyForType('Attic', 'dwelling'), null, 'unknown type -> null');
eq(analysis.IMPOSED['dwelling'].qk, 1.5, 'dwelling Qk 1.5 kN/m² (BS 6399-1 Table 1, category A)');
eq(analysis.IMPOSED['dwelling-corridor'].qk, 1.5, 'dwelling-corridor Qk 1.5 kN/m² (category A, same as the rooms it serves)');
eq(analysis.IMPOSED['shared-stair'].qk, 3.0, 'shared-stair Qk 3.0 kN/m² (BS 6399-1 Table 1, category C3)');
var wantWeights = { 'Sitting Room': 3, 'Dining': 3, 'Bedroom': 2, 'Hall': 2, 'Kitchen': 1, 'Toilet': 1, 'Corridor': 1, 'Stairwell': 1, 'Store': 1, 'Unlabelled': 2 };
Object.keys(wantWeights).forEach(function (t) {
  eq(labels.typeInfo(t).weight, wantWeights[t], 'labels weight: ' + t + ' = ' + wantWeights[t]);
  eq(engine.roomWeight({ type: t }, prefs), wantWeights[t], 'engine roomWeight: ' + t + ' = ' + wantWeights[t]);
});
eq(engine.roomWeight({ type: 'Attic' }, prefs), 2, 'engine roomWeight: unknown type falls back to Medium (2), never a guess');

/* ---------- setLabel / clearLabel on a flagship clone ---------- */
console.log('\n== setLabel / clearLabel on the flagship ==');
{
  var p = clone(data.EXAMPLES[0]);
  eq(labels.labelledCount(p, 1).labelled, 0, 'flagship first floor starts 0 of 16 labelled');
  eq(labels.labelledCount(p, 1).total, 16, 'flagship first floor has 16 rooms');
  check(labels.setLabel(p, 1, 0, 'Stairwell'), 'setLabel floor 1 room 0 Stairwell applies');
  eq(p.storeys[1].rooms[0].type, 'Stairwell', 'room 0 type is Stairwell after labelling');
  eq(p.storeys[1].rooms[0].name, 'Stairwell', 'room 0 name is the type when no custom name is given');
  eq(p.roomLabels['1']['0'].prev.type, 'Unlabelled', 'prev records the drawing state (Unlabelled) on first write');
  check(labels.setLabel(p, 1, 1, 'Bedroom', "Mum's room"), 'setLabel with a custom name applies');
  eq(p.storeys[1].rooms[1].type, 'Bedroom', 'custom-named room keeps its derived type');
  eq(p.storeys[1].rooms[1].name, "Mum's room", 'custom-named room shows the typed name');
  eq(p.roomLabels['1']['1'].custom, "Mum's room", 'custom name is stored');
  eq(labels.labelledCount(p, 1).labelled, 2, 'first floor now 2 of 16 labelled');
  // Floor isolation: floors 0 and 2 are untouched.
  check(p.storeys[0].rooms.every(function (r) { return r.type === 'Unlabelled'; }), 'floor 0 rooms all still Unlabelled');
  check(p.storeys[2].rooms.every(function (r) { return r.type === 'Unlabelled'; }), 'floor 2 rooms all still Unlabelled');
  check(!p.roomLabels['0'] && !p.roomLabels['2'], 'no label entries exist for floors 0 or 2');
  // Relabel keeps the ORIGINAL prev (first write only).
  labels.setLabel(p, 1, 0, 'Bedroom');
  eq(p.roomLabels['1']['0'].prev.type, 'Unlabelled', 'relabel keeps the original prev, not the previous label');
  // Clearing restores what the drawing said.
  labels.clearLabel(p, 1, 0);
  eq(p.storeys[1].rooms[0].type, 'Unlabelled', 'clear restores the drawing type');
  eq(p.storeys[1].rooms[0].name, 'Unlabelled', 'clear restores the drawing name');
  check(!p.roomLabels['1']['0'], 'clear deletes the stored entry');
  labels.clearLabel(p, 1, 1);
  eq(p.storeys[1].rooms[1].name, 'Unlabelled', 'clear restores a custom-named room to Unlabelled');
  eq(labels.labelledCount(p, 1).labelled, 0, 'first floor back to 0 of 16 labelled');
  // Never crash, never invent.
  check(!labels.setLabel(p, 9, 0, 'Bedroom'), 'setLabel out-of-range floor returns false, no crash');
  check(!labels.setLabel(p, 1, 99, 'Bedroom'), 'setLabel out-of-range room returns false, no crash');
  check(!labels.setLabel(p, 1, 0, 'Attic'), 'setLabel unknown type returns false, no crash');
  check(!labels.clearLabel(p, 9, 0), 'clearLabel out-of-range returns false, no crash');
  // Persistence: JSON round-trip + applyLabels re-applies; a fresh
  // clone without roomLabels stays unlabelled.
  labels.setLabel(p, 1, 3, 'Kitchen');
  var roundTripped = JSON.parse(JSON.stringify(p));
  roundTripped.storeys[1].rooms[3].type = 'Unlabelled';
  roundTripped.storeys[1].rooms[3].name = 'Unlabelled';
  labels.applyLabels(roundTripped);
  eq(roundTripped.storeys[1].rooms[3].type, 'Kitchen', 'applyLabels re-applies a stored label after a JSON round-trip');
  var fresh = clone(data.EXAMPLES[0]);
  labels.applyLabels(fresh);
  check(fresh.storeys[1].rooms.every(function (r) { return r.type === 'Unlabelled'; }), 'applyLabels on a project with no labels changes nothing');
  eq(labels.displayName(p.storeys[1].rooms[3]), 'Kitchen', 'displayName returns the label');
  eq(labels.displayName(fresh.storeys[1].rooms[0]), 'Unlabelled', 'displayName returns Unlabelled for an unlabelled room');
}

/* ---------- loads feed: Stairwell + Store on the flagship ---------- */
console.log('\n== loads feed: labelled rooms change the takedown ==');
var flagBase = clone(data.EXAMPLES[0]);
var flagBaseLayouts = flagshipLayouts(flagBase);
var flagBaseRes = analysis.computeLoads(flagBase, flagBaseLayouts, flagshipSettings(), prefs);
var baseFooting = flagBaseRes.totals.footing.serviceTotal.value;
approx(baseFooting, 3866.197, 0.05, 'baseline footing service 3,866.197 kN (test settings; was 3,592.881 before the z=3 slab-level fix)');
var riFirst = roomWithPanels(flagBase, flagBaseRes, 1);
check(riFirst >= 0, 'first floor has a room containing a beam-closed panel (room ' + riFirst + ')');
var riGround = roomWithPanels(flagBase, flagBaseRes, 0);
check(riGround >= 0, 'ground floor has a room containing a beam-closed panel (room ' + riGround + ')');
{
  // Stairwell on the first floor: the z=3 ceiling panels inside it go
  // from dwelling 1.5 to shared-stair 3.0, and the footing total rises.
  // (The label drives the slab BELOW the room — the first floor stands
  // on the z=3 ceiling, so the ceiling panels on floor 0 carry it.)
  var p = clone(data.EXAMPLES[0]);
  labels.setLabel(p, 1, riFirst, 'Stairwell');
  var res = analysis.computeLoads(p, flagshipLayouts(p), flagshipSettings(), prefs);
  var inPanels = ceilingPanelsInRoom(res, p.storeys[1].rooms[riFirst]);
  check(inPanels.length > 0, 'labelled Stairwell room contains ' + inPanels.length + ' ceiling panel(s) (z=3)');
  check(inPanels.every(function (pn) { return pn.use === 'shared-stair' && pn.qk === 3.0; }),
    'ceiling panels in the labelled Stairwell use shared-stair, Qk 3.0 (was dwelling, 1.5)');
  var outPanels = res.perFloor[0].panels.filter(function (pn) { return pn.ceiling && inPanels.indexOf(pn) === -1; });
  check(outPanels.length > 0 && outPanels.every(function (pn) { return pn.use === 'dwelling' && pn.qk === 1.5; }),
    'ceiling panels outside the labelled room still use dwelling, Qk 1.5');
  check(res.totals.footing.serviceTotal.value > baseFooting,
    'footing service rises after labelling a Stairwell (' + baseFooting.toFixed(3) + ' -> ' + res.totals.footing.serviceTotal.value.toFixed(3) + ' kN)');
}
{
  // Store on the parking ground floor: panels inside it go from
  // parking-F 2.5 to dwelling 1.5. (The ground slab is ground-bearing,
  // so this is a per-panel check, not a footing check.)
  var p = clone(data.EXAMPLES[0]);
  labels.setLabel(p, 0, riGround, 'Store');
  var res = analysis.computeLoads(p, flagshipLayouts(p), flagshipSettings(), prefs);
  var inPanels = panelsInRoom(res, 0, p.storeys[0].rooms[riGround]);
  check(inPanels.length > 0, 'labelled Store room contains ' + inPanels.length + ' panel(s)');
  check(inPanels.every(function (pn) { return pn.use === 'dwelling' && pn.qk === 1.5; }),
    'panels in the labelled Store use dwelling, Qk 1.5 (was parking-F, 2.5)');
}
{
  // An explicit Loads-page room use beats the label — and it beats it
  // on the ceiling panels, which are the ones that carry the room.
  var p = clone(data.EXAMPLES[0]);
  labels.setLabel(p, 1, riFirst, 'Stairwell');
  var s = flagshipSettings();
  s.roomUses = { '1': {} };
  s.roomUses['1'][String(riFirst)] = 'parking-F';
  var res = analysis.computeLoads(p, flagshipLayouts(p), s, prefs);
  var inPanels = ceilingPanelsInRoom(res, p.storeys[1].rooms[riFirst]);
  check(inPanels.length > 0 && inPanels.every(function (pn) { return pn.use === 'parking-F' && pn.qk === 2.5; }),
    'explicit room use (parking-F) beats the Stairwell label (on the ceiling panels)');
}
{
  // A floor use with NO verified load ('other') beats a label: the
  // duplex rooms already carry drawing-derived types (Bedroom, ...),
  // and with the floor marked 'other' their panels must stay
  // undesigned for want of an imposed load — a label never silently
  // supplies a load the engineer marked undetermined.
  var duplex = data.EXAMPLES.find(function (e) { return e.id === 'duplex'; });
  var p = clone(duplex);
  var s = analysis.defaultSettings(2);
  s.floorUses = ['other', 'other'];
  s.roof = { deadBuildUp: 4.6, access: false };
  var lays = p.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var res = analysis.computeLoads(p, engine.checkContinuity(lays), s, prefs);
  // SLAB-LEVEL RULE (31 Dec 2026): the duplex's top-floor panels (z=6)
  // are now roof slabs (Qk 0.75), so they ARE designed. The panels that
  // carry the first floor's 'other' use are the z=3 ceiling panels on
  // the ground floor — those stay 'other' with no Qk.
  var firstPanels = res.perFloor[1].panels;
  check(firstPanels.length === 6, 'duplex "other": 6 roof panels on the first floor');
  check(firstPanels.every(function (pn) { return pn.use === 'roof-no-access' && pn.qk === 0.75; }),
    'duplex "other": the first-floor panels are roof slabs (Qk 0.75), not "other"');
  var ceilPanels = res.perFloor[0].panels.filter(function (pn) { return pn.ceiling; });
  check(ceilPanels.length === 6, 'duplex "other": 6 ceiling panels on the ground floor (the first floor\'s floor)');
  check(ceilPanels.every(function (pn) { return pn.use === 'other' && pn.qk === null; }),
    'duplex "other": every ceiling panel stays "other" with no Qk, even in drawing-typed Bedroom rooms');
}

/* ---------- placement feed: mid-room + flagship invariance ---------- */
console.log('\n== placement feed: mid-room check + flagship invariance ==');
{
  var high = { name: 'Sitting Room', type: 'Sitting Room', polygon: [[0, 0], [6, 0], [6, 4], [0, 4]], labelAt: [3, 2] };
  var med = { name: 'Bedroom', type: 'Bedroom', polygon: [[0, 0], [6, 0], [6, 4], [0, 4]], labelAt: [3, 2] };
  var unl = { name: 'Unlabelled', type: 'Unlabelled', polygon: [[0, 0], [6, 0], [6, 4], [0, 4]], labelAt: [3, 2] };
  var v = engine.midRoomViolation({ x: 3, y: 2 }, [high], prefs);
  check(!!v && v.roomName === 'Sitting Room' && v.weight === 3, 'column strictly inside a labelled living room violates (room named)');
  eq(engine.midRoomViolation({ x: 0, y: 2 }, [high], prefs), null, 'column ON the wall (boundary) is not a violation');
  eq(engine.midRoomViolation({ x: 7, y: 2 }, [high], prefs), null, 'column outside the room is not a violation');
  eq(engine.midRoomViolation({ x: 3, y: 2 }, [med], prefs), null, 'column inside a Medium bedroom is not a violation');
  eq(engine.midRoomViolation({ x: 3, y: 2 }, [unl], prefs), null, 'column inside an Unlabelled room is not a violation (never a guessed weight)');
  var lowered = clone(prefs);
  lowered.roomWeights['Sitting Room'] = 2;
  eq(engine.midRoomViolation({ x: 3, y: 2 }, [high], lowered), null, 'engineer-lowered living-room weight (2) removes the violation — the engineer\u2019s value drives it');
}
{
  // Labelling every flagship room 'Sitting Room' moves NO column and
  // NO beam: rule D2 proposes wall-line candidates only.
  var unlabelled = clone(data.EXAMPLES[0]);
  var unLays = flagshipLayouts(unlabelled);
  var labelled = clone(data.EXAMPLES[0]);
  labelled.storeys.forEach(function (floor, fi) {
    (floor.rooms || []).forEach(function (room, ri) { labels.setLabel(labelled, fi, ri, 'Sitting Room'); });
  });
  var labLays = flagshipLayouts(labelled);
  unLays.forEach(function (lay, fi) {
    var lab = labLays[fi];
    eq(JSON.stringify(lab.columns.map(function (c) { return [c.id, c.x, c.y]; })),
      JSON.stringify(lay.columns.map(function (c) { return [c.id, c.x, c.y]; })),
      'flagship floor ' + fi + ': columns identical after labelling every room Sitting Room');
    eq(JSON.stringify(lab.beams.map(function (b) { return [b.id, b.x1, b.y1, b.x2, b.y2]; })),
      JSON.stringify(lay.beams.map(function (b) { return [b.id, b.x1, b.y1, b.x2, b.y2]; })),
      'flagship floor ' + fi + ': beams identical after labelling every room Sitting Room');
  });
  eq(labLays[0].columns.length, 22, 'flagship ground still 22 columns after labelling');
  eq(labLays[1].columns.length, 26, 'flagship first still 26 columns after labelling');
}

/* ---------- drawings feed: DXF carries the label ---------- */
console.log('\n== drawings feed: the drawing DXF shows the label ==');
{
  var p = clone(data.EXAMPLES[0]);
  labels.setLabel(p, 1, 0, 'Bedroom', "Mum's room");
  labels.setLabel(p, 1, 1, 'Kitchen');
  var dxf = dxfexport.exportDrawingDXF(p, flagshipLayouts(p), prefs, {});
  check(dxf.indexOf("Mum's room — Bedroom") !== -1, 'drawing DXF carries the typed name + use ("Mum\u2019s room — Bedroom")');
  check(dxf.indexOf('Kitchen') !== -1, 'drawing DXF carries the standard label (Kitchen)');
  var plain = clone(data.EXAMPLES[0]);
  var plainDxf = dxfexport.exportDrawingDXF(plain, flagshipLayouts(plain), prefs, {});
  check(plainDxf.indexOf("Mum's room") === -1, 'unlabelled drawing DXF has no invented label');
  check(plainDxf.indexOf('Unlabelled') !== -1, 'unlabelled drawing DXF still shows Unlabelled rooms');
}

/* ---------- relabel re-runs design + stales the confirmation ---------- */
console.log('\n== relabel re-runs design and stales the confirmation ==');
{
  var p = clone(data.EXAMPLES[0]);
  labels.setLabel(p, 1, riFirst, 'Stairwell');
  var resStair = analysis.computeLoads(p, flagshipLayouts(p), flagshipSettings(), prefs);
  var stairPanels = ceilingPanelsInRoom(resStair, p.storeys[1].rooms[riFirst]);
  check(stairPanels.length > 0 && stairPanels.every(function (pn) { return pn.use === 'shared-stair'; }), 'Stairwell run: ceiling panels use shared-stair');
  labels.setLabel(p, 1, riFirst, 'Bedroom');
  var resBed = analysis.computeLoads(p, flagshipLayouts(p), flagshipSettings(), prefs);
  var bedPanels = ceilingPanelsInRoom(resBed, p.storeys[1].rooms[riFirst]);
  check(bedPanels.length > 0 && bedPanels.every(function (pn) { return pn.use === 'dwelling' && pn.qk === 1.5; }),
    'relabel to Bedroom: ceiling panels flip back to dwelling, Qk 1.5');
  approx(resBed.totals.footing.serviceTotal.value, baseFooting, 0.01,
    'relabel to Bedroom: footing service returns to the baseline ' + baseFooting.toFixed(3) + ' kN');
  check(resStair.fingerprint !== resBed.fingerprint,
    'fingerprint differs after the relabel (room types are part of it)');
  var stale = analysis.isConfirmationStale(resBed, { fingerprint: resStair.fingerprint });
  check(stale.stale === true, 'a Loads confirmation made before the relabel is stale afterwards');
  var fresh = analysis.isConfirmationStale(resBed, { fingerprint: resBed.fingerprint });
  check(fresh.confirmed === true && fresh.stale === false, 'a confirmation made after the relabel is current');
}

/* ---------- unlabelled stays unlabelled ---------- */
console.log('\n== unlabelled stays unlabelled ==');
{
  var p = clone(data.EXAMPLES[0]);
  labels.setLabel(p, 1, 0, 'Bedroom');
  var res = analysis.computeLoads(p, flagshipLayouts(p), flagshipSettings(), prefs);
  var others = p.storeys[1].rooms.filter(function (r, ri) { return ri !== 0; });
  check(others.every(function (r) { return r.type === 'Unlabelled' && r.name === 'Unlabelled'; }),
    'labelling room 0 leaves the other 15 first-floor rooms Unlabelled');
  var otherPanels = res.perFloor[1].panels.filter(function (pn) {
    return pn.roomName === 'Unlabelled';
  });
  check(otherPanels.length > 0 && otherPanels.every(function (pn) { return pn.use === 'dwelling'; }),
    'panels in unlabelled rooms still follow the floor use (dwelling)');
}

/* ---------- six samples: labelling moves nothing, loads run clean ---------- */
console.log('\n== six samples: labelling moves nothing, loads run clean ==');
data.EXAMPLES.slice(1).forEach(function (sample) {
  var un = clone(sample);
  var unLays = un.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var unCont = engine.checkContinuity(unLays);
  var lab = clone(sample);
  lab.storeys.forEach(function (floor, fi) {
    (floor.rooms || []).forEach(function (room, ri) { labels.setLabel(lab, fi, ri, 'Bedroom'); });
  });
  var labLays = lab.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var labCont = engine.checkContinuity(labLays);
  var sameCols = JSON.stringify(unCont.map(function (l) { return l.columns.map(function (c) { return [c.id, c.x, c.y]; }); })) ===
    JSON.stringify(labCont.map(function (l) { return l.columns.map(function (c) { return [c.id, c.x, c.y]; }); }));
  var sameBeams = JSON.stringify(unCont.map(function (l) { return l.beams.map(function (b) { return [b.id, b.x1, b.y1, b.x2, b.y2]; }); })) ===
    JSON.stringify(labCont.map(function (l) { return l.beams.map(function (b) { return [b.id, b.x1, b.y1, b.x2, b.y2]; }); }));
  check(sameCols && sameBeams, sample.id + ': labelling every room Bedroom moves no column and no beam');
  var threw = null;
  try {
    var s = analysis.defaultSettings(lab.storeys.length);
    s.roof = { deadBuildUp: 4.6, access: false };
    analysis.computeLoads(lab, labCont, s, prefs);
  } catch (e) { threw = e; }
  check(!threw, sample.id + ': loads run clean on the fully labelled sample' + (threw ? ' (' + threw.message + ')' : ''));
});

console.log('\n' + passes + ' passed, ' + failures.length + ' failed.');
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
console.log('ALL LABELLING CHECKS PASSED');
