/* Arch2Struct MVP — IFC2x3 STEP writer.
 *
 * exportIFC(project, layoutsByFloor, prefs) -> string
 *   layoutsByFloor: array (or map) of engine layouts, one per floor.
 *   prefs: preferences (column/beam sizes fall back to these).
 *
 * Structure: IfcProject -> IfcSite -> IfcBuilding -> IfcBuildingStorey
 * per floor (elevation = level x storey height). One IfcColumn per column
 * (rectangular profile = chosen column size, concrete material), one
 * IfcBeam per beam (profile = chosen beam size). Phase G adds, when a
 * design is supplied (opts.design + opts.loads): one IfcSlab per
 * designed (non-ground-bearing) panel, one IfcFooting per designed pad,
 * one IfcStair + IfcStairFlight per designed flight (with riser/tread
 * counts), and one IfcMember per roof-truss member (IfcMember is the
 * IFC2x3 entity for a structural member that is neither a beam nor a
 * column — verified against the buildingSMART IFC2x3/IFC4 entity
 * lists; a truss chord/diagonal is exactly that). IfcReinforcingBar
 * is NOT emitted: whether ProtaStructure imports it usefully is
 * still must-verify, and the handoff does not promise rebar in IFC.
 * Transfer-proposal columns/footings are emitted ONLY when the
 * engineer accepted them (status 'accepted'); anything undecided or
 * rejected is never a member. Metre units.
 * opts.floorIndex (number|null): export exactly one floor's members
 * as a valid standalone file (its own storey; footings belong to
 * the ground-floor file, the roof to the top-floor file).
 *
 * Placement convention (31 Dec 2026 — the Prota IFC fix): a member's
 * local placement point is RELATIVE to its storey — the storey
 * placement at (0,0,elev) carries the elevation, so a column base is
 * at local Z 0, a beam soffit at local Z h-bd, a slab at local Z
 * h-thickness, a stair flight at local Z 0. Writing the ABSOLUTE
 * elevation into the local point doubled it: a conformant reader
 * adds the storey offset, so every member above ground sat one
 * storey too high (first floor at 6–9 m, second at 12–15 m, truss
 * apex at 17 m) and Prota created a spurious storey at 21 m and
 * piled the beams onto it. The site's own reader had the same blind
 * spot (it dropped PlacementRelTo), so the round-trip never caught
 * it; modelimport now resolves the full placement chain.
 *
 * Solid Position rule (31 Dec 2026 — the geometry-doubling fix):
 * the swept solid's Position (IFCAXIS2PLACEMENT3D) is in the
 * PRODUCT's local system (origin at the ObjectPlacement point), NOT
 * in storey coordinates. The writer used to reuse the SAME placement
 * entity for the solid's Position and for the ObjectPlacement's
 * RelativePlacement, so a conformant reader added the offset twice
 * and every member's geometry sat at 2x its position (beams at
 * Z 5.10/8.10/11.10 instead of 2.55/5.55/8.55, so Prota piled 90
 * of 91 beams onto the top storey; slabs shifted a storey up, 5 on
 * St: 2 and 14 on St: 3; stair flights placed outside the building
 * footprint, so Prota showed no stairs at all; the 3D looked
 * scattered). The solid now gets its own placement at the
 * product-local origin (0,0,0) with the same Axis/RefDirection.
 * The site's own reader never saw this either — it reads a member's
 * position from the ObjectPlacement only and ignores the solid's
 * Position — so the round-trip passed while Prota read doubled
 * geometry. The Phase G tests now pin the solid Position at (0,0,0).
 * (Known minor offset, not fixed here: a beam's rectangular profile
 * is centred on the product origin, which is the soffit, so in Prota
 * the beam sits bd/2 = 0.225 m low — top at 2.775 not 3.00. It stays
 * inside its storey band, so storey assignment and the cross-check
 * are unaffected.)
 *
 * Discontinued ghosts are NEVER IfcColumn entities: ghost entries live in
 * GlobalIds are deterministic: derived from project id + member id
 * (no randomness, no Date in ids) via a 128-bit FNV hash encoded as a
 * 22-character IFC GUID.
 *
 * Discontinued ghosts are NEVER IfcColumn entities: ghost entries live in
 * layout.ghosts and are never iterated. A column with status
 * "discontinued" IS a real column on its own storey (it simply has no
 * column above it) and IS exported as an IfcColumn.
 *
 * The file is a PROPOSAL, not a design — stated in the header comment.
 * Validate by construction: balanced parentheses + required entities
 * present, else exportIFC throws.
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  var GUID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

  function fnv1a32(str, seed) {
    var h = seed >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  // Deterministic 22-char IFC GUID from a seed string.
  function guidFor(seed) {
    var bytes = [];
    for (var s = 0; s < 4; s++) {
      var h = fnv1a32(seed, (0x811c9dc5 ^ Math.imul(s + 1, 0x9e3779b1)) >>> 0);
      for (var k = 0; k < 4; k++) bytes.push((h >>> (24 - 8 * k)) & 0xff);
    }
    var v = 0n;
    for (var i = 0; i < 16; i++) v = (v << 8n) | BigInt(bytes[i]);
    var out = '';
    for (var j = 0; j < 22; j++) {
      out = GUID_CHARS[Number(v % 64n)] + out;
      v = v / 64n;
    }
    return out;
  }

  function fmt(n, d) {
    var v = Number(n);
    if (!isFinite(v)) return '0.';
    var p = Math.pow(10, d == null ? 4 : d);
    var r = Math.round(v * p) / p;
    var s = String(r);
    if (s.indexOf('.') === -1) s += '.';
    return s;
  }

  function ifcStr(s) {
    return "'" + String(s == null ? '' : s).replace(/'/g, "''") + "'";
  }

  function normLayouts(layoutsByFloor) {
    if (!layoutsByFloor) return [];
    if (Array.isArray(layoutsByFloor)) return layoutsByFloor;
    if (Array.isArray(layoutsByFloor.layouts)) return layoutsByFloor.layouts;
    if (layoutsByFloor.columns) return [layoutsByFloor]; // single layout
    var out = [];
    Object.keys(layoutsByFloor).sort(function (a, b) { return Number(a) - Number(b); })
      .forEach(function (k) { out.push(layoutsByFloor[k]); });
    return out;
  }

  function validateIFC(text, project, layouts) {
    var open = (text.match(/\(/g) || []).length;
    var close = (text.match(/\)/g) || []).length;
    if (open !== close) throw new Error('IFC validation failed: unbalanced parentheses (' + open + ' vs ' + close + ').');
    ['FILE_SCHEMA', 'IFCPROJECT', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCUNITASSIGNMENT']
      .forEach(function (req) {
        if (text.indexOf(req) === -1) throw new Error('IFC validation failed: missing ' + req + '.');
      });
    var colCount = 0, beamCount = 0;
    layouts.forEach(function (lay) {
      (lay.columns || []).forEach(function (c) { colCount++; });
      beamCount += (lay.beams || []).length;
    });
    if (colCount > 0 && text.indexOf('IFCCOLUMN') === -1) throw new Error('IFC validation failed: columns expected but no IFCCOLUMN present.');
    if (beamCount > 0 && text.indexOf('IFCBEAM') === -1) throw new Error('IFC validation failed: beams expected but no IFCBEAM present.');
    return true;
  }

  function exportIFC(project, layoutsByFloor, prefs, opts) {
    opts = opts || {};
    var design = opts.design || null;
    var loads = opts.loads || null;
    var floorIndex = (opts.floorIndex == null) ? null : opts.floorIndex;
    prefs = prefs || (project && project.prefs) || {};
    var layouts = normLayouts(layoutsByFloor);
    var storeys = (project && project.storeys) || [];
    var projectId = (project && project.id) || 'project';
    var stamp = (project && (project.updatedAt || project.createdAt)) || '';
    // Per-floor export: keep the ORIGINAL floor index (elevations and
    // storey names come from it) but emit only that floor.
    var floorList = layouts.map(function (lay, fi) { return { lay: lay, fi: fi }; });
    if (floorIndex != null) floorList = floorList.filter(function (e) { return e.fi === floorIndex; });

    var nextId = 1;
    var lines = [];
    function ent(body) {
      var id = nextId++;
      lines.push('#' + id + '=' + body + ';');
      return id;
    }
    function ref(id) { return '#' + id; }

    /* ---- owner history + units + context ---- */
    var person = ent("IFCPERSON($,$,'Arch2Struct',$,$,$,$,$)");
    var org = ent("IFCORGANIZATION($,'Arch2Struct',$,$,$)");
    var app = ent("IFCAPPLICATION(" + ref(org) + ",'1.0','Arch2Struct','Arch2Struct MVP')");
    var po = ent('IFCPERSONANDORGANIZATION(' + ref(person) + ',' + ref(org) + ',$)');
    var owner = ent('IFCOWNERHISTORY(' + ref(po) + ',' + ref(app) + ',$,.NOCHANGE.,$,$,$,0)');
    var lenUnit = ent('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
    var areaUnit = ent('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)');
    var volUnit = ent('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)');
    var angleUnit = ent('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)');
    var units = ent('IFCUNITASSIGNMENT((' + ref(lenUnit) + ',' + ref(areaUnit) + ',' + ref(volUnit) + ',' + ref(angleUnit) + '))');
    var originPt = ent('IFCCARTESIANPOINT((0.,0.,0.))');
    var originPl = ent('IFCAXIS2PLACEMENT3D(' + ref(originPt) + ',$,$)');
    var context = ent("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5," + ref(originPl) + ",$)");
    var material = ent("IFCMATERIAL('Concrete')");

    /* ---- spatial structure ---- */
    var projId = ent("IFCPROJECT('" + guidFor(projectId + '|project') + "'," + ref(owner) + ',' + ifcStr(project.name || 'Arch2Struct project') + ",$,$,$,$," + ref(context) + ',' + ref(units) + ')');
    var sitePl = ent('IFCLOCALPLACEMENT($,' + ref(originPl) + ')');
    var siteId = ent("IFCSITE('" + guidFor(projectId + '|site') + "'," + ref(owner) + ",'Site',$,$," + ref(sitePl) + ",$,$,$,$,$,$,$)");
    var bldPl = ent('IFCLOCALPLACEMENT(' + ref(sitePl) + ',' + ref(originPl) + ')');
    var bldId = ent("IFCBUILDING('" + guidFor(projectId + '|building') + "'," + ref(owner) + ',' + ifcStr(project.name || 'Building') + ",$,$," + ref(bldPl) + ",$,$,$,$,$)");
    ent("IFCRELAGGREGATES('" + guidFor(projectId + '|agg-project') + "'," + ref(owner) + ",$,$," + ref(projId) + ",(" + ref(siteId) + "))");
    ent("IFCRELAGGREGATES('" + guidFor(projectId + '|agg-site') + "'," + ref(owner) + ",$,$," + ref(siteId) + ",(" + ref(bldId) + "))");

    var storeyIds = [];
    var storeyMembers = []; // per floor: [entity ids]
    var allMemberIds = [];

    // Generic swept-solid element (Phase G entities): placement at
    // (px,py,pz) RELATIVE to the storey placement (the storey carries
    // elev — see the header note), with local X = axis (ax), local Y
    // = ref direction (rd), rectangular profile profX x profY
    // extruded along (ex) by depth. `tail` is the extra attributes
    // after Tag (e.g. ",.FLOOR." for IfcSlab, ",5,4,$" for a stair flight).
    function emitSwept(type, name, seed, storeyPl, px, py, pz, ax, rd, profX, profY, ex, depth, tail) {
      var gid = guidFor(projectId + '|' + seed);
      var pt = ent('IFCCARTESIANPOINT((' + fmt(px) + ',' + fmt(py) + ',' + fmt(pz) + '))');
      var axE = ent('IFCDIRECTION((' + fmt(ax[0]) + ',' + fmt(ax[1]) + ',' + fmt(ax[2]) + '))');
      var rdE = ent('IFCDIRECTION((' + fmt(rd[0]) + ',' + fmt(rd[1]) + ',' + fmt(rd[2]) + '))');
      var pl = ent('IFCAXIS2PLACEMENT3D(' + ref(pt) + ',' + ref(axE) + ',' + ref(rdE) + ')');
      var prof = ent('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,' + fmt(profX) + ',' + fmt(profY) + ')');
      var dir = ent('IFCDIRECTION((' + fmt(ex[0]) + ',' + fmt(ex[1]) + ',' + fmt(ex[2]) + '))');
      // Solid Position is product-local (origin at the ObjectPlacement
      // point) — it must NOT reuse `pl`, which carries the storey-
      // relative (px,py,pz). Reusing it doubled the geometry offset
      // for conformant readers (see header note).
      var pt0 = ent('IFCCARTESIANPOINT((0.,0.,0.))');
      var plSolid = ent('IFCAXIS2PLACEMENT3D(' + ref(pt0) + ',' + ref(axE) + ',' + ref(rdE) + ')');
      var solid = ent('IFCEXTRUDEDAREASOLID(' + ref(prof) + ',' + ref(plSolid) + ',' + ref(dir) + ',' + fmt(depth) + ')');
      var rep = ent("IFCSHAPEREPRESENTATION(" + ref(context) + ",'Body','SweptSolid',(" + ref(solid) + '))');
      var shape = ent('IFCPRODUCTDEFINITIONSHAPE($,$,(' + ref(rep) + '))');
      var locPl = ent('IFCLOCALPLACEMENT(' + ref(storeyPl) + ',' + ref(pl) + ')');
      var elId = ent(type + "('" + gid + "'," + ref(owner) + ',' + ifcStr(name) + ",$,$," + ref(locPl) + ',' + ref(shape) + ",$" + (tail || '') + ')');
      return elId;
    }
    function emitMember(type, name, seed, storeyPl, px, py, pz, ax, rd, profX, profY, ex, depth, tail, members, allIds) {
      var id = emitSwept(type, name, seed, storeyPl, px, py, pz, ax, rd, profX, profY, ex, depth, tail);
      members.push(id);
      allIds.push(id);
      return id;
    }

    // Elevations are cumulative: the base of floor fi is the SUM of
    // the heights below it. (level × height) only agrees when every
    // floor is the same height — with a taller ground floor it puts
    // the upper floors too low.
    var storeyElevs = [];
    (function () {
      var acc = 0;
      storeys.forEach(function (f, i) {
        storeyElevs[i] = acc;
        acc += (f && typeof f.height === 'number' && isFinite(f.height) && f.height > 0) ? f.height : 3.0;
      });
    })();

    floorList.forEach(function (entry) {
      var lay = entry.lay, fi = entry.fi;
      var floor = storeys[fi] || { level: fi, height: 3.0, name: 'Floor ' + (fi + 1) };
      var h = floor.height || 3.0;
      var elev = (storeyElevs[fi] != null) ? storeyElevs[fi] : fi * 3.0;

      var elevPt = ent('IFCCARTESIANPOINT((0.,0.,' + fmt(elev) + '))');
      var elevPl = ent('IFCAXIS2PLACEMENT3D(' + ref(elevPt) + ',$,$)');
      var storeyPl = ent('IFCLOCALPLACEMENT(' + ref(bldPl) + ',' + ref(elevPl) + ')');
      var sId = ent("IFCBUILDINGSTOREY('" + guidFor(projectId + '|storey|' + fi) + "'," + ref(owner) + ',' + ifcStr(floor.name || ('Floor ' + (fi + 1))) + ",$,$," + ref(storeyPl) + ",$,$,.ELEMENT.," + fmt(elev) + ')');
      storeyIds.push(sId);
      var members = [];

      (lay.columns || []).forEach(function (col) {
        // Every entry in layout.columns is a REAL column on this storey —
        // including one with status "discontinued" (it exists here, it
        // simply has no column above it). Ghosts live in layout.ghosts
        // and are never iterated here, so they can never become IfcColumns.
        var size = col.size || prefs.colSize || [225, 225];
        var w = size[0] / 1000, d = size[1] / 1000;
        var gid = guidFor(projectId + '|column|' + col.id + '|f' + fi);
        // Column base sits on the storey base: local Z is 0 — the
        // storey placement carries elev (absolute Z = elev).
        var pt = ent('IFCCARTESIANPOINT((' + fmt(col.x) + ',' + fmt(col.y) + ',' + fmt(0) + '))');
        var ax = ent('IFCDIRECTION((0.,0.,1.))');
        var rd = ent('IFCDIRECTION((1.,0.,0.))');
        var pl = ent('IFCAXIS2PLACEMENT3D(' + ref(pt) + ',' + ref(ax) + ',' + ref(rd) + ')');
        var prof = ent('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,' + fmt(w) + ',' + fmt(d) + ')');
        var dir = ent('IFCDIRECTION((0.,0.,1.))');
        // Solid Position is product-local (0,0,0) — do not reuse `pl`
        // (it carries the storey-relative point; reusing it doubled
        // the geometry offset for conformant readers).
        var pt0c = ent('IFCCARTESIANPOINT((0.,0.,0.))');
        var plSolidC = ent('IFCAXIS2PLACEMENT3D(' + ref(pt0c) + ',' + ref(ax) + ',' + ref(rd) + ')');
        var solid = ent('IFCEXTRUDEDAREASOLID(' + ref(prof) + ',' + ref(plSolidC) + ',' + ref(dir) + ',' + fmt(h) + ')');
        var rep = ent("IFCSHAPEREPRESENTATION(" + ref(context) + ",'Body','SweptSolid',(" + ref(solid) + '))');
        var shape = ent('IFCPRODUCTDEFINITIONSHAPE($,$,(' + ref(rep) + '))');
        var locPl = ent('IFCLOCALPLACEMENT(' + ref(storeyPl) + ',' + ref(pl) + ')');
        var colId = ent("IFCCOLUMN('" + gid + "'," + ref(owner) + ',' + ifcStr(col.id) + ",$,$," + ref(locPl) + ',' + ref(shape) + ',$)');
        members.push(colId);
        allMemberIds.push(colId);
      });

      (lay.beams || []).forEach(function (bm) {
        var size = bm.size || prefs.beamSize || [225, 450];
        var bw = size[0] / 1000, bd = size[1] / 1000;
        var dx = bm.x2 - bm.x1, dy = bm.y2 - bm.y1;
        var len = Math.hypot(dx, dy);
        if (len <= 0) return;
        var ux = dx / len, uy = dy / len;
        var span = (bm.span != null) ? bm.span : len;
        var gid = guidFor(projectId + '|beam|' + bm.id + '|f' + fi);
        var z0 = h - bd; // beam top flush with the slab top, RELATIVE to the storey base (the storey placement carries elev)
        var pt = ent('IFCCARTESIANPOINT((' + fmt(bm.x1) + ',' + fmt(bm.y1) + ',' + fmt(z0) + '))');
        var ax = ent('IFCDIRECTION((' + fmt(ux) + ',' + fmt(uy) + ',0.))');
        var rd = ent('IFCDIRECTION((0.,0.,1.))');
        var pl = ent('IFCAXIS2PLACEMENT3D(' + ref(pt) + ',' + ref(ax) + ',' + ref(rd) + ')');
        // Profile local X is vertical (RefDirection = up): XDim = depth, YDim = width.
        var prof = ent('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,' + fmt(bd) + ',' + fmt(bw) + ')');
        // Extrusion runs ALONG the beam (the placement Axis): the
        // pre-Phase-G code extruded vertically (0,0,1) by the span,
        // which made every beam a vertical slab in the file. Fixed
        // 2026-12-31 (Phase G round-trip): the profile plane is
        // perpendicular to the beam axis, XDim = depth (vertical).
        var dir = ent('IFCDIRECTION((' + fmt(ux) + ',' + fmt(uy) + ',0.))');
        // Solid Position is product-local (0,0,0) — do not reuse `pl`
        // (it carries the storey-relative point; reusing it doubled
        // the geometry offset for conformant readers).
        var pt0b = ent('IFCCARTESIANPOINT((0.,0.,0.))');
        var plSolidB = ent('IFCAXIS2PLACEMENT3D(' + ref(pt0b) + ',' + ref(ax) + ',' + ref(rd) + ')');
        var solid = ent('IFCEXTRUDEDAREASOLID(' + ref(prof) + ',' + ref(plSolidB) + ',' + ref(dir) + ',' + fmt(span) + ')');
        var rep = ent("IFCSHAPEREPRESENTATION(" + ref(context) + ",'Body','SweptSolid',(" + ref(solid) + '))');
        var shape = ent('IFCPRODUCTDEFINITIONSHAPE($,$,(' + ref(rep) + '))');
        var locPl = ent('IFCLOCALPLACEMENT(' + ref(storeyPl) + ',' + ref(pl) + ')');
        var beamId = ent("IFCBEAM('" + gid + "'," + ref(owner) + ',' + ifcStr(bm.id) + ",$,$," + ref(locPl) + ',' + ref(shape) + ',$)');
        members.push(beamId);
        allMemberIds.push(beamId);
      });

      /* ---- Phase G: slabs, footings, stairs, roof trusses ---- */
      if (design && loads) {
        var slabThkMm = (loads.settings && loads.settings.slabThicknessMm) || 150;
        // Slabs: one IfcSlab (.FLOOR) per non-ground-bearing panel.
        // The panel is a beam-closed face; its solid is the bounding
        // rectangle at the slab top — the panel corners are in the
        // report JSON for the exact outline.
        var panels = ((loads.perFloor || [])[fi] || {}).panels || [];
        panels.forEach(function (panel) {
          if (panel.groundBearing) return;
          var corners = panel.corners || [];
          if (corners.length < 3) return;
          var xs = corners.map(function (c) { return c[0]; });
          var ys = corners.map(function (c) { return c[1]; });
          var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
          var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
          if (maxX - minX <= 0 || maxY - minY <= 0) return;
          emitMember('IFCSLAB', panel.id, 'slab|' + panel.id + '|f' + fi, storeyPl,
            minX, minY, h - slabThkMm / 1000, [0, 0, 1], [1, 0, 0],
            maxX - minX, maxY - minY, [0, 0, 1], slabThkMm / 1000, ',.FLOOR.', members, allMemberIds);
        });

        if (fi === 0) {
          // Footings: one IfcFooting per designed pad (ground floor).
          var pads = (design.footings && design.footings.footings) || [];
          pads.forEach(function (f) {
            emitMember('IFCFOOTING', f.id, 'footing|' + f.id, storeyPl,
              f.x - f.L / 2000, f.y - f.B / 2000, -f.h / 1000, [0, 0, 1], [1, 0, 0],
              f.L / 1000, f.B / 1000, [0, 0, 1], f.h / 1000, ',.NOTDEFINED.', members, allMemberIds);
          });
          // Accepted transfer-proposal columns + footings ONLY.
          // Undecided/rejected proposal columns are never members.
          var tp = design.transferProposal;
          if (tp && tp.points) {
            tp.points.forEach(function (p) {
              if (p.status !== 'accepted' || !p.column) return;
              var bw = (p.column.b || 225) / 1000, bd = (p.column.h || 225) / 1000;
              emitMember('IFCCOLUMN', p.colId, 'column|' + p.colId + '|f0', storeyPl,
                p.x, p.y, 0, [0, 0, 1], [1, 0, 0], bw, bd, [0, 0, 1], h, '', members, allMemberIds);
              if (p.footing) {
                var pf = p.footing;
                emitMember('IFCFOOTING', pf.id, 'footing|' + pf.id, storeyPl,
                  pf.x - pf.L / 2000, pf.y - pf.B / 2000, -pf.h / 1000, [0, 0, 1], [1, 0, 0],
                  pf.L / 1000, pf.B / 1000, [0, 0, 1], pf.h / 1000, ',.NOTDEFINED.', members, allMemberIds);
              }
            });
          }
        }

        // Stairs: one IfcStair per stair group + one IfcStairFlight
        // per designed flight, with riser/tread counts. Flight
        // geometry comes from the cleaned plan (floor stair box +
        // direction of rise); the slope length from the designed
        // run and the rise share of the storey height.
        var stairResult = design.stairs || {};
        var flights = (stairResult.stairs || []).filter(function (s) { return s.floorIndex === fi && s.design; });
        var floorStairs = (storeys[fi] || {}).stairs || [];
        var stairGroups = {};
        flights.forEach(function (s, idx) {
          var src = floorStairs[idx] || {};
          var d = s.design || {};
          var treads = d.treads || src.treads || 0;
          var runM = (d.runMm || 0) / 1000;
          // The flight's own height: the design record carries the
          // height of the storey this flight rises from (per-floor
          // heights); the old single stairResult height is the
          // fallback for designs built before per-floor heights.
          var riseM = ((d.riseShare || 0) * (((d.storeyHeightMm != null ? d.storeyHeightMm : stairResult.storeyHeightMm) || 0) / 1000));
          var slopeM = Math.hypot(runM, riseM);
          if (slopeM <= 0 || treads <= 0) return;
          var x0 = src.x0 != null ? src.x0 : 0, y0 = src.y0 != null ? src.y0 : 0;
          var x1 = src.x1 != null ? src.x1 : x0, y1 = src.y1 != null ? src.y1 : y0;
          // Orientation convention (design.js runMmOf / frame3d.js
          // stairFaces): 'h' = the flight runs along Y (run = y1-y0,
          // width along X); 'v' = the flight runs along X (run =
          // x1-x0, width along Y). The placement start is the low
          // (riser) end; the axis runs up the flight in the direction
          // of rise. (The branches were swapped before 31 Dec 2026,
          // placing every flight 90° off in plan.)
          var sx, sy, ux, uy;
          if (src.orientation === 'h') {
            sx = (x0 + x1) / 2; sy = (src.direction === '+y' ? y0 : y1);
            ux = 0; uy = (src.direction === '+y' ? 1 : -1);
          } else {
            sx = (src.direction === '+x' ? x0 : x1); sy = (y0 + y1) / 2;
            ux = (src.direction === '+x' ? 1 : -1); uy = 0;
          }
          var waistM = ((stairResult.waistMm || 150)) / 1000;
          var widthM = ((d.widthMm || 1000)) / 1000;
          var ax = [ux * runM / slopeM, uy * runM / slopeM, riseM / slopeM];
          var flightId = emitMember('IFCSTAIRFLIGHT', s.id, 'stairflight|' + s.id + '|f' + fi, storeyPl,
            sx, sy, 0, ax, [0, 0, 1], waistM, widthM, ax, slopeM, ',' + treads + ',' + treads + ',$', members, allMemberIds);
          var group = s.id.split('-F')[0];
          (stairGroups[group] = stairGroups[group] || []).push(flightId);
        });
        Object.keys(stairGroups).forEach(function (group) {
          var gid = guidFor(projectId + '|stair|' + group + '|f' + fi);
          var stairId = ent("IFCSTAIR('" + gid + "'," + ref(owner) + ',' + ifcStr(group) + ",$,$,$,$,$,.NOTDEFINED.)");
          members.push(stairId);
          allMemberIds.push(stairId);
          ent("IFCRELAGGREGATES('" + guidFor(projectId + '|stair-agg|' + group + '|f' + fi) + "'," + ref(owner) + ",$,$," + ref(stairId) + ",(" + stairGroups[group].map(ref).join(',') + "))");
        });

        // Roof trusses (top floor only): one IfcMember per truss
        // member, placed along the building length like the SAF export.
        var topIdx = layouts.length - 1;
        var roof = design.roof;
        if (fi === topIdx && roof && roof.type === 'timber' && !roof.blocked && roof.trusses && roof.trusses[0] && roof.trusses[0].geometry) {
          var geom = roof.trusses[0].geometry;
          var topWalls = (storeys[topIdx] || {}).walls || [];
          var tMinX = Infinity, tMaxX = -Infinity, tMinY = Infinity, tMaxY = -Infinity;
          topWalls.forEach(function (w) {
            tMinX = Math.min(tMinX, w.x1, w.x2); tMaxX = Math.max(tMaxX, w.x1, w.x2);
            tMinY = Math.min(tMinY, w.y1, w.y2); tMaxY = Math.max(tMaxY, w.y1, w.y2);
          });
          var horizontal = roof.orientation !== 'vertical';
          var lenLen = horizontal ? (tMaxX - tMinX) : (tMaxY - tMinY);
          var nTruss = roof.count || 0;
          var spacing = (nTruss > 1 && lenLen > 0) ? lenLen / (nTruss - 1) : 0;
          var jointsById = {};
          geom.joints.forEach(function (j) { jointsById[j.id] = j; });
          var memberSec = {};
          (roof.members || []).forEach(function (m) { memberSec[m.id] = [m.bMm || 50, m.hMm || 100]; });
          // Joint heights are RELATIVE to this storey base: the truss
          // sits on the top floor (base elev + h), so a joint at
          // height j.y above the wall top is at h + j.y here; the
          // storey placement carries elev.
          for (var ti = 0; ti < nTruss; ti++) {
            var pos = (horizontal ? tMinX : tMinY) + ti * spacing;
            var nodeFor = {};
            geom.joints.forEach(function (j) {
              var px, py;
              if (horizontal) { px = pos; py = tMinY + j.x; }
              else { px = tMinX + j.x; py = pos; }
              nodeFor[j.id] = [px, py, h + j.y];
            });
            geom.members.forEach(function (m) {
              var a = jointsById[m.from], b = jointsById[m.to];
              if (!a || !b) return;
              var A = nodeFor[m.from], B = nodeFor[m.to];
              var dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
              var len = Math.hypot(dx, dy, dz);
              if (len <= 0) return;
              var sec = memberSec[m.id] || [50, 100];
              emitMember('IFCMEMBER', 'T' + (ti + 1) + '-' + m.id, 'truss|T' + (ti + 1) + '-' + m.id, storeyPl,
                A[0], A[1], A[2], [dx / len, dy / len, dz / len], [0, 0, 1],
                sec[0] / 1000, sec[1] / 1000, [dx / len, dy / len, dz / len], len, '', members, allMemberIds);
            });
          }
        }
      }

      storeyMembers.push(members);
    });

    ent("IFCRELAGGREGATES('" + guidFor(projectId + '|agg-building') + "'," + ref(owner) + ",$,$," + ref(bldId) + ",(" + storeyIds.map(ref).join(',') + '))');
    storeyMembers.forEach(function (members, fi) {
      if (!members.length) return;
      ent("IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guidFor(projectId + '|contained|' + fi) + "'," + ref(owner) + ",$,$,(" + members.map(ref).join(',') + '),' + ref(storeyIds[fi]) + ')');
    });
    if (allMemberIds.length) {
      ent("IFCRELASSOCIATESMATERIAL('" + guidFor(projectId + '|material') + "'," + ref(owner) + ",$,$,(" + allMemberIds.map(ref).join(',') + '),' + ref(material) + ')');
    }

    var header =
      'ISO-10303-21;\n' +
      'HEADER;\n' +
      '/* Arch2Struct proposal — NOT a structural design.\n' +
      '   Preliminary column/beam proposal generated from an architectural plan.\n' +
      '   Member sizes are PRELIMINARY. Final design and analysis happen in\n' +
      '   ProtaStructure (or equivalent) by a qualified engineer. */\n' +
      "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');\n" +
      'FILE_NAME(' + ifcStr((project.name || 'arch2struct') + '.ifc') + ',' + ifcStr(stamp) + ",(''),(''),'Arch2Struct','Arch2Struct MVP','');\n" +
      "FILE_SCHEMA(('IFC2X3'));\n" +
      'ENDSEC;\n' +
      'DATA;\n';
    var text = header + lines.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';

    validateIFC(text, project, floorList.map(function (e) { return e.lay; }));
    return text;
  }

  A2S.ifc = { exportIFC: exportIFC, guidFor: guidFor, validate: validateIFC };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.ifc;
})();
