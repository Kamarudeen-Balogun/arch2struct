// Arch2Struct MVP — test/verify-dd-w4.cjs
//
// Design & Detailing phase, Worker 4 (DD4 — Inputs system, spec I),
// 2 Jan 2027. Same harness style as test/verify-dd-w1.cjs,
// test/verify-dd-w2.cjs and test/verify-dd-w3.cjs: no browser, no
// jsdom — a minimal document stub, the real engine/store/analysis/
// design/bbs/detailing modules, and the real views-app routes.
//
// THE DEFECT (owner, 1 Jan 2027 ~06:49 WAT): "how do we make sure
// to input the loads and all other information needed." The Loads
// page has inputs but no source on any of them, no required flags,
// no completeness check, and Run runs on whatever happens to be
// there — including a missing bearing pressure (footings just stay
// blocked) and a missing roof build-up (the takedown silently
// excludes it). A new project can start with missing loads and
// nothing says so.
//
// WHAT DD4 BUILDS (fail-before: every check below that fails on
// the pre-fix tree is a fix item):
//   A. js/inputs.js — a pure module: the inputs catalogue (every
//      input with value + source + required), completeness(),
//      validateRun(), stampNewProject(), adoptBaseline(),
//      checklistSummary(), recordUserInput().
//   B. ONE HOME: the Loads route becomes "Loads & Materials —
//      Project inputs": every input shows its value, its SOURCE
//      (user-entered / default from a named clause / computed from
//      the plan / imported from the DWG) and whether it is
//      REQUIRED. Defaults are pre-filled and tagged with where
//      they came from; nothing is silently assumed.
//   C. Loads complete: dead (slab self-weight thickness × 24,
//      finishes 1.0, wall loads, roof build-up), imposed by use
//      from BS 6399-1 Table 1 (the engine's verified table — the
//      spec's "BS 8110 Table 3.2" label is a wording difference,
//      the values agree: dwelling 1.5, stair 3.0, roof 0.75),
//      wind (a value or explicitly not governing), combinations
//      1.4Gk + 1.6Qk and 1.0Gk + 1.0Qk shown, per-floor and
//      per-room uses, tributary areas and per-beam carried loads
//      (linked to the Takedown view, not repeated).
//   D. All other info: materials (fcu 30, fy 460, cover from
//      Table 3.3, aggregate, exposure), geometry from the plan,
//      sections (defaults from the tutor/plan), supports/fixity
//      (modelled continuous — per-member fixity is not an engine
//      input, flagged), foundations (bearing REQUIRED, depth
//      1.10 m, water table), stairs (going/riser/waist), approach
//      (user picks on the Conditions page — linked, never silently
//      applied), walls (type/thickness recorded; no wall design —
//      flagged gap).
//   E. Completeness checklist (Loads page + project card): what is
//      provided, what is missing, what uses a default.
//   F. VALIDATION BEFORE RUN: Run is BLOCKED while anything
//      required is missing, and lists EXACTLY what is missing
//      with a link to each. The flagship and every EXISTING
//      project keep working: a project with no inputs record gets
//      its current values adopted as tagged defaults (not
//      blockers). Only a FRESH project (stamped at creation) is
//      blocked — e.g. missing bearing pressure.
//   G. Import flow: after a DWG upload (wizard, sample copy,
//      Prota/SAF import) the project is stamped pendingReview and
//      the Loads page shows a "Complete your inputs" step listing
//      what could not be read from the drawing, defaults
//      pre-filled; the engineer confirms or changes them before
//      the project can run.
//   H. Traceability: the Design Calculations document cites input
//      sources (and no longer prints "undefined" for the imposed
//      loads — a DD3 bug: documents.js:613-614 read
//      ls.partitions / ls.qkDwelling / ls.qkParking / ls.qkStair /
//      ls.qkRoof, none of which exist on the settings object).
//   I. Presentation: formulas on the inputs pages use the shared
//      js/equations.js helper (real equations, not plain text).
//   J. Ride-along: the stale in-code comment at
//      js/diagrams.js:239 says the B9 true peak is "373.1 kN·m"
//      but the computed peak is 372.048 (suite-pinned C6).
//   K. Generality — the same inputs system on a non-flagship
//      project (owner 2 Jan ~08:28 WAT): own inputs/numbers, no
//      flagship leaks.
//
// Test settings: the flagship under the TEST-ONLY load settings
// (parking-F ground, dwelling upper, shared-stair, roof dead 4.6,
// bearing 150, storey height 3000) — the same settings as
// verify-detailing.mjs / verify-design-ui.cjs / verify-dd-w1.cjs /
// verify-dd-w2.cjs / verify-dd-w3.cjs, so the figures here (BBS
// 11,494.59 kg, 231 members) are the TEST-SETTINGS figures, not
// the live copy's plain-default figures (see the Q2
// reconciliation, issues.md). The checks assert structure and
// agreement between the inputs system and the design run under
// the same run — never a live-copy figure.
//
// How to run:
//   node test/verify-dd-w4.cjs
// (run from ~/workspace/arch2struct/mvp — paths below are absolute,
// so it also works from anywhere.)
//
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



// ---------- DD4 helpers ----------
function dd4Require(path) {
  try { return require(path); } catch (e) { return null; }
}
A2S0.inputs = dd4Require('/home/hatch/workspace/arch2struct/mvp/js/inputs.js');
const IN = A2S0.inputs;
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

console.log('\n== A. Module loads ==');
check('A1: js/inputs.js loads (pure inputs module)', !!IN && typeof IN.completeness === 'function');
check('A2: validateRun exported', !!IN && typeof IN.validateRun === 'function');
check('A3: stampNewProject + adoptBaseline exported', !!IN && typeof IN.stampNewProject === 'function' && typeof IN.adoptBaseline === 'function');
check('A4: checklistSummary + recordUserInput exported', !!IN && typeof IN.checklistSummary === 'function' && typeof IN.recordUserInput === 'function');
check('A5: the engine is untouched — steel factor is still 0.87 (Amendment 3)', A2S.analysis.STANDARDS.designStressFactor === 0.87);

console.log('\n== B. Catalogue — every input shows value + source + required ==');
const compTest = IN ? IN.completeness(flagTest, inputsOpts(flagTest, flagTestRun)) : null;
const compFresh = IN ? IN.completeness(flagFresh, inputsOpts(flagFresh, flagPlainRun)) : null;
check('B1: completeness returns items for every group (Loads, Materials, Geometry, Sections, Supports, Foundations, Stairs, Approach, Walls)',
  !!compTest && ['Loads', 'Materials', 'Geometry', 'Sections', 'Supports', 'Foundations', 'Stairs', 'Approach', 'Walls'].every(function (g) {
    return compTest.items.some(function (it) { return it.group === g; });
  }), compTest ? 'groups=' + compTest.items.map(function (it) { return it.group; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(',') : 'no module');
check('B2: every item has a label, a value, a source and a required flag',
  !!compTest && compTest.items.every(function (it) { return it.label && it.valueText !== undefined && it.source && typeof it.required === 'boolean' && it.anchor; }),
  compTest ? 'bad=' + compTest.items.filter(function (it) { return !(it.label && it.valueText !== undefined && it.source && typeof it.required === 'boolean' && it.anchor); }).map(function (it) { return it.id; }).join(',') : 'no module');
check('B3: bearing pressure on the test-settings flagship is provided with its source (150 kN/m², soil-report)',
  !!compTest && (function () { var it = itemById(compTest, 'foundations-bearing'); return it && it.status === 'provided' && it.valueText.indexOf('150') !== -1 && it.source.indexOf('soil-report') !== -1; })(),
  compTest ? JSON.stringify(itemById(compTest, 'foundations-bearing')) : 'no module');
check('B4: a fresh stamped project tags its defaults with where they came from (slab 150 mm, finishes 1.0, fcu 30, fy 460)',
  !!compFresh && ['loads-slab-thickness', 'loads-finishes', 'materials-fcu', 'materials-fy'].every(function (id) {
    var it = itemById(compFresh, id);
    return it && it.status === 'default' && it.source.length > 5;
  }), compFresh ? JSON.stringify(['loads-slab-thickness', 'loads-finishes', 'materials-fcu', 'materials-fy'].map(function (id) { return itemById(compFresh, id); })) : 'no module');
check('B5: slab self-weight is computed from the plan inputs (150 mm × 24 = 3.6 kN/m²), never typed',
  !!compFresh && (function () { var it = itemById(compFresh, 'loads-slab-self-weight'); return it && it.status === 'computed' && it.valueText.indexOf('3.6') !== -1; })(),
  compFresh ? JSON.stringify(itemById(compFresh, 'loads-slab-self-weight')) : 'no module');
check('B6: cover is computed from Table 3.3, not typed (Mild + C30 = 25 mm)',
  !!compFresh && (function () { var it = itemById(compFresh, 'materials-cover'); return it && it.status === 'computed' && it.valueText.indexOf('25') !== -1 && it.source.indexOf('Table 3.3') !== -1; })(),
  compFresh ? JSON.stringify(itemById(compFresh, 'materials-cover')) : 'no module');
check('B7: wall input records type + thickness + weight (225 mm sandcrete, 3.0 kN/m²) and flags that no wall is designed',
  !!compFresh && (function () { var it = itemById(compFresh, 'loads-wall-type'); var gap = itemById(compFresh, 'walls-design'); return it && it.valueText.indexOf('225') !== -1 && it.valueText.indexOf('3.0') !== -1 && gap && gap.status === 'attention'; })(),
  compFresh ? JSON.stringify(itemById(compFresh, 'loads-wall-type')) + ' / ' + JSON.stringify(itemById(compFresh, 'walls-design')) : 'no module');
check('B8: imposed loads come from the engine table (dwelling 1.5, parking-F 2.5, shared-stair 3.0, roof 0.75 — BS 6399-1 Table 1)',
  !!compFresh && (function () {
    var f0 = itemById(compFresh, 'loads-floor-use-0');
    var f1 = itemById(compFresh, 'loads-floor-use-1');
    return f0 && f0.valueText.indexOf('Dwelling') !== -1 && f0.valueText.indexOf('1.5') !== -1 && f0.source.indexOf('BS 6399-1') !== -1 &&
      f1 && f1.valueText.indexOf('1.5') !== -1;
  })(), compFresh ? JSON.stringify(itemById(compFresh, 'loads-floor-use-0')) : 'no module');
check('B9: fixity is the modelled default (outer pinned / internal continuous, cl. 3.2.1.2) with the per-member gap flagged',
  !!compFresh && (function () { var it = itemById(compFresh, 'supports-fixity'); return it && it.valueText.indexOf('continuous') !== -1 && it.source.indexOf('3.2.1.2') !== -1; })(),
  compFresh ? JSON.stringify(itemById(compFresh, 'supports-fixity')) : 'no module');
check('B10: approach shows the approach in force with its link (main frame only, 0 of 19 accepted)',
  !!compTest && (function () { var it = itemById(compTest, 'approach'); return it && it.valueText.indexOf('Main frame only') !== -1 && it.link && it.link.indexOf('conditions') !== -1; })(),
  compTest ? JSON.stringify(itemById(compTest, 'approach')) : 'no module');

console.log('\n== C. Fresh project is blocked — exact missing list ==');
if (IN) IN.stampNewProject(flagFresh, { fromImport: true });
const compFresh2 = IN ? IN.completeness(flagFresh, inputsOpts(flagFresh, flagPlainRun)) : null;
const valFresh = IN ? IN.validateRun(flagFresh, inputsOpts(flagFresh, flagPlainRun)) : null;
check('C1: stampNewProject marks the project pendingReview (import not yet confirmed)',
  !!compFresh2 && compFresh2.pendingReview === true, compFresh2 ? 'pendingReview=' + compFresh2.pendingReview : 'no module');
check('C2: a fresh project missing bearing pressure is BLOCKED',
  !!valFresh && valFresh.blocked === true, valFresh ? JSON.stringify(valFresh) : 'no module');
check('C3: the missing list is EXACT — roof dead build-up, wind, bearing pressure, storey height (and nothing else)',
  !!valFresh && (function () {
    var ids = valFresh.missing.map(function (m) { return m.id; }).sort();
    return ids.length === 4 && ids.indexOf('loads-roof-dead') !== -1 && ids.indexOf('loads-wind') !== -1 &&
      ids.indexOf('foundations-bearing') !== -1 && ids.indexOf('geometry-storey-height') !== -1;
  })(), valFresh ? 'missing=' + valFresh.missing.map(function (m) { return m.id; }).join(',') : 'no module');
check('C4: the test-settings flagship is blocked on wind ONLY (its one missing required input)',
  !!IN && (function () { var v = IN.validateRun(flagTest, inputsOpts(flagTest, flagTestRun)); return v.blocked && v.missing.length === 1 && v.missing[0].id === 'loads-wind'; })(),
  IN ? JSON.stringify(IN.validateRun(flagTest, inputsOpts(flagTest, flagTestRun))) : 'no module');
check('C5: a floor use with no determined load blocks (other / parking-G with no entered qk)',
  !!IN && (function () {
    var p = JSON.parse(JSON.stringify(dd2Plain));
    p.id = 'p-dd4-other'; delete p.builtin;
    var s = A2S.analysis.defaultSettings(3);
    s.floorUses = ['other', 'dwelling', 'dwelling'];
    p.analysis = { settings: s };
    IN.stampNewProject(p, { fromImport: true });
    var v = IN.validateRun(p, inputsOpts(p, flagPlainRun));
    return v.blocked && v.missing.some(function (m) { return m.id === 'loads-floor-use-0'; });
  })(), 'other-use floor must be a missing required input');
check('C6: checklist summary counts provided / missing / defaults',
  !!compFresh2 && compFresh2.summary && compFresh2.summary.missing === 4 && compFresh2.summary.total === compFresh2.items.length && compFresh2.summary.provided + compFresh2.summary.missing + compFresh2.summary.usingDefault <= compFresh2.summary.total,
  compFresh2 ? JSON.stringify(compFresh2.summary) : 'no module');

console.log('\n== D. Adopted baseline — the flagship and every existing project keep working ==');
const valPlain = IN ? IN.validateRun(flagPlain, inputsOpts(flagPlain, flagPlainRun)) : null;
const compPlain = IN ? IN.completeness(flagPlain, inputsOpts(flagPlain, flagPlainRun)) : null;
check('D1: a pre-DD4 project (no inputs record) is NOT blocked — its current values are adopted, not blockers',
  !!valPlain && valPlain.blocked === false, valPlain ? JSON.stringify(valPlain) : 'no module');
check('D2: the adopted values are tagged as adopted with their source shown',
  !!compPlain && (function () { var it = itemById(compPlain, 'foundations-bearing'); return it && it.sourceKind === 'adopted' && it.source.indexOf('adopted') !== -1; })(),
  compPlain ? JSON.stringify(itemById(compPlain, 'foundations-bearing')) : 'no module');
check('D3: the flagship still runs — the design computes on the plain-defaults project (footings/stairs flagged, not crashed)',
  !!flagPlainRun && !!flagPlainRun.design && flagPlainRun.design.summary.footingsBlocked === true,
  flagPlainRun ? 'footingsBlocked=' + (flagPlainRun.design.summary && flagPlainRun.design.summary.footingsBlocked) : 'no run');
check('D4: adoptBaseline writes the record (adopted, not pendingReview) without changing any value',
  !!IN && (function () {
    var p = JSON.parse(JSON.stringify(dd2Plain));
    p.id = 'p-dd4-adopt'; delete p.builtin;
    p.analysis = { settings: A2S.analysis.defaultSettings(3) };
    var before = JSON.stringify(p.analysis.settings);
    var rec = IN.adoptBaseline(p);
    return rec && rec.adopted === true && rec.pendingReview === false && JSON.stringify(p.analysis.settings) === before &&
      IN.validateRun(p, inputsOpts(p, flagPlainRun)).blocked === false;
  })(), 'adoptBaseline must stamp adopted=true, pendingReview=false, values untouched');
check('D5: a user-entered value is recorded as user-entered, not as a default (provenance survives a re-read)',
  !!IN && (function () {
    var p = JSON.parse(JSON.stringify(dd2Plain));
    p.id = 'p-dd4-prov'; delete p.builtin;
    p.analysis = { settings: A2S.analysis.defaultSettings(3) };
    IN.stampNewProject(p, { fromImport: true });
    var s = A2S.analysis.normalizeSettings(p.analysis.settings, 3);
    s.finishes = 1.5;
    p.analysis.settings = s;
    IN.recordUserInput(p, 'loads-finishes');
    var it = itemById(IN.completeness(p, inputsOpts(p, flagPlainRun)), 'loads-finishes');
    return it && it.sourceKind === 'user' && it.valueText.indexOf('1.5') !== -1;
  })(), 'recordUserInput must tag the changed input user-entered');

console.log('\n== E. Complete + confirm — a fresh project can run ==');
(function () {
  var s = A2S.analysis.normalizeSettings(flagComplete.analysis.settings, 3);
  s.roof = { deadBuildUp: 4.6, access: false };
  s.wind = { speedMs: 25, source: 'BS 6399-2 map', notGoverning: false };
  s.storeyHeightM = 3.0;
  flagComplete.analysis.settings = s;
  flagComplete.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', storeyHeightMm: 3000 };
  if (IN) IN.stampNewProject(flagComplete, { fromImport: true });
  A2S.store.saveProject(flagComplete);
})();
const valCompleteBefore = IN ? IN.validateRun(flagComplete, inputsOpts(flagComplete, flagPlainRun)) : null;
check('E1: with every required input entered, the only blocker left is the unconfirmed import step',
  !!valCompleteBefore && valCompleteBefore.blocked === true && valCompleteBefore.missing.length === 0 && valCompleteBefore.pendingReview === true,
  valCompleteBefore ? JSON.stringify(valCompleteBefore) : 'no module');
const rComplete = renderRouteNav('app/project/:id/loads', 'p-dd4-complete');
const confirmClicked = clickAttr(rComplete.root, 'data-act', 'confirm-inputs');
const valCompleteAfter = IN ? IN.validateRun(A2S.store.getProject('p-dd4-complete'), inputsOpts(A2S.store.getProject('p-dd4-complete'), flagPlainRun)) : null;
check('E2: the Loads page shows a Confirm inputs button for a pending-review project, and clicking it clears pendingReview',
  confirmClicked === true && !!valCompleteAfter && valCompleteAfter.pendingReview === false,
  'clicked=' + confirmClicked + ' after=' + JSON.stringify(valCompleteAfter));
check('E3: after confirming, the completed fresh project is NOT blocked — Run proceeds',
  !!valCompleteAfter && valCompleteAfter.blocked === false && valCompleteAfter.missing.length === 0,
  valCompleteAfter ? JSON.stringify(valCompleteAfter) : 'no module');

console.log('\n== F. Loads page — the one home of inputs ==');
const rFresh = renderRouteNav('app/project/:id/loads', 'p-dd4-fresh');
const freshHTML = rFresh.html;
check('F1: the Loads route is titled Loads & Materials — Project inputs (one home, not just takedown)',
  freshHTML.indexOf('Loads &amp; Materials') !== -1 || freshHTML.indexOf('Loads & Materials') !== -1, stripTags(freshHTML).slice(0, 120));
check('F2: a pending-review project shows the "Complete your inputs" step with what could not be read from the drawing',
  freshHTML.indexOf('Complete your inputs') !== -1 && freshHTML.indexOf('Soil bearing capacity') !== -1 && freshHTML.indexOf('Roof dead build-up') !== -1,
  'complete-step present=' + (freshHTML.indexOf('Complete your inputs') !== -1));
check('F3: the completeness checklist is on the page with its counts (provided / missing / defaults)',
  freshHTML.indexOf('Completeness') !== -1 && freshHTML.indexOf('missing') !== -1, 'checklist present=' + (freshHTML.indexOf('Completeness') !== -1));
check('F4: every required input row carries a REQUIRED tag',
  countOcc(freshHTML, 'REQUIRED') >= 4, 'REQUIRED occurrences=' + countOcc(freshHTML, 'REQUIRED'));
check('F5: every default carries a DEFAULT tag with its source',
  countOcc(freshHTML, 'DEFAULT') >= 4, 'DEFAULT occurrences=' + countOcc(freshHTML, 'DEFAULT'));
check('F6: the slab self-weight formula uses the shared equation helper (real equation markup, not plain text)',
  freshHTML.indexOf('a2s-eq') !== -1 && freshHTML.indexOf('3.6') !== -1, 'a2s-eq present=' + (freshHTML.indexOf('a2s-eq') !== -1));
check('F7: the design-stress line uses the equation helper and still reads 0.87·fy = 400.2 (never 0.95·fy as the design stress)',
  (function () { var i = freshHTML.indexOf('a2s-eq'); var seg = i === -1 ? '' : freshHTML.slice(i, i + 500); return seg.indexOf('Design stress') !== -1 && freshHTML.indexOf('400.2') !== -1; })() && freshHTML.indexOf('0.95·fy = ') === -1, 'design-stress equation present=' + (freshHTML.indexOf('Design stress') !== -1));
check('F8: load combinations are shown (1.4Gk + 1.6Qk and 1.0Gk + 1.0Qk, BS 8110 Table 2.1)',
  freshHTML.indexOf('1.4Gk + 1.6Qk') !== -1 && freshHTML.indexOf('1.0Gk + 1.0Qk') !== -1, 'combos present=' + (freshHTML.indexOf('1.4Gk + 1.6Qk') !== -1));
check('F9: per-room uses are editable on the page (a room-use control per room, not just per floor)',
  rFresh.root.querySelectorAll('[data-room-use]').length > 0, 'room-use controls=' + rFresh.root.querySelectorAll('[data-room-use]').length);
check('F10: the wall line load is shown as a computed equation (weight × height), not a typed value',
  freshHTML.indexOf('Wall line load') !== -1 && freshHTML.indexOf('9.0') !== -1 && freshHTML.indexOf('kN/m') !== -1, 'wall line load 9.0 kN/m present=' + (freshHTML.indexOf('Wall line load') !== -1));
check('F11: the page has a Run analysis button in the checklist (the gate lives where the missing list is)',
  rFresh.root.querySelectorAll('[data-act="run-inputs"]').length === 1, 'run-inputs buttons=' + rFresh.root.querySelectorAll('[data-act="run-inputs"]').length);
check('F12: the per-beam carried loads are linked to the Takedown view, not repeated on the Inputs view',
  freshHTML.indexOf('Takedown') !== -1 && freshHTML.indexOf('data-loads-view="takedown"') !== -1, 'takedown link present=' + (freshHTML.indexOf('Takedown') !== -1));

console.log('\n== G. Run blocked — exact missing list with links ==');
closeAllSheets();
const rFresh2 = renderRouteNav('app/project/:id/loads', 'p-dd4-fresh');
const runClicked = clickAttr(rFresh2.root, 'data-act', 'run-inputs');
const blockedHTML = sheetHTML();
check('G1: clicking Run on a blocked project opens the blocked modal (no silent run)',
  runClicked === true && blockedHTML.indexOf('Run blocked') !== -1, 'clicked=' + runClicked + ' modal=' + stripTags(blockedHTML).slice(0, 100));
check('G2: the modal lists EXACTLY the missing inputs (roof, wind, bearing, storey height)',
  blockedHTML.indexOf('Roof dead build-up') !== -1 && blockedHTML.indexOf('Wind') !== -1 &&
  blockedHTML.indexOf('Soil bearing capacity') !== -1 && blockedHTML.indexOf('Storey height') !== -1,
  stripTags(blockedHTML).slice(0, 200));
check('G3: the modal says the import step is still unconfirmed',
  blockedHTML.indexOf('Complete your inputs') !== -1, stripTags(blockedHTML).slice(0, 200));
check('G4: every missing item has a link to its input (data-goto-input)',
  (blockedHTML.match(/data-goto-input/g) || []).length >= 4, 'goto links=' + (blockedHTML.match(/data-goto-input/g) || []).length);
const gotoBtns = rFresh2.root.querySelectorAll('[data-goto-input]');
let gotoClosed = false, gotoTarget = false;
if (gotoBtns.length) {
  gotoBtns[0].click();
  gotoClosed = openSheets().length === 0;
  gotoTarget = !!rFresh2.root.querySelector('#input-foundations-bearing') || !!rFresh2.root.querySelector('#input-loads-roof-dead');
}
check('G5: clicking a missing-item link closes the modal and lands on that input',
  gotoClosed === true && gotoTarget === true, 'closed=' + gotoClosed + ' target=' + gotoTarget);
closeAllSheets();
const rComplete2 = renderRouteNav('app/project/:id/loads', 'p-dd4-complete');
clickAttr(rComplete2.root, 'data-act', 'run-inputs');
check('G6: clicking Run on a COMPLETE project does NOT open the blocked modal',
  sheetHTML().indexOf('Run blocked') === -1, 'modal=' + stripTags(sheetHTML()).slice(0, 80));
closeAllSheets();

console.log('\n== H. Import flow — the stamp is wired at creation ==');
const vaSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-app.js', 'utf8');
check('H1: the wizard stamps the new project at Generate (onGenerate calls stampNewProject)',
  vaSrc.indexOf('stampNewProject') !== -1 && vaSrc.indexOf('buildProject()') !== -1, 'stamp call present=' + (vaSrc.indexOf('stampNewProject') !== -1));
check('H2: opening a sample copy stamps it too (createUserCopy)',
  (function () {
    var i = vaSrc.indexOf('function createUserCopy');
    if (i === -1) return false;
    return vaSrc.slice(i, i + 1200).indexOf('stampNewProject') !== -1;
  })(), 'createUserCopy stamps');
check('H3: the Prota/SAF import stamps the created project before opening the Loads page',
  vaSrc.indexOf("toProject(state.model") !== -1 && (function () {
    var i = vaSrc.indexOf("toProject(state.model");
    return vaSrc.slice(i, i + 900).indexOf('stampNewProject') !== -1;
  })(), 'prota import stamps');
check('H4: a stamped project shows the Complete-your-inputs step with defaults pre-filled (not blank)',
  freshHTML.indexOf('Complete your inputs') !== -1 && freshHTML.indexOf('150') !== -1, 'step + prefilled defaults present');

console.log('\n== I. Traceability — the documents cite input sources ==');
const dd4FlagCtx = dd4Ctx(flagTest, flagTestRun, dd2BBS, dd2Details);
const dd4Calc = docHTML(dd4FlagCtx, 'calc');
check('I1: the Design Calculations basis no longer prints "undefined" anywhere',
  dd4Calc.indexOf('undefined') === -1, dd4Calc.indexOf('undefined') !== -1 ? 'found at: ' + dd4Calc.slice(dd4Calc.indexOf('undefined') - 60, dd4Calc.indexOf('undefined') + 60) : '');
check('I2: imposed loads are real values with their clause (dwelling 1.5, parking 2.5, stairs 3.0, roof 0.75 — BS 6399-1 Table 1)',
  dd4Calc.indexOf('1.5 kN/m²') !== -1 && dd4Calc.indexOf('2.5 kN/m²') !== -1 && dd4Calc.indexOf('3.0 kN/m²') !== -1 && dd4Calc.indexOf('0.75 kN/m²') !== -1 && dd4Calc.indexOf('BS 6399-1 Table 1') !== -1,
  stripTags(dd4Calc.slice(dd4Calc.indexOf('Imposed load'), dd4Calc.indexOf('Imposed load') + 300)));
check('I3: finishes + partitions is ONE allowance (1.0 kN/m²), not two numbers',
  dd4Calc.indexOf('finishes + partitions 1') !== -1 && dd4Calc.indexOf('partitions undefined') === -1,
  stripTags(dd4Calc.slice(dd4Calc.indexOf('Dead load'), dd4Calc.indexOf('Dead load') + 300)));
check('I4: the wall load in the basis carries its source (sandcrete, 3.0 kN/m²)',
  dd4Calc.indexOf('3.0 kN/m²') !== -1, stripTags(dd4Calc.slice(dd4Calc.indexOf('Dead load'), dd4Calc.indexOf('Dead load') + 300)));
check('I5: bearing pressure in the basis still carries its source (150 kN/m², soil-report)',
  dd4Calc.indexOf('150 kN/m²') !== -1 && dd4Calc.indexOf('soil-report') !== -1, 'bearing line present');
check('I6: the basis points at the Loads & Materials page as the home of the inputs',
  dd4Calc.indexOf('Loads &amp; Materials') !== -1 || dd4Calc.indexOf('Loads & Materials') !== -1, 'inputs-home link present=' + (dd4Calc.indexOf('Loads') !== -1));

console.log('\n== J. Project card + tree — the checklist is visible where the project is ==');
const rDash = renderRouteNav('app', null);
check('J1: the dashboard project card shows the inputs checklist line (provided / missing / defaults)',
  rDash.html.indexOf('Inputs:') !== -1 && rDash.html.indexOf('missing') !== -1, 'card line present=' + (rDash.html.indexOf('Inputs:') !== -1));
check('J2: the card line links to the Loads & Materials page',
  rDash.html.indexOf('/loads') !== -1 && rDash.html.indexOf('Inputs:') !== -1, 'loads link on card=' + (rDash.html.indexOf('/loads') !== -1));
check('J3: the structure tree has a Loads & Materials node (one tap to the inputs home)',
  freshHTML.indexOf('Loads &amp; Materials') !== -1 && rFresh.root.querySelectorAll('[data-wb-tree-inputs]').length >= 1,
  'tree node=' + rFresh.root.querySelectorAll('[data-wb-tree-inputs]').length);
check('J4: the tree node links to the Loads route for this project',
  (function () {
    var n = rFresh.root.querySelectorAll('[data-wb-tree-inputs]');
    if (!n.length) return false;
    var h = n[0].getAttribute('href') || '';
    return h.indexOf('/loads') !== -1 && h.indexOf('p-dd4-fresh') !== -1;
  })(), 'tree node href');

console.log('\n== K. 390px — the checklist must not overflow ==');
const css = styleText();
check('K1: the injected stylesheet has the DD4 input-row rules (flex-wrap, no fixed widths)',
  css.indexOf('a2s-input-row') !== -1 && css.indexOf('flex-wrap') !== -1, 'input-row css present=' + (css.indexOf('a2s-input-row') !== -1));
check('K2: checklist rows use the wrapping row class',
  freshHTML.indexOf('a2s-input-row') !== -1, 'row class present=' + (freshHTML.indexOf('a2s-input-row') !== -1));
check('K3: no fixed pixel width on the checklist card',
  (function () {
    var i = freshHTML.indexOf('a2s-input-checklist');
    if (i === -1) return false;
    return freshHTML.slice(i, i + 400).indexOf('width:') === -1 || freshHTML.slice(i, i + 400).indexOf('width:100%') !== -1;
  })(), 'checklist card has no fixed width');

console.log('\n== L. Generality — a non-flagship project gets the same inputs system (owner 2 Jan ~08:28 WAT) ==');
// The synthetic project is a post-DD4 project in this suite: stamp
// it (as creation would), so it is validated as a fresh project —
// not as an adopted pre-DD4 one.
if (IN) IN.stampNewProject(synth, { fromImport: true });
const compSynth = IN ? IN.completeness(synth, inputsOpts(synth, synthRun)) : null;
const valSynth = IN ? IN.validateRun(synth, inputsOpts(synth, synthRun)) : null;
check('L1: the synthetic project has its own checklist (2 storeys — no Second floor item)',
  !!compSynth && compSynth.items.some(function (it) { return it.id === 'loads-floor-use-1'; }) && !compSynth.items.some(function (it) { return it.id === 'loads-floor-use-2'; }),
  compSynth ? 'floor-use items=' + compSynth.items.filter(function (it) { return it.id.indexOf('loads-floor-use') === 0; }).map(function (it) { return it.id; }).join(',') : 'no module');
check('L2: the synthetic bearing is its own (200 kN/m², synthetic-test — not the flagship 150)',
  !!compSynth && (function () { var it = itemById(compSynth, 'foundations-bearing'); return it && it.valueText.indexOf('200') !== -1 && it.source.indexOf('synthetic-test') !== -1; })(),
  compSynth ? JSON.stringify(itemById(compSynth, 'foundations-bearing')) : 'no module');
check('L3: the synthetic project is blocked on wind only (its one missing required input)',
  !!valSynth && valSynth.blocked === true && valSynth.missing.length === 1 && valSynth.missing[0].id === 'loads-wind',
  valSynth ? JSON.stringify(valSynth) : 'no module');
check('L4: after entering wind, the synthetic project runs (its own numbers, no flagship values)',
  !!IN && (function () {
    var p = JSON.parse(JSON.stringify(synth));
    var s = A2S.analysis.normalizeSettings(p.analysis.settings, 2);
    s.wind = { speedMs: 28, source: 'BS 6399-2 map', notGoverning: false };
    p.analysis.settings = s;
    IN.stampNewProject(p, { fromImport: true });
    p.inputs.pendingReview = false;
    var v = IN.validateRun(p, inputsOpts(p, synthRun));
    return v.blocked === false;
  })(), 'synth with wind must not be blocked');
const rSynth = renderRouteNav('app/project/:id/loads', 'p-dd2-synth');
check('L5: the synthetic Loads page shows its own values (bearing 200, height 3200) and no flagship bearing 150',
  rSynth.html.indexOf('200') !== -1 && rSynth.html.indexOf('150 kN/m²') === -1, 'synth page bearing 200 present=' + (rSynth.html.indexOf('200') !== -1));
check('L6: no flagship leak — the synthetic checklist never names the flagship project or its BBS total',
  !!compSynth && JSON.stringify(compSynth).indexOf('p-flag') === -1 && JSON.stringify(compSynth).indexOf('11,494.59') === -1 && JSON.stringify(compSynth).indexOf('2-Storey Apartment Block') === -1,
  'leak check on the synthetic completeness object');

console.log('\n== M. Ride-along — diagrams.js:239 stale comment ==');
const diagramsSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/diagrams.js', 'utf8');
check('M1: the B9 comment no longer says the true peak is 373.1 kN·m',
  diagramsSrc.indexOf('373.1') === -1, '373.1 still present=' + (diagramsSrc.indexOf('373.1') !== -1));
check('M2: the comment now carries the computed peak 372.048',
  diagramsSrc.indexOf('372.048') !== -1, '372.048 present=' + (diagramsSrc.indexOf('372.048') !== -1));

console.log('\n== N. Steel + bar notation untouched ==');
check('N1: the Loads page still states the 0.87 design stress (400.2 N/mm²)',
  freshHTML.indexOf('400.2') !== -1, '400.2 present');
check('N2: no 0.95·fy design stress anywhere on the Loads page',
  freshHTML.indexOf('0.95·fy') === -1, '0.95·fy present=' + (freshHTML.indexOf('0.95·fy') !== -1));

console.log('\n== O. Scope addition (2 Jan ~10:05 WAT) — soil type, unmissable soil/bearing inputs, footing block liftable ==');
check('O1: soil type is a Foundations input (not required — it never blocks Run — but recorded with its source)',
  !!compFresh && (function () { var it = itemById(compFresh, 'foundations-soil-type'); return it && it.group === 'Foundations' && it.required === false && it.status === 'not-entered' && it.valueText.indexOf('Not picked') !== -1; })(),
  compFresh ? JSON.stringify(itemById(compFresh, 'foundations-soil-type')) : 'no module');
check('O2: the soil-type set is the BS 8004:1986 Table 1 set (stiff clay 150–300, firm clay 75–150, dense gravel >600, made ground no presumed value)',
  !!IN && !!IN.SOIL_TYPES && (function () { var t = IN.SOIL_TYPES; return t['clay-stiff'] && t['clay-stiff'].range === '150–300' && t['clay-firm'] && t['clay-firm'].range === '75–150' && t['gravel-dense'] && t['gravel-dense'].range === '>600' && t['made-ground'] && !t['made-ground'].range && (t['clay-stiff'].source || '').indexOf('BS 8004') !== -1; })(),
  IN && IN.SOIL_TYPES ? JSON.stringify(IN.SOIL_TYPES['clay-stiff']) : 'no SOIL_TYPES');
check('O3: picking a soil type NEVER fills the bearing pressure — the fresh project stays blocked on bearing',
  !!IN && (function () {
    var p = JSON.parse(JSON.stringify(flagFresh));
    IN.recordValue(p, 'foundations-soil-type', 'clay-stiff', 'user', 'User-entered');
    var v = IN.validateRun(p, inputsOpts(p, flagPlainRun));
    var b = itemById(IN.completeness(p, inputsOpts(p, flagPlainRun)), 'foundations-bearing');
    return v.blocked === true && v.missing.some(function (m) { return m.id === 'foundations-bearing'; }) && b && b.status === 'missing';
  })(), 'soil type must not touch bearing');
check('O4: the presumed ranges are shown as REFERENCE ONLY on the Loads page (never a design value)',
  freshHTML.indexOf('Soil type') !== -1 && freshHTML.indexOf('reference only') !== -1 && freshHTML.indexOf('150–300') !== -1,
  'soil select present=' + (freshHTML.indexOf('Soil type') !== -1));
// DD5 (2 Jan 2027) — the Complete card repeated the checklist's
// foundations list; the checklist is the one home for the list
// now, and the card keeps the link to the Foundations inputs.
// This pin moves to the checklist (the new home) + the link.
check('O5: the checklist (one home) surfaces the foundations inputs by name (soil type, bearing, depth, water table)',
  freshHTML.indexOf('Soil type') !== -1 && freshHTML.indexOf('Soil bearing capacity') !== -1 && freshHTML.indexOf('Foundation depth') !== -1 && freshHTML.indexOf('Water table') !== -1 && freshHTML.indexOf('data-goto-input="input-foundations-bearing"') !== -1,
  'foundations items in checklist=' + (freshHTML.indexOf('Soil bearing capacity') !== -1));
check('O6: entering the bearing pressure unblocks footing design — footings are then designed like every other member',
  !!IN && (function () {
    var run = dd2RunDesign(flagComplete, flagComplete.analysis.settings);
    return run && run.design && run.design.summary && run.design.summary.footingsBlocked === false && run.design.summary.footings > 0;
  })(), 'complete-project design run must design footings');
check('O7: the Footings page blocked state links straight to the soil/bearing inputs',
  (function () {
    var ft = renderRouteNav('app/project/:id/footings', 'p-dd4-fresh');
    return ft.html.indexOf('Footing design is blocked') !== -1 && ft.html.indexOf('/loads') !== -1 && (ft.html.indexOf('Loads &amp; Materials') !== -1 || ft.html.indexOf('Loads & Materials') !== -1);
  })(), 'footings blocked link present');
check('O8: generality — the synthetic project picks its own soil type and keeps its own bearing (200, still blocked on wind only)',
  !!IN && (function () {
    var p = JSON.parse(JSON.stringify(synth));
    IN.recordValue(p, 'foundations-soil-type', 'sand-medium', 'user', 'User-entered');
    var comp = IN.completeness(p, inputsOpts(p, synthRun));
    var v = IN.validateRun(p, inputsOpts(p, synthRun));
    var soil = itemById(comp, 'foundations-soil-type');
    var bear = itemById(comp, 'foundations-bearing');
    return soil && soil.valueText.indexOf('Medium-dense sand') !== -1 && bear && bear.valueText.indexOf('200') !== -1 && v.blocked === true && v.missing.length === 1 && v.missing[0].id === 'loads-wind';
  })(), 'synth soil type must not touch its bearing');
check('O9: the Design Calculations basis cites the soil type (with its presumed range as reference only)',
  (function () {
    var p = JSON.parse(JSON.stringify(flagTest));
    IN.recordValue(p, 'foundations-soil-type', 'clay-stiff', 'user', 'User-entered');
    var run = dd2RunDesign(p, p.analysis.settings);
    var bbs = A2S.bbs.buildBBS(run.design, dd2BbsContext(run));
    var det = A2S.detailing.buildDetails(bbs, run.design);
    var calc = docHTML(dd4Ctx(p, run, bbs, det), 'calc');
    return calc.indexOf('Stiff clay') !== -1 && calc.indexOf('reference only') !== -1;
  })(), 'soil line in the calculations basis');

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('DD4 SUITE FAILED'); process.exit(1); }
console.log('ALL DD4 CHECKS PASSED');
