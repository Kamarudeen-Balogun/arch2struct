/* Arch2Struct — analysis phase, Phase A: loads + takedown (js/analysis.js)
 *
 * Pure deterministic calculation module — no DOM, no dates, no randomness.
 * UMD-style like js/engine.js: window.A2S.analysis in the browser,
 * module.exports in Node.
 *
 * Scope (Phase A only — spec §3, §10 Phase A):
 *   - loads: dead (computed from sizes x 24 kN/m3), finishes + partitions,
 *     wall loads, imposed by room/floor use (BS 6399-1 Table 1), wind
 *     input gate, load combinations, BS 6399-1 Table 2 reductions.
 *   - slab panels from the beam graph (beam-closed faces), one-way /
 *     two-way by ly/lx >= 2; a panel that does not close is listed
 *     "unresolved panel - check the plan" and gets no load distribution.
 *   - takedown: slab -> beam by tributary area (one-way split to the two
 *     long-side beams; two-way by 45-degree yield-line trapezoidal /
 *     triangular distribution); beam -> column end reactions (simply
 *     supported span reactions) + column self-weight + wall load on the
 *     beam line; column -> footing accumulation floor by floor, using
 *     the FLOOR count (storeys.length), never the picker number.
 *   - pattern loading for continuous beams: all spans loaded AND
 *     alternate spans loaded, worst per support. For tributary
 *     (simply-supported) reactions the all-loaded case governs at every
 *     support; the alternate cases are computed and shown. BS 8110
 *     Table 3.5 coefficients are Phase B (must-verify) and are NOT
 *     used here — the method is named on every force.
 *   - stair loads and roof loads (roof dead from the entered build-up).
 *   - traceability (spec §6.3): every report figure carries
 *     { value, source, formula, clause, inputs }; the renderer refuses
 *     bare numbers.
 *
 * Method honesty — what Phase A does NOT do (stated, not hidden):
 *   - No wind pressures/forces: wind needs a basic wind speed + source
 *     (or an explicit "not governing" assumption); until then wind
 *     checks are blocked and gravity takedown runs alone. The simplified
 *     BS 6399-2 pressure method is a later step, not invented here.
 *   - No beam area reductions (BS 6399-1 Table 3): stated plainly,
 *     never applied silently.
 *   - No member design (Phase B+): this module produces loads only.
 *   - No soil bearing / footing sizing (Phase D): footing loads are
 *     reported, not designed.
 *   - The ground-floor slab is ground-bearing by default: its panel
 *     load is computed and shown but EXCLUDED from the column totals
 *     (setting groundSlabCarried flips it, and the exclusion is stated
 *     wherever the totals appear).
 *   - Wall load convention: the walls of floor fi sit on the beams of
 *     floor fi; height less the beam depth where the wall sits on a
 *     beam (fact-check: 3.0 m storey on a 450 mm beam ->
 *     3.0 x (3.0 - 0.45) = 7.65 kN/m). A wall length with no beam on
 *     its line sits on the slab: it is sampled onto the panel it
 *     crosses (full storey height, no beam-depth deduction) and that
 *     panel carries it; only the length crossing NO panel is listed
 *     as an unresolved wall load, never silently dropped.
 *   - Stair landing convention: a flight end loads the beam within
 *     0.6 m, else the panel it lands on (recorded as a stair landing
 *     on slab), else it is listed unresolved.
 *   - Finishes + partitions are editable globally, per floor, and per
 *     room use (finishesByUse) — a per-use value beats the per-floor
 *     value, which beats the global value.
 *   - A "new" column (starts on an upper floor, no column below within
 *     0.15 m) delivers its accumulated load as a point load onto the
 *     beams of the floor BELOW — the same convention as the placement
 *     engine's "supported by beam below" (beam within 0.15 m, the
 *     engine's BEAM_SUPPORT_TOL) — if no beam passes that close, the
 *     load is listed unresolved (transfer needed).
 *
 * Sources (only verified values are stated as fact — see
 * analysis-factcheck.md):
 *   - 225 mm sandcrete wall 3.0 kN/m2 (structura.ng, worked from the
 *     block); 150 mm sandcrete 2.4 kN/m2 DERIVED from the same published
 *     method (working shown in WALL_TYPES) — not a directly published
 *     value, and labelled so wherever it appears.
 *   - BS 6399-1 Table 1 imposed loads; Table 2 reductions; BS 6399-3
 *     0.6 kN/m2 minimum beside the 0.75 roof value.
 *   - BS 8110 Table 3.3 nominal cover (exposure x grade); BS 8110
 *     load factors 1.4Gk+1.6Qk / 1.4Gk+1.4Wk / 1.2(Gk+Qk+Wk) / 1.0;
 *     RC unit weight 24 kN/m3; design stress 0.87*fy (Amendment 3, γm,steel = 1.15).
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  // Room labels (js/labels.js): a labelled room's imposed load comes
  // from its label's BS 6399-1 Table 1 use key. Resolved lazily like
  // design.js does for analysis.js — a missing labels module is a
  // silent fall back to the floor use (the pre-labelling behaviour),
  // never a crash, because the load must never be blocked by the
  // labelling UI.
  var LB = null;
  if (typeof require !== 'undefined') {
    try { LB = require('./labels.js'); } catch (e) { LB = null; }
  }
  if (!LB && root.A2S && root.A2S.labels) LB = root.A2S.labels;

  /* ---------- small pure helpers ---------- */
  function r3(v) { return Math.round(v * 1000) / 1000; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function keyOf(x, y) { return x.toFixed(2) + ',' + y.toFixed(2); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function polySignedArea(poly) {
    var a = 0;
    for (var i = 0; i < poly.length; i++) {
      var p = poly[i], q = poly[(i + 1) % poly.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  }
  function polyArea(poly) { return Math.abs(polySignedArea(poly)); }
  function polyCentroid(poly) {
    var cx = 0, cy = 0;
    for (var i = 0; i < poly.length; i++) { cx += poly[i][0]; cy += poly[i][1]; }
    return [cx / poly.length, cy / poly.length];
  }
  // Ray-casting point-in-polygon (boundary counts as inside).
  function pointInPolygon(x, y, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function distPointToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
    t = clamp(t, 0, 1);
    return { d: Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t: t };
  }
  // FNV-1a hash of a string — deterministic fingerprint, no crypto, no Date.
  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  /* ---------- traceability (spec §6.3) ---------- */
  // Every report figure is a traced value:
  //   { value, unit, source, formula, clause, inputs }
  // source: 'input' | 'standard' | 'computed' | 'assumption' | 'estimate'
  // inputs: [{ name, value, unit, source }] — named, so a checker can
  // re-derive the figure. Geometry (positions, corners) is input geometry
  // from the placement engine, not a report figure, and is left plain.
  function trace(value, unit, source, formula, clause, inputs) {
    return {
      value: value, unit: unit || '', source: source || 'computed',
      formula: formula || '', clause: clause || '',
      inputs: inputs || []
    };
  }
  function inp(name, value, unit, source) {
    return { name: name, value: value, unit: unit || '', source: source || 'input' };
  }
  function isTraced(v) {
    return !!v && typeof v === 'object' && isNum(v.value) &&
      typeof v.source === 'string' && typeof v.formula === 'string' &&
      typeof v.clause === 'string' && Array.isArray(v.inputs);
  }
  // The renderer refuses bare numbers — a value without provenance is a
  // bug, caught here and by the test harness.
  function renderTraced(v, decimals) {
    if (!isTraced(v)) {
      throw new Error('Refusing to render a bare number: every figure must carry { value, source, formula, clause, inputs }. Got: ' + JSON.stringify(v));
    }
    var d = decimals == null ? 2 : decimals;
    var p = Math.pow(10, d);
    var shown = String(Math.round(v.value * p) / p);
    return shown + (v.unit ? ' ' + v.unit : '');
  }
  function traceLine(v, decimals) {
    return renderTraced(v, decimals) + ' — ' + v.formula +
      (v.clause ? ' (' + v.clause + ')' : '');
  }

  /* ---------- verified standards (fact-check notes + spec §2) ---------- */
  var STANDARDS = {
    code: 'BS 8110-1:1997',
    loadsCode: 'BS 6399-1',
    windCode: 'BS 6399-2',
    fcu: 30, fy: 460, designStressFactor: 0.87, // 0.87*fy, Amendment 3 (γm,steel = 1.15)
    unitWeight: 24, // kN/m3, reinforced concrete
    finishes: 1.0, // kN/m2, finishes + partitions
    slabThicknessMm: 150,
    colSizeMm: [225, 225],
    beamSizeMm: [225, 450],
    storeyHeight: 3.0,
    spanDepth: { cantilever: 7, simplySupported: 20, continuous: 26 }
  };

  // Wall constructions. 225 mm sandcrete 3.0 kN/m2 is VERIFIED (structura.ng,
  // worked from the block). 150 mm is DERIVED from the same published method
  // — the working is shown here and wherever the value appears; it is NOT a
  // directly published value. The heavier / Nairaland figures are offered as
  // alternatives with their sources.
  var WALL_TYPES = {
    'sandcrete-225': {
      label: '225 mm hollow sandcrete block wall',
      thicknessMm: 225, weight: 3.0, unit: 'kN/m²',
      source: 'structura.ng — Dead and imposed loads',
      derivation: '450×225 face, 10 mm joints → 9.25 blocks/m²; blocks ~23 kg each → 2.09 kN/m²; mortar joints 0.28; render 15 mm both faces 0.60; total ≈ 3.0 kN/m².',
      verified: true
    },
    'sandcrete-150': {
      label: '150 mm hollow sandcrete block wall',
      thicknessMm: 150, weight: 2.4, unit: 'kN/m²',
      source: 'DERIVED from the published structura.ng method — not a directly published value',
      derivation: '150 mm blocks ~17–18.6 kg (Yola study, 28-day samples 17.0–18.6 kg); 9.25 blocks/m² × ~17.5 kg × 9.81/1000 ≈ 1.59 kN/m²; mortar 0.19; render 15 mm both faces 0.60; total ≈ 2.4 kN/m². Derived — confirm against a published figure before relying on it.',
      verified: false, derived: true
    },
    'sandcrete-225-heavy': {
      label: '225 mm sandcrete wall, heavier blocks / filled cores',
      thicknessMm: 225, weight: 3.9, unit: 'kN/m²',
      source: 'structura.ng — same page, strip-footing / ground-beam examples',
      derivation: 'Heavier blocks / thicker render / mortar-filled cores → 3.9 kN/m² on the same page.',
      verified: true
    },
    'sandcrete-225-nairaland': {
      label: '225 mm sandcrete wall (Nairaland worked example)',
      thicknessMm: 225, weight: 3.47, unit: 'kN/m²',
      source: 'Nairaland worked load-takedown example (450×225×225 block)',
      derivation: 'Unit weight of 450×225×225 sandcrete block = 3.47 kN/m²; wall 2.7 m high → 3.47 × 2.7 × 1.4 = 13.13 kN/m.',
      verified: true
    },
    'other': {
      label: 'Other wall construction — engineer enters the weight',
      thicknessMm: null, weight: null, unit: 'kN/m²',
      source: 'Engineer-entered (no default — the site never invents a wall weight)',
      derivation: 'Enter the weight per m² of wall face with its source.',
      verified: false
    }
  };

  // Imposed loads, BS 6399-1 Table 1 (verified — fact-check notes).
  // qk null = no default: the loads page asks, the module never guesses.
  // category / reducible: BS 6399-1 cl. 6.1 — ONLY categories A–D
  // qualify for the Table 2 reduction on columns/foundations. Plant or
  // machinery, storage, and loads specifically determined from knowledge
  // of the use do NOT qualify; neither do vehicle categories F/G, nor
  // roof imposed loads (BS 6399-3 — never reduced). 'other' is an
  // engineer-entered value, i.e. specifically determined (cl. 6.1(a)),
  // so it does not qualify either. The takedown carries the split
  // (reducible vs non-reducible imposed) per beam, per column and per
  // transfer load, and Table 2 is applied to the reducible part only,
  // counting only the floors that carry a qualifying load.
  var IMPOSED = {
    'dwelling': { label: 'Dwelling — room within a self-contained dwelling', qk: 1.5, concentrated: null, category: 'A', reducible: true, clause: 'BS 6399-1 Table 1, category A' },
    'dwelling-corridor': { label: 'Corridor / hall within a dwelling', qk: 1.5, concentrated: null, category: 'A', reducible: true, clause: 'BS 6399-1 Table 1, category A (same as the rooms it serves)' },
    'shared-stair': { label: 'Shared stair / corridor / landing (block of flats)', qk: 3.0, concentrated: null, category: 'C', reducible: true, clause: 'BS 6399-1 Table 1, category C3' },
    'balcony': { label: 'Balcony (single dwelling)', qk: 1.5, qkNote: 'minimum', concentrated: null, category: 'A', reducible: true, clause: 'BS 6399-1 Table 1' },
    'roof-access': { label: 'Flat roof with access', qk: 1.5, concentrated: null, category: 'roof', reducible: false, clause: 'BS 6399-1 Table 1' },
    'roof-no-access': { label: 'Roof without access (maintenance only)', qk: 0.75, qkNote: 'BS 6399-3 minimum 0.6 kN/m² on plan — the site uses 0.75 (BS 6399-1 Table 1), the higher of the two', concentrated: null, category: 'roof', reducible: false, clause: 'BS 6399-1 Table 1 (BS 6399-3:1988 cl. 4.3 minimum 0.6)' },
    'parking-F': { label: 'Parking — cars / light vans not exceeding 2500 kg', qk: 2.5, concentrated: 9.0, category: 'F', reducible: false, clause: 'BS 6399-1 Table 1, category F' },
    'parking-G': { label: 'Parking — vehicles over 2500 kg', qk: null, concentrated: null, category: 'G', reducible: false, clause: 'BS 6399-1 Table 1, category G — "to be determined for specific use"' },
    'other': { label: 'Other use — engineer enters the imposed load', qk: null, concentrated: null, category: 'determined', reducible: false, clause: 'BS 6399-1 Table 1 (engineer enters the value)' }
  };
  var FLOOR_USES = ['dwelling', 'dwelling-corridor', 'shared-stair', 'balcony', 'roof-access', 'roof-no-access', 'parking-F', 'parking-G', 'other'];

  // Load combinations (spec §2).
  var COMBINATIONS = [
    { id: 'uls-gq', label: '1.4Gk + 1.6Qk', factors: { g: 1.4, q: 1.6, w: 0 }, clause: 'BS 8110 Table 2.1', applies: 'gravity — used in the takedown' },
    { id: 'uls-gw', label: '1.4Gk + 1.4Wk', factors: { g: 1.4, q: 0, w: 1.4 }, clause: 'BS 8110 Table 2.1', applies: 'wind — no Phase A force until wind is entered and wind pressures are computed (later phase)' },
    { id: 'uls-gqw', label: '1.2(Gk + Qk + Wk)', factors: { g: 1.2, q: 1.2, w: 1.2 }, clause: 'BS 8110 Table 2.1', applies: 'wind — no Phase A force until wind is entered (later phase)' },
    { id: 'sls', label: '1.0 (serviceability)', factors: { g: 1.0, q: 1.0, w: 1.0 }, clause: 'BS 8110 Table 2.1', applies: 'serviceability — used in the takedown' }
  ];
  var PARTIAL_FACTORS = {
    dead: 1.4, imposed: 1.6, wind: 1.4, combined: 1.2,
    concreteFlexure: 1.5, concreteShear: 1.25, steel: 1.15
  };

  // BS 6399-1 Table 2 — reduction of imposed load on columns/foundations
  // ONLY, and only on the part of the imposed load that QUALIFIES
  // (categories A–D, cl. 6.1). Never slabs or beams, never parking (F/G),
  // storage, plant, specifically-determined loads, or roof imposed load.
  // `floorsCarried` passed here must be the count of QUALIFYING floors
  // carried, not the count of all floors. Column MOMENTS use the
  // unreduced beam-design load (clause 6.2 NOTE) — Phase B respects this.
  function reductionFor(floorsCarried) {
    var n = Math.floor(Number(floorsCarried));
    if (!isFinite(n) || n <= 1) return 0;
    if (n === 2) return 0.10;
    if (n === 3) return 0.20;
    if (n === 4) return 0.30;
    if (n >= 5 && n <= 10) return 0.40;
    return 0.50; // over 10
  }

  // BS 8110 Table 3.3 — nominal cover (mm), by exposure x grade.
  // null = that grade is not permitted for that exposure.
  var COVER_TABLE = {
    'Mild': { 30: 25, 35: 20, 40: 20, 45: 20, 50: 20 },
    'Moderate': { 30: null, 35: 35, 40: 30, 45: 25, 50: 20 },
    'Severe': { 30: null, 35: null, 40: 40, 45: 30, 50: 25 },
    'Very severe': { 30: null, 35: null, 40: 50, 45: 40, 50: 30 },
    'Most severe': { 30: null, 35: null, 40: null, 45: null, 50: 50 }
  };
  var EXPOSURES = ['Mild', 'Moderate', 'Severe', 'Very severe', 'Most severe'];
  var GRADES = [30, 35, 40, 45, 50];
  function coverFor(exposure, fcu) {
    var row = COVER_TABLE[exposure];
    if (!row) return { permitted: false, coverMm: null, message: 'Unknown exposure "' + exposure + '" — pick one of: ' + EXPOSURES.join(', ') + '.' };
    var grade = Number(fcu);
    if (row[grade] == null && row[grade] !== 0) {
      // Lowest permitted grade for this exposure.
      var lowest = null;
      GRADES.forEach(function (g) { if (row[g] != null && lowest == null) lowest = g; });
      return {
        permitted: false, coverMm: null, lowestGrade: lowest,
        message: 'C' + grade + ' is not permitted for ' + exposure + ' exposure — lowest grade C' + lowest + ', BS 8110 Table 3.3.'
      };
    }
    return { permitted: true, coverMm: row[grade], message: '' };
  }

  /* ---------- settings ---------- */
  function defaultSettings(floorCount) {
    var n = Math.max(1, Math.floor(Number(floorCount)) || 1);
    var uses = [];
    for (var i = 0; i < n; i++) uses.push('dwelling');
    return {
      fcu: STANDARDS.fcu,
      fy: STANDARDS.fy,
      exposure: 'Mild',
      unitWeight: STANDARDS.unitWeight, // kN/m3
      slabThicknessMm: STANDARDS.slabThicknessMm,
      finishes: STANDARDS.finishes, // kN/m2, all floors unless overridden
      finishesByFloor: null, // [kN/m2, ...] or null
      finishesByUse: null, // { useKey: kN/m2 } or null — beats per-floor
      wallType: 'sandcrete-225',
      wallWeightOverride: null, // kN/m2 — engineer-entered, overrides the type
      floorUses: uses, // one use key per floor (index 0 = ground)
      roomUses: {}, // { floorIndex: { roomIndex: useKey } }
      customQk: {}, // { floorIndex: kN/m2 } for use 'other'
      stairUse: 'dwelling', // 'dwelling' 1.5 | 'shared-stair' 3.0
      stairWaistMm: 150, // assumption — confirm from the drawing
      storeyHeightM: null, // m — floor-to-floor height, engineer-entered on the Loads page; null = not entered, 3.0 m default applies
      storeyHeightByFloor: null, // [m, ...] per-floor overrides, one per floor (index 0 = ground); null = no overrides — a blank floor follows the project height above, a blank project height falls back to 3.0 m
      roof: { deadBuildUp: null, access: false }, // dead kN/m2 — REQUIRED entry, no default
      wind: { speedMs: null, source: '', notGoverning: false },
      groundSlabCarried: false // ground slab is ground-bearing by default
    };
  }

  function normalizeSettings(input, floorCount) {
    var d = defaultSettings(floorCount);
    var s = clone(d);
    if (input && typeof input === 'object') {
      if (isNum(input.fcu)) s.fcu = input.fcu;
      if (isNum(input.fy)) s.fy = input.fy;
      if (typeof input.exposure === 'string' && input.exposure) s.exposure = input.exposure;
      if (isNum(input.unitWeight)) s.unitWeight = input.unitWeight;
      if (isNum(input.slabThicknessMm)) s.slabThicknessMm = input.slabThicknessMm;
      if (isNum(input.finishes)) s.finishes = input.finishes;
      if (Array.isArray(input.finishesByFloor)) s.finishesByFloor = input.finishesByFloor.slice();
      if (input.finishesByUse && typeof input.finishesByUse === 'object') s.finishesByUse = clone(input.finishesByUse);
      if (typeof input.wallType === 'string' && WALL_TYPES[input.wallType]) s.wallType = input.wallType;
      if (isNum(input.wallWeightOverride)) s.wallWeightOverride = input.wallWeightOverride;
      if (Array.isArray(input.floorUses)) {
        s.floorUses = input.floorUses.map(function (u) { return IMPOSED[u] ? u : 'dwelling'; });
      }
      if (input.roomUses && typeof input.roomUses === 'object') s.roomUses = clone(input.roomUses);
      if (input.customQk && typeof input.customQk === 'object') s.customQk = clone(input.customQk);
      if (input.stairUse === 'shared-stair' || input.stairUse === 'dwelling') s.stairUse = input.stairUse;
      if (isNum(input.stairWaistMm)) s.stairWaistMm = input.stairWaistMm;
      if (isNum(input.storeyHeightM) && input.storeyHeightM > 0) s.storeyHeightM = input.storeyHeightM;
      if (Array.isArray(input.storeyHeightByFloor)) {
        s.storeyHeightByFloor = input.storeyHeightByFloor.map(function (v) { return (isNum(v) && v > 0) ? v : null; });
        while (s.storeyHeightByFloor.length < floorCount) s.storeyHeightByFloor.push(null);
        s.storeyHeightByFloor = s.storeyHeightByFloor.slice(0, floorCount);
      }
      if (input.roof && typeof input.roof === 'object') {
        if (isNum(input.roof.deadBuildUp)) s.roof.deadBuildUp = input.roof.deadBuildUp;
        if (typeof input.roof.access === 'boolean') s.roof.access = input.roof.access;
      }
      if (input.wind && typeof input.wind === 'object') {
        if (isNum(input.wind.speedMs)) s.wind.speedMs = input.wind.speedMs;
        if (typeof input.wind.source === 'string') s.wind.source = input.wind.source;
        if (typeof input.wind.notGoverning === 'boolean') s.wind.notGoverning = input.wind.notGoverning;
      }
      if (typeof input.groundSlabCarried === 'boolean') s.groundSlabCarried = input.groundSlabCarried;
    }
    // floorUses must cover every floor.
    while (s.floorUses.length < d.floorUses.length) s.floorUses.push('dwelling');
    s.floorUses = s.floorUses.slice(0, d.floorUses.length);
    return s;
  }

  // Per-storey heights — the single source of truth for every
  // floor's height. Chain, in order: a per-floor override on the
  // Loads page (storeyHeightByFloor[floorIndex]) beats the project
  // height (storeyHeightM), which beats the floor's own height
  // (3.0 m in the samples), and the 3.0 m standard is the fallback
  // only. A height is never guessed from the drawing — 2D plans
  // carry no height. design.js layoutHeightM and the report mirror
  // this chain; they do not re-implement it.
  function storeyHeightInfo(settings, floor, floorIndex) {
    if (settings && Array.isArray(settings.storeyHeightByFloor)) {
      var ov = settings.storeyHeightByFloor[floorIndex];
      if (isNum(ov) && ov > 0) return { height: ov, source: 'per-floor' };
    }
    if (settings && isNum(settings.storeyHeightM) && settings.storeyHeightM > 0) return { height: settings.storeyHeightM, source: 'project' };
    if (floor && isNum(floor.height)) return { height: floor.height, source: 'floor' };
    return { height: STANDARDS.storeyHeight, source: 'default' };
  }
  function resolveStoreyHeightM(settings, floor, floorIndex) {
    return storeyHeightInfo(settings, floor, floorIndex).height;
  }

  function wallWeight(settings) {
    if (isNum(settings.wallWeightOverride)) {
      return { weight: settings.wallWeightOverride, type: WALL_TYPES[settings.wallType] || WALL_TYPES.other, overridden: true };
    }
    var t = WALL_TYPES[settings.wallType] || WALL_TYPES['sandcrete-225'];
    return { weight: t.weight, type: t, overridden: false };
  }

  function imposedFor(useKey, settings, floorIdx) {
    var def = IMPOSED[useKey] || IMPOSED.dwelling;
    if (def.qk != null) return { qk: def.qk, def: def, missing: false };
    if (useKey === 'other') {
      var custom = settings.customQk && settings.customQk[String(floorIdx)];
      if (isNum(custom)) return { qk: custom, def: def, missing: false, custom: true };
      return { qk: null, def: def, missing: true, reason: 'Imposed load for "other" use on this floor has not been entered — the loads page asks; the site never guesses.' };
    }
    if (useKey === 'parking-G') {
      return { qk: null, def: def, missing: true, reason: 'Parking category G (vehicles over 2500 kg) is "to be determined for specific use" — BS 6399-1 Table 1. No default; ask the engineer.' };
    }
    return { qk: null, def: def, missing: true, reason: 'No imposed load for use "' + useKey + '" — enter it on the loads page.' };
  }

  // Wind gate: required input (speed + source) or an explicit
  // "not governing — engineer to confirm" recorded as an assumption.
  // Wind checks stay blocked until entered; gravity is never blocked.
  function windStatus(settings) {
    var w = settings.wind || {};
    if (w.notGoverning) {
      return { state: 'not-governing', blocked: false, message: 'Wind recorded as "not governing — engineer to confirm" (assumption, flagged on the report). Wind checks are not run; gravity takedown is unaffected.' };
    }
    if (isNum(w.speedMs) && w.speedMs > 0 && w.source) {
      return { state: 'entered', blocked: false, message: 'Basic wind speed ' + w.speedMs + ' m/s, source: ' + w.source + '. Wind pressures are not computed in Phase A (later phase) — gravity takedown only.' };
    }
    return { state: 'missing', blocked: true, message: 'Basic wind speed + source are required (BS 6399-2), or mark wind "not governing — engineer to confirm". Wind checks are BLOCKED until entered; the gravity takedown is not blocked. No wind speed is ever invented.' };
  }

  // Deviation warnings — each names the standard it deviates from.
  // Deviations are always allowed; the warning is the record.
  function validateSettings(settings) {
    var warnings = [];
    if (settings.fcu < STANDARDS.fcu) warnings.push('Concrete grade C' + settings.fcu + ' is below the standard C' + STANDARDS.fcu + ' (BS 8110) — still allowed.');
    if (settings.fy < STANDARDS.fy) warnings.push('Steel fy ' + settings.fy + ' N/mm² is below the standard ' + STANDARDS.fy + ' N/mm² — still allowed.');
    if (settings.unitWeight !== STANDARDS.unitWeight) warnings.push('Concrete unit weight ' + settings.unitWeight + ' kN/m³ differs from the standard ' + STANDARDS.unitWeight + ' kN/m³ — still allowed.');
    if (settings.finishes < STANDARDS.finishes) warnings.push('Finishes + partitions ' + settings.finishes + ' kN/m² is below the standard ' + STANDARDS.finishes + ' kN/m² — still allowed.');
    if (Array.isArray(settings.finishesByFloor)) {
      settings.finishesByFloor.forEach(function (f, i) {
        if (isNum(f) && f < STANDARDS.finishes) warnings.push('Finishes + partitions on floor ' + (i + 1) + ' (' + f + ' kN/m²) is below the standard ' + STANDARDS.finishes + ' kN/m² — still allowed.');
      });
    }
    if (settings.finishesByUse && typeof settings.finishesByUse === 'object') {
      Object.keys(settings.finishesByUse).forEach(function (u) {
        var f = settings.finishesByUse[u];
        if (isNum(f) && f < STANDARDS.finishes) warnings.push('Finishes + partitions for use "' + u + '" (' + f + ' kN/m²) is below the standard ' + STANDARDS.finishes + ' kN/m² — still allowed.');
      });
    }
    if (settings.slabThicknessMm < STANDARDS.slabThicknessMm) warnings.push('Slab thickness ' + settings.slabThicknessMm + ' mm is below the starting default ' + STANDARDS.slabThicknessMm + ' mm — still allowed.');
    var cover = coverFor(settings.exposure, settings.fcu);
    if (!cover.permitted) warnings.push(cover.message);
    var ww = wallWeight(settings);
    if (ww.type && ww.type.derived) warnings.push('150 mm sandcrete wall weight 2.4 kN/m² is DERIVED from the published method, not a directly published value — confirm against a published figure before relying on it.');
    if (ww.type && ww.type.weight == null) warnings.push('Wall weight has no default for "' + (ww.type.label || settings.wallType) + '" — enter the weight with its source before the takedown can include wall loads.');
    if (ww.overridden) warnings.push('Wall weight overridden to ' + ww.weight + ' kN/m² (standard for ' + settings.wallType + ' is ' + (ww.type.weight == null ? 'none — required entry' : ww.type.weight + ' kN/m²') + ') — still allowed.');
    settings.floorUses.forEach(function (u, i) {
      var imp = IMPOSED[u];
      if (imp && imp.qk != null) {
        // Below-table check only applies where the engineer overrode a
        // standard value downward via customQk.
        if (u === 'other') {
          var custom = settings.customQk && settings.customQk[String(i)];
          if (isNum(custom) && custom < 1.5) warnings.push('Custom imposed load on floor ' + (i + 1) + ' (' + custom + ' kN/m²) is below the dwelling minimum 1.5 kN/m² (BS 6399-1 Table 1) — still allowed.');
        }
      }
      var chk = imposedFor(u, settings, i);
      if (chk.missing) warnings.push('Floor ' + (i + 1) + ' (' + (imp ? imp.label : u) + '): ' + chk.reason);
    });
    if (settings.roof.deadBuildUp == null) warnings.push('Roof dead load has not been entered — the top-storey takedown excludes roof dead load until the roof build-up is entered (no default is invented).');
    var wind = windStatus(settings);
    if (wind.blocked) warnings.push(wind.message);
    return warnings;
  }

  /* ---------- slab panels from the beam graph ---------- */
  // Faces of the beam graph by half-edge face walking: at each vertex the
  // next edge is the previous edge in CCW order from the reverse edge,
  // which traces the face on the left of each directed edge. Positive-area
  // faces are the beam-closed panels; the single negative-area face is the
  // outside. A face under 0.05 m2 or with fewer than 3 vertices is not a
  // panel. Panels are rectangular when they have 4 vertices; anything
  // else is a non-rectangular panel (load shared to edge beams by edge
  // length — approximate, and flagged as such).
  //
  // GROUND-BEARING ROOM AREAS (2026-12-31): on the ground floor the
  // slab bears on the ground, not on beams — so a room whose walls close
  // but which has no beam on one or more sides is NOT an unresolved
  // room: it is a ground-bearing slab area, and it is recorded as a
  // panel built from the room's own wall-face polygon (marked
  // roomFace), with wall edges (no beam on any edge) and the room's own
  // use. Its load is computed and shown like any other ground-floor
  // panel and excluded from the frame by the existing groundBearing
  // branch in computeLoads. This only happens when opts.groundBearing
  // is true — the caller passes fi2 === 0 && !settings.groundSlabCarried,
  // so a ground slab the engineer opted into the frame keeps its rooms
  // unresolved (a room-face panel has no beam to carry its load), and
  // suspended floors are untouched: a room with no beam-closed panel
  // above the ground stays unresolved, never guessed. No geometry is
  // invented — the panel IS the room's drawn wall face, and a room that
  // is not a closed wall loop (the open parking bay, open to the outside
  // on one side) gets no panel at all. On the owner's drawing this
  // closes all 9 ground-floor rooms (the north parking band: the north
  // wall has open entrance gaps at x 9.38–13.66 and 24.53–28.81, so no
  // beam can run along it, and the partitions are short stubs with no
  // D2 columns, so no beams run along them either) and resolves the
  // wall-on-slab loads that stood on those rooms; the one wall that
  // stands on no panel and no beam (the 1.79 m south-wall stub at the
  // open bay) stays unresolved, honestly.
  function detectPanels(layout, floor, opts) {
    var beams = (layout && layout.beams) || [];
    var nodes = {};
    var out = {};
    beams.forEach(function (b) {
      var a = keyOf(b.x1, b.y1), c = keyOf(b.x2, b.y2);
      nodes[a] = { x: b.x1, y: b.y1 };
      nodes[c] = { x: b.x2, y: b.y2 };
      (out[a] = out[a] || []).push({ to: c, angle: Math.atan2(b.y2 - b.y1, b.x2 - b.x1), beamId: b.id });
      (out[c] = out[c] || []).push({ to: a, angle: Math.atan2(b.y1 - b.y2, b.x1 - b.x2), beamId: b.id });
    });
    Object.keys(out).forEach(function (k) { out[k].sort(function (p, q) { return p.angle - q.angle; }); });
    var visited = {};
    var rawFaces = [];
    Object.keys(out).forEach(function (u) {
      out[u].forEach(function (e) {
        var id0 = u + '>' + e.to;
        if (visited[id0]) return;
        var verts = [u];
        var cur = u, nxt = e.to, guard = 0, ok = true;
        while (guard++ < 2000) {
          visited[cur + '>' + nxt] = true;
          verts.push(nxt);
          if (nxt === u) break;
          var revAngle = Math.atan2(nodes[cur].y - nodes[nxt].y, nodes[cur].x - nodes[nxt].x);
          var outs = out[nxt];
          var idx = -1;
          for (var i = 0; i < outs.length; i++) {
            if (outs[i].to === cur && Math.abs(outs[i].angle - revAngle) < 1e-9) { idx = i; break; }
          }
          if (idx === -1) { ok = false; break; }
          var nextEdge = outs[(idx - 1 + outs.length) % outs.length];
          cur = nxt; nxt = nextEdge.to;
        }
        if (!ok || verts.length < 4) return;
        var pts = verts.slice(0, -1).map(function (k) { return [nodes[k].x, nodes[k].y]; });
        var area = polySignedArea(pts);
        if (Math.abs(area) < 0.05) return;
        rawFaces.push({ corners: pts, signedArea: area });
      });
    });
    // Interior faces (positive area); the outside face is negative.
    var faces = rawFaces.filter(function (f) { return f.signedArea > 0; });
    function beamById(id) {
      for (var i = 0; i < beams.length; i++) if (beams[i].id === id) return beams[i];
      return null;
    }
    var panels = faces.map(function (f, pi) {
      var corners = f.corners;
      var area = f.signedArea;
      // Edge beams matched by endpoints — exact for axis-aligned beams.
      var edges = [];
      for (var i = 0; i < corners.length; i++) {
        var p = corners[i], q = corners[(i + 1) % corners.length];
        var len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        var found = null;
        beams.forEach(function (b) {
          var d1 = Math.hypot(b.x1 - p[0], b.y1 - p[1]) + Math.hypot(b.x2 - q[0], b.y2 - q[1]);
          var d2 = Math.hypot(b.x1 - q[0], b.y1 - q[1]) + Math.hypot(b.x2 - p[0], b.y2 - p[1]);
          if (Math.min(d1, d2) < 0.02) found = b.id;
        });
        edges.push({ beamId: found, length: r3(len), condition: 'simply supported', reason: '' });
      }
      var rectangular = corners.length === 4;
      var lx, ly;
      if (rectangular) {
        var sides = edges.map(function (e) { return e.length; }).sort(function (a, b) { return a - b; });
        lx = (sides[0] + sides[1]) / 2;
        ly = (sides[2] + sides[3]) / 2;
      } else {
        var xs = corners.map(function (c) { return c[0]; });
        var ys = corners.map(function (c) { return c[1]; });
        lx = Math.min(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys));
        ly = Math.max(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys));
      }
      var ratio = lx > 0 ? ly / lx : 0;
      return {
        id: 'S' + (pi + 1),
        corners: corners.map(function (c) { return [r2(c[0]), r2(c[1])]; }),
        area: r2(area),
        lx: r2(lx), ly: r2(ly), ratio: r2(ratio),
        type: ratio >= 2 ? 'one-way' : 'two-way',
        rectangular: rectangular,
        edges: edges,
        rooms: [], // filled below: rooms whose centroid falls in this panel
        use: null, qk: null
      };
    });
    // Edge conditions, from the endpoint-matched beams: an edge is
    // continuous where the slab continues over the beam (the beam is
    // shared by two panels); an exterior edge (one panel only) is simply
    // supported.
    var beamPanelCount = {};
    panels.forEach(function (p) {
      p.edges.forEach(function (e) {
        if (e.beamId) beamPanelCount[e.beamId] = (beamPanelCount[e.beamId] || 0) + 1;
      });
    });
    panels.forEach(function (p) {
      p.edges.forEach(function (e) {
        var shared = e.beamId ? (beamPanelCount[e.beamId] || 0) : 0;
        e.condition = shared >= 2 ? 'continuous' : 'simply supported';
        e.reason = shared >= 2
          ? 'Beam shared by two panels — the slab continues over the beam.'
          : 'Exterior edge — the beam carries this panel only.';
      });
    });
    // Rooms: resolved when the room centroid falls inside a panel.
    var rooms = (floor && floor.rooms) || [];
    var unresolvedRooms = [];
    rooms.forEach(function (room, ri) {
      var c = polyCentroid(room.polygon);
      var hit = null;
      panels.forEach(function (p) {
        if (pointInPolygon(c[0], c[1], p.corners)) hit = p;
      });
      if (hit) {
        hit.rooms.push({ index: ri, name: room.name || ('Room ' + (ri + 1)), type: room.type || 'Unlabelled', area: r2(polyArea(room.polygon)) });
      } else {
        unresolvedRooms.push({
          index: ri, name: room.name || ('Room ' + (ri + 1)), type: room.type || 'Unlabelled',
          area: r2(polyArea(room.polygon)), centroid: [r2(c[0]), r2(c[1])],
          reason: 'Unresolved panel — check the plan. The room is not inside any beam-closed panel, so no slab load is distributed from it and it gets no design.'
        });
      }
    });
    // Ground-bearing room areas (see the header note above): a room on
    // the ground floor that no beam-closed panel covers becomes a panel
    // from its own wall face — never an unresolved room, never a guessed
    // beam. lx/ly come from the bounding box (the same rule as a
    // non-rectangular beam panel); they are display-only, because a
    // ground-bearing panel is never designed as a suspended slab.
    if (opts && opts.groundBearing) {
      var stillUnresolved = [];
      unresolvedRooms.forEach(function (r) {
        var room = rooms[r.index];
        var poly = (room && room.polygon) || [];
        if (!room || poly.length < 3 || r.area < 0.05) { stillUnresolved.push(r); return; }
        var corners = poly.map(function (c) { return [r2(c[0]), r2(c[1])]; });
        var xs = corners.map(function (c) { return c[0]; });
        var ys = corners.map(function (c) { return c[1]; });
        var w = Math.max.apply(null, xs) - Math.min.apply(null, xs);
        var h = Math.max.apply(null, ys) - Math.min.apply(null, ys);
        var edges = [];
        for (var ei = 0; ei < corners.length; ei++) {
          var p0 = corners[ei], p1 = corners[(ei + 1) % corners.length];
          edges.push({ beamId: null, length: r3(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])), condition: 'simply supported', reason: 'Ground-bearing slab edge — the slab bears on the ground; no beam on this edge.' });
        }
        panels.push({
          id: 'S' + (panels.length + 1),
          corners: corners,
          area: r.area,
          lx: r2(Math.min(w, h)), ly: r2(Math.max(w, h)), ratio: r2(Math.min(w, h) > 0 ? Math.max(w, h) / Math.min(w, h) : 0),
          type: (Math.min(w, h) > 0 && Math.max(w, h) / Math.min(w, h) >= 2) ? 'one-way' : 'two-way',
          rectangular: corners.length === 4,
          edges: edges,
          rooms: [{ index: r.index, name: r.name, type: r.type, area: r.area }],
          roomFace: true, roomIndex: r.index,
          use: null, qk: null
        });
      });
      unresolvedRooms = stillUnresolved;
    }
    return { panels: panels, unresolvedRooms: unresolvedRooms };
  }

  // Distribute one panel's total load (kN, dead and imposed separately)
  // to its edge beams. Imposed load is split into the part that qualifies
  // for the Table 2 reduction (categories A–D) and the part that does not
  // (parking F, storage/plant, specifically-determined, roof) — the split
  // is carried through the takedown, never merged back. Returns
  // [{ beamId, dead, impRed, impNonRed, impRoof, kind }].
  //   one-way: the total splits to the two long-side beams (each half).
  //   two-way: 45-degree yield-line — trapezoidal to the long sides,
  //     triangular to the short sides.
  //   non-rectangular: shared to edge beams by edge length (approximate,
  //     flagged — the yield-line distribution needs a rectangle).
  function distributePanel(panel, totalDead, totalImpRed, totalImpNonRed, totalImpRoof) {
    var out = [];
    var edges = panel.edges.filter(function (e) { return e.beamId; });
    if (!edges.length) return out;
    function push(beamId, share, kind) {
      out.push({ beamId: beamId, dead: totalDead * share, impRed: totalImpRed * share, impNonRed: totalImpNonRed * share, impRoof: totalImpRoof * share, kind: kind });
    }
    if (!panel.rectangular) {
      var totalLen = 0;
      edges.forEach(function (e) { totalLen += e.length; });
      edges.forEach(function (e) { push(e.beamId, totalLen > 0 ? e.length / totalLen : 0, 'non-rectangular — shared by edge length (approximate)'); });
      return out;
    }
    if (panel.type === 'one-way') {
      var longEdges = edges.slice().sort(function (a, b) { return b.length - a.length; }).slice(0, 2);
      longEdges.forEach(function (e) { push(e.beamId, 0.5, 'one-way — half the panel load to each long-side beam'); });
      return out;
    }
    // Two-way: lx short, ly long. Long side gets lx*(2*ly - lx)/4 of the
    // area; short side gets lx*lx/4. Shares sum to 1 (area = lx*ly) —
    // normalised so rounding in lx/ly/area cannot leak load.
    var lx = panel.lx, ly = panel.ly, area = panel.area;
    var longShare = (lx * (2 * ly - lx) / 4) / area;
    var shortShare = (lx * lx / 4) / area;
    var shareSum = 2 * longShare + 2 * shortShare;
    if (shareSum > 0) { longShare /= shareSum; shortShare /= shareSum; }
    var sorted = edges.slice().sort(function (a, b) { return b.length - a.length; });
    sorted.forEach(function (e, i) {
      push(e.beamId, i < 2 ? longShare : shortShare, i < 2 ? 'two-way — trapezoidal to the long side' : 'two-way — triangular to the short side');
    });
    return out;
  }

  /* ---------- takedown ---------- */
  var BEAM_SUPPORT_TOL = 0.12; // m — same as the placement engine
  var COL_MATCH_TOL = 0.15; // m — column above within this of column below = continuing

  function beamLength(b) { return Math.hypot(b.x2 - b.x1, b.y2 - b.y1); }
  function isHorizontal(b) { return Math.abs(b.y1 - b.y2) < 0.01; }

  // Wall load on one floor. A wall's load goes where the wall sits:
  //   - the part of the wall that runs along a beam line loads that beam
  //     (height less the beam depth — the wall sits ON the beam);
  //   - the rest of the wall sits on the slab, so its load (full height)
  //     goes to the panels the wall crosses, in proportion to the length
  //     inside each panel — the slab then distributes it by the panel
  //     method. A length that crosses no panel is listed as unresolved
  //     wall-on-slab load, never silently dropped.
  // The finishes + partitions allowance (1.0 kN/m2) covers LIGHT
  // partitions only — these are full 225/150 mm block walls, so there is
  // no double count.
  // Returns { perBeam, perPanelSlab, unresolvedSlabWall }.
  function assignWalls(floor, beams, panels, wallPerM, storeyHeight, beamDepthM) {
    var perBeam = {};
    var perPanelSlab = {};
    var unresolvedSlabWall = [];
    (floor.walls || []).forEach(function (w, wi) {
      var len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      if (len < 0.01) return;
      var horiz = Math.abs(w.y1 - w.y2) < 0.01;
      var overlaps = [];
      beams.forEach(function (b) {
        if (horiz !== isHorizontal(b)) return;
        if (horiz && Math.abs(b.y1 - w.y1) > 0.06) return;
        if (!horiz && Math.abs(b.x1 - w.x1) > 0.06) return;
        var wLo = horiz ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2);
        var wHi = horiz ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
        var bLo = horiz ? Math.min(b.x1, b.x2) : Math.min(b.y1, b.y2);
        var bHi = horiz ? Math.max(b.x1, b.x2) : Math.max(b.y1, b.y2);
        var ov = Math.min(wHi, bHi) - Math.max(wLo, bLo);
        if (ov > 0.06) overlaps.push({ beamId: b.id, overlap: ov });
      });
      var overlapLen = 0;
      overlaps.forEach(function (o) { overlapLen += o.overlap; });
      var beamLen = Math.min(overlapLen, len);
      var slabLen = len - beamLen;
      // A sliver under 0.05 m is overlap-threshold noise, not a real
      // slab length — fold it into the beam part.
      if (slabLen < 0.05) { beamLen = len; slabLen = 0; }
      // Beam part: height less the beam depth, shared to overlapping
      // beams in proportion to overlap.
      if (beamLen > 0 && overlaps.length) {
        var perMOnBeam = wallPerM * (storeyHeight - beamDepthM);
        var beamLoadTotal = perMOnBeam * beamLen;
        var ovSum = 0;
        overlaps.forEach(function (o) { ovSum += o.overlap; });
        overlaps.forEach(function (o) {
          var load = beamLoadTotal * (o.overlap / ovSum);
          perBeam[o.beamId] = perBeam[o.beamId] || { dead: 0, length: 0 };
          perBeam[o.beamId].dead += load;
          perBeam[o.beamId].length += o.overlap;
        });
      }
      // Slab part: full height, sampled along the wall in 0.1 m chunks
      // and assigned to the panel each chunk falls in.
      if (slabLen > 0) {
        var perMOnSlab = wallPerM * storeyHeight;
        var chunk = 0.1;
        var chunks = Math.max(1, Math.ceil(len / chunk));
        var chunkLen = len / chunks;
        var lenInPanel = {};
        var lenNowhere = 0;
        for (var ci = 0; ci < chunks; ci++) {
          var t = (ci + 0.5) / chunks;
          var px = w.x1 + (w.x2 - w.x1) * t;
          var py = w.y1 + (w.y2 - w.y1) * t;
          var hit = null;
          (panels || []).forEach(function (p) {
            if (pointInPolygon(px, py, p.corners)) hit = p;
          });
          // A wall that runs exactly on a panel edge tests outside both
          // panels — nudge 0.05 m to either side and take the first hit.
          // The wall sits on the slab edge between the two panels; either
          // adjacent panel carries it.
          if (!hit) {
            var nudges = horiz ? [[0, 0.05], [0, -0.05]] : [[0.05, 0], [-0.05, 0]];
            for (var ni = 0; ni < nudges.length && !hit; ni++) {
              (panels || []).forEach(function (p) {
                if (!hit && pointInPolygon(px + nudges[ni][0], py + nudges[ni][1], p.corners)) hit = p;
              });
            }
          }
          if (hit) lenInPanel[hit.id] = (lenInPanel[hit.id] || 0) + chunkLen * (slabLen / len);
          else lenNowhere += chunkLen * (slabLen / len);
        }
        Object.keys(lenInPanel).forEach(function (pid) {
          perPanelSlab[pid] = (perPanelSlab[pid] || 0) + perMOnSlab * lenInPanel[pid];
        });
        if (lenNowhere > 0.01) {
          unresolvedSlabWall.push({
            wallIndex: wi, from: [r2(w.x1), r2(w.y1)], to: [r2(w.x2), r2(w.y2)],
            length: r2(lenNowhere),
            load: trace(r3(perMOnSlab * lenNowhere), 'kN', 'computed',
              'wall-on-slab load with no panel under it = weight × full height × length',
              'Analysis fact-check — per-metre run = kN/m² × wall height',
              [inp('wall weight', wallPerM, 'kN/m²', 'standard'), inp('height', r3(storeyHeight), 'm', 'input'), inp('length', r2(lenNowhere), 'm', 'computed')]),
            reason: 'Unresolved wall-on-slab load — this length of wall crosses no beam-closed panel. The load is computed and listed, not silently dropped and not assigned to a guessed beam.'
          });
        }
      }
    });
    return { perBeam: perBeam, perPanelSlab: perPanelSlab, unresolvedSlabWall: unresolvedSlabWall };
  }

  // Stair flights on one floor -> point loads on beams.
  // Each flight is a slab strip: dead = waist + steps + finishes per m2
  // of plan area; steps = 0.5 x riser x 24 (triangle per tread, from the
  // drawing's own riser). Half the load lands at each end.
  function stairPointLoads(floor, floorIdx, topIdx, layouts, settings, finishes) {
    var out = []; // { floorIdx, x, y, dead, imp, source }
    var unresolved = [];
    // Per-storey heights: this floor's height comes from the
    // resolver (per-floor override → project height → floor height
    // → 3.0 m default), so a taller ground floor raises only the
    // ground floor's wall loads and column self-weight.
    var height = resolveStoreyHeightM(settings, floor, floorIdx);
    var flights = (floor && floor.stairs) || [];
    var stairQk = (IMPOSED[settings.stairUse] || IMPOSED.dwelling).qk;
    flights.forEach(function (f, fi) {
      var horiz = f.orientation === 'h';
      var len = horiz ? Math.abs(f.y1 - f.y0) : Math.abs(f.x1 - f.x0);
      var wid = horiz ? Math.abs(f.x1 - f.x0) : Math.abs(f.y1 - f.y0);
      if (len < 0.1 || wid < 0.1 || !f.treads) return;
      var riseShare = isNum(f.riseShare) ? f.riseShare : (1 / flights.length);
      var rise = riseShare * height;
      var riser = rise / f.treads;
      var going = len / f.treads;
      var area = len * wid;
      var waist = settings.stairWaistMm / 1000;
      // Slope factor (fixed in Phase F — Phase A previously charged
      // the waist at h × 24 with NO slope factor, understating the
      // stair dead load): the waist is h × 24 per m² of SLOPE, so per
      // m² of HORIZONTAL (plan) area it is h × 24 × √(R²+T²)/T.
      // Verified: fppengineering half-turn worked example — waist
      // 0.175 × 24 = 4.2 kN/m² on the slope, × 1.25 = 5.25 kN/m² on
      // plan (see analysis-factcheck.md, Phase E).
      var slope = Math.sqrt(riser * riser + going * going) / going;
      var wDead = waist * settings.unitWeight * slope + 0.5 * riser * settings.unitWeight + finishes;
      var totalDead = wDead * area;
      var totalImp = stairQk * area;
      var cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
      var startPt, endPt;
      if (horiz) {
        startPt = f.direction === '-y' ? [cx, f.y1] : [cx, f.y0];
        endPt = f.direction === '-y' ? [cx, f.y0] : [cx, f.y1];
      } else {
        startPt = f.direction === '-x' ? [f.x1, cy] : [f.x0, cy];
        endPt = f.direction === '-x' ? [f.x0, cy] : [f.x1, cy];
      }
      var label = 'Stair flight ' + (f.stairId != null ? f.stairId : (fi + 1)) + ' (' + floor.name + ')';
      // Lower end lands on this floor's beams — except the ground floor,
      // whose lower end bears on the ground.
      if (floorIdx === 0) {
        out.push({ floorIdx: floorIdx, x: startPt[0], y: startPt[1], dead: totalDead / 2, imp: totalImp / 2, source: label + ' — lower end', groundBearing: true });
      } else {
        out.push({ floorIdx: floorIdx, x: startPt[0], y: startPt[1], dead: totalDead / 2, imp: totalImp / 2, source: label + ' — lower end' });
      }
      // Upper end lands on the floor above (capped at the top floor —
      // the top flight's landing is at roof-access level).
      var upperFloor = Math.min(floorIdx + 1, topIdx);
      out.push({ floorIdx: upperFloor, x: endPt[0], y: endPt[1], dead: totalDead / 2, imp: totalImp / 2, source: label + ' — upper end' });
      // Keep the derivation on the flight for the report. Keyed per
      // FLIGHT (ST<floor>-F<flight>, the same id design.js uses) —
      // both flights of one stair share a stairId, so keying by the
      // stair label collided and the later flight overwrote the
      // earlier (fixed in Phase F; see the regression check in
      // test/verify-analysis.mjs).
      var derivKey = 'ST' + (floorIdx + 1) + '-F' + (fi + 1);
      out._deriv = out._deriv || {};
      out._deriv[derivKey] = {
        label: label,
        area: r2(area), riser: r3(riser), going: r3(going), slope: r3(slope),
        wDead: trace(r3(wDead), 'kN/m²', 'computed',
          'stair dead = waist × 24 × slope factor + 0.5 × riser × 24 (steps) + finishes',
          'BS 8110 §5.5 stair build-up (waist + steps, from the drawing); slope factor √(R²+T²)/T — fppengineering half-turn worked example',
          [inp('waist', settings.stairWaistMm, 'mm', 'assumption'), inp('riser', r3(riser), 'm', 'computed'), inp('going', r3(going), 'm', 'computed'), inp('slope factor', r3(slope), '', 'computed'), inp('unit weight', settings.unitWeight, 'kN/m³', 'standard'), inp('finishes', finishes, 'kN/m²', 'input')]),
        wImp: trace(stairQk, 'kN/m²', 'standard',
          'stair imposed load',
          (IMPOSED[settings.stairUse] || IMPOSED.dwelling).clause,
          [inp('stair use', settings.stairUse, '', 'input')])
      };
    });
    return { points: out, unresolved: unresolved, derivations: out._deriv || {} };
  }

  // Group one floor's beams into continuous lines (collinear chains).
  function beamLines(beams) {
    var byLine = {};
    beams.forEach(function (b) {
      var k = isHorizontal(b) ? 'h:' + b.y1.toFixed(2) : 'v:' + b.x1.toFixed(2);
      (byLine[k] = byLine[k] || []).push(b);
    });
    var lines = [];
    Object.keys(byLine).forEach(function (k) {
      var list = byLine[k].slice();
      var horiz = k.charAt(0) === 'h';
      list.sort(function (a, b) {
        return horiz ? (Math.min(a.x1, a.x2) - Math.min(b.x1, b.x2)) : (Math.min(a.y1, a.y2) - Math.min(b.y1, b.y2));
      });
      // Split into chains where beams touch end-to-end (within 0.06 m).
      var chain = [list[0]];
      for (var i = 1; i < list.length; i++) {
        var prev = chain[chain.length - 1];
        var prevEnd = horiz ? Math.max(prev.x1, prev.x2) : Math.max(prev.y1, prev.y2);
        var curStart = horiz ? Math.min(list[i].x1, list[i].x2) : Math.min(list[i].y1, list[i].y2);
        if (Math.abs(curStart - prevEnd) <= 0.06) chain.push(list[i]);
        else { lines.push(chain); chain = [list[i]]; }
      }
      lines.push(chain);
    });
    return lines;
  }

  // Nearest beam to a point on one floor (within tolerance), with the
  // distance along the beam from its start end.
  function nearestBeam(beams, x, y, tol) {
    var best = null;
    beams.forEach(function (b) {
      var r = distPointToSegment(x, y, b.x1, b.y1, b.x2, b.y2);
      if (r.d <= tol && (!best || r.d < best.d)) {
        best = { beam: b, d: r.d, a: r.t * beamLength(b) };
      }
    });
    return best;
  }

  function matchColumn(columns, x, y, tol) {
    for (var i = 0; i < columns.length; i++) {
      if (Math.hypot(columns[i].x - x, columns[i].y - y) <= tol) return columns[i];
    }
    return null;
  }

  /* ---------- computeLoads: the takedown ---------- */
  // computeLoads(project, layouts, settingsInput, placementPrefs)
  //   project: { name, storeys: [{ name, height, walls, rooms, stairs }] }
  //   layouts: engine layouts (after checkContinuity), same order as storeys
  //   settingsInput: analysis settings (defaults fill the gaps)
  //   placementPrefs: { colSize: [225,225], beamSize: [225,450] }
  // Returns the full traced takedown (see the header for the method).
  function computeLoads(project, layouts, settingsInput, placementPrefs) {
    var floors = (project && project.storeys) || [];
    var n = floors.length;
    if (!n) throw new Error('No floors in this project — the takedown needs at least one floor.');
    if (!layouts || layouts.length !== n) throw new Error('Layouts do not match the floors — re-run the placement first.');
    var settings = normalizeSettings(settingsInput, n);
    var prefs = placementPrefs || {};
    var colSize = (Array.isArray(prefs.colSize) && prefs.colSize.length === 2) ? prefs.colSize : STANDARDS.colSizeMm;
    var beamSize = (Array.isArray(prefs.beamSize) && prefs.beamSize.length === 2) ? prefs.beamSize : STANDARDS.beamSizeMm;
    var beamDepthM = beamSize[1] / 1000;
    var colAreaM2 = (colSize[0] / 1000) * (colSize[1] / 1000);
    var beamSelfPerM = (beamSize[0] / 1000) * (beamSize[1] / 1000) * settings.unitWeight; // kN/m
    var slabSelf = (settings.slabThicknessMm / 1000) * settings.unitWeight; // kN/m2
    var ww = wallWeight(settings);
    var wallPerM2 = ww.weight; // kN/m2 of wall face (null = required entry)
    var wind = windStatus(settings);
    var warnings = validateSettings(settings);

    function finishesAt(fi) {
      if (Array.isArray(settings.finishesByFloor) && isNum(settings.finishesByFloor[fi])) return settings.finishesByFloor[fi];
      return settings.finishes;
    }
    // Finishes for a panel: per-use value beats per-floor, which beats
    // the global value.
    function finishesFor(fi, useKey) {
      if (settings.finishesByUse && isNum(settings.finishesByUse[useKey])) return settings.finishesByUse[useKey];
      return finishesAt(fi);
    }
    // Room use precedence (room labelling): an explicit per-room use
    // set on the Loads page beats everything; a floor use with NO
    // verified load ('other' or 'parking-G' — "the engineer enters
    // the value") beats a label, so a label can never silently supply
    // a load the engineer marked undetermined; otherwise a labelled
    // room follows its label, and an unlabelled room (or a label
    // with no use key) follows the floor use.
    function useAt(fi, roomIdx) {
      var ru = settings.roomUses && settings.roomUses[String(fi)];
      if (ru && ru[String(roomIdx)] && IMPOSED[ru[String(roomIdx)]]) return ru[String(roomIdx)];
      var floorUse = settings.floorUses[fi] || 'dwelling';
      var floorDef = IMPOSED[floorUse];
      if (floorDef && floorDef.qk == null) return floorUse;
      if (LB && LB.useKeyForType) {
        var fl = floors[fi];
        var room = fl && fl.rooms && fl.rooms[roomIdx];
        if (room && room.type) {
          var lk = LB.useKeyForType(room.type, settings.stairUse);
          if (lk && IMPOSED[lk]) return lk;
        }
      }
      return floorUse;
    }

    var perFloor = [];
    var unresolved = { walls: [], stairs: [], transfers: [], panels: [], roof: [] };
    var stairDerivations = {};
    var totals = {
      introducedDead: 0, introducedImp: 0, introducedImpNonRed: 0, introducedImpRoof: 0,
      colSelfTotal: 0, footingDead: 0, footingImp: 0, footingImpNonRed: 0, footingImpRoof: 0, footingUltReduced: 0,
      unresolvedWall: 0, unresolvedStair: 0, unresolvedTransfer: 0,
      groundSlabExcluded: 0, groundSlabExcludedImp: 0
    };

    // Transfer point loads arriving on each floor from new columns above.
    var transferIn = [];
    for (var i = 0; i < n; i++) transferIn.push([]);
    // Stair point loads are computed per floor from that floor's flights.
    var stairByFloor = [];
    for (var fi = 0; fi < n; fi++) {
      var st = stairPointLoads(floors[fi], fi, n - 1, layouts, settings, finishesAt(fi));
      stairByFloor.push(st);
      Object.keys(st.derivations).forEach(function (k) { stairDerivations[k] = st.derivations[k]; });
    }

    // Stacks carried down: stackKey -> { x, y, id, dead, imp, impRoof, rows }
    var stacks = {};
    var stackOrder = [];
    function stackKey(x, y) { return keyOf(x, y); }

    for (var fi2 = n - 1; fi2 >= 0; fi2--) {
      var floor = floors[fi2];
      var layout = layouts[fi2] || {};
      var beams = layout.beams || [];
      var columns = layout.columns || [];
      // Per-storey heights: this floor's height comes from the
      // resolver (per-floor override → project height → floor height
      // → 3.0 m default), so a taller ground floor raises only the
      // ground floor's wall loads and column self-weight.
      var height = resolveStoreyHeightM(settings, floor, fi2);
      var floorRec = {
        floorIndex: fi2, name: floor.name || ('Floor ' + (fi2 + 1)),
        height: height, panels: [], unresolvedRooms: [],
        beams: [], columns: [], unresolvedWalls: [], unresolvedStairs: [], unresolvedTransfers: []
      };
      perFloor.push(floorRec);

      // --- panels + slab loads ---
      // The ground floor slab bears on the ground (unless the engineer
      // opted it into the frame), so rooms there that no beam-closed
      // panel covers are recorded as ground-bearing room areas, not
      // unresolved rooms — see detectPanels.
      var det = detectPanels(layout, floor, { groundBearing: fi2 === 0 && !settings.groundSlabCarried });
      floorRec.unresolvedRooms = det.unresolvedRooms;
      det.unresolvedRooms.forEach(function (r) {
        unresolved.panels.push({ floorIndex: fi2, floorName: floorRec.name, room: r.name, area: r.area, reason: r.reason });
      });
      // --- first-floor floor slab (ground-floor ceiling, z = 3 m) ---
      // The ground floor's own panels are ground-bearing (z = 0). The
      // slab the first floor stands on — the ground floor's ceiling at
      // z = 3 m — is a separate suspended slab, carried by the
      // ground-floor beams. It is built from the ground floor's
      // beam-closed panels (the same faces the beams enclose),
      // EXCLUDING any panel the staircase passes through: a panel whose
      // bounding box overlaps a stair flight on this floor or the floor
      // above stays open as the stairwell void. Room-face panels
      // (ground-bearing room areas) are not beam-closed, so they get no
      // ceiling copy — the ceiling only spans where beams enclose it.
      // Single-storey buildings have no floor above the ground floor,
      // so they get no ceiling panels (the roof module covers the top).
      if (fi2 === 0 && n > 1) {
        var stairBoxes = [];
        [floors[0], floors[1]].forEach(function (fl) {
          (fl && fl.stairs || []).forEach(function (s) {
            if (isNum(s.x0) && isNum(s.x1) && isNum(s.y0) && isNum(s.y1)) {
              stairBoxes.push({ x0: Math.min(s.x0, s.x1), x1: Math.max(s.x0, s.x1), y0: Math.min(s.y0, s.y1), y1: Math.max(s.y0, s.y1) });
            }
          });
        });
        var ceilN = 0;
        det.panels.slice().forEach(function (p) {
          if (p.roomFace) return; // room-face panels are not beam-closed
          var xs = p.corners.map(function (c) { return c[0]; });
          var ys = p.corners.map(function (c) { return c[1]; });
          var bx0 = Math.min.apply(null, xs), bx1 = Math.max.apply(null, xs);
          var by0 = Math.min.apply(null, ys), by1 = Math.max.apply(null, ys);
          var overStair = stairBoxes.some(function (s) {
            return bx0 < s.x1 && bx1 > s.x0 && by0 < s.y1 && by1 > s.y0;
          });
          if (overStair) return; // stairwell void stays open
          ceilN++;
          det.panels.push({
            id: 'CE' + ceilN,
            corners: p.corners.map(function (c) { return [c[0], c[1]]; }),
            area: p.area, lx: p.lx, ly: p.ly, ratio: p.ratio,
            type: p.type, rectangular: p.rectangular,
            edges: p.edges.map(function (e) { return { beamId: e.beamId, length: e.length, condition: e.condition, reason: e.reason }; }),
            rooms: [],
            ceiling: true, ceilingOf: p.id,
            use: null, qk: null
          });
        });
      }
      // Per-beam panel contributions: { beamId: { dead, imp, impRoof } }
      var panelContrib = {};
      var floorPanelDead = 0, floorPanelImp = 0, floorPanelImpNonRed = 0;
      // Roof loads on the top floor (accumulated in the panel loop below
      // and added to the introduced totals after the floor). The build-up
      // is engineer input (never invented).
      var roofDead = 0, roofImp = 0;
      var roofUseKey = settings.roof.access ? 'roof-access' : 'roof-no-access';
      var roofQk = IMPOSED[roofUseKey].qk;
      det.panels.forEach(function (panel) {
        var c = polyCentroid(panel.corners);
        // A slab carries the loads of the floor that stands ON it — the
        // slab at the top of floor fi2 is the floor of fi2+1. So a panel
        // on floor fi2 carries floor fi2+1's loads (the z=3 ceiling
        // panels carry the first floor, the z=6 panels the second
        // floor); the top floor's panels carry roof only. The one
        // exception is a ground-bearing panel (z=0): it carries its own
        // floor's loads and is excluded from the frame.
        var isGroundBearing = (fi2 === 0 && !settings.groundSlabCarried && !panel.ceiling);
        // Roof-only applies from the second storey up: a slab carries the
        // floor above it, and the roof is the floor above the top storey.
        // A SINGLE-storey building has no floor above the ground floor,
        // so its slab carries its own floor's loads (the hand calculation
        // pins this: a carried ground slab carries dwelling loads) and
        // the roof build-up is added on top by the roof block below.
        var isRoof = !isGroundBearing && (fi2 === n - 1) && (n > 1);
        var carryFi;
        if (isGroundBearing) carryFi = fi2;
        else if (isRoof) carryFi = fi2; // roof (handled by the isRoof branch)
        else if (fi2 + 1 < n) carryFi = fi2 + 1;
        else carryFi = fi2; // single storey: no floor above, carry own floor's loads
        var carryFloor = floors[carryFi] || floor;
        var roomHit = null;
        if (!isRoof) {
          // A ground-bearing room-area panel IS its room — use the room
          // it was built from, never the centroid lookup (a concave room's
          // centroid can fall outside its own polygon, into a neighbour).
          // The shortcut only applies when the panel carries its own
          // floor's loads (carryFi === fi2); a panel carrying the floor
          // above uses the centroid lookup on that floor's rooms.
          if (panel.roomFace && carryFi === fi2 && (carryFloor.rooms || [])[panel.roomIndex]) {
            roomHit = { room: carryFloor.rooms[panel.roomIndex], index: panel.roomIndex };
          } else {
            (carryFloor.rooms || []).forEach(function (room, ri) {
              if (pointInPolygon(c[0], c[1], room.polygon)) roomHit = { room: room, index: ri };
            });
          }
        }
        var useKey, imp, pfin, gk, totalDead, totalImp, totalImpRoof, selfDead, buildUpDead;
        if (isRoof) {
          // Roof slab: self-weight + entered build-up (never invented),
          // roof imposed (no finishes — the build-up covers the roof).
          useKey = roofUseKey;
          imp = imposedFor(useKey, settings, fi2);
          pfin = 0;
          buildUpDead = (settings.roof.deadBuildUp != null ? settings.roof.deadBuildUp : 0) * panel.area;
          selfDead = slabSelf * panel.area;
          gk = slabSelf + (settings.roof.deadBuildUp != null ? settings.roof.deadBuildUp : 0); // kN/m2
          totalDead = selfDead + buildUpDead;
          totalImp = 0;
          totalImpRoof = (imp.qk != null ? imp.qk : 0) * panel.area;
          panel.roomName = 'Roof';
        } else {
          useKey = roomHit ? useAt(carryFi, roomHit.index) : (settings.floorUses[carryFi] || 'dwelling');
          imp = imposedFor(useKey, settings, carryFi);
          pfin = finishesFor(carryFi, useKey);
          gk = slabSelf + pfin; // kN/m2
          totalDead = gk * panel.area;
          totalImp = imp.qk != null ? imp.qk * panel.area : 0;
          totalImpRoof = 0;
          selfDead = totalDead; buildUpDead = 0;
          panel.roomName = roomHit ? (roomHit.room.name || ('Room ' + (roomHit.index + 1))) : null;
        }
        panel.use = useKey;
        panel.qk = imp.qk;
        if (isRoof) {
          panel.gk = trace(r3(gk), 'kN/m²', 'computed',
            'slab Gk = slab self-weight + roof build-up = ' + r3(slabSelf) + ' + ' + (settings.roof.deadBuildUp != null ? settings.roof.deadBuildUp : 0) + (settings.roof.deadBuildUp == null ? ' (build-up not entered — roof dead load excluded, see warning)' : ''),
            'Spec §3.1 — self-weight from size × 24 kN/m³',
            [inp('slab thickness', settings.slabThicknessMm, 'mm', 'input'), inp('unit weight', settings.unitWeight, 'kN/m³', 'standard'), inp('roof build-up', settings.roof.deadBuildUp != null ? settings.roof.deadBuildUp : 0, 'kN/m²', 'input')]);
        } else {
          panel.gk = trace(r3(gk), 'kN/m²', 'computed',
            'slab Gk = slab self-weight + finishes = ' + r3(slabSelf) + ' + ' + pfin,
            'Spec §3.1 — self-weight from size × 24 kN/m³',
            [inp('slab thickness', settings.slabThicknessMm, 'mm', 'input'), inp('unit weight', settings.unitWeight, 'kN/m³', 'standard'), inp('finishes', pfin, 'kN/m²', 'input')]);
        }
        panel.qkTraced = imp.qk != null
          ? trace(imp.qk, 'kN/m²', 'standard', 'imposed load for ' + (IMPOSED[useKey] ? IMPOSED[useKey].label : useKey), imp.def.clause, [inp('use', useKey, '', 'input')])
          : trace(0, 'kN/m²', 'assumption', 'imposed load NOT included — ' + (imp.reason || 'no value'), imp.def.clause, [inp('use', useKey, '', 'input')]);
        var loadImp = totalImp + totalImpRoof;
        panel.loadService = trace(r3(totalDead + loadImp), 'kN', 'computed', 'panel service load = (Gk + Qk) × area', 'BS 8110 Table 2.1 (serviceability 1.0)', [inp('Gk', r3(gk), 'kN/m²', 'computed'), inp('Qk', imp.qk == null ? 0 : imp.qk, 'kN/m²', 'standard'), inp('area', panel.area, 'm²', 'computed')]);
        panel.loadUltimate = trace(r3(1.4 * totalDead + 1.6 * loadImp), 'kN', 'computed', 'panel ultimate load = (1.4Gk + 1.6Qk) × area', 'BS 8110 Table 2.1', [inp('Gk', r3(gk), 'kN/m²', 'computed'), inp('Qk', imp.qk == null ? 0 : imp.qk, 'kN/m²', 'standard'), inp('area', panel.area, 'm²', 'computed')]);
        if (imp.missing) {
          warnings.push('Panel ' + panel.id + ' on ' + ((carryFloor && carryFloor.name) || floorRec.name) + ' (' + (IMPOSED[useKey] ? IMPOSED[useKey].label : useKey) + '): ' + imp.reason + ' Its imposed load is excluded from the takedown.');
        }
        if (isGroundBearing) {
          // Ground-bearing slab: computed and shown, excluded from columns.
          totals.groundSlabExcluded += totalDead;
          totals.groundSlabExcludedImp += totalImp;
          panel.groundBearing = true;
        } else if (isRoof) {
          // Roof slab: self-weight to the slab dead line, build-up to the
          // roof-dead line, roof imposed to the roof-imposed line (never
          // reduced — it is not a floor load).
          floorPanelDead += selfDead;
          roofDead += buildUpDead;
          roofImp += totalImpRoof;
          distributePanel(panel, selfDead, 0, 0, totalImpRoof).forEach(function (d) {
            panelContrib[d.beamId] = panelContrib[d.beamId] || { dead: 0, imp: 0, impRed: 0, impNonRed: 0, impRoof: 0, roofDead: 0, kinds: [] };
            panelContrib[d.beamId].dead += d.dead;
            panelContrib[d.beamId].impRoof += d.impRoof;
            if (panelContrib[d.beamId].kinds.indexOf(d.kind) === -1) panelContrib[d.beamId].kinds.push(d.kind);
          });
          distributePanel(panel, buildUpDead, 0, 0, 0).forEach(function (d) {
            panelContrib[d.beamId] = panelContrib[d.beamId] || { dead: 0, imp: 0, impRed: 0, impNonRed: 0, impRoof: 0, roofDead: 0, kinds: [] };
            panelContrib[d.beamId].roofDead += d.dead;
            if (panelContrib[d.beamId].kinds.indexOf('roof — ' + d.kind) === -1) panelContrib[d.beamId].kinds.push('roof — ' + d.kind);
          });
        } else {
          floorPanelDead += totalDead;
          floorPanelImp += totalImp;
          var panelImpRed = imp.def.reducible ? totalImp : 0;
          var panelImpNonRed = imp.def.reducible ? 0 : totalImp;
          floorPanelImpNonRed += panelImpNonRed;
          distributePanel(panel, totalDead, panelImpRed, panelImpNonRed, 0).forEach(function (d) {
            panelContrib[d.beamId] = panelContrib[d.beamId] || { dead: 0, imp: 0, impRed: 0, impNonRed: 0, impRoof: 0, roofDead: 0, kinds: [] };
            panelContrib[d.beamId].dead += d.dead;
            panelContrib[d.beamId].imp += d.impRed + d.impNonRed;
            panelContrib[d.beamId].impRed += d.impRed;
            panelContrib[d.beamId].impNonRed += d.impNonRed;
            panelContrib[d.beamId].impRoof += d.impRoof;
            if (panelContrib[d.beamId].kinds.indexOf(d.kind) === -1) panelContrib[d.beamId].kinds.push(d.kind);
          });
        }
        floorRec.panels.push(panel);
      });

      // --- roof load on unresolved top-floor area (estimate only) ---
      // The roof build-up + roof imposed on the top floor's panels are
      // now carried in the panel loop above (a slab carries the loads of
      // the floor above it, and the roof is the floor above the top
      // storey). This block only estimates the roof load on unresolved
      // top-floor area and flags a missing build-up.
      // EXCEPTION — single storey (n === 1): the ground floor's slab
      // carries its own floor's loads (no floor above), so the roof
      // build-up + roof imposed are still added on top here, as before.
      if (fi2 === n - 1) {
        if (settings.roof.deadBuildUp != null) {
          if (n === 1) {
            det.panels.forEach(function (panel) {
              var td = settings.roof.deadBuildUp * panel.area;
              var ti = roofQk * panel.area;
              roofDead += td; roofImp += ti;
              distributePanel(panel, td, 0, 0, ti).forEach(function (d) {
                panelContrib[d.beamId] = panelContrib[d.beamId] || { dead: 0, imp: 0, impRed: 0, impNonRed: 0, impRoof: 0, roofDead: 0, kinds: [] };
                panelContrib[d.beamId].roofDead += d.dead;
                panelContrib[d.beamId].impRoof += d.impRoof;
                if (panelContrib[d.beamId].kinds.indexOf('roof — ' + d.kind) === -1) panelContrib[d.beamId].kinds.push('roof — ' + d.kind);
              });
            });
          }
          // Roof load on unresolved top-floor area: estimated, not in the takedown.
          var unresArea = 0;
          det.unresolvedRooms.forEach(function (r) { unresArea += r.area; });
          if (unresArea > 0) {
            unresolved.roof.push({
              floorIndex: fi2, area: r2(unresArea),
              estimatedLoad: trace(r3(unresArea * (settings.roof.deadBuildUp + roofQk)), 'kN', 'estimate',
                'unresolved roof area × (roof dead + roof imposed) — ESTIMATE, not in the takedown',
                'BS 6399-1 Table 1', [inp('area', r2(unresArea), 'm²', 'computed'), inp('roof dead', settings.roof.deadBuildUp, 'kN/m²', 'input'), inp('roof imposed', roofQk, 'kN/m²', 'standard')]),
              reason: 'Roof load on unresolved top-floor area — estimated only, not in the column totals.'
            });
          }
        } else {
          floorRec.roofMissing = true;
        }
      }

      // Merge an extra dead/imposed load into one panel's distribution
      // (wall-on-slab lengths, stair ends landing on the slab). The
      // panel's traced totals are updated so the report stays exact.
      // On a ground-bearing floor the extra stays out of the frame.
      // extraImp is reducible (categories A–D) unless impReducible is
      // false — stair landings are A/C3, so reducible; wall-on-slab
      // extras are dead only.
      function addPanelExtra(panelId, extraDead, extraImp, label, impReducible) {
        var panel = null;
        det.panels.forEach(function (p) { if (p.id === panelId) panel = p; });
        if (!panel) return false;
        if (panel.groundBearing) {
          totals.groundSlabExcluded += extraDead;
          totals.groundSlabExcludedImp += extraImp;
        } else {
          var eRed = impReducible === false ? 0 : extraImp;
          var eNonRed = impReducible === false ? extraImp : 0;
          distributePanel(panel, extraDead, eRed, eNonRed, 0).forEach(function (d) {
            panelContrib[d.beamId] = panelContrib[d.beamId] || { dead: 0, imp: 0, impRed: 0, impNonRed: 0, impRoof: 0, roofDead: 0, kinds: [] };
            panelContrib[d.beamId].dead += d.dead;
            panelContrib[d.beamId].imp += d.impRed + d.impNonRed;
            panelContrib[d.beamId].impRed += d.impRed;
            panelContrib[d.beamId].impNonRed += d.impNonRed;
            if (panelContrib[d.beamId].kinds.indexOf(label) === -1) panelContrib[d.beamId].kinds.push(label);
          });
          floorPanelDead += extraDead;
          floorPanelImp += extraImp;
          floorPanelImpNonRed += eNonRed;
        }
        panel.loadService.value = r3(panel.loadService.value + extraDead + extraImp);
        panel.loadUltimate.value = r3(panel.loadUltimate.value + 1.4 * extraDead + 1.6 * extraImp);
        panel.loadService.formula += ' + ' + label + ' ' + r3(extraDead + extraImp) + ' kN';
        return true;
      }

      // --- wall loads ---
      // Walls are assigned against the ground-bearing panels, never the
      // ceiling copies: a ground-floor wall stands on the ground (z=0),
      // not on the z=3 ceiling, and a ceiling copy shares its source
      // panel's corners, so an unfiltered lookup would steal the load
      // onto the ceiling beams.
      var wallAssign = { perBeam: {}, perPanelSlab: {}, unresolvedSlabWall: [] };
      if (wallPerM2 != null) {
        wallAssign = assignWalls(floor, beams, det.panels.filter(function (p) { return !p.ceiling; }), wallPerM2, height, beamDepthM);
      } else {
        (floor.walls || []).forEach(function (w, wi) {
          unresolved.walls.push({ floorIndex: fi2, floorName: floorRec.name, wallIndex: wi, reason: 'Wall weight has no default — enter it with its source before wall loads can be computed.' });
        });
      }
      wallAssign.unresolvedSlabWall.forEach(function (u) {
        floorRec.unresolvedWalls.push(u);
        unresolved.walls.push({ floorIndex: fi2, floorName: floorRec.name, wallIndex: u.wallIndex, load: u.load, reason: u.reason });
        totals.unresolvedWall += u.load.value;
      });
      Object.keys(wallAssign.perPanelSlab).forEach(function (pid) {
        addPanelExtra(pid, wallAssign.perPanelSlab[pid], 0, 'wall on slab');
      });
      var floorWallDead = 0;
      Object.keys(wallAssign.perBeam).forEach(function (bid) { floorWallDead += wallAssign.perBeam[bid].dead; });

      // --- point loads on this floor's beams: stairs + transfers ---
      // { beamId: { dead, imp, impRoof, sources: [] } } plus per-point
      // records for the beam's own takedown line.
      var pointOnBeam = {};
      function addPointLoad(floorIdx, x, y, dead, imp, impRoof, source, opts) {
        opts = opts || {};
        var kind = opts.kind || 'stair';
        // Imposed split: stair imposed is reducible (A/C3); a transfer
        // load carries the split of the column above (opts.impRed /
        // opts.impNonRed); anything else defaults to reducible.
        var impRed = isNum(opts.impRed) ? opts.impRed : imp;
        var impNonRed = isNum(opts.impNonRed) ? opts.impNonRed : 0;
        var qualFloors = Array.isArray(opts.qualFloors) ? opts.qualFloors.slice() : [];
        if (opts.groundBearing) {
          // Bears on the ground — recorded, not loaded onto any beam.
          floorRec.groundBearingStair = floorRec.groundBearingStair || [];
          floorRec.groundBearingStair.push({ source: source, dead: trace(r3(dead), 'kN', 'computed', 'half the flight load (lower end bears on the ground)', 'BS 8110 §5.5 stair loads', [inp('flight dead', r3(dead * 2), 'kN', 'computed')]) });
          return 'ground';
        }
        // Transfer (new column above): the placement engine's own rule —
        // a beam must pass within 0.15 m of the column (BEAM_SUPPORT_TOL),
        // or the column needs a transfer beam / a column below.
        // Stair end: a beam within 0.6 m takes the point load; otherwise
        // the landing is a slab, so the load goes through the panel
        // containing the landing point.
        var tol = kind === 'transfer' ? 0.15 : 0.6;
        var nb = nearestBeam(beams, x, y, tol);
        if (!nb) {
          if (kind === 'transfer') {
            floorRec.unresolvedTransfers.push({ source: source, x: r2(x), y: r2(y),
              dead: trace(r3(dead), 'kN', 'computed', 'new-column dead load with no beam below — transfer needed', 'Spec §4.3', [inp('source', source, '', 'input')]),
              imp: trace(r3(imp), 'kN', 'computed', 'new-column imposed load with no beam below — transfer needed', 'BS 6399-1 Table 2', []),
              impReducible: trace(r3(impRed), 'kN', 'computed', 'of which imposed load that qualifies for the Table 2 reduction (categories A–D)', 'BS 6399-1 cl. 6.1', []),
              impNonReducible: trace(r3(impNonRed), 'kN', 'computed', 'of which imposed load that does NOT qualify for the Table 2 reduction (parking F, storage, plant, specifically determined)', 'BS 6399-1 cl. 6.1', []),
              impRoof: trace(r3(impRoof || 0), 'kN', 'computed', 'new-column roof imposed load with no beam below', 'BS 6399-1 Table 1', []),
              reason: 'No beam within 0.15 m below the column — it needs a transfer beam or a column below. The load is listed, not assigned to a guessed beam.' });
            unresolved.transfers.push({ floorIndex: floorIdx, floorName: floorRec.name, source: source,
              dead: trace(r3(dead), 'kN', 'computed', 'new-column dead load with no beam below — transfer needed', 'Spec §4.3', [inp('source', source, '', 'input')]),
              imp: trace(r3(imp), 'kN', 'computed', 'new-column imposed load with no beam below — transfer needed', 'BS 6399-1 Table 2', []),
              impReducible: trace(r3(impRed), 'kN', 'computed', 'of which imposed load that qualifies for the Table 2 reduction (categories A–D)', 'BS 6399-1 cl. 6.1', []),
              impNonReducible: trace(r3(impNonRed), 'kN', 'computed', 'of which imposed load that does NOT qualify for the Table 2 reduction (parking F, storage, plant, specifically determined)', 'BS 6399-1 cl. 6.1', []),
              impRoof: trace(r3(impRoof || 0), 'kN', 'computed', 'new-column roof imposed load with no beam below', 'BS 6399-1 Table 1', []),
              reason: 'No beam within 0.15 m below the column — transfer needed.' });
          } else {
            var panelHit = null;
            det.panels.forEach(function (p) { if (pointInPolygon(x, y, p.corners)) panelHit = p; });
            if (panelHit && addPanelExtra(panelHit.id, dead, imp, 'stair landing on slab')) {
              floorRec.stairViaSlab = floorRec.stairViaSlab || [];
              floorRec.stairViaSlab.push({
                source: source, panel: panelHit.id,
                dead: trace(r3(dead), 'kN', 'computed', 'stair end lands on the slab — distributed through panel ' + panelHit.id, 'Spec §5.5', []),
                imp: trace(r3(imp), 'kN', 'computed', 'stair end imposed load through panel ' + panelHit.id, 'BS 6399-1 Table 1', [])
              });
              return 'via-panel';
            }
            floorRec.unresolvedStairs.push({ source: source, x: r2(x), y: r2(y),
              dead: trace(r3(dead), 'kN', 'computed', 'stair-end dead load with no beam within 0.6 m and no panel under the landing', 'Spec §5.5', [inp('source', source, '', 'input')]),
              imp: trace(r3(imp), 'kN', 'computed', 'stair-end imposed load with no beam within 0.6 m and no panel under the landing', 'BS 6399-1 Table 1', []),
              reason: 'No beam within 0.6 m of the stair end and no panel under the landing — the load is listed, not assigned to a guessed beam.' });
            unresolved.stairs.push({ floorIndex: floorIdx, floorName: floorRec.name, source: source,
              dead: trace(r3(dead), 'kN', 'computed', 'stair-end dead load with no beam within 0.6 m and no panel under the landing', 'Spec §5.5', [inp('source', source, '', 'input')]),
              imp: trace(r3(imp), 'kN', 'computed', 'stair-end imposed load with no beam within 0.6 m and no panel under the landing', 'BS 6399-1 Table 1', []),
              reason: 'No beam within 0.6 m of the stair end and no panel under the landing.' });
            totals.unresolvedStair += dead + imp;
          }
          return 'unresolved';
        }
        var rec = pointOnBeam[nb.beam.id] = pointOnBeam[nb.beam.id] || { points: [] };
        rec.points.push({ x: r2(x), y: r2(y), a: r3(nb.a), dead: dead, imp: imp, impRed: impRed, impNonRed: impNonRed, impRoof: impRoof || 0, qualFloors: qualFloors, source: source, kind: kind });
        return 'assigned';
      }
      stairByFloor[fi2].points.forEach(function (pt) {
        if (pt.floorIdx !== fi2) return;
        addPointLoad(fi2, pt.x, pt.y, pt.dead, pt.imp, 0, pt.source, { groundBearing: pt.groundBearing });
      });
      // Stair upper ends from the floor BELOW land on this floor.
      if (fi2 > 0) {
        stairByFloor[fi2 - 1].points.forEach(function (pt) {
          if (pt.floorIdx !== fi2) return;
          addPointLoad(fi2, pt.x, pt.y, pt.dead, pt.imp, 0, pt.source);
        });
      }
      // Transfer point loads from new columns on the floor above.
      transferIn[fi2].forEach(function (tr) {
        addPointLoad(fi2, tr.x, tr.y, tr.dead, tr.imp, tr.impRoof, tr.source, { kind: 'transfer', impRed: tr.impRed, impNonRed: tr.impNonRed, qualFloors: tr.qualFloors });
      });

      // --- beam lines, pattern loading, end reactions ---
      var lines = beamLines(beams);
      // Per-beam-end reactions: key beamId + ':L' / ':R' -> { dead, imp, impRoof }
      var endReactions = {};
      var beamRows = [];
      var unresolvedBeamEnds = [];
      lines.forEach(function (chain, li) {
        var horiz = isHorizontal(chain[0]);
        // Order spans along the line.
        chain.sort(function (a, b) {
          return horiz ? (Math.min(a.x1, a.x2) - Math.min(b.x1, b.x2)) : (Math.min(a.y1, a.y2) - Math.min(b.y1, b.y2));
        });
        // Per-span end reactions from distributed loads (UDL -> half each
        // end) and point loads (P(L-a)/L and Pa/L).
        var spanEnds = chain.map(function (b) {
          var L = beamLength(b);
          var pc = panelContrib[b.id] || { dead: 0, imp: 0, impRed: 0, impNonRed: 0, impRoof: 0, roofDead: 0 };
          var wc = wallAssign.perBeam[b.id] || { dead: 0 };
          var self = beamSelfPerM * L;
          // Dead on the beam, split for the column takedown: slab/stair/
          // roof dead (beamDead), wall dead (wall — the takedown table
          // shows wall loads as their own line), and beam self-weight
          // (folded into beamDead here; the beam row shows it separately).
          var deadTotal = pc.dead + (pc.roofDead || 0) + wc.dead + self;
          var impTotal = pc.imp;
          var impRedTotal = pc.impRed || 0;
          var impNonRedTotal = pc.impNonRed || 0;
          var impRoofTotal = pc.impRoof;
          var wallTotal = wc.dead;
          var deadL = deadTotal / 2, deadR = deadTotal / 2;
          var wallL = wallTotal / 2, wallR = wallTotal / 2;
          var impL = impTotal / 2, impR = impTotal / 2;
          var impRedL = impRedTotal / 2, impRedR = impRedTotal / 2;
          var impNonRedL = impNonRedTotal / 2, impNonRedR = impNonRedTotal / 2;
          var impRoofL = impRoofTotal / 2, impRoofR = impRoofTotal / 2;
          var pts = (pointOnBeam[b.id] && pointOnBeam[b.id].points) || [];
          // Reducible imposed delivered by THIS floor's own panels and
          // stairs (not by a transfer load from above — that load's
          // floors are carried on the point itself, below). Only the
          // floor's own delivery counts the floor as a qualifying floor.
          var ownImpRedL = impRedTotal / 2, ownImpRedR = impRedTotal / 2;
          pts.forEach(function (pt) {
            var a = clamp(pt.a, 0, L);
            deadL += pt.dead * (L - a) / L; deadR += pt.dead * a / L;
            impL += pt.imp * (L - a) / L; impR += pt.imp * a / L;
            impRedL += (pt.impRed || 0) * (L - a) / L; impRedR += (pt.impRed || 0) * a / L;
            impNonRedL += (pt.impNonRed || 0) * (L - a) / L; impNonRedR += (pt.impNonRed || 0) * a / L;
            impRoofL += (pt.impRoof || 0) * (L - a) / L; impRoofR += (pt.impRoof || 0) * a / L;
            if (pt.kind !== 'transfer') {
              ownImpRedL += (pt.impRed || 0) * (L - a) / L;
              ownImpRedR += (pt.impRed || 0) * a / L;
            }
          });
          // Floors that qualify for the Table 2 reduction and feed this
          // beam end: this floor (if it delivers reducible imposed here
          // from its own panels/stairs) plus the floors a transfer point
          // load on this beam came from.
          var qf = {};
          if (ownImpRedL > 0.005 || ownImpRedR > 0.005) qf[fi2] = true;
          pts.forEach(function (pt) {
            if (pt.kind === 'transfer' && (pt.impRed || 0) > 0.005) {
              (pt.qualFloors || []).forEach(function (f) { qf[f] = true; });
            }
          });
          var qualFloors = Object.keys(qf).map(function (k) { return Number(k); }).sort(function (a, b) { return a - b; });
          return {
            beam: b, L: L, deadL: deadL, deadR: deadR, wallL: wallL, wallR: wallR,
            impL: impL, impR: impR,
            impRedL: impRedL, impRedR: impRedR,
            impNonRedL: impNonRedL, impNonRedR: impNonRedR,
            impRoofL: impRoofL, impRoofR: impRoofR,
            deadTotal: deadTotal, impTotal: impTotal, impRoofTotal: impRoofTotal,
            impRedTotal: impRedTotal, impNonRedTotal: impNonRedTotal,
            self: self, wall: wc.dead, panelDead: pc.dead, panelImp: pc.imp,
            panelImpRed: impRedTotal, panelImpNonRed: impNonRedTotal,
            panelImpRoof: pc.impRoof, roofDead: pc.roofDead || 0,
            points: pts, kinds: (panelContrib[b.id] && panelContrib[b.id].kinds) || [],
            qualFloors: qualFloors
          };
        });
        // Nodes: one per span end. Node reactions per pattern case.
        var nodeCount = chain.length + 1;
        var nodeCases = [];
        for (var ni = 0; ni < nodeCount; ni++) {
          var dead = 0, impAll = 0, impOdd = 0, impEven = 0, impRoof = 0;
          if (ni > 0) {
            var left = spanEnds[ni - 1];
            dead += left.deadR; impAll += left.impR; impRoof += left.impRoofR;
            if ((ni - 1) % 2 === 0) impOdd += left.impR; else impEven += left.impR;
          }
          if (ni < chain.length) {
            var right = spanEnds[ni];
            dead += right.deadL; impAll += right.impL; impRoof += right.impRoofL;
            if (ni % 2 === 0) impOdd += right.impL; else impEven += right.impL;
          }
          nodeCases.push({
            dead: dead, impAll: impAll, impOdd: impOdd, impEven: impEven, impRoof: impRoof,
            all: dead + impAll + impRoof,
            odd: dead + impOdd + impRoof,
            even: dead + impEven + impRoof
          });
        }
        // Worst per node is the all-loaded case for tributary reactions;
        // the alternate cases are computed and recorded, not assumed.
        spanEnds.forEach(function (se, si) {
          var leftNode = nodeCases[si], rightNode = nodeCases[si + 1];
          var govL = leftNode.all >= leftNode.odd && leftNode.all >= leftNode.even ? 'all spans loaded' : (leftNode.odd >= leftNode.even ? 'alternate spans (odd) loaded' : 'alternate spans (even) loaded');
          var govR = rightNode.all >= rightNode.odd && rightNode.all >= rightNode.even ? 'all spans loaded' : (rightNode.odd >= rightNode.even ? 'alternate spans (odd) loaded' : 'alternate spans (even) loaded');
          endReactions[se.beam.id + ':L'] = { dead: se.deadL, wall: se.wallL, imp: se.impL, impRed: se.impRedL, impNonRed: se.impNonRedL, impRoof: se.impRoofL, qualFloors: se.qualFloors, node: leftNode };
          endReactions[se.beam.id + ':R'] = { dead: se.deadR, wall: se.wallR, imp: se.impR, impRed: se.impRedR, impNonRed: se.impNonRedR, impRoof: se.impRoofR, qualFloors: se.qualFloors, node: rightNode };
          var b = se.beam;
          beamRows.push({
            id: b.id, line: 'line-' + (li + 1), spanIndex: si,
            x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2,
            length: trace(r3(se.L), 'm', 'input', 'beam span from the placed layout', 'Layout — engine beam graph', [inp('end A', b.x1 + ',' + b.y1, 'm', 'input'), inp('end B', b.x2 + ',' + b.y2, 'm', 'input')]),
            slabDead: trace(r3(se.panelDead), 'kN', 'computed', 'slab dead on this beam (tributary distribution)', 'Spec §3.4.1 — one-way split / two-way 45° yield-line', [inp('panel kinds', se.kinds.join('; ') || 'none', '', 'computed')]),
            slabImp: trace(r3(se.panelImp), 'kN', 'computed', 'slab imposed on this beam (tributary distribution)', 'BS 6399-1 Table 1', [inp('panel kinds', se.kinds.join('; ') || 'none', '', 'computed')]),
            slabImpReducible: trace(r3(se.panelImpRed), 'kN', 'computed', 'of which imposed load that qualifies for the Table 2 reduction on columns (categories A–D)', 'BS 6399-1 cl. 6.1', [inp('panel kinds', se.kinds.join('; ') || 'none', '', 'computed')]),
            slabImpNonReducible: trace(r3(se.panelImpNonRed), 'kN', 'computed', 'of which imposed load that does NOT qualify for the Table 2 reduction (parking F, storage, plant, specifically determined)', 'BS 6399-1 cl. 6.1', [inp('panel kinds', se.kinds.join('; ') || 'none', '', 'computed')]),
            roofImp: trace(r3(se.panelImpRoof), 'kN', 'computed', 'roof imposed on this beam (tributary distribution) — never reduced, it is not a floor load', 'BS 6399-1 Table 1', [inp('panel kinds', se.kinds.join('; ') || 'none', '', 'computed')]),
            roofDead: trace(r3(se.roofDead), 'kN', 'computed', 'roof dead on this beam (entered build-up, same tributary distribution)', 'Spec §3.1 — roof build-up', [inp('roof dead', settings.roof.deadBuildUp == null ? 0 : settings.roof.deadBuildUp, 'kN/m²', 'input')]),
            wallDead: trace(r3(se.wall), 'kN', 'computed', 'wall load on this beam line = weight × (storey height − beam depth) × length on the line', 'Analysis fact-check — 3.0 × (3.0 − 0.45) = 7.65 kN/m', [inp('wall weight', wallPerM2 == null ? 0 : wallPerM2, 'kN/m²', 'standard'), inp('height less beam', r3(height - beamDepthM), 'm', 'computed')]),
            selfWeight: trace(r3(se.self), 'kN', 'computed', 'beam self-weight = b × h × 24 × L', 'Spec §3.1', [inp('beam size', beamSize[0] + '×' + beamSize[1], 'mm', 'input'), inp('unit weight', settings.unitWeight, 'kN/m³', 'standard'), inp('length', r3(se.L), 'm', 'input')]),
            stairPointLoads: se.points.map(function (pt) {
              return { source: pt.source, kind: pt.kind || 'stair', at: r3(pt.a),
                dead: trace(r3(pt.dead), 'kN', 'computed', 'half the flight load at this end', 'BS 8110 §5.5', []),
                imp: trace(r3(pt.imp), 'kN', 'computed', 'half the flight imposed load at this end', 'BS 6399-1 Table 1', []),
                impRoof: trace(r3(pt.impRoof || 0), 'kN', 'computed', 'roof imposed carried by this point load (transfer points only)', 'BS 6399-1 Table 1', []),
                impRed: trace(r3(pt.impRed || 0), 'kN', 'computed', 'of which imposed load that qualifies for the Table 2 reduction (transfer points only)', 'BS 6399-1 cl. 6.1', []),
                impNonRed: trace(r3(pt.impNonRed || 0), 'kN', 'computed', 'of which imposed load that does NOT qualify for the Table 2 reduction (transfer points only)', 'BS 6399-1 cl. 6.1', []) };
            }),
            reactionLeft: {
              service: trace(r3(se.deadL + se.impL + se.impRoofL), 'kN', 'computed', 'simply-supported end reaction = half the distributed load + point-load share; pattern case: ' + govL, 'Spec §3.4.4 — pattern loading (all / alternate spans)', [inp('dead', r3(se.deadL), 'kN', 'computed'), inp('imposed', r3(se.impL), 'kN', 'computed'), inp('roof imposed', r3(se.impRoofL), 'kN', 'computed')]),
              ultimate: trace(r3(1.4 * se.deadL + 1.6 * (se.impL + se.impRoofL)), 'kN', 'computed', '1.4Gk + 1.6Qk at the left end', 'BS 8110 Table 2.1', [inp('dead', r3(se.deadL), 'kN', 'computed'), inp('imposed', r3(se.impL + se.impRoofL), 'kN', 'computed')])
            },
            reactionRight: {
              service: trace(r3(se.deadR + se.impR + se.impRoofR), 'kN', 'computed', 'simply-supported end reaction = half the distributed load + point-load share; pattern case: ' + govR, 'Spec §3.4.4 — pattern loading (all / alternate spans)', [inp('dead', r3(se.deadR), 'kN', 'computed'), inp('imposed', r3(se.impR), 'kN', 'computed'), inp('roof imposed', r3(se.impRoofR), 'kN', 'computed')]),
              ultimate: trace(r3(1.4 * se.deadR + 1.6 * (se.impR + se.impRoofR)), 'kN', 'computed', '1.4Gk + 1.6Qk at the right end', 'BS 8110 Table 2.1', [inp('dead', r3(se.deadR), 'kN', 'computed'), inp('imposed', r3(se.impR + se.impRoofR), 'kN', 'computed')])
            },
            patternCases: {
              left: {
                all: trace(r3(leftNode.all), 'kN', 'computed', 'node reaction, all spans loaded (dead + imposed on both adjacent spans)', 'Spec §3.4.4 — pattern loading', [inp('dead', r3(leftNode.dead), 'kN', 'computed'), inp('imposed', r3(leftNode.impAll), 'kN', 'computed')]),
                odd: trace(r3(leftNode.odd), 'kN', 'computed', 'node reaction, alternate spans (odd) loaded', 'Spec §3.4.4 — pattern loading', [inp('dead', r3(leftNode.dead), 'kN', 'computed'), inp('imposed', r3(leftNode.impOdd), 'kN', 'computed')]),
                even: trace(r3(leftNode.even), 'kN', 'computed', 'node reaction, alternate spans (even) loaded', 'Spec §3.4.4 — pattern loading', [inp('dead', r3(leftNode.dead), 'kN', 'computed'), inp('imposed', r3(leftNode.impEven), 'kN', 'computed')]),
                governing: govL
              },
              right: {
                all: trace(r3(rightNode.all), 'kN', 'computed', 'node reaction, all spans loaded (dead + imposed on both adjacent spans)', 'Spec §3.4.4 — pattern loading', [inp('dead', r3(rightNode.dead), 'kN', 'computed'), inp('imposed', r3(rightNode.impAll), 'kN', 'computed')]),
                odd: trace(r3(rightNode.odd), 'kN', 'computed', 'node reaction, alternate spans (odd) loaded', 'Spec §3.4.4 — pattern loading', [inp('dead', r3(rightNode.dead), 'kN', 'computed'), inp('imposed', r3(rightNode.impOdd), 'kN', 'computed')]),
                even: trace(r3(rightNode.even), 'kN', 'computed', 'node reaction, alternate spans (even) loaded', 'Spec §3.4.4 — pattern loading', [inp('dead', r3(rightNode.dead), 'kN', 'computed'), inp('imposed', r3(rightNode.impEven), 'kN', 'computed')]),
                governing: govR
              }
            }
          });
        });
      });
      floorRec.beams = beamRows;

      // Beam-end reactions at each column (worst pattern = all loaded),
      // split so the takedown table can show wall loads as their own line:
      // beamDead = slab + stair + roof dead (wall excluded), wall, imp,
      // impRoof.
      var colReactions = {}; // colId -> { beamDead, wall, imp, impRoof }
      var colSlabArea = {};
      beams.forEach(function (b) {
        ['L', 'R'].forEach(function (end) {
          var er = endReactions[b.id + ':' + end];
          if (!er) return;
          var px = end === 'L' ? b.x1 : b.x2;
          var py = end === 'L' ? b.y1 : b.y2;
          var col = matchColumn(columns, px, py, 0.06);
          if (!col) {
            unresolvedBeamEnds.push({ beam: b.id, end: end, x: r2(px), y: r2(py), reason: 'Beam end has no column within 0.06 m — its reaction is not in any column total.' });
            return;
          }
          colReactions[col.id] = colReactions[col.id] || { beamDead: 0, wall: 0, imp: 0, impRed: 0, impNonRed: 0, impRoof: 0, qualFloors: [] };
          colReactions[col.id].beamDead += er.dead - (er.wall || 0);
          colReactions[col.id].wall += er.wall || 0;
          colReactions[col.id].imp += er.imp;
          colReactions[col.id].impRed += er.impRed || 0;
          colReactions[col.id].impNonRed += er.impNonRed || 0;
          colReactions[col.id].impRoof += er.impRoof;
          (er.qualFloors || []).forEach(function (f) {
            if (colReactions[col.id].qualFloors.indexOf(f) === -1) colReactions[col.id].qualFloors.push(f);
          });
          colReactions[col.id].qualFloors.sort(function (a, b) { return a - b; });
        });
      });
      // Slab area carried per column: each panel's area shared to its
      // columns in proportion to the panel load each column receives.
      // (Computed from the beam-end reactions: a column's share of a
      // panel = its share of that panel's beam reactions.)
      det.panels.forEach(function (panel) {
        if (fi2 === 0 && !settings.groundSlabCarried) return;
        var dists = distributePanel(panel, 1, 0, 0); // unit shares
        dists.forEach(function (d) {
          var b = null;
          beams.forEach(function (bb) { if (bb.id === d.beamId) b = bb; });
          if (!b) return;
          ['L', 'R'].forEach(function (end) {
            var px = end === 'L' ? b.x1 : b.x2;
            var py = end === 'L' ? b.y1 : b.y2;
            var col = matchColumn(columns, px, py, 0.06);
            if (!col) return;
            colSlabArea[col.id] = (colSlabArea[col.id] || 0) + panel.area * d.dead / 2;
          });
        });
      });
      unresolvedBeamEnds.forEach(function (u) {
        warnings.push('Beam ' + u.beam + ' end ' + u.end + ' (' + floorRec.name + '): ' + u.reason);
      });
      floorRec.unresolvedBeamEnds = unresolvedBeamEnds;

      // --- column rows for this floor (top-down accumulation) ---
      var colSelf = colAreaM2 * height * settings.unitWeight; // kN per storey
      var nextStacks = {};
      var nextOrder = [];
      columns.forEach(function (c) {
        var k = stackKey(c.x, c.y);
        var above = stacks[k];
        var br = colReactions[c.id] || { beamDead: 0, wall: 0, imp: 0, impRed: 0, impNonRed: 0, impRoof: 0, qualFloors: [] };
        // Engine convention: 'new' = no column below on the floor under
        // this one (a stack base); 'continuing' = a column below carries
        // the load down. Whether a column exists ABOVE is a separate fact
        // (the stack from above); it does not change the status.
        var below = fi2 > 0 ? matchColumn((layouts[fi2 - 1] || {}).columns || [], c.x, c.y, COL_MATCH_TOL) : null;
        var isNew = !below;
        // Accumulated buckets at this floor (all floors above + this one).
        // The row decomposes exactly: service = beam reactions + wall +
        // self-weight; ultimate = 1.4Gk + 1.6Qk on the same buckets.
        var accBeamDead = (above ? above.beamDead : 0) + br.beamDead;
        var accWall = (above ? above.wall : 0) + br.wall;
        var accSelf = (above ? above.self : 0) + colSelf;
        // Imposed split, carried separately all the way down: only the
        // QUALIFYING part (categories A–D, BS 6399-1 cl. 6.1) is ever
        // reduced. The non-qualifying part (parking F, storage, plant,
        // specifically determined) stays at full value in every total.
        var accImpRed = (above ? above.impRed : 0) + (br.impRed || 0);
        var accImpNonRed = (above ? above.impNonRed : 0) + (br.impNonRed || 0);
        var accImp = accImpRed + accImpNonRed;
        var accImpRoof = (above ? above.impRoof : 0) + br.impRoof;
        var accDead = accBeamDead + accWall + accSelf;
        // Floors carried for Table 2 = the floors that delivered a
        // QUALIFYING imposed load to this column (the set union of the
        // floors above and this floor's qualifying delivery — a floor
        // carrying only parking/storage never counts). The ground slab
        // is ground-bearing, so it never delivers imposed load and never
        // counts. Row fi = the size of that set.
        var qualSet = {};
        (above && above.qualFloors ? above.qualFloors : []).forEach(function (f) { qualSet[f] = true; });
        (br.qualFloors || []).forEach(function (f) { qualSet[f] = true; });
        var qualFloors = Object.keys(qualSet).map(function (k) { return Number(k); }).sort(function (a, b) { return a - b; });
        var floorsCarried = qualFloors.length;
        var red = reductionFor(floorsCarried);
        var qkRed = accImpRed * (1 - red);
        var serviceTotal = accDead + accImpRed + accImpNonRed + accImpRoof;
        var ultTotal = 1.4 * accDead + 1.6 * (accImpRed + accImpNonRed + accImpRoof);
        var ultReduced = 1.4 * accDead + 1.6 * (qkRed + accImpNonRed + accImpRoof);
        var row = {
          id: c.id, x: r2(c.x), y: r2(c.y), floorIndex: fi2, floorName: floorRec.name,
          status: isNew ? 'new' : 'continuing',
          slabArea: trace(r2(colSlabArea[c.id] || 0), 'm²', 'computed',
            'slab area carried = panel areas shared by tributary beam reactions at this column',
            'Spec §3.4.1 — tributary area', [inp('panels on this floor', det.panels.length, '', 'computed')]),
          beamReactionService: trace(r3(accBeamDead + accImp + accImpRoof), 'kN', 'computed',
            'accumulated beam reactions at this column (slab + stair + roof, wall excluded — walls have their own line)',
            'Spec §3.4.2', [inp('dead', r3(accBeamDead), 'kN', 'computed'), inp('imposed', r3(accImp), 'kN', 'computed'), inp('roof imposed', r3(accImpRoof), 'kN', 'computed')]),
          beamReactionUltimate: trace(r3(1.4 * accBeamDead + 1.6 * (accImp + accImpRoof)), 'kN', 'computed',
            '1.4Gk + 1.6Qk of the accumulated beam reactions at this column (wall excluded)',
            'BS 8110 Table 2.1', [inp('dead', r3(accBeamDead), 'kN', 'computed'), inp('imposed', r3(accImp + accImpRoof), 'kN', 'computed')]),
          beamReactionImpReducible: trace(r3(accImpRed), 'kN', 'computed',
            'of the accumulated beam-reaction imposed load, the part that qualifies for the Table 2 reduction (categories A–D)',
            'BS 6399-1 cl. 6.1', [inp('imposed', r3(accImp), 'kN', 'computed')]),
          beamReactionImpNonReducible: trace(r3(accImpNonRed), 'kN', 'computed',
            'of the accumulated beam-reaction imposed load, the part that does NOT qualify for the Table 2 reduction (parking F, storage, plant, specifically determined)',
            'BS 6399-1 cl. 6.1', [inp('imposed', r3(accImp), 'kN', 'computed')]),
          wallLoad: trace(r3(accWall), 'kN', 'computed',
            'accumulated wall load reaching this column through the beam reactions',
            'Spec §3.4.2', [inp('wall weight', wallPerM2 == null ? 0 : wallPerM2, 'kN/m²', 'standard')]),
          selfWeight: trace(r3(accSelf), 'kN', 'computed',
            'accumulated column self-weight (this storey + all storeys above) = area × height × 24 per storey',
            'Spec §3.1', [inp('column size', colSize[0] + '×' + colSize[1], 'mm', 'input'), inp('unit weight', settings.unitWeight, 'kN/m³', 'standard')]),
          gk: trace(r3(accDead), 'kN', 'computed', 'accumulated dead load at this floor (all floors above + this floor)', 'Spec §3.4.3', []),
          qk: trace(r3(accImpRed), 'kN', 'computed', 'accumulated imposed load that QUALIFIES for the Table 2 reduction (categories A–D) at this floor (unreduced)', 'BS 6399-1 cl. 6.1 + Table 2', [inp('qualifying floors carried', floorsCarried, '', 'computed')]),
          qkNonReducible: trace(r3(accImpNonRed), 'kN', 'computed', 'accumulated imposed load that does NOT qualify for the Table 2 reduction (parking F, storage, plant, specifically determined) — carried at full value, never reduced', 'BS 6399-1 cl. 6.1', []),
          qkRoof: trace(r3(accImpRoof), 'kN', 'computed', 'accumulated roof imposed load (never reduced — not a floor)', 'BS 6399-1 Table 2 (floors only)', []),
          floorsCarried: floorsCarried,
          qualifyingFloors: qualFloors,
          reductionPct: trace(red * 100, '%', 'standard', 'Table 2 reduction for ' + floorsCarried + ' QUALIFYING floor(s) carried (categories A–D only)', 'BS 6399-1 Table 2', [inp('qualifying floors carried', floorsCarried, '', 'computed')]),
          qkReduced: trace(r3(qkRed), 'kN', 'computed', 'reduced qualifying imposed load = Qk (qualifying) × (1 − ' + red + ')', 'BS 6399-1 Table 2', [inp('Qk qualifying, unreduced', r3(accImpRed), 'kN', 'computed'), inp('reduction', red * 100, '%', 'standard')]),
          serviceLoad: trace(r3(serviceTotal), 'kN', 'computed', 'service load = beam reactions + wall load + self-weight at this floor', 'BS 8110 Table 2.1 (1.0)', [inp('beam reactions', r3(accBeamDead + accImp + accImpRoof), 'kN', 'computed'), inp('wall', r3(accWall), 'kN', 'computed'), inp('self-weight', r3(accSelf), 'kN', 'computed')]),
          ultimateLoad: trace(r3(ultTotal), 'kN', 'computed', 'ultimate load (unreduced) = 1.4Gk + 1.6(Qk + roof Qk)', 'BS 8110 Table 2.1', [inp('Gk', r3(accDead), 'kN', 'computed'), inp('Qk', r3(accImp + accImpRoof), 'kN', 'computed')]),
          ultimateLoadReduced: trace(r3(ultReduced), 'kN', 'computed', 'ultimate load with Table 2 reduction = 1.4Gk + 1.6(Qk qualifying reduced + Qk non-qualifying + roof Qk) — the column/footing design load', 'BS 6399-1 Table 2 + BS 8110 Table 2.1', [inp('Gk', r3(accDead), 'kN', 'computed'), inp('Qk qualifying reduced', r3(qkRed), 'kN', 'computed'), inp('Qk non-qualifying', r3(accImpNonRed), 'kN', 'computed'), inp('roof Qk', r3(accImpRoof), 'kN', 'computed')]),
          note: isNew
            ? (fi2 > 0
              ? 'New column — starts on this floor. Its accumulated load is delivered as a point load onto the beams of the floor below.'
              : 'New column — starts on the ground floor. Its accumulated load goes straight to the footing.')
            : 'Continuing column — load carries down the stack.'
        };
        floorRec.columns.push(row);
        // Carry the stack down only while a column exists below.
        if (below) {
          nextStacks[k] = { x: c.x, y: c.y, id: c.id, beamDead: accBeamDead, wall: accWall, self: accSelf, imp: accImp, impRed: accImpRed, impNonRed: accImpNonRed, impRoof: accImpRoof, qualFloors: qualFloors };
          nextOrder.push(k);
        } else if (fi2 > 0) {
          // Stack base: deliver the accumulated load to the floor below.
          transferIn[fi2 - 1].push({
            x: c.x, y: c.y, dead: accDead, imp: accImp, impRed: accImpRed, impNonRed: accImpNonRed, impRoof: accImpRoof, qualFloors: qualFloors,
            source: 'Column ' + c.id + ' — new/discontinued above, load transferred to the beams below (' + floorRec.name + ')'
          });
        }
        totals.colSelfTotal += colSelf;
        if (fi2 === 0) {
          totals.footingDead += accDead;
          totals.footingImp += accImpRed;
          totals.footingImpNonRed += accImpNonRed;
          totals.footingImpRoof += accImpRoof;
          totals.footingUltReduced += ultReduced;
        }
      });
      stacks = nextStacks;
      stackOrder = nextOrder;

      // Floor introduced-load totals (for the balance check).
      totals.introducedDead += floorPanelDead + floorWallDead + roofDead;
      totals.introducedImp += floorPanelImp;
      totals.introducedImpNonRed += floorPanelImpNonRed;
      totals.introducedImpRoof += roofImp;
      // Stair loads assigned to beams on this floor. Transfer point loads
      // are internal re-routing of loads already introduced above — they
      // are NOT new load, so they are excluded from the introduced totals.
      Object.keys(pointOnBeam).forEach(function (bid) {
        pointOnBeam[bid].points.forEach(function (pt) {
          if (pt.kind === 'transfer') return;
          totals.introducedDead += pt.dead;
          totals.introducedImp += pt.imp;
          totals.introducedImpRoof += pt.impRoof || 0;
        });
      });
      // Beam self-weight on this floor.
      beams.forEach(function (b) { totals.introducedDead += beamSelfPerM * beamLength(b); });
    }

    // perFloor was built top-down; present ground-first.
    perFloor.reverse();

    // --- balance check: every computed load must reach a footing, an
    // unresolved item, or the (excluded) ground slab. Transfer loads are
    // internal re-routing, not new load, so they are not added twice.
    var accounted = totals.introducedDead + totals.introducedImp + totals.introducedImpRoof + totals.colSelfTotal;
    // Unresolved transfer loads were computed as stack loads but never
    // routed to a beam; they leave the frame here.
    var transferUnresolved = 0;
    unresolved.transfers.forEach(function (t) { transferUnresolved += ((t.dead && t.dead.value) || 0) + ((t.imp && t.imp.value) || 0) + ((t.impRoof && t.impRoof.value) || 0); });
    // Only loads that entered the frame can be routed: unresolved wall /
    // stair loads and the excluded ground slab were never introduced, so
    // they are NOT in this sum. Transfer loads were introduced on the
    // floors above and are stuck when no beam below takes them.
    var routed = (totals.footingDead + totals.footingImp + totals.footingImpNonRed + totals.footingImpRoof) + transferUnresolved;
    var balanceResidual = accounted - routed;

    var result = {
      projectName: (project && project.name) || '',
      floors: n,
      storeysAboveGround: n - 1,
      settings: settings,
      wind: wind,
      warnings: warnings,
      perFloor: perFloor,
      totals: {
        introduced: {
          dead: trace(r3(totals.introducedDead), 'kN', 'computed', 'sum of accounted dead loads introduced on all floors (panels + walls + stairs + roof + beam self-weight)', 'Spec §3.4', []),
          imposed: trace(r3(totals.introducedImp), 'kN', 'computed', 'sum of accounted imposed loads introduced on all floors', 'BS 6399-1 Table 1', []),
          imposedNonReducible: trace(r3(totals.introducedImpNonRed), 'kN', 'computed', 'of which imposed load that does NOT qualify for the Table 2 reduction (parking F, storage, plant, specifically determined)', 'BS 6399-1 cl. 6.1', []),
          roofImposed: trace(r3(totals.introducedImpRoof), 'kN', 'computed', 'sum of accounted roof imposed loads', 'BS 6399-1 Table 1', [])
        },
        columnSelfWeight: trace(r3(totals.colSelfTotal), 'kN', 'computed', 'sum of all column self-weights (all storeys)', 'Spec §3.1', [inp('column size', colSize[0] + '×' + colSize[1], 'mm', 'input'), inp('unit weight', settings.unitWeight, 'kN/m³', 'standard')]),
        footing: {
          dead: trace(r3(totals.footingDead), 'kN', 'computed', 'sum of accumulated dead loads at the ground-floor columns (to the footings)', 'Spec §3.4.3', []),
          imposed: trace(r3(totals.footingImp), 'kN', 'computed', 'sum of accumulated QUALIFYING imposed loads at the ground-floor columns (unreduced)', 'BS 6399-1 Table 2', []),
          imposedNonReducible: trace(r3(totals.footingImpNonRed), 'kN', 'computed', 'sum of accumulated NON-QUALIFYING imposed loads at the ground-floor columns (parking F, storage, plant, specifically determined — never reduced)', 'BS 6399-1 cl. 6.1', []),
          roofImposed: trace(r3(totals.footingImpRoof), 'kN', 'computed', 'sum of accumulated roof imposed loads at the footings', 'BS 6399-1 Table 1', []),
          serviceTotal: trace(r3(totals.footingDead + totals.footingImp + totals.footingImpNonRed + totals.footingImpRoof), 'kN', 'computed', 'total service load to the footings = Gk + Qk (qualifying + non-qualifying) + roof Qk', 'BS 8110 Table 2.1 (1.0)', []),
          ultimateTotal: trace(r3(1.4 * totals.footingDead + 1.6 * (totals.footingImp + totals.footingImpNonRed + totals.footingImpRoof)), 'kN', 'computed', 'total ultimate load to the footings (unreduced) = 1.4Gk + 1.6Qk', 'BS 8110 Table 2.1', []),
          ultimateReducedTotal: trace(r3(totals.footingUltReduced), 'kN', 'computed', 'total ultimate load to the footings with Table 2 reduction = sum of the ground-floor reduced ultimate loads', 'BS 6399-1 Table 2 + BS 8110 Table 2.1', [])
        },
        unresolvedWall: trace(r3(totals.unresolvedWall), 'kN', 'computed', 'wall load computed but on no beam line — excluded from the column totals', 'Analysis fact-check', []),
        unresolvedStair: trace(r3(totals.unresolvedStair), 'kN', 'computed', 'stair load with no beam within 0.6 m of the stair end — excluded from the column totals', 'Spec §5.5', []),
        unresolvedTransfer: trace(r3(transferUnresolved), 'kN', 'computed', 'new-column load with no beam below — transfer needed, excluded from the column totals', 'Spec §4.3', []),
        groundSlabExcluded: trace(r3(totals.groundSlabExcluded + totals.groundSlabExcludedImp), 'kN', 'computed', 'ground-floor slab load (ground-bearing) — computed and shown, excluded from the column totals by default', 'Spec §3.4 — ground slab bears on the ground', []),
        balanceResidual: trace(r3(balanceResidual), 'kN', 'computed',
          'balance check: introduced + column self-weight − (footings + unresolved transfers) — must be ~0',
          'Spec §3.4 — conservation of load through the takedown', [])
      },
      unresolved: unresolved,
      stairDerivations: stairDerivations,
      slabSelfWeight: trace(r3(slabSelf), 'kN/m²', 'computed', 'slab self-weight = thickness × 24', 'Spec §3.1', [inp('slab thickness', settings.slabThicknessMm, 'mm', 'input'), inp('unit weight', settings.unitWeight, 'kN/m³', 'standard')]),
      wallWeight: ww.weight == null ? null : trace(ww.weight, 'kN/m²', ww.type.derived ? 'assumption' : 'standard', ww.type.label + ' — ' + ww.type.derivation, 'Analysis fact-check', [inp('source', ww.type.source, '', 'standard')]),
      combinations: COMBINATIONS,
      methodNote: 'Takedown method (Phase A): tributary-area slab distribution (one-way split / two-way 45° yield-line), simply-supported beam end reactions, pattern loading all/alternate spans (worst per support), column accumulation floor by floor using the floor count. Table 2 reduction (BS 6399-1 cl. 6.1/6.2): applied ONLY to the qualifying part of the imposed load (categories A–D) and counted only over the qualifying floors carried — parking (F), storage, plant and specifically-determined loads are carried at full value and never reduced; roof imposed load is never reduced. Walls on a beam line load that beam (height less beam depth); wall length with no beam sits on the slab via the panel it crosses — only length crossing no panel is unresolved. Stair ends load the beam within 0.6 m, else the panel they land on, else unresolved. A new column transfers to the beams of the floor below within 0.15 m (the engine tolerance) or is unresolved. BS 8110 Table 3.5 coefficients are Phase B and are NOT used here. Beam area reductions (BS 6399-1 Table 3) are NOT applied. Wind pressures are NOT computed in Phase A.'
    };
    result.fingerprint = fingerprint(result, project, layouts, placementPrefs);
    return result;
  }

  // Deterministic fingerprint of the settings + layout, for the loads
  // confirmation gate: any change to a load, a size or the layout changes
  // the fingerprint and marks the confirmation stale.
  function fingerprint(result, project, layouts, placementPrefs) {
    var settings = (result && result.settings) || {};
    var sig = { settings: settings, placement: placementPrefs || {} };
    sig.floors = ((project && project.storeys) || []).map(function (f, i) {
      var lay = (layouts && layouts[i]) || {};
      return {
        walls: (f.walls || []).length,
        wallLen: r2((f.walls || []).reduce(function (s, w) { return s + Math.hypot(w.x2 - w.x1, w.y2 - w.y1); }, 0)),
        rooms: (f.rooms || []).length,
        // Room types feed the imposed load (a relabel changes the
        // takedown), so they are part of the fingerprint: relabelling
        // a room after confirming the loads marks the confirmation
        // stale, like any other load change.
        roomTypes: (f.rooms || []).map(function (r) { return r.type || ''; }).join(','),
        stairs: ((f.stairs || []).map(function (s) { return s.treads || 0; })).join(','),
        columns: (lay.columns || []).map(function (c) { return c.id + '@' + c.x.toFixed(2) + ',' + c.y.toFixed(2); }).join(';'),
        beams: (lay.beams || []).map(function (b) { return b.id + ':' + b.x1.toFixed(2) + ',' + b.y1.toFixed(2) + '-' + b.x2.toFixed(2) + ',' + b.y2.toFixed(2); }).join(';')
      };
    });
    return fnv1a(JSON.stringify(sig));
  }

  // Confirmation gate (pure): a confirmation is { fingerprint, ... } as
  // stored on the project by the UI. Stale when the fingerprint no
  // longer matches the current loads.
  function isConfirmationStale(result, confirmation) {
    if (!confirmation || !confirmation.fingerprint) return { confirmed: false, stale: false, message: 'Loads have not been confirmed yet.' };
    if (confirmation.fingerprint !== result.fingerprint) {
      return { confirmed: false, stale: true, message: 'Loads or layout changed since the confirmation — confirm the loads again before any member is designed.' };
    }
    return { confirmed: true, stale: false, message: 'Loads confirmed — fingerprint matches the current loads and layout.' };
  }

  /* ---------- exports ---------- */
  var analysis = {
    STANDARDS: STANDARDS,
    WALL_TYPES: WALL_TYPES,
    IMPOSED: IMPOSED,
    FLOOR_USES: FLOOR_USES,
    COMBINATIONS: COMBINATIONS,
    PARTIAL_FACTORS: PARTIAL_FACTORS,
    COVER_TABLE: COVER_TABLE,
    EXPOSURES: EXPOSURES,
    GRADES: GRADES,
    defaultSettings: defaultSettings,
    normalizeSettings: normalizeSettings,
    resolveStoreyHeightM: resolveStoreyHeightM,
    storeyHeightInfo: storeyHeightInfo,
    coverFor: coverFor,
    reductionFor: reductionFor,
    windStatus: windStatus,
    validateSettings: validateSettings,
    wallWeight: wallWeight,
    imposedFor: imposedFor,
    detectPanels: detectPanels,
    distributePanel: distributePanel,
    beamLines: beamLines,
    beamLength: beamLength,
    isHorizontal: isHorizontal,
    computeLoads: computeLoads,
    fingerprint: fingerprint,
    isConfirmationStale: isConfirmationStale,
    trace: trace,
    inp: inp,
    isTraced: isTraced,
    renderTraced: renderTraced,
    traceLine: traceLine
  };

  if (typeof window !== 'undefined') {
    A2S.analysis = analysis;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = analysis;
  }
})();
