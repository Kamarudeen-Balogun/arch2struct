// Arch2Struct — Phase H2: RC detailing drawings (detail sheets).
//
// Pure module: no DOM, no I/O. Builds SVG detail sheets from a
// design member and its BBS lines — beam elevations + cross-sections,
// column elevations + sections, slab plans + sectional cuts, footing
// plans + sections, stair waist sections. The same bar marks as the
// BBS are drawn on the sheets.
//
// DD1 (Design & Detailing, 2 Jan 2027) added the beam cross-section,
// the slab sectional cut, the footing plan + section and the stair
// waist section; every torsion bar mark is now drawn on the slab
// plan (before, only the first corner's mark was labelled). Flagged
// gaps the engine cannot draw — no pedestal design, no hook data —
// are stated in the sheet notes, never silently omitted.
//
// A member whose design FAILED is drawn with a FAILED banner and
// its reason — never drawn as if it passed — and no PASS verdict
// appears anywhere on its sheet.
//
// Drawings are schematic, not to scale (a beam elevation uses a
// different horizontal and vertical scale so it fits the page);
// every sheet says so. Dimensions that matter (bar lengths,
// curtailment extents, lap zones, spacings) are labelled in mm.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.A2S = root.A2S || {}; root.A2S.detailing = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var NAVY = '#0F172A', GREY = '#E5E7EB', MID = '#64748B', RED = '#B91C1C', RED_BG = '#FEE2E2';
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function r0(x) { return Math.round(x); }
  function txt(x, y, s, o) {
    o = o || {};
    return '<text x="' + r0(x) + '" y="' + r0(y) + '" font-size="' + (o.size || 11) +
      '" fill="' + (o.fill || NAVY) + '" font-family="sans-serif"' +
      (o.anchor ? ' text-anchor="' + o.anchor + '"' : '') +
      (o.bold ? ' font-weight="bold"' : '') + '>' + esc(s) + '</text>';
  }
  function line(x1, y1, x2, y2, o) {
    o = o || {};
    return '<line x1="' + r0(x1) + '" y1="' + r0(y1) + '" x2="' + r0(x2) + '" y2="' + r0(y2) +
      '" stroke="' + (o.stroke || NAVY) + '" stroke-width="' + (o.w || 1.5) + '"' +
      (o.dash ? ' stroke-dasharray="' + o.dash + '"' : '') + '/>';
  }
  function rect(x, y, w, h, o) {
    o = o || {};
    return '<rect x="' + r0(x) + '" y="' + r0(y) + '" width="' + r0(w) + '" height="' + r0(h) +
      '" fill="' + (o.fill || 'none') + '" stroke="' + (o.stroke || NAVY) + '" stroke-width="' + (o.w || 1.5) + '"' +
      (o.dash ? ' stroke-dasharray="' + o.dash + '"' : '') +
      (o.rx ? ' rx="' + o.rx + '"' : '') + '/>';
  }
  function circle(cx, cy, r, o) {
    o = o || {};
    return '<circle cx="' + r0(cx) + '" cy="' + r0(cy) + '" r="' + r + '" fill="' + (o.fill || NAVY) + '" stroke="' + (o.stroke || NAVY) + '"/>';
  }
  // Fit a one-line label inside a width: estimate sans-serif advance
  // at 0.6 x font-size (0.65 x bold) and truncate with '…'. The
  // estimator is the same one verify-detailing.mjs uses, so a label
  // that fits here passes the test there.
  function fitText(s, maxPx, size, bold) {
    var per = (bold ? 0.65 : 0.6) * size;
    if (s.length * per <= maxPx) return s;
    var n = Math.max(0, Math.floor(maxPx / per) - 1);
    return s.slice(0, n) + '…';
  }
  // A FAILED banner names the failure, but it is a one-line label on
  // a 360 mm sheet — the full reason lives on the member card, in the
  // sheet notes and in the report, so the banner is fitted to the
  // sheet instead of overflowing it.
  function failBanner(failReasons, width) {
    var reason = (failReasons && failReasons[0]) || 'Design failed.';
    var text = fitText('FAILED — ' + reason, width - 16, 11, true);
    return '<rect x="0" y="0" width="' + width + '" height="24" fill="' + RED_BG + '"/>' +
      txt(8, 16, text, { size: 11, fill: RED, bold: true });
  }
  function findLine(lines, rolePrefix) {
    var found = null;
    (lines || []).forEach(function (l) { if (!found && l.role.indexOf(rolePrefix) === 0) found = l; });
    return found;
  }
  function findLines(lines, rolePrefix) {
    return (lines || []).filter(function (l) { return l.role.indexOf(rolePrefix) === 0; });
  }
  function barLabel(l) {
    if (!l) return null;
    return l.mark + ' · ' + l.count + l.sizeLabel + ' · ' + (l.lengthMm == null ? 'length to confirm' : l.lengthMm + ' mm');
  }
  function columnAt(design, floorIndex, x, y) {
    var found = null;
    ((design && design.columns) || []).forEach(function (c) {
      if (c.floorIndex === floorIndex && Math.abs(c.x - x) <= 0.15 && Math.abs(c.y - y) <= 0.15) found = c;
    });
    return found;
  }

  // ------------------------------------------------------------------
  // Beam elevation. Horizontal scale fits the span to 340 px;
  // vertical scale fits the beam depth to 90 px — not to scale.
  // ------------------------------------------------------------------
  function beamDetailSVG(entry, bbsMember, design) {
    var sd = entry.design || {};
    if (!isNum(entry.L) || !isNum(sd.h || entry.h) || !isNum(sd.b || entry.b)) {
      return '<svg viewBox="0 0 360 60" xmlns="http://www.w3.org/2000/svg" role="img"><rect x="0" y="0" width="360" height="24" fill="' + RED_BG + '"/>' +
        txt(8, 16, 'No beam geometry to draw.', { size: 11, fill: RED, bold: true }) + '</svg>';
    }
    var Lmm = Math.round(entry.L * 1000);
    var b = sd.b || entry.b, h = sd.h || entry.h;
    var lines = bbsMember.lines || [];
    var bottom = findLine(lines, 'bottom');
    var topLeft = findLine(lines, 'top-left');
    var topRight = findLine(lines, 'top-right');
    var links = findLine(lines, 'links');
    var spanCount = 1, spanIndex = 0;
    if (design && design.beams) {
      var n = 0;
      design.beams.forEach(function (e) { if (e.floorIndex === entry.floorIndex && e.lineIndex === entry.lineIndex) n++; });
      if (n) spanCount = n;
      spanIndex = entry.spanIndex || 0;
    }
    var sx = 340 / Lmm, sy = 90 / h;
    var X0 = 10, Y0 = 34, Y1 = Y0 + 90; // beam outline
    var s = '';
    var top = bbsMember.pass ? 0 : 28;
    // The footer sits BELOW the label stack, and the sheet grows to
    // fit it — the old fixed y=204 collided with the links label on
    // passing beams, and the whole stack ran past the 210 viewBox on
    // failed beams (the banner pushes the stack down 28).
    var footY = 168 + top + 52;
    s += '<svg viewBox="0 0 360 ' + (footY + 8) + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Beam detail ' + esc(entry.id) + '">';
    if (!bbsMember.pass) s += failBanner(bbsMember.failReasons, 360);
    // Support stubs (columns at the joints).
    [['left', entry.x1, entry.y1], ['right', entry.x2, entry.y2]].forEach(function (end) {
      var j = columnAt(design, entry.floorIndex, end[1], end[2]);
      var W = j ? (entry.horizontal ? j.design.b : j.design.h) : 225;
      var cx = end[0] === 'left' ? X0 : X0 + 340;
      // The stub is centred on the beam end, so on a short span it
      // runs past the viewBox edge — clamp it to the sheet.
      var rx0 = Math.max(0, cx - W * sx / 2), rx1 = Math.min(360, cx + W * sx / 2);
      s += rect(rx0, top + 8, rx1 - rx0, 18, { fill: GREY });
      s += rect(rx0, Y1, rx1 - rx0, 16, { fill: GREY });
      // The label cannot sit centred over an edge stub without
      // clipping — anchor it inside the sheet instead.
      if (end[0] === 'left') s += txt(2, top + 4, 'support', { size: 9, fill: MID, anchor: 'start' });
      else s += txt(358, top + 4, 'support', { size: 9, fill: MID, anchor: 'end' });
    });
    // Beam outline.
    s += rect(X0, Y0 + top, 340, 90, { fill: '#F8FAFC' });
    // Links: dashed vertical ticks at the link spacing.
    if (links && links.count > 1) {
      var step = Math.max(1, Math.floor(links.count / 24));
      for (var i = 0; i < links.count; i += step) {
        var lx = X0 + (i / (links.count - 1)) * 340;
        s += line(lx, Y0 + top + 2, lx, Y1 + top - 2, { stroke: MID, w: 1, dash: '3,3' });
      }
    }
    // Bottom bars (full span).
    s += line(X0, Y1 + top - 12, X0 + 340, Y1 + top - 12, { w: 2.5 });
    // Top bars.
    function topBar(l, side) {
      if (!l) return;
      var W = 225;
      var j = columnAt(design, entry.floorIndex, side === 'left' ? entry.x1 : entry.x2, side === 'left' ? entry.y1 : entry.y2);
      if (j) W = entry.horizontal ? j.design.b : j.design.h;
      var cx = side === 'left' ? X0 : X0 + 340;
      var dir = side === 'left' ? 1 : -1;
      var y = Y0 + top + 12;
      if (l.shape === '11') {
        // End support: horizontal leg 0.15L from the face, bent down
        // into the column at the outer face.
        var xEnd = cx + dir * (0.15 * Lmm + W / 2) * sx;
        var xBend = cx + dir * (W / 2 - 25) * sx;
        s += line(xBend, y, xEnd, y, { w: 2.5 });
        s += line(xBend, y, xBend, y + 12 * l.diaMm * sy, { w: 2.5 });
        s += txt((xBend + xEnd) / 2, y - 4, '0.15L', { size: 9, fill: MID, anchor: 'middle' });
      } else {
        // Interior support: 0.25L from the face, lapped at the support.
        var xFar = cx + dir * (0.25 * Lmm + W / 2) * sx;
        s += line(cx, y, xFar, y, { w: 2.5 });
        s += txt((cx + xFar) / 2, y - 4, '0.25L', { size: 9, fill: MID, anchor: 'middle' });
        if (l.lengthMm != null) {
          s += line(cx, y - 6, cx, y + 6, { stroke: RED, w: 1 });
          s += txt(cx + dir * 4, y - 8, 'LAP', { size: 9, fill: RED, anchor: dir > 0 ? 'start' : 'end' });
        }
      }
    }
    topBar(topLeft, 'left');
    topBar(topRight, 'right');
    // Labels.
    var ly = 168 + top;
    if (bottom) s += txt(10, ly, barLabel(bottom), { size: 10 });
    var tl = barLabel(topLeft), tr = barLabel(topRight);
    if (tl) s += txt(10, ly + 13, tl, { size: 10 });
    if (tr) s += txt(10, ly + 26, tr, { size: 10 });
    if (links) s += txt(10, ly + 39, barLabel(links) + ' @ ' + (sd.links ? sd.links.spacing : '?') + ' mm c/c', { size: 10 });
    s += txt(180, footY, 'Beam ' + entry.id + ' · ' + entry.L + ' m · ' + b + '×' + h + ' mm · elevation, not to scale', { size: 9, fill: MID, anchor: 'middle' });
    s += '</svg>';
    return s;
  }

  // ------------------------------------------------------------------
  // Column: elevation (left) + cross-section (right).
  // ------------------------------------------------------------------
  function columnDetailSVG(entry, bbsMember, design) {
    var d = entry.design || {};
    var lines = bbsMember.lines || [];
    var main = findLine(lines, 'main');
    var links = findLine(lines, 'links');
    var b = d.b, h = d.h;
    var s = '';
    s += '<svg viewBox="0 0 360 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Column detail ' + esc(entry.id) + '">';
    if (!bbsMember.pass) s += failBanner(bbsMember.failReasons, 360);
    var top = bbsMember.pass ? 0 : 28;
    // Elevation: fixed visual storey height of 190 px.
    var EX = 52, EW = 56, EY = top + 34, EH = 190;
    s += rect(EX, EY, EW, EH, { fill: '#F8FAFC' });
    // Main bars: vertical lines near the corners.
    s += line(EX + 10, EY + 4, EX + 10, EY + EH - 4, { w: 2.5 });
    s += line(EX + EW - 10, EY + 4, EX + EW - 10, EY + EH - 4, { w: 2.5 });
    // Link ticks.
    if (links && links.count > 1) {
      var step = Math.max(1, Math.floor(links.count / 20));
      for (var i = 0; i < links.count; i += step) {
        var ly = EY + 4 + (i / (links.count - 1)) * (EH - 8);
        s += line(EX + 2, ly, EX + EW - 2, ly, { stroke: MID, w: 1, dash: '3,3' });
      }
    }
    // Lap zone at the base (from the BBS line length: lap = length
    // minus the storey height, when the length is known).
    var lapNote = null;
    if (main && main.lengthMm != null && main.shape === '00') {
      lapNote = 'lap at base — see BBS ' + main.mark;
      s += line(EX - 8, EY + EH - 34, EX - 8, EY + EH, { stroke: RED, w: 1.5 });
      s += txt(EX - 12, EY + EH - 17, 'LAP', { size: 9, fill: RED, anchor: 'end' });
    }
    // Ground-floor starter bend into the footing.
    if (main && main.shape === '11') {
      s += rect(EX - 22, EY + EH, EW + 44, 18, { fill: GREY });
      s += txt(EX + EW / 2, EY + EH + 30, 'starter bars into footing', { size: 9, fill: MID, anchor: 'middle' });
    }
    if (main && main.toConfirm) {
      s += line(EX + EW / 2, EY - 16, EX + EW / 2, EY - 2, { stroke: RED, w: 1.5, dash: '4,3' });
      s += txt(EX + EW / 2, EY - 20, 'anchorage to confirm', { size: 9, fill: RED, anchor: 'middle' });
    }
    s += txt(EX + EW / 2, EY + EH + 14, 'elevation', { size: 9, fill: MID, anchor: 'middle' });
    // Cross-section.
    var SX = 200, SY = top + 44, SS = 96;
    s += rect(SX, SY, SS, SS, { fill: '#F8FAFC' });
    s += rect(SX + 12, SY + 12, SS - 24, SS - 24, { dash: '4,3', stroke: MID });
    [[SX + 12, SY + 12], [SX + SS - 12, SY + 12], [SX + 12, SY + SS - 12], [SX + SS - 12, SY + SS - 12]].forEach(function (p) {
      s += circle(p[0], p[1], 6, {});
    });
    s += txt(SX + SS / 2, SY + SS + 16, b + ' × ' + h + ' mm', { size: 10, anchor: 'middle' });
    s += txt(SX + SS / 2, SY + SS + 30, 'section', { size: 9, fill: MID, anchor: 'middle' });
    // Labels.
    var ly2 = 268;
    if (main) s += txt(10, ly2, barLabel(main), { size: 10 });
    if (links) s += txt(10, ly2 + 13, barLabel(links) + ' @ ' + (d.linkSpacing || '?') + ' mm c/c', { size: 10 });
    if (lapNote) s += txt(10, ly2 + 26, lapNote, { size: 9, fill: MID });
    s += '</svg>';
    return s;
  }

  // ------------------------------------------------------------------
  // Slab plan, drawn from the panel's real corner coordinates.
  // Uniform scale; x-bars parallel to lx, y-bars parallel to ly.
  // Top-steel bands (0.3l) along the continuous edges; torsion
  // corners marked. Edge order follows the polygon winding, so bands
  // are placed from the edge endpoints, never from an index guess.
  // ------------------------------------------------------------------
  function slabDetailSVG(entry, bbsMember, design) {
    var p = entry.design || {};
    var lines = bbsMember.lines || [];
    var lx = p.lx, ly = p.ly;
    if (!isNum(lx) || !isNum(ly)) {
      return '<svg viewBox="0 0 360 60" xmlns="http://www.w3.org/2000/svg" role="img"><rect x="0" y="0" width="360" height="24" fill="' + RED_BG + '"/>' +
        txt(8, 16, 'No slab geometry to draw.', { size: 11, fill: RED, bold: true }) + '</svg>';
    }
    var corners = (p.corners && p.corners.length >= 3) ? p.corners : [[0, 0], [lx, 0], [lx, ly], [0, ly]];
    // Top-steel and torsion lines decide how tall the sheet must be,
    // so they are counted before the sheet is opened.
    var tops = findLines(lines, 'X').concat(findLines(lines, 'Y')).filter(function (l) { return l.roleLabel.indexOf('Top') === 0; });
    // DD1 (2 Jan 2027): the BBS torsion lines carry role
    // 'torsion-N', not 'R' — the old prefix 'R' matched nothing,
    // so the torsion label (and every torsion mark but the first)
    // never rendered. The mark itself still starts with 'R'
    // (markFor role 'R'), only the line role differs.
    var tors = findLines(lines, 'torsion');
    var top = bbsMember.pass ? 0 : 28;
    var ly2 = top + 242;
    // The footer sits BELOW the last label, and the sheet grows to fit
    // it — the old fixed y=296 collided with the top-steel labels on
    // slabs with several top lines and ran past the 300 viewBox.
    var lastY = ly2 + 13;
    if (tops.length) lastY = ly2 + 26 + (tops.length - 1) * 13;
    // DD1 (2 Jan 2027): every torsion bar mark is drawn, not just
    // the first — the marks list gets its own line when there is
    // more than one corner, so no BBS mark is missing from the sheet.
    if (tors.length) lastY = ly2 + 26 + tops.length * 13 + (tors.length > 1 ? Math.ceil(tors.length / 3) * 13 : 0);
    var footY = lastY + 13;
    var s = '';
    s += '<svg viewBox="0 0 360 ' + (footY + 8) + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Slab detail ' + esc(entry.id) + '">';
    if (!bbsMember.pass) s += failBanner(bbsMember.failReasons, 360);
    var xs = corners.map(function (c) { return c[0]; });
    var ys = corners.map(function (c) { return c[1]; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var bw = Math.max(maxX - minX, 0.1), bh = Math.max(maxY - minY, 0.1);
    var sc = Math.min(300 / bw, 170 / bh);
    var X0 = (360 - bw * sc) / 2 - minX * sc;
    var Y0 = top + 40 + maxY * sc; // plan y grows up; SVG y grows down
    function px(x) { return X0 + x * sc; }
    function py(y) { return Y0 - y * sc; }
    var clipId = 'clip-' + esc(entry.id) + '-F' + entry.floorIndex;
    var polyPts = corners.map(function (c) { return r0(px(c[0])) + ',' + r0(py(c[1])); }).join(' ');
    s += '<defs><clipPath id="' + clipId + '"><polygon points="' + polyPts + '"/></clipPath></defs>';
    var cx = corners.reduce(function (a, c) { return a + c[0]; }, 0) / corners.length;
    var cy = corners.reduce(function (a, c) { return a + c[1]; }, 0) / corners.length;
    // Top-steel bands at continuous edges (0.3l deep, inward).
    var edges = p.edges || [];
    edges.forEach(function (e) {
      if (e.condition !== 'continuous') return;
      var a = corners[e.index], b2 = corners[(e.index + 1) % corners.length];
      if (!a || !b2) return;
      var depth = e.isLong ? 0.3 * lx : 0.3 * ly;
      var mx = (a[0] + b2[0]) / 2, my = (a[1] + b2[1]) / 2;
      var ix = cx - mx, iy = cy - my;
      var il = Math.hypot(ix, iy) || 1;
      var ox = ix / il * depth, oy = iy / il * depth;
      s += '<polygon points="' + r0(px(a[0])) + ',' + r0(py(a[1])) + ' ' + r0(px(b2[0])) + ',' + r0(py(b2[1])) +
        ' ' + r0(px(b2[0] + ox)) + ',' + r0(py(b2[1] + oy)) + ' ' + r0(px(a[0] + ox)) + ',' + r0(py(a[1] + oy)) +
        '" fill="' + GREY + '" stroke="' + MID + '" stroke-width="1" stroke-dasharray="4,3"/>';
    });
    // Panel outline.
    s += '<polygon points="' + polyPts + '" fill="#F8FAFC" stroke="' + NAVY + '" stroke-width="2"/>';
    // Bottom bars: 5 representative lines each way, clipped to the
    // panel. lx runs along the shorter bounding-box side.
    var lxAlongX = bw <= bh;
    var xb = findLine(lines, 'X'), yb = findLine(lines, 'Y');
    var i;
    s += '<g clip-path="url(#' + clipId + ')">';
    if (xb) for (i = 0; i < 5; i++) {
      var f = (i + 0.5) / 5;
      if (lxAlongX) s += line(px(minX), py(minY + f * bh), px(maxX), py(minY + f * bh), { w: 1.5 });
      else s += line(px(minX + f * bw), py(minY), px(minX + f * bw), py(maxY), { w: 1.5 });
    }
    if (yb) for (i = 0; i < 5; i++) {
      var f2 = (i + 0.5) / 5;
      if (lxAlongX) s += line(px(minX + f2 * bw), py(minY), px(minX + f2 * bw), py(maxY), { w: 1.5 });
      else s += line(px(minX), py(minY + f2 * bh), px(maxX), py(minY + f2 * bh), { w: 1.5 });
    }
    s += '</g>';
    // Torsion corners.
    (p.torsion || []).forEach(function (t) {
      if (!t.at) return;
      var tx = px(t.at[0]), ty = py(t.at[1]);
      s += rect(tx - 7, ty - 7, 14, 14, { fill: RED_BG, stroke: RED, w: 1 });
      s += txt(tx, ty + 3, 'T', { size: 9, fill: RED, anchor: 'middle', bold: true });
    });
    // Dimensions.
    s += txt(180, top + 226, 'lx = ' + lx + ' m · ly = ' + ly + ' m', { size: 10, anchor: 'middle' });
    // Labels.
    var lx1 = barLabel(findLine(lines, 'X'));
    var ly1 = barLabel(findLine(lines, 'Y'));
    if (lx1) s += txt(10, ly2, lx1 + ' — parallel to lx', { size: 10 });
    if (ly1) s += txt(10, ly2 + 13, ly1 + ' — parallel to ly', { size: 10 });
    tops.forEach(function (l, ti) {
      s += txt(10, ly2 + 26 + ti * 13, barLabel(l) + ' — top steel, 0.30l band', { size: 10 });
    });
    if (tors.length) s += txt(10, ly2 + 26 + tops.length * 13, barLabel(tors[0]) + ' × ' + tors.length + ' corners — torsion steel', { size: 10 });
    if (tors.length > 1) {
      // One line per 3 marks — a 5-corner panel's marks never
      // truncate, so every BBS mark is drawn on the sheet.
      for (var ci = 0; ci < tors.length; ci += 3) {
        var chunk = tors.slice(ci, ci + 3).map(function (l) { return l.mark; }).join(' · ');
        s += txt(10, ly2 + 39 + tops.length * 13 + (ci / 3) * 13, (ci === 0 ? 'Torsion marks: ' : '') + chunk, { size: 9 });
      }
    }
    s += txt(180, footY, 'Slab ' + entry.id + ' · plan, not to scale', { size: 9, fill: MID, anchor: 'middle' });
    s += '</svg>';
    return s;
  }

  // DD1 (Design & Detailing, 2 Jan 2027) — flagged gaps the engine
  // cannot draw, stated on the sheet instead of silently omitted:
  // the engine has NO pedestal design, NO hook data (BBS shapes
  // only) and NO wall member design. Never invent a value for one.
  var HOOKS_GAP = 'Hooks: not designed — the engine has no hook data (BBS shapes only); hook lengths are not scheduled, so confirm hooks before cutting steel.';
  var PEDESTAL_GAP = 'Pedestal: not designed — the engine has no pedestal design; this footing is drawn as a pad with no pedestal.';
  function barsText(l) {
    if (!l) return null;
    return l.count + l.sizeLabel;
  }

  // ------------------------------------------------------------------
  // Beam cross-section. Bars in place: bottom bars and top bars as
  // circles, links as the inner (stirrup) rectangle, cover and
  // dimensions labelled. Schematic, not to scale.
  // ------------------------------------------------------------------
  function beamSectionSVG(entry, bbsMember, design) {
    var sd = entry.design || {};
    var b = sd.b || entry.b, h = sd.h || entry.h;
    if (!isNum(b) || !isNum(h)) return null;
    var lines = bbsMember.lines || [];
    var bottom = findLine(lines, 'bottom');
    var topLeft = findLine(lines, 'top-left');
    var topRight = findLine(lines, 'top-right');
    var links = findLine(lines, 'links');
    var cover = (design && isNum(design.coverMm)) ? design.coverMm : 25;
    var top = bbsMember.pass ? 0 : 28;
    // Section box: fit b x h into 200 x 130 px.
    var sc = Math.min(200 / b, 130 / h);
    var W = b * sc, H = h * sc;
    var X0 = (360 - W) / 2, Y0 = top + 44;
    var covPx = Math.max(6, cover * sc);
    // Label stack below the box.
    var labels = [];
    if (bottom) labels.push(barLabel(bottom) + ' — bottom');
    [topLeft, topRight].forEach(function (l, i) {
      if (l) labels.push(barLabel(l) + ' — top (' + (i === 0 ? 'left' : 'right') + ' support)');
    });
    if (links) labels.push(barLabel(links) + ' @ ' + (sd.links ? sd.links.spacing : '?') + ' mm c/c — links');
    var ly = Y0 + H + 18;
    var footY = ly + labels.length * 13 + 13;
    var s = '';
    s += '<svg viewBox="0 0 360 ' + Math.round(footY + 8) + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Beam cross-section ' + esc(entry.id) + '">';
    if (!bbsMember.pass) s += failBanner(bbsMember.failReasons, 360);
    // Section outline + link (stirrup) rectangle at the cover.
    s += rect(X0, Y0, W, H, { fill: '#F8FAFC' });
    s += rect(X0 + covPx, Y0 + covPx, W - 2 * covPx, H - 2 * covPx, { dash: '4,3', stroke: MID });
    function barRow(l, y) {
      if (!l || !l.count) return;
      var n = l.count;
      var r = Math.max(3, Math.min(6, (W - 2 * covPx) / Math.max(1, 2 * n)));
      var span = W - 2 * covPx - 2 * r;
      for (var i = 0; i < n; i++) {
        var cx = X0 + covPx + r + (n === 1 ? span / 2 : (i / (n - 1)) * span);
        s += circle(cx, y, r, {});
      }
    }
    var topY = Y0 + covPx + 6, botY = Y0 + H - covPx - 6;
    // Top bars: the heavier end governs the drawn count; both ends
    // are labelled below, so the drawing never invents a bar.
    var topN = Math.max(topLeft ? topLeft.count : 0, topRight ? topRight.count : 0);
    barRow(topLeft && topLeft.count >= topN ? topLeft : topRight, topY);
    barRow(bottom, botY);
    // Dimensions.
    s += txt(180, Y0 - 8, 'b = ' + b + ' mm', { size: 10, anchor: 'middle' });
    s += txt(X0 + W + 6, Y0 + H / 2, 'h = ' + h + ' mm', { size: 10 });
    s += txt(180, Y0 + H + 6, 'cover ' + cover + ' mm', { size: 9, fill: MID, anchor: 'middle' });
    labels.forEach(function (lb, i) {
      s += txt(10, ly + i * 13, fitText(lb, 340, 10, false), { size: 10 });
    });
    s += txt(180, footY, 'Beam ' + entry.id + ' · ' + b + '×' + h + ' mm · cross-section, not to scale', { size: 9, fill: MID, anchor: 'middle' });
    s += '</svg>';
    return s;
  }

  // ------------------------------------------------------------------
  // Slab sectional cut (through lx). Bottom bars run along the cut
  // (drawn as a line), distribution bars across it (drawn as dots),
  // top steel in the 0.30l bands at the continuous ends, cover top
  // and bottom. Vertical scale exaggerated so the thickness reads.
  // ------------------------------------------------------------------
  function slabSectionSVG(entry, bbsMember, design) {
    var p = entry.design || {};
    var lx = p.lx, ly = p.ly, h = p.h;
    if (!isNum(lx) || !isNum(ly) || !isNum(h)) return null;
    var lines = bbsMember.lines || [];
    var xb = findLine(lines, 'X'), yb = findLine(lines, 'Y');
    var tops = findLines(lines, 'X').concat(findLines(lines, 'Y')).filter(function (l) { return l.roleLabel.indexOf('Top') === 0; });
    var cover = isNum(p.coverMm) ? p.coverMm : ((design && isNum(design.coverMm)) ? design.coverMm : 25);
    var pos = p.positions || {};
    var top = bbsMember.pass ? 0 : 28;
    var Lmm = lx * 1000;
    var sx = 300 / Lmm;
    var sy = Math.max(sx, 44 / h); // thickness reads at least 44 px
    var X0 = 30, Y0 = top + 52, W = 300, H = h * sy;
    var labels = [];
    if (xb) labels.push(barLabel(xb) + ' — bottom, parallel to lx');
    if (yb) labels.push(barLabel(yb) + ' — distribution, parallel to ly');
    tops.forEach(function (l) { labels.push(barLabel(l) + ' — top steel, 0.30l band'); });
    var ly2 = Y0 + H + 30;
    var footY = ly2 + labels.length * 13 + 13;
    var s = '';
    s += '<svg viewBox="0 0 360 ' + Math.round(footY + 8) + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Slab section ' + esc(entry.id) + '">';
    if (!bbsMember.pass) s += failBanner(bbsMember.failReasons, 360);
    // Slab outline.
    s += rect(X0, Y0, W, H, { fill: '#F8FAFC' });
    // Bottom bars (along the cut): a line at the cover.
    if (xb) s += line(X0 + 4, Y0 + H - cover * sy, X0 + W - 4, Y0 + H - cover * sy, { w: 2.5 });
    // Distribution bars across the cut: dots at their spacing.
    if (yb && pos.yMid && pos.yMid.bars && isNum(pos.yMid.bars.spacing) && pos.yMid.bars.spacing > 0) {
      var sp = pos.yMid.bars.spacing;
      var n = Math.floor(Lmm / sp) + 1;
      var shown = Math.min(n, 15);
      for (var i = 0; i < shown; i++) {
        var cx = X0 + (i / (shown - 1)) * (W - 8) + 4;
        s += circle(cx, Y0 + H - cover * sy, 3, {});
      }
    }
    // Top steel in the 0.30l bands at each end.
    if (tops.length) {
      var band = 0.3 * W;
      s += line(X0 + 4, Y0 + cover * sy, X0 + band, Y0 + cover * sy, { w: 2.5 });
      s += line(X0 + W - band, Y0 + cover * sy, X0 + W - 4, Y0 + cover * sy, { w: 2.5 });
      s += txt(X0 + band / 2, Y0 - 6, '0.30l', { size: 9, fill: MID, anchor: 'middle' });
      s += txt(X0 + W - band / 2, Y0 - 6, '0.30l', { size: 9, fill: MID, anchor: 'middle' });
    }
    // Dimensions — one centred line under the slab, so no label
    // can run past the sheet edge (the old right-hand 'h =' /
    // 'cover' labels overflowed the 360 viewBox).
    s += txt(180, Y0 + H + 14, 'lx = ' + lx + ' m · h = ' + h + ' mm · cover ' + cover + ' mm', { size: 10, anchor: 'middle' });
    labels.forEach(function (lb, i) {
      s += txt(10, ly2 + i * 13, fitText(lb, 340, 10, false), { size: 10 });
    });
    s += txt(180, footY, fitText('Slab ' + entry.id + ' · section through lx, not to scale', 340, 9, false), { size: 9, fill: MID, anchor: 'middle' });
    s += '</svg>';
    return s;
  }

  // ------------------------------------------------------------------
  // Footing: plan (top) + section (bottom) in one sheet. Plan: pad
  // outline, column footprint in the centre, bottom bars both ways
  // as representative lines. Section: pad depth, column stub, bottom
  // bars end-on, cover. All bars from the BBS lines — never invented.
  // ------------------------------------------------------------------
  function footingDetailSVG(entry, bbsMember, design) {
    var L = entry.L, B = entry.B, h = entry.h;
    if (!isNum(L) || !isNum(B) || !isNum(h)) return null;
    var lines = bbsMember.lines || [];
    var xb = findLine(lines, 'bottom-x');
    var yb = findLine(lines, 'bottom-y');
    var plinks = findLine(lines, 'punching-links');
    var cover = isNum(entry.coverMm) ? entry.coverMm : 40;
    var top = bbsMember.pass ? 0 : 28;
    // Plan: fit L x B into 280 x 130 px.
    var sp = Math.min(280 / L, 130 / B);
    var PW = L * sp, PH = B * sp;
    var PX = (360 - PW) / 2, PY = top + 44;
    // Section: same horizontal scale, depth at least 44 px.
    var ss = Math.max(sp, 44 / h);
    var SW = L * ss, SH = h * ss;
    var SX = (360 - SW) / 2, SY = PY + PH + 56;
    var labels = [];
    if (xb) labels.push(barLabel(xb) + ' — bottom, along L');
    if (yb) labels.push(barLabel(yb) + ' — bottom, along B');
    if (plinks) labels.push(barLabel(plinks) + ' — punching links');
    var ly = SY + SH + 30;
    var footY = ly + labels.length * 13 + 13;
    var s = '';
    s += '<svg viewBox="0 0 360 ' + Math.round(footY + 8) + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Footing detail ' + esc(entry.id) + '">';
    if (!bbsMember.pass) s += failBanner(bbsMember.failReasons, 360);
    s += txt(10, top + 30, 'PLAN', { size: 10, fill: MID, bold: true });
    // Plan outline + column footprint.
    s += rect(PX, PY, PW, PH, { fill: '#F8FAFC' });
    if (isNum(entry.colB) && isNum(entry.colH)) {
      var cw = Math.max(10, entry.colB * sp), ch = Math.max(10, entry.colH * sp);
      s += rect(PX + (PW - cw) / 2, PY + (PH - ch) / 2, cw, ch, { fill: GREY });
      s += txt(PX + PW / 2, PY + PH / 2 + 3, 'column', { size: 9, fill: MID, anchor: 'middle' });
    }
    // Representative bars: 5 each way, clipped to the pad.
    var i;
    if (xb) for (i = 0; i < 5; i++) {
      var fy = PY + (i + 0.5) / 5 * PH;
      s += line(PX + 3, fy, PX + PW - 3, fy, { w: 1.5 });
    }
    if (yb) for (i = 0; i < 5; i++) {
      var fx = PX + (i + 0.5) / 5 * PW;
      s += line(fx, PY + 3, fx, PY + PH - 3, { w: 1.5 });
    }
    s += txt(180, PY + PH + 14, 'L = ' + L + ' mm · B = ' + B + ' mm', { size: 10, anchor: 'middle' });
    // Section.
    s += txt(10, SY - 14, 'SECTION', { size: 10, fill: MID, bold: true });
    s += rect(SX, SY, SW, SH, { fill: '#F8FAFC' });
    if (isNum(entry.colB)) {
      var sw2 = Math.max(10, entry.colB * ss);
      s += rect(SX + (SW - sw2) / 2, SY - 26, sw2, 26, { fill: GREY });
    }
    // Bottom bars end-on: representative dots at the cover.
    if (xb) {
      var n = Math.min(xb.count, 9);
      for (i = 0; i < n; i++) {
        var bx = SX + (n === 1 ? SW / 2 : (4 + (i / (n - 1)) * (SW - 8)));
        s += circle(bx, SY + SH - Math.max(5, cover * ss), 3, {});
      }
    }
    s += txt(180, SY + SH + 14, 'L = ' + L + ' mm · h = ' + h + ' mm · cover ' + cover + ' mm', { size: 10, anchor: 'middle' });
    labels.forEach(function (lb, i2) {
      s += txt(10, ly + i2 * 13, fitText(lb, 340, 10, false), { size: 10 });
    });
    s += txt(180, footY, fitText('Footing ' + entry.id + ' · ' + L + '×' + B + '×' + h + ' mm · plan + section, not to scale', 340, 9, false), { size: 9, fill: MID, anchor: 'middle' });
    s += '</svg>';
    return s;
  }

  // ------------------------------------------------------------------
  // Stair waist section: lower landing, flight up the slope, upper
  // landing; steps on top, waist thickness, main bars along the
  // soffit, distribution bars as ticks. Going/riser/waist/landing
  // dimensions from the design — never invented.
  // ------------------------------------------------------------------
  function stairDetailSVG(entry, bbsMember, design) {
    var f = entry.design || {};
    if (!isNum(f.runMm) || !isNum(f.riseMm) || !isNum(f.h)) return null;
    var lines = bbsMember.lines || [];
    var main = findLine(lines, 'main');
    var dist = findLine(lines, 'distribution');
    var cover = (design && isNum(design.coverMm)) ? design.coverMm : 25;
    var top = bbsMember.pass ? 0 : 28;
    var landLow = isNum(f.landLowMm) ? f.landLowMm : 0;
    var landHigh = isNum(f.landHighMm) ? f.landHighMm : 0;
    var totalH = landLow + f.runMm + landHigh;
    var sc = Math.min(300 / Math.max(totalH, 1), 130 / Math.max(f.riseMm, 1));
    var X0 = 30, YB = top + 178; // base (lower floor) level
    function px(mm) { return X0 + mm * sc; }
    function py(mm) { return YB - mm * sc; } // mm above the base
    var labels = [];
    if (main) labels.push(barLabel(main) + ' — main, along the waist');
    if (dist) labels.push(barLabel(dist) + ' — distribution, across the flight');
    // Dimension lines sit below the soffit (centred on the SHEET,
    // not on the flight — a short flight's midpoint is near the
    // sheet edge and the text ran off it); the bar labels sit below
    // them, so nothing collides.
    var ly = YB + 62;
    var footY = ly + labels.length * 13 + 13;
    var s = '';
    s += '<svg viewBox="0 0 360 ' + Math.round(footY + 8) + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Stair detail ' + esc(entry.id) + '">';
    if (!bbsMember.pass) s += failBanner(bbsMember.failReasons, 360);
    // Waist thickness, perpendicular to the slope.
    var run = f.runMm, rise = f.riseMm;
    var len = Math.hypot(run, rise) || 1;
    var ux = run / len, uy = -rise / len; // up-slope unit vector (SVG y down)
    var nx = -uy, ny = ux; // outward normal (down-slope side = soffit)
    var hPx = f.h * sc;
    // Flight waist as a parallelogram: top edge along the slope,
    // soffit edge offset by the waist thickness along the normal.
    var xA = px(landLow), yA = py(0);
    var xB = px(landLow + run), yB = py(rise);
    function off(x, y) { return [x + nx * hPx, y + ny * hPx]; }
    var a2 = off(xA, yA), b2 = off(xB, yB);
    // Landings: horizontal slabs at the waist thickness.
    if (landLow > 0) {
      s += rect(px(0), yA, landLow * sc, hPx, { fill: '#F8FAFC' });
    }
    if (landHigh > 0) {
      s += rect(px(landLow + run), yB - hPx, landHigh * sc, hPx, { fill: '#F8FAFC' });
    }
    s += '<polygon points="' + r0(xA) + ',' + r0(yA) + ' ' + r0(xB) + ',' + r0(yB) + ' ' +
      r0(b2[0]) + ',' + r0(b2[1]) + ' ' + r0(a2[0]) + ',' + r0(a2[1]) +
      '" fill="#F8FAFC" stroke="' + NAVY + '" stroke-width="1.5"/>';
    // Steps: tread/riser zigzag on top of the flight.
    var treads = isNum(f.treads) ? f.treads : 0;
    if (treads > 0) {
      var pts = [];
      for (var i = 0; i <= treads; i++) {
        var sx = px(landLow + (i / treads) * run);
        var sy = py((i / treads) * rise);
        if (i === 0) pts.push(r0(sx) + ',' + r0(sy));
        else { pts.push(r0(sx) + ',' + r0(py(((i - 1) / treads) * rise))); pts.push(r0(sx) + ',' + r0(sy)); }
      }
      s += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + NAVY + '" stroke-width="1.5"/>';
    }
    // Main bars: a line parallel to the soffit at the cover —
    // inside the concrete, i.e. back up from the soffit edge.
    if (main) {
      var cPx = cover * sc;
      var mA = [a2[0] - nx * cPx, a2[1] - ny * cPx];
      var mB = [b2[0] - nx * cPx, b2[1] - ny * cPx];
      s += line(mA[0], mA[1], mB[0], mB[1], { w: 2.5 });
    }
    // Distribution bars: ticks across the waist.
    if (dist) {
      for (var j = 0; j < 8; j++) {
        var fr = (j + 0.5) / 8;
        var tx = xA + (xB - xA) * fr, ty = yA + (yB - yA) * fr;
        s += line(tx, ty, tx + nx * hPx * 0.8, ty + ny * hPx * 0.8, { stroke: MID, w: 1.5 });
      }
    }
    // Dimensions.
    s += txt(180, YB + 34, 'going ' + (isNum(f.goingMm) ? f.goingMm : '?') + ' mm · riser ' + (isNum(f.riserMm) ? f.riserMm : '?') + ' mm', { size: 10, anchor: 'middle' });
    s += txt(180, YB + 48, 'waist h = ' + f.h + ' mm · ' + treads + ' treads · rise ' + f.riseMm + ' mm', { size: 10, anchor: 'middle' });
    if (landLow > 0) s += txt(px(landLow / 2), yA - 6, 'landing ' + landLow + ' mm', { size: 9, fill: MID, anchor: 'middle' });
    if (landHigh > 0) s += txt(px(landLow + run + landHigh / 2), yB - hPx - 6, 'landing ' + landHigh + ' mm', { size: 9, fill: MID, anchor: 'middle' });
    labels.forEach(function (lb, i2) {
      s += txt(10, ly + i2 * 13, fitText(lb, 340, 10, false), { size: 10 });
    });
    s += txt(180, footY, 'Stair ' + entry.id + ' · waist section, not to scale', { size: 9, fill: MID, anchor: 'middle' });
    s += '</svg>';
    return s;
  }

  function detailFor(kind, entry, bbsMember, design) {
    if (!bbsMember) return null;
    // No drawable geometry (a no-geometry transfer beam, a
    // ground-bearing or undesigned slab): there is nothing to draw.
    // The BBS member still records the reason — no empty sheet.
    if ((kind === 'beam' || kind === 'transfer-beam') && !isNum(entry.L)) return null;
    if ((kind === 'slab' || kind === 'roof-slab') && (!entry.design || !isNum(entry.design.lx) || !isNum(entry.design.ly))) return null;
    if (kind === 'footing' && (!isNum(entry.L) || !isNum(entry.B) || !isNum(entry.h))) return null;
    if (kind === 'stair' && (!entry.design || !isNum(entry.design.runMm) || !isNum(entry.design.riseMm))) return null;
    var base = {
      kind: kind, id: entry.id, floorIndex: entry.floorIndex != null ? entry.floorIndex : 0,
      title: bbsMember.title, pass: bbsMember.pass,
      failReasons: bbsMember.failReasons || [],
      marks: bbsMember.marks || [], lines: bbsMember.lines || [],
      noSteelReason: bbsMember.noSteelReason || null, notes: []
    };
    if (kind === 'beam' || kind === 'transfer-beam') base.svg = beamDetailSVG(entry, bbsMember, design);
    else if (kind === 'column') base.svg = columnDetailSVG(entry, bbsMember, design);
    else if (kind === 'slab' || kind === 'roof-slab') base.svg = slabDetailSVG(entry, bbsMember, design);
    else if (kind === 'footing') base.svg = footingDetailSVG(entry, bbsMember, design);
    else if (kind === 'stair') base.svg = stairDetailSVG(entry, bbsMember, design);
    else return null;
    // DD1 (2 Jan 2027): the second view of the member — the beam
    // cross-section beside its elevation, the slab sectional cut
    // beside its whole-slab plan. The sheet modal renders base.svg
    // then base.extra, so both views print together.
    if ((kind === 'beam' || kind === 'transfer-beam')) {
      var bx = beamSectionSVG(entry, bbsMember, design);
      if (bx) base.extra = { label: 'Cross-section', svg: bx };
    } else if (kind === 'slab' || kind === 'roof-slab') {
      var sx = slabSectionSVG(entry, bbsMember, design);
      if (sx) base.extra = { label: 'Sectional cut', svg: sx };
    }
    if (!bbsMember.pass) base.notes.push('This member FAILED its design checks — the bars shown are the designed bars, not a passing design. Fix the design before cutting steel.' + ((bbsMember.failReasons && bbsMember.failReasons[0]) ? ' Reason: ' + bbsMember.failReasons[0] : ''));
    // DD1 (2 Jan 2027): flagged gaps — stated on the sheet, never
    // silently omitted and never invented (see HOOKS_GAP /
    // PEDESTAL_GAP above; walls have no member design at all, so no
    // wall sheet exists to carry the note — the Detailing page
    // states the wall gap instead).
    if (kind === 'beam' || kind === 'column' || kind === 'footing' || kind === 'stair') base.notes.push(HOOKS_GAP);
    if (kind === 'footing') base.notes.push(PEDESTAL_GAP);
    (bbsMember.lines || []).forEach(function (l) {
      if (l.toConfirm) base.notes.push(l.mark + ': ' + (l.note || 'length to confirm'));
    });
    return base;
  }

  // Build every detail sheet for a BBS result, matched to the
  // design members by kind + id + floor. Beam (elevation +
  // cross-section), column (elevation + section), slab (whole-slab
  // plan + sectional cut), footing (plan + section) and stair
  // (waist section) sheets are drawn; other member kinds
  // (combined footings, rafts, pile caps, shear walls) are scheduled
  // in the BBS but have no drawn sheet — the sheet modal says so
  // (a flagged gap, never a silent omission).
  function buildDetails(bbs, design) {
    var out = [];
    function findDesign(kind, id, floorIndex) {
      var list = null;
      if (kind === 'beam') list = design.beams || [];
      else if (kind === 'column') list = design.columns || [];
      else if (kind === 'slab') list = design.slabs || [];
      else if (kind === 'roof-slab') list = (design.roof && design.roof.slabs) || [];
      else if (kind === 'transfer-beam') list = design.transferBeams || [];
      else if (kind === 'footing') list = (design.footings && design.footings.footings) || [];
      else if (kind === 'stair') list = (design.stairs && design.stairs.stairs) || [];
      if (!list) return null;
      var found = null;
      list.forEach(function (e) {
        // Footings carry no floorIndex — match on id only, the same
        // rule the Footings route's findFooting uses.
        if (kind === 'footing') { if (e.id === id) found = e; }
        else if (e.id === id && e.floorIndex === floorIndex) found = e;
      });
      return found;
    }
    (bbs.members || []).forEach(function (m) {
      var entry = findDesign(m.kind, m.id, m.floorIndex);
      if (!entry) return;
      if (m.kind === 'transfer-beam') {
        var sd = (entry.design && entry.design.spans && entry.design.spans[0]) || {};
        entry = { id: entry.id, floorIndex: entry.floorIndex, L: entry.L || sd.L,
          b: sd.b, h: sd.h, design: sd, spanIndex: 0, lineIndex: -1,
          x1: entry.ax, y1: entry.ay, x2: entry.bx, y2: entry.by,
          horizontal: Math.abs((entry.by || 0) - (entry.ay || 0)) < 0.001 };
      }
      var d = detailFor(m.kind, entry, m, design);
      if (d) out.push(d);
    });
    return out;
  }

  return {
    beamDetailSVG: beamDetailSVG,
    beamSectionSVG: beamSectionSVG,
    columnDetailSVG: columnDetailSVG,
    slabDetailSVG: slabDetailSVG,
    slabSectionSVG: slabSectionSVG,
    footingDetailSVG: footingDetailSVG,
    stairDetailSVG: stairDetailSVG,
    detailFor: detailFor,
    buildDetails: buildDetails
  };
});
