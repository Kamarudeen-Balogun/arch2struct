/* Arch2Struct — analysis phase, Phase H1: 2D plane-frame stiffness solver (js/solver.js)
 *
 * Pure deterministic calculation module — no DOM, no dates, no randomness.
 * UMD-style like js/engine.js and js/analysis.js: window.A2S.solver in
 * the browser, module.exports in Node.
 *
 * METHOD (checked against published sources before building — see
 * ~/workspace/arch2struct/analysis-factcheck.md, "Phase H1" section):
 * the matrix stiffness (displacement) method for plane frames, as in
 * Hibbeler, Structural Analysis (any recent edition), and the published
 * worked notes that reproduce it:
 *   - simuveliq.com/en/structural-analysis/ ("Structural analysis of
 *     frames and structures by the stiffness method"): 3 DOF per joint
 *     (x, y, rotation); member stiffness terms EA/L (axial), 12EI/L^3
 *     and 6EI/L^2 (shear), 4EI/L and 2EI/L (moment); loads replaced by
 *     fixed-end forces applied at the joints with the opposite sign;
 *     restrained DOF removed; K.u = F solved; member forces from the
 *     displacements plus the fixed-end forces.
 *   - indiaconcivilengineering.com/book/structural-analysis/ch07-matrix-methods/
 *     7-3-stiffness-method-for-plane-trusses-and-frames/: local 6x6 frame
 *     element matrix, transformation k = T^T.k'.T, assembly, solve
 *     K_ff.D_f = P_f - P_Ff, member forces f' = k'.d' + f'_F.
 *   - eduapphub.com/apps/continuous-beam-and-frame-solver: fixed-end
 *     forces for UDL wL/2 and wL^2/12; for a point load P at a (b = L-a):
 *     shears Pb^2(3a+b)/L^3 and Pa^2(a+3b)/L^3, moments Pab^2/L^2 and
 *     Pa^2b/L^2; reactions R = K.d - F at the fixed DOF.
 * Fixed-end values used here (verified against the sources above):
 *   UDL w (downward, kN/m): shear wL/2 each end, moments wL^2/12.
 *   Point load P (downward, kN) at a from node 1 (b = L-a):
 *     shears P.b^2.(3a+b)/L^3 and P.a^2.(a+3b)/L^3,
 *     moments P.a.b^2/L^2 and P.a^2.b/L^2.
 *   Propped cantilever (UDL): reactions 3wL/8 (prop) and 5wL/8 (fixed),
 *     support moment wL^2/8, max sagging 9wL^2/128 at 3L/8 from the prop
 *     (3dengineeringtrainer.netlify.app + eduapphub.com, agreeing).
 *
 * SIGN CONVENTIONS (fixed by the validation tests in test/verify-solver.mjs):
 *   - Global axes: x right, y up, rotation counter-clockwise positive.
 *   - Local axes: x' from node 1 to node 2; y' = x' rotated +90 deg (CCW).
 *   - Element force vector f (forces ON the element, same sign
 *     convention as the DOF): f = k.d_local + f0, where f0 is the
 *     fixed-end force vector (forces on the element).
 *   - Returned member forces use engineering signs:
 *       axial: tension positive (= -f[0] at node 1: tension pulls
 *         the element outward, i.e. in -x' at node 1).
 *       shearStart: internal shear at node 1, positive as dM/dx
 *         (= f[1]); shearEnd: internal shear at node 2 (= -f[4]).
 *       momentStart / momentEnd: internal bending moments, SAGGING
 *         positive (= -f[2] at node 1, f[5] at node 2: a CCW moment
 *         on the element at its left end is hogging).
 *       maxSagging / maxHogging: extremes of the internal moment
 *         diagram M(x) = momentStart + shearStart.x - w.x^2/2
 *         - sum of point loads left of x, sampled at 101 stations
 *         plus every point-load position.
 *   - Reactions: the force the support exerts on the structure: the
 *     recovered element end forces at a support node ARE the support
 *     reaction plus any joint load applied there, so
 *     R = sum(element forces at the node) - (joint load at the node),
 *     in global axes; moment reaction counter-clockwise positive.
 *   - Equilibrium check: for every case the solver reports
 *     sumFx, sumFy, sumM (reactions + applied loads, about the
 *     origin) and the residual against the applied totals — a bad
 *     solve is detectable, not silent. A residual above 1e-6 of the
 *     applied total throws instead of returning a wrong answer.
 *
 * SCOPE (Phase H1 only — spec §4.2C, §10 Phase H):
 *   - 2D plane frames only: beams + columns, prismatic members,
 *     linear elastic, small displacements. No shear walls, no
 *     transfer/deep beams, no seismic, no second-order (P-delta)
 *     effects — those are later phases (H2/H3) or a ProtaStructure
 *     handoff, and are flagged, not forced through this solver.
 *   - Supports: any combination of restrained ux / uy / rz per node.
 *     Pinned base = ux + uy restrained, rz free (spec §4.1 default);
 *     fixed base = all three restrained (preference).
 *   - Loads: joint loads (fx, fy, mz), member UDL (downward, kN/m)
 *     and member point loads (downward, kN, at distance a from node 1).
 *     No inclined members loads other than along the member axis:
 *     a UDL is transverse to the member (vertical for beams, horizontal
 *     for columns is NOT modelled — a column UDL is treated as acting
 *     transverse to the column, i.e. horizontally; the caller must not
 *     put gravity UDL on a column).
 *   - The solver does NOT apply load factors or pattern loading: the
 *     caller supplies the factored loads for ONE load case per call.
 *     Pattern loading (all / alternate spans) is the caller's job —
 *     js/design.js runs the three cases and takes the governing values,
 *     exactly as the substitute frame does.
 *   - E is an input per element (kN/m^2). Where every member has the
 *     same E the forces depend only on the I ratios and E cancels;
 *     js/design.js passes E = (20 + 0.2.fcu) GPa (BS 8110-2 value —
 *     MUST-VERIFY, see the fact-check file: not re-checked against
 *     BS 8110-2 this pass; it affects only reported displacements,
 *     never the design forces when E is uniform).
 *
 * VALIDATION STATUS (stated, not hidden):
 *   - Validated in test/verify-solver.mjs against hand calculations
 *     (simply supported beam, propped cantilever, portal frame with
 *     lateral load, continuous 3-span beam vs BS 8110 Table 3.5) and
 *     against the coefficient method on the flagship frame.
 *   - A live ProtaStructure cross-check on the samples is still OWED:
 *     it needs a trial import and was NOT done here. The UI and the
 *     report say so wherever the solver method is named.
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function r3(v) { return Math.round(v * 1000) / 1000; }

  /* ---------- fixed-end forces (forces ON the element) ---------- */
  // Member loads: { udl (kN/m, downward), points: [{ a (m from node 1), P (kN, downward) }] }.
  // Returns f0 = [N1, V1, M1, N2, V2, M2] in local DOF sign convention:
  // the forces the supports exert ON the element when both ends are
  // held fixed (v up, theta CCW positive). For a downward UDL the
  // supports push up wL/2 at each end; the left-end moment on the
  // element is CCW (+wL^2/12, hogging) and the right-end moment is CW
  // (-wL^2/12). k.d is in the same convention (forces on the element),
  // so the member end forces are f = k.d + f0 — mixing in the
  // element-on-joint sign here was a real bug (caught 31 Dec 2026 by
  // the cantilever check: it flipped the reactions). The equivalent
  // nodal loads in the global equation are -f0.
  function fixedEndForces(L, loads) {
    var f0 = [0, 0, 0, 0, 0, 0];
    var w = (loads && isNum(loads.udl)) ? loads.udl : 0;
    if (w) {
      f0[1] += w * L / 2;
      f0[2] += w * L * L / 12;
      f0[4] += w * L / 2;
      f0[5] += -w * L * L / 12;
    }
    var pts = (loads && loads.points) || [];
    pts.forEach(function (p) {
      var a = p.a, P = p.P;
      if (!isNum(a) || !isNum(P) || P === 0) return;
      if (a < 0 || a > L) throw new Error('Solver: point load at a = ' + a + ' m is outside the member (L = ' + L + ' m).');
      var b = L - a;
      f0[1] += P * b * b * (3 * a + b) / (L * L * L);
      f0[2] += P * a * b * b / (L * L);
      f0[4] += P * a * a * (a + 3 * b) / (L * L * L);
      f0[5] += -P * a * a * b / (L * L);
    });
    return f0;
  }

  /* ---------- local 6x6 stiffness matrix ---------- */
  function localStiffness(E, A, I, L) {
    var EA_L = E * A / L;
    var EI = E * I;
    var a = 12 * EI / (L * L * L), b = 6 * EI / (L * L);
    var c = 4 * EI / L, d = 2 * EI / L;
    return [
      [EA_L, 0, 0, -EA_L, 0, 0],
      [0, a, b, 0, -a, b],
      [0, b, c, 0, -b, d],
      [-EA_L, 0, 0, EA_L, 0, 0],
      [0, -a, -b, 0, a, -b],
      [0, b, d, 0, -b, c]
    ];
  }

  /* ---------- Gaussian elimination with partial pivoting ---------- */
  // Solves A.x = b (A is n x n, dense). Returns x. Throws on a
  // (near-)singular matrix instead of returning a wrong answer.
  function solveLinear(A, b) {
    var n = b.length;
    var M = A.map(function (row, i) { var r = row.slice(); r.push(b[i]); return r; });
    var scale = 0;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) scale = Math.max(scale, Math.abs(M[i][j]));
    if (scale === 0) throw new Error('Solver: zero stiffness matrix — the structure has no stiffness in a free direction.');
    var tol = 1e-12 * scale;
    for (var c = 0; c < n; c++) {
      var piv = c, pivAbs = Math.abs(M[c][c]);
      for (var r = c + 1; r < n; r++) {
        if (Math.abs(M[r][c]) > pivAbs) { piv = r; pivAbs = Math.abs(M[r][c]); }
      }
      if (pivAbs < tol) throw new Error('Solver: singular stiffness matrix (pivot ' + pivAbs + ' at DOF ' + c + ') — the structure is a mechanism or unrestrained. Check the supports.');
      if (piv !== c) { var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp; }
      for (var r2 = c + 1; r2 < n; r2++) {
        var fac = M[r2][c] / M[c][c];
        if (fac === 0) continue;
        for (var cc = c; cc <= n; cc++) M[r2][cc] -= fac * M[c][cc];
      }
    }
    var x = [];
    for (var i2 = 0; i2 < n; i2++) x.push(0);
    for (var rr = n - 1; rr >= 0; rr--) {
      var sum = M[rr][n];
      for (var cc2 = rr + 1; cc2 < n; cc2++) sum -= M[rr][cc2] * x[cc2];
      x[rr] = sum / M[rr][rr];
    }
    return x;
  }

  /* ---------- the solver ---------- */
  // model: {
  //   nodes: [{ id, x, y }] — coordinates in metres.
  //   elements: [{ id, node1, node2, E (kN/m^2), A (m^2), I (m^4),
  //                loads: { udl, points: [{ a, P }] } }] — E/A/I required.
  //   supports: { nodeId: { ux: bool, uy: bool, rz: bool } } — true = restrained.
  //   jointLoads: [{ node, fx, fy, mz }] — kN, kN, kN.m (optional).
  // }
  // Returns {
  //   displacements: { nodeId: { ux (m), uy (m), rz (rad) } },
  //   memberForces: [{ id, node1, node2, L, axial, shearStart, shearEnd,
  //                    momentStart, momentEnd, maxSagging, maxSaggingAt,
  //                    maxHogging, maxHoggingAt }],
  //   reactions: { nodeId: { fx, fy, mz } },
  //   equilibrium: { appliedFx, appliedFy, appliedM,
  //                  reactionFx, reactionFy, reactionM,
  //                  residualFx, residualFy, residualM, maxResidualRatio }
  // }
  // Forces in kN, moments in kN.m. Member forces use engineering signs
  // (axial tension +, moments sagging + — see the header).
  function solveFrame(model) {
    if (!model || !Array.isArray(model.nodes) || !model.nodes.length) throw new Error('Solver: no nodes.');
    if (!Array.isArray(model.elements) || !model.elements.length) throw new Error('Solver: no elements.');
    var nodeIndex = {};
    model.nodes.forEach(function (nd, i) {
      if (!isNum(nd.x) || !isNum(nd.y)) throw new Error('Solver: node ' + nd.id + ' has no coordinates.');
      nodeIndex[nd.id] = i;
    });
    var nDof = model.nodes.length * 3;
    var K = [], F = [];
    for (var i = 0; i < nDof; i++) { var row = []; for (var j = 0; j < nDof; j++) row.push(0); K.push(row); F.push(0); }
    function dof(nodeId, c) { return nodeIndex[nodeId] * 3 + c; }

    // Joint loads.
    (model.jointLoads || []).forEach(function (jl) {
      if (nodeIndex[jl.node] == null) throw new Error('Solver: joint load on unknown node ' + jl.node + '.');
      if (isNum(jl.fx)) F[dof(jl.node, 0)] += jl.fx;
      if (isNum(jl.fy)) F[dof(jl.node, 1)] += jl.fy;
      if (isNum(jl.mz)) F[dof(jl.node, 2)] += jl.mz;
    });

    // Per-element data, kept for the force recovery.
    var elemData = [];
    model.elements.forEach(function (el) {
      var i1 = nodeIndex[el.node1], i2 = nodeIndex[el.node2];
      if (i1 == null || i2 == null) throw new Error('Solver: element ' + el.id + ' refers to an unknown node.');
      var n1 = model.nodes[i1], n2 = model.nodes[i2];
      var dx = n2.x - n1.x, dy = n2.y - n1.y;
      var L = Math.hypot(dx, dy);
      if (L <= 0) throw new Error('Solver: element ' + el.id + ' has zero length.');
      if (!isNum(el.E) || !isNum(el.A) || !isNum(el.I) || el.E <= 0 || el.A <= 0 || el.I <= 0) {
        throw new Error('Solver: element ' + el.id + ' needs positive E, A and I.');
      }
      var c = dx / L, s = dy / L;
      // Transformation T (6x6, block-diagonal): d_local = T.d_global.
      var T = [
        [c, s, 0, 0, 0, 0],
        [-s, c, 0, 0, 0, 0],
        [0, 0, 1, 0, 0, 0],
        [0, 0, 0, c, s, 0],
        [0, 0, 0, -s, c, 0],
        [0, 0, 0, 0, 0, 1]
      ];
      var kL = localStiffness(el.E, el.A, el.I, L);
      // k_global = T^T.k_local.T.
      var kT = [], kG = [];
      for (var r = 0; r < 6; r++) {
        kT.push([]); kG.push([]);
        for (var cc = 0; cc < 6; cc++) {
          var v = 0;
          for (var k = 0; k < 6; k++) v += kL[r][k] * T[k][cc];
          kT[r].push(v);
        }
      }
      for (var r2 = 0; r2 < 6; r2++) {
        for (var cc2 = 0; cc2 < 6; cc2++) {
          var v2 = 0;
          for (var k2 = 0; k2 < 6; k2++) v2 += T[k2][r2] * kT[k2][cc2];
          kG[r2].push(v2);
        }
      }
      var gdof = [dof(el.node1, 0), dof(el.node1, 1), dof(el.node1, 2), dof(el.node2, 0), dof(el.node2, 1), dof(el.node2, 2)];
      for (var a = 0; a < 6; a++) for (var b = 0; b < 6; b++) K[gdof[a]][gdof[b]] += kG[a][b];
      // Fixed-end forces: equivalent nodal loads -f0 go into F.
      var f0 = fixedEndForces(L, el.loads);
      for (var q = 0; q < 6; q++) F[gdof[q]] += -f0[q];
      elemData.push({ el: el, L: L, c: c, s: s, T: T, kL: kL, f0: f0, gdof: gdof });
    });

    // Supports: restrained DOF are removed (their rows/columns drop out).
    var restrained = [];
    for (var d = 0; d < nDof; d++) restrained.push(false);
    Object.keys(model.supports || {}).forEach(function (nid) {
      if (nodeIndex[nid] == null) throw new Error('Solver: support on unknown node ' + nid + '.');
      var sup = model.supports[nid];
      if (sup.ux) restrained[dof(nid, 0)] = true;
      if (sup.uy) restrained[dof(nid, 1)] = true;
      if (sup.rz) restrained[dof(nid, 2)] = true;
    });
    var freeMap = [], freeIndex = {};
    for (var d2 = 0; d2 < nDof; d2++) {
      if (!restrained[d2]) { freeIndex[d2] = freeMap.length; freeMap.push(d2); }
    }
    // Fully restrained (e.g. a fixed-fixed single element): there is
    // nothing to solve — every displacement is zero and the member
    // forces are the fixed-end forces. That is a valid solve, not an
    // error.
    var df = [];
    if (freeMap.length) {
      var Kff = [], Ff = [];
      freeMap.forEach(function (di, i) {
        var row = [];
        freeMap.forEach(function (dj) { row.push(K[di][dj]); });
        Kff.push(row);
        Ff.push(F[di]);
      });
      df = solveLinear(Kff, Ff);
    }
    var disp = [];
    for (var d3 = 0; d3 < nDof; d3++) disp.push(0);
    freeMap.forEach(function (di, i) { disp[di] = df[i]; });

    // Reactions at the restrained DOF, from the element end forces:
    // f (recovered below) is the force ON the element at each node, so
    // at a support node it is the support reaction plus any joint load
    // applied there: R = sum(element forces) - joint load.
    // (The textbook shortcut R = K.d - F does NOT give this sign here:
    // F already carries the equivalent nodal loads -f0, so it
    // double-counts the fixed-end forces. Summing the recovered
    // element forces is the checkable route, and it is also what the
    // equilibrium check below verifies.)
    // NOTE: the equilibrium check below sums the UNROUNDED reactions —
    // rounding them to 3 decimals first (as an earlier draft did) put
    // a 0.002 kN.m rounding error into the moment balance and tripped
    // the 1e-6 guard on the portal frame (caught 31 Dec 2026).
    var rawReactions = {};
    var reactions = {};
    var elemForcesGlobal = elemData.map(function (ed) {
      var gd = ed.gdof.map(function (g) { return disp[g]; });
      var dl = [];
      for (var r3i = 0; r3i < 6; r3i++) {
        var v = 0;
        for (var c3 = 0; c3 < 6; c3++) v += ed.T[r3i][c3] * gd[c3];
        dl.push(v);
      }
      var f = [];
      for (var r4 = 0; r4 < 6; r4++) {
        var v4 = ed.f0[r4];
        for (var c4 = 0; c4 < 6; c4++) v4 += ed.kL[r4][c4] * dl[c4];
        f.push(v4);
      }
      var fg = [];
      for (var r5 = 0; r5 < 6; r5++) {
        var v5 = 0;
        for (var c5 = 0; c5 < 6; c5++) v5 += ed.T[c5][r5] * f[c5];
        fg.push(v5);
      }
      return { el: ed.el, fLocal: f, fGlobal: fg };
    });
    model.nodes.forEach(function (nd) {
      var sup = (model.supports || {})[nd.id];
      if (!sup || (!sup.ux && !sup.uy && !sup.rz)) return;
      var sx = 0, sy = 0, sm = 0;
      elemForcesGlobal.forEach(function (ef) {
        if (ef.el.node1 === nd.id) { sx += ef.fGlobal[0]; sy += ef.fGlobal[1]; sm += ef.fGlobal[2]; }
        if (ef.el.node2 === nd.id) { sx += ef.fGlobal[3]; sy += ef.fGlobal[4]; sm += ef.fGlobal[5]; }
      });
      (model.jointLoads || []).forEach(function (jl) {
        if (jl.node !== nd.id) return;
        if (isNum(jl.fx)) sx -= jl.fx;
        if (isNum(jl.fy)) sy -= jl.fy;
        if (isNum(jl.mz)) sm -= jl.mz;
      });
      reactions[nd.id] = { fx: r3(sx), fy: r3(sy), mz: r3(sm) };
      rawReactions[nd.id] = { fx: sx, fy: sy, mz: sm };
    });

    // Member end forces + moment diagram extremes.
    var memberForces = elemData.map(function (ed) {
      var gd = ed.gdof.map(function (g) { return disp[g]; });
      // d_local = T.d_global.
      var dl = [];
      for (var r3i = 0; r3i < 6; r3i++) {
        var v = 0;
        for (var c3 = 0; c3 < 6; c3++) v += ed.T[r3i][c3] * gd[c3];
        dl.push(v);
      }
      // f = k.d_local + f0 (element-on-node).
      var f = [];
      for (var r4 = 0; r4 < 6; r4++) {
        var v4 = ed.f0[r4];
        for (var c4 = 0; c4 < 6; c4++) v4 += ed.kL[r4][c4] * dl[c4];
        f.push(v4);
      }
      var w = (ed.el.loads && isNum(ed.el.loads.udl)) ? ed.el.loads.udl : 0;
      var pts = ((ed.el.loads && ed.el.loads.points) || []).slice().sort(function (a, b) { return a.a - b.a; });
      // f is the force ON the element: axial tension pulls outward
      // (-x' at node 1), shear is dM/dx, and a CCW moment on the
      // element at its left end is hogging (see the header).
      var momentStart = -f[2], momentEnd = f[5];
      var shearStart = f[1], shearEnd = -f[4];
      function momentAt(x) {
        var m = momentStart + shearStart * x - w * x * x / 2;
        pts.forEach(function (p) { if (x >= p.a) m -= p.P * (x - p.a); });
        return m;
      }
      var maxSag = -Infinity, maxSagAt = 0, maxHog = Infinity, maxHogAt = 0;
      var stations = [];
      for (var s2 = 0; s2 <= 400; s2++) stations.push(ed.L * s2 / 400);
      pts.forEach(function (p) { stations.push(p.a); });
      // Where the shear crosses zero under a UDL the moment peaks:
      // add that station exactly (V = 0 at x = shearStart/w).
      if (w > 0) {
        var x0 = shearStart / w;
        if (x0 > 0 && x0 < ed.L) stations.push(x0);
      }
      stations.forEach(function (x) {
        var m = momentAt(x);
        if (m > maxSag) { maxSag = m; maxSagAt = x; }
        if (m < maxHog) { maxHog = m; maxHogAt = x; }
      });
      return {
        id: ed.el.id, node1: ed.el.node1, node2: ed.el.node2, L: r3(ed.L),
        axial: r3(-f[0]), shearStart: r3(shearStart), shearEnd: r3(shearEnd),
        momentStart: r3(momentStart), momentEnd: r3(momentEnd),
        maxSagging: r3(maxSag), maxSaggingAt: r3(maxSagAt),
        maxHogging: r3(maxHog), maxHoggingAt: r3(maxHogAt)
      };
    });

    // Equilibrium check (about the origin): reactions + applied loads.
    var appliedFx = 0, appliedFy = 0, appliedM = 0;
    (model.jointLoads || []).forEach(function (jl) {
      var nd = model.nodes[nodeIndex[jl.node]];
      if (isNum(jl.fx)) appliedFx += jl.fx;
      if (isNum(jl.fy)) appliedFy += jl.fy;
      if (isNum(jl.mz)) appliedM += jl.mz;
      if (isNum(jl.fx)) appliedM += -jl.fx * nd.y;
      if (isNum(jl.fy)) appliedM += jl.fy * nd.x;
    });
    model.elements.forEach(function (el) {
      var n1 = model.nodes[nodeIndex[el.node1]], n2 = model.nodes[nodeIndex[el.node2]];
      var L = Math.hypot(n2.x - n1.x, n2.y - n1.y);
      var w = (el.loads && isNum(el.loads.udl)) ? el.loads.udl : 0;
      var cx = (n1.x + n2.x) / 2, cy = (n1.y + n2.y) / 2;
      // A transverse UDL of intensity w acts in the local -y' direction:
      // global components (-w * -s?, ...) — local y' = (-s, c), so the
      // load vector is w * (s, -c) per unit length.
      var sL = (n2.y - n1.y) / L, cL = (n2.x - n1.x) / L;
      var fx = w * L * sL, fy = -w * L * cL;
      appliedFx += fx; appliedFy += fy;
      appliedM += fy * cx - fx * cy;
      ((el.loads && el.loads.points) || []).forEach(function (p) {
        var t = p.a / L;
        var px = n1.x + (n2.x - n1.x) * t, py = n1.y + (n2.y - n1.y) * t;
        var pfx = p.P * sL, pfy = -p.P * cL;
        appliedFx += pfx; appliedFy += pfy;
        appliedM += pfy * px - pfx * py;
      });
    });
    var reactionFx = 0, reactionFy = 0, reactionM = 0;
    Object.keys(rawReactions).forEach(function (nid) {
      var nd = model.nodes[nodeIndex[nid]], r = rawReactions[nid];
      reactionFx += r.fx; reactionFy += r.fy; reactionM += r.mz;
      reactionM += r.fy * nd.x - r.fx * nd.y;
    });
    var resFx = reactionFx + appliedFx, resFy = reactionFy + appliedFy, resM = reactionM + appliedM;
    var appliedScale = Math.max(Math.abs(appliedFx), Math.abs(appliedFy), Math.abs(appliedM), 1);
    var maxResidualRatio = Math.max(Math.abs(resFx), Math.abs(resFy), Math.abs(resM)) / appliedScale;
    if (maxResidualRatio > 1e-6) {
      throw new Error('Solver: equilibrium residual ' + maxResidualRatio.toExponential(2) + ' exceeds 1e-6 — the solve did not balance. Reactions Fx ' + r3(reactionFx) + ' vs applied ' + r3(appliedFx) + '; Fy ' + r3(reactionFy) + ' vs ' + r3(appliedFy) + '.');
    }
    var displacements = {};
    model.nodes.forEach(function (nd) {
      displacements[nd.id] = { ux: disp[dof(nd.id, 0)], uy: disp[dof(nd.id, 1)], rz: disp[dof(nd.id, 2)] };
    });
    return {
      displacements: displacements,
      memberForces: memberForces,
      reactions: reactions,
      equilibrium: {
        appliedFx: r3(appliedFx), appliedFy: r3(appliedFy), appliedM: r3(appliedM),
        reactionFx: r3(reactionFx), reactionFy: r3(reactionFy), reactionM: r3(reactionM),
        residualFx: r3(resFx), residualFy: r3(resFy), residualM: r3(resM),
        maxResidualRatio: maxResidualRatio
      }
    };
  }

  var solver = {
    solveFrame: solveFrame,
    solveLinear: solveLinear,
    fixedEndForces: fixedEndForces,
    localStiffness: localStiffness
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = solver;
  if (typeof window !== 'undefined') A2S.solver = solver;
})();
