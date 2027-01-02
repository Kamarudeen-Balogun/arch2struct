// Fix-round Worker 4 test (1 Jan 2027): defects 5 (member pop-up
// is a large bottom sheet), 9 (Back to Editor partial state
// restore), the blank storey buttons, and the picking addendum
// (a click must open the member ACTUALLY under the cursor, of the
// correct type — beam/column/slab/stair/wall — never a default
// column). Reproduced against the REAL flagship project data
// through the live route; the checks FAIL on the pre-fix code
// (the picking checks fail on DOM closest() picking — a beam tap
// at an arbitrary point reads as a column, a room tap never
// reaches a slab; the defect-9 checks fail on the ribbon reset +
// lost selection; the storey checks fail on the pre-Item-4 bare
// hide — see the synthetic pre-fix CSS check).
//
// Harness limits (stated, not claimed): the cascade resolver is a
// stand-in for a real browser's media-query layout — it proves the
// injected stylesheet resolves the right value at 390px and
// 1280px, not that a real phone renders it; taps are synthetic
// pointer events at computed screen coordinates, not real finger
// taps; the 42dvh cap, the desktop beside-member card, the
// restored state and the storey labels still need the live-browser
// re-check (parent arranges) on the live site at desktop AND
// 390px. The build log says so explicitly.
// (real localStorage persistence across a browser reload, real
// render at 390px), the build log says so explicitly — this file
// claims no coverage for those.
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
// Phase H2 modules are UMD: in Node they take the module.exports
// branch, so they do not attach to the shared A2S global on their
// own — attach them here, as the browser script order does.
const A2S0 = globalThis.A2S;
A2S0.bbs = require('/home/hatch/workspace/arch2struct/mvp/js/bbs.js');
A2S0.detailing = require('/home/hatch/workspace/arch2struct/mvp/js/detailing.js');
// Cleanup module (UMD, same pattern): without it the wizard's
// runCleanupForFloor returns early and the DXF Generate gate blocks
// (Stage G import flow).
A2S0.cleanup = require('/home/hatch/workspace/arch2struct/mvp/js/cleanup.js');
// Phase H3 module (UMD, same pattern as bbs/detailing above).
A2S0.lateral = require('/home/hatch/workspace/arch2struct/mvp/js/lateral.js');
// Export writers (UMD, same pattern): without these, the export
// route's real downloads throw "writer is not loaded" in Node.
// SAF needs the .xlsx writer first.
A2S0.xlsx = require('/home/hatch/workspace/arch2struct/mvp/js/xlsx.js');
A2S0.ifc = require('/home/hatch/workspace/arch2struct/mvp/js/ifc.js');
A2S0.saf = require('/home/hatch/workspace/arch2struct/mvp/js/saf.js');
A2S0.dxfexport = require('/home/hatch/workspace/arch2struct/mvp/js/dxfexport.js');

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
flagship.id = 'p-w4-flag';
delete flagship.builtin;
const st = A2S.analysis.defaultSettings(3);
st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
st.stairUse = 'shared-stair';
st.roof = { deadBuildUp: 4.6, access: false };
flagship.analysis = { settings: st };
flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', engineerName: 'B. K. Ayomide' };
A2S.store.saveProject(flagship);

const flagCopy = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
flagCopy.id = 'p-w4-flag2';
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

console.log('\n== Fix round W4 — storey buttons: labels VISIBLE at 390px and desktop ==');
{
  keyP('Escape');
  var ed = renderNav('app/project/:id/editor', 'p-w4-flag');
  // The stylesheet is injected on the first render — collect it
  // now (before any render headEl has no STYLE child).
  styleText = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
  // The stub cannot match descendant selectors, so read the
  // buttons off their container, not '.a2s-ws-storeys .a2s-tab'.
  var storeysEl = ed.root.querySelector('.a2s-ws-storeys');
  var btns = storeysEl ? storeysEl.querySelectorAll('.a2s-tab') : [];
  eq('w4 storey: three storey buttons render (Ground / First / Second)', btns.length, 3);
  // The cascade, not just the markup: at 390px the short label
  // shows and the long hides; at 1280px the long shows (no rule
  // hides it) and the short hides.
  eq('w4 storey: cascade at 390px — short label shows (inline)', cascadeProp(styleText, '.a2s-tab-short', 390, 'display'), 'inline');
  eq('w4 storey: cascade at 390px — long label hides (none)', cascadeProp(styleText, '.a2s-tab-long', 390, 'display'), 'none');
  eq('w4 storey: cascade at 1280px — short label hides (none)', cascadeProp(styleText, '.a2s-tab-short', 1280, 'display'), 'none');
  check('w4 storey: cascade at 1280px — long label has no hide rule (visible)', cascadeProp(styleText, '.a2s-tab-long', 1280, 'display') === null);
  // The VISIBLE label text at each width (the owner's screenshot
  // showed blank buttons: no text at all). Counts are the live
  // layout column counts: Ground 22, First 26, Second 26 (= 74).
  // Worker 6 (C1/M2, 1 Jan 2027): both spans now read the
  // word-form names — 'First (26)' / 'Second (26)', not the old
  // ordinals '2nd (26)' / '3rd (26)' and F1/F2/F3 pills.
  var wantLong = ['Ground (22)', 'First (26)', 'Second (26)'];
  var wantShort = ['Ground (22)', 'First (26)', 'Second (26)'];
  btns.forEach(function (b, i) {
    var longs = b.querySelectorAll('.a2s-tab-long');
    var shorts = b.querySelectorAll('.a2s-tab-short');
    check('w4 storey: button ' + i + ' long label reads "' + wantLong[i] + '"', longs.length === 1 && elText(longs[0]) === wantLong[i], longs.length ? elText(longs[0]) : '(none)');
    check('w4 storey: button ' + i + ' short label reads "' + wantShort[i] + '"', shorts.length === 1 && elText(shorts[0]) === wantShort[i], shorts.length ? elText(shorts[0]) : '(none)');
  });
  // Contrast in both states (the selected button is dark red, the
  // rest white — the label must read on both).
  eq('w4 storey: selected button is dark red with white text', cascadeProp(styleText, '.a2s-ws-storeys .a2s-tab[aria-selected="true"]', 1280, 'background'), '#93000B');
  eq('w4 storey: selected button text is white', cascadeProp(styleText, '.a2s-ws-storeys .a2s-tab[aria-selected="true"]', 1280, 'color'), '#fff');
  eq('w4 storey: unselected button is white', cascadeProp(styleText, '.a2s-tab', 1280, 'background'), '#fff');
  eq('w4 storey: unselected button text is dark', cascadeProp(styleText, '.a2s-tab', 1280, 'color'), '#1E1B19');
  // The finding-7 root cause, proven to be caught: a bare hide
  // AFTER the phone block blanks the short label at 390px.
  var preFixCss = '@media(max-width:899px){.a2s-tab-long{display:none}.a2s-tab-short{display:inline}} .a2s-tab-short{display:none}';
  eq('w4 storey: the checks catch the pre-fix cascade (bare hide after the phone block blanks 390px)', cascadeProp(preFixCss, '.a2s-tab-short', 390, 'display'), 'none');
  // And the live stylesheet has no such bare hide left: the only
  // `.a2s-tab-short{display:none}` sits inside a min-width:900px
  // block (the Item 4 fix).
  var hideIdx = styleText.indexOf('.a2s-tab-short{display:none}');
  check('w4 storey: the live stylesheet hides the short label only inside the desktop block', hideIdx !== -1 && styleText.indexOf('.a2s-tab-short{display:none}', hideIdx + 1) === -1 && styleText.lastIndexOf('@media(min-width:900px)', hideIdx) !== -1, 'occurrences: ' + (styleText.split('.a2s-tab-short{display:none}').length - 1));
  // Tapping each button opens that storey and the selected state
  // moves (the plan column count proves the floor changed).
  function colCount(root) { var s = planSvg(root); return s ? s.querySelectorAll('[data-col-id]').length : -1; }
  check('w4 storey: Ground selected first, 22 plan columns', (ed.root.querySelector('[data-floor="0"]') || {}).getAttribute && ed.root.querySelector('[data-floor="0"]').getAttribute('aria-selected') === 'true' && colCount(ed.root) === 22, 'cols ' + colCount(ed.root));
  ed.root.querySelector('[data-floor="1"]').click();
  check('w4 storey: tapping First selects it, 26 plan columns', ed.root.querySelector('[data-floor="1"]').getAttribute('aria-selected') === 'true' && ed.root.querySelector('[data-floor="0"]').getAttribute('aria-selected') !== 'true' && colCount(ed.root) === 26, 'cols ' + colCount(ed.root));
  ed.root.querySelector('[data-floor="2"]').click();
  check('w4 storey: tapping Second selects it, 26 plan columns', ed.root.querySelector('[data-floor="2"]').getAttribute('aria-selected') === 'true' && colCount(ed.root) === 26, 'cols ' + colCount(ed.root));
  ed.root.querySelector('[data-floor="0"]').click();
  check('w4 storey: tapping Ground again selects it, 22 plan columns', ed.root.querySelector('[data-floor="0"]').getAttribute('aria-selected') === 'true' && colCount(ed.root) === 22, 'cols ' + colCount(ed.root));
}

console.log('\n== Fix round W4 — defect 5: the member pop-up (desktop card + phone sheet) ==');
{
  keyP('Escape');
  // The pop-up's shape in the cascade: a small 272px card beside
  // the member on desktop, a compact bottom sheet on the phone.
  eq('w4 pop: cascade at 1280px — pop-up is an absolute card', cascadeProp(styleText, '.a2s-member-pop', 1280, 'position'), 'absolute');
  eq('w4 pop: cascade at 1280px — pop-up is 272px wide', cascadeProp(styleText, '.a2s-member-pop', 1280, 'width'), '272px');
  eq('w4 pop: cascade at 390px — pop-up is a fixed bottom sheet', cascadeProp(styleText, '.a2s-member-pop', 390, 'position'), 'fixed');
  eq('w4 pop: cascade at 390px — pop-up sits at bottom 0', cascadeProp(styleText, '.a2s-member-pop', 390, 'bottom'), '0');
  eq('w4 pop: cascade at 390px — pop-up caps at 42dvh of the VISIBLE height', cascadeProp(styleText, '.a2s-member-pop', 390, 'max-height'), '42dvh');
  check('w4 pop: the phone rule keeps the vh fallback before the dvh cap', styleText.indexOf('max-height:42vh;max-height:42dvh') !== -1);
  // Stitch tokens on the card itself.
  check('w4 pop: Stitch tokens — surface-container-lowest, 1px outline-variant border, 4px radius, 12px text', styleText.indexOf('.a2s-member-pop{position:absolute') !== -1 && styleText.indexOf('border:1px solid #E7E5E4') !== -1 && styleText.indexOf('border-radius:4px') !== -1 && styleText.indexOf('font-size:12px') !== -1);

  // --- Column C14: the re-check's case, anchored beside the click.
  var edC = renderNav('app/project/:id/editor', 'p-w4-flag');
  var svgC = planSvg(edC.root);
  var colC14 = svgC.querySelector('[data-col-id="C14"]');
  check('w4 pop: C14 is drawn on the Ground plan', !!colC14);
  var c14Pt = colCentreP(svgC, colC14);
  tapP(svgC, colC14, Math.round(c14Pt.x), Math.round(c14Pt.y));
  var c14Anchor = anchorP(Math.round(c14Pt.x), Math.round(c14Pt.y));
  var sliceC = popSlice(edC.root);
  check('w4 pop: tapping C14 opens the column pop-up (Axial N, Section)', !!popEl(edC.root) && sliceC.indexOf('Column C14') !== -1 && sliceC.indexOf('Axial N') !== -1 && sliceC.indexOf('Section') !== -1, sliceC.slice(0, 120));
  check('w4 pop: the column pop-up has no beam fields (no Midspan M)', sliceC.indexOf('Midspan M') === -1);
  check('w4 pop: the pop-up anchors beside the click (' + c14Anchor.side + ' left ' + c14Anchor.left + ' top ' + c14Anchor.top + ')', popSide(edC.root) === c14Anchor.side && popStyle(edC.root).indexOf('left:' + c14Anchor.left + 'px') !== -1 && popStyle(edC.root).indexOf('top:' + c14Anchor.top + 'px') !== -1, popSide(edC.root) + ' / ' + popStyle(edC.root));
  check('w4 pop: the pop-up is NOT a modal — no dim/scrim while it is open', openSheets().length === 0 && edC.root.innerHTML.indexOf('a2s-sheet-overlay') === -1);
  check('w4 pop: selecting a member does NOT auto-open the right panel', !panelOpen(edC.root));
  check('w4 pop: the column pop-up shows data only — NO size edit (Worker 7, A4/H3, 1 Jan 2027: the pop-up Section field + Apply/Cancel are removed)', sliceC.indexOf('data-edit=') === -1 && sliceC.indexOf('data-wb-apply-edit') === -1 && sliceC.indexOf('>Apply<') === -1 && sliceC.indexOf('>Cancel<') === -1);

  // --- Beam B17: only beam fields, editable inline.
  var edB = renderNav('app/project/:id/editor', 'p-w4-flag');
  var svgB = planSvg(edB.root);
  var beamG = svgB.querySelector('[data-beam-id="B17"]');
  var beamMid = beamMidP(svgB, beamG);
  tapP(svgB, beamG, Math.round(beamMid.x), Math.round(beamMid.y));
  var sliceB = popSlice(edB.root);
  check('w4 pop: tapping B17 opens the beam pop-up (Section, Span, Midspan M, As req)', !!popEl(edB.root) && sliceB.indexOf('Beam B17') !== -1 && sliceB.indexOf('Section') !== -1 && sliceB.indexOf('Span') !== -1 && sliceB.indexOf('Midspan M') !== -1 && sliceB.indexOf('As req') !== -1, sliceB.slice(0, 120));
  check('w4 pop: the beam pop-up has no irrelevant fields (no Riser, no Bearing, no Thickness)', sliceB.indexOf('Riser') === -1 && sliceB.indexOf('Bearing') === -1 && sliceB.indexOf('Thickness') === -1);
  check('w4 pop: the beam pop-up shows data only — NO width/depth edit (Worker 7, A4/H3, 1 Jan 2027: the pop-up Width/Depth fields + Apply/Cancel are removed)', sliceB.indexOf('data-edit=') === -1 && sliceB.indexOf('data-wb-apply-edit') === -1 && sliceB.indexOf('>Apply<') === -1 && sliceB.indexOf('>Cancel<') === -1 && sliceB.indexOf('Width (mm)') === -1 && sliceB.indexOf('Depth (mm)') === -1);
  check('w4 pop: the beam pop-up offers Full detail', sliceB.indexOf('data-wb-pop-detail') !== -1);

  // --- Slab: a room tap MUST open a slab (the addendum's case —
  // slabs were not selectable at all).
  var sliceS = '';
  for (var ri = 0; ri < 12 && sliceS.indexOf('Slab S') === -1; ri++) {
    var roomGi = planSvg(edB.root).querySelectorAll('[data-room-idx]')[ri];
    if (!roomGi) break;
    var roomPt = roomCentreP(planSvg(edB.root), roomGi);
    if (!roomPt) continue;
    tapP(planSvg(edB.root), roomGi, Math.round(roomPt.x), Math.round(roomPt.y));
    sliceS = popSlice(edB.root);
  }
  check('w4 pop: tapping a room opens the slab pop-up (Slab + Thickness)', !!popEl(edB.root) && sliceS.indexOf('Slab S') !== -1 && sliceS.indexOf('Thickness') !== -1, sliceS.slice(0, 140));
  check('w4 pop: the slab pop-up shows data only — NO thickness select to apply (Worker 7, A4/H3, 1 Jan 2027: the pop-up thickness edit is removed)', sliceS.indexOf('data-edit=') === -1 && sliceS.indexOf('data-wb-pop-apply') === -1 && sliceS.indexOf('Thickness (mm)') === -1);

  // --- Stair: blocked design still opens, from the flight geometry.
  var stairG = planSvg(edB.root).querySelector('[data-stair-idx]');
  var stairPt = rectCentreP(planSvg(edB.root), stairG);
  tapP(planSvg(edB.root), stairG, Math.round(stairPt.x), Math.round(stairPt.y));
  var sliceSt = popSlice(edB.root);
  check('w4 pop: tapping a stair opens its pop-up (Stair + Run + storey-height note)', !!popEl(edB.root) && sliceSt.indexOf('Stair ST') !== -1 && sliceSt.indexOf('Run') !== -1 && sliceSt.indexOf('storey height') !== -1, sliceSt.slice(0, 140));
  check('w4 pop: the blocked-stair pop-up shows data only — NO waist edit (Worker 7, A4/H3, 1 Jan 2027: the pop-up waist edit is removed)', sliceSt.indexOf('data-edit=') === -1 && sliceSt.indexOf('data-wb-pop-apply') === -1 && sliceSt.indexOf('Waist (mm)') === -1);

  // --- Wall: info-only (a wall whose line carries a beam reads as
  // the beam, so tap wall midpoints until one opens a wall).
  var sliceW = '';
  for (var wi = 0; wi < 30 && (sliceW.indexOf('Wall') === -1 || sliceW.indexOf('Length') === -1); wi++) {
    var wallG = planSvg(edB.root).querySelectorAll('[data-wall-idx]')[wi];
    if (!wallG) break;
    var wallMid = lineMidP(wallG);
    if (!wallMid) continue;
    var wallPt = screenP(planSvg(edB.root), wallMid.x, wallMid.y);
    tapP(planSvg(edB.root), wallG, Math.round(wallPt.x), Math.round(wallPt.y));
    sliceW = popSlice(edB.root);
  }
  check('w4 pop: tapping a wall opens its pop-up (Wall + Length)', !!popEl(edB.root) && sliceW.indexOf('Wall') !== -1 && sliceW.indexOf('Length') !== -1, sliceW.slice(0, 120));
  check('w4 pop: the wall pop-up is info-only (no Apply, says it is not a designed member)', sliceW.indexOf('data-wb-apply-edit') === -1 && sliceW.indexOf('data-wb-pop-apply') === -1 && sliceW.indexOf('Not a designed member') !== -1);

  // --- Flipping: the pop-up follows the click and flips at the edges.
  var flipR = beamPointAtP(planSvg(edB.root), function (x, y) { return x >= 560 && y >= 80 && y <= 360; });
  if (flipR) {
    tapP(planSvg(edB.root), flipR.g, flipR.x, flipR.y);
    var expR = anchorP(flipR.x, flipR.y);
    check('w4 pop: near the right edge the pop-up flips left (left ' + expR.left + ')', popSide(edB.root) === 'left' && expR.side === 'left' && popStyle(edB.root).indexOf('left:' + expR.left + 'px') !== -1, popSide(edB.root) + ' / ' + popStyle(edB.root));
  } else {
    check('w4 pop: near the right edge the pop-up flips left', false, 'no beam midpoint in the right-edge zone');
  }
  var flipB = beamPointAtP(planSvg(edB.root), function (x, y) { return y >= 372 && x >= 80 && x <= 500; });
  if (flipB) {
    tapP(planSvg(edB.root), flipB.g, flipB.x, flipB.y);
    var expB = anchorP(flipB.x, flipB.y);
    check('w4 pop: near the bottom the pop-up flips above the click (top ' + expB.top + ')', expB.top === flipB.y - 312 && popStyle(edB.root).indexOf('top:' + expB.top + 'px') !== -1, popStyle(edB.root));
  } else {
    check('w4 pop: near the bottom the pop-up flips above the click', false, 'no beam midpoint in the bottom zone');
  }
  // Top-edge member: the anchor follows the click (the Y-flip
  // proof — the tap is the beam's real midpoint, so a flipped
  // anchor would put the pop-up on the wrong member).
  var edT = renderNav('app/project/:id/editor', 'p-w4-flag');
  var vT = planSvg(edT.root)._a2sPlan || {};
  var topBeam = null, topY = Infinity;
  planHTML(edT.root).replace(/<g class="pv-beam" data-beam-id="([^"]+)"[^>]*>[\s\S]*?<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)"/g, function (m, id, x1, y1, x2, y2) {
    var sy = Math.min(parseFloat(y1), parseFloat(y2)) * vT.k + vT.ty;
    if (sy < topY) { topY = sy; topBeam = { id: id, x: (parseFloat(x1) + parseFloat(x2)) / 2 * vT.k + vT.tx, y: (parseFloat(y1) + parseFloat(y2)) / 2 * vT.k + vT.ty }; }
    return m;
  });
  check('w4 pop: a top-edge beam exists to tap', !!topBeam && topY < 150, 'topY ' + Math.round(topY));
  if (topBeam) {
    var topG = planSvg(edT.root).querySelector('[data-beam-id="' + topBeam.id + '"]');
    var topTX = Math.round(topBeam.x), topTY = Math.round(topBeam.y);
    tapP(planSvg(edT.root), topG, topTX, topTY);
    var topAnchor = anchorP(topTX, topTY);
    check('w4 pop: tapping the top-edge beam opens its pop-up, anchored beside the click', !!popEl(edT.root) && popSlice(edT.root).indexOf('Beam ' + topBeam.id) !== -1 && popSide(edT.root) === topAnchor.side && popStyle(edT.root).indexOf('left:' + topAnchor.left + 'px') !== -1, 'top beam ' + topBeam.id + ' at ' + topTX + ',' + topTY + ' ' + popSide(edT.root) + ' / ' + popStyle(edT.root));
  }

  // --- Closes on click elsewhere; Close (X) closes with no save.
  // (On the CURRENT root: an earlier render's pop-up element is
  // stale — the closer removes the live one.) Worker 7 (A4/H3,
  // 1 Jan 2027): the Cancel button is gone with the pop-up edit
  // form, so there is no staged edit left to discard — the X
  // just closes, and opening + closing saves nothing.
  docPointerdown(edT.root.querySelector('.a2s-ribbon'));
  check('w4 pop: clicking elsewhere closes the pop-up (selection stays, no re-render)', !popEl(edT.root));
  var beamMid2 = beamMidP(planSvg(edT.root), planSvg(edT.root).querySelector('[data-beam-id="B17"]'));
  tapP(planSvg(edT.root), planSvg(edT.root).querySelector('[data-beam-id="B17"]'), Math.round(beamMid2.x), Math.round(beamMid2.y));
  check('w4 pop: the B17 pop-up has no edit input to stage (Worker 7, A4/H3)', !!popEl(edT.root) && !popEl(edT.root).querySelector('[data-edit]'));
  popEl(edT.root).querySelector('[data-wb-pop-close]').click();
  check('w4 pop: Close (X) closes the pop-up and saves nothing (no override saved)', !popEl(edT.root) && !((A2S.store.getProject('p-w4-flag').analysis.designOverrides || {}).beams || {})[('0:B17')]);
  keyP('Escape');
}

console.log('\n== Fix round W4 — picking: the click opens the member ACTUALLY under the cursor ==');
{
  keyP('Escape');
  var edP = renderNav('app/project/:id/editor', 'p-w4-flag');
  // The svg is re-queried fresh before every tap: each tap
  // re-renders the editor, and the new plan carries new listeners.
  var svgP = planSvg(edP.root);
  function freshSvgP() { svgP = planSvg(edP.root); return svgP; }
  function colInternalP(colG) { var tr = colG.getAttribute('transform') || ''; var mm = /translate\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(tr); return mm ? { x: parseFloat(mm[1]), y: parseFloat(mm[2]) } : null; }
  function lineEndsP(el) { var l = el.querySelector('line'); if (!l) return null; return { x1: parseFloat(l.getAttribute('x1')), y1: parseFloat(l.getAttribute('y1')), x2: parseFloat(l.getAttribute('x2')), y2: parseFloat(l.getAttribute('y2')) }; }
  function colGroupSlice(root, id) { var h = planHTML(root); var a = h.indexOf('data-col-id="' + id + '"'); if (a === -1) return ''; var b = h.indexOf('</g>', a); return b === -1 ? h.slice(a) : h.slice(a, b); }

  // Beam B17 at its midpoint: a beam, never a column.
  var b17G = svgP.querySelector('[data-beam-id="B17"]');
  var b17Pt = beamMidP(svgP, b17G);
  tapP(freshSvgP(), b17G, Math.round(b17Pt.x), Math.round(b17Pt.y));
  check('w4 pick: tapping beam B17 opens the BEAM pop-up (not a column)', !!popEl(edP.root) && popSlice(edP.root).indexOf('Beam B17') !== -1 && popSlice(edP.root).indexOf('Column ') === -1, popSlice(edP.root).slice(0, 120));

  // Column C14 at its centre: a column.
  var c14G = svgP.querySelector('[data-col-id="C14"]');
  var c14Pt = colCentreP(svgP, c14G);
  tapP(freshSvgP(), c14G, Math.round(c14Pt.x), Math.round(c14Pt.y));
  check('w4 pick: tapping column C14 opens the COLUMN pop-up', !!popEl(edP.root) && popSlice(edP.root).indexOf('Column C14') !== -1, popSlice(edP.root).slice(0, 120));
  check('w4 pick: the plan draws the selection outline on C14', colGroupSlice(edP.root, 'C14').indexOf('stroke="#2563EB" stroke-width="0.05"') !== -1);

  // Beam 10px from the column centre, along the beam: the beam,
  // not the column — the exact old-bug case (any click near a
  // joint used to read as a column).
  var c14I = colInternalP(c14G);
  var nearBeam = null, nearDir = null;
  svgP.querySelectorAll('[data-beam-id]').forEach(function (bg) {
    if (nearBeam) return;
    var e = lineEndsP(bg);
    if (!e) return;
    var d1 = Math.hypot(e.x1 - c14I.x, e.y1 - c14I.y), d2 = Math.hypot(e.x2 - c14I.x, e.y2 - c14I.y);
    if (Math.min(d1, d2) > 0.35) return;
    var m = lineMidP(bg);
    var mp = screenP(svgP, m.x, m.y);
    var cp = screenP(svgP, c14I.x, c14I.y);
    var dx = mp.x - cp.x, dy = mp.y - cp.y, len = Math.hypot(dx, dy);
    if (len < 1) return;
    nearBeam = bg; nearDir = { x: dx / len, y: dy / len };
  });
  check('w4 pick: a beam runs through C14 to test the near-column tap', !!nearBeam, nearBeam ? nearBeam.getAttribute('data-beam-id') : '(none)');
  if (nearBeam) {
    var nearId = nearBeam.getAttribute('data-beam-id');
    var nearPt = { x: Math.round(c14Pt.x + nearDir.x * 10), y: Math.round(c14Pt.y + nearDir.y * 10) };
    tapP(freshSvgP(), nearBeam, nearPt.x, nearPt.y);
    check('w4 pick: 10px from the column centre along the beam opens the BEAM (not the column)', !!popEl(edP.root) && popSlice(edP.root).indexOf('Beam ' + nearId) !== -1 && popSlice(edP.root).indexOf('Column ') === -1, popSlice(edP.root).slice(0, 120));
  }

  // Column joint tap: the column itself.
  tapP(freshSvgP(), c14G, Math.round(c14Pt.x), Math.round(c14Pt.y));
  check('w4 pick: tapping the column joint opens the COLUMN', !!popEl(edP.root) && popSlice(edP.root).indexOf('Column C14') !== -1, popSlice(edP.root).slice(0, 120));

  // Room middle, far from every member: a slab — the case that
  // was unreachable before (every point of a room sat inside a
  // 44px hit zone). The largest room's centre is the farthest
  // from any wall or beam.
  var bestRoom = null, bestArea = -1;
  svgP.querySelectorAll('[data-room-idx]').forEach(function (rg) { var a = roomAreaP(rg); if (a > bestArea) { bestArea = a; bestRoom = rg; } });
  var bigPt = roomCentreP(svgP, bestRoom);
  tapP(freshSvgP(), bestRoom, Math.round(bigPt.x), Math.round(bigPt.y));
  check('w4 pick: the middle of the largest room opens a SLAB (slabs are selectable)', !!popEl(edP.root) && popSlice(edP.root).indexOf('Slab S') !== -1, popSlice(edP.root).slice(0, 140));

  // Stair flight centre: a stair.
  var stG = svgP.querySelector('[data-stair-idx]');
  var stPt = rectCentreP(svgP, stG);
  tapP(freshSvgP(), stG, Math.round(stPt.x), Math.round(stPt.y));
  check('w4 pick: tapping a stair flight opens the STAIR pop-up', !!popEl(edP.root) && popSlice(edP.root).indexOf('Stair ST') !== -1, popSlice(edP.root).slice(0, 120));

  // Wall midpoint (a wall whose line carries no beam): a wall.
  var wSlice = '';
  for (var wi2 = 0; wi2 < 30 && (wSlice.indexOf('Wall') === -1 || wSlice.indexOf('Length') === -1); wi2++) {
    var wG = svgP.querySelectorAll('[data-wall-idx]')[wi2];
    if (!wG) break;
    var wMid = lineMidP(wG);
    if (!wMid) continue;
    var wPt = screenP(svgP, wMid.x, wMid.y);
    tapP(freshSvgP(), wG, Math.round(wPt.x), Math.round(wPt.y));
    wSlice = popSlice(edP.root);
  }
  check('w4 pick: tapping a wall opens the WALL pop-up (not a column, not a beam)', !!popEl(edP.root) && wSlice.indexOf('Wall') !== -1 && wSlice.indexOf('Length') !== -1 && wSlice.indexOf('Beam ') === -1 && wSlice.indexOf('Column ') === -1, wSlice.slice(0, 120));

  // Background (outside the plan): no pop-up, selection cleared.
  // (790,10) sits above the plan (the plan spans y≈120..400) —
  // the earlier (790,510) actually landed inside a room.
  tapP(freshSvgP(), freshSvgP(), 790, 10);
  // The editor's no-selection panel is the floor summary
  // ('Summary — ...'), not the 'Nothing selected' of the
  // non-editor pages (wbPageSummaryHTML) — assert that, plus
  // that the wall title is gone.
  check('w4 pick: tapping empty space opens nothing and clears the selection', !popEl(edP.root) && panelBodyHTML(edP.root).indexOf('Summary — ') !== -1 && panelBodyHTML(edP.root).indexOf('Wall — ') === -1, panelBodyHTML(edP.root).slice(0, 120));
  keyP('Escape');
}

console.log('\n== Fix round W4 — defect 9: Back to Editor restores the exact state ==');
{
  // Column ids are continuity-based, not per-floor: Ground is
  // C1–C22, the upper floors C27–C52 — so C14 exists ONLY on
  // Ground, and the brief's literal "Second + C14" cannot occur
  // through the real UI. The main flow uses Second + C40 (a real
  // Second-floor column); the re-check's exact Ground + C14 state
  // gets its own round-trip below.
  function setupState(floorIdx, colId) {
    keyP('Escape');
    var ed = renderNav('app/project/:id/editor', 'p-w4-flag');
    ed.root.querySelector('[data-floor="' + floorIdx + '"]').click();
    ed.root.querySelector('[data-wb-tab="Design"]').click();
    var svg = planSvg(ed.root);
    var col = svg.querySelector('[data-col-id="' + colId + '"]');
    var pt = colCentreP(svg, col);
    tapP(svg, col, Math.round(pt.x), Math.round(pt.y));
    return ed;
  }
  function assertEditorState(ed, floorIdx, colId, label) {
    check('w4 d9 ' + label + ': storey is ' + (floorIdx === 2 ? 'Second' : 'Ground'), ed.root.querySelector('[data-floor="' + floorIdx + '"]').getAttribute('aria-selected') === 'true');
    check('w4 d9 ' + label + ': ribbon category is Design', ed.root.querySelector('[data-wb-tab="Design"]').getAttribute('aria-selected') === 'true');
    check('w4 d9 ' + label + ': ' + colId + ' is selected (panel shows Column ' + colId + ')', panelBodyHTML(ed.root).indexOf('Column ' + colId) !== -1, panelBodyHTML(ed.root).slice(0, 120));
    check('w4 d9 ' + label + ': drawing tab plan:' + floorIdx + ' is active', (ed.root.querySelector('[data-ws-tab="plan:' + floorIdx + '"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-selected') === 'true');
  }
  function colGroupSlice9(root, id) { var h = planHTML(root); var a = h.indexOf('data-col-id="' + id + '"'); if (a === -1) return ''; var b = h.indexOf('</g>', a); return b === -1 ? h.slice(a) : h.slice(a, b); }

  // Setup: Second + Design + C40 selected.
  // Removal Worker A (1 Jan 2027) — the View tab is gone;
  // Design is the surviving non-default tab used here, so the
  // snapshot still proves a non-default ribbon tab round-trips.
  var edS = setupState(2, 'C40');
  check('w4 d9 setup: storey is Second', edS.root.querySelector('[data-floor="2"]').getAttribute('aria-selected') === 'true');
  check('w4 d9 setup: ribbon category is Design', edS.root.querySelector('[data-wb-tab="Design"]').getAttribute('aria-selected') === 'true');
  check('w4 d9 setup: C40 is selected (panel shows Column C40)', panelBodyHTML(edS.root).indexOf('Column C40') !== -1, panelBodyHTML(edS.root).slice(0, 120));
  check('w4 d9 setup: the plan draws the selection outline on C40', colGroupSlice9(edS.root, 'C40').indexOf('stroke="#2563EB" stroke-width="0.05"') !== -1);

  // Return via the "Back to Editor" bar.
  var fr = renderNav('app/project/:id/frame', 'p-w4-flag');
  var backLink = navEditorLink(fr.root, 'Back to Editor');
  check('w4 d9: the frame carries a Back to Editor bar link', !!backLink);
  if (backLink) backLink.click();
  check('w4 d9: the back bar navigates to the editor', fr.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), fr.navs.join(' | '));
  var edBack = renderNav('app/project/:id/editor', 'p-w4-flag');
  assertEditorState(edBack, 2, 'C40', 'back bar:');
  check('w4 d9 back bar: the plan draws the selection outline on C40', colGroupSlice9(edBack.root, 'C40').indexOf('stroke="#2563EB" stroke-width="0.05"') !== -1);

  // Return via the top-bar CAD Editor link.
  var fr2 = renderNav('app/project/:id/frame', 'p-w4-flag');
  var topLink = navEditorLink(fr2.root, 'CAD Editor');
  check('w4 d9: the frame carries a top-bar CAD Editor link', !!topLink);
  if (topLink) topLink.click();
  check('w4 d9: the top-bar link navigates to the editor', fr2.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), fr2.navs.join(' | '));
  var edTop = renderNav('app/project/:id/editor', 'p-w4-flag');
  assertEditorState(edTop, 2, 'C40', 'top-bar link:');

  // Return via the mobile bottom nav Editor item.
  var fr3 = renderNav('app/project/:id/frame', 'p-w4-flag');
  var mnavEd = fr3.root.querySelector('[data-wb-mnav="editor"]');
  check('w4 d9: the mobile bottom nav carries an Editor item', !!mnavEd);
  if (mnavEd) mnavEd.click();
  check('w4 d9: the mobile nav Editor item navigates to the editor', fr3.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), fr3.navs.join(' | '));
  var edMnav = renderNav('app/project/:id/editor', 'p-w4-flag');
  assertEditorState(edMnav, 2, 'C40', 'mobile nav:');

  // Selection cleared while away (a background tap on the frame):
  // the frame panel proves the clear, the return still restores C40.
  var edS2 = setupState(2, 'C40');
  var fr4 = renderNav('app/project/:id/frame', 'p-w4-flag');
  var frSvg = fr4.root.querySelector('[data-frame]').querySelector('svg');
  dispatchP(frSvg, 'pointerdown', { target: frSvg, pointerType: 'mouse', pointerId: 43, button: 0, clientX: 700, clientY: 500 });
  dispatchP(frSvg, 'pointerup', { target: frSvg, pointerType: 'mouse', pointerId: 43, button: 0, clientX: 700, clientY: 500 });
  check('w4 d9: a background tap on the frame clears the selection (panel shows Nothing selected)', panelBodyHTML(fr4.root).indexOf('Nothing selected') !== -1, panelBodyHTML(fr4.root).slice(0, 120));
  var backLink4 = navEditorLink(fr4.root, 'Back to Editor');
  if (backLink4) backLink4.click();
  check('w4 d9: the back bar navigates to the editor after the away-clear', fr4.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), fr4.navs.join(' | '));
  var edBack4 = renderNav('app/project/:id/editor', 'p-w4-flag');
  assertEditorState(edBack4, 2, 'C40', 'away-clear + back bar:');

  // Escape is a DELIBERATE clear: the snapshot must NOT resurrect
  // the selection (but the floor and ribbon category still restore).
  var edS3 = setupState(2, 'C40');
  var fr5 = renderNav('app/project/:id/frame', 'p-w4-flag');
  keyP('Escape');
  var edEsc = renderNav('app/project/:id/editor', 'p-w4-flag');
  check('w4 d9 Escape: the floor still restores to Second', edEsc.root.querySelector('[data-floor="2"]').getAttribute('aria-selected') === 'true');
  check('w4 d9 Escape: the ribbon category still restores to View', edEsc.root.querySelector('[data-wb-tab="Design"]').getAttribute('aria-selected') === 'true');
  check('w4 d9 Escape: the selection does NOT come back (panel shows the floor summary, not C40)', panelBodyHTML(edEsc.root).indexOf('Summary — ') !== -1 && panelBodyHTML(edEsc.root).indexOf('Column C40') === -1, panelBodyHTML(edEsc.root).slice(0, 120));
  check('w4 d9 Escape: no selection outline on C40', colGroupSlice9(edEsc.root, 'C40').indexOf('stroke="#2563EB" stroke-width="0.05"') === -1);

  // Bare return (no wbGoEditor — a plain href / deep link): the
  // floor falls back to the last editor floor, not Ground.
  var edS4 = renderNav('app/project/:id/editor', 'p-w4-flag');
  edS4.root.querySelector('[data-floor="2"]').click();
  renderNav('app/project/:id/frame', 'p-w4-flag');
  var edBare = renderNav('app/project/:id/editor', 'p-w4-flag');
  check('w4 d9 bare return: a plain editor render lands on the last floor (Second)', edBare.root.querySelector('[data-floor="2"]').getAttribute('aria-selected') === 'true');

  // The re-check's exact state — Ground + Design + C14 — round-trips
  // through the back bar too.
  var edG = setupState(0, 'C14');
  check('w4 d9 Ground+C14 setup: C14 is selected', panelBodyHTML(edG.root).indexOf('Column C14') !== -1, panelBodyHTML(edG.root).slice(0, 120));
  var frG = renderNav('app/project/:id/frame', 'p-w4-flag');
  var backLinkG = navEditorLink(frG.root, 'Back to Editor');
  if (backLinkG) backLinkG.click();
  check('w4 d9 Ground+C14: the back bar navigates to the editor', frG.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), frG.navs.join(' | '));
  var edBackG = renderNav('app/project/:id/editor', 'p-w4-flag');
  assertEditorState(edBackG, 0, 'C14', 'Ground+C14 back bar:');

  // Cross-project guard: the flagship snapshot must not leak into
  // the flagship copy (member ids collide across projects).
  setupState(2, 'C40');
  renderNav('app/project/:id/frame', 'p-w4-flag');
  var edBung = renderNav('app/project/:id/editor', 'p-w4-flag2');
  check('w4 d9 cross-project: the flagship copy opens with no selection (floor summary, not C40)', panelBodyHTML(edBung.root).indexOf('Summary — ') !== -1 && panelBodyHTML(edBung.root).indexOf('Column C40') === -1, panelBodyHTML(edBung.root).slice(0, 120));
  check('w4 d9 cross-project: the flagship copy ribbon is the default (Model, not the flagship Design)', edBung.root.querySelector('[data-wb-tab="Model"]').getAttribute('aria-selected') === 'true');
  check('w4 d9 cross-project: the flagship copy opens on its own Ground floor', edBung.root.querySelector('[data-floor="0"]').getAttribute('aria-selected') === 'true');
  keyP('Escape');
}

console.log('\n== Fix round W4 — defect 5: the modal Fix-it saves (deferred) ==');
{
  // Worker 7 (A4/H3, 1 Jan 2027) — the pop-up Apply is gone with
  // the pop-up edit form, so the same correction is proven through
  // the sanctioned path instead: pop-up -> Open full calculation
  // -> modal Fix-it "Deepen the beam by 50 mm". Same assertions:
  // the override is saved (name gate, audit) and the design
  // re-runs. A copy of the flagship, so the live fixture stays
  // untouched.
  var applyBase = JSON.parse(JSON.stringify(A2S.store.getProject('p-w4-flag')));
  applyBase.id = 'p-w4-apply';
  applyBase.analysis = applyBase.analysis || {};
  applyBase.analysis.designSettings = Object.assign({}, applyBase.analysis.designSettings, { engineerName: 'B. K. Ayomide' });
  applyBase.analysis.designOverrides = {};
  A2S.store.saveProject(applyBase);
  // B17 ground floor is the failing beam: 225 x 450 mm, so the
  // deepen-50 Fix-it takes it to 500 mm. The premise is asserted
  // off the pop-up itself, so a data change fails loudly here.
  var edA = renderNav('app/project/:id/editor', 'p-w4-apply');
  var svgA = planSvg(edA.root);
  var beamGA = svgA.querySelector('[data-beam-id="B17"]');
  var beamIdA = 'B17';
  var beamPtA = beamMidP(svgA, beamGA);
  tapP(svgA, beamGA, Math.round(beamPtA.x), Math.round(beamPtA.y));
  var sliceAp = popSlice(edA.root);
  check('w4 apply: the B17 pop-up shows the 225 x 450 mm premise (no edit form to deepen from)', !!popEl(edA.root) && sliceAp.indexOf('225') !== -1 && sliceAp.indexOf('450 mm') !== -1 && sliceAp.indexOf('data-edit=') === -1, sliceAp.slice(0, 140));
  var depthWasA = 450, depthNewA = 500;
  var edAT = renderNav('app/project/:id/editor', 'p-w4-apply');
  edAT.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  check('w4 apply: tree row B17 navigates to Beams (Fix-it path)', edAT.navs.indexOf('#/app/project/p-w4-apply/beams') !== -1, edAT.navs.join(' | '));
  var bmA = renderNav('app/project/:id/beams', 'p-w4-apply');
  check('w4 apply: the panel offers Open full calculation (Fix-it path)', !!bmA.root.querySelector('[data-wb-open-member]'));
  // DD2 (2 Jan 2027) — the panel's "Open full calculation" now
  // goes to the member's Detail sheet (spec F), not the Checks
  // modal, so the modal is reached here by tapping the member's
  // row on the Checks page. The modal Fix-it path itself is
  // unchanged.
  bmA.root.querySelector('[data-member="beam:0:B17"]').click();
  function sheetElW4() { var sh = openSheets(); return sh.length ? sh[sh.length - 1].children[0] : null; }
  function sheetHTMLW4() { var el = sheetElW4(); return el ? el.innerHTML : ''; }
  check('w4 apply: the B17 member modal opens from its Checks row', openSheets().length === 1 && sheetHTMLW4().indexOf('B17 — Beam') !== -1, 'sheets ' + openSheets().length);
  var fixBtnA = sheetElW4() ? sheetElW4().querySelector('[data-fix-id="deepen-50"]') : null;
  check('w4 apply: the modal Fix-it "Deepen the beam by 50 mm" is offered for B17', !!fixBtnA && sheetHTMLW4().indexOf('Deepen the beam by 50 mm') !== -1, fixBtnA ? 'button present' : '(none)');
  if (fixBtnA) fixBtnA.click();
  // The modal Fix-it applies synchronously; the deferred check
  // (300ms) asserts the saved override, the audit entry, and the
  // re-rendered pop-up with the new section.
  globalThis.__w4PopCheck = function () {
    var proj = A2S.store.getProject('p-w4-apply');
    var ov = (proj.analysis.designOverrides || {}).beams || {};
    check('w4 apply: modal Fix-it saved the beam override (depth ' + depthNewA + ', engineer named)', !!(ov['0:' + beamIdA]) && ov['0:' + beamIdA].depthMm === depthNewA && ov['0:' + beamIdA].by === 'B. K. Ayomide', JSON.stringify(ov['0:' + beamIdA] || null));
    check('w4 apply: modal Fix-it wrote an audit entry (Beam B17: Depth 450 mm → 500 mm)', ((proj.audit || []).some(function (a) { return (a.text || '').indexOf('Beam ' + beamIdA) !== -1 && (a.text || '').indexOf('Depth 450 mm') !== -1 && (a.text || '').indexOf('500 mm') !== -1; })), 'audit ' + (proj.audit || []).length);
    var edA2 = renderNav('app/project/:id/editor', 'p-w4-apply');
    var svgA2 = planSvg(edA2.root);
    var beamGA2 = svgA2.querySelector('[data-beam-id="' + beamIdA + '"]');
    var beamPtA2 = beamMidP(svgA2, beamGA2);
    tapP(svgA2, beamGA2, Math.round(beamPtA2.x), Math.round(beamPtA2.y));
    var sliceA = popSlice(edA2.root);
    check('w4 apply: after the Fix-it a fresh tap shows the pop-up with the new section (' + depthNewA + ' mm)', !!popEl(edA2.root) && sliceA.indexOf('Beam ' + beamIdA) !== -1 && sliceA.indexOf('× ' + depthNewA + ' mm') !== -1, sliceA.slice(0, 140));
    var topSheet = sheetElW4();
    if (topSheet) { var cb = topSheet.querySelector('[data-modal-act="0"]'); if (cb) cb.click(); }
    A2S.store.deleteProject('p-w4-apply');
    keyP('Escape');
  };
}

// ---- cleanup + tally (the deferred Apply check runs first) ----
setTimeout(function () {
  if (globalThis.__w4PopCheck) { try { globalThis.__w4PopCheck(); } catch (e) { failures++; console.log('  FAIL  w4 apply: deferred check threw :: ' + (e && e.message)); } globalThis.__w4PopCheck = null; }
  A2S.store.clearOpenProjectId();
  A2S.store.deleteProject('p-w4-flag');
  A2S.store.deleteProject('p-w4-bung');
  console.log('\n' + passes + ' passed, ' + failures + ' failed.');
  if (failures) { console.log('FIX-ROUND-W4 TEST FAILED'); process.exit(1); }
  console.log('ALL FIX-ROUND-W4 CHECKS PASSED');
}, 300);
