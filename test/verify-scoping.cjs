// Project-scoping test (1 Jan 2027): restore last explicitly-opened
// project + explicit close + empty state only when none open.
// Same harness style as test/verify-design-ui.cjs (lines 12-211 of
// that file are reused verbatim below: no browser, no jsdom — a
// minimal document stub, the real engine/store/analysis/design
// modules, and the real views-app routes). Every behaviour in the
// fix-round test plan (a)-(h) is reproduced here against the REAL
// flagship project data through the live route, and the checks FAIL
// on the pre-fix code (nav resolved to the most-recent project and
// auto-opened the flagship; no open record, no close, no empty
// state). Where the harness cannot reproduce a live-only behaviour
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

// ---- setup: the real flagship as a user project + a second project ----
const flagship = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
flagship.id = 'p-sc-flag';
delete flagship.builtin;
const st = A2S.analysis.defaultSettings(3);
st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
st.stairUse = 'shared-stair';
st.roof = { deadBuildUp: 4.6, access: false };
flagship.analysis = { settings: st };
A2S.store.saveProject(flagship);

// (H8, 1 Jan 2027: the bungalow this used as the second project is
// deleted. The second project is now a flagship copy — opening it
// still proves the routes switch to a different project.)
const flagCopy = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
flagCopy.id = 'p-sc-flag2';
flagCopy.name = 'Flagship copy';
delete flagCopy.builtin;
A2S.store.saveProject(flagCopy);

const FLAG_NAME = '2-Storey Apartment Block with Ground-Floor Parking';
const COPY_NAME = 'Flagship copy';

function fakeRoot() { return makeEl('div'); }
function render(route, id) {
  const root = fakeRoot();
  const navs = [];
  const toasts = [];
  const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); }, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
}
function openSheets() {
  return bodyEl.children.filter(function (c) { return c.className && c.className.indexOf('a2s-sheet-overlay') !== -1; });
}
// Text inside a parsed element (the stub's innerHTML getter on a
// parsed child is empty — text lives in its text-node children).
function elText(el) {
  let t = '';
  (el.children || []).forEach(function (c) {
    if (c.nodeType === 3) t += c.textContent || '';
    else t += elText(c);
  });
  return t;
}
// Tap the ribbon's Home tab (the editor defaults to Model): the
// File group (New / Save / Close project) lives on Home.
function openHomeTab(root) {
  const tab = root.querySelector('[data-wb-tab="Home"]');
  if (tab) tab.click();
}
// The empty state must carry NO project data at all: no name, no
// member names, no counts, no FAIL badge, no storey/floor text.
function noProjectData(html) {
  return html.indexOf('2-Storey') === -1 && html.indexOf('Apartment Block') === -1 &&
    html.indexOf('74 cols') === -1 && html.indexOf('91 beams') === -1 &&
    html.indexOf('FAIL') === -1 && html.indexOf('B30') === -1 &&
    html.indexOf('Ground floor') === -1 && html.indexOf('First floor') === -1 &&
    html.indexOf('SITTING ROOM') === -1;
}
// Removal Worker B (1 Jan 2027, §3.30) — 'app/audit' is gone with
// the #/audit route; the audit trail lives on Issue as History.
const BARE_ROUTES = ['app/editor', 'app/checks', 'app/detail', 'app/report', 'app/issue', 'app/export', 'app/footings', 'app/roof', 'app/frame', 'app/loads', 'app/beams', 'app/columns', 'app/slabs', 'app/stairs', 'app/lateral', 'app/detailing', 'app/project-settings'];

console.log('\n== Project scoping (restore + explicit close + empty state) ==');

// ---- store API ----
eq('scoping: no open record on a fresh store', A2S.store.getOpenProjectId(), null);
check('scoping: set/get round-trips', (function () { A2S.store.setOpenProjectId('p-sc-flag'); var ok = A2S.store.getOpenProjectId() === 'p-sc-flag'; A2S.store.clearOpenProjectId(); return ok && A2S.store.getOpenProjectId() === null; })());
check('scoping: setOpenProjectId rejects empty / non-string ids', A2S.store.setOpenProjectId('') === false && A2S.store.setOpenProjectId(null) === false && A2S.store.getOpenProjectId() === null);

// ---- (a) FRESH state: every working route shows the empty state ----
A2S.store.clearOpenProjectId();
BARE_ROUTES.forEach(function (r) {
  const out = render(r, null);
  check('scoping (a): bare route ' + r + ' with nothing open shows "No project open"', out.html.indexOf('No project open') !== -1 && out.html.indexOf('data-a2s-no-project') !== -1, out.html.slice(0, 120));
  check('scoping (a): bare route ' + r + ' with nothing open carries no flagship data', noProjectData(out.html));
  check('scoping (a): bare route ' + r + ' with nothing open navigates nowhere (no auto-open)', out.navs.length === 0, out.navs.join(' | '));
  check('scoping (a): bare route ' + r + ' empty state offers Projects + flagship as an explicit choice', out.html.indexOf('href="#/app">Open Projects</a>') !== -1 && !!out.root.querySelector('[data-act="open-flagship"]'));
});
// Worker D3 (1 Jan 2027, D3) — the public routes carry NO bottom
// nav any more: the nav belongs to the app only (landing / How /
// FAQ are public pages). The old pins below asserted the shared
// nav's 5 stages + bare stage links on the public routes; they
// now assert its absence. The no-auto-open-example pin is kept
// (still 0). The app-side nav pins are untouched.
// Worker 7, 1 Jan 2027: 'examples' is gone (owner decision).
['', 'how', 'faq'].forEach(function (r) {
  const out = render(r, null);
  const items = out.root.querySelectorAll('.a2s-mnav-item');
  check('scoping (a): public route "' + (r || 'landing') + '" renders NO bottom nav (D3 — nav belongs to the app only)', items.length === 0 && out.html.indexOf('a2s-mnav') === -1, 'items=' + items.length);
  check('scoping (a): public route "' + (r || 'landing') + '" has no bottom-nav stage links at all', out.root.querySelectorAll('[data-wb-mnav]').length === 0);
  check('scoping (a): public route "' + (r || 'landing') + '" has no auto-open example button', out.root.querySelectorAll('[data-mnav-example]').length === 0);
});
// The global Settings page is global scope (profile + defaults):
// it shows no project data and is NOT an empty state.
{
  const out = render('app/settings', null);
  check('scoping (a): global Settings carries no project data', noProjectData(out.html) && out.html.indexOf('Saved defaults') !== -1);
}
// Going to the Projects list neither opens nor closes anything.
{
  const out = render('app', null);
  eq('scoping (a): rendering the dashboard leaves the open record empty', A2S.store.getOpenProjectId(), null);
  check('scoping (a): dashboard lists projects (listing is not opening)', out.html.indexOf(FLAG_NAME) !== -1);
}

// ---- (b) Explicitly open the flagship: working routes show ITS data ----
{
  const ed = render('app/project/:id/editor', 'p-sc-flag');
  eq('scoping (b): opening the flagship editor records it as the open project', A2S.store.getOpenProjectId(), 'p-sc-flag');
  // Fix round W5 (defect 7) — the editor crumb shows the Stitch
  // short name ("2-Storey Apartment Block · BS 8110 · 27.1 m ×
  // 9.01 m"), never the full name; the full name stays on the
  // dashboard card. The editor still names the real project.
  check('scoping (b): editor shows the flagship name (Stitch short name in the crumb)', ed.html.indexOf('2-Storey Apartment Block · BS 8110 · 27.1 m × 9.01 m') !== -1);
  check('scoping (b): editor top bar carries the close (x) button, desktop + phone', ed.root.querySelectorAll('[data-wb-close-project]').length === 2);
  check('scoping (b): close buttons are titled "Close project"', ed.root.querySelectorAll('[data-wb-close-project]').every(function (b) { return b.getAttribute('title') === 'Close project'; }));
  check('scoping (b): ribbon File menu carries "Close project"', (function () { openHomeTab(ed.root); const b = ed.root.querySelector('[data-wb-act="close-project"]'); return !!b && elText(b).indexOf('Close project') !== -1; })());
  const dash = render('app', null);
  check('scoping (b): dashboard marks the open project Current', dash.html.indexOf('>Current<') !== -1);
  check('scoping (b): dashboard shows Close only on the open project card', (function () {
    const cards = dash.root.querySelectorAll('[data-project]');
    let flagClose = 0, copyClose = 0;
    cards.forEach(function (c) {
      if (c.getAttribute('data-project') === 'p-sc-flag') flagClose = c.querySelectorAll('[data-act="close-project"]').length;
      if (c.getAttribute('data-project') === 'p-sc-flag2') copyClose = c.querySelectorAll('[data-act="close-project"]').length;
    });
    return flagClose === 1 && copyClose === 0;
  })());
  check('scoping (b): dashboard still shows the real flagship counts (74 cols · 91 beams)', dash.html.indexOf('74 cols · 91 beams') !== -1);
}

// ---- (c) RELOAD: the flagship is restored (continuity, not a leak) ----
{
  const ed = render('app/editor', null);
  check('scoping (c): bare Editor with the flagship open redirects to ITS editor', ed.navs.length === 1 && ed.navs[0] === '#/app/project/p-sc-flag/editor', ed.navs.join(' | '));
  const ch = render('app/checks', null);
  check('scoping (c): bare Checks with the flagship open redirects to ITS beams', ch.navs.length === 1 && ch.navs[0] === '#/app/project/p-sc-flag/beams', ch.navs.join(' | '));
  const fr = render('app/frame', null);
  check('scoping (c): bare Frame with the flagship open redirects to ITS frame', fr.navs.length === 1 && fr.navs[0] === '#/app/project/p-sc-flag/frame', fr.navs.join(' | '));
  const st = render('app/project-settings', null);
  check('scoping (c): bare Settings with the flagship open redirects to ITS editor', st.navs.length === 1 && st.navs[0] === '#/app/project/p-sc-flag/editor', st.navs.join(' | '));
  // The settings arrival opens the conditions modal over the editor.
  const ed2 = render('app/project/:id/editor', 'p-sc-flag');
  const sheets = openSheets();
  check('scoping (c): settings arrival opens the project settings (conditions) modal', sheets.length >= 1 && sheets.some(function (s) {
    const sheet = s.children[0];
    if (!sheet) return false;
    const body = sheet.querySelector('[data-cond-body]');
    return elText(sheet).indexOf('Design conditions') !== -1 && body && body.innerHTML.indexOf('Design settings') !== -1;
  }));
  // Close the modal again so later renders are clean.
  sheets.forEach(function (s) { if (s.parentNode) s.parentNode.removeChild(s); });
}

// ---- (d) Projects list and back: still open ----
{
  render('app', null);
  eq('scoping (d): going to Projects leaves the flagship open', A2S.store.getOpenProjectId(), 'p-sc-flag');
  const ed = render('app/editor', null);
  check('scoping (d): Editor after Projects still restores the flagship', ed.navs.length === 1 && ed.navs[0] === '#/app/project/p-sc-flag/editor', ed.navs.join(' | '));
}

// ---- (e) Explicit CLOSE from the top-bar x: empty state again ----
{
  const ed = render('app/project/:id/editor', 'p-sc-flag');
  const x = ed.root.querySelector('[data-wb-close-project]');
  x.click();
  eq('scoping (e): top-bar x clears the open record', A2S.store.getOpenProjectId(), null);
  check('scoping (e): top-bar x lands on the Projects list', ed.navs.length === 1 && ed.navs[0] === '#/app', ed.navs.join(' | '));
  check('scoping (e): top-bar x toasts the close', ed.toasts.some(function (t) { return t.indexOf('Project closed') !== -1; }), ed.toasts.join(' | '));
  const after = render('app/editor', null);
  check('scoping (e): Editor after close shows the empty state again', after.html.indexOf('No project open') !== -1 && noProjectData(after.html) && after.navs.length === 0);
}

// ---- (f) Open a DIFFERENT project: the routes switch, flagship data gone ----
{
  const ed = render('app/project/:id/editor', 'p-sc-flag2');
  eq('scoping (f): opening the flagship copy records it as the open project', A2S.store.getOpenProjectId(), 'p-sc-flag2');
  check('scoping (f): copy editor shows the copy, not the flagship', ed.html.indexOf(COPY_NAME) !== -1 && ed.html.indexOf(FLAG_NAME) === -1);
  const ch = render('app/checks', null);
  check('scoping (f): bare Checks now redirects to the copy, not the flagship', ch.navs.length === 1 && ch.navs[0] === '#/app/project/p-sc-flag2/beams', ch.navs.join(' | '));
  const dash = render('app', null);
  check('scoping (f): dashboard Current moved to the copy card', (function () {
    const cards = dash.root.querySelectorAll('[data-project]');
    let flagCur = false, copyCur = false;
    cards.forEach(function (c) {
      if (c.getAttribute('data-project') === 'p-sc-flag') flagCur = elText(c).indexOf('Current') !== -1;
      if (c.getAttribute('data-project') === 'p-sc-flag2') copyCur = elText(c).indexOf('Current') !== -1;
    });
    return copyCur && !flagCur;
  })());
}

// ---- (g) Reload with no open project: the empty state persists ----
{
  A2S.store.clearOpenProjectId();
  const ed = render('app/editor', null);
  check('scoping (g): Editor with no open project still shows the empty state (no auto-open)', ed.html.indexOf('No project open') !== -1 && noProjectData(ed.html) && ed.navs.length === 0);
  const fr = render('app/frame', null);
  check('scoping (g): Frame with no open project still shows the empty state', fr.html.indexOf('No project open') !== -1 && noProjectData(fr.html) && fr.navs.length === 0);
}

// ---- (h) Close from the x, reload, re-open: data back intact ----
{
  render('app/project/:id/editor', 'p-sc-flag');
  eq('scoping (h): flagship open again', A2S.store.getOpenProjectId(), 'p-sc-flag');
  const ed = render('app/project/:id/editor', 'p-sc-flag');
  ed.root.querySelector('[data-wb-close-project]').click();
  eq('scoping (h): x clears the record', A2S.store.getOpenProjectId(), null);
  check('scoping (h): x lands on the Projects list', ed.navs.indexOf('#/app') !== -1, ed.navs.join(' | '));
  const after = render('app/editor', null);
  check('scoping (h): working routes show the empty state after close', after.html.indexOf('No project open') !== -1 && noProjectData(after.html));
  eq('scoping (h): reload with no open project restores nothing', A2S.store.getOpenProjectId(), null);
  const again = render('app/editor', null);
  check('scoping (h): empty state persists across the reload', again.html.indexOf('No project open') !== -1 && again.navs.length === 0);
  // Re-open from the card (the card link target is the project route).
  const re = render('app/project/:id/editor', 'p-sc-flag');
  eq('scoping (h): re-opening records the flagship again', A2S.store.getOpenProjectId(), 'p-sc-flag');
  // Fix round W5 (defect 7) — the re-opened editor names the
  // project with the Stitch short name in the crumb (see (b)).
  check('scoping (h): re-opened flagship data is back intact', re.html.indexOf('2-Storey Apartment Block · BS 8110 · 27.1 m × 9.01 m') !== -1);
  const dash = render('app', null);
  check('scoping (h): re-opened flagship counts are back intact on its card', dash.html.indexOf('74 cols · 91 beams') !== -1);
  check('scoping (h): the project itself was never deleted by closing', A2S.store.getProject('p-sc-flag') !== null);
}

// ---- close from the dashboard card + from the File menu ----
{
  // Card Close: stays on the Projects list, project kept.
  const dash = render('app', null);
  const card = dash.root.querySelectorAll('[data-project]').filter(function (c) { return c.getAttribute('data-project') === 'p-sc-flag'; })[0];
  card.querySelector('[data-act="close-project"]').click();
  eq('scoping: dashboard card Close clears the record', A2S.store.getOpenProjectId(), null);
  check('scoping: dashboard card Close keeps the project (close is not delete)', A2S.store.getProject('p-sc-flag') !== null);
  check('scoping: dashboard card Close toasts the close', dash.toasts.some(function (t) { return t.indexOf('Project closed') !== -1; }), dash.toasts.join(' | '));
  // File menu Close: lands on the Projects list.
  render('app/project/:id/editor', 'p-sc-flag');
  const ed = render('app/project/:id/editor', 'p-sc-flag');
  openHomeTab(ed.root);
  ed.root.querySelector('[data-wb-act="close-project"]').click();
  eq('scoping: File menu Close clears the record', A2S.store.getOpenProjectId(), null);
  check('scoping: File menu Close lands on the Projects list', ed.navs.indexOf('#/app') !== -1, ed.navs.join(' | '));
}

// ---- empty-state flagship button: an explicit choice, to that stage ----
{
  A2S.store.clearOpenProjectId();
  const out = render('app/checks', null);
  out.root.querySelector('[data-act="open-flagship"]').click();
  check('scoping: empty-state flagship button opens the flagship into Checks', out.navs.length === 1 && out.navs[0] === '#/app/project/p-sc-flag/beams', out.navs.join(' | '));
  const opened = render('app/project/:id/beams', 'p-sc-flag');
  eq('scoping: the explicitly opened flagship is recorded', A2S.store.getOpenProjectId(), 'p-sc-flag');
  // DD5 (2 Jan 2027) — the full project name lived in the Beams
  // H1 as well as in the top-bar crumb. The crumb is the one
  // home for the name now (shown in its established shortened
  // form, cut at " with " — "2-Storey Apartment Block"), and the
  // page still shows the flagship's own data (its members).
  check('scoping: the explicitly opened flagship shows its data', opened.html.indexOf('2-Storey Apartment Block') !== -1 && opened.html.indexOf('B17') !== -1);
}

// ---- stale record: a deleted project reads as no open project ----
{
  A2S.store.setOpenProjectId('p-sc-flag2');
  A2S.store.deleteProject('p-sc-flag2');
  const out = render('app/editor', null);
  check('scoping: a deleted open project renders the empty state, not an error', out.html.indexOf('No project open') !== -1 && noProjectData(out.html));
  eq('scoping: the stale record clears itself', A2S.store.getOpenProjectId(), null);
}

// ---- cleanup: the suite's own projects leave no trace ----
A2S.store.clearOpenProjectId();
A2S.store.deleteProject('p-sc-flag');
A2S.store.deleteProject('p-sc-flag2');

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('SCOPING TEST FAILED'); process.exit(1); }
console.log('ALL SCOPING CHECKS PASSED');
