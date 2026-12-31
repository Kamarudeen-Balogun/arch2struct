/* Arch2Struct MVP — SAF export (Phase G, spec §8.2).
 *
 * SAF = Structural Analysis Format, the Excel-based open format from
 * the Nemetschek initiative (https://www.saf.guide, version 2.1.0).
 * The site writes a real .xlsx (via js/xlsx.js, a hand-built stored
 * ZIP — no CDN dependency) with these sheets:
 *
 *   Model                       rows: SAF Version 2.1.0, System of units
 *                               Metric, Global coordinate system Z vertical,
 *                               LCS of cross-section ZYX, National code
 *                               EC-BS-EN (property name col A, value col B).
 *   StructuralMaterial          Name / Type / Quality / E [MPa] / G [MPa] /
 *                               Unit mass [kg/m3] / Poisson ratio.
 *   StructuralCrossSection      Name / Material / Shape / Height [mm] /
 *                               Width [mm] / Area [mm2] / Iy [mm4] / Iz [mm4].
 *   StructuralPointConnection   Name / Coordinate X [m] / Y [m] / Z [m].
 *   StructuralCurveMember       Name / Type / Cross section / Nodes /
 *                               Beginning node / End node / Segments /
 *                               LCS / LCS Rotation [deg] /
 *                               Coordinate X/Y/Z [m] / Length [m].
 *   StructuralSurfaceMember     Name / Type / Material / Thickness type /
 *                               Thickness [mm] / System plane at / Nodes / Edges.
 *   StructuralPointSupport      Name / Node / Constraint X/Y/Z /
 *                               Rotation X/Y/Z.
 *
 * No extra sheet rides in the file. An earlier build added an
 * `A2S Notes` sheet (not a SAF sheet) listing counts, omissions and
 * must-verify items — ProtaStructure's SAF reader reads every sheet
 * in the workbook, and that sheet broke its import on 31 Dec 2026
 * ("Cannot find column 1", IndexOutOfRangeException: the sheet's
 * first row had a single column). The notes now live only in the
 * export result (shown on the Export page and in the report), never
 * inside the .xlsx. Regression test in verify-phase-g.mjs: the
 * workbook holds exactly the seven SAF sheets above, and every row
 * in every sheet carries the header's column count.
 *
 * SAF 2.0.0 compatibility (ProtaStructure's importer is 2.0.0):
 * the file declares 2.1.0, but the two things 2.0.0 required that
 * 2.1.0 dropped are kept — 'Beginning node' / 'End node' on every
 * curve member (2.1.0 renamed them 'Begin node' / 'End node' and
 * made them optional; 2.0.0 required them, and without them
 * ProtaStructure's import came in blank on 31 Dec 2026: the dialog
 * closed instantly, no members, no new storeys, no error), and the
 * Model sheet's required rows 'LCS of cross-section' (ZYX) and
 * 'National code' (EC-BS-EN — the closest valid SAF enum for a
 * British-code project; the design itself is BS 8110, stated on the
 * Export page and in the report, not in this enum).
 *
 * Verified against saf.guide 2.1.0 in this pass (see
 * analysis-factcheck.md, Phase G): the StructuralPointConnection,
 * StructuralCurveMember and StructuralSurfaceMember column lists
 * above, the Type enum for curve members (General/Beam/Column/
 * Rafter/Purlin/TrussChord/TrussDiagonal/…), the "N2; N3" node
 * format, "Line" segments, and the Model sheet's row layout.
 * NOT verified against the saf.guide 2.1.0 text in this pass, so
 * flagged must-verify in the export result, on the export page and in
 * the report: the StructuralMaterial / StructuralCrossSection /
 * StructuralPointSupport column headers (taken from the SAF-using
 * tools' published summaries), the concrete E value (20 + 0.2·fcu
 * GPa — the BS 8110-2 short-term modulus, not re-checked here),
 * and Poisson's ratio 0.2. Check the file on import into
 * ProtaStructure before relying on those three sheets.
 *
 * OMITTED, stated in the export result (shown on the Export page
 * and in the report):
 *   - RelConnectsStructuralMember — connectivity is carried by
 *     shared node names; the sheet's columns were not verified.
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
    var layouts = normLayouts(layoutsByFloor);
    var prefs = opts.prefs || (project && project.prefs) || {};
    var storeys = (project && project.storeys) || [];
    var settings = (loads && loads.settings) || {};
    var fcu = settings.fcu || 30;
    var fy = settings.fy || 460;

    var omitted = [
      'RelConnectsStructuralMember — omitted: connectivity is carried by shared node names; the sheet columns were not verified against saf.guide 2.1.0 in this pass.',
      'Loads (load cases and actions) — omitted: not verified in this pass. Carry the report JSON alongside this file; no loads are invented.',
      'Stairs — omitted: no stair entity in the verified SAF subset.',
      'Footings as members — omitted: pads are not curve/surface members. Their bases are the fixed support nodes; pad sizes are in the report JSON.'
    ];
    var mustVerify = [
      'StructuralMaterial / StructuralCrossSection / StructuralPointSupport column headers — not verified against the saf.guide 2.1.0 text in this pass; check on import into ProtaStructure before relying on them.',
      'Concrete modulus E = 20 + 0.2·fcu GPa (C30 → 26,000 MPa) — the BS 8110-2 short-term modulus, not re-checked in this pass.',
      "Poisson's ratio 0.2 for concrete — not verified in this pass."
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
      sectionRows.push([name, material, 'Rectangle', hMm, wMm, rec.area, rec.iy, rec.iz]);
      return rec;
    }

    var materials = [];
    function addMaterial(name, type, quality, e, g, mass, poisson) {
      materials.push([name, type, quality, e, g, mass, poisson]);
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
      var known = {
        C16: { e: 8800, mass: 370 }, C24: { e: 10800, mass: 420 }, TR26: { e: 11000, mass: 450 }
      };
      var k = known[gradeKey] || { e: '', mass: '' };
      var name = 'TIMBER-' + gradeKey;
      addMaterial(name, 'Timber', gradeKey, k.e, '', k.mass, '');
      timberGrades[gradeKey] = name;
      return name;
    }

    /* ---- members ---- */
    var curveMembers = []; // rows
    var surfaceMembers = [];
    var supports = [];
    var counts = { nodes: 0, columns: 0, beams: 0, slabs: 0, trussMembers: 0, supports: 0, proposalColumns: 0 };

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
        curveMembers.push([col.id + '-F' + (fi + 1), 'Column', sec.name, n0.name + '; ' + n1.name, n0.name, n1.name, 'Line',
          'y by vector', 0, 0, 1, 0, r3(h)]);
        counts.columns++;
      });
      (lay.beams || []).forEach(function (bm) {
        var len = Math.hypot(bm.x2 - bm.x1, bm.y2 - bm.y1);
        if (len <= 0) return;
        var s = beamSection(fi, bm);
        var sec = sectionFor('CONC-C' + fcu, s[0], s[1]);
        var z = elev + h - s[1] / 1000;
        var n0 = nodeAt(bm.x1, bm.y1, z), n1 = nodeAt(bm.x2, bm.y2, z);
        curveMembers.push([bm.id + '-F' + (fi + 1), 'Beam', sec.name, n0.name + '; ' + n1.name, n0.name, n1.name, 'Line',
          'z by vector', 0, 0, 0, 1, r3(len)]);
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
          var edges = corners.map(function () { return 'Line'; }).join('; ');
          surfaceMembers.push([panel.id + '-F' + (fi + 1), 'Plate', 'CONC-C' + fcu, 'Constant', slabThk, 'Top',
            ns.join('; '), edges]);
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
        supports.push(['SUP-' + f.id, n.name, 'Fixed', 'Fixed', 'Fixed', 'Fixed', 'Fixed', 'Fixed']);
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
        curveMembers.push([p.colId + '-F1', 'Column', sec.name, n0.name + '; ' + n1.name, n0.name, n1.name, 'Line',
          'y by vector', 0, 0, 1, 0, r3(h0)]);
        counts.columns++; counts.proposalColumns++;
        if (p.footing) {
          var depthM = (p.footing.h || 600) / 1000;
          var n = nodeAt(p.x, p.y, -depthM);
          supports.push(['SUP-' + p.footing.id, n.name, 'Fixed', 'Fixed', 'Fixed', 'Fixed', 'Fixed', 'Fixed']);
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
          curveMembers.push(['T' + (ti + 1) + '-' + m.id, type, sec.name,
            nodeFor[m.from].name + '; ' + nodeFor[m.to].name, nodeFor[m.from].name, nodeFor[m.to].name, 'Line',
            'z by vector', 0, 0, 0, 1, r3(len)]);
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

    /* ---- sheets ---- */
    var sheets = [
      { name: 'Model', rows: [
        ['SAF Version', '2.1.0'],
        ['System of units', 'Metric'],
        ['Global coordinate system', 'Z vertical'],
        ['LCS of cross-section', 'ZYX'],
        ['National code', 'EC-BS-EN']
      ] },
      { name: 'StructuralMaterial', rows: [
        ['Name', 'Type', 'Quality', 'E [MPa]', 'G [MPa]', 'Unit mass [kg/m3]', 'Poisson ratio']
      ].concat(materials) },
      { name: 'StructuralCrossSection', rows: [
        ['Name', 'Material', 'Shape', 'Height [mm]', 'Width [mm]', 'Area [mm2]', 'Iy [mm4]', 'Iz [mm4]']
      ].concat(sectionRows) },
      { name: 'StructuralPointConnection', rows: [
        ['Name', 'Coordinate X [m]', 'Coordinate Y [m]', 'Coordinate Z [m]']
      ].concat(nodes.map(function (n) { return [n.name, n.x, n.y, n.z]; })) },
      { name: 'StructuralCurveMember', rows: [
        ['Name', 'Type', 'Cross section', 'Nodes', 'Beginning node', 'End node', 'Segments', 'LCS', 'LCS Rotation [deg]', 'Coordinate X [m]', 'Coordinate Y [m]', 'Coordinate Z [m]', 'Length [m]']
      ].concat(curveMembers) },
      { name: 'StructuralSurfaceMember', rows: [
        ['Name', 'Type', 'Material', 'Thickness type', 'Thickness [mm]', 'System plane at', 'Nodes', 'Edges']
      ].concat(surfaceMembers) },
      { name: 'StructuralPointSupport', rows: [
        ['Name', 'Node', 'Constraint X', 'Constraint Y', 'Constraint Z', 'Rotation X', 'Rotation Y', 'Rotation Z']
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
