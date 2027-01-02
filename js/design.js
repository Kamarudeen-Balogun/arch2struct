/* Arch2Struct — analysis phase, Phase B: beams + columns (js/design.js)
 *
 * Pure deterministic calculation module — no DOM, no dates, no randomness.
 * UMD-style like js/engine.js and js/analysis.js: window.A2S.design in
 * the browser, module.exports in Node. Traceability follows spec §6.3:
 * every report figure is an AN.trace(...) value (formula + substituted
 * inputs + clause); the renderer refuses bare numbers.
 *
 * Scope (Phase B only — spec §5.1/§5.2, §10 Phase B):
 *   - beam design: moments/shears from BS 8110 Table 3.5 coefficients
 *     (cl. 3.4.3) where the conditions hold, else the substitute frame
 *     (cl. 3.2.1.2) — a slope-deflection continuous-beam analysis of the
 *     beam line with pattern loading (all spans / alternate odd / alternate
 *     even, unloaded spans at 1.0Gk). Flexure to 3.4.4 (K, z, As; K > 0.156
 *     -> compression steel per 3.4.4.4), shear to 3.4.5 (v vs vc, Table 3.8;
 *     links to Table 3.7), deflection to 3.4.6 (Tables 3.9/3.10/3.11, 1997
 *     numbering), minimum steel Table 3.25, maximum steel cl. 3.12.6.
 *   - column design: moments from the substitute frame — interior joint:
 *     the UNBALANCED moment (sum of the adjacent spans' fixed-end moments
 *     at the joint) shared between the columns above/below and the two
 *     beams by stiffness; the beam support moment itself is NOT the column
 *     moment (for equal spans equally loaded the fixed-end moments cancel
 *     and the columns take nothing). Exterior joint: one-joint fixed-end
 *     moment distribution (beam end pinned in the beam-line analysis).
 *     Short/slender classification per axis (3.8.1, Tables 3.19/3.20),
 *     design moment (3.8.3: max of M2, Mi+Madd, M1+Madd/2, emin·N), axial
 *     + bending by a stress-block interaction check (3.8.4), biaxial by
 *     the increased uniaxial moment (3.8.4.5, Table 3.22 — see MUST-VERIFY
 *     note), minimum steel 0.4% / maximum 6% (3.12.5/3.12.6), links (3.12.7).
 *   - transfer beams: a beam introduced at the floor below each new column
 *     that has no beam below (the tutor's own pattern — a beam introduced
 *     so an upper column can rest on it), running axis-aligned between two
 *     columns on ONE grid line and passing within 0.15 m of the upper
 *     column point (the same bearing tolerance as a column on a beam). If
 *     no such pair exists the record is no-geometry, carrying the nearest
 *     ground-column line distance and the honest fix: a column below on
 *     its own footing (Phase D), not a transfer beam. Once a transfer beam
 *     passes, its load flows to the footings (resolveTransferLoads). On
 *     the flagship (and the hall) no transfer geometry exists — the 19
 *     first-floor columns sit 0.6–1.8 m off every ground column line —
 *     so the machinery is proven only by the synthetic test in
 *     verify-design.mjs.
 *   - pass/fail per check (words + ratio, never colour alone) and one-tap
 *     Fix-it proposals that re-run the design (spec §7).
 *   - OVERRIDE KEYS (fixed in Phase C — the beam-override floor leak):
 *     beam and slab overrides are keyed floorIndex:id (like columns
 *     always were). A bare beam id key (saved before the fix) is
 *     ambiguous — it changed the beam on EVERY floor — so it is DROPPED
 *     on load, never silently kept; the dropped ids are reported in the
 *     result (droppedBeamOverrides) and on the Beams page.
 *
 * Scope (Phase C — spec §5.3, §10 Phase C):
 *   - slab design for every Phase A panel (flagship 6/7/7 + samples):
 *     two-way panels by BS 8110 Tables 3.13 (simply supported, corners
 *     free to lift — engineer override only) / 3.14 (restrained, all nine
 *     edge conditions); one-way panels (ly/lx >= 2) as 1 m strips by
 *     Table 3.12. Moments per metre width in both directions (support +
 *     midspan), K/z/As with the 0.156 compression check (compression
 *     steel is NOT provided in slabs — K > 0.156 fails with "deepen the
 *     slab"), real bar arrangements (diameter + spacing, max spacing
 *     3d / 750 mm), minimum steel Table 3.25, shear by Table 3.15
 *     (vs = βv·n·lx, worst edge) against vc Table 3.8 with NO shear
 *     reinforcement in slabs, deflection by Tables 3.9/3.10 (basic 26
 *     restrained / 20 simply supported, MF capped at 2.0), torsion steel
 *     at discontinuous corners (cl. 3.5.3.6: 3/4 of the max midspan steel
 *     in four layers over lx/5, half where one edge is discontinuous,
 *     none where both edges are continuous).
 *   - edge conditions come from the panel's neighbours (a beam shared by
 *     two panels is continuous; an exterior edge is discontinuous); a
 *     panel cast monolithically into concrete beams round all four sides
 *     is RESTRAINED (Table 3.14) even if nobody "meant" it to be.
 *   - ground-bearing ground-floor panels are NOT designed as suspended
 *     slabs (they bear on the ground — Phase A convention); panels in
 *     unresolved rooms, and panels whose imposed load is missing, are
 *     listed as undesigned with the reason, never guessed.
 *   - slab thickness is ONE thickness per project (loads setting, default
 *     150 mm): the "thicken slab" Fix-it changes it for ALL slabs and
 *     re-runs the loads (self-weight changes) — the loads confirmation
 *     goes stale by fingerprint, and the UI says so.
 *   - worstRatio when no bars fit is the 99 sentinel ("no bars fit"),
 *     never the minimum-steel area in mm² (Phase C fix — deepening used
 *     to make the number RISE, 131.6 -> 146.3).
 *
 * Method honesty — what Phase B does NOT do (stated, not hidden):
 *   - No frame solver (Phase H): the substitute frame is the shipped
 *     method for columns and for beam lines the coefficients do not cover.
 *   - No wind moments in columns: wind checks are blocked until a wind
 *     speed is entered (Phase A gate); column moments here are gravity
 *     only, and the report says so.
 *   - Deep beams (Phase H3): single-span l/h < 2.0, continuous l/h < 2.5
 *     are designed by the CIRIA Guide 2 deep-beam method — the Phase B
 *     rule (every span l/h < 2.5 fails as outside scope) is replaced.
 *     A deep beam whose CIRIA checks still fail is flagged "outside
 *     scope — design in ProtaStructure", never forced through the beam
 *     formulas.
 *   - Column moments use the UNREDUCED beam-design load (BS 6399-1
 *     cl. 6.2 NOTE); only the axial load uses the Table 2 reduction.
 *   - The interaction check is a stress-block calculation in this module,
 *     not a BS 8110 Part 3 design chart — the chart is the checking
 *     engineer's cross-check, and the report says which was used.
 *
 * Scope (Phase H1 — spec §4.2C, §10 Phase H):
 *   - The matrix-stiffness frame solver (js/solver.js) is an ALTERNATIVE
 *     analysis method, per project: designSettings.analysisMethod =
 *     'coefficients' (DEFAULT — the shipped method until the solver is
 *     validated) or 'solver'. With 'solver', each beam line is solved
 *     as a 2D frame (beam spans + column stubs above/below, pattern
 *     loading, pinned base by default) and the solver's governing
 *     moments feed the SAME beam/column design checks. Column moments
 *     come straight from the solved stub moments. Transfer beams keep
 *     the coefficient/substitute method and say so.
 *   - A live ProtaStructure cross-check on the samples is still OWED
 *     (must-verify frameSolverProta) — the solver is validated against
 *     hand calculations and published worked examples only, so far.
 *
 * Scope (Phase D — spec §5.4, §10 Phase D):
 *   - pad footing design for every ground-floor column: plan size from
 *     SERVICE loads (1.0Gk + 1.0Qk, with a 1.1× self-weight allowance
 *     that is then replaced by the iterated actual pad weight), depth
 *     and steel from ULTIMATE loads (1.4Gk + 1.6Qk). Bending at the
 *     column face (3.11.2.2), beam/line shear at 1.0d from the face
 *     (3.11.3.3/3.11.3.4), punching shear on perimeters at 1.5d and
 *     0.75d intervals (3.7.7) with the column-face check
 *     v0 ≤ min(0.8√fcu, 5 N/mm²), minimum steel Table 3.25 (0.13%),
 *     and two-thirds of the bending steel inside the central band
 *     (column width + 3d, cl. 3.11.3.2). Bearing with moment
 *     p = N/A·(1 ± 6e/B), e < B/6 so no part of the base lifts.
 *   - the bearing pressure is a REQUIRED engineer input with NO
 *     invented default (designSettings.bearingPressure). With no value
 *     the footing design is BLOCKED (loads still run; footings show
 *     "needs bearing pressure"). A value marked assumed is flagged
 *     ASSUMED on every footing card, the report line and every export.
 *   - footing OVERLAP check: adjacent pads that overlap or come
 *     within 100 mm are flagged — the fix offered is a combined
 *     footing, designed in Phase H (js/lateral.js computeH3); strip
 *     footings are still not designed (DD6, 2 Jan 2027 — corrected
 *     the stale "combined/strip design is Phase H" note).
 *   - the 19 transfer columns (Phase B headline): the PROPOSED fix —
 *     a new 225×225 ground column under EACH transfer point, on its
 *     own pad footing sized from that point's transfer load. Each
 *     proposed column is designed by designColumn (nominal moments)
 *     and each proposed footing by designFooting. The proposal is
 *     NEVER applied silently: acceptance is per point (or accept-all)
 *     and recorded with the engineer's name; until accepted the loads
 *     stay unresolved and excluded, and the footing totals are shown
 *     before/after. A rejected point keeps its load unresolved with
 *     its reason.
 *
 * Method honesty — what Phase D does NOT do (stated, not hidden):
 *   - No strip-footing design: overlap is flagged and the combined /
 *     raft / pile-cap designs ARE built in Phase H (js/lateral.js
 *     computeH3 — designCombinedFooting, designRaft, designPileCap);
 *     only strip footings are still not designed (DD6, 2 Jan 2027 —
 *     corrected the stale "No combined/strip/raft/pile design
 *     (Phase H)" note; strip is the remaining gap).
 *   - No 1.25× corner-pressure allowance: civilvillage mentions it as
 *     "many codes let a corner go up to 1.25×", but no BS 8110 clause
 *     was found for it — it is MUST-VERIFY and is NOT applied.
 *   - No 3.4.5.8/3.4.5.10 shear enhancement at the 1.0d section: RCC81
 *     checks line shear at d AND at 2d, but V at 2d is smaller with the
 *     same vc, so the 1.0d check governs; the enhancement is not
 *     applied (conservative) and stays must-verify.
 *   - Punching uses the simplified moment factor Veff = 1.15·Vt
 *     (cl. 3.7.6) for every footing; column moments are carried in the
 *     bearing (eccentricity) check, not re-applied to punching.
 *   - Service moments for the eccentricity check are the ULS design
 *     moments scaled by service/ultimate load — a stated proportional
 *     scaling (both come from the same gravity pattern), not a code
 *     value.
 *   - Bar spacing is capped at 300 mm by a stated module detailing
 *     rule, not by a code clause.
 *
 * Sources (only verified values are stated as fact — see
 * analysis-factcheck.md, Phase D section):
 *   - BS 8110 §3.11 pad footings (service sizing / ultimate strength),
 *     3.11.2.2 bending at the column face, 3.11.3.2 two-thirds of the
 *     steel in the central band, 3.11.3.3/3.11.3.4 line shear,
 *     3.7.7 punching shear (perimeters 1.5d, then 0.75d), 3.7.7.2
 *     column-face limit, Table 3.8 Eq 28 vc, Table 3.25 0.13% min steel.
 *   - Max Frank "Shear Design to BS 8110" manual: face limit
 *     min(0.8√fcu, 5 N/mm²); Veff = 1.15·Vt; Eq 29a/29b punching links
 *     with 0.87·fyv (NOT 0.95 — the 0.95 figure is the HDB stud
 *     system, a proprietary adaptation); minimum Asv =
 *     0.4·u·d/(0.87·fyv); v > 2vc → redesign.
 *   - HDB Punching Shear Calculation Guide (Halfen): simplified moment
 *     factors interior 1.15 / corner 1.25 / edge 1.40 (BS 8110
 *     cl. 3.7.6); the same guide's 5.6 N/mm² face limit is the
 *     stud-system value (fcu ≤ 50), NOT the code value — the code
 *     value 5 N/mm² governs (Max Frank, Bentley RAM, ABUAD thesis).
 *   - Bentley RAM Structural System (two-way shear, beam shear):
 *     punching at 1.5d (cl. 3.7.7.6), face limit min(0.8√fcu, 5);
 *     beam shear at d from the column face; Table 3.8 (400/d)^(1/4)
 *     ≥ 0.67 without shear reinforcement (≥ 1.0 with).
 *   - Civilvillage pad-foundation example: 1.1× service-load
 *     allowance for the pad weight; bending M = qu·B·c²/2 at the face;
 *     three shear checks (face, punching at 1.5d, straight line at
 *     1.0d); p = N/A·(1 ± 6e/B), e < B/6; corner 1.25× mentioned
 *     WITHOUT a BS 8110 clause (must-verify, not applied).
 *   - RCC81 Foundation Pads spreadsheet (BCA for RCC): bending
 *     3.11.2.2, line shear at d (3.4.5.10) and at 2d (3.4.5.8).
 *   - Githuku lecture notes (Mosley/Bungey Example 3.15
 *     reproduction): bending at the face, punching perimeter =
 *     column perimeter + 8×1.5d, wide beam shear at 1.0d.
 *   - Design manual worked example (yumpu, BS 8110-based): two-thirds
 *     of the reinforcement inside a zone of column width + 3d about
 *     the centre line (c + 1.5×2d).
 *   - Mosley/Bungey "Reinforced Concrete Design" §10.1 + Example 3.15
 *     (400 mm column, Gk 1050 kN, Qk 300 kN, soil 170 kN/m²):
 *     the textbook's own moment figure could NOT be retrieved from a
 *     readable source in this pass, so test/verify-footings.mjs
 *     asserts an INDEPENDENT hand calculation re-derived from the
 *     ultimate pressure and the 1.30 m cantilever (M = 549 kNm
 *     total, 183 kNm/m) — never a copied number.
 *   - Table 3.5 coefficients + conditions (cl. 3.4.3): structura.ng
 *     /learn/moment-coefficients; RCC95/RCC41 spreadsheets.
 *   - Substitute frame (cl. 3.2.1.2): one floor beam + columns above and
 *     below, far ends fixed, pattern loading; profkodali / orbit notes.
 *   - 3.4.4.4: K' = 0.156, z = 0.775d at K'; As' = (K−K')·fcu·b·d² /
 *     (0.87·fy·(d−d')); As = K'·fcu·b·d²/(0.87·fy·z) + As'; compression
 *     steel yields if d'/x ≤ 0.37 (0.87·fy, Amendment 3).
 *   - Table 3.8: vc = (0.79/1.25)·(100As/bd)^(1/3)·(400/d)^(1/4)·
 *     (fcu/25)^(1/3); 0.15 ≤ 100As/bd ≤ 3; fcu ≤ 40; (400/d)^(1/4) ≥ 0.67
 *     (≥ 1.0 where links provide ≥ 0.4 N/mm²); v ≤ 0.8√fcu ≤ 5 N/mm².
 *   - Table 3.7: v ≤ vc + 0.4 -> nominal links; above -> designed links.
 *   - Tables 3.9/3.10/3.11 (1997 numbering): basic span/effective-depth
 *     7 / 20 / 26; tension MF = 0.55 + (477−fs)/(120·(0.9+M/bd²)) ≤ 2.0,
 *     fs = 2·fy·Asreq/(3·Asprov); compression MF =
 *     1 + (100As'/bd)/(3 + 100As'/bd) ≤ 2.0.
 *   - Table 3.25: minimum tension steel 0.13%·bh (fy 460), 0.24% (fy 250);
 *     minimum compression steel in a beam 0.2%·bh; columns 0.4%·Ac.
 *   - cl. 3.12.6: neither tension nor compression steel above 4%·bh
 *     (beams) / 6%·Ac (columns).
 *   - 3.8.1: short if lex/h and ley/b < 15 (braced) or < 10 (unbraced).
 *   - Table 3.19 (braced β): 1/1 0.75, 1/2 0.80, 1/3 0.90, 2/2 0.85,
 *     2/3 0.95, 3/3 1.00. Table 3.20 (unbraced β): MUST-VERIFY — the
 *     values used here (1/1 1.20, 1/2 1.30, 1/3 1.60, 2/2 1.50, 2/3 1.80,
 *     3/3 2.20) are the commonly published lecture-note values, NOT yet
 *     confirmed against the code text; every unbraced column is flagged
 *     must-verify in the UI and the report.
 *   - 3.8.3: emin = 0.05 × dimension ≤ 20 mm; Madd = N·au,
 *     au = βa·K·h, βa = (1/2000)·(le/b')², K = (Nuz−N)/(Nuz−Nbal) ≤ 1,
 *     Nuz = 0.45·fcu·Ac + 0.87·fy·Asc, Nbal = 0.25·fcu·b·d; braced design
 *     moment = max(M2, Mi+Madd, M1+Madd/2, emin·N), Mi = 0.4M1+0.6M2 ≥
 *     0.4M2; le/h > 20 uniaxially bent -> design as biaxial with zero
 *     moment on the other axis; lo ≤ 60b or 100b²/h whichever is less.
 *   - 3.8.4 axial strength: N = 0.4·fcu·Ac + 0.8·fy·Asc.
 *   - 3.8.4.5 biaxial: Mx' = Mx + β·(h'/b')·My (or the My form), with
 *     β = 1 − N/(6·b·h·fcu) from the explanatory handbook — MUST-VERIFY:
 *     the code gives β in Table 3.22, whose values are NOT yet confirmed
 *     against the code text; the formula value is used and flagged.
 *   - 3.12.7 links: diameter ≥ max(6 mm, ¼ × largest main bar);
 *     spacing ≤ 12 × smallest main bar and ≤ the smallest column
 *     dimension. (One summary quotes 8 mm minimum diameter instead of
 *     6 mm — MUST-VERIFY; the 6 mm value is used and flagged.)
 *   - Beam links: spacing ≤ 0.75d (cl. 3.4.5.5); compression-steel
 *     containment ≤ 12 × smallest compression bar.
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;
  var AN = null;
  if (typeof require !== 'undefined') {
    try { AN = require('./analysis.js'); } catch (e) { AN = null; }
  }
  if (!AN && root.A2S && root.A2S.analysis) AN = root.A2S.analysis;
  if (!AN) throw new Error('js/design.js needs js/analysis.js (trace helpers) — load analysis.js first.');
  // Phase H1 — the frame solver (js/solver.js). Resolved lazily inside
  // solveLineFrame, so a project that never selects the solver method
  // never needs the module — and a missing solver is a loud error
  // there, never a silent fall back to coefficients.
  function solverModule() {
    var SV = null;
    if (typeof require !== 'undefined') {
      try { SV = require('./solver.js'); } catch (e) { SV = null; }
    }
    if (!SV && root.A2S && root.A2S.solver) SV = root.A2S.solver;
    return SV;
  }

  function r3(v) { return Math.round(v * 1000) / 1000; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function trace(v, unit, source, formula, clause, inputs) { return AN.trace(v, unit, source, formula, clause, inputs); }
  function inp(n, v, u, s) { return AN.inp(n, v, u, s); }

  var KPRIME = 0.156; // BS 8110 3.4.4.4 — singly-reinforced limit
  var STEEL_FACTOR = 0.87; // 0.87·fy, Amendment 3 (γm,steel = 1.15)
  var ES = 200000; // N/mm², modulus of steel (BS 8110)
  var BAR_AREAS = { 8: 50.3, 10: 78.5, 12: 113.1, 16: 201.1, 20: 314.2, 25: 490.9 };
  var BAR_DIAS = [12, 16, 20, 25];
  var LINK_DIAS = [8, 10];
  var MUST_VERIFY = {
    table320: 'Table 3.20 (unbraced β) values are the commonly published lecture-note values, not yet confirmed against the code text — must-verify.',
    table322: 'Biaxial β from the explanatory-handbook formula β = 1 − N/(6·b·h·fcu); BS 8110 Table 3.22 values not yet confirmed against the code text — must-verify.',
    // linkDia6 REMOVED 31 Dec 2026 — settled in Phase H2: BS 8110
    // cl. 3.12.7, link diameter ≥ ¼ of the largest main bar and at
    // least 6 mm; 6 mm governs. No longer a must-verify item.
    betaA: 'Additional-moment factor βa = (1/2000)·(le/b\')² with b\' the column dimension in the plane of bending (BS 8110 Table 3.21) — must-verify against the code text.',
    corner125: 'Corner-pressure allowance 1.25× the safe bearing pressure (civilvillage: "many codes let a corner go up to 1.25×") — no BS 8110 clause was found for it, so it is NOT applied; a corner over the allowable pressure fails — must-verify against the code text.',
    shearEnhancement: 'Shear enhancement near supports (BS 8110 cl. 3.4.5.8/3.4.5.10, as used by RCC81 at the 1.0d and 2.0d sections) is NOT applied — the line-shear check uses the plain Table 3.8 vc, which is conservative — must-verify against the code text.',
    stairEnhancement115: 'Span/depth enhancement ×1.15 for stairs (ISE manual Table 3, applied by CECB when the stair length exceeds 60% of the effective span — basic 31 × 1.15 = 35.65 for a continuous one-way stair) is NOT applied: no BS 8110 clause was found for it, so the design uses the Table 3.9 basic ratio 20 (simply supported) with the Table 3.10 tension modification factor — must-verify against the code text.',
    stairTransverseLanding: 'A landing that spans TRANSVERSE to its flight (CECB: landings spanning perpendicular to the flight, flight effective span la + 0.5(lb,1 + lb,2) per BS 8110 cl. 3.10.1.4) is not designed in this phase: every flight is designed as a strip in its own direction with its landing(s) in the strip (fppengineering method), which is conservative for the flight. The transverse landing slab itself is listed as undesigned — must-verify against the code text.',
    bs5268Withdrawn: 'BS 5268-2:2002 and BS 5268-3:2006 were WITHDRAWN in 2009/2010 and replaced by BS EN 1995-1-1 (Eurocode 5). The roof design here implements BS 5268-2 because Nigerian practice still uses it (see the ResearchGate Nigerian truss paper, BS 5268 Part 3 1998) — it is NOT the current code, and every roof card and the report must say so in plain words.',
    frameSolverProta: 'Frame solver (Phase H1): the solver is validated against hand calculations and published worked examples (test/verify-solver.mjs), but a live ProtaStructure cross-check on the samples is still OWED — it needs a trial import and has NOT been done. Until that cross-check lands, solver results are a proposal to be checked in ProtaStructure, like every other method here — and the solver is NOT the default method (coefficients are, until the solver is validated).',
    trussJoints: 'Truss joints (punched metal plate fasteners, nail plates, gussets) are NOT designed here — they are fabricator-designed per BS 5268-3. The site sizes members only; joint design, the bracing diagram and fixings are the truss designer\'s, stated on the roof page as requirements with their source.',
    // Phase H3 — see analysis-factcheck.md, Phase H3 section.
    ciriaDeepBeam1997: 'Deep beams are designed by the CIRIA Guide 2 method, written to BS 8110:1985 (0.87·fy); the module applies the CIRIA formulas (Mu = 0.12·fcu·b·ha², Z = 0.2·l + 0.4·ha single-span / 0.2·l + 0.3·ha continuous) with the settled 0.87·fy design stress (Amendment 3, γm,steel = 1.15) and 1997-edition vc — the CIRIA text uses 0.87·fy (1985), so the CIRIA formulas now align with the settled factor; confirm the Mu coefficient and the Z formulas against the 1997 edition text. The applied moments come from the Table 3.5 / substitute-frame line analysis (beam theory), which a deep beam does not strictly follow.',
    pileCapFace085: 'Pile-cap column-face maximum shear min(0.85√fcu, 5 N/mm²) (build-construct, citing BS 8110 cl. 3.11.4) vs the pad-footing face limit min(0.8√fcu, 5) — confirm 0.85 against the code text.',
    pileCapShearEnhancementCap: 'The 2d/av enhancement of vc at the pile-cap 0.2D shear section (BS 8110 cl. 3.11.4.4) is applied uncapped except for the absolute min(0.8√fcu, 5) check — confirm whether the code caps the enhanced vc.',
    raftRigidCheck: 'The raft is designed by the rigid (conventional) strip method, which assumes the raft is rigid. The 1.75/λ rigidity check needs the subgrade modulus ks, which the site does not hold — the engineer must confirm rigidity, or the raft is a ProtaStructure handoff.',
    raftStripUniform: 'Raft strip moments use the maximum corner ultimate pressure for every strip (conservative) rather than the linear pressure at each strip — confirm against a worked raft example.',
    shearWallFlexureCouple: 'Shear-wall in-plane flexure is designed with the beam flexure machinery (K/z/As, BS 8110 cl. 3.4.4) with the steel concentrated as end-zone steel — confirm against a BS 8110 §3.9 worked example; the end-zone width (max(225 mm, 0.15·Lw)) is a module detailing choice.',
    shearWallLe: 'Shear-wall effective height le = 0.75 × storey height (braced, monolithic, BS 8110 Table 3.19 end condition 1/1) is assumed for the slenderness check — confirm the §3.9.3 le rule for walls against the code text.',
    shearWallVcAxial: 'The HKIE enhanced-vc formula for walls under axial load was not used (its printed form is garbled in the available copy) — the plain Table 3.8 vc is used instead, which is conservative where axial compression helps; confirm the enhanced formula against the code text.',
    windCpTable5: 'Wind pressure coefficients Cpe windward +0.7 / leeward −0.3 are simplified defaults — confirm the exact values against BS 6399-2 Table 5 for the building\'s H/W.',
    windFrameShare: 'Where shear walls exist, walls are checked as if they take the full storey shear among themselves (shares by stiffness sum to 1); the frame\'s share is not computed and the frame lateral check stays a ProtaStructure handoff.',
    seismicNote: 'No Nigerian seismic design value (zone factor, PGA, response spectrum) was found in a design code — the 0.15g (Nature paper) and 0.05g (Abuja study) figures are papers\' classifications / assumptions, not code values, and are NOT used as design inputs. The seismic note is a note, not a design.'
  };

  /* ---------- timber (BS 5268-2:2002, Table 8) ---------- */
  // Grade stresses at service classes 1 and 2, 300 mm deep
  // (BS 5268-2:2002 Table 8 — roymech Useful_Tables/Timber/
  // Timber_design, cross-checked against the study-notes
  // reproduction and the orbit.skillsfolio lesson; see
  // analysis-factcheck.md §13 Phase F). Compression-perpendicular
  // carries TWO values: the higher applies only where the
  // specification specifically prohibits wane at bearing areas
  // (Table 8 footnote); the site uses the LOWER value (wane
  // permitted) at bearings and states the higher no-wane value
  // beside it. TR26 is the trussed-rafter grade (BS 5268-3):
  // not a C class — its stresses are close to C27 but its Emean
  // is 11000, not 12300.
  var TIMBER_GRADES = {
    C16: { bending: 5.3, tension: 3.2, compPar: 6.8, compPerp: 1.7, compPerpNoWane: 2.2, shear: 0.67, eMean: 8800, eMin: 5800, rhoK: 310, rhoMean: 370 },
    C24: { bending: 7.5, tension: 4.5, compPar: 7.9, compPerp: 1.9, compPerpNoWane: 2.4, shear: 0.71, eMean: 10800, eMin: 7200, rhoK: 350, rhoMean: 420 },
    TR26: { bending: 10.0, tension: 6.0, compPar: 8.2, compPerp: 2.0, compPerpNoWane: 2.5, shear: 1.10, eMean: 11000, eMin: 7400, rhoK: 370, rhoMean: 450 }
  };
  // Roof coverings (kN/m² of slope area). The Nigerian-typical
  // option is long-span aluminium 0.55 mm at 0.019 kN/m²
  // (structville Nigerian truss design example, "as installed";
  // flat-sheet physics 0.55 × 2.7 = 1.49 kg/m² ≈ 0.015 agrees).
  // Stone-coated steel tile 0.06 is the midpoint of 5.0–7.0 kg/m²
  // from Nigerian supplier listings. The tile and slate weights
  // are UK reference values, labelled UK, NEVER a Nigerian
  // default. The engineer may override any weight with their own
  // figure (coveringWeightOverride) — the override is recorded
  // with its source.
  var TIMBER_COVERINGS = {
    'aluminium-055': { label: 'Long-span aluminium 0.55 mm (Nigerian-typical)', weight: 0.019, origin: 'NG' },
    'stone-coated-steel': { label: 'Stone-coated steel tile (5.0–7.0 kg/m²)', weight: 0.06, origin: 'NG' },
    'concrete-tile': { label: 'Concrete tile (UK reference)', weight: 0.55, origin: 'UK' },
    'plain-tile': { label: 'Plain tile (UK reference)', weight: 0.78, origin: 'UK' },
    'slate': { label: 'Slate (UK reference)', weight: 0.42, origin: 'UK' }
  };
  // Standard sawn sections offered by the sizing loop (thickness ×
  // depth, mm), smallest first — the design tries them in this
  // order and keeps the first that passes every check.
  var TIMBER_SECTIONS = [
    [35, 72], [35, 97], [35, 100], [35, 125], [35, 150], [35, 175], [35, 200],
    [38, 72], [38, 97], [38, 100], [38, 125], [38, 150], [38, 175], [38, 200], [38, 225],
    [47, 72], [47, 97], [47, 100], [47, 125], [47, 150], [47, 175], [47, 200], [47, 225]
  ];
  // BS 5268-2 Table 17 load-duration factors K3 (grade stresses
  // only, not E): long 1.0, medium 1.25, short 1.5, very short 1.75.
  var K3_DURATION = { long: 1.0, medium: 1.25, short: 1.5, 'very-short': 1.75 };
  // BS 5268-2 Table 16 service-class factors K2: classes 1 and 2
  // are 1.0 throughout; class 3 is 0.8 bending/tension/E, 0.6
  // compression and compression-perpendicular, 0.9 shear.
  var K2_SERVICE_CLASS_3 = { bending: 0.8, tension: 0.8, compPar: 0.6, compPerp: 0.6, shear: 0.9, e: 0.8 };
  // BS 5268-2 Table 22, K12 compression-member factor, rows keyed
  // by E/σc,∥ (Emin / grade compression stress), columns by λ
  // (slenderness). Values transcribed VERBATIM from roymech.org
  // Useful_Tables/Timber/Timber_Axial (fetched 2026-12-31; the
  // page prints European decimal commas — "1,000" is 1.000, and
  // the <5 column is 1.000 on every row). The table has NO 2000
  // row — it jumps 1900 to 2100 — so the code interpolates
  // between rows and never invents one. λ columns: <5, 5, 10, 20,
  // 30, 40, 50, 60, 70, 80, 90, 100, 120, 140, 160, 180, 200,
  // 220, 240, 250. (An earlier draft of this table carried
  // un-checked values for rows other than 1000; they were caught
  // and replaced by this verbatim transcription — see
  // analysis-factcheck.md §13 Phase F.)
  var K12_LAMBDA = [0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 140, 160, 180, 200, 220, 240, 250];
  var K12_TABLE = {
    400: [1.000, 0.975, 0.951, 0.896, 0.827, 0.735, 0.621, 0.506, 0.408, 0.330, 0.271, 0.225, 0.162, 0.121, 0.094, 0.075, 0.061, 0.051, 0.043, 0.040],
    500: [1.000, 0.975, 0.951, 0.899, 0.837, 0.759, 0.664, 0.562, 0.466, 0.385, 0.320, 0.269, 0.195, 0.148, 0.115, 0.092, 0.076, 0.063, 0.053, 0.049],
    600: [1.000, 0.975, 0.951, 0.901, 0.843, 0.774, 0.692, 0.601, 0.511, 0.430, 0.363, 0.307, 0.226, 0.172, 0.135, 0.109, 0.089, 0.074, 0.063, 0.058],
    700: [1.000, 0.975, 0.951, 0.902, 0.848, 0.784, 0.711, 0.629, 0.545, 0.467, 0.399, 0.341, 0.254, 0.195, 0.154, 0.124, 0.102, 0.085, 0.072, 0.067],
    800: [1.000, 0.975, 0.952, 0.903, 0.851, 0.792, 0.724, 0.649, 0.572, 0.497, 0.430, 0.371, 0.280, 0.217, 0.172, 0.139, 0.115, 0.096, 0.082, 0.076],
    900: [1.000, 0.976, 0.952, 0.904, 0.853, 0.797, 0.734, 0.665, 0.593, 0.522, 0.456, 0.397, 0.304, 0.237, 0.188, 0.153, 0.127, 0.106, 0.091, 0.084],
    1000: [1.000, 0.976, 0.952, 0.904, 0.855, 0.801, 0.742, 0.677, 0.609, 0.542, 0.478, 0.420, 0.325, 0.255, 0.204, 0.167, 0.138, 0.116, 0.099, 0.092],
    1100: [1.000, 0.976, 0.952, 0.905, 0.856, 0.804, 0.748, 0.687, 0.623, 0.559, 0.497, 0.440, 0.344, 0.272, 0.219, 0.179, 0.149, 0.126, 0.107, 0.100],
    1200: [1.000, 0.976, 0.952, 0.905, 0.857, 0.807, 0.753, 0.695, 0.634, 0.573, 0.513, 0.457, 0.362, 0.288, 0.233, 0.192, 0.160, 0.135, 0.116, 0.107],
    1300: [1.000, 0.976, 0.952, 0.905, 0.858, 0.809, 0.757, 0.701, 0.643, 0.584, 0.527, 0.472, 0.378, 0.303, 0.247, 0.203, 0.170, 0.144, 0.123, 0.115],
    1400: [1.000, 0.976, 0.952, 0.906, 0.859, 0.811, 0.760, 0.707, 0.651, 0.595, 0.539, 0.486, 0.392, 0.317, 0.259, 0.214, 0.180, 0.153, 0.131, 0.122],
    1500: [1.000, 0.976, 0.952, 0.906, 0.860, 0.813, 0.763, 0.712, 0.658, 0.603, 0.550, 0.498, 0.405, 0.330, 0.271, 0.225, 0.189, 0.161, 0.138, 0.129],
    1600: [1.000, 0.976, 0.952, 0.906, 0.861, 0.814, 0.766, 0.716, 0.664, 0.611, 0.559, 0.508, 0.417, 0.342, 0.282, 0.235, 0.198, 0.169, 0.145, 0.135],
    1700: [1.000, 0.976, 0.952, 0.906, 0.861, 0.815, 0.768, 0.719, 0.669, 0.618, 0.567, 0.518, 0.428, 0.353, 0.292, 0.245, 0.207, 0.177, 0.152, 0.142],
    1800: [1.000, 0.976, 0.952, 0.906, 0.862, 0.816, 0.770, 0.722, 0.673, 0.624, 0.574, 0.526, 0.438, 0.363, 0.302, 0.254, 0.215, 0.184, 0.159, 0.148],
    1900: [1.000, 0.976, 0.952, 0.907, 0.862, 0.817, 0.772, 0.725, 0.677, 0.629, 0.581, 0.534, 0.447, 0.373, 0.312, 0.262, 0.223, 0.191, 0.165, 0.154],
    2100: [1.000, 0.976, 0.952, 0.907, 0.863, 0.818, 0.773, 0.728, 0.681, 0.634, 0.587, 0.541, 0.455, 0.382, 0.320, 0.271, 0.230, 0.198, 0.172, 0.160]
  };

  /* ---------- analysis-method labels (spec §4.2 rule: a force with
     no named method is a bug) ---------- */
  var METHOD_LABELS = {
    'coefficients': 'BS 8110 Table 3.5 coefficients',
    'substitute-frame': 'Substitute frame (BS 8110 3.2.1.2)',
    'solver': 'Frame solver — matrix stiffness (Phase H1)'
  };
  var METHOD_LABELS_SHORT = {
    'coefficients': 'Table 3.5 coefficients (BS 8110 3.4.3)',
    'substitute-frame': 'Substitute frame (BS 8110 3.2.1.2)',
    'solver': 'Frame solver — matrix stiffness (Phase H1)'
  };

  /* ---------- design settings ---------- */
  function defaultDesignSettings() {
    return {
      // Phase H1 — analysis method (spec §4.2C): 'coefficients' is the
      // DEFAULT — the shipped method until the solver is validated
      // against ProtaStructure (must-verify frameSolverProta). 'solver'
      // runs the matrix-stiffness frame solver (js/solver.js) instead,
      // per beam line, with pattern loading. The setting is stored PER
      // PROJECT (project.analysis.designSettings), never global.
      analysisMethod: 'coefficients', // 'coefficients' | 'solver'
      // Base fixity for the solver's ground-floor column stubs (spec
      // §4.1): 'pinned' is the default (pad footing on soil, modelled
      // as pinned); 'fixed' is the preference. Only the solver uses it.
      baseFixity: 'pinned', // 'pinned' | 'fixed'
      maxBeamDepthMm: 600, // the design may deepen a beam up to this; beyond it, FAIL with "add a column"
      maxColSizeMm: 300, // the design may enlarge a column up to this square size
      maxSlabThicknessMm: 250, // the design may thicken a slab up to this (all slabs share one thickness); beyond it, FAIL with "add a beam/column"
      braced: true, // floors provide bracing — unbraced is an engineer override
      engineerName: '', // recorded on every override / fix
      linkDiaMm: 8,
      // Phase D — footings (spec §5.4). The bearing pressure is a
      // REQUIRED engineer input with NO invented default: null blocks
      // the footing design (loads still run). `bearingSource` is one of
      // 'soil-report' | 'assumed' | 'local-knowledge' | 'other';
      // 'assumed' is flagged ASSUMED on every footing card, the report
      // line and every export.
      bearingPressure: null, // kN/m² — allowable bearing pressure, engineer-entered
      bearingSource: '', // source of the bearing pressure
      bearingSourceNote: '', // free text: report reference, trial pit, date
      footingCoverMm: 40, // 40 mm on blinding (Table 3.3); 75 mm if cast directly against earth
      maxFootingSizeMm: 4000, // the design may enlarge a base up to this; beyond it, FAIL
      maxFootingDepthMm: 900, // the design may deepen a pad up to this; beyond it, FAIL
      // Phase E — stairs (spec §5.5). The storey height is a REQUIRED
      // engineer input with NO invented default: the DWG is 2D plans,
      // so no floor-to-floor height can be read from it. null blocks
      // the stair design (loads still run). maxStairWaistMm caps the
      // Fix-it thickening; one waist thickness per project (the loads
      // setting stairWaistMm, Phase A) — see designStairs.
      storeyHeightMm: null, // mm — floor-to-floor height, engineer-entered
      maxStairWaistMm: 400, // the design may thicken a stair waist up to this; beyond it, FAIL
      // Phase F — roof (spec §5.6). The pitch is a REQUIRED engineer
      // input with NO invented default: null blocks the timber roof
      // (loads still run). The option switch is timber truss
      // (default) or concrete slab; only the chosen option is
      // designed and shown. Spacing default 600 mm (BS 5268-3
      // standard centres; 400 mm offered for heavy coverings).
      // Covering weight comes from the verified options table
      // (TIMBER_COVERINGS) or the engineer's own override figure —
      // never a UK tile weight as a Nigerian default. The ceiling
      // tie load 0.25 kN/m² is the IEM 7 m standard truss figure,
      // editable. The concrete-slab option needs the Phase A roof
      // dead build-up (loads setting, still no default).
      roofType: 'timber', // 'timber' | 'slab'
      pitchDeg: null, // degrees — REQUIRED, 15–45° standard range, engineer-entered
      roofSpacingMm: 600, // truss centres, mm
      coveringKey: 'aluminium-055', // key into TIMBER_COVERINGS
      coveringWeightOverride: null, // kN/m² of slope — engineer's own figure, with source
      coveringWeightSource: '', // source of the override figure
      timberGrade: 'TR26', // 'C16' | 'C24' | 'TR26'
      serviceClass: 2, // 1 | 2 | 3 (BS 5268-2 Table 16 — class 3 reduces stresses)
      roofOverhangMm: 0, // eaves overhang beyond the wall plate, mm
      wallPlateWidthMm: 100, // bearing width at the wall plate, mm
      ceilingLoad: 0.25, // kN/m² on plan — ceiling + services on the tie, IEM figure
      // Phase H3 — foundations and lateral (js/lateral.js). Footing type
      // is a PER-COLUMN choice (pad default): footingTypes maps a
      // ground-column id to 'pad' | 'combined' | 'raft' | 'piles'.
      // 'combined' needs an overlapping partner (the overlap pairs);
      // 'raft' on any column builds ONE raft for the whole building;
      // 'piles' needs pileCapacityKN (REQUIRED, no invented default).
      footingTypes: {}, // { colId: 'pad' | 'combined' | 'raft' | 'piles' }
      maxCombinedLengthMm: 8000, // a rectangular combined footing may run this long; beyond it, trapezoidal (outside scope)
      pileCapacityKN: null, // kN per pile, SERVICE — allowable pile load, engineer-entered, REQUIRED for piles
      pileDiaMm: 450, // pile diameter, mm — standard sizes 300 / 450 / 600 offered
      pileSource: '', // source of the pile capacity (site investigation / piling contractor)
      raftEdgeMm: 500, // raft edge projection beyond the outermost columns, mm
      // Phase H3 — wind/lateral inputs (BS 6399-2). Vb lives on the
      // Phase A wind setting; Sb (terrain and building factor, Table 4)
      // is REQUIRED here — no invented default. Cpe windward/leeward
      // carry stated simplified defaults (+0.7 / −0.3) to confirm
      // against Table 5 (must-verify windCpTable5); Ca = 1.0.
      windSb: null, // terrain and building factor Sb, BS 6399-2 Table 4 — REQUIRED
      windCpeW: 0.7, // external pressure coefficient, windward (simplified — confirm Table 5)
      windCpeL: -0.3, // external pressure coefficient, leeward (simplified — confirm Table 5)
      windAltitudeM: 0 // site altitude above sea level, m (Sa = 1 + 0.001·ΔS)
    };
  }
  function normalizeDesignSettings(input) {
    var d = defaultDesignSettings();
    if (input && typeof input === 'object') {
      if (isNum(input.maxBeamDepthMm)) d.maxBeamDepthMm = input.maxBeamDepthMm;
      if (input.analysisMethod === 'coefficients' || input.analysisMethod === 'solver') d.analysisMethod = input.analysisMethod;
      if (input.baseFixity === 'pinned' || input.baseFixity === 'fixed') d.baseFixity = input.baseFixity;
      if (isNum(input.maxColSizeMm)) d.maxColSizeMm = input.maxColSizeMm;
      if (isNum(input.maxSlabThicknessMm)) d.maxSlabThicknessMm = input.maxSlabThicknessMm;
      if (typeof input.braced === 'boolean') d.braced = input.braced;
      if (typeof input.engineerName === 'string') d.engineerName = input.engineerName;
      if (LINK_DIAS.indexOf(input.linkDiaMm) !== -1) d.linkDiaMm = input.linkDiaMm;
      if (isNum(input.bearingPressure)) d.bearingPressure = input.bearingPressure;
      if (typeof input.bearingSource === 'string') d.bearingSource = input.bearingSource;
      if (typeof input.bearingSourceNote === 'string') d.bearingSourceNote = input.bearingSourceNote;
      if (isNum(input.footingCoverMm)) d.footingCoverMm = input.footingCoverMm;
      if (isNum(input.maxFootingSizeMm)) d.maxFootingSizeMm = input.maxFootingSizeMm;
      if (isNum(input.maxFootingDepthMm)) d.maxFootingDepthMm = input.maxFootingDepthMm;
      if (isNum(input.storeyHeightMm)) d.storeyHeightMm = input.storeyHeightMm;
      if (isNum(input.maxStairWaistMm)) d.maxStairWaistMm = input.maxStairWaistMm;
      if (input.roofType === 'timber' || input.roofType === 'slab') d.roofType = input.roofType;
      if (isNum(input.pitchDeg)) d.pitchDeg = input.pitchDeg;
      if (isNum(input.roofSpacingMm)) d.roofSpacingMm = input.roofSpacingMm;
      if (typeof input.coveringKey === 'string' && TIMBER_COVERINGS[input.coveringKey]) d.coveringKey = input.coveringKey;
      if (isNum(input.coveringWeightOverride)) d.coveringWeightOverride = input.coveringWeightOverride;
      if (typeof input.coveringWeightSource === 'string') d.coveringWeightSource = input.coveringWeightSource;
      if (typeof input.timberGrade === 'string' && TIMBER_GRADES[input.timberGrade]) d.timberGrade = input.timberGrade;
      if (input.serviceClass === 1 || input.serviceClass === 2 || input.serviceClass === 3) d.serviceClass = input.serviceClass;
      if (isNum(input.roofOverhangMm)) d.roofOverhangMm = input.roofOverhangMm;
      if (isNum(input.wallPlateWidthMm)) d.wallPlateWidthMm = input.wallPlateWidthMm;
      if (isNum(input.ceilingLoad)) d.ceilingLoad = input.ceilingLoad;
      // Phase H3 — footing types are stored per column. The UI saves
      // them as flat keys 'footingType:<colId>' (data-dset) as well as
      // as a footingTypes object; both forms are accepted here.
      if (input.footingTypes && typeof input.footingTypes === 'object') {
        Object.keys(input.footingTypes).forEach(function (k) {
          if (['pad', 'combined', 'raft', 'piles'].indexOf(input.footingTypes[k]) !== -1) d.footingTypes[k] = input.footingTypes[k];
        });
      }
      Object.keys(input).forEach(function (k) {
        if (k.indexOf('footingType:') === 0) {
          var colId = k.slice('footingType:'.length);
          if (['pad', 'combined', 'raft', 'piles'].indexOf(input[k]) !== -1) d.footingTypes[colId] = input[k];
        }
      });
      if (isNum(input.maxCombinedLengthMm)) d.maxCombinedLengthMm = input.maxCombinedLengthMm;
      if (isNum(input.pileCapacityKN)) d.pileCapacityKN = input.pileCapacityKN;
      if ([300, 450, 600].indexOf(input.pileDiaMm) !== -1) d.pileDiaMm = input.pileDiaMm;
      if (typeof input.pileSource === 'string') d.pileSource = input.pileSource;
      if (isNum(input.raftEdgeMm)) d.raftEdgeMm = input.raftEdgeMm;
      if (isNum(input.windSb)) d.windSb = input.windSb;
      if (isNum(input.windCpeW)) d.windCpeW = input.windCpeW;
      if (isNum(input.windCpeL)) d.windCpeL = input.windCpeL;
      if (isNum(input.windAltitudeM)) d.windAltitudeM = input.windAltitudeM;
    }
    return d;
  }
  // Bearing-pressure gate (pure): null / zero / negative blocks the
  // footing design — the site never invents a soil value.
  function bearingStatus(designSettings) {
    var s = designSettings || defaultDesignSettings();
    var p = s.bearingPressure;
    if (!isNum(p) || p <= 0) return { blocked: true, pressure: null, assumed: false, source: s.bearingSource || '', note: s.bearingSourceNote || '', message: 'No bearing pressure entered — footing design is blocked. Enter the allowable bearing pressure (kN/m²) with its source on the Footings page. Loads still run; footings show "needs bearing pressure".' };
    return { blocked: false, pressure: p, assumed: s.bearingSource === 'assumed', source: s.bearingSource || '', note: s.bearingSourceNote || '', message: '' };
  }

  // Storey-height gate (pure): blocked until SOME height is entered —
  // a Stairs-page override, the Loads-page project height, or any
  // per-floor override. The site never invents a storey height, not
  // even a "typical 3.0 m". The DWG is 2D plans; the height is not in
  // it. (Loads and columns still fall back to the 3.0 m default when
  // nothing is entered — but stairs stay blocked, because a stair
  // designed at an invented height would put real risers on the
  // drawing.) settings is optional: a one-argument call behaves as
  // before (override only). Returns heightMm = the Stairs override
  // when one is set, else the project height in mm when one is set,
  // else null (per-floor heights have no single value).
  function storeyHeightStatus(designSettings, settings) {
    var s = designSettings || defaultDesignSettings();
    var h = s.storeyHeightMm;
    if (isNum(h) && h > 0) return { blocked: false, heightMm: h, message: '' };
    if (settings) {
      if (isNum(settings.storeyHeightM) && settings.storeyHeightM > 0) return { blocked: false, heightMm: settings.storeyHeightM * 1000, message: '' };
      if (Array.isArray(settings.storeyHeightByFloor) && settings.storeyHeightByFloor.some(function (v) { return isNum(v) && v > 0; })) return { blocked: false, heightMm: null, message: '' };
    }
    return { blocked: true, heightMm: null, message: 'No storey height entered — stair design is blocked. Enter the floor-to-floor height on the Loads page (one project height, or a different height per floor). The drawing is 2D plans, so the height cannot be read from it, and the site never invents one — not even a "typical 3.0 m". Loads still run; stairs show "needs storey height".' };
  }

  // Per-storey heights: the Loads-page resolution (per-floor override
  // → project height → layout height → 3.0 m default) via
  // AN.resolveStoreyHeightM — the same chain Phase A uses, so loads
  // and columns can never disagree about a floor's height.
  function layoutHeightM(settings, layout, floorIndex) {
    return AN.resolveStoreyHeightM(settings, layout, floorIndex);
  }

  /* ---------- bar picking ---------- */
  // Smallest (area, then diameter) bar arrangement fitting the width with
  // 25 mm clear gaps, providing at least reqArea. Returns null when no
  // arrangement up to 6 bars fits or the 4% cap is breached.
  function pickBars(reqArea, bMm, coverMm, linkDiaMm, maxCount) {
    var avail = bMm - 2 * coverMm - 2 * linkDiaMm;
    var best = null;
    var counts = [];
    for (var n = 2; n <= (maxCount || 6); n++) counts.push(n);
    BAR_DIAS.forEach(function (dia) {
      counts.forEach(function (n) {
        var area = n * BAR_AREAS[dia];
        if (area < reqArea) return;
        var need = n * dia + (n - 1) * 25;
        if (need > avail) return;
        if (!best || area < best.area || (area === best.area && dia < best.dia)) {
          best = { count: n, dia: dia, area: r1(area) };
        }
      });
    });
    return best;
  }
  function barsArea(bars) { return bars ? bars.count * BAR_AREAS[bars.dia] : 0; }

  /* ---------- flexure (BS 8110 3.4.4) ---------- */
  // Designs ONE section (one face in tension) for moment M (kNm, positive).
  // Returns traced steps + the chosen bars. d is recomputed once with the
  // chosen tension-bar diameter so the reported d matches the bars.
  function designFlexure(MkNm, bMm, hMm, fcu, fy, coverMm, linkDiaMm, opts) {
    opts = opts || {};
    var M = MkNm * 1e6; // Nmm
    var minSteel = 0.0013 * bMm * hMm; // Table 3.25, fy 460
    if (fy < 460) minSteel = 0.0024 * bMm * hMm;
    var maxSteel = 0.04 * bMm * hMm; // cl. 3.12.6
    function dFor(barDia) { return hMm - coverMm - linkDiaMm - barDia / 2; }
    function dPrimeFor(barDia) { return coverMm + linkDiaMm + barDia / 2; }
    // First pass with Y16 to get d, then re-run with the chosen bar.
    var d = dFor(16);
    var dPrime = dPrimeFor(16);
    var K = M / (fcu * bMm * d * d);
    var singly = K <= KPRIME;
    var z, AsReq, AsCompReq, compYields;
    if (singly) {
      z = d * (0.5 + Math.sqrt(Math.max(0, 0.25 - K / 0.9)));
      if (z > 0.95 * d) z = 0.95 * d;
      AsReq = M / (STEEL_FACTOR * fy * z);
      AsCompReq = 0;
      compYields = null;
    } else {
      z = d * (0.5 + Math.sqrt(0.25 - KPRIME / 0.9));
      if (z > 0.95 * d) z = 0.95 * d;
      var Mu = KPRIME * fcu * bMm * d * d;
      AsCompReq = (M - Mu) / (STEEL_FACTOR * fy * (d - dPrime));
      AsReq = Mu / (STEEL_FACTOR * fy * z) + AsCompReq;
      var x = (d - z) / 0.45;
      compYields = (dPrime / x) <= 0.37;
    }
    AsReq = Math.max(AsReq, minSteel);
    var bars = pickBars(AsReq, bMm, coverMm, linkDiaMm, 6);
    var compBars = null;
    if (AsCompReq > 0) {
      compBars = pickBars(Math.max(AsCompReq, 0.002 * bMm * hMm), bMm, coverMm, linkDiaMm, 6);
    }
    // Recompute d with the chosen tension bar and re-derive once, so the
    // reported numbers match the bars on the drawing.
    if (bars) {
      var d2 = dFor(bars.dia);
      if (Math.abs(d2 - d) > 0.5) {
        d = d2;
        dPrime = dPrimeFor(compBars ? compBars.dia : 16);
        K = M / (fcu * bMm * d * d);
        singly = K <= KPRIME;
        if (singly) {
          z = d * (0.5 + Math.sqrt(Math.max(0, 0.25 - K / 0.9)));
          if (z > 0.95 * d) z = 0.95 * d;
          AsReq = M / (STEEL_FACTOR * fy * z);
          AsCompReq = 0; compBars = null; compYields = null;
        } else {
          z = d * (0.5 + Math.sqrt(0.25 - KPRIME / 0.9));
          if (z > 0.95 * d) z = 0.95 * d;
          var Mu2 = KPRIME * fcu * bMm * d * d;
          AsCompReq = (M - Mu2) / (STEEL_FACTOR * fy * (d - dPrime));
          AsReq = Mu2 / (STEEL_FACTOR * fy * z) + AsCompReq;
          var x2 = (d - z) / 0.45;
          compYields = (dPrime / x2) <= 0.37;
          compBars = pickBars(Math.max(AsCompReq, 0.002 * bMm * hMm), bMm, coverMm, linkDiaMm, 6);
        }
        AsReq = Math.max(AsReq, minSteel);
        bars = pickBars(AsReq, bMm, coverMm, linkDiaMm, 6);
      }
    }
    var AsProv = barsArea(bars);
    var AsCompProv = barsArea(compBars);
    var steps = [
      trace(r3(d), 'mm', 'computed', 'effective depth d = h − cover − link − bar/2', 'BS 8110 3.4.4',
        [inp('h', hMm, 'mm', 'input'), inp('cover', coverMm, 'mm', 'standard'), inp('link', linkDiaMm, 'mm', 'input'), inp('bar', bars ? bars.dia : 16, 'mm', 'computed')]),
      trace(r3(K), '', 'computed', 'K = M / (fcu·b·d²)', 'BS 8110 3.4.4',
        [inp('M', r3(MkNm), 'kNm', 'computed'), inp('fcu', fcu, 'N/mm²', 'input'), inp('b', bMm, 'mm', 'input'), inp('d', r3(d), 'mm', 'computed')]),
      trace(r3(z), 'mm', 'computed', singly ? 'z = d·(0.5 + √(0.25 − K/0.9)) ≤ 0.95d — calculated value stands' : 'z = d·(0.5 + √(0.25 − K\'/0.9)) = 0.775d at the K\' limit', 'BS 8110 3.4.4',
        [inp('K', r3(K), '', 'computed'), inp('d', r3(d), 'mm', 'computed')]),
      trace(r3(AsReq), 'mm²', 'computed', singly ? 'As = M / (0.87·fy·z)' : 'As = K\'·fcu·b·d² / (0.87·fy·z) + As\'', 'BS 8110 3.4.4' + (singly ? '' : ' / 3.4.4.4'),
        [inp('M', r3(MkNm), 'kNm', 'computed'), inp('fy', fy, 'N/mm²', 'input'), inp('z', r3(z), 'mm', 'computed')])
    ];
    if (!singly) {
      steps.push(trace(r3(AsCompReq), 'mm²', 'computed', 'As\' = (M − K\'·fcu·b·d²) / (0.87·fy·(d − d\'))', 'BS 8110 3.4.4.4',
        [inp('M', r3(MkNm), 'kNm', 'computed'), inp("K'", KPRIME, '', 'standard'), inp("d'", r3(dPrime), 'mm', 'computed')]));
      steps.push(trace(compYields ? 1 : 0, '', 'computed', 'compression steel yields: d\'/x = ' + r3(dPrime / ((d - z) / 0.45)) + ' ≤ 0.37, so the 0.87·fy stress stands' + (compYields ? '' : ' — FAIL: the compression steel does not yield, the As\' formula does not hold'),
        'BS 8110 3.4.4.4', [inp("d'", r3(dPrime), 'mm', 'computed'), inp('x', r3((d - z) / 0.45), 'mm', 'computed')]));
    }
    steps.push(trace(r3(minSteel), 'mm²', 'standard', 'As,min = 0.13%·b·h (fy 460)', 'BS 8110 Table 3.25',
      [inp('b', bMm, 'mm', 'input'), inp('h', hMm, 'mm', 'input')]));
    return {
      M: MkNm, b: bMm, h: hMm, d: r2(d), dPrime: r2(dPrime), K: r3(K), z: r2(z),
      singly: singly, AsReq: r1(AsReq), AsCompReq: r1(AsCompReq), compYields: compYields,
      bars: bars, compBars: compBars, AsProv: r1(AsProv), AsCompProv: r1(AsCompProv),
      minSteel: r1(minSteel), maxSteel: r1(maxSteel), steps: steps,
      flexureRatio: AsProv > 0 ? r3(AsReq / AsProv) : 99,
      maxSteelRatio: r3(Math.max(AsProv, AsCompProv) / maxSteel)
    };
  }

  /* ---------- shear (BS 8110 3.4.5, Tables 3.7/3.8) ---------- */
  function shearVc(AsTension, bMm, dMm, fcu) {
    var ratio = clamp(100 * AsTension / (bMm * dMm), 0.15, 3);
    var depthFactor = Math.max(Math.pow(400 / dMm, 0.25), 0.67);
    var vc = (0.79 / 1.25) * Math.pow(ratio, 1 / 3) * depthFactor * Math.pow(Math.min(fcu, 40) / 25, 1 / 3);
    return {
      vc: r3(vc), ratio: r3(ratio), depthFactor: r3(depthFactor),
      steps: [
        trace(r3(ratio), '%', 'computed', '100As/bd, clamped to 0.15 – 3.0', 'BS 8110 Table 3.8',
          [inp('As', r1(AsTension), 'mm²', 'computed'), inp('b', bMm, 'mm', 'input'), inp('d', r2(dMm), 'mm', 'computed')]),
        trace(r3(vc), 'N/mm²', 'computed', 'vc = (0.79/1.25)·(100As/bd)^(1/3)·(400/d)^(1/4)·(fcu/25)^(1/3)', 'BS 8110 Table 3.8',
          [inp('100As/bd', r3(ratio), '%', 'computed'), inp('(400/d)^(1/4)', r3(depthFactor), '', 'computed'), inp('fcu', fcu, 'N/mm²', 'input')])
      ]
    };
  }
  // Links for design shear V (kN). compBarDiaMm = smallest compression
  // bar, or null: containment (12×) applies only where compression steel
  // is designed. Returns the chosen links + capacity.
  function designLinks(VkN, bMm, dMm, vc, fyv, compBarDiaMm, linkDiaMm, fcu) {
    var v = VkN * 1000 / (bMm * dMm);
    var vMax = Math.min(0.8 * Math.sqrt(fcu || 30), 5); // BS 8110 3.4.5.2
    var nominal = 0.4 * bMm / (STEEL_FACTOR * fyv); // Asv/sv, mm²/mm
    var designed = v > vc + 0.4 ? bMm * (v - vc) / (STEEL_FACTOR * fyv) : 0;
    var need = Math.max(nominal, designed);
    var Asv = 2 * BAR_AREAS[linkDiaMm];
    var svCalc = Asv / need;
    var svMax = Math.floor(0.75 * dMm / 25) * 25;
    if (compBarDiaMm) svMax = Math.min(svMax, Math.floor(12 * compBarDiaMm / 25) * 25);
    var sv = Math.max(75, Math.min(Math.floor(svCalc / 25) * 25, svMax));
    if (sv < 75) sv = 75;
    var provided = Asv / sv; // Asv/sv actually provided
    var vCap = vc + STEEL_FACTOR * fyv * provided / bMm;
    return {
      v: r3(v), vc: vc, vMax: r3(vMax), nominal: designed > 0,
      AsvPerSvReq: r3(need), Asv: r1(Asv), linkDia: linkDiaMm, spacing: sv,
      vCapacity: r3(Math.min(vCap, vMax)), ratio: r3(v / Math.min(vCap, vMax)),
      steps: [
        trace(r3(v), 'N/mm²', 'computed', 'v = V / (b·d)', 'BS 8110 3.4.5',
          [inp('V', r3(VkN), 'kN', 'computed'), inp('b', bMm, 'mm', 'input'), inp('d', r2(dMm), 'mm', 'computed')]),
        trace(r3(need), 'mm²/mm', 'computed', designed > 0 ? 'Asv/sv = b·(v − vc) / (0.87·fyv) — designed links' : 'Asv/sv = 0.4·b / (0.87·fyv) — nominal links (v ≤ vc + 0.4)', 'BS 8110 Table 3.7',
          [inp('v', r3(v), 'N/mm²', 'computed'), inp('vc', vc, 'N/mm²', 'computed')]),
        trace(sv, 'mm', 'computed', 'Provide R' + linkDiaMm + ' @ ' + sv + ' mm (spacing ≤ 0.75d' + (compBarDiaMm ? ' and ≤ 12 × ' + compBarDiaMm + ' mm compression bar' : '') + ')', 'BS 8110 3.4.5.5',
          [inp('Asv', r1(Asv), 'mm²', 'standard'), inp('0.75d', Math.floor(0.75 * dMm), 'mm', 'computed')])
      ]
    };
  }

  /* ---------- deflection (BS 8110 3.4.6, Tables 3.9–3.11, 1997) ---------- */
  function deflectionCheck(spanMm, dMm, bMm, MkNm, AsReq, AsProv, AsCompProv, support) {
    var basic = support === 'cantilever' ? 7 : support === 'simply-supported' ? 20 : 26;
    var fs = AsProv > 0 ? 2 * 460 * AsReq / (3 * AsProv) : 460;
    var mOverBd2 = MkNm * 1e6 / (bMm * dMm * dMm);
    var mfT = Math.min(2.0, 0.55 + (477 - fs) / (120 * (0.9 + mOverBd2)));
    var compRatio = AsCompProv > 0 ? 100 * AsCompProv / (bMm * dMm) : 0;
    var mfC = Math.min(2.0, 1 + compRatio / (3 + compRatio));
    var allowable = basic * mfT * mfC;
    var actual = spanMm / dMm;
    return {
      basic: basic, fs: r1(fs), mOverBd2: r3(mOverBd2), mfTension: r3(mfT), mfCompression: r3(mfC),
      allowable: r2(allowable), actual: r2(actual), ratio: r3(actual / allowable),
      steps: [
        trace(r2(actual), '', 'computed', 'actual span/effective-depth = L / d', 'BS 8110 3.4.6',
          [inp('L', r1(spanMm), 'mm', 'input'), inp('d', r2(dMm), 'mm', 'computed')]),
        trace(r1(fs), 'N/mm²', 'computed', 'service stress fs = 2·fy·As,req / (3·As,prov)', 'BS 8110 Table 3.10',
          [inp('As,req', r1(AsReq), 'mm²', 'computed'), inp('As,prov', r1(AsProv), 'mm²', 'computed')]),
        trace(r3(mfT), '', 'computed', 'tension modification factor = 0.55 + (477 − fs) / (120·(0.9 + M/bd²)) ≤ 2.0', 'BS 8110 Table 3.10',
          [inp('fs', r1(fs), 'N/mm²', 'computed'), inp('M/bd²', r3(mOverBd2), 'N/mm²', 'computed')]),
        trace(r3(mfC), '', 'computed', 'compression modification factor = 1 + (100As\'/bd) / (3 + 100As\'/bd) ≤ 2.0', 'BS 8110 Table 3.11',
          [inp("100As'/bd", r3(compRatio), '%', 'computed')]),
        trace(r2(allowable), '', 'computed', 'allowable L/d = basic (' + basic + ', ' + support + ') × MF tension × MF compression', 'BS 8110 Table 3.9',
          [inp('basic', basic, '', 'standard'), inp('MF tension', r3(mfT), '', 'computed'), inp('MF compression', r3(mfC), '', 'computed')])
      ]
    };
  }

  /* ---------- continuous-beam solver (substitute frame, cl. 3.2.1.2) ---------- */
  // Spans: [{ L (m), g (kN/m, characteristic dead), q (kN/m, characteristic
  // imposed), points: [{ a (m from left), dead (kN), imp (kN) }] }]
  // Pattern cases: all spans 1.4G+1.6Q; alternate odd/even spans 1.4G+1.6Q
  // with the rest at 1.0G. Outer supports pinned (moment 0, Table 3.5).
  // Slope-deflection in the clockwise-positive convention; internal
  // moments returned sagging-positive (hogging negative).
  function solveContinuousBeam(spans) {
    var n = spans.length;
    if (n === 0) throw new Error('No spans to analyse.');
    if (n === 1) {
      var s0 = spans[0];
      var wAll = 1.4 * s0.g + 1.6 * s0.q;
      var pAll = (s0.points || []).map(function (p) { return { a: p.a, P: 1.4 * p.dead + 1.6 * p.imp }; });
      var Mmid = wAll * s0.L * s0.L / 8;
      var V0 = wAll * s0.L / 2;
      pAll.forEach(function (p) {
        Mmid += p.P * p.a * (s0.L - p.a) / s0.L;
        V0 += p.P * (s0.L - p.a) / s0.L;
      });
      var V1 = wAll * s0.L / 2;
      pAll.forEach(function (p) { V1 += p.P * p.a / s0.L; });
      // The maximum sagging moment is not at midspan when a point load
      // sits off-centre — sample the moment diagram (101 points) and
      // take the peak, which is at the point load for a single point load.
      var Mmax = Mmid;
      for (var s = 0; s <= 100; s++) {
        var x = s0.L * s / 100;
        var mx = wAll * x * (s0.L - x) / 2;
        pAll.forEach(function (p) {
          if (x >= p.a) mx += p.P * p.a * (s0.L - x) / s0.L;
          else mx += p.P * x * (s0.L - p.a) / s0.L;
        });
        if (mx > Mmax) Mmax = mx;
      }
      var single = {
        spanMoments: [{ mid: r3(Mmax) }], supportMoments: [0, 0],
        shears: [{ left: r3(V0), right: r3(V1) }]
      };
      return {
        cases: [{ id: 'all', label: 'all spans loaded (1.4Gk + 1.6Qk)',
          spanMoments: single.spanMoments, supportMoments: single.supportMoments,
          shears: single.shears }],
        governing: single
      };
    }
    function fem(w, L, pts) {
      var fl = -w * L * L / 12, fr = w * L * L / 12;
      (pts || []).forEach(function (p) {
        var a = p.a, b = L - a;
        fl += -p.P * a * b * b / (L * L);
        fr += p.P * a * a * b / (L * L);
      });
      return { left: fl, right: fr };
    }
    function caseLoads(pattern) {
      // pattern: 'all' | 'odd' | 'even' — which spans carry imposed load.
      return spans.map(function (s, i) {
        var loaded = pattern === 'all' || (pattern === 'odd' && i % 2 === 0) || (pattern === 'even' && i % 2 === 1);
        var w = loaded ? 1.4 * s.g + 1.6 * s.q : 1.0 * s.g;
        var pts = (s.points || []).map(function (p) {
          return { a: p.a, P: loaded ? 1.4 * p.dead + 1.6 * p.imp : 1.0 * p.dead };
        });
        return { L: s.L, w: w, points: pts };
      });
    }
    function solveCase(loads) {
      // Rotational DOFs at interior joints 1..n-1 (clockwise positive).
      // Element i connects joint i to i+1; I is taken as 1.0 for every
      // span here (same section along the line) — relative stiffness
      // I/L only; absolute E cancels in the joint equations.
      var m = n - 1; // number of interior joints
      var A = [], B = [];
      for (var j = 0; j < m; j++) { A.push([]); for (var k = 0; k < m; k++) A[j].push(0); B.push(0); }
      var f = loads.map(function (ld) { return fem(ld.w, ld.L, ld.points); });
      // Stiffness of span i seen from its ends: k = 2EI/L with E*I = 1.
      function kOf(i) { return 2 / loads[i].L; }
      for (var j = 0; j < m; j++) {
        var joint = j + 1; // global joint index
        var leftSpan = joint - 1, rightSpan = joint;
        // Left span (ends at this joint on its right): pinned far end
        // (joint 0) if it is span 0, else its left joint is interior.
        if (leftSpan === 0) {
          // Pinned outer end: modified stiffness 3EI/L from this joint,
          // modified FEM = FEM_right − FEM_left/2.
          var kL = 3 / loads[0].L;
          A[j][j] += kL;
          B[j] -= (f[0].right - f[0].left / 2);
        } else {
          var kL2 = kOf(leftSpan);
          A[j][j] += 2 * kL2;
          A[j][j - 1] += kL2;
          B[j] -= f[leftSpan].right;
        }
        if (rightSpan === n - 1) {
          var kR = 3 / loads[n - 1].L;
          A[j][j] += kR;
          B[j] -= (f[n - 1].left - f[n - 1].right / 2);
        } else {
          var kR2 = kOf(rightSpan);
          A[j][j] += 2 * kR2;
          A[j][j + 1] += kR2;
          B[j] -= f[rightSpan].left;
        }
      }
      // Gaussian elimination (tridiagonal, small).
      var theta = [];
      for (var i = 0; i < m; i++) theta.push(0);
      var Aa = A.map(function (row) { return row.slice(); });
      var Bb = B.slice();
      for (var c = 0; c < m; c++) {
        var piv = Aa[c][c];
        if (Math.abs(piv) < 1e-12) throw new Error('Substitute-frame solver: singular joint equations.');
        for (var r = c + 1; r < m; r++) {
          var fac = Aa[r][c] / piv;
          for (var cc = c; cc < m; cc++) Aa[r][cc] -= fac * Aa[c][cc];
          Bb[r] -= fac * Bb[c];
        }
      }
      for (var rr = m - 1; rr >= 0; rr--) {
        var sum = Bb[rr];
        for (var cc = rr + 1; cc < m; cc++) sum -= Aa[rr][cc] * theta[cc];
        theta[rr] = sum / Aa[rr][rr];
      }
      // End moments (clockwise-positive), then internal sagging-positive:
      // internal_left = M_cw(left), internal_right = −M_cw(right).
      var supportMoments = []; // internal, hogging negative, n+1 joints
      var spanMoments = [];
      var shears = [];
      for (var i = 0; i < n; i++) {
        var ld = loads[i];
        var thL = i === 0 ? null : theta[i - 1];
        var thR = i === n - 1 ? null : theta[i];
        var k = 2 / ld.L;
        var mL, mR;
        if (i === 0) {
          mL = 0;
          // Right end: M = 3k·θR + (FEM_right − FEM_left/2) in the
          // clockwise convention — with θL eliminated. Recompute from
          // the un-modified equation using θL from M_L = 0:
          var thL0 = -(f[0].left + k * thR) / (2 * k);
          mR = k * (thL0 + 2 * thR) + f[0].right;
        } else if (i === n - 1) {
          var thRn = -(f[n - 1].right + k * thL) / (2 * k);
          mL = k * (2 * thL + thRn) + f[n - 1].left;
          mR = 0;
        } else {
          mL = k * (2 * thL + thR) + f[i].left;
          mR = k * (thL + 2 * thR) + f[i].right;
        }
        var iL = mL, iR = -mR; // internal sagging-positive
        supportMoments[i] = iL;
        supportMoments[i + 1] = iR;
        // Midspan / max sagging moment by sampling (101 points).
        var best = -Infinity, bestX = 0;
        var v0L = ld.w * ld.L / 2;
        ld.points.forEach(function (p) { v0L += p.P * (ld.L - p.a) / ld.L; });
        var v0R = ld.w * ld.L / 2;
        ld.points.forEach(function (p) { v0R += p.P * p.a / ld.L; });
        var VL = v0L + (iR - iL) / ld.L;
        for (var s = 0; s <= 100; s++) {
          var x = ld.L * s / 100;
          // Simply-supported moment from UDL + point loads at x, plus
          // the linear interpolation between the end moments.
          var m0 = ld.w * x * (ld.L - x) / 2;
          ld.points.forEach(function (p) {
            if (x >= p.a) m0 += p.P * p.a * (ld.L - x) / ld.L;
            else m0 += p.P * x * (ld.L - p.a) / ld.L;
          });
          var mx = iL * (1 - x / ld.L) + iR * (x / ld.L) + m0;
          if (mx > best) { best = mx; bestX = x; }
        }
        spanMoments.push({ mid: r3(best), at: r2(bestX) });
        var VR = v0R + (iL - iR) / ld.L;
        shears.push({ left: r3(VL), right: r3(VR) });
      }
      return {
        spanMoments: spanMoments,
        supportMoments: supportMoments.map(function (v) { return r3(v); }),
        shears: shears,
        fem: f.map(function (ff) { return { left: r3(ff.left), right: r3(ff.right) }; })
      };
    }
    var cases = ['all', 'odd', 'even'].map(function (pat) {
      var res = solveCase(caseLoads(pat));
      res.id = pat;
      res.label = pat === 'all' ? 'all spans loaded (1.4Gk + 1.6Qk)' :
        pat === 'odd' ? 'alternate spans loaded — odd spans (1.4Gk + 1.6Qk), even spans 1.0Gk' :
        'alternate spans loaded — even spans (1.4Gk + 1.6Qk), odd spans 1.0Gk';
      return res;
    });
    // Governing values: max sagging per span, most hogging per support,
    // max shear magnitude per span end.
    var gov = { spanMoments: [], supportMoments: [], shears: [] };
    for (var i = 0; i < n; i++) {
      var mid = -Infinity;
      cases.forEach(function (c) { if (c.spanMoments[i].mid > mid) mid = c.spanMoments[i].mid; });
      gov.spanMoments.push({ mid: r3(mid) });
      var vL = -Infinity, vR = -Infinity;
      cases.forEach(function (c) {
        vL = Math.max(vL, Math.abs(c.shears[i].left));
        vR = Math.max(vR, Math.abs(c.shears[i].right));
      });
      gov.shears.push({ left: r3(vL), right: r3(vR) });
    }
    for (var j = 0; j <= n; j++) {
      var hog = 0;
      cases.forEach(function (c) { if (c.supportMoments[j] < hog) hog = c.supportMoments[j]; });
      gov.supportMoments.push(r3(hog));
    }
    return { cases: cases, governing: gov };
  }

  /* ---------- Table 3.5 coefficients (cl. 3.4.3) ---------- */
  var COEFF = {
    moment: { outerSupport: 0, endSpanMid: 0.09, firstInterior: -0.11, interiorSpanMid: 0.07, interiorSupport: -0.08 },
    shear: { outer: 0.45, firstInterior: 0.60, interior: 0.55 }
  };
  // Conditions: ≥ 3 spans; spans differ ≤ 15% of the longest; Qk ≤ Gk on
  // every span; loads substantially UDL (no significant point load:
  // a point load over 15% of the span's total ultimate load counts as
  // significant — stated rule, not a code value).
  function coefficientsApply(spans) {
    var reasons = [];
    if (spans.length < 3) reasons.push('fewer than 3 spans (' + spans.length + ')');
    var longest = Math.max.apply(null, spans.map(function (s) { return s.L; }));
    spans.forEach(function (s, i) {
      if ((longest - s.L) / longest > 0.15) reasons.push('span ' + (i + 1) + ' (' + r2(s.L) + ' m) differs from the longest (' + r2(longest) + ' m) by more than 15%');
      if (s.q > s.g) reasons.push('span ' + (i + 1) + ': imposed load Qk (' + r2(s.q) + ' kN/m) exceeds dead load Gk (' + r2(s.g) + ' kN/m)');
      var totalUlt = (1.4 * s.g + 1.6 * s.q) * s.L;
      (s.points || []).forEach(function (p) {
        var pUlt = 1.4 * p.dead + 1.6 * p.imp;
        if (totalUlt > 0 && pUlt / totalUlt > 0.15) reasons.push('span ' + (i + 1) + ': point load ' + r1(pUlt) + ' kN is more than 15% of the span total ultimate load — not substantially uniformly distributed');
      });
    });
    return { applies: reasons.length === 0, reasons: reasons, longest: longest };
  }
  function coefficientMoments(spans) {
    var n = spans.length;
    var spanMoments = [], supportMoments = [], shears = [];
    for (var i = 0; i < n; i++) {
      var F = (1.4 * spans[i].g + 1.6 * spans[i].q) * spans[i].L;
      var isEnd = i === 0 || i === n - 1;
      spanMoments.push({ mid: r3((isEnd ? COEFF.moment.endSpanMid : COEFF.moment.interiorSpanMid) * F * spans[i].L) });
      var vL, vR;
      if (n === 1) { vL = 0.5 * F; vR = 0.5 * F; }
      else if (i === 0) { vL = COEFF.shear.outer * F; vR = COEFF.shear.firstInterior * F; }
      else if (i === n - 1) { vL = COEFF.shear.firstInterior * F; vR = COEFF.shear.outer * F; }
      else { vL = COEFF.shear.interior * F; vR = COEFF.shear.interior * F; }
      shears.push({ left: r3(vL), right: r3(vR) });
    }
    for (var j = 0; j <= n; j++) {
      if (j === 0 || j === n) supportMoments.push(0);
      else if (j === 1 || j === n - 1) {
        var F1 = (1.4 * spans[j - 1].g + 1.6 * spans[j - 1].q) * spans[j - 1].L;
        var F2 = (1.4 * spans[j].g + 1.6 * spans[j].q) * spans[j].L;
        supportMoments.push(r3(COEFF.moment.firstInterior * Math.max(F1 * spans[j - 1].L, F2 * spans[j].L)));
      } else {
        var Fa = (1.4 * spans[j - 1].g + 1.6 * spans[j - 1].q) * spans[j - 1].L;
        var Fb = (1.4 * spans[j].g + 1.6 * spans[j].q) * spans[j].L;
        supportMoments.push(r3(COEFF.moment.interiorSupport * Math.max(Fa * spans[j - 1].L, Fb * spans[j].L)));
      }
    }
    return { spanMoments: spanMoments, supportMoments: supportMoments, shears: shears };
  }

  /* ---------- beam-line design (§5.1) ---------- */
  // spans: [{ beamId, L, g, q, points: [{ a, dead, imp }] }] — g/q are
  // characteristic kN/m from the takedown; points are characteristic kN.
  // settings: { fcu, fy, coverMm, beamWidthMm, beamDepthMm, linkDiaMm,
  //   maxBeamDepthMm }; overridesByBeamId: { beamId: { depthMm, widthMm,
  //   bottomBars, topBars, linkSpacingMm } } (engineer edits, recorded
  //   per member). The whole line is analysed once (Table 3.5 needs the
  //   line's spans); each span's design is returned in `spans`.
  // injectedAnalysis (Phase H1, optional): { cases, governing } from
  // the frame solver — when given, the line is designed from the
  // solver's governing moments and method is 'solver'; otherwise the
  // coefficients / substitute frame decide as before.
  /* ---------- deep beams (Phase H3, CIRIA Guide 2) ---------- */
  // A beam is DEEP when its span/depth ratio is below the CIRIA limit:
  // single span l/h < 2.0, continuous l/h < 2.5 (CIRIA Guide 2, usable
  // with BS 8110 — see analysis-factcheck.md, Phase H3). This REPLACES
  // the Phase B rule (every span l/h < 2.5 fails as outside scope):
  // the old rule was wrong for a single span (limit 2.0) and threw away
  // beams the CIRIA method designs. A deep beam is DESIGNED here, by
  // the CIRIA method, not failed — but a deep beam whose CIRIA checks
  // still fail is flagged "outside scope — design in ProtaStructure"
  // with the reason, never forced through the ordinary flexure formulas.
  //   ha = min(h, l) — active height; Mu = 0.12·fcu·b·ha² (bending
  //   capacity); Z = 0.2·l + 0.4·ha (single span) or 0.2·l + 0.3·ha
  //   (continuous); As = M/(0.87·fy·Z) — the CIRIA text uses 0.87·fy
  //   (1985 edition); the site uses the settled 0.87·fy (Amendment 3), so the CIRIA formulas now align with it, flagged
  //   must-verify 'ciriaDeepBeam1997'. Main steel is distributed over
  //   a depth of 0.2·ha. Shear (top-loaded, the usual case):
  //   Vu = 2·b·ha²·vc/xe (ha/b < 4) or 1.2·b·ha²·vc/xe (ha/b ≥ 4),
  //   capped at b·ha·vu with vu = min(0.8√fcu, 5) (BS 8110 3.4.5.2);
  //   xe = least of (clear shear span of a load contributing > 50% of
  //   the shear at the support; l/4 for UDL). Bearing ≤ 0.4·fcu over
  //   the effective support length (lesser of support length, 0.2·l0);
  //   the support length is taken as 225 mm (the standard column) and
  //   stated — confirm where the columns differ. Deflection is NOT
  //   checked for a deep beam: the L/d rules do not apply to a deep
  //   member (it is governed by shear and bearing), stated on the card.
  // The applied moments come from the line analysis (Table 3.5 /
  // substitute frame / solver — beam theory), which a deep beam does
  // not strictly follow; the CIRIA method is applied to those moments
  // and the card says so (must-verify ciriaDeepBeam1997).
  // Returns a span-design shaped like designBeamLine's per-span output
  // (mid/left/right/link/checks) so the BBS schedules it unchanged.
  function deepBeamLimit(singleSpan) { return singleSpan ? 2.0 : 2.5; }
  function isDeepSpan(Lmm, hMm, singleSpan) { return Lmm / hMm < deepBeamLimit(singleSpan); }
  function designDeepBeamSpan(opts) {
    var Lmm = opts.Lmm, b = opts.b, h = opts.h, fcu = opts.fcu, fy = opts.fy;
    var coverMm = opts.coverMm, linkDia = opts.linkDiaMm || 8;
    var singleSpan = !!opts.singleSpan;
    var midM = opts.midM || 0, leftM = opts.leftM || 0, rightM = opts.rightM || 0;
    var Vleft = opts.Vleft || 0, Vright = opts.Vright || 0;
    var points = opts.points || []; // [{a (m from left), Pult (kN)}]
    var l = Lmm, ha = Math.min(h, l);
    var limit = deepBeamLimit(singleSpan);
    var Z = singleSpan ? 0.2 * l + 0.4 * ha : 0.2 * l + 0.3 * ha;
    var Mu = 0.12 * fcu * b * ha * ha / 1e6; // kNm
    var Mgov = Math.max(midM, leftM, rightM);
    var minSteel = 0.0013 * b * h; // Table 3.25, fy 460
    var AsReqGov = Math.max(Mgov * 1e6 / (STEEL_FACTOR * fy * Z), minSteel);
    var vu = Math.min(0.8 * Math.sqrt(fcu), 5); // BS 8110 3.4.5.2
    function steelFor(MkNm) {
      var AsReq = Math.max(MkNm * 1e6 / (STEEL_FACTOR * fy * Z), minSteel);
      var bars = pickBars(AsReq, b, coverMm, linkDia, 6);
      var d = h - coverMm - linkDia - (bars ? bars.dia / 2 : 8);
      return {
        M: r3(MkNm), b: b, h: h, d: r2(d), dPrime: r2(coverMm + linkDia + (bars ? bars.dia / 2 : 8)),
        K: null, z: r2(Z), singly: true, AsReq: r1(AsReq), AsCompReq: 0, compYields: null,
        bars: bars, compBars: null, AsProv: r1(barsArea(bars)), AsCompProv: 0,
        minSteel: r1(minSteel), maxSteel: r1(0.04 * b * h),
        flexureRatio: bars ? r3(AsReq / barsArea(bars)) : 99, maxSteelRatio: bars ? r3(barsArea(bars) / (0.04 * b * h)) : 99,
        steps: [
          trace(r3(ha), 'mm', 'computed', 'active height ha = min(h, l)', 'CIRIA Guide 2', [inp('h', h, 'mm', 'input'), inp('l', l, 'mm', 'input')]),
          trace(r3(Z), 'mm', 'computed', 'lever arm Z = 0.2·l + ' + (singleSpan ? '0.4' : '0.3') + '·ha', 'CIRIA Guide 2', [inp('l', l, 'mm', 'input'), inp('ha', r3(ha), 'mm', 'computed')]),
          trace(r1(AsReq), 'mm²', 'computed', 'As = M / (0.87·fy·Z), at least As,min (Table 3.25)', 'CIRIA Guide 2 / BS 8110 3.4.4', [inp('M', r3(MkNm), 'kNm', 'computed'), inp('Z', r3(Z), 'mm', 'computed'), inp('fy', fy, 'N/mm²', 'input')])
        ]
      };
    }
    var mid = steelFor(midM);
    var left = leftM > 0.5 ? steelFor(leftM) : null;
    var right = rightM > 0.5 ? steelFor(rightM) : null;
    // Shear: vc from the governing (largest) tension steel, Table 3.8.
    var AsGov = Math.max(mid.AsProv, left ? left.AsProv : 0, right ? right.AsProv : 0);
    var vcRes = shearVc(AsGov, b, mid.d, fcu);
    var vc = vcRes.vc;
    var vCapMax = b * ha * vu / 1000; // kN
    function shearAt(VkN, side) {
      // Effective shear span: the point load contributing most to this
      // end's shear, if it contributes > 50% of it; else l/4 (UDL).
      var xe = l / 4;
      var vEnd = VkN;
      var bestShare = 0, bestA = null;
      points.forEach(function (p) {
        var contrib = side === 'left' ? p.P * (Lmm / 1000 - p.a) / (Lmm / 1000) : p.P * p.a / (Lmm / 1000);
        var share = vEnd > 0 ? contrib / vEnd : 0;
        if (share > bestShare) { bestShare = share; bestA = p.a; }
      });
      if (bestShare > 0.5 && bestA != null) xe = Math.min(bestA * 1000, l / 4);
      var factor = ha / b < 4 ? 2 : 1.2;
      var Vu = Math.min(factor * b * ha * ha * vc / xe / 1000, vCapMax);
      return { V: r3(VkN), xeMm: Math.round(xe), vc: vc, Vu: r3(Vu), ratio: r3(VkN / Vu), factor: factor,
        steps: vcRes.steps.concat([
          trace(r3(xe), 'mm', 'computed', bestShare > 0.5 ? 'effective shear span xe = distance of the governing point load from the support (it contributes ' + Math.round(bestShare * 100) + '% of the shear)' : 'effective shear span xe = l/4 (uniform load governs)', 'CIRIA Guide 2', [inp('l', l, 'mm', 'input')]),
          trace(r3(Vu), 'kN', 'computed', 'Vu = ' + factor + '·b·ha²·vc/xe, capped at b·ha·vu = ' + r3(vCapMax) + ' kN', 'CIRIA Guide 2 / BS 8110 3.4.5.4', [inp('vc', vc, 'N/mm²', 'computed'), inp('vu', r3(vu), 'N/mm²', 'computed'), inp('ha', r3(ha), 'mm', 'computed')])
        ]) };
    }
    var shL = shearAt(Vleft, 'left'), shR = shearAt(Vright, 'right');
    var Vmax = Math.max(Vleft, Vright);
    var links = designLinks(Vmax, b, mid.d, vc, fy, null, linkDia, fcu);
    // Bearing: reaction over the effective support length (lesser of
    // the 225 mm standard column and 0.2·l0), stress ≤ 0.4·fcu.
    var effSupLen = Math.min(225, 0.2 * l);
    var bearStress = Vmax * 1000 / (b * effSupLen);
    var bearCap = 0.4 * fcu;
    var checks = [];
    function pushCheck(id, label, demand, capacity, ratio, pass, clause, steps, problem) {
      checks.push({ id: id, label: label, demand: demand, capacity: capacity, ratio: r3(ratio), result: pass ? 'pass' : 'fail', clause: clause, steps: steps || [], problem: problem || null });
    }
    pushCheck('deep-bending', 'Deep-beam bending capacity', 'M = ' + r3(Mgov) + ' kNm', 'Mu = ' + r3(Mu) + ' kNm', Mgov / Mu, Mgov <= Mu, 'CIRIA Guide 2 (Mu = 0.12·fcu·b·ha²)', mid.steps,
      Mgov > Mu ? 'applied moment ' + r3(Mgov) + ' kNm exceeds the deep-beam bending capacity Mu = ' + r3(Mu) + ' kNm — deepen the beam or design in ProtaStructure' : null);
    // The governing steel is the largest group among the three faces:
    // a short deep span can hog at both ends with ~zero sagging moment,
    // so the midspan bars alone do not describe the governing steel.
    var govAsProv = Math.max(mid.AsProv, left ? left.AsProv : 0, right ? right.AsProv : 0);
    var govBars = mid.bars;
    if (left && left.AsProv > (govBars ? barsArea(govBars) : 0)) govBars = left.bars;
    if (right && right.AsProv > (govBars ? barsArea(govBars) : 0)) govBars = right.bars;
    pushCheck('deep-main-steel', 'Deep-beam main steel', 'As,req = ' + r1(AsReqGov) + ' mm²', govBars ? 'provided ' + govBars.count + 'Y' + govBars.dia + ' = ' + r1(govAsProv) + ' mm²' : 'no bar arrangement fits the width', govBars ? AsReqGov / govAsProv : 99, !!govBars && AsReqGov <= govAsProv, 'CIRIA Guide 2 / BS 8110 3.4.4', mid.steps,
      !govBars ? 'no bar arrangement fits ' + b + ' mm width for ' + r1(AsReqGov) + ' mm² — widen the beam' : (AsReqGov > govAsProv ? 'main steel ' + r1(govAsProv) + ' mm² is below the required ' + r1(AsReqGov) + ' mm²' : null));
    pushCheck('deep-shear-left', 'Deep-beam shear (left)', 'V = ' + r3(Vleft) + ' kN', 'Vu = ' + r3(shL.Vu) + ' kN', shL.ratio, Vleft <= shL.Vu, 'CIRIA Guide 2 / BS 8110 3.4.5.4', shL.steps,
      Vleft > shL.Vu ? 'left shear ' + r3(Vleft) + ' kN exceeds the deep-beam shear capacity ' + r3(shL.Vu) + ' kN — deepen the beam or design in ProtaStructure' : null);
    pushCheck('deep-shear-right', 'Deep-beam shear (right)', 'V = ' + r3(Vright) + ' kN', 'Vu = ' + r3(shR.Vu) + ' kN', shR.ratio, Vright <= shR.Vu, 'CIRIA Guide 2 / BS 8110 3.4.5.4', shR.steps,
      Vright > shR.Vu ? 'right shear ' + r3(Vright) + ' kN exceeds the deep-beam shear capacity ' + r3(shR.Vu) + ' kN — deepen the beam or design in ProtaStructure' : null);
    pushCheck('deep-bearing', 'Deep-beam bearing', 'stress = ' + r3(bearStress) + ' N/mm²', 'capacity 0.4·fcu = ' + r3(bearCap) + ' N/mm²', bearStress / bearCap, bearStress <= bearCap, 'CIRIA Guide 2', [
      trace(r3(bearStress), 'N/mm²', 'computed', 'bearing stress = reaction / (b × effective support length)', 'CIRIA Guide 2', [inp('reaction', r3(Vmax), 'kN', 'computed'), inp('effective support length', Math.round(effSupLen), 'mm', 'computed — lesser of the 225 mm standard column and 0.2·l0')])
    ], bearStress > bearCap ? 'bearing stress ' + r3(bearStress) + ' N/mm² exceeds 0.4·fcu = ' + r3(bearCap) + ' N/mm² — widen the beam or the bearing' : null);
    pushCheck('deep-min-steel', 'Minimum steel', 'As,min = ' + r1(minSteel) + ' mm²', 'provided ' + r1(mid.AsProv) + ' mm²', mid.AsProv > 0 ? minSteel / mid.AsProv : 99, mid.AsProv >= minSteel, 'BS 8110 Table 3.25', mid.steps,
      mid.AsProv < minSteel ? 'provided steel ' + r1(mid.AsProv) + ' mm² is below the Table 3.25 minimum ' + r1(minSteel) + ' mm²' : null);
    var worstRatio = Math.max.apply(null, checks.map(function (c) { return c.ratio; }));
    var pass = checks.every(function (c) { return c.result === 'pass'; });
    return {
      mid: mid, left: left, right: right, links: links, deflection: null, checks: checks,
      pass: pass, failReasons: checks.filter(function (c) { return c.result === 'fail'; }).map(function (c) { return c.problem || c.label; }),
      worstRatio: r3(worstRatio),
      deepBeam: { singleSpan: singleSpan, limit: limit, ratio: r3(l / h), ha: r3(ha), Z: r3(Z), Mu: r3(Mu), Mgov: r3(Mgov), vu: r3(vu), vc: vc, effSupLenMm: Math.round(effSupLen), method: 'CIRIA Guide 2 deep beam (BS 8110)', webSteelNote: 'Nominal horizontal web reinforcement per CIRIA Guide 2 / BS 8110 cl. 3.12.5.3 and cl. 3.12.11.2.9 (rectangular mesh in each face) is NOT scheduled — add at detailing.' }
    };
  }

  function designBeamLine(lineSpans, settings, overridesByBeamId, injectedAnalysis) {
    var b = settings.beamWidthMm;
    var h = settings.beamDepthMm;
    var linkDia = settings.linkDiaMm || 8;
    var fy = settings.fy, fcu = settings.fcu;
    var spans = lineSpans.map(function (s) {
      return { L: s.L, g: s.g, q: s.q, points: (s.points || []).map(function (p) { return { a: p.a, dead: p.dead, imp: p.imp }; }) };
    });
    var deepBeam = spans.some(function (s) { return isDeepSpan(s.L * 1000, h, spans.length === 1); });
    var coeff = coefficientsApply(spans);
    var method, analysis;
    if (injectedAnalysis) {
      method = 'solver';
      analysis = injectedAnalysis;
    } else if (coeff.applies) {
      method = 'coefficients';
      analysis = { cases: null, governing: coefficientMoments(spans) };
    } else {
      method = 'substitute-frame';
      analysis = solveContinuousBeam(spans);
    }
    var gov = analysis.governing;
    var spansOut = [];
    var allChecks = [];
    var worstRatio = 0;
    spans.forEach(function (s, i) {
      // Per-span override (engineer edit, recorded per member). A depth
      // override changes this span's section design; the line analysis
      // keeps the base section (equal-stiffness assumption — stated).
      var override = (overridesByBeamId && overridesByBeamId[lineSpans[i].beamId]) || null;
      var bSpan = (override && override.widthMm) || b;
      var hSpan = (override && override.depthMm) || h;
      var Lmm = s.L * 1000;
      var midM = Math.max(gov.spanMoments[i].mid, 0);
      var leftM = Math.abs(gov.supportMoments[i]);
      var rightM = Math.abs(gov.supportMoments[i + 1]);
      var Vmax = Math.max(Math.abs(gov.shears[i].left), Math.abs(gov.shears[i].right));
      var Vleft = Math.abs(gov.shears[i].left), Vright = Math.abs(gov.shears[i].right);
      // Phase H3: a deep span (single-span l/h < 2.0, continuous
      // l/h < 2.5, CIRIA Guide 2) is designed by the CIRIA method,
      // not by the ordinary flexure/shear/deflection checks — the
      // L/d rules do not apply to a deep member, and ordinary
      // beam-theory flexure does not describe it.
      if (isDeepSpan(Lmm, hSpan, spans.length === 1)) {
        var deepPts = (s.points || []).map(function (p) {
          return { a: p.a, P: 1.4 * (p.dead || 0) + 1.6 * (p.imp || 0) };
        });
        var deep = designDeepBeamSpan({
          Lmm: Lmm, b: bSpan, h: hSpan, fcu: fcu, fy: fy, coverMm: settings.coverMm,
          linkDiaMm: linkDia, singleSpan: spans.length === 1,
          midM: midM, leftM: leftM, rightM: rightM, Vleft: Vleft, Vright: Vright, points: deepPts
        });
        if (override && override.bottomBars) {
          deep.mid.bars = override.bottomBars; deep.mid.AsProv = r1(barsArea(override.bottomBars));
          deep.mid.flexureRatio = r3(deep.mid.AsReq / deep.mid.AsProv);
        }
        if (override && override.topBars) {
          [deep.left, deep.right].forEach(function (sec) {
            if (sec) { sec.bars = override.topBars; sec.AsProv = r1(barsArea(override.topBars)); sec.flexureRatio = r3(sec.AsReq / sec.AsProv); }
          });
        }
        if (override && override.linkSpacingMm) deep.links.spacing = override.linkSpacingMm;
        spansOut.push({
          beamId: lineSpans[i].beamId, L: s.L, x1: lineSpans[i].x1, y1: lineSpans[i].y1, x2: lineSpans[i].x2, y2: lineSpans[i].y2,
          b: bSpan, h: hSpan,
          midMoment: r3(midM), leftMoment: r3(leftM), rightMoment: r3(rightM),
          shearLeft: r3(Vleft), shearRight: r3(Vright),
          mid: deep.mid, left: deep.left, right: deep.right, links: deep.links, deflection: null,
          checks: deep.checks, deepBeam: true, deepBeamDetail: deep.deepBeam,
          pass: deep.pass,
          failReasons: deep.failReasons,
          noBarsFit: !deep.mid.bars,
          worstRatio: deep.worstRatio
        });
        allChecks = allChecks.concat(deep.checks);
        return;
      }
      var mid = designFlexure(midM, bSpan, hSpan, fcu, fy, settings.coverMm, linkDia);
      // Midspan bars override: the engineer-specified bars stand.
      if (override && override.bottomBars) {
        mid.bars = override.bottomBars; mid.AsProv = r1(barsArea(override.bottomBars));
        mid.flexureRatio = r3(mid.AsReq / mid.AsProv);
      }
      var left = leftM > 0.5 ? designFlexure(leftM, bSpan, hSpan, fcu, fy, settings.coverMm, linkDia) : null;
      var right = rightM > 0.5 ? designFlexure(rightM, bSpan, hSpan, fcu, fy, settings.coverMm, linkDia) : null;
      if (override && override.topBars) {
        [left, right].forEach(function (sec) {
          if (sec) { sec.bars = override.topBars; sec.AsProv = r1(barsArea(override.topBars)); sec.flexureRatio = r3(sec.AsReq / sec.AsProv); }
        });
      }
      // Governing tension steel for vc: the larger As at the support
      // (hogging, top) or midspan (sagging, bottom) governs the shear
      // capacity at each end.
      function vcAt(endV, tensionAs) {
        var vcRes = shearVc(tensionAs, bSpan, mid.d, fcu);
        var compBar = endV === 'left' ? (left && left.compBars ? left.compBars.dia : null) : (right && right.compBars ? right.compBars.dia : null);
        var links = designLinks(endV === 'left' ? Vleft : Vright, bSpan, mid.d, vcRes.vc, fy, compBar, linkDia, fcu);
        if (override && override.linkSpacingMm) {
          links.spacing = override.linkSpacingMm;
          var prov = links.Asv / links.spacing;
          links.vCapacity = r3(Math.min(vcRes.vc + STEEL_FACTOR * fy * prov / bSpan, links.vMax));
          links.ratio = r3(links.v / links.vCapacity);
        }
        return { vc: vcRes, links: links };
      }
      var shearL = vcAt('left', Math.max(mid.AsProv, left ? left.AsProv : 0));
      var shearR = vcAt('right', Math.max(mid.AsProv, right ? right.AsProv : 0));
      var links = shearL.links.vCapacity <= shearR.links.vCapacity ? shearL.links : shearR.links;
      // Deflection on the sagging steel of this span.
      var defl = deflectionCheck(Lmm, mid.d, bSpan, midM, mid.AsReq, mid.AsProv, mid.AsCompProv,
        spans.length === 1 ? 'simply-supported' : 'continuous');
      var checks = [];
      function pushCheck(id, label, demand, capacity, ratio, pass, clause, steps, problem) {
        checks.push({ id: id, label: label, demand: demand, capacity: capacity, ratio: r3(ratio), result: pass ? 'pass' : 'fail', clause: clause, steps: steps || [], problem: problem || null });
        if (ratio > worstRatio) worstRatio = ratio;
      }
      pushCheck('flex-mid', 'Midspan flexure', r1(mid.AsReq) + ' mm² required', r1(mid.AsProv) + ' mm² provided', mid.flexureRatio, mid.bars && mid.flexureRatio <= 1, 'BS 8110 3.4.4', mid.steps,
        mid.flexureRatio > 1 ? 'midspan needs ' + r1(mid.AsReq) + ' mm² but ' + (mid.bars ? mid.bars.count + 'Y' + mid.bars.dia + ' provides ' + r1(mid.AsProv) + ' mm²' : 'no bar arrangement fits the width') : null);
      if (left) pushCheck('flex-left', 'Left support flexure (hogging)', r1(left.AsReq) + ' mm² required', r1(left.AsProv) + ' mm² provided', left.flexureRatio, left.bars && left.flexureRatio <= 1, 'BS 8110 3.4.4' + (left.singly ? '' : ' / 3.4.4.4'), left.steps,
        left.flexureRatio > 1 ? 'left support needs ' + r1(left.AsReq) + ' mm² but the chosen bars provide ' + r1(left.AsProv) + ' mm²' : null);
      if (right) pushCheck('flex-right', 'Right support flexure (hogging)', r1(right.AsReq) + ' mm² required', r1(right.AsProv) + ' mm² provided', right.flexureRatio, right.bars && right.flexureRatio <= 1, 'BS 8110 3.4.4' + (right.singly ? '' : ' / 3.4.4.4'), right.steps,
        right.flexureRatio > 1 ? 'right support needs ' + r1(right.AsReq) + ' mm² but the chosen bars provide ' + r1(right.AsProv) + ' mm²' : null);
      if (left && !left.singly) pushCheck('comp-yield-left', 'Left support compression steel yields', 'd\'/x = ' + r3(left.dPrime / ((left.d - left.z) / 0.45)), '≤ 0.37', left.compYields ? 0.37 : 1.5, left.compYields, 'BS 8110 3.4.4.4', left.steps,
        left.compYields ? null : 'compression steel at the left support does not yield — the 3.4.4.4 formula does not hold; deepen the beam');
      if (right && !right.singly) pushCheck('comp-yield-right', 'Right support compression steel yields', 'd\'/x = ' + r3(right.dPrime / ((right.d - right.z) / 0.45)), '≤ 0.37', right.compYields ? 0.37 : 1.5, right.compYields, 'BS 8110 3.4.4.4', right.steps,
        right.compYields ? null : 'compression steel at the right support does not yield — the 3.4.4.4 formula does not hold; deepen the beam');
      pushCheck('shear', 'Shear', 'v = ' + r3(Vmax * 1000 / (bSpan * mid.d)) + ' N/mm²', 'capacity ' + r3(Math.max(shearL.links.vCapacity, shearR.links.vCapacity)) + ' N/mm²', Vmax * 1000 / (bSpan * mid.d) / Math.max(shearL.links.vCapacity, shearR.links.vCapacity), Math.max(shearL.links.ratio, shearR.links.ratio) <= 1, 'BS 8110 3.4.5 / Tables 3.7–3.8',
        shearL.vc.steps.concat(shearL.links.steps),
        Math.max(shearL.links.ratio, shearR.links.ratio) > 1 ? 'shear ' + r1(Vmax) + ' kN exceeds the capacity of ' + links.linkDia + ' mm links at ' + links.spacing + ' mm' : null);
      pushCheck('deflection', 'Deflection (span/effective-depth)', 'L/d = ' + r2(defl.actual), 'allowable ' + r2(defl.allowable), defl.ratio, defl.ratio <= 1, 'BS 8110 3.4.6 / Tables 3.9–3.11', defl.steps,
        defl.ratio > 1 ? 'L/d = ' + r2(defl.actual) + ' exceeds the allowable ' + r2(defl.allowable) + ' — the beam will deflect too much' : null);
      // Phase C fix: when no bar arrangement fits, AsProv is 0 and the
      // ratio must read "no bars fit" (the 99 sentinel, shown as "—"),
      // NEVER the minimum-steel area in mm² (131.6 for a 225×450 beam) —
      // deepening the beam used to make that number RISE (131.6 -> 146.3
      // at 500 mm), which misleads. The fail text below already names the
      // problem correctly; only the ratio was wrong.
      pushCheck('min-steel', 'Minimum steel', 'As,min = ' + r1(mid.minSteel) + ' mm²', 'provided ' + r1(mid.AsProv) + ' mm²', mid.AsProv > 0 ? mid.minSteel / mid.AsProv : 99, mid.AsProv >= mid.minSteel, 'BS 8110 Table 3.25', mid.steps,
        mid.AsProv < mid.minSteel ? 'provided steel ' + r1(mid.AsProv) + ' mm² is below the Table 3.25 minimum ' + r1(mid.minSteel) + ' mm²' : null);
      pushCheck('max-steel', 'Maximum steel', 'provided ' + r1(Math.max(mid.AsProv, mid.AsCompProv)) + ' mm²', 'maximum ' + r1(mid.maxSteel) + ' mm²', mid.maxSteelRatio, mid.maxSteelRatio <= 1, 'BS 8110 3.12.6', mid.steps,
        mid.maxSteelRatio > 1 ? 'steel ' + r1(Math.max(mid.AsProv, mid.AsCompProv)) + ' mm² exceeds the 4% maximum ' + r1(mid.maxSteel) + ' mm²' : null);
      spansOut.push({
        beamId: lineSpans[i].beamId, L: s.L, x1: lineSpans[i].x1, y1: lineSpans[i].y1, x2: lineSpans[i].x2, y2: lineSpans[i].y2,
        b: bSpan, h: hSpan,
        midMoment: r3(midM), leftMoment: r3(leftM), rightMoment: r3(rightM),
        shearLeft: r3(Vleft), shearRight: r3(Vright),
        mid: mid, left: left, right: right, links: links, deflection: defl, checks: checks,
        deepBeam: false, deepBeamDetail: null,
        pass: checks.every(function (c) { return c.result === 'pass'; }),
        failReasons: checks.filter(function (c) { return c.result === 'fail'; }).map(function (c) { return c.problem || c.label; }),
        noBarsFit: !mid.bars,
        worstRatio: r3(Math.max.apply(null, checks.map(function (c) { return c.ratio; })))
      });
      allChecks = allChecks.concat(checks);
    });
    var pass = allChecks.every(function (c) { return c.result === 'pass'; });
    var failReasons = allChecks.filter(function (c) { return c.result === 'fail'; }).map(function (c) { return c.problem || c.label; });
    return {
      b: b, h: h, method: method, methodReasons: method === 'solver' ? [] : coeff.reasons, deepBeam: deepBeam,
      spans: spansOut, checks: allChecks, pass: pass, failReasons: failReasons,
      worstRatio: r3(worstRatio),
      steps: [
        trace(r3(gov.spanMoments[0].mid), 'kNm', 'computed', method === 'coefficients' ? 'Table 3.5 coefficients (cl. 3.4.3): end-span sagging 0.09·F·L' : method === 'solver' ? 'Frame solver (matrix stiffness, Phase H1): governing sagging moment from the pattern-loading cases — all spans / alternate odd / alternate even' : 'Substitute frame (cl. 3.2.1.2): governing sagging moment from the pattern-loading cases', 'BS 8110 ' + (method === 'coefficients' ? '3.4.3' : method === 'solver' ? '— frame solver, stiffness method' : '3.2.1.2'),
          [inp('spans', spans.length, '', 'input'), inp('method', 0, '', method)])
      ]
    };
  }

  /* ---------- substitute-frame column moments (cl. 3.2.1.2) ---------- */
  // lineAnalyses: per beam line { horizontal, spans (with L/g/q/points),
  //   analysis (solveContinuousBeam result), joints: [{x,y,beamIds}] }.
  // Returns a map keyed 'fi:x,y' -> { Mx: {top,bottom}, My: {top,bottom} }
  // in kNm, for the column segment at the TOP of floor fi (i.e. the joint
  // at level fi+1). Mx comes from y-direction lines (beams running in y),
  // My from x-direction lines.
  function columnMoments(lineAnalyses, layouts, storeyHeightsMm, fcu) {
    var moments = {};
    function key(fi, x, y) { return fi + ':' + r2(x) + ',' + r2(y); }
    function add(fi, x, y, axis, where, value) {
      var k = key(fi, x, y);
      if (!moments[k]) moments[k] = { Mx: { top: 0, bottom: 0 }, My: { top: 0, bottom: 0 } };
      moments[k][axis][where] += value;
    }
    function colAt(fi, x, y) {
      if (!layouts[fi]) return null;
      var best = null, bestD = 0.15;
      layouts[fi].columns.forEach(function (c) {
        var d = Math.hypot(c.x - x, c.y - y);
        if (d <= bestD) { best = c; bestD = d; }
      });
      return best;
    }
    function colStiffness(fi, x, y, axis) {
      var c = colAt(fi, x, y);
      if (!c) return 0;
      var size = c.size || [225, 225];
      // My comes from x-direction lines (bending in the x–z plane):
      // depth in the plane = the x-dimension. Mx bends in the y–z plane.
      var dimAlong = axis === 'My' ? size[0] : size[1];
      var dimAcross = axis === 'My' ? size[1] : size[0];
      var I = dimAcross * Math.pow(dimAlong, 3) / 12;
      // The stub's own storey height: the stub at a joint on floor fi
      // is the segment of floor fi (below) or fi+1 (above) — never
      // another floor's height, and never the max over floors.
      var hMm = (Array.isArray(storeyHeightsMm) && isNum(storeyHeightsMm[fi]) && storeyHeightsMm[fi] > 0)
        ? storeyHeightsMm[fi]
        : (isNum(storeyHeightsMm) ? storeyHeightsMm : 3000);
      return 4 * I / (hMm / 1000);
    }
    lineAnalyses.forEach(function (la) {
      var fi = la.floorIndex;
      var axis = la.horizontal ? 'My' : 'Mx';
      var n = la.spans.length;
      // Interior joints: the column takes the UNBALANCED moment — the
      // sum of the adjacent spans' fixed-end moments at the joint (the
      // moment that must be distributed there) — shared between the
      // columns above and below and the two beams by stiffness. The
      // beam's support moment itself is NOT the column moment: for equal
      // spans equally loaded the fixed-end moments cancel (unbalanced =
      // 0) and the columns take nothing, however large the support
      // moment is. Take the pattern case with the largest column moment.
      // Distribution follows the one-joint form (nextra.studio /
      // substitute-frame notes): each beam contributes 0.5 × 4EI/L
      // (its effective stiffness as seen from the joint).
      for (var j = 1; j < n; j++) {
        var joint = la.joints[j];
        var kAbove = colStiffness(fi + 1, joint.x, joint.y, axis);
        var kBelow = colStiffness(fi, joint.x, joint.y, axis);
        if (kAbove + kBelow <= 0) continue;
        var Ibeam = (la.beamWidthMm || 225) * Math.pow(la.beamDepthMm || 450, 3) / 12;
        var kBeamL = 4 * Ibeam / la.spans[j - 1].L;
        var kBeamR = 4 * Ibeam / la.spans[j].L;
        var kTot = kAbove + kBelow + 0.5 * kBeamL + 0.5 * kBeamR;
        var bestAbove = 0, bestBelow = 0;
        // Pattern cases carry their fixed-end moments; a line designed
        // by coefficients has none, so use the all-loaded fixed-end
        // moments (the coefficients method does no pattern loading).
        var femCases = la.analysis.cases || [{ fem: la.spans.map(function (sp) {
          var w = 1.4 * sp.g + 1.6 * sp.q;
          var fl = -w * sp.L * sp.L / 12, fr = w * sp.L * sp.L / 12;
          (sp.points || []).forEach(function (p) {
            var a = p.a, bb = sp.L - a, P = 1.4 * p.dead + 1.6 * p.imp;
            fl += -P * a * bb * bb / (sp.L * sp.L);
            fr += P * a * a * bb / (sp.L * sp.L);
          });
          return { left: r3(fl), right: r3(fr) };
        }) }];
        femCases.forEach(function (cs) {
          if (!cs.fem) return;
          var U = cs.fem[j - 1].right + cs.fem[j].left; // fixed-end moments at the joint
          var mCol = U * (kAbove + kBelow) / kTot;
          var mA = mCol * kAbove / (kAbove + kBelow);
          var mB = mCol * kBelow / (kAbove + kBelow);
          if (Math.abs(mA) > Math.abs(bestAbove)) bestAbove = mA;
          if (Math.abs(mB) > Math.abs(bestBelow)) bestBelow = mB;
        });
        add(fi, joint.x, joint.y, axis, 'top', -bestBelow);
        if (fi + 1 < layouts.length) add(fi + 1, joint.x, joint.y, axis, 'bottom', -bestAbove);
      }
      // Exterior joints: the beam end is pinned in the beam-line analysis,
      // so the column moment comes from the one-joint formula — the
      // fixed-end moment of the end span shared between the columns and
      // the beam (nextra.studio / substitute-frame notes).
      [0, n].forEach(function (jj) {
        var endJoint = la.joints[jj];
        var endSpan = jj === 0 ? la.spans[0] : la.spans[n - 1];
        var L = endSpan.L;
        var w = 1.4 * endSpan.g + 1.6 * endSpan.q;
        var mf = w * L * L / 12;
        (endSpan.points || []).forEach(function (p) {
          var a = p.a, bb = L - a, P = 1.4 * p.dead + 1.6 * p.imp;
          mf += P * a * bb * bb / (L * L);
        });
        var kAbove = colStiffness(fi + 1, endJoint.x, endJoint.y, axis);
        var kBelow = colStiffness(fi, endJoint.x, endJoint.y, axis);
        var Ibeam = (la.beamWidthMm || 225) * Math.pow(la.beamDepthMm || 450, 3) / 12;
        var kBeam = 4 * Ibeam / L;
        var kTot = kAbove + kBelow + 0.5 * kBeam;
        if (kTot <= 0) return;
        add(fi, endJoint.x, endJoint.y, axis, 'top', mf * kBelow / kTot);
        if (fi + 1 < layouts.length) add(fi + 1, endJoint.x, endJoint.y, axis, 'bottom', mf * kAbove / kTot);
      });
    });
    return moments;
  }

  /* ---------- Phase H1: line frame via the matrix-stiffness solver ---------- */
  // solveLineFrame(spans, joints, opts) — one beam line as a 2D plane
  // frame (spec §4.2C): the beam spans plus a column stub above and a
  // column stub below at every joint, solved with js/solver.js under
  // the three pattern-loading cases (all / alternate odd / alternate
  // even — the same patterns as the substitute frame). Returns
  // { cases, governing, colMoments } where governing has the same shape
  // as solveContinuousBeam's governing ({ spanMoments, supportMoments,
  // shears }) so designBeamLine can consume it unchanged, and
  // colMoments is per joint { top, bottom } — the governing (max |M|
  // across cases) internal moment at the joint end of the stub above /
  // below. designColumn takes |M|, so the stub sign is carried as
  // solved and only the magnitude is used downstream.
  //   opts: { floorIndex, floorCount, layouts, storeyHeightM,
  //           storeyHeightAboveM, beamB, beamH, colB, colH, fcu, baseFixity }
  //   storeyHeightM is this floor's height (the below stub); the
  //   above stub uses storeyHeightAboveM — the height of the floor
  //   above — falling back to storeyHeightM at the top floor.
  //   E = (20 + 0.2.fcu) GPa — the BS 8110-2 value, MUST-VERIFY (see
  //   the fact-check file: not re-checked against BS 8110-2 this pass).
  //   It is the SAME E for every member, so it cancels out of the
  //   forces (only the I ratios matter) and affects only the reported
  //   displacements, which no design check uses.
  //   A stub exists only where a column exists: a joint with no column
  //   above (top floor, or a discontinued column) has no top stub, and
  //   a joint with no column below (a new column) has no bottom stub.
  //   The ground-floor bottom stub runs to the footing and is PINNED
  //   there when baseFixity is 'pinned' (spec §4.1 default); every
  //   other stub far end is fixed, as in the substitute frame.
  function solveLineFrame(spans, joints, opts) {
    var SV = solverModule();
    if (!SV) throw new Error('Frame solver selected but js/solver.js did not load — the design cannot run on the solver method. Reload the page or switch back to Table 3.5 coefficients.');
    var n = spans.length;
    if (n === 0) throw new Error('Frame solver: no spans to analyse.');
    var H = opts.storeyHeightM;
    var HAbove = (isNum(opts.storeyHeightAboveM) && opts.storeyHeightAboveM > 0) ? opts.storeyHeightAboveM : H;
    var E = (20 + 0.2 * opts.fcu) * 1e6; // kN/m^2
    var Ibeam = opts.beamB * Math.pow(opts.beamH, 3) / 12 / 1e12; // mm^4 -> m^4
    var Abeam = opts.beamB * opts.beamH / 1e6; // mm^2 -> m^2
    var horiz = opts.horizontal;
    function colAt(fi, x, y) {
      if (!opts.layouts[fi]) return null;
      var best = null, bestD = 0.15;
      opts.layouts[fi].columns.forEach(function (c) {
        var d = Math.hypot(c.x - x, c.y - y);
        if (d <= bestD) { best = c; bestD = d; }
      });
      return best;
    }
    function colI(c) {
      var size = (c && c.size) || [opts.colB, opts.colH];
      // Bending in the line's plane: depth = the dimension along the
      // line (x-dimension for a horizontal line, y-dimension otherwise).
      var along = horiz ? size[0] : size[1];
      var across = horiz ? size[1] : size[0];
      return across * Math.pow(along, 3) / 12 / 1e12;
    }
    function colA(c) {
      var size = (c && c.size) || [opts.colB, opts.colH];
      return size[0] * size[1] / 1e6;
    }
    // Node ids: J0..Jn (beam level), T0..Tn (stub above), B0..Bn (stub below).
    var sPos = [0];
    spans.forEach(function (sp) { sPos.push(sPos[sPos.length - 1] + sp.L); });
    function caseLoads(pattern) {
      return spans.map(function (sp, i) {
        var loaded = pattern === 'all' || (pattern === 'odd' && i % 2 === 0) || (pattern === 'even' && i % 2 === 1);
        var w = loaded ? 1.4 * sp.g + 1.6 * sp.q : 1.0 * sp.g;
        var pts = (sp.points || []).map(function (p) {
          return { a: p.a, P: loaded ? 1.4 * p.dead + 1.6 * p.imp : 1.0 * p.dead };
        });
        return { w: w, points: pts };
      });
    }
    function solveCase(pattern) {
      var cls = caseLoads(pattern);
      var nodes = [], elements = [], supports = {};
      joints.forEach(function (jt, j) {
        nodes.push({ id: 'J' + j, x: sPos[j], y: 0 });
        var cAbove = colAt(opts.floorIndex + 1, jt.x, jt.y);
        var cBelow = colAt(opts.floorIndex, jt.x, jt.y);
        if (cAbove) {
          nodes.push({ id: 'T' + j, x: sPos[j], y: HAbove });
          elements.push({ id: 'colT' + j, node1: 'J' + j, node2: 'T' + j, E: E, A: colA(cAbove), I: colI(cAbove) });
          supports['T' + j] = { ux: true, uy: true, rz: true };
        }
        if (cBelow) {
          nodes.push({ id: 'B' + j, x: sPos[j], y: -H });
          elements.push({ id: 'colB' + j, node1: 'J' + j, node2: 'B' + j, E: E, A: colA(cBelow), I: colI(cBelow) });
          // Ground floor: the stub runs to the footing — pinned there
          // by default (spec §4.1); fixed only by preference.
          supports['B' + j] = (opts.floorIndex === 0 && opts.baseFixity === 'pinned')
            ? { ux: true, uy: true, rz: false }
            : { ux: true, uy: true, rz: true };
        }
      });
      spans.forEach(function (sp, i) {
        elements.push({ id: 'beam' + i, node1: 'J' + i, node2: 'J' + (i + 1), E: E, A: Abeam, I: Ibeam, loads: { udl: cls[i].w, points: cls[i].points } });
      });
      var res = SV.solveFrame({ nodes: nodes, elements: elements, supports: supports, jointLoads: [] });
      var byId = {};
      res.memberForces.forEach(function (mf) { byId[mf.id] = mf; });
      var spanMoments = [], shears = [];
      for (var i = 0; i < n; i++) {
        var mf = byId['beam' + i];
        spanMoments.push({ mid: r3(mf.maxSagging), at: r2(mf.maxSaggingAt) });
        shears.push({ left: r3(Math.abs(mf.shearStart)), right: r3(Math.abs(mf.shearEnd)) });
      }
      // One support moment per joint: the most hogging (minimum) of
      // the beam end moments meeting there — the governing value for
      // the hogging design, as in solveContinuousBeam.
      var supportMoments = [];
      for (var j = 0; j <= n; j++) {
        var vals = [];
        if (j > 0) vals.push(byId['beam' + (j - 1)].momentEnd);
        if (j < n) vals.push(byId['beam' + j].momentStart);
        supportMoments.push(r3(Math.min.apply(null, vals)));
      }
      var colM = [];
      for (var j2 = 0; j2 <= n; j2++) {
        var top = byId['colT' + j2] ? byId['colT' + j2].momentStart : null;
        var bottom = byId['colB' + j2] ? byId['colB' + j2].momentStart : null;
        colM.push({ top: top, bottom: bottom });
      }
      return {
        id: pattern,
        label: pattern === 'all' ? 'all spans loaded (1.4Gk + 1.6Qk)' :
          pattern === 'odd' ? 'alternate spans loaded — odd spans (1.4Gk + 1.6Qk), even spans 1.0Gk' :
          'alternate spans loaded — even spans (1.4Gk + 1.6Qk), odd spans 1.0Gk',
        spanMoments: spanMoments, supportMoments: supportMoments, shears: shears,
        colMoments: colM, equilibrium: res.equilibrium
      };
    }
    var cases = ['all', 'odd', 'even'].map(solveCase);
    var gov = { spanMoments: [], supportMoments: [], shears: [] };
    for (var i = 0; i < n; i++) {
      var mid = -Infinity;
      cases.forEach(function (c) { if (c.spanMoments[i].mid > mid) mid = c.spanMoments[i].mid; });
      gov.spanMoments.push({ mid: r3(mid) });
      var vL = -Infinity, vR = -Infinity;
      cases.forEach(function (c) {
        vL = Math.max(vL, Math.abs(c.shears[i].left));
        vR = Math.max(vR, Math.abs(c.shears[i].right));
      });
      gov.shears.push({ left: r3(vL), right: r3(vR) });
    }
    for (var j = 0; j <= n; j++) {
      var hog = 0;
      cases.forEach(function (c) { if (c.supportMoments[j] < hog) hog = c.supportMoments[j]; });
      gov.supportMoments.push(r3(hog));
    }
    // Governing column moments: max |M| across cases per stub end.
    var govCol = [];
    for (var j3 = 0; j3 <= n; j3++) {
      var bestTop = null, bestBottom = null;
      cases.forEach(function (c) {
        var t = c.colMoments[j3].top, b = c.colMoments[j3].bottom;
        if (t != null && (bestTop == null || Math.abs(t) > Math.abs(bestTop))) bestTop = t;
        if (b != null && (bestBottom == null || Math.abs(b) > Math.abs(bestBottom))) bestBottom = b;
      });
      govCol.push({ top: bestTop == null ? null : r3(bestTop), bottom: bestBottom == null ? null : r3(bestBottom) });
    }
    return { cases: cases, governing: gov, colMoments: govCol };
  }

  // solverColumnMoments(lineAnalyses, layouts) — the solver twin of
  // columnMoments(): the stub moments solved by solveLineFrame ARE the
  // column moments (no unbalanced-moment distribution is needed — the
  // frame already distributed them by stiffness). Same map shape and
  // key convention as columnMoments: key 'fi:x,y' -> { Mx, My } for the
  // column segment on floor fi; a line's bottom stub gives that
  // segment's TOP moment, its top stub gives the segment above's
  // BOTTOM moment. Mx comes from y-direction lines, My from
  // x-direction lines.
  function solverColumnMoments(lineAnalyses, layouts) {
    var moments = {};
    function key(fi, x, y) { return fi + ':' + r2(x) + ',' + r2(y); }
    function add(fi, x, y, axis, where, value) {
      var k = key(fi, x, y);
      if (!moments[k]) moments[k] = { Mx: { top: 0, bottom: 0 }, My: { top: 0, bottom: 0 } };
      moments[k][axis][where] += value;
    }
    lineAnalyses.forEach(function (la) {
      if (!la.frame) return;
      var fi = la.floorIndex;
      var axis = la.horizontal ? 'My' : 'Mx';
      la.frame.colMoments.forEach(function (cm, j) {
        var joint = la.joints[j];
        if (cm.bottom != null) add(fi, joint.x, joint.y, axis, 'top', cm.bottom);
        if (cm.top != null && fi + 1 < layouts.length) add(fi + 1, joint.x, joint.y, axis, 'bottom', cm.top);
      });
    });
    return moments;
  }

  /* ---------- column bar layouts ---------- */
  function columnBarPositions(count, bMm, hMm, coverMm, linkDiaMm, diaMm) {
    var off = coverMm + linkDiaMm + diaMm / 2;
    var xs = [off, bMm - off], ys = [off, hMm - off];
    var pts = [];
    if (count === 4) {
      xs.forEach(function (x) { ys.forEach(function (y) { pts.push({ x: x, y: y }); }); });
    } else if (count === 6) {
      xs.forEach(function (x) { ys.forEach(function (y) { pts.push({ x: x, y: y }); }); });
      pts.push({ x: off, y: hMm / 2 }, { x: bMm - off, y: hMm / 2 });
    } else if (count === 8) {
      xs.forEach(function (x) { ys.forEach(function (y) { pts.push({ x: x, y: y }); }); });
      pts.push({ x: off, y: hMm / 2 }, { x: bMm - off, y: hMm / 2 });
      pts.push({ x: bMm / 2, y: off }, { x: bMm / 2, y: hMm - off });
    }
    return pts;
  }
  // Stress-block interaction curve for bending about the axis with depth
  // hMm (bars' depths measured from the compression face). Returns points
  // [{N (kN), M (kNm)}] from pure compression to the tension-controlled
  // end, plus Nuz and the pure-bending capacity.
  function interactionCurve(bMm, hMm, barPos, diaMm, fcu, fy, coverMm, linkDiaMm) {
    var pts = [];
    var As = barPos.length * BAR_AREAS[diaMm];
    var Nuz = 0.45 * fcu * bMm * hMm + 0.87 * fy * As;
    var d = hMm - coverMm - linkDiaMm - diaMm / 2;
    var xs = [];
    for (var i = 0; i <= 60; i++) xs.push(0.05 * d + (4 * d - 0.05 * d) * i / 60);
    xs.forEach(function (x) {
      var a = Math.min(0.9 * x, hMm);
      var C = 0.45 * fcu * bMm * a;
      var N = C, M = C * (hMm / 2 - a / 2);
      barPos.forEach(function (p) {
        var depth = p.y;
        var eps = 0.0035 * (x - depth) / x; // compression positive
        var fs = clamp(eps * ES, -0.87 * fy, 0.87 * fy);
        var F = fs * BAR_AREAS[diaMm];
        N += F;
        M += F * (hMm / 2 - depth);
      });
      pts.push({ N: r3(N / 1000), M: r3(Math.max(0, M / 1e6)) });
    });
    // Pure compression point (strain 0.0035, all steel at 0.87·fy).
    pts.unshift({ N: r3(Nuz / 1000), M: 0 });
    // The curve must be monotonic in N for the capacity interpolation:
    // sort by N descending and keep the upper envelope (max M for each N
    // — a given N can arise from two neutral-axis depths, and only the
    // larger moment is on the envelope).
    pts.sort(function (a, b) { return b.N - a.N; });
    var env = [];
    pts.forEach(function (p) {
      var last = env[env.length - 1];
      if (last && Math.abs(p.N - last.N) < 0.5) {
        if (p.M > last.M) last.M = p.M;
      } else env.push({ N: p.N, M: p.M });
    });
    return { points: env, Nuz: r3(Nuz / 1000), As: r1(As) };
  }
  // Moment capacity at axial load N (kN) from the interaction curve.
  function momentCapacity(curve, NkN) {
    var pts = curve.points;
    if (NkN >= pts[0].N) return 0;
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i], p1 = pts[i + 1];
      if (NkN <= p0.N && NkN >= p1.N) {
        if (p1.N === p0.N) return p1.M;
        var t = (p0.N - NkN) / (p0.N - p1.N);
        return p0.M + t * (p1.M - p0.M);
      }
    }
    return pts[pts.length - 1].M;
  }

  /* ---------- column design (§5.2) ---------- */
  function designColumn(seg, moments, settings, override) {
    // seg: { floorIndex, colId, x, y, N_kN (ultimate, reduced), N_unred_kN,
    //   storeyHeightMm, beamDepthMm, bMm, hMm }
    var fy = settings.fy, fcu = settings.fcu;
    var b = (override && override.sizeMm && override.sizeMm[0]) || seg.bMm;
    var h = (override && override.sizeMm && override.sizeMm[1]) || seg.hMm;
    var linkDia = settings.linkDiaMm || 8;
    var cover = settings.coverMm;
    var lo = seg.storeyHeightMm - seg.beamDepthMm;
    var N = seg.N_kN;
    var endConds = seg.endConds; // {x: [bottom, top], y: [bottom, top]} 1/2/3
    var braced = settings.braced;
    var betaTable = braced ? { '1,1': 0.75, '1,2': 0.80, '1,3': 0.90, '2,2': 0.85, '2,3': 0.95, '3,3': 1.00 } :
      { '1,1': 1.20, '1,2': 1.30, '1,3': 1.60, '2,2': 1.50, '2,3': 1.80, '3,3': 2.20 };
    var steps = [];
    var checks = [];
    var worstRatio = 0;
    function pushCheck(id, label, demand, capacity, ratio, pass, clause, problem) {
      checks.push({ id: id, label: label, demand: demand, capacity: capacity, ratio: r3(ratio), result: pass ? 'pass' : 'fail', clause: clause, steps: steps.slice(), problem: problem || null });
      // Classification is a label, not a capacity — its ratio must not
      // rank the member as worse than a failing capacity check.
      if (ratio > worstRatio && id.indexOf('class-') !== 0) worstRatio = ratio;
    }
    // Per-axis design moment.
    var axes = ['x', 'y'];
    var designM = {};
    var perAxis = {};
    axes.forEach(function (ax) {
      // Mx bends the column in the y–z plane (depth = the y-dimension);
      // My bends it in the x–z plane (depth = the x-dimension).
      var dim = ax === 'x' ? h : b; // dimension in the plane of bending for this axis
      var otherDim = ax === 'x' ? b : h;
      var M1 = Math.min(Math.abs(moments[ax].bottom), Math.abs(moments[ax].top));
      var M2 = Math.max(Math.abs(moments[ax].bottom), Math.abs(moments[ax].top));
      var ec = endConds[ax];
      var betaKey = ec[0] + ',' + ec[1];
      var beta = betaTable[betaKey] || 1.0;
      var le = beta * lo / 1000; // m
      var leMm = le * 1000;
      var slend = leMm / dim;
      var limit = braced ? 15 : 10;
      var slender = slend >= limit;
      var emin = Math.min(0.05 * dim, 20);
      var Mmin = emin * N / 1000;
      var Mi = Math.max(0.4 * M1 + 0.6 * M2, 0.4 * M2);
      // Madd needs K, and K needs the steel area — so the additional
      // moment is computed inside momentsFor(Asc) once a candidate
      // arrangement is known. Here only the steel-independent quantities
      // are fixed.
      var betaA = (1 / 2000) * Math.pow(leMm / dim, 2);
      steps.push(trace(r2(leMm), 'mm', 'computed', 'effective length le = β·lo, β = ' + beta + ' (ends ' + ec[0] + '/' + ec[1] + ', ' + (braced ? 'braced' : 'unbraced') + ')', 'BS 8110 Table ' + (braced ? '3.19' : '3.20'),
        [inp('lo', r1(lo), 'mm', 'computed'), inp('β', beta, '', 'standard')]));
      perAxis[ax] = { dim: dim, otherDim: otherDim, leMm: leMm, slenderness: r2(slend), slender: slender, limit: limit,
        beta: beta, endConds: ec, emin: r2(emin), M1: r2(M1), M2: r2(M2), Mi: r2(Mi), betaA: r3(betaA),
        Madd: 0, K: 0, Mdesign: 0, Mmin: r2(Mmin) };
      pushCheck('class-' + ax, 'Classification (' + ax + '-axis)', 'le/' + dim + ' = ' + r2(slend), (slender ? 'slender — additional moment applies' : 'short (limit ' + limit + ')'), slend / limit, true, 'BS 8110 3.8.1', null);
    });
    // Design moments for a given steel area: K = (Nuz − N)/(Nuz − Nbal)
    // with Nuz from that steel (BS 8110 3.8.3), then the braced design
    // moment per axis, the le/h > 20 biaxial rule, and the biaxial
    // equivalent moment (3.8.4.5).
    function momentsFor(Asc) {
      var Nuz = 0.45 * fcu * b * h + 0.87 * fy * Asc;
      var app = { x: 0, y: 0 }; // applied design moments (emin floor not yet applied)
      var madd = { x: 0, y: 0 };
      var kByAxis = {};
      // K is per axis: Nbal = 0.25·fcu·b·d uses the effective depth in
      // that axis's plane of bending (BS 8110 3.8.3).
      axes.forEach(function (ax) {
        var pa = perAxis[ax];
        var dAx = pa.dim - cover - linkDia - 8;
        var Nbal = 0.25 * fcu * pa.otherDim * dAx;
        var K = clamp((Nuz - N * 1000) / (Nuz - Nbal), 0, 1);
        kByAxis[ax] = K;
        // The additional moment is computed on EVERY slender axis (the
        // letter of 3.8.3: Madd = N·au depends on slenderness and load,
        // not on the applied moment) — so a slender square column gets
        // Madd on both axes, and the biaxial combination (3.8.4.5) then
        // applies to the two design moments. This is the conservative,
        // code-literal reading; it is recorded as an interpretation
        // decision in analysis-factcheck.md.
        var Madd = 0;
        if (pa.slender) Madd = N * (pa.betaA * K * pa.dim) / 1000; // N (kN) × au (mm) / 1000 = kNm
        madd[ax] = Madd;
        app[ax] = Math.max(pa.M2, pa.Mi + Madd, pa.M1 + Madd / 2);
      });
      var K = Math.max(kByAxis.x, kByAxis.y);
      // Biaxial combination (3.8.4.5) applies to the APPLIED moments. The
      // minimum moment emin·N is a floor on each axis's design moment,
      // not a second applied moment to combine — combining it would
      // double-count the notional eccentricity on a column bent about one
      // axis only.
      var biaxialNote2 = null;
      if (perAxis.x.slenderness > 20 && app.y < 0.01) biaxialNote2 = 'le/h > 20 on the x-axis, so the column is designed as biaxially bent with zero initial moment on the y-axis (BS 8110 3.8.3).';
      if (perAxis.y.slenderness > 20 && app.x < 0.01) biaxialNote2 = 'le/b > 20 on the y-axis, so the column is designed as biaxially bent with zero initial moment on the x-axis (BS 8110 3.8.3).';
      var biaxial2 = null;
      var govAxis2, Mdesign2;
      if (app.x > 0.01 && app.y > 0.01) {
        var betaB = clamp(1 - N * 1000 / (6 * b * h * fcu), 0, 1);
        var governing, Mprime;
        if (app.x / h >= app.y / b) { governing = 'x'; Mprime = app.x + betaB * (h / b) * app.y; }
        else { governing = 'y'; Mprime = app.y + betaB * (b / h) * app.x; }
        biaxial2 = { beta: r3(betaB), governing: governing, Mprime: r2(Mprime), Mx: r2(Math.max(app.x, perAxis.x.Mmin)), My: r2(Math.max(app.y, perAxis.y.Mmin)) };
        govAxis2 = governing;
        Mdesign2 = Math.max(Mprime, governing === 'x' ? perAxis.x.Mmin : perAxis.y.Mmin);
      } else {
        govAxis2 = app.x >= app.y ? 'x' : 'y';
        Mdesign2 = Math.max(app[govAxis2], perAxis[govAxis2].Mmin);
      }
      var dm = { x: Math.max(app.x, perAxis.x.Mmin), y: Math.max(app.y, perAxis.y.Mmin) };
      if (biaxial2) dm[govAxis2] = Mdesign2;
      return { Mx: dm.x, My: dm.y, Madd: madd, K: K, KbyAxis: kByAxis, biaxial: biaxial2, biaxialNote: biaxialNote2,
        govAxis: govAxis2, Mdesign: Mdesign2 };
    }
    var designM = { x: 0, y: 0 };
    var biaxialNote = null;
    var biaxial = null;
    var govAxis = 'x';
    var MdesGov = 0;
    // Slenderness limit (3.8.1.3).
    var loLimit = Math.min(60 * b, 100 * b * b / h);
    pushCheck('slend-limit', 'Slenderness limit', 'lo = ' + r1(lo) + ' mm', 'limit ' + r1(loLimit) + ' mm', lo / loLimit, lo <= loLimit, 'BS 8110 3.8.1.3',
      lo > loLimit ? 'clear height ' + r1(lo) + ' mm exceeds the slenderness limit ' + r1(loLimit) + ' mm — the column is too slender for this method' : null);
    // Bar arrangements, smallest area first.
    var arrangements = [];
    [4, 6, 8].forEach(function (n) {
      [12, 16, 20, 25].forEach(function (dia) {
        arrangements.push({ count: n, dia: dia, area: r1(n * BAR_AREAS[dia]) });
      });
    });
    arrangements.sort(function (a, b) { return a.area - b.area; });
    var minAsc = 0.004 * b * h, maxAsc = 0.06 * b * h;
    var chosen = null;
    var chosenMm = null;
    // Interaction curve for one candidate arrangement under the design
    // moments of that arrangement's steel area.
    function curveFor(cand, mm) {
      var pos = columnBarPositions(cand.count, b, h, cover, linkDia, cand.dia);
      // Bending about the x-axis: bar depths measured down the y-face
      // (depth = h). About the y-axis: depths measured along x (depth = b).
      var posGov = mm.govAxis === 'x' ? pos : pos.map(function (p) { return { x: p.y, y: p.x }; });
      var gDim = mm.govAxis === 'x' ? h : b;
      var gOther = mm.govAxis === 'x' ? b : h;
      var curve = interactionCurve(gOther, gDim, posGov, cand.dia, fcu, fy, cover, linkDia);
      return { curve: curve, mCap: momentCapacity(curve, N), axialCap: (0.4 * fcu * b * h + 0.8 * fy * cand.area) / 1000 };
    }
    if (override && override.bars) {
      chosen = { count: override.bars.count, dia: override.bars.dia, area: r1(override.bars.count * BAR_AREAS[override.bars.dia]) };
      chosenMm = momentsFor(chosen.area);
      var cf0 = curveFor(chosen, chosenMm);
      chosen.curve = cf0.curve; chosen.mCap = r2(cf0.mCap); chosen.axialCap = r2(cf0.axialCap);
    } else {
      for (var ai = 0; ai < arrangements.length; ai++) {
        var cand = arrangements[ai];
        if (cand.area < minAsc || cand.area > maxAsc) continue;
        var mm = momentsFor(cand.area);
        var cf = curveFor(cand, mm);
        if (N <= cf.axialCap && cf.mCap >= mm.Mdesign) { chosen = cand; chosenMm = mm; chosen.curve = cf.curve; chosen.mCap = r2(cf.mCap); chosen.axialCap = r2(cf.axialCap); break; }
      }
    }
    if (!chosen) {
      // Nothing fits: report the largest arrangement tried, so the FAIL
      // names the numbers.
      var biggest = arrangements[arrangements.length - 1];
      chosenMm = momentsFor(biggest.area);
      var cfB = curveFor(biggest, chosenMm);
      chosen = biggest;
      chosen.curve = cfB.curve;
      chosen.mCap = r2(cfB.mCap);
      chosen.axialCap = r2(cfB.axialCap);
      chosen.noneFits = true;
    }
    // Finalize the design moments with the chosen steel (K, Madd and the
    // biaxial moment all depend on the steel area).
    var Asc = chosen.area;
    var Kfin = chosenMm.K;
    govAxis = chosenMm.govAxis;
    MdesGov = chosenMm.Mdesign;
    biaxial = chosenMm.biaxial;
    biaxialNote = chosenMm.biaxialNote;
    designM = { x: r2(chosenMm.Mx), y: r2(chosenMm.My) };
    axes.forEach(function (ax) {
      perAxis[ax].Madd = r2(chosenMm.Madd[ax]);
      perAxis[ax].K = r3(chosenMm.KbyAxis[ax]);
      perAxis[ax].Mdesign = r2(ax === 'x' ? chosenMm.Mx : chosenMm.My);
      steps.push(trace(r2(perAxis[ax].Mdesign), 'kNm', 'computed', 'design moment (' + ax + '-axis) = max(M2, Mi + Madd, M1 + Madd/2, emin·N) = max(' + perAxis[ax].M2 + ', ' + r2(perAxis[ax].Mi + chosenMm.Madd[ax]) + ', ' + r2(perAxis[ax].M1 + chosenMm.Madd[ax] / 2) + ', ' + perAxis[ax].Mmin + ')', 'BS 8110 3.8.3',
        [inp('M1', perAxis[ax].M1, 'kNm', 'computed'), inp('M2', perAxis[ax].M2, 'kNm', 'computed'), inp('Madd', r2(chosenMm.Madd[ax]), 'kNm', 'computed'), inp('emin·N', perAxis[ax].Mmin, 'kNm', 'computed')]));
    });
    if (biaxial) {
      steps.push(trace(r2(biaxial.Mprime), 'kNm', 'computed', 'biaxial equivalent moment M\' = M' + biaxial.governing + ' + β·(' + (biaxial.governing === 'x' ? 'h/b' : 'b/h') + ')·M' + (biaxial.governing === 'x' ? 'y' : 'x') + ', β = 1 − N/(6·b·h·fcu) = ' + biaxial.beta, 'BS 8110 3.8.4.5 (β formula — must-verify, see notes)',
        [inp('Mx', biaxial.Mx, 'kNm', 'computed'), inp('My', biaxial.My, 'kNm', 'computed'), inp('N', r1(N), 'kN', 'computed')]));
    }
    var MaddRe = { x: r2(chosenMm.Madd.x), y: r2(chosenMm.Madd.y) };
    var interactionRatio = chosen.mCap > 0 ? r3(MdesGov / chosen.mCap) : 99;
    var axialRatio = r3(N / chosen.axialCap);
    var linkSpacing = Math.min(Math.floor(12 * chosen.dia / 25) * 25, Math.floor(Math.min(b, h) / 25) * 25);
    if (override && override.linkSpacingMm) linkSpacing = override.linkSpacingMm;
    var linkDiaCol = Math.max(6, Math.ceil(chosen.dia / 4));
    if (linkDiaCol < 8) linkDiaCol = 8;
    pushCheck('axial', 'Axial capacity', 'N = ' + r1(N) + ' kN', 'capacity ' + r2(chosen.axialCap) + ' kN (0.4·fcu·Ac + 0.8·fy·Asc)', axialRatio, axialRatio <= 1, 'BS 8110 3.8.4',
      axialRatio > 1 ? 'axial load ' + r1(N) + ' kN exceeds the capacity ' + r2(chosen.axialCap) + ' kN of a ' + b + '×' + h + ' column with ' + chosen.count + 'Y' + chosen.dia : null);
    pushCheck('interaction', 'Axial + moment (' + govAxis + '-axis' + (biaxial ? ', biaxial M\'' : '') + ')', 'M = ' + r2(MdesGov) + ' kNm at N = ' + r1(N) + ' kN', 'capacity ' + r2(chosen.mCap) + ' kNm (' + chosen.count + 'Y' + chosen.dia + ')', interactionRatio, interactionRatio <= 1 && !chosen.noneFits, 'BS 8110 3.8.4 / 3.8.4.5',
      chosen.noneFits ? 'no bar arrangement up to 8Y25 carries N = ' + r1(N) + ' kN with M = ' + r2(MdesGov) + ' kNm in a ' + b + '×' + h + ' section' : (interactionRatio > 1 ? 'moment ' + r2(MdesGov) + ' kNm exceeds the capacity ' + r2(chosen.mCap) + ' kNm of ' + chosen.count + 'Y' + chosen.dia + ' at N = ' + r1(N) + ' kN' : null));
    pushCheck('min-steel', 'Minimum steel', 'As,min = ' + r1(minAsc) + ' mm² (0.4% Ac)', 'provided ' + r1(Asc) + ' mm²', minAsc / Math.max(Asc, 1), Asc >= minAsc, 'BS 8110 Table 3.25 / 3.12.5',
      Asc < minAsc ? 'provided steel ' + r1(Asc) + ' mm² is below the 0.4% minimum ' + r1(minAsc) + ' mm²' : null);
    pushCheck('max-steel', 'Maximum steel', 'provided ' + r1(Asc) + ' mm²', 'maximum ' + r1(maxAsc) + ' mm² (6% Ac)', Asc / maxAsc, Asc <= maxAsc, 'BS 8110 3.12.6',
      Asc > maxAsc ? 'steel ' + r1(Asc) + ' mm² exceeds the 6% maximum ' + r1(maxAsc) + ' mm²' : null);
    pushCheck('links', 'Links', 'R' + linkDiaCol + ' @ ' + linkSpacing + ' mm', 'spacing ≤ 12 × ' + chosen.dia + ' mm and ≤ ' + Math.min(b, h) + ' mm', linkSpacing / Math.min(12 * chosen.dia, Math.min(b, h)), linkSpacing <= Math.min(12 * chosen.dia, Math.min(b, h)), 'BS 8110 3.12.7', null);
    var pass = checks.every(function (c) { return c.result === 'pass'; });
    var failReasons = checks.filter(function (c) { return c.result === 'fail'; }).map(function (c) { return c.problem || c.label; });
    return {
      b: b, h: h, N: r1(N), N_unred: r1(seg.N_unred_kN || N), lo: r1(lo),
      perAxis: perAxis, designM: { x: r2(designM.x), y: r2(designM.y) },
      biaxial: biaxial, biaxialNote: biaxialNote, govAxis: govAxis, Mdesign: r2(MdesGov),
      bars: { count: chosen.count, dia: chosen.dia, area: r1(chosen.area) },
      mCap: chosen.mCap, axialCap: chosen.axialCap, interactionRatio: interactionRatio, axialRatio: axialRatio,
      linkDia: linkDiaCol, linkSpacing: linkSpacing, Kfinal: r3(Kfin), MaddRe: MaddRe,
      curve: chosen.curve, checks: checks, pass: pass, failReasons: failReasons,
      worstRatio: r3(worstRatio), steps: steps, noneFits: !!chosen.noneFits,
      mustVerify: (braced ? [] : ['table320']).concat(biaxial ? ['table322'] : []).concat(['betaA'])
    };
  }

  /* ---------- spans from the takedown ---------- */
  // Builds the solver spans for one beam line from the Phase A beam rows.
  // g = characteristic dead per metre (slab + wall + roof dead + self-weight
  // + stair dead points); q = characteristic imposed per metre (slab + roof
  // imposed). Point loads carry their dead / imposed split. The row's `at`
  // is measured from the beam's own start end; the solver wants it from the
  // span's left end as ordered along the line, so it is flipped when the
  // beam's start is the right end.
  function spansFromBeamRows(chain, beamRowsById, horiz) {
    var sorted = chain.slice().sort(function (a, b) {
      return horiz ? (Math.min(a.x1, a.x2) - Math.min(b.x1, b.x2)) : (Math.min(a.y1, a.y2) - Math.min(b.y1, b.y2));
    });
    return sorted.map(function (b) {
      var row = beamRowsById[b.id];
      var L = AN.beamLength(b);
      var startIsLeft = horiz ? (b.x1 <= b.x2) : (b.y1 <= b.y2);
      var g = 0, q = 0, points = [];
      if (row) {
        var deadTotal = (row.slabDead.value || 0) + (row.wallDead.value || 0) + (row.roofDead.value || 0) + (row.selfWeight.value || 0);
        var impTotal = (row.slabImp.value || 0) + (row.roofImp ? (row.roofImp.value || 0) : 0);
        g = deadTotal / L;
        q = impTotal / L;
        (row.stairPointLoads || []).forEach(function (pt) {
          var a = pt.at;
          if (!startIsLeft) a = L - a;
          points.push({ a: r3(a), dead: r3(pt.dead.value || 0), imp: r3((pt.imp.value || 0) + (pt.impRoof ? (pt.impRoof.value || 0) : 0)), source: pt.source, kind: pt.kind || 'stair' });
        });
      }
      return { beamId: b.id, L: r3(L), g: r3(g), q: r3(q), points: points, x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2 };
    });
  }
  function lineJoints(chain, horiz) {
    var sorted = chain.slice().sort(function (a, b) {
      return horiz ? (Math.min(a.x1, a.x2) - Math.min(b.x1, b.x2)) : (Math.min(a.y1, a.y2) - Math.min(b.y1, b.y2));
    });
    var joints = [];
    sorted.forEach(function (b, i) {
      if (i === 0) {
        var sIsLeft = horiz ? (b.x1 <= b.x2) : (b.y1 <= b.y2);
        joints.push({ x: sIsLeft ? b.x1 : b.x2, y: sIsLeft ? b.y1 : b.y2 });
      }
      var eIsLeft = horiz ? (b.x1 <= b.x2) : (b.y1 <= b.y2);
      joints.push({ x: eIsLeft ? b.x2 : b.x1, y: eIsLeft ? b.y2 : b.y1 });
    });
    return joints;
  }

  /* ---------- transfer beams (§4.3 pattern) ---------- */
  function distPointToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
    t = clamp(t, 0, 1);
    var cx = x1 + t * dx, cy = y1 + t * dy;
    return { d: Math.hypot(px - cx, py - cy), t: t, cx: cx, cy: cy };
  }
  // For each unresolved transfer (a new column with no beam below), find
  // the best pair of columns on the floor below to span between. The
  // transfer beam sits at the top of that storey (the floor below's beam
  // level), carries the column's point load, and — once it passes — its
  // load flows to the footings through the two end columns.
  // overrides: { TBid: { depthMm, widthMm, linkSpacingMm, ... } } — the
  // transfer beam's own Fix-it overrides, applied and re-verified on the
  // next computeDesign run.
  function designTransferBeams(loads, layouts, designSettings, prefs, overrides) {
    var out = [];
    // The per-floor unresolved-transfer records carry the point (x, y);
    // the top-level list does not — so iterate the per-floor records.
    var unresolved = [];
    (loads.perFloor || []).forEach(function (fl) {
      (fl.unresolvedTransfers || []).forEach(function (t) {
        unresolved.push({ floorIndex: fl.floorIndex, source: t.source, x: t.x, y: t.y,
          dead: t.dead, imp: t.imp, impReducible: t.impReducible, impNonReducible: t.impNonReducible, impRoof: t.impRoof });
      });
    });
    var beamSize = (prefs && Array.isArray(prefs.beamSize)) ? prefs.beamSize : AN.STANDARDS.beamSizeMm;
    var unitWeight = (loads.settings && loads.settings.unitWeight) || 24;
    var fcu = loads.settings.fcu, fy = loads.settings.fy;
    var cover = AN.coverFor(loads.settings.exposure, fcu);
    var coverMm = cover.permitted ? cover.coverMm : 25;
    unresolved.forEach(function (t, ti) {
      var fi = t.floorIndex; // the floor BELOW the source column
      var cols = (layouts[fi] && layouts[fi].columns) || [];
      var srcMatch = /Column (C\d+)/.exec(t.source || '');
      var srcId = srcMatch ? srcMatch[1] : null;
      var srcRow = null;
      if (srcId && loads.perFloor[fi + 1]) {
        loads.perFloor[fi + 1].columns.forEach(function (r) { if (r.id === srcId) srcRow = r; });
      }
      var red = srcRow ? (srcRow.reductionPct.value || 0) / 100 : 0;
      var dead = (t.dead && t.dead.value) || 0;
      var impRed = (t.impReducible && t.impReducible.value) || 0;
      var impNonRed = (t.impNonReducible && t.impNonReducible.value) || 0;
      var impRoof = (t.impRoof && t.impRoof.value) || 0;
      var qkReduced = impRed * (1 - red);
      // Best pair: two ground columns on the SAME grid line (the beam
      // runs axis-aligned, like every other beam in the model) whose
      // segment passes under the column — within 0.15 m, the same
      // tolerance the placement engine uses for a column on a beam
      // (BEAM_SUPPORT_TOL). A column 0.6 m off the beam line does not
      // bear on the beam at all, however long the segment: a diagonal
      // across the plan, or a beam 0.6 m away, is not a transfer beam.
      // The point must fall between the two columns (not at an end).
      // Shortest span wins; the offset breaks ties.
      var best = null;
      var nearest = Infinity;
      for (var i = 0; i < cols.length; i++) {
        for (var j = i + 1; j < cols.length; j++) {
          var aligned = Math.abs(cols[i].x - cols[j].x) < 0.01 || Math.abs(cols[i].y - cols[j].y) < 0.01;
          if (!aligned) continue;
          var r = distPointToSegment(t.x, t.y, cols[i].x, cols[i].y, cols[j].x, cols[j].y);
          if (r.d < nearest) nearest = r.d;
          if (r.d > 0.15) continue;
          if (r.t < 0.05 || r.t > 0.95) continue;
          var L = Math.hypot(cols[j].x - cols[i].x, cols[j].y - cols[i].y);
          if (L < 1.0) continue;
          var score = L + 3 * r.d;
          if (!best || score < best.score) best = { a: cols[i], b: cols[j], d: r.d, t: r.t, L: L, score: score };
        }
      }
      var base = {
        id: 'TB' + (ti + 1), floorIndex: fi, source: t.source, sourceColId: srcId,
        x: t.x, y: t.y, dead: r3(dead), impReducible: r3(impRed), impNonReducible: r3(impNonRed),
        impRoof: r3(impRoof), qkReduced: r3(qkReduced), reductionPct: r3(red * 100)
      };
      if (!best) {
        base.status = 'no-geometry';
        base.nearestLine = isFinite(nearest) ? r3(nearest) : null;
        base.reason = 'No pair of ground columns on one grid line passes under the column — the nearest ground-column line is ' + (isFinite(nearest) ? r3(nearest) + ' m' : 'out of reach') + ' away, and a column does not bear on a beam 0.15 m or more off its line. The fix is a column below (a new ground column on its own footing, Phase D), not a transfer beam.';
        out.push(base);
        return;
      }
      var selfPerM = (beamSize[0] / 1000) * (beamSize[1] / 1000) * unitWeight;
      var aAlong = r3(best.t * best.L);
      var spans = [{
        beamId: base.id, L: r3(best.L), g: r3(selfPerM), q: 0,
        points: [{ a: aAlong, dead: r3(dead), imp: r3(impRed + impNonRed + impRoof), source: t.source, kind: 'transfer' }],
        x1: best.a.x, y1: best.a.y, x2: best.b.x, y2: best.b.y
      }];
      var beamSettings = {
        fcu: fcu, fy: fy, coverMm: coverMm, beamWidthMm: beamSize[0], beamDepthMm: beamSize[1],
        linkDiaMm: designSettings.linkDiaMm || 8, maxBeamDepthMm: designSettings.maxBeamDepthMm
      };
      var ovMap = {};
      if (overrides && overrides[base.id]) ovMap[base.id] = overrides[base.id];
      var design = designBeamLine(spans, beamSettings, ovMap);
      base.aId = best.a.id; base.bId = best.b.id;
      base.ax = best.a.x; base.ay = best.a.y; base.bx = best.b.x; base.by = best.b.y;
      base.L = r3(best.L); base.aAlong = aAlong; base.offset = r3(best.d);
      base.design = design;
      base.status = design.pass ? 'pass' : 'fail';
      base.reason = design.pass ? 'Transfer beam passes — its load now flows to the footings through ' + best.a.id + ' and ' + best.b.id + '.' :
        'Transfer beam FAILS: ' + design.failReasons.join('; ');
      base.endColumns = [best.a.id, best.b.id];
      out.push(base);
    });
    // De-duplicate: two transfer points on the same pair share one beam.
    // (Kept as separate records for traceability; the design re-run in
    // computeDesign merges their point loads when both land on one pair.)
    return out;
  }

  /* ---------- resolve transfer loads into the footing totals ---------- */
  // A transfer beam that passes carries its point load to its two end
  // columns, half each. The footing totals are recomputed from the updated
  // ground-floor column rows so the Loads page headline can show how many
  // transfer loads remain unresolved. Unresolved loads stay excluded.
  function resolveTransferLoads(loads, transferBeams) {
    var resolved = transferBeams.filter(function (tb) { return tb.status === 'pass'; });
    var unresolvedCount = transferBeams.filter(function (tb) { return tb.status !== 'pass'; }).length;
    // Clone the ground-floor column rows' load figures (traced values are
    // replaced by new traced values for the resolved additions).
    var rows = {};
    loads.perFloor.forEach(function (fl) {
      fl.columns.forEach(function (r) { rows[fl.floorIndex + ':' + r.id] = r; });
    });
    var added = { dead: 0, impRed: 0, impNonRed: 0, impRoof: 0, qkReduced: 0 };
    resolved.forEach(function (tb) {
      var half = 0.5;
      [tb.aId, tb.bId].forEach(function (colId) {
        var key = tb.floorIndex + ':' + colId;
        var row = rows[key];
        if (!row) return;
        var dHalf = tb.dead * half, rHalf = tb.impReducible * half, nHalf = tb.impNonReducible * half, fHalf = tb.impRoof * half, qHalf = tb.qkReduced * half;
        // The receiving column now carries one more qualifying floor (the
        // source floor) if the transfer brings qualifying imposed load.
        var qual = (row.qualifyingFloors || []).slice();
        if (rHalf > 0.005 && qual.indexOf(tb.floorIndex + 1) === -1) qual.push(tb.floorIndex + 1);
        qual.sort(function (a, b) { return a - b; });
        var red = AN.reductionFor(qual.length);
        var qkNew = (row.qk.value || 0) + rHalf;
        var qkRedNew = qkNew * (1 - red);
        row.qualifyingFloors = qual;
        row.floorsCarried = qual.length;
        row.qk = trace(r3(qkNew), 'kN', 'computed', 'accumulated qualifying imposed load + half the resolved transfer load from ' + tb.source, 'BS 6399-1 cl. 6.1', []);
        row.qkNonReducible = trace(r3((row.qkNonReducible.value || 0) + nHalf), 'kN', 'computed', 'accumulated non-qualifying imposed load + half the resolved transfer load', 'BS 6399-1 cl. 6.1', []);
        row.qkRoof = trace(r3((row.qkRoof.value || 0) + fHalf), 'kN', 'computed', 'accumulated roof imposed load + half the resolved transfer load', 'BS 6399-1 Table 1', []);
        row.qkReduced = trace(r3(qkRedNew), 'kN', 'computed', 'reduced qualifying imposed load = Qk × (1 − ' + red + ') with ' + qual.length + ' qualifying floor(s) carried', 'BS 6399-1 Table 2', []);
        row.gk = trace(r3((row.gk.value || 0) + dHalf), 'kN', 'computed', 'accumulated dead load + half the resolved transfer load', 'Spec §3.4.3', []);
        row.serviceLoad = trace(r3((row.serviceLoad.value || 0) + dHalf + rHalf + nHalf + fHalf), 'kN', 'computed', 'service load + half the resolved transfer load', 'BS 8110 Table 2.1 (1.0)', []);
        row.ultimateLoad = trace(r3((row.ultimateLoad.value || 0) + 1.4 * dHalf + 1.6 * (rHalf + nHalf + fHalf)), 'kN', 'computed', 'ultimate load + half the resolved transfer load', 'BS 8110 Table 2.1', []);
        var ultRedNew = 1.4 * (row.gk.value || 0) + 1.6 * (qkRedNew + (row.qkNonReducible.value || 0) + (row.qkRoof.value || 0));
        row.ultimateLoadReduced = trace(r3(ultRedNew), 'kN', 'computed', 'ultimate load with Table 2 reduction, recomputed after the resolved transfer load', 'BS 6399-1 Table 2 + BS 8110 Table 2.1', []);
        row.reductionPct = trace(red * 100, '%', 'standard', 'Table 2 reduction for ' + qual.length + ' QUALIFYING floor(s) carried (categories A–D only)', 'BS 6399-1 Table 2', []);
      });
      added.dead += tb.dead; added.impRed += tb.impReducible; added.impNonRed += tb.impNonReducible;
      added.impRoof += tb.impRoof; added.qkReduced += tb.qkReduced;
    });
    // Recompute the footing totals from the ground-floor rows.
    var ft = { dead: 0, imp: 0, impNonRed: 0, impRoof: 0, ultReduced: 0 };
    (loads.perFloor[0] ? loads.perFloor[0].columns : []).forEach(function (r) {
      ft.dead += (r.gk.value || 0);
      ft.imp += (r.qk.value || 0);
      ft.impNonRed += (r.qkNonReducible.value || 0);
      ft.impRoof += (r.qkRoof.value || 0);
      ft.ultReduced += (r.ultimateLoadReduced.value || 0);
    });
    var footing = {
      dead: trace(r3(ft.dead), 'kN', 'computed', 'sum of accumulated dead loads at the ground-floor columns, after resolved transfer loads', 'Spec §3.4.3', []),
      imposed: trace(r3(ft.imp), 'kN', 'computed', 'sum of accumulated QUALIFYING imposed loads at the ground-floor columns, after resolved transfer loads', 'BS 6399-1 Table 2', []),
      imposedNonReducible: trace(r3(ft.impNonRed), 'kN', 'computed', 'sum of accumulated NON-QUALIFYING imposed loads at the ground-floor columns, after resolved transfer loads', 'BS 6399-1 cl. 6.1', []),
      roofImposed: trace(r3(ft.impRoof), 'kN', 'computed', 'sum of accumulated roof imposed loads at the footings, after resolved transfer loads', 'BS 6399-1 Table 1', []),
      serviceTotal: trace(r3(ft.dead + ft.imp + ft.impNonRed + ft.impRoof), 'kN', 'computed', 'total service load to the footings = Gk + Qk + roof Qk, after resolved transfer loads', 'BS 8110 Table 2.1 (1.0)', []),
      ultimateTotal: trace(r3(1.4 * ft.dead + 1.6 * (ft.imp + ft.impNonRed + ft.impRoof)), 'kN', 'computed', 'total ultimate load to the footings (unreduced), after resolved transfer loads', 'BS 8110 Table 2.1', []),
      ultimateReducedTotal: trace(r3(ft.ultReduced), 'kN', 'computed', 'total ultimate load to the footings with Table 2 reduction, after resolved transfer loads', 'BS 6399-1 Table 2 + BS 8110 Table 2.1', [])
    };
    var unresolvedService = 0;
    transferBeams.filter(function (tb) { return tb.status !== 'pass'; }).forEach(function (tb) {
      unresolvedService += tb.dead + tb.impReducible + tb.impNonReducible + tb.impRoof;
    });
    return {
      resolvedCount: resolved.length, unresolvedCount: unresolvedCount,
      added: { dead: r3(added.dead), impReducible: r3(added.impRed), impNonReducible: r3(added.impNonRed), impRoof: r3(added.impRoof), qkReduced: r3(added.qkReduced) },
      footing: footing, unresolvedService: r3(unresolvedService)
    };
  }

  /* ---------- pad footings (Phase D, spec §5.4) ---------- */
  // Footing bar diameters (Y12 minimum — a footing is not a slab) and
  // the module detailing rule: bar spacing at most 300 mm (stated
  // module rule, not a code clause) and at least 75 mm, 25 mm steps.
  var FOOTING_BAR_DIAS = [12, 16, 20, 25];
  var FOOTING_MAX_SPACING = 300;
  var FOOTING_MIN_SPACING = 75;
  // Punching shear: simplified moment factor for an interior column
  // (BS 8110 cl. 3.7.6 — HDB guide; corner 1.25 / edge 1.40 are the
  // same clause's simplified factors, but a pad footing sits in soil
  // all round, so the interior factor is used and the moments are
  // carried in the bearing/eccentricity check instead).
  var PUNCH_FACTOR = 1.15;
  // vc for punching / line shear is the Table 3.8 value with b = 1000
  // (per metre width) — shearVc already does exactly this.
  function vcForPunching(AsPerM, dMm, fcu) {
    return shearVc(AsPerM, 1000, dMm, fcu);
  }

  // Bar arrangement for ONE footing direction, honouring the
  // two-thirds rule (cl. 3.11.3.2): at least two-thirds of the bending
  // steel inside the central band of width (column dimension + 3d)
  // about the centre line. With uniform spacing the share inside the
  // band is ~bandWidth/baseWidth; where that is under two-thirds the
  // bars are concentrated — tighter in the band, wider outside — with
  // the outer steel never below the Table 3.25 minimum per metre.
  // Returns the smallest-area arrangement that satisfies AsReq per
  // metre (moment or minimum, whichever governs) and the band rule.
  function pickFootingBars(AsReqPerM, AsMinPerM, dMm, colDimMm, baseWidthMm, coverMm) {
    var req = Math.max(AsReqPerM, AsMinPerM);
    var bandW = Math.min(baseWidthMm, colDimMm + 3 * dMm);
    function gridCount(widthMm, spacing, dia) {
      // Bars on a regular grid anchored at the edge cover: first bar
      // at cover + dia/2, then every spacing, while inside cover.
      var first = coverMm + dia / 2;
      var last = widthMm - coverMm - dia / 2;
      if (last < first) return 0;
      return Math.floor((last - first) / spacing) + 1;
    }
    function bandCount(spacing, dia) {
      // Grid positions inside the central band.
      var first = coverMm + dia / 2;
      var last = baseWidthMm - coverMm - dia / 2;
      var lo = baseWidthMm / 2 - bandW / 2, hi = baseWidthMm / 2 + bandW / 2;
      var n = 0;
      for (var x = first; x <= last + 0.001; x += spacing) {
        if (x >= lo - 0.001 && x <= hi + 0.001) n++;
      }
      return n;
    }
    var best = null;
    FOOTING_BAR_DIAS.forEach(function (dia) {
      for (var sp = FOOTING_MAX_SPACING; sp >= FOOTING_MIN_SPACING; sp -= 25) {
        var perM = (1000 / sp) * BAR_AREAS[dia];
        if (perM < req) continue;
        if (!best || perM < best.perM || (perM === best.perM && sp > best.spacing)) {
          best = { dia: dia, spacing: sp, perM: r1(perM) };
        }
      }
    });
    if (!best) return null;
    var nTotal = gridCount(baseWidthMm, best.spacing, best.dia);
    var nBand = bandCount(best.spacing, best.dia);
    var share = nTotal > 0 ? nBand / nTotal : 0;
    var out = {
      dia: best.dia, spacing: best.spacing, spacingBand: best.spacing, spacingOuter: best.spacing,
      perM: best.perM, nTotal: nTotal, nBand: nBand, bandWidthMm: Math.round(bandW),
      bandShare: r3(share), concentrated: false, concentrationFailed: false,
      AsTotal: r1(nTotal * BAR_AREAS[best.dia])
    };
    if (share >= 2 / 3 - 1e-9 || bandW >= baseWidthMm) return out;
    // Concentrate: tighter spacing in the band, wider outside. Search
    // the smallest total steel that puts ≥ 2/3 of the bars in the band
    // while the outer steel stays ≥ the Table 3.25 minimum per metre
    // and the total stays ≥ the required total.
    var reqTotal = req * baseWidthMm / 1000;
    var outerW = baseWidthMm - bandW;
    var found = null;
    for (var sb = best.spacing; sb >= FOOTING_MIN_SPACING; sb -= 25) {
      for (var so = sb; so <= FOOTING_MAX_SPACING; so += 25) {
        var nb = Math.floor(bandW / sb) + 1;
        var nSide = Math.floor((outerW / 2) / so);
        var no = 2 * nSide;
        if (nb + no <= 0) continue;
        var sh = nb / (nb + no);
        if (sh < 2 / 3 - 1e-9) continue;
        var tot = (nb + no) * BAR_AREAS[best.dia];
        if (tot < reqTotal) continue;
        var outerPerM = outerW > 0 ? (no * BAR_AREAS[best.dia]) / (outerW / 1000) : Infinity;
        if (outerPerM < AsMinPerM) continue;
        if (!found || tot < found.AsTotal) {
          found = { dia: best.dia, spacing: best.spacing, spacingBand: sb, spacingOuter: so,
            perM: best.perM, nTotal: nb + no, nBand: nb, bandWidthMm: Math.round(bandW),
            bandShare: r3(sh), concentrated: true, concentrationFailed: false,
            AsTotal: r1(tot), bandPerM: r1((nb * BAR_AREAS[best.dia]) / (bandW / 1000)),
            outerPerM: r1(outerPerM) };
        }
      }
    }
    if (found) return found;
    out.concentrationFailed = true;
    return out;
  }

  // One flexure direction in a pad footing (per metre width, BS 8110
  // 3.4.4 / 3.11.2.2). MperM is the moment per metre at the column
  // face; dir is 'x' (bottom layer, d = h − cover − dia/2) or 'y'
  // (top layer, d = h − cover − dia − dia/2). Compression steel is NOT
  // provided in footings: K > 0.156 fails with "deepen the pad".
  // overrideBars ({dia, spacingBand, spacingOuter}) stands if given.
  function designFootingFlexure(MperMkNm, hMm, fcu, fy, coverMm, dir, colDimMm, baseWidthMm, overrideBars) {
    var minSteelPerM = (fy < 460 ? 0.0024 : 0.0013) * 1000 * hMm; // Table 3.25
    var dia = 16, d = 0, K = 0, z = 0, As = null, singly = true;
    var bars = null;
    for (var pass = 0; pass < 3; pass++) {
      d = dir === 'x' ? hMm - coverMm - dia / 2 : hMm - coverMm - dia - dia / 2;
      K = MperMkNm * 1e6 / (1000 * d * d * fcu);
      singly = K <= KPRIME;
      z = singly ? d * (0.5 + Math.sqrt(Math.max(0, 0.25 - K / 0.9))) : d * (0.5 + Math.sqrt(0.25 - KPRIME / 0.9));
      if (z > 0.95 * d) z = 0.95 * d;
      As = singly ? MperMkNm * 1e6 / (STEEL_FACTOR * fy * z) : null;
      if (!singly) { bars = null; break; }
      var AsReq = Math.max(As, minSteelPerM);
      if (overrideBars && FOOTING_BAR_DIAS.indexOf(overrideBars.dia) !== -1) {
        var sb = overrideBars.spacingBand || overrideBars.spacing || 200;
        var so = overrideBars.spacingOuter || sb;
        bars = { dia: overrideBars.dia, spacing: sb, spacingBand: sb, spacingOuter: so,
          perM: r1((1000 / sb) * BAR_AREAS[overrideBars.dia]), nTotal: 0, nBand: 0,
          bandWidthMm: Math.round(Math.min(baseWidthMm, colDimMm + 3 * d)), bandShare: null,
          concentrated: so > sb, concentrationFailed: false, AsTotal: 0 };
        // Band share for an override is measured on the grid it lays.
        var first = coverMm + overrideBars.dia / 2, last = baseWidthMm - coverMm - overrideBars.dia / 2;
        var lo = baseWidthMm / 2 - bars.bandWidthMm / 2, hi = baseWidthMm / 2 + bars.bandWidthMm / 2;
        var nT = 0, nB = 0;
        for (var x = first; x <= last + 0.001; x += sb) { nT++; if (x >= lo - 0.001 && x <= hi + 0.001) nB++; }
        bars.nTotal = nT; bars.nBand = nB;
        bars.bandShare = nT > 0 ? r3(nB / nT) : 0;
        bars.AsTotal = r1(nT * BAR_AREAS[overrideBars.dia]);
      } else {
        bars = pickFootingBars(AsReq, minSteelPerM, d, colDimMm, baseWidthMm, coverMm);
      }
      if (!bars || bars.dia === dia) break;
      dia = bars.dia;
    }
    var AsReqF = singly ? r1(Math.max(As, minSteelPerM)) : null;
    var AsProvPerM = bars ? r1(bars.perM) : 0;
    var steps = [
      trace(r2(d), 'mm', 'computed', 'effective depth d = h − cover' + (dir === 'x' ? ' − bar/2 (bottom layer)' : ' − bar − bar/2 (top layer)'), 'BS 8110 3.4.4',
        [inp('h', hMm, 'mm', 'input'), inp('cover', coverMm, 'mm', 'input'), inp('bar', dia, 'mm', 'computed')]),
      trace(r3(K), '', 'computed', 'K = M / (fcu·b·d²), b = 1000 mm per metre width', 'BS 8110 3.4.4',
        [inp('M', r3(MperMkNm), 'kNm/m', 'computed'), inp('fcu', fcu, 'N/mm²', 'input'), inp('d', r2(d), 'mm', 'computed')]),
      trace(r2(z), 'mm', 'computed', singly ? 'z = d·(0.5 + √(0.25 − K/0.9)) ≤ 0.95d — calculated value stands' : 'K > 0.156: the singly-reinforced limit is passed, z = 0.775d at K\' — compression steel would be required', 'BS 8110 3.4.4' + (singly ? '' : ' / 3.4.4.4'),
        [inp('K', r3(K), '', 'computed'), inp('d', r2(d), 'mm', 'computed')]),
      trace(AsReqF == null ? 0 : AsReqF, 'mm²/m', 'computed', singly ? 'As = M / (0.87·fy·z), at least As,min' : 'As not designed — K > 0.156, compression steel required and not provided in footings', 'BS 8110 3.4.4',
        [inp('M', r3(MperMkNm), 'kNm/m', 'computed'), inp('fy', fy, 'N/mm²', 'input'), inp('z', r2(z), 'mm', 'computed')]),
      trace(r1(minSteelPerM), 'mm²/m', 'standard', 'As,min = 0.13%·1000·h (fy 460)', 'BS 8110 Table 3.25',
        [inp('h', hMm, 'mm', 'input')])
    ];
    return {
      dir: dir, MperM: r3(MperMkNm), d: r2(d), K: r3(K), z: r2(z),
      singly: singly, compressionRequired: !singly,
      AsReq: AsReqF, AsProvPerM: AsProvPerM, bars: bars, minSteelPerM: r1(minSteelPerM),
      steps: steps,
      flexureRatio: (bars && AsReqF != null) ? r3(AsReqF / AsProvPerM) : 99,
      noBarsFit: !bars
    };
  }

  // Punching shear (BS 8110 3.7.7) at successive perimeters. Vt is the
  // NET shear: the ultimate column load less the upward soil pressure
  // acting inside the perimeter (Bentley RAM: Vu = column load +
  // self-weight − soil stress under the critical section). Veff =
  // 1.15·Vt (cl. 3.7.6 simplified factor). vc is Table 3.8 Eq 28 with
  // the governing (smaller) provided steel per metre. Links per Eq
  // 29a/29b with 0.87·fyv (Max Frank manual — verified; the 0.95
  // figure is the HDB stud system, not the code); minimum Asv =
  // 0.4·u·d/(0.87·fyv); v > 2vc → redesign (deeper pad / higher grade
  // / more steel) — the depth loop tries deeper first.
  function punchingCheck(NultkN, qukNpm2, colB, colH, LMm, BMm, dAvgMm, AsPerM, fcu, fyv, linkDiaMm) {
    var perimeters = [];
    var k = 1;
    var failed = null;
    while (k <= 6) {
      var off = 1.5 * dAvgMm + (k - 1) * 0.75 * dAvgMm;
      var sideX = colB + 2 * off, sideY = colH + 2 * off;
      if (sideX > LMm || sideY > BMm) {
        // The perimeter runs off the pad — there is no more concrete
        // to punch through, so no punching failure surface exists
        // inside the pad: punching does not govern here (the pad fails
        // in bending or line shear instead). Recorded as a pass at
        // v = 0, with the Table 3.8 vc shown as the capacity.
        var vcOff = vcForPunching(AsPerM, dAvgMm, fcu);
        perimeters.push({ index: k, offMm: r1(off), outsidePad: true, uMm: null, v: 0, vc: vcOff.vc, vCap: vcOff.vc, ratio: 0, Vt: 0, Veff: 0,
          steps: vcOff.steps.concat([
            trace(0, 'N/mm²', 'computed', 'perimeter u' + k + ' at ' + r1(off) + ' mm from the face runs off the ' + LMm + ' × ' + BMm + ' mm pad — no punching failure surface inside the concrete', 'BS 8110 3.7.7',
              [inp('u' + k + ' width', Math.round(sideX), 'mm', 'computed'), inp('pad width', LMm, 'mm', 'computed')])
          ]) });
        break;
      }
      var u = 2 * (sideX + sideY);
      var aInside = (sideX / 1000) * (sideY / 1000); // m²
      var Vt = NultkN - qukNpm2 * aInside;
      var Veff = PUNCH_FACTOR * Vt;
      var v = Veff * 1000 / (u * dAvgMm);
      var vcRes = vcForPunching(AsPerM, dAvgMm, fcu);
      var vc = vcRes.vc;
      var links = null;
      var vCap = vc;
      if (v > vc) {
        if (v > 2 * vc) { failed = 'punching shear v = ' + r3(v) + ' N/mm² exceeds 2·vc = ' + r3(2 * vc) + ' N/mm² at perimeter u' + k + ' — deepen the pad, raise the grade or add steel'; }
        else {
          var AsvReq;
          if (v <= 1.6 * vc) AsvReq = (v - vc) * u * dAvgMm / (0.87 * fyv);
          else AsvReq = 5 * (0.7 * v - vc) * u * dAvgMm / (0.87 * fyv);
          var AsvMin = 0.4 * u * dAvgMm / (0.87 * fyv);
          AsvReq = Math.max(AsvReq, AsvMin);
          var legArea = BAR_AREAS[linkDiaMm] || BAR_AREAS[8];
          var positions = Math.max(1, Math.ceil(AsvReq / (2 * legArea)));
          var AsvProv = positions * 2 * legArea;
          var vFromLinks = 0.87 * fyv * AsvProv / (u * dAvgMm);
          vCap = Math.min(vc + vFromLinks, 2 * vc);
          links = { linkDia: linkDiaMm, positions: positions, legsPerPosition: 2,
            AsvReq: r1(AsvReq), AsvProv: r1(AsvProv), AsvMin: r1(AsvMin),
            spacingMm: Math.floor(0.75 * dAvgMm / 25) * 25,
            formula: v <= 1.6 * vc ? 'Asv = (v − vc)·u·d / (0.87·fyv)' : 'Asv = 5·(0.7v − vc)·u·d / (0.87·fyv)' };
        }
      }
      perimeters.push({ index: k, offMm: r1(off), outsidePad: false, uMm: Math.round(u),
        areaInsideM2: r3(aInside), Vt: r3(Vt), Veff: r3(Veff), v: r3(v), vc: vc,
        ratio: r3(v / vCap), vCap: r3(vCap), links: links,
        steps: vcRes.steps.concat([
          trace(r3(Vt), 'kN', 'computed', 'net shear Vt = Nult − qu × area inside u' + k, 'BS 8110 3.7.7',
            [inp('Nult', r3(NultkN), 'kN', 'computed'), inp('qu', r3(qukNpm2), 'kN/m²', 'computed'), inp('area inside', r3(aInside), 'm²', 'computed')]),
          trace(r3(Veff), 'kN', 'computed', 'Veff = 1.15·Vt (direct shear, simplified moment factor)', 'BS 8110 3.7.6',
            [inp('Vt', r3(Vt), 'kN', 'computed')]),
          trace(r3(v), 'N/mm²', 'computed', 'v = Veff / (u' + k + '·d)', 'BS 8110 3.7.7',
            [inp('Veff', r3(Veff), 'kN', 'computed'), inp('u' + k, Math.round(u), 'mm', 'computed'), inp('d', r2(dAvgMm), 'mm', 'computed')])
        ]) });
      if (v <= vc) break;
      if (failed) break;
      k++;
    }
    var first = perimeters[0];
    return { perimeters: perimeters, governing: first, failed: failed,
      pass: !failed && first && (first.outsidePad || first.v <= first.vCap), worstRatio: first ? r3(first.v / first.vCap) : 0 };
  }

  /* ---------- designFooting: one pad footing ---------- */
  // input: { id, x, y, colB, colH (mm), serviceN, ultN, ultNRed (kN),
  //   MxUlt, MyUlt (kNm, ULS column design moments — 0 for a standalone
  //   check) }
  // ctx: { bearing (bearingStatus result), fcu, fy, coverMm, linkDiaMm,
  //   maxFootingSizeMm, maxFootingDepthMm, unitWeight }
  // override: { Lmm, Bmm, hMm, xBars, yBars, by, accepted } or null.
  // Trial size from service load / bearing with the 1.1× pad-weight
  // allowance (civilvillage), rounded up to the next 50 mm; the actual
  // pad weight is then iterated in (bearing is re-checked with the real
  // weight at every depth tried). Trial depth starts at 450 mm and
  // steps 50 mm to the maximum; the first depth passing every check
  // wins. An override fixes L/B/h — it stands, and a failure there is
  // a FAIL with a Fix-it, never a silent resize.
  function designFooting(input, ctx, override) {
    var q = ctx.bearing.pressure;
    var fcu = ctx.fcu, fy = ctx.fy, coverMm = ctx.coverMm;
    var linkDia = ctx.linkDiaMm || 8;
    var maxSize = ctx.maxFootingSizeMm || 4000;
    var maxDepth = ctx.maxFootingDepthMm || 900;
    var unitWeight = ctx.unitWeight || 24;
    var serviceN = input.serviceN, ultN = input.ultN, ultNRed = input.ultNRed || input.ultN;
    var a = input.colB, b = input.colH; // column dimensions, mm
    var steps0 = [];
    var checks = [];
    var worstRatio = 0;
    function pushCheck(id, label, demand, capacity, ratio, pass, clause, steps, problem) {
      checks.push({ id: id, label: label, demand: demand, capacity: capacity, ratio: r3(ratio), result: pass ? 'pass' : 'fail', clause: clause, steps: steps || [], problem: problem || null });
      if (ratio > worstRatio) worstRatio = ratio;
    }
    // --- plan size from service loads (1.1× allowance) ---
    var areaReq = 1.1 * serviceN / q; // m²
    var sideMm = Math.ceil(Math.sqrt(areaReq) * 1000 / 50) * 50;
    var L = (override && override.Lmm) || sideMm;
    var B = (override && override.Bmm) || sideMm;
    var fixedPlan = !!(override && (override.Lmm || override.Bmm));
    var hStart = (override && override.hMm) || 450;
    var hFixed = !!(override && override.hMm);
    // Service moments: the ULS design moments scaled by
    // service/ultimate load (stated proportional scaling — both come
    // from the same gravity pattern). Eccentricity uses the total
    // service load INCLUDING the pad weight.
    var scale = ultNRed > 0 ? serviceN / ultNRed : 0;
    var MxSer = (input.MxUlt || 0) * scale;
    var MySer = (input.MyUlt || 0) * scale;
    // Mx bends in the y–z plane → pressure varies along y → ey;
    // My bends in the x–z plane → pressure varies along x → ex.
    var exSer = 0, eySer = 0;
    var selfWeight = 0, pAvg = 0, pMax = 0, pMin = 0;
    var h = hStart, depthTried = [];
    var xFlex = null, yFlex = null, punch = null, face = null, lineX = null, lineY = null;
    var bearingOk = false, eccOk = false, planCapped = false;
    var failAtMax = null;
    // Depth loop: the first depth passing every structural check wins.
    // Bearing (with the real pad weight) is re-checked at every depth
    // — a deeper pad is heavier, so the plan may need to grow with it.
    while (true) {
      depthTried.push(h);
      // --- bearing + eccentricity with the real pad weight ---
      var planIter = 0, planOk = false;
      while (planIter++ < 40) {
        selfWeight = (L / 1000) * (B / 1000) * (h / 1000) * unitWeight;
        var NserTot = serviceN + selfWeight;
        exSer = NserTot > 0 ? MySer / NserTot : 0; // metres
        eySer = NserTot > 0 ? MxSer / NserTot : 0;
        pAvg = NserTot / ((L / 1000) * (B / 1000));
        pMax = pAvg * (1 + 6 * exSer / (L / 1000) + 6 * eySer / (B / 1000));
        pMin = pAvg * (1 - 6 * exSer / (L / 1000) - 6 * eySer / (B / 1000));
        bearingOk = pMax <= q;
        eccOk = pMin >= 0;
        if (bearingOk && eccOk) { planOk = true; break; }
        if (fixedPlan) break;
        if (L >= maxSize && B >= maxSize) { planCapped = true; break; }
        // Grow the failing axis: uplift in x lengthens L, in y
        // lengthens B; a plain over-pressure grows both.
        if (!eccOk) {
          if (exSer >= (L / 1000) / 6 && L < maxSize) L += 50;
          if (eySer >= (B / 1000) / 6 && B < maxSize) B += 50;
          if (exSer < (L / 1000) / 6 && eySer < (B / 1000) / 6) { if (L < maxSize) L += 50; if (B < maxSize) B += 50; }
        } else { if (L < maxSize) L += 50; if (B < maxSize) B += 50; }
      }
      if (!planOk) {
        // Bearing/eccentricity cannot be fixed inside the size limit
        // (or the plan is fixed by override): record the failure and
        // stop — a deeper pad only adds weight.
        failAtMax = !bearingOk ? 'bearing pressure ' + r1(pMax) + ' kN/m² exceeds the allowable ' + q + ' kN/m² at the largest base ' + L + ' × ' + B + ' mm'
          : 'the base lifts — eccentricity puts the resultant outside the middle third (pmin = ' + r1(pMin) + ' kN/m² < 0) at the largest base ' + L + ' × ' + B + ' mm';
        break;
      }
      // --- ultimate pressure and eccentricities (ULS) ---
      var qu = ultN / ((L / 1000) * (B / 1000)); // kN/m², average
      var exUlt = ultN > 0 ? (input.MyUlt || 0) / ultN : 0; // m, along x
      var eyUlt = ultN > 0 ? (input.MxUlt || 0) / ultN : 0; // m, along y
      // --- bending at the column face, each direction ---
      // Moment on the high-pressure side, integrated over the
      // trapezoidal pressure: M = B·q·[c²/2 + (6e/L)·(a·c²/4 + c³/3)]
      // with c the cantilever, a the column dimension, L the base in
      // that direction; e = 0 gives M = q·B·c²/2 (civilvillage).
      function faceMoment(baseMm, colMm, eM, otherMm) {
        var Lm = baseMm / 1000, cm = (baseMm - colMm) / 2000, am = colMm / 1000;
        var bracket = (cm * cm) / 2 + (6 * eM / Lm) * (am * cm * cm / 4 + (cm * cm * cm) / 3);
        return (otherMm / 1000) * qu * bracket; // kNm total across the width
      }
      var MxTot = faceMoment(L, a, exUlt, B); // bending about the y-axis (x cantilever)
      var MyTot = faceMoment(B, b, eyUlt, L); // bending about the x-axis (y cantilever)
      // The band for a direction is the column dimension PERPENDICULAR
      // to those bars plus 3d: x-bars run along x and spread across B,
      // so their band is colH + 3d; y-bars spread across L, band colB + 3d.
      xFlex = designFootingFlexure(MxTot / (B / 1000), h, fcu, fy, coverMm, 'x', b, B, override && override.xBars);
      yFlex = designFootingFlexure(MyTot / (L / 1000), h, fcu, fy, coverMm, 'y', a, L, override && override.yBars);
      var AsGovPerM = Math.min(xFlex.AsProvPerM || 0, yFlex.AsProvPerM || 0);
      var dAvg = (xFlex.d + yFlex.d) / 2;
      // --- punching (1.5d, then 0.75d steps) ---
      punch = punchingCheck(ultN, qu, a, b, L, B, dAvg, AsGovPerM, fcu, fy, linkDia);
      // --- column-face shear ---
      var u0 = 2 * (a + b);
      var v0 = PUNCH_FACTOR * ultN * 1000 / (u0 * dAvg);
      var v0Lim = Math.min(0.8 * Math.sqrt(fcu), 5);
      face = { u0: u0, Veff: r3(PUNCH_FACTOR * ultN), v0: r3(v0), limit: r3(v0Lim), ratio: r3(v0 / v0Lim),
        steps: [
          trace(r3(v0), 'N/mm²', 'computed', 'v0 = Veff / (u0·d), Veff = 1.15·Nult', 'BS 8110 3.7.7.2',
            [inp('Nult', r3(ultN), 'kN', 'computed'), inp('u0', u0, 'mm', 'computed'), inp('d', r2(dAvg), 'mm', 'computed')]),
          trace(r3(v0Lim), 'N/mm²', 'computed', 'limit = min(0.8·√fcu, 5 N/mm²)', 'BS 8110 3.7.7.2',
            [inp('fcu', fcu, 'N/mm²', 'input')])
        ] };
      // --- line (beam) shear at 1.0d from the face, each direction ---
      // V is the upward pressure on the strip beyond the section,
      // integrated over the trapezoidal distribution (the ey/ex
      // variation integrates to zero across the full width).
      function lineShear(baseMm, colMm, dMm, AsPerM, eM, otherMm) {
        var Lm = baseMm / 1000, x1 = (colMm / 1000) / 2 + dMm / 1000, x2 = Lm / 2;
        var stripM = x2 - x1;
        if (stripM <= 0) return { V: 0, v: 0, vc: 0, ratio: 0, steps: [], zeroStrip: true };
        var integ = stripM + (6 * eM / Lm) * (x2 * x2 - x1 * x1) / 2; // ∫p/q dx'
        var V = (otherMm / 1000) * qu * integ; // kN
        var vcRes = vcForPunching(AsPerM, dMm, fcu);
        var v = V * 1000 / (otherMm * dMm);
        return { V: r3(V), v: r3(v), vc: vcRes.vc, ratio: r3(v / vcRes.vc),
          stripMm: Math.round(stripM * 1000),
          steps: vcRes.steps.concat([
            trace(r3(V), 'kN', 'computed', 'V = upward pressure on the strip beyond the 1.0d section (' + Math.round(stripM * 1000) + ' mm long, full ' + otherMm + ' mm width)', 'BS 8110 3.11.3.3',
              [inp('qu', r3(qu), 'kN/m²', 'computed'), inp('strip', r3(stripM), 'm', 'computed')]),
            trace(r3(v), 'N/mm²', 'computed', 'v = V / (b·d), b = ' + otherMm + ' mm', 'BS 8110 3.4.5',
              [inp('V', r3(V), 'kN', 'computed'), inp('d', r2(dMm), 'mm', 'computed')])
          ]) };
      }
      lineX = lineShear(L, a, xFlex.d, xFlex.AsProvPerM, exUlt, B);
      lineY = lineShear(B, b, yFlex.d, yFlex.AsProvPerM, eyUlt, L);
      // --- all structural checks at this depth? ---
      var structOk = xFlex.singly && !xFlex.noBarsFit && xFlex.flexureRatio <= 1 &&
        yFlex.singly && !yFlex.noBarsFit && yFlex.flexureRatio <= 1 &&
        punch.pass && face.ratio <= 1 && lineX.ratio <= 1 && lineY.ratio <= 1 &&
        !(xFlex.bars && xFlex.bars.concentrationFailed) && !(yFlex.bars && yFlex.bars.concentrationFailed);
      if (structOk) break;
      if (hFixed || h + 50 > maxDepth) {
        failAtMax = 'no depth up to ' + maxDepth + ' mm passes every check' + (hFixed ? ' (depth fixed by override at ' + h + ' mm)' : '');
        break;
      }
      h += 50;
    }
    // --- checks (recorded at the final h / final plan) ---
    var areaM2 = (L / 1000) * (B / 1000);
    steps0.push(
      trace(r3(areaReq), 'm²', 'computed', 'required plan area = 1.1 × service load / allowable bearing pressure (1.1× is the pad self-weight allowance)', 'BS 8110 §3.11',
        [inp('service load', r3(serviceN), 'kN', 'computed'), inp('bearing pressure', q, 'kN/m²', 'input')]),
      trace(r3(selfWeight), 'kN', 'computed', 'pad self-weight = L × B × h × 24 kN/m³ (iterated — replaces the 1.1× allowance)', 'Spec §3.1',
        [inp('L', L, 'mm', 'computed'), inp('B', B, 'mm', 'computed'), inp('h', h, 'mm', 'computed'), inp('unit weight', unitWeight, 'kN/m³', 'standard')]),
      trace(r1(pAvg), 'kN/m²', 'computed', 'average bearing pressure = (service load + pad weight) / plan area', 'BS 8110 §3.11',
        [inp('service load', r3(serviceN), 'kN', 'computed'), inp('pad weight', r3(selfWeight), 'kN', 'computed'), inp('area', r3(areaM2), 'm²', 'computed')]),
      trace(r1(pMax), 'kN/m²', 'computed', 'maximum bearing pressure = N/A·(1 + 6ex/L + 6ey/B)', 'BS 8110 §3.11',
        [inp('N/A', r1(pAvg), 'kN/m²', 'computed'), inp('ex', r3(exSer), 'm', 'computed'), inp('ey', r3(eySer), 'm', 'computed')])
    );
    var bearingProblem = !bearingOk
      ? ((failAtMax && failAtMax.indexOf('bearing') === 0) ? failAtMax : 'bearing pressure ' + r1(pMax) + ' kN/m² exceeds the allowable ' + q + ' kN/m²')
      : null;
    var eccProblem = !eccOk
      ? ((failAtMax && failAtMax.indexOf('the base lifts') === 0) ? failAtMax : 'eccentricity puts the resultant outside the middle third — part of the base lifts')
      : null;
    pushCheck('bearing', 'Bearing pressure (service, with pad weight)', 'pmax = ' + r1(pMax) + ' kN/m² (average ' + r1(pAvg) + ')', 'allowable ' + q + ' kN/m²' + (ctx.bearing.assumed ? ' (ASSUMED)' : ''), pMax / q, bearingOk, 'BS 8110 §3.11', steps0, bearingProblem);
    pushCheck('eccentricity', 'Eccentricity — no part of the base lifts', 'ex = ' + r3(exSer) + ' m, ey = ' + r3(eySer) + ' m (pmin = ' + r1(pMin) + ' kN/m²)', 'e < B/6 (' + r3((L / 1000) / 6) + ' m, ' + r3((B / 1000) / 6) + ' m) and pmin ≥ 0', Math.max(exSer / ((L / 1000) / 6), eySer / ((B / 1000) / 6)), eccOk, 'BS 8110 §3.11',
      [trace(r3(exSer), 'm', 'computed', 'ex = My,service / Nservice (My is the column design moment about the y-axis, scaled service/ultimate)', 'BS 8110 §3.11',
        [inp('My,service', r2(MySer), 'kNm', 'computed'), inp('Nservice', r1(serviceN + selfWeight), 'kN', 'computed')]),
       trace(r3(eySer), 'm', 'computed', 'ey = Mx,service / Nservice', 'BS 8110 §3.11',
        [inp('Mx,service', r2(MxSer), 'kNm', 'computed'), inp('Nservice', r1(serviceN + selfWeight), 'kN', 'computed')])],
      eccProblem);
    if (xFlex) {
      pushCheck('flexure-x', 'Bending — x direction (at the column face)', 'As,req = ' + (xFlex.AsReq == null ? '—' : r1(xFlex.AsReq) + ' mm²/m'), 'provided ' + r1(xFlex.AsProvPerM) + ' mm²/m' + (xFlex.bars ? ' (Y' + xFlex.bars.dia + ' @ ' + xFlex.bars.spacingBand + (xFlex.concentrated ? ' in the band, @ ' + xFlex.bars.spacingOuter + ' outside' : '') + ')' : ' (no bars fit)'),
        xFlex.flexureRatio, !!xFlex.bars && xFlex.flexureRatio <= 1 && xFlex.singly, 'BS 8110 3.11.2.2 / 3.4.4', xFlex.steps,
        !xFlex.singly ? 'K = ' + xFlex.K + ' > 0.156 — compression steel required and not provided in footings; deepen the pad'
        : (!xFlex.bars ? 'no bar arrangement fits the required steel — deepen the pad or use larger bars'
        : (xFlex.flexureRatio > 1 ? 'needs ' + r1(xFlex.AsReq) + ' mm²/m but the chosen bars provide ' + r1(xFlex.AsProvPerM) + ' mm²/m' : null)));
      pushCheck('flexure-y', 'Bending — y direction (at the column face)', 'As,req = ' + (yFlex.AsReq == null ? '—' : r1(yFlex.AsReq) + ' mm²/m'), 'provided ' + r1(yFlex.AsProvPerM) + ' mm²/m' + (yFlex.bars ? ' (Y' + yFlex.bars.dia + ' @ ' + yFlex.bars.spacingBand + (yFlex.concentrated ? ' in the band, @ ' + yFlex.bars.spacingOuter + ' outside' : '') + ')' : ' (no bars fit)'),
        yFlex.flexureRatio, !!yFlex.bars && yFlex.flexureRatio <= 1 && yFlex.singly, 'BS 8110 3.11.2.2 / 3.4.4', yFlex.steps,
        !yFlex.singly ? 'K = ' + yFlex.K + ' > 0.156 — compression steel required and not provided in footings; deepen the pad'
        : (!yFlex.bars ? 'no bar arrangement fits the required steel — deepen the pad or use larger bars'
        : (yFlex.flexureRatio > 1 ? 'needs ' + r1(yFlex.AsReq) + ' mm²/m but the chosen bars provide ' + r1(yFlex.AsProvPerM) + ' mm²/m' : null)));
      var kMax = Math.max(xFlex.K, yFlex.K);
      pushCheck('compression', 'Singly reinforced (K ≤ 0.156)', 'K = ' + r3(kMax), '≤ 0.156', kMax / 0.156, kMax <= 0.156, 'BS 8110 3.4.4.4', xFlex.steps,
        kMax > 0.156 ? 'K = ' + r3(kMax) + ' exceeds the singly-reinforced limit 0.156 — compression steel would be required; footings are not designed with compression steel, deepen the pad' : null);
    }
    if (punch) {
      var pg = punch.governing;
      pushCheck('punching', 'Punching shear — first perimeter u1 at 1.5d' + (punch.perimeters.length > 1 && !pg.outsidePad ? ' (' + punch.perimeters.length + ' perimeters checked)' : ''), pg.outsidePad ? 'u1 falls outside the ' + L + ' × ' + B + ' mm pad — no punching failure surface inside the concrete' : 'v = ' + r3(pg.v || 0) + ' N/mm² (Veff = ' + r3(pg.Veff || 0) + ' kN)', 'capacity ' + r3(pg.vCap || 0) + ' N/mm²' + (pg.links ? ' (links R' + pg.links.linkDia + ', ' + pg.links.positions + ' positions)' : ' (concrete only)'), pg.vCap > 0 ? (pg.v || 0) / pg.vCap : 99, punch.pass && !punch.failed, 'BS 8110 3.7.7',
        (pg.steps || []).concat(punch.perimeters.filter(function (p) { return p.index > 1 && !p.outsidePad; }).map(function (p) { return trace(r3(p.v), 'N/mm²', 'computed', 'perimeter u' + p.index + ' at ' + r1(p.offMm) + ' mm from the face: v = Veff/(u·d) = ' + r3(p.v) + ' vs vc ' + r3(p.vc), 'BS 8110 3.7.7', [inp('u' + p.index, p.uMm, 'mm', 'computed'), inp('Veff', r3(p.Veff), 'kN', 'computed')]); })),
        punch.failed || (!punch.pass ? 'punching shear v = ' + r3(pg.v || 0) + ' N/mm² exceeds the capacity ' + r3(pg.vCap || 0) + ' N/mm² at u1 — deepen the pad' : null));
      pushCheck('face-shear', 'Column-face shear', 'v0 = ' + r3(face.v0) + ' N/mm²', 'limit ' + r3(face.limit) + ' N/mm² = min(0.8·√fcu, 5)', face.ratio, face.ratio <= 1, 'BS 8110 3.7.7.2', face.steps,
        face.ratio > 1 ? 'column-face shear ' + r3(face.v0) + ' N/mm² exceeds the limit ' + r3(face.limit) + ' N/mm² — deepen the pad or raise the grade' : null);
      pushCheck('line-shear-x', 'Line shear — x direction (1.0d from the face)', 'v = ' + r3(lineX.v) + ' N/mm² (V = ' + r3(lineX.V) + ' kN)', 'vc = ' + r3(lineX.vc) + ' N/mm²', lineX.ratio, lineX.ratio <= 1, 'BS 8110 3.11.3.3 / 3.4.5', lineX.steps,
        lineX.ratio > 1 ? 'line shear ' + r3(lineX.v) + ' N/mm² exceeds vc ' + r3(lineX.vc) + ' N/mm² — deepen the pad' : null);
      pushCheck('line-shear-y', 'Line shear — y direction (1.0d from the face)', 'v = ' + r3(lineY.v) + ' N/mm² (V = ' + r3(lineY.V) + ' kN)', 'vc = ' + r3(lineY.vc) + ' N/mm²', lineY.ratio, lineY.ratio <= 1, 'BS 8110 3.11.3.4 / 3.4.5', lineY.steps,
        lineY.ratio > 1 ? 'line shear ' + r3(lineY.v) + ' N/mm² exceeds vc ' + r3(lineY.vc) + ' N/mm² — deepen the pad' : null);
    }
    if (xFlex && yFlex) {
      [['x', xFlex], ['y', yFlex]].forEach(function (pair) {
        var dir = pair[0], fl = pair[1];
        pushCheck('min-steel-' + dir, 'Minimum steel — ' + dir + ' direction', 'As,min = ' + r1(fl.minSteelPerM) + ' mm²/m', 'provided ' + r1(fl.AsProvPerM) + ' mm²/m', fl.AsProvPerM > 0 ? fl.minSteelPerM / fl.AsProvPerM : 99, fl.AsProvPerM >= fl.minSteelPerM, 'BS 8110 Table 3.25', fl.steps,
          fl.AsProvPerM < fl.minSteelPerM ? 'provided steel ' + r1(fl.AsProvPerM) + ' mm²/m is below the Table 3.25 minimum ' + r1(fl.minSteelPerM) + ' mm²/m' : null);
        if (fl.bars) {
          var share = fl.bars.bandShare;
          pushCheck('band-' + dir, 'Two-thirds of the steel in the central band — ' + dir + ' direction', share == null ? '—' : Math.round(share * 100) + '% of the bars inside the band (' + fl.bars.nBand + ' of ' + fl.bars.nTotal + ' bars, band ' + fl.bars.bandWidthMm + ' mm)', '≥ 67% inside a band of column width + 3d', share == null ? 99 : (2 / 3) / Math.max(share, 0.01), share != null && share >= 2 / 3 - 1e-9 && !fl.bars.concentrationFailed, 'BS 8110 3.11.3.2', fl.steps,
            (share == null || share < 2 / 3 - 1e-9 || fl.bars.concentrationFailed) ? 'only ' + Math.round((share || 0) * 100) + '% of the ' + dir + '-direction bars sit inside the central band — concentrate the bars towards the column' : null);
        }
      });
    }
    var pass = checks.every(function (c) { return c.result === 'pass'; });
    var failReasons = checks.filter(function (c) { return c.result === 'fail'; }).map(function (c) { return c.problem || c.label; });
    if (failAtMax && pass) { pass = false; failReasons.push(failAtMax); }
    var allSteps = steps0.slice();
    [xFlex, yFlex].forEach(function (fl) { if (fl) allSteps = allSteps.concat(fl.steps); });
    if (punch) punch.perimeters.forEach(function (p) { if (p.steps) allSteps = allSteps.concat(p.steps); });
    if (face) allSteps = allSteps.concat(face.steps);
    [lineX, lineY].forEach(function (ls) { if (ls && ls.steps) allSteps = allSteps.concat(ls.steps); });
    return {
      id: input.id, x: input.x, y: input.y, colB: a, colH: b,
      L: L, B: B, h: h, dx: xFlex ? xFlex.d : 0, dy: yFlex ? yFlex.d : 0, dAvg: xFlex && yFlex ? r2((xFlex.d + yFlex.d) / 2) : 0,
      serviceN: r3(serviceN), ultN: r3(ultN), ultNRed: r3(ultNRed),
      selfWeight: r3(selfWeight), bearingPressure: r1(pAvg), bearingMax: r1(pMax), bearingMin: r1(pMin),
      bearingAllowable: q, assumed: !!ctx.bearing.assumed, bearingSource: ctx.bearing.source, bearingNote: ctx.bearing.note,
      eccentricity: { ex: r3(exSer), ey: r3(eySer), exUlt: r3(ultN > 0 ? (input.MyUlt || 0) / ultN : 0), eyUlt: r3(ultN > 0 ? (input.MxUlt || 0) / ultN : 0) },
      coverMm: coverMm, fcu: fcu, fy: fy, areaReqM2: r3(areaReq), planCapped: planCapped,
      xFlex: xFlex, yFlex: yFlex, punching: punch, faceShear: face, lineShearX: lineX, lineShearY: lineY,
      checks: checks, pass: pass, failReasons: failReasons, worstRatio: r3(worstRatio),
      steps: allSteps, depthsTried: depthTried, overlap: [],
      mustVerify: ['corner125', 'shearEnhancement'],
      override: override || null
    };
  }

  // Footing overlap: two pads whose plan rectangles overlap, or come
  // within 100 mm of each other, are flagged on both records. The fix
  // offered is a combined-footing note — combined/strip design is
  // Phase H, not this phase, so the overlap is a WARNING on the card
  // and a count in the summary, not a structural FAIL of either pad.
  function checkFootingOverlaps(footings) {
    var pairs = [];
    for (var i = 0; i < footings.length; i++) {
      for (var j = i + 1; j < footings.length; j++) {
        var A = footings[i], Bp = footings[j];
        var dx = Math.abs(A.x - Bp.x) * 1000; // mm between centres
        var dy = Math.abs(A.y - Bp.y) * 1000;
        var gapX = dx - (A.L + Bp.L) / 2;
        var gapY = dy - (A.B + Bp.B) / 2;
        // Rectangles overlap when both gaps are negative; they are
        // "within 100 mm" when both gaps are under 100 mm.
        if (gapX < 100 && gapY < 100) {
          var overlap = gapX < 0 && gapY < 0;
          var gap = Math.max(gapX, gapY);
          var rec = { with: Bp.id, withX: Bp.x, withY: Bp.y, overlap: overlap, gapMm: Math.round(gap),
            note: overlap ? 'Pads overlap by ' + Math.round(Math.min(-gapX, -gapY)) + ' mm — the two pads cannot both be built as drawn; a combined footing (Phase H) or a re-spaced grid is needed.'
              : 'Pads come within ' + Math.round(gap) + ' mm of each other (under 100 mm) — check the gap on site; a combined footing (Phase H) may be needed.' };
          A.overlap.push(rec);
          Bp.overlap.push({ with: A.id, withX: A.x, withY: A.y, overlap: overlap, gapMm: Math.round(gap), note: rec.note });
          pairs.push({ a: A.id, b: Bp.id, overlap: overlap, gapMm: Math.round(gap) });
        }
      }
    }
    return pairs;
  }

  /* ---------- transfer columns: the proposed fix (Phase D headline) ---------- */
  // For every unresolved transfer with NO transfer-beam geometry, the
  // proposal is a new ground column under the point, on its own pad
  // footing. The column is designed by designColumn with the transfer
  // load as its axial load and NOMINAL moments (zero applied moments —
  // the design moment is the emin·N minimum, plus Madd if slender).
  // The footing is designed by designFooting from the same load.
  // NOTHING here is applied: each point carries a decision
  // ('proposed' | 'accepted' | 'rejected') recorded with the
  // engineer's name; until accepted the load stays unresolved and
  // excluded, and the footing totals are shown before/after.
  // decisions: { TCn: { status, by, reason } } from
  // project.analysis.transferProposal.decisions.
  function designTransferColumns(loads, layouts, transferBeams, designSettings, prefs, overrides, decisions) {
    var ctx = {
      bearing: bearingStatus(designSettings),
      fcu: loads.settings.fcu, fy: loads.settings.fy,
      coverMm: designSettings.footingCoverMm || 40,
      linkDiaMm: designSettings.linkDiaMm || 8,
      maxFootingSizeMm: designSettings.maxFootingSizeMm || 4000,
      maxFootingDepthMm: designSettings.maxFootingDepthMm || 900,
      unitWeight: loads.settings.unitWeight || 24
    };
    var colSize = Array.isArray(prefs.colSize) ? prefs.colSize : AN.STANDARDS.colSizeMm;
    var beamSize = Array.isArray(prefs.beamSize) ? prefs.beamSize : AN.STANDARDS.beamSizeMm;
    var groundHeightMm = layoutHeightM(loads.settings, layouts[0] || {}, 0) * 1000;
    var cover = AN.coverFor(loads.settings.exposure, loads.settings.fcu);
    var coverMm = cover.permitted ? cover.coverMm : 25;
    var points = [];
    var n = 0;
    transferBeams.forEach(function (tb) {
      if (tb.status === 'pass') return; // a passing transfer beam already resolves this load
      n++;
      var id = 'TC' + n;
      var dec = (decisions && decisions[id]) || null;
      var status = dec && dec.status ? dec.status : 'proposed';
      var serviceN = tb.dead + tb.impReducible + tb.impNonReducible + tb.impRoof;
      var ultN = 1.4 * tb.dead + 1.6 * (tb.impReducible + tb.impNonReducible + tb.impRoof);
      var ultNRed = 1.4 * tb.dead + 1.6 * (tb.qkReduced + tb.impNonReducible + tb.impRoof);
      // End conditions of the new ground column: the bottom sits on a
      // footing (condition 3); the top takes the beams framing into
      // the joint on the floor above, if any (same rule as computeDesign
      // endCond: no beams → 3; beam depth ≥ column dimension → 1, else 2).
      function beamsAt(fi, x, y, horiz) {
        if (!layouts[fi]) return 0;
        var count = 0;
        (layouts[fi].beams || []).forEach(function (b) {
          if (AN.isHorizontal(b) !== horiz) return;
          var d = Math.min(Math.hypot(b.x1 - x, b.y1 - y), Math.hypot(b.x2 - x, b.y2 - y));
          if (d <= 0.15) count++;
        });
        return count;
      }
      function topCond(axis) {
        var horiz = axis === 'My';
        if (beamsAt(tb.floorIndex + 1, tb.x, tb.y, horiz) === 0) return 3;
        var dim = axis === 'x' ? colSize[1] : colSize[0];
        return beamSize[1] >= dim ? 1 : 2;
      }
      var seg = {
        floorIndex: 0, colId: 'NC' + n, x: tb.x, y: tb.y,
        N_kN: ultNRed, N_unred_kN: ultN,
        storeyHeightMm: groundHeightMm, beamDepthMm: beamSize[1],
        bMm: colSize[0], hMm: colSize[1],
        endConds: { x: [3, topCond('x')], y: [3, topCond('y')] }
      };
      var colSettings = { fcu: loads.settings.fcu, fy: loads.settings.fy, coverMm: coverMm,
        linkDiaMm: designSettings.linkDiaMm || 8, braced: designSettings.braced };
      var colOv = (overrides && overrides.proposedColumns && overrides.proposedColumns[id]) || null;
      var colDesign = designColumn(seg, { x: { bottom: 0, top: 0 }, y: { bottom: 0, top: 0 } }, colSettings, colOv);
      var footOv = (overrides && overrides.footings && overrides.footings['NC' + n]) || null;
      var footing = null;
      if (!ctx.bearing.blocked) {
        footing = designFooting({ id: 'F-NC' + n, x: tb.x, y: tb.y, colB: colDesign.b, colH: colDesign.h,
          serviceN: serviceN, ultN: ultN, ultNRed: ultNRed, MxUlt: 0, MyUlt: 0 }, ctx, footOv);
        footing.proposed = true;
      }
      points.push({
        id: id, colId: 'NC' + n, source: tb.source, sourceColId: tb.sourceColId, x: tb.x, y: tb.y,
        floorIndex: tb.floorIndex, nearestLine: tb.nearestLine,
        dead: tb.dead, impReducible: tb.impReducible, impNonReducible: tb.impNonReducible, impRoof: tb.impRoof,
        serviceN: r3(serviceN), ultN: r3(ultN), ultNRed: r3(ultNRed), reductionPct: tb.reductionPct,
        column: colDesign, footing: footing,
        status: status, decidedBy: dec ? (dec.by || '') : '', rejectReason: dec ? (dec.reason || '') : '',
        pass: colDesign.pass && (!footing || footing.pass),
        failReasons: colDesign.failReasons.concat(footing ? footing.failReasons : [])
      });
    });
    // Footing totals WITH the accepted points applied: the new columns
    // carry their own loads straight to their own footings, so the
    // accepted loads ADD to the Phase A footing totals (the existing
    // columns' loads do not move).
    var accepted = points.filter(function (p) { return p.status === 'accepted'; });
    var rejected = points.filter(function (p) { return p.status === 'rejected'; });
    var addService = 0, addUlt = 0, addUltRed = 0, remService = 0;
    accepted.forEach(function (p) { addService += p.serviceN; addUlt += p.ultN; addUltRed += p.ultNRed; });
    points.filter(function (p) { return p.status !== 'accepted'; }).forEach(function (p) { remService += p.serviceN; });
    var base = loads.totals.footing;
    var totalsWith = {
      serviceTotal: trace(r3(base.serviceTotal.value + addService), 'kN', 'computed', 'Phase A footing service total + the accepted transfer-column loads (each on its own footing)', 'BS 8110 Table 2.1 (1.0)', [inp('Phase A footing service', r3(base.serviceTotal.value), 'kN', 'computed'), inp('accepted transfer service', r3(addService), 'kN', 'computed')]),
      ultimateTotal: trace(r3(base.ultimateTotal.value + addUlt), 'kN', 'computed', 'Phase A footing ultimate total (unreduced) + the accepted transfer-column loads', 'BS 8110 Table 2.1', [inp('Phase A footing ultimate', r3(base.ultimateTotal.value), 'kN', 'computed'), inp('accepted transfer ultimate', r3(addUlt), 'kN', 'computed')]),
      ultimateReducedTotal: trace(r3(base.ultimateReducedTotal.value + addUltRed), 'kN', 'computed', 'Phase A footing ultimate total (reduced) + the accepted transfer-column loads', 'BS 6399-1 Table 2 + BS 8110 Table 2.1', [inp('Phase A footing ultimate (reduced)', r3(base.ultimateReducedTotal.value), 'kN', 'computed'), inp('accepted transfer ultimate (reduced)', r3(addUltRed), 'kN', 'computed')])
    };
    return {
      points: points,
      acceptedCount: accepted.length, rejectedCount: rejected.length,
      proposedCount: points.length - accepted.length - rejected.length,
      totalCount: points.length,
      added: { service: r3(addService), ultimate: r3(addUlt), ultimateReduced: r3(addUltRed) },
      remainingService: r3(remService),
      totalsWithProposal: totalsWith,
      bearingBlocked: ctx.bearing.blocked
    };
  }

  /* ---------- beam-override migration (Phase C floor-leak fix) ---------- */
  // Beam overrides were keyed by beam id only, and ids repeat on every
  // floor — fixing B17 on floor 0 silently changed B17 on floors 1 and 2
  // as well. Overrides are now keyed floorIndex:id (as columns always
  // were). A bare id key is ambiguous and CANNOT be kept: it is dropped
  // here, wherever overrides are read or written, and the dropped ids are
  // returned so the UI can tell the engineer to re-apply the fix on the
  // right floor. Transfer overrides (TB ids, project-unique) and column
  // overrides (already floor:id) are untouched.
  function normalizeBeamOverrides(overrides) {
    var ov = clone(overrides || {});
    ov.beams = ov.beams || {}; ov.columns = ov.columns || {}; ov.transfers = ov.transfers || {}; ov.slabs = ov.slabs || {};
    var dropped = [];
    Object.keys(ov.beams).forEach(function (k) {
      if (k.indexOf(':') === -1) { dropped.push(k); delete ov.beams[k]; }
    });
    return { overrides: ov, dropped: dropped };
  }

  /* ---------- slabs (Phase C, spec §5.3) ---------- */
  // Tables 3.13 / 3.14 / 3.15 (BS 8110-1:1997) + Table 3.12 (one-way).
  // Sources — analysis-factcheck.md, Phase C section:
  //   - structura.ng/learn/two-way-slab-design (Tables 3.13/3.14, the
  //     four regular-grid cases, the worked corner panel) and the
  //     IStructE "Restrained slabs" note (all nine Table 3.14 cases +
  //     the full Table 3.15 shear coefficients), cross-checked against
  //     RCC94 sheets and the Panel 3 walkthrough — e.g. βvx = 0.582 at
  //     ly/lx = 1.85, two adjacent edges discontinuous, matches exactly.
  //   - Table 3.12: structura.ng/learn/moment-coefficients + RCC91 +
  //     sundayadoga — all agreeing.
  //   - Torsion (cl. 3.5.3.6): wording verified from BS 8110-1:1985
  //     §3.5.3.5 points (5)–(7) and the IStructE note (same wording).
  //   - Max spacing 3d / 750 mm: BS 8110 cl. 3.12.11.2.7 (IStructE note).
  var SLAB_RATIOS = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75, 2.0];
  function interpSlab(values, ratio) {
    var r = clamp(ratio, 1.0, 2.0);
    for (var i = 0; i < SLAB_RATIOS.length - 1; i++) {
      if (r <= SLAB_RATIOS[i + 1]) {
        var t = (r - SLAB_RATIOS[i]) / (SLAB_RATIOS[i + 1] - SLAB_RATIOS[i]);
        return values[i] + t * (values[i + 1] - values[i]);
      }
    }
    return values[values.length - 1];
  }
  // Table 3.13 — closed form (structura.ng): αsx = (ly/lx)^4 /
  // [8(1 + (ly/lx)^4)], αsy = (ly/lx)^2 / [8(1 + (ly/lx)^4)].
  function table313(ratio) {
    var r = clamp(ratio, 1.0, 2.0);
    var r2 = r * r, r4 = r2 * r2;
    return { sx: r4 / (8 * (1 + r4)), sy: r2 / (8 * (1 + r4)) };
  }
  // Table 3.14 — nine edge conditions. sxSup/sxMid are arrays over
  // SLAB_RATIOS (null = no support moment in that direction: both edges
  // of that direction are discontinuous). sySup/syMid are single values
  // (independent of ly/lx) or null.
  var TABLE314 = {
    'interior': { label: 'Interior panel', sxSup: [0.031, 0.037, 0.042, 0.046, 0.050, 0.053, 0.059, 0.063], sxMid: [0.024, 0.028, 0.032, 0.035, 0.037, 0.040, 0.044, 0.048], sySup: 0.032, syMid: 0.024 },
    'one-short': { label: 'One short edge discontinuous', sxSup: [0.039, 0.044, 0.048, 0.052, 0.055, 0.058, 0.063, 0.067], sxMid: [0.029, 0.033, 0.036, 0.039, 0.041, 0.043, 0.047, 0.050], sySup: 0.037, syMid: 0.028 },
    'one-long': { label: 'One long edge discontinuous', sxSup: [0.039, 0.049, 0.056, 0.062, 0.068, 0.073, 0.082, 0.089], sxMid: [0.030, 0.036, 0.042, 0.047, 0.051, 0.055, 0.062, 0.067], sySup: 0.037, syMid: 0.028 },
    'two-adjacent': { label: 'Two adjacent edges discontinuous', sxSup: [0.047, 0.056, 0.063, 0.069, 0.074, 0.078, 0.087, 0.093], sxMid: [0.036, 0.042, 0.047, 0.051, 0.055, 0.059, 0.065, 0.070], sySup: 0.045, syMid: 0.034 },
    'two-short': { label: 'Two short edges discontinuous', sxSup: [0.046, 0.050, 0.054, 0.057, 0.060, 0.062, 0.067, 0.070], sxMid: [0.034, 0.038, 0.040, 0.043, 0.045, 0.047, 0.050, 0.053], sySup: null, syMid: 0.034 },
    'two-long': { label: 'Two long edges discontinuous', sxSup: null, sxMid: [0.034, 0.046, 0.056, 0.065, 0.072, 0.078, 0.091, 0.100], sySup: 0.045, syMid: 0.034 },
    'three-one-long': { label: 'Three edges discontinuous (one long edge continuous)', sxSup: [0.057, 0.065, 0.071, 0.076, 0.081, 0.084, 0.092, 0.098], sxMid: [0.043, 0.048, 0.053, 0.057, 0.060, 0.063, 0.069, 0.074], sySup: null, syMid: 0.044 },
    'three-one-short': { label: 'Three edges discontinuous (one short edge continuous)', sxSup: null, sxMid: [0.042, 0.054, 0.063, 0.071, 0.078, 0.084, 0.096, 0.105], sySup: 0.058, syMid: 0.044 },
    'four-discontinuous': { label: 'Four edges discontinuous', sxSup: null, sxMid: [0.055, 0.065, 0.074, 0.081, 0.087, 0.092, 0.103, 0.111], sySup: null, syMid: 0.056 }
  };
  // Table 3.15 — shear coefficients vs = βv·n·lx. βvx applies to the
  // long edges, βvy to the short edges; each has a continuous-edge and a
  // discontinuous-edge value (null = no edge of that kind in this case).
  var TABLE315 = {
    'interior': { vxCont: [0.33, 0.36, 0.39, 0.41, 0.43, 0.45, 0.48, 0.50], vyCont: 0.33, vxDisc: null, vyDisc: null },
    'one-short': { vxCont: [0.36, 0.39, 0.42, 0.44, 0.45, 0.47, 0.50, 0.52], vyCont: 0.36, vxDisc: null, vyDisc: 0.24 },
    'one-long': { vxCont: [0.36, 0.40, 0.44, 0.47, 0.49, 0.51, 0.55, 0.59], vyCont: 0.36, vxDisc: [0.24, 0.27, 0.29, 0.31, 0.32, 0.34, 0.36, 0.38], vyDisc: null },
    'two-adjacent': { vxCont: [0.40, 0.44, 0.47, 0.50, 0.52, 0.54, 0.57, 0.60], vyCont: 0.40, vxDisc: [0.26, 0.29, 0.31, 0.33, 0.34, 0.35, 0.38, 0.40], vyDisc: 0.26 },
    'two-short': { vxCont: [0.40, 0.43, 0.45, 0.47, 0.48, 0.49, 0.52, 0.54], vyCont: null, vxDisc: null, vyDisc: 0.26 },
    'two-long': { vxCont: null, vyCont: 0.40, vxDisc: [0.26, 0.30, 0.33, 0.36, 0.38, 0.40, 0.44, 0.47], vyDisc: null },
    'three-one-long': { vxCont: [0.45, 0.48, 0.51, 0.53, 0.55, 0.57, 0.60, 0.63], vyCont: null, vxDisc: [0.30, 0.32, 0.34, 0.35, 0.36, 0.37, 0.39, 0.41], vyDisc: 0.29 },
    'three-one-short': { vxCont: null, vyCont: 0.45, vxDisc: [0.29, 0.33, 0.36, 0.38, 0.40, 0.42, 0.45, 0.48], vyDisc: 0.30 },
    'four-discontinuous': { vxCont: null, vyCont: null, vxDisc: [0.33, 0.36, 0.39, 0.41, 0.43, 0.45, 0.48, 0.50], vyDisc: 0.33 }
  };
  // Table 3.12 — one-way slabs continuous over beams, per metre width;
  // F = total ultimate load on one span of the 1 m strip, L = span.
  // Conditions: bay area > 30 m²; Qk ≤ 1.25·Gk and Qk ≤ 5 kN/m²;
  // spans approximately equal, three or more of them.
  var TABLE312 = {
    endSpanMid: 0.086, firstInteriorSup: 0.086, interiorMid: 0.063, interiorSup: 0.063,
    contEndSup: 0.040, contEndMid: 0.075,
    shearOuter: 0.40, shearContEnd: 0.46, shearFirstInterior: 0.60, shearInterior: 0.50
  };
  var SLAB_BAR_DIAS = [8, 10, 12, 16];
  // Table 3.14 case from the discontinuous-edge counts: nSD =
  // discontinuous SHORT edges (length ≈ lx), nLD = discontinuous LONG
  // edges (length ≈ ly). 'irregular' = a non-rectangular panel with more
  // than two edges in one class — outside the nine cases; it is designed
  // with the conservative envelope (see designSlabPanel) and flagged.
  function slabCase(nSD, nLD) {
    if (nSD === 0 && nLD === 0) return 'interior';
    if (nSD === 1 && nLD === 0) return 'one-short';
    if (nSD === 0 && nLD === 1) return 'one-long';
    if (nSD === 1 && nLD === 1) return 'two-adjacent';
    if (nSD === 2 && nLD === 0) return 'two-short';
    if (nSD === 0 && nLD === 2) return 'two-long';
    if (nSD === 2 && nLD === 1) return 'three-one-long';
    if (nSD === 1 && nLD === 2) return 'three-one-short';
    if (nSD === 2 && nLD === 2) return 'four-discontinuous';
    return 'irregular';
  }
  // Smallest-area bar arrangement (diameter + spacing, 25 mm steps)
  // providing at least AsReq per metre, respecting max spacing 3d/750.
  function pickSlabBars(AsReq, dMm) {
    var best = null;
    SLAB_BAR_DIAS.forEach(function (dia) {
      var cand = pickSlabBarsForDia(AsReq, dMm, dia);
      if (cand && (!best || cand.area < best.area)) best = cand;
    });
    return best;
  }
  // Smallest-area arrangement for ONE diameter: the largest spacing
  // (25 mm steps, capped at 3d/750) whose area still meets AsReq.
  // (The global picker above must not be used inside designSlabPosition:
  // the effective depth d depends on the diameter being solved for, so
  // the candidate has to be picked for that diameter, not globally —
  // the global picker's diameter need not match the solve's, and then
  // no diameter at all is accepted and the position reports "no bars
  // fit" for steel that fits easily. Found by the 225 mm probe,
  // 2026-12-31: yMid needed 305.7 mm²/m and got null.)
  function pickSlabBarsForDia(AsReq, dMm, dia) {
    var maxSpacing = Math.min(Math.floor(3 * dMm / 25) * 25, 750);
    for (var sp = maxSpacing; sp >= 75; sp -= 25) {
      var area = (1000 / sp) * BAR_AREAS[dia];
      if (area >= AsReq) return { dia: dia, spacing: sp, area: r1(area) };
    }
    return null;
  }
  function slabBarsArea(bars) {
    return bars ? (1000 / bars.spacing) * BAR_AREAS[bars.dia] : 0;
  }
  // One flexure position in a 1 m slab strip: moment M (kNm/m), thickness
  // h, outerDiaMm = diameter of the bars OUTSIDE this layer (0 for the
  // outer layer). Compression steel is NOT provided in slabs: K > 0.156
  // returns compressionRequired and no bars — the position fails with
  // "deepen the slab". overrideBars ({dia, spacing}) stands if given.
  function designSlabPosition(MkNm, h, fcu, fy, coverMm, outerDiaMm, overrideBars) {
    var minSteel = (fy < 460 ? 0.0024 : 0.0013) * 1000 * h; // Table 3.25
    function solve(dia) {
      var d = h - coverMm - (outerDiaMm || 0) - dia / 2;
      var K = MkNm * 1e6 / (1000 * d * d * fcu);
      var singly = K <= KPRIME;
      var z = singly ? d * (0.5 + Math.sqrt(Math.max(0, 0.25 - K / 0.9))) : d * (0.5 + Math.sqrt(0.25 - KPRIME / 0.9));
      if (z > 0.95 * d) z = 0.95 * d;
      var As = singly ? MkNm * 1e6 / (STEEL_FACTOR * fy * z) : null;
      return { d: d, K: K, z: z, singly: singly, As: As };
    }
    var bars = null, used = null;
    if (overrideBars && SLAB_BAR_DIAS.indexOf(overrideBars.dia) !== -1 && overrideBars.spacing >= 75 && overrideBars.spacing <= 750) {
      used = solve(overrideBars.dia);
      bars = { dia: overrideBars.dia, spacing: overrideBars.spacing, area: r1(slabBarsArea(overrideBars)) };
    } else {
      SLAB_BAR_DIAS.forEach(function (dia) {
        var s = solve(dia);
        if (!s.singly) return;
        var AsReqDia = Math.max(s.As, minSteel);
        // Pick FOR this diameter: the global picker may return a
        // different diameter than the one being solved for, and its d
        // would then be wrong.
        var cand = pickSlabBarsForDia(AsReqDia, s.d, dia);
        if (cand) {
          if (!bars || cand.area < bars.area) { bars = cand; used = s; }
        }
      });
      if (!bars) {
        // No arrangement fits for any diameter — report the solve at
        // H16 so the FAIL names the numbers.
        used = solve(16);
      }
    }
    var AsReq = used && used.singly ? r1(Math.max(used.As, minSteel)) : null;
    var AsProv = r1(slabBarsArea(bars));
    var maxSpacing = used ? Math.min(Math.floor(3 * used.d / 25) * 25, 750) : 0;
    var steps = [
      trace(r2(used ? used.d : 0), 'mm', 'computed', 'effective depth d = h − cover − outer bars − bar/2', 'BS 8110 3.4.4',
        [inp('h', h, 'mm', 'input'), inp('cover', coverMm, 'mm', 'standard'), inp('outer bars', outerDiaMm || 0, 'mm', 'computed')]),
      trace(r3(used ? used.K : 0), '', 'computed', 'K = M / (fcu·b·d²), b = 1000 mm per metre width', 'BS 8110 3.4.4',
        [inp('M', r3(MkNm), 'kNm/m', 'computed'), inp('fcu', fcu, 'N/mm²', 'input'), inp('d', r2(used ? used.d : 0), 'mm', 'computed')]),
      trace(r2(used ? used.z : 0), 'mm', 'computed', (used && used.singly) ? 'z = d·(0.5 + √(0.25 − K/0.9)) ≤ 0.95d — calculated value stands' : 'K > 0.156: the singly-reinforced limit is passed, z = 0.775d at K\' — compression steel would be required', 'BS 8110 3.4.4' + ((used && used.singly) ? '' : ' / 3.4.4.4'),
        [inp('K', r3(used ? used.K : 0), '', 'computed'), inp('d', r2(used ? used.d : 0), 'mm', 'computed')]),
      trace(AsReq == null ? 0 : AsReq, 'mm²/m', 'computed', (used && used.singly) ? 'As = M / (0.87·fy·z), at least As,min' : 'As not designed — K > 0.156, compression steel required and not provided in slabs', 'BS 8110 3.4.4',
        [inp('M', r3(MkNm), 'kNm/m', 'computed'), inp('fy', fy, 'N/mm²', 'input'), inp('z', r2(used ? used.z : 0), 'mm', 'computed')]),
      trace(r1(minSteel), 'mm²/m', 'standard', 'As,min = 0.13%·1000·h (fy 460)', 'BS 8110 Table 3.25',
        [inp('h', h, 'mm', 'input')])
    ];
    return {
      M: r3(MkNm), d: r2(used ? used.d : 0), K: r3(used ? used.K : 0), z: r2(used ? used.z : 0),
      singly: !!(used && used.singly), compressionRequired: !(used && used.singly),
      AsReq: AsReq, AsProv: AsProv, bars: bars, minSteel: r1(minSteel),
      maxSpacing: maxSpacing, steps: steps,
      flexureRatio: (bars && AsReq != null) ? r3(AsReq / AsProv) : 99,
      noBarsFit: !bars
    };
  }
  // Deflection for a slab strip (BS 8110 3.4.6, Tables 3.9/3.10, 1997):
  // same tension modification factor as beams, no compression steel.
  function slabDeflection(spanMm, dMm, MkNm, AsReq, AsProv, fy, basic) {
    var fs = AsProv > 0 ? 2 * fy * AsReq / (3 * AsProv) : fy;
    var mOverBd2 = MkNm * 1e6 / (1000 * dMm * dMm);
    var mfT = Math.min(2.0, 0.55 + (477 - fs) / (120 * (0.9 + mOverBd2)));
    var allowable = basic * mfT;
    var actual = spanMm / dMm;
    return {
      basic: basic, fs: r1(fs), mOverBd2: r3(mOverBd2), mfTension: r3(mfT),
      allowable: r2(allowable), actual: r2(actual), ratio: r3(actual / allowable),
      steps: [
        trace(r2(actual), '', 'computed', 'actual span/effective-depth = L / d', 'BS 8110 3.4.6',
          [inp('L', r1(spanMm), 'mm', 'input'), inp('d', r2(dMm), 'mm', 'computed')]),
        trace(r1(fs), 'N/mm²', 'computed', 'service stress fs = 2·fy·As,req / (3·As,prov)', 'BS 8110 Table 3.10',
          [inp('As,req', r1(AsReq), 'mm²/m', 'computed'), inp('As,prov', r1(AsProv), 'mm²/m', 'computed')]),
        trace(r3(mfT), '', 'computed', 'tension modification factor = 0.55 + (477 − fs) / (120·(0.9 + M/bd²)) ≤ 2.0', 'BS 8110 Table 3.10',
          [inp('fs', r1(fs), 'N/mm²', 'computed'), inp('M/bd²', r3(mOverBd2), 'N/mm²', 'computed')]),
        trace(r2(allowable), '', 'computed', 'allowable L/d = basic (' + basic + ') × MF tension', 'BS 8110 Table 3.9',
          [inp('basic', basic, '', 'standard'), inp('MF tension', r3(mfT), '', 'computed')])
      ]
    };
  }
  /* ---------- slab panel design (§5.3) ---------- */
  // panel: { id, lx, ly, ratio, type, rectangular, edges: [{ length,
  //   condition }], corners: [[x,y]...], area }
  // ctx: { n (kN/m² ultimate), gk, qk, h (mm), fcu, fy, coverMm }
  // override: { xBars, yBars, topXBars, topYBars, table } or null.
  // Table choice: Table 3.14 by default — a panel cast monolithically
  // into concrete beams round all four sides is RESTRAINED, whether or
  // not anybody "meant" it to be (structura.ng). Table 3.13 only by an
  // engineer override, where the corners are genuinely free to lift.
  function designSlabPanel(panel, ctx, override) {
    var lx = panel.lx, ly = panel.ly, ratio = clamp(panel.ratio || (ly / lx), 1.0, 2.0);
    var h = ctx.h, fcu = ctx.fcu, fy = ctx.fy, coverMm = ctx.coverMm, n = ctx.n;
    var table = (override && (override.table === '3.13' || override.table === '3.14')) ? override.table : '3.14';
    var notes = [];
    var checks = [];
    var worstRatio = 0;
    function pushCheck(id, label, demand, capacity, ratio, pass, clause, steps, problem) {
      checks.push({ id: id, label: label, demand: demand, capacity: capacity, ratio: r3(ratio), result: pass ? 'pass' : 'fail', clause: clause, steps: steps || [], problem: problem || null });
      if (ratio > worstRatio) worstRatio = ratio;
    }
    // Edge classes: a "short edge" is an edge of length ≈ lx, a "long
    // edge" one of length ≈ ly; the midpoint of lx/ly separates them.
    // (For a rectangular panel the edges are exactly lx or ly.)
    var midLen = (lx + ly) / 2;
    var edges = (panel.edges || []).map(function (e, i) {
      var isLong = e.length > midLen;
      var disc = e.condition !== 'continuous';
      return { index: i, length: e.length, beamId: e.beamId || null, condition: e.condition, isLong: isLong, discontinuous: disc };
    });
    var nSD = 0, nLD = 0, contShort = 0, contLong = 0;
    edges.forEach(function (e) {
      if (e.isLong) { if (e.discontinuous) nLD++; else contLong++; }
      else { if (e.discontinuous) nSD++; else contShort++; }
    });
    var caseKey = slabCase(nSD, nLD);
    var caseLabel = caseKey === 'irregular'
      ? 'Edge pattern outside the nine Table 3.14 cases (' + nSD + ' discontinuous short edges, ' + nLD + ' discontinuous long edges — non-rectangular panel)'
      : TABLE314[caseKey].label;
    if (!panel.rectangular) notes.push('Non-rectangular panel — the coefficients use the bounding-box lx/ly (' + r2(lx) + ' × ' + r2(ly) + ' m); check the panel shape before relying on the design.');
    if (caseKey === 'irregular') notes.push('Edge pattern is outside the nine Table 3.14 cases, so the midspan moments use the conservative envelope (the larger of the Table 3.13 simply-supported coefficients and the largest Table 3.14 midspan coefficient at this ratio) and the hogging moments use the largest Table 3.14 support coefficient at this ratio — check the full Table 3.14 for the exact case.');
    var tableReason = table === '3.13'
      ? 'Table 3.13 — engineer override: the corners are free to lift, so the panel is simply supported on four sides.'
      : 'Table 3.14 — the panel is cast monolithically into concrete beams round all four sides, so it is restrained (corners held down); Table 3.13 applies only where corners are genuinely free to lift.';
    var lx2 = lx * lx;
    var positions = {};
    var moments = {};
    var shear = null;
    var deflection = null;
    var torsion = [];
    var method = '';
    var basic = 26;
    if (panel.type === 'one-way') {
      method = 'one-way strip (Table 3.12)';
      // The strip spans lx between the two LONG edges; its end
      // conditions are those edges' conditions.
      var longEdges = edges.filter(function (e) { return e.isLong; });
      var endA = longEdges[0] ? longEdges[0].condition : 'simply supported';
      var endB = longEdges[1] ? longEdges[1].condition : 'simply supported';
      var F = n * lx; // kN per metre strip
      var condOk = panel.area > 30 && ctx.qk != null && ctx.qk <= 1.25 * ctx.gk && ctx.qk <= 5;
      var condNote = 'Table 3.12 conditions: bay area ' + r1(panel.area) + ' m² ' + (panel.area > 30 ? '>' : '≤') + ' 30 m²; Qk ' + ctx.qk + ' kN/m² ' + (ctx.qk <= 1.25 * ctx.gk ? '≤' : '>') + ' 1.25·Gk (' + r2(1.25 * ctx.gk) + '); Qk ' + (ctx.qk <= 5 ? '≤' : '>') + ' 5 kN/m².';
      var Mmid, MsupA, MsupB, VA, VB;
      if (condOk) {
        if (endA === 'continuous' && endB === 'continuous') {
          Mmid = TABLE312.interiorMid * F * lx; MsupA = TABLE312.interiorSup * F * lx; MsupB = MsupA; VA = TABLE312.shearInterior * F; VB = VA;
        } else if (endA === 'continuous' || endB === 'continuous') {
          Mmid = TABLE312.endSpanMid * F * lx; MsupA = endA === 'continuous' ? TABLE312.firstInteriorSup * F * lx : 0; MsupB = endB === 'continuous' ? TABLE312.firstInteriorSup * F * lx : 0;
          VA = endA === 'continuous' ? TABLE312.shearFirstInterior * F : TABLE312.shearOuter * F;
          VB = endB === 'continuous' ? TABLE312.shearFirstInterior * F : TABLE312.shearOuter * F;
        } else {
          Mmid = n * lx2 / 8; MsupA = 0; MsupB = 0; VA = 0.5 * F; VB = 0.5 * F;
        }
        notes.push(condNote + ' Conditions hold — Table 3.12 coefficients used.');
      } else {
        // Conditions fail: design as simply supported (wl²/8) and detail
        // support steel at continuous edges (structura.ng: "analyse the
        // strip as a continuous beam, or design it as simply supported
        // and detail the support steel to suit").
        Mmid = n * lx2 / 8;
        MsupA = endA === 'continuous' ? TABLE312.firstInteriorSup * F * lx : 0;
        MsupB = endB === 'continuous' ? TABLE312.firstInteriorSup * F * lx : 0;
        VA = 0.5 * F; VB = 0.5 * F;
        notes.push(condNote + ' Conditions do NOT hold — designed as a simply supported strip (wl²/8) with support steel at the continuous edges (0.086·F·L).');
      }
      var Msup = Math.max(MsupA, MsupB);
      moments = { mxMid: r3(Mmid), mxSup: r3(Msup), myMid: 0, mySup: null, Vmax: r3(Math.max(VA, VB)) };
      positions.xMid = designSlabPosition(Mmid, h, fcu, fy, coverMm, 0, override && override.xBars);
      positions.yMid = designSlabPosition(0, h, fcu, fy, coverMm, positions.xMid.bars ? positions.xMid.bars.dia : 10, override && override.yBars);
      // Distribution steel in the long direction is the minimum steel
      // (the yMid position is designed for M = 0, so As,min governs).
      positions.yMid.M = 0;
      positions.xSup = Msup > 0.5 ? designSlabPosition(Msup, h, fcu, fy, coverMm, 0, override && override.topXBars) : null;
      positions.ySup = null;
      var Vmax = Math.max(VA, VB);
      var vcX = shearVc(positions.xMid.AsProv, 1000, positions.xMid.d, fcu);
      var vX = Vmax * 1000 / (1000 * positions.xMid.d);
      shear = { V: r3(Vmax), v: r3(vX), vc: vcX.vc, ratio: r3(vX / vcX.vc), steps: vcX.steps, dir: 'short span' };
      basic = (endA === 'continuous' || endB === 'continuous') && condOk ? 26 : 20;
      deflection = slabDeflection(lx * 1000, positions.xMid.d, Mmid, positions.xMid.AsReq || 0, positions.xMid.AsProv, fy, basic);
      torsion = [];
      notes.push('One-way panel — no torsion steel (cl. 3.5.3.6 is for two-way restrained panels).');
    } else {
      method = table === '3.13' ? 'two-way, simply supported (Table 3.13)' : 'two-way, restrained (Table 3.14 — ' + caseLabel.toLowerCase() + ')';
      var a = table313(ratio);
      var bSxMid, bSxSup, bSyMid, bSySup;
      if (table === '3.13') {
        bSxMid = a.sx; bSxSup = null; bSyMid = a.sy; bSySup = null;
        basic = 20;
      } else if (caseKey === 'irregular') {
        // Conservative envelope over the whole Table 3.14 + Table 3.13.
        var envSxMid = 0, envSxSup = 0, envSyMid = 0, envSySup = 0;
        Object.keys(TABLE314).forEach(function (k) {
          var c = TABLE314[k];
          envSxMid = Math.max(envSxMid, interpSlab(c.sxMid, ratio));
          if (c.sxSup) envSxSup = Math.max(envSxSup, interpSlab(c.sxSup, ratio));
          envSyMid = Math.max(envSyMid, c.syMid);
          if (c.sySup != null) envSySup = Math.max(envSySup, c.sySup);
        });
        bSxMid = Math.max(a.sx, envSxMid); bSxSup = envSxSup;
        bSyMid = Math.max(a.sy, envSyMid); bSySup = envSySup;
        basic = 26;
      } else {
        var c314 = TABLE314[caseKey];
        bSxMid = interpSlab(c314.sxMid, ratio);
        bSxSup = c314.sxSup ? interpSlab(c314.sxSup, ratio) : null;
        bSyMid = c314.syMid; bSySup = c314.sySup;
        basic = 26;
      }
      var msxMid = bSxMid * n * lx2;
      var msxSup = (contLong > 0 && bSxSup != null) ? bSxSup * n * lx2 : null;
      var msyMid = bSyMid * n * lx2;
      var msySup = (contShort > 0 && bSySup != null) ? bSySup * n * lx2 : null;
      moments = { mxMid: r3(msxMid), mxSup: msxSup == null ? null : r3(msxSup), myMid: r3(msyMid), mySup: msySup == null ? null : r3(msySup), betaSxMid: r3(bSxMid), betaSxSup: bSxSup == null ? null : r3(bSxSup), betaSyMid: r3(bSyMid), betaSySup: bSySup };
      positions.xMid = designSlabPosition(msxMid, h, fcu, fy, coverMm, 0, override && override.xBars);
      positions.yMid = designSlabPosition(msyMid, h, fcu, fy, coverMm, positions.xMid.bars ? positions.xMid.bars.dia : 10, override && override.yBars);
      positions.xSup = msxSup != null && msxSup > 0.5 ? designSlabPosition(msxSup, h, fcu, fy, coverMm, 0, override && override.topXBars) : null;
      positions.ySup = msySup != null && msySup > 0.5 ? designSlabPosition(msySup, h, fcu, fy, coverMm, positions.xSup && positions.xSup.bars ? positions.xSup.bars.dia : (positions.xMid.bars ? positions.xMid.bars.dia : 10), override && override.topYBars) : null;
      // Shear — Table 3.15, worst edge: vs = βv·n·lx, v = vs/(b·d)
      // against vc (Table 3.8) with NO shear reinforcement in slabs.
      var worstV = null;
      edges.forEach(function (e) {
        var betaV = null, dDir = 0, asDir = 0;
        if (table === '3.13') {
          // Simply supported: no Table 3.15 case — the yield-line peak
          // 0.5·n·lx at the middle of the edge (stated, not a table value).
          betaV = 0.5;
        } else if (caseKey === 'irregular') {
          var env = { vxCont: 0, vxDisc: 0, vyCont: 0, vyDisc: 0 };
          Object.keys(TABLE315).forEach(function (k) {
            var t = TABLE315[k];
            if (t.vxCont) env.vxCont = Math.max(env.vxCont, interpSlab(t.vxCont, ratio));
            if (t.vxDisc) env.vxDisc = Math.max(env.vxDisc, interpSlab(t.vxDisc, ratio));
            if (t.vyCont != null) env.vyCont = Math.max(env.vyCont, t.vyCont);
            if (t.vyDisc != null) env.vyDisc = Math.max(env.vyDisc, t.vyDisc);
          });
          betaV = e.isLong ? (e.discontinuous ? env.vxDisc : env.vxCont) : (e.discontinuous ? env.vyDisc : env.vyCont);
        } else {
          var t315 = TABLE315[caseKey];
          if (e.isLong) betaV = e.discontinuous ? (t315.vxDisc ? interpSlab(t315.vxDisc, ratio) : null) : (t315.vxCont ? interpSlab(t315.vxCont, ratio) : null);
          else betaV = e.discontinuous ? t315.vyDisc : t315.vyCont;
        }
        if (betaV == null) return;
        if (e.isLong) { dDir = positions.xMid.d; asDir = positions.xMid.AsProv; }
        else { dDir = positions.yMid.d; asDir = positions.yMid.AsProv; }
        var vs = betaV * n * lx; // kN/m
        var vv = vs * 1000 / (1000 * dDir);
        var vcRes = shearVc(asDir, 1000, dDir, fcu);
        var cand = { edge: e.index, betaV: r3(betaV), V: r3(vs), v: r3(vv), vc: vcRes.vc, ratio: r3(vv / vcRes.vc), steps: vcRes.steps, dir: e.isLong ? 'long edge (short-span steel)' : 'short edge (long-span steel)' };
        if (!worstV || cand.ratio > worstV.ratio) worstV = cand;
      });
      shear = worstV || { V: 0, v: 0, vc: 0, ratio: 0, steps: [], dir: '—' };
      deflection = slabDeflection(lx * 1000, positions.xMid.d, msxMid, positions.xMid.AsReq || 0, positions.xMid.AsProv, fy, basic);
      // Torsion steel at discontinuous corners (cl. 3.5.3.6): top +
      // bottom mats each way, extend lx/5 from the edges. Both edges
      // discontinuous: 3/4 of the max midspan steel in each of the four
      // layers (at least As,min). One edge discontinuous: half that
      // (3/8 of the max midspan steel — the published worked examples
      // do NOT floor the half figure at As,min). None where both edges
      // are continuous. Table 3.13 panels have free corners — no
      // torsion steel.
      var maxMidAsReq = Math.max(positions.xMid.AsReq || 0, positions.yMid.AsReq || 0);
      var minSteel = (fy < 460 ? 0.0024 : 0.0013) * 1000 * h;
      if (table === '3.14') {
        var corners = panel.corners || [];
        corners.forEach(function (corner, ci) {
          var prev = edges[(ci - 1 + edges.length) % edges.length];
          var next = edges[ci % edges.length];
          var discCount = (prev && prev.discontinuous ? 1 : 0) + (next && next.discontinuous ? 1 : 0);
          if (discCount === 0) return;
          var AsReq = discCount === 2 ? Math.max(0.75 * maxMidAsReq, minSteel) : 0.375 * maxMidAsReq;
          var tBars = pickSlabBars(AsReq, positions.yMid.d);
          torsion.push({
            corner: ci + 1, at: [r2(corner[0]), r2(corner[1])], discontinuousEdges: discCount,
            AsReq: r1(AsReq), bars: tBars, AsProv: tBars ? tBars.area : 0,
            extentMm: Math.round(lx * 1000 / 5),
            label: discCount === 2 ? 'both edges discontinuous — 3/4 of the max midspan steel' : 'one edge discontinuous — half of that'
          });
        });
      } else {
        notes.push('Table 3.13 panel — corners free to lift, so no torsion steel (cl. 3.5.3.6 is for restrained panels).');
      }
    }
    // ---- checks ----
    function flexCheck(id, label, pos, clause) {
      if (!pos) return;
      pushCheck(id, label, 'As,req = ' + (pos.AsReq == null ? '—' : r1(pos.AsReq) + ' mm²/m'), 'provided ' + r1(pos.AsProv) + ' mm²/m' + (pos.bars ? ' (H' + pos.bars.dia + ' @ ' + pos.bars.spacing + ')' : ' (no bars fit)'),
        pos.flexureRatio, !!pos.bars && pos.flexureRatio <= 1 && !pos.compressionRequired, clause, pos.steps,
        pos.compressionRequired ? 'K = ' + pos.K + ' > 0.156 — compression steel required and not provided in slabs; deepen the slab' :
        (!pos.bars ? 'no bar arrangement fits the required steel ' + (pos.AsReq == null ? '' : r1(pos.AsReq) + ' mm²/m') + ' — deepen the slab or use larger bars' :
        (pos.flexureRatio > 1 ? 'needs ' + r1(pos.AsReq) + ' mm²/m but the chosen bars provide ' + r1(pos.AsProv) + ' mm²/m' : null)));
    }
    flexCheck('flex-x-mid', 'Flexure — short span, midspan (bottom)', positions.xMid, 'BS 8110 3.4.4');
    flexCheck('flex-y-mid', 'Flexure — long span, midspan (bottom)', positions.yMid, 'BS 8110 3.4.4');
    if (positions.xSup) flexCheck('flex-x-sup', 'Flexure — short span, support (top)', positions.xSup, 'BS 8110 3.4.4');
    if (positions.ySup) flexCheck('flex-y-sup', 'Flexure — long span, support (top)', positions.ySup, 'BS 8110 3.4.4');
    var kMax = Math.max.apply(null, [positions.xMid, positions.yMid, positions.xSup, positions.ySup].filter(function (p) { return p; }).map(function (p) { return p.K; }));
    pushCheck('compression', 'Singly reinforced (K ≤ 0.156)', 'K = ' + r3(kMax), '≤ 0.156', kMax / 0.156, kMax <= 0.156, 'BS 8110 3.4.4.4', positions.xMid.steps,
      kMax > 0.156 ? 'K = ' + r3(kMax) + ' exceeds the singly-reinforced limit 0.156 — compression steel would be required; slabs are not designed with compression steel, deepen the slab' : null);
    pushCheck('shear', 'Shear (worst edge — ' + shear.dir + ')', 'v = ' + r3(shear.v) + ' N/mm² (V = ' + r3(shear.V) + ' kN/m)', 'vc = ' + r3(shear.vc) + ' N/mm²', shear.ratio, shear.ratio <= 1, 'BS 8110 3.4.5 / Table 3.8' + (table === '3.13' ? ' (Table 3.15 does not apply — yield-line peak 0.5·n·lx used)' : ' / Table 3.15'), shear.steps,
      shear.ratio > 1 ? 'shear stress ' + r3(shear.v) + ' N/mm² exceeds vc ' + r3(shear.vc) + ' N/mm² — no shear reinforcement in slabs; thicken the slab' : null);
    pushCheck('deflection', 'Deflection (span/effective-depth)', 'L/d = ' + r2(deflection.actual), 'allowable ' + r2(deflection.allowable) + ' (basic ' + deflection.basic + ' × MF ' + r3(deflection.mfTension) + ')', deflection.ratio, deflection.ratio <= 1, 'BS 8110 3.4.6 / Tables 3.9–3.10', deflection.steps,
      deflection.ratio > 1 ? 'L/d = ' + r2(deflection.actual) + ' exceeds the allowable ' + r2(deflection.allowable) + ' — the slab will deflect too much' : null);
    [ ['xMid', 'short-span midspan'], ['yMid', 'long-span midspan'], ['xSup', 'short-span support'], ['ySup', 'long-span support'] ].forEach(function (pair) {
      var pos = positions[pair[0]];
      if (!pos) return;
      pushCheck('min-steel-' + pair[0], 'Minimum steel — ' + pair[1], 'As,min = ' + r1(pos.minSteel) + ' mm²/m', 'provided ' + r1(pos.AsProv) + ' mm²/m', pos.AsProv > 0 ? pos.minSteel / pos.AsProv : 99, pos.AsProv >= pos.minSteel, 'BS 8110 Table 3.25', pos.steps,
        pos.AsProv < pos.minSteel ? 'provided steel ' + r1(pos.AsProv) + ' mm²/m is below the Table 3.25 minimum ' + r1(pos.minSteel) + ' mm²/m' : null);
      pushCheck('spacing-' + pair[0], 'Bar spacing — ' + pair[1], 'spacing ' + (pos.bars ? pos.bars.spacing + ' mm' : '—'), 'maximum ' + pos.maxSpacing + ' mm (3d / 750 mm)', pos.bars ? pos.bars.spacing / pos.maxSpacing : 99, !!pos.bars && pos.bars.spacing <= pos.maxSpacing, 'BS 8110 3.12.11.2.7', pos.steps,
        pos.bars && pos.bars.spacing > pos.maxSpacing ? 'bar spacing ' + pos.bars.spacing + ' mm exceeds the maximum ' + pos.maxSpacing + ' mm' : null);
    });
    if (panel.type === 'one-way') {
      pushCheck('distribution', 'Distribution steel (long direction)', 'As,min = ' + r1(positions.yMid.minSteel) + ' mm²/m', 'provided ' + r1(positions.yMid.AsProv) + ' mm²/m (H' + (positions.yMid.bars ? positions.yMid.bars.dia : '—') + ' @ ' + (positions.yMid.bars ? positions.yMid.bars.spacing : '—') + ')', positions.yMid.AsProv > 0 ? positions.yMid.minSteel / positions.yMid.AsProv : 99, positions.yMid.AsProv >= positions.yMid.minSteel, 'BS 8110 Table 3.25', positions.yMid.steps,
        positions.yMid.AsProv < positions.yMid.minSteel ? 'distribution steel is below the Table 3.25 minimum' : null);
    }
    torsion.forEach(function (t) {
      pushCheck('torsion-' + t.corner, 'Torsion steel — corner ' + t.corner + ' (' + t.label + ')', 'As,req = ' + r1(t.AsReq) + ' mm²/m over ' + t.extentMm + ' mm', 'provided ' + r1(t.AsProv) + ' mm²/m' + (t.bars ? ' (H' + t.bars.dia + ' @ ' + t.bars.spacing + ')' : ' (no bars fit)'), t.AsProv > 0 ? t.AsReq / t.AsProv : 99, !!t.bars && t.AsProv >= t.AsReq, 'BS 8110 3.5.3.6', positions.xMid.steps,
        (!t.bars || t.AsProv < t.AsReq) ? 'torsion steel at corner ' + t.corner + ' needs ' + r1(t.AsReq) + ' mm²/m in each of the four layers' : null);
    });
    // At least 40% of the midspan steel extends to the supports: the
    // module does not curtail bottom bars, so the full midspan steel
    // runs to every support — stated as a check, not assumed silently.
    pushCheck('curtailment', 'Midspan steel to supports (≥ 40%)', 'bottom bars run the full panel (100%)', '≥ 40% of midspan steel', 0.4, true, 'BS 8110 3.12.10',
      [], null);
    if (!panel.rectangular) {
      pushCheck('shape', 'Panel shape', 'non-rectangular (' + (panel.corners || []).length + ' corners)', 'coefficients use bounding-box lx/ly', 0, true, 'BS 8110 Table 3.14 (rectangular panels)', [], null);
    }
    var pass = checks.every(function (c) { return c.result === 'pass'; });
    var failReasons = checks.filter(function (c) { return c.result === 'fail'; }).map(function (c) { return c.problem || c.label; });
    var gov = null;
    [ ['xMid', 'short-span midspan'], ['yMid', 'long-span midspan'], ['xSup', 'short-span support'], ['ySup', 'long-span support'] ].forEach(function (pair) {
      var pos = positions[pair[0]];
      if (pos && (!gov || pos.flexureRatio > gov.ratio)) gov = { key: pair[0], label: pair[1], ratio: pos.flexureRatio, bars: pos.bars };
    });
    var steps = [];
    Object.keys(positions).forEach(function (k) { if (positions[k]) steps = steps.concat(positions[k].steps); });
    steps = steps.concat(deflection.steps, shear.steps || []);
    return {
      id: panel.id, lx: r2(lx), ly: r2(ly), ratio: r2(ratio), type: panel.type,
      rectangular: !!panel.rectangular, table: table, tableReason: tableReason,
      caseKey: caseKey, caseLabel: caseLabel, method: method, n: r3(n),
      corners: panel.corners || [],
      gk: r3(ctx.gk), qk: ctx.qk, h: h, d: positions.xMid.d, dLong: positions.yMid.d,
      coverMm: coverMm, fcu: fcu, fy: fy,
      moments: moments, positions: positions, shear: shear, deflection: deflection,
      torsion: torsion, torsionExtentMm: torsion.length ? torsion[0].extentMm : Math.round(lx * 1000 / 5),
      edges: edges, notes: notes, checks: checks, pass: pass, failReasons: failReasons,
      worstRatio: r3(worstRatio), governingPosition: gov, steps: steps
    };
  }

  /* ---------- computeDesign: the whole Phase B run ---------- */
  function computeDesign(loads, layouts, project, designInput) {
    var settings = loads.settings;
    var prefs = (project && project.preferences) || {};
    var designSettings = normalizeDesignSettings((project && project.analysis && project.analysis.designSettings) || (designInput && designInput.settings));
    // Storey heights are per floor (per-floor override → project
    // height → layout height → 3.0 m default), resolved where they
    // are used — layoutHeightM / AN.resolveStoreyHeightM. There is
    // deliberately NO single project height copied into
    // designSettings here: a Stairs-page storeyHeightMm is an
    // explicit override for every flight, and copying the project
    // height into it would make it win over the per-floor heights
    // (the defect the 31 Dec fix introduced and this change removes).
    var overrides = ((project && project.analysis && project.analysis.designOverrides) || (designInput && designInput.overrides) || {});
    // Phase C floor-leak fix: drop any bare beam-id key (it changed the
    // beam on EVERY floor) and report the dropped ids.
    var normOv = normalizeBeamOverrides(overrides);
    overrides = normOv.overrides;
    var droppedBeamOverrides = normOv.dropped;
    var beamSize = Array.isArray(prefs.beamSize) ? prefs.beamSize : AN.STANDARDS.beamSizeMm;
    var colSize = Array.isArray(prefs.colSize) ? prefs.colSize : AN.STANDARDS.colSizeMm;
    // Phase H1 — analysis method, per project (default 'coefficients').
    var analysisMethod = designSettings.analysisMethod || 'coefficients';
    var baseFixity = designSettings.baseFixity || 'pinned';
    var cover = AN.coverFor(settings.exposure, settings.fcu);
    var coverMm = cover.permitted ? cover.coverMm : 25;
    var storeyHeightMm = 0;
    var beamSettings = {
      fcu: settings.fcu, fy: settings.fy, coverMm: coverMm,
      beamWidthMm: beamSize[0], beamDepthMm: beamSize[1],
      linkDiaMm: designSettings.linkDiaMm, maxBeamDepthMm: designSettings.maxBeamDepthMm
    };
    var n = layouts.length;
    var beams = []; // per-span member records
    var columns = []; // per-segment member records
    var lineAnalyses = [];
    var mustVerify = ['betaA'];
    if (analysisMethod === 'solver') mustVerify.push('frameSolverProta');
    if (!designSettings.braced) mustVerify.push('table320');
    var perFloor = [];
    for (var fi = 0; fi < n; fi++) {
      var layout = layouts[fi];
      var floorRec = loads.perFloor[fi] || { beams: [], columns: [] };
      var beamRowsById = {};
      (floorRec.beams || []).forEach(function (r) { beamRowsById[r.id] = r; });
      var heightM = layoutHeightM(settings, layout, fi);
      storeyHeightMm = heightM * 1000;
      var floorBeams = 0, floorBeamsPass = 0, floorCols = 0, floorColsPass = 0;
      var lines = AN.beamLines(layout.beams || []);
      lines.forEach(function (chain, li) {
        var horiz = AN.isHorizontal(chain[0]);
        var spans = spansFromBeamRows(chain, beamRowsById, horiz);
        var joints = lineJoints(chain, horiz);
        var analysis = null;
        var frameRes = null;
        if (analysisMethod === 'solver') {
          // Phase H1: the line as a 2D frame (beam spans + column
          // stubs), solved by the matrix-stiffness solver under
          // pattern loading. The governing moments feed designBeamLine
          // exactly as the coefficient / substitute-frame governing
          // values do — the same design checks run on them.
          frameRes = solveLineFrame(spans, joints, {
            floorIndex: fi, floorCount: n, layouts: layouts,
            storeyHeightM: heightM, storeyHeightAboveM: (fi + 1 < n) ? layoutHeightM(settings, layouts[fi + 1], fi + 1) : null, horizontal: horiz,
            beamB: beamSize[0], beamH: beamSize[1],
            colB: colSize[0], colH: colSize[1],
            fcu: settings.fcu, baseFixity: baseFixity
          });
          analysis = { cases: frameRes.cases, governing: frameRes.governing };
        } else {
          var coeff = coefficientsApply(spans);
          if (coeff.applies) analysis = { cases: null, governing: coefficientMoments(spans) };
          else analysis = solveContinuousBeam(spans);
        }
        lineAnalyses.push({ floorIndex: fi, horizontal: horiz, spans: spans, joints: joints, analysis: analysis, frame: frameRes, beamWidthMm: beamSize[0], beamDepthMm: beamSize[1] });
        // The whole line is designed at once (Table 3.5 needs the line's
        // spans); each span becomes its own member card. Overrides are
        // looked up floor-qualified (floorIndex:beamId) and reduced to a
        // bare-id map ONLY for this line — designBeamLine indexes its
        // spans by bare id within one line, and a line never crosses a
        // floor, so the bare ids are unambiguous here.
        var ovMap = {};
        spans.forEach(function (sp) {
          var ovLine = (overrides.beams && overrides.beams[fi + ':' + sp.beamId]) || null;
          if (ovLine) ovMap[sp.beamId] = ovLine;
        });
        var lineDesign = designBeamLine(spans, beamSettings, ovMap, analysisMethod === 'solver' ? analysis : null);
        lineDesign.spans.forEach(function (spanDesign, si) {
          var sp = spans[si];
          var ov = (overrides.beams && overrides.beams[fi + ':' + sp.beamId]) || null;
          var accepted = ov && ov.accepted;
          beams.push({
            kind: 'beam', id: sp.beamId, floorIndex: fi, spanIndex: si, lineIndex: li,
            L: sp.L, x1: sp.x1, y1: sp.y1, x2: sp.x2, y2: sp.y2, horizontal: horiz,
            b: spanDesign.b, h: spanDesign.h, method: lineDesign.method, methodReasons: lineDesign.methodReasons,
            design: spanDesign, pass: spanDesign.pass || !!accepted, accepted: accepted || null,
            override: ov || null, transfer: false
          });
          floorBeams++; if (spanDesign.pass || accepted) floorBeamsPass++;
        });
      });
      perFloor.push({ floorIndex: fi, beams: floorBeams, beamsPass: floorBeamsPass, columns: 0, columnsPass: 0 });
    }
    // Column moments from the substitute frame (all floors' lines) —
    // or, with the solver method, straight from the solved line frames
    // (the stub moments ARE the column moments there).
    // Column-stub stiffness uses each storey's own height (4EI/H
    // with H = that storey's height): the stub below a joint on
    // floor fi is the segment of floor fi, the stub above is the
    // segment of floor fi+1. A single height (previously the max
    // over floors) is wrong the moment one floor is taller than
    // the others.
    var storeyHeightsMm = [];
    for (var f2 = 0; f2 < n; f2++) storeyHeightsMm.push(layoutHeightM(settings, layouts[f2] || {}, f2) * 1000);
    var colMoments = analysisMethod === 'solver'
      ? solverColumnMoments(lineAnalyses, layouts)
      : columnMoments(lineAnalyses, layouts, storeyHeightsMm, settings.fcu);
    // End conditions per axis at each joint.
    function beamsAtJoint(fi, x, y, horiz) {
      if (fi < 0 || fi >= n || !layouts[fi]) return 0;
      var count = 0;
      (layouts[fi].beams || []).forEach(function (b) {
        if (AN.isHorizontal(b) !== horiz) return;
        var d = Math.min(Math.hypot(b.x1 - x, b.y1 - y), Math.hypot(b.x2 - x, b.y2 - y));
        if (d <= 0.15) count++;
      });
      return count;
    }
    function endCond(fi, x, y, axis, where) {
      // where: 'bottom' (level fi) or 'top' (level fi+1).
      var floorBelow = where === 'bottom' ? fi - 1 : fi;
      if (where === 'bottom' && fi === 0) return 3; // footing — no moment restraint
      if (where === 'top' && fi === n - 1) return 3; // top of the top floor — no beams above
      var horiz = axis === 'My'; // My comes from x-direction (horizontal) lines
      var count = beamsAtJoint(floorBelow, x, y, horiz);
      if (count === 0) return 3;
      var dim = axis === 'x' ? colSize[1] : colSize[0]; // dimension in the plane of bending
      return beamSize[1] >= dim ? 1 : 2;
    }
    for (var fi2 = 0; fi2 < n; fi2++) {
      var layout2 = layouts[fi2];
      var heightM2 = layoutHeightM(settings, layout2, fi2);
      (layout2.columns || []).forEach(function (c) {
        // The design load for the segment on floor fi2 is the takedown
        // row for THAT floor at this position: the row accumulates "all
        // floors above + this floor", i.e. the load at the BOTTOM of the
        // segment (what it delivers to the segment below / the footing).
        // Match by POSITION (same 0.15 m tolerance as the takedown's
        // stack match): ids repeat across floors and a stacked column
        // above can carry a different id from the one below it.
        var rowFi = fi2;
        var srcRow = null;
        (loads.perFloor[rowFi].columns || []).forEach(function (r) {
          if (Math.abs(r.x - c.x) < 0.15 && Math.abs(r.y - c.y) < 0.15) srcRow = r;
        });
        if (!srcRow) return;
        var key = fi2 + ':' + r2(c.x) + ',' + r2(c.y);
        var m = colMoments[key] || { Mx: { top: 0, bottom: 0 }, My: { top: 0, bottom: 0 } };
        var seg = {
          floorIndex: fi2, colId: c.id, x: c.x, y: c.y,
          N_kN: (srcRow.ultimateLoadReduced && srcRow.ultimateLoadReduced.value) || 0,
          N_unred_kN: (srcRow.ultimateLoad && srcRow.ultimateLoad.value) || 0,
          storeyHeightMm: heightM2 * 1000, beamDepthMm: beamSize[1],
          bMm: colSize[0], hMm: colSize[1],
          endConds: {
            x: [endCond(fi2, c.x, c.y, 'x', 'bottom'), endCond(fi2, c.x, c.y, 'x', 'top')],
            y: [endCond(fi2, c.x, c.y, 'y', 'bottom'), endCond(fi2, c.x, c.y, 'y', 'top')]
          }
        };
        var ov = (overrides.columns && overrides.columns[fi2 + ':' + c.id]) || null;
        var colSettings = {
          fcu: settings.fcu, fy: settings.fy, coverMm: coverMm,
          linkDiaMm: designSettings.linkDiaMm, braced: designSettings.braced
        };
        var design = designColumn(seg, { x: { bottom: m.Mx.bottom, top: m.Mx.top }, y: { bottom: m.My.bottom, top: m.My.top } }, colSettings, ov);
        var accepted = ov && ov.accepted;
        design.mustVerify.forEach(function (mv) { if (mustVerify.indexOf(mv) === -1) mustVerify.push(mv); });
        columns.push({
          kind: 'column', id: c.id, floorIndex: fi2, x: c.x, y: c.y,
          method: analysisMethod === 'solver' ? 'solver' : 'substitute-frame',
          design: design, pass: design.pass || !!accepted, accepted: accepted || null,
          override: ov || null, segmentLoadRow: rowFi
        });
        perFloor[fi2].columns++; if (design.pass || accepted) perFloor[fi2].columnsPass++;
      });
    }
    // Slabs (Phase C, spec §5.3): one member card per Phase A panel.
    // Ground-bearing ground-floor panels are NOT designed as suspended
    // slabs (they bear on the ground — Phase A convention). Panels whose
    // imposed load is missing, and rooms with no beam-closed panel, are
    // listed as undesigned with the reason, never guessed.
    var slabs = [];
    var unresolvedSlabs = [];
    var slabsGroundBearing = 0;
    var slabsUndesigned = 0;
    for (var fi3 = 0; fi3 < n; fi3++) {
      var floorRec3 = loads.perFloor[fi3] || { panels: [], unresolvedRooms: [] };
      var floorSlabs = 0, floorSlabsPass = 0;
      (floorRec3.panels || []).forEach(function (panel) {
        var key3 = fi3 + ':' + panel.id;
        var ov3 = (overrides.slabs && overrides.slabs[key3]) || null;
        if (panel.groundBearing) {
          slabsGroundBearing++;
          slabs.push({ kind: 'slab', id: panel.id, floorIndex: fi3, roomName: panel.roomName, use: panel.use, groundBearing: true, undesigned: false, design: null, pass: null, accepted: null, override: ov3 || null, reason: 'Ground-bearing slab — it bears on the ground, not on beams, so it is not designed as a suspended slab.' });
          return;
        }
        if (panel.qk == null) {
          slabsUndesigned++;
          var recQ = { kind: 'slab', id: panel.id, floorIndex: fi3, roomName: panel.roomName, use: panel.use, groundBearing: false, undesigned: true, design: null, pass: false, accepted: null, override: ov3 || null, reason: 'No imposed load value for the room use (' + (panel.use || 'unknown') + ') — the panel cannot be designed without it.' };
          slabs.push(recQ); unresolvedSlabs.push(recQ);
          return;
        }
        // Designed intensity: the panel ultimate load per m², INCLUDING
        // wall-on-slab and stair extras (Phase A adds them into
        // loadUltimate). A slab carries the loads of the floor above it
        // (Phase A, 31 Dec 2026): the top-floor slab IS the roof slab,
        // so it is designed for roof loads (self-weight + build-up +
        // roof imposed), and the z=3 ceiling panels for first-floor loads.
        var nSlab = (panel.loadUltimate && panel.loadUltimate.value != null) ? panel.loadUltimate.value / panel.area : 1.4 * panel.gk.value + 1.6 * panel.qk;
        var ctx3 = { n: nSlab, gk: panel.gk.value, qk: panel.qk, h: settings.slabThicknessMm, fcu: settings.fcu, fy: settings.fy, coverMm: coverMm };
        var design3 = designSlabPanel(panel, ctx3, ov3);
        var accepted3 = ov3 && ov3.accepted;
        slabs.push({ kind: 'slab', id: panel.id, floorIndex: fi3, roomName: panel.roomName, use: panel.use, groundBearing: false, undesigned: false, design: design3, pass: design3.pass || !!accepted3, accepted: accepted3 || null, override: ov3 || null, reason: null });
        floorSlabs++; if (design3.pass || accepted3) floorSlabsPass++;
      });
      (floorRec3.unresolvedRooms || []).forEach(function (r) {
        slabsUndesigned++;
        var recR = { kind: 'slab', id: 'room:' + (r.name || '?'), floorIndex: fi3, roomName: r.name, use: null, groundBearing: false, undesigned: true, design: null, pass: false, accepted: null, override: null, reason: r.reason || 'Unresolved room — no beam-closed panel could be found; check the plan.' };
        slabs.push(recR); unresolvedSlabs.push(recR);
      });
      perFloor[fi3].slabs = floorSlabs; perFloor[fi3].slabsPass = floorSlabsPass;
    }
    // Stairs (Phase E, spec §5.5): one member card per flight per
    // floor. Blocked until the engineer enters the storey height —
    // the DWG is 2D plans, so no floor-to-floor height can be read
    // from it. The 19-column transfer proposal is NOT assumed
    // accepted anywhere here.
    var stairResult = designStairs(loads, layouts, project, designSettings, overrides);
    var stairs = stairResult.stairs;
    stairResult.perFloor.forEach(function (pf) {
      if (perFloor[pf.floorIndex]) { perFloor[pf.floorIndex].stairs = pf.stairs; perFloor[pf.floorIndex].stairsPass = pf.stairsPass; }
    });
    if (stairResult.count > 0) {
      if (mustVerify.indexOf('stairEnhancement115') === -1) mustVerify.push('stairEnhancement115');
      if (mustVerify.indexOf('stairTransverseLanding') === -1) mustVerify.push('stairTransverseLanding');
    }
    // Roof (Phase F, spec §5.6): timber truss (default) or concrete
    // slab — only the chosen option is designed and shown. The
    // 19-column transfer proposal is NOT assumed accepted anywhere
    // here, and the roof does not change the Phase A takedown.
    var roofResult = designRoof(loads, layouts, project, designSettings, overrides);
    if (roofResult.type === 'timber' && !roofResult.blocked) {
      if (mustVerify.indexOf('bs5268Withdrawn') === -1) mustVerify.push('bs5268Withdrawn');
      if (mustVerify.indexOf('trussJoints') === -1) mustVerify.push('trussJoints');
    }
    // Transfer beams + resolution.
    var transferBeams = designTransferBeams(loads, layouts, designSettings, prefs, (overrides.transfers || {}));
    var resolution = resolveTransferLoads(loads, transferBeams);
    // Pad footings (Phase D, spec §5.4) for every ground column, then
    // the transfer-column proposal (a new ground column + pad under
    // each unresolved transfer point — a PROPOSAL, applied only by
    // recorded acceptance, never silently).
    var footingSummary = designFootings(loads, layouts, columns, designSettings, overrides, null);
    var decisions = ((project && project.analysis && project.analysis.transferProposal && project.analysis.transferProposal.decisions) || (designInput && designInput.transferDecisions) || {});
    var transferProposal = designTransferColumns(loads, layouts, transferBeams, designSettings, prefs, overrides, decisions);
    // Accepted proposal footings join the overlap check (they are real
    // pads once accepted).
    if (!footingSummary.blocked) {
      var acceptedFs = [];
      transferProposal.points.forEach(function (p) { if (p.status === 'accepted' && p.footing) acceptedFs.push(p.footing); });
      var allForOverlap = footingSummary.footings.concat(acceptedFs);
      footingSummary.overlapPairs = checkFootingOverlaps(allForOverlap);
      footingSummary.overlapCount = footingSummary.overlapPairs.length;
    }
    if (!footingSummary.blocked || transferProposal.totalCount > 0) {
      if (mustVerify.indexOf('corner125') === -1) mustVerify.push('corner125');
      if (mustVerify.indexOf('shearEnhancement') === -1) mustVerify.push('shearEnhancement');
    }
    // Worst members, worst first.
    function worstOf(list) {
      return list.slice().sort(function (a, b) {
        return (b.design.worstRatio || 0) - (a.design.worstRatio || 0);
      });
    }
    var beamsPass = beams.filter(function (b) { return b.pass; }).length;
    var colsPass = columns.filter(function (c) { return c.pass; }).length;
    var designedSlabs = slabs.filter(function (s) { return !s.groundBearing && !s.undesigned; });
    var slabsPass = designedSlabs.filter(function (s) { return s.pass; }).length;
    var summary = {
      beams: beams.length, beamsPass: beamsPass, beamsFail: beams.length - beamsPass,
      columns: columns.length, columnsPass: colsPass, columnsFail: columns.length - colsPass,
      slabs: designedSlabs.length, slabsPass: slabsPass, slabsFail: designedSlabs.length - slabsPass,
      slabsGroundBearing: slabsGroundBearing, slabsUndesigned: slabsUndesigned,
      transferBeams: transferBeams.length,
      transferPass: transferBeams.filter(function (t) { return t.status === 'pass'; }).length,
      transferFail: transferBeams.filter(function (t) { return t.status === 'fail'; }).length,
      transferNoGeometry: transferBeams.filter(function (t) { return t.status === 'no-geometry'; }).length,
      resolvedCount: resolution.resolvedCount, unresolvedCount: resolution.unresolvedCount,
      footings: footingSummary.count, footingsPass: footingSummary.passCount, footingsFail: footingSummary.failCount,
      footingsBlocked: footingSummary.blocked, footingsOverlap: footingSummary.overlapCount,
      transferProposal: transferProposal.totalCount,
      transferProposalAccepted: transferProposal.acceptedCount,
      transferProposalRejected: transferProposal.rejectedCount,
      stairs: stairResult.designedCount, stairsPass: stairResult.passCount, stairsFail: stairResult.failCount,
      stairsBlocked: stairResult.blocked, stairsUndesigned: stairResult.undesignedCount,
      stairsHeightMm: stairResult.storeyHeightMm, stairsHeightMmByFloor: stairResult.storeyHeightMmByFloor || [], stairsWaistMm: stairResult.waistMm,
      roofType: roofResult.type, roofBlocked: roofResult.blocked,
      roofSpanM: roofResult.spanM, roofPitchDeg: roofResult.pitchDeg,
      roofTrussType: roofResult.trussType || null, roofTrussCount: roofResult.count || 0,
      roofMembers: (roofResult.members || []).length, roofPass: roofResult.passCount || 0, roofFail: roofResult.failCount || 0,
      roofPurlins: (roofResult.purlins || []).length, roofPurlinPass: roofResult.purlinPassCount || 0,
      roofSlabs: (roofResult.slabs || []).length, roofSlabsPass: (roofResult.type === 'slab' ? roofResult.passCount : 0) || 0,
      roofWorstRatio: roofResult.worstRatio || 0,
      worstRoof: roofResult.worst || [],
      perFloor: perFloor,
      worstStairs: stairResult.worst,
      worstBeams: worstOf(beams).slice(0, 5).map(function (b) { return { id: b.id, floorIndex: b.floorIndex, ratio: b.design.worstRatio, reasons: b.design.failReasons }; }),
      worstColumns: worstOf(columns).slice(0, 5).map(function (c) { return { id: c.id, floorIndex: c.floorIndex, ratio: c.design.worstRatio, reasons: c.design.failReasons }; }),
      worstSlabs: worstOf(designedSlabs).slice(0, 5).map(function (s) { return { id: s.id, floorIndex: s.floorIndex, ratio: s.design.worstRatio, reasons: s.design.failReasons }; }),
      worstFootings: footingSummary.worst
    };
    // Phase H3 — non-ordinary members + lateral (js/lateral.js).
    // Resolved lazily at call time (same pattern as the solver): the
    // lateral module is optional, so a missing lateral.js is a loud
    // null h3, never a silent skip of the H3 checks.
    var h3 = null;
    try {
      var LAT = null;
      if (typeof require !== 'undefined') {
        try { LAT = require('./lateral.js'); } catch (e) { LAT = null; }
      }
      if (!LAT && root.A2S && root.A2S.lateral) LAT = root.A2S.lateral;
      if (LAT && LAT.computeH3) {
        // The H3 module needs the assembled design (footings,
        // transfer beams, summary, settings) — build the result
        // first, then let it attach its own section.
        var resultSoFar = {
          settings: designSettings, coverMm: coverMm, coverPermitted: cover.permitted,
          beams: beams, columns: columns, slabs: slabs, transferBeams: transferBeams,
          stairs: stairResult, roof: roofResult,
          unresolvedSlabs: unresolvedSlabs, droppedBeamOverrides: droppedBeamOverrides,
          slabThicknessMm: settings.slabThicknessMm,
          resolution: resolution, summary: summary,
          footings: footingSummary, transferProposal: transferProposal,
          mustVerify: mustVerify.map(function (k) { return { key: k, note: MUST_VERIFY[k] }; }),
          windNote: 'Column moments are gravity-only. Wind moments are not included: no wind speed has been entered (Phase A wind gate) — wind is a Phase H frame check, and no wind speed may be invented.'
        };
        h3 = LAT.computeH3(loads, layouts, resultSoFar, project);
        resultSoFar.h3 = h3;
        // H3 must-verify keys join the design's own list (no duplicates).
        (h3.mustVerify || []).forEach(function (e) {
          if (mustVerify.indexOf(e.key) < 0) {
            mustVerify.push(e.key);
            resultSoFar.mustVerify.push({ key: e.key, note: e.note });
          }
        });
        // H3 counts in the summary.
        summary.h3Combined = h3.combinedFootings.length;
        summary.h3Raft = h3.rafts.length;
        summary.h3PileCaps = h3.pileCaps.length;
        summary.h3ShearWalls = h3.shearWalls.length;
        summary.h3LateralBlocked = !!(h3.lateral && h3.lateral.blocked);
        summary.h3FootingsByType = h3.footingsByType;
        return resultSoFar;
      }
    } catch (e) {
      h3 = null;
    }
    return {
      settings: designSettings, coverMm: coverMm, coverPermitted: cover.permitted,
      beams: beams, columns: columns, slabs: slabs, transferBeams: transferBeams,
      stairs: stairResult, roof: roofResult,
      unresolvedSlabs: unresolvedSlabs, droppedBeamOverrides: droppedBeamOverrides,
      slabThicknessMm: settings.slabThicknessMm,
      resolution: resolution, summary: summary,
      footings: footingSummary, transferProposal: transferProposal,
      mustVerify: mustVerify.map(function (k) { return { key: k, note: MUST_VERIFY[k] }; }),
      windNote: 'Column moments are gravity-only. Wind moments are not included: no wind speed has been entered (Phase A wind gate) — wind is a Phase H frame check, and no wind speed may be invented.',
      h3: h3
    };
  }

  // Pad footing design for every ground-floor column (spec §5.4).
  // The design moments come from the Phase B column design of the
  // GROUND segment at the same position (0.15 m match): a ground
  // column's bottom design moment is the moment at the footing. If no
  // ground segment was designed at a position, the footing is designed
  // with zero moments (axial only, stated on the card). Blocked when
  // no bearing pressure is entered (bearingStatus) — the footings
  // list comes back empty with the reason.
  function designFootings(loads, layouts, columns, designSettings, overrides, acceptedProposalFootings) {
    var bearing = bearingStatus(designSettings);
    if (bearing.blocked) {
      return { footings: [], blocked: true, blockedReason: bearing.message, bearing: bearing,
        count: 0, passCount: 0, failCount: 0, overlapPairs: [], worst: [], totals: null };
    }
    var ctx = {
      bearing: bearing, fcu: loads.settings.fcu, fy: loads.settings.fy,
      coverMm: designSettings.footingCoverMm || 40,
      linkDiaMm: designSettings.linkDiaMm || 8,
      maxFootingSizeMm: designSettings.maxFootingSizeMm || 4000,
      maxFootingDepthMm: designSettings.maxFootingDepthMm || 900,
      unitWeight: loads.settings.unitWeight || 24
    };
    var groundRows = (loads.perFloor[0] && loads.perFloor[0].columns) || [];
    var footings = [];
    groundRows.forEach(function (row) {
      var colOv = (overrides && overrides.footings && overrides.footings[row.id]) || null;
      // Ground-column design at this position (Phase B), for moments.
      var seg = null;
      (columns || []).forEach(function (c) {
        if (c.floorIndex === 0 && Math.abs(c.x - row.x) < 0.15 && Math.abs(c.y - row.y) < 0.15) seg = c;
      });
      var MxUlt = 0, MyUlt = 0;
      if (seg && seg.design && seg.design.designM) {
        // The moment at the BOTTOM of the ground segment is the moment
        // at the footing (the design moment at the base).
        MxUlt = Math.abs(seg.design.designM.x.bottom || 0) >= Math.abs(seg.design.designM.x.top || 0)
          ? (seg.design.designM.x.bottom || 0) : (seg.design.designM.x.top || 0);
        MyUlt = Math.abs(seg.design.designM.y.bottom || 0) >= Math.abs(seg.design.designM.y.top || 0)
          ? (seg.design.designM.y.bottom || 0) : (seg.design.designM.y.top || 0);
      }
      var colSize = seg && seg.design ? [seg.design.b, seg.design.h] : ([(row.colB || 225), (row.colH || 225)]);
      footings.push(designFooting({
        id: row.id, x: row.x, y: row.y, colB: colSize[0], colH: colSize[1],
        serviceN: (row.serviceLoad && row.serviceLoad.value) || 0,
        ultN: (row.ultimateLoad && row.ultimateLoad.value) || 0,
        ultNRed: (row.ultimateLoadReduced && row.ultimateLoadReduced.value) || 0,
        MxUlt: MxUlt, MyUlt: MyUlt
      }, ctx, colOv));
    });
    // Accepted proposed footings join the plan for the overlap check
    // (they are real pads once accepted).
    var allForOverlap = footings.concat(acceptedProposalFootings || []);
    var overlapPairs = checkFootingOverlaps(allForOverlap);
    var passCount = footings.filter(function (f) { return f.pass; }).length;
    var worst = footings.slice().sort(function (a, b) { return (b.worstRatio || 0) - (a.worstRatio || 0); }).slice(0, 5)
      .map(function (f) { return { id: f.id, ratio: f.worstRatio, reasons: f.failReasons, L: f.L, B: f.B, h: f.h }; });
    // Footing totals: Phase A footing totals (ground columns) PLUS the
    // self-weight of the pads themselves (service) — the pads add
    // weight the footing itself carries. Reported as a separate line
    // so the Phase A totals stay untouched.
    var padWeight = 0;
    footings.forEach(function (f) { padWeight += f.selfWeight; });
    return {
      footings: footings, blocked: false, blockedReason: '', bearing: bearing,
      count: footings.length, passCount: passCount, failCount: footings.length - passCount,
      overlapPairs: overlapPairs, overlapCount: overlapPairs.length, worst: worst,
      totals: { padSelfWeightService: r3(padWeight),
        serviceWithPads: r3(loads.totals.footing.serviceTotal.value + padWeight) }
    };
  }

  /* ---------- stairs (Phase E, spec §5.5) ---------- */
  // Sources — analysis-factcheck.md, Phase E section:
  //   - knowledge.fppengineering.com half-turn staircase BS 8110
  //     worked example (effective span = flight + landing(s) +
  //     support/2; waist self-weight × √(R²+T²)/T; steps 0.5×R×24;
  //     M = wl²/8, V = wl/2; K/z/As; vc Table 3.8; L/d 20 basic ×
  //     MF ≤ 2.0). The first flight is reproduced independently in
  //     test/verify-stairs.mjs; the example's second flight is
  //     internally inconsistent (its M/V do not follow from its own
  //     15.0 kN/m² — see the test header) and is NOT asserted.
  //   - CECB staircase sheets (Scribd): landings spanning TRANSVERSE
  //     to the flight, effective span la + 0.5(lb,1+lb,2) per BS 8110
  //     cl. 3.10.1.4, and the 1.15 span/depth enhancement (ISE manual
  //     Table 3) when the stair length exceeds 60% of the effective
  //     span — the transverse case is NOT designed here and the 1.15
  //     enhancement is NOT applied (both must-verify, MUST_VERIFY).
  //   - Geometry bands: Approved Document K Table 1.1 (general access
  //     stair: riser 150–170 mm, going 250–400 mm, 2R+G 550–700 mm,
  //     12 risers max per flight) and the comfortable-stair practice
  //     the worked examples use (2R+T ≤ 600; CECB riser < 175 mm
  //     acceptable for public buildings). The site checks riser
  //     150–175 mm, 2R+T 550–600 mm, ≤ 12 risers per flight —
  //     attributed to ADK/practice, NEVER to BS 8110.
  //   - Distribution steel: Table 3.25 minimum 0.13% (fy 460),
  //     spacing ≤ 3d / 750 mm (cl. 3.12.11.2.7) — same rules as slabs.
  // One waist thickness per project (the loads setting stairWaistMm,
  // Phase A): every flight is designed at that waist, and the trial
  // waist from span/20 is shown per flight as the Fix-it target. A
  // waist change re-runs the loads (the fingerprint covers
  // stairWaistMm) and marks the loads confirmation stale — exactly
  // like the slab thickness (Phase C).
  // The landing span is the measured gap between two flights of the
  // same stair on the same floor, along the direction of rise; each
  // adjacent flight includes the FULL gap in its effective span
  // (fppengineering method). Where two flights overlap in plan
  // (dog-leg, side by side) there is no gap to measure, so the
  // landing span is taken as the neighbouring flight's width (the
  // half-landing depth in a dog-leg equals the flight width) and
  // flagged as such on the card — editable per flight.
  // A flight whose geometry is missing or unresolvable is listed as
  // undesigned with the exact reason, never guessed.
  function designStairFlight(flight, ctx, override) {
    var H = ctx.storeyHeightMm;
    var h = ctx.waistMm;
    var fcu = ctx.fcu, fy = ctx.fy, coverMm = ctx.coverMm;
    var runMm = flight.runMm, widthMm = flight.widthMm, treads = flight.treads;
    var riseMm = flight.riseShare * H;
    var riserMm = riseMm / treads;
    var goingMm = runMm / treads;
    var twoRplusT = 2 * riserMm + goingMm;
    var slope = Math.sqrt(riserMm * riserMm + goingMm * goingMm) / goingMm;
    var landMm = (override && isNum(override.landTotalMm)) ? override.landTotalMm : flight.landMm;
    var supportMm = flight.supportEnds * ctx.supportBreadthMm / 2;
    var leffMm = runMm + landMm + supportMm;
    var leffM = leffMm / 1000;
    var dTrial = leffMm / 20; // Table 3.9 basic L/d 20, simply supported
    var hTrial = Math.max(150, 25 * Math.floor((dTrial + coverMm + 6) / 25));
    // Loads per m² of HORIZONTAL (plan) area, 1 m strip.
    var wWaist = h / 1000 * (ctx.unitWeight || 24) * slope;
    var wSteps = 0.5 * riserMm / 1000 * (ctx.unitWeight || 24);
    var wFin = ctx.finishes;
    var wDead = wWaist + wSteps + wFin;
    var wImp = ctx.stairQk;
    var n = 1.4 * wDead + 1.6 * wImp;
    var M = n * leffM * leffM / 8;
    var V = n * leffM / 2;
    var pos = designSlabPosition(M, h, fcu, fy, coverMm, 0, override && override.mainBars);
    var d = pos.d;
    // Distribution (transverse) steel: Table 3.25 minimum, spacing
    // ≤ 3d / 750 mm (cl. 3.12.11.2.7). It sits in the inner layer.
    var distMin = pos.minSteel;
    var distBars = null, distArea = 0, distMaxSpacing = Math.min(Math.floor(3 * d / 25) * 25, 750);
    if (override && override.distBars && SLAB_BAR_DIAS.indexOf(override.distBars.dia) !== -1 && override.distBars.spacing >= 75 && override.distBars.spacing <= 750) {
      distBars = { dia: override.distBars.dia, spacing: override.distBars.spacing, area: r1((1000 / override.distBars.spacing) * BAR_AREAS[override.distBars.dia]) };
      distArea = distBars.area;
    } else {
      distBars = pickSlabBars(distMin, d);
      distArea = distBars ? distBars.area : 0;
    }
    var vcObj = shearVc(pos.AsProv, 1000, d, fcu);
    var v = V * 1000 / (1000 * d);
    var defl = slabDeflection(leffMm, d, M, pos.AsReq || 0, pos.AsProv, fy, 20);
    var checks = [];
    var worstRatio = 0;
    function pushCheck(id, label, demand, capacity, ratio, pass, clause, steps, problem) {
      checks.push({ id: id, label: label, demand: demand, capacity: capacity, ratio: r3(ratio), result: pass ? 'pass' : 'fail', clause: clause, steps: steps || [], problem: problem || null });
      if (ratio > worstRatio) worstRatio = ratio;
    }
    function rangeRatio(val, lo, hi) { return Math.max(val / hi, lo / val); }
    pushCheck('geometry-riser', 'Riser height', 'R = ' + r1(riserMm) + ' mm (' + r1(riseMm) + ' mm rise over ' + treads + ' treads)', '150–175 mm', rangeRatio(riserMm, 150, 175), riserMm >= 150 && riserMm <= 175,
      'Approved Document K Table 1.1 (general access stair 150–170 mm); CECB worked examples treat < 175 mm as acceptable for public buildings — NOT a BS 8110 clause',
      [trace(r1(riserMm), 'mm', 'computed', 'riser R = riseShare × storey height / treads', 'Stair geometry (from the drawing + the entered storey height)',
        [inp('riseShare', flight.riseShare, '', 'computed'), inp('storey height', H, 'mm', 'input'), inp('treads', treads, '', 'input')])],
      (riserMm < 150 ? 'riser ' + r1(riserMm) + ' mm is below 150 mm — the flight is too shallow for its height; the drawing and the entered height do not reconcile' :
        'riser ' + r1(riserMm) + ' mm is above 175 mm — the flight is too steep for its height; the drawing and the entered height do not reconcile'));
    pushCheck('geometry-2r+t', 'Comfort (2R+T)', '2R+T = 2×' + r1(riserMm) + ' + ' + r1(goingMm) + ' = ' + r1(twoRplusT) + ' mm', '550–600 mm', rangeRatio(twoRplusT, 550, 600), twoRplusT >= 550 && twoRplusT <= 600,
      'Comfort practice: fppengineering stair overview (2R+T ≤ 600); CECB worked example 2×159+250 = 568 "Appro. 600, OK" — NOT a BS 8110 clause',
      [trace(r1(twoRplusT), 'mm', 'computed', '2R+T = 2 × riser + going', 'Stair geometry (comfort practice)',
        [inp('riser', r1(riserMm), 'mm', 'computed'), inp('going', r1(goingMm), 'mm', 'computed')])],
      (twoRplusT < 550 ? '2R+T = ' + r1(twoRplusT) + ' mm is below 550 mm — the going is too short for the riser; the stair will feel cramped' :
        '2R+T = ' + r1(twoRplusT) + ' mm is above 600 mm — the going is too deep for the riser; the stair will feel stretched'));
    pushCheck('geometry-count', 'Risers per flight', treads + ' risers', '≤ 12 per flight', treads / 12, treads <= 12,
      'Approved Document K 1.17–1.18 (general access stair, 12 max; 16 in small premises) — NOT a BS 8110 clause', [],
      treads > 12 ? treads + ' risers in one flight exceeds 12 — a landing is needed part-way up' : null);
    pushCheck('flexure', 'Flexure — main steel (bottom)', 'As,req = ' + (pos.AsReq == null ? '—' : r1(pos.AsReq) + ' mm²/m'), 'provided ' + r1(pos.AsProv) + ' mm²/m' + (pos.bars ? ' (Y' + pos.bars.dia + ' @ ' + pos.bars.spacing + ')' : ' (no bars fit)'),
      pos.flexureRatio, !!pos.bars && pos.flexureRatio <= 1 && !pos.compressionRequired, 'BS 8110 3.4.4', pos.steps,
      pos.compressionRequired ? 'K = ' + pos.K + ' > 0.156 — compression steel required and not provided in stair slabs; thicken the waist' :
      (!pos.bars ? 'no bar arrangement fits the required steel ' + (pos.AsReq == null ? '' : r1(pos.AsReq) + ' mm²/m') + ' — thicken the waist or use larger bars' :
      (pos.flexureRatio > 1 ? 'needs ' + r1(pos.AsReq) + ' mm²/m but the chosen bars provide ' + r1(pos.AsProv) + ' mm²/m' : null)));
    pushCheck('compression', 'Singly reinforced (K ≤ 0.156)', 'K = ' + r3(pos.K), '≤ 0.156', pos.K / 0.156, pos.K <= 0.156, 'BS 8110 3.4.4.4', pos.steps,
      pos.K > 0.156 ? 'K = ' + r3(pos.K) + ' exceeds the singly-reinforced limit 0.156 — compression steel would be required; stair slabs are not designed with compression steel, thicken the waist' : null);
    pushCheck('shear', 'Shear (no links in stair slabs)', 'v = ' + r3(v) + ' N/mm² (V = ' + r3(V) + ' kN/m)', 'vc = ' + r3(vcObj.vc) + ' N/mm²', v / vcObj.vc, v <= vcObj.vc, 'BS 8110 3.4.5 / Table 3.8', vcObj.steps,
      v > vcObj.vc ? 'shear stress ' + r3(v) + ' N/mm² exceeds vc ' + r3(vcObj.vc) + ' N/mm² — no shear reinforcement in stair slabs; thicken the waist' : null);
    pushCheck('deflection', 'Deflection (span/effective-depth)', 'L/d = ' + r2(defl.actual), 'allowable ' + r2(defl.allowable) + ' (basic 20 × MF ' + r3(defl.mfTension) + ')', defl.ratio, defl.ratio <= 1, 'BS 8110 3.4.6 / Tables 3.9–3.10', defl.steps,
      defl.ratio > 1 ? 'L/d = ' + r2(defl.actual) + ' exceeds the allowable ' + r2(defl.allowable) + ' — the stair will deflect too much; thicken the waist' : null);
    pushCheck('min-steel', 'Minimum steel — main', 'As,min = ' + r1(pos.minSteel) + ' mm²/m', 'provided ' + r1(pos.AsProv) + ' mm²/m', pos.AsProv > 0 ? pos.minSteel / pos.AsProv : 99, pos.AsProv >= pos.minSteel, 'BS 8110 Table 3.25', pos.steps,
      pos.AsProv < pos.minSteel ? 'provided steel ' + r1(pos.AsProv) + ' mm²/m is below the Table 3.25 minimum ' + r1(pos.minSteel) + ' mm²/m' : null);
    pushCheck('spacing', 'Bar spacing — main', 'spacing ' + (pos.bars ? pos.bars.spacing + ' mm' : '—'), 'maximum ' + pos.maxSpacing + ' mm (3d / 750 mm)', pos.bars ? pos.bars.spacing / pos.maxSpacing : 99, !!pos.bars && pos.bars.spacing <= pos.maxSpacing, 'BS 8110 3.12.11.2.7', pos.steps,
      pos.bars && pos.bars.spacing > pos.maxSpacing ? 'bar spacing ' + pos.bars.spacing + ' mm exceeds the maximum ' + pos.maxSpacing + ' mm' : null);
    pushCheck('distribution', 'Distribution steel (across the flight)', 'As,min = ' + r1(distMin) + ' mm²/m', 'provided ' + r1(distArea) + ' mm²/m' + (distBars ? ' (Y' + distBars.dia + ' @ ' + distBars.spacing + ')' : ' (no bars fit)'),
      distArea > 0 ? distMin / distArea : 99, !!distBars && distArea >= distMin, 'BS 8110 Table 3.25', [],
      (!distBars || distArea < distMin) ? 'distribution steel is below the Table 3.25 minimum ' + r1(distMin) + ' mm²/m' : null);
    var pass = checks.every(function (c) { return c.result === 'pass'; });
    var failReasons = checks.filter(function (c) { return c.result === 'fail'; }).map(function (c) { return c.problem || c.label; });
    var steps = [
      trace(r1(riserMm), 'mm', 'computed', 'riser R = riseShare × storey height / treads', 'Stair geometry (from the drawing + the entered storey height)',
        [inp('riseShare', flight.riseShare, '', 'computed'), inp('storey height', H, 'mm', 'input'), inp('treads', treads, '', 'input')]),
      trace(r1(goingMm), 'mm', 'computed', 'going T = flight run / treads', 'Stair geometry (from the drawing)',
        [inp('run', r1(runMm), 'mm', 'computed'), inp('treads', treads, '', 'input')]),
      trace(r3(slope), '', 'computed', 'slope factor √(R²+T²)/T', 'fppengineering half-turn worked example',
        [inp('R', r1(riserMm), 'mm', 'computed'), inp('T', r1(goingMm), 'mm', 'computed')]),
      trace(r1(leffMm), 'mm', 'computed', 'effective span = flight run + landing(s) + support breadth/2 at each beam end', 'BS 8110 3.10 (fppengineering half-turn worked example)',
        [inp('run', r1(runMm), 'mm', 'computed'), inp('landings', r1(landMm), 'mm', 'computed'), inp('supports', flight.supportEnds + ' × ' + ctx.supportBreadthMm + '/2', 'mm', 'computed')]),
      trace(hTrial, 'mm', 'computed', 'trial waist h = span/20 + cover + bar/2, rounded down to 25 mm (minimum 150 mm)', 'BS 8110 Table 3.9 (basic L/d 20, simply supported)',
        [inp('span', r1(leffMm), 'mm', 'computed'), inp('cover', coverMm, 'mm', 'standard')]),
      trace(r3(wWaist), 'kN/m²', 'computed', 'waist self-weight = h × 24 × slope factor (per m² of horizontal area)', 'fppengineering half-turn worked example',
        [inp('h', h, 'mm', 'input'), inp('unit weight', ctx.unitWeight || 24, 'kN/m³', 'standard'), inp('slope factor', r3(slope), '', 'computed')]),
      trace(r3(wSteps), 'kN/m²', 'computed', 'steps = 0.5 × R × 24 (triangle per tread)', 'fppengineering half-turn worked example',
        [inp('R', r1(riserMm), 'mm', 'computed'), inp('unit weight', ctx.unitWeight || 24, 'kN/m³', 'standard')]),
      trace(r3(wDead), 'kN/m²', 'computed', 'dead load gk = waist + steps + finishes', 'BS 8110 §5.5 stair build-up',
        [inp('waist', r3(wWaist), 'kN/m²', 'computed'), inp('steps', r3(wSteps), 'kN/m²', 'computed'), inp('finishes', wFin, 'kN/m²', 'input')]),
      trace(r3(n), 'kN/m²', 'computed', 'ultimate load n = 1.4·gk + 1.6·qk', 'BS 8110 Table 2.1',
        [inp('gk', r3(wDead), 'kN/m²', 'computed'), inp('qk', wImp, 'kN/m²', 'standard')]),
      trace(r3(M), 'kNm/m', 'computed', 'M = n·l²/8 (simply supported 1 m strip)', 'BS 8110 3.10',
        [inp('n', r3(n), 'kN/m²', 'computed'), inp('l', r3(leffM), 'm', 'computed')]),
      trace(r3(V), 'kN/m', 'computed', 'V = n·l/2 (simply supported 1 m strip)', 'BS 8110 3.10',
        [inp('n', r3(n), 'kN/m²', 'computed'), inp('l', r3(leffM), 'm', 'computed')]),
      trace(r3(V * widthMm / 1000), 'kN', 'computed', 'reaction at each end = V × flight width', 'BS 8110 3.10',
        [inp('V', r3(V), 'kN/m', 'computed'), inp('width', r3(widthMm / 1000), 'm', 'computed')])
    ];
    // The record's own steps are the flight-level traces (geometry,
    // span, loads, actions). Flexure/shear/deflection traces live in
    // the checks — the card's allSteps() concatenates both, so they
    // are NOT repeated here (the slab pattern).
    return {
      id: flight.id, floorIndex: flight.floorIndex, floorName: flight.floorName,
      storeyHeightMm: H,
      runMm: r1(runMm), widthMm: r1(widthMm), treads: treads, riseShare: flight.riseShare,
      riseMm: r1(riseMm), riserMm: r1(riserMm), goingMm: r1(goingMm), twoRplusT: r1(twoRplusT),
      slope: r3(slope), landMm: r1(landMm), landNote: flight.landNote || '',
      landLowMm: r1(flight.landLowMm || 0), landHighMm: r1(flight.landHighMm || 0),
      supportEnds: flight.supportEnds, supportBreadthMm: ctx.supportBreadthMm,
      leffMm: r1(leffMm), leffM: r3(leffM), trialH: hTrial, h: h, d: d,
      wWaist: r3(wWaist), wSteps: r3(wSteps), finishes: wFin, wDead: r3(wDead), wImp: wImp,
      stairQkClause: ctx.stairQkClause, n: r3(n), M: r3(M), V: r3(V),
      reactionUlt: r3(V * widthMm / 1000),
      planServicePerEnd: r3((wDead + wImp) * (runMm / 1000) * (widthMm / 1000) / 2),
      main: pos, mainBars: pos.bars, distBars: distBars, distArea: r1(distArea), distMin: r1(distMin),
      distMaxSpacing: distMaxSpacing, shear: { v: r3(v), vc: vcObj.vc, ratio: r3(v / vcObj.vc) },
      deflection: defl, checks: checks, pass: pass, failReasons: failReasons,
      worstRatio: r3(worstRatio),
      governingPosition: { key: 'main', label: 'main steel (bottom)', ratio: pos.flexureRatio, bars: pos.bars },
      steps: steps
    };
  }

  // Stair design for every flight on every floor (Phase E).
  // Blocked until the storey height is entered (storeyHeightStatus).
  // Returns the member records plus the Phase A reconciliation:
  // Phase A charges h × 24 × √(R²+T²)/T with the riser from the
  // data-model floor height (the slope factor was fixed in Phase F —
  // Phase A previously omitted it), while Phase E charges the same
  // way with the riser from the ENTERED height — the intensities are
  // compared per flight and any difference is stated, never hidden.
  // Phase A totals are NOT changed here: the unresolved stair load
  // stays excluded because Phase E sizes the flights, it does not
  // re-route their end reactions — an end with no beam within 0.6 m
  // and no panel under the landing still has nowhere to land.
  function designStairs(loads, layouts, project, designSettings, overrides) {
    var settings = loads.settings;
    // A Stairs-page override wins for every flight; otherwise each
    // flight uses the height of the storey it rises from.
    var stairOverrideMm = (designSettings && isNum(designSettings.storeyHeightMm) && designSettings.storeyHeightMm > 0) ? designSettings.storeyHeightMm : null;
    var height = storeyHeightStatus(designSettings, settings);
    var empty = { stairs: [], blocked: height.blocked, blockedReason: height.message, storeyHeightMm: height.heightMm,
      storeyHeightOverrideMm: stairOverrideMm, storeyHeightMmByFloor: [],
      waistMm: settings.stairWaistMm, count: 0, designedCount: 0, passCount: 0, failCount: 0, undesignedCount: 0,
      worst: [], perFloor: [], reconciliation: null };
    if (height.blocked) return empty;
    var stairUse = settings.stairUse || 'dwelling';
    var imposed = AN.IMPOSED[stairUse] || AN.IMPOSED.dwelling;
    var cover = AN.coverFor(settings.exposure, settings.fcu);
    var coverMm = cover.permitted ? cover.coverMm : 25;
    var prefs = (project && project.preferences) || {};
    var beamSize = Array.isArray(prefs.beamSize) ? prefs.beamSize : AN.STANDARDS.beamSizeMm;
    var supportBreadthMm = beamSize[0] || 225;
    var stairs = [];
    var undesigned = 0;
    var perFloor = [];
    var reconFlights = [];
    var heightByFloor = [];
    var n = (project.storeys || []).length;
    for (var fi = 0; fi < n; fi++) {
      var floor = (project.storeys || [])[fi] || {};
      var floorName = floor.name || ('Floor ' + (fi + 1));
      // This floor's flights rise this floor's height (per-floor
      // override → project height → floor height → 3.0 m default),
      // unless the Stairs-page override is set — it wins for every
      // flight. The old single H for all flights is gone: it was
      // wrong the moment one floor was taller than the others.
      var Hf = (stairOverrideMm != null) ? stairOverrideMm : AN.resolveStoreyHeightM(settings, floor, fi) * 1000;
      heightByFloor[fi] = Hf;
      var flights = (floor.stairs || []).slice();
      var floorDesigned = 0, floorPass = 0;
      var finishes = (Array.isArray(settings.finishesByFloor) && isNum(settings.finishesByFloor[fi])) ? settings.finishesByFloor[fi] : settings.finishes;
      // Group by stair (same stairId = one stair, flights in series or
      // dog-legged). Flights with no stairId group together per floor.
      var groups = {};
      flights.forEach(function (f, idx) {
        var k = (f.stairId != null) ? String(f.stairId) : 'floor';
        (groups[k] = groups[k] || []).push({ f: f, idx: idx });
      });
      var landByIdx = {};
      Object.keys(groups).forEach(function (k) {
        var g = groups[k];
        function lowCoord(item) {
          var f = item.f;
          if (f.orientation === 'h') return f.direction === '-y' ? f.y1 : f.y0;
          return f.direction === '-x' ? f.x1 : f.x0;
        }
        function highCoord(item) {
          var f = item.f;
          if (f.orientation === 'h') return f.direction === '-y' ? f.y0 : f.y1;
          return f.direction === '-x' ? f.x0 : f.x1;
        }
        function runMmOf(f) { return f.orientation === 'h' ? Math.abs(f.y1 - f.y0) * 1000 : Math.abs(f.x1 - f.x0) * 1000; }
        function widthMmOf(f) { return f.orientation === 'h' ? Math.abs(f.x1 - f.x0) * 1000 : Math.abs(f.y1 - f.y0) * 1000; }
        g.sort(function (a, b) { return lowCoord(a) - lowCoord(b); });
        g.forEach(function (item, gi) {
          var landMm = 0, notes = [], supportEnds = 2, landLowMm = 0, landHighMm = 0;
          function neighbour(other, isPrev) {
            var gapM = isPrev ? (lowCoord(item) - highCoord(other)) : (lowCoord(other) - highCoord(item));
            if (gapM >= 0) {
              landMm += gapM * 1000;
              if (isPrev) landLowMm += gapM * 1000; else landHighMm += gapM * 1000;
              notes.push('landing ' + Math.round(gapM * 1000) + ' mm to flight ' + (other.idx + 1) + ' (measured gap between the flights along the rise)');
            } else {
              // Flights overlap in plan (dog-leg, side by side): the
              // half-landing depth is the neighbouring flight's width.
              var wMm = widthMmOf(other.f);
              landMm += wMm;
              if (isPrev) landLowMm += wMm; else landHighMm += wMm;
              notes.push('flights overlap in plan — dog-leg half-landing taken as the neighbouring flight width (' + Math.round(wMm) + ' mm), not measured from a gap');
            }
            supportEnds -= 1;
          }
          if (gi > 0) neighbour(g[gi - 1], true);
          if (gi < g.length - 1) neighbour(g[gi + 1], false);
          landByIdx[item.idx] = { landMm: landMm, landNote: notes.join('; '), supportEnds: supportEnds, landLowMm: landLowMm, landHighMm: landHighMm };
        });
      });
      flights.forEach(function (f, idx) {
        var id = 'ST' + (fi + 1) + '-F' + (idx + 1);
        var runMm = f.orientation === 'h' ? Math.abs(f.y1 - f.y0) * 1000 : Math.abs(f.x1 - f.x0) * 1000;
        var widthMm = f.orientation === 'h' ? Math.abs(f.x1 - f.x0) * 1000 : Math.abs(f.y1 - f.y0) * 1000;
        var key = fi + ':' + id;
        var ov = (overrides && overrides.stairs && overrides.stairs[key]) || null;
        if (!f.treads || runMm < 100 || widthMm < 100) {
          undesigned++;
          stairs.push({ kind: 'stair', id: id, floorIndex: fi, floorName: floorName, undesigned: true, design: null,
            pass: false, accepted: null, override: ov || null,
            reason: !f.treads ? 'Flight ' + id + ' has no tread count in the cleaned plan — the going and riser cannot be derived, so it is not designed.'
              : (runMm < 100 ? 'Flight ' + id + ' has a run of ' + Math.round(runMm) + ' mm in the cleaned plan — too short to be a flight, so it is not designed.'
              : 'Flight ' + id + ' has a width of ' + Math.round(widthMm) + ' mm in the cleaned plan — too narrow to be a flight, so it is not designed.') });
          return;
        }
        var land = landByIdx[idx] || { landMm: 0, landNote: '', supportEnds: 2, landLowMm: 0, landHighMm: 0 };
        var flight = { id: id, floorIndex: fi, floorName: floorName, runMm: runMm, widthMm: widthMm,
          treads: f.treads, riseShare: isNum(f.riseShare) ? f.riseShare : (1 / flights.length),
          landMm: land.landMm, landNote: land.landNote, supportEnds: land.supportEnds,
          landLowMm: land.landLowMm || 0, landHighMm: land.landHighMm || 0,
          direction: f.direction, orientation: f.orientation };
        var ctx = { storeyHeightMm: Hf, waistMm: settings.stairWaistMm, finishes: finishes,
          stairQk: imposed.qk, stairQkClause: imposed.clause, fcu: settings.fcu, fy: settings.fy,
          coverMm: coverMm, unitWeight: settings.unitWeight || 24, supportBreadthMm: supportBreadthMm };
        var d = designStairFlight(flight, ctx, ov);
        var accepted = ov && ov.accepted;
        stairs.push({ kind: 'stair', id: id, floorIndex: fi, floorName: floorName, undesigned: false,
          design: d, pass: d.pass || !!accepted, accepted: accepted || null, override: ov || null, reason: null });
        floorDesigned++; if (d.pass || accepted) floorPass++;
        // Reconciliation vs Phase A: same flight, Phase A inputs
        // (data-model floor height). BOTH sides now charge the waist
        // with the slope factor √(R²+T²)/T — Phase A omitted it until
        // the Phase F fix, so the intensities agree exactly when the
        // entered height matches the floor height, and differ only
        // where the heights differ (riser, and the slope factor with
        // it).
        var hA = AN.resolveStoreyHeightM(settings, floor, fi) * 1000;
        var riserA = flight.riseShare * hA / f.treads;
        var goingA = runMm / f.treads;
        var slopeA = Math.sqrt(riserA * riserA + goingA * goingA) / goingA;
        var wDeadA = settings.stairWaistMm / 1000 * (settings.unitWeight || 24) * slopeA + 0.5 * riserA / 1000 * (settings.unitWeight || 24) + finishes;
        reconFlights.push({ id: id, floorIndex: fi, floorName: floorName,
          heightA: hA, heightE: Hf, riserA: r1(riserA), riserE: d.riserMm,
          wDeadA: r3(wDeadA), wDeadE: d.wDead, wImpA: imposed.qk, wImpE: d.wImp,
          match: hA === Hf });
      });
      perFloor.push({ floorIndex: fi, stairs: floorDesigned, stairsPass: floorPass });
    }
    var designed = stairs.filter(function (s) { return !s.undesigned; });
    var passCount = designed.filter(function (s) { return s.pass; }).length;
    var worst = designed.slice().sort(function (a, b) { return (b.design.worstRatio || 0) - (a.design.worstRatio || 0); }).slice(0, 5)
      .map(function (s) { return { id: s.id, floorIndex: s.floorIndex, ratio: s.design.worstRatio, reasons: s.design.failReasons }; });
    var unresolvedStair = (loads.totals && loads.totals.unresolvedStair && loads.totals.unresolvedStair.value) || 0;
    var footingService = (loads.totals && loads.totals.footing && loads.totals.footing.serviceTotal && loads.totals.footing.serviceTotal.value) || 0;
    var heightMismatch = reconFlights.filter(function (r) { return !r.match; }).length > 0;
    return {
      stairs: stairs, blocked: false, blockedReason: '',
      // storeyHeightMm keeps its old meaning for existing readers
      // (the Stairs override, else the ground floor's height); the
      // per-floor heights are in storeyHeightMmByFloor.
      storeyHeightMm: (stairOverrideMm != null) ? stairOverrideMm : (heightByFloor[0] != null ? heightByFloor[0] : null),
      storeyHeightOverrideMm: stairOverrideMm,
      storeyHeightMmByFloor: heightByFloor,
      waistMm: settings.stairWaistMm, count: stairs.length, designedCount: designed.length,
      passCount: passCount, failCount: designed.length - passCount, undesignedCount: undesigned,
      worst: worst, perFloor: perFloor,
      reconciliation: {
        flights: reconFlights,
        heightMismatch: heightMismatch,
        unresolvedStair: r3(unresolvedStair),
        footingServiceTotal: r3(footingService),
        slopeNote: 'Phase A and Phase E both charge the waist at h × 24 × √(R²+T²)/T per m² of horizontal area (fppengineering worked example). Phase A omitted the slope factor until the Phase F fix — before it, Phase E dead load was higher by the slope factor on the waist part (flagship: Phase A 6.709–6.863 kN/m² vs Phase E 7.469–7.727 kN/m²). After the fix the intensities agree when the height Phase E used for a flight matches the height Phase A used for that flight, and differ only where the heights differ.',
        unresolvedNote: 'Phase E does NOT resolve the ' + r3(unresolvedStair) + ' kN unresolved stair load into the beams/footings: Phase E sizes the waist and steel of each flight, it does not re-route the flight-end reactions. A stair end with no beam within 0.6 m and no panel under the landing still has nowhere to land, so the load stays excluded from the footing total of ' + r3(footingService) + ' kN. Resolve the landing support (a beam within 0.6 m of the stair end, or a panel under the landing) and the load will flow.'
      }
    };
  }

  /* ---------- Timber roof (Phase F, spec §5.6 — BS 5268-2:2002) ---------- */
  // WITHDRAWN CODE, STATED PLAINLY: BS 5268-2:2002 and BS 5268-3:2006
  // were withdrawn in 2009/2010 and replaced by BS EN 1995-1-1
  // (Eurocode 5). This module implements BS 5268-2 because Nigerian
  // practice still uses it (ResearchGate/IOSR Nigerian truss paper,
  // BS 5268 Part 3 1998, method of joints) — it is NEVER presented
  // as the current code. Every roof card and the report carry the
  // withdrawal notice (MUST_VERIFY bs5268Withdrawn). Truss JOINTS
  // (punched metal plates, nail plates, gussets) are NOT designed
  // here — they are fabricator-designed per BS 5268-3
  // (MUST_VERIFY trussJoints); the site sizes members only.
  // Member forces come from a REAL pin-jointed truss analysis
  // (joint equilibrium, Gaussian elimination — never coefficients).
  // All loads are service (unfactored) loads: permissible-stress
  // design works on service loads, with the duration factor K3
  // carrying the load-duration effect.
  function k2Factor(serviceClass) {
    // BS 5268-2 Table 16: classes 1 and 2 are 1.0 throughout.
    if (serviceClass === 3) return K2_SERVICE_CLASS_3;
    return { bending: 1.0, tension: 1.0, compPar: 1.0, compPerp: 1.0, shear: 1.0, e: 1.0 };
  }
  function k3Factor(caseKey) { return K3_DURATION[caseKey] || 1.0; }
  function k7Depth(hMm) {
    // BS 5268-2 cl. 2.10.6 depth factor for bending.
    if (hMm <= 72) return 1.17;
    if (hMm < 300) return Math.pow(300 / hMm, 0.11);
    // h > 300 branch (never exercised — TIMBER_SECTIONS stop at
    // 225 mm): 0.81·(h²+92300)/(h²+56200). One source prints 56800
    // in the denominator; the 56200 form is used and the
    // discrepancy is recorded in analysis-factcheck.md §13 Phase F.
    return 0.81 * (hMm * hMm + 92300) / (hMm * hMm + 56200);
  }
  function k8Sharing(spacingMm, memberCount) {
    // BS 5268-2 cl. 2.10.11 / 2.9: 1.10 where four or more members
    // at 610 mm centres or less share the load; else 1.0.
    return (spacingMm <= 610 && (memberCount == null || memberCount >= 4)) ? 1.10 : 1.0;
  }
  function k14Width(bMm) {
    // BS 5268-2 tension width factor (300/w)^0.11 — structville
    // Nigerian truss example: k14 = (300/100)^0.11 = 1.128 for a
    // 100 mm tie. w is the member breadth.
    return Math.pow(300 / bMm, 0.11);
  }
  function k12Factor(lambda, eOverSigma) {
    // BS 5268-2 Table 22 (verified verbatim transcription — see
    // the K12_TABLE comment). Bilinear interpolation over λ and
    // E/σc,∥. λ < 5 → 1.0 (no K12 — crushing, cl. 2.11.4).
    // λ > 250 → null (over the cl. 2.11.4 limit; the caller fails
    // the member). E/σ outside the table is clamped to the nearest
    // row — stated in the step, never extrapolated.
    if (lambda < 5) return 1.0;
    if (lambda > 250) return null;
    var rows = Object.keys(K12_TABLE).map(Number).sort(function (a, b) { return a - b; });
    var r = eOverSigma;
    if (r < rows[0]) r = rows[0];
    if (r > rows[rows.length - 1]) r = rows[rows.length - 1];
    var rLo = rows[0], rHi = rows[rows.length - 1];
    for (var i = 0; i < rows.length - 1; i++) {
      if (r >= rows[i] && r <= rows[i + 1]) { rLo = rows[i]; rHi = rows[i + 1]; break; }
    }
    function rowAt(rr, lam) {
      var vals = K12_TABLE[rr];
      if (lam <= 5) return vals[1];
      for (var j = 1; j < K12_LAMBDA.length - 1; j++) {
        if (lam >= K12_LAMBDA[j] && lam <= K12_LAMBDA[j + 1]) {
          var t = (lam - K12_LAMBDA[j]) / (K12_LAMBDA[j + 1] - K12_LAMBDA[j]);
          return vals[j] + t * (vals[j + 1] - vals[j]);
        }
      }
      return vals[vals.length - 1];
    }
    if (rHi === rLo) return rowAt(rLo, lambda);
    var t = (r - rLo) / (rHi - rLo);
    return rowAt(rLo, lambda) + t * (rowAt(rHi, lambda) - rowAt(rLo, lambda));
  }
  // Gaussian elimination with partial pivoting. Returns the solution
  // array, or null if the matrix is singular (a mechanism — the
  // caller reports it, never a zero force).
  function solveLinear(A, b) {
    var n = b.length;
    var M = A.map(function (row, i) { return row.concat([b[i]]); });
    for (var col = 0; col < n; col++) {
      var piv = col;
      for (var r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      if (Math.abs(M[piv][col]) < 1e-12) return null;
      if (piv !== col) { var tmp = M[col]; M[col] = M[piv]; M[piv] = tmp; }
      for (var r2 = col + 1; r2 < n; r2++) {
        var f = M[r2][col] / M[col][col];
        for (var c = col; c <= n; c++) M[r2][c] -= f * M[col][c];
      }
    }
    var x = [];
    for (var i2 = n - 1; i2 >= 0; i2--) {
      var s = M[i2][n];
      for (var j = i2 + 1; j < n; j++) s -= M[i2][j] * x[j];
      x[i2] = s / M[i2][i2];
    }
    return x;
  }
  // Derive the truss span from the top-floor drawn walls (spec §5.6):
  // the span is wall-plate to wall-plate — the distance between the
  // pair of opposite outer wall lines with the greater total wall
  // length. The roof length is the bounding-box extent along the
  // eaves. A pair whose EITHER line covers under 80% of the roof
  // length is flagged "stepped outline — confirm the eaves": the
  // span is still computed from the outer lines, but the engineer
  // must confirm it before the design is relied on.
  function deriveRoofSpan(walls) {
    var ws = (walls || []).filter(function (w) {
      return isNum(w.x1) && isNum(w.y1) && isNum(w.x2) && isNum(w.y2) &&
        (Math.abs(w.x1 - w.x2) < 0.001 || Math.abs(w.y1 - w.y2) < 0.001);
    });
    if (!ws.length) return { spanM: null, lengthM: null, orientation: null, coverageA: null, coverageB: null, flagged: true, flagReason: 'No axis-aligned walls on the top floor — the truss span cannot be derived from the drawing.' };
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    ws.forEach(function (w) {
      minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
    });
    function coverageHorizontal(yLine) {
      var len = 0;
      ws.forEach(function (w) {
        if (Math.abs(w.y1 - w.y2) < 0.001 && Math.abs(w.y1 - yLine) <= 0.06) {
          len += Math.max(0, Math.min(Math.max(w.x1, w.x2), maxX) - Math.max(Math.min(w.x1, w.x2), minX));
        }
      });
      return len;
    }
    function coverageVertical(xLine) {
      var len = 0;
      ws.forEach(function (w) {
        if (Math.abs(w.x1 - w.x2) < 0.001 && Math.abs(w.x1 - xLine) <= 0.06) {
          len += Math.max(0, Math.min(Math.max(w.y1, w.y2), maxY) - Math.max(Math.min(w.y1, w.y2), minY));
        }
      });
      return len;
    }
    var hA = coverageHorizontal(minY), hB = coverageHorizontal(maxY);
    var vA = coverageVertical(minX), vB = coverageVertical(maxX);
    var hTotal = hA + hB, vTotal = vA + vB;
    var horizontal = hTotal >= vTotal;
    var spanM, lengthM, covA, covB;
    if (horizontal) {
      spanM = r3(maxY - minY); lengthM = r3(maxX - minX);
      covA = r3(hA / (maxX - minX)); covB = r3(hB / (maxX - minX));
    } else {
      spanM = r3(maxX - minX); lengthM = r3(maxY - minY);
      covA = r3(vA / (maxY - minY)); covB = r3(vB / (maxY - minY));
    }
    var flagged = Math.min(covA, covB) < 0.80;
    return {
      spanM: spanM, lengthM: lengthM, orientation: horizontal ? 'horizontal' : 'vertical',
      coverageA: covA, coverageB: covB, flagged: flagged,
      flagReason: flagged
        ? 'Stepped outline — one eave wall line covers only ' + Math.round(Math.min(covA, covB) * 100) + '% of the ' + lengthM + ' m roof length (the other covers ' + Math.round(Math.max(covA, covB) * 100) + '%). The span is taken wall-line to wall-line, but confirm the eaves with the engineer before relying on it.'
        : '',
      minX: r3(minX), maxX: r3(maxX), minY: r3(minY), maxY: r3(maxY)
    };
  }
  function trussTypeForSpan(spanM) {
    // King post under 8 m, Fink 8–14 m (spec §5.6). Over 14 m the
    // site does not silently design a type outside its range — it
    // flags the span for the engineer with the reason.
    if (spanM < 8) return { type: 'king', note: 'King-post truss — suits spans under 8 m.' };
    if (spanM <= 14) return { type: 'fink', note: 'Fink truss — suits spans of 8–14 m.' };
    return { type: null, note: 'Span ' + spanM + ' m is over the 14 m Fink range — no truss type is designed here. The engineer must confirm the truss type (e.g. fan, Pratt or a designed truss) before the roof can be sized.' };
  }
  // Truss geometry (metres, origin at the left wall plate, y up).
  // King post: 4 joints, 5 members. Fink: 8 joints, 13 members.
  // Both satisfy 2j = m + 3 (determinate with a pin + a roller).
  function trussGeometry(type, spanM, pitchDeg, overhangMm) {
    var theta = pitchDeg * Math.PI / 180;
    var rise = spanM / 2 * Math.tan(theta);
    var S = spanM;
    var joints = [], members = [];
    function J(id, x, y) { joints.push({ id: id, x: r3(x), y: r3(y) }); }
    function M(id, from, to, role) {
      var a = joints.filter(function (j) { return j.id === from; })[0];
      var b = joints.filter(function (j) { return j.id === to; })[0];
      members.push({ id: id, from: from, to: to, role: role, lenM: r3(Math.hypot(b.x - a.x, b.y - a.y)) });
    }
    if (type === 'king') {
      J('A', 0, 0); J('B', S, 0); J('C', S / 2, rise); J('D', S / 2, 0);
      M('AC', 'A', 'C', 'top'); M('BC', 'B', 'C', 'top');
      M('AD', 'A', 'D', 'bottom'); M('DB', 'D', 'B', 'bottom');
      M('CD', 'C', 'D', 'web');
    } else {
      J('A', 0, 0); J('P1', S / 4, rise / 2); J('C', S / 2, rise); J('P2', 3 * S / 4, rise / 2); J('B', S, 0);
      J('D1', S / 4, 0); J('D2', S / 2, 0); J('D3', 3 * S / 4, 0);
      M('AP1', 'A', 'P1', 'top'); M('P1C', 'P1', 'C', 'top');
      M('CP2', 'C', 'P2', 'top'); M('P2B', 'P2', 'B', 'top');
      M('AD1', 'A', 'D1', 'bottom'); M('D1D2', 'D1', 'D2', 'bottom');
      M('D2D3', 'D2', 'D3', 'bottom'); M('D3B', 'D3', 'B', 'bottom');
      M('P1D1', 'P1', 'D1', 'web'); M('P2D3', 'P2', 'D3', 'web');
      M('P1D2', 'P1', 'D2', 'web'); M('P2D2', 'P2', 'D2', 'web');
      M('CD2', 'C', 'D2', 'web');
    }
    // Purlin points: intermediate top-chord joints only (the eaves
    // sit on the wall plate). Each carries its slope distance from
    // the left eave, used for the purlin tributary width.
    var topIds = type === 'king' ? ['A', 'C', 'B'] : ['A', 'P1', 'C', 'P2', 'B'];
    var slopeLen = (S / 2) / Math.cos(theta);
    var purlinPoints = topIds.slice(1, -1).map(function (id, i) {
      var j = joints.filter(function (jj) { return jj.id === id; })[0];
      return { id: id, slopeDistM: r3(Math.hypot(j.x, j.y)), x: j.x, y: j.y };
    });
    return {
      type: type, spanM: spanM, pitchDeg: pitchDeg, riseM: r3(rise),
      slopeLenM: r3(slopeLen), joints: joints, members: members,
      purlinPoints: purlinPoints, overhangM: (overhangMm || 0) / 1000
    };
  }
  // The worked rafter example, reproduced as a function so the test
  // can assert it exactly (planning.welhat.gov.uk, 2 Guessens Road,
  // Tedds-style calc to BS 5268-2 + BS 5268-7.5): 47×95 mm C16,
  // spacing 400 mm, slope 40°, clear span on slope 2.10 m, dead
  // 0.77 kN/m² on slope. Expected: F 0.248 kN/m, Leff 2.10 m,
  // M 0.137 kNm, bending 1.94 vs 6.62 N/mm², shear 0.088 vs
  // 0.737 N/mm², deflection 2.21 vs 6.31 mm. See
  // analysis-factcheck.md §13 Phase F for the full reproduction.
  function designTimberRafter(opts) {
    var grade = TIMBER_GRADES[opts.gradeKey || 'C16'];
    var k2 = k2Factor(opts.serviceClass || 2);
    var k3 = k3Factor(opts.durationKey || 'long');
    var k7 = k7Depth(opts.hMm);
    var k8 = (opts.k8 == null ? 1.1 : opts.k8);
    var theta = (opts.slopeDeg || 0) * Math.PI / 180;
    var cos = Math.cos(theta);
    var b = opts.bMm, h = opts.hMm, spacingM = opts.spacingMm / 1000;
    var selfW = b * h * grade.rhoMean * 9.81 / 1e9; // kN/m
    // F is the UDL on the rafter (kN/m along the slope), resolved
    // from the load on the slope: dead × cosα × spacing + self-weight
    // × cosα. (kN/m and N/mm are the same number.)
    var F = opts.deadOnSlope * cos * spacingM + selfW * cos;
    var Lcl = opts.clearSpanMm;
    // Notional bearing length, BS 5268-7.5:
    // a = (Lcl·F/2) / (σc,⊥·K3·K8·b − F/2). The denominator is the
    // bearing capacity per mm of rafter width less the load already
    // carried at the support.
    var a = (Lcl * F / 2) / (grade.compPerp * k3 * k8 * b - F / 2);
    var leff = Lcl + a;
    var mKNm = F * leff * leff / 8 / 1e6;
    var Z = b * h * h / 6;
    var sigmaM = mKNm * 1e6 / Z;
    var sigmaMAdm = grade.bending * k2.bending * k3 * k7 * k8;
    var vKN = F * leff / 2 / 1000;
    var area = b * h;
    var tau = 3 * vKN * 1000 / (2 * area);
    var tauAdm = grade.shear * k2.shear * k3 * k8;
    var plateW = opts.wallPlateWidthMm || 100;
    var sigmaPerp = vKN * 1000 / (b * plateW);
    var sigmaPerpAdm = grade.compPerp * k2.compPerp * k3 * k8;
    var I = b * Math.pow(h, 3) / 12;
    var E = grade.eMean; // load-sharing members use Emean
    var deflB = 5 * F * Math.pow(leff, 4) / (384 * E * I);
    var deflS = 12 * F * leff * leff / (5 * E * b * h);
    var deflTotal = deflB + deflS;
    var deflAdm = 0.003 * leff; // BS 5268-2 cl. 2.10.7
    function chk(id, label, demand, capacity, clause, problem) {
      var ratio = capacity > 0 ? demand / capacity : 99;
      return { id: id, label: label, demand: r3(demand), capacity: r3(capacity), ratio: r3(ratio), result: ratio <= 1 ? 'pass' : 'fail', clause: clause, problem: ratio <= 1 ? '' : problem };
    }
    var checks = [
      chk('bending', 'Bending stress', sigmaM, sigmaMAdm, 'BS 5268-2 cl. 2.10.6/2.10.7 (K7 depth, K8 load-sharing)', 'Bending stress ' + r2(sigmaM) + ' N/mm² exceeds the permissible ' + r2(sigmaMAdm) + ' N/mm² — deepen the rafter or use a stronger grade.'),
      chk('shear', 'Shear stress', tau, tauAdm, 'BS 5268-2 Table 8 (shear, K3/K8)', 'Shear stress ' + r3(tau) + ' N/mm² exceeds the permissible ' + r3(tauAdm) + ' N/mm².'),
      chk('bearing', 'Bearing at the wall plate', sigmaPerp, sigmaPerpAdm, 'BS 5268-2 Table 8 (compression perpendicular, wane permitted — 1.7 N/mm² for C16; 2.2 applies only where wane is specifically prohibited at bearings)', 'Bearing stress ' + r2(sigmaPerp) + ' N/mm² exceeds the permissible ' + r2(sigmaPerpAdm) + ' N/mm² — widen the wall plate or the rafter.'),
      chk('deflection', 'Deflection', deflTotal, deflAdm, 'BS 5268-2 cl. 2.10.7 (0.003 × span)', 'Deflection ' + r2(deflTotal) + ' mm exceeds the limit ' + r2(deflAdm) + ' mm — deepen the rafter.')
    ];
    var worst = 0;
    checks.forEach(function (c) { worst = Math.max(worst, c.ratio); });
    return {
      kind: 'rafter', bMm: b, hMm: h, gradeKey: opts.gradeKey || 'C16',
      fKNm: r3(F), aMm: r2(a), leffMm: r2(leff), mKNm: r3(mKNm),
      sigmaM: r2(sigmaM), sigmaMAdm: r2(sigmaMAdm),
      vKN: r3(vKN), tau: r3(tau), tauAdm: r3(tauAdm),
      sigmaPerp: r3(sigmaPerp), sigmaPerpAdm: r2(sigmaPerpAdm),
      deflBending: r2(deflB), deflShear: r3(deflS), deflTotal: r2(deflTotal), deflAdm: r2(deflAdm),
      checks: checks, pass: worst <= 1, worstRatio: r3(worst),
      steps: [
        trace(r3(F), 'kN/m', 'computed', 'F = dead × cosα × spacing + self-weight × cosα', 'BS 5268-2 rafter UDL (planning.welhat.gov.uk worked example)', [inp('dead on slope', opts.deadOnSlope, 'kN/m²', 'input'), inp('slope', opts.slopeDeg, '°', 'input'), inp('spacing', opts.spacingMm, 'mm', 'input'), inp('self-weight', r3(selfW), 'kN/m', 'computed')]),
        trace(r2(a), 'mm', 'computed', 'a = (Lcl·F/2) / (σc,⊥·K3·K8·b − F/2)', 'BS 5268-7.5 notional bearing length', [inp('clear span', Lcl, 'mm', 'input'), inp('F', r3(F), 'kN/m', 'computed'), inp('σc,⊥ grade', grade.compPerp, 'N/mm²', 'BS 5268-2 Table 8 (wane permitted)'), inp('K3', k3, '', 'BS 5268-2 Table 17'), inp('K8', k8, '', 'BS 5268-2 cl. 2.10.11')]),
        trace(r2(leff), 'mm', 'computed', 'Leff = Lcl + a', 'BS 5268-7.5 effective span', [inp('Lcl', Lcl, 'mm', 'input'), inp('a', r2(a), 'mm', 'computed')]),
        trace(r3(mKNm), 'kNm', 'computed', 'M = F·Leff²/8', 'simply supported beam', [inp('F', r3(F), 'kN/m', 'computed'), inp('Leff', r2(leff), 'mm', 'computed')]),
        trace(r2(sigmaM), 'N/mm²', 'computed', 'σm = M/Z, Z = b·h²/6 = ' + Math.round(Z) + ' mm³', 'BS 5268-2 cl. 2.10.6', [inp('M', r3(mKNm), 'kNm', 'computed'), inp('Z', Math.round(Z), 'mm³', 'computed')]),
        trace(r2(sigmaMAdm), 'N/mm²', 'computed', 'σm,adm = grade × K2 × K3 × K7 × K8', 'BS 5268-2 Table 8 + cl. 2.10.6/2.10.11', [inp('grade bending', grade.bending, 'N/mm²', 'BS 5268-2 Table 8'), inp('K7', r3(k7), '', 'BS 5268-2 cl. 2.10.6'), inp('K8', k8, '', 'BS 5268-2 cl. 2.10.11')]),
        trace(r2(deflTotal), 'mm', 'computed', 'δ = 5·F·L⁴/(384·E·I) + 12·F·L²/(5·E·b·h)', 'BS 5268-2 cl. 2.10.7 (δ ≤ 0.003 × span)', [inp('bending δ', r2(deflB), 'mm', 'computed'), inp('shear δ', r3(deflS), 'mm', 'computed'), inp('Emean', E, 'N/mm²', 'BS 5268-2 Table 8 (load-sharing)')])
      ]
    };
  }

  // Load cases (BS 5268-2 Table 17 durations; IEM 7 m standard
  // truss): long — dead only (K3 1.0); medium — dead + rafter
  // imposed 0.75 on plan (K3 1.25); short — dead + 0.9 kN point
  // load at the tie midspan (K3 1.5); very-short — dead + imposed
  // + wind (K3 1.75). The ceiling imposed 0.25 kN/m² is LONG term
  // (IEM), so it is in EVERY case. Wind: q = 0.613×10⁻³·V²·Cpe
  // (IEM: V = 33 m/s, Cpe 0.9 → 0.6 kN/m² suction on the rafter,
  // Cpi 0.2 → 0.134 kN/m² on the tie).
  var ROOF_CASES = ['long', 'medium', 'short', 'very-short'];
  var ROOF_CASE_LABELS = { long: 'Long term — dead only', medium: 'Medium term — dead + imposed', short: 'Short term — dead + 0.9 kN point load on the tie', 'very-short': 'Very short term — dead + imposed + wind' };
  function roofCaseLoads(geom, P) {
    // P: spacingM, deadOnSlope (covering only, kN/m² slope),
    // imposedPlan, ceilingDead, ceilingImposed, windQ (kN/m² normal
    // to slope, or null when the wind case is blocked), windCpi,
    // pointLoadKN, purlinNodal {jointId: kN}, selfWeightNodal
    // {jointId: kN} (null on the first sizing pass), overhangM.
    var theta = geom.pitchDeg * Math.PI / 180;
    var sin = Math.sin(theta), cos = Math.cos(theta);
    // Top/bottom joints ordered along the span (by x) — the
    // tributary lengths below depend on the order, not on the
    // member list order.
    function orderedIds(role) {
      var ids = {};
      geom.members.forEach(function (m) { if (m.role === role) { ids[m.from] = 1; ids[m.to] = 1; } });
      return Object.keys(ids).sort(function (a, b) {
        return joint(a).x - joint(b).x;
      });
    }
    function joint(id) { return geom.joints.filter(function (j) { return j.id === id; })[0]; }
    var topIds = orderedIds('top');
    var botIds = orderedIds('bottom');
    function tribH(ids, id) {
      var i = ids.indexOf(id), j = joint(id);
      var prev = i > 0 ? joint(ids[i - 1]) : null, next = i < ids.length - 1 ? joint(ids[i + 1]) : null;
      var left = prev ? (j.x - prev.x) / 2 : 0, right = next ? (next.x - j.x) / 2 : 0;
      return left + right;
    }
    function tribS(ids, id) { return tribH(ids, id) / cos; }
    // Wind at a top joint: each tributary segment carries its own
    // outward normal — a segment on the LEFT slope (−sinθ, cosθ),
    // on the RIGHT slope (+sinθ, cosθ). Which slope a segment is
    // on comes from the segment's MIDPOINT x against the span
    // midpoint — not from whether it lies left or right of the
    // joint (the segment right of the left eave is still on the
    // left slope). At the apex the horizontal components cancel
    // and the vertical components add. The rafter suction is the
    // basic velocity pressure × Cpe (0.9, IEM); the tie pressure
    // is the basic pressure × Cpi (0.2) — NOT the suction × Cpi.
    var qBasic = P.windQBasic != null ? P.windQBasic : P.windQ;
    function windAtTop(id) {
      if (qBasic == null) return { fx: 0, fy: 0 };
      var i = topIds.indexOf(id), j = joint(id);
      var prev = i > 0 ? joint(topIds[i - 1]) : null, next = i < topIds.length - 1 ? joint(topIds[i + 1]) : null;
      var fx = 0, fy = 0;
      function addSegment(a, b) {
        var len = Math.hypot(b.x - a.x, b.y - a.y) / 2; // half the segment = the tributary
        var sgn = ((a.x + b.x) / 2 < geom.spanM / 2) ? -1 : 1;
        var f = qBasic * 0.9 * P.spacingM * len;
        fx += sgn * f * sin;
        fy += f * cos;
      }
      if (prev) addSegment(prev, j);
      if (next) addSegment(j, next);
      return { fx: fx, fy: fy };
    }
    var midTieId = geom.type === 'king' ? 'D' : 'D2';
    var out = {};
    ROOF_CASES.forEach(function (ck) {
      var L = {};
      geom.joints.forEach(function (j) { L[j.id] = { fx: 0, fy: 0 }; });
      var deadPlan = P.deadOnSlope / cos;
      topIds.forEach(function (id) {
        var th = tribH(topIds, id);
        L[id].fy -= deadPlan * P.spacingM * th; // covering (dead)
        if (ck === 'medium' || ck === 'very-short') L[id].fy -= P.imposedPlan * P.spacingM * th;
        if (ck === 'very-short') { var w = windAtTop(id); L[id].fx += w.fx; L[id].fy += w.fy; }
        if (P.purlinNodal && P.purlinNodal[id]) L[id].fy -= P.purlinNodal[id];
        if (P.selfWeightNodal && P.selfWeightNodal[id]) L[id].fy -= P.selfWeightNodal[id];
      });
      botIds.forEach(function (id) {
        var th = tribH(botIds, id);
        L[id].fy -= P.ceilingDead * P.spacingM * th;
        L[id].fy -= P.ceilingImposed * P.spacingM * th; // long term — every case
        if (ck === 'very-short' && qBasic != null) L[id].fy += qBasic * P.windCpi * P.spacingM * th; // internal pressure on the tie (basic pressure × Cpi), upward
        if (P.selfWeightNodal && P.selfWeightNodal[id]) L[id].fy -= P.selfWeightNodal[id];
      });
      if (ck === 'short' || ck === 'very-short') L[midTieId].fy -= (P.pointLoadKN || 0.9);
      // Overhang strip: its dead + imposed land on the eave joints,
      // its wind on the eave normal. The rafter cantilever itself is
      // checked as bending on the top chord (overhang-bending check).
      if (geom.overhangM > 0) {
        ['A', 'B'].forEach(function (id) {
          var oh = geom.overhangM;
          L[id].fy -= P.deadOnSlope * P.spacingM * oh;
          if (ck === 'medium' || ck === 'very-short') L[id].fy -= P.imposedPlan * P.spacingM * oh * cos;
          if (ck === 'very-short' && qBasic != null) {
            var sgn = id === 'A' ? -1 : 1;
            L[id].fx += sgn * qBasic * 0.9 * P.spacingM * oh * sin;
            L[id].fy += qBasic * 0.9 * P.spacingM * oh * cos;
          }
        });
      }
      out[ck] = L;
    });
    return out;
  }
  // Pin-jointed truss analysis: joint equilibrium, 2 equations per
  // joint, unknowns = member forces (tension positive) + Rx at the
  // left pin + Ry at each support. Returns {forces, reactions} or
  // null if the matrix is singular (a mechanism).
  function solveTruss(geom, jointLoads) {
    var joints = geom.joints, members = geom.members;
    var nJ = joints.length, nM = members.length;
    var leftId = geom.type === 'king' ? 'A' : 'A';
    var rightId = 'B';
    var idxJ = {};
    joints.forEach(function (j, i) { idxJ[j.id] = i; });
    var n = 2 * nJ;
    var A = [], b = [];
    for (var i = 0; i < n; i++) { A.push([]); for (var j2 = 0; j2 < n; j2++) A[i].push(0); b.push(0); }
    function jPos(id) { var j = joints[idxJ[id]]; return { x: j.x, y: j.y }; }
    members.forEach(function (m, mi) {
      var u = jPos(m.from), v = jPos(m.to);
      var len = Math.hypot(v.x - u.x, v.y - u.y);
      var ux = (v.x - u.x) / len, uy = (v.y - u.y) / len;
      // Force on the FROM joint points toward the TO joint (tension).
      A[2 * idxJ[m.from]][mi] += ux; A[2 * idxJ[m.from] + 1][mi] += uy;
      A[2 * idxJ[m.to]][mi] += -ux; A[2 * idxJ[m.to] + 1][mi] += -uy;
    });
    var rxCol = nM, ryLCol = nM + 1, ryRCol = nM + 2;
    A[2 * idxJ[leftId]][rxCol] += 1;
    A[2 * idxJ[leftId] + 1][ryLCol] += 1;
    A[2 * idxJ[rightId] + 1][ryRCol] += 1;
    joints.forEach(function (j) {
      var L = jointLoads[j.id] || { fx: 0, fy: 0 };
      b[2 * idxJ[j.id]] = -L.fx;
      b[2 * idxJ[j.id] + 1] = -L.fy;
    });
    var x = solveLinear(A, b);
    if (!x) return null;
    var forces = {};
    members.forEach(function (m, mi) { forces[m.id] = x[mi]; });
    return { forces: forces, reactions: { rx: x[rxCol], ryLeft: x[ryLCol], ryRight: x[ryRCol] } };
  }
  // One timber member, all load cases, one section (BS 5268-2).
  // Checks: tension (K14 width), compression (K12 buckling, λ ≤ 180
  // dead+imposed / 250 wind-reversal only), bending between panel
  // points (top chords — the chord as a beam under the full roof
  // load, conservative: the load actually arrives at the panel
  // points through the purlins), combined axial + bending (Euler
  // coefficient Keu for compression), overhang cantilever bending
  // (top chords at the eaves, when there is an overhang).
  function checkTimberMember(member, forcesByCase, ctx) {
    var grade = ctx.grade, k2 = ctx.k2, k8 = ctx.k8;
    var b = ctx.bMm, h = ctx.hMm, area = b * h;
    var Z = b * h * h / 6;
    var lenMm = member.lenM * 1000;
    var theta = ctx.theta, cos = Math.cos(theta);
    var checks = [];
    function chk(id, label, demand, capacity, clause, problem) {
      var ratio = capacity > 0 ? demand / capacity : 99;
      var c = { id: id, label: label, demand: r3(demand), capacity: r3(capacity), ratio: r3(ratio), result: ratio <= 1 ? 'pass' : 'fail', clause: clause, problem: ratio <= 1 ? '' : problem };
      checks.push(c);
      return c;
    }
    var worst = { ratio: 0, label: '', caseKey: '' };
    ROOF_CASES.forEach(function (ck) {
      if (ctx.cases.indexOf(ck) === -1) return;
      var k3 = k3Factor(ck);
      var F = (forcesByCase[ck] && forcesByCase[ck][member.id]) || 0; // kN, + tension
      var sigma = Math.abs(F) * 1000 / area;
      var k7 = k7Depth(h);
      // UDL on the chord between panel points (kN/m along the slope).
      var selfW = b * h * grade.rhoMean * 9.81 / 1e9;
      var wSlope = 0;
      if (member.role === 'top') {
        wSlope = (ctx.deadOnSlope + ((ck === 'medium' || ck === 'very-short') ? ctx.imposedPlan * cos : 0)) * ctx.spacingM + selfW;
      }
      var mKNm = member.role === 'top' ? wSlope * member.lenM * member.lenM / 8 : 0;
      var sigmaM = mKNm * 1e6 / Z;
      var sigmaMAdm = grade.bending * k2.bending * k3 * k7 * k8;
      if (F > 0.001) {
        var sigmaTAdm = grade.tension * k2.tension * k3 * k8 * k14Width(b);
        var cT = chk('tension-' + ck, 'Tension (' + ROOF_CASE_LABELS[ck] + ')', sigma, sigmaTAdm, 'BS 5268-2 Table 8 + cl. 2.10.11 (K8) + K14 (300/b)^0.11', 'Tension ' + r2(sigma) + ' N/mm² exceeds the permissible ' + r2(sigmaTAdm) + ' N/mm² in the ' + ck + ' case — use a bigger section or a stronger grade.');
        if (cT.ratio > worst.ratio) worst = { ratio: cT.ratio, label: 'tension', caseKey: ck };
        if (member.role === 'top') {
          var cTC = chk('combined-' + ck, 'Combined tension + bending (' + ROOF_CASE_LABELS[ck] + ')', sigma / sigmaTAdm + sigmaM / sigmaMAdm, 1.0, 'BS 5268-2 cl. 2.11 (σt/σt,adm + σm/σm,adm ≤ 1.0)', 'Combined tension + bending ratio ' + r2(sigma / sigmaTAdm + sigmaM / sigmaMAdm) + ' exceeds 1.0 in the ' + ck + ' case.');
          if (cTC.ratio > worst.ratio) worst = { ratio: cTC.ratio, label: 'combined tension+bending', caseKey: ck };
        }
      } else if (F < -0.001) {
        // Slenderness: effective length Le = 0.85L (BS 5268-2
        // Table 21 — ends effectively held in position and
        // partially restrained against rotation, which is what a
        // punched-metal-plate truss joint gives; the Nigerian
        // truss paper uses 0.85L). The fully-pinned 1.0L value is
        // more conservative — with 1.0L the 2.7 m Fink diagonals
        // exceed λ = 180 at every standard breadth (47 mm max),
        // so no section could pass at all. The 0.85L choice is
        // stated here and the λ value is shown on every
        // compression check, so the engineer can judge it.
        // In-plane Le = 0.85 × member length; out-of-plane Le =
        // 0.85 × 400 mm for chords (restrained by battens /
        // ceiling at close centres — stated assumption) and
        // 0.85 × member length for webs.
        var iIn = h / Math.sqrt(12), iOut = b / Math.sqrt(12);
        var leIn = 0.85 * lenMm, leOut = member.role === 'web' ? 0.85 * lenMm : 0.85 * 400;
        var lambda = Math.max(leIn / iIn, leOut / iOut);
        var limit = 180;
        var compInGravity = ROOF_CASES.some(function (c2) {
          return ctx.cases.indexOf(c2) !== -1 && c2 !== 'very-short' && (forcesByCase[c2] || {})[member.id] < -0.001;
        });
        if (!compInGravity) limit = 250; // wind-reversal only, cl. 2.11.4
        if (lambda > limit) {
          var cS = chk('slenderness-' + ck, 'Slenderness (' + ROOF_CASE_LABELS[ck] + ')', lambda, limit, 'BS 5268-2 cl. 2.11.4 (λ ≤ 180 dead+imposed, ≤ 250 wind-reversal only; Le = 0.85L, Table 21 partially-restrained ends)', 'Slenderness λ = ' + Math.round(lambda) + ' exceeds the limit ' + limit + ' — use a deeper section or add restraint.');
          if (cS.ratio > worst.ratio) worst = { ratio: cS.ratio, label: 'slenderness', caseKey: ck };
        }
        var k12 = k12Factor(lambda, grade.eMin / grade.compPar);
        if (k12 == null) {
          var cK = chk('buckling-' + ck, 'Buckling K12 (' + ROOF_CASE_LABELS[ck] + ')', lambda, 250, 'BS 5268-2 Table 22', 'Slenderness λ = ' + Math.round(lambda) + ' is over the Table 22 limit of 250.');
          if (cK.ratio > worst.ratio) worst = { ratio: cK.ratio, label: 'buckling', caseKey: ck };
        } else {
          var sigmaCAdm = grade.compPar * k2.compPar * k3 * k8 * k12;
          var cC = chk('compression-' + ck, 'Compression (' + ROOF_CASE_LABELS[ck] + ')', sigma, sigmaCAdm, 'BS 5268-2 cl. 2.11.5 (σc,adm = σc,g·K2·K3·K8·K12, Table 22)', 'Compression ' + r2(sigma) + ' N/mm² exceeds the permissible ' + r2(sigmaCAdm) + ' N/mm² (K12 ' + r3(k12) + ', λ ' + Math.round(lambda) + ') in the ' + ck + ' case — use a bigger section or a stronger grade.');
          if (cC.ratio > worst.ratio) worst = { ratio: cC.ratio, label: 'compression', caseKey: ck };
          if (member.role === 'top') {
            var sigmaE = Math.PI * Math.PI * grade.eMin / (lambda * lambda);
            var keu = 1 - 1.5 * sigma * k12 / sigmaE;
            if (keu <= 0) {
              var cE = chk('combined-' + ck, 'Combined compression + bending (' + ROOF_CASE_LABELS[ck] + ')', 99, 1.0, 'BS 5268-2 cl. 2.11 (Euler coefficient Keu ≤ 0)', 'Euler coefficient Keu is ' + r2(keu) + ' — the chord buckles before it bends. Use a deeper section.');
              if (cE.ratio > worst.ratio) worst = { ratio: cE.ratio, label: 'combined', caseKey: ck };
            } else {
              var combRatio = sigmaM / (sigmaMAdm * keu) + sigma / sigmaCAdm;
              var cCB = chk('combined-' + ck, 'Combined compression + bending (' + ROOF_CASE_LABELS[ck] + ')', combRatio, 1.0, 'BS 5268-2 cl. 2.11 (σm/(σm,adm·Keu) + σc/σc,adm ≤ 1.0, Keu = 1 − 1.5·σc·K12/σe)', 'Combined compression + bending ratio ' + r2(combRatio) + ' exceeds 1.0 in the ' + ck + ' case (Keu ' + r2(keu) + ').');
              if (cCB.ratio > worst.ratio) worst = { ratio: cCB.ratio, label: 'combined', caseKey: ck };
            }
          }
        }
      }
      if (member.role === 'top') {
        var cB = chk('bending-' + ck, 'Bending between panel points (' + ROOF_CASE_LABELS[ck] + ')', sigmaM, sigmaMAdm, 'BS 5268-2 cl. 2.10.6 (K7 depth, K8 load-sharing) — chord as a beam between panel points under the full roof load (conservative: the load actually arrives at the panel points through the purlins)', 'Bending stress ' + r2(sigmaM) + ' N/mm² exceeds the permissible ' + r2(sigmaMAdm) + ' N/mm² in the ' + ck + ' case — deepen the chord.');
        if (cB.ratio > worst.ratio) worst = { ratio: cB.ratio, label: 'bending', caseKey: ck };
      }
      // Overhang cantilever: the top chord at the eave carries the
      // overhang strip as a cantilever, M = w·oh²/2.
      if (member.role === 'top' && ctx.overhangM > 0 && (member.from === 'A' || member.to === 'B' || member.from === 'B' || member.to === 'A')) {
        var wOh = (ctx.deadOnSlope + ((ck === 'medium' || ck === 'very-short') ? ctx.imposedPlan * cos : 0)) * ctx.spacingM + selfW;
        var mOh = wOh * ctx.overhangM * ctx.overhangM / 2;
        var sigOh = mOh * 1e6 / Z;
        var cO = chk('overhang-' + ck, 'Overhang cantilever bending (' + ROOF_CASE_LABELS[ck] + ')', sigOh, sigmaMAdm, 'BS 5268-2 cl. 2.10.6 — cantilever M = w·oh²/2 at the eave', 'Overhang bending stress ' + r2(sigOh) + ' N/mm² exceeds the permissible ' + r2(sigmaMAdm) + ' N/mm² in the ' + ck + ' case — shorten the overhang or deepen the chord.');
        if (cO.ratio > worst.ratio) worst = { ratio: cO.ratio, label: 'overhang bending', caseKey: ck };
      }
    });
    var failReasons = [];
    checks.forEach(function (c) { if (c.result === 'fail') failReasons.push(c.label + ' — ' + c.problem); });
    return { checks: checks, pass: worst.ratio <= 1, worstRatio: r3(worst.ratio), worstLabel: worst.label, worstCase: worst.caseKey, failReasons: failReasons };
  }
  // Purlins: one per intermediate panel point, spanning between
  // trusses (simply supported, span = truss spacing). Sized on the
  // medium case (dead + imposed), verified on the long case too.
  // K8 = 1.0: purlins are at panel spacing (over 610 mm), so the
  // load-sharing factor does not apply to them. Wind suction on a
  // purlin is reported as an uplift the fixing must resist — it is
  // not a member check.
  function designRoofPurlins(geom, P) {
    var grade = TIMBER_GRADES[P.gradeKey];
    var k2 = k2Factor(P.serviceClass);
    var theta = geom.pitchDeg * Math.PI / 180, cos = Math.cos(theta);
    var out = [];
    geom.purlinPoints.forEach(function (pp) {
      var j = geom.joints.filter(function (jj) { return jj.id === pp.id; })[0];
      var topIds = (function () {
        var ids = {};
        geom.members.forEach(function (m) { if (m.role === 'top') { ids[m.from] = 1; ids[m.to] = 1; } });
        function jj(id) { return geom.joints.filter(function (x) { return x.id === id; })[0]; }
        return Object.keys(ids).sort(function (a, b) { return jj(a).x - jj(b).x; });
      })();
      var i = topIds.indexOf(pp.id);
      var prev = i > 0 ? geom.joints.filter(function (jj) { return jj.id === topIds[i - 1]; })[0] : null;
      var next = i < topIds.length - 1 ? geom.joints.filter(function (jj) { return jj.id === topIds[i + 1]; })[0] : null;
      var tribS = 0;
      if (prev) tribS += Math.hypot(j.x - prev.x, j.y - prev.y) / 2;
      if (next) tribS += Math.hypot(next.x - j.x, next.y - j.y) / 2;
      var spanM = P.spacingM;
      function sizeWith(selfW) {
        var wMed = (P.deadOnSlope + P.imposedPlan * cos) * tribS + selfW;
        var wLong = P.deadOnSlope * tribS + selfW;
        var best = null;
        TIMBER_SECTIONS.forEach(function (sec) {
          if (best) return;
          var b = sec[0], h = sec[1], area = b * h, Z = b * h * h / 6, I = b * Math.pow(h, 3) / 12;
          var ok = true, worstR = 0, checks = [];
          [['medium', wMed, 1.25], ['long', wLong, 1.0]].forEach(function (cw) {
            var w = cw[1], k3 = cw[2];
            var m = w * spanM * spanM / 8;
            var sigM = m * 1e6 / Z;
            var admM = grade.bending * k2.bending * k3 * k7Depth(h) * 1.0;
            var v = w * spanM / 2;
            var tau = 3 * v * 1000 / (2 * area);
            var admT = grade.shear * k2.shear * k3 * 1.0;
            var dB = 5 * w * Math.pow(spanM * 1000, 4) / (384 * grade.eMean * I);
            var dS = 12 * w * Math.pow(spanM * 1000, 2) / (5 * grade.eMean * b * h);
            var dTot = dB + dS, dAdm = 0.003 * spanM * 1000;
            var rs = [sigM / admM, tau / admT, dTot / dAdm];
            rs.forEach(function (r) { worstR = Math.max(worstR, r); });
            if (sigM > admM || tau > admT || dTot > dAdm) ok = false;
            checks.push({ caseKey: cw[0], mKNm: r3(m), sigmaM: r2(sigM), sigmaMAdm: r2(admM), tau: r3(tau), tauAdm: r3(admT), defl: r2(dTot), deflAdm: r2(dAdm) });
          });
          if (ok) best = { bMm: b, hMm: h, worstRatio: r3(worstR), checks: checks, wMed: r3(wMed) };
        });
        if (!best) {
          var sec = TIMBER_SECTIONS[TIMBER_SECTIONS.length - 1];
          best = { bMm: sec[0], hMm: sec[1], worstRatio: 99, checks: [], wMed: r3(wMed), failed: true };
        }
        return best;
      }
      var first = sizeWith(47 * 100 * grade.rhoMean * 9.81 / 1e9);
      var selfW2 = first.bMm * first.hMm * grade.rhoMean * 9.81 / 1e9;
      var sized = sizeWith(selfW2);
      var pOv = (P.overrides && P.overrides['P-' + pp.id]) || null;
      var uplift = null;
      if (P.windQBasic != null) {
        var wUp = (P.windQBasic * 0.9 - P.deadOnSlope) * tribS; // kN/m run, suction (basic pressure × Cpe 0.9) less dead
        if (wUp > 0) uplift = r3(wUp * spanM); // kN per purlin per truss bay
      }
      out.push({
        kind: 'roof-purlin', id: 'P-' + pp.id, atJoint: pp.id, tribSlopeM: r3(tribS),
        spanM: r3(spanM), bMm: sized.bMm, hMm: sized.hMm,
        wMedKNm: sized.wMed, worstRatio: sized.worstRatio,
        pass: (!sized.failed && sized.worstRatio <= 1) || !!(pOv && pOv.accepted),
        accepted: pOv && pOv.accepted ? pOv.accepted : null, override: pOv || null,
        failed: !!sized.failed, checks: sized.checks, upliftKN: uplift,
        selfWeightKNm: r3(selfW2),
        failReason: sized.failed ? 'No standard section up to ' + TIMBER_SECTIONS[TIMBER_SECTIONS.length - 1][0] + '×' + TIMBER_SECTIONS[TIMBER_SECTIONS.length - 1][1] + ' mm passes — shorten the truss spacing or the panel length.' : ''
      });
    });
    return out;
  }
  // Size one truss (all its members) for all cases, iterating the
  // self-weight: pass 1 sizes without member self-weight, later
  // passes add each member's weight (half to each end joint) and
  // re-size, up to 3 passes or until the sections stop changing.
  function designRoofTruss(geom, P, opts) {
    var grade = TIMBER_GRADES[opts.gradeKey];
    var k2 = k2Factor(opts.serviceClass);
    var k8 = k8Sharing(opts.spacingMm, opts.trussCount);
    var cases = ROOF_CASES.slice();
    if (opts.windBlocked) cases = cases.filter(function (c) { return c !== 'very-short'; });
    var purlinNodal = {};
    (opts.purlins || []).forEach(function (p) {
      purlinNodal[p.atJoint] = p.selfWeightKNm * opts.spacingMm / 1000;
    });
    var sections = {};
    geom.members.forEach(function (m) { sections[m.id] = TIMBER_SECTIONS[0].slice(); });
    var solved = null, passCount = 0, changed = true;
    while (changed && passCount < 3) {
      passCount++;
      changed = false;
      var selfNodal = null;
      if (passCount > 1) {
        selfNodal = {};
        geom.members.forEach(function (m) {
          var sec = sections[m.id];
          var w = sec[0] * sec[1] * grade.rhoMean * 9.81 / 1e9 * m.lenM; // kN
          selfNodal[m.from] = (selfNodal[m.from] || 0) + w / 2;
          selfNodal[m.to] = (selfNodal[m.to] || 0) + w / 2;
        });
      }
      var loads = roofCaseLoads(geom, {
        spacingM: opts.spacingMm / 1000, deadOnSlope: P.deadOnSlope, imposedPlan: P.imposedPlan,
        ceilingDead: P.ceilingDead, ceilingImposed: P.ceilingImposed,
        windQ: opts.windBlocked ? null : P.windQBasic, windQBasic: P.windQBasic, windCpi: P.windCpi,
        pointLoadKN: 0.9, purlinNodal: purlinNodal, selfWeightNodal: selfNodal
      });
      var forcesByCase = {}, reactionsByCase = {};
      var singular = false;
      cases.forEach(function (ck) {
        var s = solveTruss(geom, loads[ck]);
        if (!s) { singular = true; return; }
        forcesByCase[ck] = s.forces;
        reactionsByCase[ck] = s.reactions;
      });
      if (singular) return { singular: true, members: [], pass: false, worstRatio: 99, failReasons: ['The truss analysis is singular — the geometry is a mechanism. Check the span and pitch.'] };
      solved = { forcesByCase: forcesByCase, reactionsByCase: reactionsByCase, loads: loads };
      geom.members.forEach(function (m) {
        var ov = (opts.overrides && opts.overrides[m.id]) || null;
        if (ov && isNum(ov.bMm) && isNum(ov.hMm)) {
          if (sections[m.id][0] !== ov.bMm || sections[m.id][1] !== ov.hMm) { sections[m.id] = [ov.bMm, ov.hMm]; changed = true; }
          return;
        }
        var picked = null;
        TIMBER_SECTIONS.forEach(function (sec) {
          if (picked) return;
          var res = checkTimberMember(m, forcesByCase, {
            grade: grade, k2: k2, k8: k8, bMm: sec[0], hMm: sec[1],
            theta: geom.pitchDeg * Math.PI / 180, spacingM: opts.spacingMm / 1000,
            deadOnSlope: P.deadOnSlope, imposedPlan: P.imposedPlan,
            overhangM: geom.overhangM, cases: cases
          });
          if (res.pass) picked = sec.slice();
        });
        var next = picked || TIMBER_SECTIONS[TIMBER_SECTIONS.length - 1].slice();
        if (next[0] !== sections[m.id][0] || next[1] !== sections[m.id][1]) { sections[m.id] = next; changed = true; }
      });
      if (!opts.includeSelfWeight) break;
    }
    // Final member records with their checks at the sized sections.
    var members = geom.members.map(function (m) {
      var sec = sections[m.id];
      var res = checkTimberMember(m, solved.forcesByCase, {
        grade: grade, k2: k2, k8: k8, bMm: sec[0], hMm: sec[1],
        theta: geom.pitchDeg * Math.PI / 180, spacingM: opts.spacingMm / 1000,
        deadOnSlope: P.deadOnSlope, imposedPlan: P.imposedPlan,
        overhangM: geom.overhangM, cases: cases
      });
      var ov = (opts.overrides && opts.overrides[m.id]) || null;
      var govForce = {};
      cases.forEach(function (ck) { govForce[ck] = r3(solved.forcesByCase[ck][m.id]); });
      var steps = [trace(r3(Math.abs(govForce[res.worstCase] || 0)), 'kN', 'computed', 'Member force in the governing ' + (res.worstCase || 'medium') + ' case — pin-jointed truss analysis (joint equilibrium, Gaussian elimination)', 'BS 5268-2 member forces by the method of joints', [inp('section', sec[0] + '×' + sec[1], 'mm', 'sized'), inp('grade', opts.gradeKey, '', 'input'), inp('span', geom.spanM, 'm', 'from the drawing'), inp('pitch', geom.pitchDeg, '°', 'input')])];
      return {
        kind: 'roof-member', id: m.id, role: m.role, from: m.from, to: m.to, lengthM: m.lenM,
        bMm: sec[0], hMm: sec[1], gradeKey: opts.gradeKey,
        forces: govForce, design: res, pass: res.pass || !!(ov && ov.accepted),
        accepted: ov && ov.accepted ? ov.accepted : null, override: ov || null,
        worstRatio: res.worstRatio, steps: steps
      };
    });
    // Bearing at the wall plate: the largest vertical reaction over
    // the cases, on the eave top-chord breadth × plate width.
    var eaveSec = sections[geom.type === 'king' ? 'AC' : 'AP1'];
    var maxRy = 0, maxCase = '';
    cases.forEach(function (ck) {
      var r = Math.max(Math.abs(solved.reactionsByCase[ck].ryLeft), Math.abs(solved.reactionsByCase[ck].ryRight));
      if (r > maxRy) { maxRy = r; maxCase = ck; }
    });
    var sigmaPerp = maxRy * 1000 / (eaveSec[0] * opts.plateWidthMm);
    var sigmaPerpAdm = grade.compPerp * k2.compPerp * k3Factor(maxCase || 'medium') * k8;
    var bearingRatio = sigmaPerpAdm > 0 ? sigmaPerp / sigmaPerpAdm : 99;
    // Deflection by the unit-load method (δ = Σ nNL/(Emean·A)) on
    // the medium case — and the long case; the larger governs.
    // The unit load is 1 kN vertical at the apex.
    function unitDeflection(caseKey) {
      var unit = {};
      geom.joints.forEach(function (j) { unit[j.id] = { fx: 0, fy: 0 }; });
      unit.C.fy = -1;
      var u = solveTruss(geom, unit);
      if (!u) return null;
      var sum = 0;
      geom.members.forEach(function (m) {
        var sec = sections[m.id];
        var n = u.forces[m.id], N = solved.forcesByCase[caseKey][m.id];
        // N is in kN — ×1000 to Newtons: δ in mm = n·N·L/(E·A).
        sum += n * (N * 1000) * (m.lenM * 1000) / (grade.eMean * sec[0] * sec[1]);
      });
      return Math.abs(sum);
    }
    var deflMed = unitDeflection('medium');
    var deflLong = unitDeflection('long');
    var defl = Math.max(deflMed || 0, deflLong || 0);
    var deflCase = (deflMed || 0) >= (deflLong || 0) ? 'medium' : 'long';
    var deflAdm = 0.003 * geom.spanM * 1000;
    var deflRatio = deflAdm > 0 ? defl / deflAdm : 99;
    // Computed dead build-up per m² on plan (for the Fix-it that
    // carries it back into the Phase A loads): covering on plan +
    // purlins + truss self-weight + ceiling.
    var timberW = 0;
    geom.members.forEach(function (m) {
      var sec = sections[m.id];
      timberW += sec[0] * sec[1] * grade.rhoMean * 9.81 / 1e9 * m.lenM;
    });
    var purlinW = 0;
    (opts.purlins || []).forEach(function (p) { purlinW += p.selfWeightKNm * opts.spacingMm / 1000; });
    var planArea = geom.spanM * opts.spacingMm / 1000;
    var buildup = {
      coveringPlan: r3(P.coveringWeight / Math.cos(geom.pitchDeg * Math.PI / 180)),
      purlinPlan: r3(purlinW / planArea),
      timberPlan: r3(timberW / planArea),
      ceiling: r3(P.ceilingDead),
      total: 0
    };
    buildup.total = r3(buildup.coveringPlan + buildup.purlinPlan + buildup.timberPlan + buildup.ceiling);
    var worstRatio = 0, failReasons = [];
    members.forEach(function (m) {
      worstRatio = Math.max(worstRatio, m.worstRatio);
      if (!m.pass) failReasons.push(m.id + ': ' + m.design.failReasons.join('; '));
    });
    worstRatio = Math.max(worstRatio, bearingRatio, deflRatio);
    if (bearingRatio > 1) failReasons.push('Bearing at the wall plate — reaction ' + r2(maxRy) + ' kN on ' + eaveSec[0] + '×' + opts.plateWidthMm + ' mm gives ' + r2(sigmaPerp) + ' N/mm² over the permissible ' + r2(sigmaPerpAdm) + ' N/mm².');
    if (deflRatio > 1) failReasons.push('Truss deflection ' + r2(defl) + ' mm over the limit ' + r2(deflAdm) + ' mm (0.003 × span).');
    return {
      singular: false, members: members, pass: worstRatio <= 1, worstRatio: r3(worstRatio),
      failReasons: failReasons, passes: passCount, cases: cases,
      forcesByCase: solved.forcesByCase, reactionsByCase: solved.reactionsByCase,
      bearing: {
        reactionKN: r3(maxRy), caseKey: maxCase, sigmaPerp: r2(sigmaPerp), sigmaPerpAdm: r2(sigmaPerpAdm),
        sigmaPerpNoWane: r2(grade.compPerpNoWane * k2.compPerp * k3Factor(maxCase || 'medium') * k8),
        ratio: r3(bearingRatio), pass: bearingRatio <= 1, plateWidthMm: opts.plateWidthMm, chordBreadthMm: eaveSec[0]
      },
      deflection: {
        valueMm: r2(defl), caseKey: deflCase, limitMm: r2(deflAdm), ratio: r3(deflRatio), pass: deflRatio <= 1,
        note: 'Unit-load method δ = Σ nNL/(Emean·A), ' + deflCase + ' case governs. Limit 0.003 × span (BS 5268-2 cl. 2.10.7).'
      },
      buildup: buildup,
      k8: k8
    };
  }
  // Pitch gate (pure): null / out of the 15–45° standard range
  // blocks the timber roof — the site never invents a pitch. A
  // pitch outside 15–45° is allowed but flagged by name (the
  // engineer records it); the truss types are only stated for the
  // standard range.
  function pitchStatus(designSettings) {
    var s = designSettings || defaultDesignSettings();
    var p = s.pitchDeg;
    if (!isNum(p) || p <= 0) return { blocked: true, pitchDeg: null, outOfRange: false, message: 'No roof pitch entered — timber roof design is blocked. Enter the pitch (degrees, standard range 15–45°) on the Roof page. The drawing is 2D plans, so the pitch cannot be read from it, and the site never invents one. Loads still run; the roof shows "needs pitch".' };
    if (p < 15 || p > 45) return { blocked: false, pitchDeg: p, outOfRange: true, message: 'Pitch ' + p + '° is outside the standard 15–45° range for trussed rafters (BS 5268-3). The design still runs — the deviation is flagged by name — but confirm the truss type with the engineer.' };
    return { blocked: false, pitchDeg: p, outOfRange: false, message: '' };
  }
  // Roof design (Phase F, spec §5.6): timber truss (default) or
  // concrete slab. Only the chosen option is designed and shown.
  function designRoof(loads, layouts, project, designSettings, overrides) {
    var ds = designSettings || defaultDesignSettings();
    var settings = loads.settings;
    var topIdx = layouts.length - 1;
    var topFloor = (project && project.storeys && project.storeys[topIdx]) || {};
    var topLayout = layouts[topIdx] || {};
    var roofOverrides = (overrides && overrides.roof) || {};
    if (ds.roofType === 'slab') {
      // Flat-roof alternative: the Phase C slab design on the roof
      // plan, with the roof loads. Blocked until the build-up is
      // entered — it has no default (the 4.6 kN/m² flagship figure
      // is a TEST input, never a default).
      var buildUp = settings.roof && settings.roof.deadBuildUp;
      var access = !!(settings.roof && settings.roof.access);
      var imposed = access ? 1.5 : 0.75;
      if (!isNum(buildUp)) {
        return {
          type: 'slab', blocked: true, blockedReason: 'No roof dead build-up entered — the concrete roof slab cannot be designed without it. Enter the build-up (kN/m²) on the Loads page. The build-up has no default. Loads still run; the roof shows "needs build-up".',
          spanM: null, pitchDeg: ds.pitchDeg, slabs: [], count: 0, passCount: 0, failCount: 0, worst: []
        };
      }
      var cover = AN.coverFor(settings.exposure, settings.fcu);
      var coverMm = cover.permitted ? cover.coverMm : 25;
      var h = settings.slabThicknessMm;
      var gk = h * 24 / 1000 + buildUp;
      var nSlab = 1.4 * gk + 1.6 * imposed;
      var panels = ((loads.perFloor[topIdx] || {}).panels || []);
      var slabs = [];
      panels.forEach(function (panel) {
        var key = topIdx + ':' + panel.id;
        var ov = (overrides.slabs && overrides.slabs[key]) || null;
        if (panel.groundBearing) {
          slabs.push({ kind: 'roof-slab', id: panel.id, floorIndex: topIdx, roomName: panel.roomName, use: panel.use, groundBearing: true, undesigned: false, design: null, pass: null, accepted: null, override: ov || null, reason: 'Ground-bearing slab — it bears on the ground, not on beams, so it is not designed as a suspended slab.' });
          return;
        }
        // The roof imposed (0.75 / 1.5) replaces the room qk — a
        // roof panel is always designable once the build-up is
        // entered; there is no "no imposed load" undesigned case.
        var ctx = { n: nSlab, gk: gk, qk: imposed, h: h, fcu: settings.fcu, fy: settings.fy, coverMm: coverMm };
        var d = designSlabPanel(panel, ctx, ov);
        var accepted = ov && ov.accepted;
        slabs.push({ kind: 'roof-slab', id: panel.id, floorIndex: topIdx, roomName: panel.roomName, use: panel.use, groundBearing: false, undesigned: false, design: d, pass: d.pass || !!accepted, accepted: accepted || null, override: ov || null, reason: null, nSlab: r3(nSlab), gkSlab: r3(gk) });
      });
      var designed = slabs.filter(function (s) { return !s.groundBearing && !s.undesigned; });
      var passCount = designed.filter(function (s) { return s.pass; }).length;
      var worst = designed.slice().sort(function (a, b) { return (b.design.worstRatio || 0) - (a.design.worstRatio || 0); }).slice(0, 5)
        .map(function (s) { return { id: s.id, floorIndex: s.floorIndex, ratio: s.design.worstRatio, reasons: s.design.failReasons }; });
      return {
        type: 'slab', blocked: false, blockedReason: '', spanM: null, pitchDeg: ds.pitchDeg,
        buildUp: buildUp, imposed: imposed, nSlab: r3(nSlab), slabs: slabs,
        count: slabs.length, designedCount: designed.length, passCount: passCount, failCount: designed.length - passCount,
        worst: worst, pass: passCount === designed.length && designed.length > 0, worstRatio: worst.length ? worst[0].ratio : 0
      };
    }
    // Timber truss (default).
    var pitch = pitchStatus(ds);
    var spanInfo = deriveRoofSpan(topFloor.walls || []);
    var grade = TIMBER_GRADES[ds.timberGrade];
    var covering = TIMBER_COVERINGS[ds.coveringKey];
    var coveringWeight = isNum(ds.coveringWeightOverride) ? ds.coveringWeightOverride : covering.weight;
    var windSpeed = settings.wind && settings.wind.speedMs;
    var windBlocked = !isNum(windSpeed) || windSpeed <= 0;
    var windQBasic = windBlocked ? null : 0.613e-3 * windSpeed * windSpeed; // basic velocity pressure q (IEM: V = 33 m/s → 0.668 kN/m²)
    var windQ = windQBasic == null ? null : windQBasic * 0.9; // rafter suction, Cpe 0.9 (IEM) — the tie uses the basic pressure × Cpi 0.2, not the suction × Cpi
    var base = {
      type: 'timber', blocked: false, blockedReason: '', spanM: spanInfo.spanM, lengthM: spanInfo.lengthM,
      orientation: spanInfo.orientation, coverageA: spanInfo.coverageA, coverageB: spanInfo.coverageB,
      flagged: spanInfo.flagged, flagReason: spanInfo.flagReason,
      pitchDeg: ds.pitchDeg, pitchOutOfRange: pitch.outOfRange, pitchMessage: pitch.message,
      gradeKey: ds.timberGrade, serviceClass: ds.serviceClass, spacingMm: ds.roofSpacingMm,
      coveringKey: ds.coveringKey, coveringLabel: covering.label, coveringOrigin: covering.origin,
      coveringWeight: coveringWeight, coveringWeightSource: isNum(ds.coveringWeightOverride) ? (ds.coveringWeightSource || 'engineer-entered override') : covering.label,
      overhangMm: ds.roofOverhangMm, wallPlateWidthMm: ds.wallPlateWidthMm, ceilingLoad: ds.ceilingLoad,
      windSpeedMs: windBlocked ? null : windSpeed, windQ: windQ == null ? null : r3(windQ),
      windBlocked: windBlocked,
      windNote: windBlocked
        ? 'No wind speed entered — the very-short-term wind case is BLOCKED (Phase A wind gate). Gravity cases still run. Enter the wind speed on the Loads page to run the wind case.'
        : 'Wind speed ' + windSpeed + ' m/s (Phase A setting) — q = 0.613×10⁻³·V²·Cpe = ' + r3(windQ) + ' kN/m² suction on the rafter (Cpe 0.9, IEM 7 m standard truss), Cpi 0.2 on the tie.',
      trusses: [], members: [], purlins: [], count: 0, passCount: 0, failCount: 0, worst: []
    };
    if (pitch.blocked) {
      base.blocked = true; base.blockedReason = pitch.message;
      return base;
    }
    if (spanInfo.spanM == null) {
      base.blocked = true; base.blockedReason = spanInfo.flagReason;
      return base;
    }
    var typeInfo = trussTypeForSpan(spanInfo.spanM);
    base.trussType = typeInfo.type;
    base.trussNote = typeInfo.note;
    if (!typeInfo.type) {
      base.blocked = true; base.blockedReason = typeInfo.note;
      return base;
    }
    var spacingM = ds.roofSpacingMm / 1000;
    var count = Math.floor(spanInfo.lengthM / spacingM) + 1;
    if (count < 2) count = 2;
    var actualSpacingMm = Math.round(spanInfo.lengthM / (count - 1) * 1000);
    base.trussCount = count;
    base.actualSpacingMm = actualSpacingMm;
    var geom = trussGeometry(typeInfo.type, spanInfo.spanM, ds.pitchDeg, ds.roofOverhangMm);
    var roofAccess = !!(settings.roof && settings.roof.access);
    var P = {
      deadOnSlope: coveringWeight, imposedPlan: roofAccess ? 1.5 : 0.75, // roof imposed follows the Phase A access setting (0.75 no-access / 1.5 access)
      ceilingDead: ds.ceilingLoad, ceilingImposed: 0.25,
      windQ: windQ, windQBasic: windQBasic, windCpi: 0.2, coveringWeight: coveringWeight
    };
    var purlins = designRoofPurlins(geom, {
      gradeKey: ds.timberGrade, serviceClass: ds.serviceClass, spacingM: actualSpacingMm / 1000,
      deadOnSlope: coveringWeight, imposedPlan: roofAccess ? 1.5 : 0.75, windQBasic: windQBasic,
      overrides: roofOverrides
    });
    var truss = designRoofTruss(geom, P, {
      gradeKey: ds.timberGrade, serviceClass: ds.serviceClass, spacingMm: actualSpacingMm,
      plateWidthMm: ds.wallPlateWidthMm, trussCount: count,
      windBlocked: windBlocked, includeSelfWeight: true, purlins: purlins,
      overrides: roofOverrides
    });
    if (truss.singular) {
      base.blocked = true; base.blockedReason = truss.failReasons[0];
      return base;
    }
    // Purlin bearing on the top chord (checked now the chord section
    // is known): reaction per purlin over purlin breadth × chord
    // breadth, vs compression perpendicular.
    var eaveChord = truss.members.filter(function (m) { return m.role === 'top'; })[0];
    var k2p = k2Factor(ds.serviceClass);
    var k8p = k8Sharing(actualSpacingMm, count);
    purlins.forEach(function (p) {
      var R = p.wMedKNm * p.spanM / 2; // kN
      var sig = R * 1000 / (p.bMm * eaveChord.bMm);
      var adm = grade.compPerp * k2p.compPerp * k3Factor('medium') * k8p;
      p.bearingReactionKN = r3(R);
      p.bearingSigma = r2(sig);
      p.bearingAdm = r2(adm);
      p.bearingRatio = r3(sig / adm);
      if (sig / adm > p.worstRatio) p.worstRatio = r3(sig / adm);
      if (sig > adm) { p.pass = false; p.failReason = 'Bearing on the top chord ' + r2(sig) + ' N/mm² over the permissible ' + r2(adm) + ' N/mm².'; }
    });
    var members = truss.members.map(function (m) {
      m.floorIndex = topIdx;
      return m;
    });
    var passCount = members.filter(function (m) { return m.pass; }).length;
    var purlinPass = purlins.filter(function (p) { return p.pass; }).length;
    var worst = members.slice().sort(function (a, b) { return (b.worstRatio || 0) - (a.worstRatio || 0); }).slice(0, 5)
      .map(function (m) { return { id: m.id, floorIndex: topIdx, ratio: m.worstRatio, reasons: m.design.failReasons }; });
    // Holding-down: net uplift in the very-short case — the smallest
    // (most negative) vertical reaction at either support.
    var uplift = 0;
    if (!windBlocked && truss.reactionsByCase['very-short']) {
      var rv = truss.reactionsByCase['very-short'];
      uplift = Math.max(0, -Math.min(rv.ryLeft, rv.ryRight));
    }
    // Reconciliation vs Phase A: Phase A carries the roof load to the
    // top-floor beams from the ENGINEER'S entered build-up (or
    // nothing, if none was entered); Phase F computes the timber
    // build-up from the sized sections. The two are different
    // quantities and Phase F does NOT change the Phase A takedown —
    // the Fix-it "apply the computed build-up" carries the computed
    // figure into the loads setting and re-runs the loads.
    var phaseABuildUp = settings.roof && settings.roof.deadBuildUp;
    base.trusses = [{ id: 'T1', geometry: geom, members: members }];
    base.members = members;
    base.purlins = purlins;
    base.count = count;
    base.passCount = passCount;
    base.failCount = members.length - passCount;
    base.purlinPassCount = purlinPass;
    base.purlinFailCount = purlins.length - purlinPass;
    base.worst = worst;
    base.worstRatio = truss.worstRatio;
    base.pass = truss.pass && purlinPass === purlins.length;
    base.failReasons = truss.failReasons.slice();
    if (purlinPass !== purlins.length) base.failReasons.push('Purlins: ' + (purlins.length - purlinPass) + ' of ' + purlins.length + ' fail.');
    base.reactionsByCase = truss.reactionsByCase;
    base.forcesByCase = truss.forcesByCase;
    base.bearing = truss.bearing;
    base.deflection = truss.deflection;
    base.buildup = truss.buildup;
    base.k8 = truss.k8;
    base.sizingPasses = truss.passes;
    base.upliftKN = r3(uplift);
    base.holdingDownNote = uplift > 0
      ? 'Net uplift ' + r3(uplift) + ' kN at a truss end in the very-short-term (wind) case — holding-down straps must resist it at every truss end (BS 5268-3: straps 30×2.5 mm minimum at max 2 m centres, fixed to at least 3 trusses).'
      : 'No net uplift in the very-short-term (wind) case — the dead load holds every truss end down. Holding-down straps are still required by BS 5268-3 (30×2.5 mm minimum at max 2 m centres, fixed to at least 3 trusses); the straps also give the lateral restraint the bracing needs.';
    base.bracingNote = 'Bracing (BS 5268-3 Annex A, standard bracing up to 17 m span): diagonal rafter bracing + longitudinal bracing at the apex and at every node (braced-node spacing ≤ 4.2 m on rafters, ≤ 3.7 m on ceiling ties where some longitudinal bracing is omitted); chevron bracing for duopitch spans over 8 m. Bracing members minimum 22×97 mm, nailed to every truss with 2 × 3.35×65 mm galvanised nails. The site sizes members — it does not draw the bracing diagram; the truss designer details all bracing and fixings. Truss spacing here is ' + actualSpacingMm + ' mm (standard bracing requires ≤ 600 mm).';
    base.phaseABuildUp = isNum(phaseABuildUp) ? phaseABuildUp : null;
    base.reconciliationNote = isNum(phaseABuildUp)
      ? 'Phase A carries the roof to the top-floor beams from the entered build-up ' + phaseABuildUp + ' kN/m²; Phase F computes the timber build-up as ' + truss.buildup.total + ' kN/m² on plan (covering ' + truss.buildup.coveringPlan + ' + purlins ' + truss.buildup.purlinPlan + ' + truss self-weight ' + truss.buildup.timberPlan + ' + ceiling ' + truss.buildup.ceiling + '). The two differ because they are different build-ups — Phase F does not change the Phase A takedown. Use "Apply the computed build-up" to carry ' + truss.buildup.total + ' kN/m² into the loads and re-run them.'
      : 'Phase A carries NO roof dead load to the top-floor beams (no build-up entered); Phase F computes the timber build-up as ' + truss.buildup.total + ' kN/m² on plan (covering ' + truss.buildup.coveringPlan + ' + purlins ' + truss.buildup.purlinPlan + ' + truss self-weight ' + truss.buildup.timberPlan + ' + ceiling ' + truss.buildup.ceiling + '). Phase F does not change the Phase A takedown. Use "Apply the computed build-up" to carry ' + truss.buildup.total + ' kN/m² into the loads and re-run them.';
    return base;
  }

  /* ---------- Fix-it (§7) ---------- */
  // Proposals are data; the UI applies them by writing the override into
  // project.analysis.designOverrides and re-running computeDesign — every
  // fix is re-verified by a full re-run before it can show as passing.
  function fixProposalsFor(member, designSettings) {
    var proposals = [];
    var ds = designSettings || defaultDesignSettings();
    if (member.kind === 'beam' || member.kind === 'transfer') {
      var h = member.h || (member.design && member.design.h) || 450;
      var b = member.b || (member.design && member.design.b) || 225;
      if (h < ds.maxBeamDepthMm) proposals.push({ id: 'deepen-50', label: 'Deepen the beam by 50 mm', detail: 'Depth ' + h + ' mm → ' + Math.min(h + 50, ds.maxBeamDepthMm) + ' mm (maximum ' + ds.maxBeamDepthMm + ' mm). Re-runs the design.' });
      proposals.push({ id: 'tighten-links', label: 'Tighten the links', detail: 'Link spacing 25 mm closer (minimum 75 mm). Re-runs the design.' });
      proposals.push({ id: 'widen-75', label: 'Widen the beam by 75 mm', detail: 'Width ' + b + ' mm → ' + (b + 75) + ' mm. Re-runs the design.' });
    }
    if (member.kind === 'column') {
      var s = Math.max(member.design.b, member.design.h);
      if (s < ds.maxColSizeMm) proposals.push({ id: 'enlarge-75', label: 'Enlarge the column by 75 mm', detail: 'Section ' + member.design.b + '×' + member.design.h + ' mm → ' + Math.min(s + 75, ds.maxColSizeMm) + ' mm square. Re-runs the design.' });
      proposals.push({ id: 'tighten-links', label: 'Tighten the links', detail: 'Link spacing 25 mm closer (minimum 75 mm). Re-runs the design.' });
    }
    if (member.kind === 'slab' || member.kind === 'roof-slab') {
      if (member.kind === 'slab' && member.design) {
        var hS = member.design.h;
        if (hS < ds.maxSlabThicknessMm) proposals.push({ id: 'thicken-25', label: 'Thicken the slab by 25 mm', detail: 'Slab thickness ' + hS + ' mm → ' + Math.min(hS + 25, ds.maxSlabThicknessMm) + ' mm for ALL slabs (one thickness per project). Re-runs the loads — self-weight changes — and the whole design.' });
        proposals.push({ id: 'tighter-spacing', label: 'Tighten the bars at the governing position', detail: 'Spacing 25 mm closer at the governing position (minimum 75 mm). Re-runs the design.' });
        proposals.push({ id: 'larger-bars', label: 'Use larger bars at the governing position', detail: 'Next bar diameter up at the same spacing. Re-runs the design.' });
      } else if (member.kind === 'roof-slab' && member.design) {
        var hR = member.design.h;
        if (hR < ds.maxSlabThicknessMm) proposals.push({ id: 'thicken-25', label: 'Thicken the roof slab by 25 mm', detail: 'Roof slab thickness ' + hR + ' mm → ' + Math.min(hR + 25, ds.maxSlabThicknessMm) + ' mm for ALL slabs (one thickness per project). Re-runs the loads — self-weight changes — and the whole design.' });
        proposals.push({ id: 'tighter-spacing', label: 'Tighten the bars at the governing position', detail: 'Spacing 25 mm closer at the governing position (minimum 75 mm). Re-runs the design.' });
        proposals.push({ id: 'larger-bars', label: 'Use larger bars at the governing position', detail: 'Next bar diameter up at the same spacing. Re-runs the design.' });
      }
    }
    if (member.kind === 'roof-member' && member.design) {
      // Next section up: 'deeper' keeps the breadth and deepens
      // (first section with a bigger area at a depth >= the current
      // one — area alone is NOT the rule: for a compression member
      // governed by out-of-plane slenderness a narrower-but-deeper
      // section, e.g. 35×97 for a 47×72 diagonal, makes λ worse).
      // 'wider' raises the breadth at a depth >= the current one
      // (the slenderness fix — the thin dimension governs λ out of
      // plane). At the maximum breadth (47 mm) no wider section
      // exists and none is offered.
      var curB = member.bMm || 47, curH = member.hMm || 100, curArea = curB * curH;
      var nextSec = null, widerSec = null;
      TIMBER_SECTIONS.forEach(function (sec) {
        if (!nextSec && sec[0] >= curB && sec[1] >= curH && sec[0] * sec[1] > curArea) nextSec = sec;
        if (!widerSec && sec[0] > curB && sec[1] >= curH && sec[0] * sec[1] > curArea) widerSec = sec;
      });
      if (nextSec) proposals.push({ id: 'deeper-section', label: 'Use a deeper section (' + nextSec[0] + '×' + nextSec[1] + ' mm)', detail: 'Section ' + member.bMm + '×' + member.hMm + ' mm → ' + nextSec[0] + '×' + nextSec[1] + ' mm for this member in every truss. Re-runs the design.' });
      if (widerSec) proposals.push({ id: 'wider-section', label: 'Use a wider section (' + widerSec[0] + '×' + widerSec[1] + ' mm)', detail: 'Section ' + member.bMm + '×' + member.hMm + ' mm → ' + widerSec[0] + '×' + widerSec[1] + ' mm for this member in every truss (the wider breadth cuts the out-of-plane slenderness). Re-runs the design.' });
      if (ds.roofSpacingMm > 400) proposals.push({ id: 'closer-spacing', label: 'Space the trusses 100 mm closer', detail: 'Truss spacing ' + ds.roofSpacingMm + ' mm → ' + Math.max(400, ds.roofSpacingMm - 100) + ' mm (minimum 400 mm). Every truss carries less load. Re-runs the design.' });
      var grades = ['C16', 'C24', 'TR26'];
      var gi = grades.indexOf(member.gradeKey || ds.timberGrade);
      if (gi !== -1 && gi < grades.length - 1) proposals.push({ id: 'stronger-grade', label: 'Use a stronger grade (' + grades[gi + 1] + ')', detail: 'Timber grade ' + grades[gi] + ' → ' + grades[gi + 1] + ' for every truss member. Re-runs the design.' });
      if (isNum(ds.pitchDeg) && ds.pitchDeg < 45) proposals.push({ id: 'steeper-pitch', label: 'Steepen the pitch by 5°', detail: 'Pitch ' + ds.pitchDeg + '° → ' + Math.min(45, ds.pitchDeg + 5) + '° (maximum 45°). A steeper pitch shortens the chord forces. Re-runs the design.' });
    }
    if (member.kind === 'roof-purlin') {
      if (ds.roofSpacingMm > 400) proposals.push({ id: 'closer-spacing', label: 'Space the trusses 100 mm closer', detail: 'Truss spacing ' + ds.roofSpacingMm + ' mm → ' + Math.max(400, ds.roofSpacingMm - 100) + ' mm (minimum 400 mm). Every purlin spans less. Re-runs the design.' });
    }
    if (member.kind === 'roof' && member.buildup) {
      proposals.push({ id: 'apply-buildup', label: 'Apply the computed build-up (' + member.buildup.total + ' kN/m²) to the loads', detail: 'Carries the computed timber build-up into the Phase A roof dead build-up and re-runs the loads — the top-floor beams then carry the timber roof load. The loads confirmation goes stale until re-confirmed.' });
    }
    if (member.kind === 'footing') {
      if (member.L < ds.maxFootingSizeMm || member.B < ds.maxFootingSizeMm) proposals.push({ id: 'enlarge-150', label: 'Enlarge the base by 150 mm each way', detail: 'Base ' + member.L + ' × ' + member.B + ' mm → ' + Math.min(member.L + 150, ds.maxFootingSizeMm) + ' × ' + Math.min(member.B + 150, ds.maxFootingSizeMm) + ' mm (maximum ' + ds.maxFootingSizeMm + ' mm). Re-runs the design.' });
      if (member.h < ds.maxFootingDepthMm) proposals.push({ id: 'deepen-50', label: 'Deepen the pad by 50 mm', detail: 'Depth ' + member.h + ' mm → ' + Math.min(member.h + 50, ds.maxFootingDepthMm) + ' mm (maximum ' + ds.maxFootingDepthMm + ' mm). Re-runs the design.' });
      proposals.push({ id: 'more-steel', label: 'Use more steel in the governing direction', detail: 'Next bar diameter up (or tighter band spacing if already the largest bar) in the direction that governs. Re-runs the design.' });
    }
    if (member.kind === 'stair' && member.design) {
      var waist = member.design.h, trial = member.design.trialH;
      if (trial > waist && trial <= ds.maxStairWaistMm) proposals.push({ id: 'thicken-waist', label: 'Thicken the waist to ' + trial + ' mm', detail: 'Waist ' + waist + ' mm → ' + trial + ' mm (the span/20 trial for this flight) for ALL stairs — one waist for the whole project. Re-runs the loads — self-weight changes — and the whole design.' });
      else if (waist < ds.maxStairWaistMm) proposals.push({ id: 'thicken-25', label: 'Thicken the waist by 25 mm', detail: 'Waist ' + waist + ' mm → ' + Math.min(waist + 25, ds.maxStairWaistMm) + ' mm for ALL stairs — one waist for the whole project. Re-runs the loads and the whole design.' });
      proposals.push({ id: 'larger-bars', label: 'Use larger main bars', detail: 'Next bar diameter up at the same spacing.' });
      proposals.push({ id: 'tighter-spacing', label: 'Tighten the main bars', detail: 'Spacing 25 mm closer (minimum 75 mm). Re-runs the design.' });
    }
    if (member.kind !== 'roof') proposals.push({ id: 'accept', label: 'Accept as-is (engineer sign-off)', detail: 'Records the engineer\'s name and reason; the member shows as accepted, not passing.' });
    return proposals;
  }
  function applyFixToOverrides(overrides, member, fixId, engineerName, designSettings) {
    var norm = normalizeBeamOverrides(overrides || {});
    var ov = norm.overrides;
    ov.beams = ov.beams || {}; ov.columns = ov.columns || {}; ov.transfers = ov.transfers || {}; ov.slabs = ov.slabs || {};
    var ds = designSettings || defaultDesignSettings();
    var applied = null;
    var loadsChange = null;
    var designChange = null; // design-settings change (spacing / grade / pitch) — the caller applies it via saveDesignSettings and re-runs
    if (member.kind === 'beam' || member.kind === 'transfer') {
      var store = member.kind === 'beam' ? ov.beams : ov.transfers;
      // Beam keys are floor-qualified (floorIndex:id) — a bare beam id
      // changed the beam on EVERY floor (Phase C floor-leak fix).
      // Transfer ids (TBn) are project-unique, so they stay bare.
      var key = member.kind === 'beam' ? member.floorIndex + ':' + member.id : member.id;
      var cur = store[key] || {};
      var curH = member.h || (member.design && member.design.h) || (member.design && member.design.spans && member.design.spans[0] && member.design.spans[0].h) || 450;
      var curB = member.b || (member.design && member.design.b) || (member.design && member.design.spans && member.design.spans[0] && member.design.spans[0].b) || 225;
      var curSp = (member.design && member.design.links && member.design.links.spacing) ||
        (member.design && member.design.spans && member.design.spans[0] && member.design.spans[0].links && member.design.spans[0].links.spacing) || 300;
      if (fixId === 'deepen-50') {
        var h = cur.depthMm || curH;
        cur.depthMm = Math.min(h + 50, ds.maxBeamDepthMm);
        applied = 'Depth ' + h + ' mm → ' + cur.depthMm + ' mm';
      } else if (fixId === 'widen-75') {
        var b = cur.widthMm || curB;
        cur.widthMm = b + 75;
        applied = 'Width ' + b + ' mm → ' + cur.widthMm + ' mm';
      } else if (fixId === 'tighten-links') {
        var sp = cur.linkSpacingMm || curSp;
        cur.linkSpacingMm = Math.max(75, sp - 25);
        applied = 'Link spacing ' + sp + ' mm → ' + cur.linkSpacingMm + ' mm';
      } else if (fixId === 'accept') {
        cur.accepted = { by: engineerName || '', note: 'Accepted as-is by the engineer.' };
        applied = 'Accepted as-is by ' + (engineerName || 'the engineer');
      }
      if (applied) { cur.by = engineerName || ''; store[key] = cur; }
    } else if (member.kind === 'column') {
      var ckey = member.floorIndex + ':' + member.id;
      var ccur = ov.columns[ckey] || {};
      if (fixId === 'enlarge-75') {
        var s = (ccur.sizeMm && ccur.sizeMm[0]) || Math.max(member.design.b, member.design.h);
        var ns = Math.min(s + 75, ds.maxColSizeMm);
        ccur.sizeMm = [ns, ns];
        applied = 'Section ' + s + ' mm → ' + ns + ' mm square';
      } else if (fixId === 'tighten-links') {
        var csp = ccur.linkSpacingMm || member.design.linkSpacing;
        ccur.linkSpacingMm = Math.max(75, csp - 25);
        applied = 'Link spacing ' + csp + ' mm → ' + ccur.linkSpacingMm + ' mm';
      } else if (fixId === 'accept') {
        ccur.accepted = { by: engineerName || '', note: 'Accepted as-is by the engineer.' };
        applied = 'Accepted as-is by ' + (engineerName || 'the engineer');
      }
      if (applied) { ccur.by = engineerName || ''; ov.columns[ckey] = ccur; }
    } else if (member.kind === 'footing') {
      // Footing overrides are keyed by the ground column id (unique on
      // the ground floor). A proposed-column footing uses the key
      // 'NCn' (its new column id) via the proposal UI.
      ov.footings = ov.footings || {};
      var fkey = member.id;
      var fcur = ov.footings[fkey] || {};
      if (fixId === 'enlarge-150') {
        var nL = Math.min((fcur.Lmm || member.L) + 150, ds.maxFootingSizeMm);
        var nB = Math.min((fcur.Bmm || member.B) + 150, ds.maxFootingSizeMm);
        fcur.Lmm = nL; fcur.Bmm = nB;
        applied = 'Base ' + member.L + ' × ' + member.B + ' mm → ' + nL + ' × ' + nB + ' mm';
      } else if (fixId === 'deepen-50') {
        var nh = Math.min((fcur.hMm || member.h) + 50, ds.maxFootingDepthMm);
        fcur.hMm = nh;
        applied = 'Pad depth ' + member.h + ' mm → ' + nh + ' mm';
      } else if (fixId === 'more-steel') {
        // Governing direction: the flexure direction with the higher
        // required/provided ratio (or the failing band check).
        var govDir = 'x';
        if (member.yFlex && member.xFlex && member.yFlex.flexureRatio > member.xFlex.flexureRatio) govDir = 'y';
        var govBars = govDir === 'x' ? (member.xFlex && member.xFlex.bars) : (member.yFlex && member.yFlex.bars);
        if (govBars) {
          var diaIdx = FOOTING_BAR_DIAS.indexOf(govBars.dia);
          var field = govDir === 'x' ? 'xBars' : 'yBars';
          var curB2 = fcur[field] || { dia: govBars.dia, spacingBand: govBars.spacingBand, spacingOuter: govBars.spacingOuter };
          if (diaIdx < FOOTING_BAR_DIAS.length - 1) {
            curB2.dia = FOOTING_BAR_DIAS[diaIdx + 1];
            applied = govDir.toUpperCase() + '-direction bars Y' + govBars.dia + ' → Y' + curB2.dia + ' (same spacing)';
          } else {
            curB2.spacingBand = Math.max(75, (curB2.spacingBand || govBars.spacingBand) - 25);
            applied = govDir.toUpperCase() + '-direction band spacing ' + govBars.spacingBand + ' mm → ' + curB2.spacingBand + ' mm';
          }
          fcur[field] = curB2;
        }
      } else if (fixId === 'accept') {
        fcur.accepted = { by: engineerName || '', note: 'Accepted as-is by the engineer.' };
        applied = 'Accepted as-is by ' + (engineerName || 'the engineer');
      }
      if (applied) { fcur.by = engineerName || ''; ov.footings[fkey] = fcur; }
    } else if (member.kind === 'slab' || member.kind === 'roof-slab') {
      var skey = member.floorIndex + ':' + member.id;      var scur = ov.slabs[skey] || {};
      var gov = member.design && member.design.governingPosition;
      // The governing position's bar field: xMid -> xBars, yMid -> yBars,
      // xSup -> topXBars, ySup -> topYBars.
      var govField = gov ? ({ xMid: 'xBars', yMid: 'yBars', xSup: 'topXBars', ySup: 'topYBars' }[gov.key] || 'xBars') : 'xBars';
      if (fixId === 'thicken-25') {
        // ONE thickness per project: the fix changes the loads setting,
        // not a slab override — the caller applies loadsChange to the
        // loads settings and re-runs the loads (self-weight changes).
        var nh = Math.min((member.design.h || 150) + 25, ds.maxSlabThicknessMm);
        loadsChange = { slabThicknessMm: nh };
        applied = 'Slab thickness ' + member.design.h + ' mm → ' + nh + ' mm for all slabs (loads re-run)';
      } else if (fixId === 'tighter-spacing' && gov) {
        var curBars = scur[govField] || (gov.bars ? { dia: gov.bars.dia, spacing: gov.bars.spacing } : null);
        if (curBars) {
          scur[govField] = { dia: curBars.dia, spacing: Math.max(75, curBars.spacing - 25) };
          applied = 'Bars at the ' + gov.label + ' ' + curBars.dia + ' @ ' + curBars.spacing + ' → ' + scur[govField].dia + ' @ ' + scur[govField].spacing;
        }
      } else if (fixId === 'larger-bars' && gov) {
        var curBars2 = scur[govField] || (gov.bars ? { dia: gov.bars.dia, spacing: gov.bars.spacing } : null);
        var nextDia = curBars2 ? SLAB_BAR_DIAS[Math.min(SLAB_BAR_DIAS.indexOf(curBars2.dia) + 1, SLAB_BAR_DIAS.length - 1)] : 10;
        if (curBars2) {
          scur[govField] = { dia: nextDia, spacing: curBars2.spacing };
          applied = 'Bars at the ' + gov.label + ' ' + curBars2.dia + ' @ ' + curBars2.spacing + ' → ' + nextDia + ' @ ' + curBars2.spacing;
        }
      } else if (fixId === 'accept') {
        scur.accepted = { by: engineerName || '', note: 'Accepted as-is by the engineer.' };
        applied = 'Accepted as-is by ' + (engineerName || 'the engineer');
      }
      // Thicken-25 changes the loads setting, not a slab override — do
      // not store an empty override record for the panel.
      if (applied && fixId !== 'thicken-25') { scur.by = engineerName || ''; ov.slabs[skey] = scur; }
    } else if (member.kind === 'stair') {
      var stKey = member.floorIndex + ':' + member.id;
      ov.stairs = ov.stairs || {};
      var stCur = ov.stairs[stKey] || {};
      var dSt = member.design || {};
      if (fixId === 'thicken-waist' || fixId === 'thicken-25') {
        // ONE waist per project: the fix changes the loads setting,
        // not a stair override — the caller applies loadsChange to
        // the loads settings and re-runs the loads (self-weight
        // changes, confirmation goes stale by fingerprint).
        var nh = fixId === 'thicken-waist' ? dSt.trialH : Math.min((dSt.h || 150) + 25, ds.maxStairWaistMm);
        loadsChange = { stairWaistMm: nh };
        applied = 'Waist ' + (dSt.h || 150) + ' mm → ' + nh + ' mm for all stairs (loads re-run)';
      } else if (fixId === 'larger-bars' || fixId === 'tighter-spacing') {
        var curBars = stCur.mainBars || (dSt.mainBars ? { dia: dSt.mainBars.dia, spacing: dSt.mainBars.spacing } : null);
        if (curBars) {
          if (fixId === 'larger-bars') {
            var nextDia = SLAB_BAR_DIAS[Math.min(SLAB_BAR_DIAS.indexOf(curBars.dia) + 1, SLAB_BAR_DIAS.length - 1)];
            stCur.mainBars = { dia: nextDia, spacing: curBars.spacing };
            applied = 'Main bars Y' + curBars.dia + ' @ ' + curBars.spacing + ' → Y' + nextDia + ' @ ' + curBars.spacing;
          } else {
            stCur.mainBars = { dia: curBars.dia, spacing: Math.max(75, curBars.spacing - 25) };
            applied = 'Main bars Y' + curBars.dia + ' @ ' + curBars.spacing + ' → Y' + curBars.dia + ' @ ' + stCur.mainBars.spacing;
          }
        }
      } else if (fixId === 'accept') {
        stCur.accepted = { by: engineerName || '', note: 'Accepted as-is by the engineer.' };
        applied = 'Accepted as-is by ' + (engineerName || 'the engineer');
      }
      // Thicken-waist / thicken-25 change the loads setting, not a
      // stair override — do not store an empty override record.
      if (applied && fixId !== 'thicken-waist' && fixId !== 'thicken-25') { stCur.by = engineerName || ''; ov.stairs[stKey] = stCur; }
    } else if (member.kind === 'roof-member') {
      // Truss-member overrides are keyed by member id (AC, AD, CD…)
      // — one member set per project, so the override applies to
      // that member in EVERY truss. Spacing / grade / pitch fixes
      // change the design settings, not an override.
      ov.roof = ov.roof || {};
      var rkey = member.id;
      var rcur = ov.roof[rkey] || {};
      if (fixId === 'deeper-section' || fixId === 'wider-section') {
        // Same selection as fixProposalsFor: deeper = bigger area
        // at a depth >= the current one; wider = bigger breadth at
        // a depth >= the current one. Never a narrower section.
        var curArea = (member.bMm || 47) * (member.hMm || 100);
        var nextSec = null, widerSec = null;
        TIMBER_SECTIONS.forEach(function (sec) {
          if (!nextSec && sec[0] >= (member.bMm || 47) && sec[1] >= (member.hMm || 100) && sec[0] * sec[1] > curArea) nextSec = sec;
          if (!widerSec && sec[0] > (member.bMm || 47) && sec[1] >= (member.hMm || 100) && sec[0] * sec[1] > curArea) widerSec = sec;
        });
        var pick = fixId === 'deeper-section' ? nextSec : widerSec;
        if (pick) {
          rcur.bMm = pick[0]; rcur.hMm = pick[1];
          applied = 'Section ' + member.bMm + '×' + member.hMm + ' mm → ' + pick[0] + '×' + pick[1] + ' mm for ' + member.id + ' in every truss';
        }
      } else if (fixId === 'closer-spacing') {
        var ns = Math.max(400, (ds.roofSpacingMm || 600) - 100);
        designChange = { roofSpacingMm: ns };
        applied = 'Truss spacing ' + ds.roofSpacingMm + ' mm → ' + ns + ' mm';
      } else if (fixId === 'stronger-grade') {
        var grades = ['C16', 'C24', 'TR26'];
        var gi = grades.indexOf(member.gradeKey || ds.timberGrade);
        if (gi !== -1 && gi < grades.length - 1) {
          designChange = { timberGrade: grades[gi + 1] };
          applied = 'Timber grade ' + grades[gi] + ' → ' + grades[gi + 1];
        }
      } else if (fixId === 'steeper-pitch') {
        var np = Math.min(45, (ds.pitchDeg || 22.5) + 5);
        designChange = { pitchDeg: np };
        applied = 'Pitch ' + ds.pitchDeg + '° → ' + np + '°';
      } else if (fixId === 'accept') {
        rcur.accepted = { by: engineerName || '', note: 'Accepted as-is by the engineer.' };
        applied = 'Accepted as-is by ' + (engineerName || 'the engineer');
      }
      if (applied && !designChange) { rcur.by = engineerName || ''; ov.roof[rkey] = rcur; }
    } else if (member.kind === 'roof-purlin') {
      ov.roof = ov.roof || {};
      var pkey = 'P-' + member.atJoint;
      var pcur = ov.roof[pkey] || {};
      if (fixId === 'closer-spacing') {
        var ns2 = Math.max(400, (ds.roofSpacingMm || 600) - 100);
        designChange = { roofSpacingMm: ns2 };
        applied = 'Truss spacing ' + ds.roofSpacingMm + ' mm → ' + ns2 + ' mm';
      } else if (fixId === 'accept') {
        pcur.accepted = { by: engineerName || '', note: 'Accepted as-is by the engineer.' };
        applied = 'Accepted as-is by ' + (engineerName || 'the engineer');
      }
      if (applied && !designChange) { pcur.by = engineerName || ''; ov.roof[pkey] = pcur; }
    } else if (member.kind === 'roof') {
      if (fixId === 'apply-buildup' && member.buildup) {
        // The computed timber build-up goes into the Phase A loads
        // setting — the caller applies loadsChange and re-runs the
        // loads (the confirmation goes stale by fingerprint).
        loadsChange = { roofDeadBuildUp: member.buildup.total };
        applied = 'Computed timber build-up ' + member.buildup.total + ' kN/m² applied to the roof dead build-up (loads re-run)';
      }
    }
    return { overrides: ov, applied: applied, dropped: norm.dropped, loadsChange: loadsChange, designChange: designChange };
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- exports ---------- */
  var design = {
    MUST_VERIFY: MUST_VERIFY,
    KPRIME: KPRIME,
    BAR_AREAS: BAR_AREAS,
    defaultDesignSettings: defaultDesignSettings,
    normalizeDesignSettings: normalizeDesignSettings,
    pickBars: pickBars,
    designFlexure: designFlexure,
    shearVc: shearVc,
    designLinks: designLinks,
    deflectionCheck: deflectionCheck,
    METHOD_LABELS: METHOD_LABELS,
    METHOD_LABELS_SHORT: METHOD_LABELS_SHORT,
    solveLineFrame: solveLineFrame,
    solverColumnMoments: solverColumnMoments,
    solveContinuousBeam: solveContinuousBeam,
    coefficientsApply: coefficientsApply,
    coefficientMoments: coefficientMoments,
    designBeamLine: designBeamLine,
    // Phase H3 — deep beams (CIRIA Guide 2, BS 8110).
    designDeepBeamSpan: designDeepBeamSpan,
    isDeepSpan: isDeepSpan,
    deepBeamLimit: deepBeamLimit,
    columnMoments: columnMoments,
    interactionCurve: interactionCurve,
    momentCapacity: momentCapacity,
    designColumn: designColumn,
    spansFromBeamRows: spansFromBeamRows,
    designTransferBeams: designTransferBeams,
    resolveTransferLoads: resolveTransferLoads,
    designFooting: designFooting,
    designFootings: designFootings,
    designStairFlight: designStairFlight,
    designStairs: designStairs,
    storeyHeightStatus: storeyHeightStatus,
    designRoof: designRoof,
    designTimberRafter: designTimberRafter,
    deriveRoofSpan: deriveRoofSpan,
    trussTypeForSpan: trussTypeForSpan,
    trussGeometry: trussGeometry,
    solveTruss: solveTruss,
    roofCaseLoads: roofCaseLoads,
    checkTimberMember: checkTimberMember,
    designRoofPurlins: designRoofPurlins,
    designRoofTruss: designRoofTruss,
    pitchStatus: pitchStatus,
    TIMBER_GRADES: TIMBER_GRADES,
    TIMBER_COVERINGS: TIMBER_COVERINGS,
    TIMBER_SECTIONS: TIMBER_SECTIONS,
    K3_DURATION: K3_DURATION,
    k2Factor: k2Factor,
    k3Factor: k3Factor,
    k7Depth: k7Depth,
    k8Sharing: k8Sharing,
    k14Width: k14Width,
    k12Factor: k12Factor,
    designTransferColumns: designTransferColumns,
    pickFootingBars: pickFootingBars,
    designFootingFlexure: designFootingFlexure,
    punchingCheck: punchingCheck,
    checkFootingOverlaps: checkFootingOverlaps,
    bearingStatus: bearingStatus,
    normalizeBeamOverrides: normalizeBeamOverrides,
    designSlabPanel: designSlabPanel,
    pickSlabBars: pickSlabBars,
    table313: table313,
    interpSlab: interpSlab,
    TABLE314: TABLE314,
    TABLE315: TABLE315,
    TABLE312: TABLE312,
    slabCase: slabCase,
    computeDesign: computeDesign,
    fixProposalsFor: fixProposalsFor,
    applyFixToOverrides: applyFixToOverrides
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = design;
  if (typeof window !== 'undefined') A2S.design = design;
})();
