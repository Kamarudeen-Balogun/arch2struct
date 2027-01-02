#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w2-full.cjs
 *
 * Follow-up round, Worker 2 (FULL migration of the stored flagship
 * copy, 1 Jan 2027): the owner approved the full migration
 * (1 Jan 2027 ~21:55 WAT — "do the migration"). The prepared
 * rooms-only migration (js/migrate-flagship-rooms.js, proved by
 * test/verify-fix-round2-w2.cjs) fixes the Editor rooms (E1) but
 * leaves the moved-C40 override in place, so the dashboard owner
 * card would still read 87 beams (A11/M7, proved by
 * test/verify-fix-round2-w10.cjs section E) and the grid would
 * still read A–K / 1–5 (F3). This suite proves the FULL migration
 * (js/migrate-flagship-full.js, inert until wired, pure functions):
 *
 *   (a) rooms + roomLabels refreshed from the live example (E1);
 *   (b) walls refreshed from the live example — columns and grid
 *       are engine-derived from walls + overrides (storeys carry
 *       no columns/grid fields), so the refresh restores them;
 *   (c) the movedColumns override for C40 ONLY is cleared,
 *       restoring C40 to (20.7, 11.05) — C40 itself is NEVER
 *       deleted (it is a real continuing column; deleting it
 *       would drop the example to 72 columns).
 *
 * What it proves:
 *  (A) THE DEFECT, through the real engine (no migration module
 *      needed — these checks pass on the pre-fix code too, and
 *      are the fail-before baseline): the stored fixture (old
 *      rooms + moved C40, id p-mybfeh5v-eguj01) computes 27/30/30
 *      = 87 beams, C40 at (23.15, -3.5) on both upper floors,
 *      11 x-lines / 5 y-lines (A–K / 1–5) on the upper floors,
 *      every room Unlabelled, no roomLabels — while its walls
 *      are byte-identical to the example's (27/37/37), so the
 *      override, not the walls, is the cause.
 *  (B) THE MODULE (dryRun + migrate): recognises the copy,
 *      reports the full diff, refuses hand labels / per-room load
 *      overrides / non-flagship copies / wrong examples, refreshes
 *      rooms + roomLabels + walls, clears ONLY the C40 move
 *      (any OTHER movedColumns entry survives), preserves id /
 *      name / prefs / analysis / transfer / checker / audit +
 *      one 'model' audit entry, never mutates its input, and
 *      no-ops on an already-migrated copy.
 *  (C) AFTER-MIGRATION VERIFICATION through the real app paths:
 *      computeLayouts on the migrated copy gives 27/32/32 = 91
 *      beams, 22/26/26 = 74 columns, C40 at (20.7, 11.05) on
 *      both upper floors, no column at (23.15, -3.5), 10 x-lines
 *      / 4 y-lines (A–J / 1–4) on the upper floors, the 4 lost
 *      beams back; the dashboard owner card reads
 *      "74 cols · 91 beams"; the Editor room data shows names
 *      (10 / 14 / 14 named, only the 6/8 drawing-silent rooms
 *      Unlabelled).
 *  (D) THE WIRING, end to end in the harness: seeding localStorage
 *      with the stored fixture and rendering the dashboard route
 *      migrates the copy IN PLACE, writes the pre-migration
 *      backup under arch2struct.v1.projects.backup-p-mybfeh5v-
 *      eguj01 (once — a second load never overwrites it), and
 *      the rendered owner card reads 91. A second dashboard load
 *      is a no-op. With no stored flagship copy, or a non-
 *      flagship copy, or a blocked (hand-label) copy, the load
 *      changes nothing and never throws.
 *  (E) CODE-PATH PINS (source text): the script tag in index.html
 *      sits BEFORE js/views-app.js; the dashboard route calls
 *      migrateFlagshipStoredCopy() next to migrateStaleExampleNames()
 *      inside try/catch; the module is pure (no localStorage, no
 *      DOM, no network).
 *  (F) THE DEEP-LINK FIX (Worker 2b): the migration runs on ANY
 *      app route, not only the dashboard load — the runner is
 *      exposed as A2S.runFlagshipMigration and called from the
 *      central dispatcher (js/app.js route()), guarded to app
 *      routes and try/catch-wrapped, before the handler renders;
 *      the Editor deep-link migrates before the handler reads
 *      the project (snapshot at handler entry), a second
 *      deep-link is a no-op, a public route does not migrate, a
 *      throwing migration never breaks the route, and the
 *      dashboard still composes after a deep-link.
 *
 * FAIL-BEFORE: on the pre-fix tree (remote HEAD 159d7d8b) Part A
 * passes (it describes the defect) and Parts B–E fail — the module
 * does not exist, the wiring does not exist, the card still reads
 * 87. After the fix every check passes.
 * FAIL-BEFORE (Worker 2b): the new Part F run against the
 * Worker-2 tree (dashboard-only wiring) gives 83 passed / 15
 * failed — every failure a deep-link item (exposure + dispatcher
 * call + runtime exposure absent; the Editor-handler snapshot
 * still 0 named / 87 beams / C40 moved; no backup; second-link
 * no-op checks fail for want of a first migration; the throwing
 * runner is never attempted; the Frame deep-link does not
 * migrate). F3 (script order), F8 (public route), F10/F12
 * (dashboard composition) pass pre-fix by design — see the
 * in-section notes. After the fix every check passes (98/0).
 *
 * Harness limits (stated, not claimed): the DOM stub has no layout
 * engine — dashboard renders are HTML strings, not a real browser;
 * the owner's ACTUAL stored copy lives in his browser's
 * localStorage and cannot be read from here, so Parts A–D use a
 * fixture rebuilt from the code's own clone/override behaviour +
 * the live-observed counts, grid and positions (all reproduced
 * exactly); the migration itself runs in HIS browser on next site
 * load — a push delivers code + wiring only. The live-browser
 * re-check (desktop AND true 390px) must still confirm the Editor
 * rooms, the card reading 91 and the stray column gone. Stairs are
 * deliberately NOT refreshed by this migration (scope: rooms +
 * walls + C40 override) — a stairs difference is reported as a
 * warning and left as stored; see Part B.
 *
 * NOTE (2 Jan 2027, fix round 3, Worker 2 — GENERAL
 * MIGRATION): this suite's scope was the ONE stored copy
 * p-mybfeh5v-eguj01. The 2 Jan ~00:49 live re-check proved that
 * copy does not exist in Chief's browser — the copy he uses is
 * p-mydlhhud-4a0ibk, never migrated by the single-id wiring.
 * js/migrate-flagship-full.js + the wiring now scope by MATCH
 * (findTargets), and test/verify-fix-round3-w2.cjs proves the
 * mydlhhud copy migrates. This suite still proves the eguj01
 * copy end to end; its one defect-encoding pin (section E, the
 * stored-id refusal) was updated with a dated note — see there.
 *
 * How to run: node test/verify-fix-round2-w2-full.cjs
 * (run from ~/workspace/arch2struct/mvp.)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

/* Minimal DOM stub (probe pattern, as verify-fix-round2-w10.cjs:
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
  // classList: the router (js/app.js updateShell) toggles classes
  // on document.body — a Set-backed stub is enough.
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
const prefs = data.defaultPrefs();

/* The full-migration module: guarded require so the suite still
 * RUNS (and fails discriminatingly) on the pre-fix tree, where the
 * file does not exist yet. */
var mig = null, migLoadError = null;
try { mig = require(path.join(ROOT, 'js', 'migrate-flagship-full.js')); }
catch (e) { migLoadError = e.message; }

/* The router (js/app.js) — loaded AFTER views-app.js, the same
 * order as index.html (views-app.js line 95, app.js line 96).
 * boot() runs immediately (document.readyState is not 'loading'
 * in this stub) and routes the initial hash '' to the missing
 * public-module error box — harmless: storage is empty at this
 * point and no app route runs. Section F drives route() through
 * A2S.navigate() from here on. */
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
  p.id = 'p-w2full-test'; p.name = flagship.name;
  p.prefs = data.defaultPrefs();
  p.overrides = overrides || {};
  return p;
}
/* The stored copy as it stands on the owner's browser, rebuilt
 * from the code's override behaviour + the live-observed figures
 * (Worker 10 proved the moved C40 the same way; Worker 2 proved
 * the old rooms the same way): the flagship as opened 31 Dec
 * (old rooms, all Unlabelled, no roomLabels) + the moved C40. */
function storedFixture() {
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
function renderDashboard() {
  var rootEl = makeEl('div');
  A2S.routes['app'](rootEl, {});
  return rootEl.innerHTML;
}
function countOcc(html, text) { return html.split(text).length - 1; }

console.log('\n== A. the defect, through the real engine (no migration module needed) ==');
(function () {
  var stored = storedFixture();
  var lays = va.computeLayouts(stored);
  eq('stored fixture: beam counts 27/30/30', lays.map(function (l) { return l.beams.length; }), [27, 30, 30]);
  eq('stored fixture: total beams 87 (the live owner card)', lays.reduce(function (s, l) { return s + l.beams.length; }, 0), 87);
  eq('stored fixture: column counts 22/26/26 = 74', lays.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('stored fixture: C40 First floor at (23.15, -3.5)', (function () { var c = colAt(lays, 1, 'C40'); return c && [c.x, c.y]; })(), [23.15, -3.5]);
  eq('stored fixture: C40 Second floor at (23.15, -3.5)', (function () { var c = colAt(lays, 2, 'C40'); return c && [c.x, c.y]; })(), [23.15, -3.5]);
  eq('stored fixture: C40 is NOT at its real (20.7, 11.05) on either upper floor',
    [1, 2].map(function (fi) { var c = colAt(lays, fi, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05; }), [false, false]);
  [1, 2].forEach(function (fi) {
    var g = gridLines(lays, fi);
    eq('stored fixture: floor ' + fi + ' has 11 x-lines (A–K)', g.x.length, 11);
    eq('stored fixture: floor ' + fi + ' x-lines include the stray 23.15', g.x.indexOf(23.15) !== -1, true);
    eq('stored fixture: floor ' + fi + ' has 5 y-lines (rows 1–5)', g.y.length, 5);
    eq('stored fixture: floor ' + fi + ' y-lines include the stray -3.5', g.y.indexOf(-3.5) !== -1, true);
  });
  eq('stored fixture: every room Unlabelled on all floors',
    stored.storeys.map(function (f) { return namedCount(f.rooms); }), [0, 0, 0]);
  check('stored fixture: no roomLabels table', !stored.roomLabels || Object.keys(stored.roomLabels).length === 0);
  eq('stored fixture: walls byte-identical to the example (27/37/37) — the override, not the walls, causes 87',
    stored.storeys.map(function (f, i) { return JSON.stringify(f.walls) === JSON.stringify(flagship.storeys[i].walls); }), [true, true, true]);
  var clean = va.computeLayouts(projectOf({}));
  eq('control: clean copy computes 91 beams', clean.reduce(function (s, l) { return s + l.beams.length; }, 0), 91);
  eq('control: clean copy upper floors have 10 x-lines (A–J) / 4 y-lines (1–4)',
    [1, 2].map(function (fi) { var g = gridLines(clean, fi); return g.x.length + '/' + g.y.length; }), ['10/4', '10/4']);
})();

console.log('\n== B. the full migration module — dryRun + migrate ==');
migCheck('module exposes FLAGSHIP_EXAMPLE_ID + STORED_FLAGSHIP_ID + backupKeyFor', function () {
  return { cond: mig.FLAGSHIP_EXAMPLE_ID === 'apartment-3storey' && mig.STORED_FLAGSHIP_ID === 'p-mybfeh5v-eguj01' && typeof mig.backupKeyFor === 'function' &&
    mig.backupKeyFor('p-mybfeh5v-eguj01') === 'arch2struct.v1.projects.backup-p-mybfeh5v-eguj01', extra: 'backup key: ' + (mig.backupKeyFor && mig.backupKeyFor('p-mybfeh5v-eguj01')) };
});
migCheck('dryRun recognises the stored copy (id + sourceExampleId)', function () {
  var dry = mig.dryRun(storedFixture(), flagship);
  return { cond: dry.isFlagshipCopy === true && dry.storedId === 'p-mybfeh5v-eguj01', extra: JSON.stringify(dry.blocked) };
});
migCheck('dryRun on the stored fixture has NO blockers', function () {
  var dry = mig.dryRun(storedFixture(), flagship);
  return { cond: dry.blocked.length === 0, extra: JSON.stringify(dry.blocked) };
});
migCheck('dryRun reports rooms 0 named before / 10, 14, 14 named after', function () {
  var dry = mig.dryRun(storedFixture(), flagship);
  return { cond: JSON.stringify(dry.perFloor.map(function (f) { return [f.namedBefore, f.namedAfter]; })) === '[[0,10],[0,14],[0,14]]', extra: JSON.stringify(dry.perFloor.map(function (f) { return [f.namedBefore, f.namedAfter]; })) };
});
migCheck('dryRun reports the C40 move and no other moved columns', function () {
  var dry = mig.dryRun(storedFixture(), flagship);
  return { cond: dry.c40Moved === true && JSON.stringify(dry.c40Position) === '[23.15,-3.5]' && Object.keys(dry.otherMovedColumns || {}).length === 0,
    extra: 'c40Moved=' + dry.c40Moved + ' others=' + JSON.stringify(dry.otherMovedColumns) };
});
migCheck('dryRun reports walls identical in this fixture (refresh is a no-op here)', function () {
  var dry = mig.dryRun(storedFixture(), flagship);
  return { cond: dry.wallsDiffer === false && dry.perFloor.every(function (f) { return f.wallsChanged === false; }) };
});
migCheck('dryRun does NOT claim a rooms-only limit — no "does NOT fix beam counts" warning', function () {
  var dry = mig.dryRun(storedFixture(), flagship);
  return { cond: !dry.warnings.some(function (w) { return /does NOT fix beam counts/.test(w); }), extra: JSON.stringify(dry.warnings) };
});
migCheck('dryRun recognises the copy by the legacy name+fingerprint path (no sourceExampleId)', function () {
  var s = storedFixture(); delete s.sourceExampleId;
  return { cond: mig.dryRun(s, flagship).isFlagshipCopy === true };
});
(function () {
  var stored = storedFixture();
  var before = JSON.stringify(stored);
  var res = null;
  migCheck('migrate() changes the stored copy', function () { res = mig.migrate(stored, flagship, {}); return { cond: res.changed === true && !!res.project }; });
  migCheck('migrate() keeps the stored copy id, name, status', function () {
    return { cond: res.project.id === 'p-mybfeh5v-eguj01' && res.project.name === stored.name && res.project.status === stored.status };
  });
  migCheck('migrate() rooms deep-equal the example rooms on all floors', function () {
    return { cond: JSON.stringify(res.project.storeys.map(function (s) { return s.rooms; })) === JSON.stringify(flagship.storeys.map(function (s) { return s.rooms; })) };
  });
  migCheck('migrate() roomLabels deep-equal the example roomLabels', function () {
    return { cond: JSON.stringify(res.project.roomLabels) === JSON.stringify(flagship.roomLabels) };
  });
  migCheck('migrate() walls deep-equal the example walls on all floors', function () {
    return { cond: JSON.stringify(res.project.storeys.map(function (s) { return s.walls; })) === JSON.stringify(flagship.storeys.map(function (s) { return s.walls; })) };
  });
  migCheck('migrate() clears ONLY the C40 move — movedColumns key is gone (it held nothing else)', function () {
    var mc = res.project.overrides && res.project.overrides.movedColumns;
    return { cond: mc === undefined || Object.keys(mc).length === 0, extra: JSON.stringify(mc) };
  });
  migCheck('migrate() preserves prefs, analysis, transfer/checker decisions', function () {
    return { cond: JSON.stringify(res.project.prefs) === JSON.stringify(stored.prefs) &&
      JSON.stringify(res.project.analysis) === JSON.stringify(stored.analysis) };
  });
  migCheck('migrate() appends exactly one audit entry, kind model, naming rooms + walls + C40', function () {
    var a = res.project.audit;
    var last = a[a.length - 1];
    return { cond: a.length === stored.audit.length + 1 && last.kind === 'model' &&
      /rooms/.test(last.text) && /wall/.test(last.text) && /C40/.test(last.text) && /20\.7, 11\.05/.test(last.text),
      extra: 'text: ' + (last && last.text) };
  });
  migCheck('migrate() does NOT mutate its input — the stored fixture still has old rooms + the C40 move', function () {
    return { cond: JSON.stringify(stored) === before, extra: 'input changed by migrate()' };
  });
  migCheck('migrate() on the migrated copy is a no-op (alreadyCurrent)', function () {
    var res2 = mig.migrate(res.project, flagship, {});
    return { cond: res2.changed === false && res2.report.alreadyCurrent === true };
  });
  migCheck('migrate() does NOT delete C40 — the migrated copy still has 74 columns incl. C40 on both upper floors', function () {
    var lays = va.computeLayouts(res.project);
    return { cond: lays.reduce(function (s, l) { return s + l.columns.length; }, 0) === 74 &&
      [1, 2].every(function (fi) { var c = colAt(lays, fi, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05; }) };
  });
})();
migCheck('migrate() preserves OTHER movedColumns entries (C30 stays, C40 goes)', function () {
  var s = storedFixture();
  s.overrides.movedColumns.C30 = { x: 1, y: 2 };
  var res = mig.migrate(s, flagship, {});
  var mc = res.project.overrides && res.project.overrides.movedColumns;
  return { cond: res.changed === true && mc && JSON.stringify(mc) === JSON.stringify({ C30: { x: 1, y: 2 } }), extra: JSON.stringify(mc) };
});
migCheck('migrate() refreshes walls that drifted (ground truncated to 20 → back to 27)', function () {
  var s = storedFixture();
  s.storeys[0].walls = s.storeys[0].walls.slice(0, 20);
  var dry = mig.dryRun(s, flagship);
  var res = mig.migrate(s, flagship, {});
  return { cond: dry.wallsDiffer === true && dry.blocked.length === 0 && res.changed === true &&
    res.project.storeys[0].walls.length === 27 &&
    JSON.stringify(res.project.storeys[0].walls) === JSON.stringify(flagship.storeys[0].walls),
    extra: 'wallsDiffer=' + dry.wallsDiffer + ' blocked=' + JSON.stringify(dry.blocked) };
});
migCheck('migrate() leaves stairs exactly as stored (scope: rooms + walls + C40, not stairs)', function () {
  var s = storedFixture();
  s.storeys[0].stairs = [];
  var dry = mig.dryRun(s, flagship);
  var res = mig.migrate(s, flagship, {});
  return { cond: dry.stairsDiffer === true && dry.warnings.some(function (w) { return /stairs/.test(w); }) &&
    res.changed === true && res.project.storeys[0].stairs.length === 0,
    extra: 'warnings=' + JSON.stringify(dry.warnings) };
});
migCheck('dryRun REFUSES a non-flagship project (wrong id)', function () {
  var other = projectOf({}); other.id = 'p-other-123456'; other.name = "Somebody else's bungalow";
  other.storeys[0].walls = other.storeys[0].walls.slice(0, 5);
  var dry = mig.dryRun(other, flagship);
  return { cond: dry.isFlagshipCopy === false && dry.blocked.length > 0 && mig.migrate(other, flagship, {}).changed === false,
    extra: JSON.stringify(dry.blocked) };
});
migCheck('migrate() REFUSES a non-flagship example', function () {
  return { cond: mig.migrate(storedFixture(), { id: 'bungalow', storeys: [] }, {}).changed === false };
});
migCheck('migrate() REFUSES when a hand label would be lost (default)', function () {
  var hand = storedFixture();
  hand.roomLabels = { '0': { '0': { type: 'Bedroom', custom: 'Guest Room', prev: { type: 'Unlabelled', name: 'Unlabelled' } } } };
  var dry = mig.dryRun(hand, flagship);
  return { cond: dry.handLabels.length === 1 && dry.handLabels[0].shown === 'Guest Room' &&
    dry.blocked.length > 0 && mig.migrate(hand, flagship, {}).changed === false, extra: JSON.stringify(dry.blocked) };
});
migCheck('migrate() with allowHandLabelLoss proceeds and records the loss in the audit', function () {
  var hand = storedFixture();
  hand.roomLabels = { '0': { '0': { type: 'Bedroom', custom: 'Guest Room', prev: { type: 'Unlabelled', name: 'Unlabelled' } } } };
  var res = mig.migrate(hand, flagship, { allowHandLabelLoss: true });
  return { cond: res.changed === true && /hand label/.test(res.project.audit[res.project.audit.length - 1].text) };
});
migCheck('migrate() REFUSES when a per-room load override would misalign (default)', function () {
  var ru = storedFixture();
  ru.analysis.settings.roomUses = { '0': { '3': 'dwelling' } };
  var dry = mig.dryRun(ru, flagship);
  return { cond: dry.roomUseOverrides.length === 1 && dry.blocked.length > 0 && mig.migrate(ru, flagship, {}).changed === false,
    extra: JSON.stringify(dry.blocked) };
});
migCheck('migrate() with dropRoomUseOverrides proceeds and drops the overrides', function () {
  var ru = storedFixture();
  ru.analysis.settings.roomUses = { '0': { '3': 'dwelling' } };
  var res = mig.migrate(ru, flagship, { dropRoomUseOverrides: true });
  return { cond: res.changed === true && res.project.analysis.settings.roomUses === undefined };
});

console.log('\n== C. after-migration verification through the real app paths ==');
(function () {
  var res = null;
  migCheck('migrated copy computes 27/32/32 = 91 beams through computeLayouts', function () {
    res = mig.migrate(storedFixture(), flagship, {});
    var lays = va.computeLayouts(res.project);
    return { cond: JSON.stringify(lays.map(function (l) { return l.beams.length; })) === '[27,32,32]' &&
      lays.reduce(function (s, l) { return s + l.beams.length; }, 0) === 91,
      extra: JSON.stringify(lays.map(function (l) { return l.beams.length; })) };
  });
  migCheck('migrated copy: C40 back at (20.7, 11.05) on both upper floors, no column at (23.15, -3.5)', function () {
    var lays = va.computeLayouts(res.project);
    var stray = [];
    lays.forEach(function (lay) { (lay.columns || []).forEach(function (c) { if (c.x === 23.15 && c.y === -3.5) stray.push(c.id); }); });
    return { cond: [1, 2].every(function (fi) { var c = colAt(lays, fi, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05; }) && stray.length === 0,
      extra: 'stray at (23.15,-3.5): ' + JSON.stringify(stray) };
  });
  migCheck('migrated copy: upper floors back to 10 x-lines (A–J) / 4 y-lines (1–4)', function () {
    var lays = va.computeLayouts(res.project);
    return { cond: [1, 2].every(function (fi) { var g = gridLines(lays, fi); return g.x.length === 10 && g.y.length === 4 && g.x.indexOf(23.15) === -1 && g.y.indexOf(-3.5) === -1; }) };
  });
  migCheck('migrated copy: the 4 beams incident to C40 are back on each upper floor', function () {
    var lays = va.computeLayouts(res.project);
    var want = ['17.5,11.05,20.7,11.05', '20.7,11.05,20.7,15.75', '20.7,11.05,24.55,11.05', '20.7,5.7,20.7,11.05'].sort();
    return { cond: [1, 2].every(function (fi) {
      var geo = lays[fi].beams.map(function (b) { return [b.x1, b.y1, b.x2, b.y2].join(','); });
      return want.every(function (w) { return geo.indexOf(w) !== -1; });
    }) };
  });
  migCheck('migrated copy: Editor room data shows names — 10 / 14 / 14 named, only the drawing-silent rooms Unlabelled', function () {
    return { cond: JSON.stringify(res.project.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]' &&
      JSON.stringify(res.project.storeys.map(function (f) { return f.rooms.filter(function (r) { return !r.name || r.name === 'Unlabelled'; }).length; })) === '[6,8,8]',
      extra: JSON.stringify(res.project.storeys.map(function (f) { return namedCount(f.rooms); })) };
  });
  migCheck('dashboard render (migrated copy seeded): owner card reads "74 cols · 91 beams", no "87 beams" anywhere', function () {
    seedProjects([res.project]);
    var html = renderDashboard();
    return { cond: countOcc(html, '74 cols · 91 beams') === 2 && countOcc(html, '87 beams') === 0,
      extra: '91-count=' + countOcc(html, '74 cols · 91 beams') + ' 87-count=' + countOcc(html, '87 beams') };
  });
  migCheck('dashboard render (migrated copy seeded): the 91 card is the stored copy (its data-project id precedes it)', function () {
    seedProjects([res.project]);
    var html = renderDashboard();
    return { cond: html.indexOf('data-project="p-mybfeh5v-eguj01"') !== -1 &&
      html.indexOf('data-project="p-mybfeh5v-eguj01"') < html.indexOf('74 cols · 91 beams') };
  });
})();

console.log('\n== D. the wiring — dashboard load migrates in place, once, with a backup ==');
(function () {
  var BACKUP_KEY = 'arch2struct.v1.projects.backup-p-mybfeh5v-eguj01';
  function storedAfterLoad() {
    var list = readProjects();
    for (var i = 0; i < list.length; i++) if (list[i].id === 'p-mybfeh5v-eguj01') return list[i];
    return null;
  }
  // The fail-before for this part is the pre-fix run of this suite
  // (remote HEAD 159d7d8b): with no wiring, the load leaves the copy
  // at 87 beams and writes no backup — every check below fails there.
  // The real wiring run: seed fresh, render once, read storage back.
  seedProjects([storedFixture()]);
  delete _mem[BACKUP_KEY];
  var html = renderDashboard();
  var after = storedAfterLoad();
  check('wiring: dashboard load migrates the stored copy (rooms named 10/14/14)',
    !!after && JSON.stringify(after.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]',
    after ? JSON.stringify(after.storeys.map(function (f) { return namedCount(f.rooms); })) : 'copy missing after load');
  check('wiring: dashboard load clears the C40 move (no movedColumns.C40 left)',
    !!after && !(after.overrides && after.overrides.movedColumns && after.overrides.movedColumns.C40),
    after ? JSON.stringify(after.overrides && after.overrides.movedColumns) : 'copy missing');
  check('wiring: the migrated copy in storage computes 91 beams',
    !!after && va.computeLayouts(after).reduce(function (s, l) { return s + l.beams.length; }, 0) === 91);
  check('wiring: the rendered owner card now reads "74 cols · 91 beams", no "87 beams"',
    countOcc(html, '74 cols · 91 beams') === 2 && countOcc(html, '87 beams') === 0,
    '91-count=' + countOcc(html, '74 cols · 91 beams') + ' 87-count=' + countOcc(html, '87 beams'));
  check('wiring: backup key exists with the PRE-migration copy (old rooms + C40 move)',
    (function () {
      if (!(BACKUP_KEY in _mem)) return false;
      var b = null;
      try { b = JSON.parse(_mem[BACKUP_KEY]); } catch (e) { return false; }
      return b.id === 'p-mybfeh5v-eguj01' &&
        JSON.stringify(b.storeys.map(function (f) { return namedCount(f.rooms); })) === '[0,0,0]' &&
        b.overrides && b.overrides.movedColumns && b.overrides.movedColumns.C40 &&
        b.overrides.movedColumns.C40.x === 23.15 && b.overrides.movedColumns.C40.y === -3.5;
    })(), 'backup key present: ' + (BACKUP_KEY in _mem));
  check('wiring: backup carries exactly the original audit (no migration entry in the backup)',
    (function () {
      if (!(BACKUP_KEY in _mem)) return false;
      var b = JSON.parse(_mem[BACKUP_KEY]);
      return b.audit.length === 1 && b.audit[0].kind === 'import';
    })());
  check('wiring: the migrated copy has exactly one migration audit entry',
    !!after && after.audit.filter(function (a) { return a.kind === 'model' && /Migrated/.test(a.text || ''); }).length === 1);
  // Second load: idempotent — backup untouched, no second audit entry.
  var backupBefore = _mem[BACKUP_KEY];
  var auditBefore = after.audit.length;
  var html2 = renderDashboard();
  var after2 = storedAfterLoad();
  check('wiring: second dashboard load is a no-op — backup bytes unchanged',
    _mem[BACKUP_KEY] === backupBefore);
  check('wiring: second dashboard load adds no second migration audit entry',
    !!after2 && after2.audit.length === auditBefore);
  check('wiring: second load still renders 91, never 87',
    countOcc(html2, '74 cols · 91 beams') === 2 && countOcc(html2, '87 beams') === 0);
  // No stored flagship copy: nothing is created, no backup, no crash.
  seedProjects([]);
  delete _mem[BACKUP_KEY];
  var htmlEmpty = renderDashboard();
  check('wiring: with no stored flagship copy the load changes nothing (no backup key, no crash)',
    !(BACKUP_KEY in _mem) && readProjects().length === 0 && htmlEmpty.indexOf('No projects yet') !== -1);
  // Non-flagship copy: untouched, no backup.
  var other = projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } });
  other.id = 'p-other-123456'; other.name = "Somebody else's bungalow";
  seedProjects([other]);
  delete _mem[BACKUP_KEY];
  renderDashboard();
  var otherAfter = readProjects()[0];
  check('wiring: a non-flagship copy is untouched by the load (no migration, no backup)',
    !(BACKUP_KEY in _mem) && !!otherAfter && otherAfter.overrides.movedColumns.C40.x === 23.15);
  // Blocked copy (hand label): refused — untouched, no backup.
  var hand = storedFixture();
  hand.roomLabels = { '0': { '0': { type: 'Bedroom', custom: 'Guest Room', prev: { type: 'Unlabelled', name: 'Unlabelled' } } } };
  seedProjects([hand]);
  delete _mem[BACKUP_KEY];
  renderDashboard();
  var handAfter = storedAfterLoad();
  check('wiring: a blocked copy (hand label) is NOT migrated and gets no backup — refusal is a report, not a crash',
    !(BACKUP_KEY in _mem) && !!handAfter && namedCount(handAfter.storeys[0].rooms) === 0 &&
    handAfter.overrides.movedColumns.C40.x === 23.15);
})();

console.log('\n== E. code-path pins (source text) ==');
check('code path: index.html loads js/migrate-flagship-full.js BEFORE js/views-app.js',
  (function () {
    var h = src('index.html');
    var a = h.indexOf('js/migrate-flagship-full.js'), b = h.indexOf('js/views-app.js');
    return a !== -1 && b !== -1 && a < b;
  })(), 'script tag missing or after views-app.js');
check('code path: dashboard route calls migrateFlagshipStoredCopy() next to migrateStaleExampleNames() (views-app.js)',
  /try \{ migrateStaleExampleNames\(\); migrateFlagshipStoredCopy\(\); projects = storeAPI\(\)\.listProjects\(\)/.test(src('js/views-app.js')));
check('code path: migrateFlagshipStoredCopy is defined and never throws (whole body in try/catch, returns null on failure)',
  /function migrateFlagshipStoredCopy\(\)[\s\S]{0,300}?try \{/.test(src('js/views-app.js')));
check('code path: wiring writes the backup only when absent (never overwrites the original)',
  /getItem\(bkey\) === null/.test(src('js/views-app.js')) && /arch2struct\.v1\.projects\.backup-/.test(src('js/views-app.js')));
check('code path: wiring runs dryRun before migrate and saves only when changed',
  /dryRun\(stored, ex\)/.test(src('js/views-app.js')) && /res\.changed/.test(src('js/views-app.js')) && /store\.saveProject\(res\.project\)/.test(src('js/views-app.js')));
check('code path: the full migration module is pure — no localStorage, no DOM, no network in its CODE (comments stripped first)',
  (function () {
    var s = '';
    try { s = src('js/migrate-flagship-full.js'); } catch (e) { return false; } // absent pre-fix: fail, do not crash
    var code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/[^\n]*/g, '$1');
    return code.indexOf('localStorage') === -1 && code.indexOf('document.') === -1 && code.indexOf('fetch(') === -1 && code.indexOf('XMLHttpRequest') === -1;
  })());
// PIN UPDATE (2 Jan 2027, Worker 2 fix round 3 — GENERAL
// MIGRATION): the old pin below asserted the module refuses any
// stored id other than p-mybfeh5v-eguj01 ("this migration runs
// ONLY for that one copy"). That pin encoded the defect itself:
// the copy Chief actually uses is p-mydlhhud-4a0ibk (created 1
// Jan 22:59:18 UTC), which the old migration never touched — the
// 2 Jan ~00:49 live re-check proved it (rooms still Unlabelled,
// C40 at (15.75, 5.35), "Project not found" for
// p-mybfeh5v-eguj01). The module now scopes by MATCH
// (sourceExampleId / name+fingerprint / old data shape via
// findTargets), never by one hardcoded id. The new pins assert
// the new rule; the fail-before run of
// test/verify-fix-round3-w2.cjs against the pre-fix tree proves
// the fix moved them (the old module refuses the mydlhhud
// fixture; the new one migrates it). STORED_FLAGSHIP_ID stays
// exported only as the legacy known id of the first copy.
check('code path (round 3): the full migration module does NOT gate on a stored id — no stored.id !== STORED_FLAGSHIP_ID refusal',
  (function () {
    var s = '';
    try { s = src('js/migrate-flagship-full.js'); } catch (e) { return false; } // absent pre-fix: fail, do not crash
    var code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/[^\n]*/g, '$1');
    return code.indexOf('stored.id !== STORED_FLAGSHIP_ID') === -1;
  })());
check('code path (round 3): the module scopes by match — findTargets exists and is used by the wiring over store.listProjects()',
  (function () {
    var s = '';
    try { s = src('js/migrate-flagship-full.js'); } catch (e) { return false; } // absent pre-fix: fail, do not crash
    var w = '';
    try { w = src('js/views-app.js'); } catch (e) { return false; }
    return /function findTargets\(projects, example\)/.test(s) &&
      /mig\.findTargets\(list, ex\)/.test(w) &&
      /store\.listProjects\(\)/.test(w);
  })());
check('code path (round 3): STORED_FLAGSHIP_ID stays exported only as the legacy known id (no gate)',
  (function () {
    var s = '';
    try { s = src('js/migrate-flagship-full.js'); } catch (e) { return false; } // absent pre-fix: fail, do not crash
    return /STORED_FLAGSHIP_ID = 'p-mybfeh5v-eguj01'/.test(s) &&
      /STORED_FLAGSHIP_ID: STORED_FLAGSHIP_ID/.test(s);
  })());
check('code path: the rooms-only module is untouched — it still says rooms-only and does NOT touch walls',
  /It does NOT touch walls/.test(src('js/migrate-flagship-rooms.js')));

console.log('\n== F. the deep-link fix — migration runs on ANY app route via the dispatcher (Worker 2b) ==');
/* Worker 2 wired the migration ONLY on the dashboard route, so a
 * direct deep-link into the Editor (#/app/project/p-mybfeh5v-
 * eguj01/editor), Frame, Report or any other app route BYPASSED
 * the dashboard and the Editor showed the un-migrated copy (rooms
 * 'Unlabelled', stray C40, 87 beams). Worker 2b exposes the
 * runner as A2S.runFlagshipMigration and calls it from the
 * central route dispatcher (js/app.js route()), after
 * updateShell(path) and before the matched handler renders, so
 * the handler sees migrated data. The dashboard call stays (the
 * second run is a no-op via the alreadyCurrent guard).
 *
 * Harness limit (stated, not claimed): the DOM stub has no plan
 * canvas — the Editor/Frame handlers throw inside render() at
 * views-app.js:9433 (querySelector returns null for the render
 * target) and route() catches the throw into its error box. The
 * suite therefore proves the migration ran BEFORE the handler by
 * snapshotting the stored copy at handler ENTRY (the same store
 * the handler reads via loadProjectOrError/getProject) — not by
 * reading rendered Editor pixels. The dashboard route DOES render
 * fully in this stub (Part D), and F10/F12 use it. */
(function () {
  var BACKUP_KEY = 'arch2struct.v1.projects.backup-p-mybfeh5v-eguj01';
  var EDITOR_HASH = '#/app/project/p-mybfeh5v-eguj01/editor';
  function storedAfterRoute() {
    var list = readProjects();
    for (var i = 0; i < list.length; i++) if (list[i].id === 'p-mybfeh5v-eguj01') return list[i];
    return null;
  }
  function routeTo(hash) {
    globalThis.window.location.hash = hash;
    A2S.navigate(hash); // same hash: navigate() calls route() directly
  }
  function snapshotOf(p) {
    return {
      named: p.storeys.map(function (f) { return namedCount(f.rooms); }),
      beams: va.computeLayouts(p).reduce(function (s, l) { return s + l.beams.length; }, 0),
      c40moved: !!(p.overrides && p.overrides.movedColumns && p.overrides.movedColumns.C40)
    };
  }
  // F1–F4: code-path pins + runtime exposure.
  check('deep-link: views-app.js exposes the runner as A2S.runFlagshipMigration = migrateFlagshipStoredCopy',
    /A2S\.runFlagshipMigration = migrateFlagshipStoredCopy;/.test(src('js/views-app.js')));
  check('deep-link: app.js route() calls the runner on app routes, guarded, before match.handler renders',
    (function () {
      var s = src('js/app.js');
      var callAt = s.indexOf('A2S.runFlagshipMigration()');
      var handlerAt = s.indexOf('match.handler(viewEl, makeCtx(match.params))');
      return callAt !== -1 && handlerAt !== -1 && callAt < handlerAt &&
        /path === 'app' \|\| path\.indexOf\('app\/'\) === 0/.test(s) &&
        /typeof A2S\.runFlagshipMigration === 'function'/.test(s);
    })(), 'guarded dispatcher call missing or after the handler');
  check('deep-link: index.html loads js/views-app.js BEFORE js/app.js (runner set before route() first runs)',
    (function () {
      var h = src('index.html');
      var a = h.indexOf('js/views-app.js'), b = h.indexOf('js/app.js');
      return a !== -1 && b !== -1 && a < b;
    })());
  check('deep-link: A2S.runFlagshipMigration is a function after loading views-app.js',
    typeof A2S.runFlagshipMigration === 'function');
  // F5–F7: the Editor deep-link migrates BEFORE the handler reads the project.
  var origEditor = A2S.routes['app/project/:id/editor'];
  var editorInvoked = false, editorSnapshot = null;
  A2S.routes['app/project/:id/editor'] = function (rootEl, ctx) {
    editorInvoked = true;
    editorSnapshot = snapshotOf(storedAfterRoute());
    return origEditor(rootEl, ctx); // throws in this stub (plan canvas) — route() catches it; the snapshot is the proof
  };
  seedProjects([storedFixture()]);
  delete _mem[BACKUP_KEY];
  editorInvoked = false; editorSnapshot = null;
  routeTo(EDITOR_HASH);
  check('deep-link: routing to the Editor deep-link invokes the Editor handler',
    editorInvoked === true);
  check('deep-link: at Editor-handler entry the copy is ALREADY migrated (rooms named 10/14/14)',
    !!editorSnapshot && JSON.stringify(editorSnapshot.named) === '[10,14,14]',
    editorSnapshot ? JSON.stringify(editorSnapshot.named) : 'handler never ran');
  check('deep-link: at Editor-handler entry the copy already computes 91 beams (not 87)',
    !!editorSnapshot && editorSnapshot.beams === 91,
    editorSnapshot ? 'beams=' + editorSnapshot.beams : 'handler never ran');
  check('deep-link: at Editor-handler entry the C40 move is already cleared',
    !!editorSnapshot && editorSnapshot.c40moved === false);
  A2S.routes['app/project/:id/editor'] = origEditor;
  var afterDeep = storedAfterRoute();
  check('deep-link: after the Editor deep-link the stored copy is migrated (rooms named 10/14/14)',
    !!afterDeep && JSON.stringify(afterDeep.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]');
  check('deep-link: after the Editor deep-link the stored copy computes 91 beams',
    !!afterDeep && va.computeLayouts(afterDeep).reduce(function (s, l) { return s + l.beams.length; }, 0) === 91);
  check('deep-link: the deep-link migration wrote the pre-migration backup (old rooms + C40 move)',
    (function () {
      if (!(BACKUP_KEY in _mem)) return false;
      var b = JSON.parse(_mem[BACKUP_KEY]);
      return b.id === 'p-mybfeh5v-eguj01' &&
        JSON.stringify(b.storeys.map(function (f) { return namedCount(f.rooms); })) === '[0,0,0]' &&
        b.overrides && b.overrides.movedColumns && b.overrides.movedColumns.C40 &&
        b.overrides.movedColumns.C40.x === 23.15 && b.overrides.movedColumns.C40.y === -3.5;
    })(), 'backup key present: ' + (BACKUP_KEY in _mem));
  // Second deep-link: idempotent — the alreadyCurrent guard means
  // the second dispatcher run writes nothing (no new backup bytes,
  // no second audit entry). The backup-exists arm keeps this from
  // passing vacuously when no migration ever ran.
  var backupBefore = _mem[BACKUP_KEY];
  var auditBefore = afterDeep.audit.length;
  routeTo(EDITOR_HASH);
  var afterDeep2 = storedAfterRoute();
  check('deep-link: second Editor deep-link is a no-op — backup bytes unchanged (alreadyCurrent guard)',
    (BACKUP_KEY in _mem) && _mem[BACKUP_KEY] === backupBefore);
  check('deep-link: second Editor deep-link adds no second migration audit entry',
    !!afterDeep2 && afterDeep2.audit.length === auditBefore &&
    afterDeep2.audit.some(function (a) { return a.kind === 'model' && /Migrated/.test(a.text || ''); }));
  check('deep-link: second Editor deep-link still leaves 91 beams, never 87',
    !!afterDeep2 && va.computeLayouts(afterDeep2).reduce(function (s, l) { return s + l.beams.length; }, 0) === 91);
  // F8: a public route must NOT migrate (guard is app-routes-only).
  // Passes pre-fix by design — it is a negative guard, not a fix item.
  seedProjects([storedFixture()]);
  delete _mem[BACKUP_KEY];
  routeTo('#/');
  var afterPublic = storedAfterRoute();
  check('deep-link: a public route does NOT migrate (landing load leaves the copy at 87, no backup)',
    !!afterPublic && JSON.stringify(afterPublic.storeys.map(function (f) { return namedCount(f.rooms); })) === '[0,0,0]' &&
    va.computeLayouts(afterPublic).reduce(function (s, l) { return s + l.beams.length; }, 0) === 87 &&
    !(BACKUP_KEY in _mem),
    afterPublic ? 'beams=' + va.computeLayouts(afterPublic).reduce(function (s, l) { return s + l.beams.length; }, 0) : 'copy missing');
  // F9: a throwing migration never breaks a route (try/catch guard).
  var origRunner = A2S.runFlagshipMigration;
  var runnerCalled = false;
  A2S.runFlagshipMigration = function () { runnerCalled = true; throw new Error('simulated migration failure'); };
  seedProjects([storedFixture()]);
  delete _mem[BACKUP_KEY];
  var editorRan = false;
  var wrap2 = A2S.routes['app/project/:id/editor'];
  A2S.routes['app/project/:id/editor'] = function (rootEl, ctx) { editorRan = true; return wrap2(rootEl, ctx); };
  routeTo(EDITOR_HASH);
  A2S.routes['app/project/:id/editor'] = wrap2;
  A2S.runFlagshipMigration = origRunner;
  check('deep-link: a throwing migration is still attempted by the dispatcher (guard calls it)',
    runnerCalled === true);
  check('deep-link: a throwing migration never breaks the route — the Editor handler still runs',
    editorRan === true);
  check('deep-link: after a throwing migration the copy is untouched (no partial write, no backup)',
    (function () {
      var p = storedAfterRoute();
      return !!p && JSON.stringify(p.storeys.map(function (f) { return namedCount(f.rooms); })) === '[0,0,0]' && !(BACKUP_KEY in _mem);
    })());
  // F10: the dashboard call still works after a deep-link migration.
  // Passes pre-fix by design (the dashboard call itself migrates) —
  // it proves the two paths compose, not the fix.
  seedProjects([storedFixture()]);
  delete _mem[BACKUP_KEY];
  routeTo(EDITOR_HASH); // migrates via the dispatcher
  var htmlDeep = renderDashboard(); // dashboard call then no-ops (alreadyCurrent)
  check('deep-link: dashboard render after a deep-link migration still reads "74 cols · 91 beams", no "87 beams"',
    countOcc(htmlDeep, '74 cols · 91 beams') === 2 && countOcc(htmlDeep, '87 beams') === 0,
    '91-count=' + countOcc(htmlDeep, '74 cols · 91 beams') + ' 87-count=' + countOcc(htmlDeep, '87 beams'));
  // F11: a Frame deep-link migrates too — not only the Editor.
  seedProjects([storedFixture()]);
  delete _mem[BACKUP_KEY];
  routeTo('#/app/project/p-mybfeh5v-eguj01/frame');
  var afterFrame = storedAfterRoute();
  check('deep-link: a Frame deep-link also migrates the copy before its handler (rooms named 10/14/14, 91 beams)',
    !!afterFrame && JSON.stringify(afterFrame.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]' &&
    va.computeLayouts(afterFrame).reduce(function (s, l) { return s + l.beams.length; }, 0) === 91,
    afterFrame ? JSON.stringify(afterFrame.storeys.map(function (f) { return namedCount(f.rooms); })) : 'copy missing');
  check('deep-link: the Frame deep-link wrote the pre-migration backup',
    BACKUP_KEY in _mem);
  // F12: the dashboard itself through the dispatcher (#/app).
  // Passes pre-fix by design (the dashboard call itself migrates) —
  // it proves the dispatcher path does not break the dashboard.
  seedProjects([storedFixture()]);
  delete _mem[BACKUP_KEY];
  routeTo('#/app');
  var afterDashRoute = storedAfterRoute();
  check('deep-link: routing to #/app through the dispatcher migrates the copy (rooms named 10/14/14)',
    !!afterDashRoute && JSON.stringify(afterDashRoute.storeys.map(function (f) { return namedCount(f.rooms); })) === '[10,14,14]');
  check('deep-link: the #/app route through the dispatcher renders the migrated card "74 cols · 91 beams"',
    countOcc(viewEl.innerHTML, '74 cols · 91 beams') === 2 && countOcc(viewEl.innerHTML, '87 beams') === 0,
    '91-count=' + countOcc(viewEl.innerHTML, '74 cols · 91 beams') + ' 87-count=' + countOcc(viewEl.innerHTML, '87 beams'));
})();

console.log('\nW2-FULL: ' + passes + ' passed, ' + failures + ' failed');
if (failures) { console.log('FAILED (' + failures + ' check(s))'); process.exit(1); }
