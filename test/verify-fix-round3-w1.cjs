#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round3-w1.cjs
 *
 * Fix round 3, Worker 1 (A2 FIT DOES NOT FRAME ANYTHING, 2 Jan 2027):
 * the drawn plan / model must be the fitted plan / model.
 *
 * ROOT CAUSE (proven live, browser task 0d00a3b8, 2 Jan 2027 ~00:49 WAT,
 * HEAD 7c7444b2, and reproduced in headless Chromium against the stored
 * copy's shape): the FIT prunes far geometry, but the RENDER drew it at
 * true extent. The fit (planview fitBounds / frame3d near-field cluster)
 * has ignored a stray wall 20 m out since Fix 1/2, while the drawing
 * still used the raw floor bounds — so one stored wall from the building
 * to y = -20 m stretched the 2D grid, the gridlines and the dimension
 * lines 25 m past the canvas bottom (the depth dimension read 33.95 m
 * for a 9.01 m building; furniture vis 34% at 1920 px), and stretched
 * the 3D slab plate the same way (model vis 75% in Iso). The fit was
 * already correct for the building, so pressing Fit changed NOTHING —
 * offset and zoom stayed identical, at desktop and at 393 px, in 2D and
 * in 3D. The live cursor was the giveaway that the fit itself was
 * right: "X 13525 · Y 4520 mm" at 100% is exactly the fresh-fit centre.
 *
 * THE FIX (general code path, no flagship values): the drawing frames
 * the same pruned bounds the fit frames.
 *  - planview.js: render() uses fitBounds (not floorBounds) for the
 *    grid, gridlines/bubbles, dimensions and origin; the origin,
 *    gridlines and drawn columns use the pruned column set
 *    (prunedCols, the same median-distance rule as the fit); wall
 *    and beam segments are clipped to the padded fit bounds
 *    (clipSegToRect), so a stray wall draws only its in-frame stub;
 *    room labels / room-load texts outside the frame are skipped.
 *  - frame3d.js: the slab plate is built from the pruned floor
 *    footprint (prunedFloorBounds, the cluster's near-field test);
 *    the draw skips the faces the fit skips (same fitFace test,
 *    honoured when the fit falls back to every finite face); the
 *    3D origin is the pruned cluster's A/1 corner.
 * A pruned member stays in the data, the tree and the checks — only
 * the drawing skips it. For clean data (no far geometry) every
 * pruned set equals the full set, so the builtin renders byte-identical
 * (Part 2 / Part 3 builtin controls pin this).
 *
 * What it proves, against the REAL flagship plan data (EXAMPLES[0])
 * with the live copy's far wall added — an added wall to y = -20 m
 * (the live copy's override shape: the wall is in the floor, the
 * layout has no new column) and a stored wall to y = -20 m (the
 * layout regenerates with a far column at (5.55, -20)):
 *  (1) 2D fresh load frames the whole DRAWN plan at desktop
 *      (svg 1583x383) and 393 px (svg 357x356): rooms, labels, grid
 *      bubbles, dimensions and origin contained, vis 100%, the plan
 *      fills the worksheet (span >= 0.80), the dimension texts read
 *      the true building size (27.1 / 9.01 m, not 33.95 m), the wall
 *      lines stay inside the canvas, and the stray wall still draws
 *      (as a stub — it is not deleted).
 *  (2) 2D Fit after zooming out re-frames (100%, contained,
 *      vis 100%), and repeated Fit converges on the identical view.
 *  (3) 2D fresh load + setHeight x2 (the host fitPlanHeight /
 *      ResizeObserver path) stays contained and fills the worksheet.
 *  (4) 3D fresh load (Iso) frames the whole DRAWN model at desktop
 *      (800x560) and 393 px (357x356): every polygon inside the
 *      canvas, vis 100%, the model spans the canvas, and the slab
 *      still draws (slab-top fill present — the fix prunes the
 *      plate, it does not delete it).
 *  (5) 3D Fit after zooming in re-frames (100%, contained,
 *      vis 100%), and repeated Fit converges.
 *  (6) Builtin controls: the clean flagship is unchanged — 2D dims
 *      27.1/9.01 (ground) and 28.3/10.06 (upper), 3D iso still
 *      744 polygons (the verify-frame.mjs pin).
 *
 * FAIL-BEFORE (pre-fix code, 2 Jan 2027): 66 passed, 42 failed.
 * Every far-wall check fails — 2D fresh load bbox[355,24..1240,1090]
 * contained=false vis=34% (393 px: vis 63%), dims ["27.1","33.95"],
 * wall lines to y=1068, gridlines to y=1086, basewall draws 23
 * column groups (the far column); 3D fresh load bbox[83,-96..1121,536]
 * vis=59% (basewall 54%, 753 polys with the far column's faces).
 * The checks that pass pre-fix are the telling ones: Fit DOES return
 * to 100% and DOES return to the fresh-load frame — the fit was
 * already correct; only the drawing was broken. After the fix:
 * 108 passed, 0 failed.
 *
 * Harness limits (stated, not claimed): the DOM stub has no layout
 * engine — worksheet sizes are assigned (svg clientWidth /
 * clientHeight) and the ResizeObserver is fired by hand, so the
 * suite proves the code's geometry, not a real browser's flex
 * layout; the 2D + 3D defect was additionally reproduced and
 * re-checked in headless Chromium (see the build log). A real
 * 390/393 px live-browser re-check is still owed.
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
const frame3d = require('/home/hatch/workspace/arch2struct/mvp/js/frame3d.js');

function sameView(a, b) {
  return Math.abs(a.k - b.k) < 0.01 && Math.abs(a.tx - b.tx) < 1 && Math.abs(a.ty - b.ty) < 1;
}
function dimsOf(html) {
  return [...(html || '').matchAll(/([\d.]+) m<\/text>/g)].map((m) => m[1]);
}
// Visible wall lines carry stroke-width="0.07" on the line itself
// (the hit line carries the 44 px hit width, beams 0.05/0.09/0.14,
// gridlines carry none) — so this isolates the drawn walls.
function wallSvgExtent(html, vp) {
  var re = /<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"[^>]*stroke-width="0\.07"/g;
  var m, xs = [], ys = [];
  while ((m = re.exec(html))) {
    xs.push(parseFloat(m[1]) * vp.k + vp.tx, parseFloat(m[3]) * vp.k + vp.tx);
    ys.push(parseFloat(m[2]) * vp.k + vp.ty, parseFloat(m[4]) * vp.k + vp.ty);
  }
  if (!xs.length) return null;
  return {
    x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys),
    x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys),
    count: xs.length / 2
  };
}
// The pv-gridlines group: the A..I / 1..4 lines through the column
// centrelines. Pre-fix they ran to the far wall (y = -20 m).
function gridlineSvgExtent(html, vp) {
  var gm = /<g class="pv-gridlines"[^>]*>([\s\S]*?)<\/g>/.exec(html || '');
  if (!gm) return null;
  var re = /<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g;
  var m, xs = [], ys = [];
  while ((m = re.exec(gm[1]))) {
    xs.push(parseFloat(m[1]) * vp.k + vp.tx, parseFloat(m[3]) * vp.k + vp.tx);
    ys.push(parseFloat(m[2]) * vp.k + vp.ty, parseFloat(m[4]) * vp.k + vp.ty);
  }
  if (!xs.length) return null;
  return {
    x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys),
    x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys)
  };
}
function fmtBox(b) {
  if (!b) return 'none';
  return '[' + Math.round(b.x0) + ',' + Math.round(b.y0) + '..' + Math.round(b.x1) + ',' + Math.round(b.y1) + ']';
}
function colGroupCount(html) {
  return ((html || '').match(/<g class="pv-col" data-col-id="/g) || []).length;
}
// 3D: the drawn model's bbox from the frame svg's polygon points
// (screen coords — the fit already applied them). The origin
// arrowheads are polygons too, but they sit at the origin, inside
// the model, so they cannot extend the bbox past the members.
function modelBBox(html, W, H) {
  var polys = [...(html || '').matchAll(/<polygon points="([^"]+)"/g)];
  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
  polys.forEach(function (m) {
    var nums = m[1].split(/[\s,]+/).map(Number);
    for (var i = 0; i + 1 < nums.length; i += 2) {
      var x = nums[i], y = nums[i + 1];
      if (!isFinite(x) || !isFinite(y)) continue;
      n++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  });
  if (!n) return null;
  var ox0 = Math.max(minX, 0), ox1 = Math.min(maxX, W), oy0 = Math.max(minY, 0), oy1 = Math.min(maxY, H);
  var vis = (ox1 > ox0 && oy1 > oy0) ? ((ox1 - ox0) * (oy1 - oy0)) / ((maxX - minX) * (maxY - minY)) : 0;
  return {
    x0: minX, y0: minY, x1: maxX, y1: maxY, count: polys.length,
    contained: minX >= -1 && minY >= -1 && maxX <= W + 1 && maxY <= H + 1,
    vis: vis, span: Math.max((maxX - minX) / W, (maxY - minY) / H)
  };
}
function fmtModel(mb) {
  if (!mb) return 'no polygons';
  return 'bbox[' + Math.round(mb.x0) + ',' + Math.round(mb.y0) + '..' + Math.round(mb.x1) + ',' + Math.round(mb.y1) + '] contained=' + mb.contained +
    ' vis=' + (mb.vis * 100).toFixed(0) + '% span=' + mb.span.toFixed(2) + ' polys=' + mb.count;
}
function slabTopCount(html) {
  return ((html || '').match(/<polygon points="[^"]*" fill="#E5E7EB"/g) || []).length;
}

// --- fixtures: the live stored copy's far wall, on the real flagship --
// The live copy (p-mydlhhud-4a0ibk) carries a wall from the building
// to y = -20 m (the 31 Dec bug: the live ruler showed -20 m). Two
// shapes, both real:
//  - farwall: an ADDED wall (the override shape — wbEffectiveFloor
//    appends it to the floor, the layout has no new column). This is
//    the shape the live cursor proves: the fit centre stays
//    X 13525 / Y 4520, the origin does not move.
//  - basewall: a STORED wall (the layout regenerates: a far column
//    appears at (5.55, -20), the origin moves, a 5th grid row
//    appears). The same root cause through the layout path.
const FLAG = data.EXAMPLES[0];
const FAR_WALL = { x1: 5.55, y1: 4.95, x2: 5.55, y2: -20 };
function farFloor() {
  var f = JSON.parse(JSON.stringify(FLAG.storeys[0]));
  f.walls = (f.walls || []).concat([Object.assign({ handPlaced: true }, FAR_WALL)]);
  return f;
}
function baseFloor() {
  var f = JSON.parse(JSON.stringify(FLAG.storeys[0]));
  f.walls = (f.walls || []).concat([Object.assign({}, FAR_WALL)]);
  return f;
}
function builtinLayout(fi) {
  return engine.generateLayout(FLAG.storeys[fi], data.defaultPrefs());
}
function makeProject3D(variant) {
  var p = JSON.parse(JSON.stringify(FLAG));
  p.id = 'p-r3w1-' + variant;
  delete p.builtin;
  p.storeys.forEach(function (s) { (s.rooms || []).forEach(function (r) { r.name = ''; }); });
  var lays;
  if (variant === 'farwall') {
    p.storeys[0] = farFloor();
    lays = [0, 1, 2].map(function (fi) { return builtinLayout(fi); });
  } else {
    p.storeys[0] = baseFloor();
    lays = p.storeys.map(function (f) { return engine.generateLayout(f, data.defaultPrefs()); });
  }
  return { project: p, layouts: engine.checkContinuity(lays) };
}
function renderFrame3D(variant, W, H) {
  var fx = makeProject3D(variant);
  var host = makeEl('div');
  host.clientWidth = W;
  var h3 = frame3d.renderFrame(host, fx.project, fx.layouts, {});
  if (H !== 560) h3.setHeight(H);
  var svg = (host.children || []).find(function (c) { return c.tagName === 'SVG'; });
  var html = svg ? (svg.innerHTML || '') : '';
  return { h3: h3, svg: svg, html: html, box: modelBBox(html, W, H) };
}

const SIZES_R3W1 = [
  { name: 'desktop', W: 1583, H: 383 },
  { name: '393px', W: 357, H: 356 }
];

// --- Part 1: 2D fresh load with a far wall — the live defect --------
console.log('\n== Part 1: 2D fresh load with a far wall (the live defect) ==');
['farwall', 'basewall'].forEach(function (variant) {
  var floor = variant === 'farwall' ? farFloor() : baseFloor();
  var lay = variant === 'farwall' ? builtinLayout(0) : engine.generateLayout(floor, data.defaultPrefs());
  SIZES_R3W1.forEach(function (sz) {
    var tag = variant + ' floor 0 ' + sz.name + ' (' + sz.W + 'x' + sz.H + ')';
    var svg = fakeSvg(sz.W, sz.H);
    var h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: sz.H });
    var mt = metrics(svg, sz.W, sz.H);
    var html = svg.innerHTML || '';
    var dims = dimsOf(html);
    var walls = mt && mt.vp ? wallSvgExtent(html, mt.vp) : null;
    var grid = mt && mt.vp ? gridlineSvgExtent(html, mt.vp) : null;
    check(!!mt && !!mt.fb && mt.fb.contained, '(1) ' + tag + ': fresh load contains the whole plan + furniture', fmtM(mt));
    check(!!mt && !!mt.fb && mt.fb.visFrac >= 0.99, '(1) ' + tag + ': fresh load shows 100% of the furniture (nothing cut off at the canvas bottom)', fmtM(mt));
    check(!!mt && !!mt.fb && mt.fb.span >= 0.80, '(1) ' + tag + ': fresh load fills the worksheet (span >= 0.80)', fmtM(mt));
    check(dims[0] === '27.1' && dims[1] === '9.01', '(1) ' + tag + ': dimensions read the true building size (27.1 / 9.01 m, not 33.95 m)', 'dims ' + JSON.stringify(dims));
    check(!!walls && walls.y1 <= sz.H + 1 && walls.y0 >= -1, '(1) ' + tag + ': the wall lines stay inside the canvas (the stray is a stub, not a 25 m line)', 'walls ' + fmtBox(walls));
    check(!!walls && walls.count === 28, '(1) ' + tag + ': the stray wall still draws (28 walls — it is clipped, not deleted)', 'walls ' + (walls ? walls.count : 0));
    check(!!grid && grid.y1 <= sz.H + 1 && grid.y0 >= -1, '(1) ' + tag + ': the gridlines stay inside the canvas', 'grid ' + fmtBox(grid));
    if (variant === 'basewall') {
      check(colGroupCount(html) === 22, '(1) ' + tag + ': the far column (5.55, -20) does not draw on the plan (22 columns, not 23)', 'col groups ' + colGroupCount(html));
    }
    check(h.zoomPct() === 100, '(1) ' + tag + ': fresh load reads 100% at the fit', 'zoomPct ' + h.zoomPct() + '%');
    // (2) Zoom out, then Fit re-frames; repeated Fit converges.
    h.zoomOut(); h.zoomOut(); h.zoomOut();
    check(h.zoomPct() >= 45 && h.zoomPct() <= 55, '(2) ' + tag + ': zoomOut x3 reaches ~51% (setup)', 'zoomPct ' + h.zoomPct() + '%');
    h.fit();
    mt = metrics(svg, sz.W, sz.H);
    check(h.zoomPct() === 100, '(2) ' + tag + ': Fit after zoom-out returns to 100%', 'zoomPct ' + h.zoomPct() + '%');
    check(!!mt && !!mt.fb && mt.fb.contained && mt.fb.visFrac >= 0.99, '(2) ' + tag + ': Fit after zoom-out contains the whole plan (Fit changes the view)', fmtM(mt));
    var v1 = h.getView();
    h.fit(); var v2 = h.getView(); h.fit(); var v3 = h.getView();
    check(sameView(v1, v2) && sameView(v2, v3), '(2) ' + tag + ': repeated Fit converges on the identical view', 'k ' + v1.k.toFixed(2) + '/' + v2.k.toFixed(2) + '/' + v3.k.toFixed(2));
    h.destroy();
    // (3) Fresh load + setHeight x2 (the host fitPlanHeight path).
    svg = fakeSvg(sz.W, 520);
    h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: 520 });
    h.setHeight(sz.H);
    svg.clientHeight = sz.H;
    h.setHeight(sz.H);
    mt = metrics(svg, sz.W, sz.H);
    check(!!mt && !!mt.fb && mt.fb.contained && mt.fb.visFrac >= 0.99, '(3) ' + tag + ': fresh load + setHeight x2 stays wholly contained', fmtM(mt));
    check(!!mt && !!mt.fb && mt.fb.span >= 0.80, '(3) ' + tag + ': fresh load + setHeight x2 still fills the worksheet', fmtM(mt));
    h.destroy();
  });
});

// --- Part 2: 2D builtin control — clean data is unchanged ------------
console.log('\n== Part 2: 2D builtin control (clean data unchanged) ==');
[0, 1, 2].forEach(function (fi) {
  var floor = FLAG.storeys[fi];
  var lay = builtinLayout(fi);
  var want = fi === 0 ? ['27.1', '9.01'] : ['28.3', '10.06'];
  SIZES_R3W1.forEach(function (sz) {
    var tag = 'builtin floor ' + fi + ' ' + sz.name;
    var svg = fakeSvg(sz.W, sz.H);
    var h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: sz.H });
    var mt = metrics(svg, sz.W, sz.H);
    var dims = dimsOf(svg.innerHTML || '');
    check(dims[0] === want[0] && dims[1] === want[1], '(6) ' + tag + ': dimensions unchanged (' + want.join(' / ') + ' m)', 'dims ' + JSON.stringify(dims));
    check(!!mt && !!mt.fb && mt.fb.contained && mt.fb.visFrac >= 0.99, '(6) ' + tag + ': plan contained, vis 100%', fmtM(mt));
    check(colGroupCount(svg.innerHTML || '') === (fi === 0 ? 22 : 26), '(6) ' + tag + ': every column still draws', 'col groups ' + colGroupCount(svg.innerHTML || ''));
    h.destroy();
  });
});

// --- Part 3: 3D fresh load + Fit with a far wall ----------------------
console.log('\n== Part 3: 3D fresh load + Fit with a far wall ==');
['farwall', 'basewall'].forEach(function (variant) {
  var tag = '3D ' + variant + ' desktop (800x560)';
  var r = renderFrame3D(variant, 800, 560);
  check(!!r.box && r.box.contained, '(4) ' + tag + ': fresh load contains the whole drawn model', fmtModel(r.box));
  check(!!r.box && r.box.vis >= 0.99, '(4) ' + tag + ': fresh load shows 100% of the model (no far slab cut off)', fmtModel(r.box));
  check(!!r.box && r.box.span >= 0.50, '(4) ' + tag + ': fresh load fills the canvas (span >= 0.50)', fmtModel(r.box));
  check(slabTopCount(r.html) > 0, '(4) ' + tag + ': the slab still draws (slab-top fill present — the plate is pruned, not deleted)', 'slab tops ' + slabTopCount(r.html));
  check(r.h3.zoomPct() === 100, '(4) ' + tag + ': fresh load reads 100% at the fit', 'zoomPct ' + r.h3.zoomPct() + '%');
  // (5) Zoom in, then Fit re-frames; repeated Fit converges.
  var freshBox = r.box;
  r.h3.zoomBy(2);
  check(r.h3.zoomPct() === 200, '(5) ' + tag + ': zoomBy x2 reaches 200% (setup)', 'zoomPct ' + r.h3.zoomPct() + '%');
  r.h3.fit();
  var afterBox = modelBBox(r.svg.innerHTML || '', 800, 560);
  check(r.h3.zoomPct() === 100, '(5) ' + tag + ': Fit after zoom-in returns to 100% (and to Iso)', 'zoomPct ' + r.h3.zoomPct() + '% mode ' + r.h3.view().mode);
  check(!!afterBox && afterBox.contained && afterBox.vis >= 0.99, '(5) ' + tag + ': Fit after zoom-in contains the whole model (Fit frames it)', fmtModel(afterBox));
  check(!!afterBox && !!freshBox && Math.abs(afterBox.x0 - freshBox.x0) < 1 && Math.abs(afterBox.y0 - freshBox.y0) < 1 &&
    Math.abs(afterBox.x1 - freshBox.x1) < 1 && Math.abs(afterBox.y1 - freshBox.y1) < 1,
    '(5) ' + tag + ': Fit returns to the fresh-load frame', 'fresh ' + fmtModel(freshBox) + ' after-fit ' + fmtModel(afterBox));
  r.h3.fit(); r.h3.fit();
  var repBox = modelBBox(r.svg.innerHTML || '', 800, 560);
  check(!!repBox && !!afterBox && Math.abs(repBox.x0 - afterBox.x0) < 1 && Math.abs(repBox.y0 - afterBox.y0) < 1 &&
    Math.abs(repBox.x1 - afterBox.x1) < 1 && Math.abs(repBox.y1 - afterBox.y1) < 1,
    '(5) ' + tag + ': repeated Fit converges on the identical frame', 'after-fit ' + fmtModel(afterBox) + ' repeated ' + fmtModel(repBox));
  r.h3.destroy();
});
// 3D builtin control: the verify-frame.mjs pin (744 iso polygons).
// Build the clean project directly (no far wall anywhere).
{
  var cleanHost = makeEl('div');
  cleanHost.clientWidth = 800;
  var cleanProj = JSON.parse(JSON.stringify(FLAG));
  cleanProj.id = 'p-r3w1-clean'; delete cleanProj.builtin;
  var cleanLays = engine.checkContinuity([0, 1, 2].map(function (fi) { return builtinLayout(fi); }));
  var cleanH = frame3d.renderFrame(cleanHost, cleanProj, cleanLays, {});
  var cleanSvg = (cleanHost.children || []).find(function (c) { return c.tagName === 'SVG'; });
  var cleanBox = modelBBox(cleanSvg ? (cleanSvg.innerHTML || '') : '', 800, 560);
  check(!!cleanBox && cleanBox.count === 744, '(6) 3D builtin desktop: iso still draws 744 polygons (the verify-frame pin — the face-skip deletes no building face)', 'polys ' + (cleanBox ? cleanBox.count : 0));
  check(!!cleanBox && cleanBox.contained && cleanBox.vis >= 0.99, '(6) 3D builtin desktop: clean model contained, vis 100%', fmtModel(cleanBox));
  cleanH.destroy();
}

// --- Part 4: 3D at 393 px ---------------------------------------------
console.log('\n== Part 4: 3D at 393 px ==');
['farwall', 'basewall'].forEach(function (variant) {
  var tag = '3D ' + variant + ' 393px (357x356)';
  var r = renderFrame3D(variant, 357, 356);
  check(!!r.box && r.box.contained, '(4) ' + tag + ': fresh load contains the whole drawn model', fmtModel(r.box));
  check(!!r.box && r.box.vis >= 0.99, '(4) ' + tag + ': fresh load shows 100% of the model', fmtModel(r.box));
  check(!!r.box && r.box.span >= 0.50, '(4) ' + tag + ': fresh load fills the canvas (span >= 0.50)', fmtModel(r.box));
  r.h3.zoomBy(2);
  r.h3.fit();
  var afterBox = modelBBox(r.svg.innerHTML || '', 357, 356);
  check(r.h3.zoomPct() === 100, '(5) ' + tag + ': Fit after zoom-in returns to 100%', 'zoomPct ' + r.h3.zoomPct() + '%');
  check(!!afterBox && afterBox.contained && afterBox.vis >= 0.99, '(5) ' + tag + ': Fit after zoom-in contains the whole model', fmtModel(afterBox));
  r.h3.destroy();
});

console.log('\n' + passes.length + ' passed, ' + failures.length + ' failed');
if (failures.length) { console.log('FAILED:'); failures.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }
