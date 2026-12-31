/* Arch2Struct MVP — ProtaStructure import (Phase G, spec §15).
 *
 * The user exports IFC (2x3) or SAF (.xlsx) from ProtaStructure and
 * uploads that file. The native ProtaStructure project file (.pst)
 * is proprietary and cannot be read by any other software — the
 * import page says this plainly, and a .pst (or any file that is not
 * IFC/SAF, or that fails to parse) is rejected with a plain error
 * naming the problem. Never a silent partial import: a member the
 * site cannot map is listed under `unmapped` with its reason.
 *
 * API (UMD):
 *   parseIFC(text, fileName) -> model
 *   parseSAF(bytes, inflate, fileName) -> model  (inflate: see js/xlsx.js)
 *   modelChecks(model) -> { checks: [...], summary }
 *   applyModelFix(model, fixId) -> { model, applied, message }
 *   toProject(model, name) -> { project, layouts }
 *     Synthesises an Arch2Struct project in its OWN project (project
 *     isolation — never merged into another project) whose layouts
 *     are the imported members, so the site's own Loads/Beams/…
 *     pages and computeDesign can run on it once the engineer
 *     enters the gated inputs (bearing pressure, wind, storey
 *     height — gated exactly as in Phases A/D/E).
 *
 * Model shape:
 *   { format:'ifc'|'saf', fileName, storeys:[{name,elevation}],
 *     columns:[{id,x,y,z0,z1,wMm,dMm,storey}],
 *     beams:[{id,x1,y1,z1,x2,y2,z2,wMm,dMm,storey}],
 *     slabs:[{id,corners:[[x,y,z]...],thicknessMm,storey}],
 *     footings:[{id,x,y,z,L,B,h,storey}],
 *     stairs:[{id,x,y,z,risers,treads,widthMm,storey}],
 *     trussMembers:[{id,x1,y1,z1,x2,y2,z2,wMm,dMm,storey}],
 *     supports:[{node:[x,y,z],constraints:{x,y,z,rx,ry,rz}}],
 *     unmapped:[{type,id,reason}] }
 *
 * Model checks (mirroring ProtaStructure's Building Model Check
 * categories, spec §15 — the full Prota list was checked against
 * Prota's own documentation; the checks below are the ones this
 * phase can verify from an IFC/SAF file, each listed with its
 * result; anything not implemented is listed "not checked" with
 * the reason):
 *   duplicate-members, zero-length-members, duplicate-labels,
 *   unconnected-nodes, members-without-support, overlapping-members,
 *   columns-with-no-beam-or-slab, members-outside-storey-range,
 *   invalid-slab-polygons, small-slabs, axis-checks (not checked —
 *   no axis data in an IFC/SAF export), overlapping-slabs (not
 *   checked — slab overlap needs the full polygon set; listed).
 * Fix proposals: duplicate / zero-length members can be removed
 * with one tap (Fix it), a missing support can be added, a
 * duplicate label can be renamed. Everything else is "needs the
 * engineer — here is what is wrong and what to check".
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  function r2(v) { return Math.round(v * 100) / 100; }
  function r3(v) { return Math.round(v * 1000) / 1000; }
  function dist3(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
  function key3(p) { return r2(p[0]) + ',' + r2(p[1]) + ',' + r2(p[2]); }
  function key2(p) { return r2(p[0]) + ',' + r2(p[1]); }

  function emptyModel(format, fileName) {
    return {
      format: format, fileName: fileName || '',
      storeys: [], columns: [], beams: [], slabs: [], footings: [],
      stairs: [], trussMembers: [], supports: [], unmapped: []
    };
  }

  /* ---------- STEP (IFC) parsing ---------- */

  // Split a STEP file into entities: id -> { type, args } where args
  // is the raw argument string (quotes/parens respected by the
  // caller where needed).
  function parseStep(text) {
    var entities = {};
    var re = /#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(([\s\S]*?)\);\s*(?=#\d+\s*=|$)/g, m;
    // The lazy match above can stop early on nested ');' — re-scan
    // with a paren-depth walk instead for safety.
    entities = {};
    var i = 0, n = text.length;
    while (i < n) {
      var hash = text.indexOf('#', i);
      if (hash === -1) break;
      var eq = text.indexOf('=', hash);
      if (eq === -1) break;
      var id = text.slice(hash + 1, eq).trim();
      if (!/^\d+$/.test(id)) { i = eq + 1; continue; }
      var j = eq + 1;
      while (j < n && /\s/.test(text[j])) j++;
      var typeStart = j;
      while (j < n && /[A-Z0-9_]/.test(text[j])) j++;
      var type = text.slice(typeStart, j);
      while (j < n && /\s/.test(text[j])) j++;
      if (text[j] !== '(') { i = j + 1; continue; }
      var depth = 0, inStr = false, k = j;
      for (; k < n; k++) {
        var ch = text[k];
        if (inStr) { if (ch === "'") inStr = false; }
        else if (ch === "'") inStr = true;
        else if (ch === '(') depth++;
        else if (ch === ')') { depth--; if (depth === 0) break; }
      }
      if (k >= n) break;
      entities[id] = { type: type, args: text.slice(j + 1, k) };
      i = k + 1;
    }
    return entities;
  }

  // Top-level comma split (respects nesting + quoted strings).
  function splitArgs(s) {
    var out = [], depth = 0, inStr = false, cur = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (inStr) { cur += ch; if (ch === "'") inStr = false; continue; }
      if (ch === "'") { inStr = true; cur += ch; continue; }
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim() !== '' || out.length) out.push(cur.trim());
    return out;
  }

  function unquote(s) {
    s = (s || '').trim();
    if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") return s.slice(1, -1).replace(/''/g, "'");
    return s;
  }

  function refId(s) {
    var m = /^#(\d+)$/.exec((s || '').trim());
    return m ? m[1] : null;
  }

  function parseIFC(text, fileName) {
    if (typeof text !== 'string' || text.indexOf('ISO-10303-21') === -1) {
      throw new Error('Not an IFC file: the file does not start with the STEP header (ISO-10303-21). Export IFC 2x3 from ProtaStructure and upload that file.');
    }
    if (text.indexOf('IFC2X3') === -1 && text.indexOf('IFC4') === -1) {
      throw new Error('Not a recognised IFC schema: the file header names neither IFC2X3 nor IFC4. Export IFC 2x3 from ProtaStructure and upload that file.');
    }
    var entities = parseStep(text);
    var model = emptyModel('ifc', fileName);
    function pointOf(id) {
      var e = entities[id];
      if (!e || e.type !== 'IFCCARTESIANPOINT') return null;
      var nums = e.args.replace(/[()]/g, ' ').split(',').map(function (v) { return parseFloat(v); });
      if (nums.length < 3 || nums.some(function (v) { return !isFinite(v); })) return null;
      return [nums[0], nums[1], nums[2]];
    }
    function placementOf(id) {
      var e = entities[id];
      if (!e) return null;
      if (e.type === 'IFCAXIS2PLACEMENT3D') {
        var a = splitArgs(e.args);
        return { point: pointOf(refId(a[0])), axis: a[1] || null, refDir: a[2] || null };
      }
      if (e.type === 'IFCLOCALPLACEMENT') {
        // Resolve the FULL chain: absolute point = PlacementRelTo
        // point + RelativePlacement point. The old code returned only
        // the relative point and dropped PlacementRelTo, so a member
        // nested under a storey placement read its storey-relative Z
        // as absolute — the same blind spot that let the writer's
        // doubled Z pass the round-trip test (31 Dec 2026: first-floor
        // members at 6–9 m, second at 12–15 m, truss apex at 17 m).
        // Parent frames here are pure translations (storey / building
        // / site), so the points add; the member's own axis/refDir
        // are kept from the relative placement.
        var b = splitArgs(e.args);
        var rel = placementOf(refId(b[1]));
        var parent = (b[0] && b[0] !== '$') ? placementOf(refId(b[0])) : null;
        if (!rel) return parent;
        if (!parent || !parent.point) return rel;
        if (!rel.point) return parent;
        return { point: [parent.point[0] + rel.point[0], parent.point[1] + rel.point[1], parent.point[2] + rel.point[2]], axis: rel.axis, refDir: rel.refDir };
      }
      return null;
    }
    function dirOf(refStr) {
      // IFCDIRECTION((x,y,z)) or a reference to one.
      if (!refStr || refStr === '$') return null;
      var id = refId(refStr);
      if (id && entities[id] && entities[id].type === 'IFCDIRECTION') {
        var nums = entities[id].args.replace(/[()]/g, ' ').split(',').map(function (v) { return parseFloat(v); });
        return nums.length >= 3 ? [nums[0], nums[1], nums[2]] : null;
      }
      var m = /\(([^()]*)\)/.exec(refStr);
      if (m) {
        var ns = m[1].split(',').map(function (v) { return parseFloat(v); });
        if (ns.length >= 3 && ns.every(isFinite)) return ns;
      }
      return null;
    }
    function profileDims(shapeId) {
      // shapeId -> IFCPRODUCTDEFINITIONSHAPE -> IFCSHAPEREPRESENTATION
      // -> IFCEXTRUDEDAREASOLID(#profile, #placement, #dir, depth)
      var shape = entities[shapeId];
      if (!shape) return null;
      var reps = splitArgs(shape.args);
      var repList = reps[2] || '';
      var repIds = (repList.match(/#\d+/g) || []).map(function (s) { return s.slice(1); });
      for (var i = 0; i < repIds.length; i++) {
        var rep = entities[repIds[i]];
        if (!rep) continue;
        var items = (splitArgs(rep.args)[3] || '').match(/#\d+/g) || [];
        for (var j = 0; j < items.length; j++) {
          var solid = entities[items[j].slice(1)];
          if (!solid || solid.type !== 'IFCEXTRUDEDAREASOLID') continue;
          var sa = splitArgs(solid.args);
          var prof = entities[refId(sa[0])];
          var depth = parseFloat(sa[3]);
          var dims = null;
          if (prof && prof.type === 'IFCRECTANGLEPROFILEDEF') {
            var pa = splitArgs(prof.args);
            dims = { x: parseFloat(pa[3]), y: parseFloat(pa[4]) };
          }
          var pl = placementOf(refId(sa[1]));
          return { dims: dims, depth: depth, placement: pl, dir: dirOf(sa[2]) };
        }
      }
      return null;
    }
    function storeyOf(memberId) {
      // IFRELCONTAINEDINSPATIALSTRUCTURE lists member ids -> storey id.
      var found = null;
      Object.keys(entities).forEach(function (id) {
        var e = entities[id];
        if (e.type !== 'IFCRELCONTAINEDINSPATIALSTRUCTURE') return;
        var a = splitArgs(e.args);
        var members = (a[4] || '').match(/#\d+/g) || [];
        if (members.indexOf('#' + memberId) !== -1) found = refId(a[5]);
      });
      return found;
    }

    // Storeys first (elevation = last arg of IFCBUILDINGSTOREY).
    var storeyIndex = {};
    Object.keys(entities).forEach(function (id) {
      var e = entities[id];
      if (e.type !== 'IFCBUILDINGSTOREY') return;
      var a = splitArgs(e.args);
      var name = unquote(a[2]) || ('Storey ' + (model.storeys.length + 1));
      var elev = parseFloat(a[a.length - 1]);
      storeyIndex[id] = model.storeys.length;
      model.storeys.push({ name: name, elevation: isFinite(elev) ? elev : model.storeys.length * 3 });
    });
    if (!model.storeys.length) model.storeys.push({ name: 'Ground floor', elevation: 0 });
    function storeyIdxFor(memberId) {
      var sid = storeyOf(memberId);
      if (sid != null && storeyIndex[sid] != null) return storeyIndex[sid];
      return 0;
    }

    Object.keys(entities).forEach(function (id) {
      var e = entities[id];
      var a = splitArgs(e.args);
      var name = unquote(a[2]) || e.type + '-' + id;
      var place = placementOf(refId(a[5]));
      var prof = profileDims(refId(a[6]));
      function baseRec() {
        return { id: name, storey: storeyIdxFor(id) };
      }
      if (e.type === 'IFCCOLUMN' || e.type === 'IFCBEAM' || e.type === 'IFCMEMBER') {
        if (!place || !place.point || !prof || !isFinite(prof.depth)) {
          model.unmapped.push({ type: e.type, id: name, reason: 'No placement or extrusion found — the member has no geometry the site can read.' });
          return;
        }
        var p0 = place.point;
        var dir = prof.dir || [0, 0, 1];
        var p1 = [p0[0] + dir[0] * prof.depth, p0[1] + dir[1] * prof.depth, p0[2] + dir[2] * prof.depth];
        var w = prof.dims ? prof.dims.x * 1000 : 225, d = prof.dims ? prof.dims.y * 1000 : 225;
        if (e.type === 'IFCMEMBER') {
          var tr = baseRec();
          tr.x1 = r3(p0[0]); tr.y1 = r3(p0[1]); tr.z1 = r3(p0[2]);
          tr.x2 = r3(p1[0]); tr.y2 = r3(p1[1]); tr.z2 = r3(p1[2]);
          tr.wMm = Math.round(w); tr.dMm = Math.round(d);
          model.trussMembers.push(tr);
        } else if (e.type === 'IFCCOLUMN' || (e.type !== 'IFCBEAM' && Math.abs(dir[2]) > 0.9)) {
          var rec = baseRec();
          rec.x = r3(p0[0]); rec.y = r3(p0[1]); rec.z0 = r3(Math.min(p0[2], p1[2])); rec.z1 = r3(Math.max(p0[2], p1[2]));
          rec.wMm = Math.round(w); rec.dMm = Math.round(d);
          model.columns.push(rec);
        } else {
          var bm = baseRec();
          bm.x1 = r3(p0[0]); bm.y1 = r3(p0[1]); bm.z1 = r3(p0[2]);
          bm.x2 = r3(p1[0]); bm.y2 = r3(p1[1]); bm.z2 = r3(p1[2]);
          bm.wMm = Math.round(w); bm.dMm = Math.round(d);
          model.beams.push(bm);
        }
        return;
      }
      if (e.type === 'IFCSLAB' || e.type === 'IFCFOOTING') {
        if (!place || !place.point || !prof || !prof.dims || !isFinite(prof.depth)) {
          model.unmapped.push({ type: e.type, id: name, reason: 'No rectangular profile found — the slab/footing outline cannot be read.' });
          return;
        }
        var q0 = place.point;
        var refDir = dirOf(place.refDir) || [1, 0, 0];
        // Rectangle corners in plan from the profile dims and the
        // reference direction (profile X along refDir, Y across).
        var ux = refDir[0], uy = refDir[1];
        var vx = -uy, vy = ux;
        var hw = prof.dims.x / 2, hd = prof.dims.y / 2;
        var corners = [
          [q0[0] - ux * hw - vx * hd, q0[1] - uy * hw - vy * hd, q0[2]],
          [q0[0] + ux * hw - vx * hd, q0[1] + uy * hw - vy * hd, q0[2]],
          [q0[0] + ux * hw + vx * hd, q0[1] + uy * hw + vy * hd, q0[2]],
          [q0[0] - ux * hw + vx * hd, q0[1] - uy * hw + vy * hd, q0[2]]
        ].map(function (c) { return [r3(c[0]), r3(c[1]), r3(c[2])]; });
        if (e.type === 'IFCSLAB') {
          var sl = baseRec();
          sl.corners = corners; sl.thicknessMm = Math.round(prof.depth * 1000);
          model.slabs.push(sl);
        } else {
          var ft = baseRec();
          ft.x = r3(q0[0]); ft.y = r3(q0[1]); ft.z = r3(q0[2]);
          ft.L = Math.round(prof.dims.x * 1000); ft.B = Math.round(prof.dims.y * 1000);
          ft.h = Math.round(prof.depth * 1000);
          model.footings.push(ft);
        }
        return;
      }
      if (e.type === 'IFCSTAIRFLIGHT') {
        if (!place || !place.point || !prof || !isFinite(prof.depth)) {
          model.unmapped.push({ type: e.type, id: name, reason: 'No placement or extrusion found — the flight geometry cannot be read.' });
          return;
        }
        var s0 = place.point;
        var sdir = prof.dir || [1, 0, 0];
        var st = baseRec();
        st.x = r3(s0[0]); st.y = r3(s0[1]); st.z = r3(s0[2]);
        st.x2 = r3(s0[0] + sdir[0] * prof.depth); st.y2 = r3(s0[1] + sdir[1] * prof.depth); st.z2 = r3(s0[2] + sdir[2] * prof.depth);
        st.risers = parseInt(a[8], 10) || null; st.treads = parseInt(a[9], 10) || null;
        st.widthMm = prof.dims ? Math.round(prof.dims.y * 1000) : null;
        model.stairs.push(st);
        return;
      }
      if (e.type === 'IFCSTAIR') {
        // IfcStair aggregates flights; the flights carry the geometry.
        return;
      }
      if (/^IFC(BEAM|COLUMN|SLAB|FOOTING|MEMBER|STAIR|WALL|PLATE|ROOF)/.test(e.type)) {
        model.unmapped.push({ type: e.type, id: name, reason: 'This IFC2x3 element type is not mapped to the site model in this phase.' });
      }
    });

    if (!model.columns.length && !model.beams.length && !model.slabs.length && !model.footings.length) {
      throw new Error('The IFC file parsed, but it contains no columns, beams, slabs or footings the site can use. Check that the export is an IFC 2x3 Coordination View from ProtaStructure, not an empty or view-only file.');
    }
    return model;
  }

  /* ---------- SAF parsing ---------- */

  function parseSAF(bytes, inflate, fileName) {
    if (!A2S.xlsx || !A2S.xlsx.parseWorkbookEntries) throw new Error('The .xlsx reader is not loaded (js/xlsx.js).');
    var entries;
    try {
      entries = A2S.xlsx.readZipEntries(bytes, inflate);
    } catch (e) {
      throw new Error('Not a readable SAF file: ' + e.message + ' Export SAF (.xlsx) from ProtaStructure and upload that file.');
    }
    return parseSAFModel(entries, fileName);
  }

  // Browser path: DecompressionStream inflates the entries.
  // Returns a Promise<model>.
  function parseSAFAsync(bytes, fileName) {
    if (!A2S.xlsx || !A2S.xlsx.readZipEntriesAsync) return Promise.reject(new Error('The .xlsx reader is not loaded (js/xlsx.js).'));
    return A2S.xlsx.readZipEntriesAsync(bytes).then(function (entries) {
      return parseSAFModel(entries, fileName);
    }).catch(function (e) {
      throw new Error('Not a readable SAF file: ' + e.message + ' Export SAF (.xlsx) from ProtaStructure and upload that file.');
    });
  }

  function parseSAFModel(entries, fileName) {
    var wb;
    try {
      wb = A2S.xlsx.parseWorkbookEntries(entries);
    } catch (e) {
      throw new Error('Not a readable SAF file: ' + e.message + ' Export SAF (.xlsx) from ProtaStructure and upload that file.');
    }
    var sheets = wb.sheets;
    if (!sheets.StructuralPointConnection && !sheets.StructuralCurveMember) {
      throw new Error('Not a SAF file: the workbook has no StructuralPointConnection or StructuralCurveMember sheet. Export SAF (.xlsx) from ProtaStructure and upload that file.');
    }
    var model = emptyModel('saf', fileName);
    model.storeys.push({ name: 'Ground floor', elevation: 0 });
    function rowsOf(name) {
      var rows = sheets[name] || [];
      if (!rows.length) return { header: [], data: [] };
      return { header: rows[0].map(function (h) { return String(h); }), data: rows.slice(1) };
    }
    function colIdx(header, wanted) {
      for (var i = 0; i < header.length; i++) {
        if (header[i].toLowerCase().indexOf(wanted.toLowerCase()) !== -1) return i;
      }
      return -1;
    }
    var nodes = {};
    var pc = rowsOf('StructuralPointConnection');
    if (pc.data.length) {
      var ix = colIdx(pc.header, 'Coordinate X'), iy = colIdx(pc.header, 'Coordinate Y'), iz = colIdx(pc.header, 'Coordinate Z');
      pc.data.forEach(function (r) {
        var name = String(r[0] || '');
        if (!name) return;
        nodes[name] = [parseFloat(r[ix]) || 0, parseFloat(r[iy]) || 0, parseFloat(r[iz]) || 0];
      });
    }
    // Sections: name -> {wMm,hMm,material}
    var sections = {};
    var cs = rowsOf('StructuralCrossSection');
    if (cs.data.length) {
      // Parameters [mm] is 'H;B' for a parametric rectangle (SAF 2.1.0);
      // Height/Width columns are the old Arch2Struct layout, kept as fallback.
      var ip = colIdx(cs.header, 'Parameters'), ih = colIdx(cs.header, 'Height'), iw = colIdx(cs.header, 'Width'), im = colIdx(cs.header, 'Material');
      cs.data.forEach(function (r) {
        var hMm = 0, wMm = 0;
        if (ip >= 0 && String(r[ip] || '').indexOf(';') !== -1) {
          var parts = String(r[ip]).split(';');
          hMm = parseFloat(parts[0]) || 0; wMm = parseFloat(parts[1]) || 0;
        }
        if ((!hMm || !wMm) && ih >= 0) hMm = parseFloat(r[ih]) || hMm;
        if ((!hMm || !wMm) && iw >= 0) wMm = parseFloat(r[iw]) || wMm;
        sections[String(r[0] || '')] = {
          hMm: hMm,
          wMm: wMm,
          material: im >= 0 ? String(r[im] || '') : ''
        };
      });
    }
    var cm = rowsOf('StructuralCurveMember');
    // Nodes by header name (index 4 in the 30-column layout, 3 in the old
    // 13-column layout); the split trims, so 'N1;N2' and 'N1; N2' both read.
    var cmNodes = colIdx(cm.header, 'Nodes');
    cm.data.forEach(function (r) {
      var name = String(r[0] || '');
      var type = String(r[1] || '');
      var secName = String(r[2] || '');
      var nodeList = String(cmNodes >= 0 ? r[cmNodes] : r[3] || '').split(';').map(function (s) { return s.trim(); }).filter(Boolean);
      if (nodeList.length < 2 || !nodes[nodeList[0]] || !nodes[nodeList[nodeList.length - 1]]) {
        model.unmapped.push({ type: 'StructuralCurveMember', id: name, reason: 'Its end nodes are not in StructuralPointConnection — the member cannot be placed.' });
        return;
      }
      var a = nodes[nodeList[0]], b = nodes[nodeList[nodeList.length - 1]];
      var sec = sections[secName] || { wMm: 225, hMm: 225 };
      var vertical = Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;
      if (/rafter|purlin|truss/i.test(type)) {
        model.trussMembers.push({ id: name, x1: r3(a[0]), y1: r3(a[1]), z1: r3(a[2]), x2: r3(b[0]), y2: r3(b[1]), z2: r3(b[2]), wMm: sec.wMm || 50, dMm: sec.hMm || 100, storey: 0 });
      } else if (/column/i.test(type) || vertical) {
        model.columns.push({ id: name, x: r3(a[0]), y: r3(a[1]), z0: r3(Math.min(a[2], b[2])), z1: r3(Math.max(a[2], b[2])), wMm: sec.wMm || 225, dMm: sec.hMm || 225, storey: 0 });
      } else {
        model.beams.push({ id: name, x1: r3(a[0]), y1: r3(a[1]), z1: r3(a[2]), x2: r3(b[0]), y2: r3(b[1]), z2: r3(b[2]), wMm: sec.wMm || 225, dMm: sec.hMm || 450, storey: 0 });
      }
    });
    var sm = rowsOf('StructuralSurfaceMember');
    var smNodes = colIdx(sm.header, 'Nodes'), smThk = colIdx(sm.header, 'Thickness [mm]');
    sm.data.forEach(function (r) {
      var name = String(r[0] || '');
      var nodeList = String(smNodes >= 0 ? r[smNodes] : r[6] || '').split(';').map(function (s) { return s.trim(); }).filter(Boolean);
      var corners = nodeList.map(function (n) { return nodes[n]; }).filter(Boolean);
      if (corners.length < 3) {
        model.unmapped.push({ type: 'StructuralSurfaceMember', id: name, reason: 'Fewer than three of its nodes are in StructuralPointConnection — the slab outline cannot be read.' });
        return;
      }
      model.slabs.push({ id: name, corners: corners.map(function (c) { return [r3(c[0]), r3(c[1]), r3(c[2])]; }),
        thicknessMm: parseFloat(smThk >= 0 ? r[smThk] : r[4]) || 150, storey: 0 });
    });
    var sp = rowsOf('StructuralPointSupport');
    // Standard layout: Name / Type / Node / ux / uy / uz / fix / fiy / fiz …
    // read by header name; the old Arch2Struct layout (Node at index 1,
    // constraints at 2–4) is the positional fallback.
    var spNode = colIdx(sp.header, 'Node'), spUx = colIdx(sp.header, 'ux'), spUy = colIdx(sp.header, 'uy'), spUz = colIdx(sp.header, 'uz');
    sp.data.forEach(function (r) {
      var nodeName = String((spNode >= 0 ? r[spNode] : r[1]) || '');
      if (nodes[nodeName]) model.supports.push({ node: nodes[nodeName], constraints: {
        x: String((spUx >= 0 ? r[spUx] : r[2]) || ''), y: String((spUy >= 0 ? r[spUy] : r[3]) || ''), z: String((spUz >= 0 ? r[spUz] : r[4]) || '')
      } });
    });
    // Storeys from the node elevations: one storey per distinct
    // base elevation (ground = lowest).
    var elevs = {};
    model.columns.forEach(function (c) { elevs[r2(c.z0)] = true; });
    var sorted = Object.keys(elevs).map(Number).sort(function (a, b) { return a - b; });
    if (sorted.length > 1) {
      model.storeys = sorted.map(function (e, i) {
        return { name: i === 0 ? 'Ground floor' : (i === 1 ? 'First floor' : 'Second floor'), elevation: e };
      });
      var all = model.columns.concat(model.beams);
      all.forEach(function (m) {
        var z = m.z0 != null ? m.z0 : m.z1;
        var si = 0;
        sorted.forEach(function (e, i) { if (z >= e - 0.01) si = i; });
        m.storey = si;
      });
    }
    if (!model.columns.length && !model.beams.length && !model.slabs.length) {
      throw new Error('The SAF file parsed, but it contains no columns, beams or slabs the site can use. Check that the export is a SAF file from ProtaStructure with an analytical model in it.');
    }
    return model;
  }

  /* ---------- model checks ---------- */

  function memberEnds(m) {
    if (m.x != null) return [[m.x, m.y, m.z0], [m.x, m.y, m.z1]]; // column
    return [[m.x1, m.y1, m.z1], [m.x2, m.y2, m.z2]]; // beam / truss
  }

  function modelChecks(model) {
    var checks = [];
    function push(check, status, items, reason, fix) {
      checks.push({ check: check, status: status, items: items || [], reason: reason || null, fix: fix || null });
    }
    var allMembers = [];
    model.columns.forEach(function (m) { allMembers.push({ kind: 'column', rec: m }); });
    model.beams.forEach(function (m) { allMembers.push({ kind: 'beam', rec: m }); });
    model.trussMembers.forEach(function (m) { allMembers.push({ kind: 'truss', rec: m }); });

    // Duplicate members: same kind, same ends (0.01 m), same section.
    var seen = {}, dups = [];
    allMembers.forEach(function (m) {
      var ends = memberEnds(m.rec);
      var k = m.kind + '|' + key3(ends[0]) + '|' + key3(ends[1]) + '|' + (m.rec.wMm || '') + 'x' + (m.rec.dMm || '');
      if (seen[k]) dups.push({ id: m.rec.id, duplicateOf: seen[k], kind: m.kind });
      else seen[k] = m.rec.id;
    });
    push('duplicate-members', dups.length ? 'fail' : 'pass', dups,
      dups.length ? dups.length + ' member(s) duplicate another member exactly (same ends, same section).' : 'No duplicate members.',
      dups.length ? { id: 'remove-duplicates', label: 'Remove the duplicate members (keep the first of each pair)' } : null);

    // Zero-length members.
    var zero = allMembers.filter(function (m) {
      var ends = memberEnds(m.rec);
      return dist3(ends[0], ends[1]) < 0.001;
    }).map(function (m) { return { id: m.rec.id, kind: m.kind }; });
    push('zero-length-members', zero.length ? 'fail' : 'pass', zero,
      zero.length ? zero.length + ' member(s) have zero length.' : 'No zero-length members.',
      zero.length ? { id: 'remove-zero-length', label: 'Remove the zero-length members' } : null);

    // Duplicate labels.
    var labelSeen = {}, labelDups = [];
    allMembers.forEach(function (m) {
      if (labelSeen[m.rec.id]) labelDups.push({ id: m.rec.id, kind: m.kind });
      else labelSeen[m.rec.id] = true;
    });
    push('duplicate-labels', labelDups.length ? 'fail' : 'pass', labelDups,
      labelDups.length ? 'The same member label is used more than once.' : 'All member labels are unique.',
      labelDups.length ? { id: 'rename-duplicate-labels', label: 'Rename the later duplicates (append –2, –3…)' } : null);

    // Unconnected nodes: a member end shared by no other member end
    // and no slab corner, and not a support node.
    var endCount = {};
    allMembers.forEach(function (m) {
      memberEnds(m.rec).forEach(function (p) { endCount[key3(p)] = (endCount[key3(p)] || 0) + 1; });
    });
    model.slabs.forEach(function (s) {
      (s.corners || []).forEach(function (c) { endCount[key3(c)] = (endCount[key3(c)] || 0) + 1; });
    });
    var supportKeys = {};
    (model.supports || []).forEach(function (s) { supportKeys[key3(s.node)] = true; });
    var unconnected = [];
    allMembers.forEach(function (m) {
      memberEnds(m.rec).forEach(function (p, ei) {
        if ((endCount[key3(p)] || 0) <= 1 && !supportKeys[key3(p)]) {
          unconnected.push({ id: m.rec.id, kind: m.kind, end: ei === 0 ? 'start' : 'end', at: [r2(p[0]), r2(p[1]), r2(p[2])] });
        }
      });
    });
    push('unconnected-nodes', unconnected.length ? 'fail' : 'pass', unconnected,
      unconnected.length ? unconnected.length + ' member end(s) connect to nothing (no other member, no slab, no support).' : 'Every member end connects to another member, a slab or a support.',
      null); // needs the engineer — no safe automatic fix

    // Members without support: a column base with no support node.
    var noSupport = [];
    model.columns.forEach(function (c) {
      var base = [c.x, c.y, c.z0];
      var ok = (model.supports || []).some(function (s) { return dist3(s.node, base) <= 0.15; });
      if (!ok && c.z0 <= 0.01) noSupport.push({ id: c.id, at: [r2(c.x), r2(c.y), r2(c.z0)] });
    });
    push('members-without-support', noSupport.length ? 'fail' : 'pass', noSupport,
      noSupport.length ? noSupport.length + ' ground column(s) have no support at the base.' : 'Every ground column has a support at its base.',
      noSupport.length ? { id: 'add-supports', label: 'Add a fixed support at each unsupported column base' } : null);

    // Overlapping members: collinear, partially overlapping (not identical).
    var overlaps = [];
    function collinearOverlap(a, b) {
      // Same line (within 0.01) and intervals overlapping but neither
      // contains the other exactly — checked in plan for beams, in z
      // for columns.
      var ea = memberEnds(a.rec), eb = memberEnds(b.rec);
      if (a.kind !== b.kind) return false;
      var d = [ea[1][0] - ea[0][0], ea[1][1] - ea[0][1], ea[1][2] - ea[0][2]];
      var len = Math.hypot(d[0], d[1], d[2]);
      if (len < 0.001) return false;
      var u = [d[0] / len, d[1] / len, d[2] / len];
      function along(p) { return (p[0] - ea[0][0]) * u[0] + (p[1] - ea[0][1]) * u[1] + (p[2] - ea[0][2]) * u[2]; }
      function perp(p) {
        var v = [p[0] - ea[0][0], p[1] - ea[0][1], p[2] - ea[0][2]];
        var t = along(p);
        return Math.hypot(v[0] - u[0] * t, v[1] - u[1] * t, v[2] - u[2] * t);
      }
      if (perp(eb[0]) > 0.01 || perp(eb[1]) > 0.01) return false;
      var t0 = along(eb[0]), t1 = along(eb[1]);
      var lo = Math.min(t0, t1), hi = Math.max(t0, t1);
      if (hi <= 0.01 || lo >= len - 0.01) return false; // no overlap
      if (lo <= 0.01 && hi >= len - 0.01) return false; // identical (duplicate check)
      return true;
    }
    for (var i = 0; i < allMembers.length; i++) {
      for (var j = i + 1; j < allMembers.length; j++) {
        if (collinearOverlap(allMembers[i], allMembers[j])) {
          overlaps.push({ id: allMembers[i].rec.id, with: allMembers[j].rec.id, kind: allMembers[i].kind });
        }
      }
    }
    push('overlapping-members', overlaps.length ? 'fail' : 'pass', overlaps,
      overlaps.length ? overlaps.length + ' pair(s) of members overlap along part of their length.' : 'No overlapping members.',
      null); // needs the engineer — merging changes the model

    // Columns with no beam or slab at a floor.
    var noBeamSlab = [];
    model.columns.forEach(function (c) {
      var top = [c.x, c.y, c.z1];
      var hasBeam = model.beams.some(function (b) {
        return memberEnds(b).some(function (p) { return Math.hypot(p[0] - c.x, p[1] - c.y) <= 0.15 && Math.abs(p[2] - c.z1) <= 0.15; });
      });
      var hasSlab = model.slabs.some(function (s) {
        return (s.corners || []).some(function (p) { return Math.hypot(p[0] - c.x, p[1] - c.y) <= 0.15 && Math.abs(p[2] - c.z1) <= 0.15; });
      });
      var isTopFloor = c.storey === model.storeys.length - 1;
      if (!hasBeam && !hasSlab && !isTopFloor) noBeamSlab.push({ id: c.id, at: [r2(c.x), r2(c.y), r2(c.z1)] });
    });
    push('columns-with-no-beam-or-slab', noBeamSlab.length ? 'fail' : 'pass', noBeamSlab,
      noBeamSlab.length ? noBeamSlab.length + ' column(s) reach a floor with no beam or slab meeting them there.' : 'Every column meets a beam or a slab at each floor.',
      null);

    // Members outside the storey range.
    var minZ = Math.min.apply(null, model.storeys.map(function (s) { return s.elevation; }));
    var maxZ = Math.max.apply(null, model.storeys.map(function (s) { return s.elevation; })) + 3.5;
    var outside = allMembers.filter(function (m) {
      var ends = memberEnds(m.rec);
      return ends.some(function (p) { return p[2] < minZ - 0.01 || p[2] > maxZ; });
    }).map(function (m) { return { id: m.rec.id, kind: m.kind }; });
    push('members-outside-storey-range', outside.length ? 'fail' : 'pass', outside,
      outside.length ? outside.length + ' member(s) sit outside the storey range.' : 'Every member sits inside the storey range.',
      null);

    // Slab polygons.
    var badSlabs = [], smallSlabs = [];
    model.slabs.forEach(function (s) {
      var corners = s.corners || [];
      if (corners.length < 3) { badSlabs.push({ id: s.id, reason: 'fewer than 3 corners' }); return; }
      var area = 0;
      for (var k = 0; k < corners.length; k++) {
        var p1 = corners[k], p2 = corners[(k + 1) % corners.length];
        area += p1[0] * p2[1] - p2[0] * p1[1];
      }
      area = Math.abs(area) / 2;
      if (area < 0.01) badSlabs.push({ id: s.id, reason: 'zero area' });
      else if (area < 1) smallSlabs.push({ id: s.id, areaM2: r2(area) });
    });
    push('invalid-slab-polygons', badSlabs.length ? 'fail' : 'pass', badSlabs,
      badSlabs.length ? badSlabs.length + ' slab(s) have an invalid polygon.' : 'Every slab polygon is valid.',
      null);
    push('small-slabs', smallSlabs.length ? 'fail' : 'pass', smallSlabs,
      smallSlabs.length ? smallSlabs.length + ' slab(s) are smaller than 1 m².' : 'No slab is smaller than 1 m².',
      null);

    // Not checked in this phase — listed honestly, never claimed.
    push('axis-checks', 'not-checked', [], 'Not checked: an IFC/SAF export carries no axis data, so axis intersection, proximity (< 10 mm) and orthogonality cannot be verified from the file.');
    push('overlapping-slabs', 'not-checked', [], 'Not checked: slab-overlap needs the full polygon set with storey assignment; the imported slabs are listed, not assumed non-overlapping.');

    var fails = checks.filter(function (c) { return c.status === 'fail'; }).length;
    var notChecked = checks.filter(function (c) { return c.status === 'not-checked'; }).length;
    return { checks: checks, summary: { total: checks.length, fail: fails, notChecked: notChecked, pass: checks.length - fails - notChecked } };
  }

  function applyModelFix(model, fixId) {
    var m = JSON.parse(JSON.stringify(model));
    var removed = 0, added = 0, renamed = 0;
    if (fixId === 'remove-duplicates') {
      var seen = {};
      function dedup(list, kind) {
        var out = [];
        list.forEach(function (rec) {
          var ends = memberEnds(rec);
          var k = kind + '|' + key3(ends[0]) + '|' + key3(ends[1]) + '|' + (rec.wMm || '') + 'x' + (rec.dMm || '');
          if (seen[k]) { removed++; return; }
          seen[k] = true; out.push(rec);
        });
        return out;
      }
      m.columns = dedup(m.columns, 'column');
      m.beams = dedup(m.beams, 'beam');
      m.trussMembers = dedup(m.trussMembers, 'truss');
      return { model: m, applied: removed > 0, message: removed ? ('Removed ' + removed + ' duplicate member(s). Re-run the checks to confirm.') : 'No duplicates found to remove.' };
    }
    if (fixId === 'remove-zero-length') {
      function dropZero(list) {
        return list.filter(function (rec) {
          var ends = memberEnds(rec);
          if (dist3(ends[0], ends[1]) < 0.001) { removed++; return false; }
          return true;
        });
      }
      m.columns = dropZero(m.columns); m.beams = dropZero(m.beams); m.trussMembers = dropZero(m.trussMembers);
      return { model: m, applied: removed > 0, message: removed ? ('Removed ' + removed + ' zero-length member(s). Re-run the checks to confirm.') : 'No zero-length members found.' };
    }
    if (fixId === 'rename-duplicate-labels') {
      var seenL = {};
      [m.columns, m.beams, m.trussMembers].forEach(function (list) {
        list.forEach(function (rec) {
          if (seenL[rec.id]) { renamed++; rec.id = rec.id + '-' + (renamed + 1); }
          seenL[rec.id] = true;
        });
      });
      return { model: m, applied: renamed > 0, message: renamed ? ('Renamed ' + renamed + ' duplicate label(s). Re-run the checks to confirm.') : 'No duplicate labels found.' };
    }
    if (fixId === 'add-supports') {
      m.columns.forEach(function (c) {
        if (c.z0 > 0.01) return;
        var base = [c.x, c.y, c.z0];
        var ok = (m.supports || []).some(function (s) { return dist3(s.node, base) <= 0.15; });
        if (!ok) { m.supports.push({ node: base, constraints: { x: 'Fixed', y: 'Fixed', z: 'Fixed', rx: 'Fixed', ry: 'Fixed', rz: 'Fixed' } }); added++; }
      });
      return { model: m, applied: added > 0, message: added ? ('Added ' + added + ' fixed support(s) at column bases. Re-run the checks to confirm.') : 'Every ground column already has a support.' };
    }
    return { model: m, applied: false, message: 'Unknown fix "' + fixId + '".' };
  }

  // Synthesise an Arch2Struct project (its own project, never
  // merged into another) whose layouts ARE the imported members.
  // computeLayouts in views-app.js returns project.importedLayouts
  // when present, so the normal Loads/Beams/… pages run on it.
  function toProject(model, name) {
    var storeys = model.storeys.length ? model.storeys : [{ name: 'Ground floor', elevation: 0 }];
    var layouts = storeys.map(function (st, si) {
      var height = 3.0;
      if (si + 1 < storeys.length) height = storeys[si + 1].elevation - st.elevation;
      else if (si > 0) height = st.elevation - storeys[si - 1].elevation;
      if (!(height > 0)) height = 3.0;
      return {
        height: height,
        columns: model.columns.filter(function (c) { return c.storey === si; }).map(function (c) {
          return { id: c.id, x: c.x, y: c.y, size: [c.wMm || 225, c.dMm || 225], status: 'continuing' };
        }),
        beams: model.beams.filter(function (b) { return b.storey === si; }).map(function (b) {
          return { id: b.id, x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, size: [b.wMm || 225, b.dMm || 450] };
        }),
        ghosts: [], warnings: [],
        stats: { columns: 0, beams: 0, longestSpan: 0, shortestSpan: 0 }
      };
    });
    layouts.forEach(function (lay) {
      lay.stats.columns = lay.columns.length;
      lay.stats.beams = lay.beams.length;
      var spans = lay.beams.map(function (b) { return Math.hypot(b.x2 - b.x1, b.y2 - b.y1); });
      lay.stats.longestSpan = spans.length ? Math.max.apply(null, spans) : 0;
      lay.stats.shortestSpan = spans.length ? Math.min.apply(null, spans) : 0;
    });
    var project = {
      id: 'p-import-' + Date.now().toString(36),
      name: name || ('Imported — ' + (model.fileName || 'ProtaStructure model')),
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      status: 'Imported',
      drawingSource: 'ProtaStructure ' + (model.format === 'ifc' ? 'IFC' : 'SAF') + ' export: ' + (model.fileName || '(unnamed file)'),
      storeys: storeys.map(function (st, si) {
        return { name: st.name, level: si, height: layouts[si].height, walls: [], rooms: [],
          stairs: model.stairs.filter(function (s) { return s.storey === si; }).map(function (s) {
            return { treads: s.treads || 0, lines: [], orientation: 'h', direction: '+y', x0: s.x, y0: s.y, x1: s.x2 || s.x, y1: s.y2 || s.y };
          }) };
      }),
      prefs: { colSize: [225, 225], beamSize: [225, 450], maxSpan: 6, minSpan: 2.5, code: 'BS 8110' },
      imported: { format: model.format, fileName: model.fileName || '', unmapped: model.unmapped || [] },
      importedLayouts: layouts
    };
    return { project: project, layouts: layouts };
  }

  A2S.modelimport = {
    parseIFC: parseIFC, parseSAF: parseSAF, parseSAFAsync: parseSAFAsync,
    parseSAFModel: parseSAFModel, modelChecks: modelChecks,
    applyModelFix: applyModelFix, toProject: toProject
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.modelimport;
})();
