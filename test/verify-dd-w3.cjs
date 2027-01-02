// Arch2Struct MVP — test/verify-dd-w3.cjs
//
// Design & Detailing phase, Worker 3 (DD3 — Two documents, spec H),
// 2 Jan 2027. Same harness style as test/verify-dd-w1.cjs and
// test/verify-dd-w2.cjs: no browser, no jsdom — a minimal document
// stub, the real engine/store/analysis/design/bbs/detailing
// modules, and the real views-app routes.
//
// THE DEFECT (owner, 1 Jan 2027 ~06:41 WAT + 2 Jan ~07:42 WAT +
// 2 Jan ~09:02 WAT): he needs the FULL structure design and
// detailing, just like ProtaStructure — a full long in-web
// document, downloadable, with the full detailing information from
// the ground floor to the top, touching and detailing everything
// without omitting anything; and the same for design calculations
// — a full well-structured page showing the RC sections, the
// members and the calculations linked to them for the whole
// project, bending moment diagrams, shear force diagrams,
// deflection, all required calculations. And (09:02 WAT) formulas
// and calculations displayed very well — real equations, not plain
// text — sections and diagrams next to every calculation, full
// floor detail.
//
// WHAT DD3 BUILDS (fail-before: every check below that fails on
// the pre-fix tree is a fix item):
//   A. Two documents, in-web + print-to-PDF: the Detailing Package
//      and the Design Calculations, both from the SAME engine data
//      as the per-member views (single source of truth).
//   B. Completeness: every member in the model appears in both
//      documents (or is a flagged gap, never a silent omission).
//      A completeness check is shown in each document.
//   C. BMD/SFD: recomputed from the governing analysis case in a
//      pure module (js/diagrams.js) — a known member's diagram
//      values are asserted against its governing moments/shears.
//   D. Numbers in the documents match the per-member views and the
//      BBS; deflection shown; floor order ground → top; TOC jumps
//      work; cross-references resolve; reachable from the Detail
//      stage, the Export route and each per-member view.
//   E. Download: the document prints to PDF via the existing print
//      area with the FULL content (not a screenshot, not partial).
//   F. PRESENTATION (owner, 2 Jan ~09:02 WAT): the full calculation
//      shows real equations — structured fraction markup with
//      subscripts/superscripts, no raw plain-text formula strings
//      of the "M/(b*d^2*fcu)" kind; each member's document entry
//      has its diagram; every floor's members are all present.
//   G. The shared equation helper (js/equations.js) is used in
//      BOTH the documents AND the reworked DD2 per-member calc
//      views (presentation only — DD2's numbers, checks and
//      clauses stay exactly as the engine produced them).
//   H. 390px + desktop (CSS pins; headless-Chromium probe in the
//      build log — equations must not overflow the page width).
//   I. Generality — the same documents on a non-flagship project
//      (owner 2 Jan ~08:28 WAT): own members/numbers, no flagship
//      leaks.
//
// Test settings: the flagship under the TEST-ONLY load settings
// (parking-F ground, dwelling upper, shared-stair, roof dead 4.6,
// bearing 150, storey height 3000) — the same settings as
// verify-detailing.mjs / verify-design-ui.cjs / verify-dd-w1.cjs /
// verify-dd-w2.cjs, so the figures here (BBS 11,494.59 kg, 231
// members) are the TEST-SETTINGS figures, not the live copy's
// plain-default figures (see the Q2 reconciliation, issues.md).
// The checks assert structure and agreement between the documents
// and the design run under the same run — never a live-copy figure.
//
// How to run:
//   node test/verify-dd-w3.cjs
// (run from ~/workspace/arch2struct/mvp — paths below are absolute,
// so it also works from anywhere.)
//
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
// DD3 modules (UMD, same pattern): graceful when absent, so the
// fail-before run produces FAIL checks, not throws.
function dd3Require(path) {
  try { return require(path); } catch (e) { return null; }
}
A2S0.diagrams = dd3Require('/home/hatch/workspace/arch2struct/mvp/js/diagrams.js');
A2S0.equations = dd3Require('/home/hatch/workspace/arch2struct/mvp/js/equations.js');
A2S0.documents = dd3Require('/home/hatch/workspace/arch2struct/mvp/js/documents.js');

const A2S = globalThis.A2S;
let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}
function eq(name, a, b) { check(name + ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')', a === b); }

// Flagship as a user project (not builtin, so the route does not redirect).
const flagship = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
flagship.id = 'p-flag';
delete flagship.builtin;
const st = A2S.analysis.defaultSettings(3);
st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
st.stairUse = 'shared-stair';
st.roof = { deadBuildUp: 4.6, access: false };
flagship.analysis = { settings: st };
A2S.store.saveProject(flagship);

function fakeRoot() {
  return makeEl('div');
}
function renderRoute(route, id) {
  const r = renderRouteCtx(route, id);
  return r.html;
}
// Same render, but the caller gets the root (for clicking what the
// route bound), the ctx (for capturing toasts), and the toast log.
function renderRouteCtx(route, id) {
  const root = fakeRoot();
  const toasts = [];
  const ctx = { params: { id: id }, navigate: () => {}, toast: (m) => { toasts.push(m); } };
  // DD3: a missing route is a FAIL check below, not a throw — the
  // fail-before run must list every missing route, then keep going.
  if (!A2S.routes[route]) return { root: root, html: '', ctx: ctx, toasts: toasts };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, toasts: toasts };
}
// Modal helpers: openA2sModal appends its overlay to document.body.
function openSheets() {
  return bodyEl.children.filter(function (c) { return c.className && c.className.indexOf('a2s-sheet-overlay') !== -1; });
}
function sheetEl() {
  const s = openSheets();
  // The topmost sheet is the last appended — Stage G can have two
  // open at once (a progress modal lingering through the synchronous
  // pass plus the sheet under test), so the first is not the top.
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
  // Action-less sheets (the Status details popover, opened with no
  // actions) have no button to click: close them with a scrim tap,
  // the overlay's own close control. (Esc would also close the
  // modal, but the app's global Esc handler clears the selection —
  // which the Stage C flow relies on surviving a Details open —
  // so the scrim, not Esc, is the close here.)
  const ovs = openSheets();
  const ov = ovs.length ? ovs[ovs.length - 1] : null;
  if (ov) ov.click();
}
// Properties-panel helper: the panel body lives in the route root;
// its innerHTML is the fresh panel HTML after a row tap (Stage C).
function panelHTML(root) {
  const b = root.querySelector('[data-wb-panel-body]');
  return b ? b.innerHTML : '';
}
// Print-area helper (Stage C): a2sPrintHTML fills the persistent
// #a2s-print-area div on document.body; the harness has no
// window.print, so the area's content is what would print.
function printAreaHTML() {
  const a = bodyEl.children.filter(function (c) { return c.id === 'a2s-print-area'; });
  return a.length ? a[0].innerHTML : '';
}

// ---------- DD2 helpers ----------
// The stub stores parsed text as nodeType-3 children; an element's
// own textContent is always '' — read labels by walking the text nodes.
function textOf(el) {
  if (!el) return '';
  var out = '';
  (function walk(n) {
    (n.children || []).forEach(function (c) {
      if (c.nodeType === 3) out += c.textContent || '';
      else walk(c);
    });
  })(el);
  return out;
}
// closeTopSheet (head) clicks [data-modal-act="0"] — the FIRST action.
// The detail-sheet modal's first action is 'Print this sheet'
// (close:false), so that never closes it; the Close button is the
// LAST action. Redefine: click the button whose label is Close/Done,
// else the last action button.
function closeTopSheet() {
  const s = sheetEl();
  if (!s) return;
  const acts = s.querySelectorAll('[data-modal-act]');
  if (!acts.length) {
    const ovs = openSheets();
    const ov = ovs.length ? ovs[ovs.length - 1] : null;
    if (ov) ov.click();
    return;
  }
  let target = acts[acts.length - 1];
  acts.forEach(function (b) {
    const t = textOf(b).trim();
    if (t === 'Close' || t === 'Done') target = b;
  });
  target.click();
}

const fs = require('fs');
const va = require('/home/hatch/workspace/arch2struct/mvp/js/views-app.js');

// Test-settings flagship (DD1's dd1Flag): bearing 150 + storey height
// 3000 as explicit test inputs, so footings and stairs are designed.
function dd2Project(id, extraDesign) {
  const p = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  p.id = id;
  delete p.builtin;
  const s = A2S.analysis.defaultSettings(3);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  p.analysis = {
    settings: s,
    designSettings: Object.assign({
      bearingPressure: 150, bearingSource: 'soil-report',
      bearingSourceNote: 'TEST INPUT — explicit test value, not a site default',
      storeyHeightMm: 3000
    }, extraDesign || {})
  };
  A2S.store.saveProject(p);
  return p;
}
const dd2Flag = dd2Project('p-dd2');
const dd2RoofFlag = dd2Project('p-dd2-roof', { pitchDeg: 30 });
const dd2RoofSlabFlag = dd2Project('p-dd2-roofslab', { roofType: 'slab' });
// Plain-defaults flagship: NO bearing pressure, NO storey height —
// the live copy's plain-default state (footings + stairs blocked).
const dd2Plain = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
dd2Plain.id = 'p-dd2-plain';
delete dd2Plain.builtin;
dd2Plain.analysis = { settings: A2S.analysis.defaultSettings(3) };
A2S.store.saveProject(dd2Plain);

// Non-flagship SYNTHETIC project (generality — owner 2 Jan ~08:28 WAT):
// a different building, not the flagship — 2 storeys (not 3), the
// flagship's wall/room topology scaled 0.8x (different spans, so
// different M / As), 3.2 m storeys (not 3.0), parking + dwelling,
// bearing 200 kN/m² from a different source. Nothing in it is the
// flagship; the same checks that pass on the flagship must pass here.
function dd2SynthProject() {
  const S = 0.8, sc = function (v) { return +(v * S).toFixed(2); };
  const p = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  p.id = 'p-dd2-synth'; delete p.builtin;
  p.name = 'Synthetic 2-storey block (DD2 generality)';
  p.storeys = p.storeys.slice(0, 2).map(function (f, i) {
    return {
      name: i === 0 ? 'Ground floor' : 'First floor', level: i, height: 3.2,
      walls: f.walls.map(function (w) { return { x1: sc(w.x1), y1: sc(w.y1), x2: sc(w.x2), y2: sc(w.y2) }; }),
      rooms: f.rooms.map(function (r) {
        return { name: r.name, type: r.type, polygon: r.polygon.map(function (pt) { return [sc(pt[0]), sc(pt[1])]; }), labelAt: [sc(r.labelAt[0]), sc(r.labelAt[1])] };
      }),
      stairs: (f.stairs || []).map(function (fl) {
        const c = JSON.parse(JSON.stringify(fl));
        c.x0 = sc(fl.x0); c.x1 = sc(fl.x1); c.y0 = sc(fl.y0); c.y1 = sc(fl.y1);
        c.lines = fl.lines.map(function (l) { return { x1: sc(l.x1), y1: sc(l.y1), x2: sc(l.x2), y2: sc(l.y2) }; });
        c.strings = fl.strings.map(function (l) { return { x1: sc(l.x1), y1: sc(l.y1), x2: sc(l.x2), y2: sc(l.y2) }; });
        return c;
      })
    };
  });
  const s = A2S.analysis.defaultSettings(2);
  s.floorUses = ['parking-F', 'dwelling']; s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  p.analysis = {
    settings: s,
    designSettings: { bearingPressure: 200, bearingSource: 'synthetic-test', bearingSourceNote: 'TEST INPUT', storeyHeightMm: 3200 }
  };
  A2S.store.saveProject(p);
  return p;
}
const dd2Synth = dd2SynthProject();
const dd2SynthRun = dd2RunDesign(dd2Synth, dd2Synth.analysis.settings);
const dd2SynthBBS = A2S.bbs.buildBBS(dd2SynthRun.design, dd2BbsContext(dd2SynthRun));
const dd2SynthDetails = A2S.detailing.buildDetails(dd2SynthBBS, dd2SynthRun.design);
function fmt1(v) { return (Math.round(v * 10) / 10).toString(); }

function dd2RunDesign(project, settings) {
  const prefs = A2S.data.defaultPrefs();
  let lays = project.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
  lays = A2S.engine.checkContinuity(lays) || lays;
  const loads = A2S.analysis.computeLoads(project, lays, settings, prefs);
  const res = A2S.design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
function dd2BbsContext(run) {
  return {
    storeyHeightMm: run.layouts.map(function (l) {
      const h = (typeof l.height === 'number' && isFinite(l.height)) ? l.height : A2S.analysis.STANDARDS.storeyHeight;
      return h * 1000;
    }),
    fcu: run.design.settings.fcu, fy: run.design.settings.fy, coverMm: run.design.coverMm
  };
}
const dd2St = dd2Flag.analysis.settings;
const dd2Run = dd2RunDesign(dd2Flag, dd2St);
const dd2BBS = A2S.bbs.buildBBS(dd2Run.design, dd2BbsContext(dd2Run));
const dd2Details = A2S.detailing.buildDetails(dd2BBS, dd2Run.design);

// Render with navigation capture (renderRouteCtx's navigate is a noop).
function renderRouteNav(route, id) {
  const root = fakeRoot();
  const toasts = [];
  const navs = [];
  const ctx = { params: { id: id }, navigate: function (r) { navs.push(r); }, toast: function (m) { toasts.push(m); } };
  // DD3: a missing route is a FAIL check below, not a throw.
  if (!A2S.routes[route]) return { root: root, html: '', ctx: ctx, toasts: toasts, navs: navs };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, toasts: toasts, navs: navs };
}
function clickAttr(root, attr, val) {
  const els = root.querySelectorAll('[' + attr + '="' + val + '"]');
  if (!els.length) return false;
  els[0].click();
  return true;
}
function stripTags(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}
// The full-calculation <details> block, if present (null when absent).
// Depth-counting: the full calculation is flat, but the helper must
// not stop at a nested </details> if one ever appears inside it.
function calcDetailsBlock(html) {
  const s = String(html || '');
  const i = s.indexOf('a2s-calc-full');
  if (i === -1) return null;
  const open = s.lastIndexOf('<details', i);
  if (open === -1) return null;
  let depth = 0, pos = open;
  while (pos < s.length) {
    const nextOpen = s.indexOf('<details', pos);
    const nextClose = s.indexOf('</details>', pos);
    if (nextClose === -1) return null;
    if (nextOpen !== -1 && nextOpen < nextClose) { depth++; pos = nextOpen + 8; continue; }
    depth--;
    if (depth === 0) return s.slice(open, nextClose + 10);
    pos = nextClose + 10;
  }
  return null;
}
function findCheck(design, id) {
  let found = null;
  (design.checks || []).forEach(function (c) { if (c.id === id) found = c; });
  return found;
}
// Open a Checks-page member modal: render the route, switch the
// filter to All when the row is not in the default Failed list,
// click the row, return the modal HTML ('' when it never opened).
function openChecksModal(route, projectId, memberKey) {
  const r = renderRouteNav(route, projectId);
  let ok = clickAttr(r.root, 'data-member', memberKey);
  if (!ok) {
    const f = r.root.querySelectorAll('[data-filter="all"]');
    if (f.length) { f[0].click(); ok = clickAttr(r.root, 'data-member', memberKey); }
  }
  if (!ok) return { html: '', navs: r.navs, root: r.root };
  return { html: sheetHTML(), navs: r.navs, root: r.root };
}
// Open a Detailing-stage sheet modal for one BBS member.
function openSheet(projectId, kind, id, floorIndex) {
  const r = renderRouteNav('app/project/:id/detailing', projectId);
  const ok = clickAttr(r.root, 'data-detail-sheet', kind + '|' + id + '|' + floorIndex);
  if (!ok) return { html: '', navs: r.navs, root: r.root };
  return { html: sheetHTML(), navs: r.navs, root: r.root };
}
function closeAllSheets() {
  let guard = 0;
  while (openSheets().length && guard++ < 10) closeTopSheet();
}


// ---------- DD3 helpers ----------
function dd3FloorName(i) {
  const names = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor'];
  return names[i] || ('Floor ' + (i + 1));
}
function dd3Ctx(p, run, bbs, details) {
  return {
    project: p, run: run, bbs: bbs, details: details,
    AN: A2S.analysis, DS: A2S.design,
    diagrams: A2S0.diagrams, equations: A2S0.equations,
    calcHTML: function (kind, entry, opts) {
      if (!va.calcViewHTML) return '';
      return va.calcViewHTML(kind, entry, { AN: A2S.analysis, run: run, open: opts && opts.open });
    },
    floorName: dd3FloorName, today: '2027-01-02'
  };
}
const dd3FlagCtx = dd3Ctx(dd2Flag, dd2Run, dd2BBS, dd2Details);
const dd3SynthCtx = dd3Ctx(dd2Synth, dd2SynthRun, dd2SynthBBS, dd2SynthDetails);
const DOCS = A2S0.documents;
function docHTML(ctx, which) {
  if (!DOCS) return '';
  try { return which === 'det' ? DOCS.detailingHTML(ctx) : DOCS.calculationsHTML(ctx); }
  catch (e) { return 'DOC-ERROR: ' + e.message; }
}
const dd3Det = docHTML(dd3FlagCtx, 'det');
const dd3Calc = docHTML(dd3FlagCtx, 'calc');
const dd3Comp = DOCS ? DOCS.completeness(dd3FlagCtx) : null;
function countOcc(html, s) { return String(html || '').split(s).length - 1; }
function sectionOf(html, anchor) {
  const s = String(html || '');
  const i = s.indexOf('id="' + anchor + '"');
  if (i === -1) return '';
  const next = s.indexOf('<section class="a2s-doc-member"', i + 1);
  return next === -1 ? s.slice(i) : s.slice(i, next);
}
// A raw plain-text formula string of the "M/(b*d^2*fcu)" kind:
// a letter (or symbol) over a parenthesised product — the thing the
// owner (2 Jan ~09:02 WAT) said must never appear as plain text.
// A bare ratio label like "L/d" is not one of these.
const RAW_FORMULA = /[A-Za-z][A-Za-z0-9']*\s*\/\s*\([^)]*\*[^)]*\)/;
function styleText() {
  var out = '';
  (headEl.children || []).forEach(function (c) {
    // The stub's textContent is a plain property (not text
    // children) — injectStyle sets it directly.
    if (c.tagName === 'STYLE') out += (c.textContent || '') + textOf(c);
  });
  return out;
}

console.log('\n== A. Modules, routes, completeness ==');
check('A1: js/diagrams.js loads (pure BMD/SFD module)', !!A2S0.diagrams && typeof A2S0.diagrams.beamDiagram === 'function');
check('A2: js/equations.js loads (shared equation helper)', !!A2S0.equations && typeof A2S0.equations.renderFormula === 'function');
check('A3: js/documents.js loads (the two documents)', !!DOCS && typeof DOCS.detailingHTML === 'function' && typeof DOCS.calculationsHTML === 'function');
check('A4: documents index route exists', !!A2S.routes['app/project/:id/documents']);
check('A5: detailing document route exists', !!A2S.routes['app/project/:id/documents/detailing']);
check('A6: calculations document route exists', !!A2S.routes['app/project/:id/documents/calculations']);
check('A7: bare documents route exists (no-project state)', !!A2S.routes['app/documents']);
check('A8: completeness — 261 members enumerated (91 beams + 74 columns + 49 slabs + 22 footings + 6 stairs + 19 transfer beams)',
  dd3Comp && dd3Comp.total === 261, dd3Comp ? 'total=' + dd3Comp.total : 'no documents module');
check('A9: completeness — 212 full, 49 flagged gaps (30 slabs + 19 transfer beams, none silently omitted)',
  dd3Comp && dd3Comp.full === 212 && dd3Comp.gaps.length === 49, dd3Comp ? 'full=' + dd3Comp.full + ' gaps=' + dd3Comp.gaps.length : 'no documents module');
check('A10: completeness — every member has a detailing section',
  !!dd3Comp && dd3Comp.items.every(function (it) { return dd3Det.indexOf('id="' + it.detAnchor + '"') !== -1; }),
  dd3Comp ? 'missing=' + dd3Comp.items.filter(function (it) { return dd3Det.indexOf('id="' + it.detAnchor + '"') === -1; }).map(function (it) { return it.kind + ':' + it.id; }).slice(0, 5).join(',') : 'no documents module');
check('A11: completeness — every member has a calculations section',
  !!dd3Comp && dd3Comp.items.every(function (it) { return dd3Calc.indexOf('id="' + it.calcAnchor + '"') !== -1; }),
  dd3Comp ? 'missing=' + dd3Comp.items.filter(function (it) { return dd3Calc.indexOf('id="' + it.calcAnchor + '"') === -1; }).map(function (it) { return it.kind + ':' + it.id; }).slice(0, 5).join(',') : 'no documents module');
check('A12: completeness statement shown in both documents ("212 of 261")',
  dd3Det.indexOf('212 of 261') !== -1 && dd3Calc.indexOf('212 of 261') !== -1);
check('A13: floor order ground → top in both documents',
  dd3Det.indexOf('id="det-floor-0"') < dd3Det.indexOf('id="det-floor-1"') && dd3Det.indexOf('id="det-floor-1"') < dd3Det.indexOf('id="det-floor-2"') &&
  dd3Calc.indexOf('id="calc-floor-0"') < dd3Calc.indexOf('id="calc-floor-1"') && dd3Calc.indexOf('id="calc-floor-1"') < dd3Calc.indexOf('id="calc-floor-2"'));
check('A14: gaps are flagged, not omitted — ground-bearing slabs named',
  dd3Det.indexOf('Ground-bearing slab') !== -1 && dd3Calc.indexOf('Ground-bearing slab') !== -1);
check('A15: gaps are flagged — transfer beams with no geometry named',
  dd3Det.indexOf('No transfer beam was drawn') !== -1);
check('A16: gaps are flagged — building section/elevation flagged, not invented',
  dd3Det.indexOf('Building section / elevation') !== -1 && dd3Calc.indexOf('Building section / elevation') !== -1);
check('A17: gaps are flagged — pedestal, hooks, walls named in both documents',
  dd3Det.indexOf('Pedestal') !== -1 && dd3Det.indexOf('Hooks') !== -1 && dd3Det.indexOf('Walls:') !== -1 &&
  dd3Calc.indexOf('Pedestal') !== -1 && dd3Calc.indexOf('Hooks') !== -1);
check('A18: every floor lists all its members — per-floor, per-kind headings carry the counts',
  !!dd3Comp && [0, 1, 2].every(function (fi) {
    return ['beam', 'column', 'slab', 'stair', 'transfer-beam'].every(function (kind) {
      const n = dd3Comp.items.filter(function (it) { return it.floorIndex === fi && it.kind === kind; }).length;
      if (!n) return true;
      const label = { beam: 'Beams', column: 'Columns', slab: 'Slabs', stair: 'Stairs', 'transfer-beam': 'Transfer beams' }[kind];
      return dd3Det.indexOf(label + ' — ' + n) !== -1 && dd3Calc.indexOf(label + ' — ' + n) !== -1;
    });
  }));

console.log('\n== B. Numbers match the per-member views and the BBS ==');
check('B1: BBS total 11,494.59 kg (test settings) in the Detailing Package',
  dd3Det.indexOf('11494.59') !== -1, 'det has ' + (dd3Det.match(/11494\.59/g) || []).length + ' occurrence(s)');
check('B2: BBS full table — 611 lines in the document',
  countOcc(dd3Det, '<tr>') >= 611 + 1, 'tr count=' + countOcc(dd3Det, '<tr>'));
check('B3: B17 midspan moment 297.4 kN·m in its calculations section',
  sectionOf(dd3Calc, 'calc-beam-B17-f0').indexOf('297.4') !== -1);
check('B4: B17 As required 2208.6 mm² (0.87·fy, test settings — DD2 pin B2b) in its calculations section',
  sectionOf(dd3Calc, 'calc-beam-B17-f0').indexOf('2208.6') !== -1);
const b17Sheet = openSheet('p-dd2', 'beam', 'B17', 0);
check('B5: the per-member sheet agrees — B17 sheet shows the same 297.4 and 2208.6',
  b17Sheet.html.indexOf('297.4') !== -1 && b17Sheet.html.indexOf('2208.6') !== -1);
check('B6: deflection shown — the analysis table has a Deflection column with L/d values',
  dd3Calc.indexOf('Deflection L/d') !== -1 && /\/\s*\d+\.\d+/.test(dd3Calc));
const b1 = dd2Run.design.beams.filter(function (b) { return b.id === 'B1' && b.floorIndex === 0; })[0];
const b1Def = b1 && b1.design && b1.design.deflection ? (Math.round(b1.design.deflection.actual * 100) / 100).toString() : '';
check('B7: B1 deflection actual ' + b1Def + ' appears in its calculations section',
  b1Def !== '' && sectionOf(dd3Calc, 'calc-beam-B1-f0').indexOf(b1Def) !== -1, 'b1Def=' + b1Def);
check('B8: summary table — every member, one row each (261 rows + header)',
  (function () {
    const s = dd3Calc;
    const i = s.indexOf('id="calc-summary"');
    if (i === -1) return false;
    const seg = s.slice(i);
    return countOcc(seg, '<tr>') === 262;
  })(), 'summary tr count=' + (function () { const i = dd3Calc.indexOf('id="calc-summary"'); return i === -1 ? -1 : countOcc(dd3Calc.slice(i), '<tr>'); })());
check('B9: steel factor 0.87·fy = 400.2 N/mm² on both covers (Amendment 3, γm = 1.15)',
  dd3Det.indexOf('0.87·fy = 400.2') !== -1 && dd3Calc.indexOf('0.87·fy = 400.2') !== -1);
check('B10: cover is the engine\'s real cover — 25 mm superstructure, 40 mm footings (not the spec shorthand 30 mm)',
  dd3Det.indexOf('25 mm (superstructure)') !== -1 && dd3Det.indexOf('40 mm (footings)') !== -1);
closeAllSheets();

console.log('\n== C. BMD/SFD — recomputed from the governing analysis case ==');
const b17 = dd2Run.design.beams.filter(function (b) { return b.id === 'B17' && b.floorIndex === 0; })[0];
let b17Diag = null;
try { b17Diag = A2S0.diagrams ? A2S0.diagrams.beamDiagram(A2S.design, A2S.analysis, dd2Run, b17) : null; } catch (e) { b17Diag = null; }
check('C1: B17 diagram recomputes — governing case "even", max M within 0.05 kN·m of the retained 297.414',
  b17Diag && b17Diag.ok && b17Diag.caseId === 'even' && Math.abs(b17Diag.maxM - 297.414) < 0.05,
  b17Diag ? 'case=' + b17Diag.caseId + ' maxM=' + b17Diag.maxM : 'no diagram');
check('C2: B17 diagram is not a naive equivalent-UDL curve — wL²/8 misses the retained midspan moment by >10 kN·m',
  b17Diag && Math.abs((b17Diag.w * b17Diag.L * b17Diag.L / 8) - 297.414) > 10,
  b17Diag ? 'wL2/8=' + (b17Diag.w * b17Diag.L * b17Diag.L / 8).toFixed(1) : 'no diagram');
check('C3: diagram SVG has a bending moment and a shear force diagram',
  b17Diag && (function () { const svg = A2S0.diagrams.diagramSvg(b17Diag, b17); return svg.indexOf('<svg') !== -1 && svg.indexOf('Bending moment') !== -1 && svg.indexOf('Shear force') !== -1; })());
let diagOk = 0, diagBad = [];
dd2Run.design.beams.forEach(function (b) {
  try {
    const d = A2S0.diagrams.beamDiagram(A2S.design, A2S.analysis, dd2Run, b);
    if (d && d.ok && d.verified && d.verified.midErr <= 0.05 && d.verified.vLErr <= 0.05 && d.verified.vRErr <= 0.05) diagOk++;
    else diagBad.push(b.id + ' f' + b.floorIndex);
  } catch (e) { diagBad.push(b.id + ' f' + b.floorIndex + ' threw'); }
});
check('C4: all 91 beams get a verified diagram (mid + both end shears within 0.05 of the retained envelope)',
  diagOk === 91, 'ok=' + diagOk + ' bad=' + diagBad.slice(0, 5).join(','));
check('C5: every beam\'s calculations entry carries its diagram (91 diagram blocks)',
  countOcc(dd3Calc, 'a2s-doc-diagram') === 91, 'count=' + countOcc(dd3Calc, 'a2s-doc-diagram'));
const b9 = dd2Run.design.beams.filter(function (b) { return b.id === 'B9' && b.floorIndex === 0; })[0];
let b9Diag = null;
try { b9Diag = A2S0.diagrams ? A2S0.diagrams.beamDiagram(A2S.design, A2S.analysis, dd2Run, b9) : null; } catch (e) { b9Diag = null; }
check('C6: B9 single-span point-load quirk is flagged (true curve peak 372.048, engine midspan 384.226) and explained in the document',
  b9Diag && b9Diag.midQuirk && /372/.test(b9Diag.midQuirk) && sectionOf(dd3Calc, 'calc-beam-B9-f0').indexOf('372') !== -1,
  b9Diag ? 'quirk=' + (b9Diag.midQuirk || '').slice(0, 80) : 'no diagram');
const b4 = dd2Run.design.beams.filter(function (b) { return b.id === 'B4' && b.floorIndex === 0; })[0];
let b4Diag = null;
try { b4Diag = A2S0.diagrams ? A2S0.diagrams.beamDiagram(A2S.design, A2S.analysis, dd2Run, b4) : null; } catch (e) { b4Diag = null; }
check('C7: B4 hogs end to end — the diagram notes "no sagging moment" instead of faking one',
  b4Diag && b4Diag.noSagging && sectionOf(dd3Calc, 'calc-beam-B4-f0').indexOf('hogs end to end') !== -1,
  b4Diag ? 'noSagging=' + b4Diag.noSagging : 'no diagram');
const deepCount = dd2Run.design.beams.filter(function (b) { return b.design && b.design.deepBeam; }).length;
check('C8: deep-beam spans say so — "Deep beam" appears once per deep span (' + deepCount + ' in the run)',
  countOcc(dd3Calc, 'Deep beam') === deepCount, 'count=' + countOcc(dd3Calc, 'Deep beam') + ' deep=' + deepCount);
check('C9: every full member\'s calculations entry has its diagram (DD1 sheet SVG) next to the calculation',
  !!dd3Comp && dd3Comp.items.filter(function (it) { return it.status === 'full'; }).every(function (it) {
    return sectionOf(dd3Calc, it.calcAnchor).indexOf('<svg') !== -1;
  }), dd3Comp ? 'without svg=' + dd3Comp.items.filter(function (it) { return it.status === 'full' && sectionOf(dd3Calc, it.calcAnchor).indexOf('<svg') === -1; }).map(function (it) { return it.kind + ':' + it.id; }).slice(0, 5).join(',') : 'no documents module');
check('C10: every full member\'s detailing entry has its drawn sheet (SVG) next to the bars',
  !!dd3Comp && dd3Comp.items.filter(function (it) { return it.status === 'full'; }).every(function (it) {
    return sectionOf(dd3Det, it.detAnchor).indexOf('<svg') !== -1;
  }), dd3Comp ? 'without svg=' + dd3Comp.items.filter(function (it) { return it.status === 'full' && sectionOf(dd3Det, it.detAnchor).indexOf('<svg') === -1; }).map(function (it) { return it.kind + ':' + it.id; }).slice(0, 5).join(',') : 'no documents module');

console.log('\n== D. Reachability, TOC, cross-references, print ==');
const detRoute = renderRouteCtx('app/project/:id/detailing', 'p-dd2');
check('D1: Detailing stage has a Documents entry',
  detRoute.html.indexOf('documents') !== -1 && /Documents/.test(stripTags(detRoute.html)));
const expRoute = renderRouteCtx('app/project/:id/export', 'p-dd2');
check('D2: Export route has a Documents card (Detailing Package + Design Calculations)',
  expRoute.html.indexOf('Detailing Package') !== -1 && expRoute.html.indexOf('Design Calculations') !== -1);
const docIndex = renderRouteCtx('app/project/:id/documents', 'p-dd2');
check('D3: documents index renders with links to both documents',
  docIndex.html.indexOf('Detailing Package') !== -1 && docIndex.html.indexOf('Design Calculations') !== -1 &&
  docIndex.html.indexOf('/documents/detailing') !== -1 && docIndex.html.indexOf('/documents/calculations') !== -1);
const detDocRoute = renderRouteCtx('app/project/:id/documents/detailing', 'p-dd2');
check('D4: detailing document route renders the full document (cover + B17 + BBS)',
  detDocRoute.html.indexOf('a2s-doc-detailing') !== -1 && detDocRoute.html.indexOf('B17') !== -1 && detDocRoute.html.indexOf('Bar bending schedule') !== -1);
const calcDocRoute = renderRouteCtx('app/project/:id/documents/calculations', 'p-dd2');
check('D5: calculations document route renders the full document (cover + B17 + summary)',
  calcDocRoute.html.indexOf('a2s-doc-calculations') !== -1 && calcDocRoute.html.indexOf('B17') !== -1 && calcDocRoute.html.indexOf('Summary table') !== -1);
check('D6: Detailing Package TOC jumps all resolve to anchors in the document',
  (function () {
    const toc = dd3Det.slice(dd3Det.indexOf('a2s-doc-toc'), dd3Det.indexOf('</nav>'));
    const hrefs = [];
    const re = /href="#([^"]+)"/g; let m;
    while ((m = re.exec(toc))) hrefs.push(m[1]);
    return hrefs.length >= 7 && hrefs.every(function (a) { return dd3Det.indexOf('id="' + a + '"') !== -1; });
  })());
check('D7: Design Calculations TOC jumps all resolve to anchors in the document',
  (function () {
    const toc = dd3Calc.slice(dd3Calc.indexOf('a2s-doc-toc'), dd3Calc.indexOf('</nav>'));
    const hrefs = [];
    const re = /href="#([^"]+)"/g; let m;
    while ((m = re.exec(toc))) hrefs.push(m[1]);
    return hrefs.length >= 9 && hrefs.every(function (a) { return dd3Calc.indexOf('id="' + a + '"') !== -1; });
  })());
check('D8: cross-references resolve — every detailing doc link lands on a calculations anchor',
  (function () {
    const anchors = [];
    const re = /data-doc-anchor="([^"]+)"/g; let m;
    while ((m = re.exec(dd3Det))) anchors.push(m[1]);
    return anchors.length >= 261 && anchors.every(function (a) { return a.indexOf('calc-') === 0 && dd3Calc.indexOf('id="' + a + '"') !== -1; });
  })(), 'det anchors=' + countOcc(dd3Det, 'data-doc-anchor'));
check('D9: cross-references resolve — every calculations doc link lands on a detailing anchor',
  (function () {
    const anchors = [];
    const re = /data-doc-anchor="([^"]+)"/g; let m;
    while ((m = re.exec(dd3Calc))) anchors.push(m[1]);
    return anchors.length >= 261 && anchors.every(function (a) { return a.indexOf('det-') === 0 && dd3Det.indexOf('id="' + a + '"') !== -1; });
  })(), 'calc anchors=' + countOcc(dd3Calc, 'data-doc-anchor'));
check('D10: per-member view links to its place in BOTH documents (B17 sheet)',
  b17Sheet.html.indexOf('data-doc-anchor="det-beam-B17-f0"') !== -1 && b17Sheet.html.indexOf('data-doc-anchor="calc-beam-B17-f0"') !== -1);
closeAllSheets();
const detDocRoute2 = renderRouteNav('app/project/:id/documents/detailing', 'p-dd2');
const printBtn = detDocRoute2.root.querySelectorAll('[data-print]');
let printOk = false, printErr = '';
try {
  if (printBtn.length) { printBtn[0].click(); printOk = true; }
} catch (e) { printErr = e.message; }
const pa = printAreaHTML();
check('D11: download prints the FULL document to the print area (not a screenshot, not partial)',
  printOk && pa.indexOf('Detailing Package') !== -1 && pa.indexOf('B17') !== -1 && pa.indexOf('Bar bending schedule') !== -1 && pa.length > 20000,
  'printOk=' + printOk + ' err=' + printErr + ' printAreaLen=' + pa.length);
A2S.store.clearOpenProjectId();
const bareDocs = renderRouteCtx('app/documents', 'p-dd2');
check('D12: bare documents route does not leak a project — it shows the no-project state',
  stripTags(bareDocs.html).indexOf('B17') === -1 && /open a project|no project|Open a project/i.test(stripTags(bareDocs.html)));
A2S.store.setOpenProjectId('p-dd2');
const bareDocsOpen = renderRouteNav('app/documents', 'p-dd2');
check('D12a: bare documents route restores the open project (continuity, not a leak)',
  bareDocsOpen.navs.indexOf('#/app/project/p-dd2/documents') !== -1, 'navs=' + JSON.stringify(bareDocsOpen.navs));
A2S.store.clearOpenProjectId();
const calcDocRoute2 = renderRouteCtx('app/project/:id/documents/calculations', 'p-dd2');
let tocLink = null, sumLink = null;
calcDocRoute2.root.querySelectorAll('a').forEach(function (a) {
  if (a.getAttribute('href') === '#calc-floor-1') tocLink = a;
  if (a.getAttribute('href') === '#calc-beam-B17-f0') sumLink = a;
});
check('D13: TOC + summary-table jumps are bound to scroll in place (they must not change the route hash — headless probe, 2 Jan 2027)',
  !!tocLink && tocLink._listeners && tocLink._listeners.click && tocLink._listeners.click.length > 0 &&
  !!sumLink && sumLink._listeners && sumLink._listeners.click && sumLink._listeners.click.length > 0);

console.log('\n== E. PRESENTATION — real equations, not plain text (owner 2 Jan ~09:02 WAT) ==');
const b17CalcSec = sectionOf(dd3Calc, 'calc-beam-B17-f0');
check('E1: B17 full calculation contains structured equation markup (fractions + sub/superscripts)',
  countOcc(b17CalcSec, 'a2s-frac') >= 3 && b17CalcSec.indexOf('<sub>') !== -1 && b17CalcSec.indexOf('<sup>') !== -1,
  'fracs=' + countOcc(b17CalcSec, 'a2s-frac'));
check('E2: no raw plain-text formula strings of the "M/(b*d^2*fcu)" kind in B17\'s full calculation',
  !RAW_FORMULA.test(stripTags(b17CalcSec)) && stripTags(b17CalcSec).indexOf('d^2') === -1 && stripTags(b17CalcSec).indexOf('M/(b') === -1,
  'raw=' + (stripTags(b17CalcSec).match(/M\/\(b\*d\^2\*fcu\)/g) || []).length);
check('E3: the equation shows the substituted values (where-line) — "where" + M = 297.4 kN·m',
  b17CalcSec.indexOf('where') !== -1 && b17CalcSec.indexOf('297.4') !== -1);
const b17Full = calcDetailsBlock(b17Sheet.html);
check('E4: the DD2 per-member view is reworked too — B17 sheet full calculation has equation markup',
  b17Full && b17Full.indexOf('a2s-frac') !== -1 && b17Full.indexOf('<sub>') !== -1,
  b17Full ? 'fracs=' + countOcc(b17Full, 'a2s-frac') : 'no full-calc block');
check('E5: the reworked DD2 full calculation has no raw "M/(b*d^2*fcu)"-kind strings either',
  b17Full && !RAW_FORMULA.test(stripTags(b17Full)) && stripTags(b17Full).indexOf('d^2') === -1);
const b17Short = b17Sheet.html.slice(0, b17Sheet.html.indexOf('a2s-calc-full'));
check('E6: the short plain summary stays plain text (no equation markup in it)',
  b17Short.indexOf('a2s-frac') === -1);
check('E7: numbers are identical after the rework — the sheet still shows 2208.6 and 297.4',
  b17Sheet.html.indexOf('2208.6') !== -1 && b17Sheet.html.indexOf('297.4') !== -1);
const loadsRoute = renderRouteCtx('app/project/:id/loads', 'p-dd2');
const firstCol = dd2Run.loads.perFloor[0].columns[0];
const takeKey = 'column:0:' + firstCol.id;
let loadsEq = false, loadsModal = '';
const viewBtns = loadsRoute.root.querySelectorAll('[data-loads-view="takedown"]');
if (viewBtns.length) viewBtns[0].click(); // the takedown rows live behind this tab
const okTake = clickAttr(loadsRoute.root, 'data-take', takeKey);
if (okTake) { loadsModal = sheetHTML(); loadsEq = loadsModal.indexOf('a2s-eq-step') !== -1 && loadsModal.indexOf('where beam reactions') !== -1; }
check('E8: the Loads page trace lines are equation-rendered too (column takedown modal shows equation lines with substituted values)',
  loadsEq, 'takeKey=' + takeKey + ' modal=' + (loadsModal ? loadsModal.slice(0, 200) : '(none)'));
closeAllSheets();

console.log('\n== F. 390px + desktop (CSS pins; headless-Chromium probe in the build log) ==');
const css = styleText();
check('F1: equation CSS exists — .a2s-frac with a vinculum (border-top) + .a2s-eq',
  css.indexOf('.a2s-frac') !== -1 && css.indexOf('border-top') !== -1 && css.indexOf('.a2s-eq') !== -1);
check('F2: equation steps scroll horizontally instead of overflowing the page at 390px',
  css.indexOf('.a2s-eq-step') !== -1 && css.indexOf('overflow-x') !== -1);
check('F3: document tables scroll instead of overflowing at 390px',
  css.indexOf('.a2s-doc-table-wrap') !== -1 && css.indexOf('overflow-x') !== -1);
check('F4: print CSS — each floor starts a clean page, member sections avoid breaking mid-diagram',
  css.indexOf('.a2s-doc-floor') !== -1 && css.indexOf('break-before') !== -1 && css.indexOf('.a2s-doc-member') !== -1 && css.indexOf('break-inside') !== -1);
check('F5: document cover breaks cleanly after it in print',
  css.indexOf('.a2s-doc-cover') !== -1 && css.indexOf('break-after') !== -1);

console.log('\n== G. Generality — a non-flagship project gets both documents (owner 2 Jan ~08:28 WAT) ==');
const dd3SynthDet = docHTML(dd3SynthCtx, 'det');
const dd3SynthCalc = docHTML(dd3SynthCtx, 'calc');
const dd3SynthComp = DOCS ? DOCS.completeness(dd3SynthCtx) : null;
check('G1: synthetic project has its own member counts (not the flagship\'s 261)',
  dd3SynthComp && dd3SynthComp.total !== 261, dd3SynthComp ? 'total=' + dd3SynthComp.total : 'no documents module');
check('G2: every synthetic member has a section in both documents',
  !!dd3SynthComp && dd3SynthComp.items.every(function (it) {
    return dd3SynthDet.indexOf('id="' + it.detAnchor + '"') !== -1 && dd3SynthCalc.indexOf('id="' + it.calcAnchor + '"') !== -1;
  }));
check('G3: no flagship leak — the synthetic documents never name the flagship project',
  dd3SynthDet.indexOf('p-flag') === -1 && dd3SynthCalc.indexOf('p-flag') === -1 &&
  dd3SynthDet.indexOf(A2S.data.EXAMPLES[0].name) === -1 && dd3SynthCalc.indexOf(A2S.data.EXAMPLES[0].name) === -1);
check('G4: no flagship leak — the synthetic documents never show the flagship BBS total 11,494.59 kg',
  dd3SynthDet.indexOf('11494.59') === -1 && dd3SynthCalc.indexOf('11494.59') === -1);
check('G5: synthetic documents show the synthetic building (2 storeys — no Second floor)',
  dd3SynthDet.indexOf('Ground floor') !== -1 && dd3SynthDet.indexOf('First floor') !== -1 && dd3SynthDet.indexOf('Second floor') === -1 &&
  dd3SynthCalc.indexOf('Second floor') === -1);
check('G6: synthetic documents show the synthetic inputs — bearing 200 kN/m² in the calculations basis, the synthetic name on the detailing cover',
  dd3SynthCalc.indexOf('200 kN/m²') !== -1 && dd3SynthDet.indexOf('Synthetic 2-storey block') !== -1);
check('G7: synthetic beams get verified diagrams too',
  dd3SynthComp && dd2SynthRun.design.beams.every(function (b) {
    try {
      const d = A2S0.diagrams.beamDiagram(A2S.design, A2S.analysis, dd2SynthRun, b);
      return d && d.ok;
    } catch (e) { return false; }
  }));

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('DD3 SUITE FAILED'); process.exit(1); }
console.log('ALL DD3 CHECKS PASSED');
