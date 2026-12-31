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
    scrollIntoView: function () {},
    querySelector: function (sel) { var r = this.querySelectorAll(sel); return r.length ? r[0] : null; },
    querySelectorAll: function (sel) { return findAll(this, sel); }
  };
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
    fixSelectValues(c);
  });
}
function matchOne(el, sel) {
  if (!el || !el.tagName) return false;
  var rest = sel.trim();
  var tm = /^([A-Za-z][\w-]*|\*)/.exec(rest);
  if (tm) { if (tm[1] !== '*' && el.tagName !== tm[1].toUpperCase()) return false; rest = rest.slice(tm[0].length); }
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
  getElementById: (id) => (id === 'a2s-views-style' && styleInjected ? {} : null),
  createElement: (tag) => makeEl(tag),
  head: headEl,
  body: bodyEl,
  addEventListener: () => {},
  removeEventListener: () => {}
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
// Phase H2 modules are UMD: in Node they take the module.exports
// branch, so they do not attach to the shared A2S global on their
// own — attach them here, as the browser script order does.
const A2S0 = globalThis.A2S;
A2S0.bbs = require('/home/hatch/workspace/arch2struct/mvp/js/bbs.js');
A2S0.detailing = require('/home/hatch/workspace/arch2struct/mvp/js/detailing.js');
// Phase H3 module (UMD, same pattern as bbs/detailing above).
A2S0.lateral = require('/home/hatch/workspace/arch2struct/mvp/js/lateral.js');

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
  return s.length ? s[0].children[0] : null;
}
function sheetHTML() {
  const s = sheetEl();
  return s ? s.innerHTML : '';
}
function closeTopSheet() {
  const s = sheetEl();
  if (!s) return;
  const b = s.querySelector('[data-modal-act="0"]');
  if (b) b.click();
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
  // Piece 2: the one-line summary keeps the same wording.
  check('beams: one-line summary shows 83 of 91 beams pass', html.indexOf('Beams: 83 of 91 pass — 8 fail') !== -1);
  check('beams: worst-3 list shows B17, B3, B20', html.indexOf('a2s-worst-row') !== -1 && html.indexOf('B17') !== -1 && html.indexOf('B3') !== -1 && html.indexOf('B20') !== -1);
  // Piece 2: the page is a list of member rows, not cards — the full
  // calculation lives behind one tap (the member modal, below).
  check('beams: page lists member rows', html.indexOf('a2s-member-row') !== -1);
  check('beams: no full member card on the page', html.indexOf('<article class="a2s-member"') === -1);
  check('beams: traced steps are NOT on the page (they live in the modal)', html.indexOf('Full steps') === -1);
  check('beams: Fix-it buttons are NOT on the page (they live in the modal)', html.indexOf('Deepen the beam by 50 mm') === -1);
  check('beams: edit form is NOT on the page (it lives in the modal)', html.indexOf('Edit this beam') === -1);
  check('beams: failing shown by default — Failed filter counts 8 beams + 19 transfer beams', html.indexOf('Failed (27)') !== -1);
  check('beams: passing hidden by default but counted', html.indexOf('Passing (19)') !== -1);
  check('beams: All filter counts 27 beams + 19 transfer beams', html.indexOf('All (46)') !== -1);
  check('beams: transfer is a filter, not a section', html.indexOf('Transfer (19)') !== -1 && html.indexOf('Transfer beams (19)') === -1);
  check('beams: transfer rows are NO GEOMETRY', html.indexOf('NO GEOMETRY') !== -1);
  check('beams: transfer reason names the column-below fix', html.indexOf('column below') !== -1);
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

  // Member modal: clicking the worst row (B17) opens the full card.
  const r = renderRouteCtx('app/project/:id/beams', 'p-flag');
  const rows = r.root.querySelectorAll('[data-member]');
  check('beams modal: rows are bound (3 worst + 27 shown)', rows.length === 30, 'got ' + rows.length);
  rows[0].click();
  check('beams modal: a sheet opens', openSheets().length === 1);
  const modal = sheetHTML();
  check('beams modal: member card has a drawn cross-section', modal.indexOf('<svg') !== -1 && modal.indexOf('Reinforced beam cross-section') !== -1);
  check('beams modal: checks table has PASS/FAIL words', modal.indexOf('✓ PASS') !== -1 && modal.indexOf('✗ FAIL') !== -1);
  check('beams modal: checks table is wrapped (no sideways-scroll trap)', modal.indexOf('a2s-table-wrap') !== -1);
  check('beams modal: traced steps shown', modal.indexOf('Full steps') !== -1);
  check('beams modal: Fix-it button offered', modal.indexOf('Deepen the beam by 50 mm') !== -1);
  check('beams modal: edit form present', modal.indexOf('Edit this beam') !== -1);
  closeTopSheet();
  check('beams modal: Close dismisses the sheet', openSheets().length === 0);

  // Filter: All shows the passing members too (49 rows: 3 worst +
  // 27 beams + 19 transfer beams); Passing shows only passing.
  const allBtn = r.root.querySelector('[data-filter="all"]');
  allBtn.click();
  check('beams filter: All shows 49 rows', r.root.querySelectorAll('[data-member]').length === 49, 'got ' + r.root.querySelectorAll('[data-member]').length);
  const passBtn = r.root.querySelector('[data-filter="passing"]');
  passBtn.click();
  check('beams filter: Passing shows 22 rows (3 worst + 19 passing)', r.root.querySelectorAll('[data-member]').length === 22, 'got ' + r.root.querySelectorAll('[data-member]').length);
  const failBtn = r.root.querySelector('[data-filter="failed"]');
  failBtn.click();
  check('beams filter: Failed back to 30 rows', r.root.querySelectorAll('[data-member]').length === 30, 'got ' + r.root.querySelectorAll('[data-member]').length);

  // Design settings modal: must-verify + engineer name live here.
  const dsBtn = r.root.querySelector('[data-design-settings]');
  dsBtn.click();
  check('beams settings: modal opens', openSheets().length === 1);
  const dsModal = sheetHTML();
  check('beams settings: engineer name field present', dsModal.indexOf('Engineer name') !== -1);
  check('beams settings: analysis method present', dsModal.indexOf('Analysis method') !== -1);
  check('beams settings: must-verify flagged', dsModal.indexOf('Must verify') !== -1);
  check('beams settings: layout fields are NOT duplicated here', dsModal.indexOf('Max span') === -1 && dsModal.indexOf('Design code') === -1);
  check('beams settings: layout modal offered instead', dsModal.indexOf('Layout settings (spans, sizes, code)') !== -1);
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

  // Layout settings button opens the SHARED layout modal (Q2).
  const r2 = renderRouteCtx('app/project/:id/beams', 'p-flag');
  r2.root.querySelector('[data-design-settings]').click();
  sheetEl().querySelector('[data-act="layout-settings"]').click();
  check('beams settings: layout button opens the shared layout modal', openSheets().length === 1 && sheetHTML().indexOf('Layout settings') !== -1 && sheetHTML().indexOf('Max span') !== -1);
  closeTopSheet();

  // Fix-it inside the member modal: applies, re-runs, and the modal
  // reopens on the fresh member — with the engineer name recorded.
  const r3 = renderRouteCtx('app/project/:id/beams', 'p-flag');
  r3.root.querySelectorAll('[data-member]')[0].click();
  const fixBtn = sheetEl().querySelector('[data-fix]');
  check('beams fix: a Fix-it button exists in the modal', !!fixBtn);
  fixBtn.click();
  check('beams fix: toast confirms the re-run', r3.toasts.some((t) => t.indexOf('design re-run') !== -1));
  check('beams fix: modal reopens on the fresh member', openSheets().length === 1);
  check('beams fix: override saved under the floor-scoped key', !!(A2S.store.getProject('p-flag').analysis.designOverrides && A2S.store.getProject('p-flag').analysis.designOverrides.beams && A2S.store.getProject('p-flag').analysis.designOverrides.beams['0:B17']));
  check('beams fix: override records the engineer', A2S.store.getProject('p-flag').analysis.designOverrides.beams['0:B17'].by === 'B. K. Ayomide');
  closeTopSheet();
  // Reset the test override so later sections see the pinned counts.
  const fresh = A2S.store.getProject('p-flag');
  fresh.analysis.designOverrides = {};
  A2S.store.saveProject(fresh);
  check('beams fix: counts pin back after reset', renderRoute('app/project/:id/beams', 'p-flag').indexOf('Beams: 83 of 91 pass — 8 fail') !== -1);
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

  // Member modal: clicking the worst row (C5) opens the full card.
  const r = renderRouteCtx('app/project/:id/columns', 'p-flag');
  const rows = r.root.querySelectorAll('[data-member]');
  check('columns modal: rows are bound (3 worst + 5 failing)', rows.length === 8, 'got ' + rows.length);
  rows[0].click();
  check('columns modal: a sheet opens', openSheets().length === 1);
  const modal = sheetHTML();
  check('columns modal: member card has a drawn cross-section', modal.indexOf('Reinforced column cross-section') !== -1);
  check('columns modal: checks table has PASS/FAIL words', modal.indexOf('✓ PASS') !== -1 && modal.indexOf('✗ FAIL') !== -1);
  check('columns modal: traced steps shown', modal.indexOf('Full steps') !== -1);
  check('columns modal: Fix-it button offered', modal.indexOf('Enlarge the column by 75 mm') !== -1 || modal.indexOf('Tighten the links') !== -1);
  check('columns modal: edit form present', modal.indexOf('Edit this column') !== -1);
  closeTopSheet();
  check('columns modal: Close dismisses the sheet', openSheets().length === 0);

  // Design settings modal on the columns page carries the wind note.
  r.root.querySelector('[data-design-settings]').click();
  check('columns settings: modal opens', openSheets().length === 1);
  check('columns settings: gravity-only wind note shown', sheetHTML().indexOf('gravity-only') !== -1);
  check('columns settings: must-verify flagged', sheetHTML().indexOf('Must verify') !== -1);
  closeTopSheet();
}

console.log('\n== Slabs route (Phase C) ==');
{
  const html = renderRoute('app/project/:id/slabs', 'p-flag');
  check('slabs: route renders without throwing', html.length > 1000);
  check('slabs: stepper shows Slabs live', html.indexOf('Slabs — live') !== -1);
  check('slabs: summary shows 8 of 19 slabs pass', html.indexOf('8 of 19 pass') !== -1);
  check('slabs: summary shows 15 ground-bearing', html.indexOf('15 panels') !== -1 && html.indexOf('Ground-bearing') !== -1);
  check('slabs: summary shows 2 undesigned', html.indexOf('Undesigned</dt><dd>2 (rooms') !== -1);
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
  check('slabs: plan svg drawn', html.indexOf('Slab plan') !== -1);
  check('slabs: strip section svgs drawn', html.indexOf('Slab strip section') !== -1);
  check('slabs: checks table has PASS/FAIL words', html.indexOf('✓ PASS') !== -1 && html.indexOf('✗ FAIL') !== -1);
  check('slabs: traced steps shown', html.indexOf('Full steps') !== -1);
  check('slabs: Fix-it button offered', html.indexOf('Thicken the slab by 25 mm') !== -1);
  check('slabs: edit form present', html.indexOf('Edit this slab') !== -1);
  check('slabs: bar edit uses H + diameter + @ + spacing', html.indexOf('H10 @ 200') !== -1);
  check('slabs: thickness line shows 150 mm', html.indexOf('150 mm') !== -1);
  check('slabs: back to Columns', html.indexOf('Back to Columns') !== -1);
  check('slabs: no sideways-scroll trap (no fixed wide table)', html.indexOf('a2s-table-wrap') !== -1);
}

console.log('\n== Footings route (Phase D) — blocked, no bearing pressure ==');
{
  const html = renderRoute('app/project/:id/footings', 'p-flag');
  check('footings: route renders without throwing', html.length > 1000);
  check('footings: stepper shows Footings live', html.indexOf('Footings — live') !== -1);
  check('footings: blocked message names the missing bearing pressure', html.indexOf('needs bearing pressure') !== -1);
  check('footings: bearing settings present', html.indexOf('Allowable bearing pressure') !== -1);
  check('footings: bearing source select present', html.indexOf('Soil / site investigation report') !== -1 && html.indexOf('Assumed (no report)') !== -1);
  check('footings: no invented soil value', html.indexOf('never invents a soil value') !== -1);
  check('footings: proposal section lists 19 points', html.indexOf('Transfer columns — proposed fix (19 points)') !== -1);
  check('footings: proposal points await a decision', html.indexOf('PROPOSED — awaiting decision') !== -1);
  check('footings: proposal plan marks the new columns', html.indexOf('NEW') !== -1 && html.indexOf('Ground floor plan') !== -1);
  check('footings: cantilever alternative is stated honestly', html.indexOf('cantilever') !== -1 && html.indexOf('not offered as a one-tap fix') !== -1);
  check('footings: accept-all button offered', html.indexOf('Accept all 19 awaiting points') !== -1);
  check('footings: proposed columns are still designed while footings are blocked', html.indexOf('225 × 225') !== -1);
  check('footings: engineer name field present', html.indexOf('Engineer name') !== -1);
  check('footings: must-verify flagged', html.indexOf('Must verify') !== -1);
  check('footings: no footing card is drawn while blocked', html.indexOf('Pad footing plan') === -1);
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

console.log('\n== Footings route (Phase D) — live at the 150 kN/m² test bearing pressure ==');
{
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(flagship);
  const html = renderRoute('app/project/:id/footings', 'p-flag');
  check('footings live: route renders without throwing', html.length > 1000);
  check('footings live: summary shows 22 of 22 pass', html.indexOf('22 of 22 pass') !== -1);
  check('footings live: worst footing C2 listed', html.indexOf('Footing C2') !== -1);
  check('footings live: H3 foundations card present', html.indexOf('Foundations (Phase H3)') !== -1);
  check('footings live: footing-type choice per column present', html.indexOf('Footing type — ground-floor columns') !== -1);
  check('footings live: pile capacity input present (required, no default)', html.indexOf('Pile capacity (kN)') !== -1);
  check('footings live: footings by type shown (22 pad by default)', html.indexOf('22 pad') !== -1);
  check('footings live: footing card draws the plan with bars', html.indexOf('Pad footing plan') !== -1);
  check('footings live: footing card draws the section', html.indexOf('Pad footing section') !== -1);
  check('footings live: footing card shows the bearing check', html.indexOf('Bearing pressure') !== -1);
  check('footings live: footing card shows the two-thirds band note', html.indexOf('central band') !== -1);
  check('footings live: checks table has PASS/FAIL words', html.indexOf('✓ PASS') !== -1);
  check('footings live: traced steps shown', html.indexOf('Full steps') !== -1);
  check('footings live: edit form present', html.indexOf('Edit this footing') !== -1);
  // Z=3 SLAB-LEVEL RULE (31 Dec 2026): the before total is now 3866.2
  // (was 3592.9) and the unresolved transfer is 4566 kN rounded (was
  // 4880.5) — the first-floor load now reaches the footings through the
  // z=3 ceiling, so less is stranded on transfer columns.
  check('footings live: proposal totals show the before/after', html.indexOf('3866.2') !== -1 && html.indexOf('4566') !== -1);
  check('footings live: no ASSUMED badge (source is a soil report)', html.indexOf('ASSUMED — treat as unverified') === -1);
  check('footings live: back to Slabs', html.indexOf('Back to Slabs') !== -1);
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
  check('stairs: storey-height input present', html.indexOf('Storey height — floor to floor') !== -1);
  check('stairs: no stair card is drawn while blocked', html.indexOf('Side elevation') === -1);
  // Piece 2: the beams page no longer repeats other pages' status —
  // no Stairs line on the beams page any more.
  const beams = renderRoute('app/project/:id/beams', 'p-flag');
  check('beams: no Stairs line on the beams page', beams.indexOf('needs storey height') === -1);
}

console.log('\n== Stairs route (Phase E) — live at the 3000 mm test storey height ==');
{
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', storeyHeightMm: 3000 };
  A2S.store.saveProject(flagship);
  const html = renderRoute('app/project/:id/stairs', 'p-flag');
  check('stairs live: route renders without throwing', html.length > 1000);
  check('stairs live: summary shows 0 of 6 pass', html.indexOf('0 of 6 flights pass') !== -1);
  check('stairs live: worst flight ST1-F1 listed', html.indexOf('ST1-F1') !== -1);
  check('stairs live: worst ratio shown', html.indexOf('2.56') !== -1 || html.indexOf('2.559') !== -1);
  check('stairs live: card draws the stair side elevation', html.indexOf('Side elevation') !== -1);
  check('stairs live: card draws the waist cross-section', html.indexOf('1 m strip cross-section') !== -1);
  check('stairs live: card shows the riser and going', html.indexOf('riser 177') !== -1 && html.indexOf('going 240') !== -1);
  check('stairs live: card shows the effective span and trial waist', html.indexOf('effective span 5.44 m') !== -1 && html.indexOf('trial waist 300 mm') !== -1);
  check('stairs live: geometry failure is named in words', html.indexOf('too steep for its height') !== -1);
  check('stairs live: deflection failure is named in words', html.indexOf('deflect too much') !== -1);
  check('stairs live: Fix-it buttons present with text labels', html.indexOf('Thicken the waist to 300 mm') !== -1);
  check('stairs live: checks table has PASS/FAIL words', html.indexOf('✓ PASS') !== -1 && html.indexOf('✗ FAIL') !== -1);
  check('stairs live: traced steps shown', html.indexOf('Full steps') !== -1);
  check('stairs live: edit form present', html.indexOf('Edit this flight') !== -1);
  check('stairs live: reconciliation card present', html.indexOf('Reconciliation with the Phase A loads') !== -1);
  check('stairs live: reconciliation states the unresolved load is NOT resolved', html.indexOf('does NOT resolve') !== -1);
  check('stairs live: reconciliation states the slope-factor difference', html.indexOf('omitted the slope factor until the Phase F fix') !== -1);
  check('stairs live: transverse landing is listed as not designed', html.indexOf('NOT designed in this phase') !== -1);
  check('stairs live: the ×1.15 enhancement is stated as not applied', html.indexOf('NOT applied') !== -1);
  check('stairs live: storey height is shown on the card', html.indexOf('Storey height 3000 mm') !== -1);
  check('stairs live: engineer name field present', html.indexOf('Engineer name') !== -1);
  check('stairs live: must-verify flagged', html.indexOf('Must verify') !== -1);
  check('stairs live: back to Footings', html.indexOf('Back to Footings') !== -1);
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
  check('roof: pitch input present and marked required', html.indexOf('Pitch (degrees) — required') !== -1);
  check('roof: pitch standard stated beside it, no default', html.indexOf('Standard: 15–45° (BS 5268-3). No default') !== -1);
  check('roof: covering select present with the Nigerian standard stated', html.indexOf('long-span aluminium 0.55 mm, 0.019 kN/m² (Nigerian-typical, verified)') !== -1);
  check('roof: UK tile weights are flagged as UK references', html.indexOf('UK tile/slate weights are UK references') !== -1);
  check('roof: no truss is drawn while blocked', html.indexOf('Truss elevation') === -1);
  check('roof: wind section is shared with Phase A', html.indexOf('Wind — shared with the Phase A wind setting') !== -1);
  check('roof: engineer name field present', html.indexOf('Engineer name') !== -1);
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
  check('roof live: worst ratio shown', html.indexOf('0.989') !== -1);
  check('roof live: checks table has PASS/FAIL words', html.indexOf('✓ PASS') !== -1);
  check('roof live: traced steps shown', html.indexOf('Full steps') !== -1);
  check('roof live: no Fix-it offered on a passing roof (nothing to fix)', html.indexOf('Use a deeper section') === -1 && html.indexOf('Accept as-is') === -1);
  check('roof live: edit form present', html.indexOf('Edit this member') !== -1);
  check('roof live: bearing check shown', html.indexOf('Bearing at the wall plate') !== -1);
  check('roof live: deflection check shown', html.indexOf('Truss deflection') !== -1);
  check('roof live: bracing requirements stated with the source', html.indexOf('BS 5268-3 Annex A') !== -1);
  check('roof live: holding-down straps stated', html.indexOf('30×2.5') !== -1);
  check('roof live: stepped-outline flag is shown', html.indexOf('Stepped outline') !== -1);
  check('roof live: must-verify flagged', html.indexOf('Must verify') !== -1);
  check('roof live: no sideways-scroll trap (no fixed wide table)', html.indexOf('a2s-table-wrap') !== -1);
  // Piece 2: the beams page no longer repeats other pages' status —
  // no Roof line on the beams page any more.
  const beams = renderRoute('app/project/:id/beams', 'p-flag');
  check('beams: no Roof line on the beams page (live)', beams.indexOf('13 of 13 truss members pass') === -1 && beams.indexOf('48 trusses') === -1);
  // Reset to the bearing-only settings the Loads section expects.
  flagship.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT' };
  A2S.store.saveProject(flagship);
}

console.log('\n== Loads route (Phase B updates) ==');
{
  const html = renderRoute('app/project/:id/loads', 'p-flag');
  check('loads: route renders without throwing', html.length > 1000);
  check('loads: stepper shows Beams and Columns live', html.indexOf('Beams — live') !== -1 && html.indexOf('Columns — live') !== -1);
  check('loads: Table 2 enforcement wording', html.indexOf('Enforced in the takedown') !== -1);
  check('loads: non-reducible Qk shown on column cards', html.indexOf('non-reducible') !== -1);
  check('loads: transfer beams card present', html.indexOf('Transfer beams — Phase B') !== -1);
  check('loads: transfer card shows 0 resolved', html.indexOf('0 of 19') !== -1);
  check('loads: transfer card shows unresolved service', html.indexOf('still unresolved') !== -1);
  check('loads: transfer-columns Phase D card present', html.indexOf('Transfer columns — Phase D') !== -1);
  check('loads: Phase D card shows 19 points awaiting decision', html.indexOf('19 (0 accepted') !== -1 && html.indexOf('awaiting decision') !== -1);
  // Z=3 SLAB-LEVEL RULE (31 Dec 2026): the before total is now 3866.2
  // (was 3592.88) and the unresolved transfer 4565.99 kN (was 4880.5).
  check('loads: Phase D card shows the before/after footing totals', html.indexOf('3866.2') !== -1 && html.indexOf('4565.99') !== -1);
  check('loads: Phase D card links to the Footings page', html.indexOf('Review the proposal on the Footings page') !== -1);
  check('loads: Continue to Beams', html.indexOf('Continue to Beams') !== -1);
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
  check('detailing: bar marks are drawn (floor-prefixed)', html.indexOf('F0-') !== -1);
  check('detailing: FAILED members are flagged in words', html.indexOf('✗ FAILED') !== -1);
  check('detailing: TO CONFIRM lines are flagged in words', html.indexOf('TO CONFIRM') !== -1);
  check('detailing: detail sheets are drawn (beam elevation SVG)', html.indexOf('Detail sheet') !== -1 && html.indexOf('<svg') !== -1);
  check('detailing: curtailment is dimensioned on a beam sheet', html.indexOf('0.25L') !== -1);
  check('detailing: notes card tells the engineer to read before cutting steel', html.indexOf('read before cutting steel') !== -1);
  check('detailing: hanger-bar note present', html.indexOf('hanger bars') !== -1);
  check('detailing: stairs-blocked note present (no invented stair steel)', html.indexOf('Stairs blocked') !== -1);
  check('detailing: floor tabs present (whole + named floors)', html.indexOf('Whole project') !== -1 && html.indexOf('Ground floor') !== -1);
  check('detailing: member-type tabs present', html.indexOf('Beams (') !== -1 && html.indexOf('Columns (') !== -1 && html.indexOf('Slabs (') !== -1);
  check('detailing: Expand all / Collapse all buttons present', html.indexOf('Expand all') !== -1 && html.indexOf('Collapse all') !== -1);
  check('detailing: print button present with the expand-first warning', html.indexOf('Print / Save as PDF') !== -1 && html.indexOf('expand the sheets you want') !== -1);
  check('detailing: no fake PDF — the print note names Save as PDF from the browser dialog', html.indexOf('Save as PDF') !== -1);
  check('detailing: link to the CSV export present', html.indexOf('Download the BBS as CSV') !== -1);
  check('detailing: Continue to Report', html.indexOf('Continue to Report') !== -1);
  check('detailing: Back to Roof', html.indexOf('Back to Roof') !== -1);
  // Discoverability: the Detailing tab and stepper step appear on
  // the other pages too.
  const beams = renderRoute('app/project/:id/beams', 'p-flag');
  check('beams: Detailing tab present in the project tabs', beams.indexOf('/detailing') !== -1);
  check('beams: stepper shows Detailing live', beams.indexOf('Detailing — live') !== -1);
  // Report page gains the BBS summary with a link to Detailing.
  const reportHtml = renderRoute('app/project/:id/report', 'p-flag');
  check('report: BBS summary card present', reportHtml.indexOf('Bar bending schedule (Phase H2)') !== -1);
  check('report: BBS summary shows total steel', reportHtml.indexOf('of reinforcement in') !== -1);
  check('report: BBS summary links to Detailing', reportHtml.indexOf('/detailing') !== -1);
  // Export page gains the BBS CSV card and the detail-sheets card.
  const exportHtml = renderRoute('app/project/:id/export', 'p-flag');
  check('export: BBS CSV card present', exportHtml.indexOf('Bar bending schedule (CSV)') !== -1);
  check('export: BBS CSV file named .csv, never .pdf', exportHtml.indexOf('-bbs.csv') !== -1);
  check('export: detail-sheets print card present', exportHtml.indexOf('Detail sheets (print)') !== -1);
}

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('UI SMOKE TEST FAILED'); process.exit(1); }
console.log('ALL UI SMOKE CHECKS PASSED');
