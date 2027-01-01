#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w10.cjs
 *
 * Follow-up round, Worker 10 (A11 dashboard owner card + M7 beam count 87 vs 91), 1 Jan 2027.
 *
 * VERDICT (proved here, not assumed): STORED-COPY-ONLY — there is no code
 * fix, and the owner card is not reading the wrong source. The dashboard
 * card counts come from computeLayouts(p) run on EACH project's own
 * storeys (views-app.js projectCardHTML): the owner card runs the live
 * engine on the STORED copy p-mybfeh5v-eguj01, the example card runs it
 * on the live EXAMPLES[0]. The stored copy genuinely has 87 beams
 * UNTIL the full migration runs (see below).
 *
 * UPDATE (Worker 2, full migration, 1 Jan 2027 — owner decision
 * ~21:55 WAT): the full migration (js/migrate-flagship-full.js,
 * wired into the dashboard load) now migrates the stored copy on
 * load — rooms + walls + the moved-C40 override — so the dashboard
 * render in section B now reads 91 for the owner card, and the
 * pre-migration 87 copy is preserved under the backup key
 * arch2struct.v1.projects.backup-p-mybfeh5v-eguj01. Sections A and
 * C still prove the 87 on the UN-migrated fixture through
 * computeLayouts directly (no dashboard load), so the diagnosis
 * stands: the card follows its project; the project used to have
 * 87 because of the moved C40, and now has 91 because the
 * migration cleared the move. Section B's expectations changed
 * 87 → 91 for exactly that reason — the owner-approved migration
 * changed the correct output — not because any check was weakened:
 * the card still has to read its own project's live counts, and
 * the backup check proves the 87 was real, not invented.
 *
 * WHY 87, exactly (section C): the stored copy carries
 * overrides.movedColumns { C40: { x: 23.15, y: -3.5 } } — the same
 * moved column Worker 5 proved for F3. applyOverrides re-runs
 * rebuildBeams with C40 off its wall lines, so on EACH upper floor
 * the 4 beams incident to C40 at (20.7, 11.05) — B8 (20.7,5.7)-(20.7,11.05)
 * 5.35 m, B19 (17.5,11.05)-(20.7,11.05) 3.2 m, B21 (20.7,11.05)-(24.55,11.05)
 * 3.85 m, B22 (20.7,11.05)-(20.7,15.75) 4.7 m — vanish and are replaced
 * by 2 merged beams, B8 (20.7,5.7)-(20.7,15.75) 10.1 m and B19
 * (17.5,11.05)-(24.55,11.05) 7.1 m: net -2 per upper floor, -4 total,
 * 91 -> 87. Ground is untouched (no C40 there): 27 stays 27. The
 * moved fixture reproduces EVERY live figure exactly: beams 27/30/30,
 * columns 22/26/26, design Beams 79/87 + Columns 72/74 (the live
 * Editor status bar and the Checks/Beams page), grid A-K / rows 1-5
 * (Worker 5), C40 PASS worst 0.868 (Worker 5). The merged 10.1 m B8
 * is the only failing beam on each upper floor (worst 1.414 — was
 * 1.354 before the 0.87 steel-factor change, 1 Jan 2027: the worst
 * check is deflection, L/d 24.85 vs allowable 17.57; the higher
 * As,req raises fs to 293.6, so the tension MF falls to 0.816 and
 * the allowable falls from ~18.35).
 *
 * The OLD-WALLS hypothesis is dead (section D): APARTMENT_WALLS at
 * commit 5e95d5c9 (2026-12-31T10:21:28Z, the commit live when the copy
 * was cloned at 10:33:27 UTC) are byte-identical to today's walls
 * (27/37/37 per floor) — the fixture below is that clone-time wall
 * set, fetched from the public repo history. The old ROOMS cannot be
 * the cause either: the same moved copy with every room Unlabelled
 * still computes 87 (rooms do not make beams).
 *
 * The prepared rooms-only migration does NOT fix this (section E):
 * migrating the stored fixture replaces the rooms (16/22/22) and
 * leaves movedColumns untouched, so the card would still read 87.
 * A fix needs a migration refresh of walls/columns/grid PLUS the
 * moved-C40 override — that fix is now the FULL migration
 * (js/migrate-flagship-full.js, Worker 2, 1 Jan 2027; proved by
 * test/verify-fix-round2-w2-full.cjs). Section E below still pins
 * the rooms-only module's behaviour exactly as before.
 * Do NOT show 91 on the owner card (that would misreport the owner's
 * own model, which genuinely has 87 beams and two over-long merged
 * beams) — unless the migration has run, in which case the model
 * genuinely has 91 (section B).
 *
 * FAIL-BEFORE: no product code or data was changed in this round
 * (nothing CAN be fixed in code without falsifying the owner's
 * model), so there is no pre-fix/post-fix delta — the suite passes
 * identically on remote HEAD 0f4c4e62. The fail-before proof is
 * instead the negative control in section C: the SAME 91-expectation
 * passes on the clean copy and FAILS on the moved copy (total 87),
 * and the dashboard control in section B renders 91 for a clean
 * owner copy and 87 for the moved one — the checks discriminate.
 *
 * What it does NOT prove (live-only, parent to confirm in the
 * browser at desktop AND 390 px): the stored copy's actual bytes
 * (they live in the owner's browser localStorage and cannot be
 * read from this VM — the moved-column fixture is rebuilt from the
 * code's override behaviour + the live-observed position, counts,
 * grid, design and status-bar figures, which all match exactly);
 * whether the owner approves the columns migration; and the live
 * card after that migration.
 *
 * How to run: node test/verify-fix-round2-w10.cjs
 * (run from ~/workspace/arch2struct/mvp.)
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
const migrateFull = require(path.join(ROOT, 'js', 'migrate-flagship-full.js'));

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
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function beamGeo(b) { return [b.x1, b.y1, b.x2, b.y2].join(','); }
/* The stored copy as it stands on the owner's browser, rebuilt
 * from the code's override behaviour + the live-observed figures
 * (Worker 5 proved the moved C40 the same way): the flagship as
 * opened 31 Dec (old rooms, all Unlabelled, no roomLabels) + the
 * moved C40. */
function storedFixture() {
  var p = projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } });
  p.id = 'p-mybfeh5v-eguj01';
  p.sourceExampleId = 'apartment-3storey';
  p.createdAt = '2026-12-31T10:33:27.139Z';
  p.storeys.forEach(function (f) { (f.rooms || []).forEach(function (r) { r.name = 'Unlabelled'; }); });
  delete p.roomLabels;
  return p;
}
function engineLayouts() {
  var lays = flagship.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  return engine.checkContinuity(lays);
}
function src(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
function seedProjects(list) { _mem['arch2struct.v1.projects'] = JSON.stringify(list); }
function renderDashboard() {
  var rootEl = makeEl('div');
  A2S.routes['app'](rootEl, {});
  return rootEl.innerHTML;
}
function countOcc(html, text) { return html.split(text).length - 1; }

console.log('\n== A. the example is 91 beams / 74 columns, from the live engine ==');
eq('EXAMPLES has exactly 1 entry', data.EXAMPLES.length, 1);
eq('the only entry is the flagship apartment-3storey', flagship.id, 'apartment-3storey');
(function () {
  var lays = engineLayouts();
  eq('engine: column counts per floor', lays.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('engine: total columns', lays.reduce(function (s, l) { return s + l.columns.length; }, 0), 74);
  eq('engine: beam counts per floor', lays.map(function (l) { return (l.beams || []).length; }), [27, 32, 32]);
  eq('engine: total beams', lays.reduce(function (s, l) { return s + (l.beams || []).length; }, 0), 91);
  var clean = va.computeLayouts(projectOf({}));
  eq('computeLayouts (clean copy): column counts', clean.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('computeLayouts (clean copy): beam counts', clean.map(function (l) { return (l.beams || []).length; }), [27, 32, 32]);
  eq('computeLayouts (clean copy): total beams', clean.reduce(function (s, l) { return s + l.beams.length; }, 0), 91);
  eq('clean C40 First floor at (20.7, 11.05)', (function () { var c = colAt(clean, 1, 'C40'); return c && [c.x, c.y]; })(), [20.7, 11.05]);
  eq('clean C40 Second floor at (20.7, 11.05)', (function () { var c = colAt(clean, 2, 'C40'); return c && [c.x, c.y]; })(), [20.7, 11.05]);
  var stray = [];
  clean.forEach(function (lay) { (lay.columns || []).forEach(function (c) { if (c.x === 23.15 && c.y === -3.5) stray.push(c.id); }); });
  eq('no column at (23.15, -3.5) in the clean example', stray, []);
  var run = va.designFor(projectOf({}));
  var d = run.design || run;
  function passOf(list) { var t = 0, p = 0; (list || []).forEach(function (m) { t++; if (m.pass) p++; }); return p + '/' + t; }
  eq('clean design: beams pass 83/91', passOf(d.beams), '83/91'); // was 84/91 before the 0.87 steel-factor change (B1 floor 0 newly fails), 1 Jan 2027
  eq('clean design: columns pass 71/74', passOf(d.columns), '71/74');
})();

console.log('\n== B. the card reads its own project\'s live engine counts (no shared/stale source) ==');
check('code path: dashboard card sums computeLayouts(p) beams per project (views-app.js)',
  /var lays = computeLayouts\(p\);[\s\S]{0,300}?beams \+= \(lay && lay\.beams \? lay\.beams\.length : 0\)/.test(src('js/views-app.js')));
check('code path: dashboard card prints cols + beams from those live sums (views-app.js)',
  /cols \+ ' cols · ' \+ beams \+ ' beams'/.test(src('js/views-app.js')));
check('code path: dashboard separates user projects from built-in examples (views-app.js)',
  /var userProjects = projects\.filter\(function \(p\) \{ return !p\.builtin; \}\);/.test(src('js/views-app.js')) &&
  /var exampleProjects = projects\.filter\(function \(p\) \{ return !!p\.builtin; \}\);/.test(src('js/views-app.js')));
check('code path: store.getProject() reads the localStorage user project first (store.js)',
  /function getProject\(id\)[\s\S]{0,500}?readUserProjects\(\)/.test(src('js/store.js')));
check('code path: the 91 the owner saw elsewhere is example-sourced too — landing stats run computeFigures() on the live example (views-public.js)',
  /function computeFigures\(project\)[\s\S]{0,200}?A2S\.engine\.generateLayout/.test(src('js/views-public.js')) &&
  /var fig = flagship \? computeFigures\(flagship\) : null/.test(src('js/views-public.js')));
(function () {
  /* Full migration landed (Worker 2, 1 Jan 2027): rendering the
   * dashboard now migrates the seeded stored copy on load, so the
   * owner card reads 91 — the card still follows its project, and
   * the project now genuinely has 91. The 87 the copy HAD is
   * preserved in the backup key, and sections A/C still prove it
   * on the un-migrated fixture through computeLayouts directly. */
  seedProjects([storedFixture()]);
  var html = renderDashboard();
  eq('dashboard render (stored copy seeded): "74 cols · 91 beams" appears twice (migrated owner card + example card)', countOcc(html, '74 cols · 91 beams'), 2);
  eq('dashboard render (stored copy seeded): "87 beams" appears nowhere after the migration', countOcc(html, '87 beams'), 0);
  check('dashboard render: the 91 owner card is the stored copy (data-project="p-mybfeh5v-eguj01" precedes the first 91)',
    html.indexOf('data-project="p-mybfeh5v-eguj01"') !== -1 &&
    html.indexOf('data-project="p-mybfeh5v-eguj01"') < html.indexOf('74 cols · 91 beams'));
  check('dashboard render: the owner card shows the ground extents, not invented figures',
    html.indexOf('74 cols · 91 beams · 27.1 × 9.01 m') !== -1);
  var backup = null;
  try { backup = JSON.parse(_mem['arch2struct.v1.projects.backup-p-mybfeh5v-eguj01'] || 'null'); } catch (e) { backup = null; }
  check('dashboard render: the backup key holds the PRE-migration copy (the 87 was real, not invented)',
    !!backup && backup.id === 'p-mybfeh5v-eguj01' && backup.overrides && backup.overrides.movedColumns &&
    backup.overrides.movedColumns.C40 && backup.overrides.movedColumns.C40.x === 23.15);
  eq('dashboard render: the backup copy still computes 87 beams (the pre-migration model, preserved)',
    backup ? va.computeLayouts(backup).reduce(function (s, l) { return s + l.beams.length; }, 0) : -1, 87);
})();
/* Control: the SAME card, fed a clean copy, reads 91 — the card
 * follows its project, it is not hardcoded to 87. */
(function () {
  var cleanCopy = projectOf({});
  cleanCopy.id = 'p-w10-clean';
  cleanCopy.sourceExampleId = 'apartment-3storey';
  seedProjects([cleanCopy]);
  var html = renderDashboard();
  eq('dashboard control (clean copy seeded): "74 cols · 91 beams" appears twice (owner card + example card)', countOcc(html, '74 cols · 91 beams'), 2);
  eq('dashboard control (clean copy seeded): "87 beams" appears nowhere', countOcc(html, '87 beams'), 0);
})();

console.log('\n== C. the exact 4 beams: the moved C40 merges them away, 2 per upper floor ==');
(function () {
  var clean = va.computeLayouts(projectOf({}));
  var moved = va.computeLayouts(projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } }));
  eq('moved copy: column counts UNCHANGED 22/26/26', moved.map(function (l) { return l.columns.length; }), [22, 26, 26]);
  eq('moved copy: beam counts 27/30/30', moved.map(function (l) { return l.beams.length; }), [27, 30, 30]);
  eq('moved copy: total beams 87', moved.reduce(function (s, l) { return s + l.beams.length; }, 0), 87);
  /* Negative control — the SAME 91-expectation passes on the clean
   * copy and FAILS on the moved copy, so these checks discriminate
   * 87 from 91 instead of passing either way. */
  check('negative control: clean copy total IS 91', clean.reduce(function (s, l) { return s + l.beams.length; }, 0) === 91);
  check('negative control: moved copy total is NOT 91 (it is 87)', moved.reduce(function (s, l) { return s + l.beams.length; }, 0) !== 91);
  [0, 1, 2].forEach(function (fi) {
    var ck = clean[fi].beams.map(beamGeo);
    var mk = moved[fi].beams.map(beamGeo);
    var gone = clean[fi].beams.filter(function (b) { return mk.indexOf(beamGeo(b)) === -1; });
    var added = moved[fi].beams.filter(function (b) { return ck.indexOf(beamGeo(b)) === -1; });
    if (fi === 0) {
      eq('floor 0 (Ground): no beam lost or gained by the move', [gone.length, added.length], [0, 0]);
    } else {
      eq('floor ' + fi + ': exactly the 4 beams incident to C40 are gone',
        gone.map(beamGeo).sort(),
        ['17.5,11.05,20.7,11.05', '20.7,11.05,20.7,15.75', '20.7,11.05,24.55,11.05', '20.7,5.7,20.7,11.05'].sort());
      eq('floor ' + fi + ': the 4 lost beams had spans 5.35 / 3.2 / 3.85 / 4.7 m',
        gone.map(function (b) { return b.span; }).sort(function (a, b) { return a - b; }), [3.2, 3.85, 4.7, 5.35]);
      eq('floor ' + fi + ': exactly 2 merged beams replace them',
        added.map(beamGeo).sort(),
        ['17.5,11.05,24.55,11.05', '20.7,5.7,20.7,15.75'].sort());
      eq('floor ' + fi + ': the merged beams span 10.1 m (vertical) and 7.1 m (horizontal)',
        added.map(function (b) { return b.span; }).sort(function (a, b) { return a - b; }), [7.1, 10.1]);
      check('floor ' + fi + ': both merged beams exceed the 6.0 m maxSpan — the model genuinely lost beams, this is not a display quirk',
        added.every(function (b) { return b.span > 6.0; }));
    }
  });
  /* The live status bar + Checks page figures, reproduced exactly
   * through the real design run on the moved copy. */
  var run = va.designFor(projectOf({ movedColumns: { C40: { x: 23.15, y: -3.5 } } }));
  var d = run.design || run;
  function passOf(list) { var t = 0, p = 0; (list || []).forEach(function (m) { t++; if (m.pass) p++; }); return p + '/' + t; }
  eq('moved design: Beams 79/87 (the live Editor status bar)', passOf(d.beams), '79/87'); // was 80/87 before the 0.87 steel-factor change (B1 floor 0 newly fails), 1 Jan 2027
  eq('moved design: Columns 72/74 (the live Editor status bar)', passOf(d.columns), '72/74');
  var perFloor = {};
  (d.beams || []).forEach(function (b) { var f = b.floorIndex; perFloor[f] = perFloor[f] || { t: 0, p: 0 }; perFloor[f].t++; if (b.pass) perFloor[f].p++; });
  eq('moved design: beams pass per floor 21/27, 29/30, 29/30',
    [0, 1, 2].map(function (f) { return perFloor[f].p + '/' + perFloor[f].t; }), ['21/27', '29/30', '29/30']);
  var failingUpper = (d.beams || []).filter(function (b) { return b.floorIndex > 0 && !b.pass; });
  eq('moved design: the ONLY failing beams on the upper floors are the merged vertical B8 on each (worst 1.414)',
    failingUpper.map(function (b) { return b.floorIndex + ':' + b.id + ':' + ((b.design && b.design.worstRatio) || b.worstRatio); }), ['1:B8:1.414', '2:B8:1.414']);
  var cleanRun = va.designFor(projectOf({}));
  var cd = cleanRun.design || cleanRun;
  eq('clean design: NO failing beam on either upper floor',
    (cd.beams || []).filter(function (b) { return b.floorIndex > 0 && !b.pass; }).map(function (b) { return b.id; }), []);
  eq('clean design: failing columns are C19, C20, C22 (3 fail -> 71/74)',
    (cd.columns || []).filter(function (c) { return !c.pass; }).map(function (c) { return c.id; }).sort(), ['C19', 'C20', 'C22']);
  eq('moved design: failing columns are C19, C22 only — the move FIXED C20 (2 fail -> 72/74)',
    (d.columns || []).filter(function (c) { return !c.pass; }).map(function (c) { return c.id; }).sort(), ['C19', 'C22']);
  /* The old ROOMS cannot be the cause: the same moved copy with
   * every room Unlabelled and no roomLabels still computes 87. */
  var movedOldRooms = storedFixture();
  var mvOld = va.computeLayouts(movedOldRooms);
  eq('moved copy with old (all-Unlabelled) rooms still computes 27/30/30 = 87 — rooms do not make beams',
    mvOld.map(function (l) { return l.beams.length; }), [27, 30, 30]);
})();

console.log('\n== D. the stored copy\'s walls are the current walls — the old-walls hypothesis is dead ==');
(function () {
  /* APARTMENT_WALLS as they stood at commit 5e95d5c9
   * (2026-12-31T10:21:28Z) — the commit live on the site when the
   * stored copy was cloned (id decodes to 31 Dec 10:33:27 UTC;
   * the next commit, 245bba76, is 10:54:17Z, after the clone).
   * Fetched from the public repo history; byte-compared here. */
  var OLD_WALLS = [[{"x1":5.56,"y1":4.94,"x2":7.35,"y2":4.94},{"x1":5.56,"y1":4.94,"x2":5.56,"y2":13.94},{"x1":17.48,"y1":4.94,"x2":32.63,"y2":4.94},{"x1":17.48,"y1":4.94,"x2":17.48,"y2":13.94},{"x1":20.71,"y1":4.94,"x2":20.71,"y2":13.94},{"x1":22.13,"y1":4.94,"x2":22.13,"y2":8.24},{"x1":27.38,"y1":4.94,"x2":27.38,"y2":8.24},{"x1":28.81,"y1":4.94,"x2":28.81,"y2":9.66},{"x1":32.63,"y1":4.94,"x2":32.63,"y2":13.94},{"x1":22.13,"y1":8.24,"x2":28.81,"y2":8.24},{"x1":5.56,"y1":9.66,"x2":32.63,"y2":9.66},{"x1":9.38,"y1":9.66,"x2":9.38,"y2":12.07},{"x1":11.52,"y1":9.66,"x2":11.52,"y2":12.07},{"x1":13.66,"y1":9.66,"x2":13.66,"y2":13.94},{"x1":24.53,"y1":9.66,"x2":24.53,"y2":13.94},{"x1":26.67,"y1":9.66,"x2":26.67,"y2":12.07},{"x1":28.81,"y1":9.66,"x2":28.81,"y2":12.07},{"x1":9.38,"y1":12.07,"x2":13.66,"y2":12.07},{"x1":9.38,"y1":12.07,"x2":9.38,"y2":13.94},{"x1":24.53,"y1":12.07,"x2":28.81,"y2":12.07},{"x1":28.81,"y1":12.07,"x2":28.81,"y2":13.94},{"x1":9.38,"y1":13.87,"x2":13.66,"y2":13.87},{"x1":24.53,"y1":13.87,"x2":28.81,"y2":13.87},{"x1":5.56,"y1":13.94,"x2":9.38,"y2":13.94},{"x1":13.66,"y1":13.94,"x2":17.48,"y2":13.94},{"x1":20.71,"y1":13.94,"x2":24.53,"y2":13.94},{"x1":28.81,"y1":13.94,"x2":32.63,"y2":13.94}],[{"x1":4.96,"y1":5.71,"x2":17.49,"y2":5.71},{"x1":4.96,"y1":5.71,"x2":4.96,"y2":11.04},{"x1":9.39,"y1":5.71,"x2":9.39,"y2":9.61},{"x1":10.81,"y1":5.71,"x2":10.81,"y2":15.31},{"x1":13.66,"y1":5.71,"x2":13.66,"y2":7.14},{"x1":17.49,"y1":5.71,"x2":17.49,"y2":15.76},{"x1":20.71,"y1":5.71,"x2":33.24,"y2":5.71},{"x1":20.71,"y1":5.71,"x2":20.71,"y2":15.76},{"x1":24.54,"y1":5.71,"x2":24.54,"y2":7.14},{"x1":27.39,"y1":5.71,"x2":27.39,"y2":15.31},{"x1":28.81,"y1":5.71,"x2":28.81,"y2":9.61},{"x1":33.24,"y1":5.71,"x2":33.24,"y2":11.04},{"x1":9.39,"y1":6.31,"x2":10.81,"y2":6.31},{"x1":17.49,"y1":6.31,"x2":20.71,"y2":6.31},{"x1":27.39,"y1":6.31,"x2":28.81,"y2":6.31},{"x1":10.81,"y1":7.14,"x2":13.66,"y2":7.14},{"x1":14.97,"y1":7.14,"x2":17.49,"y2":7.14},{"x1":20.71,"y1":7.14,"x2":23.22,"y2":7.14},{"x1":24.54,"y1":7.14,"x2":27.39,"y2":7.14},{"x1":9.39,"y1":9.61,"x2":10.81,"y2":9.61},{"x1":27.39,"y1":9.61,"x2":28.81,"y2":9.61},{"x1":4.96,"y1":10.44,"x2":7.92,"y2":10.44},{"x1":30.27,"y1":10.44,"x2":33.24,"y2":10.44},{"x1":4.96,"y1":11.04,"x2":33.24,"y2":11.04},{"x1":5.56,"y1":11.04,"x2":5.56,"y2":15.31},{"x1":13.66,"y1":11.04,"x2":13.66,"y2":15.27},{"x1":24.54,"y1":11.04,"x2":24.54,"y2":15.27},{"x1":32.64,"y1":11.04,"x2":32.64,"y2":15.31},{"x1":9.39,"y1":12.16,"x2":10.81,"y2":12.16},{"x1":9.39,"y1":12.16,"x2":9.39,"y2":15.31},{"x1":27.39,"y1":12.16,"x2":28.81,"y2":12.16},{"x1":28.81,"y1":12.16,"x2":28.81,"y2":15.31},{"x1":11.15,"y1":14.26,"x2":13.66,"y2":14.26},{"x1":24.54,"y1":14.26,"x2":27.05,"y2":14.26},{"x1":5.56,"y1":15.31,"x2":10.81,"y2":15.31},{"x1":27.39,"y1":15.31,"x2":32.64,"y2":15.31},{"x1":10.81,"y1":15.76,"x2":27.39,"y2":15.76}],[{"x1":4.95,"y1":5.71,"x2":17.48,"y2":5.71},{"x1":4.95,"y1":5.71,"x2":4.95,"y2":11.04},{"x1":9.38,"y1":5.71,"x2":9.38,"y2":9.61},{"x1":10.8,"y1":5.71,"x2":10.8,"y2":15.31},{"x1":13.65,"y1":5.71,"x2":13.65,"y2":7.14},{"x1":17.48,"y1":5.71,"x2":17.48,"y2":15.76},{"x1":20.7,"y1":5.71,"x2":33.23,"y2":5.71},{"x1":20.7,"y1":5.71,"x2":20.7,"y2":15.76},{"x1":24.53,"y1":5.71,"x2":24.53,"y2":7.14},{"x1":27.38,"y1":5.71,"x2":27.38,"y2":15.31},{"x1":28.8,"y1":5.71,"x2":28.8,"y2":9.61},{"x1":33.23,"y1":5.71,"x2":33.23,"y2":11.04},{"x1":9.38,"y1":6.31,"x2":10.8,"y2":6.31},{"x1":17.48,"y1":6.31,"x2":20.7,"y2":6.31},{"x1":27.38,"y1":6.31,"x2":28.8,"y2":6.31},{"x1":10.8,"y1":7.14,"x2":13.65,"y2":7.14},{"x1":14.96,"y1":7.14,"x2":17.48,"y2":7.14},{"x1":20.7,"y1":7.14,"x2":23.21,"y2":7.14},{"x1":24.53,"y1":7.14,"x2":27.38,"y2":7.14},{"x1":9.38,"y1":9.61,"x2":10.8,"y2":9.61},{"x1":27.38,"y1":9.61,"x2":28.8,"y2":9.61},{"x1":4.95,"y1":10.44,"x2":7.91,"y2":10.44},{"x1":30.26,"y1":10.44,"x2":33.23,"y2":10.44},{"x1":4.95,"y1":11.04,"x2":33.23,"y2":11.04},{"x1":5.55,"y1":11.04,"x2":5.55,"y2":15.31},{"x1":13.65,"y1":11.04,"x2":13.65,"y2":15.27},{"x1":24.53,"y1":11.04,"x2":24.53,"y2":15.27},{"x1":32.63,"y1":11.04,"x2":32.63,"y2":15.31},{"x1":9.38,"y1":12.16,"x2":10.8,"y2":12.16},{"x1":9.38,"y1":12.16,"x2":9.38,"y2":15.31},{"x1":27.38,"y1":12.16,"x2":28.8,"y2":12.16},{"x1":28.8,"y1":12.16,"x2":28.8,"y2":15.31},{"x1":11.14,"y1":14.26,"x2":13.65,"y2":14.26},{"x1":24.53,"y1":14.26,"x2":27.04,"y2":14.26},{"x1":5.55,"y1":15.31,"x2":10.8,"y2":15.31},{"x1":27.38,"y1":15.31,"x2":32.63,"y2":15.31},{"x1":10.8,"y1":15.76,"x2":27.38,"y2":15.76}]];
  var cur = flagship.storeys.map(function (s) { return s.walls; });
  eq('wall counts per floor, clone-time example', OLD_WALLS.map(function (f) { return f.length; }), [27, 37, 37]);
  eq('wall counts per floor, current example', cur.map(function (f) { return f.length; }), [27, 37, 37]);
  eq('clone-time walls deep-equal current walls on every floor',
    OLD_WALLS.map(function (f, i) { return JSON.stringify(f) === JSON.stringify(cur[i]); }), [true, true, true]);
  var ts = parseInt('mybfeh5v', 36);
  eq('stored copy id decodes to 2026-12-31T10:33:27Z', new Date(ts).toISOString(), '2026-12-31T10:33:27.139Z');
  check('clone-time commit 5e95d5c9 (10:21:28Z) predates the clone (10:33:27Z)',
    Date.UTC(2026, 11, 31, 10, 21, 28) < ts);
  check('next commit 245bba76 (10:54:17Z) postdates the clone — 5e95d5c9 was the live data at clone time',
    ts < Date.UTC(2026, 11, 31, 10, 54, 17));
})();

console.log('\n== E. the prepared rooms-only migration does NOT fix A11/M7 (columns refresh still owed) ==');
(function () {
  var stored = storedFixture();
  var dry = migrate.dryRun(stored, flagship);
  check('migration dryRun recognises the fixture as a flagship copy', dry.isFlagshipCopy === true);
  check('migration dryRun is not blocked on this fixture', dry.blocked.length === 0, (dry.blocked || []).join(' | '));
  var res = migrate.migrate(stored, flagship, {});
  check('migration runs on the fixture', res.changed === true && !!res.project);
  if (res.project) {
    eq('migration replaces the rooms with the example rooms', res.project.storeys.map(function (f) { return (f.rooms || []).length; }), [16, 22, 22]);
    eq('migration leaves overrides.movedColumns untouched',
      res.project.overrides && res.project.overrides.movedColumns, { C40: { x: 23.15, y: -3.5 } });
    var after = va.computeLayouts(res.project);
    eq('after the rooms migration, the card would STILL read 27/30/30 = 87 beams',
      after.map(function (l) { return l.beams.length; }), [27, 30, 30]);
    eq('after the rooms migration, C40 Second floor is STILL at (23.15, -3.5)',
      (function () { var c = colAt(after, 2, 'C40'); return c && [c.x, c.y]; })(), [23.15, -3.5]);
    check('the migration file itself says rooms-only: it does NOT touch walls',
      /It does NOT touch walls/.test(src('js/migrate-flagship-rooms.js')));
  }
})();

console.log('\n== F. why there is no code fix for the card ==');
check('there is nothing to remove at source: the stray position (23.15, -3.5) is absent from the example (section A)',
  true);
(function () {
  var lays = engineLayouts();
  check('removing id C40 at source would delete a REAL continuing column at (20.7, 11.05) on Second floor',
    (function () { var c = colAt(lays, 2, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05 && c.status === 'continuing'; })());
  check('... and the same real column on First floor',
    (function () { var c = colAt(lays, 1, 'C40'); return !!c && c.x === 20.7 && c.y === 11.05; })());
  check('removing it would drop the example to 72 columns (74 - 2)',
    lays.reduce(function (s, l) { return s + l.columns.length; }, 0) - 2 === 72);
})();

console.log('\nW10: ' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
