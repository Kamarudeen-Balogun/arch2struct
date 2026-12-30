/* Arch2Struct v1 — js/views-public.js
   Public routes: landing, how it works, examples, FAQ, sign in, sign up.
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
      '<strong>What v1 does not do — stated plainly.</strong>' +
      '<p>Arch2Struct v1 proposes a structural layout only. It does <strong>no structural analysis</strong>, <strong>no member design</strong> and <strong>no reinforcement detailing</strong>. ' +
      'Sizes are preliminary (BS 8110 guidance) and every proposal must be reviewed by a qualified engineer before use. ' +
      'Input is <strong>DXF only</strong> in v1 — no PDF, image or hand-sketch import.</p>' +
      '</div>';
  }

  /* ---------------- Landing ---------------- */
  A2S.routes[''] = function (rootEl, ctx) {
    var bungalow = findBungalow();
    var fig = bungalow ? computeFigures(bungalow) : null;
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
        '<h1>Turn an architectural plan into a structural layout</h1>' +
        '<p class="lead">Upload a DXF floor plan. Arch2Struct proposes columns and beams on your walls, ' +
        'checks continuity across storeys, and exports a ProtaStructure-ready file — in minutes, not days.</p>' +
        '<div class="hero-cta">' +
          '<a class="btn btn-primary" href="#/app/new">Upload a DXF plan</a>' +
          '<a class="btn btn-secondary" href="#/examples">See examples</a>' +
        '</div>' +
        '<p class="hint">Demo in v1 — sign in with any email to try it. No real account is created.</p>' +
      '</section>' +

      '<h2>How it works</h2>' +
      '<ol class="steps">' +
        '<li><strong>Upload</strong><p>Drop in your architectural DXF. Pick the wall layer; room labels are read from the plan text.</p></li>' +
        '<li><strong>Review proposal</strong><p>Columns and beams are proposed on your walls. Move, add or delete columns, change room importance, and regenerate.</p></li>' +
        '<li><strong>Export to ProtaStructure</strong><p>Download an IFC file or a Prota-friendly DXF with axes, columns and gridlines — ready to import.</p></li>' +
      '</ol>' +

      '<h2>What you get</h2>' +
      '<ul class="feature-list">' +
        '<li>Column and beam proposals placed on wall lines and corners — never in the middle of a sitting room.</li>' +
        '<li>Multi-storey continuity: columns that continue, start on a beam, or stop below are shown and explained.</li>' +
        '<li>Preliminary member sizes to BS 8110 (225×225 mm columns, 225×450 mm beams) — clearly marked preliminary.</li>' +
        '<li>2D plan and isometric 3D frame views of the whole structure.</li>' +
        '<li>IFC and DXF exports for ProtaStructure, plus a review report with every warning.</li>' +
      '</ul>' +

      '<h2>Before / after — ' + esc(bungalow ? bungalow.name : 'sample project') + '</h2>' +
      '<div class="grid grid-2">' +
        '<div class="card"><h3>Before — architectural plan</h3>' + beforeHtml + '</div>' +
        '<div class="card"><h3>After — structural proposal</h3>' + statRow(fig) + '</div>' +
      '</div>' +
      '<p><a class="btn btn-secondary" href="#/examples">Open the examples</a></p>' +
      boundariesBlock();
  };

  /* ---------------- How it works ---------------- */
  A2S.routes['how'] = function (rootEl, ctx) {
    rootEl.innerHTML =
      '<h1>How it works</h1>' +
      '<p class="lead">Five stages, from an architectural DXF to a file ProtaStructure can import. ' +
      'At every stage you stay in control — the tool proposes, you decide.</p>' +

      '<ol class="steps">' +
        '<li><strong>1. Upload your DXF</strong><p>Architectural DXF (ASCII, R12–R2018). The parser reads LINE, LWPOLYLINE, POLYLINE and TEXT entities, ' +
        'lists the layers found, and asks you to pick the wall layer. Units are read from INSUNITS (default millimetres to metres). ' +
        'Room types come from the text labels on the plan — sitting, dining, bedroom, kitchen, toilet, corridor, hall.</p></li>' +
        '<li><strong>2. Review walls &amp; rooms</strong><p>Check the walls and room labels the parser found. Fix a room type or its importance ' +
        '(High / Medium / Low) before generating — importance decides where columns may and may not go.</p></li>' +
        '<li><strong>3. Generate the proposal</strong><p>The engine places columns at wall intersections, corners and endpoints, ' +
        'then joins them with beams along wall lines, keeping every span between your minimum and maximum (standard: 2.5 m – 6.0 m, BS 8110). ' +
        'It never places a column in the middle of a High-importance room, and it never adds a column just to split a span that already complies.</p></li>' +
        '<li><strong>4. Review &amp; adjust</strong><p>Drag columns along walls, add or delete them, change room importance and regenerate. ' +
        'Multi-storey projects show continuity: a column that continues up, one that starts on a beam below, or one that stops below — each labelled, never silently fixed. ' +
        'Over-long spans are flagged as warnings for you to decide on; the engine does not silently add a column.</p></li>' +
        '<li><strong>5. Export</strong><p>Download an IFC file (columns and beams per storey, correct elevations) or a Prota-friendly DXF ' +
        '(axes through every column centre, columns as closed rectangles on one layer). A structural drawing DXF and a review report are also available.</p></li>' +
      '</ol>' +

      '<h2>Multi-storey continuity</h2>' +
      '<p>A column on an upper floor with a column directly below it is <strong>continuing</strong>. ' +
      'A column with no column below is <strong>new</strong> — valid only if a beam on the floor below passes under it, ' +
      'in which case it is shown as “starts here — supported by beam below”, not as a warning. ' +
      'A column with no column above is <strong>discontinued</strong> and appears on the upper floor as a labelled ghost, “stops below” — never as a real column, and never exported to IFC.</p>' +

      '<h2>Preliminary sizes</h2>' +
      '<div class="callout"><strong>All sizes in v1 are preliminary.</strong>' +
      '<p>Standard proposal: 225×225 mm columns, 225×450 mm beams, design code BS 8110 (Nigeria). ' +
      'Span/depth guidance only — cantilever 7, simply supported 20, continuous 26. ' +
      'These are starting sizes for a proposal, not a design. No analysis or design checks are performed in v1.</p></div>' +

      '<h2>Standards used</h2>' +
      '<div class="table-wrap"><table>' +
      '<thead><tr><th>Setting</th><th>Standard</th><th>Source</th></tr></thead><tbody>' +
      '<tr><td>Maximum span</td><td>6.0 m</td><td>BS 8110</td></tr>' +
      '<tr><td>Minimum span</td><td>2.5 m</td><td>BS 8110</td></tr>' +
      '<tr><td>Column size</td><td>225 × 225 mm</td><td>BS 8110</td></tr>' +
      '<tr><td>Beam size</td><td>225 × 450 mm</td><td>BS 8110</td></tr>' +
      '<tr><td>Design code</td><td>BS 8110 (Nigeria)</td><td>—</td></tr>' +
      '</tbody></table></div>' +
      boundariesBlock();
  };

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
        cards += '<article class="card">' +
          '<h3>' + esc(ex.name || 'Untitled project') + '</h3>' +
          '<p><span class="badge">' + esc(floors) + (floors === 1 ? ' floor' : ' floors') + '</span></p>' +
          statRow(fig) + perFloor +
          '<button type="button" class="btn btn-primary" data-open-example="' + esc(ex.id) + '">Open this example</button>' +
          '</article>';
      });
    }

    rootEl.innerHTML =
      '<h1>Examples</h1>' +
      '<p class="lead">Seven sample projects, led by the owner’s own 3-storey apartment block with ground-floor parking — the cleaned output of a real drawing. Every figure below is computed by the layout engine from the project’s walls and rooms — ' +
      'columns and beams are never stored, only proposed. Open any example to edit it in the editor, view the 3D frame, or export it.</p>' +
      '<div class="grid grid-auto">' + cards + '</div>' +
      boundariesBlock();

    rootEl.querySelectorAll('[data-open-example]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-open-example');
        if (!ctx.store) { ctx.toast('The store module did not load.', 'error'); return; }
        var newId = ctx.store.openExample(id);
        if (!newId) { ctx.toast('Could not open that example.', 'error'); return; }
        ctx.toast('Example opened as your project.');
        ctx.navigate('#/app/project/' + newId + '/editor');
      });
    });
  };

  /* ---------------- FAQ ---------------- */
  A2S.routes['faq'] = function (rootEl, ctx) {
    rootEl.innerHTML =
      '<h1>Frequently asked questions</h1>' +

      '<details class="faq"><summary>What DXF format do I need?</summary>' +
      '<p>An ASCII DXF file, AutoCAD R12 to R2018. The parser reads LINE, LWPOLYLINE, POLYLINE (including VERTEX) and TEXT/MTEXT entities, ' +
      'plus the layer names and the INSUNITS unit setting (default: millimetres converted to metres). ' +
      'INSERT (block) entities are noted but not read in v1. Walls must be axis-aligned lines or polylines on the layer you pick; ' +
      'rooms are closed wall loops containing a text label. Parse problems are reported next to the upload with the file name and line number where known — never as a silent empty plan.</p></details>' +

      '<details class="faq"><summary>What does Arch2Struct do — and what does it not do?</summary>' +
      '<p><strong>It does:</strong> propose column and beam positions on your walls, check spans against your limits, show multi-storey continuity, ' +
      'and export IFC and DXF files for ProtaStructure, plus a review report.</p>' +
      '<p><strong>It does not:</strong> structural analysis, member design, or reinforcement detailing. ' +
      'It does not check loads, deflections, foundations or soil. Sizes are preliminary only. ' +
      'Every proposal must be reviewed by a qualified engineer before it is used for anything real.</p></details>' +

      '<details class="faq"><summary>How does the ProtaStructure export work?</summary>' +
      '<p>Two routes. <strong>IFC:</strong> an IFC2x3 file with IfcColumn and IfcBeam entities per storey at the correct elevations, ' +
      'rectangular profiles at your chosen sizes, deterministic GlobalIds, and a header comment stating the file is a proposal, not a design. ' +
      'Discontinued (ghost) columns are never exported as IfcColumn entities. ' +
      '<strong>Prota-friendly DXF:</strong> an AXES layer with gridlines through every column centre (labelled A, B, C… / 1, 2, 3…), ' +
      'and a COLUMNS layer with each column as a closed rectangle — beams are not exported as DXF members for Prota import. ' +
      'A third DXF, the structural drawing, shows walls, columns, beams, labels and room names for visual checking.</p></details>' +

      '<details class="faq"><summary>Which code are the sizes based on?</summary>' +
      '<p>BS 8110, the code used in Nigeria. Standard proposal: 225×225 mm columns, 225×450 mm beams, maximum span 6.0 m, minimum span 2.5 m. ' +
      'Span/depth guidance only: cantilever 7, simply supported 20, continuous 26. ' +
      'You may go beyond any standard — the tool warns, naming the standard, but never blocks you. ' +
      'All sizes are preliminary: v1 performs no design checks.</p></details>' +

      '<details class="faq"><summary>Do I need an account?</summary>' +
      '<p>In v1, no real account exists. Sign in is a local demo: any email and a password of at least 6 characters creates a session stored only in your browser. ' +
      'Your projects are stored in your browser too (localStorage). Nothing is sent to a server, because there is no server in v1.</p></details>' +

      '<details class="faq"><summary>Can I use it on my phone?</summary>' +
      '<p>Yes. The site is built mobile-first: tap targets are at least 44 px, there is no sideways scroll at 390 px wide, ' +
      'and internal pages get a bottom tab bar. The editor canvas goes full-screen with settings in a bottom sheet.</p></details>' +

      boundariesBlock();
  };

  /* ---------------- Demo auth ---------------- */
  function authForm(rootEl, ctx, mode) {
    var isSignup = mode === 'signup';
    var session = ctx.store ? ctx.store.getSession() : null;
    if (session) {
      rootEl.innerHTML =
        '<h1>' + (isSignup ? 'Create account' : 'Sign in') + '</h1>' +
        '<div class="form-note">You are already signed in as <strong>' + esc(session.email) + '</strong> (demo session, stored only in this browser).</div>' +
        '<p><a class="btn btn-primary" href="#/app">Go to Dashboard</a> ' +
        '<button type="button" class="btn btn-secondary" id="auth-signout">Sign out</button></p>';
      var so = rootEl.querySelector('#auth-signout');
      if (so) so.addEventListener('click', function () {
        ctx.store.clearSession();
        ctx.toast('Signed out.');
        ctx.navigate('#/');
      });
      return;
    }

    rootEl.innerHTML =
      '<h1>' + (isSignup ? 'Create account' : 'Sign in') + '</h1>' +
      '<div class="form-note"><strong>Demo — no real account in v1.</strong> Any email and a password of at least 6 characters ' +
      'creates a local demo session stored only in this browser. Nothing is sent to a server.</div>' +
      '<form id="auth-form" class="form-narrow" novalidate>' +
        '<div class="form-error" id="auth-error" hidden></div>' +
        '<div class="field">' +
          '<label for="auth-email">Email</label>' +
          '<input type="email" id="auth-email" name="email" autocomplete="email" required>' +
        '</div>' +
        '<div class="field">' +
          '<label for="auth-password">Password</label>' +
          '<input type="password" id="auth-password" name="password" autocomplete="' + (isSignup ? 'new-password' : 'current-password') + '" required>' +
          '<p class="hint">At least 6 characters. Demo only — do not reuse a real password.</p>' +
        '</div>' +
        (isSignup ?
          '<div class="field"><label for="auth-password2">Confirm password</label>' +
          '<input type="password" id="auth-password2" name="password2" autocomplete="new-password" required></div>' : '') +
        '<button type="submit" class="btn btn-primary btn-block">' + (isSignup ? 'Create demo account' : 'Sign in') + '</button>' +
      '</form>' +
      '<p>' + (isSignup
        ? 'Already have a demo session? <a href="#/signin">Sign in</a>'
        : 'No demo session yet? <a href="#/signup">Create account</a>') + '</p>';

    var form = rootEl.querySelector('#auth-form');
    var errBox = rootEl.querySelector('#auth-error');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var email = form.querySelector('#auth-email').value.trim();
      var pw = form.querySelector('#auth-password').value;
      var err = '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) err = 'Enter a valid email address.';
      else if (pw.length < 6) err = 'Password must be at least 6 characters.';
      else if (isSignup && pw !== form.querySelector('#auth-password2').value) err = 'Passwords do not match.';
      if (err) {
        errBox.textContent = err;
        errBox.hidden = false;
        return;
      }
      if (!ctx.store) { ctx.toast('The store module did not load.', 'error'); return; }
      ctx.store.setSession({ email: email, createdAt: new Date().toISOString() });
      ctx.toast(isSignup ? 'Demo account created.' : 'Signed in (demo).');
      ctx.navigate('#/app');
    });
  }

  A2S.routes['signin'] = function (rootEl, ctx) { authForm(rootEl, ctx, 'signin'); };
  A2S.routes['signup'] = function (rootEl, ctx) { authForm(rootEl, ctx, 'signup'); };
})();
