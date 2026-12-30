/* Arch2Struct MVP — IFC2x3 STEP writer.
 *
 * exportIFC(project, layoutsByFloor, prefs) -> string
 *   layoutsByFloor: array (or map) of engine layouts, one per floor.
 *   prefs: preferences (column/beam sizes fall back to these).
 *
 * Structure: IfcProject -> IfcSite -> IfcBuilding -> IfcBuildingStorey
 * per floor (elevation = level x storey height). One IfcColumn per column
 * (rectangular profile = chosen column size, concrete material), one
 * IfcBeam per beam (profile = chosen beam size). Metre units.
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

  function exportIFC(project, layoutsByFloor, prefs) {
    prefs = prefs || (project && project.prefs) || {};
    var layouts = normLayouts(layoutsByFloor);
    var storeys = (project && project.storeys) || [];
    var projectId = (project && project.id) || 'project';
    var stamp = (project && (project.updatedAt || project.createdAt)) || '';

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

    layouts.forEach(function (lay, fi) {
      var floor = storeys[fi] || { level: fi, height: 3.0, name: 'Floor ' + (fi + 1) };
      var h = floor.height || 3.0;
      var elev = (floor.level == null ? fi : floor.level) * h;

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
        var pt = ent('IFCCARTESIANPOINT((' + fmt(col.x) + ',' + fmt(col.y) + ',' + fmt(elev) + '))');
        var ax = ent('IFCDIRECTION((0.,0.,1.))');
        var rd = ent('IFCDIRECTION((1.,0.,0.))');
        var pl = ent('IFCAXIS2PLACEMENT3D(' + ref(pt) + ',' + ref(ax) + ',' + ref(rd) + ')');
        var prof = ent('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,' + fmt(w) + ',' + fmt(d) + ')');
        var dir = ent('IFCDIRECTION((0.,0.,1.))');
        var solid = ent('IFCEXTRUDEDAREASOLID(' + ref(prof) + ',' + ref(pl) + ',' + ref(dir) + ',' + fmt(h) + ')');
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
        var z0 = elev + h - bd; // beam top flush with the slab top
        var pt = ent('IFCCARTESIANPOINT((' + fmt(bm.x1) + ',' + fmt(bm.y1) + ',' + fmt(z0) + '))');
        var ax = ent('IFCDIRECTION((' + fmt(ux) + ',' + fmt(uy) + ',0.))');
        var rd = ent('IFCDIRECTION((0.,0.,1.))');
        var pl = ent('IFCAXIS2PLACEMENT3D(' + ref(pt) + ',' + ref(ax) + ',' + ref(rd) + ')');
        // Profile local X is vertical (RefDirection = up): XDim = depth, YDim = width.
        var prof = ent('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,' + fmt(bd) + ',' + fmt(bw) + ')');
        var dir = ent('IFCDIRECTION((0.,0.,1.))');
        var solid = ent('IFCEXTRUDEDAREASOLID(' + ref(prof) + ',' + ref(pl) + ',' + ref(dir) + ',' + fmt(span) + ')');
        var rep = ent("IFCSHAPEREPRESENTATION(" + ref(context) + ",'Body','SweptSolid',(" + ref(solid) + '))');
        var shape = ent('IFCPRODUCTDEFINITIONSHAPE($,$,(' + ref(rep) + '))');
        var locPl = ent('IFCLOCALPLACEMENT(' + ref(storeyPl) + ',' + ref(pl) + ')');
        var beamId = ent("IFCBEAM('" + gid + "'," + ref(owner) + ',' + ifcStr(bm.id) + ",$,$," + ref(locPl) + ',' + ref(shape) + ',$)');
        members.push(beamId);
        allMemberIds.push(beamId);
      });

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

    validateIFC(text, project, layouts);
    return text;
  }

  A2S.ifc = { exportIFC: exportIFC, guidFor: guidFor, validate: validateIFC };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.ifc;
})();
