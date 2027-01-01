#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-phase-g.mjs
 *
 * Phase G (Reports + Exports, spec §10) — the LAST analysis phase.
 * Verifies, flagship FIRST then the six samples:
 *   - IFC extension: slabs, footings, stairs, truss IfcMembers,
 *     accepted-only transfer columns — and the round-trip
 *     (export flagship IFC -> re-import -> same member counts).
 *   - SAF .xlsx: parse the file back -> expected sheets + row counts;
 *     per-floor SAF contains exactly that floor's members.
 *   - Reports: JSON carries traced values (walkTraced clean),
 *     footing totals before/after the proposal, the 19 unresolved
 *     transfer points with their exact loads, the must-verify list.
 *     (The handoff figure for the unresolved transfer total was
 *     4,874.528 kN; the live engine computes 4,880.498 kN with the
 *     canonical settings — see the note at the transfer assertion.)
 *   - Import: a hand-built ProtaStructure-style IFC with one
 *     deliberate defect (a duplicate column) + a zero-length beam
 *     -> the expected model checks fire; Fix-it removes the
 *     duplicate and the re-run passes. A .pst / non-IFC file is
 *     rejected with a plain error. SAF import round-trips the
 *     flagship SAF back to the same member counts.
 *   - Per-floor containment (the no-cap storeys pattern): per-floor
 *     IFC/SAF/DXF contain exactly that floor's members.
 *
 * How to run:
 *   node test/verify-phase-g.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 *
 * Test settings (explicit test inputs, not site defaults): bearing
 * pressure 150 kN/m² from a soil report, storey height 3000 mm,
 * flagship pitch 22.5° / samples 30°, wind 33 m/s — the same test
 * inputs as verify-roof.mjs.
 *
 * FACT-CHECK (Phase G, 2026-12-31 — see analysis-factcheck.md):
 *   - SAF 2.1.0 is an Excel-based format (saf.guide); EVERY sheet
 *     header emitted here was read from the official SAF example
 *     house file (SAF_example_HOUSE_metric_ZYX_210.xlsx) and the
 *     saf.guide 2.1.0 spec in this pass — the 31 Dec 2026 blank
 *     ProtaStructure import was caused by wrong/missing required
 *     columns (curve members lacked System line, the four Analysis
 *     eccentricities and Behaviour in analysis, and used
 *     'Beginning node' for 'Begin node'). Only the concrete
 *     E = 20 + 0.2·fcu GPa is still must-verify.
 *   - IFC2x3 entities IfcStair, IfcStairFlight (NumberOfRisers /
 *     NumberOfTreads), IfcFooting, IfcSlab (.FLOOR) and IfcMember
 *     were verified against the buildingSMART entity lists.
 *     IfcReinforcingBar is deliberately NOT emitted: whether
 *     ProtaStructure imports it usefully is still must-verify.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
const analysis = require(join(ROOT, 'js', 'analysis.js'));
const design = require(join(ROOT, 'js', 'design.js'));
const ifc = require(join(ROOT, 'js', 'ifc.js'));
const dxfexport = require(join(ROOT, 'js', 'dxfexport.js'));
const xlsx = require(join(ROOT, 'js', 'xlsx.js'));
const saf = require(join(ROOT, 'js', 'saf.js'));
const reportMod = require(join(ROOT, 'js', 'report.js'));
const modelimport = require(join(ROOT, 'js', 'modelimport.js'));

const failures = [];
const notes = [];

function check(cond, msg) {
  if (cond) { console.log('  PASS  ' + msg); }
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function eq(a, b, msg) { check(a === b, msg + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }
function approx(a, b, tol, msg) { check(Math.abs(a - b) <= tol, msg + ' (got ' + a + ', want ~' + b + ' ±' + tol + ')'); }
function countOcc(text, sub) { return text.split(sub).length - 1; }

/* ---------- shared run ---------- */
const prefs = { colSize: [225, 225], beamSize: [225, 450], maxSpan: 6, minSpan: 2.5, code: 'BS 8110' };
const TEST_BEARING = { bearingPressure: 150, bearingSource: 'soil-report', bearingSourceNote: 'TEST INPUT — explicit test value, not a site default' };

function runProject(project, opts) {
  var p = JSON.parse(JSON.stringify(project));
  var lays = p.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var st = analysis.defaultSettings(p.storeys.length);
  st.floorUses = (opts && opts.floorUses) || Array(p.storeys.length).fill('dwelling');
  st.stairUse = 'shared-stair';
  st.roof = { deadBuildUp: 4.6, access: false };
  st.wind = { speedMs: 33, source: 'TEST INPUT', notGoverning: false };
  var loads = analysis.computeLoads(p, cont, st, prefs);
  p.analysis = { designSettings: Object.assign({}, TEST_BEARING, { storeyHeightMm: 3000, pitchDeg: (opts && opts.pitchDeg) || 30 }) };
  var res = design.computeDesign(loads, cont, p, null);
  return { project: p, layouts: cont, loads: loads, design: res };
}

/* ---------- flagship ---------- */
console.log('\n== flagship: IFC extension + round-trip ==');
const flag = runProject(data.EXAMPLES[0], { floorUses: ['parking-F', 'dwelling', 'dwelling'], pitchDeg: 22.5 });
const flagIfc = ifc.exportIFC(flag.project, flag.layouts, prefs, { design: flag.design, loads: flag.loads });
eq(countOcc(flagIfc, 'IFCCOLUMN'), 74, 'flagship IFC: 74 IfcColumn');
eq(countOcc(flagIfc, 'IFCBEAM'), 91, 'flagship IFC: 91 IfcBeam');
eq(countOcc(flagIfc, 'IFCSLAB'), 19, 'flagship IFC: 19 IfcSlab (34 panels, 15 ground-bearing, 19 suspended incl. 5 z=3 ceiling slabs; was 14 before the z=3 slab-level fix)');
eq(countOcc(flagIfc, 'IFCFOOTING'), 22, 'flagship IFC: 22 IfcFooting');
eq(countOcc(flagIfc, 'IFCSTAIRFLIGHT'), 6, 'flagship IFC: 6 IfcStairFlight');
eq(countOcc(flagIfc, 'IFCSTAIR('), 3, 'flagship IFC: 3 IfcStair (one per stair group)');
eq(countOcc(flagIfc, 'IFCMEMBER'), 48 * 13, 'flagship IFC: 624 IfcMember (48 trusses x 13 members)');
check(flagIfc.indexOf('IFCREINFORCINGBAR') === -1, 'flagship IFC: no IfcReinforcingBar (must-verify — never promised)');

const flagBack = modelimport.parseIFC(flagIfc, 'flagship.ifc');
eq(flagBack.columns.length, 74, 'flagship IFC round-trip: 74 columns back');
eq(flagBack.beams.length, 91, 'flagship IFC round-trip: 91 beams back');
eq(flagBack.slabs.length, 19, 'flagship IFC round-trip: 19 slabs back (was 14 before the z=3 slab-level fix)');
eq(flagBack.footings.length, 22, 'flagship IFC round-trip: 22 footings back');
eq(flagBack.stairs.length, 6, 'flagship IFC round-trip: 6 stair flights back');
eq(flagBack.trussMembers.length, 48 * 13, 'flagship IFC round-trip: 624 truss members back');
eq(flagBack.unmapped.length, 0, 'flagship IFC round-trip: nothing unmapped');
check(flagBack.stairs.every(function (s) { return s.treads > 0; }), 'flagship IFC round-trip: every flight carries its tread count');
// STAIR ORIENTATION (31 Dec 2026, IFC stair fix): every flight runs
// along +Y and rises — the flight direction (x2−x, y2−y, z2−z) has a
// large +Y component, a Z rise, and ~0 X. Before the fix the 'h'/'v'
// branches were swapped, so every flight was placed 90° off in plan
// (run along X). The flagship's 6 flights are all 'h'/'+y'.
check(flagBack.stairs.every(function (s) {
  var dx = s.x2 - s.x, dy = s.y2 - s.y, dz = s.z2 - s.z;
  return Math.abs(dx) < 0.05 && dy > 0.5 && dz > 0.5 && Math.abs(dy) > Math.abs(dx);
}), 'flagship IFC round-trip: every flight runs along +Y and rises (|dx| < 0.05, dy > 0.5, dz > 0.5 — the 31 Dec 2026 orientation fix)');
check(flagBack.stairs.every(function (s) { return s.z === 0 || s.z === 3 || s.z === 6; }),
  'flagship IFC round-trip: every flight starts at its storey level (z = 0, 3 or 6)');

/* ---------- IFC absolute-Z (31 Dec 2026, Prota IFC fix) ----------
 * The writer used to put the ABSOLUTE elevation into each member's
 * local placement point while nesting it under a storey placement
 * that ALSO carried elev — so a conformant reader (Prota) added the
 * two and every member above ground sat one storey too high (first
 * floor at 6–9 m, second at 12–15 m, truss apex at 17 m), which made
 * Prota create a spurious storey at 21 m and pile the beams onto it.
 * The site's own reader shared the blind spot (it dropped
 * PlacementRelTo), so the round-trip never caught it. These pins
 * resolve the placement chain INDEPENDENTLY from the raw IFC text
 * (not through modelimport) and assert the absolute geometry is the
 * 9 m building: storeys 0/3/6, members at 0–3 / 3–6 / 6–9, truss
 * apex 11.08. */
function ifcAbsZ(text) {
  var ents = {};
  text.split('\n').forEach(function (line) {
    var m = line.match(/^#(\d+)=(IFC[A-Z0-9_]+)\((.*)\);$/);
    if (m) ents[m[1]] = { type: m[2], args: m[3] };
  });
  function sArgs(s) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim() !== '') out.push(cur.trim());
    return out;
  }
  function rid(s) { var m = /#(\d+)/.exec(s || ''); return m ? m[1] : null; }
  function ptOf(id) {
    var e = ents[id];
    if (!e || e.type !== 'IFCCARTESIANPOINT') return null;
    var ns = e.args.replace(/[()]/g, ' ').split(',').map(function (v) { return parseFloat(v); });
    return ns.length >= 3 ? [ns[0], ns[1], ns[2]] : null;
  }
  function absOf(locId) {
    var x = 0, y = 0, z = 0, cur = locId, guard = 0;
    while (cur && ents[cur] && ents[cur].type === 'IFCLOCALPLACEMENT' && guard++ < 10) {
      var a = sArgs(ents[cur].args);
      var rel = ents[rid(a[1])];
      if (rel && rel.type === 'IFCAXIS2PLACEMENT3D') {
        var p = ptOf(rid(sArgs(rel.args)[0]));
        if (p) { x += p[0]; y += p[1]; z += p[2]; }
      }
      cur = rid(a[0]);
    }
    return [x, y, z];
  }
  var storeyName = {};
  Object.keys(ents).forEach(function (id) {
    if (ents[id].type === 'IFCBUILDINGSTOREY') {
      var a = sArgs(ents[id].args);
      storeyName[id] = (a[2] || '').replace(/'/g, '');
    }
  });
  var contained = {};
  Object.keys(ents).forEach(function (id) {
    if (ents[id].type !== 'IFCRELCONTAINEDINSPATIALSTRUCTURE') return;
    var a = sArgs(ents[id].args);
    (a[4].match(/#\d+/g) || []).forEach(function (r) { contained[r.slice(1)] = storeyName[rid(a[5])]; });
  });
  var out = [];
  Object.keys(ents).forEach(function (id) {
    var e = ents[id];
    if (!/^(IFCCOLUMN|IFCBEAM|IFCSLAB|IFCSTAIRFLIGHT|IFCFOOTING|IFCMEMBER)$/.test(e.type)) return;
    var a = sArgs(e.args);
    out.push({ type: e.type, name: (a[2] || '').replace(/'/g, ''), storey: contained[id] || '?', absZ: absOf(rid(a[5]))[2] });
  });
  return out;
}
var absRows = ifcAbsZ(flagIfc);
function absZs(type, storey) {
  return absRows.filter(function (r) { return r.type === type && r.storey === storey; }).map(function (r) { return r.absZ; });
}
function allEqAbs(vals, want, msg) {
  check(vals.length > 0 && vals.every(function (v) { return Math.abs(v - want) < 0.01; }), msg + ' (n=' + vals.length + ', want all ' + want + ')');
}
allEqAbs(absZs('IFCCOLUMN', 'Ground floor'), 0, 'flagship IFC absolute Z: ground columns at 0 m');
allEqAbs(absZs('IFCCOLUMN', 'First floor'), 3, 'flagship IFC absolute Z: first-floor columns at 3 m (not 6 — the doubled-Z bug)');
allEqAbs(absZs('IFCCOLUMN', 'Second floor'), 6, 'flagship IFC absolute Z: second-floor columns at 6 m (not 12)');
allEqAbs(absZs('IFCBEAM', 'Ground floor'), 2.55, 'flagship IFC absolute Z: ground beams at 2.55 m');
allEqAbs(absZs('IFCBEAM', 'First floor'), 5.55, 'flagship IFC absolute Z: first-floor beams at 5.55 m (not 8.55)');
allEqAbs(absZs('IFCBEAM', 'Second floor'), 8.55, 'flagship IFC absolute Z: second-floor beams at 8.55 m (not 14.55)');
allEqAbs(absZs('IFCSLAB', 'Ground floor'), 2.85, 'flagship IFC absolute Z: z=3 ceiling slabs at 2.85 m');
allEqAbs(absZs('IFCSLAB', 'First floor'), 5.85, 'flagship IFC absolute Z: first-floor slabs at 5.85 m');
allEqAbs(absZs('IFCSLAB', 'Second floor'), 8.85, 'flagship IFC absolute Z: second-floor slabs at 8.85 m');
eq(absZs('IFCCOLUMN', 'Ground floor').length, 22, 'flagship IFC absolute Z: 22 ground columns');
eq(absZs('IFCCOLUMN', 'First floor').length, 26, 'flagship IFC absolute Z: 26 first-floor columns');
eq(absZs('IFCCOLUMN', 'Second floor').length, 26, 'flagship IFC absolute Z: 26 second-floor columns');
var maxAbsZ = Math.max.apply(null, absRows.map(function (r) { return r.absZ; }));
check(maxAbsZ <= 11.1, 'flagship IFC absolute Z: no member above 11.1 m (truss apex 11.08; was 17.08 before the fix — the 9 m building, not a 17 m one)');
check(flagBack.columns.filter(function (c) { return c.storey === 0; }).every(function (c) { return c.z0 === 0 && c.z1 === 3; }), 'flagship IFC round-trip (reader): ground columns span z 0–3');
check(flagBack.columns.filter(function (c) { return c.storey === 1; }).every(function (c) { return c.z0 === 3 && c.z1 === 6; }), 'flagship IFC round-trip (reader): first-floor columns span z 3–6 (the reader now resolves the storey offset)');
check(flagBack.columns.filter(function (c) { return c.storey === 2; }).every(function (c) { return c.z0 === 6 && c.z1 === 9; }), 'flagship IFC round-trip (reader): second-floor columns span z 6–9');
check(flagBack.beams.filter(function (b) { return b.storey === 1; }).every(function (b) { return Math.abs(b.z1 - 5.55) < 0.01; }), 'flagship IFC round-trip (reader): first-floor beams at z 5.55');
check(Math.max.apply(null, flagBack.trussMembers.map(function (t) { return Math.max(t.z1, t.z2); })) <= 11.1, 'flagship IFC round-trip (reader): truss apex at most 11.1 m');

/* ---------- IFC solid Position (31 Dec 2026, geometry-doubling fix) ----------
 * The writer used to reuse the SAME IFCAXIS2PLACEMENT3D for the swept
 * solid's Position and for the ObjectPlacement's RelativePlacement, so
 * a conformant reader (Prota) added the offset twice and every
 * member's geometry sat at 2x its position — beams at Z 5.10/8.10/
 * 11.10 instead of 2.55/5.55/8.55 (90 of 91 piled onto the top
 * storey), slabs a storey up (5 on St: 2, 14 on St: 3), stair
 * flights outside the building footprint (Prota showed no stairs),
 * the 3D scattered. The solid's Position is in the PRODUCT's local
 * system (origin at the ObjectPlacement point), so it must be
 * (0,0,0). These pins resolve the FULL geometry position
 * (ObjectPlacement absolute + solid Position) independently from the
 * raw IFC text and assert it equals the intended position. The
 * site's own reader ignores the solid Position, so its round-trip
 * never caught this — hence the independent pins. */
function ifcSolidGeometry(text) {
  var ents = {};
  text.split('\n').forEach(function (line) {
    var m = line.match(/^#(\d+)=(IFC[A-Z0-9_]+)\((.*)\);$/);
    if (m) ents[m[1]] = { type: m[2], args: m[3] };
  });
  function sArgs(s) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim() !== '') out.push(cur.trim());
    return out;
  }
  function rid(s) { var m = /#(\d+)/.exec(s || ''); return m ? m[1] : null; }
  function ptOf(id) {
    var e = ents[id];
    if (!e || e.type !== 'IFCCARTESIANPOINT') return null;
    var ns = e.args.replace(/[()]/g, ' ').split(',').map(function (v) { return parseFloat(v); });
    return ns.length >= 3 ? [ns[0], ns[1], ns[2]] : null;
  }
  function absOf(locId) {
    var x = 0, y = 0, z = 0, cur = locId, guard = 0;
    while (cur && ents[cur] && ents[cur].type === 'IFCLOCALPLACEMENT' && guard++ < 10) {
      var a = sArgs(ents[cur].args);
      var rel = ents[rid(a[1])];
      if (rel && rel.type === 'IFCAXIS2PLACEMENT3D') {
        var p = ptOf(rid(sArgs(rel.args)[0]));
        if (p) { x += p[0]; y += p[1]; z += p[2]; }
      }
      cur = rid(a[0]);
    }
    return [x, y, z];
  }
  function solidPosOf(productId) {
    var a = sArgs(ents[productId].args);
    var repId = rid(a[6]);
    if (!repId || !ents[repId]) return null;
    var ra = sArgs(ents[repId].args);
    var reps = (ra[2].match(/#\d+/g) || []).map(function (s) { return s.slice(1); });
    for (var i = 0; i < reps.length; i++) {
      var sa = sArgs(ents[reps[i]].args);
      var items = (sa[3].match(/#\d+/g) || []).map(function (s) { return s.slice(1); });
      for (var j = 0; j < items.length; j++) {
        var e = ents[items[j]];
        if (!e || e.type !== 'IFCEXTRUDEDAREASOLID') continue;
        var ea = sArgs(e.args);
        var posId = rid(ea[1]);
        if (!posId || !ents[posId]) return null;
        return ptOf(rid(sArgs(ents[posId].args)[0]));
      }
    }
    return null;
  }
  var out = [];
  Object.keys(ents).forEach(function (id) {
    var e = ents[id];
    if (!/^(IFCCOLUMN|IFCBEAM|IFCSLAB|IFCSTAIRFLIGHT|IFCFOOTING|IFCMEMBER)$/.test(e.type)) return;
    var a = sArgs(e.args);
    var abs = absOf(rid(a[5]));
    var sp = solidPosOf(id);
    out.push({ type: e.type, name: (a[2] || '').replace(/'/g, ''), abs: abs, solidPos: sp,
      geom: sp ? [abs[0] + sp[0], abs[1] + sp[1], abs[2] + sp[2]] : null });
  });
  return out;
}
var geomRows = ifcSolidGeometry(flagIfc);
check(geomRows.length === 836, 'flagship IFC solid Position: 836 members carry a swept solid (74 cols + 91 beams + 19 slabs + 6 flights + 22 footings + 624 truss)');
check(geomRows.every(function (r) { return r.solidPos && Math.abs(r.solidPos[0]) < 1e-9 && Math.abs(r.solidPos[1]) < 1e-9 && Math.abs(r.solidPos[2]) < 1e-9; }),
  'flagship IFC solid Position: every swept solid Position is (0,0,0) — product-local origin, not the storey-relative point (the doubling bug)');
check(geomRows.every(function (r) { return r.geom && Math.abs(r.geom[2] - r.abs[2]) < 1e-9; }),
  'flagship IFC solid Position: geometry Z equals placement Z for every member (no doubling — beams at 2.55/5.55/8.55, not 5.10/8.10/11.10)');
var gB1 = geomRows.find(function (r) { return r.type === 'IFCBEAM' && r.name === 'B1' && Math.abs(r.abs[2] - 2.55) < 0.01; });
check(gB1 && Math.abs(gB1.geom[0] - 5.55) < 0.01 && Math.abs(gB1.geom[1] - 4.95) < 0.01 && Math.abs(gB1.geom[2] - 2.55) < 0.01,
  'flagship IFC solid Position: ground beam B1 geometry at (5.55, 4.95, 2.55) — not doubled to (11.10, 9.90, 5.10)');
var gStair = geomRows.find(function (r) { return r.type === 'IFCSTAIRFLIGHT' && r.name === 'ST1-F1'; });
check(gStair && Math.abs(gStair.geom[0] - 19.95) < 0.01 && Math.abs(gStair.geom[1] - 6.3) < 0.01 && Math.abs(gStair.geom[2] - 0) < 0.01,
  'flagship IFC solid Position: stair flight ST1-F1 geometry at (19.95, 6.3, 0) — inside the stairwell, not doubled to (39.90, 12.60, 0) outside it (was 19.84, 10.98 before the 2026-12-31 stair-geometry correction)');
check(geomRows.every(function (r) { return r.geom && r.geom[0] >= 4.0 && r.geom[0] <= 34.0 && r.geom[1] >= 3.5 && r.geom[1] <= 16.5; }),
  'flagship IFC solid Position: every member geometry sits inside the building envelope (x 4.0–34.0, y 3.5–16.5 — footing pad corners reach x 4.83 / y 4.08, just outside the column grid) — nothing placed outside it by doubling');
check(Math.max.apply(null, geomRows.map(function (r) { return r.geom[2]; })) <= 11.1,
  'flagship IFC solid Position: no geometry above 11.1 m (truss apex 11.08)');

console.log('\n== flagship: per-floor IFC containment ==');
[0, 1, 2].forEach(function (fi) {
  var fIfc = ifc.exportIFC(flag.project, flag.layouts, prefs, { design: flag.design, loads: flag.loads, floorIndex: fi });
  var want = [[22, 27, 5, 22, 2, 0], [26, 32, 7, 0, 2, 0], [26, 32, 7, 0, 2, 624]][fi]; // floor 0 slabs 0 -> 5 (the z=3 ceiling panels, 31 Dec 2026)
  eq(countOcc(fIfc, 'IFCCOLUMN'), want[0], 'floor ' + fi + ' IFC: ' + want[0] + ' columns (exactly that floor)');
  eq(countOcc(fIfc, 'IFCBEAM'), want[1], 'floor ' + fi + ' IFC: ' + want[1] + ' beams (exactly that floor)');
  eq(countOcc(fIfc, 'IFCSLAB'), want[2], 'floor ' + fi + ' IFC: ' + want[2] + ' slabs (exactly that floor)');
  eq(countOcc(fIfc, 'IFCFOOTING'), want[3], 'floor ' + fi + ' IFC: ' + want[3] + ' footings (ground floor only)');
  eq(countOcc(fIfc, 'IFCSTAIRFLIGHT'), want[4], 'floor ' + fi + ' IFC: ' + want[4] + ' stair flights (exactly that floor)');
  eq(countOcc(fIfc, 'IFCMEMBER'), want[5], 'floor ' + fi + ' IFC: ' + want[5] + ' truss members (top floor only)');
  var back = modelimport.parseIFC(fIfc, 'floor' + fi + '.ifc');
  eq(back.columns.length, want[0], 'floor ' + fi + ' IFC re-import: ' + want[0] + ' columns');
  eq(back.beams.length, want[1], 'floor ' + fi + ' IFC re-import: ' + want[1] + ' beams');
});

console.log('\n== flagship: SAF .xlsx ==');
const flagSaf = saf.buildSAF(flag.project, flag.layouts, flag.loads, flag.design, { prefs: prefs });
check(flagSaf.bytes instanceof Uint8Array && flagSaf.bytes.length > 1000, 'flagship SAF: non-trivial .xlsx bytes produced');
const flagXlsx = xlsx.parseWorkbook(flagSaf.bytes, inflateRawSync);
// Shared strings, not inlineStr: ProtaStructure's SAF reader only
// resolves shared strings — the inlineStr file imported blank there
// (31 Dec 2026, verified with the xlsxwriter test file).
var flagEntries = xlsx.readZipEntries(flagSaf.bytes, inflateRawSync);
var td = new TextDecoder();
check(!!flagEntries['xl/sharedStrings.xml'], 'flagship SAF: xl/sharedStrings.xml is present (ProtaStructure only resolves shared strings)');
check(td.decode(flagEntries['[Content_Types].xml']).indexOf('sharedStrings') !== -1, 'flagship SAF: [Content_Types].xml declares the sharedStrings part');
check(td.decode(flagEntries['xl/_rels/workbook.xml.rels']).indexOf('sharedStrings') !== -1, 'flagship SAF: workbook.xml.rels links the sharedStrings part');
var flagSheetXml = Object.keys(flagEntries).filter(function (k) { return k.indexOf('xl/worksheets/sheet') === 0; }).map(function (k) { return td.decode(flagEntries[k]); }).join('');
check(flagSheetXml.indexOf('inlineStr') === -1, 'flagship SAF: no inlineStr in any sheet (ProtaStructure imports inlineStr files blank)');
check(flagSheetXml.indexOf('t="s"') !== -1, 'flagship SAF: string cells carry t="s" (shared strings)');
check(td.decode(flagEntries['xl/sharedStrings.xml']).indexOf('<t>Begin node</t>') !== -1, 'flagship SAF: sharedStrings.xml holds the header strings (e.g. Begin node)');
['Project', 'Model', 'StructuralMaterial', 'StructuralCrossSection', 'StructuralPointConnection', 'StructuralCurveMember', 'StructuralSurfaceMember', 'StructuralStorey', 'StructuralPointSupport'].forEach(function (s) {
  check(Array.isArray(flagXlsx.sheets[s]) && flagXlsx.sheets[s].length > 0, 'flagship SAF: sheet "' + s + '" present with rows');
});
eq(Object.keys(flagXlsx.sheets).length, 9, 'flagship SAF: exactly the 9 SAF sheets, no extra sheet (ProtaStructure reads every sheet — a non-SAF sheet broke its import on 31 Dec 2026 with "Cannot find column 1")');
check(!flagXlsx.sheets['A2S Notes'], 'flagship SAF: no A2S Notes sheet in the file (notes live on the Export page and in the report)');
Object.keys(flagXlsx.sheets).forEach(function (s) {
  var headerCols = flagXlsx.sheets[s][0].length;
  check(headerCols >= 2 && flagXlsx.sheets[s].every(function (r) { return r.length === headerCols; }), 'flagship SAF: sheet "' + s + '" every row carries the header column count (' + headerCols + ')');
});
// Headers pinned verbatim to the official SAF example house file
// (SAF_example_HOUSE_metric_ZYX_210.xlsx) — the 31 Dec 2026 blank
// ProtaStructure import was caused by wrong/missing required columns.
eq(flagXlsx.sheets['StructuralMaterial'][0].join('|'), 'Name|Type|Subtype|Quality|Unit mass [kg/m3]|E modulus [MPa]|G modulus [MPa]|Poisson coefficient|Thermal expansion [1/K]|Design properties|Id', 'flagship SAF: material header is the official example header (11 cols)');
eq(flagXlsx.sheets['StructuralCrossSection'][0].join('|'), 'Name|Material|Cross-section Type|Shape|Parameters [mm]|Profile|Form code|Description ID of the profile|A [m2]|Iy [m4]|Iz [m4]|It [m4]|Iw [m6]|Wply [m3]|Wplz [m3]|Id', 'flagship SAF: cross-section header is the official example header (16 cols)');
eq(flagXlsx.sheets['StructuralPointConnection'][0].join('|'), 'Name|Coordinate X [m]|Coordinate Y [m]|Coordinate Z [m]|Id', 'flagship SAF: node sheet header is the official example header (5 cols)');
eq(flagXlsx.sheets['StructuralCurveMember'][0].join('|'), 'Name|Type|Cross section|Arbitrary definition|Nodes|Segments|Begin node|End node|Internal nodes|Length [m]|Geometrical shape|LCS|LCS Rotation [deg]|Coordinate X [m]|Coordinate Y [m]|Coordinate Z [m]|System line|Structural Y Eccentricity of Beg Node [mm]|Structural Y Eccentricity of End Node [mm]|Structural Z Eccentricity of Beg Node [mm]|Structural Z Eccentricity of End Node [mm]|Analysis Y Eccentricity of Beg Node [mm]|Analysis Y Eccentricity of End Node [mm]|Analysis Z Eccentricity of Beg Node [mm]|Analysis Z Eccentricity of End Node [mm]|Layer|Behaviour in analysis|Color|Parent ID|Id', 'flagship SAF: curve member header is the official example header (30 cols, incl. the 6 required columns the old 13-col header lacked)');
eq(flagXlsx.sheets['StructuralSurfaceMember'][0].join('|'), 'Name|Type|Material|Thickness type|Thickness [mm]|System plane at|Nodes|Internal nodes|Edges|Area [m2]|Layer|LCS Type|Coordinate X [m]|Coordinate Y [m]|Coordinate Z [m]|LCS Rotation [deg]|Structural Z Eccentricity [mm]|Analysis Z Eccentricity [mm]|Shape|Behavior in analysis|Color|Parent ID|Id', 'flagship SAF: surface member header is the official example header (23 cols)');
eq(flagXlsx.sheets['StructuralPointSupport'][0].join('|'), 'Name|Type|Node|ux|uy|uz|fix|fiy|fiz|Stiffness X [MN/m]|Stiffness Y [MN/m]|Stiffness Z [MN/m]|Stiffness Fix [MNm/rad]|Stiffness Fiy [MNm/rad]|Stiffness Fiz [MNm/rad]|Id', 'flagship SAF: support header is the official example header (16 cols)');
eq(flagXlsx.sheets['StructuralStorey'][0].join('|'), 'Name|Height level [m]|Id', 'flagship SAF: storey sheet header is the official example header');
// Project + Model rows.
eq(flagXlsx.sheets['Project'].length, 11, 'flagship SAF: Project sheet has 11 rows');
check(flagXlsx.sheets['Project'].some(function (r) { return r[0] === 'Name' && r[1] === flag.project.name; }), 'flagship SAF: Project Name is the project name');
eq(flagXlsx.sheets['Model'].length, 20, 'flagship SAF: Model sheet has 20 rows');
eq(flagXlsx.sheets['Model'].filter(function (r) { return r[0] === 'SAF Version'; })[0][1], '2.0.0', 'flagship SAF: Model sheet says SAF Version 2.0.0 (ProtaStructure importer is labelled 2.0.0; headers identical in 2.0.0/2.1.0)');
// SAF version picker (Export page): 2.1.0 declares 2.1.0, an unknown
// version falls back to 2.0.0, and the two files are identical except
// the Model SAF Version row.
var saf210 = saf.buildSAF(flag.project, flag.layouts, flag.loads, flag.design, { prefs: prefs, safVersion: '2.1.0' });
var wb210 = xlsx.parseWorkbook(saf210.bytes, inflateRawSync);
eq(wb210.sheets['Model'].filter(function (r) { return r[0] === 'SAF Version'; })[0][1], '2.1.0', 'flagship SAF: safVersion 2.1.0 declares SAF Version 2.1.0');
var safBad = saf.buildSAF(flag.project, flag.layouts, flag.loads, flag.design, { prefs: prefs, safVersion: '3.0.0' });
var wbBad = xlsx.parseWorkbook(safBad.bytes, inflateRawSync);
eq(wbBad.sheets['Model'].filter(function (r) { return r[0] === 'SAF Version'; })[0][1], '2.0.0', 'flagship SAF: unknown safVersion falls back to 2.0.0');
var onlyVersionDiffers = true;
Object.keys(flagXlsx.sheets).forEach(function (s) {
  var a = flagXlsx.sheets[s], b = wb210.sheets[s];
  if (a.length !== b.length) { onlyVersionDiffers = false; return; }
  a.forEach(function (row, i) {
    if (s === 'Model' && row[0] === 'SAF Version') return;
    if (JSON.stringify(row) !== JSON.stringify(b[i])) onlyVersionDiffers = false;
  });
});
check(onlyVersionDiffers, 'flagship SAF: 2.0.0 and 2.1.0 files are identical except the Model SAF Version row');
check(flagXlsx.sheets['Model'].some(function (r) { return r[0] === 'LCS of cross-section' && r[1] === 'ZYX'; }), 'flagship SAF: Model sheet LCS of cross-section is ZYX');
check(flagXlsx.sheets['Model'].some(function (r) { return r[0] === 'National code' && r[1] === 'EC-Standard-EN'; }), 'flagship SAF: Model sheet National code is EC-Standard-EN (official example value)');
check(flagXlsx.sheets['Model'].some(function (r) { return r[0] === 'Source application' && r[1] === 'Arch2Struct'; }), 'flagship SAF: Model sheet Source application is Arch2Struct');
// Project + Model rows are the official example rows in the example order.
eq(flagXlsx.sheets['Project'].map(function (r) { return r[0]; }).join('|'), 'Name|Description|Project nr|Created|Last update|Project type|Project kind|Building type|Status|Location|Id', 'flagship SAF: Project rows are the official example rows in the example order (incl. Created/Last update)');
eq(flagXlsx.sheets['Model'].map(function (r) { return r[0]; }).join('|'), 'Name|Description|Discipline|Level of detail|Status|Owner|Revision number|Created|Last update|Source type|Source application|SAF Version|Source company|Global coordinate system|LCS of cross-section|System of units|National code|Ignored objects|Ignored groups|Id', 'flagship SAF: Model rows are the official example rows in the example order (incl. Status/Owner/Revision/Created/Last update)');
// Curve LCS capitalisation matches the spec enum (official example), not lowercase.
check(flagXlsx.sheets['StructuralCurveMember'].slice(1).every(function (r) { return (r[1] === 'Column' && r[11] === 'Y by vector') || ((r[1] === 'Beam' || r[1] === 'TrussChord' || r[1] === 'TrussDiagonal') && r[11] === 'Z by vector'); }), 'flagship SAF: curve member LCS is Y by vector (columns) / Z by vector (beams, truss)');
// Material value types match the official example: thermal expansion is a
// number, G modulus is filled (timber G is the EN 338 Gmean).
check(flagXlsx.sheets['StructuralMaterial'].slice(1).every(function (r) { return typeof r[8] === 'number' && r[8] === 0.00001; }), 'flagship SAF: every material thermal expansion is the number 1e-05 (official example type), not the string "1e-05"');
check(flagXlsx.sheets['StructuralMaterial'].slice(1).every(function (r) { return typeof r[6] === 'number' && r[6] > 0; }), 'flagship SAF: every material G modulus is a filled number (timber G is the EN 338 Gmean, not empty)');
check(flagXlsx.sheets['StructuralMaterial'].some(function (r) { return r[0] === 'TIMBER-TR26' && r[6] === 690; }), 'flagship SAF: TIMBER-TR26 G modulus is 690 (EN 338 Gmean)');
// Required columns present on every curve member (the blank-import cause).
check(flagXlsx.sheets['StructuralCurveMember'].slice(1).every(function (r) { return r[16] === 'Centre' && (r[26] === 'Standard' || r[26] === 'Axial force only'); }), 'flagship SAF: every curve member has System line Centre and Behaviour Standard (frame) or Axial force only (truss)');
check(flagXlsx.sheets['StructuralCurveMember'].slice(1).every(function (r) { var ns = r[4].split(';'); return r[6] === ns[0] && r[7] === ns[ns.length - 1]; }), 'flagship SAF: every curve member Begin node = first node, End node = last node');
check(flagXlsx.sheets['StructuralCurveMember'].slice(1).every(function (r) { return r[4].indexOf(' ') === -1; }), 'flagship SAF: curve member node lists use ";" with no space (official example format)');
check(flagXlsx.sheets['StructuralSurfaceMember'].slice(1).every(function (r) { return r[6].indexOf(' ') === -1 && r[8].indexOf(' ') === -1; }), 'flagship SAF: surface member node/edge lists use ";" with no space');
check(flagXlsx.sheets['StructuralSurfaceMember'].slice(1).every(function (r) { return r[11] === 'X by vector' && r[18] === 'Flat' && r[19] === 'Isotropic'; }), 'flagship SAF: every surface member is LCS Type X by vector, Shape Flat, Behavior Isotropic');
// Cross-section rows: Parameters 'H;B', A/Iy/Iz empty (official example).
check(flagXlsx.sheets['StructuralCrossSection'].slice(1).every(function (r) { return /^\d+;\d+$/.test(String(r[4])) && r[8] === '' && r[9] === '' && r[10] === ''; }), 'flagship SAF: every cross-section has Parameters H;B and empty A/Iy/Iz');
// Id column: every row of every object sheet carries a deterministic v4 UUID.
['StructuralMaterial', 'StructuralCrossSection', 'StructuralPointConnection', 'StructuralCurveMember', 'StructuralSurfaceMember', 'StructuralStorey', 'StructuralPointSupport'].forEach(function (s) {
  check(flagXlsx.sheets[s].slice(1).every(function (r) { return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(String(r[r.length - 1])); }), 'flagship SAF: every row of ' + s + ' carries a deterministic v4 UUID Id');
});
check(flagXlsx.sheets['Model'].some(function (r) { return r[0] === 'Id' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(String(r[1])); }), 'flagship SAF: Model sheet Id is a deterministic v4 UUID');
check(flagXlsx.sheets['Project'].some(function (r) { return r[0] === 'Id' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(String(r[1])); }), 'flagship SAF: Project sheet Id is a deterministic v4 UUID');
// Storey sheet: one row per floor, ground at 0.
eq(flagXlsx.sheets['StructuralStorey'].length, 4, 'flagship SAF: StructuralStorey has header + 3 floors');
eq(flagXlsx.sheets['StructuralStorey'].slice(1).map(function (r) { return r[0] + '@' + r[1]; }).join(','), 'Ground floor@0,First floor@3,Second floor@6', 'flagship SAF: storey names and height levels are Ground/First/Second floor at 0/3/6 m');
// Counts unchanged by the format fix.
eq(flagXlsx.sheets['StructuralCurveMember'].length, 1 + 74 + 91 + 624, 'flagship SAF: StructuralCurveMember has header + 789 members');
eq(flagXlsx.sheets['StructuralSurfaceMember'].length, 1 + 19, 'flagship SAF: StructuralSurfaceMember has header + 19 slabs (was header + 14 before the z=3 slab-level fix — the 5 ceiling slabs are surface members)');
eq(flagXlsx.sheets['StructuralPointSupport'].length, 1 + 22, 'flagship SAF: StructuralPointSupport has header + 22 supports');
eq(flagXlsx.sheets['StructuralPointSupport'].slice(1).filter(function (r) { return r[3] === 'Rigid' && r[4] === 'Rigid' && r[5] === 'Rigid'; }).length, 22, 'flagship SAF: all 22 supports are Rigid in ux/uy/uz');
check(flagSaf.omitted.join(' ').indexOf('RelConnectsStructuralMember') !== -1, 'flagship SAF: RelConnectsStructuralMember omission is stated');
check(flagSaf.omitted.join(' ').indexOf('Loads') !== -1, 'flagship SAF: loads omission is stated');
eq(flagSaf.mustVerify.length, 1, 'flagship SAF: must-verify list is now only the concrete E value (headers verified against the official example)');
check(flagSaf.mustVerify[0].indexOf('Concrete modulus E') === 0, 'flagship SAF: the remaining must-verify item is the concrete E value');

console.log('\n== flagship: SAF round-trip (import) ==');
const flagSafBack = modelimport.parseSAF(flagSaf.bytes, inflateRawSync, 'flagship.saf.xlsx');
eq(flagSafBack.columns.length, 74, 'flagship SAF round-trip: 74 columns back');
eq(flagSafBack.beams.length, 91, 'flagship SAF round-trip: 91 beams back');
eq(flagSafBack.slabs.length, 19, 'flagship SAF round-trip: 19 slabs back (was 14 before the z=3 slab-level fix)');
eq(flagSafBack.trussMembers.length, 48 * 13, 'flagship SAF round-trip: 624 truss members back');
eq(flagSafBack.unmapped.length, 0, 'flagship SAF round-trip: nothing unmapped');
eq(flagSafBack.storeys.length, 3, 'flagship SAF round-trip: 3 storeys derived from node elevations');

console.log('\n== flagship: per-floor SAF + DXF containment ==');
[0, 1, 2].forEach(function (fi) {
  var fSaf = saf.buildSAF(flag.project, flag.layouts, flag.loads, flag.design, { prefs: prefs, floorIndex: fi });
  var fWb = xlsx.parseWorkbook(fSaf.bytes, inflateRawSync);
  var wantCurve = [22 + 27, 26 + 32, 26 + 32 + 624][fi];
  eq(fWb.sheets['StructuralCurveMember'].length, 1 + wantCurve, 'floor ' + fi + ' SAF: ' + wantCurve + ' curve members (exactly that floor)');
  eq(fWb.sheets['StructuralSurfaceMember'].length, 1 + [5, 7, 7][fi], 'floor ' + fi + ' SAF: ' + [5, 7, 7][fi] + ' surface members (floor 0: 0 -> 5, the z=3 ceiling panels)');
  eq(fWb.sheets['StructuralPointSupport'].length, 1 + (fi === 0 ? 22 : 0), 'floor ' + fi + ' SAF: supports only on the ground floor');
  var fDxf = dxfexport.exportProtaDXF(flag.project, flag.layouts, prefs, { floorIndex: fi });
  var colPolys = (fDxf.match(/LWPOLYLINE\n  8\nCOLUMNS/g) || []).length;
  eq(colPolys, [22, 26, 26][fi], 'floor ' + fi + ' Prota DXF: ' + [22, 26, 26][fi] + ' column rectangles (exactly that floor)');
  check(fDxf.indexOf('BEAMS-REF') !== -1, 'floor ' + fi + ' Prota DXF: BEAMS-REF layer present (reference only)');
});
var drawDxf = dxfexport.exportDrawingDXF(flag.project, flag.layouts, prefs, { design: flag.design });
eq((drawDxf.match(/LWPOLYLINE\n  8\nFOOTINGS/g) || []).length, 22, 'whole drawing DXF: 22 footing outlines on the FOOTINGS layer');

console.log('\n== flagship: report JSON ==');
const flagRep = reportMod.buildReport(flag.project, flag.layouts, flag.loads, flag.design, null);
eq(flagRep.scope, 'whole-project', 'flagship report: whole-project scope');
eq(flagRep.verdict, 'fail', 'flagship report: verdict fail (stairs fail on geometry at H = 3000 mm)');
approx(flagRep.totals.serviceTotal.value, 3771.771, 0.01, 'flagship report: footing service total 3,771.771 kN (traced; was 3,866.197 before the 2026-12-31 stair-geometry correction; was 3,592.881 before the z=3 slab-level fix)');
approx(flagRep.totals.ultimateReducedTotal.value, 5316.62, 0.01, 'flagship report: footing ultimate (reduced) 5,316.620 kN (traced; was 5,442.180 before the stair-geometry correction; was 5,049.510 before the z=3 slab-level fix)');
check(reportMod.isTraced(flagRep.totals.serviceTotal), 'flagship report: footing service total is a traced value');
eq(reportMod.walkTraced(flagRep).length, 0, 'flagship report: every number traced (no bare numbers)');
eq(flagRep.unresolved.transfers.length, 19, 'flagship report: 19 unresolved transfer points');
check(flagRep.unresolved.transfers.every(function (t) { return reportMod.isTraced(t.serviceLoad) && reportMod.isTraced(t.ultimateLoad) && reportMod.isTraced(t.ultimateReducedLoad); }), 'flagship report: every transfer point carries traced service/ultimate/reduced loads (not null)');
// Cross-check the per-point loads against the design points (plain
// numbers there): the first unresolved transfer's service/ultimate/
// reduced loads must match the design point with the same source,
// and the sums must equal the totals.
var t0 = flagRep.unresolved.transfers[0];
var p0 = flag.design.transferProposal.points.find(function (p) { return p.source === flag.loads.unresolved.transfers[0].source; });
check(!!p0, 'flagship report: first transfer point matches a design point by source');
approx(t0.serviceLoad.value, p0.serviceN, 0.01, 'flagship report: first transfer point service load matches the design point');
approx(t0.ultimateLoad.value, p0.ultN, 0.01, 'flagship report: first transfer point ultimate load matches the design point');
approx(t0.ultimateReducedLoad.value, p0.ultNRed, 0.01, 'flagship report: first transfer point reduced ultimate matches the design point');
approx(flagRep.unresolved.transfers.reduce(function (s, t) { return s + t.serviceLoad.value; }, 0), 4471.564, 0.01, 'flagship report: the 19 per-point service loads sum to the transfer total (was 4,565.989 before the stair-geometry correction; was 4,880.498 before the z=3 slab-level fix)');
approx(flagRep.unresolved.transfers.reduce(function (s, t) { return s + t.ultimateReducedLoad.value; }, 0), 6316.8, 0.01, 'flagship report: the 19 per-point reduced ultimates sum to 6,316.80 kN (was 6,448.27 before the stair-geometry correction; was 6,867.743 before the z=3 slab-level fix)');
check(flagRep.transferProposal.points.every(function (p) { return reportMod.isTraced(p.serviceLoad); }), 'flagship report: transfer-proposal points carry traced loads too');
check(flagRep.footingTotalsAfterProposal && flagRep.footingTotalsAfterProposal.serviceTotal.value === 3771.771, 'flagship report: footing totals after proposal present (nothing accepted yet, so equal to before; was 3,866.197 before the stair-geometry correction; was 3,592.881 before the z=3 slab-level fix)');
// NOTE (Phase G, 2026-12-31): the handoff figure for the unresolved
// transfer total was 4,874.528 kN, but the live engine computes
// 4,880.498 kN with the canonical settings (verify-analysis.mjs pins
// only "> 4000 kN", so no suite ever asserted the 4,874.528). The
// stair load (157.021) and both footing totals reproduce exactly, so
// the 4,874.528 was stale, not the engine. Asserted here against the
// live value, cross-checked against loads.totals below. The stair
// load is now 157.021 (was 144.119 before the stair-geometry
// correction).
approx(flagRep.unresolved.transferLoadTotal.value, 4471.564, 0.01, 'flagship report: unresolved transfer load 4,471.564 kN (traced; was 4,565.989 before the stair-geometry correction; was 4,880.498 before the z=3 slab-level fix)');
approx(flagRep.unresolved.transferLoadTotal.value, flag.loads.totals.unresolvedTransfer.value, 0.001, 'flagship report: transfer total matches the loads object it came from');
approx(flagRep.unresolved.stairLoadTotal.value, 157.021, 0.01, 'flagship report: unresolved stair load 157.021 kN (traced; was 144.119 before the stair-geometry correction)');
check(flagRep.mustVerify.some(function (m) { return m.key === 'corner125'; }), 'flagship report: must-verify includes the Phase D corner-pressure item');
check(flagRep.mustVerify.some(function (m) { return m.key === 'bs5268Withdrawn'; }), 'flagship report: must-verify includes the BS 5268-2 withdrawal');
check(flagRep.assumptions.some(function (a) { return a.item === 'Allowable bearing pressure' && a.value.indexOf('150') !== -1 && !a.assumed; }), 'flagship report: bearing pressure 150 kN/m² from a soil report (not ASSUMED)');
check(flagRep.assumptions.some(function (a) { return a.item === 'Basic wind speed' && a.value.indexOf('33') !== -1; }), 'flagship report: wind speed 33 m/s recorded with its source');
// H3 re-pin, 31 Dec 2026: was 7 phases — Phase H3 adds 'Foundations (H3)'
// and 'Lateral (H3)' after Footings, so the flagship report now has 9.
check(flagRep.phases.length === 9, 'flagship report: 9 phases (Loads → Roof, incl. Foundations (H3) + Lateral (H3))');
check(flagRep.phases.some(function (ph) { return ph.phase === 'Foundations (H3)'; }), 'flagship report: Foundations (H3) phase is present');
check(flagRep.phases.some(function (ph) { return ph.phase === 'Lateral (H3)'; }), 'flagship report: Lateral (H3) phase is present');
const flagRepF1 = reportMod.buildReport(flag.project, flag.layouts, flag.loads, flag.design, { floorIndex: 1 });
eq(flagRepF1.scope, 'floor', 'per-floor report: scope floor');
eq(flagRepF1.members.beams.length, 32, 'per-floor report (first floor): 32 beams');
eq(flagRepF1.members.columns.length, 26, 'per-floor report (first floor): 26 columns');
eq(flagRepF1.members.slabs.length, 7, 'per-floor report (first floor): 7 slabs');
eq(flagRep.unresolved.rooms.length, 14, 'flagship report: 14 unresolved rooms listed (1 Jan 2027, plan-drawing fix — the stairwell room on each upper floor plus the six south-band rooms per upper floor: Kitchen, Dining, Terrace ×2 — no beam-closed slab panel covers them yet), not counted as slab members');
check(flagRep.unresolved.rooms.every(function (r) { return r.floorIndex != null; }), 'flagship report: every unresolved room carries its floor');
eq(reportMod.walkTraced(flagRepF1).length, 0, 'per-floor report: every number traced');
// Bare-number form (the live call sites pass floorIdx straight
// through): must return exactly the per-floor report, not the whole
// project — a bare number used to read as null (fixed 31 Dec 2026).
const flagRepF1bare = reportMod.buildReport(flag.project, flag.layouts, flag.loads, flag.design, 1);
eq(flagRepF1bare.scope, 'floor', 'per-floor report (bare number): scope floor');
eq(JSON.stringify(flagRepF1bare.members), JSON.stringify(flagRepF1.members), 'per-floor report (bare number): same members as the object form');
eq(JSON.stringify(flagRepF1bare.phases), JSON.stringify(flagRepF1.phases), 'per-floor report (bare number): same phase summaries as the object form');
const flagRepF0bare = reportMod.buildReport(flag.project, flag.layouts, flag.loads, flag.design, 0);
eq(flagRepF0bare.scope, 'floor', 'per-floor report (bare 0): scope floor');
eq(flagRepF0bare.members.columns.length, 22, 'per-floor report (bare 0): ground floor 22 columns, not the whole project');

/* ---------- samples ---------- */
console.log('\n== samples: IFC + SAF + report ==');
const SAMPLES = ['bungalow', 'alagbaka', 'duplex', 'terrace', 'lshape', 'hall'];
SAMPLES.forEach(function (name) {
  var ex = data.EXAMPLES.find(function (e) { return e.id === name; });
  if (!ex) { failures.push('sample missing: ' + name); console.log('  FAIL  sample missing: ' + name); return; }
  var run = runProject(ex, { pitchDeg: 30 });
  var text = ifc.exportIFC(run.project, run.layouts, prefs, { design: run.design, loads: run.loads });
  var back = modelimport.parseIFC(text, name + '.ifc');
  var nCol = run.layouts.reduce(function (s, l) { return s + l.columns.length; }, 0);
  var nBeam = run.layouts.reduce(function (s, l) { return s + l.beams.length; }, 0);
  eq(back.columns.length, nCol, name + ': IFC round-trip columns ' + nCol);
  eq(back.beams.length, nBeam, name + ': IFC round-trip beams ' + nBeam);
  eq(back.unmapped.length, 0, name + ': IFC round-trip nothing unmapped');
  var s = saf.buildSAF(run.project, run.layouts, run.loads, run.design, { prefs: prefs });
  var wb = xlsx.parseWorkbook(s.bytes, inflateRawSync);
  check(wb.sheets['StructuralCurveMember'].length > 1, name + ': SAF has curve members');
  var rep = reportMod.buildReport(run.project, run.layouts, run.loads, run.design, null);
  eq(reportMod.walkTraced(rep).length, 0, name + ': report JSON fully traced');
  // Single-floor projects show whole-project only: per-floor == whole.
  if (run.layouts.length === 1) {
    var one = saf.buildSAF(run.project, run.layouts, run.loads, run.design, { prefs: prefs, floorIndex: 0 });
    eq(one.counts.columns, s.counts.columns, name + ' (single floor): per-floor SAF == whole SAF');
  }
});

/* ---------- import: hand-built Prota-style IFC with defects ---------- */
console.log('\n== import: sample IFC with a duplicate column + zero-length beam ==');
function buildSampleIFC() {
  // Minimal valid IFC2x3: one storey, 2 columns, 1 beam, 1 duplicate
  // column, 1 zero-length beam. Entities are built with the same
  // shapes the site's own exporter writes, so the parser is tested
  // against the format it claims to read.
  var lines = [];
  var next = 1;
  function ent(body) { var id = next++; lines.push('#' + id + '=' + body + ';'); return id; }
  function pt(x, y, z) { return ent('IFCCARTESIANPOINT((' + x + ',' + y + ',' + z + '))'); }
  function dir(x, y, z) { return ent('IFCDIRECTION((' + x + ',' + y + ',' + z + '))'); }
  function placement(px, py, pz, ax, rd) {
    var p = pt(px, py, pz);
    var a = dir(ax[0], ax[1], ax[2]);
    var r = dir(rd[0], rd[1], rd[2]);
    var pl = ent('IFCAXIS2PLACEMENT3D(#' + p + ',#' + a + ',#' + r + ')');
    return pl;
  }
  function solid(w, d, px, py, pz, ax, rd, ex, depth) {
    // Solid Position is product-local (0,0,0); the caller's `loc`
    // ObjectPlacement carries (px,py,pz). (Same doubling rule as the
    // writer — reusing the product point here would double it.)
    var pl = placement(0, 0, 0, ax, rd);
    var prof = ent('IFCRECTANGLEPROFILEDEF(.AREA.,$,,' + w + ',' + d + ')');
    var dr = dir(ex[0], ex[1], ex[2]);
    var s = ent('IFCEXTRUDEDAREASOLID(#' + prof + ',#' + pl + ',#' + dr + ',' + depth + ')');
    var rep = ent("IFCSHAPEREPRESENTATION(#1,'Body','SweptSolid',(#" + s + '))');
    return ent('IFCPRODUCTDEFINITIONSHAPE($,$,(#' + rep + '))');
  }
  var owner = ent('IFCOWNERHISTORY(#1,#2,$,.NOCHANGE.,$,$,$,0)');
  var ctx = ent("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5,#" + placement(0, 0, 0, [0, 0, 1], [1, 0, 0]) + ",$)");
  var storeyPl = ent('IFCLOCALPLACEMENT($,#' + placement(0, 0, 0, [0, 0, 1], [1, 0, 0]) + ')');
  var storey = ent("IFCBUILDINGSTOREY('ST1',#" + owner + ",'Ground floor',$,$,#" + storeyPl + ",$,$,.ELEMENT.,0.)");
  function column(name, x, y) {
    var shape = solid(0.225, 0.225, x, y, 0, [0, 0, 1], [1, 0, 0], [0, 0, 1], 3);
    var loc = ent('IFCLOCALPLACEMENT(#' + storeyPl + ',#' + placement(x, y, 0, [0, 0, 1], [1, 0, 0]) + ')');
    return ent("IFCCOLUMN('" + name + "',#" + owner + ",'" + name + "',$,$,#" + loc + ",#" + shape + ",$)");
  }
  function beam(name, x1, y1, x2, y2) {
    var len = Math.hypot(x2 - x1, y2 - y1);
    var ux = len > 0 ? (x2 - x1) / len : 1, uy = len > 0 ? (y2 - y1) / len : 0;
    var shape = solid(0.45, 0.225, x1, y1, 2.55, [ux, uy, 0], [0, 0, 1], [ux, uy, 0], len);
    var loc = ent('IFCLOCALPLACEMENT(#' + storeyPl + ',#' + placement(x1, y1, 2.55, [ux, uy, 0], [0, 0, 1]) + ')');
    return ent("IFCBEAM('" + name + "',#" + owner + ",'" + name + "',$,$,#" + loc + ",#" + shape + ",$)");
  }
  var c1 = column('C1', 0, 0);
  var c2 = column('C2', 4, 0);
  var c1dup = column('C1', 0, 0); // deliberate defect: duplicate column
  var b1 = beam('B1', 0, 0, 4, 0);
  var b0 = beam('B0', 2, 0, 2, 0); // deliberate defect: zero-length beam
  ent("IFCRELCONTAINEDINSPATIALSTRUCTURE('REL1',#" + owner + ",$,$,(#" + [c1, c2, c1dup, b1, b0].join(',#') + '),#' + storey + ')');
  return 'ISO-10303-21;\nHEADER;\nFILE_SCHEMA((\'IFC2X3\'));\nENDSEC;\nDATA;\n' + lines.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
}
const sampleText = buildSampleIFC();
const sampleModel = modelimport.parseIFC(sampleText, 'sample-prota.ifc');
eq(sampleModel.columns.length, 3, 'sample IFC: 3 columns parsed (incl. the duplicate)');
eq(sampleModel.beams.length, 2, 'sample IFC: 2 beams parsed (incl. the zero-length one)');
const sampleChecks = modelimport.modelChecks(sampleModel);
function checkStatus(checks, name, want) {
  var c = checks.checks.find(function (x) { return x.check === name; });
  eq(c ? c.status : 'missing', want, 'sample IFC: check "' + name + '" is ' + want);
}
checkStatus(sampleChecks, 'duplicate-members', 'fail');
checkStatus(sampleChecks, 'zero-length-members', 'fail');
checkStatus(sampleChecks, 'members-without-support', 'fail');
checkStatus(sampleChecks, 'axis-checks', 'not-checked');
checkStatus(sampleChecks, 'overlapping-slabs', 'not-checked');
var dupCheck = sampleChecks.checks.find(function (x) { return x.check === 'duplicate-members'; });
check(dupCheck.items.length === 1 && dupCheck.items[0].duplicateOf === 'C1', 'sample IFC: duplicate check names C1 as the duplicate of C1');
check(dupCheck.fix && dupCheck.fix.id === 'remove-duplicates', 'sample IFC: duplicate check offers a Fix-it');
const fixed = modelimport.applyModelFix(sampleModel, 'remove-duplicates');
eq(fixed.model.columns.length, 2, 'sample IFC: Fix-it removes the duplicate column (3 -> 2)');
const rechecked = modelimport.modelChecks(fixed.model);
checkStatus(rechecked, 'duplicate-members', 'pass');
const fixed2 = modelimport.applyModelFix(fixed.model, 'remove-zero-length');
eq(fixed2.model.beams.length, 1, 'sample IFC: Fix-it removes the zero-length beam (2 -> 1)');
const fixed3 = modelimport.applyModelFix(fixed2.model, 'add-supports');
eq(fixed3.model.supports.length, 2, 'sample IFC: Fix-it adds fixed supports at both column bases');
checkStatus(modelimport.modelChecks(fixed3.model), 'members-without-support', 'pass');

// Rejection: not IFC, and .pst by extension is a UI matter — the
// parser itself must reject anything that is not an IFC file.
var threw = false;
try { modelimport.parseIFC('hello, this is not an IFC file', 'x.ifc'); } catch (e) { threw = /Not an IFC file/.test(e.message); }
check(threw, 'import: a non-IFC file is rejected with a plain error naming the problem');
var threwSaf = false;
try { modelimport.parseSAF(new Uint8Array([1, 2, 3]), null, 'x.xlsx'); } catch (e) { threwSaf = /Not a readable SAF/.test(e.message); }
check(threwSaf, 'import: a non-SAF .xlsx is rejected with a plain error naming the problem');

// Imported model -> its own project (project isolation).
const made = modelimport.toProject(fixed3.model, 'Imported — sample-prota.ifc');
eq(made.project.importedLayouts.length, 1, 'import: synthesised project has its own layouts (1 storey)');
eq(made.layouts[0].columns.length, 2, 'import: synthesised layouts carry the 2 fixed columns');
eq(made.layouts[0].beams.length, 1, 'import: synthesised layouts carry the 1 fixed beam');
check(made.project.imported && made.project.imported.format === 'ifc', 'import: project records its source format');

/* ---------- summary ---------- */
console.log('\n' + (failures.length ? failures.length + ' FAILURE(S):\n- ' + failures.join('\n- ') : 'ALL PHASE G CHECKS PASSED') + '\n');
process.exit(failures.length ? 1 : 0);
