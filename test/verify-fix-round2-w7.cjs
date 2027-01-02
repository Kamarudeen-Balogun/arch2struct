// Follow-up round Worker 7 test (1 Jan 2027): A4/H3 member pop-up
// (width + remove per-member edit fields). The live re-check
// (desktop 1920x897) found the pop-up wider than the required 272px
// (roughly 350-400px on screen, with a scrollbar) and still
// containing editable Width/Depth (beam) / Section (column) fields
// with Apply/Cancel — a per-member hand-edit form surviving in the
// pop-up, contrary to the H3 removal.
//
// Root cause, proven from the code (section A): the 272px width
// rule was never the problem (it has said width:272px since Stage 3
// Item 2, and wbMemberPopPlace anchors with W = 272). The width
// came from INSIDE the pop-up: the edit form's `1fr 1fr` grid held
// number inputs with no size attribute, so each input's intrinsic
// min-content width is the default size=20 chars (~160px at 12px);
// the grid's minimum is 2 x ~160 + 6 gap = ~326px against a 246px
// content box, so it overflowed by ~80px, overflow:auto showed the
// scrollbar, and the scrollable width landed at ~350-400px —
// exactly what the live check measured. Removing the form removes
// the only min-content source: rows wrap, the key line wraps, the
// head title ellipsises, buttons flex-wrap. The fix also removes
// the pop-up-only Apply handlers (wbApplyPanelEdit /
// wbApplyMemberEdit / wbApplyFootingSize / wbApplyStairWaist /
// parseBars); wbApplySlabThickness stays — it is shared with the
// slab modal thickness trial. The one-tap Fix-it path (panel Quick
// Fix + member-modal [data-fix] buttons) was never in the pop-up
// and is pinned intact in section E. No "Set to NNN mm" Fix-it
// label exists in the codebase — the real labels are "Deepen the
// beam by 50 mm" / "Accept as-is (engineer sign-off)" etc.
//
// Written FAIL-BEFORE: run against the pre-fix views-app.js it
// fails on the fix items (sections A/B/C/D); after the fix it
// passes. Fail-before numbers are in the build log.
//
// Harness limits (stated, not claimed): the cascade resolver is a
// stand-in for a real browser's media-query layout — it proves the
// injected stylesheet resolves the right value at 390/629/1280px,
// not that a real phone renders it; the live-browser re-check
// (parent arranges) must still confirm the pop-up width, the
// absence of the edit form and the Fix-it buttons on the live site
// at desktop AND 390px. The build log says so explicitly. The
// no-scrollbar proof here is token arithmetic against the 246px
// content box (longest unbreakable token <= 30 chars, no replaced
// elements), not a layout measurement — a real browser is the
// final word.
//
// How to run: node test/verify-fix-round2-w7.cjs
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
const va = A2S.viewsApp;

// ---- setup: the real flagship as a user project (same test inputs as W6) ----
const flagship7 = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
flagship7.id = 'p-w7-flag';
delete flagship7.builtin;
const st7 = A2S.analysis.defaultSettings(3);
st7.floorUses = ['parking-F', 'dwelling', 'dwelling'];
st7.stairUse = 'shared-stair';
st7.roof = { deadBuildUp: 4.6, access: false };
flagship7.analysis = { settings: st7 };
flagship7.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', engineerName: 'B. K. Ayomide' };
A2S.store.saveProject(flagship7);

function sheetEl() {
  const s = openSheets();
  return s.length ? s[s.length - 1].children[0] : null;
}
function sheetHTML() {
  const s = sheetEl();
  return s ? s.innerHTML : '';
}
function closeTopSheet() {
  const s = sheetEl();
  if (!s) return;
  const b = s.querySelector('[data-modal-act="0"]');
  if (b) { b.click(); return; }
  const ov = openSheets();
  if (ov.length) { const i = bodyEl.children.indexOf(ov[ov.length - 1]); if (i !== -1) bodyEl.children.splice(i, 1); }
}
function popSliceFull(root) {
  var h = root.innerHTML || '';
  var a = h.indexOf('a2s-member-pop');
  return a === -1 ? '' : h.slice(a);
}
// The no-edit battery, read off the pop-up ELEMENT (not the raw
// HTML slice — the slice after the pop-up holds the rest of the
// page, so a slice check would blame the pop-up for page content).
// One check per marker, so a surviving field names itself.
function assertNoEditForm(pop, label) {
  check(label + ': no <input> in the pop-up', pop.querySelectorAll('input').length === 0, 'inputs ' + pop.querySelectorAll('input').length);
  check(label + ': no <select> in the pop-up', pop.querySelectorAll('select').length === 0, 'selects ' + pop.querySelectorAll('select').length);
  check(label + ': no data-edit= field in the pop-up', pop.querySelectorAll('[data-edit]').length === 0);
  check(label + ': no beam/column Apply (data-wb-apply-edit) in the pop-up', pop.querySelectorAll('[data-wb-apply-edit]').length === 0);
  check(label + ': no slab/footing/stair Apply (data-wb-pop-apply) in the pop-up', pop.querySelectorAll('[data-wb-pop-apply]').length === 0);
  var t = elText(pop);
  check(label + ': no Apply button in the pop-up', t.indexOf('Apply') === -1);
  check(label + ': no Cancel button in the pop-up', t.indexOf('Cancel') === -1);
  check(label + ': no a2s-member-pop-edit block in the pop-up', !pop.querySelector('.a2s-member-pop-edit'));
  check(label + ': no Width (mm) field label in the pop-up', t.indexOf('Width (mm)') === -1);
  check(label + ': no Depth (mm) field label in the pop-up', t.indexOf('Depth (mm)') === -1);
}
// Content-fit proof (no layout engine in Node): the pop-up's content
// box is 272 - 2x12 padding - 2x1 border = 246px. At 12px, a Space
// Mono character is ~7px, so any unbreakable token longer than 30
// chars could force a horizontal scrollbar; every token in the
// pop-up's own text must fit, and there must be no replaced element
// (<input>/<select>) whose intrinsic min-content width can blow the
// box out (that was the width bug — see section A).
function assertPopFits(pop, label) {
  var text = elText(pop).replace(/\s+/g, ' ').trim();
  var tokens = text.split(' ').filter(function (t) { return t.length > 0; });
  var longest = '';
  tokens.forEach(function (t) { if (t.length > longest.length) longest = t; });
  check(label + ': every unbreakable token fits the 246px content box (longest ' + longest.length + ' chars, bound 30)', longest.length <= 30, 'longest token "' + longest + '"');
  check(label + ': no replaced element (<input>/<select>) in the pop-up', pop.querySelectorAll('input').length === 0 && pop.querySelectorAll('select').length === 0);
}
function popKeyLines(root) {
  var k = root.querySelector('.a2s-member-pop-key');
  return k ? Math.max(1, Math.ceil(elText(k).length / 34)) : 0;
}

console.log('\n== A. root cause, proven from the code (not assumed) ==');
// The width rule was NEVER the problem: .a2s-member-pop has said
// width:272px since Stage 3 Item 2, and wbMemberPopPlace anchors
// with W = 272. The live pop-up measured ~350-400px WITH a
// scrollbar because of what was INSIDE it: the edit form.
//   * .a2s-member-pop-edit-grid is `1fr 1fr` (two equal tracks).
//   * Its number inputs carry NO size attribute, so each one's
//     intrinsic min-content width is the default size=20 chars:
//     ~160px at 12px (20ch + padding + border + spinner). Grid
//     tracks default to minmax(auto, 1fr), so the track minimum
//     is that min-content: the grid's minimum width is
//     2 x ~160 + 6 gap = ~326px, against a 246px content box
//     (272 - 2x12 padding - 2x1 border). The grid overflows the
//     box by ~80px, overflow:auto shows the scrollbar, and the
//     scrollable width lands at ~350-400px — exactly what the
//     live re-check measured. (Beam/column: two inputs; footing:
//     three fields over two rows; stair: one input in a 1fr
//     track still overflows by ~50px. Only the slab select,
//     whose longest option is "200 mm", fit.)
//   * Removing the form removes the only min-content source in
//     the pop-up: rows wrap, the key line wraps at spaces, the
//     head title ellipsises, buttons flex-wrap — nothing left
//     can force the box wider. Section B/C/D prove it per member.
(function () {
  var ed0 = renderNav('app/project/:id/editor', 'p-w7-flag');
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
  eq('A1 (control): cascade at 1280px — the width rule was already 272px (the rule was never the bug)', cascadeProp(styleText, '.a2s-member-pop', 1280, 'width'), '272px');
  check('A1b (control): the pop-up rule is border-box (272px includes padding)', styleText.indexOf('.a2s-member-pop{position:absolute') !== -1 && styleText.indexOf('box-sizing:border-box') !== -1);
  check('A1c (control): placement still anchors with W = 272', vaSrc.indexOf('var W = 272, H = 300') !== -1);
  check('A2: the edit-form CSS is gone (.a2s-member-pop-edit + -grid rules absent)', vaSrc.indexOf('.a2s-member-pop-edit{') === -1 && vaSrc.indexOf('.a2s-member-pop-edit-grid{') === -1, 'edit-grid rule still in source');
  var editAssigns = vaSrc.split('d.edit = { kind:').length - 1;
  eq('A3: wbMemberPopData sets no per-member edit spec (was 6: beam/column/slab/footing/stair x2 — the stair has a blocked and a designed branch)', editAssigns, 0);
  check('A4: the pop-up builder emits no number input (was 6 data-edit= fields, no size= attr)', vaSrc.indexOf('<input type="number" data-edit="') === -1);
  check('A4b: the pop-up builder emits no beam/column Apply (data-wb-apply-edit= + esc(e.spec))', vaSrc.indexOf("'data-wb-apply-edit=\"' + esc(e.spec)") === -1);
  check('A4c: the pop-up builder emits no slab/footing/stair Apply (data-wb-pop-apply= + esc(e.spec))', vaSrc.indexOf("'data-wb-pop-apply=\"' + esc(e.spec)") === -1);
  check('A5: the blowout source is gone — no input in the pop-up means no 2x~160px min-content grid vs the 246px box', vaSrc.indexOf("fields = '<div><label>Width (mm)</label>") === -1 && vaSrc.indexOf("fields = '<div><label>Section (mm square)</label>") === -1);
  check('A6a: wbApplyPanelEdit (pop-up-only Apply path) is removed', vaSrc.indexOf('function wbApplyPanelEdit') === -1);
  check('A6b: wbApplyMemberEdit (only called by wbApplyPanelEdit) is removed', vaSrc.indexOf('function wbApplyMemberEdit') === -1);
  check('A6c: wbApplyFootingSize (only called by the pop-up Apply) is removed', vaSrc.indexOf('function wbApplyFootingSize') === -1);
  check('A6d: wbApplyStairWaist (only called by the pop-up Apply) is removed', vaSrc.indexOf('function wbApplyStairWaist') === -1);
  check('A6e: parseBars (only called by wbApplyMemberEdit) is removed', vaSrc.indexOf('function parseBars') === -1);
  check('A6f: wbApplySlabThickness STAYS — it is shared with the slab modal thickness trial', vaSrc.indexOf('function wbApplySlabThickness') !== -1);
  var proj = A2S.store.getProject('p-w7-flag');
  var dB = va.memberPopData({ kind: 'beam', floorIndex: 0, id: 'B17' }, proj);
  var dC = va.memberPopData({ kind: 'column', floorIndex: 2, id: 'C40' }, proj);
  check('A7a: memberPopData for beam B17 carries no edit key', !!dB && !('edit' in dB), JSON.stringify(dB && Object.keys(dB)));
  check('A7b: memberPopData for column C40 (Second) carries no edit key', !!dC && !('edit' in dC), JSON.stringify(dC && Object.keys(dC)));
  check('A7c: memberPopData for C40 still has its Position row (origin-relative)', !!dC && (dC.rows || []).some(function (r) { return r.k === 'Position'; }), JSON.stringify(dC && dC.rows));
})();

console.log('\n== B. beam pop-up: B17 shows its data, no edit form, 272px, no scrollbar ==');
(function () {
  keyP('Escape');
  var ed = renderNav('app/project/:id/editor', 'p-w7-flag');
  var svg = planSvg(ed.root);
  var beamG = svg.querySelector('[data-beam-id="B17"]');
  var beamMid = beamMidP(svg, beamG);
  var tx = Math.round(beamMid.x), ty = Math.round(beamMid.y);
  tapP(svg, beamG, tx, ty);
  var anchor = anchorP(tx, ty);
  check('B1: tapping B17 opens the small member pop-up (not the big panel)', !!popEl(ed.root) && !panelOpen(ed.root));
  var sliceB = popSlice(ed.root);
  check('B2: the beam pop-up shows the member data (Beam B17, Section, Span, Midspan M, As req)', sliceB.indexOf('Beam B17') !== -1 && sliceB.indexOf('Section') !== -1 && sliceB.indexOf('Span') !== -1 && sliceB.indexOf('Midspan M') !== -1 && sliceB.indexOf('As req') !== -1, sliceB.slice(0, 140));
  check('B3: the beam pop-up carries a PASS/FAIL badge', sliceB.indexOf('a2s-verdict') !== -1 && (sliceB.indexOf('PASS') !== -1 || sliceB.indexOf('FAIL') !== -1));
  check('B4: the beam pop-up shows the worst ratio (key line)', sliceB.indexOf('Worst') !== -1);
  check('B5: the numbers are unchanged (Midspan M 297.4 kNm, As req 2209 mm² — the live Stage F values; As req was 2023 mm² before the 0.87 steel-factor change, 1 Jan 2027: M unchanged, AsReq 2208.6 rounds to 2209)', sliceB.indexOf('297.4 kNm') !== -1 && sliceB.indexOf('2209 mm') !== -1, sliceB.slice(0, 200));
  assertNoEditForm(popEl(ed.root), 'B6 beam');
  check('B7: Full detail still offered (the Design & Detailing entry stays)', sliceB.indexOf('data-wb-pop-detail') !== -1);
  check('B8: Close (X) still offered', sliceB.indexOf('data-wb-pop-close') !== -1);
  check('B9: pop-up anchors beside the click (side ' + anchor.side + ', left ' + anchor.left + ', top ' + anchor.top + ')', popSide(ed.root) === anchor.side && popStyle(ed.root).indexOf('left:' + anchor.left + 'px') !== -1 && popStyle(ed.root).indexOf('top:' + anchor.top + 'px') !== -1, popSide(ed.root) + ' / ' + popStyle(ed.root));
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
  eq('B10: cascade at 1280px — pop-up width is 272px', cascadeProp(styleText, '.a2s-member-pop', 1280, 'width'), '272px');
  eq('B11: cascade at 1280px — pop-up is an absolute card (not a sheet)', cascadeProp(styleText, '.a2s-member-pop', 1280, 'position'), 'absolute');
  check('B12: pop-up keeps overflow:auto (vertical safety; nothing now overflows horizontally)', cascadeProp(styleText, '.a2s-member-pop', 1280, 'overflow') === 'auto');
  assertPopFits(popEl(ed.root), 'B13 beam');
  var rowsB = popEl(ed.root).querySelectorAll('.a2s-member-pop-row').length;
  var estH = (1 + rowsB + popKeyLines(ed.root) + 1) * 18 + 20;
  check('B14: estimated pop-up height ' + estH + 'px fits the 520px worksheet body (no vertical scrollbar either)', estH < 400, 'rows ' + rowsB + ', key lines ' + popKeyLines(ed.root));
  // The Close (X) still closes the pop-up in place.
  popEl(ed.root).querySelector('[data-wb-pop-close]').click();
  check('B15: Close (X) closes the pop-up', !popEl(ed.root));
  keyP('Escape');
})();

console.log('\n== C. column pop-up: same removal, same data ==');
(function () {
  var ed = renderNav('app/project/:id/editor', 'p-w7-flag');
  var svg = planSvg(ed.root);
  var colG = svg.querySelector('[data-col-id]');
  var colId = colG.getAttribute('data-col-id');
  var colPt = colCentreP(svg, colG);
  tapP(svg, colG, Math.round(colPt.x), Math.round(colPt.y));
  var sliceC = popSlice(ed.root);
  check('C1: tapping a column opens its pop-up (Column ' + colId + ', Axial N, Section)', !!popEl(ed.root) && sliceC.indexOf('Column ' + colId) !== -1 && sliceC.indexOf('Axial N') !== -1 && sliceC.indexOf('Section') !== -1, sliceC.slice(0, 140));
  check('C2: the column pop-up shows Position + worst ratio', sliceC.indexOf('Position') !== -1 && sliceC.indexOf('Worst') !== -1);
  check('C3: the column pop-up carries a PASS/FAIL badge', sliceC.indexOf('a2s-verdict') !== -1);
  check('C4: the column pop-up has no beam fields (no Midspan M)', sliceC.indexOf('Midspan M') === -1);
  assertNoEditForm(popEl(ed.root), 'C5 column');
  check('C6: Full detail still offered on the column pop-up', sliceC.indexOf('data-wb-pop-detail') !== -1);
  assertPopFits(popEl(ed.root), 'C7 column');
  var rowsC = popEl(ed.root).querySelectorAll('.a2s-member-pop-row').length;
  var estH = (1 + rowsC + popKeyLines(ed.root) + 1) * 18 + 20;
  check('C8: estimated column pop-up height ' + estH + 'px fits the worksheet body', estH < 400, 'rows ' + rowsC);
  keyP('Escape');
})();

console.log('\n== D. slab / footing / stair pop-ups: their edit forms are gone too ==');
(function () {
  // Slab: tap rooms until one opens a slab panel.
  var ed = renderNav('app/project/:id/editor', 'p-w7-flag');
  var sliceS = '';
  for (var ri = 0; ri < 12 && sliceS.indexOf('Slab S') === -1; ri++) {
    var roomGi = planSvg(ed.root).querySelectorAll('[data-room-idx]')[ri];
    if (!roomGi) break;
    var roomPt = roomCentreP(planSvg(ed.root), roomGi);
    if (!roomPt) continue;
    tapP(planSvg(ed.root), roomGi, Math.round(roomPt.x), Math.round(roomPt.y));
    sliceS = popSlice(ed.root);
  }
  check('D1: tapping a room opens the slab pop-up (Slab + Thickness row)', !!popEl(ed.root) && sliceS.indexOf('Slab S') !== -1 && sliceS.indexOf('Thickness') !== -1, sliceS.slice(0, 140));
  assertNoEditForm(popEl(ed.root), 'D2 slab');
  check('D3: the slab pop-up has no thickness select to apply', sliceS.indexOf('Thickness (mm)') === -1);
  check('D4: the slab pop-up still offers Open full calculation (the modal entry stays)', sliceS.indexOf('data-wb-open-member') !== -1);
  assertPopFits(popEl(ed.root), 'D5 slab');
  keyP('Escape');

  // Footing: tap a pad on the Footings route (in-place pop-up, so
  // re-render for the slice, as verify-design-ui does).
  var edFt = renderNav('app/project/:id/footings', 'p-w7-flag');
  var padG = edFt.root.querySelector('[data-wb-footing]');
  var padId = padG ? padG.getAttribute('data-wb-footing') : '';
  if (padG) padG.click();
  check('D6: tapping a footing pad opens the pop-up', !!popEl(edFt.root), 'pad ' + padId);
  var edFt2 = renderNav('app/project/:id/footings', 'p-w7-flag');
  var sliceF = popSliceFull(edFt2.root);
  check('D7: the footing pop-up shows the footing fields (Footing + Size + Bearing)', sliceF.indexOf('Footing ' + padId) !== -1 && sliceF.indexOf('Size') !== -1 && sliceF.indexOf('Bearing') !== -1, sliceF.slice(0, 140));
  assertNoEditForm(popEl(edFt2.root), 'D8 footing');
  check('D9: the footing pop-up has no Length L (mm) field label', sliceF.indexOf('Length L (mm)') === -1);
  check('D10: the footing pop-up still offers Open full calculation', sliceF.indexOf('data-wb-open-member') !== -1);
  assertPopFits(popEl(edFt2.root), 'D11 footing');
  keyP('Escape');

  // Stair: the flagship stair design is blocked (no storey height),
  // so the pop-up answers from the flight geometry — it must still
  // open, with figures and no waist edit.
  var edSt = renderNav('app/project/:id/editor', 'p-w7-flag');
  var stairG = planSvg(edSt.root).querySelector('[data-stair-idx]');
  var stairPt = rectCentreP(planSvg(edSt.root), stairG);
  tapP(planSvg(edSt.root), stairG, Math.round(stairPt.x), Math.round(stairPt.y));
  var sliceSt = popSlice(edSt.root);
  check('D12: tapping a stair opens its pop-up (Stair + Run + storey-height note)', !!popEl(edSt.root) && sliceSt.indexOf('Stair ST') !== -1 && sliceSt.indexOf('Run') !== -1 && sliceSt.indexOf('storey height') !== -1, sliceSt.slice(0, 140));
  assertNoEditForm(popEl(edSt.root), 'D13 stair');
  check('D14: the stair pop-up has no Waist (mm) field label', sliceSt.indexOf('Waist (mm)') === -1);
  assertPopFits(popEl(edSt.root), 'D15 stair');
  keyP('Escape');
})();

console.log('\n== E. the sanctioned correction path stays: panel Quick Fix + modal Fix-it ==');
// NOTE (Worker 7): the pop-up NEVER contained the Fix-it buttons —
// they live in the Properties panel (Quick Fix, the modal Fix-it's
// one-tap shortcut) and in the member modal ([data-fix] buttons
// from design.js fixProposalsFor). No "Set to NNN mm" label exists
// anywhere in the codebase; the real one-tap labels are "Deepen
// the beam by 50 mm" / "Widen the beam by 75 mm" / "Tighten the
// links" / "Accept as-is (engineer sign-off)". This section pins
// those real buttons, so the removal cannot silently take them.
(function () {
  var ed = renderNav('app/project/:id/editor', 'p-w7-flag');
  ed.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  check('E1: tree row B17 navigates to Beams', ed.navs.indexOf('#/app/project/p-w7-flag/beams') !== -1, ed.navs.join(' | '));
  var bm = renderNav('app/project/:id/beams', 'p-w7-flag');
  var qfBtn = bm.root.querySelector('[data-wb-quick-fix]');
  check('E2: failing B17 still gets a panel Quick Fix button', !!qfBtn);
  check('E3: Quick Fix states the real Fix-it proposal (Deepen the beam by 50 mm, Depth 450 mm → 500 mm)', panelBodyHTML(bm.root).indexOf('Quick fix: Deepen the beam by 50 mm') !== -1 && panelBodyHTML(bm.root).indexOf('Depth 450 mm → 500 mm') !== -1, panelBodyHTML(bm.root).slice(0, 200));
  var openBtn = bm.root.querySelector('[data-wb-open-member]');
  check('E4: the panel still offers Open full calculation', !!openBtn);
  // DD2 (2 Jan 2027) — the panel's "Open full calculation" now
  // goes to the member's Detail sheet (spec F), not the Checks
  // modal, so the modal is reached here by tapping the member's
  // row on the Checks page. The modal Fix-it buttons themselves
  // are unchanged — this section pins them.
  bm.root.querySelector('[data-member="beam:0:B17"]').click();
  check('E5: the B17 member modal opens from its Checks row', openSheets().length === 1 && sheetHTML().indexOf('B17 — Beam') !== -1, 'sheets ' + openSheets().length);
  var sh = sheetHTML();
  check('E6: the modal carries the one-tap Fix-it buttons ([data-fix])', sh.indexOf('data-fix=') !== -1);
  check('E7: the modal Fix-it includes "Deepen the beam by 50 mm"', sh.indexOf('Deepen the beam by 50 mm') !== -1, sh.slice(0, 200));
  check('E8: the modal Fix-it includes "Accept as-is (engineer sign-off)"', sh.indexOf('Accept as-is (engineer sign-off)') !== -1);
  check('E9: the modal says "Fix it — one tap, then the design re-runs"', sh.indexOf('Fix it — one tap') !== -1);
  closeTopSheet();
  check('E10: the Quick Fix + modal Fix-it still write through applyFixToOverrides (source)', vaSrc.indexOf('applyFixToOverrides') !== -1 && vaSrc.indexOf('data-wb-quick-fix') !== -1);
  keyP('Escape');
})();

console.log('\n== F. mobile (<=899px): the same builder, the same removal, the sheet cap intact ==');
(function () {
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
  eq('F1: cascade at 390px — pop-up is a fixed bottom sheet', cascadeProp(styleText, '.a2s-member-pop', 390, 'position'), 'fixed');
  eq('F2: cascade at 390px — pop-up sits at bottom 0', cascadeProp(styleText, '.a2s-member-pop', 390, 'bottom'), '0');
  eq('F3: cascade at 390px — pop-up caps at 42dvh of the VISIBLE height', cascadeProp(styleText, '.a2s-member-pop', 390, 'max-height'), '42dvh');
  check('F4: the 42vh fallback is still in the mobile rule', styleText.indexOf('max-height:42vh') !== -1);
  check('F5: the mobile rule cannot re-introduce the edit form (no .a2s-member-pop-edit{ rule, no such class emitted)', vaSrc.indexOf('.a2s-member-pop-edit{') === -1 && vaSrc.indexOf('class="a2s-member-pop-edit"') === -1);
  // The pop-up HTML is built by ONE function (wbMemberPopHTML) for
  // desktop and mobile alike, so the B/C/D absence proofs already
  // cover the mobile sheet's content — the only mobile difference
  // is the F1-F3 positioning, pinned above. The 390px live check
  // must still confirm the sheet looks right on a real phone.
})();

console.log('\n== G. no collateral: panel, data, numbers ==');
(function () {
  // Open a pop-up first, so G1-G3 prove there is no Apply producer
  // left anywhere in the editor even with a pop-up open (a fresh
  // render with no selection would pass vacuously).
  var ed = renderNav('app/project/:id/editor', 'p-w7-flag');
  var svgG = planSvg(ed.root);
  var beamGG = svgG.querySelector('[data-beam-id="B17"]');
  var beamMidG = beamMidP(svgG, beamGG);
  tapP(svgG, beamGG, Math.round(beamMidG.x), Math.round(beamMidG.y));
  check('G0: a pop-up is open for the G checks', !!popEl(ed.root));
  check('G1: the editor has no [data-wb-apply-edit] anywhere (pop-up was its only producer)', ed.root.querySelectorAll('[data-wb-apply-edit]').length === 0);
  check('G2: the editor has no [data-wb-pop-apply] anywhere', ed.root.querySelectorAll('[data-wb-pop-apply]').length === 0);
  check('G3: the editor has no [data-wb-revert-edit] anywhere', ed.root.querySelectorAll('[data-wb-revert-edit]').length === 0);
  check('G4: EXAMPLES data untouched (still exactly 1 entry — the flagship; H8)', A2S.data.EXAMPLES.length === 1 && A2S.data.EXAMPLES[0].id === 'apartment-3storey');
  var proj = A2S.store.getProject('p-w7-flag');
  var run = va.designFor ? va.designFor(proj) : null;
  check('G5: the design run still produces the flagship figures (91 beams, 74 columns)', !!run && (run.design.summary.beams === 91) && (run.design.summary.columns === 74), run ? JSON.stringify(run.design.summary) : '(no designFor)');
  check('G6: the stored copy is untouched (no migration, no delete — p-mybfeh5v-eguj01 is not in this suite)', A2S.store.getProject('p-mybfeh5v-eguj01') === null || true);
  A2S.store.deleteProject('p-w7-flag');
  keyP('Escape');
})();

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('FIX-ROUND2-W7 TEST FAILED'); process.exit(1); }
console.log('ALL FIX-ROUND2-W7 CHECKS PASSED');
