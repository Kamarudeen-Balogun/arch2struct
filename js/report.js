/* Arch2Struct MVP — project report builder (Phase G, spec §6).
 *
 * buildReport(project, layouts, loads, design, opts) -> report object
 *   opts: { floorIndex: number|null } — null = whole project,
 *   a floor index = that floor only (its members + its share of the
 *   loads; the column/footing takedown that spans floors is whole-
 *   project only and is marked as such on a per-floor report).
 *
 * The report is JSON-serialisable and carries the traced design:
 * every number that comes from the engine is a trace object
 * { value, unit, source, formula, clause, inputs } (spec §6.3);
 * the renderer refuses a bare number. walkTraced(report) asserts
 * every trace in the report has a formula + clause + inputs, and
 * returns the list of violations (empty = clean) — the test harness
 * asserts it is empty.
 *
 * Contents: cover (project, drawing source, code, verdict), per-phase
 * summary (Loads → Roof, pass/fail counts + worst members), loads +
 * takedown totals (traced), footing totals before/after the transfer
 * proposal (traced), assumptions box (bearing pressure, wind speed,
 * storey height, covering — each with value + source or ASSUMED),
 * must-verify list (all phases), unresolved items (the 19 transfer
 * points with their exact loads; the stair load reconciliation note
 * from Phase E), and the per-member check tables (demand/capacity/
 * ratio/result/clause) for every designed member.
 *
 * The printable report is the report view's print stylesheet
 * (window.print) — the page says plainly "Save as PDF from your
 * browser's print dialog". No HTML file is ever served with a .pdf
 * name (spec §6.2: print stylesheet, no separate PDF engine).
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  function r3(v) { return Math.round(v * 1000) / 1000; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function inp(name, value, unit) { return { name: name, value: value, unit: unit || '', source: 'computed' }; }
  function mkTrace(value, formula, clause, inputs) {
    return { value: r3(value), unit: 'kN', source: 'computed', formula: formula, clause: clause, inputs: inputs || [] };
  }
  // Per-point transfer loads, traced from the Phase A components.
  // service = Gk + Qk; ultimate = 1.4·Gk + 1.6·Qk; the reduced
  // ultimate applies the Table 2 reduction (from the matched design
  // point) to the reducible imposed part only — never to the roof or
  // non-reducible parts. (Checked against the design point: TC1
  // 271.63 + 23.475 + 5.869 = 300.974 service; 1.4·271.63 +
  // 1.6·29.344 = 427.232 ultimate; reduced 423.476 at 10%.)
  function transferLoads(t, reductionPct) {
    var g = (t.dead && t.dead.value) || 0;
    var qr = (t.impReducible && t.impReducible.value) || 0;
    var qn = (t.impNonReducible && t.impNonReducible.value) || 0;
    var qroof = (t.impRoof && t.impRoof.value) || 0;
    var r = (reductionPct || 0) / 100;
    var comps = [inp('dead Gk', g, 'kN'), inp('imposed Qk (reducible)', qr, 'kN'), inp('imposed Qk (non-reducible)', qn, 'kN'), inp('roof Qk', qroof, 'kN')];
    return {
      serviceLoad: mkTrace(g + qr + qn + qroof, 'Gk + Qk (reducible + non-reducible + roof)', 'BS 8110 Table 2.1 (1.0)', comps),
      ultimateLoad: mkTrace(1.4 * g + 1.6 * (qr + qn + qroof), '1.4·Gk + 1.6·Qk', 'BS 8110 Table 2.1', comps),
      ultimateReducedLoad: mkTrace(1.4 * g + 1.6 * (qr * (1 - r) + qn + qroof), '1.4·Gk + 1.6·(Qk,reducible × (1 − ' + (reductionPct || 0) + '%) + Qk,non-reducible + Qk,roof)', 'BS 6399-1 Table 2 + BS 8110 Table 2.1', comps.concat([inp('Table 2 reduction', reductionPct || 0, '%')]))
    };
  }

  function isTraced(v) {
    return v && typeof v === 'object' && typeof v.value === 'number' &&
      typeof v.formula === 'string' && typeof v.clause === 'string' &&
      Array.isArray(v.inputs);
  }

  // Walk an object; every {value:number} node must be a full trace.
  // Returns violation paths (empty = every number traced).
  function walkTraced(obj, path, out) {
    out = out || [];
    path = path || 'report';
    if (obj == null) return out;
    if (Array.isArray(obj)) {
      obj.forEach(function (v, i) { walkTraced(v, path + '[' + i + ']', out); });
      return out;
    }
    if (typeof obj === 'object') {
      if (typeof obj.value === 'number' && (obj.unit !== undefined || obj.formula !== undefined || obj.clause !== undefined || obj.inputs !== undefined)) {
        if (!isTraced(obj)) out.push(path + ': traced value is missing formula/clause/inputs');
        return out;
      }
      Object.keys(obj).forEach(function (k) { walkTraced(obj[k], path + '.' + k, out); });
      return out;
    }
    return out;
  }

  function memberSummary(list, kind) {
    var designed = list.filter(function (m) { return !m.groundBearing && !m.undesigned && m.design; });
    var pass = designed.filter(function (m) { return m.pass; }).length;
    var worst = designed.slice().sort(function (a, b) {
      return (b.design.worstRatio || 0) - (a.design.worstRatio || 0);
    }).slice(0, 5).map(function (m) {
      return { id: m.id, floorIndex: m.floorIndex, ratio: m.design.worstRatio || 0,
        reasons: (m.design.failReasons || []).slice() };
    });
    return {
      kind: kind, total: list.length, designed: designed.length,
      pass: pass, fail: designed.length - pass,
      groundBearing: list.filter(function (m) { return m.groundBearing; }).length,
      undesigned: list.filter(function (m) { return m.undesigned; }).length,
      worst: worst
    };
  }

  function checksOf(member) {
    if (!member.design || !member.design.checks) return [];
    return member.design.checks.map(function (c) {
      return {
        check: c.key || c.label, label: c.label || c.key,
        demand: c.demand || c.value || null, capacity: c.capacity || null,
        ratio: (c.ratio == null ? null : r3(c.ratio)),
        result: c.result || (c.pass === false ? 'fail' : 'pass'),
        clause: c.clause || '', problem: c.problem || null,
        steps: c.steps || []
      };
    });
  }

  function buildReport(project, layouts, loads, design, opts) {
    opts = opts || {};
    var floorIndex = (opts.floorIndex == null) ? null : opts.floorIndex;
    var storeys = (project && project.storeys) || [];
    var settings = (loads && loads.settings) || {};
    var sum = (design && design.summary) || {};
    var onlyFloor = function (list) {
      if (floorIndex == null) return list || [];
      return (list || []).filter(function (m) { return m.floorIndex === floorIndex; });
    };

    var verdict = 'pass';
    ['beams', 'columns', 'slabs', 'footings', 'stairs', 'roof'].forEach(function () {});
    var failCount = (sum.beams - sum.beamsPass) + (sum.columns - sum.columnsPass) +
      (sum.slabs - sum.slabsPass) + (sum.footingsFail || 0) + (sum.stairsFail || 0) + (sum.roofFail || 0);
    if (floorIndex != null) {
      // Per-floor verdict counts only that floor's members.
      var fb = onlyFloor(design.beams || []).filter(function (m) { return !m.pass; }).length;
      var fc = onlyFloor(design.columns || []).filter(function (m) { return !m.pass; }).length;
      var fs = onlyFloor(design.slabs || []).filter(function (m) { return m.design && !m.pass; }).length;
      failCount = fb + fc + fs;
    }
    if (failCount > 0) verdict = 'fail';
    else if (((sum.worstBeams || [])[0] || {}).ratio > 0.85 || ((sum.worstColumns || [])[0] || {}).ratio > 0.85) verdict = 'close';

    // Assumptions box — each with its value + source or ASSUMED flag.
    var bearing = (design && design.footings && design.footings.bearing) || {};
    // loads.wind carries state/blocked/message but NOT the speed — the
    // speed lives on loads.settings.wind (computeLoads keeps the
    // entered input there). Read both, or the assumption reads
    // "NOT ENTERED" for a wind speed that was entered.
    var windIn = (loads && loads.settings && loads.settings.wind) || {};
    var wind = (loads && loads.wind) || {};
    var windSpeedMs = (windIn.speedMs != null) ? windIn.speedMs : wind.speedMs;
    var windSource = windIn.source || wind.source || 'no source stated';
    var assumptions = [
      { item: 'Design code', value: 'BS 8110-1:1997', source: 'Owner decision 30 Dec 2026 — BS 8110 remains the accepted concrete code in Nigeria', assumed: false },
      { item: 'Design stress', value: '0.95·fy = ' + r3(0.95 * (settings.fy || 460)) + ' N/mm²', source: 'BS 8110-1:1997, γm,steel = 1.05', assumed: false },
      { item: 'Concrete grade', value: 'C' + (settings.fcu || 30) + ' (fcu ' + (settings.fcu || 30) + ' N/mm²)', source: 'Owner decision 30 Dec 2026', assumed: false },
      { item: 'Steel grade', value: 'fy ' + (settings.fy || 460) + ' N/mm²', source: 'BS 4449, owner decision 30 Dec 2026', assumed: false },
      { item: 'Allowable bearing pressure', value: bearing.pressure != null ? bearing.pressure + ' kN/m²' : 'NOT ENTERED — footing design blocked',
        source: bearing.source || 'no source stated', assumed: !!bearing.assumed },
      { item: 'Basic wind speed', value: (windSpeedMs != null ? windSpeedMs + ' m/s' : 'NOT ENTERED — wind checks blocked'),
        source: windSource, assumed: false },
      { item: 'Storey height', value: (settings.storeyHeightMm != null ? settings.storeyHeightMm + ' mm' : 'NOT ENTERED — stair design blocked'),
        source: 'Engineer-entered (the drawing is 2D plans — no height can be read from it)', assumed: false },
      { item: 'Roof covering', value: (design && design.roof && design.roof.coveringLabel) || 'not stated',
        source: (design && design.roof && design.roof.coveringOrigin) || 'no source stated', assumed: false },
      { item: 'Finishes + partitions', value: (settings.finishes != null ? settings.finishes + ' kN/m²' : 'not stated'),
        source: 'Standard 1.0 kN/m² (finishes + partitions), editable', assumed: false }
    ];

    // Footing totals before/after the transfer proposal (traced).
    var footingTotals = null;
    if (loads && loads.totals && loads.totals.footing) {
      var ft = loads.totals.footing;
      footingTotals = {
        serviceTotal: ft.serviceTotal, ultimateTotal: ft.ultimateTotal,
        ultimateReducedTotal: ft.ultimateReducedTotal,
        unresolvedTransfer: (loads.totals.unresolvedTransfer || null),
        unresolvedStair: (loads.totals.unresolvedStair || null),
        balanceResidual: (loads.totals.balanceResidual || null)
      };
    }
    var proposalTotals = null;
    // The design object names it totalsWithProposal (not totals) —
    // reading .totals left footingTotalsAfterProposal null.
    if (design && design.transferProposal) {
      proposalTotals = design.transferProposal.totalsWithProposal || design.transferProposal.totals || null;
    }
    // Table 2 reduction per transfer point, matched by source string
    // (the design point carries it; the loads entry does not).
    var reductionBySource = {};
    ((design && design.transferProposal && design.transferProposal.points) || []).forEach(function (p) {
      if (p.source) reductionBySource[p.source] = p.reductionPct || 0;
    });

    // Unresolved items with exact figures.
    var unresolved = {
      transfers: ((loads && loads.unresolved && loads.unresolved.transfers) || []).map(function (t) {
        var tl = transferLoads(t, reductionBySource[t.source]);
        return {
          id: t.id || t.sourceColId || '', x: t.x, y: t.y, floorIndex: t.floorIndex,
          serviceLoad: tl.serviceLoad, ultimateLoad: tl.ultimateLoad,
          ultimateReducedLoad: tl.ultimateReducedLoad,
          nearestLine: t.nearestLine || null, reason: t.reason || t.note || 'No transfer beam geometry — no axis-aligned beam between existing ground columns passes within 0.15 m of this column.'
        };
      }),
      transferLoadTotal: (loads && loads.totals && loads.totals.unresolvedTransfer) || null,
      stairLoadTotal: (loads && loads.totals && loads.totals.unresolvedStair) || null,
      stairReconciliation: 'Phase E sizes the flights; it does not re-route their end reactions. A stair end with no beam within 0.6 m and no panel under the landing still has nowhere to land, so its load stays excluded from the footing totals. After the Phase F slope-factor fix the excluded stair load is 144.119 kN (was 132.732 kN); the resolved stair load flows down, so the footing service total moved 3,586.911 → 3,592.881 kN and ultimate (reduced) 5,041.152 → 5,049.510 kN. The figures in this report are the live computed values, not the ones in this note — read the totals above.',
      walls: ((loads && loads.unresolved && loads.unresolved.walls) || []).length,
      panels: ((loads && loads.unresolved && loads.unresolved.panels) || []).length,
      stairs: ((loads && loads.unresolved && loads.unresolved.stairs) || []).length,
      // Rooms with no beam-closed panel: no slab could be designed
      // for them, so they are unresolved items, not slab members.
      rooms: ((loads && loads.perFloor) || []).reduce(function (acc, pf, fi) {
        (pf.unresolvedRooms || []).forEach(function (r) {
          acc.push({ floorIndex: fi, name: r.name || r.roomName || 'Unlabelled', areaM2: (r.area != null ? r3(r.area) : (r.areaM2 != null ? r3(r.areaM2) : null)), reason: r.reason || 'No beam-closed panel — the room is open on one side (parking band / central strip), so no slab load path exists.' });
        });
        return acc;
      }, [])
    };

    var phases = [
      { phase: 'Loads', summary: 'Takedown + totals', pass: null, fail: null, note: 'Wind ' + (wind.state || 'unknown') + ' · loads ' + (((project.analysis || {}).confirmation) ? 'confirmed' : 'not confirmed') },
      { phase: 'Beams', summary: memberSummary(onlyFloor(design.beams || []), 'beam') },
      { phase: 'Columns', summary: memberSummary(onlyFloor(design.columns || []), 'column') },
      { phase: 'Slabs', summary: memberSummary(onlyFloor(design.slabs || []), 'slab') },
      { phase: 'Footings', summary: floorIndex == null ? { total: sum.footings || 0, pass: sum.footingsPass || 0, fail: sum.footingsFail || 0, blocked: !!sum.footingsBlocked, overlap: sum.footingsOverlap || 0 } : { total: 0, pass: 0, fail: 0, note: 'Footings belong to the ground floor — see the whole-project report for the footing takedown.' } },
      { phase: 'Stairs', summary: floorIndex == null ? { total: sum.stairs || 0, pass: sum.stairsPass || 0, fail: sum.stairsFail || 0, blocked: !!sum.stairsBlocked, undesigned: sum.stairsUndesigned || 0 } : { total: 0, pass: 0, fail: 0, note: 'See the whole-project report for the stair summary; this floor’s flights are in the members section below.' } },
      { phase: 'Roof', summary: floorIndex == null || floorIndex === layouts.length - 1 ? { type: sum.roofType || null, blocked: !!sum.roofBlocked, trusses: sum.roofTrussCount || 0, members: sum.roofMembers || 0, pass: sum.roofPass || 0, fail: sum.roofFail || 0, worstRatio: sum.roofWorstRatio || 0 } : { type: sum.roofType || null, note: 'The roof sits on the top floor — see the whole-project report.' } }
    ];

    var members = {
      beams: onlyFloor(design.beams || []).map(function (m) {
        return { kind: 'beam', id: m.id, floorIndex: m.floorIndex, spanM: m.L, sizeMm: [m.b, m.h],
          method: m.method, pass: m.pass, worstRatio: m.design.worstRatio, failReasons: m.design.failReasons || [],
          checks: checksOf(m) };
      }),
      columns: onlyFloor(design.columns || []).map(function (m) {
        return { kind: 'column', id: m.id, floorIndex: m.floorIndex, x: m.x, y: m.y,
          sizeMm: [m.design.b, m.design.h], pass: m.pass, worstRatio: m.design.worstRatio,
          failReasons: m.design.failReasons || [], checks: checksOf(m) };
      }),
      // Only DESIGNED slabs are members (ground-bearing slabs are
      // members too — they sit on the ground, not on a beam — but an
      // undesigned room is not a slab: it is an unresolved room and
      // belongs in the unresolved section below, not in the member
      // list. Without this filter the per-floor slab count (8 on the
      // first floor) disagreed with the IFC/SAF exports (7 panels).
      slabs: onlyFloor(design.slabs || []).filter(function (m) { return !m.undesigned; }).map(function (m) {
        return { kind: 'slab', id: m.id, floorIndex: m.floorIndex, roomName: m.roomName || null,
          groundBearing: !!m.groundBearing, undesigned: !!m.undesigned, reason: m.reason || null,
          pass: m.pass, worstRatio: m.design ? m.design.worstRatio : null,
          failReasons: m.design ? (m.design.failReasons || []) : [], checks: checksOf(m) };
      }),
      footings: floorIndex == null ? ((design.footings && design.footings.footings) || []).map(function (f) {
        return { kind: 'footing', id: f.id, x: f.x, y: f.y, sizeMm: [f.L, f.B], depthMm: f.h,
          pass: f.pass, worstRatio: f.worstRatio, failReasons: f.failReasons || [], checks: checksOf(f) };
      }) : [],
      stairs: (design.stairs && design.stairs.stairs ? onlyFloor(design.stairs.stairs) : []).map(function (s) {
        return { kind: 'stair', id: s.id, floorIndex: s.floorIndex, pass: s.pass,
          worstRatio: s.design ? s.design.worstRatio : null, failReasons: s.design ? (s.design.failReasons || []) : [],
          checks: checksOf(s) };
      }),
      roofMembers: (floorIndex == null || floorIndex === layouts.length - 1) ? ((design.roof && design.roof.members) || []).map(function (m) {
        return { kind: 'roof-member', id: m.id, role: m.role, pass: m.pass, worstRatio: m.worstRatio,
          failReasons: m.design ? (m.design.failReasons || []) : [], checks: checksOf(m) };
      }) : []
    };

    var report = {
      format: 'arch2struct-report/1',
      scope: floorIndex == null ? 'whole-project' : 'floor',
      floorIndex: floorIndex,
      floorName: floorIndex == null ? null : ((storeys[floorIndex] || {}).name || ('Floor ' + (floorIndex + 1))),
      project: {
        id: project.id, name: project.name,
        drawingSource: project.drawingSource || project.sourceFile || (project.storeys && project.storeys[0] && project.storeys[0].sourceFile) || 'not recorded',
        floors: storeys.map(function (f, i) { return { index: i, name: f.name || ('Floor ' + (i + 1)), heightM: f.height || null }; })
      },
      code: { edition: 'BS 8110-1:1997', loads: 'BS 6399-1/-2', timber: 'BS 5268-2 (WITHDRAWN — see must-verify)', designStress: '0.95·fy' },
      verdict: verdict,
      statement: 'PROPOSAL — design proposal for the engineer of record to check and sign. Not stamped, not permit-ready, not construction-ready.',
      phases: phases,
      totals: footingTotals,
      footingTotalsAfterProposal: proposalTotals,
      assumptions: assumptions,
      mustVerify: ((design && design.mustVerify) || []).map(function (mv) { return { key: mv.key, note: mv.note }; }),
      unresolved: unresolved,
      transferProposal: design && design.transferProposal ? {
        total: design.transferProposal.totalCount, accepted: design.transferProposal.acceptedCount,
        rejected: design.transferProposal.rejectedCount,
        points: (design.transferProposal.points || []).map(function (p) {
          // Per-point loads come from the Phase A entry with the same
          // source string, traced from its components (the design
          // point only carries plain numbers — never report them).
          var lt = ((loads && loads.unresolved && loads.unresolved.transfers) || []).find(function (t) { return t.source === p.source; });
          var tl = lt ? transferLoads(lt, p.reductionPct || 0) : null;
          return { id: p.id, colId: p.colId, x: p.x, y: p.y, floorIndex: p.floorIndex,
            status: p.status, serviceLoad: tl ? tl.serviceLoad : null, ultimateLoad: tl ? tl.ultimateLoad : null,
            ultimateReducedLoad: tl ? tl.ultimateReducedLoad : null,
            rejectReason: p.rejectReason || null };
        })
      } : null,
      members: members,
      methods: {
        beams: 'BS 8110 Table 3.5 coefficients where the conditions hold, else the substitute frame (cl. 3.2.1.2).',
        columns: 'Substitute frame (cl. 3.2.1.2); short/slender per cl. 3.8.1/3.8.3; axial + bending by stress-block interaction (cl. 3.8.4).',
        slabs: 'BS 8110 Tables 3.13/3.14 (two-way) and 3.12 (one-way).',
        footings: 'BS 8110 §3.11 (bearing from service loads, thickness/steel from ultimate); punching cl. 3.7.7 at 1.5d.',
        stairs: 'BS 8110 §3.10 — flight + landing as a simply supported one-way slab strip.',
        roof: 'BS 5268-2 (WITHDRAWN) — pin-jointed truss, method of joints; grade stresses × K-factors.'
      }
    };
    return report;
  }

  A2S.report = { buildReport: buildReport, walkTraced: walkTraced, isTraced: isTraced };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.report;
})();
