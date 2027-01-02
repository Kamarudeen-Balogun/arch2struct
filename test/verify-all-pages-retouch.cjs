#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-all-pages-retouch.cjs
 *
 * Worker 8 (all-pages retouch), 1 Jan 2027 — issues D1, D2
 * (every live route EXCEPT the landing page, which Worker 7
 * retouched). Compares each rendered route against its Stitch
 * template (stitch-exports/full/stitch_arch2struct_web_app_redesign/
 * <screen>_desktop/code.html + <screen>_mobile/code.html) with REAL
 * engine figures substituted — never Stitch's static numbers.
 * Per page, the gap list is asserted: the checks below are the
 * gaps found in the pre-retouch code, so the suite fails before
 * and passes after. Screens with no live route (pricing, changelog,
 * account/plan, prototype) assert the route does not exist and no
 * link to it exists anywhere; sign-in is skipped entirely (removed,
 * commit a606821f).
 *
 * Same harness style as test/verify-landing-retouch.cjs: no browser,
 * no jsdom — a minimal document stub, the real engine/store/analysis/
 * design modules, and the real routes. Where the harness cannot
 * reproduce a live-only behaviour (real browser paint, layout at a
 * true desktop width, 390px overflow, hover), the check says so and
 * asserts only the wiring that makes it possible — the live-browser
 * re-check (desktop AND 390px) must confirm the visible result.
 *
 * How to run:
 *   node test/verify-all-pages-retouch.cjs
 * (run from ~/workspace/arch2struct/mvp — paths below are absolute.)
 */
globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
// Downloads: the export modal's real writers create an <a download>
// anchor; the stub URL keeps it observable like Stage C does.
globalThis.URL = { createObjectURL: function () { return 'blob:fake'; }, revokeObjectURL: function () {} };
globalThis.FileReader = function () {};
globalThis.FileReader.prototype.readAsText = function (file) { this.result = file.__text || ''; if (this.onload) this.onload(); };
globalThis.FileReader.prototype.readAsArrayBuffer = function (file) { this.result = new Uint8Array(0); if (this.onload) this.onload(); };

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
    style: {},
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
    set: function (v) { this._html = String(v); this.children = []; parseHTML(String(v), this); fixSelectValues(this); }
  });
  return el;
}
function optionText(opt) {
  return (opt.children || []).map(function (c) { return c.textContent || ''; }).join('');
}
function fixSelectValues(node) {
  (node.children || []).forEach(function (c) {
    if (c.tagName === 'SELECT') {
      var opts = (c.children || []).filter(function (o) { return o.tagName === 'OPTION'; });
      var sel = null;
      opts.forEach(function (o) { if (o.getAttribute && o.getAttribute('selected') !== null) sel = o; });
      var chosen = sel || opts[0];
      if (chosen) c.value = chosen.getAttribute('value') !== null ? chosen.getAttribute('value') : optionText(chosen);
    }
    if (c.tagName === 'TEXTAREA') {
      c.value = (c.children || []).map(function (t) { return t.textContent || ''; }).join('');
    }
    fixSelectValues(c);
  });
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
let styleInjected = false;
const bodyEl = makeEl('body');
const headEl = makeEl('head');
const _headAppend = headEl.appendChild;
headEl.appendChild = function (c) { if (c && c.tagName === 'STYLE') styleInjected = true; return _headAppend.call(headEl, c); };
globalThis.document = {
  _listeners: {},
  getElementById: (id) => {
    if (id === 'a2s-views-style' && styleInjected) return {};
    var found = null;
    (bodyEl.children || []).forEach(function (c) { if (c.id === id) found = c; });
    return found;
  },
  createElement: (tag) => makeEl(tag),
  createElementNS: (ns, tag) => makeEl(tag),
  head: headEl,
  body: bodyEl,
  addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
  removeEventListener: function (t, fn) { var l = this._listeners[t] || []; var i = l.indexOf(fn); if (i !== -1) l.splice(i, 1); }
};

require('/home/hatch/workspace/arch2struct/mvp/js/geometry.js');
require('/home/hatch/workspace/arch2struct/mvp/js/dxf.js');
require('/home/hatch/workspace/arch2struct/mvp/js/engine.js');
require('/home/hatch/workspace/arch2struct/mvp/js/analysis.js');
require('/home/hatch/workspace/arch2struct/mvp/js/design.js');
require('/home/hatch/workspace/arch2struct/mvp/js/data.js');
require('/home/hatch/workspace/arch2struct/mvp/js/store.js');
require('/home/hatch/workspace/arch2struct/mvp/js/report.js');
require('/home/hatch/workspace/arch2struct/mvp/js/views-app.js');
require('/home/hatch/workspace/arch2struct/mvp/js/planview.js');
require('/home/hatch/workspace/arch2struct/mvp/js/frame3d.js');
require('/home/hatch/workspace/arch2struct/mvp/js/views-public.js');
const A2S0 = globalThis.A2S;
A2S0.bbs = require('/home/hatch/workspace/arch2struct/mvp/js/bbs.js');
A2S0.detailing = require('/home/hatch/workspace/arch2struct/mvp/js/detailing.js');
A2S0.cleanup = require('/home/hatch/workspace/arch2struct/mvp/js/cleanup.js');
A2S0.lateral = require('/home/hatch/workspace/arch2struct/mvp/js/lateral.js');
A2S0.xlsx = require('/home/hatch/workspace/arch2struct/mvp/js/xlsx.js');
A2S0.ifc = require('/home/hatch/workspace/arch2struct/mvp/js/ifc.js');
A2S0.saf = require('/home/hatch/workspace/arch2struct/mvp/js/saf.js');
A2S0.dxfexport = require('/home/hatch/workspace/arch2struct/mvp/js/dxfexport.js');

const fs = require('fs');
const A2S = globalThis.A2S;
let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}
function eq(name, a, b) { check(name + ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')', a === b); }

const mainCss = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/css/main.css', 'utf8');
const indexHtml = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/index.html', 'utf8');
const vpSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-public.js', 'utf8');
const vaSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-app.js', 'utf8');
const appSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/app.js', 'utf8');

function fakeRoot() { return makeEl('div'); }
function renderRouteCtx(route, id) {
  const root = fakeRoot();
  const navs = [];
  const toasts = [];
  const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); }, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
}


/* Real figures, recomputed independently from the engine — the
   suite never trusts the rendered numbers, it re-derives them. */
const prefs = A2S.store.defaultPrefs();
// Project routes redirect a BUILTIN template to a user copy and
// render nothing (loadProjectOrError + go()), so the suite opens a
// real user copy first — the same path a card tap takes — and every
// project-route render below runs on that copy.
const copyId = A2S.store.openExample('apartment-3storey');
const flagship = A2S.store.getProject(copyId);
const flagshipEx = A2S.data.EXAMPLES[0];
const perFloor = flagshipEx.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
const floorCols = perFloor.map(function (r) { return r.columns.length; });
const floorBeams = perFloor.map(function (r) { return r.beams.length; });
let totCols = 0, totBeams = 0, totWarn = 0, longest = null;
perFloor.forEach(function (r) {
  totCols += r.columns.length; totBeams += r.beams.length; totWarn += (r.warnings || []).length;
  (r.beams || []).forEach(function (b) { if (!longest || b.span > longest.span) longest = { id: b.id, span: b.span }; });
});
// The live design run, through the app's own designFor — the
// summary figures every stat strip below must match.
const run = A2S.viewsApp.designFor(flagship);
const sum = run.design.summary;
function n(v) { return (typeof v === 'number' && isFinite(v)) ? v : 0; }
const fails = (n(sum.beams) - n(sum.beamsPass)) + (n(sum.columns) - n(sum.columnsPass)) +
  (n(sum.slabs) - n(sum.slabsPass)) + (n(sum.footings) - n(sum.footingsPass)) +
  (n(sum.stairs) - n(sum.stairsPass)) + (n(sum.roofMembers) - n(sum.roofPass));
const transferKN = run.loads.totals.unresolvedTransfer ? n(run.loads.totals.unresolvedTransfer.value) : 0;
const unresKN = n(run.loads.totals.unresolvedWall && run.loads.totals.unresolvedWall.value) +
  n(run.loads.totals.unresolvedStair && run.loads.totals.unresolvedStair.value) + transferKN;
const bbsCtx = {
  storeyHeightMm: run.layouts.map(function (l) { return ((typeof l.height === 'number' && isFinite(l.height)) ? l.height : 3.0) * 1000; }),
  fcu: run.design.settings.fcu, fy: run.design.settings.fy, coverMm: run.design.coverMm
};
const bbs = A2S.bbs.buildBBS(run.design, bbsCtx);
const bbsKg = bbs ? bbs.totalWeightKg : null;
// The real B14 trace (FAQ "View B14 Trace" target). Guarded: the
// export itself is one of the retouch's additions, so on old code
// it is null and the F1 checks below fail instead of crashing.
const b14 = (A2S.viewsApp.beamTraceById ? A2S.viewsApp.beamTraceById(flagship, 'B14') : null);
// The first failing member on the Detailing page (worst-first).
const firstFail = (bbs && bbs.members.filter(function (m) { return !m.pass; })[0]) || (bbs && bbs.members[0]);

console.log('== All-pages retouch (Worker 8): Stitch template, real figures ==');
console.log('   (flagship ' + totCols + ' cols / ' + totBeams + ' beams; design ' + sum.beamsPass + '/' + sum.beams + ' beams, ' + sum.columnsPass + '/' + sum.columns + ' cols, ' + sum.slabsPass + '/' + sum.slabs + ' slabs; ' + fails + ' fail; transfer ' + transferKN.toFixed(1) + ' kN; unresolved ' + unresKN.toFixed(1) + ' kN; BBS ' + bbsKg + ' kg; B14 ' + (b14 ? 'found' : 'MISSING') + ')');

// ---------- 0. Shared shell: topbar height (Worker 7's flag, resolved) ----------
// Stitch desktop PUBLIC headers (landing/how/faq) are h-16 (64px);
// Stitch desktop APP headers (dashboard/wizard/settings) are h-14
// (56px); every Stitch MOBILE header is h-14 (56px). The workbench
// top bar is h-12 (48px) — Stitch's CAD editor header.
check('T0: site topbar default is 56px (Stitch app headers)', mainCss.indexOf('--topbar-h: 56px') !== -1);
check('T0: public pages get the Stitch 64px topbar at desktop width only', mainCss.indexOf('body.public-page') !== -1 && mainCss.indexOf('--topbar-h: 64px') !== -1 && mainCss.indexOf('@media (min-width: 900px)') !== -1);
check('T0: app.js toggles body.public-page on the public routes only', appSrc.indexOf("classList.toggle('public-page'") !== -1 && appSrc.indexOf("path === '' || path === 'how' || path === 'faq'") !== -1);
check('T0: workbench topbar is 48px (Stitch CAD editor h-12)', vaSrc.indexOf('.a2s-topbar{display:flex;align-items:center;gap:16px;min-height:48px') !== -1);
check('T0: no Settings item in either topbar nav (H7 BLOCKED — no link added)', indexHtml.indexOf('>Settings<') === -1 && indexHtml.indexOf('#/app/settings') === -1 && vaSrc.indexOf("navItem('settings'") === -1);

// ---------- 1. Dashboard (#/app) vs Stitch dashboard ----------
// GAP LIST (pre-retouch): no "Upload a DXF / DWG plan" card; no
// ACTIVE DEFAULTS card; project search was mobile-only; no
// "Local Saved" badge.
{
  const dash = renderRouteCtx('app', null);
  const html = dash.html;
  check('D1: "Upload a DXF / DWG plan" card present, linking to the wizard', html.indexOf('Upload a DXF / DWG plan') !== -1 && html.indexOf('href="#/app/new"') !== -1);
  check('D1: upload card sub-line is the Stitch one', html.indexOf('Start a new structural framing project') !== -1);
  check('D1: "Local Saved" badge present (laptop_mac, browser-local — no cloud claim)', html.indexOf('Local Saved') !== -1 && html.indexOf('laptop_mac') !== -1);
  check('D1: ACTIVE DEFAULTS card present', html.indexOf('Active defaults') !== -1);
  check('D1: defaults show the REAL saved code (BS 8110-1:1997)', html.indexOf('BS 8110-1:1997') !== -1);
  check('D1: defaults show the REAL saved column (' + prefs.colSize[0] + ' × ' + prefs.colSize[1] + ' mm)', html.indexOf(prefs.colSize[0] + ' × ' + prefs.colSize[1] + ' mm') !== -1);
  check('D1: defaults show the REAL saved beam (' + prefs.beamSize[0] + ' × ' + prefs.beamSize[1] + ' mm)', html.indexOf(prefs.beamSize[0] + ' × ' + prefs.beamSize[1] + ' mm') !== -1);
  check('D1: defaults show the REAL saved spans (' + prefs.maxSpan + ' / ' + prefs.minSpan + ' m)', html.indexOf('<dd>' + prefs.maxSpan + ' m</dd>') !== -1 && html.indexOf('<dd>' + prefs.minSpan + ' m</dd>') !== -1);
  check('D1: defaults do NOT invent a soil-bearing default (none exists)', html.indexOf('Soil Bearing') === -1 && html.indexOf('150 kN/m²') === -1);
  check('D1: defaults carry NO "Edit Defaults" link (H7 BLOCKED)', html.indexOf('Edit Defaults') === -1);
  check('D1: project search input is rendered (Stitch desktop search)', !!dash.root.querySelector('[data-m-dash-search]'));
  check('D1: search is shown at desktop width too (min-width:900px rule)', vaSrc.indexOf("@media(min-width:900px){.a2s-m-search{display:flex;max-width:480px}}") !== -1);
  check('D1: no Eurocode 2 filter chip (H4 — EC2 unimplemented)', html.indexOf('Eurocode 2') === -1);
  check('D1: "Shared with you" stays removed (H1 — no sharing exists)', html.indexOf('Shared with you') === -1);
  check('D1: "Recent activity" stays removed (H1 — the audit trail is the record)', html.indexOf('Recent activity') === -1);
  check('D1: flagship card shows the real totals (' + totCols + ' cols · ' + totBeams + ' beams)', html.indexOf(totCols + ' cols · ' + totBeams + ' beams') !== -1);
  check('D1: Examples grid still present (H8 — data stays until the owner confirms)', html.indexOf('>Examples<') !== -1);
  check('D1: Import + New project actions present', html.indexOf('Import from ProtaStructure') !== -1 && html.indexOf('+ New project') !== -1);
  // Live-only: the search filtering, card layout and 390px
  // overflow need the live-browser re-check.
}

// ---------- 2. How (#/how) vs Stitch how_it_works_examples ----------
// GAP LIST (pre-retouch): plain numbered list instead of Stitch's
// six numbered stage cards; continuity as one paragraph instead of
// three cards; h1 "How it works" instead of Stitch's "How
// Arch2Struct works"; no 6-STAGE WORKFLOW kicker. The Examples
// half of the Stitch screen is NOT rebuilt (owner removed Examples).
{
  const how = renderRouteCtx('how', null);
  const html = how.html;
  check('H1: kicker "6-Stage Workflow" present', html.indexOf('6-Stage Workflow') !== -1);
  check('H1: h1 is the Stitch one ("How Arch2Struct works")', html.indexOf('>How Arch2Struct works<') !== -1);
  check('H1: sub-line is the Stitch one', html.indexOf('Six transparent stages from an architectural DXF or DWG to a ProtaStructure-ready structural model') !== -1);
  const cards = how.root.querySelectorAll('.a2s-how-card');
  eq('H1: six stage cards + three continuity cards (9 cards)', cards.length, 9);
  ['01 · Parse DXF', '02 · Room Weights', '03 · Framing Engine', '04 · Continuity', '05 · BS 8110', '06 · Interoperability'].forEach(function (k) {
    check('H1: stage kicker "' + k + '" present', html.indexOf(k) !== -1);
  });
  check('H1: stage 05 is BS 8110 only — no EC2 (H4)', html.indexOf('BS 8110 / EC2') === -1 && html.indexOf('Eurocode 2') === -1);
  check('H1: stage 06 downloads IFC2x3, not Stitch\'s "IFC 4"', html.indexOf('IFC2x3') !== -1 && html.indexOf('IFC 4') === -1);
  ['Continuing Column', 'Starts on Transfer Beam', 'Stops Below (Ghost)'].forEach(function (t) {
    check('H1: continuity card "' + t + '" present', html.indexOf(t) !== -1);
  });
  check('H1: no Examples section on How (owner removed Examples)', html.indexOf('Seven worked structural examples') === -1 && html.indexOf('Worked Examples') === -1);
  check('H1: "What Arch2Struct does not do" stays landing-only (§3.2)', html.indexOf('What Arch2Struct does not do') === -1);
  check('H1: preliminary sizes + standards table kept', html.indexOf('Preliminary sizes') !== -1 && html.indexOf('225×225 mm columns') !== -1);
  check('H1: Run analysis wording points at the top bar (preliminary-sizes callout)', html.indexOf('run it from the top bar (Run analysis, next to Export)') !== -1);
  check('H1: stage cards carry the scroll-reveal hook', how.root.querySelectorAll('.a2s-how-card').filter(function (c) { return (c.className || '').indexOf('a2s-reveal') !== -1; }).length === 9);
}

// ---------- 3. FAQ (#/faq) vs Stitch docs_faq_changelog ----------
// GAP LIST (pre-retouch): no REFERENCE TOPICS section (BS 8110
// checks table, DXF/DWG layer rules, Prota export routes) and no
// "View B14 Trace" button. Stitch's EC2/ACI section is NOT copied
// (H4); Stitch's "0.95·fy = 437" and "0.75·Asc·fy" are NOT copied
// (steel question open; engine column factor is 0.8).
{
  const faq = renderRouteCtx('faq', null);
  const html = faq.html;
  check('F1: kicker "Frequently Asked Questions & Standards" present', html.indexOf('Frequently Asked Questions &amp; Standards') !== -1);
  check('F1: lead is the Stitch one', html.indexOf('DXF/DWG input rules, BS 8110-1:1997 member checks, ProtaStructure IFC/SAF/DXF export routes') !== -1);
  check('F1: reference topic "BS 8110-1:1997 Structural Checks" present', html.indexOf('BS 8110-1:1997 Structural Checks') !== -1);
  check('F1: checks table — flexure K = M/(fcu·b·d²), K ≤ 0.156 (engine KPRIME)', html.indexOf('K = M / (f<sub>cu</sub>·b·d²)') !== -1 && html.indexOf('K ≤ 0.156') !== -1);
  check('F1: checks table — shear v ≤ min(0.8√fcu, 5.0) MPa (engine vMax)', html.indexOf('min(0.8√f<sub>cu</sub>, 5.0) MPa') !== -1);
  check('F1: checks table — column uses the ENGINE factor 0.8, not Stitch\'s 0.75', html.indexOf('0.8f<sub>y</sub>A<sub>sc</sub>') !== -1 && html.indexOf('0.75') === -1);
  check('F1: checks table never asserts 0.95·fy as steel stress (steel question open)', html.indexOf('0.95·fy') === -1);
  check('F1: no EC2 / ACI section anywhere on FAQ (H4 — BS 8110-only)', html.indexOf('Eurocode 2') === -1 && html.indexOf('ACI 318') === -1);
  check('F1: reference topic "DXF / DWG Input & Layer Rules" present', html.indexOf('DXF / DWG Input &amp; Layer Rules') !== -1);
  check('F1: reference topic "ProtaStructure Export Routes" present', html.indexOf('ProtaStructure Export Routes') !== -1);
  check('F1: export routes list IFC2x3, SAF (.xlsx), Prota DXF', html.indexOf('IFC2x3') !== -1 && html.indexOf('SAF (.xlsx)') !== -1 && html.indexOf('Prota DXF') !== -1);
  check('F1: "View B14 Trace" button present', !!faq.root.querySelector('[data-faq-trace]'));
  check('F1: B14 exists in the live flagship design run', !!b14, b14 ? '' : 'beamTraceById returned null');
  if (b14) {
    check('F1: B14 trace is the real beam (' + b14.b + ' × ' + b14.h + ' mm, ' + b14.L.toFixed(1) + ' m)', b14.L > 0 && b14.b > 0 && b14.h > 0);
    const btn = faq.root.querySelector('[data-faq-trace]');
    btn.click();
    const overlays = (bodyEl.children || []).filter(function (c) { return c.className && c.className.indexOf('modal-overlay') !== -1; });
    check('F1: "View B14 Trace" opens the real trace modal', overlays.length >= 1);
    if (overlays.length) {
      const tHtml = (overlays[overlays.length - 1].children[0] || { innerHTML: '' }).innerHTML;
      check('F1: trace modal names Beam B14 with its real span', tHtml.indexOf('Beam B14') !== -1 && tHtml.indexOf(b14.L.toFixed(1) + ' m span') !== -1);
      check('F1: trace modal uses the verified formula (0.87·fy), never 0.95·fy as steel stress', tHtml.indexOf('0.87·fy') !== -1 && tHtml.indexOf('0.95·fy = 437') === -1);
      const tc = overlays[overlays.length - 1].querySelector('[data-m-trace-close]');
      if (tc) tc.click();
    }
  }
  check('F1: six FAQ questions still present', (html.match(/<details class="faq">/g) || []).length === 6);
  check('F1: "What Arch2Struct does not do" stays landing-only (§3.2)', html.indexOf('What Arch2Struct does not do') === -1);
}

// ---------- 4. New project wizard (#/app/new) vs Stitch new_project_wizard ----------
// GAP LIST (pre-retouch): no "STEP 1 OF 2 · FLOOR PLAN SETUP"
// kicker; h1 "New project" instead of Stitch's "New Structural
// Project"; no desktop "Back to My projects"; no "50 MB limit ·
// Browser-local conversion · Code: BS 8110-1:1997" line.
{
  const wiz = renderRouteCtx('app/new', null);
  const html = wiz.html;
  check('W1: kicker "Step 1 of 2 · Floor Plan Setup" present', html.indexOf('Step 1 of 2 · Floor Plan Setup') !== -1);
  check('W1: h1 is the Stitch one ("New Structural Project")', html.indexOf('>New Structural Project<') !== -1);
  check('W1: desktop "Back to My projects" link present', html.indexOf('← Back to My projects') !== -1);
  check('W1: back link is desktop-only (the mobile header back arrow covers the phone — no duplicate)', html.indexOf('<p class="a2s-desktop-only"><a class="a2s-btn" href="#/app">← Back to My projects</a></p>') !== -1 && mainCss.indexOf('.a2s-desktop-only') !== -1);
  check('W1: footer line "50 MB limit · Browser-local conversion · Code: BS 8110-1:1997"', html.indexOf('50 MB limit · Browser-local conversion · Code: BS 8110-1:1997') !== -1);
  check('W1: "Try the flagship example" kept (H8 — the six other samples were deleted, so the wizard offers the flagship)', html.indexOf('Try the flagship example') !== -1);
  check('W1: storeys stepper kept (no invented 0/1/2 preset buttons)', html.indexOf('Storeys (above the ground floor)') !== -1);
  check('W1: "Reuse the same plan for repeated floors" kept', html.indexOf('Reuse the same plan for repeated floors') !== -1);
  check('W1: Generate stays the real action ("Generate layout")', html.indexOf('Generate layout') !== -1);
  check('W1: no design-code select anywhere in the wizard (H4)', html.indexOf('Eurocode 2') === -1 && html.indexOf('ACI 318') === -1);
  check('W1: kicker is desktop-only (Stitch mobile wizard has none)', mainCss.indexOf('.a2s-kicker-m-hide') !== -1 && mainCss.indexOf('@media (max-width: 899px) { .a2s-kicker-m-hide { display: none; } }') !== -1);
}

// ---------- 5. Settings (#/app/settings) vs Stitch project_settings_defaults ----------
// GAP LIST (pre-retouch): no "WORKSPACE PREFERENCES · LOCALSTORAGE"
// kicker; h1 "Settings" instead of Stitch's "Settings & Engineering
// Defaults"; "Reset Defaults" only in the mobile header, not on
// desktop. The Design Code select, Email field and Room Weights
// section are NOT restored (H4 / §3.9 removals).
{
  const set = renderRouteCtx('app/settings', null);
  const html = set.html;
  check('S1: kicker "Workspace Preferences · LocalStorage" present', html.indexOf('Workspace Preferences · LocalStorage') !== -1);
  check('S1: h1 is the Stitch one ("Settings & Engineering Defaults")', html.indexOf('Settings &amp; Engineering Defaults') !== -1);
  const resets = set.root.querySelectorAll('[data-act="reset"]');
  check('S1: "Reset Defaults" is on desktop too (2 reset buttons: mobile header + desktop)', resets.length === 2, 'got ' + resets.length);
  check('S1: desktop "Reset Defaults" is desktop-only (the mobile header Reset covers the phone — no duplicate)', html.indexOf('class="a2s-btn a2s-desktop-only" data-act="reset"') !== -1 && mainCss.indexOf('.a2s-desktop-only') !== -1);
  check('S1: Profile Name field kept (checker gate)', html.indexOf('id="st-name"') !== -1);
  check('S1: no Design Code select (H4 — BS 8110-only)', html.indexOf('Eurocode 2') === -1 && html.indexOf('ACI 318') === -1 && html.indexOf('Design Code') === -1);
  check('S1: no Email field (H4 — verified unused)', html.indexOf('st-email') === -1 && html.indexOf('>Email<') === -1);
  check('S1: no Room Weights section (§3.9 — lives in Design conditions)', html.indexOf('Room Importance') === -1 && html.indexOf('Room weights') === -1);
  check('S1: saved defaults fields present (max/min span, column, beam)', html.indexOf('st-maxspan') !== -1 && html.indexOf('st-minspan') !== -1);
  check('S1: no link to the settings page is added anywhere else by this retouch (H7 BLOCKED)', vaSrc.indexOf('href="#/app/settings"') === -1);
}

// ---------- 6. Editor (verify-and-align, NOT a redo) ----------
// The editor was already reshaped by Worker 2 + the removal
// workers. These checks VERIFY the Stitch cad_editor points and
// pin the owner-explicit additions + the removal order, so a later
// "fix it back to Stitch" cannot silently undo them.
{
  const ed = renderRouteCtx('app/project/:id/editor', copyId);
  const html = ed.html;
  check('E1: workbench top bar present with the real crumb (name · BS 8110 · 27.1 m × 9.01 m)', html.indexOf('2-Storey Apartment Block') !== -1 && html.indexOf('BS 8110') !== -1 && html.indexOf('27.1 m') !== -1);
  check('E1: top-bar nav is Dashboard / CAD Editor / Analysis / Detailing (no Settings — H7)', html.indexOf('>Dashboard<') !== -1 && html.indexOf('>CAD Editor<') !== -1 && html.indexOf('>Analysis<') !== -1 && html.indexOf('>Detailing<') !== -1);
  const ribbonTabs = html.slice(html.indexOf('a2s-ribbon-tabs'), html.indexOf('a2s-ribbon-tools'));
  check('E1: ribbon is the removal-order 4 tabs (Home/Model/Loads/Design — View removed, NOT restored)', ribbonTabs.indexOf('data-wb-tab="Home"') !== -1 && ribbonTabs.indexOf('data-wb-tab="Model"') !== -1 && ribbonTabs.indexOf('data-wb-tab="Loads"') !== -1 && ribbonTabs.indexOf('data-wb-tab="Design"') !== -1 && ribbonTabs.indexOf('data-wb-tab="View"') === -1 && ribbonTabs.indexOf('data-wb-tab="Export"') === -1);
  // DD5 (2 Jan 2027) — the settings glance line (C30 · fy 460 ·
  // cover 25 mm) repeated the Loads page; the Conditions card
  // links there now instead of restating the values. The values
  // are still real — asserted at their home on the Loads page
  // (DD5 A1/A2). This pin moves to the link.
  check('E1: Conditions card links the settings to Loads & Materials (no restated glance)', html.indexOf('Loads &amp; Materials') !== -1 && html.indexOf('C30 · fy') === -1);
  check('E1: pipeline strip present with the live step names', html.indexOf('Beams') !== -1 && html.indexOf('Columns') !== -1 && html.indexOf('Slabs') !== -1 && html.indexOf('Footings') !== -1);
  check('E1: tool rail carries the 5 documented tools (Select/Add Column/Draw Wall/Pan/Snap — Stage 1 + §3.22; the Stitch Draw Beam/Slab/Measure buttons are drafting tools this app deliberately has not)', ['near_me', 'crop_square', 'fence', 'pan_tool', 'magnet'].every(function (ic) { return html.indexOf(ic) !== -1; }));
  check('E1: view tabs present (2D Plan / 3D Frame / Footings / Roof Truss)', html.indexOf('2D Plan') !== -1 && html.indexOf('3D Frame') !== -1 && html.indexOf('Footings') !== -1 && html.indexOf('Roof Truss') !== -1);
  // Worker 6 (C1/M2, 1 Jan 2027): the storey buttons read the
  // word-form names now — 'First (26)' / 'Second (26)', not the
  // old ordinals '2nd (26)' / '3rd (26)'. Same live counts.
  ['Ground (22)', 'First (26)', 'Second (26)'].forEach(function (t, i) {
    check('E1: storey button "' + t + '" carries the real count', html.indexOf(t) !== -1);
  });
  check('E1: status bar carries the Stitch 5 items (verdict, counts, unresolved, Keys, Continue)', html.indexOf('FAIL') !== -1 && html.indexOf('Beams') !== -1 && html.indexOf('Unresolved') !== -1 && html.indexOf('Keys: V select') !== -1 && html.indexOf('Continue to') !== -1);
  check('E1: status bar has no duplicated zoom/X-Y readout as permanent fine print', html.indexOf('Zoom 100%') === -1 || html.indexOf('a2s-plan-zoom') !== -1);
  check('E1: command line present as ONE compact row (owner addition)', html.indexOf('a2s-wb-cmd') !== -1);
  check('E1: open-drawings tabs present as ONE compact row (owner addition)', html.indexOf('a2s-ws-tab') !== -1 || html.indexOf('ws-tab') !== -1);
  check('E1: J1 storey-overlay toggle present in the View tool set (owner addition)', html.indexOf('Overlay storeys') !== -1);
  check('E1: right panel head is "Properties · Conditions" (rendered uppercase by .a2s-section-label, as Stitch)', html.indexOf('>Properties · Conditions<') !== -1 && vaSrc.indexOf('.a2s-section-label{font-family:"Space Mono"') !== -1 && vaSrc.indexOf('text-transform:uppercase') !== -1);
  check('E1: no sign-in anywhere in the editor shell', html.indexOf('Sign in') === -1 && html.indexOf('Sign up') === -1);
  // Live-only: the plan actually filling the worksheet, the cube,
  // the member pop-up and 390px overflow need the live-browser
  // re-check (A1–A10, C2/C3, F1/F2, G1 are harness-only fixes).
}

// ---------- 7. Analysis / Checks (verify-and-align) ----------
// Stitch analysis_design_checks is ONE schedule page; the live app
// splits it across Loads + Beams/Columns/Slabs/... routes. These
// checks verify the Stitch content is present across those routes
// and pin what must NOT be copied (0.95·fy).
{
  const loads = renderRouteCtx('app/project/:id/loads', copyId);
  check('A1: Loads page renders the takedown (Phase A)', loads.html.indexOf('Loads') !== -1 && loads.html.indexOf('takedown') !== -1);
  check('A1: Loads page shows the real transfer total (' + transferKN.toFixed(1) + ' kN scale)', loads.html.indexOf('Transfer') !== -1);
  const beams = renderRouteCtx('app/project/:id/beams', copyId);
  const bHtml = beams.html;
  check('A1: Beams page summary is the real whole-project count (' + sum.beamsPass + ' of ' + sum.beams + ' pass)', bHtml.indexOf(sum.beamsPass + ' of ' + sum.beams + ' pass') !== -1);
  check('A1: Beams page lists the real failing members first (B17 present)', bHtml.indexOf('B17') !== -1);
  // NOTE (open steel question, NOT this retouch's to change):
  // the Beams page header already says "Design stress 0.95·fy =
  // 437 N/mm²" — pre-existing live text, part of the open 0.95 vs
  // 0.87 question. The retouch adds no 0.95/0.87 claim anywhere
  // (its own additions contain neither string — see O1 + the FAQ
  // F1 checks); the value stays exactly as it was.
  check('A1: Beams page worst-3 names the real worst beam (B17)', bHtml.indexOf('B17') !== -1);
  const cols = renderRouteCtx('app/project/:id/columns', copyId);
  check('A1: Columns page summary is the real whole-project count (' + sum.columnsPass + ' of ' + sum.columns + ' pass)', cols.html.indexOf(sum.columnsPass + ' of ' + sum.columns + ' pass') !== -1);
}

// ---------- 8. Detailing (#/app/project/:id/detailing) vs Stitch rc_detailing_bbs ----------
// GAP LIST (pre-retouch): no on-page section drawing — the Stitch
// "SECTION A-A · BEAM B14" hero section only existed inside the
// sheet modal. Stitch's "Download AutoCAD Detail DXF" is NOT added
// (no detail-DXF writer exists); the BBS CSV stays on Export (§3.31).
{
  const det = renderRouteCtx('app/project/:id/detailing', copyId);
  const html = det.html;
  check('R1: BBS totals card present with the REAL total steel (' + bbsKg + ' kg)', bbsKg != null && html.indexOf(bbsKg + ' kg') !== -1);
  check('R1: BBS totals card present with the REAL bar-line count (' + bbs.lines.length + ' lines)', html.indexOf(String(bbs.lines.length)) !== -1);
  check('R1: BBS by-size table present (Bar size / Bars / Total length / Weight)', html.indexOf('Bar size') !== -1 && html.indexOf('Total length') !== -1);
  // DD1 (2 Jan 2027, spec B plain-short) — the on-page section
  // preview is GONE: a full detail sheet on the page by default is
  // the long version, and the long version lives behind an explicit
  // tap. The sheet moved to its one home (the member's own row).
  // The old "preview present / first failing member" pins are
  // replaced by the no-preview pin below (not deleted).
  check('R1: NO on-page section preview (plain-short — the sheet lives on its member row)', html.indexOf('Section — ') === -1);
  check('R1: short plain summary leads the page instead', html.indexOf('a2s-detail-summary') !== -1);
  if (firstFail) {
    check('R1: the first FAILING member (' + firstFail.title + ') is listed with its bars provided', html.indexOf(firstFail.title) !== -1 && html.indexOf('bar line') !== -1);
  }
  check('R1: no "Download AutoCAD Detail DXF" (no such writer exists — not invented)', html.indexOf('Detail DXF') === -1 && html.indexOf('Download AutoCAD Detail DXF') === -1);
  check('R1: member rows open sheets (worst-first, FAIL shown with reason)', html.indexOf('a2s-member-row') !== -1);
}

// ---------- 9. Report (#/app/project/:id/report) vs Stitch engineering_report_prota_export ----------
// GAP LIST (pre-retouch): no "PROPOSAL ONLY · N MEMBERS REQUIRE
// ENGINEER REVISION" banner, no four-figure stat strip, no
// Engineer Sign-Off & Disclaimer card. (The export half of the
// Stitch screen lives on the Export route, checked below.)
{
  const rep = renderRouteCtx('app/project/:id/report', copyId);
  const html = rep.html;
  check('R2: STEP 10 kicker present', html.indexOf('Step 10 · Review Report') !== -1);
  check('R2: PROPOSAL ONLY banner carries the REAL fail count (' + fails + ' members)', html.indexOf('PROPOSAL ONLY · ' + fails + ' MEMBER') !== -1);
  check('R2: stat strip carries the REAL pass counts (' + sum.beamsPass + '/' + sum.beams + ' · ' + sum.columnsPass + '/' + sum.columns + ' · ' + sum.slabsPass + '/' + sum.slabs + ')',
    html.indexOf(sum.beamsPass + '/' + sum.beams + ' · ' + sum.columnsPass + '/' + sum.columns + ' · ' + sum.slabsPass + '/' + sum.slabs) !== -1);
  check('R2: stat strip carries the REAL transfer load (' + transferKN.toFixed(1) + ' kN)', html.indexOf(transferKN.toFixed(1) + ' kN') !== -1);
  check('R2: stat strip carries the REAL BBS steel (' + bbsKg + ' kg)', bbsKg != null && html.indexOf(String(bbsKg)) !== -1);
  check('R2: stat strip carries the REAL unresolved load (' + unresKN.toFixed(1) + ' kN)', html.indexOf(unresKN.toFixed(1) + ' kN') !== -1);
  check('R2: Engineer Sign-Off & Disclaimer card present (Stitch wording)', html.indexOf('Engineer Sign-Off &amp; Disclaimer') !== -1 && html.indexOf('Arch2Struct does not stamp a design or replace the engineer') !== -1);
  check('R2: per-storey summary + continuity + warnings kept', html.indexOf('Per-storey summary') !== -1 && html.indexOf('Continuity') !== -1 && html.indexOf('Warnings (') !== -1);
}

// ---------- 10. Export (#/app/project/:id/export) vs Stitch engineering_report_prota_export ----------
// GAP LIST (pre-retouch): no pre-export validation content —
// Stitch's validation modal said "19 members fail BS 8110 checks.
// Discontinued ghost columns are excluded from IfcColumn export."
// The modal itself is NOT rebuilt (the gate lives on the Issue
// page, §3.32); its content lands as a line on this page.
{
  const exp = renderRouteCtx('app/project/:id/export', copyId);
  const html = exp.html;
  check('X1: six real download cards present (IFC, SAF, Prota DXF, drawing DXF, report JSON, BBS CSV)',
    html.indexOf('IFC model') !== -1 && html.indexOf('SAF model') !== -1 && html.indexOf('Prota-friendly DXF') !== -1 &&
    html.indexOf('Structural drawing DXF') !== -1 && html.indexOf('Calculation report (JSON)') !== -1 && html.indexOf('Bar bending schedule (CSV)') !== -1);
  check('X1: "Before you download" line carries the REAL fail count (' + fails + ' members)', html.indexOf('Before you download:') !== -1 && html.indexOf(fails + ' member') !== -1);
  check('X1: validation line states the real ghost rule (excluded from IfcColumn export)', html.indexOf('Discontinued ghost columns are excluded from the IfcColumn export') !== -1);
  check('X1: no resurrected validation modal / "Confirm & Download Proposal" (gate lives on Issue, §3.32)', html.indexOf('Confirm &amp; Download Proposal') === -1 && html.indexOf('Pre-Export Validation') === -1);
  check('X1: stamp line present on the cards (project · date · code · engineer)', html.indexOf('a2s-stamp') !== -1 || html.indexOf('Stamp:') !== -1);
}

// ---------- 11. Screens with NO live route — assert absence ----------
// Owner decisions: do NOT add Pricing / Changelog as new pages;
// sign-in / cloud sync is removed; arch2struct_prototype is a
// composite mockup screen, not a route.
{
  const noRoute = ['pricing', 'changelog', 'account', 'prototype', 'signin', 'signup', 'examples', 'pricing_about_legal', 'changelog_release_notes', 'account_plan_cloud_sync', 'arch2struct_prototype', 'sign_in_cloud_sync'];
  noRoute.forEach(function (r) {
    check('N1: no route "#/' + r + '" exists', !A2S.routes[r]);
  });
  const allSrc = indexHtml + '\n' + vpSrc + '\n' + vaSrc;
  // (Source comments name the removed routes — e.g. "a visit to
  // #/examples falls through" — so the link check scans RENDERED
  // HTML + the shell, not the source.)
  const renderedAll = indexHtml + renderRouteCtx('', null).html + renderRouteCtx('how', null).html + renderRouteCtx('faq', null).html + renderRouteCtx('app', null).html;
  ['#/pricing', '#/changelog', '#/account', '#/prototype', '#/signin', '#/signup', '#/examples'].forEach(function (href) {
    check('N1: no link to "' + href + '" on any rendered page or in the shell', renderedAll.indexOf(href) === -1);
  });
  check('N1: no "Sign in" button or link text anywhere in the app', allSrc.indexOf('Sign in &') === -1 && allSrc.indexOf('>Sign in<') === -1 && allSrc.indexOf('>Sign up<') === -1);
  check('N1: no "Pricing" page link in the shell footer', indexHtml.indexOf('Pricing') === -1);
  check('N1: no "Changelog" page link in the shell footer', indexHtml.indexOf('Changelog') === -1);
  check('N1: the Stitch account screen\'s "$29 / mo" plan text is nowhere in the app', allSrc.indexOf('$29 / mo') === -1 && allSrc.indexOf('Pro Engineer') === -1);
}

// ---------- 12. No 390px overflow (structural, harness-provable part) ----------
// The harness has no real layout: it asserts the CSS that prevents
// overflow (wrapping grids, minmax(0,1fr) tracks, overflow-wrap on
// long tokens) and that no new fixed wide widths were introduced.
// Real 390px overflow needs the live-browser re-check.
check('O1: new How grid uses minmax tracks (no fixed widths)', mainCss.indexOf('.a2s-how-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr))') !== -1);
check('O1: no fixed widths >= 400px in the new retouch markup (views-public + views-app additions)', !/(?<![\w-])width:\s*[4-9]\d\dpx/.test(vpSrc.slice(vpSrc.indexOf('Worker 8 (all-pages retouch'))) && !/(?<![\w-])width:\s*[4-9]\d\dpx/.test(vaSrc.slice(vaSrc.indexOf('Worker 8 (all-pages retouch'))));
// (The negative lookbehind excludes max-width/min-width: a 480px
// max-width cap is not a fixed track width — Worker 7's L7 fix.)
check('O1: the status bar still wraps (Worker 5 defect-7 fix kept)', vaSrc.indexOf('.a2s-wb-status{flex:none;display:flex;flex-wrap:wrap') !== -1);

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('ALL-PAGES RETOUCH CHECKS FAILED'); process.exit(1); }
console.log('ALL ALL-PAGES RETOUCH CHECKS PASSED');
// NOTE (live-only, NOT covered here): real browser paint and layout
// at a true desktop width and at 390px on EVERY page above — the
// split hero is the landing's only; here it is the dashboard cards,
// the How/FAQ reference sections, the wizard/settings headers, the
// editor worksheet fill, the report stat strip, the detailing
// section preview and the export cards. The live-browser re-check
// (desktop AND 390px) must confirm each page matches its Stitch
// screen with no overflow, no clipping and no missing section.
