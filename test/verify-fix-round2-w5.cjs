#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w5.cjs
 *
 * Follow-up round, Worker 5 (F3 stray column C40), 1 Jan 2027.
 *
 * VERDICT (proved here, not assumed): C40 IS IN THE EXAMPLE — but
 * NOT at the stray position. The example's own C40 is a real,
 * continuing column at (20.7, 11.05) on First and Second floors,
 * 225x225, PASS, worst ratio 0.868 (the live pop-up's "worst 0.87").
 * NO column exists at (23.15, -3.5) in the example on any floor, and
 * NO example column sits outside the footprint on any floor.
 *
 * The live stray — "Column C40, Second floor, Position 23.15 m,
 * -3.5 m, 225x225, PASS, worst 0.87", with the live grid reading
 * A-K / rows 1-5 — is the example's C40 MOVED in the STORED COPY
 * (p-mybfeh5v-eguj01). Section C reproduces it exactly through the
 * REAL app path (views-app computeLayouts with
 * overrides.movedColumns { C40: { x: 23.15, y: -3.5 } }):
 * C40 Second floor at (23.15, -3.5), counts STILL 22/26/26 (the
 * live storey buttons read "2nd (26)"), grid 11 x-lines / 5 y-lines
 * with the extra lines exactly 23.15 / -3.5 (live A-K / 1-5), design
 * still PASS worst 0.868 (live "PASS, worst 0.87"). A moved column
 * is the ONLY in-app path to that position: a hand-ADDED column
 * gets the next free id (C53 on this data, via nextColumnId), the
 * engine never proposes a column off a wall line (candidates sit
 * on wall lines; (23.15, -3.5) is outside every wall), and the
 * example itself carries NO overrides.
 *
 * Therefore NOTHING is removed from the example data: deleting C40
 * at source would delete a REAL continuing column at (20.7, 11.05)
 * on two floors and falsify the structure (74 columns -> 72, and
 * the beams/continuity that depend on it). F3 stays OPEN, BLOCKED
 * on the migration decision — exactly like E1/E2 rooms. The
 * removal must happen via a migration that refreshes
 * walls/columns/grid (Worker 2's prepared migration is rooms-only
 * and does NOT cover this — section E proves it leaves the moved
 * C40 exactly where it is) or by the owner deleting that exact
 * stored member in the editor. The stored copy is NOT migrated
 * and NOT deleted by this round.
 *
 * What this suite proves, against the REAL flagship data:
 *   A. the example stores walls + rooms only (no column list, no
 *      overrides) — there is no stored C40 to delete at source.
 *   B. the engine layouts (generateLayout + checkContinuity, the
 *      path computeLayouts uses): 22/26/26 = 74 columns, 27/32/32
 *      = 91 beams; C40 at (20.7, 11.05) floors 1-2; no column at
 *      (23.15, -3.5); every column inside its floor footprint
 *      (ground 27.10 x 9.00, upper 28.30 x 10.05 origin-relative);
 *      grid A-I / A-J, rows 1-3 / 1-4.
 *   C. the real app path (views-app computeLayouts + designFor):
 *      clean example == section B, pop-up C40 "15.75 m, 5.35 m"
 *      (W3 origin datum), design PASS worst 0.868; the moved
 *      fixture reproduces the live symptom exactly (position,
 *      counts, grid, design) — the stored-copy divergence, proved
 *      behaviourally, not assumed.
 *   D. the 3D model (real frame3d render, desktop 742 + phone
 *      348, iso/top/side): the renderer draws exactly the layout
 *      columns (22/26/26, no phantom, no dropped), every drawn
 *      column maps to an in-footprint layout column, ghosts are
 *      exactly the 22 discontinued ground columns on floor 1, and
 *      every column renders exactly one storey tall (union screen
 *      height 56.2-56.3 px at 742x520 iso, ratio 1.00 — the stray
 *      was NOT taller than the other columns; it only LOOKED tall
 *      because it stood alone outside the building). The same
 *      assertions run against the moved layouts FAIL on C40@1 and
 *      C40@2 — the negative control proving the checks detect the
 *      stray.
 *   E. the prepared rooms-only migration does NOT fix F3: migrating
 *      a stored fixture carrying the moved C40 replaces the rooms
 *      and leaves overrides.movedColumns (and the rendered C40 at
 *      (23.15, -3.5)) untouched — a columns refresh is still needed.
 *
 * FAIL-BEFORE: no product code or data was changed in this round
 * (nothing COULD be removed at source without falsifying the
 * example), so there is no pre-fix code for this suite to fail
 * against — the suite passes identically on remote HEAD 436ad656.
 * The fail-before proof is instead the negative control inside
 * sections C/D: the SAME assertions run against the moved-column
 * fixture FAIL on exactly the fix items (C40 at (23.15, -3.5),
 * 11 x-lines / 5 y-lines, out-of-footprint faces). Those numbers
 * are printed in the run output and recorded in the build log.
 *
 * What it does NOT prove (live-only, parent to confirm in the
 * browser at desktop AND 390 px): the stored copy's actual bytes
 * (they live in the owner's browser localStorage and cannot be
 * read from this VM — the moved-column fixture is rebuilt from the
 * code's override behaviour + the live-observed position, counts,
 * grid and design figures, which all match exactly); whether the
 * owner deletes the stored C40 or a columns migration is applied;
 * and the live 3D view after that removal.
 *
 * How to run: node test/verify-fix-round2-w5.cjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative
 * to this file, so it also works copied into a prefix tree.)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

/* Minimal DOM stub (probe pattern: enough for views-app.js to load
 * and for frame3d.js to render — toolbar buttons are synthesised
 * from the toolbar's innerHTML, the legend child is synthesised
 * from its innerHTML, as a browser would parse them). */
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
require(path.join(ROOT, 'js', 'frame3d.js'));
const migrate = require(path.join(ROOT, 'js', 'migrate-flagship-rooms.js'));

const A2S = globalThis.A2S;
const data = A2S.data, engine = A2S.engine, va = A2S.viewsApp, frame3d = A2S.frame3d;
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
function uniqSorted(a) {
  return a.filter(function (v, i) { return a.indexOf(v) === i; }).sort(function (x, y) { return x - y; });
}
function r2(n) { return Math.round(n * 100) / 100; }

/* The flagship as the app builds it: a fresh copy of EXAMPLES[0]
 * (what store.openExample clones) with prefs + optional overrides. */
function projectOf(overrides) {
  var p = JSON.parse(JSON.stringify(flagship));
  p.id = 'p-w5-test'; p.name = flagship.name;
  p.prefs = data.defaultPrefs();
  p.overrides = overrides || {};
  return p;
}
/* Engine-only layouts (no overrides) — the same first step
 * computeLayouts takes. */
function engineLayouts() {
  var lays = flagship.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  return engine.checkContinuity(lays);
}
function colAt(lays, fi, id) {
  var found = null;
  (lays[fi].columns || []).forEach(function (c) { if (c.id === id) found = c; });
  return found;
}
/* Footprint of a floor, origin-relative: the plan origin is the
 * min column x/y (A/1 — the W3 datum), the footprint is the wall
 * extents in the same datum. A column is inside when its
 * origin-relative position lies within [0, W] x [0, D]. */
function footprint(fi) {
  var floor = flagship.storeys[fi];
  var xs = [], ys = [];
  (floor.walls || []).forEach(function (w) { xs.push(w.x1, w.x2); ys.push(w.y1, w.y2); });
  (floor.rooms || []).forEach(function (r) {
    (r.polygon || []).forEach(function (p) { xs.push(p[0]); ys.push(p[1]); });
  });
  var cols = engineLayouts()[fi].columns;
  cols.forEach(function (c) { xs.push(c.x); ys.push(c.y); });
  var ox = Math.min.apply(null, cols.map(function (c) { return c.x; }));
  var oy = Math.min.apply(null, cols.map(function (c) { return c.y; }));
  return {
    ox: ox, oy: oy,
    W: r2(Math.max.apply(null, xs) - ox), D: r2(Math.max.apply(null, ys) - oy),
    minX: Math.min.apply(null, xs), maxX: Math.max.apply(null, xs),
    minY: Math.min.apply(null, ys), maxY: Math.max.apply(null, ys)
  };
}
function outsideColumns(lays) {
  var out = [];
  lays.forEach(function (lay, fi) {
    var fp = footprint(fi);
    (lay.columns || []).forEach(function (c) {
      var rx = r2(c.x - fp.ox), ry = r2(c.y - fp.oy);
      if (rx < 0 || ry < 0 || rx > fp.W + 0.01 || ry > fp.D + 0.01) {
        out.push({ id: c.id, floor: fi, x: c.x, y: c.y, relX: rx, relY: ry });
      }
    });
  });
  return out;
}

console.log('\n== A. the example stores walls + rooms only (no column list, no overrides) ==');
eq('EXAMPLES has exactly 1 entry', data.EXAMPLES.length, 1);
eq('the only entry is the flagship apartment-3storey', flagship.id, 'apartment-3storey');
check('the example carries no overrides (no moved/added columns stored)', !flagship.overrides, JSON.stringify(flagship.overrides));
eq('each storey stores only name/level/height/walls/rooms/stairs',
  flagship.storeys.map(function (s) { return Object.keys(s).sort().join(','); }),
  ['height,level,name,rooms,stairs,walls', 'height,level,name,rooms,stairs,walls', 'height,level,name,rooms,stairs,walls']);
check('no column id C40 is stored anywhere in the example object',
  JSON.stringify(flagship).indexOf('"C40"') === -1 && JSON.stringify(flagship).indexOf("'C40'") === -1);
eq('the example stores 3 storeys (Ground / First / Second)',
  flagship.storeys.map(function (s) { return s.name; }),
  ['Ground floor', 'First floor', 'Second floor']);

console.log('\n== B. engine layouts: C40 is real at (20.7, 11.05); nothing at (23.15, -3.5) ==');
(function () {
  var lays = engineLayouts();
  eq('column counts per floor', lays.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('total columns', lays.reduce(function (s, l) { return s + l.columns.length; }, 0), 74);
  eq('beam counts per floor', lays.map(function (l) { return (l.beams || []).length; }), [27, 32, 32]);
  eq('total beams', lays.reduce(function (s, l) { return s + (l.beams || []).length; }, 0), 91);
  var c40f1 = colAt(lays, 1, 'C40'), c40f2 = colAt(lays, 2, 'C40');
  eq('C40 First floor position', c40f1 && [c40f1.x, c40f1.y], [20.7, 11.05]);
  eq('C40 Second floor position', c40f2 && [c40f2.x, c40f2.y], [20.7, 11.05]);
  eq('C40 is 225x225 on both upper floors', [c40f1 && c40f1.size, c40f2 && c40f2.size], [[225, 225], [225, 225]]);
  eq('C40 status: new on First, continuing on Second', [c40f1 && c40f1.status, c40f2 && c40f2.status], ['new', 'continuing']);
  check('no ground-floor column is C40', !colAt(lays, 0, 'C40'));
  var stray = [];
  lays.forEach(function (lay, fi) {
    (lay.columns || []).forEach(function (c) { if (c.x === 23.15 && c.y === -3.5) stray.push(c.id + '@' + fi); });
  });
  eq('no column at (23.15, -3.5) on any floor', stray, []);
  var negY = [];
  lays.forEach(function (lay, fi) {
    (lay.columns || []).forEach(function (c) { if (c.y < 0) negY.push(c.id + '@' + fi + ' y=' + c.y); });
  });
  eq('no column with y < 0 on any floor', negY, []);
  eq('no column outside any floor footprint', outsideColumns(lays), []);
  var fp0 = footprint(0), fp1 = footprint(1), fp2 = footprint(2);
  eq('ground footprint origin-relative (W x D)', [fp0.W, fp0.D], [27.1, 9.0]);
  eq('first footprint origin-relative (W x D)', [fp1.W, fp1.D], [28.3, 10.06]);
  eq('second footprint origin-relative (W x D)', [fp2.W, fp2.D], [28.3, 10.06]);
  var gx1 = uniqSorted(lays[1].columns.map(function (c) { return c.x; }));
  var gy1 = uniqSorted(lays[1].columns.map(function (c) { return c.y; }));
  eq('upper x-lines (grid letters A-J)', gx1.length, 10);
  eq('upper y-lines (grid rows 1-4)', gy1.length, 4);
  eq('upper x-lines exactly', gx1, [4.95, 5.55, 10.8, 13.65, 17.5, 20.7, 24.55, 27.4, 32.65, 33.25]);
  eq('upper y-lines exactly', gy1, [5.7, 11.05, 15.3, 15.75]);
  check('no upper x-line at 23.15', gx1.indexOf(23.15) === -1);
  check('no upper y-line at -3.5', gy1.indexOf(-3.5) === -1);
  var gx0 = uniqSorted(lays[0].columns.map(function (c) { return c.x; }));
  eq('ground x-lines (grid letters A-I)', gx0.length, 9);
})();

console.log('\n== C. the real app path: clean example vs moved-C40 stored copy ==');
(function () {
  var clean = va.computeLayouts(projectOf({}));
  eq('computeLayouts (clean): column counts', clean.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('computeLayouts (clean): C40 Second floor at (20.7, 11.05)',
    (function () { var c = colAt(clean, 2, 'C40'); return c && [c.x, c.y]; })(), [20.7, 11.05]);
  eq('computeLayouts (clean): no column outside any footprint', outsideColumns(clean), []);
  var pop = va.memberPopData({ kind: 'column', floorIndex: 2, id: 'C40' }, projectOf({}));
  var posRow = null;
  (pop && pop.rows || []).forEach(function (r) { if (r.k === 'Position') posRow = r.v; });
  eq('pop-up C40 (clean, Second): Position from the A/1 origin', posRow, '15.75 m, 5.35 m');
  var run = va.designFor(projectOf({}));
  var c40d = ((run && run.design && run.design.columns) || []).filter(function (c) { return c.id === 'C40'; });
  eq('design (clean): C40 entries on floors 1+2', c40d.map(function (c) { return c.floorIndex; }), [1, 2]);
  eq('design (clean): C40 passes on both floors', c40d.map(function (c) { return !!c.pass; }), [true, true]);
  eq('design (clean): C40 worst ratio is 0.868 (the live "worst 0.87")',
    c40d.map(function (c) { return (c.design && c.design.worstRatio) || c.worstRatio; }), [0.868, 0.868]);

  /* The stored copy, rebuilt from the code's override behaviour:
   * the owner's copy carries overrides.movedColumns — the ONLY
   * in-app path that puts an existing column at an arbitrary
   * position (a hand-ADDED column takes the next free id, C53 on
   * this data; the engine never proposes an off-wall column). */
  var movedProject = projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } });
  var moved = va.computeLayouts(movedProject);
  var mc = colAt(moved, 2, 'C40');
  eq('moved copy: C40 Second floor is at (23.15, -3.5)', mc && [mc.x, mc.y], [23.15, -3.5]);
  check('moved copy: C40 is flagged moved', !!(mc && mc.moved), JSON.stringify(mc && mc.moved));
  eq('moved copy: C40 stays 225x225', mc && mc.size, [225, 225]);
  eq('moved copy: counts UNCHANGED 22/26/26 (the live "2nd (26)")',
    moved.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  var mgx = uniqSorted(moved[2].columns.map(function (c) { return c.x; }));
  var mgy = uniqSorted(moved[2].columns.map(function (c) { return c.y; }));
  eq('moved copy: Second-floor x-lines become 11 (live A-K)', mgx.length, 11);
  eq('moved copy: Second-floor y-lines become 5 (live rows 1-5)', mgy.length, 5);
  eq('moved copy: the extra x-line is exactly 23.15',
    mgx.filter(function (v) { return uniqSorted(clean[2].columns.map(function (c) { return c.x; })).indexOf(v) === -1; }), [23.15]);
  eq('moved copy: the extra y-line is exactly -3.5',
    mgy.filter(function (v) { return uniqSorted(clean[2].columns.map(function (c) { return c.y; })).indexOf(v) === -1; }), [-3.5]);
  eq('moved copy: C40 is outside the Second-floor footprint',
    outsideColumns(moved).map(function (o) { return o.id + '@' + o.floor + ' (' + o.x + ', ' + o.y + ')'; }),
    ['C40@1 (23.15, -3.5)', 'C40@2 (23.15, -3.5)']);
  var mrun = va.designFor(movedProject);
  var mc40d = ((mrun && mrun.design && mrun.design.columns) || []).filter(function (c) { return c.id === 'C40'; });
  eq('design (moved): C40 still PASS worst 0.868 (the live "PASS, worst 0.87")',
    mc40d.map(function (c) { return [!!c.pass, (c.design && c.design.worstRatio) || c.worstRatio]; }),
    [[true, 0.868], [true, 0.868]]);
  /* Mechanism pins (source text, W2 pattern): the move path is
   * overrides.movedColumns keyed by column id, applied after
   * continuity — so it moves the column on EVERY floor that
   * carries the id, which is why C40@1 moved too above. */
  var src = fs.readFileSync(path.join(ROOT, 'js', 'views-app.js'), 'utf8');
  check('mechanism: applyOverrides moves columns from overrides.movedColumns',
    src.indexOf('var moved = ov.movedColumns || {};') !== -1);
  check('mechanism: a moved column keeps its id and gains moved:true',
    src.indexOf('c.x = moved[c.id].x; c.y = moved[c.id].y; c.moved = true;') !== -1);
  check('mechanism: hand-added columns take the next free id (nextColumnId), never an existing one',
    src.indexOf("return 'C' + (max + 1);") !== -1);
})();

console.log('\n== D. the 3D model: no stray column in the clean example (and the checks catch the moved one) ==');
function renderAt(project, layouts, W, H, mode) {
  var host = makeEl('div');
  host.clientWidth = W;
  var handle = frame3d.renderFrame(host, project, layouts, {});
  handle.setHeight(H);
  if (mode === 'iso') handle.fit(); else handle.setPreset(mode);
  var svg = null;
  host.children.forEach(function (c) { if (c.tagName === 'SVG') svg = c; });
  return svg ? svg.innerHTML : '';
}
function colFaces(html) {
  var out = [];
  for (const m of html.matchAll(/<polygon ([^>]*)>/g)) {
    var tag = m[1];
    if (tag.indexOf('a2s-f3-col') === -1) continue;
    var ptsM = /points="([^"]+)"/.exec(tag);
    var idM = /data-col-id="([^"]+)"/.exec(tag);
    var flM = /data-floor="([^"]+)"/.exec(tag);
    if (!ptsM || !idM || !flM) continue;
    var nums = ptsM[1].split(/[\s,]+/).map(Number);
    var xs = [], ys = [];
    for (var i = 0; i + 1 < nums.length; i += 2) { xs.push(nums[i]); ys.push(nums[i + 1]); }
    out.push({
      id: idM[1], floor: Number(flM[1]), ghost: tag.indexOf('data-ghost') !== -1,
      minX: Math.min.apply(null, xs), maxX: Math.max.apply(null, xs),
      minY: Math.min.apply(null, ys), maxY: Math.max.apply(null, ys)
    });
  }
  return out;
}
/* Returns the failure strings for the 3D stray checks on one
 * (project, layouts) pair — empty means no stray column. */
function strayFailures(project, layouts, W, H, mode) {
  var fails = [];
  function push(s) { if (fails.indexOf(s) === -1) fails.push(s); }
  var html = renderAt(project, layouts, W, H, mode);
  if (!html) { push(mode + ': no svg rendered'); return fails; }
  var faces = colFaces(html);
  var drawn = {};
  faces.forEach(function (f) {
    if (f.ghost) return;
    (drawn[f.floor] = drawn[f.floor] || {})[f.id] = true;
  });
  layouts.forEach(function (lay, fi) {
    var want = (lay.columns || []).map(function (c) { return c.id; }).sort();
    var got = Object.keys(drawn[fi] || {}).sort();
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      push(mode + ' floor ' + fi + ': drawn columns ' + JSON.stringify(got) +
        ' != layout columns ' + JSON.stringify(want));
    }
  });
  /* Every drawn (non-ghost) column must map to a layout column
   * inside the footprint — a face for an out-of-footprint column
   * is the stray. */
  var fps = [footprint(0), footprint(1), footprint(2)];
  faces.forEach(function (f) {
    if (f.ghost) return;
    var col = colAt(layouts, f.floor, f.id);
    if (!col) { fails.push(mode + ': drawn face for unknown column ' + f.id + '@' + f.floor); return; }
    var fp = fps[f.floor];
    var rx = r2(col.x - fp.ox), ry = r2(col.y - fp.oy);
    if (rx < 0 || ry < 0 || rx > fp.W + 0.01 || ry > fp.D + 0.01) {
      push(mode + ': drawn column ' + f.id + '@' + f.floor + ' sits outside the footprint at (' + col.x + ', ' + col.y + ')');
    }
  });
  /* Ghosts: exactly the discontinued ground columns, on floor 1
   * only, at their ground positions. */
  var ghosts = faces.filter(function (f) { return f.ghost; });
  var ghostIds = {};
  ghosts.forEach(function (f) { (ghostIds[f.floor] = ghostIds[f.floor] || {})[f.id] = true; });
  var wantGhost = {};
  (layouts[0].columns || []).forEach(function (c) { wantGhost[c.id] = true; });
  if (JSON.stringify(Object.keys(ghostIds[1] || {}).sort()) !== JSON.stringify(Object.keys(wantGhost).sort())) {
    push(mode + ': floor-1 ghosts are not exactly the 22 discontinued ground columns');
  }
  if (Object.keys(ghostIds).some(function (k) { return k !== '1'; })) {
    push(mode + ': ghost faces on a floor other than 1: ' + JSON.stringify(Object.keys(ghostIds)));
  }
  /* Heights (iso only): every column renders exactly one storey
   * tall — the union screen height of a column's faces is the
   * same for every column on a floor (a double-height column
   * would read ~2x the median). */
  if (mode === 'iso') {
    var byKey = {};
    faces.forEach(function (f) {
      if (f.ghost) return;
      var k = f.id + '@' + f.floor;
      var u = byKey[k] || (byKey[k] = { minY: Infinity, maxY: -Infinity });
      u.minY = Math.min(u.minY, f.minY); u.maxY = Math.max(u.maxY, f.maxY);
    });
    [0, 1, 2].forEach(function (fi) {
      var hs = Object.keys(byKey).filter(function (k) { return k.slice(-2) === '@' + fi; })
        .map(function (k) { return byKey[k].maxY - byKey[k].minY; }).sort(function (a, b) { return a - b; });
      if (!hs.length) { fails.push('iso floor ' + fi + ': no columns drawn'); return; }
      var med = hs[Math.floor(hs.length / 2)];
      if (Math.abs(hs[0] - med) / med > 0.05 || Math.abs(hs[hs.length - 1] - med) / med > 0.05) {
        push('iso floor ' + fi + ': column heights vary ' + hs[0].toFixed(1) + '-' +
          hs[hs.length - 1].toFixed(1) + 'px around median ' + med.toFixed(1) + 'px — a column is not one storey tall');
      }
    });
  }
  return fails;
}
(function () {
  var cleanProject = projectOf({});
  var cleanLayouts = va.computeLayouts(cleanProject);
  [['iso', 742, 520], ['top', 742, 520], ['side', 742, 520], ['iso', 348, 360]].forEach(function (v) {
    var fails = strayFailures(cleanProject, cleanLayouts, v[1], v[2], v[0]);
    check('3D clean ' + v[0] + ' ' + v[1] + 'x' + v[2] + ': no stray/standalone column (' + cleanLayouts.reduce(function (s, l) { return s + l.columns.length; }, 0) + ' columns drawn, every one in-footprint, one storey tall)',
      fails.length === 0, fails.join(' | '));
  });
  /* Negative control — the SAME assertions against the moved
   * layouts must FAIL, on C40, and on nothing else. */
  var movedProject = projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } });
  var movedLayouts = va.computeLayouts(movedProject);
  var negFails = strayFailures(movedProject, movedLayouts, 742, 520, 'iso');
  check('3D negative control (moved C40): the checks FAIL on the stray',
    negFails.length > 0, 'no failures — the checks would miss the live stray');
  check('3D negative control: every failure names C40',
    negFails.length > 0 && negFails.every(function (f) { return f.indexOf('C40') !== -1; }),
    negFails.join(' | '));
  check('3D negative control: the failures are the out-of-footprint faces, on floors 1 and 2',
    negFails.filter(function (f) { return f.indexOf('outside the footprint') !== -1; }).length === 2,
    negFails.join(' | '));
  console.log('  (negative-control failures: ' + negFails.length + ' — ' + negFails.join(' | ') + ')');
})();

console.log('\n== E. the prepared rooms-only migration does NOT fix F3 (a columns refresh is still needed) ==');
(function () {
  /* A stored-copy fixture: the flagship as opened on 31 Dec
   * (old rooms, all Unlabelled, no roomLabels) + the moved C40,
   * identified as a flagship copy by sourceExampleId. */
  var stored = projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } });
  stored.id = 'p-mybfeh5v-eguj01';
  stored.sourceExampleId = 'apartment-3storey';
  stored.storeys.forEach(function (f) {
    (f.rooms || []).forEach(function (r) { r.name = 'Unlabelled'; });
  });
  delete stored.roomLabels;
  var dry = migrate.dryRun(stored, flagship);
  check('migration dryRun recognises the fixture as a flagship copy', dry.isFlagshipCopy === true);
  check('migration dryRun is not blocked on this fixture', dry.blocked.length === 0, dry.blocked.join(' | '));
  var res = migrate.migrate(stored, flagship, {});
  check('migration runs on the fixture', res.changed === true && !!res.project);
  if (res.project) {
    eq('migration replaces the rooms with the example rooms',
      res.project.storeys.map(function (f) { return (f.rooms || []).length; }), [16, 22, 22]);
    eq('migration leaves overrides.movedColumns untouched',
      res.project.overrides && res.project.overrides.movedColumns,
      { C40: { x: 23.15, y: -3.5 } });
    var after = va.computeLayouts(res.project);
    eq('after the rooms migration, C40 Second floor is STILL at (23.15, -3.5)',
      (function () { var c = colAt(after, 2, 'C40'); return c && [c.x, c.y]; })(), [23.15, -3.5]);
    eq('after the rooms migration, C40 is STILL outside the footprint',
      outsideColumns(after).map(function (o) { return o.id + '@' + o.floor; }), ['C40@1', 'C40@2']);
    check('the stored fixture itself is untouched by the migration (pure function)',
      JSON.stringify(stored.overrides.movedColumns) === JSON.stringify({ C40: { x: 23.15, y: -3.5 } }) &&
      stored.storeys[0].rooms[0].name === 'Unlabelled');
  }
})();

console.log('\n== F. what "remove C40 at source" would actually destroy ==');
(function () {
  var lays = engineLayouts();
  var c40f2 = colAt(lays, 2, 'C40');
  check('removing id C40 from the example would delete a REAL continuing column at (20.7, 11.05) on Second floor',
    !!c40f2 && c40f2.x === 20.7 && c40f2.y === 11.05 && c40f2.status === 'continuing');
  check('... and the same real column on First floor (id shared by continuity)',
    (function () { var c = colAt(lays, 1, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05; })());
  check('the stray position (23.15, -3.5) is absent from the example, so there is nothing to remove at source',
    outsideColumns(lays).length === 0 &&
    !lays.some(function (lay) { return (lay.columns || []).some(function (c) { return c.x === 23.15 && c.y === -3.5; }); }));
})();

console.log('\nW5: ' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
