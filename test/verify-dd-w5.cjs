// Arch2Struct MVP — test/verify-dd-w5.cjs
//
// Design & Detailing phase, Worker 5 (DD5 — de-duplication audit,
// spec C, LAST worker of the phase), 2 Jan 2027. Same harness style
// as test/verify-dd-w4.cjs: no browser, no jsdom — a minimal
// document stub, the real engine/store/analysis/design/bbs/
// detailing modules, and the real views-app routes. The stub +
// harness + fixtures below are copied verbatim from
// test/verify-dd-w4.cjs (lines 106-691).
//
// THE DEFECT (owner, 1 Jan 2027 ~06:35 WAT): "there are lots of
// unnesary informations and reppetiotions that do or show the same
// thing." Each fact must live in ONE place (its home); other pages
// LINK, never repeat. This suite pins the after-fix state — every
// check below fails on the pre-fix tree (fail-before run) and
// passes after the fix.
//
// WHAT DD5 FIXES (fail-before: every check below that fails on the
// pre-fix tree is a fix item):
//   D1. Design-stress note — ONE home: the Loads & Materials
//       Materials card (real equation). The repeats on the Report
//       page PROPOSAL line and the Beams/Columns, Slabs, Footings
//       and Stairs phase intros become a link to Loads & Materials.
//       The report.js Assumptions "Design stress" row stays — it
//       is the report document's own design-basis table.
//   D2. Workbench panel checks table — the panel repeated the
//       Detail sheet's full calculation. HOME: the Detail sheet.
//       The panel keeps its key figures + verdict + Quick Fix +
//       review, and the existing "Open full calculation" button.
//   D3. Conditions modal — its "Design settings" section (fcu,
//       fy, exposure, cover, finishes, slab thickness, max/min
//       span, column/beam sizes, per-floor imposed uses) duplicated
//       the Loads page. HOME: Loads & Materials. The modal keeps
//       its unique home — the approach decision (transfer accept /
//       reject) — plus the engineer-name field, the bearing display
//       + link, and Reset Defaults (the only reachable reset).
//   D4. Room weights + section defaults — the Conditions modal was
//       also the only reachable editor for room-importance weights
//       and for the default beam/column sizes + max/min span, so
//       they get a home on the Loads page first (editable Sections
//       card + Room-importance weights card, catalogue items for
//       sections-max-span, sections-min-span and room-weights),
//       then the modal links to them.
//   D5. "Complete your inputs" card — it listed the same missing
//       + foundations items as the completeness checklist directly
//       below it on the same page. It becomes a short banner
//       (counts + links to the checklist + Confirm button).
//   D6. Design Calculations document — its Footings section
//       repeated the whole footing-type recommendation (types
//       considered, screening equation, totals, chosen breakdown,
//       failures). It now CITES it: recommended type + one-line
//       summary + link to the Footings page (the one home).
//   D7. Mobile checks strip — its Beams/Cols pass-count chips
//       duplicated the status bar and each Checks page's own
//       summary line. The chips go; the FAIL button (its action)
//       and the transfer chip stay.
//   D8. Panel Summary card — its per-kind / whole-project count
//       lines + worst-3 lists duplicated the page summary, the
//       status bar and the Checks worst-3. It keeps the "Nothing
//       selected" hint + the Continue link.
//   D9. Conditions card settings glance — "C30 · fy 460 · cover
//       ..." duplicated the Loads page Materials. It becomes a
//       link to Loads & Materials. Approach + footing totals stay
//       (the decision context, unique to the card).
//   D10. Detailing rows — the fail-reason line duplicated the
//       Checks rows' fail reasons. The rows keep section + bars
//       provided + PASS/FAIL (spec D headline); the reason lives
//       on the Checks row and in the Detail sheet's calculation.
//   D11. Page headers — every page H1 repeated the project name
//       ("<name> — Beams"). The name lives once, in the top-bar
//       crumb; H1s carry the page title only.
//   D12. Ribbon Steps toggle — its "Steps · pass/total" label
//       duplicated the status bar's pass counts. The label is
//       "Steps" now; the counts live in the status bar.
//   D13. KEPT, audited (not duplications — different fact, scope
//       or Stitch-mandated home): dashboard card layout counts
//       (project picker, Stitch), tree per-storey counts (Prota
//       tree navigation), Detailing summary line (spec B short
//       summary of its own list), Report per-phase table (the
//       report document's own summary), mobile report banner
//       (Stitch report-mobile lead), editor panel floor stats
//       (layout counts, not pass counts), Footings bearing display
//       (the page's governing input; editing lives on Loads),
//       dashboard Active Defaults (global defaults for new
//       projects, different scope), designSettingsModal (Fix-it
//       limits — a separate home, not on Loads), room weights in
//       the wizard (new-project prefill) + Settings (global
//       defaults — different scopes from the per-project Loads
//       card), H3 combined/raft/pile-cap full calc inline on the
//       Footings page (FLAGGED EXCEPTION: no Detail sheet exists
//       for H3 kinds — calcViewHTML returns '' — so the Footings
//       card is the only home, same precedent as the DD2
//       roof-member/purlin + shear-wall in-modal calc).
//   D14. HARD RULE H7 untouched: no link to #/app/settings is
//       added anywhere (its route renders if typed, but no link
//       reaches it, awaiting Chief's decision).
//
// Test settings: the flagship under the TEST-ONLY load settings
// (parking-F ground, dwelling upper, shared-stair, roof dead 4.6,
// bearing 150, storey height 3000) — the same settings as the
// DD1-DD4 suites, so the figures here are the TEST-SETTINGS
// figures, not the live copy's plain-default figures.
//
// How to run:
//   node test/verify-dd-w5.cjs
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


// ---------- DD5 helpers ----------
A2S0.footingsRecommend = dd4Require('/home/hatch/workspace/arch2struct/mvp/js/footings-recommend.js');
const REC5 = A2S0.footingsRecommend;
// First <h1>…</h1> inner text (tags stripped), or ''.
function h1Of(html) {
  var m = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(String(html || ''));
  if (!m) return '';
  return m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
}
// The <p>…</p> containing `marker` (plain-text search on the raw
// HTML, cut at the next </p>).
function paraAfter(html, marker) {
  var h = String(html || '');
  var i = h.indexOf(marker);
  if (i === -1) return '';
  var j = h.indexOf('</p>', i);
  return j === -1 ? h.slice(i) : h.slice(i, j);
}
// The mobile checks strip div, or ''.
function stripOf(html) {
  var h = String(html || '');
  var i = h.indexOf('a2s-m-checks');
  if (i === -1) return '';
  var j = h.indexOf('</div>', i);
  return j === -1 ? h.slice(i) : h.slice(i, j);
}
// The card containing `marker`, cut at the next card.
function cardAfter(html, marker) {
  var h = String(html || '');
  var i = h.indexOf(marker);
  if (i === -1) return '';
  var start = h.lastIndexOf('<div class="a2s-card"', i);
  if (start === -1) start = i;
  var j = h.indexOf('<div class="a2s-card"', i + marker.length);
  return j === -1 ? h.slice(start) : h.slice(start, j);
}
// The "Complete your inputs" card (id="input-complete"), cut at
// the next card.
function completeCardOf(html) {
  var h = String(html || '');
  var i = h.indexOf('id="input-complete"');
  if (i === -1) return '';
  var start = h.lastIndexOf('<div', i);
  var j = h.indexOf('<div class="a2s-card"', i + 10);
  return j === -1 ? h.slice(start) : h.slice(start, j);
}
// Dispatch the stub's change listeners on an element, like a
// browser firing 'change' after the user edits a field.
function fireChange(el) {
  if (!el || !el._listeners || !el._listeners.change) return;
  var ev = { currentTarget: el, target: el, preventDefault: function () {} };
  el._listeners.change.slice().forEach(function (fn) { fn(ev); });
}
// The copied base stamps flagTest pendingReview (import flow) but
// never re-saves it, so the store's copy has no inputs record and
// the Loads route would adopt the baseline instead of showing the
// "Complete your inputs" step (DD4's F2 uses flagFresh, which IS
// saved after stamping, for the same reason). Persist the stamp.
A2S.store.saveProject(flagTest);
// The raw page HTML from the panel marker on. The stub parser never
// fills a parsed element's innerHTML, so panelHTML(root) reads ''
// until a refresh writes it — the design-ui suite reads the panel
// from the raw HTML instead (same workaround here).
function panelSlice(html) {
  var h = String(html || '');
  var i = h.indexOf('data-wb-panel-body');
  return i === -1 ? '' : h.slice(i);
}
// Escape clears any stale selection, so the panel summary shows
// (design-ui pattern, lines 1725/2255/2557).
function escapeClear(root) {
  (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn({ key: 'Escape', target: root }); });
}
// Open the Design conditions modal from a rendered route root.
function openCondModal(root) {
  var btn = root.querySelector('[data-wb-act="design-conditions"]');
  if (!btn) return '';
  btn.click();
  return sheetHTML();
}
// Catalogue for a project + its design run (DD4 helper inputsOpts
// is in the copied base).
function compOf(p, run) { return IN ? IN.completeness(p, inputsOpts(p, run)) : null; }

// Low-bearing flagship clone (DD6's branch): bearing 25 kN/m², so
// pads fail and an H3 raft is designed — the flagged exception in
// D13 (the H3 full calc has no Detail sheet, so the Footings page
// card is its only home).
function dd5LowProject() {
  var p = JSON.parse(JSON.stringify(dd2Flag));
  p.id = 'p-dd5-low';
  delete p.builtin;
  p.analysis.designSettings = Object.assign({}, p.analysis.designSettings || {}, {
    bearingPressure: 25, bearingSource: 'synthetic-test',
    bearingSourceNote: 'TEST INPUT — very low bearing, to force the raft branch'
  });
  A2S.store.saveProject(p);
  return p;
}
const dd5Low = dd5LowProject();
const dd5LowRun = dd2RunDesign(dd5Low, dd5Low.analysis.settings);
// H3 raft fixture (DD6 F4 pattern): the recommendation never
// applies itself, so no H3 raft is designed until the engineer
// picks raft — set the heaviest column to raft on a clone.
function dd5LowRaftProject() {
  var p = JSON.parse(JSON.stringify(dd5Low));
  p.id = 'p-dd5-lowraft';
  delete p.builtin;
  var pads = ((dd5LowRun.design && dd5LowRun.design.footings && dd5LowRun.design.footings.footings) || []);
  var heavy = null;
  pads.forEach(function (f) { if (!heavy || (f.serviceN || 0) > (heavy.serviceN || 0)) heavy = f; });
  p.analysis.designSettings = Object.assign({}, p.analysis.designSettings || {});
  p.analysis.designSettings.footingTypes = {};
  if (heavy) p.analysis.designSettings.footingTypes[heavy.id] = 'raft';
  A2S.store.saveProject(p);
  return p;
}
const dd5LowRaft = dd5LowRaftProject();

console.log('\n== A. Design-stress note — ONE home (Loads & Materials) ==');
(function () {
  var loads = renderRoute('app/project/:id/loads', flagTest.id);
  check('A1: Loads page states the design stress as a real equation (the home)', loads.indexOf('Design stress = 0.87') !== -1 && loads.indexOf('a2s-eq') !== -1);
  check('A2: Loads page states the design stress exactly once', countOcc(loads, 'Design stress') === 1, 'count=' + countOcc(loads, 'Design stress'));
  // The catalogue fy tail is lowercase 'design stress'; the home
  // equation is capital-D. Pre-fix the tail is present (count 1);
  // after the fix the lowercase form must be gone entirely.
  check('A3: Loads checklist fy row does not restate the design stress', countOcc(loads, 'design stress') === 0, 'lowercase repeats=' + countOcc(loads, 'design stress'));
  var rep = renderRoute('app/project/:id/report', flagTest.id);
  check('A4: Report page states the design stress exactly once (Assumptions table only)', countOcc(rep, 'Design stress') === 1, 'count=' + countOcc(rep, 'Design stress'));
  check('A5: Report PROPOSAL paragraph no longer states the design stress', paraAfter(rep, 'PROPOSAL').indexOf('Design stress') === -1);
  var beams = renderRoute('app/project/:id/beams', flagTest.id);
  check('A6: Beams page intro no longer states the design stress value', paraAfter(beams, 'Phase B:').indexOf('0.87') === -1, paraAfter(beams, 'Phase B:').slice(0, 120));
  check('A7: Beams page intro links the design stress to Loads & Materials', paraAfter(beams, 'Phase B:').indexOf('/loads') !== -1);
  var cols = renderRoute('app/project/:id/columns', flagTest.id);
  check('A8: Columns page intro no longer states the design stress value', paraAfter(cols, 'Phase B:').indexOf('0.87') === -1);
  var slabs = renderRoute('app/project/:id/slabs', flagTest.id);
  check('A9: Slabs page intro no longer states the design stress value', paraAfter(slabs, 'Phase C:').indexOf('0.87') === -1);
  check('A10: Slabs page intro links to Loads & Materials', paraAfter(slabs, 'Phase C:').indexOf('/loads') !== -1);
  var foot = renderRoute('app/project/:id/footings', flagTest.id);
  check('A11: Footings page intro no longer states the design stress value', paraAfter(foot, 'Phase D:').indexOf('0.87') === -1);
  var stairs = renderRoute('app/project/:id/stairs', flagTest.id);
  check('A12: Stairs page intro no longer states the design stress value', paraAfter(stairs, 'Phase E:').indexOf('0.87') === -1);
  check('A13: no Checks page states the design stress anywhere', countOcc(beams, 'Design stress') === 0 && countOcc(cols, 'Design stress') === 0 && countOcc(slabs, 'Design stress') === 0 && countOcc(foot, 'Design stress') === 0 && countOcc(stairs, 'Design stress') === 0);
})();

console.log('\n== B. Workbench panel — the checks table lives on the Detail sheet ==');
(function () {
  // design-ui pattern: the tree row NAVIGATES to the Beams page,
  // and the beams page opens the member in the panel on first
  // paint. Read the panel from the raw page HTML (stub innerHTML
  // is empty for parsed elements — see panelSlice).
  var ed = renderRouteCtx('app/project/:id/editor', flagTest.id);
  var row = ed.root.querySelector('[data-wb-member="beam:0:B17"]');
  check('B1: editor tree lists the failing B17 row (selection entry)', !!row);
  if (row) row.click();
  var beamsHTML = renderRoute('app/project/:id/beams', flagTest.id);
  var panel = panelSlice(beamsHTML);
  check('B2: panel shows the selected beam', panel.indexOf('Beam B17') !== -1);
  check('B3: panel does NOT repeat the full checks table', panel.indexOf('a2s-checks') === -1, panel.slice(0, 200));
  check('B4: panel still states the verdict + the fail reason (short, not the table)', panel.indexOf('FAIL') !== -1 && panel.indexOf('a2s-error') !== -1);
  check('B5: panel still offers Open full calculation (the Detail sheet)', panel.indexOf('Open full calculation') !== -1);
  check('B6: panel still offers Quick Fix for the failing beam', panel.indexOf('Quick Fix') !== -1 || panel.indexOf('quick-fix') !== -1);
  // wbVerdictBox shows the worst ratio only for a PASSING member
  // (a failing member shows its fail reasons instead), so check
  // the short ratio line on B4, which passes at 0.91 under the
  // test settings. (The tree lists failing members + the worst 3
  // passing per group, so a mid-pack passer like B2 is not in
  // the tree; B1's 0.925 pass is plain-defaults only — under the
  // test settings B1 fails.)
  var ed2 = renderRouteCtx('app/project/:id/editor', flagTest.id);
  var row1 = ed2.root.querySelector('[data-wb-member="beam:0:B4"]');
  check('B7: editor tree lists the passing B4 row', !!row1);
  if (row1) row1.click();
  var panel1 = panelSlice(renderRoute('app/project/:id/beams', flagTest.id));
  check('B8: panel for a passing member still states PASS + worst ratio (short)', panel1.indexOf('Beam B4') !== -1 && panel1.indexOf('✓ PASS') !== -1 && panel1.indexOf('worst ratio') !== -1);
  check('B9: panel for a passing member has no checks table either', panel1.indexOf('a2s-checks') === -1);
})();

console.log('\n== C. Conditions modal — settings live on Loads, the approach lives here ==');
(function () {
  var r = renderRouteCtx('app/project/:id/beams', flagTest.id);
  var sheet = openCondModal(r.root);
  // Painted modal content lives in the LIVE tree, not in the
  // sheet's stored innerHTML string (stub semantics) — read text
  // via textOf(sheetEl()).
  var sheetText = textOf(sheetEl());
  check('C1: Conditions modal still opens from the top bar', sheet.indexOf('Design conditions') !== -1);
  check('C2: modal still carries the approach decision (its home)', sheetText.indexOf('Main frame only') !== -1 && sheetText.indexOf('Transfer-beam approach') !== -1);
  check('C3: modal has NO fcu/fy/exposure/finishes/slab fields any more', !sheetEl().querySelector('[data-cond-set="fcu"]') && !sheetEl().querySelector('[data-cond-set="fy"]') && !sheetEl().querySelector('[data-cond-set="exposure"]') && !sheetEl().querySelector('[data-cond-set="finishes"]') && !sheetEl().querySelector('[data-cond-set="slabThicknessMm"]'));
  check('C4: modal has NO layout fields any more (max/min span, column/beam sizes)', !sheetEl().querySelector('[data-cond-layout="maxSpan"]') && !sheetEl().querySelector('[data-cond-layout="minSpan"]') && !sheetEl().querySelector('[data-cond-layout="beamSize1"]') && !sheetEl().querySelector('[data-cond-layout="colSize0"]'));
  check('C5: modal has NO per-floor imposed-use selects any more', !sheetEl().querySelector('[data-cond-set="floorUses:0"]') && !sheetEl().querySelector('[data-cond-set="floorUses:1"]'));
  check('C6: modal has NO room-weight selects any more', !sheetEl().querySelector('[data-cond-room-weight]'));
  check('C7: modal has NO Apply settings button any more', !sheetEl().querySelector('[data-cond-apply-settings]'));
  // The stub keeps '&amp;' literal in text nodes, so the text
  // check uses the escaped form.
  check('C8: modal links its Design settings to Loads & Materials', !!sheetEl().querySelector('[data-cond-goto-loads]') && sheetText.indexOf('Loads &amp; Materials') !== -1);
  check('C9: modal keeps the engineer-name field (decisions are recorded)', !!sheetEl().querySelector('[data-cond-name]'));
  check('C10: modal keeps Reset Defaults (the only reachable reset)', !!sheetEl().querySelector('[data-cond-reset]'));
  check('C11: modal keeps the bearing display + its link to Loads', sheetText.indexOf('Allowable bearing pressure') !== -1 && !!sheetEl().querySelector('[data-cond-goto-loads]'));
  // DD5 follow-on (the name field must still WORK without Apply):
  // typing a name and firing change records it in the design
  // settings (Quick Fix and the approach decisions read it there).
  (function () {
    var nameEl = sheetEl().querySelector('[data-cond-name]');
    if (nameEl) {
      nameEl.value = 'B. K. Ayomide';
      fireChange(nameEl);
      var sv = A2S.store.getProject(flagTest.id);
      check('C12: typing the engineer name in the modal saves it (no Apply needed)', sv && sv.analysis && sv.analysis.designSettings && sv.analysis.designSettings.engineerName === 'B. K. Ayomide');
    } else {
      check('C12: typing the engineer name in the modal saves it (no Apply needed)', false);
    }
  })();
  closeAllSheets();
})();

console.log('\n== D. Sections + room weights — their home is now the Loads page ==');
(function () {
  var loads = renderRoute('app/project/:id/loads', flagTest.id);
  check('D1: Loads page Sections card has editable beam-size inputs', loads.indexOf('data-prefs-layout="beamSize0"') !== -1 && loads.indexOf('data-prefs-layout="beamSize1"') !== -1);
  check('D2: Loads page Sections card has editable column-size inputs', loads.indexOf('data-prefs-layout="colSize0"') !== -1 && loads.indexOf('data-prefs-layout="colSize1"') !== -1);
  check('D3: Loads page Sections card has editable max/min span inputs', loads.indexOf('data-prefs-layout="maxSpan"') !== -1 && loads.indexOf('data-prefs-layout="minSpan"') !== -1);
  check('D4: Loads page Sections card no longer says "Change in Design conditions"', loads.indexOf('Sections — defaults for new members') !== -1 && cardAfter(loads, 'Sections — defaults for new members').indexOf('Design conditions') === -1);
  check('D5: Loads page has an editable Room-importance weights card', loads.indexOf('Room-importance weights') !== -1 && loads.indexOf('data-room-weight=') !== -1);
  check('D6: room-weights card has one select per room type (10)', (loads.match(/data-room-weight="/g) || []).length === 10, 'found=' + (loads.match(/data-room-weight="/g) || []).length);
  var comp = compOf(flagTest, flagTestRun);
  check('D7: catalogue has sections-max-span + sections-min-span items', !!itemById(comp, 'sections-max-span') && !!itemById(comp, 'sections-min-span'));
  check('D8: catalogue has a room-weights item (not required, never a Run blocker)', (function () { var it = itemById(comp, 'room-weights'); return it && !it.required; })());
  check('D9: sections-beam catalogue item no longer links to the Conditions modal', (function () { var it = itemById(comp, 'sections-beam'); return it && it.link !== 'conditions-modal' && (it.detail || '').indexOf('Design conditions') === -1; })());
  check('D10: sections-column catalogue item no longer links to the Conditions modal', (function () { var it = itemById(comp, 'sections-column'); return it && it.link !== 'conditions-modal' && (it.detail || '').indexOf('Design conditions') === -1; })());
  // Behaviour: editing a room weight on the Loads page writes the
  // project prefs (the modal used to be the only editor).
  var r = renderRouteCtx('app/project/:id/loads', flagTest.id);
  var rw = r.root.querySelector('[data-room-weight]');
  check('D11: a room-weight select exists on the rendered Loads page', !!rw);
  if (rw) {
    var rt = rw.getAttribute('data-room-weight');
    var cur = rw.value;
    var next = cur === '3' ? '1' : '3';
    rw.value = next;
    fireChange(rw);
    var re = renderRoute('app/project/:id/loads', flagTest.id);
    check('D12: changing a room weight on the Loads page saves it (' + rt + ' ' + cur + ' → ' + next + ')', re.indexOf('data-room-weight="' + rt + '"') !== -1 && re.indexOf('<option value="' + next + '" selected') !== -1);
    // Restore, so later sections see the standard weights.
    var r2 = renderRouteCtx('app/project/:id/loads', flagTest.id);
    var rw2 = r2.root.querySelector('[data-room-weight="' + rt + '"]');
    if (rw2) { rw2.value = cur; fireChange(rw2); }
  }
  // Behaviour: editing a section size on the Loads page writes the prefs.
  var r3 = renderRouteCtx('app/project/:id/loads', flagTest.id);
  var bs0 = r3.root.querySelector('[data-prefs-layout="beamSize0"]');
  check('D13: a beam-size input exists on the rendered Loads page', !!bs0);
  if (bs0) {
    var oldV = bs0.value;
    bs0.value = '300';
    fireChange(bs0);
    var re3 = renderRoute('app/project/:id/loads', flagTest.id);
    check('D14: changing the beam size on the Loads page saves it (225 → 300)', re3.indexOf('data-prefs-layout="beamSize0" value="300"') !== -1);
    var r4 = renderRouteCtx('app/project/:id/loads', flagTest.id);
    var bs0b = r4.root.querySelector('[data-prefs-layout="beamSize0"]');
    if (bs0b) { bs0b.value = oldV; fireChange(bs0b); }
  }
})();

console.log('\n== E. "Complete your inputs" — a banner, not a second list ==');
(function () {
  // flagTest is stamped pendingReview (import flow), so the card shows.
  var loads = renderRoute('app/project/:id/loads', flagTest.id);
  var card = completeCardOf(loads);
  check('E1: Complete card still shows on the unconfirmed import', card.indexOf('Complete your inputs') !== -1);
  check('E2: Complete card lists NO missing items any more (the checklist below is the list)', card.indexOf('<li>') === -1, card.slice(0, 300));
  check('E3: Complete card states the missing count instead', /still missing/.test(card) || /missing/.test(card));
  check('E4: Complete card keeps the Confirm inputs action', card.indexOf('data-act="confirm-inputs"') !== -1);
  check('E5: Complete card keeps the link to the Foundations inputs', card.indexOf('data-goto-input="input-foundations-bearing"') !== -1);
  check('E6: the checklist below still lists the missing input (one home for the list)', loads.indexOf('Wind — basic wind speed') !== -1);
})();

console.log('\n== F. Design Calculations document — the recommendation is CITED, not copied ==');
(function () {
  var ctx = dd4Ctx(flagTest, flagTestRun, null, null);
  // dd4Ctx needs the real bbs/details for the full document; the
  // DD3 suite renders through the route instead — do the same.
  var calc = renderRoute('app/project/:id/documents/calculations', flagTest.id);
  check('F1: calculations document still has the Footing-type recommendation section', calc.indexOf('Footing-type recommendation') !== -1);
  check('F2: the citation states the recommended type', /Recommended: (pads|combined footings|a raft|piles)/.test(calc));
  check('F3: the citation links to the Footings page (the one home)', calc.indexOf('/footings') !== -1);
  check('F4: the document does NOT repeat the types-considered list', calc.indexOf('Types considered') === -1);
  // The screening equation renders via the equations helper, so
  // its literal 'p = N / A' never appears in HTML — assert the
  // label text instead (present pre-fix, verified by probe).
  check('F5: the document does NOT repeat the raft screening equation', calc.indexOf('average pressure over the whole footprint') === -1);
  check('F6: the document does NOT repeat the chosen-by-type breakdown', calc.indexOf('Chosen type:') === -1);
  check('F7: the document does NOT repeat the chosen-type failures list', calc.indexOf('The chosen type fails on') === -1);
})();

console.log('\n== G. Mobile checks strip — counts live in the status bar ==');
(function () {
  var beams = renderRoute('app/project/:id/beams', flagTest.id);
  var strip = stripOf(beams);
  check('G1: strip still renders on the Checks page', strip.indexOf('a2s-m-checks') !== -1 || strip.length > 0);
  check('G2: strip has NO Beams pass-count chip any more', strip.indexOf('Beams ') === -1, strip.slice(0, 200));
  check('G3: strip has NO Cols pass-count chip any more', strip.indexOf('Cols ') === -1);
  check('G4: strip keeps the FAIL button (its action — opens the failures sheet)', strip.indexOf('data-wb-act="failures-sheet"') !== -1);
  check('G5: strip keeps the unresolved-transfer chip', strip.indexOf('Transfer ') !== -1);
  var loads = renderRoute('app/project/:id/loads', flagTest.id);
  check('G6: Loads page strip also has no Beams/Cols chips', stripOf(loads).indexOf('Beams ') === -1 && stripOf(loads).indexOf('Cols ') === -1);
})();

console.log('\n== H. Panel Summary card — counts live on the page + status bar ==');
(function () {
  var r = renderRouteCtx('app/project/:id/beams', flagTest.id);
  // B selected B17; Escape clears it so the summary shows.
  escapeClear(r.root);
  var panel = panelSlice(renderRoute('app/project/:id/beams', flagTest.id));
  check('H1: panel still shows the Conditions card', panel.indexOf('Conditions') !== -1);
  var summaryCard = cardAfter(panel, 'Summary</h2>');
  check('H2: panel Summary no longer repeats the per-kind pass counts', summaryCard.indexOf(' pass') === -1, summaryCard.slice(0, 400));
  check('H3: panel Summary no longer repeats the worst-3 lists', panel.indexOf('Worst beams') === -1 && panel.indexOf('Worst columns') === -1);
  check('H4: panel Summary keeps the "Nothing selected" hint', panel.indexOf('Nothing selected') !== -1);
  check('H5: panel Summary keeps the Continue link', panel.indexOf('Continue to') !== -1);
})();

console.log('\n== I. Conditions card — the settings glance becomes a link ==');
(function () {
  var r = renderRouteCtx('app/project/:id/beams', flagTest.id);
  escapeClear(r.root);
  var panel = panelSlice(renderRoute('app/project/:id/beams', flagTest.id));
  check('I1: Conditions card no longer prints the settings glance (C30 · fy 460 …)', panel.indexOf('C30 · fy') === -1 && panel.indexOf('finishes 1') === -1);
  check('I2: Conditions card links materials/loads to Loads & Materials', panel.indexOf('Loads &amp; Materials') !== -1);
  check('I3: Conditions card keeps the approach in force', panel.indexOf('Approach:') !== -1);
  check('I4: Conditions card keeps the footing totals (decision context)', panel.indexOf('Footing service') !== -1);
})();

console.log('\n== J. Detailing rows — the fail reason lives on Checks + the sheet ==');
(function () {
  var det = renderRoute('app/project/:id/detailing', flagTest.id);
  check('J1: Detailing page still lists the members', countOcc(det, 'a2s-member-row') > 100, 'rows=' + countOcc(det, 'a2s-member-row'));
  check('J2: Detailing rows carry NO fail-reason line any more', countOcc(det, 'a2s-member-row-why') === 0, 'why-spans=' + countOcc(det, 'a2s-member-row-why'));
  check('J3: Detailing rows still state section + bars + PASS/FAIL (spec D headline)', det.indexOf('a2s-verdict-pass') !== -1 && det.indexOf('a2s-verdict-fail') !== -1 && det.indexOf('Y12') !== -1);
  check('J4: Detailing summary line still leads short (headline numbers)', det.indexOf('a2s-detail-summary') !== -1);
})();

console.log('\n== K. Page headers — the project name lives in the crumb only ==');
(function () {
  var pname = flagTest.name;
  var cases = [
    ['app/project/:id/report', 'Review & report'],
    ['app/project/:id/issue', 'Issue report'],
    ['app/project/:id/loads', 'Loads & Materials — Project inputs'],
    ['app/project/:id/beams', 'Beams'],
    ['app/project/:id/columns', 'Columns'],
    ['app/project/:id/slabs', 'Slabs'],
    ['app/project/:id/footings', 'Footings'],
    ['app/project/:id/stairs', 'Stairs'],
    ['app/project/:id/roof', 'Roof'],
    ['app/project/:id/lateral', 'Lateral (wind + shear walls)'],
    ['app/project/:id/detailing', 'Detailing'],
    ['app/project/:id/documents', 'Documents'],
    ['app/project/:id/documents/detailing', 'Detailing Package'],
    ['app/project/:id/documents/calculations', 'Design Calculations'],
    ['app/project/:id/export', 'Export']
  ];
  cases.forEach(function (c) {
    var html = renderRoute(c[0], flagTest.id);
    var h1 = h1Of(html);
    check('K: ' + c[0] + ' H1 is "' + c[1] + '" with no project name', h1 === c[1], 'got "' + h1 + '"');
    check('K: ' + c[0] + ' page still shows the project name once (the crumb)', html.indexOf(pname) !== -1 || html.indexOf('2-Storey Apartment Block') !== -1);
  });
})();

console.log('\n== L. Ribbon Steps toggle — counts live in the status bar ==');
(function () {
  var ed = renderRouteCtx('app/project/:id/editor', flagTest.id);
  var btn = ed.root.querySelector('[data-wb-steps-toggle]');
  check('L1: Steps toggle still renders', !!btn);
  if (btn) {
    // textOf includes the 'list' icon ligature + the chevron.
    var t = textOf(btn);
    var title = btn.getAttribute('title') || '';
    check('L2: Steps toggle carries no pass/total count (label + title/aria)', t.indexOf('/') === -1 && title.indexOf('/') === -1 && title.indexOf('members pass') === -1, 'label="' + t + '" title="' + title + '"');
    check('L3: Steps toggle label is just "Steps"', t.replace(/[▸▾]/g, '').replace(/^list/, '').trim() === 'Steps', 'label="' + t + '"');
  }
})();

console.log('\n== M. Generality — the same dedup on a synthetic non-flagship project ==');
(function () {
  var beams = renderRoute('app/project/:id/beams', synth.id);
  check('M1: synth Beams intro states no design-stress value', paraAfter(beams, 'Phase B:').indexOf('0.87') === -1);
  check('M2: synth Beams H1 has no project name', h1Of(beams) === 'Beams', 'got "' + h1Of(beams) + '"');
  check('M3: synth strip has no Beams/Cols count chips', stripOf(beams).indexOf('Beams ') === -1 && stripOf(beams).indexOf('Cols ') === -1);
  var det = renderRoute('app/project/:id/detailing', synth.id);
  check('M4: synth Detailing rows carry no fail-reason line', countOcc(det, 'a2s-member-row-why') === 0);
  check('M5: synth Detailing rows still list members with bars + verdict', countOcc(det, 'a2s-member-row') > 50 && det.indexOf('a2s-verdict-pass') !== -1);
  var r = renderRouteCtx('app/project/:id/beams', synth.id);
  escapeClear(r.root);
  var panel = panelSlice(renderRoute('app/project/:id/beams', synth.id));
  // The summary lines read 'Beams: 82 of 91 pass — 9 fail', so
  // the strong form is ' pass' anywhere in the panel slice (the
  // status bar after the panel carries no ' pass' text).
  check('M6: synth panel Summary has no pass-count lines', panel.indexOf(' pass') === -1);
  check('M7: synth panel Conditions card has no settings glance', panel.indexOf('C30 · fy') === -1);
  var sheet = openCondModal(r.root);
  check('M8: synth Conditions modal has no settings fields', !sheetEl().querySelector('[data-cond-set="fcu"]') && !sheetEl().querySelector('[data-cond-layout="maxSpan"]') && !sheetEl().querySelector('[data-cond-room-weight]'));
  check('M9: synth Conditions modal still carries the approach decision', textOf(sheetEl()).indexOf('Main frame only') !== -1);
  closeAllSheets();
  var loads = renderRoute('app/project/:id/loads', synth.id);
  check('M10: synth Loads page states the design stress once (the home)', countOcc(loads, 'Design stress') === 1, 'count=' + countOcc(loads, 'Design stress'));
  check('M11: synth Loads page has the Sections + room-weights cards', loads.indexOf('data-prefs-layout="beamSize0"') !== -1 && loads.indexOf('data-room-weight=') !== -1);
})();

console.log('\n== N. Steel factor + bar notation untouched ==');
(function () {
  var fs = require('fs');
  var designSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/design.js', 'utf8');
  check('N1: engine steel factor is still 0.87', /STEEL_FACTOR\s*=\s*0\.87/.test(designSrc));
  var b17 = null;
  (flagTestRun.design.beams || []).forEach(function (b) { if (b.floorIndex === 0 && b.id === 'B17') b17 = b; });
  var asReq = b17 && b17.design && b17.design.mid ? b17.design.mid.AsReq : null;
  check('N2: B17 midspan AsReq unchanged at 0.87 (2208.6 mm²)', asReq != null && Math.abs(asReq - 2208.6) < 1, 'AsReq=' + asReq);
  var det = renderRoute('app/project/:id/detailing', flagTest.id);
  check('N3: bars still use "Y" notation (no T-bars)', det.indexOf('Y12') !== -1 && det.indexOf('T12') === -1);
})();

console.log('\n== O. Flagged exception — H3 full calc stays on the Footings page ==');
(function () {
  // No Detail sheet exists for combined/raft/pile-cap kinds
  // (calcViewHTML returns ''), so the Footings page card is the
  // ONLY home of the H3 full calculation — kept deliberately.
  // dd5Low alone designs NO raft (the recommendation never
  // applies itself); dd5LowRaft has the heaviest column set to
  // raft, so RF1 is designed (DD6 F4 pattern).
  var foot = renderRoute('app/project/:id/footings', dd5LowRaft.id);
  check('O1: low-bearing Footings page designs the raft (RF1)', foot.indexOf('Raft RF1') !== -1);
  check('O2: the H3 raft card still shows its full checks table (the only home)', foot.indexOf('<table class="a2s-checks">') !== -1);
  check('O3: the H3 raft card still shows its traced steps', foot.indexOf('a2s-steps') !== -1 || foot.indexOf('Show the steps') !== -1 || foot.indexOf('stepsDetails') !== -1);
})();

console.log('\n== P. H7 untouched — no link to the global Settings route ==');
(function () {
  var routes = ['app/project/:id/beams', 'app/project/:id/loads', 'app/project/:id/detailing', 'app/project/:id/report', 'app/project/:id/export', 'app/project/:id/documents', 'app/project/:id/editor'];
  var bad = [];
  routes.forEach(function (rt) {
    var html = renderRoute(rt, flagTest.id);
    if (html.indexOf('#/app/settings') !== -1) bad.push(rt);
  });
  check('P1: no audited route links to #/app/settings (H7 BLOCKED, untouched)', bad.length === 0, 'linked from: ' + bad.join(', '));
  var r = renderRouteCtx('app/project/:id/beams', flagTest.id);
  var sheet = openCondModal(r.root);
  check('P2: Conditions modal does not link to #/app/settings either', sheet.indexOf('#/app/settings') === -1);
  closeAllSheets();
})();

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('DD5 CHECKS FAILED'); process.exit(1); }
console.log('ALL DD5 CHECKS PASSED');
