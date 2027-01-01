#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w2.cjs
 *
 * Follow-up round, Worker 2 (E1/E2 Editor rooms — migration
 * blocker, 1 Jan 2027): every room in the Editor shows
 * "Unlabelled" on all three floors while the public preview /
 * landing hero and the dashboard example card show the correct
 * room names. There is NO code fix in this round — the fix is a
 * migration the owner has not decided yet — so this suite proves
 * the MECHANISM and the EXAMPLE DATA, and proves the prepared
 * migration (js/migrate-flagship-rooms.js, inert, never run) is
 * correct. It must pass on the pre-fix code AND after the
 * migration is applied; it fails only if the mechanism, the data,
 * or the migration logic is wrong.
 *
 * What it proves:
 *  (A) EXAMPLE DATA (js/data.js, EXAMPLES[0] — now the ONLY
 *      entry, the flagship): the correct room names on ALL THREE
 *      floors, asserted name by name — Ground 16 rooms, 10 named
 *      (GYM, GENERAL LAUNDRY, HELPER'S ROOM -1/-2/-3/-4,
 *      STAIRWELL, TERRACE x2, PARKING), 6 Unlabelled; First and
 *      Second 22 rooms each, 14 named (SITTING ROOM x2, BEDROOM
 *      x3, STAIRWELL x2, V/T, KITCHEN x2, DINING x2, TERRACE x2),
 *      8 Unlabelled. The roomLabels table matches the named rooms
 *      exactly, and labels.applyLabels() is idempotent on it.
 *      The 6/8 Unlabelled rooms per floor are rooms the drawing
 *      never named — never guessed — not a data defect.
 *  (B) MECHANISM, behaviourally (not by assertion): a copy opened
 *      from the OLD example data (every room 'Unlabelled', no
 *      roomLabels table — the data as it stood when the owner's
 *      copy was cloned) and then read back AFTER the example data
 *      is replaced with the new data still carries the OLD rooms.
 *      store.getProject() (the Editor's source) returns the stale
 *      snapshot; store.getExamples() (the preview's source)
 *      returns the live new data. The stored copy's id,
 *      p-mybfeh5v-eguj01, decodes to 31 Dec 2026 10:33:27 UTC —
 *      BEFORE the Stage A room-label import fix (31 Dec ~14:52
 *      UTC) and BEFORE the 1 Jan plan-drawing fix — so the copy
 *      predates both fixes. The live Editor's room COUNTS (Ground
 *      14, First 17 Unlabelled) also differ from the example's
 *      (16 / 22 rooms), a second line of evidence the stored copy
 *      is not the current data.
 *      Code paths pinned by source text (file + line-independent
 *      regexes): store.openExample() deep-clones at open time;
 *      store.getProject() reads the localStorage user project
 *      before any example fallback; the Editor route reads the
 *      project via loadProjectOrError -> getProject and renders
 *      it with NO hideUnlabelledNames, so a stored 'Unlabelled'
 *      prints literally (planview labelText = r.name); the
 *      preview reads A2S.data.EXAMPLES directly and renders with
 *      hideUnlabelledNames: true.
 *  (C) RENDER PROOF (planview.renderPlan, real renderer): the
 *      old-copy floor rendered with Editor options prints
 *      'Unlabelled' for every room (the live symptom); the new
 *      example floor rendered with preview options prints zero
 *      'Unlabelled' and every named room; the new example floor
 *      rendered with Editor options prints the named rooms plus
 *      exactly the 6/8 drawing-silent 'Unlabelled' rooms — i.e.
 *      what the Editor will show AFTER the migration.
 *  (D) PREPARED MIGRATION (js/migrate-flagship-rooms.js): dryRun
 *      reports the per-floor diff, recognises the stored copy by
 *      sourceExampleId AND by the legacy name+fingerprint path
 *      (the real copy predates sourceExampleId), refuses a
 *      non-flagship project, refuses hand labels and per-room
 *      load overrides unless explicitly overridden, detects a
 *      walls difference (rooms-only migration does NOT fix beam
 *      counts — A11), and migrate() replaces ONLY rooms +
 *      roomLabels, preserves id/name/prefs/overrides/analysis,
 *      appends one 'model' audit entry, never mutates its input,
 *      and no-ops on an already-current copy.
 *
 * FAIL-BEFORE (the mechanism, reproduced here): the suite's Part
 * B/C old-copy fixture renders 16/22/22 'Unlabelled' labels in
 * the Editor while the preview of the same floors renders the
 * names — the exact live symptom, reproduced from the code. There
 * is no code fix to fail-before against in this round: the
 * migration is BLOCKED on the owner's decision, so the suite's
 * job is to prove the diagnosis and the prepared fix, not to
 * turn green on a code change.
 *
 * Harness limits (stated, not claimed): the DOM stub has no
 * layout engine — renders are SVG strings, not a real browser;
 * the owner's ACTUAL stored copy lives in his browser's
 * localStorage and cannot be read from here, so Part B/C use a
 * fixture rebuilt from the code's own clone behaviour + the
 * decoded id timestamp + the live-observed counts, not his bytes;
 * the live-browser re-check (desktop AND 390px) must still
 * confirm the Editor rooms after the migration is decided and
 * applied. The exact old room list in his copy is therefore
 * reported as the best-supported inference, not as a verified
 * fact — the migration's dryRun reads the real copy at apply
 * time and reports the real diff before anything is written.
 *
 * How to run: node test/verify-fix-round2-w2.cjs
 * (run from ~/workspace/arch2struct/mvp.)
 */
'use strict';
globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
globalThis.requestAnimationFrame = function () { return 0; };
// --- minimal DOM stub (same pattern as verify-planview-render.cjs) ---
function decodeEntities(v) {
  return String(v).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function makeEl(tag) {
  var el = {
    tagName: (tag || 'div').toUpperCase(),
    children: [], parentNode: null,
    attributes: {}, _listeners: {},
    _html: '', className: '', disabled: false,
    value: '', type: '', checked: false, textContent: '',
    style: {}, clientWidth: 0, clientHeight: 0,
    setAttribute: function (k, v) { this.attributes[k] = String(v); if (k === 'class') this.className = String(v); },
    getAttribute: function (k) { if (k === 'class') return this.className || null; return (k in this.attributes) ? this.attributes[k] : null; },
    removeAttribute: function (k) { delete this.attributes[k]; },
    hasAttribute: function (k) { return k in this.attributes; },
    appendChild: function (c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild: function (c) { var i = this.children.indexOf(c); if (i !== -1) this.children.splice(i, 1); c.parentNode = null; return c; },
    addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    removeEventListener: function (t, fn) { var l = this._listeners[t] || []; var i = l.indexOf(fn); if (i !== -1) l.splice(i, 1); },
    click: function () { var ev = { currentTarget: this, target: this, preventDefault: function () {} }; (this._listeners.click || []).slice().forEach(function (fn) { fn(ev); }); },
    focus: function () {},
    getBoundingClientRect: function () { return { left: 0, top: 0, width: this.clientWidth || 800, height: this.clientHeight || 520, right: this.clientWidth || 800, bottom: this.clientHeight || 520 }; },
    closest: function (sel) { var n = this; while (n) { if (matchOne(n, sel)) return n; n = n.parentNode; } return null; },
    scrollIntoView: function () {},
    querySelector: function (sel) { var r = this.querySelectorAll(sel); return r.length ? r[0] : null; },
    querySelectorAll: function (sel) { return findAll(this, sel); }
  };
  Object.defineProperty(el, 'firstChild', { get: function () { return this.children[0] || null; } });
  Object.defineProperty(el, 'innerHTML', {
    get: function () { return this._html; },
    set: function (v) { this._html = String(v); this.children = []; parseHTML(String(v), this); }
  });
  return el;
}
function matchOne(el, sel) {
  if (!el || !el.tagName) return false;
  var rest = sel.trim();
  var tm = /^([A-Za-z][\w-]*|\*)/.exec(rest);
  if (tm) { if (tm[1] !== '*' && el.tagName !== tm[1].toUpperCase()) return false; rest = rest.slice(tm[0].length); }
  var im = /^#([\w-]+)/.exec(rest);
  if (im) { if (el.getAttribute('id') !== im[1]) return false; rest = rest.slice(im[0].length); }
  var cm = /^\.([\w-]+)/.exec(rest);
  if (cm) { var classes = (el.className || '').split(/\s+/); if (classes.indexOf(cm[1]) === -1) return false; rest = rest.slice(cm[0].length); }
  var am = /^\[([\w-]+)(?:="([^"]*)")?\]/.exec(rest);
  if (am) { var got = el.getAttribute(am[1]); if (got === null || got === undefined) return false; if (am[2] !== undefined && got !== am[2]) return false; rest = rest.slice(am[0].length); }
  return rest === '';
}
function findAll(root, sel) {
  var out = [];
  sel.split(',').forEach(function (part) {
    (function walk(node) {
      (node.children || []).forEach(function (c) {
        if (matchOne(c, part)) out.push(c);
        walk(c);
      });
    })(root);
  });
  return out;
}
function parseHTML(html, parent) {
  var VOID = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, param: 1, source: 1, track: 1, wbr: 1, circle: 1, rect: 1, ellipse: 1, line: 1, polyline: 1, polygon: 1, path: 1, stop: 1, use: 1 };
  var stack = [parent];
  var re = /<(\/?)([A-Za-z][\w-]*)((?:\s+[\w-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
  var last = 0, m;
  function textChunk(t) {
    if (!t) return;
    var top = stack[stack.length - 1];
    top.children.push({ nodeType: 3, textContent: t, parentNode: top, children: [] });
  }
  while ((m = re.exec(html))) {
    textChunk(html.slice(last, m.index));
    last = re.lastIndex;
    var closing = m[1] === '/', tag = m[2].toLowerCase(), attrs = m[3] || '', selfClose = m[4] === '/';
    if (closing) {
      for (var i = stack.length - 1; i > 0; i--) {
        if (stack[i].tagName === tag.toUpperCase()) { stack.length = i; break; }
      }
      continue;
    }
    var el = makeEl(tag);
    var am = /([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g, a;
    while ((a = am.exec(attrs))) {
      var v = a[2] !== undefined ? a[2] : a[3] !== undefined ? a[3] : a[4] !== undefined ? a[4] : '';
      el.setAttribute(a[1], decodeEntities(v));
      if (a[1] === 'value') el.value = decodeEntities(v);
      if (a[1] === 'type') el.type = decodeEntities(v);
      if (a[1] === 'checked') el.checked = true;
    }
    stack[stack.length - 1].appendChild(el);
    if (!selfClose && !VOID[tag]) stack.push(el);
  }
  textChunk(html.slice(last));
}
const bodyEl = makeEl('body');
const headEl = makeEl('head');
globalThis.document = {
  _listeners: {},
  getElementById: function (id) {
    var found = null;
    (bodyEl.children || []).forEach(function (c) { if (c.id === id) found = c; });
    (headEl.children || []).forEach(function (c) { if (c.id === id) found = c; });
    return found;
  },
  createElement: function (tag) { return makeEl(tag); },
  createElementNS: function (ns, tag) { return makeEl(tag); },
  head: headEl,
  body: bodyEl,
  addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
  removeEventListener: function (t, fn) { var l = this._listeners[t] || []; var i = l.indexOf(fn); if (i !== -1) l.splice(i, 1); }
};

const fs = require('fs');
const path = require('path');
const ROOT = '/home/hatch/workspace/arch2struct/mvp';
const data = require(ROOT + '/js/data.js');
const engine = require(ROOT + '/js/engine.js');
const planview = require(ROOT + '/js/planview.js');
const labels = require(ROOT + '/js/labels.js');
const migrate = require(ROOT + '/js/migrate-flagship-rooms.js');
require(ROOT + '/js/store.js');
const store = globalThis.A2S.store;

const failures = [];
const passes = [];
function check(cond, msg, detail) {
  if (cond) { passes.push(msg); console.log('  PASS  ' + msg); }
  else { failures.push(msg); console.log('  FAIL  ' + msg + (detail ? ' — ' + detail : '')); }
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function sortedNames(rooms) {
  return rooms.map(function (r) { return r.name; }).filter(function (n) { return n && n !== 'Unlabelled'; }).sort();
}
function countText(html, text) {
  var decoded = decodeEntities(html);
  var re = new RegExp('>' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '<', 'g');
  return (decoded.match(re) || []).length;
}

// --- expected room names, from the drawing's own MTEXT names -------
// (labels.js header: the drawing writes SITTING ROOM, KITCHEN,
// DINING, BEDROOM, TERRACE, HELPER'S ROOM, GYM, PARKING, GENERAL
// LAUNDRY; STAIRWELL is named from the stair flights, V/T is a
// drawing text. Rooms the drawing never named stay Unlabelled.)
const EXPECTED = [
  { fi: 0, rooms: 16, named: ['GYM', 'GENERAL LAUNDRY', "HELPER'S ROOM - 1", "HELPER'S ROOM - 2", "HELPER'S ROOM - 3", "HELPER'S ROOM - 4", 'PARKING', 'STAIRWELL', 'TERRACE', 'TERRACE'], unlabelled: 6 },
  { fi: 1, rooms: 22, named: ['BEDROOM', 'BEDROOM', 'BEDROOM', 'DINING', 'DINING', 'KITCHEN', 'KITCHEN', 'SITTING ROOM', 'SITTING ROOM', 'STAIRWELL', 'STAIRWELL', 'TERRACE', 'TERRACE', 'V/T'], unlabelled: 8 },
  { fi: 2, rooms: 22, named: ['BEDROOM', 'BEDROOM', 'BEDROOM', 'DINING', 'DINING', 'KITCHEN', 'KITCHEN', 'SITTING ROOM', 'SITTING ROOM', 'STAIRWELL', 'STAIRWELL', 'TERRACE', 'TERRACE', 'V/T'], unlabelled: 8 }
];

console.log('== Part A: example data has the correct room names, all three floors ==');
check(Array.isArray(data.EXAMPLES) && data.EXAMPLES.length === 1, 'EXAMPLES has exactly 1 entry (H8: flagship only)', 'entries: ' + (data.EXAMPLES || []).length);
var ex = data.EXAMPLES[0];
check(ex && ex.id === 'apartment-3storey', 'EXAMPLES[0] is the flagship apartment-3storey', 'id: ' + (ex && ex.id));
check(ex && ex.name === '2-Storey Apartment Block with Ground-Floor Parking', 'flagship name is the corrected 2-storey name', 'name: ' + (ex && ex.name));
EXPECTED.forEach(function (exp) {
  var floor = ex.storeys[exp.fi];
  check(floor && floor.rooms.length === exp.rooms, 'floor ' + exp.fi + ' (' + (floor && floor.name) + ') has ' + exp.rooms + ' rooms', 'got ' + ((floor && floor.rooms) || []).length);
  var got = sortedNames(floor.rooms);
  var want = exp.named.slice().sort();
  check(JSON.stringify(got) === JSON.stringify(want), 'floor ' + exp.fi + ' named rooms match the drawing exactly', 'got ' + JSON.stringify(got));
  var unl = floor.rooms.filter(function (r) { return !r.name || r.name === 'Unlabelled'; }).length;
  check(unl === exp.unlabelled, 'floor ' + exp.fi + ' has exactly ' + exp.unlabelled + ' drawing-silent (Unlabelled) rooms, no more', 'got ' + unl);
  var rl = (ex.roomLabels || {})[String(exp.fi)] || {};
  check(Object.keys(rl).length === exp.named.length, 'floor ' + exp.fi + ' roomLabels table has ' + exp.named.length + ' entries', 'got ' + Object.keys(rl).length);
  var allMatch = true;
  floor.rooms.forEach(function (r, ri) {
    var entry = rl[String(ri)];
    if (r.name && r.name !== 'Unlabelled') {
      if (!entry || (entry.custom || entry.type) !== r.name) allMatch = false;
    } else if (entry) { allMatch = false; }
  });
  check(allMatch, 'floor ' + exp.fi + ' roomLabels entries match the room names at the same index, one to one', '');
});
// Drawing-name coverage: every MTEXT name on the drawing is present.
var allNamed = [];
ex.storeys.forEach(function (s) { s.rooms.forEach(function (r) { if (r.name && r.name !== 'Unlabelled') allNamed.push(r.name); }); });
['GYM', 'GENERAL LAUNDRY', 'PARKING', 'SITTING ROOM', 'BEDROOM', 'KITCHEN', 'DINING', 'TERRACE'].forEach(function (n) {
  check(allNamed.indexOf(n) !== -1, 'drawing name "' + n + '" is present in the example data', '');
});
["HELPER'S ROOM - 1", "HELPER'S ROOM - 2", "HELPER'S ROOM - 3", "HELPER'S ROOM - 4"].forEach(function (n) {
  check(allNamed.indexOf(n) !== -1, 'drawing name "' + n + '" is present in the example data', '');
});
check(allNamed.indexOf('STAIRWELL') !== -1, 'STAIRWELL present (named from the stair flights, documented in data.js)', '');
check(allNamed.indexOf('V/T') !== -1, 'V/T present (drawing text)', '');
// applyLabels is idempotent on the example: names survive a re-apply.
{
  var c = clone(ex);
  labels.applyLabels(c);
  var same = true;
  c.storeys.forEach(function (s, fi) {
    s.rooms.forEach(function (r, ri) { if (r.name !== ex.storeys[fi].rooms[ri].name) same = false; });
  });
  check(same, 'labels.applyLabels() on the example is idempotent — names unchanged', '');
}
// The live Editor's counts differ from the example's — second line
// of evidence the stored copy is not the current data (live
// re-check 14:42 WAT: Ground "14 Unlabelled", First "17
// Unlabelled"; the example has 16 / 22 rooms per floor).
check(ex.storeys[0].rooms.length !== 14 && ex.storeys[1].rooms.length !== 17,
  'example room counts (16 / 22 / 22) differ from the live Editor counts (14 / 17) — the stored copy is older data, not this data', '');

console.log('\n== Part B: mechanism — Editor reads the stored copy, preview reads the live example ==');
// The owner's copy id decodes to its creation time (store.js newId:
// 'p-' + Date.now().toString(36) + '-' + random). 31 Dec 2026
// 10:33:27 UTC is BEFORE Stage A (room-label import fix, 31 Dec
// ~14:52 UTC) and BEFORE the 1 Jan plan-drawing fix.
{
  var ts = parseInt('mybfeh5v', 36);
  var iso = new Date(ts).toISOString();
  check(iso === '2026-12-31T10:33:27.139Z', 'stored copy id p-mybfeh5v-eguj01 decodes to 2026-12-31T10:33:27Z', 'got ' + iso);
  check(ts < Date.UTC(2026, 11, 31, 14, 52, 0), 'copy was created BEFORE the Stage A room-label import fix (31 Dec 14:52 UTC)', '');
  check(ts < Date.UTC(2027, 0, 1, 0, 0, 0), 'copy was created BEFORE the 1 Jan plan-drawing room fix', '');
}
// Behavioural proof: open a copy from OLD data, then replace the
// example data with the NEW data — the stored copy never changes.
var storedId = null;
{
  var newEx = data.EXAMPLES[0];
  var oldEx = clone(newEx);
  oldEx.storeys.forEach(function (s) { s.rooms.forEach(function (r) { r.name = 'Unlabelled'; r.type = 'Unlabelled'; }); });
  delete oldEx.roomLabels;
  globalThis.A2S.data.EXAMPLES = [oldEx];
  storedId = store.openExample('apartment-3storey');
  check(typeof storedId === 'string' && /^p-[0-9a-z]+-[0-9a-z]{6}$/.test(storedId), 'openExample() clones into a stored copy with a p-<time>-<rand> id', 'id: ' + storedId);
  // The data.js fixes land AFTER the copy was opened.
  globalThis.A2S.data.EXAMPLES = [newEx];
  var back = store.getProject(storedId);
  check(!!back && !back.builtin, 'getProject() returns the stored user copy (not the built-in template)', '');
  var allUnlabelled = back.storeys.every(function (s) { return s.rooms.every(function (r) { return r.name === 'Unlabelled'; }); });
  check(allUnlabelled, 'stored copy STILL has every room Unlabelled after the example data changed', '');
  check(!back.roomLabels || Object.keys(back.roomLabels).length === 0, 'stored copy has NO roomLabels table (the 1 Jan table never reached it)', '');
  // views-public.js getExamples() returns A2S.data.EXAMPLES
  // directly (no store function of that name exists) — read the
  // same live array the preview reads.
  var live = globalThis.A2S.data.EXAMPLES[0];
  check(live && live.storeys[0].rooms.some(function (r) { return r.name === 'GYM'; }), 'getExamples() (the preview source) returns the NEW data with GYM named', '');
  check(store.getProject('apartment-3storey') && store.getProject('apartment-3storey').builtin === true,
    'getProject() on the template id returns the built-in example, never a stored copy', '');
  // labels.applyLabels re-applies ONLY stored labels: the old copy
  // stays Unlabelled, the new example keeps its names.
  labels.applyLabels(back);
  var stillUnlabelled = back.storeys.every(function (s) { return s.rooms.every(function (r) { return r.name === 'Unlabelled'; }); });
  check(stillUnlabelled, 'applyLabels() on the old copy changes nothing — there are no stored labels to re-apply', '');
}
// Code paths, pinned by source text (file + line-independent).
function src(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
check(/function openExample\(id\)[\s\S]{0,400}?clone\(ex\)/.test(src('js/store.js')), 'code path: store.openExample() deep-clones the example at open time (store.js)', '');
check(/function getProject\(id\)[\s\S]{0,500}?readUserProjects\(\)/.test(src('js/store.js')), 'code path: store.getProject() reads the localStorage user project first (store.js)', '');
check(/function loadProjectOrError[\s\S]{0,300}?storeAPI\(\)\.getProject\(ctx\.params\.id\)/.test(src('js/views-app.js')), 'code path: Editor route loads via loadProjectOrError -> getProject (views-app.js)', '');
check(!/renderPlan\(svg, wbEffectiveFloor\(project, state\.floor\), lay, \{[\s\S]{0,2000}?hideUnlabelledNames/.test(src('js/views-app.js')), 'code path: Editor renderPlan call passes NO hideUnlabelledNames (views-app.js)', '');
check(/function getExamples\(\)[\s\S]{0,200}?A2S\.data\.EXAMPLES/.test(src('js/views-public.js')), 'code path: preview getExamples() reads live A2S.data.EXAMPLES (views-public.js)', '');
check(/renderPlan\(planSvg, floors\[fi\], layouts\[fi\], \{[^}]*hideUnlabelledNames: true/.test(src('js/views-public.js')), 'code path: preview renderPlan passes hideUnlabelledNames: true (views-public.js)', '');
check(/labelText = r\.name \|\| r\.type/.test(src('js/planview.js')), 'code path: planview draws r.name verbatim, so a stored Unlabelled prints "Unlabelled" (planview.js)', '');
check(/function openExampleOnce[\s\S]{0,800}?return \{ id: existing\.id, existing: true \}/.test(src('js/views-app.js')), 'code path: openExampleOnce() returns the EXISTING copy instead of re-cloning (views-app.js)', '');
check(/function migrateStaleExampleNames/.test(src('js/views-app.js')), 'precedent: migrateStaleExampleNames() exists (name-only migration, rooms untouched)', '');

console.log('\n== Part C: render proof — old copy vs new example, Editor vs preview options ==');
function fakeSvg(w, h) {
  var svg = makeEl('svg');
  svg.clientWidth = w; svg.clientHeight = h;
  return svg;
}
function renderFloor(floor, opts) {
  var lay = engine.generateLayout(floor, data.defaultPrefs());
  var svg = fakeSvg(987, 379);
  planview.renderPlan(svg, floor, lay, Object.assign({ interactive: false, controls: false, height: 379 }, opts || {}));
  return svg.innerHTML || '';
}
{
  // The old-copy fixture: current geometry, every name stripped,
  // no roomLabels — the data as it stood when the copy was cloned.
  var oldEx = clone(ex);
  oldEx.storeys.forEach(function (s) { s.rooms.forEach(function (r) { r.name = 'Unlabelled'; r.type = 'Unlabelled'; }); });
  delete oldEx.roomLabels;
  EXPECTED.forEach(function (exp) {
    var oldHtml = renderFloor(oldEx.storeys[exp.fi], {});
    check(countText(oldHtml, 'Unlabelled') === exp.rooms, 'EDITOR opts, OLD copy floor ' + exp.fi + ': all ' + exp.rooms + ' rooms print "Unlabelled" (the live symptom)', 'count: ' + countText(oldHtml, 'Unlabelled'));
    check(countText(oldHtml, 'GYM') === 0 && countText(oldHtml, 'SITTING ROOM') === 0, 'EDITOR opts, OLD copy floor ' + exp.fi + ': no named room prints at all', '');
    var prevHtml = renderFloor(ex.storeys[exp.fi], { hideUnlabelledNames: true });
    check(countText(prevHtml, 'Unlabelled') === 0, 'PREVIEW opts, NEW example floor ' + exp.fi + ': zero "Unlabelled" texts', '');
    exp.named.forEach(function (n) {
      check(countText(prevHtml, n) >= 1, 'PREVIEW opts, NEW example floor ' + exp.fi + ': "' + n + '" prints', '');
    });
    var edHtml = renderFloor(ex.storeys[exp.fi], {});
    check(countText(edHtml, 'Unlabelled') === exp.unlabelled, 'EDITOR opts, NEW example floor ' + exp.fi + ': exactly the ' + exp.unlabelled + ' drawing-silent rooms print "Unlabelled" (what migration delivers)', 'count: ' + countText(edHtml, 'Unlabelled'));
    exp.named.forEach(function (n) {
      check(countText(edHtml, n) >= 1, 'EDITOR opts, NEW example floor ' + exp.fi + ': "' + n + '" prints after migration', '');
    });
  });
}

console.log('\n== Part D: prepared migration — dryRun + migrate (inert, never applied here) ==');
function flagshipCopyFixture() {
  // A stored copy as the real one is shaped: cloned from the OLD
  // data (all Unlabelled, no roomLabels), then renamed by the
  // existing name migration — no sourceExampleId (it predates it),
  // current name, same walls as the example (legacy fingerprint).
  var c = clone(ex);
  c.id = 'p-mybfeh5v-eguj01';
  c.name = '2-Storey Apartment Block with Ground-Floor Parking';
  c.status = 'Draft';
  c.prefs = data.defaultPrefs();
  c.overrides = { movedColumns: { C30: { x: 1, y: 2 } }, designOverrides: { 'beam:0:B17': { depth: 500 } } };
  c.analysis = { settings: { floorUses: ['parking-F', 'dwelling', 'dwelling'], stairUse: 'shared-stair', engineerName: 'B. K. Ayomide' } };
  c.audit = [{ at: '2026-12-31T10:33:27.139Z', by: 'engineer', kind: 'import', text: 'Opened a copy of "2-Storey Apartment Block with Ground-Floor Parking"' }];
  c.storeys.forEach(function (s) { s.rooms.forEach(function (r) { r.name = 'Unlabelled'; r.type = 'Unlabelled'; }); });
  delete c.roomLabels;
  delete c.sourceExampleId;
  return c;
}
{
  var stored = flagshipCopyFixture();
  var dry = migrate.dryRun(stored, ex);
  check(dry.isFlagshipCopy === true, 'dryRun recognises the stored copy via the legacy name+fingerprint path (no sourceExampleId)', '');
  check(dry.blocked.length === 0, 'dryRun on a clean old copy has NO blockers', 'blocked: ' + JSON.stringify(dry.blocked));
  check(dry.perFloor.length === 3, 'dryRun reports all three floors', '');
  check(dry.perFloor[0].roomsBefore === 16 && dry.perFloor[0].roomsAfter === 16, 'dryRun floor 0: 16 rooms before and after (same geometry, names only)', '');
  check(dry.perFloor[0].namedBefore === 0 && dry.perFloor[0].namedAfter === 10, 'dryRun floor 0: 0 named before, 10 named after', '');
  check(dry.perFloor[1].namedBefore === 0 && dry.perFloor[1].namedAfter === 14, 'dryRun floor 1: 0 named before, 14 named after', '');
  check(dry.perFloor[2].namedBefore === 0 && dry.perFloor[2].namedAfter === 14, 'dryRun floor 2: 0 named before, 14 named after', '');
  check(dry.wallsDiffer === false && dry.stairsDiffer === false, 'dryRun: walls and stairs identical in this fixture (rooms-only change)', '');
  check(dry.handLabels.length === 0 && dry.roomUseOverrides.length === 0, 'dryRun: no hand labels, no per-room load overrides in this fixture', '');
  // The example's own entries (incl. STAIRWELL) are never "hand".
  check(migrate.findHandLabels(clone(ex), ex).length === 0, 'findHandLabels(example, example) is empty — STAIRWELL/V/T are example-supplied, not hand work', '');
  var res = migrate.migrate(stored, ex, {});
  check(res.changed === true, 'migrate() changes the old copy', '');
  check(res.project && res.project.id === 'p-mybfeh5v-eguj01', 'migrate() keeps the stored copy id', '');
  check(res.project && res.project.name === stored.name, 'migrate() keeps the stored copy name', '');
  check(res.project && JSON.stringify(res.project.storeys.map(function (s) { return s.rooms; })) === JSON.stringify(ex.storeys.map(function (s) { return s.rooms; })), 'migrate() rooms deep-equal the example rooms on all floors', '');
  check(res.project && JSON.stringify(res.project.roomLabels) === JSON.stringify(ex.roomLabels), 'migrate() roomLabels deep-equal the example roomLabels', '');
  check(res.project && JSON.stringify(res.project.overrides) === JSON.stringify(stored.overrides), 'migrate() preserves overrides (moved columns, design overrides)', '');
  check(res.project && JSON.stringify(res.project.analysis) === JSON.stringify(stored.analysis), 'migrate() preserves analysis settings', '');
  check(res.project && JSON.stringify(res.project.prefs) === JSON.stringify(stored.prefs), 'migrate() preserves prefs', '');
  check(res.project && res.project.audit.length === stored.audit.length + 1, 'migrate() appends exactly one audit entry', '');
  var last = res.project.audit[res.project.audit.length - 1];
  check(last.kind === 'model' && /Migrated room data/.test(last.text) && last.by === 'B. K. Ayomide', 'audit entry is kind model, names the migration, and carries the engineer name', 'text: ' + last.text);
  check(stored.storeys[0].rooms[0].name === 'Unlabelled', 'migrate() does NOT mutate its input — the stored fixture is still Unlabelled', '');
  // Idempotent: migrating the migrated copy is a no-op.
  var res2 = migrate.migrate(res.project, ex, {});
  check(res2.changed === false && res2.report.alreadyCurrent === true, 'migrate() on an already-current copy is a no-op', '');
  // Refusals.
  var other = clone(ex); other.id = 'p-other-123456'; other.name = "Somebody else's bungalow";
  other.storeys[0].walls = other.storeys[0].walls.slice(0, 5);
  var dryOther = migrate.dryRun(other, ex);
  check(dryOther.isFlagshipCopy === false && dryOther.blocked.length > 0, 'dryRun refuses a non-flagship project', 'blocked: ' + JSON.stringify(dryOther.blocked));
  check(migrate.migrate(other, ex, {}).changed === false, 'migrate() refuses a non-flagship project', '');
  check(migrate.migrate(stored, { id: 'bungalow', storeys: [] }, {}).changed === false, 'migrate() refuses a non-flagship example', '');
  // Hand label: refuses by default, proceeds only with the opt-in.
  var hand = flagshipCopyFixture();
  hand.roomLabels = { '0': { '0': { type: 'Bedroom', custom: 'Guest Room', prev: { type: 'Unlabelled', name: 'Unlabelled' } } } };
  var dryHand = migrate.dryRun(hand, ex);
  check(dryHand.handLabels.length === 1 && dryHand.handLabels[0].shown === 'Guest Room', 'dryRun finds the hand label "Guest Room"', '');
  check(dryHand.blocked.length > 0 && migrate.migrate(hand, ex, {}).changed === false, 'migrate() REFUSES when a hand label would be lost', '');
  var handOk = migrate.migrate(hand, ex, { allowHandLabelLoss: true });
  check(handOk.changed === true && /hand label/.test(handOk.project.audit[handOk.project.audit.length - 1].text), 'migrate() with allowHandLabelLoss proceeds and records the loss in the audit', '');
  // Per-room load override: refuses by default, proceeds only with the opt-in.
  var ru = flagshipCopyFixture();
  ru.analysis.settings.roomUses = { '0': { '3': 'dwelling' } };
  var dryRu = migrate.dryRun(ru, ex);
  check(dryRu.roomUseOverrides.length === 1 && dryRu.blocked.length > 0, 'dryRun finds the per-room load override and blocks', '');
  check(migrate.migrate(ru, ex, {}).changed === false, 'migrate() REFUSES when a per-room load override would misalign', '');
  var ruOk = migrate.migrate(ru, ex, { dropRoomUseOverrides: true });
  check(ruOk.changed === true && ruOk.project.analysis.settings.roomUses === undefined, 'migrate() with dropRoomUseOverrides proceeds and drops the overrides', '');
  // Walls differ: reported, NOT a refusal — but the report says
  // plainly that beam counts will not change (A11 stays open).
  // The fixture is stamped with sourceExampleId so identity does
  // not rest on the wall-count fingerprint (which the truncation
  // itself breaks — see the next check).
  var walled = flagshipCopyFixture();
  walled.sourceExampleId = 'apartment-3storey';
  walled.storeys[0].walls = walled.storeys[0].walls.slice(0, 20);
  var dryW = migrate.dryRun(walled, ex);
  check(dryW.isFlagshipCopy === true, 'dryRun still recognises the copy by sourceExampleId when walls differ', '');
  check(dryW.wallsDiffer === true && dryW.blocked.length === 0, 'dryRun reports differing walls without blocking', '');
  check(dryW.warnings.some(function (w) { return /beam counts/.test(w); }), 'dryRun warns that a rooms-only migration does NOT fix beam counts (A11)', '');
  var walledRes = migrate.migrate(walled, ex, {});
  check(walledRes.changed === true, 'migrate() still migrates rooms when walls differ (walls untouched)', '');
  check(walledRes.project.storeys[0].walls.length === 20, 'migrate() leaves the stored walls exactly as they were', '');
  // Without sourceExampleId, a walls-differing copy is NOT
  // recognised — the legacy fingerprint IS the wall count. The
  // apply step therefore identifies the real copy by its id
  // (p-mybfeh5v-eguj01), not by fingerprint; if the real copy
  // was never stamped, the owner confirms the id first.
  var walledUnstamped = flagshipCopyFixture();
  walledUnstamped.storeys[0].walls = walledUnstamped.storeys[0].walls.slice(0, 20);
  var dryWu = migrate.dryRun(walledUnstamped, ex);
  check(dryWu.isFlagshipCopy === false && dryWu.blocked.length > 0, 'dryRun does NOT recognise an unstamped copy whose walls differ (fingerprint fails) — identity must come from the id', '');
  // sourceExampleId path also recognised.
  var stamped = flagshipCopyFixture();
  stamped.sourceExampleId = 'apartment-3storey';
  stamped.name = 'Renamed by the owner';
  check(migrate.dryRun(stamped, ex).isFlagshipCopy === true, 'dryRun recognises the copy by sourceExampleId even after a rename', '');
}

console.log('\n' + passes.length + ' passed, ' + failures.length + ' failed');
if (failures.length) { console.log('FAILED:'); failures.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }
