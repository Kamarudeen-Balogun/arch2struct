/* Arch2Struct MVP — SAF export (Phase G, spec §8.2).
 *
 * SAF = Structural Analysis Format, the Excel-based open format from
 * the Nemetschek initiative (https://www.saf.guide, version 2.1.0).
 * The site writes a real .xlsx (via js/xlsx.js, a hand-built stored
 * ZIP — no CDN dependency) with these sheets, in this order, headers
 * copied verbatim from the official SAF example house file
 * (https://examples.saf.guide, SAF_example_HOUSE_metric_ZYX_210.xlsx)
 * and the saf.guide 2.1.0 spec — including the columns our model
 * does not use, which ride as empty cells so a name-based reader
 * finds every required column:
 *
 *   Project                   Name / Description / Project nr /
 *                             Project type / Project kind /
 *                             Building type / Status / Location / Id.
 *   Model                     Name / Description / Discipline /
 *                             Level of detail / Source type /
 *                             Source application / SAF Version /
 *                             Source company / Global coordinate system /
 *                             LCS of cross-section / System of units /
 *                             National code / Ignored objects /
 *                             Ignored groups / Id (property name col A,
 *                             value col B). Declares SAF Version 2.0.0
 *                             by default (ProtaStructure's importer is
 *                             labelled 2.0.0); the Export page offers a
 *                             2.0.0 / 2.1.0 picker (opts.safVersion) —
 *                             the 2.0.0/2.1.0 examples carry identical
 *                             headers, so the file content is the same
 *                             and only the declared version changes.
 *                             System of units Metric,
 *                             Global coordinate system Z vertical,
 *                             LCS of cross-section ZYX,
 *                             National code EC-Standard-EN (the official
 *                             example's value; the design itself is
 *                             BS 8110, stated on the Export page and
 *                             in the report, not in this enum).
 *   StructuralMaterial        Name / Type / Subtype / Quality /
 *                             Unit mass [kg/m3] / E modulus [MPa] /
 *                             G modulus [MPa] / Poisson coefficient /
 *                             Thermal expansion [1/K] /
 *                             Design properties / Id.
 *   StructuralCrossSection    Name / Material / Cross-section Type /
 *                             Shape / Parameters [mm] / Profile /
 *                             Form code / Description ID of the profile /
 *                             A [m2] / Iy [m4] / Iz [m4] / It [m4] /
 *                             Iw [m6] / Wply [m3] / Wplz [m3] / Id.
 *                             Parametric rectangles: Parameters is
 *                             'H;B' (height;width, mm); A/Iy/Iz are
 *                             left empty, as in the official example —
 *                             the reader derives them from Parameters.
 *   StructuralPointConnection Name / Coordinate X [m] / Y [m] / Z [m] / Id.
 *   StructuralCurveMember     Name / Type / Cross section /
 *                             Arbitrary definition / Nodes / Segments /
 *                             Begin node / End node / Internal nodes /
 *                             Length [m] / Geometrical shape / LCS /
 *                             LCS Rotation [deg] / Coordinate X/Y/Z [m] /
 *                             System line / Structural Y/Z Eccentricity
 *                             of Beg/End Node [mm] / Analysis Y/Z
 *                             Eccentricity of Beg/End Node [mm] / Layer /
 *                             Behaviour in analysis / Color / Parent ID / Id.
 *   StructuralSurfaceMember   Name / Type / Material / Thickness type /
 *                             Thickness [mm] / System plane at / Nodes /
 *                             Internal nodes / Edges / Area [m2] / Layer /
 *                             LCS Type / Coordinate X/Y/Z [m] /
 *                             LCS Rotation [deg] / Structural Z
 *                             Eccentricity [mm] / Analysis Z Eccentricity
 *                             [mm] / Shape / Behavior in analysis /
 *                             Color / Parent ID / Id.
 *   StructuralStorey          Name / Height level [m] / Id.
 *   StructuralPointSupport    Name / Type / Node / ux / uy / uz / fix /
 *                             fiy / fiz / Stiffness X/Y/Z [MN/m] /
 *                             Stiffness Fix/Fiy/Fiz [MNm/rad] / Id.
 *
 * Every sheet carries an Id column: deterministic UUIDs derived
 * from 'Sheet|Name' (stable across exports of the same project —
 * the file stays byte-stable like the rest of the xlsx writer's
 * fixed-date output). Node and edge lists use ';' with NO space
 * ('N1;N2', 'Line;Line'), matching the official example. System
 * line is 'Centre' for every member (the site models centroidal
 * members); Behaviour in analysis is 'Standard' for columns/beams
 * and 'Axial force only' for truss members; surface Behavior is
 * 'Isotropic' (reinforced-concrete slabs), LCS Type 'X by vector'
 * (1,0,0), Shape 'Flat'.
 *
 * No extra sheet rides in the file. An earlier build added an
 * `A2S Notes` sheet (not a SAF sheet) listing counts, omissions and
 * must-verify items — ProtaStructure's SAF reader reads every sheet
 * in the workbook, and that sheet broke its import on 31 Dec 2026
 * ("Cannot find column 1", IndexOutOfRangeException: the sheet's
 * first row had a single column). The notes now live only in the
 * export result (shown on the Export page and in the report), never
 * inside the .xlsx. Regression test in verify-phase-g.mjs: the
 * workbook holds exactly the nine SAF sheets above, and every row
 * in every sheet carries the header's column count.
 *
 * Why the headers above are the way they are (root cause, 31 Dec
 * 2026): the first SAF export used column names taken from the
 * SAF-using tools' published summaries, not from saf.guide or the
 * official example — and several were wrong. The worst: the curve
 * member sheet was missing six REQUIRED columns (System line, the
 * four Analysis eccentricities, Behaviour in analysis) and used
 * 'Beginning node' where the spec says 'Begin node' (the 2.1.0
 * release notes' "Beginning node" wording was descriptive, not the
 * literal header). The Material, Cross-section, Surface-member and
 * Support headers were wrong the same way, and the Project and
 * StructuralStorey sheets were missing entirely. ProtaStructure's
 * name-based reader found no valid required columns, so the import
 * closed with no error and no members — a blank model. The fix
 * (this build) aligns every header and required column with the
 * official example and the saf.guide 2.1.0 spec; the 2.0.0 and
 * 2.1.0 example files carry identical headers for every sheet
 * emitted here, so the file is valid for both readers.
 *
 * Verified against the official SAF example house file and
 * saf.guide 2.1.0 in this pass (see analysis-factcheck.md, Phase
 * G): every sheet header above, the required-column sets, the
 * Type / System line / Behaviour / Behavior / LCS / LCS Type /
 * Shape / System plane at enums, the 'N1;N2' node format, 'Line'
 * segments/edges, the 'H;B' rectangle Parameters, and the Model
 * and Project row layouts. NOT verified in this pass, so flagged
 * must-verify in the export result, on the export page and in the
 * report: the concrete E value (20 + 0.2·fcu GPa — the BS 8110-2
 * short-term modulus, not re-checked here). Check the file on
 * import into ProtaStructure before relying on it.
 *
 * OMITTED, stated in the export result (shown on the Export page
 * and in the report):
 *   - RelConnectsStructuralMember — connectivity is carried by
 *     shared node names.
 *   - Loads (StructuralLoadCase / StructuralPointAction / …) —
 *     load cases were not verified in this pass; carry the report
 *     JSON alongside the SAF file. The column reactions from above
 *     are NOT smuggled in as fake loads.
 *   - Stairs — no stair entity in the verified SAF subset.
 *   - Footings as members — pads are not curve/surface members;
 *     their bases are the support nodes (fixed), and the pad sizes
 *     are in the report JSON.
 *
 * Rules carried over from the IFC writer: discontinued ghosts are
 * never members; transfer-proposal columns/footings are exported
 * ONLY when the engineer accepted them (design.transferProposal
 * status 'accepted'); a rejected or undecided proposal column is
 * never a member. Per-floor: opts.floorIndex exports exactly that
 * floor's members (footings/supports only in the ground-floor file,
 * the roof only in the top-floor file).
 *
 * API: buildSAF(project, layouts, loads, design, opts) -> result
 *   opts: { floorIndex: number|null, prefs }
 *   result: { bytes: Uint8Array, sheets: {name: rowCount},
 *             counts: {...}, omitted: [strings], mustVerify: [strings] }
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  function r3(v) { return Math.round(v * 1000) / 1000; }
  function r2(v) { return Math.round(v * 100) / 100; }

  /* Deterministic UUID from a string: four 32-bit FNV-1a lanes, each
   * seeded differently and each hashing the whole string, so any
   * character change moves all lanes (128-bit diffusion). Formatted
   * v4 (version nibble 4, variant nibble 8). Ids must be unique
   * within the whole model; 'Sheet|Name' is unique per row, and
   * determinism keeps the file byte-stable across exports of the
   * same project. */
  function uuidFor(s) {
    var seeds = [0x811c9dc5, 0x9e3779b9, 0xdeadbeef, 0x41c64e6d];
    var h = seeds.slice();
    var i, j;
    for (i = 0; i < s.length; i++) {
      for (j = 0; j < 4; j++) h[j] = Math.imul(h[j] ^ s.charCodeAt(i), 0x01000193) >>> 0;
    }
    var hex = '';
    for (j = 0; j < 4; j++) hex += ('0000000' + h[j].toString(16)).slice(-8);
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-4' + hex.slice(13, 16) + '-' +
      '8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
  }

  function normLayouts(layoutsByFloor) {
    if (!layoutsByFloor) return [];
    if (Array.isArray(layoutsByFloor)) return layoutsByFloor;
    if (Array.isArray(layoutsByFloor.layouts)) return layoutsByFloor.layouts;
    if (layoutsByFloor.columns) return [layoutsByFloor];
    var out = [];
    Object.keys(layoutsByFloor).sort(function (a, b) { return Number(a) - Number(b); })
      .forEach(function (k) { out.push(layoutsByFloor[k]); });
    return out;
  }

  function buildSAF(project, layoutsByFloor, loads, design, opts) {
    if (!A2S.xlsx || !A2S.xlsx.buildWorkbook) throw new Error('The .xlsx writer is not loaded (js/xlsx.js).');
    opts = opts || {};
    var floorIndex = (opts.floorIndex == null) ? null : opts.floorIndex;
    // SAF version picker (Export page): 2.0.0 by default — an older
    // reader can reject a file that declares a newer version. Only
    // the declared version changes; the 2.0.0/2.1.0 examples carry
    // identical headers, so the file content is the same.
    var safVersion = (opts.safVersion === '2.1.0' || opts.safVersion === '2.0.0') ? opts.safVersion : '2.0.0';
    var layouts = normLayouts(layoutsByFloor);
    var prefs = opts.prefs || (project && project.prefs) || {};
    var storeys = (project && project.storeys) || [];
    var settings = (loads && loads.settings) || {};
    var fcu = settings.fcu || 30;
    var fy = settings.fy || 460;

    var omitted = [
      'RelConnectsStructuralMember — omitted: connectivity is carried by shared node names.',
      'Loads (load cases and actions) — omitted: not verified in this pass. Carry the report JSON alongside this file; no loads are invented.',
      'Stairs — omitted: no stair entity in the verified SAF subset.',
      'Footings as members — omitted: pads are not curve/surface members. Their bases are the fixed support nodes; pad sizes are in the report JSON.'
    ];
    var mustVerify = [
      'Concrete modulus E = 20 + 0.2·fcu GPa (C30 → 26,000 MPa) — the BS 8110-2 short-term modulus, not re-checked in this pass. The sheet headers are now verified against the official SAF example and saf.guide 2.1.0; only the E value remains must-verify.'
    ];

    /* ---- elevations (cumulative) ---- */
    // The base of floor fi is the SUM of the heights below it.
    // (level × height) only agrees when every floor is the same
    // height — with a taller ground floor it puts the upper floors
    // too low.
    function elevOf(fi) {
      var sum = 0;
      for (var i = 0; i < fi; i++) sum += heightOf(i);
      return sum;
    }
    function heightOf(fi) {
      var lay = layouts[fi] || {};
      if (typeof lay.height === 'number' && lay.height > 0) return lay.height;
      return (storeys[fi] && storeys[fi].height) || 3.0;
    }

    /* ---- nodes (dedup by rounded position) ---- */
    var nodes = []; // {name, x, y, z}
    var nodeByKey = {};
    function nodeAt(x, y, z) {
      var k = r3(x) + ',' + r3(y) + ',' + r3(z);
      if (nodeByKey[k]) return nodeByKey[k];
      var name = 'N' + (nodes.length + 1);
      var rec = { name: name, x: r3(x), y: r3(y), z: r3(z) };
      nodes.push(rec);
      nodeByKey[k] = rec;
      return rec;
    }

    /* ---- sections + materials ---- */
    var sections = {}; // key -> {name, material, shape, hMm, wMm}
    var sectionRows = [];
    function sectionFor(material, wMm, hMm) {
      var key = material + '|' + wMm + 'x' + hMm;
      if (sections[key]) return sections[key];
      var name = 'CS' + (Object.keys(sections).length + 1);
      var rec = { name: name, material: material, shape: 'Rectangle', wMm: wMm, hMm: hMm,
        area: wMm * hMm, iy: Math.round(wMm * Math.pow(hMm, 3) / 12), iz: Math.round(hMm * Math.pow(wMm, 3) / 12) };
      sections[key] = rec;
      // SAF 2.1.0 StructuralCrossSection: Parametric rectangle, Parameters
      // 'H;B' (height;width, mm). A/Iy/Iz ride empty, as in the official
      // example — the reader derives them from Parameters; the writer's
      // 4-decimal rounding would corrupt the small SI values (m2/m4).
      sectionRows.push([name, material, 'Parametric', 'Rectangle', hMm + ';' + wMm, '', '', '', '', '', '', '', '', '', '', uuidFor('StructuralCrossSection|' + name)]);
      return rec;
    }

    var materials = [];
    function addMaterial(name, type, quality, e, g, mass, poisson) {
      if (materials.some(function (m) { return m[0] === name; })) return;
      // SAF 2.1.0 StructuralMaterial: Name / Type / Subtype / Quality /
      // Unit mass [kg/m3] / E modulus [MPa] / G modulus [MPa] /
      // Poisson coefficient / Thermal expansion [1/K] / Design properties / Id.
      // Thermal expansion is the NUMBER 1e-05 (0.00001) for concrete and
      // timber, as in the official example — a string here is a type
      // deviation ProtaStructure's typed reader can reject, and the
      // writer's numStr now preserves small non-zero values instead of
      // rounding them to 0.
      materials.push([name, type, '', quality, mass, e, g, poisson, 0.00001, '', uuidFor('StructuralMaterial|' + name)]);
    }
    // Concrete E: 20 + 0.2·fcu GPa (BS 8110-2 short-term modulus) —
    // MUST-VERIFY, flagged above and in the Notes sheet.
    var concE = (20 + 0.2 * fcu) * 1000; // MPa
    var concG = Math.round(concE / (2 * (1 + 0.2)));
    addMaterial('CONC-C' + fcu, 'Concrete', 'C' + fcu, concE, concG, 2400, 0.2);
    var timberGrades = {};
    function timberMaterial(gradeKey) {
      if (timberGrades[gradeKey]) return timberGrades[gradeKey];
      var g = (design && design.roof && design.roof.gradeKey === gradeKey) ? null : null;
      // Grade stresses / Emean verified in Phase F (factcheck):
      // G is the EN 338 Gmean: C16 540, C24 690, TR26 690 (the official
      // example's timber grades C22/D30/GL30c all carry G 690 the same way).
      var known = {
        C16: { e: 8800, g: 540, mass: 370 }, C24: { e: 10800, g: 690, mass: 420 }, TR26: { e: 11000, g: 690, mass: 450 }
      };
      var k = known[gradeKey] || { e: '', g: '', mass: '' };
      var name = 'TIMBER-' + gradeKey;
      addMaterial(name, 'Timber', gradeKey, k.e, k.g, k.mass, 0); // Poisson 0: the official example's timber value.
      timberGrades[gradeKey] = name;
      return name;
    }

    /* ---- members ---- */
    var curveMembers = []; // rows
    var surfaceMembers = [];
    var supports = [];
    var counts = { nodes: 0, columns: 0, beams: 0, slabs: 0, trussMembers: 0, supports: 0, proposalColumns: 0 };

    /* One curve-member row in the official 30-column layout. System line
     * 'Centre' (the site models centroidal members); Behaviour 'Standard'
     * for frame members, 'Axial force only' for truss members; all
     * eccentricities 0; unused columns empty. Node lists use ';' with no
     * space, matching the official example. */
    function curveRow(name, type, secName, n0, n1, lcs, cx, cy, cz, len, behaviour) {
      return [name, type, secName, '', n0.name + ';' + n1.name, 'Line', n0.name, n1.name, '', r3(len),
        'Line', lcs, 0, cx, cy, cz, 'Centre', 0, 0, 0, 0, 0, 0, 0, 0, '', behaviour, '', '', uuidFor('StructuralCurveMember|' + name)];
    }
    /* Panel area (m2) from corner coordinates, if the panel record
     * does not already carry one. */
    function polyArea2(corners) {
      var a = 0;
      for (var i = 0; i < corners.length; i++) {
        var c = corners[i], d = corners[(i + 1) % corners.length];
        a += c[0] * d[1] - d[0] * c[1];
      }
      return Math.abs(a) / 2;
    }

    var floorsToDo = floorIndex == null
      ? layouts.map(function (l, i) { return i; })
      : [floorIndex];

    function floorHas(fi) { return floorsToDo.indexOf(fi) !== -1; }

    // Columns + beams from the designed records where available
    // (they carry the designed sections); fall back to the layout
    // sizes when no design ran.
    var designCols = (design && design.columns) || [];
    var designBeams = (design && design.beams) || [];
    function colSection(fi, col) {
      var d = null;
      designCols.forEach(function (c) {
        if (c.floorIndex === fi && Math.abs(c.x - col.x) < 0.15 && Math.abs(c.y - col.y) < 0.15) d = c;
      });
      if (d && d.design) return [d.design.b || d.design.bMm || 225, d.design.h || d.design.hMm || 225];
      var s = col.size || prefs.colSize || [225, 225];
      return [s[0], s[1]];
    }
    function beamSection(fi, bm) {
      var d = null;
      designBeams.forEach(function (b) {
        if (b.floorIndex === fi && b.id === bm.id) d = b;
      });
      if (d) return [d.b || 225, d.h || 450];
      var s = bm.size || prefs.beamSize || [225, 450];
      return [s[0], s[1]];
    }

    floorsToDo.forEach(function (fi) {
      var lay = layouts[fi] || { columns: [], beams: [] };
      var elev = elevOf(fi), h = heightOf(fi);
      (lay.columns || []).forEach(function (col) {
        var s = colSection(fi, col);
        var sec = sectionFor('CONC-C' + fcu, s[0], s[1]);
        var n0 = nodeAt(col.x, col.y, elev), n1 = nodeAt(col.x, col.y, elev + h);
        curveMembers.push(curveRow(col.id + '-F' + (fi + 1), 'Column', sec.name, n0, n1, 'Y by vector', 0, 1, 0, h, 'Standard'));
        counts.columns++;
      });
      (lay.beams || []).forEach(function (bm) {
        var len = Math.hypot(bm.x2 - bm.x1, bm.y2 - bm.y1);
        if (len <= 0) return;
        var s = beamSection(fi, bm);
        var sec = sectionFor('CONC-C' + fcu, s[0], s[1]);
        var z = elev + h - s[1] / 1000;
        var n0 = nodeAt(bm.x1, bm.y1, z), n1 = nodeAt(bm.x2, bm.y2, z);
        curveMembers.push(curveRow(bm.id + '-F' + (fi + 1), 'Beam', sec.name, n0, n1, 'Z by vector', 0, 0, 1, len, 'Standard'));
        counts.beams++;
      });
    });

    // Slabs: surface members from the Phase A panels (non-ground-bearing).
    var slabThk = settings.slabThicknessMm || 150;
    if (loads && loads.perFloor) {
      floorsToDo.forEach(function (fi) {
        var rec = loads.perFloor[fi] || {};
        (rec.panels || []).forEach(function (panel) {
          if (panel.groundBearing) return;
          var corners = panel.corners || [];
          if (corners.length < 3) return;
          var elev = elevOf(fi), h = heightOf(fi);
          var z = elev + h; // slab top
          var ns = corners.map(function (c) { return nodeAt(c[0], c[1], z).name; });
          var edges = corners.map(function () { return 'Line'; }).join(';');
          var panelArea = (typeof panel.area === 'number') ? panel.area : r2(polyArea2(corners));
          var surfName = panel.id + '-F' + (fi + 1);
          // SAF 2.1.0 StructuralSurfaceMember (23 cols): Behaviour
          // 'Isotropic' (reinforced-concrete slab), LCS Type 'X by vector'
          // (1,0,0), Shape 'Flat', System plane at 'Top' (nodes at slab top).
          surfaceMembers.push([surfName, 'Plate', 'CONC-C' + fcu, 'Constant', slabThk, 'Top',
            ns.join(';'), '', edges, panelArea, '', 'X by vector', 1, 0, 0, 0, 0, 0, 'Flat', 'Isotropic', '', '', uuidFor('StructuralSurfaceMember|' + surfName)]);
          counts.slabs++;
        });
      });
    }

    // Footings: fixed supports at the footing bases (ground floor only).
    var footingDepth = 0;
    if (floorHas(0) && design && design.footings && design.footings.footings) {
      design.footings.footings.forEach(function (f) {
        var depthM = (f.h || 600) / 1000;
        footingDepth = Math.max(footingDepth, depthM);
        var n = nodeAt(f.x, f.y, -depthM);
        supports.push(['SUP-' + f.id, 'Fixed', n.name, 'Rigid', 'Rigid', 'Rigid', 'Rigid', 'Rigid', 'Rigid', '', '', '', '', '', '', uuidFor('StructuralPointSupport|SUP-' + f.id)]);
        counts.supports++;
        // Column base node at z=0 must exist for the ground column:
        nodeAt(f.x, f.y, 0);
      });
    }
    // Accepted transfer-proposal columns: real columns on their own
    // footings — exported as Column members with fixed supports.
    // Anything not 'accepted' is never a member.
    if (floorHas(0) && design && design.transferProposal && design.transferProposal.points) {
      design.transferProposal.points.forEach(function (p) {
        if (p.status !== 'accepted' || !p.column) return;
        var b = p.column.b || p.column.bMm || 225, hh = p.column.h || p.column.hMm || 225;
        var sec = sectionFor('CONC-C' + fcu, b, hh);
        var h0 = heightOf(0);
        var n0 = nodeAt(p.x, p.y, 0), n1 = nodeAt(p.x, p.y, h0);
        curveMembers.push(curveRow(p.colId + '-F1', 'Column', sec.name, n0, n1, 'Y by vector', 0, 1, 0, h0, 'Standard'));
        counts.columns++; counts.proposalColumns++;
        if (p.footing) {
          var depthM = (p.footing.h || 600) / 1000;
          var n = nodeAt(p.x, p.y, -depthM);
          supports.push(['SUP-' + p.footing.id, 'Fixed', n.name, 'Rigid', 'Rigid', 'Rigid', 'Rigid', 'Rigid', 'Rigid', '', '', '', '', '', '', uuidFor('StructuralPointSupport|SUP-' + p.footing.id)]);
          counts.supports++;
        }
      });
    }

    // Roof trusses (top floor only): every truss, placed along the
    // building length. Section coords: joints (x along the span,
    // y height above the eave). Orientation 'horizontal' = span
    // across Y, trusses spaced along X; 'vertical' = the reverse.
    var roof = design && design.roof;
    var topIdx = layouts.length - 1;
    if (floorHas(topIdx) && roof && roof.type === 'timber' && !roof.blocked &&
        roof.trusses && roof.trusses[0] && roof.trusses[0].geometry) {
      var geom = roof.trusses[0].geometry;
      var topFloor = storeys[topIdx] || {};
      var walls = topFloor.walls || [];
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      walls.forEach(function (w) {
        minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
        minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
      });
      var horizontal = roof.orientation !== 'vertical';
      var spanLen = horizontal ? (maxY - minY) : (maxX - minX);
      var lenLen = horizontal ? (maxX - minX) : (maxY - minY);
      var nTruss = roof.count || 0;
      var spacing = (nTruss > 1 && lenLen > 0) ? lenLen / (nTruss - 1) : 0;
      var gradeMat = timberMaterial(roof.gradeKey || 'C16');
      var jointsById = {};
      geom.joints.forEach(function (j) { jointsById[j.id] = j; });
      var memberSec = {};
      (roof.members || []).forEach(function (m) {
        memberSec[m.id] = sectionFor(gradeMat, m.bMm || 50, m.hMm || 100);
      });
      var topElev = elevOf(topIdx) + heightOf(topIdx);
      for (var ti = 0; ti < nTruss; ti++) {
        var pos = (horizontal ? minX : minY) + ti * spacing;
        var nodeFor = {};
        geom.joints.forEach(function (j) {
          var px, py;
          if (horizontal) { px = pos; py = minY + j.x; }
          else { px = minX + j.x; py = pos; }
          nodeFor[j.id] = nodeAt(px, py, topElev + j.y);
        });
        geom.members.forEach(function (m) {
          var a = jointsById[m.from], b = jointsById[m.to];
          if (!a || !b) return;
          var sec = memberSec[m.id] || sectionFor(gradeMat, 50, 100);
          var type = m.role === 'top' ? 'TrussChord' : (m.role === 'bottom' ? 'TrussChord' : 'TrussDiagonal');
          var len = Math.hypot(b.x - a.x, b.y - a.y);
          curveMembers.push(curveRow('T' + (ti + 1) + '-' + m.id, type, sec.name, nodeFor[m.from], nodeFor[m.to], 'Z by vector', 0, 0, 1, len, 'Axial force only'));
          counts.trussMembers++;
        });
      }
      if (!isFinite(spanLen) || spanLen <= 0) omitted.push('Roof trusses — omitted: the top-floor wall bounding box could not be derived, so truss positions are unknown.');
    } else if (floorHas(topIdx) && roof && roof.type === 'timber') {
      omitted.push('Roof trusses — omitted: the timber roof is blocked or has no truss geometry (' + (roof.blockedReason || 'no geometry') + ').');
    } else if (floorHas(topIdx) && roof && roof.type === 'slab') {
      omitted.push('Roof trusses — not applicable: the roof is a concrete slab; its panels are the top-floor surface members above.');
    }

    counts.nodes = nodes.length;

    /* ---- sheets (order mirrors the official example) ---- */
    var projName = (project && project.name) || 'Arch2Struct model';
    function storeyName(fi) {
      var names = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor', 'Sixth floor'];
      return names[fi] || ('Floor ' + (fi + 1));
    }
    var sheets = [
      { name: 'Project', rows: [
        ['Name', projName],
        ['Description', 'Arch2Struct SAF export — proposal, not a design'],
        ['Project nr', ''],
        ['Created', ''],
        ['Last update', ''],
        ['Project type', 'Building construction'],
        ['Project kind', 'New building'],
        ['Building type', 'Residential'],
        ['Status', ''],
        ['Location', ''],
        ['Id', uuidFor('Project|' + projName)]
      ] },
      { name: 'Model', rows: [
        ['Name', projName],
        ['Description', 'Arch2Struct SAF export — proposal, not a design'],
        ['Discipline', 'Load-bearing structure'],
        ['Level of detail', 'Detailed'],
        ['Status', ''],
        ['Owner', ''],
        ['Revision number', ''],
        ['Created', ''],
        ['Last update', ''],
        ['Source type', 'Software'],
        ['Source application', 'Arch2Struct'],
        ['SAF Version', safVersion],
        ['Source company', ''],
        ['Global coordinate system', 'Z vertical'],
        ['LCS of cross-section', 'ZYX'],
        ['System of units', 'Metric'],
        ['National code', 'EC-Standard-EN'],
        ['Ignored objects', ''],
        ['Ignored groups', ''],
        ['Id', uuidFor('Model|' + projName)]
      ] },
      { name: 'StructuralMaterial', rows: [
        ['Name', 'Type', 'Subtype', 'Quality', 'Unit mass [kg/m3]', 'E modulus [MPa]', 'G modulus [MPa]', 'Poisson coefficient', 'Thermal expansion [1/K]', 'Design properties', 'Id']
      ].concat(materials) },
      { name: 'StructuralCrossSection', rows: [
        ['Name', 'Material', 'Cross-section Type', 'Shape', 'Parameters [mm]', 'Profile', 'Form code', 'Description ID of the profile', 'A [m2]', 'Iy [m4]', 'Iz [m4]', 'It [m4]', 'Iw [m6]', 'Wply [m3]', 'Wplz [m3]', 'Id']
      ].concat(sectionRows) },
      { name: 'StructuralPointConnection', rows: [
        ['Name', 'Coordinate X [m]', 'Coordinate Y [m]', 'Coordinate Z [m]', 'Id']
      ].concat(nodes.map(function (n) { return [n.name, n.x, n.y, n.z, uuidFor('StructuralPointConnection|' + n.name)]; })) },
      { name: 'StructuralCurveMember', rows: [
        ['Name', 'Type', 'Cross section', 'Arbitrary definition', 'Nodes', 'Segments', 'Begin node', 'End node', 'Internal nodes', 'Length [m]', 'Geometrical shape', 'LCS', 'LCS Rotation [deg]', 'Coordinate X [m]', 'Coordinate Y [m]', 'Coordinate Z [m]', 'System line', 'Structural Y Eccentricity of Beg Node [mm]', 'Structural Y Eccentricity of End Node [mm]', 'Structural Z Eccentricity of Beg Node [mm]', 'Structural Z Eccentricity of End Node [mm]', 'Analysis Y Eccentricity of Beg Node [mm]', 'Analysis Y Eccentricity of End Node [mm]', 'Analysis Z Eccentricity of Beg Node [mm]', 'Analysis Z Eccentricity of End Node [mm]', 'Layer', 'Behaviour in analysis', 'Color', 'Parent ID', 'Id']
      ].concat(curveMembers) },
      { name: 'StructuralSurfaceMember', rows: [
        ['Name', 'Type', 'Material', 'Thickness type', 'Thickness [mm]', 'System plane at', 'Nodes', 'Internal nodes', 'Edges', 'Area [m2]', 'Layer', 'LCS Type', 'Coordinate X [m]', 'Coordinate Y [m]', 'Coordinate Z [m]', 'LCS Rotation [deg]', 'Structural Z Eccentricity [mm]', 'Analysis Z Eccentricity [mm]', 'Shape', 'Behavior in analysis', 'Color', 'Parent ID', 'Id']
      ].concat(surfaceMembers) },
      { name: 'StructuralStorey', rows: [
        ['Name', 'Height level [m]', 'Id']
      ].concat(floorsToDo.map(function (fi) {
        return [storeyName(fi), r3(elevOf(fi)), uuidFor('StructuralStorey|' + storeyName(fi))];
      })) },
      { name: 'StructuralPointSupport', rows: [
        ['Name', 'Type', 'Node', 'ux', 'uy', 'uz', 'fix', 'fiy', 'fiz', 'Stiffness X [MN/m]', 'Stiffness Y [MN/m]', 'Stiffness Z [MN/m]', 'Stiffness Fix [MNm/rad]', 'Stiffness Fiy [MNm/rad]', 'Stiffness Fiz [MNm/rad]', 'Id']
      ].concat(supports) }
    ];

    var bytes = A2S.xlsx.buildWorkbook(sheets);
    var sheetCounts = {};
    sheets.forEach(function (s) { sheetCounts[s.name] = s.rows.length; });
    return {
      bytes: bytes, sheets: sheetCounts, counts: counts,
      omitted: omitted, mustVerify: mustVerify,
      materials: materials.map(function (m) { return m[0]; })
    };
  }

  A2S.saf = { buildSAF: buildSAF };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.saf;
})();
