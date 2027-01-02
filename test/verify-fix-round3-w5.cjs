#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round3-w5.cjs
 *
 * Fix round 3, Worker 5 (F5 3D FRAME UNREACHABLE ON A PHONE, 2 Jan 2027).
 *
 * THE LIVE DEFECT (live re-check 2 Jan 2027 ~00:49 WAT, HEAD 7c7444b2,
 * desktop 1920x813 + iPhone 16 ~393px; reported by Chief himself
 * 2 Jan ~00:02 WAT: "while on the phone i find it hard to locate 3d
 * view for the drawing"): at 1920px the "3D Frame" tab is a clear
 * 1-tap entry in the "Viewport views" tablist (2D Plan / 3D Frame /
 * Footings / Roof Truss). At 629px and 393px that tablist is NOT in
 * the DOM at all (the checker's probe found no tablist element).
 * The only mobile 3D entries are: (a) the "Open drawings" strip
 * tab "3D Frame", which only exists once the drawing is already
 * open — in a fresh session only "Ground Plan" is open and there
 * is no "+" or menu to open a new drawing; (b) the landing page's
 * "3D Frame" view-mode button — 1 tap, clearly labelled — but it
 * only previews the frame on the landing page; opening the flagship
 * from 3D mode still opens the Ground plan in the Editor. Ribbons
 * (Home/Loads/Design), the tree, the command line (no "3d"
 * command) and the bottom nav contain no 3D entry. In a fresh
 * phone session there is NO discoverable path to the Editor's 3D
 * Frame view. (In the very first session the 3D Frame tab was open
 * only because the owner had opened it in an earlier session; that
 * state is session-only and was lost on browser replacement and on
 * reload.)
 *
 * ROOT CAUSE (proven from the code, 2 Jan 2027 — not a guess):
 * the tablist IS in the DOM at every width. wbWorksheetTopRowHTML
 * (js/views-app.js) always emits wbViewportTabsHTML(activeKey) —
 * the same four buttons, desktop and phone — inside .a2s-ws-top,
 * and wbBindViewportTabs binds them on all four viewport routes.
 * What removes them on a phone is ONE CSS rule in the
 * <=899px block of the same file's injected stylesheet:
 *     '.a2s-ws-top .a2s-vp-tabs{display:none}'
 * filed under the comment "Stitch mobile worksheet (390px): no view
 * controls ..." (owner 31 Dec ~23:40). At <=899px the rule hides
 * the tablist (display:none: invisible, untappable, zero-size —
 * which is what the live checker's "NOT in the DOM" probe saw).
 * No other mobile 3D entry exists in the Editor, so the view is
 * unreachable. There is no JS gate, no missing render, no
 * collapsed panel: it is this one rule. (css/main.css has no
 * vp-tabs rule at all; the print stylesheet hides the tabs too,
 * but that is print-only and untouched.)
 *
 * THE FIX (general code path, no flagship values, desktop
 * unchanged):
 *  - views-app.js (<=899px block only): the display:none rule is
 *    DELETED. In its place the top row wraps at <=899px
 *    ('.a2s-ws-top{flex-wrap:wrap}') and the tablist takes a
 *    full-width first row
 *    ('.a2s-ws-top .a2s-vp-tabs{display:flex;flex:1 1 100%;
 *    min-width:0}'), so the four tabs keep their 32px top-row
 *    form (the .a2s-ws-top .a2s-vp-tab rule, unchanged at every
 *    width) and scroll internally if they ever exceed the width
 *    (the base .a2s-vp-tabs overflow-x:auto rule, unchanged).
 *    The storey pills + FAIL badge keep their own second row on
 *    the plan tab. The top row is two rows (80px) on the plan tab
 *    at <=899px now — the W11 wsTop pin is updated for it, dated
 *    2 Jan 2027 (see below). On the frame / footings / roof
 *    routes there are no storeys, so the top row stays one row.
 *    Plus '.a2s-ws-top .a2s-ws-storeys{flex:1 1 0}': the pills'
 *    flex-basis is 0 on the phone so the pills + FAIL badge share
 *    the second row instead of the badge wrapping onto a third
 *    row (measured 106px without it — see the headless finding
 *    below). Desktop is unchanged: this block never applies at
 *    >=900px.
 *
 * What it proves:
 *  (A) Cascade: at 393/629/899px the tablist's effective display
 *      is flex (was none) and the top row wraps; at 900/1920px
 *      no phone rule applies (desktop unchanged); the hide rule
 *      is gone from the stylesheet; the 32px tab form and the
 *      horizontal-scroll rule survive.
 *  (B) DOM at mobile widths: the Editor renders all four tabs
 *      with their text labels ("2D Plan", "3D Frame", "Footings",
 *      "Roof Truss") at 393px and 629px, inside the "Viewport
 *      views" tablist, inside .a2s-ws-top, with 2D Plan active;
 *      the storey pills and the FAIL badge are still there (no
 *      regression); the tabs are effectively visible (no
 *      display:none anywhere on the tablist's cascade at that
 *      width). Rendered with no session state at all — the
 *      fresh-session shape, where only "Ground Plan" is open.
 *  (C) One tap: tapping the "3D Frame" tab at 393px, 629px and
 *      1920px navigates to the Frame route, which renders with
 *      3D Frame active and the [data-frame] view present; the
 *      2D Plan tab navigates back; Footings and Roof Truss tabs
 *      navigate at 393px too.
 *  (D) Desktop unchanged: at 1920px the cascade, the four tabs,
 *      the 32px form and the one-tap navigation are exactly as
 *      before.
 *  (E) Generality: the same four visible tabs render at 393px
 *      for a differently-id'd, differently-named project (no
 *      flagship id/name gate); the fix is two rules in the
 *      general <=899px block, applied to every project.
 *
 * PIN UPDATE (dated 2 Jan 2027, Worker 5, F5 — no pin deleted,
 * none weakened): test/verify-fix-round2-w11.cjs — the F1 pin
 * `inv.wsTop === 40` at 629/390px encoded the old single-row
 * mobile top row, i.e. the layout that hid the tabs (the F5
 * defect itself): with the tabs visible the plan tab's top row
 * is two rows (80px) at <=899px. chromeInv's wsTop computation
 * now models the wrap (padding + tab row + row gap + storey
 * row + padding) when the cascade says the top row wraps, and
 * the pin expects 80px at <=899px, 40px at desktop. The C9
 * before/after gains still hold (body 290 -> ~476px at 390px,
 * drawing area still +100% over the pre-W11 baseline).
 *
 * FAIL-BEFORE (pre-fix tree, /tmp/w5-prefix/views-app.js — the
 * file as of remote HEAD 0df69966, before this fix; run with
 * A2S_VIEWS_APP=/tmp/w5-prefix/views-app.js): 58 passed, 17 failed.
 * Every failure is a fix item: the hide rule present, the tablist
 * display none at 393/629/899px, the wrap and flex-basis rules
 * absent. The DOM presence and click-navigation checks PASS
 * pre-fix — correctly: the tabs were always in the DOM and
 * clickable in the stub (the stub has no layout engine, so
 * display:none cannot block a click); the defect is purely the
 * CSS visibility, which the cascade checks capture. AFTER FIX:
 * 75 passed, 0 failed.
 *
 * HEADLESS-CHROMIUM FINDING (2 Jan 2027, during the fix): the
 * first wrapped version measured the top row at 106px, not 80px,
 * at 393px — the FAIL badge had wrapped onto a third row (the
 * pills' content width ~305px + ~72px badge > 369px). Fixed with
 * the flex-basis:0 rule above; re-measured 80px. The first
 * flex-basis attempt used the bare .a2s-ws-storeys selector and
 * did NOTHING in the browser (still 106px) because the base
 * .a2s-ws-storeys rule sits LATER in this stylesheet than the
 * <=899px block and won the cascade at equal specificity — the
 * rule now carries .a2s-ws-top for that reason.
 *
 * Harness limits (stated, not claimed): the DOM stub has no
 * layout engine — "visible" here means the cascade gives the
 * tablist a non-none display at that width (the exact mechanism
 * of the defect), not a measured bounding box. The real-browser
 * proof is the headless-Chromium run (Playwright Chromium 131,
 * local server, FRESH profile — no stored open project):
 * dashboard -> "Open a copy" -> Editor shows the four tabs at
 * 393x852 (tablist display:flex, top row 80px wrapped, "3D
 * Frame" x 110–257 fully in the 393px viewport, one tap ->
 * #/app/project/<id>/frame with 3D Frame active and [data-frame]
 * present); the same at 629x852 (top row 80px) and 1920x813
 * (top row 40px nowrap, desktop unchanged). Screenshots:
 * /tmp/a2s-w5/phone-393-editor.png, phone-629-editor.png,
 * desktop-1920-editor.png. A live-browser re-check on the
 * owner's machine (desktop AND true 390px) is still owed before
 * F5 is DONE.
 *
 * How to run: node test/verify-fix-round3-w5.cjs
 * (run from ~/workspace/arch2struct/mvp.)
 * Fail-before: A2S_VIEWS_APP=/tmp/w5-prefix/views-app.js node test/verify-fix-round3-w5.cjs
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
require(process.env.A2S_VIEWS_APP || '/home/hatch/workspace/arch2struct/mvp/js/views-app.js');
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

// --- F5 checks ---
// Effective visibility of the tablist at a width: the cascade
// display of the tablist itself (.a2s-ws-top .a2s-vp-tabs, the
// rule the defect lived in) and of its base selector. Either one
// 'none' means the tabs cannot be seen or tapped.
function tabsDisplay(css, w) {
  var scoped = cascadeProp(css, '.a2s-ws-top .a2s-vp-tabs', w, 'display');
  var base = cascadeProp(css, '.a2s-vp-tabs', w, 'display');
  return { scoped: scoped, base: base, visible: scoped !== 'none' && base !== 'none' };
}
function tabLabels(root) {
  return Array.prototype.map.call(root.querySelectorAll('[data-wb-vp-tab]'), function (b) { return elText(b); });
}
function tabHasLabel(root, key, label) {
  var b = root.querySelector('[data-wb-vp-tab="' + key + '"]');
  return !!b && elText(b).indexOf(label) !== -1;
}
function navsTo(navs, suffix) {
  return navs.some(function (r) { return String(r).indexOf(suffix) !== -1; });
}

const flag = makeFlagship('p-w5-flag');
A2S.store.saveProject(flag);

// --- Part A: cascade — the root cause, in the stylesheet ---
console.log('\n== Part A: cascade (the hide rule) ==');
(function () {
  globalThis.innerWidth = 1920;
  const r = renderNav('app/project/:id/editor', 'p-w5-flag');
  const css = styleText();
  check(css.indexOf('.a2s-ws-top .a2s-vp-tabs{display:none}') === -1,
    'A: the <=899px hide rule is GONE from the stylesheet', 'still present');
  check(css.indexOf('.a2s-ws-top{flex-wrap:wrap}') !== -1,
    'A: the <=899px top-row wrap rule is present', 'absent');
  check(css.indexOf('.a2s-ws-top .a2s-vp-tabs{display:flex;flex:1 1 100%;min-width:0}') !== -1,
    'A: the <=899px full-width tablist rule is present', 'absent');
  check(css.indexOf('.a2s-ws-top .a2s-ws-storeys{flex:1 1 0}') !== -1,
    'A: the <=899px storeys flex-basis:0 rule is present (pills + FAIL badge share the second row, no third-row wrap)', 'absent');
  check(css.indexOf('.a2s-vp-tabs{display:flex;gap:4px;overflow-x:auto') !== -1,
    'A: base tablist still flex + horizontal scroll (tabs scroll internally if they exceed the width)', 'base rule changed');
  check(css.indexOf('.a2s-ws-top .a2s-vp-tab{min-height:32px') !== -1,
    'A: tabs keep the 32px top-row form at every width', 'form changed');
  [393, 629, 899].forEach(function (w) {
    var d = tabsDisplay(css, w);
    check(d.scoped === 'flex', 'A ' + w + 'px: tablist display is flex (was none)', 'scoped=' + String(d.scoped));
    check(d.visible, 'A ' + w + 'px: tablist is effectively visible', 'scoped=' + String(d.scoped) + ' base=' + String(d.base));
    check(cascadeProp(css, '.a2s-ws-top', w, 'flex-wrap') === 'wrap',
      'A ' + w + 'px: top row wraps (tabs get their own first row)', 'flex-wrap=' + String(cascadeProp(css, '.a2s-ws-top', w, 'flex-wrap')));
  });
  [900, 1920].forEach(function (w) {
    var d2 = tabsDisplay(css, w);
    check(d2.scoped === null, 'A ' + w + 'px: no phone rule touches the tablist (desktop unchanged)', 'scoped=' + String(d2.scoped));
    check(d2.visible, 'A ' + w + 'px: tablist visible on desktop', 'scoped=' + String(d2.scoped) + ' base=' + String(d2.base));
    check(cascadeProp(css, '.a2s-ws-top', w, 'flex-wrap') === null,
      'A ' + w + 'px: top row does not wrap on desktop', 'flex-wrap=' + String(cascadeProp(css, '.a2s-ws-top', w, 'flex-wrap')));
  });
})();

// --- Part B: DOM at mobile widths, fresh-session shape ---
console.log('\n== Part B: Editor DOM at 393px / 629px (fresh session) ==');
[393, 629].forEach(function (vw) {
  globalThis.innerWidth = vw;
  const css = styleText();
  const r = renderNav('app/project/:id/editor', 'p-w5-flag');
  const tabs = r.root.querySelectorAll('[data-wb-vp-tab]');
  check(tabs.length === 4, 'B ' + vw + 'px: Editor renders all four viewport tabs', 'got ' + tabs.length);
  check(tabHasLabel(r.root, 'plan', '2D Plan'), 'B ' + vw + 'px: tab "2D Plan" has its text label', tabLabels(r.root).join(' | '));
  check(tabHasLabel(r.root, 'frame', '3D Frame'), 'B ' + vw + 'px: tab "3D Frame" has its text label', tabLabels(r.root).join(' | '));
  check(tabHasLabel(r.root, 'footings', 'Footings'), 'B ' + vw + 'px: tab "Footings" has its text label', tabLabels(r.root).join(' | '));
  check(tabHasLabel(r.root, 'roof', 'Roof Truss'), 'B ' + vw + 'px: tab "Roof Truss" has its text label', tabLabels(r.root).join(' | '));
  var list = r.root.querySelector('.a2s-vp-tabs');
  check(!!list && list.getAttribute('role') === 'tablist' && list.getAttribute('aria-label') === 'Viewport views',
    'B ' + vw + 'px: the tabs sit in the "Viewport views" tablist', list ? ('role=' + list.getAttribute('role')) : 'no .a2s-vp-tabs');
  check(!!list && !!list.closest('.a2s-ws-top'),
    'B ' + vw + 'px: the tablist is inside the worksheet top row (.a2s-ws-top)', 'not inside .a2s-ws-top');
  check(tabsDisplay(css, vw).visible,
    'B ' + vw + 'px: the tablist is effectively visible (no display:none on its cascade)', JSON.stringify(tabsDisplay(css, vw)));
  var plan = r.root.querySelector('[data-wb-vp-tab="plan"]');
  check(!!plan && plan.getAttribute('aria-selected') === 'true',
    'B ' + vw + 'px: 2D Plan is the active tab on the Editor', 'aria-selected=' + (plan && plan.getAttribute('aria-selected')));
  check(r.root.querySelectorAll('button.a2s-tab[data-floor]').length === 3,
    'B ' + vw + 'px: storey pills still present (3) — no regression', 'got ' + r.root.querySelectorAll('button.a2s-tab[data-floor]').length);
  check(!!r.root.querySelector('.a2s-ws-fail'),
    'B ' + vw + 'px: FAIL badge still present beside the storeys', 'absent');
  check(r.root.querySelectorAll('[data-ws-tab]').length >= 1,
    'B ' + vw + 'px: open-drawings strip still present (Ground Plan tab)', 'tabs=' + r.root.querySelectorAll('[data-ws-tab]').length);
});

// --- Part C: one tap opens the 3D Frame view ---
console.log('\n== Part C: one tap opens the 3D Frame view ==');
[393, 629, 1920].forEach(function (vw) {
  globalThis.innerWidth = vw;
  const ed = renderNav('app/project/:id/editor', 'p-w5-flag');
  ed.root.querySelector('[data-wb-vp-tab="frame"]').click();
  check(navsTo(ed.navs, '/frame'), 'C ' + vw + 'px: tapping "3D Frame" navigates to the Frame route', 'navs=' + ed.navs.join(','));
  const fr = renderNav('app/project/:id/frame', 'p-w5-flag');
  var ftab = fr.root.querySelector('[data-wb-vp-tab="frame"]');
  check(!!ftab && ftab.getAttribute('aria-selected') === 'true',
    'C ' + vw + 'px: Frame route has 3D Frame as the active tab', 'aria-selected=' + (ftab && ftab.getAttribute('aria-selected')));
  check(!!fr.root.querySelector('[data-frame]'),
    'C ' + vw + 'px: Frame route renders the 3D view ([data-frame])', 'no [data-frame]');
  check(fr.root.querySelectorAll('[data-wb-vp-tab]').length === 4,
    'C ' + vw + 'px: Frame route still shows all four tabs', 'got ' + fr.root.querySelectorAll('[data-wb-vp-tab]').length);
  fr.root.querySelector('[data-wb-vp-tab="plan"]').click();
  check(navsTo(fr.navs, '/editor'), 'C ' + vw + 'px: tapping "2D Plan" on the Frame route navigates back to the Editor', 'navs=' + fr.navs.join(','));
});
(function () {
  globalThis.innerWidth = 393;
  const ed = renderNav('app/project/:id/editor', 'p-w5-flag');
  ed.root.querySelector('[data-wb-vp-tab="footings"]').click();
  check(navsTo(ed.navs, '/footings'), 'C 393px: tapping "Footings" navigates to the Footings route', 'navs=' + ed.navs.join(','));
  const ed2 = renderNav('app/project/:id/editor', 'p-w5-flag');
  ed2.root.querySelector('[data-wb-vp-tab="roof"]').click();
  check(navsTo(ed2.navs, '/roof'), 'C 393px: tapping "Roof Truss" navigates to the Roof Truss route', 'navs=' + ed2.navs.join(','));
  const ft = renderNav('app/project/:id/footings', 'p-w5-flag');
  check(ft.root.querySelectorAll('[data-wb-vp-tab]').length === 4 && ft.root.querySelectorAll('.a2s-ws-top').length === 1,
    'C 393px: Footings route shows the four tabs in one top row (no storeys there)', 'tabs=' + ft.root.querySelectorAll('[data-wb-vp-tab]').length);
})();

// --- Part D: desktop unchanged ---
console.log('\n== Part D: desktop (1920px) unchanged ==');
(function () {
  globalThis.innerWidth = 1920;
  const css = styleText();
  const ed = renderNav('app/project/:id/editor', 'p-w5-flag');
  check(ed.root.querySelectorAll('[data-wb-vp-tab]').length === 4, 'D 1920px: four viewport tabs', 'got ' + ed.root.querySelectorAll('[data-wb-vp-tab]').length);
  check(tabHasLabel(ed.root, 'frame', '3D Frame'), 'D 1920px: "3D Frame" label present', tabLabels(ed.root).join(' | '));
  check(ed.root.querySelectorAll('.a2s-ws-top').length === 1, 'D 1920px: exactly one worksheet top row', 'got ' + ed.root.querySelectorAll('.a2s-ws-top').length);
  check(cascadeProp(css, '.a2s-ws-top .a2s-vp-tab', 1920, 'min-height') === '32px',
    'D 1920px: tabs are 32px (top-row form unchanged)', 'min-height=' + String(cascadeProp(css, '.a2s-ws-top .a2s-vp-tab', 1920, 'min-height')));
  check(!!ed.root.querySelector('.a2s-ws-storeys'), 'D 1920px: storeys row still present', 'absent');
})();

// --- Part E: generality — a different project, same tabs ---
console.log('\n== Part E: generality (non-flagship project) ==');
(function () {
  const synth = makeFlagship('p-w5-synth');
  synth.name = 'Synthetic Two-Storey Test';
  A2S.store.saveProject(synth);
  [393, 1920].forEach(function (vw) {
    globalThis.innerWidth = vw;
    const css = styleText();
    const r = renderNav('app/project/:id/editor', 'p-w5-synth');
    check(r.root.querySelectorAll('[data-wb-vp-tab]').length === 4,
      'E ' + vw + 'px: synthetic project renders all four tabs', 'got ' + r.root.querySelectorAll('[data-wb-vp-tab]').length);
    check(tabHasLabel(r.root, 'frame', '3D Frame') && tabsDisplay(css, vw).visible,
      'E ' + vw + 'px: "3D Frame" labelled and visible on the synthetic project', 'visible=' + tabsDisplay(css, vw).visible);
    r.root.querySelector('[data-wb-vp-tab="frame"]').click();
    check(navsTo(r.navs, '/frame'), 'E ' + vw + 'px: one tap opens the Frame route on the synthetic project', 'navs=' + r.navs.join(','));
  });
  const css2 = styleText();
  check((css2.match(/\.a2s-ws-top\{flex-wrap:wrap\}/g) || []).length === 1,
    'E: the wrap rule appears exactly once (general <=899px block, no per-project rule)', 'count=' + (css2.match(/\.a2s-ws-top\{flex-wrap:wrap\}/g) || []).length);
})();

console.log('\n' + passes + ' passed, ' + failures + ' failed');
if (failures) process.exit(1);
