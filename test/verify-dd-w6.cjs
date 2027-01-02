// Arch2Struct MVP — test/verify-dd-w6.cjs
//
// Design & Detailing phase, Worker 6 (DD6 — footing plan display +
// footing-type recommendation, owner 2 Jan 2027 ~10:05 WAT).
// Same harness style as test/verify-dd-w4.cjs: no browser, no
// jsdom — a minimal document stub, the real engine/store/analysis/
// design/bbs/detailing modules, and the real views-app routes.
//
// THE DEFECTS (owner, 2 Jan 2027 ~10:05 WAT, phone screenshot
// workspace/user/files/1000501226_3_psw0.png):
//   (a) The Footings page "Footing plan" card draws every pad with
//       a long label — "NC1 — no footing yet (proposed)" etc. — and
//       on a phone all the labels overlap into unreadable red
//       jumbles across the whole plan. The text below the plan is
//       fine; the PLAN itself is unreadable.
//   (b) The app never RECOMMENDS a footing type. It must recommend
//       one from the whole building's weight, the soil type and
//       bearing capacity, column loads/spacing, water table,
//       storeys, pad overlap and cost/practicality — showing its
//       reasoning (which types were considered, why the recommended
//       one fits, why the others do not, with the numbers) — and
//       the user must be able to pick their own type, with a
//       failing pick saying so plainly, never silently switching
//       back. Footings must become designable once bearing is
//       entered (DD4 made the inputs unmissable).
//
// WHAT DD6 BUILDS (fail-before: every check below that fails on
// the pre-fix tree is a fix item):
//   A. js/footings-recommend.js — a NEW pure module (UMD, no DOM,
//      no I/O): recommend(run, project) computes the recommendation
//      from the REAL design run — never re-designing anything, never
//      inventing a number. Totals come from run.loads.totals
//      (footing.serviceTotal + unresolved transfer/stair), pads from
//      run.design.footings, H3 results from run.design.h3, soil /
//      depth / water table from the DD4 inputs record. Rules, each
//      from a NAMED source (never memory):
//        - pads overlap → combined for those pairs (standard
//          practice: two pads that would touch/overlap merge into
//          one — build-construct / wallsanddreams / speakarch);
//        - pads would cover more than half the plan → raft (US Army
//          TM 5-818-1 rule of thumb, "more than half the area under
//          a structure"; IS 2950 Part 1: 50–60%);
//        - pads fail bearing even at the largest size the site
//          allows → a raft spreads the whole weight over the full
//          footprint (average pressure = total / footprint vs
//          allowable, BS 8110 §3.11 bearing p = N/A); if even the
//          raft's average pressure exceeds the allowable, the load
//          must go to a deeper stratum → piles (piles bypass weak
//          surface soil; a shallow system that works is the more
//          economical answer — trybuildcalc / softecks);
//        - soil presumed values are BS 8004:1986 Table 1 (the
//          engine's own reference table, REFERENCE ONLY — never a
//          design value, settlement NOT considered);
//        - strip footings: CONSIDERED and reported as NOT AVAILABLE
//          — the engine has no strip-footing design. Never invented,
//          never silently left out.
//   B. Footing plan fix (js/views-app.js wbFootingPlanSvg): every
//      pad shows ONLY its id on the plan. The long status ("no
//      footing yet (proposed)", bearing pressures, FAIL) stays
//      reachable — tap a pad for the properties panel / pop-up, and
//      the list below the plan still states it. Desktop stays
//      legible too.
//   C. Recommendation card on the Footings page (one home): short
//      plain summary first, numbers (total service load, bearing,
//      coverage, max column load), "See why" details (the five
//      types considered with verdicts + numbers, the bearing
//      equation via js/equations.js, sources, open decisions), the
//      chosen-vs-recommended line, and an "Apply the recommendation"
//      button that sets the per-column footingTypes and re-runs.
//      The per-column type selects take their hint from the same
//      module (no second source). A user-picked type that FAILS is
//      stated plainly with the numbers on the same card.
//   D. The Inputs/Foundations section (Loads page) links to the
//      recommendation — it does not repeat it.
//   E. The Design Calculations document's Footings section cites
//      the recommended type, the chosen type and the reasoning
//      (wired through js/documents.js, not a second copy).
//   F. Ride-along: the stale js/design.js:148 + :156 comments
//      ("No combined/strip/raft/pile design (Phase H)") are
//      corrected — Phase H BUILT combined/raft/pile-cap design
//      (js/lateral.js computeH3); only strip is still not designed.
//   G. Generality — the same recommendation on a non-flagship
//      project (owner 2 Jan ~08:28 WAT): own loads/soil/choice, no
//      flagship leaks.
//
// Test settings: the flagship under the TEST-ONLY load settings
// (parking-F ground, dwelling upper, shared-stair, roof dead 4.6,
// bearing 150, storey height 3000) — the same settings as
// verify-detailing.mjs / verify-design-ui.cjs / verify-dd-w1.cjs /
// verify-dd-w2.cjs / verify-dd-w3.cjs / verify-dd-w4.cjs, so the
// figures here are the TEST-SETTINGS figures, not the live copy's
// plain-default figures (see the Q2 reconciliation, issues.md).
// The checks assert structure and agreement between the
// recommendation and the design run under the same run — never a
// live-copy figure.
//
// How to run:
//   node test/verify-dd-w6.cjs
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



// ---------- DD4 helpers ----------
function dd4Require(path) {
  try { return require(path); } catch (e) { return null; }
}
A2S0.inputs = dd4Require('/home/hatch/workspace/arch2struct/mvp/js/inputs.js');
const IN = A2S0.inputs;
// DD6 module (UMD, same pattern): graceful when absent, so the
// fail-before run produces FAIL checks, not throws.
A2S0.footingsRecommend = dd4Require('/home/hatch/workspace/arch2struct/mvp/js/footings-recommend.js');
const REC = A2S0.footingsRecommend;
function styleText() {
  var out = '';
  (headEl.children || []).forEach(function (c) {
    if (c.tagName === 'STYLE') out += (c.textContent || '') + textOf(c);
  });
  return out;
}
function countOcc(html, s) { return String(html || '').split(s).length - 1; }
function dd4FloorName(i) {
  const names = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor'];
  return names[i] || ('Floor ' + (i + 1));
}
function dd4Ctx(p, run, bbs, details) {
  return {
    project: p, run: run, bbs: bbs, details: details,
    AN: A2S.analysis, DS: A2S.design,
    diagrams: A2S0.diagrams, equations: A2S0.equations,
    calcHTML: function (kind, entry, opts) {
      if (!va.calcViewHTML) return '';
      return va.calcViewHTML(kind, entry, { AN: A2S.analysis, run: run, open: opts && opts.open });
    },
    floorName: dd4FloorName, today: '2027-01-02'
  };
}
const DOCS = A2S0.documents;
function docHTML(ctx, which) {
  if (!DOCS) return '';
  try { return which === 'det' ? DOCS.detailingHTML(ctx) : DOCS.calculationsHTML(ctx); }
  catch (e) { return 'DOC-ERROR: ' + e.message; }
}
// The opts the inputs module needs: normalized settings + the
// engine tables it must never duplicate (IMPOSED, WALL_TYPES,
// coverFor come from A2S.analysis — single source of truth).
function inputsOpts(p, run) {
  var ls = A2S.analysis.normalizeSettings((p.analysis && p.analysis.settings) || null, p.storeys.length);
  var ds = A2S.design.normalizeDesignSettings((p.analysis && p.analysis.designSettings) || null);
  var layouts = va.computeLayouts(p);
  var tp = (run && run.design && run.design.transferProposal) || null;
  var approach = {
    key: !tp || !tp.totalCount ? 'none' : ((tp.acceptedCount || 0) === 0 ? 'main' : 'transfer'),
    accepted: (tp && tp.acceptedCount) || 0, total: (tp && tp.totalCount) || 0
  };
  return {
    ls: ls, ds: ds, prefs: p.prefs || A2S.data.defaultPrefs(), layouts: layouts,
    loadsResult: run ? run.loads : null, imposed: A2S.analysis.IMPOSED,
    wallTypes: A2S.analysis.WALL_TYPES, coverFor: A2S.analysis.coverFor, approach: approach
  };
}
function itemById(comp, id) {
  var found = null;
  (comp.items || []).forEach(function (it) { if (it.id === id) found = it; });
  return found;
}
function missingIds(comp) {
  return (comp.items || []).filter(function (it) { return it.required && it.status === 'missing'; }).map(function (it) { return it.id; });
}

// Fixtures.
// flagTest = dd2Flag (test settings: bearing 150 soil-report,
// storey height 3000, roof dead 4.6, parking-F ground). Wind was
// never entered on it — so it is missing exactly one required
// input (wind), which is correct: the test settings never claimed
// a wind speed.
// flagPlain = dd2Plain (plain defaults: NO bearing, NO height, NO
// roof build-up, NO wind) — the live copy's plain-default state.
// flagFresh = a FRESH project (stamped at creation, pendingReview)
// cloned from the plain defaults: blocked on 4 required inputs.
// flagComplete = flagFresh with every required input entered and
// the inputs confirmed on the Loads page: must run.
const flagTest = dd2Flag;
// The test-settings flagship is a post-DD4 project in this suite:
// stamp it, so it is validated as a fresh project (blocked on its
// one missing required input, wind) — not as an adopted pre-DD4 one.
if (IN) IN.stampNewProject(flagTest, { fromImport: true });
const flagTestRun = dd2Run;
const flagPlain = dd2Plain;
const flagPlainRun = dd2RunDesign(flagPlain, flagPlain.analysis.settings);
const flagFresh = JSON.parse(JSON.stringify(dd2Plain));
flagFresh.id = 'p-dd4-fresh';
delete flagFresh.builtin;
flagFresh.analysis = { settings: A2S.analysis.defaultSettings(3) };
if (IN) IN.stampNewProject(flagFresh, { fromImport: true });
A2S.store.saveProject(flagFresh);
const flagComplete = JSON.parse(JSON.stringify(dd2Plain));
flagComplete.id = 'p-dd4-complete';
delete flagComplete.builtin;
flagComplete.analysis = { settings: A2S.analysis.defaultSettings(3) };
A2S.store.saveProject(flagComplete);
const synth = dd2Synth;
const synthRun = dd2SynthRun;

// ---------- DD6 fixtures ----------
function dd6Clone(id, base, extraDS, soilKey) {
  const p = JSON.parse(JSON.stringify(base));
  p.id = id;
  delete p.builtin;
  p.analysis.designSettings = Object.assign({}, (p.analysis && p.analysis.designSettings) || {}, extraDS || {});
  if (IN && soilKey) IN.recordValue(p, 'foundations-soil-type', soilKey, 'user', 'User-entered');
  A2S.store.saveProject(p);
  return p;
}
// Test-settings flagship + recorded stiff-clay soil type.
const dd6Flag = dd6Clone('p-dd6', dd2Flag, null, 'clay-stiff');
const dd6FlagRun = dd2RunDesign(dd6Flag, dd6Flag.analysis.settings);
// Plain-default flagship: NO bearing pressure (footings blocked).
const dd6Plain = dd6Clone('p-dd6-plain', dd2Plain, null, null);
const dd6PlainRun = dd2RunDesign(dd6Plain, dd6Plain.analysis.settings);
// Synthetic non-flagship (2 storeys, 0.8x, bearing 200) + medium-dense sand.
const dd6Synth = dd6Clone('p-dd6-synth', dd2Synth, null, 'sand-medium');
const dd6SynthRun = dd2RunDesign(dd6Synth, dd6Synth.analysis.settings);
// Very low bearing (25 kN/m², soft clay) — pads cannot carry at the
// largest size; the recommendation must leave pads for raft/piles.
const dd6Low = dd6Clone('p-dd6-low', dd2Flag, { bearingPressure: 25, bearingSource: 'synthetic-test', bearingSourceNote: 'TEST INPUT — very low bearing, to force the raft/piles branch' }, 'clay-soft');
const dd6LowRun = dd2RunDesign(dd6Low, dd6Low.analysis.settings);

function tv(v) { return (v && typeof v === 'object' && 'value' in v) ? v.value : v; }
function r1(v) { return Math.round(v * 10) / 10; }
function padsOf(run) { return ((run.design && run.design.footings && run.design.footings.footings) || []); }
function coverageOf(run) {
  var pads = padsOf(run), area = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  pads.forEach(function (f) {
    area += (f.L * f.B) / 1e6;
    minX = Math.min(minX, f.x - f.L / 2000); maxX = Math.max(maxX, f.x + f.L / 2000);
    minY = Math.min(minY, f.y - f.B / 2000); maxY = Math.max(maxY, f.y + f.B / 2000);
  });
  var fp = (maxX - minX) * (maxY - minY);
  return { padAreaM2: area, footprintM2: fp, ratio: fp > 0 ? area / fp : 0 };
}
function planSvgOf(html) {
  var i = String(html || '').indexOf('a2s-footing-plan-svg');
  if (i === -1) return '';
  var j = String(html || '').indexOf('</svg>', i);
  if (j === -1) return '';
  return String(html || '').slice(i, j + 6);
}
function svgTexts(svg) {
  var out = [], m, re = /<text[^>]*>([^<]*)<\/text>/g;
  while ((m = re.exec(svg || '')) !== null) out.push(m[1]);
  return out;
}
function recCardOf(html) {
  var s = String(html || '');
  var i = s.indexOf('a2s-footing-rec');
  if (i === -1) return '';
  var end = s.indexOf('<!-- /a2s-footing-rec -->', i);
  if (end !== -1) return s.slice(i, end);
  return s.slice(i, i + 12000);
}
function footingsHTML(id) { return renderRouteCtx('app/project/:id/footings', id).html; }
function heaviestPadId(run) {
  var pads = padsOf(run).slice().sort(function (a, b) { return (b.serviceN || 0) - (a.serviceN || 0); });
  return pads.length ? pads[0].id : null;
}

console.log('\n== A. Module loads + pure ==');
check('A1: js/footings-recommend.js loads (pure recommendation module)', !!REC && typeof REC.recommend === 'function', REC ? 'loaded' : 'module missing');
check('A2: recommend() runs on the test-settings flagship without throwing',
  !!REC && (function () { try { var r = REC.recommend(dd6FlagRun, dd6Flag); return !!r && typeof r === 'object'; } catch (e) { return false; } })(), 'recommend threw or returned nothing');
check('A3: no flagship hardcoding in the module source (no stored ids, no EXAMPLES, no flagship name)',
  (function () { try { var src = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/footings-recommend.js', 'utf8'); return src.indexOf('p-mybfeh5v') === -1 && src.indexOf('p-mydlhhud') === -1 && src.indexOf('EXAMPLES[0]') === -1 && src.indexOf('2-Storey Apartment') === -1; } catch (e) { return false; } })(), 'module source mentions the flagship');
check('A4: recommend() is pure — same input, same output; the run is not mutated',
  !!REC && (function () {
    var before = JSON.stringify(dd6FlagRun.design.footings);
    var a = REC.recommend(dd6FlagRun, dd6Flag), b = REC.recommend(dd6FlagRun, dd6Flag);
    var after = JSON.stringify(dd6FlagRun.design.footings);
    return JSON.stringify(a) === JSON.stringify(b) && before === after;
  })(), 'recommend mutates its input or is non-deterministic');
check('A5: blocked project (no bearing pressure) gets NO invented recommendation',
  !!REC && (function () { var r = REC.recommend(dd6PlainRun, dd6Plain); return r && r.blocked === true && r.recommended === null && (r.blockedReason || '').indexOf('bearing pressure') !== -1; })(), 'blocked project must not get a type');

console.log('\n== B. Numbers agree with the engine (no re-design, no invention) ==');
const recFlag = REC ? REC.recommend(dd6FlagRun, dd6Flag) : null;
check('B1: total service load to the footings = the loads run figure',
  !!recFlag && recFlag.totals && Math.abs(recFlag.totals.serviceTotal - tv(dd6FlagRun.loads.totals.footing.serviceTotal)) < 0.05,
  recFlag ? 'module=' + recFlag.totals.serviceTotal + ' engine=' + tv(dd6FlagRun.loads.totals.footing.serviceTotal) : 'no module');
check('B2: unresolved load = the status-bar Unres definition (unresolved transfer + stair)',
  !!recFlag && recFlag.totals && recFlag.totals.unresolved === r1(tv(dd6FlagRun.loads.totals.unresolvedTransfer) + tv(dd6FlagRun.loads.totals.unresolvedStair)),
  recFlag ? 'module=' + recFlag.totals.unresolved : 'no module');
check('B3: footing service total with pads = the engine footing totals',
  !!recFlag && recFlag.totals && recFlag.totals.withPads === dd6FlagRun.design.footings.totals.serviceWithPads,
  recFlag ? 'module=' + recFlag.totals.withPads + ' engine=' + dd6FlagRun.design.footings.totals.serviceWithPads : 'no module');
check('B4: coverage = pad areas / enclosing rectangle, recomputed from the pads',
  !!recFlag && recFlag.coverage && (function () { var c = coverageOf(dd6FlagRun); return Math.abs(recFlag.coverage.ratio - c.ratio) < 0.01 && Math.abs(recFlag.coverage.padAreaM2 - c.padAreaM2) < 0.01 && Math.abs(recFlag.coverage.footprintM2 - c.footprintM2) < 0.01; })(),
  recFlag ? JSON.stringify(recFlag.coverage) + ' recomputed=' + JSON.stringify(coverageOf(dd6FlagRun)) : 'no module');
check('B5: bearing pressure + source = the entered input (150 kN/m², soil-report)',
  !!recFlag && recFlag.bearing && recFlag.bearing.pressure === 150 && recFlag.bearing.source === 'soil-report',
  recFlag ? JSON.stringify(recFlag.bearing) : 'no module');
check('B6: heaviest column load = the largest pad service load',
  !!recFlag && (function () { var m = Math.max.apply(null, padsOf(dd6FlagRun).map(function (f) { return f.serviceN; })); return Math.abs(recFlag.maxColLoadKN - m) < 0.05; })(),
  recFlag ? 'module=' + recFlag.maxColLoadKN : 'no module');
check('B7: pads failing bearing = the pads whose bearingMax exceeds the allowable',
  !!recFlag && (function () { var n = padsOf(dd6FlagRun).filter(function (f) { return (f.bearingMax || 0) > (f.bearingAllowable || 0); }).length; return recFlag.padsFailBearing === n; })(),
  recFlag ? 'module=' + recFlag.padsFailBearing : 'no module');
check('B8: overlap pairs = the engine overlap pairs',
  !!recFlag && recFlag.overlapPairs && recFlag.overlapPairs.length === (dd6FlagRun.design.footings.overlapPairs || []).length,
  recFlag ? 'module=' + recFlag.overlapPairs.length + ' engine=' + (dd6FlagRun.design.footings.overlapPairs || []).length : 'no module');
check('B9: soil = the recorded input (stiff clay, BS 8004 Table 1 presumed 150–300, reference only)',
  !!recFlag && recFlag.soil && recFlag.soil.key === 'clay-stiff' && recFlag.soil.label === 'Stiff clay' && recFlag.soil.range === '150–300' && (recFlag.soil.source || '').indexOf('BS 8004') !== -1,
  recFlag ? JSON.stringify(recFlag.soil) : 'no module');
check('B10: storeys + minimum column spacing recomputed from the pads',
  !!recFlag && recFlag.storeys === 3 && (function () {
    var pads = padsOf(dd6FlagRun), m = Infinity;
    for (var i = 0; i < pads.length; i++) for (var j = i + 1; j < pads.length; j++) { var d = Math.hypot(pads[i].x - pads[j].x, pads[i].y - pads[j].y); if (d < m) m = d; }
    return Math.abs(recFlag.minSpacingM - m) < 0.01;
  })(), recFlag ? 'storeys=' + recFlag.storeys + ' minSpacing=' + recFlag.minSpacingM : 'no module');
check('B11: pad concrete volume = Σ L×B×h from the pads (practicality number, not invented)',
  !!recFlag && recFlag.practicality && (function () { var v = padsOf(dd6FlagRun).reduce(function (s, f) { return s + f.L * f.B * f.h / 1e9; }, 0); return Math.abs(recFlag.practicality.padConcreteM3 - v) < 0.01; })(),
  recFlag ? 'module=' + (recFlag.practicality && recFlag.practicality.padConcreteM3) : 'no module');

console.log('\n== C. Recommendation on the test-settings flagship ==');
check('C1: recommended is one of the four engine types',
  !!recFlag && ['pad', 'combined', 'raft', 'piles'].indexOf(recFlag.recommended) !== -1,
  recFlag ? 'recommended=' + recFlag.recommended : 'no module');
check('C2: the recommended type follows the decision tree from the result\'s own numbers',
  !!recFlag && (function () {
    var expected;
    if (recFlag.padsFailBearing > 0) expected = (recFlag.raftAvgPressure <= recFlag.bearing.pressure) ? 'raft' : 'piles';
    else if (recFlag.coverage.ratio > 0.5) expected = 'raft';
    else if (recFlag.overlapPairs.some(function (p) { return p.overlap; })) expected = 'combined';
    else expected = 'pad';
    return recFlag.recommended === expected;
  })(), recFlag ? 'recommended=' + recFlag.recommended + ' failBearing=' + recFlag.padsFailBearing + ' coverage=' + (recFlag.coverage && recFlag.coverage.ratio) + ' overlaps=' + JSON.stringify(recFlag.overlapPairs) : 'no module');
check('C3: all five types are considered, in the owner\'s order (pad, strip, combined, raft, piles)',
  !!recFlag && recFlag.considered && recFlag.considered.map(function (c) { return c.type; }).join(',') === 'pad,strip,combined,raft,piles',
  recFlag ? 'considered=' + (recFlag.considered || []).map(function (c) { return c.type; }).join(',') : 'no module');
check('C4: strip is considered and reported NOT AVAILABLE — the engine has no strip design (never invented, never silently left out)',
  !!recFlag && (function () { var s = (recFlag.considered || []).filter(function (c) { return c.type === 'strip'; })[0]; return s && s.verdict === 'not-available' && (s.why || '').indexOf('no strip') !== -1; })(),
  recFlag ? JSON.stringify((recFlag.considered || []).filter(function (c) { return c.type === 'strip'; })[0]) : 'no module');
check('C5: sources are named — BS 8110 §3.11, BS 8004 Table 1, TM 5-818-1 (or IS 2950)',
  !!recFlag && recFlag.sources && recFlag.sources.join(' ').indexOf('BS 8110') !== -1 && recFlag.sources.join(' ').indexOf('BS 8004') !== -1 && (recFlag.sources.join(' ').indexOf('TM 5-818-1') !== -1 || recFlag.sources.join(' ').indexOf('IS 2950') !== -1),
  recFlag ? JSON.stringify(recFlag.sources) : 'no module');
check('C6: the short summary is short (one or two lines) and names the recommended type',
  !!recFlag && typeof recFlag.summary === 'string' && recFlag.summary.length > 0 && recFlag.summary.length <= 240 && recFlag.summary.toLowerCase().indexOf(recFlag.recommended) !== -1,
  recFlag ? 'summary=' + JSON.stringify(recFlag.summary) : 'no module');
check('C7: per-column recommendation covers every ground pad with a valid type',
  !!recFlag && recFlag.perColumn && (function () {
    var ids = padsOf(dd6FlagRun).map(function (f) { return f.id; });
    return ids.every(function (id) { return recFlag.perColumn[id] && ['pad', 'combined', 'raft', 'piles'].indexOf(recFlag.perColumn[id].type) !== -1; });
  })(), recFlag ? 'perColumn keys=' + Object.keys(recFlag.perColumn || {}).length + ' pads=' + padsOf(dd6FlagRun).length : 'no module');
check('C8: with nothing chosen (all pads, the default) the choice matches the recommendation when pads are recommended',
  !!recFlag && recFlag.chosen && (function () {
    if (recFlag.recommended !== 'pad') return recFlag.chosen.matchesRecommendation === false;
    return recFlag.chosen.matchesRecommendation === true && (recFlag.chosen.byType.pad || 0) === padsOf(dd6FlagRun).length;
  })(), recFlag ? JSON.stringify(recFlag.chosen) : 'no module');
check('C9: low-bearing project (25 kN/m²) leaves pads — raft or piles, with the raft average-pressure number',
  !!REC && (function () {
    var r = REC.recommend(dd6LowRun, dd6Low);
    return r && (r.recommended === 'raft' || r.recommended === 'piles') && r.padsFailBearing > 0 && typeof r.raftAvgPressure === 'number' && r.raftAvgPressure > 0;
  })(), 'low-bearing recommendation must not be pad');
check('C10: low-bearing project states WHY pads fail, with the numbers (bearingMax vs allowable at the largest size)',
  !!REC && (function () {
    var r = REC.recommend(dd6LowRun, dd6Low);
    return r && (r.reasons || []).join(' ').indexOf('kN/m²') !== -1;
  })(), 'reasons must carry numbers');

console.log('\n== D. Footing plan — only the pad id on the plan (owner defect) ==');
const ftFlagHTML = footingsHTML('p-dd6');
const ftFlagSvg = planSvgOf(ftFlagHTML);
const ftFlagTexts = svgTexts(ftFlagSvg);
check('D1: the Footings page renders the footing plan SVG',
  ftFlagSvg.length > 100 && ftFlagSvg.indexOf('</svg>') !== -1, 'no plan svg');
check('D2: NO long label inside the plan SVG — "no footing yet" is not drawn on the plan',
  ftFlagSvg.indexOf('no footing yet') === -1, 'long status still drawn on the plan');
check('D3: NO bearing-pressure text inside the plan SVG (it belongs in the panel, not over the plan)',
  ftFlagSvg.indexOf('kN/m²') === -1, 'bearing text still drawn on the plan');
check('D4: every plan label is a bare pad id (letters/digits/dash only — no spaces, no status words)',
  ftFlagTexts.length > 0 && ftFlagTexts.every(function (t) { return /^[A-Za-z0-9-]+$/.test(t.trim()); }),
  'plan texts=' + JSON.stringify(ftFlagTexts.slice(0, 8)) + (ftFlagTexts.length > 8 ? '…' : ''));
check('D5: every ground pad id appears as a plan label',
  (function () { var ids = padsOf(dd6FlagRun).map(function (f) { return f.id; }); return ids.every(function (id) { return ftFlagTexts.indexOf(id) !== -1; }); })(),
  'pads=' + padsOf(dd6FlagRun).length + ' texts=' + ftFlagTexts.length);
check('D6: the plan caption says the status lives on tap (not drawn over the plan)',
  ftFlagHTML.indexOf('Tap a pad') !== -1 && ftFlagHTML.indexOf('only its id') !== -1,
  'caption must say tap-for-status');
const ftPlainHTML = footingsHTML('p-dd6-plain');
const ftPlainSvg = planSvgOf(ftPlainHTML);
check('D7: blocked project — the plan still draws the proposed points by id only (no red jumble)',
  ftPlainSvg.indexOf('no footing yet') === -1 && svgTexts(ftPlainSvg).length > 0 && svgTexts(ftPlainSvg).every(function (t) { return /^[A-Za-z0-9-]+$/.test(t.trim()); }),
  'plain plan texts=' + JSON.stringify(svgTexts(ftPlainSvg).slice(0, 8)));
check('D8: the long status is NOT deleted — tapping a proposed point shows it in the properties panel',
  (function () {
    var r = renderRouteCtx('app/project/:id/footings', 'p-dd6-plain');
    var els = r.root.querySelectorAll('[data-wb-footing]');
    var nc = null;
    els.forEach(function (el) { if ((el.getAttribute('data-wb-footing') || '').indexOf('NC') === 0 && !nc) nc = el; });
    if (!nc) return false;
    nc.click();
    var p = panelHTML(r.root);
    var id = nc.getAttribute('data-wb-footing');
    return p.indexOf(id) !== -1 && p.indexOf('No footing yet') !== -1 && (p.indexOf('PROPOSED') !== -1 || p.indexOf('awaiting decision') !== -1);
  })(), 'tap on a proposed point must show its full status in the panel');
check('D9: tapping a pad opens the properties panel with its full status (bearing + id)',
  (function () {
    var r = renderRouteCtx('app/project/:id/footings', 'p-dd6');
    var els = r.root.querySelectorAll('[data-wb-footing]');
    if (!els.length) return false;
    els[0].click();
    var p = panelHTML(r.root);
    var id = els[0].getAttribute('data-wb-footing');
    return p.indexOf(id) !== -1 && (p.indexOf('kN/m²') !== -1 || p.indexOf('Bearing') !== -1);
  })(), 'pad tap must show the status in the panel');
check('D10: no two plan labels overlap (collision-avoiding placement — close pairs move below/side)',
  (function () {
    var svg = planSvgOf(ftFlagHTML);
    var texts = [];
    var re = /<text x="([\d.]+)" y="([\d.]+)"[^>]*text-anchor="(\w+)"[^>]*>([^<]*)<\/text>/g;
    var m;
    while ((m = re.exec(svg)) !== null) texts.push({ x: parseFloat(m[1]), y: parseFloat(m[2]), anchor: m[3], txt: m[4] });
    if (texts.length < 10) return false;
    function box(t) {
      var lw = t.txt.length * 5.4 + 2;
      var x1 = t.anchor === 'middle' ? t.x - lw / 2 : t.anchor === 'start' ? t.x : t.x - lw;
      return { x1: x1, x2: x1 + lw, y1: t.y - 9, y2: t.y + 2, txt: t.txt };
    }
    var boxes = texts.map(box);
    for (var i = 0; i < boxes.length; i++) for (var j = i + 1; j < boxes.length; j++) {
      var a = boxes[i], b = boxes[j];
      if (a.x1 < b.x2 - 0.5 && b.x1 < a.x2 - 0.5 && a.y1 < b.y2 - 0.5 && b.y1 < a.y2 - 0.5) return false;
    }
    return true;
  })(), 'two plan labels still overlap — the avoidance did not move them');
check('D11: the avoidance actually moves labels on the flagship (at least one label sits below its pad)',
  (function () {
    var svg = planSvgOf(ftFlagHTML);
    var groups = [];
    var re = /<g data-wb-footing="([^"]+)"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*\/><text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]*)<\/text><\/g>/g;
    var m;
    while ((m = re.exec(svg)) !== null) groups.push({ id: m[1], rectY: parseFloat(m[3]), rectH: parseFloat(m[5]), textY: parseFloat(m[7]) });
    if (groups.length < 10) return false;
    // A moved label sits below its pad (text baseline under the
    // rect); the flagship has 5 close pairs (C1/NC1, C7/NC5,
    // C12/NC7, NC13/NC16, NC14/NC19) that cannot all sit above.
    return groups.some(function (g) { return g.textY > g.rectY + g.rectH; });
  })(), 'no label was moved below its pad — the close pairs would still collide');

console.log('\n== E. Recommendation card on the Footings page ==');
const recCard = recCardOf(ftFlagHTML);
check('E1: the Footings page carries the recommendation card (one home)',
  ftFlagHTML.indexOf('a2s-footing-rec') !== -1 && ftFlagHTML.indexOf('Footing-type recommendation') !== -1,
  'recommendation card missing');
check('E2: short summary first — "Recommended:" + the type, in the card',
  recCard.indexOf('Recommended:') !== -1 && (recFlag ? recCard.toLowerCase().indexOf(recFlag.recommended) !== -1 : false),
  'short summary missing');
check('E3: the numbers are on the card — total service load + bearing pressure + coverage',
  !!recFlag && recCard.indexOf(String(Math.round(recFlag.totals.serviceTotal * 10) / 10)) !== -1 && recCard.indexOf('150') !== -1 && recCard.indexOf('%') !== -1,
  'numbers missing from the card');
check('E4: the reasoning is behind an explicit tap ("See why") — the five types considered',
  recCard.indexOf('See why') !== -1 && recCard.indexOf('<details') !== -1 && ['Pad', 'Strip', 'Combined', 'Raft', 'Piles'].every(function (t) { return recCard.indexOf(t) !== -1; }),
  'See-why details missing');
check('E5: the bearing equation is a real equation (js/equations.js — .a2s-eq), not plain text',
  recCard.indexOf('a2s-eq') !== -1 && recCard.indexOf('p =') !== -1,
  'no real equation on the card');
check('E6: the card states the chosen-vs-recommended line',
  recCard.indexOf('Your choice') !== -1 || recCard.indexOf('chosen') !== -1,
  'chosen line missing');
check('E7: an "Apply the recommendation" button is present when the choice differs',
  (function () {
    if (!recFlag) return false;
    if (recFlag.recommended === 'pad' && recFlag.chosen.matchesRecommendation) return ftFlagHTML.indexOf('data-rec-apply') === -1;
    return ftFlagHTML.indexOf('data-rec-apply') !== -1;
  })(), 'Apply button state wrong');
check('E8: clicking Apply sets the per-column footingTypes to the recommended map and re-renders',
  !!REC && (function () {
    // Use a fresh clone whose choice differs from the recommendation:
    // force every column to pads, then apply on a low-bearing clone
    // where the recommendation is raft/piles.
    var p = dd6Clone('p-dd6-apply', dd2Flag, { bearingPressure: 25, bearingSource: 'synthetic-test', bearingSourceNote: 'TEST INPUT' }, 'clay-soft');
    var r = renderRouteCtx('app/project/:id/footings', 'p-dd6-apply');
    var btns = r.root.querySelectorAll('[data-rec-apply]');
    if (!btns.length) return false;
    btns[0].click();
    // The route edits the store's copy of the project, not this
    // local object — re-read from the store to verify the write.
    var saved = A2S.store.getProject('p-dd6-apply');
    var ft = (saved && saved.analysis && saved.analysis.designSettings && saved.analysis.designSettings.footingTypes) || {};
    var rec = REC.recommend(dd2RunDesign(saved, saved.analysis.settings), saved);
    var want = REC.recommendedFootingTypes(rec);
    var keys = Object.keys(want);
    if (!keys.length) return false;
    return keys.every(function (k) { return ft[k] === want[k]; });
  })(), 'Apply must write the recommended footingTypes');
check('E9: the per-column type selects take their hint from the same module (no second source)',
  ftFlagHTML.indexOf('recommended') !== -1,
  'per-column hints must say which type is recommended');

console.log('\n== F. A user-picked type that FAILS says so plainly ==');
const heavyId = heaviestPadId(dd6FlagRun);
check('F1: piles with NO pile capacity entered — the pile cap is blocked and the card says so with the reason',
  (function () {
    var p = dd6Clone('p-dd6-piles', dd2Flag, null, 'clay-stiff');
    p.analysis.designSettings.footingTypes = {}; p.analysis.designSettings.footingTypes[heavyId] = 'piles';
    A2S.store.saveProject(p);
    var h = footingsHTML('p-dd6-piles');
    var card = recCardOf(h);
    return h.indexOf('Pile cap') !== -1 && h.indexOf('No pile capacity entered') !== -1 &&
      card.indexOf(heavyId) !== -1 && card.toLowerCase().indexOf('pile') !== -1 &&
      (card.indexOf('FAILS') !== -1 || card.indexOf('fails') !== -1 || card.indexOf('Blocked') !== -1);
  })(), 'pile-cap failure must be stated on the recommendation card');
check('F2: the failing pick is NEVER silently switched back — the chosen type stays piles',
  (function () {
    var p = JSON.parse(JSON.stringify(dd6Flag)); p.id = 'p-dd6-piles2'; delete p.builtin;
    p.analysis.designSettings = Object.assign({}, p.analysis.designSettings, {});
    p.analysis.designSettings.footingTypes = {}; p.analysis.designSettings.footingTypes[heavyId] = 'piles';
    A2S.store.saveProject(p);
    var h = footingsHTML('p-dd6-piles2');
    return h.indexOf('data-dset="footingType:' + heavyId + '"') !== -1 && h.indexOf('value="piles" selected') !== -1;
  })(), 'chosen piles select must still read piles');
check('F3: combined with no overlapping partner — the pad stands and the card says why',
  (function () {
    var p = dd6Clone('p-dd6-comb', dd2Flag, null, 'clay-stiff');
    var firstId = padsOf(dd6FlagRun)[0].id;
    p.analysis.designSettings.footingTypes = {}; p.analysis.designSettings.footingTypes[firstId] = 'combined';
    A2S.store.saveProject(p);
    var h = footingsHTML('p-dd6-comb');
    var card = recCardOf(h);
    return h.indexOf('no other pad overlaps it') !== -1 && card.indexOf(firstId) !== -1;
  })(), 'combined-no-partner must be stated');
check('F4: raft chosen on one column — ONE raft is designed for the whole building, with its bearing numbers',
  (function () {
    var p = dd6Clone('p-dd6-raft', dd2Flag, null, 'clay-stiff');
    p.analysis.designSettings.footingTypes = {}; p.analysis.designSettings.footingTypes[heavyId] = 'raft';
    A2S.store.saveProject(p);
    var h = footingsHTML('p-dd6-raft');
    return h.indexOf('Raft RF1') !== -1 && h.indexOf('1 raft') !== -1 && h.indexOf('kN/m²') !== -1;
  })(), 'raft choice must design RF1');

console.log('\n== G. Blocked chain — entering bearing unblocks footings ==');
const ftPlainCard = recCardOf(ftPlainHTML);
check('G1: with no bearing pressure the recommendation is blocked (no invented type) and links to the Loads page',
  ftPlainHTML.indexOf('Footing design is blocked') !== -1 && ftPlainCard.indexOf('bearing pressure') !== -1 && ftPlainCard.indexOf('/loads') !== -1,
  'blocked card must link to the inputs');
check('G2: entering the bearing pressure unblocks footing design — footings are designed and the recommendation appears',
  (function () {
    var p = dd6Clone('p-dd6-unblock', dd2Plain, { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' }, 'clay-stiff');
    var h = footingsHTML('p-dd6-unblock');
    var run = dd2RunDesign(p, p.analysis.settings);
    return run.design.footings.count > 0 && run.design.summary.footingsBlocked === false &&
      h.indexOf('Footings:') !== -1 && recCardOf(h).indexOf('Recommended:') !== -1;
  })(), 'bearing entry must unblock footings + recommendation');

console.log('\n== H. Documents — the Design Calculations footing section cites the recommendation ==');
// DD5 (2 Jan 2027) — the document repeated the whole
// recommendation (chosen breakdown, totals, types considered).
// The Footings page is the one home; the document cites the
// recommended type + one line and links there. This pin moves
// to the citation + the link (the numbers are asserted on the
// Footings page by DD6 E1–E9, not weakened — relocated).
check('H1: the Design Calculations Footings section cites the recommendation (type + link to the one home)',
  (function () {
    if (!DOCS || !REC) return false;
    var run = dd6FlagRun;
    var bbs = A2S.bbs.buildBBS(run.design, dd2BbsContext(run));
    var det = A2S.detailing.buildDetails(bbs, run.design);
    var calc = docHTML(dd4Ctx(dd6Flag, run, bbs, det), 'calc');
    var rec = REC.recommend(run, dd6Flag);
    return calc.indexOf('Footing-type recommendation') !== -1 &&
      calc.toLowerCase().indexOf(rec.recommended) !== -1 &&
      calc.indexOf('/footings') !== -1 &&
      calc.indexOf('Types considered') === -1 &&
      calc.indexOf('Chosen type:') === -1;
  })(), 'calculations doc must cite the recommendation');
check('H2: the document cites the recommendation\'s SOURCES (not a bare claim)',
  (function () {
    if (!DOCS || !REC) return false;
    var run = dd6FlagRun;
    var bbs = A2S.bbs.buildBBS(run.design, dd2BbsContext(run));
    var det = A2S.detailing.buildDetails(bbs, run.design);
    var calc = docHTML(dd4Ctx(dd6Flag, run, bbs, det), 'calc');
    return calc.indexOf('BS 8004') !== -1 && calc.indexOf('BS 8110') !== -1;
  })(), 'document must cite the sources');
check('H3: the recommendation block prints no "undefined"',
  (function () {
    if (!DOCS || !REC) return false;
    var run = dd6FlagRun;
    var bbs = A2S.bbs.buildBBS(run.design, dd2BbsContext(run));
    var det = A2S.detailing.buildDetails(bbs, run.design);
    var calc = docHTML(dd4Ctx(dd6Flag, run, bbs, det), 'calc');
    var i = calc.indexOf('Footing-type recommendation');
    if (i === -1) return false;
    return calc.slice(i, i + 6000).indexOf('undefined') === -1;
  })(), 'undefined in the document recommendation block');

console.log('\n== I. Inputs/Foundations links to the recommendation (one home, no repeat) ==');
check('I1: the Loads page Foundations card links to the Footings recommendation',
  (function () {
    var h = renderRouteCtx('app/project/:id/loads', 'p-dd6').html;
    return h.indexOf('Footing-type recommendation') !== -1 && h.indexOf('#/app/project/p-dd6/footings') !== -1;
  })(), 'Loads Foundations must link to the recommendation');
check('I2: the Loads page does NOT repeat the recommendation (no Recommended: line there)',
  (function () {
    var h = renderRouteCtx('app/project/:id/loads', 'p-dd6').html;
    return h.indexOf('Recommended:') === -1;
  })(), 'recommendation must live on the Footings page, not the Loads page');

console.log('\n== J. Generality — a non-flagship project gets its own recommendation (owner 2 Jan ~08:28 WAT) ==');
const recSynth = REC ? REC.recommend(dd6SynthRun, dd6Synth) : null;
check('J1: the synthetic project recommends from its OWN numbers (bearing 200, medium-dense sand)',
  !!recSynth && recSynth.bearing.pressure === 200 && recSynth.soil.key === 'sand-medium' && recSynth.soil.label === 'Medium-dense sand' &&
  Math.abs(recSynth.totals.serviceTotal - tv(dd6SynthRun.loads.totals.footing.serviceTotal)) < 0.05,
  recSynth ? JSON.stringify(recSynth.bearing) + ' ' + JSON.stringify(recSynth.soil) : 'no module');
check('J2: the synthetic recommendation differs where its numbers differ (own coverage, own max column load)',
  !!recSynth && (function () { var c = coverageOf(dd6SynthRun); return Math.abs(recSynth.coverage.ratio - c.ratio) < 0.001; })(),
  recSynth ? JSON.stringify(recSynth.coverage) : 'no module');
check('J3: no flagship leak — the synthetic recommendation never names the flagship or its figures',
  !!recSynth && JSON.stringify(recSynth).indexOf('flagship') === -1 && JSON.stringify(recSynth).indexOf('p-dd6') === -1 &&
  JSON.stringify(recSynth).indexOf('2-Storey Apartment') === -1 && JSON.stringify(recSynth).indexOf('150') === -1,
  'synthetic result must not leak flagship values');
check('J4: the synthetic Footings page shows its own recommendation card',
  (function () {
    var h = footingsHTML('p-dd6-synth');
    return recCardOf(h).indexOf('Recommended:') !== -1 && recCardOf(h).indexOf('200') !== -1;
  })(), 'synthetic card must show its own bearing');

console.log('\n== K. Ride-along — the stale design.js Phase H comment is corrected ==');
const designSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/design.js', 'utf8');
check('K1: design.js no longer claims "No combined/strip/raft/pile design (Phase H)"',
  designSrc.indexOf('No combined/strip/raft/pile design (Phase H)') === -1,
  'stale comment still present');
check('K2: the comment now says Phase H BUILT combined/raft/pile-cap design — and only strip is still not designed',
  designSrc.indexOf('Phase H') !== -1 && designSrc.indexOf('strip') !== -1 && (designSrc.indexOf('strip footings are still not designed') !== -1 || designSrc.indexOf('strip is still not designed') !== -1),
  'corrected comment missing');

console.log('\n== L. Steel + bar notation untouched ==');
check('L1: STEEL_FACTOR is still 0.87 (Amendment 3)',
  designSrc.indexOf('var STEEL_FACTOR = 0.87;') !== -1,
  'steel factor changed');
check('L2: the Footings page still states the 0.87 design stress',
  ftFlagHTML.indexOf('0.87·fy') !== -1,
  '0.87·fy missing from the Footings page');
check('L3: no 0.95·fy design stress on the recommendation card',
  recCard.indexOf('0.95·fy') === -1,
  '0.95·fy on the recommendation card');

console.log('\n== M. 390px — the plan + card must not overflow ==');
check('M1: the plan SVG is at most 400 px wide (fits a 390px phone with margin)',
  (function () { var m = ftFlagSvg.match(/width="(\d+)"/); return m && parseInt(m[1], 10) <= 400; })(),
  'plan svg width=' + (ftFlagSvg.match(/width="(\d+)"/) || [])[1]);
check('M2: the recommendation card carries no fixed pixel width',
  (function () { var i = recCard.indexOf('a2s-footing-rec'); if (i === -1) return false; return recCard.slice(0, 600).indexOf('width:') === -1 || recCard.slice(0, 600).indexOf('width:100%') !== -1; })(),
  'card has a fixed width');
check('M3: the long reasoning is behind a <details> tap, so the card stays short on a phone',
  recCard.indexOf('<details') !== -1 && recCard.indexOf('See why') !== -1,
  'no See-why details on the card');

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('DD6 SUITE FAILED'); process.exit(1); }
console.log('ALL DD6 CHECKS PASSED');
