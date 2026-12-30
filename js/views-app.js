/* Arch2Struct MVP — internal app views (js/views-app.js).
 *
 * Registers routes on window.A2S.routes:
 *   app                        Dashboard / My projects
 *   app/new                    New project (DXF/DWG upload per storey)
 *   app/project/:id/editor     Editor (plan, settings, rooms, summary)
 *   app/project/:id/frame      Frame view (3D)
 *   app/project/:id/report     Review & report
 *   app/project/:id/export     Export (IFC / Prota DXF / drawing DXF)
 *   app/settings               Settings (profile + saved defaults)
 *
 * Every view function takes (rootEl, ctx) with
 *   ctx = { params, store, navigate, toast, confirm }.
 * All figures come from A2S.engine output — never hand-typed.
 * Every action gives feedback (loading state / toast / error near the problem).
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;
  A2S.routes = A2S.routes || {};

  /* ---------- standards (from the spec — never invented) ---------- */
  var STANDARDS = {
    maxSpan: 6.0, minSpan: 2.5,
    colSize: [225, 225], beamSize: [225, 450],
    code: 'BS 8110',
    roomWeights: {
      'Sitting Room': 3, 'Dining': 3, 'Bedroom': 2, 'Kitchen': 1,
      'Toilet': 1, 'Corridor': 1, 'Hall': 2, 'Unlabelled': 2
    }
  };
  var ROOM_TYPES = ['Sitting Room', 'Dining', 'Bedroom', 'Kitchen', 'Toilet', 'Corridor', 'Hall', 'Unlabelled'];
  var WEIGHT_LABEL = { 3: 'High', 2: 'Medium', 1: 'Low' };
  var FLOOR_NAMES = ['Ground floor', 'First floor', 'Second floor'];
  var PROFILE_KEY = 'arch2struct.v1.profile';

  /* ---------- small utilities ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtNum(n, d) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    var p = Math.pow(10, d == null ? 1 : d);
    return String(Math.round(v * p) / p);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid() {
    return 'p-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1296).toString(36);
  }
  function nowISO() { return new Date().toISOString(); }
  function slug(s) {
    return String(s || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
  }
  function floorName(i) { return FLOOR_NAMES[i] || ('Floor ' + (i + 1)); }

  function toast(ctx, msg) {
    try {
      if (ctx && ctx.toast) return ctx.toast(msg);
      if (A2S.toast) return A2S.toast(msg);
    } catch (e) { /* fall through to the fallback */ }
    var t = document.createElement('div');
    t.className = 'a2s-toast-fallback';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 4000);
  }

  function go(ctx, route) {
    if (ctx && ctx.navigate) return ctx.navigate(route);
    if (A2S.navigate) return A2S.navigate(route);
    location.hash = route.charAt(0) === '#' ? route : '#' + route;
  }

  function confirmDlg(ctx, message, okLabel) {
    var p = null;
    try {
      if (ctx && ctx.confirm) p = ctx.confirm(message);
      else if (A2S.confirm) p = A2S.confirm(message);
    } catch (e) { p = null; }
    if (p && typeof p.then === 'function') return p;
    if (typeof p === 'boolean') return Promise.resolve(p);
    return fallbackConfirm(message, okLabel || 'Confirm');
  }

  function fallbackConfirm(message, okLabel) {
    return new Promise(function (resolve) {
      var host = document.getElementById('modal-root') || document.body;
      var overlay = document.createElement('div');
      overlay.className = 'a2s-confirm-overlay';
      overlay.innerHTML = '<div class="a2s-confirm" role="alertdialog" aria-modal="true">' +
        '<p></p><div class="a2s-confirm-actions">' +
        '<button type="button" class="a2s-btn" data-act="cancel">Cancel</button>' +
        '<button type="button" class="a2s-btn a2s-btn-danger" data-act="ok"></button>' +
        '</div></div>';
      overlay.querySelector('p').textContent = message;
      overlay.querySelector('[data-act="ok"]').textContent = okLabel;
      function done(v) { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); resolve(v); }
      overlay.querySelector('[data-act="cancel"]').addEventListener('click', function () { done(false); });
      overlay.querySelector('[data-act="ok"]').addEventListener('click', function () { done(true); });
      overlay.addEventListener('click', function (e) { if (e.target === overlay) done(false); });
      host.appendChild(overlay);
      overlay.querySelector('[data-act="ok"]').focus();
    });
  }

  function downloadFile(name, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 600);
  }

  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('a2s-views-style')) return;
    var s = document.createElement('style');
    s.id = 'a2s-views-style';
    s.textContent =
      '.a2s-wrap{max-width:1200px;margin:0 auto;padding:16px}' +
      '.a2s-wrap h1{color:#0F172A;margin:8px 0 16px}' +
      '.a2s-wrap h2{color:#0F172A;margin:20px 0 10px}' +
      '.a2s-card{background:#fff;border:1px solid #E5E7EB;border-radius:12px;padding:16px;margin-bottom:16px}' +
      '.a2s-grid{display:grid;grid-template-columns:1fr;gap:16px}' +
      '@media(min-width:900px){.a2s-editor-grid{grid-template-columns:1fr 340px;align-items:start}}' +
      '.a2s-project-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}' +
      '.a2s-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:8px 16px;border:1px solid #D1D5DB;border-radius:8px;background:#fff;color:#0F172A;font:inherit;cursor:pointer;text-decoration:none}' +
      '.a2s-btn:disabled{opacity:.55;cursor:default}' +
      '.a2s-btn-primary{background:#2563EB;border-color:#2563EB;color:#fff}' +
      '.a2s-btn-danger{background:#DC2626;border-color:#DC2626;color:#fff}' +
      '.a2s-btn-dark{background:#0F172A;border-color:#0F172A;color:#fff}' +
      '.a2s-tabs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}' +
      '.a2s-tab{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;border:1px solid #D1D5DB;border-radius:8px;background:#fff;color:#0F172A;text-decoration:none}' +
      '.a2s-tab[aria-current="page"]{background:#0F172A;color:#fff;border-color:#0F172A}' +
      '.a2s-badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700}' +
      '.a2s-badge-Draft{background:#FEF3C7;color:#92400E}' +
      '.a2s-badge-Reviewed{background:#DBEAFE;color:#1E40AF}' +
      '.a2s-badge-Exported{background:#DCFCE7;color:#166534}' +
      '.a2s-warn{background:#FFFBEB;border:1px solid #F59E0B;border-radius:8px;padding:10px 12px;color:#92400E;margin:8px 0}' +
      '.a2s-info{background:#EFF6FF;border:1px solid #93C5FD;border-radius:8px;padding:10px 12px;color:#1E40AF;margin:8px 0}' +
      '.a2s-error{background:#FEF2F2;border:1px solid #FCA5A5;border-radius:8px;padding:10px 12px;color:#991B1B;margin:8px 0}' +
      '.a2s-field{margin-bottom:12px}' +
      '.a2s-field>label{display:block;font-weight:600;margin-bottom:4px;color:#0F172A}' +
      '.a2s-field input,.a2s-field select{width:100%;min-height:44px;padding:8px 10px;border:1px solid #D1D5DB;border-radius:8px;font:inherit;box-sizing:border-box}' +
      '.a2s-field .a2s-std{font-size:13px;color:#6B7280;margin-top:4px}' +
      '.a2s-field .a2s-field-warn{font-size:13px;color:#92400E;margin-top:4px}' +
      '.a2s-size-row{display:flex;gap:8px;align-items:center}' +
      '.a2s-size-row input{flex:1}' +
      '.a2s-table{width:100%;border-collapse:collapse}' +
      '.a2s-table th,.a2s-table td{border-bottom:1px solid #E5E7EB;padding:8px;text-align:left;vertical-align:top}' +
      '.a2s-table th{color:#374151}' +
      '.a2s-dropzone{border:2px dashed #D1D5DB;border-radius:12px;padding:20px;text-align:center;cursor:pointer;margin-bottom:8px}' +
      '.a2s-dropzone.drag{border-color:#2563EB;background:#EFF6FF}' +
      '.a2s-chip{display:inline-block;background:#F3F4F6;border:1px solid #E5E7EB;border-radius:999px;padding:6px 12px;margin:0 6px 6px 0;font-size:13px}' +
      '.a2s-chip-info{background:#EFF6FF;border-color:#93C5FD;color:#1E40AF}' +
      '.a2s-chip-warn{background:#FFFBEB;border-color:#F59E0B;color:#92400E}' +
      '.a2s-chip-ok{background:#F0FDF4;border-color:#86EFAC;color:#166534}' +
      '.a2s-muted{color:#6B7280}' +
      '.a2s-thumb{width:100%;border:1px solid #E5E7EB;border-radius:8px;background:#F3F4F6}' +
      '.a2s-toast-fallback{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0F172A;color:#fff;padding:12px 18px;border-radius:8px;z-index:9999;box-shadow:0 4px 16px rgba(0,0,0,.25);max-width:90vw}' +
      '.a2s-confirm-overlay{position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;z-index:9998;padding:16px}' +
      '.a2s-confirm{background:#fff;border-radius:12px;padding:20px;max-width:440px;width:100%}' +
      '.a2s-confirm-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}' +
      '.a2s-room-row{display:flex;gap:8px;align-items:center;margin-bottom:8px}' +
      '.a2s-layer-list{display:flex;flex-direction:column;gap:4px}' +
      '.a2s-layer-row{display:flex;gap:8px;align-items:flex-start;min-height:44px;padding:6px 0;cursor:pointer}' +
      '.a2s-layer-row input{width:20px;height:20px;flex:none;margin-top:2px}';
      '.a2s-room-row .a2s-room-name{flex:1}' +
      '.a2s-room-row select{min-height:44px;border:1px solid #D1D5DB;border-radius:8px;padding:6px;font:inherit}';
    document.head.appendChild(s);
  }

  /* ---------- preferences ---------- */
  function storeAPI() { return A2S.store || {}; }

  function defaultPrefs() {
    try {
      var s = storeAPI();
      if (s.defaultPrefs) return s.defaultPrefs();
    } catch (e) { /* fall through */ }
    return clone(STANDARDS);
  }

  function getSavedPrefs() {
    try {
      var s = storeAPI();
      if (s.getPrefs) {
        var p = s.getPrefs();
        if (p && typeof p === 'object') return normPrefs(p);
      }
    } catch (e) { /* fall through */ }
    return defaultPrefs();
  }

  // Merge a possibly-partial prefs object over the full defaults.
  function normPrefs(p) {
    var d = defaultPrefs();
    var out = clone(d);
    if (!p || typeof p !== 'object') return out;
    if (p.maxSpan != null) out.maxSpan = p.maxSpan;
    if (p.minSpan != null) out.minSpan = p.minSpan;
    if (Array.isArray(p.colSize) && p.colSize.length >= 2) out.colSize = [p.colSize[0], p.colSize[1]];
    if (Array.isArray(p.beamSize) && p.beamSize.length >= 2) out.beamSize = [p.beamSize[0], p.beamSize[1]];
    if (p.code) out.code = p.code;
    if (p.roomWeights && typeof p.roomWeights === 'object') {
      out.roomWeights = clone(d.roomWeights || {});
      Object.keys(p.roomWeights).forEach(function (k) { out.roomWeights[k] = p.roomWeights[k]; });
    }
    return out;
  }

  function getProfile() {
    try {
      var raw = localStorage.getItem(PROFILE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* corrupt — defaults */ }
    return { name: '', email: '' };
  }
  function saveProfile(p) {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { /* storage unavailable */ }
  }

  // Warnings that NAME the standard, for any prefs object.
  function prefWarnings(prefs) {
    var w = [];
    if (!prefs) return w;
    if (prefs.maxSpan != null && prefs.maxSpan > STANDARDS.maxSpan) {
      w.push('Max span ' + fmtNum(prefs.maxSpan) + ' m is beyond the BS 8110 standard of 6.0 m.');
    }
    if (prefs.minSpan != null && prefs.minSpan < STANDARDS.minSpan) {
      w.push('Min span ' + fmtNum(prefs.minSpan) + ' m is below the standard of 2.5 m.');
    }
    if (prefs.colSize && (prefs.colSize[0] < 225 || prefs.colSize[1] < 225)) {
      w.push('Column size ' + prefs.colSize[0] + '×' + prefs.colSize[1] + ' mm is smaller than the standard 225×225 mm.');
    }
    if (prefs.beamSize && (prefs.beamSize[0] < 225 || prefs.beamSize[1] < 450)) {
      w.push('Beam size ' + prefs.beamSize[0] + '×' + prefs.beamSize[1] + ' mm is smaller than the standard 225×450 mm.');
    }
    if (prefs.code && prefs.code !== STANDARDS.code) {
      w.push('Design code ' + prefs.code + ' differs from the standard BS 8110 (Nigeria).');
    }
    var rw = prefs.roomWeights || {};
    ROOM_TYPES.forEach(function (rt) {
      var std = STANDARDS.roomWeights[rt];
      var got = rw[rt];
      if (got != null && got < std) {
        w.push(rt + ' weight ' + WEIGHT_LABEL[got] + ' (' + got + ') is below the standard ' + WEIGHT_LABEL[std] + ' (' + std + ').');
      }
    });
    return w;
  }

  function warningsBanner(prefs) {
    var w = prefWarnings(prefs);
    if (!w.length) return '';
    return '<div class="a2s-warn" role="alert"><strong>Beyond the standard — still allowed.</strong><ul style="margin:6px 0 0;padding-left:18px">' +
      w.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul></div>';
  }

  /* ---------- engine wrappers (tolerant of the engine's exact signature) ---------- */
  function distToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function nearestWall(floor, x, y) {
    var best = null;
    (floor.walls || []).forEach(function (w) {
      var d = distToSegment(x, y, w.x1, w.y1, w.x2, w.y2);
      if (!best || d < best.d) best = { d: d };
    });
    return best;
  }

  function genLayout(project, prefs, idx) {
    var g = A2S.engine && A2S.engine.generateLayout;
    if (!g) throw new Error('The placement engine is not loaded. Reload the page and try again.');
    // The engine signature is generateLayout(floor, prefs).
    var out = g(project.storeys[idx], prefs);
    if (Array.isArray(out)) return out[idx] || out[0];
    if (out && Array.isArray(out.layouts)) return out.layouts[idx];
    return out;
  }

  function rebuildBeams(floor, columns, prefs) {
    var beams = [];
    var walls = floor.walls || [];
    function onLine(col, w) {
      if (Math.abs(w.x1 - w.x2) < 0.001) {
        if (Math.abs(col.x - w.x1) > 0.06) return false;
        return col.y >= Math.min(w.y1, w.y2) - 0.06 && col.y <= Math.max(w.y1, w.y2) + 0.06;
      }
      if (Math.abs(col.y - w.y1) > 0.06) return false;
      return col.x >= Math.min(w.x1, w.x2) - 0.06 && col.x <= Math.max(w.x1, w.x2) + 0.06;
    }
    function covered(a, b) {
      var vert = Math.abs(a.x - b.x) < 0.001;
      var intervals = [];
      walls.forEach(function (w) {
        if (vert && Math.abs(w.x1 - w.x2) < 0.001 && Math.abs(w.x1 - a.x) <= 0.06) {
          intervals.push([Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)]);
        } else if (!vert && Math.abs(w.y1 - w.y2) < 0.001 && Math.abs(w.y1 - a.y) <= 0.06) {
          intervals.push([Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)]);
        }
      });
      intervals.sort(function (p, q) { return p[0] - q[0]; });
      var lo = vert ? Math.min(a.y, b.y) : Math.min(a.x, b.x);
      var hi = vert ? Math.max(a.y, b.y) : Math.max(a.x, b.x);
      var cur = lo;
      for (var i = 0; i < intervals.length; i++) {
        if (intervals[i][0] > cur + 0.06) return false;
        cur = Math.max(cur, intervals[i][1]);
        if (cur >= hi - 0.06) return true;
      }
      return cur >= hi - 0.06;
    }
    var seen = {};
    walls.forEach(function (w) {
      var colsOn = columns.filter(function (c) { return onLine(c, w); });
      colsOn.sort(function (a, b) {
        return (Math.abs(w.x1 - w.x2) < 0.001) ? (a.y - b.y) : (a.x - b.x);
      });
      for (var i = 0; i + 1 < colsOn.length; i++) {
        var a = colsOn[i], b = colsOn[i + 1];
        var key = [a.id, b.id].sort().join('|');
        if (seen[key]) continue;
        if (!covered(a, b)) continue;
        seen[key] = true;
        beams.push({
          id: '', x1: a.x, y1: a.y, x2: b.x, y2: b.y, floor: 0,
          size: (prefs && prefs.beamSize) || [225, 450],
          span: Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 10) / 10
        });
      }
    });
    beams.sort(function (a, b) { return (a.y1 - b.y1) || (a.x1 - b.x1) || (a.y2 - b.y2) || (a.x2 - b.x2); });
    beams.forEach(function (bm, i) { bm.id = 'B' + (i + 1); });
    return beams;
  }

  function computeStats(columns, beams) {
    var spans = beams.map(function (b) { return b.span; });
    return {
      columns: columns.length, beams: beams.length,
      longestSpan: spans.length ? Math.max.apply(null, spans) : 0,
      shortestSpan: spans.length ? Math.min.apply(null, spans) : 0
    };
  }

  function ensureSpanWarnings(lay, prefs) {
    var maxSpan = (prefs && prefs.maxSpan) || STANDARDS.maxSpan;
    lay.warnings = lay.warnings || [];
    (lay.beams || []).forEach(function (bm) {
      if (bm.span > maxSpan && !lay.warnings.some(function (w) { return w.code === 'OVER_SPAN' && w.message.indexOf(bm.id) !== -1; })) {
        lay.warnings.push({
          level: 'warn', code: 'OVER_SPAN',
          message: 'Beam ' + bm.id + ' spans ' + fmtNum(bm.span) + ' m — over the ' + fmtNum(maxSpan) + ' m maximum. Consider an intermediate column. No column was added automatically.'
        });
      }
    });
  }

  function applyOverrides(project, floorIdx, lay) {
    var ov = project.overrides || {};
    var removed = ov.removedColumnIds || [];
    var changed = false;
    var cols = (lay.columns || []).filter(function (c) { return removed.indexOf(c.id) === -1; });
    if (cols.length !== (lay.columns || []).length) changed = true;
    var moved = ov.movedColumns || {};
    cols.forEach(function (c) {
      if (moved[c.id]) { c.x = moved[c.id].x; c.y = moved[c.id].y; c.moved = true; changed = true; }
    });
    var added = (ov.addedColumns && ov.addedColumns[floorIdx]) || [];
    added.forEach(function (c) {
      if (!cols.some(function (x) { return x.id === c.id; })) { cols.push(clone(c)); changed = true; }
    });
    lay.columns = cols;
    if (changed) {
      var floor = project.storeys[floorIdx];
      lay.beams = rebuildBeams(floor, cols, project.prefs || {});
      lay.stats = computeStats(cols, lay.beams);
      lay.warnings = lay.warnings || [];
      cols.forEach(function (c) {
        if (c.moved) {
          var nw = nearestWall(floor, c.x, c.y);
          if ((!nw || nw.d > 0.05) && !lay.warnings.some(function (w) { return w.code === 'OFF_WALL' && w.message.indexOf(c.id) !== -1; })) {
            lay.warnings.push({ level: 'warn', code: 'OFF_WALL', message: 'Column ' + c.id + ' is off the wall line — move it back onto a wall or an intersection.' });
          }
        }
      });
    }
    return lay;
  }

  function beamUnderPoint(layout, x, y) {
    return (layout.beams || []).some(function (bm) {
      return distToSegment(x, y, bm.x1, bm.y1, bm.x2, bm.y2) <= 0.12;
    });
  }

  function applyContinuity(layouts) {
    // Local continuity pass (used after overrides are applied, when the
    // engine's checkContinuity has already run). Recomputes statuses and
    // ghosts from geometry; it never renumbers columns.
    layouts.forEach(function (lay, fi) {
      lay.ghosts = lay.ghosts || [];
      (lay.columns || []).forEach(function (col) {
        if (fi === 0) {
          // Ground floor: discontinued only when a floor above exists and
          // no column continues above it.
          var above = layouts.length > 1 && (layouts[1].columns || []).some(function (c) { return Math.hypot(c.x - col.x, c.y - col.y) <= 0.15; });
          col.status = (layouts.length > 1 && !above) ? 'discontinued' : 'continuing';
          col.onBeamBelow = false;
          return;
        }
        var below = layouts[fi - 1];
        var match = (below.columns || []).some(function (c) { return Math.hypot(c.x - col.x, c.y - col.y) <= 0.15; });
        if (match) { col.status = 'continuing'; col.onBeamBelow = false; }
        else { col.status = 'new'; col.onBeamBelow = beamUnderPoint(below, col.x, col.y); }
      });
      if (fi > 0) {
        var belowCols = (layouts[fi - 1].columns || []);
        belowCols.forEach(function (bc) {
          var above = (lay.columns || []).some(function (c) { return Math.hypot(c.x - bc.x, c.y - bc.y) <= 0.15; });
          if (!above && !lay.ghosts.some(function (g) { return g.id === bc.id; })) {
            lay.ghosts.push({ id: bc.id, x: bc.x, y: bc.y, floor: fi, status: 'discontinued', size: bc.size, onBeamBelow: false });
          }
        });
      }
    });
    return layouts;
  }

  // Full layout computation for a project: engine + continuity (the engine
  // is the single source of truth for ids and statuses) + overrides.
  function computeLayouts(project) {
    var prefs = normPrefs(project.prefs);
    var layouts = [];
    for (var i = 0; i < project.storeys.length; i++) {
      var lay = genLayout(project, prefs, i) || {};
      lay.columns = lay.columns || [];
      lay.beams = lay.beams || [];
      lay.warnings = lay.warnings || [];
      lay.stats = lay.stats || computeStats(lay.columns, lay.beams);
      layouts.push(lay);
    }
    // Engine continuity first: globally consistent ids, statuses, ghosts,
    // and the "starts here — supported by beam below" messages.
    try {
      if (A2S.engine && A2S.engine.checkContinuity) {
        layouts = A2S.engine.checkContinuity(layouts) || layouts;
      }
    } catch (e) { /* fall through to the local pass */ }
    // Engineer overrides are keyed by the globally consistent ids, so they
    // apply after continuity. Then re-run the local continuity pass so
    // statuses/ghosts stay true after a move/add/delete.
    for (var j = 0; j < layouts.length; j++) {
      layouts[j] = applyOverrides(project, j, layouts[j]);
      ensureSpanWarnings(layouts[j], prefs);
    }
    applyContinuity(layouts);
    return layouts;
  }

  function statusWords(col) {
    if (col.status === 'new') return 'New — starts here';
    if (col.status === 'discontinued') return 'Discontinued — stops at this floor (no column above)';
    return 'Continuing';
  }

  function verifiedIds(project) {
    return (project.overrides && project.overrides.verifiedNewColumns) || [];
  }

  function verifyColumn(project, colId, ctx) {
    project.overrides = project.overrides || {};
    project.overrides.verifiedNewColumns = project.overrides.verifiedNewColumns || [];
    if (project.overrides.verifiedNewColumns.indexOf(colId) === -1) {
      project.overrides.verifiedNewColumns.push(colId);
    }
    project.updatedAt = nowISO();
    try { storeAPI().saveProject(project); } catch (e) { /* store unavailable */ }
    toast(ctx, 'Column ' + colId + ' verified — supported by the beam below.');
  }

  function saveProject(project) {
    project.updatedAt = nowISO();
    storeAPI().saveProject(project);
  }

  /* ---------- shared chrome ---------- */
  function projectTabs(project, active) {
    var id = project.id;
    var tabs = [
      ['editor', 'Editor', '#/app/project/' + id + '/editor'],
      ['frame', 'Frame view', '#/app/project/' + id + '/frame'],
      ['report', 'Review & report', '#/app/project/' + id + '/report'],
      ['export', 'Export', '#/app/project/' + id + '/export']
    ];
    return '<nav class="a2s-tabs" aria-label="Project sections">' +
      '<a class="a2s-tab" href="#/app">← My projects</a>' +
      tabs.map(function (t) {
        return '<a class="a2s-tab" href="' + t[2] + '"' + (t[0] === active ? ' aria-current="page"' : '') + '>' + t[1] + '</a>';
      }).join('') + '</nav>';
  }

  function loadProjectOrError(rootEl, ctx, routeSuffix) {
    var project = null;
    try { project = storeAPI().getProject(ctx.params.id); } catch (e) { project = null; }
    if (!project) {
      rootEl.innerHTML = '<div class="a2s-wrap"><div class="a2s-error">Project not found. It may have been deleted.</div>' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p></div>';
      return null;
    }
    // Built-in examples are read-only templates: opening one creates a user
    // copy, and the route continues on the copy.
    if (project.builtin) {
      try {
        var newId = storeAPI().openExample(project.id);
        if (newId) {
          go(ctx, '#/app/project/' + newId + '/' + (routeSuffix || 'editor'));
          return null;
        }
      } catch (e) { /* fall through: show the template read-only below */ }
      toast(ctx, 'This is a built-in example — open a copy from My projects to edit it.');
    }
    return project;
  }

  function getSamples() {
    var d = A2S.data || {};
    return d.EXAMPLES || d.samples || d.projects || d.examples || [];
  }

  function findSample(id) {
    var found = null;
    getSamples().forEach(function (s) { if (s.id === id) found = s; });
    return found;
  }

  function createUserCopy(sample, nameOverride) {
    var copy = clone(sample);
    copy.id = uid();
    if (nameOverride) copy.name = nameOverride;
    copy.createdAt = nowISO();
    copy.updatedAt = nowISO();
    copy.status = 'Draft';
    copy.prefs = getSavedPrefs();
    copy.overrides = {};
    return copy;
  }

  /* ---------- Dashboard ---------- */
  A2S.routes['app'] = function (rootEl, ctx) {
    injectStyle();
    var projects = [];
    var loadError = '';
    try { projects = storeAPI().listProjects() || []; } catch (e) { loadError = 'Could not load your projects: ' + e.message; }

    var html = '<div class="a2s-wrap">' +
      '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">' +
      '<h1 style="margin:0">My projects</h1>' +
      '<a class="a2s-btn a2s-btn-primary" href="#/app/new">+ New project</a></div>';
    if (loadError) html += '<div class="a2s-error">' + esc(loadError) + '</div>';
    if (!projects.length) {
      html += '<div class="a2s-info">No projects yet. Start a new project from a DXF plan, or open a sample below.</div>';
    }
    html += '<div class="a2s-project-grid" style="margin-top:16px">';
    projects.forEach(function (p) {
      var date = p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '';
      var isBuiltin = !!p.builtin;
      html += '<article class="a2s-card" data-project="' + esc(p.id) + '">' +
        '<svg class="a2s-thumb" data-thumb="' + esc(p.id) + '" height="160" aria-label="Plan thumbnail for ' + esc(p.name) + '"></svg>' +
        '<h2 style="margin:12px 0 4px;font-size:18px">' + esc(p.name) + '</h2>' +
        '<p class="a2s-muted" style="margin:0 0 8px">' + esc(date) + ' · ' + esc((p.storeys || []).length) + ' storey' + ((p.storeys || []).length === 1 ? '' : 's') + (isBuiltin ? ' · Example' : '') + '</p>' +
        '<p style="margin:0 0 12px"><span class="a2s-badge a2s-badge-' + esc(p.status || 'Draft') + '">' + esc(p.status || 'Draft') + '</span></p>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px">';
      if (isBuiltin) {
        html += '<button type="button" class="a2s-btn a2s-btn-primary" data-act="open-sample" data-id="' + esc(p.id) + '">Open a copy</button>' +
          '<button type="button" class="a2s-btn" data-act="open-sample-frame" data-id="' + esc(p.id) + '">Frame view</button>';
      } else {
        html += '<a class="a2s-btn a2s-btn-primary" href="#/app/project/' + esc(p.id) + '/editor">Open editor</a>' +
          '<a class="a2s-btn" href="#/app/project/' + esc(p.id) + '/frame">Frame view</a>' +
          '<button type="button" class="a2s-btn" data-act="delete" data-id="' + esc(p.id) + '">Delete</button>';
      }
      html += '</div></article>';
    });
    html += '</div></div>';
    rootEl.innerHTML = html;

    // Thumbnails via the real plan renderer (engine figures, never hand-typed).
    projects.forEach(function (p) {
      var svg = rootEl.querySelector('[data-thumb="' + p.id + '"]');
      if (!svg || !p.storeys || !p.storeys.length) return;
      try {
        var layouts = computeLayouts(p);
        A2S.planview.renderPlan(svg, p.storeys[0], layouts[0], { interactive: false, controls: false, height: 160 });
      } catch (e) { /* thumbnail stays a plain placeholder */ }
    });

    rootEl.querySelectorAll('[data-act="delete"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-id');
        var p = null;
        projects.forEach(function (x) { if (x.id === id) p = x; });
        confirmDlg(ctx, 'Delete project "' + (p ? p.name : id) + '"? This cannot be undone.', 'Delete').then(function (ok) {
          if (!ok) return;
          try { storeAPI().deleteProject(id); } catch (e) { toast(ctx, 'Could not delete the project: ' + e.message); return; }
          toast(ctx, 'Project deleted.');
          A2S.routes['app'](rootEl, ctx);
        });
      });
    });
    rootEl.querySelectorAll('[data-act="open-sample"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-id');
        var newId = null;
        try { newId = storeAPI().openExample(id); } catch (e) { newId = null; }
        if (!newId) {
          // Fallback: clone the sample directly.
          var s = findSample(id);
          if (!s) { toast(ctx, 'Sample not found.'); return; }
          var copy = createUserCopy(s);
          try { storeAPI().saveProject(copy); newId = copy.id; } catch (e) { toast(ctx, 'Could not open the sample: ' + e.message); return; }
        }
        toast(ctx, 'Opened a copy — you can edit it freely.');
        go(ctx, '#/app/project/' + newId + '/editor');
      });
    });
    rootEl.querySelectorAll('[data-act="open-sample-frame"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-id');
        var newId = null;
        try { newId = storeAPI().openExample(id); } catch (e) { newId = null; }
        if (!newId) { toast(ctx, 'Could not open the sample.'); return; }
        go(ctx, '#/app/project/' + newId + '/frame');
      });
    });
  };

  /* ---------- DXF -> floor ---------- */
  function roomTypeFromText(text) {
    if (A2S.engine && A2S.engine.roomTypeFromLabel) return A2S.engine.roomTypeFromLabel(text);
    var t = String(text || '').toLowerCase();
    if (/sitting|lounge|parlour|parlor|living/.test(t)) return 'Sitting Room';
    if (/dining/.test(t)) return 'Dining';
    if (/bedroom|\bbed\b/.test(t)) return 'Bedroom';
    if (/kitchen/.test(t)) return 'Kitchen';
    if (/toilet|bathroom|\bbath\b|\bwc\b/.test(t)) return 'Toilet';
    if (/corridor|passage/.test(t)) return 'Corridor';
    if (/hall/.test(t)) return 'Hall';
    return 'Unlabelled';
  }

  // Rooms from closed wall loops containing a label point (engine), with a
  // rectangle-expansion fallback when the engine is unavailable.
  function deriveRooms(walls, texts) {
    if (A2S.engine && A2S.engine.buildRooms) {
      try { return A2S.engine.buildRooms(walls, texts || []); } catch (e) { /* fall through */ }
    }
    var rooms = [];
    if (!walls.length) return rooms;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    walls.forEach(function (w) {
      minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
    });
    (texts || []).forEach(function (t) {
      var type = roomTypeFromText(t.text);
      var x = t.x, y = t.y;
      var left = minX, right = maxX, top = minY, bottom = maxY;
      walls.forEach(function (w) {
        if (Math.abs(w.x1 - w.x2) < 0.001) {
          var y1 = Math.min(w.y1, w.y2), y2 = Math.max(w.y1, w.y2);
          if (y >= y1 - 0.01 && y <= y2 + 0.01) {
            if (w.x1 < x && w.x1 > left) left = w.x1;
            if (w.x1 > x && w.x1 < right) right = w.x1;
          }
        } else if (Math.abs(w.y1 - w.y2) < 0.001) {
          var x1 = Math.min(w.x1, w.x2), x2 = Math.max(w.x1, w.x2);
          if (x >= x1 - 0.01 && x <= x2 + 0.01) {
            if (w.y1 < y && w.y1 > top) top = w.y1;
            if (w.y1 > y && w.y1 < bottom) bottom = w.y1;
          }
        }
      });
      if (right - left < 0.3 || bottom - top < 0.3) return;
      if (rooms.some(function (r) { return Math.abs(r.polygon[0][0] - left) < 0.01 && Math.abs(r.polygon[0][1] - top) < 0.01; })) return;
      rooms.push({
        name: (String(t.text || '').trim()) || type, type: type,
        polygon: [[left, top], [right, top], [right, bottom], [left, bottom]],
        labelAt: [x, y]
      });
    });
    return rooms;
  }

  function defaultWallLayer(parsed) {
    var byLayer = {};
    (parsed.walls || []).forEach(function (w) {
      var len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      byLayer[w.layer || ''] = (byLayer[w.layer || ''] || 0) + len;
    });
    var best = '', bestLen = -1;
    Object.keys(byLayer).forEach(function (l) {
      if (byLayer[l] > bestLen) { bestLen = byLayer[l]; best = l; }
    });
    return best;
  }

  // NOTE (removal-first flow): cleanup does NOT run here. It runs at
  // upload time (runCleanupForFloor, in the New Project route) after
  // parse + wall-layer selection, and buildProject uses the already-
  // cleaned walls. This function is only the fallback when no cleanup
  // result exists for the floor (e.g. the cleanup module did not
  // load); the Generate gate normally blocks that path.
  function buildFloorFromParsed(parsed, layer, idx) {
    var walls = (parsed.walls || [])
      .filter(function (w) { return (w.layer || '') === layer; })
      .map(function (w) { return { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }; });
    if (!walls.length) throw new Error('No walls found on layer "' + layer + '" for ' + floorName(idx) + '. Pick the layer with the wall lines.');
    return buildFloorFromWalls(walls, parsed.texts || [], idx);
  }

  // A floor from already-filtered, already-normalised walls (the DWG
  // path: layers picked, one view picked, origin at 0,0).
  // `extra` (optional) carries the upload-time cleanup result:
  // { stairs, cleanup } — the floor keeps the cleaned walls, the
  // stair flights and the cleanup report, so the editor, the 3D
  // frame and the exports all see the same confirmed plan.
  function buildFloorFromWalls(walls, texts, idx, extra) {
    if (!walls.length) throw new Error('No walls found for ' + floorName(idx) + '. Pick the layers that hold the wall lines.');
    var rooms = deriveRooms(walls, texts || []);
    var floor = { name: floorName(idx), level: idx, height: 3.0, walls: walls, rooms: rooms };
    if (extra) {
      if (extra.stairs) floor.stairs = extra.stairs;
      if (extra.cleanup) floor.cleanup = extra.cleanup;
    }
    return floor;
  }

  // Cleaned-plan preview SVG (pure helper — walls + stair flights in,
  // an inline SVG string out). Walls are dark lines; stair treads are
  // blue lines with an UP label. No columns or beams are ever drawn
  // here: the preview shows the cleaned drawing, not a design.
  function cleanedPreviewSVG(walls, stairs) {
    var all = (walls || []).concat([]);
    (stairs || []).forEach(function (f) { (f.lines || []).forEach(function (l) { all.push(l); }); });
    if (!all.length) return '';
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    all.forEach(function (w) {
      minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
    });
    var pad = Math.max(1, (maxX - minX) * 0.05, (maxY - minY) * 0.05);
    var vbW = (maxX - minX) + pad * 2, vbH = (maxY - minY) + pad * 2;
    var sw = Math.max(0.05, (maxX - minX) * 0.004);
    var wallLines = (walls || []).map(function (w) {
      return '<line x1="' + w.x1.toFixed(2) + '" y1="' + w.y1.toFixed(2) + '" x2="' + w.x2.toFixed(2) + '" y2="' + w.y2.toFixed(2) + '" stroke="#1a1a1a" stroke-width="' + sw.toFixed(3) + '" stroke-linecap="round"/>';
    }).join('');
    var stairLines = '';
    (stairs || []).forEach(function (f) {
      (f.lines || []).forEach(function (l) {
        stairLines += '<line x1="' + l.x1.toFixed(2) + '" y1="' + l.y1.toFixed(2) + '" x2="' + l.x2.toFixed(2) + '" y2="' + l.y2.toFixed(2) + '" stroke="#2563eb" stroke-width="' + sw.toFixed(3) + '" stroke-linecap="round"/>';
      });
    });
    var labels = '';
    (stairs || []).forEach(function (f) {
      // The UP label sits at the flight's top end (the direction of
      // rise, from the drawing's UP labels). SVG y runs down and the
      // group above is flipped, so the label is placed outside the
      // group with its y mirrored: svgY = minY + maxY - drawY.
      var lx, ly;
      if (f.orientation === 'h') {
        lx = (f.x0 + f.x1) / 2;
        ly = f.direction === '-y' ? f.y0 : f.y1;
      } else {
        lx = f.direction === '-x' ? f.x0 : f.x1;
        ly = (f.y0 + f.y1) / 2;
      }
      labels += '<text x="' + lx.toFixed(2) + '" y="' + (minY + maxY - ly).toFixed(2) + '" font-size="' + (sw * 4).toFixed(2) + '" fill="#2563eb" text-anchor="middle">UP</text>';
    });
    return '<svg viewBox="' + (minX - pad).toFixed(2) + ' ' + (minY - pad).toFixed(2) + ' ' + vbW.toFixed(2) + ' ' + vbH.toFixed(2) + '" style="width:100%;height:auto;display:block;background:#fff;border:1px solid #ddd;border-radius:6px" role="img" aria-label="Cleaned plan preview">' +
      '<g transform="translate(0,' + (2 * (minY - pad) + vbH).toFixed(2) + ') scale(1,-1)">' + wallLines + stairLines + '</g>' + labels + '</svg>';
  }

  /* ---------- DWG picker (New Project) ---------- */
  // A converted DWG usually stacks several drawings in one model space
  // (floor plans, elevations, sections) and spreads linework across
  // layers — so after conversion the user picks ONE view (this storey's
  // plan) and ticks the wall layers. Defaults: the biggest view with
  // door lines (a plan, not an elevation) and its non-junk layers.
  function dwgSelectedView(f) {
    var views = (f.session && f.session.views) || [];
    var found = null;
    views.forEach(function (v) { if (v.id === f.selectedViewId) found = v; });
    return found || (views.length ? views[0] : null);
  }

  function dwgPickerHTML(i, f) {
    var session = f.session;
    var view = dwgSelectedView(f);
    var html = '<div class="a2s-card" style="margin-top:8px"><h2 style="margin-top:0;font-size:16px">DWG converted — pick this storey’s plan</h2>' +
      '<p class="a2s-muted" style="font-size:13px;margin:0 0 8px">' +
      esc(session.format.toUpperCase()) + ' ' + esc(session.version) + ' · ' + esc(session.layerCount) + ' layers · ' +
      esc(session.entityCount) + ' entities · converted DXF ' + esc(A2S.dwg.fmtMB(session.fullDxfBytes)) +
      ' (trimming below drops it well under the 50 MB limit).</p>' +
      '<div class="a2s-field"><label for="np-view-' + i + '">Which drawing is this storey?</label>' +
      '<select id="np-view-' + i + '" data-dwg-view="' + i + '">' +
      session.views.map(function (v) {
        return '<option value="' + esc(v.id) + '"' + (view && v.id === view.id ? ' selected' : '') + '>' + esc(v.label) + '</option>';
      }).join('') + '</select>' +
      '<p class="a2s-std">One DWG often holds several plans, elevations and sections stacked together. Only the picked view is used — the rest is ignored, never fed to the engine as one plan.</p></div>';
    if (view) {
      var layers = session.layers || [];
      html += '<div class="a2s-field"><label>Wall layers in this view</label><div class="a2s-layer-list">' +
        layers.map(function (l) {
          var inView = (view.layers && view.layers[l.name]) || 0;
          var checked = (f.selectedLayers || []).indexOf(l.name) !== -1;
          return '<label class="a2s-layer-row"><input type="checkbox" data-dwg-layer="' + i + '" value="' + esc(l.name) + '"' + (checked ? ' checked' : '') + '> ' +
            '<span>' + esc(l.name || '(no layer)') + ' <span class="a2s-muted">— ' + inView + ' wall segment' + (inView === 1 ? '' : 's') + ' in this view, ' + l.walls + ' in the file</span></span></label>';
        }).join('') + '</div>' +
        '<p class="a2s-std">Tick the layers that hold the wall lines. Dimension, grid and level-marker layers are unticked by default; junk blocks (e.g. G-IMPT) are dropped by the trim.</p></div>';
    }
    html += '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="a2s-btn a2s-btn-primary" data-act="dwg-apply" data-i="' + i + '">Apply selection &amp; trim</button></div>' +
      '<p class="a2s-std">Trimming keeps only the ticked layers and purges the unused blocks, then the trimmed DXF is parsed — that is what the engine sees.</p></div>';
    return html;
  }

  function dwgAppliedHTML(i, f) {
    var a = f.applied;
    var xs = a.walls.map(function (w) { return Math.max(w.x1, w.x2); });
    var ys = a.walls.map(function (w) { return Math.max(w.y1, w.y2); });
    var w = xs.length ? Math.max.apply(null, xs) : 0;
    var h = ys.length ? Math.max.apply(null, ys) : 0;
    return '<div class="a2s-info" style="margin-top:8px"><strong>Ready:</strong> ' + esc(a.view.label.split(' — ')[0]) +
      ' · layers ' + esc(a.layers.join(', ')) + ' · ' + a.walls.length + ' walls · ' +
      fmtNum(w, 1) + ' × ' + fmtNum(h, 1) + ' m (origin at 0,0) · trimmed DXF ' + esc(A2S.dwg.fmtMB(a.dxfBytes)) + '.' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
      '<button type="button" class="a2s-btn" data-act="dwg-download" data-i="' + i + '">Download converted DXF</button>' +
      '<button type="button" class="a2s-btn" data-act="dwg-change" data-i="' + i + '">Change selection</button></div></div>';
  }

  function freeDwgSession(f) {
    if (f && f.session && f.session.free) { try { f.session.free(); } catch (e) { /* ignore */ } }
  }

  /* ---------- New project ---------- */
  A2S.routes['app/new'] = function (rootEl, ctx) {
    injectStyle();
    var state = {
      name: '', storeys: 1,
      floors: [null, null, null], // { fileName, parsed, layer, error }
      reuse: [false, false, false],
      sampleId: null
    };
    var samples = getSamples();
    var bungalow = null;
    samples.forEach(function (s) { if (/bungalow/i.test(s.name || '')) bungalow = s; });
    if (!bungalow && samples.length) bungalow = samples[0];

    // --- Removal-first cleanup (upload time) -------------------------
    // Cleanup runs here, right after parse + wall-layer selection —
    // never at Generate time and never twice. The cleaned walls, the
    // stair flights and the removal report live on the floor entry
    // (state.floors[idx].cleanup) until the user confirms the preview
    // ("go ahead"); only then may Generate design on them. The same
    // code path serves a .dxf upload and a DWG-converted DXF: the DWG
    // path runs this after "Apply selection & trim", on the trimmed
    // walls. Reuse floors and the sample path never get a cleanup
    // entry, so they never block Generate.
    function runCleanupForFloor(idx) {
      var f = state.floors[idx];
      if (!f) return;
      if (!A2S.cleanup || !A2S.cleanup.cleanupWalls) { f.cleanup = null; return; }
      try {
        var walls, texts, parsedForReport;
        if (f.kind === 'dwg') {
          if (!f.applied) { f.cleanup = null; return; }
          walls = f.applied.walls; texts = f.applied.texts || [];
          // The parser's skipped counts are file-wide (the whole DWG);
          // the trimmed walls/texts are this view's.
          parsedForReport = {
            walls: f.applied.walls, texts: f.applied.texts || [],
            skipped: (f.parsed && f.parsed.skipped) || {}
          };
        } else {
          if (!f.parsed || !f.layer) { f.cleanup = null; return; }
          parsedForReport = f.parsed;
          walls = f.parsed.walls.filter(function (w) { return (w.layer || '') === f.layer; })
            .map(function (w) { return { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }; });
          texts = f.parsed.texts || [];
        }
        if (!walls.length) { f.cleanup = null; return; }
        var result = A2S.cleanup.cleanupWalls(walls, texts);
        var removal = A2S.cleanup.removalReport ? A2S.cleanup.removalReport(parsedForReport, result) : null;
        f.cleanup = {
          walls: result.walls, stairs: result.stairs, report: result.report,
          removal: removal, confirmed: false, layer: f.layer || null
        };
      } catch (e) {
        f.cleanup = null;
        f.error = 'Cleanup failed for ' + floorName(idx) + ': ' + e.message;
      }
    }

    // Cleaned-plan preview: the SVG of the cleaned walls + stairs,
    // a short before/after, what was removed by category, and the
    // per-floor "go ahead" button. No columns or beams are shown.
    function cleanupPreviewHTML(i, f) {
      var c = f.cleanup;
      if (!c) return '';
      var rep = c.report, rem = c.removal;
      var cat = rem ? rem.categories : null;
      var totalRemoved = cat ? (cat.blocks + cat.dimensions + cat.hatches + cat.curves + cat.otherEntities + cat.annotations + cat.nonWallLines) : 0;
      var html = '<div class="a2s-card" style="margin-top:8px"><h2 style="margin-top:0;font-size:16px">Cleaned plan — ' + esc(floorName(i)) + '</h2>';
      html += cleanedPreviewSVG(c.walls, c.stairs);
      html += '<p class="a2s-std" style="margin:8px 0 4px"><strong>Before / after:</strong> ' + rep.inputWalls + ' wall segments in &rarr; ' + rep.outputWalls + ' walls out &middot; ' + rep.mergedPairs + ' face pairs merged &middot; ' + rep.bridgedGaps + ' gaps bridged &middot; ' + rep.stairsKept + ' stair flight' + (rep.stairsKept === 1 ? '' : 's') + ' kept (' + rep.stairTreads + ' treads).</p>';
      if (cat) {
        html += '<p class="a2s-std" style="margin:0 0 4px"><strong>Removed (' + totalRemoved + '):</strong> ' +
          'blocks / furniture / sanitary ' + cat.blocks + ' &middot; dimensions ' + cat.dimensions + ' &middot; hatches ' + cat.hatches + ' &middot; curves ' + cat.curves + ' &middot; other entities ' + cat.otherEntities + ' &middot; annotations ' + cat.annotations + ' &middot; non-wall lines ' + cat.nonWallLines + '.</p>';
      }
      html += '<p class="a2s-std" style="margin:0 0 8px">Stairs are kept (blue) and never counted as removed. No columns or beams are shown yet — the design runs only after you confirm.</p>';
      if (c.confirmed) {
        html += '<div class="a2s-info"><strong>Confirmed.</strong> This cleaned plan is ready — Generate will design on it.</div>';
      } else {
        html += '<button type="button" class="a2s-btn a2s-btn-primary" data-act="cleanup-confirm" data-i="' + i + '">Go ahead — this cleaned plan is right</button>';
      }
      html += '</div>';
      return html;
    }

    function render() {
      var html = '<div class="a2s-wrap"><h1>New project</h1>' +
        '<div class="a2s-card">' +
        '<div class="a2s-field"><label for="np-name">Project name</label>' +
        '<input id="np-name" type="text" value="' + esc(state.name) + '" placeholder="e.g. 3-bedroom bungalow, Akure">' +
        '<p class="a2s-std">No standard set for the project name.</p></div>' +
        '<div class="a2s-field"><label>Storeys</label><div style="display:flex;gap:8px" role="group" aria-label="Number of storeys">' +
        [1, 2, 3].map(function (n) {
          return '<button type="button" class="a2s-btn' + (state.storeys === n ? ' a2s-btn-dark' : '') + '" data-act="storeys" data-n="' + n + '" aria-pressed="' + (state.storeys === n) + '">' + n + '</button>';
        }).join('') + '</div><p class="a2s-std">No standard set for the number of storeys.</p></div>' +
        (bungalow ? '<p><button type="button" class="a2s-btn" data-act="sample">Try a sample bungalow</button> <span class="a2s-muted">Uses the built-in bungalow plan — no file needed.</span></p>' : '') +
        (state.sampleId ? '<div class="a2s-info">Using the sample bungalow plan. Uploads below are ignored.</div>' : '');

      for (var i = 0; i < state.storeys; i++) {
        var f = state.floors[i];
        html += '<div class="a2s-field"><label>' + esc(floorName(i)) + ' plan (DXF or DWG)</label>';
        if (i > 0) {
          html += '<p><label style="font-weight:400"><input type="checkbox" data-act="reuse" data-i="' + i + '"' + (state.reuse[i] ? ' checked' : '') + '> Reuse the same plan for repeated floors</label></p>';
        }
        if (!(i > 0 && state.reuse[i])) {
          html += '<div class="a2s-dropzone" data-drop="' + i + '" tabindex="0" role="button" aria-label="Upload DXF or DWG for ' + esc(floorName(i)) + '">' +
            (f ? '<strong>' + esc(f.fileName) + '</strong><br><span class="a2s-muted">' + (f.kind === 'dwg' ? 'DWG — converted in your browser' : ((f.parsed && f.parsed.walls) ? f.parsed.walls.length : 0) + ' wall segments found') + '</span>'
              : 'Drop a .dxf or .dwg file here, or click to choose one') +
            '</div><input type="file" accept=".dxf,.dwg" data-file="' + i + '" hidden>' +
            '<p class="a2s-std">Your file never leaves this device — .dwg files are converted in your browser, nothing is uploaded. 50 MB limit.</p>';
          if (f && f.converting) html += '<div class="a2s-info" data-dwg-progress="' + i + '" role="status">' + esc(f.progress || 'Converting…') + '</div>';
          if (f && f.error) html += '<div class="a2s-warn">' + esc(f.error) + '</div>';
          if (f && f.kind === 'dwg' && f.session && !f.applied) html += dwgPickerHTML(i, f);
          if (f && f.kind === 'dwg' && f.applied) html += dwgAppliedHTML(i, f);
          if (f && f.kind !== 'dwg' && f.parsed && (f.parsed.layers || []).length) {
            html += '<div class="a2s-field"><label for="np-layer-' + i + '">Wall layer</label>' +
              '<select id="np-layer-' + i + '" data-layer="' + i + '">' +
              f.parsed.layers.map(function (l) {
                return '<option value="' + esc(l) + '"' + (l === f.layer ? ' selected' : '') + '>' + esc(l || '(no layer)') + '</option>';
              }).join('') + '</select>' +
              '<p class="a2s-std">Default: the layer with the most wall length. Pick the layer that holds the wall lines.</p></div>';
          }
          if (f && f.cleanup) html += cleanupPreviewHTML(i, f);
        }
        html += '</div>';
      }

      // Generate stays disabled until every uploaded floor's cleaned
      // preview is confirmed ("go ahead"). Floors with no upload, the
      // reuse path and the sample path do not block.
      var unconfirmed = [];
      if (!state.sampleId) {
        for (var ui = 0; ui < state.storeys; ui++) {
          if (ui > 0 && state.reuse[ui]) continue;
          var uf = state.floors[ui];
          if (!uf || (!uf.parsed && !uf.applied)) continue;
          if (!uf.cleanup || !uf.cleanup.confirmed) unconfirmed.push(floorName(ui));
        }
      }

      html += '<div class="a2s-error" data-error hidden></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
        '<button type="button" class="a2s-btn a2s-btn-primary" data-act="generate"' + (unconfirmed.length ? ' disabled' : '') + '>Generate layout</button>' +
        '<a class="a2s-btn" href="#/app">Cancel</a></div>' +
        (unconfirmed.length ? '<p class="a2s-std">Confirm the cleaned plan for ' + esc(unconfirmed.join(', ')) + ' before generating — press “Go ahead” under each preview.</p>' : '') +
        '</div></div>';
      rootEl.innerHTML = html;

      var nameInput = rootEl.querySelector('#np-name');
      nameInput.addEventListener('input', function () { state.name = nameInput.value; });
      rootEl.querySelectorAll('[data-act="storeys"]').forEach(function (b) {
        b.addEventListener('click', function () { state.storeys = Number(b.getAttribute('data-n')); render(); });
      });
      var sampleBtn = rootEl.querySelector('[data-act="sample"]');
      if (sampleBtn) sampleBtn.addEventListener('click', function () {
        state.sampleId = bungalow.id;
        render();
        toast(ctx, 'Sample bungalow selected. Press Generate layout.');
      });
      rootEl.querySelectorAll('[data-act="reuse"]').forEach(function (cb) {
        cb.addEventListener('change', function () { state.reuse[Number(cb.getAttribute('data-i'))] = cb.checked; render(); });
      });
      rootEl.querySelectorAll('[data-layer]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var i = Number(sel.getAttribute('data-layer'));
          if (state.floors[i]) {
            state.floors[i].layer = sel.value;
            // A different wall layer is a different drawing: re-clean
            // and ask for confirmation again.
            runCleanupForFloor(i);
            render();
          }
        });
      });
      // Per-floor "go ahead" — confirms this floor's cleaned plan.
      rootEl.querySelectorAll('[data-act="cleanup-confirm"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-i'));
          var f = state.floors[i];
          if (f && f.cleanup) {
            f.cleanup.confirmed = true;
            render();
            toast(ctx, floorName(i) + ' cleaned plan confirmed.');
          }
        });
      });
      // DWG picker wiring (state updates live; Apply re-renders).
      rootEl.querySelectorAll('[data-dwg-view]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var i = Number(sel.getAttribute('data-dwg-view'));
          var f = state.floors[i];
          if (!f || !f.session) return;
          f.selectedViewId = sel.value;
          var view = dwgSelectedView(f);
          f.selectedLayers = view ? A2S.dwg.defaultLayersForView(view) : [];
          f.applied = null;
          render();
        });
      });
      rootEl.querySelectorAll('[data-dwg-layer]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          var i = Number(cb.getAttribute('data-dwg-layer'));
          var f = state.floors[i];
          if (!f) return;
          f.selectedLayers = f.selectedLayers || [];
          var at = f.selectedLayers.indexOf(cb.value);
          if (cb.checked && at === -1) f.selectedLayers.push(cb.value);
          if (!cb.checked && at !== -1) f.selectedLayers.splice(at, 1);
        });
      });
      rootEl.querySelectorAll('[data-act="dwg-apply"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-i'));
          var f = state.floors[i];
          if (!f || !f.session) return;
          btn.disabled = true;
          btn.textContent = 'Trimming…';
          setTimeout(function () {
            try {
              var view = dwgSelectedView(f);
              f.applied = A2S.dwg.applyDwgSelection(f.session, f.selectedLayers || [], view);
              f.error = (f.applied.warnings || []).join(' ');
              // The trimmed DXF is this floor's drawing: clean it now
              // (same path as a .dxf upload) and show the preview.
              runCleanupForFloor(i);
              render();
              toast(ctx, 'DWG trimmed — ' + f.applied.walls.length + ' walls for ' + floorName(i) + '.');
            } catch (err) {
              btn.disabled = false;
              btn.textContent = 'Apply selection & trim';
              f.error = err.message;
              render();
            }
          }, 30);
        });
      });
      rootEl.querySelectorAll('[data-act="dwg-download"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-i'));
          var f = state.floors[i];
          if (!f || !f.applied) return;
          var base = String(f.fileName || 'plan.dwg').replace(/\.dwg$/i, '');
          downloadFile(base + '-converted.dxf', f.applied.dxfText, 'application/dxf');
          toast(ctx, 'Converted DXF downloaded (' + A2S.dwg.fmtMB(f.applied.dxfBytes) + ').');
        });
      });
      rootEl.querySelectorAll('[data-act="dwg-change"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-i'));
          var f = state.floors[i];
          if (!f) return;
          f.applied = null;
          render();
        });
      });
      for (var k = 0; k < state.storeys; k++) {
        (function (idx) {
          var dz = rootEl.querySelector('[data-drop="' + idx + '"]');
          var fi = rootEl.querySelector('[data-file="' + idx + '"]');
          if (!dz || !fi) return;
          dz.addEventListener('click', function () { fi.click(); });
          dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } });
          dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('drag'); });
          dz.addEventListener('dragleave', function () { dz.classList.remove('drag'); });
          dz.addEventListener('drop', function (e) {
            e.preventDefault(); dz.classList.remove('drag');
            if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0], idx);
          });
          fi.addEventListener('change', function () {
            if (fi.files && fi.files[0]) handleFile(fi.files[0], idx);
            fi.value = '';
          });
        })(k);
      }
      rootEl.querySelector('[data-act="generate"]').addEventListener('click', onGenerate);
    }

    function handleFile(file, idx) {
      if (/\.dwg$/i.test(file.name || '')) { handleDwgFile(file, idx); return; }
      // .dxf path — untouched behaviour, plus the 50 MB limit, and
      // upload-time cleanup: the cleaned plan + removal report are
      // stored on the floor entry and previewed before Generate.
      // A dependency-free size check also guards the case where
      // js/dwg.js did not load (validateUploadSize is the same 50 MB).
      if (file.size > 50 * 1024 * 1024) {
        state.floors[idx] = { fileName: file.name, parsed: null, layer: '', error: '“' + file.name + '” is over the 50 MB upload limit. Export a smaller DXF from AutoCAD and upload that instead.' };
        render();
        return;
      }
      if (A2S.dwg && A2S.dwg.validateUploadSize) {
        var tooBig = A2S.dwg.validateUploadSize(file.size, file.name);
        if (tooBig) {
          state.floors[idx] = { fileName: file.name, parsed: null, layer: '', error: tooBig };
          render();
          return;
        }
      }
      var reader = new FileReader();
      reader.onload = function () {
        try {
          if (!A2S.dxf || !A2S.dxf.parseDXF) throw new Error('The DXF parser is not loaded.');
          var parsed = A2S.dxf.parseDXF(String(reader.result));
          var warns = (parsed.warnings || []).join(' ');
          state.floors[idx] = {
            fileName: file.name, parsed: parsed,
            layer: defaultWallLayer(parsed),
            error: warns
          };
          state.sampleId = null;
          runCleanupForFloor(idx);
        } catch (e) {
          state.floors[idx] = { fileName: file.name, parsed: null, layer: '', error: 'Could not parse ' + file.name + ': ' + e.message };
        }
        render();
      };
      reader.onerror = function () {
        state.floors[idx] = { fileName: file.name, parsed: null, layer: '', error: 'Could not read ' + file.name + '.' };
        render();
      };
      reader.readAsText(file);
    }

    // .dwg path: convert in the browser with cadkit-wasm, then the user
    // picks layers + one view before anything reaches the engine.
    function handleDwgFile(file, idx) {
      if (!A2S.dwg || !A2S.dwg.convertDwgBytes) {
        state.floors[idx] = { fileName: file.name, kind: 'dwg', error: 'DWG support did not load (js/dwg.js). Upload a .dxf instead — export one from AutoCAD.' };
        render();
        return;
      }
      var tooBig = A2S.dwg.validateUploadSize(file.size, file.name);
      if (tooBig) {
        state.floors[idx] = { fileName: file.name, kind: 'dwg', error: tooBig };
        render();
        return;
      }
      freeDwgSession(state.floors[idx]);
      state.floors[idx] = { fileName: file.name, kind: 'dwg', converting: true, progress: 'Loading the converter…' };
      state.sampleId = null;
      render();
      var reader = new FileReader();
      reader.onload = function () {
        var bytes = new Uint8Array(reader.result);
        A2S.dwg.convertDwgBytes(bytes, function (stage, detail) {
          var f = state.floors[idx];
          if (f) {
            f.progress = detail;
            var el = rootEl.querySelector('[data-dwg-progress="' + idx + '"]');
            if (el) el.textContent = detail;
          }
        }).then(function (session) {
          var defView = session.defaultView;
          state.floors[idx] = {
            fileName: file.name, kind: 'dwg', session: session,
            selectedViewId: defView ? defView.id : null,
            selectedLayers: defView ? A2S.dwg.defaultLayersForView(defView) : [],
            parsed: session.parsed,
            error: (session.warnings || []).join(' ')
          };
          render();
          toast(ctx, 'DWG converted — pick the wall layers and the view for ' + floorName(idx) + '.');
        }).catch(function (err) {
          state.floors[idx] = { fileName: file.name, kind: 'dwg', error: A2S.dwg.friendlyDwgError(err) };
          render();
        });
      };
      reader.onerror = function () {
        state.floors[idx] = { fileName: file.name, kind: 'dwg', error: 'Could not read ' + file.name + '.' };
        render();
      };
      reader.readAsArrayBuffer(file);
    }

    function buildProject() {
      var name = state.name.trim() || 'Untitled project';
      if (state.sampleId) {
        var s = findSample(state.sampleId);
        if (!s) throw new Error('Sample plan not found.');
        return createUserCopy(s, name === 'Untitled project' ? s.name : name);
      }
      var floors = [];
      for (var i = 0; i < state.storeys; i++) {
        if (i > 0 && state.reuse[i]) {
          var copy = clone(floors[0]);
          copy.name = floorName(i);
          copy.level = i;
          floors.push(copy);
          continue;
        }
        var f = state.floors[i];
        if (!f || (!f.parsed && !f.applied)) throw new Error('Upload a DXF or DWG plan for ' + floorName(i) + ', or tick "Reuse the same plan for repeated floors".');
        if (f.kind === 'dwg') {
          if (!f.applied) throw new Error('Finish the DWG setup for ' + floorName(i) + ' — pick the wall layers and the view, then press "Apply selection & trim".');
          // Use the already-cleaned walls from upload time — never
          // clean twice. (If cleanup never ran, fall back to the raw
          // trimmed walls; the Generate gate normally blocks that.)
          if (f.cleanup && f.cleanup.walls) {
            floors.push(buildFloorFromWalls(f.cleanup.walls, f.applied.texts, i, { stairs: f.cleanup.stairs, cleanup: f.cleanup.report }));
          } else {
            floors.push(buildFloorFromWalls(f.applied.walls, f.applied.texts, i));
          }
          continue;
        }
        // DXF: prefer the already-cleaned walls for the current layer.
        if (f.cleanup && f.cleanup.layer === f.layer && f.cleanup.walls) {
          floors.push(buildFloorFromWalls(f.cleanup.walls, f.parsed.texts, i, { stairs: f.cleanup.stairs, cleanup: f.cleanup.report }));
        } else {
          floors.push(buildFloorFromParsed(f.parsed, f.layer, i));
        }
      }
      return {
        id: uid(), name: name, createdAt: nowISO(), updatedAt: nowISO(), status: 'Draft',
        storeys: floors, prefs: getSavedPrefs(), overrides: {}
      };
    }

    function onGenerate(e) {
      var btn = e.currentTarget;
      var errEl = rootEl.querySelector('[data-error]');
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Generating…';
      setTimeout(function () {
        try {
          for (var i = 0; i < state.storeys; i++) {
            if (state.floors[i] && state.floors[i].converting) {
              throw new Error('Still converting ' + state.floors[i].fileName + ' — wait for the conversion to finish, then press Generate layout again.');
            }
          }
          // Generate is gated on the per-floor "go ahead": nothing is
          // designed until every uploaded floor's cleaned preview is
          // confirmed. (The button is also disabled in render(); this
          // is the defence in depth.) Reuse floors and the sample
          // path do not block.
          if (!state.sampleId) {
            for (var gi = 0; gi < state.storeys; gi++) {
              if (gi > 0 && state.reuse[gi]) continue;
              var gf = state.floors[gi];
              if (!gf || (!gf.parsed && !gf.applied)) continue;
              if (!gf.cleanup || !gf.cleanup.confirmed) {
                throw new Error('Confirm the cleaned plan for ' + floorName(gi) + ' first — press “Go ahead” under its preview.');
              }
            }
          }
          var project = buildProject();
          // Run the engine once now so a broken plan fails here, next to the problem.
          computeLayouts(project);
          storeAPI().saveProject(project);
          for (var j = 0; j < state.floors.length; j++) freeDwgSession(state.floors[j]);
          toast(ctx, 'Project created — layout generated.');
          go(ctx, '#/app/project/' + project.id + '/editor');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = 'Generate layout';
          errEl.textContent = err.message;
          errEl.hidden = false;
        }
      }, 60);
    }

    render();
  };

  /* ---------- Editor ---------- */
  A2S.routes['app/project/:id/editor'] = function (rootEl, ctx) {
    injectStyle();
    var project = loadProjectOrError(rootEl, ctx, 'editor');
    if (!project) return;
    var state = {
      floor: 0, selected: null, addMode: false,
      layouts: null, draftPrefs: normPrefs(project.prefs),
      loadError: ''
    };
    try { state.layouts = computeLayouts(project); }
    catch (e) { state.loadError = e.message; state.layouts = project.storeys.map(function () { return { columns: [], beams: [], warnings: [], stats: { columns: 0, beams: 0, longestSpan: 0, shortestSpan: 0 }, ghosts: [] }; }); }

    var planHandle = null;

    function currentLayout() { return state.layouts[state.floor]; }
    function currentFloor() { return project.storeys[state.floor]; }

    function settingsHTML() {
      var p = state.draftPrefs;
      function warnIf(cond, msg) { return cond ? '<p class="a2s-field-warn">' + esc(msg) + '</p>' : ''; }
      return '<div class="a2s-field"><label for="ed-maxspan">Max span (m)</label>' +
        '<input id="ed-maxspan" type="number" step="0.1" min="0" value="' + fmtNum(p.maxSpan, 1) + '" data-pref="maxSpan">' +
        '<p class="a2s-std">Standard: 6.0 m (BS 8110).</p>' +
        warnIf(p.maxSpan > STANDARDS.maxSpan, 'Beyond the BS 8110 standard of 6.0 m — still allowed.') + '</div>' +
        '<div class="a2s-field"><label for="ed-minspan">Min span (m)</label>' +
        '<input id="ed-minspan" type="number" step="0.1" min="0" value="' + fmtNum(p.minSpan, 1) + '" data-pref="minSpan">' +
        '<p class="a2s-std">Standard: 2.5 m.</p>' +
        warnIf(p.minSpan < STANDARDS.minSpan, 'Below the standard of 2.5 m — still allowed.') + '</div>' +
        '<div class="a2s-field"><label>Column size (mm)</label><div class="a2s-size-row">' +
        '<input type="number" min="0" value="' + p.colSize[0] + '" data-pref="colSize0" aria-label="Column width in millimetres"> × ' +
        '<input type="number" min="0" value="' + p.colSize[1] + '" data-pref="colSize1" aria-label="Column depth in millimetres"></div>' +
        '<p class="a2s-std">Standard: 225×225 mm.</p>' +
        warnIf(p.colSize[0] < 225 || p.colSize[1] < 225, 'Smaller than the standard 225×225 mm — still allowed.') + '</div>' +
        '<div class="a2s-field"><label>Beam size (mm)</label><div class="a2s-size-row">' +
        '<input type="number" min="0" value="' + p.beamSize[0] + '" data-pref="beamSize0" aria-label="Beam width in millimetres"> × ' +
        '<input type="number" min="0" value="' + p.beamSize[1] + '" data-pref="beamSize1" aria-label="Beam depth in millimetres"></div>' +
        '<p class="a2s-std">Standard: 225×450 mm.</p>' +
        warnIf(p.beamSize[0] < 225 || p.beamSize[1] < 450, 'Smaller than the standard 225×450 mm — still allowed.') + '</div>' +
        '<div class="a2s-field"><label for="ed-code">Design code</label>' +
        '<select id="ed-code" data-pref="code">' +
        ['BS 8110', 'Eurocode 2', 'ACI 318'].map(function (c) {
          return '<option' + (p.code === c ? ' selected' : '') + '>' + c + '</option>';
        }).join('') + '</select>' +
        '<p class="a2s-std">Standard: BS 8110 (Nigeria).</p>' +
        warnIf(p.code !== STANDARDS.code, 'Differs from the standard BS 8110 — still allowed.') + '</div>' +
        '<p class="a2s-muted" style="font-size:13px">Span/depth guidance (BS 8110): cantilever 7, simply supported 20, continuous 26.</p>';
    }

    function roomsHTML() {
      var floor = currentFloor();
      var p = state.draftPrefs;
      var html = '';
      (floor.rooms || []).forEach(function (room, ri) {
        var std = STANDARDS.roomWeights[room.type] || 2;
        var cur = (p.roomWeights && p.roomWeights[room.type] != null) ? p.roomWeights[room.type] : std;
        html += '<div class="a2s-room-row"><span class="a2s-room-name">' + esc(room.name) + ' <span class="a2s-muted">(' + esc(room.type) + ')</span></span>' +
          '<select data-room="' + ri + '" data-type="' + esc(room.type) + '" aria-label="Importance of ' + esc(room.name) + '">' +
          [3, 2, 1].map(function (w) {
            return '<option value="' + w + '"' + (cur === w ? ' selected' : '') + '>' + WEIGHT_LABEL[w] + '</option>';
          }).join('') + '</select></div>' +
          (cur < std ? '<p class="a2s-field-warn">Below the standard ' + WEIGHT_LABEL[std] + ' (' + std + ') for ' + esc(room.type) + ' — still allowed.</p>' : '');
      });
      if (!(floor.rooms || []).length) html = '<p class="a2s-muted">No rooms labelled on this floor.</p>';
      return html;
    }

    function continuityHTML() {
      var lay = currentLayout();
      var chips = '';
      (lay.columns || []).forEach(function (c) {
        if (c.status !== 'new') return;
        var verified = verifiedIds(project).indexOf(c.id) !== -1;
        if (c.onBeamBelow) {
          chips += '<span class="a2s-chip a2s-chip-info">' + esc(c.id) + ' starts here — supported by beam below' + (verified ? ' — verified' : '') + '</span>';
        } else {
          chips += '<span class="a2s-chip a2s-chip-warn">' + esc(c.id) + ' starts here — no beam below found, needs review</span>';
        }
      });
      (lay.ghosts || []).forEach(function (g) {
        chips += '<span class="a2s-chip">' + esc(g.id) + ' stops below — shown as ghost</span>';
      });
      if (!chips) chips = '<span class="a2s-muted">All columns continue through this floor.</span>';
      return '<div class="a2s-card"><h2 style="margin-top:0">Continuity</h2>' + chips +
        '<p class="a2s-muted" style="font-size:13px;margin:8px 0 0">A new column is never a warning when a beam below supports it — and it is never “fixed” by adding a column in the room below.</p></div>';
    }

    function inspectorHTML() {
      if (!state.selected) return '';
      var col = state.selected;
      var size = col.size || (project.prefs && project.prefs.colSize) || [225, 225];
      var floors = [];
      state.layouts.forEach(function (lay, fi) {
        if ((lay.columns || []).some(function (c) { return c.id === col.id || Math.hypot(c.x - col.x, c.y - col.y) <= 0.15; })) floors.push(floorName(fi));
      });
      var verified = verifiedIds(project).indexOf(col.id) !== -1;
      var html = '<div class="a2s-card"><h2 style="margin-top:0">Column ' + esc(col.id) + '</h2>' +
        '<dl style="display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:0 0 12px">' +
        '<dt class="a2s-muted">Status</dt><dd>' + esc(statusWords(col)) + (verified ? ' — verified by engineer' : '') + '</dd>' +
        '<dt class="a2s-muted">Size</dt><dd>' + size[0] + ' × ' + size[1] + ' mm</dd>' +
        '<dt class="a2s-muted">Floors</dt><dd>' + esc(floors.join(', ') || '—') + '</dd>' +
        '<dt class="a2s-muted">Position</dt><dd>' + fmtNum(col.x, 2) + ' m, ' + fmtNum(col.y, 2) + ' m</dd></dl>';
      if (col.status === 'new' && !verified) {
        html += '<p><button type="button" class="a2s-btn a2s-btn-primary" data-act="verify">Verify beam below</button></p>';
      }
      html += '<p><button type="button" class="a2s-btn a2s-btn-danger" data-act="delete-col">Delete column</button></p></div>';
      return html;
    }

    function render() {
      var lay = currentLayout();
      var stats = lay.stats || computeStats(lay.columns, lay.beams);
      var warnCount = (lay.warnings || []).length;
      var html = '<div class="a2s-wrap">' +
        projectTabs(project, 'editor') +
        '<h1>' + esc(project.name) + ' <span class="a2s-badge a2s-badge-' + esc(project.status || 'Draft') + '">' + esc(project.status || 'Draft') + '</span></h1>' +
        warningsBanner(project.prefs) +
        (state.loadError ? '<div class="a2s-error">' + esc(state.loadError) + '</div>' : '') +
        '<div class="a2s-grid a2s-editor-grid">' +
        '<div><div class="a2s-card">' +
        '<div class="a2s-tabs" role="tablist" aria-label="Storeys">' +
        project.storeys.map(function (f, i) {
          return '<button type="button" class="a2s-tab" role="tab" aria-selected="' + (i === state.floor) + '" data-floor="' + i + '"' + (i === state.floor ? ' aria-current="page"' : '') + '>' + esc(f.name) + '</button>';
        }).join('') + '</div>' +
        '<div data-plan-controls></div>' +
        '<svg data-plan height="520" aria-label="Structural plan"></svg>' +
        '</div>' +
        continuityHTML() +
        '</div>' +
        '<div>' +
        inspectorHTML() +
        '<div class="a2s-card"><h2 style="margin-top:0">Layout settings</h2>' + settingsHTML() + '</div>' +
        '<div class="a2s-card"><h2 style="margin-top:0">Rooms — importance</h2>' + roomsHTML() +
        '<p class="a2s-muted" style="font-size:13px">Changing importance and pressing Regenerate re-runs the proposal. Standard weights: Sitting Room / Dining High (3), Bedroom / Hall Medium (2), Kitchen / Toilet / Corridor Low (1).</p></div>' +
        '<div class="a2s-card"><h2 style="margin-top:0">Summary — ' + esc(currentFloor().name) + '</h2>' +
        '<p style="margin:0"><strong>' + stats.columns + '</strong> columns · <strong>' + stats.beams + '</strong> beams · longest span <strong>' + fmtNum(stats.longestSpan) + ' m</strong> · <strong>' + warnCount + '</strong> warning' + (warnCount === 1 ? '' : 's') + '</p>' +
        (lay.warnings || []).map(function (w) {
          return '<div class="' + (w.level === 'warn' ? 'a2s-warn' : 'a2s-info') + '">' + esc(w.message) + '</div>';
        }).join('') + '</div>' +
        '<div class="a2s-card"><h2 style="margin-top:0">Actions</h2>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px">' +
        '<button type="button" class="a2s-btn a2s-btn-primary" data-act="regenerate">Regenerate</button>' +
        '<button type="button" class="a2s-btn" data-act="add-col" aria-pressed="' + state.addMode + '">' + (state.addMode ? 'Click a wall intersection…' : 'Add column') + '</button>' +
        '<button type="button" class="a2s-btn" data-act="reset">Reset layout</button>' +
        '</div>' +
        '<p class="a2s-muted" style="font-size:13px;margin:8px 0 0">Regenerate never invents a column: if the governing span cannot be shortened, it warns plainly and adds nothing.</p></div>' +
        '</div></div></div>';
      rootEl.innerHTML = html;

      // Plan canvas
      var svg = rootEl.querySelector('[data-plan]');
      var controlsEl = rootEl.querySelector('[data-plan-controls]');
      try {
        planHandle = A2S.planview.renderPlan(svg, currentFloor(), lay, {
          controlsEl: controlsEl,
          selectedId: state.selected ? state.selected.id : null,
          addMode: state.addMode,
          onColumnClick: function (col) { state.selected = col; render(); },
          onColumnDragEnd: function (col, x, y, offWall) {
            project.overrides = project.overrides || {};
            project.overrides.movedColumns = project.overrides.movedColumns || {};
            project.overrides.movedColumns[col.id] = { x: x, y: y };
            saveProject(project);
            if (offWall) toast(ctx, 'Column ' + col.id + ' moved off the wall — move it back onto a wall or an intersection.');
            else toast(ctx, 'Column ' + col.id + ' moved to ' + fmtNum(x, 2) + ' m, ' + fmtNum(y, 2) + ' m.');
            state.layouts = computeLayouts(project);
            state.selected = null;
            render();
          },
          onAddClick: function (x, y) {
            var id = nextColumnId();
            project.overrides = project.overrides || {};
            project.overrides.addedColumns = project.overrides.addedColumns || {};
            project.overrides.addedColumns[state.floor] = project.overrides.addedColumns[state.floor] || [];
            var below = state.floor > 0 ? state.layouts[state.floor - 1] : null;
            project.overrides.addedColumns[state.floor].push({
              id: id, x: x, y: y, floor: state.floor, status: 'new',
              size: (project.prefs && project.prefs.colSize) || [225, 225],
              onBeamBelow: below ? beamUnderPoint(below, x, y) : false
            });
            saveProject(project);
            state.layouts = computeLayouts(project);
            state.addMode = false;
            toast(ctx, 'Column ' + id + ' added at ' + fmtNum(x, 2) + ' m, ' + fmtNum(y, 2) + ' m.');
            render();
          },
          onBackgroundClick: function () { if (state.selected) { state.selected = null; render(); } }
        });
      } catch (e) {
        svg.outerHTML = '<div class="a2s-error">Plan could not be drawn: ' + esc(e.message) + '</div>';
      }

      // Storey tabs
      rootEl.querySelectorAll('[data-floor]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.floor = Number(b.getAttribute('data-floor'));
          state.selected = null;
          state.addMode = false;
          render();
        });
      });

      // Settings inputs -> draft prefs (applied on Regenerate)
      rootEl.querySelectorAll('[data-pref]').forEach(function (input) {
        input.addEventListener('change', function () {
          var key = input.getAttribute('data-pref');
          var p = state.draftPrefs;
          if (key === 'maxSpan' || key === 'minSpan') p[key] = parseFloat(input.value) || 0;
          else if (key === 'colSize0') p.colSize[0] = parseInt(input.value, 10) || 225;
          else if (key === 'colSize1') p.colSize[1] = parseInt(input.value, 10) || 225;
          else if (key === 'beamSize0') p.beamSize[0] = parseInt(input.value, 10) || 225;
          else if (key === 'beamSize1') p.beamSize[1] = parseInt(input.value, 10) || 450;
          else if (key === 'code') p.code = input.value;
          var regen = rootEl.querySelector('[data-act="regenerate"]');
          if (regen) regen.textContent = 'Regenerate *';
        });
      });
      rootEl.querySelectorAll('[data-room]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var type = sel.getAttribute('data-type');
          state.draftPrefs.roomWeights = state.draftPrefs.roomWeights || {};
          state.draftPrefs.roomWeights[type] = Number(sel.value);
          var regen = rootEl.querySelector('[data-act="regenerate"]');
          if (regen) regen.textContent = 'Regenerate *';
        });
      });

      // Actions
      var regenBtn = rootEl.querySelector('[data-act="regenerate"]');
      if (regenBtn) regenBtn.addEventListener('click', function () {
        regenBtn.disabled = true;
        regenBtn.textContent = 'Regenerating…';
        setTimeout(function () {
          project.prefs = clone(state.draftPrefs);
          try {
            state.layouts = computeLayouts(project);
            saveProject(project);
            var l = currentLayout();
            var st = l.stats || computeStats(l.columns, l.beams);
            toast(ctx, 'Layout regenerated — ' + st.columns + ' columns, ' + st.beams + ' beams, longest span ' + fmtNum(st.longestSpan) + ' m.');
          } catch (e) {
            toast(ctx, 'Regenerate failed: ' + e.message);
          }
          render();
        }, 60);
      });
      var addBtn = rootEl.querySelector('[data-act="add-col"]');
      if (addBtn) addBtn.addEventListener('click', function () {
        state.addMode = !state.addMode;
        if (planHandle) planHandle.setAddMode(state.addMode);
        addBtn.textContent = state.addMode ? 'Click a wall intersection…' : 'Add column';
        addBtn.setAttribute('aria-pressed', String(state.addMode));
        if (state.addMode) toast(ctx, 'Add column: click a wall intersection on the plan.');
      });
      var resetBtn = rootEl.querySelector('[data-act="reset"]');
      if (resetBtn) resetBtn.addEventListener('click', function () {
        confirmDlg(ctx, 'Reset the layout for ' + currentFloor().name + '? Your moved, added and deleted columns on this floor will be undone.', 'Reset layout').then(function (ok) {
          if (!ok) return;
          resetFloorOverrides();
          state.layouts = computeLayouts(project);
          state.selected = null;
          toast(ctx, currentFloor().name + ' layout reset to the engine proposal.');
          render();
        });
      });
      var verifyBtn = rootEl.querySelector('[data-act="verify"]');
      if (verifyBtn) verifyBtn.addEventListener('click', function () {
        verifyColumn(project, state.selected.id, ctx);
        state.layouts = computeLayouts(project);
        render();
      });
      var delBtn = rootEl.querySelector('[data-act="delete-col"]');
      if (delBtn) delBtn.addEventListener('click', function () {
        var col = state.selected;
        if (!col) return;
        confirmDlg(ctx, 'Delete column ' + col.id + '? The layout will be re-proposed without it.', 'Delete column').then(function (ok) {
          if (!ok) return;
          deleteColumn(col);
          state.layouts = computeLayouts(project);
          state.selected = null;
          toast(ctx, 'Column ' + col.id + ' deleted.');
          render();
        });
      });
    }

    function nextColumnId() {
      var max = 0;
      state.layouts.forEach(function (lay) {
        (lay.columns || []).forEach(function (c) {
          var m = /^C(\d+)$/.exec(c.id || '');
          if (m) max = Math.max(max, Number(m[1]));
        });
      });
      return 'C' + (max + 1);
    }

    function deleteColumn(col) {
      project.overrides = project.overrides || {};
      var added = (project.overrides.addedColumns && project.overrides.addedColumns[state.floor]) || [];
      var idx = -1;
      added.forEach(function (c, i) { if (c.id === col.id) idx = i; });
      if (idx !== -1) {
        added.splice(idx, 1);
      } else {
        project.overrides.removedColumnIds = project.overrides.removedColumnIds || [];
        if (project.overrides.removedColumnIds.indexOf(col.id) === -1) project.overrides.removedColumnIds.push(col.id);
      }
      saveProject(project);
    }

    function resetFloorOverrides() {
      project.overrides = project.overrides || {};
      var floorIds = {};
      (state.layouts[state.floor].columns || []).forEach(function (c) { floorIds[c.id] = true; });
      if (project.overrides.movedColumns) {
        Object.keys(project.overrides.movedColumns).forEach(function (id) {
          if (floorIds[id]) delete project.overrides.movedColumns[id];
        });
      }
      if (project.overrides.removedColumnIds) {
        project.overrides.removedColumnIds = project.overrides.removedColumnIds.filter(function (id) { return !floorIds[id]; });
      }
      if (project.overrides.addedColumns) project.overrides.addedColumns[state.floor] = [];
      saveProject(project);
    }

    render();
  };

  /* ---------- Frame view ---------- */
  A2S.routes['app/project/:id/frame'] = function (rootEl, ctx) {
    injectStyle();
    var project = loadProjectOrError(rootEl, ctx, 'frame');
    if (!project) return;
    var layouts = null, loadError = '';
    try { layouts = computeLayouts(project); } catch (e) { loadError = e.message; layouts = []; }
    var html = '<div class="a2s-wrap">' + projectTabs(project, 'frame') +
      '<h1>' + esc(project.name) + ' — Frame view</h1>' +
      warningsBanner(project.prefs) +
      (loadError ? '<div class="a2s-error">' + esc(loadError) + '</div>' : '') +
      '<div class="a2s-card"><div data-frame></div></div>' +
      '<p class="a2s-muted">Drag the frame to rotate it. Select a column to inspect it; new columns can be verified against the beam below.</p></div>';
    rootEl.innerHTML = html;
    var host = rootEl.querySelector('[data-frame]');
    try {
      A2S.frame3d.renderFrame(host, project, layouts, {
        verifiedIds: verifiedIds(project),
        onColumnClick: function (col, floorIdx) { /* inspector lives inside the frame */ },
        onVerifyBeam: function (col) {
          verifyColumn(project, col.id, ctx);
          A2S.routes['app/project/:id/frame'](rootEl, ctx); // re-render so the status updates everywhere
        }
      });
    } catch (e) {
      host.innerHTML = '<div class="a2s-error">Frame could not be drawn: ' + esc(e.message) + '</div>';
    }
  };

  /* ---------- Review & report ---------- */
  A2S.routes['app/project/:id/report'] = function (rootEl, ctx) {
    injectStyle();
    var project = loadProjectOrError(rootEl, ctx, 'report');
    if (!project) return;
    var layouts = null, loadError = '';
    try { layouts = computeLayouts(project); } catch (e) { loadError = e.message; layouts = []; }
    var prefs = normPrefs(project.prefs);

    var html = '<div class="a2s-wrap">' + projectTabs(project, 'report') +
      '<h1>' + esc(project.name) + ' — Review &amp; report</h1>' +
      warningsBanner(prefs) +
      (loadError ? '<div class="a2s-error">' + esc(loadError) + '</div>' : '') +
      '<div class="a2s-card"><p style="margin:0"><strong>Member sizes are PRELIMINARY — final design and analysis happen in ProtaStructure.</strong></p></div>' +
      '<div class="a2s-card"><h2 style="margin-top:0">Per-storey summary</h2>' +
      '<table class="a2s-table"><thead><tr><th>Storey</th><th>Columns</th><th>Beams</th><th>Longest span</th><th>Shortest span</th><th>Stairs</th><th>Warnings</th></tr></thead><tbody>';
    layouts.forEach(function (lay, fi) {
      var st = lay.stats || computeStats(lay.columns, lay.beams);
      var fl = (project.storeys[fi] || {}).stairs || [];
      var treads = 0; fl.forEach(function (f) { treads += (f.treads || 0); });
      var stairCell = fl.length ? (fl.length + ' flight' + (fl.length === 1 ? '' : 's') + ' · ' + treads + ' treads') : '—';
      html += '<tr><td>' + esc((project.storeys[fi] || {}).name || floorName(fi)) + '</td>' +
        '<td>' + st.columns + '</td><td>' + st.beams + '</td>' +
        '<td>' + fmtNum(st.longestSpan) + ' m</td><td>' + fmtNum(st.shortestSpan) + ' m</td>' +
        '<td>' + stairCell + '</td>' +
        '<td>' + (lay.warnings || []).length + '</td></tr>';
    });
    html += '</tbody></table></div>';

    // Continuity section
    html += '<div class="a2s-card"><h2 style="margin-top:0">Continuity</h2>';
    var anyContinuity = false;
    layouts.forEach(function (lay, fi) {
      if (fi === 0) return;
      var news = (lay.columns || []).filter(function (c) { return c.status === 'new'; });
      var ghosts = lay.ghosts || [];
      if (!news.length && !ghosts.length) return;
      anyContinuity = true;
      html += '<h3>' + esc((project.storeys[fi] || {}).name || floorName(fi)) + '</h3>';
      news.forEach(function (c) {
        var verified = verifiedIds(project).indexOf(c.id) !== -1;
        html += '<p>' + esc(c.id) + ' starts here — ' +
          (c.onBeamBelow ? 'supported by the beam below' : 'no beam below found — needs review') +
          (verified ? ' — verified by engineer' : '') + '.</p>';
        var reason = (lay.warnings || []).filter(function (w) { return w.message.indexOf(c.id) !== -1; });
        reason.forEach(function (w) { html += '<p class="a2s-muted">' + esc(w.message) + '</p>'; });
      });
      ghosts.forEach(function (g) {
        html += '<p>' + esc(g.id) + ' stops below — shown on this floor as a labelled ghost, not a column.</p>';
      });
    });
    if (!anyContinuity) html += '<p>All columns continue through every floor.</p>';
    html += '<p class="a2s-muted">A new column is only valid when a beam below is designed to carry it and it is needed. It is never “fixed” by adding a column in the room below.</p></div>';

    // Warnings
    var allWarnings = [];
    layouts.forEach(function (lay, fi) {
      (lay.warnings || []).forEach(function (w) { allWarnings.push({ floor: fi, w: w }); });
    });
    html += '<div class="a2s-card"><h2 style="margin-top:0">Warnings (' + allWarnings.length + ')</h2>';
    if (!allWarnings.length) html += '<p>None — every span is within the limits.</p>';
    allWarnings.forEach(function (item) {
      html += '<div class="' + (item.w.level === 'warn' ? 'a2s-warn' : 'a2s-info') + '"><strong>' + esc((project.storeys[item.floor] || {}).name || floorName(item.floor)) + ':</strong> ' + esc(item.w.message) + '</div>';
    });
    html += '</div>';

    // Yours vs standard
    html += '<div class="a2s-card"><h2 style="margin-top:0">Yours vs the standard</h2>' +
      '<table class="a2s-table"><thead><tr><th>Setting</th><th>Yours</th><th>Standard</th><th>Note</th></tr></thead><tbody>' +
      yoursRow('Max span', fmtNum(prefs.maxSpan, 1) + ' m', '6.0 m (BS 8110)', prefs.maxSpan > STANDARDS.maxSpan ? 'Beyond the standard — still allowed.' : 'Matches the standard.') +
      yoursRow('Min span', fmtNum(prefs.minSpan, 1) + ' m', '2.5 m', prefs.minSpan < STANDARDS.minSpan ? 'Below the standard — still allowed.' : 'Matches the standard.') +
      yoursRow('Column size', prefs.colSize[0] + '×' + prefs.colSize[1] + ' mm', '225×225 mm', (prefs.colSize[0] < 225 || prefs.colSize[1] < 225) ? 'Smaller than the standard — still allowed.' : 'Matches the standard.') +
      yoursRow('Beam size', prefs.beamSize[0] + '×' + prefs.beamSize[1] + ' mm', '225×450 mm', (prefs.beamSize[0] < 225 || prefs.beamSize[1] < 450) ? 'Smaller than the standard — still allowed.' : 'Matches the standard.') +
      yoursRow('Design code', esc(prefs.code || ''), 'BS 8110 (Nigeria)', prefs.code !== STANDARDS.code ? 'Differs from the standard — still allowed.' : 'Matches the standard.');
    ROOM_TYPES.forEach(function (rt) {
      var std = STANDARDS.roomWeights[rt];
      var got = (prefs.roomWeights || {})[rt];
      if (got == null) got = std;
      html += yoursRow(rt + ' weight', WEIGHT_LABEL[got] + ' (' + got + ')', WEIGHT_LABEL[std] + ' (' + std + ')',
        got < std ? 'Below the standard — still allowed.' : 'Matches the standard.');
    });
    html += '</tbody></table></div></div>';
    rootEl.innerHTML = html;

    function yoursRow(setting, yours, standard, note) {
      return '<tr><td>' + setting + '</td><td>' + yours + '</td><td>' + standard + '</td><td>' + esc(note) + '</td></tr>';
    }
  };

  /* ---------- Export ---------- */
  A2S.routes['app/project/:id/export'] = function (rootEl, ctx) {
    injectStyle();
    var project = loadProjectOrError(rootEl, ctx, 'export');
    if (!project) return;
    var layouts = null, loadError = '';
    try { layouts = computeLayouts(project); } catch (e) { loadError = e.message; layouts = []; }
    var prefs = normPrefs(project.prefs);
    var base = slug(project.name);

    var html = '<div class="a2s-wrap">' + projectTabs(project, 'export') +
      '<h1>' + esc(project.name) + ' — Export</h1>' +
      warningsBanner(prefs) +
      (loadError ? '<div class="a2s-error">' + esc(loadError) + '</div>' : '') +
      '<div class="a2s-card"><p style="margin:0"><strong>Member sizes are PRELIMINARY — final design and analysis happen in ProtaStructure.</strong> Exports are real files downloaded to your device.</p></div>' +
      '<div class="a2s-project-grid">' +
      '<article class="a2s-card"><h2 style="margin-top:0">IFC model</h2>' +
      '<p>IFC2x3 model — columns and beams by storey, for BIM tools. A proposal, not a design. Discontinued ghosts are never exported as columns.</p>' +
      '<p class="a2s-muted">File: ' + esc(base) + '-structure.ifc</p>' +
      '<button type="button" class="a2s-btn a2s-btn-primary" data-export="ifc">Download IFC</button></article>' +
      '<article class="a2s-card"><h2 style="margin-top:0">Prota-friendly DXF</h2>' +
      '<p>Axes + column rectangles on one COLUMNS layer, ready for ProtaStructure import. Gridlines run through every column centre-line. Beams are not exported as members.</p>' +
      '<p class="a2s-muted">File: ' + esc(base) + '-prota.dxf</p>' +
      '<button type="button" class="a2s-btn a2s-btn-primary" data-export="prota">Download DXF</button></article>' +
      '<article class="a2s-card"><h2 style="margin-top:0">Structural drawing DXF</h2>' +
      '<p>Walls, columns, beams and labels (column ids, sizes) plus room names and stair treads with UP labels, for visual checking. Discontinued columns appear only as labelled ghost annotations.</p>' +
      '<p class="a2s-muted">File: ' + esc(base) + '-drawing.dxf</p>' +
      '<button type="button" class="a2s-btn a2s-btn-primary" data-export="drawing">Download DXF</button></article>' +
      '</div></div>';
    rootEl.innerHTML = html;

    rootEl.querySelectorAll('[data-export]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-export');
        var original = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Preparing…';
        setTimeout(function () {
          try {
            var name, text, mime;
            if (kind === 'ifc') {
              if (!A2S.ifc || !A2S.ifc.exportIFC) throw new Error('The IFC writer is not loaded.');
              name = base + '-structure.ifc';
              text = A2S.ifc.exportIFC(project, layouts, prefs);
              mime = 'application/octet-stream';
            } else if (kind === 'prota') {
              if (!A2S.dxfexport || !A2S.dxfexport.exportProtaDXF) throw new Error('The DXF writer is not loaded.');
              name = base + '-prota.dxf';
              text = A2S.dxfexport.exportProtaDXF(project, layouts, prefs);
              mime = 'application/dxf';
            } else {
              if (!A2S.dxfexport || !A2S.dxfexport.exportDrawingDXF) throw new Error('The DXF writer is not loaded.');
              name = base + '-drawing.dxf';
              text = A2S.dxfexport.exportDrawingDXF(project, layouts, prefs);
              mime = 'application/dxf';
            }
            downloadFile(name, text, mime);
            project.status = 'Exported';
            saveProject(project);
            toast(ctx, 'Downloaded ' + name + '.');
          } catch (e) {
            toast(ctx, 'Export failed: ' + e.message);
          }
          btn.disabled = false;
          btn.textContent = original;
        }, 60);
      });
    });
  };

  /* ---------- Settings ---------- */
  A2S.routes['app/settings'] = function (rootEl, ctx) {
    injectStyle();
    var prefs = clone(getSavedPrefs());
    var profile = getProfile();

    function fieldWarn(cond, msg) {
      return cond ? '<p class="a2s-field-warn">' + esc(msg) + '</p>' : '';
    }

    function render() {
      var html = '<div class="a2s-wrap"><h1>Settings</h1>' +
        '<div class="a2s-card"><h2 style="margin-top:0">Profile</h2>' +
        '<div class="a2s-field"><label for="st-name">Name</label>' +
        '<input id="st-name" type="text" value="' + esc(profile.name) + '">' +
        '<p class="a2s-std">No standard set for the profile name.</p></div>' +
        '<div class="a2s-field"><label for="st-email">Email</label>' +
        '<input id="st-email" type="email" value="' + esc(profile.email) + '">' +
        '<p class="a2s-std">No standard set for the profile email.</p></div></div>' +
        '<div class="a2s-card"><h2 style="margin-top:0">Saved defaults</h2>' +
        '<p class="a2s-muted">These pre-fill New Project and the editor. Beyond-standard values warn by name but are always allowed.</p>' +
        '<div class="a2s-field"><label for="st-maxspan">Max span (m)</label>' +
        '<input id="st-maxspan" type="number" step="0.1" min="0" value="' + fmtNum(prefs.maxSpan, 1) + '" data-pref="maxSpan">' +
        '<p class="a2s-std">Standard: 6.0 m (BS 8110).</p>' +
        fieldWarn(prefs.maxSpan > STANDARDS.maxSpan, 'Beyond the BS 8110 standard of 6.0 m — still allowed.') + '</div>' +
        '<div class="a2s-field"><label for="st-minspan">Min span (m)</label>' +
        '<input id="st-minspan" type="number" step="0.1" min="0" value="' + fmtNum(prefs.minSpan, 1) + '" data-pref="minSpan">' +
        '<p class="a2s-std">Standard: 2.5 m.</p>' +
        fieldWarn(prefs.minSpan < STANDARDS.minSpan, 'Below the standard of 2.5 m — still allowed.') + '</div>' +
        '<div class="a2s-field"><label>Column size (mm)</label><div class="a2s-size-row">' +
        '<input type="number" min="0" value="' + prefs.colSize[0] + '" data-pref="colSize0" aria-label="Column width in millimetres"> × ' +
        '<input type="number" min="0" value="' + prefs.colSize[1] + '" data-pref="colSize1" aria-label="Column depth in millimetres"></div>' +
        '<p class="a2s-std">Standard: 225×225 mm.</p>' +
        fieldWarn(prefs.colSize[0] < 225 || prefs.colSize[1] < 225, 'Smaller than the standard 225×225 mm — still allowed.') + '</div>' +
        '<div class="a2s-field"><label>Beam size (mm)</label><div class="a2s-size-row">' +
        '<input type="number" min="0" value="' + prefs.beamSize[0] + '" data-pref="beamSize0" aria-label="Beam width in millimetres"> × ' +
        '<input type="number" min="0" value="' + prefs.beamSize[1] + '" data-pref="beamSize1" aria-label="Beam depth in millimetres"></div>' +
        '<p class="a2s-std">Standard: 225×450 mm.</p>' +
        fieldWarn(prefs.beamSize[0] < 225 || prefs.beamSize[1] < 450, 'Smaller than the standard 225×450 mm — still allowed.') + '</div>' +
        '<div class="a2s-field"><label for="st-code">Design code</label>' +
        '<select id="st-code" data-pref="code">' +
        ['BS 8110', 'Eurocode 2', 'ACI 318'].map(function (c) {
          return '<option' + (prefs.code === c ? ' selected' : '') + '>' + c + '</option>';
        }).join('') + '</select>' +
        '<p class="a2s-std">Standard: BS 8110 (Nigeria).</p>' +
        fieldWarn(prefs.code !== STANDARDS.code, 'Differs from the standard BS 8110 — still allowed.') + '</div>' +
        '<h3>Room weights</h3>';
      ROOM_TYPES.forEach(function (rt) {
        var std = STANDARDS.roomWeights[rt];
        var cur = (prefs.roomWeights && prefs.roomWeights[rt] != null) ? prefs.roomWeights[rt] : std;
        html += '<div class="a2s-field"><label>' + esc(rt) + '</label>' +
          '<select data-room-weight="' + esc(rt) + '">' +
          [3, 2, 1].map(function (w) {
            return '<option value="' + w + '"' + (cur === w ? ' selected' : '') + '>' + WEIGHT_LABEL[w] + ' (' + w + ')</option>';
          }).join('') + '</select>' +
          '<p class="a2s-std">Standard: ' + WEIGHT_LABEL[std] + ' (' + std + ').</p>' +
          fieldWarn(cur < std, rt + ' weight ' + WEIGHT_LABEL[cur] + ' (' + cur + ') is below the standard ' + WEIGHT_LABEL[std] + ' (' + std + ') — still allowed.') + '</div>';
      });
      html += '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="a2s-btn a2s-btn-primary" data-act="save">Save settings</button>' +
        '<a class="a2s-btn" href="#/app">Back to My projects</a></div></div></div>';
      rootEl.innerHTML = html;

      rootEl.querySelector('#st-name').addEventListener('input', function (e) { profile.name = e.target.value; });
      rootEl.querySelector('#st-email').addEventListener('input', function (e) { profile.email = e.target.value; });
      rootEl.querySelectorAll('[data-pref]').forEach(function (input) {
        input.addEventListener('change', function () {
          var key = input.getAttribute('data-pref');
          if (key === 'maxSpan' || key === 'minSpan') prefs[key] = parseFloat(input.value) || 0;
          else if (key === 'colSize0') prefs.colSize[0] = parseInt(input.value, 10) || 225;
          else if (key === 'colSize1') prefs.colSize[1] = parseInt(input.value, 10) || 225;
          else if (key === 'beamSize0') prefs.beamSize[0] = parseInt(input.value, 10) || 225;
          else if (key === 'beamSize1') prefs.beamSize[1] = parseInt(input.value, 10) || 450;
          else if (key === 'code') prefs.code = input.value;
          render();
        });
      });
      rootEl.querySelectorAll('[data-room-weight]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          prefs.roomWeights = prefs.roomWeights || {};
          prefs.roomWeights[sel.getAttribute('data-room-weight')] = Number(sel.value);
          render();
        });
      });
      rootEl.querySelector('[data-act="save"]').addEventListener('click', function () {
        saveProfile(profile);
        try {
          storeAPI().savePrefs(prefs);
          toast(ctx, 'Settings saved — new projects and the editor will use these defaults.');
        } catch (e) {
          toast(ctx, 'Could not save settings: ' + e.message);
        }
      });
    }

    render();
  };

  A2S.viewsApp = {
    STANDARDS: STANDARDS,
    computeLayouts: computeLayouts,
    prefWarnings: prefWarnings,
    roomTypeFromText: roomTypeFromText
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.viewsApp;
})();
