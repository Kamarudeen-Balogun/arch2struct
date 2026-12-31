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
 *     74 column hit lines (22 + 26 + 26), stair-top fill #93C5FD and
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
  return {
    total: polys.length, degen, byFill, lines,
    bboxW: maxX - minX, bboxH: maxY - minY,
    bbox: [minX, minY, maxX, maxY].map((n) => Math.round(n * 10) / 10),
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
  eq(iso.lines, 74, 'iso: one hit line per column (74)');
  check((iso.byFill['#93C5FD'] || 0) > 0, 'iso: stair flights draw (stair-top fill #93C5FD present, ' + (iso.byFill['#93C5FD'] || 0) + ')');
  check((iso.byFill['#E5E7EB'] || 0) === 12, 'iso: four slab-top strips per floor around the stairwell opening (fill #E5E7EB x12, got ' + (iso.byFill['#E5E7EB'] || 0) + ')');
  check((iso.byFill['#0F172A'] || 0) > 0, 'iso: columns draw (navy fill #0F172A present, ' + (iso.byFill['#0F172A'] || 0) + ')');
  check((iso.byFill['#00497F'] || 0) > 0, 'iso: beams draw (cobalt fill #00497F present, ' + (iso.byFill['#00497F'] || 0) + ')');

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

/* --- bungalow (single storey, no stairs) ------------------------------- */
{
  console.log('\n== bungalow frame (single storey) ==');
  const b = data.EXAMPLES.find((e) => e.id === 'bungalow');
  const project = { id: 'bungalow', name: b.name, storeys: b.storeys, prefs: data.defaultPrefs(), overrides: {} };
  const layouts = engine.checkContinuity(project.storeys.map((f) => engine.generateLayout(f, data.defaultPrefs())));
  const iso = renderPreset(project, layouts, 'iso');
  console.log('  iso: ' + iso.total + ' polygons, ' + iso.degen + ' degenerate, bbox ' + JSON.stringify(iso.bbox));
  check(iso.total > 50, 'bungalow iso: frame draws (' + iso.total + ' polygons)');
  eq(iso.degen, 0, 'bungalow iso: no degenerate polygon');
  check(iso.bboxW > 200 && iso.bboxH > 100, 'bungalow iso: frame spans a real area of the canvas');
  check((iso.byFill['#0F172A'] || 0) > 0, 'bungalow iso: columns draw');
  check((iso.byFill['#00497F'] || 0) > 0, 'bungalow iso: beams draw');
}

console.log('\n' + (failures.length === 0 ? 'ALL FRAME CHECKS PASSED' : failures.length + ' FRAME CHECK(S) FAILED:'));
failures.forEach((f) => console.log('  - ' + f));
process.exit(failures.length === 0 ? 0 : 1);
