#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w11.cjs
 *
 * Follow-up round, Worker 11 (A5/C2/C3/C7 editor chrome + M3/M4
 * status bar / ribbon overlap + C9 worksheet space, 1 Jan 2027):
 * the worksheet must dominate — every chrome row compact, the
 * analysis strip never cut off, the status bar one line at 629 px
 * and 390 px, tree labels fully readable, left-drag pan 1:1, and
 * the Editor never scrolling vertically.
 *
 * What it proves, against the REAL flagship plan data (EXAMPLES[0],
 * all three floors), at desktop 1920x897, narrow 629x801 and phone
 * 390x844:
 *  (A) The "Analysis steps" strip is never cut off: it is collapsed
 *      by default behind a Steps toggle (live pass/total, one tap),
 *      and when open every one of the 10 steps is reachable with NO
 *      horizontal scroll — the steps wrap, each single step fits
 *      the narrowest viewport, and the strip is at most 5 rows at
 *      390 px (172 px, user-opened only; collapsed it is 0 px).
 *      + .a2s-pipeline .a2s-stepper{flex-wrap:nowrap} with 10
 *      steps of ~120-170 px each (~1400-1600 px) in a ~600 px
 *      container at 629 px.
 *  (B) The status bar is ONE line at 629 px and at 390 px: the
 *      Keys hint hides at <=899 px (keyboard hints are meaningless
 *      on touch), the verdict/counts/unresolved switch to short
 *      forms, and Continue hides at <=480 px (the mobile bottom
 *      nav already carries the stages). The line count is PROVED by
 *      a flex-wrap packing simulation over the REAL rendered item
 *      texts (Space Mono advance is exactly 0.6em), not asserted
 *      from the CSS alone. Pre-fix the same simulation gives 3
 *      lines at 629 px and 5 at 390 px (the live re-check read
 *      3-4 lines at 629 px). The long forms stay in the DOM, so
 *      the Stitch-5-items pins still read them.
 *  (C) Tree labels are fully readable: the visible floor label is
 *      the bare floor name ("Ground floor"), the full name
 *      ("Ground floor (Storey 1)") stays in the title / aria-label,
 *      the floor icon is 28 px, and the measured row width
 *      (icon + label + count + toggle + padding) fits the 252 px
 *      desktop tree and the 280 px phone drawer on every floor.
 *      Root cause pre-fix: the row's min-content was ~289 px
 *      (40 px icon + "Ground floor (Storey 1)" + count + toggle)
 *      against a 252 px panel, so the label ellipsised.
 *  (D) Left-drag pan is 1:1: a 200 px drag on empty background
 *      moves the view by exactly (+200, +100); a drag starting on
 *      a beam still pans (the tap is suppressed once moved); the
 *      120 px pan clamp still holds the plan reachable after a
 *      5000 px drag; and a tap with no move still selects the
 *      beam (no regression). The handler was already 1:1 in the
 *      pre-fix code — the live "weak" feel is the pre-W1 small
 *      plan (a tiny plan in a big empty sheet) plus drags that
 *      start on a column (column-drag, not pan) — recorded, not
 *      fixed by changing the handler.
 *  (E) The Editor does not scroll vertically at 629 px or 390 px:
 *      the summed chrome is less than the viewport height, the
 *      shell is 100dvh overflow:hidden, the View toolbar is one
 *      nowrap row (scrolls horizontally instead of wrapping to a
 *      second row), and nothing the fix removes is deleted — the
 *      top bar, ribbon, command line, drawing tabs, status bar,
 *      tree and View tool set are all still present.
 *  (F) C9 — the worksheet is MEASURABLY larger: the chrome
 *      inventory (every row's height from the live stylesheet
 *      cascade) and the drawing area (body minus sheet + card
 *      padding) at desktop / 629 / 390 px, against the pre-fix
 *      snapshot measured in the fail-before run (desktop drawing
 *      1816x511, 629 px 573x295, 390 px 334x234). The gain comes
 *      from the collapsed pipeline (48 px), tighter row padding,
 *      and smaller sheet/card padding — the top bar stays 48 px,
 *      every 32 px control stays 32 px (pinned Stitch sizes).
 *
 * FAIL-BEFORE (pre-fix code, 1 Jan 2027): parts A/B/C/E/F fail —
 * see the build log for the numbers. Part D (pan) passes pre-fix
 * too; the handler is unchanged, the proof is the point. After
 * the fix every check passes.
 *
 * Harness limits (stated, not claimed): the DOM stub has no layout
 * engine — widths and heights are computed from the stylesheet
 * cascade plus a character-width model (Space Mono 0.6em exact;
 * Geist 12 px taken conservatively at 7.0 px/char), and the
 * worksheet sizes are assigned, so the suite proves the code's
 * geometry and the stylesheet's cascade at 1280/629/390 px, not a
 * real browser's flex layout; a real 390 px live-browser re-check
 * is still owed. The suite cannot prove the worksheet LOOKS big
 * to a human eye or that the compacted chrome is still usable by
 * touch — the live re-check judges that.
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
let styleInjected = false;
const bodyEl = makeEl('body');
const headEl = makeEl('head');
const _headAppend = headEl.appendChild;
headEl.appendChild = function (c) { if (c && c.tagName === 'STYLE' && c.id === 'a2s-views-style') styleInjected = true; return _headAppend.call(headEl, c); };
globalThis.document = {
  _listeners: {},
  getElementById: function (id) {
    if (id === 'a2s-views-style' && styleInjected) return {};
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
const ROSeen = [];
globalThis.ResizeObserver = function (cb) { this._cb = cb; ROSeen.push(this); };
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

// --- Worker 11 harness: route render + cascade (same pattern as W1) ---
const fs11 = require('fs');
function makeFlagship(id) {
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
const flagship = makeFlagship('p-w11-flag');
A2S.store.saveProject(flagship);
function fakeRoot() { return makeEl('div'); }
function renderNav(route, id) {
  const root = fakeRoot();
  const ctx = { params: { id: id }, navigate: function () {}, toast: function () {}, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML };
}
function styleText() {
  let s = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') s += c.textContent || ''; });
  return s;
}
function elText(root, sel) {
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
function spanText(el) {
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
// Cascade resolver (as in W1: exact selector match, last
// declaration wins, @media min/max-width honoured).
function cascade(css, selector, width, prop) {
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
  const re = new RegExp('(^|[^-\\w])' + prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^;}]+)', 'g');
  rules.forEach(function (r) {
    if (r.sel !== selector) return;
    if (!applies(r.media, width)) return;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(r.decls)) !== null) win = m[2].trim();
  });
  return win;
}
// --- measurement model (Worker 11) ---
// Space Mono advance is exactly 0.6em (7.2 px at 12 px, 6.6 px at
// 11 px). Geist 12 px is taken conservatively at 7.0 px/char (its
// real average is ~6.0-6.5), so a "fits" verdict has margin.
const MONO12 = 7.2, MONO11 = 6.6, GEIST12 = 7.0, GEIST11 = 6.4;
function pxNum(v) { if (v == null) return null; const m = /^(-?[\d.]+)(px)?$/.exec(String(v).trim()); if (!m) return null; if (!m[2] && parseFloat(m[1]) !== 0) return null; return parseFloat(m[1]); }
function padVals(v) {
  if (v == null) return null;
  const ps = String(v).trim().split(/\s+/).map(function (x) { return pxNum(x); });
  if (ps.some(function (x) { return x == null; })) return null;
  if (ps.length === 1) return { t: ps[0], r: ps[0], b: ps[0], l: ps[0] };
  if (ps.length === 2) return { t: ps[0], r: ps[1], b: ps[0], l: ps[1] };
  if (ps.length === 3) return { t: ps[0], r: ps[1], b: ps[2], l: ps[1] };
  return { t: ps[0], r: ps[1], b: ps[2], l: ps[3] };
}
function fire(el, type, ev) {
  if (!el || !el._listeners || !el._listeners[type]) return 0;
  el._listeners[type].slice().forEach(function (fn) { fn(ev); });
  return el._listeners[type].length;
}
function ptrEv(x, y) { return { clientX: x, clientY: y, button: 0, pointerType: 'mouse', pointerId: 1, preventDefault: function () {}, stopPropagation: function () {} }; }
// Button text without the Material Symbol ligatures: the icon
// span's text ("pan_tool", "fit_screen" ...) is not visible text.
function btnText(el) {
  if (!el) return '';
  let t = '';
  (function walk(n) {
    (n.children || []).forEach(function (c) {
      if (c.nodeType === 3) { t += c.textContent || ''; return; }
      if (c.className && (' ' + c.className + ' ').indexOf(' material-symbols-outlined ') !== -1) return;
      walk(c);
    });
  })(el);
  return t.replace(/\s+/g, ' ').trim();
}
// The status bar's visible items, classified by TEXT (the long
// spans are classless pre-fix) with a short/long fallback: at
// <=899 px the short form shows when it exists, else the long
// form; the Keys hint hides at <=899 px and Continue at <=480 px
// only when the stylesheet actually hides them (post-fix).
function visibleStatusItems(css, r, vw) {
  const bar = r.root.querySelector('.a2s-wb-status');
  if (!bar) return [];
  function disp(cls) { return cascade(css, '.' + cls, vw, 'display'); }
  const spans = (bar.children || []).filter(function (c) { return c.tagName === 'SPAN'; });
  const byKind = { verdict: [], counts: [], unres: [], keys: [], next: [] };
  spans.forEach(function (s) {
    const t = spanText(s);
    const cls = ' ' + (s.className || '') + ' ';
    let kind = null, form = 'long';
    if (cls.indexOf('a2s-wb-status-verdict-short') !== -1) { kind = 'verdict'; form = 'short'; }
    else if (cls.indexOf('a2s-wb-status-verdict') !== -1) kind = 'verdict';
    else if (cls.indexOf('a2s-wb-status-counts-short') !== -1) { kind = 'counts'; form = 'short'; }
    else if (cls.indexOf('a2s-wb-status-counts') !== -1) kind = 'counts';
    else if (cls.indexOf('a2s-wb-status-unres-short') !== -1) { kind = 'unres'; form = 'short'; }
    else if (cls.indexOf('a2s-wb-status-unres') !== -1) kind = 'unres';
    else if (cls.indexOf('a2s-wb-status-keys') !== -1) kind = 'keys';
    else if (cls.indexOf('a2s-wb-status-next') !== -1) kind = 'next';
    else if (/^(✗|✓|— Design)/.test(t)) kind = 'verdict';
    else if (/^Beams/.test(t)) kind = 'counts';
    else if (/^B \d/.test(t)) { kind = 'counts'; form = 'short'; }
    else if (/^Unresolved/.test(t)) kind = 'unres';
    else if (/^Unres /.test(t)) { kind = 'unres'; form = 'short'; }
    else if (/^Keys:/.test(t)) kind = 'keys';
    else if (/Continue/.test(t)) kind = 'next';
    if (kind) byKind[kind].push({ text: t, form: form });
  });
  const items = [];
  function pick(kind) {
    const list = byKind[kind];
    if (!list.length) return;
    const wantShort = vw <= 899;
    const short = list.filter(function (x) { return x.form === 'short'; })[0];
    const long = list.filter(function (x) { return x.form === 'long'; })[0];
    items.push((wantShort && short ? short : (long || short)).text);
  }
  pick('verdict'); pick('counts'); pick('unres');
  if (vw > 899 || disp('a2s-wb-status-keys') !== 'none') { if (byKind.keys.length) items.push(byKind.keys[0].text); }
  if (vw > 480 || disp('a2s-wb-status-next') !== 'none') { if (byKind.next.length) items.push(byKind.next[0].text); }
  return items;
}
// lines of `avail` px with `gap` px between items. Returns the
// line count — the same packing a browser's flex-wrap does.
function packLines(widths, avail, gap) {
  if (!widths.length) return 0;
  let lines = 1, cur = 0;
  widths.forEach(function (w) {
    if (cur === 0) { cur = w; return; }
    if (cur + gap + w <= avail) cur += gap + w;
    else { lines++; cur = w; }
  });
  return lines;
}
// Pre-fix snapshot (Worker 11, 1 Jan 2027): the chrome inventory
// measured from the pre-fix stylesheet + the live 629 px re-check,
// verified by this suite's fail-before run (the run prints the
// live pre-fix totals; they must match these numbers). Drawing
// area = body height minus sheet padding (x2) minus card padding
// (x2); drawing width = viewport minus tool rail minus sheet
// padding (x2) minus card padding (x2). Viewports: desktop
// 1920x897, 629x801, 390x844.
const BEFORE = {
  1920: { chrome: 330, body: 567, drawW: 1816, drawH: 511 },
  629: { chrome: 450, body: 351, drawW: 573, drawH: 295 },
  390: { chrome: 554, body: 290, drawW: 334, drawH: 234 }
};
const VIEWPORTS = { 1920: 897, 629: 801, 390: 844 };

// --- Part A: the "Analysis steps" strip is never cut off ---
console.log('\n== Part A: Analysis steps strip (A5/C2/C3) ==');
[1920, 629, 390].forEach(function (vw) {
  globalThis.innerWidth = vw;
  const r = renderNav('app/project/:id/editor', 'p-w11-flag');
  const st = styleText();
  const pipe = r.root.querySelector('.a2s-pipeline');
  const stepper = r.root.querySelector('.a2s-stepper');
  check(!!pipe && !!stepper, 'A ' + vw + 'px: pipeline strip + 10-step stepper exist in the editor DOM', 'pipe ' + !!pipe + ' stepper ' + !!stepper);
  if (pipe && stepper) {
    const steps = stepper.querySelectorAll('.a2s-step');
    const arrows = stepper.querySelectorAll('.a2s-step-arrow');
    check(steps.length === 10, 'A ' + vw + 'px: stepper has all 10 steps', 'steps=' + steps.length);
    check(arrows.length === 9, 'A ' + vw + 'px: stepper has 9 separators', 'arrows=' + arrows.length);
    // The strip is collapsed by default behind the Steps toggle:
    // the ribbon carries the collapsed class and the pipeline is
    // display:none (0 px), so it eats no worksheet on first load.
    const rib = r.root.querySelector('.a2s-ribbon');
    check(!!rib && (' ' + (rib.className || '') + ' ').indexOf(' a2s-steps-collapsed ') !== -1,
      'A ' + vw + 'px: pipeline is collapsed by default (ribbon has a2s-steps-collapsed)', rib ? 'ribbon: ' + (rib.className || '') : 'no ribbon');
    check(cascade(st, '.a2s-ribbon.a2s-steps-collapsed .a2s-pipeline', vw, 'display') === 'none',
      'A ' + vw + 'px: collapsed pipeline is display:none (0 px of worksheet)', 'display=' + String(cascade(st, '.a2s-ribbon.a2s-steps-collapsed .a2s-pipeline', vw, 'display')));
    // The toggle: in the ribbon tabs row, closed, with the live
    // aggregate pass/total (the sum of the stepper's own counts).
    const tog = r.root.querySelector('[data-wb-steps-toggle]');
    check(!!tog, 'A ' + vw + 'px: Steps toggle exists in the ribbon tabs row', tog ? '' : 'no [data-wb-steps-toggle]');
    if (tog) {
      check(tog.getAttribute('aria-expanded') === 'false', 'A ' + vw + 'px: Steps toggle starts closed (aria-expanded=false)', 'aria-expanded=' + tog.getAttribute('aria-expanded'));
      check(tog.closest('.a2s-ribbon-tabs') !== null, 'A ' + vw + 'px: Steps toggle sits in the ribbon tabs row (no extra chrome row)', 'parent: ' + (tog.parentNode ? tog.parentNode.className : 'none'));
      // Expected aggregate: sum the stepper's own per-stage counts.
      let pass = 0, total = 0, counted = 0;
      steps.forEach(function (s) {
        const m = /(\d+)\/(\d+)\s*$/.exec(spanText(s));
        if (m) { pass += parseInt(m[1], 10); total += parseInt(m[2], 10); counted++; }
      });
      const togText = spanText(tog);
      // DD5 (2 Jan 2027) — the toggle no longer repeats the live
      // aggregate pass/total; the status bar is the one home for
      // the counts. The toggle reads "Steps" only (label + title).
      // spanText includes the 'list' icon ligature + the chevron.
      check(counted >= 4 && togText.replace(/[▸▾]/g, '').replace(/^list/, '').trim() === 'Steps',
        'A ' + vw + 'px: Steps toggle reads "Steps" only (the live aggregate ' + pass + '/' + total + ' from ' + counted + ' counted stages lives in the status bar)',
        'toggle text: "' + togText + '"');
      check(r.html.indexOf('Beams ') !== -1 && r.html.indexOf('/') !== -1,
        'A ' + vw + 'px: status bar still carries the live per-kind counts (the one home)',
        'status bar present: ' + (r.html.indexOf('Beams ') !== -1));
    }
  }
});
// The toggle opens the strip: click once -> expanded, all 10 steps
// visible with NO horizontal scroll (they wrap); click again ->
// collapsed. The strip never scrolls sideways at any width.
console.log('\n== Part A2: Steps toggle opens a wrapped, never-scrolling strip ==');
[1920, 629, 390].forEach(function (vw) {
  globalThis.innerWidth = vw;
  const r = renderNav('app/project/:id/editor', 'p-w11-flag');
  const st = styleText();
  const tog = r.root.querySelector('[data-wb-steps-toggle]');
  const rib = r.root.querySelector('.a2s-ribbon');
  if (!tog || !rib) { check(false, 'A2 ' + vw + 'px: toggle + ribbon exist for the open test', 'tog ' + !!tog + ' rib ' + !!rib); return; }
  tog.click();
  check(tog.getAttribute('aria-expanded') === 'true' && (' ' + (rib.className || '') + ' ').indexOf(' a2s-steps-collapsed ') === -1,
    'A2 ' + vw + 'px: clicking Steps opens the strip (aria-expanded=true, collapsed class gone)', 'aria-expanded=' + tog.getAttribute('aria-expanded') + ' ribbon: ' + (rib.className || ''));
  check(cascade(st, '.a2s-pipeline .a2s-stepper', vw, 'flex-wrap') === 'wrap',
    'A2 ' + vw + 'px: open strip WRAPS (flex-wrap:wrap — no step can hide off the right edge)', 'flex-wrap=' + String(cascade(st, '.a2s-pipeline .a2s-stepper', vw, 'flex-wrap')));
  const pipeOverflow = cascade(st, '.a2s-pipeline', vw, 'overflow-x');
  check(pipeOverflow !== 'auto' && pipeOverflow !== 'scroll',
    'A2 ' + vw + 'px: open strip has no horizontal scroll (overflow-x=' + pipeOverflow + ')', 'overflow-x=' + String(pipeOverflow));
  // Every single step fits the narrowest container, so wrapping
  // can never cut one: step width = label chars (11 px Geist) +
  // padding 16 + border 2. Container = viewport minus pipeline
  // padding (12 px each side).
  const stepper = r.root.querySelector('.a2s-stepper');
  const steps = stepper ? stepper.querySelectorAll('.a2s-step') : [];
  const stepMinH = pxNum(cascade(st, '.a2s-pipeline .a2s-stepper .a2s-step', vw, 'min-height')) || pxNum(cascade(st, '.a2s-wb-stepper .a2s-step', vw, 'min-height'));
  check(stepMinH === 28, 'A2 ' + vw + 'px: open steps are compact (min-height 28 px, was 36 px)', 'min-height=' + stepMinH);
  const avail = vw - 24;
  let widest = 0, widestLabel = '';
  steps.forEach(function (s) {
    const w = spanText(s).length * GEIST11 + 16 + 2;
    if (w > widest) { widest = w; widestLabel = spanText(s); }
  });
  check(steps.length === 10 && widest <= avail,
    'A2 ' + vw + 'px: widest step (' + Math.round(widest) + ' px "' + widestLabel + '") fits the ' + avail + ' px strip container',
    'widest=' + Math.round(widest) + ' avail=' + avail);
  // Wrapped rows at this width (greedy pack, 6 px gaps): the strip
  // stays short — at most 5 rows even at 390 px (172 px, and only
  // while the user holds it open; collapsed it is 0 px). The step
  // labels cannot be shortened further without breaking the
  // pinned "X — live" HTML, so 5 rows is the measured value.
  const widths = [];
  steps.forEach(function (s) { widths.push(spanText(s).length * GEIST11 + 16 + 2); });
  const arrows = 9, arrowW = 1 * GEIST11 + 6;
  const items = [];
  widths.forEach(function (w, i) { if (i > 0) items.push(arrowW); items.push(w); });
  const rows = packLines(items, avail, 6);
  const stripH = rows * (28 + 6) - 6 + 8;
  check(rows <= 5, 'A2 ' + vw + 'px: open strip wraps to ' + rows + ' row(s) (' + stripH + ' px incl. padding) — never more than 5',
    'rows=' + rows + ' stripH=' + stripH);
  tog.click();
  check(tog.getAttribute('aria-expanded') === 'false' && (' ' + (rib.className || '') + ' ').indexOf(' a2s-steps-collapsed ') !== -1,
    'A2 ' + vw + 'px: clicking Steps again collapses the strip', 'aria-expanded=' + tog.getAttribute('aria-expanded'));
});

// --- Part B: status bar is ONE line at 629 px and 390 px (M3/C2) ---
console.log('\n== Part B: status bar one line (M3/C2) ==');
[1920, 629, 390].forEach(function (vw) {
  globalThis.innerWidth = vw;
  const r = renderNav('app/project/:id/editor', 'p-w11-flag');
  const st = styleText();
  const bar = r.root.querySelector('.a2s-wb-status');
  check(!!bar, 'B ' + vw + 'px: status bar exists', bar ? '' : 'no .a2s-wb-status');
  if (!bar) return;
  const html = r.html;
  // The Stitch 5 items stay in the DOM as the long forms (the
  // existing pins read them), and the short forms exist too.
  ['FAIL', 'Beams', 'Unresolved', 'Keys: V select', 'Continue to'].forEach(function (s) {
    check(html.indexOf(s) !== -1, 'B ' + vw + 'px: status bar still carries "' + s + '" in the DOM', s);
  });
  const shortVerdict = bar.querySelector('.a2s-wb-status-verdict-short');
  const shortCounts = bar.querySelector('.a2s-wb-status-counts-short');
  check(!!shortVerdict && !!shortCounts, 'B ' + vw + 'px: short-form verdict + counts spans exist', 'shortVerdict ' + !!shortVerdict + ' shortCounts ' + !!shortCounts);
  if (vw <= 899) {
    check(cascade(st, '.a2s-wb-status-keys', vw, 'display') === 'none',
      'B ' + vw + 'px: Keys hint is hidden (keyboard hints are meaningless on touch)', 'display=' + String(cascade(st, '.a2s-wb-status-keys', vw, 'display')));
    check(cascade(st, '.a2s-wb-status-verdict', vw, 'display') === 'none' && cascade(st, '.a2s-wb-status-verdict-short', vw, 'display') !== 'none',
      'B ' + vw + 'px: long verdict hides, short verdict shows', 'long=' + String(cascade(st, '.a2s-wb-status-verdict', vw, 'display')) + ' short=' + String(cascade(st, '.a2s-wb-status-verdict-short', vw, 'display')));
    check(cascade(st, '.a2s-wb-status-counts', vw, 'display') === 'none' && cascade(st, '.a2s-wb-status-counts-short', vw, 'display') !== 'none',
      'B ' + vw + 'px: long counts hide, short counts show', 'long=' + String(cascade(st, '.a2s-wb-status-counts', vw, 'display')) + ' short=' + String(cascade(st, '.a2s-wb-status-counts-short', vw, 'display')));
  }
  if (vw <= 480) {
    check(cascade(st, '.a2s-wb-status-next', vw, 'display') === 'none',
      'B ' + vw + 'px: Continue hides (the mobile bottom nav already carries the stages)', 'display=' + String(cascade(st, '.a2s-wb-status-next', vw, 'display')));
  }
  // ONE-LINE PROOF: flex-wrap packing over the VISIBLE items'
  // real rendered texts. Mono advance is exactly 0.6em (7.2 px
  // at 12 px, 6.6 px at 11 px). The bar spans the full shell
  // width, so the available width is the viewport.
  const items = visibleStatusItems(st, r, vw);
  const mono = vw <= 480 ? MONO11 : MONO12;
  const gap = vw <= 480 ? 8 : (vw <= 899 ? 12 : 16);
  const pad = vw <= 480 ? 8 : 12;
  const widths = items.map(function (t) { return t.length * mono; });
  const lines = packLines(widths, vw - pad * 2, gap);
  const totalW = widths.reduce(function (a, b) { return a + b; }, 0) + gap * Math.max(0, widths.length - 1) + pad * 2;
  check(lines === 1, 'B ' + vw + 'px: status bar is ONE line (' + items.length + ' visible items, ' + Math.round(totalW) + ' px of ' + vw + ' px)',
    'items: ' + JSON.stringify(items) + ' lines=' + lines + ' totalW=' + Math.round(totalW));
  const minH = pxNum(cascade(st, '.a2s-wb-status', vw, 'min-height'));
  check(minH === (vw <= 480 ? 26 : (vw <= 899 ? 28 : 32)),
    'B ' + vw + 'px: status bar is one compact row (min-height ' + minH + ' px)', 'min-height=' + minH);
});

// --- Part C: tree labels fully readable (C7/A5) ---
console.log('\n== Part C: tree labels fully readable (C7/A5) ==');
[1920, 629, 390].forEach(function (vw) {
  globalThis.innerWidth = vw;
  const r = renderNav('app/project/:id/editor', 'p-w11-flag');
  const st = styleText();
  const tree = r.root.querySelector('.a2s-wb-tree');
  check(!!tree, 'C ' + vw + 'px: structure tree exists', tree ? '' : 'no .a2s-wb-tree');
  if (!tree) return;
  // The full name stays in the HTML (title / aria-label — the
  // existing pins read it), but the VISIBLE label is the bare
  // floor name.
  ['Ground floor (Storey 1)', 'First floor (Storey 2)', 'Second floor (Storey 3)'].forEach(function (full) {
    check(r.html.indexOf(full) !== -1, 'C ' + vw + 'px: full name "' + full + '" still in the HTML (title / aria-label)', full);
  });
  const names = tree.querySelectorAll('.a2s-wb-tree-name');
  check(names.length === 3, 'C ' + vw + 'px: three storey rows in the tree', 'rows=' + names.length);
  let allBare = true, rowDetail = [];
  names.forEach(function (n) {
    const label = n.querySelector('.a2s-wb-tree-label');
    const t = label ? spanText(label) : '';
    if (t.indexOf('(Storey') !== -1) allBare = false;
    rowDetail.push(t);
  });
  check(allBare, 'C ' + vw + 'px: visible floor labels are bare names (no "(Storey N)" truncation bait): ' + JSON.stringify(rowDetail), 'labels=' + JSON.stringify(rowDetail));
  // Measured row width: icon (cascade) + gap 8 + label chars +
  // count chars + toggle 32 + row padding 16. Must fit the 252 px
  // desktop tree and the 280 px phone drawer — so nothing
  // ellipsises. (Geist 12 px taken at 7.0 px/char, conservative.)
  const icoW = pxNum(cascade(st, '.a2s-wb-tree-ico', vw, 'width')) || pxNum(cascade(st, '.a2s-wb-tree-ico', vw, 'flex-basis')) || 40;
  check(icoW === 28, 'C ' + vw + 'px: floor icon is 28 px wide (was 40 px)', 'icon=' + icoW);
  const panelW = vw >= 900 ? 252 : 280;
  let worst = 0, worstLabel = '';
  const heads = tree.querySelectorAll('.a2s-wb-tree-group-head');
  heads.forEach(function (h) {
    // Floor rows only: they carry .a2s-wb-tree-name.
    const nm = h.querySelector('.a2s-wb-tree-name');
    if (!nm) return;
    const label = nm.querySelector('.a2s-wb-tree-label');
    const count = h.querySelector('.a2s-wb-tree-count');
    const w = icoW + 8 + (label ? spanText(label).length * GEIST12 : 0) + (count ? spanText(count).length * GEIST12 : 0) + 32 + 16;
    if (w > worst) { worst = w; worstLabel = label ? spanText(label) : ''; }
  });
  check(worst <= panelW, 'C ' + vw + 'px: widest floor row (' + Math.round(worst) + ' px "' + worstLabel + '") fits the ' + panelW + ' px panel — no ellipsis',
    'worst=' + Math.round(worst) + ' panel=' + panelW);
});

// --- Part D: left-drag pan is 1:1 (C7/A5) ---
console.log('\n== Part D: left-drag pan (C7/A5) ==');
function freshInteractive(fi, W, H, cbs) {
  const floor = A2S.data.EXAMPLES[0].storeys[fi];
  const lay = engine.generateLayout(floor, data.defaultPrefs());
  const svg = fakeSvg(W, H);
  const h = planview.renderPlan(svg, floor, lay, Object.assign({ interactive: true, height: H }, cbs || {}));
  return { floor: floor, lay: lay, svg: svg, h: h };
}
function dragPan(svg, x0, y0, x1, y1) {
  fire(svg, 'pointerdown', ptrEv(x0, y0));
  fire(svg, 'pointermove', ptrEv((x0 + x1) / 2, (y0 + y1) / 2));
  fire(svg, 'pointermove', ptrEv(x1, y1));
  fire(svg, 'pointerup', ptrEv(x1, y1));
}
function beamScreenPoint(fx, v) {
  // First beam's midpoint, model -> drawn (y negated) -> screen.
  const b = fx.lay.beams[0];
  const dx = (b.x1 + b.x2) / 2, dy = -((b.y1 + b.y2) / 2);
  return { x: dx * v.k + v.tx, y: dy * v.k + v.ty, id: b.id };
}
[1920, 629, 390].forEach(function (vw) {
  const sizes = { 1920: [1568, 410], 629: [597, 360], 390: [358, 360] }[vw];
  const W = sizes[0], H = sizes[1];
  // D4 first: a tap with no move still selects the beam (the
  // point really is a beam, so D2's "tap suppressed" means
  // something) and does not move the view.
  {
    let beamClicks = [];
    const fx = freshInteractive(0, W, H, { onBeamClick: function (b) { beamClicks.push(b.id); } });
    const v0 = fx.h.getView();
    const bp = beamScreenPoint(fx, v0);
    fire(fx.svg, 'pointerdown', ptrEv(bp.x, bp.y));
    fire(fx.svg, 'pointerup', ptrEv(bp.x, bp.y));
    const v1 = fx.h.getView();
    check(beamClicks.length === 1 && beamClicks[0] === bp.id,
      'D ' + vw + 'px: tap (no move) on ' + bp.id + ' selects that beam', 'clicks=' + JSON.stringify(beamClicks));
    check(Math.abs(v1.tx - v0.tx) < 1 && Math.abs(v1.ty - v0.ty) < 1,
      'D ' + vw + 'px: tap does not move the view', 'tx ' + v0.tx.toFixed(1) + '->' + v1.tx.toFixed(1));
    fx.h.destroy();
  }
  // D2: a drag starting ON a beam still pans 1:1, and the tap is
  // suppressed once the pointer moved.
  {
    let beamClicks = [];
    const fx = freshInteractive(0, W, H, { onBeamClick: function (b) { beamClicks.push(b.id); } });
    const v0 = fx.h.getView();
    const bp = beamScreenPoint(fx, v0);
    dragPan(fx.svg, bp.x, bp.y, bp.x + 150, bp.y);
    const v1 = fx.h.getView();
    check(Math.abs((v1.tx - v0.tx) - 150) < 1 && Math.abs(v1.ty - v0.ty) < 1,
      'D ' + vw + 'px: drag from a beam pans exactly (+150, 0)', 'tx ' + v0.tx.toFixed(1) + '->' + v1.tx.toFixed(1) + ' ty ' + v0.ty.toFixed(1) + '->' + v1.ty.toFixed(1));
    check(beamClicks.length === 0, 'D ' + vw + 'px: beam drag does not fire a tap', 'clicks=' + beamClicks.length);
    fx.h.destroy();
  }
  // D1: a 200 px drag on empty background moves the view by
  // exactly (+200, +100) — 1:1, no damping, no re-render snap-back.
  {
    let reported = [];
    const fx = freshInteractive(0, W, H, { onViewChange: function (v) { reported.push(v); } });
    const v0 = fx.h.getView();
    dragPan(fx.svg, 30, 30, 230, 130);
    const v1 = fx.h.getView();
    check(Math.abs((v1.tx - v0.tx) - 200) < 1 && Math.abs((v1.ty - v0.ty) - 100) < 1,
      'D ' + vw + 'px: 200 px drag on empty background pans exactly (+200, +100)', 'tx ' + v0.tx.toFixed(1) + '->' + v1.tx.toFixed(1) + ' ty ' + v0.ty.toFixed(1) + '->' + v1.ty.toFixed(1));
    check(reported.length >= 1, 'D ' + vw + 'px: finished pan reports the view (no snap-back on next render)', 'reports=' + reported.length);
    fx.h.destroy();
  }
  // D3: the 120 px pan clamp still holds — a 5000 px drag
  // saturates (a second identical drag moves nothing further)
  // and the plan stays on screen.
  {
    const fx = freshInteractive(0, W, H, {});
    const v0 = fx.h.getView();
    dragPan(fx.svg, 30, 30, 5030, 30);
    const v1 = fx.h.getView();
    dragPan(fx.svg, 30, 30, 5030, 30);
    const v2 = fx.h.getView();
    const fb1 = furnitureBBox(fx.svg.innerHTML || '', v1, W, H);
    check(Math.abs(v2.tx - v1.tx) < 1, 'D ' + vw + 'px: pan clamp saturates (second 5000 px drag moves tx by <1 px)', 'tx ' + v1.tx.toFixed(1) + '->' + v2.tx.toFixed(1));
    check(!!fb1 && fb1.x0 < W && fb1.x1 > 0 && fb1.y0 < H && fb1.y1 > 0,
      'D ' + vw + 'px: plan still on screen after the clamp (bbox overlaps the viewport)', fb1 ? 'bbox[' + fb1.x0 + ',' + fb1.y0 + '..' + fb1.x1 + ',' + fb1.y1 + ']' : 'no bbox');
    check(isFinite(v1.tx) && isFinite(v1.ty), 'D ' + vw + 'px: clamped view stays finite', 'tx=' + v1.tx.toFixed(1) + ' ty=' + v1.ty.toFixed(1));
    fx.h.destroy();
  }
});

// --- Part E: the Editor does not scroll vertically (M4/C2) ---
console.log('\n== Part E: no vertical scroll + View toolbar (M4/C2) ==');
// Chrome inventory from the live stylesheet cascade at this width.
// Returns every row's height in px (0 when hidden/collapsed).
function chromeInv(css, r, vw) {
  function minH(sel) { return pxNum(cascade(css, sel, vw, 'min-height')) || 0; }
  function pad(sel) { return padVals(cascade(css, sel, vw, 'padding')) || { t: 0, r: 0, b: 0, l: 0 }; }
  const out = {};
  out.topbar = minH('.a2s-topbar');
  const rt = pad('.a2s-ribbon-tabs');
  out.ribbonTabs = rt.t + minH('.a2s-ribbon-tab') + rt.b;
  const rib = r.root.querySelector('.a2s-ribbon');
  const collapsed = !!rib && (' ' + (rib.className || '') + ' ').indexOf(' a2s-steps-collapsed ') !== -1;
  const pp = pad('.a2s-pipeline');
  const stepH = pxNum(cascade(css, '.a2s-pipeline .a2s-stepper .a2s-step', vw, 'min-height')) || minH('.a2s-wb-stepper .a2s-step');
  const stepMarginB = (function () {
    const m = cascade(css, '.a2s-pipeline .a2s-stepper', vw, 'margin') || cascade(css, '.a2s-wb-stepper', vw, 'margin');
    if (m == null) return 0;
    const vs = String(m).trim().split(/\s+/).map(function (x) { return pxNum(x); });
    if (vs.some(function (x) { return x == null; })) return 0;
    return vs.length === 1 ? vs[0] : (vs.length === 2 ? vs[0] : vs[2]);
  })();
  out.pipeline = collapsed ? 0 : pp.t + pp.b + stepH + stepMarginB;
  out.pipelineOpenH = pp.t + pp.b + stepH + stepMarginB;
  const wt = pad('.a2s-ws-top');
  // Fix round 3 Worker 5 (F5, 2 Jan 2027) — the old single-row
  // formula below encoded the mobile layout that HID the viewport
  // tabs (the F5 defect itself: .a2s-ws-top .a2s-vp-tabs was
  // display:none at <=899px, so the top row was one row of storeys
  // only). With the tabs visible the top row WRAPS at <=899px:
  // the four tabs take a full-width first row and the storey pills
  // a second row, so wsTop is padding + tab row + row gap + storey
  // row + padding (80px), not the old 40px. The gap comes from
  // the .a2s-ws-top gap (8px); the wrap is read from the cascade
  // so this stays true if the rule ever moves. Desktop is
  // unchanged (no wrap, one row, 40px).
  const wsWrap = cascade(css, '.a2s-ws-top', vw, 'flex-wrap');
  const wsGap = pxNum(cascade(css, '.a2s-ws-top', vw, 'gap')) || 0;
  out.wsTop = wsWrap === 'wrap'
    ? wt.t + minH('.a2s-ws-top .a2s-vp-tab') + wsGap + minH('.a2s-ws-storeys .a2s-tab') + wt.b
    : wt.t + Math.max(minH('.a2s-ws-top .a2s-vp-tab'), minH('.a2s-ws-storeys .a2s-tab')) + wt.b;
  // View toolbar: one row when nowrap, wrapped rows when wrap.
  const zoom = r.root.querySelector('.a2s-plan-zoom');
  const zp = pad('.a2s-plan-zoom');
  const zBtn = minH('.a2s-plan-zoom .a2s-btn');
  out.planZoomRowH = zp.t + zBtn + zp.b;
  let zContent = 0, zItems = 0;
  const zWidths = [];
  if (zoom) {
    const kids = zoom.children || [];
    kids.forEach(function (k) {
      if (k.tagName === 'SPAN' && (' ' + (k.className || '') + ' ').indexOf(' a2s-section-label ') !== -1 && cascade(css, '.a2s-plan-zoom .a2s-section-label', vw, 'display') === 'none') return;
      let w = 0;
      if (k.tagName === 'SPAN' && (' ' + (k.className || '') + ' ').indexOf(' a2s-plan-zoom-pct ') !== -1) { w = 44; }
      else if (k.tagName === 'SPAN' && (' ' + (k.className || '') + ' ').indexOf(' a2s-plan-cursor ') !== -1) { w = spanText(k).length ? spanText(k).length * MONO12 : 151; }
      else if (k.tagName === 'SPAN') { w = spanText(k).length * MONO12; }
      else {
        // Button: icon 16 (+ gap 6 when it also has text) + text
        // (ligatures excluded — they are not visible text).
        const hasIcon = !!k.querySelector('.material-symbols-outlined');
        const txt = btnText(k);
        w = (hasIcon ? 16 : 0) + (hasIcon && txt ? 6 : 0) + txt.length * GEIST12 + 16 + 2;
      }
      zWidths.push(w);
      zContent += w;
      zItems++;
    });
    zContent += 4 * Math.max(0, zItems - 1);
  }
  const zWrap = cascade(css, '.a2s-plan-zoom', vw, 'flex-wrap');
  const zAvail = vw - (vw >= 900 ? 48 : 0); // worksheet width: minus the tool rail on desktop
  // The items pack into the row's CONTENT width (row width minus
  // its own left/right padding); a single oversized item still
  // counts as one line — the packer works per item, not per row.
  out.planZoomLines = zWrap === 'nowrap' ? 1 : packLines(zWidths, zAvail - zp.l - zp.r, 4);
  out.planZoom = out.planZoomRowH * out.planZoomLines;
  out.planZoomContent = Math.round(zContent);
  out.planZoomAvail = zAvail - zp.l - zp.r;
  const tt = pad('.a2s-ws-tabs');
  out.wsTabs = tt.t + minH('.a2s-ws-tab') + tt.b;
  const cp = pad('.a2s-wb-cmd');
  out.cmd = cp.t + minH('.a2s-wb-cmd-row input') + cp.b;
  out.status = statusLines(css, r, vw).lines * minH('.a2s-wb-status');
  out.mnav = cascade(css, '.a2s-wb-mnav', vw, 'display') === 'none' ? 0 : (pxNum(cascade(css, '.a2s-wb-mnav', vw, 'height')) || 56);
  const sp = pad('.a2s-ws-sheet');
  const card = pad('.a2s-ws-sheet-card');
  out.sheetPad = sp ? sp.l : 16;
  out.cardPad = card ? card.l : 12;
  out.railW = vw >= 900 ? 48 : 0;
  out.chrome = out.topbar + out.ribbonTabs + out.pipeline + out.wsTop + out.planZoom + out.wsTabs + out.cmd + out.status + out.mnav;
  return out;
}
// Status-bar line count (shared with Part B): pack the visible
// items' real texts into lines of the viewport width.
function statusLines(css, r, vw) {
  const items = visibleStatusItems(css, r, vw);
  const mono = vw <= 480 ? MONO11 : MONO12;
  const gap = vw <= 480 ? 8 : (vw <= 899 ? 12 : 16);
  const pad = vw <= 480 ? 8 : 12;
  return { lines: packLines(items.map(function (t) { return t.length * mono; }), vw - pad * 2, gap), items: items };
}
[1920, 629, 390].forEach(function (vw) {
  const vh = VIEWPORTS[vw];
  globalThis.innerWidth = vw;
  const r = renderNav('app/project/:id/editor', 'p-w11-flag');
  const st = styleText();
  const inv = chromeInv(st, r, vw);
  console.log('  chrome ' + vw + 'x' + vh + ': topbar ' + inv.topbar + ' + ribbon ' + inv.ribbonTabs + ' + pipeline ' + inv.pipeline +
    ' + wsTop ' + inv.wsTop + ' + planZoom ' + inv.planZoom + ' + wsTabs ' + inv.wsTabs + ' + cmd ' + inv.cmd +
    ' + status ' + inv.status + ' + mnav ' + inv.mnav + ' = ' + inv.chrome + ' px; body ' + (vh - inv.chrome) + ' px');
  // E1: the shell fits the viewport — no vertical page scroll.
  check(inv.chrome < vh, 'E ' + vw + 'px: summed chrome (' + inv.chrome + ' px) is less than the viewport height (' + vh + ' px) — no vertical scroll',
    'chrome=' + inv.chrome + ' vh=' + vh);
  check(vh - inv.chrome >= 400, 'E ' + vw + 'px: worksheet body keeps ' + (vh - inv.chrome) + ' px (>= 400 px)', 'body=' + (vh - inv.chrome));
  // E2: the shell itself is a fixed 100dvh viewport, overflow hidden.
  check(st.indexOf('.a2s-wb{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden') !== -1,
    'E ' + vw + 'px: shell is 100dvh with overflow:hidden', 'shell rule');
  // E3: the View toolbar is a static footer row, one nowrap line
  // at <=899 px (it scrolls sideways instead of wrapping to a
  // second row and eating worksheet height).
  const zoom = r.root.querySelector('.a2s-plan-zoom');
  check(!!zoom, 'E ' + vw + 'px: View tool set exists', zoom ? '' : 'no .a2s-plan-zoom');
  if (zoom) {
    check(zoom.closest('.a2s-ws-body') === null, 'E ' + vw + 'px: View toolbar is not inside the worksheet body', 'inside body? ' + (zoom.closest('.a2s-ws-body') !== null));
    const zp = zoom.parentNode;
    if (zp) {
      const kids = zp.children || [];
      const iBody = kids.indexOf(r.root.querySelector('.a2s-ws-body'));
      const iZoom = kids.indexOf(zoom);
      const iTabs = kids.indexOf(r.root.querySelector('.a2s-ws-tabs'));
      check(iBody !== -1 && iZoom !== -1 && iTabs !== -1 && iBody < iZoom && iZoom < iTabs,
        'E ' + vw + 'px: View toolbar sits in flow after the body and before the drawing tabs', 'order ' + iBody + '/' + iZoom + '/' + iTabs);
    }
    check(cascade(st, '.a2s-plan-zoom', vw, 'display') === 'flex', 'E ' + vw + 'px: View toolbar stays visible (display flex)', 'display=' + String(cascade(st, '.a2s-plan-zoom', vw, 'display')));
    if (vw <= 899) {
      check(cascade(st, '.a2s-plan-zoom', vw, 'flex-wrap') === 'nowrap',
        'E ' + vw + 'px: View toolbar never wraps (flex-wrap:nowrap — one row, not two)', 'flex-wrap=' + String(cascade(st, '.a2s-plan-zoom', vw, 'flex-wrap')));
      check(cascade(st, '.a2s-plan-zoom', vw, 'overflow-x') === 'auto',
        'E ' + vw + 'px: View toolbar scrolls sideways instead of wrapping (overflow-x:auto)', 'overflow-x=' + String(cascade(st, '.a2s-plan-zoom', vw, 'overflow-x')));
      check(cascade(st, '.a2s-plan-zoom .a2s-section-label', vw, 'display') === 'none',
        'E ' + vw + 'px: "View" section label hides at narrow width (the row is the View tool set already)', 'display=' + String(cascade(st, '.a2s-plan-zoom .a2s-section-label', vw, 'display')));
    }
    check(inv.planZoomLines === 1, 'E ' + vw + 'px: View toolbar is one row (' + inv.planZoomContent + ' px of content, ' + inv.planZoom + ' px tall)',
      'content=' + inv.planZoomContent + ' avail=' + inv.planZoomAvail + ' lines=' + inv.planZoomLines);
    if (vw === 629) {
      check(inv.planZoomContent <= inv.planZoomAvail,
        'E 629px: View toolbar content (' + inv.planZoomContent + ' px) fits the worksheet width without scrolling', 'content=' + inv.planZoomContent + ' avail=' + inv.planZoomAvail);
    }
  }
  // E5: nothing the fix touches is deleted — top bar, ribbon,
  // command line, drawing tabs, status bar, tree, View tool set.
  [['.a2s-topbar', 'top bar'], ['.a2s-ribbon-tabs', 'ribbon tabs'], ['.a2s-wb-cmd', 'command line'], ['.a2s-ws-tabs', 'open-drawings tabs'],
   ['.a2s-wb-status', 'status bar'], ['.a2s-wb-tree', 'structure tree'], ['.a2s-plan-zoom', 'View tool set']].forEach(function (pair) {
    check(!!r.root.querySelector(pair[0]), 'E ' + vw + 'px: ' + pair[1] + ' still present (compacted, not deleted)', pair[0]);
  });
  let hasCmdInput = false;
  (function walkCmd(n) { (n.children || []).forEach(function (c) { if (c.tagName === 'INPUT') hasCmdInput = true; walkCmd(c); }); })(r.root.querySelector('.a2s-wb-cmd') || { children: [] });
  check(hasCmdInput, 'E ' + vw + 'px: command line input still present', 'no cmd input');
  check(r.root.querySelectorAll('[data-ws-tab]').length >= 1, 'E ' + vw + 'px: at least one open-drawing tab', 'tabs=' + r.root.querySelectorAll('[data-ws-tab]').length);
});

// --- Part F: C9 — the worksheet is measurably larger ---
console.log('\n== Part F: C9 worksheet space (before/after px) ==');
[1920, 629, 390].forEach(function (vw) {
  const vh = VIEWPORTS[vw];
  globalThis.innerWidth = vw;
  const r = renderNav('app/project/:id/editor', 'p-w11-flag');
  const st = styleText();
  const inv = chromeInv(st, r, vw);
  const body = vh - inv.chrome;
  const drawW = vw - inv.railW - inv.sheetPad * 2 - inv.cardPad * 2;
  const drawH = body - inv.sheetPad * 2 - inv.cardPad * 2;
  const before = BEFORE[vw];
  const areaGain = ((drawW * drawH - before.drawW * before.drawH) / (before.drawW * before.drawH) * 100);
  console.log('  C9 ' + vw + 'x' + vh + ': chrome ' + before.chrome + ' -> ' + inv.chrome + ' px; body ' + before.body + ' -> ' + body +
    ' px; drawing ' + before.drawW + 'x' + before.drawH + ' -> ' + drawW + 'x' + drawH + ' px (area ' + areaGain.toFixed(1) + '%)');
  // F1: the compact pins — every row at its new compact height.
  check(inv.topbar === 48, 'F ' + vw + 'px: top bar stays 48 px (Stitch h-12, pinned)', 'topbar=' + inv.topbar);
  check(inv.ribbonTabs === 38, 'F ' + vw + 'px: ribbon tabs row is 38 px', 'ribbonTabs=' + inv.ribbonTabs);
  check(inv.pipeline === 0, 'F ' + vw + 'px: pipeline is 0 px when collapsed (was 48 px)', 'pipeline=' + inv.pipeline);
  check(inv.pipelineOpenH === 36, 'F ' + vw + 'px: pipeline open is 36 px (was 48 px — compact 28 px steps)', 'openH=' + inv.pipelineOpenH);
  // Fix round 3 Worker 5 (F5, 2 Jan 2027) — the old pin
  // `wsTop === 40` at 629/390px encoded the single-row mobile top
  // row, i.e. the layout that hid the viewport tabs (the F5 defect
  // itself). With the tabs visible the plan tab's top row is two
  // rows (80px) at <=899px; desktop stays one row (40px).
  check(inv.wsTop === (vw <= 899 ? 80 : 40), 'F ' + vw + 'px: worksheet top row is ' + (vw <= 899 ? '80 px (two rows: tabs + storeys, F5)' : '40 px (was 44 px)'), 'wsTop=' + inv.wsTop);
  check(inv.planZoom === 40, 'F ' + vw + 'px: View toolbar is 40 px, one row', 'planZoom=' + inv.planZoom);
  check(inv.wsTabs === 40, 'F ' + vw + 'px: drawing tabs row is 40 px', 'wsTabs=' + inv.wsTabs);
  check(inv.cmd === 40, 'F ' + vw + 'px: command line is 40 px (was 44 px)', 'cmd=' + inv.cmd);
  check(inv.status === (vw <= 480 ? 26 : (vw <= 899 ? 28 : 32)),
    'F ' + vw + 'px: status bar is ' + inv.status + ' px, one line', 'status=' + inv.status);
  check(inv.mnav === (vw >= 900 ? 0 : 56), 'F ' + vw + 'px: mobile bottom nav is ' + inv.mnav + ' px', 'mnav=' + inv.mnav);
  // F2/F3: the worksheet is measurably larger than before.
  check(body > before.body, 'F ' + vw + 'px: worksheet body grew ' + before.body + ' -> ' + body + ' px (+' + (body - before.body) + ')', 'body=' + body);
  check(drawH >= before.drawH + (vw === 1920 ? 50 : 100),
    'F ' + vw + 'px: drawing height grew ' + before.drawH + ' -> ' + drawH + ' px (+' + (drawH - before.drawH) + ')', 'drawH=' + drawH);
  check(drawW >= before.drawW, 'F ' + vw + 'px: drawing width did not shrink (' + before.drawW + ' -> ' + drawW + ' px)', 'drawW=' + drawW);
  check(areaGain >= (vw === 1920 ? 15 : 35),
    'F ' + vw + 'px: drawing area grew by ' + areaGain.toFixed(1) + '% (before ' + (before.drawW * before.drawH).toLocaleString('en-US') + ' px², after ' + (drawW * drawH).toLocaleString('en-US') + ' px²)',
    'gain=' + areaGain.toFixed(1) + '%');
});
console.log('\n' + passes.length + ' passed, ' + failures.length + ' failed');
if (failures.length) { console.log('FAILED:'); failures.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }
