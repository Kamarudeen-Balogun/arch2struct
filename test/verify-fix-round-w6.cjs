// Fix-round Worker 6 test (1 Jan 2027): C6 (surface the existing
// Prota-like side tools — Pan / Zoom in / Zoom out / Fit — as one
// labelled View set, no duplicates), C7 + A7 + A12 (left sidebar:
// verify the desktop tree, fix the phone tree drawer hiding member
// rows/toggles/counts, tree default-opens on desktop on every
// route), C8 (Properties FAB placement — top bar, never floating
// over the bottom nav or the status bar; the dead floating
// .a2s-panel-fab rule is deleted). Reproduced against the REAL
// flagship project data through the live route; the checks FAIL on
// the pre-fix code (no [data-plan-pan] button and no View label in
// the corner control; the old :not(.a2s-wb-tree-open) rules hide
// the drawer's children/toggles/counts at 390px; the dead
// .a2s-panel-fab fixed rule is present in the stylesheet).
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

// ---- fix round W5 (defects 6, 7, 11) ----
// Harness limits — read first. This file proves the CSS/HTML the
// routes emit and the numbers the dashboard card computes. It does
// NOT prove a real browser layout: the cascade resolver below is
// an exact-selector matcher (no real flex layout, no real ellipsis,
// no real scroll), and char-width arithmetic stands in for measured
// pixels. The live-browser re-check (desktop AND 390px) is still
// owed for every item here. The one deliberate stub change from
// the W4 header: scrollIntoView COUNTS calls per element
// (this._scrolledIntoView), so the active-tab fix can be asserted.
// The owner's stored project (the 87 in the live re-check) cannot
// be read from this VM: its overrides live in his browser's
// localStorage, so the mechanism is proven here on a no-op
// override (which used to drop a beam) and the live re-check must
// compare the card against HIS stored geometry.

// ---- setup: the real flagship as a user project, + a twin with a
// no-op moved-column override (C1 moved onto its own position) ----
const fsW5 = require('fs');
const mainCssW5 = fsW5.readFileSync('/home/hatch/workspace/arch2struct/mvp/css/main.css', 'utf8');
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
const flagship = makeFlagship('p-w6-flag');
A2S.store.saveProject(flagship);
// The no-op override: C1's own position, read off the engine's
// own layout, so the move changes nothing geometrically — but
// applyOverrides still runs the rebuild (changed = true). Before
// the fix the rebuilt ground floor lost B25 and the card read 90.
const flagLay0 = A2S.engine.generateLayout(flagship.storeys[0], A2S.data.defaultPrefs());
const flagC1 = (flagLay0.columns || [])[0];
const flagship2 = makeFlagship('p-w6-flag2');
flagship2.overrides = { movedColumns: {} };
flagship2.overrides.movedColumns[flagC1.id] = { x: flagC1.x, y: flagC1.y };
A2S.store.saveProject(flagship2);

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
// The injected workbench style (STYLE elements appended to head).
function styleTextW5() {
  let s = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') s += c.textContent || ''; });
  return s;
}
// Cascade resolver (Stage 3 Item 4's, as in verify-fix-round-w4.cjs:
// exact selector match, last declaration in a rule wins, @media
// min/max-width honoured; print rules ignored).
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
// The counts line of one dashboard card, by project id.
function cardCounts(html, id) {
  const a = html.indexOf('data-project="' + id + '"');
  if (a === -1) return null;
  const b = html.indexOf('a2s-m-card-counts', a);
  if (b === -1) return null;
  const c = html.indexOf('</p>', b);
  if (c === -1) return null;
  const m = /([0-9]+) cols · ([0-9]+) beams · ([0-9.]+) × ([0-9.]+) m/.exec(html.slice(b, c));
  return m ? { cols: parseInt(m[1], 10), beams: parseInt(m[2], 10), w: parseFloat(m[3]), d: parseFloat(m[4]) } : null;
}
// Engine truth for one example: per-floor + total columns/beams.
function engineTotals(ex) {
  const prefs = A2S.data.defaultPrefs();
  const per = ex.storeys.map(function (f) {
    const lay = A2S.engine.generateLayout(f, prefs);
    return { cols: (lay.columns || []).length, beams: (lay.beams || []).length };
  });
  return {
    per: per,
    cols: per.reduce(function (s, p) { return s + p.cols; }, 0),
    beams: per.reduce(function (s, p) { return s + p.beams; }, 0)
  };
}


console.log('\n== fix round W6: C7 + A7 — phone tree drawer (runs first: fresh wbState) ==');
{
  // ---- phone (390px): the drawer bug ----
  globalThis.innerWidth = 390;
  const ph = renderNav('app/project/:id/editor', 'p-w6-flag');
  // The workbench stylesheet is injected by the first route
  // render — read it only now, or every CSS check below passes
  // vacuously against an empty string.
  const stPh = styleTextW5();
  const treeEl = ph.root.querySelector('[data-wb-tree]');
  check('a7: phone first load — the drawer starts closed (hidden until one tap)', !!treeEl && (treeEl.className || '').indexOf('a2s-wb-tree-sheet-open') === -1);
  // The old hiding rules are GONE: they hid children/toggles/
  // counts whenever the tree lacked a2s-wb-tree-open — a class the
  // phone drawer never gets.
  check('c7: old phone-hiding rule for children is gone', stPh.indexOf('.a2s-wb-tree:not(.a2s-wb-tree-open) .a2s-wb-tree-children{display:none}') === -1);
  check('c7: old phone-hiding rule for toggles is gone', stPh.indexOf('.a2s-wb-tree:not(.a2s-wb-tree-open) .a2s-wb-tree-toggle{display:none}') === -1);
  check('c7: old phone-hiding rule for counts is gone', stPh.indexOf('.a2s-wb-tree:not(.a2s-wb-tree-open) .a2s-wb-tree-count{display:none}') === -1);
  // The new rules hide them only while the drawer is shut too.
  eq('c7: children hide only when the tree is neither open nor drawer-open (390px)', cascadeProp(stPh, '.a2s-wb-tree:not(.a2s-wb-tree-open):not(.a2s-wb-tree-sheet-open) .a2s-wb-tree-children', 390, 'display'), 'none');
  eq('c7: toggles hide only when the tree is neither open nor drawer-open (390px)', cascadeProp(stPh, '.a2s-wb-tree:not(.a2s-wb-tree-open):not(.a2s-wb-tree-sheet-open) .a2s-wb-tree-toggle', 390, 'display'), 'none');
  eq('c7: counts hide only when the tree is neither open nor drawer-open (390px)', cascadeProp(stPh, '.a2s-wb-tree:not(.a2s-wb-tree-open):not(.a2s-wb-tree-sheet-open) .a2s-wb-tree-count', 390, 'display'), 'none');
  eq('c7: open drawer uses the 12px child indent (not 48px) at 390px', cascadeProp(stPh, '.a2s-wb-tree.a2s-wb-tree-sheet-open .a2s-wb-tree-children', 390, 'padding-left'), '12px');
  // One tap on the pill opens the drawer…
  const pillPh = ph.root.querySelector('[data-wb-tree-pill]');
  pillPh.click();
  check('a7: ONE tap on the tree pill opens the phone drawer', (treeEl.className || '').indexOf('a2s-wb-tree-sheet-open') !== -1);
  // …and the drawer now SHOWS member rows, toggles and counts:
  // a member row is reachable when none of its ancestor
  // .a2s-wb-tree-children divs carries a `hidden` attribute
  // (the groups that hold failing members open by default).
  function reachableMembers(root) {
    let n = 0;
    root.querySelectorAll('[data-wb-member]').forEach(function (m) {
      let p = m.parentNode, blocked = false;
      while (p) {
        if (p.getAttribute && p.getAttribute('data-wb-tree-children') !== null && p.hasAttribute && p.hasAttribute('hidden')) { blocked = true; break; }
        p = p.parentNode;
      }
      if (!blocked) n++;
    });
    return n;
  }
  const reach = reachableMembers(ph.root);
  check('c7: phone drawer shows reachable member rows (' + reach + ' — the Worker 2 bug is fixed)', reach > 0, 'reachable=' + reach);
  check('c7: phone drawer shows toggles', ph.root.querySelectorAll('[data-wb-tree-toggle]').length > 0);
  check('c7: phone drawer shows counts', ph.root.querySelectorAll('.a2s-wb-tree-count').length > 0);
  // A closed group still opens from its toggle inside the drawer.
  let closedToggle = null;
  ph.root.querySelectorAll('[data-wb-tree-toggle]').forEach(function (b) {
    if (closedToggle) return;
    const kids = ph.root.querySelector('[data-wb-tree-children="' + b.getAttribute('data-wb-tree-toggle') + '"]');
    if (kids && kids.hasAttribute('hidden')) closedToggle = b;
  });
  if (closedToggle) {
    const key = closedToggle.getAttribute('data-wb-tree-toggle');
    closedToggle.click();
    const kids2 = ph.root.querySelector('[data-wb-tree-children="' + key + '"]');
    check('c7: a closed group opens from its toggle inside the drawer', !!kids2 && !kids2.hasAttribute('hidden'));
  } else {
    check('c7: a closed group opens from its toggle inside the drawer (no closed group to try)', false, 'every group open by default');
  }
  // A member row in the drawer selects the member (navigates to
  // its route) — members are reachable, not just visible.
  const firstMember = ph.root.querySelector('[data-wb-member]');
  firstMember.click();
  check('c7: tapping a member row in the drawer navigates to its route', ph.navs.length > 0 && /app\/project\/p-w6-flag\/(beams|columns|slabs|loads)/.test(ph.navs[0]), 'navs=' + JSON.stringify(ph.navs));
  // A second tap closes the drawer again.
  pillPh.click();
  check('a7: second tap on the pill closes the drawer', (treeEl.className || '').indexOf('a2s-wb-tree-sheet-open') === -1);
}

console.log('\n== fix round W6: C6 (surface the Prota-like side tools) ==');
{
  // Desktop first render: the View set is in the initial HTML —
  // no menu opened, no sheet, no rail overflow.
  globalThis.innerWidth = 1280;
  const ed = renderNav('app/project/:id/editor', 'p-w6-flag');
  const zoom = ed.root.querySelector('.a2s-plan-zoom');
  check('c6: corner control exists on the editor', !!zoom);
  check('c6: corner control is labelled "View tools" (aria-label)', !!zoom && zoom.getAttribute('aria-label') === 'View tools');
  check('c6: corner control carries a visible "View" label', ed.html.indexOf('<span class="a2s-section-label">View</span>') !== -1);
  check('c6: View set has Pan (data-plan-pan) without opening a menu', !!ed.root.querySelector('[data-plan-pan]'));
  check('c6: View set has Fit (data-plan-fit) without opening a menu', !!ed.root.querySelector('[data-plan-fit]'));
  check('c6: View set has Zoom in / Zoom out without opening a menu', !!ed.root.querySelector('[data-plan-zoom-in]') && !!ed.root.querySelector('[data-plan-zoom-out]'));
  check('c6: View set has the live % readout', !!ed.root.querySelector('[data-plan-zoom]'));
  check('c6: View set Pan button is labelled "Pan (H)" with the pan_tool icon', ed.html.indexOf('data-plan-pan title="Pan (H)"') !== -1 && ed.html.indexOf('>pan_tool</span>Pan</button>') !== -1);
  // The rail keeps its Pan (the drawing rail's tool) — the View
  // set surfaces Pan, it does not move it.
  const rail = ed.root.querySelector('.a2s-tool-rail');
  check('c6: drawing rail still has its Pan tool', !!rail && !!ed.root.querySelector('[data-act="pan-tool"]'));
  check('c6: drawing rail still has all five tools (Select / Add column / Draw wall / Pan / Snap)',
    ['select-tool', 'add-col', 'draw-wall', 'pan-tool', 'snap-tool'].every(function (a) { return !!ed.root.querySelector('[data-act="' + a + '"]'); }));
  check('c6: Snap is NOT duplicated into the View set (rail-only, Worker 2)', !ed.html.slice(ed.html.indexOf('a2s-plan-zoom'), ed.html.indexOf('a2s-plan-zoom') + 1200).match(/snap/i));
  // Pan works: one click switches to pan mode (both Pan buttons
  // read pressed, the Pan toast fires); a second click returns
  // to Select. No re-render, so the stub buttons stay live.
  const panBtn = ed.root.querySelector('[data-plan-pan]');
  const railPan = ed.root.querySelector('[data-act="pan-tool"]');
  if (panBtn && railPan) {
    panBtn.click();
    check('c6: View Pan click switches to pan mode (toast)', ed.toasts.indexOf('Pan: drag the plan to move it.') !== -1, 'toasts=' + JSON.stringify(ed.toasts));
    check('c6: View Pan click presses BOTH Pan buttons (rail + View set)', panBtn.getAttribute('aria-pressed') === 'true' && railPan.getAttribute('aria-pressed') === 'true');
    panBtn.click();
    check('c6: second View Pan click returns to Select (both buttons unpressed)', panBtn.getAttribute('aria-pressed') === 'false' && railPan.getAttribute('aria-pressed') === 'false');
  } else {
    check('c6: View Pan click switches to pan mode (no Pan button to click)', false, 'panBtn=' + !!panBtn + ' railPan=' + !!railPan);
    check('c6: View Pan click presses BOTH Pan buttons (no Pan button to click)', false);
    check('c6: second View Pan click returns to Select (no Pan button to click)', false);
  }
  // Zoom in / out / Fit work through the same plan handle the
  // wheel and keys use: the % readout moves, Fit restores it.
  const pctEl = ed.root.querySelector('[data-plan-zoom]');
  // The stub keeps textContent as a plain property, separate from
  // the parsed child text nodes: read the property when the route
  // has written it, else the initial child text.
  function pctText(el) { return (el && el.textContent) ? el.textContent : elText(el); }
  const pct0 = pctText(pctEl);
  ed.root.querySelector('[data-plan-zoom-in]').click();
  const pct1 = pctText(pctEl);
  check('c6: Zoom in changes the % readout (' + pct0 + ' -> ' + pct1 + ')', pct1 !== pct0 && parseInt(pct1, 10) > parseInt(pct0, 10), pct0 + ' -> ' + pct1);
  ed.root.querySelector('[data-plan-zoom-out]').click();
  const pct2 = pctText(pctEl);
  check('c6: Zoom out moves the % readout back down (' + pct1 + ' -> ' + pct2 + ')', parseInt(pct2, 10) < parseInt(pct1, 10), pct1 + ' -> ' + pct2);
  ed.root.querySelector('[data-plan-zoom-in]').click();
  ed.root.querySelector('[data-plan-zoom-in]').click();
  const pct3 = pctText(pctEl);
  ed.root.querySelector('[data-plan-fit]').click();
  const pct4 = pctText(pctEl);
  check('c6: Fit restores the fitted zoom (' + pct3 + ' -> ' + pct4 + ', fitted was ' + pct0 + ')', pct4 === pct0, pct3 + ' -> ' + pct4 + ' vs ' + pct0);
  // The frame's corner control carries the same visible label.
  const fr = renderNav('app/project/:id/frame', 'p-w6-flag');
  check('c6: frame corner control carries the same "View" label', fr.html.indexOf('<span class="a2s-section-label">View</span>') !== -1);
  check('c6: frame corner control has Fit / Zoom in / Zoom out', !!fr.root.querySelector('[data-frame-fit]') && !!fr.root.querySelector('[data-frame-zoom-in]') && !!fr.root.querySelector('[data-frame-zoom-out]'));
  // CSS: the set wraps instead of overflowing, on both widths.
  const st = styleTextW5();
  // Worker 1 follow-up, 1 Jan 2027 (A2/M1/M4): the set is a STATIC
  // footer row now — measured new rule
  // '.a2s-plan-zoom{flex:none;display:flex;flex-wrap:wrap;...}' with
  // no position property and no max-width: the old absolute rule
  // (left:60px, bottom:12px, max-width 100%-72px; left:12px /
  // max-width 100%-24px at ≤899px) floated over the plan canvas
  // and the storey tabs. The wrap rule is what keeps the ~457px
  // one-row set inside 390px; the rail-clearing max-widths are
  // gone because a static footer cannot overlap the rail.
  check('c6: View set wraps (flex-wrap:wrap) so it cannot overflow the worksheet', st.indexOf('.a2s-plan-zoom{flex:none;display:flex;flex-wrap:wrap;') !== -1 && st.indexOf('.a2s-plan-zoom{position:absolute') === -1);
  check('c6: View set has no absolute positioning (static footer — Worker 1 follow-up 1 Jan 2027)', st.indexOf('.a2s-plan-zoom{position:absolute') === -1);
  check('c6: View set has no rail-clearing max-width (a static footer cannot overlap the rail)', st.indexOf('.a2s-plan-zoom{left:12px;max-width:calc(100% - 24px)}') === -1 && st.indexOf('max-width:calc(100% - 72px);background:#FFFFFF') === -1);
  // Phone: the rail is hidden, so the View set's Pan is the ONLY
  // Pan on a 390px screen — and the set itself stays visible.
  eq('c6: drawing rail hidden at 390px (Pan lives in the View set there)', cascadeProp(st, '.a2s-ws .a2s-tool-rail', 390, 'display'), 'none');
  eq('c6: View set visible (flex) at 390px', cascadeProp(st, '.a2s-plan-zoom', 390, 'display'), 'flex');
  eq('c6: View set has no left offset at 390px (static footer — Worker 1 follow-up 1 Jan 2027)', cascadeProp(st, '.a2s-plan-zoom', 390, 'left'), null);
  eq('c6: View set has no left offset at desktop (static footer — Worker 1 follow-up 1 Jan 2027)', cascadeProp(st, '.a2s-plan-zoom', 1280, 'left'), null);
  // Width arithmetic (12px Space Mono ≈ 7.23px/char): on the phone
  // the one-row set (View ~29 + Pan ~57 + Fit ~57 + out/in 32+32
  // + % 44 + cursor up to ~166 + gaps 24 + padding 16 ≈ 457px)
  // is wider than the 366px available, so it MUST wrap — the
  // wrap rule above is what keeps it inside 390px instead of
  // running off the right edge. On desktop the worksheet is
  // ~1000px wide, so the set stays one row.
  const oneRow = 29 + 57 + 57 + 32 + 44 + 32 + 166 + 24 + 16;
  check('c6: phone one-row width (' + oneRow + 'px) exceeds 366px, so the wrap rule — not luck — keeps it inside 390px', oneRow > 366);
}

console.log('\n== fix round W6: C7 + A7 + A12 (left sidebar) ==');
{
  const st = styleTextW5();
  // Desktop: the tree default-opens on first load on EVERY
  // project route (treeTouched is still false — no pill tap yet
  // in this process). This is defect 12 / A7's desktop half.
  globalThis.innerWidth = 1280;
  // Removal Worker B (1 Jan 2027, §3.30) — the audit route is gone,
  // merged into Issue as a History section.
  ['editor', 'frame', 'loads', 'beams', 'columns', 'slabs', 'footings', 'lateral', 'stairs', 'roof', 'detailing', 'report', 'export', 'issue'].forEach(function (r) {
    const v = renderNav('app/project/:id/' + r, 'p-w6-flag');
    check('c7/a12: tree default-opens on desktop first load — route ' + r, v.html.indexOf('a2s-wb-tree-open') !== -1);
  });
  check('c7/a12: audit route is gone (§3.30)', A2S.routes['app/project/:id/audit'] === undefined);
  eq('c7: open tree takes the 252px grid track at desktop', cascadeProp(st, '.a2s-wb-body.a2s-wb-tree-open', 1280, 'grid-template-columns'), '252px');
  // The tree is simple and readable: project > storey > member
  // type > member, with counts, plain labels — and the removed
  // bottom rows stay removed.
  const ed = renderNav('app/project/:id/editor', 'p-w6-flag');
  check('c7: tree shows the storey rows with real counts', ed.html.indexOf('Ground floor (Storey 1)') !== -1 && ed.html.indexOf('22C·27B') !== -1);
  ['Columns', 'Beams', 'Slabs', 'Walls'].forEach(function (g) {
    check('c7: tree member-type group present: ' + g, ed.html.indexOf('>' + g + '</span>') !== -1);
  });
  const members = ed.root.querySelectorAll('[data-wb-member]');
  check('c7: tree lists individual member rows (' + members.length + ')', members.length > 0);
  const treeStart = ed.html.indexOf('<nav class="a2s-wb-tree');
  const treeHtml = treeStart === -1 ? '' : ed.html.slice(treeStart, ed.html.indexOf('</nav>', treeStart));
  ['Storey stack', 'Footings', '3D Frame', 'Check status', 'Approach'].forEach(function (gone) {
    check('c7: tree does NOT carry the removed row "' + gone + '"', treeHtml.indexOf(gone) === -1);
  });
  // DD4 (2 Jan 2027) — the tree gains ONE "Loads & Materials"
  // LINK node (data-wb-tree-inputs), the single home of the
  // inputs: it links to the Loads route and carries only the
  // missing count — it repeats no values, so it is NOT the
  // removed read-only Materials section (§3.19). The old pin (no
  // "Materials" text anywhere in the tree) is replaced, not
  // weakened: the link node is asserted here, and no OTHER
  // "Materials" text may appear in the tree.
  (function () {
    var inputsLinks = ed.root.querySelectorAll('[data-wb-tree-inputs]');
    var occ = treeHtml.split('Materials').length - 1;
    check('c7: tree carries exactly one Materials link node — the DD4 inputs home (not the removed section)', inputsLinks.length === 1 && occ === 1, 'inputs links=' + inputsLinks.length + ' Materials occurrences=' + occ);
  })();
  check('c7: the top-bar pill is the ONE tree toggle', ed.root.querySelectorAll('[data-wb-tree-pill]').length === 1);
  // The far-left cut-off strip is gone: a closed tree is
  // display:none on desktop (0px grid track), never a narrow
  // strip of cut-off icons.
  eq('c7: closed tree is display:none at desktop (no strip)', cascadeProp(st, '.a2s-wb-body:not(.a2s-wb-tree-open) .a2s-wb-tree', 1280, 'display'), 'none');
  eq('c7: closed body grid track is 0px at desktop', cascadeProp(st, '.a2s-wb-body', 1280, 'grid-template-columns'), '0');
  // The user's explicit choice is respected: close the tree with
  // the pill, and the next render stays closed.
  const pill = ed.root.querySelector('[data-wb-tree-pill]');
  pill.click();
  const edClosed = renderNav('app/project/:id/editor', 'p-w6-flag');
  check('c7: after the user closes it, the tree stays closed on re-render (treeTouched)', edClosed.html.indexOf('a2s-wb-tree-open') === -1);
  // Reopen for the phone block below (the phone drawer does not
  // use treeOpen, but the desktop renders after it do).
  edClosed.root.querySelector('[data-wb-tree-pill]').click();


}

console.log('\n== fix round W6: C8 (Properties FAB placement) ==');
{
  const st = styleTextW5();
  // The dead floating rule is gone from the stylesheet entirely.
  check('c8: no .a2s-panel-fab rule remains in the injected stylesheet', st.indexOf('.a2s-panel-fab') === -1);
  check('c8: no fixed bottom-right FAB rule remains (right:16px;bottom:16px)', st.indexOf('right:16px;bottom:16px') === -1);
  // No rule positions the real FAB (.a2s-wb-panel-fab) as fixed
  // or absolute anywhere in the stylesheet.
  check('c8: no rule gives .a2s-wb-panel-fab fixed/absolute positioning', !/\.a2s-wb-panel-fab[^{]*\{[^}]*position:\s*(fixed|absolute)/.test(st));
  // The FAB is an in-flow button inside the top bar on EVERY
  // project route, at both widths — the first flex child of the
  // 100dvh shell, while the bottom nav is the last.
  globalThis.innerWidth = 1280;
  ['editor', 'frame', 'loads', 'beams', 'detailing', 'report'].forEach(function (r) {
    const v = renderNav('app/project/:id/' + r, 'p-w6-flag');
    const fab = v.root.querySelector('[data-wb-panel-open]');
    let p = fab ? fab.parentNode : null, inTopbar = false;
    while (p) {
      if (p.tagName === 'HEADER' && (p.className || '').indexOf('a2s-topbar') !== -1) { inTopbar = true; break; }
      p = p.parentNode;
    }
    check('c8: Properties FAB sits inside header.a2s-topbar — route ' + r, !!fab && inTopbar);
    check('c8: FAB comes before the bottom nav in the markup — route ' + r, v.html.indexOf('data-wb-panel-open') !== -1 && v.html.indexOf('data-wb-panel-open') < v.html.indexOf('a2s-wb-mnav'));
  });
  // The shell is a 100dvh flex column, so the in-flow top bar
  // and the in-flow bottom nav can never overlap each other.
  eq('c8: workbench shell is 100dvh at 390px (in-flow nav, no overlap possible)', cascadeProp(st, '.a2s-wb', 390, 'height'), '100dvh');
  globalThis.innerWidth = 390;
  const ph = renderNav('app/project/:id/editor', 'p-w6-flag');
  const shell = ph.root.querySelector('.a2s-wb');
  const shellKids = (shell && shell.children) || [];
  check('c8: top bar is the shell\'s first child at 390px', shellKids.length > 0 && shellKids[0].tagName === 'HEADER' && (shellKids[0].className || '').indexOf('a2s-topbar') !== -1);
  check('c8: bottom nav is the shell\'s last child at 390px', shellKids.length > 0 && (shellKids[shellKids.length - 1].className || '').indexOf('a2s-wb-mnav') !== -1);
  const fabPh = ph.root.querySelector('[data-wb-panel-open]');
  check('c8: FAB is visible (display:inline-flex) while the panel is closed at 390px', !!fabPh && (fabPh.getAttribute('style') || '').indexOf('display:inline-flex') !== -1);
  // The dead editor-panel rule the design-ui test asserts is
  // untouched: the 42vh phone cap still stands.
  eq('c8: .a2s-editor-panel keeps its 42vh phone cap (not collateral)', cascadeProp(st, '.a2s-editor-panel', 390, 'max-height'), '42vh');
}

console.log('\nW6: ' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
