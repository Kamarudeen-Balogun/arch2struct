#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w3.cjs
 *
 * Follow-up round, Worker 3 (E2 upper-floors geometry), 1 Jan 2027.
 *
 * DIAGNOSIS (proved here, not assumed):
 *   - The upper floors genuinely ARE 28.3 m x 10.06 m. The DXF outer
 *     walls are 225 mm face pairs broken by openings (not single slab
 *     edges), the BMP shows the upper floors projecting over the
 *     ground-floor parking, and the verified figures (columns
 *     22/26/26 = 74, beams 27/32/32 = 91, longest spans 6.0/6.7/6.7 m)
 *     depend on those outer walls. "Every floor 27.1 x 9.01 m" is NOT
 *     achievable without falsifying the drawing — 27.1 x 9.01 is the
 *     GROUND floor / architect's-grid size. This suite asserts the
 *     genuine sizes and says so; it does NOT assert every floor is
 *     27.1 x 9.01 (that claim is disproven — see the build log).
 *   - The grid letters/numbers come from the column centrelines
 *     (planview uniqueSorted), NOT from the drawing's own grid: the
 *     architect's grid is A–H x 1–3 on all three plans, the app's
 *     grid is the column lines — Ground A–I (9 lines), Upper A–J
 *     (10 lines). Ground "J missing" is genuine: no 10th column line
 *     exists on the ground floor (no column at x = 13.66; the beam
 *     C12→C13 spans 6.00 m = maxSpan exactly).
 *   - The live A–K / rows 1–5 is STORED-COPY-only: one stray column
 *     at (23.15, -3.5) — the known C40 — adds one x-line and one
 *     y-line. A migration must refresh walls/columns/grid, not just
 *     rooms, and must deal with the column overrides that place
 *     columns outside the drawing. BLOCKED on the owner's migration
 *     decision; the stored copy is untouched by this round.
 *   - The label overlaps (A/B and I/J bubbles touching, "C35 C36",
 *     "C43 C44" running together) are a RENDERING defect, not a
 *     geometry defect: the columns sit on real walls 0.60 m apart
 *     (the stepped outline), while the fixed r=0.3 m bubbles and
 *     ~0.54 m labels assumed wider spacing. Fix: bubble stagger +
 *     column-label above/below stagger (planview.js gridStagger).
 *   - The pop-up Position was raw MODEL coordinates (the picked DXF
 *     view's bbox corner, ~5 m outside the plan), while the rulers
 *     and status bar read from the A/1 corner — so one column read
 *     17.5 m, 15.75 m in the pop-up and 12.55 m, 10.05 m on the
 *     rulers. Fix: every user-facing member position in views-app.js
 *     is now measured from the plan origin (A/1); the internal API
 *     boundary stays in model coordinates, and the audit trail keeps
 *     model coordinates (it must match the model and the exports).
 *
 * What it proves, against the REAL flagship data:
 *   A. the example's per-floor geometry (wall/room extents, columns,
 *      beams, spans, grid letters/rows, columns inside the footprint,
 *      rendered dimension texts) — ground 27.1 x 9.01, upper
 *      28.3 x 10.06, grid A–I / A–J, rows 1–4.
 *   B. the gridStagger rule itself.
 *   C. rendered bubbles: no pair closer than the 0.6 m diameter, the
 *      tight pairs staggered 0.75 m, their gridlines extended to them.
 *   D. rendered column labels: no box overlap, same-side neighbours
 *      clear by 0.10 m, exactly C1 (ground) / C10 + C18 (upper) below,
 *      no label touching a bubble; the live pairs are C35/C36, C43/C44.
 *   E. Position readouts origin-relative: the helpers, the pop-up
 *      (the live case C50: 12.55 m, 10.05 m), the panel (column,
 *      footing, wall, load-column), and the beam pop-up's lack of a
 *      Position row.
 *   F. the stored-copy divergence mechanism: the example + C40 gives
 *      A–K / 1–5; the example alone gives A–J / 1–4.
 *   G. the ground grid A–I is genuine (no J to find).
 *   H. the fresh fit contains the staggered bubbles at 987 px and
 *      390 px.
 *
 * FAIL-BEFORE: run against the pre-fix code (remote HEAD a7e5ad65)
 * it fails on C (A/B bubbles 0.60 apart, rows 3/4 0.45 apart), D
 * (C35/C36 boxes 0.06 m apart), and E (pop-up/panel Position in
 * model coordinates, e.g. C50 17.50 m, 15.75 m). A, B, F, G pass
 * before and after — they pin the diagnosis, not the fix.
 *
 * What it does NOT prove (live-only, parent to confirm in the
 * browser at desktop AND 390 px): the staggered bubbles and labels
 * as actually drawn on the live site, the pop-up/panel Position on
 * the live site, and the stored copy's A–K / 1–5 (the Editor reads
 * the stored copy, which this harness cannot open).
 *
 * How to run: node test/verify-fix-round2-w3.cjs
 * (run from ~/workspace/arch2struct/mvp.)
 */
'use strict';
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
const data = A2S.data, engine = A2S.engine, planview = A2S.planview, va = A2S.viewsApp;
let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}
function eq(name, a, b) { check(name + ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')', a === b); }
function r2(v) { return Math.round(v * 100) / 100; }
function uniq(values) {
  var seen = {}, out = [];
  values.forEach(function (v) {
    if (typeof v !== 'number' || !isFinite(v)) return;
    var k = Math.round(v * 100) / 100;
    if (!seen[k]) { seen[k] = true; out.push(k); }
  });
  out.sort(function (a, b) { return a - b; });
  return out;
}
function extentsOf(floor) {
  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  function pt(x, y) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  (floor.walls || []).forEach(function (w) { pt(w.x1, w.y1); pt(w.x2, w.y2); });
  return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, w: r2(maxX - minX), d: r2(maxY - minY) };
}
function floorBoundsOf(floor) {
  // The plan's own bounds (planview floorBounds): walls + room
  // polygons + labelAt. Walls reach 4.94 / rooms reach 13.95 on
  // the ground floor, so the union depth is 9.01 m — that is what
  // the dimension line reads, not the 9.00 m of either part alone.
  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  function pt(x, y) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  (floor.walls || []).forEach(function (w) { pt(w.x1, w.y1); pt(w.x2, w.y2); });
  (floor.rooms || []).forEach(function (r) {
    (r.polygon || []).forEach(function (p) { pt(p[0], p[1]); });
    if (r.labelAt) pt(r.labelAt[0], r.labelAt[1]);
  });
  return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, w: r2(maxX - minX), d: r2(maxY - minY) };
}
function fakeSvg(w, h) {
  var svg = makeEl('svg');
  svg.clientWidth = w; svg.clientHeight = h;
  return svg;
}
function renderFloor(fi, w, h) {
  var floor = data.EXAMPLES[0].storeys[fi];
  var lay = engine.generateLayout(floor, data.defaultPrefs());
  var svg = fakeSvg(w, h);
  var handle = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: h });
  return { svg: svg, handle: handle, floor: floor, lay: lay, html: svg.innerHTML || '' };
}
// --- SVG parsing helpers (the renderer draws flipped coords:
// screenX = x*k + tx, screenY = y*k + ty, y = -modelY) ---
function viewportOf(html) {
  var m = /<g class="pv-viewport" transform="translate\(([-.\d]+),([-.\d]+)\) scale\(([-.\d]+)\)"/.exec(html);
  return m ? { tx: parseFloat(m[1]), ty: parseFloat(m[2]), k: parseFloat(m[3]) } : null;
}
function gridBubbles(html) {
  var out = [], re = /<g class="pv-gridlabel"><circle cx="([-.\d]+)" cy="([-.\d]+)" r="0.3"[^>]*\/><text x="[-.\d]+" y="[-.\d]+"[^>]*>([^<]+)<\/text><\/g>/g, m;
  while ((m = re.exec(html))) out.push({ cx: parseFloat(m[1]), cy: parseFloat(m[2]), label: m[3] });
  return out;
}
function gridLines(html) {
  var g = /<g class="pv-gridlines"[^>]*>([\s\S]*?)<\/g>/.exec(html);
  if (!g) return [];
  var out = [], re = /<line x1="([-.\d]+)" y1="([-.\d]+)" x2="([-.\d]+)" y2="([-.\d]+)"/g, m;
  while ((m = re.exec(g[1]))) out.push({ x1: parseFloat(m[1]), y1: parseFloat(m[2]), x2: parseFloat(m[3]), y2: parseFloat(m[4]) });
  return out;
}
function colLabels(html) {
  var out = [], re = /<g class="pv-col" data-col-id="([^"]+)" transform="translate\(([-.\d]+),([-.\d]+)\)">([\s\S]*?)<\/g>/g, m;
  while ((m = re.exec(html))) {
    var t = /<text x="0" y="([-.\d]+)" font-size="0.3"[^>]*>([^<]+)<\/text>/.exec(m[4]);
    if (t) out.push({ id: m[1], x: parseFloat(m[2]), y: parseFloat(m[3]), ly: parseFloat(t[1]), name: t[2] });
  }
  return out;
}
function dimBlock(html) {
  var m = /<g class="pv-dimensions"[^>]*>([\s\S]*?)<\/g>/.exec(html);
  if (!m) return null;
  var texts = [], re = /<text x="([-.\d]+)" y="([-.\d]+)"[^>]*>([^<]+)<\/text>/g, t;
  while ((t = re.exec(m[1]))) texts.push({ x: parseFloat(t[1]), y: parseFloat(t[2]), text: t[3] });
  return { texts: texts };
}
function labelBox(l) { return { x0: l.x - 0.27, x1: l.x + 0.27, y0: l.y + l.ly - 0.3, y1: l.y + l.ly }; }
function boxesOverlap(a, b) { return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1; }
function circleHitsBox(cx, cy, r, b) {
  var nx = Math.max(b.x0, Math.min(cx, b.x1)), ny = Math.max(b.y0, Math.min(cy, b.y1));
  return Math.hypot(cx - nx, cy - ny) < r - 1e-9;
}
function popPos(sel, project) {
  // Pre-fix the pop-up entry point is not exported at all — that
  // counts as a failure of the Position check, not a crash, so the
  // fail-before run can report every item instead of aborting.
  if (typeof va.memberPopData !== 'function') return undefined;
  var d = va.memberPopData(sel, project);
  if (!d) return null;
  var row = null;
  (d.rows || []).forEach(function (r) { if (r.k === 'Position') row = r.v; });
  return row;
}
function panelFor(sel, project) {
  if (typeof va.selectionPanelHTML !== 'function') return null;
  return va.selectionPanelHTML(sel, project);
}
function panelRow(html, label) {
  if (!html) return null;
  var m = new RegExp('<dt class="a2s-muted">' + label + '</dt><dd>([^<]*)</dd>').exec(html);
  return m ? m[1] : null;
}

const FLOORS = [
  { fi: 0, name: 'Ground floor', wallW: 27.07, wallD: 9.00, w: 27.1, d: 9.01, origin: [5.55, 4.95], cols: 22, beams: 27, span: 6.00, letters: 'ABCDEFGHI', rows: 4 },
  { fi: 1, name: 'First floor', wallW: 28.28, wallD: 10.05, w: 28.3, d: 10.06, origin: [4.95, 5.70], cols: 26, beams: 32, span: 6.70, letters: 'ABCDEFGHIJ', rows: 4 },
  { fi: 2, name: 'Second floor', wallW: 28.28, wallD: 10.05, w: 28.3, d: 10.06, origin: [4.95, 5.70], cols: 26, beams: 32, span: 6.70, letters: 'ABCDEFGHIJ', rows: 4 }
];
const prefs = data.defaultPrefs();
const project = JSON.parse(JSON.stringify(data.EXAMPLES[0]));
const projectB = JSON.parse(JSON.stringify(data.EXAMPLES[0]));
projectB.analysis = projectB.analysis || {};
projectB.analysis.designSettings = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT — explicit test value, not a site default' };

console.log('\n== A. the example geometry IS the drawing (genuine, not a defect) ==');
FLOORS.forEach(function (F) {
  var floor = data.EXAMPLES[0].storeys[F.fi];
  var lay = engine.generateLayout(floor, prefs);
  var we = extentsOf(floor), re_ = floorBoundsOf(floor);
  eq(F.name + ': wall extents width', we.w, F.wallW);
  eq(F.name + ': wall extents depth', we.d, F.wallD);
  eq(F.name + ': plan bounds width', re_.w, F.w);
  eq(F.name + ': plan bounds depth', re_.d, F.d);
  eq(F.name + ': columns', lay.columns.length, F.cols);
  eq(F.name + ': beams', lay.beams.length, F.beams);
  var longest = 0;
  (lay.beams || []).forEach(function (b) { if (b.span > longest) longest = b.span; });
  eq(F.name + ': longest span', r2(longest), F.span);
  var gxs = uniq(lay.columns.map(function (c) { return c.x; }));
  var gys = uniq(lay.columns.map(function (c) { return c.y; }));
  eq(F.name + ': grid letters', gxs.map(function (v, i) { return planview.gridLetter(i); }).join(''), F.letters);
  eq(F.name + ': grid rows', gys.length, F.rows);
  var inside = lay.columns.every(function (c) {
    return c.x >= re_.minX - 1e-9 && c.x <= re_.maxX + 1e-9 && c.y >= re_.minY - 1e-9 && c.y <= re_.maxY + 1e-9;
  });
  check(F.name + ': every column inside its own footprint', inside);
  var r = renderFloor(F.fi, 987, 379);
  var dims = dimBlock(r.html);
  var dtexts = dims ? dims.texts.map(function (t) { return t.text; }) : [];
  check(F.name + ': width dimension reads ' + F.w + ' m', dtexts.indexOf(F.w.toFixed(1) + ' m') !== -1 || dtexts.indexOf(String(F.w) + ' m') !== -1, dtexts.join(', '));
  check(F.name + ': depth dimension reads ' + F.d + ' m', dtexts.indexOf(F.d.toFixed(2) + ' m') !== -1, dtexts.join(', '));
});

console.log('\n== B. gridStagger rule ==');
// Pre-fix gridStagger does not exist — a missing rule fails these
// five checks instead of crashing the run (see popPos above).
var gs = typeof planview.gridStagger === 'function' ? planview.gridStagger : function () { return null; };
eq('gridStagger ground x-lines: no stagger', JSON.stringify(gs([5.55, 11.50, 17.50, 20.70, 22.15, 24.55, 27.40, 28.80, 32.65])), JSON.stringify([0, 0, 0, 0, 0, 0, 0, 0, 0]));
eq('gridStagger upper x-lines: B and J far', JSON.stringify(gs([4.95, 5.55, 10.80, 13.65, 17.50, 20.70, 24.55, 27.40, 32.65, 33.25])), JSON.stringify([0, 1, 0, 0, 0, 0, 0, 0, 0, 1]));
eq('gridStagger ground y-lines: no stagger', JSON.stringify(gs([4.95, 8.25, 9.65, 13.95])), JSON.stringify([0, 0, 0, 0]));
eq('gridStagger upper y-lines: row 4 far', JSON.stringify(gs([5.70, 11.05, 15.30, 15.75])), JSON.stringify([0, 0, 0, 1]));
eq('gridStagger three-run alternation', JSON.stringify(gs([10, 10.6, 11.2])), JSON.stringify([0, 1, 0]));

console.log('\n== C. rendered grid bubbles: no overlap, staggered where tight ==');
FLOORS.forEach(function (F) {
  var r = renderFloor(F.fi, 987, 379);
  var bubbles = gridBubbles(r.html);
  var minD = Infinity, worst = null;
  for (var i = 0; i < bubbles.length; i++) for (var j = i + 1; j < bubbles.length; j++) {
    var d = Math.hypot(bubbles[i].cx - bubbles[j].cx, bubbles[i].cy - bubbles[j].cy);
    if (d < minD) { minD = d; worst = bubbles[i].label + '/' + bubbles[j].label; }
  }
  // Strictly greater than the 0.6 m diameter: two r=0.3 bubbles
  // exactly 0.60 apart touch, and with the 0.03 stroke they read as
  // one blob on the live site (A/B, J/K). The stagger must clear it.
  check(F.name + ': closest bubble pair clears the 0.6 m diameter', minD > 0.6 + 1e-9, 'closest ' + worst + ' at ' + minD.toFixed(2) + ' m');
  function byLabel(l) { var b = null; bubbles.forEach(function (x) { if (x.label === l) b = x; }); return b; }
  if (F.fi === 0) {
    var letterCys = bubbles.filter(function (b) { return /^[A-Z]$/.test(b.label); }).map(function (b) { return b.cy; });
    var numCxs = bubbles.filter(function (b) { return /^[0-9]$/.test(b.label); }).map(function (b) { return b.cx; });
    check('Ground: all letter bubbles on one row', Math.max.apply(null, letterCys) - Math.min.apply(null, letterCys) < 0.01, letterCys.join(','));
    check('Ground: all number bubbles on one column', Math.max.apply(null, numCxs) - Math.min.apply(null, numCxs) < 0.01, numCxs.join(','));
  } else {
    check(F.name + ': A/B bubbles staggered 0.75 m apart', Math.abs(byLabel('B').cy - byLabel('A').cy) > 0.74 && Math.abs(byLabel('B').cy - byLabel('A').cy) < 0.76, 'dCy ' + Math.abs(byLabel('B').cy - byLabel('A').cy).toFixed(2));
    check(F.name + ': I/J bubbles staggered 0.75 m apart', Math.abs(byLabel('J').cy - byLabel('I').cy) > 0.74 && Math.abs(byLabel('J').cy - byLabel('I').cy) < 0.76, 'dCy ' + Math.abs(byLabel('J').cy - byLabel('I').cy).toFixed(2));
    check(F.name + ': rows 3/4 bubbles staggered 0.75 m apart', Math.abs(byLabel('3').cx - byLabel('4').cx) > 0.74 && Math.abs(byLabel('3').cx - byLabel('4').cx) < 0.76, 'dCx ' + Math.abs(byLabel('3').cx - byLabel('4').cx).toFixed(2));
    var lines = gridLines(r.html);
    var farB = byLabel('B'), vLineB = null;
    lines.forEach(function (l) { if (Math.abs(l.x1 - l.x2) < 1e-9 && Math.abs(l.x1 - farB.cx) < 0.01) vLineB = l; });
    check(F.name + ': B gridline extends to the far bubble', !!vLineB && Math.abs(vLineB.y1 - farB.cy) < 0.01, vLineB ? 'line y1 ' + vLineB.y1 + ' bubble cy ' + farB.cy : 'no vertical line at x ' + farB.cx);
    var far3 = byLabel('3'), hLine3 = null;
    lines.forEach(function (l) { if (Math.abs(l.y1 - l.y2) < 1e-9 && Math.abs(l.y1 - far3.cy) < 0.01) hLine3 = l; });
    check(F.name + ': row-3 gridline extends to the far bubble', !!hLine3 && Math.abs(hLine3.x1 - far3.cx) < 0.01, hLine3 ? 'line x1 ' + hLine3.x1 + ' bubble cx ' + far3.cx : 'no horizontal line at y ' + far3.cy);
  }
});

console.log('\n== D. rendered column labels: no collision, staggered pair below ==');
FLOORS.forEach(function (F) {
  var r = renderFloor(F.fi, 987, 379);
  var labels = colLabels(r.html);
  var bubbles = gridBubbles(r.html);
  var overlap = null;
  for (var i = 0; i < labels.length; i++) for (var j = i + 1; j < labels.length; j++) {
    if (boxesOverlap(labelBox(labels[i]), labelBox(labels[j]))) overlap = labels[i].id + '/' + labels[j].id;
  }
  check(F.name + ': no column-label box overlaps another', !overlap, overlap || '');
  // Same-side neighbours must clear by 0.10 m, not merely not
  // overlap: pre-fix the C35/C36 boxes sat 0.06 m apart and read as
  // one label on the live site. The stagger puts the pair on
  // opposite sides, so same-side neighbours are metres apart.
  var worstGap = Infinity, worstPair = null;
  var bySide = { above: [], below: [] };
  labels.forEach(function (l) { (l.ly > 0 ? bySide.below : bySide.above).push(l); });
  Object.keys(bySide).forEach(function (side) {
    var list = bySide[side].slice().sort(function (a, b) { return a.x - b.x; });
    for (var k = 1; k < list.length; k++) {
      if (Math.abs(list[k].y - list[k - 1].y) > 0.01) continue;
      var gap = (list[k].x - 0.27) - (list[k - 1].x + 0.27);
      if (gap < worstGap) { worstGap = gap; worstPair = list[k - 1].id + '/' + list[k].id + ' (' + side + ')'; }
    }
  });
  check(F.name + ': same-side neighbouring labels clear by 0.10 m', worstGap >= 0.10 - 1e-9, 'closest ' + worstPair + ' gap ' + worstGap.toFixed(2) + ' m');
  var below = labels.filter(function (l) { return l.ly > 0; }).map(function (l) { return l.id; }).sort();
  eq(F.name + ': labels below the column', JSON.stringify(below), JSON.stringify(F.fi === 0 ? ['C1'] : ['C1', 'C10', 'C18']));
  var hit = null;
  labels.forEach(function (l) {
    bubbles.forEach(function (b) { if (circleHitsBox(b.cx, b.cy, 0.3, labelBox(l))) hit = l.id + ' vs bubble ' + b.label; });
  });
  check(F.name + ': no column label overlaps a grid bubble', !hit, hit || '');
});
// The live collision pairs are the continuity ids: First/Second
// C35/C36 (the 4.95/5.55 pair at y 11.05) and C43/C44 (32.65/33.25).
(function () {
  var lays = data.EXAMPLES[0].storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  function idAt(fi, x, y) {
    var found = null;
    (cont[fi].columns || []).forEach(function (c) { if (Math.abs(c.x - x) < 0.01 && Math.abs(c.y - y) < 0.01) found = c.id; });
    return found;
  }
  eq('continuity: First (4.95, 11.05) is C35', idAt(1, 4.95, 11.05), 'C35');
  eq('continuity: First (5.55, 11.05) is C36', idAt(1, 5.55, 11.05), 'C36');
  eq('continuity: First (32.65, 11.05) is C43', idAt(1, 32.65, 11.05), 'C43');
  eq('continuity: First (33.25, 11.05) is C44', idAt(1, 33.25, 11.05), 'C44');
  eq('continuity: First (17.50, 15.75) is C50', idAt(1, 17.50, 15.75), 'C50');
})();

console.log('\n== E. Position readouts are origin-relative (the A/1 datum) ==');
// Pre-fix these entry points are not exported — a missing helper
// fails its checks instead of crashing the run (see popPos above).
var foc = typeof va.floorOriginCols === 'function' ? va.floorOriginCols : function () { return undefined; };
var ptx = typeof va.posText === 'function' ? va.posText : function () { return undefined; };
eq('floorOriginCols ground', JSON.stringify(foc(engine.generateLayout(data.EXAMPLES[0].storeys[0], prefs).columns)), JSON.stringify({ x: 5.55, y: 4.95 }));
eq('floorOriginCols first', JSON.stringify(foc(engine.generateLayout(data.EXAMPLES[0].storeys[1], prefs).columns)), JSON.stringify({ x: 4.95, y: 5.7 }));
eq('floorOriginCols no columns -> null', foc([]), null);
eq('posText without an origin falls back to model coords', ptx(17.5, 15.75, null), '17.5 m, 15.75 m');
eq('posText(17.50, 15.75) from the First-floor origin', ptx(17.5, 15.75, { x: 4.95, y: 5.7 }), '12.55 m, 10.05 m');
// The live case: a column click gave Position 17.5 m, 15.75 m.
eq('pop-up C50 (First, model 17.50/15.75) Position', popPos({ kind: 'column', floorIndex: 1, id: 'C50' }, project), '12.55 m, 10.05 m');
eq('pop-up C36 (First, model 5.55/11.05) Position', popPos({ kind: 'column', floorIndex: 1, id: 'C36' }, project), '0.6 m, 5.35 m');
eq('pop-up C35 (First, model 4.95/11.05) Position', popPos({ kind: 'column', floorIndex: 1, id: 'C35' }, project), '0 m, 5.35 m');
eq('pop-up C1 (Ground, the origin corner) Position', popPos({ kind: 'column', floorIndex: 0, id: 'C1' }, project), '0 m, 0 m');
(function () {
  if (typeof va.memberPopData !== 'function') { check('pop-up beam B30 has no Position row (Span instead)', false, 'memberPopData not exported pre-fix'); return; }
  var d = va.memberPopData({ kind: 'beam', floorIndex: 1, id: 'B30' }, project);
  var hasPos = false;
  (d && d.rows || []).forEach(function (r) { if (r.k === 'Position') hasPos = true; });
  check('pop-up beam B30 has no Position row (Span instead)', !!d && !hasPos);
})();
(function () {
  var html = panelFor({ kind: 'column', floorIndex: 1, id: 'C50' }, project);
  check('panel C50 Position reads 12.55 m, 10.05 m', !!html && html.indexOf('12.55 m, 10.05 m') !== -1);
  check('panel C50 nowhere shows the model 17.50 m, 15.75 m', !!html && html.indexOf('17.50 m, 15.75 m') === -1);
  eq('panel footing C1 Column at', panelRow(panelFor({ kind: 'footing', id: 'C1' }, projectB), 'Column at'), '0 m, 0 m');
  eq('panel footing C7 Column at', panelRow(panelFor({ kind: 'footing', id: 'C7' }, projectB), 'Column at'), '27.1 m, 0 m');
  eq('panel footing C22 Column at', panelRow(panelFor({ kind: 'footing', id: 'C22' }, projectB), 'Column at'), '27.1 m, 9 m');
  eq('panel wall (First, wall 0) Position', panelRow(panelFor({ kind: 'wall', floorIndex: 1, wallIndex: 0 }, project), 'Position'), '0.01 m, 0.01 m → 12.54 m, 0.01 m');
  eq('panel wall (Ground, wall 0) Position', panelRow(panelFor({ kind: 'wall', floorIndex: 0, wallIndex: 0 }, project), 'Position'), '0.01 m, -0.01 m → 1.8 m, -0.01 m');
  eq('panel load-column C36 Position', panelRow(panelFor({ kind: 'load-column', floorIndex: 1, id: 'C36' }, project), 'Position'), '0.6 m, 5.35 m');
  eq('panel load-column C1 (Ground) Position', panelRow(panelFor({ kind: 'load-column', floorIndex: 0, id: 'C1' }, project), 'Position'), '0 m, 0 m');
})();

console.log('\n== F. the live A–K / 1–5 grid is a stored-copy column, not the example ==');
// The known stray column C40 (Second floor, 23.15 m, -3.5 m —
// tracker F3): one column outside the drawing adds one x-line and
// one y-line to the computed grid.
(function () {
  var floor = data.EXAMPLES[0].storeys[1];
  var lay = engine.generateLayout(floor, prefs);
  var cleanX = uniq(lay.columns.map(function (c) { return c.x; }));
  var cleanY = uniq(lay.columns.map(function (c) { return c.y; }));
  eq('example upper x-lines', cleanX.length, 10);
  eq('example upper y-lines', cleanY.length, 4);
  var withStray = lay.columns.concat([{ id: 'C40', x: 23.15, y: -3.5 }]);
  var sx = uniq(withStray.map(function (c) { return c.x; }));
  var sy = uniq(withStray.map(function (c) { return c.y; }));
  eq('with the stray column: x-lines', sx.length, 11);
  eq('with the stray column: y-lines', sy.length, 5);
  eq('the extra x-line is exactly the stray x', JSON.stringify(sx.filter(function (v) { return cleanX.indexOf(v) === -1; })), JSON.stringify([23.15]));
  eq('the extra y-line is exactly the stray y', JSON.stringify(sy.filter(function (v) { return cleanY.indexOf(v) === -1; })), JSON.stringify([-3.5]));
  eq('with the stray column: letters run A–K', sx.map(function (v, i) { return planview.gridLetter(i); }).join(''), 'ABCDEFGHIJK');
  var re_ = floorBoundsOf(floor);
  check('the stray column sits outside the upper footprint', -3.5 < re_.minY - 1e-9);
})();

console.log('\n== G. ground grid A–I is genuine (no J to find) ==');
(function () {
  var floor = data.EXAMPLES[0].storeys[0];
  var lay = engine.generateLayout(floor, prefs);
  var gxs = uniq(lay.columns.map(function (c) { return c.x; }));
  eq('ground x-lines exactly', JSON.stringify(gxs), JSON.stringify([5.55, 11.5, 17.5, 20.7, 22.15, 24.55, 27.4, 28.8, 32.65]));
  var nearest = Infinity;
  lay.columns.forEach(function (c) { nearest = Math.min(nearest, Math.abs(c.x - 13.66)); });
  check('no ground column at x = 13.66 (the wall line)', nearest > 0.5, 'nearest ' + nearest.toFixed(2) + ' m away');
  var beam = null;
  (lay.beams || []).forEach(function (b) {
    if (Math.abs(b.x1 - 11.5) < 0.01 && Math.abs(b.y1 - 9.65) < 0.01 && Math.abs(b.x2 - 17.5) < 0.01 && Math.abs(b.y2 - 9.65) < 0.01) beam = b;
  });
  check('beam C12→C13 exists at y = 9.65', !!beam);
  if (beam) eq('beam C12→C13 is 6.00 m = the max span (no column needed at 13.66)', r2(beam.span), 6.00);
  // Vertical wall lines (x1 == x2): a wall line "has a column"
  // when a column centreline sits within 0.1 m of it (wall faces
  // vs centrelines differ by ~0.02 m). The remainder are the wall
  // lines with no column — 13.66 among them.
  var wallXs = uniq((floor.walls || []).filter(function (w) { return Math.abs(w.x1 - w.x2) < 0.01; }).map(function (w) { return w.x1; }));
  var wallOnly = wallXs.filter(function (v) { return !gxs.some(function (g) { return Math.abs(g - v) < 0.1; }); });
  eq('wall x-lines with no column', JSON.stringify(wallOnly), JSON.stringify([9.38, 13.66, 26.67]));
})();

console.log('\n== H. the fresh fit contains the staggered bubbles ==');
[987, 390].forEach(function (W) {
  var H = W === 987 ? 379 : 640;
  [1, 2].forEach(function (fi) {
    var r = renderFloor(fi, W, H);
    var vp = viewportOf(r.html);
    var bubbles = gridBubbles(r.html);
    var outside = null;
    bubbles.forEach(function (b) {
      var sx = b.cx * vp.k + vp.tx, sy = b.cy * vp.k + vp.ty;
      if (sx < -1 || sx > W + 1 || sy < -1 || sy > H + 1) outside = b.label + ' at ' + sx.toFixed(1) + ',' + sy.toFixed(1);
    });
    check('floor ' + fi + ' at ' + W + 'x' + H + ': every grid bubble inside the viewport', !outside, outside || '');
  });
});

console.log('\n' + passes + ' passed, ' + failures + ' failed');
if (failures) { console.log('FAIL'); process.exit(1); }
console.log('OK');
