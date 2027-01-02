// Arch2Struct MVP — test/verify-dd-w1.cjs
//
// Design & Detailing phase, Worker 1 (DD1 — Detailing views, spec D + F),
// 2 Jan 2027. Same harness style as test/verify-design-ui.cjs: no browser,
// no jsdom — a minimal document stub, the real engine/store/analysis/
// design/bbs/detailing modules, and the real views-app routes.
//
// THE DEFECT (owner, 1 Jan 2027 ~06:35 WAT): he cannot find the page
// that shows how the members were detailed — no whole-slab detailing,
// no sectional slab detailing, no beam/column/footing detailing, bars
// provided not stated and not shown on a detailing diagram. Owner
// scope clarification (2 Jan ~07:42 WAT): everything a full structure
// design and detailing needs, just like ProtaStructure.
//
// WHAT DD1 BUILDS (fail-before: every check below that fails on the
// pre-fix tree is a fix item):
//   A. Detailing page, plain-short rework (spec B + D): short plain
//      summary first (headline numbers only); the long explanation
//      behind an explicit tap; then a SUMMARY LIST first — every
//      member, one row: name, section, bars provided, PASS/FAIL.
//      The BBS stays as the summary table. No information lost.
//   B. js/detailing.js — the missing diagrams, all from the real
//      design run, never invented: beam cross-section (with the
//      elevation), slab sectional cut (with the whole-slab plan),
//      footing plan + section, stair waist section (with landings).
//      Every diagram states the BARS PROVIDED and shows them drawn.
//   C. Pop-up "Full detail" opens THAT member's detail on the
//      Detailing stage, that member open — not the generic panel.
//   D. Flagged gaps, never invented: no pedestal design, no hook
//      data, no wall member design in the engine — the sheets and
//      the page SAY SO.
//   E. No invented values: diagram bars match the BBS lines for the
//      same member; failed members keep the FAILED banner.
//   F. 390px + desktop: sheets are SVG (max-width 100%), the
//      summary rows wrap; CSS pins + a headless-Chromium probe
//      (see the build log) cover the widths.
//   G. Generality (owner, 2 Jan ~08:28 WAT — "building for general
//      not just this particular flagship example"): a synthetic
//      non-flagship project (2 storeys, different id/name/bearing)
//      gets the same summary list, sheets and totals from ITS run —
//      no flagship id, name, count or figure leaks into its page.
//
// Test settings: the flagship under the TEST-ONLY load settings
// (parking-F ground, dwelling upper, shared-stair, roof dead 4.6,
// bearing 150, storey height 3000) — the same settings as
// verify-detailing.mjs / verify-design-ui.cjs, so the figures here
// (BBS 11,494.59 kg, 231 members) are the TEST-SETTINGS figures,
// not the live copy's plain-default figures (see the Q2
// reconciliation, issues.md). The checks assert structure and
// agreement between the diagrams and the BBS under the same run —
// never a live-copy figure.
//
// How to run:
//   node test/verify-dd-w1.cjs
// (run from ~/workspace/arch2struct/mvp — paths below are absolute,
// so it also works from anywhere.)

// verify-slabs.mjs (slabs engine level).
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

// ---------- DD1 checks below (Design & Detailing Worker 1) ----------

/* ---------- DD1 test data: flagship + footing/stair inputs ---------- */
// The design-ui flagship (p-flag) has NO bearing pressure / storey
// height, so its footings and stairs are blocked and its BBS has no
// footing/stair members. DD1's sheets need them, so this project
// carries the same TEST-ONLY inputs as verify-detailing.mjs
// (bearing 150, storey height 3000 — explicit test values, not site
// defaults). Figures below are the TEST-SETTINGS figures, not the
// live copy's plain-default figures (Q2 reconciliation, issues.md).
const dd1Flag = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
dd1Flag.id = 'p-dd1';
delete dd1Flag.builtin;
const dd1St = A2S.analysis.defaultSettings(3);
dd1St.floorUses = ['parking-F', 'dwelling', 'dwelling'];
dd1St.stairUse = 'shared-stair';
dd1St.roof = { deadBuildUp: 4.6, access: false };
dd1Flag.analysis = {
  settings: dd1St,
  designSettings: {
    bearingPressure: 150, bearingSource: 'soil-report',
    bearingSourceNote: 'TEST INPUT — explicit test value, not a site default',
    storeyHeightMm: 3000
  }
};
A2S.store.saveProject(dd1Flag);
const va = require('/home/hatch/workspace/arch2struct/mvp/js/views-app.js');

// Pure-engine run (same shape as verify-detailing.mjs).
function dd1RunDesign(project, settings) {
  const prefs = A2S.data.defaultPrefs();
  // checkContinuity returns NEW layouts with globally consistent
  // ids (floor-1 columns C27..C52) and does NOT mutate its input —
  // the route's computeLayouts uses the returned value, so this
  // run must too, or the pure BBS and the route's BBS disagree
  // on member ids (found 2 Jan 2027: pure C1..C26 vs route C27..).
  let lays = project.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
  lays = A2S.engine.checkContinuity(lays) || lays;
  const loads = A2S.analysis.computeLoads(project, lays, settings, prefs);
  const res = A2S.design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
function dd1BbsContext(run) {
  return {
    storeyHeightMm: run.layouts.map(function (l) {
      const h = (typeof l.height === 'number' && isFinite(l.height)) ? l.height : A2S.analysis.STANDARDS.storeyHeight;
      return h * 1000;
    }),
    fcu: run.design.settings.fcu, fy: run.design.settings.fy, coverMm: run.design.coverMm
  };
}
function dd1FindMember(B, kind, id, floorIndex) {
  return B.members.find(function (m) { return m.kind === kind && m.id === id && m.floorIndex === floorIndex; }) || null;
}
// Same estimator as verify-detailing.mjs / js/detailing.js.
function svgFitsViewBox(svg) {
  const vb = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  if (!vb) return ['no viewBox'];
  const W = +vb[1], H = +vb[2];
  const bad = [];
  const re = /<text([^>]*)>([^<]*)<\/text>/g;
  let m;
  while ((m = re.exec(svg))) {
    const attrs = m[1], s = m[2];
    const x = +((attrs.match(/ x="([\d.]+)"/) || [])[1] || 0);
    const y = +((attrs.match(/ y="([\d.]+)"/) || [])[1] || 0);
    const size = +((attrs.match(/font-size="([\d.]+)"/) || [])[1] || 10);
    const bold = /font-weight="bold"/.test(attrs);
    const anchor = ((attrs.match(/text-anchor="(\w+)"/) || [])[1] || 'start');
    const w = s.length * (bold ? 0.65 : 0.6) * size;
    const x0 = anchor === 'middle' ? x - w / 2 : (anchor === 'end' ? x - w : x);
    const x1 = x0 + w;
    if (x0 < -0.5 || x1 > W + 0.5 || y < 0 || y > H + 0.5) bad.push('text "' + s.slice(0, 30) + '" [' + Math.round(x0) + '..' + Math.round(x1) + '] vs 0..' + W);
  }
  const reR = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g;
  while ((m = reR.exec(svg))) {
    const x = +m[1], y = +m[2], w = +m[3], h = +m[4];
    if (x < -0.5 || x + w > W + 0.5 || y < -0.5 || y + h > H + 0.5) bad.push('rect [' + Math.round(x) + '..' + Math.round(x + w) + ', ' + Math.round(y) + '..' + Math.round(y + h) + '] vs 0..' + W + ' x 0..' + H);
  }
  return bad;
}
function sheetSvgs(d) {
  const out = [d.svg];
  if (d.extra && d.extra.svg) out.push(d.extra.svg);
  return out;
}
function allSheetText(d) {
  return sheetSvgs(d).join('\n');
}

const dd1Run = dd1RunDesign(dd1Flag, dd1St);
const dd1BBS = A2S.bbs.buildBBS(dd1Run.design, dd1BbsContext(dd1Run));
const dd1Details = A2S.detailing.buildDetails(dd1BBS, dd1Run.design);
const dd1PassCount = dd1BBS.members.filter(function (m) { return m.pass; }).length;
const dd1FailCount = dd1BBS.members.length - dd1PassCount;

console.log('\n== A. detailing.js — the missing diagrams (pure) ==');
{
  const kinds = {};
  dd1Details.forEach(function (d) { kinds[d.kind] = (kinds[d.kind] || 0) + 1; });
  eq('A1: 212 detail sheets (91 beams + 74 columns + 19 slabs + 22 footings + 6 stairs)', dd1Details.length, 212);
  eq('A1a: 91 beam sheets', kinds.beam || 0, 91);
  eq('A1b: 74 column sheets', kinds.column || 0, 74);
  eq('A1c: 19 slab sheets', kinds.slab || 0, 19);
  eq('A1d: 22 footing sheets', kinds.footing || 0, 22);
  eq('A1e: 6 stair sheets', kinds.stair || 0, 6);
  const seen = {};
  let dup = 0, noMember = 0;
  dd1Details.forEach(function (d) {
    const k = d.kind + ':' + d.id + ':' + d.floorIndex;
    if (seen[k]) dup++;
    seen[k] = 1;
    if (!dd1FindMember(dd1BBS, d.kind, d.id, d.floorIndex)) noMember++;
  });
  eq('A1f: no duplicate sheet for one member', dup, 0);
  eq('A1g: every sheet has a BBS member', noMember, 0);
  const drawable = dd1BBS.members.filter(function (m) {
    return m.kind === 'beam' || m.kind === 'column' || m.kind === 'slab' || m.kind === 'footing' || m.kind === 'stair';
  });
  let missing = 0;
  drawable.forEach(function (m) {
    if (!seen[m.kind + ':' + m.id + ':' + m.floorIndex]) missing++;
  });
  eq('A1h: every drawable BBS member has a sheet (212 drawable)', missing, 0);
  check('A1i: no-geometry transfer beams still have no sheet (nothing to draw)',
    !dd1Details.some(function (d) { return d.kind === 'transfer-beam'; }));
}
{
  // Beam: elevation + cross-section, both from the same BBS lines.
  const beamSheet = dd1Details.find(function (d) { return d.kind === 'beam' && d.pass; });
  const beamMember = dd1FindMember(dd1BBS, 'beam', beamSheet.id, beamSheet.floorIndex);
  check('A2: a passing beam sheet exists', !!beamSheet && !!beamMember);
  check('A2a: beam sheet keeps its longitudinal elevation (bottom bar mark drawn)',
    beamSheet.svg.indexOf(beamMember.lines.find(function (l) { return l.role === 'bottom'; }).mark) !== -1);
  check('A2b: beam sheet has a cross-section as well as the elevation',
    !!beamSheet.extra && beamSheet.extra.svg.indexOf('<svg') === 0, JSON.stringify(beamSheet.extra && beamSheet.extra.label));
  const bottom = beamMember.lines.find(function (l) { return l.role === 'bottom'; });
  const links = beamMember.lines.find(function (l) { return l.role === 'links'; });
  const beamX = (beamSheet.extra && beamSheet.extra.svg) || '';
  check('A2c: cross-section draws the bottom bars (' + bottom.count + bottom.sizeLabel + ')',
    beamX.indexOf(bottom.count + bottom.sizeLabel) !== -1);
  check('A2d: cross-section draws the links (' + links.sizeLabel + ') and their spacing',
    beamX.indexOf(links.sizeLabel) !== -1 && beamX.indexOf('c/c') !== -1);
  check('A2e: cross-section shows the section dimensions and the cover',
    beamX.indexOf('×') !== -1 && beamX.toLowerCase().indexOf('cover') !== -1);
  check('A2f: cross-section says it is not to scale',
    beamX.indexOf('not to scale') !== -1);
}
{
  // Slab: whole-slab plan + sectional cut.
  const slabMember = dd1BBS.members.find(function (m) {
    return m.kind === 'slab' && m.lines.some(function (l) { return l.roleLabel.indexOf('Top') === 0; });
  });
  const slabSheet = dd1Details.find(function (d) { return d.kind === 'slab' && d.id === slabMember.id && d.floorIndex === slabMember.floorIndex; });
  check('A3: a slab with top steel has a sheet', !!slabSheet);
  check('A3a: slab sheet keeps its whole-slab plan (bar layout, lx/ly)',
    slabSheet.svg.indexOf('parallel to lx') !== -1 && slabSheet.svg.indexOf('lx =') !== -1);
  check('A3b: slab sheet has a sectional cut as well as the plan',
    !!slabSheet.extra && slabSheet.extra.svg.indexOf('<svg') === 0, JSON.stringify(slabSheet.extra && slabSheet.extra.label));
  const xb = slabMember.lines.find(function (l) { return l.role === 'X'; });
  const slabX = (slabSheet.extra && slabSheet.extra.svg) || '';
  check('A3c: sectional cut draws the bottom bars (' + xb.count + xb.sizeLabel + ')',
    slabX.indexOf(xb.count + xb.sizeLabel) !== -1);
  check('A3d: sectional cut shows top AND bottom bars and the cover',
    slabX.toLowerCase().indexOf('top') !== -1 && slabX.toLowerCase().indexOf('bottom') !== -1 &&
    slabX.toLowerCase().indexOf('cover') !== -1);
  check('A3e: sectional cut shows the slab thickness (h = … mm)',
    slabX.indexOf('h =') !== -1);
}
{
  // Footing: plan + section, bars both ways, depth, cover.
  const footSheet = dd1Details.find(function (d) { return d.kind === 'footing'; });
  check('A4: a footing sheet exists', !!footSheet);
  if (!footSheet) { console.log('  (skipping A4a–A4f: no footing sheet to inspect)'); } else {
  const footMember = dd1FindMember(dd1BBS, 'footing', footSheet.id, footSheet.floorIndex);
  const fx = footMember.lines.find(function (l) { return l.role === 'bottom-x'; });
  const fy2 = footMember.lines.find(function (l) { return l.role === 'bottom-y'; });
  check('A4a: footing sheet draws the plan (bar layout both ways)',
    footSheet.svg.indexOf(fx.mark) !== -1 && footSheet.svg.indexOf(fy2.mark) !== -1 &&
    footSheet.svg.indexOf('PLAN') !== -1);
  check('A4b: footing plan states the bars both ways (' + fx.count + fx.sizeLabel + ' / ' + fy2.count + fy2.sizeLabel + ')',
    footSheet.svg.indexOf(fx.count + fx.sizeLabel) !== -1 && footSheet.svg.indexOf(fy2.count + fy2.sizeLabel) !== -1);
  check('A4c: footing sheet draws the section (depth, cover)',
    footSheet.svg.indexOf('SECTION') !== -1 && footSheet.svg.toLowerCase().indexOf('cover') !== -1);
  check('A4d: footing section shows the pad depth (h = … mm)',
    footSheet.svg.indexOf('h =') !== -1);
  check('A4e: footing sheet flags the pedestal gap (no pedestal design in the engine)',
    footSheet.notes.join(' ').toLowerCase().indexOf('pedestal') !== -1, footSheet.notes.join(' | '));
  check('A4f: footing sheet flags the hooks gap (no hook data in the engine)',
    footSheet.notes.join(' ').toLowerCase().indexOf('hook') !== -1, footSheet.notes.join(' | '));
  }
}
{
  // Stair: waist section with going/riser, waist, landings.
  const stairSheet = dd1Details.find(function (d) { return d.kind === 'stair'; });
  check('A5: a stair sheet exists', !!stairSheet);
  if (!stairSheet) { console.log('  (skipping A5a–A5e: no stair sheet to inspect)'); } else {
  const stairMember = dd1FindMember(dd1BBS, 'stair', stairSheet.id, stairSheet.floorIndex);
  const main = stairMember.lines.find(function (l) { return l.role === 'main'; });
  const dist = stairMember.lines.find(function (l) { return l.role === 'distribution'; });
  check('A5a: stair sheet draws the waist section (going/riser shown)',
    stairSheet.svg.indexOf('going') !== -1 && stairSheet.svg.indexOf('riser') !== -1);
  check('A5b: stair sheet shows the waist thickness (waist … mm)',
    stairSheet.svg.indexOf('waist') !== -1);
  check('A5c: stair sheet states the main bars (' + main.count + main.sizeLabel + ')',
    stairSheet.svg.indexOf(main.count + main.sizeLabel) !== -1);
  check('A5d: stair sheet states the distribution bars (' + dist.count + dist.sizeLabel + ')',
    stairSheet.svg.indexOf(dist.count + dist.sizeLabel) !== -1);
  check('A5e: stair sheet shows the landing where the engine has one (land 1500 mm)',
    stairSheet.svg.indexOf('landing') !== -1);
  }
}
{
  // FAILED members keep the banner on every new sheet type; no PASS.
  const badF = [];
  dd1Details.filter(function (d) { return !d.pass; }).forEach(function (d) {
    const t = allSheetText(d);
    if (t.indexOf('FAILED') === -1) badF.push(d.id + ': no FAILED banner');
    if (t.indexOf('>PASS<') !== -1 || t.indexOf('PASS —') !== -1) badF.push(d.id + ': PASS verdict on a failed sheet');
    if (!d.failReasons.length) badF.push(d.id + ': failed with no reason');
  });
  check('A6: every failed sheet (beam/column/slab/footing/stair) carries the FAILED banner + reason, never PASS' +
    (badF.length ? ' — ' + badF.slice(0, 3).join('; ') : ''), badF.length === 0);
}
{
  // No invented values: every BBS mark of a sheeted member is drawn
  // on its sheet(s), and no sheet carries NaN/undefined.
  const bad = [];
  dd1Details.forEach(function (d) {
    const member = dd1FindMember(dd1BBS, d.kind, d.id, d.floorIndex);
    const t = allSheetText(d);
    member.lines.forEach(function (l) {
      if (t.indexOf(l.mark) === -1) bad.push(d.id + ': BBS mark ' + l.mark + ' not drawn');
    });
    if (t.indexOf('NaN') !== -1) bad.push(d.id + ': NaN in SVG');
    if (t.indexOf('undefined') !== -1) bad.push(d.id + ': undefined in SVG');
  });
  check('A7: diagram bars match the BBS lines for the same member (every mark drawn, no NaN/undefined)' +
    (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''), bad.length === 0);
  const badFit = [];
  dd1Details.forEach(function (d) {
    sheetSvgs(d).forEach(function (svg) {
      svgFitsViewBox(svg).forEach(function (v) { badFit.push(d.id + ': ' + v); });
    });
  });
  check('A8: every sheet (elevation + cross-section/section) fits its viewBox' +
    (badFit.length ? ' — ' + badFit.slice(0, 3).join('; ') : ''), badFit.length === 0);
}
{
  // Flagged gaps on the sheets themselves (never silently omitted).
  const beamNotes = dd1Details.find(function (d) { return d.kind === 'beam'; }).notes.join(' ');
  const colNotes = dd1Details.find(function (d) { return d.kind === 'column'; }).notes.join(' ');
  check('A9a: beam sheets flag the hooks gap', beamNotes.toLowerCase().indexOf('hook') !== -1, beamNotes);
  check('A9b: column sheets flag the hooks gap', colNotes.toLowerCase().indexOf('hook') !== -1, colNotes);
  const stairD = dd1Details.find(function (d) { return d.kind === 'stair'; });
  const stairNotes = stairD ? stairD.notes.join(' ') : '';
  check('A9c: stair sheets flag the hooks gap (bars bend at the waist–landing junction)',
    stairNotes.toLowerCase().indexOf('hook') !== -1, stairNotes);
}

function elText(el) {
  let t = '';
  (el.children || []).forEach(function (c) {
    if (c.nodeType === 3) t += c.textContent || '';
    else t += elText(c);
  });
  return t;
}
function closeSheet() {
  const s = sheetEl();
  if (!s) return;
  const btns = s.querySelectorAll('button');
  for (let i = 0; i < btns.length; i++) {
    if (elText(btns[i]).indexOf('Close') !== -1) { btns[i].click(); return; }
  }
  const ovs = openSheets();
  if (ovs.length) ovs[ovs.length - 1].click();
}

console.log('\n== B. Detailing page — plain-short rework + summary list ==');
let dd1Html = '';
let dd1Root = null;
{
  const r = renderRouteCtx('app/project/:id/detailing', 'p-dd1');
  dd1Root = r.root;
  dd1Html = r.html;
  check('B0: detailing route renders without throwing', dd1Html.length > 1000);
  const sumIdx = dd1Html.indexOf('a2s-detail-summary');
  check('B1a: the page leads with a SHORT plain summary (headline numbers only)',
    sumIdx !== -1 && sumIdx < dd1Html.indexOf('Bar bending schedule'), 'summary at ' + sumIdx);
  check('B1b: the short summary states the total steel (' + dd1BBS.totalWeightKg + ' kg)',
    dd1Html.indexOf(dd1BBS.totalWeightKg + ' kg') !== -1);
  check('B1c: the short summary states the member count (' + dd1BBS.members.length + ' members)',
    dd1Html.indexOf(String(dd1BBS.members.length) + ' members') !== -1);
  check('B1d: the short summary states pass/fail (' + dd1PassCount + ' pass, ' + dd1FailCount + ' fail)',
    dd1Html.indexOf(dd1PassCount + ' pass') !== -1 && dd1Html.indexOf(dd1FailCount + ' fail') !== -1);
  const detIdx = dd1Html.indexOf('<details');
  const longIdx = dd1Html.indexOf('Bar marks are unique per floor');
  check('B1e: the long explanation lives behind an explicit tap (<details>, not on the page by default)',
    detIdx !== -1 && longIdx !== -1 && detIdx < longIdx && dd1Html.indexOf('</details>', longIdx) !== -1,
    'details at ' + detIdx + ', long text at ' + longIdx);
  check('B1f: the short summary comes BEFORE the long explanation',
    sumIdx !== -1 && detIdx !== -1 && sumIdx < detIdx);
  check('B2a: the BBS stays as the summary table',
    dd1Html.indexOf('Bar bending schedule — whole project') !== -1 && dd1Html.indexOf('Total steel') !== -1);
  check('B2a2: the summary list comes FIRST — the first member row precedes the BBS totals table (2 Jan 2027 order fix)',
    dd1Html.indexOf('data-detail-sheet') !== -1 && dd1Html.indexOf('data-detail-sheet') < dd1Html.indexOf('Bar bending schedule'));
  check('B2b: no full detail sheet is drawn on the page by default (per-member detail is one tap away)',
    dd1Html.indexOf('Section — ') === -1 && (dd1Html.match(/Detail sheet/g) || []).length === 0);
  const rows = dd1Root.querySelectorAll('[data-detail-sheet]');
  eq('B3a: the summary list has EVERY member — one row each (' + dd1BBS.members.length + ' rows)', rows.length, dd1BBS.members.length);
  function rowText(el) {
    let t = '';
    (el.children || []).forEach(function (c) {
      if (c.nodeType === 3) t += c.textContent || '';
      else t += rowText(c);
    });
    return t;
  }
  let badRow = [];
  rows.forEach(function (row) {
    const h = rowText(row);
    const key = row.getAttribute('data-detail-sheet');
    const parts = key.split('|');
    const m = dd1FindMember(dd1BBS, parts[0], parts.slice(1, -1).join('|'), parseInt(parts[parts.length - 1], 10));
    if (!m) { badRow.push(key + ': row with no BBS member'); return; }
    if (h.indexOf('✓ PASS') === -1 && h.indexOf('✗ FAILED') === -1) badRow.push(m.id + ': no PASS/FAIL on the row');
    if (m.lines.length && !/[YR]\d+/.test(h)) badRow.push(m.id + ': bars provided not stated on the row');
    if (!m.lines.length && h.toLowerCase().indexOf('no steel') === -1) badRow.push(m.id + ': member with no steel does not say so');
    if (m.kind === 'beam' || m.kind === 'column') {
      // The section comes from the design entry, not the title —
      // beam titles carry no section ("Beam B17 · span 1 of 5").
      const de = (m.kind === 'beam' ? dd1Run.design.beams : dd1Run.design.columns)
        .find(function (e) { return e.id === m.id && e.floorIndex === m.floorIndex; });
      const sec = de && de.design && de.design.b && de.design.h ? de.design.b + '×' + de.design.h + ' mm' : null;
      if (!sec || h.indexOf(sec) === -1) badRow.push(m.id + ': section ' + sec + ' not on the row');
    }
  });
  check('B3b: every row states name + section + bars provided + PASS/FAIL (no-steel members say so)' +
    (badRow.length ? ' — ' + badRow.slice(0, 3).join('; ') : ''), badRow.length === 0);
  check('B3c: footing rows are in the list (Footings tab count)',
    dd1Html.indexOf('Footings (22)') !== -1);
  check('B3d: stair rows are in the list (Stairs tab count)',
    dd1Html.indexOf('Stairs (6)') !== -1);
  check('B3e: TO CONFIRM lines still live in the sheets, not on the list page',
    dd1Html.indexOf('TO CONFIRM') === -1);
  check('B4a: the notes card is behind a tap but still on the page ("read before cutting steel")',
    dd1Html.indexOf('read before cutting steel') !== -1);
  check('B4b: the hanger-bar note is kept (no information lost)',
    dd1Html.indexOf('hanger bars') !== -1);
  check('B5a: flagged gaps are stated on the page — pedestal',
    dd1Html.toLowerCase().indexOf('pedestal') !== -1);
  check('B5b: flagged gaps are stated on the page — hooks',
    dd1Html.toLowerCase().indexOf('hook') !== -1);
  check('B5c: flagged gaps are stated on the page — walls (no wall member design)',
    dd1Html.toLowerCase().indexOf('wall') !== -1 && dd1Html.indexOf('no wall') !== -1);
  check('B5d: print still offered (filtered selection, Save as PDF)',
    dd1Html.indexOf('Print / Save as PDF') !== -1 && dd1Html.indexOf('prints the filtered selection') !== -1);
  check('B5e: Continue to Report kept', dd1Html.indexOf('Continue to Report') !== -1);
}
{
  // Sheet modals: each member type opens its full sheet(s).
  function openRow(kind, id, fi) {
    const rows = dd1Root.querySelectorAll('[data-detail-sheet]');
    let target = null;
    rows.forEach(function (row) {
      if (row.getAttribute('data-detail-sheet') === kind + '|' + id + '|' + fi) target = row;
    });
    if (!target) return null;
    target.click();
    return sheetHTML();
  }
  const beamM = dd1BBS.members.find(function (m) { return m.kind === 'beam' && m.pass; });
  const beamModal = openRow('beam', beamM.id, beamM.floorIndex);
  check('B6a: tapping a beam row opens its sheet modal (elevation + cross-section)',
    !!beamModal && beamModal.indexOf('Detail sheet') !== -1 && beamModal.indexOf('Cross-section') !== -1, (beamModal || '').slice(0, 120));
  closeSheet();
  const footM = dd1BBS.members.find(function (m) { return m.kind === 'footing'; });
  const footModal = openRow('footing', footM.id, footM.floorIndex);
  check('B6b: tapping a footing row opens its sheet (plan + section)',
    !!footModal && footModal.indexOf('PLAN') !== -1 && footModal.indexOf('SECTION') !== -1, (footModal || '').slice(0, 120));
  closeSheet();
  const stairM = dd1BBS.members.find(function (m) { return m.kind === 'stair'; });
  const stairModal = openRow('stair', stairM.id, stairM.floorIndex);
  check('B6c: tapping a stair row opens its sheet (a drawn waist section, not just a schedule)',
    !!stairModal && stairModal.indexOf('<svg') !== -1 && stairModal.indexOf('waist') !== -1, (stairModal || '').slice(0, 120));
  closeSheet();
  const slabM = dd1BBS.members.find(function (m) { return m.kind === 'slab' && m.lines.some(function (l) { return l.roleLabel.indexOf('Top') === 0; }); });
  const slabModal = openRow('slab', slabM.id, slabM.floorIndex);
  check('B6d: tapping a slab row opens its sheet (plan + sectional cut)',
    !!slabModal && slabModal.indexOf('Detail sheet') !== -1 && slabModal.indexOf('Sectional cut') !== -1, (slabModal || '').slice(0, 120));
  closeSheet();
  const tbM = dd1BBS.members.find(function (m) { return m.kind === 'transfer-beam'; });
  const tbModal = openRow('transfer-beam', tbM.id, tbM.floorIndex);
  check('B6e: a no-geometry transfer beam says so in its sheet (flagged gap, never a drawn-as-passing sheet)',
    !!tbModal && tbModal.toLowerCase().indexOf('no transfer-beam geometry') !== -1, (tbModal || '').slice(0, 120));
  closeSheet();
}
{
  // Print: the filtered selection still prints every listed sheet.
  const btns = dd1Root.querySelectorAll('[data-print]');
  check('B7: a Print button is bound', btns.length === 1);
  btns[0].click();
  const pa = printAreaHTML();
  check('B7a: printing prints the filtered selection (a footing sheet is in the print area)',
    pa.indexOf('Footing') !== -1 && pa.indexOf('Detail sheet') !== -1, pa.slice(0, 120));
}

console.log('\n== C. Pop-up "Full detail" lands on the right member ==');
{
  const proj = A2S.store.getProject('p-dd1');
  const dB = va.memberPopData({ kind: 'beam', floorIndex: 0, id: 'B17' }, proj);
  check('C1: the beam pop-up still offers Full detail (detail = panel)',
    !!dB && dB.detail === 'panel');
  const vaSrc = require('fs').readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-app.js', 'utf8');
  const popDetailAt = vaSrc.indexOf("querySelectorAll('[data-wb-pop-detail]')");
  const popDetailBlock = popDetailAt === -1 ? '' : vaSrc.slice(popDetailAt, popDetailAt + 1200);
  check('C2: the Full-detail click handler records the member and navigates to Detailing (not the Properties panel)',
    popDetailBlock.indexOf('detailMember') !== -1 &&
    popDetailBlock.indexOf('/detailing') !== -1 &&
    popDetailBlock.indexOf('panelOpen') === -1,
    'handler must set detailMember + go to detailing; panelOpen must be gone from it');
  check('C3: the detailing route consumes a pending detail member (requestDetailMember hook exported)',
    typeof va.requestDetailMember === 'function' && typeof va.pendingDetailMember === 'function');
  if (typeof va.requestDetailMember !== 'function') {
    console.log('  (skipping C3a–C3f: requestDetailMember hook absent)');
  } else {
  va.requestDetailMember({ kind: 'beam', floorIndex: 0, id: 'B17' });
  check('C3a: the requested member is pending before the route renders',
    !!va.pendingDetailMember() && va.pendingDetailMember().id === 'B17');
  const r = renderRouteCtx('app/project/:id/detailing', 'p-dd1');
  const modal = sheetHTML();
  check('C3b: rendering Detailing with a pending member opens THAT member\'s sheet (B17)',
    modal.indexOf('B17') !== -1 && modal.indexOf('Detail sheet') !== -1, modal.slice(0, 140));
  check('C3c: the pending member is consumed (a plain re-render opens no sheet)',
    !va.pendingDetailMember());
  closeSheet();
  const openBefore = openSheets().length;
  renderRouteCtx('app/project/:id/detailing', 'p-dd1');
  check('C3d: a plain Detailing render (no pending member) opens no sheet',
    openSheets().length === openBefore, 'open sheets before ' + openBefore + ', after ' + openSheets().length);
  va.requestDetailMember({ kind: 'beam', floorIndex: 0, id: 'B99' });
  let threw = false;
  try { renderRouteCtx('app/project/:id/detailing', 'p-dd1'); } catch (e) { threw = true; }
  check('C3e: an unknown member id does not throw and opens no sheet',
    !threw && openSheets().length === openBefore, 'open sheets: ' + openSheets().length);
  check('C3f: the unknown request is still consumed (no stale pending member)',
    !va.pendingDetailMember());
  }
}

console.log('\n== D. 390px + desktop (CSS pins; headless-Chromium probe in the build log) ==');
{
  let styleText = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
  check('D1: detail SVGs scale to the sheet width (max-width:100%, height:auto)',
    styleText.indexOf('.a2s-detail-svg svg{max-width:100%;height:auto') !== -1);
  check('D2: member rows wrap instead of overflowing at 390px (flex-wrap:wrap)',
    styleText.indexOf('.a2s-member-row{display:flex;flex-wrap:wrap') !== -1);
  check('D3: the summary list has no fixed pixel width forcing a 390px overflow',
    dd1Html.indexOf('width:360px') === -1 && dd1Html.indexOf('width: 360px') === -1);
  check('D4: the short summary is plain text, no long paragraph before the list',
    dd1Html.indexOf('a2s-detail-summary') !== -1 && dd1Html.indexOf('a2s-detail-summary') < dd1Html.indexOf('data-detail-sheet'));
}

console.log('\n== G. Generality — a non-flagship project gets the same detailing (owner, 2 Jan ~08:28 WAT) ==');
{
  // A different project: 2 storeys (not 3), different id/name,
  // different bearing pressure (200, not the flagship test 150),
  // different floor uses — the views must render from ITS run.
  const gen = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  gen.id = 'p-dd1-gen';
  gen.name = 'Generality House — two storeys';
  delete gen.builtin;
  gen.storeys = gen.storeys.slice(0, 2);
  const genSt = A2S.analysis.defaultSettings(2);
  genSt.floorUses = ['dwelling', 'dwelling'];
  genSt.stairUse = 'shared-stair';
  genSt.roof = { deadBuildUp: 4.6, access: false };
  gen.analysis = {
    settings: genSt,
    designSettings: {
      bearingPressure: 200, bearingSource: 'soil-report',
      bearingSourceNote: 'TEST INPUT — generality probe, not a site default',
      storeyHeightMm: 3000
    }
  };
  A2S.store.saveProject(gen);
  const genRun = dd1RunDesign(gen, genSt);
  const genBBS = A2S.bbs.buildBBS(genRun.design, dd1BbsContext(genRun));
  const genDetails = A2S.detailing.buildDetails(genBBS, genRun.design);
  const genRoute = renderRouteCtx('app/project/:id/detailing', 'p-dd1-gen');
  const genHtml = genRoute.html;
  const genRows = (genHtml.match(/data-detail-sheet="/g) || []).length;
  check('G1: the synthetic project has its own member count (not the flagship 231)',
    genBBS.members.length > 0 && genBBS.members.length !== 231, 'members=' + genBBS.members.length);
  eq('G2: the synthetic page lists exactly its own members (one row each)',
    genRows, genBBS.members.length);
  check('G3: the synthetic summary shows its own steel total, not the flagship 11,494.59 kg',
    genHtml.indexOf('11,494.59') === -1 && genBBS.totalWeightKg > 0 && genBBS.totalWeightKg !== 11494.59,
    'total=' + genBBS.totalWeightKg);
  // Whole-token id match: 'p-dd1-gen' is the synthetic's OWN id and
  // contains 'p-dd1' — a leak is the flagship id as its own token
  // (followed by /, a quote, or end), never the synthetic's id.
  function hasId(html, id) {
    var esc = id.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    return new RegExp(esc + '(?![A-Za-z0-9_-])').test(html);
  }
  check('G4: no flagship id or name leaks into the synthetic page',
    !hasId(genHtml, 'p-dd1') && !hasId(genHtml, 'p-flag') &&
    genHtml.indexOf(A2S.data.EXAMPLES[0].name) === -1);
  const genKinds = {};
  genDetails.forEach(function (d) { genKinds[d.kind] = (genKinds[d.kind] || 0) + 1; });
  check('G5: the synthetic has beam + column + slab + footing sheets from its own run',
    (genKinds.beam || 0) > 0 && (genKinds.column || 0) > 0 && (genKinds.slab || 0) > 0 && (genKinds.footing || 0) > 0,
    JSON.stringify(genKinds));
  const genBeam = genDetails.find(function (d) { return d.kind === 'beam' && d.pass; });
  check('G6: a synthetic beam sheet has elevation + cross-section',
    !!genBeam && !!genBeam.extra && genBeam.extra.svg.indexOf('<svg') === 0);
  const genSlab = genDetails.find(function (d) { return d.kind === 'slab'; });
  check('G7: a synthetic slab sheet has plan + sectional cut',
    !!genSlab && !!genSlab.extra && genSlab.extra.svg.indexOf('<svg') === 0);
}

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('DD1 SUITE FAILED'); process.exit(1); }
console.log('ALL DD1 CHECKS PASSED');
