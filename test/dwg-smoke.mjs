#!/usr/bin/env node
/* Arch2Struct MVP — test/dwg-smoke.mjs
 *
 * DWG integration smoke test. Uses the SAME vendored loader the page
 * uses (js/vendor/cadkit/cadkit_wasm.js) initialised with the wasm
 * from the jsDelivr CDN (js/dwg.js CDN_WASM_URL) — the exact call the
 * page makes — and the SAME code path (js/dwg.js convertWithCadkit /
 * applyDwgSelection), then the existing DXF parser + placement engine.
 * The wasm binary is NOT in the repo (the repo tooling cannot push
 * non-UTF-8 files), so the test fetches it from the CDN, pins it by
 * size + SHA-256, and hash-checks the local vendored copy against it
 * (the local copy is kept in the repo as the same binary, not loaded).
 * Run from ~/workspace/arch2struct/mvp:
 *   node test/dwg-smoke.mjs
 * (Needs network access to cdn.jsdelivr.net — that is the point: the
 * live site loads the wasm from there too.)
 *
 * What it checks on the owner's real file
 * (~/workspace/user/files/Complete_2_Storey_CAD_FILE_11_7gl2.dwg):
 *   - CDN wasm fetch: HTTP 200, application/wasm, CORS *, size
 *     2,686,432 B, SHA-256 matches the pinned hash; local vendored
 *     copy is the same binary
 *   - conversion succeeds; format dwg, version AC1018, 32 layers,
 *     6,150 model-space entities, 0 warnings
 *   - A-WALL's 285 LINEs and the `line` layer linework survive
 *   - views are detected (3 Y-bands) and a plan view is the default
 *   - trimming (retainLayers + purgeUnused) drops the converted DXF
 *     from ~19 MB to well under the 50 MB cap, and the G-IMPT junk
 *     is gone from the trimmed DXF
 *   - failure paths: corrupt (truncated), garbage and empty inputs
 *     produce typed errors with a friendly message naming the reason
 *     and the DXF fallback; the 50 MB limit is enforced
 *   - the engine runs end-to-end on the picked view (reported, not
 *     asserted sane — see below)
 *
 * ENGINE NOTE (separate cleanup problem, NOT a converter verdict):
 * this drawing draws walls as double lines on a generic layer, so the
 * v1 engine proposes hundreds of columns per floor. That is expected
 * here and is reported, never asserted as sane and never "fixed" in
 * this integration. The converter's criterion is the conversion
 * itself: layers and wall entities survive it.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dwg = require(join(ROOT, 'js', 'dwg.js'));
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));

const DWG_PATH = '/home/hatch/workspace/user/files/Complete_2_Storey_CAD_FILE_11_7gl2.dwg';

const failures = [];
function check(cond, msg) {
  if (cond) console.log('  PASS  ' + msg);
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + expected + ', got ' + actual + ')');
}

// The page loads the wasm from the jsDelivr CDN (js/dwg.js passes the
// CDN URL to the loader's default init). Test exactly that path: fetch
// the wasm, pin it by size + SHA-256, and init the vendored loader with
// the CDN URL — the same call the page makes. The local vendored .wasm
// is NOT loaded here (it is not on remote); it is only hash-checked so
// the copy kept in the repo stays the same binary.
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
console.log('== CDN wasm: ' + dwg.CDN_WASM_URL + ' ==');
let cdnBytes = null;
try {
  const res = await fetch(dwg.CDN_WASM_URL);
  check(res.ok, 'CDN wasm fetch returns HTTP 200 (got ' + res.status + ')');
  check(res.headers.get('content-type') === 'application/wasm', 'CDN serves the wasm as application/wasm');
  check(res.headers.get('access-control-allow-origin') === '*', 'CDN allows cross-origin fetch (Access-Control-Allow-Origin: *)');
  cdnBytes = Buffer.from(await res.arrayBuffer());
} catch (e) {
  check(false, 'CDN wasm fetch succeeds (' + (e && e.message ? e.message : e) + ')');
}
if (!cdnBytes) {
  console.log('\n' + failures.length + ' CHECK(S) FAILED:');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
eq(cdnBytes.length, dwg.CDN_WASM_BYTES, 'CDN wasm size is 2,686,432 bytes');
eq(sha256(cdnBytes), dwg.CDN_WASM_SHA256, 'CDN wasm SHA-256 matches the pinned hash');
const localWasm = readFileSync(join(ROOT, 'js', 'vendor', 'cadkit', 'cadkit_wasm_bg.wasm'));
eq(sha256(localWasm), dwg.CDN_WASM_SHA256, 'local vendored wasm is the same binary as the CDN copy');

const cadkit = await import(join(ROOT, 'js', 'vendor', 'cadkit', 'cadkit_wasm.js'));
await cadkit.default({ module_or_path: dwg.CDN_WASM_URL });
console.log('  loader initialised from the CDN URL (the page’s exact call)');

const bytes = readFileSync(DWG_PATH);
console.log('== real file: ' + DWG_PATH + ' (' + bytes.length + ' bytes) ==');
check(dwg.validateUploadSize(bytes.length, 'test.dwg') === null, '4.5 MB .dwg is under the 50 MB cap');

const t0 = Date.now();
const session = dwg.convertWithCadkit(cadkit, bytes, (stage, detail) => console.log('  [' + stage + '] ' + detail));
console.log('  convert wall time: ' + (Date.now() - t0) + ' ms');
eq(session.format, 'dwg', 'format is dwg');
eq(session.version, 'AC1018', 'version AC1018 (AutoCAD 2004)');
eq(session.layerCount, 32, '32 layers');
eq(session.entityCount, 6150, '6,150 model-space entities');
eq(session.warnings.length, 0, '0 conversion warnings');
console.log('  full converted DXF: ' + session.fullDxfBytes + ' bytes (' + dwg.fmtMB(session.fullDxfBytes) + ')');
check(session.fullDxfBytes < dwg.MAX_UPLOAD_BYTES, 'full converted DXF is under the 50 MB cap (cadkit output; an ODA-style 33 MB re-upload now fits too)');

// A-WALL's 285 LINEs survive: check the live document stats, not the
// parsed DXF (the parser counts wall segments, the doc counts entities).
const stats0 = session.doc.stats(0);
eq(stats0.layers['A-WALL'], 285, 'A-WALL still holds 285 model-space entities');
eq(stats0.kinds.line, 3949, 'model-space LINE count is 3,949');
eq(stats0.kinds.polyline, 500, 'model-space LWPOLYLINE/POLYLINE count is 500');
check((session.layers.find((l) => l.name === 'line') || {}).walls > 3000,
  '`line` layer linework survives (' + (session.layers.find((l) => l.name === 'line') || {}).walls + ' wall segments parsed)');
check(session.layers.find((l) => l.name === 'G-IMPT') === undefined,
  'G-IMPT has no parsed wall segments (junk lives inside blocks only)');

console.log('  views detected: ' + session.views.length);
session.views.forEach((v) => console.log('    ' + v.label + '  x ' + v.x0 + '–' + v.x1 + '  y ' + v.y0 + '–' + v.y1));
check(session.views.length >= 3, 'at least 3 stacked views detected (Y-bands)');
check(!!session.defaultView, 'a default view is picked');
check(session.defaultView.hasDoors === true, 'default view has door lines (a floor plan, not an elevation)');

// Pick the plan views in drawing order (left to right) as the storeys,
// the way the UI would: the user picks one view per storey, defaulting
// to the idx-th plan. NOTE: sorting by y0 first is WRONG here — the
// ground plan's lowest wall sits higher (y0 562.08 m) than first/second
// (560.71 m), so a y0-first sort puts the ground plan LAST and the old
// global default handed the ground floor the first-floor plan (26/32
// instead of 22/26). dwg.planViews sorts by x0 (left to right).
const planViews = dwg.planViews(session.views);
console.log('  plan views (door lines): ' + planViews.length);
check(planViews.length === 3, '3 plan views for ground + first + second (got ' + planViews.length + ')');
check(planViews[0].x0 < planViews[1].x0 && planViews[1].x0 < planViews[2].x0,
  'plan views run left to right (x0 ' + planViews.map((v) => v.x0).join(' < ') + ')');
check(planViews[0].walls === 490 && planViews[1].walls === 568 && planViews[2].walls === 568,
  'ground plan is the leftmost and smallest (490 wall segments vs 568/568)');
check(dwg.defaultViewForStorey(session.views, 0) === planViews[0],
  'default view for the ground floor is the leftmost plan (ground, not first)');
check(dwg.defaultViewForStorey(session.views, 1) === planViews[1],
  'default view for the first floor is the middle plan');
check(dwg.defaultViewForStorey(session.views, 2) === planViews[2],
  'default view for the second floor is the rightmost plan');
check(dwg.defaultViewForStorey(session.views, 9) === planViews[2],
  'default view clamps to the last plan when the drawing holds fewer plans than storeys');

const prefs = data.defaultPrefs();
const layouts = [];
for (let i = 0; i < Math.min(3, planViews.length); i++) {
  const view = planViews[i];
  const layers = dwg.defaultLayersForView(view);
  console.log('  storey ' + (i + 1) + ': ' + view.label);
  console.log('    default layers: ' + JSON.stringify(layers));
  check(!layers.includes('G-IMPT'), 'storey ' + (i + 1) + ': G-IMPT excluded by default');
  check(!layers.includes('Grids'), 'storey ' + (i + 1) + ': Grids excluded by default');
  check(layers.includes('line'), 'storey ' + (i + 1) + ': `line` layer ticked by default');
  const t1 = Date.now();
  const applied = dwg.applyDwgSelection(session, layers, view);
  console.log('    trim+apply ms: ' + (Date.now() - t1) + ' — trimmed DXF ' + applied.dxfBytes + ' bytes (' + dwg.fmtMB(applied.dxfBytes) + ')');
  check(applied.dxfBytes < dwg.MAX_UPLOAD_BYTES, 'storey ' + (i + 1) + ': trimmed DXF well under the 50 MB cap');
  check(applied.dxfBytes < session.fullDxfBytes / 5, 'storey ' + (i + 1) + ': trimmed DXF is under a fifth of the full conversion');
  check(!applied.dxfText.includes('G-IMPT'), 'storey ' + (i + 1) + ': trimmed DXF contains no G-IMPT references');
  check(applied.walls.length > 0, 'storey ' + (i + 1) + ': view yields walls (' + applied.walls.length + ')');
  const xs = applied.walls.flatMap((w) => [w.x1, w.x2]);
  const ys = applied.walls.flatMap((w) => [w.y1, w.y2]);
  check(Math.min(...xs) >= 0 && Math.min(...ys) >= 0, 'storey ' + (i + 1) + ': origin normalised to 0,0 (min ' + Math.min(...xs) + ',' + Math.min(...ys) + ')');
  console.log('    normalised extent: ' + Math.max(...xs).toFixed(1) + ' × ' + Math.max(...ys).toFixed(1) + ' m, ' + applied.walls.length + ' walls, ' + applied.texts.length + ' texts');
  const rooms = engine.buildRooms(applied.walls, applied.texts);
  console.log('    rooms found: ' + rooms.length);
  const layout = engine.generateLayout({ walls: applied.walls, rooms, level: i }, prefs);
  layouts.push(layout);
  console.log('    ENGINE (raw, uncleaned drawing): ' + layout.stats.columns + ' columns, ' + layout.stats.beams + ' beams, longest span ' + layout.stats.longestSpan + ' m');
}
if (layouts.length === 3) {
  console.log('\n  ENGINE RAW RESULT (honest report, NOT a sane layout):');
  layouts.forEach((l, i) => console.log('    floor ' + (i + 1) + ': ' + l.stats.columns + ' columns, ' + l.stats.beams + ' beams, longest ' + l.stats.longestSpan + ' m'));
  console.log('    The v1 engine cannot take this drawing as-is: walls are double lines on a generic');
  console.log('    layer, so it proposes hundreds of columns per floor. That is a separate cleanup-step');
  console.log('    problem, not a converter failure — the conversion above is what this test verifies.');
}
session.free();

// -- failure paths ----------------------------------------------------------
console.log('\n== failure paths ==');
function expectFriendly(label, fn, needle) {
  try {
    fn();
    console.log('  FAIL  ' + label + ': conversion succeeded unexpectedly');
    failures.push(label + ': expected an error');
  } catch (e) {
    const msg = dwg.friendlyDwgError(e);
    const ok = msg.includes(needle) && /DXF/i.test(msg);
    check(ok, label + ': friendly error names the reason + DXF fallback (' + e.kind + ' — "' + msg.slice(0, 90) + '…")');
  }
}
const half = bytes.subarray(0, Math.floor(bytes.length / 2));
expectFriendly('corrupt (truncated to 50%)', () => dwg.convertWithCadkit(cadkit, half), 'corrupt');
const cdnMsg = dwg.friendlyDwgError({ kind: 'cdn_unavailable' });
check(/internet/i.test(cdnMsg) && /DXF/i.test(cdnMsg),
  'CDN-unavailable error tells the user to check the connection + the DXF fallback ("' + cdnMsg.slice(0, 80) + '…")');
const garbage = Buffer.alloc(10000, 0x41);
expectFriendly('garbage (10,000 × "A")', () => dwg.convertWithCadkit(cadkit, garbage), 'does not look like a DWG');
expectFriendly('empty file', () => dwg.convertWithCadkit(cadkit, new Uint8Array(0)), 'does not look like a DWG');
check(dwg.validateUploadSize(51 * 1024 * 1024, 'big.dwg') !== null, '51 MB file is refused by the 50 MB limit');
check(dwg.validateUploadSize(50 * 1024 * 1024, 'edge.dwg') === null, 'exactly 50 MB is allowed');
check(dwg.validateUploadSize(33 * 1024 * 1024, 'converted.dxf') === null, '33 MB converted DXF is admitted (the owner\u2019s file; the old 25 MB cap rejected it)');
eq(dwg.MAX_UPLOAD_BYTES, 50 * 1024 * 1024, 'MAX_UPLOAD_BYTES is 50 MB');

console.log('\n' + (failures.length === 0 ? 'ALL CHECKS PASSED' : failures.length + ' CHECK(S) FAILED:'));
failures.forEach((f) => console.log('  - ' + f));
process.exit(failures.length === 0 ? 0 : 1);
