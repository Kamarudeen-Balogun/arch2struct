#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w8.cjs
 *
 * Follow-up round Worker 8 (1 Jan 2027) — issues C4 (landing
 * animation) + N1 (landing hero blank at 162 px).
 *
 * DIAGNOSIS, proven from the code (each item is asserted below):
 * (1) CTA sweep — the sweep DID run, but it was a 200 ms transient:
 *     the band parks off-button at translateX(130%) and the landing
 *     rules forced the hover background back to the resting colour
 *     (primary #93000B, secondary #FFFFFF), so a settled hover
 *     looked exactly like rest. The band itself was a 16%-wide,
 *     soft-edged streak (white 0.35 / vermilion 0.14). Too fast,
 *     too faint, no persistent change — nothing to see.
 * (2) Card lift — DEAD by specificity. Every landing card carries
 *     .a2s-reveal, and once revealed,
 *     `.a2s-anim .a2s-reveal.a2s-in { transform: translateY(0); }`
 *     (three classes) beats `.a2s-land-card:hover` (two), so the
 *     2 px lift never happened on any revealed landing card. The
 *     glow was a 0.07-alpha wash, and the reveal rule's transition
 *     (opacity + transform only) out-specifics the card's, so the
 *     border flipped instantly instead of animating.
 * (3) Scroll reveals — 200 ms + 16 px is too fast/small to perceive
 *     while scrolling, and the "From architectural DXF..." section
 *     head carried no .a2s-reveal at all (10 reveals, not all
 *     sections).
 * (4) N1 hero blank — SINGLE POINT OF FAILURE. The hero copy
 *     `<div class="a2s-land-hero-copy a2s-reveal">` is opacity: 0
 *     under .a2s-anim until ONE IntersectionObserver callback
 *     (threshold 0.1, rootMargin -8% bottom) adds .a2s-in. There
 *     was no timeout, no fallback, no recovery anywhere: if that
 *     delivery never reported the copy intersecting, the hero stayed
 *     blank forever — DOM present, box occupying space, invisible
 *     after reload + waiting, exactly as the 162 px live check saw
 *     (while the hero card beside it showed its stats strip, i.e.
 *     its own delivery landed). Width-dependent trigger: the
 *     threshold is a FRACTION of the target's area, and as width
 *     shrinks the copy grows taller (same content in a ~130 px
 *     column at 162 px vs ~600 px at 629 px), so the absolute
 *     visible slice needed to cross 10% grows; the -8% rootMargin
 *     shrinks the root further. The check viewport's height was not
 *     recorded, so the exact geometry is not provable from the
 *     code — but the fragility is structural, and the fix removes
 *     the dependency entirely.
 *
 * FIX (js/views-public.js + css/main.css, no data/engine change):
 * - CTA: the landing hover-background overrides are deleted, so a
 *   hover ends at the base colours (primary #B91C1C, secondary
 *   #FAF2EE) — a persistent visible change; the band is wider and
 *   stronger (white 0.55 / vermilion 0.30, 30%–70%) and slower
 *   (500 ms). Press scale 0.98 kept.
 * - Cards: lift is now -4 px via a rule that out-specifics the
 *   reveal rule, the glow is 0.18 alpha, and the reveal transition
 *   on landing cards covers border-color. No box-shadow (Stitch
 *   zero-shadow rule kept).
 * - Reveals: 450 ms + 24 px, and .a2s-reveal on the section head
 *   too (11 landing reveals). IO threshold 0.1 -> 0.05,
 *   rootMargin -8% -> 0px.
 * - Hero guarantee: run() forces the hero section's reveals +
 *   .a2s-split-done at 1200 ms (just after the 400 ms + 630 ms
 *   stagger would have finished) and ALL reveals at 4000 ms, once
 *   per root. The fallback is a timer, not a geometry check, so it
 *   fires identically at every width — including 162 px.
 *
 * Written FAIL-BEFORE: run against the pre-fix code it fails on
 * the fix items (sections A/B/C/D/E/F below); after the fix it
 * passes. Fail-before numbers are in the build log.
 *
 * Harness limits (stated, not claimed): the stub has no layout,
 * paint, scroll or hover, so "at 162/390/629/1280 px" here means
 * the fallback timer fires identically at every width (proved by
 * four renders + the absence of any width condition in the
 * fallback path), not a layout measurement at those widths. The
 * cascade resolver is not used — the lift proof is a specificity
 * computation over the real selectors. The live-browser re-check
 * (desktop AND 390 px) must still confirm on the live site: the
 * CTA sweep is seen on hover, cards lift + glow on hover, scroll
 * reveals animate as sections enter view, and the hero is visible
 * on load at every width. Never DONE on harness alone.
 *
 * How to run: node test/verify-fix-round2-w8.cjs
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

function hasCls(el, cls) { return (' ' + ((el && el.className) || '') + ' ').indexOf(' ' + cls + ' ') !== -1; }
/* Specificity as [ids, classes+attrs+pseudo-classes, elements].
   The lift bug is a specificity fact, so it is computed, not
   string-matched: the revealed-card hover rule must outrank the
   reveal's own transform rule. */
function specOf(sel) {
  var s = String(sel);
  var ids = (s.match(/#[\w-]+/g) || []).length;
  var classes = (s.match(/\.[\w-]+/g) || []).length;
  var attrs = (s.match(/\[[^\]]+\]/g) || []).length;
  var pseudos = (s.match(/:(?!:)[\w-]+(\([^)]*\))?/g) || []).length;
  var stripped = s.replace(/#[\w-]+/g, '').replace(/\.[\w-]+/g, '').replace(/\[[^\]]+\]/g, '').replace(/::?[\w-]+(\([^)]*\))?/g, '');
  var elements = (stripped.match(/[A-Za-z][\w-]*/g) || []).length;
  return [ids, classes + attrs + pseudos, elements];
}
function specGt(a, b) { for (var i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] > b[i]; } return false; }
function ruleBody(css, sel) {
  var i = css.indexOf(sel);
  if (i === -1) return null;
  var open = css.indexOf('{', i);
  var close = css.indexOf('}', open);
  if (open === -1 || close === -1) return null;
  return css.slice(open + 1, close);
}

/* Fake IntersectionObservers, installed per section by assigning
   globalThis.IntersectionObserver before rendering (run() reads it
   at call time). DeliveringIO reports every observed target as
   intersecting on demand; NeverIO records observes and never calls
   back — the 162 px live failure, reproduced: the observer exists,
   the elements are observed, the delivery never comes. */
var ioInstances = [];
function DeliveringIO(cb, opts) { this._cb = cb; this._opts = opts; this.targets = []; ioInstances.push(this); DeliveringIO.lastOpts = opts; }
DeliveringIO.prototype.observe = function (el) { this.targets.push(el); };
DeliveringIO.prototype.unobserve = function (el) { var i = this.targets.indexOf(el); if (i !== -1) this.targets.splice(i, 1); };
DeliveringIO.prototype.disconnect = function () { this.targets = []; };
function deliverIO() {
  ioInstances.slice().forEach(function (io) {
    io.targets.slice().forEach(function (t) { io._cb([{ target: t, isIntersecting: true }]); });
  });
}
function NeverIO(cb, opts) { this._cb = cb; this._opts = opts; this.observed = []; NeverIO.lastOpts = opts; }
NeverIO.prototype.observe = function (el) { this.observed.push(el); };
NeverIO.prototype.unobserve = function () {};
NeverIO.prototype.disconnect = function () {};

console.log('== Follow-up Worker 8 (C4 + N1): landing animation + hero guarantee ==');
console.log('   (independent re-derivation: flagship ' + totCols + ' cols / ' + totBeams + ' beams / longest ' + longest.id + ' ' + longest.span.toFixed(1) + ' m; floors ' + floorCols.join('/') + ' cols)');

/* ---------- A. Root causes, proven from the code ---------- */
{
  check('A1: a revealed-card hover rule exists that out-specifics the reveal transform',
    mainCss.indexOf('.a2s-anim .a2s-reveal.a2s-in.a2s-land-card:hover') !== -1 &&
    (function () { var b = ruleBody(mainCss, '.a2s-anim .a2s-reveal.a2s-in.a2s-land-card:hover'); return b !== null && b.indexOf('translateY(-4px)') !== -1; })());
  check('A2: NO landing rule forces the primary CTA hover back to the resting red (settled hover must differ from rest)',
    mainCss.indexOf('.hero-cta .btn-primary:hover:not(:disabled) { background: var(--primary); }') === -1);
  check('A3: NO landing rule forces the secondary CTA hover back to the resting white',
    mainCss.indexOf('.hero-cta .btn-secondary:hover:not(:disabled) { background: var(--surface-container-lowest); }') === -1);
  check('A4: run() schedules a hero fallback (1200 ms, forces the hero + split words to their final state)',
    vpSrc.indexOf('HERO_FORCE_MS') !== -1 && vpSrc.indexOf('1200') !== -1 && vpSrc.indexOf('a2s-split-done') !== -1);
  check('A5: run() schedules a global reveal fallback (4000 ms, forces every reveal visible)',
    vpSrc.indexOf('ALL_FORCE_MS') !== -1 && vpSrc.indexOf('4000') !== -1);
  check('A6: the observer fires sooner (threshold 0.05, no -8% bottom cut)',
    vpSrc.indexOf('threshold: 0.05') !== -1 && vpSrc.indexOf("rootMargin: '0px'") !== -1 && vpSrc.indexOf('threshold: 0.1') === -1);
  check('A7: the split-word rescue rule exists (forced final state if the word animation never ran)',
    mainCss.indexOf('.a2s-anim.a2s-split-done .a2s-split-word') !== -1 &&
    (function () { var b = ruleBody(mainCss, '.a2s-anim.a2s-split-done .a2s-split-word'); return b !== null && b.indexOf('opacity: 1') !== -1 && b.indexOf('animation: none') !== -1; })());
}

/* ---------- B. CTA sweep — visible on hover ---------- */
{
  check('B1: primary sweep is a wide, strong light band (not a faint streak)',
    mainCss.indexOf('linear-gradient(105deg, transparent 30%, rgba(255,255,255,0.55) 50%, transparent 70%)') !== -1);
  check('B2: secondary sweep is a strong vermilion band (not a 0.14 wash)',
    mainCss.indexOf('linear-gradient(105deg, transparent 30%, rgba(147,0,11,0.30) 50%, transparent 70%)') !== -1);
  check('B3: the sweep travels slowly enough to see (500 ms, was 200 ms)',
    mainCss.indexOf('transition: transform 500ms cubic-bezier(0.2,0,0,1)') !== -1);
  check('B4: the sweep still travels -130% to +130% across the button',
    mainCss.indexOf('translateX(-130%)') !== -1 && mainCss.indexOf('.hero-cta .btn:hover::before') !== -1 && mainCss.indexOf('translateX(130%)') !== -1);
  check('B5: press scale 0.98 kept',
    mainCss.indexOf('.hero-cta .btn:active:not(:disabled) { transform: scale(0.98); }') !== -1);
  check('B5b: the base primary hover ends at #B91C1C (persistent change, not the resting #93000B)',
    mainCss.indexOf('.btn-primary:hover:not(:disabled) { background: var(--primary-container);') !== -1);
}

/* ---------- C. Card lift / glow — visible on hover ---------- */
{
  var revealInSpec = specOf('.a2s-anim .a2s-reveal.a2s-in');
  var oldHoverSpec = specOf('.a2s-land-card:hover');
  var newHoverSpec = specOf('.a2s-anim .a2s-reveal.a2s-in.a2s-land-card:hover');
  check('C1: the revealed-card hover rule exists AND outranks the reveal transform (specificity proof — this is why the lift was dead)',
    mainCss.indexOf('.a2s-anim .a2s-reveal.a2s-in.a2s-land-card:hover') !== -1 &&
    (function () { var b = ruleBody(mainCss, '.a2s-anim .a2s-reveal.a2s-in.a2s-land-card:hover'); return b !== null && b.indexOf('translateY(-4px)') !== -1; })() &&
    specGt(newHoverSpec, revealInSpec) && specGt(revealInSpec, oldHoverSpec),
    'reveal-in=' + JSON.stringify(revealInSpec) + ' old-hover=' + JSON.stringify(oldHoverSpec) + ' new-hover=' + JSON.stringify(newHoverSpec));
  check('C2: the base card hover lifts 4 px with a vermilion border (was 2 px)',
    (function () { var b = ruleBody(mainCss, '.a2s-land-card:hover'); return b !== null && b.indexOf('translateY(-4px)') !== -1 && b.indexOf('border-color: var(--primary)') !== -1; })());
  check('C3: the cursor glow is strong enough to see (0.18 alpha, was 0.07)',
    mainCss.indexOf('rgba(147, 0, 11, 0.18)') !== -1 && mainCss.indexOf('rgba(147, 0, 11, 0.07)') === -1);
  check('C4: the reveal transition on landing cards covers border-color (was opacity + transform only, so the border flipped instantly)',
    (function () { var b = ruleBody(mainCss, '.a2s-anim .a2s-land-card.a2s-reveal'); return b !== null && b.indexOf('border-color 200ms') !== -1 && b.indexOf('opacity 450ms') !== -1; })());
  check('C5: no drop shadow added (Stitch zero-shadow rule kept)',
    (function () {
      var i = mainCss.indexOf('article.a2s-card[data-project], .a2s-land-card {');
      if (i === -1) return false;
      return mainCss.slice(i, i + 400).indexOf('box-shadow') === -1;
    })());
  check('C6: reduced motion switches the new hover lift + transition off too',
    mainCss.indexOf('.a2s-anim .a2s-reveal.a2s-in.a2s-land-card:hover { transform: none; }') !== -1 &&
    mainCss.indexOf('.a2s-anim .a2s-land-card.a2s-reveal { transition: none; }') !== -1);
}

/* ---------- D. Scroll reveals — on every landing section, visibly ---------- */
{
  const land = renderRouteCtx('', null);
  const reveals = land.root.querySelectorAll('.a2s-reveal');
  eq('D1: every landing section carries the scroll reveal (11 — the section head is no longer missing)', reveals.length, 11);
  check('D2: the "From architectural DXF..." section head carries the reveal',
    (function () { var h = land.root.querySelector('.a2s-land-sec-head'); return !!h && hasCls(h, 'a2s-reveal'); })());
  check('D3: the reveal is slow and large enough to see (450 ms + 24 px, was 200 ms + 16 px)',
    mainCss.indexOf('transition: opacity 450ms cubic-bezier(0.2,0,0,1), transform 450ms cubic-bezier(0.2,0,0,1)') !== -1 &&
    mainCss.indexOf('transform: translateY(24px)') !== -1);
  const how = renderRouteCtx('how', null);
  eq('D4: how-it-works still carries 9 reveals (unchanged)', how.root.querySelectorAll('.a2s-reveal').length, 9);

  // IO path, behavioural: a delivering observer reveals everything
  // BEFORE any fallback timer could fire.
  ioInstances.length = 0;
  globalThis.IntersectionObserver = DeliveringIO;
  const landIO = renderRouteCtx('', null);
  deliverIO();
  eq('D5: with a delivering observer, all 11 landing reveals get .a2s-in via IO', landIO.root.querySelectorAll('.a2s-in').length, 11);
  check('D5b: the observer was constructed with the new options (threshold 0.05, rootMargin 0px)',
    !!DeliveringIO.lastOpts && DeliveringIO.lastOpts.threshold === 0.05 && DeliveringIO.lastOpts.rootMargin === '0px',
    'opts=' + JSON.stringify(DeliveringIO.lastOpts));
  A2S.publicEffects.run(landIO.root);
  eq('D7: run() is idempotent (second call adds nothing)', landIO.root.querySelectorAll('.a2s-in').length, 11);
  delete globalThis.IntersectionObserver;

  // No-IO path (existing behaviour, preserved): everything shows at once.
  const landNoIO = renderRouteCtx('', null);
  eq('D6: without IntersectionObserver, all 11 landing reveals are shown at once', landNoIO.root.querySelectorAll('.a2s-in').length, 11);
}

/* ---------- E. Hero guarantee + guards (synchronous) ---------- */
{
  check('E1: fallback timings are the promised ones (hero 1200 ms, all 4000 ms)',
    A2S.publicEffects.HERO_FORCE_MS === 1200 && A2S.publicEffects.ALL_FORCE_MS === 4000,
    'hero=' + A2S.publicEffects.HERO_FORCE_MS + ' all=' + A2S.publicEffects.ALL_FORCE_MS);
  check('E2: the fallback path is width-independent (no viewport-width condition anywhere in views-public.js)',
    vpSrc.indexOf('innerWidth') === -1 && vpSrc.indexOf('clientWidth') === -1);
  eq('E3: EXAMPLES data untouched (exactly 1 entry, the flagship)', A2S.data.EXAMPLES.length, 1);
  check('E3b: that entry is still the flagship apartment-3storey', A2S.data.EXAMPLES[0] && A2S.data.EXAMPLES[0].id === 'apartment-3storey');
  eq('E4: flagship figures unchanged (74 columns / 91 beams, re-derived)', totCols + '/' + totBeams, '74/91');
  check('E5: the 0.95 vs 0.87 steel factor is untouched (trace still As = M/(0.87·fy·z))',
    vpSrc.indexOf('As = M/(0.87·fy·z)') !== -1);
  check('E6: views-app.js carries no landing-effect code',
    vaSrc.indexOf('a2s-split') === -1 && vaSrc.indexOf('a2s-reveal') === -1 && vaSrc.indexOf('publicEffects') === -1);
}

/* Deferred: the fallback timers, against an observer that NEVER
   delivers (the N1 reproduction). Rendered HERE, after the
   synchronous body, so the 1200/4000 ms timers start now — a long
   sync body must not eat them (Stage G lesson). Four renders, one
   per width the live check used; the fallback is a timer, not a
   geometry check, so it must fire identically at every width. */
setTimeout(function () {
  globalThis.IntersectionObserver = NeverIO;
  var widths = [162, 390, 629, 1280];
  var renders = widths.map(function (w) {
    var land = renderRouteCtx('', null);
    return { width: w, land: land, heroCopy: land.root.querySelector('.a2s-land-hero-copy'), heroCardWrap: land.root.querySelector('.a2s-land-hero-card') };
  });
  setTimeout(function () {
    // ~500 ms after render: the gate still hides (control — the
    // animation was not deleted), .a2s-anim is present.
    renders.forEach(function (r) {
      check('F1: hero still hidden before the fallback fires (' + r.width + ' px)', !!r.heroCopy && !hasCls(r.heroCopy, 'a2s-in'));
      check('F2: .a2s-anim present at 500 ms (' + r.width + ' px)', hasCls(r.land.root, 'a2s-anim'));
    });
    setTimeout(function () {
      // ~1400 ms after render: the 1200 ms hero fallback has fired.
      renders.forEach(function (r) {
        check('F3: hero copy forced visible by the 1200 ms fallback (' + r.width + ' px)', !!r.heroCopy && hasCls(r.heroCopy, 'a2s-in'));
        check('F4: split words forced to their final state (' + r.width + ' px)', hasCls(r.land.root, 'a2s-split-done'));
        check('F5: hero preview card forced visible (' + r.width + ' px)',
          (function () { var a = r.heroCardWrap && r.heroCardWrap.querySelector('.a2s-land-card'); return !!a && hasCls(a, 'a2s-in'); })());
        check('F7: fallback scheduled once per root (' + r.width + ' px)', r.land.root.getAttribute('data-a2s-fallback') === '1');
      });
      setTimeout(function () {
        // ~4300 ms after render: the 4000 ms global net has fired.
        renders.forEach(function (r) {
          var total = r.land.root.querySelectorAll('.a2s-reveal').length;
          var shown = r.land.root.querySelectorAll('.a2s-in').length;
          check('F6: every landing reveal forced visible by the 4000 ms net (' + r.width + ' px)', total === 11 && shown === total, 'in=' + shown + ' of ' + total);
        });
        delete globalThis.IntersectionObserver;
        console.log('\n' + passes + ' passed, ' + failures + ' failed.');
        if (failures) { console.log('WORKER 8 CHECKS FAILED'); process.exit(1); }
        console.log('ALL WORKER 8 CHECKS PASSED');
      }, 2900);
    }, 900);
  }, 500);
}, 300);
