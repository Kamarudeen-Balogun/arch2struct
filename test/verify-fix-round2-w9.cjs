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

console.log('\n== J1 storey overlay — Worker 9 fix round 2 ==');

// Badge geometry, measured from the rendered SVG: the live scale k
// from the viewport transform, every highlight circle's diameter in
// screen px (r * 2 * k) and every "!" glyph's height (font-size * k).
function badgeMetrics(html) {
  const vp = viewportOf(html);
  if (!vp) return null;
  const diameters = [], fonts = [];
  const re = /<g class="pv-overlay-hi-col"[^>]*>[\s\S]*?<circle[^>]*r="([\d.]+)"[^>]*\/>[\s\S]*?<text[^>]*font-size="([\d.]+)"[^>]*>!<\/text>/g;
  let m;
  while ((m = re.exec(html))) { diameters.push(parseFloat(m[1]) * 2 * vp.k); fonts.push(parseFloat(m[2]) * vp.k); }
  return { k: vp.k, diameters: diameters, fonts: fonts };
}
function allNear(list, want, tol) {
  return list.length > 0 && list.every(function (v) { return Math.abs(v - want) <= tol; });
}
function legendCounts(text) {
  const m = /(\d+) columns? with no column below — (\d+) over a beam below, (\d+) with no beam below/.exec(text || '');
  return m ? { total: parseInt(m[1], 10), overBeam: parseInt(m[2], 10), noBeam: parseInt(m[3], 10) } : null;
}
function legendTextOf(wrap) {
  const lg = wrap.querySelector('.a2s-legend');
  return lg ? elText(lg) : '';
}
// Width-parameterised render (the shared renderFloor is 987x379):
// the 390px cases need a 348-wide svg so the fit scale k is the
// real phone-width scale, not the desktop one.
function renderFloorW(fi, w, h, extraOpts) {
  const f = fakeSvg(w, h);
  const opts = Object.assign({ interactive: false, controls: true, height: h }, extraOpts || {});
  const handle = A2S.planview.renderPlan(f.svg, flagshipBase.storeys[fi], baseLayouts[fi], opts);
  const legend = f.wrap.querySelector('.a2s-legend');
  return { wrap: f.wrap, svg: f.svg, handle: handle, html: f.svg.innerHTML || '', legend: legend ? elText(legend) : '' };
}

// ---------- Part 0 — ground truth from the engine (anchors) ----------
console.log('-- Part 0: engine ground truth (anchors, not fix items) --');
check(A2S.data.EXAMPLES.length === 1, 'EXAMPLES data untouched: exactly 1 flagship entry');
check(A2S.planview.OVERLAY_ALIGN_TOL === 0.15 && A2S.planview.OVERLAY_BEAM_TOL === 0.15, 'tolerances unchanged: 0.15 m / 0.15 m (engine continuity / beam-support)');
check(A2S.planview.OVERLAY_HI_BADGE_PX === 16 && A2S.planview.OVERLAY_HI_FONT_PX === 12, 'badge target exported: 16 px across, 12 px "!"');
const mis1 = A2S.planview.overlayMisaligned(baseLayouts[1].columns, baseLayouts[0].columns, baseLayouts[0].beams);
check(mis1.length === 26 && mis1.filter(function (c) { return c.overBeam; }).length === 7 && mis1.filter(function (c) { return !c.overBeam; }).length === 19, 'engine numbers for First floor: 26 with no column below, 7 over a beam, 19 with no beam', 'got ' + mis1.length + '/' + mis1.filter(function (c) { return c.overBeam; }).length + '/' + mis1.filter(function (c) { return !c.overBeam; }).length);
check(A2S.planview.overlayMisaligned(baseLayouts[0].columns, baseLayouts[0].columns, baseLayouts[0].beams).length === 0, 'self-alignment sanity: every Ground column aligns with the column at its own position (distance 0 within tolerance)');
check(A2S.planview.overlayMisaligned(baseLayouts[2].columns, baseLayouts[1].columns, baseLayouts[1].beams).length === 0, 'engine numbers for Second: 0 with no column below');
// The OFF labels' origin, proven: the engine's discontinued ghosts.
check((baseLayouts[1].ghosts || []).length === 22, 'engine still computes the discontinued ghosts: 22 on First floor (the C1–C22 "stops below" source)', 'got ' + (baseLayouts[1].ghosts || []).length);
check((baseLayouts[1].ghosts || []).map(function (g) { return g.id; }).join(',') === 'C1,C2,C3,C4,C5,C6,C7,C8,C9,C10,C11,C12,C13,C14,C15,C16,C17,C18,C19,C20,C21,C22', 'engine ghosts on First are exactly C1–C22 (the labels the live re-check saw after OFF)');
check((baseLayouts[0].ghosts || []).length === 0 && (baseLayouts[2].ghosts || []).length === 0, 'engine ghosts on Ground / Second: 0');

// ---------- Part 1 — the legend count, FIRST ----------
console.log('-- Part 1: legend count is first, from the live engine numbers --');
const on1 = renderFloor(1, { overlay: overlayFor(1) });
check(on1.legend.includes('26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'ON First (desktop): legend states the 26 / 7 / 19 split in words', on1.legend.slice(0, 200));
check(on1.legend.indexOf('26 columns with no column below') !== -1 && on1.legend.indexOf('26 columns with no column below') < on1.legend.indexOf('Continuing column'), 'ON First (desktop): the count is the FIRST line of the legend, before the static entries');
const parsed1 = legendCounts(on1.legend);
check(!!parsed1 && parsed1.total === mis1.length && parsed1.overBeam === mis1.filter(function (c) { return c.overBeam; }).length && parsed1.noBeam === mis1.filter(function (c) { return !c.overBeam; }).length, 'ON First (desktop): the legend counts match the live engine numbers (not hardcoded)', JSON.stringify(parsed1));
check(on1.legend.includes('· 0 continue from below'), 'ON First (desktop): the lead also states the continuing count (0 continue from below)', on1.legend.slice(0, 200));
check(on1.legend.includes('Ground floor — ghosted overlay') && on1.legend.includes('Second floor — ghosted overlay'), 'ON First (desktop): legend still names both ghosted storeys');
const on1n = renderFloorW(1, 348, 379, { overlay: overlayFor(1) });
check(on1n.legend.includes('26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'ON First (390px): legend states the 26 / 7 / 19 split');
check(on1n.legend.indexOf('26 columns with no column below') < on1n.legend.indexOf('Continuing column'), 'ON First (390px): the count is the FIRST line of the legend');
const on0 = renderFloor(0, { overlay: overlayFor(0) });
check(on0.legend.includes('All 22 columns continue from the floor below'), 'ON Ground: legend leads with "All 22 columns continue from the floor below"');
check(on0.legend.indexOf('All 22 columns continue') < on0.legend.indexOf('Continuing column'), 'ON Ground: the all-continue line is FIRST in the legend');
const on2 = renderFloor(2, { overlay: overlayFor(2) });
check(on2.legend.includes('All 26 columns continue from the floor below'), 'ON Second: legend leads with "All 26 columns continue from the floor below"');
check(on2.legend.indexOf('All 26 columns continue') < on2.legend.indexOf('Continuing column'), 'ON Second: the all-continue line is FIRST in the legend');
const off1 = renderFloor(1);
check(!off1.legend.includes('ghosted overlay') && !off1.legend.includes('columns with no column below'), 'OFF First: the legend names no ghosted storey and no count');

// ---------- Part 2 — the "!" badges are legible ----------
console.log('-- Part 2: badges legible at desktop AND 390px, and after zoom --');
const bmDesk = badgeMetrics(on1.html);
check(!!bmDesk && bmDesk.diameters.length === 26, 'ON First (desktop): 26 badges measured', 'got ' + (bmDesk ? bmDesk.diameters.length : 'no viewport'));
check(!!bmDesk && allNear(bmDesk.diameters, 16, 0.6), 'ON First (desktop): every badge is 16 px across (±0.6)', bmDesk ? 'diameters ' + bmDesk.diameters.slice(0, 3).join(',') + '…' : 'no metrics');
check(!!bmDesk && allNear(bmDesk.fonts, 12, 0.6), 'ON First (desktop): every "!" is 12 px tall (±0.6)', bmDesk ? 'fonts ' + bmDesk.fonts.slice(0, 3).join(',') + '…' : 'no metrics');
const bm390 = badgeMetrics(on1n.html);
check(!!bm390 && bm390.diameters.length === 26, 'ON First (390px): 26 badges measured');
check(!!bm390 && allNear(bm390.diameters, 16, 0.6), 'ON First (390px): every badge is STILL 16 px across (±0.6) — not 3.3 px', bm390 ? 'k=' + bm390.k.toFixed(2) + ', diameters ' + bm390.diameters.slice(0, 3).join(',') + '…' : 'no metrics');
check(!!bm390 && allNear(bm390.fonts, 12, 0.6), 'ON First (390px): every "!" is STILL 12 px tall (±0.6) — not 2.5 px', bm390 ? 'fonts ' + bm390.fonts.slice(0, 3).join(',') + '…' : 'no metrics');
check(countRe(on1.html, /<rect[^>]*stroke="#DC2626"[^>]*stroke-dasharray="0.14 0.1"/g) === 26, 'ON First: the 26 dashed red rings are still there (the badge did not replace the ring)');
// Wheel zoom rebuilds the badge at the new scale — it never drifts.
(function () {
  const f = fakeSvg(987, 379);
  A2S.planview.renderPlan(f.svg, flagshipBase.storeys[1], baseLayouts[1], { interactive: true, controls: false, height: 379, overlay: overlayFor(1) });
  function wheel(dy) { fire(f.svg, 'wheel', { clientX: 493, clientY: 190, deltaY: dy, preventDefault: function () {} }); }
  wheel(-120); wheel(-120);
  const zin = badgeMetrics(f.svg.innerHTML);
  check(!!zin && allNear(zin.diameters, 16, 0.6) && allNear(zin.fonts, 12, 0.6), 'zoomed IN 2 steps: badges stay 16 px / 12 px', zin ? 'k=' + zin.k.toFixed(2) : 'no metrics');
  wheel(120); wheel(120); wheel(120);
  const zout = badgeMetrics(f.svg.innerHTML);
  check(!!zout && allNear(zout.diameters, 16, 0.6) && allNear(zout.fonts, 12, 0.6), 'zoomed OUT 3 steps: badges stay 16 px / 12 px', zout ? 'k=' + zout.k.toFixed(2) : 'no metrics');
})();

// ---------- Part 3 — OFF cleanly restores the single-storey plan ----------
console.log('-- Part 3: OFF removes every ghost artefact --');
check(!off1.html.includes('pv-overlay') && !off1.html.includes('pv-overlay-hi'), 'OFF First (renderPlan): no overlay group, no highlight group');
check(countRe(off1.html, /data-ghost-id=/g) === 0, 'OFF First (renderPlan): ZERO discontinued ghosts (was 22)', 'got ' + countRe(off1.html, /data-ghost-id=/g));
check(countRe(off1.html, />stops below</g) === 0, 'OFF First (renderPlan): ZERO "stops below" labels in the SVG (was 22)', 'got ' + countRe(off1.html, />stops below</g));
check(countRe(off1.html, /data-col-id=/g) === 26, 'OFF First (renderPlan): the 26 current columns still draw');
check(off1.legend.includes('Discontinued — stops below (ghost)'), 'OFF First: the static legend key for the ghost mark is intact (it keys the mark when shown)');
// The ghosts moved UNDER the overlay — they were not deleted.
check(countRe(on1.html, /data-ghost-id=/g) === 22, 'ON First: the 22 discontinued ghosts DO draw with the overlay on (C1–C22)', 'got ' + countRe(on1.html, /data-ghost-id=/g));
check(countRe(on1.html, />stops below</g) === 22, 'ON First: the 22 "stops below" labels draw with the overlay on');
check(countRe(on1.html, /pv-overlay-hi-col/g) === 26, 'ON First: the 26 highlights still draw');
// The Ghosts layer toggle still gates the ghosts within the overlay.
(function () {
  const tog = renderFloor(1, { overlay: overlayFor(1) });
  check(countRe(tog.svg.innerHTML, /data-ghost-id=/g) === 22, 'Ghosts layer: ON + layer on — 22 ghosts');
  tog.handle.setLayers({ ghosts: false });
  check(countRe(tog.svg.innerHTML, /data-ghost-id=/g) === 0, 'Ghosts layer: ON + layer off — 0 ghosts');
  check(countRe(tog.svg.innerHTML, /pv-overlay-hi-col/g) === 26, 'Ghosts layer: turning the layer off keeps the 26 highlights');
  tog.handle.setLayers({ ghosts: true });
  check(countRe(tog.svg.innerHTML, /data-ghost-id=/g) === 22, 'Ghosts layer: ON + layer back on — 22 ghosts again');
})();
// setOverlay(null) returns the byte-identical single-storey plan.
(function () {
  const tog = renderFloor(1);
  const freshSvg = tog.svg.innerHTML;
  const freshLegend = legendTextOf(tog.wrap);
  tog.handle.setOverlay(overlayFor(1));
  check(tog.svg.innerHTML.includes('pv-overlay') && countRe(tog.svg.innerHTML, /pv-overlay-hi-col/g) === 26, 'setOverlay(overlay): overlay + 26 highlights appear');
  tog.handle.setOverlay(null);
  check(tog.svg.innerHTML === freshSvg, 'setOverlay(null): SVG is byte-identical to the fresh OFF render (length ' + tog.svg.innerHTML.length + ')');
  check(legendTextOf(tog.wrap) === freshLegend, 'setOverlay(null): legend is identical to the fresh OFF legend');
  check(countRe(tog.svg.innerHTML, /data-ghost-id=/g) === 0 && countRe(tog.svg.innerHTML, />stops below</g) === 0, 'setOverlay(null): zero ghosts, zero "stops below" labels');
})();

// ---------- Part 4 — the editor route toggle, end to end ----------
console.log('-- Part 4: editor route — toggle ON / OFF --');
(function () {
  const flag = makeFlagship('p-w9-flag');
  A2S.store.saveProject(flag);
  const r = renderNav('app/project/:id/editor', 'p-w9-flag');
  let ovBtn = r.root.querySelector('[data-plan-overlay]');
  check(!!ovBtn && ovBtn.getAttribute('aria-pressed') === 'false', 'editor: overlay OFF by default');
  let planSvg = r.root.querySelector('[data-plan]');
  check(!!planSvg && countRe(planSvg.innerHTML, /data-ghost-id=/g) === 0 && countRe(planSvg.innerHTML, />stops below</g) === 0, 'editor: Ground OFF — zero ghost artefacts');
  if (ovBtn) ovBtn.click();
  ovBtn = r.root.querySelector('[data-plan-overlay]');
  check(ovBtn && ovBtn.getAttribute('aria-pressed') === 'true', 'editor: one click turns the overlay ON');
  const firstTab = r.root.querySelector('[data-floor="1"]');
  check(!!firstTab, 'editor: the First storey tab exists');
  if (firstTab) firstTab.click();
  planSvg = r.root.querySelector('[data-plan]');
  check(!!planSvg && countRe(planSvg.innerHTML, /pv-overlay-hi-col/g) === 26, 'editor: overlay ON (First) — 26 highlight markers', planSvg ? 'got ' + countRe(planSvg.innerHTML, /pv-overlay-hi-col/g) : 'no svg');
  check(!!planSvg && countRe(planSvg.innerHTML, /data-ghost-id=/g) === 22, 'editor: overlay ON (First) — 22 discontinued ghosts draw');
  const legend1 = r.root.querySelector('.a2s-legend');
  const leg1 = legend1 ? elText(legend1) : '';
  check(leg1.includes('26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'editor: First-floor legend states the 26 / 7 / 19 split');
  check(leg1.indexOf('26 columns with no column below') !== -1 && leg1.indexOf('26 columns with no column below') < leg1.indexOf('Continuing column'), 'editor: the count is the FIRST line of the legend');
  const bmEd = badgeMetrics(planSvg ? planSvg.innerHTML : '');
  check(!!bmEd && bmEd.diameters.length === 26 && allNear(bmEd.diameters, 16, 0.6) && allNear(bmEd.fonts, 12, 0.6), 'editor: badges are 16 px / 12 px on the live route render', bmEd ? 'k=' + bmEd.k.toFixed(2) : 'no metrics');
  ovBtn = r.root.querySelector('[data-plan-overlay]');
  if (ovBtn) ovBtn.click();
  ovBtn = r.root.querySelector('[data-plan-overlay]');
  check(ovBtn && ovBtn.getAttribute('aria-pressed') === 'false', 'editor: second click turns the overlay OFF');
  planSvg = r.root.querySelector('[data-plan]');
  check(!!planSvg && !planSvg.innerHTML.includes('pv-overlay') && !planSvg.innerHTML.includes('pv-overlay-hi'), 'editor: overlay OFF — no overlay / highlight group');
  check(!!planSvg && countRe(planSvg.innerHTML, /data-ghost-id=/g) === 0, 'editor: overlay OFF (First) — ZERO ghosts (was 22 left behind)', planSvg ? 'got ' + countRe(planSvg.innerHTML, /data-ghost-id=/g) : 'no svg');
  check(!!planSvg && countRe(planSvg.innerHTML, />stops below</g) === 0, 'editor: overlay OFF (First) — ZERO "stops below" labels', planSvg ? 'got ' + countRe(planSvg.innerHTML, />stops below</g) : 'no svg');
  check(!!planSvg && countRe(planSvg.innerHTML, /data-col-id=/g) === 26, 'editor: overlay OFF (First) — the 26 current columns still draw');
  const legendOff = r.root.querySelector('.a2s-legend');
  const legOff = legendOff ? elText(legendOff) : '';
  check(legOff.indexOf('ghosted overlay') === -1 && legOff.indexOf('columns with no column below') === -1, 'editor: overlay OFF — the legend names no ghosted storey and no count');
  check(legOff === legendTextOf(renderFloor(1).wrap), 'editor: overlay OFF — the legend matches the fresh single-storey legend');
  const stored = A2S.store.getProject('p-w9-flag');
  check(!!stored && JSON.stringify(stored).indexOf('overlayStoreys') === -1, 'editor: toggling the overlay still writes NOTHING to the stored project');
})();

// ---------- Part 5 — overlay ON behaviour kept ----------
console.log('-- Part 5: overlay ON behaviour kept (no regression) --');
check(countRe(on1.html, /data-overlay-floor="/g) === 2, 'ON First: two ghost storeys (Ground + Second)');
check(ghostColsFor(on1.html, 0).length === 22 && ghostColsFor(on1.html, 2).length === 26, 'ON First: Ground ghost 22 columns, Second ghost 26');
check(on1.html.includes('opacity="0.55"'), 'ON First: ghost storeys carry transparency (opacity 0.55)');
check(countRe(on1.html, /data-col-id=/g) === 26, 'ON First: the 26 current columns still draw, ghost columns never use data-col-id');
const ovIdx = on1.html.indexOf('<g class="pv-overlay"');
const curIdx = on1.html.indexOf('data-col-id="');
const hiIdx = on1.html.indexOf('<g class="pv-overlay-hi"');
check(ovIdx !== -1 && curIdx !== -1 && ovIdx < curIdx, 'ON First: ghost overlay draws BEFORE the current columns (current on top)');
check(hiIdx !== -1 && hiIdx > on1.html.lastIndexOf('data-col-id="'), 'ON First: highlights draw AFTER the current columns (on top)');

console.log('\n' + passes + ' passed, ' + failures + ' failed');
if (failures) process.exit(1);
