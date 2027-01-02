#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-frame.mjs
 *
 * Node harness (no DOM — a minimal stub stands in for the browser).
 * Loads js/frame3d.js + the engine + sample data, renders the 3D frame
 * for the flagship example (the owner's real drawing, live-path
 * geometry) in every preset, and asserts the frame actually DRAWS:
 * polygons with real, non-degenerate points spanning the canvas.
 * Exit non-zero on any mismatch.
 *
 * How to run:
 *   node test/verify-frame.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Why this test exists (31 Dec 2026): the frame view shipped empty on
 * uploaded projects — toolbar, legend and inspector all present, canvas
 * blank light-grey, no error. Cause: render() built each polygon with
 * `f.pts3.map(project3)`, but Array.map calls its callback as
 * (value, index, array), so project3 received the corner array as x,
 * the index as y and the whole corner list as z; every coordinate came
 * out NaN, fmt() silently turned NaN into '0', and every polygon
 * collapsed to the single point 0,0 — zero-area, invisible, no
 * exception anywhere. Every earlier check counted <polygon> elements
 * and never looked at the points, so 711 invisible polygons passed.
 * This test asserts the POINTS: no degenerate polygon, and a bounding
 * box that actually spans the canvas, in Isometric, Front and Side.
 * (There is no Top preset in this tree — only Iso / Front / Side.)
 *
 * Counts asserted (flagship, live-path geometry):
 *   iso: 744 polygons (columns + beams + slabs + stairs + ghosts),
 *     NO column hit lines — the 28px invisible hit lines are gone
 *     (Defect 1, 3D click-to-inspect, 1 Jan 2027: drawn on top of
 *     every face, they blanketed nearby beams/slabs with the
 *     column, so a beam tap opened a column; picking is geometric
 *     now — the screen polygons recorded at render time), stair-top
 *     fill #93C5FD and
 *     slab-top fill #E5E7EB present, column navy #0F172A present,
 *     beam cobalt #00497F present (Stage 1: beams are cobalt, not grey). NOTE: the old (offline-band) geometry
 *     rendered 711 iso / 237 front / 237 side; the live-path geometry
 *     renders 714 / 238 / 238 — same columns, beams, stairs and slabs,
 *     only which column faces are coplanar/hidden shifts by 0.01–0.03 m
 *     (navy 147 -> 144, blue 173 -> 176, ghosts 63 -> 66).
 *     The 31 Dec cleanup corner fix restored the ground north-east
 *     beam (91 beams, was 90): iso 714 -> 717 (+3 faces of one beam),
 *     front/side 238 -> 239 (+1 face each).
 *     The 31 Dec stairwell cut splits each slab plate into 4 strips
 *     around the stairwell opening: iso 717 -> 744 (+9 per floor),
 *     front/side 239 -> 248 (+3 per floor), slab tops 3 -> 12.
 *   front / side: 248 polygons each (top faces hidden by design),
 *     no stair-top or slab-top fills.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const frame3d = require(join(ROOT, 'js', 'frame3d.js'));
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));

/* --- minimal DOM stub: just enough for frame3d.js -------------------- */
class El {
  constructor(tag, ns) {
    this.tagName = (tag || 'div').toUpperCase();
    this.namespaceURI = ns || null;
    this.children = [];
    this.attributes = {};
    this.style = {};
    this._innerHTML = '';
    this.textContent = '';
    this.className = '';
    this.id = '';
    this.clientWidth = 0;
    this.listeners = {};
    this.parentNode = null;
    this._synth = null;
  }
  set innerHTML(v) {
    this._innerHTML = String(v);
    this.children = [];
    if (String(v).includes('a2s-legend')) {
      const c = new El('div');
      c._innerHTML = String(v);
      this.children.push(c);
    }
  }
  get innerHTML() { return this._innerHTML; }
  get firstChild() { return this.children[0] || null; }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
    if (k === 'id') this.id = String(v);
    if (k === 'class') this.className = String(v);
  }
  getAttribute(k) { return this.attributes[k] != null ? this.attributes[k] : null; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) {
    const a = this.listeners[t] || [];
    const i = a.indexOf(fn);
    if (i >= 0) a.splice(i, 1);
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  querySelectorAll(sel) {
    const out = [];
    if (this._innerHTML && this._innerHTML.includes('data-preset')) {
      // Memoise the synthesised buttons: renderFrame attaches its
      // listeners to THESE objects, so later queries must return the
      // same instances or clicks do nothing.
      if (!this._synth) {
        this._synth = [];
        for (const m of this._innerHTML.matchAll(/data-preset="([^"]+)"/g)) {
          const b = new El('button');
          b.setAttribute('data-preset', m[1]);
          b.setAttribute('aria-pressed', 'false');
          this._synth.push(b);
        }
        const za = new El('span');
        za.className = 'a2s-zoom-readout';
        this._synth.push(za);
        for (const act of ['zoom-in', 'zoom-out', 'reset']) {
          const b = new El('button');
          b.setAttribute('data-act', act);
          this._synth.push(b);
        }
      }
      for (const b of this._synth) if (matches(b, sel)) out.push(b);
    }
    const walk = (el) => {
      for (const c of el.children) { if (matches(c, sel)) out.push(c); walk(c); }
    };
    walk(this);
    return out;
  }
}
function matches(el, sel) {
  sel = sel.trim();
  if (sel.startsWith('.')) return (el.className || '').split(' ').includes(sel.slice(1));
  if (sel.startsWith('[data-preset]')) return el.getAttribute('data-preset') != null;
  if (sel.startsWith('[data-act=')) return el.getAttribute('data-act') === sel.match(/"([^"]+)"/)[1];
  if (sel === '.a2s-zoom-readout') return (el.className || '').includes('a2s-zoom-readout');
  return false;
}
const headEl = new El('head');
globalThis.document = {
  createElement: (t) => new El(t),
  createElementNS: (ns, t) => new El(t, ns),
  getElementById: () => null,
  head: headEl,
};
globalThis.window = globalThis;
globalThis.requestAnimationFrame = undefined;

/* --- checks ------------------------------------------------------------ */
const failures = [];
function check(cond, msg) {
  if (cond) console.log('  PASS  ' + msg);
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + expected + ', got ' + actual + ')');
}

function analyseSvg(svgHtml) {
  const polys = [...svgHtml.matchAll(/<polygon points="([^"]+)" fill="([^"]*)"/g)];
  let degen = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const byFill = {};
  for (const [, pts, fill] of polys) {
    byFill[fill] = (byFill[fill] || 0) + 1;
    const nums = pts.split(/[\s,]+/).map(Number);
    const xs = [], ys = [];
    for (let i = 0; i + 1 < nums.length; i += 2) { xs.push(nums[i]); ys.push(nums[i + 1]); }
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    // A degenerate polygon is a point: under half a pixel in both dims.
    if (w < 0.5 && h < 0.5) degen++;
    minX = Math.min(minX, ...xs); maxX = Math.max(maxX, ...xs);
    minY = Math.min(minY, ...ys); maxY = Math.max(maxY, ...ys);
  }
  const lines = (svgHtml.match(/<line/g) || []).length;
  // Hit lines only (class a2s-f3-col): the 3D origin axes are
  // <line> elements too (Stage 3 Item 1) and must not count here.
  const hitLines = (svgHtml.match(/<line[^>]*class="a2s-f3-col"/g) || []).length;
  // The 3D origin marker (Defect 1): its circle must sit at a real
  // canvas position — a poisoned fit collapses it to (0, 0).
  const originM = svgHtml.match(/<circle[^>]*cx="([^"]+)" cy="([^"]+)"/);
  const origin = originM ? [Number(originM[1]), Number(originM[2])] : null;
  // Column faces only (the fit target, Frame audit #1): the members
  // must fill the canvas even when a stray wall + its slab span far
  // beyond them — the fit is member-based, so the column bbox is
  // the honest measure of whether the model fills the view.
  // visColBbox counts only points inside the 800 x 560 canvas: a
  // far stray cluster is pruned from the draw since fix round 3 W1
  // (2 Jan 2027, A2 — drawn == fitted), so the all-columns bbox no
  // longer spans it; the visible columns are the building, and they
  // must fill the view.
  const colPolys = [...svgHtml.matchAll(/<polygon points="([^"]+)"[^>]*class="a2s-f3-col"/g)];
  let cMinX = Infinity, cMinY = Infinity, cMaxX = -Infinity, cMaxY = -Infinity;
  let vMinX = Infinity, vMinY = Infinity, vMaxX = -Infinity, vMaxY = -Infinity;
  for (const [, pts] of colPolys) {
    const nums = pts.split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const px = nums[i], py = nums[i + 1];
      cMinX = Math.min(cMinX, px); cMaxX = Math.max(cMaxX, px);
      cMinY = Math.min(cMinY, py); cMaxY = Math.max(cMaxY, py);
      if (px >= 0 && px <= 800 && py >= 0 && py <= 560) {
        vMinX = Math.min(vMinX, px); vMaxX = Math.max(vMaxX, px);
        vMinY = Math.min(vMinY, py); vMaxY = Math.max(vMaxY, py);
      }
    }
  }
  return {
    total: polys.length, degen, byFill, lines, hitLines, origin,
    bboxW: maxX - minX, bboxH: maxY - minY,
    bbox: [minX, minY, maxX, maxY].map((n) => Math.round(n * 10) / 10),
    colCount: colPolys.length,
    colBboxW: colPolys.length ? cMaxX - cMinX : 0,
    colBboxH: colPolys.length ? cMaxY - cMinY : 0,
    visColBboxW: vMinX === Infinity ? 0 : vMaxX - vMinX,
    visColBboxH: vMinY === Infinity ? 0 : vMaxY - vMinY,
  };
}

function renderPreset(project, layouts, preset) {
  const host = new El('div');
  host.clientWidth = 800;
  frame3d.renderFrame(host, project, layouts, {});
  if (preset !== 'iso') {
    const toolbar = host.children.find((c) => (c.className || '').includes('a2s-frame-toolbar'));
    const btn = toolbar.querySelectorAll('[data-preset]')
      .find((x) => x.getAttribute('data-preset') === preset);
    check(!!btn, preset + ': preset button exists');
    (btn.listeners.click || []).forEach((fn) => fn());
  }
  const svg = host.children.find((c) => c.tagName === 'SVG');
  check(!!svg, preset + ': an SVG canvas is rendered');
  return analyseSvg(svg ? svg.innerHTML : '');
}

/* --- flagship (uploaded flagship layout: the live-path geometry) ------ */
{
  console.log('\n== flagship frame (apartment-3storey, live-path geometry) ==');
  const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  check(!!flagship, 'flagship example exists');
  const project = { id: 'apartment-3storey', name: flagship.name, storeys: flagship.storeys, prefs: data.defaultPrefs(), overrides: {} };
  const layouts = engine.checkContinuity(project.storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));
  const totalCols = layouts.reduce((s, l) => s + (l.columns || []).length, 0);
  eq(totalCols, 74, 'flagship layouts carry 74 columns (22 + 26 + 26)');

  const iso = renderPreset(project, layouts, 'iso');
  console.log('  iso: ' + iso.total + ' polygons, ' + iso.degen + ' degenerate, bbox ' +
    JSON.stringify(iso.bbox) + ', hit lines ' + iso.lines);
  console.log('  iso fills: ' + JSON.stringify(iso.byFill));
  eq(iso.total, 744, 'iso: 744 polygons');
  eq(iso.degen, 0, 'iso: no degenerate (zero-area) polygon — the 31 Dec blank-canvas bug');
  check(iso.bboxW > 400 && iso.bboxH > 400,
    'iso: frame spans the canvas (bbox ' + Math.round(iso.bboxW) + ' x ' + Math.round(iso.bboxH) + ' px of 800 x 560)');
  eq(iso.hitLines, 0, 'iso: no invisible hit lines (Defect 1 — the 28px lines blanketed nearby beams/slabs with the column; picking is geometric now)');
  check((iso.byFill['#93C5FD'] || 0) > 0, 'iso: stair flights draw (stair-top fill #93C5FD present, ' + (iso.byFill['#93C5FD'] || 0) + ')');
  check((iso.byFill['#E5E7EB'] || 0) === 12, 'iso: four slab-top strips per floor around the stairwell opening (fill #E5E7EB x12, got ' + (iso.byFill['#E5E7EB'] || 0) + ')');
  check((iso.byFill['#0F172A'] || 0) > 0, 'iso: columns draw (navy fill #0F172A present, ' + (iso.byFill['#0F172A'] || 0) + ')');
  check((iso.byFill['#00497F'] || 0) > 0, 'iso: beams draw (cobalt fill #00497F present, ' + (iso.byFill['#00497F'] || 0) + ')');
  // Stage 3 Item 1 — the 3D origin: the same reference point as
  // the 2D plan (ground floor A/1, z = 0), labelled, on top.
  const isoSvg = (function () { const h = new El('div'); h.clientWidth = 800; frame3d.renderFrame(h, project, layouts, {}); const s = h.children.find((c) => c.tagName === 'SVG'); return s ? s.innerHTML : ''; })();
  check(isoSvg.indexOf('a2s-f3-origin') !== -1 && isoSvg.indexOf('Origin (0, 0, 0)') !== -1, 'iso: 3D origin marker present with the "Origin (0, 0, 0)" label');
  check(isoSvg.indexOf('Origin (0, 0, 0)') > isoSvg.lastIndexOf('a2s-f3-col'), 'iso: 3D origin draws on top of the members (after the columns)');

  const front = renderPreset(project, layouts, 'front');
  console.log('  front: ' + front.total + ' polygons, ' + front.degen + ' degenerate, bbox ' + JSON.stringify(front.bbox));
  eq(front.total, 248, 'front: 248 polygons (top faces hidden by design)');
  eq(front.degen, 0, 'front: no degenerate polygon');
  check(front.bboxW > 400 && front.bboxH > 100,
    'front: frame spans the canvas (bbox ' + Math.round(front.bboxW) + ' x ' + Math.round(front.bboxH) + ' px)');
  check((front.byFill['#0F172A'] || 0) > 0, 'front: columns draw (navy present)');
  check((front.byFill['#00497F'] || 0) > 0, 'front: beams draw (cobalt present)');
  check(!front.byFill['#93C5FD'] && !front.byFill['#E5E7EB'],
    'front: no top faces (no stair-top / slab-top fills)');

  const side = renderPreset(project, layouts, 'side');
  console.log('  side: ' + side.total + ' polygons, ' + side.degen + ' degenerate, bbox ' + JSON.stringify(side.bbox));
  eq(side.total, 248, 'side: 248 polygons (top faces hidden by design)');
  eq(side.degen, 0, 'side: no degenerate polygon');
  check(side.bboxW > 400 && side.bboxH > 400,
    'side: frame spans the canvas (bbox ' + Math.round(side.bboxW) + ' x ' + Math.round(side.bboxH) + ' px)');
  check((side.byFill['#0F172A'] || 0) > 0, 'side: columns draw (navy present)');
  check((side.byFill['#00497F'] || 0) > 0, 'side: beams draw (cobalt present)');
}

/* --- Defect 1 (3D click-to-inspect, 1 Jan 2027) ------------------------ */
/* Root cause: the old tap handler read e.target.closest('[data-col-id]'),
 * but the pointerdown handler calls svg.setPointerCapture, which
 * retargets every later pointer event to the svg itself — so on
 * pointerup e.target is ALWAYS the svg, closest() finds nothing, and
 * every tap fell through to onBackgroundClick: clicking a member did
 * nothing. The harness never caught it — this stub (like jsdom) does
 * not implement pointer capture, so synthetic events kept their
 * dispatched target. These tests dispatch pointerdown/pointerup with
 * target = the SVG ITSELF (what a real browser delivers after
 * capture) at a member's real screen position, read off the rendered
 * polygons, and assert the callback for THAT member of the CORRECT
 * type fires. On unfixed code every one of these fails (background).
 * The stub still cannot reproduce real pointer-capture retargeting
 * or compatibility-click suppression — the live-browser re-check
 * must confirm the tap opens the pop-up on the live site. */
{
  console.log('\n== geometric picking (Defect 1: 3D click-to-inspect) ==');
  const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  const project = { id: 'apartment-3storey', name: flagship.name, storeys: flagship.storeys, prefs: data.defaultPrefs(), overrides: {} };
  const layouts = engine.checkContinuity(project.storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));
  const calls = [];
  const host = new El('div');
  host.clientWidth = 800;
  frame3d.renderFrame(host, project, layouts, {
    onColumnClick: (col, fi) => calls.push({ kind: 'column', id: col.id, fi }),
    onBeamClick: (bm, fi) => calls.push({ kind: 'beam', id: bm.id, fi }),
    onSlabClick: (info) => calls.push({ kind: 'slab', fi: info.floorIdx, strip: info.strip, x: info.x, y: info.y }),
    onStairClick: (info) => calls.push({ kind: 'stair', fi: info.floorIdx, flightIdx: info.flightIdx }),
    onBackgroundClick: () => calls.push({ kind: 'background' }),
  });
  const svg = host.children.find((c) => c.tagName === 'SVG');
  function parsePolys(html) {
    const out = [];
    for (const m of html.matchAll(/<polygon ([^>]*)\/>/g)) {
      const tag = m[1];
      const ptsM = /points="([^"]+)"/.exec(tag);
      if (!ptsM) continue;
      const nums = ptsM[1].split(/[\s,]+/).map(Number);
      const pts = [];
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
      const fill = (/fill="([^"]*)"/.exec(tag) || [])[1] || '';
      const stroke = (/stroke="([^"]*)"/.exec(tag) || [])[1] || '';
      const sw = (/stroke-width="([^"]*)"/.exec(tag) || [])[1] || '';
      const colId = (/data-col-id="([^"]*)"/.exec(tag) || [])[1] || null;
      const beamId = (/data-beam-id="([^"]*)"/.exec(tag) || [])[1] || null;
      const floor = Number((/data-floor="([^"]*)"/.exec(tag) || [])[1]);
      const ghost = tag.indexOf('data-ghost') !== -1;
      let cx = 0, cy = 0;
      pts.forEach((p) => { cx += p[0] / pts.length; cy += p[1] / pts.length; });
      out.push({ pts, fill, stroke, sw, colId, beamId, floor, ghost, cx, cy });
    }
    return out;
  }
  function kindOf(p) {
    if (p.colId) return 'column';
    if (p.beamId) return 'beam';
    if (p.fill === '#E5E7EB' || p.fill === '#CBD5E1') return 'slab';
    if (p.fill === '#93C5FD' || p.fill === '#2563EB') return 'stair';
    return 'other';
  }
  function inPoly(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if ((yi > y) !== (yj > y)) { const xInt = xi + (y - yi) * (xj - xi) / (yj - yi); if (xInt > x) inside = !inside; }
    }
    return inside;
  }
  // The pick the production code must make: the LAST non-ghost face
  // in draw order whose polygon contains the point (faces draw far
  // first, so the last containing face is the nearest).
  function predictedWinner(polys, x, y) {
    let w = null;
    for (const p of polys) {
      if (p.ghost || kindOf(p) === 'other') continue;
      if (inPoly(x, y, p.pts)) w = p;
    }
    return w;
  }
  // Dispatch a tap the way a real browser delivers it after pointer
  // capture: pointerdown then pointerup, both with target = the svg.
  // The coordinates are NOT rounded: rounding by up to 0.5px can
  // push a tap off a thin beam face and onto the slab behind it.
  function tap(x, y) {
    calls.length = 0;
    const ev = { target: svg, pointerType: 'mouse', pointerId: 41, button: 0, clientX: x, clientY: y, preventDefault: () => {}, stopPropagation: () => {} };
    (svg.listeners.pointerdown || []).forEach((fn) => fn(ev));
    (svg.listeners.pointerup || []).forEach((fn) => fn(ev));
    return calls[0] || null;
  }
  let polys = parsePolys(svg ? svg.innerHTML : '');
  check(polys.length === 744, 'pick: 744 faces parsed from the rendered svg (got ' + polys.length + ')');
  // A tap point for a member of the given kind: the centroid of one
  // of its faces, chosen so the predicted winner IS that member
  // (no nearer face covers the point).
  // Follow-up round Worker 4 (A1/F2, 1 Jan 2027): the point must
  // also sit clear of every OTHER face's edge (1px), not just
  // inside its own face. The old selection took C27's top-face
  // centroid — the column centre, which is exactly the end vertex
  // of beam B1 (B1 starts at C27). Under the old fit it sat 0.06px
  // from B1's edge and the tap returned the column; under the new
  // fit (the slabs frame the fit, so the scale moved ~1%) it sits
  // 0.02px from the edge and the tap returns the beam — containment
  // on a shared edge is rounding, not a pick, and the picking code
  // is untouched. A real tap 1px off the joint picks the column.
  function distToSeg(x, y, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((x - x1) * dx + (y - y1) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
  }
  function edgeClear(p) {
    for (const q of polys) {
      if (q === p || q.ghost) continue;
      for (let i = 0; i < q.pts.length; i++) {
        const a = q.pts[i], b = q.pts[(i + 1) % q.pts.length];
        if (distToSeg(p.cx, p.cy, a[0], a[1], b[0], b[1]) < 1) return false;
      }
    }
    return true;
  }
  function tapPointFor(kind) {
    for (const p of polys) {
      if (kindOf(p) !== kind) continue;
      if (kind === 'slab' && p.fill !== '#E5E7EB') continue; // top strip, not an edge
      if (kind === 'stair' && p.fill !== '#93C5FD') continue; // tread top, not a side
      const w = predictedWinner(polys, p.cx, p.cy);
      // The 1px edge clearance applies to COLUMN points only: a
      // column centre is a joint where a beam ends (see above), so
      // its centroid can sit on another face's edge. Stair treads
      // are small and tightly packed — their centroids legitimately
      // sit within 1px of a neighbouring tread's edge — and the
      // slab/stair selections never had the joint ambiguity.
      if (w === p && (kind !== 'column' || edgeClear(p))) return p;
    }
    return null;
  }
  const colFace = tapPointFor('column');
  check(!!colFace, 'pick: a column face exists whose centroid is not covered by a nearer face');
  if (colFace) {
    const r = tap(colFace.cx, colFace.cy);
    check(!!r && r.kind === 'column' && r.id === colFace.colId && r.fi === colFace.floor,
      'pick: tapping a column face (target = svg, as after pointer capture) calls onColumnClick for THAT column (' + colFace.colId + ' floor ' + colFace.floor + ', got ' + JSON.stringify(r) + ')');
    const afterCol = parsePolys(svg.innerHTML || '');
    check(afterCol.some((p) => p.colId === colFace.colId && p.floor === colFace.floor && p.stroke === '#F59E0B' && p.sw === '2.5'),
      'pick: the tapped column is highlighted (amber 2.5px outline) after the tap');
  }
  const beamFace = tapPointFor('beam');
  check(!!beamFace, 'pick: a beam face exists whose centroid is not covered by a nearer face');
  if (beamFace) {
    const r = tap(beamFace.cx, beamFace.cy);
    check(!!r && r.kind === 'beam' && r.id === beamFace.beamId && r.fi === beamFace.floor,
      'pick: tapping a beam face calls onBeamClick for THAT beam (' + beamFace.beamId + ' floor ' + beamFace.floor + ', got ' + JSON.stringify(r) + ')');
  }
  const slabFace = tapPointFor('slab');
  check(!!slabFace, 'pick: a slab top strip exists whose centroid is not covered by a nearer face');
  if (slabFace) {
    const r = tap(slabFace.cx, slabFace.cy);
    check(!!r && r.kind === 'slab' && r.fi === slabFace.floor && Number.isInteger(r.strip) && isFinite(r.x) && isFinite(r.y) && r.x >= 0 && r.x <= 36 && r.y >= 0 && r.y <= 20,
      'pick: tapping a slab top calls onSlabClick with floor/strip + a finite model point in the building (got ' + JSON.stringify(r) + ')');
    const afterSlab = parsePolys(svg.innerHTML || '');
    // Slab faces carry no data attributes, so the highlight is
    // found by screen position: the slab face under the tap point
    // must carry the amber 2.5px outline after the tap.
    check(afterSlab.some((p) => kindOf(p) === 'slab' && inPoly(slabFace.cx, slabFace.cy, p.pts) && p.stroke === '#F59E0B' && p.sw === '2.5'),
      'pick: the tapped slab strip is highlighted (amber 2.5px outline) after the tap');
  }
  const stairFace = tapPointFor('stair');
  check(!!stairFace, 'pick: a stair tread top exists whose centroid is not covered by a nearer face');
  if (stairFace) {
    const r = tap(stairFace.cx, stairFace.cy);
    check(!!r && r.kind === 'stair' && r.fi === stairFace.floor && Number.isInteger(r.flightIdx) && r.flightIdx >= 0,
      'pick: tapping a stair tread calls onStairClick with floor/flightIdx (got ' + JSON.stringify(r) + ')');
  }
  // A beam tap NEAR a column — inside the old 28px hit line's
  // blanketing zone (within 14px of a column face): the beam must
  // win, not the column. Sample points from each beam face's
  // vertices toward its centroid until one is that close to a
  // column face and its predicted winner is the beam.
  let nearPt = null, nearDist = Infinity;
  {
    const colVerts = [];
    polys.filter((p) => p.colId && !p.ghost).forEach((p) => p.pts.forEach((v) => colVerts.push(v)));
    outer: for (const b of polys.filter((p) => p.beamId)) {
      for (const v of b.pts) {
        for (const t of [0.02, 0.05, 0.08, 0.12, 0.2]) {
          const x = v[0] + (b.cx - v[0]) * t, y = v[1] + (b.cy - v[1]) * t;
          if (!inPoly(x, y, b.pts)) continue;
          let d = Infinity;
          for (const cv of colVerts) d = Math.min(d, Math.hypot(x - cv[0], y - cv[1]));
          nearDist = Math.min(nearDist, d);
          if (d > 14) continue;
          const w = predictedWinner(polys, x, y);
          if (w === b) { nearPt = { x, y, beam: b, d }; break outer; }
          nearDist = Math.min(nearDist, d);
        }
      }
    }
  }
  check(!!nearPt, 'pick: a beam point within 14px of a column face exists (old hit-line zone; closest found ' + (nearPt ? nearPt.d.toFixed(1) : nearDist.toFixed(1)) + 'px)');
  if (nearPt) {
    const r = tap(nearPt.x, nearPt.y);
    check(!!r && r.kind === 'beam' && r.id === nearPt.beam.beamId,
      'pick: tapping a beam ' + nearPt.d.toFixed(1) + 'px from a column face opens the BEAM, not the column (got ' + JSON.stringify(r) + ')');
  }
  // Empty space: a canvas point inside no face closes the pop-up.
  let bgPt = null;
  outer2: for (let gy = 20; gy <= 540; gy += 20) {
    for (let gx = 20; gx <= 780; gx += 20) {
      if (!predictedWinner(polys, gx, gy)) { bgPt = { x: gx, y: gy }; break outer2; }
    }
  }
  check(!!bgPt, 'pick: an empty canvas point exists to tap');
  if (bgPt) {
    const r = tap(bgPt.x, bgPt.y);
    check(!!r && r.kind === 'background', 'pick: tapping empty space calls onBackgroundClick (got ' + JSON.stringify(r) + ')');
  }

  // Top view joint tie: a column's top face and the beam top face
  // ending at its centre are coplanar (both depth = elev + h), so
  // without the kind tie the beam (drawn later) wins every
  // column-centre tap and no column can be tapped in Top view at
  // all — in the probe all 74 column centroids were covered, 62
  // by a beam face, and the tap returned the beam. The 2D plan's
  // rule applies: column > beam at equal depth. A top-floor
  // column is used (nothing above it can be nearer).
  {
    const hostT = new El('div');
    hostT.clientWidth = 800;
    const callsT = [];
    const handleT = frame3d.renderFrame(hostT, project, layouts, {
      onColumnClick: (col, fi) => callsT.push({ kind: 'column', id: col.id, fi }),
      onBeamClick: (bm, fi) => callsT.push({ kind: 'beam', id: bm.id, fi }),
      onSlabClick: (info) => callsT.push({ kind: 'slab', fi: info.floorIdx }),
      onStairClick: (info) => callsT.push({ kind: 'stair', fi: info.floorIdx }),
      onBackgroundClick: () => callsT.push({ kind: 'background' }),
    });
    handleT.setPreset('top');
    const svgT = hostT.children.find((c) => c.tagName === 'SVG');
    const polysT = parsePolys(svgT ? svgT.innerHTML : '');
    const colT = polysT.find((p) => p.colId && !p.ghost && p.floor === 2);
    check(!!colT, 'pick/top: a top-floor column face exists in Top view');
    if (colT) {
      const evT = { target: svgT, pointerType: 'mouse', pointerId: 41, button: 0, clientX: colT.cx, clientY: colT.cy, preventDefault: () => {}, stopPropagation: () => {} };
      (svgT.listeners.pointerdown || []).forEach((fn) => fn(evT));
      (svgT.listeners.pointerup || []).forEach((fn) => fn(evT));
      const rT = callsT[0] || null;
      check(!!rT && rT.kind === 'column' && rT.id === colT.colId && rT.fi === 2,
        'pick/top: tapping a column centre in Top view opens the COLUMN, not the beam ending at the joint (got ' + JSON.stringify(rT) + ')');
    }
  }
}

/* --- Frame audit #1: member-based fit, cube orbit, fill height ------ */
/* The fit frames the structural members (columns + beams + stairs),
 * not the wall corners and not the slab plate: a stray / parking /
 * site-boundary wall — whose slab spans the wall footprint — must
 * not shrink the model to ~10% of the canvas. The regression case
 * is a lone far wall that adds no members: the old wall-corner fit
 * would scale the whole model down to the wall's extent, while the
 * member fit keeps the columns filling the canvas. */
{
  console.log('\n== stray wall (fit ignores the wall/slab outlier) ==');
  const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  const storeys = JSON.parse(JSON.stringify(flagship.storeys));
  storeys[0].walls = (storeys[0].walls || []).concat([{ x1: 100, y1: 100, x2: 110, y2: 100 }]);
  const project = { id: 'stray-wall', name: 'stray wall', storeys, prefs: data.defaultPrefs(), overrides: {} };
  const layouts = engine.checkContinuity(storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));
  const totalCols = layouts.reduce((s, l) => s + (l.columns || []).length, 0);
  eq(totalCols, 76, 'stray wall: the lone far wall adds its two end columns + beam (76 = 74 + 2)');
  const host = new El('div');
  host.clientWidth = 800;
  frame3d.renderFrame(host, project, layouts, {});
  const svg = host.children.find((c) => c.tagName === 'SVG');
  const a = analyseSvg(svg ? svg.innerHTML : '');
  console.log('  stray: ' + a.total + ' polygons, ' + a.colCount + ' column faces, visible column bbox ' + Math.round(a.visColBboxW) + ' x ' + Math.round(a.visColBboxH) + ' px');
  check(a.colCount > 0, 'stray wall: column faces draw');
  check(a.visColBboxW > 400 && a.visColBboxH > 400,
    'stray wall: the building still fills the canvas (visible column bbox ' + Math.round(a.visColBboxW) + ' x ' + Math.round(a.visColBboxH) + ' px of 800 x 560) — the fit frames the main cluster, not the far wall, its columns, beam or slab');
}

/* --- Fix 1 (1 Jan, live browser): the fit hole the stray-wall test
 * missed. A beam counted when EITHER end was in the main cluster, so
 * a beam from a building column to a column 100 m away dragged the
 * whole fit off-canvas (the live frame showed only a sliver at the
 * bottom edge). The fit is now a model-space box around the pruned
 * main cluster's columns (+ 5 m): a face counts only when ALL its
 * model points lie inside it. These two cases are the live failure
 * modes — a stray beam to (100,100), and a hand-drawn wall with
 * columns at y = -20 (the live plan showed -20 m on the ruler). */
{
  console.log('\n== stray beam + stray wall at y=-20 (Fix 1: fit is a cluster box, not cluster membership) ==');
  const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  const project = { id: 'apartment-3storey', name: flagship.name, storeys: flagship.storeys, prefs: data.defaultPrefs(), overrides: {} };
  const baseLayouts = engine.checkContinuity(project.storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));

  // Case A: a beam from a building column to a column at (100,100).
  const layoutsA = JSON.parse(JSON.stringify(baseLayouts));
  layoutsA[0].columns.push({ id: 'CY1', x: 100, y: 100, size: [225, 225], status: 'new' });
  layoutsA[0].beams.push({ id: 'BY1', x1: 32.65, y1: 13.95, x2: 100, y2: 100, size: [225, 450], span: 107 });
  const hostA = new El('div');
  hostA.clientWidth = 800;
  frame3d.renderFrame(hostA, project, layoutsA, {});
  const svgA = hostA.children.find((c) => c.tagName === 'SVG');
  const aA = analyseSvg(svgA ? svgA.innerHTML : '');
  console.log('  stray beam: visible column bbox ' + Math.round(aA.visColBboxW) + ' x ' + Math.round(aA.visColBboxH) + ' px');
  check(aA.visColBboxW > 400 && aA.visColBboxH > 400,
    'stray beam: the building still fills the canvas (visible column bbox ' + Math.round(aA.visColBboxW) + ' x ' + Math.round(aA.visColBboxH) + ' px of 800 x 560) — a beam to a far column must not drag the fit');

  // Case B: a hand-drawn wall at y=-20 with two columns + a beam on it.
  const layoutsB = JSON.parse(JSON.stringify(baseLayouts));
  layoutsB[0].columns.push({ id: 'CX1', x: 10, y: -20, size: [225, 225], status: 'new' });
  layoutsB[0].columns.push({ id: 'CX2', x: 20, y: -20, size: [225, 225], status: 'new' });
  layoutsB[0].beams.push({ id: 'BX1', x1: 10, y1: -20, x2: 20, y2: -20, size: [225, 450], span: 10 });
  const hostB = new El('div');
  hostB.clientWidth = 800;
  frame3d.renderFrame(hostB, project, layoutsB, {});
  const svgB = hostB.children.find((c) => c.tagName === 'SVG');
  const aB = analyseSvg(svgB ? svgB.innerHTML : '');
  console.log('  stray wall y=-20: visible column bbox ' + Math.round(aB.visColBboxW) + ' x ' + Math.round(aB.visColBboxH) + ' px');
  check(aB.visColBboxW > 400 && aB.visColBboxH > 400,
    'stray wall y=-20: the building still fills the canvas (visible column bbox ' + Math.round(aB.visColBboxW) + ' x ' + Math.round(aB.visColBboxH) + ' px of 800 x 560) — the live frame showed only a sliver');
  // PIN CHANGE 2 Jan 2027 (fix round 3 W1, A2): the stray members
  // no longer DRAW at all in 3D. The old pin asserted they drew
  // off-canvas at their true positions while the fit ignored them —
  // that fit/draw split IS the A2 root cause (fit correct, drawing
  // overflowed the canvas, Fit visibly changed nothing). The fix
  // makes drawn == fitted: faces failing the fit test are skipped.
  // The members stay in the data (tree/checks) — only the drawing
  // drops them. The 2D plan still shows a far wall as a stub to
  // the frame edge, so the stray remains discoverable there.
  check((svgB.innerHTML || '').indexOf('CX1') === -1 && (svgB.innerHTML || '').indexOf('BX1') === -1,
    'stray wall y=-20: the stray column + beam no longer draw (far faces pruned — fix round 3 W1, 2 Jan 2027)');
  check(layoutsB[0].columns.some((c) => c.id === 'CX1') && layoutsB[0].beams.some((b) => b.id === 'BX1'),
    'stray wall y=-20: the stray members still exist in the data (only the drawing drops them)');
}

/* --- Stray column (1 Jan 2027, owner: a column stands alone above
 * the roof in the 3D Frame view) -------------------------------------- */
/* Clean flagship data has NO column above the roof: the highest
 * column top (the near corner column C27 on floor 2) sits within
 * 3px of the roof slab's highest projected corner — a column top
 * more than 3px above the roof slab's highest point is a stray.
 * PIN CHANGE 2 Jan 2027 (fix round 3 W1, A2): the same y=-20
 * stray columns used to project ~100px above the roof line in iso
 * view — a 3 m ground-floor column far in negative Y lifts toward
 * the top of the screen, because screen Y decreases as (x+y)
 * decreases — and the old pin asserted exactly that projection.
 * That projection was the A2 defect in the frame: the fit ignored
 * the far columns while the renderer drew them, so the model
 * overflowed and Fit changed nothing. The fix makes drawn ==
 * fitted: far faces are skipped, so no column projects above the
 * roof and the check below now asserts worst <= 3px with the
 * strays present. The stray members still exist in the stored data
 * (and the 2D plan stubs the far wall to the frame edge); only the
 * 3D drawing drops them. The stored bad geometry itself (a
 * hand-drawn wall / moved / added column around y=-20, as Fix 1
 * already found in the live plan's -20 m ruler) still has to be
 * removed at source by the owner — this harness cannot do that
 * (the stored project lives in the owner's browser localStorage).
 * These checks pin both halves: clean data draws no stray, and
 * far stored geometry no longer overflows the frame.
 * Defect 1's tap-to-inspect is how the live re-check identifies
 * the stray member (tap it, read its id/floor/position from the
 * pop-up). */
{
  console.log('\n== stray column (clean flagship: no column above the roof) ==');
  const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  const project = { id: 'apartment-3storey', name: flagship.name, storeys: flagship.storeys, prefs: data.defaultPrefs(), overrides: {} };
  const baseLayouts = engine.checkContinuity(project.storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));
  function renderIso(layouts) {
    const host = new El('div');
    host.clientWidth = 800;
    frame3d.renderFrame(host, project, layouts, {});
    const svg = host.children.find((c) => c.tagName === 'SVG');
    return svg ? svg.innerHTML : '';
  }
  // The highest point of the roof slab (min screen Y over all
  // slab-top faces) against every non-ghost column's top: a column
  // more than 3px above it stands alone above the roof.
  function worstAboveRoof(svgHtml) {
    let roofMinY = Infinity;
    const cols = [];
    for (const m of svgHtml.matchAll(/<polygon points="([^"]+)" fill="([^"]*)"[^>]*>/g)) {
      const nums = m[1].split(/[\s,]+/).map(Number);
      const ys = [];
      for (let i = 1; i < nums.length; i += 2) ys.push(nums[i]);
      if (m[2] === '#E5E7EB') roofMinY = Math.min(roofMinY, ...ys);
      if (/class="a2s-f3-col"/.test(m[0]) && m[0].indexOf('data-ghost') === -1) cols.push(Math.min(...ys));
    }
    let worst = -Infinity;
    for (const topY of cols) worst = Math.max(worst, roofMinY - topY);
    return { worst, roofMinY };
  }
  const clean = worstAboveRoof(renderIso(baseLayouts));
  console.log('  clean flagship: highest column top is ' + clean.worst.toFixed(1) + 'px above the roof slab\'s highest point (roof min Y ' + clean.roofMinY.toFixed(1) + ')');
  check(clean.worst <= 3, 'stray column: clean flagship has no column above the roof (worst ' + clean.worst.toFixed(1) + 'px above the roof slab, tolerance 3px)');
  // PIN CHANGE 2 Jan 2027 (fix round 3 W1, A2): the y=-20 stray
  // columns (Fix 1's live failure mode) used to project far above
  // the roof — the mechanism behind the owner's screenshot. The
  // fix prunes their faces from the draw, so they no longer
  // project above the roof at all.
  const layoutsS = JSON.parse(JSON.stringify(baseLayouts));
  layoutsS[0].columns.push({ id: 'CX1', x: 10, y: -20, size: [225, 225], status: 'new' });
  layoutsS[0].columns.push({ id: 'CX2', x: 20, y: -20, size: [225, 225], status: 'new' });
  layoutsS[0].beams.push({ id: 'BX1', x1: 10, y1: -20, x2: 20, y2: -20, size: [225, 450], span: 10 });
  const stray = worstAboveRoof(renderIso(layoutsS));
  console.log('  with y=-20 stray columns: highest drawn column top is ' + stray.worst.toFixed(1) + 'px above the roof slab\'s highest point');
  check(stray.worst <= 3, 'stray column: y=-20 stored columns no longer project above the roof line (' + stray.worst.toFixed(1) + 'px) — far faces pruned, fix round 3 W1, 2 Jan 2027');
}



/* --- DEFECT 1 (1 Jan 2027, live re-check): one bad coordinate must
 * not blank the whole frame. REPRODUCED in Node before the fix: a
 * single non-finite / missing / non-numeric coordinate anywhere in a
 * fit-counted face poisons the fit — Math.min/max over the projected
 * points comes out NaN, so fitScale, S, ox and oy are all NaN, fmt()
 * turns every coordinate into '0', and ALL 744 polygons collapse to
 * the single point 0,0: a blank canvas, the origin collapsed to
 * (0, 0), zoom/Fit changing only the % readout, no error anywhere.
 * The live symptom, exactly. The poison reaches the renderer through
 * the shapes the app itself writes: a moved column (movedColumns,
 * from a plan drag — toMetres divides by the live zoom k), an added
 * column with no coordinates, a beam endpoint, or a string
 * coordinate (colBoxCorners does col.x + w/2, so a string x
 * concatenates to "12.50.1125" and the projection is NaN). A NaN
 * stored in localStorage round-trips to null (harmless — it draws
 * near the origin), so the stored poison is a MISSING key (JSON
 * drops undefined) or a string; the in-memory NaN blanks the frame
 * in the same session. The renderer must never let one bad member
 * take the whole model down: bad faces are excluded from the fit
 * and skipped when drawing, so the rest of the model still frames. */
{
  console.log('\n== non-finite coordinate (Defect 1: one bad number must not blank the frame) ==');
  const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  const project = { id: 'apartment-3storey', name: flagship.name, storeys: flagship.storeys, prefs: data.defaultPrefs(), overrides: {} };
  const baseLayouts = engine.checkContinuity(project.storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));
  function renderPoisoned(name, mutate) {
    const lays = JSON.parse(JSON.stringify(baseLayouts));
    mutate(lays);
    const host = new El('div');
    host.clientWidth = 800;
    const handle = frame3d.renderFrame(host, project, lays, {});
    const svg = host.children.find((c) => c.tagName === 'SVG');
    const a = analyseSvg(svg ? svg.innerHTML : '');
    console.log('  ' + name + ': ' + a.total + ' polygons, ' + a.degen + ' degenerate, bbox ' + Math.round(a.bboxW) + ' x ' + Math.round(a.bboxH) + ' px, origin ' + JSON.stringify(a.origin));
    check(a.degen === 0, name + ': no degenerate polygon — one bad member must not collapse the whole model (got ' + a.degen + ' degenerate of ' + a.total + ')');
    check(a.total > 700 && a.total <= 744, name + ': the rest of the model still draws (' + a.total + ' polygons; clean is 744, only the bad member\'s faces are skipped)');
    check(a.bboxW > 500 && a.bboxH > 400, name + ': the building still fills the canvas (bbox ' + Math.round(a.bboxW) + ' x ' + Math.round(a.bboxH) + ' px of 800 x 560)');
    check((a.byFill['#0F172A'] || 0) > 0, name + ': columns draw (navy present)');
    check(!!a.origin && isFinite(a.origin[0]) && isFinite(a.origin[1]) && a.origin[0] > 0 && a.origin[0] < 800 && a.origin[1] > 0 && a.origin[1] < 560 && !(a.origin[0] === 0 && a.origin[1] === 0),
      name + ': the 3D origin sits at a real canvas position (got ' + JSON.stringify(a.origin) + ')');
    return { host, handle, svg };
  }
  renderPoisoned('moved column x=NaN', (lays) => { lays[0].columns[0].x = NaN; });
  renderPoisoned('added column with no coordinates', (lays) => { lays[0].columns.push({ id: 'CX', size: [225, 225], status: 'new' }); });
  renderPoisoned('beam x2=NaN', (lays) => { lays[0].beams[0].x2 = NaN; });
  renderPoisoned('column x="abc" (non-numeric string)', (lays) => { lays[0].columns[0].x = 'abc'; });
  renderPoisoned('beam x1=Infinity', (lays) => { lays[0].beams[0].x1 = Infinity; });
  renderPoisoned('column x="12.5" (numeric string — "+" concatenates in colBoxCorners)', (lays) => { lays[0].columns[0].x = '12.5'; });
  renderPoisoned('moved column y=undefined', (lays) => { lays[1].columns[3].y = undefined; });
  renderPoisoned('moved column x key missing (JSON drops undefined)', (lays) => { delete lays[0].columns[0].x; });
  // Fit re-frames after a zoom on the poisoned render, like the live
  // check's Fit button: zoom in twice, Fit, the model fills again.
  {
    const lays = JSON.parse(JSON.stringify(baseLayouts));
    lays[0].columns[0].x = NaN;
    const host = new El('div');
    host.clientWidth = 800;
    const handle = frame3d.renderFrame(host, project, lays, {});
    handle.zoomBy(1.25);
    handle.zoomBy(1.25);
    check(handle.zoomPct() === 156, 'poisoned Fit: zooming twice reads 156% (got ' + handle.zoomPct() + '%)');
    handle.fit();
    const svg = host.children.find((c) => c.tagName === 'SVG');
    const a = analyseSvg(svg ? svg.innerHTML : '');
    console.log('  poisoned Fit: after zoom x1.56 + Fit: ' + a.total + ' polygons, ' + a.degen + ' degenerate, bbox ' + Math.round(a.bboxW) + ' x ' + Math.round(a.bboxH) + ' px');
    check(handle.zoomPct() === 100, 'poisoned Fit: Fit resets the zoom to 100% (got ' + handle.zoomPct() + '%)');
    check(a.degen === 0 && a.bboxW > 500 && a.bboxH > 400, 'poisoned Fit: Fit re-frames the model after zooming (bbox ' + Math.round(a.bboxW) + ' x ' + Math.round(a.bboxH) + ' px, ' + a.degen + ' degenerate)');
  }
}

/* --- cube drag orbit + fill height (Frame audit #1/#4, cube fix) ------ */
{
  console.log('\n== cube orbit + fill height ==');
  const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
  const project = { id: 'apartment-3storey', name: flagship.name, storeys: flagship.storeys, prefs: data.defaultPrefs(), overrides: {} };
  const layouts = engine.checkContinuity(project.storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));
  const host = new El('div');
  host.clientWidth = 800;
  const handle = frame3d.renderFrame(host, project, layouts, {});
  check(!!handle && typeof handle.orbit === 'function' && typeof handle.setHeight === 'function', 'handle exposes orbit() and setHeight()');
  const v0 = handle.view();
  check(v0.theta === 45 && v0.phi === 35 && v0.mode === 'iso', 'orbit: handle starts at iso 45/35');
  handle.orbit(50, 0);
  const v1 = handle.view();
  check(v1.theta === 65 && v1.phi === 35 && v1.mode === 'iso', 'orbit: drag right 50px turns theta 45 -> 65 (0.4/px), phi unchanged (got theta ' + v1.theta + ', phi ' + v1.phi + ')');
  handle.orbit(0, -30);
  const v2 = handle.view();
  check(v2.phi === 44, 'orbit: drag up 30px raises phi 35 -> 44 (got ' + v2.phi + ')');
  handle.orbit(0, 1000);
  check(handle.view().phi === 5, 'orbit: phi clamps at 5 (got ' + handle.view().phi + ')');
  const svg = host.children.find((c) => c.tagName === 'SVG');
  const before = analyseSvg(svg ? svg.innerHTML : '');
  eq(before.total, 744, 'orbit: re-render keeps all 744 polygons');
  handle.fit();
  const vf = handle.view();
  check(vf.theta === 45 && vf.phi === 35 && vf.zoom === 1, 'fit: Iso re-fit resets theta/phi/zoom (45/35/1x)');
  handle.setHeight(700);
  check(svg.getAttribute('height') === '700' && svg.style.height === '700px', 'setHeight: svg height becomes 700 (attr + style)');
  const a700 = analyseSvg(svg.innerHTML);
  check(a700.bboxW > 400 && a700.bboxH > 400, 'setHeight: frame still spans the canvas at 700px height (bbox ' + Math.round(a700.bboxW) + ' x ' + Math.round(a700.bboxH) + ')');
  handle.setHeight(50);
  check(svg.getAttribute('height') === '700', 'setHeight: absurd heights are ignored (stays 700)');
}

/* --- flagship ground floor (single storey, no stairs above) ---------- */
{
  console.log('\n== flagship ground-floor frame (single storey) ==');
  // (H8, 1 Jan 2027: the bungalow this rendered is deleted. The
  // flagship's ground floor is rendered as a single-storey project
  // instead — the same single-storey frame invariants.)
  const f = data.EXAMPLES[0];
  const project = { id: 'flagship-ground', name: f.name, storeys: [JSON.parse(JSON.stringify(f.storeys[0]))], prefs: data.defaultPrefs(), overrides: {} };
  const layouts = engine.checkContinuity(project.storeys.map((fl) => engine.generateLayout(fl, data.defaultPrefs())));
  const iso = renderPreset(project, layouts, 'iso');
  console.log('  iso: ' + iso.total + ' polygons, ' + iso.degen + ' degenerate, bbox ' + JSON.stringify(iso.bbox));
  check(iso.total > 50, 'flagship ground iso: frame draws (' + iso.total + ' polygons)');
  eq(iso.degen, 0, 'flagship ground iso: no degenerate polygon');
  check(iso.bboxW > 200 && iso.bboxH > 100, 'flagship ground iso: frame spans a real area of the canvas');
  check((iso.byFill['#0F172A'] || 0) > 0, 'flagship ground iso: columns draw');
  check((iso.byFill['#00497F'] || 0) > 0, 'flagship ground iso: beams draw');
}

console.log('\n' + (failures.length === 0 ? 'ALL FRAME CHECKS PASSED' : failures.length + ' FRAME CHECK(S) FAILED:'));
failures.forEach((f) => console.log('  - ' + f));
process.exit(failures.length === 0 ? 0 : 1);
