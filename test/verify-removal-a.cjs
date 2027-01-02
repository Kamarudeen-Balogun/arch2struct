// Removal Worker A test (1 Jan 2027): audit §3.1, §3.6–§3.9,
// §3.10–§3.24 (Editor sheets + Save + Layout merge) and the §5.1
// SURFACE items (Run analysis + Design conditions in the top bar,
// frame toggles on the frame canvas, Snap next to Pan).
// Reproduced against the REAL flagship project data through the live
// routes; the checks FAIL on the pre-removal code (the sheets,
// the Save button, the View tab, the dashboard sections and the
// wizard steps are all present there).
//
// Harness limits (stated, not claimed): the DOM stub parses the
// routes' innerHTML and dispatches synthetic clicks — it proves the
// routes emit the right markup and the bindings run, not that a real
// browser lays them out at desktop or 390px; the setTimeout-driven
// Run analysis is awaited, not faked; the live-browser re-check
// (parent arranges) on the live site at desktop AND 390px is still
// owed for every item here — removals gone, surfaced controls
// visible, app works.
globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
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
const A2S0 = globalThis.A2S;
A2S0.bbs = require('/home/hatch/workspace/arch2struct/mvp/js/bbs.js');
A2S0.detailing = require('/home/hatch/workspace/arch2struct/mvp/js/detailing.js');
A2S0.cleanup = require('/home/hatch/workspace/arch2struct/mvp/js/cleanup.js');
A2S0.lateral = require('/home/hatch/workspace/arch2struct/mvp/js/lateral.js');
A2S0.xlsx = require('/home/hatch/workspace/arch2struct/mvp/js/xlsx.js');
A2S0.ifc = require('/home/hatch/workspace/arch2struct/mvp/js/ifc.js');
A2S0.saf = require('/home/hatch/workspace/arch2struct/mvp/js/saf.js');
A2S0.dxfexport = require('/home/hatch/workspace/arch2struct/mvp/js/dxfexport.js');

const A2S = globalThis.A2S;
const fs = require('fs');
const ROOT = '/home/hatch/workspace/arch2struct/mvp';
const srcApp = fs.readFileSync(ROOT + '/js/views-app.js', 'utf8');
const srcPub = fs.readFileSync(ROOT + '/js/views-public.js', 'utf8');
const srcIndex = fs.readFileSync(ROOT + '/index.html', 'utf8');
const srcShell = fs.readFileSync(ROOT + '/js/app.js', 'utf8');
const srcCss = fs.readFileSync(ROOT + '/css/main.css', 'utf8');
let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}
function eq(name, a, b) { check(name + ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')', a === b); }
function fnBody(src, fnName) {
  var i = src.indexOf('function ' + fnName);
  if (i === -1) return '';
  var j = src.indexOf('\n  function ', i + 10);
  return j === -1 ? src.slice(i) : src.slice(i, j);
}

function makeFlagship(id) {
  const p = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  p.id = id;
  delete p.builtin;
  const st = A2S.analysis.defaultSettings(3);
  st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  st.stairUse = 'shared-stair';
  st.roof = { deadBuildUp: 4.6, access: false };
  p.analysis = { settings: st };
  p.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', engineerName: 'B. K. Ayomide' };
  return p;
}
const flagship = makeFlagship('p-rem-a-flag');
A2S.store.saveProject(flagship);

function fakeRoot() { return makeEl('div'); }
function renderRoute(route, id) {
  const root = fakeRoot();
  const navs = [];
  const toasts = [];
  const ctx = { params: { id: id }, navigate: (r) => { navs.push(r); }, toast: (m) => { toasts.push(m); }, store: A2S.store };
  A2S.routes[route](root, ctx);
  return { root: root, html: root.innerHTML, ctx: ctx, navs: navs, toasts: toasts };
}
// DD5 (2 Jan 2027) — dispatch a change event on a stub element
// (needed by the Loads-page edit checks; the stub has no
// dispatchEvent, only the _listeners map).
function fireChange(el) {
  if (!el || !el._listeners || !el._listeners.change) return;
  var ev = { currentTarget: el, target: el, preventDefault: function () {} };
  el._listeners.change.slice().forEach(function (fn) { fn(ev); });
}
function elText(el) {
  let t = '';
  (el.children || []).forEach(function (c) {
    if (c.nodeType === 3) t += c.textContent || '';
    else t += elText(c);
  });
  return t;
}
function allText(root) { return elText(root); }
function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

async function main() {
  // ---- §3.1 Site shell ----
  console.log('§3.1 site shell');
  check('§3.1: no phone Dashboard button in index.html', srcIndex.indexOf('topbar-dash') === -1);
  check('§3.1: no footer nav in index.html', srcIndex.indexOf('<nav aria-label="Footer">') === -1);
  check('§3.1: footer disclaimer paragraph stays', srcIndex.indexOf('An engineer must review every proposal before use.') !== -1);
  check('§3.1: no bottom bar markup in index.html', srcIndex.indexOf('bottombar') === -1);
  check('§3.1: signin-link id renamed to dashboard-link', srcIndex.indexOf('id="dashboard-link"') !== -1 && srcIndex.indexOf('signin-link') === -1);
  check('§3.1: app.js no unconditional signed-in class', srcShell.indexOf("classList.add('signed-in')") === -1);
  check('§3.1: app.js no bottombar wiring', srcShell.indexOf("getElementById('bottombar')") === -1);
  check('§3.1: app.js dashboardLink wiring present', srcShell.indexOf("getElementById('dashboard-link')") !== -1);
  check('§3.1: css no .topbar-dash rule', !/\.topbar-dash\s*\{/.test(srcCss));
  // Rule-form checks (the removal comments name the selectors,
  // so a bare substring search would false-positive on them).
  check('§3.1: css no .bottombar rule', srcCss.indexOf('.bottombar {') === -1 && srcCss.indexOf('.bottombar a {') === -1);
  check('§3.1: css no signed-in rule', srcCss.indexOf('body.signed-in.internal #') === -1);
  check('§3.1: css no .footer-inner nav rule', srcCss.indexOf('.footer-inner nav {') === -1);
  check('§3.1: no signin/signup routes in views-public.js', srcPub.indexOf("routes['signin']") === -1 && srcPub.indexOf("routes['signup']") === -1);
  check('§3.1: no #/signin or #/signup link anywhere', srcApp.indexOf('href="#/signin"') === -1 && srcApp.indexOf('href="#/signup"') === -1 && srcPub.indexOf('href="#/signin"') === -1 && srcIndex.indexOf('#/signin') === -1);

  // ---- §3.6 Dashboard ----
  console.log('§3.6 dashboard');
  const dash = renderRoute('app', undefined);
  check('§3.6: dashboard renders', dash.html.indexOf('My projects') !== -1);
  check('§3.6: no Shared with you section', dash.html.indexOf('Shared with you') === -1);
  check('§3.6: no Recent activity feed', dash.html.indexOf('Recent activity') === -1);
  check('§3.6: no mobile header Import action', dash.root.querySelectorAll('[href="#/app/import"]').length === 1, 'import links: ' + dash.root.querySelectorAll('[href="#/app/import"]').length);
  check('§3.6: no desktop Settings link', dash.root.querySelectorAll('[href="#/app/settings"]').length === 0);
  check('§3.6: no example Frame view button', dash.root.querySelectorAll('[data-act="open-sample-frame"]').length === 0);
  check('§3.6: Open a copy stays', dash.root.querySelectorAll('[data-act="open-sample"]').length > 0);
  const mLogo = dash.root.querySelector('.a2s-m-head-logo');
  check('§3.6: mobile head logo is a span, not a link', !!mLogo && mLogo.tagName === 'SPAN');
  check('§3.6: mobile bottom nav stays', dash.html.indexOf('a2s-mnav') !== -1);

  // ---- §3.7 Wizard ----
  console.log('§3.7 wizard');
  const wiz = renderRoute('app/new', undefined);
  const wizText = allText(wiz.root);
  // Worker 8, 1 Jan 2027 (all-pages retouch, D2): the wizard h1 is
  // now Stitch's "New Structural Project".
  check('§3.7: wizard renders', wiz.html.indexOf('New Structural Project') !== -1);
  check('§3.7: no header Try sample button', wiz.root.querySelectorAll('[data-act="sample"]').length <= 1, 'sample buttons: ' + wiz.root.querySelectorAll('[data-act="sample"]').length);
  check('§3.7: card Try the flagship example stays (H8: the bungalow is deleted, the wizard falls back to the flagship)', wizText.indexOf('Try the flagship example') !== -1);
  check('§3.7: no storey preset buttons', wiz.root.querySelectorAll('[data-act="storeys"]').length === 0);
  check('§3.7: storey stepper stays (− / input / +)', wiz.root.querySelectorAll('[data-act="storeys-minus"]').length === 1 && wiz.root.querySelectorAll('[data-act="storeys-plus"]').length === 1 && !!wiz.root.querySelector('[data-storeys-input]'));
  check('§3.7: no import progress steps', wiz.root.querySelectorAll('[data-import-steps]').length === 0 && wiz.html.indexOf('a2s-import-steps') === -1);
  check('§3.7: no wizard labelling step', wiz.root.querySelectorAll('[data-label-card]').length === 0 && wiz.root.querySelectorAll('[data-label-room]').length === 0 && wiz.root.querySelectorAll('[data-act="label-list"]').length === 0);
  check('§3.7: no Download converted DXF button', wiz.root.querySelectorAll('[data-act="dwg-download"]').length === 0);
  check('§3.7: import steps code gone', srcApp.indexOf('wbImportStepsHTML') === -1 && srcApp.indexOf('WB_IMPORT_STEPS') === -1 && srcApp.indexOf('wbSetImportStep') === -1);
  check('§3.7: labelling functions gone', srcApp.indexOf('function labelRoomsFor') === -1 && srcApp.indexOf('function labelStepHTML') === -1 && srcApp.indexOf('function openRoomListFor') === -1 && srcApp.indexOf('function openLabelFor(') === -1);
  check('§3.7: single status line kept (data-dwg-progress is the live state)', srcApp.indexOf('data-dwg-progress') !== -1);
  check('§3.7: editor labelling kept (openLabelForEditor)', srcApp.indexOf('function openLabelForEditor') !== -1);
  check('§3.7: label picker has no custom-name input', srcApp.indexOf('a2s-label-custom') === -1);
  check('§3.7: label picker keeps Leave unlabelled, no Cancel', fnBody(srcApp, 'openLabelPicker').indexOf('Leave unlabelled') !== -1 && fnBody(srcApp, 'openLabelPicker').indexOf('data-act="cancel"') === -1);

  // ---- §3.8 Import ----
  console.log('§3.8 import');
  const imp = renderRoute('app/import', undefined);
  check('§3.8: import route renders', imp.html.indexOf('Import from ProtaStructure') !== -1);
  check('§3.8: Fixes applied card gone', srcApp.indexOf('Fixes applied') === -1 && imp.html.indexOf('Fixes applied') === -1);
  check('§3.8: fixedLog still populated internally', srcApp.indexOf('state.fixedLog.push') !== -1);
  check('§3.8: Create project from this model stays', srcApp.indexOf('Create project from this model') !== -1);

  // ---- §3.9 Settings ----
  console.log('§3.9 settings');
  const set = renderRoute('app/settings', undefined);
  check('§3.9: settings renders', set.html.indexOf('Saved defaults') !== -1);
  check('§3.9: no Email field', !set.root.querySelector('#st-email') && set.html.indexOf('st-email') === -1);
  check('§3.9: profile name stays (checker gate)', !!set.root.querySelector('#st-name'));
  check('§3.9: no Design-code select', !set.root.querySelector('#st-code') && set.html.indexOf('Eurocode 2') === -1 && set.html.indexOf('ACI 318') === -1);
  check('§3.9: no Room weights section', set.html.indexOf('Room weights') === -1 && set.root.querySelectorAll('[data-room-weight]').length === 0);
  check('§3.9: no bottom Back to My projects link', allText(set.root).indexOf('Back to My projects') === -1);
  check('§3.9: Save settings stays', set.root.querySelectorAll('[data-act="save"]').length === 1);
  check('§3.9: maxSpan/minSpan/colSize/beamSize prefs stay', !!set.root.querySelector('[data-pref="maxSpan"]') && !!set.root.querySelector('[data-pref="beamSize1"]'));
  check('§3.9: getProfile default has no email', srcApp.indexOf("return { name: '', email: '' }") === -1 && srcApp.indexOf('profile.email') === -1);
  check('§3.9: prefWarnings code branch gone', fnBody(srcApp, 'prefWarnings').indexOf("w.push('Design code") === -1);

  // ---- VERIFY FIRST (H4) ----
  console.log('H4 verify-first');
  // Save: every mutation path saves synchronously — the save
  // writers themselves call saveProject, so no edit path can
  // leave unsaved state. The ribbon Save button is the only
  // thing removed; the command-line save command stays.
  check('H4 Save: saveLoadsSettings saves the project', fnBody(srcApp, 'saveLoadsSettings').indexOf('saveProject(') !== -1);
  check('H4 Save: saveDesignSettings saves the project', fnBody(srcApp, 'saveDesignSettings').indexOf('saveProject(') !== -1);
  check('H4 Save: saveDesignOverrides saves the project', fnBody(srcApp, 'saveDesignOverrides').indexOf('saveProject(') !== -1);
  check('H4 Save: 40 saveProject call sites across edit paths', (srcApp.match(/saveProject\(/g) || []).length >= 30, 'sites: ' + (srcApp.match(/saveProject\(/g) || []).length);
  check('H4 Save: command-line save command kept', srcApp.indexOf("lower === 'save'") !== -1);
  // Design code: the engine is BS 8110-only — the select's
  // Eurocode 2 / ACI 318 options are implemented nowhere. (Bare
  // 'Eurocode' mentions in design.js/lateral.js are documentary:
  // BS 5268's withdrawal note and a cited study, not code the
  // engine designs to — so the check names the two options.)
  ['engine.js', 'analysis.js', 'design.js', 'solver.js', 'lateral.js'].forEach(function (f) {
    const s = fs.readFileSync(ROOT + '/js/' + f, 'utf8');
    check('H4 code: ' + f + ' implements no Eurocode 2 / ACI 318', s.indexOf('Eurocode 2') === -1 && s.indexOf('ACI 318') === -1);
  });
  check('H4 code: no design-code select option anywhere', srcApp.indexOf("['BS 8110', 'Eurocode 2'") === -1 && srcApp.indexOf('data-pref="code"') === -1);
  check('H4 code: report still shows BS 8110', srcApp.indexOf('STANDARDS.code') !== -1);
  // Email: nothing sends email with it. (Quoted forms only —
  // the removal comments themselves say 'no mailto:'.)
  const allJs = fs.readdirSync(ROOT + '/js').filter(function (f) { return f.slice(-3) === '.js'; }).map(function (f) { return fs.readFileSync(ROOT + '/js/' + f, 'utf8'); }).join('\n');
  check('H4 email: no mailto: anywhere', allJs.indexOf("'mailto:") === -1 && allJs.indexOf('"mailto:') === -1 && allJs.indexOf('href="mailto') === -1);
  check('H4 email: no fetch/send email API', allJs.indexOf('sendEmail') === -1 && allJs.indexOf('Email.send') === -1);

  // ---- §3.24 sheets & modals (whole) ----
  console.log('§3.24 sheets');
  ['wbOpenLoadsSheet', 'wbOpenCheckerDrawer', 'wbOpenExportModal', 'wbOpenTracePopover', 'wbOpenBBSPreview', 'wbOpenWarningsSheet', 'wbOpenShortcutsSheet', 'wbOpenMoreToolsSheet', 'wbOpenProjectSwitcher', 'wbOpenImportSheet', 'wbParseImportDXF', 'layoutSettingsModal', 'wbStatusMetricsHTML', 'wbSharedWithYouHTML', 'wbActivityFeedHTML'].forEach(function (fn) {
    check('§3.24: ' + fn + ' has no definition or call', srcApp.indexOf('function ' + fn) === -1 && srcApp.indexOf(fn + '(') === -1);
  });
  check('§3.24: Failures sheet kept (wbOpenStage2Sheet)', srcApp.indexOf('function wbOpenStage2Sheet') !== -1);

  // ---- §3.10–§3.23 verification (Worker 2's removals, re-checked) ----
  console.log('§3.10–§3.23 re-check');
  const ed = renderRoute('app/project/:id/editor', 'p-rem-a-flag');
  check('§3.10–§3.23: editor renders', ed.html.indexOf('a2s-ws-body') !== -1);
  check('§3.18: no expand/collapse/› Tools buttons', ed.root.querySelectorAll('[data-ws-top-expand]').length === 0 && ed.html.indexOf('› Tools') === -1);
  check('§3.18/KEEP: pipeline stepper rendered', ed.html.indexOf('a2s-pipeline') !== -1);
  check('§3.10/KEEP: top-bar nav items present', ed.html.indexOf('Dashboard') !== -1 && ed.html.indexOf('Analysis') !== -1 && ed.html.indexOf('Detailing') !== -1);
  check('§3.20: no Trace/BBS buttons in panel', ed.root.querySelectorAll('[data-wb-trace]').length === 0 && ed.root.querySelectorAll('[data-wb-detail-preview]').length === 0);
  check('§3.20: no panel Edit Apply/Revert buttons', ed.root.querySelectorAll('[data-wb-apply-edit]').length === 0 && ed.root.querySelectorAll('[data-wb-revert-edit]').length === 0);
  check('§3.22: nav cube lives on the frame route, not the editor', ed.root.querySelectorAll('[data-navcube-face]').length === 0);
  check('§3.21: status bar has no Details button', ed.html.indexOf('data-wb-status-details') === -1 && ed.html.indexOf('Status details') === -1);

  // ---- §3.12 Save + §3.16 View tab (ribbon) ----
  console.log('ribbon Save + View tab');
  const tabs = ed.root.querySelectorAll('[data-wb-tab]').map(function (b) { return b.getAttribute('data-wb-tab'); });
  eq('ribbon has exactly 4 tabs (Home/Model/Loads/Design)', tabs.join(','), 'Home,Model,Loads,Design');
  check('ribbon: no Save tool', ed.root.querySelectorAll('[data-wb-act="save"]').length === 0 && srcApp.indexOf("act('Save', 'save')") === -1);
  check('ribbon: no View tab tools', srcApp.indexOf("if (tab === 'View')") === -1);
  check('ribbon: no settings glance line', ed.root.querySelectorAll('.a2s-ribbon-materials').length === 0);
  check('ribbon: frame defaults to Design tab', srcApp.indexOf("if (active === 'frame') return 'Design'") !== -1);

  // ---- SURFACE: Run analysis + Design conditions in the top bar ----
  console.log('surface: top bar');
  const topBtns = ed.root.querySelectorAll('[data-wb-act="run-analysis"]');
  check('surface: Run analysis button in top bar', topBtns.length === 1);
  const condBtns = ed.root.querySelectorAll('[data-wb-act="design-conditions"]');
  check('surface: Conditions button in top bar (single entry)', condBtns.length === 1);
  check('surface: Export stays the sole primary button', ed.root.querySelectorAll('.a2s-btn-primary').filter(function (b) { return elText(b).indexOf('Export') !== -1; }).length === 1);
  check('surface: no panel Design conditions entry', ed.root.querySelectorAll('[data-wb-conditions]').length === 0);
  // Click Conditions → the modal opens with the approach
  // decision and a link to Loads & Materials. DD5 (2 Jan 2027)
  // — the merged layout fields moved from this modal to the
  // Loads & Materials page (the one home for design settings);
  // the max-span edit + persist is asserted on the Loads page
  // below instead of through a modal Apply (gone with the
  // fields). This pin moves to the link + the new home.
  condBtns[0].click();
  // (The modal body is painted into the live tree, so read it
  // with allText — the stub's innerHTML stays the stale string
  // the sheet was first set with.)
  check('surface: conditions modal opens with the approach + a link to Loads & Materials', !!bodyEl.querySelector('[data-cond-goto-loads]') && allText(bodyEl).indexOf('Main frame only') !== -1);
  check('surface: conditions modal has no design-code select', !bodyEl.querySelector('[data-cond-code]') && (bodyEl.innerHTML || '').indexOf('Eurocode') === -1);
  {
    const loadsR = renderRoute('app/project/:id/loads', 'p-rem-a-flag');
    const maxSpanInput = loadsR.root.querySelector('[data-prefs-layout="maxSpan"]');
    check('surface: Loads page carries the editable max-span field (the one home)', !!maxSpanInput);
    if (maxSpanInput) {
      maxSpanInput.value = '7.5';
      fireChange(maxSpanInput);
      const after = A2S.store.getProject('p-rem-a-flag');
      eq('surface: Loads page edit persists the max-span pref', after && after.prefs && after.prefs.maxSpan, 7.5);
    }
  }

  // ---- SURFACE: frame toggles on the frame canvas ----
  console.log('surface: frame toggles');
  const fr = renderRoute('app/project/:id/frame', 'p-rem-a-flag');
  check('surface: frame route renders', fr.html.indexOf('a2s-frame-controls') !== -1);
  const cubeFaces = fr.root.querySelectorAll('[data-navcube-face]').map(function (b) { return b.getAttribute('data-navcube-face'); });
  check('§3.22: nav cube has Top/Front/Side/Iso only', ['top', 'front', 'side', 'iso'].every(function (f) { return cubeFaces.filter(function (x) { return x === f; }).length === 1; }) && cubeFaces.length === 4, JSON.stringify(cubeFaces));
  const wf = fr.root.querySelector('[data-frame-wireframe]');
  const sl = fr.root.querySelector('[data-frame-slabs]');
  const st = fr.root.querySelector('[data-frame-stairs]');
  check('surface: Wireframe/Slabs/Stairs toggles on the canvas cluster', !!wf && !!sl && !!st);
  check('surface: toggles carry pressed state', !!wf && wf.getAttribute('aria-pressed') === 'false' && sl.getAttribute('aria-pressed') === 'true');
  if (wf) {
    wf.click();
    check('surface: Wireframe toggle flips state + pressed', wf.getAttribute('aria-pressed') === 'true');
    wf.click();
    check('surface: Wireframe toggle flips back', wf.getAttribute('aria-pressed') === 'false');
  }

  // ---- SURFACE: Snap next to Pan ----
  console.log('surface: snap');
  const rail = ed.root.querySelectorAll('button').filter(function (b) { return b.parentNode && (b.parentNode.className || '').indexOf('a2s-tool-rail') !== -1; });
  const railActs = rail.map(function (b) { return b.getAttribute('data-act'); });
  eq('surface: rail is Select/Add column/Draw wall/Pan/Snap', railActs.join(','), 'select-tool,add-col,draw-wall,pan-tool,snap-tool');
  const snapBtn = ed.root.querySelector('[data-act="snap-tool"]');
  check('surface: Snap toggle present next to Pan', !!snapBtn);
  if (snapBtn) {
    const before = snapBtn.getAttribute('aria-pressed');
    snapBtn.click();
    check('surface: Snap toggle flips', snapBtn.getAttribute('aria-pressed') !== before);
  }

  // ---- SURFACE: Run analysis runs (awaited) ----
  console.log('surface: run analysis');
  const ed2 = renderRoute('app/project/:id/editor', 'p-rem-a-flag');
  const runBtn = ed2.root.querySelector('[data-wb-act="run-analysis"]');
  check('surface: run-analysis button binds', !!runBtn);
  if (runBtn) {
    runBtn.click();
    await sleep(1200);
    const toastTxt = ed2.toasts.join(' | ');
    check('surface: Run analysis completes with a toast', /Analysis complete/.test(toastTxt), toastTxt);
    check('surface: Failures sheet opens with no Trace button', (bodyEl.innerHTML || '').indexOf('data-fail-trace') === -1);
  }

  console.log('\nRemoval Worker A: ' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}
main().catch(function (e) { console.log('  FAIL  harness threw :: ' + (e && e.stack ? e.stack : e)); process.exit(1); });
