// Arch2Struct MVP — test/verify-fix-round2-d3.cjs
// Follow-up round Worker D3 (1 Jan 2027) — issue D3: the bottom nav
// (Projects / Editor / Checks / Detail / Settings) must NOT show on
// the landing page or any public route; it belongs to the app only.
//
// DIAGNOSIS, proven from the code (each item is asserted below):
// Stage 3 Item 4 deliberately put a shared mobile bottom nav
// (.a2s-mnav, wbPublicMnavHTML in js/views-app.js:5731, re-exported
// as A2S.viewsApp.publicMnavHTML) on EVERY non-project page —
// "dashboard, wizard, settings, import, and the public pages"
// (views-app.js:5703-5713, finding 7). The three public route
// renderers in js/views-public.js appended it: landing
// (the '' route, ~line 861), How (the 'how' route, ~line 922)
// and FAQ (the 'faq' route, ~line 1034). The CSS in
// css/main.css hides .a2s-mnav on desktop (display:none) but shows
// it as a fixed 56px grid at <=899px — so on a phone the nav was
// present AND visible on the landing page, exactly as the owner
// reported ("especially on mobile"). The app routes keep their nav
// through separate paths that this fix does not touch: the project
// shell nav (.a2s-wb-mnav, wbMobileNavHTML) and the app non-project
// pages (dashboard / wizard / import / settings / bare-stage empty
// states) via their own wbPublicMnavHTML calls in views-app.js.
//
// FIX (js/views-public.js only, no data/engine change): the three
// public renderers no longer append the nav, and the now-unused
// local publicMnavHTML / bindPublicMnav wrappers are removed, so
// no public route can render either bottom-nav variant. The fix is
// route-gated by construction — any public route renders no nav,
// any #/app/... route renders it exactly as before — and it is
// general, not landing-only and not tied to any project.
//
// Written FAIL-BEFORE: run against the pre-fix code it fails on
// the fix items (sections A1-A3, B, D below); after the fix it
// passes. Fail-before numbers are in the build log.
//
// Harness limits (stated, not claimed): the stub has no layout,
// paint or media-query evaluation, so "at 390 px / 1280 px" here
// means the render path produces no nav element at either width
// (the render does not branch on width — views-public.js carries
// no innerWidth/clientWidth condition, asserted in E5) and the CSS
// media query that WOULD have shown it on a phone is asserted
// separately in A5/A6. The live-browser re-check (desktop AND
// 390 px) must still confirm on the live site: no bottom nav on
// landing / How / FAQ, bottom nav present inside the app. Never
// DONE on harness alone.
//
// How to run: node test/verify-fix-round2-d3.cjs
// (run from ~/workspace/arch2struct/mvp — paths below are absolute.)
//
// Same harness style as test/verify-scoping.cjs (no browser, no
// jsdom — a minimal document stub, the real engine/store/analysis/
// design modules, and the real views-app + views-public routes).
// Every behaviour is reproduced here against the REAL flagship
// project data through the live route. Where the harness cannot
// reproduce a live-only behaviour (real layout / media-query
// evaluation, real render at 390px), the build log says so
// explicitly — this file claims no coverage for those.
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

const fs = require('fs');
const mainCss = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/css/main.css', 'utf8');
const vpSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-public.js', 'utf8');
const vaSrc = fs.readFileSync('/home/hatch/workspace/arch2struct/mvp/js/views-app.js', 'utf8');

function fakeRoot() { return makeEl('div'); }
function render(route, id) {
  const root = fakeRoot();
  const navs = [];
  const toasts = [];
  const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); }, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
}
function navSummary(out) {
  return {
    fixed: out.root.querySelectorAll('.a2s-mnav').length,
    fixedItems: out.root.querySelectorAll('.a2s-mnav-item').length,
    shell: out.root.querySelectorAll('.a2s-wb-mnav').length,
    shellItems: out.root.querySelectorAll('.a2s-wb-mnav-item').length,
    anyMnavLink: out.root.querySelectorAll('[data-wb-mnav]').length
  };
}

/* Real figures, recomputed independently from the engine — the
   suite never trusts the rendered numbers, it re-derives them. */
const prefs = A2S.store.defaultPrefs();
const flagshipEx = A2S.data.EXAMPLES[0];
const perFloor = flagshipEx.storeys.map(function (f) { return A2S.engine.generateLayout(f, prefs); });
let totCols = 0, totBeams = 0;
perFloor.forEach(function (r) { totCols += r.columns.length; totBeams += r.beams.length; });

// ---- setup: the real flagship as a user project (for the app-side
// checks); the public-route checks run with nothing open. ----
const flagship = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
flagship.id = 'p-d3-flag';
delete flagship.builtin;
const st = A2S.analysis.defaultSettings(3);
st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
st.stairUse = 'shared-stair';
st.roof = { deadBuildUp: 4.6, access: false };
flagship.analysis = { settings: st };
A2S.store.saveProject(flagship);

console.log('== Follow-up Worker D3 (D3): no bottom nav on public routes ==');
console.log('   (independent re-derivation: flagship ' + totCols + ' cols / ' + totBeams + ' beams)');

/* ---------- A. Root cause, proven from the code ---------- */
{
  // The three public renderers, sliced out of views-public.js by
  // their route markers. Pre-fix each slice appends the shared
  // mobile nav (publicMnavHTML(null)); post-fix none does.
  const landStart = vpSrc.indexOf("A2S.routes[''] = function");
  const howStart = vpSrc.indexOf("A2S.routes['how'] = function");
  const faqStart = vpSrc.indexOf("A2S.routes['faq'] = function");
  const landSrc = vpSrc.slice(landStart, howStart);
  const howSrc = vpSrc.slice(howStart, faqStart);
  const faqSrc = vpSrc.slice(faqStart);
  check('A0: views-public.js carries no public-nav call at all (wrappers + 3 call sites gone)',
    vpSrc.indexOf('publicMnavHTML(') === -1 && vpSrc.indexOf('bindPublicMnav(') === -1,
    'occurrences left: publicMnavHTML(= ' + (vpSrc.split('publicMnavHTML(').length - 1) + ' bindPublicMnav(= ' + (vpSrc.split('bindPublicMnav(').length - 1));
  check('A1: the landing renderer no longer appends the bottom nav', landSrc.indexOf('publicMnavHTML') === -1);
  check('A2: the How renderer no longer appends the bottom nav', howSrc.indexOf('publicMnavHTML') === -1);
  check('A3: the FAQ renderer no longer appends the bottom nav', faqSrc.indexOf('publicMnavHTML') === -1);
  // Guard: the nav builder itself survives — the app routes still
  // call it (dashboard, wizard, import, settings, bare-stage empty
  // states, project-settings) plus its own definition. The fix
  // removes the nav from public routes, not from the app.
  const appCalls = (vaSrc.match(/wbPublicMnavHTML\(/g) || []).length;
  check('A4: views-app.js still renders the nav on app routes (builder + 6 app call sites)', appCalls >= 7, 'wbPublicMnavHTML( occurrences=' + appCalls);
  check('A4b: the public-nav export still exists for the app routes', typeof A2S.viewsApp.publicMnavHTML === 'function');
  // Mechanism proof: the CSS that made the pre-fix nav VISIBLE on
  // a phone (and merely hidden on desktop) is unchanged — the
  // fail-before below is a real visibility failure, not just a DOM
  // presence one. Pre-fix the landing DOM held the nav AND this
  // rule displayed it at <=899px.
  check('A5: CSS still shows the shared nav as a fixed grid at phone width (the pre-fix visibility mechanism)',
    mainCss.indexOf('.a2s-mnav { display: none; }') !== -1 &&
    mainCss.indexOf('@media (max-width: 899px)') !== -1 &&
    mainCss.indexOf('.a2s-mnav {\n    display: grid;') !== -1);
  check('A6: CSS still hides the shared nav on desktop (display:none) — unchanged, app pages keep their own nav rules',
    mainCss.indexOf('.a2s-mnav { display: none; }') !== -1);
}

/* ---------- B. Public routes render NO bottom nav, at either width ----------
   The stub has no layout, so "desktop AND mobile widths" means the
   render path produces no nav element at innerWidth 1280 and at
   innerWidth 390 (the render does not branch on width — see E5 —
   and the CSS in A5/A6 is what decides visibility from the DOM). */
{
  const publicRoutes = [
    { route: '', name: 'landing', content: 'Upload a DXF plan' },
    { route: 'how', name: 'how', content: 'How Arch2Struct works' },
    { route: 'faq', name: 'faq', content: 'Frequently asked questions' }
  ];
  [1280, 390].forEach(function (w) {
    globalThis.innerWidth = w;
    publicRoutes.forEach(function (pr) {
      const out = render(pr.route, null);
      const s = navSummary(out);
      check('B1: ' + pr.name + ' at ' + w + 'px renders no fixed bottom nav element',
        s.fixed === 0, 'a2s-mnav=' + s.fixed);
      check('B2: ' + pr.name + ' at ' + w + 'px renders no bottom-nav items at all',
        s.fixedItems === 0 && s.anyMnavLink === 0, 'items=' + s.fixedItems + ' data-wb-mnav=' + s.anyMnavLink);
      check('B3: ' + pr.name + ' at ' + w + 'px renders no shell nav either (neither variant leaks onto a public route)',
        s.shell === 0 && s.shellItems === 0, 'wb-mnav=' + s.shell);
    });
  });
  // The pages themselves are intact — the fix removed only the nav.
  globalThis.innerWidth = 1280;
  publicRoutes.forEach(function (pr) {
    const out = render(pr.route, null);
    check('B4: ' + pr.name + ' content is intact after the fix', out.html.indexOf(pr.content) !== -1);
  });
}

/* ---------- C. App routes still show the bottom nav ---------- */
{
  A2S.store.clearOpenProjectId();
  globalThis.innerWidth = 390;
  // C1: dashboard (#/app) — the fixed nav, Projects active.
  {
    const out = render('app', null);
    const s = navSummary(out);
    check('C1: dashboard renders the fixed bottom nav (5 stages)', s.fixed === 1 && s.fixedItems === 5, 'fixed=' + s.fixed + ' items=' + s.fixedItems);
    check('C1b: dashboard nav has Projects active', (out.root.querySelector('[data-wb-mnav="projects"]') || { getAttribute: function () { return null; } }).getAttribute('aria-current') === 'page');
  }
  // C2: bare Editor with NOTHING open — the empty state (B1/B2
  // scoping intact) AND the fixed nav, Editor active.
  {
    const out = render('app/editor', null);
    const s = navSummary(out);
    check('C2: bare Editor with nothing open still shows the empty state (scoping B1/B2 intact)',
      out.html.indexOf('No project open') !== -1 && out.html.indexOf('data-a2s-no-project') !== -1);
    check('C2b: bare Editor empty state still renders the fixed bottom nav (5 stages)', s.fixed === 1 && s.fixedItems === 5, 'fixed=' + s.fixed + ' items=' + s.fixedItems);
    check('C2c: bare Editor nav has Editor active', (out.root.querySelector('[data-wb-mnav="editor"]') || { getAttribute: function () { return null; } }).getAttribute('aria-current') === 'page');
    eq('C2d: rendering the empty state opens nothing', A2S.store.getOpenProjectId(), null);
  }
  // C3: Editor with a project open — redirects into the project
  // editor, which carries the in-flow SHELL nav, not the fixed one.
  {
    const ed = render('app/project/:id/editor', 'p-d3-flag');
    eq('C3: opening the flagship editor records it as the open project', A2S.store.getOpenProjectId(), 'p-d3-flag');
    const s = navSummary(ed);
    check('C3b: project editor renders the in-flow shell nav (5 stages)', s.shell === 1 && s.shellItems === 5, 'shell=' + s.shell + ' items=' + s.shellItems);
    check('C3c: project editor renders NO fixed nav (the shell nav is the phone nav there)', s.fixed === 0 && s.fixedItems === 0, 'fixed=' + s.fixed);
    check('C3d: bare Editor with a project open redirects into it', (function () {
      const b2 = render('app/editor', null);
      return b2.navs.indexOf('#/app/project/p-d3-flag/editor') !== -1;
    })(), 'expected nav to #/app/project/p-d3-flag/editor');
  }
  // C4: the other app non-project pages keep the fixed nav.
  ['app/new', 'app/settings', 'app/import'].forEach(function (r) {
    const out = render(r, null);
    const s = navSummary(out);
    check('C4: app route ' + r + ' still renders the fixed bottom nav (5 stages)', s.fixed === 1 && s.fixedItems === 5, 'fixed=' + s.fixed + ' items=' + s.fixedItems);
  });
  // C5: bare stage empty states keep the fixed nav.
  A2S.store.clearOpenProjectId();
  ['app/checks', 'app/detail'].forEach(function (r) {
    const out = render(r, null);
    const s = navSummary(out);
    check('C5: bare stage ' + r + ' with nothing open still renders the fixed bottom nav (5 stages)', s.fixed === 1 && s.fixedItems === 5 && out.html.indexOf('No project open') !== -1, 'fixed=' + s.fixed + ' items=' + s.fixedItems);
  });
}

/* ---------- D. Navigating landing -> app -> landing toggles the nav ---------- */
{
  A2S.store.clearOpenProjectId();
  globalThis.innerWidth = 390;
  const seq = [];
  seq.push(navSummary(render('', null)));          // landing: no nav
  seq.push(navSummary(render('app', null)));       // dashboard: fixed nav
  seq.push(navSummary(render('', null)));          // landing again: no nav
  check('D1: landing -> dashboard -> landing toggles the nav (absent, present, absent)',
    seq[0].fixed === 0 && seq[0].fixedItems === 0 &&
    seq[1].fixed === 1 && seq[1].fixedItems === 5 &&
    seq[2].fixed === 0 && seq[2].fixedItems === 0,
    JSON.stringify(seq.map(function (s) { return { fixed: s.fixed, items: s.fixedItems }; })));
  // With a project open: landing -> project editor -> landing.
  const ed = render('app/project/:id/editor', 'p-d3-flag');
  const sEd = navSummary(ed);
  const landAfter = navSummary(render('', null));
  check('D2: landing -> project editor -> landing toggles the nav (absent, shell nav, absent)',
    sEd.shell === 1 && sEd.shellItems === 5 && sEd.fixed === 0 &&
    landAfter.fixed === 0 && landAfter.fixedItems === 0 && landAfter.shell === 0,
    'editor shell=' + sEd.shell + ' fixed=' + sEd.fixed + ' | landing fixed=' + landAfter.fixed + ' shell=' + landAfter.shell);
  check('D3: visiting public routes neither opens nor closes the project',
    A2S.store.getOpenProjectId() === 'p-d3-flag', 'open=' + A2S.store.getOpenProjectId());
  // How / FAQ in the same toggle: app -> how -> app.
  const howMid = navSummary(render('how', null));
  const dashAfter = navSummary(render('app', null));
  check('D4: dashboard -> how -> dashboard toggles the nav (present, absent, present)',
    dashAfter.fixed === 1 && howMid.fixed === 0 && howMid.fixedItems === 0,
    'how fixed=' + howMid.fixed + ' | dashboard fixed=' + dashAfter.fixed);
}

/* ---------- E. Guards: data, engine numbers and the steel factor ---------- */
{
  eq('E1: EXAMPLES data untouched (exactly 1 entry, the flagship)', A2S.data.EXAMPLES.length, 1);
  check('E1b: that entry is still the flagship apartment-3storey', A2S.data.EXAMPLES[0] && A2S.data.EXAMPLES[0].id === 'apartment-3storey');
  eq('E2: flagship figures unchanged (74 columns / 91 beams, re-derived)', totCols + '/' + totBeams, '74/91');
  check('E3: the 0.95 vs 0.87 steel factor is untouched (trace still As = M/(0.87·fy·z))',
    vpSrc.indexOf('As = M/(0.87·fy·z)') !== -1);
  check('E4: no public route links at a project (no /project/ href in any public nav — vacuous now, still asserted)',
    (function () {
      return ['', 'how', 'faq'].every(function (r) {
        const out = render(r, null);
        return out.html.indexOf('/project/') === -1;
      });
    })());
  check('E5: the fix is width-independent (no viewport-width condition anywhere in views-public.js)',
    vpSrc.indexOf('innerWidth') === -1 && vpSrc.indexOf('clientWidth') === -1);
}

// ---- cleanup: the suite's own project leaves no trace ----
A2S.store.clearOpenProjectId();
A2S.store.deleteProject('p-d3-flag');

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures) { console.log('WORKER D3 CHECKS FAILED'); process.exit(1); }
console.log('ALL WORKER D3 CHECKS PASSED');
process.exit(0);
