#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-storey-overlay.cjs
 *
 * Storey-overlay harness (J1, 1 Jan 2027): "there should be a way to
 * overlay the storeys while in 2d format to see where columns are
 * placed where they are not supposed to be etc."
 *
 * Reproduced against the REAL flagship project data through the live
 * route; the checks FAIL on the pre-fix code (no [data-plan-overlay]
 * toggle, no pv-overlay group, no highlight) and pass after it.
 *
 * What it proves:
 *   - the toggle: a visible "Overlay storeys" button in the labelled
 *     View tool set (next to Pan/Fit/zoom), 12px .a2s-btn, Material
 *     Symbol `layers`, aria-pressed, off by default; clicking it
 *     turns the overlay on, clicking again turns it off.
 *   - the overlay: when on, the OTHER storeys ghost onto the current
 *     plan — each in its own fixed colour with transparency, thin
 *     lines, no labels — drawn UNDER the current storey (current
 *     columns/beams/walls stay full opacity on top); when off, the
 *     plan is the plain single-storey plan again.
 *   - the highlight: columns on the current floor with no column
 *     directly below (within OVERLAY_ALIGN_TOL = 0.15 m, the engine's
 *     own continuity tolerance) draw with a dashed red ring + a "!"
 *     badge, and the legend names them in words with the count and
 *     the beam-below split — never colour alone. Flagship counts
 *     (from the engine, not invented): Ground 0, First 26 (7 over a
 *     beam below, 19 with no beam below — the 19 transfer columns),
 *     Second 0. The same counts at 0.06 / 0.10 / 0.15 m, so the
 *     tolerance does not move the flagship result.
 *   - Worker 9 follow-up, 1 Jan 2027 (J1): the legend count is the
 *     FIRST full-width line of the legend (it was last and wrapped
 *     out of sight live); every "!" badge is 16 px across with a
 *     12 px "!" at desktop AND 390 px (was 8.6 / 3.3 px); the
 *     discontinued "stops below" ghosts draw ONLY while the overlay
 *     is on, so OFF returns the clean single-storey plan (zero
 *     ghost labels). Full proof in test/verify-fix-round2-w9.cjs.
 *   - real data: the overlay reads the same effective layouts the
 *     plan draws (engine + stored overrides); a moved column shows
 *     moved in the ghost too, consistent with the plan (movedColumns
 *     is keyed by column id only, so the move applies to all floors
 *     — the known quirk, NOT fixed here).
 *   - Y-flip alignment: ghost members use the same model coordinates
 *     and the same flip as the current plan — a ghost column that
 *     continues onto the current floor lands on exactly the same
 *     screen position as the current column.
 *   - picking: with the overlay on, a tap on a current column still
 *     opens that column, and a tap on a ghost-only position never
 *     opens a column (ghosts are non-interactive).
 *   - the toggle is a VIEW setting, not model data: toggling it
 *     writes nothing to the stored project.
 *
 * Harness limits (stated, not claimed): synthetic DOM stub; clicks
 * are dispatched listeners, not real taps; no layout, no 390px
 * rendering, no real browser — the cascade check proves the View
 * toolbar resolves to flex + wrap at 390px and nothing hides the
 * toggle, not that a real phone renders it well. The live-browser
 * re-check (parent arranges) must confirm on the live site at
 * desktop AND 390px: the toggle is visible and obvious, the overlay
 * renders ghosted, the highlights are correct, and turning it off
 * restores the single-storey plan.
 *
 * How to run: node test/verify-storey-overlay.cjs
 * (run from ~/workspace/arch2struct/mvp.)
 */
'use strict';
globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
// Minimal DOM stub (same pattern as verify-fix-round-w6.cjs).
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
    scrollIntoView: function () { this._scrolledIntoView = (this._scrolledIntoView || 0) + 1; },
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
    // Like a browser: find the element by id wherever it lives.
    // (A blanket "a style was injected" flag is wrong here — the
    // planview style is injected first, and it must not make the
    // workbench stylesheet look already-present.)
    var found = null;
    function scan(list) {
      (list || []).forEach(function (c) {
        if (found) return;
        if (c.id === id || (c.getAttribute && c.getAttribute('id') === id)) found = c;
      });
    }
    scan(headEl.children);
    scan(bodyEl.children);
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
const fs = require('fs');
const mainCss = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/css/main.css', 'utf8');

let failures = 0, passes = 0;
function check(cond, msg, detail) {
  if (cond) { passes++; console.log('  PASS  ' + msg); }
  else { failures++; console.log('  FAIL  ' + msg + (detail ? ' — ' + detail : '')); }
}
function elText(el) {
  let t = '';
  (el.children || []).forEach(function (c) {
    if (c.nodeType === 3) t += c.textContent || '';
    else t += elText(c);
  });
  return t;
}
function styleText() {
  let s = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') s += c.textContent || ''; });
  return s;
}
// Cascade resolver (verify-fix-round-w4.cjs pattern): exact selector
// match, last declaration wins, @media min/max-width honoured.
function cascadeProp(css, selector, width, prop) {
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

// --- real flagship data, through the same continuity the app uses ---
const flagshipBase = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
function flagshipLayouts(project) {
  const prefs = A2S.data.defaultPrefs();
  let lays = project.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
  return A2S.engine.checkContinuity(lays);
}
const baseLayouts = flagshipLayouts(flagshipBase);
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
function renderNav(route, id) {
  const root = makeEl('div');
  const navs = [];
  const toasts = [];
  const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); }, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
}
function countRe(html, re) { const m = html.match(re); return m ? m.length : 0; }

// --- SVG helpers (same flipped-coordinate reading as verify-planview-render) ---
function viewportOf(html) {
  const m = /<g class="pv-viewport" transform="translate\(([\-\d.]+),([\-\d.]+)\) scale\(([\-\d.]+)\)"/.exec(html);
  return m ? { tx: parseFloat(m[1]), ty: parseFloat(m[2]), k: parseFloat(m[3]) } : null;
}
function colTranslate(html, id) {
  const re = new RegExp('<g class="pv-col" data-col-id="' + id + '" transform="translate\\(([-\\d.]+),([-\\d.]+)\\)"');
  const m = re.exec(html);
  return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : null;
}
function overlaySlice(html) {
  const a = html.indexOf('<g class="pv-overlay"');
  if (a === -1) return '';
  const b = html.indexOf('<g class="pv-wall"', a);
  if (b !== -1) return html.slice(a, b);
  const c = html.indexOf('<g class="pv-beam"', a);
  return c === -1 ? html.slice(a) : html.slice(a, c);
}
function ghostColsFor(html, floorIdx) {
  const ov = overlaySlice(html);
  const open = '<g class="pv-overlay-storey" data-overlay-floor="' + floorIdx + '"';
  const a = ov.indexOf(open);
  if (a === -1) return [];
  const next = ov.indexOf('<g class="pv-overlay-storey"', a + open.length);
  const seg = next === -1 ? ov.slice(a) : ov.slice(a, next);
  const out = [];
  const re = /data-overlay-col-id="([^"]+)" transform="translate\(([\-\d.]+),([\-\d.]+)\)"/g;
  let m;
  while ((m = re.exec(seg))) out.push({ id: m[1], x: parseFloat(m[2]), y: parseFloat(m[3]) });
  return out;
}
function ghostTranslate(html, floorIdx, id) {
  const c = ghostColsFor(html, floorIdx).filter(function (x) { return x.id === id; })[0];
  return c ? { x: c.x, y: c.y } : null;
}
function fakeSvg(w, h) {
  const wrap = makeEl('div');
  const svg = makeEl('svg');
  svg.clientWidth = w; svg.clientHeight = h;
  wrap.appendChild(svg);
  return { wrap: wrap, svg: svg };
}
function overlayFor(fi) {
  const storeys = [];
  baseLayouts.forEach(function (lay, i) {
    if (i === fi) return;
    storeys.push({ floorIndex: i, name: flagshipBase.storeys[i].name, floor: flagshipBase.storeys[i], layout: lay });
  });
  return { currentFloor: fi, storeys: storeys };
}
function renderFloor(fi, extraOpts) {
  const f = fakeSvg(987, 379);
  const opts = Object.assign({ interactive: false, controls: true, height: 379 }, extraOpts || {});
  const handle = A2S.planview.renderPlan(f.svg, flagshipBase.storeys[fi], baseLayouts[fi], opts);
  const legend = f.wrap.querySelector('.a2s-legend');
  return { wrap: f.wrap, svg: f.svg, handle: handle, html: f.svg.innerHTML || '', legend: legend ? elText(legend) : '' };
}
function fire(el, type, ev) {
  (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
}

console.log('\n== J1 storey overlay ==');

// ---------- Part 1 — the misalignment definition, on the real data ----------
console.log('-- Part 1: overlayMisaligned on the real flagship layouts --');
check(A2S.planview.OVERLAY_ALIGN_TOL === 0.15, 'tolerance is the engine continuity tolerance (0.15 m, not an invented value)', 'got ' + A2S.planview.OVERLAY_ALIGN_TOL);
check(A2S.planview.OVERLAY_BEAM_TOL === 0.15, 'beam-below tolerance is the engine beam-support tolerance (0.15 m)');
// Fail-before safety: on the pre-fix code the overlay API does not
// exist at all — the checks below must FAIL, not crash the suite,
// so the fail-before run reports the whole list.
const hasOverlayAPI = typeof A2S.planview.overlayMisaligned === 'function' && typeof A2S.planview.overlayColorFor === 'function';
check(hasOverlayAPI, 'planview exposes the overlay API (overlayMisaligned + overlayColorFor)');
function safeMis(cur, below, beams, tol) {
  if (!hasOverlayAPI) return null;
  return A2S.planview.overlayMisaligned(cur, below, beams, tol);
}
function safeColor(i) {
  if (!hasOverlayAPI) return null;
  return A2S.planview.overlayColorFor(i);
}
check(safeColor(0) !== safeColor(1) && safeColor(1) !== safeColor(2) && safeColor(0) !== safeColor(2), 'each storey has a distinct ghost colour');
check(safeColor(0) === '#0F766E' && safeColor(1) === '#6D28D9' && safeColor(2) === '#BE185D', 'ghost colours are the fixed per-storey colours (Ground teal, First violet, Second pink)');
const mis1 = safeMis(baseLayouts[1].columns, baseLayouts[0].columns, baseLayouts[0].beams);
check(!!mis1 && mis1.length === 26, 'First floor: 26 columns with no column below', 'got ' + (mis1 ? mis1.length : 'no overlay API'));
check(!!mis1 && mis1.map(function (c) { return c.id; }).join(',') === 'C27,C28,C29,C30,C31,C32,C33,C34,C35,C36,C37,C38,C39,C40,C41,C42,C43,C44,C45,C46,C47,C48,C49,C50,C51,C52', 'First floor misaligned ids are C27–C52 (the continuity ids)');
check(!!mis1 && mis1.filter(function (c) { return c.overBeam; }).length === 7, 'First floor: 7 of the 26 sit over a beam below (carried)', 'got ' + (mis1 ? mis1.filter(function (c) { return c.overBeam; }).length : 'no overlay API'));
check(!!mis1 && mis1.filter(function (c) { return !c.overBeam; }).length === 19, 'First floor: 19 of the 26 have NO beam below (the transfer columns)', 'got ' + (mis1 ? mis1.filter(function (c) { return !c.overBeam; }).length : 'no overlay API'));
const mis2 = safeMis(baseLayouts[2].columns, baseLayouts[1].columns, baseLayouts[1].beams);
check(!!mis2 && mis2.length === 0, 'Second floor: 0 columns with no column below (all continue First)', 'got ' + (mis2 ? mis2.length : 'no overlay API'));
// The tolerance does not move the flagship result: the offsets are
// metres, not centimetres — the same counts at 0.06 / 0.10 / 0.15.
[0.06, 0.10, 0.15].forEach(function (tol) {
  const a = safeMis(baseLayouts[1].columns, baseLayouts[0].columns, baseLayouts[0].beams, tol);
  check(!!a && a.length === 26 && a.filter(function (c) { return !c.overBeam; }).length === 19, 'First floor counts identical at tolerance ' + tol + ' m');
});
const misBad = safeMis([{ id: 'CX', x: NaN, y: 1 }, { id: 'CY', x: 1, y: 1 }], [], []);
check(!!misBad && misBad.length === 1 && misBad[0].id === 'CY', 'a column with a non-finite coordinate is skipped, never invented at 0');

// ---------- Part 2 — renderPlan with the overlay ----------
console.log('-- Part 2: renderPlan overlay on/off --');
const off1 = renderFloor(1);
check(!off1.html.includes('pv-overlay'), 'overlay OFF: no pv-overlay group in the plan');
check(!off1.html.includes('pv-overlay-hi'), 'overlay OFF: no highlight markers');
check(countRe(off1.html, /data-col-id=/g) === 26, 'overlay OFF: the 26 First-floor columns still draw');
check(!off1.legend.includes('ghosted overlay'), 'overlay OFF: the legend names no ghosted storey');

const on0 = renderFloor(0, { overlay: overlayFor(0) });
check(on0.html.includes('pv-overlay'), 'overlay ON (Ground): pv-overlay group present');
check(countRe(on0.html, /data-overlay-floor="/g) === 2, 'overlay ON (Ground): two ghost storeys (First + Second)', 'got ' + countRe(on0.html, /data-overlay-floor="/g));
check(ghostColsFor(on0.html, 1).length === 26, 'overlay ON (Ground): First ghost has 26 columns');
check(ghostColsFor(on0.html, 2).length === 26, 'overlay ON (Ground): Second ghost has 26 columns');
check(countRe(on0.html, /<line[^>]*stroke="#6D28D9"/g) === 32 + 37, 'overlay ON (Ground): First ghost draws 32 beams + 37 walls in the First colour', 'got ' + countRe(on0.html, /<line[^>]*stroke="#6D28D9"/g));
check(countRe(on0.html, /<line[^>]*stroke="#BE185D"/g) === 32 + 37, 'overlay ON (Ground): Second ghost draws 32 beams + 37 walls in the Second colour');
check(on0.html.includes('opacity="0.55"'), 'overlay ON (Ground): ghost storeys carry transparency (opacity 0.55)');
check(countRe(on0.html, /data-col-id=/g) === 22, 'overlay ON (Ground): the 22 current columns still draw, ghost columns never use data-col-id');
check(!on0.html.includes('pv-overlay-hi-col'), 'overlay ON (Ground): no highlight — Ground has no storey below');
check(on0.legend.includes('First floor — ghosted overlay') && on0.legend.includes('Second floor — ghosted overlay'), 'overlay ON (Ground): legend names both ghosted storeys in words', on0.legend.slice(0, 200));
check(on0.legend.includes('All 22 columns continue from the floor below'), 'overlay ON (Ground): legend says all columns continue (none highlighted)', on0.legend.slice(0, 300));

const on1 = renderFloor(1, { overlay: overlayFor(1) });
check(ghostColsFor(on1.html, 0).length === 22, 'overlay ON (First): Ground ghost has 22 columns');
check(ghostColsFor(on1.html, 2).length === 26, 'overlay ON (First): Second ghost has 26 columns');
check(countRe(on1.html, /<line[^>]*stroke="#0F766E"/g) === 27 + 27, 'overlay ON (First): Ground ghost draws 27 beams + 27 walls in the Ground colour', 'got ' + countRe(on1.html, /<line[^>]*stroke="#0F766E"/g));
check(countRe(on1.html, /pv-overlay-hi-col/g) === 26, 'overlay ON (First): 26 highlight markers (one per misaligned column)', 'got ' + countRe(on1.html, /pv-overlay-hi-col/g));
check(on1.legend.includes('26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'overlay ON (First): legend states the count AND the beam-below split in words', on1.legend.slice(0, 400));
check(on1.legend.includes('needs a transfer beam or a column below'), 'overlay ON (First): legend says what the no-beam columns need');
const hiIds = [];
let hm;
const hiRe = /data-overlay-hi-id="([^"]+)"/g;
while ((hm = hiRe.exec(on1.html))) hiIds.push(hm[1]);
check(hiIds.join(',') === 'C27,C28,C29,C30,C31,C32,C33,C34,C35,C36,C37,C38,C39,C40,C41,C42,C43,C44,C45,C46,C47,C48,C49,C50,C51,C52', 'overlay ON (First): highlight ids are C27–C52');
check(on1.handle.getOverlayHighlights && on1.handle.getOverlayHighlights().length === 26, 'handle getOverlayHighlights() returns the 26 misaligned columns');
const hiList = (typeof on1.handle.getOverlayHighlights === 'function') ? on1.handle.getOverlayHighlights() : [];
const hiC30 = hiList.filter(function (h) { return h.id === 'C30'; })[0];
const layC30 = baseLayouts[1].columns.filter(function (c) { return c.id === 'C30'; })[0];
check(hiC30 && Math.abs(hiC30.x - layC30.x) < 1e-9 && Math.abs(hiC30.y - layC30.y) < 1e-9, 'getOverlayHighlights() returns MODEL coordinates (same x/y as the layout)', hiC30 ? JSON.stringify(hiC30) : 'missing');

const on2 = renderFloor(2, { overlay: overlayFor(2) });
check(!on2.html.includes('pv-overlay-hi-col'), 'overlay ON (Second): no highlight — every column continues First');
check(on2.legend.includes('All 26 columns continue from the floor below'), 'overlay ON (Second): legend says all continue');

// Draw order: ghosts under the current storey, highlights on top.
const ovIdx = on1.html.indexOf('<g class="pv-overlay"');
const curIdx = on1.html.indexOf('data-col-id="');
const hiIdx = on1.html.indexOf('<g class="pv-overlay-hi"');
check(ovIdx !== -1 && curIdx !== -1 && ovIdx < curIdx, 'draw order: ghost overlay comes BEFORE the current columns (current on top)');
check(hiIdx !== -1 && hiIdx > on1.html.lastIndexOf('data-col-id="'), 'draw order: highlight markers come AFTER the current columns (on top)');
check(on1.html.includes('class="pv-overlay" pointer-events="none"'), 'overlay group is pointer-events none (non-interactive)');
check(on1.html.includes('class="pv-overlay-hi" pointer-events="none"'), 'highlight group is pointer-events none (no new tap target)');

// Y-flip alignment: a ghost column that continues onto the current
// floor lands on exactly the same screen position as the current
// column — same model coordinates, same flip.
const gC27 = ghostTranslate(on2.html, 1, 'C27');
const cC27 = colTranslate(on2.html, 'C27');
check(!!gC27 && !!cC27 && Math.abs(gC27.x - cC27.x) < 1e-9 && Math.abs(gC27.y - cC27.y) < 1e-9, 'Y-flip: Second-view First-ghost C27 coincides exactly with current C27', JSON.stringify({ ghost: gC27, current: cC27 }));
const gC1 = ghostTranslate(on1.html, 0, 'C1');
const layC1 = baseLayouts[0].columns.filter(function (c) { return c.id === 'C1'; })[0];
check(!!gC1 && Math.abs(gC1.x - layC1.x) < 1e-9 && Math.abs(gC1.y - (-layC1.y)) < 1e-9, 'Y-flip: Ground-ghost C1 is drawn at (x, -y) — the flipped render coordinates', JSON.stringify({ ghost: gC1, model: layC1 }));

// setOverlay handle: on/off without a fresh renderPlan.
const tog = renderFloor(1);
check(!tog.html.includes('pv-overlay'), 'setOverlay: starts off');
if (typeof tog.handle.setOverlay === 'function') {
  tog.handle.setOverlay(overlayFor(1));
  check(tog.svg.innerHTML.includes('pv-overlay') && countRe(tog.svg.innerHTML, /pv-overlay-hi-col/g) === 26, 'setOverlay(overlay): overlay + 26 highlights appear');
  tog.handle.setOverlay(null);
  check(!tog.svg.innerHTML.includes('pv-overlay'), 'setOverlay(null): overlay gone, back to the single-storey plan');
} else {
  check(false, 'setOverlay(overlay): overlay + 26 highlights appear (no setOverlay handle)');
  check(false, 'setOverlay(null): overlay gone, back to the single-storey plan (no setOverlay handle)');
}

// Picking with the overlay on (interactive render, First floor).
console.log('-- Part 2b: picking with the overlay on --');
(function () {
  const f = fakeSvg(987, 379);
  let pickedCol = null, pickedRoom = null, pickedBg = 0;
  const handle = A2S.planview.renderPlan(f.svg, flagshipBase.storeys[1], baseLayouts[1], {
    interactive: true, controls: false, height: 379, overlay: overlayFor(1),
    onColumnClick: function (col) { pickedCol = col.id; },
    onRoomClick: function () { pickedRoom = true; },
    onBackgroundClick: function () { pickedBg++; }
  });
  const vp = viewportOf(f.svg.innerHTML);
  check(!!vp, 'pick test: viewport transform parsed', f.svg.innerHTML.slice(0, 120));
  function screenOf(mx, my) { return { x: mx * vp.k + vp.tx, y: -my * vp.k + vp.ty }; }
  function tap(mx, my) {
    const s = screenOf(mx, my);
    const ev = { clientX: s.x, clientY: s.y, button: 0, pointerType: 'mouse', pointerId: 1, preventDefault: function () {} };
    fire(f.svg, 'pointerdown', ev);
    fire(f.svg, 'pointerup', ev);
  }
  const c30 = baseLayouts[1].columns.filter(function (c) { return c.id === 'C30'; })[0];
  tap(c30.x, c30.y);
  check(pickedCol === 'C30', 'overlay ON: tapping the current C30 still opens C30', 'got ' + pickedCol);
  pickedCol = null; pickedRoom = null; pickedBg = 0;
  // Ground C14 exists ONLY on Ground: its ghost position on the
  // First plan has no First column near it (nearest is 1.40 m
  // away) — tapping it must never open a column.
  const gC14 = baseLayouts[0].columns.filter(function (c) { return c.id === 'C14'; })[0];
  tap(gC14.x, gC14.y);
  check(pickedCol === null, 'overlay ON: tapping a ghost-only position (Ground C14) opens NO column', 'got ' + pickedCol);
})();

// ---------- Part 3 — the editor route: the toggle ----------
console.log('-- Part 3: editor route toggle --');
const flag = makeFlagship('p-ov-flag');
A2S.store.saveProject(flag);
let r = renderNav('app/project/:id/editor', 'p-ov-flag');
let ovBtn = r.root.querySelector('[data-plan-overlay]');
check(!!ovBtn, 'editor: the Overlay storeys toggle exists in the plan view');
check(ovBtn && ovBtn.getAttribute('aria-pressed') === 'false', 'editor: overlay is OFF by default (aria-pressed false)');
check(ovBtn && elText(ovBtn).includes('Overlay storeys'), 'editor: the toggle reads "Overlay storeys" in full (not an icon alone)', ovBtn ? elText(ovBtn) : 'no button');
check(ovBtn && ovBtn.querySelector('.material-symbols-outlined') && elText(ovBtn.querySelector('.material-symbols-outlined')) === 'layers', 'editor: the toggle uses the Material Symbol `layers`');
(function () {
  const toolbar = r.root.querySelector('.a2s-plan-zoom');
  check(!!toolbar && !!toolbar.querySelector('[data-plan-overlay]'), 'editor: the toggle sits inside the labelled View tool set (next to Pan/Fit/zoom)');
  check(!!toolbar && toolbar.getAttribute('aria-label') === 'View tools', 'editor: the tool set is the labelled "View tools" toolbar');
  const btnCls = ovBtn ? ovBtn.getAttribute('class') || '' : '';
  check(btnCls.split(/\s+/).indexOf('a2s-btn') !== -1, 'editor: the toggle is a 12px .a2s-btn like the rest of the View set');
})();
let planSvg = r.root.querySelector('[data-plan]');
check(!!planSvg && !planSvg.innerHTML.includes('pv-overlay'), 'editor: overlay off by default — the plan has no ghost storeys');
check(!!planSvg && countRe(planSvg.innerHTML, /data-col-id=/g) === 22, 'editor: Ground plan shows its 22 columns with the overlay off');

// Turn it on: the other two storeys ghost over Ground, no highlight.
if (ovBtn) ovBtn.click();
r = { root: r.root };
ovBtn = r.root.querySelector('[data-plan-overlay]');
check(ovBtn && ovBtn.getAttribute('aria-pressed') === 'true', 'editor: one click turns the overlay ON (aria-pressed true)');
planSvg = r.root.querySelector('[data-plan]');
check(!!planSvg && planSvg.innerHTML.includes('pv-overlay'), 'editor: overlay on — the plan gains the ghost storeys');
check(!!planSvg && countRe(planSvg.innerHTML, /data-overlay-floor="/g) === 2, 'editor: overlay on (Ground) — two ghost storeys');
check(!!planSvg && !planSvg.innerHTML.includes('pv-overlay-hi-col'), 'editor: overlay on (Ground) — no highlight, Ground has no storey below');
const legendEl = r.root.querySelector('.a2s-legend');
check(!!legendEl && elText(legendEl).includes('First floor — ghosted overlay'), 'editor: legend names the First ghosted storey', legendEl ? elText(legendEl).slice(0, 300) : 'no legend');
// The toggle is a view setting, not model data.
const stored = A2S.store.getProject('p-ov-flag');
check(!!stored && !('overlayStoreys' in stored), 'editor: toggling the overlay writes NOTHING to the stored project');
check(JSON.stringify(stored).indexOf('overlayStoreys') === -1, 'editor: the stored project JSON carries no overlay flag');

// Switch to First floor with the overlay still on: 26 highlights.
const firstTab = r.root.querySelector('[data-floor="1"]');
check(!!firstTab, 'editor: the First storey tab exists');
if (firstTab) firstTab.click();
ovBtn = r.root.querySelector('[data-plan-overlay]');
check(ovBtn && ovBtn.getAttribute('aria-pressed') === 'true', 'editor: the overlay stays ON across a storey switch (per-session view setting)');
planSvg = r.root.querySelector('[data-plan]');
check(!!planSvg && countRe(planSvg.innerHTML, /pv-overlay-hi-col/g) === 26, 'editor: overlay on (First) — 26 highlight markers', planSvg ? 'got ' + countRe(planSvg.innerHTML, /pv-overlay-hi-col/g) : 'no svg');
const legend1 = r.root.querySelector('.a2s-legend');
check(!!legend1 && elText(legend1).includes('26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'editor: First-floor legend states the 26 / 7 / 19 split', legend1 ? elText(legend1).slice(0, 400) : 'no legend');
// Turn it off again: back to the single-storey plan.
if (ovBtn) ovBtn.click();
ovBtn = r.root.querySelector('[data-plan-overlay]');
check(ovBtn && ovBtn.getAttribute('aria-pressed') === 'false', 'editor: second click turns the overlay OFF');
planSvg = r.root.querySelector('[data-plan]');
check(!!planSvg && !planSvg.innerHTML.includes('pv-overlay'), 'editor: overlay off — the plan is the single-storey plan again');
check(!!planSvg && countRe(planSvg.innerHTML, /data-col-id=/g) === 26, 'editor: overlay off (First) — the 26 current columns still draw');

// 390px: the View toolbar is flex + nowrap, and nothing hides the toggle.
// (Worker 11, 1 Jan 2027, M4/C2 + C9: the toolbar no longer wraps — a
// wrapped toolbar cost the worksheet a second 40 px row at 629/390 px;
// it scrolls sideways instead, same pattern as the ribbon tabs row,
// and the Overlay toggle stays reachable by scrolling the toolbar.)
const css = styleText();
check(cascadeProp(css, '.a2s-plan-zoom', 390, 'display') === 'flex', 'editor: the View toolbar is flex at 390px');
check(cascadeProp(css, '.a2s-plan-zoom', 390, 'flex-wrap') === 'nowrap', 'editor: the View toolbar is one nowrap row at 390px (Worker 11, 1 Jan 2027 — it scrolls sideways instead of wrapping to a second row)');
check(css.indexOf('data-plan-overlay') === -1 && mainCss.indexOf('data-plan-overlay') === -1, 'editor: no stylesheet rule targets the toggle (nothing hides it at any width)');

// Moved-column consistency (the known movedColumns quirk, NOT fixed
// here): a C30 move is keyed by id, so it shows moved on every
// floor — the ghost must agree with the plan, not disagree.
console.log('-- Part 3b: overlay reads the same effective data as the plan --');
(function () {
  const c30 = baseLayouts[1].columns.filter(function (c) { return c.id === 'C30'; })[0];
  const moved = { x: Math.round((c30.x + 0.5) * 100) / 100, y: c30.y };
  const flag2 = makeFlagship('p-ov-flag2');
  flag2.overrides = { movedColumns: {} };
  flag2.overrides.movedColumns.C30 = moved;
  A2S.store.saveProject(flag2);
  const rr = renderNav('app/project/:id/editor', 'p-ov-flag2');
  // Default floor is Ground: turn the overlay on, then go to Second.
  let b = rr.root.querySelector('[data-plan-overlay]');
  check(!!b, 'moved-column test: toggle exists on the moved project');
  if (b) b.click();
  const tab2 = rr.root.querySelector('[data-floor="2"]');
  check(!!tab2, 'moved-column test: Second tab exists');
  if (tab2) tab2.click();
  const svg2 = rr.root.querySelector('[data-plan]');
  check(!!svg2, 'moved-column test: plan svg exists on Second');
  const html2 = svg2 ? svg2.innerHTML : '';
  const cur = colTranslate(html2, 'C30');
  const gh = ghostTranslate(html2, 1, 'C30');
  check(!!cur && Math.abs(cur.x - moved.x) < 1e-9 && Math.abs(cur.y - (-moved.y)) < 1e-9, 'moved-column: the current Second C30 draws at the MOVED position', JSON.stringify({ current: cur, moved: moved }));
  check(!!gh && !!cur && Math.abs(gh.x - cur.x) < 1e-9 && Math.abs(gh.y - cur.y) < 1e-9, 'moved-column: the First-ghost C30 agrees exactly with the current C30 (overlay reads the same effective data)', JSON.stringify({ ghost: gh, current: cur }));
})();

// ---------- Part 4 — Worker 9 follow-up, 1 Jan 2027 (J1) ----------
// The live re-check found the overlay worked but (1) the legend
// showed no count, (2) the "!" badges were tiny, (3) OFF left the
// C1–C22 "stops below" labels behind. Root causes proven from the
// code: the count was appended LAST in the wrapping legend (below
// the visible first row live); the badge was a fixed 0.17 m model
// size (8.6 px desktop, 3.3 px at 390 px); the "stops below" labels
// are the ENGINE's discontinued ghosts, drawn in every upper-floor
// render regardless of the overlay. Fix (planview.js): the count is
// the FIRST full-width legend line; the badge is 16 px / 12 px in
// screen px from the live scale; discontinued ghosts draw only
// while the overlay is on. Full proof (69 checks, fail-before) in
// test/verify-fix-round2-w9.cjs — these pins keep the behaviour
// pinned here too.
console.log('-- Part 4: Worker 9 — count first, legible badges, clean OFF --');
function badgePxW9(html) {
  const vp = viewportOf(html);
  if (!vp) return null;
  const out = [];
  const re = /<g class="pv-overlay-hi-col"[^>]*>[\s\S]*?<circle[^>]*r="([\d.]+)"[^>]*\/>[\s\S]*?<text[^>]*font-size="([\d.]+)"[^>]*>!<\/text>/g;
  let m;
  while ((m = re.exec(html))) out.push({ d: parseFloat(m[1]) * 2 * vp.k, f: parseFloat(m[2]) * vp.k });
  return { k: vp.k, badges: out };
}
check(on1.legend.indexOf('26 columns with no column below') !== -1 && on1.legend.indexOf('26 columns with no column below') < on1.legend.indexOf('Continuing column'), 'Worker 9: First-floor legend count is the FIRST line, before the static entries');
(function () {
  const f = fakeSvg(348, 379);
  const h = A2S.planview.renderPlan(f.svg, flagshipBase.storeys[1], baseLayouts[1], { interactive: false, controls: true, height: 379, overlay: overlayFor(1) });
  const lg = f.wrap.querySelector('.a2s-legend');
  const lt = lg ? elText(lg) : '';
  check(lt.includes('26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'Worker 9: 390px legend states the 26 / 7 / 19 split');
  check(lt.indexOf('26 columns with no column below') < lt.indexOf('Continuing column'), 'Worker 9: 390px legend count is FIRST');
  const bm = badgePxW9(f.svg.innerHTML);
  check(!!bm && bm.badges.length === 26 && bm.badges.every(function (b) { return Math.abs(b.d - 16) <= 0.6 && Math.abs(b.f - 12) <= 0.6; }), 'Worker 9: 390px badges are 16 px / 12 px (was 3.3 px / 2.5 px)', bm ? 'k=' + bm.k.toFixed(2) : 'no metrics');
})();
(function () {
  const bm = badgePxW9(on1.html);
  check(!!bm && bm.badges.length === 26 && bm.badges.every(function (b) { return Math.abs(b.d - 16) <= 0.6 && Math.abs(b.f - 12) <= 0.6; }), 'Worker 9: desktop badges are 16 px / 12 px (was 8.6 px / 6.6 px)', bm ? 'k=' + bm.k.toFixed(2) : 'no metrics');
})();
check(countRe(off1.html, /data-ghost-id=/g) === 0, 'Worker 9: overlay OFF — ZERO discontinued ghosts (was 22)', 'got ' + countRe(off1.html, /data-ghost-id=/g));
check(countRe(off1.html, />stops below</g) === 0, 'Worker 9: overlay OFF — ZERO "stops below" labels in the SVG (was 22)', 'got ' + countRe(off1.html, />stops below</g));
check(countRe(on1.html, /data-ghost-id=/g) === 22, 'Worker 9: overlay ON (First) — the 22 discontinued ghosts still draw (moved under the overlay, not deleted)');

console.log('\n' + passes + ' passed, ' + failures + ' failed');
if (failures) process.exit(1);
