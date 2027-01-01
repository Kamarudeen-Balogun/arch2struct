#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-planview-render.cjs
 *
 * Plan-drawing harness (1 Jan 2027, plan-drawing fix round): the
 * flagship's rendered plan, checked against the ARCHITECTURAL
 * DRAWING (the DWG/DXF) on ALL THREE floors — not a test plan.
 * Fails on the pre-fix code, passes after it.
 *
 * What it proves, per floor (Ground, First, Second), at desktop
 * (987x379, the owner's screenshot size) and at 390 px:
 *   - the plan is the right way up: the drawing's high-y rooms
 *     (helpers / kitchen band) are ABOVE the low-y rooms
 *     (parking / sitting rooms) on screen — the render used to
 *     draw model +y down-screen, i.e. upside-down vs the drawing.
 *   - the whole plan is inside the viewport on a fresh fit:
 *     every room polygon, every room label, every grid bubble,
 *     both dimension lines + texts, and the origin marker.
 *   - the dimensions read the drawing's extents: Ground 27.1 x
 *     9.01 m; First/Second 28.3 x 10.06 m (the upper floors
 *     genuinely project 0.6 m past the ground floor on each side
 *     — see the DXF wall extents, not the 27.1 m ground footprint).
 *   - every room the drawing names shows that name, fully:
 *     no 'Unlabelled' where the drawing has a name, no label
 *     covered by a later room fill, no label overflowing its
 *     room or the viewport.
 *   - the rulers are origin-relative: 0 at the plan's left edge
 *     (horizontal) / bottom edge (vertical), increasing right /
 *     upward, and the value at the plan's far edge is the
 *     building width / depth.
 *   - the grid lines run through the column centrelines, the
 *     letters run A.. left-to-right along the top, the numbers
 *     run 1.. bottom-to-top along the left, and no grid bubble
 *     overlaps a column label.
 *   - the depth dimension sits on the RIGHT (clear of the left
 *     number bubbles); the width dimension sits below the plan.
 *   - the origin marker sits at the A/1 (bottom-left) corner,
 *     its X arrow points right, its Y arrow points up-screen,
 *     and getOrigin() reports the model origin (5.55, 4.95) on
 *     the ground floor, (4.95, 5.70) above.
 *   - the API boundary stays in MODEL coordinates: onViewChange
 *     reports a model (cx, cy) (a saved view round-trips), and
 *     onCursorMove / onColumnDragEnd report model points — the
 *     internal render flips y, the callbacks must not.
 *
 * What it does NOT prove (live-only, parent to confirm in the
 * browser at desktop + 390 px, floor by floor): the public
 * preview's <h2> title is fully visible (the title lives in
 * views-public.js, not in this renderer), and the live worksheet
 * sizing / ResizeObserver path.
 *
 * How to run: node test/verify-planview-render.cjs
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
// --- minimal DOM stub (same pattern as verify-design-ui.cjs) ---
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
    style: {}, clientWidth: 0, clientHeight: 0,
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
    set: function (v) { this._html = String(v); this.children = []; parseHTML(String(v), this); }
  });
  return el;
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
const bodyEl = makeEl('body');
const headEl = makeEl('head');
globalThis.document = {
  _listeners: {},
  getElementById: function (id) {
    var found = null;
    (bodyEl.children || []).forEach(function (c) { if (c.id === id) found = c; });
    (headEl.children || []).forEach(function (c) { if (c.id === id) found = c; });
    return found;
  },
  createElement: function (tag) { return makeEl(tag); },
  createElementNS: function (ns, tag) { return makeEl(tag); },
  head: headEl,
  body: bodyEl,
  addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
  removeEventListener: function (t, fn) { var l = this._listeners[t] || []; var i = l.indexOf(fn); if (i !== -1) l.splice(i, 1); }
};

const data = require('/home/hatch/workspace/arch2struct/mvp/js/data.js');
const engine = require('/home/hatch/workspace/arch2struct/mvp/js/engine.js');
const planview = require('/home/hatch/workspace/arch2struct/mvp/js/planview.js');

const failures = [];
const passes = [];
function check(cond, msg, detail) {
  if (cond) { passes.push(msg); console.log('  PASS  ' + msg); }
  else { failures.push(msg); console.log('  FAIL  ' + msg + (detail ? ' — ' + detail : '')); }
}
function approx(a, b, tol, msg, detail) {
  check(typeof a === 'number' && isFinite(a) && Math.abs(a - b) <= tol, msg, detail + ' (got ' + a + ', want ' + b + ' ± ' + tol + ')');
}

// --- expectations from the architectural drawing (DXF) ---
// Ground: 27.1 x 9.01 m; First/Second: 28.3 x 10.06 m (upper floors
// project past the ground floor; the DXF wall extents say so).
const FLOORS = [
  { fi: 0, name: 'Ground floor', w: 27.1, d: 9.01, origin: [5.55, 4.95],
    named: ['GYM', 'GENERAL LAUNDRY', "HELPER'S ROOM - 1", "HELPER'S ROOM - 2", "HELPER'S ROOM - 3", "HELPER'S ROOM - 4", 'TERRACE', 'TERRACE', 'PARKING', 'STAIRWELL'],
    unlabelled: 6, top: ["HELPER'S ROOM - 1", "HELPER'S ROOM - 2", "HELPER'S ROOM - 3", "HELPER'S ROOM - 4", 'TERRACE'], bottom: ['PARKING', 'GYM', 'GENERAL LAUNDRY'] },
  { fi: 1, name: 'First floor', w: 28.3, d: 10.06, origin: [4.95, 5.70],
    named: ['SITTING ROOM', 'SITTING ROOM', 'BEDROOM', 'BEDROOM', 'BEDROOM', 'KITCHEN', 'KITCHEN', 'DINING', 'DINING', 'TERRACE', 'TERRACE', 'STAIRWELL', 'STAIRWELL', 'V/T'],
    unlabelled: 8, top: ['KITCHEN', 'DINING', 'TERRACE'], bottom: ['SITTING ROOM'] },
  { fi: 2, name: 'Second floor', w: 28.3, d: 10.06, origin: [4.95, 5.70],
    named: ['SITTING ROOM', 'SITTING ROOM', 'BEDROOM', 'BEDROOM', 'BEDROOM', 'KITCHEN', 'KITCHEN', 'DINING', 'DINING', 'TERRACE', 'TERRACE', 'STAIRWELL', 'STAIRWELL', 'V/T'],
    unlabelled: 8, top: ['KITCHEN', 'DINING', 'TERRACE'], bottom: ['SITTING ROOM'] }
];
const CHAR_W = 0.19; // m per char at the 0.34 m room-label font (conservative)

function fakeSvg(w, h) {
  var svg = makeEl('svg');
  svg.clientWidth = w; svg.clientHeight = h;
  return svg;
}
function renderFloor(fi, w, h, extraOpts) {
  var floor = data.EXAMPLES[0].storeys[fi];
  var lay = engine.generateLayout(floor, data.defaultPrefs());
  var views = [];
  var opts = Object.assign({ interactive: false, controls: false, height: h,
    onViewChange: function (v) { views.push(v); } }, extraOpts || {});
  var svg = fakeSvg(w, h);
  var handle = planview.renderPlan(svg, floor, lay, opts);
  return { svg: svg, handle: handle, floor: floor, lay: lay, html: svg.innerHTML || '', views: views };
}

// --- SVG parsing helpers (the renderer draws flipped coords:
// screenX = x*k + tx, screenY = y*k + ty, y = -modelY) ---
function viewportOf(html) {
  var m = /<g class="pv-viewport" transform="translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+)\)"/.exec(html);
  return m ? { tx: parseFloat(m[1]), ty: parseFloat(m[2]), k: parseFloat(m[3]) } : null;
}
function roomPolys(html) {
  var out = [], re = /<polygon points="([^"]+)" fill="#EEF2FF"/g, m;
  while ((m = re.exec(html))) {
    out.push(m[1].trim().split(/\s+/).map(function (p) { var q = p.split(','); return [parseFloat(q[0]), parseFloat(q[1])]; }));
  }
  return out;
}
function roomLabels(html) {
  var out = [], re = /<text x="([-\d.]+)" y="([-\d.]+)" font-size="0.34" font-weight="600" fill="#334155" text-anchor="middle" pointer-events="none">([^<]*)<\/text>/g, m;
  while ((m = re.exec(html))) out.push({ x: parseFloat(m[1]), y: parseFloat(m[2]), name: decodeEntities(m[3]) });
  return out;
}
function gridBubbles(html) {
  var out = [], re = /<g class="pv-gridlabel"><circle cx="([-\d.]+)" cy="([-\d.]+)" r="0.3"[^>]*\/><text x="[-\d.]+" y="[-\d.]+"[^>]*>([^<]+)<\/text><\/g>/g, m;
  while ((m = re.exec(html))) out.push({ cx: parseFloat(m[1]), cy: parseFloat(m[2]), label: m[3] });
  return out;
}
function colLabels(html) {
  var out = [], re = /<g class="pv-col" data-col-id="([^"]+)" transform="translate\(([-\d.]+),([-\d.]+)\)">([\s\S]*?)<\/g>/g, m;
  while ((m = re.exec(html))) {
    var t = /<text x="0" y="([-\d.]+)" font-size="0.3"[^>]*>([^<]+)<\/text>/.exec(m[4]);
    if (t) out.push({ id: m[1], x: parseFloat(m[2]), y: parseFloat(m[3]), ly: parseFloat(t[1]), name: t[2] });
  }
  return out;
}
function dimBlock(html) {
  var m = /<g class="pv-dimensions"[^>]*>([\s\S]*?)<\/g>/.exec(html);
  if (!m) return null;
  var texts = [], re = /<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]+)<\/text>/g, t;
  while ((t = re.exec(m[1]))) texts.push({ x: parseFloat(t[1]), y: parseFloat(t[2]), text: t[3] });
  var lines = [], reL = /<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g, l;
  while ((l = reL.exec(m[1]))) lines.push({ x1: parseFloat(l[1]), y1: parseFloat(l[2]), x2: parseFloat(l[3]), y2: parseFloat(l[4]) });
  return { texts: texts, lines: lines };
}
function originBlock(html) {
  var m = /<g class="pv-origin"[^>]*>([\s\S]*?)<\/g>/.exec(html);
  if (!m) return null;
  var lines = [], reL = /<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)" stroke="(#[0-9A-Fa-f]+)"/g, l;
  while ((l = reL.exec(m[1]))) lines.push({ x1: parseFloat(l[1]), y1: parseFloat(l[2]), x2: parseFloat(l[3]), y2: parseFloat(l[4]), stroke: l[5] });
  var txt = /<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>Origin \(0, 0\)<\/text>/.exec(m[1]);
  var circ = /<circle cx="([-\d.]+)" cy="([-\d.]+)" r="0.12"/.exec(m[1]);
  return { lines: lines, text: txt ? { x: parseFloat(txt[1]), y: parseFloat(txt[2]) } : null,
    at: circ ? { x: parseFloat(circ[1]), y: parseFloat(circ[2]) } : null };
}
function rulerLabels(svg) {
  var g = svg.querySelector('.pv-rulers');
  var html = g ? g.innerHTML : '';
  var out = [], re = /<text x="([-\d.]+)" y="([-\d.]+)" font-size="9" fill="#8F6F6C"(?: text-anchor="middle" transform="rotate\(-90 ([-\d.]+) ([-\d.]+)\)")?>([^<]+)<\/text>/g, m;
  while ((m = re.exec(html))) {
    out.push({ x: parseFloat(m[1]), y: parseFloat(m[2]), vertical: !!m[3], value: parseFloat(m[5]) });
  }
  return out;
}

// --- per-floor checks ---
FLOORS.forEach(function (F) {
  [987, 390].forEach(function (W) {
    var H = 379;
    console.log('\n== ' + F.name + ' at ' + W + 'x' + H + ' ==');
    var r = renderFloor(F.fi, W, H);
    var vp = viewportOf(r.html);
    check(!!vp && isFinite(vp.k) && vp.k > 0, F.name + ' ' + W + 'px: viewport transform parses', JSON.stringify(vp));
    if (!vp) return;
    var SX = function (x) { return x * vp.k + vp.tx; };
    var SY = function (y) { return y * vp.k + vp.ty; };
    var polys = roomPolys(r.html);
    var labels = roomLabels(r.html);
    var bubbles = gridBubbles(r.html);
    var cols = colLabels(r.html);
    var dims = dimBlock(r.html);
    var orig = originBlock(r.html);
    var rulers = rulerLabels(r.svg);
    check(polys.length === r.floor.rooms.length, F.name + ' ' + W + 'px: every room draws a polygon (' + polys.length + '/' + r.floor.rooms.length + ')');
    // --- dimensions: the drawing's extents ---
    check(!!dims, F.name + ' ' + W + 'px: dimension block present');
    if (dims) {
      var dtexts = dims.texts.map(function (t) { return t.text; });
      check(dtexts.indexOf(F.w.toFixed(1) + ' m') !== -1 || dtexts.indexOf(String(F.w) + ' m') !== -1,
        F.name + ' ' + W + 'px: width dimension reads ' + F.w + ' m', dtexts.join(', '));
      check(dtexts.indexOf(F.d.toFixed(2) + ' m') !== -1,
        F.name + ' ' + W + 'px: depth dimension reads ' + F.d + ' m', dtexts.join(', '));
      // width line below the plan (screen), depth line right of the plan
      var wLine = dims.lines.filter(function (l) { return Math.abs(l.y1 - l.y2) < 0.01 && Math.abs(l.x2 - l.x1) > 5; })[0];
      var dLine = dims.lines.filter(function (l) { return Math.abs(l.x1 - l.x2) < 0.01 && Math.abs(l.y2 - l.y1) > 5; })[0];
      var planTop = Math.min.apply(null, polys.map(function (p) { return Math.min.apply(null, p.map(function (q) { return SY(q[1]); })); }));
      var planBot = Math.max.apply(null, polys.map(function (p) { return Math.max.apply(null, p.map(function (q) { return SY(q[1]); })); }));
      var planLeft = Math.min.apply(null, polys.map(function (p) { return Math.min.apply(null, p.map(function (q) { return SX(q[0]); })); }));
      var planRight = Math.max.apply(null, polys.map(function (p) { return Math.max.apply(null, p.map(function (q) { return SX(q[0]); })); }));
      if (wLine) check(SY(wLine.y1) > planBot, F.name + ' ' + W + 'px: width dimension line sits below the plan on screen', 'line y ' + SY(wLine.y1).toFixed(1) + ' plan bottom ' + planBot.toFixed(1));
      if (dLine) check(SX(dLine.x1) > planRight, F.name + ' ' + W + 'px: depth dimension line sits right of the plan', 'line x ' + SX(dLine.x1).toFixed(1) + ' plan right ' + planRight.toFixed(1));
    }
    // --- room names: every drawing-named room shows its name ---
    var names = labels.map(function (l) { return l.name; });
    var missing = [];
    F.named.forEach(function (n) {
      var i = names.indexOf(n);
      if (i === -1) missing.push(n); else names.splice(i, 1);
    });
    check(missing.length === 0, F.name + ' ' + W + 'px: every drawing-named room shows its name', 'missing: ' + missing.join(', '));
    var unlab = labels.filter(function (l) { return l.name === 'Unlabelled'; }).length;
    check(unlab === F.unlabelled, F.name + ' ' + W + 'px: exactly ' + F.unlabelled + ' rooms stay Unlabelled (the drawing names no others)', 'got ' + unlab);
    // --- paint order: no label covered by a later room fill ---
    var lastPolyEnd = -1, firstLabelStart = -1;
    (function () {
      var re = /<polygon points="[^"]+" fill="#EEF2FF"/g, m;
      while ((m = re.exec(r.html))) lastPolyEnd = m.index + m[0].length;
      var re2 = /<text x="[-\d.]+" y="[-\d.]+" font-size="0.34" font-weight="600" fill="#334155"/g, m2;
      if ((m2 = re2.exec(r.html))) firstLabelStart = m2.index;
    })();
    check(lastPolyEnd !== -1 && firstLabelStart !== -1 && firstLabelStart > lastPolyEnd,
      F.name + ' ' + W + 'px: all room labels paint after all room polygons (no label under a later fill)');
    // No two room labels collide (text on text): the two-pass
    // paint already guarantees no label sits under a fill (the
    // structural check above), so the remaining collision risk is
    // labels overlapping each other. (A narrow sliver's
    // 'Unlabelled' word may still overflow its room into a
    // neighbour — a known cosmetic gap, not a collision: it does
    // not cover another label.)
    var labelOverlaps = [];
    labels.forEach(function (lb, i) {
      var w1 = lb.name.length * CHAR_W;
      for (var j = i + 1; j < labels.length; j++) {
        var lb2 = labels[j];
        var w2 = lb2.name.length * CHAR_W;
        if (Math.abs(lb.x - lb2.x) < (w1 + w2) / 2 + 0.05 && Math.abs(lb.y - lb2.y) < 0.3) {
          labelOverlaps.push(lb.name + ' vs ' + lb2.name);
        }
      }
    });
    check(labelOverlaps.length === 0, F.name + ' ' + W + 'px: no two room labels overlap each other', labelOverlaps.slice(0, 4).join('; '));
    // --- labels fit inside the viewport on fresh fit ---
    var outLabels = [];
    labels.forEach(function (lb) {
      var w = lb.name.length * CHAR_W, hw = w / 2;
      var x0 = SX(lb.x - hw), x1 = SX(lb.x + hw), y0 = SY(lb.y - 0.24), y1 = SY(lb.y + 0.06);
      if (x0 < -1 || x1 > W + 1 || y0 < -1 || y1 > H + 1) outLabels.push(lb.name + ' [' + Math.round(x0) + '..' + Math.round(x1) + ' x ' + Math.round(y0) + '..' + Math.round(y1) + ']');
    });
    check(outLabels.length === 0, F.name + ' ' + W + 'px: every room label is fully inside the viewport', outLabels.slice(0, 4).join('; '));
    // --- labels fit inside their own room (no overflow past the room edge) ---
    var overflow = [];
    labels.forEach(function (lb) {
      // Named rooms only: a drawing-named room must show its name
      // fully inside the room. The 'Unlabelled' slivers (1.4 m wide
      // wall gaps) cannot fit the 1.9 m word — a pre-existing
      // cosmetic gap, reported in the build log, not changed here.
      if (lb.name === 'Unlabelled') return;
      var room = r.floor.rooms.find(function (rm) {
        return rm.labelAt && Math.abs(rm.labelAt[0] - lb.x) < 0.01 &&
          (Math.abs(-rm.labelAt[1] - lb.y) < 0.01 || Math.abs(rm.labelAt[1] - lb.y) < 0.01);
      });
      if (!room || !room.polygon) return;
      // the label's MODEL y (the render may flip it)
      var lbMy = Math.abs(-room.labelAt[1] - lb.y) < 0.01 ? -lb.y : lb.y;
      // x-extent of the room polygon at the label's y (model space)
      var xs = [];
      var poly = room.polygon;
      for (var i = 0; i < poly.length; i++) {
        var p = poly[i], q = poly[(i + 1) % poly.length];
        if ((p[1] <= lbMy && q[1] > lbMy) || (q[1] <= lbMy && p[1] > lbMy)) xs.push(p[0] + (lbMy - p[1]) * (q[0] - p[0]) / (q[1] - p[1]));
      }
      if (xs.length >= 2) {
        var w = lb.name.length * CHAR_W;
        if (lb.x - w / 2 < Math.min.apply(null, xs) - 0.01 || lb.x + w / 2 > Math.max.apply(null, xs) + 0.01) {
          overflow.push(lb.name + ' [' + (lb.x - w / 2).toFixed(2) + '..' + (lb.x + w / 2).toFixed(2) + ' vs room ' + Math.min.apply(null, xs).toFixed(2) + '..' + Math.max.apply(null, xs).toFixed(2) + ']');
        }
      }
    });
    check(overflow.length === 0, F.name + ' ' + W + 'px: every room label fits inside its own room', overflow.slice(0, 4).join('; '));
    // --- orientation: drawing high-y rooms above low-y rooms on screen ---
    function screenYOf(name) {
      var ls = labels.filter(function (l) { return l.name === name; });
      return ls.length ? Math.min.apply(null, ls.map(function (l) { return SY(l.y); })) : null;
    }
    var topYs = F.top.map(function (n) { return screenYOf(n); });
    var botYs = F.bottom.map(function (n) { return screenYOf(n); });
    check(topYs.every(function (v) { return v != null; }) && botYs.every(function (v) { return v != null; }) &&
        Math.max.apply(null, topYs) < Math.min.apply(null, botYs),
      F.name + ' ' + W + 'px: drawing high-y rooms (' + F.top[0] + ') sit ABOVE low-y rooms (' + F.bottom[0] + ') on screen',
      'top ' + topYs.map(function (v) { return v == null ? '?' : v.toFixed(1); }).join(',') + ' bottom ' + botYs.map(function (v) { return v == null ? '?' : v.toFixed(1); }).join(','));
    // --- grid: letters left-to-right on top, numbers bottom-to-top on the left ---
    var letters = bubbles.filter(function (b) { return /^[A-Z]+$/.test(b.label); }).sort(function (a, b) { return a.cx - b.cx; });
    var numbers = bubbles.filter(function (b) { return /^\d+$/.test(b.label); }).sort(function (a, b) { return a.cy - b.cy; });
    check(letters.length > 0 && letters.map(function (b) { return b.label; }).join(',') === letters.map(function (b) { return b.label; }).sort().join(','),
      F.name + ' ' + W + 'px: grid letters run A.. left-to-right', letters.map(function (b) { return b.label; }).join(','));
    check(numbers.length > 0 && numbers.map(function (b) { return Number(b.label); }).join(',') === numbers.map(function (b) { return Number(b.label); }).sort(function (a, b) { return b - a; }).join(','),
      F.name + ' ' + W + 'px: grid numbers run 1.. bottom-to-top (1 at the bottom)', numbers.map(function (b) { return b.label; }).join(','));
    // bubbles sit outside the plan: letters above the top edge, numbers left of the left edge
    if (polys.length) {
      var pTop = Math.min.apply(null, polys.map(function (p) { return Math.min.apply(null, p.map(function (q) { return SY(q[1]); })); }));
      var pLeft = Math.min.apply(null, polys.map(function (p) { return Math.min.apply(null, p.map(function (q) { return SX(q[0]); })); }));
      check(letters.every(function (b) { return SY(b.cy) < pTop - 2; }), F.name + ' ' + W + 'px: letter bubbles sit above the plan', 'top ' + pTop.toFixed(1));
      check(numbers.every(function (b) { return SX(b.cx) < pLeft - 2; }), F.name + ' ' + W + 'px: number bubbles sit left of the plan', 'left ' + pLeft.toFixed(1));
    }
    // --- grid bubbles do not overlap column labels ---
    var overlaps = [];
    bubbles.forEach(function (b) {
      cols.forEach(function (c) {
        // column label box (model units): centred at (c.x, c.y + ly),
        // ~0.5 m wide (C1..C22 at 0.3 font), 0.3 tall
        var lx0 = c.x - 0.28, lx1 = c.x + 0.28, ly0 = c.y + c.ly - 0.21, ly1 = c.y + c.ly;
        var dx = Math.max(lx0 - b.cx, 0, b.cx - lx1), dy = Math.max(ly0 - b.cy, 0, b.cy - ly1);
        if (Math.hypot(dx, dy) < 0.3) overlaps.push(b.label + ' bubble vs ' + c.id + ' label');
      });
    });
    check(overlaps.length === 0, F.name + ' ' + W + 'px: no grid bubble overlaps a column label', overlaps.slice(0, 4).join('; '));
    // --- origin: at the A/1 bottom-left corner, Y arrow up-screen ---
    check(!!orig && !!orig.at, F.name + ' ' + W + 'px: origin marker present');
    if (orig && orig.at) {
      var pLeft2 = Math.min.apply(null, polys.map(function (p) { return Math.min.apply(null, p.map(function (q) { return SX(q[0]); })); }));
      var pBot2 = Math.max.apply(null, polys.map(function (p) { return Math.max.apply(null, p.map(function (q) { return SY(q[1]); })); }));
      check(Math.abs(SX(orig.at.x) - pLeft2) < 3 && Math.abs(SY(orig.at.y) - pBot2) < 3,
        F.name + ' ' + W + 'px: origin marker sits at the plan\'s bottom-left (A/1) corner',
        'origin screen ' + SX(orig.at.x).toFixed(1) + ',' + SY(orig.at.y).toFixed(1) + ' corner ' + pLeft2.toFixed(1) + ',' + pBot2.toFixed(1));
      var yLine = orig.lines.filter(function (l) { return l.stroke === '#15803D'; })[0];
      var xLine = orig.lines.filter(function (l) { return l.stroke === '#93000B'; })[0];
      if (yLine) check(SY(yLine.y2) < SY(yLine.y1), F.name + ' ' + W + 'px: origin Y arrow points up-screen');
      if (xLine) check(SX(xLine.x2) > SX(xLine.x1), F.name + ' ' + W + 'px: origin X arrow points right');
    }
    var o = r.handle.getOrigin();
    check(!!o && Math.abs(o.x - F.origin[0]) < 0.01 && Math.abs(o.y - F.origin[1]) < 0.01,
      F.name + ' ' + W + 'px: getOrigin() reports the model origin (' + F.origin.join(', ') + ')', JSON.stringify(o));
    // --- rulers: origin-relative, 0 at the plan's left / bottom edge ---
    var hR = rulers.filter(function (t) { return !t.vertical; }).sort(function (a, b) { return a.x - b.x; });
    var vR = rulers.filter(function (t) { return t.vertical; }).sort(function (a, b) { return a.y - b.y; });
    var pLeft3 = Math.min.apply(null, polys.map(function (p) { return Math.min.apply(null, p.map(function (q) { return SX(q[0]); })); }));
    var pRight3 = Math.max.apply(null, polys.map(function (p) { return Math.max.apply(null, p.map(function (q) { return SX(q[0]); })); }));
    var pTop3 = Math.min.apply(null, polys.map(function (p) { return Math.min.apply(null, p.map(function (q) { return SY(q[1]); })); }));
    var pBot3 = Math.max.apply(null, polys.map(function (p) { return Math.max.apply(null, p.map(function (q) { return SY(q[1]); })); }));
    if (hR.length >= 2) {
      var zero = hR.filter(function (t) { return t.value === 0; })[0];
      // The label sits 2 px right of its tick, so the tick is at x - 2.
      check(!!zero && Math.abs((zero.x - 2) - pLeft3) < 4, F.name + ' ' + W + 'px: horizontal ruler 0 sits at the plan\'s left edge',
        zero ? 'zero tick at ' + (zero.x - 2).toFixed(1) + ' plan left ' + pLeft3.toFixed(1) : 'no 0 label');
      // ruler scale from two adjacent major ticks -> value at the plan's right edge
      var step = null;
      for (var i = 1; i < hR.length; i++) { if (hR[i].value !== hR[i - 1].value) { step = { dv: hR[i].value - hR[i - 1].value, dx: hR[i].x - hR[i - 1].x }; break; } }
      if (step && zero) {
        var atRight = (pRight3 - (zero.x - 2)) / step.dx * step.dv;
        approx(atRight, F.w, 0.15, F.name + ' ' + W + 'px: horizontal ruler reads the building width at the plan\'s right edge', 'atRight ' + atRight.toFixed(2));
      }
      // A negative label is honest in the EMPTY margin left of the
      // plan (the viewport is wider than the plan at this height,
      // so the ruler runs past the origin) — what must never
      // happen is a negative value at or right of the plan's left
      // edge, i.e. the plan starting left of the ruler's 0.
      check(hR.every(function (t) { return t.value >= -0.01 || (t.x - 2) < pLeft3 - 1; }), F.name + ' ' + W + 'px: no negative ruler value at or right of the plan\'s left edge');
    } else {
      check(false, F.name + ' ' + W + 'px: horizontal ruler has major labels', 'got ' + hR.length);
    }
    if (vR.length >= 2) {
      var vzero = vR.filter(function (t) { return t.value === 0; })[0];
      // The label sits 2 px above its tick, so the tick is at y + 2.
      check(!!vzero && Math.abs((vzero.y + 2) - pBot3) < 4, F.name + ' ' + W + 'px: vertical ruler 0 sits at the plan\'s bottom edge',
        vzero ? 'zero tick at ' + (vzero.y + 2).toFixed(1) + ' plan bottom ' + pBot3.toFixed(1) : 'no 0 label');
      var vstep = null;
      for (var j = 1; j < vR.length; j++) { if (vR[j].value !== vR[j - 1].value) { vstep = { dv: vR[j].value - vR[j - 1].value, dy: vR[j].y - vR[j - 1].y }; break; } }
      if (vstep && vzero) {
        var atTop = ((vzero.y + 2) - pTop3) / Math.abs(vstep.dy) * Math.abs(vstep.dv);
        approx(atTop, F.d, 0.15, F.name + ' ' + W + 'px: vertical ruler reads the building depth at the plan\'s top edge', 'atTop ' + atTop.toFixed(2));
      }
      // numbers increase upward: the smallest screen y has the largest value
      check(vR[0].value > vR[vR.length - 1].value, F.name + ' ' + W + 'px: vertical ruler values increase upward');
    } else {
      check(false, F.name + ' ' + W + 'px: vertical ruler has major labels', 'got ' + vR.length);
    }
    // --- fresh fit: the whole plan + furniture inside the viewport ---
    var allX = [], allY = [];
    polys.forEach(function (p) { p.forEach(function (q) { allX.push(SX(q[0])); allY.push(SY(q[1])); }); });
    bubbles.forEach(function (b) { allX.push(SX(b.cx - 0.3), SX(b.cx + 0.3)); allY.push(SY(b.cy - 0.3), SY(b.cy + 0.3)); });
    if (dims) dims.lines.forEach(function (l) { allX.push(SX(l.x1), SX(l.x2)); allY.push(SY(l.y1), SY(l.y2)); });
    if (dims) dims.texts.forEach(function (t) { allX.push(SX(t.x - 0.5), SX(t.x + 0.5)); allY.push(SY(t.y - 0.2), SY(t.y + 0.2)); });
    if (orig && orig.at) { allX.push(SX(orig.at.x - 0.2), SX(orig.at.x + 1.3)); allY.push(SY(orig.at.y - 1.4), SY(orig.at.y + 0.2)); }
    labels.forEach(function (lb) { var w = lb.name.length * CHAR_W; allX.push(SX(lb.x - w / 2), SX(lb.x + w / 2)); allY.push(SY(lb.y - 0.24), SY(lb.y + 0.06)); });
    var minX = Math.min.apply(null, allX), maxX = Math.max.apply(null, allX);
    var minY = Math.min.apply(null, allY), maxY = Math.max.apply(null, allY);
    check(minX >= -1 && maxX <= W + 1 && minY >= -1 && maxY <= H + 1,
      F.name + ' ' + W + 'px: fresh fit contains the whole plan + rulers furniture',
      'bbox ' + [minX, minY, maxX, maxY].map(function (n) { return Math.round(n); }).join(',') + ' in ' + W + 'x' + H);
    r.handle.destroy();
  });
});

// --- API boundary: model coordinates in, model coordinates out ---
console.log('\n== API boundary (model coordinates) ==');
(function () {
  var floor = data.EXAMPLES[0].storeys[0];
  var lay = engine.generateLayout(floor, data.defaultPrefs());
  // onViewChange reports the model point at the viewport centre.
  var seen = [];
  var svg = fakeSvg(987, 379);
  var h = planview.renderPlan(svg, floor, lay, { interactive: false, controls: false, height: 379,
    onViewChange: function (v) { seen.push(v); } });
  check(seen.length > 0, 'boundary: onViewChange fires on first paint');
  if (seen.length) {
    var v = seen[seen.length - 1];
    // the viewport centre in flipped coords is the centre of the
    // padded fit bounds; the model cy is its negation.
    var vp = viewportOf(svg.innerHTML || '');
    var cxF = (987 / 2 - vp.tx) / vp.k, cyF = (379 / 2 - vp.ty) / vp.k;
    approx(v.cx, cxF, 0.05, 'boundary: onViewChange cx is the model x at the viewport centre', 'got ' + v.cx);
    approx(v.cy, -cyF, 0.05, 'boundary: onViewChange cy is the MODEL y at the viewport centre (negated render y)', 'got ' + v.cy + ' flipped ' + cyF.toFixed(2));
    check(v.cy > 0 && v.cy < 20, 'boundary: onViewChange cy is a sane model y (not a negated render y)', 'cy ' + v.cy);
  }
  // a saved view round-trips in model coordinates.
  var back = [];
  var svg2 = fakeSvg(987, 379);
  var h2 = planview.renderPlan(svg2, floor, lay, { interactive: false, controls: false, height: 379,
    initialView: { ratio: 1, cx: 19.1, cy: 9.45 },
    onViewChange: function (v) { back.push(v); } });
  if (back.length) {
    var b = back[back.length - 1];
    approx(b.cx, 19.1, 0.05, 'boundary: a saved view restores its model cx', 'got ' + b.cx);
    approx(b.cy, 9.45, 0.05, 'boundary: a saved view restores its model cy', 'got ' + b.cy);
  } else {
    check(false, 'boundary: a saved view restores (onViewChange fired)');
  }
  h.destroy(); h2.destroy();
  // onCursorMove reports a model point.
  var cursors = [];
  var svg3 = fakeSvg(987, 379);
  var h3 = planview.renderPlan(svg3, floor, lay, { interactive: true, controls: false, height: 379,
    onCursorMove: function (m) { cursors.push(m); } });
  var vp3 = viewportOf(svg3.innerHTML || '');
  // pointer at screen (400, 200): model = ((400-tx)/k, -((200-ty)/k))
  var px = 400, py = 200;
  var expX = (px - vp3.tx) / vp3.k, expY = -((py - vp3.ty) / vp3.k);
  (svg3._listeners.pointermove || []).forEach(function (fn) {
    fn({ clientX: px, clientY: py, pointerId: null, preventDefault: function () {} });
  });
  check(cursors.length === 1, 'boundary: onCursorMove fires on pointermove', 'got ' + cursors.length);
  if (cursors.length) {
    approx(cursors[0].x, expX, 0.05, 'boundary: onCursorMove x is a model x', 'got ' + cursors[0].x + ' want ' + expX.toFixed(2));
    approx(cursors[0].y, expY, 0.05, 'boundary: onCursorMove y is a MODEL y (not the negated render y)', 'got ' + cursors[0].y + ' want ' + expY.toFixed(2));
  }
  h3.destroy();
  // onColumnDragEnd reports model coordinates (a flipped y here
  // would write a mirrored column into the project overrides).
  var drags = [];
  var svg4 = fakeSvg(987, 379);
  var h4 = planview.renderPlan(svg4, floor, lay, { interactive: true, controls: false, height: 379,
    onColumnDragEnd: function (col, x, y, offWall) { drags.push({ col: col, x: x, y: y, offWall: offWall }); } });
  var colEl = svg4.querySelector('[data-col-id="C1"]');
  check(!!colEl, 'boundary: C1 element exists for the drag test');
  if (colEl) {
    var vp4 = viewportOf(svg4.innerHTML || '');
    // C1 is at model (5.55, 4.95); its screen point:
    var c1sx = 5.55 * vp4.k + vp4.tx, c1sy = -4.95 * vp4.k + vp4.ty;
    // drag it 2 m right and 1 m up in MODEL terms: target model
    // (7.55, 5.95) -> screen (7.55*k+tx, -5.95*k+ty)
    var tSx = 7.55 * vp4.k + vp4.tx, tSy = -5.95 * vp4.k + vp4.ty;
    function fire(listeners, ev) { (listeners || []).forEach(function (fn) { fn(ev); }); }
    fire(svg4._listeners.pointerdown, { clientX: c1sx, clientY: c1sy, pointerId: 1, pointerType: 'mouse', button: 0, target: colEl, preventDefault: function () {} });
    fire(svg4._listeners.pointermove, { clientX: tSx, clientY: tSy, pointerId: 1, pointerType: 'mouse', target: colEl, preventDefault: function () {} });
    fire(svg4._listeners.pointerup, { clientX: tSx, clientY: tSy, pointerId: 1, pointerType: 'mouse', target: colEl, preventDefault: function () {} });
    check(drags.length === 1, 'boundary: onColumnDragEnd fires after a drag', 'got ' + drags.length);
    if (drags.length) {
      check(drags[0].col.id === 'C1', 'boundary: the drag reports the dragged column', 'got ' + drags[0].col.id);
      // the snap pulls the point onto the nearest wall line /
      // intersection, so assert the MODEL quadrant, not the exact
      // point: x near the 7.55 target, y a sane model y (4..14).
      check(Math.abs(drags[0].x - 7.55) < 0.6, 'boundary: onColumnDragEnd x is a model x near the drag target', 'got ' + drags[0].x);
      check(drags[0].y > 4 && drags[0].y < 14, 'boundary: onColumnDragEnd y is a MODEL y (not the negated render y)', 'got ' + drags[0].y);
    }
  }
  h4.destroy();
})();

console.log('\n' + passes.length + ' passed, ' + failures.length + ' failed');
if (failures.length) { console.log('FAILED:'); failures.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }
