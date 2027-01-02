// UI smoke test: the Phase B + C routes render in a real store + mocked DOM.
// Same harness style as ~/workspace/arch2struct/a2s-integration-test.cjs:
// no browser, no jsdom — a minimal document stub, the real engine/store/
// analysis/design modules, and the real views-app routes. Piece 2
// (Beams/Columns list + member modal): asserts the rendered HTML is a
// filterable list of member rows (not cards), and the test OPENS the
// member modal and the Design settings modal through the stub DOM's
// click events and asserts the traced steps, Fix-it buttons, edit
// forms and must-verify notes are inside. Fix-it application itself
// is covered in verify-design.mjs (engine level) and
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

console.log('== Beams route (Piece 2: list + member modal) ==');
{
  const html = renderRoute('app/project/:id/beams', 'p-flag');
  check('beams: route renders without throwing', html.length > 1000);
  check('beams: stepper shows Beams live', html.indexOf('Beams — live') !== -1);
  check('beams: stepper links to Columns', html.indexOf('/columns') !== -1);
  check('beams: stepper shows Slabs live (Phase C)', html.indexOf('Slabs — live') !== -1);
  check('beams: stepper links to Slabs', html.indexOf('/slabs') !== -1);
  // H3 re-pin, 31 Dec 2026: was '78 of 91 pass' — the four 0.6 m flagship spans
  // (B13/B26, floors 1–2) are now DESIGNED as CIRIA deep beams instead of
  // failing as outside scope, so 82 of 91 beams pass in this harness's
  // settings (84 in verify-design.mjs, whose settings differ slightly).
  // Z=3 SLAB-LEVEL RULE (31 Dec 2026): 83 of 91 now — one roof beam
  // passes because the roof slab carries roof loads (not dwelling).
  // 0.87 STEEL-FACTOR RULE (1 Jan 2027): 82 of 91 now — B1 floor 0
  // no longer fits any bars at 0.87·fy.
  // Piece 2: the one-line summary keeps the same wording.
  check('beams: one-line summary shows 82 of 91 beams pass', html.indexOf('Beams: 82 of 91 pass — 9 fail') !== -1);
  check('beams: worst-3 list shows B17, B3, B20', html.indexOf('a2s-worst-row') !== -1 && html.indexOf('B17') !== -1 && html.indexOf('B3') !== -1 && html.indexOf('B20') !== -1);
  // Piece 2: the page is a list of member rows, not cards — the full
  // calculation lives behind one tap (the member modal, below).
  check('beams: page lists member rows', html.indexOf('a2s-member-row') !== -1);
  check('beams: no full member card on the page', html.indexOf('<article class="a2s-member"') === -1);
  check('beams: traced steps are NOT on the page (they live in the modal)', html.indexOf('Full steps') === -1);
  check('beams: Fix-it buttons are NOT on the page (they live in the modal)', html.indexOf('Deepen the beam by 50 mm') === -1);
  check('beams: edit form is NOT on the page (§3.26 — removed, not moved to the modal)', html.indexOf('Edit this beam') === -1);
  // FIX ROUND 3, WORKER 3 (Q2), 2 Jan 2027: the Failed filter
  // counts ONLY real failing beams now (9 under these suite
  // settings). The 19 no-geometry transfer points are NOT failing
  // beams — they were counted here before (Failed (28)), which was
  // the reported defect (live: "Failed — 27 of 46 rows" on Ground
  // under the live/default settings: 8 real beams + 19 transfer
  // points). The old pin encoded the defect itself, so it is
  // updated, not weakened — the 19 points are still asserted, but
  // under the Transfer filter below, where they belong.
  check('beams: failing shown by default — Failed filter counts 9 real beams (no-geometry transfer points are not failing beams)', html.indexOf('Failed (9)') !== -1);
  check('beams: passing hidden by default but counted', html.indexOf('Passing (18)') !== -1);
  check('beams: All filter counts 27 beams + 19 transfer beams', html.indexOf('All (46)') !== -1);
  check('beams: transfer is a filter, not a section', html.indexOf('Transfer (19)') !== -1 && html.indexOf('Transfer beams (19)') === -1);
  check('beams: no transfer row in the Failed list (no NO GEOMETRY badge, no transfer row)', html.indexOf('NO GEOMETRY') === -1 && html.indexOf('· Transfer beam</span>') === -1);
  check('beams: no "span 0 m" in the Failed list', html.indexOf('span 0 m') === -1);
  check('beams: Design settings button present in the header', html.indexOf('Design settings') !== -1);
  check('beams: engineer name field is NOT on the page (it lives in the modal)', html.indexOf('Engineer name') === -1);
  check('beams: must-verify is NOT on the page (it lives in the modal)', html.indexOf('Must verify') === -1);
  check('beams: Continue to Columns', html.indexOf('Continue to Columns') !== -1);
  check('beams: stepper shows Footings live (Phase D)', html.indexOf('Footings — live') !== -1);
  check('beams: stepper links to Footings', html.indexOf('/footings') !== -1);
  check('beams: no sideways-scroll trap (no table on the page at all)', html.indexOf('a2s-checks') === -1);
  // Piece 2: the 9-row whole-project summary is gone (status bar
  // covers it in Piece 4) — no other page's counts on this page.
  check('beams: no cross-page summary (no columns/slabs/footings lines)', html.indexOf('69 of 74') === -1 && html.indexOf('8 of 19') === -1 && html.indexOf('needs bearing pressure') === -1 && html.indexOf('Transfer columns (proposal)') === -1);

  // Removal Worker B (1 Jan 2027, §5.1 SURFACE) — a row tap opens
  // the full calculation DIRECTLY in the modal now; the properties
  // panel is the extra step, not the way in.
  // FIX ROUND 3, WORKER 3 (Q2), 2 Jan 2027: 3 worst + 9 shown —
  // the 19 no-geometry transfer points no longer ride in the
  // Failed list (see the note above line 310). The Transfer
  // filter below asserts them instead.
  const r = renderRouteCtx('app/project/:id/beams', 'p-flag');
  const rows = r.root.querySelectorAll('[data-member]');
  check('beams modal: rows are bound (3 worst + 9 shown)', rows.length === 12, 'got ' + rows.length);
  const beamKey = rows[0].getAttribute('data-member');
  rows[0].click();
  check('beams modal: row tap opens the member modal directly', openSheets().length === 1);
  const modal = sheetHTML();
  check('beams modal: row tap opens the right member', modal.indexOf('B1 — Beam') !== -1);
  check('beams modal: member card has a drawn cross-section', modal.indexOf('<svg') !== -1 && modal.indexOf('Reinforced beam cross-section') !== -1);
  // DD2 (2 Jan 2027, spec F) — the Checks modal is SHORT now: it
  // states the verdict and links to the member's Detail sheet,
  // where the checks table and traced steps live. The content
  // moved, it was not removed — the sheet is asserted below.
  check('beams modal: SHORT — no checks table repeated', modal.indexOf('a2s-checks') === -1);
  check('beams modal: SHORT — no traced steps repeated', modal.indexOf('Full steps') === -1 && modal.indexOf('Traced steps') === -1);
  check('beams modal: links to the full calculation on Detailing', modal.indexOf('data-wb-goto-detail') !== -1);
  sheetEl().querySelector('[data-wb-goto-detail]').click();
  renderRouteCtx('app/project/:id/detailing', 'p-flag');
  check('beams detail sheet: one sheet open (modal closed, sheet opened)', openSheets().length === 1);
  check('beams detail sheet: checks table has PASS/FAIL words', sheetHTML().indexOf('✓ PASS') !== -1 && sheetHTML().indexOf('✗ FAIL') !== -1);
  check('beams detail sheet: checks table is wrapped (no sideways-scroll trap)', sheetHTML().indexOf('a2s-table-wrap') !== -1);
  check('beams detail sheet: traced steps shown', sheetHTML().indexOf('Traced steps') !== -1);
  check('beams modal: Fix-it button offered', modal.indexOf('Deepen the beam by 50 mm') !== -1);
  check('beams modal: no edit form in the modal (§3.26)', modal.indexOf('Edit this beam') === -1);
  sheetEl().querySelector('[data-modal-act="1"]').click();
  check('beams detail sheet: Close dismisses the sheet', openSheets().length === 0);
  // Removal Worker A (1 Jan 2027, §5.1 SURFACE) — the panel
  // Design conditions entry is gone; the single entry is the
  // top-bar Conditions button, always visible.
  check('beams panel: no Design conditions entry on the route', !r.root.querySelector('[data-wb-conditions]'));
  check('beams panel: top bar offers Design conditions', !!r.root.querySelector('[data-wb-act="design-conditions"]'));

  // Filter: All shows the passing members too (49 rows: 3 worst +
  // 27 beams + 19 transfer beams); Passing shows only passing.
  const allBtn = r.root.querySelector('[data-filter="all"]');
  allBtn.click();
  check('beams filter: All shows 49 rows', r.root.querySelectorAll('[data-member]').length === 49, 'got ' + r.root.querySelectorAll('[data-member]').length);
  const passBtn = r.root.querySelector('[data-filter="passing"]');
  passBtn.click();
  check('beams filter: Passing shows 21 rows (3 worst + 18 passing)', r.root.querySelectorAll('[data-member]').length === 21, 'got ' + r.root.querySelectorAll('[data-member]').length);
  const failBtn = r.root.querySelector('[data-filter="failed"]');
  failBtn.click();
  check('beams filter: Failed back to 12 rows', r.root.querySelectorAll('[data-member]').length === 12, 'got ' + r.root.querySelectorAll('[data-member]').length);
  // FIX ROUND 3, WORKER 3 (Q2), 2 Jan 2027: the Transfer filter
  // is the no-geometry points' honest home — all 19 here, with
  // their NO GEOMETRY badge, the column-below fix in the reason,
  // and "no span — no beam drawn" (never "span 0 m"), and none of
  // them fail-tinted.
  const trBtn = r.root.querySelector('[data-filter="transfer"]');
  trBtn.click();
  check('beams filter: Transfer shows 22 rows (3 worst + 19)', r.root.querySelectorAll('[data-member]').length === 22, 'got ' + r.root.querySelectorAll('[data-member]').length);
  check('beams filter: Transfer rows are NO GEOMETRY', r.root.innerHTML.indexOf('NO GEOMETRY') !== -1);
  check('beams filter: Transfer reason names the column-below fix', r.root.innerHTML.indexOf('column below') !== -1);
  check('beams filter: Transfer rows read "no span — no beam drawn", never "span 0 m"', r.root.innerHTML.indexOf('no span — no beam drawn') !== -1 && r.root.innerHTML.indexOf('span 0 m') === -1);
  check('beams filter: Transfer rows carry no FAIL tint', r.root.querySelectorAll('.a2s-member-row-fail').length === 0, 'got ' + r.root.querySelectorAll('.a2s-member-row-fail').length);

  // Design settings modal: must-verify + engineer name live here.
  const dsBtn = r.root.querySelector('[data-design-settings]');
  dsBtn.click();
  check('beams settings: modal opens', openSheets().length === 1);
  const dsModal = sheetHTML();
  check('beams settings: engineer name field present', dsModal.indexOf('Engineer name') !== -1);
  check('beams settings: analysis method present', dsModal.indexOf('Analysis method') !== -1);
  check('beams settings: must-verify flagged', dsModal.indexOf('Must verify') !== -1);
  check('beams settings: layout fields are NOT duplicated here', dsModal.indexOf('Max span') === -1 && dsModal.indexOf('Design code') === -1);
  // Removal Worker A (1 Jan 2027, §3.13/§3.24 MERGE) — the
  // Layout settings button is gone with the modal; its fields
  // live in Design conditions (checked below).
  check('beams settings: no layout-settings button in the modal', dsModal.indexOf('Layout settings (spans, sizes, code)') === -1);
  // The engineer-name gate: Apply with no name toasts and stays open.
  const applyBtn = sheetEl().querySelector('[data-modal-act="1"]');
  applyBtn.click();
  check('beams settings: Apply with no name toasts the gate message', r.toasts.some((t) => t.indexOf('Enter your name in Design settings first') !== -1));
  check('beams settings: modal stays open after the gated Apply', openSheets().length === 1);
  // Fill the name and Apply: the modal closes and the name is saved.
  sheetEl().querySelector('[data-dset="engineerName"]').value = 'B. K. Ayomide';
  sheetEl().querySelector('[data-modal-act="1"]').click();
  check('beams settings: Apply with a name closes the modal', openSheets().length === 0);
  check('beams settings: engineer name saved', A2S.store.getProject('p-flag').analysis.designSettings.engineerName === 'B. K. Ayomide');

  // Removal Worker A (1 Jan 2027, §3.13/§3.24 + §5.1) — the
  // Layout settings button is gone with the modal: the layout
  // fields (max/min span, column/beam size) live in Design
  // conditions now, opened from the top-bar Conditions button.
  // DD5 (2 Jan 2027) — they moved again: the layout fields live
  // on the Loads & Materials page now (the one home for design
  // settings) and Design conditions links there. This pin moves
  // to the new home + the link.
  const r2 = renderRouteCtx('app/project/:id/beams', 'p-flag');
  r2.root.querySelector('[data-wb-act="design-conditions"]').click();
  check('beams settings: top-bar Conditions opens Design conditions', openSheets().length === 1 && sheetHTML().indexOf('Design conditions') !== -1);
  check('beams settings: merged layout fields live on Loads & Materials now', renderRoute('app/project/:id/loads', 'p-flag').indexOf('data-prefs-layout="maxSpan"') !== -1 && renderRoute('app/project/:id/loads', 'p-flag').indexOf('data-prefs-layout="beamSize1"') !== -1);
  check('beams settings: Design conditions links its settings to Loads & Materials', !!sheetEl().querySelector('[data-cond-goto-loads]'));
  check('beams settings: no design-code select in Design conditions', sheetHTML().indexOf('Eurocode 2') === -1 && sheetHTML().indexOf('ACI 318') === -1);
  closeTopSheet();
  // Removal Worker B (1 Jan 2027, §5.1 SURFACE) — the tap-again-
  // clears-selection behaviour is gone with the panel-first
  // pattern: a row tap opens the modal, it no longer toggles a
  // selection, so there is nothing to clear here.

  // Fix-it inside the member modal: applies, re-runs, and the modal
  // reopens on the fresh member — with the engineer name recorded.
  const r3 = renderRouteCtx('app/project/:id/beams', 'p-flag');
  r3.root.querySelectorAll('[data-member]')[0].click();
  check('beams fix: row tap opens B1 in the modal', sheetHTML().indexOf('B1 — Beam') !== -1);
  const fixBtn = sheetEl().querySelector('[data-fix]');
  check('beams fix: a Fix-it button exists in the modal', !!fixBtn);
  fixBtn.click();
  check('beams fix: toast confirms the re-run', r3.toasts.some((t) => t.indexOf('design re-run') !== -1));
  check('beams fix: modal reopens on the fresh member', openSheets().length === 1);
  check('beams fix: override saved under the floor-scoped key', !!(A2S.store.getProject('p-flag').analysis.designOverrides && A2S.store.getProject('p-flag').analysis.designOverrides.beams && A2S.store.getProject('p-flag').analysis.designOverrides.beams['0:B1']));
  check('beams fix: override records the engineer', A2S.store.getProject('p-flag').analysis.designOverrides.beams['0:B1'].by === 'B. K. Ayomide');
  closeTopSheet();
  // Reset the test override so later sections see the pinned counts.
  const fresh = A2S.store.getProject('p-flag');
  fresh.analysis.designOverrides = {};
  A2S.store.saveProject(fresh);
  check('beams fix: counts pin back after reset', renderRoute('app/project/:id/beams', 'p-flag').indexOf('Beams: 82 of 91 pass — 9 fail') !== -1);
  // The fix test leaves no selection behind (rows open modals now).
  const r4 = renderRouteCtx('app/project/:id/beams', 'p-flag');
  check('beams panel: panel shows Nothing selected with no row tapped', r4.html.indexOf('Nothing selected') !== -1);
}

console.log('\n== Columns route (Piece 2: list + member modal) ==');
{
  const html = renderRoute('app/project/:id/columns', 'p-flag');
  check('columns: route renders without throwing', html.length > 1000);
  check('columns: stepper shows Columns live', html.indexOf('Columns — live') !== -1);
  check('columns: one-line summary shows 69 of 74 pass', html.indexOf('Columns: 69 of 74 pass — 5 fail') !== -1);
  check('columns: worst-3 list shows C5, C18, C19', html.indexOf('a2s-worst-row') !== -1 && html.indexOf('C5') !== -1 && html.indexOf('C18') !== -1 && html.indexOf('C19') !== -1);
  check('columns: page lists member rows', html.indexOf('a2s-member-row') !== -1);
  check('columns: no full member card on the page', html.indexOf('<article class="a2s-member"') === -1);
  check('columns: traced steps are NOT on the page (they live in the modal)', html.indexOf('Full steps') === -1);
  check('columns: failing shown by default — Failed filter counts 5', html.indexOf('Failed (5)') !== -1);
  check('columns: passing hidden by default but counted', html.indexOf('Passing (17)') !== -1);
  check('columns: no Transfer filter on the columns page', html.indexOf('Transfer (') === -1);
  check('columns: gravity-only wind note is NOT on the page (it lives in the modal)', html.indexOf('gravity-only') === -1);
  check('columns: back to Loads', html.indexOf('Back to Loads') !== -1);

  // Stage C: a row tap opens the member in the PROPERTIES PANEL
  // first (no modal yet); the panel's "Open full calculation"
  // opens the modal with the same full card.
  const r = renderRouteCtx('app/project/:id/columns', 'p-flag');
  const rows = r.root.querySelectorAll('[data-member]');
  check('columns modal: rows are bound (3 worst + 5 failing)', rows.length === 8, 'got ' + rows.length);
  const colKey = rows[0].getAttribute('data-member');
  rows[0].click();
  check('columns modal: row tap opens the member modal directly', openSheets().length === 1);
  const modal = sheetHTML();
  check('columns modal: row tap opens the right member', modal.indexOf('C5 — Column') !== -1);
  check('columns modal: member card has a drawn cross-section', modal.indexOf('Reinforced column cross-section') !== -1);
  // DD2 (2 Jan 2027, spec F) — the Checks modal is SHORT now: it
  // states the verdict and links to the member's Detail sheet,
  // where the checks table and traced steps live. The content
  // moved, it was not removed — the sheet is asserted below.
  check('columns modal: SHORT — no checks table repeated', modal.indexOf('a2s-checks') === -1);
  check('columns modal: SHORT — no traced steps repeated', modal.indexOf('Full steps') === -1 && modal.indexOf('Traced steps') === -1);
  check('columns modal: links to the full calculation on Detailing', modal.indexOf('data-wb-goto-detail') !== -1);
  sheetEl().querySelector('[data-wb-goto-detail]').click();
  renderRouteCtx('app/project/:id/detailing', 'p-flag');
  check('columns detail sheet: one sheet open (modal closed, sheet opened)', openSheets().length === 1);
  check('columns detail sheet: checks table has PASS/FAIL words', sheetHTML().indexOf('✓ PASS') !== -1 && sheetHTML().indexOf('✗ FAIL') !== -1);
  check('columns detail sheet: traced steps shown', sheetHTML().indexOf('Traced steps') !== -1);
  check('columns modal: Fix-it button offered', modal.indexOf('Enlarge the column by 75 mm') !== -1 || modal.indexOf('Tighten the links') !== -1);
  check('columns modal: no edit form in the modal (§3.26)', modal.indexOf('Edit this column') === -1);
  sheetEl().querySelector('[data-modal-act="1"]').click();
  check('columns detail sheet: Close dismisses the sheet', openSheets().length === 0);

  // Design settings modal on the columns page carries the wind note.
  r.root.querySelector('[data-design-settings]').click();
  check('columns settings: modal opens', openSheets().length === 1);
  check('columns settings: gravity-only wind note shown', sheetHTML().indexOf('gravity-only') !== -1);
  check('columns settings: must-verify flagged', sheetHTML().indexOf('Must verify') !== -1);
  closeTopSheet();
  // A row tap opens a modal now, so there is no selection to clear
  // — the panel shows Nothing selected with no row tapped.
  const rc = renderRouteCtx('app/project/:id/columns', 'p-flag');
  check('columns panel: panel shows Nothing selected with no row tapped', rc.html.indexOf('Nothing selected') !== -1);
}

console.log('\n== Slabs route (Phase C) ==');
{
  const html = renderRoute('app/project/:id/slabs', 'p-flag');
  check('slabs: route renders without throwing', html.length > 1000);
  check('slabs: stepper shows Slabs live', html.indexOf('Slabs — live') !== -1);
  check('slabs: summary shows 8 of 19 slabs pass', html.indexOf('8 of 19 pass') !== -1);
  check('slabs: summary shows 16 ground-bearing', html.indexOf('16 panels') !== -1 && html.indexOf('Ground-bearing') !== -1);
  check('slabs: summary shows 14 undesigned', html.indexOf('Undesigned</dt><dd>14 (rooms') !== -1);
  check('slabs: worst slab S2 listed', html.indexOf('S2') !== -1 && html.indexOf('deflect too much') !== -1);
  // Z=3 SLAB-LEVEL RULE (31 Dec 2026): the ground floor now HAS slabs to
  // design (the 5 z=3 ceiling panels, 4 of 5 pass), so the page opens on
  // the ground floor instead of the first floor (was '3 of 7 slabs pass'
  // on the first floor). The ground floor has no undesigned room — the
  // 2 undesigned stairwell rooms are on the upper floors — so the open
  // floor now lists a ceiling slab (CE1) instead of UNDESIGNED.
  check('slabs: floor opens on the ground floor with slabs to design', html.indexOf('4 of 5 slabs pass') !== -1);
  check('slabs: floor lists a ceiling slab', html.indexOf('CE1') !== -1);
  check('slabs: ground-bearing reason names the ground', html.indexOf('bear on the ground') !== -1);
  check('slabs: thickness line shows 150 mm', html.indexOf('150 mm') !== -1);
  check('slabs: back to Columns', html.indexOf('Back to Columns') !== -1);
  // Piece 3: the slab cards live in modals now — the page is a list.
  check('slabs: page has no slab card inline (cards are in modals)', html.indexOf('Slab plan') === -1);
  check('slabs: no sideways-scroll trap (no fixed wide table)', html.indexOf('a2s-checks') === -1);
  check('slabs: failing shown by default — Failed filter present', html.indexOf('Failed (') !== -1);
  check('slabs: passing hidden by default but counted', html.indexOf('Passing (') !== -1);
}
{
  // List rows, filters and the member modal, via the interactive root.
  const r = renderRouteCtx('app/project/:id/slabs', 'p-flag');
  check('slabs modal: rows are bound (3 worst + 1 failing on this floor)', r.root.querySelectorAll('[data-member]').length === 4, 'got ' + r.root.querySelectorAll('[data-member]').length);
  r.root.querySelector('[data-filter="all"]').click();
  check('slabs modal: All filter lists the ceiling slab CE1', r.root.innerHTML.indexOf('CE1') !== -1);
  r.root.querySelector('[data-filter="ground-bearing"]').click();
  check('slabs modal: Ground-bearing filter lists the ground-bearing panels', r.root.querySelectorAll('[data-member]').length === 19, 'got ' + r.root.querySelectorAll('[data-member]').length + ' (3 worst rows + 16 ground-bearing panels — the 16th is the PARKING bay, 1 Jan 2027 plan-drawing fix)');
  r.root.querySelector('[data-filter="failed"]').click();
  const worstRow = r.root.querySelector('.a2s-worst-row');
  const slabKey = worstRow.getAttribute('data-member');
  worstRow.click();
  check('slabs modal: worst row opens the slab modal directly', openSheets().length === 1);
  check('slabs modal: worst row opens the right slab', sheetHTML().indexOf('S2 — Slab') !== -1);
  check('slabs modal: plan svg drawn', sheetHTML().indexOf('Slab plan') !== -1);
  check('slabs modal: strip section svgs drawn', sheetHTML().indexOf('Slab strip section') !== -1);
  // DD2 (2 Jan 2027, spec F) — the Checks modal is SHORT now: it
  // states the verdict and links to the member's Detail sheet,
  // where the checks table and traced steps live. The content
  // moved, it was not removed — the sheet is asserted after the
  // Fix-it flow below, on the restored member.
  check('slabs modal: SHORT — no checks table repeated', sheetHTML().indexOf('a2s-checks') === -1);
  check('slabs modal: SHORT — no traced steps repeated', sheetHTML().indexOf('Full steps') === -1 && sheetHTML().indexOf('Traced steps') === -1);
  check('slabs modal: links to the full calculation on Detailing', sheetHTML().indexOf('data-wb-goto-detail') !== -1);
  check('slabs modal: Fix-it button offered', sheetHTML().indexOf('Thicken the slab by 25 mm') !== -1);
  check('slabs modal: no edit form in the modal (§3.26)', sheetHTML().indexOf('Edit this slab') === -1);
  // The bar schedule still states H + diameter + @ + spacing in the
  // card caption (slabBarsLabel) — only the edit form is gone, and
  // the form's H10 @ 200 default went with it: S2's real bars are
  // H16 @ 200 (short-span bottom — was H16 @ 225 before the 0.87
  // steel-factor change, 1 Jan 2027: S2 floor 2 xMid As,req 925.4
  // mm²/m now exceeds H16 @ 225's 893.6 mm²/m, so the picker
  // tightens to 200; As,prov 1005.5 mm²/m).
  check('slabs modal: bar schedule shows H + diameter + @ + spacing', sheetHTML().indexOf('H16 @ 200') !== -1);
  // Fix-it applies (the engineer name is saved from the beams
  // section) and the modal reopens on the fresh member.
  sheetEl().querySelector('[data-fix]').click();
  check('slabs fix: toast confirms the loads re-run', r.toasts.some(function (t) { return t.indexOf('loads re-run') !== -1; }));
  check('slabs fix: modal reopens on the fresh member', openSheets().length === 1);
  closeTopSheet();
  // The thicken fix raised the slab thickness — restore 150 mm and
  // clear overrides so the later sections pin their totals. Read the
  // stored project fresh: the in-memory flagship is stale, and saving
  // it would wipe the engineer name the beams test saved.
  const freshSlabs = A2S.store.getProject('p-flag');
  freshSlabs.analysis.settings.slabThicknessMm = 150;
  freshSlabs.analysis.designOverrides = {};
  A2S.store.saveProject(freshSlabs);
  // DD2 (2 Jan 2027, spec F) — the full calculation moved from
  // the Checks modal to the member's Detail sheet. Reopen the
  // slab modal on the restored member and follow its link.
  const rD = renderRouteCtx('app/project/:id/slabs', 'p-flag');
  rD.root.querySelector('.a2s-worst-row').click();
  check('slabs detail sheet: modal links to Detailing', sheetHTML().indexOf('data-wb-goto-detail') !== -1);
  sheetEl().querySelector('[data-wb-goto-detail]').click();
  renderRouteCtx('app/project/:id/detailing', 'p-flag');
  check('slabs detail sheet: one sheet open (modal closed, sheet opened)', openSheets().length === 1);
  check('slabs detail sheet: checks table has PASS/FAIL words', sheetHTML().indexOf('✓ PASS') !== -1 && sheetHTML().indexOf('✗ FAIL') !== -1);
  check('slabs detail sheet: traced steps shown', sheetHTML().indexOf('Traced steps') !== -1);
  sheetEl().querySelector('[data-modal-act="1"]').click();
  check('slabs detail sheet: Close dismisses the sheet', openSheets().length === 0);
  // Design settings live in the shared modal, not inline.
  const r2 = renderRouteCtx('app/project/:id/slabs', 'p-flag');
  r2.root.querySelector('[data-design-settings]').click();
  check('slabs settings: design settings open in a modal', openSheets().length === 1);
  check('slabs settings: engineer name field present', sheetHTML().indexOf('Engineer name') !== -1);
  check('slabs settings: must-verify flagged', sheetHTML().indexOf('Must verify') !== -1);
  check('slabs settings: layout fields are NOT duplicated here', sheetHTML().indexOf('Max span') === -1);
  closeTopSheet();
  // A row tap opens a modal now, so there is no selection to clear
  // — the panel shows Nothing selected with no row tapped.
  const rs = renderRouteCtx('app/project/:id/slabs', 'p-flag');
  check('slabs panel: panel shows Nothing selected with no row tapped', rs.html.indexOf('Nothing selected') !== -1);
}

console.log('\n== Footings route (Phase D) — blocked, no bearing pressure ==');
{
  const html = renderRoute('app/project/:id/footings', 'p-flag');
  check('footings: route renders without throwing', html.length > 1000);
  check('footings: stepper shows Footings live', html.indexOf('Footings — live') !== -1);
  check('footings: blocked message names the missing bearing pressure', html.indexOf('needs bearing pressure') !== -1);
  // DD4 (2 Jan 2027) — the bearing pressure editor moved to
  // its one home, the Loads & Materials page: the Footings page
  // shows the value (or the blocked message) with a link there,
  // and no longer edits it. The old pins (bearing editor +
  // source select on Footings) are replaced, not weakened: the
  // editor is asserted at its new home below, and the Footings
  // link is asserted here.
  check('footings: bearing settings live on the Loads page, Footings links there (DD4)', html.indexOf('/loads') !== -1 && html.indexOf('Loads &amp; Materials') !== -1);
  check('footings: bearing source select present on the Loads page (DD4)', (function () { var l = renderRoute('app/project/:id/loads', 'p-flag'); return l.indexOf('Soil / site investigation report') !== -1 && l.indexOf('Assumed (no report)') !== -1 && l.indexOf('Allowable bearing pressure') !== -1; })());
  check('footings: no invented soil value', html.indexOf('never invents a soil value') !== -1);
  // Piece 3: the proposal is a decision in its own modal, not a list
  // item — nothing is applied silently. The page only has the button.
  check('footings: transfer proposal button present with count', html.indexOf('Transfer proposal (19)') !== -1);
  check('footings: no proposal points on the page (they live in the modal)', html.indexOf('PROPOSED — awaiting decision') === -1);
  // Removal Worker B (1 Jan 2027, §3.27) — the engineer name is
  // NOT on the bearing card any more; it lives in Design settings
  // (the Footings page header has a Design settings button).
  check('footings: engineer name NOT on the bearing card', html.indexOf('Engineer name') === -1);
  check('footings: must-verify flagged', html.indexOf('Must verify') !== -1);
  check('footings: no footing card is drawn while blocked', html.indexOf('Pad footing plan') === -1);
  const rfb = renderRouteCtx('app/project/:id/footings', 'p-flag');
  rfb.root.querySelector('[data-design-settings]').click();
  check('footings: engineer name lives in Design settings', sheetHTML().indexOf('Engineer name') !== -1);
  closeTopSheet();
}

{
  // Transfer proposal modal: accept / reject / accept-all, with the
  // engineer-name gate and a required reason for rejection.
  // The engineer name is saved from the beams section — clear it in
  // the store FIRST (the route clones the stored project at render,
  // so the gate only sees the cleared name if it is cleared before).
  const savedName = (A2S.store.getProject('p-flag').analysis.designSettings || {}).engineerName || 'B. K. Ayomide';
  const cleared = A2S.store.getProject('p-flag');
  cleared.analysis.designSettings = Object.assign({}, cleared.analysis.designSettings, { engineerName: '' });
  A2S.store.saveProject(cleared);
  const r = renderRouteCtx('app/project/:id/footings', 'p-flag');
  r.root.querySelector('[data-proposal-open]').click();
  check('footings proposal: modal opens', openSheets().length === 1);
  check('footings proposal: modal lists 19 points', sheetHTML().indexOf('Transfer columns — proposed fix (19 points)') !== -1);
  check('footings proposal: points await a decision', sheetHTML().indexOf('PROPOSED — awaiting decision') !== -1);
  check('footings proposal: plan marks the new columns', sheetHTML().indexOf('NEW') !== -1 && sheetHTML().indexOf('Ground floor plan') !== -1);
  check('footings proposal: cantilever alternative is stated honestly', sheetHTML().indexOf('cantilever') !== -1 && sheetHTML().indexOf('not offered as a one-tap fix') !== -1);
  check('footings proposal: accept-all button offered', sheetHTML().indexOf('Accept all 19 awaiting points') !== -1);
  check('footings proposal: proposed columns are still designed while footings are blocked', sheetHTML().indexOf('225 × 225') !== -1);
  sheetEl().querySelector('[data-proposal-accept]').click();
  check('footings proposal: accept without a name is refused', r.toasts.some(function (t) { return t.indexOf('Enter your name') !== -1; }));
  check('footings proposal: refused accept saves no decision', Object.keys(((A2S.store.getProject('p-flag').analysis.transferProposal || {}).decisions) || {}).length === 0);
  // Set the name back through Design settings on the page — the
  // route's project picks it up, so the proposal gate opens.
  // (Removal Worker B, 1 Jan 2027, §3.27: the bearing card no
  // longer carries the engineer-name field.)
  closeTopSheet();
  r.root.querySelector('[data-design-settings]').click();
  const nameInput = sheetEl().querySelector('[data-dset="engineerName"]');
  nameInput.value = savedName;
  (nameInput._listeners.change || []).forEach(function (fn) { fn({ target: nameInput, currentTarget: nameInput }); });
  sheetEl().querySelector('[data-modal-act="1"]').click();
  check('footings proposal: name saved again', (A2S.store.getProject('p-flag').analysis.designSettings || {}).engineerName === savedName);
  r.root.querySelector('[data-proposal-open]').click();
  sheetEl().querySelector('[data-proposal-accept]').click();
  check('footings proposal: accept saves the decision', (A2S.store.getProject('p-flag').analysis.transferProposal.decisions.TC1 || {}).status === 'accepted');
  check('footings proposal: accepted point is shown as accepted', sheetHTML().indexOf('ACCEPTED') !== -1);
  check('footings proposal: modal reopens after a decision', openSheets().length === 1);
  sheetEl().querySelector('[data-proposal-reject]').click();
  check('footings proposal: reject without a reason is refused', r.toasts.some(function (t) { return t.indexOf('Give a reason') !== -1; }));
  const rejBtn = sheetEl().querySelector('[data-proposal-reject]');
  const rejId = rejBtn.getAttribute('data-proposal-reject');
  sheetEl().querySelector('[data-reject-reason="' + rejId + '"]').value = 'TEST REASON';
  rejBtn.click();
  check('footings proposal: reject with a reason saves', (A2S.store.getProject('p-flag').analysis.transferProposal.decisions[rejId] || {}).status === 'rejected');
  check('footings proposal: rejected point records the reason', (A2S.store.getProject('p-flag').analysis.transferProposal.decisions[rejId] || {}).reason === 'TEST REASON');
  sheetEl().querySelector('[data-proposal-accept-all]').click();
  check('footings proposal: accept-all resolves every point', Object.keys(A2S.store.getProject('p-flag').analysis.transferProposal.decisions).length === 19);
  closeTopSheet();
  // Reset: the decisions were the test's, not the engineer's.
  const freshProposal = A2S.store.getProject('p-flag');
  freshProposal.analysis.transferProposal = { decisions: {} };
  A2S.store.saveProject(freshProposal);
}

console.log('\n== Lateral route (Phase H3) ==');
{
  const html = renderRoute('app/project/:id/lateral', 'p-flag');
  check('lateral: route renders without throwing', html.length > 1000);
  check('lateral: stepper shows Lateral live', html.indexOf('Lateral — live') !== -1);
  check('lateral: stepper links to Footings', html.indexOf('/footings') !== -1);
  check('lateral: Sb input present (required, no default)', html.indexOf('Site wind factor Sb') !== -1);
  check('lateral: blocked without Sb', html.indexOf('Lateral check blocked') !== -1);
  check('lateral: shear-wall designation present', html.indexOf('Shear walls — engineer-designated') !== -1);
  check('lateral: no wall is designated by default', html.indexOf('No shear walls designated') !== -1);
  check('lateral: seismic note present', html.indexOf('Seismic — note only') !== -1);
  check('lateral: seismic note says no code value exists', html.indexOf('No Nigerian design code gives') !== -1);
}
{
  // Piece 3: the 101 checkboxes leave the page — designation happens
  // in a modal with a search box.
  const r = renderRouteCtx('app/project/:id/lateral', 'p-flag');
  check('lateral modal: no wall checkboxes on the page', r.root.querySelectorAll('[data-wall]').length === 0);
  check('lateral modal: Designate button shows the wall count', r.html.indexOf('Designate shear walls (101 walls)') !== -1);
  r.root.querySelector('[data-designate-walls]').click();
  check('lateral modal: designation modal opens', openSheets().length === 1);
  check('lateral modal: search box present', sheetHTML().indexOf('Search walls') !== -1);
  check('lateral modal: all 101 walls listed', sheetEl().querySelectorAll('[data-wall]').length === 101);
  const search = sheetEl().querySelector('[data-wall-search]');
  search.value = 'WALL-0-3';
  (search._listeners.input || []).forEach(function (fn) { fn({ target: search }); });
  const visible = sheetEl().querySelectorAll('[data-search]').filter(function (row) { return row.style.display !== 'none'; });
  check('lateral modal: search narrows to the one matching wall', visible.length === 1);
  const cb = sheetEl().querySelector('[data-wall="0:3"]');
  cb.checked = true;
  (cb._listeners.change || []).forEach(function (fn) { fn({ currentTarget: cb }); });
  check('lateral modal: toggling a wall saves it', (A2S.store.getProject('p-flag').analysis.shearWalls || []).length === 1);
  check('lateral modal: modal stays open after a toggle', openSheets().length === 1);
  check('lateral modal: thickness input appears for the designated wall', !!sheetEl().querySelector('[data-wall-field="0:3:thicknessMm"]'));
  closeTopSheet();
  check('lateral modal: page shows the designated wall', renderRoute('app/project/:id/lateral', 'p-flag').indexOf('1 shear wall(s) designated') !== -1);
  // Reset: the designation was the test's, not the engineer's.
  const fp = A2S.store.getProject('p-flag');
  fp.analysis.shearWalls = [];
  A2S.store.saveProject(fp);
}
{
  // A designated wall with wind set opens in its own modal.
  // Store-fresh: the in-memory flagship is stale, and saving it would
  // wipe the engineer name the beams test saved.
  const wallFresh = A2S.store.getProject('p-flag');
  const savedDS = wallFresh.analysis.designSettings;
  const savedWind = wallFresh.analysis.settings.wind;
  wallFresh.analysis.settings.wind = { speedMs: 40, source: 'BS 6399-2 map', notGoverning: false };
  wallFresh.analysis.designSettings = Object.assign({}, wallFresh.analysis.designSettings, { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', windSb: 1.0, windAltitudeM: 0, windCpeW: 0.7, windCpeL: -0.3 });
  wallFresh.analysis.shearWalls = [{ id: 'WALL-0-3', floorIndex: 0, wallIndex: 3, x1: 0, y1: 0, x2: 5, y2: 0, thicknessMm: 225, axialKN: 0 }];
  A2S.store.saveProject(wallFresh);
  const r2 = renderRouteCtx('app/project/:id/lateral', 'p-flag');
  check('lateral wall: designated wall is listed as a row', r2.root.querySelectorAll('[data-wall-card]').length === 1);
  r2.root.querySelector('[data-wall-card]').click();
  check('lateral wall: wall row opens the shear-wall modal directly', openSheets().length === 1);
  check('lateral wall: modal shows the wall checks', sheetHTML().indexOf('✓ PASS') !== -1 || sheetHTML().indexOf('✗ FAIL') !== -1);
  // DD2 (2 Jan 2027) — shear walls have no Detail sheet, so the
  // full calculation stays in the modal behind the same tap; the
  // traced steps moved from the old "Full steps" block to the flat
  // "Traced steps" list inside it.
  check('lateral wall: modal shows the traced steps', sheetHTML().indexOf('Traced steps') !== -1);
  check('lateral wall: modal names the end-zone steel', sheetHTML().indexOf('end-zone steel') !== -1);
  closeTopSheet();
  // A wall row opens a modal now, so there is no selection to
  // clear — the panel shows Nothing selected with no row tapped.
  check('lateral wall: panel shows Nothing selected with no row tapped', r2.html.indexOf('Nothing selected') !== -1);
  // Reset the wind, Sb and designation the test set.
  const wallReset = A2S.store.getProject('p-flag');
  wallReset.analysis.designSettings = savedDS;
  wallReset.analysis.settings.wind = savedWind;
  wallReset.analysis.shearWalls = [];
  A2S.store.saveProject(wallReset);
}

console.log('\n== Footings route (Phase D) — live at the 150 kN/m² test bearing pressure ==');
{
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(flagship);
  const html = renderRoute('app/project/:id/footings', 'p-flag');
  check('footings live: route renders without throwing', html.length > 1000);
  check('footings live: summary shows 22 of 22 pass', html.indexOf('22 of 22 pass') !== -1);
  // Full-run state (beams design settings applied): the worst footing
  // by ratio is C9, not C2 — C2 was worst only with default settings.
  check('footings live: worst footing C9 listed', html.indexOf('Footing C9') !== -1);
  check('footings live: H3 foundations card present', html.indexOf('Foundations (Phase H3)') !== -1);
  check('footings live: footing-type choice per column present', html.indexOf('Footing type — ground-floor columns') !== -1);
  check('footings live: pile capacity input present (required, no default)', html.indexOf('Pile capacity (kN)') !== -1);
  check('footings live: footings by type shown (22 pad by default)', html.indexOf('22 pad') !== -1);
  // Piece 3: the footing cards live in modals now — the page is a list.
  check('footings live: page has no footing card inline (cards are in modals)', html.indexOf('Pad footing plan') === -1);
  check('footings live: failing hidden by default — Failed filter counts 0', html.indexOf('Failed (0)') !== -1);
  check('footings live: passing counted', html.indexOf('Passing (22)') !== -1);
  // Z=3 SLAB-LEVEL RULE (31 Dec 2026): the before total is now 3866.2
  // (was 3592.9) and the unresolved transfer is 4566 kN rounded (was
  // 4880.5) — the first-floor load now reaches the footings through the
  // z=3 ceiling, so less is stranded on transfer columns. The totals
  // live in the proposal modal now — checked in the block below.
  check('footings live: transfer proposal button present with count', html.indexOf('Transfer proposal (19)') !== -1);
  check('footings live: no ASSUMED badge (source is a soil report)', html.indexOf('ASSUMED — treat as unverified') === -1);
  check('footings live: back to Slabs', html.indexOf('Back to Slabs') !== -1);
}

{
  const r = renderRouteCtx('app/project/:id/footings', 'p-flag');
  check('footings live modal: rows are bound (5 worst + 0 failing)', r.root.querySelectorAll('[data-member]').length === 5);
  r.root.querySelector('[data-filter="all"]').click();
  check('footings live modal: All filter lists all 22 footings', r.root.querySelectorAll('[data-member]').length === 27, 'got ' + r.root.querySelectorAll('[data-member]').length);
  const footKey = r.root.querySelector('.a2s-worst-row').getAttribute('data-member');
  r.root.querySelector('.a2s-worst-row').click();
  check('footings live modal: worst row opens the footing modal directly', openSheets().length === 1);
  check('footings live modal: worst footing is C9', sheetHTML().indexOf('Footing C9') !== -1);
  check('footings live modal: card draws the plan with bars', sheetHTML().indexOf('Pad footing plan') !== -1);
  check('footings live modal: card draws the section', sheetHTML().indexOf('Pad footing section') !== -1);
  // DD2 (2 Jan 2027, spec F) — the Checks modal is SHORT now: it
  // states the verdict and links to the member's Detail sheet,
  // where the bearing check, the checks table and the traced steps
  // live. The content moved, it was not removed — the sheet is
  // asserted below, after this modal closes.
  check('footings live modal: SHORT — no checks table repeated', sheetHTML().indexOf('a2s-checks') === -1);
  check('footings live modal: SHORT — no traced steps repeated', sheetHTML().indexOf('Full steps') === -1 && sheetHTML().indexOf('Traced steps') === -1);
  check('footings live modal: links to the full calculation on Detailing', sheetHTML().indexOf('data-wb-goto-detail') !== -1);
  check('footings live modal: card shows the two-thirds band note', sheetHTML().indexOf('central band') !== -1);
  check('footings live modal: no edit form in the modal (§3.26)', sheetHTML().indexOf('Edit this footing') === -1);
  closeTopSheet();
  // DD2 — reopen the footing modal and follow its link to the
  // Detail sheet, where the bearing check now lives.
  r.root.querySelector('.a2s-worst-row').click();
  sheetEl().querySelector('[data-wb-goto-detail]').click();
  renderRouteCtx('app/project/:id/detailing', 'p-flag');
  check('footings detail sheet: one sheet open (modal closed, sheet opened)', openSheets().length === 1);
  check('footings detail sheet: card shows the bearing check', sheetHTML().indexOf('Bearing pressure') !== -1);
  check('footings detail sheet: checks table has PASS/FAIL words', sheetHTML().indexOf('✓ PASS') !== -1);
  check('footings detail sheet: traced steps shown', sheetHTML().indexOf('Traced steps') !== -1);
  sheetEl().querySelector('[data-modal-act="1"]').click();
  check('footings detail sheet: Close dismisses the sheet', openSheets().length === 0);
  // Proposal totals live in the proposal modal now.
  r.root.querySelector('[data-proposal-open]').click();
  check('footings live modal: proposal totals show the before/after', sheetHTML().indexOf('3771.8') !== -1 && sheetHTML().indexOf('4471.6') !== -1);
  closeTopSheet();
  // A row tap opens a modal now, so there is no selection to clear
  // — the panel shows Nothing selected with no row tapped.
  const rf = renderRouteCtx('app/project/:id/footings', 'p-flag');
  check('footings live panel: panel shows Nothing selected with no row tapped', rf.html.indexOf('Nothing selected') !== -1);
}

console.log('\n== Footings route (Phase D) — assumed bearing pressure is flagged ==');
{
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'assumed', bearingSourceNote: '' };
  A2S.store.saveProject(flagship);
  const html = renderRoute('app/project/:id/footings', 'p-flag');
  check('footings assumed: ASSUMED flag appears', html.indexOf('ASSUMED') !== -1);
  check('footings assumed: the flag says to treat it as unverified', html.indexOf('treat as unverified') !== -1);
  // Restore the soil-report settings for the Loads checks below.
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(flagship);
}

console.log('\n== Stairs route (Phase E) — blocked, no storey height ==');
{
  // No storey height: the stair design is blocked, the message names
  // it, and no stair card is drawn — but the stepper shows Stairs live.
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(flagship);
  const html = renderRoute('app/project/:id/stairs', 'p-flag');
  check('stairs: route renders without throwing', html.length > 1000);
  check('stairs: stepper shows Stairs live', html.indexOf('Stairs — live') !== -1);
  check('stairs: the current step is Stairs (no self-link on its own page)', html.indexOf('aria-current="step">✓ Stairs — live') !== -1);
  check('stairs: blocked message names the missing storey height', html.indexOf('needs storey height') !== -1);
  check('stairs: blocked panel says the drawing is 2D plans', html.indexOf('2D plans') !== -1);
  check('stairs: no invented height — the page says so', html.indexOf('never invents a storey height') !== -1);
  // Piece 3: the storey-height input lives in the Design settings
  // modal — the page shows a one-line status instead.
  check('stairs: storey-height input is NOT inline (it lives in Design settings)', html.indexOf('Storey height — floor to floor') === -1);
  check('stairs: storey-height status line is shown', html.indexOf('Storey height') !== -1);
  check('stairs: no stair card is drawn while blocked', html.indexOf('Side elevation') === -1);
  // Piece 2: the beams page no longer repeats other pages' status —
  // no Stairs line on the beams page any more.
  const beams = renderRoute('app/project/:id/beams', 'p-flag');
  check('beams: no Stairs line on the beams page', beams.indexOf('needs storey height') === -1);
}

{
  const r = renderRouteCtx('app/project/:id/stairs', 'p-flag');
  r.root.querySelector('[data-design-settings]').click();
  // Removal Worker B (1 Jan 2027, §3.27) — the storey-height
  // override is gone from Design settings (Loads owns heights);
  // the maximum stair waist stays.
  check('stairs settings: storey-height input NOT in the modal', sheetHTML().indexOf('Storey height — floor to floor') === -1);
  check('stairs settings: maximum stair waist stays', sheetHTML().indexOf('Maximum stair waist (mm)') !== -1);
  check('stairs settings: engineer name field present', sheetHTML().indexOf('Engineer name') !== -1);
  check('stairs settings: must-verify flagged', sheetHTML().indexOf('Must verify') !== -1);
  closeTopSheet();
}

console.log('\n== Stairs route (Phase E) — live at the 3000 mm test storey height ==');
{
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', storeyHeightMm: 3000 };
  A2S.store.saveProject(flagship);
  const html = renderRoute('app/project/:id/stairs', 'p-flag');
  check('stairs live: route renders without throwing', html.length > 1000);
  check('stairs live: summary shows 0 of 6 pass', html.indexOf('0 of 6 flights pass') !== -1);
  check('stairs live: worst flight ST1-F1 listed', html.indexOf('ST1-F1') !== -1);
  check('stairs live: worst ratio shown', html.indexOf('1.72') !== -1 || html.indexOf('1.717') !== -1);
  check('stairs live: card shows the riser and going', html.indexOf('riser 177') !== -1 && html.indexOf('going 240') !== -1);
  check('stairs live: geometry failure is named in words', html.indexOf('too steep for its height') !== -1);
  check('stairs live: deflection failure is named in words', html.indexOf('deflect too much') !== -1);
  // Piece 3: the stair cards live in modals now — the page is a list.
  check('stairs live: page has no stair card inline (cards are in modals)', html.indexOf('Side elevation') === -1);
  // Removal Worker B (1 Jan 2027, §3.27) — the Reconciliation with
  // Phase A card is gone with the storey-height override.
  check('stairs live: reconciliation card gone', html.indexOf('Reconciliation with the Phase A loads') === -1 && html.indexOf('does NOT resolve') === -1);
  // Piece 3: transverse-landing, ×1.15, engineer name and
  // must-verify live in the member modal / settings modal now.
  check('stairs live: storey height is shown on the card', html.indexOf('Storey height 3000 mm') !== -1);
  check('stairs live: back to Footings', html.indexOf('Back to Footings') !== -1);
}
{
  const r = renderRouteCtx('app/project/:id/stairs', 'p-flag');
  check('stairs live modal: rows are bound (3 worst + 2 failing on this floor)', r.root.querySelectorAll('[data-member]').length === 5, 'got ' + r.root.querySelectorAll('[data-member]').length);
  const stairKey = r.root.querySelector('.a2s-worst-row').getAttribute('data-member');
  r.root.querySelector('.a2s-worst-row').click();
  check('stairs live modal: worst row opens the stair modal directly', openSheets().length === 1);
  check('stairs live modal: worst row opens the right stair', sheetHTML().indexOf('ST1-F1 — Stair flight') !== -1);
  check('stairs live modal: card draws the stair side elevation', sheetHTML().indexOf('Side elevation') !== -1);
  check('stairs live modal: card draws the waist cross-section', sheetHTML().indexOf('1 m strip cross-section') !== -1);
  check('stairs live modal: card shows the effective span and trial waist', sheetHTML().indexOf('effective span 4.01 m') !== -1 && sheetHTML().indexOf('trial waist 225 mm') !== -1);
  check('stairs live modal: Fix-it buttons present with text labels', sheetHTML().indexOf('Thicken the waist to 225 mm') !== -1);
  // DD2 (2 Jan 2027, spec F) — the Checks modal is SHORT now: it
  // states the verdict and links to the member's Detail sheet,
  // where the checks table and traced steps live. The content
  // moved, it was not removed — the sheet is asserted below, after
  // this modal closes.
  check('stairs live modal: SHORT — no checks table repeated', sheetHTML().indexOf('a2s-checks') === -1);
  check('stairs live modal: SHORT — no traced steps repeated', sheetHTML().indexOf('Full steps') === -1 && sheetHTML().indexOf('Traced steps') === -1);
  check('stairs live modal: links to the full calculation on Detailing', sheetHTML().indexOf('data-wb-goto-detail') !== -1);
  check('stairs live modal: no edit form in the modal (§3.26)', sheetHTML().indexOf('Edit this flight') === -1);
  check('stairs live modal: transverse landing is listed as not designed', sheetHTML().indexOf('NOT designed in this phase') !== -1);
  check('stairs live modal: the ×1.15 enhancement is stated as not applied', sheetHTML().indexOf('NOT applied') !== -1);
  closeTopSheet();
  // DD2 (2 Jan 2027, spec F) — reopen the stair modal and follow
  // its link to the Detail sheet, where the checks table and the
  // traced steps now live.
  r.root.querySelector('.a2s-worst-row').click();
  sheetEl().querySelector('[data-wb-goto-detail]').click();
  renderRouteCtx('app/project/:id/detailing', 'p-flag');
  check('stairs detail sheet: one sheet open (modal closed, sheet opened)', openSheets().length === 1);
  check('stairs detail sheet: checks table has PASS/FAIL words', sheetHTML().indexOf('✓ PASS') !== -1 && sheetHTML().indexOf('✗ FAIL') !== -1);
  check('stairs detail sheet: traced steps shown', sheetHTML().indexOf('Traced steps') !== -1);
  sheetEl().querySelector('[data-modal-act="1"]').click();
  check('stairs detail sheet: Close dismisses the sheet', openSheets().length === 0);
  r.root.querySelector('[data-design-settings]').click();
  check('stairs live settings: engineer name field present', sheetHTML().indexOf('Engineer name') !== -1);
  check('stairs live settings: must-verify flagged', sheetHTML().indexOf('Must verify') !== -1);
  closeTopSheet();
  // A row tap opens a modal now, so there is no selection to clear
  // — the panel shows Nothing selected with no row tapped.
  const rst = renderRouteCtx('app/project/:id/stairs', 'p-flag');
  check('stairs live panel: panel shows Nothing selected with no row tapped', rst.html.indexOf('Nothing selected') !== -1);
}
{
  // Reset to the bearing-only settings the later sections expect.
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(flagship);
}

console.log('\n== Roof route (Phase F) — blocked, no pitch ==');
{
  // No pitch: the timber roof is blocked, the message names the
  // pitch, and no truss is drawn — but the stepper shows Roof live
  // and the withdrawn-code warning is still shown.
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', storeyHeightMm: 3000 };
  A2S.store.saveProject(flagship);
  const html = renderRoute('app/project/:id/roof', 'p-flag');
  check('roof: route renders without throwing', html.length > 1000);
  check('roof: stepper shows Roof live', html.indexOf('Roof — live') !== -1);
  check('roof: the current step is Roof (no self-link on its own page)', html.indexOf('aria-current="step">✓ Roof — live') !== -1);
  check('roof: withdrawn-code warning is prominent', html.indexOf('were WITHDRAWN in 2009/2010') !== -1 && html.indexOf('NOT the current code') !== -1);
  check('roof: joints are stated as fabricator-designed, not designed here', html.indexOf('NOT designed here') !== -1);
  check('roof: blocked message names the missing pitch', html.indexOf('Roof design is blocked') !== -1 && html.indexOf('pitch') !== -1);
  check('roof: no truss is drawn while blocked', html.indexOf('Truss elevation') === -1);
  // Piece 3: pitch, covering, wind and the engineer name live in the
  // Roof settings modal now — the page only has the button.
  check('roof: pitch input is NOT inline (it lives in Roof settings)', html.indexOf('Pitch (degrees) — required') === -1);
  check('roof: back to Stairs', html.indexOf('Back to Stairs') !== -1);
  // Phase G: the Report step is live, so the roof page links on to it
  // (the old "Report is coming next (Phase G)" placeholder is gone).
  check('roof: Report step is live — Continue to Report link present', html.indexOf('Continue to Report') !== -1 && html.indexOf('/report') !== -1);
  check('roof: no Phase G placeholder text remains', html.indexOf('Report is coming next') === -1);
  // Piece 2: the beams page no longer repeats other pages' status —
  // no Roof line on the beams page any more.
  const beams = renderRoute('app/project/:id/beams', 'p-flag');
  check('beams: no Roof line on the beams page', beams.indexOf('needs pitch') === -1 && beams.indexOf('13 of 13 truss members pass') === -1);
}

{
  const r = renderRouteCtx('app/project/:id/roof', 'p-flag');
  r.root.querySelector('[data-roof-settings]').click();
  check('roof settings: modal opens', openSheets().length === 1);
  check('roof settings: pitch input present and marked required', sheetHTML().indexOf('Pitch (degrees) — required') !== -1);
  check('roof settings: pitch standard stated beside it, no default', sheetHTML().indexOf('Standard: 15–45° (BS 5268-3). No default') !== -1);
  check('roof settings: covering select present with the Nigerian standard stated', sheetHTML().indexOf('long-span aluminium 0.55 mm, 0.019 kN/m² (Nigerian-typical, verified)') !== -1);
  check('roof settings: UK tile weights are flagged as UK references', sheetHTML().indexOf('UK tile/slate weights are UK references') !== -1);
  check('roof settings: wind section is shared with Phase A', sheetHTML().indexOf('Wind — shared with the Phase A wind setting') !== -1);
  check('roof settings: engineer name field present', sheetHTML().indexOf('Engineer name') !== -1);
  closeTopSheet();
}

console.log('\n== Roof route (Phase F) — live at pitch 22.5 deg ==');
{
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', storeyHeightMm: 3000, pitchDeg: 22.5 };
  A2S.store.saveProject(flagship);
  const html = renderRoute('app/project/:id/roof', 'p-flag');
  check('roof live: route renders without throwing', html.length > 1000);
  check('roof live: summary shows timber truss, Fink type', html.indexOf('Timber truss — fink') !== -1);
  check('roof live: summary shows 48 trusses', html.indexOf('48 trusses') !== -1);
  check('roof live: summary shows the span wall-plate to wall-plate', html.indexOf('10.05 m wall-plate to wall-plate') !== -1);
  check('roof live: summary shows 13 of 13 members pass', html.indexOf('13 of 13 truss members pass') !== -1 || html.indexOf('13 of 13') !== -1);
  check('roof live: summary shows the computed build-up', html.indexOf('Computed dead build-up') !== -1 && html.indexOf('0.341 kN/m²') !== -1);
  check('roof live: apply-buildup button offered', html.indexOf('Apply the computed build-up (0.341 kN/m²) to the loads') !== -1);
  check('roof live: truss elevation svg drawn', html.indexOf('Truss elevation (to scale along the span)') !== -1);
  check('roof live: elevation states the span, rise, pitch, count and spacing', html.indexOf('span 10.05 m · rise 2.081 m · pitch 22.5° · 48 trusses at 602 mm centres') !== -1);
  check('roof live: member forces are labelled TENSION/COMPRESSION in words', html.indexOf('COMPRESSION') !== -1 && html.indexOf('TENSION') !== -1);
  check('roof live: worst member AP1 listed', html.indexOf('AP1') !== -1);
  // Piece 3: the member cards live in modals now.
  check('roof live: page has no member card inline (cards are in modals)', html.indexOf('Edit this member') === -1);
  check('roof live: no Fix-it offered on a passing roof (nothing to fix)', html.indexOf('Use a deeper section') === -1 && html.indexOf('Accept as-is') === -1);
  check('roof live: bearing check shown', html.indexOf('Bearing at the wall plate') !== -1);
  check('roof live: deflection check shown', html.indexOf('Truss deflection') !== -1);
  check('roof live: bracing requirements stated with the source', html.indexOf('BS 5268-3 Annex A') !== -1);
  check('roof live: holding-down straps stated', html.indexOf('30×2.5') !== -1);
  check('roof live: stepped-outline flag is shown', html.indexOf('Stepped outline') !== -1);
  // Piece 3: must-verify lives in the Roof settings modal now.
  check('roof live: no sideways-scroll trap (no fixed wide table)', html.indexOf('a2s-checks') === -1);
  // Piece 2: the beams page no longer repeats other pages' status —
  // no Roof line on the beams page any more.
  const beams = renderRoute('app/project/:id/beams', 'p-flag');
  check('beams: no Roof line on the beams page (live)', beams.indexOf('13 of 13 truss members pass') === -1 && beams.indexOf('48 trusses') === -1);
  // Reset to the bearing-only settings the Loads section expects.
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(flagship);
}
{
  // The section above reset to bearing-only settings — restore the
  // live roof settings for this block, then reset again afterwards.
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', storeyHeightMm: 3000, pitchDeg: 22.5 };
  A2S.store.saveProject(flagship);
  const r = renderRouteCtx('app/project/:id/roof', 'p-flag');
  check('roof live modal: rows are bound (3 worst + 0 failing)', r.root.querySelectorAll('[data-member]').length === 3);
  r.root.querySelector('[data-filter="all"]').click();
  check('roof live modal: All filter lists the 13 members + 3 purlins', r.root.querySelectorAll('[data-member]').length === 19, 'got ' + r.root.querySelectorAll('[data-member]').length);
  const rows = r.root.querySelectorAll('[data-member]');
  let ap1 = null;
  let purlin = null;
  rows.forEach(function (b) {
    const k = b.getAttribute('data-member');
    if (k.indexOf('AP1') !== -1) ap1 = b;
    if (k.indexOf('roof-purlin:') === 0) purlin = b;
  });
  check('roof live modal: AP1 row is listed', !!ap1);
  const ap1Key = ap1.getAttribute('data-member');
  ap1.click();
  check('roof live modal: member row opens the member modal directly', openSheets().length === 1);
  check('roof live modal: member row opens the right member', sheetHTML().indexOf('AP1 — Truss member') !== -1);
  check('roof live modal: worst ratio shown', sheetHTML().indexOf('0.989') !== -1);
  check('roof live modal: checks table has PASS/FAIL words', sheetHTML().indexOf('✓ PASS') !== -1);
  // DD2 (2 Jan 2027) — roof members have no Detail sheet, so the
  // full calculation stays in the modal behind the same tap; the
  // traced steps moved from the old "Full steps" block to the flat
  // "Traced steps" list inside it.
  check('roof live modal: full calculation behind a tap', sheetHTML().indexOf('Show the full calculation') !== -1);
  check('roof live modal: traced steps shown', sheetHTML().indexOf('Traced steps') !== -1);
  check('roof live modal: no edit form in the modal (§3.26)', sheetHTML().indexOf('Edit this member') === -1);
  closeTopSheet();
  check('roof live modal: a purlin row is listed', !!purlin);
  const purlinKey = purlin.getAttribute('data-member');
  purlin.click();
  check('roof live modal: purlin row opens the purlin modal directly', openSheets().length === 1);
  check('roof live modal: purlin modal has the purlin checks', sheetHTML().indexOf('Purlin at joint') !== -1 && (sheetHTML().indexOf('✓ PASS') !== -1 || sheetHTML().indexOf('✗ FAIL') !== -1));
  closeTopSheet();
  r.root.querySelector('[data-roof-settings]').click();
  check('roof live settings: must-verify flagged', sheetHTML().indexOf('Must verify') !== -1);
  closeTopSheet();
  // A row tap opens a modal now, so there is no selection to clear
  // — the panel shows Nothing selected with no row tapped.
  const rr = renderRouteCtx('app/project/:id/roof', 'p-flag');
  check('roof live panel: panel shows Nothing selected with no row tapped', rr.html.indexOf('Nothing selected') !== -1);
  // Reset to the bearing-only settings the Loads section expects.
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(flagship);
}

console.log('\n== Loads route (Phase B updates) ==');
{
  // Piece 3: one route, segmented control — Inputs | Takedown.
  const r = renderRouteCtx('app/project/:id/loads', 'p-flag');
  check('loads: route renders without throwing', r.html.length > 1000);
  check('loads: stepper shows Beams and Columns live', r.html.indexOf('Beams — live') !== -1 && r.html.indexOf('Columns — live') !== -1);
  check('loads: segmented control offers Inputs and Takedown', r.html.indexOf('data-loads-view="inputs"') !== -1 && r.html.indexOf('data-loads-view="takedown"') !== -1);
  check('loads: Inputs view is shown by default', r.html.indexOf('Confirm loads') !== -1);
  check('loads: Inputs view hides the takedown cards', r.html.indexOf('a2s-col-card') === -1);
  check('loads: Inputs view hides the transfer cards', r.html.indexOf('Transfer beams — Phase B') === -1);
  check('loads: Inputs status card shows the precise unresolved transfer', r.html.indexOf('4471.56 kN') !== -1);
  // Removal Worker B (1 Jan 2027, §3.25) — the three read-only
  // code tables have no buttons or cards any more: they are fixed
  // by code and never edited. (The ⓘ buttons that opened them in
  // modals are gone with the cards.)
  check('loads: no code-table buttons on the Inputs view', r.root.querySelectorAll('[data-info]').length === 0 && r.html.indexOf('Show the imposed') === -1 && r.html.indexOf('Show the combinations') === -1 && r.html.indexOf('Show the Table 2') === -1);
  // Takedown view: totals card, filterable rows — the transfer
  // cards are gone whole (§3.25: transfer beams belong on Beams,
  // transfer columns on Footings, the method note in help).
  r.root.querySelector('[data-loads-view="takedown"]').click();
  const td = r.root.innerHTML;
  check('loads: Takedown view shows the totals card', td.indexOf('Totals') !== -1);
  check('loads: Takedown view lists column, beam and panel rows', r.root.querySelectorAll('[data-take]').length === 70, 'got ' + r.root.querySelectorAll('[data-take]').length + ' (was 69 — the ground floor now has 21 panels, not 20: the PARKING bay adds one panel row, 1 Jan 2027 plan-drawing fix)');
  check('loads: transfer beams card gone', td.indexOf('Transfer beams — Phase B') === -1);
  check('loads: transfer-columns card gone', td.indexOf('Transfer columns — Phase D') === -1);
  check('loads: no transfer-proposal link on Loads', td.indexOf('Review the proposal on the Footings page') === -1);
  check('loads: no Method note card', td.indexOf('Method note') === -1);
  check('loads: unresolved items listed inline, not behind a chip', td.indexOf('Unresolved — loads with no path (') !== -1 && r.root.querySelectorAll('[data-unresolved]').length === 0);
  // Stair-geometry correction (31 Dec 2026): the before total is now
  // 3771.77 kN (was 3866.20) and the unresolved transfer 4471.56 kN
  // (was 4565.99). The precise 4471.56 kN is in the Inputs status
  // card (checked above); the transfer totals now live on the
  // Footings page, not on Loads.
  check('loads: pipeline step link to Beams stays', td.indexOf('Continue to Beams') !== -1);
  // A takedown row opens its full traced breakdown directly in a
  // modal (Removal Worker B, 1 Jan 2027, §5.1 SURFACE) — the
  // properties panel is the extra step, not the way in.
  const takeRows = r.root.querySelectorAll('[data-take]');
  let colRow = null;
  let beamRow = null;
  let panelRow = null;
  takeRows.forEach(function (b) {
    const k = b.getAttribute('data-take');
    if (!colRow && k.indexOf('column:') === 0) colRow = b;
    if (!beamRow && k.indexOf('beam:') === 0) beamRow = b;
    if (!panelRow && k.indexOf('panel:') === 0) panelRow = b;
  });
  const colKey = colRow.getAttribute('data-take');
  colRow.click();
  check('loads: column row opens the column modal directly', openSheets().length === 1);
  check('loads: non-reducible Qk shown on column cards', sheetHTML().indexOf('non-reducible') !== -1);
  check('loads: column modal shows how it was worked out', sheetHTML().indexOf('How was this worked out?') !== -1);
  closeTopSheet();
  beamRow.click();
  check('loads: beam row opens the beam modal directly', openSheets().length === 1);
  check('loads: beam modal shows the reactions', sheetHTML().indexOf('Reaction L (service)') !== -1);
  check('loads: beam modal states the pattern loading', sheetHTML().indexOf('Pattern loading') !== -1);
  closeTopSheet();
  const panelKey = panelRow.getAttribute('data-take');
  panelRow.click();
  check('loads: panel row opens the panel modal directly', openSheets().length === 1);
  check('loads: panel modal shows the panel service load', sheetHTML().indexOf('Panel service load') !== -1);
  closeTopSheet();
  // The unresolved items are listed inline on the takedown page
  // (§3.25) — no chip, no modal. The inline list names the
  // transfer loads.
  check('loads: inline unresolved list names the transfer loads', td.indexOf('Transfer loads') !== -1);
  // Confirming the loads works from the Inputs footer.
  const prevConf = (A2S.store.getProject('p-flag').analysis || {}).confirmation;
  r.root.querySelector('[data-loads-view="inputs"]').click();
  r.root.querySelector('[data-act="confirm-loads"]').click();
  check('loads: confirm toasts', r.toasts.some(function (t) { return t.indexOf('Loads confirmed') !== -1; }));
  check('loads: confirm records the confirmation', !!(A2S.store.getProject('p-flag').analysis.confirmation || {}).fingerprint);
  const freshLoads = A2S.store.getProject('p-flag');
  freshLoads.analysis.confirmation = prevConf;
  A2S.store.saveProject(freshLoads);
  // A takedown row opens a modal now, so there is no selection to
  // clear — the panel shows Nothing selected with no row tapped.
  const rl = renderRouteCtx('app/project/:id/loads', 'p-flag');
  check('loads: panel shows Nothing selected with no row tapped', rl.html.indexOf('Nothing selected') !== -1);
}

console.log('\n== Detailing route (Phase H2) ==');
{
  // Bearing pressure is set (footings live); no storey height, so
  // stairs are blocked here — the BBS says so instead of inventing
  // stair steel. Exact totals are pinned in verify-bbs.mjs; here
  // the route structure is asserted.
  const html = renderRoute('app/project/:id/detailing', 'p-flag');
  check('detailing: route renders without throwing', html.length > 1000);
  check('detailing: stepper shows Detailing live', html.indexOf('Detailing — live') !== -1);
  check('detailing: the current step is Detailing (no self-link on its own page)', html.indexOf('aria-current="step">✓ Detailing — live') !== -1);
  check('detailing: stepper shows Report live after Detailing', html.indexOf('Report — live') !== -1);
  check('detailing: BBS totals card present', html.indexOf('Bar bending schedule — whole project') !== -1);
  check('detailing: totals show total steel in kg', html.indexOf('Total steel') !== -1 && html.indexOf('kg') !== -1);
  check('detailing: totals table has bar sizes', html.indexOf('R8') !== -1 && html.indexOf('Y16') !== -1);
  // DD1 (2 Jan 2027, spec B plain-short) — the one inline section
  // preview is GONE: a full detail sheet on the page by default is
  // the long version, and the long version lives behind an explicit
  // tap. The sheet moved to its one home (the member's own row,
  // one tap away — see verify-dd-w1.cjs B2b/B6). The old "exactly
  // one preview" pin is replaced by the no-preview pins below (not
  // deleted: zero previews on the page, not one, not many).
  check('detailing: NO section preview is drawn inline (plain-short — the sheet lives on its member row)', (html.match(/Detail sheet/g) || []).length === 0 && html.indexOf('Section — ') === -1);
  check('detailing: FAILED members are flagged in words', html.indexOf('✗ FAILED') !== -1);
  check('detailing: TO CONFIRM lines live in the sheets, not on the list page', html.indexOf('TO CONFIRM') === -1);
  check('detailing: sheet rows are listed (member, verdict, weight, bar lines)', html.indexOf('data-detail-sheet=') !== -1 && html.indexOf('bar line(s)') !== -1);
  // DD1 (2 Jan 2027, spec B + D) — the short plain summary leads
  // the page (headline numbers only); the long explanation and the
  // notes live behind explicit taps; every row states the section
  // and the bars provided; the flagged gaps are stated on the page.
  check('detailing: short plain summary leads the page (total steel, members, pass/fail)', html.indexOf('a2s-detail-summary') !== -1 && html.indexOf('pass,') !== -1 && html.indexOf('fail.') !== -1);
  check('detailing: long explanation is behind an explicit tap (<details>)', html.indexOf('<details') !== -1 && html.indexOf('Show the full explanation') !== -1);
  check('detailing: every member row states the bars provided', html.indexOf('bottom') !== -1 && html.indexOf('Y12') !== -1);
  check('detailing: flagged gaps stated on the page (pedestal, hooks, walls)', html.toLowerCase().indexOf('pedestal') !== -1 && html.toLowerCase().indexOf('hook') !== -1 && html.indexOf('no wall') !== -1);
  check('detailing: notes card tells the engineer to read before cutting steel', html.indexOf('read before cutting steel') !== -1);
  check('detailing: hanger-bar note present', html.indexOf('hanger bars') !== -1);
  check('detailing: stairs-blocked note present (no invented stair steel)', html.indexOf('Stairs blocked') !== -1);
  check('detailing: floor tabs present (whole + named floors)', html.indexOf('Whole project') !== -1 && html.indexOf('Ground floor') !== -1);
  check('detailing: member-type tabs present', html.indexOf('Beams (') !== -1 && html.indexOf('Columns (') !== -1 && html.indexOf('Slabs (') !== -1);
  check('detailing: Expand all / Collapse all are gone (nothing to expand on the list page)', html.indexOf('Expand all') === -1 && html.indexOf('Collapse all') === -1);
  check('detailing: print button present, printing the filtered selection', html.indexOf('Print / Save as PDF') !== -1 && html.indexOf('prints the filtered selection') !== -1);
  check('detailing: no fake PDF — the print note names Save as PDF from the browser dialog', html.indexOf('Save as PDF') !== -1);
  // Removal Worker B (1 Jan 2027, §3.31) — the BBS CSV download
  // link is gone from Detailing (downloads live on Export); the
  // totals table stays.
  check('detailing: BBS CSV link gone', html.indexOf('Download the BBS as CSV') === -1);
  check('detailing: Continue to Report', html.indexOf('Continue to Report') !== -1);
  check('detailing: Back to Roof', html.indexOf('Back to Roof') !== -1);
  // Discoverability: the Detailing tab and stepper step appear on
  // the other pages too.
  const beams = renderRoute('app/project/:id/beams', 'p-flag');
  check('beams: Detailing tab present in the project tabs', beams.indexOf('/detailing') !== -1);
  check('beams: stepper shows Detailing live', beams.indexOf('Detailing — live') !== -1);
  // Report page gains the one-line BBS summary with a link to
  // Detailing (Removal Worker B, 1 Jan 2027, §3.28 — the BBS
  // <details> section is replaced by the link).
  const reportHtml = renderRoute('app/project/:id/report', 'p-flag');
  check('report: BBS one-line summary present', reportHtml.indexOf('Bar bending schedule:') !== -1);
  check('report: BBS summary shows total steel', reportHtml.indexOf('of reinforcement in') !== -1);
  check('report: BBS summary links to Detailing', reportHtml.indexOf('/detailing') !== -1);
  check('report: BBS has no <details> section', reportHtml.indexOf('Bar bending schedule (Phase H2)') === -1);
  // Export page gains the BBS CSV card; the detail-sheets print
  // card is gone (Removal Worker B, 1 Jan 2027, §3.32).
  const exportHtml = renderRoute('app/project/:id/export', 'p-flag');
  check('export: BBS CSV card present', exportHtml.indexOf('Bar bending schedule (CSV)') !== -1);
  check('export: BBS CSV file named .csv, never .pdf', exportHtml.indexOf('-bbs.csv') !== -1);
  check('export: detail-sheets print card gone', exportHtml.indexOf('Detail sheets (print)') === -1);
  // Stage C: a sheet row opens ONE sheet in a modal (§3.10).
  const rd = renderRouteCtx('app/project/:id/detailing', 'p-flag');
  const sheetRows = rd.root.querySelectorAll('[data-detail-sheet]');
  check('detailing: sheet rows listed (200+ sheets)', sheetRows.length > 200, 'got ' + sheetRows.length);
  let beamSheet = null;
  sheetRows.forEach(function (b) { if (!beamSheet && b.getAttribute('data-detail-sheet').indexOf('beam|') === 0) beamSheet = b; });
  check('detailing: a beam sheet row is listed', !!beamSheet);
  beamSheet.click();
  check('detailing: sheet row opens ONE sheet in a modal', openSheets().length === 1);
  check('detailing: sheet modal has the SVG drawing', sheetHTML().indexOf('<svg') !== -1);
  check('detailing: sheet modal has the bar lines', sheetHTML().indexOf('a2s-bbs-line') !== -1);
  check('detailing: sheet modal has bar marks (floor-prefixed)', sheetHTML().indexOf('F0-') !== -1);
  // Curtailment is dimensioned on a beam sheet that HAS an
  // interior-support top bar. The sheet list is worst-first and the
  // worst beams (B1, B17, ...) lost their top bars at 0.87·fy
  // (1 Jan 2027: no bars fit, so there is no top bar to curtail —
  // B1 floor 0's right top line and B17 floor 0's left top line
  // are gone), so the FIRST sheet no longer carries '0.25L'.
  // Scan the beam sheets in list order for the first one that
  // dimensions it (B2 span 1), then reopen the first sheet so the
  // print checks below run on exactly the sheet they ran on.
  var curtFound = false;
  (function () {
    var rows = [];
    sheetRows.forEach(function (b) { if (b.getAttribute('data-detail-sheet').indexOf('beam|') === 0) rows.push(b); });
    for (var i = 0; i < rows.length && !curtFound; i++) {
      // Close with the sheet's Close action (action 1), NOT
      // closeTopSheet(): that clicks action 0, which on a detail
      // sheet is Print (close:false) — it would stack overlays.
      var top = sheetEl();
      var closeBtn = top && top.querySelector('[data-modal-act="1"]');
      if (closeBtn) closeBtn.click(); else closeTopSheet();
      rows[i].click();
      if (sheetHTML().indexOf('0.25L') !== -1) curtFound = true;
    }
  })();
  check('detailing: curtailment is dimensioned on a beam sheet', curtFound);
  var top2 = sheetEl();
  var closeBtn2 = top2 && top2.querySelector('[data-modal-act="1"]');
  if (closeBtn2) closeBtn2.click(); else closeTopSheet();
  beamSheet.click();
  check('detailing: sheet modal has a Print this sheet button', sheetHTML().indexOf('Print this sheet') !== -1);
  // Print this sheet is action 0 (close:false) — it fills the print
  // area and keeps the modal open; Close is action 1.
  sheetEl().querySelector('[data-modal-act="0"]').click();
  check('detailing: Print this sheet fills the print area', printAreaHTML().indexOf('<svg') !== -1);
  check('detailing: Print this sheet keeps the modal open', openSheets().length === 1);
  sheetEl().querySelector('[data-modal-act="1"]').click();
  check('detailing: sheet modal closes', openSheets().length === 0);
  // List-page print prints the filtered selection (whole project).
  rd.root.querySelector('[data-print]').click();
  check('detailing: list-page print fills the print area with the filtered selection', printAreaHTML().indexOf('Detail sheet') !== -1 && printAreaHTML().indexOf('break-after:page') !== -1);
  check('detailing: list-page print includes the TO CONFIRM lines', printAreaHTML().indexOf('TO CONFIRM') !== -1);
}

function renderWithNav(route, id) {
  const root = fakeRoot();
  const navs = [], toasts = [];
  const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); }, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
}
/* Worker 7, landing retouch, 1 Jan 2027 — the /examples ROUTE is
   REMOVED (owner decision 1 Jan ~07:17 WAT). The checks that
   pinned the examples cards move to the landing flagship card,
   which is the example now: it renders the flagship's own
   ground-floor plan (engine-computed) with the storey selector.
   The per-example thumbnail checks are gone with the page — the
   planview-render suite still pins plan rendering per example. */
console.log('\n== Examples route removed (Worker 7, 1 Jan 2027) ==');
{
  check('examples: route is removed (no A2S.routes["examples"])', typeof A2S.routes['examples'] === 'undefined');
  const r = renderWithNav('');
  check('examples: landing flagship card renders the flagship ground floor', r.html.indexOf('FLAGSHIP EXAMPLE') !== -1);
  const plan = r.root.querySelector('[data-m-preview-plan]');
  check('examples: flagship plan shows 22 ground-floor columns', plan && plan.querySelectorAll('[data-col-id]').length === 22, 'got ' + (plan && plan.querySelectorAll('[data-col-id]').length));
  check('examples: flagship plan draws all 27 ground-floor walls', plan && (plan.innerHTML.match(/stroke="#0F172A" stroke-width="0.07"/g) || []).length === 27);
  check('examples: flagship name is the 2-Storey name', r.html.indexOf('2-Storey Apartment Block with Ground-Floor Parking') !== -1);
  check('examples: no "3-Storey" string anywhere on the page', r.html.indexOf('3-Storey') === -1);
}

console.log('\n== Dashboard (follow-up: separate sections, stale-name migration, dedupe) ==');
{
  // A stored copy cloned before the 30 Dec rename, carrying the
  // stale name — plus the p-flag copy the earlier sections saved.
  // p-flag is removed first so the dedupe target is unambiguous.
  A2S.store.deleteProject('p-flag');
  const stale = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  stale.id = 'p-stale'; delete stale.builtin;
  stale.name = '3-Storey Apartment Block with Ground-Floor Parking';
  A2S.store.saveProject(stale);
  const before = A2S.store.listProjects().filter(function (p) { return !p.builtin; });
  check('dashboard setup: one user project before the dashboard loads', before.length === 1, 'got ' + before.length);
  const r = renderWithNav('app');
  check('dashboard: "My projects" section present', r.html.indexOf('>My projects</h1>') !== -1);
  check('dashboard: separate "Examples" section present', r.html.indexOf('<h2 style="margin-top:24px">Examples</h2>') !== -1);
  check('dashboard: examples section explains templates are not projects', r.html.indexOf('They are not your projects') !== -1);
  const myPart = r.html.split('<h2 style="margin-top:24px">Examples</h2>')[0];
  const exPart = r.html.split('<h2 style="margin-top:24px">Examples</h2>')[1] || '';
  check('dashboard: built-in flagship is NOT in My projects', myPart.indexOf('data-project="apartment-3storey"') === -1);
  check('dashboard: built-in flagship IS under Examples', exPart.indexOf('data-project="apartment-3storey"') !== -1);
  check('dashboard: built-in card says "Example template"', exPart.indexOf('Example template') !== -1);
  check('dashboard: built-in card offers "Open a copy", not editor/delete', exPart.indexOf('Open a copy') !== -1);
  check('dashboard: no "3-Storey" string anywhere on the page', r.html.indexOf('3-Storey') === -1);
  // Migration: loading the dashboard renamed the stale stored copy.
  const migrated = A2S.store.getProject('p-stale');
  check('dashboard migration: stale name renamed to the 2-Storey name', migrated.name === '2-Storey Apartment Block with Ground-Floor Parking', 'got ' + migrated.name);
  check('dashboard migration: source example id stamped on the copy', migrated.sourceExampleId === 'apartment-3storey');
  check('dashboard migration: my-projects card shows the corrected name', myPart.indexOf('2-Storey Apartment Block with Ground-Floor Parking') !== -1);
  // Dedupe: "Open a copy" on the flagship goes to the existing copy.
  const btn = r.root.querySelector('[data-act="open-sample"]');
  check('dashboard dedupe: an Open-a-copy button exists', !!btn);
  const userCountBefore = A2S.store.listProjects().filter(function (p) { return !p.builtin; }).length;
  btn.click();
  check('dashboard dedupe: second open navigates to the existing copy', r.navs[0] === '#/app/project/p-stale/editor', 'got ' + r.navs[0]);
  check('dashboard dedupe: toast says it opened the existing copy', r.toasts.some(function (t) { return t.indexOf('Already open') !== -1; }));
  check('dashboard dedupe: no second copy was created', A2S.store.listProjects().filter(function (p) { return !p.builtin; }).length === userCountBefore);
  // And a fresh open (no copy exists) creates exactly one copy,
  // named from the example, stamped with its source id.
  A2S.store.deleteProject('p-stale');
  const r2 = renderWithNav('app');
  r2.root.querySelector('[data-act="open-sample"]').click();
  const created = A2S.store.listProjects().filter(function (p) { return !p.builtin; });
  check('dashboard dedupe: fresh open creates exactly one copy', created.length === 1, 'got ' + created.length);
  check('dashboard dedupe: fresh copy is named from the example', created[0] && created[0].name === '2-Storey Apartment Block with Ground-Floor Parking');
  check('dashboard dedupe: fresh copy is stamped with its source example', created[0] && created[0].sourceExampleId === 'apartment-3storey');
  const freshId = created[0].id;
  const r3 = renderWithNav('app');
  r3.root.querySelector('[data-act="open-sample"]').click();
  check('dashboard dedupe: opening again returns the same copy', r3.navs[0] === '#/app/project/' + freshId + '/editor', 'got ' + r3.navs[0]);
  check('dashboard dedupe: still exactly one copy', A2S.store.listProjects().filter(function (p) { return !p.builtin; }).length === 1);
  // The landing flagship opener uses the same dedupe path.
  const r4 = renderWithNav('');
  r4.root.querySelector('[data-open-example="apartment-3storey"]').click();
  check('landing opener dedupe: opening the flagship goes to the existing copy', r4.navs[0] === '#/app/project/' + freshId + '/editor', 'got ' + r4.navs[0]);
  check('landing opener dedupe: toast says it opened the existing copy', r4.toasts.some(function (t) { return t.indexOf('Already open') !== -1; }));
  // Dashboard thumbnail for the copy draws the full ground floor.
  const thumb = r3.root.querySelector('[data-thumb="' + freshId + '"]');
  check('dashboard thumb: copy thumbnail draws 22 ground-floor columns', thumb && thumb.querySelectorAll('[data-col-id]').length === 22, 'got ' + (thumb && thumb.querySelectorAll('[data-col-id]').length));
  check('dashboard thumb: copy thumbnail draws all 27 ground-floor walls', thumb && (thumb.innerHTML.match(/stroke="#0F172A" stroke-width="0.07"/g) || []).length === 27);
  A2S.store.deleteProject(freshId);
}

console.log('\n== Editor plan completeness (Issues 2/5: every floor, every example) ==');
{
  const prefs = A2S.data.defaultPrefs();
  let complete = true; const counts = [];
  A2S.data.EXAMPLES.forEach(function (ex) {
    const layouts = A2S.engine.checkContinuity(ex.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); }));
    ex.storeys.forEach(function (floor, fi) {
      const host = makeEl('div');
      const svg = makeEl('svg'); svg.clientWidth = 342;
      A2S.planview.renderPlan(svg, floor, layouts[fi], { interactive: false, controlsEl: host, height: 160 });
      const walls = (svg.innerHTML.match(/stroke="#0F172A" stroke-width="0.07"/g) || []).length;
      const cols = svg.querySelectorAll('[data-col-id]').length;
      const beams = svg.querySelectorAll('[data-beam-id]').length;
      const rooms = (svg.innerHTML.match(/fill="#EEF2FF"/g) || []).length;
      counts.push(ex.id + ' F' + fi + ': ' + walls + '/' + floor.walls.length + ' walls, ' + cols + '/' + layouts[fi].columns.length + ' cols, ' + beams + '/' + layouts[fi].beams.length + ' beams, ' + rooms + '/' + floor.rooms.length + ' rooms');
      if (walls !== floor.walls.length || cols !== layouts[fi].columns.length || beams !== layouts[fi].beams.length || rooms !== floor.rooms.length) complete = false;
    });
  });
  check('plan: every example, every floor draws all walls/columns/beams/rooms', complete, counts.join(' | '));
  console.log('  plan counts: ' + counts.join(' | '));
  // The editor says the plan shows one floor only, with whole-
  // building totals — so 22 ground-floor columns never read as an
  // unfinished 74-column building.
  const filt = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  filt.id = 'p-filt'; delete filt.builtin;
  const st = A2S.analysis.defaultSettings(3);
  st.floorUses = ['parking-F', 'dwelling', 'dwelling']; st.stairUse = 'shared-stair'; st.roof = { deadBuildUp: 4.6, access: false };
  filt.analysis = { settings: st };
  A2S.store.saveProject(filt);
  const ed = renderRoute('app/project/:id/editor', 'p-filt');
  check('editor: whole-building totals shown (74 columns, 91 beams, 3 floors)', ed.indexOf('Whole building: <strong>74</strong> columns · <strong>91</strong> beams across 3 floors') !== -1);
  check('editor: plan states it shows one floor only', ed.indexOf('This plan shows Ground floor only') !== -1);
  // Stair defect (31 Dec 2026): the plan must draw the dog-legged
  // stair as TWO distinct 1.5 m flights on opposite sides of the
  // stairwell, joined by a landing — never one central run.
  const stLayouts = A2S.engine.checkContinuity(A2S.data.EXAMPLES[0].storeys.map(function (f) { return A2S.engine.generateLayout(f, A2S.data.defaultPrefs()); }));
  const stHost = makeEl('div');
  const stSvg = makeEl('svg'); stSvg.clientWidth = 342;
  A2S.planview.renderPlan(stSvg, A2S.data.EXAMPLES[0].storeys[0], stLayouts[0], { interactive: false, controlsEl: stHost, height: 160 });
  const stHtml = stSvg.innerHTML;
  // (1 Jan 2027, plan-drawing fix: the plan now renders model +y
  // up-screen, so the stair rects carry negated model y — east
  // flight model y 6.3–8.7 draws at y -8.7, west flight model y
  // 6.3–7.98 at y -7.98, landing model y 8.7–10.2 at y -10.2.)
  check('plan stairs: east flight outline (x 19.2, w 1.5)', stHtml.indexOf('x="19.2" y="-8.7" width="1.5"') !== -1);
  check('plan stairs: west flight outline (x 17.5, w 1.5)', stHtml.indexOf('x="17.5" y="-7.98" width="1.5"') !== -1);
  check('plan stairs: landing between the flights (x 17.5, y -10.2, w 3.2)', stHtml.indexOf('x="17.5" y="-10.2" width="3.2" height="1.5" fill="#DBEAFE"') !== -1);
  check('plan stairs: one UP label per flight', (stHtml.match(/>UP</g) || []).length === 2, 'got ' + (stHtml.match(/>UP</g) || []).length);
}

console.log('\n== Frame view (Issue 3: Top, wireframe, fit, failing red) ==');
{
  const prefs = A2S.data.defaultPrefs();
  const ex = A2S.data.EXAMPLES[0];
  const project = { id: ex.id, name: ex.name, storeys: ex.storeys, prefs: prefs, overrides: {} };
  const layouts = A2S.engine.checkContinuity(ex.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); }));
  function renderFrame390(opts) {
    const host = makeEl('div'); host.clientWidth = 342;
    const handle = A2S.frame3d.renderFrame(host, project, layouts, opts || {});
    const svg = host.children.find(function (c) { return c.tagName === 'SVG'; });
    const toolbar = host.children.find(function (c) { return (c.className || '').indexOf('a2s-frame-toolbar') !== -1; });
    return { host: host, svg: svg, toolbar: toolbar, handle: handle };
  }
  function bbox(html) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, total = 0, degen = 0;
    for (const m of html.matchAll(/points="([^"]+)"/g)) {
      total++;
      const nums = m[1].split(/[\s,]+/).map(Number); const xs = [], ys = [];
      for (let i = 0; i + 1 < nums.length; i += 2) { xs.push(nums[i]); ys.push(nums[i + 1]); }
      if (Math.max(...xs) - Math.min(...xs) < 0.5 && Math.max(...ys) - Math.min(...ys) < 0.5) degen++;
      minX = Math.min(minX, ...xs); maxX = Math.max(maxX, ...xs); minY = Math.min(minY, ...ys); maxY = Math.max(maxY, ...ys);
    }
    return { total: total, degen: degen, minX: minX, maxX: maxX, minY: minY, maxY: maxY };
  }
  const iso = renderFrame390({});
  check('frame: Top view button present', !!iso.toolbar.querySelector('[data-preset="top"]'));
  check('frame: Wireframe toggle present', !!iso.toolbar.querySelector('[data-act="wireframe"]'));
  check('frame: Slabs toggle present', !!iso.toolbar.querySelector('[data-act="slabs"]'));
  const isoBox = bbox(iso.svg.innerHTML);
  check('frame: iso fits the 390px viewport (no clipping)', isoBox.minX >= 0 && isoBox.maxX <= 342 && isoBox.minY >= 0 && isoBox.maxY <= 560, 'bbox [' + Math.round(isoBox.minX) + ',' + Math.round(isoBox.minY) + '..' + Math.round(isoBox.maxX) + ',' + Math.round(isoBox.maxY) + ']');
  check('frame: iso draws the full flagship (744 polygons, none degenerate)', isoBox.total === 744 && isoBox.degen === 0, 'got ' + isoBox.total + ' polys, ' + isoBox.degen + ' degen');
  // Top view: whole layout at once, no slab plates covering it.
  iso.toolbar.querySelector('[data-preset="top"]').click();
  check('frame: Top view is the active preset', iso.toolbar.querySelector('[data-preset="top"]').getAttribute('aria-pressed') === 'true');
  check('frame: Top view aria-label names the view', (iso.svg.getAttribute('aria-label') || '').indexOf('Top view') !== -1);
  const topBox = bbox(iso.svg.innerHTML);
  check('frame: Top view draws the whole layout (polygons, none degenerate)', topBox.total > 100 && topBox.degen === 0, 'got ' + topBox.total + ' polys');
  check('frame: Top view fits the 390px viewport', topBox.minX >= 0 && topBox.maxX <= 342 && topBox.minY >= 0 && topBox.maxY <= 560, 'bbox [' + Math.round(topBox.minX) + ',' + Math.round(topBox.minY) + '..' + Math.round(topBox.maxX) + ',' + Math.round(topBox.maxY) + ']');
  check('frame: Top view has no slab plates covering the plan', (iso.svg.innerHTML.match(/fill="#E5E7EB"/g) || []).length === 0);
  // Wireframe: every member as an outline, more faces than iso.
  const wf = renderFrame390({});
  wf.toolbar.querySelector('[data-act="wireframe"]').click();
  check('frame: Wireframe toggle shows as pressed', wf.toolbar.querySelector('[data-act="wireframe"]').getAttribute('aria-pressed') === 'true');
  const wfBox = bbox(wf.svg.innerHTML);
  const wfNone = (wf.svg.innerHTML.match(/fill="none"/g) || []).length;
  check('frame: Wireframe draws every face as an outline', wfNone === wfBox.total && wfBox.total > 0, 'got ' + wfNone + ' of ' + wfBox.total + ' unfilled');
  check('frame: Wireframe shows more faces than iso (no back-face culling)', wfBox.total > 717, 'got ' + wfBox.total);
  // Failing members draw vermilion (#93000B) in the frame (Stage 1).
  const fail = renderFrame390({ failBeamIds: ['0:B17', 'B17'], failColumnIds: ['0:C5'] });
  check('frame: failing beam draws vermilion', (fail.svg.innerHTML.match(/fill="#93000B"/g) || []).length > 0);
  const legendEl = fail.host.children.find(function (c) { return (c.className || '').indexOf('a2s-legend') !== -1; });
  // The stub keeps legend text in child text nodes, not innerHTML.
  const legendText = legendEl ? legendEl.querySelectorAll('span').map(function (s) { return (s.children || []).map(function (c) { return c.textContent || ''; }).join(''); }).join(' ') : '';
  check('frame: legend names the failing members', legendText.indexOf('Failing member') !== -1, 'got ' + legendText.slice(0, 160));
  // Click-to-select still works (iso and Top): a tap selects the
  // column, the inspector names it, and the frame re-renders with
  // the amber selected outline.
  function tapFirstColumn(fr) {
    const svg = fr.svg;
    // Defect 1 (3D click-to-inspect): the tap goes to the column's
    // real screen position with target = the svg (what a real
    // browser delivers after pointer capture) — the old test
    // dispatched target = the polygon at an arbitrary (100,100),
    // so it selected whatever e.target.closest() named, not the
    // member at the tap point. Column faces are tried in order
    // until one tap actually selects its column: in Top view a
    // column centre is also the end of its beams (coplanar joint),
    // and a lower-floor column can sit under a higher floor's
    // beam — the pick's joint tie (column > beam at equal depth)
    // and depth rule decide, so a tap may legitimately open a
    // nearer member instead; the test takes the first column the
    // tap really selects.
    const polys = svg.querySelectorAll('polygon');
    function ptsOf(p) {
      const nums = (p.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
      const xy = [];
      for (let i = 0; i + 1 < nums.length; i += 2) xy.push([nums[i], nums[i + 1]]);
      return xy;
    }
    const inspector = fr.host.children.find(function (c) { return (c.className || '').indexOf('a2s-inspector') !== -1; });
    for (let ci = 0; ci < polys.length; ci++) {
      const p = polys[ci];
      if (!p.getAttribute('data-col-id') || p.getAttribute('data-ghost') !== null) continue;
      const pp = ptsOf(p);
      let cx = 0, cy = 0;
      pp.forEach(function (q) { cx += q[0] / pp.length; cy += q[1] / pp.length; });
      const down = { target: svg, button: 0, pointerType: 'touch', pointerId: 7, clientX: cx, clientY: cy, preventDefault: function () {} };
      (svg._listeners.pointerdown || []).forEach(function (fn) { fn(down); });
      const up = { target: svg, button: 0, pointerType: 'touch', pointerId: 7, clientX: cx, clientY: cy, preventDefault: function () {} };
      (svg._listeners.pointerup || []).forEach(function (fn) { fn(up); });
      const id = p.getAttribute('data-col-id');
      if (inspector && inspector.innerHTML.indexOf('Column ' + id) !== -1) return id;
    }
    return null;
  }
  const selId = tapFirstColumn(iso);
  const inspectorEl = iso.host.children.find(function (c) { return (c.className || '').indexOf('a2s-inspector') !== -1; });
  check('frame: tap selects a column in Top view', !!selId && !!inspectorEl && inspectorEl.innerHTML.indexOf('Column ' + selId) !== -1, 'got ' + selId);
  check('frame: selected column gets the amber outline', iso.svg.innerHTML.indexOf('stroke="#F59E0B"') !== -1);
  // The frame route wires the design run's failing members in vermilion.
  const fr = renderRoute('app/project/:id/frame', 'p-filt');
  check('frame route: renders without throwing', fr.length > 1000);
  check('frame route: no title or help paragraph above the 3D worksheet (Top/Front/Side/Iso live on the nav cube, not the View tab)', fr.indexOf('Drag the frame to rotate it') === -1 && fr.indexOf('Frame view</h1>') === -1 && fr.indexOf('data-navcube-face="top"') !== -1 && fr.indexOf('data-navcube-face="iso"') !== -1 && fr.indexOf('data-wb-act="frame-view:top"') === -1);
  A2S.store.deleteProject('p-filt');
}

console.log('\n== Beams/Columns filters (Issue 4, revised: colour + showing line) ==');
{
  const filt = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  filt.id = 'p-filt2'; delete filt.builtin;
  const st = A2S.analysis.defaultSettings(3);
  st.floorUses = ['parking-F', 'dwelling', 'dwelling']; st.stairUse = 'shared-stair'; st.roof = { deadBuildUp: 4.6, access: false };
  filt.analysis = { settings: st };
  A2S.store.saveProject(filt);
  const r = renderRouteCtx('app/project/:id/beams', 'p-filt2');
  check('beams colour: worst-3 labelled as unfiltered', r.html.indexOf('Worst 3 overall') !== -1);
  // FIX ROUND 3, WORKER 3 (Q2), 2 Jan 2027: the Failed list is 9
  // real failing beams now (3 worst + 9), and the fail tint
  // counts 9 — the 19 no-geometry transfer points are no longer
  // counted or tinted as failures (see the note above line 310).
  // All/Transfer/Passing counts are unchanged (the points are
  // still listed, under All and Transfer).
  check('beams colour: showing line names the Failed filter + count', r.html.indexOf('Showing <strong>Failed</strong> — 9 of 46 rows on this floor') !== -1);
  check('beams colour: Failed mode shows 12 rows (3 worst + 9)', r.root.querySelectorAll('[data-member]').length === 12);
  check('beams colour: every shown member row in Failed mode is fail-tinted', r.root.querySelectorAll('.a2s-member-row').length === 9 && r.root.querySelectorAll('.a2s-member-row-fail').length === 9, 'rows ' + r.root.querySelectorAll('.a2s-member-row').length + ' fail ' + r.root.querySelectorAll('.a2s-member-row-fail').length);
  r.root.querySelector('[data-filter="all"]').click();
  check('beams colour: All shows 49 rows', r.root.querySelectorAll('[data-member]').length === 49);
  check('beams colour: All showing line updates', r.root.innerHTML.indexOf('Showing <strong>All</strong> — 46 of 46 rows on this floor') !== -1);
  check('beams colour: All mode keeps 9 fail-tinted rows of 46', r.root.querySelectorAll('.a2s-member-row').length === 46 && r.root.querySelectorAll('.a2s-member-row-fail').length === 9, 'rows ' + r.root.querySelectorAll('.a2s-member-row').length + ' fail ' + r.root.querySelectorAll('.a2s-member-row-fail').length);
  check('beams colour: active filter button is pressed', r.root.querySelector('[data-filter="all"]').getAttribute('aria-pressed') === 'true');
  r.root.querySelector('[data-filter="passing"]').click();
  check('beams colour: Passing shows 21 rows (3 worst + 18)', r.root.querySelectorAll('[data-member]').length === 21);
  check('beams colour: Passing showing line updates', r.root.innerHTML.indexOf('Showing <strong>Passing</strong> — 18 of 46 rows on this floor') !== -1);
  check('beams colour: Passing mode has no fail-tinted rows', r.root.querySelectorAll('.a2s-member-row-fail').length === 0);
  r.root.querySelector('[data-filter="transfer"]').click();
  check('beams colour: Transfer shows 22 rows (3 worst + 19)', r.root.querySelectorAll('[data-member]').length === 22);
  check('beams colour: Transfer showing line updates', r.root.innerHTML.indexOf('Showing <strong>Transfer</strong> — 19 of 46 rows on this floor') !== -1);
  // Columns page: same colour + showing treatment.
  const c = renderRouteCtx('app/project/:id/columns', 'p-filt2');
  check('columns colour: showing line names the Failed filter + count', c.html.indexOf('Showing <strong>Failed</strong> — 5 of 22 rows on this floor') !== -1);
  check('columns colour: Failed mode rows are fail-tinted', c.root.querySelectorAll('.a2s-member-row-fail').length === 5, 'got ' + c.root.querySelectorAll('.a2s-member-row-fail').length);
  c.root.querySelector('[data-filter="all"]').click();
  check('columns colour: All shows 25 rows (3 worst + 22)', c.root.querySelectorAll('[data-member]').length === 25);
  check('columns colour: All keeps 5 fail-tinted rows of 22', c.root.querySelectorAll('.a2s-member-row-fail').length === 5);
  c.root.querySelector('[data-filter="passing"]').click();
  check('columns colour: Passing shows 20 rows (3 worst + 17)', c.root.querySelectorAll('[data-member]').length === 20);
  check('columns colour: Passing mode has no fail-tinted rows', c.root.querySelectorAll('.a2s-member-row-fail').length === 0);
  A2S.store.deleteProject('p-filt2');
}

console.log('\n== Workbench shell (Stage A: ribbon, tree, panel, status, command) ==');
{
  // Fresh flagship clone so the shell checks never touch the pinned
  // counts of the main flagship project.
  const sh = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  sh.id = 'p-shell'; delete sh.builtin;
  const st = A2S.analysis.defaultSettings(3);
  st.floorUses = ['parking-F', 'dwelling', 'dwelling']; st.stairUse = 'shared-stair'; st.roof = { deadBuildUp: 4.6, access: false };
  sh.analysis = { settings: st };
  // Bearing pressure is an explicit test input (same 150 kN/m² as
  // verify-footings.mjs): without it the footing design is blocked
  // and the summary honestly reports Footings 0/0. With it, the
  // populated state is 22/22 as the mockup specifies.
  sh.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT — explicit test value, not a site default' };
  A2S.store.saveProject(sh);

  function renderNav(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function runCommand(root, text) {
    const input = root.querySelector('[data-wb-cmd-input]');
    input.value = text;
    (input._listeners.keydown || []).forEach(function (fn) { fn({ key: 'Enter', target: input, preventDefault: function () {} }); });
  }
  // wbSetCmdMsg writes textContent (not innerHTML) on the stub.
  function cmdMsg(root) {
    const m = root.querySelector('[data-wb-cmd-msg]');
    return m ? (m.textContent || m.innerHTML || '') : '';
  }
  function toolsHTML(root) {
    const t = root.querySelector('[data-wb-tools]');
    return t ? (t.innerHTML || '') : '';
  }

  // Ribbon: four tabs, one tab's tool groups at a time.
  // Full-scan §3.17 — the whole Export tab is removed; the
  // top-bar Export button is the single export entry.
  // Removal Worker A (1 Jan 2027, §3.16 + §5.1) — the View tab
  // is removed too: its only group was the frame display
  // toggles, which live on the frame canvas now.
  const e = renderNav('app/project/:id/editor', 'p-shell');
  check('shell: ribbon has four tabs (no Export, no View tab)', ['Home', 'Model', 'Loads', 'Design'].every(function (t) { return !!e.root.querySelector('[data-wb-tab="' + t + '"]'); }) && !e.root.querySelector('[data-wb-tab="Export"]') && !e.root.querySelector('[data-wb-tab="View"]'));
  e.root.querySelector('[data-wb-tab="Design"]').click();
  check('shell: Design tab is selected', e.root.querySelector('[data-wb-tab="Design"]').getAttribute('aria-selected') === 'true');
  // Full-scan §3.15 — the Members group (incl. Footings) is
  // removed from Design; Detailing + Report stay.
  check('shell: Design tab shows Detailing, not Footings', toolsHTML(e.root).indexOf('Detailing') !== -1 && toolsHTML(e.root).indexOf('Footings') === -1);
  e.root.querySelector('[data-wb-tab="Home"]').click();
  // Removal Worker A (1 Jan 2027, H4 VERIFY FIRST §3.12) — the
  // ribbon Save button is removed (every edit path saves
  // synchronously); the File group is New + Close project, and
  // the command-line save command stays.
  check('shell: Home tab has no Save tool (File is New + Close project)', toolsHTML(e.root).indexOf('Save') === -1 && toolsHTML(e.root).indexOf('Close project') !== -1);
  // Tree: groups + real counts + failing member rows.
  check('shell: tree present', !!e.root.querySelector('[data-wb-tree]'));
  check('shell: tree shows Beams 82/91 and Columns 69/74', e.html.indexOf('82/91') !== -1 && e.html.indexOf('69/74') !== -1); // was 83/91 before the 0.87 steel-factor change (B1 floor 0 newly fails), 1 Jan 2027
  check('shell: tree lists the failing B17 row', !!e.root.querySelector('[data-wb-member="beam:0:B17"]'));
  // Status bar: Stitch items only, in one line — FAIL, the slash
  // counts, the Keys hint text and the Continue link. No storeys,
  // no saved time, no Details/Keys buttons, no X/Y, no zoom %.
  // (Full-scan §3.21 + clean pass item 3.)
  const statusSlice = e.html.slice(e.html.indexOf('data-wb-status'));
  check('shell: status bar has FAIL + counts + Keys + Continue', statusSlice.indexOf('FAIL') !== -1 && statusSlice.indexOf('Beams 82/91') !== -1 && statusSlice.indexOf('Columns 69/74') !== -1 && statusSlice.indexOf('Keys:') !== -1 && statusSlice.indexOf('Continue to Loads') !== -1);
  check('shell: status bar has no storeys/saved/Details/Keys-button/X-Y/zoom', statusSlice.indexOf('2 storeys') === -1 && statusSlice.indexOf('Saved') === -1 && statusSlice.indexOf('data-wb-status-details') === -1 && statusSlice.indexOf('data-wb-keys') === -1 && statusSlice.indexOf('data-wb-cursor') === -1 && statusSlice.indexOf('data-wb-zoom') === -1);
  check('shell: status bar names the verdict in words', statusSlice.indexOf('FAIL') !== -1);
  check('shell: status bar names the next step', statusSlice.indexOf('Continue to Loads') !== -1);
  // Command line present on every project page; empty-state panel.
  check('shell: command line on the editor', !!e.root.querySelector('[data-wb-cmd-input]'));
  const ld = renderNav('app/project/:id/loads', 'p-shell');
  check('shell: command line on Loads', !!ld.root.querySelector('[data-wb-cmd-input]'));
  const bm = renderNav('app/project/:id/beams', 'p-shell');
  check('shell: command line on Beams', !!bm.root.querySelector('[data-wb-cmd-input]'));
  check('shell: panel empty state hints at selection', bm.html.indexOf('Nothing selected') !== -1);

  // Command navigation (section words). Fresh render: wbSetCmdMsg
  // writes into the most recently bound root's message element.
  const ec = renderNav('app/project/:id/editor', 'p-shell');
  check('shell: command line on the fresh editor', !!ec.root.querySelector('[data-wb-cmd-input]'));
  runCommand(ec.root, 'beam');
  check('shell cmd: beam navigates to Beams', ec.navs.indexOf('#/app/project/p-shell/beams') !== -1, 'got ' + ec.navs.join(', '));
  runCommand(ec.root, 'loads');
  check('shell cmd: loads navigates to Loads', ec.navs.indexOf('#/app/project/p-shell/loads') !== -1);
  runCommand(ec.root, 'columns');
  check('shell cmd: columns navigates to Columns', ec.navs.indexOf('#/app/project/p-shell/columns') !== -1);
  runCommand(ec.root, 'export');
  check('shell cmd: export navigates to Export', ec.navs.indexOf('#/app/project/p-shell/export') !== -1);
  runCommand(ec.root, 'help');
  check('shell cmd: help lists the commands', cmdMsg(ec.root).indexOf('beam') !== -1 && cmdMsg(ec.root).indexOf('loads') !== -1 && cmdMsg(ec.root).indexOf('B17') !== -1);
  runCommand(ec.root, 'zzz-no-such');
  check('shell cmd: unknown command names itself and help', cmdMsg(ec.root).indexOf('Unknown command') !== -1 && cmdMsg(ec.root).indexOf('help') !== -1);
  check('shell cmd: unknown command is styled as an error', (ec.root.querySelector('[data-wb-cmd-msg]').className || '').indexOf('a2s-wb-cmd-msg-err') !== -1);

  // Command B17: navigates to the editor, then the editor shows the
  // failing ground-floor beam in the properties panel.
  const e2 = renderNav('app/project/:id/editor', 'p-shell');
  runCommand(e2.root, 'B17');
  check('shell cmd: B17 navigates to the editor', e2.navs.indexOf('#/app/project/p-shell/editor') !== -1);
  const e3 = renderNav('app/project/:id/editor', 'p-shell');
  check('shell cmd: B17 lands in the properties panel on Ground', e3.html.indexOf('Beam B17') !== -1 && e3.html.indexOf('Ground') !== -1);

  // Tree row B17: navigates to Beams, then the beams page opens
  // B17 in the properties panel (Stage C — panel first, the modal
  // is the expanded view reached from the panel).
  const e4 = renderNav('app/project/:id/editor', 'p-shell');
  e4.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  check('shell tree: B17 row navigates to Beams', e4.navs.indexOf('#/app/project/p-shell/beams') !== -1);
  const b2 = renderNav('app/project/:id/beams', 'p-shell');
  // The panel on first paint comes from the initial render (the
  // stub parser never fills a parsed element's innerHTML), so read
  // it from the raw page HTML from the panel marker on.
  const b2Panel = b2.html.slice(b2.html.indexOf('data-wb-panel-body'));
  check('shell tree: beams page opens B17 in the panel, not a modal', openSheets().length === 0 && b2Panel.indexOf('Beam B17') !== -1);
  check('shell tree: panel offers Open full calculation', b2Panel.indexOf('Open full calculation') !== -1);
  b2.root.querySelector('[data-wb-open-member]').click();
  renderNav('app/project/:id/detailing', 'p-shell');
  check('shell tree: Open full calculation opens the B17 Detail sheet', openSheets().length === 1 && sheetHTML().indexOf('B17') !== -1, 'sheets ' + openSheets().length);
  sheetEl().querySelector('[data-modal-act="1"]').click();
  // DD2 (2 Jan 2027) — the panel button goes to the Detail sheet
  // now, so the member modal is reached by tapping the row.
  b2.root.querySelector('[data-member="beam:0:B17"]').click();
  check('shell tree: beams page opens the B17 modal', openSheets().length === 1 && sheetHTML().indexOf('B17 — Beam') !== -1, 'sheets ' + openSheets().length);
  closeTopSheet();
  // Removal Worker B (1 Jan 2027, §5.1 SURFACE) — a row tap opens
  // the modal now, it no longer toggles the selection off, and the
  // tap leaves a modal open. Close it, then Escape — the deliberate
  // "nothing selected" — so later blocks start clean. (Escape
  // returns early while a modal is open, so the close comes first.)
  const b3 = renderNav('app/project/:id/beams', 'p-shell');
  b3.root.querySelector('[data-member="beam:0:B17"]').click();
  check('shell tree: row tap opens the B17 modal directly', openSheets().length === 1);
  closeTopSheet();
  (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn({ key: 'Escape', target: b3.root }); });
  const b3b = renderNav('app/project/:id/beams', 'p-shell');
  check('shell tree: selection cleared', b3b.html.slice(b3b.html.indexOf('data-wb-panel-body')).indexOf('Nothing selected') !== -1);
  A2S.store.deleteProject('p-shell');
}

console.log('\n== Design conditions picker (Stage B: approach + settings) ==');
{
  // Fresh flagship clone, same test inputs as the shell block.
  const cd = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  cd.id = 'p-cond'; delete cd.builtin;
  const cst = A2S.analysis.defaultSettings(3);
  cst.floorUses = ['parking-F', 'dwelling', 'dwelling']; cst.stairUse = 'shared-stair'; cst.roof = { deadBuildUp: 4.6, access: false };
  cd.analysis = { settings: cst };
  cd.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT — explicit test value, not a site default' };
  A2S.store.saveProject(cd);
  function renderNavC(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function fire(el, type) {
    (el._listeners[type] || []).slice().forEach(function (fn) { fn({ target: el, currentTarget: el, preventDefault: function () {} }); });
  }
  function setVal(el, v) { el.value = v; fire(el, 'input'); fire(el, 'change'); }
  // The picker re-renders its body with innerHTML, and the stub's
  // innerHTML getter returns the string it was first set with — so
  // sheetHTML() goes stale after a paint. Read the LIVE subtree
  // instead: text nodes + input/select values.
  function sheetText() {
    const s = sheetEl();
    if (!s) return '';
    let out = '';
    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) { out += n.textContent || ''; return; }
      if (n.tagName === 'INPUT' || n.tagName === 'SELECT' || n.tagName === 'TEXTAREA') out += ' ' + (n.value || '');
      (n.children || []).forEach(walk);
    })(s);
    return out;
  }
  // Live text of any stub element (the stub's innerHTML getter is
  // empty for elements populated by parsing on first paint).
  function elText(el) {
    if (!el) return '';
    let out = '';
    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) { out += n.textContent || ''; return; }
      (n.children || []).forEach(walk);
    })(el);
    return out;
  }
  function openPicker(root) {
    // Removal Worker A (1 Jan 2027, §5.1 SURFACE) — the picker
    // opens from the top-bar Conditions button now (the single
    // always-visible entry; the panel and ribbon entries are
    // removed).
    const btn = root.querySelector('[data-wb-act="design-conditions"]');
    check('cond: top bar has the Design conditions button (single entry)', !!btn);
    btn.click();
    check('cond: picker sheet opens', openSheets().length === 1, 'sheets ' + openSheets().length);
    return sheetEl();
  }
  function saved() { return A2S.store.getProject('p-cond'); }
  function decisions() { const p = saved(); return (p.analysis && p.analysis.transferProposal && p.analysis.transferProposal.decisions) || {}; }
  function acceptedCount() {
    const d = decisions();
    return Object.keys(d).filter(function (k) { return d[k].status === 'accepted'; }).length;
  }

  // Ribbon: the Stage B placeholder is gone. Full-scan §3.14/§3.15
  // — the Design conditions entries in the Design and Loads tabs
  // are removed (duplicates); the top-bar Conditions button is
  // the single entry, and the picker still opens from it. Status
  // bar + panel show the approach without opening anything.
  const e = renderNavC('app/project/:id/editor', 'p-cond');
  e.root.querySelector('[data-wb-tab="Design"]').click();
  const designTools = e.root.querySelector('[data-wb-tools]').innerHTML;
  check('cond: Design tab has no Design conditions tool (top bar is the keeper)', designTools.indexOf('Design conditions') === -1 && designTools.indexOf('Stage B') === -1);
  const ld = renderNavC('app/project/:id/loads', 'p-cond');
  check('cond: Loads tab has Takedown only, no Design conditions', elText(ld.root.querySelector('[data-wb-tools]')).indexOf('Takedown') !== -1 && elText(ld.root.querySelector('[data-wb-tools]')).indexOf('Design conditions') === -1);
  // 390px: the two approach cards stack to one column (the picker
  // itself is the shared fixed bottom sheet on the phone — the same
  // .a2s-sheet-overlay as every other modal — so it never pushes
  // content down).
  const styleEl = headEl.children.filter(function (c) { return c.tagName === 'STYLE'; })[0];
  check('cond: approach cards stack to one column at phone width', !!styleEl && (styleEl.textContent || '').indexOf('@media(max-width:760px){.a2s-cond-grid{grid-template-columns:1fr}}') !== -1);
  check('cond: status bar has no Details button (Stitch items only)', !e.root.querySelector('[data-wb-status-details]'));
  // Removal Worker A (1 Jan 2027, §5.1) — the panel keeps the
  // Conditions glance card (approach + footing totals + settings
  // glance) but no button: the single entry is the top-bar
  // Conditions button.
  check('cond: panel has a Conditions glance section, no button', e.html.indexOf('Conditions') !== -1 && e.html.indexOf('Approach: Main frame only — 0 of 19 accepted') !== -1 && !e.root.querySelector('[data-wb-conditions]'));
  // DD5 (2 Jan 2027) — the panel glance line (grades, cover,
  // finishes) repeated the Loads page; the Conditions card links
  // there now instead. This pin moves to the link.
  check('cond: panel links the settings to Loads & Materials (no restated glance)', e.html.indexOf('Loads &amp; Materials') !== -1 && e.html.indexOf('C30 · fy') === -1);

  // Picker: both approaches with trade-offs and current figures.
  const sheet1 = openPicker(e.root);
  let sh = sheetText();
  check('cond: picker names both approaches', sh.indexOf('Main frame only') !== -1 && sh.indexOf('Transfer-beam approach') !== -1);
  check('cond: picker states the current approach and count', sh.indexOf('Approach: Main frame only — 0 of 19 accepted') !== -1);
  check('cond: picker shows the live footing totals', sh.indexOf('3771.8') !== -1 && sh.indexOf('8243.3') !== -1 && sh.indexOf('4471.6') !== -1, sh.slice(0, 600));
  check('cond: picker shows the parking-floor trade-off', sh.indexOf('19 new columns in the parking floor') !== -1 && sh.indexOf('no new columns in the parking floor') !== -1);
  check('cond: picker has Accept all 19, Reject all 19 and per-point', !!sheet1.querySelector('[data-cond-accept-all]') && !!sheet1.querySelector('[data-cond-reject-all]') && !!sheet1.querySelector('[data-cond-per-point]'));
  // DD5 (2 Jan 2027) — the picker no longer carries the settings
  // fields with their standards; they live on the Loads &
  // Materials page (the one home — the standards are asserted
  // there by DD5 D1–D4) and the picker links there. This pin
  // moves to the link. (The stub keeps '&amp;' literal in text
  // nodes, so the text check uses the escaped form.)
  check('cond: picker links its settings to Loads & Materials', sh.indexOf('Loads &amp; Materials') !== -1 && !!sheetEl().querySelector('[data-cond-goto-loads]'));

  // Accept-all is gated on the engineer name, then applies and
  // re-runs: the sheet refreshes and the page behind re-renders.
  sheet1.querySelector('[data-cond-accept-all]').click();
  check('cond: Accept all without a name is blocked', e.toasts.some(function (t) { return t.indexOf('Enter your name') !== -1; }) && acceptedCount() === 0, e.toasts.join(' | '));
  setVal(sheetEl().querySelector('[data-cond-name]'), 'B. K. Ayomide');
  sheetEl().querySelector('[data-cond-accept-all]').click();
  check('cond: Accept all 19 saves all 19 decisions', acceptedCount() === 19, 'accepted ' + acceptedCount());
  check('cond: Accept all records the engineer name', Object.keys(decisions()).every(function (k) { return decisions()[k].by === 'B. K. Ayomide'; }));
  check('cond: picker sheet refreshes to Transfer-beam 19 of 19', sheetText().indexOf('Approach: Transfer-beam — 19 of 19 accepted') !== -1 && sheetText().indexOf('0 kN') !== -1);
  check('cond: Accept all re-renders the page behind', e.navs.indexOf('#/app/project/p-cond/editor') !== -1, e.navs.join(', '));
  const e2 = renderNavC('app/project/:id/editor', 'p-cond');
  closeTopSheet(); // the picker sheet from the accept flow
  // Full-scan §3.21 — the approach after accept is read in the
  // panel's Conditions card now (no Details sheet).
  check('cond: panel Conditions card shows Approach Transfer-beam 19/19 after accept', e2.html.indexOf('Approach: Transfer-beam — 19 of 19 accepted') !== -1);

  // Reject-all needs a reason, then reverts the approach: the
  // footing totals and the status bar go back.
  const sheet2 = openPicker(e2.root);
  sheet2.querySelector('[data-cond-reject-all]').click();
  check('cond: Reject all without a reason is blocked', e2.toasts.some(function (t) { return t.indexOf('Give a reason') !== -1; }) && acceptedCount() === 19, e2.toasts.join(' | '));
  setVal(sheetEl().querySelector('[data-cond-reason]'), 'Keep the parking floor clear — revisit after the grid is re-spaced');
  sheetEl().querySelector('[data-cond-reject-all]').click();
  check('cond: Reject all 19 reverts every point', acceptedCount() === 0 && Object.keys(decisions()).filter(function (k) { return decisions()[k].status === 'rejected'; }).length === 19, 'accepted ' + acceptedCount());
  check('cond: Reject all records the reason on every point', Object.keys(decisions()).every(function (k) { return decisions()[k].reason === 'Keep the parking floor clear — revisit after the grid is re-spaced'; }));
  check('cond: picker sheet refreshes to Main frame only 0 of 19', sheetText().indexOf('Approach: Main frame only — 0 of 19 accepted') !== -1 && sheetText().indexOf('4471.6') !== -1);
  closeTopSheet();

  // Per-point choice opens the EXISTING transfer proposal modal on
  // the Footings page.
  const e3 = renderNavC('app/project/:id/editor', 'p-cond');
  openPicker(e3.root);
  sheetEl().querySelector('[data-cond-per-point]').click();
  check('cond: per-point navigates to Footings', e3.navs.indexOf('#/app/project/p-cond/footings') !== -1, e3.navs.join(', '));
  check('cond: picker sheet closes on per-point', openSheets().length === 0);
  renderNavC('app/project/:id/footings', 'p-cond');
  check('cond: Footings page auto-opens the transfer proposal modal', openSheets().length === 1 && sheetHTML().indexOf('Transfer columns — proposed fix') !== -1, 'sheets ' + openSheets().length);
  closeTopSheet();

  // Review & report states the approach in force.
  const rep = renderNavC('app/project/:id/report', 'p-cond');
  check('cond: report states the approach in force', rep.html.indexOf('Design approach in force:') !== -1 && rep.html.indexOf('Main frame only — 0 of 19 accepted') !== -1);
  check('cond: report Transfer proposal row names the approach', rep.html.indexOf('Main frame only — 0 of 19 accepted') !== -1);

  // Settings: a deviation is flagged by name and still allowed;
  // the cover follows the grade; edits save on change.
  // DD5 (2 Jan 2027) — the settings fields moved from this
  // picker to the Loads & Materials page (the one home); the
  // staged Apply + name gate went with them (the name gate
  // still applies to approach decisions above, not to settings
  // edits). This block drives the Loads page instead: the same
  // deviation warning, the same cover line, and save-on-change.
  const e4 = renderNavC('app/project/:id/loads', 'p-cond');
  setVal(e4.root.querySelector('[data-set="finishes"]'), '0.5');
  check('cond: finishes below standard is flagged by name', e4.root.innerHTML.indexOf('Finishes + partitions 0.5 kN/m² is below the standard 1 kN/m²') !== -1);
  setVal(e4.root.querySelector('[data-set="fcu"]'), '35');
  check('cond: cover follows the grade (C35 / Mild = 20 mm)', e4.root.innerHTML.indexOf('Nominal cover: <strong>20 mm</strong> for C35 / Mild exposure') !== -1);
  check('cond: Loads edit saves on change (no staged Apply)', saved().analysis.settings.finishes === 0.5 && saved().analysis.settings.fcu === 35, 'finishes ' + saved().analysis.settings.finishes + ' fcu ' + saved().analysis.settings.fcu);
  // Restore the standard values, so later blocks see C30 / 1.0.
  setVal(e4.root.querySelector('[data-set="fcu"]'), '30');
  setVal(e4.root.querySelector('[data-set="finishes"]'), '1');
  check('cond: restoring the standards saves too', saved().analysis.settings.finishes === 1 && saved().analysis.settings.fcu === 30);
  A2S.store.deleteProject('p-cond');
}

console.log('\n== Stage C coverage (panel-first, report, export, samples) ==');
{
  // p-flag was deleted by the Dashboard block — build a fresh
  // flagship clone for this block (bearing-only settings, as the
  // earlier member blocks used).
  const cf = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  cf.id = 'p-stagec-flag'; delete cf.builtin;
  const cst = A2S.analysis.defaultSettings(3);
  cst.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  cst.stairUse = 'shared-stair';
  cst.roof = { deadBuildUp: 4.6, access: false };
  cf.analysis = { settings: cst };
  cf.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(cf);
  // --- Conditions picker from the top bar (Stage C) ---
  // Removal Worker A (1 Jan 2027, §5.1) — the panel entry is
  // gone; the picker opens from the top-bar Conditions button
  // (single entry), with a member selected or not.
  const cb = renderRouteCtx('app/project/:id/beams', 'p-stagec-flag');
  // Removal Worker B (1 Jan 2027, §5.1) — a row tap opens the
  // member modal now (the picker needs no selection any more).
  cb.root.querySelectorAll('[data-member]')[0].click();
  check('stageC: row tap opens the member modal directly', openSheets().length === 1);
  closeTopSheet();
  check('stageC: top bar has a Design conditions button', !!cb.root.querySelector('[data-wb-act="design-conditions"]'));
  cb.root.querySelector('[data-wb-act="design-conditions"]').click();
  check('stageC: conditions picker opens from the top bar', openSheets().length === 1 && sheetHTML().indexOf('Design conditions') !== -1);
  closeTopSheet();
  check('stageC: picker closes', openSheets().length === 0);
  // Status bar shows the approach in force on a member page — in
  // the details sheet now (Frame audit #5), not the bar.
  const cbStatus = cb.html.slice(cb.html.indexOf('data-wb-status'));
  check('stageC: status bar keeps the fail count on the Beams page', cbStatus.indexOf('FAIL') !== -1 && cbStatus.indexOf('Beams 82/91') !== -1 && cbStatus.indexOf('data-wb-status-details') === -1);
  // Full-scan §3.15 — the Design tab has no Design conditions
  // tool on Roof either; the picker opens from the top bar (the
  // Beams-page top-bar check above covers that path).
  const cr = renderRouteCtx('app/project/:id/roof', 'p-stagec-flag');
  cr.root.querySelector('[data-wb-tab="Design"]').click();
  // Removal Worker A (1 Jan 2027, §5.1) — the top-bar
  // Conditions button shares the data-wb-act, so scope this
  // check to the ribbon tools row.
  const rTools = cr.root.querySelector('[data-wb-tools]');
  check('stageC: Design tab has no Design conditions tool on Roof', !!rTools && rTools.innerHTML.indexOf('Design conditions') === -1);
  // No beam selection is set in this block any more (row taps open
  // modals now) — a fresh render shows Nothing selected in the panel.
  const cb2 = renderRouteCtx('app/project/:id/beams', 'p-stagec-flag');
  check('stageC: panel shows Nothing selected with no row tapped', cb2.html.slice(cb2.html.indexOf('data-wb-panel-body')).indexOf('Nothing selected') !== -1);

  // --- Report: collapsed phases + warnings (Stage C) ---
  const rp = renderRouteCtx('app/project/:id/report', 'p-stagec-flag');
  const phases = rp.root.querySelectorAll('details[data-report-phase]');
  // Removal Worker B (1 Jan 2027, §3.28) — the BBS <details> was
  // the fifth phase section; it is a one-line summary + Detailing
  // link now, so four sections remain.
  check('stageC: report has collapsed phase sections', phases.length === 4, 'got ' + phases.length);
  check('stageC: phase sections are collapsed by default', phases.every(function (d) { return !d.open; }));
  check('stageC: report keeps the approach line', rp.html.indexOf('Design approach in force:') !== -1);
  check('stageC: report keeps the Transfer proposal row', rp.html.indexOf('Transfer proposal') !== -1);
  const allWarns = rp.root.querySelectorAll('[data-report-warn]');
  const nFail = rp.root.querySelectorAll('[data-report-warn="fail"]').length;
  const nWarn = rp.root.querySelectorAll('[data-report-warn="warn"]').length;
  check('stageC: warnings list has both failures and warnings', nFail > 0 && nWarn > 0, 'fail ' + nFail + ' warn ' + nWarn);
  // Removal Worker B (1 Jan 2027, §3.28) — the warnings filter is
  // gone: every warning is shown, nothing is hidden behind a filter.
  check('stageC: warnings filter buttons gone', rp.root.querySelectorAll('[data-report-warn-filter]').length === 0);
  check('stageC: all warnings shown with no filter', allWarns.length === nFail + nWarn && allWarns.length > 0);
  // Print expands the collapsed phases.
  rp.root.querySelector('[data-print]').click();
  check('stageC: print expands every phase section', rp.root.querySelectorAll('details[data-report-phase]').every(function (d) { return !!d.open; }));

  // --- Export picker (Stage C) ---
  const ex = renderRouteCtx('app/project/:id/export', 'p-stagec-flag');
  check('stageC: six downloadable cards, one Download… each', ex.root.querySelectorAll('[data-export-open]').length === 6, 'got ' + ex.root.querySelectorAll('[data-export-open]').length);
  check('stageC: each downloadable card has one ⓘ button', ex.root.querySelectorAll('[data-export-info]').length === 6, 'got ' + ex.root.querySelectorAll('[data-export-info]').length);
  check('stageC: no old per-card whole/floor download buttons', ex.html.indexOf('data-export=') === -1);
  // Removal Worker B (1 Jan 2027, §3.32) — the Detail sheets and
  // Printable report navigation cards are gone from Export (the
  // ribbon Detailing/Report tabs are the way there).
  check('stageC: Detail sheets and Printable report cards gone', ex.html.indexOf('Open the Detailing page') === -1 && ex.html.indexOf('Open the Report page') === -1);
  check('stageC: PRELIMINARY warning kept', ex.html.indexOf('PRELIMINARY') !== -1);
  // ⓘ modal.
  ex.root.querySelector('[data-export-info="ifc"]').click();
  check('stageC: ⓘ opens the what-is-in-the-file modal', openSheets().length === 1 && sheetHTML().indexOf('Contains:') !== -1 && sheetHTML().indexOf('Does NOT contain:') !== -1);
  closeTopSheet();
  // Scope modal (SAF — has the version select).
  ex.root.querySelector('[data-export-open="saf"]').click();
  check('stageC: Download… opens the scope modal', openSheets().length === 1 && sheetHTML().indexOf('Whole project') !== -1);
  check('stageC: scope modal offers one floor per button', sheetHTML().indexOf('Ground floor only') !== -1);
  check('stageC: SAF scope modal has the version select', !!sheetEl().querySelector('[data-export-saf-version]'));
  check('stageC: scope modal has the status line', sheetHTML().indexOf('Choose a scope to download.') !== -1);
  closeTopSheet();

  // --- Print CSS (Stage C) ---
  var styleText = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText += c.textContent || ''; });
  check('stageC: print-area rules in the injected CSS', styleText.indexOf('#a2s-print-area') !== -1 && styleText.indexOf('a2s-printing') !== -1);

  // --- Flagship + six samples (Stage C) ---
  // Real-phone 390px touch is still owed; the harness covers the
  // panel-first logic on every sample.
  A2S.data.EXAMPLES.forEach(function (sample, i) {
    if (i === 0) return;
    const c = JSON.parse(JSON.stringify(sample));
    c.id = 'p-stagec-' + i; delete c.builtin;
    const n = c.storeys.length;
    const st = A2S.analysis.defaultSettings(n);
    st.floorUses = c.storeys.map(function () { return 'dwelling'; });
    st.stairUse = 'shared-stair';
    st.roof = { deadBuildUp: 4.6, access: false };
    c.analysis = { settings: st };
    A2S.store.saveProject(c);
    const sb = renderRouteCtx('app/project/:id/beams', c.id);
    const srows = sb.root.querySelectorAll('[data-member]');
    check('stageC: sample ' + sample.name + ' renders beams rows', srows.length > 0, 'got ' + srows.length);
    const skey = srows[0].getAttribute('data-member');
    srows[0].click();
    // Removal Worker B (1 Jan 2027, §5.1 SURFACE) — a row tap opens
    // the full calculation directly in a modal now; close it before
    // the next sample or the sheet count leaks into later checks.
    check('stageC: sample ' + sample.name + ' row opens the member modal directly', openSheets().length === 1);
    closeTopSheet();
    const sd = renderRouteCtx('app/project/:id/detailing', c.id);
    check('stageC: sample ' + sample.name + ' renders detailing rows', sd.root.querySelectorAll('[data-detail-sheet]').length > 0);
    A2S.store.deleteProject(c.id);
  });

  // --- Real download (Stage C) ---
  // The export runs on a 60 ms timer and the anchor is removed
  // after 600 ms — stub URL, click Whole project, and check the
  // anchor in the delayed summary (250 ms).
  globalThis.URL = { createObjectURL: function () { return 'blob:fake'; }, revokeObjectURL: function () {} };
  const rx = renderRouteCtx('app/project/:id/export', 'p-stagec-flag');
  rx.root.querySelector('[data-export-open="ifc"]').click();
  check('stageC: IFC Download… opens the scope modal', openSheets().length === 1 && sheetHTML().indexOf('Whole project') !== -1);
  const scopeBtn = sheetEl().querySelector('[data-export-scope="whole"]');
  scopeBtn.click();
  check('stageC: scope click disables the button while it runs', scopeBtn.disabled === true);
  check('stageC: scope click shows Preparing… in the status line', sheetEl().querySelector('[data-export-status]').textContent.indexOf('Preparing IFC') !== -1);
  globalThis.__stageCAnchorCheck = function () {
    var anchors = bodyEl.children.filter(function (c) { return c.tagName === 'A' && c.download; });
    check('stageC: real IFC download — anchor carries the whole-project file name', anchors.length >= 1 && anchors[anchors.length - 1].download.indexOf('-whole.ifc') !== -1, 'got ' + anchors.map(function (a) { return a.download; }).join(','));
    check('stageC: scope modal closes after a successful download', openSheets().length === 0);
    check('stageC: project marked Exported', A2S.store.getProject('p-stagec-flag').status === 'Exported');
    A2S.store.deleteProject('p-stagec-flag');
  };
}

console.log('\n== Stage D coverage (viewport tabs, Issue Report gate, Quick Fix) ==');
{
  // Local render that records navigations (the shared
  // renderRouteCtx navigate is a no-op).
  function renderNavD(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function rowD(root, key) {
    return root.querySelector('[data-member="' + key + '"]');
  }
  function findRowD(root, id) {
    const rows = root.querySelectorAll('[data-member]');
    for (let i = 0; i < rows.length; i++) {
      const k = rows[i].getAttribute('data-member') || '';
      if (k.indexOf(':' + id) !== -1) return rows[i];
    }
    return null;
  }
  // Live text of the properties panel: the stub's innerHTML getter
  // is empty for elements populated by parsing (Stage B's note), so
  // a freshly rendered route's panel must be read off the live
  // subtree, not panelHTML().
  function panelTextD(root) {
    const b = root.querySelector('[data-wb-panel-body]');
    if (!b) return '';
    let out = '';
    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) { out += n.textContent || ''; return; }
      (n.children || []).forEach(walk);
    })(b);
    return out;
  }

  // The Stage C block leaves the IFC scope modal open until its
  // 60 ms download timer fires — timers cannot fire during the sync
  // body, so close any leftover sheet first or every Stage D sheet
  // count below would be off by one. (The download timer still
  // runs and the Stage C anchor check still passes.)
  for (var di = 0; di < 5 && openSheets().length; di++) closeTopSheet();

  // --- p-staged-flag: flagship with the real test inputs (bearing
  // 150 kN/m², pitch 30°) and NO engineer name yet — so the name
  // gate can be exercised first.
  const df = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  df.id = 'p-staged-flag'; delete df.builtin;
  const dst = A2S.analysis.defaultSettings(3);
  dst.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  dst.stairUse = 'shared-stair'; dst.roof = { deadBuildUp: 4.6, access: false };
  df.analysis = { settings: dst };
  df.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30 };
  A2S.store.saveProject(df);

  // Independent engine run for the expected gate numbers — same
  // calls the app makes, computed here from the stored project.
  const prefsD = JSON.parse(JSON.stringify(A2S.data.defaultPrefs()));
  function engineRunD(p) {
    var lays = p.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefsD); });
    var cont = A2S.engine.checkContinuity(lays);
    var loads = A2S.analysis.computeLoads(p, cont, p.analysis.settings, prefsD);
    var res = A2S.design.computeDesign(loads, lays, p, null);
    return { layouts: lays, loads: loads, design: res };
  }
  var er = engineRunD(df);
  var sumD = er.design.summary;
  // Expected critical count, category by category, following the
  // gate's own rules (never a hardcoded 51) — reused for every
  // Stage D project below.
  function expectedCritD(run) {
    var n = 0;
    var dd = run.design;
    var ss = dd.summary;
    n += dd.beams.filter(function (m) { return !m.pass && m.design; }).length;
    n += dd.columns.filter(function (m) { return !m.pass && m.design; }).length;
    dd.slabs.forEach(function (m) { if (m.undesigned || (!m.pass && m.design)) n++; });
    ((dd.footings && dd.footings.footings) || []).forEach(function (m) { if (!m.pass) n++; });
    ((dd.stairs && dd.stairs.stairs) || []).forEach(function (m) { if (m.undesigned || (!m.pass && m.design)) n++; });
    ((dd.roof && dd.roof.members) || []).forEach(function (m) { if (!m.pass && m.design) n++; });
    ((dd.roof && dd.roof.purlins) || []).forEach(function (m) { if (!m.pass) n++; });
    ((dd.roof && dd.roof.slabs) || []).forEach(function (m) { if (m.undesigned || (!m.pass && m.design)) n++; });
    n += (dd.transferBeams || []).filter(function (t) { return t.status === 'fail' || t.status === 'no-geometry'; }).length;
    ((dd.transferProposal && dd.transferProposal.points) || []).forEach(function (p) { if (p.status === 'accepted' && !p.pass) n++; });
    if (ss.footingsBlocked) n++;
    if (ss.stairsBlocked) n++;
    if (ss.roofBlocked) n++;
    if (ss.h3LateralBlocked) n++;
    if (run.loads.totals.unresolvedTransfer.value > 0) n++;
    if (run.loads.totals.unresolvedStair.value > 0) n++;
    return n;
  }
  var expCrit = expectedCritD(er);

  // --- (a) Viewport tabs: one workspace, selection + storey kept.
  const ed = renderNavD('app/project/:id/editor', 'p-staged-flag');
  check('stageD: editor shows the four viewport tabs', ed.root.querySelectorAll('[data-wb-vp-tab]').length === 4, 'got ' + ed.root.querySelectorAll('[data-wb-vp-tab]').length);
  check('stageD: 2D Plan is the active tab on the Editor', ed.root.querySelector('[data-wb-vp-tab="plan"]').getAttribute('aria-selected') === 'true');
  check('stageD: tapping the current tab navigates nowhere', (function () { ed.root.querySelector('[data-wb-vp-tab="plan"]').click(); return ed.navs.length === 0; })(), 'navs ' + ed.navs.join(','));
  // Stage 2 — the tree is now the structure tree (no Output nav
  // group); the whole Export ribbon tab is removed (§3.17).
  // Removal Worker B (1 Jan 2027, §3.32) — the Issue stamp card
  // (with its direct 'Open the Issue report' link) is gone from
  // Export; the Issue report is reached from Export via the Report
  // step, and Report carries the Issue link.
  const exD = renderNavD('app/project/:id/export', 'p-staged-flag');
  check('stageD: Export links to Report (the step before Issue)', exD.html.indexOf('#/app/project/p-staged-flag/report') !== -1);
  const repD = renderNavD('app/project/:id/report', 'p-staged-flag');
  check('stageD: Report links to the Issue report', repD.html.indexOf('Open the Issue report') !== -1);
  // Select B17, then switch tabs — the selection must travel with
  // the workspace. (Removal Worker B, 1 Jan 2027, §5.1 — a Beams
  // row tap opens the modal now, so the selection is made from the
  // editor tree instead; the tree row navigates to Beams with B17
  // in the panel.)
  const edSel = renderNavD('app/project/:id/editor', 'p-staged-flag');
  edSel.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  check('stageD: tree row navigates to Beams', edSel.navs.indexOf('#/app/project/p-staged-flag/beams') !== -1, edSel.navs.join(','));
  const bm0 = renderNavD('app/project/:id/beams', 'p-staged-flag');
  check('stageD: B17 selected into the panel', panelTextD(bm0.root).indexOf('Beam B17') !== -1);
  const ed2 = renderNavD('app/project/:id/editor', 'p-staged-flag');
  ed2.root.querySelector('[data-wb-vp-tab="frame"]').click();
  check('stageD: 3D Frame tab navigates to the Frame route', ed2.navs.indexOf('#/app/project/p-staged-flag/frame') !== -1, ed2.navs.join(','));
  const fr = renderNavD('app/project/:id/frame', 'p-staged-flag');
  check('stageD: Frame route has 3D Frame as the active tab', fr.root.querySelector('[data-wb-vp-tab="frame"]').getAttribute('aria-selected') === 'true');
  check('stageD: selection survives the switch to 3D Frame', panelTextD(fr.root).indexOf('Beam B17') !== -1);
  fr.root.querySelector('[data-wb-vp-tab="plan"]').click();
  check('stageD: 2D Plan tab navigates back to the Editor', fr.navs.indexOf('#/app/project/p-staged-flag/editor') !== -1, fr.navs.join(','));
  const ed3 = renderNavD('app/project/:id/editor', 'p-staged-flag');
  check('stageD: Editor route has 2D Plan as the active tab', ed3.root.querySelector('[data-wb-vp-tab="plan"]').getAttribute('aria-selected') === 'true');
  check('stageD: selection survives the switch back to 2D Plan', panelTextD(ed3.root).indexOf('Beam B17') !== -1);
  ed3.root.querySelector('[data-wb-vp-tab="footings"]').click();
  check('stageD: Footings tab navigates to the Footings route', ed3.navs.indexOf('#/app/project/p-staged-flag/footings') !== -1, ed3.navs.join(','));
  const ft = renderNavD('app/project/:id/footings', 'p-staged-flag');
  check('stageD: Footings route has Footings as the active tab', ft.root.querySelector('[data-wb-vp-tab="footings"]').getAttribute('aria-selected') === 'true');
  check('stageD: selection survives the switch to Footings', panelTextD(ft.root).indexOf('Beam B17') !== -1);
  check('stageD: Footings tab shows the footing plan', ft.html.indexOf('Footing plan') !== -1);
  check('stageD: footing plan labels bearing pressures', ft.html.indexOf('kN/m²') !== -1);
  check('stageD: footing pads are tappable', ft.root.querySelectorAll('[data-wb-footing]').length > 0, 'got ' + ft.root.querySelectorAll('[data-wb-footing]').length);
  ft.root.querySelectorAll('[data-wb-footing]')[0].click();
  check('stageD: tapping a pad selects that footing into the panel', panelHTML(ft.root).indexOf('Footing') !== -1);
  ft.root.querySelector('[data-wb-vp-tab="roof"]').click();
  check('stageD: Roof Truss tab navigates to the Roof route', ft.navs.indexOf('#/app/project/p-staged-flag/roof') !== -1, ft.navs.join(','));
  const rf = renderNavD('app/project/:id/roof', 'p-staged-flag');
  check('stageD: Roof route has Roof Truss as the active tab', rf.root.querySelector('[data-wb-vp-tab="roof"]').getAttribute('aria-selected') === 'true');
  // Full-scan §3.16 — the View tab's Truss T1…Tn picker is
  // removed (one member set, all trusses identical); the roof
  // route renders the truss elevation with the note, and its
  // members are tappable. The route defaults to T1.
  // Removal Worker A (1 Jan 2027, §3.16) — the View tab itself
  // is gone now, with the picker; no click is needed to prove
  // the picker is absent.
  check('stageD: no View tab on the roof route', !rf.root.querySelector('[data-wb-tab="View"]'));
  check('stageD: View tab has no truss picker (one member set)', !rf.root.querySelector('[data-wb-act="roof-truss:T1"]'));
  check('stageD: truss elevation says plainly the trusses share one member set', rf.html.indexOf('One member set') !== -1);
  check('stageD: truss members are selectable', rf.root.querySelectorAll('[data-roof-member]').length > 0, 'got ' + rf.root.querySelectorAll('[data-roof-member]').length);
  rf.root.querySelectorAll('[data-roof-member]')[0].click();
  check('stageD: tapping a truss member selects it into the panel', panelHTML(rf.root).indexOf('Truss member') !== -1);
  var rf2 = renderNavD('app/project/:id/roof', 'p-staged-flag');
  check('stageD: roof route defaults to Truss T1', rf2.html.indexOf('Truss T1 —') !== -1);

  // --- (b) Issue Report: counts match the engine, stamp refused.
  const iss = renderNavD('app/project/:id/issue', 'p-staged-flag');
  check('stageD: Issue Report renders the Critical issues card', iss.html.indexOf('Critical issues (' + expCrit + ')') !== -1, 'expected ' + expCrit);
  check('stageD: passing checks match the engine', iss.html.indexOf('Beams ' + sumD.beamsPass + ' of ' + sumD.beams + ' pass') !== -1 && iss.html.indexOf('Columns ' + sumD.columnsPass + ' of ' + sumD.columns + ' pass') !== -1 && iss.html.indexOf('Slabs ' + sumD.slabsPass + ' of ' + sumD.slabs + ' pass') !== -1 && iss.html.indexOf('Footings ' + sumD.footingsPass + ' of ' + sumD.footings + ' pass') !== -1 && iss.html.indexOf('Transfer beams ' + sumD.transferPass + ' of ' + sumD.transferBeams + ' pass') !== -1 && iss.html.indexOf('Truss members ' + sumD.roofPass + ' of ' + sumD.roofMembers + ' pass') !== -1);
  check('stageD: critical list names a failing beam and a transfer beam with no geometry', iss.html.indexOf('Beam B17') !== -1 && iss.html.indexOf('Transfer beam TB1') !== -1);
  check('stageD: critical list gives the unresolved transfer load in kN', iss.html.indexOf('4471.6') !== -1);
  // No footing overlap exists yet on this project — the overlap
  // warning only appears once transfer points are accepted (the
  // accepted pads overlap the existing pads); that state is covered
  // by the accept-all block below.
  check('stageD: warnings name the transfer points awaiting a decision and the unconfirmed loads', iss.html.indexOf('19 transfer point(s) awaiting a decision') !== -1 && iss.html.indexOf('Loads not confirmed yet') !== -1);
  check('stageD: Reviewer checklist has all 19 transfer points', iss.html.indexOf('Reviewer checklist (19)') !== -1 && (iss.html.match(/AWAITING DECISION/g) || []).length === 19, 'awaiting ' + (iss.html.match(/AWAITING DECISION/g) || []).length);
  const stampBtn = iss.root.querySelector('[data-wb-issue-stamp]');
  check('stageD: stamp is refused while the gate is blocked', !!stampBtn && stampBtn.hasAttribute('disabled') && iss.html.indexOf('Not ready to submit') !== -1);
  check('stageD: sign-off names the blockers plainly', iss.html.indexOf('critical issue(s)') !== -1 && iss.html.indexOf('checker item(s) still open') !== -1);
  // An Open button takes the engineer to the failing member.
  const openB17 = iss.root.querySelector('[data-issue-open="beams|beam:0:B17"]');
  check('stageD: a critical row has an Open button to B17', !!openB17);
  openB17.click();
  check('stageD: Open navigates to the Beams page', iss.navs.indexOf('#/app/project/p-staged-flag/beams') !== -1, iss.navs.join(','));
  const bmAfterOpen = renderNavD('app/project/:id/beams', 'p-staged-flag');
  check('stageD: Open selects B17 into the panel on the Beams page', panelTextD(bmAfterOpen.root).indexOf('Beam B17') !== -1);
  // Review & Report and Export carry the same gate — on Issue
  // itself (§3.32 removed the second Issue stamp card from Export).
  const rep = renderNavD('app/project/:id/report', 'p-staged-flag');
  check('stageD: Report page carries the Issue Report card', rep.html.indexOf('Issue report — the pre-submission gate') !== -1 && rep.html.indexOf('Not ready to submit') !== -1 && rep.html.indexOf('/issue') !== -1);
  const ex = renderNavD('app/project/:id/export', 'p-staged-flag');
  check('stageD: Export page has NO second Issue stamp card', ex.html.indexOf('Issue stamp') === -1 && !ex.root.querySelector('[data-wb-issue-stamp]'));

  // Footing overlap warning: accept all 19 transfer points through
  // the conditions picker (the real flow) — the accepted pads
  // overlap the existing pads, and the Issue Report must say so.
  const ov = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  ov.id = 'p-staged-ovl'; delete ov.builtin;
  const ovst = A2S.analysis.defaultSettings(3);
  ovst.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  ovst.stairUse = 'shared-stair'; ovst.roof = { deadBuildUp: 4.6, access: false };
  ov.analysis = { settings: ovst };
  ov.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30 };
  A2S.store.saveProject(ov);
  const ovEd = renderNavD('app/project/:id/editor', 'p-staged-ovl');
  // Full-scan §3.15 — the picker opens from the top-bar
  // Conditions button now (the Design-tab entry is removed;
  // Removal Worker A, 1 Jan 2027 §5.1, removed the panel entry
  // too). A stale selection from the earlier truss tap would
  // show the member panel instead of the summary, so Escape
  // clears it first and the editor re-renders on the summary.
  (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn({ key: 'Escape', target: ovEd.root }); });
  const ovEd2 = renderNavD('app/project/:id/editor', 'p-staged-ovl');
  ovEd2.root.querySelector('[data-wb-act="design-conditions"]').click();
  check('stageD: conditions picker opens for the overlap run', openSheets().length === 1);
  sheetEl().querySelector('[data-cond-name]').value = 'B. K. Ayomide';
  sheetEl().querySelector('[data-cond-accept-all]').click();
  check('stageD: Accept all 19 records all 19 decisions', Object.keys(((A2S.store.getProject('p-staged-ovl').analysis.transferProposal || {}).decisions) || {}).filter(function (k) { return A2S.store.getProject('p-staged-ovl').analysis.transferProposal.decisions[k].status === 'accepted'; }).length === 19);
  if (openSheets().length) closeTopSheet();
  const issO = renderNavD('app/project/:id/issue', 'p-staged-ovl');
  check('stageD: accepted pads produce a footing overlap warning', issO.html.indexOf('overlap') !== -1);
  check('stageD: all 19 accepted clears the Reviewer checklist', issO.html.indexOf('Reviewer checklist (19)') !== -1 && (issO.html.match(/AWAITING DECISION/g) || []).length === 0 && (issO.html.match(/✓ ACCEPTED/g) || []).length === 19, 'accepted ' + (issO.html.match(/✓ ACCEPTED/g) || []).length);
  // Accepted pads are built pads: the footing plan must draw them
  // as solid pads (the engine keeps them on the proposal points,
  // not in footings.footings — a plan that skipped them would lose
  // all 19 accepted pads).
  // DD6 (2 Jan 2027): the plan labels are id-only now — the long
  // "· accepted ·" label text was removed from the plan because it
  // overlapped into unreadable red jumbles at 390px (owner report).
  // The accepted-vs-proposed distinction is now the pad's own
  // rendering: accepted pads are solid rects, proposed/rejected are
  // dashed. Assert that instead, and assert the ACCEPTED status
  // still lives in the list below the plan (proposal cards).
  const ftO = renderNavD('app/project/:id/footings', 'p-staged-ovl');
  const ftPads = ftO.root.querySelectorAll('[data-wb-footing]');
  let ftSolid = 0, ftDashed = 0;
  ftPads.forEach(function (el) { if ((el.innerHTML || '').indexOf('stroke-dasharray') !== -1) ftDashed++; else ftSolid++; });
  check('stageD: footing plan draws accepted pads as solid pads', ftPads.length === 41 && ftSolid === 41 && ftDashed === 0, 'pads ' + ftPads.length + ' solid ' + ftSolid + ' dashed ' + ftDashed);
  // ...and the ACCEPTED status itself lives one tap away, in the
  // transfer-proposal modal (the page carries only the button).
  ftO.root.querySelector('[data-proposal-open]').click();
  check('stageD: proposal modal shows all 19 as ACCEPTED', (sheetHTML().match(/✓ ACCEPTED/g) || []).length === 19, 'accepted ' + (sheetHTML().match(/✓ ACCEPTED/g) || []).length);
  if (openSheets().length) closeTopSheet();
  ftO.root.querySelector('[data-wb-footing="NC1"]').click();
  check('stageD: tapping an accepted pad selects that footing', panelTextD(ftO.root).indexOf('NC1') !== -1);
  A2S.store.deleteProject('p-staged-ovl');

  // An accepted transfer point whose column fails is a real member
  // that fails — the gate must list it. Test fixture: TC1 accepted
  // with its new column forced to 100×100 mm, which the engine
  // genuinely cannot carry (397.5 kN) — the failure is the engine's,
  // not a typed-in verdict.
  const af = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  af.id = 'p-staged-accfail'; delete af.builtin;
  const afst = A2S.analysis.defaultSettings(3);
  afst.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  afst.stairUse = 'shared-stair'; afst.roof = { deadBuildUp: 4.6, access: false };
  af.analysis = { settings: afst };
  af.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30 };
  af.analysis.transferProposal = { decisions: { TC1: { status: 'accepted', by: 'Test Engineer' } } };
  af.analysis.designOverrides = { proposedColumns: { TC1: { sizeMm: [100, 100], by: 'Test Engineer' } } };
  A2S.store.saveProject(af);
  const erAf = engineRunD(af);
  const issAf = renderNavD('app/project/:id/issue', 'p-staged-accfail');
  check('stageD: accepted-but-failing transfer column is a Critical issue', issAf.html.indexOf('Transfer column NC1') !== -1 && issAf.html.indexOf('Critical issues (' + expectedCritD(erAf) + ')') !== -1, 'expected ' + expectedCritD(erAf));
  A2S.store.deleteProject('p-staged-accfail');

  // --- (c) Quick Fix in the properties panel.
  // Removal Worker B (1 Jan 2027, §5.1) — a row tap opens the
  // modal now, it no longer selects into the panel. The selection
  // is made from the editor tree (tree row navigates to Beams with
  // the member in the panel); the passing-row lookup below only
  // finds the member id, it does not tap the row.
  const qf = renderNavD('app/project/:id/beams', 'p-staged-flag');
  // The list defaults to the Failed filter — switch to Passing for
  // a passing member. (Real member rows only: the "worst members"
  // strip at the top uses a2s-worst-row, which never carries the
  // fail class, so a bare no-fail filter would pick failing B17.)
  qf.root.querySelector('[data-filter="passing"]').click();
  const passingRow = qf.root.querySelectorAll('[data-member]').filter(function (r) { return (r.className || '').indexOf('a2s-member-row') !== -1 && (r.className || '').indexOf('a2s-member-row-fail') === -1; })[0];
  check('stageD: the beams page has a passing member row to tap', !!passingRow);
  const passingKey = passingRow.getAttribute('data-member');
  const qfEdP = renderNavD('app/project/:id/editor', 'p-staged-flag');
  qfEdP.root.querySelector('[data-wb-member="' + passingKey + '"]').click();
  const qfPass = renderNavD('app/project/:id/beams', 'p-staged-flag');
  check('stageD: a passing member gets no Quick Fix button', !qfPass.root.querySelector('[data-wb-quick-fix]'));
  const qfEdB = renderNavD('app/project/:id/editor', 'p-staged-flag');
  qfEdB.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  const qfB = renderNavD('app/project/:id/beams', 'p-staged-flag');
  const qfBtn = qfB.root.querySelector('[data-wb-quick-fix]');
  check('stageD: failing B17 gets a Quick Fix button', !!qfBtn);
  check('stageD: Quick Fix states the real Fix-it proposal', panelTextD(qfB.root).indexOf('Quick fix: Deepen the beam by 50 mm') !== -1 && panelTextD(qfB.root).indexOf('Depth 450 mm → 500 mm') !== -1);
  // Without an engineer name the fix is refused and nothing is saved.
  qfB.root.querySelector('[data-wb-quick-fix]').click();
  check('stageD: Quick Fix without a name is blocked', qfB.toasts.some(function (t) { return t.indexOf('Enter your name') !== -1; }) && !(A2S.store.getProject('p-staged-flag').analysis.designOverrides || {}).beams, qfB.toasts.join(' | '));
  // Enter the name through the Design conditions picker (the real
  // path — the top-bar Conditions button, 1 Jan 2027 §5.1), then
  // apply the fix to B17 and to B12.
  // DD5 (2 Jan 2027) — the picker's Apply button is gone with
  // its settings fields; the name field saves on change now (the
  // Loads-page pattern), so the name is recorded as soon as it
  // is typed. This pin drives the name field, not Apply.
  qfB.root.querySelector('[data-wb-act="design-conditions"]').click();
  check('stageD: conditions picker opens from the top bar', openSheets().length === 1);
  (function () {
    var nameEl = sheetEl().querySelector('[data-cond-name]');
    nameEl.value = 'B. K. Ayomide';
    (nameEl._listeners.change || []).slice().forEach(function (fn) { fn({ target: nameEl, currentTarget: nameEl, preventDefault: function () {} }); });
  })();
  check('stageD: name saved through the picker', (A2S.store.getProject('p-staged-flag').analysis.designSettings || {}).engineerName === 'B. K. Ayomide');
  if (openSheets().length) closeTopSheet();
  const qfEd12 = renderNavD('app/project/:id/editor', 'p-staged-flag');
  qfEd12.root.querySelector('[data-wb-member="beam:0:B12"]').click();
  const qfEd17 = renderNavD('app/project/:id/editor', 'p-staged-flag');
  qfEd17.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  const qf2 = renderNavD('app/project/:id/beams', 'p-staged-flag');
  const qfBtn2 = qf2.root.querySelector('[data-wb-quick-fix]');
  qfBtn2.click();
  check('stageD: Quick Fix disables the button while it runs', qfBtn2.disabled === true);
  check('stageD: Quick Fix shows Applying fix… in the status line', qf2.root.querySelector('[data-wb-quick-fix-status]').textContent.indexOf('Applying fix') !== -1);
  const qfEd12b = renderNavD('app/project/:id/editor', 'p-staged-flag');
  qfEd12b.root.querySelector('[data-wb-member="beam:0:B12"]').click();
  const qf3 = renderNavD('app/project/:id/beams', 'p-staged-flag');
  const qfBtn3 = qf3.root.querySelector('[data-wb-quick-fix]');
  qfBtn3.click();
  check('stageD: B12 Quick Fix also disables while it runs', qfBtn3.disabled === true);

  // --- Stamp success: a minimal synthetic clean project reaches
  // the gate once the engineer enters the missing inputs (storey
  // height, wind + Sb, bearing, pitch) — all real inputs, never
  // invented values. (H8, 1 Jan 2027: the 3-Bedroom Bungalow this
  // used is deleted. The flagship cannot pass the gate — its two
  // ground-floor stair flights fail the 175 mm riser limit and 8
  // ground beams + 5 columns fail — so the stamp-success path is
  // proven on this minimal test-only synthetic project instead:
  // one 6x4 m room, 4 columns, 4 beams, no stairs, no transfers.
  // It is test-only data, never shipped as an example.)
  const db = {
    id: 'p-staged-clean', name: 'Synthetic clean room',
    blurb: 'Test-only synthetic project for the stamp-success path (H8).',
    storeys: [{
      name: 'Ground floor', level: 0, height: 3.0,
      walls: [
        { x1: 0, y1: 0, x2: 6, y2: 0 }, { x1: 6, y1: 0, x2: 6, y2: 4 },
        { x1: 6, y1: 4, x2: 0, y2: 4 }, { x1: 0, y1: 4, x2: 0, y2: 0 }
      ],
      rooms: [{ name: 'Room', type: 'Sitting Room', polygon: [[0, 0], [6, 0], [6, 4], [0, 4]], labelAt: [3, 2] }],
      stairs: []
    }]
  };
  const dbst = A2S.analysis.defaultSettings(db.storeys.length);
  dbst.floorUses = db.storeys.map(function () { return 'dwelling'; });
  dbst.stairUse = 'shared-stair'; dbst.roof = { deadBuildUp: 4.6, access: false };
  dbst.storeyHeightM = 3.0; dbst.wind = { speedMs: 33, source: 'test' };
  db.analysis = { settings: dbst };
  db.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide', windSb: 1.64, windCpeW: 0.7, windCpeL: -0.3, windAltitudeM: 0 };
  A2S.store.saveProject(db);
  const issB = renderNavD('app/project/:id/issue', 'p-staged-clean');
  check('stageD: clean project with all inputs entered has zero critical issues', issB.html.indexOf('Critical issues (0)') !== -1);
  check('stageD: clean project gate reads Ready to submit', issB.html.indexOf('✓ Ready to submit') !== -1);
  const stampBtnB = issB.root.querySelector('[data-wb-issue-stamp]');
  check('stageD: stamp button is enabled when the gate is ready', !!stampBtnB && !stampBtnB.hasAttribute('disabled'));
  stampBtnB.click();
  check('stageD: stamp click disables the button while it checks the gate', stampBtnB.disabled === true);
  check('stageD: stamp click shows Checking the gate… in the status line', issB.root.querySelector('[data-wb-issue-stamp-status]').textContent.indexOf('Checking the gate') !== -1);

  // --- 390px: tab row scrolls, tabs are 44px targets, every Stage D
  // route renders at phone width. (Real-phone touch is still owed —
  // the harness cannot tap a real screen.)
  var styleTextD = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleTextD += c.textContent || ''; });
  check('stageD: viewport tab row scrolls horizontally', styleTextD.indexOf('.a2s-vp-tabs{display:flex;gap:4px;overflow-x:auto') !== -1);
  check('stageD: viewport tabs are 44px tap targets with text labels', styleTextD.indexOf('.a2s-vp-tab{flex:0 0 auto;min-height:44px') !== -1);
  check('stageD: tab row goes edge-to-edge at phone width', styleTextD.indexOf('.a2s-vp-tabs{margin-left:-16px;margin-right:-16px') !== -1);
  ['editor', 'frame', 'footings', 'roof'].forEach(function (r) {
    const rr = renderNavD('app/project/:id/' + r, 'p-staged-flag');
    check('stageD: ' + r + ' renders at 390px with the tab row', rr.root.querySelectorAll('[data-wb-vp-tab]').length === 4 && rr.html.length > 1000, 'tabs ' + rr.root.querySelectorAll('[data-wb-vp-tab]').length);
  });
  // The Issue Report is a workbench page, not a viewport — it has
  // no tab row, and must still render at phone width.
  const rrIss = renderNavD('app/project/:id/issue', 'p-staged-flag');
  check('stageD: issue renders at 390px (no tab row — it is not a viewport)', rrIss.root.querySelectorAll('[data-wb-vp-tab]').length === 0 && rrIss.html.indexOf('Critical issues (') !== -1, 'tabs ' + rrIss.root.querySelectorAll('[data-wb-vp-tab]').length);

  // --- Flagship + synthetic clean project: tabs + Issue Report.
  // (H8, 1 Jan 2027: the six samples this loop ran over are
  // deleted. The flagship is already covered above as
  // p-staged-flag; the synthetic clean project gets the same
  // tabs + Issue Report checks here.)
  {
    const se = renderNavD('app/project/:id/editor', 'p-staged-clean');
    check('stageD: clean project shows the four viewport tabs', se.root.querySelectorAll('[data-wb-vp-tab]').length === 4, 'got ' + se.root.querySelectorAll('[data-wb-vp-tab]').length);
    const si = renderNavD('app/project/:id/issue', 'p-staged-clean');
    check('stageD: clean project renders the Issue Report', si.html.indexOf('Critical issues (') !== -1 && si.html.indexOf('Reviewer checklist (') !== -1 && si.html.indexOf('Ready to submit') !== -1);
  }

  // Deferred checks: the Quick Fix timers (60 ms) and the stamp
  // timer (60 ms) fire before the final tally at 300 ms.
  globalThis.__stageDCheck = function () {
    // B17: the real fix was applied (depth 450 → 500) but the beam
    // still fails — deepening does not fix the width problem, and
    // the panel must say so honestly. B12: the same fix no longer
    // flips it at 0.87·fy (1 Jan 2027: right-support As,req 1526.8
    // mm² > 3Y25's 1472.7 mm², no bars fit) — it fails the same
    // way, and the panel must say so honestly.
    var p = A2S.store.getProject('p-staged-flag');
    var ov = (p.analysis && p.analysis.designOverrides) || {};
    var b17ov = (ov.beams || {})['0:B17'];
    var b12ov = (ov.beams || {})['0:B12'];
    check('stageD: Quick Fix saved the B17 override (depth 500)', !!(b17ov && b17ov.depthMm === 500), JSON.stringify(b17ov));
    check('stageD: Quick Fix saved the B12 override (depth 500)', !!(b12ov && b12ov.depthMm === 500), JSON.stringify(b12ov));
    var bm2 = renderNavD('app/project/:id/beams', 'p-staged-flag');
    // B12 does NOT flip here (was "B12 now passes — 84 of 91"
    // before the 0.87 steel-factor change, 1 Jan 2027): in this
    // fixture (parking-F ground floor) B12 fails on right-support
    // flexure, M 219.0 kNm, As,req 1526.8 mm² at 0.87·fy — past the
    // 3Y25 (1472.7 mm²) that fits a 225 mm beam, so no bars fit
    // (ratio 99) even deepened to 500 (d 459). At 0.95·fy As,req
    // was 1398.2 mm² and 3Y25 fit. Same width problem as B17:
    // the depth fix cannot fix it, and the count stays 82 of 91.
    // (The depth-500 flip with worst 0.904 holds only on the clean
    // design, where B12's right support is lighter — not here.)
    check('stageD: B12 still fails after the depth fix — beams 82 of 91 pass', bm2.html.indexOf('82 of 91 pass') !== -1);
    // Removal Worker B (1 Jan 2027, §5.1) — a row tap opens the
    // modal now, it no longer selects into the panel; the panel
    // reads come from the editor-tree selection instead.
    function selectTreeD(key) {
      var ed = renderNavD('app/project/:id/editor', 'p-staged-flag');
      ed.root.querySelector('[data-wb-member="' + key + '"]').click();
      return renderNavD('app/project/:id/beams', 'p-staged-flag');
    }
    var bmB17 = selectTreeD('beam:0:B17');
    check('stageD: B17 panel still shows FAIL after the fix (honest)', panelTextD(bmB17.root).indexOf('FAIL') !== -1 && panelTextD(bmB17.root).indexOf('500 mm') !== -1);
    // Removal Worker B (1 Jan 2027, §5.1) — a row tap opens the
    // modal now. B12 still FAILS after the fix (see above), so its
    // honest verdict is read off its own full calculation, opened
    // directly by its row tap (All filter lists every member).
    var bmB12 = renderNavD('app/project/:id/beams', 'p-staged-flag');
    bmB12.root.querySelector('[data-filter="all"]').click();
    bmB12.root.querySelector('[data-member="beam:0:B12"]').click();
    check('stageD: B12 modal shows FAIL after the fix (honest)', openSheets().length === 1 && sheetHTML().indexOf('✗ FAIL') !== -1);
    closeTopSheet();
    // Clean project: the stamp was recorded, shows on the Issue page, and a
    // new critical issue withdraws the wording.
    var pb = A2S.store.getProject('p-staged-clean');
    check('stageD: stamp recorded the engineer and the date', !!(pb.issued && pb.issued.by === 'B. K. Ayomide' && typeof pb.issued.at === 'string' && pb.issued.at.length >= 10), JSON.stringify(pb.issued));
    var issB2 = renderNavD('app/project/:id/issue', 'p-staged-clean');
    check('stageD: Issue Report shows the ISSUED banner after stamping', issB2.html.indexOf('✓ ISSUED — B. K. Ayomide') !== -1);
    check('stageD: stamp button becomes Re-stamp after stamping', issB2.html.indexOf('Re-stamp as issued') !== -1);
    var exB = renderNavD('app/project/:id/export', 'p-staged-clean');
    // Removal Worker B (1 Jan 2027, §3.32) — the ISSUED banner on
    // Export lived in the removed Issue stamp card; Issue is the
    // stamp's home, Export shows no banner.
    check('stageD: Export page shows no ISSUED banner (stamp lives on Issue)', exB.html.indexOf('✓ ISSUED — B. K. Ayomide') === -1);
    pb.analysis.settings.wind = { speedMs: null, source: '', notGoverning: false };
    A2S.store.saveProject(pb);
    var issB3 = renderNavD('app/project/:id/issue', 'p-staged-clean');
    check('stageD: a new critical issue withdraws the stamp wording', issB3.html.indexOf('Issue stamp no longer holds') !== -1);
    A2S.store.deleteProject('p-staged-flag');
    A2S.store.deleteProject('p-staged-clean');
  };
}

console.log('\n== Stage E coverage (audit trail, Engineer/Checker role toggle) ==');
{
  function renderNavE(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function rowE(root, key) {
    return root.querySelector('[data-member="' + key + '"]');
  }
  function panelTextE(root) {
    const b = root.querySelector('[data-wb-panel-body]');
    if (!b) return '';
    let out = '';
    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) { out += n.textContent || ''; return; }
      (n.children || []).forEach(walk);
    })(b);
    return out;
  }
  for (var ei = 0; ei < 5 && openSheets().length; ei++) closeTopSheet();

  // Fresh flagship copy with the real test inputs + engineer name.
  const ef = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  ef.id = 'p-stageE-flag'; delete ef.builtin;
  const est = A2S.analysis.defaultSettings(3);
  est.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  est.stairUse = 'shared-stair'; est.roof = { deadBuildUp: 4.6, access: false };
  ef.analysis = { settings: est };
  ef.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide' };
  A2S.store.saveProject(ef);

  // --- (d) Audit trail: a fresh project has no entries — nothing is seeded.
  // Removal Worker B (1 Jan 2027, §3.30) — the #/audit route is
  // gone, merged into Issue as a History section. The same empty
  // state and entry list live there now.
  const au0 = renderNavE('app/project/:id/issue', 'p-stageE-flag');
  check('stageE: Issue History shows the empty state on a fresh project', au0.html.indexOf('No activity recorded yet') !== -1);
  check('stageE: Issue carries the History section (the merged audit trail)', au0.html.indexOf('History') !== -1);
  check('stageE: audit route is gone', A2S.routes['app/project/:id/audit'] === undefined);
  check('stageE: Issue is a workbench page (ribbon + tree)', au0.root.querySelectorAll('[data-wb-role]').length === 2 && au0.html.indexOf('Recent activity') === -1);

  // --- Transfer accept-all through the conditions picker records a real event.
  const tp = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  tp.id = 'p-stageE-tp'; delete tp.builtin;
  const tpst = A2S.analysis.defaultSettings(3);
  tpst.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  tpst.stairUse = 'shared-stair'; tpst.roof = { deadBuildUp: 4.6, access: false };
  tp.analysis = { settings: tpst };
  tp.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide' };
  A2S.store.saveProject(tp);
  const tpEd = renderNavE('app/project/:id/editor', 'p-stageE-tp');
  // Removal Worker A (1 Jan 2027, §5.1) — the picker opens from
  // the top-bar Conditions button now (the panel entry is gone);
  // Escape clears any stale selection so the summary shows.
  (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn({ key: 'Escape', target: tpEd.root }); });
  const tpEd2 = renderNavE('app/project/:id/editor', 'p-stageE-tp');
  tpEd2.root.querySelector('[data-wb-act="design-conditions"]').click();
  check('stageE: conditions picker opens for the transfer run', openSheets().length === 1);
  sheetEl().querySelector('[data-cond-accept-all]').click();
  const tpStored = A2S.store.getProject('p-stageE-tp');
  check('stageE: Accept all 19 records all 19 decisions', Object.keys(((tpStored.analysis.transferProposal || {}).decisions) || {}).filter(function (k) { return tpStored.analysis.transferProposal.decisions[k].status === 'accepted'; }).length === 19);
  check('stageE: transfer decision recorded in the audit trail', (tpStored.audit || []).some(function (e) { return e.kind === 'transfer' && e.text.indexOf('Accepted 19 transfer points') !== -1 && e.by === 'B. K. Ayomide'; }));
  if (openSheets().length) closeTopSheet();

  // --- Dashboard Recent activity feed (removed 1 Jan 2027, §3.6)
  // — the feed duplicated the audit page, so it is gone; the
  // transfer decision lives in the audit trail, which is the one
  // activity record.
  const dash = renderNavE('app', 'x');
  check('stageE: dashboard has no Recent activity feed', dash.html.indexOf('Recent activity') === -1);
  check('stageE: transfer decision is in the audit trail, not a feed', (A2S.store.getProject('p-stageE-tp').audit || []).some(function (e) { return e.text.indexOf('Accepted 19 transfer points') !== -1 && e.by === 'B. K. Ayomide'; }));

  // --- Opening a sample copy records its real import event.
  // (H8, 1 Jan 2027: EXAMPLES[2] — the duplex — is deleted. The
  // flagship is the only example left, so the copy is opened from
  // its dashboard card instead. The flagship's open is deduped
  // (openExampleOnce returns the existing copy when one matches),
  // and this test already holds flagship clones — so the clones
  // are cleared first, the fresh copy is opened, and the one the
  // later checks need (p-stageE-flag) is recreated identically.)
  const ex2 = A2S.data.EXAMPLES[0];
  const dash2 = renderNavE('app', 'x');
  const openBtns = dash2.root.querySelectorAll('[data-act="open-sample"]');
  let openEx2 = null;
  openBtns.forEach(function (b) { if (b.getAttribute('data-id') === ex2.id) openEx2 = b; });
  check('stageE: dashboard has an Open-a-copy button for ' + ex2.name, !!openEx2);
  // Clear every flagship clone so the open creates a fresh copy
  // (name or sourceExampleId match = the dedupe fingerprint).
  const FLAG_NAMES = [ex2.name, '3-Storey Apartment Block with Ground-Floor Parking'];
  A2S.store.listProjects().forEach(function (p) {
    if (p && !p.builtin && (p.sourceExampleId === ex2.id || FLAG_NAMES.indexOf(p.name) !== -1)) A2S.store.deleteProject(p.id);
  });
  const beforeIds = {};
  A2S.store.listProjects().forEach(function (p) { beforeIds[p.id] = true; });
  openEx2.click();
  const copies = A2S.store.listProjects().filter(function (p) { return !beforeIds[p.id]; });
  check('stageE: opening a sample creates exactly one copy', copies.length === 1, 'got ' + copies.length);
  const copyAud = (copies[0] && copies[0].audit) || [];
  check('stageE: the copy starts with its real import event only', copyAud.length === 1 && copyAud[0].kind === 'import' && copyAud[0].text.indexOf('Opened a copy of') !== -1, JSON.stringify(copyAud));
  const dash3 = renderNavE('app', 'x');
  check('stageE: dashboard shows no feed for the sample-open event', dash3.html.indexOf('Recent activity') === -1);
  if (copies[0]) A2S.store.deleteProject(copies[0].id);
  // Recreate p-stageE-flag identically (the later checks need it).
  const ef2 = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  ef2.id = 'p-stageE-flag'; delete ef2.builtin;
  const est2 = A2S.analysis.defaultSettings(3);
  est2.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  est2.stairUse = 'shared-stair'; est2.roof = { deadBuildUp: 4.6, access: false };
  ef2.analysis = { settings: est2 };
  ef2.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide' };
  A2S.store.saveProject(ef2);

  // --- (e) Role toggle: Engineer is the default, Checker flips the panel.
  // Removal Worker B (1 Jan 2027, §5.1) — a Beams row tap opens
  // the modal now, it no longer selects into the panel. Selections
  // here are made from the editor tree (tree row navigates to Beams
  // with the member in the panel).
  function selectViaTreeE(key) {
    const ed = renderNavE('app/project/:id/editor', 'p-stageE-flag');
    ed.root.querySelector('[data-wb-member="' + key + '"]').click();
    return renderNavE('app/project/:id/beams', 'p-stageE-flag');
  }
  const bm = renderNavE('app/project/:id/beams', 'p-stageE-flag');
  check('stageE: ribbon carries the Engineer/Checker toggle', bm.root.querySelectorAll('[data-wb-role]').length === 2);
  check('stageE: Engineer is the default role', bm.root.querySelector('[data-wb-role="engineer"]').getAttribute('aria-pressed') === 'true' && bm.root.querySelector('[data-wb-role="checker"]').getAttribute('aria-pressed') === 'false');
  bm.root.querySelector('[data-wb-role="checker"]').click();
  check('stageE: switching to Checker flips the toggle', bm.root.querySelector('[data-wb-role="checker"]').getAttribute('aria-pressed') === 'true' && bm.root.querySelector('[data-wb-role="engineer"]').getAttribute('aria-pressed') === 'false');
  check('stageE: switching to Checker re-renders the same page', bm.navs.indexOf('#/app/project/p-stageE-flag/beams') !== -1, bm.navs.join(','));
  const bmC = selectViaTreeE('beam:0:B17');
  check('stageE: Checker panel shows the Review comment box', !!bmC.root.querySelector('[data-wb-review-comment]'));
  check('stageE: Checker panel shows Accept and Reject with text labels', !!bmC.root.querySelector('[data-wb-review-accept]') && !!bmC.root.querySelector('[data-wb-review-reject]') && panelTextE(bmC.root).indexOf('Accept') !== -1 && panelTextE(bmC.root).indexOf('Reject') !== -1);
  check('stageE: Checker panel has no Quick Fix button', !bmC.root.querySelector('[data-wb-quick-fix]'));
  // DD5 (2 Jan 2027) — the panel's checks table is gone (the
  // Detail sheet is the one home); the Checker panel keeps the
  // verdict + fail reason (short) and the "Open full
  // calculation" link to the sheet.
  check('stageE: Checker panel keeps the verdict + fail reason (short, no checks table)', panelTextE(bmC.root).indexOf('Beam B17') !== -1 && bmC.html.slice(bmC.html.indexOf('data-wb-panel-body')).indexOf('a2s-checks') === -1 && bmC.html.slice(bmC.html.indexOf('data-wb-panel-body')).indexOf('Open full calculation') !== -1);
  // Reject without a comment is refused and stores nothing.
  bmC.root.querySelector('[data-wb-review-reject]').click();
  check('stageE: Reject without a comment is refused', bmC.toasts.some(function (t) { return t.indexOf('Give a reason for rejecting') !== -1; }), bmC.toasts.join(' | '));
  check('stageE: refused Reject stores nothing', !(((A2S.store.getProject('p-stageE-flag').analysis || {}).checkerReviews || {})['beam:0:B17']));
  // Accept B17 with a comment; reject B3 with a comment (both timers fire before the tally).
  bmC.root.querySelector('[data-wb-review-comment]').value = 'Checked against BS 8110 cl. 3.4.4 — passes.';
  bmC.root.querySelector('[data-wb-review-accept]').click();
  check('stageE: Accept disables the button while it records', bmC.root.querySelector('[data-wb-review-accept]').disabled === true);
  check('stageE: Accept shows Recording acceptance… in the status line', bmC.root.querySelector('[data-wb-review-status]').textContent.indexOf('Recording acceptance') !== -1);
  const bmC3 = selectViaTreeE('beam:0:B3');
  bmC3.root.querySelector('[data-wb-review-comment]').value = 'Width governs — needs widening, not deepening.';
  bmC3.root.querySelector('[data-wb-review-reject]').click();
  check('stageE: Reject disables the button while it records', bmC3.root.querySelector('[data-wb-review-reject]').disabled === true);
  // Conditions picker: Reset Defaults is refused in Checker mode.
  // DD5 (2 Jan 2027) — Apply settings is gone with the modal's
  // settings fields; the checker's review-only refusal is pinned
  // on Reset Defaults (the remaining settings action in the
  // picker) instead.
  bmC3.root.querySelector('[data-wb-act="design-conditions"]').click();
  check('stageE: conditions picker opens in Checker mode', openSheets().length === 1);
  check('stageE: Reset Defaults exists in the picker (the remaining settings action)', !!sheetEl().querySelector('[data-cond-reset]'));
  sheetEl().querySelector('[data-cond-reset]').click();
  check('stageE: Reset Defaults is refused in Checker mode', bmC3.toasts.some(function (t) { return t.indexOf('review-only') !== -1; }), bmC3.toasts.join(' | '));
  if (openSheets().length) closeTopSheet();
  // Modal Fix-it is refused in Checker mode too.
  // DD2 (2 Jan 2027) — the panel's "Open full calculation" now
  // goes to the member's Detail sheet (spec F), not the Checks
  // modal, so the modal is reached here by tapping the member's
  // row on the Checks page.
  const bmM = renderNavE('app/project/:id/beams', 'p-stageE-flag');
  const allF = bmM.root.querySelectorAll('[data-filter="all"]');
  if (allF.length) allF[0].click();
  bmM.root.querySelector('[data-member="beam:0:B3"]').click();
  check('stageE: member modal opens in Checker mode', openSheets().length === 1);
  const fixBtn = sheetEl().querySelector('[data-fix]');
  check('stageE: modal has a Fix-it button to refuse', !!fixBtn);
  if (fixBtn) fixBtn.click();
  check('stageE: modal Fix-it is refused in Checker mode', bmM.toasts.some(function (t) { return t.indexOf('review-only') !== -1; }), bmM.toasts.join(' | '));
  check('stageE: refused Fix-it saved no override', !((A2S.store.getProject('p-stageE-flag').analysis.designOverrides || {}).beams));
  if (openSheets().length) closeTopSheet();
  // Switching back to Engineer restores the editing controls.
  bmC3.root.querySelector('[data-wb-role="engineer"]').click();
  check('stageE: switching back to Engineer flips the toggle', bmC3.root.querySelector('[data-wb-role="engineer"]').getAttribute('aria-pressed') === 'true');
  const bmE = selectViaTreeE('beam:0:B17');
  check('stageE: Engineer panel shows the Quick Fix again', !!bmE.root.querySelector('[data-wb-quick-fix]'));
  check('stageE: Engineer panel has no Review comment box', !bmE.root.querySelector('[data-wb-review-comment]'));
  // Quick Fix on B12 in Engineer mode (timer) — also proves the fix audit event.
  const bmE12 = selectViaTreeE('beam:0:B12');
  bmE12.root.querySelector('[data-wb-quick-fix]').click();
  check('stageE: Quick Fix disables the button while it runs', bmE12.root.querySelector('[data-wb-quick-fix]').disabled === true);
  // Export IFC (timer) — proves the export audit event.
  const exE = renderNavE('app/project/:id/export', 'p-stageE-flag');
  exE.root.querySelector('[data-export-open="ifc"]').click();
  check('stageE: IFC scope modal opens', openSheets().length === 1);
  sheetEl().querySelector('[data-export-scope="whole"]').click();
  check('stageE: export disables the scope button while it prepares', sheetEl().querySelector('[data-export-scope="whole"]').disabled === true);

  // --- 390px: role toggle is a 44px target, Issue + dashboard render at phone width.
  var styleTextE = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleTextE += c.textContent || ''; });
  check('stageE: role toggle buttons are 44px tap targets with text labels', styleTextE.indexOf('.a2s-role-btn{min-height:44px') !== -1);
  check('stageE: review comment box is full-width with a 44px minimum', styleTextE.indexOf('.a2s-review textarea{width:100%;min-height:44px') !== -1);
  const au390 = renderNavE('app/project/:id/issue', 'p-stageE-flag');
  check('stageE: Issue renders at 390px with the role toggle and History', au390.root.querySelectorAll('[data-wb-role]').length === 2 && au390.html.length > 1000 && au390.html.indexOf('History') !== -1);
  const dash390 = renderNavE('app', 'x');
  check('stageE: dashboard renders at 390px without the activity feed', dash390.html.indexOf('Recent activity') === -1 && dash390.html.length > 1000);

  // --- Flagship + six samples: Issue History + role toggle on every sample.
  A2S.data.EXAMPLES.forEach(function (sample, i) {
    if (i === 0) return;
    const c = JSON.parse(JSON.stringify(sample));
    c.id = 'p-stageE-' + i; delete c.builtin;
    const n = c.storeys.length;
    const st = A2S.analysis.defaultSettings(n);
    st.floorUses = c.storeys.map(function () { return 'dwelling'; });
    st.stairUse = 'shared-stair';
    st.roof = { deadBuildUp: 4.6, access: false };
    c.analysis = { settings: st };
    A2S.store.saveProject(c);
    const sa = renderNavE('app/project/:id/issue', c.id);
    check('stageE: sample ' + sample.name + ' renders the Issue History empty state', sa.html.indexOf('No activity recorded yet') !== -1 && sa.root.querySelectorAll('[data-wb-role]').length === 2);
    A2S.store.deleteProject(c.id);
  });

  // Deferred checks: the checker-decision, Quick Fix and export
  // timers (60 ms) fire before the final tally at 300 ms.
  globalThis.__stageECheck = function () {
    var pe = A2S.store.getProject('p-stageE-flag');
    var revs = ((pe.analysis || {}).checkerReviews) || {};
    var r17 = revs['beam:0:B17'], r3 = revs['beam:0:B3'];
    check('stageE: checker Accept stored with name, date and comment', !!(r17 && r17.status === 'accepted' && r17.by === 'B. K. Ayomide' && r17.comment.indexOf('BS 8110') !== -1 && typeof r17.at === 'string' && r17.at.length >= 10), JSON.stringify(r17));
    check('stageE: checker Reject stored with its reason', !!(r3 && r3.status === 'rejected' && r3.by === 'B. K. Ayomide' && r3.comment.indexOf('Width governs') !== -1), JSON.stringify(r3));
    check('stageE: checker decision recorded in the audit trail', (pe.audit || []).some(function (e) { return e.kind === 'checker' && e.text.indexOf('accepted Beam B17') !== -1; }) && (pe.audit || []).some(function (e) { return e.kind === 'checker' && e.text.indexOf('rejected Beam B3') !== -1; }));
    check('stageE: checker decisions survive save/reload', (function () {
      var re = A2S.store.getProject('p-stageE-flag');
      return !!(((re.analysis || {}).checkerReviews || {})['beam:0:B17']);
    })());
    // The gate uses the SAME checker list: 19 transfer points
    // awaiting + 1 rejected member = 20 open, and the rejected
    // member is listed with its reason and an Open button.
    var issE = renderNavE('app/project/:id/issue', 'p-stageE-flag');
    check('stageE: Reviewer checklist gains the member reviews (19 + 2)', issE.html.indexOf('Reviewer checklist (21)') !== -1, 'checklist ' + (issE.html.match(/Reviewer checklist \(\d+\)/) || ['?'])[0]);
    // Badge counts are read off the checklist card alone: the
    // workbench panel below it can show the same member's recorded
    // review when a stale selection from an earlier stage points
    // at B17 (Removal Worker B, 1 Jan 2027 — the G5 row tap no
    // longer moves the selection off it).
    var chkSliceE = issE.html.slice(issE.html.indexOf('Reviewer checklist ('), issE.html.indexOf('Ready to submit'));
    check('stageE: checklist shows the accepted member review', chkSliceE.indexOf('Member review — Beam B17') !== -1 && (chkSliceE.match(/✓ ACCEPTED/g) || []).length === 1);
    check('stageE: checklist shows the rejected member with its reason', chkSliceE.indexOf('Member review — Beam B3') !== -1 && chkSliceE.indexOf('Width governs') !== -1 && (chkSliceE.match(/✗ REJECTED/g) || []).length === 1);
    check('stageE: rejected member blocks the stamp through the same gate', issE.html.indexOf('20 checker item(s) still open') !== -1 && issE.root.querySelector('[data-wb-issue-stamp]').hasAttribute('disabled'));
    check('stageE: member review row has an Open button to the member', !!issE.root.querySelector('[data-issue-open="beams|beam:0:B3"]'));
    // Audit trail (now the Issue History section, §3.30): newest
    // first — Exported IFC, then the fix, then the checker
    // decisions. Read the order off the History section alone —
    // the checklist above it lists the same reviews.
    var auE = renderNavE('app/project/:id/issue', 'p-stageE-flag');
    var histE = auE.html.slice(auE.html.indexOf('History ('));
    check('stageE: History lists the export, fix and checker events', histE.indexOf('Exported IFC') !== -1 && histE.indexOf('Checker accepted Beam B17') !== -1 && histE.indexOf('Checker rejected Beam B3') !== -1);
    check('stageE: History is newest first', histE.indexOf('Exported IFC') !== -1 && histE.indexOf('Exported IFC') < histE.indexOf('Checker rejected Beam B3') && histE.indexOf('Checker rejected Beam B3') < histE.indexOf('Checker accepted Beam B17'), 'order wrong');
    check('stageE: History entries carry who and when', histE.indexOf('B. K. Ayomide') !== -1 && /\b20\d\d\b/.test(histE));
    // Quick Fix audit + the fix itself.
    var ov = (pe.analysis && pe.analysis.designOverrides) || {};
    check('stageE: Quick Fix saved the B12 override (depth 500)', !!((ov.beams || {})['0:B12'] && (ov.beams || {})['0:B12'].depthMm === 500), JSON.stringify((ov.beams || {})['0:B12']));
    check('stageE: fix recorded in the audit trail', (pe.audit || []).some(function (e) { return e.kind === 'fix' && e.text.indexOf('B12') !== -1; }));
    check('stageE: export recorded in the audit trail', (pe.audit || []).some(function (e) { return e.kind === 'export' && e.text.indexOf('Exported IFC') !== -1 && e.text.indexOf('whole project') !== -1; }));
    // Engineer panel shows the recorded decision read-only.
    // (Removal Worker B, 1 Jan 2027, §5.1 — the selection comes
    // from the editor tree now; a row tap opens the modal.)
    var bmE2 = selectViaTreeE('beam:0:B17');
    check('stageE: Engineer panel shows the recorded checker decision', panelTextE(bmE2.root).indexOf('✓ ACCEPTED') !== -1 && panelTextE(bmE2.root).indexOf('B. K. Ayomide') !== -1);
    check('stageE: Engineer panel shows the decision without the comment box', !bmE2.root.querySelector('[data-wb-review-comment]'));
    // Dashboard feed is removed (§3.6, 1 Jan 2027) — the checker
    // decision and the export live in the audit trail (asserted
    // above from the stored project), and the dashboard shows no
    // feed at all.
    var dashE = renderNavE('app', 'x');
    check('stageE: dashboard shows no feed for the checker decision or export', dashE.html.indexOf('Recent activity') === -1 && dashE.html.indexOf('Checker accepted Beam B17') === -1);
    A2S.store.deleteProject('p-stageE-flag');
    A2S.store.deleteProject('p-stageE-tp');
  };

  console.log('\n== Stage F coverage (canvas patterns: rulers, shortcuts, draw tools, dimensions, grid labels, mode banner, light paper, Room Loads / Moment Curves) ==');
  {
    function renderNavF(route, id) {
      const root = fakeRoot();
      const navs = [];
      const toasts = [];
      const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
      A2S.routes[route](root, ctx);
      return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
    }
    // Pointer-event dispatch on a stub element (the stub only
    // dispatches click); planview listens for pointerdown/move/up.
    function ptr(el, type, x, y, target) {
      var ev = { button: 0, pointerType: 'mouse', clientX: x, clientY: y, target: target || el, preventDefault: function () {} };
      (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
    }
    function screenXY(svg, mx, my) {
      var st = svg._a2sPlan;
      // (1 Jan 2027, plan-drawing fix: the plan renders model +y
      // up-screen, so a model point (mx, my) sits at screen y
      // ty - my*k, not ty + my*k.)
      return { x: st.tx + mx * st.k, y: st.ty - my * st.k };
    }
    // Fix round (defect 5, 1 Jan 2027) — the render-space twin:
    // a point read off the SVG itself (a line's x1/y1, a rect's
    // x/y, a polygon's points) is in INTERNAL (flipped) render
    // coordinates, where +y runs DOWN-screen, so screen y is
    // ty + iy*k — the mirror of screenXY. Geometric picking
    // resolves the tap from its coordinates, so a tap computed
    // with the wrong helper lands at the mirrored point and
    // picks the wrong member (the old DOM picking never noticed
    // — it read e.target and ignored the coordinates entirely).
    function screenXYRender(svg, ix, iy) {
      var st = svg._a2sPlan;
      return { x: st.tx + ix * st.k, y: st.ty + iy * st.k };
    }
    function keyF(key, target) {
      var ev = { key: key, target: target || bodyEl };
      (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn(ev); });
    }
    function planSvgF(root) { return root.querySelector('[data-plan]'); }
    function planHTMLF(root) { var s = planSvgF(root); return s ? s.innerHTML : ''; }
    for (var fi = 0; fi < 5 && openSheets().length; fi++) closeTopSheet();

    // Fresh flagship copy with the real test inputs + engineer name.
    const ff = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
    ff.id = 'p-stageF-flag'; delete ff.builtin;
    const fst = A2S.analysis.defaultSettings(3);
    fst.floorUses = ['parking-F', 'dwelling', 'dwelling'];
    fst.stairUse = 'shared-stair'; fst.roof = { deadBuildUp: 4.6, access: false };
    ff.analysis = { settings: fst };
    ff.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide' };
    A2S.store.saveProject(ff);
    const prefsF = JSON.parse(JSON.stringify(A2S.data.defaultPrefs()));
    const floor0F = ff.storeys[0];
    const lay0F = A2S.engine.generateLayout(floor0F, prefsF);
    // Real extents of the ground floor, recomputed from the model
    // the same way the canvas does (walls + room polygons + labels).
    function extentsF(floor) {
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      (floor.walls || []).forEach(function (w) { minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2); minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2); });
      (floor.rooms || []).forEach(function (r) {
        (r.polygon || []).forEach(function (p) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); });
        if (r.labelAt) { minX = Math.min(minX, r.labelAt[0]); maxX = Math.max(maxX, r.labelAt[0]); minY = Math.min(minY, r.labelAt[1]); maxY = Math.max(maxY, r.labelAt[1]); }
      });
      return { w: Math.round((maxX - minX) * 100) / 100, d: Math.round((maxY - minY) * 100) / 100 };
    }
    const extF = extentsF(floor0F);
    const fmt2F = function (n) { return String(Math.round(n * 100) / 100); };

    // --- planview level: rulers, snap, grid labels, dimensions, layers.
    const pvHost = makeEl('div');
    const pvSvg = makeEl('svg');
    pvHost.appendChild(pvSvg);
    const pv = A2S.planview.renderPlan(pvSvg, floor0F, lay0F, {
      controlsEl: pvHost,
      roomLoads: [{ x: 5, y: 5, text: '1.5 kN/m²' }],
      momentCurve: { x1: 0, y1: 0, x2: 5, y2: 0, left: -42.1, mid: 297.4, right: -38.9 },
      layers: { momentcurves: true }
    });
    const rulersHTML0 = pvSvg.querySelector('.pv-rulers').innerHTML;
    const k0 = pv.getView().k;
    // The label step follows the transform: the smallest step whose
    // labels are at least 48 px apart (the canvas's own rule).
    var labF = [1, 2, 5, 10, 20, 50].filter(function (s) { return s * k0 >= 48; })[0];
    pv.zoomIn();
    const k1 = pv.getView().k;
    check('stageF: rulers render on the plan', rulersHTML0.indexOf('<text') !== -1 && rulersHTML0.indexOf('>' + labF + '<') !== -1, 'k ' + k0 + ' step ' + labF);
    check('stageF: rulers track the view transform (zoom changes the scale)', k1 > k0 && pvSvg.querySelector('.pv-rulers').innerHTML !== rulersHTML0, 'k ' + k0 + ' -> ' + k1);
    check('stageF: dimensions read the model extents', pvSvg.innerHTML.indexOf(fmt2F(extF.w) + ' m') !== -1 && pvSvg.innerHTML.indexOf(fmt2F(extF.d) + ' m') !== -1, 'extents ' + extF.w + ' x ' + extF.d);
    check('stageF: grid labels letter the x-lines and number the y-lines', pvSvg.innerHTML.indexOf('pv-gridlabel') !== -1 && pvSvg.innerHTML.indexOf('>A<') !== -1 && pvSvg.innerHTML.indexOf('>1<') !== -1);
    check('stageF: Room Loads layer draws the supplied load text', pvSvg.innerHTML.indexOf('1.5 kN/m²') !== -1);
    check('stageF: Moment Curves layer draws the curve with real anchors', pvSvg.innerHTML.indexOf('pv-moment') !== -1 && pvSvg.innerHTML.indexOf('297.4') !== -1 && pvSvg.innerHTML.indexOf('kNm') !== -1);
    // Moment Curves is off by default even when a curve is supplied.
    const pvOffHost = makeEl('div');
    const pvOffSvg = makeEl('svg');
    pvOffHost.appendChild(pvOffSvg);
    A2S.planview.renderPlan(pvOffSvg, floor0F, lay0F, { controlsEl: pvOffHost, momentCurve: { x1: 0, y1: 0, x2: 5, y2: 0, left: -42.1, mid: 297.4, right: -38.9 } });
    check('stageF: Moment Curves stays off by default', pvOffSvg.innerHTML.indexOf('pv-moment') === -1);
    // No columns, no grid labels — the grid is never invented.
    const pvEmptyHost = makeEl('div');
    const pvEmptySvg = makeEl('svg');
    pvEmptyHost.appendChild(pvEmptySvg);
    A2S.planview.renderPlan(pvEmptySvg, floor0F, { columns: [], beams: [], warnings: [] }, { controlsEl: pvEmptyHost });
    check('stageF: no grid labels when the model has no columns', pvEmptySvg.innerHTML.indexOf('pv-gridlabel') === -1);
    // Snap: 0.28 m to a wall endpoint, else 0.05 m grid.
    const snapFloor = { walls: [{ x1: 2, y1: 3, x2: 8, y2: 3 }], rooms: [] };
    const snapNear = A2S.planview.snapDrawPoint(snapFloor, 2.2, 3.0);
    check('stageF: draw snap pulls a near point onto the wall endpoint (0.28 m)', snapNear.x === 2 && snapNear.y === 3, JSON.stringify(snapNear));
    const snapFar = A2S.planview.snapDrawPoint(snapFloor, 5.03, 3.34);
    check('stageF: draw snap rounds a far point to the 0.05 m grid', snapFar.x === 5.05 && snapFar.y === 3.35, JSON.stringify(snapFar));
    check('stageF: grid letters run A..Z then AA', A2S.planview.gridLetter(0) === 'A' && A2S.planview.gridLetter(25) === 'Z' && A2S.planview.gridLetter(26) === 'AA');

    // --- planview draw tools on the synthetic one-wall floor.
    var colPlaced = null, wallPlaced = null, wallStarted = null, invalidReason = null;
    const pv2Host = makeEl('div');
    const pv2Svg = makeEl('svg');
    pv2Host.appendChild(pv2Svg);
    const pv2 = A2S.planview.renderPlan(pv2Svg, snapFloor, { columns: [], beams: [], warnings: [] }, {
      controlsEl: pv2Host,
      onDrawColumn: function (x, y) { colPlaced = [x, y]; },
      onDrawWall: function (x1, y1, x2, y2) { wallPlaced = [x1, y1, x2, y2]; },
      onDrawStart: function (k) { wallStarted = k; },
      onDrawInvalid: function (r) { invalidReason = r; }
    });
    pv2.setDrawTool('column');
    var cxy = screenXY(pv2Svg, 2.2, 3.0);
    ptr(pv2Svg, 'pointerdown', cxy.x, cxy.y);
    check('stageF: column tool places a snapped column on tap', !!colPlaced && colPlaced[0] === 2 && colPlaced[1] === 3, JSON.stringify(colPlaced));
    pv2.setDrawTool('wall');
    var wS = screenXY(pv2Svg, 2, 3);
    var wE = screenXY(pv2Svg, 7, 3.1);
    ptr(pv2Svg, 'pointerdown', wS.x, wS.y);
    check('stageF: wall tool shows a ghost preview on the first tap', wallStarted === 'wall' && !!pv2Svg.querySelector('.pv-ghost'));
    ptr(pv2Svg, 'pointermove', wE.x, wE.y);
    ptr(pv2Svg, 'pointerup', wE.x, wE.y);
    check('stageF: dragging a wall finishes it, axis-aligned', !!wallPlaced && wallPlaced[0] === 2 && wallPlaced[1] === 3 && wallPlaced[2] === 7 && wallPlaced[3] === 3, JSON.stringify(wallPlaced));
    pv2.setDrawTool('wall');
    var wS2 = screenXY(pv2Svg, 2, 3);
    var wE2 = screenXY(pv2Svg, 8, 3);
    ptr(pv2Svg, 'pointerdown', wS2.x, wS2.y);
    ptr(pv2Svg, 'pointerup', wS2.x, wS2.y);
    ptr(pv2Svg, 'pointerdown', wE2.x, wE2.y);
    check('stageF: tap-tap also draws a wall', !!wallPlaced && wallPlaced[2] === 8 && wallPlaced[3] === 3, JSON.stringify(wallPlaced));
    pv2.setDrawTool('wall');
    var wT = screenXY(pv2Svg, 2, 3);
    var wT2 = screenXY(pv2Svg, 2.2, 3);
    ptr(pv2Svg, 'pointerdown', wT.x, wT.y);
    ptr(pv2Svg, 'pointerup', wT.x, wT.y);
    ptr(pv2Svg, 'pointerdown', wT2.x, wT2.y);
    check('stageF: a wall under 0.5 m is refused, not drawn', invalidReason === 'wall-too-short' && wallPlaced[2] === 8, String(invalidReason));
    // Pan tool drags the view, never a column.
    pv2.setDrawTool('pan');
    var rulersBefore = pv2Svg.querySelector('.pv-rulers').innerHTML;
    var colG = pv2Svg.querySelector('[data-col-id]');
    var panStart = screenXY(pv2Svg, 4, 3);
    ptr(pv2Svg, 'pointerdown', panStart.x, panStart.y, colG || pv2Svg);
    check('stageF: pan tool starts a view pan (no column drag)', !!pv2Svg._a2sPlan.pan);
    ptr(pv2Svg, 'pointermove', panStart.x + 50, panStart.y);
    check('stageF: panning moves the view and the rulers follow', pv2Svg._a2sPlan.tx !== panStart.x && pv2Svg.querySelector('.pv-rulers').innerHTML !== rulersBefore);
    ptr(pv2Svg, 'pointerup', panStart.x + 50, panStart.y);
    // Stage 1 — the canvas is always light drafting paper now:
    // white background, dashed #E4BEB9 grid, cobalt beams, no
    // light-paper switch anywhere (option + handle both removed).
    check('stage1: plan canvas is light paper by default (no switch)', (pv2Svg.getAttribute('class') || '') === 'a2s-plan-svg' && typeof pv2.setLightPaper === 'undefined');
    check('stage1: plan grid is dashed #E4BEB9', pv2Svg.innerHTML.indexOf('stroke="#E4BEB9"') !== -1 && pv2Svg.innerHTML.indexOf('stroke-dasharray="0.12 0.12"') !== -1);
    check('stage1: plan beams draw cobalt #00497F', pvSvg.innerHTML.indexOf('#00497F') !== -1);

    // --- mode banner REMOVED (31 Dec, owner): it was a caption
    // bar above every page, covering the worksheet. No route
    // renders it any more; what it said lives in the ribbon, the
    // panel Conditions section and the Shortcuts sheet.
    ['editor', 'loads', 'beams', 'frame', 'detailing', 'issue', 'export'].forEach(function (r) {
      var rr = renderNavF('app/project/:id/' + r, 'p-stageF-flag');
      check('stageF: mode banner is gone on ' + r, rr.html.indexOf('data-wb-mode-banner') === -1 && rr.html.indexOf('a2s-mode-banner') === -1);
    });
    // --- status bar carries the shortcut hint; layers; dimensions; grid; room loads.
    var ed0 = renderNavF('app/project/:id/editor', 'p-stageF-flag');
    check('stageF: status bar has a Keys hint text, no Keys button (clean pass item 3)', ed0.html.indexOf('Keys: V select') !== -1 && ed0.html.indexOf('>Keys</button>') === -1 && ed0.html.indexOf('data-wb-act="shortcuts"') === -1);
    check('stageF: plan toolbar has the four new layer toggles', ['dimensions', 'gridlabels', 'roomloads', 'momentcurves'].every(function (k) { return !!ed0.root.querySelector('[data-layer="' + k + '"]'); }));
    check('stageF: Moment Curves is off by default, Room Loads on', ed0.root.querySelector('[data-layer="momentcurves"]').getAttribute('aria-pressed') === 'false' && ed0.root.querySelector('[data-layer="roomloads"]').getAttribute('aria-pressed') === 'true');
    check('stageF: plan shows the overall dimensions from the model extents', planHTMLF(ed0.root).indexOf(fmt2F(extF.w) + ' m') !== -1 && planHTMLF(ed0.root).indexOf(fmt2F(extF.d) + ' m') !== -1, 'extents ' + extF.w + ' x ' + extF.d);
    check('stageF: plan shows grid-label bubbles (letters + numbers)', planHTMLF(ed0.root).indexOf('pv-gridlabel') !== -1 && planHTMLF(ed0.root).indexOf('>A<') !== -1 && planHTMLF(ed0.root).indexOf('>1<') !== -1);
    var rlCount = (planHTMLF(ed0.root).match(/pv-roomload/g) || []).length;
    var roomsWithLabel = (floor0F.rooms || []).filter(function (r) { return r.labelAt; }).length;
    check('stageF: one room-load label per room, from the real room uses', rlCount === roomsWithLabel && /[\d.]+ kN\/m²/.test(planHTMLF(ed0.root)), 'got ' + rlCount + ' want ' + roomsWithLabel);
    ed0.root.querySelector('[data-layer="dimensions"]').click();
    check('stageF: dimensions layer toggles off', planHTMLF(ed0.root).indexOf(fmt2F(extF.w) + ' m') === -1);

    // --- keyboard shortcuts: arm tools, never fire in inputs, Esc cancels.
    var ed1 = renderNavF('app/project/:id/editor', 'p-stageF-flag');
    check('stageF: editor toolbar has Draw wall + Pan (visible equivalents for W / H)', !!ed1.root.querySelector('[data-act="draw-wall"]') && !!ed1.root.querySelector('[data-act="pan-tool"]'));
    keyF('w');
    check('stageF: W arms the wall tool', ed1.root.querySelector('[data-act="draw-wall"]').getAttribute('aria-pressed') === 'true' && ed1.toasts.some(function (m) { return m.indexOf('Draw wall') !== -1; }));
    var inputEl = makeEl('input');
    keyF('c', inputEl);
    check('stageF: shortcuts never fire while typing in an input', ed1.root.querySelector('[data-act="draw-wall"]').getAttribute('aria-pressed') === 'true' && ed1.root.querySelector('[data-act="add-col"]').getAttribute('aria-pressed') === 'false');
    keyF('c');
    check('stageF: C arms the column tool', ed1.root.querySelector('[data-act="add-col"]').getAttribute('aria-pressed') === 'true');
    keyF('Escape');
    check('stageF: Esc cancels the draw tool', ed1.root.querySelector('[data-act="add-col"]').getAttribute('aria-pressed') === 'false' && ed1.root.querySelector('[data-act="draw-wall"]').getAttribute('aria-pressed') === 'false');
    keyF('b');
    check('stageF: B jumps to the Beams page', ed1.navs.some(function (r) { return r.indexOf('/beams') !== -1; }));
    var zoomBefore = (ed1.root.querySelector('[data-plan-zoom]') || {}).textContent || '';
    keyF('+');
    var zoomAfter = (ed1.root.querySelector('[data-plan-zoom]') || {}).textContent || '';
    check('stageF: + zooms the plan (corner control % updates, not the status bar)', zoomBefore !== zoomAfter && zoomAfter.indexOf('125%') !== -1, zoomBefore + ' -> ' + zoomAfter);

    // --- Moment Curves on the plan: B17's real design moments.
    // Source of truth: the beam's own full calculation (the modal
    // the row opens on the Beams page), cross-checked against an
    // independent engine design run in this test.
    // Removal Worker B (1 Jan 2027, §5.1 SURFACE) — the row tap
    // opens B17's full calculation directly in the modal now, so
    // the moment is read off that sheet. (The old path went through
    // the panel's Open button, which follows the panel selection —
    // a stale B12 selection from Stage E would open B12's modal
    // on top of B17's instead.)
    var bmMom = renderNavF('app/project/:id/beams', 'p-stageF-flag');
    bmMom.root.querySelector('[data-member="beam:0:B17"]').click();
    check('stageF: B17 row opens its full calculation directly', openSheets().length === 1);
    var midApp = null;
    var sheetM = sheetEl();
    var sheetText = sheetM ? sheetM.innerHTML : '';
    var mm = /Midspan M = ([\d.\-]+) kNm/.exec(sheetText);
    midApp = mm ? mm[1] : null;
    if (openSheets().length) closeTopSheet();
    check('stageF: the full calculation shows B17’s real midspan moment', !!midApp, 'no Midspan M in modal');
    var erF = (function () {
      var pF = JSON.parse(JSON.stringify(A2S.store.getProject('p-stageF-flag')));
      var lays = pF.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefsF); });
      var cont = A2S.engine.checkContinuity(lays);
      var loads = A2S.analysis.computeLoads(pF, cont, pF.analysis.settings, prefsF);
      return A2S.design.computeDesign(loads, lays, pF, null);
    })();
    var b17d = null;
    (erF.beams || []).forEach(function (m) { if (m.floorIndex === 0 && m.id === 'B17') b17d = m.design; });
    var b17Mid = b17d ? String(Math.round(b17d.midMoment * 10) / 10) : null;
    check('stageF: the shown moment agrees with the engine design run', !!midApp && midApp === b17Mid, 'app ' + midApp + ' engine ' + b17Mid);
    // Now the plan: tap B17 to select it, enable the layer, and the
    // curve must carry the same real midspan moment.
    var edM = renderNavF('app/project/:id/editor', 'p-stageF-flag');
    var svgM = planSvgF(edM.root);
    var beamG = svgM.querySelector('[data-beam-id="B17"]');
    check('stageF: plan draws B17 as a tappable beam', !!beamG);
    if (beamG) {
      check('stageF: Moment Curves is off before it is enabled', planHTMLF(edM.root).indexOf('pv-moment') === -1);
      var bl = beamG.querySelector('line');
      var bx1 = parseFloat(bl.getAttribute('x1')), by1 = parseFloat(bl.getAttribute('y1')), bx2 = parseFloat(bl.getAttribute('x2')), by2 = parseFloat(bl.getAttribute('y2'));
      // The line's endpoints are render (internal) coordinates —
      // screenXYRender, not screenXY (model), or the tap lands at
      // the mirrored point and picks the wrong member.
      var sm = screenXYRender(svgM, (bx1 + bx2) / 2, (by1 + by2) / 2);
      ptr(svgM, 'pointerdown', sm.x, sm.y, beamG);
      ptr(svgM, 'pointerup', sm.x, sm.y, beamG);
      if (midApp) {
        edM.root.querySelector('[data-layer="momentcurves"]').click();
        var svgM2 = planSvgF(edM.root);
        check('stageF: Moment Curves draws B17’s real midspan moment', svgM2.innerHTML.indexOf('pv-moment') !== -1 && svgM2.innerHTML.indexOf(midApp) !== -1 && svgM2.innerHTML.indexOf('kNm') !== -1, 'mid ' + midApp);
      }
    }

    // --- Stage 1: the light-paper toggle is gone — the whole site
    // is light drafting paper. No paper-light tool, no paper span,
    // and both canvases render white by default.
    // Removal Worker A (1 Jan 2027) — the toggle lived on the View
    // tab, which is gone; assert the tab and the tool are both
    // absent from the editor, with no click needed.
    var edL = renderNavF('app/project/:id/editor', 'p-stageF-flag');
    check('stage1: no Light drafting paper toggle in the ribbon', !edL.root.querySelector('[data-wb-tab="View"]') && !edL.root.querySelector('[data-wb-act="paper-light"]') && !edL.root.querySelector('[data-wb-paper]'));
    check('stage1: plan canvas is white by default', (planSvgF(edL.root).getAttribute('class') || '') === 'a2s-plan-svg');
    var frL = renderNavF('app/project/:id/frame', 'p-stageF-flag');
    var frSvg = frL.root.querySelector('.a2s-frame-svg');
    check('stage1: frame canvas is white by default', !!frSvg && (frSvg.getAttribute('class') || '') === 'a2s-frame-svg');

    // --- hand-placed column: tap to place on a free wall point.
    var ed2 = renderNavF('app/project/:id/editor', 'p-stageF-flag');
    var layCols = lay0F.columns || [];
    var freePt = null;
    (floor0F.walls || []).forEach(function (w) {
      if (freePt) return;
      var mx = Math.round(((w.x1 + w.x2) / 2) * 20) / 20, my = Math.round(((w.y1 + w.y2) / 2) * 20) / 20;
      var free = layCols.every(function (c) { return Math.hypot(c.x - mx, c.y - my) > 0.3; });
      if (free) freePt = { x: mx, y: my };
    });
    check('stageF: test fixture has a free wall point for the column tap', !!freePt, 'none found');
    if (freePt) {
      ed2.root.querySelector('[data-act="add-col"]').click();
      var svg2 = planSvgF(ed2.root);
      var sxy = screenXY(svg2, freePt.x, freePt.y);
      ptr(svg2, 'pointerdown', sxy.x, sxy.y);
      check('stageF: column tap goes busy while the re-run is in flight', ed2.root.querySelector('[data-act="add-col"]').disabled === true);
      globalThis.__stageFColumn = { x: freePt.x, y: freePt.y };
    }

    // --- hand-placed wall: ground floor, a 3 m run along an
    // existing wall. Ground floor, not the first floor: a
    // first-floor wall over a new column lands in the transfer
    // bucket (no column below) and is rightly excluded from the
    // footing total until the transfer is accepted — the ground
    // floor's columns go straight to the footings, so the wall's
    // load must show in the footing total.
    var edW = renderNavF('app/project/:id/editor', 'p-stageF-flag');
    var w1 = null;
    (floor0F.walls || []).forEach(function (w) {
      if (!w1 && Math.hypot(w.x2 - w.x1, w.y2 - w.y1) >= 3) w1 = w;
    });
    check('stageF: test fixture has a ≥3 m wall on the ground floor', !!w1);
    if (w1) {
      var horiz1 = Math.abs(w1.y1 - w1.y2) < 0.001;
      var s1 = { x: w1.x1, y: w1.y1 };
      var e1 = horiz1 ? { x: w1.x1 + 3 * Math.sign(w1.x2 - w1.x1), y: w1.y1 } : { x: w1.x1, y: w1.y1 + 3 * Math.sign(w1.y2 - w1.y1) };
      edW.root.querySelector('[data-act="draw-wall"]').click();
      var svgW = planSvgF(edW.root);
      var sW = screenXY(svgW, s1.x, s1.y);
      var eW = screenXY(svgW, e1.x, e1.y);
      ptr(svgW, 'pointerdown', sW.x, sW.y);
      check('stageF: first wall tap sets the ghost preview', !!svgW.querySelector('.pv-ghost'));
      ptr(svgW, 'pointerup', sW.x, sW.y);
      ptr(svgW, 'pointerdown', eW.x, eW.y);
      globalThis.__stageFWall = { x1: s1.x, y1: s1.y, x2: e1.x, y2: e1.y };
    }

    // --- 390px: the canvas patterns fit a phone width (CSS + renders).
    var styleTextF = '';
    (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleTextF += c.textContent || ''; });
    check('stageF: mode banner CSS is gone (removed 31 Dec)', styleTextF.indexOf('.a2s-mode-banner') === -1 && styleTextF.indexOf('data-wb-mode-banner') === -1);
    check('stageF: draw-tool buttons are 44px tap targets', styleTextF.indexOf('.a2s-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px') !== -1);
    // Worker 1 follow-up, 1 Jan 2027 (A2/M1/M4): the View tool set
    // is a STATIC footer row of the worksheet now, not an
    // absolutely positioned corner control — the old rule floated
    // over the plan canvas (and over the storey tabs at 629 px).
    // Measured new value: '.a2s-plan-zoom{flex:none;display:flex'
    // with no position property at all.
    check('stageF: plan has ONE static View tool set in flow (Worker 1 follow-up 1 Jan 2027 — the absolute corner rule is gone; owner 31 Dec ~23:40 overrides Stitch — the old no-zoom-controls rule is gone)', styleTextF.indexOf('.a2s-plan-zoom{flex:none;display:flex') !== -1 && styleTextF.indexOf('.a2s-plan-zoom{position:absolute') === -1 && styleTextF.indexOf('a2s-plan-zoom-float') === -1 && styleTextF.indexOf('.a2s-legend{display:flex') !== -1);
    // Fix round W5 (defect 7) — the status bar WRAPS now, like
    // Stitch's own ("flex flex-wrap"): the old one-line bar
    // truncated "✗ FAIL — 16 members fail" off the right edge at
    // 390px behind an invisible scrollbar. Items stay nowrap
    // individually; the bar grows a second line when it must.
    check('stageF: status bar wraps (flex-wrap, never truncates — fix round W5, defect 7)', styleTextF.indexOf('.a2s-wb-status{flex:none;display:flex;flex-wrap:wrap') !== -1);
    const narrowHost = makeEl('div');
    const narrowSvg = makeEl('svg');
    narrowSvg.clientWidth = 390;
    narrowHost.appendChild(narrowSvg);
    A2S.planview.renderPlan(narrowSvg, floor0F, lay0F, { controlsEl: narrowHost });
    var rulersNarrow = (narrowSvg.querySelector('.pv-rulers') || {}).innerHTML || '';
    check('stageF: rulers adapt at 390px (labels every 5 m, not every metre)', rulersNarrow.indexOf('>5<') !== -1 && rulersNarrow.indexOf('>1<') === -1, rulersNarrow.slice(0, 120));
    // Every sample renders the canvas patterns at the editor.
    A2S.data.EXAMPLES.forEach(function (sample, i) {
      if (i === 0) return;
      const c = JSON.parse(JSON.stringify(sample));
      c.id = 'p-stageF-' + i; delete c.builtin;
      const n = c.storeys.length;
      const st = A2S.analysis.defaultSettings(n);
      st.floorUses = c.storeys.map(function () { return 'dwelling'; });
      st.stairUse = 'shared-stair';
      st.roof = { deadBuildUp: 4.6, access: false };
      c.analysis = { settings: st };
      A2S.store.saveProject(c);
      const se = renderNavF('app/project/:id/editor', c.id);
      check('stageF: sample ' + sample.name + ' renders the canvas patterns', se.html.indexOf('data-wb-mode-banner') === -1 && planHTMLF(se.root).indexOf('pv-rulers') !== -1 && planHTMLF(se.root).indexOf('pv-gridlabel') !== -1 && planHTMLF(se.root).indexOf('kN/m²') !== -1);
      A2S.store.deleteProject(c.id);
    });

    // Leave the global selection on a passing member. The Beams
    // page syncs its filter from the selection on first render, so
    // leaving a failing beam (B17, tapped above) selected would
    // hide every passing member from the Stage D deferred check's
    // fresh Beams render. B12 passes on the flagship.
    var edSel = renderNavF('app/project/:id/beams', 'p-stageF-flag');
    edSel.root.querySelector('[data-filter="all"]').click();
    var passRowF = null;
    edSel.root.querySelectorAll('[data-member]').forEach(function (r) {
      if (!passRowF && (r.getAttribute('data-member') || '') === 'beam:0:B12') passRowF = r;
    });
    if (passRowF) passRowF.click();
    check('stageF: test leaves the selection on a passing beam (B12)', !!passRowF);

    // Deferred: the 60 ms placement timers land before the tally.
    globalThis.__stageFCheck = function () {
      // Stage H: a selection made on another page travels into the
      // Editor's panel on a direct open, so the B12 beam left
      // selected above would show the Beam panel instead of the
      // floor summary. Clear it first — the count check below is
      // about the summary, not the selection behaviour.
      keyF('Escape');
      var p = A2S.store.getProject('p-stageF-flag');
      var added = (p.overrides && p.overrides.addedColumns && p.overrides.addedColumns[0]) || [];
      check('stageF: hand-placed column is stored in the model (engineer-placed)', added.length === 1 && added[0].placedBy === 'B. K. Ayomide' && typeof added[0].placedAt === 'string', JSON.stringify(added));
      check('stageF: hand-placed column is 225×225 mm', added.length === 1 && added[0].size && added[0].size[0] === 225 && added[0].size[1] === 225);
      var ed3 = renderNavF('app/project/:id/editor', 'p-stageF-flag');
      check('stageF: hand-placed column shows in the floor counts', ed3.html.indexOf('<strong>23</strong> columns') !== -1);
      check('stageF: hand-placed column is recorded in the audit trail', (p.audit || []).some(function (e) { return e.kind === 'model' && e.text.indexOf('placed by B. K. Ayomide') !== -1; }));
      // The wall: stored, 225 mm, axis-aligned, ~3 m, audit-recorded.
      var addedW = (p.overrides && p.overrides.addedWalls && p.overrides.addedWalls[0]) || [];
      check('stageF: hand-placed wall is stored in the model', addedW.length === 1 && addedW[0].thicknessMm === 225 && addedW[0].placedBy === 'B. K. Ayomide' && typeof addedW[0].placedAt === 'string', JSON.stringify(addedW));
      check('stageF: hand-placed wall is axis-aligned and ~3 m', addedW.length === 1 && (addedW[0].x1 === addedW[0].x2 || addedW[0].y1 === addedW[0].y2) && Math.abs(Math.hypot(addedW[0].x2 - addedW[0].x1, addedW[0].y2 - addedW[0].y1) - 3) < 0.3, JSON.stringify(addedW));
      check('stageF: hand-placed wall is recorded in the audit trail', (p.audit || []).some(function (e) { return e.kind === 'model' && e.text.indexOf('Wall placed by B. K. Ayomide') !== -1; }));
      var edW2 = renderNavF('app/project/:id/editor', 'p-stageF-flag');
      var legW = edW2.root.querySelector('.a2s-legend');
      check('stageF: hand-placed wall draws blue on the ground-floor plan', planHTMLF(edW2.root).indexOf('stroke="#2563EB"') !== -1 && !!legW && (legW.innerHTML || '').indexOf('placed by the engineer') !== -1);
      // The wall flows into loads: same project, wall removed, must
      // total less — the ONLY difference between the two reports.
      var pNoWall = JSON.parse(JSON.stringify(p));
      pNoWall.id = 'p-stageF-nowall'; delete pNoWall.overrides.addedWalls;
      A2S.store.saveProject(pNoWall);
      var repWall = renderNavF('app/project/:id/report', 'p-stageF-flag');
      var repNoWall = renderNavF('app/project/:id/report', 'p-stageF-nowall');
      var mWall = /Footing service total <strong>([^<]+)<\/strong>/.exec(repWall.html);
      var mNoWall = /Footing service total <strong>([^<]+)<\/strong>/.exec(repNoWall.html);
      var totWall = mWall ? parseFloat(mWall[1].replace(/[^0-9.]/g, '')) : NaN;
      var totNoWall = mNoWall ? parseFloat(mNoWall[1].replace(/[^0-9.]/g, '')) : NaN;
      check('stageF: hand-placed wall flows into the loads (footing service total rises)', isFinite(totWall) && isFinite(totNoWall) && totWall > totNoWall, totWall + ' vs ' + totNoWall);
      A2S.store.deleteProject('p-stageF-nowall');
      A2S.store.deleteProject('p-stageF-flag');
    };
  }
}

console.log('\n== Stage G coverage (page patterns: import steps + report, load-path chain, shared/activity, BBS chips, slab trial, export progress + stamp, check dock, storey stack) ==');
{
  function renderNavG(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function fireChange(el, value) {
    el.value = value;
    (el._listeners.change || []).slice().forEach(function (fn) { fn({ currentTarget: el, target: el }); });
  }
  function fireEvent(el, type) {
    (el._listeners[type] || []).slice().forEach(function (fn) { fn({ currentTarget: el, target: el }); });
  }
  function mkFlagG(id) {
    const c = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
    c.id = id; delete c.builtin;
    const st = A2S.analysis.defaultSettings(3);
    st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
    st.stairUse = 'shared-stair';
    st.roof = { deadBuildUp: 4.6, access: false };
    c.analysis = { settings: st };
    c.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide' };
    A2S.store.saveProject(c);
    return c;
  }
  // Independent design run, same pattern as verify-bbs.mjs
  // runDesign/bbsContext (generateLayout + continuity + loads +
  // design), so the chips and the trial verdict are checked against
  // the real engine, not the route's own numbers.
  function runDesignG(project) {
    // The app reads the project's own prefs (falling back to the
    // defaults), so the independent run does the same — otherwise a
    // prefs difference would look like an engine difference.
    var prefsG = project.prefs || A2S.data.defaultPrefs();
    var lays = project.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefsG); });
    var cont = A2S.engine.checkContinuity(lays);
    var loads = A2S.analysis.computeLoads(project, cont, project.analysis.settings, prefsG);
    var res = A2S.design.computeDesign(loads, lays, project, null);
    return { layouts: lays, loads: loads, design: res };
  }
  function bbsContextG(run) {
    var heights = run.layouts.map(function (l) { var h = (typeof l.height === 'number' && isFinite(l.height)) ? l.height : A2S.analysis.STANDARDS.storeyHeight; return h * 1000; });
    return { storeyHeightMm: heights, fcu: run.design.settings.fcu, fy: run.design.settings.fy, coverMm: run.design.coverMm };
  }
  function closeSheetsG() { for (var i = 0; i < 5 && openSheets().length; i++) closeTopSheet(); }
  closeSheetsG();

  // ---------- G3 dashboard: Shared with you + Recent activity (both removed, §3.6, 1 Jan 2027) ----------
  var dashG = renderNavG('app', 'x');
  check('stageG: dashboard has no Shared with you section', dashG.html.indexOf('Shared with you') === -1);
  check('stageG: dashboard has no Recent activity feed', dashG.html.indexOf('Recent activity') === -1);
  var sharedG = mkFlagG('p-stageG-shared');
  sharedG.sharedWithMe = true; sharedG.sharedBy = 'A. Tester';
  A2S.store.saveProject(sharedG);
  var dashG2 = renderNavG('app', 'x');
  check('stageG: a shared flag never surfaces a Shared-by line', dashG2.html.indexOf('Shared by A. Tester') === -1);
  A2S.store.deleteProject('p-stageG-shared');

  // ---------- G1 wizard: the import progress steps are removed (§3.7, 1 Jan 2027) — decoration, not status; the single status line stays ----------
  var wiz0 = renderNavG('app/new', 'x');
  check('stageG: wizard shows no import progress steps', ['Reading file', 'Parsing entities', 'Placing storeys', 'Cleaning geometry', 'Detecting rooms / columns / stairs'].every(function (l) { return wiz0.html.indexOf(l) === -1; }) && wiz0.root.querySelectorAll('[data-step-state]').length === 0);
  check('stageG: wizard shows no status line before a file is chosen (it appears only while a DWG converts)', wiz0.root.querySelectorAll('[data-dwg-progress]').length === 0);

  // ---------- G1 sample Generate (no file, so no import report) ----------
  var wizS = renderNavG('app/new', 'x');
  var sampleBtnG = wizS.root.querySelector('[data-act="sample"]');
  check('stageG: wizard offers the flagship example', !!sampleBtnG);
  if (sampleBtnG) {
    sampleBtnG.click();
    check('stageG: sample button marks the sample plan in use', wizS.root.innerHTML.indexOf('Using the flagship example plan') !== -1);
    var genS = wizS.root.querySelector('[data-act="generate"]');
    check('stageG: sample Generate is enabled', !!genS && !genS.disabled);
    if (genS) genS.click();
    check('stageG: sample Generate opens the progress modal naming the stage', openSheets().length >= 1 && sheetHTML().indexOf('Placing storeys') !== -1);
  }

  // ---------- G1 DXF import: real parse + cleanup + Generate ----------
  // The wizard reads DXF as text, so a synchronous FileReader stub
  // delivering the fixture is the real path, not a shortcut.
  // The DXF import fixture (test/sample-walls.dxf): a 5×4 m room
  // drawn the way real drawings draw walls — face pairs 0.22 m
  // apart — so the real cleanup keeps centrelines (the single-line
  // sample.dxf is all dropped as isolated lines). One INSERT is
  // skipped, two room labels are kept.
  var dxfTextG = require('fs').readFileSync('/home/hatch/workspace/arch2struct/mvp/test/sample-walls.dxf', 'utf8');
  globalThis.FileReader = function () {};
  globalThis.FileReader.prototype.readAsText = function (file) { this.result = file.__text || ''; if (this.onload) this.onload(); };
  globalThis.FileReader.prototype.readAsArrayBuffer = function (file) { this.result = new Uint8Array(0); if (this.onload) this.onload(); };
  // Independent expectations from the real parse + cleanup, so the
  // report is checked against the import, not the route's numbers.
  var parsedG = A2S.dxf.parseDXF(dxfTextG);
  var byLayerG = {};
  (parsedG.walls || []).forEach(function (w) { var len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); byLayerG[w.layer || ''] = (byLayerG[w.layer || ''] || 0) + len; });
  var layerG = '', bestG = -1;
  Object.keys(byLayerG).forEach(function (l) { if (byLayerG[l] > bestG) { bestG = byLayerG[l]; layerG = l; } });
  var wallsG = parsedG.walls.filter(function (w) { return (w.layer || '') === layerG; }).map(function (w) { return { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }; });
  var cleanG = A2S.cleanup.cleanupWalls(wallsG, parsedG.texts || []);
  var remG = A2S.cleanup.removalReport(parsedG, cleanG);
  // The DXF flow runs synchronously here, right after the sample
  // flow: both Generate timers (60 ms) fire after this synchronous
  // pass, sample first, before the 300 ms tally. (An earlier
  // version ran this flow in a 150 ms callback; the expired-timer
  // backlog delayed that callback to ~270 ms, so its nested 60 ms
  // Generate timer missed the tally.)
  var wizD = renderNavG('app/new', 'x');
  var wizDNavs = wizD.navs;
  (function () {
    var fiD = wizD.root.querySelector('[data-file="0"]');
    check('stageG: DXF upload slot exists', !!fiD);
    if (!fiD) return;
    fiD.files = [{ name: 'sample-walls.dxf', size: dxfTextG.length, __text: dxfTextG }];
    fireEvent(fiD, 'change');
    check('stageG: DXF upload shows no import-step decoration', wizD.root.querySelectorAll('[data-step-state]').length === 0);
    var confBtnG = null;
    wizD.root.querySelectorAll('[data-act="cleanup-confirm"]').forEach(function (b) { if (b.getAttribute('data-i') === '0') confBtnG = b; });
    check('stageG: DXF cleanup preview offers Go ahead', !!confBtnG);
    if (!confBtnG) return;
    confBtnG.click();
    check('stageG: DXF cleaned plan confirms', wizD.root.innerHTML.indexOf('Confirmed.') !== -1);
    // The wizard defaults to one storey above ground (two floors),
    // so the first floor reuses the ground plan — the real repeated-
    // floors flow, and the report covers the reuse case.
    var reuseG = wizD.root.querySelector('[data-act="reuse"]');
    check('stageG: wizard offers Reuse the same plan for the first floor', !!reuseG);
    if (reuseG) { reuseG.checked = true; fireEvent(reuseG, 'change'); }
    check('stageG: first floor reuses the ground plan', wizD.root.innerHTML.indexOf('Reuse the same plan') !== -1 && wizD.root.querySelectorAll('[data-file="1"]').length === 0);
    var genD = wizD.root.querySelector('[data-act="generate"]');
    check('stageG: DXF Generate is enabled after confirming', !!genD && !genD.disabled);
    if (!genD) return;
    genD.click();
    check('stageG: DXF Generate opens the progress modal', openSheets().length >= 1 && sheetHTML().indexOf('Placing storeys') !== -1);
  })();

  // ---------- G2 takedown as a visual path chain ----------
  var flagG = mkFlagG('p-stageG-flag');
  var loadsG = renderNavG('app/project/:id/loads', 'p-stageG-flag');
  var takeTabG = loadsG.root.querySelector('[data-loads-view="takedown"]');
  check('stageG: Loads page offers the Takedown view', !!takeTabG);
  if (takeTabG) takeTabG.click();
  check('stageG: takedown shows the load-path chain card', loadsG.root.innerHTML.indexOf('Load path — slab → beam → column → footing') !== -1);
  check('stageG: takedown table stays as the detail below the chain', loadsG.root.innerHTML.indexOf('Slab panels &amp; takedown') !== -1);
  var chainSelG = loadsG.root.querySelector('select[data-load-path]');
  check('stageG: chain picker lists the ground-floor columns', !!chainSelG && chainSelG.children.length > 0, 'options ' + (chainSelG ? chainSelG.children.length : 0));
  var chainStepsG = loadsG.root.querySelectorAll('[data-chain-step]');
  check('stageG: chain has slab, beam, column and footing steps', chainStepsG.length === 4, 'got ' + chainStepsG.length);
  // Independent takedown: worst ground-floor column by service load.
  var laysG = flagG.storeys.map(function (f) { return A2S.engine.generateLayout(f, A2S.data.defaultPrefs()); });
  laysG = A2S.engine.checkContinuity(laysG);
  var loadsResG = A2S.analysis.computeLoads(flagG, laysG, flagG.analysis.settings, flagG.prefs);
  var cols0G = ((loadsResG.perFloor || [])[0] || {}).columns || [];
  var worstG = cols0G.slice().sort(function (a, b) { return (((b.serviceLoad || {}).value) || 0) - (((a.serviceLoad || {}).value) || 0); })[0];
  check('stageG: chain picker defaults to the worst-service column', !!chainSelG && !!worstG && chainSelG.value === worstG.id, 'picker ' + (chainSelG ? chainSelG.value : '?') + ' vs worst ' + (worstG ? worstG.id : '?'));
  if (worstG) {
    check('stageG: chain column step carries the real service load', loadsG.root.innerHTML.indexOf(A2S.analysis.renderTraced(worstG.serviceLoad)) !== -1);
    check('stageG: chain column step carries the real reduced ultimate', loadsG.root.innerHTML.indexOf(A2S.analysis.renderTraced(worstG.ultimateLoadReduced)) !== -1);
    check('stageG: chain SLS/ULS build-up names the real beam reactions', loadsG.root.innerHTML.indexOf(A2S.analysis.renderTraced(worstG.beamReactionService)) !== -1);
  }
  // A chain step opens that member: the takedown modal for the column.
  var colStepG = null;
  loadsG.root.querySelectorAll('[data-chain-step]').forEach(function (b) { if ((b.getAttribute('data-chain-step') || '').indexOf('column:') === 0) colStepG = b; });
  check('stageG: chain has a column step to tap', !!colStepG);
  if (colStepG) {
    colStepG.click();
    check('stageG: chain column step navigates to the Loads page', loadsG.navs.some(function (n) { return n.indexOf('/loads') !== -1; }));
    var loadsG2 = renderNavG('app/project/:id/loads', 'p-stageG-flag');
    // Two sheets: the sample Generate progress modal (its 60 ms
    // timer has not fired in this synchronous pass) plus the
    // takedown modal on top.
    check('stageG: chain step opens the takedown modal for the column', openSheets().length >= 2 && worstG && sheetHTML().indexOf(worstG.id) !== -1, 'sheets ' + openSheets().length);
    closeSheetsG();
  }

  // ---------- G4 BBS totals by bar size (the totals TABLE) ----------
  // Removal Worker B (1 Jan 2027, §3.31) — the chips duplicated the
  // totals table, so they are gone; the table is the one totals
  // surface, cross-checked against the independent BBS run.
  var detG = renderNavG('app/project/:id/detailing', 'p-stageG-flag');
  check('stageG: BBS chips row is gone', !detG.root.querySelector('[data-bbs-chips]'));
  check('stageG: BBS table stays below the totals', detG.html.indexOf('Bar size') !== -1);
  var runG = runDesignG(flagG);
  var bbsG = A2S.bbs.buildBBS(runG.design, bbsContextG(runG));
  var tabW = {}, tabTotalG = null;
  (detG.html.match(/<td>(R\d+|Y\d+)<\/td><td>\d+<\/td><td>[\d.]+ m<\/td><td>([\d.]+) kg<\/td>/g) || []).forEach(function (m) {
    var mm = /<td>(R\d+|Y\d+)<\/td><td>\d+<\/td><td>[\d.]+ m<\/td><td>([\d.]+) kg<\/td>/.exec(m);
    tabW[mm[1]] = parseFloat(mm[2]);
  });
  var tmG = /<dt>Total steel<\/dt><dd>([\d.]+) kg<\/dd>/.exec(detG.html);
  if (tmG) tabTotalG = parseFloat(tmG[1]);
  var tabSumG = Object.keys(tabW).reduce(function (a, k) { return a + tabW[k]; }, 0);
  check('stageG: BBS table has every bar size in the real BBS', bbsG.totalsBySize.length > 0 && bbsG.totalsBySize.every(function (t) { return tabW[t.label] !== undefined; }), 'table ' + JSON.stringify(tabW));
  check('stageG: BBS table weights match the real BBS totals', bbsG.totalsBySize.every(function (t) { return Math.abs((tabW[t.label] || 0) - t.totalWeightKg) < 0.01; }), 'table ' + JSON.stringify(tabW) + ' vs BBS ' + JSON.stringify(bbsG.totalsBySize.map(function (t) { return t.label + ':' + t.totalWeightKg; })));
  check('stageG: BBS table sums to the project total', tabTotalG !== null && Math.abs(tabSumG - tabTotalG) < 0.01, 'sum ' + tabSumG.toFixed(2) + ' vs total ' + tabTotalG);
  check('stageG: BBS total matches the independent BBS total', tabTotalG !== null && Math.abs(tabTotalG - bbsG.totalWeightKg) < 0.01, 'table ' + tabTotalG + ' vs BBS ' + bbsG.totalWeightKg);

  // ---------- G5 slab thickness trial in the member modal ----------
  function openSlabTrialG(id) {
    var r = renderNavG('app/project/:id/slabs', id);
    var worstRow = r.root.querySelector('.a2s-worst-row');
    check('stageG: slabs page has a worst row to open (' + id + ')', !!worstRow);
    if (!worstRow) return null;
    var key = worstRow.getAttribute('data-member');
    worstRow.click();
    // Removal Worker B (1 Jan 2027, §5.1 SURFACE) — the row tap
    // opens the slab modal directly now (no panel step); the trial
    // select lives on the topmost sheet (the sample progress modal
    // is still underneath in this synchronous pass).
    check('stageG: slab row opens the member modal directly (' + id + ')', openSheets().length >= 1);
    var sh = sheetEl();
    var sel = sh ? sh.querySelector('[data-trial-thickness]') : null;
    return { key: key, sel: sel, sheet: sh };
  }
  // Copy A — the verdict: change to 200 mm, capture the verdict at
  // 150 ms (after the 60 ms trial timer), close the modal.
  var trialA = mkFlagG('p-stageG-trial');
  var openedA = openSlabTrialG('p-stageG-trial');
  check('stageG: slab modal opens with the thickness trial', !!openedA && !!openedA.sel, 'modal sheets ' + openSheets().length);
  var trialVerdictG = '';
  var trialSheetA = null;
  if (openedA && openedA.sel) {
    check('stageG: trial selector offers 125/150/175/200', openedA.sel.children.length === 4, 'got ' + openedA.sel.children.length);
    check('stageG: trial selector starts at the current 150 mm', openedA.sel.value === '150', 'got ' + openedA.sel.value);
    fireChange(openedA.sel, '200');
    // The verdict fills on the 60 ms trial timer after this
    // synchronous pass; it is read in the deferred check from the
    // stored sheet reference (no intermediate callback — the
    // expired-timer backlog made those land too late).
    trialSheetA = openedA.sheet;
  }
  // Copy B — Apply: change to 200 mm and apply; the modal closes
  // and the saved thickness becomes 200 mm with an audit entry.
  var trialB = mkFlagG('p-stageG-apply');
  var openedB = openSlabTrialG('p-stageG-apply');
  if (openedB && openedB.sel) {
    fireChange(openedB.sel, '200');
    var applyBtnG = sheetEl().querySelector('[data-trial-apply]');
    check('stageG: trial has an Apply button', !!applyBtnG);
    if (applyBtnG) applyBtnG.click();
  }

  // ---------- G6 export cards: progress bar + stamp line ----------
  var expG = mkFlagG('p-stageG-export');
  var todayG = new Date().toISOString().slice(0, 10);
  var exG = renderNavG('app/project/:id/export', 'p-stageG-export');
  check('stageG: export cards carry the stamp line (project · date · code · engineer)', exG.html.indexOf('Stamp: ' + expG.name + ' · ' + todayG + ' · BS 8110 · B. K. Ayomide') !== -1, 'stamp not found for ' + expG.name);
  check('stageG: export progress areas start hidden', !!exG.root.querySelector('[data-export-progress="ifc"]') && exG.root.querySelector('[data-export-progress="ifc"]').hasAttribute('hidden'));
  var dlBtnG = exG.root.querySelector('[data-export-open="ifc"]');
  check('stageG: export Download… opens the scope modal', !!dlBtnG);
  if (dlBtnG) {
    dlBtnG.click();
    // The scope modal is the topmost sheet (the sample progress
    // modal and the slab/storey sheets sit underneath in this pass).
    check('stageG: IFC scope modal opens', openSheets().length >= 1 && sheetHTML().indexOf('Whole project') !== -1);
    var scopeG = sheetEl().querySelector('[data-export-scope="whole"]');
    check('stageG: scope modal offers Whole project', !!scopeG);
    if (scopeG) {
      scopeG.click();
      var progG = exG.root.querySelector('[data-export-progress="ifc"]');
      check('stageG: export shows the progress bar on the card while it prepares', !!progG && progG.innerHTML.indexOf('<progress') !== -1);
      check('stageG: export progress names the step and never fakes a percentage', !!progG && progG.innerHTML.indexOf('Preparing IFC') !== -1 && progG.innerHTML.indexOf('%') === -1, progG ? progG.innerHTML : '?');
    }
  }

  // ---------- G7 check dock: four decision buttons per item ----------
  // Removal Worker B (1 Jan 2027, §5.1 SURFACE) — the status
  // <select> that silently auto-saved is replaced by four visible
  // labelled decision buttons per item; the same writer runs on
  // the 60 ms timer, so the deferred checks below are unchanged.
  var chkT = mkFlagG('p-stageG-check-t');
  var issT = renderNavG('app/project/:id/issue', 'p-stageG-check-t');
  var tRowsG = issT.root.querySelectorAll('[data-check-row]');
  check('stageG: check dock lists the transfer items', tRowsG.length >= 19, 'got ' + tRowsG.length);
  var tRowG = null;
  tRowsG.forEach(function (r) { if (!tRowG && r.getAttribute('data-check-kind') === 'transfer') tRowG = r; });
  check('stageG: check dock has a transfer row with four decision buttons', !!tRowG && tRowG.querySelectorAll('[data-check-decision]').length === 4);
  check('stageG: transfer row has a Respond & fix button', !!tRowG && !!tRowG.querySelector('[data-check-respond]'));
  var tIdG = tRowG ? tRowG.getAttribute('data-check-id') : null;
  var tWaitG = tRowG ? tRowG.querySelector('[data-check-decision="waitlisted"]') : null;
  if (tWaitG) {
    check('stageG: decision buttons keep text labels (Accepted / Under review / Waitlisted / Rejected)', issT.root.innerHTML.indexOf('>Accepted<') !== -1 && issT.root.innerHTML.indexOf('>Under review<') !== -1 && issT.root.innerHTML.indexOf('>Waitlisted<') !== -1 && issT.root.innerHTML.indexOf('>Rejected<') !== -1);
    tWaitG.click(); // writes on the 60 ms timer
  }
  // Member rows: B17 accepted with an EMPTY comment (rejecting it
  // must be refused) and B3 accepted WITH a comment (rejecting it
  // must write). Both decision clicks write here; both 60 ms timers land
  // after this pass, so no intermediate callback is needed.
  var chkM = mkFlagG('p-stageG-check-m');
  chkM.analysis.checkerReviews = {
    'beam:0:B17': { status: 'accepted', by: 'B. K. Ayomide', at: '2026-12-31', comment: '' },
    'beam:0:B3': { status: 'accepted', by: 'B. K. Ayomide', at: '2026-12-31', comment: 'Width governs — see the beam.' }
  };
  A2S.store.saveProject(chkM);
  var issM = renderNavG('app/project/:id/issue', 'p-stageG-check-m');
  var mBtn17 = null, mBtn3 = null;
  issM.root.querySelectorAll('[data-check-row]').forEach(function (r) {
    if (r.getAttribute('data-check-kind') !== 'member') return;
    if (r.getAttribute('data-check-id') === 'beam:0:B17') mBtn17 = r.querySelector('[data-check-decision="rejected"]');
    if (r.getAttribute('data-check-id') === 'beam:0:B3') mBtn3 = r.querySelector('[data-check-decision="rejected"]');
  });
  check('stageG: check dock has member review rows for B17 and B3', !!mBtn17 && !!mBtn3);
  if (mBtn17) mBtn17.click(); // no comment — must be refused
  if (mBtn3) mBtn3.click(); // comment pre-filled — must write

  // ---------- G8 storey stack dock ----------
  var stoG = mkFlagG('p-stageG-storey');
  var edG = renderNavG('app/project/:id/editor', 'p-stageG-storey');
  // Full-scan §3.19 — the tree's Storey stack button is removed;
  // the ribbon Model tab is the one entry.
  edG.root.querySelector('[data-wb-tab="Model"]').click();
  var stackBtnG = edG.root.querySelector('[data-wb-act="storey-stack"]');
  check('stageG: ribbon Model tab offers the Storey stack', !!stackBtnG);
  var storeySheetG = null;
  if (stackBtnG) {
    stackBtnG.click();
    // The topmost sheet is the storey dock (the sample progress
    // modal and the slab modals sit underneath in this pass).
    storeySheetG = sheetEl();
    check('stageG: storey stack dock opens', !!storeySheetG && storeySheetG.innerHTML.indexOf('Storey stack') !== -1);
    var rowsG = storeySheetG ? storeySheetG.querySelectorAll('[data-storey-row]') : [];
    check('stageG: storey stack lists the three floors', rowsG.length === 3, 'got ' + rowsG.length);
    var hInputG = storeySheetG ? storeySheetG.querySelector('[data-storey-height="1"]') : null;
    check('stageG: first-floor height shows the resolved 3 m', !!hInputG && hInputG.getAttribute('value') === '3', 'got ' + (hInputG ? hInputG.getAttribute('value') : '?'));
    check('stageG: storey stack offers Add storey above', !!storeySheetG && !!storeySheetG.querySelector('[data-storey-add]'));
    if (hInputG) fireChange(hInputG, '3.2'); // saves on the 60 ms timer
    // Add straight away: the height timer (scheduled first) lands
    // first, the Add timer reads the saved height through
    // wbFreshProject — no intermediate callback needed.
    var addBtnG = storeySheetG ? storeySheetG.querySelector('[data-storey-add]') : null;
    if (addBtnG) addBtnG.click();
  }

  // ---------- 390px: Stage G CSS rules + renders ----------
  var styleTextG = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleTextG += c.textContent || ''; });
  check('stageG: import report boxes stack to one column at phone width', styleTextG.indexOf('@media(max-width:760px){.a2s-import-boxes{grid-template-columns:1fr}') !== -1);
  check('stageG: chain steps go full-width and the arrow turns down at phone width', styleTextG.indexOf('.a2s-chain-step{flex:1 1 100%}.a2s-chain-arrow{transform:rotate(90deg)}') !== -1);
  // Removal Worker B (1 Jan 2027, §5.1 + §3.31) — the check
  // <select> is gone with its shared 44px rule; the trial selector
  // keeps its own 44px rule and the decision buttons are .a2s-btn
  // (44px). The BBS chips are gone with their wrap rule; the totals
  // table wraps in .a2s-table-wrap instead.
  check('stageG: trial selector and decision buttons are 44px targets', styleTextG.indexOf('.a2s-trial-select{min-height:44px') !== -1 && styleTextG.indexOf('.a2s-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px') !== -1);
  check('stageG: storey height inputs are 44px targets', styleTextG.indexOf('.a2s-storey-row input[type="number"]{min-height:44px') !== -1);
  check('stageG: chain wraps instead of scrolling sideways', styleTextG.indexOf('.a2s-chain{display:flex;flex-wrap:wrap') !== -1);
  check('stageG: BBS chips CSS is gone; the totals table wraps instead', styleTextG.indexOf('.a2s-bbs-chips') === -1 && styleTextG.indexOf('.a2s-table-wrap{overflow-x:auto}') !== -1);

  // ---------- Flagship + all six samples: Stage G surfaces render ----------
  A2S.data.EXAMPLES.forEach(function (sample, i) {
    if (i === 0) return;
    const c = JSON.parse(JSON.stringify(sample));
    c.id = 'p-stageG-' + i; delete c.builtin;
    const n = c.storeys.length;
    const st = A2S.analysis.defaultSettings(n);
    st.floorUses = c.storeys.map(function () { return 'dwelling'; });
    st.stairUse = 'shared-stair';
    st.roof = { deadBuildUp: 4.6, access: false };
    c.analysis = { settings: st };
    c.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide' };
    A2S.store.saveProject(c);
    const se = renderNavG('app/project/:id/editor', c.id);
    const sl = renderNavG('app/project/:id/loads', c.id);
    const slTab = sl.root.querySelector('[data-loads-view="takedown"]');
    if (slTab) slTab.click();
    const sd = renderNavG('app/project/:id/detailing', c.id);
    const sx = renderNavG('app/project/:id/export', c.id);
    // Full-scan §3.19 — the Storey stack lives in the ribbon
    // Model tab now, not the tree.
    se.root.querySelector('[data-wb-tab="Model"]').click();
    // Removal Worker B (1 Jan 2027, §3.31) — the Detailing surface
    // is the BBS totals table now, not the chips row.
    check('stageG: sample ' + sample.name + ' renders the Stage G surfaces', !!se.root.querySelector('[data-wb-act="storey-stack"]') && sl.root.innerHTML.indexOf('Load path — slab') !== -1 && sd.html.indexOf('Bar bending schedule') !== -1 && sx.html.indexOf('Stamp:') !== -1);
    A2S.store.deleteProject(c.id);
  });

  // Leave the global selection where Stage F left it: the Beams
  // page syncs its filter from the selection on first render, and
  // the Stage D deferred check needs the passing B12 row listed.
  // (The chain and slab flows above moved the selection to a column
  // and a slab.)
  var edSelG = renderNavG('app/project/:id/beams', 'p-stageF-flag');
  var allFG = edSelG.root.querySelector('[data-filter="all"]');
  if (allFG) allFG.click();
  var passRowG = null;
  edSelG.root.querySelectorAll('[data-member]').forEach(function (r) {
    if (!passRowG && (r.getAttribute('data-member') || '') === 'beam:0:B12') passRowG = r;
  });
  if (passRowG) passRowG.click();
  check('stageG: test leaves the selection on a passing beam (B12)', !!passRowG);

  // Deferred: every 60 ms timer above lands before the tally.
  globalThis.__stageGCheck = function () {
    // G5 trial verdict: read it off the stored sheet before the
    // sheets close (the 60 ms trial timer landed after the pass).
    if (trialSheetA) {
      var vEl = trialSheetA.querySelector('[data-trial-verdict]');
      trialVerdictG = vEl ? vEl.innerHTML : '';
    }
    closeSheetsG();
    // G1 sample Generate: project created, navigated, no report
    // (no file was imported — the report is for imports only).
    var navS = (wizS.navs || [])[0] || '';
    var idS = navS.split('/')[3] || '';
    var projS = idS ? A2S.store.getProject(idS) : null;
    check('stageG: sample Generate creates the project and navigates to its editor', !!projS && navS.indexOf('/editor') !== -1, 'nav ' + navS);
    if (projS) {
      check('stageG: sample project carries no import report (nothing was imported)', !projS.importReport);
      var edS = renderNavG('app/project/:id/editor', idS);
      check('stageG: sample editor shows no import report card', edS.html.indexOf('data-import-report') === -1);
      A2S.store.deleteProject(idS);
    }
    // G1 DXF Generate: the report, against the real import.
    var navD = (wizDNavs || [])[0] || '';
    var idD = navD.split('/')[3] || '';
    var projD = idD ? A2S.store.getProject(idD) : null;
    var errD = wizD ? (function () { var e = wizD.root.querySelector('[data-error]'); return e ? (e.textContent || '') : ''; })() : '';
    check('stageG: DXF Generate creates the project and navigates to its editor', !!projD && navD.indexOf('/editor') !== -1, 'nav ' + navD + ' err ' + errD);
    if (projD) {
      var repD = projD.importReport;
      check('stageG: DXF import report is stored on the project', !!repD && !!(repD.floors || []).length);
      if (repD && repD.floors.length) {
        var flD = repD.floors[0];
        check('stageG: report Found walls match the imported storey', flD.found.walls === (projD.storeys[0].walls || []).length, 'report ' + flD.found.walls + ' vs storey ' + (projD.storeys[0].walls || []).length);
        check('stageG: report Found rooms match the imported storey', flD.found.rooms === (projD.storeys[0].rooms || []).length, 'report ' + flD.found.rooms + ' vs storey ' + (projD.storeys[0].rooms || []).length);
        var laysD = projD.storeys.map(function (f) { return A2S.engine.generateLayout(f, A2S.data.defaultPrefs()); });
        laysD = A2S.engine.checkContinuity(laysD);
        check('stageG: report Found columns/beams match the real layout', flD.found.columns === ((laysD[0].stats || {}).columns || 0) && flD.found.beams === ((laysD[0].stats || {}).beams || 0), 'report ' + flD.found.columns + '/' + flD.found.beams + ' vs layout ' + ((laysD[0].stats || {}).columns || 0) + '/' + ((laysD[0].stats || {}).beams || 0));
        check('stageG: report Cleanup input/output match the real cleanup', !!flD.cleanup && flD.cleanup.inputWalls === cleanG.report.inputWalls && flD.cleanup.outputWalls === cleanG.report.outputWalls, 'report ' + (flD.cleanup ? flD.cleanup.inputWalls + '→' + flD.cleanup.outputWalls : '?') + ' vs cleanup ' + cleanG.report.inputWalls + '→' + cleanG.report.outputWalls);
        check('stageG: report Cleanup merged/bridged match the real cleanup', !!flD.cleanup && flD.cleanup.mergedPairs === cleanG.report.mergedPairs && flD.cleanup.bridgedGaps === cleanG.report.bridgedGaps, 'report ' + (flD.cleanup ? flD.cleanup.mergedPairs + '/' + flD.cleanup.bridgedGaps : '?') + ' vs cleanup ' + cleanG.report.mergedPairs + '/' + cleanG.report.bridgedGaps);
        check('stageG: report Cleanup removed blocks match the real removal report', !!flD.cleanup && !!flD.cleanup.removed && flD.cleanup.removed.blocks === ((remG.categories || {}).blocks || 0), 'report ' + (flD.cleanup && flD.cleanup.removed ? flD.cleanup.removed.blocks : '?') + ' vs removal ' + ((remG.categories || {}).blocks || 0));
        var insG = (flD.unread || []).filter(function (u) { return u.type === 'INSERT'; })[0];
        check('stageG: report Could-not-read names the skipped INSERT with its reason', !!insG && insG.count === (parsedG.skipped.INSERT || 0) && insG.reason.indexOf('Blocks') !== -1, JSON.stringify(insG) + ' vs skipped ' + JSON.stringify(parsedG.skipped));
      }
      var edD = renderNavG('app/project/:id/editor', idD);
      check('stageG: editor shows the three import report boxes', edD.html.indexOf('data-import-box="found"') !== -1 && edD.html.indexOf('data-import-box="cleanup"') !== -1 && edD.html.indexOf('data-import-box="unread"') !== -1);
      check('stageG: editor report names the imported file', edD.html.indexOf('sample-walls.dxf') !== -1);
      var disBtn = edD.root.querySelector('[data-import-report-dismiss]');
      check('stageG: import report has a Dismiss button', !!disBtn);
      if (disBtn) {
        disBtn.click();
        var edD2 = renderNavG('app/project/:id/editor', idD);
        check('stageG: dismissing the import report hides it', edD2.html.indexOf('data-import-report') === -1);
      }
      A2S.store.deleteProject(idD);
    }
    // G5 trial verdict at 200 mm, against an independent engine run.
    if (trialVerdictG) {
      var trialProj = JSON.parse(JSON.stringify(trialA));
      trialProj.analysis.settings.slabThicknessMm = 200;
      var run200 = runDesignG(trialProj);
      var keyParts = (openedA ? openedA.key : 'slab:0:S2').split(':');
      var slab200 = null;
      (run200.design.slabs || []).forEach(function (m) { if (m.floorIndex === parseInt(keyParts[1], 10) && m.id === keyParts[2]) slab200 = m; });
      check('stageG: trial verdict at 200 mm matches an independent engine run', !!slab200 && trialVerdictG.indexOf('200 mm thick') !== -1 && trialVerdictG.indexOf(slab200.design.worstRatio.toFixed(2)) !== -1, 'verdict ' + trialVerdictG.slice(0, 200) + ' vs ratio ' + (slab200 ? slab200.design.worstRatio.toFixed(2) : '?'));
    } else {
      check('stageG: trial verdict at 200 mm matches an independent engine run', false, 'no verdict captured');
    }
    // G5 Apply: the saved thickness is 200 mm, with an audit entry.
    var savedB = A2S.store.getProject('p-stageG-apply');
    check('stageG: trial Apply saves the 200 mm thickness', !!savedB && ((savedB.analysis || {}).settings || {}).slabThicknessMm === 200, 'got ' + (savedB ? JSON.stringify(((savedB.analysis || {}).settings || {}).slabThicknessMm) : '?'));
    check('stageG: trial Apply is recorded in the audit trail', !!savedB && (savedB.audit || []).some(function (e) { return e.kind === 'settings' && e.text.indexOf('Slab thickness set to 200 mm') !== -1; }));
    // G6 export: the card shows the download after the modal closes.
    // (Read the progress element itself: the route root's innerHTML
    // is the static render string and never reflects child updates.)
    var progElG = exG.root.querySelector('[data-export-progress="ifc"]');
    check('stageG: export card shows the downloaded file after the modal closes', !!progElG && progElG.innerHTML.indexOf('Downloaded') !== -1 && progElG.innerHTML.indexOf('-whole.ifc') !== -1, progElG ? progElG.innerHTML : '?');
    var savedX = A2S.store.getProject('p-stageG-export');
    check('stageG: export is recorded in the audit trail', !!savedX && (savedX.audit || []).some(function (e) { return e.kind === 'export' && e.text.indexOf('Exported IFC') !== -1; }));
    // G7 transfer waitlist: stored as a review, gate still blocks.
    var savedT = A2S.store.getProject('p-stageG-check-t');
    var decT = savedT && savedT.analysis && savedT.analysis.transferProposal && savedT.analysis.transferProposal.decisions;
    check('stageG: transfer waitlist is stored on the proposal decision', !!(decT && decT[tIdG] && decT[tIdG].reviewStatus === 'waitlisted'), JSON.stringify(decT && decT[tIdG]));
    var issT2 = renderNavG('app/project/:id/issue', 'p-stageG-check-t');
    check('stageG: waitlisted transfer still blocks the issue stamp (same gate)', issT2.html.indexOf('checker item(s) still open') !== -1 && !!issT2.root.querySelector('[data-wb-issue-stamp]') && issT2.root.querySelector('[data-wb-issue-stamp]').hasAttribute('disabled'));
    check('stageG: waitlisted transfer shows the WAITLISTED badge', issT2.html.indexOf('WAITLISTED') !== -1);
    // G7 member reject: B17 without a comment is refused (review
    // unchanged, refusal toast names the missing reason); B3 with
    // its pre-filled comment is stored as rejected.
    var savedM = A2S.store.getProject('p-stageG-check-m');
    var revM17 = savedM && (((savedM.analysis || {}).checkerReviews || {})['beam:0:B17']);
    var revM3 = savedM && (((savedM.analysis || {}).checkerReviews || {})['beam:0:B3']);
    check('stageG: member reject without a comment is refused', !!(revM17 && revM17.status === 'accepted') && issM.toasts.some(function (t) { return t.indexOf('reason') !== -1; }), 'review ' + JSON.stringify(revM17) + ' toasts ' + JSON.stringify(issM.toasts));
    check('stageG: member reject with a comment is stored', !!(revM3 && revM3.status === 'rejected' && revM3.comment.indexOf('Width governs') !== -1), JSON.stringify(revM3));
    check('stageG: member reject is recorded in the audit trail', !!savedM && (savedM.audit || []).some(function (e) { return e.kind === 'checker' && e.text.indexOf('rejected Beam B3') !== -1; }));
    var issM2 = renderNavG('app/project/:id/issue', 'p-stageG-check-m');
    check('stageG: rejected member blocks the issue stamp (same gate)', issM2.html.indexOf('checker item(s) still open') !== -1 && !!issM2.root.querySelector('[data-wb-issue-stamp]') && issM2.root.querySelector('[data-wb-issue-stamp]').hasAttribute('disabled'));
    // G8 storey stack: the height edit and the added storey.
    var savedS = A2S.store.getProject('p-stageG-storey');
    var shbfG = savedS && ((savedS.analysis || {}).settings || {}).storeyHeightByFloor;
    check('stageG: storey height edit saves the per-floor override', !!savedS && (shbfG || [])[1] === 3.2, 'got ' + JSON.stringify(shbfG));
    check('stageG: storey height edit is recorded in the audit trail', !!savedS && (savedS.audit || []).some(function (e) { return e.kind === 'settings' && e.text.indexOf('set to 3.2 m') !== -1; }));
    check('stageG: Add storey above adds a fourth floor', !!savedS && (savedS.storeys || []).length === 4, 'got ' + (savedS ? (savedS.storeys || []).length : '?'));
    var newFloorG = savedS && (savedS.storeys || [])[3];
    check('stageG: the added floor starts empty at the default height', !!newFloorG && (newFloorG.walls || []).length === 0 && (newFloorG.rooms || []).length === 0 && newFloorG.height === 3.0, JSON.stringify(newFloorG && { walls: (newFloorG.walls || []).length, rooms: (newFloorG.rooms || []).length, height: newFloorG.height }));
    check('stageG: added storey is recorded in the audit trail', !!savedS && (savedS.audit || []).some(function (e) { return e.kind === 'model' && e.text.indexOf('Added storey') !== -1; }));
    if (savedS) {
      var edS2 = renderNavG('app/project/:id/editor', 'p-stageG-storey');
      check('stageG: editor shows four floor tabs after adding a storey', edS2.root.querySelectorAll('button.a2s-tab[data-floor]').length === 4, 'got ' + edS2.root.querySelectorAll('button.a2s-tab[data-floor]').length);
    }
    ['p-stageG-flag', 'p-stageG-trial', 'p-stageG-apply', 'p-stageG-export', 'p-stageG-check-t', 'p-stageG-check-m', 'p-stageG-storey'].forEach(function (id) { A2S.store.deleteProject(id); });
  };
}


console.log('\n== Stage 2 (in-workspace tools: sheets/drawers, tabs, tree, 3D widget, fixed worksheet) ==');
{
  function renderNav2(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function fireChange2(el, value) {
    el.value = value;
    (el._listeners.change || []).slice().forEach(function (fn) { fn({ currentTarget: el, target: el }); });
  }
  function fireEvent2(el, type, ev) {
    ev = ev || {};
    ev.currentTarget = el; ev.target = el.target || el;
    if (!ev.preventDefault) ev.preventDefault = function () { ev._prevented = true; };
    (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
    return ev;
  }
  function key2(key, opts) {
    var ev = { key: key, target: bodyEl };
    if (opts) { if (opts.ctrlKey) ev.ctrlKey = true; if (opts.shiftKey) ev.shiftKey = true; if (opts.metaKey) ev.metaKey = true; if (opts.target) ev.target = opts.target; }
    (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn(ev); });
  }
  function mkFlag2(id) {
    const c = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
    c.id = id; delete c.builtin;
    const st = A2S.analysis.defaultSettings(3);
    st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
    st.stairUse = 'shared-stair';
    st.roof = { deadBuildUp: 4.6, access: false };
    c.analysis = { settings: st };
    c.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide' };
    A2S.store.saveProject(c);
    return c;
  }
  function runCommand2(root, text) {
    const input = root.querySelector('[data-wb-cmd-input]');
    input.value = text;
    (input._listeners.keydown || []).forEach(function (fn) { fn({ key: 'Enter', target: input, preventDefault: function () {} }); });
  }
  function clickRibbon2(root, tab, act) {
    root.querySelector('[data-wb-tab="' + tab + '"]').click();
    var b = root.querySelector('[data-wb-act="' + act + '"]');
    if (b) b.click();
    return b;
  }
  function closeSheets2() { for (var i = 0; i < 5 && openSheets().length; i++) closeTopSheet(); }
  function planHTML2(root) { var s = root.querySelector('[data-plan]'); return s ? s.innerHTML : ''; }
  function toolsHTML2(root) { var t = root.querySelector('[data-wb-tools]'); return t ? (t.innerHTML || '') : ''; }
  closeSheets2();
  var dxfText2 = require('fs').readFileSync('/home/hatch/workspace/arch2struct/mvp/test/sample-walls.dxf', 'utf8');

  mkFlag2('p-stage2-flag');
  mkFlag2('p-stage2-fail');
  mkFlag2('p-stage2-check');
  mkFlag2('p-stage2-export');
  mkFlag2('p-stage2-edit');

  // ---------- CSS: Stage 2 chrome (Stitch tokens, fixed shell) ----------
  var styleText2 = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText2 += c.textContent || ''; });
  check('stage2: sheet chrome is Stitch (white, 1px outline, 6px radius)', styleText2.indexOf('.a2s-sheet{background:#FFFFFF;border:1px solid #E4BEB9;border-radius:6px 6px 0 0') !== -1);
  check('stage2: drawer chrome exists (right-dock, full height)', styleText2.indexOf('.a2s-sheet-drawer{border-radius:6px 0 0 6px;max-width:440px;max-height:100vh;height:100%}') !== -1);
  check('stage2: top bar is 48px (Stitch h-12)', styleText2.indexOf('.a2s-topbar{display:flex;align-items:center;gap:16px;min-height:48px') !== -1);
  check('stage2: canvas grid is 24px Stitch paper', styleText2.indexOf('.cad-grid-bg{background-image:linear-gradient(to right,rgba(143,111,108,0.14) 1px,transparent 1px),linear-gradient(to bottom,rgba(143,111,108,0.14) 1px,transparent 1px);background-size:24px 24px}') !== -1);
  check('stage2: fixed shell is 100dvh with the worksheet fixed', styleText2.indexOf('.a2s-wb{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden') !== -1);
  check('stage2: tab bar scrolls horizontally', styleText2.indexOf('.a2s-ws-tabs{flex:none;display:flex;gap:4px;overflow-x:auto') !== -1);
  check('stage2: active tab is vermilion', styleText2.indexOf('.a2s-ws-tab-active{background:#93000B') !== -1);
  // Defect 2 (1 Jan 2027): the cube scene was exactly the cube's
  // visual size, but a rotated cube projects wider than its side
  // (56px -> ~79px desktop, 28px -> ~40px phone), so its corners
  // hung outside the scene and clipped at the viewport edge. The
  // desktop scene is now 88px with right:48px, the phone scene
  // 48px with an explicit right:28px (not the desktop 48px).
  check('stage2: navcube is top-right and small on the phone, never hidden (right:48px + 88px scene fit the rotated cube — Defect 2)', styleText2.indexOf('.a2s-navcube{position:absolute;top:12px;right:48px') !== -1 && styleText2.indexOf('.a2s-navcube{display:none}') === -1 && styleText2.indexOf('@media(max-width:899px){.a2s-navcube{gap:4px;right:28px}.a2s-navcube-scene{width:48px;height:48px') !== -1);
  check('stage2: the rotated cube fits its scene (desktop 56px cube projects ~79px < 88px scene; phone 28px -> ~40px < 48px scene)', (function () { var d = 56 * (Math.cos(Math.PI / 4) + Math.sin(Math.PI / 4)), m = 28 * (Math.cos(Math.PI / 4) + Math.sin(Math.PI / 4)); return d < 88 && m < 48; })());
  check('stage2: phone tree is a left drawer (off-canvas until opened)', styleText2.indexOf('transform:translateX(-102%)') !== -1);
  check('stage2: active ribbon category is vermilion', styleText2.indexOf('.a2s-ribbon-tab[aria-selected="true"]{background:#93000B') !== -1);

  // ---------- Worksheet (flagship + all six samples) ----------
  var ed2 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: worksheet has the single compact top row (4 view tabs + storey buttons)', ed2.root.querySelectorAll('[data-wb-vp-tab]').length === 4 && ed2.root.querySelectorAll('button.a2s-tab[data-floor]').length === 3, 'vp ' + ed2.root.querySelectorAll('[data-wb-vp-tab]').length + ' floors ' + ed2.root.querySelectorAll('button.a2s-tab[data-floor]').length);
  // Worker 6 (C1/M2, 1 Jan 2027): word-form names — 'First (26)' /
  // 'Second (26)', not the old ordinals '2nd (26)' / '3rd (26)'.
  // Same live counts.
  check('stage2: storey buttons carry the live column counts', ed2.html.indexOf('Ground (22)') !== -1 && ed2.html.indexOf('First (26)') !== -1 && ed2.html.indexOf('Second (26)') !== -1);
  check('stage2: plan svg sits in the white sheet card, centred', (function () { var card = ed2.root.querySelector('.a2s-ws-sheet-card'); return !!(card && card.querySelector('[data-plan]')); })());
  check('stage2: no zoom buttons anywhere on the editor screen', !ed2.root.querySelector('[data-act="zoom-in"]') && !ed2.root.querySelector('[data-act="zoom-out"]') && ed2.html.indexOf('a2s-plan-zoom-float') === -1 && ed2.html.indexOf('a2s-frame-zoom-float') === -1);
  check('stage2: no layer buttons on the drawing (layers live in the panel)', (function () { var ws = ed2.root.querySelector('.a2s-ws'); return ws && ws.querySelectorAll('[data-layer]').length === 0; })());
  // The worksheet holds no action buttons at all: ribbon actions
  // ([data-wb-act]) live in the ribbon, the Rooms list lives in the
  // panel — Regenerate / Layout settings / Rooms never sit on it.
  check('stage2: no Regenerate / Layout settings / Rooms buttons on the worksheet', (function () { var ws = ed2.root.querySelector('.a2s-ws'); return ws && ws.querySelectorAll('[data-wb-act]').length === 0 && !ws.querySelector('[data-act="rooms-list"]') && !ws.querySelector('[data-act="regenerate"]'); })());
  // Full-scan §3.21 — the save indicator is removed from the
  // status bar (Stitch items only); saves still happen (every
  // action traces a save) and the Save tool is gone from Home
  // (1 Jan 2027 §3.12/H4 — every edit path saves synchronously).
  check('stage2: status bar has no save indicator (Stitch items only)', ed2.html.indexOf('data-wb-save') === -1 && ed2.html.indexOf('Saved ·') === -1);
  check('stage2: command line is in the shell footer, below the worksheet', !!ed2.root.querySelector('[data-wb-cmd-input]') && !!ed2.root.querySelector('[data-wb-status]'));
  var fr2 = renderNav2('app/project/:id/frame', 'p-stage2-flag');
  check('stage2: frame has no toolbar row (frame toggles live on the frame canvas corner cluster)', fr2.html.indexOf('a2s-frame-toolbar') === -1);
  check('stage2: frame worksheet holds the single top row + the sheet', fr2.root.querySelectorAll('.a2s-ws-top').length === 1 && (function () { var card = fr2.root.querySelector('.a2s-ws-sheet-card'); return !!(card && card.querySelector('[data-frame]')); })());
  var ft2 = renderNav2('app/project/:id/footings', 'p-stage2-flag');
  check('stage2: footings worksheet holds the single top row + the footing plan', ft2.root.querySelectorAll('.a2s-ws-top').length === 1 && ft2.html.indexOf('Footing plan') !== -1);
  var rf2 = renderNav2('app/project/:id/roof', 'p-stage2-flag');
  check('stage2: roof worksheet holds the single top row + the truss elevation', rf2.root.querySelectorAll('.a2s-ws-top').length === 1 && /Truss T\d/.test(rf2.html));
  // Every sample: the worksheet holds only the drawing sheet, the
  // top row and the tool rail — no zoom, no layer buttons on it.
  A2S.data.EXAMPLES.forEach(function (sample, i) {
    if (i === 0) return;
    const c = JSON.parse(JSON.stringify(sample));
    c.id = 'p-stage2-' + i; delete c.builtin;
    const n = c.storeys.length;
    const st = A2S.analysis.defaultSettings(n);
    st.floorUses = c.storeys.map(function () { return 'dwelling'; });
    st.stairUse = 'shared-stair';
    st.roof = { deadBuildUp: 4.6, access: false };
    c.analysis = { settings: st };
    c.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', pitchDeg: 30, engineerName: 'B. K. Ayomide' };
    A2S.store.saveProject(c);
    const se = renderNav2('app/project/:id/editor', c.id);
    var ws2 = se.root.querySelector('.a2s-ws');
    var seCard = se.root.querySelector('.a2s-ws-sheet-card');
    check('stage2: sample ' + sample.name + ' worksheet is drawing-only', se.root.querySelectorAll('[data-wb-vp-tab]').length === 4 && !!(seCard && seCard.querySelector('[data-plan]')) && !se.root.querySelector('[data-act="zoom-in"]') && ws2 && ws2.querySelectorAll('[data-layer]').length === 0, 'vp ' + se.root.querySelectorAll('[data-wb-vp-tab]').length);
    A2S.store.deleteProject(c.id);
  });

  // ---------- Fixed layout: panel + rail have no collapse controls ----------
  // Full-scan §3.20/§3.22 — the panel Collapse button and the rail
  // collapse button are removed. The panel's way in/out is Close
  // + the Properties FAB; the rail is one clean column.
  var edF = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: panel has no collapse control (Close + FAB only)', !edF.root.querySelector('[data-wb-panel-collapse]') && !!edF.root.querySelector('[data-wb-panel-close]'));
  check('stage2: tool rail has no collapse control', !edF.root.querySelector('[data-ws-rail-collapse]') && !edF.root.querySelector('[data-ws-rail-expand]'));

  // ---------- Ribbon: every category, only its own tools ----------
  // Full-scan §3.12–§3.17 — the ribbon is trimmed to one entry
  // per tool: Home is File [+ New] + Edit [Undo, Redo] (Save is
  // removed — every edit path saves synchronously, 1 Jan 2027
  // §3.12/H4); Model is Members + Storey stack + Regenerate;
  // Loads is Takedown only; Design is Detailing/Report + Run
  // analysis/Failures; View is removed (Wireframe/Slabs/Stairs
  // moved onto the frame canvas, §5.1); the whole Export tab is
  // removed (top-bar Export is the single entry).
  var edR = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  edR.root.querySelector('[data-wb-tab="Home"]').click();
  check('stage2: ribbon Home shows only Home tools', ['New', 'Undo', 'Redo'].every(function (t) { return toolsHTML2(edR.root).indexOf(t) !== -1; }) && ['Save', 'Switch project', 'Import plan', 'Keyboard shortcuts', 'Dashboard', 'Run analysis', 'Canvas loads'].every(function (t) { return toolsHTML2(edR.root).indexOf(t) === -1; }));
  edR.root.querySelector('[data-wb-tab="Model"]').click();
  check('stage2: ribbon Model shows only Model tools', ['Columns', 'Beams', 'Slabs', 'Stairs', 'Storey stack', 'Regenerate'].every(function (t) { return toolsHTML2(edR.root).indexOf(t) !== -1; }) && ['Walls', 'Grids', 'Layers', 'Layout settings', 'Reset layout', 'Run analysis', 'Canvas loads'].every(function (t) { return toolsHTML2(edR.root).indexOf(t) === -1; }));
  edR.root.querySelector('[data-wb-tab="Loads"]').click();
  check('stage2: ribbon Loads shows only Loads tools', toolsHTML2(edR.root).indexOf('Takedown') !== -1 && ['Canvas loads', 'Design conditions', 'Imposed', 'Finishes', 'Wall load', 'Confirm loads', 'Failures', 'Run analysis'].every(function (t) { return toolsHTML2(edR.root).indexOf(t) === -1; }));
  edR.root.querySelector('[data-wb-tab="Design"]').click();
  check('stage2: ribbon Design shows only Design tools', ['Run analysis', 'Failures', 'Detailing', 'Report'].every(function (t) { return toolsHTML2(edR.root).indexOf(t) !== -1; }) && ['Warnings', 'BBS', 'Design conditions', 'Canvas loads'].every(function (t) { return toolsHTML2(edR.root).indexOf(t) === -1; }));
  // Removal Worker A (1 Jan 2027, §5.1) — the View tab is gone;
  // its Wireframe/Slabs/Stairs toggles live on the frame canvas
  // corner cluster (covered by verify-removal-a.cjs), not in the
  // ribbon, so there is no View tab to open here.
  check('stage2: ribbon has no View tab', !edR.root.querySelector('[data-wb-tab="View"]'));
  check('stage2: ribbon carries no frame toggles', ['Wireframe', 'Slabs', 'Stairs'].every(function (t) { return toolsHTML2(edR.root).indexOf(t) === -1; }));
  check('stage2: ribbon has no Export tab (top-bar Export is the single entry)', !edR.root.querySelector('[data-wb-tab="Export"]'));
  check('stage2: viewport tab 2D Plan switches to the editor', (function () { var v = renderNav2('app/project/:id/frame', 'p-stage2-flag'); v.root.querySelector('[data-wb-vp-tab="plan"]').click(); return v.navs.some(function (r) { return r.indexOf('/editor') !== -1; }); })());
  check('stage2: panel layer Grid toggles the grid (aria-pressed flips)', (function () { var v = renderNav2('app/project/:id/editor', 'p-stage2-flag'); var b = v.root.querySelector('[data-wb-grid-toggle]'); var before = b.getAttribute('aria-pressed'); b.click(); return b.getAttribute('aria-pressed') !== before; })());

  // ---------- Drawing tabs ----------
  // Earlier renders may have left other floors' tabs open (a
  // pendingFloor from a previous route), so close every tab except
  // Ground Plan first — activate it, then drop the rest in place.
  var edT = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  var tab0 = edT.root.querySelector('[data-ws-tab="plan:0"]');
  if (tab0) tab0.click();
  for (var ci = 0; ci < 8; ci++) {
    var tabsNow = edT.root.querySelectorAll('[data-ws-tab]');
    if (tabsNow.length <= 1) break;
    var closeMe = null;
    for (var ti = 0; ti < tabsNow.length; ti++) {
      var tk = tabsNow[ti].getAttribute('data-ws-tab');
      if (tk !== 'plan:0') { closeMe = edT.root.querySelector('[data-ws-tab-close="' + tk + '"]'); break; }
    }
    if (!closeMe) break;
    closeMe.click();
  }
  check('stage2: tab bar opens with one tab, Ground Plan, active', edT.root.querySelectorAll('[data-ws-tab]').length === 1 && edT.root.querySelector('[data-ws-tab="plan:0"]').getAttribute('aria-selected') === 'true' && edT.root.innerHTML.indexOf('Ground Plan') !== -1, 'tabs ' + edT.root.querySelectorAll('[data-ws-tab]').length + ' keys ' + edT.root.querySelectorAll('[data-ws-tab]').map(function (t) { return t.getAttribute('data-ws-tab'); }).join(','));
  check('stage2: one tab has no close button (the last tab cannot close)', (function () { var xs = edT.root.querySelectorAll('[data-ws-tab-close]'); return xs.length === 0 || xs[0].style.display === 'none'; })());
  edT.root.querySelector('[data-floor="1"]').click();
  check('stage2: storey button opens the First Floor tab and activates it', edT.root.querySelectorAll('[data-ws-tab]').length === 2 && edT.root.querySelector('[data-ws-tab="plan:1"]').getAttribute('aria-selected') === 'true', 'tabs ' + edT.root.querySelectorAll('[data-ws-tab]').length + ' plan:1 sel ' + (edT.root.querySelector('[data-ws-tab="plan:1"]') || { getAttribute: function () { return '?'; } }).getAttribute('aria-selected'));
  check('stage2: two tabs carry close buttons', edT.root.querySelectorAll('[data-ws-tab-close]').length === 2);
  edT.root.querySelector('[data-wb-vp-tab="frame"]').click();
  check('stage2: view tab navigates to the frame', edT.navs.some(function (r) { return r.indexOf('/frame') !== -1; }));
  var frT = renderNav2('app/project/:id/frame', 'p-stage2-flag');
  // Frame audit #5 — the frame opens a tab for EVERY storey
  // drawing (Ground, 2nd, 3rd, 3D Frame, Footings, Roof Truss),
  // in that order, with the frame active.
  check('stage2: frame opens a tab for every storey drawing (six tabs now)', frT.root.querySelectorAll('[data-ws-tab]').length === 6 && ['plan:0', 'plan:1', 'plan:2', 'frame', 'footings', 'roof'].every(function (k) { return !!frT.root.querySelector('[data-ws-tab="' + k + '"]'); }) && frT.root.querySelector('[data-ws-tab="frame"]').getAttribute('aria-selected') === 'true', 'tabs ' + frT.root.querySelectorAll('[data-ws-tab]').length);
  check('stage2: tree is visible by default on the frame (desktop)', frT.root.querySelector('.a2s-wb-body').className.indexOf('a2s-wb-tree-open') !== -1);
  frT.root.querySelector('[data-ws-tab="plan:0"]').click();
  check('stage2: clicking the Ground Plan tab navigates to the editor', frT.navs.some(function (r) { return r.indexOf('/editor') !== -1; }));
  var edT2 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: back on the editor, Ground Plan is active again', edT2.root.querySelector('[data-ws-tab="plan:0"]').getAttribute('aria-selected') === 'true');
  // Close the other five tabs (all background closes — Ground Plan
  // stays active), ending with one tab, so the next blocks start
  // from a hermetic single tab.
  ['frame', 'plan:1', 'plan:2', 'footings', 'roof'].forEach(function (k) {
    var xb = edT2.root.querySelector('[data-ws-tab-close="' + k + '"]');
    if (xb) xb.click();
  });
  check('stage2: closing the other tabs leaves Ground Plan alone', edT2.root.querySelectorAll('[data-ws-tab]').length === 1 && !!edT2.root.querySelector('[data-ws-tab="plan:0"]'), 'tabs ' + edT2.root.querySelectorAll('[data-ws-tab]').length);
  check('stage2: closing down to one tab hides the last close button', edT2.root.querySelectorAll('[data-ws-tab]').length === 1 && (function () { var xs = edT2.root.querySelectorAll('[data-ws-tab-close]'); return xs.length === 0 || xs[0].style.display === 'none'; })());
  check('stage2: the last tab cannot be closed (guard holds)', (function () { var xs = edT2.root.querySelectorAll('[data-ws-tab-close]'); if (!xs.length) return true; xs[0].click(); return edT2.root.querySelectorAll('[data-ws-tab]').length === 1; })());
  // Command line opens a tab too: B17 lives on the ground floor.
  var edC = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  runCommand2(edC.root, 'B17');
  check('stage2: command-line member jump navigates to the editor', edC.navs.some(function (r) { return r.indexOf('/editor') !== -1; }));
  var edC2 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: member jump selects B17 in the panel (no edit form — Quick Fix is the path)', edC2.root.innerHTML.indexOf('Beam B17') !== -1 && edC2.root.innerHTML.indexOf('data-edit="B17:depthMm"') === -1);

  // ---------- Structure tree ----------
  var edTr = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: tree lists the storeys by name', edTr.html.indexOf('Ground floor (Storey 1)') !== -1 && edTr.html.indexOf('First floor (Storey 2)') !== -1 && edTr.html.indexOf('Second floor (Storey 3)') !== -1);
  check('stage2: tree shows the real flagship counts (22C·27B ground, 26C·32B upper)', edTr.html.indexOf('22C·27B') !== -1 && edTr.html.indexOf('26C·32B') !== -1);
  // Full-scan §3.19 — the tree is for members only: the Materials
  // / Loads / Approach / Check status sections are removed. Their
  // live data lives elsewhere — the grades in the panel Conditions
  // glance (the ribbon materials line is removed, 1 Jan 2027
  // §3.11), the approach in the panel Conditions card, the pass
  // counts in the status bar.
  check('stage2: tree has no Materials / Loads / Approach / Check status sections', !edTr.root.querySelector('[data-wb-tree-children="materials"]') && !edTr.root.querySelector('[data-wb-tree-children="loads"]') && !edTr.root.querySelector('[data-wb-tree-children="approach"]') && !edTr.root.querySelector('[data-wb-tree-children="checks"]') && edTr.html.indexOf('Check status') === -1);
  // The B17 member-jump check above leaves a stale selection, so
  // this render shows the beam panel, not the summary — Escape
  // clears it and a fresh render shows the Conditions card.
  (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn({ key: 'Escape', target: edTr.root }); });
  var edTrA = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  // DD5 (2 Jan 2027) — the glance line is gone; the grades live
  // on the Loads & Materials page and the panel Conditions card
  // links to it.
  check('stage2: panel Conditions card links to Loads & Materials', edTrA.html.indexOf('Materials, loads and floor uses') !== -1);
  var edTrL = renderNav2('app/project/:id/loads', 'p-stage2-flag');
  check('stage2: the live grades live on the Loads page (C30, fy 460)', edTrL.html.indexOf('C30') !== -1 && edTrL.html.indexOf('Steel fy') !== -1 && edTrL.html.indexOf('460') !== -1);
  check('stage2: panel Conditions card shows the live approach', edTrA.html.indexOf('Main frame only') !== -1);
  check('stage2: status bar shows the live pass counts', edTr.html.indexOf('Beams 82/91') !== -1 || edTr.html.indexOf('82/91') !== -1);
  check('stage2: tree lists the failing B17 row (failing groups open by default)', !!edTr.root.querySelector('[data-wb-member="beam:0:B17"]'));
  // Tree Slabs count, against an independent engine run (never a
  // hardcoded figure — the directive's 0/7/7 is illustrative).
  var runSlabs2 = (function () {
    var proj = A2S.store.getProject('p-stage2-flag');
    var prefs = proj.prefs || A2S.data.defaultPrefs();
    var lays = proj.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
    var cont = A2S.engine.checkContinuity(lays);
    var loads = A2S.analysis.computeLoads(proj, cont, proj.analysis.settings, prefs);
    return A2S.design.computeDesign(loads, lays, proj, null);
  })();
  var expSlab0 = (runSlabs2.slabs || []).filter(function (m) { return m.floorIndex === 0 && !m.groundBearing && !m.undesigned; }).length;
  var slabM = /Slabs<\/span><\/button><span class="a2s-wb-tree-count">(\d+)</.exec(edTr.html);
  check('stage2: tree Slabs count matches the real design run', !!slabM && parseInt(slabM[1], 10) === expSlab0, 'tree says ' + (slabM ? slabM[1] : '?') + ', engine says ' + expSlab0);
  // Group click highlights the group on the plan (amber). The
  // in-place re-render uses a compound selector the harness stub
  // does not support, so the click navigates instead — a fresh
  // render shows the highlight, exactly as the live site does.
  edTr.root.querySelector('[data-wb-tree-group="beam:0"]').click();
  check('stage2: tree Beams group click navigates to the plan', edTr.navs.some(function (r) { return r.indexOf('/editor') !== -1; }));
  var edTrH = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: tree Beams group highlights those beams on the plan (amber)', planHTML2(edTrH.root).indexOf('#D97706') !== -1);
  check('stage2: the plan legend names the tree highlight', (function () { var lg = edTrH.root.querySelector('.a2s-legend'); return lg && (lg.innerHTML || '').indexOf('highlighted from the structure tree') !== -1; })());
  edTrH.root.querySelector('[data-wb-tree-group="beam:0"]').click();
  var edTrH2 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: tapping the highlighted group again clears the highlight', planHTML2(edTrH2.root).indexOf('#D97706') === -1);
  // Storey switcher button opens the storey's tab (in place, no
  // navigation). The floor name in the tree is a label now
  // (§3.19) — it no longer opens the tab.
  edTr.root.querySelector('button.a2s-tab[data-floor="1"]').click();
  check('stage2: storey switcher button activates the First Floor tab', edTr.root.querySelector('[data-floor="1"]').getAttribute('aria-selected') === 'true');
  var edTr2 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: tree floor name is a label, not a button', !edTr2.root.querySelector('[data-wb-floor]') && edTr2.html.indexOf('First floor (Storey 2)') !== -1);
  // Member click selects the member.
  edTr.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  check('stage2: tree member click navigates to the Beams page', edTr.navs.some(function (r) { return r.indexOf('/beams') !== -1; }));
  // Tree collapse.
  var treeEl2 = edTr.root.querySelector('[data-wb-tree]');
  var treeWasOpen = treeEl2.className.indexOf('a2s-wb-tree-open') !== -1;
  // Stage 3 Item 2 (finding 6) — the tree is OPEN on a desktop
  // first load (the editor used to hide it behind the hamburger
  // even at full desktop width; the frame was the only route that
  // default-opened it). edTr is a fresh desktop render and nothing
  // has touched the tree yet in this file.
  check('stage2: tree is open on desktop first load (finding 6)', treeWasOpen === true);
  // Full-scan §3.19 — the rail expand button is removed; the
  // top-bar pill is the one tree toggle.
  var pillD = edTr.root.querySelector('[data-wb-tree-pill]');
  pillD.click();
  check('stage2: tree pill toggles the tree closed (worksheet grows)', (treeEl2.className.indexOf('a2s-wb-tree-open') !== -1) !== treeWasOpen);
  // Phone: the tree is a left drawer, opened from the pill.
  globalThis.innerWidth = 390;
  var edPh = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  var pill = edPh.root.querySelector('[data-wb-tree-pill]');
  check('stage2: phone has a tree pill opener', !!pill);
  if (pill) {
    pill.click();
    var treePh = edPh.root.querySelector('[data-wb-tree]');
    check('stage2: phone tree pill opens the left drawer', treePh.className.indexOf('a2s-wb-tree-sheet-open') !== -1);
    var centrePh = edPh.root.querySelector('.a2s-wb-centre');
    if (centrePh) centrePh.click();
    check('stage2: tapping the worksheet outside closes the phone drawer', treePh.className.indexOf('a2s-wb-tree-sheet-open') === -1);
  }
  delete globalThis.innerWidth;

  // ---------- 3D navigation widget ----------
  // Follow-up round Worker 4 (A1/F2, 1 Jan 2027): the cube's iso
  // transform is rotateX(-phi) rotateY(-theta) — the old
  // rotateY(+theta) showed the cube's LEFT face where Side belongs
  // (see wbNavCubeUpdate). These orbit pins assert the corrected
  // sign: a rightward drag turns theta up and the cube's rotateY
  // goes NEGATIVE.
  var frW = renderNav2('app/project/:id/frame', 'p-stage2-flag');
  var cube = frW.root.querySelector('[data-navcube]');
  check('stage2: 3D widget exists on the frame route (cube + Iso + label)', !!cube && frW.root.querySelectorAll('[data-navcube-face]').length === 4 && !!frW.root.querySelector('[data-navcube-label]'));
  check('stage2: 3D widget starts at Isometric', frW.root.querySelector('[data-navcube-label]').textContent === 'Isometric');
  frW.root.querySelector('[data-navcube-face="front"]').click();
  check('stage2: clicking the Front face snaps to Front', frW.root.querySelector('[data-navcube-label]').textContent === 'Front');
  // Right-click-drag orbits: theta moves, the cube follows, label is Orbit.
  var fSvg = frW.root.querySelector('[data-frame]').querySelector('svg');
  var ctxPrevented = false;
  fireEvent2(fSvg, 'contextmenu', { preventDefault: function () { ctxPrevented = true; } });
  check('stage2: right-click on the frame never opens the browser menu', ctxPrevented);
  fireEvent2(fSvg, 'pointerdown', { pointerType: 'mouse', button: 2, pointerId: 1, clientX: 100, clientY: 100 });
  fireEvent2(fSvg, 'pointermove', { pointerType: 'mouse', pointerId: 1, clientX: 140, clientY: 80 });
  fireEvent2(fSvg, 'pointerup', { pointerType: 'mouse', pointerId: 1, clientX: 140, clientY: 80 });
  check('stage2: right-click-drag orbits the model (cube follows)', frW.root.querySelector('[data-navcube-label]').textContent === 'Orbit' && (frW.root.querySelector('[data-navcube]').style.transform || '').indexOf('rotateY(-16deg)') !== -1, 'transform ' + (frW.root.querySelector('[data-navcube]').style.transform || '?'));
  // Wheel zooms: the frame controls readout follows (Frame audit
  // #4 — the zoom % lives in the visible Fit / Zoom cluster now,
  // not in the condensed status bar).
  fireEvent2(fSvg, 'wheel', { deltaY: -100 });
  check('stage2: scroll wheel zooms the frame (controls readout shows 110%)', (frW.root.querySelector('[data-frame-zoom]') || { textContent: '' }).textContent.indexOf('110%') !== -1, (frW.root.querySelector('[data-frame-zoom]') || { textContent: '?' }).textContent);
  check('stage2: 3D widget is hidden in 2D Plan', !ed2.root.querySelector('[data-navcube]'));
  check('stage2: 3D widget is hidden on Footings and Roof', !ft2.root.querySelector('[data-navcube]') && !rf2.root.querySelector('[data-navcube]'));


  // ---------- Shortcuts help: no sheet opener anymore ----------
  // Full-scan §3.12 + clean pass item 3 — the Keyboard shortcuts
  // ribbon tool and the status-bar Keys button are removed; the
  // Shortcuts sheet has no opener (orphaned, queued for the
  // removal workers). The shortcut help is the Keys hint text in
  // the status bar.
  var edS = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: no Keyboard shortcuts tool in the ribbon', !edS.root.querySelector('[data-wb-act="shortcuts"]'));
  check('stage2: no Keys button in the status bar', edS.html.indexOf('>Keys</button>') === -1);
  check('stage2: status bar carries the Keys hint text instead', edS.html.indexOf('Keys: V select') !== -1);

  // ---------- Loads inputs live on the Loads page, not a canvas sheet ----------
  // Full-scan §3.14/§3.24 — the Canvas loads tool and its sheet are
  // removed (sheet queued whole); the Loads page carries the inputs.
  var edL = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  edL.root.querySelector('[data-wb-tab="Loads"]').click();
  check('stage2: Loads tab has no Canvas loads tool', toolsHTML2(edL.root).indexOf('Canvas loads') === -1 && toolsHTML2(edL.root).indexOf('Takedown') !== -1);
  var ldL = renderNav2('app/project/:id/loads', 'p-stage2-flag');
  check('stage2: Loads page has the Inputs and Takedown views', !!ldL.root.querySelector('[data-loads-view="inputs"]') && !!ldL.root.querySelector('[data-loads-view="takedown"]'));
  var ldTab = ldL.root.querySelector('[data-loads-view="takedown"]');
  if (ldTab) ldTab.click();
  check('stage2: Loads page takedown shows the load path', ldL.root.innerHTML.indexOf('Load path') !== -1);
  // (The 1.4Gk + 1.6Qk combination note lives in the Loads sheet
  // wbOpenLoadsSheet, whose opener was removed — §3.24, queued
  // whole for the removal workers; it is not on the Loads page.)
  // One-sheet rule, proven with the sheets that still open: the
  // Failures sheet opens alone, and the Design conditions picker
  // opens alone after it. (Conditions is a nested modal — it
  // stacks rather than replacing, so replacement is not asserted
  // for it.) A stale selection would show the member panel, not
  // the summary, so Escape clears it first.
  key2('Escape');
  var edL2 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  clickRibbon2(edL2.root, 'Design', 'failures-sheet');
  check('stage2: Failures sheet opens', openSheets().length === 1 && sheetHTML().indexOf('Failing members') !== -1);
  closeSheets2();
  // Removal Worker A (1 Jan 2027, §5.1) — the picker opens from
  // the top-bar Conditions button now (the panel entry is gone).
  edL2.root.querySelector('[data-wb-act="design-conditions"]').click();
  check('stage2: Design conditions picker opens alone (one sheet at a time)', openSheets().length === 1 && sheetHTML().indexOf('Design conditions') !== -1);
  closeSheets2();

  // ---------- Failures sheet: Accept, Reject (Trace removed) ----------
  // Removal Worker A (1 Jan 2027, §3.24) — the Trace button is
  // gone with the clause-trace popover; the checks table in the
  // panel/modal already shows formula + values + clause.
  var edF2 = renderNav2('app/project/:id/editor', 'p-stage2-fail');
  clickRibbon2(edF2.root, 'Design', 'failures-sheet');
  check('stage2: Failures sheet lists B17 with Accept / Reject, no Trace', sheetHTML().indexOf('Failing members') !== -1 && !!sheetEl().querySelector('[data-fail-row="beam:0:B17"]') && !!sheetEl().querySelector('[data-fail-accept="beam:0:B17"]') && !!sheetEl().querySelector('[data-fail-reject="beam:0:B17"]') && !sheetEl().querySelector('[data-fail-trace="beam:0:B17"]'));
  closeTopSheet();
  check('stage2: Trace popover closes back to the worksheet', openSheets().length === 0);
  clickRibbon2(edF2.root, 'Design', 'failures-sheet');
  sheetEl().querySelector('[data-fail-accept="beam:0:B17"]').click();
  check('stage2: Failures Accept disables its button while the fix runs (no silent auto-fix)', sheetEl().querySelector('[data-fail-accept="beam:0:B17"]').disabled === true);
  sheetEl().querySelector('[data-fail-reject="beam:0:B12"]').click();
  check('stage2: Failures Reject records the rejection in the session', edF2.toasts.some(function (t) { return t.indexOf('Proposal rejected for Beam B12') !== -1; }));

  // ---------- Run analysis (progress modal, then the Failures sheet) ----------
  var edA = renderNav2('app/project/:id/editor', 'p-stage2-fail');
  clickRibbon2(edA.root, 'Design', 'run-analysis');
  check('stage2: Run analysis opens a progress modal naming the step', sheetHTML().indexOf('Running analysis') !== -1);
  // The progress modal closes itself when its 60ms timer fires, then
  // the Failures sheet opens — asserted in the deferred check.

  // ---------- Panel edit is removed; Quick Fix is the path ----------
  // Full-scan §3.20 — the panel's Edit section (width/depth/size
  // + Apply/Revert) is removed; the member pop-up's inline edit
  // and the Failures sheet's Fix-it are the remaining paths.
  var edP = renderNav2('app/project/:id/editor', 'p-stage2-fail');
  runCommand2(edP.root, 'B17');
  var edP2 = renderNav2('app/project/:id/editor', 'p-stage2-fail');
  check('stage2: member jump lands on B17 in the panel (no edit form)', edP2.root.innerHTML.indexOf('Beam B17') !== -1 && !edP2.root.querySelector('[data-edit="B17:depthMm"]'));
  check('stage2: panel has no Apply / Revert edit controls', !edP2.root.querySelector('[data-wb-apply-edit="beam:0:B17"]') && !edP2.root.querySelector('[data-wb-revert-edit]'));
  // Undo / Redo still live in the ribbon Home tab.
  edP2.root.querySelector('[data-wb-tab="Home"]').click();
  check('stage2: Undo / Redo live in the ribbon Home tab', toolsHTML2(edP2.root).indexOf('Undo') !== -1 && toolsHTML2(edP2.root).indexOf('Redo') !== -1);

  // ---------- Checker drawer: opener removed, drawer queued ----------
  // Full-scan §3.17/§3.24 — the Checker review tool lived in the
  // removed Export tab, and the drawer is queued whole for the
  // removal workers. The checker role switch itself still works.
  var edK = renderNav2('app/project/:id/editor', 'p-stage2-check');
  edK.root.querySelector('[data-wb-role="checker"]').click();
  check('stage2: checker role switch navigates to the same route', edK.navs.some(function (r) { return r.indexOf('/editor') !== -1; }));
  var edK2 = renderNav2('app/project/:id/editor', 'p-stage2-check');
  check('stage2: no Export tab and no Checker review tool (drawer queued)', !edK2.root.querySelector('[data-wb-tab="Export"]') && !edK2.root.querySelector('[data-wb-act="checker-drawer"]'));
  // Role back to engineer for the remaining flows.
  edK2.root.querySelector('[data-wb-role="engineer"]').click();

  // ---------- Export modal: opener removed, modal queued ----------
  // Full-scan §3.17/§3.24 — the Export… tool lived in the removed
  // Export tab, and the checklist-first modal is queued whole.
  // The Export page itself is the single export entry (top-bar
  // Export button) and still lists the export formats. The
  // whole-project IFC goes out from the page: Download… opens
  // the scope picker, Whole project runs the export.
  var edX = renderNav2('app/project/:id/export', 'p-stage2-export');
  check('stage2: Export page renders without the modal opener', edX.html.indexOf('data-wb-act="export-modal"') === -1 && edX.html.indexOf('Export') !== -1);
  var expOpen = edX.root.querySelector('[data-export-open="ifc"]');
  if (expOpen) expOpen.click();
  var expWhole = sheetEl() ? sheetEl().querySelector('[data-export-scope="whole"]') : null;
  if (expWhole) expWhole.click();

  // ---------- Storeys, Warnings, More tools, Switcher, Settings, Search ----------
  var edSt = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  // The Run analysis progress modal is still open (its 60ms timer
  // hasn't fired in this synchronous pass) — close it so the
  // popover test starts from a clean slate. (In the old flow the
  // Checker drawer / Export modal opens cleared it; both are
  // removed now.)
  closeSheets2();
  clickRibbon2(edSt.root, 'Model', 'storey-stack');
  check('stage2: Storeys popover lists the three storeys with an Add control', sheetHTML().indexOf('Storey stack') !== -1 && sheetEl().querySelectorAll('[data-storey-row]').length === 3 && !!sheetEl().querySelector('[data-storey-add]'));
  key2('Escape');
  // The popover itself is gone; at most the Run analysis progress
  // modal lingers (modal:true, so Esc never closes it — its 60ms
  // timer closes it and opens the Failures sheet).
  check('stage2: Storeys popover closes with Esc', sheetHTML().indexOf('Storey stack') === -1 && openSheets().length <= 1);
  // Full-scan §3.15/§3.24 — the Warnings tool and its sheet are
  // removed (third warnings surface; the Failures page and the
  // status bar carry them). The Design tab keeps Run analysis /
  // Failures only.
  edSt.root.querySelector('[data-wb-tab="Design"]').click();
  check('stage2: Design tab has no Warnings tool', toolsHTML2(edSt.root).indexOf('Warnings') === -1 && toolsHTML2(edSt.root).indexOf('Failures') !== -1);
  closeSheets2();
  // Full-scan §3.22 — the More-tools rail button is removed; Snap
  // is surfaced on the rail, and Grid / zoom / layers live in the
  // panel and the corner control.
  check('stage2: no More-tools rail button; Snap is on the rail', !edSt.root.querySelector('[data-act="more-tools"]') && !!edSt.root.querySelector('[data-act="snap-tool"]'));
  var snapBtn2 = edSt.root.querySelector('[data-act="snap-tool"]');
  check('stage2: Snap rail toggle flips the snap state', (function () { var before = snapBtn2.getAttribute('aria-pressed'); snapBtn2.click(); return snapBtn2.getAttribute('aria-pressed') !== before; })());
  // Full-scan §3.12/§3.24 — Switch project is removed (its sheet
  // is queued whole); the dashboard / close-project affordance is
  // the way between projects.
  edSt.root.querySelector('[data-wb-tab="Home"]').click();
  check('stage2: Home tab has no Switch project tool', toolsHTML2(edSt.root).indexOf('Switch project') === -1);
  // Removal Worker A (1 Jan 2027, §5.1) — the Design conditions
  // picker opens from the top-bar Conditions button now (the
  // panel entry is gone). A stale B17 selection from the
  // panel-edit section would show the beam panel, not the
  // summary, so Escape clears it first.
  key2('Escape');
  var edSt2 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  var condBtn2 = edSt2.root.querySelector('[data-wb-act="design-conditions"]');
  check('stage2: top bar has the Design conditions button', !!condBtn2);
  if (condBtn2) condBtn2.click();
  // The conditions body is painted by the modal's onOpen, so it is
  // read off the body element itself, not the sheet's stale string.
  check('stage2: Settings modal has the design conditions + Reset Defaults', sheetHTML().indexOf('Design conditions') !== -1 && (function () { var cb = sheetEl().querySelector('[data-cond-body]'); return cb && (cb.innerHTML || '').indexOf('Reset Defaults') !== -1; })());
  key2('Escape');
  // The picker itself is gone; at most the Run analysis progress
  // modal lingers (modal:true — its 60ms timer closes it).
  check('stage2: Settings modal closes with Esc (action 0 is Apply, not Close)', sheetHTML().indexOf('Design conditions') === -1 && openSheets().length <= 1);
  // Member search: the panel-head search is removed (§3.20 — it
  // duplicates the command line's member lookup, which is the
  // owner-mandated finder). The command line still jumps to B17.
  var edM = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: no member search in the panel head', !edM.root.querySelector('[data-wb-member-search]'));
  runCommand2(edM.root, 'B17');
  check('stage2: command line member search jumps to B17', edM.navs.some(function (r) { return r.indexOf('/editor') !== -1; }));
  var edM2 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: member search lands on B17 in the panel (no edit form)', !!edM2.root.querySelector('[data-edit="B17:depthMm"]') === false && edM2.root.innerHTML.indexOf('Beam B17') !== -1);
  // Save indicator: removed from the status bar (§3.21). The Save
  // tool is gone from the ribbon Home tab too (§3.12/H4, 1 Jan
  // 2027 — every edit path saves synchronously, so there is no
  // Save tool left to stay).
  var edM3 = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  check('stage2: no save indicator in the status bar', !edM3.root.querySelector('[data-wb-save]'));
  // The ribbon tab toggles when clicked twice — the previous
  // section left Home active, so switch away and back.
  edM3.root.querySelector('[data-wb-tab="Model"]').click();
  edM3.root.querySelector('[data-wb-tab="Home"]').click();
  check('stage2: no Save tool in the ribbon Home tab', toolsHTML2(edM3.root).indexOf('Save') === -1);

  // ---------- Import sheet: opener removed, sheet queued ----------
  // Full-scan §3.12/§3.24 — the Import plan tool is removed and
  // its sheet is queued whole for the removal workers.
  var edI = renderNav2('app/project/:id/editor', 'p-stage2-flag');
  edI.root.querySelector('[data-wb-tab="Home"]').click();
  check('stage2: Home tab has no Import plan tool', toolsHTML2(edI.root).indexOf('Import plan') === -1);
  var impNavs = edI.navs;

  // ---------- Deferred: every 60ms timer has drained ----------
  globalThis.__stage2Check = function () {
    // Run analysis leaves its Failures sheet open by design — it is
    // the only sheet the flows leave behind; close it, then nothing
    // may remain.
    if (openSheets().length) {
      check('stage2: the only sheet left open is the Failures sheet from Run analysis', sheetHTML().indexOf('Failing members') !== -1);
      closeSheets2();
    }
    check('stage2: no sheet is left open after the flows', openSheets().length === 0);
    // Failures: Accept deepened B17 (it still fails — width governs);
    // Reject dismissed B12 for the session and audited it.
    var fail2 = A2S.store.getProject('p-stage2-fail');
    var ov = fail2 && fail2.analysis.designOverrides && fail2.analysis.designOverrides.beams && fail2.analysis.designOverrides.beams['0:B17'];
    check('stage2: Failures Accept applied the B17 deepening (+50 mm)', !!ov && ov.depthMm === 500, ov ? JSON.stringify(ov) : '?');
    check('stage2: Failures Reject audited the B12 rejection', fail2 && (fail2.audit || []).some(function (a) { return (a.text || '').indexOf('Fix proposal rejected for Beam B12') !== -1; }));
    var edF3 = renderNav2('app/project/:id/editor', 'p-stage2-fail');
    clickRibbon2(edF3.root, 'Design', 'failures-sheet');
    // The Accept deepened B17 but width still governs, so B17
    // stays listed (the removed panel edit used to fix it with
    // 500 x 300); the rejected B12 leaves the list.
    check('stage2: reopening Failures still lists B17 (Accept deepened it; width still governs)', !!sheetEl().querySelector('[data-fail-row="beam:0:B17"]'));
    check('stage2: reopening Failures no longer lists the rejected B12', !sheetEl().querySelector('[data-fail-row="beam:0:B12"]'));
    closeSheets2();
    // Run analysis: the progress modal drained and the Failures
    // sheet opened, with the completion toast.
    check('stage2: Run analysis completed with a toast', edA.toasts.some(function (t) { return t.indexOf('Analysis complete') !== -1; }), edA.toasts.join(' | '));
    // Undo / Redo: Ctrl+Z undoes the Failures Accept (the B17
    // override leaves); Ctrl+Shift+Z redoes it (depth 500 back).
    // (The panel edit the old checks undid is removed, §3.20.)
    var edU = renderNav2('app/project/:id/editor', 'p-stage2-fail');
    closeSheets2();
    key2('z', { ctrlKey: true });
    // The undo can drop the whole designOverrides object, not
    // just the beam entry — read it defensively.
    var projU = A2S.store.getProject('p-stage2-fail');
    var afterUndo = projU && projU.analysis && projU.analysis.designOverrides && projU.analysis.designOverrides.beams && projU.analysis.designOverrides.beams['0:B17'];
    check('stage2: Ctrl+Z undoes the Failures Accept (B17 override leaves)', !afterUndo, afterUndo ? JSON.stringify(afterUndo) : 'gone');
    check('stage2: undo toasted', edU.toasts.some(function (t) { return t.indexOf('Undone') !== -1; }), edU.toasts.join(' | '));
    key2('Z', { ctrlKey: true, shiftKey: true });
    var projR = A2S.store.getProject('p-stage2-fail');
    var afterRedo = projR && projR.analysis && projR.analysis.designOverrides && projR.analysis.designOverrides.beams && projR.analysis.designOverrides.beams['0:B17'];
    check('stage2: Ctrl+Shift+Z redoes the Failures Accept (depth 500 back)', !!afterRedo && afterRedo.depthMm === 500, afterRedo ? JSON.stringify(afterRedo) : '?');
    // Checker: the drawer is removed (§3.17/§3.24, queued), so no
    // checker reviews were recorded in this pass — the role switch
    // itself is covered above.
    // Export: the whole-project IFC went out from the Export page
    // and the project is Exported.
    var anchors = bodyEl.children.filter(function (c) { return c.tagName === 'A' && c.download; });
    check('stage2: Export page downloaded the whole-project IFC', anchors.length >= 1 && anchors[anchors.length - 1].download.indexOf('-whole.ifc') !== -1, 'got ' + anchors.map(function (a) { return a.download; }).join(','));
    var exp2 = A2S.store.getProject('p-stage2-export');
    check('stage2: Export page audited the IFC export', exp2 && (exp2.audit || []).some(function (a) { return (a.text || '').indexOf('Exported IFC') !== -1; }));
    check('stage2: Export page marked the project Exported', exp2 && exp2.status === 'Exported');
    // Import: the Import plan tool is removed (§3.12/§3.24), so
    // no import navigation happens from this pass — the DXF import
    // itself is covered in Stage G (sample-walls fixture). The
    // import navs stay empty.
    check('stage2: no import navigation from the removed Import tool', !impNavs || impNavs.length === 0, impNavs ? impNavs.join(' | ') : 'none');
    // Restore the selection Stage D's deferred check expects (B12 on
    // the Stage F flagship) and the engineer role.
    var edD = renderNav2('app/project/:id/beams', 'p-stageF-flag');
    var allF = edD.root.querySelector('[data-filter="all"]');
    if (allF) allF.click();
    var b12 = edD.root.querySelector('[data-member="beam:0:B12"]');
    if (b12) b12.click();
    ['p-stage2-flag', 'p-stage2-fail', 'p-stage2-check', 'p-stage2-export', 'p-stage2-edit'].forEach(function (id) { A2S.store.deleteProject(id); });
  };
}

console.log('\n== Stage 1 (Stitch shell: tokens, top bar, ribbon, pipeline, rail) ==');
{
  function renderNav1(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  var styleText1 = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText1 += c.textContent || ''; });

  // Tokens: the exact Stitch palette + fonts live in the injected
  // workbench CSS (the harness never loads main.css / Google Fonts).
  ['#93000B', '#FFF8F5', '#FAF2EE', '#E4BEB9', '#00497F', '#15803D', '#BA1A1A', '#FFDAD6', '#DCFCE7', '#FEF3C7'].forEach(function (tok) {
    check('stage1: token ' + tok + ' is in the shell CSS', styleText1.indexOf(tok) !== -1);
  });
  ['Space Grotesk', 'Space Mono', 'Geist'].forEach(function (f) {
    check('stage1: font ' + f + ' is in the shell CSS', styleText1.indexOf(f) !== -1);
  });
  // No dark workbench chrome left: the ribbon, status bar and
  // primary buttons are the Stitch light values, and no rule still
  // paints the ribbon navy.
  check('stage1: ribbon is light (#FAF2EE), not navy', styleText1.indexOf('.a2s-ribbon{background:#FAF2EE') !== -1 && styleText1.indexOf('.a2s-ribbon{background:#0F172A') === -1);
  check('stage1: status bar is light (#FFFFFF), not navy', styleText1.indexOf('background:#FFFFFF;color:#5B403D;font-family:"Space Mono"') !== -1);
  check('stage1: primary buttons are vermilion #93000B', styleText1.indexOf('.a2s-btn-primary{background:#93000B') !== -1);
  // Stage 3 Item 2 — the shell still carries zero drop shadows:
  // the one outset shadow in the injected style is the member
  // pop-up card's elevation (the one floating surface allowed
  // one); the focus ring and inset rules are not drop shadows.
  check('stage1: zero drop shadows on the shell (only the member pop-up card carries one)', styleText1.indexOf('box-shadow:0 -4px 24px') === -1 && (styleText1.match(/box-shadow:0 4px 16px/g) || []).length === 1 && styleText1.indexOf('box-shadow:0 4px 16px') > styleText1.indexOf('.a2s-member-pop{position:absolute'));
  check('stage1: rail buttons are 32px (Stitch w-8 h-8)', styleText1.indexOf('.a2s-tool-btn{width:32px;height:32px') !== -1);
  check('stage1: top bar is one compact row on a phone (never wrapped)', styleText1.indexOf('@media(max-width:900px){.a2s-topbar{flex-wrap:nowrap') !== -1 && styleText1.indexOf('.a2s-topbar-nav{display:none}') !== -1);

  // The flagship fixture still exists here (Stage F's deferred
  // check deletes it only at the tally): the top bar, ribbon line,
  // pipeline strip, rail and panel head render on it.
  var ed1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  check('stage1: top bar renders (wordmark + architecture icon)', ed1.html.indexOf('a2s-topbar') !== -1 && ed1.html.indexOf('architecture') !== -1 && ed1.html.indexOf('Arch2Struct') !== -1);
  // Fix round W5 (defect 7) — the crumb uses the Stitch short
  // name ("2-Storey Apartment Block · BS 8110 · 27.1 m × 9.01 m"),
  // never the full name; the full name stays on the dashboard card.
  check('stage1: breadcrumb names the real project (Stitch short name) + BS 8110 + real extents', ed1.html.indexOf('2-Storey Apartment Block · BS 8110 · 27.1 m × 9.01 m') !== -1 && ed1.html.indexOf('BS 8110') !== -1 && /[0-9.]+ m × [0-9.]+ m/.test(ed1.html));
  check('stage1: top bar nav has Dashboard / CAD Editor / Analysis / Detailing', ['Dashboard', 'CAD Editor', 'Analysis', 'Detailing'].every(function (t) { return ed1.html.indexOf('>' + t + '<') !== -1; }));
  check('stage1: top bar has the role toggle + red Export button', ed1.root.querySelectorAll('[data-wb-role]').length === 2 && ed1.html.indexOf('file_export') !== -1 && ed1.html.indexOf('/export') !== -1);
  // Removal Worker A (1 Jan 2027, §3.11) — the ribbon materials
  // glance span is gone; the live settings line now lives in the
  // panel Conditions glance (checked below, after the rail
  // checks — it needs a selection-free summary render).
  check('stage1: ribbon has no materials glance span', ed1.html.indexOf('a2s-ribbon-materials') === -1);
  // Pipeline strip: all 10 steps, with the LIVE pass counts — the
  // strip's Beams count is the same figure the status bar shows on
  // the same render (one run, never a second number). The Details
  // sheet is removed (§3.24), so the counts are read off the bar.
  var statusSlice1 = ed1.html.slice(ed1.html.indexOf('data-wb-status'));
  var mBeams1 = /Beams (\d+\/\d+)/.exec(statusSlice1);
  check('stage1: pipeline strip renders all 10 steps', ed1.html.indexOf('a2s-pipeline') !== -1 && ['Loads', 'Beams', 'Columns', 'Slabs', 'Footings', 'Lateral', 'Stairs', 'Roof', 'Detailing', 'Report'].every(function (t) { return ed1.html.indexOf(t + ' — live') !== -1; }));
  check('stage1: pipeline Beams count is the live status-bar count', !!mBeams1 && ed1.html.indexOf('Beams — live · ' + mBeams1[1]) !== -1, 'bar ' + (mBeams1 && mBeams1[1]));
  var mCols1 = /Columns (\d+\/\d+)/.exec(statusSlice1);
  check('stage1: pipeline Columns count is the live status-bar count', !!mCols1 && ed1.html.indexOf('Columns — live · ' + mCols1[1]) !== -1, 'bar ' + (mCols1 && mCols1[1]));
  // Drawing-tool rail: the five §3.22 tools, as Material Symbols
  // ligatures; the buttons do real things. (Beams/Slabs/Measure/
  // More-tools/Storeys left the rail — they live in the ribbon
  // tabs and viewport tabs now.)
  ['near_me', 'crop_square', 'horizontal_rule', 'pan_tool', 'magnet'].forEach(function (ic) {
    check('stage1: rail has the ' + ic + ' tool', ed1.html.indexOf('>' + ic + '<') !== -1);
  });
  check('stage1: exactly one rail tool is pressed (the active tool)', ['select-tool', 'add-col', 'draw-wall', 'pan-tool', 'snap-tool'].filter(function (a) { var b = ed1.root.querySelector('[data-act="' + a + '"]'); return b && b.getAttribute('aria-pressed') === 'true'; }).length === 1);
  ed1.root.querySelector('[data-act="select-tool"]').click();
  check('stage1: rail Select becomes the pressed tool on click', ed1.root.querySelector('[data-act="select-tool"]').getAttribute('aria-pressed') === 'true');
  ed1.root.querySelector('[data-act="draw-wall"]').click();
  check('stage1: rail Draw Wall activates the wall tool', ed1.root.querySelector('[data-act="draw-wall"]').getAttribute('aria-pressed') === 'true');
  var snapBtn1 = ed1.root.querySelector('[data-act="snap-tool"]');
  var snapBefore1 = snapBtn1 ? snapBtn1.getAttribute('aria-pressed') : null;
  if (snapBtn1) snapBtn1.click();
  check('stage1: rail Snap toggles on click', snapBtn1 && snapBtn1.getAttribute('aria-pressed') !== snapBefore1, 'was ' + snapBefore1);
  // Removal Worker A (1 Jan 2027, §3.11) — the live settings line
  // (C30 · fy 460 · cover 25 mm, Mild, BS 8110 Table 3.3) lives
  // in the panel Conditions glance now: real engine data, never
  // Stitch copy. Read off a fresh flagship clone — the shared
  // p-stageF-flag render carries stale selection/snapshot state
  // from earlier stages, which would show a member panel instead
  // of the summary with the glance. The selection is global
  // (wbState.selection survives across projects), so Escape is
  // dispatched twice before the clone renders: the first Escape
  // only resets the draw tool the rail checks left on Draw Wall,
  // the second clears the selection itself.
  (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn({ key: 'Escape', target: ed1.root }); });
  (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn({ key: 'Escape', target: ed1.root }); });
  var gl = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  gl.id = 'p-stage1-glance'; delete gl.builtin;
  var glSt = A2S.analysis.defaultSettings(gl.storeys.length);
  glSt.floorUses = gl.storeys.map(function () { return 'dwelling'; });
  glSt.stairUse = 'shared-stair'; glSt.roof = { deadBuildUp: 4.6, access: false };
  gl.analysis = { settings: glSt };
  A2S.store.saveProject(gl);
  var ed1g = renderNav1('app/project/:id/editor', 'p-stage1-glance');
  // DD5 (2 Jan 2027) — the glance line is gone; the real settings
  // line lives on the Loads & Materials page and the panel
  // Conditions card links to it (the values are read from the
  // project, never hardcoded Stitch copy).
  check('stage1: panel Conditions card links to Loads & Materials', ed1g.html.indexOf('Materials, loads and floor uses') !== -1);
  var ed1l = renderNav1('app/project/:id/loads', 'p-stage1-glance');
  check('stage1: Loads page carries the real settings line (C30, cover 25 mm, BS 8110 Table 3.3)', ed1l.html.indexOf('C30') !== -1 && ed1l.html.indexOf('BS 8110 Table 3.3') !== -1 && ed1l.html.indexOf('25 mm') !== -1);
  A2S.store.deleteProject('p-stage1-glance');
  // Panel head + no sign-in anywhere in the shell.
  check('stage1: properties panel head reads PROPERTIES · CONDITIONS', ed1.html.indexOf('Properties · Conditions') !== -1);
  check('stage1: no sign-in in the workbench shell', ed1.html.indexOf('Sign in') === -1 && ed1.html.indexOf('password') === -1);
  // The shell is the same on every workbench page: Analysis,
  // Detailing, Report, Export, Issue. (Removal Worker B, 1 Jan 2027,
  // §3.30 — the Audit page is gone, merged into Issue History.)
  ['loads', 'beams', 'detailing', 'report', 'export', 'issue'].forEach(function (r) {
    var rr = renderNav1('app/project/:id/' + r, 'p-stageF-flag');
    check('stage1: shell (top bar + pipeline + panel head) on ' + r, rr.html.indexOf('a2s-topbar') !== -1 && rr.html.indexOf('a2s-pipeline') !== -1 && rr.html.indexOf('Properties · Conditions') !== -1);
  });
  // Every sample renders the Stitch shell at the editor.
  A2S.data.EXAMPLES.forEach(function (sample, i) {
    if (i === 0) return;
    const c = JSON.parse(JSON.stringify(sample));
    c.id = 'p-stage1-' + i; delete c.builtin;
    const n = c.storeys.length;
    const st = A2S.analysis.defaultSettings(n);
    st.floorUses = c.storeys.map(function () { return 'dwelling'; });
    st.stairUse = 'shared-stair';
    st.roof = { deadBuildUp: 4.6, access: false };
    c.analysis = { settings: st };
    A2S.store.saveProject(c);
    const se = renderNav1('app/project/:id/editor', c.id);
    check('stage1: sample ' + sample.name + ' renders the Stitch shell', se.html.indexOf('a2s-topbar') !== -1 && se.html.indexOf('a2s-pipeline') !== -1 && se.html.indexOf('a2s-tool-rail') !== -1 && se.html.indexOf('/ ' + sample.name + ' · BS 8110') !== -1);
    A2S.store.deleteProject(c.id);
  });
  // Dashboard (no workbench shell there) still reaches Settings
  // now the sidebar is gone — via the mobile bottom nav, whose
  // Settings stage opens the project settings (conditions modal)
  // at #/app/project-settings (1 Jan 2027 §3.6: the desktop header
  // Settings link is removed as the 3rd copy). The global
  // #/app/settings page (profile + saved defaults) is URL-only
  // now — recorded as a gap in the build log.
  var dash1 = renderNav1('app', 'x');
  check('stage1: dashboard reaches Settings without the sidebar', dash1.html.indexOf('#/app/project-settings') !== -1);
  var wiz1 = renderNav1('app/new', 'x');
  // Worker 8, 1 Jan 2027 (all-pages retouch, D2): the wizard h1 is
  // now Stitch's "New Structural Project" (the old "New project"
  // text is gone with the old h1).
  check('stage1: new-project wizard renders', wiz1.html.length > 1000 && wiz1.html.indexOf('New Structural Project') !== -1);
}


console.log('\n== Stage 3 (worksheet visible on first load: collapsed chrome, compact density, icons, plan fit + Zoom) ==');
{
  function renderNav3(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function key3(key, opts) {
    var ev = { key: key, target: bodyEl };
    if (opts) { if (opts.ctrlKey) ev.ctrlKey = true; if (opts.shiftKey) ev.shiftKey = true; if (opts.target) ev.target = opts.target; }
    (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn(ev); });
  }
  function runCommand3(root, text) {
    const input = root.querySelector('[data-wb-cmd-input]');
    input.value = text;
    (input._listeners.keydown || []).forEach(function (fn) { fn({ key: 'Enter', target: input, preventDefault: function () {} }); });
  }
  function closeSheets3() { for (var i = 0; i < 5 && openSheets().length; i++) closeTopSheet(); }
  function planHTML3(root) { var s = root.querySelector('[data-plan]'); return s ? s.innerHTML : ''; }
  function toolsHTML3(root) { var t = root.querySelector('[data-wb-tools]'); return t ? (t.innerHTML || '') : ''; }
  function elText3(root, sel) { var el = root.querySelector(sel); return el ? (el.textContent || '') : ''; }
  // The stub leaves a parsed element's innerHTML empty, so count
  // the icon spans in the live tree instead of reading innerHTML.
  function descIcons3(el) { return el ? el.querySelectorAll('.material-symbols-outlined').length : 0; }
  function allIcons3(root, sel) {
    var els = root.querySelectorAll(sel);
    for (var i = 0; i < els.length; i++) if (descIcons3(els[i]) < 1) return false;
    return els.length > 0;
  }
  function fabStyle3(html) {
    if (html.indexOf('data-wb-panel-open style="display:none"') !== -1) return 'none';
    if (html.indexOf('data-wb-panel-open style="display:inline-flex"') !== -1) return 'inline-flex';
    return '?';
  }
  function firstLoad3(route, id) { key3('Escape'); return renderNav3(route, id); }

  var styleText3 = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText3 += c.textContent || ''; });

  // --- CSS: collapsed-by-default + compact density + no floating buttons.
  check('stage3: ribbon collapsed hides the tool groups', styleText3.indexOf('.a2s-ribbon-collapsed .a2s-ribbon-tools{display:none') !== -1);
  // The pipeline strip is ALWAYS visible now (parent KEEP override
  // — it is a Stitch element, not a ribbon detail): collapsed
  // ribbon = tabs row + pipeline row, both one line.
  check('stage3: ribbon collapsed does NOT hide the pipeline strip', styleText3.indexOf('.a2s-ribbon-collapsed .a2s-pipeline{display:none') === -1);
  // Removal Worker A (1 Jan 2027, §3.11) — the ribbon materials
  // line is gone entirely, so there is nothing for the collapse
  // to hide; the pipeline strip is still never hidden.
  check('stage3: ribbon collapsed does NOT hide the pipeline strip', styleText3.indexOf('.a2s-ribbon-collapsed .a2s-pipeline{display:none') === -1);
  check('stage3: ribbon materials line is gone (no .a2s-ribbon-materials rule)', styleText3.indexOf('.a2s-ribbon-materials{') === -1);
  // The Tools/Details toggle buttons are removed (§3.11) — the
  // ribbon opens by tapping a category tab, nothing else.
  check('stage3: no ribbon toggle button (Tools/Details removed)', styleText3.indexOf('.a2s-ribbon-toggle{') === -1);
  check('stage3: ribbon tabs are 32px', styleText3.indexOf('.a2s-ribbon-tab{flex:0 0 auto;min-height:32px') !== -1);
  check('stage3: ribbon tools are 32px', styleText3.indexOf('.a2s-ribbon-tool{display:inline-flex;align-items:center;gap:6px;min-height:32px') !== -1);
  check('stage3: tool-rail buttons are 32px in a 48px rail (32px button + 8px padding each side)', styleText3.indexOf('.a2s-tool-btn{width:32px;height:32px') !== -1 && styleText3.indexOf('.a2s-tool-rail{display:flex;flex-direction:column;gap:4px;padding:8px') !== -1);
  check('stage3: top bar is 48px', styleText3.indexOf('.a2s-topbar{display:flex;align-items:center;gap:16px;min-height:48px') !== -1);
  // Fix round W5 (defect 7) — the status bar wraps (see the
  // stageF pin above); the one-line bar truncated its verdict.
  check('stage3: status bar wraps (flex-wrap — fix round W5, defect 7)', styleText3.indexOf('.a2s-wb-status{flex:none;display:flex;flex-wrap:wrap') !== -1);
  check('stage3: command input is 32px', styleText3.indexOf('.a2s-wb-cmd-row input{flex:1;min-width:0;min-height:32px') !== -1);
  check('stage3: right panel is hidden by default', styleText3.indexOf('.a2s-wb-panel{display:none') !== -1 && styleText3.indexOf('.a2s-wb-panel.a2s-wb-panel-open{display:block') !== -1);
  check('stage3: no floating tree/properties buttons (they live in the top bar)', styleText3.indexOf('position:fixed;left:12px;bottom:120px') === -1 && styleText3.indexOf('position:fixed;right:12px;bottom:120px') === -1);
  check('stage3: worksheet top row tabs are 32px', styleText3.indexOf('.a2s-ws-top .a2s-vp-tab{min-height:32px') !== -1);
  // The worksheet top row is ALWAYS visible now (§3.18 — its
  // collapse chevron is removed); there is no hidden state.
  check('stage3: worksheet top row has no collapse (always visible)', styleText3.indexOf('.a2s-ws-top-hidden .a2s-ws-top{display:none') === -1);
  check('stage3: phone top bar is one row (no wrap)', styleText3.indexOf('@media(max-width:900px){.a2s-topbar{flex-wrap:nowrap') !== -1);

  // --- First load (flagship, desktop): the worksheet is dominant.
  var ed3 = firstLoad3('app/project/:id/editor', 'p-stageF-flag');
  var rib3 = ed3.root.querySelector('.a2s-ribbon');
  check('stage3: first load — ribbon is collapsed to the category tabs', !!rib3 && rib3.className.indexOf('a2s-ribbon-collapsed') !== -1);
  check('stage3: first load — no ribbon toggle button (Tools/Details removed)', !ed3.root.querySelector('[data-wb-ribbon-toggle]'));
  var pan3 = ed3.root.querySelector('.a2s-wb-panel');
  check('stage3: first load — right panel is closed (hidden until a member is selected)', !!pan3 && pan3.className.indexOf('a2s-wb-panel-open') === -1);
  var fab3 = ed3.root.querySelector('[data-wb-panel-open]');
  check('stage3: first load — Properties button is in the top bar and visible', !!fab3 && fabStyle3(ed3.html) === 'inline-flex');
  check('stage3: first load — no project title / Exported badge on the Editor', ed3.html.indexOf('<h1>') === -1 && ed3.html.indexOf('Exported') === -1);
  check('stage3: first load — no mode banner; Keys is hint text, not a button', ed3.html.indexOf('data-wb-mode-banner') === -1 && ed3.html.indexOf('Keys: V select') !== -1 && ed3.html.indexOf('data-wb-act="shortcuts"') === -1);
  check('stage3: first load — tree drawer is closed', ed3.root.querySelector('[data-wb-tree]').className.indexOf('a2s-wb-tree-sheet-open') === -1);
  check('stage3: first load — tree pill and Properties live in the top bar (before the ribbon)', ed3.html.indexOf('a2s-topbar') !== -1 && ed3.html.indexOf('data-wb-tree-pill') > ed3.html.indexOf('a2s-topbar') && ed3.html.indexOf('data-wb-tree-pill') < ed3.html.indexOf('a2s-ribbon') && ed3.html.indexOf('data-wb-panel-open') > ed3.html.indexOf('a2s-topbar') && ed3.html.indexOf('data-wb-panel-open') < ed3.html.indexOf('a2s-ribbon'));
  var wsTop3 = ed3.root.querySelectorAll('.a2s-ws-top');
  check('stage3: first load — one compact row atop the worksheet (view tabs + storeys)', wsTop3.length === 1 && ed3.html.indexOf('a2s-vp-tab') !== -1 && ed3.html.indexOf('data-floor=') !== -1);
  var plan3 = planHTML3(ed3.root);
  check('stage3: first load — the plan DRAWS (columns + loads in the SVG)', plan3.indexOf('pv-col') !== -1 && plan3.indexOf('kN/m²') !== -1 && plan3.length > 10000, 'len ' + plan3.length);
  check('stage3: first load — Zoom shows a real value, never a blank (corner control)', /^\d+%$/.test(elText3(ed3.root, '[data-plan-zoom]')), elText3(ed3.root, '[data-plan-zoom]'));
  check('stage3: first load — X/Y show real values, never blanks (corner control)', /^X -?\d+ · Y -?\d+ mm$/.test(elText3(ed3.root, '[data-plan-cursor]')), elText3(ed3.root, '[data-plan-cursor]'));

  // --- Ribbon: click to open, click again to collapse; tools still work.
  ed3.root.querySelector('[data-wb-tab="Model"]').click();
  check('stage3: clicking the current category opens the ribbon', ed3.root.querySelector('.a2s-ribbon').className.indexOf('a2s-ribbon-collapsed') === -1);
  check('stage3: open ribbon shows the Model tools', ed3.root.querySelectorAll('.a2s-ribbon-tool').length >= 5 && !!ed3.root.querySelector('[href="#/app/project/p-stageF-flag/columns"]'));
  ed3.root.querySelector('[data-wb-tab="Model"]').click();
  check('stage3: clicking the open category collapses the ribbon again', ed3.root.querySelector('.a2s-ribbon').className.indexOf('a2s-ribbon-collapsed') !== -1);
  ed3.root.querySelector('[data-wb-tab="Design"]').click();
  check('stage3: switching category opens the ribbon with that category tools', ed3.root.querySelector('.a2s-ribbon').className.indexOf('a2s-ribbon-collapsed') === -1 && toolsHTML3(ed3.root).indexOf('Run analysis') !== -1);
  // Design conditions opens from the panel now (§3.15 — the
  // Design-tab entry is removed; the panel entry is the keeper).
  // The panel body is the route summary on a fresh render (the
  // Conditions card lives there); a FAB refresh fills it with the
  // plain summary instead, so use a fresh render here.
  // Removal Worker A (1 Jan 2027, §5.1) — the picker opens from
  // the top-bar Conditions button now (the panel entry is gone).
  key3('Escape');
  var edC3x = renderNav3('app/project/:id/editor', 'p-stageF-flag');
  var condBtn3 = edC3x.root.querySelector('[data-wb-act="design-conditions"]');
  var sheetsBefore3 = openSheets().length;
  if (condBtn3) condBtn3.click();
  check('stage3: Design conditions opens from the top bar', !!condBtn3 && openSheets().length === sheetsBefore3 + 1 && sheetHTML().indexOf('Design conditions') !== -1);
  closeTopSheet(); // close only this one — the lingering Failures sheet belongs to the Stage 2 deferred check
  // The ribbon toggle button is removed (§3.11) — the category
  // tab itself is the toggle now.
  ed3.root.querySelector('[data-wb-tab="Design"]').click();
  check('stage3: clicking the open category collapses the ribbon', ed3.root.querySelector('.a2s-ribbon').className.indexOf('a2s-ribbon-collapsed') !== -1);
  ed3.root.querySelector('[data-wb-tab="Design"]').click();
  check('stage3: clicking the collapsed category reopens the ribbon', ed3.root.querySelector('.a2s-ribbon').className.indexOf('a2s-ribbon-collapsed') === -1);

  // --- Icons: no text-only tool button remains.
  check('stage3: every ribbon tool has a Material Symbol icon', allIcons3(ed3.root, '.a2s-ribbon-tool'));
  // Every rail button has an icon; the single-key tools carry
  // their shortcut in the tooltip. Snap has no shortcut key, so
  // it carries a name-only tooltip. (More tools, Storeys and
  // Collapse rail left the rail — §3.22.)
  check('stage3: every rail button has an icon + a tooltip (shortcut where one exists)', (function () {
    var els = ed3.root.querySelectorAll('.a2s-tool-btn');
    var noShortcut = ['Snap on/off'];
    for (var i = 0; i < els.length; i++) {
      if (descIcons3(els[i]) < 1) return false;
      var t = els[i].getAttribute('title') || '';
      if (!t) return false;
      if (noShortcut.indexOf(t) === -1 && t.indexOf('(') === -1) return false;
    }
    return els.length > 0;
  })());
  check('stage3: every view tab has a small icon', allIcons3(ed3.root, '.a2s-vp-tab'));
  check('stage3: every open-drawing tab has a small icon', allIcons3(ed3.root, '.a2s-ws-tab'));
  check('stage3: the tree has an icon per node type', ed3.html.indexOf('crop_square') !== -1 && ed3.html.indexOf('horizontal_rule') !== -1 && ed3.html.indexOf('grid_on') !== -1 && ed3.html.indexOf('layers') !== -1 && ed3.html.indexOf('weight') !== -1);
  check('stage3: Run button has the play icon', descIcons3(ed3.root.querySelector('[data-wb-cmd-run]')) >= 1 && (function () { var i = ed3.html.indexOf('data-wb-cmd-run'); return ed3.html.slice(i, ed3.html.indexOf('</button>', i)).indexOf('play_arrow') !== -1; })());
  check('stage3: no Keys button in the status bar (Keys is hint text)', !ed3.root.querySelector('[data-wb-act="shortcuts"]') && ed3.html.indexOf('Keys: V select') !== -1);

  // --- Panel: a selection opens the small pop-up, NOT the panel
  // (Stage 3 Item 2); Close hides it, the FAB reopens it. A
  // command-line selection has no click point, so it selects the
  // member without the pop-up — the panel stays closed and the
  // FAB stays visible until the user opens the panel.
  runCommand3(ed3.root, 'B17');
  var edS3 = renderNav3('app/project/:id/editor', 'p-stageF-flag');
  check('stage3: selecting a member does not auto-open the panel (FAB stays visible)', edS3.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') === -1 && fabStyle3(edS3.html) === 'inline-flex');
  edS3.root.querySelector('[data-wb-panel-open]').click();
  var edS3o = renderNav3('app/project/:id/editor', 'p-stageF-flag');
  check('stage3: the Properties button opens the panel and hides the FAB', edS3o.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') !== -1 && fabStyle3(edS3o.html) === 'none');
  edS3o.root.querySelector('[data-wb-panel-close]').click();
  var edS3b = renderNav3('app/project/:id/editor', 'p-stageF-flag');
  check('stage3: Close hides the panel and shows the FAB (close sticks)', edS3b.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') === -1 && fabStyle3(edS3b.html) === 'inline-flex');
  edS3b.root.querySelector('[data-wb-panel-open]').click();
  check('stage3: the Properties button reopens the panel', edS3b.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') !== -1);
  key3('Escape'); // clear the selection for the checks that follow

  // --- The chrome collapse controls are removed (§3.10/§3.21):
  // top bar, command line and status bar are always visible —
  // there is nothing to hide and no expand strip to bring back.
  var edC3 = renderNav3('app/project/:id/editor', 'p-stageF-flag');
  check('stage3: no top-bar collapse button or expand strip', !edC3.root.querySelector('[data-wb-topbar-collapse]') && !edC3.root.querySelector('[data-wb-topbar-expand]'));
  check('stage3: no command-line collapse button or expand button', !edC3.root.querySelector('[data-wb-cmd-collapse]') && !edC3.root.querySelector('[data-wb-cmd-expand]'));
  check('stage3: no status-bar collapse button or expand strip', !edC3.root.querySelector('[data-wb-status-collapse]') && !edC3.root.querySelector('[data-wb-status-expand]'));
  check('stage3: top bar, command line and status bar are all present', !!edC3.root.querySelector('.a2s-topbar') && !!edC3.root.querySelector('.a2s-wb-cmd') && !!edC3.root.querySelector('.a2s-wb-status'));
  // The worksheet top row has no collapse either (§3.18) — its
  // chevron and expand chip are removed; the row is always there.
  check('stage3: no worksheet top-row collapse button or expand chip', !edC3.root.querySelector('[data-ws-top-collapse]') && !edC3.root.querySelector('[data-ws-top-expand]'));
  check('stage3: worksheet top row is present', !!edC3.root.querySelector('.a2s-ws-top'));

  // --- Frame route: no title, no help paragraph, 3D worksheet present.
  var fr3 = firstLoad3('app/project/:id/frame', 'p-stageF-flag');
  check('stage3: frame route has no title or help paragraph above the worksheet', fr3.html.indexOf('<h1>') === -1 && fr3.html.indexOf('Drag the frame to rotate it') === -1 && !!fr3.root.querySelector('[data-frame]'));

  // --- Every sample, desktop and 390px: worksheet visible on first load.
  A2S.data.EXAMPLES.forEach(function (sample, i) {
    if (i === 0) return;
    const c = JSON.parse(JSON.stringify(sample));
    c.id = 'p-stage3-' + i; delete c.builtin;
    const n = c.storeys.length;
    const st = A2S.analysis.defaultSettings(n);
    st.floorUses = c.storeys.map(function () { return 'dwelling'; });
    st.stairUse = 'shared-stair';
    st.roof = { deadBuildUp: 4.6, access: false };
    c.analysis = { settings: st };
    A2S.store.saveProject(c);
    var se = firstLoad3('app/project/:id/editor', c.id);
    check('stage3: sample ' + sample.name + ' first load — ribbon collapsed, panel closed, no title, plan draws, Zoom real',
      se.root.querySelector('.a2s-ribbon').className.indexOf('a2s-ribbon-collapsed') !== -1 &&
      se.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') === -1 &&
      se.html.indexOf('<h1>') === -1 &&
      planHTML3(se.root).indexOf('pv-col') !== -1 &&
      /^\d+%$/.test(elText3(se.root, '[data-plan-zoom]')));
    globalThis.innerWidth = 390;
    var seP = firstLoad3('app/project/:id/editor', c.id);
    check('stage3: sample ' + sample.name + ' at 390px — same first-load rule (plan visible, chrome collapsed, tree closed)',
      seP.root.querySelector('.a2s-ribbon').className.indexOf('a2s-ribbon-collapsed') !== -1 &&
      seP.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') === -1 &&
      seP.html.indexOf('<h1>') === -1 &&
      planHTML3(seP.root).indexOf('pv-col') !== -1 &&
      /^\d+%$/.test(elText3(seP.root, '[data-plan-zoom]')) &&
      seP.root.querySelector('[data-wb-tree]').className.indexOf('a2s-wb-tree-sheet-open') === -1);
    delete globalThis.innerWidth;
    A2S.store.deleteProject(c.id);
  });

  // --- Cleanup: leave the suite's shared state as it was (no
  // selection, panel un-collapsed, ribbon collapsed). Do NOT touch
  // the sheets — the lingering Failures sheet belongs to the
  // Stage 2 deferred check, which runs after this block.
  key3('Escape');
  var edEnd = renderNav3('app/project/:id/editor', 'p-stageF-flag');
  var fabEnd = edEnd.root.querySelector('[data-wb-panel-open]');
  if (fabEnd) fabEnd.click(); // showPanel clears panelCollapsed
  var ribEnd = edEnd.root.querySelector('.a2s-ribbon');
  if (ribEnd && ribEnd.className.indexOf('a2s-ribbon-collapsed') === -1) edEnd.root.querySelector('[data-wb-ribbon-toggle]').click();
  key3('Escape');
}


console.log('\n== Stage 3b (mobile workspace: bottom nav, back-link top bar, phone sheets/tabs/tree/cmd) ==');
{
  function renderNav3b(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function key3b(key, opts) {
    var ev = { key: key, target: bodyEl };
    if (opts) { if (opts.ctrlKey) ev.ctrlKey = true; if (opts.shiftKey) ev.shiftKey = true; if (opts.target) ev.target = opts.target; }
    (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn(ev); });
  }
  function runCommand3b(root, text) {
    const input = root.querySelector('[data-wb-cmd-input]');
    input.value = text;
    (input._listeners.keydown || []).forEach(function (fn) { fn({ key: 'Enter', target: input, preventDefault: function () {} }); });
  }
  function fireEvent3b(el, type, ev) {
    ev = ev || {};
    ev.currentTarget = el; ev.target = ev.target || el;
    if (!ev.preventDefault) ev.preventDefault = function () { ev._prevented = true; };
    (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
    return ev;
  }
  function elText3b(root, sel) { var el = root.querySelector(sel); return el ? (el.textContent || '') : ''; }
  function descIcons3b(el) { return el ? el.querySelectorAll('.material-symbols-outlined').length : 0; }
  function firstLoad3b(route, id) { key3b('Escape'); return renderNav3b(route, id); }
  function mnav3b(root, stage) { return root.querySelector('[data-wb-mnav="' + stage + '"]'); }

  var styleText3b = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText3b += c.textContent || ''; });

  // --- CSS: nav hidden on desktop, 56px five-stage grid on the phone.
  check('stage3b: bottom nav is hidden on desktop', styleText3b.indexOf('.a2s-wb-mnav{display:none') !== -1);
  // Worker 6 (fix round 3, M6, 2 Jan 2027) — the pinned string
  // repeat(5,1fr) IS the defect (1fr = minmax(auto,1fr): the track
  // floor is the content min-content, so a failed icon font blows
  // the tracks out and the nav overflows at 360px). Now asserts
  // repeat(5,minmax(0,1fr)); 56px height unchanged, not weakened.
  check('stage3b: bottom nav is a 56px five-column grid on the phone', styleText3b.indexOf('.a2s-wb-mnav{flex:none;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));height:56px') !== -1);
  check('stage3b: nav items are 56px touch targets', styleText3b.indexOf('.a2s-wb-mnav-item{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:56px') !== -1);
  check('stage3b: the active stage is red + bold', styleText3b.indexOf('.a2s-wb-mnav-item[aria-current="page"]{color:#93000B') !== -1);
  check('stage3b: back link is hidden on desktop', styleText3b.indexOf('.a2s-topbar-back{display:none') !== -1);
  check('stage3b: back link is a flex-1 truncated row on the phone', styleText3b.indexOf('.a2s-topbar-back{display:inline-flex;flex:1;min-width:0') !== -1);
  check('stage3b: compact role control is hidden on desktop', styleText3b.indexOf('.a2s-role-toggle-m{display:none') !== -1);
  check('stage3b: compact role control shows on the phone', styleText3b.indexOf('.a2s-role-toggle-m{display:inline-flex') !== -1);
  check('stage3b: phone hides the desktop logo and role toggle (no header-collapse button exists)', styleText3b.indexOf('.a2s-topbar .a2s-logo{display:none') !== -1 && styleText3b.indexOf('.a2s-topbar .a2s-role-toggle{display:none') !== -1 && styleText3b.indexOf('[data-wb-topbar-collapse]') === -1);
  check('stage3b: phone panel is a fixed bottom sheet', styleText3b.indexOf('.a2s-wb-panel{display:none;position:fixed;left:0;right:0;bottom:0') !== -1);
  check('stage3b: phone sheets are compact bottom sheets (42vh max, finding 7 / Item 4)', styleText3b.indexOf('@media(max-width:899px){.a2s-sheet{max-height:42vh}}') !== -1 && styleText3b.indexOf('.a2s-wb-panel.a2s-wb-panel-tall{max-height:42vh}') !== -1 && styleText3b.indexOf('max-height:88vh}}') === -1);
  check('stage3b: desktop sheet keeps its 88vh centred size', styleText3b.indexOf('.a2s-sheet{background:#FFFFFF;border:1px solid #E4BEB9;border-radius:6px 6px 0 0;padding:20px;width:100%;max-width:560px;max-height:88vh;overflow:auto}') !== -1);
  check('stage3b: drawing tabs scroll horizontally', styleText3b.indexOf('.a2s-ws-tabs{flex:none;display:flex;gap:4px;overflow-x:auto') !== -1);
  check('stage3b: 3D nav widget is small on the phone, not hidden (the print rule hides it for print only)', styleText3b.indexOf('.a2s-navcube{display:none}') === -1 && styleText3b.indexOf('.a2s-navcube-scene{width:48px;height:48px') !== -1);
  check('stage3b: worksheet is the fixed 100dvh flex column', styleText3b.indexOf('.a2s-wb{display:flex;flex-direction:column;height:100vh;height:100dvh') !== -1 && styleText3b.indexOf('.a2s-wb-body{flex:1;') !== -1);

  // --- Bottom nav on every project route (desktop render).
  var ed3b = firstLoad3b('app/project/:id/editor', 'p-stageF-flag');
  var navItems3b = ed3b.root.querySelectorAll('.a2s-wb-mnav-item');
  check('stage3b: bottom nav has five stages', navItems3b.length === 5, 'got ' + navItems3b.length);
  check('stage3b: nav labels are Projects / Editor / Checks / Detail / Settings', ed3b.html.indexOf('>Projects<') !== -1 && ed3b.html.indexOf('>Editor<') !== -1 && ed3b.html.indexOf('>Checks<') !== -1 && ed3b.html.indexOf('>Detail<') !== -1 && ed3b.html.indexOf('>Settings<') !== -1);
  check('stage3b: every nav item has a Material Symbol icon', (function () { for (var i = 0; i < navItems3b.length; i++) if (descIcons3b(navItems3b[i]) < 1) return false; return navItems3b.length === 5; })());
  check('stage3b: Editor is the active stage on the editor route', (mnav3b(ed3b.root, 'editor') || { getAttribute: function () { return ''; } }).getAttribute('aria-current') === 'page');
  check('stage3b: nav hrefs point at the stages (Checks goes to the beams schedule)', (mnav3b(ed3b.root, 'projects') || { getAttribute: function () { return ''; } }).getAttribute('href') === '#/app' && (mnav3b(ed3b.root, 'checks') || { getAttribute: function () { return ''; } }).getAttribute('href') === '#/app/project/p-stageF-flag/beams');
  var rep3b = firstLoad3b('app/project/:id/report', 'p-stageF-flag');
  check('stage3b: report routes swap Detail for Report (fourth stage)', !!mnav3b(rep3b.root, 'report') && !mnav3b(rep3b.root, 'detail') && (mnav3b(rep3b.root, 'report') || { getAttribute: function () { return ''; } }).getAttribute('aria-current') === 'page');
  var bm3b = firstLoad3b('app/project/:id/beams', 'p-stageF-flag');
  check('stage3b: Checks is the active stage on the beams route', (mnav3b(bm3b.root, 'checks') || { getAttribute: function () { return ''; } }).getAttribute('aria-current') === 'page');
  var dash3b = renderNav3b('app', 'x');
  check('stage3b: the dashboard now carries the mobile bottom nav (Item 4, finding 7)', dash3b.html.indexOf('a2s-mnav') !== -1 && dash3b.root.querySelectorAll('.a2s-mnav-item').length === 5 && (dash3b.root.querySelector('[data-wb-mnav="projects"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-current') === 'page');
  // --- Back link + compact role control (desktop render).
  // Fix round W5 (defect 7) — the phone back link shows the
  // Stitch mobile name "2-Storey Block", not the longer short name.
  check('stage3b: back link shows the Stitch mobile project name (no invented label)', ed3b.html.indexOf('data-wb-back') !== -1 && ed3b.html.indexOf('2-Storey Block</span>') !== -1 && ed3b.html.indexOf('Ground-Floor Parking</span>') === -1);
  check('stage3b: back link has the arrow icon and points at Projects', descIcons3b(mnav3b(ed3b.root, 'editor') ? ed3b.root.querySelector('[data-wb-back]') : null) >= 1 && (ed3b.root.querySelector('[data-wb-back]') || { getAttribute: function () { return ''; } }).getAttribute('href') === '#/app');
  check('stage3b: compact role control has Eng + Chk', !!ed3b.root.querySelector('[data-wb-role-m="engineer"]') && !!ed3b.root.querySelector('[data-wb-role-m="checker"]'));
  check('stage3b: the desktop role toggle still counts exactly 2', ed3b.root.querySelectorAll('[data-wb-role]').length === 2);

  // --- 390px: stage switches keep the selection and the storey.
  globalThis.innerWidth = 390;
  var edP3b = firstLoad3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: bottom nav renders at 390px', edP3b.root.querySelectorAll('.a2s-wb-mnav-item').length === 5);
  runCommand3b(edP3b.root, 'B17');
  var edSel3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: B17 is selected on the editor (panel content on B17, panel stays closed)', edSel3b.html.indexOf('Beam B17') !== -1 && edSel3b.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') === -1);
  mnav3b(edSel3b.root, 'checks').click();
  check('stage3b: tapping Checks switches the stage to the beams schedule', edSel3b.navs.some(function (r) { return r.indexOf('/beams') !== -1; }), edSel3b.navs.join(' | '));
  var bmP3b = renderNav3b('app/project/:id/beams', 'p-stageF-flag');
  mnav3b(bmP3b.root, 'editor').click();
  check('stage3b: tapping Editor switches back to the editor', bmP3b.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), bmP3b.navs.join(' | '));
  var edBack3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: the selection survives the round trip (panel content still on B17)', edBack3b.html.indexOf('Beam B17') !== -1 && edBack3b.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') === -1);
  key3b('Escape');
  // Settings opens the modal in place — no stage switch.
  var edSet3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  var sheetsBeforeSet = openSheets().length;
  mnav3b(edSet3b.root, 'settings').click();
  check('stage3b: tapping Settings opens the Settings modal in place (no navigation)', edSet3b.navs.length === 0 && openSheets().length === sheetsBeforeSet + 1 && sheetHTML().indexOf('Design conditions') !== -1);
  closeTopSheet();
  // Projects leaves the workspace.
  mnav3b(edSet3b.root, 'projects').click();
  check('stage3b: tapping Projects goes to the dashboard', edSet3b.navs.some(function (r) { return r === '#/app'; }), edSet3b.navs.join(' | '));
  // A nav tap closes the tree drawer.
  var edDrawer3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  edDrawer3b.root.querySelector('[data-wb-tree-pill]').click();
  check('stage3b: tree pill opens the drawer at 390px', edDrawer3b.root.querySelector('[data-wb-tree]').className.indexOf('a2s-wb-tree-sheet-open') !== -1);
  mnav3b(edDrawer3b.root, 'editor').click();
  check('stage3b: a nav tap closes the tree drawer', edDrawer3b.root.querySelector('[data-wb-tree]').className.indexOf('a2s-wb-tree-sheet-open') === -1);
  // Compact role control switches the role and syncs the desktop toggle.
  var edRole3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  edRole3b.root.querySelector('[data-wb-role-m="checker"]').click();
  check('stage3b: Eng/Chk switches the role and syncs both controls', edRole3b.navs.some(function (r) { return r.indexOf('/editor') !== -1; }) && (edRole3b.root.querySelector('[data-wb-role-m="checker"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-pressed') === 'true' && (edRole3b.root.querySelector('[data-wb-role="checker"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-pressed') === 'true');
  edRole3b.root.querySelector('[data-wb-role-m="engineer"]').click();

  // --- 390px: panel as a bottom sheet over the plan. A selection
  // does not auto-open it (Stage 3 Item 2) — the Properties FAB
  // opens it, as a bottom sheet, with the plan behind it.
  var edPan3b = firstLoad3b('app/project/:id/editor', 'p-stageF-flag');
  runCommand3b(edPan3b.root, 'B17');
  var edPan2 = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: selecting a member does not auto-open the panel at 390px', edPan2.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') === -1);
  edPan2.root.querySelector('[data-wb-panel-open]').click();
  var edPan2b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: panel opens as a bottom sheet over the plan (open class + drag handle)', edPan2b.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') !== -1 && !!edPan2b.root.querySelector('[data-wb-panel-drag]'));
  check('stage3b: the plan stays in the DOM behind the open sheet', !!edPan2b.root.querySelector('[data-plan]'));
  edPan2b.root.querySelector('[data-wb-panel-close]').click();
  var edPan3 = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: Close hides the bottom sheet and the plan is still there', edPan3.root.querySelector('.a2s-wb-panel').className.indexOf('a2s-wb-panel-open') === -1 && !!edPan3.root.querySelector('[data-plan]'));
  key3b('Escape');

  // --- 390px: modals as bottom sheets (scrim + Esc close, never two).
  var edMod3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  var sheetsBeforeMod = openSheets().length;
  mnav3b(edMod3b.root, 'settings').click();
  check('stage3b: Settings opens as a bottom sheet (dialog, aria-modal)', openSheets().length === sheetsBeforeMod + 1 && sheetEl().getAttribute('role') === 'dialog' && sheetEl().getAttribute('aria-modal') === 'true');
  var overlay3b = openSheets()[openSheets().length - 1];
  fireEvent3b(overlay3b, 'click', { target: overlay3b });
  check('stage3b: scrim tap closes the sheet', openSheets().length === sheetsBeforeMod);
  mnav3b(edMod3b.root, 'settings').click();
  key3b('Escape');
  check('stage3b: Esc closes the sheet', openSheets().length === sheetsBeforeMod);
  mnav3b(edMod3b.root, 'settings').click();
  edMod3b.root.querySelector('[data-wb-tab="Design"]').click();
  var failBtn3b = edMod3b.root.querySelector('[data-wb-act="failures-sheet"]');
  if (failBtn3b) failBtn3b.click();
  check('stage3b: never two sheets at once (Failures replaces Settings)', openSheets().length === 1 && sheetHTML().indexOf('Failing members') !== -1);
  closeTopSheet();

  // --- 390px: tabs as a scrollable strip, in sync with the storeys.
  // wsTabs persist across the suite, so make the sequence hermetic
  // from any leftover state: open Ground Plan first, then close
  // every other tab (all background closes from there).
  var edTab3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  var g03b = edTab3b.root.querySelector('[data-floor="0"]');
  if (g03b) g03b.click();
  for (var ti3b = 0; ti3b < 8; ti3b++) {
    var keys3b = edTab3b.root.querySelectorAll('[data-ws-tab]');
    if (keys3b.length <= 1) break;
    var closeMe3b = null;
    for (var kj3b = 0; kj3b < keys3b.length; kj3b++) {
      var kk3b = keys3b[kj3b].getAttribute('data-ws-tab');
      if (kk3b !== 'plan:0') { closeMe3b = edTab3b.root.querySelector('[data-ws-tab-close="' + kk3b + '"]'); break; }
    }
    if (!closeMe3b) break;
    closeMe3b.click();
  }
  check('stage3b: tabs start from a single open tab', edTab3b.root.querySelectorAll('[data-ws-tab]').length === 1 && !!edTab3b.root.querySelector('[data-ws-tab="plan:0"]'));
  edTab3b.root.querySelector('[data-floor="1"]').click();
  check('stage3b: tapping the 2nd storey opens its tab and makes it active', (edTab3b.root.querySelector('[data-ws-tab="plan:1"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-selected') === 'true');
  check('stage3b: two tabs are open (plan:0 + plan:1)', !!edTab3b.root.querySelector('[data-ws-tab="plan:0"]') && !!edTab3b.root.querySelector('[data-ws-tab="plan:1"]'));
  edTab3b.root.querySelector('[data-ws-tab-close="plan:0"]').click();
  check('stage3b: the × closes a background tab', !edTab3b.root.querySelector('[data-ws-tab="plan:0"]') && !!edTab3b.root.querySelector('[data-ws-tab="plan:1"]'));
  check('stage3b: the last tab cannot close (its × is hidden)', (function () {
    var xs = edTab3b.root.querySelectorAll('[data-ws-tab-close]');
    for (var i = 0; i < xs.length; i++) if ((xs[i].style.display || '') !== 'none') return false;
    return true;
  })());
  edTab3b.root.querySelector('[data-floor="0"]').click();
  check('stage3b: tapping Ground reopens plan:0 and makes it active', (edTab3b.root.querySelector('[data-ws-tab="plan:0"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-selected') === 'true');
  edTab3b.root.querySelector('[data-ws-tab-close="plan:1"]').click();
  check('stage3b: cleanup leaves one tab (plan:0)', !!edTab3b.root.querySelector('[data-ws-tab="plan:0"]') && !edTab3b.root.querySelector('[data-ws-tab="plan:1"]'));

  // --- 390px: tree drawer (real counts, member → select).
  var edTree3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  edTree3b.root.querySelector('[data-wb-tree-pill]').click();
  check('stage3b: tree drawer shows real engine members (B17 in the tree)', edTree3b.html.indexOf('B17') !== -1);
  edTree3b.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  check('stage3b: a tree member tap selects it into the Checks stage', edTree3b.navs.some(function (r) { return r.indexOf('/beams') !== -1; }), edTree3b.navs.join(' | '));
  var edTree2 = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  edTree2.root.querySelector('[data-wb-tree-pill]').click();
  var centre3b = edTree2.root.querySelector('.a2s-wb-centre');
  if (centre3b) centre3b.click();
  check('stage3b: tapping the worksheet outside closes the drawer', edTree2.root.querySelector('[data-wb-tree]').className.indexOf('a2s-wb-tree-sheet-open') === -1);

  // --- 390px: command line docks above status above nav; commands work.
  var edCmd3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: command sits above the status bar, status above the nav', edCmd3b.html.indexOf('a2s-wb-cmd') !== -1 && edCmd3b.html.indexOf('a2s-wb-cmd') < edCmd3b.html.indexOf('a2s-wb-status') && edCmd3b.html.indexOf('a2s-wb-status') < edCmd3b.html.indexOf('a2s-wb-mnav'));
  runCommand3b(edCmd3b.root, 'help');
  check('stage3b: help answers on the command line', elText3b(edCmd3b.root, '[data-wb-cmd-msg]').length > 0);
  runCommand3b(edCmd3b.root, 'loads');
  check('stage3b: the loads command switches to the Loads stage', edCmd3b.navs.some(function (r) { return r.indexOf('/loads') !== -1; }), edCmd3b.navs.join(' | '));

  // --- 390px: 3D widget small; worksheet holds only the drawing.
  var frP3b = firstLoad3b('app/project/:id/frame', 'p-stageF-flag');
  check('stage3b: the 3D nav widget is small on the phone (CSS shrinks it, never hides it)', !!frP3b.root.querySelector('[data-navcube]') && styleText3b.indexOf('.a2s-navcube-scene{width:48px;height:48px') !== -1);
  var edWs3b = firstLoad3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: the worksheet holds only the drawing (no buttons on the sheet)', edWs3b.root.querySelectorAll('.a2s-ws-sheet .a2s-btn').length === 0);
  delete globalThis.innerWidth;

  // --- Desktop regression: nav / back / role-m stay hidden; desktop role works.
  var edDesk3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  check('stage3b: desktop still hides the nav, back link and compact role control (CSS)', styleText3b.indexOf('.a2s-wb-mnav{display:none') !== -1 && styleText3b.indexOf('.a2s-topbar-back{display:none') !== -1 && styleText3b.indexOf('.a2s-role-toggle-m{display:none') !== -1);
  edDesk3b.root.querySelector('[data-wb-role="checker"]').click();
  check('stage3b: desktop role toggle still switches (and back)', edDesk3b.navs.some(function (r) { return r.indexOf('/editor') !== -1; }));
  edDesk3b.root.querySelector('[data-wb-role="engineer"]').click();

  // --- Cleanup: engineer role, no selection, one tab, ribbon closed.
  key3b('Escape');
  var edEnd3b = renderNav3b('app/project/:id/editor', 'p-stageF-flag');
  var ribEnd3b = edEnd3b.root.querySelector('.a2s-ribbon');
  if (ribEnd3b && ribEnd3b.className.indexOf('a2s-ribbon-collapsed') === -1) edEnd3b.root.querySelector('[data-wb-ribbon-toggle]').click();
  key3b('Escape');
}

console.log('\n== Stage 3c (Frame audit + navigation: cube drag, Details, back bar, ribbon never navigates) ==');
{
  function renderNav3c(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function key3c(key, opts) {
    var ev = { key: key, target: bodyEl };
    if (opts) { if (opts.ctrlKey) ev.ctrlKey = true; if (opts.shiftKey) ev.shiftKey = true; if (opts.target) ev.target = opts.target; }
    (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn(ev); });
  }
  function fireEvent3c(el, type, ev) {
    ev = ev || {};
    ev.currentTarget = el; ev.target = ev.target || el;
    if (!ev.preventDefault) ev.preventDefault = function () { ev._prevented = true; };
    if (!ev.stopPropagation) ev.stopPropagation = function () { ev._stopped = true; };
    (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
    return ev;
  }
  function elText3c(root, sel) { var el = root.querySelector(sel); return el ? (el.textContent || '') : ''; }
  function descIcons3c(el) { return el ? el.querySelectorAll('.material-symbols-outlined').length : 0; }
  function firstLoad3c(route, id) { key3c('Escape'); return renderNav3c(route, id); }
  function toolsHTML3c(root) { var t = root.querySelector('[data-wb-tools]'); return t ? (t.innerHTML || '') : ''; }
  function planDraws3c(root) { var p = root.querySelector('[data-plan]'); return p ? ((p.innerHTML || '').indexOf('pv-col') !== -1) : false; }

  var styleText3c = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText3c += c.textContent || ''; });

  // --- CSS: back bar, frame controls, cube label, status rows, ribbon tabs.
  // The Details toggle is removed (§3.11) — the pipeline strip is
  // always visible, never hidden behind a toggle. (The materials
  // line it used to sit beside is removed too, 1 Jan 2027 §3.11 —
  // the grades live in the panel Conditions glance now.)
  check('stage3c: pipeline is always visible (no Details toggle)', styleText3c.indexOf('.a2s-ribbon:not(.a2s-ribbon-details)') === -1 && styleText3c.indexOf('[data-wb-ribbon-details]') === -1);
  check('stage3c: back bar is a compact flex row (CSS)', styleText3c.indexOf('.a2s-wb-back{display:flex') !== -1);
  check('stage3c: frame controls cluster is a compact corner toolbar (CSS)', styleText3c.indexOf('.a2s-frame-controls{position:absolute;left:12px;bottom:12px') !== -1);
  check('stage3c: cube label shows on hover/tap only, never stuck (CSS)', styleText3c.indexOf('.a2s-navcube-label{display:none') !== -1 && styleText3c.indexOf('.a2s-navcube:hover .a2s-navcube-label{display:block}') !== -1);
  // Removal Worker A (1 Jan 2027, §3.24) — the Status details
  // sheet is gone, so its labelled-row CSS is gone with it; the
  // counts live in the status bar itself (checked below).
  check('stage3c: status details sheet CSS is gone', styleText3c.indexOf('.a2s-status-row{display:flex') === -1);
  check('stage3c: ribbon tabs scroll horizontally (CSS)', styleText3c.indexOf('.a2s-ribbon-tabs{display:flex;gap:2px;overflow-x:auto') !== -1);

  // --- Ribbon tabs carry an icon each (Frame audit #2: no tall text-only tabs).
  var edIco3c = firstLoad3c('app/project/:id/editor', 'p-stageF-flag');
  var tabs3c = edIco3c.root.querySelectorAll('[data-wb-tab]');
  // Removal Worker A (1 Jan 2027) — four tabs now (Home / Model /
  // Loads / Design); the View tab is gone with its toggles moved
  // onto the frame canvas.
  check('stage3c: all four ribbon tabs carry a Material Symbol icon', tabs3c.length === 4 && (function () { for (var i = 0; i < tabs3c.length; i++) if (descIcons3c(tabs3c[i]) < 1) return false; return true; })(), 'tabs ' + tabs3c.length);

  // --- Navigation: EVERY ribbon category stays in the workspace.
  // Clicking a category swaps only that category's tools in the
  // ribbon area — no navigation, no sheet, the worksheet stays
  // put and the plan keeps drawing. (The owner's Design complaint:
  // Design must show Design tools, never open the Analysis page.)
  var edCat3c = firstLoad3c('app/project/:id/editor', 'p-stageF-flag');
  var navsBeforeCat = edCat3c.navs.length;
  var sheetsBeforeCat = openSheets().length;
  var cats3c = [
    { tab: 'Home', present: 'File', absent: 'BS 6399-1' },
    { tab: 'Model', present: 'Drawing', absent: 'Documents' },
    { tab: 'Loads', present: 'Takedown', absent: 'Detailing' },
    { tab: 'Design', present: 'Detailing', absent: 'BS 6399-1' }
    // Removal Worker A (1 Jan 2027) — no View entry: the tab is
    // gone; its Wireframe/Slabs/Stairs toggles live on the frame
    // canvas corner cluster (verify-removal-a.cjs covers them).
  ];
  cats3c.forEach(function (c) {
    edCat3c.root.querySelector('[data-wb-tab="' + c.tab + '"]').click();
    var th = toolsHTML3c(edCat3c.root);
    check('stage3c: ' + c.tab + ' shows only its own tools (has ' + c.present + ', no ' + c.absent + ')', th.indexOf(c.present) !== -1 && th.indexOf(c.absent) === -1);
    check('stage3c: ' + c.tab + ' does not navigate away', edCat3c.navs.length === navsBeforeCat, edCat3c.navs.join(' | '));
    check('stage3c: ' + c.tab + ' does not cover the page (no sheet)', openSheets().length === sheetsBeforeCat);
    check('stage3c: ' + c.tab + ' leaves the worksheet visible and drawing', !!edCat3c.root.querySelector('[data-plan]') && planDraws3c(edCat3c.root));
  });
  check('stage3c: the ribbon is open after the last category', (edCat3c.root.querySelector('.a2s-ribbon') || { className: '' }).className.indexOf('a2s-ribbon-collapsed') === -1);

  // --- Details toggle removed (§3.11): the pipeline is always
  // visible — there is no toggle and no details class. (The
  // materials line is gone too, 1 Jan 2027 §3.11 — the grades
  // live in the panel Conditions glance.)
  // Worker 11, 1 Jan 2027 (A5/C2/C3/C7 + C9): the pipeline is
  // now collapsed by default behind the Steps toggle (0 px on
  // first load — the strip was cut off at the right edge at
  // 629 px and ate 44 px of worksheet); the strip stays in the
  // DOM with all 10 steps and the toggle carries the live
  // aggregate pass/total. The materials line is still gone.
  check('stage3c: no Details toggle button', !edCat3c.root.querySelector('[data-wb-ribbon-details]'));
  check('stage3c: pipeline collapsed behind the Steps toggle by default (Worker 11, 1 Jan 2027), materials line gone', !edCat3c.root.querySelector('.a2s-ribbon-materials') && !!edCat3c.root.querySelector('.a2s-pipeline') && !!edCat3c.root.querySelector('[data-wb-steps-toggle]') && (edCat3c.root.querySelector('.a2s-ribbon') || { className: '' }).className.indexOf('a2s-steps-collapsed') !== -1);

  // --- Status bar is condensed to the Stitch items; the Details
  // button and its popover are removed (§3.21) — the counts live
  // in the bar itself now.
  var edDet3c = firstLoad3c('app/project/:id/editor', 'p-stageF-flag');
  var barStart = edDet3c.html.indexOf('data-wb-status');
  var barSlice3c = barStart === -1 ? '' : edDet3c.html.slice(barStart);
  check('stage3c: the bar keeps the fail count + member counts, no Details button', barSlice3c.indexOf('FAIL') !== -1 && barSlice3c.indexOf('data-wb-status-details') === -1 && /Beams \d+\/\d+/.test(barSlice3c), barSlice3c.slice(0, 200));
  check('stage3c: no status details sheet can open', !edDet3c.root.querySelector('[data-wb-status-details]'));

  // --- Back bar: every non-workspace view has a visible way back.
  var bm3c = firstLoad3c('app/project/:id/beams', 'p-stageF-flag');
  check('stage3c: the beams view has a back bar with a Back to Editor link', !!bm3c.root.querySelector('.a2s-wb-back') && !!(bm3c.root.querySelector('.a2s-wb-back') || { querySelector: function () { return null; } }).querySelector('[data-wb-nav-editor]'));
  check('stage3c: the beams view has three Editor links (top bar + back bar + mobile nav, all via wbGoEditor — defect 9)', bm3c.root.querySelectorAll('[data-wb-nav-editor]').length === 3, 'got ' + bm3c.root.querySelectorAll('[data-wb-nav-editor]').length);
  check('stage3c: top nav has Dashboard / CAD Editor / Analysis / Detailing', bm3c.html.indexOf('Dashboard') !== -1 && bm3c.html.indexOf('CAD Editor') !== -1 && bm3c.html.indexOf('Analysis') !== -1 && bm3c.html.indexOf('Detailing') !== -1);
  var edNoBack3c = firstLoad3c('app/project/:id/editor', 'p-stageF-flag');
  check('stage3c: the editor itself has no back bar (two Editor links: top bar + mobile nav)', !edNoBack3c.root.querySelector('.a2s-wb-back') && edNoBack3c.root.querySelectorAll('[data-wb-nav-editor]').length === 2);
  var frNoBack3c = firstLoad3c('app/project/:id/frame', 'p-stageF-flag');
  check('stage3c: the frame view HAS a back bar (Fix 3 — three Editor links: top bar + back bar + mobile nav)', !!frNoBack3c.root.querySelector('.a2s-wb-back') && frNoBack3c.root.querySelectorAll('[data-wb-nav-editor]').length === 3, 'got ' + frNoBack3c.root.querySelectorAll('[data-wb-nav-editor]').length);

  // --- Back restores the exact workspace state: selection.
  var edSel3c = firstLoad3c('app/project/:id/editor', 'p-stageF-flag');
  edSel3c.root.querySelector('[data-wb-tree-pill]').click();
  edSel3c.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  check('stage3c: a tree member tap goes to the Checks stage', edSel3c.navs.some(function (r) { return r.indexOf('/beams') !== -1; }), edSel3c.navs.join(' | '));
  var bmSel3c = renderNav3c('app/project/:id/beams', 'p-stageF-flag');
  (bmSel3c.root.querySelector('.a2s-wb-back') || { querySelector: function () { return null; } }).querySelector('[data-wb-nav-editor]').click();
  check('stage3c: the back bar returns to the editor route', bmSel3c.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), bmSel3c.navs.join(' | '));
  var edBack3c = renderNav3c('app/project/:id/editor', 'p-stageF-flag');
  check('stage3c: back restores the selection (panel shows Beam B17, no edit form)', edBack3c.html.indexOf('Beam B17') !== -1 && !edBack3c.root.querySelector('[data-edit="B17:depthMm"]'));
  check('stage3c: back restores the storey tab (Ground Plan active)', (edBack3c.root.querySelector('[data-ws-tab="plan:0"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-selected') === 'true');

  // --- Back restores the exact workspace state: storey.
  var edFl3c = firstLoad3c('app/project/:id/editor', 'p-stageF-flag');
  edFl3c.root.querySelector('[data-floor="1"]').click();
  check('stage3c: tapping the 2nd storey activates plan:1 at once', (edFl3c.root.querySelector('[data-ws-tab="plan:1"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-selected') === 'true', 'tabs ' + edFl3c.root.querySelectorAll('[data-ws-tab]').map(function (t) { return t.getAttribute('data-ws-tab') + '=' + t.getAttribute('aria-selected'); }).join(', '));
  var bmFl3c = renderNav3c('app/project/:id/beams', 'p-stageF-flag');
  (bmFl3c.root.querySelector('.a2s-wb-back') || { querySelector: function () { return null; } }).querySelector('[data-wb-nav-editor]').click();
  check('stage3c: back from beams after floor 1 returns to the editor', bmFl3c.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), bmFl3c.navs.join(' | '));
  var edFlBack3c = renderNav3c('app/project/:id/editor', 'p-stageF-flag');
  check('stage3c: back restores the 2nd-floor tab (plan:1 active)', (edFlBack3c.root.querySelector('[data-ws-tab="plan:1"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-selected') === 'true', 'tabs ' + edFlBack3c.root.querySelectorAll('[data-ws-tab]').map(function (t) { return t.getAttribute('data-ws-tab') + '=' + t.getAttribute('aria-selected'); }).join(', '));

  // --- Frame first load (desktop): controls + hint + the model draws.
  var fr3c = firstLoad3c('app/project/:id/frame', 'p-stageF-flag');
  check('stage3c: Fit / Zoom +/− / readout / hint are present on first load', !!fr3c.root.querySelector('[data-frame-fit]') && !!fr3c.root.querySelector('[data-frame-zoom-in]') && !!fr3c.root.querySelector('[data-frame-zoom-out]') && elText3c(fr3c.root, '[data-frame-zoom]') === '100%' && fr3c.html.indexOf('Drag to orbit') !== -1, 'readout ' + elText3c(fr3c.root, '[data-frame-zoom]'));
  var fSvg3c = fr3c.root.querySelector('[data-frame]').querySelector('svg');
  check('stage3c: the frame draws on first load (columns in the SVG, no error)', !!fSvg3c && (fSvg3c.innerHTML || '').length > 10000 && (fSvg3c.innerHTML || '').indexOf('a2s-f3-col') !== -1 && !fr3c.root.querySelector('.a2s-error'), 'svg len ' + (fSvg3c ? (fSvg3c.innerHTML || '').length : 0));
  check('stage3c: the frame opens all six tabs (every storey + frame + footings + roof)', fr3c.root.querySelectorAll('[data-ws-tab]').length === 6, 'got ' + fr3c.root.querySelectorAll('[data-ws-tab]').length);

  // --- Zoom buttons + Fit (Frame audit #4).
  fr3c.root.querySelector('[data-frame-zoom-in]').click();
  check('stage3c: Zoom + shows 125%', elText3c(fr3c.root, '[data-frame-zoom]') === '125%', elText3c(fr3c.root, '[data-frame-zoom]'));
  fr3c.root.querySelector('[data-frame-zoom-out]').click();
  check('stage3c: Zoom − returns to 100%', elText3c(fr3c.root, '[data-frame-zoom]') === '100%', elText3c(fr3c.root, '[data-frame-zoom]'));
  fr3c.root.querySelector('[data-frame-zoom-in]').click();
  fr3c.root.querySelector('[data-frame-fit]').click();
  check('stage3c: Fit returns to 100%', elText3c(fr3c.root, '[data-frame-zoom]') === '100%', elText3c(fr3c.root, '[data-frame-zoom]'));

  // --- Iso re-fits (Frame audit #1): wheel zoom, then Iso restores 100%.
  fireEvent3c(fSvg3c, 'wheel', { deltaY: -100 });
  check('stage3c: wheel zoom shows 110% in the controls readout', elText3c(fr3c.root, '[data-frame-zoom]') === '110%', elText3c(fr3c.root, '[data-frame-zoom]'));
  fr3c.root.querySelector('[data-navcube-face="iso"]').click();
  check('stage3c: Iso re-fits (readout 100%, label Isometric)', elText3c(fr3c.root, '[data-frame-zoom]') === '100%' && elText3c(fr3c.root, '[data-navcube-label]') === 'Isometric');

  // --- Cube drag (cube correction): the cube itself orbits, like Prota.
  var cube3c = fr3c.root.querySelector('[data-navcube]');
  var ctxEv3c = fireEvent3c(cube3c, 'contextmenu', {});
  check('stage3c: right-click on the cube never opens the browser menu', !!ctxEv3c._prevented);
  fireEvent3c(cube3c, 'pointerdown', { pointerType: 'mouse', button: 0, pointerId: 1, clientX: 100, clientY: 100 });
  fireEvent3c(cube3c, 'pointermove', { pointerType: 'mouse', pointerId: 1, clientX: 150, clientY: 80 });
  fireEvent3c(cube3c, 'pointerup', { pointerType: 'mouse', pointerId: 1, clientX: 150, clientY: 80 });
  check('stage3c: left-drag on the cube orbits the model (cube turns with it)', elText3c(fr3c.root, '[data-navcube-label]') === 'Orbit' && (cube3c.style.transform || '').indexOf('rotateY(-65deg)') !== -1 && (cube3c.style.transform || '').indexOf('rotateX(-41deg)') !== -1, 'transform ' + (cube3c.style.transform || '?'));
  var supEv3c = fireEvent3c(cube3c, 'click', {});
  check('stage3c: a click right after a cube drag is swallowed (no snap)', !!supEv3c._prevented && !!supEv3c._stopped);
  fireEvent3c(cube3c, 'pointerdown', { pointerType: 'mouse', button: 2, pointerId: 2, clientX: 150, clientY: 80 });
  fireEvent3c(cube3c, 'pointermove', { pointerType: 'mouse', pointerId: 2, clientX: 170, clientY: 90 });
  fireEvent3c(cube3c, 'pointerup', { pointerType: 'mouse', pointerId: 2, clientX: 170, clientY: 90 });
  check('stage3c: right-click-drag on the cube also orbits', (cube3c.style.transform || '').indexOf('rotateY(-73deg)') !== -1, 'transform ' + (cube3c.style.transform || '?'));
  var supEvR3c = fireEvent3c(cube3c, 'click', {});
  check('stage3c: a click right after a right-drag is swallowed too', !!supEvR3c._prevented && !!supEvR3c._stopped);
  fireEvent3c(cube3c, 'pointerdown', { pointerType: 'mouse', button: 0, pointerId: 3, clientX: 200, clientY: 200 });
  fireEvent3c(cube3c, 'pointerup', { pointerType: 'mouse', pointerId: 3, clientX: 200, clientY: 200 });
  var plainEv3c = fireEvent3c(cube3c, 'click', {});
  check('stage3c: a plain click on the cube (no drag) is NOT swallowed', !plainEv3c._prevented && !plainEv3c._stopped);
  fr3c.root.querySelector('[data-navcube-face="front"]').click();
  check('stage3c: clicking a cube face still snaps (Front)', elText3c(fr3c.root, '[data-navcube-label]') === 'Front');
  fr3c.root.querySelector('[data-navcube-face="iso"]').click();
  check('stage3c: clicking Iso still snaps back (Isometric)', elText3c(fr3c.root, '[data-navcube-label]') === 'Isometric');

  // --- Defect 2 (face snap, 1 Jan 2027): tapping a cube face must
  // orient the view — by POINTER tap, not only by synthetic click.
  // Root cause: the old cube pointerdown called preventDefault()
  // (which suppresses the compatibility click) and setPointerCapture
  // (which retargets pointerup to the cube, so the face button's
  // click listener never fired) — only drag-to-orbit worked. The
  // snap now runs on pointerup on the outer .a2s-navcube container
  // when the pointer did not move. The stub does not bubble events
  // and does not implement capture, so the pointerdown/pointerup
  // are dispatched directly on the container with target = the face
  // button — the same delivery the container sees in a real browser
  // (the event bubbles from the face button to it). On unfixed code
  // there is no pointerup snap path, so every tap below leaves the
  // label unchanged and fails. The stub still cannot prove real
  // click suppression — the live-browser re-check must tap each
  // face on the live site.
  var cubeBox3c = fr3c.root.querySelector('.a2s-navcube');
  function cubeTap3c(face, x1, y1, x2, y2) {
    var btn = fr3c.root.querySelector('[data-navcube-face="' + face + '"]');
    fireEvent3c(cubeBox3c, 'pointerdown', { target: btn, pointerType: 'mouse', button: 0, pointerId: 9, clientX: x1, clientY: y1 });
    fireEvent3c(cubeBox3c, 'pointerup', { target: btn, pointerType: 'mouse', button: 0, pointerId: 9, clientX: x2, clientY: y2 });
  }
  cubeTap3c('front', 100, 100, 100, 100);
  check('defect2-cube: tapping Front (pointer tap) snaps to Front', elText3c(fr3c.root, '[data-navcube-label]') === 'Front', elText3c(fr3c.root, '[data-navcube-label]'));
  cubeTap3c('top', 100, 100, 100, 100);
  check('defect2-cube: tapping Top (pointer tap) snaps to Top', elText3c(fr3c.root, '[data-navcube-label]') === 'Top', elText3c(fr3c.root, '[data-navcube-label]'));
  cubeTap3c('side', 100, 100, 100, 100);
  check('defect2-cube: tapping Side (pointer tap) snaps to Side', elText3c(fr3c.root, '[data-navcube-label]') === 'Side', elText3c(fr3c.root, '[data-navcube-label]'));
  cubeTap3c('iso', 100, 100, 100, 100);
  check('defect2-cube: tapping Iso (pointer tap) returns to Isometric', elText3c(fr3c.root, '[data-navcube-label]') === 'Isometric', elText3c(fr3c.root, '[data-navcube-label]'));
  // A tap that jitters a couple of pixels still snaps (<=4px).
  cubeTap3c('front', 100, 100, 102, 101);
  check('defect2-cube: a tap that jitters 3px still snaps to Front', elText3c(fr3c.root, '[data-navcube-label]') === 'Front', elText3c(fr3c.root, '[data-navcube-label]'));
  // A drag that starts on a face orbits and does NOT snap on
  // release (moved > 4px): the label stays where it was.
  cubeTap3c('iso', 100, 100, 100, 100);
  cubeTap3c('front', 100, 100, 150, 80);
  check('defect2-cube: a drag starting on Front does not snap (label stays Isometric)', elText3c(fr3c.root, '[data-navcube-label]') === 'Isometric', elText3c(fr3c.root, '[data-navcube-label]'));
  // A tap on the cube that is not on a face snaps nothing.
  fireEvent3c(cubeBox3c, 'pointerdown', { target: cube3c, pointerType: 'mouse', button: 0, pointerId: 9, clientX: 100, clientY: 100 });
  fireEvent3c(cubeBox3c, 'pointerup', { target: cube3c, pointerType: 'mouse', button: 0, pointerId: 9, clientX: 100, clientY: 100 });
  check('defect2-cube: a tap on the cube but not on a face snaps nothing', elText3c(fr3c.root, '[data-navcube-label]') === 'Isometric', elText3c(fr3c.root, '[data-navcube-label]'));

  // --- 390px: small cube, controls, all tabs, condensed bar, back bar on beams.
  globalThis.innerWidth = 390;
  var frPh3c = renderNav3c('app/project/:id/frame', 'p-stageF-flag');
  check('stage3c: at 390px the frame keeps its cube + controls + six tabs', !!frPh3c.root.querySelector('[data-navcube]') && !!frPh3c.root.querySelector('[data-frame-fit]') && !!frPh3c.root.querySelector('[data-frame-zoom-in]') && frPh3c.root.querySelectorAll('[data-ws-tab]').length === 6);
  check('stage3c: at 390px the frame bar is condensed (no cursor span) but keeps its back bar, and the nav is there', !frPh3c.root.querySelector('[data-wb-cursor]') && !frPh3c.root.querySelector('[data-plan-cursor]') && !!frPh3c.root.querySelector('.a2s-wb-back') && !!frPh3c.root.querySelector('[data-wb-mnav="editor"]'));
  var bmPh3c = renderNav3c('app/project/:id/beams', 'p-stageF-flag');
  check('stage3c: at 390px the beams view still has its back bar', !!bmPh3c.root.querySelector('.a2s-wb-back'));
  delete globalThis.innerWidth;

  // --- Cleanup: engineer role, no selection, one tab, ribbon closed.
  key3c('Escape');
  var edEnd3c = renderNav3c('app/project/:id/editor', 'p-stageF-flag');
  var g03c = edEnd3c.root.querySelector('[data-floor="0"]');
  if (g03c) g03c.click();
  for (var ti3c = 0; ti3c < 8; ti3c++) {
    var keys3c = edEnd3c.root.querySelectorAll('[data-ws-tab]');
    if (keys3c.length <= 1) break;
    var closeMe3c = null;
    for (var kj3c = 0; kj3c < keys3c.length; kj3c++) {
      var kk3c = keys3c[kj3c].getAttribute('data-ws-tab');
      if (kk3c !== 'plan:0') { closeMe3c = edEnd3c.root.querySelector('[data-ws-tab-close="' + kk3c + '"]'); break; }
    }
    if (!closeMe3c) break;
    closeMe3c.click();
  }
  var ribEnd3c = edEnd3c.root.querySelector('.a2s-ribbon');
  if (ribEnd3c && ribEnd3c.className.indexOf('a2s-ribbon-collapsed') === -1) edEnd3c.root.querySelector('[data-wb-ribbon-toggle]').click();
  check('stage3c: cleanup leaves one tab (plan:0)', edEnd3c.root.querySelectorAll('[data-ws-tab]').length === 1 && !!edEnd3c.root.querySelector('[data-ws-tab="plan:0"]'));
  key3c('Escape');
}

console.log('\n== Stage 3 Item 1 (2D zoom/pan/origin + Fix 1 frame fit, Fix 2 editor Fit/readouts/fill, Fix 3 back bar) ==');
{
  function renderNav1(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function elText1(root, sel) { var el = root.querySelector(sel); return el ? (el.textContent || '') : ''; }
  function planSvg1(root) { return root.querySelector('[data-plan]'); }
  function planHTML1(root) { var s = planSvg1(root); return s ? s.innerHTML : ''; }
  function dispatch1(el, type, ev) {
    ev = ev || {};
    ev.target = ev.target || el; ev.currentTarget = el;
    if (!ev.preventDefault) ev.preventDefault = function () { ev._prevented = true; };
    if (!ev.stopPropagation) ev.stopPropagation = function () { ev._stopped = true; };
    (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
    return ev;
  }
  function viewOf1(svg) { var st = svg._a2sPlan || {}; return { k: st.k, tx: st.tx, ty: st.ty, fitK: st.fitK }; }
  // Polygon bbox over the faces drawn INSIDE the canvas: the
  // building's faces are all inside when the fit is right, while
  // a stray member draws off-canvas (its true position) — so a
  // correct fit is a bbox that spans the canvas, and a broken fit
  // is a small bbox, whatever the stray holds.
  function frameBbox1(svgHtml, W, H) {
    const polys = [...svgHtml.matchAll(/<polygon points="([^"]+)"/g)];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
    for (const [, pts] of polys) {
      const nums = pts.split(/[\s,]+/).map(Number);
      const xs = [], ys = [];
      for (let i = 0; i + 1 < nums.length; i += 2) { xs.push(nums[i]); ys.push(nums[i + 1]); }
      if (Math.min(...xs) < -2 || Math.max(...xs) > W + 2 || Math.min(...ys) < -2 || Math.max(...ys) > H + 2) continue;
      n++;
      minX = Math.min(minX, ...xs); maxX = Math.max(maxX, ...xs);
      minY = Math.min(minY, ...ys); maxY = Math.max(maxY, ...ys);
    }
    return { n: n, bbox: [minX, minY, maxX, maxY].map(function (v) { return Math.round(v * 10) / 10; }) };
  }

  var styleText1 = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText1 += c.textContent || ''; });

  // --- The View tool set: one compact cluster, a static footer
  // row of the worksheet (Worker 1 follow-up, 1 Jan 2027 — the old
  // bottom-left absolute rule floated over the plan canvas).
  var ed1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  var zc1 = ed1.root.querySelectorAll('.a2s-plan-zoom');
  check('item1: exactly one compact corner zoom control on the editor', zc1.length === 1, 'got ' + zc1.length);
  check('item1: the control carries Fit + zoom-out + live % + zoom-in', !!ed1.root.querySelector('[data-plan-fit]') && !!ed1.root.querySelector('[data-plan-zoom-out]') && !!ed1.root.querySelector('[data-plan-zoom-in]') && /^\d+%$/.test(elText1(ed1.root, '[data-plan-zoom]')), elText1(ed1.root, '[data-plan-zoom]'));
  check('item1: the control is a labelled toolbar with tooltips + accessible labels', (ed1.root.querySelector('.a2s-plan-zoom') || { getAttribute: function () { return ''; } }).getAttribute('aria-label') === 'View tools' && (ed1.root.querySelector('[data-plan-fit]') || { getAttribute: function () { return ''; } }).getAttribute('aria-label') === 'Fit the plan to the canvas'); // Fix round W6 (C6): the corner control is the labelled View tool set now (Pan + Fit + zoom), so its accessible name is "View tools", not "Plan zoom controls".
  // Worker 1 follow-up, 1 Jan 2027 (A2/M1/M4): the control is a
  // static footer row — flex, no absolute positioning — so it can
  // never float over the plan canvas, the rail or the scrollbar.
  check('item1: zoom control CSS is a static footer row (flex, no absolute positioning)', styleText1.indexOf('.a2s-plan-zoom{flex:none;display:flex') !== -1 && styleText1.indexOf('.a2s-plan-zoom{position:absolute') === -1);
  check('item1: zoom % is a real finite value on first load (never —%)', /^\d+%$/.test(elText1(ed1.root, '[data-plan-zoom]')), elText1(ed1.root, '[data-plan-zoom]'));

  // --- Plan fitted on load: the columns sit inside the svg, centred.
  // The Stage 3 zoom tests left a saved 125% view for this
  // project+floor (Stage H restore — the app remembers the
  // user's zoom, which is correct), so reset with Fit first;
  // the fresh-load fit itself is proven in the FR block on a
  // fresh project id.
  ed1.root.querySelector('[data-plan-fit]').click();
  var lay1 = A2S.engine.generateLayout(A2S.data.EXAMPLES[0].storeys[0], A2S.data.defaultPrefs());
  var cxs1 = lay1.columns.map(function (c) { return c.x; }), cys1 = lay1.columns.map(function (c) { return c.y; });
  var minX1 = Math.min.apply(null, cxs1), maxX1 = Math.max.apply(null, cxs1), minY1 = Math.min.apply(null, cys1), maxY1 = Math.max.apply(null, cys1);
  var vF1 = viewOf1(planSvg1(ed1.root));
  // (1 Jan 2027, plan-drawing fix: model +y renders up-screen, so
  // the top of the plan on screen is the LARGEST model y.)
  var left1 = minX1 * vF1.k + vF1.tx, right1 = maxX1 * vF1.k + vF1.tx, top1 = -maxY1 * vF1.k + vF1.ty, bot1 = -minY1 * vF1.k + vF1.ty;
  check('item1: plan is fitted on load (columns inside the 800x520 svg)', left1 >= 0 && right1 <= 800 && top1 >= 0 && bot1 <= 520, 'corners ' + [left1, top1, right1, bot1].map(function (v) { return Math.round(v); }).join(','));
  check('item1: plan is centred on load (column centre near the svg centre)', Math.abs((left1 + right1) / 2 - 400) < 60 && Math.abs((top1 + bot1) / 2 - 260) < 60, 'centre ' + Math.round((left1 + right1) / 2) + ',' + Math.round((top1 + bot1) / 2));

  // --- Origin marker: labelled "Origin (0, 0)", on top of the grid.
  var ph1 = planHTML1(ed1.root);
  check('item1: origin marker is present with the exact "Origin (0, 0)" label', ph1.indexOf('pv-origin') !== -1 && ph1.indexOf('Origin (0, 0)') !== -1);
  check('item1: origin marker draws on top of the grid and members (after the columns)', ph1.indexOf('Origin (0, 0)') > ph1.lastIndexOf('pv-col'));
  check('item1: origin axes are X vermilion + Y green', ph1.indexOf('#93000B') !== -1 && ph1.indexOf('#15803D') !== -1);

  // --- Cursor X/Y are measured from the origin (A/1): model
  // (10, 10) reads X 4450 mm · Y 5050 mm (origin 5.55, 4.95).
  var svgC1 = planSvg1(ed1.root);
  var vC0 = viewOf1(svgC1);
  dispatch1(svgC1, 'pointermove', { pointerType: 'mouse', pointerId: 21, button: 0, clientX: vC0.tx + 10 * vC0.k, clientY: vC0.ty - 10 * vC0.k });
  check('item1: cursor X/Y are origin-relative (model 10,10 reads X 4450 · Y 5050 mm)', elText1(ed1.root, '[data-plan-cursor]') === 'X 4450 · Y 5050 mm', elText1(ed1.root, '[data-plan-cursor]'));

  // --- + / − / Fit buttons work (status bar + corner readout agree).
  ed1.root.querySelector('[data-plan-zoom-in]').click();
  check('item1: + zooms the plan to 125% (corner readout)', elText1(ed1.root, '[data-plan-zoom]') === '125%', elText1(ed1.root, '[data-plan-zoom]'));
  ed1.root.querySelector('[data-plan-zoom-out]').click();
  check('item1: − returns to 100%', elText1(ed1.root, '[data-plan-zoom]') === '100%');
  ed1.root.querySelector('[data-plan-zoom-in]').click();
  ed1.root.querySelector('[data-plan-zoom-in]').click();
  check('item1: + twice is 156% (still a real value)', elText1(ed1.root, '[data-plan-zoom]') === '156%');
  ed1.root.querySelector('[data-plan-fit]').click();
  var svgFit1 = planSvg1(ed1.root);
  var vFit1 = viewOf1(svgFit1);
  check('item1: Fit re-fits the plan (100%, k back to the fitted scale)', elText1(ed1.root, '[data-plan-zoom]') === '100%' && Math.abs(vFit1.k - vFit1.fitK) < 0.001, 'k ' + vFit1.k + ' fitK ' + vFit1.fitK);

  // --- Wheel zoom is centred on the cursor: k changes, the model
  // point under the cursor stays put.
  var edW1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  var svgW1 = planSvg1(edW1.root);
  var vW0 = viewOf1(svgW1);
  var cxW = 400, cyW = 260;
  var mxW = (cxW - vW0.tx) / vW0.k, myW = (cyW - vW0.ty) / vW0.k;
  dispatch1(svgW1, 'wheel', { deltaY: -100, clientX: cxW, clientY: cyW });
  var vW1 = viewOf1(svgW1);
  var mxW1 = (cxW - vW1.tx) / vW1.k, myW1 = (cyW - vW1.ty) / vW1.k;
  check('item1: wheel zoom changes the scale (k grows on scroll up)', vW1.k > vW0.k + 0.5, 'k ' + vW0.k.toFixed(2) + ' -> ' + vW1.k.toFixed(2));
  check('item1: wheel zoom is centred on the cursor (model point under it stays put)', Math.abs(mxW1 - mxW) < 0.01 && Math.abs(myW1 - myW) < 0.01, 'model (' + mxW.toFixed(2) + ',' + myW.toFixed(2) + ') -> (' + mxW1.toFixed(2) + ',' + myW1.toFixed(2) + ')');
  check('item1: wheel zoom updates the readouts (112%)', elText1(edW1.root, '[data-plan-zoom]') === '112%', elText1(edW1.root, '[data-plan-zoom]'));

  // --- Pinch zoom (two-pointer): the scale follows the finger spread.
  var edP1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  var svgP1 = planSvg1(edP1.root);
  var vP0 = viewOf1(svgP1);
  dispatch1(svgP1, 'pointerdown', { pointerType: 'touch', pointerId: 1, button: 0, clientX: 350, clientY: 260 });
  dispatch1(svgP1, 'pointerdown', { pointerType: 'touch', pointerId: 2, button: 0, clientX: 450, clientY: 260 });
  dispatch1(svgP1, 'pointermove', { pointerType: 'touch', pointerId: 1, clientX: 300, clientY: 260 });
  dispatch1(svgP1, 'pointermove', { pointerType: 'touch', pointerId: 2, clientX: 500, clientY: 260 });
  var vP1 = viewOf1(svgP1);
  check('item1: pinch-out zooms in (k grows as the fingers spread)', vP1.k > vP0.k * 1.5, 'k ' + vP0.k.toFixed(2) + ' -> ' + vP1.k.toFixed(2));
  dispatch1(svgP1, 'pointerup', { pointerType: 'touch', pointerId: 1, clientX: 300, clientY: 260 });
  dispatch1(svgP1, 'pointerup', { pointerType: 'touch', pointerId: 2, clientX: 500, clientY: 260 });

  // --- Drag pan (empty grid + middle mouse): the drawing moves.
  var edD1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  var svgD1 = planSvg1(edD1.root);
  var vD0 = viewOf1(svgD1);
  // Empty grid above the building (model y ~2.8, above all walls).
  dispatch1(svgD1, 'pointerdown', { pointerType: 'mouse', pointerId: 11, button: 0, clientX: 60, clientY: 60 });
  dispatch1(svgD1, 'pointermove', { pointerType: 'mouse', pointerId: 11, button: 0, clientX: 110, clientY: 60 });
  dispatch1(svgD1, 'pointerup', { pointerType: 'mouse', pointerId: 11, button: 0, clientX: 110, clientY: 60 });
  var vD1 = viewOf1(svgD1);
  check('item1: drag on empty grid pans the drawing (tx moves with the drag)', Math.abs(vD1.tx - vD0.tx - 50) < 1 && Math.abs(vD1.ty - vD0.ty) < 1, 'tx ' + vD0.tx.toFixed(1) + ' -> ' + vD1.tx.toFixed(1));
  check('item1: the plan still draws after the pan', planHTML1(edD1.root).indexOf('pv-col') !== -1);
  var vM0 = viewOf1(svgD1);
  dispatch1(svgD1, 'pointerdown', { pointerType: 'mouse', pointerId: 12, button: 1, clientX: 400, clientY: 260 });
  dispatch1(svgD1, 'pointermove', { pointerType: 'mouse', pointerId: 12, button: 1, clientX: 370, clientY: 290 });
  dispatch1(svgD1, 'pointerup', { pointerType: 'mouse', pointerId: 12, button: 1, clientX: 370, clientY: 290 });
  var vM1 = viewOf1(svgD1);
  check('item1: middle-mouse drag pans too (tx/ty follow the drag)', Math.abs(vM1.tx - vM0.tx + 30) < 1 && Math.abs(vM1.ty - vM0.ty - 30) < 1, 'tx ' + vM0.tx.toFixed(1) + ' -> ' + vM1.tx.toFixed(1));

  // --- Fix 2: Fit fits in place, never navigates. The View
  // tab's Fit tool is removed (§3.16 — it duplicated the corner
  // control); Fit lives in the corner control now.
  // Removal Worker A (1 Jan 2027) — the View tab itself is gone,
  // so there is no tab to open; assert the tab and the ribbon Fit
  // tool are both absent, then exercise the corner Fit.
  var edV1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  var svgV1 = planSvg1(edV1.root);
  edV1.root.querySelector('[data-plan-zoom-in]').click();
  edV1.root.querySelector('[data-plan-zoom-in]').click();
  var navsBeforeV = edV1.navs.length;
  check('item1: no View tab on the editor', !edV1.root.querySelector('[data-wb-tab="View"]'));
  check('item1: View ribbon has no Fit tool (Fit lives in the corner control)', !edV1.root.querySelector('[data-wb-act="frame-view:fit"]'));
  var fitTool1 = edV1.root.querySelector('[data-plan-fit]');
  check('item1: corner Fit button is present', !!fitTool1);
  if (fitTool1) fitTool1.click();
  var vV1 = viewOf1(svgV1);
  check('item1: editor Fit fits the plan in place (100%, k back to fit)', elText1(edV1.root, '[data-plan-zoom]') === '100%' && Math.abs(vV1.k - vV1.fitK) < 0.001, 'zoom ' + elText1(edV1.root, '[data-plan-zoom]'));
  check('item1: editor Fit never navigates to /frame', edV1.navs.length === navsBeforeV && !edV1.navs.some(function (r) { return r.indexOf('/frame') !== -1; }), edV1.navs.join(' | '));
  check('item1: editor still shows the plan after Fit', !!planSvg1(edV1.root) && planHTML1(edV1.root).indexOf('pv-col') !== -1);

  // --- Fix 1: frame first load frames the model on the REAL
  // flagship data (live route), and Fit re-frames after a zoom.
  var fr1 = renderNav1('app/project/:id/frame', 'p-stageF-flag');
  var fSvg1 = fr1.root.querySelector('[data-frame]').querySelector('svg');
  var fb1 = frameBbox1(fSvg1 ? (fSvg1.innerHTML || '') : '', 800, 560);
  check('item1: frame first load frames the model (building fills the 800x560 canvas)', fb1.bbox[2] - fb1.bbox[0] > 500 && fb1.bbox[3] - fb1.bbox[1] > 400 && fb1.bbox[0] < 150 && fb1.bbox[1] < 100 && fb1.bbox[2] > 650 && fb1.bbox[3] > 450, 'bbox ' + fb1.bbox.join(','));
  check('item1: frame first load carries the 3D origin (Origin (0, 0, 0))', (fSvg1.innerHTML || '').indexOf('Origin (0, 0, 0)') !== -1 && (fSvg1.innerHTML || '').indexOf('a2s-f3-origin') !== -1);
  fr1.root.querySelector('[data-frame-zoom-in]').click();
  fr1.root.querySelector('[data-frame-zoom-in]').click();
  fr1.root.querySelector('[data-frame-fit]').click();
  var fb1b = frameBbox1(fSvg1 ? (fSvg1.innerHTML || '') : '', 800, 560);
  check('item1: frame Fit re-frames after zooming (100%, model fills again)', elText1(fr1.root, '[data-frame-zoom]') === '100%' && fb1b.bbox[2] - fb1b.bbox[0] > 500 && fb1b.bbox[3] - fb1b.bbox[1] > 400, 'zoom ' + elText1(fr1.root, '[data-frame-zoom]') + ' bbox ' + fb1b.bbox.join(','));

  // --- Fix 1 CSS: hint wraps (never truncated), cube clears the scrollbar.
  check('item1: frame controls wrap instead of truncating the hint', styleText1.indexOf('.a2s-frame-controls{position:absolute;left:12px;bottom:12px;z-index:5;display:flex;align-items:center;flex-wrap:wrap') !== -1 && styleText1.indexOf('.a2s-frame-hint{font-size:12px;color:#5B403D;white-space:nowrap}') === -1);
  check('item1: NavCube sits right:48px, clear of the sheet scrollbar (Defect 2 — right:28px + a 64px scene clipped the rotated cube at the viewport edge)', styleText1.indexOf('.a2s-navcube{position:absolute;top:12px;right:48px') !== -1);

  // --- Fix 3: the frame back bar returns to the exact editor state.
  var edFl1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  edFl1.root.querySelector('[data-floor="1"]').click();
  check('item1: editor on the 2nd floor shows plan:1 active', (edFl1.root.querySelector('[data-ws-tab="plan:1"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-selected') === 'true');
  var frBk1 = renderNav1('app/project/:id/frame', 'p-stageF-flag');
  var backLink1 = (frBk1.root.querySelector('.a2s-wb-back') || { querySelector: function () { return null; } }).querySelector('[data-wb-nav-editor]');
  check('item1: frame page carries a Back to Editor bar', !!frBk1.root.querySelector('.a2s-wb-back') && !!backLink1);
  if (backLink1) backLink1.click();
  check('item1: the frame back bar navigates to the editor', frBk1.navs.some(function (r) { return r.indexOf('/editor') !== -1; }), frBk1.navs.join(' | '));
  var edBk1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  check('item1: back restores the 2nd-floor tab (plan:1 active)', (edBk1.root.querySelector('[data-ws-tab="plan:1"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-selected') === 'true');

  // --- Fix 1/2 regression: a stray hand-drawn wall + columns far
  // from the building (the live failure) must not drag either fit.
  var strayBase = JSON.parse(JSON.stringify(A2S.store.getProject('p-stageF-flag')));
  strayBase.id = 'p-item1-stray';
  strayBase.overrides = strayBase.overrides || {};
  strayBase.overrides.addedWalls = { 0: [{ x1: 10, y1: -20, x2: 20, y2: -20 }] };
  strayBase.overrides.addedColumns = { 0: [{ id: 'CX1', x: 10, y: -20, size: [225, 225], status: 'new' }, { id: 'CX2', x: 20, y: -20, size: [225, 225], status: 'new' }] };
  A2S.store.saveProject(strayBase);
  var edS1 = renderNav1('app/project/:id/editor', 'p-item1-stray');
  var vS1 = viewOf1(planSvg1(edS1.root));
  check('item1: stray wall + columns at y=-20 do not move the plan fit (k/ty unchanged)', Math.abs(vS1.k - vF1.k) < 0.01 && Math.abs(vS1.ty - vF1.ty) < 1, 'clean k ' + vF1.k.toFixed(2) + ' ty ' + vF1.ty.toFixed(1) + ' vs stray k ' + vS1.k.toFixed(2) + ' ty ' + vS1.ty.toFixed(1));
  var frS1 = renderNav1('app/project/:id/frame', 'p-item1-stray');
  var fSvgS1 = frS1.root.querySelector('[data-frame]').querySelector('svg');
  var fbS1 = frameBbox1(fSvgS1 ? (fSvgS1.innerHTML || '') : '', 800, 560);
  check('item1: stray wall + columns at y=-20 do not shrink the frame fit (model still fills)', fbS1.bbox[2] - fbS1.bbox[0] > 500 && fbS1.bbox[3] - fbS1.bbox[1] > 400 && fbS1.bbox[0] < 150 && fbS1.bbox[1] < 100 && fbS1.bbox[2] > 650 && fbS1.bbox[3] > 450, 'bbox ' + fbS1.bbox.join(','));
  A2S.store.deleteProject('p-item1-stray');

  // --- DEFECT 1 (1 Jan live re-check): one bad coordinate in a
  // stored override must not blank the frame on the LIVE route.
  // Reproduced before the fix (see test/verify-frame.mjs): a single
  // non-finite / missing / non-numeric coordinate poisons the frame
  // fit (NaN scale, every polygon collapses to 0,0 — blank canvas,
  // origin at (0, 0), zoom/Fit changing only the % readout, no
  // error). The variants below are the ones that SURVIVE the
  // store's JSON round-trip, so they are what the live site can
  // actually hold: a moved column whose x key is missing (JSON
  // drops an undefined/NaN x — a drag stores movedColumns, and the
  // plan's toMetres divides by the live zoom k), and an added
  // column with no coordinates at all. Both go through
  // computeLayouts + the real frame route, like the owner's stored
  // flagship p-mybfeh5v-eguj01.
  var nanBase = JSON.parse(JSON.stringify(A2S.store.getProject('p-stageF-flag')));
  nanBase.id = 'p-defect1-nan';
  nanBase.overrides = nanBase.overrides || {};
  nanBase.overrides.movedColumns = { C1: { y: 4.95 } };
  A2S.store.saveProject(nanBase);
  var frN1 = renderNav1('app/project/:id/frame', 'p-defect1-nan');
  var fSvgN1 = frN1.root.querySelector('[data-frame]').querySelector('svg');
  var fbN1 = frameBbox1(fSvgN1 ? (fSvgN1.innerHTML || '') : '', 800, 560);
  check('defect1: a moved column with a missing x must not blank the frame on the live route (model still fills)', fbN1.bbox[2] - fbN1.bbox[0] > 500 && fbN1.bbox[3] - fbN1.bbox[1] > 400 && fbN1.bbox[0] < 150 && fbN1.bbox[1] < 100 && fbN1.bbox[2] > 650 && fbN1.bbox[3] > 450, 'bbox ' + fbN1.bbox.join(','));
  check('defect1: the 3D origin still draws at a real position with a bad column present', (fSvgN1.innerHTML || '').indexOf('Origin (0, 0, 0)') !== -1 && !/<circle[^>]*cx="0" cy="0"/.test(fSvgN1.innerHTML || ''), (fSvgN1.innerHTML || '').match(/<circle[^>]*cx="[^"]+" cy="[^"]+"/g) ? (fSvgN1.innerHTML || '').match(/<circle[^>]*cx="[^"]+" cy="[^"]+"/g)[0] : 'no origin circle');
  frN1.root.querySelector('[data-frame-zoom-in]').click();
  frN1.root.querySelector('[data-frame-zoom-in]').click();
  frN1.root.querySelector('[data-frame-fit]').click();
  var fbN1b = frameBbox1(fSvgN1 ? (fSvgN1.innerHTML || '') : '', 800, 560);
  check('defect1: Fit re-frames after zooming with a bad column present (100%, model fills again)', elText1(frN1.root, '[data-frame-zoom]') === '100%' && fbN1b.bbox[2] - fbN1b.bbox[0] > 500 && fbN1b.bbox[3] - fbN1b.bbox[1] > 400, 'zoom ' + elText1(frN1.root, '[data-frame-zoom]') + ' bbox ' + fbN1b.bbox.join(','));
  A2S.store.deleteProject('p-defect1-nan');
  var nanBase2 = JSON.parse(JSON.stringify(A2S.store.getProject('p-stageF-flag')));
  nanBase2.id = 'p-defect1-nan2';
  nanBase2.overrides = nanBase2.overrides || {};
  nanBase2.overrides.addedColumns = { 0: [{ id: 'CX9', size: [225, 225], status: 'new' }] };
  A2S.store.saveProject(nanBase2);
  var frN2 = renderNav1('app/project/:id/frame', 'p-defect1-nan2');
  var fSvgN2 = frN2.root.querySelector('[data-frame]').querySelector('svg');
  var fbN2 = frameBbox1(fSvgN2 ? (fSvgN2.innerHTML || '') : '', 800, 560);
  check('defect1: an added column with no coordinates must not blank the frame on the live route (model still fills)', fbN2.bbox[2] - fbN2.bbox[0] > 500 && fbN2.bbox[3] - fbN2.bbox[1] > 400 && fbN2.bbox[0] < 150 && fbN2.bbox[1] < 100 && fbN2.bbox[2] > 650 && fbN2.bbox[3] > 450, 'bbox ' + fbN2.bbox.join(','));
  check('defect1: the 3D origin still draws at a real position with a coordinate-less column present', (fSvgN2.innerHTML || '').indexOf('Origin (0, 0, 0)') !== -1 && !/<circle[^>]*cx="0" cy="0"/.test(fSvgN2.innerHTML || ''));
  A2S.store.deleteProject('p-defect1-nan2');

  // --- 390px: zoom control + readouts present, plan fitted, frame back bar present.
  globalThis.innerWidth = 390;
  var edPh1 = renderNav1('app/project/:id/editor', 'p-stageF-flag');
  check('item1: at 390px the editor keeps its zoom control + real zoom % + drawing plan', !!edPh1.root.querySelector('.a2s-plan-zoom') && /^\d+%$/.test(elText1(edPh1.root, '[data-plan-zoom]')) && planHTML1(edPh1.root).indexOf('pv-col') !== -1, elText1(edPh1.root, '[data-plan-zoom]'));
  check('item1: at 390px the origin marker is still labelled', planHTML1(edPh1.root).indexOf('Origin (0, 0)') !== -1);
  var frPh1 = renderNav1('app/project/:id/frame', 'p-stageF-flag');
  check('item1: at 390px the frame keeps its cube + controls + back bar', !!frPh1.root.querySelector('[data-navcube]') && !!frPh1.root.querySelector('[data-frame-fit]') && !!frPh1.root.querySelector('.a2s-wb-back'));
  delete globalThis.innerWidth;
}

console.log('\n== Stage 3 Item 2 (member click pop-up + finding 5 ribbon/tabs + finding 6 tree) ==');
{
  function renderNavP(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function elTextP(root, sel) { var el = root.querySelector(sel); return el ? (el.textContent || '') : ''; }
  function planSvgP(root) { return root.querySelector('[data-plan]'); }
  function planHTMLP(root) { var s = planSvgP(root); return s ? s.innerHTML : ''; }
  function viewOfP(svg) { var st = svg._a2sPlan || {}; return { k: st.k, tx: st.tx, ty: st.ty, fitK: st.fitK }; }
  function dispatchP(el, type, ev) {
    ev = ev || {};
    ev.target = ev.target || el; ev.currentTarget = el;
    if (!ev.preventDefault) ev.preventDefault = function () { ev._prevented = true; };
    if (!ev.stopPropagation) ev.stopPropagation = function () { ev._stopped = true; };
    (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
    return ev;
  }
  function keyP(k) {
    var ev = { key: k, target: bodyEl };
    (globalThis.document._listeners.keydown || []).slice().forEach(function (fn) { fn(ev); });
  }
  function tapP(svg, target, x, y) {
    dispatchP(svg, 'pointerdown', { target: target, pointerType: 'mouse', pointerId: 41, button: 0, clientX: x, clientY: y });
    dispatchP(svg, 'pointerup', { target: target, pointerType: 'mouse', pointerId: 41, button: 0, clientX: x, clientY: y });
  }
  // Fix round (defect 5, 1 Jan 2027) — taps go to the member's
  // REAL screen position, read off the rendered SVG. Geometric
  // picking resolves a tap from its coordinates, so the old
  // arbitrary (200,150)-style coords with a target element picked
  // whatever member sits at those coordinates, not the element
  // (the Moment Curves tap landed at the mirrored point for the
  // same reason). All SVG geometry is in INTERNAL (flipped)
  // render coordinates, so screen y is ty + iy*k — the mirror of
  // the model mapping (screenXY in the Stage F block).
  function screenP(svg, ix, iy) { var st = svg._a2sPlan || {}; return { x: (st.tx || 0) + ix * (st.k || 40), y: (st.ty || 0) + iy * (st.k || 40) }; }
  function lineMidP(el) { var l = el.querySelector('line'); if (!l) return null; var x1 = parseFloat(l.getAttribute('x1')), y1 = parseFloat(l.getAttribute('y1')), x2 = parseFloat(l.getAttribute('x2')), y2 = parseFloat(l.getAttribute('y2')); if (!isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) return null; return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }; }
  function beamMidP(svg, beamG) { var m = lineMidP(beamG); return m ? screenP(svg, m.x, m.y) : null; }
  function colCentreP(svg, colG) { var tr = colG.getAttribute('transform') || ''; var mm = /translate\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(tr); if (!mm) return null; return screenP(svg, parseFloat(mm[1]), parseFloat(mm[2])); }
  function rectCentreP(svg, el) { var x = parseFloat(el.getAttribute('x')), y = parseFloat(el.getAttribute('y')), w = parseFloat(el.getAttribute('width')), h = parseFloat(el.getAttribute('height')); if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) return null; return screenP(svg, x + w / 2, y + h / 2); }
  function roomCentreP(svg, polyEl) { var pts = (polyEl.getAttribute('points') || '').trim().split(/\s+/); var xs = [], ys = []; pts.forEach(function (p) { var c = p.split(','); if (c.length === 2) { xs.push(parseFloat(c[0])); ys.push(parseFloat(c[1])); } }); if (!xs.length) return null; var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys); return screenP(svg, (x0 + x1) / 2, (y0 + y1) / 2); }
  // The pop-up anchor the production code computes for a tap at
  // (ax, ay) in the stub (worksheet 800x520 — document has no
  // querySelector there, so the 800x520 estimates stand): side
  // right when ax+14+272 fits, left otherwise; top ay-28 unless
  // ay+150 runs past the bottom, then ay-312; clamped [8, 520] /
  // [8, 400]. Asserting the anchor against the tap point proves
  // the pop-up sits beside the click (not at a fixed spot).
  function anchorP(ax, ay) { var W = 272, H = 300, bw = 800, bh = 520; var side = (ax + 14 + W <= bw) ? 'right' : 'left'; var left = side === 'right' ? ax + 14 : ax - 14 - W; left = Math.max(8, Math.min(bw - W - 8, left)); var top = (ay + 150 > bh) ? ay - H - 12 : ay - 28; top = Math.max(8, Math.min(Math.max(8, bh - 120), top)); return { side: side, left: Math.round(left), top: Math.round(top) }; }
  // A beam whose midpoint screen position matches a predicate
  // (used for the edge-flip checks: a beam near the right edge /
  // near the bottom).
  function beamPointAtP(svg, pred) {
    var found = null;
    svg.querySelectorAll('[data-beam-id]').forEach(function (bg) {
      if (found) return;
      var m = lineMidP(bg);
      if (!m) return;
      var p = screenP(svg, m.x, m.y);
      if (pred(Math.round(p.x), Math.round(p.y))) found = { g: bg, x: Math.round(p.x), y: Math.round(p.y) };
    });
    return found;
  }
  function popElP(root) { return root.querySelector('[data-wb-member-pop]'); }
  // The stub leaves a parsed element's innerHTML empty, so the
  // pop-up's fields are read from the root render string: the
  // pop-up is the slice from its marker to the corner zoom control
  // that follows it in the worksheet (the panel card lives after
  // the worksheet, so it cannot leak into the slice).
  function popSliceP(root) {
    var h = root.innerHTML || '';
    var a = h.indexOf('a2s-member-pop');
    if (a === -1) return '';
    var b = h.indexOf('a2s-plan-zoom', a);
    return b === -1 ? h.slice(a) : h.slice(a, b);
  }
  function popSideP(root) { var p = popElP(root); return p ? p.getAttribute('data-wb-member-pop-side') : null; }
  function popStyleP(root) { var p = popElP(root); return p ? (p.getAttribute('style') || '') : ''; }
  function fabStyleP(html) {
    if (html.indexOf('data-wb-panel-open style="display:none"') !== -1) return 'none';
    if (html.indexOf('data-wb-panel-open style="display:inline-flex"') !== -1) return 'inline-flex';
    return '?';
  }
  function panelOpenP(root) { var p = root.querySelector('.a2s-wb-panel'); return !!p && p.className.indexOf('a2s-wb-panel-open') !== -1; }
  function docPointerdownP(target) {
    (globalThis.document._listeners.pointerdown || []).slice().forEach(function (fn) { fn({ target: target, preventDefault: function () {}, stopPropagation: function () {} }); });
  }
  var styleTextP = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleTextP += c.textContent || ''; });

  // --- Finding 4: the ruler strip no longer swallows top-edge taps.
  keyP('Escape');
  var edR = renderNavP('app/project/:id/editor', 'p-stageF-flag');
  check('item2: the ruler strip is pointer-transparent (top-edge beams stay tappable)', planHTMLP(edR.root).indexOf('pv-rulers" pointer-events="none"') !== -1, planHTMLP(edR.root).slice(0, 80));

  // --- Beam tap: a SMALL pop-up opens BESIDE the member.
  var svgB = planSvgP(edR.root);
  // B17 is the failing beam: its governing span carries midspan
  // moments, so the key line shows Midspan M + As req (B1's key
  // is a bare "Worst 0.95" — its worst span has no mid data).
  var beamG = svgB.querySelector('[data-beam-id="B17"]');
  var beamId = beamG.getAttribute('data-beam-id');
  // Tap B17's real midpoint (geometric picking: the coordinates
  // decide, not the target element).
  var beamMid = beamMidP(svgB, beamG);
  var beamTX = Math.round(beamMid.x), beamTY = Math.round(beamMid.y);
  tapP(svgB, beamG, beamTX, beamTY);
  var beamAnchor = anchorP(beamTX, beamTY);
  check('item2: tapping a beam opens the small member pop-up (not the big panel)', !!popElP(edR.root) && !panelOpenP(edR.root), 'pop ' + !!popElP(edR.root) + ' panel ' + panelOpenP(edR.root));
  check('item2: the pop-up anchors beside the click (' + beamAnchor.side + ' left ' + beamAnchor.left + ' top ' + beamAnchor.top + ' for a tap at ' + beamTX + ',' + beamTY + ')', popSideP(edR.root) === beamAnchor.side && popStyleP(edR.root).indexOf('left:' + beamAnchor.left + 'px') !== -1 && popStyleP(edR.root).indexOf('top:' + beamAnchor.top + 'px') !== -1, popSideP(edR.root) + ' / ' + popStyleP(edR.root));
  var sliceB = popSliceP(edR.root);
  check('item2: the beam pop-up shows only beam things (Section, Span, Midspan M, As req)', sliceB.indexOf('Beam ' + beamId) !== -1 && sliceB.indexOf('Section') !== -1 && sliceB.indexOf('Span') !== -1 && sliceB.indexOf('Midspan M') !== -1 && sliceB.indexOf('As req') !== -1, sliceB.slice(0, 120));
  check('item2: the beam pop-up has no irrelevant fields (no Riser, no Bearing, no Thickness)', sliceB.indexOf('Riser') === -1 && sliceB.indexOf('Bearing') === -1 && sliceB.indexOf('Thickness') === -1);
  check('item2: the beam pop-up shows data only — NO per-member edit form (Worker 7, A4/H3, 1 Jan 2027: Width/Depth fields + Apply/Cancel removed; the pop-up shows the section, the Fix-it path lives in the panel/modal)', sliceB.indexOf('data-edit=') === -1 && sliceB.indexOf('data-wb-apply-edit') === -1 && sliceB.indexOf('>Apply<') === -1 && sliceB.indexOf('>Cancel<') === -1 && sliceB.indexOf('Width (mm)') === -1 && sliceB.indexOf('Depth (mm)') === -1, sliceB.slice(0, 120));
  check('item2: the pop-up carries a status badge with an icon', sliceB.indexOf('a2s-verdict') !== -1 && sliceB.indexOf('material-symbols-outlined') !== -1);
  check('item2: the pop-up offers Full detail (the full inspector still exists)', sliceB.indexOf('data-wb-pop-detail') !== -1);
  check('item2: selecting a member does NOT auto-open the right panel (FAB stays visible)', !panelOpenP(edR.root) && fabStyleP(edR.root.innerHTML) === 'inline-flex', fabStyleP(edR.root.innerHTML));

  // --- Top-edge beam (finding 4): the beam nearest the top of the
  // canvas still opens the pop-up.
  var vB = viewOfP(planSvgP(edR.root));
  var topBeam = null, topY = Infinity;
  planHTMLP(edR.root).replace(/<g class="pv-beam" data-beam-id="([^"]+)"[^>]*>[\s\S]*?<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)"/g, function (m, id, x1, y1, x2, y2) {
    var sy = Math.min(parseFloat(y1), parseFloat(y2)) * vB.k + vB.ty;
    // Tap the MIDPOINT, not the endpoint: the endpoint sits on a
    // column joint, and the column wins that tie by design — the
    // midpoint is mid-span, so the tap reads as the beam.
    if (sy < topY) { topY = sy; topBeam = { id: id, x: (parseFloat(x1) + parseFloat(x2)) / 2 * vB.k + vB.tx, y: (parseFloat(y1) + parseFloat(y2)) / 2 * vB.k + vB.ty }; }
    return m;
  });
  check('item2: a top-edge beam exists to tap', !!topBeam && topY < 150, 'topY ' + Math.round(topY));
  if (topBeam) {
    var topG = planSvgP(edR.root).querySelector('[data-beam-id="' + topBeam.id + '"]');
    tapP(planSvgP(edR.root), topG, Math.round(topBeam.x), Math.round(topBeam.y));
    check('item2: tapping the top-edge beam opens its pop-up (finding 4)', !!popElP(edR.root) && popSliceP(edR.root).indexOf('Beam ' + topBeam.id) !== -1, 'top beam ' + topBeam.id + ' at y ' + Math.round(topBeam.y));
  }

  // --- Column tap: axial load + worst ratio, no beam fields.
  var colG = planSvgP(edR.root).querySelector('[data-col-id]');
  var colId = colG.getAttribute('data-col-id');
  // Tap the column's real centre (the <g> transform), not an
  // arbitrary point.
  var colPt = colCentreP(planSvgP(edR.root), colG);
  tapP(planSvgP(edR.root), colG, Math.round(colPt.x), Math.round(colPt.y));
  var sliceC = popSliceP(edR.root);
  check('item2: tapping a column opens its pop-up (Axial N, Section)', !!popElP(edR.root) && sliceC.indexOf('Column ' + colId) !== -1 && sliceC.indexOf('Axial N') !== -1 && sliceC.indexOf('Section') !== -1, sliceC.slice(0, 120));
  check('item2: the column pop-up has no beam fields (no Midspan M)', sliceC.indexOf('Midspan M') === -1);

  // --- Room tap: the slab pop-up (thickness + thickness select).
  // Not every room has a slab panel (GYM has none — it opens the
  // room pop-up instead), so tap rooms until one opens a slab.
  var sliceS = '';
  for (var riP = 0; riP < 12 && sliceS.indexOf('Slab S') === -1; riP++) {
    var roomGi = planSvgP(edR.root).querySelectorAll('[data-room-idx]')[riP];
    if (!roomGi) break;
    // Tap the room polygon's real bbox centre (geometric picking:
    // the coordinates decide), not an arbitrary point.
    var roomPt = roomCentreP(planSvgP(edR.root), roomGi);
    if (!roomPt) continue;
    tapP(planSvgP(edR.root), roomGi, Math.round(roomPt.x), Math.round(roomPt.y));
    sliceS = popSliceP(edR.root);
  }
  check('item2: tapping a room opens the slab pop-up (Slab + Thickness)', !!popElP(edR.root) && sliceS.indexOf('Slab S') !== -1 && sliceS.indexOf('Thickness') !== -1, sliceS.slice(0, 140));
  check('item2: the slab pop-up shows data only — NO thickness select to apply (Worker 7, A4/H3, 1 Jan 2027: the pop-up thickness edit is removed; the slab trial in the modal keeps wbApplySlabThickness)', sliceS.indexOf('data-edit=') === -1 && sliceS.indexOf('data-wb-pop-apply') === -1 && sliceS.indexOf('Thickness (mm)') === -1);

  // --- Wall tap: info-only pop-up (length + thickness + the note).
  // A wall whose line carries a beam reads as the beam (the tie
  // goes to the beam by design), so tap wall midpoints until one
  // opens a wall pop-up — like the room loop above.
  var sliceW = '';
  var wallTries = 0;
  for (var wiP = 0; wiP < 30 && (sliceW.indexOf('Wall') === -1 || sliceW.indexOf('Length') === -1); wiP++) {
    var wallG = planSvgP(edR.root).querySelectorAll('[data-wall-idx]')[wiP];
    if (!wallG) break;
    var wallMid = lineMidP(wallG);
    if (!wallMid) continue;
    var wallPt = screenP(planSvgP(edR.root), wallMid.x, wallMid.y);
    wallTries++;
    tapP(planSvgP(edR.root), wallG, Math.round(wallPt.x), Math.round(wallPt.y));
    sliceW = popSliceP(edR.root);
  }
  check('item2: tapping a wall opens its pop-up (Wall + Length)', !!popElP(edR.root) && sliceW.indexOf('Wall') !== -1 && sliceW.indexOf('Length') !== -1, sliceW.slice(0, 120));
  check('item2: the wall pop-up is info-only (no Apply, says it is not a designed member)', sliceW.indexOf('data-wb-apply-edit') === -1 && sliceW.indexOf('data-wb-pop-apply') === -1 && sliceW.indexOf('Not a designed member') !== -1);

  // --- Stair tap: the flagship's stair design is blocked (no
  // storey height entered), so the pop-up answers from the flight
  // geometry instead of the design run — the tap must still open.
  var stairG = planSvgP(edR.root).querySelector('[data-stair-idx]');
  // Tap the flight/landing rect's real centre.
  var stairPt = rectCentreP(planSvgP(edR.root), stairG);
  tapP(planSvgP(edR.root), stairG, Math.round(stairPt.x), Math.round(stairPt.y));
  var sliceSt = popSliceP(edR.root);
  check('item2: tapping a stair opens its pop-up even when the stair design is blocked (Stair + Run + storey-height note)', !!popElP(edR.root) && sliceSt.indexOf('Stair ST') !== -1 && sliceSt.indexOf('Run') !== -1 && sliceSt.indexOf('storey height') !== -1, sliceSt.slice(0, 140));
  check('item2: the blocked-stair pop-up shows data only — NO waist edit (Worker 7, A4/H3, 1 Jan 2027: the pop-up waist edit is removed)', sliceSt.indexOf('data-edit=') === -1 && sliceSt.indexOf('data-wb-pop-apply') === -1 && sliceSt.indexOf('Waist (mm)') === -1);
  // A designed stair (storey height set) shows the real figures.
  var stairBase = JSON.parse(JSON.stringify(A2S.store.getProject('p-stageF-flag')));
  stairBase.id = 'p-item2-stair';
  stairBase.analysis = stairBase.analysis || {};
  stairBase.analysis.designSettings = Object.assign({}, stairBase.analysis.designSettings, { storeyHeightMm: 3000, engineerName: 'B. K. Ayomide' });
  A2S.store.saveProject(stairBase);
  var edStP = renderNavP('app/project/:id/editor', 'p-item2-stair');
  var stairGP = planSvgP(edStP.root).querySelector('[data-stair-idx]');
  var stairPtP = rectCentreP(planSvgP(edStP.root), stairGP);
  tapP(planSvgP(edStP.root), stairGP, Math.round(stairPtP.x), Math.round(stairPtP.y));
  var sliceStP = popSliceP(edStP.root);
  check('item2: a designed stair pop-up shows Riser + Going + a worst ratio', !!popElP(edStP.root) && sliceStP.indexOf('Stair ST') !== -1 && sliceStP.indexOf('Riser') !== -1 && sliceStP.indexOf('Going') !== -1 && sliceStP.indexOf('Worst') !== -1, sliceStP.slice(0, 140));
  A2S.store.deleteProject('p-item2-stair');
  keyP('Escape');

  // --- Flipping: right edge flips left, bottom flips above. A
  // beam tap near the edge proves the anchor follows the click:
  // find a real beam midpoint in the flip zone (x > 514 flips
  // left, y > 370 flips above, in the stub's 800x520 worksheet).
  var flipR = beamPointAtP(planSvgP(edR.root), function (x, y) { return x >= 560 && y >= 80 && y <= 360; });
  if (flipR) {
    tapP(planSvgP(edR.root), flipR.g, flipR.x, flipR.y);
    var expR = anchorP(flipR.x, flipR.y);
    check('item2: near the right edge the pop-up flips to the left (left ' + expR.left + ' for a tap at ' + flipR.x + ',' + flipR.y + ')', popSideP(edR.root) === 'left' && expR.side === 'left' && popStyleP(edR.root).indexOf('left:' + expR.left + 'px') !== -1, popSideP(edR.root) + ' / ' + popStyleP(edR.root));
  } else {
    check('item2: near the right edge the pop-up flips to the left', false, 'no beam midpoint in the right-edge zone');
  }
  var flipB = beamPointAtP(planSvgP(edR.root), function (x, y) { return y >= 372 && x >= 80 && x <= 500; });
  if (flipB) {
    tapP(planSvgP(edR.root), flipB.g, flipB.x, flipB.y);
    var expB = anchorP(flipB.x, flipB.y);
    check('item2: near the bottom the pop-up flips above the click (top ' + expB.top + ' for a tap at ' + flipB.x + ',' + flipB.y + ')', expB.top === flipB.y - 312 && popStyleP(edR.root).indexOf('top:' + expB.top + 'px') !== -1, popStyleP(edR.root));
  } else {
    check('item2: near the bottom the pop-up flips above the click', false, 'no beam midpoint in the bottom zone');
  }

  // --- Moves to the newly selected member.
  tapP(planSvgP(edR.root), beamG, beamTX, beamTY);
  var sliceB2 = popSliceP(edR.root);
  tapP(planSvgP(edR.root), colG, Math.round(colPt.x), Math.round(colPt.y));
  check('item2: tapping another member moves the pop-up to it (beam -> column)', !!popElP(edR.root) && popSliceP(edR.root).indexOf('Column ' + colId) !== -1 && popSliceP(edR.root).indexOf('Beam ' + beamId) === -1, 'was beam ' + sliceB2.indexOf('Beam ' + beamId) !== -1);

  // --- Closes on click elsewhere (outside the pop-up and the plan).
  docPointerdownP(edR.root.querySelector('.a2s-ribbon'));
  check('item2: clicking elsewhere closes the pop-up (selection stays, no re-render)', !popElP(edR.root));

  // --- Close (X) closes the pop-up, no save: there is no staged
  // edit left to discard (Worker 7, A4/H3, 1 Jan 2027 — the
  // Cancel button is gone with the pop-up edit form; the X just
  // closes). No override is saved by opening and closing it.
  tapP(planSvgP(edR.root), beamG, beamTX, beamTY);
  check('item2: the pop-up has no edit input to stage (Worker 7, A4/H3)', !popElP(edR.root).querySelector('[data-edit]'));
  popElP(edR.root).querySelector('[data-wb-pop-close]').click();
  check('item2: Close (X) closes the pop-up and saves nothing (no override saved)', !popElP(edR.root) && !((A2S.store.getProject('p-stageF-flag').analysis.designOverrides || {}).beams || {})[('0:' + beamId)]);

  // --- Footings: pad click opens the same pop-up.
  var edFtP = renderNavP('app/project/:id/footings', 'p-stageF-flag');
  var padG = edFtP.root.querySelector('[data-wb-footing]');
  var padId = padG ? padG.getAttribute('data-wb-footing') : '';
  if (padG) padG.click();
  check('item2: tapping a footing pad opens the pop-up', !!popElP(edFtP.root), 'pad ' + padId);
  if (popElP(edFtP.root)) {
    check('item2: the footing pop-up has footing rows (Size, Bearing)', popElP(edFtP.root).querySelectorAll('.a2s-member-pop-row').length >= 4 && popElP(edFtP.root).querySelectorAll('.a2s-member-pop-head').length === 1, 'rows ' + popElP(edFtP.root).querySelectorAll('.a2s-member-pop-row').length);
    // A fresh render shows the same pop-up in the render string,
    // with the footing's real fields.
    var edFt2P = renderNavP('app/project/:id/footings', 'p-stageF-flag');
    var sliceF = (function () { var h = edFt2P.root.innerHTML || ''; var a = h.indexOf('a2s-member-pop'); return a === -1 ? '' : h.slice(a); })();
    check('item2: the footing pop-up shows the footing fields (Footing + Size + Bearing)', sliceF.indexOf('Footing ' + padId) !== -1 && sliceF.indexOf('Size') !== -1 && sliceF.indexOf('Bearing') !== -1, sliceF.slice(0, 120));
    keyP('Escape');
  }

  // --- Frame: a member tap opens the same pop-up (in place — the
  // frame never re-renders on selection, or the orbit would reset).
  // Defect 1 (1 Jan 2027): the tap dispatches with target = the svg
  // itself, at the column's real screen position — a real browser
  // delivers pointerup to the svg after pointer capture, never to
  // the polygon. The old test dispatched target = the polygon, so
  // e.target.closest() found the column and the test passed while
  // the live site did nothing. The column is the first whose
  // centroid is inside no other face (a covered centroid would
  // open the nearer member instead).
  // Follow-up round Worker 4 (A1/F2, 1 Jan 2027): the centroid
  // must also clear every other face's edge by 1px. A column
  // centre is a joint where a beam ends, so its centroid can sit
  // exactly on the beam's end edge — under the old fit 0.06px off
  // it (tap: column), under the new fit (slabs frame the fit) 0.02px
  // off it (tap: beam) — containment on a shared edge is rounding,
  // not a pick, and the picking code is untouched.
  function frDistToSegP(x, y, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var t = len2 > 0 ? ((x - x1) * dx + (y - y1) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
  }
  var edFrP = renderNavP('app/project/:id/frame', 'p-stageF-flag');
  var frSvgP = edFrP.root.querySelector('[data-frame]').querySelector('svg');
  function frInPolyP(x, y, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if ((yi > y) !== (yj > y)) { var xInt = xi + (y - yi) * (xj - xi) / (yj - yi); if (xInt > x) inside = !inside; }
    }
    return inside;
  }
  function frPolyPtsP(poly) {
    var nums = (poly.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
    var xy = [];
    for (var k = 0; k + 1 < nums.length; k += 2) xy.push([nums[k], nums[k + 1]]);
    return xy;
  }
  var frColP = null, frColCX = 300, frColCY = 200;
  (function () {
    var allP = frSvgP.querySelectorAll('polygon');
    outerFr: for (var ci = 0; ci < allP.length; ci++) {
      var cp = allP[ci];
      if (!cp.getAttribute('data-col-id') || cp.getAttribute('data-ghost') !== null) continue;
      var cpts = frPolyPtsP(cp);
      var cx = 0, cy = 0;
      cpts.forEach(function (p) { cx += p[0] / cpts.length; cy += p[1] / cpts.length; });
      for (var oi = 0; oi < allP.length; oi++) {
        if (oi === ci) continue;
        var opts = frPolyPtsP(allP[oi]);
        if (frInPolyP(cx, cy, opts)) continue outerFr;
        for (var ei = 0; ei < opts.length; ei++) {
          var ea = opts[ei], eb = opts[(ei + 1) % opts.length];
          if (frDistToSegP(cx, cy, ea[0], ea[1], eb[0], eb[1]) < 1) continue outerFr;
        }
      }
      frColP = cp; frColCX = cx; frColCY = cy;
      break;
    }
  })();
  var frColId = frColP ? frColP.getAttribute('data-col-id') : '';
  if (frColP) {
    dispatchP(frSvgP, 'pointerdown', { target: frSvgP, pointerType: 'mouse', pointerId: 42, button: 0, clientX: frColCX, clientY: frColCY });
    dispatchP(frSvgP, 'pointerup', { target: frSvgP, pointerType: 'mouse', pointerId: 42, button: 0, clientX: frColCX, clientY: frColCY });
  }
  check('item2: tapping a column in the 3D frame opens the member pop-up', !!popElP(edFrP.root), 'col ' + frColId);
  if (popElP(edFrP.root)) {
    check('item2: the frame pop-up is the column pop-up (rows + head present)', popElP(edFrP.root).querySelectorAll('.a2s-member-pop-row').length >= 4 && popElP(edFrP.root).querySelectorAll('.a2s-member-pop-head').length === 1, 'rows ' + popElP(edFrP.root).querySelectorAll('.a2s-member-pop-row').length);
    // A fresh frame render shows the same pop-up in the string
    // (slice ends at the navcube, before the panel card).
    var edFr2P = renderNavP('app/project/:id/frame', 'p-stageF-flag');
    var sliceFr = (function () { var h = edFr2P.root.innerHTML || ''; var a = h.indexOf('a2s-member-pop'); if (a === -1) return ''; var b = h.indexOf('a2s-navcube', a); return b === -1 ? h.slice(a) : h.slice(a, b); })();
    check('item2: the frame pop-up shows the column fields (Column + Axial N)', sliceFr.indexOf('Column ' + frColId) !== -1 && sliceFr.indexOf('Axial N') !== -1, sliceFr.slice(0, 120));
    keyP('Escape');
  }

  // --- Defect 1 (3D click-to-inspect, 1 Jan 2027): the frame tap
  // must open the pop-up for the member ACTUALLY tapped, of the
  // CORRECT type — a beam tap opens a beam, a slab tap opens a
  // slab, never a default column. Every tap dispatches with
  // target = the svg itself, at the member's real screen position
  // read off the rendered polygons — the same delivery a real
  // browser gives after pointer capture. (The verify-frame suite
  // covers the same picking at the frame3d level; this block
  // covers it through the live route, pop-up included.)
  function tapF(svg, x, y) {
    dispatchP(svg, 'pointerdown', { target: svg, pointerType: 'mouse', pointerId: 42, button: 0, clientX: x, clientY: y });
    dispatchP(svg, 'pointerup', { target: svg, pointerType: 'mouse', pointerId: 42, button: 0, clientX: x, clientY: y });
  }
  function polyF(poly) {
    var xy = frPolyPtsP(poly);
    var cx = 0, cy = 0;
    xy.forEach(function (p) { cx += p[0] / xy.length; cy += p[1] / xy.length; });
    return { pts: xy, cx: cx, cy: cy, colId: poly.getAttribute('data-col-id'), beamId: poly.getAttribute('data-beam-id'), fill: poly.getAttribute('fill') || '', ghost: poly.getAttribute('data-ghost') !== null };
  }
  function kindOfF(p) {
    if (p.colId) return 'column';
    if (p.beamId) return 'beam';
    if (p.fill === '#E5E7EB' || p.fill === '#CBD5E1') return 'slab';
    if (p.fill === '#93C5FD' || p.fill === '#2563EB') return 'stair';
    return 'other';
  }
  function winnerF(polys, x, y) {
    var w = null;
    polys.forEach(function (p) { if (!p.ghost && kindOfF(p) !== 'other' && frInPolyP(x, y, p.pts)) w = p; });
    return w;
  }
  function popTextF(root) {
    var pop = popElP(root);
    if (!pop) return '';
    var out = '';
    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) { out += n.textContent || ''; return; }
      (n.children || []).forEach(walk);
    })(pop);
    return out;
  }
  function popHeadF(root) {
    var pop = popElP(root);
    if (!pop) return '';
    var head = pop.querySelector('.a2s-member-pop-head');
    if (!head) return '';
    var out = '';
    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) { out += n.textContent || ''; return; }
      (n.children || []).forEach(walk);
    })(head);
    return out;
  }
  var edFrF = renderNavP('app/project/:id/frame', 'p-stageF-flag');
  var frSvgF = edFrF.root.querySelector('[data-frame]').querySelector('svg');
  var frPolysF = frSvgF.querySelectorAll('polygon').map(polyF);
  // Follow-up round Worker 4 (A1/F2, 1 Jan 2027): same 1px edge
  // clearance as the item2 column pick above — a column centre is
  // a joint where a beam ends, so its centroid can sit on the
  // beam's end edge (0.02px under the new fit) and the tap returns
  // the beam on rounding alone. Column points only; stair treads
  // are small and tightly packed, so their centroids legitimately
  // sit within 1px of a neighbouring tread's edge.
  function edgeClearF(p) {
    for (var i = 0; i < frPolysF.length; i++) {
      var q = frPolysF[i];
      if (q === p || q.ghost) continue;
      for (var j = 0; j < q.pts.length; j++) {
        var a = q.pts[j], b = q.pts[(j + 1) % q.pts.length];
        if (frDistToSegP(p.cx, p.cy, a[0], a[1], b[0], b[1]) < 1) return false;
      }
    }
    return true;
  }
  function tapPointF(kind) {
    for (var i = 0; i < frPolysF.length; i++) {
      var p = frPolysF[i];
      if (kindOfF(p) !== kind) continue;
      if (kind === 'slab' && p.fill !== '#E5E7EB') continue;
      if (kind === 'stair' && p.fill !== '#93C5FD') continue;
      if (winnerF(frPolysF, p.cx, p.cy) === p && (kind !== 'column' || edgeClearF(p))) return p;
    }
    return null;
  }
  var colPtF = tapPointF('column');
  check('defect1-frame: a column face exists whose centroid is not covered by a nearer face', !!colPtF);
  if (colPtF) {
    tapF(frSvgF, colPtF.cx, colPtF.cy);
    check('defect1-frame: tapping a column in 3D opens THAT column\'s pop-up (head + Axial N)', !!popElP(edFrF.root) && popHeadF(edFrF.root).indexOf('Column ' + colPtF.colId) !== -1 && popTextF(edFrF.root).indexOf('Axial N') !== -1, popHeadF(edFrF.root).slice(0, 80));
  }
  var beamPtF = tapPointF('beam');
  check('defect1-frame: a beam face exists whose centroid is not covered by a nearer face', !!beamPtF);
  if (beamPtF) {
    tapF(frSvgF, beamPtF.cx, beamPtF.cy);
    check('defect1-frame: tapping a beam in 3D opens THAT beam\'s pop-up (not a default column)', !!popElP(edFrF.root) && popHeadF(edFrF.root).indexOf('Beam ' + beamPtF.beamId) !== -1 && popHeadF(edFrF.root).indexOf('Column') === -1 && popTextF(edFrF.root).indexOf('Section') !== -1, popHeadF(edFrF.root).slice(0, 80));
  }
  // Slab: sample points across the slab-top strips until one opens
  // a slab pop-up. A strip centroid alone is not enough — the
  // strips span the whole floor plate, and a centroid can land in
  // the stairwell room or another room with no panel (then the tap
  // opens the room pop-up, or nothing, by design — the same as the
  // plan's room tap on a panel-less room). A grid over each strip
  // reaches the panelled rooms.
  var slabTxtF = '';
  var slabTapsF = 0;
  outerSlabF: for (var sj = 0; sj < frPolysF.length && slabTxtF.indexOf('Slab S') === -1; sj++) {
    var sq = frPolysF[sj];
    if (kindOfF(sq) !== 'slab' || sq.fill !== '#E5E7EB') continue;
    var sx0 = Math.min.apply(null, sq.pts.map(function (p) { return p[0]; }));
    var sx1 = Math.max.apply(null, sq.pts.map(function (p) { return p[0]; }));
    var sy0 = Math.min.apply(null, sq.pts.map(function (p) { return p[1]; }));
    var sy1 = Math.max.apply(null, sq.pts.map(function (p) { return p[1]; }));
    for (var gxF2 = 0; gxF2 <= 4 && slabTxtF.indexOf('Slab S') === -1; gxF2++) {
      for (var gyF2 = 0; gyF2 <= 2 && slabTxtF.indexOf('Slab S') === -1; gyF2++) {
        var pxF = sx0 + (sx1 - sx0) * (gxF2 + 0.5) / 5;
        var pyF = sy0 + (sy1 - sy0) * (gyF2 + 0.5) / 3;
        if (!frInPolyP(pxF, pyF, sq.pts)) continue;
        if (winnerF(frPolysF, pxF, pyF) !== sq) continue;
        slabTapsF++;
        tapF(frSvgF, pxF, pyF);
        slabTxtF = popTextF(edFrF.root);
        if (slabTapsF >= 40) break outerSlabF;
      }
    }
  }
  check('defect1-frame: tapping a slab in 3D opens the slab pop-up (Slab + Thickness)', !!popElP(edFrF.root) && slabTxtF.indexOf('Slab S') !== -1 && slabTxtF.indexOf('Thickness') !== -1, 'taps ' + slabTapsF + ' :: ' + slabTxtF.slice(0, 140));
  var stairPtF = tapPointF('stair');
  check('defect1-frame: a stair tread exists whose centroid is not covered by a nearer face', !!stairPtF);
  if (stairPtF) {
    tapF(frSvgF, stairPtF.cx, stairPtF.cy);
    check('defect1-frame: tapping a stair in 3D opens the stair pop-up (Stair ST + Run)', !!popElP(edFrF.root) && popTextF(edFrF.root).indexOf('Stair ST') !== -1 && popTextF(edFrF.root).indexOf('Run') !== -1, popTextF(edFrF.root).slice(0, 140));
  }
  // Moves to the next member, and closes on background.
  if (colPtF) {
    tapF(frSvgF, colPtF.cx, colPtF.cy);
    check('defect1-frame: tapping another member moves the pop-up to it (stair -> column)', !!popElP(edFrF.root) && popHeadF(edFrF.root).indexOf('Column ' + colPtF.colId) !== -1, popHeadF(edFrF.root).slice(0, 80));
  }
  var bgPtF = null;
  outerF: for (var gyF = 20; gyF <= 500; gyF += 20) {
    for (var gxF = 20; gxF <= 780; gxF += 20) {
      if (!winnerF(frPolysF, gxF, gyF)) { bgPtF = { x: gxF, y: gyF }; break outerF; }
    }
  }
  if (bgPtF) {
    tapF(frSvgF, bgPtF.x, bgPtF.y);
    check('defect1-frame: tapping empty 3D space closes the pop-up', !popElP(edFrF.root));
  } else {
    check('defect1-frame: tapping empty 3D space closes the pop-up', false, 'no empty canvas point found');
  }

  // --- Finding 5: ribbon tabs + tools wrap at laptop width, all
  // six tabs in the DOM, short tab labels, icon-only Run.
  check('item2: ribbon tabs do NOT wrap at <=899px (one line, nowrap + scroll — owner override of the wrap rule)', styleTextP.indexOf('.a2s-ribbon-tabs{flex-wrap:nowrap;overflow-x:auto') !== -1 || styleTextP.indexOf('.a2s-ribbon-tabs{display:flex;gap:2px;overflow-x:auto') !== -1);
  check('item2: ribbon tool rows do NOT wrap at <=899px (one line, nowrap + scroll)', styleTextP.indexOf('.a2s-ribbon-tools{flex-wrap:nowrap;overflow-x:auto') !== -1);
  globalThis.innerWidth = 546;
  var edLapP = renderNavP('app/project/:id/editor', 'p-stageF-flag');
  check('item2: at 546px all four ribbon tabs are in the DOM (Home, Model, Loads, Design — View removed, Export removed)', ['Home', 'Model', 'Loads', 'Design'].every(function (t) { return edLapP.root.querySelectorAll('[data-wb-tab]').length === 4 && edLapP.html.indexOf('>' + t + '<') !== -1; }), 'tabs ' + edLapP.root.querySelectorAll('[data-wb-tab]').length);
  // Worker 6 (C1/M2, 1 Jan 2027): the short drawing-tab label is
  // the word-form name now — 'First', not '2nd'.
  check('item2: at 546px the drawing tabs use short labels (Ground, First, 3D Frame)', edLapP.html.indexOf('a2s-tab-short') !== -1 && edLapP.html.indexOf('>Ground<') !== -1 && edLapP.html.indexOf('>First<') !== -1, edLapP.html.slice(edLapP.html.indexOf('a2s-tab-short') - 40, edLapP.html.indexOf('a2s-tab-short') + 60));
  check('item2: at 546px the plan is still drawn on first load', planHTMLP(edLapP.root).indexOf('pv-col') !== -1);
  check('item2: the Run button is icon-only at <=899px (command line gets the room)', styleTextP.indexOf('.a2s-wb-cmd-row .a2s-btn-label{display:none') !== -1);
  delete globalThis.innerWidth;

  // --- Phone 390px: the pop-up is a compact bottom sheet.
  check('item2: the pop-up becomes a compact bottom sheet at <=899px (fixed, bottom 0, max 42vh)', styleTextP.indexOf('@media(max-width:899px){.a2s-member-pop{position:fixed;left:0!important;right:0;top:auto!important;bottom:0') !== -1 && styleTextP.indexOf('max-height:42vh') !== -1);
  globalThis.innerWidth = 390;
  var edPhP = renderNavP('app/project/:id/editor', 'p-stageF-flag');
  var svgP = planSvgP(edPhP.root);
  var beamGP = svgP.querySelector('[data-beam-id]');
  // Tap the beam's real midpoint at the 390px fit (not an
  // arbitrary point — geometric picking resolves the tap from
  // its coordinates).
  var beamPtP = beamMidP(svgP, beamGP);
  tapP(svgP, beamGP, Math.round(beamPtP.x), Math.round(beamPtP.y));
  check('item2: at 390px tapping a beam opens the pop-up', !!popElP(edPhP.root), 'beam ' + (beamGP ? beamGP.getAttribute('data-beam-id') : '?'));
  check('item2: at 390px the plan is still drawn on first load', planHTMLP(edPhP.root).indexOf('pv-col') !== -1);
  delete globalThis.innerWidth;

  // --- Beam fix through the member modal Fix-it (Worker 7,
  // A4/H3, 1 Jan 2027 — the pop-up Apply is gone with the pop-up
  // edit form, so the same correction is proven through the
  // sanctioned path instead: pop-up -> Open full calculation ->
  // modal Fix-it "Deepen the beam by 50 mm". Same assertions as
  // before: the override is saved (name gate, audit) and the
  // design re-runs. A copy of the flagship, so the live fixture
  // stays untouched.
  var applyBase = JSON.parse(JSON.stringify(A2S.store.getProject('p-stageF-flag')));
  applyBase.id = 'p-item2-apply';
  applyBase.analysis = applyBase.analysis || {};
  applyBase.analysis.designSettings = Object.assign({}, applyBase.analysis.designSettings, { engineerName: 'B. K. Ayomide' });
  applyBase.analysis.designOverrides = {};
  A2S.store.saveProject(applyBase);
  var edApP = renderNavP('app/project/:id/editor', 'p-item2-apply');
  // B17 ground floor is the failing beam: 225 x 450 mm, so the
  // deepen-50 Fix-it takes it to 500 mm. The premise is asserted
  // off the pop-up itself, so a data change fails loudly here.
  var svgA = planSvgP(edApP.root);
  var beamGA = svgA.querySelector('[data-beam-id="B17"]');
  var beamIdA = 'B17';
  var beamPtA = beamMidP(svgA, beamGA);
  tapP(svgA, beamGA, Math.round(beamPtA.x), Math.round(beamPtA.y));
  var sliceAp = popSliceP(edApP.root);
  check('item2: the B17 pop-up shows the 225 x 450 mm premise (no edit form to deepen from)', !!popElP(edApP.root) && sliceAp.indexOf('225') !== -1 && sliceAp.indexOf('450 mm') !== -1 && sliceAp.indexOf('data-edit=') === -1, sliceAp.slice(0, 140));
  var depthWasA = 450, depthNewA = 500;
  // The pop-up has no Apply any more: go through Full detail /
  // Open full calculation into the member modal, and take the
  // one-tap Fix-it there.
  var edApT = renderNavP('app/project/:id/editor', 'p-item2-apply');
  edApT.root.querySelector('[data-wb-member="beam:0:B17"]').click();
  check('item2: tree row B17 navigates to Beams (Fix-it path)', edApT.navs.indexOf('#/app/project/p-item2-apply/beams') !== -1, edApT.navs.join(' | '));
  var bmAp = renderNavP('app/project/:id/beams', 'p-item2-apply');
  check('item2: the panel offers Open full calculation (Fix-it path)', !!bmAp.root.querySelector('[data-wb-open-member]'));
  // DD2 (2 Jan 2027) — the panel's "Open full calculation" now
  // goes to the member's Detail sheet (spec F), not the Checks
  // modal, so the modal is reached here by tapping the member's
  // row on the Checks page. The modal Fix-it path itself is
  // unchanged.
  bmAp.root.querySelector('[data-member="beam:0:B17"]').click();
  check('item2: the B17 member modal opens from its Checks row', openSheets().length === 1 && sheetHTML().indexOf('B17 — Beam') !== -1, 'sheets ' + openSheets().length);
  var fixBtnA = sheetEl() ? sheetEl().querySelector('[data-fix-id="deepen-50"]') : null;
  check('item2: the modal Fix-it "Deepen the beam by 50 mm" is offered for B17', !!fixBtnA && sheetHTML().indexOf('Deepen the beam by 50 mm') !== -1, fixBtnA ? 'button present' : '(none)');
  if (fixBtnA) fixBtnA.click();
  // The modal Fix-it applies synchronously; the deferred check
  // (300ms) asserts the saved override, the audit entry, and the
  // re-rendered pop-up with the new section.
  globalThis.__stagePopCheck = function () {
    var proj = A2S.store.getProject('p-item2-apply');
    var ov = (proj.analysis.designOverrides || {}).beams || {};
    check('item2: modal Fix-it saved the beam override (depth ' + depthNewA + ', engineer named)', !!(ov['0:' + beamIdA]) && ov['0:' + beamIdA].depthMm === depthNewA && ov['0:' + beamIdA].by === 'B. K. Ayomide', JSON.stringify(ov['0:' + beamIdA] || null));
    check('item2: modal Fix-it wrote an audit entry (Beam B17: Depth 450 mm → 500 mm)', ((proj.audit || []).some(function (a) { return (a.text || '').indexOf('Beam ' + beamIdA) !== -1 && (a.text || '').indexOf('Depth 450 mm') !== -1 && (a.text || '').indexOf('500 mm') !== -1; })), 'audit ' + (proj.audit || []).length);
    // The earlier deferred checks render other routes, and a page
    // change clears memberPop (the anchor belongs to its drawing)
    // — so re-tap the beam: the pop-up must show the new section.
    var edAp2P = renderNavP('app/project/:id/editor', 'p-item2-apply');
    var svgAp2 = planSvgP(edAp2P.root);
    var beamGAp2 = svgAp2.querySelector('[data-beam-id="' + beamIdA + '"]');
    var beamPtAp2 = beamMidP(svgAp2, beamGAp2);
    tapP(svgAp2, beamGAp2, Math.round(beamPtAp2.x), Math.round(beamPtAp2.y));
    var sliceA = popSliceP(edAp2P.root);
    check('item2: after the Fix-it a fresh tap shows the pop-up with the new section (' + depthNewA + ' mm)', !!popElP(edAp2P.root) && sliceA.indexOf('Beam ' + beamIdA) !== -1 && sliceA.indexOf('× ' + depthNewA + ' mm') !== -1, sliceA.slice(0, 140));
    closeTopSheet();
    A2S.store.deleteProject('p-item2-apply');
    keyP('Escape');
  };
}

console.log('\n== Stage 3 Item 3 (React Bits landing effects) ==');
{
  // The harness has no IntersectionObserver and no matchMedia, so
  // publicEffects.run() takes its no-IO fallback here (reveal all at
  // once, synchronously) — exactly the production fallback for a
  // browser without it. The stub leaves a parsed element's
  // textContent empty, so word presence is asserted off the root
  // render HTML string; counts and classes off querySelector.
  var fsP3 = require('fs');
  var mainCssP3 = fsP3.readFileSync('/home/hatch/workspace/arch2struct/mvp/css/main.css', 'utf8');
  var vpSrcP3 = fsP3.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-public.js', 'utf8');
  var vaSrcP3 = fsP3.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-app.js', 'utf8');
  var appSrcP3 = fsP3.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/app.js', 'utf8');

  // (a) SplitText rise — the landing hero carries the split hooks.
  var landP3 = renderRouteCtx('', null);
  var splitWordsP3 = landP3.root.querySelectorAll('.a2s-split-word');
  check('item3: landing hero h1 carries the split-reveal hook', landP3.html.indexOf('<h1 class="a2s-split">') !== -1);
  eq('item3: hero splits into 8 words', splitWordsP3.length, 8);
  ['Turn', 'an', 'architectural', 'plan', 'into', 'a', 'structural', 'design'].forEach(function (w) {
    check('item3: hero word "' + w + '" is present in the markup', landP3.html.indexOf('>' + w + '<') !== -1);
  });
  check('item3: first word delay is 0ms', splitWordsP3.length > 0 && (splitWordsP3[0].getAttribute('style') || '').indexOf('--a2s-d:0ms') !== -1);
  check('item3: last word delay is 630ms (7 x 90ms stagger)', splitWordsP3.length === 8 && (splitWordsP3[7].getAttribute('style') || '').indexOf('--a2s-d:630ms') !== -1);
  // Degradation: no inline hiding anywhere in the landing markup —
  // the hidden state lives only in CSS under .a2s-anim, added 60ms
  // after render (Worker 7, 1 Jan 2027, C4: the old html.a2s-js
  // gate hid the words at load, so the 200ms/45ms reveal ran
  // during load and was over before first paint).
  check('item3: landing markup carries no inline opacity/visibility hiding (degrades to visible text)', landP3.html.indexOf('opacity') === -1 && landP3.html.indexOf('visibility') === -1);
  check('item3: split hidden state is gated on .a2s-anim in the CSS', mainCssP3.indexOf('.a2s-anim .a2s-split-word') !== -1);
  check('item3: split animation is 400ms rise, transform/opacity only (Worker 7, C4: 200ms finished during load)', mainCssP3.indexOf('animation: a2s-split-in 400ms cubic-bezier(0.2,0,0,1)') !== -1 && mainCssP3.indexOf('@keyframes a2s-split-in') !== -1);

  // (b) ScrollReveal rise — every landing section + how-it-works steps.
  // Worker 7, 1 Jan 2027, C4: the old landing carried the reveal on
  // only the 4 how-it-works steps — the preview card, flagship
  // section, feature list and before/after had none, so scrolling
  // showed them fully formed. The retouch puts it on all 10
  // landing sections; the examples cards are gone with the route.
  // Worker 8, C4/N1, 1 Jan 2027: 10 -> 11 — the section head now
  // carries the reveal too; the reveal is 450 ms + 24 px (was
  // 200 ms + 16 px, too fast/small to perceive while scrolling).
  var landRevealsP3 = landP3.root.querySelectorAll('.a2s-reveal');
  eq('item3: every landing section carries the reveal class (11)', landRevealsP3.length, 11);
  var howP3 = renderRouteCtx('how', null);
  var howRevealsP3 = howP3.root.querySelectorAll('.a2s-reveal');
  // Worker 8, 1 Jan 2027 (all-pages retouch, D2): the How page is
  // now Stitch's six stage cards + three continuity cards, each
  // carrying the reveal — 9 reveals, not 6.
  eq('item3: how-it-works steps carry the reveal class (9)', howRevealsP3.length, 9);
  // The handlers call run() themselves; in this harness (no IO) every
  // reveal must already be visible — and a second run() changes nothing.
  check('item3: landing reveals are shown without IntersectionObserver', landP3.root.querySelectorAll('.a2s-in').length === 11);
  check('item3: how-it-works reveals are shown without IntersectionObserver', howP3.root.querySelectorAll('.a2s-in').length === 9);
  A2S.publicEffects.run(landP3.root);
  check('item3: run() is idempotent (second call adds nothing)', landP3.root.querySelectorAll('.a2s-in').length === 11);
  check('item3: reveal hidden state is gated on .a2s-anim in the CSS', mainCssP3.indexOf('.a2s-anim .a2s-reveal') !== -1);
  check('item3: reveal transition is 450ms + 24px, transform/opacity only (Worker 8, C4/N1, 1 Jan 2027: 200ms + 16px was too fast/small to see while scrolling)', mainCssP3.indexOf('transition: opacity 450ms cubic-bezier(0.2,0,0,1), transform 450ms cubic-bezier(0.2,0,0,1)') !== -1 && mainCssP3.indexOf('transform: translateY(24px)') !== -1);

  // (c) StarBorder sweep + (d) SpotlightCard glow — the CSS rules exist.
  // Worker 7, 1 Jan 2027, C4: the old sweep filled with
  // var(--primary-container) #B91C1C over the resting #93000B —
  // nearly the same red, invisible. The new sweep is a visible
  // light band crossing the button (vermilion wash on the white
  // secondary), travelling -130% to +130%.
  // Worker 8, C4/N1, 1 Jan 2027: the Worker 7 band still could not
  // be seen live — a 200 ms transient whose hover end state was
  // identical to rest. The band is now wider/stronger/slower
  // (500 ms) and the hover ends at the base hover colours (the
  // landing overrides that forced it back to rest are deleted);
  // the lift is 4 px via a rule that out-specifics the reveal
  // transform (the 2 px lift never fired on a revealed card);
  // the glow is 0.18 alpha (was 0.07).
  check('item3: CTA sweep rule exists (StarBorder adaptation)', mainCssP3.indexOf('.hero-cta .btn::before') !== -1 && mainCssP3.indexOf('translateX(-130%)') !== -1);
  check('item3: CTA sweep is a visible light band (not a near-identical red fill)', mainCssP3.indexOf('linear-gradient(105deg, transparent 30%, rgba(255,255,255,0.55) 50%, transparent 70%)') !== -1 && mainCssP3.indexOf('transition: transform 500ms cubic-bezier(0.2,0,0,1)') !== -1);
  check('item3: CTA press scale is 0.98 at 100ms', mainCssP3.indexOf('.hero-cta .btn:active:not(:disabled) { transform: scale(0.98); }') !== -1);
  check('item3: dashboard card hover lifts 4px with a vermilion border (SpotlightCard adaptation)', mainCssP3.indexOf('article.a2s-card[data-project]:hover') !== -1 && mainCssP3.indexOf('transform: translateY(-4px)') !== -1 && mainCssP3.indexOf('border-color: var(--primary);') !== -1 && mainCssP3.indexOf('.a2s-anim .a2s-reveal.a2s-in.a2s-land-card:hover') !== -1);
  check('item3: dashboard card glow is a visible vermilion radial gradient', mainCssP3.indexOf('radial-gradient(240px circle at var(--a2s-mx, 50%) var(--a2s-my, 50%), rgba(147, 0, 11, 0.18)') !== -1);
  check('item3: card rules add no drop shadow (Stitch zero-shadow rule)', mainCssP3.indexOf('article.a2s-card[data-project]') !== -1 && (mainCssP3.split('article.a2s-card[data-project]')[1] || '').slice(0, 400).indexOf('box-shadow') === -1);

  // (d) wiring — the dashboard render + run() mark each project card.
  var dashP3 = renderRouteCtx('app', null);
  var dashCardsP3 = dashP3.root.querySelectorAll('article.a2s-card[data-project]');
  check('item3: dashboard renders project cards to hover', dashCardsP3.length > 0, 'got ' + dashCardsP3.length);
  A2S.publicEffects.run(dashP3.root);
  var spottedP3 = 0, listenedP3 = 0;
  dashCardsP3.forEach(function (c) {
    if (c.getAttribute('data-a2s-spot') === '1') spottedP3++;
    if (c._listeners && (c._listeners.mousemove || []).length) listenedP3++;
  });
  eq('item3: every dashboard project card is marked for the spotlight', spottedP3, dashCardsP3.length);
  eq('item3: every dashboard project card has a mousemove listener', listenedP3, dashCardsP3.length);
  A2S.publicEffects.run(dashP3.root);
  check('item3: dashboard run() is idempotent (no duplicate listeners)', dashCardsP3.every(function (c) { return (c._listeners.mousemove || []).length === 1; }));

  // Reduced motion: every effect switches off in the CSS.
  // (Worker 7, 1 Jan 2027, C4: the selectors moved from html.a2s-js
  // to .a2s-anim with the gate, and the card rule now covers the
  // landing cards too.)
  var rmP3 = (mainCssP3.match(/@media \(prefers-reduced-motion: reduce\)/g) || []).length;
  check('item3: reduced-motion rules cover split + reveal + CTA + card', rmP3 >= 1 && mainCssP3.indexOf('.a2s-anim .a2s-split-word { opacity: 1; transform: none; animation: none; }') !== -1 && mainCssP3.indexOf('article.a2s-card[data-project]::before, .a2s-land-card::before { display: none; }') !== -1, 'reduced-motion blocks: ' + rmP3);

  // No React anywhere in the pushed surface: no React import, no
  // hooks, no JSX runtime, no shadcn install. The only "React" text
  // allowed is the credit comments naming the adapted components.
  ['views-public.js', 'app.js'].forEach(function (f) {
    var src = f === 'app.js' ? appSrcP3 : vpSrcP3;
    check('item3: no React code in ' + f, src.indexOf("from 'react'") === -1 && src.indexOf('require(\'react') === -1 && src.indexOf('useState') === -1 && src.indexOf('React.createElement') === -1 && src.indexOf('jsx-runtime') === -1, f);
  });
  check('item3: no React dependency in the CSS (no import, no package reference)', mainCssP3.indexOf('@import') === -1 && mainCssP3.indexOf('node_modules') === -1 && mainCssP3.indexOf('from \'react\'') === -1);
  check('item3: CSS credit header names React Bits as the source', mainCssP3.indexOf('React Bits landing effects (Stage 3 Item 3)') !== -1);
  check('item3: credit comments name all four adapted components', vpSrcP3.indexOf('SplitText') !== -1 && vpSrcP3.indexOf('ScrollReveal') !== -1 && vpSrcP3.indexOf('StarBorder') !== -1 && vpSrcP3.indexOf('SpotlightCard') !== -1);
  check('item3: credit comments cite the react-bits repo paths', vpSrcP3.indexOf('src/content/TextAnimations/SplitText/SplitText.jsx') !== -1 && vpSrcP3.indexOf('src/content/TextAnimations/ScrollReveal/ScrollReveal.jsx') !== -1 && vpSrcP3.indexOf('src/content/Animations/StarBorder/StarBorder.jsx') !== -1 && vpSrcP3.indexOf('src/content/Components/SpotlightCard/SpotlightCard.jsx') !== -1);
  check('item3: no workspace file carries a landing-effect class', (function () {
    var edP3 = renderRouteCtx('app/project/:id/editor', 'p-flag');
    return edP3.html.indexOf('a2s-split') === -1 && edP3.html.indexOf('a2s-reveal') === -1 && edP3.html.indexOf('a2s-spot') === -1;
  })());
  check('item3: views-app.js carries no landing-effect code', vaSrcP3.indexOf('a2s-split') === -1 && vaSrcP3.indexOf('a2s-reveal') === -1 && vaSrcP3.indexOf('publicEffects') === -1);
}

console.log('\n== Stage 3 Item 4 (Push 3: mobile screens re-skin + finding 7) ==');
{
  function renderNav4(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); }, store: A2S.store };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function renderPublic4(route) {
    return renderNav4(route, null);
  }
  // --- The CSS cascade resolver: the check Stage 3b lacked, which
  // is exactly how finding 7 slipped through (the Push 2 harness
  // asserted the nav markup + the CSS string existed, never which
  // rule wins the cascade at 390px). It parses a stylesheet into
  // ordered rules (media condition + selector + declarations) and
  // returns the last value of a property that applies at the given
  // width for an exact selector (equal-specificity pairs only —
  // which is what every finding-7 pair is).
  function cascadeProp4(css, selector, width, prop) {
    // A real stylesheet has comments — strip them first (the Item 3
    // comment in main.css carries {opacity: 0, y: 40} in its text,
    // which would otherwise unbalance the brace counting below).
    css = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
    function parseRules(text, media) {
      let j = 0;
      while (j < text.length) {
        while (j < text.length && /[\s;]/.test(text[j])) j++;
        if (j >= text.length) break;
        if (text.indexOf('@media', j) === j) {
          const paren = text.indexOf('(', j);
          let cond, brace;
          if (paren === -1) { cond = 'print'; brace = text.indexOf('{', j); }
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
    const re = new RegExp(prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^;}\\s]+)');
    rules.forEach(function (r) {
      if (r.sel !== selector) return;
      if (!applies(r.media, width)) return;
      const m = re.exec(r.decls);
      if (m) win = m[1];
    });
    return win;
  }

  const fs4 = require('fs');
  const mainCss4 = fs4.readFileSync('/home/hatch/workspace/arch2struct/mvp/css/main.css', 'utf8');
  let styleText4 = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleText4 += c.textContent || ''; });

  // --- 1. Finding 7 root cause: the cascade at 390px vs 1280px.
  // Every pair that was broken by the later bare display:none now
  // resolves the right way at both widths.
  eq('item4: cascade at 390px — bottom nav shows (grid)', cascadeProp4(styleText4, '.a2s-wb-mnav', 390, 'display'), 'grid');
  eq('item4: cascade at 1280px — bottom nav hides (none)', cascadeProp4(styleText4, '.a2s-wb-mnav', 1280, 'display'), 'none');
  eq('item4: cascade at 390px — back-link top bar shows', cascadeProp4(styleText4, '.a2s-topbar-back', 390, 'display'), 'inline-flex');
  eq('item4: cascade at 1280px — back-link top bar hides', cascadeProp4(styleText4, '.a2s-topbar-back', 1280, 'display'), 'none');
  eq('item4: cascade at 390px — compact role control shows', cascadeProp4(styleText4, '.a2s-role-toggle-m', 390, 'display'), 'inline-flex');
  eq('item4: cascade at 1280px — compact role control hides', cascadeProp4(styleText4, '.a2s-role-toggle-m', 1280, 'display'), 'none');
  eq('item4: cascade at 390px — desktop logo hides', cascadeProp4(styleText4, '.a2s-topbar .a2s-logo', 390, 'display'), 'none');
  eq('item4: cascade at 1280px — desktop logo shows', cascadeProp4(styleText4, '.a2s-topbar .a2s-logo', 1280, 'display'), 'inline-flex');
  eq('item4: cascade at 390px — drawing tabs carry their short labels', cascadeProp4(styleText4, '.a2s-tab-short', 390, 'display'), 'inline');
  eq('item4: cascade at 1280px — drawing tabs hide their short labels', cascadeProp4(styleText4, '.a2s-tab-short', 1280, 'display'), 'none');
  eq('item4: cascade at 390px — worksheet FAIL badge shows', cascadeProp4(styleText4, '.a2s-ws-fail', 390, 'display'), 'inline');
  eq('item4: cascade at 1280px — worksheet FAIL badge hides', cascadeProp4(styleText4, '.a2s-ws-fail', 1280, 'display'), 'none');
  // The shared (non-project) nav in main.css resolves the same way.
  eq('item4: cascade at 390px — shared mobile nav shows (grid)', cascadeProp4(mainCss4, '.a2s-mnav', 390, 'display'), 'grid');
  eq('item4: cascade at 1280px — shared mobile nav hides (none)', cascadeProp4(mainCss4, '.a2s-mnav', 1280, 'display'), 'none');
  // Removal Worker A (1 Jan 2027, §3.1) — the retired .bottombar
  // and the phone Dashboard button (.topbar-dash) are gone
  // entirely, markup and CSS, so the cascade lookup finds no
  // rule at all (null), not a hiding rule.
  check('item4: cascade at 390px — retired .bottombar rule is gone', cascadeProp4(mainCss4, '.bottombar', 390, 'display') === null);
  check('item4: cascade at 390px — retired .topbar-dash rule is gone', cascadeProp4(mainCss4, '.topbar-dash', 390, 'display') === null);
  check('item4: cascade at 1280px — retired .topbar-dash rule is gone', cascadeProp4(mainCss4, '.topbar-dash', 1280, 'display') === null);

  // --- 2. Sheets/modals are compact (42vh) at 390px — the Item 2
  // member pop-up is the size reference for every sheet.
  ['.a2s-sheet', '.a2s-sheet-drawer', '.a2s-editor-panel', '.a2s-wb-panel', '.a2s-wb-panel.a2s-wb-panel-tall', '.a2s-member-pop'].forEach(function (sel) {
    eq('item4: sheet cap at 390px — ' + sel + ' is 42vh', cascadeProp4(styleText4, sel, 390, 'max-height'), '42vh');
  });
  eq('item4: sheet cap at 390px — site modal is a 42vh bottom sheet', cascadeProp4(mainCss4, '.modal', 390, 'max-height'), '42vh');
  check('item4: no phone rule still caps a sheet at 88/92/62/50vh', (function () {
    // Scan only the max-width:899px blocks for the old tall caps.
    const blocks = styleText4.match(/@media\(max-width:899px\)\{[\s\S]*?\}\}/g) || [];
    return !blocks.some(function (b) { return /max-height:(88|92|62|50)vh/.test(b); });
  })());

  // --- 3. Bottom nav on every APP route at 390px (five stages,
  // icons, Report swaps in for Detail on report routes) — and NO
  // bottom nav on any PUBLIC route (Worker D3, 1 Jan 2027, D3:
  // the nav belongs to the app only; the old pins asserted the
  // 5-stage nav on the public routes too, now flipped).
  // p-flag was deleted by the Dashboard block — build a fresh
  // flagship clone for this block (same test settings as the earlier
  // member blocks), and delete it at the end of the block.
  const flag4 = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  flag4.id = 'p-item4-flag'; delete flag4.builtin;
  const st4 = A2S.analysis.defaultSettings(3);
  st4.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  st4.stairUse = 'shared-stair';
  st4.roof = { deadBuildUp: 4.6, access: false };
  flag4.analysis = { settings: st4 };
  A2S.store.saveProject(flag4);
  globalThis.innerWidth = 390;
  // Worker 7, 1 Jan 2027: 'examples' is gone (owner decision).
  const publicRoutes4 = ['', 'how', 'faq'];
  publicRoutes4.forEach(function (r) {
    const out = renderPublic4(r);
    const items4 = out.root.querySelectorAll('.a2s-mnav-item');
    check('item4: NO nav on public route "' + (r || 'landing') + '" at 390px (D3 — nav belongs to the app only)', items4.length === 0 && out.root.querySelectorAll('[data-wb-mnav]').length === 0 && out.html.indexOf('a2s-mnav') === -1, 'items=' + items4.length);
  });
  const appRoutes4 = ['app', 'app/new', 'app/settings', 'app/import'];
  appRoutes4.forEach(function (r) {
    const out = renderNav4(r, null);
    check('item4: nav on app route "' + r + '" at 390px (5 stages)', out.root.querySelectorAll('.a2s-mnav-item').length === 5);
  });
  const projectRoutes4 = ['editor', 'frame', 'loads', 'beams', 'columns', 'slabs', 'footings', 'lateral', 'stairs', 'roof', 'detailing', 'report', 'export', 'issue'];
  const reportRoutes4 = ['report', 'export', 'issue'];
  projectRoutes4.forEach(function (r) {
    const out = renderNav4('app/project/:id/' + r, 'p-item4-flag');
    const isReport = reportRoutes4.indexOf(r) !== -1;
    check('item4: nav on project route "' + r + '" at 390px (5 stages' + (isReport ? ', Report swaps in for Detail' : '') + ')',
      out.root.querySelectorAll('.a2s-wb-mnav-item').length === 5 &&
      (!!out.root.querySelector('[data-wb-mnav="report"]')) === isReport &&
      (!!out.root.querySelector('[data-wb-mnav="detail"]')) === !isReport);
  });
  // Project scoping (1 Jan 2027) — the no-project nav NEVER
  // auto-opens anything: there is no [data-mnav-example] button any
  // more, the stage items are plain links to the bare stage routes,
  // and a bare route with no open project renders the empty state
  // (no flagship data, no navigation to a project). The project
  // routes rendered above set the open record, so clear it first —
  // that is the "never opened anything" state.
  {
    A2S.store.clearOpenProjectId();
    const outNoProj = renderNav4('app/checks', null);
    check('scoping: nav with no project has no auto-open example button', outNoProj.root.querySelectorAll('[data-mnav-example]').length === 0);
    check('scoping: bare Checks route with no project open shows the empty state, not a project', outNoProj.html.indexOf('No project open') !== -1 && outNoProj.navs.length === 0);
    check('scoping: empty state carries no flagship data (no name, no 74/91 counts, no FAIL)', outNoProj.html.indexOf('2-Storey') === -1 && outNoProj.html.indexOf('Apartment Block') === -1 && outNoProj.html.indexOf('74 cols') === -1 && outNoProj.html.indexOf('91 beams') === -1 && outNoProj.html.indexOf('FAIL') === -1);
    check('scoping: empty state offers Projects + the flagship example as an explicit choice', outNoProj.html.indexOf('href="#/app">Open Projects</a>') !== -1 && !!outNoProj.root.querySelector('[data-act="open-flagship"]'));
  }

  // --- 4. Dashboard mobile re-skin: header, live search, real counts.
  const dash4 = renderNav4('app', null);
  // Removal Worker A (1 Jan 2027, §3.6) — the mobile dashboard
  // header is the Projects logo only; the Import and + New
  // duplicates are gone (they live in the desktop row, one tap
  // away in the bottom nav).
  check('item4: dashboard mobile header (Projects logo only, no Import / + New duplicates)', dash4.html.indexOf('a2s-m-head') !== -1 && dash4.html.indexOf('>Projects<') !== -1 && (function () { var h = dash4.html.slice(dash4.html.indexOf('a2s-m-head'), dash4.html.indexOf('a2s-m-dash-top')); return h.indexOf('Import') === -1 && h.indexOf('+ New') === -1; })());
  check('item4: dashboard mobile search input', !!dash4.root.querySelector('[data-m-dash-search]'));
  check('item4: dashboard card counts are real layout figures (74 cols · 91 beams · 27.1 × 9.01 m)', dash4.html.indexOf('74 cols · 91 beams · 27.1 × 9.01 m') !== -1);
  check('item4: dashboard shows no Stitch fake figures', dash4.html.indexOf('48/48 Pass') === -1 && dash4.html.indexOf('91 spans') === -1);
  {
    const search4 = dash4.root.querySelector('[data-m-dash-search]');
    search4.value = 'zzzz-no-such-project';
    (search4._listeners.input || []).forEach(function (fn) { fn({ target: search4 }); });
    const cards4 = dash4.root.querySelectorAll('[data-project]');
    check('item4: dashboard search hides non-matching cards', cards4.length > 0 && cards4.every(function (c) { return c.style.display === 'none'; }));
    search4.value = '';
    (search4._listeners.input || []).forEach(function (fn) { fn({ target: search4 }); });
    check('item4: dashboard search restores the cards on clear', dash4.root.querySelectorAll('[data-project]').every(function (c) { return c.style.display !== 'none'; }));
  }
  check('item4: dashboard Projects stage is active', (dash4.root.querySelector('[data-wb-mnav="projects"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-current') === 'page');

  // --- 5. Wizard + settings + import mobile re-skins.
  const wiz4 = renderNav4('app/new', null);
  // Removal Worker A (1 Jan 2027, §3.7) — the wizard mobile
  // header is back + New Project; the "Try sample" duplicate is
  // gone (the card's "Try the flagship example" stays).
  check('item4: wizard mobile header (back + New Project, no Try sample)', wiz4.html.indexOf('a2s-m-head') !== -1 && wiz4.html.indexOf('>New Project<') !== -1 && wiz4.html.indexOf('Try sample') === -1);
  const set4 = renderNav4('app/settings', null);
  check('item4: settings mobile header (Settings + Reset) + no-account note', set4.html.indexOf('a2s-m-head') !== -1 && set4.html.indexOf('data-act="reset"') !== -1 && set4.html.indexOf('No account or sign-in required') !== -1);
  // Removal Worker A (1 Jan 2027, §3.9) — the Room weights
  // section is gone from Settings, so only the Saved defaults
  // grid uses the 2-col compact grid now.
  check('item4: settings defaults use the 2-col compact grid (room weights removed)', (set4.html.match(/a2s-m-set-grid/g) || []).length === 1);
  check('item4: settings Settings stage is active', (set4.root.querySelector('[data-wb-mnav="settings"]') || { getAttribute: function () { return ''; } }).getAttribute('aria-current') === 'page');
  // Reset flow (async confirm): change a default off-standard, Reset,
  // confirm, then the deferred check reads the saved value back.
  // The change lives in the route's local prefs until Save, so the
  // held value is read off the SAME root after the change dispatch
  // (a fresh render would read the store's still-old value).
  const maxSpan4 = set4.root.querySelector('[data-pref="maxSpan"]');
  maxSpan4.value = '7';
  (maxSpan4._listeners.change || []).forEach(function (fn) { fn(); });
  check('item4: settings change to 7.0 m is held before the reset', (set4.root.querySelector('[data-pref="maxSpan"]') || { value: '' }).value === '7');
  set4.root.querySelector('[data-act="reset"]').click();
  const confirm4 = (bodyEl.children || []).filter(function (c) { return c.className && c.className.indexOf('a2s-confirm-overlay') !== -1; });
  check('item4: Reset asks for confirmation', confirm4.length === 1);
  const setToasts4 = set4.toasts;
  if (confirm4.length) confirm4[confirm4.length - 1].querySelector('[data-act="ok"]').click();
  globalThis.__item4Check = function () {
    const set4c = renderNav4('app/settings', null);
    check('item4: Reset restores the BS 8110 standard (max span 6.0 m)', (set4c.root.querySelector('[data-pref="maxSpan"]') || { value: '' }).value === '6');
    check('item4: Reset toasts the standard', setToasts4.some(function (t) { return t.indexOf('Settings reset to the BS 8110 standards') !== -1; }));
  };

  // --- 6. Checks routes: the mobile KPI strip is real, never Stitch.
  const beams4 = renderNav4('app/project/:id/beams', 'p-item4-flag');
  // DD5 (2 Jan 2027) — the count chips are gone from the mobile
  // strip; each kind's count lives in that kind's own page
  // summary line (the status bar carries the same counts on the
  // editor page). The strip keeps the Transfer chip and the
  // Failures button.
  check('item4: per-kind pass count lives in the Beams page summary (Beams: N of 91 pass)', /Beams: \d+ of 91 pass/.test(beams4.html));
  var cols4 = renderNav4('app/project/:id/columns', 'p-item4-flag');
  check('item4: per-kind pass count lives in the Columns page summary (Columns: N of 74 pass)', /Columns: \d+ of 74 pass/.test(cols4.html));
  check('item4: mobile strip carries no count chips (Transfer + Failures only)', (function () {
    var s = beams4.html.slice(beams4.html.indexOf('a2s-m-checks'));
    s = s.slice(0, s.indexOf('</div>'));
    return s.indexOf('Beams ') === -1 && s.indexOf('Cols ') === -1 && s.indexOf('Transfer ') !== -1;
  })());
  check('item4: beams strip shows the real unresolved transfer load', /Transfer [\d.]+ kN/.test(beams4.html));
  check('item4: beams strip shows the real fail count as a Failures-sheet button', /✗ \d+ FAIL/.test(beams4.html) && !!beams4.root.querySelector('[data-wb-act="failures-sheet"]'));
  check('item4: beams strip carries no Stitch fake (no 4049.9, no 0.95·fy = 437 in the strip itself)', (function () {
    // The 0.95·fy = 437 string also appears in the app's own
    // pre-existing 1997-edition design-stress note on this route
    // (the open 30 Dec question — not a Stitch trace label, and
    // not something this push changes), so the scan is scoped to
    // the strip itself, not the whole page.
    const i = beams4.html.indexOf('a2s-m-checks');
    const strip = i === -1 ? '' : beams4.html.slice(i, i + 500);
    return strip.indexOf('4049.9') === -1 && strip.indexOf('0.95·fy = 437') === -1;
  })());
  const loads4 = renderNav4('app/project/:id/loads', 'p-item4-flag');
  check('item4: loads route carries the same mobile strip', loads4.html.indexOf('a2s-m-checks') !== -1);
  const slabs4 = renderNav4('app/project/:id/slabs', 'p-item4-flag');
  check('item4: slabs route carries the same mobile strip', slabs4.html.indexOf('a2s-m-checks') !== -1);

  // --- 7. Report / export: the mobile proposal banner is real.
  const rep4 = renderNav4('app/project/:id/report', 'p-item4-flag');
  check('item4: report banner (PROPOSAL ONLY · N FAIL · N kN UNRESOLVED, real)', /PROPOSAL ONLY · ✗ \d+ FAIL · [\d.]+ kN UNRESOLVED/.test(rep4.html));
  check('item4: report banner carries no Stitch fake (no 4049.9, no 3892.86, no 8633.13)', rep4.html.indexOf('4049.9') === -1 && rep4.html.indexOf('3892.86') === -1 && rep4.html.indexOf('8633.13') === -1);
  const exp4 = renderNav4('app/project/:id/export', 'p-item4-flag');
  check('item4: export route carries the banner + full-width download buttons', exp4.html.indexOf('a2s-m-banner') !== -1 && exp4.html.indexOf('a2s-m-export-card') !== -1);

  // --- 8. Detailing: the mobile section card is gone (§3.31 — it
  // duplicated the row); the sheet still lives in the modal (bar
  // marks stay off the page).
  const det4 = renderNav4('app/project/:id/detailing', 'p-item4-flag');
  check('item4: detailing mobile section card gone', det4.html.indexOf('a2s-m-detail-card') === -1 && det4.html.indexOf('Open full sheet') === -1);
  // DD1 (2 Jan 2027, spec B plain-short) — the one inline section
  // preview is GONE: the long version lives behind an explicit tap
  // and the sheet moved to its one home (the member's own row).
  // This replaces the old "exactly one section inline" pin (not
  // deleted: zero previews on the page, and the short summary leads).
  check('item4: detailing draws NO section inline (DD1 plain-short — the sheet lives on its member row)', (det4.html.match(/Detail sheet/g) || []).length === 0 && det4.html.indexOf('Section — ') === -1 && det4.html.indexOf('a2s-detail-summary') !== -1);

  // --- 9. Landing preview card: real plan, real longest beam, real KPI.
  const land4 = renderPublic4('');
  check('item4: landing preview card (plan + 2D/3D toggle + callout + KPI)', land4.html.indexOf('a2s-m-preview') !== -1 && !!land4.root.querySelector('[data-m-preview-2d]') && !!land4.root.querySelector('[data-m-preview-3d]') && !!land4.root.querySelector('[data-m-preview-trace]'));
  // Worker 7, 1 Jan 2027: the single-line KPI is replaced by the
  // Stitch stats strip (4 cells) — same real figures, same order.
  // (The warnings cell carries the extra warn class.)
  check('item4: landing preview stats strip is real (74 cols · 91 beams · 6.7 m · 12 warnings)', land4.html.indexOf('<span class="a2s-land-stat-value">74</span>') !== -1 && land4.html.indexOf('<span class="a2s-land-stat-value">91</span>') !== -1 && land4.html.indexOf('<span class="a2s-land-stat-value">6.7 m</span>') !== -1 && land4.html.indexOf('<span class="a2s-land-stat-value a2s-land-stat-warn">12</span>') !== -1);
  check('item4: landing longest-span callout is the real beam (Inspect Beam B30 (6.7 m), not Stitch B14)', land4.html.indexOf('Inspect Beam B30 (6.7 m)') !== -1 && land4.html.indexOf('B14 · 6.7') === -1);
  check('item4: landing preview plan draws the flagship ground floor', (function () {
    const svg = land4.root.querySelector('[data-m-preview-plan]');
    // renderPlan draws INTO the svg (columns carry data-col-id);
    // there is no nested <svg> to look for.
    return !!svg && (svg.innerHTML || '').indexOf('data-col-id') !== -1;
  })());
  // 2D/3D toggle: 3D renders the frame; 2D brings the plan back.
  land4.root.querySelector('[data-m-preview-3d]').click();
  // The frameBox is a parsed element (its innerHTML reads back
  // empty), so the frame is found as a child svg, not via innerHTML.
  check('item4: landing 3D toggle renders the isometric frame', !!(land4.root.querySelector('[data-m-preview-frame]') || { querySelector: function () { return null; } }).querySelector('svg'));
  land4.root.querySelector('[data-m-preview-2d]').click();
  check('item4: landing 2D toggle brings the plan back', (land4.root.querySelector('[data-m-preview-plan]') || { getAttribute: function () { return 'hidden'; } }).getAttribute('hidden') === null);
  // Longest-span trace modal: real design, verified formula, no fake.
  land4.root.querySelector('[data-m-preview-trace]').click();
  const traceOverlays4 = (bodyEl.children || []).filter(function (c) { return c.className && c.className.indexOf('modal-overlay') !== -1; });
  check('item4: trace opens a modal', traceOverlays4.length >= 1);
  if (traceOverlays4.length) {
    // The overlay is a created element (its innerHTML reads back
    // empty) — the modal is its first child, as in sheetHTML().
    const traceModal4 = traceOverlays4[traceOverlays4.length - 1].children[0];
    const traceHtml4 = traceModal4 ? traceModal4.innerHTML : '';
    check('item4: trace is the real beam (B30, 6.7 m, First floor, PASS)', traceHtml4.indexOf('Beam B30') !== -1 && traceHtml4.indexOf('6.7 m span') !== -1 && traceHtml4.indexOf('First floor') !== -1 && traceHtml4.indexOf('✓ PASS') !== -1);
    check('item4: trace shows the real midspan moment (55.7 kNm) and K (0.049)', traceHtml4.indexOf('55.7 kNm') !== -1 && traceHtml4.indexOf('0.049') !== -1);
    check('item4: trace uses the verified formula As = M/(0.87·fy·z) = 361.1 mm²', traceHtml4.indexOf('As = M/(0.87·fy·z) = 361.1 mm²') !== -1); // was 328.8 mm² before the 0.87 steel-factor change (B30 pick 3Y12 -> 2Y16), 1 Jan 2027
    check('item4: trace carries no Stitch fake (no 0.95·fy = 437)', traceHtml4.indexOf('0.95·fy = 437') === -1);
    const traceClose4 = traceOverlays4[traceOverlays4.length - 1].querySelector('[data-m-trace-close]');
    if (traceClose4) traceClose4.click();
    check('item4: trace modal closes', (bodyEl.children || []).filter(function (c) { return c.className && c.className.indexOf('modal-overlay') !== -1; }).length === 0);
  }

  // --- 10. How / FAQ: NO nav (Worker D3, 1 Jan 2027, D3),
  // single column, no fakes.
  // (Worker 7, 1 Jan 2027: 'examples' is gone with the route.)
  ['how', 'faq'].forEach(function (r) {
    const out = renderPublic4(r);
    check('item4: NO nav on public route "' + r + '" (D3)', out.root.querySelectorAll('.a2s-mnav-item').length === 0 && out.html.indexOf('a2s-mnav') === -1);
    check('item4: no horizontal-overflow widths on "' + r + '" at 390px', !/(?:min-)?width:\s*[4-9]\d\dpx|minmax\([4-9]\d\dpx/.test(out.html));
  });

  // --- 11. Editor at 390px: storey pills + FAIL, plan full-width,
  // first-load drawing visible, member pop-up sheet compact.
  const ed4 = renderNav4('app/project/:id/editor', 'p-item4-flag');
  // Worker 6 (C1/M2, 1 Jan 2027): the storey pills carry the
  // word-form names at 390px now — 'Ground (22)' / 'First (26)' /
  // 'Second (26)', not the old F1/F2/F3 pills. Same live counts.
  check('item4: editor storey pills carry word-form labels at 390px (Ground (22) / First (26))', ed4.html.indexOf('Ground (22)') !== -1 && ed4.html.indexOf('First (26)') !== -1 && ed4.html.indexOf('Second (26)') !== -1);
  check('item4: editor FAIL badge shows at 390px', /✗ \d+ FAIL/.test(ed4.html));
  check('item4: editor first-load drawing is visible at 390px (plan svg in the worksheet)', !!ed4.root.querySelector('[data-plan] svg') || !!(ed4.root.querySelector('[data-plan]') || { innerHTML: '' }).innerHTML);
  check('item4: editor plan is full-width (no fixed pixel width on the sheet)', !/width:\s*[4-9]\d\dpx/.test(ed4.html));

  // --- 12. No horizontal overflow at 390px on any screen.
  // Removal Worker B (1 Jan 2027, §3.30) — the audit route is gone.
  // Worker 7, 1 Jan 2027: 'examples' is gone with the route.
  const allRoutes4 = ['', 'how', 'faq', 'app', 'app/new', 'app/settings', 'app/import',
    'app/project/:id/editor', 'app/project/:id/frame', 'app/project/:id/loads', 'app/project/:id/beams',
    'app/project/:id/columns', 'app/project/:id/slabs', 'app/project/:id/footings', 'app/project/:id/lateral',
    'app/project/:id/stairs', 'app/project/:id/roof', 'app/project/:id/detailing', 'app/project/:id/report',
    'app/project/:id/export', 'app/project/:id/issue'];
  allRoutes4.forEach(function (r) {
    const out = r.indexOf('project') !== -1 ? renderNav4(r, 'p-item4-flag') : renderPublic4(r);
    check('item4: no overflow widths at 390px on "' + (r || 'landing') + '"', !/(?:min-)?width:\s*[4-9]\d\dpx|minmax\([4-9]\d\dpx/.test(out.html));
  });
  delete globalThis.innerWidth;
  A2S.store.deleteProject('p-item4-flag');
}

console.log('\n== Fix round, defects 2/3/4/10 (editor fit / X-Y readout / corner control / pan clamp) ==');
{
  // Helpers (FR = fix-round). All names FR-suffixed: `var` is
  // function-scoped across this whole file (the Item 2 lesson).
  function renderNavFR(route, id) {
    const root = fakeRoot();
    const navs = [];
    const toasts = [];
    const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); } };
    A2S.routes[route](root, ctx);
    return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
  }
  function elTextFR(root, sel) { var el = root.querySelector(sel); return el ? (el.textContent || '') : ''; }
  function planSvgFR(root) { return root.querySelector('[data-plan]'); }
  function dispatchFR(el, type, ev) {
    ev = ev || {};
    ev.target = ev.target || el; ev.currentTarget = el;
    if (!ev.preventDefault) ev.preventDefault = function () {};
    if (!ev.stopPropagation) ev.stopPropagation = function () {};
    (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
    return ev;
  }
  function viewOfFR(svg) { var st = svg._a2sPlan || {}; return { k: st.k, tx: st.tx, ty: st.ty, fitK: st.fitK }; }
  // Minimal CSS cascade resolver (same approach as Item 4's): the
  // winning value of a property for an exact selector at a width,
  // or null when no rule sets it.
  function cascadeFR(css, selector, width, prop) {
    css = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
    function parseRules(text, media) {
      let j = 0;
      while (j < text.length) {
        while (j < text.length && /[\s;]/.test(text[j])) j++;
        if (j >= text.length) break;
        if (text.indexOf('@media', j) === j) {
          const paren = text.indexOf('(', j);
          let cond, brace;
          if (paren === -1) { cond = 'print'; brace = text.indexOf('{', j); }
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
    const re = new RegExp(prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^;}\\s]+)');
    rules.forEach(function (r) {
      // A rule may list several selectors, comma-separated — it
      // matches when any one of them is the selector asked for.
      if (r.sel.split(',').map(function (s) { return s.trim(); }).indexOf(selector) === -1) return;
      if (!applies(r.media, width)) return;
      const m = re.exec(r.decls);
      if (m) win = m[1];
    });
    return win;
  }
  var styleTextFR = '';
  (headEl.children || []).forEach(function (c) { if (c.tagName === 'STYLE') styleTextFR += c.textContent || ''; });
  // Fake svg for planview-level checks (clientWidth/Height settable,
  // like a real worksheet of a given size).
  function fakeSvgFR(w, h) {
    const el = {
      clientWidth: w, clientHeight: h, parentNode: null, style: {},
      _html: '', _listeners: {},
      setAttribute: function () {}, getAttribute: function () { return null; },
      addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
      removeEventListener: function () {},
      querySelector: function () { return null; },
      getBoundingClientRect: function () { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; },
      setPointerCapture: function () {},
      closest: function () { return null; }
    };
    Object.defineProperty(el, 'innerHTML', { get: function () { return this._html; }, set: function (v) { this._html = String(v); } });
    return el;
  }
  function isNumFR(v) { return typeof v === 'number' && isFinite(v); }
  // Independent replica of the fit bounds (written from the spec and
  // validated against the real renderer: exact to 0.0000 at 334x560,
  // 490x520, 800x520, 950x700 on clean flagship data). Finite-only
  // inputs, median-distance prune, beams/walls/rooms within 3 m of
  // the column bbox, then the dimension/gridlabel pads.
  function fitBoundsFR(floor, layout, layers) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function pt(x, y) {
      if (!isNumFR(x) || !isNumFR(y)) return;
      if (x < minX) minX = x; if (y < minY) minY = y;
      if (x > maxX) maxX = x; if (y > maxY) maxY = y;
    }
    let cols = (layout.columns || []).filter(function (c) { return isNumFR(c.x) && isNumFR(c.y); });
    if (cols.length >= 3) {
      const cxs = cols.map(function (c) { return c.x; }).sort(function (a, b) { return a - b; });
      const cys = cols.map(function (c) { return c.y; }).sort(function (a, b) { return a - b; });
      const medX = cxs[Math.floor(cxs.length / 2)], medY = cys[Math.floor(cys.length / 2)];
      const ds = cols.map(function (c) { return Math.hypot(c.x - medX, c.y - medY); }).sort(function (a, b) { return a - b; });
      const medD = ds[Math.floor(ds.length / 2)] || 0;
      const thresh = Math.max(20, 3 * medD);
      const kept = cols.filter(function (c) { return Math.hypot(c.x - medX, c.y - medY) <= thresh; });
      if (kept.length) cols = kept;
    }
    cols.forEach(function (c) { pt(c.x, c.y); });
    const near0 = isFinite(minX) ? { minX: minX - 3, minY: minY - 3, maxX: maxX + 3, maxY: maxY + 3 } : null;
    (layout.beams || []).forEach(function (b) {
      if (!isNumFR(b.x1) || !isNumFR(b.y1) || !isNumFR(b.x2) || !isNumFR(b.y2)) return;
      if (near0 && b.x1 >= near0.minX && b.x1 <= near0.maxX && b.y1 >= near0.minY && b.y1 <= near0.maxY &&
          b.x2 >= near0.minX && b.x2 <= near0.maxX && b.y2 >= near0.minY && b.y2 <= near0.maxY) { pt(b.x1, b.y1); pt(b.x2, b.y2); }
    });
    if (!isFinite(minX)) return null;
    const near = { minX: minX - 3, minY: minY - 3, maxX: maxX + 3, maxY: maxY + 3 };
    function nearPt(x, y) { if (isNumFR(x) && isNumFR(y) && x >= near.minX && x <= near.maxX && y >= near.minY && y <= near.maxY) pt(x, y); }
    (floor.walls || []).forEach(function (w) { nearPt(w.x1, w.y1); nearPt(w.x2, w.y2); });
    (floor.rooms || []).forEach(function (r) {
      (r.polygon || []).forEach(function (p) { nearPt(p[0], p[1]); });
      if (r.labelAt) nearPt(r.labelAt[0], r.labelAt[1]);
    });
    let padL = 0, padR = 0, padT = 0, padB = 0;
    // (1 Jan 2027, plan-drawing fix: pads mirror the production
    // fit, mapped back to model coords — model +y renders
    // up-screen, so the screen-top pad (letter bubbles, 1.15 m)
    // sits at the model maxY side, the screen-bottom pad (width
    // dimension, 1.1 m) at the model minY side, the left pad
    // (number bubbles, 1.15 m) at model minX, and the right pad
    // (depth dimension, 1.1 m) at model maxX.)
    if (!layers || layers.dimensions !== false) { padB += 1.1; padR += 1.1; }
    if (!layers || layers.gridlabels !== false) { padT += 1.15; if (padL < 1.15) padL = 1.15; }
    return {
      minX: minX - padL, maxX: maxX + padR, minY: minY - padT, maxY: maxY + padB,
      bw: Math.max((maxX + padR) - (minX - padL), 0.5), bh: Math.max((maxY + padB) - (minY - padT), 0.5)
    };
  }
  function expectedKFR(sw, sh, floor, layout, layers) {
    const b = fitBoundsFR(floor, layout, layers);
    if (!b) return 40;
    return Math.max(0.1, Math.min((sw - 48) / b.bw, (sh - 48) / b.bh));
  }
  function floorExtentsFR(floor) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function pt(x, y) {
      if (!isNumFR(x) || !isNumFR(y)) return;
      if (x < minX) minX = x; if (y < minY) minY = y;
      if (x > maxX) maxX = x; if (y > maxY) maxY = y;
    }
    (floor.walls || []).forEach(function (w) { pt(w.x1, w.y1); pt(w.x2, w.y2); });
    (floor.rooms || []).forEach(function (r) {
      (r.polygon || []).forEach(function (p) { pt(p[0], p[1]); });
      if (r.labelAt) pt(r.labelAt[0], r.labelAt[1]);
    });
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }
  function planBboxFR(svg, floor) {
    const v = viewOfFR(svg), e = floorExtentsFR(floor);
    // (1 Jan 2027, plan-drawing fix: model +y renders up-screen,
    // so the screen top of the plan is the largest model y.)
    return { x0: e.minX * v.k + v.tx, x1: e.maxX * v.k + v.tx, y0: -e.maxY * v.k + v.ty, y1: -e.minY * v.k + v.ty };
  }
  var floorFR = A2S.data.EXAMPLES[0].storeys[0];
  var layFR = A2S.engine.generateLayout(A2S.data.EXAMPLES[0].storeys[0], A2S.data.defaultPrefs());
  // Clean reference: the real flagship ground floor at the harness
  // default size (800x520). k = 25.62, origin (5.55, 4.95).
  // (1 Jan 2027, plan-drawing fix: k was 26.67 — the corrected fit
  // pads frame the grid bubbles clear of the column labels and the
  // depth dimension on the right, so the plan fits slightly smaller.)
  var svgCleanFR = fakeSvgFR(800, 520);
  var hCleanFR = A2S.planview.renderPlan(svgCleanFR, floorFR, layFR, { interactive: false, controls: false });
  var cleanKFR = hCleanFR.getView().k;
  var cleanOFR = hCleanFR.getOrigin();
  check('defect2: clean flagship reference is sane (k 25.62, origin 5.55/4.95)', Math.abs(cleanKFR - 25.62) < 0.05 && cleanOFR && Math.abs(cleanOFR.x - 5.55) < 0.01 && Math.abs(cleanOFR.y - 4.95) < 0.01, 'k ' + cleanKFR + ' origin ' + JSON.stringify(cleanOFR));

  // --- DEFECT 2: the plan must fill the worksheet. The fit is
  // width-limited for this 27.1 x 9.01 m plan, so the smoking gun
  // is a SHORT svg: at 950x300 the correct fit is k 22.38, but the
  // unfixed code fits against the fixed 520 px height (k 31.99)
  // and the plan overflows the svg bottom (405 > 300).
  check('defect2: the plan handle exposes setHeight (dynamic svg height)', typeof hCleanFR.setHeight === 'function', typeof hCleanFR.setHeight);
  (function () {
    const svg = fakeSvgFR(950, 300);
    const h = A2S.planview.renderPlan(svg, floorFR, layFR, { interactive: false, controls: false });
    const v = h.getView();
    const bb = planBboxFR(svg, floorFR);
    check('defect2: fit uses the svg real height (950x300 -> k 22.38, not the 520px k 31.99)', Math.abs(v.k - expectedKFR(950, 300, floorFR, layFR)) < 0.05, 'k ' + v.k.toFixed(2) + ' expected ' + expectedKFR(950, 300, floorFR, layFR).toFixed(2));
    check('defect2: the fitted plan stays inside a short svg (bottom <= 300)', bb.y0 >= -1 && bb.y1 <= 301 && bb.x0 >= -1 && bb.x1 <= 951, 'bbox ' + [bb.x0, bb.y0, bb.x1, bb.y1].map(function (n) { return Math.round(n); }).join(','));
    h.destroy();
  })();
  (function () {
    const svg = fakeSvgFR(334, 560);
    const h = A2S.planview.renderPlan(svg, floorFR, layFR, { interactive: false, controls: false });
    const v = h.getView();
    const bb = planBboxFR(svg, floorFR);
    check('defect2: fit at phone width fills the width (334x560 -> k 9.74, plan 79% of the svg width)', Math.abs(v.k - expectedKFR(334, 560, floorFR, layFR)) < 0.05 && (bb.x1 - bb.x0) / 334 > 0.77, 'k ' + v.k.toFixed(2) + ' planW ' + Math.round(bb.x1 - bb.x0));
    check('defect2: the fitted plan is centred at phone width', Math.abs((bb.x0 + bb.x1) / 2 - 167) < 30 && Math.abs((bb.y0 + bb.y1) / 2 - 280) < 30, 'centre ' + Math.round((bb.x0 + bb.x1) / 2) + ',' + Math.round((bb.y0 + bb.y1) / 2));
    h.destroy();
  })();
  (function () {
    const svg = fakeSvgFR(950, 520);
    const h = A2S.planview.renderPlan(svg, floorFR, layFR, { interactive: false, controls: false });
    if (typeof h.setHeight !== 'function') {
      check('defect2: setHeight(300) re-fits the plan to the new height', false, 'no setHeight on the handle');
      check('defect2: setHeight ignores absurd heights', false, 'no setHeight on the handle');
    } else {
      h.setHeight(300);
      // The stub has no layout engine: its clientHeight does not
      // follow the style height the way a browser's does, so the
      // test applies the layout result (300) and re-fits — in a
      // browser the layout follows the style synchronously and
      // one setHeight call suffices. The route check below proves
      // the one-call chain (there the svg has no clientHeight
      // at all, so the fit reads the height setHeight just set).
      svg.clientHeight = 300;
      h.fit();
      check('defect2: setHeight(300) sizes the svg and re-fits (k 22.38)', svg.style.height === '300px' && Math.abs(h.getView().k - expectedKFR(950, 300, floorFR, layFR)) < 0.05, 'height ' + svg.style.height + ' k ' + h.getView().k.toFixed(2));
      const kBefore = h.getView().k;
      h.setHeight(NaN); h.setHeight(50); h.setHeight('abc');
      check('defect2: setHeight ignores absurd heights (NaN / 50 / string)', svg.style.height === '300px' && Math.abs(h.getView().k - kBefore) < 0.001, 'height ' + svg.style.height + ' k ' + h.getView().k.toFixed(2));
    }
    h.destroy();
  })();

  // --- DEFECT 2, live route: the editor sizes the plan svg to the
  // real worksheet (body height minus the 140 px sheet/card/legend
  // allowance, the frame's own number) via ResizeObserver, and the
  // sheet card fills the worksheet width on the editor (no 768 px
  // cap — at desktop widths the cap shrank the plan ~30%).
  // A fresh project id: planViews persist per project+floor, so a
  // re-render of p-stageF-flag would restore an earlier block's
  // panned/zoomed view instead of fitting.
  var frBase = JSON.parse(JSON.stringify(A2S.store.getProject('p-stageF-flag')));
  frBase.id = 'p-fr-flag';
  A2S.store.saveProject(frBase);
  function ROStubFR(cb) { this.cb = cb; ROStubFR.seen.push(this); }
  ROStubFR.seen = [];
  ROStubFR.prototype.observe = function (el) { this.el = el; };
  ROStubFR.prototype.unobserve = function () {};
  ROStubFR.prototype.disconnect = function () {};
  globalThis.ResizeObserver = ROStubFR;
  var edFR = renderNavFR('app/project/:id/editor', 'p-fr-flag');
  var wsFR = edFR.root.querySelector('.a2s-ws');
  check('defect2: the editor worksheet carries the plan sheet class', !!(wsFR && (wsFR.className || '').indexOf('a2s-ws-plan') !== -1), wsFR ? wsFR.className : 'no .a2s-ws');
  check('defect2: the editor sheet card fills the worksheet width (no 768px cap)', cascadeFR(styleTextFR, '.a2s-ws-plan .a2s-ws-sheet-card', 1280, 'max-width') === 'none', String(cascadeFR(styleTextFR, '.a2s-ws-plan .a2s-ws-sheet-card', 1280, 'max-width')));
  check('defect2: the editor observes the worksheet body for resizes', ROStubFR.seen.length === 1 && ROStubFR.seen[0].el && (ROStubFR.seen[0].el.className || '').indexOf('a2s-ws-body') !== -1, 'observed ' + ROStubFR.seen.length);
  var svgFR = planSvgFR(edFR.root);
  var roFR = ROStubFR.seen[0];
  if (!roFR) {
    check('defect2: the plan svg fills the worksheet (body 560 -> svg 420px, not the fixed 520)', false, 'no ResizeObserver registered on the worksheet body');
    check('defect2: the re-fit after the resize uses the real height (800x420 -> k 25.62)', false, 'no ResizeObserver registered on the worksheet body');
  } else {
    roFR.el.clientHeight = 560;
    roFR.cb();
    check('defect2: the plan svg fills the worksheet (body 560 -> svg 420px, not the fixed 520)', svgFR.style.height === '420px', 'height ' + svgFR.style.height);
    check('defect2: the re-fit after the resize uses the real height (800x420 -> k 25.62)', Math.abs(viewOfFR(svgFR).k - expectedKFR(800, 420, floorFR, layFR, (svgFR._a2sPlan || {}).layers)) < 0.05, 'k ' + viewOfFR(svgFR).k.toFixed(2));
  }
  // Fit against a real (narrow + short) live size: the Fit button
  // must fit the 950x300 svg, not the 520px one.
  svgFR.clientWidth = 950; svgFR.clientHeight = 300;
  edFR.root.querySelector('[data-plan-fit]').click();
  check('defect2: Fit on the live route fits the real svg size (950x300 -> k 22.38, 100%)', Math.abs(viewOfFR(svgFR).k - expectedKFR(950, 300, floorFR, layFR, (svgFR._a2sPlan || {}).layers)) < 0.05 && elTextFR(edFR.root, '[data-plan-zoom]') === '100%', 'k ' + viewOfFR(svgFR).k.toFixed(2) + ' zoom ' + elTextFR(edFR.root, '[data-plan-zoom]'));

  // --- DEFECT 2, NaN guards (Worker 1's frame pattern, applied to
  // the plan fit path). Reproduced on the CURRENT code before the
  // fix: a NaN/missing/"abc" column x makes the origin NaN, draws
  // the column as a phantom at x=0, and — with a stray present —
  // defeats the outlier prune so the fit collapses (26.67 -> 13.11
  // in the pre-fix reproduction, before the 1 Jan 2027 plan flip
  // and pad change; the clean k is now 25.62).
  // A bad member is skipped, never repositioned or invented.
  (function () {
    const variants = [
      ['column x=NaN', function (l) { l.columns[0].x = NaN; }, 'C1'],
      ['column x missing', function (l) { delete l.columns[0].x; }, 'C1'],
      ['column x="abc"', function (l) { l.columns[0].x = 'abc'; }, 'C1'],
      ['column x=Infinity', function (l) { l.columns[0].x = Infinity; }, 'C1'],
      ['column x="12.5" (string)', function (l) { l.columns[0].x = '12.5'; }, 'C1'],
      ['beam x2=NaN', function (l) { l.beams[0].x2 = NaN; }, 'B1'],
      ['beam x1=Infinity', function (l) { l.beams[0].x1 = Infinity; }, 'B1'],
      ['wall x1=NaN', function (l, fl) { fl.walls[0].x1 = NaN; }, null],
      ['room polygon point NaN', function (l, fl) { fl.rooms[0].polygon[0] = [NaN, 5]; }, null]
    ];
    variants.forEach(function (v) {
      const lay = JSON.parse(JSON.stringify(layFR));
      const fl = JSON.parse(JSON.stringify(floorFR));
      v[1](lay, fl);
      const svg = fakeSvgFR(800, 520);
      const h = A2S.planview.renderPlan(svg, fl, lay, { interactive: false, controls: false });
      const view = h.getView(), o = h.getOrigin(), html = svg.innerHTML || '';
      const badId = v[2];
      const skipped = !badId || (badId[0] === 'C' ? html.indexOf('data-col-id="' + badId + '"') === -1 : html.indexOf('data-beam-id="' + badId + '"') === -1);
      check('defect2: poison (' + v[0] + ') cannot corrupt the fit — k stays ' + cleanKFR.toFixed(2) + ', origin stays real, bad member skipped',
        isFinite(view.k) && Math.abs(view.k - cleanKFR) < 0.5 && o && isFinite(o.x) && isFinite(o.y) &&
        Math.abs(o.x - cleanOFR.x) < 0.01 && Math.abs(o.y - cleanOFR.y) < 0.01 &&
        html.indexOf('translate(0,') === -1 && skipped,
        'k ' + (isFinite(view.k) ? view.k.toFixed(2) : String(view.k)) + ' origin ' + JSON.stringify(o) + ' phantomAt0 ' + (html.indexOf('translate(0,') !== -1) + ' skipped ' + skipped);
      h.destroy();
    });
    // A stray column plus one bad coordinate: the poison used to
    // defeat the median prune (threshold NaN -> no pruning -> the
    // stray drags the fit to half size). The fit must still frame
    // the building, and the stray still draws at its true spot.
    [['stray + column x="abc"', 'abc'], ['stray + column x=NaN', NaN]].forEach(function (pair) {
      const lay = JSON.parse(JSON.stringify(layFR));
      lay.columns.push({ id: 'CS1', x: 10, y: -20, size: [225, 225], status: 'new' });
      lay.columns.push({ id: 'CS2', x: 12, y: -20, size: [225, 225], status: 'new' });
      lay.beams.push({ id: 'BS1', x1: 10, y1: -20, x2: 12, y2: -20 });
      lay.columns[5].x = pair[1];
      const svg = fakeSvgFR(800, 520);
      const h = A2S.planview.renderPlan(svg, floorFR, lay, { interactive: false, controls: false });
      check('defect2: poison (' + pair[0] + ') must not defeat the stray prune (k stays ' + cleanKFR.toFixed(2) + ')',
        isFinite(h.getView().k) && Math.abs(h.getView().k - cleanKFR) < 0.5, 'k ' + h.getView().k.toFixed(2));
      h.destroy();
    });
  })();
  // The JSON-surviving poison shapes, through the LIVE editor route
  // (the owner's stored flagship can hold exactly these: a moved
  // column whose x key is missing, an added column with no coords).
  [['p-fr-nan', function (p) { p.overrides = p.overrides || {}; p.overrides.movedColumns = { C1: { y: 4.95 } }; }],
   ['p-fr-nan2', function (p) { p.overrides = p.overrides || {}; p.overrides.addedColumns = { 0: [{ id: 'CX9', size: [225, 225], status: 'new' }] }; }]].forEach(function (pair) {
    const base = JSON.parse(JSON.stringify(A2S.store.getProject('p-stageF-flag')));
    base.id = pair[0];
    pair[1](base);
    A2S.store.saveProject(base);
    const r = renderNavFR('app/project/:id/editor', pair[0]);
    const svg = planSvgFR(r.root);
    const html = svg ? (svg.innerHTML || '') : '';
    const bb = svg ? planBboxFR(svg, floorFR) : { x0: -1, x1: 9999, y0: -1, y1: 9999 };
    check('defect2: poisoned stored project (' + pair[0] + ') still fits the plan on the live route, origin real, no phantom at x=0',
      bb.x0 >= 0 && bb.x1 <= 800 && bb.y0 >= 0 && bb.y1 <= 520 &&
      html.indexOf('x1="5.55" y1="-4.95" x2="6.55"') !== -1 && html.indexOf('translate(0,') === -1,
      'bbox ' + [bb.x0, bb.y0, bb.x1, bb.y1].map(function (n) { return Math.round(n); }).join(','));
    A2S.store.deleteProject(pair[0]);
  });

  // --- DEFECT 3: NO X/Y readout. Clean-pass correction (overrides
  // the original brief): the X/Y lives in the CORNER ZOOM CONTROL,
  // not as a permanent status-bar item, and the zoom % lives there
  // only. The status bar keeps the Stitch items alone.
  globalThis.innerWidth = 390;
  var ed3FR = renderNavFR('app/project/:id/editor', 'p-fr-flag');
  check('defect3: status bar has no cursor or zoom spans at 390px', !ed3FR.root.querySelector('[data-wb-cursor]') && !ed3FR.root.querySelector('[data-wb-zoom]'));
  check('defect3: the corner control carries the X/Y cursor span', !!ed3FR.root.querySelector('[data-plan-cursor]') && !!ed3FR.root.querySelector('.a2s-plan-zoom'));
  var svg3FR = planSvgFR(ed3FR.root);
  check('defect3: at 390px the corner X/Y is present with real numbers on first load', /^X -?\d+ · Y -?\d+ mm$/.test(elTextFR(ed3FR.root, '[data-plan-cursor]')), elTextFR(ed3FR.root, '[data-plan-cursor]'));
  var v3FR = viewOfFR(svg3FR);
  dispatchFR(svg3FR, 'pointermove', { pointerType: 'mouse', pointerId: 31, button: 0, clientX: v3FR.tx + 5.55 * v3FR.k, clientY: v3FR.ty - 4.95 * v3FR.k });
  check('defect3: at 390px the corner X/Y is origin-relative (A/1 reads X 0 · Y 0 mm)', elTextFR(ed3FR.root, '[data-plan-cursor]') === 'X 0 · Y 0 mm', elTextFR(ed3FR.root, '[data-plan-cursor]'));
  dispatchFR(svg3FR, 'pointermove', { pointerType: 'mouse', pointerId: 31, button: 0, clientX: v3FR.tx + 10 * v3FR.k, clientY: v3FR.ty - 10 * v3FR.k });
  check('defect3: at 390px model (10,10) reads X 4450 · Y 5050 mm', elTextFR(ed3FR.root, '[data-plan-cursor]') === 'X 4450 · Y 5050 mm', elTextFR(ed3FR.root, '[data-plan-cursor]'));
  dispatchFR(svg3FR, 'pointermove', { pointerType: 'touch', pointerId: 32, button: 0, clientX: v3FR.tx + 20 * v3FR.k, clientY: v3FR.ty - 8 * v3FR.k });
  check('defect3: the corner X/Y updates on touch, not only on mouse (model 20,8)', elTextFR(ed3FR.root, '[data-plan-cursor]') === 'X 14450 · Y 3050 mm', elTextFR(ed3FR.root, '[data-plan-cursor]'));
  // Worker 1 follow-up, 1 Jan 2027 (A2/M1/M4): the View tool set
  // has NO left/bottom offset at any width — it is a static footer
  // row in normal flow, so there is no corner position to pin.
  // Measured new values: position null, display flex, at 390px
  // and at 1280px.
  check('defect3: View tool set has no left offset at 390px (static footer, not a corner control)', cascadeFR(styleTextFR, '.a2s-plan-zoom', 390, 'left') === null && cascadeFR(styleTextFR, '.a2s-plan-zoom', 390, 'display') === 'flex', String(cascadeFR(styleTextFR, '.a2s-plan-zoom', 390, 'left')) + '/' + String(cascadeFR(styleTextFR, '.a2s-plan-zoom', 390, 'display')));
  check('defect3: View tool set has no left offset at 1280px (static footer, not a corner control)', cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'left') === null && cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'display') === 'flex', String(cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'left')) + '/' + String(cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'display')));
  delete globalThis.innerWidth;

  // --- DEFECT 4: the View tool set used to sit in the CENTRE of
  // the plan. Mechanism (proved by the geometry check below): the
  // svg is a fixed 520 px tall inside a worksheet that can be much
  // shorter (ribbon open, short window), so the sheet scrolls and
  // the body-anchored control slides up over the plan. With the
  // defect-2 dynamic height the sheet tracks the worksheet.
  // Worker 1 follow-up, 1 Jan 2027 (A2/M1/M4): the control is no
  // longer anchored anywhere — it is a static footer row BELOW
  // the worksheet body and ABOVE the drawing tabs, so it can
  // never sit over the plan at any worksheet height. Measured
  // new values: position null, display flex, at 390px and 1280px;
  // the control's parent is .a2s-ws, not .a2s-ws-body.
  check('defect4: the View tool set is a static footer at 390px (no position, display flex — Worker 1 follow-up 1 Jan 2027)',
    cascadeFR(styleTextFR, '.a2s-plan-zoom', 390, 'position') === null &&
    cascadeFR(styleTextFR, '.a2s-plan-zoom', 390, 'display') === 'flex',
    [cascadeFR(styleTextFR, '.a2s-plan-zoom', 390, 'position'), cascadeFR(styleTextFR, '.a2s-plan-zoom', 390, 'display')].join('/'));
  check('defect4: the View tool set is a static footer at 1280px too',
    cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'position') === null &&
    cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'display') === 'flex',
    [cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'position'), cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'display')].join('/'));
  check('defect4: no left offset is needed — the static footer cannot overlap the 48px tool rail', cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'left') === null, String(cascadeFR(styleTextFR, '.a2s-plan-zoom', 1280, 'left')));
  (function () {
    const zc = edFR.root.querySelector('.a2s-plan-zoom');
    let inBody = false, inCard = false, inWs = false, n = zc;
    while (n) {
      const cn = n.className || '';
      if ((' ' + cn + ' ').indexOf(' a2s-ws-body ') !== -1) inBody = true;
      if ((' ' + cn + ' ').indexOf(' a2s-ws-sheet-card ') !== -1) inCard = true;
      if ((' ' + cn + ' ').indexOf(' a2s-ws ') !== -1) inWs = true;
      n = n.parentNode;
    }
    check('defect4: the control is a direct child of the worksheet, outside the worksheet body and the sheet card', !!zc && !inBody && !inCard && inWs, zc ? 'inBody ' + inBody + ' inCard ' + inCard + ' inWs ' + inWs : 'no control');
  })();
  (function () {
    // Short worksheet (body 380 px — ribbon open / short window).
    // Worker 1 follow-up, 1 Jan 2027 (A2/M1/M4): the View tool set
    // is a static footer BELOW the body now, so there is no
    // control box inside the body to compare against — the check
    // is that the plan bottom stays inside the body, while the
    // footer (outside the body, proven by the check above)
    // cannot cover it. (The svg-height value is reported, not
    // asserted: this stub's RO fires against the earlier render's
    // 560 px body, so the svg tracks 420 px here — the exact
    // setHeight tracking is proven in verify-fix-round2-w1.cjs,
    // which drives the observer wiring directly.)
    const ro = ROStubFR.seen[0];
    if (!ro) {
      check('defect4: on a short worksheet the plan stays inside the body (the static footer cannot cover it)', false, 'no ResizeObserver registered, so the svg cannot track a short worksheet');
      return;
    }
    ro.el.clientHeight = 380;
    ro.cb();
    const svg = planSvgFR(edFR.root);
    const bb = planBboxFR(svg, floorFR);
    const svgH = parseInt(svg.style.height, 10) || 520;
    const cardH = svgH + 24 + 60;
    const slack = Math.max(0, 380 - 32 - cardH);
    const svgTopMax = 16 + 12 + slack / 2;
    const planBottomBody = svgTopMax + bb.y1;
    check('defect4: on a short worksheet the plan stays inside the body (the static footer cannot cover it)',
      planBottomBody <= 380, 'svgH ' + svgH + ' planBottomBody ' + Math.round(planBottomBody) + ' bodyHeight 380');
  })();
  delete globalThis.ResizeObserver;

  // --- DEFECT 10: drag-pan has no clamping. The plan can be
  // dragged mostly off-canvas. The clamp keeps >=120 px of the
  // plan visible on every side, and never fights Fit or zoom.
  function overlapFR(bb, sw, sh, m) {
    // 1 px tolerance: the clamp lands exactly on the margin and
    // floating-point rounding can sit a hair over the boundary.
    return bb.x0 <= sw - m + 1 && bb.x1 >= m - 1 && bb.y0 <= sh - m + 1 && bb.y1 >= m - 1;
  }
  (function () {
    const svg = fakeSvgFR(334, 560);
    const h = A2S.planview.renderPlan(svg, floorFR, layFR, { interactive: true, controls: false });
    function drag(dx, dy) {
      dispatchFR(svg, 'pointerdown', { pointerType: 'mouse', pointerId: 41, button: 0, clientX: 60, clientY: 60 });
      dispatchFR(svg, 'pointermove', { pointerType: 'mouse', pointerId: 41, button: 0, clientX: 60 + dx, clientY: 60 + dy });
      dispatchFR(svg, 'pointerup', { pointerType: 'mouse', pointerId: 41, button: 0, clientX: 60 + dx, clientY: 60 + dy });
    }
    drag(2000, 2000);
    let bb = planBboxFR(svg, floorFR);
    check('defect10: a +2000px drag cannot push the plan off-canvas (>=120px stays visible)', overlapFR(bb, 334, 560, 120), 'bbox ' + [bb.x0, bb.y0, bb.x1, bb.y1].map(function (n) { return Math.round(n); }).join(','));
    drag(-4000, -4000);
    bb = planBboxFR(svg, floorFR);
    check('defect10: a -4000px drag the other way cannot push it off either', overlapFR(bb, 334, 560, 120), 'bbox ' + [bb.x0, bb.y0, bb.x1, bb.y1].map(function (n) { return Math.round(n); }).join(','));
    // Zoomed right in, then dragged to an edge: the plan stays
    // reachable, and Fit still restores the fitted view.
    // (zoomIn steps x1.25, so 12 steps reach the 8x cap.)
    for (let i = 0; i < 12; i++) h.zoomIn();
    const kZoom = h.getView().k, fitK = h.getView().fitK;
    check('defect10: zooming in still works after clamping (k reaches the 8x cap)', Math.abs(kZoom / fitK - 8) < 0.01, 'k/fitK ' + (kZoom / fitK).toFixed(2));
    drag(2000, 0);
    bb = planBboxFR(svg, floorFR);
    check('defect10: at 8x zoom a hard drag still leaves the plan reachable', overlapFR(bb, 334, 560, 120), 'bbox ' + [bb.x0, bb.y0, bb.x1, bb.y1].map(function (n) { return Math.round(n); }).join(','));
    h.fit();
    const v = h.getView();
    bb = planBboxFR(svg, floorFR);
    check('defect10: Fit after clamping restores the fitted, centred plan', Math.abs(v.k - v.fitK) < 0.001 && Math.abs((bb.x0 + bb.x1) / 2 - 167) < 30 && Math.abs((bb.y0 + bb.y1) / 2 - 280) < 30, 'k ' + v.k.toFixed(2) + ' centre ' + Math.round((bb.x0 + bb.x1) / 2) + ',' + Math.round((bb.y0 + bb.y1) / 2));
    h.destroy();
    // Fit must re-centre even when a saved view exists: the first
    // paint restores a REACHABLE panned view (that is how a
    // re-render keeps your place), but an explicit Fit is a fresh
    // fit, not a restore. The saved centre here is +10 m in x —
    // about 101 px off at this k — so a Fit that re-applies it
    // stays visibly off-centre. (A fully off-canvas saved view is
    // a different case: the gap-1 validation discards it and fits
    // fresh — see the check after this one.)
    const svg2 = fakeSvgFR(334, 560);
    const h2 = A2S.planview.renderPlan(svg2, floorFR, layFR, {
      interactive: false, controls: false,
      initialView: { ratio: 1, cx: 19.1 + 10, cy: 9.445 }
    });
    const bb2 = planBboxFR(svg2, floorFR);
    // The restore puts the plan ~100 px off-centre, which is what
    // proves the restore applied (the clamp does not interfere at
    // this offset — the plan still overlaps the viewport).
    check('defect10: a saved panned view is restored on first paint (setup for the Fit check)', Math.abs((bb2.x0 + bb2.x1) / 2 - 167) > 50 && bb2.x1 >= 119, 'centre ' + Math.round((bb2.x0 + bb2.x1) / 2) + ' right ' + Math.round(bb2.x1));
    h2.fit();
    const bb3 = planBboxFR(svg2, floorFR);
    check('defect2: Fit re-centres the plan even when a saved panned view exists', Math.abs(h2.getView().k - h2.getView().fitK) < 0.001 && Math.abs((bb3.x0 + bb3.x1) / 2 - 167) < 30 && Math.abs((bb3.y0 + bb3.y1) / 2 - 280) < 30, 'centre ' + Math.round((bb3.x0 + bb3.x1) / 2) + ',' + Math.round((bb3.y0 + bb3.y1) / 2));
    h2.destroy();
    // Gap 1 (self-healing): a saved view that puts the whole plan
    // off-canvas — centre 100 m away, so the structural bounds do
    // not overlap the viewport at all — is DISCARDED on first paint
    // and the plan fits fresh instead of restoring a view that
    // shows nothing. Worker 1 follow-up, 1 Jan 2027 (A2): the old
    // comment below called a zoomed-out restore "legitimate" — it
    // is not. The live evidence (ratio 0.41 reload = a small
    // rectangle filling 9% of the worksheet) proves a zoomed-out
    // restore that does not fill the worksheet is the stale-view
    // bug, not a legitimate restore: restoreKeepsPlanVisible now
    // discards any zoomed-out (ratio ≤ 0.9) restore that is not
    // essentially whole (≥95% visible) and filling (span ≥ 0.70).
    // A ~fit-zoom deliberate pan (e.g. the pinned +10 m pan, 74%
    // visible) is still kept — see restoreKeepsPlanVisible.
    const svg3 = fakeSvgFR(334, 560);
    const h3 = A2S.planview.renderPlan(svg3, floorFR, layFR, {
      interactive: false, controls: false,
      initialView: { ratio: 1, cx: 19.1 + 100, cy: 9.445 }
    });
    const bb4 = planBboxFR(svg3, floorFR);
    check('gap1: a fully off-canvas saved view is discarded on load (plan fits fresh)', Math.abs(h3.getView().k - h3.getView().fitK) < 0.001 && Math.abs((bb4.x0 + bb4.x1) / 2 - 167) < 30 && Math.abs((bb4.y0 + bb4.y1) / 2 - 280) < 30, 'centre ' + Math.round((bb4.x0 + bb4.x1) / 2) + ',' + Math.round((bb4.y0 + bb4.y1) / 2));
    h3.destroy();
  })();
  (function () {
    // Live route: drag the plan 2000 px, then Fit.
    const r = renderNavFR('app/project/:id/editor', 'p-fr-flag');
    const selBtn = r.root.querySelector('[data-act="select-tool"]');
    if (selBtn) selBtn.click();
    const svg = planSvgFR(r.root);
    dispatchFR(svg, 'pointerdown', { pointerType: 'mouse', pointerId: 42, button: 0, clientX: 60, clientY: 60 });
    dispatchFR(svg, 'pointermove', { pointerType: 'mouse', pointerId: 42, button: 0, clientX: 2060, clientY: 60 });
    dispatchFR(svg, 'pointerup', { pointerType: 'mouse', pointerId: 42, button: 0, clientX: 2060, clientY: 60 });
    const bb = planBboxFR(svg, floorFR);
    check('defect10: a +2000px drag on the live route cannot push the plan off-canvas', overlapFR(bb, 800, 520, 120), 'bbox ' + [bb.x0, bb.y0, bb.x1, bb.y1].map(function (n) { return Math.round(n); }).join(','));
    // The drag saved a panned view; a re-render restores it (that
    // is the route's place-keeping), and only then is Fit's
    // re-centring a real test: an unfixed Fit re-applies the
    // saved panned view instead of centring.
    const r2 = renderNavFR('app/project/:id/editor', 'p-fr-flag');
    r2.root.querySelector('[data-plan-fit]').click();
    const v = viewOfFR(planSvgFR(r2.root));
    const bb2 = planBboxFR(planSvgFR(r2.root), floorFR);
    check('defect10: Fit on the live route after the drag restores the fitted, centred plan', elTextFR(r2.root, '[data-plan-zoom]') === '100%' && Math.abs(v.k - v.fitK) < 0.001 && Math.abs((bb2.x0 + bb2.x1) / 2 - 400) < 60, 'zoom ' + elTextFR(r2.root, '[data-plan-zoom]') + ' centre ' + Math.round((bb2.x0 + bb2.x1) / 2));
  })();
  // --- MIDDLE-MOUSE PAN (third addendum, Prota parity). The owner
  // reported live that pressing the wheel button and dragging does
  // NOT move the drawing. A pointerdown path (button 1) exists in
  // code, but canceling pointerdown does not reliably stop Chrome's
  // middle-click autoscroll — the autoscroll is the default action
  // of the compatibility mousedown, so the drag is swallowed and
  // the sheet scrolls instead. The fix handles the middle button on
  // the mouse events themselves. These checks dispatch the real
  // sequence a browser produces (mousedown + mousemove, button 1),
  // which fails on code with no mouse listeners at all.
  (function () {
    const svg = fakeSvgFR(334, 560);
    const h = A2S.planview.renderPlan(svg, floorFR, layFR, { interactive: true, controls: false });
    const v0 = h.getView();
    // 1. The pointer path (what the harness could already drive):
    //    pointerdown button 1 + pointermove pans.
    dispatchFR(svg, 'pointerdown', { pointerType: 'mouse', pointerId: 51, button: 1, clientX: 100, clientY: 100 });
    dispatchFR(svg, 'pointermove', { pointerType: 'mouse', pointerId: 51, button: 1, clientX: 160, clientY: 130 });
    dispatchFR(svg, 'pointerup', { pointerType: 'mouse', pointerId: 51, button: 1, clientX: 160, clientY: 130 });
    const v1 = h.getView();
    check('midmouse: pointerdown button 1 + move pans the drawing (primary path)', Math.abs((v1.tx - v0.tx) - 60) < 1 && Math.abs((v1.ty - v0.ty) - 30) < 1, 'tx ' + v1.tx.toFixed(1) + ' ty ' + v1.ty.toFixed(1));
    h.fit();
    // 2. The real browser sequence: mousedown button 1 (autoscroll
    //    must be prevented) + mousemove with the middle button held
    //    (buttons bit 4) pans. No mouse listener at all on the
    //    unfixed code, so this fails there.
    const v2 = h.getView();
    let prevented = false;
    dispatchFR(svg, 'mousedown', { button: 1, clientX: 100, clientY: 100, preventDefault: function () { prevented = true; } });
    check('midmouse: mousedown button 1 is prevented (no middle-click autoscroll)', prevented, 'prevented ' + prevented);
    dispatchFR(svg, 'mousemove', { button: 1, buttons: 4, clientX: 180, clientY: 140 });
    const v3 = h.getView();
    check('midmouse: mousedown button 1 + mousemove pans the drawing (Prota wheel-drag)', Math.abs((v3.tx - v2.tx) - 80) < 1 && Math.abs((v3.ty - v2.ty) - 40) < 1, 'tx ' + v3.tx.toFixed(1) + ' ty ' + v3.ty.toFixed(1));
    // 3. mouseup ends the pan; a further move does nothing.
    dispatchFR(svg, 'mouseup', { button: 1, clientX: 180, clientY: 140 });
    dispatchFR(svg, 'mousemove', { button: 1, buttons: 4, clientX: 280, clientY: 240 });
    const v4 = h.getView();
    check('midmouse: after mouseup a further move does not pan', Math.abs(v4.tx - v3.tx) < 1 && Math.abs(v4.ty - v3.ty) < 1, 'tx ' + v4.tx.toFixed(1));
    // 4. Clamping still applies to a middle-mouse drag.
    dispatchFR(svg, 'mousedown', { button: 1, clientX: 60, clientY: 60 });
    dispatchFR(svg, 'mousemove', { button: 1, buttons: 4, clientX: 2060, clientY: 2060 });
    dispatchFR(svg, 'mouseup', { button: 1, clientX: 2060, clientY: 2060 });
    const bb = planBboxFR(svg, floorFR);
    check('midmouse: a hard middle-mouse drag cannot push the plan off-canvas (clamp applies)', overlapFR(bb, 334, 560, 120), 'bbox ' + [bb.x0, bb.y0, bb.x1, bb.y1].map(function (n) { return Math.round(n); }).join(','));
    // 5. Wheel-roll zooms (confirm, Prota parity): roll up zooms in,
    //    roll down zooms out.
    const k0 = h.getView().k;
    dispatchFR(svg, 'wheel', { deltaY: -100, clientX: 167, clientY: 280, preventDefault: function () {} });
    const kUp = h.getView().k;
    dispatchFR(svg, 'wheel', { deltaY: 100, clientX: 167, clientY: 280, preventDefault: function () {} });
    const kDown = h.getView().k;
    check('midmouse: wheel roll up zooms in and roll down zooms out', kUp > k0 && kDown < kUp, 'k ' + k0.toFixed(2) + ' -> ' + kUp.toFixed(2) + ' -> ' + kDown.toFixed(2));
    // 6. Empty-grid left drag pans (confirm).
    h.fit();
    const v5 = h.getView();
    dispatchFR(svg, 'pointerdown', { pointerType: 'mouse', pointerId: 52, button: 0, clientX: 20, clientY: 20 });
    dispatchFR(svg, 'pointermove', { pointerType: 'mouse', pointerId: 52, button: 0, clientX: 70, clientY: 50 });
    dispatchFR(svg, 'pointerup', { pointerType: 'mouse', pointerId: 52, button: 0, clientX: 70, clientY: 50 });
    const v6 = h.getView();
    check('midmouse: empty-grid left drag pans the drawing', Math.abs((v6.tx - v5.tx) - 50) < 1 && Math.abs((v6.ty - v5.ty) - 30) < 1, 'tx ' + v6.tx.toFixed(1));
    h.destroy();
  })();
  A2S.store.deleteProject('p-fr-flag');
  hCleanFR.destroy();
}

// The export download above runs on a timer — wait for it before
// the final tally, or the anchor check would run after the summary.
setTimeout(function () {
  // Stage G first: its deferred check deletes the Stage G test
  // projects, whose audit entries would otherwise push Stage E's
  // checker decision out of the dashboard feed's newest 10.
  if (globalThis.__stage2Check) globalThis.__stage2Check();
  if (globalThis.__stage3Check) globalThis.__stage3Check();
  if (globalThis.__stageGCheck) globalThis.__stageGCheck();
  if (globalThis.__stageDCheck) globalThis.__stageDCheck();
  if (globalThis.__stageECheck) globalThis.__stageECheck();
  if (globalThis.__stageFCheck) globalThis.__stageFCheck();
  if (globalThis.__stageCAnchorCheck) globalThis.__stageCAnchorCheck();
  if (globalThis.__stagePopCheck) globalThis.__stagePopCheck();
  if (globalThis.__item4Check) globalThis.__item4Check();
  console.log('\n' + passes + ' passed, ' + failures + ' failed.');
  if (failures) { console.log('UI SMOKE TEST FAILED'); process.exit(1); }
  console.log('ALL UI SMOKE CHECKS PASSED');
}, 300);
