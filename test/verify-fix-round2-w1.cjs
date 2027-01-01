#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w1.cjs
 *
 * Follow-up round, Worker 1 (A2 Editor Fit / plan framing + M1/M4
 * narrow-width, 1 Jan 2027): Fit must ACTUALLY frame the whole plan.
 *
 * What it proves, against the REAL flagship plan data (EXAMPLES[0],
 * all three floors), at desktop (svg 1568x410, the 1920x897 editor),
 * narrow 629 px (svg 597x360) and phone 390 px (svg 358x360):
 *  (1) Fit computes the fitted zoom (never a hard 100%) and the
 *      fitted view CONTAINS the whole plan + rulers furniture
 *      (rooms, labels, grid bubbles, dimensions, origin) — and the
 *      plan FILLS the worksheet (limiting-axis span >= 0.80, area
 *      fill >= 0.25 — the live "small rectangle" scores 0.35 / 0.09).
 *  (2) Fit after zooming out re-frames: zoom out x3 (~51%) then Fit
 *      returns to the fitted zoom with the plan wholly visible, and
 *      repeated Fit taps converge on the identical view.
 *  (3) A stale/off-canvas saved view is discarded for a fresh fit:
 *      the live desktop reopen centre (model 4.06, 16.30 — status
 *      X -1492 / Y 11352), a zoomed-out saved view (ratio 0.41),
 *      and an extreme saved view (ratio 8, centre 100 m away) all
 *      render as the fresh fit, never the stale offset.
 *  (4) setHeight (the fitPlanHeight / ResizeObserver path) never
 *      resurrects a stale view and never clips a fresh fit: stale
 *      view + setHeight x2 still fits fresh; fresh fit + setHeight
 *      x2 stays wholly contained (pre-fix: bottom 6 px clipped at
 *      desktop — the height-change centre shift).
 *  (5) The VIEW toolbar does not overlap the plan canvas or the
 *      storey tabs at any width: it is a static footer row of the
 *      worksheet (in normal flow below the worksheet body, above
 *      the drawing tabs), never absolutely positioned over the
 *      canvas — at 1280, 629 and 390 px.
 *  (6) At narrow widths the worksheet has real height: the shell
 *      chain (.a2s-wb-body > .a2s-wb-centre > .a2s-wb-centre-ws >
 *      .a2s-wrap > .a2s-ws > .a2s-ws-body) is flex:1 throughout at
 *      629/390 px (no percentage-height link — the pre-fix
 *      display:block + height:100% chain collapsed the body to
 *      zero height at 629 px, so the plan never appeared), and the
 *      route's Fit button frames the plan at 629/390 px.
 *
 * FAIL-BEFORE (pre-fix code, 1 Jan 2027): cases (3) stale view,
 * (3) zoomed-out saved view, (4) stale+setHeight and fresh+
 * setHeight, and (5)/(6) all fail — see the build log for the
 * numbers. After the fix every check passes.
 *
 * Harness limits (stated, not claimed): the DOM stub has no layout
 * engine — worksheet sizes are assigned (svg clientWidth /
 * clientHeight, ws-body clientHeight) and the ResizeObserver is
 * fired by hand, so the suite proves the code's geometry and the
 * stylesheet's cascade at 1280/629/390 px, not a real browser's
 * flex layout; a real 390 px live-browser re-check is still owed.
 * requestAnimationFrame does not exist in Node, so the renderer's
 * rAF re-fit is not exercised here (the sync fit + the explicit
 * setHeight calls are).
 */
'use strict';
globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
// --- minimal DOM stub (same pattern as verify-planview-render.cjs,
// plus the W6 additions the full-app render needs: select/textarea
// values, the a2s-views-style guard, and a recording ResizeObserver) ---
function decodeEntities(v) {
  return String(v).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function makeEl(tag) {
  var el = {
    tagName: (tag || 'div').toUpperCase(),
    children: [], parentNode: null,
    attributes: {}, _listeners: {},
    _html: '', className: '', disabled: false,
    value: '', type: '', checked: false,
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
  // textContent is a live accessor (as in a browser): reading it
  // walks the child text nodes, writing it replaces them. The app
  // sets it directly (syncPlanZoom, status text), so a plain field
  // would leave the children stale and any text read would lie.
  Object.defineProperty(el, 'textContent', {
    get: function () {
      var t = '';
      (this.children || []).forEach(function (c) { if (c.nodeType === 3) t += c.textContent || ''; else if (c.textContent) t += c.textContent; });
      return t;
    },
    set: function (v) {
      this.children = [{ nodeType: 3, textContent: String(v), parentNode: this }];
    }
  });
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
let styleInjectedW1 = false;
const bodyEl = makeEl('body');
const headEl = makeEl('head');
const _headAppend = headEl.appendChild;
headEl.appendChild = function (c) { if (c && c.tagName === 'STYLE' && c.id === 'a2s-views-style') styleInjectedW1 = true; return _headAppend.call(headEl, c); };
globalThis.document = {
  _listeners: {},
  getElementById: function (id) {
    if (id === 'a2s-views-style' && styleInjectedW1) return {};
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
// Recording ResizeObserver: the editor registers one on the
// worksheet body (fitPlanHeight); the suite fires it by hand after
// assigning the body's clientHeight, as a browser would on resize.
const ROSeenW1 = [];
globalThis.ResizeObserver = function (cb) { this._cb = cb; ROSeenW1.push(this); };
globalThis.ResizeObserver.prototype.observe = function (el) { this.el = el; };
globalThis.ResizeObserver.prototype.disconnect = function () {};

require('/home/hatch/workspace/arch2struct/mvp/js/geometry.js');
require('/home/hatch/workspace/arch2struct/mvp/js/dxf.js');
const engine = require('/home/hatch/workspace/arch2struct/mvp/js/engine.js');
require('/home/hatch/workspace/arch2struct/mvp/js/analysis.js');
require('/home/hatch/workspace/arch2struct/mvp/js/design.js');
const data = require('/home/hatch/workspace/arch2struct/mvp/js/data.js');
require('/home/hatch/workspace/arch2struct/mvp/js/store.js');
require('/home/hatch/workspace/arch2struct/mvp/js/report.js');
require('/home/hatch/workspace/arch2struct/mvp/js/views-app.js');
const planview = require('/home/hatch/workspace/arch2struct/mvp/js/planview.js');
require('/home/hatch/workspace/arch2struct/mvp/js/frame3d.js');
require('/home/hatch/workspace/arch2struct/mvp/js/views-public.js');
const A2S = globalThis.A2S;
A2S.bbs = require('/home/hatch/workspace/arch2struct/mvp/js/bbs.js');
A2S.detailing = require('/home/hatch/workspace/arch2struct/mvp/js/detailing.js');
A2S.cleanup = require('/home/hatch/workspace/arch2struct/mvp/js/cleanup.js');
A2S.lateral = require('/home/hatch/workspace/arch2struct/mvp/js/lateral.js');
A2S.xlsx = require('/home/hatch/workspace/arch2struct/mvp/js/xlsx.js');
A2S.ifc = require('/home/hatch/workspace/arch2struct/mvp/js/ifc.js');
A2S.saf = require('/home/hatch/workspace/arch2struct/mvp/js/saf.js');
A2S.dxfexport = require('/home/hatch/workspace/arch2struct/mvp/js/dxfexport.js');

const failures = [];
const passes = [];
function check(cond, msg, detail) {
  if (cond) { passes.push(msg); console.log('  PASS  ' + msg); }
  else { failures.push(msg); console.log('  FAIL  ' + msg + (detail ? ' — ' + detail : '')); }
}

// --- rendered-plan geometry (same furniture set as
// verify-planview-render.cjs: rooms, labels, grid bubbles,
// dimensions, origin) ---
function fakeSvg(w, h) { var s = makeEl('svg'); s.clientWidth = w; s.clientHeight = h; return s; }
function viewportOf(html) {
  var m = /<g class="pv-viewport" transform="translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+)\)"/.exec(html);
  return m ? { tx: parseFloat(m[1]), ty: parseFloat(m[2]), k: parseFloat(m[3]) } : null;
}
function furnitureBBox(html, vp, W, H) {
  var SX = function (x) { return x * vp.k + vp.tx; };
  var SY = function (y) { return y * vp.k + vp.ty; };
  var xs = [], ys = [], re, m;
  re = /<polygon points="([^"]+)" fill="#EEF2FF"/g;
  while ((m = re.exec(html))) m[1].trim().split(/\s+/).forEach(function (p) { var q = p.split(','); xs.push(SX(parseFloat(q[0]))); ys.push(SY(parseFloat(q[1]))); });
  re = /<text x="([-\d.]+)" y="([-\d.]+)" font-size="0.34" font-weight="600" fill="#334155"[^>]*>([^<]*)<\/text>/g;
  while ((m = re.exec(html))) { var w = m[3].length * 0.19; xs.push(SX(parseFloat(m[1]) - w / 2), SX(parseFloat(m[1]) + w / 2)); ys.push(SY(parseFloat(m[2]) - 0.24), SY(parseFloat(m[2]) + 0.06)); }
  re = /<g class="pv-gridlabel"><circle cx="([-\d.]+)" cy="([-\d.]+)" r="0.3"/g;
  while ((m = re.exec(html))) { xs.push(SX(parseFloat(m[1]) - 0.3), SX(parseFloat(m[1]) + 0.3)); ys.push(SY(parseFloat(m[2]) - 0.3), SY(parseFloat(m[2]) + 0.3)); }
  var dm = /<g class="pv-dimensions"[^>]*>([\s\S]*?)<\/g>/.exec(html);
  if (dm) {
    re = /<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g;
    while ((m = re.exec(dm[1]))) { xs.push(SX(parseFloat(m[1])), SX(parseFloat(m[3]))); ys.push(SY(parseFloat(m[2])), SY(parseFloat(m[4]))); }
    re = /<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]+)<\/text>/g;
    while ((m = re.exec(dm[1]))) { xs.push(SX(parseFloat(m[1]) - 0.5), SX(parseFloat(m[1]) + 0.5)); ys.push(SY(parseFloat(m[2]) - 0.2), SY(parseFloat(m[2]) + 0.2)); }
  }
  var om = /<circle cx="([-\d.]+)" cy="([-\d.]+)" r="0.12"/.exec(html);
  if (om) { xs.push(SX(parseFloat(om[1]) - 0.2), SX(parseFloat(om[1]) + 1.3)); ys.push(SY(parseFloat(om[2]) - 1.4), SY(parseFloat(om[2]) + 0.2)); }
  if (!xs.length) return null;
  var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
  var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
  var ox0 = Math.max(x0, 0), ox1 = Math.min(x1, W), oy0 = Math.max(y0, 0), oy1 = Math.min(y1, H);
  var vis = (ox1 > ox0 && oy1 > oy0) ? ((ox1 - ox0) * (oy1 - oy0)) / ((x1 - x0) * (y1 - y0)) : 0;
  return {
    x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(x1), y1: Math.round(y1),
    contained: x0 >= -1 && x1 <= W + 1 && y0 >= -1 && y1 <= H + 1,
    visFrac: vis,
    span: Math.max((x1 - x0) / W, (y1 - y0) / H),
    fill: ((x1 - x0) * (y1 - y0)) / (W * H)
  };
}
function metrics(svg, W, H) {
  var vp = viewportOf(svg.innerHTML || '');
  if (!vp) return null;
  return { vp: vp, fb: furnitureBBox(svg.innerHTML || '', vp, W, H) };
}
function fmtM(mt) {
  if (!mt || !mt.fb) return 'no metrics';
  var fb = mt.fb;
  return 'bbox[' + fb.x0 + ',' + fb.y0 + '..' + fb.x1 + ',' + fb.y1 + '] contained=' + fb.contained +
    ' vis=' + (fb.visFrac * 100).toFixed(0) + '% span=' + fb.span.toFixed(2) + ' fill=' + fb.fill.toFixed(2);
}
function freshView(fi, W, H) {
  var floor = data.EXAMPLES[0].storeys[fi];
  var lay = engine.generateLayout(floor, data.defaultPrefs());
  var svg = fakeSvg(W, H);
  var h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: H });
  var v = h.getView();
  h.destroy();
  return v;
}
function sameView(a, b) {
  return Math.abs(a.k - b.k) < 0.01 && Math.abs(a.tx - b.tx) < 1 && Math.abs(a.ty - b.ty) < 1;
}

// --- Part 1: planview geometry on the REAL flagship, all floors ---
// Worksheet sizes: desktop 1920x897 editor (svg 1568x410), narrow
// 629 px (svg 597x360), phone 390 px (svg 358x360).
const SIZES_W1 = [
  { name: 'desktop', W: 1568, H: 410 },
  { name: '629px', W: 597, H: 360 },
  { name: '390px', W: 358, H: 360 }
];
const STALE_W1 = { ratio: 1, cx: 4.06, cy: 16.30 }; // live desktop reopen centre (X -1492 / Y 11352 mm from A/1)
const ZOOMED_OUT_W1 = { ratio: 0.41, cx: 19.1, cy: 9.45 }; // live reload small-rectangle view
const EXTREME_W1 = { ratio: 8, cx: 100, cy: -50 };
[0, 1, 2].forEach(function (fi) {
  var floor = data.EXAMPLES[0].storeys[fi];
  var lay = engine.generateLayout(floor, data.defaultPrefs());
  SIZES_W1.forEach(function (sz) {
    var tag = 'floor ' + fi + ' ' + sz.name + ' (' + sz.W + 'x' + sz.H + ')';
    var fv = freshView(fi, sz.W, sz.H);
    // (1) Fresh fit frames the whole plan and fills the worksheet.
    var svg = fakeSvg(sz.W, sz.H);
    var h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: sz.H });
    var mt = metrics(svg, sz.W, sz.H);
    check(!!mt && !!mt.fb && mt.fb.contained, '(1) ' + tag + ': fresh fit contains the whole plan + furniture', fmtM(mt));
    check(!!mt && !!mt.fb && mt.fb.span >= 0.80, '(1) ' + tag + ': fresh fit fills the worksheet (limiting-axis span >= 0.80)', fmtM(mt));
    check(!!mt && !!mt.fb && mt.fb.fill >= 0.25, '(1) ' + tag + ': fresh fit fill ratio >= 0.25 (not a small rectangle)', fmtM(mt));
    check(h.zoomPct() === 100, '(1) ' + tag + ': fitted zoom reads 100% at the fit', 'zoomPct ' + h.zoomPct() + '%');
    h.destroy();
    // (3a) Stale saved view (live reopen centre) -> fresh fit, not the stale offset.
    svg = fakeSvg(sz.W, sz.H);
    h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: sz.H, initialView: STALE_W1 });
    mt = metrics(svg, sz.W, sz.H);
    check(sameView(h.getView(), fv), '(3a) ' + tag + ': stale saved view (4.06, 16.30) is discarded for the fresh fit',
      'got k ' + h.getView().k.toFixed(2) + ' tx ' + Math.round(h.getView().tx) + ' ty ' + Math.round(h.getView().ty) +
      ' want k ' + fv.k.toFixed(2) + ' tx ' + Math.round(fv.tx) + ' ty ' + Math.round(fv.ty));
    check(!!mt && !!mt.fb && mt.fb.contained, '(3a) ' + tag + ': stale-view render contains the whole plan', fmtM(mt));
    h.destroy();
    // (3b) Zoomed-out saved view (ratio 0.41) -> fresh fit, not a small rectangle.
    svg = fakeSvg(sz.W, sz.H);
    h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: sz.H, initialView: ZOOMED_OUT_W1 });
    mt = metrics(svg, sz.W, sz.H);
    check(sameView(h.getView(), fv), '(3b) ' + tag + ': zoomed-out saved view (ratio 0.41) is discarded for the fresh fit',
      'got zoomPct ' + h.zoomPct() + '%');
    check(!!mt && !!mt.fb && mt.fb.span >= 0.80, '(3b) ' + tag + ': zoomed-out restore still fills the worksheet', fmtM(mt));
    h.destroy();
    // (3c) Extreme saved view (ratio 8, centre 100 m away) -> fresh fit.
    svg = fakeSvg(sz.W, sz.H);
    h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: sz.H, initialView: EXTREME_W1 });
    mt = metrics(svg, sz.W, sz.H);
    check(sameView(h.getView(), fv), '(3c) ' + tag + ': extreme saved view (ratio 8, 100 m away) is discarded for the fresh fit',
      'got zoomPct ' + h.zoomPct() + '%');
    check(!!mt && !!mt.fb && mt.fb.contained, '(3c) ' + tag + ': extreme-view render contains the whole plan', fmtM(mt));
    h.destroy();
    // (2) Zoom out, then Fit re-frames; repeated Fit converges.
    svg = fakeSvg(sz.W, sz.H);
    h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: sz.H });
    h.zoomOut(); h.zoomOut(); h.zoomOut();
    check(h.zoomPct() >= 45 && h.zoomPct() <= 55, '(2) ' + tag + ': zoomOut x3 reaches ~51% (setup)', 'zoomPct ' + h.zoomPct() + '%');
    h.fit();
    mt = metrics(svg, sz.W, sz.H);
    check(h.zoomPct() === 100, '(2) ' + tag + ': Fit after zoom-out returns to the fitted zoom (100%, not a hard reset)', 'zoomPct ' + h.zoomPct() + '%');
    check(!!mt && !!mt.fb && mt.fb.contained, '(2) ' + tag + ': Fit after zoom-out contains the whole plan', fmtM(mt));
    var v1 = h.getView();
    h.fit();
    var v2 = h.getView();
    h.fit();
    var v3 = h.getView();
    check(sameView(v1, v2) && sameView(v2, v3), '(2) ' + tag + ': repeated Fit converges on the identical view (no 140% -> 800% jump)',
      'k ' + v1.k.toFixed(2) + '/' + v2.k.toFixed(2) + '/' + v3.k.toFixed(2));
    h.destroy();
    // (4a) Stale view + setHeight x2 (fitPlanHeight / ResizeObserver order):
    // render at construction height 520, setHeight to the worksheet
    // height, layout applies it, setHeight again (sync + rAF).
    svg = fakeSvg(sz.W, 520);
    h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: 520, initialView: STALE_W1 });
    h.setHeight(sz.H);
    svg.clientHeight = sz.H;
    h.setHeight(sz.H);
    mt = metrics(svg, sz.W, sz.H);
    // The stale view must not survive: the rendered plan is wholly
    // contained and fills the worksheet at a sane zoom. (The exact
    // transform is the fit for the previous height, kept because it
    // is itself a good view — the outcome, not the identity, is the
    // contract.)
    check(!!mt && !!mt.fb && mt.fb.contained, '(4a) ' + tag + ': stale view + setHeight x2 contains the whole plan (no resurrection)', fmtM(mt));
    check(!!mt && !!mt.fb && mt.fb.span >= 0.80, '(4a) ' + tag + ': stale view + setHeight x2 still fills the worksheet', fmtM(mt));
    check(h.zoomPct() >= 90 && h.zoomPct() <= 140, '(4a) ' + tag + ': stale view + setHeight x2 ends at a sane zoom (no jump)', 'zoomPct ' + h.zoomPct() + '%');
    h.destroy();
    // (4b) Fresh fit + setHeight x2 stays wholly contained (the
    // pre-fix height-change centre shift clipped the bottom 6 px
    // at desktop: bbox y1 416 > 410).
    svg = fakeSvg(sz.W, 520);
    h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: 520 });
    h.setHeight(sz.H);
    svg.clientHeight = sz.H;
    h.setHeight(sz.H);
    mt = metrics(svg, sz.W, sz.H);
    check(!!mt && !!mt.fb && mt.fb.contained, '(4b) ' + tag + ': fresh fit + setHeight x2 stays wholly contained', fmtM(mt));
    check(!!mt && !!mt.fb && mt.fb.span >= 0.80, '(4b) ' + tag + ': fresh fit + setHeight x2 still fills the worksheet', fmtM(mt));
    check(h.zoomPct() >= 90 && h.zoomPct() <= 140, '(4b) ' + tag + ': fresh fit + setHeight x2 stays at a sane zoom (no jump)', 'zoomPct ' + h.zoomPct() + '%');
    h.destroy();
  });
});

// --- Part 2: the live editor route (VIEW bar placement, narrow-width
// worksheet height, route Fit button) ---
const fsW1 = require('fs');
function makeFlagshipW1(id) {
  const p = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  p.id = id;
  delete p.builtin;
  const st = A2S.analysis.defaultSettings(3);
  st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  st.stairUse = 'shared-stair';
  st.roof = { deadBuildUp: 4.6, access: false };
  p.analysis = { settings: st };
  p.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', engineerName: 'B. K. Ayomide' };
  return p;
}
const flagshipW1 = makeFlagshipW1('p-w1-flag');
A2S.store.saveProject(flagshipW1);
function fakeRootW1() { return makeEl('div'); }
function renderNavW1(route, id) {
  const root = fakeRootW1();
  const ctx = { params: { id: id }, navigate: function () {}, toast: function () {}, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML };
}
function styleTextW1() {
  let s = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') s += c.textContent || ''; });
  return s;
}
function elTextW1(root, sel) {
  const el = root.querySelector(sel);
  if (!el) return '';
  let t = '';
  (function walk(n) {
    (n.children || []).forEach(function (c) {
      if (c.nodeType === 3) t += c.textContent || '';
      else walk(c);
    });
  })(el);
  return t;
}
// Cascade resolver (as in verify-fix-round-w4.cjs: exact selector
// match, last declaration wins, @media min/max-width honoured).
function cascadeW1(css, selector, width, prop) {
  css = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  function parseRules(text, media) {
    let j = 0;
    while (j < text.length) {
      while (j < text.length && /[\s;]/.test(text[j])) j++;
      if (j >= text.length) break;
      if (text.indexOf('@media', j) === j) {
        const brace0 = text.indexOf('{', j);
        const paren = text.indexOf('(', j);
        let cond, brace;
        if (paren === -1 || brace0 === -1 || paren > brace0) { cond = 'print'; brace = brace0; }
        else { const pe = text.indexOf(')', paren); cond = text.slice(paren, pe + 1); brace = text.indexOf('{', pe); }
        if (brace === -1) break;
        let depth = 1, k = brace + 1;
        while (k < text.length && depth > 0) { if (text[k] === '{') depth++; else if (text[k] === '}') depth--; k++; }
        parseRules(text.slice(brace + 1, k - 1), cond);
        j = k;
        continue;
      }
      const brace2 = text.indexOf('{', j);
      if (brace2 === -1) break;
      const sel = text.slice(j, brace2).trim();
      let depth2 = 1, k2 = brace2 + 1;
      while (k2 < text.length && depth2 > 0) { if (text[k2] === '{') depth2++; else if (text[k2] === '}') depth2--; k2++; }
      rules.push({ media: media, sel: sel, decls: text.slice(brace2 + 1, k2 - 1) });
      j = k2;
    }
  }
  parseRules(css, null);
  function applies(cond, w) {
    if (!cond) return true;
    if (cond.indexOf('print') !== -1) return false;
    const max = /max-width:\s*(\d+)px/.exec(cond);
    const min = /min-width:\s*(\d+)px/.exec(cond);
    if (max && w > parseInt(max[1], 10)) return false;
    if (min && w < parseInt(min[1], 10)) return false;
    return true;
  }
  let win = null;
  const re = new RegExp('(^|[^-\\w])' + prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^;}\\s]+)', 'g');
  rules.forEach(function (r) {
    if (r.sel !== selector) return;
    if (!applies(r.media, width)) return;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(r.decls)) !== null) win = m[2];
  });
  return win;
}

console.log('\n== Part 2: editor route — VIEW bar placement + narrow worksheet ==');
[1280, 629, 390].forEach(function (vw) {
  globalThis.innerWidth = vw;
  const r = renderNavW1('app/project/:id/editor', 'p-w1-flag');
  const st = styleTextW1();
  const zoom = r.root.querySelector('.a2s-plan-zoom');
  check(!!zoom, 'route ' + vw + 'px: VIEW toolbar exists in the editor', zoom ? '' : 'no .a2s-plan-zoom');
  if (zoom) {
    // (5) The bar is NOT inside the worksheet body and NOT
    // absolutely positioned: it is a static footer row of the
    // worksheet, below the body, above the drawing tabs — so it
    // can never cover the plan canvas or the storey tabs.
    check(zoom.closest('.a2s-ws-body') === null, 'route ' + vw + 'px: VIEW toolbar is not inside the worksheet body (cannot cover the plan)',
      zoom.closest('.a2s-ws-body') ? 'inside .a2s-ws-body' : '');
    const zp = zoom.parentNode;
    check(!!zp && ((' ' + (zp.className || '') + ' ').indexOf(' a2s-ws ') !== -1),
      'route ' + vw + 'px: VIEW toolbar is a direct child of the worksheet (.a2s-ws)', zp ? 'parent: ' + (zp.className || '') : 'no parent');
    if (zp) {
      const kids = zp.children || [];
      const iBody = kids.indexOf(r.root.querySelector('.a2s-ws-body'));
      const iZoom = kids.indexOf(zoom);
      const iTabs = kids.indexOf(r.root.querySelector('.a2s-ws-tabs'));
      check(iBody !== -1 && iZoom !== -1 && iTabs !== -1 && iBody < iZoom && iZoom < iTabs,
        'route ' + vw + 'px: VIEW toolbar sits in flow after the worksheet body and before the drawing tabs (body ' + iBody + ' < bar ' + iZoom + ' < tabs ' + iTabs + ')',
        'order body/zoom/tabs: ' + iBody + '/' + iZoom + '/' + iTabs);
    }
    check(cascadeW1(st, '.a2s-plan-zoom', vw, 'position') !== 'absolute',
      'route ' + vw + 'px: VIEW toolbar is not absolutely positioned (no floating over the canvas)',
      'position=' + String(cascadeW1(st, '.a2s-plan-zoom', vw, 'position')));
    check(cascadeW1(st, '.a2s-plan-zoom', vw, 'display') === 'flex',
      'route ' + vw + 'px: VIEW toolbar stays visible (display flex)', 'display=' + String(cascadeW1(st, '.a2s-plan-zoom', vw, 'display')));
    // The storey tabs live in the worksheet top row, above the
    // body; the bar lives below the body — the two can never
    // intersect, at any width.
    const topRow = r.root.querySelector('.a2s-ws-top');
    check(!!topRow && topRow.closest('.a2s-ws-body') === null && zoom.closest('.a2s-ws-top') === null,
      'route ' + vw + 'px: VIEW toolbar is not in the storey-tab row (cannot cover F1/F2/F3)',
      'topRow ' + !!topRow);
  }
  // (6) Narrow-width worksheet height: the shell chain is flex:1
  // throughout at 629/390 px — no percentage-height link, so the
  // body cannot collapse to zero height and hide the plan.
  if (vw <= 899) {
    check(cascadeW1(st, '.a2s-wb-body', vw, 'display') === 'flex',
      'route ' + vw + 'px: shell body is a flex column, not display:block (the zero-height collapse)',
      'display=' + String(cascadeW1(st, '.a2s-wb-body', vw, 'display')));
    check(cascadeW1(st, '.a2s-wb-centre', vw, 'flex') === '1' && cascadeW1(st, '.a2s-wb-centre', vw, 'height') === 'auto',
      'route ' + vw + 'px: centre is flex:1 with height:auto (no height:100% link)',
      'flex=' + String(cascadeW1(st, '.a2s-wb-centre', vw, 'flex')) + ' height=' + String(cascadeW1(st, '.a2s-wb-centre', vw, 'height')));
    check(cascadeW1(st, '.a2s-wb-centre-ws', vw, 'flex') === '1' && cascadeW1(st, '.a2s-wb-centre-ws', vw, 'height') === 'auto',
      'route ' + vw + 'px: worksheet centre is flex:1 with height:auto (no height:100% link)',
      'flex=' + String(cascadeW1(st, '.a2s-wb-centre-ws', vw, 'flex')) + ' height=' + String(cascadeW1(st, '.a2s-wb-centre-ws', vw, 'height')));
  }
  // Route Fit button at this width: assign the real worksheet size
  // (the stub has no layout engine), zoom out, then Fit.
  const svg = r.root.querySelector('[data-plan]');
  const fitBtn = r.root.querySelector('[data-plan-fit]');
  const zoomOutBtn = r.root.querySelector('[data-plan-zoom-out]');
  const zoomTxt = function () { return elTextW1(r.root, '[data-plan-zoom]'); };
  if (svg && fitBtn) {
    const sizes = { 1280: [1568, 410], 629: [597, 360], 390: [358, 360] }[vw];
    svg.clientWidth = sizes[0];
    svg.clientHeight = sizes[1];
    const z0 = parseInt(zoomTxt(), 10) || 100;
    if (zoomOutBtn) { zoomOutBtn.click(); zoomOutBtn.click(); zoomOutBtn.click(); }
    // The route may start from a saved view leaked from an earlier
    // render at another width, so the absolute percentage is not
    // predictable: assert the zoom DROPPED, not an exact 51%.
    check(/^\d+%$/.test(zoomTxt()) && parseInt(zoomTxt(), 10) < z0,
      'route ' + vw + 'px: zoom-out button drops the zoom before Fit (setup)', 'zoom text: ' + z0 + '% -> ' + zoomTxt());
    fitBtn.click();
    const mt1 = metrics(svg, sizes[0], sizes[1]);
    check(zoomTxt() === '100%', 'route ' + vw + 'px: Fit button returns the fitted zoom (100%)', 'zoom text: ' + zoomTxt());
    check(!!mt1 && !!mt1.fb && mt1.fb.contained, 'route ' + vw + 'px: Fit button frames the whole plan', fmtM(mt1));
    check(!!mt1 && !!mt1.fb && mt1.fb.span >= 0.80, 'route ' + vw + 'px: Fit button fills the worksheet (span >= 0.80)', fmtM(mt1));
    const t1 = viewportOf(svg.innerHTML || '');
    fitBtn.click();
    const t2 = viewportOf(svg.innerHTML || '');
    fitBtn.click();
    const t3 = viewportOf(svg.innerHTML || '');
    check(!!t1 && !!t2 && !!t3 && Math.abs(t1.k - t2.k) < 0.01 && Math.abs(t2.k - t3.k) < 0.01 &&
      Math.abs(t1.tx - t2.tx) < 1 && Math.abs(t2.tx - t3.tx) < 1 &&
      Math.abs(t1.ty - t2.ty) < 1 && Math.abs(t2.ty - t3.ty) < 1,
      'route ' + vw + 'px: repeated Fit taps converge on the identical view',
      t1 ? 'k ' + t1.k.toFixed(2) + '/' + t2.k.toFixed(2) + '/' + t3.k.toFixed(2) : 'no viewport');
  } else {
    check(false, 'route ' + vw + 'px: Fit button + plan svg exist for the Fit test', 'svg ' + !!svg + ' fitBtn ' + !!fitBtn);
  }
});

// (4) Route-level ResizeObserver path at desktop: body 550 px tall,
// svg 1568 wide; fire the observer twice with the layout applied
// between fires (sync + rAF), as a browser does.
console.log('\n== Part 2b: route ResizeObserver path (desktop) ==');
{
  globalThis.innerWidth = 1280;
  const before = ROSeenW1.length;
  const r = renderNavW1('app/project/:id/editor', 'p-w1-flag');
  const ro = ROSeenW1[ROSeenW1.length - 1];
  check(ROSeenW1.length > before && !!ro, 'route RO: fitPlanHeight registers a ResizeObserver on the worksheet body', 'observers: ' + ROSeenW1.length);
  const wsBody = r.root.querySelector('.a2s-ws-body');
  const svg = r.root.querySelector('[data-plan]');
  if (ro && wsBody && svg) {
    svg.clientWidth = 1568;
    wsBody.clientHeight = 550;
    ro._cb(); // sync call: svg still at construction height in layout terms
    check((svg.style.height || '') === '410px', 'route RO: first fire sizes the svg to the worksheet (550 - 140 = 410px)', 'style.height=' + (svg.style.height || ''));
    svg.clientHeight = 410; // layout applies the new height
    ro._cb(); // rAF call
    const mt = metrics(svg, 1568, 410);
    check(!!mt && !!mt.fb && mt.fb.contained, 'route RO: after both fires the plan is wholly contained (no height-change clip)', fmtM(mt));
    check(!!mt && !!mt.fb && mt.fb.span >= 0.80, 'route RO: after both fires the plan still fills the worksheet', fmtM(mt));
    const v = viewportOf(svg.innerHTML || '');
    check(!!v, 'route RO: after both fires a viewport transform exists', v ? 'k ' + v.k.toFixed(2) : 'no viewport');
  } else {
    check(false, 'route RO: observer + worksheet body + plan svg exist', 'ro ' + !!ro + ' body ' + !!wsBody + ' svg ' + !!svg);
  }
}

console.log('\n' + passes.length + ' passed, ' + failures.length + ' failed');
if (failures.length) { console.log('FAILED:'); failures.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }
