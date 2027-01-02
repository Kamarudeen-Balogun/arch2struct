// Arch2Struct — footing-type recommendation (js/footings-recommend.js).
//
// Pure module: no DOM, no I/O. recommend(run, project) reads the REAL
// design run and recommends ONE footing type for the building — it
// never re-designs anything and never invents a number. Every figure
// comes from the run (loads totals, designed pads, H3 results) or
// from an input the engineer entered (bearing pressure, soil type,
// pile capacity); every rule comes from a NAMED source.
//
// The rules, in order (each verified against its source before
// applying — never from memory):
//   1. No bearing pressure entered → NO recommendation. Footing
//      design is blocked, and inventing a type on no ground would
//      be guessing (DD4's rule: no invented soil values).
//   2. Pads fail bearing even at the largest size the site allows
//      (the engine grows a pad to maxFootingSizeMm, then stops) →
//      the shallow system cannot carry the building at the
//      allowable pressure. A raft spreads the whole service load
//      over the full footprint: average pressure = total /
//      footprint (bearing p = N/A, BS 8110 §3.11). If that average
//      is within the allowable, a raft is recommended — the engine's
//      raft design must still confirm the max corner pressure,
//      bending and punching. If even the raft's average exceeds the
//      allowable, the load must go to a deeper stratum → piles
//      (piles bypass weak surface soil to a competent stratum; a
//      shallow system that works is the more economical answer).
//   3. Pads would cover more than half the plan → raft. US Army
//      TM 5-818-1 rule of thumb: "when the required footings would
//      cover more than half the area under a structure, it is often
//      better to enlarge them and combine them into one slab";
//      IS 2950 Part 1: a raft becomes economical once individual
//      footing areas exceed 50–60% of the footprint.
//   4. Two pads overlap (or come within the engine's 100 mm gap) →
//      a combined footing for that pair (standard practice: two
//      columns so close their pads would touch or overlap merge
//      into one base; the engine designs rectangular combined
//      footings, axis-aligned, ≤ 8000 mm — otherwise ProtaStructure).
//   5. Otherwise pads: every pad passes, they stay clear, they
//      cover less than half the plan — the least concrete and the
//      least excavation.
//
// Soil: the presumed bearing values are BS 8004:1986 Table 1 (the
// engine's own reference table) — REFERENCE ONLY, never a design
// value, and they cover shear failure only, NOT settlement. The
// entered bearing pressure is checked against the soil's presumed
// range for consistency only; the check never changes a design.
//
// Strip footings: CONSIDERED and reported as NOT AVAILABLE — the
// engine has no strip-footing design (wall footings under
// load-bearing walls are not designed, checked or scheduled). What
// it would take is stated on the row. Never invented, never
// silently left out.
//
// The recommendation never changes the user's choice by itself.
// The per-column footingTypes in the design settings ARE the
// choice; recommendedFootingTypes(result) is the map an "Apply the
// recommendation" button writes. A chosen type that FAILS is
// reported in result.chosen.failures with the numbers — the app
// must show that plainly, never silently switch back.
//
// General code path: no project ids, names, counts, floor names or
// member lists anywhere in here — the flagship is the test case,
// not the scope.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.A2S = root.A2S || {}; root.A2S.footingsRecommend = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function tv(v) { return (v && typeof v === 'object' && 'value' in v) ? v.value : v; }
  function fmt1(x) { return isNum(x) ? String(r1(x)) : '—'; }
  function pct(x) { return isNum(x) ? String(Math.round(x * 100)) + '%' : '—'; }

  // The coverage trigger (rule 3 above): pads covering more than
  // half the plan → raft. US Army TM 5-818-1 rule of thumb;
  // IS 2950 Part 1 puts the economical point at 50–60%.
  var COVERAGE_LIMIT = 0.5;

  var SOURCES = [
    { ref: 'BS 8110 §3.11', what: 'Pad, combined, raft and pile-cap design — bearing pressure p = N/A, bending, shear and punching checks (the engine)' },
    { ref: 'BS 8004:1986 Table 1', what: 'Presumed bearing values by soil type — REFERENCE ONLY, never a design value; adequate factor of safety against shear failure, settlement NOT considered (withdrawn, superseded by BS 8004:2015 — open decision DD4-7)' },
    { ref: 'US Army TM 5-818-1', what: 'Rule of thumb: when the required footings would cover more than half the area under a structure, combine them into one slab (raft)' },
    { ref: 'IS 2950 Part 1', what: 'A raft becomes economical once individual footing areas exceed 50–60% of the building footprint' },
    { ref: 'Standard practice (combined footings)', what: 'Two columns so close their separate footings would touch or overlap merge into one combined footing' },
    { ref: 'Standard practice (piles vs shallow)', what: 'Piles bypass weak surface soil to a competent stratum; where a shallow foundation genuinely works it is the more economical answer — the piles-vs-shallow call rests on a geotechnical investigation, not a rule of thumb' }
  ];

  // Soil type / depth / water table from the DD4 inputs record
  // (js/inputs.js). Recorded-only: the engine does not use them in
  // any check, and neither does this module — except the soil's
  // presumed range, which is shown for consistency only.
  function readSoil(project) {
    var out = { key: null, label: null, range: null, source: null, depthM: null, waterTable: '' };
    try {
      var IN = (typeof A2S !== 'undefined' && A2S.inputs) ? A2S.inputs : null;
      if (!IN) return out;
      var key = IN.recordedValue ? IN.recordedValue(project, 'foundations-soil-type') : null;
      if (key != null && String(key) !== '') {
        out.key = String(key);
        var t = IN.SOIL_TYPES ? IN.SOIL_TYPES[out.key] : null;
        if (t) { out.label = t.label; out.range = t.range || null; out.source = t.source || null; }
        else out.label = out.key;
      }
      var d = IN.recordedValue ? IN.recordedValue(project, 'foundations-depth') : null;
      if (isNum(d)) out.depthM = d;
      var w = IN.recordedValue ? IN.recordedValue(project, 'foundations-water-table') : null;
      if (w != null && String(w) !== '') out.waterTable = String(w);
    } catch (e) { /* recorded inputs are optional — never throw */ }
    return out;
  }

  function recommend(run, project) {
    var design = (run && run.design) || {};
    var loads = (run && run.loads) || {};
    var ds = design.settings || {};
    var fs = design.footings || {};
    var h3 = design.h3 || null;
    var totals = loads.totals || {};

    var serviceTotal = tv(totals.footing && totals.footing.serviceTotal);
    var unresolved = r1((tv(totals.unresolvedTransfer) || 0) + (tv(totals.unresolvedStair) || 0));
    var withPads = (fs.totals && isNum(fs.totals.serviceWithPads)) ? fs.totals.serviceWithPads : null;
    var bearing = (fs.bearing && isNum(fs.bearing.pressure)) ? {
      pressure: fs.bearing.pressure, source: fs.bearing.source || '', assumed: !!fs.bearing.assumed,
      note: fs.bearing.note || ''
    } : null;
    var soil = readSoil(project);
    var storeys = ((project && project.storeys) || []).length;

    var pads = (fs.footings || []).slice();
    var maxSizeMm = isNum(ds.maxFootingSizeMm) ? ds.maxFootingSizeMm : 4000;

    // Coverage: total pad area over the rectangle enclosing the pads
    // (the pads sit at the columns, which span the plan — so the
    // enclosing rectangle is the building footprint to within half a
    // pad on each side; the definition is stated on the card).
    var padAreaM2 = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pads.forEach(function (f) {
      padAreaM2 += ((f.L || 0) * (f.B || 0)) / 1e6;
      minX = Math.min(minX, f.x - (f.L || 0) / 2000); maxX = Math.max(maxX, f.x + (f.L || 0) / 2000);
      minY = Math.min(minY, f.y - (f.B || 0) / 2000); maxY = Math.max(maxY, f.y + (f.B || 0) / 2000);
    });
    var footprintM2 = (pads.length >= 2 && isFinite(minX)) ? (maxX - minX) * (maxY - minY) : 0;
    var coverage = {
      padAreaM2: r2(padAreaM2), footprintM2: r2(footprintM2),
      ratio: (pads.length >= 2 && footprintM2 > 0) ? r2(padAreaM2 / footprintM2) : null,
      note: pads.length < 2 ? 'One column — the coverage test needs at least two pads.' : 'Rectangle enclosing the pads (the pads sit at the columns, which span the plan).'
    };

    var maxColLoadKN = 0;
    pads.forEach(function (f) { if (isNum(f.serviceN) && f.serviceN > maxColLoadKN) maxColLoadKN = f.serviceN; });
    maxColLoadKN = r1(maxColLoadKN);
    var minSpacingM = null;
    for (var i = 0; i < pads.length; i++) for (var j = i + 1; j < pads.length; j++) {
      var d = Math.hypot(pads[i].x - pads[j].x, pads[i].y - pads[j].y);
      if (minSpacingM === null || d < minSpacingM) minSpacingM = d;
    }
    if (minSpacingM !== null) minSpacingM = r2(minSpacingM);

    var failingPads = pads.filter(function (f) { return isNum(f.bearingMax) && isNum(f.bearingAllowable) && f.bearingMax > f.bearingAllowable; });
    var worstBearing = null;
    failingPads.forEach(function (f) { if (!worstBearing || f.bearingMax > worstBearing.bearingMax) worstBearing = f; });
    var overlapPairs = (fs.overlapPairs || []).slice();
    var trueOverlaps = overlapPairs.filter(function (p) { return p.overlap; });
    function padById(id) { for (var k = 0; k < pads.length; k++) if (pads[k].id === id) return pads[k]; return null; }
    function pairAxisAligned(p) {
      var a = padById(p.a), b = padById(p.b);
      if (!a || !b) return false;
      return Math.abs(a.x - b.x) < 0.01 || Math.abs(a.y - b.y) < 0.01;
    }
    var combinablePairs = trueOverlaps.filter(pairAxisAligned);
    var nonCombinablePairs = trueOverlaps.filter(function (p) { return !pairAxisAligned(p); });

    // The raft screening number: the whole service load spread over
    // the full footprint, before the raft's own weight (the engine's
    // raft design adds the weight and checks the max corner
    // pressure, bending and punching — this number only screens).
    var raftAvgPressure = (isNum(serviceTotal) && footprintM2 > 0) ? r1(serviceTotal / footprintM2) : null;
    var padConcreteM3 = r2(pads.reduce(function (s, f) { return s + (f.L || 0) * (f.B || 0) * (f.h || 0) / 1e9; }, 0));
    var raftConcreteM3 = null;
    if (h3 && h3.rafts && h3.rafts[0] && isNum(h3.rafts[0].L) && isNum(h3.rafts[0].B) && isNum(h3.rafts[0].h)) {
      raftConcreteM3 = r2(h3.rafts[0].L * h3.rafts[0].B * h3.rafts[0].h / 1000);
    }
    var combinedConcreteM3 = null;
    if (h3 && h3.combinedFootings && h3.combinedFootings.length) {
      combinedConcreteM3 = r2(h3.combinedFootings.reduce(function (s, cf) { return s + (cf.L || 0) * (cf.B || 0) * (cf.h || 0) / 1000; }, 0));
    }

    var pileCapacityKN = isNum(ds.pileCapacityKN) ? ds.pileCapacityKN : null;
    var pilesForHeaviest = (pileCapacityKN && maxColLoadKN > 0) ? Math.ceil(maxColLoadKN / pileCapacityKN) : null;

    var result = {
      blocked: false, blockedReason: '',
      recommended: null, recommendedLabel: '',
      summary: '',
      totals: { serviceTotal: isNum(serviceTotal) ? r1(serviceTotal) : null, unresolved: unresolved, withPads: withPads },
      bearing: bearing,
      soil: soil,
      storeys: storeys,
      coverage: coverage,
      overlapPairs: overlapPairs,
      maxColLoadKN: maxColLoadKN,
      minSpacingM: minSpacingM,
      padsFailBearing: failingPads.length,
      worstBearing: worstBearing ? { id: worstBearing.id, bearingMax: r1(worstBearing.bearingMax), bearingAllowable: worstBearing.bearingAllowable, L: worstBearing.L, B: worstBearing.B } : null,
      maxFootingSizeMm: maxSizeMm,
      raftAvgPressure: raftAvgPressure,
      pileCapacityKN: pileCapacityKN,
      pilesForHeaviest: pilesForHeaviest,
      practicality: { padConcreteM3: padConcreteM3, raftConcreteM3: raftConcreteM3, combinedConcreteM3: combinedConcreteM3 },
      considered: [],
      perColumn: {},
      chosen: { byType: { pad: 0, combined: 0, raft: 0, piles: 0 }, matchesRecommendation: false, failures: [], note: '' },
      reasons: [],
      flags: [],
      openDecisions: [],
      sources: SOURCES.map(function (s) { return s.ref + ' — ' + s.what; }),
      inputs: []
    };

    // ---- traceability: every input the recommendation uses, cited
    result.inputs = [
      { label: 'Total service load to the footings', value: isNum(serviceTotal) ? fmt1(serviceTotal) + ' kN' : '—', source: 'Loads run — run.loads.totals.footing.serviceTotal (BS 8110 Table 2.1, 1.0Gk + 1.0Qk)' },
      { label: 'Unresolved load (not carried by any member)', value: fmt1(unresolved) + ' kN', source: 'Loads run — unresolved transfer + unresolved stair (the status-bar Unres figure)' },
      { label: 'Allowable bearing pressure', value: bearing ? fmt1(bearing.pressure) + ' kN/m²' : 'not entered', source: bearing ? ('Entered — source: ' + (bearing.source || 'not stated') + (bearing.assumed ? ' (ASSUMED)' : '') + '; required input, no default') : 'Required input — not entered' },
      { label: 'Soil type', value: soil.label || 'not picked', source: soil.source || 'BS 8004:1986 Table 1 (reference only)' },
      { label: 'Foundation depth', value: soil.depthM != null ? soil.depthM + ' m' : 'not recorded', source: 'Recorded input — the footing design does not use a founding depth yet' },
      { label: 'Water table', value: soil.waterTable || 'not recorded', source: 'Recorded input — the footing design does not use it yet' },
      { label: 'Storeys', value: String(storeys), source: 'Project — the drawn plan' },
      { label: 'Pile capacity', value: pileCapacityKN != null ? pileCapacityKN + ' kN per pile' : 'not entered', source: 'Entered — piling engineer / load test / geotech report; required for pile caps, never invented' }
    ];

    // ---- consistency flags (never a design change) ----
    if (bearing && soil.range) {
      var m = soil.range.match(/(\d+)[–\-](\d+)/);
      if (m && (bearing.pressure < +m[1] || bearing.pressure > +m[2])) {
        result.flags.push('Entered bearing ' + fmt1(bearing.pressure) + ' kN/m² sits outside ' + soil.label + '’s presumed ' + soil.range + ' kN/m² (BS 8004 Table 1, reference only) — check the soil report. The entered value still governs; the range never overrides it.');
      } else if (m) {
        result.flags.push('Entered bearing ' + fmt1(bearing.pressure) + ' kN/m² sits inside ' + soil.label + '’s presumed ' + soil.range + ' kN/m² (BS 8004 Table 1, reference only).');
      }
    }
    if (soil.key && !soil.range) {
      result.flags.push('BS 8004 Table 1 gives no presumed bearing value for ' + soil.label + ' — the entered bearing pressure comes from the soil report, not from the table.');
    }
    if (soil.waterTable) {
      result.flags.push('Water table recorded as “' + soil.waterTable + '” — recorded only, not used in any check. A high water table favours a raft (one continuous surface) or piles; the engineer confirms.');
    }
    result.flags.push('Settlement is not checked by any footing design here — the BS 8004 presumed values cover shear failure only. The soil report governs settlement.');
    result.openDecisions.push('Strip footings are not designed in this engine — see the strip row below. Chief to decide whether strip design is built next or left as a stated gap.');
    if (bearing && bearing.assumed) {
      result.flags.push('The bearing pressure is marked ASSUMED — every footing card, the report line and every export flag it as unverified.');
    }

    // ---- rule 1: blocked ----
    if (!bearing) {
      result.blocked = true;
      result.blockedReason = 'No bearing pressure entered, so no pad can be checked yet — and no footing type can be recommended on no ground. Enter the allowable bearing pressure with its source on the Loads & Materials page.';
      result.summary = 'No recommendation yet — enter the allowable bearing pressure first.';
      result.reasons.push(result.blockedReason);
      result.considered = consideredBlocked();
      result.perColumn = perColumnMap('pad', 'No bearing pressure — no type can be recommended yet.');
      fillChosen(result, ds, pads, h3);
      return result;
    }
    if (!pads.length) {
      result.blocked = true;
      result.blockedReason = 'There are no ground-floor columns with pads to judge — no footing type can be recommended for a building with no columns.';
      result.summary = 'No recommendation yet — there are no ground-floor columns.';
      result.reasons.push(result.blockedReason);
      result.considered = consideredBlocked();
      result.perColumn = {};
      fillChosen(result, ds, pads, h3);
      return result;
    }

    // ---- rules 2–5: the decision tree ----
    var recommended, whyMain;
    var nPadWord = failingPads.length + ' pad' + (failingPads.length === 1 ? '' : 's');
    var failVerb = failingPads.length === 1 ? 'fails' : 'fail';
    if (failingPads.length > 0) {
      if (raftAvgPressure !== null && raftAvgPressure <= bearing.pressure) {
        recommended = 'raft';
        whyMain = nPadWord + ' ' + failVerb + ' bearing even at the largest size (' + maxSizeMm + ' mm) — worst ' + worstBearing.id + ' at ' + fmt1(worstBearing.bearingMax) + ' kN/m² vs allowable ' + fmt1(bearing.pressure) + ' kN/m². A raft spreads the whole ' + fmt1(serviceTotal) + ' kN over the ' + fmt1(footprintM2) + ' m² footprint at an average ' + fmt1(raftAvgPressure) + ' kN/m², inside the allowable — so the ground can carry one slab even though it cannot carry separate pads.';
      } else {
        recommended = 'piles';
        whyMain = nPadWord + ' ' + failVerb + ' bearing even at the largest size (' + maxSizeMm + ' mm) — worst ' + worstBearing.id + ' at ' + fmt1(worstBearing.bearingMax) + ' kN/m² vs allowable ' + fmt1(bearing.pressure) + ' kN/m² — and even a raft’s average pressure (' + fmt1(raftAvgPressure) + ' kN/m² over the whole footprint) exceeds the allowable. The load must go to a deeper stratum, on piles.' + (pileCapacityKN ? ' At ' + pileCapacityKN + ' kN per pile the heaviest column (' + fmt1(maxColLoadKN) + ' kN) needs ' + pilesForHeaviest + ' piles.' : ' No pile capacity is entered yet — enter it (piling engineer / load test / geotech report) before a pile cap can be designed.');
      }
    } else if (coverage.ratio !== null && coverage.ratio > COVERAGE_LIMIT) {
      recommended = 'raft';
      whyMain = 'Every pad passes bearing, but the pads would cover ' + pct(coverage.ratio) + ' of the plan (' + fmt1(coverage.padAreaM2) + ' m² of pads over ' + fmt1(coverage.footprintM2) + ' m²) — past half, one slab is simpler to excavate, form and reinforce than many large pads with narrow strips of soil between them, and it is stiffer (US Army TM 5-818-1; IS 2950 Part 1: 50–60%).';
    } else if (trueOverlaps.length > 0 && combinablePairs.length > 0) {
      recommended = 'combined';
      whyMain = 'The pads of ' + combinablePairs.map(function (p) { return p.a + ' + ' + p.b; }).join(', ') + ' overlap by up to ' + Math.max.apply(null, trueOverlaps.map(function (p) { return Math.abs(p.gapMm || 0); })) + ' mm — the two pads cannot both be built as drawn, so they share one combined footing. The other ' + (pads.length - 2 * combinablePairs.length) + ' columns stay on pads.';
      if (nonCombinablePairs.length) {
        result.openDecisions.push('Pads ' + nonCombinablePairs.map(function (p) { return p.a + ' + ' + p.b; }).join(', ') + ' overlap but do not sit on one grid line — a rectangular combined footing cannot be drawn for them. The grid needs re-spacing, or the pair is a ProtaStructure design.');
      }
    } else if (trueOverlaps.length > 0) {
      recommended = 'pad';
      whyMain = 'Pads ' + trueOverlaps.map(function (p) { return p.a + ' + ' + p.b; }).join(', ') + ' overlap, but no overlapping pair sits on one grid line — a rectangular combined footing cannot be drawn for them. The grid needs re-spacing, or the pair is a ProtaStructure design. The pads themselves pass bearing, so pads stand with that open decision.';
      result.openDecisions.push('Overlapping pads with no pair on one grid line — see above. Chief / the engineer decides: re-space the grid or design the pair in ProtaStructure.');
    } else {
      recommended = 'pad';
      whyMain = 'Every pad passes bearing (worst ' + fmt1(Math.max.apply(null, pads.map(function (f) { return f.bearingMax || 0; }))) + ' kN/m² vs allowable ' + fmt1(bearing.pressure) + ' kN/m²), the pads stay clear of each other, and they cover only ' + pct(coverage.ratio) + ' of the plan (' + fmt1(coverage.padAreaM2) + ' m² over ' + fmt1(coverage.footprintM2) + ' m²) — well under half. Pads use the least concrete (' + fmt1(padConcreteM3) + ' m³) and the least excavation.';
    }
    result.recommended = recommended;
    result.reasons.push(whyMain);
    if (recommended === 'raft') {
      result.reasons.push('The raft is designed by the rigid (conventional) strip method — the engineer must confirm the raft is rigid (the subgrade modulus ks is not held), or the raft is a ProtaStructure handoff. The engine’s raft design checks the max corner pressure, bending and punching once a raft is chosen.');
      result.openDecisions.push('Raft rigidity: the rigid-method check needs the subgrade modulus ks, which the site does not hold — the engineer must confirm rigidity, or the raft is a ProtaStructure handoff (engine must-verify raftRigidCheck).');
    }
    if (recommended === 'piles' && !pileCapacityKN) {
      result.openDecisions.push('Pile capacity is the missing input for the recommended type — enter the allowable pile capacity (kN) with its source on the Footings page. The site never invents it.');
    }
    if (overlapPairs.length > trueOverlaps.length) {
      result.reasons.push((overlapPairs.length - trueOverlaps.length) + ' pair' + ((overlapPairs.length - trueOverlaps.length) === 1 ? '' : 's') + ' of pads come within 100 mm without overlapping — check the gap on site; a combined footing may be needed there.');
    }
    if (unresolved > 0) {
      result.reasons.push(fmt1(unresolved) + ' kN of load is still unresolved (transfer/stair loads with no path to the footings) — it is NOT in the footing totals above. Resolve it (transfer proposal) before treating the totals as final.');
    }

    // ---- short summary (1–2 lines) ----
    var labels = { pad: 'pads', combined: 'combined footings', raft: 'a raft', piles: 'piles' };
    if (recommended === 'pad') result.summary = 'Recommended: pads — every pad passes bearing, they stay clear of each other and cover ' + pct(coverage.ratio) + ' of the plan.';
    else if (recommended === 'combined') result.summary = 'Recommended: combined footings for ' + combinablePairs.map(function (p) { return p.a + ' + ' + p.b; }).join(', ') + ' — their pads overlap; the other columns stay on pads.';
    else if (recommended === 'raft') result.summary = 'Recommended: a raft — ' + (failingPads.length > 0 ? 'pads fail bearing even at the largest size, and one slab carries the building inside the allowable.' : 'the pads would cover ' + pct(coverage.ratio) + ' of the plan (past half), so one slab is simpler and stiffer.');
    else result.summary = 'Recommended: piles — even a raft’s average pressure (' + fmt1(raftAvgPressure) + ' kN/m²) exceeds the allowable (' + fmt1(bearing.pressure) + ' kN/m²); the load must go deeper.' + (pileCapacityKN ? '' : ' No pile capacity entered yet.');
    result.recommendedLabel = labels[recommended] || recommended;

    // ---- the five types considered ----
    result.considered = buildConsidered(result, { failingPads: failingPads, worstBearing: worstBearing, trueOverlaps: trueOverlaps, combinablePairs: combinablePairs, nonCombinablePairs: nonCombinablePairs, coverage: coverage, bearing: bearing, raftAvgPressure: raftAvgPressure, pileCapacityKN: pileCapacityKN, pilesForHeaviest: pilesForHeaviest, maxColLoadKN: maxColLoadKN, padConcreteM3: padConcreteM3, serviceTotal: serviceTotal, footprintM2: footprintM2 });

    // ---- per-column recommendation ----
    result.perColumn = {};
    pads.forEach(function (f) {
      var t = 'pad', why = 'passes bearing and stays clear.';
      if (recommended === 'raft') { t = 'raft'; why = 'the recommendation for the whole building.'; }
      else if (recommended === 'piles') { t = 'piles'; why = 'the recommendation for the whole building.'; }
      else if (recommended === 'combined') {
        var inPair = null;
        combinablePairs.forEach(function (p) { if (p.a === f.id || p.b === f.id) inPair = p; });
        if (inPair) { t = 'combined'; why = 'overlaps ' + (inPair.a === f.id ? inPair.b : inPair.a) + '.'; }
      }
      result.perColumn[f.id] = { type: t, why: why };
    });

    fillChosen(result, ds, pads, h3);
    return result;

    // ---- helpers (function scope, hoisted) ----
    function perColumnMap(type, why) {
      var m = {};
      pads.forEach(function (f) { m[f.id] = { type: type, why: why }; });
      return m;
    }
    function consideredBlocked() {
      return [
        { type: 'pad', verdict: 'blocked', why: 'No bearing pressure entered — no pad can be checked yet.' },
        { type: 'strip', verdict: 'not-available', why: 'The engine has no strip-footing design — wall footings under load-bearing walls are not designed, checked or scheduled. What it would take: a strip design from the wall line loads the engine already computes, with bearing, bending and shear checks to BS 8110 §3.11 and BBS scheduling.' },
        { type: 'combined', verdict: 'blocked', why: 'No bearing pressure entered — no combined footing can be checked yet.' },
        { type: 'raft', verdict: 'blocked', why: 'No bearing pressure entered — no raft can be checked yet.' },
        { type: 'piles', verdict: 'blocked', why: 'No bearing pressure entered — and no pile capacity is needed until a type is recommended.' }
      ];
    }
    function buildConsidered(res, c) {
      var out = [];
      var padVerdict = res.recommended === 'pad' ? 'recommended' : (c.failingPads.length > 0 ? 'does-not-fit' : 'fits');
      var padWhy = res.recommended === 'pad'
        ? 'Every pad passes bearing and they stay clear; they cover ' + pct(c.coverage.ratio) + ' of the plan. Least concrete (' + fmt1(c.padConcreteM3) + ' m³) and least excavation.'
        : c.failingPads.length > 0
          ? c.failingPads.length + ' pad(s) fail bearing even at the largest size (' + maxSizeMm + ' mm) — worst ' + c.worstBearing.id + ' at ' + fmt1(c.worstBearing.bearingMax) + ' kN/m² vs allowable ' + fmt1(c.bearing.pressure) + ' kN/m².'
          : 'Every pad passes bearing, but the pads would cover ' + pct(c.coverage.ratio) + ' of the plan — past half, one slab is simpler and stiffer than many large pads.';
      out.push({ type: 'pad', verdict: padVerdict, why: padWhy });
      out.push({ type: 'strip', verdict: 'not-available', why: 'The engine has no strip-footing design — wall footings under load-bearing walls are not designed, checked or scheduled. What it would take: a strip design from the wall line loads the engine already computes, with bearing, bending and shear checks to BS 8110 §3.11 and BBS scheduling. Until then strip is considered here and excluded for this reason — not silently left out.' });
      var combVerdict, combWhy;
      if (!c.trueOverlaps.length) { combVerdict = 'not-needed'; combWhy = 'No pads overlap, so there is nothing to combine — every column keeps its own pad.'; }
      else if (res.recommended === 'combined') { combVerdict = 'recommended'; combWhy = 'Pads ' + c.combinablePairs.map(function (p) { return p.a + ' + ' + p.b; }).join(', ') + ' overlap — they share one combined footing. (Rectangular, axis-aligned, ≤ 8000 mm; otherwise ProtaStructure.)'; }
      else if (c.combinablePairs.length) { combVerdict = 'fits'; combWhy = 'Pads ' + c.combinablePairs.map(function (p) { return p.a + ' + ' + p.b; }).join(', ') + ' overlap and could share a combined footing, but ' + res.recommendedLabel + ' is recommended for the building as a whole.'; }
      else { combVerdict = 'does-not-fit'; combWhy = 'Pads overlap, but no overlapping pair sits on one grid line — a rectangular combined footing cannot be drawn for them.'; }
      out.push({ type: 'combined', verdict: combVerdict, why: combWhy });
      var raftVerdict, raftWhy;
      if (res.recommended === 'raft') { raftVerdict = 'recommended'; raftWhy = c.failingPads.length > 0 ? 'Pads fail bearing; the raft spreads the whole ' + fmt1(c.serviceTotal) + ' kN over the ' + fmt1(c.footprintM2) + ' m² footprint at an average ' + fmt1(c.raftAvgPressure) + ' kN/m², inside the allowable ' + fmt1(c.bearing.pressure) + ' kN/m². The engine’s raft design must still confirm max corner pressure, bending and punching; rigidity must be confirmed (ks not held).' : 'Pads would cover ' + pct(c.coverage.ratio) + ' of the plan — past half (TM 5-818-1; IS 2950 Part 1: 50–60%).'; }
      else if (c.raftAvgPressure !== null && c.raftAvgPressure > c.bearing.pressure) { raftVerdict = 'does-not-fit'; raftWhy = 'Even a raft’s average pressure (' + fmt1(c.raftAvgPressure) + ' kN/m² over the whole footprint) exceeds the allowable ' + fmt1(c.bearing.pressure) + ' kN/m² — the ground cannot carry one slab either.'; }
      else { raftVerdict = 'fits'; raftWhy = 'A raft would carry the building at an average ' + fmt1(c.raftAvgPressure) + ' kN/m² vs allowable ' + fmt1(c.bearing.pressure) + ' kN/m² — but the recommended type already works, and a raft is more concrete than the building needs.'; }
      out.push({ type: 'raft', verdict: raftVerdict, why: raftWhy });
      var pileVerdict, pileWhy;
      if (res.recommended === 'piles') {
        pileVerdict = 'recommended';
        pileWhy = c.pileCapacityKN
          ? 'The shallow ground cannot carry the building — even a raft averages ' + fmt1(c.raftAvgPressure) + ' kN/m² vs allowable ' + fmt1(c.bearing.pressure) + ' kN/m². At ' + c.pileCapacityKN + ' kN per pile the heaviest column (' + fmt1(c.maxColLoadKN) + ' kN) needs ' + c.pilesForHeaviest + ' piles.'
          : 'The shallow ground cannot carry the building — even a raft averages ' + fmt1(c.raftAvgPressure) + ' kN/m² vs allowable ' + fmt1(c.bearing.pressure) + ' kN/m². No pile capacity is entered yet — enter it before a pile cap can be designed.';
      } else if (c.pileCapacityKN) { pileVerdict = 'fits'; pileWhy = 'Piles could carry the heaviest column (' + fmt1(c.maxColLoadKN) + ' kN) on ' + c.pilesForHeaviest + ' piles at ' + c.pileCapacityKN + ' kN each — but the shallow types already work, and piling adds a rig and caps for no benefit.'; }
      else { pileVerdict = 'not-needed'; pileWhy = 'No pile capacity entered and no need shown — piles are the answer only when the shallow ground cannot carry the building.'; }
      out.push({ type: 'piles', verdict: pileVerdict, why: pileWhy });
      return out;
    }
    function fillChosen(res, settings, padList, h3res) {
      var types = (settings && settings.footingTypes) || {};
      var byType = { pad: 0, combined: 0, raft: 0, piles: 0 };
      padList.forEach(function (f) {
        var t = types[f.id] || 'pad';
        if (!byType.hasOwnProperty(t)) t = 'pad';
        byType[t]++;
      });
      res.chosen.byType = byType;
      var matches = true;
      padList.forEach(function (f) {
        var want = (res.perColumn[f.id] && res.perColumn[f.id].type) || 'pad';
        var got = types[f.id] || 'pad';
        if (want !== got) matches = false;
      });
      res.chosen.matchesRecommendation = matches && padList.length > 0;
      var failures = [];
      if (h3res) {
        (h3res.combinedFootings || []).forEach(function (cf) {
          if (!cf.pass) failures.push({ colId: (cf.columns || []).join(' + '), type: 'combined', why: (cf.failReasons && cf.failReasons[0]) || cf.outsideScope || 'Combined footing fails.', numbers: cf.bearingMax ? ('bearing ' + fmt1(cf.bearingMax) + ' kN/m² vs allowable ' + fmt1(cf.bearingAllowable) + ' kN/m²') : '' });
        });
        (h3res.combinedNoPartner || []).forEach(function (np) {
          failures.push({ colId: np.colId, type: 'combined', why: np.reason || 'Combined chosen with no overlapping partner — the pad stands.', numbers: '' });
        });
        (h3res.rafts || []).forEach(function (rf) {
          if (!rf.pass) failures.push({ colId: 'RF1', type: 'raft', why: (rf.failReasons && rf.failReasons[0]) || rf.outsideScope || 'Raft fails.', numbers: rf.bearingMax ? ('bearing max ' + fmt1(rf.bearingMax) + ' kN/m² vs allowable ' + fmt1(rf.bearingAllowable) + ' kN/m²') : '' });
        });
        (h3res.pileCaps || []).forEach(function (pc) {
          if (!pc.pass) failures.push({ colId: pc.colId, type: 'piles', why: pc.blocked ? (pc.blockedReason || 'Pile-cap design is blocked.') : ((pc.failReasons && pc.failReasons[0]) || pc.outsideScope || 'Pile cap fails.'), numbers: pc.blocked ? 'pile capacity not entered' : (isNum(pc.maxPileReactionSer) && isNum(pc.pileCapacityKN) ? ('max pile reaction ' + fmt1(pc.maxPileReactionSer) + ' kN vs capacity ' + pc.pileCapacityKN + ' kN') : '') });
        });
      }
      res.chosen.failures = failures;
      if (failures.length) res.chosen.note = 'Your choice has ' + failures.length + ' failing footing' + (failures.length === 1 ? '' : 's') + ' — stated below with the numbers. Nothing was switched back.';
      else if (!res.chosen.matchesRecommendation) res.chosen.note = 'Your choice differs from the recommendation — and it passes. The recommendation never overrides your choice.';
      else res.chosen.note = 'Your choice matches the recommendation.';
      return res;
    }
  }

  // The footingTypes map an "Apply the recommendation" button
  // writes: every ground column gets its recommended type.
  function recommendedFootingTypes(result) {
    var out = {};
    if (!result || !result.perColumn) return out;
    Object.keys(result.perColumn).forEach(function (id) { out[id] = result.perColumn[id].type; });
    return out;
  }

  return {
    recommend: recommend,
    recommendedFootingTypes: recommendedFootingTypes,
    COVERAGE_LIMIT: COVERAGE_LIMIT,
    SOURCES: SOURCES
  };
});
