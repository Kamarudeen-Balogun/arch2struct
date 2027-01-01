#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-landing-retouch.cjs
 *
 * Worker 7 (landing retouch), 1 Jan 2027 — issues D1, D2, C4 + the
 * Examples removal (owner decision 1 Jan ~07:17 WAT) + §3.2 landing
 * items + the FAQ wording fix.
 *
 * Compares the rendered landing HTML against the Stitch landing
 * template (stitch-exports/full/stitch_arch2struct_web_app_redesign/
 * landing_page_desktop/code.html + landing_page_mobile/code.html)
 * with REAL engine figures substituted — never Stitch's static
 * numbers. Written FAIL-BEFORE: it asserts the retouched landing
 * (split hero, badges, Upload + Preview Export CTAs, flagship card
 * with storey selector + real Inspect beam + labelled plan + real
 * stats, STAGE 01–04 + defaults table + before/after, full sitemap
 * footer, no /examples route, no "Examples" nav item, exactly one
 * flagship opener, no 390px overflow, animation actually applied)
 * against the OLD landing, so it fails until the retouch lands.
 *
 * Same harness style as test/verify-design-ui.cjs: no browser, no
 * jsdom — a minimal document stub, the real engine/store/analysis/
 * design modules, and the real views-public routes. Where the
 * harness cannot reproduce a live-only behaviour (real browser
 * paint, scroll-triggered reveals, hover effects), the check says
 * so and asserts only the wiring that makes it possible — the
 * live-browser re-check (desktop AND 390px) must confirm the
 * visible result.
 *
 * How to run:
 *   node test/verify-landing-retouch.cjs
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
const flagshipEx = A2S.data.EXAMPLES[0];
const perFloor = flagshipEx.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
const floorCols = perFloor.map(function (r) { return r.columns.length; });
const floorBeams = perFloor.map(function (r) { return r.beams.length; });
let totCols = 0, totBeams = 0, totWarn = 0, longest = null;
perFloor.forEach(function (r) {
  totCols += r.columns.length; totBeams += r.beams.length; totWarn += (r.warnings || []).length;
  (r.beams || []).forEach(function (b) { if (!longest || b.span > longest.span) longest = { id: b.id, span: b.span }; });
});
// (H8, 1 Jan 2027: the before/after demo is the flagship's ground
// floor now — the bungalow it used is deleted. Every value below
// is derived from the engine, never hard-coded.)
const groundWalls = flagshipEx.storeys[0].walls.length;
const groundRooms = flagshipEx.storeys[0].rooms.map(function (r) { return r.name || 'Unlabelled'; }).join(', ');
const groundLongest = perFloor[0].beams ? Math.max.apply(null, perFloor[0].beams.map(function (b) { return b.span; })) : 0;
const groundWarn = (perFloor[0].warnings || []).length;

console.log('== Landing retouch (Worker 7): Stitch template, real figures ==');
console.log('   (independent re-derivation: flagship ' + totCols + ' cols / ' + totBeams + ' beams / longest ' + longest.id + ' ' + longest.span.toFixed(1) + ' m / ' + totWarn + ' warnings; floors ' + floorCols.join('/') + ' cols)');
{
  const land = renderRouteCtx('', null);
  const html = land.html;

  // --- 1. Split hero: badges + CTAs (Stitch), no "See examples". ---
  check('L1: split hero section present', html.indexOf('a2s-land-hero') !== -1);
  check('L1: hero badge "BS 8110 · ProtaStructure Ready" (verified icon)', html.indexOf('BS 8110 · ProtaStructure Ready') !== -1 && html.indexOf('>verified<') !== -1);
  check('L1: hero badge "DXF / DWG · Browser-local"', html.indexOf('DXF / DWG · Browser-local') !== -1);
  check('L1: hero CTAs are Upload + Preview Export', html.indexOf('Upload a DXF plan') !== -1 && html.indexOf('Preview Export') !== -1);
  check('L1: no "See examples" anywhere on the landing', html.indexOf('See examples') === -1);
  check('L1: no "Open the examples" anywhere on the landing', html.indexOf('Open the examples') === -1);
  check('L1: hero headline wording is the live one', html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').indexOf('Turn an architectural plan into a structural design') !== -1);
  check('L1: hero has the split-reveal hook with 8 words', land.root.querySelectorAll('.a2s-split-word').length === 8);
  check('L1: no account / sign-in line kept ("No account or sign-in")', html.indexOf('No account or sign-in') !== -1);

  // --- 2. Flagship card: labelled, storey selector, real Inspect, real stats, one opener. ---
  check('L2: card is labelled "FLAGSHIP EXAMPLE" (Stitch kicker, uppercase)', html.indexOf('FLAGSHIP EXAMPLE') !== -1);
  check('L2: card carries the source DWG filename', html.indexOf('Complete_2_Storey_CAD_FILE_11_7gl2.dwg') !== -1);
  check('L2: card shows the 2-storey name', html.indexOf('2-Storey Apartment Block with Ground-Floor Parking') !== -1);
  ['Ground', 'First', 'Second'].forEach(function (nm, i) {
    check('L2: storey tab "' + nm + ' (' + floorCols[i] + ' cols)" is real', html.indexOf(nm + ' (' + floorCols[i] + ' cols)') !== -1);
  });
  check('L2: Inspect link is the REAL longest beam (' + longest.id + ' · ' + longest.span.toFixed(1) + ' m)', html.indexOf('Inspect Beam ' + longest.id + ' (' + longest.span.toFixed(1) + ' m)') !== -1);
  check('L2: no Stitch B14 anywhere on the landing', html.indexOf('B14') === -1);
  check('L2: stats strip carries the real totals (' + totCols + ' / ' + totBeams + ' / ' + longest.span.toFixed(1) + ' m / ' + totWarn + ')',
    html.indexOf('>' + totCols + '<') !== -1 && html.indexOf('>' + totBeams + '<') !== -1 && html.indexOf(longest.span.toFixed(1) + ' m') !== -1 && html.indexOf('>' + totWarn + '<') !== -1);
  check('L2: exactly ONE flagship opener on the landing', land.root.querySelectorAll('[data-open-example]').length === 1, 'got ' + land.root.querySelectorAll('[data-open-example]').length);
  check('L2: the one opener opens the flagship', land.root.querySelectorAll('[data-open-example]')[0].getAttribute('data-open-example') === 'apartment-3storey');
  // Plan: labelled rooms, never the word "Unlabelled".
  const planSvg = land.root.querySelector('[data-m-preview-plan]');
  const planHtml = planSvg ? planSvg.innerHTML : '';
  check('L2: preview plan draws the flagship ground floor (columns)', planHtml.indexOf('data-col-id') !== -1);
  check('L2: preview plan labels real rooms (GYM, LAUNDRY, TERRACE, PARKING)', planHtml.indexOf('GYM') !== -1 && planHtml.indexOf('LAUNDRY') !== -1 && planHtml.indexOf('TERRACE') !== -1 && planHtml.indexOf('PARKING') !== -1);
  check('L2: preview plan never prints "Unlabelled"', planHtml.indexOf('Unlabelled') === -1);
  // Floor tab switches the plan: First floor has floorCols[1] columns.
  const tab1 = land.root.querySelector('[data-land-floor="1"]');
  check('L2: First storey tab exists', !!tab1);
  if (tab1) {
    tab1.click();
    const planHtml1 = (land.root.querySelector('[data-m-preview-plan]') || { innerHTML: '' }).innerHTML;
    const cols1 = (planHtml1.match(/data-col-id/g) || []).length;
    eq('L2: First tab re-renders the First plan (' + floorCols[1] + ' columns)', cols1, floorCols[1]);
  }
  // 2D/3D toggle + trace (kept from Item 4, real data).
  check('L2: 2D/3D toggle present', !!land.root.querySelector('[data-m-preview-2d]') && !!land.root.querySelector('[data-m-preview-3d]'));
  land.root.querySelector('[data-m-preview-3d]').click();
  check('L2: 3D toggle renders the isometric frame', !!(land.root.querySelector('[data-m-preview-frame]') || { querySelector: function () { return null; } }).querySelector('svg'));
  land.root.querySelector('[data-m-preview-2d]').click();
  check('L2: 2D toggle brings the plan back', (land.root.querySelector('[data-m-preview-plan]') || { getAttribute: function () { return 'hidden'; } }).getAttribute('hidden') === null);
  land.root.querySelector('[data-m-preview-trace]').click();
  const traceOverlays = (bodyEl.children || []).filter(function (c) { return c.className && c.className.indexOf('modal-overlay') !== -1; });
  check('L2: Inspect opens the real trace modal', traceOverlays.length >= 1);
  if (traceOverlays.length) {
    const traceHtml = (traceOverlays[traceOverlays.length - 1].children[0] || { innerHTML: '' }).innerHTML;
    check('L2: trace is the real longest beam (' + longest.id + ', ' + longest.span.toFixed(1) + ' m)', traceHtml.indexOf('Beam ' + longest.id) !== -1 && traceHtml.indexOf(longest.span.toFixed(1) + ' m span') !== -1);
    check('L2: trace uses the verified formula (0.87·fy), never 0.95·fy as steel stress', traceHtml.indexOf('0.87·fy') !== -1 && traceHtml.indexOf('0.95·fy = 437') === -1);
    const tc = traceOverlays[traceOverlays.length - 1].querySelector('[data-m-trace-close]');
    if (tc) tc.click();
  }

  // --- 3. How-it-works: STAGE 01–04 + defaults table + before/after. ---
  ['STAGE 01', 'STAGE 02', 'STAGE 03', 'STAGE 04'].forEach(function (s) {
    check('L3: stage label "' + s + '" present', html.indexOf(s) !== -1);
  });
  check('L3: stage titles are the Stitch ones', html.indexOf('Upload &amp; clean DXF') !== -1 && html.indexOf('Review proposal') !== -1 && html.indexOf('Design &amp; check') !== -1 && html.indexOf('Export &amp; detail') !== -1);
  check('L3: section heading "From architectural DXF to ProtaStructure"', html.indexOf('From architectural DXF to ProtaStructure') !== -1);
  check('L3: defaults table — span range is the real default (2.5 m – 6.0 m)', html.indexOf('2.5 m – 6.0 m') !== -1);
  check('L3: defaults table — preliminary column 225 × 225 mm', html.indexOf('225 × 225 mm') !== -1);
  check('L3: defaults table — preliminary beam 225 × 450 mm', html.indexOf('225 × 450 mm') !== -1);
  check('L3: defaults table — design code BS 8110 (Nigeria)', html.indexOf('BS 8110 (Nigeria)') !== -1);
  check('L3: no Eurocode/ACI choice anywhere on the landing (BS 8110-only, H4)', html.indexOf('Eurocode 2') === -1 && html.indexOf('ACI 318') === -1);
  check('L3: before/after is the real flagship ground-floor process demo (' + groundWalls + ' walls in -> ' + floorCols[0] + ' cols, ' + floorBeams[0] + ' beams out)',
    html.indexOf(groundWalls + ' wall segments in -&gt; ' + floorCols[0] + ' columns, ' + floorBeams[0] + ' beams out') !== -1 && html.indexOf('>' + floorCols[0] + '<') !== -1 && html.indexOf('>' + floorBeams[0] + '<') !== -1);
  check('L3: before/after longest span is real (ground ' + groundLongest.toFixed(1) + ' m)', html.indexOf(groundLongest.toFixed(1) + ' m') !== -1);
  check('L3: before/after warnings are real (' + groundWarn + ' Warnings)', html.indexOf(groundWarn + ' Warnings') !== -1);
  // Room names carry apostrophes (HELPER'S ROOM) which esc() renders
  // as &#39; — decode before comparing.
  check('L3: before/after rooms are the real ' + flagshipEx.storeys[0].rooms.length + ' ground-floor rooms', decodeEntities(html).indexOf(groundRooms) !== -1);
  check('L3: "What you get" lists all 7 capabilities', (html.match(/check_circle/g) || []).length >= 7);
  check('L3: "What Arch2Struct does not do" callout is KEPT on the landing', html.indexOf('What Arch2Struct does not do') !== -1);
  check('L3: feature copy — columns snap to wall intersections, never mid-room', html.indexOf('Columns snap to wall intersections') !== -1);

  // --- 4. Sitemap footer (shell, index.html): real routes only. ---
  check('L4: sitemap footer exists in the shell', indexHtml.indexOf('a2s-sitemap') !== -1 || indexHtml.indexOf('Site') !== -1);
  check('L4: footer links Product / How it works / FAQ to real routes', indexHtml.indexOf('href="#/"') !== -1 && indexHtml.indexOf('href="#/how"') !== -1 && indexHtml.indexOf('href="#/faq"') !== -1);
  check('L4: footer links Dashboard / New project to real routes', indexHtml.indexOf('href="#/app"') !== -1 && indexHtml.indexOf('href="#/app/new"') !== -1);
  check('L4: footer has no Examples link', indexHtml.indexOf('#/examples') === -1);
  check('L4: footer has no sign-in link', indexHtml.toLowerCase().indexOf('sign in') === -1 && indexHtml.indexOf('signin') === -1);
  check('L4: footer keeps the engineer-review disclaimer', indexHtml.indexOf('An engineer must review every proposal before use') !== -1);

  // --- 5. Examples removed: route, nav, links. ---
  check('L5: /examples route is gone (A2S.routes has no "examples")', !A2S.routes['examples']);
  check('L5: top nav has no Examples item', indexHtml.indexOf('>Examples<') === -1);
  check('L5: no "#/examples" link anywhere in the shell or the landing', indexHtml.indexOf('#/examples') === -1 && html.indexOf('#/examples') === -1);
  const how = renderRouteCtx('how', null);
  check('L5: How page has no "What Arch2Struct does not do" callout (§3.2 — landing only)', how.html.indexOf('What Arch2Struct does not do') === -1);
  const faq = renderRouteCtx('faq', null);
  check('L5: FAQ page has no "What Arch2Struct does not do" callout (§3.2 — landing only)', faq.html.indexOf('What Arch2Struct does not do') === -1);

  // --- 6. FAQ wording fix: Run analysis is in the top bar. ---
  check('L6: FAQ says Run analysis is in the top bar', faq.html.indexOf('top bar') !== -1 && faq.html.indexOf('Run analysis') !== -1);
  check('L6: FAQ no longer says "Run the analysis from the project\'s Loads page"', faq.html.indexOf("Run the analysis from the project's Loads page") === -1);
  check('L6: How no longer says "run it from the project\'s Loads page"', how.html.indexOf("project's Loads page") === -1 && how.html.indexOf('From the Loads page') === -1);

  // --- 7. No 390px overflow: no fixed wide widths in the landing HTML; filename wraps. ---
  check('L7: no fixed widths >= 400px in the landing HTML', !/(?:min-)?width:\s*[4-9]\d\dpx|minmax\([4-9]\d\dpx/.test(html));
  check('L7: the long source filename wraps (overflow-wrap:anywhere rule)', mainCss.indexOf('.a2s-src code { overflow-wrap: anywhere; }') !== -1);
  // (Worker 7 fix, 1 Jan 2027: the regex must not match max-width —
  // the 512px modal cap is a max-width, not a fixed track width.
  // The negative lookbehind excludes "max-width:" and "min-width:".)
  check('L7: landing grid uses minmax(0, 1fr) tracks (no fixed track widths)', mainCss.indexOf('.a2s-land') !== -1 && !/\.a2s-land[^{]*\{[^}]*(?<![\w-])width:\s*[4-9]\d\dpx/.test(mainCss));
  check('L7: landing CSS has a 390px mobile layout (max-width: 767px block)', mainCss.indexOf('@media (max-width: 767px)') !== -1);

  // --- 8. Hero modals open (Stitch behaviour) and do real work. ---
  const uploadBtn = land.root.querySelector('[data-land-upload]');
  check('L8: hero Upload button exists', !!uploadBtn);
  if (uploadBtn) uploadBtn.click();
  let overlays = (bodyEl.children || []).filter(function (c) { return c.className && c.className.indexOf('modal-overlay') !== -1; });
  check('L8: Upload opens the upload modal', overlays.length >= 1);
  if (overlays.length) {
    const upHtml = (overlays[overlays.length - 1].children[0] || { innerHTML: '' }).innerHTML;
    check('L8: upload modal has a real file input (.dxf/.dwg)', upHtml.indexOf('type="file"') !== -1 && upHtml.indexOf('.dxf') !== -1);
    check('L8: upload modal has no design-code select (BS 8110-only, H4)', upHtml.indexOf('Eurocode 2') === -1 && upHtml.indexOf('ACI 318') === -1);
    check('L8: upload modal has no invented wall-layer counts', upHtml.indexOf('142 lines') === -1 && upHtml.indexOf('64 lines') === -1);
    const genBtn = overlays[overlays.length - 1].querySelector('[data-land-generate]');
    check('L8: upload modal has "Generate Structural Layout"', !!genBtn);
    if (genBtn) {
      // No file chosen: Generate still goes to the real wizard.
      genBtn.click();
      check('L8: Generate with no file navigates to the new-project wizard', land.navs.indexOf('#/app/new') !== -1, 'navs=' + JSON.stringify(land.navs));
    }
    const closeBtn = overlays[overlays.length - 1].querySelector('[data-land-close]');
    if (closeBtn) closeBtn.click();
  }
  const exportBtn = land.root.querySelector('[data-land-export]');
  check('L8: hero Preview Export button exists', !!exportBtn);
  if (exportBtn) exportBtn.click();
  overlays = (bodyEl.children || []).filter(function (c) { return c.className && c.className.indexOf('modal-overlay') !== -1; });
  check('L8: Preview Export opens the export modal', overlays.length >= 1);
  if (overlays.length) {
    const exHtml = (overlays[overlays.length - 1].children[0] || { innerHTML: '' }).innerHTML;
    check('L8: export modal offers IFC 2x3 (not Stitch\'s "IFC 4")', exHtml.indexOf('IFC 2x3') !== -1 && exHtml.indexOf('IFC 4') === -1);
    check('L8: export modal offers Prota DXF and SAF + BBS', exHtml.indexOf('Prota-Friendly DXF') !== -1 && exHtml.indexOf('SAF') !== -1 && exHtml.indexOf('BBS') !== -1);
    const dlBtn = overlays[overlays.length - 1].querySelector('[data-land-download]');
    check('L8: export modal has "Download Export Bundle"', !!dlBtn);
    if (dlBtn) dlBtn.click();
    const closeBtn2 = overlays[overlays.length - 1].querySelector('[data-land-close]');
    if (closeBtn2) closeBtn2.click();
  }

  // --- 9. Animation (C4): actually applied, not just present in CSS. ---
  const splitWords = land.root.querySelectorAll('.a2s-split-word');
  check('L9: split words carry increasing delays (90ms stagger)', splitWords.length === 8 &&
    (splitWords[0].getAttribute('style') || '').indexOf('--a2s-d:0ms') !== -1 &&
    (splitWords[7].getAttribute('style') || '').indexOf('--a2s-d:630ms') !== -1);
  check('L9: split hidden state is gated on .a2s-anim (added after paint, not at load)', mainCss.indexOf('.a2s-anim .a2s-split-word') !== -1);
  check('L9: split animation is 400ms rise, transform/opacity only', mainCss.indexOf('animation: a2s-split-in 400ms cubic-bezier(0.2,0,0,1)') !== -1 && mainCss.indexOf('@keyframes a2s-split-in') !== -1);
  const reveals = land.root.querySelectorAll('.a2s-reveal');
  // Worker 8, C4/N1, 1 Jan 2027: 10 -> 11 — the "From architectural
  // DXF..." section head now carries the reveal too; it was the one
  // landing section without it.
  eq('L9: every landing section carries the scroll reveal (11)', reveals.length, 11);
  check('L9: reveals are shown without IntersectionObserver (no-IO fallback)', land.root.querySelectorAll('.a2s-in').length === reveals.length, 'in=' + land.root.querySelectorAll('.a2s-in').length + ' of ' + reveals.length);
  check('L9: reveal hidden state is gated on .a2s-anim in the CSS', mainCss.indexOf('.a2s-anim .a2s-reveal') !== -1);
  // Worker 8, C4/N1, 1 Jan 2027: the sweep is now the strong band
  // (white 0.55, 30%-70%) travelling over 500 ms, and the hover ends
  // at the base hover colour (no landing override resets it) — the
  // old 200 ms / 0.35 band with a rest-identical end state could
  // not be seen live.
  check('L9: CTA sweep is a VISIBLE light band (not a near-identical red fill)', mainCss.indexOf('linear-gradient(105deg, transparent 30%, rgba(255,255,255,0.55) 50%, transparent 70%)') !== -1 && mainCss.indexOf('transition: transform 500ms cubic-bezier(0.2,0,0,1)') !== -1 && mainCss.indexOf('translateX(-130%)') !== -1);
  const landCards = land.root.querySelectorAll('.a2s-land-card');
  check('L9: landing cards carry the lift/glow class', landCards.length >= 6, 'got ' + landCards.length);
  // Worker 8, C4/N1, 1 Jan 2027: lift is 4 px (was 2 px) via a
  // revealed-card hover rule that out-specifics the reveal
  // transform — the 2 px lift never fired on a revealed card.
  check('L9: landing card hover lifts 4px with a vermilion border', mainCss.indexOf('.a2s-land-card:hover') !== -1 && mainCss.indexOf('transform: translateY(-4px)') !== -1 && mainCss.indexOf('.a2s-anim .a2s-reveal.a2s-in.a2s-land-card:hover') !== -1);
  const spotted = landCards.filter(function (c) { return c.getAttribute('data-a2s-spot') === '1'; });
  check('L9: landing cards are wired for the cursor spotlight', spotted.length === landCards.length, 'spotted ' + spotted.length + ' of ' + landCards.length);
  check('L9: reduced-motion still switches every effect off', mainCss.indexOf('@media (prefers-reduced-motion: reduce)') !== -1 && mainCss.indexOf('.a2s-anim .a2s-split-word { opacity: 1; transform: none; animation: none; }') !== -1);
  // NOTE (live-only, NOT covered here): whether a first-time visitor
  // can SEE the word reveal on load, the scroll reveals, the CTA
  // sweep and the card lift/glow on a real painted page — the
  // harness has no paint, no scroll and no hover. The live-browser
  // re-check (desktop AND 390px) must confirm each one visibly.
}

/* Deferred checks: the 60 ms timers (a2s-anim class, export
   downloads, upload handoff) drain after the synchronous body. */
setTimeout(function () {
  // (a) a2s-anim: render a second landing NOW — run() adds the
  // class 60 ms after render — and check it 100 ms later.
  // (Worker 7 fix, 1 Jan 2027: the old check rendered and read
  // className in the same tick, before the 60 ms timer could fire.)
  const land2 = renderRouteCtx('', null);
  setTimeout(function () {
    check('L9-deferred: run() adds .a2s-anim to the landing root after paint', (land2.root.className || '').indexOf('a2s-anim') !== -1, 'class=' + land2.root.className);

    // (b) Export bundle: a real IFC anchor must exist (the 600 ms
    // removal has not fired yet at the ~400 ms tally).
    const anchors = (bodyEl.children || []).filter(function (c) { return c.tagName === 'A' && c.download; });
    check('L8-deferred: Download Export Bundle produced a real IFC download anchor', anchors.length >= 1 && anchors.some(function (a) { return (a.download || '').indexOf('-whole.ifc') !== -1; }), 'anchors=' + anchors.map(function (a) { return a.download; }).join(','));

    // (c) Upload handoff: a file chosen in the modal reaches the
    // wizard as floor 0's file (sample-walls.dxf through the real
    // FileReader stub + the real parse/cleanup path).
    const dxfText = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/test/sample-walls.dxf', 'utf8');
    A2S.pendingUploadFile = { name: 'sample-walls.dxf', size: dxfText.length, __text: dxfText };
    const wiz = renderRouteCtx('app/new', null);
    check('L8-deferred: wizard consumed the modal file as floor 0 (sample-walls.dxf)', wiz.html.indexOf('sample-walls.dxf') !== -1);
    check('L8-deferred: the handoff is consumed once (pending file cleared)', !A2S.pendingUploadFile);

    console.log('\n' + passes + ' passed, ' + failures + ' failed.');
    if (failures) { console.log('LANDING RETOUCH CHECKS FAILED'); process.exit(1); }
    console.log('ALL LANDING RETOUCH CHECKS PASSED');
  }, 100);
}, 300);
