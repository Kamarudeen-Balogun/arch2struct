#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round3-w2.cjs
 *
 * Fix round 3, Worker 2 (GENERAL MIGRATION, 2 Jan 2027): the
 * 1 Jan full migration (js/migrate-flagship-full.js, commit
 * b340f34d) targeted ONE hardcoded stored id, p-mybfeh5v-eguj01,
 * only. The 2 Jan ~00:49 WAT live re-check proved that copy does
 * NOT exist in the browser Chief actually uses ("Project not
 * found. It may have been deleted.") — the copy he uses is
 * p-mydlhhud-4a0ibk ("2-Storey Apartment Block with Ground-Floor
 * Parking", id decodes to 1 Jan 2027 22:59:18 UTC), and it was
 * NEVER migrated: Editor rooms still 6/8/8 "Unlabelled", C40 at
 * (15.75, 5.35) on First/Second floors, NOT the expected
 * (20.7, 11.05). The migration must scope by MATCH, not by one
 * hardcoded id: it finds its targets at run time from the stored
 * data — every stored copy of the same flagship project content
 * (same example id / same flagship content signature) and every
 * stored record with the old data shape — and migrates every
 * matching copy, one backup per id, naming every refused copy.
 *
 * What it proves:
 *  (A) THE DEFECT, through the real engine: the mydlhhud-shaped
 *      stored copy (old rooms, C40 moved to (15.75, 5.35))
 *      computes 27/30/30 = 87 beams, C40 at (15.75, 5.35) on
 *      both upper floors, 11 x-lines / 5 y-lines up there, every
 *      room Unlabelled — while the clean example computes 91.
 *  (B) THE MODULE, scoped by match: findTargets finds the
 *      eguj01 copy, the mydlhhud copy (by sourceExampleId AND by
 *      name+fingerprint without it), and a renamed copy with no
 *      identity at all (by the old data shape); it does NOT find
 *      a non-flagship project or a renamed clone whose rooms are
 *      already named. dryRun accepts every matching copy (no id
 *      gate) and still refuses hand labels / per-room load
 *      overrides per instance, naming the instance and the edit.
 *      migrate() on the mydlhhud copy refreshes rooms +
 *      roomLabels + walls, clears ONLY the C40 move, preserves
 *      everything else, never mutates its input, and no-ops on
 *      an already-migrated copy.
 *  (C) AFTER-MIGRATION VERIFICATION through the real app paths:
 *      the migrated mydlhhud copy computes 27/32/32 = 91 beams,
 *      22/26/26 = 74 columns, C40 at (20.7, 11.05) on both upper
 *      floors, no column at (15.75, 5.35), 10 x-lines / 4 y-lines
 *      (A–J / 1–4) on the upper floors, rooms named 10/14/14 —
 *      and the dashboard card for the mydlhhud copy reads
 *      "74 cols · 91 beams". Ground stays 9 x-lines / 4 y-lines:
 *      Ground A–I is GENUINE (Worker 3, E2 — no 10th column
 *      line exists), the migration does not invent a J line.
 *  (D) THE WIRING, end to end: one dashboard load migrates
 *      EVERY matching copy in the store (eguj01 + mydlhhud +
 *      renamed), one backup key per id (written once, never
 *      overwritten), and returns a summary naming the migrated,
 *      already-current and refused ids; a non-flagship copy is
 *      untouched with no backup; a hand-labelled copy is refused
 *      by name with no backup. A second load is a no-op.
 *  (E) THE DEEP-LINK: an Editor deep-link into the mydlhhud
 *      copy migrates before the handler reads the project
 *      (snapshot at handler entry), and a Frame deep-link does
 *      too; a second deep-link is a no-op.
 *  (F) CODE-PATH PINS (source text): no stored-id gate in the
 *      module; the wiring lists every stored project and runs
 *      findTargets over it; one backup per migrated id; dryRun
 *      before migrate; the module stays pure.
 *  (G) REGRESSION: the original eguj01 copy still migrates
 *      exactly as test/verify-fix-round2-w2-full.cjs proves in
 *      full — the generalisation did not break the first copy.
 *
 * RECONSTRUCTION — READ THIS FIRST (honest gap, stated not
 * hidden): Chief's actual localStorage cannot be read from this
 * VM, so the mydlhhud fixture is rebuilt from the live re-check
 * (2 Jan ~00:49 WAT) + the code's own clone/override behaviour:
 * id p-mydlhhud-4a0ibk, current flagship name, old rooms (all
 * 'Unlabelled', no roomLabels table), movedColumns C40 at
 * (15.75, 5.35) — the only in-app path Worker 5 identified for a
 * displaced C40 (a hand-added column takes the next free id;
 * the engine never proposes an off-wall column). The fixture
 * reproduces the live C40 position, the unlabelled rooms and the
 * Ground A–I grid exactly through the real engine. It does NOT
 * reproduce two live figures: the fixture computes 87 beams
 * (27/30/30) and 11 x-lines / 5 y-lines on the upper floors,
 * while live shows 91 beams ("74 cols · 91 beams", status bar
 * "B 83/91") and A–J / 1–4 up there. That is PROVEN, not
 * assumed: the probe in this suite's Part A runs the moved
 * fixture through the real computeLayouts, and a movedColumns
 * override for C40 at (15.75, 5.35) cannot yield 91 beams or a
 * 10-line grid (the moved column leaves its 4 incident beams
 * and adds its own x/y lines). The live C40 position therefore
 * most likely comes from the copy's STORED WALLS (an older wall
 * set that places C40 at (15.75, 5.35) on proper beam lines),
 * not from an override — and Worker 10's "walls identical"
 * ruling covered the eguj01 copy only, not this one. The
 * migration covers BOTH mechanisms (it refreshes walls from the
 * example AND clears the C40 move), and Part B proves the
 * walls-refresh path on the mydlhhud id separately (a
 * drifted-walls fixture is restored to 27/37/37). The
 * post-migration expectations are identical under both
 * mechanisms and are what Parts C–E assert. What is NOT proven
 * here: the exact pre-migration beam/grid figures of the real
 * copy — only the live-browser re-check can confirm those, and
 * the migration's dryRun reads the real copy at apply time.
 *
 * FAIL-BEFORE: on the pre-fix tree (single-id module + wiring)
 * Parts B–F fail on every mydlhhud / renamed / multi-copy item
 * (the old module refuses the mydlhhud fixture by id; the old
 * wiring never lists it), while Part A passes (it describes the
 * defect) and Part G passes (the eguj01 path is the old
 * behaviour). After the fix every check passes.
 *
 * Harness limits (stated, not claimed): the DOM stub has no
 * layout engine — dashboard renders are HTML strings, not a real
 * browser; the owner's ACTUAL stored copy lives in his browser's
 * localStorage and cannot be read from here, so Parts A–E use
 * fixtures rebuilt as above; the migration itself runs in HIS
 * browser on next site load — a push delivers code + wiring
 * only. The live-browser re-check (desktop AND true 390px) must
 * still confirm the Editor rooms, the card reading 91 and C40
 * at (20.7, 11.05) on the mydlhhud copy. Stairs are deliberately
 * NOT refreshed by this migration (scope: rooms + walls + C40
 * override) — a stairs difference is reported as a warning and
 * left as stored; see Part B.
 *
 * How to run: node test/verify-fix-round3-w2.cjs
 * (run from ~/workspace/arch2struct/mvp.)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

/* Minimal DOM stub (probe pattern, as verify-fix-round2-w2-full.cjs:
 * enough for views-app.js to load and the dashboard route to
 * render — toolbar buttons are synthesised from innerHTML). */
globalThis.window = globalThis;
globalThis.window.location = { hash: '' };
globalThis.window.addEventListener = function () {};
globalThis.window.scrollTo = function () {};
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
  el.classList = {
    _s: new Set(),
    toggle: function (c, f) { if (f === undefined) f = !this._s.has(c); if (f) this._s.add(c); else this._s.delete(c); return f; },
    add: function (c) { this._s.add(c); },
    remove: function (c) { this._s.delete(c); },
    contains: function (c) { return this._s.has(c); }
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
var viewEl = makeEl('div'); // the #view the router (js/app.js boot) renders into
globalThis.document = {
  getElementById: function (id) { return id === 'view' ? viewEl : null; },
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

const A2S = globalThis.A2S;
const data = A2S.data, va = A2S.viewsApp;
const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');

/* The full-migration module: guarded require so the suite still
 * RUNS (and fails discriminatingly) on the pre-fix tree, where
 * findTargets does not exist yet. */
var mig = null, migLoadError = null;
try { mig = require(path.join(ROOT, 'js', 'migrate-flagship-full.js')); }
catch (e) { migLoadError = e.message; }

/* The router (js/app.js) — loaded AFTER views-app.js, the same
 * order as index.html. boot() runs immediately and routes the
 * initial hash '' to the missing public-module error box —
 * harmless: storage is empty at this point and no app route runs.
 * Section E drives route() through A2S.navigate() from here on. */
require(path.join(ROOT, 'js', 'app.js'));

let passes = 0, failures = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}
function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected),
    'got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected));
}
/* A migration check: fails with the load error when the module is
 * absent (fail-before), runs the real assertion once it exists. */
function migCheck(name, fn) {
  if (!mig) { check(name, false, 'migration module not loaded: ' + migLoadError); return; }
  var r = null;
  try { r = fn(); } catch (e) { check(name, false, 'threw: ' + e.message); return; }
  if (r && typeof r === 'object' && 'cond' in r) check(name, r.cond, r.extra || '');
  else check(name, !!r, '');
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function src(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
function colAt(lays, fi, id) {
  var found = null;
  (lays[fi].columns || []).forEach(function (c) { if (c.id === id) found = c; });
  return found;
}
function gridLines(lays, fi) {
  var xs = {}, ys = {};
  (lays[fi].columns || []).forEach(function (c) { xs[c.x] = true; ys[c.y] = true; });
  return { x: Object.keys(xs).map(Number).sort(function (a, b) { return a - b; }), y: Object.keys(ys).map(Number).sort(function (a, b) { return a - b; }) };
}
function namedCount(rooms) {
  return (rooms || []).filter(function (r) { return r && r.name && r.name !== 'Unlabelled'; }).length;
}
/* The flagship as the app builds it: a fresh copy of EXAMPLES[0]
 * (what store.openExample clones) with prefs + optional overrides. */
function projectOf(overrides) {
  var p = JSON.parse(JSON.stringify(flagship));
  p.id = 'p-w2r3-test'; p.name = flagship.name;
  p.prefs = data.defaultPrefs();
  p.overrides = overrides || {};
  return p;
}
/* The stored copy as it stands on the owner's browser, rebuilt
 * from the code's own clone/override behaviour + the live-observed
 * figures (2 Jan ~00:49 WAT re-check): the flagship as opened
 * (old rooms, all Unlabelled, no roomLabels) + the moved C40 at
 * (15.75, 5.35) — the live Columns-page position, NOT the
 * (23.15, -3.5) stray of the eguj01 copy. See the header for the
 * reconstruction gap (this fixture computes 87 beams / 11 x-lines
 * / 5 y-lines up there; live shows 91 / A–J / 1–4). */
function mydlhhudFixture() {
  var p = projectOf({ movedColumns: { C40: { x: 15.75, y: 5.35 } } });
  p.id = 'p-mydlhhud-4a0ibk';
  p.sourceExampleId = 'apartment-3storey';
  p.createdAt = '2027-01-01T22:59:18.037Z';
  p.status = 'Draft';
  p.analysis = { settings: { floorUses: ['parking-F', 'dwelling', 'dwelling'], stairUse: 'shared-stair', engineerName: 'B. K. Ayomide' } };
  p.audit = [{ at: '2027-01-01T22:59:18.037Z', by: 'engineer', kind: 'import', text: 'Opened a copy of "2-Storey Apartment Block with Ground-Floor Parking"' }];
  p.storeys.forEach(function (f) { (f.rooms || []).forEach(function (r) { r.name = 'Unlabelled'; r.type = 'Unlabelled'; }); });
  delete p.roomLabels;
  return p;
}
/* The first copy (1 Jan round): same old shape, the (23.15, -3.5)
 * stray instead of the (15.75, 5.35) move. */
function eguj01Fixture() {
  var p = projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } });
  p.id = 'p-mybfeh5v-eguj01';
  p.sourceExampleId = 'apartment-3storey';
  p.createdAt = '2026-12-31T10:33:27.139Z';
  p.status = 'Draft';
  p.analysis = { settings: { floorUses: ['parking-F', 'dwelling', 'dwelling'], stairUse: 'shared-stair', engineerName: 'B. K. Ayomide' } };
  p.audit = [{ at: '2026-12-31T10:33:27.139Z', by: 'engineer', kind: 'import', text: 'Opened a copy of "2-Storey Apartment Block with Ground-Floor Parking"' }];
  p.storeys.forEach(function (f) { (f.rooms || []).forEach(function (r) { r.name = 'Unlabelled'; r.type = 'Unlabelled'; }); });
  delete p.roomLabels;
  return p;
}
function seedProjects(list) { _mem['arch2struct.v1.projects'] = JSON.stringify(list); }
function readProjects() {
  try { return JSON.parse(_mem['arch2struct.v1.projects'] || '[]'); } catch (e) { return []; }
}
function findStored(id) {
  var list = readProjects();
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
function renderDashboard() {
  var rootEl = makeEl('div');
  A2S.routes['app'](rootEl, {});
  return rootEl.innerHTML;
}
function countOcc(html, text) { return html.split(text).length - 1; }

console.log('\n== A. the defect, through the real engine (mydlhhud-shaped copy, no migration module needed) ==');
(function () {
  var stored = mydlhhudFixture();
  var lays = va.computeLayouts(stored);
  eq('mydlhhud fixture: beam counts 27/30/30', lays.map(function (l) { return l.beams.length; }), [27, 30, 30]);
  eq('mydlhhud fixture: total beams 87 (a moved C40 costs 2 per upper floor)', lays.reduce(function (s, l) { return s + l.beams.length; }, 0), 87);
  eq('mydlhhud fixture: column counts 22/26/26 = 74', lays.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('mydlhhud fixture: C40 First floor at (15.75, 5.35) — the live Columns-page position', (function () { var c = colAt(lays, 1, 'C40'); return c && [c.x, c.y]; })(), [15.75, 5.35]);
  eq('mydlhhud fixture: C40 Second floor at (15.75, 5.35)', (function () { var c = colAt(lays, 2, 'C40'); return c && [c.x, c.y]; })(), [15.75, 5.35]);
  eq('mydlhhud fixture: C40 is NOT at its real (20.7, 11.05) on either upper floor',
    [1, 2].map(function (fi) { var c = colAt(lays, fi, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05; }), [false, false]);
  [1, 2].forEach(function (fi) {
    var g = gridLines(lays, fi);
    eq('mydlhhud fixture: floor ' + fi + ' has 11 x-lines (the moved C40 adds 15.75)', g.x.length, 11);
    eq('mydlhhud fixture: floor ' + fi + ' x-lines include the moved 15.75', g.x.indexOf(15.75) !== -1, true);
    eq('mydlhhud fixture: floor ' + fi + ' has 5 y-lines (the moved C40 adds 5.35)', g.y.length, 5);
    eq('mydlhhud fixture: floor ' + fi + ' y-lines include the moved 5.35', g.y.indexOf(5.35) !== -1, true);
  });
  eq('mydlhhud fixture: every room Unlabelled on all floors',
    stored.storeys.map(function (f) { return namedCount(f.rooms); }), [0, 0, 0]);
  check('mydlhhud fixture: no roomLabels table', !stored.roomLabels || Object.keys(stored.roomLabels).length === 0);
  var clean = va.computeLayouts(projectOf({}));
  eq('control: clean copy computes 91 beams', clean.reduce(function (s, l) { return s + l.beams.length; }, 0), 91);
  eq('control: clean copy upper floors have 10 x-lines (A–J) / 4 y-lines (1–4)',
    [1, 2].map(function (fi) { var g = gridLines(clean, fi); return g.x.length + '/' + g.y.length; }), ['10/4', '10/4']);
  // Ground A–I is GENUINE (Worker 3, E2): the clean Ground floor
  // has 9 column x-lines, so there is no J line to restore there
  // — the migration must not invent one. Pinned here so the live
  // "Ground A–I (no J)" is never re-read as a defect.
  eq('control: clean copy Ground floor has 9 x-lines / 4 y-lines (A–I is genuine, no J exists)',
    (function () { var g = gridLines(clean, 0); return g.x.length + '/' + g.y.length; })(), '9/4');
  eq('mydlhhud fixture: Ground grid is already the clean 9/4 (A–I) — the defect is rooms + C40, not the Ground grid',
    (function () { var g = gridLines(lays, 0); return g.x.length + '/' + g.y.length; })(), '9/4');
  // RECONSTRUCTION GAP (documented in the header, printed here so
  // the run itself states it): the moved-override fixture
  // reproduces the live C40 position and the unlabelled rooms,
  // but NOT the live 91 beams / A–J upper grid — a movedColumns
  // override for C40 cannot yield those figures through the real
  // engine. The live C40 position most likely comes from the
  // stored walls, which the migration's walls refresh also
  // restores (proved in Part B). This is a statement of the
  // evidence, not a pass/fail on the fix.
  console.log('  NOTE  reconstruction gap: live shows 91 beams + A–J/1–4 upper grid with C40 at (15.75, 5.35);');
  console.log('  NOTE  this moved-override fixture computes 87 beams + 11/5 upper grid (see header).');
  console.log('  NOTE  Post-migration expectations are identical under both mechanisms (Parts C–E).');
})();

console.log('\n== B. the migration module — scope by match, not by one id ==');
migCheck('module exposes findTargets + hasOldFlagshipShape + matchedBy', function () {
  return { cond: typeof mig.findTargets === 'function' && typeof mig.hasOldFlagshipShape === 'function' && typeof mig.matchedBy === 'function',
    extra: 'findTargets=' + typeof mig.findTargets };
});
migCheck('findTargets finds the eguj01 copy AND the mydlhhud copy in one list', function () {
  var t = mig.findTargets([eguj01Fixture(), mydlhhudFixture()], flagship);
  var ids = t.map(function (x) { return x.project.id; }).sort();
  return { cond: JSON.stringify(ids) === '["p-mybfeh5v-eguj01","p-mydlhhud-4a0ibk"]', extra: JSON.stringify(ids) };
});
migCheck('findTargets matches mydlhhud by sourceExampleId', function () {
  var dry = mig.dryRun(mydlhhudFixture(), flagship);
  return { cond: dry.isMatch === true && dry.matchedBy === 'sourceExampleId' && dry.blocked.length === 0,
    extra: 'matchedBy=' + dry.matchedBy + ' blocked=' + JSON.stringify(dry.blocked) };
});
migCheck('findTargets matches mydlhhud by name+fingerprint when sourceExampleId is missing', function () {
  var s = mydlhhudFixture(); delete s.sourceExampleId;
  var dry = mig.dryRun(s, flagship);
  return { cond: dry.isMatch === true && dry.matchedBy === 'name+fingerprint' && dry.blocked.length === 0,
    extra: 'matchedBy=' + dry.matchedBy + ' blocked=' + JSON.stringify(dry.blocked) };
});
migCheck('findTargets matches a renamed copy with no identity at all, by the old data shape', function () {
  var s = mydlhhudFixture();
  s.id = 'p-renamed-7k2x9q'; s.name = 'My flat block'; delete s.sourceExampleId;
  var dry = mig.dryRun(s, flagship);
  return { cond: dry.isMatch === true && dry.matchedBy === 'old-shape' && dry.blocked.length === 0,
    extra: 'matchedBy=' + dry.matchedBy + ' blocked=' + JSON.stringify(dry.blocked) };
});
migCheck('findTargets does NOT match a non-flagship project (2 storeys — fingerprint fails)', function () {
  var other = projectOf({});
  other.id = 'p-other-bungalow'; other.name = "Somebody else's bungalow";
  other.storeys = other.storeys.slice(0, 2);
  other.overrides = { movedColumns: { C40: { x: 15.75, y: 5.35 } } };
  var dry = mig.dryRun(other, flagship);
  var t = mig.findTargets([other], flagship);
  return { cond: dry.isMatch === false && dry.blocked.length > 0 && t.length === 0 && mig.migrate(other, flagship, {}).changed === false,
    extra: JSON.stringify(dry.blocked) };
});
migCheck('findTargets does NOT match a renamed clone whose rooms are already named (old-shape needs unlabelled rooms)', function () {
  // The w2-full section D restraint, at module level: a full
  // flagship clone under a different name, rooms named, C40 moved
  // — the moved C40 alone must not claim it.
  var other = projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } });
  other.id = 'p-other-123456'; other.name = "Somebody else's bungalow";
  var dry = mig.dryRun(other, flagship);
  var t = mig.findTargets([other], flagship);
  return { cond: dry.isMatch === false && dry.blocked.length > 0 && t.length === 0 && mig.migrate(other, flagship, {}).changed === false,
    extra: JSON.stringify(dry.blocked) };
});
migCheck('dryRun on the mydlhhud copy has NO blockers and reports the C40 move at (15.75, 5.35)', function () {
  var dry = mig.dryRun(mydlhhudFixture(), flagship);
  return { cond: dry.blocked.length === 0 && dry.c40Moved === true && JSON.stringify(dry.c40Position) === '[15.75,5.35]' &&
    JSON.stringify(dry.perFloor.map(function (f) { return [f.namedBefore, f.namedAfter]; })) === '[[0,10],[0,14],[0,14]]',
    extra: 'blocked=' + JSON.stringify(dry.blocked) + ' c40=' + JSON.stringify(dry.c40Position) };
});
(function () {
  var stored = mydlhhudFixture();
  stored.overrides.movedColumns.C30 = { x: 1, y: 2 };
  var before = JSON.stringify(stored);
  var res = null;
  migCheck('migrate() migrates the mydlhhud copy (not only the old id)', function () {
    res = mig.migrate(stored, flagship, {});
    return { cond: res.changed === true && !!res.project && res.project.id === 'p-mydlhhud-4a0ibk' };
  });
  migCheck('migrate() keeps the mydlhhud copy id, name, status', function () {
    return { cond: res.project.id === 'p-mydlhhud-4a0ibk' && res.project.name === stored.name && res.project.status === stored.status };
  });
  migCheck('migrate() rooms + roomLabels deep-equal the example on the mydlhhud copy', function () {
    return { cond: JSON.stringify(res.project.storeys.map(function (s) { return s.rooms; })) === JSON.stringify(flagship.storeys.map(function (s) { return s.rooms; })) &&
      JSON.stringify(res.project.roomLabels) === JSON.stringify(flagship.roomLabels) };
  });
  migCheck('migrate() clears ONLY the C40 move on the mydlhhud copy — C30 survives', function () {
    var mc = res.project.overrides && res.project.overrides.movedColumns;
    return { cond: mc && JSON.stringify(mc) === JSON.stringify({ C30: { x: 1, y: 2 } }), extra: JSON.stringify(mc) };
  });
  migCheck('migrate() does NOT mutate its input — the mydlhhud fixture still has old rooms + the C40 move', function () {
    return { cond: JSON.stringify(stored) === before, extra: 'input changed by migrate()' };
  });
  migCheck('migrate() on the migrated mydlhhud copy is a no-op (alreadyCurrent)', function () {
    var res2 = mig.migrate(res.project, flagship, {});
    return { cond: res2.changed === false && res2.report.alreadyCurrent === true };
  });
})();
migCheck('migrate() refreshes walls that drifted on the mydlhhud copy (ground truncated to 20 → back to 27)', function () {
  // The walls-refresh mechanism: if the live C40 position comes
  // from the stored walls rather than an override, THIS is the
  // path that restores it. Proved on the mydlhhud id.
  var s = mydlhhudFixture();
  s.storeys[0].walls = s.storeys[0].walls.slice(0, 20);
  var dry = mig.dryRun(s, flagship);
  var res = mig.migrate(s, flagship, {});
  return { cond: dry.wallsDiffer === true && dry.blocked.length === 0 && res.changed === true &&
    res.project.storeys[0].walls.length === 27 &&
    JSON.stringify(res.project.storeys[0].walls) === JSON.stringify(flagship.storeys[0].walls),
    extra: 'wallsDiffer=' + dry.wallsDiffer + ' blocked=' + JSON.stringify(dry.blocked) };
});
migCheck('migrate() REFUSES the mydlhhud copy when a hand label would be lost — and names the instance + the edit', function () {
  var hand = mydlhhudFixture();
  hand.roomLabels = { '0': { '0': { type: 'Bedroom', custom: 'Guest Room', prev: { type: 'Unlabelled', name: 'Unlabelled' } } } };
  var dry = mig.dryRun(hand, flagship);
  return { cond: dry.isMatch === true && dry.handLabels.length === 1 && dry.handLabels[0].shown === 'Guest Room' &&
    dry.blocked.length > 0 && dry.storedId === 'p-mydlhhud-4a0ibk' && mig.migrate(hand, flagship, {}).changed === false,
    extra: JSON.stringify(dry.blocked) };
});
migCheck('migrate() REFUSES the mydlhhud copy when a per-room load override would misalign', function () {
  var ru = mydlhhudFixture();
  ru.analysis.settings.roomUses = { '0': { '3': 'dwelling' } };
  var dry = mig.dryRun(ru, flagship);
  return { cond: dry.roomUseOverrides.length === 1 && dry.blocked.length > 0 && mig.migrate(ru, flagship, {}).changed === false,
    extra: JSON.stringify(dry.blocked) };
});
migCheck('findTargets still returns an already-migrated copy (so the wiring can report it as alreadyCurrent, not silently skip it)', function () {
  var done = mig.migrate(mydlhhudFixture(), flagship, {}).project;
  var t = mig.findTargets([done], flagship);
  return { cond: t.length === 1 && t[0].report.alreadyCurrent === true, extra: 'targets=' + t.length };
});

console.log('\n== C. after-migration verification through the real app paths (mydlhhud copy) ==');
(function () {
  var res = null;
  migCheck('migrated mydlhhud copy computes 27/32/32 = 91 beams through computeLayouts', function () {
    res = mig.migrate(mydlhhudFixture(), flagship, {});
    var lays = va.computeLayouts(res.project);
    return { cond: JSON.stringify(lays.map(function (l) { return l.beams.length; })) === '[27,32,32]' &&
      lays.reduce(function (s, l) { return s + l.beams.length; }, 0) === 91,
      extra: JSON.stringify(lays.map(function (l) { return l.beams.length; })) };
  });
  migCheck('migrated mydlhhud copy: C40 back at (20.7, 11.05) on both upper floors, no column at (15.75, 5.35)', function () {
    var lays = va.computeLayouts(res.project);
    var moved = [];
    lays.forEach(function (lay) { (lay.columns || []).forEach(function (c) { if (c.x === 15.75 && c.y === 5.35) moved.push(c.id); }); });
    return { cond: [1, 2].every(function (fi) { var c = colAt(lays, fi, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05; }) && moved.length === 0,
      extra: 'at (15.75,5.35): ' + JSON.stringify(moved) };
  });
  migCheck('migrated mydlhhud copy: upper floors back to 10 x-lines (A–J) / 4 y-lines (1–4)', function () {
    var lays = va.computeLayouts(res.project);
    return { cond: [1, 2].every(function (fi) { var g = gridLines(lays, fi); return g.x.length === 10 && g.y.length === 4 && g.x.indexOf(15.75) === -1 && g.y.indexOf(5.35) === -1; }) };
  });
  migCheck('migrated mydlhhud copy: Ground grid stays 9 x-lines / 4 y-lines (A–I is genuine — no J invented)', function () {
    var lays = va.computeLayouts(res.project);
    var g = gridLines(lays, 0);
    return { cond: g.x.length === 9 && g.y.length === 4, extra: 'ground x=' + JSON.stringify(g.x) };
  });
  migCheck('migrated mydlhhud copy: 74 columns, C40 never deleted', function () {
    var lays = va.computeLayouts(res.project);
    return { cond: lays.reduce(function (s, l) { return s + l.columns.length; }, 0) === 74 &&
      [1, 2].every(function (fi) { return !!colAt(lays, fi, 'C40'); }) };
  });
  migCheck('migrated mydlhhud copy: Editor room data shows names — 10 / 14 / 14 named, only the drawing-silent rooms Unlabelled', function () {
    return { cond: JSON.stringify(res.project.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]' &&
      JSON.stringify(res.project.storeys.map(function (f) { return f.rooms.filter(function (r) { return !r.name || r.name === 'Unlabelled'; }).length; })) === '[6,8,8]',
      extra: JSON.stringify(res.project.storeys.map(function (f) { return namedCount(f.rooms); })) };
  });
  migCheck('dashboard render (mydlhhud copy seeded): its card reads "74 cols · 91 beams", no "87 beams" anywhere', function () {
    seedProjects([res.project]);
    var html = renderDashboard();
    return { cond: countOcc(html, '74 cols · 91 beams') === 2 && countOcc(html, '87 beams') === 0,
      extra: '91-count=' + countOcc(html, '74 cols · 91 beams') + ' 87-count=' + countOcc(html, '87 beams') };
  });
  migCheck('dashboard render (mydlhhud copy seeded): the 91 card is the stored mydlhhud copy (its data-project id precedes it)', function () {
    seedProjects([res.project]);
    var html = renderDashboard();
    return { cond: html.indexOf('data-project="p-mydlhhud-4a0ibk"') !== -1 &&
      html.indexOf('data-project="p-mydlhhud-4a0ibk"') < html.indexOf('74 cols · 91 beams') };
  });
})();

console.log('\n== D. the wiring — one dashboard load migrates EVERY matching copy, names every refusal ==');
(function () {
  var B_EGU = 'arch2struct.v1.projects.backup-p-mybfeh5v-eguj01';
  var B_MYD = 'arch2struct.v1.projects.backup-p-mydlhhud-4a0ibk';
  var B_REN = 'arch2struct.v1.projects.backup-p-renamed-7k2x9q';
  var B_HAND = 'arch2struct.v1.projects.backup-p-mydlhhud-hand-01';
  var B_CUR = 'arch2struct.v1.projects.backup-p-already-current-01';
  function renamedFixture() {
    var s = mydlhhudFixture();
    s.id = 'p-renamed-7k2x9q'; s.name = 'My flat block'; delete s.sourceExampleId;
    return s;
  }
  function handFixture() {
    var s = mydlhhudFixture();
    s.id = 'p-mydlhhud-hand-01';
    s.roomLabels = { '0': { '0': { type: 'Bedroom', custom: 'Guest Room', prev: { type: 'Unlabelled', name: 'Unlabelled' } } } };
    return s;
  }
  function currentFixture() {
    // An already-migrated copy, built WITHOUT the migration module
    // (so this fixture also exists on the pre-fix tree): a fresh
    // clone of the current example — rooms named, roomLabels
    // present, walls current, no C40 move — under its own id.
    var done = projectOf({});
    done.id = 'p-already-current-01';
    done.sourceExampleId = 'apartment-3storey';
    return done;
  }
  function nonFlagshipFixture() {
    var other = projectOf({});
    other.id = 'p-other-bungalow'; other.name = "Somebody else's bungalow";
    other.storeys = other.storeys.slice(0, 2);
    other.overrides = { movedColumns: { C40: { x: 15.75, y: 5.35 } } };
    return other;
  }
  // The fail-before for this part is the pre-fix run of this suite:
  // the old single-id wiring migrates the eguj01 copy only — the
  // mydlhhud and renamed copies stay at 0 named / C40 moved, no
  // backup keys for them, and the runner's return has no migrated
  // list naming them. Every check below fails there except the
  // eguj01 and non-flagship items (the old behaviour).
  var eguj = eguj01Fixture(), myd = mydlhhudFixture(), ren = renamedFixture();
  var hand = handFixture(), cur = currentFixture(), other = nonFlagshipFixture();
  seedProjects([eguj, myd, ren, hand, cur, other]);
  [B_EGU, B_MYD, B_REN, B_HAND, B_CUR].forEach(function (k) { delete _mem[k]; });
  var summary = null;
  try { summary = A2S.runFlagshipMigration(); } catch (e) { summary = null; }
  check('wiring: the runner returns a summary (migrated / alreadyCurrent / refused) — not a single-copy report',
    !!summary && Array.isArray(summary.migrated) && Array.isArray(summary.alreadyCurrent) && Array.isArray(summary.refused),
    'returned: ' + JSON.stringify(summary && Object.keys(summary || {})));
  check('wiring: the summary names ALL THREE migrated ids (eguj01 + mydlhhud + renamed)',
    !!summary && JSON.stringify((summary.migrated || []).slice().sort()) === '["p-mybfeh5v-eguj01","p-mydlhhud-4a0ibk","p-renamed-7k2x9q"]',
    'migrated=' + JSON.stringify(summary && summary.migrated));
  check('wiring: the summary names the already-current copy (not silently skipped)',
    !!summary && JSON.stringify(summary.alreadyCurrent || []) === '["p-already-current-01"]',
    'alreadyCurrent=' + JSON.stringify(summary && summary.alreadyCurrent));
  check('wiring: the summary names the refused copy AND its reason (hand label)',
    !!summary && (summary.refused || []).length === 1 && (summary.refused || [])[0] && summary.refused[0].id === 'p-mydlhhud-hand-01' &&
    (summary.refused[0].blocked || []).some(function (b) { return /hand label/.test(b); }),
    'refused=' + JSON.stringify(summary && summary.refused));
  check('wiring: the non-flagship copy is in NEITHER list (not a target at all)',
    !!summary && (summary.migrated || []).indexOf('p-other-bungalow') === -1 &&
    (summary.alreadyCurrent || []).indexOf('p-other-bungalow') === -1 &&
    (summary.refused || []).every(function (r) { return r.id !== 'p-other-bungalow'; }));
  // The dashboard load itself (which re-runs the runner — a no-op
  // now) renders the migrated store.
  var html = renderDashboard();
  var afterMyd = findStored('p-mydlhhud-4a0ibk');
  check('wiring: dashboard load migrates the mydlhhud copy in place (rooms named 10/14/14)',
    !!afterMyd && JSON.stringify(afterMyd.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]',
    afterMyd ? JSON.stringify(afterMyd.storeys.map(function (f) { return namedCount(f.rooms); })) : 'copy missing after load');
  check('wiring: dashboard load clears the mydlhhud C40 move (no movedColumns.C40 left)',
    !!afterMyd && !(afterMyd.overrides && afterMyd.overrides.movedColumns && afterMyd.overrides.movedColumns.C40),
    afterMyd ? JSON.stringify(afterMyd.overrides && afterMyd.overrides.movedColumns) : 'copy missing');
  check('wiring: the migrated mydlhhud copy in storage computes 91 beams',
    !!afterMyd && va.computeLayouts(afterMyd).reduce(function (s, l) { return s + l.beams.length; }, 0) === 91);
  var afterRen = findStored('p-renamed-7k2x9q');
  check('wiring: dashboard load migrates the RENAMED copy too (rooms named 10/14/14, C40 cleared)',
    !!afterRen && JSON.stringify(afterRen.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]' &&
    !(afterRen.overrides && afterRen.overrides.movedColumns && afterRen.overrides.movedColumns.C40) &&
    va.computeLayouts(afterRen).reduce(function (s, l) { return s + l.beams.length; }, 0) === 91);
  check('wiring: the renamed copy keeps its own name (migration preserves identity, only the data is refreshed)',
    !!afterRen && afterRen.name === 'My flat block');
  var afterEgu = findStored('p-mybfeh5v-eguj01');
  check('wiring: the eguj01 copy is migrated in the same load (rooms named 10/14/14, 91 beams)',
    !!afterEgu && JSON.stringify(afterEgu.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]' &&
    va.computeLayouts(afterEgu).reduce(function (s, l) { return s + l.beams.length; }, 0) === 91);
  var afterHand = findStored('p-mydlhhud-hand-01');
  check('wiring: the hand-labelled copy is NOT migrated (rooms still 0 named, C40 move intact)',
    !!afterHand && JSON.stringify(afterHand.storeys.map(function (f) { return namedCount(f.rooms); })) === '[0,0,0]' &&
    afterHand.overrides.movedColumns.C40.x === 15.75 && afterHand.overrides.movedColumns.C40.y === 5.35);
  var afterOther = findStored('p-other-bungalow');
  check('wiring: the non-flagship copy is untouched (2 storeys, C40 move intact, no backup)',
    !!afterOther && afterOther.storeys.length === 2 && afterOther.overrides.movedColumns.C40.x === 15.75);
  [B_EGU, B_MYD, B_REN].forEach(function (k) {
    check('wiring: backup key exists for ' + k.replace('arch2struct.v1.projects.backup-', ''),
      k in _mem, 'present: ' + (k in _mem));
  });
  check('wiring: the mydlhhud backup holds the PRE-migration copy (old rooms + C40 at (15.75, 5.35))',
    (function () {
      if (!(B_MYD in _mem)) return false;
      var b = null;
      try { b = JSON.parse(_mem[B_MYD]); } catch (e) { return false; }
      return b.id === 'p-mydlhhud-4a0ibk' &&
        JSON.stringify(b.storeys.map(function (f) { return namedCount(f.rooms); })) === '[0,0,0]' &&
        b.overrides && b.overrides.movedColumns && b.overrides.movedColumns.C40 &&
        b.overrides.movedColumns.C40.x === 15.75 && b.overrides.movedColumns.C40.y === 5.35;
    })(), 'backup key present: ' + (B_MYD in _mem));
  check('wiring: the renamed backup holds the PRE-migration copy under the RENAMED id',
    (function () {
      if (!(B_REN in _mem)) return false;
      var b = JSON.parse(_mem[B_REN]);
      return b.id === 'p-renamed-7k2x9q' && b.name === 'My flat block' &&
        JSON.stringify(b.storeys.map(function (f) { return namedCount(f.rooms); })) === '[0,0,0]';
    })());
  check('wiring: NO backup key for the refused hand-labelled copy or the already-current copy or the non-flagship copy',
    !(B_HAND in _mem) && !(B_CUR in _mem) && !('arch2struct.v1.projects.backup-p-other-bungalow' in _mem),
    'hand=' + (B_HAND in _mem) + ' current=' + (B_CUR in _mem));
  check('wiring: the migrated mydlhhud copy has exactly one migration audit entry',
    !!afterMyd && afterMyd.audit.filter(function (a) { return a.kind === 'model' && /Migrated/.test(a.text || ''); }).length === 1);
  // Second load: idempotent — backups untouched, no second audit entry.
  var backupsBefore = [B_EGU, B_MYD, B_REN].map(function (k) { return _mem[k]; });
  var auditBefore = afterMyd.audit.length;
  var html2 = renderDashboard();
  var afterMyd2 = findStored('p-mydlhhud-4a0ibk');
  check('wiring: second dashboard load is a no-op — all three backup keys byte-unchanged',
    (B_EGU in _mem) && (B_MYD in _mem) && (B_REN in _mem) &&
    [B_EGU, B_MYD, B_REN].every(function (k, i) { return _mem[k] === backupsBefore[i]; }));
  check('wiring: second dashboard load adds no second migration audit entry to the mydlhhud copy',
    !!afterMyd2 && afterMyd2.audit.length === auditBefore &&
    afterMyd2.audit.some(function (a) { return a.kind === 'model' && /Migrated/.test(a.text || ''); }));
  check('wiring: second load still renders every migrated card at 91 (5 cards: 4 user copies + the example)',
    countOcc(html2, '74 cols · 91 beams') === 5 && countOcc(html2, '87 beams') === 1,
    '91-count=' + countOcc(html2, '74 cols · 91 beams') + ' 87-count=' + countOcc(html2, '87 beams') + ' (the 87 is the refused hand-labelled copy, still unmigrated by design)');
  // Single-copy card check: the mydlhhud card on its own.
  seedProjects([mig.migrate(mydlhhudFixture(), flagship, {}).project]);
  var htmlSingle = renderDashboard();
  check('wiring: single mydlhhud copy seeded migrated renders "74 cols · 91 beams" twice (card + example), no "87 beams"',
    countOcc(htmlSingle, '74 cols · 91 beams') === 2 && countOcc(htmlSingle, '87 beams') === 0,
    '91-count=' + countOcc(htmlSingle, '74 cols · 91 beams') + ' 87-count=' + countOcc(htmlSingle, '87 beams'));
})();

console.log('\n== E. the deep-link — migration runs on ANY app route, for the mydlhhud copy too ==');
/* Same harness limit as w2-full section F: the DOM stub has no plan
 * canvas — the Editor/Frame handlers throw inside render() and
 * route() catches the throw into its error box. The suite proves
 * the migration ran BEFORE the handler by snapshotting the stored
 * copy at handler ENTRY — not by reading rendered Editor pixels. */
(function () {
  var BACKUP_KEY = 'arch2struct.v1.projects.backup-p-mydlhhud-4a0ibk';
  var EDITOR_HASH = '#/app/project/p-mydlhhud-4a0ibk/editor';
  function routeTo(hash) {
    globalThis.window.location.hash = hash;
    A2S.navigate(hash);
  }
  function snapshotOf(p) {
    return {
      named: p.storeys.map(function (f) { return namedCount(f.rooms); }),
      beams: va.computeLayouts(p).reduce(function (s, l) { return s + l.beams.length; }, 0),
      c40moved: !!(p.overrides && p.overrides.movedColumns && p.overrides.movedColumns.C40)
    };
  }
  var origEditor = A2S.routes['app/project/:id/editor'];
  var editorInvoked = false, editorSnapshot = null;
  A2S.routes['app/project/:id/editor'] = function (rootEl, ctx) {
    editorInvoked = true;
    editorSnapshot = snapshotOf(findStored('p-mydlhhud-4a0ibk'));
    return origEditor(rootEl, ctx);
  };
  seedProjects([mydlhhudFixture()]);
  delete _mem[BACKUP_KEY];
  editorInvoked = false; editorSnapshot = null;
  routeTo(EDITOR_HASH);
  check('deep-link: routing to the mydlhhud Editor deep-link invokes the Editor handler',
    editorInvoked === true);
  check('deep-link: at Editor-handler entry the mydlhhud copy is ALREADY migrated (rooms named 10/14/14)',
    !!editorSnapshot && JSON.stringify(editorSnapshot.named) === '[10,14,14]',
    editorSnapshot ? JSON.stringify(editorSnapshot.named) : 'handler never ran');
  check('deep-link: at Editor-handler entry the mydlhhud copy already computes 91 beams (not 87)',
    !!editorSnapshot && editorSnapshot.beams === 91,
    editorSnapshot ? 'beams=' + editorSnapshot.beams : 'handler never ran');
  check('deep-link: at Editor-handler entry the mydlhhud C40 move is already cleared',
    !!editorSnapshot && editorSnapshot.c40moved === false);
  A2S.routes['app/project/:id/editor'] = origEditor;
  var afterDeep = findStored('p-mydlhhud-4a0ibk');
  check('deep-link: after the Editor deep-link the stored mydlhhud copy is migrated (rooms named 10/14/14)',
    !!afterDeep && JSON.stringify(afterDeep.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]');
  check('deep-link: the deep-link migration wrote the mydlhhud pre-migration backup (old rooms + C40 at (15.75, 5.35))',
    (function () {
      if (!(BACKUP_KEY in _mem)) return false;
      var b = JSON.parse(_mem[BACKUP_KEY]);
      return b.id === 'p-mydlhhud-4a0ibk' &&
        JSON.stringify(b.storeys.map(function (f) { return namedCount(f.rooms); })) === '[0,0,0]' &&
        b.overrides && b.overrides.movedColumns && b.overrides.movedColumns.C40 &&
        b.overrides.movedColumns.C40.x === 15.75 && b.overrides.movedColumns.C40.y === 5.35;
    })(), 'backup key present: ' + (BACKUP_KEY in _mem));
  var backupBefore = _mem[BACKUP_KEY];
  var auditBefore = afterDeep.audit.length;
  routeTo(EDITOR_HASH);
  var afterDeep2 = findStored('p-mydlhhud-4a0ibk');
  check('deep-link: second Editor deep-link is a no-op — backup bytes unchanged (alreadyCurrent guard)',
    (BACKUP_KEY in _mem) && _mem[BACKUP_KEY] === backupBefore);
  check('deep-link: second Editor deep-link adds no second migration audit entry',
    !!afterDeep2 && afterDeep2.audit.length === auditBefore &&
    afterDeep2.audit.some(function (a) { return a.kind === 'model' && /Migrated/.test(a.text || ''); }));
  // A Frame deep-link migrates too — not only the Editor.
  seedProjects([mydlhhudFixture()]);
  delete _mem[BACKUP_KEY];
  routeTo('#/app/project/p-mydlhhud-4a0ibk/frame');
  var afterFrame = findStored('p-mydlhhud-4a0ibk');
  check('deep-link: a Frame deep-link also migrates the mydlhhud copy before its handler (rooms named 10/14/14, 91 beams)',
    !!afterFrame && JSON.stringify(afterFrame.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]' &&
    va.computeLayouts(afterFrame).reduce(function (s, l) { return s + l.beams.length; }, 0) === 91,
    afterFrame ? JSON.stringify(afterFrame.storeys.map(function (f) { return namedCount(f.rooms); })) : 'copy missing');
  check('deep-link: the Frame deep-link wrote the mydlhhud pre-migration backup',
    BACKUP_KEY in _mem);
})();

console.log('\n== F. code-path pins (source text) ==');
check('code path: the full migration module does NOT gate on a stored id (no stored.id !== STORED_FLAGSHIP_ID)',
  (function () {
    var s = '';
    try { s = src('js/migrate-flagship-full.js'); } catch (e) { return false; }
    var code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/[^\n]*/g, '$1');
    return code.indexOf('stored.id !== STORED_FLAGSHIP_ID') === -1;
  })());
check('code path: the module finds targets at run time — findTargets(projects, example) exists',
  /function findTargets\(projects, example\)/.test(src('js/migrate-flagship-full.js')));
check('code path: the wiring lists every stored project and runs findTargets over it (not getProject by one id)',
  (function () {
    var w = src('js/views-app.js');
    return /mig\.findTargets\(list, ex\)/.test(w) && /store\.listProjects\(\)/.test(w) &&
      w.indexOf('store.getProject(mig.STORED_FLAGSHIP_ID)') === -1;
  })());
check('code path: the wiring backs up per migrated id — backupKeyFor(stored.id), written only when absent',
  /mig\.backupKeyFor\(stored\.id\)/.test(src('js/views-app.js')) && /getItem\(bkey\) === null/.test(src('js/views-app.js')));
check('code path: the wiring runs dryRun before migrate and saves only when changed',
  /dryRun\(stored, ex\)/.test(src('js/views-app.js')) && /res\.changed/.test(src('js/views-app.js')) && /store\.saveProject\(res\.project\)/.test(src('js/views-app.js')));
check('code path: the wiring returns a summary naming migrated / alreadyCurrent / refused ids',
  /summary = \{ migrated: \[\], alreadyCurrent: \[\], refused: \[\] \}/.test(src('js/views-app.js')) &&
  /summary\.refused\.push\(\{ id: stored\.id, blocked:/.test(src('js/views-app.js')));
check('code path: the full migration module is pure — no localStorage, no DOM, no network in its CODE (comments stripped first)',
  (function () {
    var s = '';
    try { s = src('js/migrate-flagship-full.js'); } catch (e) { return false; }
    var code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/[^\n]*/g, '$1');
    return code.indexOf('localStorage') === -1 && code.indexOf('document.') === -1 && code.indexOf('fetch(') === -1 && code.indexOf('XMLHttpRequest') === -1;
  })());
check('code path: the dashboard route still calls migrateFlagshipStoredCopy() next to migrateStaleExampleNames()',
  /try \{ migrateStaleExampleNames\(\); migrateFlagshipStoredCopy\(\); projects = storeAPI\(\)\.listProjects\(\)/.test(src('js/views-app.js')));
check('code path: the runner is still exposed as A2S.runFlagshipMigration for the route dispatcher',
  /A2S\.runFlagshipMigration = migrateFlagshipStoredCopy;/.test(src('js/views-app.js')));

console.log('\n== G. regression — the original eguj01 copy still migrates (w2-full proves it in full) ==');
migCheck('regression: migrate() on the eguj01 fixture still gives 91 beams + C40 home', function () {
  var res = mig.migrate(eguj01Fixture(), flagship, {});
  var lays = va.computeLayouts(res.project);
  return { cond: res.changed === true && lays.reduce(function (s, l) { return s + l.beams.length; }, 0) === 91 &&
    [1, 2].every(function (fi) { var c = colAt(lays, fi, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05; }) };
});
migCheck('regression: dashboard render with the eguj01 copy seeded still reads "74 cols · 91 beams", no "87 beams"', function () {
  var res = mig.migrate(eguj01Fixture(), flagship, {});
  seedProjects([res.project]);
  var html = renderDashboard();
  return { cond: countOcc(html, '74 cols · 91 beams') === 2 && countOcc(html, '87 beams') === 0,
    extra: '91-count=' + countOcc(html, '74 cols · 91 beams') + ' 87-count=' + countOcc(html, '87 beams') };
});

console.log('\nW2-R3: ' + passes + ' passed, ' + failures + ' failed');
if (failures) { console.log('FAILED (' + failures + ' check(s))'); process.exit(1); }
