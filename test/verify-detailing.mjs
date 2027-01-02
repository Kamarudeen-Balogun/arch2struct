#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-detailing.mjs
 *
 * Node harness (no DOM — js/detailing.js is pure). Verifies Phase H2
 * (detail sheets, spec §10 H row) against:
 *   - synthetic members: a 1-span beam elevation (bottom steel,
 *     links, marks), a 2-span beam elevation (0.25L curtailment,
 *     LAP zone), a fabricated end-support top bar (0.15L, bent leg),
 *     an HC8 column (elevation + section, lap zone, starter bend),
 *     and a flagship slab plan (bar directions, spacing labels,
 *     0.30l top-steel bands, torsion corners);
 *   - FAILED members: the sheet carries a FAILED banner with the
 *     reason and no PASS verdict anywhere — never drawn as passing;
 *   - members with no drawable geometry (ground-bearing slabs,
 *     no-geometry transfer beams): no sheet, the BBS member still
 *     records the reason;
 *   - the flagship FIRST (212 sheets: 91 beams + 74 columns +
 *     19 designed slabs + 22 footings + 6 stairs — was 184 before
 *     DD1, 2 Jan 2027, when footings/stairs had no drawn sheets):
 *     every sheet is well-formed SVG with no
 *     NaN, every mark on a sheet is a BBS mark, every BBS mark of
 *     a sheeted member appears on its sheet;
 *   - lap/curtailment rules applied: interior top bars extend
 *     0.25l from the face of the support and are lapped at the
 *     support; links are closed shape-51 links;
 *   - per-floor vs whole-project BBS consistency (same engine
 *     output, same run): floor marks are a subset of whole marks,
 *     floor weights sum to the whole weight.
 *
 * Test settings: as in verify-bbs.mjs (flagship + bearing 150
 * kN/m2 + storeyHeightMm 3000; samples as in verify-design).
 *
 * How to run:
 *   node test/verify-detailing.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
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
const bbs = require(join(ROOT, 'js', 'bbs.js'));
const detailing = require(join(ROOT, 'js', 'detailing.js'));

const failures = [];
let passes = 0;
function check(cond, msg) {
  if (cond) { passes++; console.log('  PASS  ' + msg); }
  else { console.log('  FAIL  ' + msg); failures.push(msg); }
}
function eq(actual, expected, msg) {
  check(actual === expected, msg + ' (expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual) + ')');
}
function r2(x) { return Math.round(x * 100) / 100; }

const prefs = data.defaultPrefs();
function runDesign(project, settings) {
  var lays = project.storeys.map(function (f) { return engine.generateLayout(f, prefs); });
  var cont = engine.checkContinuity(lays);
  var loads = analysis.computeLoads(project, cont, settings, prefs);
  var res = design.computeDesign(loads, lays, project, null);
  return { layouts: lays, loads: loads, design: res };
}
function storeyHeightsMm(layouts) {
  return layouts.map(function (l) {
    var h = (typeof l.height === 'number' && isFinite(l.height)) ? l.height : analysis.STANDARDS.storeyHeight;
    return h * 1000;
  });
}
function bbsContext(run) {
  return {
    storeyHeightMm: storeyHeightsMm(run.layouts),
    fcu: run.design.settings.fcu, fy: run.design.settings.fy, coverMm: run.design.coverMm
  };
}
function findMember(B, kind, id, floorIndex) {
  return B.members.find(function (m) { return m.kind === kind && m.id === id && m.floorIndex === floorIndex; }) || null;
}
// Every <text> and <rect> on a sheet must lie inside its viewBox —
// a label centred on a beam end or a stub wider than the sheet
// clipped at the edges on the live site (31 Dec 2026: 334 violations
// across the 179 flagship sheets — support labels, FAILED banners,
// the footing note and slab top-steel labels). The estimator is the
// same one js/detailing.js fits its labels with: sans-serif advance
// at 0.6 x font-size (0.65 x bold), text-anchor aware.
function svgFitsViewBox(svg) {
  var vb = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  if (!vb) return ['no viewBox'];
  var W = +vb[1], H = +vb[2];
  var bad = [];
  var re = /<text([^>]*)>([^<]*)<\/text>/g, m;
  while ((m = re.exec(svg))) {
    var attrs = m[1], s = m[2];
    var x = +((attrs.match(/ x="([\d.]+)"/) || [])[1] || 0);
    var y = +((attrs.match(/ y="([\d.]+)"/) || [])[1] || 0);
    var size = +((attrs.match(/font-size="([\d.]+)"/) || [])[1] || 10);
    var bold = /font-weight="bold"/.test(attrs);
    var anchor = ((attrs.match(/text-anchor="(\w+)"/) || [])[1] || 'start');
    var w = s.length * (bold ? 0.65 : 0.6) * size;
    var x0 = anchor === 'middle' ? x - w / 2 : (anchor === 'end' ? x - w : x);
    var x1 = x0 + w;
    if (x0 < -0.5 || x1 > W + 0.5 || y < 0 || y > H + 0.5) bad.push('text "' + s.slice(0, 30) + '" [' + Math.round(x0) + '..' + Math.round(x1) + '] vs 0..' + W);
  }
  var reR = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g;
  while ((m = reR.exec(svg))) {
    var x = +m[1], y = +m[2], w = +m[3], h = +m[4];
    if (x < -0.5 || x + w > W + 0.5 || y < -0.5 || y + h > H + 0.5) bad.push('rect [' + Math.round(x) + '..' + Math.round(x + w) + ', ' + Math.round(y) + '..' + Math.round(y + h) + '] vs 0..' + W + ' x 0..' + H);
  }
  return bad;
}
function beamSettings() {
  return { fcu: 30, fy: 460, coverMm: 25, beamWidthMm: 225, beamDepthMm: 450, linkDiaMm: 8 };
}

/* ---------- synthetic beam elevation ---------- */
console.log('\n== synthetic beam elevation (1-span, 5 m, 20 kN/m) ==');
var d1 = design.designBeamLine(
  [{ beamId: 'S1', L: 5, g: 10, q: 3.75, points: [], x1: 0, y1: 0, x2: 5, y2: 0 }],
  beamSettings(), {});
var beamEntry = { kind: 'beam', id: 'S1', floorIndex: 0, spanIndex: 0, lineIndex: 0, L: 5, x1: 0, y1: 0, x2: 5, y2: 0, horizontal: true, b: 225, h: 450, method: d1.method, methodReasons: [], design: d1.spans[0], pass: true, accepted: null, override: null, transfer: false };
var synthBeam = {
  beams: [beamEntry], columns: [], slabs: [], footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
  settings: { fcu: 30, fy: 460 }, coverMm: 25
};
var BB1 = bbs.buildBBS(synthBeam, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
var beamSheet = detailing.detailFor('beam', beamEntry, findMember(BB1, 'beam', 'S1', 0), synthBeam);
check(!!beamSheet && beamSheet.svg.indexOf('<svg') === 0, 'beam sheet: SVG output');
check(beamSheet.svg.indexOf('F0-S1-B1') !== -1, 'beam sheet: bottom bar mark F0-S1-B1 is drawn');
check(beamSheet.svg.indexOf('4Y12') !== -1, 'beam sheet: bottom bars labelled 4Y12 (was 2Y16 before the 0.87 steel-factor change)');
check(beamSheet.svg.indexOf('5288') !== -1, 'beam sheet: bottom bar length 5288 mm is labelled (was 5384 before the 0.87 steel-factor change)');
check(beamSheet.svg.indexOf('F0-S1-L1') !== -1, 'beam sheet: link mark F0-S1-L1 is drawn');
check(beamSheet.svg.indexOf('300 mm c/c') !== -1, 'beam sheet: link spacing 300 mm c/c is labelled');
check(beamSheet.svg.indexOf('not to scale') !== -1, 'beam sheet: drawing says it is not to scale');
check(beamSheet.svg.indexOf('FAILED') === -1, 'beam sheet: passing beam has no FAILED banner');
check(beamSheet.svg.indexOf('NaN') === -1, 'beam sheet: no NaN coordinates');

/* ---------- synthetic 2-span beam: curtailment + lap ---------- */
console.log('\n== synthetic 2-span beam (0.25L curtailment, LAP) ==');
var d2 = design.designBeamLine([
  { beamId: 'S1', L: 5, g: 10, q: 3.75, points: [], x1: 0, y1: 0, x2: 5, y2: 0 },
  { beamId: 'S2', L: 5, g: 10, q: 3.75, points: [], x1: 5, y1: 0, x2: 10, y2: 0 }
], beamSettings(), {});
var jointCol = { kind: 'column', id: 'CJ', floorIndex: 0, x: 5, y: 0, design: { b: 225, h: 225 }, pass: true };
var beamEntry0 = { kind: 'beam', id: 'S1', floorIndex: 0, spanIndex: 0, lineIndex: 0, L: 5, x1: 0, y1: 0, x2: 5, y2: 0, horizontal: true, b: 225, h: 450, method: d2.method, methodReasons: [], design: d2.spans[0], pass: true, accepted: null, override: null, transfer: false };
var synth2 = {
  beams: [beamEntry0,
    { kind: 'beam', id: 'S2', floorIndex: 0, spanIndex: 1, lineIndex: 0, L: 5, x1: 5, y1: 0, x2: 10, y2: 0, horizontal: true, b: 225, h: 450, method: d2.method, methodReasons: [], design: d2.spans[1], pass: true, accepted: null, override: null, transfer: false }],
  columns: [jointCol], slabs: [], footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
  settings: { fcu: 30, fy: 460 }, coverMm: 25
};
var BB2 = bbs.buildBBS(synth2, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
var sheet2 = detailing.detailFor('beam', beamEntry0, findMember(BB2, 'beam', 'S1', 0), synth2);
check(sheet2.svg.indexOf('0.25L') !== -1, '2-span sheet: interior top bars dimensioned 0.25L from the face of the support');
check(sheet2.svg.indexOf('LAP') !== -1, '2-span sheet: lap zone marked at the interior support');
check(sheet2.svg.indexOf('F0-S1-T1') !== -1, '2-span sheet: interior top bar mark F0-S1-T1 is drawn');
check(sheet2.svg.indexOf('1627') !== -1, '2-span sheet: top bar length 1627 mm is labelled (was 1856 before the 0.87 steel-factor change)');

/* ---------- fabricated end-support top bar (shape 11) ---------- */
console.log('\n== end-support top bar (shape 11, 0.15L) ==');
{
  var spanDesign = {
    L: 5, b: 225, h: 450,
    mid: { bars: { count: 2, dia: 16, area: 402.2 } },
    left: { bars: { count: 2, dia: 16, area: 402.2 }, compBars: null },
    right: null,
    links: { linkDia: 8, spacing: 300, nominal: false },
    pass: true, failReasons: [], checks: []
  };
  var endEntry = { kind: 'beam', id: 'SX', floorIndex: 0, spanIndex: 0, lineIndex: 0, L: 5, x1: 0, y1: 0, x2: 5, y2: 0, horizontal: true, b: 225, h: 450, method: 'coefficients', methodReasons: [], design: spanDesign, pass: true, accepted: null, override: null, transfer: false };
  var synth3 = {
    beams: [endEntry],
    columns: [{ kind: 'column', id: 'CJ', floorIndex: 0, x: 0, y: 0, design: { b: 225, h: 225 }, pass: true }],
    slabs: [], footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
    settings: { fcu: 30, fy: 460 }, coverMm: 25
  };
  var BB3 = bbs.buildBBS(synth3, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
  var sheet3 = detailing.detailFor('beam', endEntry, findMember(BB3, 'beam', 'SX', 0), synth3);
  check(sheet3.svg.indexOf('0.15L') !== -1, 'end-support sheet: top bar dimensioned 0.15L from the face');
  check(sheet3.svg.indexOf('998') !== -1, 'end-support sheet: bent top bar length 998 mm is labelled');
}

/* ---------- FAILED beam: flagged, never drawn as passing ---------- */
console.log('\n== FAILED beam sheet ==');
{
  var failEntry = JSON.parse(JSON.stringify(beamEntry));
  failEntry.design = JSON.parse(JSON.stringify(d1.spans[0]));
  failEntry.pass = false;
  failEntry.design.pass = false;
  failEntry.design.failReasons = ['midspan needs 2179.1 mm2 but no bar arrangement fits the width'];
  var synthF = {
    beams: [failEntry], columns: [], slabs: [], footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
    settings: { fcu: 30, fy: 460 }, coverMm: 25
  };
  var BBF = bbs.buildBBS(synthF, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
  var failSheet = detailing.detailFor('beam', failEntry, findMember(BBF, 'beam', 'S1', 0), synthF);
  check(failSheet.svg.indexOf('FAILED') !== -1, 'FAILED sheet: FAILED banner is drawn');
  // The banner is a one-line label fitted to the 360-wide sheet, so
  // a long reason is truncated there — the full reason is named in
  // the sheet notes instead.
  check(failSheet.svg.indexOf('FAILED — midspan needs') !== -1, 'FAILED sheet: the banner names the failure (fitted to the sheet)');
  check(failSheet.notes.some(function (n) { return n.indexOf('no bar arrangement fits') !== -1; }),
    'FAILED sheet: the full reason is named in the sheet notes');
  check(failSheet.svg.indexOf('>PASS<') === -1 && failSheet.svg.indexOf('PASS —') === -1,
    'FAILED sheet: no PASS verdict anywhere on the sheet');
  check(failSheet.notes.some(function (n) { return n.indexOf('FAILED') !== -1 && n.indexOf('Fix the design') !== -1; }),
    'FAILED sheet: notes say to fix the design before cutting steel');
}

/* ---------- synthetic column (HC8, with footing) ---------- */
console.log('\n== synthetic column (HC8, starter into footing) ==');
var seg = { floorIndex: 0, colId: 'C1', x: 0, y: 0, N_kN: 600, N_unred_kN: 600,
  storeyHeightMm: 3000, beamDepthMm: 450, bMm: 225, hMm: 225,
  endConds: { x: [1, 1], y: [1, 1] } };
var col = design.designColumn(seg,
  { x: { bottom: 6, top: 12 }, y: { bottom: 0, top: 0 } },
  { fcu: 30, fy: 460, coverMm: 25, linkDiaMm: 8, braced: true }, null);
var footing = { id: 'F-C1', x: 0, y: 0, L: 1200, B: 1200, h: 600, coverMm: 40,
  xFlex: { bars: { dia: 12, spacing: 150, nTotal: 8 } },
  yFlex: { bars: { dia: 12, spacing: 150, nTotal: 8 } },
  punching: { governing: null }, pass: true, failReasons: [] };
var colEntry = { kind: 'column', id: 'C1', floorIndex: 0, x: 0, y: 0, design: col, pass: true, accepted: null, override: null };
var synthC = {
  beams: [], columns: [colEntry], slabs: [],
  footings: { footings: [footing] }, stairs: { stairs: [] }, transferBeams: [],
  settings: { fcu: 30, fy: 460 }, coverMm: 25
};
var BBC = bbs.buildBBS(synthC, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
var colSheet = detailing.detailFor('column', colEntry, findMember(BBC, 'column', 'C1', 0), synthC);
check(colSheet.svg.indexOf('F0-C1-M1') !== -1, 'column sheet: main bar mark F0-C1-M1 is drawn');
check(colSheet.svg.indexOf('4Y12') !== -1, 'column sheet: main bars labelled 4Y12');
check(colSheet.svg.indexOf('3968') !== -1, 'column sheet: starter length 3968 mm is labelled');
check(colSheet.svg.indexOf('225 × 225 mm') !== -1, 'column sheet: section dimensions 225 × 225 mm are shown');
check(colSheet.svg.indexOf('footing') !== -1, 'column sheet: footing stub is drawn under a ground-floor starter');
check(colSheet.svg.indexOf('125 mm c/c') !== -1, 'column sheet: link spacing 125 mm c/c is labelled');
check(colSheet.svg.indexOf('NaN') === -1, 'column sheet: no NaN coordinates');
// Same column, no footing: the sheet flags the anchorage to confirm.
{
  var synthC2 = {
    beams: [], columns: [colEntry], slabs: [],
    footings: { footings: [] }, stairs: { stairs: [] }, transferBeams: [],
    settings: { fcu: 30, fy: 460 }, coverMm: 25
  };
  var BBC2 = bbs.buildBBS(synthC2, { storeyHeightMm: [3000], fcu: 30, fy: 460, coverMm: 25 });
  var colSheet2 = detailing.detailFor('column', colEntry, findMember(BBC2, 'column', 'C1', 0), synthC2);
  check(colSheet2.notes.some(function (n) { return n.indexOf('F0-C1-M1') !== -1 && n.indexOf('Starter bend') !== -1; }),
    'column sheet (no footing): the to-confirm starter bend is noted on the sheet');
}

/* ---------- flagship FIRST ---------- */
console.log('\n== flagship: detail sheets ==');
const flagship = JSON.parse(JSON.stringify(data.EXAMPLES[0]));
flagship.analysis = { designSettings: {
  bearingPressure: 150, bearingSource: 'soil-report',
  bearingSourceNote: 'TEST INPUT — explicit test value, not a site default',
  storeyHeightMm: 3000
} };
const flagSettings = analysis.defaultSettings(3);
flagSettings.floorUses = ['parking-F', 'dwelling', 'dwelling'];
flagSettings.stairUse = 'shared-stair';
flagSettings.roof = { deadBuildUp: 4.6, access: false };
var flagRun = runDesign(flagship, flagSettings);
var flagBBS = bbs.buildBBS(flagRun.design, bbsContext(flagRun));
var details = detailing.buildDetails(flagBBS, flagRun.design);
console.log('  flagship detail sheets: ' + details.length);
eq(details.length, 212, 'flagship: 212 detail sheets (91 beams + 74 columns + 19 designed slabs + 22 footings + 6 stairs; was 184 before DD1, 2 Jan 2027 — footings/stairs had no drawn sheets)');
eq(details.filter(function (d) { return d.kind === 'beam'; }).length, 91, 'flagship: 91 beam sheets');
eq(details.filter(function (d) { return d.kind === 'column'; }).length, 74, 'flagship: 74 column sheets');
eq(details.filter(function (d) { return d.kind === 'slab'; }).length, 19, 'flagship: 19 slab sheets (designed slabs only; was 14 before the z=3 slab-level fix)');
{
  var bad = [];
  details.forEach(function (d) {
    if (!d.svg || d.svg.indexOf('<svg') !== 0 || d.svg.indexOf('</svg>') === -1) bad.push(d.id + ': malformed SVG');
    if (d.svg.indexOf('NaN') !== -1) bad.push(d.id + ': NaN in SVG');
    if (d.svg.indexOf('undefined') !== -1) bad.push(d.id + ': undefined in SVG');
  });
  check(bad.length === 0, 'flagship: every sheet is well-formed SVG with no NaN/undefined' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
}
// Every label and rect on every sheet fits inside its viewBox.
{
  var badFit = [];
  details.forEach(function (d) {
    svgFitsViewBox(d.svg).forEach(function (v) { badFit.push(d.id + ': ' + v); });
  });
  check(badFit.length === 0, 'flagship: every sheet fits its viewBox (no clipped labels or stubs)' + (badFit.length ? ' — ' + badFit.slice(0, 3).join('; ') : ''));
}
// FAILED sheets carry the banner and the reason, and no PASS.
{
  var failedSheets = details.filter(function (d) { return !d.pass; });
  console.log('  flagship failed sheets: ' + failedSheets.length);
  var badF = [];
  failedSheets.forEach(function (d) {
    if (d.svg.indexOf('FAILED') === -1) badF.push(d.id + ': no FAILED banner');
    if (d.svg.indexOf('>PASS<') !== -1 || d.svg.indexOf('PASS —') !== -1) badF.push(d.id + ': PASS verdict on a failed sheet');
    if (!d.failReasons.length) badF.push(d.id + ': failed with no reason');
  });
  check(badF.length === 0, 'flagship: every FAILED sheet has the banner + reason and no PASS verdict' + (badF.length ? ' — ' + badF.slice(0, 3).join('; ') : ''));
  var passingSheets = details.filter(function (d) { return d.pass; });
  check(passingSheets.every(function (d) { return d.svg.indexOf('FAILED') === -1; }),
    'flagship: no passing sheet carries a FAILED banner');
}
// Marks on the sheets are the BBS marks, and every BBS mark of
// a sheeted member appears on its sheet.
{
  var bbsMarks = {};
  flagBBS.lines.forEach(function (l) { bbsMarks[l.mark] = 1; });
  var badM = [];
  var sheetedMarks = {};
  details.forEach(function (d) {
    d.marks.forEach(function (m) {
      if (!bbsMarks[m]) badM.push(d.id + ': sheet mark ' + m + ' is not a BBS mark');
      sheetedMarks[m] = 1;
    });
    var member = findMember(flagBBS, d.kind, d.id, d.floorIndex);
    (member ? member.marks : []).forEach(function (m) {
      if (d.marks.indexOf(m) === -1) badM.push(d.id + ': BBS mark ' + m + ' missing from its sheet');
    });
  });
  check(badM.length === 0, 'flagship: sheet marks and BBS marks agree exactly' + (badM.length ? ' — ' + badM.slice(0, 3).join('; ') : ''));
}
// The sheet list and the BBS member list agree exactly: every sheet
// is one BBS member, every drawable BBS member has exactly one sheet,
// and no member is listed twice (the 31 Dec 2026 live check found
// 221 sheets against 243 members — 6 ground-bearing slabs and 11
// unresolved-room records were scheduled as members with 0 lines;
// since the ground-floor panel closure the counts are 16
// ground-bearing panels and 14 unresolved rooms (1 Jan 2027,
// plan-drawing fix: the PARKING bay adds a ground-bearing panel
// and the south-band rooms add unresolved records), same rule).
{
  var sheetKeys = {};
  var badS = [];
  details.forEach(function (d) {
    var k = d.kind + ':' + d.id + ':' + d.floorIndex;
    if (sheetKeys[k]) badS.push(d.id + ': duplicate sheet for one member');
    sheetKeys[k] = 1;
    var member = findMember(flagBBS, d.kind, d.id, d.floorIndex);
    if (!member) badS.push(d.id + ': sheet with no BBS member');
  });
  var drawable = flagBBS.members.filter(function (m) {
    // DD1 (2 Jan 2027): footings and stairs are drawable now — the
    // old filter (beam/column/slab only) encoded the Phase H2
    // absence of footing/stair sheets, which DD1 built.
    return m.kind === 'beam' || m.kind === 'column' || m.kind === 'slab' || m.kind === 'footing' || m.kind === 'stair';
  });
  drawable.forEach(function (m) {
    var k = m.kind + ':' + m.id + ':' + m.floorIndex;
    if (!sheetKeys[k]) badS.push(m.id + ': BBS member with no sheet');
  });
  check(badS.length === 0, 'flagship: sheet list and BBS member list agree exactly' + (badS.length ? ' — ' + badS.slice(0, 3).join('; ') : ''));
  eq(drawable.length, 212, 'flagship: 212 drawable BBS members (91 beams + 74 columns + 19 slabs + 22 footings + 6 stairs) = 212 sheets (was 184 before DD1, 2 Jan 2027 — footings/stairs had no drawn sheets)');
}
eq(detailing.detailFor('slab',
  flagRun.design.slabs.find(function (e) { return e.groundBearing; }),
  findMember(flagBBS, 'slab', flagRun.design.slabs.find(function (e) { return e.groundBearing; }).id, 0),
  flagRun.design), null, 'flagship: ground-bearing slab has no detail sheet (nothing to draw)');
check(!details.some(function (d) { return d.kind === 'transfer-beam'; }),
  'flagship: no-geometry transfer beams have no detail sheets');
check(details.filter(function (d) { return d.kind === 'footing'; }).length === 22 &&
  details.filter(function (d) { return d.kind === 'stair'; }).length === 6,
  'flagship: footings (22) and stairs (6) HAVE drawn sheets now (DD1, 2 Jan 2027 — the old pin asserted the Phase H2 absence)');
// A flagship slab plan: directions, spacing, top bands, torsion.
{
  var slabMember = flagBBS.members.find(function (m) {
    return m.kind === 'slab' && m.lines.some(function (l) { return l.role.indexOf('torsion') === 0; });
  });
  var slabEntry = flagRun.design.slabs.find(function (e) { return e.id === slabMember.id && e.floorIndex === slabMember.floorIndex; });
  var slabSheet = detailing.detailFor('slab', slabEntry, slabMember, flagRun.design);
  check(slabSheet.svg.indexOf('parallel to lx') !== -1, 'flagship slab ' + slabMember.id + ': x-bars labelled parallel to lx');
  check(slabSheet.svg.indexOf('parallel to ly') !== -1, 'flagship slab ' + slabMember.id + ': y-bars labelled parallel to ly');
  check(slabSheet.svg.indexOf('lx =') !== -1 && slabSheet.svg.indexOf('ly =') !== -1, 'flagship slab ' + slabMember.id + ': lx/ly dimensions shown');
  check(slabSheet.svg.indexOf('>T<') !== -1, 'flagship slab ' + slabMember.id + ': torsion corners marked T');
  check(slabSheet.svg.indexOf('NaN') === -1, 'flagship slab ' + slabMember.id + ': no NaN coordinates');
  var tops = slabMember.lines.filter(function (l) { return l.roleLabel.indexOf('Top') === 0; });
  if (tops.length) check(slabSheet.svg.indexOf('0.30l band') !== -1, 'flagship slab ' + slabMember.id + ': top steel labelled as a 0.30l band');
  else console.log('  (slab ' + slabMember.id + ' has no top steel — band label check skipped)');
}
// Lap / curtailment rules applied on the flagship: three interior
// top bars recomputed from the design (0.25l + W/2 + lap/2).
{
  var topLines = flagBBS.lines.filter(function (l) { return (l.role === 'top-left' || l.role === 'top-right') && l.shape === '00' && l.lengthMm != null; }).slice(0, 3);
  eq(topLines.length, 3, 'flagship: at least 3 interior top bars to re-check');
  topLines.forEach(function (l) {
    var entry = flagRun.design.beams.find(function (e) { return e.id === l.memberId && e.floorIndex === l.floorIndex; });
    var jx = l.role === 'top-left' ? entry.x1 : entry.x2;
    var jy = l.role === 'top-left' ? entry.y1 : entry.y2;
    var joint = flagRun.design.columns.find(function (c) {
      return c.floorIndex === l.floorIndex && Math.abs(c.x - jx) <= 0.15 && Math.abs(c.y - jy) <= 0.15;
    });
    var W = entry.horizontal ? joint.design.b : joint.design.h;
    var lap = bbs.lapLength(l.diaMm, 'tension', { fcu: 30, coverMm: 25, topBar: true });
    var expected = Math.round(0.25 * Math.round(entry.L * 1000) + W / 2 + lap.mm / 2);
    eq(l.lengthMm, expected, 'flagship ' + l.mark + ': top length = 0.25L + W/2 + lap/2 = ' + expected + ' mm');
  });
  // Links are closed shape-51 links with the Table 2 end projection.
  var linkLines = flagBBS.lines.filter(function (l) { return l.role === 'links'; });
  check(linkLines.length > 0 && linkLines.every(function (l) { return l.shape === '51'; }),
    'flagship: every link line is a closed link (shape 51)');
  var link0 = linkLines[0];
  var beam0 = flagRun.design.beams.find(function (e) { return e.id === link0.memberId && e.floorIndex === link0.floorIndex; });
  var expectedLink = bbs.shapeLength('51', {
    A: beam0.design.b - 50, B: beam0.design.h - 50, C: bbs.endProjection(link0.diaMm, true)
  }, link0.diaMm);
  eq(link0.lengthMm, expectedLink, 'flagship ' + link0.mark + ': link length recomputed from the section (shape 51)');
}

/* ---------- per-floor vs whole-project consistency ---------- */
console.log('\n== per-floor vs whole-project BBS ==');
{
  var wholeMarks = {};
  flagBBS.lines.forEach(function (l) { wholeMarks[l.mark] = 1; });
  var badC = [];
  [0, 1, 2].forEach(function (fi) {
    var fb = bbs.bbsForFloor(flagBBS, fi);
    fb.lines.forEach(function (l) { if (!wholeMarks[l.mark]) badC.push(l.mark + ': floor mark not in whole BBS'); });
    var sheetMarks = details.filter(function (d) { return d.floorIndex === fi; })
      .reduce(function (a, d) { return a.concat(d.marks); }, []);
    sheetMarks.forEach(function (m) {
      if (!fb.lines.some(function (l) { return l.mark === m; })) badC.push(m + ': sheet mark missing from floor-' + fi + ' BBS');
    });
  });
  check(badC.length === 0, 'flagship: floor BBS marks and sheet marks agree with the whole-project BBS' + (badC.length ? ' — ' + badC.slice(0, 3).join('; ') : ''));
  check(r2([0, 1, 2].reduce(function (a, fi) { return a + bbs.bbsForFloor(flagBBS, fi).totalWeightKg; }, 0)) === flagBBS.totalWeightKg,
    'flagship: per-floor weights sum to the whole-project weight');
}

/* ---------- flagship, default settings: sheets build (H8, 1 Jan 2027) ----------
   The six samples this loop ran are deleted. The same sheet
   well-formedness checks (every sheet well-formed, failed sheets
   flagged, every sheet fits its viewBox, at least one sheet) now run
   on the flagship under default settings. */
console.log('\n== flagship, default settings: detail sheets ==');
[data.EXAMPLES[0]].forEach(function (ex) {
  var s = analysis.defaultSettings(ex.storeys.length);
  s.roof = { deadBuildUp: 4.6, access: false };
  var run = runDesign(ex, s);
  var B = bbs.buildBBS(run.design, bbsContext(run));
  var ds = detailing.buildDetails(B, run.design);
  console.log('  ' + ex.id + ': ' + ds.length + ' sheets');
  var bad = [];
  ds.forEach(function (d) {
    if (!d.svg || d.svg.indexOf('<svg') !== 0 || d.svg.indexOf('NaN') !== -1) bad.push(d.id);
    if (!d.pass && d.svg.indexOf('FAILED') === -1) bad.push(d.id + ': failed without banner');
    if (!d.pass && (d.svg.indexOf('>PASS<') !== -1)) bad.push(d.id + ': PASS on failed sheet');
  });
  check(bad.length === 0, ex.id + ': every sheet well-formed, failed sheets flagged' + (bad.length ? ' — ' + bad.slice(0, 3).join('; ') : ''));
  var badFit = [];
  ds.forEach(function (d) {
    svgFitsViewBox(d.svg).forEach(function (v) { badFit.push(d.id + ': ' + v); });
  });
  check(badFit.length === 0, ex.id + ': every sheet fits its viewBox' + (badFit.length ? ' — ' + badFit.slice(0, 3).join('; ') : ''));
  check(ds.length > 0, ex.id + ': at least one detail sheet');
});

/* ---------- result ---------- */
console.log('\n' + passes + ' passed, ' + failures.length + ' failed.');
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
