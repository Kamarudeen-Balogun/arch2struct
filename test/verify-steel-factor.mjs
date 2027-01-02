#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-steel-factor.mjs
 *
 * Steel factor 0.87·fy (BS 8110 Amendment 3, γm,steel = 1.15) — owner
 * decision 1 Jan 2027 ~21:57 WAT. The engine used to calculate with
 * 0.95·fy (1997 edition, γm,steel = 1.05); the corrected premise (see
 * the build log, Worker 3, 1 Jan 2027) is that the ENGINE changed, not
 * just the notes — STEEL_FACTOR 0.95 → 0.87 in js/design.js, the
 * pile-cap / shear-wall literals in js/lateral.js, designStressFactor
 * and PARTIAL_FACTORS.steel in js/analysis.js, and every "Design stress
 * 0.95·fy = 437" note in js/views-app.js / js/report.js /
 * js/views-public.js. The lever-arm cap z ≤ 0.95d is a DIFFERENT 0.95
 * and STAYS, as do the punching-shear 0.87·fyv links and the 0.951
 * table values.
 *
 * Hand values below are recomputed INDEPENDENTLY from the BS 8110
 * formulas with 0.87 (see the header of test/verify-design.mjs for
 * the worked arithmetic; the probe /tmp/handcheck.cjs reproduces the
 * OLD 0.95 pins exactly, which validates the recomputation method):
 *   HC1: As = 93.75e6/(0.87×460×367.0) = 638.4 mm² (was 584.6) ->
 *     4Y16 = 804.4 mm² (3Y16 = 603.3 no longer suffices).
 *   HC2: As' = 28.78e6/(0.87×460×365.5) = 196.7 mm² (was 180.2);
 *     As = 229.72e6/(0.87×460×314.25) + 196.7 = 2023.4 mm²
 *     (was 1853.1) -> 5Y25 = 2454.5 mm² (4Y25 = 1963.6 no longer
 *     suffices); compression bars stay 3Y12 (0.2% minimum 270 mm²
 *     governs); d'/x = 0.194 ≤ 0.37, compression steel still yields.
 *   HC3: nominal Asv/sv = 0.4×225/(0.87×460) = 0.225 mm²/mm
 *     (was 0.206); with the new 4Y16 As,prov = 804.4 mm²,
 *     100As/bd = 0.874, vc = 0.639 N/mm² (was 0.581); R8 @ 300 mm
 *     still (sv 447 mm capped at 0.75d = 300 mm).
 *   B17 floor 0 (flagship, doubly reinforced): M = 297.414 kNm,
 *     d = 409, d' = 41, z = 317.75, Mu = 176.147 kNm;
 *     As' = 121.267e6/(0.87×460×368) = 823.4 mm² (was 754.1);
 *     As = 176.147e6/(0.87×460×317.75) + 823.4 = 2208.6 mm²
 *     (was 2022.6). Still no bar arrangement fits (5Y25 needs
 *     225 mm > 159 mm available), so B17 floor 0 still FAILS with
 *     worstRatio 99 — the factor change does not fix it.
 *
 * How to run:
 *   node test/verify-steel-factor.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const analysis = require(join(ROOT, 'js', 'analysis.js'));
const design = require(join(ROOT, 'js', 'design.js'));

const failures = [];
let passes = 0;
function check(cond, msg) {
  if (cond) { passes++; console.log('  PASS  ' + msg); }
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual) + ')');
}
function approx(actual, expected, tol, msg) {
  check(Math.abs(actual - expected) <= tol, msg + ' (expected ' + expected + ' ± ' + tol + ', got ' + actual + ')');
}
function src(rel) { return readFileSync(join(ROOT, rel), 'utf8'); }
function countOcc(hay, needle) { return hay.split(needle).length - 1; }

/* ---------- A. The engine calculates with 0.87·fy ---------- */
console.log('\n== A. engine steel factor (HC1/HC2/HC3 recomputed with 0.87) ==');
{
  var s1 = design.designFlexure(93.75, 225, 450, 30, 460, 25, 8);
  approx(s1.AsReq, 638.4, 2.0, 'HC1: As,req = 638.4 mm² (0.87·fy; was 584.6 at 0.95)');
  eq(s1.bars && s1.bars.count, 4, 'HC1: 4 bars (3Y16 = 603.3 mm² no longer suffices)');
  eq(s1.bars && s1.bars.dia, 16, 'HC1: Y16 bars');
  approx(s1.AsProv, 804.4, 1.0, 'HC1: As,prov = 804.4 mm² (4Y16)');
  approx(s1.flexureRatio, 638.4 / 804.4, 0.01, 'HC1: flexure ratio As,req/As,prov');
  approx(s1.z, 367.0, 1.0, 'HC1: z = 367.0 mm (unchanged — z does not depend on the steel factor)');
  check(s1.steps.some(function (st) { return st.formula.indexOf('0.87·fy') !== -1; }), 'HC1: trace formula states 0.87·fy');
  check(s1.steps.every(function (st) { return st.formula.indexOf('0.95·fy') === -1; }), 'HC1: no trace formula states 0.95·fy as steel stress');

  var s2 = design.designFlexure(258.5, 300, 450, 30, 460, 25, 8);
  approx(s2.AsCompReq, 196.7, 3.0, "HC2: As',req = 196.7 mm² (was 180.2)");
  approx(s2.AsReq, 2023.4, 5.0, 'HC2: As,req = 2023.4 mm² (was 1853.1)');
  eq(s2.bars && s2.bars.count, 5, 'HC2: 5 tension bars (4Y25 = 1963.6 mm² no longer suffices)');
  eq(s2.bars && s2.bars.dia, 25, 'HC2: Y25 tension bars');
  eq(s2.compBars && s2.compBars.count, 3, 'HC2: 3 compression bars (0.2% minimum still governs)');
  eq(s2.compBars && s2.compBars.dia, 12, 'HC2: Y12 compression bars');
  check(s2.compYields === true, "HC2: compression steel still yields (d'/x = 0.194 ≤ 0.37)");

  var vc = design.shearVc(804.4, 225, 409, 30);
  approx(vc.vc, 0.639, 0.005, 'HC3: vc = 0.639 N/mm² (As,prov now 804.4 mm²; was 0.581)');
  approx(vc.ratio, 0.874, 0.005, 'HC3: 100As/bd = 0.874%');
  var links = design.designLinks(75, 225, 409, vc.vc, 460, null, 8, 30);
  approx(links.AsvPerSvReq, 0.225, 0.005, 'HC3: nominal Asv/sv = 0.225 mm²/mm (was 0.206)');
  eq(links.spacing, 300, 'HC3: R8 @ 300 mm (sv 447 mm capped at 0.75d)');
  check(links.steps.some(function (st) { return st.formula.indexOf('0.87·fyv') !== -1; }), 'HC3: links trace formula states 0.87·fyv');
}

/* ---------- B. Standards: factor and γm ---------- */
console.log('\n== B. standards (analysis.js) ==');
{
  eq(analysis.STANDARDS.designStressFactor, 0.87, 'STANDARDS.designStressFactor = 0.87 (was 0.95)');
  eq(analysis.PARTIAL_FACTORS.steel, 1.15, 'PARTIAL_FACTORS.steel = 1.15, Amendment 3 (was 1.05)');
  eq(analysis.PARTIAL_FACTORS.concreteFlexure, 1.5, 'PARTIAL_FACTORS.concreteFlexure still 1.50');
  eq(0.87 * 460, 400.2, 'design stress 0.87 × 460 = 400.2 N/mm² (the "400" in the decision is rounded)');
}

/* ---------- C. No 0.95·fy steel-stress string remains ---------- */
console.log('\n== C. negative check — no 0.95·fy steel stress anywhere ==');
{
  // The lever-arm cap (z ≤ 0.95d), the 0.951 table values, the
  // punching-shear 0.87·fyv and the HDB-stud comments ("the 0.95
  // figure is the HDB stud system") are NOT steel-stress strings and
  // are excluded by matching the exact '0.95·fy' / '0.95*fy' /
  // '0.95 × fy' patterns only.
  var pats = ['0.95·fy', '0.95·fyv', '0.95*fy', '0.95 × fy'];
  ['js/design.js', 'js/analysis.js', 'js/views-app.js', 'js/report.js', 'js/lateral.js'].forEach(function (rel) {
    var text = src(rel);
    pats.forEach(function (p) {
      eq(countOcc(text, p), 0, rel + ': no "' + p + '" steel-stress string remains');
    });
  });
  // views-public.js: the ONLY '0.95·fy' is the comment naming Stitch's
  // wrong value ("never Stitch's 0.95·fy = 437") — it must stay the
  // only one, and the live trace formula must be 0.87·fy.
  var vp = src('js/views-public.js');
  eq(countOcc(vp, '0.95·fy'), 1, "views-public.js: exactly one '0.95·fy' — the never-Stitch comment");
  check(vp.indexOf("never Stitch's \"0.95·fy = 437\"") !== -1, "views-public.js: that one occurrence is the never-Stitch comment");
  check(vp.indexOf('As = M/(0.87·fy·z)') !== -1, 'views-public.js: trace formula is As = M/(0.87·fy·z)');
  check(vp.indexOf('γ<sub>m</sub> = 1.15 for reinforcing steel') !== -1, 'views-public.js: FAQ states γm = 1.15 for reinforcing steel');
}

/* ---------- D. Notes state 0.87·fy, γm = 1.15, Amendment 3 ---------- */
console.log('\n== D. notes (views-app.js / report.js) ==');
{
  var va = src('js/views-app.js');
  // DD5 (2 Jan 2027) — the Phase B/C/D/E headers and the Report
  // PROPOSAL line no longer restate the design-stress value;
  // the Loads & Materials equation is the one home (pinned
  // below by the DD4 note). These pins move to the home: the
  // value is stated once, computed from fy, citing Amendment 3,
  // and the phase intros + PROPOSAL link to Loads instead of
  // repeating it. Nothing is weakened — the value is still
  // asserted, at its one home.
  check(countOcc(va, 'Design stress = 0.87') === 1, 'views-app.js: design stress stated once (Loads equation, the one home)');
  check(va.indexOf('The design stress for the steel is stated on the') !== -1, 'views-app.js: phase intros + PROPOSAL link the design stress to Loads');
  check(va.indexOf('BS 8110 Amendment 3, γm,steel = 1.15') !== -1, 'views-app.js: Loads equation cites Amendment 3, γm,steel = 1.15');
  // DD4 (2 Jan 2027, coordinator note): the Materials design-stress
  // line is now rendered as a real equation via js/equations.js
  // ("Design stress = 0.87 × fy = 0.87 × 460 = 400.2 N/mm²") — the
  // pin below asserts the equation's left side AND the live
  // computation "(0.87 * s.fy)", so the value is still computed, not
  // hard-coded. Presentation only; no check deleted or weakened.
  check(va.indexOf('Design stress = 0.87 × fy = 0.87 × ') !== -1, 'views-app.js: Materials formula line states 0.87 × fy');
  check(va.indexOf('(0.87 * s.fy)') !== -1, 'views-app.js: Materials value computed as 0.87 × fy');
  check(va.indexOf('The 0.95·fy design-stress question is open') === -1, 'views-app.js: the "question is open" comment is gone');
  check(va.indexOf('0.87·fy confirmed by the owner 1 Jan 2027') !== -1, 'views-app.js: comment records the resolved decision');
  // FIX ROUND 3, WORKER 3 (Q2), 2 Jan 2027: the Report PROPOSAL
  // line stated the value — "Design stress 0.87·fy = 400.2 N/mm²
  // (BS 8110 Amendment 3, γm = 1.15)", computed from fy like
  // the Beams/Columns headers. DD5 (2 Jan 2027): the PROPOSAL
  // line links to Loads & Materials now (the value's one home);
  // this pin moves to the link — the value is still asserted,
  // at its home above.
  check(va.indexOf("The design stress for the steel is stated on the <a href=\"#/app/project/' + project.id + '/loads\">Loads &amp; Materials</a> page.") !== -1, 'views-app.js: report PROPOSAL line links the design stress to Loads & Materials');

  var rep = src('js/report.js');
  check(rep.indexOf("value: '0.87·fy = '") !== -1, "report.js: assumptions table states 0.87·fy");
  check(rep.indexOf('r3(0.87 * (settings.fy || 460))') !== -1, 'report.js: assumption value computed as 0.87 × fy');
  check(rep.indexOf("source: 'BS 8110-1:1997, γm,steel = 1.15 (Amendment 3)'") !== -1, 'report.js: assumption source cites γm,steel = 1.15, Amendment 3');
  check(rep.indexOf("designStress: '0.87·fy'") !== -1, "report.js: report code object designStress is '0.87·fy'");
}

/* ---------- E. Lever-arm cap still 0.95d; punching still 0.87·fyv ---------- */
console.log('\n== E. what must NOT change ==');
{
  var dj = src('js/design.js');
  check(dj.indexOf('if (z > 0.95 * d) z = 0.95 * d;') !== -1, 'design.js: lever-arm cap z ≤ 0.95d still present');
  check(dj.indexOf('0.951') !== -1, 'design.js: 0.951 table values untouched');
  check(dj.indexOf('(0.87 * fyv)') !== -1, 'design.js: punching-shear links still 0.87·fyv');
  check(dj.indexOf('var STEEL_FACTOR = 0.87;') !== -1, 'design.js: STEEL_FACTOR = 0.87');
  check(dj.indexOf('0.87·fy, Amendment 3 (γm,steel = 1.15)') !== -1, 'design.js: STEEL_FACTOR comment cites Amendment 3, γm,steel = 1.15');
  check(dj.indexOf('the CIRIA formulas now align with it') !== -1, 'design.js: CIRIA note rewritten — settled factor 0.87·fy, CIRIA formulas align');
  var lat = src('js/lateral.js');
  check(lat.indexOf('As = T/(0.87·fy)') !== -1, 'lateral.js: pile-cap truss analogy states As = T/(0.87·fy)');
  check(lat.indexOf('T * 1000 / (0.87 * fy)') !== -1, 'lateral.js: pile-cap tie steel uses 0.87·fy');
  check(lat.indexOf('0.95 * fy * flex.z') === -1 && lat.indexOf('(0.95 * fy)') === -1, 'lateral.js: no 0.95·fy literal remains in the shear-wall / pile-cap maths');
}

/* ---------- F. Flagship: B17 recomputed; counts recorded ---------- */
console.log('\n== F. flagship B17 (doubly reinforced, recomputed with 0.87) ==');
{
  const prefs = data.defaultPrefs();
  const flagship = data.EXAMPLES[0];
  const s = analysis.defaultSettings(3);
  s.floorUses = ['parking-F', 'dwelling', 'dwelling'];
  s.stairUse = 'shared-stair';
  s.roof = { deadBuildUp: 4.6, access: false };
  const lays = flagship.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  const cont = engine.checkContinuity(lays);
  const loads = analysis.computeLoads(flagship, cont, s, prefs);
  const res = design.computeDesign(loads, lays, flagship, null);
  const b17 = res.beams.find(function (b) { return b.id === 'B17' && b.floorIndex === 0; });
  approx(b17.design.mid.AsReq, 2208.6, 1.0, 'B17 floor 0: As,req = 2208.6 mm² (was 2022.6)');
  approx(b17.design.mid.AsCompReq, 823.4, 1.0, "B17 floor 0: As',req = 823.4 mm² (was 754.1)");
  check(!b17.pass, 'B17 floor 0 still FAILS (no bar arrangement fits 2208.6 mm² in 225 mm)');
  eq(b17.design.worstRatio, 99, 'B17 floor 0 worstRatio still the 99 no-bars-fit sentinel');
  var sum = res.summary;
  console.log('  flagship after 0.87: beams ' + sum.beamsPass + '/' + sum.beams + ' pass, columns ' + sum.columnsPass + '/' + sum.columns + ' pass');
  sum.perFloor.forEach(function (pf) {
    console.log('    floor ' + pf.floorIndex + ': beams ' + pf.beamsPass + '/' + pf.beams + ', columns ' + pf.columnsPass + '/' + pf.columns);
  });
  // Pass counts pinned after the fix run (measured from the fixed
  // engine): beams 82/91 (was 83/91 at 0.95 — B1 floor 0 newly
  // fails, see the build log), columns 69/74 (unchanged).
  eq(sum.beamsPass, 82, 'flagship: beams 82/91 pass after 0.87 (was 83/91 at 0.95)');
  eq(sum.columnsPass, 69, 'flagship: columns 69/74 pass after 0.87 (unchanged)');
}

console.log('\n' + passes + ' passed, ' + failures.length + ' failed.');
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
console.log('ALL STEEL-FACTOR CHECKS PASSED');
