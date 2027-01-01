// Follow-up round Worker 6 test (1 Jan 2027): C1 storey buttons +
// M2 (mobile storey labels). The Editor storey buttons' VISIBLE text
// was wrong at every width while their accessible names were right:
// desktop showed "Ground (22)", "2nd (26)", "3rd (26)" and narrow
// widths showed "F1 (22)", "F2 (26)", "F3 (26)"; the open-drawings
// tabs likewise said "Ground Plan / 2nd Floor / 3rd Floor" (desktop)
// and "Ground / 2nd" (mobile). The landing preview was already right
// ("Ground (22 cols) / First (26 cols) / Second (26 cols)").
//
// Root cause, proven from the code (section A): the Editor storey
// buttons took their visible text from shortFloorName() ('Ground',
// '2nd', '3rd') for the long span and from 'F' + (i+1) for the short
// span, while the correct word names already existed in FLOOR_NAMES
// ('Ground floor', 'First floor', 'Second floor') and were used only
// in the buttons' title / aria-label — hence accessible names right,
// visible text wrong. The two widths show different text because the
// stylesheet hides .a2s-tab-long and shows .a2s-tab-short below
// 900px (and vice versa at >=900px). The open-drawings tabs used the
// same shortFloorName in wbWsTabLabel / wbWsTabShortLabel. The fix:
// a word-form floorShortName() ('Ground', 'First', 'Second', …)
// used by both spans of the storey buttons and by both tab-label
// functions, at every width.
//
// Written FAIL-BEFORE: run against the pre-fix views-app.js it
// fails on the label items (sections B/C/D); after the fix it
// passes. Fail-before numbers are in the build log.
//
// Harness limits (stated, not claimed): the cascade resolver is a
// stand-in for a real browser's media-query layout — it proves the
// injected stylesheet resolves the right value at 390/629/1280px,
// not that a real phone renders it; the live-browser re-check
// (parent arranges) must still confirm the labels on the live site
// at desktop AND 390px. The build log says so explicitly.
//
// How to run: node test/verify-fix-round2-w6.cjs
// (run from ~/workspace/arch2struct/mvp — paths below are relative
// to this file, so it also works copied into a prefix tree.)
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
// Minimal DOM stub, enough for the real routes to render AND for the
// test to click what the routes bind: innerHTML parsing into element
// nodes (attributes, querySelector(All) for [attr="val"], .class,
// tag and comma lists), addEventListener + click() dispatch, and
// appendChild/removeChild so openA2sModal's overlay can open/close.
// No jsdom: the stub only needs what views-app.js actually calls.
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
    // Stage F: planview's pointer handling reads these (toMetres
    // needs a rect; the tap logic walks up with closest), so the
    // stub provides them like a browser does.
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
// A real browser reports a <select>'s value as its selected option;
// the stub must too, or a modal Apply would read '' for every select.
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
    // Stage G: a real browser reports a textarea's value as its
    // text content (the check dock's pre-filled checker comments);
    // the stub must too, or every pre-filled comment reads as ''.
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
  // Stage G: the wizard binds by id (#np-name, #np-storeys) — the
  // stub must match #id selectors like a browser does.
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
  // Like a browser: the style element, plus any element appended to
  // body (the persistent #a2s-print-area) — so a second print reuses
  // the same area instead of appending a duplicate.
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
  // Stage F: the workbench keyboard shortcuts bind once on
  // document, and the modal binds its own Escape key — the stub
  // records both, so tests can dispatch keydown like a browser.
  addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
  removeEventListener: function (t, fn) { var l = this._listeners[t] || []; var i = l.indexOf(fn); if (i !== -1) l.splice(i, 1); }
};

require(path.join(ROOT, 'js', 'geometry.js'));
require(path.join(ROOT, 'js', 'dxf.js'));
require(path.join(ROOT, 'js', 'engine.js'));
require(path.join(ROOT, 'js', 'analysis.js'));
require(path.join(ROOT, 'js', 'design.js'));
require(path.join(ROOT, 'js', 'data.js'));
require(path.join(ROOT, 'js', 'store.js'));
require(path.join(ROOT, 'js', 'report.js'));
require(path.join(ROOT, 'js', 'views-app.js'));
require(path.join(ROOT, 'js', 'planview.js'));
require(path.join(ROOT, 'js', 'frame3d.js'));
require(path.join(ROOT, 'js', 'views-public.js'));
// Phase H2 modules are UMD: in Node they take the module.exports
// branch, so they do not attach to the shared A2S global on their
// own — attach them here, as the browser script order does.
const A2S0 = globalThis.A2S;
A2S0.bbs = require(path.join(ROOT, 'js', 'bbs.js'));
A2S0.detailing = require(path.join(ROOT, 'js', 'detailing.js'));
// Cleanup module (UMD, same pattern): without it the wizard's
// runCleanupForFloor returns early and the DXF Generate gate blocks
// (Stage G import flow).
A2S0.cleanup = require(path.join(ROOT, 'js', 'cleanup.js'));
// Phase H3 module (UMD, same pattern as bbs/detailing above).
A2S0.lateral = require(path.join(ROOT, 'js', 'lateral.js'));
// Export writers (UMD, same pattern): without these, the export
// route's real downloads throw "writer is not loaded" in Node.
// SAF needs the .xlsx writer first.
A2S0.xlsx = require(path.join(ROOT, 'js', 'xlsx.js'));
A2S0.ifc = require(path.join(ROOT, 'js', 'ifc.js'));
A2S0.saf = require(path.join(ROOT, 'js', 'saf.js'));
A2S0.dxfexport = require(path.join(ROOT, 'js', 'dxfexport.js'));

const A2S = globalThis.A2S;
let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}
function eq(name, a, b) { check(name + ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')', a === b); }

// ---- setup: the real flagship as a user project + a second flagship copy (cross-project guard) ----
// (H8, 1 Jan 2027: the bungalow this used as the second project is
// deleted. The second project is now a flagship clone — its member
// ids C1..C74 collide with the flagship's, exactly what the guard
// tests.)
const flagship = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
flagship.id = 'p-w6-flag';
delete flagship.builtin;
const st = A2S.analysis.defaultSettings(3);
st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
st.stairUse = 'shared-stair';
st.roof = { deadBuildUp: 4.6, access: false };
flagship.analysis = { settings: st };
flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', engineerName: 'B. K. Ayomide' };
A2S.store.saveProject(flagship);

const flagCopy = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
flagCopy.id = 'p-w6-flag2';
flagCopy.name = 'Flagship copy';
delete flagCopy.builtin;
A2S.store.saveProject(flagCopy);

function fakeRoot() { return makeEl('div'); }
function renderNav(route, id) {
  const root = fakeRoot();
  const navs = [];
  const toasts = [];
  const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); }, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
}
function elText(el) {
  let t = '';
  (el.children || []).forEach(function (c) {
    if (c.nodeType === 3) t += c.textContent || '';
    else t += elText(c);
  });
  return t;
}
function dispatchP(el, type, ev) {
  ev = ev || {};
  ev.target = ev.target || el; ev.currentTarget = el;
  if (!ev.preventDefault) ev.preventDefault = function () { ev._prevented = true; };
  if (!ev.stopPropagation) ev.stopPropagation = function () { ev._stopped = true; };
  (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
  return ev;
}
function tapP(svg, target, x, y) {
  dispatchP(svg, 'pointerdown', { target: target, pointerType: 'mouse', pointerId: 41, button: 0, clientX: x, clientY: y });
  dispatchP(svg, 'pointerup', { target: target, pointerType: 'mouse', pointerId: 41, button: 0, clientX: x, clientY: y });
}
function keyP(k) {
  var ev = { key: k, target: bodyEl };
  (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn(ev); });
}
function planSvg(root) { return root.querySelector('[data-plan]'); }
function planHTML(root) { var s = planSvg(root); return s ? s.innerHTML : ''; }
// The stub leaves a parsed element's innerHTML empty, so the
// pop-up's fields are read from the root render string: the pop-up
// is the slice from its marker to the corner zoom control that
// follows it in the worksheet (the panel card lives after the
// worksheet, so it cannot leak into the slice).
function popEl(root) { return root.querySelector('[data-wb-member-pop]'); }
function popSlice(root) {
  var h = root.innerHTML || '';
  var a = h.indexOf('a2s-member-pop');
  if (a === -1) return '';
  var b = h.indexOf('a2s-plan-zoom', a);
  return b === -1 ? h.slice(a) : h.slice(a, b);
}
function popSide(root) { var p = popEl(root); return p ? p.getAttribute('data-wb-member-pop-side') : null; }
function popStyle(root) { var p = popEl(root); return p ? (p.getAttribute('style') || '') : ''; }
// The stub leaves a parsed element's innerHTML empty (text lives
// in text-node children), so the panel is read as text, not HTML.
function panelBodyHTML(root) { var b = root.querySelector('[data-wb-panel-body]'); return b ? elText(b) : ''; }
function panelOpen(root) { var p = root.querySelector('.a2s-wb-panel'); return !!p && p.className.indexOf('a2s-wb-panel-open') !== -1; }
function docPointerdown(target) {
  (globalThis.document._listeners.pointerdown || []).slice().forEach(function (fn) { fn({ target: target, preventDefault: function () {}, stopPropagation: function () {} }); });
}
// Real screen positions, read off the rendered SVG (geometric
// picking resolves a tap from its coordinates). All SVG geometry
// is in INTERNAL (flipped) render coordinates, so screen y is
// ty + iy*k — the mirror of the model mapping.
function screenP(svg, ix, iy) { var st = svg._a2sPlan || {}; return { x: (st.tx || 0) + ix * (st.k || 40), y: (st.ty || 0) + iy * (st.k || 40) }; }
function lineMidP(el) { var l = el.querySelector('line'); if (!l) return null; var x1 = parseFloat(l.getAttribute('x1')), y1 = parseFloat(l.getAttribute('y1')), x2 = parseFloat(l.getAttribute('x2')), y2 = parseFloat(l.getAttribute('y2')); if (!isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) return null; return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }; }
function beamMidP(svg, beamG) { var m = lineMidP(beamG); return m ? screenP(svg, m.x, m.y) : null; }
function colCentreP(svg, colG) { var tr = colG.getAttribute('transform') || ''; var mm = /translate\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(tr); if (!mm) return null; return screenP(svg, parseFloat(mm[1]), parseFloat(mm[2])); }
function rectCentreP(svg, el) { var x = parseFloat(el.getAttribute('x')), y = parseFloat(el.getAttribute('y')), w = parseFloat(el.getAttribute('width')), h = parseFloat(el.getAttribute('height')); if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) return null; return screenP(svg, x + w / 2, y + h / 2); }
function roomCentreP(svg, polyEl) { var pts = (polyEl.getAttribute('points') || '').trim().split(/\s+/); var xs = [], ys = []; pts.forEach(function (p) { var c = p.split(','); if (c.length === 2) { xs.push(parseFloat(c[0])); ys.push(parseFloat(c[1])); } }); if (!xs.length) return null; var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys); return screenP(svg, (x0 + x1) / 2, (y0 + y1) / 2); }
function roomAreaP(polyEl) { var pts = (polyEl.getAttribute('points') || '').trim().split(/\s+/); var xs = [], ys = []; pts.forEach(function (p) { var c = p.split(','); if (c.length === 2) { xs.push(parseFloat(c[0])); ys.push(parseFloat(c[1])); } }); if (!xs.length) return 0; return (Math.max.apply(null, xs) - Math.min.apply(null, xs)) * (Math.max.apply(null, ys) - Math.min.apply(null, ys)); }
// The pop-up anchor the production code computes for a tap at
// (ax, ay) in the stub (worksheet 800x520 — document has no
// querySelector there, so the 800x520 estimates stand).
function anchorP(ax, ay) { var W = 272, H = 300, bw = 800, bh = 520; var side = (ax + 14 + W <= bw) ? 'right' : 'left'; var left = side === 'right' ? ax + 14 : ax - 14 - W; left = Math.max(8, Math.min(bw - W - 8, left)); var top = (ay + 150 > bh) ? ay - H - 12 : ay - 28; top = Math.max(8, Math.min(Math.max(8, bh - 120), top)); return { side: side, left: Math.round(left), top: Math.round(top) }; }
function beamPointAtP(svg, pred) {
  var found = null;
  svg.querySelectorAll('[data-beam-id]').forEach(function (bg) {
    if (found) return;
    var m = lineMidP(bg);
    if (!m) return;
    var p = screenP(svg, m.x, m.y);
    if (pred(Math.round(p.x), Math.round(p.y))) found = { g: bg, x: Math.round(p.x), y: Math.round(p.y) };
  });
  return found;
}
// Cascade resolver (Stage 3 Item 4's, with one change: the LAST
// declaration of a property inside one rule wins, as in a real
// browser — so max-height:42vh;max-height:42dvh resolves to
// 42dvh, the value a dvh-capable browser applies).
function cascadeProp(css, selector, width, prop) {
  css = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  function parseRules(text, media) {
    let j = 0;
    while (j < text.length) {
      while (j < text.length && /[\s;]/.test(text[j])) j++;
      if (j >= text.length) break;
      if (text.indexOf('@media', j) === j) {
        // The condition's '(' must come BEFORE the block's
        // opening '{' — '@media print{...}' has no '(' at all,
        // and searching the whole rest of the text for one
        // finds a later calc( and swallows every rule up to
        // it (this hid the bare .a2s-member-pop rule).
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
  // The property name must not be the tail of a longer one:
  // 'width' also matches inside 'max-width' (and 'color'
  // inside 'border-color'), so the char before the name must
  // not be '-' or a word char. The capture is group 2.
  const re = new RegExp('(^|[^-\\w])' + prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^;}\\s]+)', 'g');
  rules.forEach(function (r) {
    if (r.sel !== selector) return;
    if (!applies(r.media, width)) return;
    // A /g/ regex keeps lastIndex between exec calls — reset it
    // per rule, or later rules are silently skipped.
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(r.decls)) !== null) win = m[2];
  });
  return win;
}
let styleText = '';
(headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
// The top-bar "CAD Editor" link vs the "Back to Editor" bar link:
// same data-wb-nav-editor hook, different text — pick by text.
function navEditorLink(root, want) {
  var found = null;
  root.querySelectorAll('[data-wb-nav-editor]').forEach(function (a) {
    if (found) return;
    if (elText(a).indexOf(want) !== -1) found = a;
  });
  return found;
}
function openSheets() {
  return bodyEl.children.filter(function (c) { return c.className && c.className.indexOf('a2s-sheet-overlay') !== -1; });
}


const vaSrc = fs.readFileSync(path.join(ROOT, 'js', 'views-app.js'), 'utf8');
const vpSrc = fs.readFileSync(path.join(ROOT, 'js', 'views-public.js'), 'utf8');
const va = A2S.viewsApp;

const WANT_BTN = ['Ground (22)', 'First (26)', 'Second (26)'];
const WANT_TAB_LONG = ['Ground Plan', 'First Floor', 'Second Floor'];
const WANT_TAB_SHORT = ['Ground', 'First', 'Second'];
const WANT_ARIA = ['Ground floor — 22 columns', 'First floor — 26 columns', 'Second floor — 26 columns'];

console.log('\n== A. root cause, proven from the code (not assumed) ==');
check('A1: word-form floorShortName exists with the landing words', vaSrc.indexOf("FLOOR_SHORT_NAMES = ['Ground', 'First', 'Second'") !== -1);
check('A2: storey buttons take BOTH spans from floorShortName (long + short)', vaSrc.indexOf("var longLabel = floorShortName(i) + ' (' + cols + ')';") !== -1 && vaSrc.indexOf("var shortLabel = floorShortName(i) + ' (' + cols + ')';") !== -1);
check('A3: no F1/F2/F3 compact pill left in the storey buttons', vaSrc.indexOf("'F' + (i + 1)") === -1);
check('A4: open-drawings long labels use floorShortName (not shortFloorName)', vaSrc.indexOf("floorShortName(i) + ' Floor'") !== -1 && vaSrc.indexOf("shortFloorName(i) + ' Floor'") === -1);
check('A5: open-drawings short labels use floorShortName (not shortFloorName)', vaSrc.indexOf("return i === 0 ? 'Ground' : floorShortName(i);") !== -1);
check('A6: shortFloorName survives ONLY as the J1 overlay ghost fallback', vaSrc.indexOf('floor.name || shortFloorName(fi)') !== -1 && vaSrc.indexOf("shortFloorName(i) + ' ('") === -1);
check('A7: the accessible names still come from floorName (untouched)', vaSrc.indexOf("(f.name || floorName(i)) + ' — ' + cols + ' columns'") !== -1);
check('A8: landing preview still uses its own LAND_FLOOR_SHORT (untouched)', vpSrc.indexOf("LAND_FLOOR_SHORT = ['Ground', 'First', 'Second'") !== -1);
check('A9: design-page floor tabs still use floorName (untouched)', vaSrc.indexOf("esc(f.name || floorName(i))") !== -1);

console.log('\n== B. the counts are the REAL live-model counts (22/26/26) ==');
(function () {
  var prefs = A2S.data.defaultPrefs();
  var ex = A2S.data.EXAMPLES[0];
  var perFloor = ex.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
  var cols = perFloor.map(function (r) { return r.columns.length; });
  check('B1: engine column counts per floor are 22/26/26', JSON.stringify(cols) === JSON.stringify([22, 26, 26]), JSON.stringify(cols));
  var proj = JSON.parse(JSON.stringify(ex));
  proj.id = 'p-w6-counts'; proj.prefs = A2S.data.defaultPrefs(); proj.overrides = {};
  var lays = va.computeLayouts(proj);
  check('B2: computeLayouts (what the buttons read) gives 22/26/26', JSON.stringify(lays.map(function (l) { return l.columns.length; })) === JSON.stringify([22, 26, 26]), JSON.stringify(lays.map(function (l) { return l.columns.length; })));
})();

console.log('\n== C. Editor storey buttons: visible text at 1280 / 629 / 390 px ==');
(function () {
  keyP('Escape');
  var ed = renderNav('app/project/:id/editor', 'p-w6-flag');
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
  var storeysEl = ed.root.querySelector('.a2s-ws-storeys');
  var btns = storeysEl ? storeysEl.querySelectorAll('.a2s-tab') : [];
  eq('C1: three storey buttons render', btns.length, 3);
  // The cascade, not just the markup: below 900px the short span
  // shows and the long hides; at 1280px the long shows and the
  // short hides. (629px is the live re-check's mobile width.)
  eq('C2: cascade at 390px — short label shows (inline)', cascadeProp(styleText, '.a2s-tab-short', 390, 'display'), 'inline');
  eq('C3: cascade at 390px — long label hides (none)', cascadeProp(styleText, '.a2s-tab-long', 390, 'display'), 'none');
  eq('C4: cascade at 629px — short label shows (inline)', cascadeProp(styleText, '.a2s-tab-short', 629, 'display'), 'inline');
  eq('C5: cascade at 629px — long label hides (none)', cascadeProp(styleText, '.a2s-tab-long', 629, 'display'), 'none');
  eq('C6: cascade at 1280px — short label hides (none)', cascadeProp(styleText, '.a2s-tab-short', 1280, 'display'), 'none');
  check('C7: cascade at 1280px — long label has no hide rule (visible)', cascadeProp(styleText, '.a2s-tab-long', 1280, 'display') === null);
  // Both spans carry the word-form name + the live count, so the
  // VISIBLE text is the same at every width.
  btns.forEach(function (b, i) {
    var longs = b.querySelectorAll('.a2s-tab-long');
    var shorts = b.querySelectorAll('.a2s-tab-short');
    check('C8: button ' + i + ' long span reads "' + WANT_BTN[i] + '"', longs.length === 1 && elText(longs[0]) === WANT_BTN[i], longs.length ? elText(longs[0]) : '(none)');
    check('C9: button ' + i + ' short span reads "' + WANT_BTN[i] + '"', shorts.length === 1 && elText(shorts[0]) === WANT_BTN[i], shorts.length ? elText(shorts[0]) : '(none)');
    check('C10: button ' + i + ' aria-label stays "' + WANT_ARIA[i] + '"', b.getAttribute('aria-label') === WANT_ARIA[i], b.getAttribute('aria-label'));
  });
  // The VISIBLE text at each width is the span the cascade shows.
  [390, 629, 1280].forEach(function (w) {
    var useShort = cascadeProp(styleText, '.a2s-tab-short', w, 'display') === 'inline';
    btns.forEach(function (b, i) {
      var span = b.querySelectorAll(useShort ? '.a2s-tab-short' : '.a2s-tab-long')[0];
      check('C11: visible text at ' + w + 'px, button ' + i + ' is "' + WANT_BTN[i] + '"', !!span && elText(span) === WANT_BTN[i], span ? elText(span) : '(none)');
    });
  });
  // No ordinal / F-pill text anywhere in the storey row.
  var rowHtml = storeysEl ? storeysEl.innerHTML : '';
  check('C12: no "2nd"/"3rd"/"F1"/"F2"/"F3" anywhere in the storey row', ['2nd', '3rd', 'F1 (', 'F2 (', 'F3 ('].every(function (t) { return rowHtml.indexOf(t) === -1; }), rowHtml.slice(0, 200));
  // Tapping each button still selects it and shows that floor's
  // plan (22 / 26 / 26 columns) — the fix is labels only.
  function colCount(root) { var s = planSvg(root); return s ? s.querySelectorAll('[data-col-id]').length : -1; }
  check('C13: Ground selected first, 22 plan columns', (ed.root.querySelector('[data-floor="0"]') || {}).getAttribute && ed.root.querySelector('[data-floor="0"]').getAttribute('aria-selected') === 'true' && colCount(ed.root) === 22, 'cols ' + colCount(ed.root));
  ed.root.querySelector('[data-floor="1"]').click();
  check('C14: tapping First selects it, 26 plan columns', ed.root.querySelector('[data-floor="1"]').getAttribute('aria-selected') === 'true' && ed.root.querySelector('[data-floor="0"]').getAttribute('aria-selected') !== 'true' && colCount(ed.root) === 26, 'cols ' + colCount(ed.root));
  ed.root.querySelector('[data-floor="2"]').click();
  check('C15: tapping Second selects it, 26 plan columns', ed.root.querySelector('[data-floor="2"]').getAttribute('aria-selected') === 'true' && colCount(ed.root) === 26, 'cols ' + colCount(ed.root));
})();

console.log('\n== D. open-drawings tabs: "Ground Plan / First Floor / Second Floor" at every width ==');
(function () {
  keyP('Escape');
  var ed = renderNav('app/project/:id/editor', 'p-w6-flag');
  // Open all three plan tabs by tapping the storey buttons.
  ed.root.querySelector('[data-floor="1"]').click();
  ed.root.querySelector('[data-floor="2"]').click();
  var tabs = ed.root.querySelectorAll('[data-ws-tab]');
  check('D1: three open-drawings tabs render (plan:0/1/2)', JSON.stringify(tabs.map(function (t) { return t.getAttribute('data-ws-tab'); })) === JSON.stringify(['plan:0', 'plan:1', 'plan:2']), JSON.stringify(tabs.map(function (t) { return t.getAttribute('data-ws-tab'); })));
  tabs.forEach(function (t, i) {
    var longs = t.querySelectorAll('.a2s-tab-long');
    var shorts = t.querySelectorAll('.a2s-tab-short');
    check('D2: tab ' + i + ' long label reads "' + WANT_TAB_LONG[i] + '"', longs.length === 1 && elText(longs[0]) === WANT_TAB_LONG[i], longs.length ? elText(longs[0]) : '(none)');
    check('D3: tab ' + i + ' short label reads "' + WANT_TAB_SHORT[i] + '"', shorts.length === 1 && elText(shorts[0]) === WANT_TAB_SHORT[i], shorts.length ? elText(shorts[0]) : '(none)');
    check('D4: tab ' + i + ' title is the long label', t.getAttribute('title') === WANT_TAB_LONG[i], t.getAttribute('title'));
  });
  [390, 629, 1280].forEach(function (w) {
    var useShort = cascadeProp(styleText, '.a2s-tab-short', w, 'display') === 'inline';
    var want = useShort ? WANT_TAB_SHORT : WANT_TAB_LONG;
    tabs.forEach(function (t, i) {
      var span = t.querySelectorAll(useShort ? '.a2s-tab-short' : '.a2s-tab-long')[0];
      check('D5: visible tab text at ' + w + 'px, tab ' + i + ' is "' + want[i] + '"', !!span && elText(span) === want[i], span ? elText(span) : '(none)');
    });
  });
  var tabsEl = ed.root.querySelector('.a2s-ws-tabs');
  var tabsHtml = tabsEl ? tabsEl.innerHTML : '';
  check('D6: no "2nd"/"3rd" anywhere in the open-drawings tabs', tabsHtml.indexOf('2nd') === -1 && tabsHtml.indexOf('3rd') === -1, tabsHtml.slice(0, 200));
  check('D7: the Second tab is the active one after tapping Second', (ed.root.querySelector('[data-ws-tab="plan:2"]') || {}).getAttribute && ed.root.querySelector('[data-ws-tab="plan:2"]').getAttribute('aria-selected') === 'true');
})();

console.log('\n== E. no collateral damage: tree, landing tabs, design tabs ==');
(function () {
  var ed = renderNav('app/project/:id/editor', 'p-w6-flag');
  ['Ground floor (Storey 1)', 'First floor (Storey 2)', 'Second floor (Storey 3)'].forEach(function (t) {
    check('E1: tree label still "' + t + '"', ed.html.indexOf(t) !== -1);
  });
  var land = renderNav('', null);
  var landTabs = land.root.querySelectorAll('[data-land-floor]');
  // Worker 14, M6, 1 Jan 2027 — the landing tab now carries BOTH a
  // long span ("Ground (22 cols)") and a short span ("Ground (22)");
  // the button's textContent concatenates them, so E2 reads the LONG
  // span (the visible text at desktop) instead of the whole button.
  // The asserted text is unchanged and just as strict — not weakened.
  function landTabLong(t) {
    var out = null;
    (t.children || []).forEach(function (c) {
      if ((' ' + (c.className || '') + ' ').indexOf(' a2s-land-tab-long ') !== -1) {
        var s = '';
        (c.children || []).forEach(function (n) { if (n.nodeType === 3) s += n.textContent || ''; });
        out = s.trim();
      }
    });
    return out;
  }
  check('E2: landing flagship tabs still read "Ground (22 cols) / First (26 cols) / Second (26 cols)"', JSON.stringify(landTabs.map(landTabLong)) === JSON.stringify(['Ground (22 cols)', 'First (26 cols)', 'Second (26 cols)']), JSON.stringify(landTabs.map(landTabLong)));
  check('E3: landing tabs untouched in source (LAND_FLOOR_SHORT)', vpSrc.indexOf("var nm = LAND_FLOOR_SHORT[i] || ('Floor ' + (i + 1));") !== -1);
})();

console.log('\n== F. negative control: the OLD labels differ, so these checks would have failed pre-fix ==');
(function () {
  // The pre-fix label functions, rebuilt inline from the old code:
  // shortFloorName ('Ground', '2nd', '3rd') + 'F' + (i+1) pills.
  function oldShort(i) {
    if (i === 0) return 'Ground';
    var n = i + 1, s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  var oldLong = [0, 1, 2].map(function (i) { return oldShort(i) + ' (' + [22, 26, 26][i] + ')'; });
  var oldShortLbl = [0, 1, 2].map(function (i) { return 'F' + (i + 1) + ' (' + [22, 26, 26][i] + ')'; });
  var oldTabLong = [0, 1, 2].map(function (i) { return i === 0 ? 'Ground Plan' : oldShort(i) + ' Floor'; });
  var oldTabShort = [0, 1, 2].map(function (i) { return i === 0 ? 'Ground' : oldShort(i); });
  check('F1: old long button labels differ from the new ones', JSON.stringify(oldLong) !== JSON.stringify(WANT_BTN), oldLong.join(' | '));
  check('F2: old short button labels differ from the new ones', JSON.stringify(oldShortLbl) !== JSON.stringify(WANT_BTN), oldShortLbl.join(' | '));
  check('F3: old long tab labels differ from the new ones', JSON.stringify(oldTabLong) !== JSON.stringify(WANT_TAB_LONG), oldTabLong.join(' | '));
  check('F4: old short tab labels differ from the new ones', JSON.stringify(oldTabShort) !== JSON.stringify(WANT_TAB_SHORT), oldTabShort.join(' | '));
  check('F5: the old labels contain the exact wrong strings the live check saw', oldLong[1] === '2nd (26)' && oldLong[2] === '3rd (26)' && oldShortLbl[0] === 'F1 (22)' && oldTabLong[1] === '2nd Floor');
})();

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('FIX-ROUND2-W6 TEST FAILED'); process.exit(1); }
console.log('ALL FIX-ROUND2-W6 CHECKS PASSED');
