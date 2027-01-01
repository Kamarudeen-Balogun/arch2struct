/* Arch2Struct v1 — js/views-public.js
   Public routes: landing, how it works, FAQ. No sign-in: the app is open.
   (Worker 7, 1 Jan 2027: the examples route is removed — owner
   decision 1 Jan ~07:17 WAT.)
   Every figure shown comes from A2S.engine output — never hand-typed.
   If the engine or data module failed to load, figures are shown as
   unavailable instead of invented. */
(function () {
  'use strict';

  var A2S = window.A2S = window.A2S || {};
  if (!A2S.routes) A2S.routes = {};
  A2S._publicLoaded = true;

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* Worker 13 (M5, 1 Jan 2027) — the design engine's bars are an
     OBJECT {count, dia, area}, not a string: esc() does String(s),
     so the trace modal printed "Bars provided [object Object]
     (339.3 mm²)" for B30 — the live finding. Format the object as
     bar text ("3Y12": count + 'Y' + dia) — the same bars the engine
     chose, with AsProv beside it — and never stringify the object.
     A plain string passes through unchanged (defensive: no caller
     passes one today); anything without count+dia renders nothing,
     so the row is omitted rather than invented. Exposed as
     A2S.barsText for the harness (same pattern as the views-app
     test hooks). */
  function barsText(bars) {
    if (!bars) return '';
    if (typeof bars === 'string') return bars;
    if (typeof bars.count === 'number' && typeof bars.dia === 'number') return bars.count + 'Y' + bars.dia;
    return '';
  }

  function safe(fn) {
    try { return fn(); } catch (e) { return null; }
  }

  function prefsFor(project) {
    if (project && project.prefs) return project.prefs;
    if (A2S.store) return A2S.store.defaultPrefs();
    return { maxSpan: 6.0, minSpan: 2.5, colSize: [225, 225], beamSize: [225, 450], code: 'BS 8110', roomWeights: {} };
  }

  function summarizeLayout(result) {
    if (!result || !Array.isArray(result.columns)) return null;
    var stats = result.stats || {};
    var columns = result.columns.length;
    var beams = Array.isArray(result.beams) ? result.beams.length : (stats.beams || 0);
    var longest = stats.longestSpan;
    if (typeof longest !== 'number' && Array.isArray(result.beams)) {
      longest = 0;
      result.beams.forEach(function (b) {
        if (typeof b.span === 'number' && b.span > longest) longest = b.span;
      });
    }
    var warnings = Array.isArray(result.warnings) ? result.warnings.length : 0;
    return { columns: columns, beams: beams, longestSpan: longest || 0, warnings: warnings };
  }

  /* Run the engine over a sample project and return computed figures.
     Tries the per-floor signature first (as the test harness does), then
     the project-level signature. Returns null if the engine is missing
     or cannot produce a layout. */
  function computeFigures(project) {
    if (!A2S.engine || typeof A2S.engine.generateLayout !== 'function') return null;
    var floors = (project && project.storeys) || [];
    if (!floors.length) return null;
    var prefs = prefsFor(project);

    var perFloor = [];
    var ok = true;
    for (var i = 0; i < floors.length; i++) {
      var r = safe(function () { return A2S.engine.generateLayout(floors[i], prefs); });
      var s = r ? summarizeLayout(r) : null;
      if (!s) { ok = false; break; }
      perFloor.push(s);
    }
    if (ok) {
      var total = { columns: 0, beams: 0, longestSpan: 0, warnings: 0 };
      perFloor.forEach(function (s) {
        total.columns += s.columns;
        total.beams += s.beams;
        total.warnings += s.warnings;
        if (s.longestSpan > total.longestSpan) total.longestSpan = s.longestSpan;
      });
      return { perFloor: perFloor, totals: total };
    }

    var whole = safe(function () { return A2S.engine.generateLayout(project, prefs); });
    var ws = whole ? summarizeLayout(whole) : null;
    if (ws) return { perFloor: [ws], totals: ws };
    return null;
  }

  function getExamples() {
    if (A2S.data && Array.isArray(A2S.data.EXAMPLES)) return A2S.data.EXAMPLES;
    return [];
  }

  /* --- Flagship example (the owner's own drawing) ---
     The flagship IS in the data (first in EXAMPLES, id
     'apartment-3storey'), but nothing on the site marked it as the main
     example, so the owner scanned the page and concluded it was not
     there. The identifying data lives here, keyed by that stable id —
     never by its figures: a separate fix may regenerate the figures,
     so no column/beam/span number is hard-coded anywhere below. The
     name comes from the example record itself; only the source DWG
     filename (which data.js does not carry) is a literal here. */
  var FLAGSHIP_ID = 'apartment-3storey';
  var FLAGSHIP_SOURCE_FILE = 'Complete_2_Storey_CAD_FILE_11_7gl2.dwg';
  /* COUNTING RULE (owner, 31 Dec 2026): STOREYS count floors ABOVE the
     ground only; the ground floor is not a storey. Ground + first +
     second = a 2-storey building — which matches the file's own name.
     "Floors" counts all levels including ground (3 floors here).
     data.js now carries the corrected 2-storey name/blurb; the site
     displays the name from the record, with FLAGSHIP_NAME below as the
     fallback for a record that lacks one. */
  var FLAGSHIP_NAME = '2-Storey Apartment Block with Ground-Floor Parking';

  function findFlagship() {
    var list = getExamples();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === FLAGSHIP_ID) return list[i];
    }
    return list[0] || null;
  }

  function flagshipName(flagship) {
    if (flagship && flagship.id === FLAGSHIP_ID) return FLAGSHIP_NAME;
    if (flagship && flagship.name) return flagship.name;
    return FLAGSHIP_NAME;
  }

  /* Worker 7 (landing retouch, 1 Jan 2027): the old flagship
     section (journey stages + stat row + "Open it") is gone — the
     Stitch flagship card (previewCardHtml) + the STAGE 01–04 cards
     carry the same journey, with the real figures. */

  /* Every "Open it" / "Open this example" button resolves the same
     way: the store clones the built-in example into a user project and
     the editor opens at #/app/project/<newId>/editor. A plain link
     cannot do this — the editor needs the store project id, which only
     exists after the clone.
     Dedupe (31 Dec 2026): if a user copy of this example already
     exists, open THAT copy instead of creating another identical one.
     Copies made before sourceExampleId existed are matched by name
     (current or the stale pre-rename "3-Storey…" name) + floor count
     + ground-floor wall count, and renamed to the example's current
     name on the way through. */
  var STALE_FLAGSHIP_NAME = '3-Storey Apartment Block with Ground-Floor Parking';

  function findExistingCopy(store, ex) {
    if (!store || !store.listProjects || !ex) return null;
    var list = [];
    try { list = store.listProjects() || []; } catch (e) { return null; }
    var found = null;
    list.forEach(function (p) {
      if (!p || p.builtin) return;
      if (p.sourceExampleId === ex.id) { found = p; return; }
      if (!found && (p.name === ex.name || p.name === STALE_FLAGSHIP_NAME) &&
        (p.storeys || []).length === (ex.storeys || []).length &&
        (((p.storeys[0] || {}).walls || []).length === ((ex.storeys[0] || {}).walls || []).length) &&
        ((p.storeys[0] || {}).walls || []).length > 0) found = p;
    });
    return found;
  }

  function openExampleOnce(store, id) {
    var ex = null;
    getExamples().forEach(function (e) { if (e.id === id) ex = e; });
    if (!ex) return null;
    var existing = findExistingCopy(store, ex);
    if (existing) {
      var changed = false;
      if (existing.name !== ex.name) { existing.name = ex.name; changed = true; }
      if (existing.sourceExampleId !== id) { existing.sourceExampleId = id; changed = true; }
      if (changed) { try { store.saveProject(existing); } catch (e) { /* best-effort */ } }
      return { id: existing.id, existing: true };
    }
    var newId = null;
    try { newId = store.openExample(id); } catch (e) { newId = null; }
    if (!newId) return null;
    try {
      var cp = store.getProject ? store.getProject(newId) : null;
      if (cp) { cp.sourceExampleId = id; if (cp.name !== ex.name) cp.name = ex.name; store.saveProject(cp); }
    } catch (e) { /* copy exists; stamping is best-effort */ }
    return { id: newId, existing: false };
  }

  function wireOpenExampleButtons(rootEl, ctx) {
    rootEl.querySelectorAll('[data-open-example]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-open-example');
        if (!ctx.store) { ctx.toast('The store module did not load.', 'error'); return; }
        var opened = openExampleOnce(ctx.store, id);
        if (!opened) { ctx.toast('Could not open that example.', 'error'); return; }
        ctx.toast(opened.existing ? 'Already open — opened your existing copy.' : 'Example opened as your project.');
        ctx.navigate('#/app/project/' + opened.id + '/editor');
      });
    });
  }

  // Worker D3 (1 Jan 2027, D3) — the shared mobile bottom nav is
  // gone from the public routes: the landing / How / FAQ pages are
  // public pages and the nav belongs to the app only. The nav
  // builder itself (wbPublicMnavHTML in views-app.js, exported as
  // A2S.viewsApp.publicMnavHTML) is untouched — the app routes
  // (dashboard, wizard, import, settings, bare-stage empty states)
  // still render it, and the project shell keeps its own
  // .a2s-wb-mnav. The local wrappers are deleted with the call
  // sites so no public route can render either nav variant.

  /* --- Stage 3 Item 4 — the landing preview card ---
     Stitch's landing mobile screen leads with a CAD preview card
     (plan + 2D/3D toggle + longest-span callout + KPI footer).
     Everything here is computed live: the plan is the flagship's
     ground-floor layout, the longest-span beam is the real beam
     (B30 · 6.7 m on the flagship — never Stitch's invented
     "B14 · 6.7 m"), and the KPIs come from computeFigures. */
  var PREVIEW_FLOOR_NAMES = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor', 'Sixth floor', 'Seventh floor', 'Eighth floor', 'Ninth floor'];
  function previewFloorName(i) { return PREVIEW_FLOOR_NAMES[i] || ('Floor ' + (i + 1)); }
  function flagshipLayouts(flagship) {
    if (!A2S.engine || typeof A2S.engine.generateLayout !== 'function') return null;
    var floors = (flagship && flagship.storeys) || [];
    if (!floors.length) return null;
    var prefs = prefsFor(flagship);
    var perFloor = [];
    for (var i = 0; i < floors.length; i++) {
      (function (fi) {
        var r = safe(function () { return A2S.engine.generateLayout(floors[fi], prefs); });
        if (r) perFloor.push(r);
      })(i);
    }
    return perFloor.length === floors.length ? perFloor : null;
  }
  function longestBeamOf(layouts) {
    var best = null;
    (layouts || []).forEach(function (lay, fi) {
      (lay && lay.beams || []).forEach(function (b) {
        var span = (typeof b.span === 'number') ? b.span : 0;
        if (span > 0 && (!best || span > best.span)) best = { id: b.id, span: span, floorIndex: fi };
      });
    });
    return best;
  }
  /* --- Worker 7 (landing retouch, 1 Jan 2027): the Stitch
     flagship card, from landing_page_desktop/code.html (split hero,
     right column) — same structure, classes, icons and dimensions,
     with REAL figures substituted. The Stitch card is the template;
     the numbers are the engine's: storey column counts per floor,
     the REAL longest-span beam (B30 · 6.7 m on the flagship — never
     Stitch's invented "B14 · 6.7 m"), whole-project totals
     (74 cols / 91 beams / 6.7 m / 12 span warnings), and the plan
     is the flagship's own ground-floor layout with its real room
     names (never "Unlabelled" — see hideUnlabelledNames).
     Exactly ONE flagship opener lives on the whole landing page:
     this card's "Open the flagship example" button (§3.2). */
  var LAND_FLOOR_SHORT = ['Ground', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth'];
  function previewCardHtml(flagship) {
    var fig = flagship ? computeFigures(flagship) : null;
    var layouts = flagship ? flagshipLayouts(flagship) : null;
    var longest = longestBeamOf(layouts);
    var floors = (flagship && flagship.storeys || []).length;
    var tabs = '';
    if (fig) {
      tabs = fig.perFloor.map(function (s, i) {
        var nm = LAND_FLOOR_SHORT[i] || ('Floor ' + (i + 1));
        /* Worker 14 (M6, 1 Jan 2027): each tab carries a long span
           ("Ground (22 cols)") and a short span ("Ground (22)").
           The stylesheet shows the short form at <=899px (the
           editor's own breakpoint) with compact padding, so the
           row fits on one line at 390px (286px in a 310px bar);
           the long form shows at desktop. The tabs row itself is
           nowrap + overflow-x:auto, so any storey count stays on
           one line and scrolls inside the bar instead of wrapping. */
        return '<button type="button" data-land-floor="' + i + '" role="tab" aria-selected="' + (i === 0 ? 'true' : 'false') + '" class="a2s-land-tab' + (i === 0 ? ' a2s-land-tab-active' : '') + '">' + '<span class="a2s-land-tab-long">' + esc(nm) + ' (' + s.columns + ' cols)</span>' + '<span class="a2s-land-tab-short">' + esc(nm) + ' (' + s.columns + ')</span></button>';
      }).join('');
    }
    var inspect = longest
      ? '<button type="button" data-m-preview-trace class="a2s-land-inspect"><span class="material-symbols-outlined" aria-hidden="true">calculate</span><span>Inspect Beam ' + esc(longest.id) + ' (' + longest.span.toFixed(1) + ' m)</span></button>'
      : '<span class="a2s-muted">Longest span unavailable — the layout engine did not run.</span>';
    var stats = '';
    if (fig) {
      var t = fig.totals;
      stats = '<div class="a2s-land-stat"><span class="a2s-land-stat-value">' + esc(t.columns) + '</span><span class="a2s-land-stat-label">Columns proposed</span></div>' +
        '<div class="a2s-land-stat"><span class="a2s-land-stat-value">' + esc(t.beams) + '</span><span class="a2s-land-stat-label">Beam spans</span></div>' +
        '<div class="a2s-land-stat"><span class="a2s-land-stat-value">' + esc(t.longestSpan.toFixed(1)) + ' m</span><span class="a2s-land-stat-label">Longest span</span></div>' +
        '<div class="a2s-land-stat"><span class="a2s-land-stat-value a2s-land-stat-warn">' + esc(t.warnings) + '</span><span class="a2s-land-stat-label">Span warnings</span></div>';
    } else {
      stats = '<p class="empty-note">Figures unavailable — the layout engine did not load. No figures are shown rather than guessed.</p>';
    }
    return '<article class="a2s-land-card a2s-m-preview a2s-reveal" style="--a2s-rd:60ms" aria-labelledby="preview-heading">' +
      '<header class="a2s-land-card-head">' +
      '<div class="a2s-land-card-title"><span class="a2s-land-kicker a2s-src">FLAGSHIP EXAMPLE · <code>' + esc(FLAGSHIP_SOURCE_FILE) + '</code></span>' +
      '<h2 id="preview-heading">' + esc(flagshipName(flagship)) + '</h2></div>' +
      '<div class="a2s-land-view-toggle" role="group" aria-label="View mode">' +
      '<button type="button" data-m-preview-2d aria-pressed="true">2D Plan</button>' +
      '<button type="button" data-m-preview-3d aria-pressed="false">3D Frame</button></div>' +
      '</header>' +
      '<div class="a2s-land-floorbar">' +
      '<div class="a2s-land-floortabs" role="tablist" aria-label="Storey selector">' + tabs + '</div>' +
      inspect +
      '</div>' +
      '<div class="a2s-land-planwrap cad-grid-bg">' +
      '<svg class="a2s-thumb" data-m-preview-plan height="220" aria-label="Ground-floor plan of the flagship example"></svg>' +
      '<div data-m-preview-frame hidden></div>' +
      '</div>' +
      '<footer class="a2s-land-stats">' + stats + '</footer>' +
      '<div class="a2s-land-opener">' +
      '<button type="button" class="btn btn-primary" data-open-example="' + esc(FLAGSHIP_ID) + '">Open the flagship example</button>' +
      '<span class="a2s-muted">Opens the flagship as your project in the editor.</span>' +
      '</div>' +
      '</article>';
  }
  /* The longest-span beam's design trace, in a modal: the real
     midspan moment, K, lever arm, steel required by the verified
     formula As = M/(0.87·fy·z) — never Stitch's "0.95·fy = 437" —
     bars provided, and the verdict with its BS 8110 clause. The
     trace is computed lazily on tap, from the live design run. */
  function openBeamTraceModal(flagship, ctx, beamId) {
    var trace = null;
    try {
      // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the FAQ's
      // "View B14 Trace" passes a beam id; the landing preview
      // passes none and keeps the longest-span beam.
      if (beamId && A2S.viewsApp && A2S.viewsApp.beamTraceById) trace = A2S.viewsApp.beamTraceById(flagship, beamId);
      else if (A2S.viewsApp && A2S.viewsApp.longestBeamTrace) trace = A2S.viewsApp.longestBeamTrace(flagship);
    } catch (e) { trace = null; }
    var host = null;
    try {
      host = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('modal-root') : null;
    } catch (e) { host = null; }
    if (!host) host = (typeof document !== 'undefined') ? document.body : null;
    if (!host) { if (ctx && ctx.toast) ctx.toast('The trace could not be opened here.', 'error'); return; }
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    var modal = document.createElement('div');
    modal.className = 'modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    if (!trace) {
      modal.innerHTML = '<h2>' + (beamId ? 'Beam ' + esc(beamId) + ' — design trace' : 'Longest-span beam trace') + '</h2><p>The design run is unavailable' + (beamId ? ', or Beam ' + esc(beamId) + ' is not in the flagship design' : '') + ', so no trace can be shown — nothing is invented.</p>' +
        '<div class="modal-actions"><button type="button" class="btn btn-primary" data-m-trace-close>Close</button></div>';
    } else {
      var d = trace.design || {};
      var mid = d.mid || {};
      var mom = (typeof d.midMoment === 'number') ? d.midMoment : null;
      var K = (typeof mid.K === 'number') ? mid.K : null;
      var z = (typeof mid.z === 'number') ? mid.z : null;
      var asReq = (typeof mid.AsReq === 'number') ? mid.AsReq : null;
      var bars = barsText(mid.bars);
      var asProv = (typeof mid.AsProv === 'number') ? mid.AsProv : null;
      var dd = (typeof mid.d === 'number') ? mid.d : ((typeof d.d === 'number') ? d.d : null);
      modal.innerHTML = '<h2>Beam ' + esc(trace.id) + ' — design trace</h2>' +
        '<p class="a2s-muted">' + esc(trace.b) + ' × ' + esc(trace.h) + ' mm · ' + trace.L.toFixed(1) + ' m span · ' + esc(previewFloorName(trace.floorIndex)) + ' · ' + (trace.pass ? '✓ PASS' : '✗ FAIL') + '</p>' +
        '<dl class="a2s-kv">' +
        (mom != null ? '<div><dt>Midspan moment M</dt><dd>' + mom.toFixed(1) + ' kNm</dd></div>' : '') +
        (K != null ? '<div><dt>K = M/(fcu·b·d²)</dt><dd>' + K.toFixed(3) + ' (limit 0.156)</dd></div>' : '') +
        (z != null ? '<div><dt>Lever arm z</dt><dd>' + z.toFixed(1) + ' mm' + (dd != null ? ' · d = ' + dd + ' mm' : '') + '</dd></div>' : '') +
        (asReq != null ? '<div><dt>Steel required</dt><dd>As = M/(0.87·fy·z) = ' + asReq.toFixed(1) + ' mm²</dd></div>' : '') +
        (bars ? '<div><dt>Bars provided</dt><dd>' + esc(bars) + (asProv != null ? ' (' + asProv.toFixed(1) + ' mm²)' : '') + '</dd></div>' : '') +
        '</dl>' +
        '<p class="a2s-muted">BS 8110 Cl. 3.4.4.4 — singly reinforced section; 0.87·fy is the design steel stress. 0.95 is only the lever-arm cap (z ≤ 0.95d), never the steel stress.</p>' +
        '<div class="modal-actions"><button type="button" class="btn btn-primary" data-m-trace-close>Close</button></div>';
    }
    overlay.appendChild(modal);
    host.appendChild(overlay);
    var done = false;
    function close() {
      if (done) return;
      done = true;
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }
    var closeBtn = modal.querySelector('[data-m-trace-close]');
    if (closeBtn) closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (ev) { if (ev.target === overlay) close(); });
  }

  /* --- Worker 7 (landing retouch): the hero modals (Stitch
     behaviour) — Upload + Export open modals, and the modals do
     REAL work, not demos. The shell is the app's shared div modal
     pattern (like the trace modal above), so it renders as the
     compact bottom sheet on the phone via the existing .modal CSS;
     Stitch's <dialog> is not copied — the app has no dialog
     plumbing anywhere else. Two Stitch details are deliberately
     NOT copied: the "Design code" select (Eurocode 2 / ACI 318 are
     not implemented — H4, BS 8110-only) and the wall-layer select
     with invented counts ("A-WALL (142 lines)") — the wizard reads
     the real layers from the file. The export writer is IFC 2x3,
     so the modal says "IFC 2x3", not Stitch's "IFC 4". --- */
  function landModalHost() {
    var host = null;
    try {
      host = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('modal-root') : null;
    } catch (e) { host = null; }
    if (!host) host = (typeof document !== 'undefined') ? document.body : null;
    return host;
  }
  function openLandModal(html) {
    var host = landModalHost();
    if (!host) return null;
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    var modal = document.createElement('div');
    modal.className = 'modal a2s-land-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = html;
    overlay.appendChild(modal);
    host.appendChild(overlay);
    var done = false;
    function close() {
      if (done) return;
      done = true;
      try { document.removeEventListener('keydown', onKey); } catch (e) { /* no-op */ }
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }
    function onKey(ev) { if (ev && ev.key === 'Escape') close(); }
    try { document.addEventListener('keydown', onKey); } catch (e) { /* no-op */ }
    overlay.addEventListener('click', function (ev) { if (ev.target === overlay) close(); });
    modal.querySelectorAll('[data-land-close]').forEach(function (b) { b.addEventListener('click', close); });
    return { overlay: overlay, modal: modal, close: close };
  }
  function landModalHead(title, sub) {
    return '<header class="a2s-land-modal-head"><div><h2>' + esc(title) + '</h2>' +
      '<p class="a2s-muted">' + esc(sub) + '</p></div>' +
      '<button type="button" data-land-close aria-label="Close dialog" class="a2s-land-modal-x"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></header>';
  }
  function openUploadModal(ctx) {
    var opened = openLandModal(
      landModalHead('Upload DXF / DWG Plan', 'Your file stays on this device — parsed directly in your browser.') +
      '<div class="a2s-land-modal-body">' +
      '<label class="a2s-land-drop"><span class="material-symbols-outlined" aria-hidden="true">upload_file</span>' +
      '<span class="a2s-land-drop-title" data-land-file-name>Drop .dxf or .dwg file here</span>' +
      '<span class="a2s-muted">ASCII DXF (R12–R2018) or DWG up to 50 MB</span>' +
      '<input type="file" accept=".dxf,.dwg" data-land-file></label>' +
      '<p class="a2s-muted">Pick the wall layer in the next step — the new-project wizard reads the layers from your file.</p>' +
      '</div>' +
      '<footer class="a2s-land-modal-foot">' +
      '<button type="button" data-land-close class="btn btn-secondary">Cancel</button>' +
      '<button type="button" data-land-generate class="btn btn-primary">Generate Structural Layout</button>' +
      '</footer>');
    if (!opened) return;
    var chosen = null;
    var fileInput = opened.modal.querySelector('[data-land-file]');
    var fileName = opened.modal.querySelector('[data-land-file-name]');
    if (fileInput) fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) {
        chosen = fileInput.files[0];
        if (fileName) fileName.textContent = chosen.name + ' — Generate will start with this file.';
      }
    });
    var genBtn = opened.modal.querySelector('[data-land-generate]');
    if (genBtn) genBtn.addEventListener('click', function () {
      // The file rides to the wizard on A2S.pendingUploadFile and
      // the wizard consumes it as floor 0's file (its own parse +
      // cleanup path); with no file the wizard is simply opened.
      if (chosen) A2S.pendingUploadFile = chosen;
      opened.close();
      if (ctx && ctx.navigate) ctx.navigate('#/app/new');
    });
  }
  function openExportModal(ctx) {
    var opened = openLandModal(
      landModalHead('Export to ProtaStructure', 'Select BIM, CAD, and detailing deliverables for your project.') +
      '<div class="a2s-land-modal-body">' +
      '<p class="a2s-muted">Generated from the flagship example — it opens as your project first, then each format downloads.</p>' +
      '<label class="a2s-land-export-row"><span><span class="a2s-land-export-name">IFC 2x3 Structural Model (.ifc)</span>' +
      '<span class="a2s-muted">Columns, beams, slabs, footings &amp; stairs per storey</span></span>' +
      '<input type="checkbox" data-land-format="ifc" checked></label>' +
      '<label class="a2s-land-export-row"><span><span class="a2s-land-export-name">Prota-Friendly DXF (.dxf)</span>' +
      '<span class="a2s-muted">Axes through column centres, closed rectangles on one layer</span></span>' +
      '<input type="checkbox" data-land-format="prota" checked></label>' +
      '<label class="a2s-land-export-row"><span><span class="a2s-land-export-name">SAF Analytical Exchange + BBS (.saf / .csv)</span>' +
      '<span class="a2s-muted">Re-analyse in ProtaStructure + Bar Bending Schedule</span></span>' +
      '<input type="checkbox" data-land-format="saf" checked></label>' +
      '<p class="a2s-land-status" data-land-export-status></p>' +
      '</div>' +
      '<footer class="a2s-land-modal-foot">' +
      '<button type="button" data-land-close class="btn btn-secondary">Close</button>' +
      '<button type="button" data-land-download class="btn btn-primary">Download Export Bundle</button>' +
      '</footer>');
    if (!opened) return;
    var dlBtn = opened.modal.querySelector('[data-land-download]');
    var statusEl = opened.modal.querySelector('[data-land-export-status]');
    if (dlBtn) dlBtn.addEventListener('click', function () {
      var kinds = [];
      opened.modal.querySelectorAll('[data-land-format]').forEach(function (cb) { if (cb.checked) kinds.push(cb.getAttribute('data-land-format')); });
      if (!kinds.length) { if (ctx && ctx.toast) ctx.toast('Tick at least one format first.'); return; }
      dlBtn.disabled = true;
      if (statusEl) statusEl.textContent = 'Opening the flagship…';
      var openedFlag = openExampleOnce(ctx.store, FLAGSHIP_ID);
      if (!openedFlag) {
        dlBtn.disabled = false;
        if (statusEl) statusEl.textContent = '';
        if (ctx && ctx.toast) ctx.toast('Could not open the flagship to export.', 'error');
        return;
      }
      if (A2S.viewsApp && typeof A2S.viewsApp.exportBundle === 'function') {
        A2S.viewsApp.exportBundle(openedFlag.id, kinds, ctx, dlBtn, statusEl);
      } else {
        // The export wrapper did not load: fall back to the Export
        // page, where the same downloads live.
        if (statusEl) statusEl.textContent = '';
        dlBtn.disabled = false;
        if (ctx && ctx.navigate) ctx.navigate('#/app/project/' + openedFlag.id + '/export');
      }
    });
  }
  function wireLandModals(rootEl, ctx, flagship) {
    if (!rootEl || !rootEl.querySelector) return;
    var upBtn = rootEl.querySelector('[data-land-upload]');
    if (upBtn) upBtn.addEventListener('click', function () { openUploadModal(ctx); });
    var exBtn = rootEl.querySelector('[data-land-export]');
    if (exBtn) exBtn.addEventListener('click', function () { openExportModal(ctx); });
  }
  function wirePreviewCard(rootEl, ctx, flagship) {
    // Minimal roots (the flagship suite's stub) have no querySelector
    // — the card markup still renders; only the wiring is skipped.
    if (!rootEl || !rootEl.querySelector) return;
    var layouts = flagship ? flagshipLayouts(flagship) : null;
    var floors = (flagship && flagship.storeys) || [];
    var currentFloor = 0;
    var view = '2d';
    // The 2D plan: the flagship's own floor layout, real room names,
    // never the word "Unlabelled" (hideUnlabelledNames — the name is
    // not invented; a room with no name in the drawing draws no
    // label text). The storey tabs re-render the plan for that
    // floor; the stats strip stays the whole-project totals.
    var planSvg = rootEl.querySelector('[data-m-preview-plan]');
    function renderFloor(fi) {
      if (!planSvg || !A2S.planview || !A2S.planview.renderPlan) return;
      if (!layouts || !layouts[fi] || !floors[fi]) return;
      try {
        A2S.planview.renderPlan(planSvg, floors[fi], layouts[fi], { interactive: false, controls: false, height: 220, hideUnlabelledNames: true });
      } catch (e) { /* plan stays a plain placeholder */ }
    }
    renderFloor(0);
    var btn2d = rootEl.querySelector('[data-m-preview-2d]');
    var btn3d = rootEl.querySelector('[data-m-preview-3d]');
    var frameBox = rootEl.querySelector('[data-m-preview-frame]');
    function show2d() {
      view = '2d';
      if (frameBox) frameBox.setAttribute('hidden', '');
      if (planSvg) planSvg.removeAttribute('hidden');
      if (btn2d) btn2d.setAttribute('aria-pressed', 'true');
      if (btn3d) btn3d.setAttribute('aria-pressed', 'false');
    }
    function setActiveTab(fi) {
      rootEl.querySelectorAll('[data-land-floor]').forEach(function (tab) {
        var on = Number(tab.getAttribute('data-land-floor')) === fi;
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        var cls = (tab.className || '').replace(/\s*a2s-land-tab-active/g, '');
        tab.className = on ? (cls + ' a2s-land-tab-active').replace(/^\s+/, '') : cls;
      });
    }
    rootEl.querySelectorAll('[data-land-floor]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        var fi = Number(tab.getAttribute('data-land-floor'));
        if (isNaN(fi) || !floors[fi]) return;
        currentFloor = fi;
        setActiveTab(fi);
        // A storey is a plan concept: switching floors shows the
        // 2D plan for that floor (the 3D frame is whole-project).
        show2d();
        renderFloor(fi);
      });
    });
    if (btn2d && btn3d && frameBox) {
      btn2d.addEventListener('click', function () { show2d(); renderFloor(currentFloor); });
      btn3d.addEventListener('click', function () {
        // The 3D isometric frame of the whole flagship (same
        // renderer as the Frame view, toolbar off). A failed render
        // leaves the 2D plan in place — never a blank card.
        var ok = false;
        try {
          if (A2S.frame3d && A2S.frame3d.renderFrame) {
            var lays = flagshipLayouts(flagship);
            if (lays) {
              if (planSvg) planSvg.setAttribute('hidden', '');
              frameBox.removeAttribute('hidden');
              A2S.frame3d.renderFrame(frameBox, flagship, lays, { toolbar: false, height: 220 });
              ok = true;
            }
          }
        } catch (e) { ok = false; }
        if (!ok) {
          frameBox.setAttribute('hidden', '');
          if (planSvg) planSvg.removeAttribute('hidden');
          if (ctx && ctx.toast) ctx.toast('The 3D frame could not be drawn — showing the 2D plan.', 'error');
          return;
        }
        btn2d.setAttribute('aria-pressed', 'false');
        btn3d.setAttribute('aria-pressed', 'true');
        view = '3d';
      });
    }
    var traceBtn = rootEl.querySelector('[data-m-preview-trace]');
    if (traceBtn) traceBtn.addEventListener('click', function () { openBeamTraceModal(flagship, ctx); });
  }

  /* Worker 7 (landing retouch, 1 Jan 2027): statRow is gone —
     the Stitch stats strip (previewCardHtml) and the before/after
     cells render the same figures from the engine directly. */

  /* --- React Bits landing effects, adapted to vanilla JS/CSS ---
     (Stage 3 Item 3; owner approved 31 Dec 2026 ~23:50 WAT.)
     Sources (free library only, MIT + Commons Clause — no React, no
     GSAP, no dependency; the site stays vanilla):
     (a) SplitText rise — DavidHDev/react-bits,
         src/content/TextAnimations/SplitText/SplitText.jsx
         (default 'rise': {opacity: 0, y: 40} -> {opacity: 1, y: 0},
         staggered per word; prefers-reduced-motion respected).
     (b) ScrollReveal rise — DavidHDev/react-bits,
         src/content/TextAnimations/ScrollReveal/ScrollReveal.jsx
         and src/content/TextAnimations/ScrollReveal/ScrollReveal.css
         (easeOut translateY + opacity as pieces enter view).
     (c) StarBorder sweep — DavidHDev/react-bits,
         src/content/Animations/StarBorder/StarBorder.jsx
         and src/content/Animations/StarBorder/StarBorder.css
         (a light sweeping the button).
     (d) SpotlightCard glow — DavidHDev/react-bits,
         src/content/Components/SpotlightCard/SpotlightCard.jsx
         and src/content/Components/SpotlightCard/SpotlightCard.css
         (cursor-following radial light + border glow; light theme).
     Landing (+ lightly dashboard / how-it-works) ONLY —
     never in the CAD workspace. The split words are plain markup:
     the hidden state lives in CSS under .a2s-anim (added by
     A2S.publicEffects.run 60 ms after render), so with JS off the
     headline reads in full. */
  var HERO_HEADLINE = 'Turn an architectural plan into a structural design';
  /* Worker 7 (landing retouch, 1 Jan 2027, C4): the old 45 ms
     stagger + 200 ms rise finished in ~0.5 s — during page load,
     before first paint — so the live check saw the headline already
     fully visible. 90 ms stagger + the 400 ms rise in css/main.css
     plays for ~1 s AFTER paint (the .a2s-anim gate in
     A2S.publicEffects.run), long enough to be seen, still restrained
     (transform/opacity only). */
  function splitHeadlineHtml(text) {
    return String(text).split(' ').map(function (w, i) {
      return '<span class="a2s-split-word" style="--a2s-d:' + (i * 90) + 'ms">' + esc(w) + '</span>';
    }).join(' ');
  }
  function a2sHasCls(el, cls) { return (' ' + (el.className || '') + ' ').indexOf(' ' + cls + ' ') !== -1; }
  function a2sAddCls(el, cls) { if (!a2sHasCls(el, cls)) el.className = ((el.className || '') + ' ' + cls).replace(/^\s+/, ''); }
  A2S.publicEffects = {
    /* Worker 8 (follow-up round, 1 Jan 2027, C4/N1) — HERO
       VISIBILITY GUARANTEE. The N1 failure was a single point of
       failure: the hero copy is opacity zero under .a2s-anim until
       one observer delivery adds .a2s-in, and there was no
       recovery if that delivery never came (the hero stayed blank
       at 162 px after reload + waiting, DOM present). These two
       timers are the recovery, and they are timers — not geometry
       checks — so they fire identically at every width:
       HERO_FORCE_MS forces the hero section's reveals (and the
       split words, via .a2s-split-done) to their final state just
       after the word reveal should have finished; ALL_FORCE_MS
       forces every reveal on the page, so no section can ever be
       left hidden by a missed delivery. On a normal load both are
       no-ops (the observer has already revealed everything). */
    HERO_FORCE_MS: 1200,
    ALL_FORCE_MS: 4000,
    /* Wire scroll reveals + dashboard card spotlights inside root.
       Idempotent (elements are marked data-a2s-wired / data-a2s-spot);
       safe to call once per route render and again from the router.
       No IntersectionObserver, or reduced motion: everything is shown
       at once — content is never left hidden.
       Worker 7 (landing retouch, 1 Jan 2027, C4): the hidden states
       (.a2s-split-word, .a2s-reveal) are gated on .a2s-anim in
       css/main.css, and that class is added 60 ms AFTER render —
       after first paint — so the animations play visibly instead of
       running during load and being over before the page is seen
       (the diagnosed cause of C4, with the too-fast 200 ms / 45 ms
       timing and the near-invisible red-on-red CTA sweep). Without
       the class everything stays fully visible.
       Worker 8 (follow-up round, 1 Jan 2027, C4/N1): the observer
       fires sooner (a lower threshold and no bottom cut — the old
       threshold was a fraction of each target's area, so the tall
       hero copy at a narrow width needed a large visible slice to
       cross it) and the fallback timers above guarantee the hero
       can never be left blank. */
    run: function (root) {
      if (!root || !root.querySelectorAll) return;
      // (a2s-anim gate — see the comment above.) The stub has no
      // classList; className strings throughout, like a2sAddCls.
      if (typeof setTimeout === 'function') {
        setTimeout(function () { a2sAddCls(root, 'a2s-anim'); }, 60);
      } else {
        a2sAddCls(root, 'a2s-anim');
      }
      // Worker 8 (follow-up round, 1 Jan 2027, C4/N1) — the
      // visibility guarantee (see HERO_FORCE_MS above). Once per
      // root: run() is called twice per render (route + router),
      // so the timers are scheduled a single time.
      if (typeof setTimeout === 'function' && root.getAttribute && root.getAttribute('data-a2s-fallback') === null) {
        if (root.setAttribute) root.setAttribute('data-a2s-fallback', '1');
        setTimeout(function () {
          a2sAddCls(root, 'a2s-anim');
          a2sAddCls(root, 'a2s-split-done');
          var hero = root.querySelector ? root.querySelector('.a2s-land-hero') : null;
          var scope = hero || null;
          if (scope && scope.querySelectorAll) {
            scope.querySelectorAll('.a2s-reveal').forEach(function (el) { a2sAddCls(el, 'a2s-in'); });
          }
        }, A2S.publicEffects.HERO_FORCE_MS);
        setTimeout(function () {
          a2sAddCls(root, 'a2s-anim');
          root.querySelectorAll('.a2s-reveal').forEach(function (el) { a2sAddCls(el, 'a2s-in'); });
        }, A2S.publicEffects.ALL_FORCE_MS);
      }
      var reduce = false;
      try {
        reduce = typeof window !== 'undefined' && window.matchMedia &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch (e) { reduce = false; }
      var targets = root.querySelectorAll('.a2s-reveal');
      if (reduce || typeof IntersectionObserver === 'undefined') {
        targets.forEach(function (el) { a2sAddCls(el, 'a2s-in'); });
      } else {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { a2sAddCls(en.target, 'a2s-in'); io.unobserve(en.target); }
          });
        }, { threshold: 0.05, rootMargin: '0px' });
        targets.forEach(function (el) {
          if (el.getAttribute && el.getAttribute('data-a2s-wired') !== null) return;
          if (el.setAttribute) el.setAttribute('data-a2s-wired', '1');
          io.observe(el);
        });
      }
      // (d) SpotlightCard: the radial glow follows the cursor; the
      // CSS vars default to the card centre, so a card never shows a
      // glow in the wrong place before the first move. Dashboard
      // project cards AND the landing cards (.a2s-land-card) — the
      // live check found landing cards had no lift or glow at all,
      // because the old selector only matched dashboard cards.
      var cards = root.querySelectorAll('article.a2s-card[data-project], .a2s-land-card');
      cards.forEach(function (card) {
        if (card.getAttribute && card.getAttribute('data-a2s-spot') !== null) return;
        if (card.setAttribute) card.setAttribute('data-a2s-spot', '1');
        if (!card.addEventListener) return;
        card.addEventListener('mousemove', function (ev) {
          if (!card.style || !card.style.setProperty || !card.getBoundingClientRect) return;
          var r = card.getBoundingClientRect();
          if (!r) return;
          card.style.setProperty('--a2s-mx', (ev.clientX - r.left) + 'px');
          card.style.setProperty('--a2s-my', (ev.clientY - r.top) + 'px');
        });
      });
    }
  };

  /* ---------------- Landing ----------------
     Worker 7 (landing retouch, 1 Jan 2027, D1/D2): rebuilt screen-
     by-screen from stitch-exports/full/
     stitch_arch2struct_web_app_redesign/landing_page_desktop/
     code.html (landing_page_mobile/code.html for the 390px layout)
     — same structure, classes, icons, dimensions, spacing, colours
     and fonts, with REAL engine figures substituted and the owner's
     decisions applied: no Examples (route/nav/link removed), no
     sign-in, no Pricing/Changelog pages, no EC2/ACI claims (the
     engine is BS 8110-only, H4). The hero is the SPLIT CAD PREVIEW
     HERO (copy + flagship card side by side); the card is the
     flagship example (previewCardHtml); the stages are STAGE 01–04
     with the defaults table and the flagship ground-floor
     before/after process demo; the footer is the shell sitemap
     footer in index.html. */
  A2S.routes[''] = function (rootEl, ctx) {
    var flagship = findFlagship();
    var flagFig = flagship ? computeFigures(flagship) : null;
    var prefs = prefsFor(flagship);
    var stages = [
      { n: 'STAGE 01', icon: 'upload_file', title: 'Upload & clean DXF', body: 'Pick the wall layer and verify room labels. Duplicates, gaps, and stray CAD lines are cleaned automatically.', delay: 0 },
      { n: 'STAGE 02', icon: 'grid_on', title: 'Review proposal', body: 'Columns snap to wall intersections—never mid-room. Drag, add, or delete columns and inspect multi-storey continuity.', delay: 60 },
      { n: 'STAGE 03', icon: 'fact_check', title: 'Design & check', body: 'Run loads takedown, beam, column, slab, footing, stair, and roof checks to BS 8110 with full formula traces.', delay: 120 },
      { n: 'STAGE 04', icon: 'file_export', title: 'Export & detail', body: 'Download IFC, Prota-friendly DXF, SAF, detailing sheets, and a complete bar bending schedule (BBS).', delay: 180 }
    ];
    var stageCards = stages.map(function (s) {
      return '<article class="a2s-land-card a2s-reveal" style="--a2s-rd:' + s.delay + 'ms">' +
        '<div class="a2s-land-stage-top"><span class="a2s-land-mono">' + esc(s.n) + '</span>' +
        '<span class="material-symbols-outlined" aria-hidden="true">' + s.icon + '</span></div>' +
        '<h3>' + esc(s.title) + '</h3><p>' + esc(s.body) + '</p></article>';
    }).join('');
    var whatYouGet = [
      'Column and beam proposals placed on wall lines and corners — never in the middle of a sitting room.',
      'Multi-storey continuity: columns that continue, start on a beam, or stop below are shown and explained.',
      'Preliminary member sizes to BS 8110 (225×225 mm columns, 225×450 mm beams) — clearly marked preliminary until the analysis runs.',
      'Full design and analysis: loads, beams, columns, slabs, footings, stairs and roof to BS 8110, with pass/fail per member and every calculation shown.',
      'Detailing sheets and a bar bending schedule, with the steel drawn and every bar marked.',
      '2D plan and isometric 3D frame views of the whole structure.',
      'IFC, DXF and SAF exports for ProtaStructure, plus a review report with every warning.'
    ].map(function (item, i) {
      return '<li' + (i === 6 ? ' class="a2s-land-wyg-wide"' : '') + '><span class="material-symbols-outlined" aria-hidden="true">check_circle</span><span>' + esc(item) + '</span></li>';
    }).join('');
    // Before/after: a PROCESS demonstration (before/after the
    // design), not an example project — it stays (owner decision).
    // Every figure is the flagship's own engine output, ground
    // floor only (H8, 1 Jan 2027): the six other samples were
    // deleted by owner decision, so the demo now shows the
    // flagship's ground floor — one floor in, one floor out —
    // instead of the deleted bungalow.
    var beforeAfter = '';
    if (flagship && flagFig && flagFig.perFloor && flagFig.perFloor[0]) {
      var demo = flagship;
      var dFloor = flagFig.perFloor[0];
      var ground = (demo.storeys && demo.storeys[0]) || { walls: [], rooms: [] };
      var dwalls = (ground.walls || []).length;
      var drooms = (ground.rooms || []).map(function (r) { return esc(r.name || 'Unlabelled'); }).join(', ');
      beforeAfter = '<div class="a2s-land-card a2s-reveal" style="--a2s-rd:0ms">' +
        '<div class="a2s-land-ba-head"><div><span class="a2s-land-mono">BEFORE / AFTER · ' + esc((demo.name || 'sample project').toUpperCase()) + ' · GROUND FLOOR</span>' +
        '<h3>' + esc(dwalls) + ' wall segments in -&gt; ' + esc(dFloor.columns) + ' columns, ' + esc(dFloor.beams) + ' beams out</h3></div>' +
        '<span class="a2s-land-badge"><span class="material-symbols-outlined" aria-hidden="true">check_circle</span>' + esc(dFloor.warnings) + ' Warnings</span></div>' +
        '<div class="a2s-land-ba-cells">' +
        '<div><span class="a2s-land-mono-lg">' + esc(dwalls) + '</span><span class="a2s-land-stat-label">Wall segments</span></div>' +
        '<div><span class="a2s-land-mono-lg">' + esc(dFloor.columns) + '</span><span class="a2s-land-stat-label">Columns proposed</span></div>' +
        '<div><span class="a2s-land-mono-lg">' + esc(dFloor.beams) + '</span><span class="a2s-land-stat-label">Beam spans</span></div>' +
        '<div><span class="a2s-land-mono-lg">' + esc(dFloor.longestSpan.toFixed(1)) + ' m</span><span class="a2s-land-stat-label">Longest span</span></div>' +
        '</div>' +
        '<p class="a2s-land-ba-rooms">Rooms (' + esc((ground.rooms || []).length) + '): ' + drooms + '.</p>' +
        '</div>';
    } else {
      beforeAfter = '<p class="empty-note">Sample project data did not load.</p>';
    }
    var colSize = (prefs.colSize || [225, 225]);
    var beamSize = (prefs.beamSize || [225, 450]);

    rootEl.innerHTML =
      '<div class="a2s-land">' +
      '<section class="a2s-land-hero">' +
      '<div class="a2s-land-wrap a2s-land-hero-grid">' +
        '<div class="a2s-land-hero-copy a2s-reveal" style="--a2s-rd:0ms">' +
        '<div class="a2s-land-badges">' +
          '<span class="a2s-land-badge"><span class="material-symbols-outlined" aria-hidden="true">verified</span><span>BS 8110 · ProtaStructure Ready</span></span>' +
          '<span class="a2s-land-mono">DXF / DWG · Browser-local</span>' +
        '</div>' +
        '<h1 class="a2s-split">' + splitHeadlineHtml(HERO_HEADLINE) + '</h1>' +
        '<p class="a2s-land-lead">Upload a DXF floor plan. Arch2Struct proposes columns and beams on your walls, designs and checks every member, draws the detail sheets, and exports a ProtaStructure-ready file — in minutes, not days.</p>' +
        '<div class="hero-cta">' +
          '<button type="button" class="btn btn-primary" data-land-upload><span class="material-symbols-outlined" aria-hidden="true">upload_file</span><span>Upload a DXF plan</span></button>' +
          '<button type="button" class="btn btn-secondary" data-land-export><span class="material-symbols-outlined" aria-hidden="true">file_export</span><span>Preview Export</span></button>' +
        '</div>' +
        '<div class="a2s-land-hint"><p>No account or sign-in — open the app and start.</p></div>' +
        '</div>' +
        '<div class="a2s-land-hero-card">' + previewCardHtml(flagship) + '</div>' +
      '</div>' +
      '</section>' +

      '<section class="a2s-land-how">' +
      '<div class="a2s-land-wrap a2s-land-stack">' +
        '<div class="a2s-land-sec-head a2s-reveal" style="--a2s-rd:0ms">' +
        '<div><h2>From architectural DXF to ProtaStructure</h2>' +
        '<p>Every stage keeps the engineer in control. Preliminary sizes are clearly marked until loads takedown and BS 8110 checks complete.</p></div>' +
        '<a href="#/faq"><span>Read the standards &amp; FAQ</span><span class="material-symbols-outlined" aria-hidden="true">arrow_forward</span></a>' +
        '</div>' +
        '<div class="a2s-land-stages">' + stageCards + '</div>' +
        '<div class="a2s-land-card a2s-reveal" style="--a2s-rd:0ms">' +
        '<div class="a2s-land-wyg-head"><h3>What you get</h3><span class="a2s-land-mono">COMPUTED FROM CLEANED WALLS</span></div>' +
        '<ul class="a2s-land-wyg">' + whatYouGet + '</ul>' +
        '</div>' +
        '<div class="a2s-land-ba-grid">' + beforeAfter +
        '<div class="a2s-land-card a2s-reveal a2s-land-standards" style="--a2s-rd:60ms">' +
        '<table><thead><tr><th scope="col">Default Standard</th><th scope="col">Value (BS 8110)</th></tr></thead><tbody>' +
        '<tr><td>Span range</td><td class="a2s-land-mono-md">' + esc((prefs.minSpan || 2.5).toFixed(1)) + ' m – ' + esc((prefs.maxSpan || 6.0).toFixed(1)) + ' m</td></tr>' +
        '<tr><td>Preliminary column</td><td class="a2s-land-mono-md">' + esc(colSize[0]) + ' × ' + esc(colSize[1]) + ' mm</td></tr>' +
        '<tr><td>Preliminary beam</td><td class="a2s-land-mono-md">' + esc(beamSize[0]) + ' × ' + esc(beamSize[1]) + ' mm</td></tr>' +
        '<tr><td>Design code</td><td class="a2s-land-mono-md">' + esc(prefs.code || 'BS 8110') + ' (Nigeria)</td></tr>' +
        '</tbody></table>' +
        '</div>' +
        '</div>' +
        '<aside class="a2s-land-guardrail a2s-reveal" style="--a2s-rd:0ms">' +
        '<span class="material-symbols-outlined" aria-hidden="true">engineering</span>' +
        '<div><h3>What Arch2Struct does not do — stated plainly.</h3>' +
        '<p>Arch2Struct runs the analysis and design itself — loads, beams, columns, slabs, footings, stairs, roof, detailing sheets and reports, with every check shown and every number traceable to its input and clause. It does not stamp a design or replace the engineer: every proposal must be reviewed by a qualified engineer before use. Input is DXF or DWG — no PDF, image or hand-sketch import.</p></div>' +
        '</aside>' +
      '</div>' +
      '</section>' +
      '</div>';

    wireOpenExampleButtons(rootEl, ctx);
    wirePreviewCard(rootEl, ctx, flagship);
    wireLandModals(rootEl, ctx, flagship);
    A2S.publicEffects.run(rootEl);
  };

  /* ---------------- How it works ---------------- */
  A2S.routes['how'] = function (rootEl, ctx) {
    // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the How page
    // retouched against Stitch how_it_works_examples (desktop +
    // mobile): the 6-STAGE WORKFLOW as numbered stage cards and the
    // multi-storey continuity as three cards. The Examples half of
    // that Stitch screen is NOT rebuilt (owner removed Examples,
    // 1 Jan ~07:17 WAT). Stitch copy corrected where it conflicts
    // with verified fact: stage 05 is BS 8110 only (no EC2 — H4,
    // the engine is BS 8110-only) and stage 06 downloads IFC2x3
    // (not Stitch's "IFC 4" — the writer is IFC2x3).
    rootEl.innerHTML =
      '<p class="a2s-kicker">6-Stage Workflow</p>' +
      '<h1>How Arch2Struct works</h1>' +
      '<p class="lead">Six transparent stages from an architectural DXF or DWG to a ProtaStructure-ready structural model. The engine proposes; you review and decide.</p>' +

      '<div class="a2s-how-grid">' +
        '<article class="a2s-how-card a2s-reveal"><span class="a2s-how-num">01 · Parse DXF</span><h3>Upload your DXF / DWG</h3><p>Reads ASCII DXF (R12–R2018) LINE, LWPOLYLINE, POLYLINE, and TEXT entities. Units read from INSUNITS (mm to m).</p></article>' +
        '<article class="a2s-how-card a2s-reveal"><span class="a2s-how-num">02 · Room Weights</span><h3>Review walls &amp; rooms</h3><p>Verify wall layers and room importance (High / Medium / Low) before generation so columns never land mid-room.</p></article>' +
        '<article class="a2s-how-card a2s-reveal"><span class="a2s-how-num">03 · Framing Engine</span><h3>Generate proposal</h3><p>Places columns at wall intersections and corners, joining beams within 2.5 m – 6.0 m BS 8110 span guidance.</p></article>' +
        '<article class="a2s-how-card a2s-reveal"><span class="a2s-how-num">04 · Continuity</span><h3>Review &amp; adjust</h3><p>Drag columns along walls, add or delete members, and inspect multi-storey continuity and span warnings.</p></article>' +
        '<article class="a2s-how-card a2s-reveal"><span class="a2s-how-num">05 · BS 8110</span><h3>Design &amp; analysis</h3><p>Loads takedown plus beam, column, slab, footing, stair, and roof design with every clause and formula shown.</p></article>' +
        '<article class="a2s-how-card a2s-reveal"><span class="a2s-how-num">06 · Interoperability</span><h3>Export to ProtaStructure</h3><p>Download IFC2x3, SAF analytical exchange, Prota-friendly DXF, detailing sheets, and bar bending schedules.</p></article>' +
      '</div>' +

      '<h2>Multi-storey continuity</h2>' +
      '<div class="a2s-how-grid">' +
        '<article class="a2s-how-card a2s-reveal"><h3>Continuing Column</h3><p>Upper-floor column aligned directly over a column below. Transfers axial load continuously to foundation.</p></article>' +
        '<article class="a2s-how-card a2s-reveal"><h3>Starts on Transfer Beam</h3><p>Upper column with no column below, supported by a beam passing underneath. Explicitly labelled, never hidden.</p></article>' +
        '<article class="a2s-how-card a2s-reveal"><h3>Stops Below (Ghost)</h3><p>Lower column that terminates below an upper floor. Shown as a labelled ghost and excluded from upper IFC export.</p></article>' +
      '</div>' +

      '<h2>Preliminary sizes</h2>' +
      '<div class="callout"><strong>All sizes are preliminary until the analysis runs.</strong>' +
      '<p>Standard proposal: 225×225 mm columns, 225×450 mm beams, design code BS 8110 (Nigeria). ' +
      'Span/depth guidance only — cantilever 7, simply supported 20, continuous 26. ' +
      'These are starting sizes for a proposal, not a design. The analysis phase designs and checks every member to BS 8110 and shows pass/fail per member — run it from the top bar (Run analysis, next to Export).</p></div>' +

      '<h2>Standards used</h2>' +
      '<div class="table-wrap"><table>' +
      '<thead><tr><th>Setting</th><th>Standard</th><th>Source</th></tr></thead><tbody>' +
      '<tr><td>Maximum span</td><td>6.0 m</td><td>BS 8110</td></tr>' +
      '<tr><td>Minimum span</td><td>2.5 m</td><td>BS 8110</td></tr>' +
      '<tr><td>Column size</td><td>225 × 225 mm</td><td>BS 8110</td></tr>' +
      '<tr><td>Beam size</td><td>225 × 450 mm</td><td>BS 8110</td></tr>' +
      '<tr><td>Design code</td><td>BS 8110 (Nigeria)</td><td>—</td></tr>' +
      '</tbody></table></div>';
      // Worker 7 (landing retouch, 1 Jan 2027, §3.2): the "What
      // Arch2Struct does not do" callout lives on the landing page
      // only — removed from How (and FAQ) as a repeated verbatim
      // callout.

    A2S.publicEffects.run(rootEl);
  };

  /* Worker 7 (landing retouch, 1 Jan 2027): the /examples ROUTE
     is REMOVED (owner decision 1 Jan ~07:17 WAT — he overrides
     Stitch here). A visit to #/examples now falls through to the
     router's "Page not found". The flagship example lives on the
     landing page's flagship card instead. H8 (1 Jan 2027, owner
     decision): the six non-flagship samples were then DELETED from
     the EXAMPLES data entirely — the Dashboard grid, the wizard's
     sample button (now "Try the flagship example") and the engine
     suites all read the flagship only. The before/after process
     demo now shows the flagship's ground floor (one floor in, one
     floor out) instead of the deleted bungalow.
     storeyBadge + thumbLayout went with the route (only it used
     them). The future-examples rule is recorded in the build log:
     any example added later must be a DIFFERENT building type, not
     another 2-storey.

  /* ---------------- FAQ ---------------- */
  A2S.routes['faq'] = function (rootEl, ctx) {
    // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the FAQ
    // retouched against Stitch docs_faq_changelog (desktop +
    // mobile): a REFERENCE TOPICS section (BS 8110 checks table,
    // DXF/DWG layer rules, ProtaStructure export routes) above the
    // questions, plus the "View B14 Trace" button opening the REAL
    // flagship B14 trace. Stitch's Eurocode 2 / ACI 318 section is
    // NOT copied (H4 — the engine is BS 8110-only; the Stitch claim
    // that projects can switch codes is false for this app), and
    // Stitch's "What Arch2Struct does not do" callout stays on the
    // landing only (Worker 7, §3.2). The checks table below uses
    // the ENGINE's own formulas, verified against js/design.js:
    // K ≤ 0.156 (KPRIME, BS 8110 3.4.4.4), shear
    // v ≤ min(0.8√fcu, 5.0) MPa (3.4.5.2), and the column axial
    // capacity N = 0.4·fcu·Ac + 0.8·fy·Asc (3.8.4) — Stitch's
    // "0.75·Asc·fy" is wrong against the engine and is NOT copied.
    // The steel design-stress question (0.95 vs 0.87) is open and
    // untouched: no 0.95/0.87 factor appears in this table.
    rootEl.innerHTML =
      '<p class="a2s-kicker">Frequently Asked Questions &amp; Standards</p>' +
      '<h1>Frequently asked questions</h1>' +
      '<p class="lead">DXF/DWG input rules, BS 8110-1:1997 member checks, ProtaStructure IFC/SAF/DXF export routes, and local-only browser storage — every detail stated plainly.</p>' +

      '<h2>Reference topics</h2>' +
      '<div class="a2s-how-grid">' +
        '<article class="a2s-how-card a2s-reveal"><h3>BS 8110-1:1997 Structural Checks</h3>' +
        '<p>Arch2Struct applies partial safety factors γ<sub>m</sub> = 1.50 for concrete and γ<sub>m</sub> = 1.15 for reinforcing steel (BS 8110 Amendment 3), with ultimate load combination 1.4G<sub>k</sub> + 1.6Q<sub>k</sub> (or 1.2G<sub>k</sub> + 1.2Q<sub>k</sub> + 1.2W<sub>k</sub> when lateral wind is active).</p>' +
        '<div class="table-wrap"><table><thead><tr><th>Check</th><th>Clause</th><th>Governing formula</th><th>Limit</th></tr></thead><tbody>' +
        '<tr><td>Beam Flexure</td><td>Cl. 3.4.4.4</td><td>K = M / (f<sub>cu</sub>·b·d²)</td><td>K ≤ 0.156</td></tr>' +
        '<tr><td>Beam Shear</td><td>Cl. 3.4.5.2</td><td>v = V / (b<sub>v</sub>·d)</td><td>v ≤ min(0.8√f<sub>cu</sub>, 5.0) MPa</td></tr>' +
        '<tr><td>Deflection</td><td>Cl. 3.4.6.3</td><td>L/d ≤ basic × M.F.</td><td>20 / 26 × M.F.</td></tr>' +
        '<tr><td>Column Axial</td><td>Cl. 3.8.4.3</td><td>N = 0.4f<sub>cu</sub>A<sub>c</sub> + 0.8f<sub>y</sub>A<sub>sc</sub></td><td>0.4% ≤ ρ ≤ 6%</td></tr>' +
        '<tr><td>Pad Footing</td><td>Cl. 3.11.2</td><td>q<sub>net</sub> = N<sub>ser</sub> / (B·L)</td><td>q<sub>net</sub> ≤ q<sub>allow</sub></td></tr>' +
        '</tbody></table></div></article>' +
        '<article class="a2s-how-card a2s-reveal"><h3>DXF / DWG Input &amp; Layer Rules</h3>' +
        '<p>Arch2Struct parses ASCII DXF files (AutoCAD R12 to R2018) and converts DWG files locally in your browser. Parse problems are reported next to the upload with the file name and line number where known — never as a silent empty plan.</p>' +
        '<p><strong>LINE · LWPOLYLINE · POLYLINE:</strong> walls must be axis-aligned lines or polylines (including VERTEX) on the wall layer you pick. INSERT (block) entities are noted but not read.</p>' +
        '<p><strong>TEXT / MTEXT · INSUNITS:</strong> rooms are closed wall loops containing a text label (sitting, dining, bedroom, kitchen, toilet, corridor, hall). Units default to mm converted to metres.</p></article>' +
        '<article class="a2s-how-card a2s-reveal"><h3>ProtaStructure Export Routes</h3>' +
        '<p>Three export routes for ProtaStructure, plus a structural drawing DXF for visual checking. Every download offers both the whole project and one floor on its own.</p>' +
        '<p><strong>1. IFC2x3:</strong> IfcColumn, IfcBeam, slab, footing, stair &amp; roof per storey at exact elevations (ghost columns never exported).</p>' +
        '<p><strong>2. SAF (.xlsx):</strong> analytical model ProtaStructure can re-analyse for final design checks.</p>' +
        '<p><strong>3. Prota DXF:</strong> AXES layer (A, B, C… / 1, 2, 3…) + COLUMNS layer (closed rectangles); plus structural drawing DXF.</p></article>' +
      '</div>' +
      '<p><button type="button" class="btn btn-secondary" data-faq-trace><span class="material-symbols-outlined" aria-hidden="true">calculate</span> View B14 Trace</button> <span class="a2s-muted">Inspect a live worked calculation trace for Beam B14 (flexure, shear, deflection) — computed from the flagship design run, never typed.</span></p>' +

      '<h2>Frequently asked questions</h2>' +

      '<details class="faq"><summary>What DXF format do I need?</summary>' +
      '<p>An ASCII DXF file, AutoCAD R12 to R2018. The parser reads LINE, LWPOLYLINE, POLYLINE (including VERTEX) and TEXT/MTEXT entities, ' +
      'plus the layer names and the INSUNITS unit setting (default: millimetres converted to metres). ' +
      'INSERT (block) entities are noted but not read. Walls must be axis-aligned lines or polylines on the layer you pick; ' +
      'rooms are closed wall loops containing a text label. Parse problems are reported next to the upload with the file name and line number where known — never as a silent empty plan.</p></details>' +

      '<details class="faq"><summary>What does Arch2Struct do — and what does it not do?</summary>' +
      '<p><strong>It does:</strong> propose column and beam positions on your walls, check spans against your limits, show multi-storey continuity, ' +
      'run the loads takedown and design every member to BS 8110 — beams, columns, slabs, footings, stairs and roof — with pass/fail per member and every calculation shown, ' +
      'draw detailing sheets and a bar bending schedule, and export IFC, DXF and SAF files for ProtaStructure, plus a review report.</p>' +
      '<p><strong>It does not:</strong> stamp a design or replace the engineer. Wind and soil bearing are your inputs, never guessed; the seismic note is a note, not a design. ' +
      'Every proposal must be reviewed by a qualified engineer before it is used for anything real.</p></details>' +

      '<details class="faq"><summary>How does the ProtaStructure export work?</summary>' +
      '<p>Three routes. <strong>IFC:</strong> an IFC2x3 file with IfcColumn, IfcBeam, slab, footing, stair and roof members per storey at the correct elevations, ' +
      'rectangular profiles at your chosen sizes, deterministic GlobalIds, and a header comment stating the file is a proposal, not a design. ' +
      'Discontinued (ghost) columns are never exported as IfcColumn entities. ' +
      '<strong>SAF:</strong> an analytical model (.xlsx) ProtaStructure can re-analyse — the route for the design check. ' +
      '<strong>Prota-friendly DXF:</strong> an AXES layer with gridlines through every column centre (labelled A, B, C… / 1, 2, 3…), ' +
      'and a COLUMNS layer with each column as a closed rectangle — beams are not exported as DXF members for Prota import. ' +
      'A third DXF, the structural drawing, shows walls, columns, beams, labels and room names for visual checking.</p></details>' +

      '<details class="faq"><summary>Which code are the sizes based on?</summary>' +
      '<p>BS 8110, the code used in Nigeria. Standard proposal: 225×225 mm columns, 225×450 mm beams, maximum span 6.0 m, minimum span 2.5 m. ' +
      'Span/depth guidance only: cantilever 7, simply supported 20, continuous 26. ' +
      'You may go beyond any standard — the tool warns, naming the standard, but never blocks you. ' +
      'All sizes are preliminary until the analysis runs: the site designs and checks every member to BS 8110 and shows pass/fail per member. Run analysis from the top bar — the Run analysis button sits there, next to Export.</p></details>' +

      '<details class="faq"><summary>Do I need an account?</summary>' +
      '<p>No. There is no account and no sign-in. Open the app and start a project — ' +
      'your projects are stored in your browser (localStorage). Nothing is sent to a server, because there is no server.</p></details>' +

      '<details class="faq"><summary>Can I use it on my phone?</summary>' +
      '<p>Yes. The site is built mobile-first: tap targets are at least 44 px, there is no sideways scroll at 390 px wide, ' +
      'and internal pages get a bottom tab bar. The editor canvas goes full-screen with settings in a bottom sheet.</p></details>';
      // Worker 7 (landing retouch, 1 Jan 2027, §3.2): the "What
      // Arch2Struct does not do" callout lives on the landing page
      // only — removed from FAQ (and How) as a repeated verbatim
      // callout.

    // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — "View B14
    // Trace": the real flagship B14 trace, computed lazily on tap
    // from the live design run (same modal as the landing Inspect
    // link). No trace is invented when the run is unavailable —
    // the modal says so.
    var faqTraceBtn = rootEl.querySelector ? rootEl.querySelector('[data-faq-trace]') : null;
    if (faqTraceBtn) faqTraceBtn.addEventListener('click', function () {
      var flagship = null;
      try { flagship = findFlagship(); } catch (e) { flagship = null; }
      openBeamTraceModal(flagship, ctx, 'B14');
    });
  };

  // Worker 13 (M5, 1 Jan 2027) — harness hook for the bars-text
  // formatter (see barsText above): the suite proves the text for
  // every beam in the design through this, plus the real B30/B14
  // modals through the UI.
  A2S.barsText = barsText;

  // Removal Worker A (1 Jan 2027, §3.1) — the signin/signup
  // redirect routes are gone with sign-in itself: there is no
  // sign-in, no account, and no link anywhere points at
  // #/signin or #/signup any more.
})();
