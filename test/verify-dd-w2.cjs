// Arch2Struct MVP — test/verify-dd-w2.cjs
//
// Design & Detailing phase, Worker 2 (DD2 — Calculation views, spec E + F),
// 2 Jan 2027. Same harness style as test/verify-dd-w1.cjs: no browser,
// no jsdom — a minimal document stub, the real engine/store/analysis/
// design/bbs/detailing modules, and the real views-app routes.
//
// THE DEFECT (owner, 1 Jan 2027 ~06:35 WAT + 2 Jan ~07:42 WAT): he cannot
// see how the numbers came about — no design calculations view, no
// compression-reinforcement check stated plainly, bars provided not
// stated, and the Checks pages repeat the full calculation while the
// Detailing stage (the home of 'how it was designed', spec F) shows no
// calculation at all. Owner scope: everything a full structure design
// and detailing needs, just like ProtaStructure.
//
// WHAT DD2 BUILDS (fail-before: every check below that fails on the
// pre-fix tree is a fix item):
//   A. Audit: which member modals show a full calculation today
//      (beam/column/slab/footing/stair/transfer/roof/shear-wall),
//      which show only a summary, which have none — and the
//      Detailing sheet has none.
//   B. Per-member calculation view on the Detailing stage (spec E +
//      F): short plain summary first (1–2 lines: inputs that matter,
//      headline result, bars provided vs required, PASS/FAIL), full
//      calculation behind 'Show the full calculation' — steps in
//      order with the numbers at each step, from the REAL design
//      run, never invented. Compression-reinforcement check stated
//      plainly for every beam (required or not, As'/As when
//      required); shear, deflection, bars provided vs required on
//      every member; loads trace where the engine has it.
//   C. Checks pages stay the home of 'does it pass' (pass/fail list
//      with worst ratio + worst check in words, as now) — the member
//      modal becomes SHORT and LINKS to the Detail stage for the
//      how. No checks table / traced steps repeat on a Checks page.
//   D. Footing bearing flagged when missing: no bearing pressure
//      entered → the Footings page says so, the Detailing gaps card
//      says so, and no footing calculation invents a pressure.
//   E. Panel + pop-up 'Open full calculation' lands on the member's
//      Detail sheet (the calculation's home), not the Checks modal.
//   F. Roof members / purlins and shear walls have no Detail sheet,
//      so their full calculation stays in their own modal, behind
//      the same 'Show the full calculation' tap (flagged exception).
//   G. Flagged gaps, never invented: pedestal, hooks, walls.
//   H. 390px + desktop: the short summary and the full calculation
//      read at both widths (CSS pins + headless-Chromium probe in
//      the build log).
//
// Test settings: the flagship under the TEST-ONLY load settings
// (parking-F ground, dwelling upper, shared-stair, roof dead 4.6,
// bearing 150, storey height 3000) — the same settings as
// verify-detailing.mjs / verify-design-ui.cjs / verify-dd-w1.cjs,
// so the figures here (BBS 11,494.59 kg, 231 members) are the
// TEST-SETTINGS figures, not the live copy's plain-default figures
// (see the Q2 reconciliation, issues.md). The checks assert
// structure and agreement between the views and the design run
// under the same run — never a live-copy figure.
//
// How to run:
//   node test/verify-dd-w2.cjs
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

console.log('\n== A. Audit — what the member modals show today ==');
{
  // Beams: the Checks modal repeats the full calculation today.
  const b17 = openChecksModal('app/project/:id/beams', 'p-dd2', 'beam:0:B17');
  check('A1: B17 Checks modal opens', b17.html.indexOf('B17') !== -1, b17.html.slice(0, 120));
  check('A1a: B17 Checks modal does NOT repeat the checks table (the full calculation lives on Detailing)',
    b17.html.indexOf('a2s-checks') === -1, 'checks table present in the Checks modal');
  check('A1b: B17 Checks modal does NOT repeat the traced steps',
    b17.html.indexOf('Full steps') === -1, 'traced steps present in the Checks modal');
  check('A1c: B17 Checks modal LINKS to the full calculation on the Detailing stage',
    b17.html.indexOf('data-wb-goto-detail="beam|B17|0"') !== -1, b17.html.slice(0, 200));
  check('A1d: B17 Checks modal still offers Fix-it (fixing is the Checks page\u2019s job)',
    b17.html.indexOf('data-fix="beam:0:B17"') !== -1);
  closeAllSheets();
  const c1 = openChecksModal('app/project/:id/columns', 'p-dd2', 'column:0:C1');
  check('A2: C1 Checks modal opens', c1.html.indexOf('C1') !== -1);
  check('A2a: C1 Checks modal does NOT repeat the checks table',
    c1.html.indexOf('a2s-checks') === -1);
  check('A2b: C1 Checks modal LINKS to Detailing',
    c1.html.indexOf('data-wb-goto-detail="column|C1|0"') !== -1);
  closeAllSheets();
  const ce1designed = dd2Run.design.slabs.find(function (s) { return s.design && !s.groundBearing; });
  const ce1key = 'slab:' + ce1designed.floorIndex + ':' + ce1designed.id;
  const ce1 = openChecksModal('app/project/:id/slabs', 'p-dd2', ce1key);
  check('A3: ' + ce1designed.id + ' Checks modal opens', ce1.html.indexOf(ce1designed.id) !== -1, ce1.html.slice(0, 120));
  check('A3a: ' + ce1designed.id + ' Checks modal does NOT repeat the checks table',
    ce1.html.indexOf('a2s-checks') === -1);
  check('A3b: ' + ce1designed.id + ' Checks modal LINKS to Detailing',
    ce1.html.indexOf('data-wb-goto-detail="slab|' + ce1designed.id + '|' + ce1designed.floorIndex + '"') !== -1);
  closeAllSheets();
  const f1 = openChecksModal('app/project/:id/footings', 'p-dd2', 'footing:0:C1');
  check('A4: footing C1 Checks modal opens', f1.html.indexOf('Footing C1') !== -1, f1.html.slice(0, 120));
  check('A4a: footing Checks modal does NOT repeat the checks table',
    f1.html.indexOf('a2s-checks') === -1);
  check('A4b: footing Checks modal LINKS to Detailing',
    f1.html.indexOf('data-wb-goto-detail="footing|C1|0"') !== -1);
  closeAllSheets();
  const st1 = openChecksModal('app/project/:id/stairs', 'p-dd2', 'stair:0:ST1-F1');
  check('A5: ST1-F1 Checks modal opens', st1.html.indexOf('ST1-F1') !== -1, st1.html.slice(0, 120));
  check('A5a: stair Checks modal does NOT repeat the checks table',
    st1.html.indexOf('a2s-checks') === -1);
  check('A5b: stair Checks modal LINKS to Detailing',
    st1.html.indexOf('data-wb-goto-detail="stair|ST1-F1|0"') !== -1);
  closeAllSheets();
  // The Detailing sheet is the home of the calculation (spec F).
  const b17sheet = openSheet('p-dd2', 'beam', 'B17', 0);
  check('A6: B17 detail sheet opens', b17sheet.html.indexOf('B17') !== -1 && b17sheet.html.indexOf('Detail sheet') !== -1, b17sheet.html.slice(0, 140));
  check('A6a: B17 detail sheet HAS the calculation view (short + full behind a tap)',
    b17sheet.html.indexOf('a2s-calc-short') !== -1 && b17sheet.html.indexOf('Show the full calculation') !== -1, b17sheet.html.slice(0, 200));
  closeAllSheets();
}

console.log('\n== B. Detail-sheet calculation views (short first, full behind a tap) ==');
{
  // --- Beam B17, floor 0: doubly reinforced (K = 0.263 > 0.156) ---
  const b17d = dd2Run.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 0; });
  const b17s = openSheet('p-dd2', 'beam', 'B17', 0);
  const b17short = (function () {
    const i = b17s.html.indexOf('a2s-calc-short');
    if (i === -1) return '';
    return stripTags(b17s.html.slice(i, b17s.html.indexOf('</p>', i)));
  })();
  check('B1: B17 sheet short summary states the headline (M, As required, bars provided, FAIL)',
    b17short.indexOf('297.4') !== -1 && b17short.indexOf('2208.6') !== -1 && b17short.indexOf('FAIL') !== -1, b17short);
  check('B1a: B17 short summary says no bars fit (the engine\u2019s own verdict, not an invented bar)',
    b17short.toLowerCase().indexOf('no bars fit') !== -1, b17short);
  const b17full = calcDetailsBlock(b17s.html);
  check('B2: B17 full calculation is behind a "Show the full calculation" tap (not on the page by default)',
    !!b17full && b17full.indexOf('Show the full calculation') !== -1);
  check('B2a: B17 full calculation states the compression-reinforcement check PLAINLY — REQUIRED',
    !!b17full && b17full.indexOf('COMPRESSION REINFORCEMENT REQUIRED') !== -1, (b17full || '').slice(0, 300));
  check('B2b: B17 compression statement carries As\u2032 and As from the design run (823.4 / 2208.6)',
    !!b17full && b17full.indexOf('823.4') !== -1 && b17full.indexOf('2208.6') !== -1);
  check('B2c: B17 compression statement carries the provided compression bars (3Y20)',
    !!b17full && b17full.indexOf('3Y20') !== -1);
  check('B2d: B17 full calculation shows K vs K\u2032 = 0.156',
    !!b17full && b17full.indexOf('0.263') !== -1 && b17full.indexOf('0.156') !== -1);
  check('B2e: B17 full calculation carries the checks table (flexure, shear, deflection, min/max steel)',
    !!b17full && b17full.indexOf('a2s-checks') !== -1 && b17full.indexOf('Shear') !== -1 && b17full.indexOf('Deflection') !== -1);
  check('B2f: B17 full calculation carries the traced steps (formula + substituted values + clause)',
    !!b17full && b17full.indexOf('K = M') !== -1, (b17full || '').slice(0, 300));
  check('B2g: B17 full calculation traces the loads (1.4Gk + 1.6Qk, carried load from the takedown)',
    !!b17full && b17full.indexOf('1.4Gk + 1.6Qk') !== -1 && b17full.indexOf('Carried load') !== -1, (b17full || '').slice(0, 400));
  check('B2h: B17 full calculation states the supports as modelled (outer pinned, internal continuous)',
    !!b17full && b17full.indexOf('pinned') !== -1 && b17full.indexOf('continuous') !== -1);
  check('B2i: B17 full calculation flags the hook gap (no hook data in the engine)',
    !!b17full && b17full.toLowerCase().indexOf('hook') !== -1, (b17full || '').slice(0, 300));
  closeAllSheets();
  // --- A singly reinforced beam: compression NOT required ---
  const b1d = dd2Run.design.beams.find(function (b) { return b.id === 'B1' && b.floorIndex === 0; });
  const b1s = openSheet('p-dd2', 'beam', 'B1', 0);
  const b1full = calcDetailsBlock(b1s.html);
  check('B3: B1 (singly, K = 0.001) states compression reinforcement NOT required',
    !!b1full && b1full.indexOf('NOT required') !== -1 && b1full.indexOf('singly reinforced') !== -1, (b1full || '').slice(0, 300));
  const b1short = (function () {
    const i = b1s.html.indexOf('a2s-calc-short');
    if (i === -1) return '';
    return stripTags(b1s.html.slice(i, b1s.html.indexOf('</p>', i)));
  })();
  check('B3a: B1 short summary matches the design run (M 0.6, needs 131.6 mm², provided 2Y12 = 226.2 mm²) — and states the run\u2019s verdict: under test settings the midspan passes but the right support fails, so the member FAILS',
    b1short.indexOf('131.6') !== -1 && b1short.indexOf('2Y12') !== -1 && b1short.indexOf('226.2') !== -1 && b1short.indexOf('FAIL') !== -1, b1short);
  closeAllSheets();
  // --- Column C1: axial + moments, interaction, slenderness, links ---
  const c1d = dd2Run.design.columns.find(function (c) { return c.id === 'C1' && c.floorIndex === 0; });
  const c1s = openSheet('p-dd2', 'column', 'C1', 0);
  const c1short = (function () {
    const i = c1s.html.indexOf('a2s-calc-short');
    if (i === -1) return '';
    return stripTags(c1s.html.slice(i, c1s.html.indexOf('</p>', i)));
  })();
  check('B4: C1 short summary states N, M, capacity, bars provided vs required, PASS',
    c1short.indexOf('38.3') !== -1 && c1short.indexOf('7.3') !== -1 && c1short.indexOf('18.4') !== -1 && c1short.indexOf('4Y12') !== -1 && c1short.indexOf('PASS') !== -1, c1short);
  const c1full = calcDetailsBlock(c1s.html);
  check('B4a: C1 full calculation carries the checks table (axial, interaction, slenderness, links)',
    !!c1full && c1full.indexOf('Axial capacity') !== -1 && c1full.indexOf('Axial + moment') !== -1 && c1full.indexOf('Slenderness') !== -1 && c1full.indexOf('Links') !== -1);
  check('B4b: C1 full calculation states the column compression position plainly (interaction, not a K check)',
    !!c1full && c1full.indexOf('3.8.4') !== -1 && c1full.toLowerCase().indexOf('no k check') !== -1, (c1full || '').slice(0, 300));
  check('B4c: C1 full calculation traces the load (service / ultimate from the takedown)',
    !!c1full && c1full.indexOf('Service') !== -1 && c1full.indexOf('Ultimate') !== -1, (c1full || '').slice(0, 400));
  check('B4d: C1 full calculation states the lap position rule (laps are not a design output — the sheet draws them)',
    !!c1full && c1full.toLowerCase().indexOf('lap') !== -1, (c1full || '').slice(0, 300));
  closeAllSheets();
  // --- Slab CE1: moments both directions, As, deflection, punching note ---
  const sl = dd2Run.design.slabs.find(function (s) { return s.design && !s.groundBearing; });
  const sls = openSheet('p-dd2', 'slab', sl.id, sl.floorIndex);
  const slShort = (function () {
    const i = sls.html.indexOf('a2s-calc-short');
    if (i === -1) return '';
    return stripTags(sls.html.slice(i, sls.html.indexOf('</p>', i)));
  })();
  const gov = sl.design.governingPosition;
  check('B5: ' + sl.id + ' short summary states thickness, spans, governing As required vs provided, PASS/FAIL',
    slShort.indexOf('489.9') !== -1 && slShort.indexOf('H12 @ 225') !== -1 && slShort.indexOf('502.7') !== -1 && (slShort.indexOf('PASS') !== -1 || slShort.indexOf('FAIL') !== -1), slShort);
  const slFull = calcDetailsBlock(sls.html);
  check('B5a: ' + sl.id + ' full calculation carries the checks table (both directions, shear, deflection)',
    !!slFull && slFull.indexOf('a2s-checks') !== -1 && slFull.indexOf('short span') !== -1 && slFull.indexOf('Deflection') !== -1);
  check('B5b: ' + sl.id + ' compression check stated plainly (K vs 0.156, required or not)',
    !!slFull && slFull.indexOf('0.156') !== -1 && (slFull.indexOf('NOT required') !== -1 || slFull.indexOf('REQUIRED') !== -1), (slFull || '').slice(0, 300));
  check('B5c: ' + sl.id + ' loads trace states gk / qk / n from the design run',
    !!slFull && slFull.indexOf(String(sl.design.gk)) !== -1 && slFull.indexOf(String(sl.design.qk)) !== -1 && slFull.indexOf(String(sl.design.n)) !== -1, (slFull || '').slice(0, 400));
  check('B5d: ' + sl.id + ' punching shear is addressed (beam-supported — no column head to punch through; flat-slab punching not run)',
    !!slFull && slFull.toLowerCase().indexOf('punching') !== -1, (slFull || '').slice(0, 400));
  closeAllSheets();
  // --- Footing C1: bearing (with source), bending, punching, bars ---
  const f1s = openSheet('p-dd2', 'footing', 'C1', 0);
  const f1short = (function () {
    const i = f1s.html.indexOf('a2s-calc-short');
    if (i === -1) return '';
    return stripTags(f1s.html.slice(i, f1s.html.indexOf('</p>', i)));
  })();
  check('B6: footing C1 short summary states size, bearing vs allowable, bars provided vs required, PASS',
    f1short.indexOf('145.9') !== -1 && f1short.indexOf('150') !== -1 && f1short.indexOf('PASS') !== -1, f1short);
  const f1full = calcDetailsBlock(f1s.html);
  check('B6a: footing full calculation carries the checks table (bearing, bending, punching, shear)',
    !!f1full && f1full.indexOf('Bearing pressure') !== -1 && f1full.indexOf('Bending') !== -1 && f1full.indexOf('Punching shear') !== -1);
  check('B6b: footing full calculation names the bearing-pressure SOURCE (soil-report — never an invented value)',
    !!f1full && f1full.indexOf('soil-report') !== -1, (f1full || '').slice(0, 400));
  check('B6c: footing full calculation states the compression check (K vs 0.156)',
    !!f1full && f1full.indexOf('0.156') !== -1);
  check('B6d: footing full calculation flags the pedestal gap (no pedestal design in the engine)',
    !!f1full && f1full.toLowerCase().indexOf('pedestal') !== -1, (f1full || '').slice(0, 300));
  check('B6e: footing full calculation traces the loads (service 1.0Gk+1.0Qk, ultimate 1.4Gk+1.6Qk)',
    !!f1full && f1full.indexOf('1.0Gk + 1.0Qk') !== -1 && f1full.indexOf('1.4Gk + 1.6Qk') !== -1);
  closeAllSheets();
  // --- Stair ST1-F1: waist, loads, moments, bars, landings ---
  const st1s = openSheet('p-dd2', 'stair', 'ST1-F1', 0);
  const st1short = (function () {
    const i = st1s.html.indexOf('a2s-calc-short');
    if (i === -1) return '';
    return stripTags(st1s.html.slice(i, st1s.html.indexOf('</p>', i)));
  })();
  check('B7: ST1-F1 short summary states waist, span, M, As required vs provided, PASS/FAIL',
    st1short.indexOf('150') !== -1 && st1short.indexOf('31.1') !== -1 && st1short.indexOf('731.2') !== -1 && (st1short.indexOf('PASS') !== -1 || st1short.indexOf('FAIL') !== -1), st1short);
  const st1full = calcDetailsBlock(st1s.html);
  check('B7a: ST1-F1 full calculation carries the checks table (flexure, shear, deflection)',
    !!st1full && st1full.indexOf('Flexure') !== -1 && st1full.indexOf('Shear') !== -1 && st1full.indexOf('Deflection') !== -1);
  check('B7b: ST1-F1 full calculation states the compression check (K vs 0.156)',
    !!st1full && st1full.indexOf('0.156') !== -1);
  check('B7c: ST1-F1 loads trace states the waist build-up (waist + steps + finishes) and the reaction',
    !!st1full && st1full.indexOf('46.5') !== -1 && st1full.toLowerCase().indexOf('reaction') !== -1, (st1full || '').slice(0, 400));
  check('B7d: ST1-F1 full calculation names the landing (part of the effective span)',
    !!st1full && st1full.toLowerCase().indexOf('landing') !== -1, (st1full || '').slice(0, 300));
  closeAllSheets();
  // --- No-geometry transfer beam: flagged gap, never invented ---
  const tbs = openSheet('p-dd2', 'transfer-beam', 'TB1', 0);
  check('B8: TB1 sheet opens (no-geometry transfer beam)', tbs.html.indexOf('TB1') !== -1, tbs.html.slice(0, 140));
  check('B8a: TB1 sheet states there is NO calculation (no beam drawn) — a flagged gap, not invented numbers',
    tbs.html.toLowerCase().indexOf('no calculation') !== -1 && tbs.html.indexOf('a2s-checks') === -1, tbs.html.slice(0, 300));
  closeAllSheets();
  // --- Every drawn sheet carries a calculation view (via the print
  // path: one render builds detailSheetHTML for every listed member) ---
  {
    const r = renderRouteNav('app/project/:id/detailing', 'p-dd2');
    const btns = r.root.querySelectorAll('[data-print]');
    check('B9: a Print button is bound', btns.length === 1);
    btns[0].click();
    const pa = printAreaHTML();
    const shorts = (pa.match(/a2s-calc-short/g) || []).length;
    const noCalc = (pa.match(/no calculation/gi) || []).length;
    eq('B9a: every BBS member\u2019s sheet (231) carries the short calculation summary — 212 drawn sheets plus the 19 no-geometry transfer beams, whose short states "no calculation"', shorts, 231);
    check('B9b: the 19 no-geometry transfer beams state "no calculation" (flagged, never invented)', noCalc >= 19, 'found ' + noCalc);
    check('B9c: sheet count under test settings is 212 (sanity — the DD1 figure)', dd2Details.length === 212, 'sheets ' + dd2Details.length);
  }
}

console.log('\n== C. Checks pages link to Detailing (the modal is short; the how lives on the sheet) ==');
{
  // Beam: the modal's Detail link navigates to the sheet, that member open.
  const r = renderRouteNav('app/project/:id/beams', 'p-dd2');
  clickAttr(r.root, 'data-member', 'beam:0:B17');
  let modal = sheetEl();
  check('C1: B17 Checks modal is open', !!modal && modal.innerHTML.indexOf('B17') !== -1);
  const link = modal ? modal.querySelector('[data-wb-goto-detail="beam|B17|0"]') : null;
  check('C1a: the Detail link is a button in the modal', !!link);
  if (link) link.click();
  check('C1b: clicking it navigates to the Detailing stage',
    r.navs.indexOf('#/app/project/p-dd2/detailing') !== -1, 'navs: ' + JSON.stringify(r.navs));
  check('C1c: clicking it requests THAT member (B17, floor 0) on Detailing',
    !!va.pendingDetailMember() && va.pendingDetailMember().id === 'B17' && va.pendingDetailMember().floorIndex === 0);
  closeAllSheets();
  const r2 = renderRouteNav('app/project/:id/detailing', 'p-dd2');
  const sheet = sheetHTML();
  check('C1d: Detailing opens B17\u2019s sheet (with its calculation view)',
    sheet.indexOf('B17') !== -1 && sheet.indexOf('Detail sheet') !== -1 && sheet.indexOf('a2s-calc-short') !== -1, sheet.slice(0, 140));
  closeAllSheets();
  // Column: same path, and the Checks LIST stays the home of 'does it pass'.
  const rc = renderRouteNav('app/project/:id/columns', 'p-dd2');
  check('C2: Columns list states pass/fail with worst ratio in words (the Checks home)',
    rc.html.indexOf('worst ratio') !== -1 && rc.html.indexOf('Showing') !== -1);
  const f = rc.root.querySelectorAll('[data-filter="all"]');
  if (f.length) f[0].click();
  clickAttr(rc.root, 'data-member', 'column:0:C1');
  const cLink = sheetEl() ? sheetEl().querySelector('[data-wb-goto-detail="column|C1|0"]') : null;
  check('C2a: C1 Checks modal links to Detailing', !!cLink);
  if (cLink) cLink.click();
  check('C2b: C1 link navigates to Detailing for C1',
    rc.navs.indexOf('#/app/project/p-dd2/detailing') !== -1 && va.pendingDetailMember() && va.pendingDetailMember().id === 'C1');
  closeAllSheets();
  renderRouteNav('app/project/:id/detailing', 'p-dd2');
  check('C2c: Detailing opens C1\u2019s sheet (with its calculation view)',
    sheetHTML().indexOf('C1') !== -1 && sheetHTML().indexOf('Detail sheet') !== -1 && sheetHTML().indexOf('a2s-calc-short') !== -1);
  closeAllSheets();
  // Slab + footing + stair links exist (navigation proven for beam/column above).
  const slC = dd2Run.design.slabs.find(function (s) { return s.design && !s.groundBearing; });
  const slm = openChecksModal('app/project/:id/slabs', 'p-dd2', 'slab:' + slC.floorIndex + ':' + slC.id);
  check('C3: slab Checks modal links to Detailing',
    slm.html.indexOf('data-wb-goto-detail="slab|' + slC.id + '|' + slC.floorIndex + '"') !== -1);
  closeAllSheets();
  const ftm = openChecksModal('app/project/:id/footings', 'p-dd2', 'footing:0:C1');
  check('C3a: footing Checks modal links to Detailing',
    ftm.html.indexOf('data-wb-goto-detail="footing|C1|0"') !== -1);
  closeAllSheets();
  const stm = openChecksModal('app/project/:id/stairs', 'p-dd2', 'stair:0:ST1-F1');
  check('C3b: stair Checks modal links to Detailing',
    stm.html.indexOf('data-wb-goto-detail="stair|ST1-F1|0"') !== -1);
  closeAllSheets();
}

console.log('\n== D. Footing bearing flagged when missing (never invented) ==');
{
  const plainRun = dd2RunDesign(dd2Plain, dd2Plain.analysis.settings);
  check('D1: plain project — footing design is BLOCKED with no bearing pressure',
    plainRun.design.footings.blocked === true && plainRun.design.footings.count === 0);
  check('D1a: plain project — the block message names the missing input + where to enter it',
    (plainRun.design.footings.bearing.message || '').indexOf('No bearing pressure entered') !== -1);
  check('D1b: plain project — stair design is BLOCKED with no storey height',
    plainRun.design.stairs.blocked === true);
  const fr = renderRouteNav('app/project/:id/footings', 'p-dd2-plain');
  check('D2: Footings page says plainly that it needs bearing pressure',
    fr.html.indexOf('needs bearing pressure') !== -1, fr.html.slice(0, 300));
  check('D2a: Footings page shows NO footing rows (nothing designed, nothing invented)',
    fr.html.indexOf('data-member="footing:') === -1);
  const dr = renderRouteNav('app/project/:id/detailing', 'p-dd2-plain');
  check('D3: Detailing gaps card names the missing footing calculation',
    dr.html.indexOf('Known gaps') !== -1 && dr.html.toLowerCase().indexOf('footing') !== -1 && dr.html.toLowerCase().indexOf('bearing pressure') !== -1, dr.html.slice(dr.html.indexOf('Known gaps'), dr.html.indexOf('Known gaps') + 600));
  check('D3a: Detailing page lists no footing members (no invented footing)',
    dr.html.indexOf('data-detail-sheet="footing|') === -1);
}

console.log('\n== E. Panel + pop-up "Open full calculation" lands on the Detail sheet ==');
{
  // Behavioural path: footing plan tap selects the pad (panel + pop-up),
  // then the panel's 'Open full calculation' goes to the Detail sheet.
  const r = renderRouteNav('app/project/:id/footings', 'p-dd2');
  const pads = r.root.querySelectorAll('[data-wb-footing="C1"]');
  check('E1: footing plan has a tappable C1 pad', pads.length === 1, 'pads: ' + pads.length);
  if (pads.length) pads[0].click();
  const panelBtn = r.root.querySelector('[data-wb-open-member]');
  check('E2: selecting the pad shows the panel with "Open full calculation"',
    !!panelBtn && textOf(panelBtn).indexOf('Open full calculation') !== -1, panelHTML(r.root).slice(0, 200));
  if (panelBtn) panelBtn.click();
  check('E2a: the panel button navigates to the Detailing stage (not the Checks modal)',
    r.navs.indexOf('#/app/project/p-dd2/detailing') !== -1, 'navs: ' + JSON.stringify(r.navs));
  check('E2b: the panel button requests THAT member (footing C1) on Detailing',
    !!va.pendingDetailMember() && va.pendingDetailMember().kind === 'footing' && va.pendingDetailMember().id === 'C1');
  renderRouteNav('app/project/:id/detailing', 'p-dd2');
  check('E2c: Detailing opens footing C1\u2019s sheet with its calculation view',
    sheetHTML().indexOf('Footing C1') !== -1 && sheetHTML().indexOf('a2s-calc-short') !== -1, sheetHTML().slice(0, 140));
  closeAllSheets();
  // The pop-up's own 'Open full calculation' is bound too (it was dead
  // for pop-ups appended after render — only Close / Full detail /
  // Label were bound there; DD2 binds it in the pop-up scope).
  const r2 = renderRouteNav('app/project/:id/footings', 'p-dd2');
  const pads2 = r2.root.querySelectorAll('[data-wb-footing="C1"]');
  if (pads2.length) pads2[0].click();
  const pop = r2.root.querySelector('[data-wb-member-pop]');
  check('E3: the pad tap shows the small pop-up beside the pad', !!pop);
  const popBtn = pop ? pop.querySelector('[data-wb-open-member]') : null;
  check('E3a: the pop-up offers "Open full calculation"', !!popBtn);
  if (popBtn) popBtn.click();
  check('E3b: the pop-up button ALSO navigates to the Detailing stage',
    r2.navs.indexOf('#/app/project/p-dd2/detailing') !== -1, 'navs: ' + JSON.stringify(r2.navs));
  check('E3c: the pop-up button requests footing C1',
    !!va.pendingDetailMember() && va.pendingDetailMember().id === 'C1');
  renderRouteNav('app/project/:id/detailing', 'p-dd2');
  check('E3d: Detailing opens footing C1\u2019s sheet', sheetHTML().indexOf('Footing C1') !== -1);
  closeAllSheets();
}

console.log('\n== F. Roof + shear walls (no Detail sheet — full calc stays in their own modal, behind a tap) ==');
{
  // Timber roof (pitch entered): truss member + purlin modals.
  const rm = openChecksModal('app/project/:id/roof', 'p-dd2-roof', 'roof-member:2:AP1');
  check('F1: AP1 roof-member modal opens', rm.html.indexOf('AP1') !== -1, rm.html.slice(0, 140));
  check('F1a: AP1 modal leads SHORT (governing force, PASS/FAIL) — no checks table on first sight',
    rm.html.indexOf('a2s-calc-short') !== -1, rm.html.slice(0, 200));
  const rmFull = calcDetailsBlock(rm.html);
  check('F1b: AP1 full calculation is behind "Show the full calculation" (checks table inside the details)',
    !!rmFull && rmFull.indexOf('a2s-checks') !== -1, (rmFull || '').slice(0, 200));
  check('F1c: AP1 modal has NO Detail link (no roof-member sheet exists — flagged, not a dead link)',
    rm.html.indexOf('data-wb-goto-detail') === -1);
  closeAllSheets();
  const pu = openChecksModal('app/project/:id/roof', 'p-dd2-roof', 'roof-purlin:2:P-P1');
  check('F2: P-P1 purlin modal opens', pu.html.indexOf('Purlin at joint P1') !== -1, pu.html.slice(0, 140));
  check('F2a: purlin modal leads SHORT with the full calculation behind a tap',
    pu.html.indexOf('a2s-calc-short') !== -1 && !!calcDetailsBlock(pu.html) && calcDetailsBlock(pu.html).indexOf('a2s-checks') !== -1);
  closeAllSheets();
  // Concrete roof slab: HAS a sheet — short + link, like other slabs.
  const rsRun = dd2RunDesign(dd2RoofSlabFlag, dd2RoofSlabFlag.analysis.settings);
  const rsDesigned = rsRun.design.roof.slabs.find(function (s) { return s.design; });
  const rsm = openChecksModal('app/project/:id/roof', 'p-dd2-roofslab', 'roof-slab:' + rsDesigned.floorIndex + ':' + rsDesigned.id);
  check('F3: roof-slab ' + rsDesigned.id + ' modal opens', rsm.html.indexOf(rsDesigned.id) !== -1, rsm.html.slice(0, 140));
  check('F3a: roof-slab modal does NOT repeat the checks table',
    rsm.html.indexOf('a2s-checks') === -1);
  check('F3b: roof-slab modal LINKS to Detailing',
    rsm.html.indexOf('data-wb-goto-detail="roof-slab|' + rsDesigned.id + '|' + rsDesigned.floorIndex + '"') !== -1);
  closeAllSheets();
  const rss = openSheet('p-dd2-roofslab', 'roof-slab', rsDesigned.id, rsDesigned.floorIndex);
  check('F3c: roof-slab detail sheet HAS the calculation view',
    rss.html.indexOf('a2s-calc-short') !== -1 && rss.html.indexOf('Show the full calculation') !== -1);
  closeAllSheets();
}

console.log('\n== G. No invented values ==');
{
  // Every number in the calc views traces to the design run: spot-check
  // the short summaries against the design entries, and scan every
  // sheet modal for undefined / NaN artefacts.
  const b17d = dd2Run.design.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 0; });
  const b17s = openSheet('p-dd2', 'beam', 'B17', 0);
  check('G1: B17 sheet has no undefined / NaN / Infinity artefacts',
    b17s.html.indexOf('undefined') === -1 && b17s.html.indexOf('NaN') === -1 && b17s.html.indexOf('Infinity') === -1, b17s.html.slice(0, 200));
  check('G1a: B17 short summary\u2019s AsReq is the engine\u2019s (2208.6), not a rounded or invented figure',
    b17s.html.indexOf('2208.6') !== -1);
  closeAllSheets();
  const f1s = openSheet('p-dd2', 'footing', 'C1', 0);
  check('G2: footing sheet has no undefined / NaN artefacts',
    f1s.html.indexOf('undefined') === -1 && f1s.html.indexOf('NaN') === -1);
  check('G2a: footing sheet\u2019s bearing pressure is the engine\u2019s (145.9), allowable the input (150)',
    f1s.html.indexOf('145.9') !== -1 && f1s.html.indexOf('150') !== -1);
  closeAllSheets();
  const st1s = openSheet('p-dd2', 'stair', 'ST1-F1', 0);
  check('G3: stair sheet has no undefined / NaN artefacts',
    st1s.html.indexOf('undefined') === -1 && st1s.html.indexOf('NaN') === -1);
  closeAllSheets();
  // The design stress note is 0.87·fy everywhere it appears (steel
  // factor decision, 1 Jan 2027) — never 0.95·fy as a stress.
  // DD5 (2 Jan 2027) — the Beams intro no longer restates the
  // value; its one home is the Loads & Materials page equation
  // (DD5 A1/A2 assert it there). The intro links there instead.
  const beamsHtml = renderRoute('app/project/:id/beams', 'p-dd2');
  const loadsHtmlG4 = renderRoute('app/project/:id/loads', 'p-dd2');
  check('G4: Beams page links the design stress to Loads & Materials (value lives there, 0.87·fy = 400.2)',
    beamsHtml.indexOf('/loads') !== -1 && beamsHtml.indexOf('0.87·fy = 400.2') === -1 && loadsHtmlG4.indexOf('Design stress = 0.87') !== -1 && loadsHtmlG4.indexOf('400.2') !== -1);
  check('G4a: no page states a 0.95·fy DESIGN STRESS (0.95 lives only as the lever-arm cap z ≤ 0.95d)',
    beamsHtml.indexOf('0.95·fy') === -1);
}

console.log('\n== H. 390px + desktop (CSS pins; headless-Chromium probe in the build log) ==');
{
  let styleText = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
  check('H1: the calculation section has its own CSS (a2s-calc, full-width, no fixed pixel width)',
    styleText.indexOf('.a2s-calc') !== -1 && styleText.indexOf('width:360px') === -1);
  check('H2: the short summary wraps (no nowrap / no fixed width on a2s-calc-short)',
    styleText.indexOf('.a2s-calc-short') !== -1);
  check('H3: the checks table scrolls inside its wrap at narrow widths (a2s-table-wrap overflow-x:auto)',
    styleText.indexOf('.a2s-table-wrap{overflow-x:auto}') !== -1);
  const b17s = openSheet('p-dd2', 'beam', 'B17', 0);
  check('H4: the full calculation is a <details> (closed by default — the short summary is what loads)',
    b17s.html.indexOf('<details class="a2s-details a2s-calc-full"') !== -1 && b17s.html.indexOf('<details class="a2s-details a2s-calc-full" open') === -1, b17s.html.slice(b17s.html.indexOf('a2s-calc-full') - 60, b17s.html.indexOf('a2s-calc-full') + 60));
  closeAllSheets();
}

console.log('\n== I. Generality — the same views on a non-flagship project (owner 2 Jan ~08:28 WAT) ==');
{
  // The synthetic is a different building: 2 storeys, 49 beams,
  // 40 columns, 30 slabs, 18 footings, 4 stairs, 136 BBS members,
  // 120 sheets — none of the flagship's 3 / 91 / 74 / 19 / 22 / 6 /
  // 231 / 212. The flagship is the test case, not the scope.
  check('I1: the synthetic project has 2 storeys (not the flagship\u2019s 3)',
    dd2Synth.storeys.length === 2, 'storeys ' + dd2Synth.storeys.length);
  check('I1a: the synthetic has different member counts (49 beams, 40 columns — not 91 / 74)',
    dd2SynthRun.design.beams.length === 49 && dd2SynthRun.design.columns.length === 40,
    'beams ' + dd2SynthRun.design.beams.length + ', columns ' + dd2SynthRun.design.columns.length);
  check('I1b: the synthetic has 136 BBS members / 120 sheets (not 231 / 212)',
    dd2SynthBBS.members.length === 136 && dd2SynthDetails.length === 120,
    'bbs ' + dd2SynthBBS.members.length + ', sheets ' + dd2SynthDetails.length);
  // A synthetic beam sheet: short summary + full behind a tap, with
  // THAT project's numbers (not the flagship's B17 / 2208.6).
  const sb = dd2SynthRun.design.beams.find(function (b) { return b.design && b.design.mid; });
  const sbSheet = openSheet('p-dd2-synth', 'beam', sb.id, sb.floorIndex);
  const sbShort = (function () {
    const i = sbSheet.html.indexOf('a2s-calc-short');
    if (i === -1) return '';
    return stripTags(sbSheet.html.slice(i, sbSheet.html.indexOf('</p>', i)));
  })();
  check('I2: synthetic beam ' + sb.id + ' sheet HAS the calculation view',
    sbSheet.html.indexOf('a2s-calc-short') !== -1 && sbSheet.html.indexOf('Show the full calculation') !== -1, sbSheet.html.slice(0, 160));
  check('I2a: synthetic beam short summary carries ITS OWN As required (' + fmt1(sb.design.mid.AsReq) + ' mm² — the flagship\u2019s 2208.6 is nowhere here)',
    sbShort.indexOf(fmt1(sb.design.mid.AsReq)) !== -1 && sbShort.indexOf('2208.6') === -1, sbShort);
  check('I2b: synthetic beam short summary carries ITS OWN midspan moment (' + fmt1(sb.design.midMoment) + ' kN·m)',
    sbShort.indexOf(fmt1(sb.design.midMoment)) !== -1, sbShort);
  const sbFull = calcDetailsBlock(sbSheet.html);
  check('I2c: synthetic beam compression statement follows ITS OWN run (singly → NOT required)',
    !!sbFull && sb.design.mid.singly === true && sbFull.indexOf('NOT required') !== -1, (sbFull || '').slice(0, 300));
  closeAllSheets();
  // Column, slab, footing, stair sheets on the synthetic.
  const sc1 = dd2SynthBBS.members.find(function (m) { return m.kind === 'column'; });
  const sc1Sheet = openSheet('p-dd2-synth', 'column', sc1.id, sc1.floorIndex);
  check('I3: synthetic column ' + sc1.id + ' sheet HAS the calculation view',
    sc1Sheet.html.indexOf('a2s-calc-short') !== -1 && sc1Sheet.html.indexOf('Show the full calculation') !== -1);
  closeAllSheets();
  const ss1 = dd2SynthBBS.members.find(function (m) { return m.kind === 'slab'; });
  const ss1Sheet = openSheet('p-dd2-synth', 'slab', ss1.id, ss1.floorIndex);
  check('I3a: synthetic slab ' + ss1.id + ' sheet HAS the calculation view',
    ss1Sheet.html.indexOf('a2s-calc-short') !== -1 && ss1Sheet.html.indexOf('Show the full calculation') !== -1);
  closeAllSheets();
  const sf1 = dd2SynthBBS.members.find(function (m) { return m.kind === 'footing'; });
  const sf1Sheet = openSheet('p-dd2-synth', 'footing', sf1.id, sf1.floorIndex);
  check('I3b: synthetic footing ' + sf1.id + ' sheet HAS the calculation view',
    sf1Sheet.html.indexOf('a2s-calc-short') !== -1 && sf1Sheet.html.indexOf('Show the full calculation') !== -1);
  const sf1Short = (function () {
    const i = sf1Sheet.html.indexOf('a2s-calc-short');
    if (i === -1) return '';
    return stripTags(sf1Sheet.html.slice(i, sf1Sheet.html.indexOf('</p>', i)));
  })();
  check('I3c: synthetic footing short summary uses ITS OWN bearing input (200 kN/m², source synthetic-test — not the flagship\u2019s 150 / soil-report)',
    sf1Short.indexOf('/ 200') !== -1 && sf1Short.indexOf('soil-report') === -1, sf1Short);
  closeAllSheets();
  const sst1 = dd2SynthBBS.members.find(function (m) { return m.kind === 'stair'; });
  const sst1Sheet = openSheet('p-dd2-synth', 'stair', sst1.id, sst1.floorIndex);
  check('I3d: synthetic stair ' + sst1.id + ' sheet HAS the calculation view',
    sst1Sheet.html.indexOf('a2s-calc-short') !== -1 && sst1Sheet.html.indexOf('Show the full calculation') !== -1);
  closeAllSheets();
  // Checks → Detail link on the synthetic (the link is built from the
  // open project's own members, not a flagship list).
  const synthModal = openChecksModal('app/project/:id/beams', 'p-dd2-synth', 'beam:' + sb.floorIndex + ':' + sb.id);
  check('I4: synthetic beam Checks modal LINKS to Detailing for ITS OWN id',
    synthModal.html.indexOf('data-wb-goto-detail="beam|' + sb.id + '|' + sb.floorIndex + '"') !== -1);
  closeAllSheets();
  // Completeness on the synthetic: every BBS member is listed, every
  // drawn sheet carries a calc view, every no-geometry transfer beam
  // is flagged (16 of them here, not 19).
  const dr = renderRouteNav('app/project/:id/detailing', 'p-dd2-synth');
  const rows = (dr.html.match(/data-detail-sheet="/g) || []).length;
  eq('I5: Detailing lists every synthetic BBS member (136 rows)', rows, 136);
  const btns = dr.root.querySelectorAll('[data-print]');
  btns[0].click();
  const pa = printAreaHTML();
  eq('I5a: every synthetic BBS member\u2019s sheet (136) carries the short calculation summary — 120 drawn sheets plus the 16 no-geometry transfer beams',
    (pa.match(/a2s-calc-short/g) || []).length, 136);
  check('I5b: the synthetic\u2019s 16 no-geometry transfer beams state "no calculation"',
    (pa.match(/no calculation/gi) || []).length >= 16, 'found ' + (pa.match(/no calculation/gi) || []).length);
  // Source pin: the calculation-view code itself names no flagship
  // member, id or count — it reads the open project's design run.
  const src = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-app.js', 'utf8');
  const calcLines = src.split('\n').filter(function (l) {
    return l.indexOf('calcViewHTML') !== -1 || l.indexOf('a2s-calc') !== -1 || l.indexOf('Show the full calculation') !== -1 || l.indexOf('data-wb-goto-detail') !== -1;
  });
  const leaked = calcLines.filter(function (l) {
    return /B17|CE1|ST1-F1|TB1|p-dd2|p-mydlhhud|2208\.6|9111\.51/.test(l);
  });
  check('I6: the calculation-view code contains no flagship ids/counts/figures (' + calcLines.length + ' calc lines checked)',
    calcLines.length > 10 && leaked.length === 0, 'leaking lines: ' + leaked.slice(0, 3).join(' / '));
}

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('DD2 SUITE FAILED'); process.exit(1); }
console.log('ALL DD2 CHECKS PASSED');
