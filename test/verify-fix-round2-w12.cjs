#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w12.cjs
 *
 * Follow-up round, Worker 12 (G1 slab / stair / wall selectability,
 * 1 Jan 2027): a click on a slab/room must select that slab, a click
 * on a stair/wall must select that stair/wall — never a beam the
 * cursor is not on.
 *
 * Root cause (proven by probes on the REAL flagship data): see the
 * Part A comment in the body below. In short, pickMemberAt
 * (js/planview.js) consulted room containment only after the 8 px
 * near-member sweep, and the 8 px cap grows in metres as the user
 * zooms out — at the 41% zoom of the live 1 Jan 14:42 re-check it
 * was 0.704 m, so a click at upper-floor room 11's centre picked
 * Beam B17. The fix is three-tier picking in js/planview.js (true
 * shape, then room, then near member).
 *
 * How to run: node test/verify-fix-round2-w12.cjs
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


// --- Worker 12, G1 (1 Jan 2027): slab / stair / wall selectability ---
// ROOT CAUSE (proven by probes on the REAL flagship data, not assumed):
// pickMemberAt (js/planview.js) consulted room containment ONLY as a
// fallback after the 8 px near-member sweep. The sweep measures the
// distance to a beam centreline less the half-width and accepts
// anything within 8 px — a SCREEN-space tolerance that grows in
// metres as the user zooms out (cap = 8/k: 0.25 m at desktop fit,
// 0.70 m at 41% zoom). So a tap at a room's centre lost to any beam
// within that band even though the tap was NOT on the beam — it was
// deep inside the room. Measured pre-fix, driving REAL pointer
// events at every room centroid on the real flagship:
//   fit zoom:  14/16 ground, 19/22 upper rooms pick the slab
//              (ground room 6 -> B13, upper rooms 14/15 -> B10/B1:
//              narrow 0.6 m rooms whose centre is 0.187 m from a
//              beam, inside the 0.29 m cap — whole rooms unpickable)
//   41% zoom:  13/16 ground, 11/22 upper pick the slab — including
//              the LIVE 1 Jan 14:42 finding reproduced exactly:
//              upper-floor room 11's centroid (10.10, 13.72) picks
//              Beam B17 (0.587 m from B17's section, inside the
//              0.704 m cap at 41%). Even TERRACE / V/T centres pick
//              beams at 41%.
// FIX (js/planview.js only, general code path): three-tier picking —
//   1. inside a member's TRUE shape (distance 0 after half-size):
//      column rect / beam section / stair rect+landing / wall
//      half-thickness, ties by column > beam > stair > wall;
//   2. inside a room polygon: the slab (room);
//   3. within the 8 px cap but in no room: the nearest member
//      (keeps taps just outside the building landing on the edge
//      beam/wall they aim at).
// A tap not on a beam is now a room tap. Tier 1 keeps every true
// member tap working: beam midpoints sit inside the beam section
// (B17's midpoint is even inside room 4's polygon on the ground
// floor — tier 1 must precede tier 2 or beams would lose to rooms).
// Two centroids stay non-room by CORRECT geometry, pinned here:
// ground room 6's centroid sits ON B13's true section (the beam
// runs along the L-room's inner edge through its centroid), and
// every upper stairwell centroid sits INSIDE the stair landing
// rect — the stair genuinely occupies the centre of the stairwell.
// (The GROUND stairwell centroid is in the 0.2 m gap between the
// two flights, so it picks its room.) Both rooms are still
// pickable at clear interior points (asserted in Part B).
// Walls: beams run along wall lines, so a wall midpoint ON a beam
// centreline is tier-1 for both and the beam wins by the documented
// specificity priority — a wall is pickable where no beam shares
// its line (10/24 ground, 15/29 upper midpoints). That priority is
// pinned in Part D, not changed.
// What it does NOT prove (live-only, coordinator/parent to confirm
// in the browser at desktop + 390 px): that a real finger/mouse
// tap on the live site opens the slab pop-up — the harness drives
// synthetic pointer events through the real pointer handlers.

function centroid(poly) {
  var a = 0, cx = 0, cy = 0;
  for (var i = 0; i < poly.length; i++) {
    var p = poly[i], q = poly[(i + 1) % poly.length];
    var cr = p[0] * q[1] - q[0] * p[1];
    a += cr; cx += (p[0] + q[0]) * cr; cy += (p[1] + q[1]) * cr;
  }
  a /= 2;
  return a ? { x: cx / (6 * a), y: cy / (6 * a) } : { x: poly[0][0], y: poly[0][1] };
}
function inPoly(x, y, poly) {
  var ins = false;
  for (var j = 0; j < poly.length; j++) {
    var c = poly[j], d = poly[(j + 1) % poly.length];
    if ((c[1] > y) !== (d[1] > y)) {
      var xi = c[0] + (y - c[1]) * (d[0] - c[0]) / (d[1] - c[1]);
      if (xi > x) ins = !ins;
    }
  }
  return ins;
}
function distSeg(px, py, x1, y1, x2, y2) {
  var dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
  var t = L2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / L2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function fire(svg, type, x, y) {
  var ev = { clientX: x, clientY: y, button: 0, pointerType: 'mouse', pointerId: 1, buttons: 1, preventDefault: function () {} };
  (svg._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
}
// Render one floor with pick-recording callbacks. Returns a tap()
// that drives REAL pointerdown/pointerup through the renderer's
// handlers and reports which callback fired (model coords in).
function renderPick(floor, lay, W, H, zoomOut) {
  var picks = [];
  var svg = makeEl('svg'); svg.clientWidth = W; svg.clientHeight = H;
  var h = planview.renderPlan(svg, floor, lay, {
    controls: false, height: H,
    onRoomClick: function (ri) { picks.push('room:' + ri); },
    onBeamClick: function (b) { picks.push('beam:' + b.id); },
    onColumnClick: function (c) { picks.push('column:' + c.id); },
    onWallClick: function (wi) { picks.push('wall:' + wi); },
    onStairClick: function (i) { picks.push('stair:' + i); },
    onBackgroundClick: function () { picks.push('background'); }
  });
  if (zoomOut) h.zoomAt(W / 2, H / 2, zoomOut);
  var v = h.getView();
  return {
    svg: svg, handle: h, k: v.k,
    tap: function (mx, my) {
      var sx = mx * v.k + v.tx, sy = -my * v.k + v.ty;
      picks.length = 0;
      fire(svg, 'pointerdown', sx, sy);
      fire(svg, 'pointerup', sx, sy);
      return picks[0] || 'NOTHING';
    },
    destroy: function () { h.destroy(); }
  };
}
function flagship(fi) {
  var floor = data.EXAMPLES[0].storeys[fi];
  return { floor: floor, lay: engine.generateLayout(floor, data.defaultPrefs()) };
}
// Centroids that are NOT room taps by correct geometry (tier 1):
// the point sits inside a member's true shape. Pinned with the
// measured reason, not silently skipped.
var CENTROID_EXCEPTIONS = {
  0: { 6: 'beam:B13' }, // room 6 centroid ON B13's section
  1: { 6: 'stair:0' },
  2: { 6: 'stair:0' }
};

// --- Part A: every flagship room centroid picks its slab ---
// Desktop fit (1568x410), phone fit (358x360), and 41% zoom (the
// live 1 Jan 14:42 condition, via zoomAt) — all three floors.
[
  { name: 'desktop fit', W: 1568, H: 410, zoom: null },
  { name: '390px fit', W: 358, H: 360, zoom: null },
  { name: 'desktop 41% zoom', W: 1568, H: 410, zoom: 0.41 }
].forEach(function (view) {
  [0, 1, 2].forEach(function (fi) {
    var f = flagship(fi);
    var r = renderPick(f.floor, f.lay, view.W, view.H, view.zoom);
    f.floor.rooms.forEach(function (room, ri) {
      var c = centroid(room.polygon || []);
      var got = r.tap(c.x, c.y);
      var want = (CENTROID_EXCEPTIONS[fi] && CENTROID_EXCEPTIONS[fi][ri]) || ('room:' + ri);
      check(got === want, 'A floor ' + fi + ' ' + view.name + ': room ' + ri + ' (' + (room.name || 'Unlabelled') + ') centroid (' + c.x.toFixed(2) + ',' + c.y.toFixed(2) + ') picks ' + want,
        'got ' + got + ' (cap ' + (8 / r.k).toFixed(3) + ' m)');
    });
    r.destroy();
  });
});
// The live finding, named: upper-floor room 11's centroid at 41%
// zoom used to pick Beam B17 (0.587 m from B17's section, inside
// the 0.704 m cap). It must pick its own slab now.
[1, 2].forEach(function (fi) {
  var f = flagship(fi);
  var r = renderPick(f.floor, f.lay, 1568, 410, 0.41);
  var c = centroid(f.floor.rooms[11].polygon || []);
  var got = r.tap(c.x, c.y);
  check(got === 'room:11', 'A floor ' + fi + ' 41% zoom: room 11 centroid (' + c.x.toFixed(2) + ',' + c.y.toFixed(2) + ') picks its slab, NOT Beam B17', 'got ' + got);
  r.destroy();
});

// --- Part B: the exception rooms are still pickable (clear points) ---
// Ground room 6 (L-room) and every stairwell have clear interior
// points away from beams/flights; a tap there must pick the room.
[
  { fi: 0, ri: 6, x: 21.15, y: 5.40 },
  { fi: 0, ri: 7, x: 17.95, y: 5.40 },
  { fi: 1, ri: 6, x: 17.95, y: 8.00 },
  { fi: 2, ri: 6, x: 17.95, y: 8.00 }
].forEach(function (t) {
  var f = flagship(t.fi);
  var r = renderPick(f.floor, f.lay, 1568, 410, null);
  var got = r.tap(t.x, t.y);
  check(got === 'room:' + t.ri, 'B floor ' + t.fi + ' room ' + t.ri + ' clear interior point (' + t.x + ',' + t.y + ') picks the slab', 'got ' + got);
  r.destroy();
});

// --- Part C: stair flight + landing taps select the stair ---
[0, 1, 2].forEach(function (fi) {
  var f = flagship(fi);
  [{ name: 'desktop fit', W: 1568, H: 410 }, { name: '390px fit', W: 358, H: 360 }].forEach(function (view) {
    var r = renderPick(f.floor, f.lay, view.W, view.H, null);
    (f.floor.stairs || []).forEach(function (fl, i) {
      var got = r.tap((fl.x0 + fl.x1) / 2, (fl.y0 + fl.y1) / 2);
      check(got === 'stair:' + i, 'C floor ' + fi + ' ' + view.name + ': stair flight ' + i + ' centre picks the stair', 'got ' + got);
    });
    // Landing: scan the stairwell polygon for a point inside
    // neither flight rect that picks the stair — the landing.
    var stairRoom = f.floor.rooms.filter(function (rm) { return (rm.name || '') === 'STAIRWELL'; })[0];
    var landFound = null;
    if (stairRoom) {
      var xs = stairRoom.polygon.map(function (p) { return p[0]; }), ys = stairRoom.polygon.map(function (p) { return p[1]; });
      outer: for (var x = Math.min.apply(null, xs) + 0.1; x < Math.max.apply(null, xs); x += 0.2) {
        for (var y = Math.min.apply(null, ys) + 0.1; y < Math.max.apply(null, ys); y += 0.2) {
          if (!inPoly(x, y, stairRoom.polygon)) continue;
          var inFlight = (f.floor.stairs || []).some(function (fl) { return x >= fl.x0 && x <= fl.x1 && y >= fl.y0 && y <= fl.y1; });
          if (inFlight) continue;
          if (r.tap(x, y).indexOf('stair:') === 0) { landFound = [x.toFixed(2), y.toFixed(2)]; break outer; }
        }
      }
    }
    check(!!landFound, 'C floor ' + fi + ' ' + view.name + ': a landing tap inside the stairwell (outside both flights) picks the stair', 'landing point ' + (landFound ? landFound.join(',') : 'NONE FOUND'));
    r.destroy();
  });
});

// --- Part D: wall taps select the wall where no beam shares its line ---
// A wall midpoint ON a beam centreline is tier-1 for both — the
// beam wins by the documented specificity priority (pinned, not a
// bug: beams are generated along wall lines). A wall midpoint with
// no beam on its line must pick the wall.
[0, 1, 2].forEach(function (fi) {
  var f = flagship(fi);
  var r = renderPick(f.floor, f.lay, 1568, 410, null);
  (f.floor.walls || []).forEach(function (w, wi) {
    var len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (len < 2) return;
    var mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
    var onBeam = null, onD = 1e9;
    (f.lay.beams || []).forEach(function (b) {
      // Tier 1 needs the beam's TRUE section to contain the point:
      // centreline distance <= the 225 mm half-width. A beam merely
      // near the line (excess > 0) loses to the wall's own tier 1.
      var d = distSeg(mx, my, b.x1, b.y1, b.x2, b.y2);
      if (d <= 0.1125 + 1e-9 && d < onD) { onD = d; onBeam = b.id; }
    });
    var got = r.tap(mx, my);
    if (onBeam) {
      check(got === 'beam:' + onBeam, 'D floor ' + fi + ': wall ' + wi + ' midpoint (' + mx.toFixed(2) + ',' + my.toFixed(2) + ') picks beam ' + onBeam + ' (beam runs on the wall line)', 'got ' + got);
    } else {
      // The drawing carries overlapping wall lines on one line
      // (face pairs), so the pick may be an earlier duplicate
      // index: assert the KIND (wall) and that the picked wall's
      // own segment contains the tap point.
      var widx = got.indexOf('wall:') === 0 ? parseInt(got.slice(5), 10) : -1;
      var okWall = widx >= 0 && distSeg(mx, my, f.floor.walls[widx].x1, f.floor.walls[widx].y1, f.floor.walls[widx].x2, f.floor.walls[widx].y2) <= 0.075;
      check(okWall, 'D floor ' + fi + ': wall ' + wi + ' midpoint (' + mx.toFixed(2) + ',' + my.toFixed(2) + ') picks a wall on that line', 'got ' + got);
    }
  });
  r.destroy();
  // Ground floor again at 390 px (same geometry, larger cap).
  if (fi === 0) {
    var r2 = renderPick(f.floor, f.lay, 358, 360, null);
    (f.floor.walls || []).forEach(function (w, wi) {
      var len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      if (len < 2) return;
      var mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
      var onBeam = null, onD = 1e9;
      (f.lay.beams || []).forEach(function (b) {
        var d = distSeg(mx, my, b.x1, b.y1, b.x2, b.y2);
        if (d <= 0.1125 + 1e-9 && d < onD) { onD = d; onBeam = b.id; }
      });
      var got = r2.tap(mx, my);
      if (onBeam) {
        check(got === 'beam:' + onBeam, 'D floor 0 390px: wall ' + wi + ' midpoint picks beam ' + onBeam + ' (beam runs on the wall line)', 'got ' + got);
      } else {
        var widx2 = got.indexOf('wall:') === 0 ? parseInt(got.slice(5), 10) : -1;
        var okWall2 = widx2 >= 0 && distSeg(mx, my, f.floor.walls[widx2].x1, f.floor.walls[widx2].y1, f.floor.walls[widx2].x2, f.floor.walls[widx2].y2) <= 0.075;
        check(okWall2, 'D floor 0 390px: wall ' + wi + ' midpoint picks a wall on that line', 'got ' + got);
      }
    });
    r2.destroy();
  }
});

// --- Part E: beams + columns still pick exactly (no regression) ---
[0, 1, 2].forEach(function (fi) {
  var f = flagship(fi);
  var r = renderPick(f.floor, f.lay, 1568, 410, null);
  (f.lay.beams || []).forEach(function (b) {
    var got = r.tap((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2);
    check(got === 'beam:' + b.id, 'E floor ' + fi + ': beam ' + b.id + ' midpoint picks the beam', 'got ' + got);
  });
  (f.lay.columns || []).forEach(function (c) {
    var got = r.tap(c.x, c.y);
    check(got === 'column:' + c.id, 'E floor ' + fi + ': column ' + c.id + ' centre picks the column', 'got ' + got);
  });
  r.destroy();
});

// --- Part F: tier 3 (near, outside any room) + background ---
[0, 1, 2].forEach(function (fi) {
  var f = flagship(fi);
  var r = renderPick(f.floor, f.lay, 1568, 410, null);
  // Lowest horizontal edge beam, tapped 0.3 m outside the building:
  // in no room, within the cap -> the beam (tier 3 preserved).
  var edge = null;
  (f.lay.beams || []).forEach(function (b) {
    if (b.y1 === b.y2 && (!edge || b.y1 < edge.y1)) edge = b;
  });
  var mx = (edge.x1 + edge.x2) / 2, my = edge.y1 - 0.3;
  var inRoom = f.floor.rooms.some(function (rm) { return inPoly(mx, my, rm.polygon || []); });
  check(!inRoom, 'F floor ' + fi + ': tier-3 probe point (' + mx.toFixed(2) + ',' + my.toFixed(2) + ') is outside every room', 'inside a room — probe invalid');
  var got = r.tap(mx, my);
  check(got === 'beam:' + edge.id, 'F floor ' + fi + ': tap 0.3 m outside the building near edge beam ' + edge.id + ' picks the beam (tier 3)', 'got ' + got);
  // Background: far from the building, nothing near.
  var gotBg = r.tap(0, 0);
  check(gotBg === 'background', 'F floor ' + fi + ': tap at (0,0), far from the building, picks background', 'got ' + gotBg);
  r.destroy();
});

// --- Part G: the deliberate behaviour change, pinned ---
// A tap just OFF a member but INSIDE a room is now a room tap
// (tier 2 beats tier 3). Pre-fix these picked the member.
[0, 1, 2].forEach(function (fi) {
  var f = flagship(fi);
  var r = renderPick(f.floor, f.lay, 1568, 410, null);
  // 0.15 m off a column centre, inside a room, clear of beams.
  var colPt = null;
  var OFFS = [[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3]];
  (f.lay.columns || []).some(function (c) {
    return OFFS.some(function (o) {
      var px = +(c.x + o[0]).toFixed(2), py = +(c.y + o[1]).toFixed(2);
      var roomIdx = -1;
      f.floor.rooms.forEach(function (rm, ri) { if (roomIdx === -1 && inPoly(px, py, rm.polygon || [])) roomIdx = ri; });
      if (roomIdx === -1) return false;
      var nb = 1e9;
      (f.lay.beams || []).forEach(function (b) { var d = Math.max(0, distSeg(px, py, b.x1, b.y1, b.x2, b.y2) - 0.1125); if (d < nb) nb = d; });
      if (nb < 0.05) return false;
      colPt = { x: px, y: py, room: roomIdx, col: c.id };
      return true;
    });
  });
  check(!!colPt, 'G floor ' + fi + ': found a probe point 0.3 m diagonally off a column inside a room', 'no such point — probe invalid');
  if (colPt) {
    var got = r.tap(colPt.x, colPt.y);
    check(got === 'room:' + colPt.room, 'G floor ' + fi + ': tap 0.3 m diagonally off column ' + colPt.col + ' inside room ' + colPt.room + ' picks the slab, not the column', 'got ' + got);
  }
  // 0.2 m off a beam centreline, inside a room, clear of columns.
  var beamPt = null;
  (f.lay.beams || []).some(function (b) {
    if (b.y1 !== b.y2) return false; // horizontal beams only
    var px = (b.x1 + b.x2) / 2, py = b.y1 + 0.2;
    var roomIdx = -1;
    f.floor.rooms.forEach(function (rm, ri) { if (roomIdx === -1 && inPoly(px, py, rm.polygon || [])) roomIdx = ri; });
    if (roomIdx === -1) return false;
    var nc = 1e9;
    (f.lay.columns || []).forEach(function (c) { var d = Math.hypot(px - c.x, py - c.y) - 0.16; if (d < nc) nc = d; });
    if (nc < 0.3) return false;
    beamPt = { x: px, y: py, room: roomIdx, beam: b.id };
    return true;
  });
  check(!!beamPt, 'G floor ' + fi + ': found a probe point 0.2 m off a beam inside a room', 'no such point — probe invalid');
  if (beamPt) {
    var got2 = r.tap(beamPt.x, beamPt.y);
    check(got2 === 'room:' + beamPt.room, 'G floor ' + fi + ': tap 0.2 m off beam ' + beamPt.beam + ' inside room ' + beamPt.room + ' picks the slab, not the beam', 'got ' + got2);
  }
  r.destroy();
});

// --- Part H: GENERALITY — the same picking on NON-flagship projects ---
// H1: a synthetic 24 x 10 m hall with a 1.4 x 0.6 m nib room on its
// south edge (the same geometry class as flagship rooms 14/15: the
// nib centre is 0.187 m from its edge beam's section). Test-only
// data, never shipped as an example.
var SYN_HALL = {
  name: 'Ground floor', level: 0, height: 3.0,
  walls: [
    { x1: 0, y1: 0, x2: 24, y2: 0 }, { x1: 24, y1: 0, x2: 24, y2: 10 },
    { x1: 24, y1: 10, x2: 0, y2: 10 }, { x1: 0, y1: 10, x2: 0, y2: 0 },
    { x1: 6, y1: 0, x2: 6, y2: 10 }, { x1: 12, y1: 0, x2: 12, y2: 10 }, { x1: 18, y1: 0, x2: 18, y2: 10 }
  ],
  rooms: [
    { name: 'Nib', type: 'Store', polygon: [[22.6, 0], [24, 0], [24, 0.6], [22.6, 0.6]], labelAt: [23.3, 0.3] },
    { name: 'Hall', type: 'Sitting Room', polygon: [[0, 0], [24, 0], [24, 10], [0, 10]], labelAt: [12, 5] }
  ],
  stairs: []
};
var SYN_HALL_LAY = engine.generateLayout(SYN_HALL, data.defaultPrefs());
[{ name: 'desktop fit', W: 1568, H: 410, zoom: null },
 { name: '390px fit', W: 358, H: 360, zoom: null },
 { name: '390px 41% zoom', W: 358, H: 360, zoom: 0.41 }].forEach(function (view) {
  var r = renderPick(SYN_HALL, SYN_HALL_LAY, view.W, view.H, view.zoom);
  var gotNib = r.tap(23.3, 0.3);
  check(gotNib === 'room:0', 'H hall ' + view.name + ': nib-room centre (23.3,0.3) picks its slab, not the edge beam', 'got ' + gotNib + ' (cap ' + (8 / r.k).toFixed(3) + ' m)');
  var gotHall = r.tap(9, 5);
  check(gotHall === 'room:1', 'H hall ' + view.name + ': hall interior point (9,5) picks its slab', 'got ' + gotHall);
  r.destroy();
});
// H2: the stamp-success synthetic 6 x 4 m single-room project
// (verify-design-ui.cjs Stage D): one room, 4 columns, 4 beams.
var SYN_CLEAN = {
  name: 'Ground floor', level: 0, height: 3.0,
  walls: [
    { x1: 0, y1: 0, x2: 6, y2: 0 }, { x1: 6, y1: 0, x2: 6, y2: 4 },
    { x1: 6, y1: 4, x2: 0, y2: 4 }, { x1: 0, y1: 4, x2: 0, y2: 0 }
  ],
  rooms: [{ name: 'Room', type: 'Sitting Room', polygon: [[0, 0], [6, 0], [6, 4], [0, 4]], labelAt: [3, 2] }],
  stairs: []
};
var SYN_CLEAN_LAY = engine.generateLayout(SYN_CLEAN, data.defaultPrefs());
[{ name: 'desktop fit', W: 1568, H: 410, zoom: null },
 { name: '390px fit', W: 358, H: 360, zoom: null },
 { name: 'desktop 41% zoom', W: 1568, H: 410, zoom: 0.41 }].forEach(function (view) {
  var r = renderPick(SYN_CLEAN, SYN_CLEAN_LAY, view.W, view.H, view.zoom);
  var got = r.tap(3, 2);
  check(got === 'room:0', 'H clean ' + view.name + ': 6x4 m room centre (3,2) picks its slab', 'got ' + got);
  r.destroy();
});
(function () {
  var r = renderPick(SYN_CLEAN, SYN_CLEAN_LAY, 1568, 410, null);
  (SYN_CLEAN_LAY.beams || []).forEach(function (b) {
    var got = r.tap((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2);
    check(got === 'beam:' + b.id, 'H clean: beam ' + b.id + ' midpoint picks the beam', 'got ' + got);
  });
  (SYN_CLEAN_LAY.columns || []).forEach(function (c) {
    var got = r.tap(c.x, c.y);
    check(got === 'column:' + c.id, 'H clean: column ' + c.id + ' centre picks the column', 'got ' + got);
  });
  r.destroy();
})();

console.log('\n' + passes.length + ' passed, ' + failures.length + ' failed');
if (failures.length) { console.log('FAILED:'); failures.forEach(function (f) { console.log('  - ' + f); }); process.exit(1); }
