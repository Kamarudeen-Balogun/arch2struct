// Removal Worker B test (1 Jan 2027): audit §3.25–§3.32 (Loads,
// Design pages, Report, Issue, Audit merge, Detailing, Export)
// and the remaining §5.1 SURFACE items (checker decision buttons,
// member rows opening the calculation directly, "Try another
// thickness", ground-floor slab choice, checker name where the
// decision is made, shear-wall Fix-it note).
// Reproduced against the REAL flagship project data through the live
// routes; the checks FAIL on the pre-removal code (the removed
// inputs, cards, edit forms, filters, routes and duplicate links
// are all present there).
//
// Harness limits (stated, not claimed): the DOM stub parses the
// routes' innerHTML and dispatches synthetic clicks — it proves the
// routes emit the right markup and the bindings run, not that a real
// browser lays them out at desktop or 390px; the setTimeout-driven
// checker writes and slab-trial preview are awaited, not faked; the
// live-browser re-check (parent arranges) on the live site at
// desktop AND 390px is still owed for every item here — removals
// gone, surfaced controls visible and working, app works.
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
let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}
function eq(name, a, b) { check(name + ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')', a === b); }

function makeFlagship(id, tweak) {
  const p = JSON.parse(JSON.stringify(A2S.data.EXAMPLES[0]));
  p.id = id;
  delete p.builtin;
  const st = A2S.analysis.defaultSettings(3);
  st.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  st.stairUse = 'shared-stair';
  st.roof = { deadBuildUp: 4.6, access: false };
  st.storeyHeightM = 3.0;
  p.analysis = { settings: st };
  st.wind = { speedMs: 33, source: 'test' };
  p.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT', engineerName: 'B. K. Ayomide', pitchDeg: 30, windSb: 1.64, windCpeW: 0.7, windCpeL: -0.3, windAltitudeM: 0 };
  if (tweak) tweak(p);
  return p;
}
const flagship = makeFlagship('p-rem-b-flag');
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
function fireChange(el, value) {
  if (value !== undefined) el.value = value;
  (el._listeners.change || []).slice().forEach(function (fn) { fn({ currentTarget: el, target: el }); });
}
function clearBody() { bodyEl.children = []; bodyEl._html = ''; }
function bodyText() { return elText(bodyEl); }

async function main() {
  // ---- §3.25 Loads: Inputs ----
  console.log('§3.25 loads inputs');
  const ld = renderRoute('app/project/:id/loads', 'p-rem-b-flag');
  check('§3.25: loads renders', ld.html.indexOf('Loads') !== -1);
  check('§3.25: no Exposure select', ld.root.querySelectorAll('[data-set="exposure"]').length === 0 && ld.html.indexOf('Exposure') === -1, 'exposure inputs: ' + ld.root.querySelectorAll('[data-set="exposure"]').length);
  check('§3.25: cover line still present (exposure lives in Design conditions)', ld.html.indexOf('Nominal cover') !== -1);
  check('§3.25: no concrete unit weight input', ld.root.querySelectorAll('[data-set="unitWeight"]').length === 0);
  check('§3.25: exactly one global finishes field', ld.root.querySelectorAll('[data-set="finishes"]').length === 1, 'finishes inputs: ' + ld.root.querySelectorAll('[data-set="finishes"]').length);
  check('§3.25: no per-floor finishes inputs', ld.root.querySelectorAll('[data-finishes-floor]').length === 0);
  check('§3.25: no per-room-type finishes inputs', ld.root.querySelectorAll('[data-finishes-use]').length === 0);
  check('§3.25: no wall weight override; wall-type select stays', ld.root.querySelectorAll('[data-set="wallWeightOverride"]').length === 0 && ld.root.querySelectorAll('[data-set="wallType"]').length === 1);
  check('§3.25: exactly one project height field', ld.root.querySelectorAll('[data-set="storeyHeightM"]').length === 1, 'height inputs: ' + ld.root.querySelectorAll('[data-set="storeyHeightM"]').length);
  check('§3.25: no per-floor height inputs', ld.root.querySelectorAll('[data-storey-height-floor]').length === 0);
  check('§3.25: one floor-use select per floor', ld.root.querySelectorAll('[data-floor-use]').length === 3, 'floor-use selects: ' + ld.root.querySelectorAll('[data-floor-use]').length);
  // DD4 (2 Jan 2027) — the per-room use selects are BACK, by
  // the DD4 brief: the engineer picks the use per floor AND per
  // room ("user picks the use per floor/room and the load fills
  // in, editable"); the engine already applies room-use
  // precedence (an explicit room use beats the floor use). The
  // old §3.25 pin (0 per-room selects) is replaced, not
  // weakened: the controls are asserted here, on the Loads page
  // Floor uses card, one per room, writing settings.roomUses.
  check('§3.25: per-room use selects present (DD4 — one per room)', ld.root.querySelectorAll('[data-room-use]').length > 0, 'room-use selects: ' + ld.root.querySelectorAll('[data-room-use]').length);
  check('§3.25: wind speed + source stay', ld.root.querySelectorAll('[data-set="wind.speedMs"]').length === 1 && ld.root.querySelectorAll('[data-set="wind.source"]').length === 1);
  check('§3.25: roof build-up stays', ld.root.querySelectorAll('[data-set="roof.deadBuildUp"]').length === 1);
  check('§3.25: stair use stays', ld.root.querySelectorAll('[data-set="stairUse"]').length === 1);
  check('§3.25: no code-table buttons/cards', ld.root.querySelectorAll('[data-info]').length === 0 && ld.html.indexOf('Show the imposed') === -1 && ld.html.indexOf('Show the combinations') === -1 && ld.html.indexOf('Show the Table 2') === -1);
  check('§3.25: no Roof page link', ld.html.indexOf('Roof page') === -1);
  check('§3.25: no Download loads JSON', ld.root.querySelectorAll('[data-act="download-loads"]').length === 0);
  // Custom Qk for "other": needs a floor whose use is "other".
  const otherFlag = makeFlagship('p-rem-b-other');
  otherFlag.analysis.settings.floorUses = ['other', 'dwelling', 'dwelling'];
  A2S.store.saveProject(otherFlag);
  const ldOther = renderRoute('app/project/:id/loads', 'p-rem-b-other');
  check('§3.25: custom Qk field appears for an "other" floor', ldOther.root.querySelectorAll('[data-custom-qk]').length === 1, 'custom-qk inputs: ' + ldOther.root.querySelectorAll('[data-custom-qk]').length);

  // ---- §5.1 SURFACE: ground-floor slab choice ----
  console.log('surface: ground-floor slab');
  check('surface: ground-slab choice is its own card', ld.html.indexOf('Ground-floor slab — carried by the frame?') !== -1);
  const gsBox = ld.root.querySelector('[data-set="groundSlabCarried"]');
  check('surface: ground-slab checkbox present', !!gsBox);
  if (gsBox) {
    gsBox.checked = true;
    fireChange(gsBox);
    const afterGs = A2S.store.getProject('p-rem-b-flag');
    check('surface: toggling the ground-slab choice saves', afterGs && afterGs.analysis && afterGs.analysis.settings && afterGs.analysis.settings.groundSlabCarried === true);
    gsBox.checked = false;
    fireChange(gsBox);
  }

  // ---- §5.1 SURFACE: Try another thickness ----
  console.log('surface: slab thickness trial');
  const trialBtn = ld.root.querySelector('[data-act="slab-trial"]');
  check('surface: "Try another thickness" button beside the slab-thickness setting', !!trialBtn);
  if (trialBtn) {
    clearBody();
    trialBtn.click();
    const trialText = bodyText();
    check('surface: trial modal opens with the current-thickness verdict', trialText.indexOf('Try another thickness') !== -1 && trialText.indexOf('At 150 mm') !== -1, trialText.slice(0, 200));
    const trialSel = bodyEl.querySelector('[data-trial-thickness]');
    check('surface: trial modal offers 125 / 150 / 175 / 200 mm', !!trialSel && trialSel.children.length === 4);
    if (trialSel) {
      fireChange(trialSel, '175');
      await sleep(200);
      const trialText2 = bodyText();
      const trialStatus = bodyEl.querySelector('[data-trial-status]');
      check('surface: trial preview re-runs at the chosen thickness', trialText2.indexOf('At 175 mm') !== -1 && trialStatus && (trialStatus.textContent || '').indexOf('nothing saved') !== -1, trialText2.slice(0, 300));
    }
    // The Apply control is the in-body button, not a modal action.
    const applyBtn = bodyEl.querySelector('[data-trial-apply]');
    check('surface: trial modal has an Apply button', !!applyBtn);
    if (applyBtn) {
      applyBtn.click();
      await sleep(200);
      const afterTrial = A2S.store.getProject('p-rem-b-flag');
      eq('surface: Apply writes the trial thickness through the gated path', afterTrial && afterTrial.analysis && afterTrial.analysis.settings && afterTrial.analysis.settings.slabThicknessMm, 175);
      const audit = (afterTrial.audit || []);
      check('surface: trial Apply records an audit entry', audit.some(function (e) { return (e.text || '').indexOf('Slab thickness set to 175 mm for all slabs') !== -1; }));
    }
  }

  // ---- §3.25 Loads: Takedown ----
  console.log('§3.25 loads takedown');
  const ld2 = renderRoute('app/project/:id/loads', 'p-rem-b-flag');
  const tdBtn = ld2.root.querySelector('[data-loads-view="takedown"]');
  check('§3.25: takedown view switch present', !!tdBtn);
  if (tdBtn) tdBtn.click();
  const tdHtml = ld2.root.innerHTML;
  check('§3.25: no unresolved chip button on takedown', ld2.root.querySelectorAll('[data-unresolved]').length === 0);
  check('§3.25: unresolved items listed inline', tdHtml.indexOf('Unresolved — loads with no path (') !== -1);
  check('§3.25: no Transfer beams card', tdHtml.indexOf('Transfer beams') === -1);
  check('§3.25/KEEP: pipeline step link to Beams stays (only the transfer card link went)', tdHtml.indexOf('Continue to Beams') !== -1);
  check('§3.25: no Transfer columns card', tdHtml.indexOf('Transfer columns') === -1);
  check('§3.25: no transfer-proposal link on Loads', tdHtml.indexOf('Review the proposal on the Footings page') === -1);
  check('§3.25: no Method note card', tdHtml.indexOf('Method note') === -1);
  // Takedown row opens the traced breakdown directly.
  const takeRow = ld2.root.querySelector('[data-take]');
  check('§3.25: takedown rows present', !!takeRow);
  if (takeRow) {
    clearBody();
    const takeAttr = takeRow.getAttribute('data-take') || '';
    const takeId = takeAttr.split(':').slice(2).join(':');
    takeRow.click();
    const modalText = bodyText();
    check('§5.1: takedown row opens the full traced breakdown directly', modalText.indexOf(takeId) !== -1 && modalText.length > 500, 'modal len ' + modalText.length + ', id ' + takeId);
  }

  // ---- §3.26 per-member edit forms gone, Fix-it stays ----
  console.log('§3.26 edit forms');
  check('§3.26: no "Edit this beam" anywhere in source', srcApp.indexOf('Edit this beam') === -1);
  check('§3.26: no "Edit this column" anywhere in source', srcApp.indexOf('Edit this column') === -1);
  check('§3.26: no "Edit this slab" anywhere in source', srcApp.indexOf('Edit this slab') === -1);
  check('§3.26: no "Edit this footing" anywhere in source', srcApp.indexOf('Edit this footing') === -1);
  check('§3.26: no "Edit this flight" anywhere in source', srcApp.indexOf('Edit this flight') === -1);
  check('§3.26: no "Edit this member" anywhere in source', srcApp.indexOf('Edit this member') === -1);
  check('§3.26: no [data-apply-edit] anywhere in source', srcApp.indexOf('data-apply-edit') === -1);
  check('§3.26: no onApplyEdit anywhere in source', srcApp.indexOf('onApplyEdit') === -1);
  check('§3.26: parseSlabBars gone (only the edit forms used it)', srcApp.indexOf('parseSlabBars') === -1);
  check('§3.26: slabBarsLabel kept (card captions use it)', srcApp.indexOf('function slabBarsLabel') !== -1);
  // Member rows open the calculation directly; the modal has the
  // checks + Fix-it and no edit form.
  async function rowOpensModal(route, kindLabel, editText) {
    const r = renderRoute(route, 'p-rem-b-flag');
    // Stairs and Roof default to the Failed filter, which can be
    // empty — switch to All so rows are present to click.
    const allBtn = r.root.querySelector('[data-filter="all"]');
    if (allBtn) allBtn.click();
    const rows = r.root.querySelectorAll('[data-member]');
    check('§5.1: ' + kindLabel + ' rows present', rows.length > 0, 'rows: ' + rows.length);
    if (!rows.length) return;
    let failRow = null;
    rows.forEach(function (b) { if (!failRow && (b.className || '').indexOf('a2s-member-row-fail') !== -1) failRow = b; });
    const row = failRow || rows[0];
    clearBody();
    row.click();
    const mText = bodyText();
    check('§5.1: ' + kindLabel + ' row opens the full calculation directly', mText.length > 500 && mText.indexOf(editText) === -1, 'modal len ' + mText.length);
    if (failRow) {
      const mHtml = bodyEl.innerHTML || '';
      check('§3.26: failing ' + kindLabel + ' modal still offers Fix-it', bodyEl.querySelectorAll('[data-fix]').length > 0);
    }
  }
  await rowOpensModal('app/project/:id/beams', 'beam', 'Edit this beam');
  await rowOpensModal('app/project/:id/columns', 'column', 'Edit this column');
  await rowOpensModal('app/project/:id/slabs', 'slab', 'Edit this slab');
  await rowOpensModal('app/project/:id/footings', 'footing', 'Edit this footing');
  await rowOpensModal('app/project/:id/stairs', 'stair', 'Edit this flight');
  await rowOpensModal('app/project/:id/roof', 'roof member', 'Edit this member');

  // ---- §3.27 Footings bearing card ----
  console.log('§3.27 footings');
  const ft = renderRoute('app/project/:id/footings', 'p-rem-b-flag');
  check('§3.27: footings renders', ft.html.indexOf('Footings') !== -1);
  // DD4 (2 Jan 2027) — the bearing pressure + source + note
  // moved to their one home, the Loads & Materials page: they
  // are NO LONGER editable on Footings (0 fields here), and the
  // Footings bearing card shows the value with a link there.
  // The old pin (exactly 1 bearing editor on Footings) is
  // replaced, not weakened: the editor is asserted at its new
  // home by the DD4 suite (verify-dd-w4.cjs, section F), and
  // the link is asserted here.
  check('§3.27: bearing pressure editor moved to Loads & Materials (DD4)', ft.root.querySelectorAll('[data-dset="bearingPressure"]').length === 0 && ft.html.indexOf('Loads &amp; Materials') !== -1 && ft.html.indexOf('/loads') !== -1);
  check('§3.27: bearing source / note moved too (DD4); cover / max size / max depth stay on Footings', ft.root.querySelectorAll('[data-dset="bearingSource"]').length === 0 && ft.root.querySelectorAll('[data-dset="bearingSourceNote"]').length === 0 && ft.root.querySelectorAll('[data-dset="footingCoverMm"]').length === 1 && ft.root.querySelectorAll('[data-dset="maxFootingSizeMm"]').length === 1 && ft.root.querySelectorAll('[data-dset="maxFootingDepthMm"]').length === 1);
  check('§3.27: no duplicated max beam depth on Footings', ft.root.querySelectorAll('[data-dset="maxBeamDepthMm"]').length === 0);
  check('§3.27: no duplicated max column size on Footings', ft.root.querySelectorAll('[data-dset="maxColSizeMm"]').length === 0);
  check('§3.27: no duplicated link diameter on Footings', ft.root.querySelectorAll('[data-dset="linkDiaMm"]').length === 0);
  check('§3.27: no duplicated engineer name on Footings', ft.root.querySelectorAll('[data-dset="engineerName"]').length === 0);
  check('§3.27: no duplicated braced checkbox on Footings', ft.root.querySelectorAll('[data-dset="braced"]').length === 0);
  const ftDsBtn = ft.root.querySelector('[data-design-settings]');
  check('§3.27: Footings has a Design settings button (the fields moved there)', !!ftDsBtn);
  if (ftDsBtn) {
    clearBody();
    ftDsBtn.click();
    const dsText = bodyText();
    check('§3.27: shared Design settings modal holds the moved fields', dsText.indexOf('Maximum beam depth') !== -1 && dsText.indexOf('Maximum column size') !== -1 && dsText.indexOf('Link diameter') !== -1 && dsText.indexOf('Engineer name') !== -1 && dsText.indexOf('Frame is braced') !== -1);
  }

  // ---- §3.27 Stairs ----
  console.log('§3.27 stairs');
  const st2 = renderRoute('app/project/:id/stairs', 'p-rem-b-flag');
  check('§3.27: stairs renders', st2.html.indexOf('Stairs') !== -1);
  check('§3.27: no reconciliation card', st2.html.indexOf('Reconciliation with the Phase A loads') === -1);
  check('§3.27: one-line storey-height status stays', st2.html.indexOf('Storey height') !== -1);
  const stDsBtn = st2.root.querySelector('[data-design-settings]');
  check('§3.27: stairs Design settings button present', !!stDsBtn);
  if (stDsBtn) {
    clearBody();
    stDsBtn.click();
    const stDsText = bodyText();
    check('§3.27: no storey-height override in Design settings', stDsText.indexOf('Storey height — floor to floor') === -1);
    check('§3.27: max stair waist stays in Design settings', stDsText.indexOf('Maximum stair waist') !== -1);
  }

  // ---- §3.27 Roof: one filter row ----
  console.log('§3.27 roof');
  const rf = renderRoute('app/project/:id/roof', 'p-rem-b-flag');
  check('§3.27: roof renders', rf.html.indexOf('Roof') !== -1);
  const filterRows = rf.root.querySelectorAll('.a2s-filter-row');
  eq('§3.27: exactly one filter row on Roof', filterRows.length, 1);
  const rfFilters = rf.root.querySelectorAll('[data-filter]');
  eq('§3.27: the one row has Failed / All / Passing', rfFilters.length, 3);
  const rfFail = rf.root.querySelector('[data-filter="failed"]');
  if (rfFail) {
    rfFail.click();
    const pressed = rf.root.querySelector('[data-filter="failed"]');
    check('§3.27: the top filter row still filters', !!pressed && pressed.getAttribute('aria-pressed') === 'true');
  }

  // ---- §3.28 Report ----
  console.log('§3.28 report');
  const rep = renderRoute('app/project/:id/report', 'p-rem-b-flag');
  check('§3.28: report renders', rep.html.indexOf('Review &amp; report') !== -1 || rep.html.indexOf('Review & report') !== -1);
  check('§3.28: no warnings filter buttons', rep.root.querySelectorAll('[data-report-warn-filter]').length === 0);
  const repWarns = rep.root.querySelectorAll('[data-report-warn]');
  check('§3.28: all warnings shown unfiltered', repWarns.length > 0, 'warnings shown: ' + repWarns.length);
  check('§3.28: no JSON download buttons', rep.root.querySelectorAll('[data-report-json]').length === 0);
  check('§3.28: Print / Save as PDF stays', rep.root.querySelectorAll('[data-print]').length === 1);
  check('§3.28: no BBS details section; Detailing link present', rep.html.indexOf('<summary>Bar bending schedule') === -1 && rep.html.indexOf('open Detailing for the full schedule') !== -1);
  check('§3.28: no "All exports" link', rep.html.indexOf('All exports (IFC / SAF / DXF)') === -1);

  // ---- §3.29 + §3.30 + §5.1 Issue ----
  console.log('§3.29/§3.30/§5.1 issue');
  check('§3.30: audit route is gone', A2S.routes['app/project/:id/audit'] === undefined);
  check('§3.30: bare audit route is gone', A2S.routes['app/audit'] === undefined);
  check('§3.30: no audit route references in source', srcApp.indexOf('app/project/:id/audit') === -1 && srcApp.indexOf("app/audit") === -1 && srcApp.indexOf("active === 'audit'") === -1);
  const iss = renderRoute('app/project/:id/issue', 'p-rem-b-flag');
  check('§3.30: issue renders', iss.html.indexOf('Issue report') !== -1);
  check('§3.30: History section present on Issue', iss.html.indexOf('History (') !== -1);
  const freshFlag = makeFlagship('p-rem-b-fresh');
  A2S.store.saveProject(freshFlag);
  const issFresh = renderRoute('app/project/:id/issue', 'p-rem-b-fresh');
  check('§3.30: History empty state on a fresh project', issFresh.html.indexOf('No activity recorded yet') !== -1);
  check('§3.29: no duplicate transfer-proposal button', iss.root.querySelectorAll('[data-issue-proposal]').length === 0);
  check('§3.29: per-item Respond & fix stays', iss.root.querySelectorAll('[data-issue-open]').length + iss.root.querySelectorAll('[data-check-respond]').length > 0, 'respond buttons: ' + (iss.root.querySelectorAll('[data-issue-open]').length + iss.root.querySelectorAll('[data-check-respond]').length));
  const checkRows = iss.root.querySelectorAll('[data-check-row]');
  check('§5.1: checklist has items to decide on', checkRows.length > 0, 'rows: ' + checkRows.length);
  check('§5.1: no status <select> on the checklist', iss.root.querySelectorAll('[data-check-status]').length === 0);
  let decisionOk = true;
  checkRows.forEach(function (r) {
    const btns = r.querySelectorAll('[data-check-decision]');
    if (btns.length !== 4) decisionOk = false;
    const labels = btns.map(function (b) { return elText(b).trim(); }).join('|');
    if (labels.indexOf('Accepted') === -1 || labels.indexOf('Under review') === -1 || labels.indexOf('Waitlisted') === -1 || labels.indexOf('Rejected') === -1) decisionOk = false;
  });
  check('§5.1: every checklist item has four labelled decision buttons', decisionOk);
  const nameInput = iss.root.querySelector('[data-check-name]');
  check('§5.1: engineer name field where the decision is made', !!nameInput);
  if (nameInput) eq('§5.1: name field pre-filled from Design settings', nameInput.value, 'B. K. Ayomide');
  // A transfer decision writes through the existing writer.
  let tRow = null;
  checkRows.forEach(function (r) { if (!tRow && r.getAttribute('data-check-kind') === 'transfer') tRow = r; });
  check('§5.1: a transfer row exists to decide on', !!tRow);
  if (tRow) {
    const tId = tRow.getAttribute('data-check-id');
    const urBtn = tRow.querySelector('[data-check-decision="under-review"]');
    check('§5.1: Under review button present', !!urBtn);
    if (urBtn) {
      urBtn.click();
      await sleep(200);
      check('§5.1: decision toast confirms the save', iss.toasts.join(' | ').indexOf('Checker review saved for ' + tId) !== -1, iss.toasts.join(' | '));
      const afterDec = A2S.store.getProject('p-rem-b-flag');
      const dec = afterDec && afterDec.analysis && afterDec.analysis.transferProposal && afterDec.analysis.transferProposal.decisions && afterDec.analysis.transferProposal.decisions[tId];
      check('§5.1: Under review writes reviewStatus through the transfer writer', !!(dec && dec.reviewStatus === 'under-review' && dec.by === 'B. K. Ayomide'), JSON.stringify(dec));
      // History now carries the decision.
      const iss2 = renderRoute('app/project/:id/issue', 'p-rem-b-flag');
      check('§3.30: History lists the checker decision', iss2.html.indexOf('Checker marked transfer point') !== -1 && iss2.html.indexOf('data-audit-entry') !== -1);
    }
  }
  // Reject without a comment is refused.
  const rejFlag = makeFlagship('p-rem-b-rej');
  A2S.store.saveProject(rejFlag);
  const issR = renderRoute('app/project/:id/issue', 'p-rem-b-rej');
  let rRow = null;
  issR.root.querySelectorAll('[data-check-row]').forEach(function (r) { if (!rRow && r.getAttribute('data-check-kind') === 'transfer') rRow = r; });
  if (rRow) {
    const rId = rRow.getAttribute('data-check-id');
    const rejBtn = rRow.querySelector('[data-check-decision="rejected"]');
    if (rejBtn) {
      rejBtn.click();
      await sleep(200);
      check('§5.1: reject without a comment is refused with a visible reason', issR.toasts.join(' | ').indexOf('Give a reason for rejecting') !== -1, issR.toasts.join(' | '));
      const afterRej = A2S.store.getProject('p-rem-b-rej');
      const rdec = afterRej && afterRej.analysis && afterRej.analysis.transferProposal && afterRej.analysis.transferProposal.decisions && afterRej.analysis.transferProposal.decisions[rId];
      check('§5.1: refused rejection writes nothing', !rdec || rdec.status !== 'rejected');
    }
  }
  // Name gate: no name → decision prompts for the name; filling
  // the name field saves it to Design settings and the next
  // decision records that name.
  const noNameFlag = makeFlagship('p-rem-b-noname', function (p) { p.analysis.designSettings.engineerName = ''; });
  A2S.store.saveProject(noNameFlag);
  const issN = renderRoute('app/project/:id/issue', 'p-rem-b-noname');
  let nRow = null;
  issN.root.querySelectorAll('[data-check-row]').forEach(function (r) { if (!nRow && r.getAttribute('data-check-kind') === 'transfer') nRow = r; });
  if (nRow) {
    const nId = nRow.getAttribute('data-check-id');
    const accBtn = nRow.querySelector('[data-check-decision="accepted"]');
    if (accBtn) {
      accBtn.click();
      await sleep(200);
      check('§5.1: decision with no name prompts for the name instead of silently failing', issN.toasts.join(' | ').indexOf('Enter your name above first') !== -1, issN.toasts.join(' | '));
      const nameEl = issN.root.querySelector('[data-check-name]');
      if (nameEl) {
        nameEl.value = 'C. D. Tester';
        fireChange(nameEl);
        const afterName = A2S.store.getProject('p-rem-b-noname');
        eq('§5.1: name field saves to Design settings', afterName && afterName.analysis && afterName.analysis.designSettings && afterName.analysis.designSettings.engineerName, 'C. D. Tester');
        accBtn.click();
        await sleep(200);
        const afterAcc = A2S.store.getProject('p-rem-b-noname');
        const ndec = afterAcc && afterAcc.analysis && afterAcc.analysis.transferProposal && afterAcc.analysis.transferProposal.decisions && afterAcc.analysis.transferProposal.decisions[nId];
        check('§5.1: decision after naming records the new name', !!(ndec && ndec.status === 'accepted' && ndec.by === 'C. D. Tester'), JSON.stringify(ndec));
      }
    }
  }
  // Sign-off stays on Issue.
  check('§3.32: Issue still carries the sign-off panel', iss.html.indexOf('Ready to submit / Engineer sign-off') !== -1);

  // ---- §3.31 Detailing ----
  console.log('§3.31 detailing');
  const det = renderRoute('app/project/:id/detailing', 'p-rem-b-flag');
  check('§3.31: detailing renders', det.html.indexOf('Detailing') !== -1);
  check('§3.31: no BBS chips', det.root.querySelectorAll('[data-bbs-chips]').length === 0 && det.root.querySelectorAll('[data-bbs-chip]').length === 0);
  check('§3.31: no BBS CSV download link', det.html.indexOf('Download the BBS as CSV') === -1);
  check('§3.31: no mobile section card', det.html.indexOf('a2s-m-detail-card') === -1 && det.html.indexOf('Open full sheet') === -1);
  check('§3.31: totals table stays', det.html.indexOf('Bar bending schedule') !== -1 && det.html.indexOf('Total length') !== -1);
  const detRows = det.root.querySelectorAll('[data-detail-sheet]');
  check('§3.31: member rows still open the sheet', detRows.length > 0, 'rows: ' + detRows.length);
  if (detRows.length) {
    clearBody();
    detRows[0].click();
    const sheetText = bodyText();
    check('§3.31: row opens the full sheet modal', sheetText.length > 500, 'sheet len ' + sheetText.length);
  }
  check('§3.31: BBS chip CSS gone', srcApp.indexOf('.a2s-bbs-chips') === -1 && srcApp.indexOf('.a2s-chip{') === -1 && srcApp.indexOf('.a2s-chip ') === -1);
  check('§3.31: mobile card CSS gone', srcApp.indexOf('.a2s-m-detail-card') === -1);

  // ---- §3.32 Export ----
  console.log('§3.32 export');
  const exp = renderRoute('app/project/:id/export', 'p-rem-b-flag');
  check('§3.32: export renders', exp.html.indexOf('Export') !== -1);
  check('§3.32: no Issue stamp card on Export', exp.html.indexOf('Issue stamp') === -1);
  check('§3.32: no pre-export checklist card', exp.root.querySelectorAll('[data-export-checklist]').length === 0 && exp.html.indexOf('Pre-export checklist') === -1);
  check('§3.32: no "Detail sheets (print)" card', exp.html.indexOf('Detail sheets (print)') === -1);
  check('§3.32: no "Printable report (PDF)" card', exp.html.indexOf('Printable report (PDF)') === -1);
  eq('§3.32: six real export download cards remain', exp.root.querySelectorAll('[data-export-open]').length, 6);
  check('§3.32: wbChecklistHTML gone (only Export used it)', srcApp.indexOf('wbChecklistHTML') === -1);
  check('§3.32: wbIssueSignoffHTML kept (Issue still uses it)', srcApp.indexOf('function wbIssueSignoffHTML') !== -1 && srcApp.indexOf('function wbBindIssueStamp') !== -1);

  // ---- §5.1 shear-wall Fix-it note ----
  console.log('surface: shear-wall Fix-it note');
  check('§5.1: shear-wall card names the missing Fix-it in source', srcApp.indexOf('There is no one-tap Fix-it for shear walls yet') !== -1);
  const latFlag = makeFlagship('p-rem-b-lat', function (p) {
    const src = (p.storeys[0] && p.storeys[0].walls && p.storeys[0].walls[0]) || null;
    if (src) p.analysis.shearWalls = [{ id: 'WALL-0-0', floorIndex: 0, wallIndex: 0, x1: src.x1, y1: src.y1, x2: src.x2, y2: src.y2, thicknessMm: 100, axialKN: 0 }];
  });
  A2S.store.saveProject(latFlag);
  const lat = renderRoute('app/project/:id/lateral', 'p-rem-b-lat');
  check('§5.1: lateral renders with a designated wall', lat.html.indexOf('Shear wall') !== -1, lat.html.slice(0, 200));
  const wallRow = lat.root.querySelector('[data-wall-card]');
  check('§5.1: failing shear-wall row present', !!wallRow && (wallRow.className || '').indexOf('a2s-member-row-fail') !== -1, wallRow ? wallRow.className : 'no row');
  if (wallRow) {
    clearBody();
    wallRow.click();
    const wallText = bodyText();
    check('§5.1: failing shear-wall card says there is no Fix-it and names the correction path', wallText.indexOf('There is no one-tap Fix-it for shear walls yet') !== -1 && wallText.indexOf('Designate shear walls') !== -1, wallText.slice(0, 300));
  }

  console.log('\nRemoval Worker B: ' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}
main().catch(function (e) { console.log('  FAIL  harness threw :: ' + (e && e.stack ? e.stack : e)); process.exit(1); });
