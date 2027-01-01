/* Arch2Struct v1 — js/views-public.js
   Public routes: landing, how it works, examples, FAQ. No sign-in: the app is open.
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

  function findBungalow() {
    var list = getExamples();
    for (var i = 0; i < list.length; i++) {
      if (/bungalow/i.test(list[i].name || '')) return list[i];
    }
    return list[0] || null;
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

  /* The journey from the owner's drawing to a structural proposal.
     All four stages are live in the product: the design and analysis
     run on the project from the Loads page — loads, beams, columns,
     slabs, footings, stairs, roof, detailing sheets and reports,
     every check shown and every number traceable. Status is words
     ("Done" / "Coming next"), never colour alone. */
  function journeyStagesHtml(flagship) {
    var stages = [
      { name: 'Converted', done: true, note: 'Your DWG was read into walls, rooms and stairs.' },
      { name: 'Cleaned', done: true, note: 'Duplicates, gaps and stray lines removed — see the cleanup report on each floor.' },
      { name: 'Columns & beams', done: true, note: 'Proposed by the layout engine from the cleaned walls — never stored, always computed.' },
      { name: 'Design & analysis', done: true, note: 'Loads, beam/column/slab/footing/stair/roof design, detailing sheets and reports — every check shown, every number traceable. Run it from the project\'s Loads page.' }
    ];
    var items = stages.map(function (s) {
      return '<li class="' + (s.done ? 'stage-done' : 'stage-next') + '"><strong>' + esc(s.name) + ' — ' + (s.done ? 'Done' : 'Coming next') + '</strong><p>' + esc(s.note) + '</p></li>';
    }).join('');
    return '<ol class="steps" aria-label="Journey from your drawing to a structural proposal">' + items + '</ol>';
  }

  function flagshipSectionHtml(flagship) {
    var fig = flagship ? computeFigures(flagship) : null;
    return '<section class="card" aria-labelledby="flagship-heading">' +
      '<p><span class="badge">MAIN EXAMPLE</span></p>' +
      '<h2 id="flagship-heading">Main example — ' + esc(flagshipName(flagship)) + '</h2>' +
      '<p class="a2s-src">From your drawing: <code>' + esc(FLAGSHIP_SOURCE_FILE) + '</code></p>' +
      '<p>Ground + first + second floors with a roof plan — the owner’s own 2-storey apartment block with ground-floor parking, cleaned by Arch2Struct. ' +
      'The figures below are computed by the layout engine from the cleaned walls, not typed in.</p>' +
      journeyStagesHtml(flagship) +
      statRow(fig) +
      '<p><button type="button" class="btn btn-primary" data-open-example="' + esc(FLAGSHIP_ID) + '">Open it</button></p>' +
      '</section>';
  }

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

  /* --- Stage 3 Item 4 — the shared mobile bottom nav ---
     The workspace nav (Projects / Editor / Checks / Detail /
     Settings) lives in views-app.js; the public routes render it
     through A2S.viewsApp so the same five stages appear on every
     page at 390px (finding 7). No-op before views-app.js loads. */
  function publicMnavHTML(active) {
    if (A2S.viewsApp && A2S.viewsApp.publicMnavHTML) return A2S.viewsApp.publicMnavHTML(active);
    return '';
  }
  function bindPublicMnav(rootEl, ctx) {
    if (A2S.viewsApp && A2S.viewsApp.bindPublicMnav) A2S.viewsApp.bindPublicMnav(rootEl, ctx);
  }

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
  function previewCardHtml(flagship) {
    var fig = flagship ? computeFigures(flagship) : null;
    var layouts = flagship ? flagshipLayouts(flagship) : null;
    var longest = longestBeamOf(layouts);
    var floors = (flagship && flagship.storeys || []).length;
    var kpi = '';
    if (fig) {
      var t = fig.totals;
      kpi = t.columns + ' cols · ' + t.beams + ' beams · ' + t.longestSpan.toFixed(1) + ' m max · ' + floors + (floors === 1 ? ' floor' : ' floors');
    }
    var callout = longest
      ? 'Longest span: <strong>' + esc(longest.id) + ' · ' + longest.span.toFixed(1) + ' m</strong> — ' + esc(previewFloorName(longest.floorIndex))
      : 'Longest span unavailable — the layout engine did not run.';
    return '<section class="card a2s-m-preview" aria-labelledby="preview-heading">' +
      '<p><span class="badge">MAIN EXAMPLE · ' + esc(floors) + ' FLOOR' + (floors === 1 ? '' : 'S') + '</span></p>' +
      '<div class="a2s-m-preview-toggle" role="group" aria-label="Plan view">' +
      '<button type="button" class="btn btn-secondary" data-m-preview-2d aria-pressed="true">2D</button>' +
      '<button type="button" class="btn btn-secondary" data-m-preview-3d aria-pressed="false">3D</button></div>' +
      '<h2 id="preview-heading">Main example — ' + esc(flagshipName(flagship)) + '</h2>' +
      '<svg class="a2s-thumb" data-m-preview-plan height="220" aria-label="Ground-floor plan of the main example"></svg>' +
      '<div data-m-preview-frame hidden></div>' +
      '<p>' + callout + '</p>' +
      '<p><button type="button" class="btn btn-secondary" data-m-preview-trace>Inspect longest-span trace</button> ' +
      (fig ? '<span class="a2s-muted">' + esc(fig.totals.warnings) + ' warning' + (fig.totals.warnings === 1 ? '' : 's') + '</span>' : '') + '</p>' +
      (kpi ? '<p class="a2s-m-kpi">' + esc(kpi) + '</p>' : '') +
      '<p><button type="button" class="btn btn-primary" data-open-example="' + esc(FLAGSHIP_ID) + '">Open it</button></p>' +
      '</section>';
  }
  /* The longest-span beam's design trace, in a modal: the real
     midspan moment, K, lever arm, steel required by the verified
     formula As = M/(0.87·fy·z) — never Stitch's "0.95·fy = 437" —
     bars provided, and the verdict with its BS 8110 clause. The
     trace is computed lazily on tap, from the live design run. */
  function openBeamTraceModal(flagship, ctx) {
    var trace = null;
    try {
      if (A2S.viewsApp && A2S.viewsApp.longestBeamTrace) trace = A2S.viewsApp.longestBeamTrace(flagship);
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
      modal.innerHTML = '<h2>Longest-span beam trace</h2><p>The design run is unavailable, so no trace can be shown — nothing is invented.</p>' +
        '<div class="modal-actions"><button type="button" class="btn btn-primary" data-m-trace-close>Close</button></div>';
    } else {
      var d = trace.design || {};
      var mid = d.mid || {};
      var mom = (typeof d.midMoment === 'number') ? d.midMoment : null;
      var K = (typeof mid.K === 'number') ? mid.K : null;
      var z = (typeof mid.z === 'number') ? mid.z : null;
      var asReq = (typeof mid.AsReq === 'number') ? mid.AsReq : null;
      var bars = mid.bars || '';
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
  function wirePreviewCard(rootEl, ctx, flagship) {
    // Minimal roots (the flagship suite's stub) have no querySelector
    // — the card markup still renders; only the wiring is skipped.
    if (!rootEl || !rootEl.querySelector) return;
    // The 2D plan: the flagship's own ground-floor layout.
    var planSvg = rootEl.querySelector('[data-m-preview-plan]');
    if (planSvg && A2S.planview && A2S.planview.renderPlan) {
      try {
        var t = thumbLayout(flagship);
        if (t) A2S.planview.renderPlan(planSvg, t.floor, t.layout, { interactive: false, controls: false, height: 220 });
      } catch (e) { /* plan stays a plain placeholder */ }
    }
    var btn2d = rootEl.querySelector('[data-m-preview-2d]');
    var btn3d = rootEl.querySelector('[data-m-preview-3d]');
    var frameBox = rootEl.querySelector('[data-m-preview-frame]');
    if (btn2d && btn3d && frameBox) {
      btn2d.addEventListener('click', function () {
        frameBox.setAttribute('hidden', '');
        if (planSvg) planSvg.removeAttribute('hidden');
        btn2d.setAttribute('aria-pressed', 'true');
        btn3d.setAttribute('aria-pressed', 'false');
      });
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
      });
    }
    var traceBtn = rootEl.querySelector('[data-m-preview-trace]');
    if (traceBtn) traceBtn.addEventListener('click', function () { openBeamTraceModal(flagship, ctx); });
  }

  function statRow(fig) {
    if (!fig) return '<p class="empty-note">Figures unavailable — the layout engine did not load. No figures are shown rather than guessed.</p>';
    var t = fig.totals;
    return '<div class="stat-row">' +
      '<div class="stat"><span class="stat-value">' + esc(t.columns) + '</span><span class="stat-label">columns proposed</span></div>' +
      '<div class="stat"><span class="stat-value">' + esc(t.beams) + '</span><span class="stat-label">beam spans</span></div>' +
      '<div class="stat"><span class="stat-value">' + esc(t.longestSpan.toFixed(1)) + ' m</span><span class="stat-label">longest span</span></div>' +
      '<div class="stat"><span class="stat-value">' + esc(t.warnings) + '</span><span class="stat-label">warnings</span></div>' +
      '</div>';
  }

  function boundariesBlock() {
    return '<div class="callout callout-warn">' +
      '<strong>What Arch2Struct does not do — stated plainly.</strong>' +
      '<p>Arch2Struct runs the analysis and design itself — loads, beams, columns, slabs, footings, stairs, roof, detailing sheets and reports, with every check shown and every number traceable to its input and clause. ' +
      'It does not stamp a design or replace the engineer: every proposal must be reviewed by a qualified engineer before use. ' +
      'Input is <strong>DXF or DWG</strong> — no PDF, image or hand-sketch import.</p>' +
      '</div>';
  }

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
     Landing (+ lightly dashboard / how-it-works / examples) ONLY —
     never in the CAD workspace. The split words are plain markup:
     the hidden state lives in CSS under html.a2s-js (added by
     js/app.js boot), so with JS off the headline reads in full. */
  var HERO_HEADLINE = 'Turn an architectural plan into a structural design';
  function splitHeadlineHtml(text) {
    return String(text).split(' ').map(function (w, i) {
      return '<span class="a2s-split-word" style="--a2s-d:' + (i * 45) + 'ms">' + esc(w) + '</span>';
    }).join(' ');
  }
  function a2sHasCls(el, cls) { return (' ' + (el.className || '') + ' ').indexOf(' ' + cls + ' ') !== -1; }
  function a2sAddCls(el, cls) { if (!a2sHasCls(el, cls)) el.className = ((el.className || '') + ' ' + cls).replace(/^\s+/, ''); }
  A2S.publicEffects = {
    /* Wire scroll reveals + dashboard card spotlights inside root.
       Idempotent (elements are marked data-a2s-wired / data-a2s-spot);
       safe to call once per route render and again from the router.
       No IntersectionObserver, or reduced motion: everything is shown
       at once — content is never left hidden. */
    run: function (root) {
      if (!root || !root.querySelectorAll) return;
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
        }, { threshold: 0.1, rootMargin: '0px 0px -8% 0px' });
        targets.forEach(function (el) {
          if (el.getAttribute && el.getAttribute('data-a2s-wired') !== null) return;
          if (el.setAttribute) el.setAttribute('data-a2s-wired', '1');
          io.observe(el);
        });
      }
      // (d) SpotlightCard: the radial glow follows the cursor; the
      // CSS vars default to the card centre, so a card never shows a
      // glow in the wrong place before the first move.
      var cards = root.querySelectorAll('article.a2s-card[data-project]');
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

  /* ---------------- Landing ---------------- */
  A2S.routes[''] = function (rootEl, ctx) {
    var bungalow = findBungalow();
    var fig = bungalow ? computeFigures(bungalow) : null;
    var flagship = findFlagship();
    var beforeHtml = '';
    if (bungalow) {
      var ground = (bungalow.storeys && bungalow.storeys[0]) || { walls: [], rooms: [] };
      var roomNames = (ground.rooms || []).map(function (r) { return esc(r.name || 'Unlabelled'); }).join(', ');
      beforeHtml = '<div class="stat-row">' +
        '<div class="stat"><span class="stat-value">' + esc((ground.walls || []).length) + '</span><span class="stat-label">wall segments</span></div>' +
        '<div class="stat"><span class="stat-value">' + esc((ground.rooms || []).length) + '</span><span class="stat-label">rooms</span></div>' +
        '</div>' +
        '<p>' + (roomNames || 'No rooms labelled.') + '</p>';
    } else {
      beforeHtml = '<p class="empty-note">Sample project data did not load.</p>';
    }

    rootEl.innerHTML =
      '<section class="hero">' +
        '<h1 class="a2s-split">' + splitHeadlineHtml(HERO_HEADLINE) + '</h1>' +
        '<p class="lead">Upload a DXF floor plan. Arch2Struct proposes columns and beams on your walls, designs and checks every member, draws the detail sheets, and exports a ProtaStructure-ready file — in minutes, not days.</p>' +
        '<div class="hero-cta">' +
          '<a class="btn btn-primary" href="#/app/new">Upload a DXF plan</a>' +
          '<a class="btn btn-secondary" href="#/examples">See examples</a>' +
        '</div>' +
        '<p class="hint">No account or sign-in — open the app and start.</p>' +
      '</section>' +

      // Stage 3 Item 4 — the Stitch mobile CAD preview card (plan +
      // 2D/3D toggle + longest-span callout + KPI footer), real data.
      previewCardHtml(flagship) +

      flagshipSectionHtml(flagship) +

      '<h2>How it works</h2>' +
      '<ol class="steps">' +
        '<li class="a2s-reveal"><strong>Upload</strong><p>Drop in your architectural DXF. Pick the wall layer; room labels are read from the plan text.</p></li>' +
        '<li class="a2s-reveal"><strong>Review proposal</strong><p>Columns and beams are proposed on your walls. Move, add or delete columns, change room importance, and regenerate.</p></li>' +
        '<li class="a2s-reveal"><strong>Design &amp; check</strong><p>Loads, beams, columns, slabs, footings, stairs and roof are designed to BS 8110, with every calculation shown and pass/fail per member.</p></li>' +
        '<li class="a2s-reveal"><strong>Export to ProtaStructure</strong><p>Download an IFC file, a Prota-friendly DXF, a SAF file, detailing sheets and a bar bending schedule — ready to import.</p></li>' +
      '</ol>' +

      '<h2>What you get</h2>' +
      '<ul class="feature-list">' +
        '<li>Column and beam proposals placed on wall lines and corners — never in the middle of a sitting room.</li>' +
        '<li>Multi-storey continuity: columns that continue, start on a beam, or stop below are shown and explained.</li>' +
        '<li>Preliminary member sizes to BS 8110 (225×225 mm columns, 225×450 mm beams) — clearly marked preliminary until the analysis runs and designs every member.</li>' +
        '<li>Full design and analysis: loads, beams, columns, slabs, footings, stairs and roof to BS 8110, with pass/fail per member and every calculation shown.</li>' +
        '<li>Detailing sheets and a bar bending schedule, with the steel drawn and every bar marked.</li>' +
        '<li>2D plan and isometric 3D frame views of the whole structure.</li>' +
        '<li>IFC, DXF and SAF exports for ProtaStructure, plus a review report with every warning.</li>' +
      '</ul>' +

      '<h2>Before / after — ' + esc(bungalow ? bungalow.name : 'sample project') + '</h2>' +
      '<div class="grid grid-2">' +
        '<div class="card"><h3>Before — architectural plan</h3>' + beforeHtml + '</div>' +
        '<div class="card"><h3>After — structural proposal</h3>' + statRow(fig) + '</div>' +
      '</div>' +
      '<p><a class="btn btn-secondary" href="#/examples">Open the examples</a></p>' +
      boundariesBlock() +
      // Stage 3 Item 4 — the mobile bottom nav (finding 7).
      publicMnavHTML(null);

    wireOpenExampleButtons(rootEl, ctx);
    wirePreviewCard(rootEl, ctx, flagship);
    bindPublicMnav(rootEl, ctx);
    A2S.publicEffects.run(rootEl);
  };

  /* ---------------- How it works ---------------- */
  A2S.routes['how'] = function (rootEl, ctx) {
    rootEl.innerHTML =
      '<h1>How it works</h1>' +
      '<p class="lead">Six stages, from an architectural DXF to a file ProtaStructure can import. ' +
      'At every stage you stay in control — the tool proposes, you decide.</p>' +

      '<ol class="steps">' +
        '<li class="a2s-reveal"><strong>1. Upload your DXF</strong><p>Architectural DXF (ASCII, R12–R2018). The parser reads LINE, LWPOLYLINE, POLYLINE and TEXT entities, ' +
        'lists the layers found, and asks you to pick the wall layer. Units are read from INSUNITS (default millimetres to metres). ' +
        'Room types come from the text labels on the plan — sitting, dining, bedroom, kitchen, toilet, corridor, hall.</p></li>' +
        '<li class="a2s-reveal"><strong>2. Review walls &amp; rooms</strong><p>Check the walls and room labels the parser found. Fix a room type or its importance ' +
        '(High / Medium / Low) before generating — importance decides where columns may and may not go.</p></li>' +
        '<li class="a2s-reveal"><strong>3. Generate the proposal</strong><p>The engine places columns at wall intersections, corners and endpoints, ' +
        'then joins them with beams along wall lines, keeping every span between your minimum and maximum (standard: 2.5 m – 6.0 m, BS 8110). ' +
        'It never places a column in the middle of a High-importance room, and it never adds a column just to split a span that already complies.</p></li>' +
        '<li class="a2s-reveal"><strong>4. Review &amp; adjust</strong><p>Drag columns along walls, add or delete them, change room importance and regenerate. ' +
        'Multi-storey projects show continuity: a column that continues up, one that starts on a beam below, or one that stops below — each labelled, never silently fixed. ' +
        'Over-long spans are flagged as warnings for you to decide on; the engine does not silently add a column.</p></li>' +
        '<li class="a2s-reveal"><strong>5. Design &amp; analysis</strong><p>From the Loads page: the loads takedown, then beam, column, slab, footing, stair and roof design to BS 8110 — every calculation shown with its formula and clause, pass/fail per member, and a fix offered for every failure. Wind and soil bearing are your inputs, never guessed.</p></li>' +
        '<li class="a2s-reveal"><strong>6. Export</strong><p>Download an IFC file (columns, beams, slabs, footings, stairs and roof per storey, correct elevations), a SAF file for ProtaStructure to re-analyse, or a Prota-friendly DXF ' +
        '(axes through every column centre, columns as closed rectangles on one layer). Detailing sheets, a bar bending schedule and a review report are also available.</p></li>' +
      '</ol>' +

      '<h2>Multi-storey continuity</h2>' +
      '<p>A column on an upper floor with a column directly below it is <strong>continuing</strong>. ' +
      'A column with no column below is <strong>new</strong> — valid only if a beam on the floor below passes under it, ' +
      'in which case it is shown as “starts here — supported by beam below”, not as a warning. ' +
      'A column with no column above is <strong>discontinued</strong> and appears on the upper floor as a labelled ghost, “stops below” — never as a real column, and never exported to IFC.</p>' +

      '<h2>Preliminary sizes</h2>' +
      '<div class="callout"><strong>All sizes are preliminary until the analysis runs.</strong>' +
      '<p>Standard proposal: 225×225 mm columns, 225×450 mm beams, design code BS 8110 (Nigeria). ' +
      'Span/depth guidance only — cantilever 7, simply supported 20, continuous 26. ' +
      'These are starting sizes for a proposal, not a design. The analysis phase designs and checks every member to BS 8110 and shows pass/fail per member — run it from the project\'s Loads page.</p></div>' +

      '<h2>Standards used</h2>' +
      '<div class="table-wrap"><table>' +
      '<thead><tr><th>Setting</th><th>Standard</th><th>Source</th></tr></thead><tbody>' +
      '<tr><td>Maximum span</td><td>6.0 m</td><td>BS 8110</td></tr>' +
      '<tr><td>Minimum span</td><td>2.5 m</td><td>BS 8110</td></tr>' +
      '<tr><td>Column size</td><td>225 × 225 mm</td><td>BS 8110</td></tr>' +
      '<tr><td>Beam size</td><td>225 × 450 mm</td><td>BS 8110</td></tr>' +
      '<tr><td>Design code</td><td>BS 8110 (Nigeria)</td><td>—</td></tr>' +
      '</tbody></table></div>' +
      boundariesBlock() +
      // Stage 3 Item 4 — the mobile bottom nav (finding 7).
      publicMnavHTML(null);

    bindPublicMnav(rootEl, ctx);
    A2S.publicEffects.run(rootEl);
  };

  /* Storey badge (owner, 31 Dec 2026): STOREYS count floors ABOVE
     the ground only — ground + first + second is "2 storeys +
     ground", never "3 floors" passed off as storeys. A 1-floor
     project is "Ground floor only". The raw floor count is still
     shown, in words beside the badge, so nothing is hidden. */
  function storeyBadge(ex) {
    var floors = (ex.storeys || []).length;
    var n = Math.max(0, floors - 1);
    if (n === 0) return 'Ground floor only';
    return n + ' storey' + (n === 1 ? '' : 's') + ' + ground';
  }

  /* Ground-floor layout for a card thumbnail: the engine's own
     proposal (columns + beams from the example's walls), never
     hand-drawn. Returns null when the engine cannot run. */
  function thumbLayout(ex) {
    if (!A2S.engine || typeof A2S.engine.generateLayout !== 'function') return null;
    var floor = (ex.storeys || [])[0];
    if (!floor) return null;
    var lay = safe(function () { return A2S.engine.generateLayout(floor, prefsFor(ex)); });
    if (!lay) return null;
    if (A2S.engine.checkContinuity) {
      var checked = safe(function () { return A2S.engine.checkContinuity([lay]); });
      if (checked && checked[0]) lay = checked[0];
    }
    return { floor: floor, layout: lay };
  }

  /* ---------------- Examples ---------------- */
  A2S.routes['examples'] = function (rootEl, ctx) {
    var list = getExamples();
    var cards = '';
    if (!list.length) {
      cards = '<p class="empty-note">Sample projects did not load — the data module (js/data.js) is missing or failed. ' +
        'No example figures can be shown.</p>';
    } else {
      list.forEach(function (ex) {
        var fig = computeFigures(ex);
        var floors = (ex.storeys || []).length;
        var perFloor = '';
        if (fig && fig.perFloor.length > 1) {
          perFloor = '<p>' + fig.perFloor.map(function (s, i) {
            return 'Floor ' + (i + 1) + ': ' + s.columns + ' columns';
          }).join(' · ') + '</p>';
        }
        // A small plan thumbnail of THIS example's own ground floor
        // (walls + columns + beams, engine-computed) — the cards no
        // longer look identical. Rendered after the HTML lands.
        cards += '<article class="card a2s-reveal">' +
          (ex.id === FLAGSHIP_ID ? '<p><span class="badge">MAIN EXAMPLE</span></p>' : '') +
          '<svg class="a2s-thumb" data-thumb="' + esc(ex.id) + '" height="160" aria-label="Plan thumbnail for ' + esc(ex.id === FLAGSHIP_ID ? flagshipName(ex) : (ex.name || 'Untitled project')) + '"></svg>' +
          '<h3>' + esc(ex.id === FLAGSHIP_ID ? flagshipName(ex) : (ex.name || 'Untitled project')) + '</h3>' +
          (ex.id === FLAGSHIP_ID ? '<p class="a2s-src">From your drawing: <code>' + esc(FLAGSHIP_SOURCE_FILE) + '</code></p>' : '') +
          '<p><span class="badge">' + esc(storeyBadge(ex)) + '</span> <span class="a2s-muted">' + esc(floors) + (floors === 1 ? ' floor' : ' floors') + '</span></p>' +
          statRow(fig) + perFloor +
          '<button type="button" class="btn btn-primary" data-open-example="' + esc(ex.id) + '">Open this example</button>' +
          '</article>';
      });
    }

    rootEl.innerHTML =
      '<h1>Examples</h1>' +
      '<p class="lead">Seven sample projects, led by the owner’s own 2-storey apartment block with ground-floor parking — the cleaned output of a real drawing. Every figure below is computed by the layout engine from the project’s walls and rooms — ' +
      'columns and beams are never stored, only proposed. Open any example to edit it in the editor, view the 3D frame, or export it.</p>' +
      '<div class="grid grid-auto">' + cards + '</div>' +
      boundariesBlock() +
      // Stage 3 Item 4 — the mobile bottom nav (finding 7).
      publicMnavHTML(null);

    // Thumbnails via the real plan renderer (engine figures, never
    // hand-typed) — one distinct plan per card.
    if (A2S.planview && A2S.planview.renderPlan) {
      list.forEach(function (ex) {
        var svg = rootEl.querySelector('[data-thumb="' + ex.id + '"]');
        if (!svg) return;
        try {
          var t = thumbLayout(ex);
          if (t) A2S.planview.renderPlan(svg, t.floor, t.layout, { interactive: false, controls: false, height: 160 });
        } catch (e) { /* thumbnail stays a plain placeholder */ }
      });
    }

    wireOpenExampleButtons(rootEl, ctx);
    bindPublicMnav(rootEl, ctx);
    A2S.publicEffects.run(rootEl);
  };

  /* ---------------- FAQ ---------------- */
  A2S.routes['faq'] = function (rootEl, ctx) {
    rootEl.innerHTML =
      '<h1>Frequently asked questions</h1>' +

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
      'All sizes are preliminary until the analysis runs: the site designs and checks every member to BS 8110 and shows pass/fail per member. Run the analysis from the project\'s Loads page.</p></details>' +

      '<details class="faq"><summary>Do I need an account?</summary>' +
      '<p>No. There is no account and no sign-in. Open the app and start a project — ' +
      'your projects are stored in your browser (localStorage). Nothing is sent to a server, because there is no server.</p></details>' +

      '<details class="faq"><summary>Can I use it on my phone?</summary>' +
      '<p>Yes. The site is built mobile-first: tap targets are at least 44 px, there is no sideways scroll at 390 px wide, ' +
      'and internal pages get a bottom tab bar. The editor canvas goes full-screen with settings in a bottom sheet.</p></details>' +

      boundariesBlock() +
      // Stage 3 Item 4 — the mobile bottom nav (finding 7).
      publicMnavHTML(null);

    bindPublicMnav(rootEl, ctx);
  };

  // No sign-in: old signin/signup links go straight to the app.
  A2S.routes['signin'] = function (rootEl, ctx) { ctx.navigate('#/app'); };
  A2S.routes['signup'] = function (rootEl, ctx) { ctx.navigate('#/app'); };
})();
