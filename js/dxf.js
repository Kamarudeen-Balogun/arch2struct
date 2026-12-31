/* Arch2Struct MVP — js/dxf.js
 * DXF ASCII parser (R12–R2018, ENTITIES section).
 * Entities: LINE, LWPOLYLINE, POLYLINE (+VERTEX), TEXT/MTEXT.
 * INSERT is ignored in v1 (noted in warnings).
 * Pure function parseDXF(text) — no DOM.
 * UMD-style: window.A2S.dxf in the browser, module.exports in Node.
 */
(function () {
  'use strict';

  // DXF INSUNITS -> { unit label, metres per drawing unit }.
  var INSUNITS = {
    0: { units: 'unitless', scale: 1 },
    1: { units: 'inch', scale: 0.0254 },
    2: { units: 'foot', scale: 0.3048 },
    3: { units: 'mile', scale: 1609.344 },
    4: { units: 'mm', scale: 0.001 },
    5: { units: 'cm', scale: 0.01 },
    6: { units: 'm', scale: 1 },
    7: { units: 'km', scale: 1000 },
    8: { units: 'microinch', scale: 0.0000000254 },
    9: { units: 'mil', scale: 0.0000254 },
    10: { units: 'yard', scale: 0.9144 },
    11: { units: 'angstrom', scale: 1e-10 },
    12: { units: 'nanometre', scale: 1e-9 },
    13: { units: 'micron', scale: 0.000001 },
    14: { units: 'decimetre', scale: 0.1 },
    15: { units: 'decametre', scale: 10 },
    16: { units: 'hectometre', scale: 100 },
    17: { units: 'gigametre', scale: 1e9 },
    18: { units: 'astronomical unit', scale: 149597870700 },
    19: { units: 'light year', scale: 9460730472580800 },
    20: { units: 'parsec', scale: 30856775814913673 }
  };

  // MTEXT formatting: {\fArial Narrow|b0|i0|c0|p34;\C46;TERRACE}
  // carries the words AFTER the last ';' inside the braces. The old
  // cleaner stripped every {...} group wholesale, which deleted the
  // whole string whenever the formatting wrapped it — every room name
  // on the owner's drawing (all MTEXT with a font header) vanished,
  // so the parser returned 95 texts and no room labels. Strip the
  // formatting but keep the words: \P becomes a space, the {\f...;
  // header goes, the braces go, inline codes (\C46;, \H1.5x;) go.
  function cleanMtextText(s) {
    var t = String(s || '');
    t = t.replace(/\\P/gi, ' ');
    t = t.replace(/\{\\[^;{}]*;/g, '{');
    t = t.replace(/[{}]/g, '');
    t = t.replace(/\\[A-Za-z][^;\\]*;/g, ' ');
    t = t.replace(/\\\\/g, '\\');
    return t.replace(/\s+/g, ' ').trim();
  }

  /**
   * Parse DXF ASCII text.
   * Returns { layers: [name], walls: [{x1,y1,x2,y2,layer}],
   *           texts: [{text,x,y,layer}], units: string, warnings: [],
   *           skipped: { TYPE: count } } — counts of entities the
   * parser ignored, by entity type (INSERT blocks, DIMENSION,
   * HATCH, ARC, CIRCLE, SPLINE, ATTRIB, …). The removal-first
   * preview reports these as removed-by-category, so they are
   * counted here instead of being silently lost.
   * All coordinates are returned in METRES.
   */
  function parseDXF(text) {
    var warnings = [];
    var skipped = {};
    var layers = [];
    var layerSet = {};
    var walls = [];
    var texts = [];
    var insunits = null; // null = not stated -> default mm

    if (typeof text !== 'string' || text.length === 0) {
      warnings.push('Empty file: no DXF content found.');
      return { layers: layers, walls: walls, texts: texts, units: 'mm', warnings: warnings, skipped: skipped };
    }

    // --- Tokenise into (code, value) pairs. DXF is line pairs: code, value. ---
    var lines = text.split(/\r\n|\r|\n/);
    var pairs = []; // { code:number, value:string, line:number }
    for (var i = 0; i + 1 < lines.length; i += 2) {
      var codeRaw = lines[i].trim();
      if (codeRaw === '') continue;
      var code = parseInt(codeRaw, 10);
      if (isNaN(code)) continue; // stray line; skip (tolerate sloppy files)
      pairs.push({ code: code, value: lines[i + 1], line: i + 1 });
    }

    function noteLayer(name) {
      if (name && !layerSet[name]) { layerSet[name] = true; layers.push(name); }
    }

    // --- Pass 1: HEADER ($INSUNITS) and TABLES (LAYER names). ---
    var section = null;
    var j;
    for (j = 0; j < pairs.length; j++) {
      var p = pairs[j];
      if (p.code === 0 && p.value.trim() === 'SECTION') {
        var next = pairs[j + 1];
        if (next && next.code === 2) section = next.value.trim();
        continue;
      }
      if (p.code === 0 && p.value.trim() === 'ENDSEC') { section = null; continue; }
      if (section === 'HEADER' && p.code === 9 && p.value.trim() === '$INSUNITS') {
        var v = pairs[j + 1];
        if (v && v.code === 70) insunits = parseInt(v.value, 10);
        continue;
      }
      if (section === 'TABLES' && p.code === 0 && p.value.trim() === 'LAYER') {
        // Layer name is group code 2 within this LAYER record.
        for (var k = j + 1; k < pairs.length; k++) {
          if (pairs[k].code === 0) break;
          if (pairs[k].code === 2) { noteLayer(pairs[k].value.trim()); break; }
        }
      }
    }

    var unitInfo = INSUNITS.hasOwnProperty(insunits)
      ? INSUNITS[insunits]
      : { units: 'mm', scale: 0.001 };
    if (insunits === null) {
      warnings.push('INSUNITS not stated; assuming millimetres (mm -> m).');
    } else if (!INSUNITS.hasOwnProperty(insunits)) {
      warnings.push('Unknown INSUNITS value ' + insunits + '; assuming millimetres (mm -> m).');
    }
    var scale = unitInfo.scale;
    var units = unitInfo.units;

    // --- Pass 2: ENTITIES. ---
    var inEntities = false;
    var insertWarned = false;
    var unknownWarned = {};
    var cur = null; // current entity being built
    var curPolyline = null; // active POLYLINE (collects VERTEXes)
    var lineNo = 0;

    function flushEntity() {
      if (!cur) return;
      var e = cur;
      cur = null;
      noteLayer(e.layer);
      if (e.type === 'LINE') {
        if (e.x1 !== undefined && e.x2 !== undefined) {
          walls.push({
            x1: round2(e.x1 * scale), y1: round2(e.y1 * scale),
            x2: round2(e.x2 * scale), y2: round2(e.y2 * scale),
            layer: e.layer || ''
          });
        } else {
          warnings.push('LINE on layer "' + (e.layer || '') + '" is missing endpoints; skipped.');
        }
      } else if (e.type === 'LWPOLYLINE') {
        var pts = e.points || [];
        if (pts.length < 2) {
          if (pts.length === 1) warnings.push('LWPOLYLINE on layer "' + (e.layer || '') + '" has only one vertex; skipped.');
          return;
        }
        for (var i = 0; i + 1 < pts.length; i++) {
          walls.push({
            x1: round2(pts[i].x * scale), y1: round2(pts[i].y * scale),
            x2: round2(pts[i + 1].x * scale), y2: round2(pts[i + 1].y * scale),
            layer: e.layer || ''
          });
        }
        if (e.closed && pts.length > 2) {
          walls.push({
            x1: round2(pts[pts.length - 1].x * scale), y1: round2(pts[pts.length - 1].y * scale),
            x2: round2(pts[0].x * scale), y2: round2(pts[0].y * scale),
            layer: e.layer || ''
          });
        }
      } else if (e.type === 'TEXT' || e.type === 'MTEXT') {
        var t = cleanMtextText(e.text || '');
        if (t) {
          texts.push({ text: t, x: round2((e.x || 0) * scale), y: round2((e.y || 0) * scale), layer: e.layer || '' });
        }
      } else if (e.type === 'POLYLINE') {
        // Vertices are normally emitted into walls at SEQEND. If the file
        // ends (or a new entity starts) without SEQEND, emit them here.
        if (e._emitted) return;
        e._emitted = true;
        var pp = e.points || [];
        for (var m = 0; m + 1 < pp.length; m++) {
          walls.push({
            x1: round2(pp[m].x * scale), y1: round2(pp[m].y * scale),
            x2: round2(pp[m + 1].x * scale), y2: round2(pp[m + 1].y * scale),
            layer: e.layer || ''
          });
        }
        if (e.closed && pp.length > 2) {
          walls.push({
            x1: round2(pp[pp.length - 1].x * scale), y1: round2(pp[pp.length - 1].y * scale),
            x2: round2(pp[0].x * scale), y2: round2(pp[0].y * scale),
            layer: e.layer || ''
          });
        }
      }
    }

    function round2(v) { return Math.round(v * 100) / 100; }

    for (j = 0; j < pairs.length; j++) {
      var q = pairs[j];
      lineNo = q.line;
      if (q.code === 0) {
        var name = q.value.trim();
        if (name === 'SECTION') {
          var sNext = pairs[j + 1];
          if (sNext && sNext.code === 2) {
            inEntities = (sNext.value.trim() === 'ENTITIES');
            if (inEntities) { cur = null; curPolyline = null; }
          }
          continue;
        }
        if (name === 'ENDSEC') {
          if (inEntities) { flushEntity(); curPolyline = null; }
          inEntities = false;
          continue;
        }
        if (name === 'EOF') { flushEntity(); break; }
        if (!inEntities) continue;

        if (name === 'VERTEX' && curPolyline) {
          // Vertex belongs to the open POLYLINE; handled by group codes below.
          cur = { type: 'VERTEX', layer: curPolyline.layer };
          continue;
        }
        if (name === 'SEQEND') {
          // Close the POLYLINE: emit its wall segments now (unless a
          // flush already emitted them because SEQEND was missing/early).
          if (curPolyline && !curPolyline._emitted) {
            curPolyline._emitted = true;
            var pp = curPolyline.points || [];
            for (var m = 0; m + 1 < pp.length; m++) {
              walls.push({
                x1: round2(pp[m].x * scale), y1: round2(pp[m].y * scale),
                x2: round2(pp[m + 1].x * scale), y2: round2(pp[m + 1].y * scale),
                layer: curPolyline.layer || ''
              });
            }
            if (curPolyline.closed && pp.length > 2) {
              walls.push({
                x1: round2(pp[pp.length - 1].x * scale), y1: round2(pp[pp.length - 1].y * scale),
                x2: round2(pp[0].x * scale), y2: round2(pp[0].y * scale),
                layer: curPolyline.layer || ''
              });
            }
            noteLayer(curPolyline.layer);
            curPolyline = null;
          }
          cur = null;
          continue;
        }

        flushEntity();
        if (name === 'LINE' || name === 'LWPOLYLINE' || name === 'TEXT' || name === 'MTEXT') {
          cur = { type: name, layer: '', points: [] };
        } else if (name === 'POLYLINE') {
          cur = { type: 'POLYLINE', layer: '', points: [], closed: false };
          curPolyline = cur;
        } else if (name === 'INSERT') {
          skipped.INSERT = (skipped.INSERT || 0) + 1;
          if (!insertWarned) {
            warnings.push('INSERT (block reference) entities are ignored in v1; block contents are not imported.');
            insertWarned = true;
          }
          cur = null;
        } else {
          skipped[name] = (skipped[name] || 0) + 1;
          if (!unknownWarned[name]) {
            warnings.push('Entity type "' + name + '" is not imported in v1; skipped.');
            unknownWarned[name] = true;
          }
          cur = null;
        }
        continue;
      }

      if (!inEntities || !cur) continue;

      // Group codes for the current entity.
      var val = q.value;
      if (cur.type === 'VERTEX') {
        if (q.code === 10) cur.x = parseFloat(val);
        else if (q.code === 20) cur.y = parseFloat(val);
        // A VERTEX is complete once we have both coords (codes arrive 10, 20).
        if (q.code === 20 && cur.x !== undefined && cur.y !== undefined) {
          curPolyline.points.push({ x: cur.x, y: cur.y });
          cur = null; // next VERTEX record starts a fresh cur
        }
        continue;
      }
      switch (q.code) {
        case 8: cur.layer = val.trim(); break;
        case 1:
          if (cur.type === 'TEXT' || cur.type === 'MTEXT') cur.text = (cur.text || '') + val;
          break;
        case 3:
          if (cur.type === 'MTEXT') cur.text = (cur.text || '') + val;
          break;
        case 10:
          if (cur.type === 'LINE') cur.x1 = parseFloat(val);
          else if (cur.type === 'LWPOLYLINE') { cur._px = parseFloat(val); }
          else if (cur.type === 'TEXT' || cur.type === 'MTEXT') cur.x = parseFloat(val);
          break;
        case 20:
          if (cur.type === 'LINE') cur.y1 = parseFloat(val);
          else if (cur.type === 'LWPOLYLINE') {
            if (cur._px !== undefined) {
              cur.points.push({ x: cur._px, y: parseFloat(val) });
              cur._px = undefined;
            }
          } else if (cur.type === 'TEXT' || cur.type === 'MTEXT') cur.y = parseFloat(val);
          break;
        case 11:
          if (cur.type === 'LINE') cur.x2 = parseFloat(val);
          break;
        case 21:
          if (cur.type === 'LINE') cur.y2 = parseFloat(val);
          break;
        case 70:
          if (cur.type === 'LWPOLYLINE' || cur.type === 'POLYLINE') {
            cur.closed = (parseInt(val, 10) & 1) === 1;
          }
          break;
        default: break;
      }
    }
    flushEntity();

    // A VERTEX record's trailing state: curPolyline points were emitted at
    // SEQEND, so nothing extra is needed here.

    layers.sort();
    if (inEntities === false && pairs.length > 0 && !text.toUpperCase().includes('ENTITIES')) {
      warnings.push('No ENTITIES section found in this file.');
    }
    if (walls.length === 0 && texts.length === 0) {
      warnings.push('No walls or room labels were found (file: line ' + lineNo + ' reached with 0 usable entities).');
    }

    return { layers: layers, walls: walls, texts: texts, units: units, warnings: warnings, skipped: skipped };
  }

  var dxf = { parseDXF: parseDXF, INSUNITS: INSUNITS };

  if (typeof window !== 'undefined') {
    window.A2S = window.A2S || {};
    window.A2S.dxf = dxf;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = dxf;
  }
})();
