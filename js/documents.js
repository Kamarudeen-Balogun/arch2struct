// Arch2Struct — the two full documents (js/documents.js).
//
// Pure module: no DOM, no I/O. Builds the Detailing Package and
// the Design Calculations documents as HTML strings from the SAME
// engine run (run.design / run.loads), the SAME BBS and the SAME
// detail sheets (DD1) and calculation views (DD2) as the
// per-member views — single source of truth. If a document number
// disagrees with the per-member view, that is a bug.
//
// Floor by floor, ground to top, whatever floors the project has;
// every member appears (completeness rule) — a member with no
// detailing or no calculation gets a flagged gap entry, never a
// silent omission. BMD/SFD diagrams come from js/diagrams.js
// (recomputed from the governing analysis case); cross-sections,
// elevations, plans and sectional cuts are DD1's sheets, reused
// here, not redrawn. Formulas are rendered by js/equations.js
// (stacked fractions, subscripts, superscripts) — the same shared
// helper as the per-member calculation views.
//
// General code path: no project ids, names, counts, floor names
// or member lists anywhere in here — the flagship is the test
// case, not the scope.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.A2S = root.A2S || {}; root.A2S.documents = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function r1(x) { return Math.round(x * 10) / 10; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function fmt(x, d) {
    if (!isNum(x)) return '—';
    var p = Math.pow(10, d == null ? 1 : d);
    return String(Math.round(x * p) / p);
  }
  function tv(x) { return (x && typeof x === 'object' && 'value' in x) ? x.value : x; }
  function anchorId(doc, kind, id, fi, occ) {
    var safe = String(id == null ? '' : id).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'member';
    return doc + '-' + kind + '-' + safe + '-f' + fi + (occ > 0 ? '-n' + occ : '');
  }
  // The document anchor for one member in each document — used by
  // the per-member views to link to the member's place in both
  // documents. Roof members/purlins/slabs and shear walls have no
  // per-member detailing section, so they point at the Roof /
  // Lateral section (detailing) and the Roof / Lateral section
  // (calculations); walls with no design point at the gaps card.
  function docAnchorFor(kind, id, fi) {
    if (kind === 'roof-member' || kind === 'roof-purlin' || kind === 'roof-slab') {
      return { det: 'det-roof', calc: 'calc-roof' };
    }
    if (kind === 'shear-wall') return { det: 'det-gaps', calc: 'calc-lateral' };
    return { det: anchorId('det', kind, id, fi == null ? 0 : fi, 0), calc: anchorId('calc', kind, id, fi == null ? 0 : fi, 0) };
  }
  function sectionAnchor(doc, name) { return doc + '-' + name; }

  // ---- enumeration (the completeness rule) ----
  // Every member in the model, with its design entry, its BBS
  // member (if any) and its DD1 sheet (if any). `status` is
  // 'full' when the member has a design + a section, 'gap' when
  // the document must say so instead of omitting it.
  function enumerate(ctx) {
    var run = ctx.run, design = run.design || {};
    var items = [];
    function bbsMember(kind, id, fi) {
      if (!ctx.bbs || !ctx.bbs.members) return null;
      var found = null;
      ctx.bbs.members.forEach(function (m) {
        if (!found && m.kind === kind && m.id === id && m.floorIndex === fi) found = m;
      });
      return found;
    }
    function sheetFor(kind, id, fi) {
      if (!ctx.details) return null;
      var found = null;
      ctx.details.forEach(function (d) {
        if (!found && d.kind === kind && d.id === id && d.floorIndex === fi) found = d;
      });
      return found;
    }
    function occIndex(kind, id, fi) {
      var n = 0;
      items.forEach(function (it) {
        if (it.kind === kind && it.id === id && it.floorIndex === fi) n++;
      });
      return n;
    }
    function push(kind, id, fi, entry, opts) {
      opts = opts || {};
      var occ = occIndex(kind, id, fi);
      items.push({
        kind: kind, id: id, floorIndex: fi, occ: occ,
        entry: entry, design: entry ? entry.design : null,
        bbs: bbsMember(kind, id, fi), sheet: sheetFor(kind, id, fi),
        status: opts.status || ((entry && entry.design) ? 'full' : 'gap'),
        gapReason: opts.gapReason || '',
        calcKind: opts.calcKind || kind, calcEntry: opts.calcEntry || entry,
        detAnchor: anchorId('det', kind, id, fi, occ),
        calcAnchor: anchorId('calc', kind, id, fi, occ)
      });
    }
    (design.beams || []).forEach(function (b) { push('beam', b.id, b.floorIndex, b); });
    (design.columns || []).forEach(function (c) { push('column', c.id, c.floorIndex, c); });
    (design.slabs || []).forEach(function (s) {
      if (s.design) push('slab', s.id, s.floorIndex, s);
      else if (s.groundBearing) push('slab', s.id, s.floorIndex, s, {
        status: 'gap',
        gapReason: 'Ground-bearing slab — it bears on the ground, not on beams, so it is not designed as a suspended slab. No suspended-slab calculation applies.'
      });
      else push('slab', s.id, s.floorIndex, s, {
        status: 'gap',
        gapReason: s.reason || 'Undesigned slab — no calculation in this run.'
      });
    });
    var footings = (design.footings && design.footings.footings) || [];
    if (design.footings && design.footings.blocked) {
      push('footing', '—', 0, null, {
        status: 'gap',
        gapReason: 'No footing calculation — bearing pressure has not been entered (required input, no default). Enter the allowable bearing pressure with its source on the Footings page.'
      });
    } else {
      // A footing object IS its design (xFlex/yFlex/punching on
      // the object itself, no .design) — it is full when it exists.
      footings.forEach(function (f) { push('footing', f.id, 0, f, { calcEntry: f, status: 'full' }); });
    }
    var stairs = (design.stairs && design.stairs.stairs) || [];
    if (design.stairs && design.stairs.blocked) {
      push('stair', '—', 0, null, {
        status: 'gap',
        gapReason: 'No stair calculation — the storey height has not been entered (required input, no default). Enter it on the Stairs page.'
      });
    } else {
      stairs.forEach(function (s) { push('stair', s.id, s.floorIndex, s); });
    }
    (design.transferBeams || []).forEach(function (tb) {
      if (tb.status === 'no-geometry' || !tb.design || !tb.design.spans || !tb.design.spans.length) {
        push('transfer-beam', tb.id, tb.floorIndex, tb, {
          status: 'gap',
          gapReason: 'No transfer beam was drawn (' + (tb.reason || 'no geometry') + '). Nearest ground-column line ' +
            (tb.nearestLine == null ? '—' : fmt(tb.nearestLine, 2) + ' m') + ' away.'
        });
      } else push('transfer-beam', tb.id, tb.floorIndex, tb);
    });
    var roof = design.roof || {};
    (roof.members || []).forEach(function (m) { push('roof-member', m.id, 0, m, { calcEntry: m }); });
    // A purlin object IS its design (no .design) — full when it exists.
    (roof.purlins || []).forEach(function (p) { push('roof-purlin', p.id, 0, p, { calcEntry: p, status: 'full' }); });
    (roof.slabs || []).forEach(function (s) { push('roof-slab', s.id, s.floorIndex == null ? 0 : s.floorIndex, s, { calcEntry: s }); });
    var h3 = design.h3 || {};
    // A shear-wall object IS its design (no .design) — full when
    // designed; blocked or outside-scope walls are flagged gaps.
    (h3.shearWalls || []).forEach(function (w) {
      if (w.blocked) push('shear-wall', w.id, 0, w, { calcEntry: w, status: 'gap', gapReason: w.blockedReason || 'Shear-wall calculation is blocked.' });
      else if (w.outsideScope) push('shear-wall', w.id, 0, w, { calcEntry: w, status: 'gap', gapReason: 'Outside scope — design in ProtaStructure. ' + (w.outsideScope || '') });
      else push('shear-wall', w.id, 0, w, { calcEntry: w, status: 'full' });
    });
    return items;
  }

  function completeness(ctx) {
    var items = enumerate(ctx);
    var gaps = items.filter(function (it) { return it.status === 'gap'; });
    var byKind = {};
    items.forEach(function (it) {
      byKind[it.kind] = byKind[it.kind] || { total: 0, full: 0, gap: 0 };
      byKind[it.kind].total++;
      if (it.status === 'full') byKind[it.kind].full++; else byKind[it.kind].gap++;
    });
    return { items: items, total: items.length, full: items.length - gaps.length, gaps: gaps, byKind: byKind };
  }

  // ---- shared bits ----
  function materials(ctx) {
    var run = ctx.run;
    var ls = (run.loads && run.loads.settings) || {};
    var ds = (run.design && run.design.settings) || {};
    var fcu = ds.fcu != null ? ds.fcu : (ls.fcu != null ? ls.fcu : '—');
    var fy = ds.fy != null ? ds.fy : (ls.fy != null ? ls.fy : '—');
    var factor = (ctx.AN && ctx.AN.STANDARDS && ctx.AN.STANDARDS.designStressFactor) || 0.87;
    return { fcu: fcu, fy: fy, factor: factor, coverMm: run.design ? run.design.coverMm : '—', footingCoverMm: ds.footingCoverMm };
  }
  function floorName(ctx, i) {
    if (ctx.floorName) return ctx.floorName(i);
    var names = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor'];
    return names[i] || ('Floor ' + (i + 1));
  }
  function todayStr(ctx) {
    if (ctx.today) return ctx.today;
    try { return new Date().toISOString().slice(0, 10); } catch (e) { return ''; }
  }
  function verdict(pass) { return pass ? '✓ PASS' : '✗ FAIL'; }
  function kindLabel(kind) {
    return { beam: 'Beam', column: 'Column', slab: 'Slab', footing: 'Footing', stair: 'Stair', 'transfer-beam': 'Transfer beam', 'roof-member': 'Roof member', 'roof-purlin': 'Purlin', 'roof-slab': 'Roof slab', 'shear-wall': 'Shear wall' }[kind] || kind;
  }
  function sectionLine(ctx, it) {
    var e = it.entry, d = it.design;
    if (!e) return '';
    if (it.kind === 'beam' && d) return d.b + '×' + d.h + ' mm · span ' + fmt(e.L, 2) + ' m';
    if (it.kind === 'column' && d) return d.b + '×' + d.h + ' mm · clear height ' + fmt(d.lo, 0) + ' mm';
    if (it.kind === 'slab' && d) return fmt(d.lx, 2) + ' × ' + fmt(d.ly, 2) + ' m · ' + d.h + ' mm thick · ' + (d.type || '');
    if (it.kind === 'footing' && e.L) return e.L + '×' + e.B + '×' + e.h + ' mm';
    if (it.kind === 'stair' && d) return 'waist ' + d.h + ' mm · effective span ' + fmt(d.leffM, 2) + ' m';
    if (it.kind === 'transfer-beam' && e.design && e.design.spans && e.design.spans[0]) {
      var sp = e.design.spans[0];
      return sp.b + '×' + sp.h + ' mm · span ' + fmt(e.L, 2) + ' m';
    }
    return '';
  }
  function barsProvidedText(it) {
    if (!it.bbs || !it.bbs.lines || !it.bbs.lines.length) return '';
    function shortRole(l) {
      if (l.role === 'bottom') return 'bottom';
      if (l.role === 'top-left') return 'top (left)';
      if (l.role === 'top-right') return 'top (right)';
      if (l.role === 'links') return 'links';
      if (l.role === 'main') return 'main';
      if (l.role === 'bottom-x') return 'along L';
      if (l.role === 'bottom-y') return 'along B';
      if (l.role === 'punching-links') return 'punching links';
      if (l.role === 'distribution') return 'distribution';
      if (l.role === 'X') return 'x';
      if (l.role === 'Y') return 'y';
      if (l.role && l.role.indexOf('torsion') === 0) return 'torsion';
      if (l.role && l.role.indexOf('top-') === 0) return 'top';
      return l.roleLabel || l.role;
    }
    return it.bbs.lines.map(function (l) { return l.count + l.sizeLabel + ' ' + shortRole(l); }).join(' · ');
  }
  function gapHTML(reason) {
    return '<div class="a2s-warn"><strong>Gap — shown, not hidden.</strong> ' + esc(reason) + '</div>';
  }
  // One equation line: the rendered formula, its value with unit,
  // and what it means in plain words. The formula comes from the
  // shared equations helper (stacked fractions, sub/superscripts);
  // the value is the engine's number, verbatim.
  function eqLine(ctx, formula, valueText, meaning) {
    var f = (ctx.equations && ctx.equations.renderFormula) ? ctx.equations.renderFormula(formula) : esc(formula);
    return '<div class="a2s-eq-line"><span class="a2s-eq">' + f + '</span>' +
      (valueText ? ' <span class="a2s-eq-val">= ' + esc(valueText) + '</span>' : '') +
      (meaning ? ' <span class="a2s-eq-meaning">— ' + esc(meaning) + '</span>' : '') + '</div>';
  }
  function eqBlockOpen(title) {
    return '<div class="a2s-eq-block"><p class="a2s-eq-title">' + esc(title) + '</p>';
  }

  // ---- floor plan (general arrangement, schematic) ----
  function floorPlanSVG(ctx, fi) {
    var project = ctx.project;
    var storey = (project.storeys || [])[fi] || {};
    var layout = (ctx.run.layouts || [])[fi] || {};
    var walls = storey.walls || [], rooms = storey.rooms || [], stairs = storey.stairs || [];
    var cols = layout.columns || [], beams = layout.beams || [];
    var slabs = [];
    ((ctx.run.design && ctx.run.design.slabs) || []).forEach(function (s) {
      if (s.floorIndex === fi && s.design && s.design.corners) slabs.push(s);
    });
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    function eat(x, y) { if (isNum(x) && isNum(y)) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; } }
    walls.forEach(function (w) { eat(w.x1, w.y1); eat(w.x2, w.y2); });
    rooms.forEach(function (r) { (r.polygon || []).forEach(function (p) { eat(p[0], p[1]); }); });
    cols.forEach(function (c) { eat(c.x, c.y); });
    beams.forEach(function (b) { eat(b.x1, b.y1); eat(b.x2, b.y2); });
    if (!isFinite(minX)) return '<p class="a2s-muted">No plan geometry on this floor.</p>';
    var W = 680, H = 400, pad = 24;
    var sc = Math.min((W - 2 * pad) / Math.max(0.1, maxX - minX), (H - 2 * pad) / Math.max(0.1, maxY - minY));
    function X(x) { return (pad + (x - minX) * sc).toFixed(1); }
    function Y(y) { return (H - pad - (y - minY) * sc).toFixed(1); }
    var out = '<svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="General arrangement plan, ' + esc(floorName(ctx, fi)) + '" style="max-width:680px;height:auto;display:block">';
    slabs.forEach(function (s) {
      var pts = s.design.corners.map(function (c) { return X(c[0]) + ',' + Y(c[1]); }).join(' ');
      out += '<polygon points="' + pts + '" fill="#EFF6FF" stroke="#93C5FD" stroke-width="1"/>';
    });
    rooms.forEach(function (r) {
      var poly = (r.polygon || []).map(function (p) { return X(p[0]) + ',' + Y(p[1]); }).join(' ');
      if (poly) out += '<polygon points="' + poly + '" fill="none" stroke="#E4BEB9" stroke-width="1" stroke-dasharray="4 3"/>';
      var at = r.labelAt || (r.polygon && r.polygon.length ? r.polygon[0] : null);
      if (at && r.name) out += '<text x="' + X(at[0]) + '" y="' + Y(at[1]) + '" font-size="9" text-anchor="middle" fill="#8F6F6C" font-family="sans-serif">' + esc(r.name) + '</text>';
    });
    walls.forEach(function (w) {
      out += '<line x1="' + X(w.x1) + '" y1="' + Y(w.y1) + '" x2="' + X(w.x2) + '" y2="' + Y(w.y2) + '" stroke="#0F172A" stroke-width="2"/>';
    });
    (stairs || []).forEach(function (st) {
      (st.lines || []).forEach(function (ln) {
        out += '<line x1="' + X(ln.x1) + '" y1="' + Y(ln.y1) + '" x2="' + X(ln.x2) + '" y2="' + Y(ln.y2) + '" stroke="#64748B" stroke-width="1"/>';
      });
      out += '<text x="' + X((st.x0 + st.x1) / 2) + '" y="' + Y((st.y0 + st.y1) / 2) + '" font-size="9" text-anchor="middle" fill="#64748B" font-family="sans-serif">STAIR</text>';
    });
    beams.forEach(function (b) {
      out += '<line x1="' + X(b.x1) + '" y1="' + Y(b.y1) + '" x2="' + X(b.x2) + '" y2="' + Y(b.y2) + '" stroke="#00497F" stroke-width="3"/>';
      out += '<text x="' + X((b.x1 + b.x2) / 2) + '" y="' + (parseFloat(Y((b.y1 + b.y2) / 2)) - 4) + '" font-size="9" text-anchor="middle" fill="#00497F" font-family="sans-serif">' + esc(b.id) + '</text>';
    });
    cols.forEach(function (c) {
      var s = Math.max(5, 225 / 1000 * sc);
      out += '<rect x="' + (parseFloat(X(c.x)) - s / 2).toFixed(1) + '" y="' + (parseFloat(Y(c.y)) - s / 2).toFixed(1) + '" width="' + s.toFixed(1) + '" height="' + s.toFixed(1) + '" fill="#0F172A"/>';
      out += '<text x="' + X(c.x) + '" y="' + (parseFloat(Y(c.y)) - s / 2 - 3) + '" font-size="8" text-anchor="middle" fill="#0F172A" font-family="sans-serif">' + esc(c.id) + '</text>';
    });
    out += '</svg><p class="a2s-muted" style="font-size:13px">General arrangement — ' + esc(floorName(ctx, fi)) + ' · walls, rooms, slabs, beams (blue) and columns (black, labelled). Schematic, not to scale; dimensions are in the member sections below.</p>';
    return out;
  }
  // DD6 (2 Jan 2027) — the footing-type recommendation, cited in
  // the Design Calculations document's Footings section (wired
  // through from js/footings-recommend.js, not a second copy).
  // Same numbers as the Footings page card — if they disagree, that
  // is a bug. Graceful when the module is not loaded: the section
  // simply has no recommendation block.
  function calcRecommendationHTML(ctx) {
    var REC = (typeof A2S !== 'undefined' && A2S.footingsRecommend) ? A2S.footingsRecommend : null;
    if (!REC || !ctx.run || !ctx.project) return '';
    var rec;
    try { rec = REC.recommend(ctx.run, ctx.project); } catch (e) { return ''; }
    if (!rec) return '';
    var h = '<h3>Footing-type recommendation</h3>';
    if (rec.blocked) {
      h += '<p>' + esc(rec.summary) + ' ' + esc(rec.blockedReason) + '</p>';
      return h;
    }
    var typeWord = { pad: 'pads', combined: 'combined footings', raft: 'a raft', piles: 'piles' };
    h += '<p><strong>Recommended: ' + esc(typeWord[rec.recommended] || rec.recommended) + '.</strong> ' + esc(rec.summary) + '</p>';
    h += eqLine(ctx, 'p = N / A = ' + fmt(rec.totals.serviceTotal, 1) + ' / ' + fmt(rec.coverage.footprintM2, 1), fmt(rec.raftAvgPressure, 1) + ' kN/m²', 'average pressure over the whole footprint vs allowable ' + fmt(rec.bearing.pressure, 1) + ' kN/m² (BS 8110 §3.11 — the raft screening number)');
    h += '<p>Total service load to the footings ' + fmt(rec.totals.serviceTotal, 1) + ' kN' +
      (rec.totals.unresolved > 0 ? ' · ' + fmt(rec.totals.unresolved, 1) + ' kN still unresolved (not in the footing totals)' : ' · nothing unresolved') +
      ' · allowable bearing pressure ' + fmt(rec.bearing.pressure, 1) + ' kN/m²' + (rec.bearing.source ? ' — source ' + esc(rec.bearing.source.replace(/-/g, ' ')) : '') +
      (rec.soil.label ? ' · soil ' + esc(rec.soil.label) : '') +
      ' · pads cover ' + (rec.coverage.ratio != null ? Math.round(rec.coverage.ratio * 100) + '%' : '—') + ' of the plan · heaviest column ' + fmt(rec.maxColLoadKN, 1) + ' kN.</p>';
    h += '<p><strong>Chosen type:</strong> ' + esc(rec.chosen.note) + ' ' +
      (rec.chosen.byType.pad + ' pad · ' + rec.chosen.byType.combined + ' combined · ' + rec.chosen.byType.raft + ' raft · ' + rec.chosen.byType.piles + ' pile caps') + '.</p>';
    if (rec.chosen.failures.length) {
      h += '<div class="a2s-warn"><strong>The chosen type fails on ' + rec.chosen.failures.length + ' footing' + (rec.chosen.failures.length === 1 ? '' : 's') + ' — nothing was switched back:</strong><ul>' +
        rec.chosen.failures.map(function (fl) { return '<li><strong>' + esc(fl.colId) + '</strong> (' + esc(fl.type) + ') — ' + esc(fl.why) + (fl.numbers ? ' ' + esc(fl.numbers) : '') + '</li>'; }).join('') + '</ul></div>';
    }
    h += '<p><strong>Types considered:</strong></p><ul>' + (rec.considered || []).map(function (c) {
      return '<li><strong>' + esc(c.type) + ' — ' + esc(c.verdict) + ':</strong> ' + esc(c.why) + '</li>';
    }).join('') + '</ul>';
    h += '<p class="a2s-muted"><strong>Sources:</strong> ' + (rec.sources || []).map(esc).join('; ') + '.</p>';
    if (rec.openDecisions && rec.openDecisions.length) {
      h += '<p class="a2s-muted"><strong>Open decisions:</strong> ' + rec.openDecisions.map(esc).join(' ') + '</p>';
    }
    return h;
  }

  function footingPlanSVG(ctx) {
    var footings = ((ctx.run.design && ctx.run.design.footings && ctx.run.design.footings.footings) || []);
    if (!footings.length) return '';
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    footings.forEach(function (f) { if (isNum(f.x) && isNum(f.y)) { if (f.x < minX) minX = f.x; if (f.x > maxX) maxX = f.x; if (f.y < minY) minY = f.y; if (f.y > maxY) maxY = f.y; } });
    if (!isFinite(minX)) return '';
    var W = 680, H = 400, pad = 24;
    var sc = Math.min((W - 2 * pad) / Math.max(0.1, maxX - minX), (H - 2 * pad) / Math.max(0.1, maxY - minY));
    function X(x) { return (pad + (x - minX) * sc).toFixed(1); }
    function Y(y) { return (H - pad - (y - minY) * sc).toFixed(1); }
    var out = '<svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Footing layout plan" style="max-width:680px;height:auto;display:block">';
    footings.forEach(function (f) {
      var w = Math.max(8, (f.L / 1000) * sc), h = Math.max(8, (f.B / 1000) * sc);
      out += '<rect x="' + (parseFloat(X(f.x)) - w / 2).toFixed(1) + '" y="' + (parseFloat(Y(f.y)) - h / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="#EFF6FF" stroke="#00497F" stroke-width="1.5"/>';
      out += '<text x="' + X(f.x) + '" y="' + (parseFloat(Y(f.y)) - h / 2 - 3) + '" font-size="9" text-anchor="middle" fill="#00497F" font-family="sans-serif">' + esc(f.id) + '</text>';
    });
    out += '</svg><p class="a2s-muted" style="font-size:13px">Footing layout — every pad at its column position, drawn from the design run. Schematic, not to scale.</p>';
    return out;
  }

  // ---- cover / TOC / notes (shared by both documents) ----
  function coverHTML(ctx, docTitle, docSub, summaryHTML) {
    var mat = materials(ctx);
    var project = ctx.project;
    var nFloors = (project.storeys || []).length;
    return '<div class="a2s-doc-cover">' +
      '<p class="a2s-section-label">Arch2Struct · BS 8110</p>' +
      '<h1>' + esc(docTitle) + '</h1>' +
      '<p class="a2s-doc-sub">' + esc(docSub) + '</p>' +
      '<dl class="a2s-kv">' +
      '<div><dt>Project</dt><dd>' + esc(project.name) + '</dd></div>' +
      '<div><dt>Building</dt><dd>' + nFloors + ' floor' + (nFloors === 1 ? '' : 's') + ' — ' + (project.storeys || []).map(function (f, i) { return esc(f.name || floorName(ctx, i)); }).join(', ') + '</dd></div>' +
      '<div><dt>Date</dt><dd>' + esc(todayStr(ctx)) + '</dd></div>' +
      '<div><dt>Prepared by</dt><dd>Arch2Struct (from the design run for this project)</dd></div>' +
      '<div><dt>Standard</dt><dd>BS 8110-1:1997</dd></div>' +
      '<div><dt>Materials</dt><dd>Concrete C' + esc(String(mat.fcu)) + ' · steel fy ' + esc(String(mat.fy)) + ' N/mm² · design steel stress ' + fmt(mat.factor, 2) + '·fy = ' + fmt(mat.factor * (typeof mat.fy === 'number' ? mat.fy : 460), 1) + ' N/mm² (Amendment 3, γm = 1.15)</dd></div>' +
      '<div><dt>Cover</dt><dd>' + esc(String(mat.coverMm)) + ' mm (superstructure)' + (mat.footingCoverMm != null ? ' · ' + mat.footingCoverMm + ' mm (footings)' : '') + '</dd></div>' +
      '<div><dt>Units</dt><dd>mm, m, kN, kN·m, kN/m², N/mm²</dd></div>' +
      '</dl>' + summaryHTML + '</div>';
  }
  function tocHTML(ctx, entries) {
    return '<nav class="a2s-doc-toc" aria-label="Table of contents"><h2>Contents</h2><ul>' +
      entries.map(function (e) {
        return '<li><a href="#' + esc(e.anchor) + '">' + esc(e.label) + '</a>' + (e.sub ? ' <span class="a2s-muted">' + esc(e.sub) + '</span>' : '') + '</li>';
      }).join('') + '</ul></nav>';
  }
  function notesHTML(ctx) {
    var mat = materials(ctx);
    var notes = [];
    if (ctx.bbs && ctx.bbs.notes) notes = notes.concat(ctx.bbs.notes);
    return '<section class="a2s-doc-section" id="' + sectionAnchor('det', 'notes') + '"><h2>General notes — drawing conventions</h2>' +
      '<ul>' +
      '<li>Bar notation: Y means high-yield steel (e.g. 3Y12 = 3 bars, 12 mm diameter). Links are R (e.g. R8 = 8 mm links). The letter T never appears — every bar mark in this package uses Y.</li>' +
      '<li>Design steel stress ' + fmt(mat.factor, 2) + '·fy = ' + fmt(mat.factor * (typeof mat.fy === 'number' ? mat.fy : 460), 1) + ' N/mm² (BS 8110 Amendment 3, γm = 1.15). The lever-arm cap z ≤ 0.95d is a different 0.95 — it is not the steel factor.</li>' +
      '<li>Cover ' + esc(String(mat.coverMm)) + ' mm to the links (superstructure); footings ' + (mat.footingCoverMm != null ? mat.footingCoverMm + ' mm' : 'as stated on the footing sheet') + '.</li>' +
      '<li>Lap lengths: BS 8110 Table 3.27 — laps are drawn in the lap zone on each sheet, never at a point of maximum stress.</li>' +
      '<li>Drawings are schematic, not to scale (a beam elevation uses a different horizontal and vertical scale so it fits the page). Dimensions that matter — bar lengths, curtailment extents, lap zones, spacings — are labelled in mm on the sheet.</li>' +
      '<li>Every member whose design FAILED is drawn with a FAILED banner and its reason — never drawn as if it passed. No PASS verdict appears on a failed member\'s sheet.</li>' +
      notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') +
      '</ul></section>';
  }
  function gapsSectionHTML(ctx, comp, doc) {
    var items = comp.gaps.map(function (it) {
      return '<li><strong>' + esc(kindLabel(it.kind)) + ' ' + esc(it.id) + '</strong> (' + esc(floorName(ctx, it.floorIndex)) + ') — ' + esc(it.gapReason || 'no detailing / calculation in this run') + '</li>';
    }).join('');
    return '<section class="a2s-doc-section" id="' + sectionAnchor(doc, 'gaps') + '"><h2>Known gaps — shown, not hidden</h2>' +
      '<ul>' +
      '<li>Pedestal: the engine has no pedestal design — footing sheets show pads with no pedestal.</li>' +
      '<li>Hooks: the engine has no hook data — the BBS lists bar shapes only, hook lengths are not scheduled.</li>' +
      '<li>Walls: no wall member design in the engine — walls are not detailed in this package. (Shear walls, where designated, are calculated in the Design Calculations document, Lateral section.)</li>' +
      '<li>Building section / elevation: a full building section or elevation drawing cannot be produced from the existing data — the model is 2D plans plus storey heights, with no section generator. See the 3D Frame view for the model.</li>' +
      (items ? items : '<li>No member-level gaps — every member in the model has a section in this document.</li>') +
      '</ul></section>';
  }
  function completenessHTML(comp) {
    return '<div class="a2s-doc-complete"><p><strong>Completeness check: ' + comp.full + ' of ' + comp.total + ' members have a full section in this document' +
      (comp.gaps.length ? '; ' + comp.gaps.length + ' are flagged gaps (listed in Known gaps, with the reason) — none is silently omitted.' : ' — no member is missing.') + '</strong></p>' +
      '<p class="a2s-muted">By type: ' + Object.keys(comp.byKind).map(function (k) {
        var b = comp.byKind[k];
        return kindLabel(k) + ' ' + b.full + '/' + b.total;
      }).join(' · ') + '.</p></div>';
  }
  function crossRefHTML(ctx, projectId, otherDoc, otherAnchor, label) {
    return '<p class="a2s-doc-xref">Numbers and calculations: <a href="#/app/project/' + esc(projectId) + '/documents/' + otherDoc + '" data-doc-anchor="' + esc(otherAnchor) + '" data-doc-link="1">' + esc(label) + ' →</a></p>';
  }

  // ---- per-member sections ----
  function detailSheetHTML(ctx, it) {
    var out = '';
    if (it.sheet) {
      out += '<div class="a2s-detail-svg">' + it.sheet.svg + '</div>';
      if (it.sheet.extra) out += '<h4>' + esc(it.sheet.extra.label) + '</h4><div class="a2s-detail-svg">' + it.sheet.extra.svg + '</div>';
      (it.sheet.notes || []).forEach(function (n) { out += '<p class="a2s-muted" style="font-size:13px">' + esc(n) + '</p>'; });
    }
    return out;
  }
  function memberDetSection(ctx, it) {
    var projectId = ctx.project.id;
    var h = '<section class="a2s-doc-member" id="' + esc(it.detAnchor) + '"><h3>' + esc(kindLabel(it.kind)) + ' ' + esc(it.id) + ' — ' + (it.entry && it.entry.pass != null ? verdict(it.entry.pass) : (it.bbs ? verdict(it.bbs.pass) : '')) + '</h3>';
    var sec = sectionLine(ctx, it);
    if (sec) h += '<p class="a2s-muted">' + esc(sec) + ' · ' + esc(floorName(ctx, it.floorIndex)) + '</p>';
    var bars = barsProvidedText(it);
    if (bars) h += '<p><strong>Bars provided:</strong> ' + esc(bars) + '</p>';
    if (it.status === 'gap') {
      h += gapHTML(it.gapReason);
    } else {
      h += detailSheetHTML(ctx, it);
      if (!it.sheet) h += '<p class="a2s-muted" style="font-size:13px">No drawn detail sheet for this ' + esc(it.kind) + ' yet — the bars above are the schedule; the detail is drawn on the general arrangement.</p>';
    }
    h += crossRefHTML(ctx, projectId, 'calculations', it.calcAnchor, 'Design Calculations §' + kindLabel(it.kind) + ' ' + it.id);
    return h + '</section>';
  }
  function memberCalcSection(ctx, it) {
    var projectId = ctx.project.id;
    var h = '<section class="a2s-doc-member" id="' + esc(it.calcAnchor) + '"><h3>' + esc(kindLabel(it.kind)) + ' ' + esc(it.id) + ' — ' + (it.entry && it.entry.pass != null ? verdict(it.entry.pass) : (it.bbs ? verdict(it.bbs.pass) : '')) + '</h3>';
    var sec = sectionLine(ctx, it);
    if (sec) h += '<p class="a2s-muted">' + esc(sec) + ' · ' + esc(floorName(ctx, it.floorIndex)) + '</p>';
    if (it.status === 'gap') {
      h += gapHTML(it.gapReason);
      h += crossRefHTML(ctx, projectId, 'detailing', it.detAnchor, 'Detailing Package §' + kindLabel(it.kind) + ' ' + it.id);
      return h + '</section>';
    }
    // The diagram sits next to the calculation (owner, 2 Jan
    // 09:02): DD1's sheet first, then the BMD/SFD for beams.
    h += detailSheetHTML(ctx, it);
    if (it.kind === 'beam' && ctx.diagrams && ctx.DS && ctx.AN) {
      var diag = null;
      try { diag = ctx.diagrams.beamDiagram(ctx.DS, ctx.AN, ctx.run, it.entry); } catch (e) { diag = null; }
      if (diag && diag.ok) {
        h += '<h4>Bending moment and shear force diagrams</h4><div class="a2s-doc-diagram">' + ctx.diagrams.diagramSvg(diag, it.entry) + '</div>' +
          '<p class="a2s-muted" style="font-size:13px">' + esc(diag.note || '') + ' Governing case: ' + esc(diag.caseLabel) + '. Design envelope — midspan M ' + fmt(diag.envelope.midMoment, 1) + ' kN·m · left support ' + fmt(diag.envelope.leftMoment, 1) + ' kN·m · right support ' + fmt(diag.envelope.rightMoment, 1) + ' kN·m · shear left ' + fmt(diag.envelope.shearLeft, 1) + ' kN · shear right ' + fmt(diag.envelope.shearRight, 1) + ' kN.</p>';
        if (diag.midQuirk) h += '<p class="a2s-muted" style="font-size:13px">' + esc(diag.midQuirk) + '</p>';
        if (diag.noSagging) h += '<p class="a2s-muted" style="font-size:13px">This span hogs end to end — there is no sagging moment, so the design uses 0 kN·m at midspan.</p>';
      } else if (diag) {
        h += '<h4>Bending moment and shear force diagrams</h4>' + gapHTML(diag.gapReason || 'No diagram could be recomputed for this beam.') +
          '<p class="a2s-muted" style="font-size:13px">Design values (from the run): midspan M ' + fmt(it.entry.design.midMoment, 1) + ' kN·m · left support ' + fmt(it.entry.design.leftMoment, 1) + ' kN·m · right support ' + fmt(it.entry.design.rightMoment, 1) + ' kN·m · shear ' + fmt(Math.max(it.entry.design.shearLeft, it.entry.design.shearRight), 1) + ' kN.</p>';
      }
      if (it.entry.design && it.entry.design.deepBeam) {
        h += '<p class="a2s-muted" style="font-size:13px">Deep beam — designed by the CIRIA Guide 2 method on these moments (BS 8110 beam theory does not describe a deep member). Deflection is not checked for a deep beam.</p>';
      }
    }
    h += memberEquationsHTML(ctx, it);
    if (ctx.calcHTML && it.calcEntry) {
      try {
        var calc = ctx.calcHTML(it.calcKind, it.calcEntry, { open: true });
        if (calc) h += calc;
      } catch (e) { h += '<p class="a2s-muted">The full calculation could not be rendered (' + esc(e.message) + ').</p>'; }
    }
    h += crossRefHTML(ctx, projectId, 'detailing', it.detAnchor, 'Detailing Package §' + kindLabel(it.kind) + ' ' + it.id);
    return h + '</section>';
  }

  // ---- key equations per member (rendered, with the engine's numbers) ----
  function memberEquationsHTML(ctx, it) {
    if (it.status !== 'full' || !it.design) return '';
    var mat = materials(ctx);
    var fcu = mat.fcu, fy = mat.fy;
    var h = '';
    if (it.kind === 'beam') {
      var d = it.design, mid = d.mid || {}, e = it.entry;
      var V = Math.max(d.shearLeft || 0, d.shearRight || 0);
      var v = (mid.d && d.b) ? V * 1000 / (d.b * mid.d) : null;
      h += eqBlockOpen('Key equations — ' + it.id + ' (BS 8110 3.4.4, 3.4.5, 3.4.6)');
      h += eqLine(ctx, 'd = h − cover − link − bar/2', (mid.d != null ? fmt(mid.d, 0) + ' mm' : ''), 'effective depth');
      h += eqLine(ctx, 'K = M / (fcu·b·d²)', (mid.K != null ? 'K = ' + fmt(mid.K, 3) + (mid.singly === false ? ' > K′ = 0.156 — compression reinforcement required' : ' ≤ 0.156 — singly reinforced') : ''), 'midspan moment M = ' + fmt(d.midMoment, 1) + ' kN·m');
      if (mid.singly === false) {
        h += eqLine(ctx, "As' = (M − K′·fcu·b·d²) / (0.87·fy·(d − d′))", (mid.AsCompReq != null ? fmt(mid.AsCompReq, 1) + ' mm²' : ''), 'compression steel required (BS 8110 3.4.4.4)');
      }
      h += eqLine(ctx, 'As = M / (0.87·fy·z)', (mid.AsReq != null ? fmt(mid.AsReq, 1) + ' mm²' : ''), 'tension steel, lever arm z = ' + fmt(mid.z, 0) + ' mm');
      if (isNum(v)) h += eqLine(ctx, 'v = V / (b·d)', fmt(v, 3) + ' N/mm²', 'shear stress, V = ' + fmt(V, 1) + ' kN');
      if (d.deflection) h += eqLine(ctx, 'L/d', fmt(d.deflection.actual, 2) + ' vs allowable ' + fmt(d.deflection.allowable, 2), 'deflection (span/effective-depth, BS 8110 3.4.6)');
      h += '</div>';
    } else if (it.kind === 'column') {
      var cd = it.design;
      var Ac = cd.b * cd.h;
      h += eqBlockOpen('Key equations — ' + it.id + ' (BS 8110 3.8)');
      h += eqLine(ctx, 'N ≤ 0.4·fcu·Ac + 0.8·fy·Asc', 'N = ' + fmt(cd.N, 1) + ' kN, capacity ' + fmt(cd.axialCap, 1) + ' kN', 'axial capacity, Ac = ' + Ac + ' mm²');
      h += eqLine(ctx, 'M ≤ mCap', 'M = ' + fmt(cd.Mdesign, 2) + ' kN·m, capacity ' + fmt(cd.mCap, 2) + ' kN·m', 'N–M interaction ratio ' + fmt(cd.interactionRatio, 2) + ' (BS 8110 3.8.4)');
      var ax = cd.perAxis || {};
      if (ax.x) h += eqLine(ctx, 'le/h', 'x-axis ' + fmt(ax.x.slenderness, 1) + ' (limit ' + ax.x.limit + ', ' + (ax.x.slender ? 'slender' : 'short') + ') · y-axis ' + fmt(ax.y.slenderness, 1) + ' (limit ' + ax.y.limit + ', ' + (ax.y.slender ? 'slender' : 'short') + ')', 'slenderness (BS 8110 Table 3.20)');
      h += '</div>';
    } else if (it.kind === 'slab') {
      var sd = it.design, gov = sd.governingPosition || {};
      var pos = (sd.positions && gov.key) ? sd.positions[gov.key] : {};
      h += eqBlockOpen('Key equations — ' + it.id + ' (BS 8110 3.5, Tables 3.13–3.15)');
      h += eqLine(ctx, 'M = β·n·lx²', 'short-span midspan M = ' + fmt(sd.moments.mxMid, 1) + ' kN·m/m · long-span midspan M = ' + fmt(sd.moments.myMid, 1) + ' kN·m/m', 'coefficient moments, n = ' + fmt(sd.n, 2) + ' kN/m² (1.4Gk + 1.6Qk)');
      if (pos && pos.AsReq != null) h += eqLine(ctx, 'As = M / (0.87·fy·z)', fmt(pos.AsReq, 1) + ' mm²/m required, ' + fmt(pos.AsProv, 1) + ' mm²/m provided', 'governing position: ' + (gov.label || ''));
      if (sd.deflection) h += eqLine(ctx, 'L/d', fmt(sd.deflection.actual, 2) + ' vs allowable ' + fmt(sd.deflection.allowable, 2), 'deflection (BS 8110 3.4.6)');
      if (sd.shear) h += eqLine(ctx, 'v = V / (b·d)', fmt(sd.shear.v, 3) + ' N/mm² vs vc = ' + fmt(sd.shear.vc, 3) + ' N/mm²', 'shear (BS 8110 Table 3.8)');
      h += '</div>';
    } else if (it.kind === 'footing') {
      var f = it.entry, xf = f.xFlex || {}, yf = f.yFlex || {};
      h += eqBlockOpen('Key equations — Footing ' + it.id + ' (BS 8110 3.11)');
      h += eqLine(ctx, 'q = N / A', fmt(f.bearingMax, 1) + ' kN/m² vs allowable ' + f.bearingAllowable + ' kN/m²', 'bearing pressure — source: ' + (f.bearingSource || 'not stated'));
      h += eqLine(ctx, 'As = M / (0.87·fy·z)', 'x: ' + fmt(xf.AsReq, 1) + ' mm²/m required, ' + fmt(xf.AsProvPerM, 1) + ' mm²/m provided · y: ' + fmt(yf.AsReq, 1) + ' mm²/m required, ' + fmt(yf.AsProvPerM, 1) + ' mm²/m provided', 'bending, M = ' + fmt(xf.MperM, 1) + ' kN·m/m (x) / ' + fmt(yf.MperM, 1) + ' kN·m/m (y)');
      h += '</div>';
    } else if (it.kind === 'stair') {
      var td = it.design, main = td.main || {};
      h += eqBlockOpen('Key equations — ' + it.id + ' (BS 8110 3.10)');
      h += eqLine(ctx, 'M = n·leff² / 8', 'M = ' + fmt(td.M, 1) + ' kN·m/m', 'simply supported 1 m strip, n = ' + fmt(td.n, 2) + ' kN/m², effective span ' + fmt(td.leffM, 2) + ' m');
      h += eqLine(ctx, 'As = M / (0.87·fy·z)', fmt(main.AsReq, 1) + ' mm²/m required, ' + fmt(main.AsProv, 1) + ' mm²/m provided', 'main steel, effective depth d = ' + fmt(main.d, 0) + ' mm');
      h += '</div>';
    }
    return h;
  }
  // ---- the two documents ----
  function detailingHTML(ctx) {
    var comp = completeness(ctx);
    var project = ctx.project;
    var projectId = project.id;
    var items = comp.items;
    var nFloors = (project.storeys || []).length;
    var summary = '<p class="a2s-doc-summary">Detailing package for the whole building — every floor, every member, every bar. ' +
      comp.total + ' members: ' + comp.full + ' with full detailing, ' + comp.gaps.length + ' flagged gaps (listed, with the reason).</p>' + completenessHTML(comp);
    var h = '<article class="a2s-document" id="a2s-doc-detailing">' +
      coverHTML(ctx, 'Detailing Package', 'Reinforcement detailing for the whole project — floor by floor, ground to top.', summary);
    var toc = [{ anchor: sectionAnchor('det', 'notes'), label: 'General notes — drawing conventions' }];
    for (var fi = 0; fi < nFloors; fi++) {
      toc.push({ anchor: sectionAnchor('det', 'floor-' + fi), label: floorName(ctx, fi) });
    }
    toc.push({ anchor: sectionAnchor('det', 'footings'), label: 'Footings' });
    toc.push({ anchor: sectionAnchor('det', 'roof'), label: 'Roof' });
    toc.push({ anchor: sectionAnchor('det', 'bbs'), label: 'Bar bending schedule (BBS)' });
    toc.push({ anchor: sectionAnchor('det', 'gaps'), label: 'Known gaps — shown, not hidden' });
    h += tocHTML(ctx, toc) + notesHTML(ctx);
    for (fi = 0; fi < nFloors; fi++) {
      var floorItems = items.filter(function (it) { return it.floorIndex === fi && it.kind !== 'footing'; });
      h += '<section class="a2s-doc-floor" id="' + sectionAnchor('det', 'floor-' + fi) + '"><h2>' + esc(floorName(ctx, fi)) + '</h2>';
      h += floorPlanSVG(ctx, fi);
      ['beam', 'column', 'slab', 'stair', 'transfer-beam'].forEach(function (kind) {
        var list = floorItems.filter(function (it) { return it.kind === kind; });
        if (!list.length) return;
        h += '<h3>' + esc(kindLabel(kind)) + 's — ' + list.length + '</h3>';
        list.forEach(function (it) { h += memberDetSection(ctx, it); });
      });
      h += '</section>';
    }
    var footings = items.filter(function (it) { return it.kind === 'footing'; });
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('det', 'footings') + '"><h2>Footings</h2>';
    h += footingPlanSVG(ctx);
    footings.forEach(function (it) { h += memberDetSection(ctx, it); });
    h += '</section>';
    var roofItems = items.filter(function (it) { return it.kind === 'roof-member' || it.kind === 'roof-purlin' || it.kind === 'roof-slab'; });
    var roof = (ctx.run.design && ctx.run.design.roof) || {};
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('det', 'roof') + '"><h2>Roof</h2>';
    if (roof.blocked) {
      h += gapHTML(roof.blockedReason || 'Roof design is blocked — see the Design Calculations document, Roof section.');
    } else if (!roofItems.length) {
      h += '<p>No roof members in this run.</p>';
    }
    roofItems.forEach(function (it) { h += memberDetSection(ctx, it); });
    h += '</section>';
    // Full BBS
    var bbs = ctx.bbs;
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('det', 'bbs') + '"><h2>Bar bending schedule (BBS) — full</h2>';
    if (bbs && bbs.lines) {
      h += '<p>' + bbs.lines.length + ' bar lines · ' + bbs.totalBars + ' bars · ' + fmt(bbs.totalWeightKg, 2) + ' kg · total length ' + fmt(bbs.totalLengthM, 1) + ' m.</p>';
      h += '<p class="a2s-muted">By size: ' + (bbs.totalsBySize || []).map(function (t) { return esc(t.label) + ' ' + fmt(t.weight, 2) + ' kg'; }).join(' · ') + '.</p>';
      h += '<div class="a2s-doc-table-wrap"><table class="a2s-doc-table"><thead><tr><th>Mark</th><th>Member</th><th>Bar</th><th>Shape</th><th>Length</th><th>Qty</th><th>Weight</th></tr></thead><tbody>';
      bbs.lines.forEach(function (l) {
        var member = l.memberId + (l.floorIndex != null ? ' · ' + floorName(ctx, l.floorIndex) : '');
        h += '<tr><td>' + esc(l.mark) + '</td><td>' + esc(member) + '</td><td>' + l.count + l.sizeLabel + ' ' + esc(l.roleLabel) + '</td><td>' + esc(l.shape) + ' · ' + esc(l.shapeName) + '</td><td>' + fmt(l.lengthMm, 0) + ' mm</td><td>' + l.count + '</td><td>' + fmt(l.weightKg, 2) + ' kg</td></tr>';
      });
      h += '</tbody></table></div>';
    } else {
      h += '<p>No BBS in this run.</p>';
    }
    h += '</section>';
    h += gapsSectionHTML(ctx, comp, 'det');
    return h + '</article>';
  }

  function calculationsHTML(ctx) {
    var comp = completeness(ctx);
    var project = ctx.project;
    var projectId = project.id;
    var items = comp.items;
    var run = ctx.run;
    var nFloors = (project.storeys || []).length;
    var mat = materials(ctx);
    var summary = '<p class="a2s-doc-summary">Design calculations for the whole building — the RC section, the member, and the calculation linked to it, for every member. ' +
      comp.total + ' members: ' + comp.full + ' with full calculations, ' + comp.gaps.length + ' flagged gaps (listed, with the reason).</p>' + completenessHTML(comp);
    var h = '<article class="a2s-document" id="a2s-doc-calculations">' +
      coverHTML(ctx, 'Design Calculations', 'Reinforced concrete design to BS 8110 — design basis, analysis results, and the calculation for every member.', summary);
    var toc = [
      { anchor: sectionAnchor('calc', 'basis'), label: 'Design basis' },
      { anchor: sectionAnchor('calc', 'analysis'), label: 'Analysis results — whole project' },
      { anchor: sectionAnchor('calc', 'loads'), label: 'Load cases, combinations, tributary areas, reactions' }
    ];
    for (var fi = 0; fi < nFloors; fi++) toc.push({ anchor: sectionAnchor('calc', 'floor-' + fi), label: floorName(ctx, fi) });
    toc.push({ anchor: sectionAnchor('calc', 'footings'), label: 'Footings' });
    toc.push({ anchor: sectionAnchor('calc', 'roof'), label: 'Roof' });
    toc.push({ anchor: sectionAnchor('calc', 'lateral'), label: 'Lateral — shear walls, wind' });
    toc.push({ anchor: sectionAnchor('calc', 'summary'), label: 'Summary table — every member' });
    toc.push({ anchor: sectionAnchor('calc', 'gaps'), label: 'Known gaps — shown, not hidden' });
    h += tocHTML(ctx, toc);

    // Design basis
    var ls = (run.loads && run.loads.settings) || {};
    var ds = (run.design && run.design.settings) || {};
    var wind = (run.loads && run.loads.wind) || {};
    // DD4 (2 Jan 2027) — the basis used to print "undefined":
    // ls.partitions / ls.qkDwelling / ls.qkParking / ls.qkStair /
    // ls.qkRoof do not exist on the normalized settings.
    // Finishes + partitions is ONE allowance (ls.finishes); the
    // imposed values come from the engine table (BS 6399-1
    // Table 1) via ctx.AN; the wall load carries its type,
    // weight and source. Nothing here is ever "undefined".
    function fmtQk(v) { if (!isNum(v)) return '—'; var s = (Math.round(v * 100) / 100).toFixed(2); return s.replace(/0$/, ''); }
    var IMP = (ctx.AN && ctx.AN.IMPOSED) || {};
    function impQk(key) { var d = IMP[key]; return d ? d.qk : null; }
    var wallBasisText = 'as drawn';
    (function () {
      var wt = (ctx.AN && ctx.AN.WALL_TYPES && ctx.AN.WALL_TYPES[ls.wallType]) || null;
      if (wt) wallBasisText = wt.label + ' — ' + fmtQk(wt.weight) + ' kN/m² of wall face (' + wt.source + ')';
    })();
    // DD4 scope addition (2 Jan 2027 ~10:05 WAT) — the soil type
    // the engineer picked, with its BS 8004 presumed range as
    // reference only. Read from the project's inputs record
    // (project.inputs.values['foundations-soil-type']); the
    // label/range come from A2S.inputs.SOIL_TYPES when loaded.
    var soilNote = '';
    (function () {
      try {
        var iv = ctx.project && ctx.project.inputs && ctx.project.inputs.values;
        var sk = iv && iv['foundations-soil-type'] && iv['foundations-soil-type'].value;
        if (!sk) return;
        var sLabel = String(sk), sRange = null;
        var ST = (typeof A2S !== 'undefined' && A2S.inputs && A2S.inputs.SOIL_TYPES) ? A2S.inputs.SOIL_TYPES : null;
        if (ST && ST[sk]) { sLabel = ST[sk].label; sRange = ST[sk].range; }
        soilNote = ' · soil: ' + sLabel + (sRange ? ' (BS 8004 Table 1 presumed ' + sRange + ' kN/m² — reference only, never a design value)' : ' (no presumed bearing value in BS 8004 Table 1)');
      } catch (e) { soilNote = ''; }
    })();
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('calc', 'basis') + '"><h2>Design basis</h2>' +
      '<dl class="a2s-kv">' +
      '<div><dt>Standard</dt><dd>BS 8110-1:1997 (Amendment 3) — design steel stress ' + fmt(mat.factor, 2) + '·fy = ' + fmt(mat.factor * (typeof mat.fy === 'number' ? mat.fy : 460), 1) + ' N/mm², γm = 1.15</dd></div>' +
      '<div><dt>Concrete</dt><dd>C' + esc(String(mat.fcu)) + ' (fcu ' + esc(String(mat.fcu)) + ' N/mm²)</dd></div>' +
      '<div><dt>Steel</dt><dd>fy ' + esc(String(mat.fy)) + ' N/mm² · links fyv ' + esc(String(ls.fyv || 250)) + ' N/mm²</dd></div>' +
      '<div><dt>Cover</dt><dd>' + esc(String(mat.coverMm)) + ' mm (superstructure) · ' + (mat.footingCoverMm != null ? mat.footingCoverMm + ' mm (footings)' : '') + '</dd></div>' +
      '<div><dt>Analysis method</dt><dd>' + esc(String(ds.analysisMethod || '')) + ' — BS 8110 coefficient method where its limits apply (≥3 spans, spans within 15%, Qk ≤ Gk, no significant point load), otherwise the substitute frame (slope-deflection), and a frame (matrix-stiffness) solve where requested</dd></div>' +
      '<div><dt>Support fixity</dt><dd>' + esc(String(ds.baseFixity || 'pinned')) + ' (input — not a per-member output)</dd></div>' +
      '<div><dt>Dead load</dt><dd>self-weight 24 kN/m³ · finishes + partitions ' + fmtQk(ls.finishes) + ' kN/m² · walls: ' + esc(wallBasisText) + '</dd></div>' +
      '<div><dt>Imposed load</dt><dd>by use (BS 6399-1 Table 1) — dwelling ' + fmtQk(impQk('dwelling')) + ' kN/m² · parking ' + fmtQk(impQk('parking-F')) + ' kN/m² · stairs ' + fmtQk(impQk('shared-stair')) + ' kN/m² · roof ' + fmtQk(impQk('roof-no-access')) + ' kN/m²</dd></div>' +
      '<div><dt>Wind</dt><dd>' + (wind && wind.state === 'missing' ? 'basic wind speed NOT entered — no wind speed is ever invented; the wind load cases are blocked' : 'basic wind speed ' + esc(String(wind.speedMps || '')) + ' m/s, source ' + esc(String(wind.source || ''))) + '</dd></div>' +
      '<div><dt>Bearing pressure</dt><dd>' + (ds.bearingPressure != null ? esc(String(ds.bearingPressure)) + ' kN/m² — source ' + esc(String(ds.bearingSource || 'not stated')) + ' (required input, no default)' : 'NOT entered — footings cannot be designed until it is entered with its source') + esc(soilNote) + '</dd></div>' +
      '<div><dt>Inputs</dt><dd>Every input above, with its source, lives on the Loads &amp; Materials page (Project inputs) — the one home of inputs.</dd></div>' +
      '<div><dt>Assumptions</dt><dd>Every number in this document comes from the loads and design runs for THIS project — nothing is invented. Where an input is missing, the affected calculation is blocked and flagged, not guessed.</dd></div>' +
      '</dl></section>';

    // Analysis results — whole project
    var beams = items.filter(function (it) { return it.kind === 'beam' && it.status === 'full'; });
    var totals = (run.loads && run.loads.totals) || {};
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('calc', 'analysis') + '"><h2>Analysis results — whole project</h2>' +
      '<p>Introduced dead load ' + fmt(tv(totals.introduced) && tv(totals.introduced.dead), 1) + ' kN · introduced imposed load ' + fmt(tv(totals.introduced) && tv(totals.introduced.imposed), 1) + ' kN. ' +
      'Unresolved (load not carried by any member): transfer beams ' + fmt(tv(totals.unresolvedTransfer), 1) + ' kN · stairs ' + fmt(tv(totals.unresolvedStair), 1) + ' kN · walls ' + fmt(tv(totals.unresolvedWall), 1) + ' kN. ' +
      'The loads run resolved ' + (run.loads && run.loads.resolution ? run.loads.resolution.resolvedCount : '—') + ' of ' + (run.loads && run.loads.resolution ? run.loads.resolution.unresolvedCount + run.loads.resolution.resolvedCount : '—') + ' transfer beams.</p>';
    h += '<h3>Beam moments, shears and deflection</h3><div class="a2s-doc-table-wrap"><table class="a2s-doc-table"><thead><tr><th>Beam</th><th>Floor</th><th>Span</th><th>Mid M</th><th>Left M</th><th>Right M</th><th>Shear</th><th>Deflection L/d</th><th>Result</th></tr></thead><tbody>';
    beams.forEach(function (it) {
      var d = it.design;
      var V = Math.max(d.shearLeft || 0, d.shearRight || 0);
      var def = d.deflection ? fmt(d.deflection.actual, 2) + ' / ' + fmt(d.deflection.allowable, 2) : '—';
      h += '<tr><td><a href="#' + esc(it.calcAnchor) + '">' + esc(it.id) + '</a></td><td>' + esc(floorName(ctx, it.floorIndex)) + '</td><td>' + fmt(it.entry.L, 2) + ' m</td><td>' + fmt(d.midMoment, 1) + ' kN·m</td><td>' + fmt(d.leftMoment, 1) + ' kN·m</td><td>' + fmt(d.rightMoment, 1) + ' kN·m</td><td>' + fmt(V, 1) + ' kN</td><td>' + def + '</td><td>' + verdict(it.entry.pass) + '</td></tr>';
    });
    h += '</tbody></table></div></section>';

    // Loads, combinations, tributary areas, reactions
    var combs = (run.loads && run.loads.combinations) || [];
    var perFloor = (run.loads && run.loads.perFloor) || [];
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('calc', 'loads') + '"><h2>Load cases, combinations, tributary areas, reactions</h2>';
    h += '<h3>Load combinations (BS 8110 Table 2.1)</h3><ul>' + combs.map(function (c) { return '<li><strong>' + esc(c.id) + '</strong> — ' + esc(c.label) + ' · ' + esc(c.clause) + '</li>'; }).join('') + '</ul>';
    h += '<h3>Tributary areas and column reactions</h3>';
    perFloor.forEach(function (pf, pfi) {
      var cols = pf.columns || [];
      if (!cols.length) return;
      h += '<h4>' + esc(floorName(ctx, pfi)) + '</h4><div class="a2s-doc-table-wrap"><table class="a2s-doc-table"><thead><tr><th>Column</th><th>Tributary area</th><th>Service load</th><th>Ultimate load</th><th>Floors carried</th></tr></thead><tbody>';
      cols.forEach(function (c) {
        h += '<tr><td>' + esc(c.id) + '</td><td>' + fmt(tv(c.slabArea), 2) + ' m²</td><td>' + fmt(tv(c.serviceLoad), 1) + ' kN</td><td>' + fmt(tv(c.ultimateLoad), 1) + ' kN</td><td>' + fmt(tv(c.floorsCarried), 0) + '</td></tr>';
      });
      h += '</tbody></table></div>';
    });
    h += '<p class="a2s-muted">Load path: slabs carry their area of floor load to the beams around them; beams carry their strip of slab plus the walls above to the columns; columns carry the stack to the footings. The full per-column load path (beam reactions, wall loads, self-weight) is shown on the Loads page of this project.</p></section>';

    // Member sections, floor by floor
    for (fi = 0; fi < nFloors; fi++) {
      var floorItems = items.filter(function (it) { return it.floorIndex === fi && it.kind !== 'footing'; });
      h += '<section class="a2s-doc-floor" id="' + sectionAnchor('calc', 'floor-' + fi) + '"><h2>' + esc(floorName(ctx, fi)) + '</h2>';
      ['beam', 'column', 'slab', 'stair', 'transfer-beam'].forEach(function (kind) {
        var list = floorItems.filter(function (it) { return it.kind === kind; });
        if (!list.length) return;
        h += '<h3>' + esc(kindLabel(kind)) + 's — ' + list.length + '</h3>';
        list.forEach(function (it) { h += memberCalcSection(ctx, it); });
      });
      h += '</section>';
    }
    var footings2 = items.filter(function (it) { return it.kind === 'footing'; });
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('calc', 'footings') + '"><h2>Footings</h2>';
    h += footingPlanSVG(ctx);
    h += calcRecommendationHTML(ctx);
    footings2.forEach(function (it) { h += memberCalcSection(ctx, it); });
    h += '</section>';

    // Roof
    var roofItems2 = items.filter(function (it) { return it.kind === 'roof-member' || it.kind === 'roof-purlin' || it.kind === 'roof-slab'; });
    var roof2 = (run.design && run.design.roof) || {};
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('calc', 'roof') + '"><h2>Roof</h2>';
    if (roof2.blocked) {
      h += gapHTML(roof2.blockedReason || 'Roof design is blocked.');
    } else if (!roofItems2.length) {
      h += '<p>No roof members in this run.</p>';
    }
    roofItems2.forEach(function (it) { h += memberCalcSection(ctx, it); });
    h += '</section>';

    // Lateral
    var h3 = (run.design && run.design.h3) || {};
    var shearWalls = items.filter(function (it) { return it.kind === 'shear-wall'; });
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('calc', 'lateral') + '"><h2>Lateral — shear walls, wind</h2>';
    if (!shearWalls.length) h += '<p>No shear walls are designated in this project — lateral resistance comes from the frame and the masonry infill. Designate a wall as a shear wall on the Lateral page to get a shear-wall calculation.</p>';
    shearWalls.forEach(function (it) { h += memberCalcSection(ctx, it); });
    if (h3.lateral) h += '<p class="a2s-muted">Lateral note: ' + esc(h3.lateral.note || '') + '</p>';
    h += '</section>';

    // Summary table — every member
    h += '<section class="a2s-doc-section" id="' + sectionAnchor('calc', 'summary') + '"><h2>Summary table — every member</h2><div class="a2s-doc-table-wrap"><table class="a2s-doc-table"><thead><tr><th>Member</th><th>Floor</th><th>Section</th><th>Result</th><th>As req</th><th>As prov</th><th>Bars</th></tr></thead><tbody>';
    items.forEach(function (it) {
      var d = it.design, req = '—', prov = '—', bars = barsProvidedText(it);
      if (it.kind === 'beam' && d && d.mid) { req = fmt(d.mid.AsReq, 1) + ' mm²'; prov = fmt(d.mid.AsProv, 1) + ' mm²'; }
      if (it.kind === 'transfer-beam' && d && d.spans && d.spans[0]) { req = fmt(d.spans[0].AsReq, 1) + ' mm²'; prov = fmt(d.spans[0].AsProv, 1) + ' mm²'; }
      if (it.kind === 'column' && d) {
        var minAs = 0.004 * d.b * d.h;
        var chk = (d.checks || []).filter(function (c) { return c.id === 'min-steel'; })[0];
        if (chk && typeof chk.demand === 'string') { var m2 = chk.demand.match(/([\d.]+)\s*mm/); if (m2) minAs = parseFloat(m2[1]); }
        req = 'min ' + fmt(minAs, 0) + ' mm²'; prov = fmt(d.bars && d.bars.area, 1) + ' mm²';
        if (!bars) bars = (d.bars && d.bars.count != null) ? d.bars.count + 'Y' + d.bars.dia + ' + ' + (d.linkDia ? 'R' + d.linkDia + ' links @ ' + d.linkSpacing + ' mm' : '') : '';
      }
      if (it.kind === 'slab' && d) {
        var gp = d.governingPosition || {};
        var pp = (d.positions && gp.key) ? d.positions[gp.key] : null;
        if (pp) { req = fmt(pp.AsReq, 1) + ' mm²/m'; prov = fmt(pp.AsProv, 1) + ' mm²/m'; }
        if (!bars && pp && pp.bars) bars = pp.bars.label;
      }
      if (it.kind === 'footing' && it.entry && it.entry.xFlex) { req = fmt(it.entry.xFlex.AsReq, 1) + ' mm²/m'; prov = fmt(it.entry.xFlex.AsProvPerM, 1) + ' mm²/m'; }
      if (it.kind === 'stair' && d && d.main) { req = fmt(d.main.AsReq, 1) + ' mm²/m'; prov = fmt(d.main.AsProv, 1) + ' mm²/m'; }
      h += '<tr><td><a href="#' + esc(it.calcAnchor) + '">' + esc(kindLabel(it.kind)) + ' ' + esc(it.id) + '</a></td><td>' + esc(floorName(ctx, it.floorIndex)) + '</td><td>' + esc(sectionLine(ctx, it)) + '</td><td>' + (it.status === 'gap' ? '— gap' : verdict(it.entry && it.entry.pass)) + '</td><td>' + esc(req) + '</td><td>' + esc(prov) + '</td><td>' + esc(bars || '—') + '</td></tr>';
    });
    h += '</tbody></table></div></section>';
    h += gapsSectionHTML(ctx, comp, 'calc');
    return h + '</article>';
  }

  return {
    docAnchorFor: docAnchorFor,
    enumerate: enumerate,
    completeness: completeness,
    floorPlanSVG: floorPlanSVG,
    footingPlanSVG: footingPlanSVG,
    detailingHTML: detailingHTML,
    calculationsHTML: calculationsHTML
  };
});
