/* Arch2Struct MVP — minimal .xlsx writer/reader (Phase G).
 *
 * Why hand-built, not SheetJS: the site is a static GitHub Pages site
 * with no build step; a CDN dependency would make every SAF export
 * fail offline and would pin the build to a third-party version. The
 * .xlsx format is a ZIP of XML parts, and our files are small
 * (hundreds of rows), so a stored (uncompressed, method 0) ZIP is
 * a valid .xlsx that Excel, LibreOffice and the Python/JS readers
 * used in the tests open. CRC-32 is implemented here; no
 * compression is attempted, so no deflate code is needed on the
 * write path.
 *
 * Strings are stored as SHARED strings (xl/sharedStrings.xml,
 * cells carry t="s" with an index) — NOT inlineStr. ProtaStructure's
 * SAF reader only resolves shared strings: a file written with
 * inlineStr imports blank there (verified 31 Dec 2026 — the
 * shared-strings test file imported, the inlineStr file did not).
 * Empty cells are written as self-closing <c/> elements so row
 * widths survive a round-trip through our reader.
 *
 * API (UMD, like js/ifc.js):
 *   buildWorkbook(sheets) -> Uint8Array
 *     sheets: [{ name: string, rows: array-of-arrays }] — first row
 *     is the header. Numbers stay numbers, everything else is a
 *     shared string. Empty cells are written as empty self-closing
 *     cells.
 *   parseWorkbook(bytes, inflate) -> { sheets: { name: [rows] } }
 *     Reads a .xlsx (stored or deflated entries) back. `inflate`
 *     is a function (Buffer -> Buffer/Uint8Array) for method-8
 *     entries; in the browser pass a DecompressionStream-based
 *     wrapper, in Node pass zlib.inflateRawSync. Stored entries
 *     need no inflate. Sheet names come from xl/workbook.xml;
 *     cell values come from inline strings and shared strings.
 *     Only string/number cells are read (formulas are read as
 *     their cached value, or as empty when there is none).
 *
 * Deterministic: same sheets -> same bytes (fixed ZIP timestamps).
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  /* ---------- CRC-32 (IEEE) ---------- */
  var CRC_TABLE = (function () {
    var t = new Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function utf8(str) {
    str = String(str == null ? '' : str);
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    // Node fallback (TextEncoder exists in Node 11+; this is belt-and-braces).
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F)); }
      else if (c >= 0xD800 && c < 0xDC00 && i + 1 < str.length) {
        var c2 = str.charCodeAt(i + 1);
        var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
        out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
        i++;
      } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
    }
    return new Uint8Array(out);
  }

  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  function xmlEsc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function colLetter(i) {
    var s = '';
    var n = i;
    do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
    return s;
  }

  function numStr(v) {
    if (!isFinite(v)) return '0';
    var r = Math.round(v * 10000) / 10000;
    // A small non-zero value (e.g. thermal expansion 1e-05) would round
    // to 0 at 4 decimals — keep its full precision instead.
    if (r === 0 && v !== 0) return String(v);
    return String(r);
  }

  /* ---------- writer ---------- */

  // `shared` is a Map<string, number> (string -> shared-string index).
  function sheetXml(rows, shared) {
    var parts = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'];
    rows.forEach(function (row, ri) {
      parts.push('<row r="' + (ri + 1) + '">');
      row.forEach(function (cell, ci) {
        var ref = colLetter(ci) + (ri + 1);
        if (typeof cell === 'number') {
          parts.push('<c r="' + ref + '"><v>' + numStr(cell) + '</v></c>');
        } else if (cell === '' || cell == null) {
          parts.push('<c r="' + ref + '"/>');
        } else {
          parts.push('<c r="' + ref + '" t="s"><v>' + shared.get(String(cell)) + '</v></c>');
        }
      });
      parts.push('</row>');
    });
    parts.push('</sheetData></worksheet>');
    return parts.join('');
  }

  function sharedStringsXml(shared, count) {
    var parts = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + count + '" uniqueCount="' + shared.size + '">'];
    shared.forEach(function (idx, str) {
      parts.push('<si><t>' + xmlEsc(str) + '</t></si>');
    });
    parts.push('</sst>');
    return parts.join('');
  }

  function buildWorkbook(sheets) {
    if (!Array.isArray(sheets) || !sheets.length) throw new Error('xlsx: no sheets to write.');
    sheets.forEach(function (s) {
      if (!s.name || !Array.isArray(s.rows)) throw new Error('xlsx: every sheet needs a name and rows.');
    });
    // Shared strings, in first-seen order (index = insertion order).
    var shared = new Map();
    var sharedCount = 0;
    sheets.forEach(function (s) {
      s.rows.forEach(function (row) {
        row.forEach(function (cell) {
          if (typeof cell === 'number' || cell === '' || cell == null) return;
          var str = String(cell);
          if (!shared.has(str)) shared.set(str, shared.size);
          sharedCount++;
        });
      });
    });
    var files = [];
    files.push({
      name: '[Content_Types].xml',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
        sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
        '</Types>')
    });
    files.push({
      name: '_rels/.rels',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
    });
    files.push({
      name: 'xl/workbook.xml',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map(function (s, i) { return '<sheet name="' + xmlEsc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') +
        '</sheets></workbook>')
    });
    files.push({
      name: 'xl/_rels/workbook.xml.rels',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>' +
        '</Relationships>')
    });
    files.push({
      name: 'xl/sharedStrings.xml',
      data: utf8(sharedStringsXml(shared, sharedCount))
    });
    sheets.forEach(function (s, i) {
      files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: utf8(sheetXml(s.rows, shared)) });
    });

    // Stored ZIP (method 0), fixed DOS date/time 1980-01-01 so the
    // output is byte-deterministic.
    var localParts = [], centralParts = [], offset = 0;
    files.forEach(function (f) {
      var nameBytes = utf8(f.name);
      var crc = crc32(f.data);
      var lh = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true); dv.setUint16(6, 0, true); dv.setUint16(8, 0, true);
      dv.setUint16(10, 0, true); dv.setUint16(12, 0x21, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, f.data.length, true); dv.setUint32(22, f.data.length, true);
      dv.setUint16(26, nameBytes.length, true); dv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      localParts.push(lh, f.data);
      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true); cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, f.data.length, true); cv.setUint32(24, f.data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centralParts.push(ch);
      offset += lh.length + f.data.length;
    });
    var centralSize = centralParts.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    var total = offset + centralSize + 22;
    var out = new Uint8Array(total);
    var pos = 0;
    localParts.concat(centralParts).concat([end]).forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  /* ---------- reader ---------- */

  function readU16(dv, o) { return dv.getUint16(o, true); }
  function readU32(dv, o) { return dv.getUint32(o, true); }

  // Walk local file headers; returns { name: Uint8Array }.
  // `inflate` is a sync function (Buffer -> Buffer/Uint8Array)
  // for method-8 entries; stored entries need none.
  function readZipEntries(bytes, inflate) {
    var buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var entries = {};
    var pos = 0;
    while (pos + 30 <= buf.length) {
      if (readU32(dv, pos) !== 0x04034b50) break;
      var method = readU16(dv, pos + 8);
      var compSize = readU32(dv, pos + 18);
      var nameLen = readU16(dv, pos + 26);
      var extraLen = readU16(dv, pos + 28);
      var name = utf8Decode(buf.subarray(pos + 30, pos + 30 + nameLen));
      var dataStart = pos + 30 + nameLen + extraLen;
      var comp = buf.subarray(dataStart, dataStart + compSize);
      var data;
      if (method === 0) data = comp;
      else if (method === 8) {
        if (typeof inflate !== 'function') throw new Error('xlsx: deflated entry "' + name + '" needs an inflate function.');
        data = inflate(comp);
        if (!(data instanceof Uint8Array)) data = new Uint8Array(data);
      } else throw new Error('xlsx: unsupported compression method ' + method + ' in "' + name + '".');
      entries[name] = data;
      pos = dataStart + compSize;
    }
    return entries;
  }

  // Async version for the browser: method-8 entries are inflated
  // with DecompressionStream('deflate-raw'). Returns a Promise.
  function readZipEntriesAsync(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('xlsx: this browser cannot inflate .xlsx files (no DecompressionStream).'));
    }
    var buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var jobs = [];
    var pos = 0;
    while (pos + 30 <= buf.length) {
      if (readU32(dv, pos) !== 0x04034b50) break;
      var method = readU16(dv, pos + 8);
      var compSize = readU32(dv, pos + 18);
      var nameLen = readU16(dv, pos + 26);
      var extraLen = readU16(dv, pos + 28);
      var name = utf8Decode(buf.subarray(pos + 30, pos + 30 + nameLen));
      var dataStart = pos + 30 + nameLen + extraLen;
      var comp = buf.subarray(dataStart, dataStart + compSize);
      (function (nm, m, c) {
        if (m === 0) jobs.push(Promise.resolve([nm, c]));
        else if (m === 8) {
          jobs.push(new Response(new Blob([c]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
            .then(function (b) { return [nm, new Uint8Array(b)]; }));
        } else jobs.push(Promise.reject(new Error('xlsx: unsupported compression method ' + m + ' in "' + nm + '".')));
      })(name, method, comp);
      pos = dataStart + compSize;
    }
    return Promise.all(jobs).then(function (pairs) {
      var entries = {};
      pairs.forEach(function (p) { entries[p[0]] = p[1]; });
      return entries;
    });
  }

  function parseWorkbook(bytes, inflate) {
    return parseWorkbookEntries(readZipEntries(bytes, inflate));
  }

  function parseWorkbookEntries(entries) {
    if (!entries['xl/workbook.xml']) throw new Error('xlsx: not a workbook — xl/workbook.xml is missing.');
    var wb = utf8Decode(entries['xl/workbook.xml']);
    var sheetNames = [];
    var nameRe = /<sheet[^>]*name="([^"]*)"/g, m;
    while ((m = nameRe.exec(wb))) sheetNames.push(m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
    // Shared strings, if present.
    var shared = [];
    if (entries['xl/sharedStrings.xml']) {
      var ss = utf8Decode(entries['xl/sharedStrings.xml']);
      var siRe = /<si>([\s\S]*?)<\/si>/g, sm;
      while ((sm = siRe.exec(ss))) {
        var tRe = /<t[^>]*>([\s\S]*?)<\/t>/g, tm, txt = '';
        while ((tm = tRe.exec(sm[1]))) txt += tm[1];
        shared.push(txt.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
      }
    }
    var sheets = {};
    sheetNames.forEach(function (name, i) {
      var key = 'xl/worksheets/sheet' + (i + 1) + '.xml';
      var xml = entries[key] ? utf8Decode(entries[key]) : '';
      var rows = [];
      var rowRe = /<row[^>]*>([\s\S]*?)<\/row>/g, rm;
      while ((rm = rowRe.exec(xml))) {
        var row = [];
        // Match each cell element, then read its t attribute and its
        // <v> / <is> content separately. A single regex cannot capture
        // t="s" when r="..." precedes it (the old pattern silently
        // returned shared-string indices as numbers — that is why
        // the official example's text cells used to read back as
        // index numbers).
        var cellRe = /<c([^>]*)\/>|<c([^>]*)>([\s\S]*?)<\/c>/g, cm;
        while ((cm = cellRe.exec(rm[1]))) {
          if (cm[1] != null) { row.push(''); continue; }
          var attrs = cm[2] || '';
          var inner = cm[3] || '';
          var tMatch = /t="([^"]*)"/.exec(attrs);
          var t = tMatch ? tMatch[1] : '';
          var vMatch = /<v>([\s\S]*?)<\/v>/.exec(inner);
          var isMatch = /<is><t[^>]*>([\s\S]*?)<\/t><\/is>/.exec(inner);
          if (vMatch) {
            if (t === 's') row.push(shared[parseInt(vMatch[1], 10)] || '');
            else if (t === 'str') row.push(vMatch[1]);
            else row.push(parseFloat(vMatch[1]));
          } else if (isMatch) {
            row.push(isMatch[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
          } else row.push('');
        }
        rows.push(row);
      }
      sheets[name] = rows;
    });
    return { sheets: sheets, sheetNames: sheetNames };
  }

  A2S.xlsx = { buildWorkbook: buildWorkbook, parseWorkbook: parseWorkbook, parseWorkbookEntries: parseWorkbookEntries, readZipEntries: readZipEntries, readZipEntriesAsync: readZipEntriesAsync, crc32: crc32 };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.xlsx;
})();
