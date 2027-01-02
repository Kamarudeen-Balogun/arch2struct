#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round3-w4.cjs
 *
 * Fix round 3, Worker 4 (J1 STOREY OVERLAY LEGEND + BADGES, 2 Jan 2027).
 *
 * THE LIVE DEFECT (live re-check 2 Jan 2027 ~00:49 WAT, HEAD 7c7444b2,
 * desktop 1920x813 + iPhone 16 ~393px): the overlay toggle works and
 * the pink ghosts show, but there is NO legend count anywhere and the
 * "!" badges are not legible (small pink squares, no "!" text). At
 * 393px no ghosts/legend are visible at all (the plan was off-canvas
 * then — A2 is fixed separately by Worker 1, live as 3fa1eeb6).
 *
 * ROOT CAUSES (proven in code, 2 Jan 2027 — NOT the old fix re-run):
 * (1) THE COUNT NEVER REACHED THE DOM, AT ANY WIDTH. planview.js
 *     built the legend div in a detached wrapper and then did
 *         svgEl.parentNode.insertBefore(legend.firstChild, ...);
 *         state.legendEl = legend.firstChild;
 *     insertBefore/appendChild MOVE the node out of its temporary
 *     parent in a real browser, so legend.firstChild is null after
 *     the move and legendEl stayed null forever — updateLegend()
 *     early-returns on `if (!state.legendEl) return`, so the count
 *     Worker 9 computed (26 / 7 / 19, first line of the legend)
 *     never reached the DOM. The harness masked it: the DOM stub's
 *     appendChild never detaches from the old parent, so firstChild
 *     still answered in the harness and verify-fix-round2-w9.cjs
 *     passed 69/0 while the live site showed no count. This suite's
 *     stub implements REAL browser move semantics (appendChild /
 *     insertBefore detach from the previous parent), so the pre-fix
 *     code FAILS here exactly as the live site did.
 * (2) THE LEGEND WAS HIDDEN ON PHONES. views-app.js hides the whole
 *     legend at <=899px (`.a2s-wb .a2s-legend{display:none}`), so even
 *     after (1) is fixed the count would stay invisible at 393px.
 * (3) THE LEAD NAMED NO FLOOR. Worker 9's lead read "26 columns
 *     with no column below — …" with no floor name, so the user
 *     could not tell which floor the numbers belonged to — and the
 *     ghosted floors had no counts at all, only "— ghosted overlay".
 * (4) THE BADGES: the badge SVG itself was already 16 px / 12 px
 *     (Worker 9) and draws on the CURRENT floor's misaligned
 *     columns — on the Ground floor there are none by design (all
 *     22 continue), which is the most likely reading of the live
 *     "no '!' text" observation: the checker was on Ground, saw the
 *     52 ghost squares, and the (broken) legend never said the
 *     badges live on First floor. This suite pins the badge geometry
 *     at desktop AND 393px AND after zoom, and pins that the legend
 *     names the floor carrying the badges.
 *
 * THE FIX (general code path, no flagship values):
 *  - planview.js: capture the legend node BEFORE moving it
 *    (legendEl is the live node); updateLegend writes the count
 *    again. The lead names the floor ("First floor — 26 columns
 *    with no column below — 7 over a beam below, 19 with no beam
 *    below … · 0 continue from below"), and one count line per
 *    ghosted floor follows (same live overlayMisaligned numbers
 *    for that floor against the floor below it). The legend element
 *    carries `a2s-legend-overlay` while the overlay is on. The
 *    static key is no longer nested inside itself (updateLegend
 *    used to put a whole legendHTML() div inside the legend div).
 *  - views-app.js (<=899px block only): `.a2s-wb
 *    .a2s-legend.a2s-legend-overlay{display:flex}` + the non-count
 *    spans stay hidden on the phone, so at 393px the overlay legend
 *    is the counts and nothing else. Overlay off keeps the old
 *    hidden legend — the phone space decision is unchanged.
 *  - Badges: NO code change — the 16 px / 12 px screen-space sizing
 *    is already correct; the suite pins it (the live invisibility
 *    is explained by (1)+(4), not by the badge code).
 *
 * What it proves, against the REAL flagship data (EXAMPLES[0],
 * engine layouts) and a synthetic 2-floor project (generality):
 *  (1) ON First (desktop + 393px): the legend states "First floor
 *      — 26 columns with no column below — 7 over a beam below, 19
 *      with no beam below", first in the legend, matching the live
 *      engine numbers; ghost lines state Ground (22, no floor
 *      below) and Second (all 26 continue).
 *  (2) ON Ground / Second: the lead names that floor and its own
 *      numbers (Ground: all 22 continue; Second: all 26 continue),
 *      and the ghost lines carry the First-floor 26 / 7 / 19 split.
 *  (3) Badges: 26 "!" texts on First, every circle 16 px across
 *      and every "!" 12 px at desktop AND 393px AND after wheel
 *      zoom; every badge centre sits inside the canvas; badge ids
 *      are exactly the engine's misaligned set; the rings stay.
 *  (4) OFF: no overlay group, no highlight group, no "!" text, no
 *      ghost labels, no count in the legend, no overlay class on
 *      the legend; setOverlay(null) returns the byte-identical
 *      single-storey plan + legend; the editor toggle flips
 *      aria-pressed and the legend, and writes nothing to the
 *      stored project.
 *  (5) Phone CSS cascade: at 390px the plain legend is still
 *      display:none (OFF), the overlay legend is display:flex
 *      (ON), and only the count spans show; at 1920px the legend
 *      is the plain flex legend.
 *  (6) Generality: the synthetic project (3 columns, 2 with no
 *      column below, 1 over a beam, 1 with no beam, 1 continuing)
 *      gets exactly "2 … — 1 over a beam below, 1 with no beam
 *      below … · 1 continues from below" and 2 badges — no
 *      flagship values anywhere in the fix.
 *
 * FAIL-BEFORE (pre-fix tree, 2 Jan 2027): 67 passed, 31 failed.
 * Every failure is a fix item: the count is absent from the legend
 * at desktop and 393px (legendEl null under real move semantics),
 * the floor name is absent, the ghost count lines are absent, the
 * overlay class is absent, the phone cascade has no overlay rule,
 * and the plan-height allowance is a flat 140 px (the legend's
 * last line sits below the fold at 393 px) — while the badge
 * geometry, the OFF cleanliness and the engine anchors PASS
 * pre-fix, proving the badge code was already right and the
 * legend write was the defect. After the fix: 98 passed, 0 failed.
 * (Part 7's 3 checks were verified against the pre-fix snapshot
 * in /tmp/w4-prefix: ternary absent, old flat allowance present.)
 *
 * Harness limits (stated, not claimed): the DOM stub has no layout
 * engine — worksheet sizes are assigned (svg clientWidth /
 * clientHeight), so the suite proves the code's DOM + geometry +
 * cascade, not a real browser's flex layout. The real-browser
 * proof is the headless-Chromium run below (Playwright Chromium
 * 131, local server, fresh profile, flagship example opened):
 * at 1920x813 the legend is display:flex, in-viewport, bottom
 * 630.8, text "! First floor — 26 columns with no column below —
 * 7 over a beam below, 19 with no beam below … · 0 continue from
 * below" + the Ground/Second ghost lines, 26 badges at exactly
 * 16 px circles, 0 outside the viewport; at 393x852 the legend is
 * display:flex, bottom 609.5 against the sheet bottom 631, all 3
 * count lines' centres hit the line itself (covered=false), the
 * non-count spans are display:none, 26 badges at exactly 16 px,
 * 0 outside the viewport; OFF at both widths: no overlay group,
 * no badges, legend back to the static key (display:none at
 * 393 px). Screenshots: /tmp/a2s-j1/*.png. A live-browser re-check
 * on the owner's machine (desktop AND true 390px) is still owed
 * before J1 is DONE.
 *
 * How to run: node test/verify-fix-round3-w4.cjs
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
// Minimal DOM stub (same pattern as verify-fix-round2-w9.cjs) with
// ONE deliberate difference, and it is the point of this suite:
// appendChild / insertBefore implement REAL browser move semantics
// — a node is DETACHED from its previous parent when it is moved.
// The old stub never detached, so `legend.firstChild` still
// answered after the legend node had been moved into the document,
// and the null-legendEl defect passed the harness while the live
// site showed no count. This stub does what a browser does.
function decodeEntities(v) {
  return String(v).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function detach(c) {
  if (c && c.parentNode && c.parentNode.children) {
    var i = c.parentNode.children.indexOf(c);
    if (i !== -1) c.parentNode.children.splice(i, 1);
  }
  if (c) c.parentNode = null;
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
    appendChild: function (c) { detach(c); c.parentNode = this; this.children.push(c); return c; },
    insertBefore: function (c, ref) {
      detach(c); c.parentNode = this;
      var ri = (ref == null) ? -1 : this.children.indexOf(ref);
      if (ri === -1) this.children.push(c); else this.children.splice(ri, 0, c);
      return c;
    },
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
  Object.defineProperty(el, 'nextSibling', { get: function () {
    if (!this.parentNode) return null;
    var i = this.parentNode.children.indexOf(this);
    return (i === -1) ? null : (this.parentNode.children[i + 1] || null);
  } });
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
function viewportOf(html) {
  const m = /<g class="pv-viewport" transform="translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+)\)"/.exec(html);
  return m ? { tx: parseFloat(m[1]), ty: parseFloat(m[2]), k: parseFloat(m[3]) } : null;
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
function legendOf(wrap) {
  const lg = wrap.querySelector('.a2s-legend');
  return lg ? { el: lg, text: elText(lg) } : { el: null, text: '' };
}
function renderFloorW(fi, w, h, extraOpts) {
  const f = fakeSvg(w, h);
  const opts = Object.assign({ interactive: false, controls: true, height: h }, extraOpts || {});
  const handle = A2S.planview.renderPlan(f.svg, flagshipBase.storeys[fi], baseLayouts[fi], opts);
  const leg = legendOf(f.wrap);
  return { wrap: f.wrap, svg: f.svg, handle: handle, html: f.svg.innerHTML || '', legend: leg.text, legendEl: leg.el };
}
function renderFloor(fi, extraOpts) { return renderFloorW(fi, 987, 379, extraOpts); }
function fire(el, type, ev) {
  (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
}
// Badge geometry, measured from the rendered SVG: the live scale k
// from the viewport transform, every highlight circle's diameter in
// screen px (r * 2 * k) and every "!" glyph's height (font-size * k),
// plus each badge's screen centre (must sit inside the canvas).
function badgeMetrics(html, w, h) {
  const vp = viewportOf(html);
  if (!vp) return null;
  const diameters = [], fonts = [], centres = [], ids = [];
  const re = /<g class="pv-overlay-hi-col" data-overlay-hi-id="([^"]+)" transform="translate\(([-\d.]+),([-\d.]+)\)">[\s\S]*?<circle[^>]*r="([\d.]+)"[^>]*\/>[\s\S]*?<text[^>]*font-size="([\d.]+)"[^>]*>!<\/text>/g;
  let m;
  while ((m = re.exec(html))) {
    ids.push(m[1]);
    var mx = parseFloat(m[2]), my = parseFloat(m[3]);
    diameters.push(parseFloat(m[4]) * 2 * vp.k);
    fonts.push(parseFloat(m[5]) * vp.k);
    centres.push({ x: vp.tx + mx * vp.k, y: vp.ty + my * vp.k });
  }
  return { k: vp.k, diameters: diameters, fonts: fonts, centres: centres, ids: ids, w: w, h: h };
}
function allNear(list, want, tol) {
  return list.length > 0 && list.every(function (v) { return Math.abs(v - want) <= tol; });
}

console.log('\n== J1 storey overlay legend + badges — Worker 4 fix round 3 ==');

// ---------- Part 0 — engine ground truth (anchors, not fix items) ----------
console.log('-- Part 0: engine ground truth (anchors) --');
check(A2S.data.EXAMPLES.length === 1, 'EXAMPLES data untouched: exactly 1 flagship entry');
const mis1 = A2S.planview.overlayMisaligned(baseLayouts[1].columns, baseLayouts[0].columns, baseLayouts[0].beams);
check(mis1.length === 26 && mis1.filter(function (c) { return c.overBeam; }).length === 7 && mis1.filter(function (c) { return !c.overBeam; }).length === 19, 'engine numbers for First floor: 26 with no column below, 7 over a beam, 19 with no beam', 'got ' + mis1.length + '/' + mis1.filter(function (c) { return c.overBeam; }).length + '/' + mis1.filter(function (c) { return !c.overBeam; }).length);
check(A2S.planview.overlayMisaligned(baseLayouts[2].columns, baseLayouts[1].columns, baseLayouts[1].beams).length === 0, 'engine numbers for Second: 0 with no column below');
check(baseLayouts[0].columns.length === 22 && baseLayouts[1].columns.length === 26 && baseLayouts[2].columns.length === 26, 'engine column counts: Ground 22, First 26, Second 26');
check(A2S.planview.OVERLAY_HI_BADGE_PX === 16 && A2S.planview.OVERLAY_HI_FONT_PX === 12, 'badge target exported: 16 px across, 12 px "!"');

// ---------- Part 1 — the legend count reaches the DOM (the live defect) ----------
console.log('-- Part 1: legend count reaches the DOM, names the floor, per-floor lines --');
const on1 = renderFloorW(1, 1840, 587, { overlay: overlayFor(1) });
check(!!on1.legendEl, 'ON First (desktop 1840px): the legend element EXISTS in the DOM (legendEl is a live node, not null)');
check(on1.legend.includes('First floor — 26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'ON First (desktop): legend states "First floor — 26 columns with no column below — 7 over a beam below, 19 with no beam below"', on1.legend.slice(0, 220));
check(on1.legend.indexOf('26 columns with no column below') !== -1 && on1.legend.indexOf('26 columns with no column below') < on1.legend.indexOf('Continuing column'), 'ON First (desktop): the count is the FIRST line of the legend, before the static key');
check(on1.legend.includes('· 0 continue from below'), 'ON First (desktop): the lead states the continuing count (0 continue from below)');
check(on1.legend.includes('Ground floor — 22 columns, no floor below'), 'ON First (desktop): ghost line states Ground — 22 columns, no floor below', on1.legend.slice(0, 400));
check(on1.legend.includes('Second floor — all 26 columns continue from below'), 'ON First (desktop): ghost line states Second — all 26 columns continue from below');
check(on1.legendEl && (on1.legendEl.className || '').split(/\s+/).indexOf('a2s-legend-overlay') !== -1, 'ON First (desktop): the legend carries the a2s-legend-overlay class while the overlay is on');
check(on1.wrap.querySelectorAll('.a2s-ov-count').length === 3, 'ON First (desktop): exactly 3 count lines (lead + 2 ghost floors)', 'got ' + on1.wrap.querySelectorAll('.a2s-ov-count').length);
// The count must come from the live engine numbers, not a hardcoded string:
// re-derive the split independently and compare with the legend text.
(function () {
  const m = /(\d+) columns? with no column below — (\d+) over a beam below, (\d+) with no beam below/.exec(on1.legend);
  check(!!m && parseInt(m[1], 10) === mis1.length && parseInt(m[2], 10) === mis1.filter(function (c) { return c.overBeam; }).length && parseInt(m[3], 10) === mis1.filter(function (c) { return !c.overBeam; }).length, 'ON First (desktop): the legend counts match the live engine numbers (not hardcoded)', m ? JSON.stringify(m.slice(1)) : 'no match in legend');
})();
const on1n = renderFloorW(1, 358, 484, { overlay: overlayFor(1) });
check(!!on1n.legendEl && on1n.legend.includes('First floor — 26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'ON First (393px 358x484): legend states the 26 / 7 / 19 split with the floor name', on1n.legend.slice(0, 220));
check(on1n.legend.indexOf('26 columns with no column below') < on1n.legend.indexOf('Continuing column'), 'ON First (393px): the count is the FIRST line of the legend');
check(on1n.legend.includes('Ground floor — 22 columns, no floor below') && on1n.legend.includes('Second floor — all 26 columns continue from below'), 'ON First (393px): ghost lines state Ground + Second counts');
check(on1n.legendEl && (on1n.legendEl.className || '').split(/\s+/).indexOf('a2s-legend-overlay') !== -1, 'ON First (393px): the legend carries the a2s-legend-overlay class');
const on0 = renderFloor(0, { overlay: overlayFor(0) });
check(on0.legend.includes('Ground floor — All 22 columns continue from the floor below — none highlighted.'), 'ON Ground: legend leads with the Ground floor all-continue line', on0.legend.slice(0, 220));
check(on0.legend.indexOf('All 22 columns continue') < on0.legend.indexOf('Continuing column'), 'ON Ground: the all-continue line is FIRST in the legend');
check(on0.legend.includes('First floor — 26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'ON Ground: ghost line states the First-floor 26 / 7 / 19 split');
check(on0.legend.includes('Second floor — all 26 columns continue from below'), 'ON Ground: ghost line states Second — all 26 continue');
const on2 = renderFloor(2, { overlay: overlayFor(2) });
check(on2.legend.includes('Second floor — All 26 columns continue from the floor below — none highlighted.'), 'ON Second: legend leads with the Second floor all-continue line', on2.legend.slice(0, 220));
check(on2.legend.includes('First floor — 26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'ON Second: ghost line states the First-floor 26 / 7 / 19 split');
check(on2.legend.includes('Ground floor — 22 columns, no floor below'), 'ON Second: ghost line states Ground — 22 columns, no floor below');
// The legend is one flat key, not a legend nested inside itself
// (the old updateLegend put a whole legendHTML() div inside the
// legend div whenever it ran — a guard for the de-nesting fix).
check(on1.wrap.querySelectorAll('.a2s-legend').length === 1, 'ON First: exactly one .a2s-legend element (no nested legend div)', 'got ' + on1.wrap.querySelectorAll('.a2s-legend').length);

// ---------- Part 2 — the "!" badges are legible ----------
console.log('-- Part 2: badges legible at desktop AND 393px, and after zoom --');
const bmDesk = badgeMetrics(on1.html, 1840, 587);
check(!!bmDesk && bmDesk.diameters.length === 26, 'ON First (desktop): 26 badges measured', 'got ' + (bmDesk ? bmDesk.diameters.length : 'no viewport'));
check(!!bmDesk && allNear(bmDesk.diameters, 16, 0.6), 'ON First (desktop): every badge is 16 px across (±0.6)', bmDesk ? 'diameters ' + bmDesk.diameters.slice(0, 3).join(',') + '…' : 'no metrics');
check(!!bmDesk && allNear(bmDesk.fonts, 12, 0.6), 'ON First (desktop): every "!" is 12 px tall (±0.6)', bmDesk ? 'fonts ' + bmDesk.fonts.slice(0, 3).join(',') + '…' : 'no metrics');
check(!!bmDesk && bmDesk.centres.every(function (c) { return c.x >= 8 && c.x <= 1840 - 8 && c.y >= 8 && c.y <= 587 - 8; }), 'ON First (desktop): every badge centre sits inside the canvas (fully visible)', bmDesk ? 'k=' + bmDesk.k.toFixed(2) : 'no metrics');
check(!!bmDesk && bmDesk.ids.slice().sort().join(',') === mis1.map(function (c) { return c.id; }).sort().join(','), 'ON First (desktop): badge ids are exactly the engine misaligned set (C30, C31, …)', bmDesk ? 'got ' + bmDesk.ids.length + ' ids' : 'no metrics');
check(countRe(on1.html, />!<\/text>/g) === 26, 'ON First (desktop): exactly 26 "!" texts in the SVG — none on the ghost squares', 'got ' + countRe(on1.html, />!<\/text>/g));
check(countRe(on1.html, /<rect[^>]*stroke="#DC2626"[^>]*stroke-dasharray="0.14 0.1"/g) === 26, 'ON First: the 26 dashed red rings are still there (the badge did not replace the ring)');
const bm390 = badgeMetrics(on1n.html, 358, 484);
check(!!bm390 && bm390.diameters.length === 26, 'ON First (393px): 26 badges measured');
check(!!bm390 && allNear(bm390.diameters, 16, 0.6), 'ON First (393px): every badge is STILL 16 px across (±0.6) — not 3.3 px', bm390 ? 'k=' + bm390.k.toFixed(2) + ', diameters ' + bm390.diameters.slice(0, 3).join(',') + '…' : 'no metrics');
check(!!bm390 && allNear(bm390.fonts, 12, 0.6), 'ON First (393px): every "!" is STILL 12 px tall (±0.6) — not 2.5 px', bm390 ? 'fonts ' + bm390.fonts.slice(0, 3).join(',') + '…' : 'no metrics');
check(!!bm390 && bm390.centres.every(function (c) { return c.x >= 8 && c.x <= 358 - 8 && c.y >= 8 && c.y <= 484 - 8; }), 'ON First (393px): every badge centre sits inside the canvas (fully visible)', bm390 ? 'k=' + bm390.k.toFixed(2) : 'no metrics');
// Wheel zoom rebuilds the badge at the new scale — it never drifts.
(function () {
  const f = fakeSvg(987, 379);
  A2S.planview.renderPlan(f.svg, flagshipBase.storeys[1], baseLayouts[1], { interactive: true, controls: false, height: 379, overlay: overlayFor(1) });
  function wheel(dy) { fire(f.svg, 'wheel', { clientX: 493, clientY: 190, deltaY: dy, preventDefault: function () {} }); }
  wheel(-120); wheel(-120);
  const zin = badgeMetrics(f.svg.innerHTML, 987, 379);
  check(!!zin && allNear(zin.diameters, 16, 0.6) && allNear(zin.fonts, 12, 0.6), 'zoomed IN 2 steps: badges stay 16 px / 12 px', zin ? 'k=' + zin.k.toFixed(2) : 'no metrics');
  wheel(120); wheel(120); wheel(120);
  const zout = badgeMetrics(f.svg.innerHTML, 987, 379);
  check(!!zout && allNear(zout.diameters, 16, 0.6) && allNear(zout.fonts, 12, 0.6), 'zoomed OUT 3 steps: badges stay 16 px / 12 px', zout ? 'k=' + zout.k.toFixed(2) : 'no metrics');
})();
// Ground has no badges by design — and the legend says so.
check(countRe(on0.html, />!<\/text>/g) === 0, 'ON Ground: ZERO "!" texts (all 22 columns continue — no badge exists here by design)');
check(countRe(on0.html, /data-overlay-hi-col=/g) === 0, 'ON Ground: zero highlight groups');

// ---------- Part 3 — OFF cleanly restores the single-storey plan ----------
console.log('-- Part 3: OFF cleanly restores (renderPlan + setOverlay + editor toggle) --');
const off1 = renderFloor(1);
check(!off1.html.includes('pv-overlay') && !off1.html.includes('pv-overlay-hi'), 'OFF First (renderPlan): no overlay group, no highlight group');
check(countRe(off1.html, />!<\/text>/g) === 0, 'OFF First (renderPlan): ZERO "!" texts');
check(countRe(off1.html, /data-ghost-id=/g) === 0, 'OFF First (renderPlan): ZERO discontinued ghosts');
check(!off1.legend.includes('columns with no column below') && !off1.legend.includes('ghosted overlay'), 'OFF First: the legend names no count and no ghosted storey');
check(off1.legendEl && (off1.legendEl.className || '').split(/\s+/).indexOf('a2s-legend-overlay') === -1, 'OFF First: the legend does NOT carry the overlay class');
check(off1.wrap.querySelectorAll('.a2s-ov-count').length === 0, 'OFF First: zero count lines in the legend');
check(off1.legend.includes('Discontinued — stops below (ghost)'), 'OFF First: the static legend key is intact');
// setOverlay(null) returns the byte-identical single-storey plan + legend.
(function () {
  const tog = renderFloor(1);
  const freshSvg = tog.svg.innerHTML;
  const freshLegend = legendOf(tog.wrap).text;
  const freshClass = tog.legendEl ? tog.legendEl.className : '';
  tog.handle.setOverlay(overlayFor(1));
  check(tog.svg.innerHTML.includes('pv-overlay') && countRe(tog.svg.innerHTML, /pv-overlay-hi-col/g) === 26, 'setOverlay(overlay): overlay + 26 highlights appear');
  check(legendOf(tog.wrap).text.includes('First floor — 26 columns with no column below'), 'setOverlay(overlay): the legend gains the count WITHOUT a re-render');
  check((legendOf(tog.wrap).el.className || '').split(/\s+/).indexOf('a2s-legend-overlay') !== -1, 'setOverlay(overlay): the legend gains the overlay class WITHOUT a re-render');
  tog.handle.setOverlay(null);
  check(tog.svg.innerHTML === freshSvg, 'setOverlay(null): SVG is byte-identical to the fresh OFF render (length ' + tog.svg.innerHTML.length + ')');
  check(legendOf(tog.wrap).text === freshLegend, 'setOverlay(null): legend is identical to the fresh OFF legend');
  check((tog.legendEl ? tog.legendEl.className : '') === freshClass, 'setOverlay(null): the legend class is back to the OFF class');
})();
// Editor route: toggle ON / OFF end to end.
(function () {
  const flag = makeFlagship('p-w4-flag');
  A2S.store.saveProject(flag);
  const r = renderNav('app/project/:id/editor', 'p-w4-flag');
  let ovBtn = r.root.querySelector('[data-plan-overlay]');
  check(!!ovBtn && ovBtn.getAttribute('aria-pressed') === 'false', 'editor: overlay OFF by default');
  let leg = r.root.querySelector('.a2s-legend');
  check(!!leg && elText(leg).indexOf('columns with no column below') === -1, 'editor: Ground OFF — the legend has no count');
  if (ovBtn) ovBtn.click();
  ovBtn = r.root.querySelector('[data-plan-overlay]');
  check(ovBtn && ovBtn.getAttribute('aria-pressed') === 'true', 'editor: one click turns the overlay ON');
  const firstTab = r.root.querySelector('[data-floor="1"]');
  check(!!firstTab, 'editor: the First storey tab exists');
  if (firstTab) firstTab.click();
  let planSvg = r.root.querySelector('[data-plan]');
  check(!!planSvg && countRe(planSvg.innerHTML, /pv-overlay-hi-col/g) === 26, 'editor: overlay ON (First) — 26 highlight markers', planSvg ? 'got ' + countRe(planSvg.innerHTML, /pv-overlay-hi-col/g) : 'no svg');
  leg = r.root.querySelector('.a2s-legend');
  const leg1 = leg ? elText(leg) : '';
  check(leg1.includes('First floor — 26 columns with no column below — 7 over a beam below, 19 with no beam below'), 'editor: First-floor legend states the 26 / 7 / 19 split with the floor name', leg1.slice(0, 220));
  check(leg1.indexOf('26 columns with no column below') !== -1 && leg1.indexOf('26 columns with no column below') < leg1.indexOf('Continuing column'), 'editor: the count is the FIRST line of the legend');
  check(leg && (leg.className || '').split(/\s+/).indexOf('a2s-legend-overlay') !== -1, 'editor: overlay ON — the legend carries the overlay class');
  const bmEd = badgeMetrics(planSvg ? planSvg.innerHTML : '', 987, 379);
  check(!!bmEd && bmEd.diameters.length === 26 && allNear(bmEd.diameters, 16, 0.6) && allNear(bmEd.fonts, 12, 0.6), 'editor: badges are 16 px / 12 px on the live route render', bmEd ? 'k=' + bmEd.k.toFixed(2) : 'no metrics');
  ovBtn = r.root.querySelector('[data-plan-overlay]');
  if (ovBtn) ovBtn.click();
  ovBtn = r.root.querySelector('[data-plan-overlay]');
  check(ovBtn && ovBtn.getAttribute('aria-pressed') === 'false', 'editor: second click turns the overlay OFF');
  planSvg = r.root.querySelector('[data-plan]');
  check(!!planSvg && !planSvg.innerHTML.includes('pv-overlay') && !planSvg.innerHTML.includes('pv-overlay-hi'), 'editor: overlay OFF — no overlay / highlight group');
  check(!!planSvg && countRe(planSvg.innerHTML, />!<\/text>/g) === 0, 'editor: overlay OFF (First) — ZERO "!" texts');
  leg = r.root.querySelector('.a2s-legend');
  const legOff = leg ? elText(leg) : '';
  check(legOff.indexOf('ghosted overlay') === -1 && legOff.indexOf('columns with no column below') === -1, 'editor: overlay OFF — the legend names no ghosted storey and no count');
  check(leg && (leg.className || '').split(/\s+/).indexOf('a2s-legend-overlay') === -1, 'editor: overlay OFF — the legend lost the overlay class');
  check(legOff === legendOf(renderFloor(1).wrap).text, 'editor: overlay OFF — the legend matches the fresh single-storey legend');
  const stored = A2S.store.getProject('p-w4-flag');
  check(!!stored && JSON.stringify(stored).indexOf('overlayStoreys') === -1, 'editor: toggling the overlay still writes NOTHING to the stored project');
})();

// ---------- Part 4 — phone CSS cascade: the count shows at 390px ----------
console.log('-- Part 4: phone cascade — overlay legend visible at 390px, hidden when off --');
(function () {
  // The editor route render above injected the workbench CSS and a
  // renderPlan injected the planview CSS; resolve both.
  const css = styleText();
  check(css.indexOf('.a2s-wb .a2s-legend{display:none}') !== -1, 'cascade source: the <=899px rule hiding the plain legend is present');
  check(css.indexOf('.a2s-wb .a2s-legend.a2s-legend-overlay{display:flex}') !== -1, 'cascade source: the <=899px overlay-legend show rule is present');
  check(cascadeProp(css, '.a2s-wb .a2s-legend', 390, 'display') === 'none', 'cascade at 390px: the PLAIN legend is display:none (overlay off — phone space rule kept)');
  check(cascadeProp(css, '.a2s-wb .a2s-legend.a2s-legend-overlay', 390, 'display') === 'flex', 'cascade at 390px: the OVERLAY legend is display:flex (overlay on — the count shows)');
  check(cascadeProp(css, '.a2s-wb .a2s-legend.a2s-legend-overlay span:not(.a2s-ov-count)', 390, 'display') === 'none', 'cascade at 390px: only the count lines show in the overlay legend (static key stays hidden on the phone)');
  check(cascadeProp(css, '.a2s-legend', 1920, 'display') === 'flex', 'cascade at 1920px: the legend is the plain flex legend');
  check(cascadeProp(css, '.a2s-wb .a2s-legend.a2s-legend-overlay', 1920, 'display') === null, 'cascade at 1920px: the overlay override is phone-only (no hide/show rule at desktop)');
  check(cascadeProp(css, '.a2s-wb .a2s-legend', 1920, 'display') === null, 'cascade at 1920px: the plain legend has no hide rule (the <=899px rule does not apply)');
})();

// ---------- Part 5 — generality: a synthetic 2-floor project ----------
console.log('-- Part 5: generality — synthetic project, no flagship values --');
(function () {
  function synFloor(name, cols, beams) {
    return {
      floor: { name: name, level: 0, height: 3.0, walls: [], rooms: [], stairs: [] },
      layout: { columns: cols, beams: beams, ghosts: [], warnings: [] }
    };
  }
  // Ground: A(0,0), B(3,0); one beam A–(6,0) along y=0 — the beam
  // runs past B to x=6, where NO column stands below C.
  // First: A(0,0) continues; C(6,0) has no column below but the
  // beam passes under it; D(3,4) has no column below and no beam.
  const g = synFloor('Ground floor', [
    { id: 'A', x: 0, y: 0, size: [225, 225] }, { id: 'B', x: 3, y: 0, size: [225, 225] }
  ], [{ id: 'BG', x1: 0, y1: 0, x2: 6, y2: 0 }]);
  const f1 = synFloor('First floor', [
    { id: 'A', x: 0, y: 0, size: [225, 225] }, { id: 'C', x: 6, y: 0, size: [225, 225] }, { id: 'D', x: 3, y: 4, size: [225, 225] }
  ], []);
  const mis = A2S.planview.overlayMisaligned(f1.layout.columns, g.layout.columns, g.layout.beams);
  check(mis.length === 2 && mis.filter(function (c) { return c.overBeam; }).length === 1 && mis.filter(function (c) { return !c.overBeam; }).length === 1, 'synthetic engine numbers: 2 with no column below, 1 over a beam, 1 with no beam', 'got ' + mis.length + '/' + mis.filter(function (c) { return c.overBeam; }).length + '/' + mis.filter(function (c) { return !c.overBeam; }).length);
  const ov = { currentFloor: 1, storeys: [{ floorIndex: 0, name: 'Ground floor', floor: g.floor, layout: g.layout }] };
  const f = fakeSvg(800, 400);
  const handle = A2S.planview.renderPlan(f.svg, f1.floor, f1.layout, { interactive: false, controls: true, height: 400, overlay: ov });
  const leg = legendOf(f.wrap);
  check(leg.text.includes('First floor — 2 columns with no column below — 1 over a beam below, 1 with no beam below'), 'synthetic ON First: legend states "First floor — 2 columns with no column below — 1 over a beam below, 1 with no beam below"', leg.text.slice(0, 200));
  check(leg.text.includes('· 1 continues from below'), 'synthetic ON First: the lead states the continuing count (1 continues from below)');
  check(leg.text.includes('Ground floor — 2 columns, no floor below'), 'synthetic ON First: ghost line states Ground — 2 columns, no floor below');
  check(countRe(f.svg.innerHTML, /pv-overlay-hi-col/g) === 2, 'synthetic ON First: exactly 2 highlight markers');
  const bm = badgeMetrics(f.svg.innerHTML, 800, 400);
  check(!!bm && bm.diameters.length === 2 && allNear(bm.diameters, 16, 0.6) && allNear(bm.fonts, 12, 0.6), 'synthetic ON First: both badges are 16 px / 12 px', bm ? 'k=' + bm.k.toFixed(2) : 'no metrics');
  check(!!bm && bm.ids.slice().sort().join(',') === 'C,D', 'synthetic ON First: badge ids are C and D (the two misaligned columns)');
  handle.setOverlay(null);
  check(!f.svg.innerHTML.includes('pv-overlay') && countRe(f.svg.innerHTML, />!<\/text>/g) === 0, 'synthetic OFF: no overlay, no "!" texts');
  check(legendOf(f.wrap).text.indexOf('columns with no column below') === -1, 'synthetic OFF: the legend has no count');
})();

// ---------- Part 6 — overlay ON behaviour kept (no regression) ----------
console.log('-- Part 6: overlay ON behaviour kept --');
check(countRe(on1.html, /data-overlay-floor="/g) === 2, 'ON First: two ghost storeys (Ground + Second)');
check(countRe(on1.html, /data-overlay-col-id="/g) === 48, 'ON First: 48 ghost columns (22 Ground + 26 Second)');
check(on1.html.includes('opacity="0.55"'), 'ON First: ghost storeys carry transparency (opacity 0.55)');
check(countRe(on1.html, /data-col-id=/g) === 26, 'ON First: the 26 current columns still draw, ghost columns never use data-col-id');
const ovIdx = on1.html.indexOf('<g class="pv-overlay"');
const curIdx = on1.html.indexOf('data-col-id="');
const hiIdx = on1.html.indexOf('<g class="pv-overlay-hi"');
check(ovIdx !== -1 && curIdx !== -1 && ovIdx < curIdx, 'ON First: ghost overlay draws BEFORE the current columns (current on top)');
check(hiIdx !== -1 && hiIdx > on1.html.lastIndexOf('data-col-id="'), 'ON First: highlights draw AFTER the current columns (on top)');
check(countRe(on1.html, /data-ghost-id=/g) === 22, 'ON First: the 22 discontinued ghosts DO draw with the overlay on (C1–C22)', 'got ' + countRe(on1.html, /data-ghost-id=/g));
check(countRe(on1.html, />stops below</g) === 22, 'ON First: the 22 "stops below" labels draw with the overlay on');

// ---------- Part 7 — the overlay legend fits without scrolling ----------
// The stub has no layout engine (wsBody clientHeight is 0, so
// fitPlanHeight is skipped there), so the allowance rule itself is
// pinned at source level here; the real proof is the headless
// Chromium measurement in the header (393 px: legend bottom 609.5
// < sheet bottom 631, every count line's centre hits the line
// itself; desktop: legend bottom 630.8, in-viewport).
console.log('-- Part 7: overlay-aware plan height allowance (source pin) --');
(function () {
  const fs = require('fs');
  const src = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-app.js', 'utf8');
  // Scope to the 2D plan's fitPlanHeight only — the 3D frame has
  // its own fitPlanHeight-equivalent that correctly keeps 140.
  const fn = /function fitPlanHeight\(\) \{([\s\S]*?)\n      \}/.exec(src);
  const body = fn ? fn[1] : '';
  const m = /setHeight\(h - \(wbState\.overlayStoreys \? (\d+) : (\d+)\)\)/.exec(body);
  check(!!m, 'fitPlanHeight leaves overlay-aware room for the legend (180 when on, 140 when off)', m ? 'got ' + m[1] + ' / ' + m[2] : 'no overlay-aware allowance in fitPlanHeight');
  check(!!m && m[1] === '180' && m[2] === '140', 'allowance is 180 px with the overlay on, 140 px with it off (the plan returns to full height when off)', m ? 'got ' + m[1] + ' / ' + m[2] : 'no match');
  check(body.indexOf('setHeight(h - 140)') === -1, 'the old flat 140 px allowance is gone from the 2D plan height (no second setHeight path keeps the legend short of room)');
})();

console.log('\n' + passes + ' passed, ' + failures + ' failed');
if (failures) process.exit(1);
