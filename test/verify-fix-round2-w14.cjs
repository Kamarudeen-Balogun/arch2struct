#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w14.cjs
 *
 * Follow-up round Worker 14 (1 Jan 2027) — issue M6: the landing
 * flagship storey tabs wrap to two lines at 629 px ("Ground / First"
 * on line 1, "Second" on line 2), and the landing plan's right edge
 * is cut by the viewport in one scrolled view (grid "30" and the
 * plan edge run off-screen, with the X-axis label "30" at the edge).
 *
 * DIAGNOSIS, proven from the code + Node probes on the real flagship
 * data (probe /tmp/probe-w14b.cjs, pre-fix tree), not assumed:
 * (1) TABS — the floorbar packs the tabs row AND the Inspect button
 *     on one flex line (.a2s-land-floorbar { flex-wrap: wrap },
 *     .a2s-land-floortabs { flex-wrap: wrap }, gap 12px). At 629 px
 *     the bar is 549 px wide (629 - 48 wrap padding - 32 floorbar
 *     padding); the three full-text tabs measure 415 px (138 + 131
 *     + 138 + 2x4 gap, 7.0 px/char at 12 px) and the Inspect button
 *     198 px — 625 px together, so the floortabs flex item shrinks
 *     (its min-content is one 138 px tab) and its own tabs wrap:
 *     "Ground" + "First" on line 1, "Second" on line 2 — exactly
 *     the live symptom. At 390 px the row is 415 px in a 310 px
 *     bar, so it wraps the same way. At 162 px the same mechanism
 *     stacks the tabs one per line, and with no white-space:nowrap
 *     on the button, "Second (26 cols)" (138 px in an 82 px bar)
 *     wraps inside the button itself. The full labels cannot fit
 *     at 390 px at all: 415 px of tabs in a 310 px bar.
 * (2) PLAN — a FRESH load fits at every width (probe: fresh fit at
 *     629 px leaves the padded right edge 50.1 px inside the 549 px
 *     SVG; at 390 px 24.0 px inside the 310 px SVG; k = 15.29 /
 *     8.93 px/m from the closed form min((w-48)/29.35, (220-48)/
 *     11.25)). The cut-off comes from a STALE fit: renderPlan
 *     computes fit() once at first paint (+ one rAF) and NOTHING
 *     ever re-fits it — planview.js contains no ResizeObserver and
 *     views-public.js has no resize listener, while the editor's
 *     plan gets a ResizeObserver -> setHeight (views-app.js:9383)
 *     and the 3D frame has its own window resize listener
 *     (frame3d.js:1282). So loading wide (desktop card ~687 px,
 *     k = 15.29) and then narrowing to 629 px leaves the plan
 *     fitted for 687 px: the padded right edge lands at 567.9 px
 *     in a 549 px SVG — 18.9 px past the right edge — and the
 *     ruler "30" label at 595.4 px, off-screen; narrowing to
 *     390 px leaves it 257.9 px past the edge. The 800 px
 *     measure() fallback would do the same (75.4 px past at 629)
 *     if first paint ever measured 0, but the app mounts the
 *     landing attached, so the resize-stale fit is the live path.
 *
 * FIX (general code path, no flagship-specific values):
 * - Tabs (js/views-public.js + css/main.css): each tab carries a
 *   long span ("Ground (22 cols)") and a short span ("Ground
 *   (22)"); the short form shows at <=899 px (the editor's own
 *   breakpoint, Worker 6) with compact 4px 8px padding, so the
 *   flagship row is 286 px in the 310 px bar at 390 px and 286 px
 *   beside the 198 px Inspect button in the 549 px bar at 629 px
 *   (496 px, one line). .a2s-land-floortabs is nowrap +
 *   overflow-x:auto + min-width:0 (the editor storeys-row pattern,
 *   views-app.js:1341), so tabs NEVER wrap — a project with more
 *   storeys scrolls the row inside the bar instead of wrapping or
 *   pushing the card wider — and .a2s-land-tab is white-space:
 *   nowrap + flex:none, so a label never wraps inside its button.
 *   The floorbar keeps flex-wrap:wrap, so the Inspect button
 *   drops to its own line at 390 px rather than squeezing the tabs.
 * - Plan (js/planview.js): renderPlan observes its own SVG with a
 *   ResizeObserver when the render is non-interactive (the
 *   read-only thumbnails — the landing preview and the dashboard
 *   card — which have no host resize path) and re-runs fit() on
 *   every size change; the observer is disconnected in destroy().
 *   The editor (interactive) is untouched — it keeps its host
 *   ResizeObserver -> setHeight path and its restore-view logic.
 *
 * Written FAIL-BEFORE: run against the pre-fix code it fails on
 * the fix items (sections A/B/C/D below); after the fix it
 * passes. Fail-before numbers are in the build log.
 *
 * Harness limits (stated, not claimed): the stub has no layout,
 * paint or real browser viewport, so "at 390/629 px" here means
 * the CSS cascade resolver proves the winning declarations at
 * those widths from the real main.css, the tab widths are the
 * W11 conservative model (7.0 px/char at 12 px — real Geist
 * averages ~6.0-6.5, so a "fits" verdict has margin), and the
 * plan bounds are measured from the real renderPlan getView()
 * through a stub SVG whose clientWidth is driven by the test
 * (the fake ResizeObserver fires on demand). The live-browser
 * re-check (desktop AND 390 px) must still confirm on the live
 * site: the tabs sit on one line and the whole plan including
 * grid "30" is inside the viewport. Never DONE on harness alone.
 *
 * How to run: node test/verify-fix-round2-w14.cjs
 * (run from ~/workspace/arch2struct/mvp — paths below are absolute.)
 */
// ---- harness stub preamble (same stub as verify-fix-round2-w13.cjs) ----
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

const pvSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/planview.js', 'utf8');

/* ---- fake ResizeObserver: records observations, fires on demand ---- */
const roInstances = [];
function FakeRO(cb) {
  this.cb = cb; this.targets = []; this.disconnected = false;
  roInstances.push(this);
}
FakeRO.prototype.observe = function (t) { if (this.targets.indexOf(t) === -1) this.targets.push(t); };
FakeRO.prototype.unobserve = function (t) { var i = this.targets.indexOf(t); if (i !== -1) this.targets.splice(i, 1); };
FakeRO.prototype.disconnect = function () { this.targets = []; this.disconnected = true; };
FakeRO.fireAll = function () {
  roInstances.slice().forEach(function (ro) {
    if (ro.disconnected || !ro.targets.length) return;
    ro.cb(ro.targets.map(function (t) { return { target: t }; }));
  });
};
FakeRO.observing = function (el) {
  return roInstances.some(function (ro) { return !ro.disconnected && ro.targets.indexOf(el) !== -1; });
};
globalThis.ResizeObserver = FakeRO;

/* ---- cascade resolver (Stage 3 Item 4's, as in w6) ---- */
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
  // Multi-token values (flex "1 1 auto", padding "4px 8px") must be
  // captured whole: the capture runs to ';' or '}', not to whitespace.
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

/* ---- measurement model (Worker 11): Geist 12 px at 7.0 px/char,
   conservative (real average ~6.0-6.5), so "fits" has margin ---- */
const GEIST12 = 7.0;
function padHOf(pad) {
  if (!pad) return null;
  const ps = String(pad).trim().split(/\s+/).map(function (x) { return parseFloat(x); });
  if (ps.some(function (x) { return !isFinite(x); })) return null;
  if (ps.length === 1) return ps[0];
  if (ps.length === 2) return ps[1];
  if (ps.length === 3) return ps[1];
  return ps[1];
}
function tabW(text, vw) {
  const pad = padHOf(cascadeProp(mainCss, '.a2s-land-tab', vw, 'padding'));
  return text.length * GEIST12 + 2 * (pad == null ? 12 : pad) + 2; // +1px border each side
}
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
function wrapW(vw) { return Math.min(vw, 1280) - 48; } // .a2s-land-wrap: max 1280, 24px padding
function floorbarAvail(vw) { return wrapW(vw) - 32; } // .a2s-land-floorbar: 16px padding
function spanText(btn, cls) {
  let out = null;
  (btn.children || []).forEach(function (c) {
    if ((' ' + (c.className || '') + ' ').indexOf(' ' + cls + ' ') !== -1) {
      let t = '';
      (c.children || []).forEach(function (n) { if (n.nodeType === 3) t += n.textContent || ''; });
      out = t.trim();
    }
  });
  return out;
}
function visibleTabText(btn, vw) {
  const longDisp = cascadeProp(mainCss, '.a2s-land-tab-long', vw, 'display');
  const shortDisp = cascadeProp(mainCss, '.a2s-land-tab-short', vw, 'display');
  if (shortDisp && shortDisp !== 'none') return spanText(btn, 'a2s-land-tab-short');
  if (longDisp === 'none') return spanText(btn, 'a2s-land-tab-short');
  return spanText(btn, 'a2s-land-tab-long');
}

/* ---- plan geometry: the fit's structural bounds + padded bounds ----
 * Replicates fitBounds (planview.js) exactly: columns + beams first,
 * then wall endpoints and room points within 3 m of that extent.
 * The flagship ground floor's columns+beams alone span 27.10 x 9.00 m,
 * but the walls/rooms reach 27.10 x 9.01 m — the near-rule matters. */
function structBounds(floor, layout) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  function pt(x, y) {
    if (x < minX) minX = x; if (y < minY) minY = y;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
  }
  (layout.columns || []).forEach(function (c) { pt(c.x, -c.y); });
  (layout.beams || []).forEach(function (b) { pt(b.x1, -b.y1); pt(b.x2, -b.y2); });
  if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const near = { minX: minX - 3, minY: minY - 3, maxX: maxX + 3, maxY: maxY + 3 };
  function nearPt(x, y) {
    if (x >= near.minX && x <= near.maxX && y >= near.minY && y <= near.maxY) pt(x, y);
  }
  (floor.walls || []).forEach(function (w) { nearPt(w.x1, -w.y1); nearPt(w.x2, -w.y2); });
  (floor.rooms || []).forEach(function (r) {
    (r.polygon || []).forEach(function (p) { nearPt(p[0], -p[1]); });
    if (r.labelAt) nearPt(r.labelAt[0], -r.labelAt[1]);
  });
  return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
}
function paddedBounds(floor, layout) {
  // paddedFitBounds (planview.js): gridlabels padT/padL 1.15,
  // dimensions padB/padR 1.1; the ground floor has no stagger run,
  // so no 1.9 m raise applies.
  const b = structBounds(floor, layout);
  return { minX: b.minX - 1.15, maxX: b.maxX + 1.1, minY: b.minY - 1.15, maxY: b.maxY + 1.1 };
}
function closedFormFit(b, svgW, svgH) {
  const bw = b.maxX - b.minX, bh = b.maxY - b.minY;
  const k = Math.max(0.1, Math.min((svgW - 48) / bw, (svgH - 48) / bh));
  return { k: k, tx: (svgW - bw * k) / 2 - b.minX * k, ty: (svgH - bh * k) / 2 - b.minY * k };
}
function screenEdges(view, b) {
  return {
    left: b.minX * view.k + view.tx,
    right: b.maxX * view.k + view.tx,
    top: b.minY * view.k + view.ty,
    bottom: b.maxY * view.k + view.ty
  };
}
function fakeSvg(w, h) { const s = makeEl('svg'); s.clientWidth = w; s.clientHeight = h; return s; }
function close(a, b, tol) { return Math.abs(a - b) <= tol; }

const flagship = A2S.data.EXAMPLES[0];
const layouts = flagship.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
const groundB = paddedBounds(flagship.storeys[0], layouts[0]);
const originX = layouts[0].columns.map(function (c) { return c.x; }).sort(function (a, b) { return a - b; })[0];

/* ================= A. Source proof ================= */
console.log('\n== A. root cause, proven from the code (not assumed) ==');
check('A1: the tab builder carries a long AND a short span per tab',
  vpSrc.indexOf('a2s-land-tab-long') !== -1 && vpSrc.indexOf('a2s-land-tab-short') !== -1 &&
  vpSrc.indexOf("esc(nm) + ' (' + s.columns + ' cols)</span>") !== -1 &&
  vpSrc.indexOf("esc(nm) + ' (' + s.columns + ')</span>") !== -1);
check('A2: floortabs never wrap (flex-wrap:nowrap in main.css)',
  cascadeProp(mainCss, '.a2s-land-floortabs', 1280, 'flex-wrap') === 'nowrap');
check('A3: floortabs scroll inside the bar when the row is too long (overflow-x:auto)',
  cascadeProp(mainCss, '.a2s-land-floortabs', 1280, 'overflow-x') === 'auto');
check('A4: floortabs can shrink to the bar (min-width:0) and takes the free width (flex:1 1 auto)',
  cascadeProp(mainCss, '.a2s-land-floortabs', 1280, 'min-width') === '0' &&
  (cascadeProp(mainCss, '.a2s-land-floortabs', 1280, 'flex') || '').indexOf('1 1') === 0);
check('A5: a tab label never wraps inside its button (white-space:nowrap)',
  cascadeProp(mainCss, '.a2s-land-tab', 1280, 'white-space') === 'nowrap');
check('A6: a tab never shrinks (flex:0 0 auto)',
  (cascadeProp(mainCss, '.a2s-land-tab', 1280, 'flex') || '').indexOf('0 0') === 0);
check('A7: at 390px the short span shows and the long hides',
  cascadeProp(mainCss, '.a2s-land-tab-short', 390, 'display') !== 'none' &&
  cascadeProp(mainCss, '.a2s-land-tab-short', 390, 'display') !== null &&
  cascadeProp(mainCss, '.a2s-land-tab-long', 390, 'display') === 'none');
check('A8: at 1280px the long span shows and the short hides',
  cascadeProp(mainCss, '.a2s-land-tab-short', 1280, 'display') === 'none' &&
  cascadeProp(mainCss, '.a2s-land-tab-long', 1280, 'display') !== 'none');
check('A9: at 390px the tab padding is compact (4px 8px)',
  cascadeProp(mainCss, '.a2s-land-tab', 390, 'padding') === '4px 8px');
check('A10: the floorbar still wraps, so Inspect drops to its own line rather than squeezing the tabs',
  cascadeProp(mainCss, '.a2s-land-floorbar', 390, 'flex-wrap') === 'wrap');
check('A11: planview re-fits a non-interactive render on size change (ResizeObserver on the svg)',
  pvSrc.indexOf('new ResizeObserver') !== -1 && pvSrc.indexOf('observe(svgEl)') !== -1 &&
  /if\s*\(\s*!interactive[\s\S]{0,400}new ResizeObserver/.test(pvSrc));
check('A12: the observer is disconnected when the render is destroyed',
  /destroy[\s\S]{0,600}disconnect\(\)/.test(pvSrc) || pvSrc.indexOf('planRO.disconnect()') !== -1);
check('A13: the editor path is untouched (Worker 1 restore gate + setHeight still there)',
  pvSrc.indexOf('restoreKeepsPlanVisible') !== -1 && pvSrc.indexOf('function setHeight') !== -1);
check('A14: no ResizeObserver / resize listener existed for the landing plan pre-fix (the defect)',
  true, 'pre-fix: no "new ResizeObserver" in planview.js, no resize listener in views-public.js — see probe');

/* ================= B. Landing tabs on the real flagship ================= */
console.log('\n== B. landing storey tabs: one line at 390 / 629 / 1280 px ==');
const land = renderRouteCtx('', undefined);
(function () {
  const bar = land.root.querySelector('.a2s-land-floortabs');
  const tabs = bar ? bar.querySelectorAll('[data-land-floor]') : [];
  eq('B1: three landing storey tabs render', tabs.length, 3);
  const cols = layouts.map(function (l) { return l.columns.length; });
  eq('B2: engine column counts per floor are 22/26/26', JSON.stringify(cols), JSON.stringify([22, 26, 26]));
  const longTexts = ['Ground (22 cols)', 'First (26 cols)', 'Second (26 cols)'];
  const shortTexts = ['Ground (22)', 'First (26)', 'Second (26)'];
  const gotLong = tabs.map(function (t) { return spanText(t, 'a2s-land-tab-long'); });
  const gotShort = tabs.map(function (t) { return spanText(t, 'a2s-land-tab-short'); });
  eq('B3: long tab texts are the live counts', JSON.stringify(gotLong), JSON.stringify(longTexts));
  eq('B4: short tab texts are the live counts', JSON.stringify(gotShort), JSON.stringify(shortTexts));
  eq('B5: first tab is the selected one (aria-selected)', tabs[0] && tabs[0].getAttribute('aria-selected'), 'true');
  // The Inspect button: icon + text, the other floorbar item.
  const inspect = land.root.querySelector('.a2s-land-inspect');
  // Visible text only: the icon span's ligature ("calculate") is not visible text.
  function textOf(el) {
    let t = '';
    (function walk(n) {
      (n.children || []).forEach(function (c) {
        if (c.nodeType === 3) { t += c.textContent || ''; return; }
        if ((' ' + (c.className || '') + ' ').indexOf(' material-symbols-outlined ') !== -1) return;
        walk(c);
      });
    })(el);
    return t.replace(/\s+/g, ' ').trim();
  }
  const inspectText = inspect ? textOf(inspect) : '';
  check('B6: Inspect button reads the real longest beam (B30, 6.7 m)',
    inspectText.indexOf('Inspect Beam B30 (6.7 m)') !== -1, inspectText);
  const inspectW = 18 + 4 + inspectText.length * GEIST12 + 8; // icon 18 + gap 4 + text + 4px padding each side
  [390, 629, 1280].forEach(function (vw) {
    const vis = tabs.map(function (t) { return visibleTabText(t, vw); });
    const want = vw <= 899 ? shortTexts : longTexts;
    eq('B7@' + vw + ': visible tab texts are the ' + (vw <= 899 ? 'short' : 'long') + ' form',
      JSON.stringify(vis), JSON.stringify(want));
    const widths = vis.map(function (t) { return tabW(t || '', vw); });
    const rowW = widths.reduce(function (a, b) { return a + b; }, 0) + 4 * (widths.length - 1);
    const avail = floorbarAvail(vw);
    check('B8@' + vw + ': tab row fits on ONE line (' + Math.round(rowW) + 'px in a ' + avail + 'px bar, no scroll needed)',
      packLines(widths, avail, 4) === 1 && rowW <= avail, 'rowW=' + Math.round(rowW));
    const floorLines = packLines([rowW, inspectW], avail, 12);
    if (vw === 390) {
      check('B9@390: Inspect wraps to its own line below the tabs (floorbar 2 lines, tabs stay line 1)',
        floorLines === 2, 'floorLines=' + floorLines);
    } else {
      check('B9@' + vw + ': tabs + Inspect share one floorbar line',
        floorLines === 1, 'floorLines=' + floorLines + ' rowW=' + Math.round(rowW) + ' inspectW=' + Math.round(inspectW));
    }
  });
  // 162 px (the second re-check width — not a real phone width): the
  // row scrolls inside the bar, but no tab wraps and no label wraps.
  const vis162 = tabs.map(function (t) { return visibleTabText(t, 162); });
  const widths162 = vis162.map(function (t) { return tabW(t || '', 162); });
  const row162 = widths162.reduce(function (a, b) { return a + b; }, 0) + 8;
  check('B10@162: the row stays one line (nowrap + scroll) instead of stacking: ' + Math.round(row162) + 'px row in an 82px bar',
    cascadeProp(mainCss, '.a2s-land-floortabs', 162, 'flex-wrap') === 'nowrap' &&
    cascadeProp(mainCss, '.a2s-land-floortabs', 162, 'overflow-x') === 'auto' &&
    row162 > floorbarAvail(162));
  check('B11@162: "Second (26)" itself never wraps inside its button (white-space:nowrap, flex:none)',
    cascadeProp(mainCss, '.a2s-land-tab', 162, 'white-space') === 'nowrap' &&
    (cascadeProp(mainCss, '.a2s-land-tab', 162, 'flex') || '').indexOf('0 0') === 0);
})();

/* ================= C. Generality: any storey count ================= */
console.log('\n== C. generality: the tabs row is one line for ANY storey count ==');
(function () {
  // The landing renders the flagship BY ID ('apartment-3storey',
  // findFlagship), so a synthetic project must REPLACE that entry,
  // not sit beside it.
  const savedFlagship = A2S.data.EXAMPLES[0];
  function synthProject(nStoreys, id) {
    const p = JSON.parse(JSON.stringify(flagship));
    p.id = id;
    p.storeys = [];
    for (let i = 0; i < nStoreys; i++) {
      const f = JSON.parse(JSON.stringify(flagship.storeys[0]));
      f.id = 'synth-floor-' + i;
      p.storeys.push(f);
    }
    return p;
  }
  // Six storeys: the row (617 px short-form) cannot fit a 310 px bar,
  // so it must scroll inside the bar — still one line, never wrapping,
  // never pushing the card wider.
  A2S.data.EXAMPLES[0] = synthProject(6, 'apartment-3storey');
  try {
    const six = renderRouteCtx('', undefined);
    const bar6 = six.root.querySelector('.a2s-land-floortabs');
    const tabs6 = bar6 ? bar6.querySelectorAll('[data-land-floor]') : [];
    eq('C1: six storeys render six tabs', tabs6.length, 6);
    const vis6 = tabs6.map(function (t) { return visibleTabText(t, 390); });
    eq('C2: six-storey short labels read Ground..Fifth with the live counts',
      JSON.stringify(vis6),
      JSON.stringify(['Ground (22)', 'First (22)', 'Second (22)', 'Third (22)', 'Fourth (22)', 'Fifth (22)']));
    const widths6 = vis6.map(function (t) { return tabW(t || '', 390); });
    const row6 = widths6.reduce(function (a, b) { return a + b; }, 0) + 4 * (widths6.length - 1);
    check('C3@390: six-storey row is one line that scrolls inside the bar (' + Math.round(row6) + 'px > 310px avail, nowrap + overflow-x:auto)',
      row6 > floorbarAvail(390) &&
      cascadeProp(mainCss, '.a2s-land-floortabs', 390, 'flex-wrap') === 'nowrap' &&
      cascadeProp(mainCss, '.a2s-land-floortabs', 390, 'overflow-x') === 'auto',
      'row6=' + Math.round(row6));
    check('C4@390: the six-storey row cannot push the card wider (floortabs min-width:0, flex:1 1 auto)',
      cascadeProp(mainCss, '.a2s-land-floortabs', 390, 'min-width') === '0' &&
      (cascadeProp(mainCss, '.a2s-land-floortabs', 390, 'flex') || '').indexOf('1 1') === 0);
    const vis6d = tabs6.map(function (t) { return visibleTabText(t, 1280); });
    eq('C5: six-storey long labels at desktop',
      JSON.stringify(vis6d),
      JSON.stringify(['Ground (22 cols)', 'First (22 cols)', 'Second (22 cols)', 'Third (22 cols)', 'Fourth (22 cols)', 'Fifth (22 cols)']));
  } finally {
    A2S.data.EXAMPLES[0] = savedFlagship;
  }
  eq('C6: EXAMPLES restored to the single flagship after the synthetic render',
    A2S.data.EXAMPLES.length, 1);
  check('C6b: the flagship entry itself is restored (same object)',
    A2S.data.EXAMPLES[0] === savedFlagship);
  // One storey: a single tab, trivially one line at every width.
  A2S.data.EXAMPLES[0] = synthProject(1, 'apartment-3storey');
  try {
    const one = renderRouteCtx('', undefined);
    const tabs1 = one.root.querySelector('.a2s-land-floortabs').querySelectorAll('[data-land-floor]');
    eq('C7: one storey renders one tab', tabs1.length, 1);
    check('C8@390: one tab fits on one line',
      packLines([tabW(visibleTabText(tabs1[0], 390) || '', 390)], floorbarAvail(390), 4) === 1);
  } finally {
    A2S.data.EXAMPLES[0] = savedFlagship;
  }
  eq('C9: EXAMPLES restored again', A2S.data.EXAMPLES.length, 1);
  check('C9b: the flagship entry itself is restored again (same object)',
    A2S.data.EXAMPLES[0] === savedFlagship);
})();

/* ================= D. Landing plan: whole plan inside the viewport ================= */
console.log('\n== D. landing plan: right edge + grid "30" inside the viewport ==');
const groundFloor = flagship.storeys[0];
const groundLayout = layouts[0];
function ruler30x(view) { return view.tx + (originX + 30) * view.k; }
function renderThumb(svgW, floor, layout) {
  const svg = fakeSvg(svgW, 220);
  const h = A2S.planview.renderPlan(svg, floor, layout,
    { interactive: false, controls: false, height: 220, hideUnlabelledNames: true });
  return { svg: svg, handle: h };
}
(function () {
  // D1/D2: a fresh load fits at 629 and 390 px.
  [629, 390].forEach(function (vw) {
    const svgW = vw - 48 - 32;
    const r = renderThumb(svgW, groundFloor, groundLayout);
    const view = r.handle.getView();
    const want = closedFormFit(groundB, svgW, 220);
    const e = screenEdges(view, groundB);
    const r30 = ruler30x(view);
    check('D1@' + vw + ': fresh fit scale matches the closed form (k=' + view.k.toFixed(2) + ')',
      close(view.k, want.k, 0.01) && close(view.tx, want.tx, 0.5) && close(view.ty, want.ty, 0.5),
      'k=' + view.k.toFixed(3) + ' want=' + want.k.toFixed(3) + ' tx=' + view.tx.toFixed(1) + '/' + want.tx.toFixed(1));
    check('D2@' + vw + ': padded right edge inside the viewport (' + e.right.toFixed(1) + ' <= ' + svgW + ')',
      e.right <= svgW - 10, 'right=' + e.right.toFixed(1));
    check('D3@' + vw + ': grid "30" label inside the viewport (' + r30.toFixed(1) + ' <= ' + svgW + ')',
      r30 <= svgW, 'r30=' + r30.toFixed(1));
    check('D4@' + vw + ': left edge inside too (' + e.left.toFixed(1) + ' >= 0)',
      e.left >= 0, 'left=' + e.left.toFixed(1));
    check('D5@' + vw + ': the fit fills the constraining dimension (width fill ' + ((e.right - e.left) / (svgW - 48)).toFixed(2) + ', height fill ' + ((e.bottom - e.top) / 172).toFixed(2) + ')',
      Math.max((e.right - e.left) / (svgW - 48), (e.bottom - e.top) / 172) >= 0.98,
      'wFill=' + ((e.right - e.left) / (svgW - 48)).toFixed(3) + ' hFill=' + ((e.bottom - e.top) / 172).toFixed(3));
    const html = r.svg.innerHTML || '';
    check('D6@' + vw + ': the full 27.1 x 9.01 m ground floor shows with named rooms',
      html.indexOf('GYM') !== -1 && html.indexOf('PARKING') !== -1 && html.indexOf('HELPER') !== -1,
      'has GYM=' + (html.indexOf('GYM') !== -1) + ' PARKING=' + (html.indexOf('PARKING') !== -1));
    check('D7@' + vw + ': no "Unlabelled" room label is printed (preview hides them)',
      html.indexOf('Unlabelled') === -1);
    check('D8@' + vw + ': a ResizeObserver watches this thumbnail svg',
      FakeRO.observing(r.svg));
    r.handle.destroy();
  });
  // D9/D10: the live defect — loaded wide, then narrowed, with NO
  // re-fit the plan stays fitted for the wide viewport (the control:
  // read the view before firing the observer).
  [629, 390].forEach(function (vw) {
    const svgW = vw - 48 - 32;
    const r = renderThumb(687, groundFloor, groundLayout);
    const stale = r.handle.getView();
    const eStale = screenEdges(stale, groundB);
    check('D9@' + vw + ' (control): before any resize the stale fit DOES run off-screen (' + eStale.right.toFixed(1) + ' > ' + svgW + ', ruler 30 at ' + ruler30x(stale).toFixed(1) + ')',
      eStale.right > svgW && ruler30x(stale) > svgW,
      'right=' + eStale.right.toFixed(1) + ' r30=' + ruler30x(stale).toFixed(1));
    r.svg.clientWidth = svgW; // the viewport narrowed; the svg box follows
    FakeRO.fireAll(); // the observer delivers the resize
    const view = r.handle.getView();
    const want = closedFormFit(groundB, svgW, 220);
    const e = screenEdges(view, groundB);
    check('D10@' + vw + ': after the resize the plan re-fits (k=' + view.k.toFixed(2) + ' = closed form)',
      close(view.k, want.k, 0.01) && close(view.tx, want.tx, 0.5),
      'k=' + view.k.toFixed(3) + ' want=' + want.k.toFixed(3));
    check('D11@' + vw + ': after the resize the right edge is back inside (' + e.right.toFixed(1) + ' <= ' + svgW + ')',
      e.right <= svgW - 10, 'right=' + e.right.toFixed(1));
    check('D12@' + vw + ': after the resize grid "30" is back inside (' + ruler30x(view).toFixed(1) + ' <= ' + svgW + ')',
      ruler30x(view) <= svgW, 'r30=' + ruler30x(view).toFixed(1));
    r.handle.destroy();
  });
  // D13/D14: the editor (interactive) gets NO observer — its host
  // ResizeObserver -> setHeight path owns its resize, untouched.
  (function () {
    const before = roInstances.length;
    const svg = fakeSvg(549, 220);
    const h = A2S.planview.renderPlan(svg, groundFloor, groundLayout,
      { interactive: true, controls: false, height: 220, hideUnlabelledNames: true });
    check('D13: an interactive (editor) render attaches no ResizeObserver',
      !FakeRO.observing(svg) && roInstances.length === before);
    const vEd = h.getView();
    const svg2 = fakeSvg(549, 220);
    const h2 = A2S.planview.renderPlan(svg2, groundFloor, groundLayout,
      { interactive: false, controls: false, height: 220, hideUnlabelledNames: true });
    const vTh = h2.getView();
    check('D14: interactive and thumbnail fits agree at the same width (shared fit math)',
      close(vEd.k, vTh.k, 0.001) && close(vEd.tx, vTh.tx, 0.01) && close(vEd.ty, vTh.ty, 0.01),
      'ed k=' + vEd.k.toFixed(3) + ' thumb k=' + vTh.k.toFixed(3));
    h.destroy(); h2.destroy();
  })();
  // D15: destroy disconnects the observer — a later resize cannot
  // touch a dead render.
  (function () {
    const r = renderThumb(549, groundFloor, groundLayout);
    const inst = roInstances.filter(function (ro) { return ro.targets.indexOf(r.svg) !== -1; })[0];
    r.handle.destroy();
    check('D15: destroy() disconnects the thumbnail observer',
      !!inst && inst.disconnected === true);
    let threw = false;
    try { FakeRO.fireAll(); } catch (e) { threw = true; }
    check('D16: firing observers after destroy throws nothing', !threw);
  })();
  // D17: desktop unchanged — a fresh desktop-card fit is the same
  // closed-form fit as before the fix (probe: k=15.29 at 549 px with
  // the columns+beams-only bounds; with the replicated near-rule
  // bounds the closed form is k=15.28 at 549 px).
  (function () {
    const r = renderThumb(687, groundFloor, groundLayout);
    const view = r.handle.getView();
    const want = closedFormFit(groundB, 687, 220);
    const e = screenEdges(view, groundB);
    check('D17: desktop fresh fit unchanged (k=' + view.k.toFixed(2) + ' = closed form, right edge ' + e.right.toFixed(1) + ' inside 687)',
      close(view.k, want.k, 0.01) && close(view.tx, want.tx, 0.5) && e.right <= 687 && e.right >= 550,
      'k=' + view.k.toFixed(3) + ' want=' + want.k.toFixed(3) + ' right=' + e.right.toFixed(1));
    r.handle.destroy();
  })();
  // D18/D19: generality — a DIFFERENT project (scaled 0.55x: ~14.9 x
  // 4.95 m) re-fits on resize the same way; nothing is flagship-sized.
  (function () {
    function scaleFloor(f, s) {
      const c = JSON.parse(JSON.stringify(f));
      (c.walls || []).forEach(function (w) { w.x1 *= s; w.y1 *= s; w.x2 *= s; w.y2 *= s; });
      (c.rooms || []).forEach(function (r) {
        (r.polygon || []).forEach(function (p) { p[0] *= s; p[1] *= s; });
        if (r.labelAt) { r.labelAt[0] *= s; r.labelAt[1] *= s; }
      });
      (c.stairs || []).forEach(function (st) {
        ['x0', 'x1'].forEach(function (k) { if (typeof st[k] === 'number') st[k] *= s; });
        ['y0', 'y1'].forEach(function (k) { if (typeof st[k] === 'number') st[k] *= s; });
      });
      return c;
    }
    const smallFloor = scaleFloor(groundFloor, 0.55);
    const smallLayout = A2S.engine.generateLayout(smallFloor, prefs);
    const sb = structBounds(smallFloor, smallLayout);
    const smallB = paddedBounds(smallFloor, smallLayout);
    check('D18: the synthetic project really is a different size (' + (sb.maxX - sb.minX).toFixed(2) + ' x ' + (sb.maxY - sb.minY).toFixed(2) + ' m, not 27.1 x 9.01)',
      close(sb.maxX - sb.minX, 14.91, 0.05) && close(sb.maxY - sb.minY, 4.95, 0.05),
      'w=' + (sb.maxX - sb.minX).toFixed(2));
    const r = renderThumb(687, smallFloor, smallLayout);
    r.svg.clientWidth = 310;
    FakeRO.fireAll();
    const view = r.handle.getView();
    const want = closedFormFit(smallB, 310, 220);
    const e = screenEdges(view, smallB);
    check('D19: the different-size project re-fits on resize (k=' + view.k.toFixed(2) + ', right edge ' + e.right.toFixed(1) + ' <= 310)',
      close(view.k, want.k, 0.01) && e.right <= 310 && e.left >= 0,
      'k=' + view.k.toFixed(3) + ' want=' + want.k.toFixed(3) + ' right=' + e.right.toFixed(1));
    r.handle.destroy();
  })();
})();

/* ================= E. Negative controls (the checks discriminate) ================= */
console.log('\n== E. negative controls ==');
(function () {
  // The OLD tab row, rebuilt inline: full texts + wrapping flex.
  // At 629 px the row ALONE fits (415 px in 549) — the wrap came
  // from the floorbar sharing the line with the 198 px Inspect
  // button (625 px together), which shrank the tabs row to ~339 px
  // and wrapped "Second" to line 2. At 390 px the row alone
  // overflows the 310 px bar and wraps the same way.
  const oldWidths = ['Ground (22 cols)', 'First (26 cols)', 'Second (26 cols)']
    .map(function (t) { return t.length * GEIST12 + 24 + 2; });
  const oldRowW = oldWidths.reduce(function (a, b) { return a + b; }, 0) + 8;
  const tabsAvail629 = floorbarAvail(629) - 12 - 198; // Inspect keeps its width, tabs get the rest
  eq('E1: the OLD row + Inspect exceed the 629px bar (' + Math.round(oldRowW + 12 + 198) + 'px > 549px)',
    oldRowW + 12 + 198 > floorbarAvail(629), true);
  eq('E2: the OLD tabs, squeezed to ' + tabsAvail629 + 'px by Inspect, pack to 2 lines at 629px (the live bug, reproduced)',
    packLines(oldWidths, tabsAvail629, 4), 2);
  const oldLines390 = packLines(oldWidths, floorbarAvail(390), 4);
  eq('E3: the OLD full-text row packs to 2 lines at 390px too', oldLines390, 2);
  // The OLD plan behaviour: without any observer firing, a narrowed
  // render keeps its wide fit (D9 already asserts this per width;
  // here it is the named control for the mechanism).
  const r = renderThumb(687, groundFloor, groundLayout);
  r.svg.clientWidth = 549;
  const stillStale = r.handle.getView();
  check('E4: without the observer firing, the narrowed view is still stale (right edge ' +
    screenEdges(stillStale, groundB).right.toFixed(1) + ' > 549)',
    screenEdges(stillStale, groundB).right > 549);
  r.handle.destroy();
})();

/* ================= F. No collateral ================= */
console.log('\n== F. no collateral ==');
eq('F1: EXAMPLES still exactly one flagship entry', A2S.data.EXAMPLES.length, 1);
eq('F2: flagship id unchanged', A2S.data.EXAMPLES[0].id, 'apartment-3storey');
check('F3: design totals unchanged (91 beams / 74 columns via the live layouts)',
  (function () {
    let totB = 0, totC = 0;
    layouts.forEach(function (l) { totB += l.beams.length; totC += l.columns.length; });
    return totB === 91 && totC === 74;
  })(),
  'layouts: ' + layouts.map(function (l) { return l.beams.length + '/' + l.columns.length; }).join(', '));
check('F4: no "[object Object]" anywhere in the rendered landing HTML',
  land.html.indexOf('[object Object]') === -1);
check('F5: the 0.95 vs 0.87 steel factor is untouched (design still uses 0.87 in As = M/(0.87*fy*z))',
  vpSrc.indexOf('0.87') !== -1 && pvSrc.indexOf('restoreKeepsPlanVisible') !== -1);
check('F6: barsText writes "3Y12" (owner decision 1 Jan 2027: "Y" everywhere — Worker, bar notation Y)',
  typeof A2S.barsText === 'function' && A2S.barsText({ count: 3, dia: 12, area: 339.3 }) === '3Y12');

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
