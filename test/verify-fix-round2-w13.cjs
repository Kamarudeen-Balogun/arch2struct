#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w13.cjs
 *
 * Follow-up round Worker 13 (1 Jan 2027) — issue M5: the landing
 * "Inspect Beam B30 (6.7 m)" bottom sheet shows
 * "Bars provided [object Object] (339.3 mm²)", and the sheet covers
 * roughly the lower 55% of the screen (taller than the 42vh maximum).
 *
 * DIAGNOSIS, proven from the code + Node probes on the real flagship
 * data (probe /tmp/probe-w13.cjs, pre-fix tree), not assumed:
 * (1) BARS — the design engine's mid.bars is an OBJECT, not a
 *     string: longestBeamTrace(EXAMPLES[0]) is B30 (6.7 m, First
 *     floor) with design.mid = { AsReq: 361.1, AsProv: 402.2,
 *     bars: { count: 2, dia: 16, area: 402.2 } } (was AsReq 328.8,
 *     3Y12 / 339.3 before the 0.87 steel-factor change, 1 Jan
 *     2027). The trace modal
 *     (openBeamTraceModal, js/views-public.js) did
 *     `var bars = mid.bars || ''` and then `esc(bars)`, and esc()
 *     is String(s) — so the object stringified to "[object Object]"
 *     and the live sheet read "Bars provided [object Object]
 *     (339.3 mm²)". The probe rendered the REAL modal through the
 *     landing Inspect click and reproduced that exact line.
 *     It is the ONLY such site: the member pop-up renders no bars
 *     at all, and every other bars rendering in the app formats the
 *     object explicitly (count + 'Y' + dia, or slabBarsLabel) —
 *     grepped, no other esc(bars)/String(bars) exists. B14
 *     ({count:2, dia:16, area:402.2}) and B17 ({count:2, dia:12,
 *     area:226.2}) carry the same object shape, so any beam's trace
 *     showed it — the bug is in the shared modal builder, not B30.
 * (2) HEIGHT — the 42vh cap IS declared for the phone modal
 *     (css/main.css, @media max-width:899px:
 *     `.modal { ... max-height: 42vh; ... }`), but it is the ONLY
 *     cap on that sheet: main.css contains NO "42dvh" anywhere.
 *     vh measures the LARGE viewport; with the phone browser's
 *     dynamic toolbar showing, 42% of the large viewport is ~55%
 *     of the VISIBLE height (42 / 0.55 ≈ 76% visible fraction —
 *     exactly the live sheet's "roughly the lower 55%"). The
 *     member pop-up (.a2s-member-pop, js/views-app.js) already
 *     carries the dvh fix (`max-height:42vh;max-height:42dvh`)
 *     from the earlier DEFECT 5 fix — the site .modal never got
 *     it. No competing .modal max-height rule exists anywhere
 *     (only `.modal.a2s-land-modal { max-width: 512px }`, width
 *     only), so the missing dvh line is the whole height story.
 *
 * FIX (js/views-public.js + css/main.css, no data/engine change):
 * - Bars: new barsText() formats a bars object as bar text
 *   ("3Y12": count + 'Y' + dia) — the same bars the engine chose —
 *   and the modal uses barsText(mid.bars). A plain string passes
 *   through; anything without count+dia renders nothing, so the
 *   row is omitted rather than invented. Exposed as A2S.barsText
 *   for this suite (same pattern as the views-app test hooks).
 *   NOTE (Worker, bar notation Y, 1 Jan 2027): barsText wrote
 *   'T' ("3T12") when Worker 13 built it, per the M5 task text,
 *   while the app's other beam renderers wrote 'Y' ("3Y12").
 *   Owner decision 1 Jan 2027 ~21:55 WAT: bar notation is "Y"
 *   everywhere — barsText now writes 'Y', and section G of this
 *   suite pins that NO 'T' bar notation appears in any rendered
 *   output (trace modal, member pop-up, BBS, detailing, report).
 * - Height: the phone .modal rule gains `max-height: 42dvh`
 *   after the 42vh fallback, so the sheet is capped at 42% of the
 *   VISIBLE height on phones (the shared .modal class, so every
 *   modal — trace, upload, export, fix-it — gets it, not just B30).
 *   The other sheets (.a2s-sheet, .a2s-sheet-drawer,
 *   .a2s-editor-panel, .a2s-wb-panel, .a2s-wb-panel-tall) keep
 *   their existing 42vh caps untouched — they still lack dvh
 *   (same latent issue as .modal had); extending dvh to them is
 *   a coordinator decision, not this fix. This suite pins that
 *   none of them regresses past 42vh.
 *
 * Written FAIL-BEFORE: run against the pre-fix code it fails on
 * the fix items (sections A/B/C/D below); after the fix it
 * passes. Fail-before numbers are in the build log.
 *
 * Harness limits (stated, not claimed): the stub has no layout,
 * paint or real browser viewport, so "at 390/629 px" here means
 * the CSS cascade resolver proves the winning max-height
 * declarations at those widths from the real main.css +
 * injected CSS, and the vh-vs-visible arithmetic is computed
 * from the live-observed 55% figure — not a layout measurement
 * at those widths. The live-browser re-check (desktop AND 390 px)
 * must still confirm on the live site: the B30 sheet reads
 * "2Y16 (402.2 mm²)" and covers at most ~42% of the visible
 * height with its content scrolling inside. Never DONE on
 * harness alone.
 *
 * How to run: node test/verify-fix-round2-w13.cjs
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
function bt(x) { return (typeof A2S.barsText === 'function') ? A2S.barsText(x) : undefined; }
function findAttr(node, attr) {
  var out = [];
  (function walk(n) { (n.children || []).forEach(function (c) { if (c.getAttribute && c.getAttribute(attr) !== null) out.push(c); walk(c); }); })(node);
  return out;
}
/* The trace modal is a .modal-overlay appended to #modal-root or
   document.body; its first child is the .modal. The stub's
   innerHTML getter on a parent built by appendChild is empty, so
   read the modal child's own innerHTML. */
function openModalEl() {
  var ov = null;
  bodyEl.children.forEach(function (c) { if (c.className && c.className.indexOf('modal-overlay') !== -1) ov = c; });
  if (!ov) return null;
  return { overlay: ov, modal: ov.children[0] || null, html: (ov.children[0] && ov.children[0].innerHTML) || '' };
}
function closeOpenModal() {
  var m = openModalEl();
  if (m && m.modal) { var b = findAttr(m.modal, 'data-m-trace-close')[0]; if (b) b.click(); }
  var gone = true;
  bodyEl.children.forEach(function (c) { if (c.className && c.className.indexOf('modal-overlay') !== -1) gone = false; });
  return gone;
}

/* Real figures, recomputed from the live engine — never trusted
   from the rendered text. */
const prefs = A2S.store.defaultPrefs();
const flagshipEx = A2S.data.EXAMPLES[0];
const run = A2S.viewsApp.designFor(flagshipEx);
const designBeams = (run.design && run.design.beams) || [];
const BAR_AREAS = { 8: 50.3, 10: 78.5, 12: 113.1, 16: 201.1, 20: 314.2, 25: 490.9 };

/* Worker, bar notation Y, 1 Jan 2027 — fixtures for section G:
   the BBS, the detail sheets and the report for the flagship run,
   so G can prove no 'T' bar notation appears in any of them. */
const bbsCtxG = {
  storeyHeightMm: run.layouts.map(function (l) { return ((typeof l.height === 'number' && isFinite(l.height)) ? l.height : 3.0) * 1000; }),
  fcu: run.design.settings.fcu, fy: run.design.settings.fy, coverMm: run.design.coverMm
};
const flagBBSG = A2S.bbs.buildBBS(run.design, bbsCtxG);
const flagDetailsG = A2S.detailing.buildDetails(flagBBSG, run.design);
const flagReportG = A2S.report.buildReport(flagshipEx, run.layouts, run.loads, run.design, null, flagBBSG);

/* --- CSS cascade resolver (small, for .modal + the sheets) ---
   Strips comments, then collects every @media (max-width: Npx)
   block by brace matching; a block applies at width W when W <= N.
   ruleBody returns the declarations of the FIRST rule whose
   selector list contains exactly `sel` inside the given text. */
function stripComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ''); }
function mediaBlocks(css) {
  var out = [];
  var re = /@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)\s*\{/g, m;
  while ((m = re.exec(css))) {
    var depth = 1, i = re.lastIndex;
    while (i < css.length && depth > 0) { if (css[i] === '{') depth++; else if (css[i] === '}') depth--; i++; }
    out.push({ max: parseInt(m[1], 10), body: css.slice(re.lastIndex, i - 1) });
  }
  return out;
}
function ruleBodiesIn(text, sel) {
  var out = [];
  var escSel = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  var re = new RegExp(escSel + '\\s*\\{([^}]*)\\}', 'g'), m;
  while ((m = re.exec(text))) out.push(m[1]);
  return out;
}
function maxHeights(body) {
  return (body.match(/max-height\s*:\s*([^;]+);?/g) || []).map(function (d) { return d.replace(/max-height\s*:\s*/, '').replace(/;$/, '').trim(); });
}
/* Winning max-height declarations for selector `sel` at width W,
   in source order, across the base CSS plus every applicable
   @media (max-width) block. Later declarations win; a dvh line
   after a vh line is the fallback-then-cap pair. */
function winningMaxHeights(css, sel, width) {
  var clean = stripComments(css);
  var out = [];
  /* Base (non-media) rules: strip the media blocks out first. */
  var base = clean;
  mediaBlocks(clean).forEach(function (b) { base = base.replace(b.body, ''); });
  ruleBodiesIn(base, sel).forEach(function (b) { maxHeights(b).forEach(function (h) { out.push(h); }); });
  mediaBlocks(clean).forEach(function (b) {
    if (width <= b.max) ruleBodiesIn(b.body, sel).forEach(function (bd) { maxHeights(bd).forEach(function (h) { out.push(h); }); });
  });
  return out;
}
function allPhoneMaxHeights(css, width) {
  /* Every vh/dvh max-height inside any @media (max-width) block
     that applies at `width`, with its selector context, so no
     sheet can hide a taller cap. */
  var clean = stripComments(css);
  var out = [];
  mediaBlocks(clean).forEach(function (b) {
    if (width > b.max) return;
    var re = /([^{}]+)\{([^{}]*)\}/g, m;
    while ((m = re.exec(b.body))) {
      maxHeights(m[2]).forEach(function (h) {
        var vm = /^([\d.]+)(vh|dvh)$/.exec(h);
        if (vm) out.push({ sel: m[1].trim(), value: parseFloat(vm[1]), unit: vm[2] });
      });
    }
  });
  return out;
}

/* ================= A. Root cause, from the code + real data ===== */
console.log('A. Root cause (bars object + missing dvh cap)');
const traceB30 = A2S.viewsApp.longestBeamTrace(flagshipEx);
eq('A1: longest-span beam is B30', traceB30 && traceB30.id, 'B30');
eq('A2: B30 span is 6.7 m', traceB30 && traceB30.L, 6.7);
check('A3: B30 mid.bars is an OBJECT {count:2, dia:16, area:402.2}',
  traceB30 && typeof traceB30.design.mid.bars === 'object' &&
  traceB30.design.mid.bars.count === 2 && traceB30.design.mid.bars.dia === 16 &&
  traceB30.design.mid.bars.area === 402.2,
  'got ' + JSON.stringify(traceB30 && traceB30.design.mid.bars));
check('A4: String() on that object is exactly "[object Object]"',
  String(traceB30.design.mid.bars) === '[object Object]');
eq('A5: B30 AsReq is 361.1 mm² (the sheet\'s required figure)', traceB30.design.mid.AsReq, 361.1);
eq('A6: B30 AsProv is 402.2 mm² (the sheet\'s "(402.2 mm²)")', traceB30.design.mid.AsProv, 402.2);
check('A7: barsText exists and formats B30\'s bars object as "2Y16"',
  typeof A2S.barsText === 'function' && A2S.barsText(traceB30.design.mid.bars) === '2Y16',
  'got ' + (typeof A2S.barsText === 'function' ? A2S.barsText(traceB30.design.mid.bars) : typeof A2S.barsText));
check('A8: the trace modal formats bars via barsText(mid.bars), never String()s the object',
  vpSrc.indexOf('barsText(mid.bars)') !== -1 && vpSrc.indexOf('var bars = mid.bars ||') === -1,
  'barsText(mid.bars) present: ' + (vpSrc.indexOf('barsText(mid.bars)') !== -1));
check('A9: phone .modal rule carries max-height:42dvh AFTER the 42vh fallback',
  (function () {
    var h = winningMaxHeights(mainCss, '.modal', 390);
    return h.length === 2 && h[0] === '42vh' && h[1] === '42dvh';
  })(),
  'winning max-heights at 390px: ' + JSON.stringify(winningMaxHeights(mainCss, '.modal', 390)));
check('A10: the 0.95 vs 0.87 steel factor is untouched (trace still As = M/(0.87·fy·z); "0.95·fy = 437" occurs only in the "never Stitch\'s" comment)',
  vpSrc.indexOf('As = M/(0.87·fy·z)') !== -1 &&
  (function () {
    var occ = [], i = -1;
    while ((i = vpSrc.indexOf('0.95·fy = 437', i + 1)) !== -1) occ.push(i);
    if (occ.length !== 1) return false;
    var lineStart = vpSrc.lastIndexOf('\n', occ[0]) + 1;
    var line = vpSrc.slice(lineStart, vpSrc.indexOf('\n', occ[0]));
    return line.indexOf("never Stitch's") !== -1;
  })());

/* ================= B. B30 sheet through the real UI ============= */
console.log('B. B30 trace sheet (landing Inspect click, real modal)');
const land = renderRouteCtx('', null);
check('B1: landing has the "Inspect Beam B30 (6.7 m)" button', land.html.indexOf('Inspect Beam B30 (6.7 m)') !== -1);
const traceBtns = findAttr(land.root, 'data-m-preview-trace');
eq('B2: exactly one Inspect button on the landing', traceBtns.length, 1);
traceBtns[0].click();
const mB30 = openModalEl();
check('B3: clicking Inspect opens a .modal inside a .modal-overlay', !!mB30 && !!mB30.modal &&
  (mB30.modal.className || '').indexOf('modal') !== -1 &&
  (mB30.overlay.className || '').indexOf('modal-overlay') !== -1);
check('B4: B30 sheet reads "Bars provided 2Y16 (402.2 mm²)"',
  mB30 && mB30.html.indexOf('Bars provided</dt><dd>2Y16 (402.2 mm²)') !== -1,
  'modal html: ' + (mB30 ? mB30.html.slice(0, 400) : 'NO MODAL'));
check('B5: no "[object Object]" anywhere in the B30 sheet', mB30 && mB30.html.indexOf('[object Object]') === -1);
// B6 z was 387.4 mm before the 0.87 steel-factor change (1 Jan
  // 2027): the pick changed 3Y12 -> 2Y16, so d fell 411 -> 409
  // (d = h - cover - link - bar/2) and z fell with it; As,req rose
  // 328.8 -> 361.1 at 0.87·fy. M and K are unchanged.
  check('B6: the rest of the B30 trace is intact (M, K, z, As req, PASS, clause)',
  mB30 && mB30.html.indexOf('55.7 kNm') !== -1 && mB30.html.indexOf('0.049 (limit 0.156)') !== -1 &&
  mB30.html.indexOf('385.2 mm') !== -1 && mB30.html.indexOf('As = M/(0.87·fy·z) = 361.1 mm²') !== -1 &&
  mB30.html.indexOf('✓ PASS') !== -1 && mB30.html.indexOf('BS 8110 Cl. 3.4.4.4') !== -1);
check('B7: Close dismisses the B30 sheet', closeOpenModal());

/* ================= C. Other beams (general path, not B30-only) == */
console.log('C. Other beams through the same shared modal builder');
const faq = renderRouteCtx('faq', null);
const faqBtns = findAttr(faq.root, 'data-faq-trace');
eq('C1: FAQ has the "View B14 Trace" button', faqBtns.length, 1);
faqBtns[0].click();
const mB14 = openModalEl();
check('C2: FAQ trace opens the B14 sheet', mB14 && mB14.html.indexOf('Beam B14 — design trace') !== -1);
check('C3: B14 sheet reads "Bars provided 2Y16 (402.2 mm²)"',
  mB14 && mB14.html.indexOf('Bars provided</dt><dd>2Y16 (402.2 mm²)') !== -1,
  'modal html: ' + (mB14 ? mB14.html.slice(0, 300) : 'NO MODAL'));
check('C4: no "[object Object]" anywhere in the B14 sheet', mB14 && mB14.html.indexOf('[object Object]') === -1);
check('C5: Close dismisses the B14 sheet', closeOpenModal());
const traceB17 = A2S.viewsApp.beamTraceById(flagshipEx, 'B17');
check('C6: B17 (third beam, data path) formats as "2Y12" with AsProv 226.2',
  traceB17 && bt(traceB17.design.mid.bars) === '2Y12' && traceB17.design.mid.AsProv === 226.2,
  'got ' + (traceB17 ? bt(traceB17.design.mid.bars) + ' / ' + traceB17.design.mid.AsProv : 'null'));
eq('C7: the design run has 91 beams (no data change)', designBeams.length, 91);
(function () {
  /* 86 beams carry a bars object; 5 Ground-floor beams FAIL with
     mid.bars === null and AsProv 0 (the engine found no bar group
     that fits — AsReq 1757–2239 mm²). For those the modal OMITS
     the Bars row (barsText -> '' -> the (bars ? ... : '') guard),
     exactly as before the fix; it never prints "[object Object]". */
  var bad = [], noBars = [];
  designBeams.forEach(function (b) {
    var bars = b.design && b.design.mid && b.design.mid.bars;
    if (!bars) { noBars.push(b); return; }
    var text = bt(bars);
    if (!/^\d+Y\d+$/.test(text)) { bad.push(b.id + ':text=' + JSON.stringify(text)); return; }
    var expect = bars.count * BAR_AREAS[bars.dia];
    if (Math.abs(bars.area - expect) > 0.15) bad.push(b.id + ':area=' + bars.area + ' vs ' + expect);
  });
  check('C8: every beam WITH bars formats to bar text (count Y dia) with area = count × bar area (' + (designBeams.length - noBars.length) + ' beams)', bad.length === 0,
    bad.length ? bad.slice(0, 5).join('; ') + (bad.length > 5 ? ' … +' + (bad.length - 5) : '') : '');
  check('C8b: exactly 5 beams have NO bars (mid.bars null, AsProv 0, all Ground floor, all FAIL) and barsText gives "" for each — the row is omitted, never "[object Object]"',
    noBars.length === 5 && noBars.every(function (b) {
      return b.floorIndex === 0 && b.pass === false &&
        b.design.mid.AsProv === 0 && bt(b.design.mid.bars) === '';
    }),
    'no-bars beams: ' + noBars.map(function (b) { return b.id + '/F' + b.floorIndex + '/pass=' + b.pass + '/AsProv=' + b.design.mid.AsProv; }).join(', '));
  check('C8c: the Bars row is conditional — the modal builder still guards it with (bars ? ... : \'\')',
    vpSrc.indexOf("(bars ? '<div><dt>Bars provided") !== -1);
})();
check('C9: barsText edge cases — null/undefined/{} give "", a string passes through',
  bt(null) === '' && bt(undefined) === '' && bt({}) === '' &&
  bt({ count: 3 }) === '' && bt('3Y12') === '3Y12');

/* ================= D. Sheet height at 390 / 629 / desktop ======= */
console.log('D. Mobile bottom-sheet cap (cascade-resolved, real CSS)');
check('D1: at 390px the phone .modal cap is [42vh, 42dvh] (dvh last, wins where supported)',
  JSON.stringify(winningMaxHeights(mainCss, '.modal', 390)) === JSON.stringify(['42vh', '42dvh']),
  'got ' + JSON.stringify(winningMaxHeights(mainCss, '.modal', 390)));
check('D2: at 629px the phone .modal cap is [42vh, 42dvh]',
  JSON.stringify(winningMaxHeights(mainCss, '.modal', 629)) === JSON.stringify(['42vh', '42dvh']),
  'got ' + JSON.stringify(winningMaxHeights(mainCss, '.modal', 629)));
check('D3: at 1280px (desktop) no 42vh/42dvh cap applies to .modal (base rule has no max-height)',
  winningMaxHeights(mainCss, '.modal', 1280).length === 0,
  'got ' + JSON.stringify(winningMaxHeights(mainCss, '.modal', 1280)));
check('D4: the cap lives in a max-width:899px block (phone only), not in the base .modal rule',
  (function () {
    var blocks = mediaBlocks(stripComments(mainCss)).filter(function (b) { return b.max === 899; });
    var inPhone = blocks.some(function (b) { return ruleBodiesIn(b.body, '.modal').some(function (bd) { return maxHeights(bd).length > 0; }); });
    var base = stripComments(mainCss);
    mediaBlocks(stripComments(mainCss)).forEach(function (b) { base = base.replace(b.body, ''); });
    var inBase = ruleBodiesIn(base, '.modal').some(function (bd) { return maxHeights(bd).length > 0; });
    return inPhone && !inBase;
  })());
check('D5: the modal still scrolls inside itself on the phone (overflow:auto on the capped rule)',
  (function () {
    var blocks = mediaBlocks(stripComments(mainCss)).filter(function (b) { return b.max === 899; });
    return blocks.some(function (b) { return ruleBodiesIn(b.body, '.modal').some(function (bd) { return /overflow\s*:\s*auto/.test(bd); }); });
  })());
check('D6: vh-vs-visible arithmetic — with the live-observed visible fraction (42/55 ≈ 0.764), 42vh was ~55% of visible; 42dvh is 42% of visible by definition',
  (function () {
    var visibleFraction = 42 / 55;
    var vhAsVisiblePct = 42 / visibleFraction;
    return Math.abs(vhAsVisiblePct - 55) < 0.5;
  })(),
  '42vh as % of visible: ' + (42 / (42 / 55)).toFixed(1) + '%');
check('D7: .modal.a2s-land-modal sets only max-width (no second max-height override)',
  (function () {
    var bodies = ruleBodiesIn(stripComments(mainCss), '.modal.a2s-land-modal');
    return bodies.length >= 1 && bodies.every(function (bd) { return maxHeights(bd).length === 0; });
  })());

/* ================= E. No other sheet regresses ================== */
console.log('E. Other sheets keep their 42vh caps (no regression)');
var sheetChecks = [
  ['.a2s-sheet', vaSrc, ['42vh']],
  ['.a2s-sheet-drawer', vaSrc, ['42vh']],
  ['.a2s-editor-panel', vaSrc, ['42vh']],
  ['.a2s-wb-panel', vaSrc, ['42vh']],
  ['.a2s-wb-panel.a2s-wb-panel-tall', vaSrc, ['42vh']],
  ['.a2s-member-pop', vaSrc, ['42vh', '42dvh']]
];
sheetChecks.forEach(function (sc) {
  var sel = sc[0], src = sc[1], want = sc[2];
  /* Phone-winning declarations at 390px: the base rule (88vh /
     100vh / calc desktop caps) is overridden by the later phone
     rule — the LAST winning declaration is the cap that applies. */
  var hs = winningMaxHeights(src, sel, 390);
  var last = hs.length ? hs[hs.length - 1] : null;
  check('E: ' + sel + ' still capped at ' + want.join(' + ') + ' on the phone (winning: ' + JSON.stringify(hs) + ')',
    hs.indexOf('42vh') !== -1 && last === want[want.length - 1],
    'got ' + JSON.stringify(hs));
});
check('E7: no vh/dvh max-height above 42 inside ANY applicable phone (<=899px) block, main.css + injected CSS, at 390px',
  (function () {
    var bad = [];
    allPhoneMaxHeights(mainCss, 390).forEach(function (e) { if (e.value > 42) bad.push('main.css ' + e.sel + ' ' + e.value + e.unit); });
    allPhoneMaxHeights(vaSrc, 390).forEach(function (e) { if (e.value > 42) bad.push('views-app.js ' + e.sel + ' ' + e.value + e.unit); });
    if (bad.length) console.log('    over-42 caps: ' + bad.join('; '));
    return bad.length === 0;
  })());
check('E8: no vh/dvh max-height above 42 inside any applicable phone block at 629px either',
  (function () {
    var bad = [];
    allPhoneMaxHeights(mainCss, 629).forEach(function (e) { if (e.value > 42) bad.push('main.css ' + e.sel); });
    allPhoneMaxHeights(vaSrc, 629).forEach(function (e) { if (e.value > 42) bad.push('views-app.js ' + e.sel); });
    return bad.length === 0;
  })());

/* ================= F. No collateral ============================= */
console.log('F. No collateral');
eq('F1: EXAMPLES still exactly one flagship entry', A2S.data.EXAMPLES.length, 1);
eq('F2: flagship id unchanged', A2S.data.EXAMPLES[0].id, 'apartment-3storey');
check('F3: no "[object Object]" anywhere in the rendered landing HTML', land.html.indexOf('[object Object]') === -1);
check('F4: no "[object Object]" anywhere in the rendered FAQ HTML', faq.html.indexOf('[object Object]') === -1);
check('F5: the design totals are unchanged (91 beams / 74 columns via the live layouts)',
  (function () {
    var totB = 0, totC = 0;
    run.layouts.forEach(function (l) { totB += l.beams.length; totC += l.columns.length; });
    return totB === 91 && totC === 74;
  })(),
  'layouts: ' + run.layouts.map(function (l) { return l.beams.length + '/' + l.columns.length; }).join(', '));

/* ================= G. Bar notation is 'Y' everywhere ========== */
/* Worker, bar notation Y, 1 Jan 2027 — owner decision 1 Jan 2027
   ~21:55 WAT: bar notation is "Y" everywhere. The trace modal was
   the only 'T' writer (barsText); sections A–C above now pin the
   'Y' text. This section pins the negative: NO 'T' bar notation
   (digit + T + bar dia) appears in ANY rendered output — trace
   modal, member pop-up, BBS, detailing, report — and that 'Y'
   bar text is present where bars are shown. The T-bar pattern
   needs a digit before the T, so BBS marks ('F0-B30-T1') and
   truss/node ids ('T1') cannot false-positive; the member pop-up
   renders no bars at all (wbMemberPopData carries no 'bars'
   reference — proven by the source slice in G7), so its check is
   that the builder cannot emit bar text of either letter. */
console.log('G. Bar notation "Y" everywhere (owner decision 1 Jan 2027)');
function tBarHits(s) { var m = String(s == null ? '' : s).match(/\b\dT(?:8|10|12|16|20|25|32|40)\b/g); return m || []; }
function yBarHits(s) { var m = String(s == null ? '' : s).match(/\b\dY(?:8|10|12|16|20|25|32|40)\b/g); return m || []; }
check('G1: B30 trace modal has no "T" bar notation', mB30 && tBarHits(mB30.html).length === 0,
  'hits: ' + tBarHits(mB30 ? mB30.html : '').join(', '));
check('G2: B14 trace modal has no "T" bar notation', mB14 && tBarHits(mB14.html).length === 0,
  'hits: ' + tBarHits(mB14 ? mB14.html : '').join(', '));
check('G3: rendered landing + FAQ HTML have no "T" bar notation', tBarHits(land.html + faq.html).length === 0,
  'hits: ' + tBarHits(land.html + faq.html).join(', '));
check('G4: BBS (whole flagship, 203 members / 558 lines) has no "T" bar notation and shows "Y" bar text',
  flagBBSG && tBarHits(JSON.stringify(flagBBSG)).length === 0 && yBarHits(JSON.stringify(flagBBSG)).length > 0,
  'T-hits: ' + tBarHits(JSON.stringify(flagBBSG)).join(', ') + '; Y-hits: ' + yBarHits(JSON.stringify(flagBBSG)).length);
check('G5: all 184 detail sheets have no "T" bar notation and show "Y" bar labels',
  flagDetailsG && flagDetailsG.length === 184 &&
  flagDetailsG.every(function (d) { return tBarHits(d.svg).length === 0; }) &&
  flagDetailsG.some(function (d) { return yBarHits(d.svg).length > 0; }),
  'sheets: ' + (flagDetailsG ? flagDetailsG.length : 'null'));
check('G6: report (whole project) has no "T" bar notation and shows "Y" bar text',
  flagReportG && tBarHits(JSON.stringify(flagReportG)).length === 0 && yBarHits(JSON.stringify(flagReportG)).length > 0,
  'T-hits: ' + tBarHits(JSON.stringify(flagReportG)).join(', '));
check('G7: the member pop-up builder cannot emit bar text — wbMemberPopData has no "bars" reference and no T/Y bar pattern',
  (function () {
    var a = vaSrc.indexOf('function wbMemberPopData');
    var b = vaSrc.indexOf('function wbMemberPopHTML', a);
    if (a === -1 || b === -1) return false;
    var body = vaSrc.slice(a, b);
    return body.indexOf('bars') === -1 && tBarHits(body).length === 0 && yBarHits(body).length === 0;
  })());
check('G8: no "T" bar notation remains in any product source file (js/*.js)',
  (function () {
    var bad = [];
    fs.readdirSync('/home/hatch/workspace/arch2struct/mvp/js').filter(function (f) { return f.slice(-3) === '.js'; }).forEach(function (f) {
      var h = tBarHits(fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/' + f, 'utf8'));
      if (h.length) bad.push(f + ':' + h.slice(0, 3).join(','));
    });
    if (bad.length) console.log('    T-bar hits in js/: ' + bad.join('; '));
    return bad.length === 0;
  })());
check('G9: barsText source writes "Y" (count + \'Y\' + dia) and no longer writes "T"',
  vpSrc.indexOf("bars.count + 'Y' + bars.dia") !== -1 && vpSrc.indexOf("bars.count + 'T' + bars.dia") === -1);

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
