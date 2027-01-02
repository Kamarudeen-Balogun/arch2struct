// Arch2Struct — the Inputs system (js/inputs.js).
//
// Pure module: no DOM, no I/O. The catalogue of every project
// input (spec I), the completeness check, and the validation that
// gates Run.
//
// RULE (owner, 1 Jan 2027 ~06:49 WAT): never invent values. Every
// input is user-entered, a named default from the code, or computed
// from the plan — and its source is shown. Nothing is silently
// assumed.
//
// The catalogue is the single source of truth for what an input
// IS: its label, its group, whether it is REQUIRED, where its
// value lives, and what its source is. The Loads & Materials page
// (js/views-app.js) renders from it; the project card and the tree
// read the summary from it; the Run gate reads validateRun() from
// it. The engine tables (IMPOSED, WALL_TYPES, coverFor) are
// passed in through opts — this module never duplicates them.
//
// PROVENANCE (project.inputs):
//   { version: 1, createdAt, pendingReview, adopted, values: {
//       <inputId>: { source: 'user'|'default'|'computed'|'imported',
//                    detail, at, value? } } }
// - stampNewProject(): called at creation (wizard Generate,
//   sample copy, Prota/SAF import). pendingReview: true — the
//   engineer confirms the inputs on the Loads page before the
//   project can run.
// - adoptBaseline(): called for a pre-DD4 project, which has no
//   inputs record. Its current values become tagged defaults with
//   source 'adopted' — NOT blockers. The flagship and every
//   existing project keep working; only a fresh (stamped) project
//   is ever blocked.
// - A value with no provenance entry resolves as: 'default' when
//   it equals the named default, else 'user-entered' (the only
//   writers are user actions — the Conditions modal, Fix-it, the
//   Loads page — so a non-default value must have been entered).
//
// REQUIRED inputs (blocking a fresh project): roof dead build-up,
// wind (a speed with its source, or explicitly not governing),
// soil bearing capacity, storey height, and any floor/room use
// whose imposed load has no determined value ('other' /
// 'parking-G' with no entered qk). Everything else has a named
// default or is computed from the plan.
//
// General code path: no project ids, names, counts, floor names
// or member lists anywhere in here — the flagship is the test
// case, not the scope.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.A2S = root.A2S || {}; root.A2S.inputs = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  // ---- Soil types (DD4 scope addition, 2 Jan 2027 ~10:05 WAT) ----
  // The standard soil types for the foundations input, with the
  // presumed bearing value for each — BS 8004:1986 Table 1
  // ("presumed bearing values", verified against the published
  // table: dense gravel >600, medium-dense gravel 200–600,
  // loose gravel <200, compact sand >300, medium-dense sand
  // 100–300, loose sand <100, very stiff boulder / hard clay
  // 300–600, stiff clay 150–300, firm clay 75–150, soft clay /
  // silt <75; very soft clay, peat and made ground have NO
  // presumed value). BS 8004:1986 is withdrawn (superseded by
  // BS 8004:2015), but its presumed-value table is still the
  // published reference. The values are for preliminary sizing
  // only — an adequate factor of safety against shear failure,
  // WITHOUT settlement considered.
  // HARD RULE: the range is REFERENCE ONLY — it is shown beside
  // the soil type so the engineer can see whether the entered
  // bearing pressure is plausible, and it is NEVER auto-filled
  // into the bearing pressure and NEVER used in a calculation
  // (the footing design reads designSettings.bearingPressure
  // only). A soil with no presumed value (very soft clay, peat,
  // made ground) needs a geotech report before any footing is
  // sized on it.
  //
  // WHERE THE SOIL INPUTS LIVE (for DD6 — the footing-type
  // recommendation worker, which reads these without guessing):
  //   bearing pressure + source + note:
  //     project.analysis.designSettings.bearingPressure (number,
  //     kN/m², REQUIRED, no default) / .bearingSource (string:
  //     'soil-report' | 'assumed' | 'local-knowledge' | 'other')
  //     / .bearingSourceNote (string) — the engine reads these;
  //     footings stay blocked while bearingPressure is null.
  //   soil type:
  //     project.inputs.values['foundations-soil-type'].value
  //     (string key, e.g. 'clay-stiff') — recorded-only, read
  //     with A2S.inputs.recordedValue(project,
  //     'foundations-soil-type'); the reference table is
  //     A2S.inputs.SOIL_TYPES (key → {label, range, source}).
  //   foundation depth:
  //     project.inputs.values['foundations-depth'].value (number,
  //     metres; default 1.10 shown when nothing is recorded) —
  //     recorded-only; the footing design does not use it yet.
  //   water table:
  //     project.inputs.values['foundations-water-table'].value
  //     (free text, e.g. '1.5 m below ground') — recorded-only;
  //     the footing design does not use it yet.
  var SOIL_TYPES = {
    'rock': { label: 'Rock', range: null, source: 'BS 8004:1986 Table 1 — no presumed value for rock; assess from the rock / geotech report' },
    'gravel-dense': { label: 'Dense gravel / dense sand and gravel', range: '>600', source: 'BS 8004:1986 Table 1' },
    'gravel-medium': { label: 'Medium-dense gravel / medium-dense sand and gravel', range: '200–600', source: 'BS 8004:1986 Table 1' },
    'gravel-loose': { label: 'Loose gravel / loose sand and gravel', range: '<200', source: 'BS 8004:1986 Table 1' },
    'sand-compact': { label: 'Compact sand', range: '>300', source: 'BS 8004:1986 Table 1' },
    'sand-medium': { label: 'Medium-dense sand', range: '100–300', source: 'BS 8004:1986 Table 1' },
    'sand-loose': { label: 'Loose sand', range: '<100', source: 'BS 8004:1986 Table 1' },
    'clay-hard': { label: 'Very stiff boulder clay / hard clay', range: '300–600', source: 'BS 8004:1986 Table 1' },
    'clay-stiff': { label: 'Stiff clay', range: '150–300', source: 'BS 8004:1986 Table 1' },
    'clay-firm': { label: 'Firm clay', range: '75–150', source: 'BS 8004:1986 Table 1' },
    'clay-soft': { label: 'Soft clay / silt', range: '<75', source: 'BS 8004:1986 Table 1' },
    'clay-very-soft': { label: 'Very soft clay / silt', range: null, source: 'BS 8004:1986 Table 1 — no presumed value' },
    'made-ground': { label: 'Made ground / fill', range: null, source: 'BS 8004:1986 Table 1 — no presumed value' },
    'peat': { label: 'Peat', range: null, source: 'BS 8004:1986 Table 1 — no presumed value' },
    'other': { label: 'Other — engineer describes it', range: null, source: 'Engineer-entered (no presumed value — the site never invents one)' }
  };
  function r1(x) { return Math.round(x * 10) / 10; }
  function fmt(v, d) {
    if (!isNum(v)) return '—';
    var p = Math.pow(10, d == null ? 1 : d);
    return String(Math.round(v * p) / p);
  }
  function nowISO() {
    try { return new Date().toISOString(); } catch (e) { return ''; }
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // ---- the inputs record on the project ----
  function getRecord(project) {
    return (project && project.inputs && typeof project.inputs === 'object') ? project.inputs : null;
  }
  function ensureRecord(project) {
    if (!project) return null;
    if (!project.inputs || typeof project.inputs !== 'object') {
      project.inputs = { version: 1, createdAt: nowISO(), pendingReview: false, adopted: false, values: {} };
    }
    if (!project.inputs.values || typeof project.inputs.values !== 'object') project.inputs.values = {};
    return project.inputs;
  }
  // A project created now: the import step is pending until the
  // engineer confirms the inputs on the Loads page. Idempotent —
  // a record that already exists is left alone (re-stamping must
  // never clear a confirmation or an adoption).
  function stampNewProject(project, opts) {
    if (!project) return null;
    var rec = getRecord(project);
    if (rec) return rec;
    rec = ensureRecord(project);
    rec.pendingReview = true;
    rec.adopted = false;
    rec.fromImport = !!(opts && opts.fromImport);
    return rec;
  }
  // A pre-DD4 project: adopt its current values as tagged
  // defaults. Nothing is changed, nothing is blocked — the
  // adoption only records where the values came from.
  function adoptBaseline(project) {
    if (!project) return null;
    var rec = getRecord(project);
    if (rec) return rec;
    rec = ensureRecord(project);
    rec.adopted = true;
    rec.adoptedAt = nowISO();
    rec.pendingReview = false;
    return rec;
  }
  // The engineer changed this input on the Loads page (or the
  // bearing editor, or a recorded-only field): tag it
  // user-entered, with the detail for the checklist.
  function recordUserInput(project, id, detail) {
    if (!project || !id) return;
    var rec = ensureRecord(project);
    rec.values[id] = { source: 'user', detail: detail || 'User-entered', at: nowISO() };
  }
  // A recorded-only input (aggregate, foundation depth, water
  // table): the value lives here — the engine has no field for it.
  function recordValue(project, id, value, source, detail) {
    if (!project || !id) return;
    var rec = ensureRecord(project);
    rec.values[id] = { source: source || 'user', detail: detail || 'User-entered', at: nowISO(), value: value };
  }
  function recordedValue(project, id) {
    var rec = getRecord(project);
    if (!rec || !rec.values || !rec.values[id]) return undefined;
    return rec.values[id].value;
  }
  function provenance(project, id) {
    var rec = getRecord(project);
    if (!rec || !rec.values) return null;
    return rec.values[id] || null;
  }

  // Resolve the source of a value input. `def` is the named
  // default's text (or null when there is no default).
  function resolveSource(project, id, value, defValue, defText) {
    var prov = provenance(project, id);
    if (prov) return { kind: prov.source, text: prov.detail || (prov.source === 'user' ? 'User-entered' : 'Default') };
    var rec = getRecord(project);
    if (!rec) return { kind: 'adopted', text: 'Existing values adopted — confirm on the Loads & Materials page' };
    if (defValue !== undefined && value === defValue) return { kind: 'default', text: defText || 'Default' };
    return { kind: 'user', text: 'User-entered' };
  }

  // ---- catalogue ----
  // Each builder returns an item:
  //   { id, group, label, required, anchor, valueText, source,
  //     sourceKind, status, detail, link }
  // status: 'provided' | 'default' | 'computed' | 'missing' |
  //         'attention' | 'not-entered'
  // sourceKind: 'user' | 'default' | 'computed' | 'imported' |
  //             'adopted' | 'missing' | 'attention' | 'optional'
  // `adopted` (item flag): the project has no inputs record, so
  // this item's state is adopted from existing values and must
  // never block Run.
  function completeness(project, o) {
    o = o || {};
    var ls = o.ls || {};
    var ds = o.ds || {};
    var prefs = o.prefs || {};
    var layouts = o.layouts || [];
    var loadsResult = o.loadsResult || null;
    var imposed = o.imposed || {};
    var wallTypes = o.wallTypes || {};
    var coverFor = o.coverFor || null;
    var approach = (o.approach === undefined) ? { key: 'none', accepted: 0, total: 0 } : o.approach;
    var storeys = (project && project.storeys) || [];
    var rec = getRecord(project);
    var adopted = !rec || !!rec.adopted;
    var items = [];
    function item(id, group, label, required, valueText, source, sourceKind, status, detail, link) {
      items.push({
        id: id, group: group, label: label, required: !!required,
        anchor: 'input-' + id, valueText: valueText, source: source,
        sourceKind: sourceKind, status: status, detail: detail || '',
        link: link || null, adopted: adopted
      });
    }
    function valueItem(id, group, label, required, value, defValue, defText, valueText) {
      var src = resolveSource(project, id, value, defValue, defText);
      var status = src.kind === 'user' ? 'provided' : src.kind === 'adopted' ? 'provided' : 'default';
      item(id, group, label, required, valueText, src.text, src.kind, status, '', null);
    }

    // ---- Loads ----
    var thick = ls.slabThicknessMm;
    valueItem('loads-slab-thickness', 'Loads', 'Slab thickness', false,
      thick, 150, 'Default 150 mm — starting default (BS 8110)',
      (isNum(thick) ? fmt(thick, 0) : '—') + ' mm');
    var selfW = isNum(thick) && isNum(ls.unitWeight) ? (thick * ls.unitWeight) / 1000 : null;
    item('loads-slab-self-weight', 'Loads', 'Slab self-weight', false,
      selfW != null ? fmt(selfW, 2) + ' kN/m²' : '—',
      'Computed — thickness × 24 kN/m³', 'computed', 'computed',
      'Slab self-weight = thickness × 24 kN/m³ — derived from the slab thickness, never typed.', null);
    valueItem('loads-finishes', 'Loads', 'Finishes + partitions', false,
      ls.finishes, 1.0, 'Default 1.0 kN/m² — finishes + light partitions allowance',
      (isNum(ls.finishes) ? fmt(ls.finishes, 2) : '—') + ' kN/m²');
    // Wall construction: type + thickness + weight per m² of wall
    // face, and the line load on a beam (weight × storey height).
    var wt = wallTypes[ls.wallType] || wallTypes['sandcrete-225'] || null;
    var wallH = null, wallHFallback = false;
    if (isNum(ds.storeyHeightMm)) wallH = ds.storeyHeightMm / 1000;
    else if (isNum(ls.storeyHeightM)) wallH = ls.storeyHeightM;
    else if (Array.isArray(ls.storeyHeightByFloor)) {
      for (var hi = 0; hi < ls.storeyHeightByFloor.length; hi++) {
        if (isNum(ls.storeyHeightByFloor[hi])) { wallH = ls.storeyHeightByFloor[hi]; break; }
      }
    }
    if (!isNum(wallH)) { wallH = 3.0; wallHFallback = true; }
    var wallW = wt ? wt.weight : null;
    var wallLine = (isNum(wallW) && isNum(wallH)) ? wallW * wallH : null;
    (function () {
      var src = resolveSource(project, 'loads-wall-type', ls.wallType, 'sandcrete-225',
        'Default — 225 mm hollow sandcrete block wall (' + (wt ? wt.source : 'BS 8110') + ')');
      var status = src.kind === 'user' ? 'provided' : src.kind === 'adopted' ? 'provided' : 'default';
      item('loads-wall-type', 'Loads', 'Wall construction', false,
        wt ? wt.label + ' — ' + wt.weight.toFixed(2) + ' kN/m² of wall face · ' + wt.thicknessMm + ' mm' : '—',
        src.text, src.kind, status,
        wallLine != null
          ? 'Wall line load on a beam = ' + fmt(wallW, 2) + ' kN/m² × ' + fmt(wallH, 2) + ' m = ' + fmt(wallLine, 1) + ' kN/m' +
            (wallHFallback ? ' (using the 3.0 m fallback height — enter the real storey height)' : '') +
            '. ' + (wt ? wt.derivation : '')
          : '', null);
    })();
    // Floor uses, one per floor.
    storeys.forEach(function (f, i) {
      var use = (ls.floorUses && ls.floorUses[i]) || 'dwelling';
      var def = imposed[use] || imposed.dwelling || {};
      var qk = def.qk;
      var custom = ls.customQk && ls.customQk[String(i)];
      if (use === 'other' && isNum(custom)) qk = custom;
      var missing = qk == null;
      var label = (f.name || 'Floor ' + (i + 1)) + ' use';
      var valueText = missing
        ? (def.label || use) + ' — to be determined (no default)'
        : (def.label || use) + ' — ' + fmt(qk, 2) + ' kN/m²';
      var source = missing
        ? 'Required — ' + (def.clause || 'BS 6399-1 Table 1') + ' has no value for this use; the engineer enters it'
        : (def.clause || 'BS 6399-1 Table 1') + (use === 'other' ? ' — engineer-entered value' : '');
      item('loads-floor-use-' + i, 'Loads', label, true, valueText, source,
        missing ? 'missing' : (use === 'other' ? 'user' : 'default'),
        missing ? 'missing' : (use === 'other' ? 'provided' : 'default'), '', null);
    });
    // Room uses (per room): an explicit per-room use beats the
    // floor use; otherwise rooms follow their label or floor use.
    (function () {
      var totalRooms = 0, ownUse = 0;
      storeys.forEach(function (f, fi) {
        var rooms = f.rooms || [];
        totalRooms += rooms.length;
        var ru = ls.roomUses && ls.roomUses[String(fi)];
        if (ru) {
          Object.keys(ru).forEach(function (ri) {
            if (ru[ri] && imposed[ru[ri]]) ownUse++;
          });
        }
      });
      item('loads-room-uses', 'Loads', 'Room uses (per room)', false,
        totalRooms === 0 ? 'No rooms on the plan yet'
          : ownUse + ' of ' + totalRooms + ' rooms have their own use; the rest follow their label or floor use',
        ownUse > 0 ? 'User-entered per room' : 'Default — rooms follow their label or floor use',
        ownUse > 0 ? 'user' : 'default', ownUse > 0 ? 'provided' : 'default',
        'Pick a use per room on this page — the imposed load fills in from BS 6399-1 Table 1.', null);
    })();
    // Stair use.
    (function () {
      var su = ls.stairUse || 'dwelling';
      var def = imposed[su] || imposed.dwelling || {};
      item('loads-stair-use', 'Loads', 'Stair imposed load', false,
        (def.label || su) + ' — ' + (def.qk != null ? fmt(def.qk, 2) + ' kN/m²' : 'to be determined'),
        def.clause || 'BS 6399-1 Table 1', 'default', 'default', '', null);
    })();
    // Roof dead build-up — REQUIRED, no default. The 4.6 kN/m²
    // figure in the test settings is a test input, never a
    // default: it is not offered here as one.
    (function () {
      var rb = ls.roof && ls.roof.deadBuildUp;
      if (isNum(rb)) {
        var src = resolveSource(project, 'loads-roof-dead', rb, undefined, '');
        item('loads-roof-dead', 'Loads', 'Roof dead build-up', true,
          fmt(rb, 2) + ' kN/m²', src.kind === 'adopted' ? src.text : 'User-entered — the real roof build-up',
          src.kind === 'adopted' ? 'adopted' : 'user', 'provided', '', null);
      } else {
        item('loads-roof-dead', 'Loads', 'Roof dead build-up', true,
          'Not entered', 'Required — no default is ever invented for the roof build-up', 'missing', 'missing',
          'The top-storey takedown excludes roof dead load until the build-up is entered.', null);
      }
    })();
    (function () {
      var acc = ls.roof && ls.roof.access;
      var qk = acc ? 1.5 : 0.75;
      item('loads-roof-access', 'Loads', 'Roof access', false,
        (acc ? 'With access' : 'No access') + ' — imposed ' + fmt(qk, 2) + ' kN/m²',
        'BS 6399-1 Table 1 — flat roof ' + (acc ? 'with access 1.5' : 'without access (maintenance only) 0.75') + ' kN/m²',
        'default', 'default', '', null);
    })();
    // Wind — REQUIRED: a speed with its source, or explicitly not
    // governing. Never invented.
    (function () {
      var w = ls.wind || {};
      if (isNum(w.speedMs) && w.speedMs > 0) {
        item('loads-wind', 'Loads', 'Wind — basic wind speed', true,
          fmt(w.speedMs, 1) + ' m/s' + (w.source ? ' — source: ' + w.source : ' — source not stated'),
          w.source ? 'User-entered — ' + w.source : 'User-entered — source not stated',
          'user', 'provided', 'BS 6399-2.', null);
      } else if (w.notGoverning) {
        item('loads-wind', 'Loads', 'Wind — basic wind speed', true,
          'Not governing — engineer assumption recorded',
          'User-entered — wind marked not governing by the engineer', 'user', 'provided',
          'Wind checks stay blocked on this assumption; the gravity takedown is not blocked.', null);
      } else {
        item('loads-wind', 'Loads', 'Wind — basic wind speed', true,
          'Not entered', 'Required — enter a speed with its source, or mark wind not governing', 'missing', 'missing',
          'No wind speed is ever invented. Wind checks stay blocked until one of the two is entered.', null);
      }
    })();
    item('loads-combinations', 'Loads', 'Load combinations', false,
      '1.4Gk + 1.6Qk (ultimate) · 1.0Gk + 1.0Qk (service)',
      'BS 8110 Table 2.1 — fixed by the code, never edited', 'default', 'default',
      'Wind combinations (1.4Gk + 1.4Wk, 1.2(Gk + Qk + Wk)) apply once wind is entered.', null);
    (function () {
      var carried = !!ls.groundSlabCarried;
      item('loads-ground-slab', 'Loads', 'Ground-floor slab', false,
        carried ? 'Carried by the frame (not ground-bearing)' : 'Ground-bearing — load computed and shown, excluded from the column totals',
        carried ? 'User-entered — the ground slab is genuinely suspended on the frame' : 'Default — the ground slab bears on the ground',
        carried ? 'user' : 'default', carried ? 'provided' : 'default', '', null);
    })();

    // ---- Materials ----
    valueItem('materials-fcu', 'Materials', 'Concrete grade fcu', false,
      ls.fcu, 30, 'Default C30 — BS 8110-1:1997',
      (isNum(ls.fcu) ? 'C' + fmt(ls.fcu, 0) + ' (fcu ' + fmt(ls.fcu, 0) + ' N/mm²)' : '—'));
    valueItem('materials-fy', 'Materials', 'Steel grade fy', false,
      ls.fy, 460, 'Default 460 N/mm² — BS 8110-1:1997',
      // DD5 (2 Jan 2027) — the design-stress value was restated
      // here; its one home is the Materials card equation on the
      // Loads page, so the tail is dropped (no value removed — the
      // fy value itself stays).
      (isNum(ls.fy) ? fmt(ls.fy, 0) + ' N/mm²' : '—'));
    valueItem('materials-exposure', 'Materials', 'Exposure', false,
      ls.exposure, 'Mild', 'Default Mild — BS 8110 Table 3.3',
      ls.exposure || '—');
    (function () {
      var c = null;
      try { c = coverFor ? coverFor(ls.exposure, ls.fcu) : null; } catch (e) { c = null; }
      if (c && c.permitted) {
        item('materials-cover', 'Materials', 'Nominal cover', false,
          fmt(c.coverMm, 0) + ' mm (superstructure)',
          'Computed — BS 8110 Table 3.3, from grade + exposure', 'computed', 'computed',
          'Cover is set by the exposure and grade, not typed directly. Footing cover is 40 mm on blinding (Table 3.3).', null);
      } else {
        item('materials-cover', 'Materials', 'Nominal cover', false,
          'Not permitted — ' + (c ? c.message : 'grade/exposure unknown'),
          'BS 8110 Table 3.3 — that grade is not permitted for this exposure', 'attention', 'attention',
          'Pick a permitted grade for the exposure before the design can run.', null);
      }
    })();
    (function () {
      var agg = recordedValue(project, 'materials-aggregate');
      if (agg !== undefined && agg !== null && String(agg) !== '') {
        item('materials-aggregate', 'Materials', 'Aggregate size', false,
          String(agg) + ' mm', 'User-entered', 'user', 'provided',
          'Recorded for the documents — the engine does not size aggregate.', null);
      } else {
        item('materials-aggregate', 'Materials', 'Aggregate size', false,
          'Not entered', 'Optional — commonly 20 mm for RC; confirm from the mix design', 'optional', 'not-entered',
          'Recorded for the documents — the engine does not size aggregate.', null);
      }
    })();
    valueItem('materials-unit-weight', 'Materials', 'Concrete unit weight', false,
      ls.unitWeight, 24, 'Standard 24 kN/m³ — reinforced concrete',
      (isNum(ls.unitWeight) ? fmt(ls.unitWeight, 0) : '—') + ' kN/m³');

    // ---- Geometry ----
    (function () {
      var hMm = ds.storeyHeightMm;
      var hM = ls.storeyHeightM;
      var perFloor = null;
      if (Array.isArray(ls.storeyHeightByFloor)) {
        ls.storeyHeightByFloor.forEach(function (v) { if (isNum(v) && perFloor == null) perFloor = v; });
      }
      if (isNum(hMm) && hMm > 0) {
        item('geometry-storey-height', 'Geometry', 'Storey height (floor-to-floor)', true,
          fmt(hMm, 0) + ' mm', 'User-entered — design setting (stairs page)', 'user', 'provided', '', null);
      } else if (isNum(hM) && hM > 0) {
        item('geometry-storey-height', 'Geometry', 'Storey height (floor-to-floor)', true,
          fmt(hM, 2) + ' m', 'User-entered — project height on the Loads page', 'user', 'provided', '', null);
      } else if (isNum(perFloor)) {
        item('geometry-storey-height', 'Geometry', 'Storey height (floor-to-floor)', true,
          fmt(perFloor, 2) + ' m (per-floor heights entered)',
          'User-entered — per-floor height on the Loads page', 'user', 'provided', '', null);
      } else if (adopted) {
        item('geometry-storey-height', 'Geometry', 'Storey height (floor-to-floor)', true,
          'Not entered — loads/columns fall back to 3.0 m',
          'Existing values adopted — confirm on the Loads & Materials page',
          'adopted', 'missing',
          'The DWG is 2D plans — no floor-to-floor height can be read from it. Stairs stay blocked until a height is entered.', null);
      } else {
        item('geometry-storey-height', 'Geometry', 'Storey height (floor-to-floor)', true,
          'Not entered', 'Required — no height is ever invented, not even a "typical 3.0 m"', 'missing', 'missing',
          'Loads and columns fall back to 3.0 m when nothing is entered — but stairs stay blocked, because a stair designed at an invented height would put real risers on the drawing.', null);
      }
    })();
    (function () {
      var walls = 0, minX = null, maxX = null, minY = null, maxY = null;
      storeys.forEach(function (f) {
        (f.walls || []).forEach(function (w) {
          walls++;
          [w.x1, w.x2].forEach(function (x) { if (isNum(x)) { minX = minX == null ? x : Math.min(minX, x); maxX = maxX == null ? x : Math.max(maxX, x); } });
          [w.y1, w.y2].forEach(function (y) { if (isNum(y)) { minY = minY == null ? y : Math.min(minY, y); maxY = maxY == null ? y : Math.max(maxY, y); } });
        });
      });
      var longest = 0;
      layouts.forEach(function (lay) {
        (lay.beams || []).forEach(function (b) {
          if (isNum(b.x1) && isNum(b.y1) && isNum(b.x2) && isNum(b.y2)) {
            longest = Math.max(longest, Math.hypot(b.x2 - b.x1, b.y2 - b.y1));
          }
        });
      });
      var valueText;
      if (!walls) valueText = 'No walls on the plan yet';
      else {
        valueText = (minX != null ? fmt(maxX - minX, 1) + ' × ' + fmt(maxY - minY, 1) + ' m' : '—') +
          ' · longest span ' + (longest > 0 ? fmt(longest, 1) + ' m' : '—') +
          ' · ' + walls + ' walls';
      }
      item('geometry-plan', 'Geometry', 'Plan geometry (from the drawing)', false,
        valueText, 'Computed from the plan — imported from the DWG/DXF', 'computed', 'computed',
        'Extracted on import, shown for confirmation. Spans and walls come from the drawing — they are not typed.', null);
    })();

    // ---- Sections ----
    // DD5 (2 Jan 2027) — the section defaults and the span
    // limits are edited on the Loads & Materials page now (the
    // Conditions modal links there). The beam/column items no
    // longer point at the modal; the span limits and the
    // room-importance weights get catalogue items of their own
    // so the checklist is the one list of what is set.
    (function () {
      var beam = prefs.beamSize || [225, 450];
      var col = prefs.colSize || [225, 225];
      var maxSpan = isNum(prefs.maxSpan) ? prefs.maxSpan : 6.0;
      var minSpan = isNum(prefs.minSpan) ? prefs.minSpan : 2.5;
      var bSrc = resolveSource(project, 'sections-beam', beam.join('×'), '225×450', 'Default 225 × 450 mm — tutor/plan');
      item('sections-beam', 'Sections', 'Default beam section', false,
        beam[0] + ' × ' + beam[1] + ' mm', bSrc.text, bSrc.kind,
        bSrc.kind === 'user' ? 'provided' : bSrc.kind === 'adopted' ? 'provided' : 'default',
        'Change on this page — the sizes new members are placed with.', null);
      var cSrc = resolveSource(project, 'sections-column', col.join('×'), '225×225', 'Default 225 × 225 mm — tutor/plan');
      item('sections-column', 'Sections', 'Default column section', false,
        col[0] + ' × ' + col[1] + ' mm', cSrc.text, cSrc.kind,
        cSrc.kind === 'user' ? 'provided' : cSrc.kind === 'adopted' ? 'provided' : 'default',
        'Change on this page — the sizes new members are placed with.', null);
      var maxSrc = resolveSource(project, 'sections-max-span', maxSpan, 6.0, 'Default 6.0 m — BS 8110');
      item('sections-max-span', 'Sections', 'Max span', false,
        fmt(maxSpan, 1) + ' m', maxSrc.text, maxSrc.kind,
        maxSrc.kind === 'user' ? 'provided' : maxSrc.kind === 'adopted' ? 'provided' : 'default',
        'Change on this page — the longest span the framing allows.', null);
      var minSrc = resolveSource(project, 'sections-min-span', minSpan, 2.5, 'Default 2.5 m');
      item('sections-min-span', 'Sections', 'Min span', false,
        fmt(minSpan, 1) + ' m', minSrc.text, minSrc.kind,
        minSrc.kind === 'user' ? 'provided' : minSrc.kind === 'adopted' ? 'provided' : 'default',
        'Change on this page — the shortest span the framing allows.', null);
    })();

    // ---- Room-importance weights ----
    // DD5 (2 Jan 2027) — the weights are edited on the Loads &
    // Materials page now (the Conditions modal links there). The
    // table comes through opts.roomWeights (STANDARDS in
    // views-app.js) so this module holds no second copy of it.
    // Never required, never a Run blocker.
    (function () {
      var table = o.roomWeights || {};
      var cur = (prefs.roomWeights || {});
      function wOf(rt) { return (cur[rt] != null ? cur[rt] : table[rt]); }
      var names = Object.keys(table);
      var counts = { 3: 0, 2: 0, 1: 0 };
      names.forEach(function (rt) { var v = wOf(rt); if (counts[v] != null) counts[v]++; });
      var summary = names.length + ' room types — ' + counts[3] + ' High · ' + counts[2] + ' Medium · ' + counts[1] + ' Low';
      var defSummary = (function () {
        var c = { 3: 0, 2: 0, 1: 0 };
        names.forEach(function (rt) { var v = table[rt]; if (c[v] != null) c[v]++; });
        return names.length + ' room types — ' + c[3] + ' High · ' + c[2] + ' Medium · ' + c[1] + ' Low';
      })();
      var src = resolveSource(project, 'room-weights', summary, defSummary, 'Default — High 3 / Medium 2 / Low 1 per room type');
      item('room-weights', 'Sections', 'Room-importance weights', false,
        summary, src.text, src.kind,
        src.kind === 'user' ? 'provided' : src.kind === 'adopted' ? 'provided' : 'default',
        'Change on this page — how much each room type matters when the framing is proposed.', null);
    })();

    // ---- Supports / fixity ----
    (function () {
      var base = ds.baseFixity || 'pinned';
      item('supports-fixity', 'Supports', 'Support fixity (as modelled)', false,
        'Outer ends pinned · internal spans continuous · solver base: ' + base,
        'BS 8110 cl. 3.2.1.2 — coefficients / substitute frame (modelled, not a per-member output)', 'default', 'default',
        'Per-member fixity is not an engine input yet — a per-member change is recorded for the checker, not applied to the analysis. Default continuous, editable per member once the engine takes it.', null);
    })();

    // ---- Foundations ----
    (function () {
      var p = ds.bearingPressure;
      if (isNum(p) && p > 0) {
        var src = resolveSource(project, 'foundations-bearing', p, undefined, '');
        var srcText = ds.bearingSource
          ? (ds.bearingSource === 'assumed' ? 'ASSUMED — ' : '') + 'source: ' + ds.bearingSource + (ds.bearingSourceNote ? ' (' + ds.bearingSourceNote + ')' : '')
          : 'source not stated — enter it with the pressure';
        item('foundations-bearing', 'Foundations', 'Soil bearing capacity', true,
          fmt(p, 0) + ' kN/m² — ' + srcText,
          (src.kind === 'adopted' ? 'Adopted — ' : 'User-entered — ') + srcText,
          src.kind === 'adopted' ? 'adopted' : 'user', 'provided',
          ds.bearingSource === 'assumed' ? 'ASSUMED — flagged ASSUMED on every footing card, the report line and every export. Enter the real value from the soil report.' : '', null);
      } else if (adopted) {
        item('foundations-bearing', 'Foundations', 'Soil bearing capacity', true,
          'Not entered', 'Existing values adopted — confirm on the Loads & Materials page',
          'adopted', 'missing',
          'Footings stay blocked ("needs bearing pressure") until it is entered with its source.', null);
      } else {
        item('foundations-bearing', 'Foundations', 'Soil bearing capacity', true,
          'Not entered', 'Required — no default is ever invented for a soil value', 'missing', 'missing',
          'Footings stay blocked ("needs bearing pressure") until it is entered with its source.', null);
      }
    })();
    (function () {
      var d = recordedValue(project, 'foundations-depth');
      if (d !== undefined && d !== null && String(d) !== '') {
        item('foundations-depth', 'Foundations', 'Foundation depth', false,
          fmt(Number(d), 2) + ' m', 'User-entered', 'user', 'provided',
          'Recorded — the footing design does not yet use a founding depth.', null);
      } else {
        item('foundations-depth', 'Foundations', 'Foundation depth', false,
          '1.10 m', 'Default 1.10 m — tutor\u2019s founding depth (confirm on site)', 'default', 'default',
          'Recorded — the footing design does not yet use a founding depth.', null);
      }
    })();
    // Soil type (DD4 scope addition, 2 Jan 2027 ~10:05 WAT) —
    // the input the footing-type recommendation (DD6) needs.
    // Optional, never a Run blocker — but picking it NEVER
    // fills the bearing pressure above: the two are independent,
    // and the presumed range is reference only.
    (function () {
      var sk = recordedValue(project, 'foundations-soil-type');
      if (sk !== undefined && sk !== null && String(sk) !== '' && SOIL_TYPES[String(sk)]) {
        var st = SOIL_TYPES[String(sk)];
        item('foundations-soil-type', 'Foundations', 'Soil type', false,
          st.label + (st.range ? ' — presumed bearing ' + st.range + ' (BS 8004 Table 1, kN/m², REFERENCE ONLY — never a design value)' : ' — no presumed bearing value in BS 8004 Table 1'),
          'User-entered — soil type picked on the Loads page', 'user', 'provided',
          'The presumed range is reference only: it never fills the bearing pressure above and is never used in a calculation. The footing-type recommendation (DD6) reads this soil type.', null);
      } else {
        item('foundations-soil-type', 'Foundations', 'Soil type', false,
          'Not picked', 'Optional — pick it so the footing-type recommendation (DD6) can use it', 'optional', 'not-entered',
          'Presumed bearing ranges (BS 8004:1986 Table 1) are shown as reference only — they never fill the bearing pressure and are never used in a calculation.', null);
      }
    })();
    (function () {
      var w = recordedValue(project, 'foundations-water-table');
      if (w !== undefined && w !== null && String(w) !== '') {
        item('foundations-water-table', 'Foundations', 'Water table', false,
          String(w), 'User-entered', 'user', 'provided',
          'Recorded if known — the footing design does not yet use it.', null);
      } else {
        item('foundations-water-table', 'Foundations', 'Water table', false,
          'Not known', 'Optional — enter it if known', 'optional', 'not-entered',
          'Recorded if known — the footing design does not yet use it.', null);
      }
    })();

    // ---- Stairs ----
    valueItem('stairs-waist', 'Stairs', 'Stair waist thickness', false,
      ls.stairWaistMm, 150, 'Assumption 150 mm — confirm from the drawing',
      (isNum(ls.stairWaistMm) ? fmt(ls.stairWaistMm, 0) : '—') + ' mm');
    (function () {
      var derivs = (loadsResult && loadsResult.stairDerivations) || null;
      if (!derivs) {
        item('stairs-going-riser', 'Stairs', 'Stair going / riser', false,
          'Not computed yet', 'Computed from the stair flights + storey height, once the loads run', 'computed', 'computed',
          'Going and riser come from the drawing\u2019s own flights — never typed.', null);
        return;
      }
      var keys = Object.keys(derivs);
      if (!keys.length) {
        item('stairs-going-riser', 'Stairs', 'Stair going / riser', false,
          'No stairs on the plan', 'Computed from the plan — no flights drawn', 'computed', 'computed', '', null);
        return;
      }
      var parts = keys.map(function (k) {
        var d = derivs[k] || {};
        return k + ': riser ' + (isNum(d.riser) ? fmt(d.riser * 1000, 0) : '—') + ' mm · going ' + (isNum(d.going) ? fmt(d.going * 1000, 0) : '—') + ' mm';
      });
      item('stairs-going-riser', 'Stairs', 'Stair going / riser', false,
        parts.join(' · '), 'Computed from the stair flights + storey height (from the drawing)', 'computed', 'computed',
        'Going and riser come from the drawing\u2019s own flights — never typed.', null);
    })();

    // ---- Approach ----
    (function () {
      var valueText, status, srcKind;
      if (!approach || !approach.key) {
        item('approach', 'Approach', 'Design approach', false,
          'Not computed yet — open the Loads page',
          'Computed from the design run — the dashboard card and the tree do not run the design',
          'computed', 'computed',
          'The approach in force is shown on the Loads page, where the design run is available.', 'conditions-modal');
        return;
      }
      if (approach.key === 'transfer') {
        valueText = 'Transfer-beam — ' + approach.accepted + ' of ' + approach.total + ' accepted';
        status = 'provided'; srcKind = 'user';
      } else if (approach.key === 'main') {
        valueText = 'Main frame only — 0 of ' + approach.total + ' accepted';
        status = 'default'; srcKind = 'default';
      } else {
        valueText = 'No transfer proposal — every transfer load already has a path to the footings';
        status = 'computed'; srcKind = 'computed';
      }
      item('approach', 'Approach', 'Design approach', false, valueText,
        'Decision — pick on the Design conditions page (never silently applied)',
        srcKind, status,
        'Main frame only is in force until transfer points are accepted, one by one or all, with a reason each.', 'conditions-modal');
    })();

    // ---- Walls ----
    item('walls-design', 'Walls', 'Wall design', false,
      'No wall member design in the engine',
      'Flagged gap — walls are recorded as input only (type/thickness), not designed', 'attention', 'attention',
      'Axial + moments + horizontal/vertical bars for walls are not in the engine. The wall type and thickness above are recorded as inputs; the gap stays flagged, never silently omitted.', null);

    var provided = 0, missing = 0, usingDefault = 0;
    items.forEach(function (it) {
      if (it.status === 'provided') provided++;
      else if (it.required && it.status === 'missing') missing++;
      else if (it.status === 'default') usingDefault++;
    });
    var summary = { provided: provided, missing: missing, usingDefault: usingDefault, total: items.length };
    return {
      items: items, summary: summary,
      pendingReview: !!(rec && rec.pendingReview), adopted: adopted,
      blocked: validateFromItems(items, rec)
    };
  }
  function validateFromItems(items, rec) {
    if (rec && rec.pendingReview) return true;
    return items.some(function (it) { return it.required && it.status === 'missing' && !it.adopted; });
  }
  // The Run gate: blocked while anything required is missing on a
  // fresh (stamped) project, or while the import step is
  // unconfirmed. `missing` is the exact list, each item carrying
  // its anchor for the link. Adopted (pre-DD4) projects are never
  // blocked — their missing inputs are flagged gaps, as today.
  function validateRun(project, o) {
    var comp = completeness(project, o);
    var missing = comp.items.filter(function (it) { return it.required && it.status === 'missing' && !it.adopted; });
    return { blocked: comp.blocked, missing: missing, pendingReview: comp.pendingReview, adopted: comp.adopted, summary: comp.summary };
  }
  // One line for the project card and the tree node.
  function checklistSummary(project, o) {
    var comp = completeness(project, o);
    var s = comp.summary;
    var text = 'Inputs: ' + s.provided + ' of ' + s.total + ' provided';
    if (s.usingDefault) text += ' · ' + s.usingDefault + ' using defaults';
    if (s.missing) text += ' · ' + s.missing + ' missing' + (comp.adopted ? ' (adopted — not blocking)' : '');
    if (comp.pendingReview) text += ' · inputs unconfirmed';
    return {
      provided: s.provided, missing: s.missing, usingDefault: s.usingDefault, total: s.total,
      blocked: comp.blocked, pendingReview: comp.pendingReview, adopted: comp.adopted, text: text
    };
  }

  return {
    SOIL_TYPES: SOIL_TYPES,
    getRecord: getRecord,
    ensureRecord: ensureRecord,
    stampNewProject: stampNewProject,
    adoptBaseline: adoptBaseline,
    recordUserInput: recordUserInput,
    recordValue: recordValue,
    recordedValue: recordedValue,
    provenance: provenance,
    completeness: completeness,
    validateRun: validateRun,
    checklistSummary: checklistSummary
  };
});
