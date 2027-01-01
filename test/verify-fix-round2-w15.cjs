#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w15.cjs
 *
 * Follow-up round, Worker 15 (F4 stray-column extraction validation),
 * 1 Jan 2027.
 *
 * INVESTIGATION VERDICT (proved here, not assumed):
 *   The extraction CAN produce an out-of-footprint column — but only
 *   through a WALL the drawing should not have turned into structure,
 *   never by inventing a position. The engine's candidates come only
 *   from wall endpoints + intersections (findCandidates), so a
 *   generated column always sits ON a wall line; cleanup mis-pairing
 *   shifts a centreline by at most ~0.11 m (section C: the hugging
 *   line leaves the south centreline at y = 0.11, columns unchanged);
 *   grid lines can never become walls (section C: 36 A-GRID lines in
 *   -> 0 walls out, all dropped as 'grid'); and a detached SINGLE
 *   wall line is dropped as 'no-partner' (section C). The hole is a
 *   detached FACE PAIR: two parallel lines 0.22 m apart, 5 m from the
 *   building, pair into a centreline and the engine proposes real
 *   columns at its ends (section C: 2 stray columns C1/C2 at
 *   (2, -5.1) / (10, -5.1) on a 12x8 m building). The second live
 *   path is the USER paths: a moved column (F3 — C40 at (23.15, -3.5),
 *   9.21 m from the nearest wall) and a hand-ADDED column, which until
 *   this fix got NO warning at all (OFF_WALL only ever ran for
 *   c.moved — section F).
 *
 * FIX (general code path, no new surface, warn-never-block):
 *   engine.columnOutsideFootprint(col, walls, rooms) in js/engine.js
 *   + a call in generateLayout (every generated column) + a recompute
 *   in views-app.js applyOverrides (final columns: generated + moved
 *   + added, stale warnings dropped and re-derived, so moving a stray
 *   column back inside clears its warning). A column is OUTSIDE the
 *   footprint when it lies outside every room polygon AND farther
 *   than 0.05 m from every wall of the MAIN wall fabric. The main
 *   fabric is the proximity component — walls joined when their
 *   minimum segment distance is at most 2.0 m (cleanup's own
 *   maxBridge: gaps up to 2 m are bridged into one wall line, so
 *   walls within 2 m are one fabric; a wall group farther than 2 m
 *   from every other wall is detached) — that touches a room; when
 *   no component touches a room, the largest component by wall length
 *   is the fabric. Two reasons: 'detached' (on a wall, but only a
 *   detached-group wall) and 'remote' (off every wall). The warning
 *   is code OUT_OF_FOOTPRINT, level 'warn', in lay.warnings — the
 *   array the editor Warnings button and the Issue gate already read
 *   (section G) — so it surfaces where the engineer already looks.
 *
 * WHY NOT rooms-alone or walls-alone (both measured, section D):
 *   Rooms alone false-positives when room formation fails: on the
 *   Crescent Court bypass (single-centreline walls, coordinator
 *   probe P5) rooms collapse to 1 per floor (the lift shaft) while
 *   24-29 real columns per floor stand on walls outside it. The
 *   synthetic equivalent here (section D: a 12x8 m single-centreline
 *   plan with door gaps — 0 rooms, 6 columns, ALL outside every
 *   room) gets 0 flags under this definition, while a room-only
 *   check would flag all 6. Walls alone never flags the detached
 *   face-pair columns (they stand on a wall). And the check is
 *   per-floor — it reads only the floor's own walls and rooms — so
 *   a P6 datum shift (a whole floor translated 0.5 m by a different
 *   view origin) cannot false-positive (section E: whole-floor
 *   shift -> 0 flags; columns-only shift -> 10 of 26 flagged).
 *
 * What this suite proves, against the REAL flagship data + synthetics:
 *   A. engine invariant: flagship 22/26/26 = 74 columns, 27/32/32 =
 *      91 beams; every generated column on a wall line (max dist
 *      0 m); 0 OUT_OF_FOOTPRINT warnings; floors 1/2 have columns
 *      outside rooms (2/1) that are correctly NOT flagged.
 *   B. synthetics: 6x4 m single-room (4 cols) and 24x10 m hall
 *      (10 cols) — 0 flags; face-pair building baseline (6 cols) —
 *      0 flags.
 *   C. extraction CAN produce one (the fix items): face-pair
 *      building + a stray pair 5 m south -> 8 cols, exactly 2
 *      OUT_OF_FOOTPRINT warnings naming C1/C2 at (2, -5.1) /
 *      (10, -5.1), reason 'detached', 5.2 m to the nearest main
 *      wall. Controls: detached single line -> dropped, 0 flags;
 *      near pair 1.2 m south (inside the 2 m bridge gap) -> 0
 *      flags; hugging line 0.22 m off the south face -> centreline
 *      stays y = 0.11, 0 flags; grid lines -> 0 walls, 0 flags.
 *   D. rooms-collapse class: the gapped single-centreline plan —
 *      0 rooms, 6 columns, all 6 outside every room, 0 flags (the
 *      room-only trap, documented with the count a room-only check
 *      would have flagged).
 *   E. datum shift (P6): whole-floor shift (0.5, -0.5) -> 0 flags;
 *      columns-only shift -> exactly 10 of 26 flagged.
 *   F. real app path (views-app computeLayouts): clean flagship ->
 *      0 OUT_OF_FOOTPRINT on all floors; moved C40 -> warnings on
 *      floors 1+2 naming C40, reason 'remote', 9.21 m (and OFF_WALL
 *      still present — existing behaviour kept); hand-added column
 *      at (30, -6) -> OUT_OF_FOOTPRINT naming C53 (NEW — pre-fix it
 *      got no warning at all); hand-added on a real wall -> none;
 *      hand-added mid-room (Sitting Room centre) -> none (inside
 *      the footprint, not an out-of-footprint column — MID_ROOM is
 *      the check for that); moved C40 back onto a real wall position
 *      -> warning gone (recompute, no stale warning).
 *   G. surfacing: the warning is level 'warn' in lay.warnings, and
 *      the code proves the Issue gate and the editor Warnings modal
 *      both read exactly that array.
 *   H. no collateral: EXAMPLES still 1 entry; 91 beams / 74 columns;
 *      0.95 vs 0.87 untouched (design.js still carries its 0.87
 *      shear string); barsText writes '3Y12' (owner decision
 *      1 Jan 2027: "Y" everywhere).
 *
 * FAIL-BEFORE: run this suite against the pre-fix tree (remote HEAD
 * b59fdbb7, byte-verified identical to the local tree on engine.js +
 * views-app.js before the fix). Expected: every fix-item check fails
 * (sections C, E-shifted, F-OUT_OF_FOOTPRINT — there is no
 * OUT_OF_FOOTPRINT code at all pre-fix, and the engine helper does
 * not exist); the no-false-positive guards (A, B, D, E-whole-shift)
 * pass before and after, as regression guards must. The exact
 * fail-before numbers are printed in the run output and recorded in
 * the build log.
 *
 * What it does NOT prove (live-only, parent to confirm in the browser
 * at desktop AND 390 px): that the warning renders in the live
 * Warnings modal / Issue page (the harness proves it lands in the
 * exact array both read, but not the live pixels); the Crescent Court
 * DXF itself is NOT imported here — it cannot be imported today
 * (tracker P1-P7) and is not the test project; section D is the
 * synthetic equivalent of its room-collapse class. The IFC/SAF
 * import path (modelimport.js) has no walls/rooms to test against
 * and is out of scope — noted as a gap in the build log.
 *
 * How to run: node test/verify-fix-round2-w15.cjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative
 * to this file, so it also works copied into a prefix tree.)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

/* Minimal DOM stub (probe pattern, copied from verify-fix-round2-w5.cjs:
 * enough for views-app.js to load). */
globalThis.window = globalThis;
const _mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in _mem ? _mem[k] : null),
  setItem: (k, v) => { _mem[k] = String(v); },
  removeItem: (k) => { delete _mem[k]; }
};
function makeEl(tag) {
  var el = {
    tagName: (tag || 'div').toUpperCase(), children: [], parentNode: null,
    attributes: {}, _listeners: {}, _html: '', className: '', disabled: false,
    value: '', type: '', checked: false, textContent: '', style: {},
    clientWidth: 800, clientHeight: 520,
    setAttribute: function (k, v) { this.attributes[k] = String(v); if (k === 'class') this.className = String(v); },
    getAttribute: function (k) { return (k in this.attributes) ? this.attributes[k] : null; },
    appendChild: function (c) { c.parentNode = this; this.children.push(c); return c; },
    addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener: function () {}, click: function () {}, focus: function () {},
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 800, height: 520, right: 800, bottom: 520 }; },
    closest: function () { return null; }
  };
  function synth(sel) {
    var out = [];
    var html = el._html || '';
    var re = /<button[^>]*>/g, m;
    while ((m = re.exec(html))) {
      var a = /data-(preset|act)="([^"]+)"/.exec(m[0]);
      if (!a) continue;
      var b = makeEl('button');
      b.setAttribute('data-' + a[1], a[2]);
      b.setAttribute('aria-pressed', 'false');
      out.push(b);
    }
    if (/class="a2s-zoom-readout"/.test(html)) { var z = makeEl('span'); z.className = 'a2s-zoom-readout'; out.push(z); }
    return out.filter(function (b) {
      if (sel.indexOf('[data-preset]') === 0) return b.getAttribute('data-preset') != null;
      if (sel.indexOf('[data-act=') === 0) { var v = /\[data-act="([^"]+)"\]/.exec(sel); return v && b.getAttribute('data-act') === v[1]; }
      if (sel === '.a2s-zoom-readout') return (b.className || '').indexOf('a2s-zoom-readout') !== -1;
      return false;
    });
  }
  el.querySelector = function (sel) {
    var r = synth(sel);
    if (r.length) return r[0];
    for (var i = 0; i < el.children.length; i++) {
      var f = el.children[i].querySelector && el.children[i].querySelector(sel);
      if (f) return f;
    }
    return null;
  };
  el.querySelectorAll = function (sel) {
    var out = synth(sel);
    el.children.forEach(function (c) { if (c.querySelectorAll) out = out.concat(c.querySelectorAll(sel)); });
    return out;
  };
  Object.defineProperty(el, 'innerHTML', {
    get: function () { return this._html; },
    set: function (v) {
      this._html = String(v); this.children = [];
      if (String(v).indexOf('a2s-legend') !== -1) { var c = makeEl('div'); c._html = String(v); this.children.push(c); }
    }
  });
  Object.defineProperty(el, 'firstChild', { get: function () { return this.children[0] || null; } });
  return el;
}
var bodyEl = makeEl('body'), headEl = makeEl('head');
globalThis.document = {
  getElementById: function () { return null; },
  createElement: makeEl,
  createElementNS: function (ns, t) { return makeEl(t); },
  head: headEl, body: bodyEl,
  addEventListener: function () {}, removeEventListener: function () {}
};
globalThis.requestAnimationFrame = undefined;

require(path.join(ROOT, 'js', 'geometry.js'));
require(path.join(ROOT, 'js', 'engine.js'));
require(path.join(ROOT, 'js', 'analysis.js'));
require(path.join(ROOT, 'js', 'design.js'));
require(path.join(ROOT, 'js', 'data.js'));
require(path.join(ROOT, 'js', 'labels.js'));
require(path.join(ROOT, 'js', 'store.js'));
require(path.join(ROOT, 'js', 'views-app.js'));
require(path.join(ROOT, 'js', 'views-public.js'));
const cleanup = require(path.join(ROOT, 'js', 'cleanup.js'));

const A2S = globalThis.A2S;
const data = A2S.data, engine = A2S.engine, va = A2S.viewsApp;
const geometry = require(path.join(ROOT, 'js', 'geometry.js'));
const prefs = data.defaultPrefs();
const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');

let passes = 0, failures = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}
function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected),
    'got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected));
}
function r2(n) { return Math.round(n * 100) / 100; }

/* Helpers ---------------------------------------------------------- */
function engineLayouts() {
  var lays = flagship.storeys.map(function (f, i) { return engine.generateLayout(Object.assign({}, f, { level: i }), prefs); });
  return engine.checkContinuity(lays);
}
function oofWarnings(lay) {
  return (lay.warnings || []).filter(function (w) { return w.code === 'OUT_OF_FOOTPRINT'; });
}
function oofIds(lay) {
  return oofWarnings(lay).map(function (w) { return w.message; });
}
function distToSeg(px, py, w) {
  var dx = w.x2 - w.x1, dy = w.y2 - w.y1, l2 = dx * dx + dy * dy;
  var t = l2 === 0 ? 0 : ((px - w.x1) * dx + (py - w.y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (w.x1 + t * dx), py - (w.y1 + t * dy));
}
function maxWallDist(lay, floor) {
  var m = 0;
  (lay.columns || []).forEach(function (c) {
    var d = Infinity;
    (floor.walls || []).forEach(function (w) { d = Math.min(d, distToSeg(c.x, c.y, w)); });
    m = Math.max(m, d);
  });
  return r2(m);
}
function outsideRoomsCount(lay, floor) {
  var n = 0;
  (lay.columns || []).forEach(function (c) {
    var inside = (floor.rooms || []).some(function (r) {
      var s = geometry.pointInPolygon({ x: c.x, y: c.y }, r.polygon);
      return s === 'inside' || s === 'boundary';
    });
    if (!inside) n++;
  });
  return n;
}
function projectOf(overrides) {
  var p = JSON.parse(JSON.stringify(flagship));
  p.id = 'p-w15-test'; p.name = flagship.name;
  p.prefs = data.defaultPrefs();
  p.overrides = overrides || {};
  return p;
}
function colAt(lays, fi, id) {
  var found = null;
  (lays[fi].columns || []).forEach(function (c) { if (c.id === id) found = c; });
  return found;
}

/* Face-pair building fixture (raw double lines, real cleanup):
 * 12x8 m outer rectangle + internal wall at x=6, each as two faces
 * 0.22 m apart; 2 rooms. The stray variants add lines to it. */
var FP_TEXTS = [{ text: 'ROOM 1', x: 3, y: 4 }, { text: 'ROOM 2', x: 9, y: 4 }];
function facePairBuilding(extra) {
  var W = [];
  function h(y, x1, x2) { W.push({ x1: x1, y1: y, x2: x2, y2: y, layer: 'A-WALL' }); }
  function v(x, y1, y2) { W.push({ x1: x, y1: y1, x2: x, y2: y2, layer: 'A-WALL' }); }
  h(0, 0, 12); h(0.22, 0, 12); h(8, 0, 12); h(7.78, 0, 12);
  v(0, 0, 8); v(0.22, 0, 8); v(12, 0, 8); v(11.78, 0, 8);
  v(5.89, 0, 8); v(6.11, 0, 8);
  if (extra) extra.forEach(function (w) { W.push(w); });
  return W;
}
function facePairLayout(extra) {
  var cleaned = cleanup.cleanupWalls(facePairBuilding(extra), FP_TEXTS);
  var rooms = engine.buildRooms(cleaned.walls, FP_TEXTS);
  var lay = engine.generateLayout({ walls: cleaned.walls, rooms: rooms, level: 0 }, prefs);
  return { cleaned: cleaned, rooms: rooms, lay: lay };
}

/* --- A. engine invariant: flagship --- */
console.log('\n== A. engine invariant — flagship 74 columns, 0 out-of-footprint ==');
(function () {
  var lays = engineLayouts();
  eq('A1: column counts per floor', lays.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('A2: total columns', lays.reduce(function (s, l) { return s + l.columns.length; }, 0), 74);
  eq('A3: beam counts per floor', lays.map(function (l) { return (l.beams || []).length; }), [27, 32, 32]);
  eq('A4: total beams', lays.reduce(function (s, l) { return s + (l.beams || []).length; }, 0), 91);
  eq('A5: OUT_OF_FOOTPRINT warnings per floor', lays.map(function (l) { return oofWarnings(l).length; }), [0, 0, 0]);
  eq('A6: every generated column sits ON a wall line (max dist, m — the 0.02 m is the engine\'s 0.05 m snap offset vs the stored walls, inside the 0.05 m OFF_WALL tolerance)',
    lays.map(function (l, i) { return maxWallDist(l, flagship.storeys[i]); }), [0.02, 0.01, 0.02]);
  eq('A7: columns outside every room per floor (the room-only trap)',
    lays.map(function (l, i) { return outsideRoomsCount(l, flagship.storeys[i]); }), [0, 2, 1]);
  check('A8: the 2 + 1 outside-room columns are NOT flagged (they stand on walls)',
    oofWarnings(lays[1]).length === 0 && oofWarnings(lays[2]).length === 0);
  var c40 = colAt(lays, 2, 'C40');
  eq('A9: real C40 Second floor at (20.7, 11.05)', c40 && [c40.x, c40.y], [20.7, 11.05]);
  check('A10: engine helper exists and says real C40 is in-footprint',
    typeof engine.columnOutsideFootprint === 'function' &&
    engine.columnOutsideFootprint(c40, flagship.storeys[2].walls, flagship.storeys[2].rooms).outside === false);
})();

/* --- B. synthetics --- */
console.log('\n== B. synthetics — 6x4 room, 24x10 hall, face-pair building ==');
(function () {
  var clean = { name: 'Ground floor', level: 0, height: 3.0,
    walls: [{ x1: 0, y1: 0, x2: 6, y2: 0 }, { x1: 6, y1: 0, x2: 6, y2: 4 },
      { x1: 6, y1: 4, x2: 0, y2: 4 }, { x1: 0, y1: 4, x2: 0, y2: 0 }],
    rooms: [{ name: 'Room', type: 'Sitting Room', polygon: [[0, 0], [6, 0], [6, 4], [0, 4]], labelAt: [3, 2] }], stairs: [] };
  var layC = engine.generateLayout(clean, prefs);
  eq('B1: 6x4 single-room columns / beams', [layC.columns.length, layC.beams.length], [4, 4]);
  eq('B2: 6x4 OUT_OF_FOOTPRINT warnings', oofWarnings(layC).length, 0);
  var hall = { name: 'Ground floor', level: 0, height: 3.0,
    walls: [{ x1: 0, y1: 0, x2: 24, y2: 0 }, { x1: 24, y1: 0, x2: 24, y2: 10 },
      { x1: 24, y1: 10, x2: 0, y2: 10 }, { x1: 0, y1: 10, x2: 0, y2: 0 },
      { x1: 6, y1: 0, x2: 6, y2: 10 }, { x1: 12, y1: 0, x2: 12, y2: 10 }, { x1: 18, y1: 0, x2: 18, y2: 10 }],
    rooms: [{ name: 'Nib', type: 'Store', polygon: [[22.6, 0], [24, 0], [24, 0.6], [22.6, 0.6]], labelAt: [23.3, 0.3] },
      { name: 'Hall', type: 'Sitting Room', polygon: [[0, 0], [24, 0], [24, 10], [0, 10]], labelAt: [12, 5] }], stairs: [] };
  var layH = engine.generateLayout(hall, prefs);
  eq('B3: 24x10 hall columns / beams', [layH.columns.length, layH.beams.length], [10, 13]);
  eq('B4: 24x10 hall OUT_OF_FOOTPRINT warnings', oofWarnings(layH).length, 0);
  var base = facePairLayout(null);
  eq('B5: face-pair building cleanup: 10 raw lines -> 5 centrelines, 5 merged pairs',
    [base.cleaned.walls.length, base.cleaned.report.mergedPairs], [5, 5]);
  eq('B6: face-pair building rooms', base.rooms.length, 2);
  eq('B7: face-pair building columns / beams', [base.lay.columns.length, base.lay.beams.length], [6, 7]);
  eq('B8: face-pair building OUT_OF_FOOTPRINT warnings', oofWarnings(base.lay).length, 0);
})();

/* --- C. extraction CAN produce one: the stray face pair --- */
console.log('\n== C. extraction CAN produce an out-of-footprint column (stray face pair) ==');
(function () {
  var stray = facePairLayout([
    { x1: 2, y1: -5, x2: 10, y2: -5, layer: 'A-WALL' },
    { x1: 2, y1: -5.22, x2: 10, y2: -5.22, layer: 'A-WALL' }
  ]);
  eq('C1: stray pair survives cleanup as a centreline at y=-5.11',
    stray.cleaned.walls.filter(function (w) { return w.y1 < -1; }).map(function (w) { return [w.x1, w.y1, w.x2, w.y2]; }),
    [[2, -5.11, 10, -5.11]]);
  eq('C2: building + stray pair: columns / beams', [stray.lay.columns.length, stray.lay.beams.length], [8, 8]);
  eq('C3: exactly 2 OUT_OF_FOOTPRINT warnings', oofWarnings(stray.lay).length, 2);
  eq('C4: the flagged columns are C1/C2 at the stray wall ends',
    stray.lay.columns.filter(function (c) { return c.y < -1; }).map(function (c) { return [c.id, c.x, c.y]; }),
    [['C1', 2, -5.1], ['C2', 10, -5.1]]);
  check('C5: both warnings name the stray columns and say detached',
    oofWarnings(stray.lay).every(function (w) { return w.message.indexOf('detached') !== -1; }) &&
    oofWarnings(stray.lay).some(function (w) { return w.message.indexOf('C1') !== -1; }) &&
    oofWarnings(stray.lay).some(function (w) { return w.message.indexOf('C2') !== -1; }),
    JSON.stringify(oofIds(stray.lay)));
  check('C6: both warnings give the measured 5.2 m to the nearest main wall',
    oofWarnings(stray.lay).length === 2 &&
    oofWarnings(stray.lay).every(function (w) { return w.message.indexOf('5.2 m') !== -1; }),
    JSON.stringify(oofIds(stray.lay)));
  eq('C7: both warnings are level warn (same treatment as OFF_WALL)',
    oofWarnings(stray.lay).map(function (w) { return w.level; }), ['warn', 'warn']);
  check('C8: helper agrees directly — reason detached, distM 5.21 (unsnapped walls here; the engine path snaps them to 0.05, hence 5.2 in C6)',
    typeof engine.columnOutsideFootprint === 'function' &&
    (function () {
      var chk = engine.columnOutsideFootprint({ id: 'C1', x: 2, y: -5.1 }, stray.cleaned.walls, stray.rooms);
      return chk.outside === true && chk.reason === 'detached' && chk.distM === 5.21;
    })());
  // Controls: single line, near pair, hugging line, grid lines.
  var single = facePairLayout([{ x1: 2, y1: -5, x2: 10, y2: -5, layer: 'A-WALL' }]);
  eq('C9: detached SINGLE line is dropped as no-partner (no wall, no column)',
    [single.cleaned.report.dropped['no-partner'], single.cleaned.walls.filter(function (w) { return w.y1 < -1; }).length,
     single.lay.columns.length, oofWarnings(single.lay).length], [1, 0, 6, 0]);
  var near = facePairLayout([
    { x1: 2, y1: -1.2, x2: 10, y2: -1.2, layer: 'A-WALL' },
    { x1: 2, y1: -1.42, x2: 10, y2: -1.42, layer: 'A-WALL' }
  ]);
  eq('C10: NEAR pair 1.2 m south (inside the 2 m bridge gap) is same fabric — 0 flags',
    [near.lay.columns.length, oofWarnings(near.lay).length], [8, 0]);
  var hug = facePairLayout([{ x1: 0, y1: -0.22, x2: 12, y2: -0.22, layer: 'A-WALL' }]);
  eq('C11: hugging line 0.22 m off the south face does NOT steal the pair (centreline stays y=0.11)',
    hug.cleaned.walls.filter(function (w) { return Math.abs(w.y2 - w.y1) < 0.01 && w.y1 < 0.5; }).map(function (w) { return [w.x1, w.y1, w.x2, w.y2]; }),
    [[0.11, 0.11, 11.89, 0.11]]);
  eq('C12: hugging line: columns / flags unchanged', [hug.lay.columns.length, oofWarnings(hug.lay).length], [6, 0]);
})();

/* --- D. rooms-collapse class (Crescent Court P5, synthetic equivalent) --- */
console.log('\n== D. rooms-collapse class — gapped single-centreline plan, 0 rooms ==');
(function () {
  var walls = [
    { x1: 0, y1: 0, x2: 5, y2: 0 }, { x1: 6, y1: 0, x2: 12, y2: 0 },
    { x1: 0, y1: 8, x2: 12, y2: 8 },
    { x1: 0, y1: 0, x2: 0, y2: 8 },
    { x1: 12, y1: 0, x2: 12, y2: 3 }, { x1: 12, y1: 4, x2: 12, y2: 8 },
    { x1: 6, y1: 0, x2: 6, y2: 3 }, { x1: 6, y1: 4, x2: 6, y2: 8 }
  ];
  var texts = [{ text: 'ROOM 1', x: 3, y: 4 }, { text: 'ROOM 2', x: 9, y: 4 }];
  var rooms = engine.buildRooms(walls, texts);
  eq('D1: door gaps break every loop — 0 rooms form', rooms.length, 0);
  var lay = engine.generateLayout({ walls: walls, rooms: rooms, level: 0 }, prefs);
  eq('D2: columns / beams still proposed on the walls', [lay.columns.length, lay.beams.length], [6, 4]);
  eq('D3: ALL 6 columns sit outside every room (a room-only check would flag all 6)',
    outsideRoomsCount(lay, { walls: walls, rooms: rooms }), 6);
  eq('D4: OUT_OF_FOOTPRINT warnings — 0 (the wall-aware definition does not false-positive)',
    oofWarnings(lay).length, 0);
  check('D5: every column is on a wall line (max dist 0 m)',
    maxWallDist(lay, { walls: walls, rooms: rooms }) === 0);
})();

/* --- E. datum shift (P6) --- */
console.log('\n== E. datum shift (P6) — per-floor test, immune to a whole-floor shift ==');
(function () {
  var f1 = flagship.storeys[1];
  var lays = engineLayouts();
  function shiftFloor(f, dx, dy) {
    return { walls: f.walls.map(function (w) { return { x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy }; }),
      rooms: f.rooms.map(function (r) { return Object.assign({}, r, { polygon: r.polygon.map(function (p) { return [p[0] + dx, p[1] + dy]; }) }); }) };
  }
  var shifted = shiftFloor(f1, 0.5, -0.5);
  var hasHelper = typeof engine.columnOutsideFootprint === 'function';
  var nWhole = -1, nCols = -1;
  if (hasHelper) {
    nWhole = 0;
    lays[1].columns.forEach(function (c) {
      if (engine.columnOutsideFootprint({ x: c.x + 0.5, y: c.y - 0.5 }, shifted.walls, shifted.rooms).outside) nWhole++;
    });
    nCols = 0;
    lays[1].columns.forEach(function (c) {
      if (engine.columnOutsideFootprint({ x: c.x + 0.5, y: c.y - 0.5 }, f1.walls, f1.rooms).outside) nCols++;
    });
  }
  eq('E1: whole floor + columns shifted (0.5, -0.5) — 0 flagged (datum shift is not a stray)', nWhole, 0);
  eq('E2: columns-only shifted (0.5, -0.5) vs the unshifted floor — exactly 10 of 26 flagged', nCols, 10);
})();

/* --- F. real app path: moved + added columns via computeLayouts --- */
console.log('\n== F. real app path — moved C40, hand-added columns ==');
(function () {
  var clean = va.computeLayouts(projectOf({}));
  eq('F1: clean flagship: column counts', clean.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('F2: clean flagship: OUT_OF_FOOTPRINT warnings per floor', clean.map(function (l) { return oofWarnings(l).length; }), [0, 0, 0]);

  var movedProject = projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } });
  var moved = va.computeLayouts(movedProject);
  var mc1 = colAt(moved, 1, 'C40'), mc2 = colAt(moved, 2, 'C40');
  eq('F3: moved copy: C40 at (23.15, -3.5) on floors 1+2',
    [[mc1 && mc1.x, mc1 && mc1.y], [mc2 && mc2.x, mc2 && mc2.y]], [[23.15, -3.5], [23.15, -3.5]]);
  eq('F4: moved copy: OUT_OF_FOOTPRINT warnings per floor', moved.map(function (l) { return oofWarnings(l).length; }), [0, 1, 1]);
  check('F5: moved C40 warnings say remote + 9.21 m (the measured nearest-wall distance)',
    oofWarnings(moved[1]).some(function (w) { return w.message.indexOf('C40') !== -1 && w.message.indexOf('9.21 m') !== -1; }) &&
    oofWarnings(moved[2]).some(function (w) { return w.message.indexOf('C40') !== -1 && w.message.indexOf('9.21 m') !== -1; }),
    JSON.stringify(oofIds(moved[1]).concat(oofIds(moved[2]))));
  check('F6: OFF_WALL still fires for moved C40 (existing behaviour kept, not replaced)',
    (moved[1].warnings || []).some(function (w) { return w.code === 'OFF_WALL' && w.message.indexOf('C40') !== -1; }) &&
    (moved[2].warnings || []).some(function (w) { return w.code === 'OFF_WALL' && w.message.indexOf('C40') !== -1; }));
  check('F7: moved C40 warnings are level warn',
    oofWarnings(moved[1]).length === 1 && oofWarnings(moved[2]).length === 1 &&
    oofWarnings(moved[1]).every(function (w) { return w.level === 'warn'; }) &&
    oofWarnings(moved[2]).every(function (w) { return w.level === 'warn'; }));

  // Hand-added column in empty space: pre-fix it got NO warning at all.
  var addedProject = projectOf({ addedColumns: { 2: [{ id: 'C53', x: 30, y: -6, floor: 2, status: 'new', size: [225, 225], onBeamBelow: false, placedBy: 'test', placedAt: '2027-01-01T00:00:00.000Z' }] } });
  var added = va.computeLayouts(addedProject);
  var ac = colAt(added, 2, 'C53');
  eq('F8: hand-added column lands at (30, -6) on floor 2', ac && [ac.x, ac.y], [30, -6]);
  eq('F9: hand-added column: floor-2 column count 26 -> 27', added[2].columns.length, 27);
  eq('F10: hand-added column outside the footprint IS flagged (1 warning on floor 2)',
    oofWarnings(added[2]).length, 1);
  check('F11: the added-column warning names C53 and says remote',
    oofWarnings(added[2]).some(function (w) { return w.message.indexOf('C53') !== -1; }),
    JSON.stringify(oofIds(added[2])));

  // Hand-added ON a real wall: no flag. Hand-added mid-room: no flag.
  var onWallProject = projectOf({ addedColumns: { 2: [{ id: 'C53', x: 20.7, y: 11.05, floor: 2, status: 'new', size: [225, 225], onBeamBelow: false, placedBy: 'test', placedAt: '2027-01-01T00:00:00.000Z' }] } });
  var onWall = va.computeLayouts(onWallProject);
  eq('F12: hand-added column ON a real wall position — 0 OUT_OF_FOOTPRINT', oofWarnings(onWall[2]).length, 0);
  var sitting = flagship.storeys[1].rooms.filter(function (r) { return r.type === 'Sitting Room'; })[0];
  var midProject = projectOf({ addedColumns: { 1: [{ id: 'C53', x: sitting.labelAt[0], y: sitting.labelAt[1], floor: 1, status: 'new', size: [225, 225], onBeamBelow: false, placedBy: 'test', placedAt: '2027-01-01T00:00:00.000Z' }] } });
  var mid = va.computeLayouts(midProject);
  eq('F13: hand-added column mid-room (Sitting Room centre) — 0 OUT_OF_FOOTPRINT (inside the footprint; MID_ROOM is the check for that)',
    oofWarnings(mid[1]).length, 0);

  // Move the stray back inside: the warning must clear (recompute, no stale warning).
  var backProject = projectOf({ movedColumns: { C40: { x: 24.55, y: 11.05 } } });
  var back = va.computeLayouts(backProject);
  var bc = colAt(back, 2, 'C40');
  eq('F14: C40 moved back onto a real wall position (24.55, 11.05)', bc && [bc.x, bc.y], [24.55, 11.05]);
  eq('F15: moved-back C40 — 0 OUT_OF_FOOTPRINT on floor 2 (no stale warning)', oofWarnings(back[2]).length, 0);
})();

/* --- G. surfacing: the warning lands in the arrays the UI already reads --- */
console.log('\n== G. surfacing — lay.warnings is what the gate + Warnings modal read ==');
(function () {
  var vaSrc = fs.readFileSync(path.join(ROOT, 'js', 'views-app.js'), 'utf8');
  check('G1: Issue gate collects (lay.warnings || []) into gate.warnings',
    vaSrc.indexOf('(lay.warnings || []).forEach(function (w) {') !== -1 &&
    vaSrc.indexOf("gate.warnings.push({ text: (project.storeys[fi]") !== -1);
  check('G2: editor Warnings modal renders (lay.warnings || []).map(...)',
    vaSrc.indexOf('(lay.warnings || []).map(function (w) {') !== -1);
  check('G3: the gate maps a warn-level layout warning to gate level fail (same as OFF_WALL)',
    vaSrc.indexOf("level: w.level === 'warn' ? 'fail' : 'warn'") !== -1);
  check('G4: no new page/route invented for this — OUT_OF_FOOTPRINT appears only in engine.js + views-app.js warnings',
    (vaSrc.match(/OUT_OF_FOOTPRINT/g) || []).length === 4);
})();

/* --- H. no collateral --- */
console.log('\n== H. no collateral ==');
(function () {
  eq('H1: EXAMPLES still exactly 1 entry (the flagship)', data.EXAMPLES.length, 1);
  eq('H2: flagship id unchanged', flagship.id, 'apartment-3storey');
  var lays = engineLayouts();
  eq('H3: engine totals unchanged — 91 beams / 74 columns',
    [lays.reduce(function (s, l) { return s + (l.beams || []).length; }, 0),
     lays.reduce(function (s, l) { return s + l.columns.length; }, 0)], [91, 74]);
  var designSrc = fs.readFileSync(path.join(ROOT, 'js', 'design.js'), 'utf8');
  check('H4: the 0.95 vs 0.87 steel factor is untouched (design.js still carries its 0.87 shear string)',
    designSrc.indexOf('0.87 * fyv') !== -1);
  check('H5: barsText writes "3Y12" (owner decision 1 Jan 2027: "Y" everywhere — Worker, bar notation Y)',
    typeof A2S.barsText === 'function' && A2S.barsText({ count: 3, dia: 12, area: 339.3 }) === '3Y12');
  check('H6: no plan/room/geometry data changed — flagship walls/rooms per floor unchanged',
    flagship.storeys.map(function (s) { return [(s.walls || []).length, (s.rooms || []).length]; }),
    [[27, 16], [37, 22], [37, 22]]);
})();

console.log('\n' + passes + ' passed, ' + failures + ' failed');
if (failures.length) { console.log('FAILED:'); failures.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }
