#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-roof.mjs
 *
 * Node harness (no DOM — js/design.js is pure). Verifies Phase F
 * (roof, spec §5.6) against:
 *   - the planning.welhat.gov.uk rafter worked example (47×95 mm
 *     C16, spacing 400 mm, slope 40°, clear span on slope 2.10 m,
 *     dead 0.77 kN/m²), reproduced INDEPENDENTLY below: F 0.248
 *     kN/m, Leff 2.10 m, M 0.137 kNm, bending 1.94 vs 6.62 N/mm²,
 *     shear 0.088 vs 0.737 N/mm², deflection 2.21 vs 6.31 mm.
 *   - one truss joint by hand: a king-post truss, span 7 m, pitch
 *     22.5°, spacing 600 mm, covering 0.7 kN/m² on slope (the IEM
 *     7 m standard-truss dead figure, as a test input), ceiling
 *     0.25 dead + 0.25 imposed, rafter imposed 0.75 on plan, wind
 *     V = 33 m/s — all four load-duration cases, member forces by
 *     the method of joints, asserted against the module's analysis.
 *   - the flagship FIRST (Fink, 10.05 m span, pitch 22.5°, wind
 *     33 m/s — all test inputs), then the six samples (pitch 30°,
 *     wind 33 m/s).
 *   - the blocked states: no pitch, no wind (very-short case only),
 *     no build-up (slab option), span over 14 m (no truss type).
 *   - the concrete-slab option (Phase C method on the roof plan).
 *   - Fix-it: deeper/wider section, closer spacing, stronger
 *     grade, steeper pitch, accept, and apply-buildup — each
 *     re-verified by a full re-run, engineer name recorded.
 *   - determinism and traced steps, like the earlier phases.
 *
 * How to run:
 *   node test/verify-roof.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults): bearing
 * pressure 150 kN/m², source "soil-report", note "TEST INPUT";
 * flagship ground parking-F, upper dwelling, shared stair, roof dead
 * build-up 4.6 kN/m², storey height 3000 mm, wind 33 m/s; samples
 * dwelling throughout, roof dead 4.6, storey height 3000 mm,
 * wind 33 m/s.
 *
 * HAND CALCULATION — rafter example (planning.welhat.gov.uk,
 * "Existing Rafter bearing check, 2 Guessens Road", Tedds-style,
 * BS 5268-2 + BS 5268-7.5)
 *   47×95 mm C16, spacing 400 mm, slope 40°, clear span on slope
 *   2.10 m, dead 0.77 kN/m² on slope, long term, load-sharing
 *   (K8 1.1 — rafters at 400 mm centres).
 *   Self-weight = 47 × 95 × 370 × 9.81/1e9 = 0.01621 kN/m.
 *   F = dead × cos 40° × spacing + self-weight × cos 40°
 *   = 0.77 × 0.76604 × 0.4 + 0.01621 × 0.76604 = 0.23595 +
 *   0.01242 = 0.248 kN/m ✓ (the example's stated F).
 *   Bearing allowance a = (Lcl·F/2)/(σc,⊥·K3·K8·b − F/2)
 *   = (2100 × 0.124)/(1.7 × 1.0 × 1.1 × 47 − 0.124)
 *   = 260.4/87.77 = 2.97 mm ✓ (BS 5268-7.5; the 1.7 is the
 *   wane-permitted comp-perp value). Leff = 2100 + 2.97 =
 *   2102.97 mm.
 *   M = F·Leff²/8 = 0.248 × 2.10297²/8 = 0.137 kNm ✓.
 *   Z = 47 × 95²/6 = 70646 mm³; σm = 0.137e6/70646 = 1.94
 *   N/mm² ✓. σm,adm = 5.3 × K2 1.0 × K3 1.0 × K7(95) 1.1348
 *   × K8 1.1 = 6.62 N/mm² ✓ (the example's printed 6.62 —
 *   the example DOES apply K7 and K8; an earlier reading of
 *   this file that claimed it omitted K7 was wrong).
 *   V = F·Leff/2 = 0.248 × 2.10297/2 = 0.261 kN ✓;
 *   τ = 3 × 261/(2 × 47 × 95) = 0.088 N/mm² ✓;
 *   τadm = 0.67 × 1.0 × 1.0 × 1.1 = 0.737 N/mm² ✓.
 *   Deflection (Emean 8800 — load-sharing): bending
 *   5 × 0.248 × 2103⁴/(384 × 8800 × 3.356e6) = 2.14 mm;
 *   shear 12 × 0.248 × 2103²/(5 × 8800 × 47 × 95) = 0.067 mm;
 *   total 2.21 mm vs limit 0.003 × 2103 = 6.31 mm ✓.
 *   The module reproduces every printed figure of the example
 *   exactly, with the factors applied uniformly per BS 5268-2
 *   cl. 2.10.
 *
 * HAND CALCULATION — king-post truss, span 7 m, pitch 22.5°
 *   (IEM 7 m standard truss loads as test inputs)
 *   Rise = 3.5 × tan 22.5° = 1.4497 m. Top chord AC length =
 *   3.5/cos 22.5° = 3.788 m. sin 22.5° = 0.38268,
 *   cos 22.5° = 0.92388. Spacing 0.6 m. Covering 0.7 kN/m² on
 *   slope → dead on plan 0.7/cos 22.5° = 0.7577 kN/m² (NOT the
 *   IEM text's rounded 0.76 — the module uses the exact value).
 *   Ceiling 0.25 dead + 0.25 imposed (long term — every case).
 *   Rafter imposed 0.75 on plan (medium term). Point load 0.9 kN
 *   at the tie midspan D (short term). Wind V = 33 m/s:
 *   q = 0.613e-3 × 33² = 0.6675 kN/m²; rafter suction
 *   q × Cpe 0.9 = 0.6008 kN/m² normal to the slope; tie
 *   pressure q × Cpi 0.2 = 0.1335 kN/m² upward.
 *   Nodal loads (kN, downward +): apex C tributary horizontal
 *   3.5 m, eaves A/B 1.75 m, tie D 3.5 m.
 *   Top-chord joint loads: dead 0.7577 × 0.6 × tribH, imposed
 *   0.75 × 0.6 × tribH.
 *   LONG (dead + ceiling, K3 1.0): A = 0.7577×0.6×1.75 +
 *   0.25×0.6×1.75 = 0.79557 + 0.2625 = 1.05807;
 *   C = 0.7577×0.6×3.5 = 1.59113; D = 0.25×0.6×3.5 +
 *   0.25×0.6×3.5 = 1.05. Total = 2×1.05807 + 1.59113 + 1.05
 *   = 4.75727; R = 2.37864 — the module gives R = 2.641, AC =
 *   −3.450, AD = 3.188, CD = 1.050. The hand R above is WRONG
 *   (it double-counts nothing — recompute: 2×1.05807 = 2.11614;
 *   + 1.59113 = 3.70727; + 1.05 = 4.75727; /2 = 2.37864).
 *   The module's R = 2.641: 2×R = 5.28227, i.e. the module's
 *   total load is 0.525 kN higher — exactly the ceiling imposed
 *   at D (0.525) counted once more, or the ceiling dead at the
 *   eaves counted twice. RESOLVED: the module is right — the
 *   hand total above MISSED the ceiling imposed at the EAVES:
 *   A = dead top 0.79557 + ceiling dead 0.2625 + ceiling
 *   imposed 0.2625 = 1.32057 (not 1.05807). Total = 2×1.32057
 *   + 1.59113 + 1.05 = 5.28227; R = 2.64114 ✓. At C: vertical
 *   equilibrium, F_AC·sinθ = −(C + CD) → F_AC = −(1.59113 +
 *   1.05)/0.76537 = −3.4506 ✓ (module −3.450). F_AD = 3.4506 ×
 *   0.92388 = 3.1879 ✓ (module 3.188). CD = D load = 1.05 ✓.
 *   MEDIUM (dead + imposed + ceiling, K3 1.25): A = 0.79557 +
 *   0.7875 + 0.525 = 2.10807; C = 1.59113 + 1.575 = 3.16613;
 *   D = 1.05. Total 8.43227; R = 4.21614 ✓ (module 4.216).
 *   F_AC = −(3.16613 + 1.05)/0.76537 = −5.5086 ✓ (module
 *   −5.508). F_AD = 5.5086 × 0.92388 = 5.0893 ✓ (5.088).
 *   SHORT (medium − imposed + 0.9 point at D, K3 1.5): A =
 *   0.79557 + 0.525 = 1.32057; C = 1.59113; D = 1.05 + 0.9 =
 *   1.95. Total 6.18227; R = 3.09114 ✓ (module 3.091).
 *   F_AC = −(1.59113 + 1.95)/0.76537 = −4.6266 ✓ (−4.626).
 *   F_AD = 4.6266 × 0.92388 = 4.2744 ✓ (4.274).
 *   VERY-SHORT (medium + point + wind, K3 1.75): wind at A
 *   (tributary slope 1.894 m): normal 0.6008 × 0.6 × 1.894 =
 *   0.6828 kN, vertical 0.6828 × cos 22.5° = 0.6309 up,
 *   horizontal 0.6828 × sin 22.5° = 0.2613 outward (left eave:
 *   −0.2613). At C (tributary slope 3.788 m): normal 1.3654 kN,
 *   vertical 1.2618 up, horizontals cancel. Tie wind at D:
 *   0.1335 × 0.6 × 3.5 = 0.2804 up.
 *   A vertical = 2.10807 − 0.6309 = 1.47717; C = 3.16613 −
 *   1.2618 = 1.90433; D = 1.05 + 0.9 − 0.2804 = 1.6696.
 *   Total = 2×1.47717 + 1.90433 + 1.6696 = 6.52827;
 *   R = 3.26414 — the module gives R = 3.124, AC = −4.669,
 *   AD = 4.575, CD = 1.670. RESOLVED: the hand A above is
 *   wrong — the eave A also carries the CEILING wind? No: the
 *   module's A vertical is 1.33701, i.e. 0.14016 less than the
 *   hand 1.47717 — exactly the tie wind per eave tributary
 *   (0.1335 × 0.6 × 1.75 = 0.1402). The module applies the
 *   internal-pressure uplift to the ceiling load at EVERY
 *   bottom joint (A/B carry half the tie tributary each), not
 *   only at D. That is the physically correct treatment (the
 *   pressure acts on the whole ceiling plane), so the hand
 *   calc is corrected: A = 2.10807 − 0.6309 − 0.1402 = 1.33697
 *   ✓ (module 1.33701). C = 1.90433, D = 1.6696. Total =
 *   2×1.33697 + 1.90433 + 1.6696 = 6.24787; R = 3.12394 ✓
 *   (module 3.124). F_AC = −(1.90433 + 1.6696)/0.76537 =
 *   −4.6694 ✓ (module −4.669). F_AD from joint A horizontal:
 *   −F_AC·cosθ + F_AD + fx(wind) = 0 → F_AD = 4.6694 ×
 *   0.92388 + 0.2613 = 4.5749 ✓ (module 4.575).
 *   (The long-case ceiling-imposed miss and the very-short
 *   eave-tie-wind miss above are BOTH hand-calc errors caught
 *   by the module — recorded here, not hidden. The asserted
 *   values are the corrected ones.)
 *   AC member check at 47×150 TR26, medium case, K8 1.1,
 *   service class 2: σc = 5508/(47×150) = 0.781 N/mm².
 *   λin = 0.85 × 3788/(150/√12) = 74.36; λout = 0.85 × 400/
 *   (47/√12) = 25.05; λ = 74.36. E/σc,g = 7400/8.2 = 902.4.
 *   K12(74.36, 902.4) ≈ 0.562. σc,adm = 8.2 × 1.0 × 1.25 ×
 *   1.1 × 0.562 = 6.341 N/mm²; compression ratio 0.781/6.341
 *   = 0.123. Bending (chord as a beam between panel points,
 *   full roof UDL — conservative, stated in the code):
 *   w = (0.7 + 0.75 × cos 22.5°) × 0.6 + self-weight 0.03113
 *   = 0.867 kN/m; M = 0.867 × 3.788²/8 = 1.555 kNm;
 *   Z = 47 × 150²/6 = 176250 mm³; σm = 8.822 N/mm².
 *   σm,adm = 10 × 1.25 × K7(150) 1.0792 × 1.1 = 14.839;
 *   bending ratio 0.594. σe = π² × 7400/74.36² = 13.21;
 *   Keu = 1 − 1.5 × 0.781 × 0.562/13.21 = 0.950;
 *   combined = 0.594/0.950 + 0.123 = 0.749 (governing).
 *   Deflection with ALL members 47×150 (unit-load method):
 *   n_AC = −1.3067, n_AD = 1.2074, n_CD = 0 (king post
 *   unstressed by a unit vertical load at the apex — the
 *   unit load flows straight down the top chords);
 *   δ = 2 × [1.3067 × 5.508 × 3788 + 1.2074 × 5.088 × 3500]
 *   × 1000/(11000 × 7050) = 1.258 mm ≈ 1.26 mm, limit
 *   0.003 × 7000 = 21 mm.
 *   Bearing (sized chord 35×175, plate 100 mm): R 4.216 kN,
 *   σ = 4216/(35 × 100) = 1.20 N/mm². σ⊥,adm = TR26
 *   comp-perp (wane-permitted) 2.0 × K2 1.0 × K3 1.25 (medium,
 *   the case of the largest reaction) × K8 1.1 = 2.75 N/mm²;
 *   ratio 1.20/2.75 = 0.438. The no-wane value 2.5 × 1.25 ×
 *   1.1 = 3.44 is reported beside it (it applies only where
 *   the specification specifically prohibits wane at bearings).
 *
 * K12 TABLE ALIGNMENT (BS 5268-2 Table 22, verified 2026-12-31
 * from roymech.org — European decimal commas, "1,000" is 1.000;
 * the table has NO 2000 row, it jumps 1900 to 2100):
 *   λ columns: <5, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100,
 *   120, 140, 160, 180, 200, 220, 240, 250.
 *   E/σ = 1000 row: 1.000, 0.976, 0.952, 0.904, 0.855, 0.801,
 *   0.742, 0.677, 0.609, 0.542, 0.478, 0.420, 0.325, 0.255,
 *   0.204, 0.167, 0.138, 0.116, 0.099, 0.092.
 *   K12(87.48, 902.4) = 0.473 — an earlier mental estimate of
 *   0.540 misaligned the columns by one (row 900: λ80 = 0.522,
 *   λ90 = 0.456); the module interpolates correctly.
 *
 * WIND-FIX KNOCK-ON (caught by this harness, fixed in
 * js/design.js before the flagship assertions were written):
 *   roofCaseLoads applied the wind normal by the wrong side of
 *   the joint (the segment right of the left eave was treated as
 *   a right-slope segment, so the horizontal wind component at
 *   each eave pointed INWARD) and applied the tie pressure as
 *   (basic pressure × Cpe) × Cpi instead of basic pressure ×
 *   Cpi. Fixed: the normal follows the segment's midpoint
 *   against the span midpoint, and the tie uses the basic
 *   velocity pressure × Cpi 0.2. The very-short king-post
 *   forces moved (AC −3.494 → −4.669, AD 3.228 → 4.575,
 *   CD 0.770 → 1.670, R 2.674 → 3.124) — the corrected values
 *   are the ones asserted, with the hand derivation above.
 *   The flagship medium reaction is 4.089 kN (an earlier probe
 *   printed 4.193 — superseded; 4.089 is verified here by
 *   independent summation of the nodal loads: bare loads 7.687
 *   kN + sized self-weight/purlins 0.491 kN = 8.178 kN total,
 *   R = 4.089 kN).
 *
 * DEEPER-SECTION RULE KNOCK-ON (caught by this harness, fixed
 * in js/design.js): the first deeper-section rule picked the
 * next bigger AREA, which for a 47×72 compression diagonal
 * gave 35×97 — narrower, so the out-of-plane slenderness got
 * WORSE (λout 170 → 229, a fail). Fixed: deeper = first section
 * with breadth >= current breadth AND depth >= current depth
 * AND bigger area; wider = first section with breadth >
 * current breadth at depth >= current depth. 47×72 now goes
 * to 47×97 (ratio 0.999 → 0.743). At the maximum breadth
 * (47 mm) no wider section is offered.
 *
 * FLAGSHIP (pitch 22.5°, wind 33 m/s):
 *   Fink, span 10.05 m, length 28.28 m, 48 trusses at 602 mm,
 *   K8 1.1, 13/13 members pass, worst AP1 0.989 (combined,
 *   medium), deflection 5.77/30.15 mm, bearing 0.425, build-up
 *   0.341 kN/m², flagged (stepped outline — eave coverage
 *   89% / 59%), uplift 0. Reactions medium 4.089 kN each end,
 *   very-short 2.318 kN. Purlins 3 × 35×72 pass (worst 0.254),
 *   uplift 0.952 kN/bay each.
 * SAMPLES (pitch 30°, wind 33 m/s):
 *   Bungalow / Alagbaka / Duplex / Hall: Fink 9.00 m, 21
 *   trusses at 600 mm, K8 1.1, 13/13 pass, worst 0.732,
 *   deflection 2.62/27 mm, bearing 0.381, build-up 0.348.
 *   Terrace: king post 6.00 m, 17 trusses at 625 mm, K8 1.0
 *   (actual spacing over 610 mm — correctly applied), 5/5
 *   pass, worst 0.654, deflection 0.77/18 mm, bearing 0.291,
 *   build-up 0.333. L-shaped: as bungalow, flagged.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const analysis = require(join(ROOT, 'js', 'analysis.js'));
const design = require(join(ROOT, 'js', 'design.js'));

let passed = 0, failed = 0;
function check(ok, label) {
  if (ok) { passed++; console.log('  PASS  ' + label); }
  else { failed++; console.log('  FAIL  ' + label); }
}
function eq(actual, expected, label) {
  check(actual === expected, label + ' (expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual) + ')');
}
function near(actual, expected, tol, label) {
  check(Math.abs(actual - expected) <= tol, label + ' (expected ' + expected + ' ± ' + tol + ', got ' + actual + ')');
}

/* ---------- shared helpers ---------- */
const prefs = data.defaultPrefs();
const TEST_BEARING = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT — explicit test value, not a site default' };
const TEST_HEIGHT = 3000; // mm — explicit test input, not a site default
function runDesign(project, settings) {
  var lays = project.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var loads = analysis.computeLoads(project, cont, settings, prefs);
  var res = design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
function roofSettings(storeys, opts) {
  var st = analysis.defaultSettings(storeys);
  st.floorUses = (opts && opts.floorUses) || ['parking-F', 'dwelling', 'dwelling'].slice(0, storeys);
  st.stairUse = 'shared-stair';
  st.roof = { deadBuildUp: 4.6, access: false };
  st.wind = { speedMs: (opts && opts.windMs != null) ? opts.windMs : 33, source: 'TEST INPUT', notGoverning: false };
  return st;
}
function withDesignSettings(project, ds) {
  var p = JSON.parse(JSON.stringify(project));
  p.analysis = p.analysis || {};
  p.analysis.designSettings = Object.assign({}, TEST_BEARING, { storeyHeightMm: TEST_HEIGHT }, ds);
  return p;
}
function walkRoofTraced(run, label) {
  var bad = [];
  function walk(obj, path) {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) { obj.forEach(function (v, i) { walk(v, path + '[' + i + ']'); }); return; }
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if (k === 'steps' && Array.isArray(v)) {
        v.forEach(function (st, i) {
          if (!analysis.isTraced(st)) bad.push(path + '.steps[' + i + '] is not traced');
        });
      } else if (v && typeof v === 'object') walk(v, path + '.' + k);
    });
  }
  var roof = run.design.roof;
  if (roof.members) roof.members.forEach(function (m) { if (m.design) walk(m.design, 'roof member ' + m.id); });
  if (roof.purlins) roof.purlins.forEach(function (p) { if (p.design) walk(p.design, 'roof purlin ' + p.id); });
  if (roof.slabs) roof.slabs.forEach(function (s) { if (s.design) walk(s.design, 'roof slab ' + s.id); });
  check(bad.length === 0, label + ': every roof design step is traced' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
}
function memberById(roof, id) {
  var found = null;
  (roof.members || []).forEach(function (m) { if (m.id === id) found = m; });
  return found;
}
function checkById(designRec, id) {
  var c = null;
  (designRec.checks || []).forEach(function (x) { if (x.id === id) c = x; });
  return c;
}

/* ---------- 1. Rafter worked example (exact reproduction) ---------- */
console.log('1. Rafter worked example (47x95 C16, 400 mm, 40 deg, Lcl 2.10 m, dead 0.77):');
(function () {
  var r = design.designTimberRafter({ bMm: 47, hMm: 95, gradeKey: 'C16', serviceClass: 2, spacingMm: 400, slopeDeg: 40, clearSpanMm: 2100, deadOnSlope: 0.77, durationKey: 'long', wallPlateWidthMm: 100 });
  near(r.fKNm, 0.248, 0.001, 'F = 0.248 kN/m');
  near(r.aMm, 2.97, 0.01, 'bearing allowance a = 2.97 mm');
  near(r.leffMm, 2102.97, 0.01, 'Leff = 2102.97 mm');
  near(r.mKNm, 0.137, 0.001, 'M = 0.137 kNm');
  near(r.sigmaM, 1.94, 0.01, 'bending stress 1.94 N/mm2');
  near(r.sigmaMAdm, 6.62, 0.01, 'permissible bending 6.62 N/mm2');
  near(r.vKN, 0.261, 0.001, 'shear V = 0.261 kN');
  near(r.tau, 0.088, 0.001, 'shear stress 0.088 N/mm2');
  near(r.tauAdm, 0.737, 0.001, 'permissible shear 0.737 N/mm2');
  near(r.deflBending, 2.14, 0.01, 'bending deflection 2.14 mm');
  near(r.deflShear, 0.067, 0.001, 'shear deflection 0.067 mm');
  near(r.deflTotal, 2.21, 0.01, 'deflection total 2.21 mm');
  near(r.deflAdm, 6.31, 0.01, 'deflection limit 6.31 mm');
  check(r.pass, 'rafter passes overall');
  // The rafter's own steps are traced values.
  var bad = r.steps.filter(function (st) { return !analysis.isTraced(st); });
  check(bad.length === 0, 'rafter steps are all traced');
})();

/* ---------- 2. K-factor units ---------- */
console.log('2. K-factor units:');
(function () {
  near(design.k7Depth(95), 1.1348, 0.0005, 'K7(95 mm) = 1.1348');
  near(design.k7Depth(72), 1.17, 0.0005, 'K7(72 mm) = 1.17 (cap)');
  near(design.k14Width(100), 1.128, 0.001, 'K14(100 mm) = 1.128');
  eq(design.k8Sharing(600, 48), 1.1, 'K8 = 1.10 at 600 mm, 48 members sharing');
  eq(design.k8Sharing(625, 17), 1.0, 'K8 = 1.0 at 625 mm (over 610 mm)');
  eq(design.k8Sharing(600, 3), 1.0, 'K8 = 1.0 with only 3 members sharing');
  eq(design.k12Factor(4, 900), 1.0, 'K12(lambda 4) = 1.0 (no buckling below lambda 5)');
  near(design.k12Factor(250, 1000), 0.092, 0.001, 'K12(lambda 250, E/sigma 1000) = 0.092');
  eq(design.k12Factor(251, 1000), null, 'K12(lambda 251) = null (over the 250 limit)');
  near(design.k12Factor(87.48, 902.4), 0.473, 0.002, 'K12(87.48, 902.4) = 0.473 (Table 22, correct column alignment)');
  eq(design.k3Factor('long'), 1.0, 'K3 long = 1.0');
  eq(design.k3Factor('medium'), 1.25, 'K3 medium = 1.25');
  eq(design.k3Factor('short'), 1.5, 'K3 short = 1.5');
  eq(design.k3Factor('very-short'), 1.75, 'K3 very short = 1.75');
  eq(design.k2Factor(2).bending, 1.0, 'K2 service class 2 = 1.0');
  eq(design.k2Factor(3).bending, 0.8, 'K2 service class 3 bending = 0.8');
  eq(design.k2Factor(3).compPar, 0.6, 'K2 service class 3 compression parallel = 0.6');
  // Grade stresses (BS 5268-2 Table 8) as the module carries them.
  eq(design.TIMBER_GRADES.C16.bending, 5.3, 'C16 bending grade stress 5.3');
  eq(design.TIMBER_GRADES.C24.bending, 7.5, 'C24 bending grade stress 7.5');
  eq(design.TIMBER_GRADES.TR26.bending, 10.0, 'TR26 bending grade stress 10.0');
  eq(design.TIMBER_GRADES.C16.compPerp, 1.7, 'C16 compression-perpendicular 1.7 (wane permitted — governs at bearings)');
  eq(design.TIMBER_GRADES.C16.compPerpNoWane, 2.2, 'C16 compression-perpendicular 2.2 (no wane — reported beside)');
  eq(design.TIMBER_GRADES.TR26.shear, 1.1, 'TR26 shear grade stress 1.10');
  // Coverings: the Nigerian default is long-span aluminium, not a UK tile.
  eq(design.TIMBER_COVERINGS['aluminium-055'].weight, 0.019, 'aluminium 0.55 mm covering 0.019 kN/m2 (Nigerian-typical default)');
  eq(design.TIMBER_COVERINGS['aluminium-055'].origin, 'NG', 'aluminium covering origin NG');
  eq(design.TIMBER_COVERINGS['concrete-tile'].origin, 'UK', 'concrete tile origin UK (never a Nigerian default)');
})();

/* ---------- 3. King-post truss by hand (all four cases) ---------- */
console.log('3. King-post truss by hand (span 7 m, pitch 22.5 deg, spacing 600 mm):');
(function () {
  var geom = design.trussGeometry('king', 7, 22.5, 0);
  eq(geom.type, 'king', 'truss type king for a 7 m span');
  near(geom.riseM, 1.4497, 0.001, 'rise 1.4497 m');
  var P = { deadOnSlope: 0.7, imposedPlan: 0.75, ceilingDead: 0.25, ceilingImposed: 0.25, windQBasic: 0.613e-3 * 33 * 33, windCpi: 0.2, coveringWeight: 0.7 };
  var t = design.designRoofTruss(geom, P, { gradeKey: 'TR26', serviceClass: 2, spacingMm: 600, plateWidthMm: 100, trussCount: 12, windBlocked: false, includeSelfWeight: false, purlins: [], overrides: {} });
  var F = t.forcesByCase, R = t.reactionsByCase;
  near(F.long.AC, -3.450, 0.005, 'long: AC = -3.450 kN (compression)');
  near(F.long.AD, 3.188, 0.005, 'long: AD = 3.188 kN (tension)');
  near(F.long.CD, 1.050, 0.005, 'long: CD = 1.050 kN (tension)');
  near(R.long.ryLeft, 2.641, 0.005, 'long: reaction 2.641 kN');
  near(F.medium.AC, -5.508, 0.005, 'medium: AC = -5.508 kN');
  near(F.medium.AD, 5.088, 0.005, 'medium: AD = 5.088 kN');
  near(F.medium.CD, 1.050, 0.005, 'medium: CD = 1.050 kN');
  near(R.medium.ryLeft, 4.216, 0.005, 'medium: reaction 4.216 kN');
  near(F.short.AC, -4.626, 0.005, 'short: AC = -4.626 kN');
  near(F.short.AD, 4.274, 0.005, 'short: AD = 4.274 kN');
  near(F.short.CD, 1.950, 0.005, 'short: CD = 1.950 kN');
  near(R.short.ryLeft, 3.091, 0.005, 'short: reaction 3.091 kN');
  near(F['very-short'].AC, -4.669, 0.005, 'very-short: AC = -4.669 kN');
  near(F['very-short'].AD, 4.575, 0.005, 'very-short: AD = 4.575 kN');
  near(F['very-short'].CD, 1.670, 0.005, 'very-short: CD = 1.670 kN');
  near(R['very-short'].ryLeft, 3.124, 0.005, 'very-short: reaction 3.124 kN');
  near(R['very-short'].rx, 0, 0.001, 'very-short: horizontal reaction ~0 (symmetric)');
  // AC member check at 47x150 TR26, medium case — components, not just the worst.
  var ac = memberById({ members: t.members }, 'AC');
  check(!!ac, 'AC member present in the sized truss');
  var res = design.checkTimberMember({ id: 'AC', from: 'A', to: 'C', role: 'top', lenM: 3.788 }, F, { grade: design.TIMBER_GRADES.TR26, k2: design.k2Factor(2), k8: 1.1, bMm: 47, hMm: 150, theta: 22.5 * Math.PI / 180, spacingM: 0.6, deadOnSlope: 0.7, imposedPlan: 0.75, overhangM: 0, cases: ['long', 'medium', 'short', 'very-short'] });
  var comp = checkById(res, 'compression-medium');
  var bend = checkById(res, 'bending-medium');
  var comb = checkById(res, 'combined-medium');
  near(comp.demand, 0.781, 0.005, 'AC compression demand 0.781 N/mm2');
  near(comp.capacity, 6.342, 0.01, 'AC compression capacity 6.342 N/mm2 (K12 0.562)');
  near(comp.ratio, 0.123, 0.005, 'AC compression ratio 0.123');
  near(bend.demand, 8.822, 0.01, 'AC bending demand 8.822 N/mm2');
  near(bend.capacity, 14.839, 0.01, 'AC bending capacity 14.839 N/mm2');
  near(bend.ratio, 0.594, 0.005, 'AC bending ratio 0.594');
  near(comb.ratio, 0.749, 0.005, 'AC combined ratio 0.749 (governing, Keu 0.950)');
  near(res.worstRatio, 0.749, 0.005, 'AC worst ratio 0.749');
  eq(res.worstLabel, 'combined', 'AC governing check is combined axial + bending');
  eq(res.worstCase, 'medium', 'AC governing case is medium');
  // Bearing with the sized chord (35x175) and with all members 47x150.
  near(t.bearing.sigmaPerp, 1.2, 0.01, 'bearing stress 1.20 N/mm2 (sized chord 35 mm)');
  near(t.bearing.sigmaPerpAdm, 2.75, 0.01, 'bearing permissible 2.75 N/mm2');
  near(t.bearing.sigmaPerpNoWane, 3.44, 0.01, 'bearing no-wane value 3.44 N/mm2 reported beside');
  near(t.bearing.ratio, 0.438, 0.005, 'bearing ratio 0.438');
  var ov = {};
  ['AC', 'BC', 'AD', 'DB', 'CD'].forEach(function (id) { ov[id] = { bMm: 47, hMm: 150 }; });
  var t2 = design.designRoofTruss(geom, P, { gradeKey: 'TR26', serviceClass: 2, spacingMm: 600, plateWidthMm: 100, trussCount: 12, windBlocked: false, includeSelfWeight: false, purlins: [], overrides: ov });
  near(t2.deflection.valueMm, 1.26, 0.02, 'deflection 1.26 mm with all members 47x150 (hand 1.258)');
  near(t2.deflection.limitMm, 21, 0.01, 'deflection limit 21 mm (0.003 x span)');
  near(t2.bearing.sigmaPerp, 0.897, 0.005, 'bearing stress 0.897 N/mm2 with a 47 mm chord');
  near(t2.bearing.ratio, 0.326, 0.005, 'bearing ratio 0.326 with a 47 mm chord');
  near(t.worstRatio, 0.749, 0.005, 'sized king-post truss worst ratio 0.749');
  check(t.passes === 1, 'king-post truss sizing converged in 1 pass (no self-weight)');
})();

/* ---------- 4. Span derivation from the drawn walls ---------- */
console.log('4. Span derivation from the drawn walls:');
(function () {
  var flag = design.deriveRoofSpan(data.EXAMPLES[0].storeys[2].walls);
  near(flag.spanM, 10.05, 0.01, 'flagship span 10.05 m (wall-line to wall-line)');
  near(flag.lengthM, 28.28, 0.01, 'flagship roof length 28.28 m');
  eq(flag.orientation, 'horizontal', 'flagship eaves are the horizontal wall lines');
  near(flag.coverageA, 0.89, 0.02, 'flagship eave coverage A 89%');
  near(flag.coverageB, 0.59, 0.02, 'flagship eave coverage B 59% (stepped outline)');
  check(flag.flagged, 'flagship span is flagged (one eave under 80%)');
  check(flag.flagReason.indexOf('Stepped outline') === 0, 'flag reason names the stepped outline');
  var terr = design.deriveRoofSpan(data.EXAMPLES[4].storeys[1].walls);
  near(terr.spanM, 6.00, 0.01, 'terrace span 6.00 m');
  eq(terr.orientation, 'vertical', 'terrace eaves are the vertical wall lines');
  check(!terr.flagged, 'terrace span is not flagged');
  var lsh = design.deriveRoofSpan(data.EXAMPLES[5].storeys[0].walls);
  near(lsh.spanM, 9.00, 0.01, 'L-shaped span 9.00 m (bounding box)');
  check(lsh.flagged, 'L-shaped span is flagged (non-rectangular plan)');
  eq(design.trussTypeForSpan(6.00).type, 'king', 'king post under 8 m');
  eq(design.trussTypeForSpan(9.00).type, 'fink', 'Fink 8-14 m');
  eq(design.trussTypeForSpan(10.05).type, 'fink', 'Fink at 10.05 m');
  eq(design.trussTypeForSpan(14.00).type, 'fink', 'Fink at 14 m (top of range)');
  eq(design.trussTypeForSpan(15.00).type, null, 'no truss type over 14 m — flagged for the engineer, never silently designed');
  check(design.trussTypeForSpan(15.00).note.indexOf('14 m') >= 0, 'over-14 m note names the 14 m limit');
  // Synthetic 16x15 m plan: the span is the 15 m side — over the
  // 14 m Fink range, so the roof blocks with the reason, it is not
  // designed. (A 16x10 m plan would span the 10 m side and design
  // normally — the span is always the short side.)
  var wideWalls = [
    { x1: 0, y1: 0, x2: 16, y2: 0 }, { x1: 0, y1: 15, x2: 16, y2: 15 },
    { x1: 0, y1: 0, x2: 0, y2: 15 }, { x1: 16, y1: 0, x2: 16, y2: 15 }
  ];
  var wide = design.deriveRoofSpan(wideWalls);
  near(wide.spanM, 15.00, 0.01, 'synthetic 16x15 m plan: span is the 15 m side');
  var fakeLoads = { settings: analysis.defaultSettings(1), perFloor: [] };
  var fakeProject = { storeys: [{ name: 'Ground', level: 0, height: 3, walls: wideWalls, rooms: [] }] };
  var wideRoof = design.designRoof(fakeLoads, [{}], fakeProject, design.normalizeDesignSettings({ pitchDeg: 30, roofType: 'timber' }), null);
  check(wideRoof.blocked, 'synthetic 16x15 m plan: roof blocks (span over 14 m has no truss type)');
  check(wideRoof.blockedReason.indexOf('14 m') >= 0, 'block reason names the 14 m limit');
})();

/* ---------- 5. Flagship first ---------- */
console.log('5. Flagship (Fink, 10.05 m, pitch 22.5 deg, wind 33 m/s):');
(function () {
  var run = runDesign(withDesignSettings(data.EXAMPLES[0], { pitchDeg: 22.5 }), roofSettings(3, {}));
  var roof = run.design.roof;
  check(!roof.blocked, 'flagship roof is not blocked');
  eq(roof.type, 'timber', 'flagship roof type timber');
  eq(roof.trussType, 'fink', 'flagship truss type Fink');
  near(roof.spanM, 10.05, 0.01, 'flagship span 10.05 m');
  near(roof.lengthM, 28.28, 0.01, 'flagship roof length 28.28 m');
  near(roof.pitchDeg, 22.5, 0.01, 'flagship pitch 22.5 deg');
  eq(roof.trussCount, 48, 'flagship truss count 48');
  eq(roof.actualSpacingMm, 602, 'flagship actual spacing 602 mm (28.28 m / 47 bays)');
  eq(roof.k8, 1.1, 'flagship K8 1.1 (602 mm, 48 trusses sharing)');
  eq(roof.members.length, 13, 'flagship Fink has 13 members');
  eq(roof.passCount, 13, 'flagship members 13/13 pass');
  eq(roof.failCount, 0, 'flagship members 0 fail');
  near(roof.worstRatio, 0.989, 0.002, 'flagship worst ratio 0.989');
  eq(roof.worst[0].id, 'AP1', 'flagship worst member AP1');
  near(roof.worst[0].ratio, 0.989, 0.002, 'flagship worst member AP1 ratio 0.989');
  eq(roof.worst[1].id, 'P2B', 'flagship second worst member P2B');
  var ap1 = memberById(roof, 'AP1');
  eq(ap1.bMm + 'x' + ap1.hMm, '35x97', 'AP1 sized 35x97 mm');
  eq(ap1.design.worstLabel, 'combined', 'AP1 governing check is combined');
  eq(ap1.design.worstCase, 'medium', 'AP1 governing case is medium');
  var p1d2 = memberById(roof, 'P1D2');
  eq(p1d2.bMm + 'x' + p1d2.hMm, '47x72', 'P1D2 sized 47x72 mm (breadth governs the diagonal)');
  near(p1d2.worstRatio, 0.408, 0.005, 'P1D2 worst ratio 0.408');
  near(roof.deflection.valueMm, 5.77, 0.05, 'flagship deflection 5.77 mm');
  near(roof.deflection.limitMm, 30.15, 0.01, 'flagship deflection limit 30.15 mm (0.003 x 10.05 m)');
  check(roof.deflection.pass, 'flagship deflection passes');
  near(roof.bearing.ratio, 0.425, 0.005, 'flagship bearing ratio 0.425');
  check(roof.bearing.pass, 'flagship bearing passes');
  near(roof.buildup.total, 0.341, 0.005, 'flagship computed build-up 0.341 kN/m2 on plan');
  near(roof.buildup.coveringPlan, 0.021, 0.005, 'flagship covering on plan 0.021 kN/m2');
  near(roof.buildup.ceiling, 0.25, 0.001, 'flagship ceiling 0.25 kN/m2');
  check(roof.flagged, 'flagship roof is flagged (stepped outline)');
  eq(roof.upliftKN, 0, 'flagship uplift 0 kN (dead load holds every truss end down)');
  near(roof.reactionsByCase.medium.ryLeft, 4.089, 0.005, 'flagship medium reaction 4.089 kN each end');
  near(roof.reactionsByCase['very-short'].ryLeft, 2.318, 0.005, 'flagship very-short reaction 2.318 kN');
  near(roof.reactionsByCase.medium.rx, 0, 0.001, 'flagship medium horizontal reaction ~0');
  eq(roof.purlins.length, 3, 'flagship has 3 purlins (P1, C, P2)');
  roof.purlins.forEach(function (p) {
    eq(p.bMm + 'x' + p.hMm, '35x72', 'purlin ' + p.id + ' sized 35x72 mm');
    check(p.pass, 'purlin ' + p.id + ' passes');
    near(p.worstRatio, 0.254, 0.005, 'purlin ' + p.id + ' worst ratio 0.254');
    near(p.upliftKN, 0.952, 0.005, 'purlin ' + p.id + ' uplift 0.952 kN/bay (fixing requirement)');
  });
  eq(roof.windSpeedMs, 33, 'flagship wind speed 33 m/s (Phase A setting, shared)');
  near(roof.windQ, 0.601, 0.005, 'flagship rafter suction 0.601 kN/m2 (q x Cpe 0.9)');
  eq(roof.phaseABuildUp, 4.6, 'flagship Phase A build-up 4.6 kN/m2 recorded for reconciliation');
  check(roof.reconciliationNote.indexOf('Phase A carries the roof') === 0, 'reconciliation note states Phase A and Phase F are different build-ups');
  check(roof.bracingNote.indexOf('BS 5268-3 Annex A') >= 0, 'bracing note cites BS 5268-3 Annex A');
  check(roof.bracingNote.indexOf('22×97') >= 0, 'bracing note states the 22x97 mm minimum');
  check(roof.holdingDownNote.indexOf('30×2.5') >= 0, 'holding-down note states the 30x2.5 mm strap minimum');
  check(run.design.mustVerify.some(function (mv) { return mv.key === 'bs5268Withdrawn'; }), 'must-verify carries bs5268Withdrawn');
  check(run.design.mustVerify.some(function (mv) { return mv.key === 'trussJoints'; }), 'must-verify carries trussJoints (fabricator-designed joints)');
  // Independent check on the medium reaction: bare nodal loads + self-weight.
  var geom = roof.trusses[0].geometry;
  var bare = design.roofCaseLoads(geom, { spacingM: 0.602, deadOnSlope: 0.019, imposedPlan: 0.75, ceilingDead: 0.25, ceilingImposed: 0.25, windQBasic: 0.6675, windCpi: 0.2, pointLoadKN: 0.9, purlinNodal: null, selfWeightNodal: null });
  var sum = 0;
  Object.keys(bare.medium).forEach(function (k) { sum += -bare.medium[k].fy; });
  near(sum, 7.687, 0.005, 'bare medium nodal loads total 7.687 kN');
  near(2 * roof.reactionsByCase.medium.ryLeft - sum, 0.491, 0.01, 'sized self-weight + purlins add 0.491 kN');
  walkRoofTraced(run, 'flagship roof');
})();

/* ---------- 6. Six samples ---------- */
console.log('6. Six samples (pitch 30 deg, wind 33 m/s):');
(function () {
  var expected = [
    { name: '3-Bedroom Bungalow', type: 'fink', span: 9.00, count: 21, spacing: 600, k8: 1.1, members: 13, pass: 13, worst: 0.732, defl: 2.62, limit: 27, bearing: 0.381, buildup: 0.348, flagged: false },
    { name: '2-Storey Block — Alagbaka', type: 'fink', span: 9.00, count: 21, spacing: 600, k8: 1.1, members: 13, pass: 13, worst: 0.732, defl: 2.62, limit: 27, bearing: 0.381, buildup: 0.348, flagged: false },
    { name: '1-Storey Duplex — Open Plan', type: 'fink', span: 9.00, count: 21, spacing: 600, k8: 1.1, members: 13, pass: 13, worst: 0.732, defl: 2.62, limit: 27, bearing: 0.381, buildup: 0.348, flagged: false },
    { name: 'Terrace House (Party Walls)', type: 'king', span: 6.00, count: 17, spacing: 625, k8: 1.0, members: 5, pass: 5, worst: 0.654, defl: 0.77, limit: 18, bearing: 0.291, buildup: 0.333, flagged: false },
    { name: 'L-Shaped Bungalow', type: 'fink', span: 9.00, count: 21, spacing: 600, k8: 1.1, members: 13, pass: 13, worst: 0.732, defl: 2.62, limit: 27, bearing: 0.381, buildup: 0.348, flagged: true },
    { name: 'First-Floor Hall over Open Ground Floor', type: 'fink', span: 9.00, count: 21, spacing: 600, k8: 1.1, members: 13, pass: 13, worst: 0.732, defl: 2.62, limit: 27, bearing: 0.381, buildup: 0.348, flagged: false }
  ];
  data.EXAMPLES.slice(1).forEach(function (ex, i) {
    var want = expected[i];
    var run = runDesign(withDesignSettings(ex, { pitchDeg: 30 }), roofSettings(ex.storeys.length, { floorUses: ['dwelling', 'dwelling', 'dwelling'].slice(0, ex.storeys.length) }));
    var roof = run.design.roof;
    check(!roof.blocked, want.name + ': roof is not blocked');
    eq(roof.trussType, want.type, want.name + ': truss type ' + want.type);
    near(roof.spanM, want.span, 0.01, want.name + ': span ' + want.span + ' m');
    eq(roof.trussCount, want.count, want.name + ': truss count ' + want.count);
    eq(roof.actualSpacingMm, want.spacing, want.name + ': actual spacing ' + want.spacing + ' mm');
    eq(roof.k8, want.k8, want.name + ': K8 ' + want.k8);
    eq(roof.members.length, want.members, want.name + ': member count ' + want.members);
    eq(roof.passCount, want.pass, want.name + ': members ' + want.pass + '/' + want.members + ' pass');
    near(roof.worstRatio, want.worst, 0.005, want.name + ': worst ratio ' + want.worst);
    near(roof.deflection.valueMm, want.defl, 0.05, want.name + ': deflection ' + want.defl + ' mm');
    near(roof.deflection.limitMm, want.limit, 0.01, want.name + ': deflection limit ' + want.limit + ' mm');
    near(roof.bearing.ratio, want.bearing, 0.005, want.name + ': bearing ratio ' + want.bearing);
    near(roof.buildup.total, want.buildup, 0.005, want.name + ': build-up ' + want.buildup + ' kN/m2');
    eq(roof.flagged, want.flagged, want.name + ': flagged = ' + want.flagged);
    eq(roof.worst[0].id, want.type === 'king' ? 'AC' : 'AP1', want.name + ': worst member is the eave top chord');
  });
})();

/* ---------- 7. Blocked states ---------- */
console.log('7. Blocked states:');
(function () {
  // No pitch: timber roof blocks, gravity loads still run.
  var noPitch = runDesign(withDesignSettings(data.EXAMPLES[0], {}), roofSettings(3, {}));
  check(noPitch.design.roof.blocked, 'no pitch: roof blocks');
  check(noPitch.design.roof.blockedReason.indexOf('pitch') >= 0, 'no pitch: block reason names the pitch');
  eq(noPitch.design.roof.type, 'timber', 'no pitch: type is still timber');
  check(noPitch.design.beams && noPitch.design.beams.length === 91, 'no pitch: beams still designed (91 spans, loads still run)');
  // Pitch outside the 15-45 deg range: allowed but flagged by name.
  var shallow = runDesign(withDesignSettings(data.EXAMPLES[0], { pitchDeg: 12 }), roofSettings(3, {}));
  check(!shallow.design.roof.blocked, 'pitch 12 deg: roof runs (deviation allowed, flagged)');
  check(shallow.design.roof.pitchOutOfRange, 'pitch 12 deg: pitch is flagged as out of range');
  // No wind: gravity cases run, the very-short case is blocked.
  var stNoWind = roofSettings(3, {});
  stNoWind.wind = { speedMs: null, source: '', notGoverning: false };
  var noWind = runDesign(withDesignSettings(data.EXAMPLES[0], { pitchDeg: 22.5 }), stNoWind);
  check(!noWind.design.roof.blocked, 'no wind: roof runs (gravity cases only)');
  check(noWind.design.roof.windBlocked, 'no wind: windBlocked is set');
  check(!noWind.design.roof.forcesByCase['very-short'], 'no wind: no very-short forces');
  check(!!noWind.design.roof.forcesByCase.medium, 'no wind: medium forces present');
  check(noWind.design.roof.windNote.indexOf('wind speed') >= 0, 'no wind: wind note names the missing wind speed');
  eq(noWind.design.roof.passCount, 13, 'no wind: members 13/13 pass on gravity alone');
  // Slab option with no build-up: blocks.
  var stSlab = roofSettings(3, {});
  stSlab.roof = { deadBuildUp: null, access: false };
  var slabBlocked = runDesign(withDesignSettings(data.EXAMPLES[0], { roofType: 'slab' }), stSlab);
  check(slabBlocked.design.roof.blocked, 'slab with no build-up: roof blocks');
  check(slabBlocked.design.roof.blockedReason.indexOf('build-up') >= 0, 'slab with no build-up: block reason names the build-up');
  // The pitch gate is a design-settings gate, not a loads gate.
  eq(design.pitchStatus({ pitchDeg: null }).blocked, true, 'pitchStatus: null pitch blocks');
  eq(design.pitchStatus({ pitchDeg: 22.5 }).blocked, false, 'pitchStatus: 22.5 deg does not block');
  eq(design.pitchStatus({ pitchDeg: 50 }).blocked, false, 'pitchStatus: 50 deg does not block (deviation, flagged)');
  eq(design.pitchStatus({ pitchDeg: 50 }).outOfRange, true, 'pitchStatus: 50 deg is flagged as out of range');
})();

/* ---------- 8. Concrete-slab option ---------- */
console.log('8. Concrete-slab option (Phase C method on the roof plan):');
(function () {
  var run = runDesign(withDesignSettings(data.EXAMPLES[0], { roofType: 'slab' }), roofSettings(3, {}));
  var roof = run.design.roof;
  check(!roof.blocked, 'slab option: roof is not blocked');
  eq(roof.type, 'slab', 'slab option: type slab');
  eq(roof.designedCount, 7, 'slab option: 7 top-floor panels designed');
  eq(roof.passCount, 3, 'slab option: 3/7 pass at 150 mm');
  eq(roof.failCount, 4, 'slab option: 4/7 fail at 150 mm');
  near(roof.worstRatio, 1.682, 0.005, 'slab option: worst ratio 1.682');
  eq(roof.worst[0].id, 'S2', 'slab option: worst panel S2');
  check(roof.worst[0].reasons[0].indexOf('L/d = 44.21') >= 0, 'slab option: worst reason is deflection L/d 44.21');
  check(roof.worst[0].reasons[0].indexOf('26.29') >= 0, 'slab option: worst reason states the allowable 26.29');
  // The slab design uses the roof imposed (0.75, no access), not the room qk.
  var s2 = null;
  roof.slabs.forEach(function (s) { if (s.id === 'S2') s2 = s; });
  check(!!s2, 'slab option: S2 present');
  near(s2.design.n, 12.68, 0.05, 'slab option: S2 ultimate load 12.68 kN/m2 (1.4 x (0.15x24 + 4.6) + 1.6 x 0.75)');
  // Thicken-25 improves but does not pass — recorded honestly.
  var ap = design.applyFixToOverrides({}, s2, 'thicken-25', 'Test Engineer', run.design.settings);
  eq(ap.loadsChange.slabThicknessMm, 175, 'slab thicken-25: loads change is slab thickness 175 mm');
  var st2 = roofSettings(3, {});
  st2.slabThicknessMm = 175;
  var run2 = runDesign(withDesignSettings(data.EXAMPLES[0], { roofType: 'slab' }), st2);
  near(run2.design.roof.worstRatio, 1.275, 0.005, 'slab option at 175 mm: worst ratio 1.275 (improved from 1.682, still failing)');
  eq(run2.design.roof.passCount, 3, 'slab option at 175 mm: still 3/7 pass');
  // Switching the option re-runs the roof: timber and slab are different designs.
  var timberRun = runDesign(withDesignSettings(data.EXAMPLES[0], { pitchDeg: 22.5 }), roofSettings(3, {}));
  check(timberRun.design.roof.type === 'timber' && roof.type === 'slab', 'option switch: timber and slab runs differ');
  check(timberRun.design.roof.trussCount === 48 && !roof.trussCount && roof.slabs.length === 7, 'option switch: only the chosen option is designed and shown');
  walkRoofTraced(run, 'slab option');
})();

/* ---------- 9. Fix-it (re-verified by a full re-run) ---------- */
console.log('9. Fix-it:');
(function () {
  // Harsh setup: shallow pitch, weakest grade, heaviest covering.
  var harshDS = { pitchDeg: 15, timberGrade: 'C16', coveringKey: 'concrete-tile' };
  var run = runDesign(withDesignSettings(data.EXAMPLES[0], harshDS), roofSettings(3, {}));
  var roof = run.design.roof;
  eq(roof.passCount, 13, 'harsh setup: members 13/13 pass (sizing loop uses bigger sections)');
  var worst = roof.members.slice().sort(function (a, b) { return b.worstRatio - a.worstRatio; })[0];
  eq(worst.id, 'P1D2', 'harsh setup: worst member P1D2');
  near(worst.worstRatio, 0.999, 0.002, 'harsh setup: P1D2 worst ratio 0.999');
  eq(worst.bMm + 'x' + worst.hMm, '47x72', 'harsh setup: P1D2 sized 47x72');
  var fixes = design.fixProposalsFor(worst, run.design.settings).map(function (f) { return f.id; });
  check(fixes.indexOf('deeper-section') >= 0, 'P1D2 fix-it offers deeper-section');
  check(fixes.indexOf('wider-section') === -1, 'P1D2 fix-it does NOT offer wider-section (already at the 47 mm maximum breadth)');
  check(fixes.indexOf('closer-spacing') >= 0, 'P1D2 fix-it offers closer-spacing');
  check(fixes.indexOf('stronger-grade') >= 0, 'P1D2 fix-it offers stronger-grade');
  check(fixes.indexOf('steeper-pitch') >= 0, 'P1D2 fix-it offers steeper-pitch');
  check(fixes.indexOf('accept') >= 0, 'P1D2 fix-it offers accept');
  // Deeper-section: 47x72 -> 47x97 (breadth kept), ratio drops, name recorded.
  var applied = design.applyFixToOverrides({}, worst, 'deeper-section', 'Test Engineer', run.design.settings);
  eq(applied.applied, 'Section 47×72 mm → 47×97 mm for P1D2 in every truss', 'deeper-section applied message');
  eq(applied.overrides.roof.P1D2.bMm, 47, 'deeper-section: breadth stays 47 mm');
  eq(applied.overrides.roof.P1D2.hMm, 97, 'deeper-section: depth 47x97 mm');
  eq(applied.overrides.roof.P1D2.by, 'Test Engineer', 'deeper-section: engineer name recorded');
  var exFixed = withDesignSettings(data.EXAMPLES[0], harshDS);
  exFixed.analysis.designOverrides = applied.overrides;
  var runFixed = runDesign(exFixed, roofSettings(3, {}));
  var w2 = memberById(runFixed.design.roof, 'P1D2');
  eq(w2.bMm + 'x' + w2.hMm, '47x97', 'after deeper-section: P1D2 is 47x97');
  near(w2.worstRatio, 0.743, 0.005, 'after deeper-section: P1D2 ratio 0.743 (was 0.999)');
  check(w2.pass, 'after deeper-section: P1D2 passes');
  // The design-change fixes return a settings change, not an override.
  eq(JSON.stringify(design.applyFixToOverrides({}, worst, 'stronger-grade', 'Test Engineer', run.design.settings).designChange), JSON.stringify({ timberGrade: 'C24' }), 'stronger-grade: design change is C16 -> C24');
  eq(JSON.stringify(design.applyFixToOverrides({}, worst, 'closer-spacing', 'Test Engineer', run.design.settings).designChange), JSON.stringify({ roofSpacingMm: 500 }), 'closer-spacing: design change is 600 -> 500 mm');
  eq(JSON.stringify(design.applyFixToOverrides({}, worst, 'steeper-pitch', 'Test Engineer', run.design.settings).designChange), JSON.stringify({ pitchDeg: 20 }), 'steeper-pitch: design change is 15 -> 20 deg');
  // Stronger grade re-run: C24 improves the worst member.
  var exGrade = withDesignSettings(data.EXAMPLES[0], Object.assign({}, harshDS, { timberGrade: 'C24' }));
  var runGrade = runDesign(exGrade, roofSettings(3, {}));
  var wG = memberById(runGrade.design.roof, 'P1D2');
  check(wG.worstRatio < worst.worstRatio, 'stronger grade C24: P1D2 ratio improves (' + wG.worstRatio + ' vs ' + worst.worstRatio + ')');
  // Accept records the name and counts the member as accepted, not passing.
  var acc = design.applyFixToOverrides({}, worst, 'accept', 'Test Engineer', run.design.settings);
  eq(acc.overrides.roof.P1D2.accepted.by, 'Test Engineer', 'accept: engineer name recorded on the member');
  // Bearing FAIL -> PASS by widening the wall plate (extreme setup).
  var extDS = { pitchDeg: 15, timberGrade: 'C16', coveringKey: 'plain-tile', serviceClass: 3, roofOverhangMm: 2000 };
  var ext = runDesign(withDesignSettings(data.EXAMPLES[0], extDS), roofSettings(3, { windMs: 50 }));
  check(!ext.design.roof.bearing.pass, 'extreme setup: bearing FAILS');
  near(ext.design.roof.bearing.ratio, 1.578, 0.005, 'extreme setup: bearing ratio 1.578');
  near(ext.design.roof.worstRatio, 1.578, 0.005, 'extreme setup: roof worst ratio 1.578 (bearing governs)');
  var extFixed = withDesignSettings(data.EXAMPLES[0], Object.assign({}, extDS, { wallPlateWidthMm: 200 }));
  var extRun = runDesign(extFixed, roofSettings(3, { windMs: 50 }));
  check(extRun.design.roof.bearing.pass, 'plate 200 mm: bearing PASSES');
  near(extRun.design.roof.bearing.ratio, 0.789, 0.005, 'plate 200 mm: bearing ratio 0.789');
  near(extRun.design.roof.worstRatio, 0.989, 0.005, 'plate 200 mm: roof worst ratio 0.989 (members govern again)');
  // Apply-buildup: carries the computed build-up into the loads and re-runs them.
  var base = runDesign(withDesignSettings(data.EXAMPLES[0], { pitchDeg: 22.5 }), roofSettings(3, {}));
  var apB = design.applyFixToOverrides({}, { kind: 'roof', buildup: base.design.roof.buildup }, 'apply-buildup', 'Test Engineer', base.design.settings);
  eq(apB.loadsChange.roofDeadBuildUp, 0.341, 'apply-buildup: loads change is roof dead build-up 0.341 kN/m2');
  var stB = roofSettings(3, {});
  stB.roof = { deadBuildUp: apB.loadsChange.roofDeadBuildUp, access: false };
  var runB = runDesign(withDesignSettings(data.EXAMPLES[0], { pitchDeg: 22.5 }), stB);
  near(runB.loads.totals.introduced.dead.value, 6602.154, 0.01, 'apply-buildup re-run: introduced dead 6602.154 kN (was 6737.005 before the 2026-12-31 stair-geometry correction — the lighter flights; was 6596.387 before the z=3 slab-level fix)');
  near(runB.loads.totals.footing.serviceTotal.value, 3481.585, 0.01, 'apply-buildup re-run: footing service 3481.585 kN (was 3576.01 before the stair-geometry correction; was 3302.694 before the z=3 slab-level fix)');
  // Purlin fix-it: closer spacing returns a design change; accept records the name.
  var p = base.design.roof.purlins[0];
  eq(JSON.stringify(design.applyFixToOverrides({}, p, 'closer-spacing', 'Test Engineer', base.design.settings).designChange), JSON.stringify({ roofSpacingMm: 500 }), 'purlin closer-spacing: design change is 600 -> 500 mm');
  var pAcc = design.applyFixToOverrides({}, p, 'accept', 'Test Engineer', base.design.settings);
  eq(pAcc.overrides.roof['P-' + p.atJoint].accepted.by, 'Test Engineer', 'purlin accept: engineer name recorded');
})();

/* ---------- 10. Determinism + summary ---------- */
console.log('10. Determinism:');
(function () {
  var a = runDesign(withDesignSettings(data.EXAMPLES[0], { pitchDeg: 22.5 }), roofSettings(3, {}));
  var b = runDesign(withDesignSettings(data.EXAMPLES[0], { pitchDeg: 22.5 }), roofSettings(3, {}));
  eq(JSON.stringify(a.design.roof), JSON.stringify(b.design.roof), 'flagship roof run twice gives the same roof');
  eq(JSON.stringify(a.loads.totals), JSON.stringify(b.loads.totals), 'flagship loads run twice give the same totals');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
