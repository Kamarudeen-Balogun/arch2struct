#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-fix-round2-w4.cjs
 *
 * Follow-up round Worker 4 (A1/F2, 3D frame: fit + nav cube + face
 * snap), 1 Jan 2027. Proves the fix against the REAL flagship data
 * (apartment-3storey, live-path geometry) at the LIVE svg sizes
 * (desktop card 768px -> svg 742 wide; 390px phone -> svg 348
 * wide; heights the route passes via setHeight).
 *
 * Diagnosis (proven by Node probe against the flagship, /tmp/probe-w4.cjs):
 *  1. Fit excluded the stray column C40 (23.15, -3.5, floor 2): the
 *     fit framed the largest beam-connected cluster and dropped any
 *     face whose model points fell outside cluster bbox + 5 m, while
 *     the renderer still DREW those faces — Side/Top ran 361px /
 *     80px past the canvas edge.
 *  2. Fit excluded ALL slabs: the same rule skipped slab faces, so
 *     after Fit the roof slab ran 54px past the top (48px past the
 *     right) at 742x520.
 *  3. setPreset kept the stale zoom: zoom to 2x then snap Top left
 *     the model 323px past both side edges (thin strips at the
 *     bottom) — the live "Top leaves the model out of frame".
 *  4. The cube's iso transform had the wrong sign on theta
 *     (rotateY(+theta)): iso showed {top, front, LEFT} — Side
 *     (right, +x) was back-facing, invisible and untappable — and
 *     the far side was a hole (only 3 face elements existed).
 *  5. The cube was not centred in its scene (56px cube + 4px margin
 *     in an 88px scene): the projected iso extent poked 9.1px left
 *     and 12px above the scene, so with top:12px the top corner
 *     landed at y ~= 0 of the worksheet (the "cut off at top/right"
 *     look); the phone scene had the same defect at half scale.
 *  6. The sheet card's margin:auto vertically centred it in the
 *     column-flex sheet, so a tall card could split above/below the
 *     scroll reach; the frame card is now top-aligned (margin:0 auto).
 *
 * Fix (js/frame3d.js, js/views-app.js): the fit counts a face when
 * ALL its model points lie within thresh (max(20, 3*medD)) of the
 * cluster median — slabs included, far strays still excluded;
 * setPreset resets zoom to 1; the cube transform is
 * rotateX(-phi) rotateY(-theta); the scene centres the cube
 * (flex, margin 0) and carries back/left/bottom visual faces;
 * the frame sheet card is top-aligned.
 *
 * NOTE 2 Jan 2027 (fix round 3 W1, A2): the renderer now ALSO
 * excludes far strays from the DRAW (drawn == fitted) — the
 * section E pin below changed accordingly: a far stray's faces
 * no longer draw at all, while the member stays in the data.
 *
 * FAIL-BEFORE: run this suite against the pre-fix files from remote
 * HEAD dae592a4 (js/frame3d.js + js/views-app.js) and it fails on
 * B (side/top with C40), C (iso with C40 + stray wall), D (Top
 * after 2x zoom), H (iso transform shows the left face, orbit
 * shows rotateY(+75deg)) and I/J (scene not flex, cube margin 4px,
 * no .a2s-ws-frame rule) — the numbers are in the build log.
 *
 * Harness limits (stated, not claimed): the Part 1 stub renders
 * frame3d.js at the live svg sizes but the route's fitFrameHeight
 * (wsBody.clientHeight - 140) and the sheet-card scroll position
 * are not exercised here — the sizes are the ones the route
 * passes, measured in the probe. Part 2 renders the real frame
 * route through the W6 DOM stub: the cascade resolver is a
 * stand-in for a real browser's media-query layout (it proves the
 * injected stylesheet resolves the right value at 390px and
 * 1280px, not that a real phone renders it), taps are synthetic
 * pointer events at computed screen coordinates, and the cube's
 * projected extent is computed from the CSS rotation matrices,
 * not measured pixels. The live-browser re-check (desktop AND
 * 390px) is still owed for every item here.
 *
 * How to run:
 *   node test/verify-fix-round2-w4.cjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative
 * to this file, so it also works copied into a prefix tree.)
 */
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '..');
const frame3d = require(path.join(ROOT, 'js', 'frame3d.js'));
const engine = require(path.join(ROOT, 'js', 'engine.js'));
const data = require(path.join(ROOT, 'js', 'data.js'));

let passes = 0, failures = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log('  PASS  ' + name); }
  else { failures++; console.log('  FAIL  ' + name + (extra ? ' :: ' + extra : '')); }
}

/* ================= Part 1: frame3d at live svg sizes ================= */
/* Minimal DOM stub (copied pattern from test/verify-frame.mjs). */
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

/* Drawn bbox: every polygon point + origin axes + origin label +
 * axis letters, vs the svg box [0,W]x[0,H]. (Probe measure().) */
function measure(svgHtml, W, H) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let nPoly = 0;
  for (const m of svgHtml.matchAll(/<polygon points="([^"]+)"/g)) {
    nPoly++;
    const nums = m[1].split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < nums.length; i += 2) {
      minX = Math.min(minX, nums[i]); maxX = Math.max(maxX, nums[i]);
      minY = Math.min(minY, nums[i + 1]); maxY = Math.max(maxY, nums[i + 1]);
    }
  }
  for (const m of svgHtml.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)) {
    [m[1], m[2], m[3], m[4]].forEach((v, i) => {
      const n = Number(v);
      if (i % 2 === 0) { minX = Math.min(minX, n); maxX = Math.max(maxX, n); }
      else { minY = Math.min(minY, n); maxY = Math.max(maxY, n); }
    });
  }
  for (const m of svgHtml.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)) {
    const cx = Number(m[1]), cy = Number(m[2]), r = Number(m[3]);
    minX = Math.min(minX, cx - r); maxX = Math.max(maxX, cx + r);
    minY = Math.min(minY, cy - r); maxY = Math.max(maxY, cy + r);
  }
  // Origin label "Origin (0, 0, 0)": 12px font, ~7px/char x 16 chars
  // ~112px wide, from its x; text y is the baseline.
  const lm = svgHtml.match(/<text x="([^"]+)" y="([^"]+)"[^>]*>Origin \(0, 0, 0\)<\/text>/);
  if (lm) {
    const lx = Number(lm[1]), ly = Number(lm[2]);
    minX = Math.min(minX, lx); maxX = Math.max(maxX, lx + 112);
    minY = Math.min(minY, ly - 12); maxY = Math.max(maxY, ly + 3);
  }
  // Axis letters X/Y/Z: single letters near axis ends.
  for (const m of svgHtml.matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*>([XYZ])<\/text>/g)) {
    const lx = Number(m[1]), ly = Number(m[2]);
    minX = Math.min(minX, lx - 5); maxX = Math.max(maxX, lx + 5);
    minY = Math.min(minY, ly - 10); maxY = Math.max(maxY, ly + 3);
  }
  // Visible column bbox: column faces only, points inside the
  // canvas — the honest measure of whether the BUILDING fills the
  // view (verify-frame.mjs pattern). Before fix round 3 W1 a far
  // stray still drew off-canvas at its true position; since 2 Jan
  // 2027 far faces are pruned from the draw, so the visible bbox
  // is the building by construction.
  let vMinX = Infinity, vMinY = Infinity, vMaxX = -Infinity, vMaxY = -Infinity;
  for (const m of svgHtml.matchAll(/<polygon ([^>]*)>/g)) {
    const tag = m[1];
    if (tag.indexOf('a2s-f3-col') === -1) continue;
    const ptsM = /points="([^"]+)"/.exec(tag);
    if (!ptsM) continue;
    const nums = ptsM[1].split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const px = nums[i], py = nums[i + 1];
      if (px >= 0 && px <= W && py >= 0 && py <= H) {
        vMinX = Math.min(vMinX, px); vMaxX = Math.max(vMaxX, px);
        vMinY = Math.min(vMinY, py); vMaxY = Math.max(vMaxY, py);
      }
    }
  }
  const over = {
    left: minX < 0 ? -minX : 0, right: maxX > W ? maxX - W : 0,
    top: minY < 0 ? -minY : 0, bottom: maxY > H ? maxY - H : 0,
  };
  return {
    nPoly,
    bbox: [minX, minY, maxX, maxY].map((n) => Math.round(n * 10) / 10),
    bboxW: maxX - minX, bboxH: maxY - minY,
    over,
    contained: over.left === 0 && over.right === 0 && over.top === 0 && over.bottom === 0,
    visColBboxW: vMinX === Infinity ? 0 : vMaxX - vMinX,
    visColBboxH: vMinY === Infinity ? 0 : vMaxY - vMinY,
  };
}
function bboxStr(m) {
  return '[' + m.bbox.join(', ') + '] overflow L/R/T/B=' +
    [m.over.left, m.over.right, m.over.top, m.over.bottom].map((n) => Math.round(n)).join('/');
}
/* Render at a live svg size, in one preset; iso re-fits like the
 * route's first paint does. Returns {handle, svg, m}. */
function renderAt(project, layouts, W, H, mode, opts) {
  const host = new El('div');
  host.clientWidth = W;
  const handle = frame3d.renderFrame(host, project, layouts, opts || {});
  handle.setHeight(H);
  if (mode === 'iso') handle.fit();
  else handle.setPreset(mode);
  const svg = host.children.find((c) => c.tagName === 'SVG');
  return { handle, svg, m: measure(svg ? svg.innerHTML : '', W, H) };
}

/* --- flagship (live-path geometry, as verify-frame.mjs) --- */
const flagship = data.EXAMPLES.find((e) => e.id === 'apartment-3storey');
function buildProject(storeys) {
  return { id: 'apartment-3storey', name: flagship.name, storeys, prefs: data.defaultPrefs(), overrides: {} };
}
function layoutsOf(project) {
  return engine.checkContinuity(project.storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));
}
const baseStoreys = flagship.storeys;
const baseProject = buildProject(baseStoreys);
const baseLayouts = layoutsOf(baseProject);
function cloneLayouts(ls) { return JSON.parse(JSON.stringify(ls)); }

/* --- A. Base example: fit contains the whole model, desktop + 390px --- */
{
  console.log('\n== A. base example fit (desktop 742 + phone 348) ==');
  for (const H of [560, 520, 460, 400]) {
    for (const mode of ['iso', 'front', 'side', 'top']) {
      const r = renderAt(baseProject, baseLayouts, 742, H, mode);
      check('A base 742x' + H + ' ' + mode + ': fit contains the whole model',
        r.m.contained, bboxStr(r.m));
    }
    const iso = renderAt(baseProject, baseLayouts, 742, H, 'iso');
    check('A base 742x' + H + ' iso: model fills the canvas (bbox ' + Math.round(iso.m.bboxW) + 'x' + Math.round(iso.m.bboxH) + 'px of 742x' + H + ')',
      iso.m.bboxW > 0.75 * 742 || iso.m.bboxH > 0.75 * H, 'bbox ' + Math.round(iso.m.bboxW) + 'x' + Math.round(iso.m.bboxH));
  }
  for (const H of [420, 360, 300]) {
    for (const mode of ['iso', 'front', 'side', 'top']) {
      const r = renderAt(baseProject, baseLayouts, 348, H, mode);
      check('A base 348x' + H + ' ' + mode + ': fit contains the whole model',
        r.m.contained, bboxStr(r.m));
    }
    const iso = renderAt(baseProject, baseLayouts, 348, H, 'iso');
    check('A base 348x' + H + ' iso: model fills the canvas (bbox ' + Math.round(iso.m.bboxW) + 'x' + Math.round(iso.m.bboxH) + 'px of 348x' + H + ')',
      iso.m.bboxW > 0.75 * 348 || iso.m.bboxH > 0.75 * H, 'bbox ' + Math.round(iso.m.bboxW) + 'x' + Math.round(iso.m.bboxH));
  }
}

/* --- B. +C40 (the live stored copy's stray column, Worker 5's job
 * to remove — the fit must cope with it, not the other way round) --- */
{
  console.log('\n== B. +C40 stray column (23.15, -3.5, floor 2) ==');
  const laysC40 = cloneLayouts(baseLayouts);
  laysC40[2].columns.push({ id: 'C40', x: 23.15, y: -3.5, size: [225, 225], status: 'continuing' });
  for (const H of [520, 460]) {
    for (const mode of ['iso', 'front', 'side', 'top']) {
      const r = renderAt(baseProject, laysC40, 742, H, mode);
      check('B +C40 742x' + H + ' ' + mode + ': fit contains the whole model incl. C40',
        r.m.contained, bboxStr(r.m));
    }
  }
  for (const mode of ['iso', 'front', 'side', 'top']) {
    const r = renderAt(baseProject, laysC40, 348, 360, mode);
    check('B +C40 348x360 ' + mode + ': fit contains the whole model incl. C40',
      r.m.contained, bboxStr(r.m));
  }
  const isoD = renderAt(baseProject, laysC40, 742, 520, 'iso');
  check('B +C40: C40 still draws (its own face is in the svg)',
    (isoD.svg.innerHTML || '').indexOf('C40') !== -1);
  const isoP = renderAt(baseProject, laysC40, 348, 360, 'iso');
  check('B +C40 phone: C40 still draws (its own face is in the svg)',
    (isoP.svg.innerHTML || '').indexOf('C40') !== -1);
}

/* --- C. +C40 + stray wall out to C40 (slab spans the wall, so the
 * roof slab is the worst case for the fit) --- */
{
  console.log('\n== C. +C40 + stray wall to C40 (slab worst case) ==');
  const laysC40 = cloneLayouts(baseLayouts);
  laysC40[2].columns.push({ id: 'C40', x: 23.15, y: -3.5, size: [225, 225], status: 'continuing' });
  const st2 = JSON.parse(JSON.stringify(baseStoreys));
  st2[2] = Object.assign({}, st2[2], { walls: st2[2].walls.concat([{ x1: 23.15, y1: 0, x2: 23.15, y2: -3.5 }]) });
  const projW = buildProject(st2);
  for (const mode of ['iso', 'top', 'side']) {
    const r = renderAt(projW, laysC40, 742, 520, mode);
    check('C +C40+wall 742x520 ' + mode + ': fit contains the whole model incl. the roof slab',
      r.m.contained, bboxStr(r.m));
  }
  const isoP = renderAt(projW, laysC40, 348, 360, 'iso');
  check('C +C40+wall 348x360 iso: fit contains the whole model incl. the roof slab',
    isoP.m.contained, bboxStr(isoP.m));
}

/* --- D. Stale zoom: a preset snap re-frames like Fit --- */
{
  console.log('\n== D. stale zoom: zoom then snap a face ==');
  for (const mode of ['iso', 'front', 'side', 'top']) {
    const host = new El('div');
    host.clientWidth = 742;
    const handle = frame3d.renderFrame(host, baseProject, baseLayouts, {});
    handle.setHeight(520);
    handle.zoomBy(2);
    handle.setPreset(mode);
    const svg = host.children.find((c) => c.tagName === 'SVG');
    const m = measure(svg ? svg.innerHTML : '', 742, 520);
    check('D zoom 2x then ' + mode + ': snap resets the zoom to 100%',
      handle.zoomPct() === 100, 'zoomPct ' + handle.zoomPct() + '%');
    check('D zoom 2x then ' + mode + ': model stays framed after the snap',
      m.contained, bboxStr(m));
  }
  {
    const host = new El('div');
    host.clientWidth = 742;
    const handle = frame3d.renderFrame(host, baseProject, baseLayouts, {});
    handle.setHeight(520);
    handle.zoomBy(0.5);
    handle.setPreset('top');
    const svg = host.children.find((c) => c.tagName === 'SVG');
    const m = measure(svg ? svg.innerHTML : '', 742, 520);
    check('D zoom 0.5x then Top: model stays framed after the snap',
      m.contained, bboxStr(m));
    check('D zoom 0.5x then Top: model still fills the canvas (bboxW ' + Math.round(m.bboxW) + 'px)',
      m.bboxW > 300, 'bboxW ' + Math.round(m.bboxW));
  }
}

/* --- E. Far strays still excluded (the fit must not shrink for
 * them — verify-frame.mjs Fix 1 cases, at the live 742x520 size).
 * PIN CHANGE 2 Jan 2027 (fix round 3 W1, A2): the stray-draw pin
 * below used to assert the far column + beam still drew off-canvas;
 * the fix prunes far faces from the draw (drawn == fitted), so it
 * now asserts they do NOT draw while the members stay in data. --- */
{
  console.log('\n== E. far strays still excluded from the fit ==');
  {
    const lays = cloneLayouts(baseLayouts);
    lays[0].columns.push({ id: 'CY1', x: 100, y: 100, size: [225, 225], status: 'new' });
    lays[0].beams.push({ id: 'BY1', x1: 32.65, y1: 13.95, x2: 100, y2: 100, size: [225, 450], span: 107 });
    const r = renderAt(baseProject, lays, 742, 520, 'iso');
    check('E stray beam to (100,100): the building still fills the canvas (visible column bbox ' +
      Math.round(r.m.visColBboxW) + ' x ' + Math.round(r.m.visColBboxH) + ' px of 742x520)',
      r.m.visColBboxW > 0.6 * 742 && r.m.visColBboxH > 0.6 * 520,
      'visCol ' + Math.round(r.m.visColBboxW) + 'x' + Math.round(r.m.visColBboxH));
  }
  {
    const lays = cloneLayouts(baseLayouts);
    lays[0].columns.push({ id: 'CX1', x: 10, y: -20, size: [225, 225], status: 'new' });
    lays[0].columns.push({ id: 'CX2', x: 20, y: -20, size: [225, 225], status: 'new' });
    lays[0].beams.push({ id: 'BX1', x1: 10, y1: -20, x2: 20, y2: -20, size: [225, 450], span: 10 });
    const r = renderAt(baseProject, lays, 742, 520, 'iso');
    check('E stray wall at y=-20: the building still fills the canvas (visible column bbox ' +
      Math.round(r.m.visColBboxW) + ' x ' + Math.round(r.m.visColBboxH) + ' px of 742x520)',
      r.m.visColBboxW > 0.6 * 742 && r.m.visColBboxH > 0.6 * 520,
      'visCol ' + Math.round(r.m.visColBboxW) + 'x' + Math.round(r.m.visColBboxH));
    // PIN CHANGE 2 Jan 2027 (fix round 3 W1, A2): the old pin
    // asserted the stray column + beam still drew off-canvas at
    // their true positions. That fit/draw split IS the A2 root
    // cause — the fix makes drawn == fitted, so far faces are
    // skipped in the render. Members stay in the data.
    check('E stray wall at y=-20: the stray column + beam no longer draw (far faces pruned — fix round 3 W1, 2 Jan 2027)',
      (r.svg.innerHTML || '').indexOf('CX1') === -1 && (r.svg.innerHTML || '').indexOf('BX1') === -1);
    check('E stray wall at y=-20: the stray members still exist in the data (only the drawing drops them)',
      lays[0].columns.some((c) => c.id === 'CX1') && lays[0].beams.some((b) => b.id === 'BX1'));
  }
}

/* --- F. F1 regression: 3D click-to-inspect still works at 742x520 --- */
{
  console.log('\n== F. F1: click-to-inspect at the live size (742x520) ==');
  const host = new El('div');
  host.clientWidth = 742;
  const calls = [];
  frame3d.renderFrame(host, baseProject, baseLayouts, {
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
      const colId = (/data-col-id="([^"]*)"/.exec(tag) || [])[1] || null;
      const beamId = (/data-beam-id="([^"]*)"/.exec(tag) || [])[1] || null;
      const floor = Number((/data-floor="([^"]*)"/.exec(tag) || [])[1]);
      const ghost = tag.indexOf('data-ghost') !== -1;
      let cx = 0, cy = 0;
      pts.forEach((p) => { cx += p[0] / pts.length; cy += p[1] / pts.length; });
      out.push({ pts, fill, colId, beamId, floor, ghost, cx, cy });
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
  function predictedWinner(polys, x, y) {
    let w = null;
    for (const p of polys) {
      if (p.ghost || kindOf(p) === 'other') continue;
      if (inPoly(x, y, p.pts)) w = p;
    }
    return w;
  }
  function tap(x, y) {
    calls.length = 0;
    const ev = { target: svg, pointerType: 'mouse', pointerId: 41, button: 0, clientX: x, clientY: y, preventDefault: () => {}, stopPropagation: () => {} };
    (svg.listeners.pointerdown || []).forEach((fn) => fn(ev));
    (svg.listeners.pointerup || []).forEach((fn) => fn(ev));
    return calls[0] || null;
  }
  let polys = parsePolys(svg ? svg.innerHTML : '');
  check('F 742x520 iso: 744 faces parsed from the rendered svg (got ' + polys.length + ')', polys.length === 744);
  // Column tap points must clear every other face's edge by 1px:
  // a column centre is a joint where a beam ends, so its centroid
  // can sit on the beam's end edge (0.02px under the new fit) and
  // the tap returns the beam on rounding alone (verify-frame.mjs).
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
      if (kind === 'slab' && p.fill !== '#E5E7EB') continue;
      if (kind === 'stair' && p.fill !== '#93C5FD') continue;
      const w = predictedWinner(polys, p.cx, p.cy);
      if (w === p && (kind !== 'column' || edgeClear(p))) return p;
    }
    return null;
  }
  const colFace = tapPointFor('column');
  check('F pick: a column face exists whose centroid is not covered by a nearer face', !!colFace);
  if (colFace) {
    const r = tap(colFace.cx, colFace.cy);
    check('F pick: tapping a column face calls onColumnClick for THAT column (' + colFace.colId + ' floor ' + colFace.floor + ')',
      !!r && r.kind === 'column' && r.id === colFace.colId && r.fi === colFace.floor, 'got ' + JSON.stringify(r));
  }
  const beamFace = tapPointFor('beam');
  check('F pick: a beam face exists whose centroid is not covered by a nearer face', !!beamFace);
  if (beamFace) {
    const r = tap(beamFace.cx, beamFace.cy);
    check('F pick: tapping a beam face calls onBeamClick for THAT beam (' + beamFace.beamId + ' floor ' + beamFace.floor + ')',
      !!r && r.kind === 'beam' && r.id === beamFace.beamId && r.fi === beamFace.floor, 'got ' + JSON.stringify(r));
  }
  const slabFace = tapPointFor('slab');
  check('F pick: a slab top strip exists whose centroid is not covered by a nearer face', !!slabFace);
  if (slabFace) {
    const r = tap(slabFace.cx, slabFace.cy);
    check('F pick: tapping a slab top calls onSlabClick with floor/strip + a finite model point in the building',
      !!r && r.kind === 'slab' && r.fi === slabFace.floor && Number.isInteger(r.strip) && isFinite(r.x) && isFinite(r.y) && r.x >= 0 && r.x <= 36 && r.y >= 0 && r.y <= 20,
      'got ' + JSON.stringify(r));
  }
  let bgPt = null;
  outerBg: for (let gy = 20; gy <= 500; gy += 20) {
    for (let gx = 20; gx <= 720; gx += 20) {
      if (!predictedWinner(polys, gx, gy)) { bgPt = { x: gx, y: gy }; break outerBg; }
    }
  }
  check('F pick: an empty canvas point exists to tap', !!bgPt);
  if (bgPt) {
    const r = tap(bgPt.x, bgPt.y);
    check('F pick: tapping empty space calls onBackgroundClick', !!r && r.kind === 'background', 'got ' + JSON.stringify(r));
  }
}

/* ================= Part 2: the live frame route ================= */
/* Full DOM stub (verify-fix-round-w6.cjs pattern): innerHTML parsing
 * into element nodes, addEventListener + click() dispatch, so the
 * real routes render AND the test can click what the routes bind.
 * Paths are relative to this file, so the suite also works copied
 * into a prefix tree (unlike W6's absolute paths). */
globalThis.window = globalThis;
const mem2 = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem2 ? mem2[k] : null),
  setItem: (k, v) => { mem2[k] = String(v); },
  removeItem: (k) => { delete mem2[k]; },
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
    querySelectorAll: function (sel) { return findAll(this, sel); },
  };
  Object.defineProperty(el, 'firstChild', { get: function () { return this.children[0] || null; } });
  Object.defineProperty(el, 'innerHTML', {
    get: function () { return this._html; },
    set: function (v) { this._html = String(v); this.children = []; parseHTML(String(v), this); fixSelectValues(this); },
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
let styleInjected2 = false;
const bodyEl2 = makeEl('body');
const headEl2 = makeEl('head');
const _headAppend2 = headEl2.appendChild;
headEl2.appendChild = function (c) { if (c && c.tagName === 'STYLE') styleInjected2 = true; return _headAppend2.call(headEl2, c); };
globalThis.document = {
  _listeners: {},
  getElementById: (id) => {
    if (id === 'a2s-views-style' && styleInjected2) return {};
    var found = null;
    (bodyEl2.children || []).forEach(function (c) { if (c.id === id) found = c; });
    return found;
  },
  createElement: (tag) => makeEl(tag),
  createElementNS: (ns, tag) => makeEl(tag),
  head: headEl2,
  body: bodyEl2,
  addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
  removeEventListener: function (t, fn) { var l = this._listeners[t] || []; var i = l.indexOf(fn); if (i !== -1) l.splice(i, 1); },
};

require(path.join(ROOT, 'js', 'geometry.js'));
require(path.join(ROOT, 'js', 'dxf.js'));
require(path.join(ROOT, 'js', 'engine.js'));
require(path.join(ROOT, 'js', 'analysis.js'));
require(path.join(ROOT, 'js', 'design.js'));
require(path.join(ROOT, 'js', 'data.js'));
require(path.join(ROOT, 'js', 'store.js'));
require(path.join(ROOT, 'js', 'report.js'));
require(path.join(ROOT, 'js', 'views-app.js'));
require(path.join(ROOT, 'js', 'planview.js'));
require(path.join(ROOT, 'js', 'frame3d.js'));
require(path.join(ROOT, 'js', 'views-public.js'));
// Phase H2/H3 modules are UMD: in Node they take the module.exports
// branch, so they do not attach to the shared A2S global on their
// own — attach them here, as the browser script order does.
const A2S0 = globalThis.A2S;
A2S0.bbs = require(path.join(ROOT, 'js', 'bbs.js'));
A2S0.detailing = require(path.join(ROOT, 'js', 'detailing.js'));
A2S0.cleanup = require(path.join(ROOT, 'js', 'cleanup.js'));
A2S0.lateral = require(path.join(ROOT, 'js', 'lateral.js'));
A2S0.xlsx = require(path.join(ROOT, 'js', 'xlsx.js'));
A2S0.ifc = require(path.join(ROOT, 'js', 'ifc.js'));
A2S0.saf = require(path.join(ROOT, 'js', 'saf.js'));
A2S0.dxfexport = require(path.join(ROOT, 'js', 'dxfexport.js'));
const A2S = globalThis.A2S;
// Part 1 already loaded geometry/engine/data (Node caches them),
// and a fresh Part 2 require replaces globalThis.A2S — the cached
// factories do not re-run, so their keys are missing from the new
// object (only the freshly-required modules re-attach). Re-attach
// the cached exports explicitly: each module's exports object IS
// the object its factory attaches (verified: A2S.data ===
// require('data.js')), so this restores the exact same state.
A2S.data = data;
A2S.engine = engine;
A2S.geometry = require(path.join(ROOT, 'js', 'geometry.js'));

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
const flagship2 = makeFlagship('p-w4-flag');
A2S.store.saveProject(flagship2);
function fakeRoot() { return makeEl('div'); }
function renderNav(route, id) {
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
function styleText() {
  let s = '';
  (headEl2.children || []).forEach(function (c) { if (c.tagName === 'STYLE') s += c.textContent || ''; });
  return s;
}
/* Cascade resolver (verify-fix-round-w6.cjs): exact selector match,
 * last declaration in a rule wins, @media min/max-width honoured;
 * print rules ignored. NOTE: the value regex returns the FIRST
 * token of a shorthand, so 'margin: 0 auto' resolves to '0'. */
function cascadeProp(css, selector, width, prop) {
  css = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  function parseRules(text, media) {
    let j = 0;
    while (j < text.length) {
      while (j < text.length && /[\s;]/.test(text[j])) j++;
      if (j >= text.length) break;
      if (text.indexOf('@media', j) === j) {
        const brace0 = text.indexOf('{', j);
        const paren = text.indexOf('(', j);
        let cond, brace;
        if (paren === -1 || brace0 === -1 || paren > brace0) { cond = 'print'; brace = brace0; }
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
  const re = new RegExp('(^|[^-\\w])' + prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^;}\\s]+)', 'g');
  rules.forEach(function (r) {
    if (r.sel !== selector) return;
    if (!applies(r.media, width)) return;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(r.decls)) !== null) win = m[2];
  });
  return win;
}
function fire(el, type, props) {
  const ev = Object.assign({ target: el, preventDefault: function () {}, stopPropagation: function () {} }, props || {});
  (el._listeners[type] || []).slice().forEach(function (fn) { fn(ev); });
  return ev;
}
/* Which cube faces face the viewer for a cube transform string.
 * CSS face normals (screen y down): top (0,-1,0), bottom (0,1,0),
 * front (0,0,1), back (0,0,-1), right (1,0,0), left (-1,0,0).
 * transform rotateX(a) rotateY(b) applies Ry first, then Rx:
 * rotateY(a): x'=x cos a + z sin a; z'=-x sin a + z cos a;
 * rotateX(a): y'=y cos a - z sin a; z'=y sin a + z cos a.
 * A face is visible when its rotated normal has z > 0. */
function visibleFaces(transform) {
  const m = /rotateX\((-?[\d.]+)deg\)\s*rotateY\((-?[\d.]+)deg\)/.exec(transform || '');
  let rx = 0, ry = 0;
  if (m) { rx = Number(m[1]); ry = Number(m[2]); }
  else {
    const m1 = /rotateX\((-?[\d.]+)deg\)/.exec(transform || '');
    const m2 = /rotateY\((-?[\d.]+)deg\)/.exec(transform || '');
    rx = m1 ? Number(m1[1]) : 0; ry = m2 ? Number(m2[1]) : 0;
  }
  const a = ry * Math.PI / 180, b = rx * Math.PI / 180;
  const faces = { top: [0, -1, 0], bottom: [0, 1, 0], front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0] };
  const vis = [];
  Object.keys(faces).forEach(function (name) {
    const n = faces[name];
    const z1 = -n[0] * Math.sin(a) + n[2] * Math.cos(a);
    const z2 = n[1] * Math.sin(b) + z1 * Math.cos(b);
    if (z2 > 0.01) vis.push(name);
  });
  return vis.sort();
}
/* Projected cube extent (relative to the scene centre) for a cube
 * of half-size `half`, perspective `persp`, at theta/phi. */
function projectedExtent(half, persp, thetaDeg, phiDeg) {
  const th = -thetaDeg * Math.PI / 180, ph = -phiDeg * Math.PI / 180;
  const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph), sp = Math.sin(ph);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const x of [-half, half]) for (const y of [-half, half]) for (const z of [-half, half]) {
    const x1 = x * ct + z * st, z1 = -x * st + z * ct;
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const f = persp / (persp - z2);
    minX = Math.min(minX, x1 * f); maxX = Math.max(maxX, x1 * f);
    minY = Math.min(minY, y2 * f); maxY = Math.max(maxY, y2 * f);
  }
  return { minX, maxX, minY, maxY };
}

/* --- G. Cube HTML: 3 snap faces + Iso + 3 visual faces --- */
const fr = renderNav('app/project/:id/frame', 'p-w4-flag');
const frRoot = fr.root;
const cubeEl = frRoot.querySelector('[data-navcube]');
const cubeLabel = frRoot.querySelector('[data-navcube-label]');
{
  console.log('\n== G. cube HTML (frame route) ==');
  const faces = frRoot.querySelectorAll('.a2s-navcube-face');
  const snaps = frRoot.querySelectorAll('[data-navcube-face]');
  const visual = faces.filter((f) => f.getAttribute('aria-hidden') === 'true');
  check('G cube: Top / Front / Side snap buttons exist',
    !!frRoot.querySelector('[data-navcube-face="top"]') && !!frRoot.querySelector('[data-navcube-face="front"]') && !!frRoot.querySelector('[data-navcube-face="side"]'));
  check('G cube: Iso button exists', !!frRoot.querySelector('[data-navcube-face="iso"]'));
  check('G cube: 4 snap targets (top/front/side/iso), got ' + snaps.length, snaps.length === 4);
  check('G cube: 6 face elements (3 snap buttons + 3 visual faces), got ' + faces.length, faces.length === 6);
  check('G cube: 3 visual faces (back/left/bottom) are aria-hidden, got ' + visual.length, visual.length === 3);
  check('G cube: no visual face is a snap target (aria-hidden faces carry no data-navcube-face)',
    visual.every((f) => f.getAttribute('data-navcube-face') === null));
  check('G cube: label starts at Isometric', !!cubeLabel && cubeLabel.textContent === 'Isometric', 'label ' + (cubeLabel && cubeLabel.textContent));
}

/* --- H. Cube transform: each snap orients AND the right faces show --- */
{
  console.log('\n== H. cube transform + face snaps ==');
  const t0 = (cubeEl && cubeEl.style.transform) || '';
  check('H iso: cube starts at rotateX(-35deg) rotateY(-45deg)', t0 === 'rotateX(-35deg) rotateY(-45deg)', 'transform ' + t0);
  check('H iso: the visible faces are top, front and RIGHT (not left)',
    JSON.stringify(visibleFaces(t0)) === JSON.stringify(['front', 'right', 'top']), 'visible ' + JSON.stringify(visibleFaces(t0)));
  frRoot.querySelector('[data-navcube-face="top"]').click();
  check('H Top snap: cube turns to rotateX(-90deg)', (cubeEl.style.transform || '') === 'rotateX(-90deg)', 'transform ' + (cubeEl.style.transform || ''));
  check('H Top snap: label reads Top', cubeLabel.textContent === 'Top', 'label ' + cubeLabel.textContent);
  frRoot.querySelector('[data-navcube-face="side"]').click();
  check('H Side snap: cube turns to rotateY(-90deg)', (cubeEl.style.transform || '') === 'rotateY(-90deg)', 'transform ' + (cubeEl.style.transform || ''));
  check('H Side snap: label reads Side', cubeLabel.textContent === 'Side', 'label ' + cubeLabel.textContent);
  frRoot.querySelector('[data-navcube-face="front"]').click();
  check('H Front snap: cube turns to rotateX(0deg) rotateY(0deg)', (cubeEl.style.transform || '') === 'rotateX(0deg) rotateY(0deg)', 'transform ' + (cubeEl.style.transform || ''));
  check('H Front snap: label reads Front', cubeLabel.textContent === 'Front', 'label ' + cubeLabel.textContent);
  frRoot.querySelector('[data-navcube-face="iso"]').click();
  check('H Iso snap: cube returns to rotateX(-35deg) rotateY(-45deg)', (cubeEl.style.transform || '') === 'rotateX(-35deg) rotateY(-45deg)', 'transform ' + (cubeEl.style.transform || ''));
  check('H Iso snap: label reads Isometric', cubeLabel.textContent === 'Isometric', 'label ' + cubeLabel.textContent);
  // Orbit: drag the svg 75px right — theta 45 -> 75, cube follows.
  const fSvg = frRoot.querySelector('[data-frame]').querySelector('svg');
  check('H orbit: the frame svg exists for the drag', !!fSvg);
  if (fSvg) {
    fire(fSvg, 'pointerdown', { pointerType: 'mouse', button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fire(fSvg, 'pointermove', { pointerType: 'mouse', button: 0, pointerId: 1, clientX: 175, clientY: 100 });
    fire(fSvg, 'pointerup', { pointerType: 'mouse', button: 0, pointerId: 1, clientX: 175, clientY: 100 });
    check('H orbit: dragging the model 75px right turns the cube to rotateY(-75deg)',
      (cubeEl.style.transform || '') === 'rotateX(-35deg) rotateY(-75deg)', 'transform ' + (cubeEl.style.transform || ''));
    check('H orbit: label reads Orbit', cubeLabel.textContent === 'Orbit', 'label ' + cubeLabel.textContent);
  }
}

/* --- I. Cube CSS: centred in its scene, inside the worksheet --- */
{
  console.log('\n== I. cube CSS (injected stylesheet) ==');
  const css = styleText();
  check('I CSS: the workbench style is injected', css.length > 1000, 'style length ' + css.length);
  check('I CSS: scene is a centred flex box at desktop', cascadeProp(css, '.a2s-navcube-scene', 1280, 'display') === 'flex', 'display ' + cascadeProp(css, '.a2s-navcube-scene', 1280, 'display'));
  check('I CSS: scene is a centred flex box at 390px', cascadeProp(css, '.a2s-navcube-scene', 390, 'display') === 'flex', 'display ' + cascadeProp(css, '.a2s-navcube-scene', 390, 'display'));
  check('I CSS: cube margin is 0 at desktop (centred, not offset)', cascadeProp(css, '.a2s-navcube-cube', 1280, 'margin') === '0', 'margin ' + cascadeProp(css, '.a2s-navcube-cube', 1280, 'margin'));
  check('I CSS: cube margin is 0 at 390px', cascadeProp(css, '.a2s-navcube-cube', 390, 'margin') === '0', 'margin ' + cascadeProp(css, '.a2s-navcube-cube', 390, 'margin'));
  check('I CSS: navcube sits 12px from the top at desktop', cascadeProp(css, '.a2s-navcube', 1280, 'top') === '12px', 'top ' + cascadeProp(css, '.a2s-navcube', 1280, 'top'));
  check('I CSS: navcube sits 48px from the right at desktop', cascadeProp(css, '.a2s-navcube', 1280, 'right') === '48px', 'right ' + cascadeProp(css, '.a2s-navcube', 1280, 'right'));
  check('I CSS: navcube sits 28px from the right at 390px', cascadeProp(css, '.a2s-navcube', 390, 'right') === '28px', 'right ' + cascadeProp(css, '.a2s-navcube', 390, 'right'));
  check('I CSS: scene is 88px at desktop', cascadeProp(css, '.a2s-navcube-scene', 1280, 'width') === '88px', 'width ' + cascadeProp(css, '.a2s-navcube-scene', 1280, 'width'));
  check('I CSS: scene is 48px at 390px', cascadeProp(css, '.a2s-navcube-scene', 390, 'width') === '48px', 'width ' + cascadeProp(css, '.a2s-navcube-scene', 390, 'width'));
  check('I CSS: visual faces never take pointer events', cascadeProp(css, '.a2s-navcube-face[aria-hidden="true"]', 1280, 'pointer-events') === 'none', 'pointer-events ' + cascadeProp(css, '.a2s-navcube-face[aria-hidden="true"]', 1280, 'pointer-events'));
  // Projected iso extent of the cube, from the CSS rotation
  // matrices AND the cube's real centre in its scene: flex
  // centring puts the centre at scene/2; the old block layout put
  // it at margin + half (32px of 88 desktop, 16px of 48 phone),
  // which is what poked the cube 9.1px left / 12px above the scene.
  // The cube must CLEAR the worksheet's top edge (2px minimum —
  // the old layout sat flush at y ~= 0, the reported "cut off"
  // look) and its left/right edges.
  function cubeCentre(css, width, sceneSize, half) {
    if (cascadeProp(css, '.a2s-navcube-scene', width, 'display') === 'flex') return sceneSize / 2;
    return (parseFloat(cascadeProp(css, '.a2s-navcube-cube', width, 'margin') || '0') || 0) + half;
  }
  {
    const extD = projectedExtent(28, 440, 45, 35);
    const cD = cubeCentre(css, 1280, 88, 28);
    const topD = 12 + cD + extD.minY, leftD = cD + extD.minX, rightD = 48 + (88 - cD - extD.maxX);
    check('I extent desktop: centred cube clears the top (' + topD.toFixed(1) + 'px), left (' + leftD.toFixed(1) + 'px) and right (' + rightD.toFixed(1) + 'px) edges',
      topD >= 2 && leftD >= 0 && rightD >= 0, 'top ' + topD.toFixed(1) + ' left ' + leftD.toFixed(1) + ' rightDist ' + rightD.toFixed(1));
  }
  {
    const extP = projectedExtent(14, 240, 45, 35);
    const cP = cubeCentre(css, 390, 48, 14);
    const topP = 12 + cP + extP.minY, leftP = cP + extP.minX, rightP = 28 + (48 - cP - extP.maxX);
    check('I extent phone: centred cube clears the top (' + topP.toFixed(1) + 'px), left (' + leftP.toFixed(1) + 'px) and right (' + rightP.toFixed(1) + 'px) edges',
      topP >= 2 && leftP >= 0 && rightP >= 0, 'top ' + topP.toFixed(1) + ' left ' + leftP.toFixed(1) + ' rightDist ' + rightP.toFixed(1));
  }
}

/* --- J. Sheet card: the frame card is top-aligned, not centred --- */
{
  console.log('\n== J. frame sheet card ==');
  check('J card: the frame worksheet carries a2s-ws-frame', fr.html.indexOf('a2s-ws-frame') !== -1);
  const css = styleText();
  // cascadeProp returns the first token of the shorthand, so
  // 'margin: 0 auto' resolves to '0' — the top margin, not auto.
  check('J card: .a2s-ws-frame .a2s-ws-sheet-card has top margin 0 (not auto)',
    cascadeProp(css, '.a2s-ws-frame .a2s-ws-sheet-card', 1280, 'margin') === '0',
    'margin ' + cascadeProp(css, '.a2s-ws-frame .a2s-ws-sheet-card', 1280, 'margin'));
}

/* --- K. Widget box fits the canvas at both widths --- */
{
  console.log('\n== K. navcube widget box ==');
  const css = styleText();
  const topD = parseInt(cascadeProp(css, '.a2s-navcube', 1280, 'top') || '0', 10);
  const sceneD = parseInt(cascadeProp(css, '.a2s-navcube-scene', 1280, 'height') || '0', 10);
  const gapD = parseInt(cascadeProp(css, '.a2s-navcube', 1280, 'gap') || '0', 10);
  const isoD = parseInt(cascadeProp(css, '.a2s-navcube-iso', 1280, 'min-height') || '0', 10);
  const boxD = topD + sceneD + gapD + isoD;
  check('K widget desktop: the whole widget (' + boxD + 'px tall) fits in the top of the canvas',
    boxD > 0 && boxD < 200, 'box ' + topD + '+' + sceneD + '+' + gapD + '+' + isoD + '=' + boxD);
  const topP = parseInt(cascadeProp(css, '.a2s-navcube', 390, 'top') || '0', 10);
  const sceneP = parseInt(cascadeProp(css, '.a2s-navcube-scene', 390, 'height') || '0', 10);
  const gapP = parseInt(cascadeProp(css, '.a2s-navcube', 390, 'gap') || '0', 10);
  const isoP = parseInt(cascadeProp(css, '.a2s-navcube-iso', 390, 'min-height') || '0', 10);
  const boxP = topP + sceneP + gapP + isoP;
  check('K widget phone: the whole widget (' + boxP + 'px tall) fits in the top of the canvas',
    boxP > 0 && boxP < 200, 'box ' + topP + '+' + sceneP + '+' + gapP + '+' + isoP + '=' + boxP);
  const rightP = parseInt(cascadeProp(css, '.a2s-navcube', 390, 'right') || '0', 10);
  const sceneW = parseInt(cascadeProp(css, '.a2s-navcube-scene', 390, 'width') || '0', 10);
  check('K widget phone: right offset + scene width (' + (rightP + sceneW) + 'px) fits inside 390px',
    rightP + sceneW > 0 && rightP + sceneW < 390, 'right ' + rightP + ' + scene ' + sceneW);
}

console.log('\n' + passes + ' passed, ' + failures + ' failed.');
if (failures > 0) {
  console.log('VERIFY-FIX-ROUND2-W4 FAILED');
  process.exit(1);
}
console.log('ALL FIX-ROUND2-W4 CHECKS PASSED');
