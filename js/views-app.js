/* Arch2Struct MVP — internal app views (js/views-app.js).
 *
 * Registers routes on window.A2S.routes:
 *   app                        Dashboard / My projects
 *   app/new                    New project (DXF/DWG upload per floor)
 *   app/project/:id/editor     Editor (plan, settings, rooms, summary)
 *   app/project/:id/frame      Frame view (3D)
 *   app/project/:id/report     Review & report
 *   app/project/:id/export     Export (IFC / Prota DXF / drawing DXF)
 *   app/settings               Settings (profile + saved defaults)
 *   app/<stage>                Bare stage routes (editor, checks, detail,
 *     report, issue, export, footings, roof, frame, loads,
 *     beams, columns, slabs, stairs, lateral, detailing,
 *     project-settings): with an open project they redirect to that
 *     project's stage; with none open they render the "No project
 *     open" empty state — they never auto-open a project.
 *
 * PROJECT SCOPING (1 Jan 2027, standing rule — restore last
 * explicitly-opened project + explicit close + empty state only
 * when none open): exactly one "open project", recorded in the
 * store (arch2struct.v1.openProject) and set ONLY by an explicit
 * open — tapping a project/example card, finishing an upload or
 * wizard that creates a project, or navigating directly to that
 * project's route. NEVER by a nav tap, a default, "most recently
 * updated", or the landing preview (load or hover). The open
 * project persists across reloads and is restored on load: that is
 * continuity, not a leak. Going to the Projects list does NOT
 * close it. Closing is explicit only (top-bar ×, File menu,
 * dashboard card) and clears the record, so the working routes
 * show the empty state again. Close is not delete: the project
 * stays in the list with all its data.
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
      'Toilet': 1, 'Corridor': 1, 'Hall': 2, 'Stairwell': 1, 'Store': 1,
      'Unlabelled': 2
    }
  };
  var ROOM_TYPES = ['Sitting Room', 'Dining', 'Bedroom', 'Kitchen', 'Toilet', 'Corridor', 'Hall', 'Stairwell', 'Store', 'Unlabelled'];
  var WEIGHT_LABEL = { 3: 'High', 2: 'Medium', 1: 'Low' };
  // No storey cap: the site accepts any number of storeys. Named floors
  // run to Ninth; anything beyond uses the generic fallback ('Floor N'),
  // which is the no-cap mechanism — never a limit.
  var FLOOR_NAMES = ['Ground floor', 'First floor', 'Second floor', 'Third floor',
    'Fourth floor', 'Fifth floor', 'Sixth floor', 'Seventh floor', 'Eighth floor',
    'Ninth floor'];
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
  // COUNTING RULE (owner, 31 Dec 2026): STOREYS count floors ABOVE the
  // ground only; the ground floor is not a storey. The picker number is
  // storeys above ground; the floor list created is Ground + that many
  // upper floors. 0 storeys = ground floor only (a bungalow).
  function floorCountForStoreys(storeys) {
    var n = Math.floor(Number(storeys));
    if (!isFinite(n) || n < 0) n = 0;
    return n + 1;
  }
  // Storeys above ground for a stored project. The stored `storeys`
  // array holds FLOORS (index 0 = Ground), so a 3-floor project is a
  // 2-storey building and a 1-floor project is 0 storeys.
  function storeyCountOf(project) {
    var floors = (project && project.storeys) || [];
    return Math.max(0, floors.length - 1);
  }
  // Dashboard card label for a stored project: '2 storeys', '1 storey',
  // or 'Ground floor only' — never a floor count passed off as storeys.
  function storeyLabel(project) {
    var n = storeyCountOf(project);
    if (n === 0) return 'Ground floor only';
    return n + ' storey' + (n === 1 ? '' : 's');
  }
  // Compact tab label for the storey tablist: 'Ground', '1st', '2nd', …
  // (the full floor name stays in the tab's title / aria-label).
  function shortFloorName(i) {
    if (i === 0) return 'Ground';
    var n = i + 1, s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  // Follow-up round Worker 6 (C1/M2, 1 Jan 2027) — the word-form
  // short floor name: 'Ground', 'First', 'Second', … — the same
  // words the landing preview uses (LAND_FLOOR_SHORT in
  // views-public.js). shortFloorName's ordinals ('2nd', '3rd') and
  // the F1/F2/F3 compact pills put the WRONG visible text on the
  // Editor storey buttons and the open-drawings tabs at every
  // width, while the accessible names (floorName: 'First floor',
  // 'Second floor') were already right — so the fix is visible
  // text only, from this name, at every width. shortFloorName
  // stays for its one remaining use (the J1 overlay ghost name
  // fallback).
  var FLOOR_SHORT_NAMES = ['Ground', 'First', 'Second', 'Third',
    'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth'];
  function floorShortName(i) { return FLOOR_SHORT_NAMES[i] || ('Floor ' + (i + 1)); }
  // Worker 3 follow-up, 1 Jan 2027 (E2) — the plan origin for one
  // floor, from a column list: the A/1 grid corner (the first
  // column centreline, the first row), the same datum the plan's
  // rulers and status-bar X/Y use (planview.js getOrigin). A
  // member Position shown to the user is measured from this
  // corner, never from the model's per-view origin: the model
  // origin is the picked DXF view's bounding-box corner, ~5 m
  // outside the plan, so a model position reads metres larger
  // than the plan's own rulers — a First-floor column at model
  // (17.50, 15.75) sits at (12.55, 10.05) from A/1, inside the
  // upper floor's own 28.3 x 10.06 m. The internal API boundary
  // stays in model coordinates (planview-render suite); only the
  // user-facing Position readouts change datum. Null when the
  // floor has no columns — callers then fall back to the model
  // position rather than inventing an origin.
  function wbFloorOriginCols(columns) {
    var ox = null, oy = null;
    (columns || []).forEach(function (c) {
      if (!c || typeof c.x !== 'number' || typeof c.y !== 'number' || !isFinite(c.x) || !isFinite(c.y)) return;
      if (ox === null || c.x < ox) ox = c.x;
      if (oy === null || c.y < oy) oy = c.y;
    });
    return (ox === null || oy === null) ? null : { x: ox, y: oy };
  }
  function wbFloorOriginRun(run, floorIndex) {
    if (!run || !run.design || !run.design.columns) return null;
    return wbFloorOriginCols(run.design.columns.filter(function (m) { return m.floorIndex === floorIndex; }));
  }
  // "X m, Y m" measured from the plan origin (A/1); falls back to
  // the model position when the floor has no columns.
  function wbPosText(x, y, origin) {
    var ox = origin ? x - origin.x : x, oy = origin ? y - origin.y : y;
    return fmtNum(ox, 2) + ' m, ' + fmtNum(oy, 2) + ' m';
  }
  // Stage 1 (Stitch top bar): the project's real plan extents (W × D,
  // metres) from the ground floor's walls + room polygons + labels —
  // the same extents the plan's Dimensions layer reports. Never a
  // hardcoded size; null when the model has no measurable extent.
  function wbProjectExtents(project) {
    var f = ((project && project.storeys) || [])[0] || {};
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    (f.walls || []).forEach(function (w) {
      minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
    });
    (f.rooms || []).forEach(function (r) {
      (r.polygon || []).forEach(function (p) {
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      });
      if (r.labelAt) {
        minX = Math.min(minX, r.labelAt[0]); maxX = Math.max(maxX, r.labelAt[0]);
        minY = Math.min(minY, r.labelAt[1]); maxY = Math.max(maxY, r.labelAt[1]);
      }
    });
    if (!isFinite(minX) || !isFinite(maxX) || maxX <= minX || maxY <= minY) return null;
    return { w: Math.round((maxX - minX) * 100) / 100, d: Math.round((maxY - minY) * 100) / 100 };
  }
  // Per-floor state grows with the chosen floor count (storeys + 1 —
  // the ground floor is always included) — never a fixed-length array.
  // Call before any render that reads state.floors or state.reuse by
  // index.
  function ensureFloorSlots(state) {
    var floors = floorCountForStoreys(state.storeys);
    while (state.floors.length < floors) state.floors.push(null);
    while (state.reuse.length < floors) state.reuse.push(false);
  }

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

  /* ---------- room labelling: shared picker sheet + room list ----------
   * One component serves both labelling contexts — the new-project step
   * (labels live in state.labels, no project yet) and the editor
   * (labels live on project.roomLabels). The sheet is a bottom sheet
   * on the phone and a centred modal on desktop (ui-redesign-spec
   * §3.4: canvas + sheet, never another page of lists). It only
   * collects the choice and closes; the caller applies the label
   * (onPick / onClear) and re-renders.
   *
   * The picker shows, for the selected use, the imposed load it will
   * carry (BS 6399-1 Table 1, with clause) and the aesthetic weight
   * it will set — read-only, before the label is saved. A typed name
   * that is itself a use word ("Kitchen") selects that use as you
   * type; any other typed name ("Mum's room") is only what the
   * drawings show — the use still comes from the list.
   */
  function labelUseDetail(type, stairUse) {
    var LB = A2S.labels;
    var AN = A2S.analysis;
    if (!LB) return '';
    var info = LB.typeInfo(type);
    var weight = LB.weightLabel(info.weight);
    if (!info.use) return 'No use set — the room follows its floor\u2019s use · ' + weight + ' weight';
    var useKey = LB.useKeyForType(type, stairUse);
    var imp = AN && AN.IMPOSED && useKey ? AN.IMPOSED[useKey] : null;
    var load = imp && imp.qk != null ? imp.qk + ' kN/m²' : 'no default — set on the Loads page';
    var clause = imp ? imp.clause : 'BS 6399-1 Table 1';
    var s = 'Imposed load ' + load + ' (' + clause + ') · ' + weight + ' weight';
    if (type === 'Corridor') s += '. A shared corridor in a block of flats is 3.0 kN/m² — set it on the Loads page.';
    if (type === 'Stairwell' && useKey === 'dwelling') s += '. Shared stairs in a block of flats are 3.0 kN/m² — set the stair use on the Loads page.';
    return s;
  }

  function labelUseShort(type, stairUse) {
    var LB = A2S.labels;
    var AN = A2S.analysis;
    if (!LB) return '';
    var info = LB.typeInfo(type);
    if (!info.use) return 'Unlabelled';
    var useKey = LB.useKeyForType(type, stairUse);
    var imp = AN && AN.IMPOSED && useKey ? AN.IMPOSED[useKey] : null;
    return (imp && imp.qk != null ? imp.qk + ' kN/m²' : 'no default') + ' · ' + LB.weightLabel(info.weight);
  }

  function openLabelPicker(opts) {
    if (typeof document === 'undefined') return;
    var LB = A2S.labels;
    if (!LB) return;
    var room = opts.room || {};
    var current = opts.current || null;
    var stairUse = opts.stairUse || 'dwelling';
    // Pre-select: the stored label, else the drawing's own type word
    // (e.g. 'BEDROOM 1' → Bedroom), else nothing selected yet.
    var selected = null;
    if (current && current.type && current.type !== 'Unlabelled') selected = current.type;
    else if (room.type && room.type !== 'Unlabelled') selected = room.type;

    var host = document.getElementById('modal-root') || document.body;
    var overlay = document.createElement('div');
    overlay.className = 'a2s-sheet-overlay';
    var types = LB.PICKER_ORDER.slice();
    overlay.innerHTML = '<div class="a2s-sheet" role="dialog" aria-modal="true" aria-label="Label this room">' +
      '<h2 style="margin-top:0">Label this room</h2>' +
      '<p class="a2s-muted" style="font-size:13px;margin:0 0 12px">Room now: <strong>' + esc(room.name || 'Unlabelled') + '</strong>' +
      (room.type && room.type !== 'Unlabelled' ? ' (' + esc(room.type) + ')' : ' (unlabelled)') +
      '. Pick its use — the imposed load and weight it will set are shown before you save. Tap the room again later to change it.</p>' +
      // Full-scan §3.7 — the custom-name input is removed (the
      // typed name added a second naming path for the same room;
      // the use from the list below is the name). The picker
      // still passes custom='' to onPick, so the signature is
      // unchanged for the editor.
      '<div role="group" aria-label="Room use">' +
      types.map(function (t) {
        var info = LB.typeInfo(t);
        return '<button type="button" class="a2s-label-type" data-type="' + esc(t) + '" aria-pressed="' + (selected === t ? 'true' : 'false') + '">' +
          esc(info.picker) + '<span class="a2s-muted">' + esc(LB.weightLabel(info.weight)) + ' weight</span></button>';
      }).join('') + '</div>' +
      '<p class="a2s-formula" data-detail aria-live="polite"></p>' +
      '<div class="a2s-confirm-actions">' +
      // Full-scan §3.7 — two exits become one: "Leave unlabelled"
      // stays (it clears the label AND closes); "Cancel" is
      // removed (tap outside the sheet to dismiss without
      // changing anything).
      '<button type="button" class="a2s-btn" data-act="clear">Leave unlabelled</button>' +
      '<button type="button" class="a2s-btn a2s-btn-primary" data-act="save">Save label</button>' +
      '</div></div>';
    function close() { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }
    var detailEl = overlay.querySelector('[data-detail]');
    var saveBtn = overlay.querySelector('[data-act="save"]');
    function refresh() {
      overlay.querySelectorAll('[data-type]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-type') === selected));
      });
      detailEl.textContent = selected ? labelUseDetail(selected, stairUse) : 'Pick a use above to see the imposed load and weight it will set.';
      saveBtn.disabled = !selected;
    }
    overlay.querySelectorAll('[data-type]').forEach(function (b) {
      b.addEventListener('click', function () {
        selected = b.getAttribute('data-type');
        refresh();
      });
    });
    saveBtn.addEventListener('click', function () {
      if (!selected) return;
      if (saveBtn._a2sBusy) return; // no double-tap while saving
      setBusy(saveBtn, true, 'Saving…');
      close();
      if (opts.onPick) opts.onPick(selected, '');
      setBusy(saveBtn, false);
    });
    var clearBtn = overlay.querySelector('[data-act="clear"]');
    clearBtn.addEventListener('click', function () {
      if (clearBtn._a2sBusy) return;
      setBusy(clearBtn, true, 'Saving…');
      close();
      if (opts.onClear) opts.onClear();
      setBusy(clearBtn, false);
    });
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    host.appendChild(overlay);
    refresh();
  }

  // Room list modal: a way to FIND a room, not the labelling UI
  // itself (ui-redesign-spec §3.4). Tapping a row closes the list
  // and opens that room's picker.
  function openRoomListModal(opts) {
    if (typeof document === 'undefined') return;
    var LB = A2S.labels;
    if (!LB) return;
    var rooms = opts.rooms || [];
    var stairUse = opts.stairUse || 'dwelling';
    var host = document.getElementById('modal-root') || document.body;
    var overlay = document.createElement('div');
    overlay.className = 'a2s-sheet-overlay';
    var rows = rooms.map(function (r, i) {
      var lab = opts.currentLabel ? opts.currentLabel(r.index) : null;
      var type = (lab && lab.type) || r.type || 'Unlabelled';
      var name = (lab && lab.custom) || r.name || ('Room ' + (r.index + 1));
      var state = (lab && lab.type) ? ('Labelled — ' + esc(type) + ' · ' + esc(labelUseShort(type, stairUse))) : 'Unlabelled — no use set yet';
      return '<button type="button" class="a2s-label-type" data-room="' + r.index + '" aria-label="Label ' + esc(name) + '">' +
        esc(name) + '<span class="a2s-muted">' + state + '</span></button>';
    }).join('');
    overlay.innerHTML = '<div class="a2s-sheet" role="dialog" aria-modal="true" aria-label="Rooms on this floor">' +
      '<h2 style="margin-top:0">' + esc(opts.title || 'Rooms on this floor') + '</h2>' +
      (opts.note ? '<p class="a2s-muted" style="font-size:13px;margin:0 0 12px">' + esc(opts.note) + '</p>' : '') +
      (rows || '<p class="a2s-muted">No closed rooms found on this floor yet.</p>') +
      '<div class="a2s-confirm-actions"><button type="button" class="a2s-btn" data-act="close">Close</button></div></div>';
    function close() { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }
    overlay.querySelectorAll('[data-room]').forEach(function (b) {
      b.addEventListener('click', function () {
        var ri = Number(b.getAttribute('data-room'));
        close();
        if (opts.onSelect) opts.onSelect(ri);
      });
    });
    overlay.querySelector('[data-act="close"]').addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    host.appendChild(overlay);
  }

  /* ---------- shared modal (ui-redesign-spec §3.5, Piece 1) ----------
   * openA2sModal(opts) — THE one modal helper every later piece
   * reuses. Do NOT build a new overlay: call this instead.
   *   opts = { title, bodyHTML, actions, wide, modal, onOpen, onClose }
   *   actions: [{ label, kind ('primary'|'danger'|undefined),
   *     onClick(close), close (default true) }]
   *     An action's onClick receives close(); returning false (or
   *     close:false) keeps the modal open — e.g. a failed validation.
   *   wide: roomier sheet (720px) for tables / wide forms.
   *   modal: true = Esc / overlay-click do NOT close (only for work
   *     the user must finish or explicitly cancel, e.g. progress).
   *   onOpen(sheet, close): bind inputs inside the body here.
   *   onClose(): runs when the modal closes, however it closed.
   * Chrome is the .a2s-sheet-overlay / .a2s-sheet pair: bottom sheet
   * on the phone, centred modal at >=900px. Fixed overlay, never
   * pushes content down. 44px targets; focus lands on the primary
   * action (or the first button / field). Returns close().
   */
  // Stage 2 — the open-sheet registry. Every openA2sModal close()
  // is tracked here, so a Stage 2 opener can close whatever sheet
  // is already open first: the workspace never shows two sheets at
  // once (the Stage A phone rule, applied on desktop too). Nested
  // modals that NEED to stack (export scope over the export page,
  // progress over a sheet) do not go through wbOpenStage2Sheet —
  // only the Stage 2 workspace openers do.
  var wbOpenModals = [];
  function wbCloseSheets() {
    wbOpenModals.slice().forEach(function (close) { try { close(); } catch (e) { /* already closed */ } });
  }
  function wbOpenStage2Sheet(opts) {
    wbCloseSheets();
    return openA2sModal(opts);
  }
  function openA2sModal(opts) {
    if (typeof document === 'undefined') return function () {};
    opts = opts || {};
    var host = document.getElementById('modal-root') || document.body;
    var overlay = document.createElement('div');
    overlay.className = 'a2s-sheet-overlay' + (opts.drawer ? ' a2s-overlay-drawer' : '');
    var sheet = document.createElement('div');
    sheet.className = 'a2s-sheet' + (opts.wide ? ' a2s-sheet-wide' : '') + (opts.drawer ? ' a2s-sheet-drawer' : '');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', opts.title || 'Dialog');
    var actionsHTML = (opts.actions || []).map(function (a, i) {
      var kind = a.kind === 'primary' ? ' a2s-btn-primary' : (a.kind === 'danger' ? ' a2s-btn-danger' : '');
      return '<button type="button" class="a2s-btn' + kind + '" data-modal-act="' + i + '">' + esc(a.label) + '</button>';
    }).join('');
    sheet.innerHTML = (opts.title ? '<h2 style="margin-top:0">' + esc(opts.title) + '</h2>' : '') +
      (opts.bodyHTML || '') +
      (actionsHTML ? '<div class="a2s-confirm-actions">' + actionsHTML + '</div>' : '');
    overlay.appendChild(sheet);
    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      var at = wbOpenModals.indexOf(close);
      if (at !== -1) wbOpenModals.splice(at, 1);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('keydown', onKey);
      if (wbPanelEl && wbNarrow) {
        wbModalDepth = Math.max(0, wbModalDepth - 1);
        if (wbModalDepth === 0 && wbHidPanel) wbPanelEl.style.display = '';
      }
      if (opts.onClose) opts.onClose();
    }
    function onKey(e) {
      if (!e) return;
      if (e.key === 'Escape' && !opts.modal) { close(); return; }
      if (e.key !== 'Tab') return;
      // Dialog behaviour (31 Dec, AutoCAD/Prota-style): a modal
      // dialog holds focus until it is confirmed or cancelled — Tab
      // cycles inside the dialog and never escapes to the worksheet
      // behind it. Best-effort in the harness stub, where
      // document.activeElement is untracked (the first Tab then
      // brings focus into the dialog).
      var f = [];
      try { f = sheet.querySelectorAll('button, input, select, textarea, a[href]'); } catch (err) { f = []; }
      f = (f || []).filter(function (el) { return el && !el.disabled; });
      if (!f.length) return;
      var ae = null;
      try { ae = document.activeElement; } catch (err) { ae = null; }
      var idx = -1;
      for (var i = 0; i < f.length; i++) if (f[i] === ae) idx = i;
      if (idx === -1) {
        var first = e.shiftKey ? f[f.length - 1] : f[0];
        if (first && first.focus) { try { first.focus(); } catch (err) { /* focus is best-effort */ } }
        if (e.preventDefault) e.preventDefault();
        return;
      }
      var next = e.shiftKey ? idx - 1 : idx + 1;
      if (next < 0 || next >= f.length) {
        var wrap = next < 0 ? f[f.length - 1] : f[0];
        if (wrap && wrap.focus) { try { wrap.focus(); } catch (err) { /* focus is best-effort */ } }
        if (e.preventDefault) e.preventDefault();
      }
    }
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('keydown', onKey);
    (opts.actions || []).forEach(function (a, i) {
      var b = sheet.querySelector('[data-modal-act="' + i + '"]');
      if (!b) return;
      b.addEventListener('click', function () {
        var r = a.onClick ? a.onClick(close) : undefined;
        if (a.close === false || r === false) return;
        close();
      });
    });
    overlay.addEventListener('click', function (e) { if (e.target === overlay && !opts.modal) close(); });
    host.appendChild(overlay);
    // Workbench <=760px rule (Stage A): a modal/sheet and the
    // properties sheet must not both be usable at once. The modal
    // overlay (z 9998) already covers the sheet (z 9990); this also
    // docks the sheet while any modal is open and restores it when
    // the last modal closes (nested modals share one depth count,
    // so the sheet only returns when all of them are gone). The
    // querySelector guard keeps the harness stub (no
    // document.querySelector) safe — there the patch is a no-op.
    var wbPanelEl = null, wbNarrow = false, wbHidPanel = false;
    try {
      if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        wbPanelEl = document.querySelector('.a2s-wb-panel');
      }
      wbNarrow = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth <= 760 : false;
    } catch (e) { wbPanelEl = null; wbNarrow = false; }
    if (wbPanelEl && wbNarrow) {
      if (wbModalDepth === 0 && wbPanelEl.style.display !== 'none') {
        wbPanelEl.style.display = 'none';
        wbHidPanel = true;
      }
      wbModalDepth++;
    }
    if (opts.onOpen) opts.onOpen(sheet, close);
    var first = sheet.querySelector('.a2s-btn-primary') || sheet.querySelector('.a2s-btn') || sheet.querySelector('input,select');
    if (first && first.focus) { try { first.focus(); } catch (e) { /* focus is best-effort */ } }
    wbOpenModals.push(close);
    return close;
  }

  /* ---------- loading / progress feedback (Piece 1 foundation) ----------
   * Slow actions must never look like the site is hanging. Three
   * shared pieces — reuse them, do not invent a fourth:
   *
   * setBusy(el, busy, busyLabel) — disables a button while its action
   *   runs, swaps in a spinner + short status label (e.g.
   *   "Regenerating…"), restores the original label and enabled state
   *   when done. Safe on any .a2s-btn / button, including one already
   *   busy (a second call while busy is a no-op — no double-tap).
   *   Always pair it: setBusy(btn, true, ...) before the work,
   *   setBusy(btn, false) in both the success and the error path.
   *
   * openProgressModal(opts) — a modal variant on the openA2sModal
   *   chrome for work that takes noticeable time and cannot finish
   *   inline: { title, status, cancellable, onCancel }. Shows an
   *   indeterminate spinner + an honest status line — never a fake
   *   0–100% bar, because the underlying work reports no percentage.
   *   Returns { close, setStatus(text) }. The overlay is informational
   *   only: Esc / overlay-click never close it (opts.modal), and a
   *   Cancel button appears ONLY when cancellable is true and onCancel
   *   is supplied — never a Cancel that does nothing. The rest of the
   *   page stays usable underneath; this modal never blocks the UI.
   *
   * skeletonHTML(lines) — grey-bar placeholder for a panel whose
   *   content is not ready yet (async load). Render this instead of a
   *   blank area; swap in the real content when it arrives.
   */
  function setBusy(el, busy, busyLabel) {
    if (!el) return;
    if (busy) {
      if (el._a2sBusy) return; // already busy — no double-tap
      el._a2sBusy = { html: el.innerHTML, disabled: el.disabled };
      el.disabled = true;
      el.setAttribute('aria-busy', 'true');
      el.innerHTML = '<span class="a2s-spinner" aria-hidden="true"></span> ' + esc(busyLabel || 'Working…');
    } else {
      if (!el._a2sBusy) return;
      el.innerHTML = el._a2sBusy.html;
      el.disabled = el._a2sBusy.disabled;
      el.removeAttribute('aria-busy');
      delete el._a2sBusy;
    }
  }

  function openProgressModal(opts) {
    if (typeof document === 'undefined') return { close: function () {}, setStatus: function () {} };
    opts = opts || {};
    var statusEl = null;
    var actions = [];
    if (opts.cancellable && opts.onCancel) {
      actions.push({
        label: 'Cancel', close: false,
        onClick: function (close) { opts.onCancel(); close(); }
      });
    }
    var close = openA2sModal({
      title: opts.title || 'Working…',
      bodyHTML: '<p style="display:flex;gap:10px;align-items:center;min-height:44px;margin:0">' +
        '<span class="a2s-spinner" aria-hidden="true"></span>' +
        '<span data-progress-status>' + esc(opts.status || 'Working…') + '</span></p>',
      actions: actions,
      modal: true,
      onOpen: function (sheet) { statusEl = sheet.querySelector('[data-progress-status]'); }
    });
    return {
      close: close,
      setStatus: function (text) { if (statusEl) statusEl.textContent = text; }
    };
  }

  function skeletonHTML(lines) {
    var n = Math.max(1, Math.min(6, lines || 3));
    var out = '<div class="a2s-skeleton" aria-hidden="true">';
    for (var i = 0; i < n; i++) out += '<span class="a2s-skeleton-bar"' + (i === n - 1 ? ' style="width:60%"' : '') + '></span>';
    return out + '</div>';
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

  // Binary download (SAF .xlsx): bytes is a Uint8Array.
  function downloadBytes(name, bytes, mime) {
    var blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 600);
  }

  // Stage C — print one sheet (or a filtered selection of sheets)
  // from a persistent off-screen area, not from the page: the
  // workbench shell and any open modal are hidden while
  // body.a2s-printing is set (print CSS in injectStyle). The area
  // keeps its content until the next print, so the test harness
  // (which has no window.print) can inspect what would print.
  function a2sPrintHTML(html) {
    if (typeof document === 'undefined') return;
    var area = document.getElementById('a2s-print-area');
    if (!area) {
      area = document.createElement('div');
      area.id = 'a2s-print-area';
      document.body.appendChild(area);
    }
    area.innerHTML = html;
    var body = document.body;
    function cleanup() {
      if (!body) return;
      body.className = (' ' + (body.className || '') + ' ').replace(' a2s-printing ', ' ').replace(/^\s+|\s+$/g, '');
      if (typeof window !== 'undefined' && window.removeEventListener) { try { window.removeEventListener('afterprint', cleanup); } catch (e) { /* no listener */ } }
    }
    if (body && (' ' + (body.className || '') + ' ').indexOf(' a2s-printing ') === -1) {
      body.className = ((body.className || '') + ' a2s-printing').replace(/^\s+/, '');
    }
    if (typeof window !== 'undefined' && window.addEventListener) { try { window.addEventListener('afterprint', cleanup); } catch (e) { /* no events */ } }
    setTimeout(cleanup, 10000);
    if (typeof window !== 'undefined' && window.print) window.print();
  }

  // Floor slug for file names: 'ground-floor', 'first-floor', …
  function floorSlug(i) {
    return floorName(i).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || ('floor-' + (i + 1));
  }

  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('a2s-views-style')) return;
    var s = document.createElement('style');
    s.id = 'a2s-views-style';
    s.textContent =
      '.a2s-wrap{max-width:1200px;margin:0 auto;padding:16px}' +
      '.a2s-wrap h1{font-family:"Space Grotesk","Geist",sans-serif;color:#1E1B19;margin:8px 0 16px}' +
      '.a2s-wrap h2{font-family:"Space Grotesk","Geist",sans-serif;color:#1E1B19;margin:20px 0 10px}' +
      '.a2s-card{background:#fff;border:1px solid #E4BEB9;border-radius:4px;padding:16px;margin-bottom:16px}' +
      '.a2s-grid{display:grid;grid-template-columns:1fr;gap:16px}' +
      '@media(min-width:900px){.a2s-editor-grid{grid-template-columns:1fr 340px;align-items:start}}' +
      '.a2s-project-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}' +
      '.a2s-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:8px 16px;border:1px solid #E4BEB9;border-radius:4px;background:#fff;color:#1E1B19;font:inherit;cursor:pointer;text-decoration:none}' +
      '.a2s-btn:disabled{opacity:.55;cursor:default}' +
      '.a2s-btn-primary{background:#93000B;border-color:#93000B;color:#fff}' +
      '.a2s-btn-danger{background:#BA1A1A;border-color:#BA1A1A;color:#fff}' +
      '.a2s-btn-dark{background:#93000B;border-color:#93000B;color:#fff}' +
      '.a2s-tabs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}' +
      '.a2s-storey-tabs{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:4px}' +
      '.a2s-storey-tabs .a2s-tab{flex:0 0 auto;white-space:nowrap}' +
      '.a2s-tab{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;border:1px solid #E4BEB9;border-radius:4px;background:#fff;color:#1E1B19;text-decoration:none}' +
      '.a2s-tab[aria-current="page"]{background:#93000B;color:#fff;border-color:#93000B}' +
      '.a2s-badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700}' +
      '.a2s-badge-Draft{background:#FEF3C7;color:#B45309}' +
      '.a2s-badge-Reviewed{background:#E6EEF5;color:#00497F}' +
      '.a2s-badge-Exported{background:#DCFCE7;color:#15803D}' +
      '.a2s-warn{background:#FEF3C7;border:1px solid #B45309;border-radius:4px;padding:10px 12px;color:#B45309;margin:8px 0}' +
      '.a2s-info{background:#E6EEF5;border:1px solid #00497F;border-radius:4px;padding:10px 12px;color:#00497F;margin:8px 0}' +
      '.a2s-error{background:#FFDAD6;border:1px solid #BA1A1A;border-radius:4px;padding:10px 12px;color:#BA1A1A;margin:8px 0}' +
      '.a2s-field{margin-bottom:12px}' +
      '.a2s-field>label{display:block;font-weight:600;margin-bottom:4px;color:#1E1B19}' +
      '.a2s-field input,.a2s-field select{width:100%;min-height:44px;padding:8px 10px;border:1px solid #E4BEB9;border-radius:4px;font:inherit;box-sizing:border-box}' +
      '.a2s-field .a2s-std{font-size:13px;color:#5B403D;margin-top:4px}' +
      '.a2s-field .a2s-field-warn{font-size:13px;color:#B45309;margin-top:4px}' +
      '.a2s-size-row{display:flex;gap:8px;align-items:center}' +
      '.a2s-size-row input{flex:1}' +
      '.a2s-table{width:100%;border-collapse:collapse}' +
      '.a2s-table th,.a2s-table td{border-bottom:1px solid #E4BEB9;padding:8px;text-align:left;vertical-align:top}' +
      '.a2s-table th{color:#5B403D}' +
      '.a2s-dropzone{border:2px dashed #E4BEB9;border-radius:4px;padding:20px;text-align:center;cursor:pointer;margin-bottom:8px}' +
      '.a2s-dropzone.drag{border-color:#93000B;background:#E6EEF5}' +
      '.a2s-muted{color:#5B403D}' +
      '.a2s-thumb{width:100%;border:1px solid #E4BEB9;border-radius:4px;background:#E4BEB9}' +
      '.a2s-toast-fallback{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#33302D;color:#fff;padding:12px 18px;border:1px solid #8F6F6C;border-radius:4px;z-index:9999;max-width:90vw}' +
      '.a2s-confirm-overlay{position:fixed;inset:0;background:rgba(51,48,45,.6);display:flex;align-items:center;justify-content:center;z-index:9998;padding:16px}' +
      '.a2s-confirm{background:#fff;border:1px solid #8F6F6C;border-radius:6px;padding:20px;max-width:440px;width:100%}' +
      '.a2s-confirm-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}' +
      '.a2s-room-row{display:flex;gap:8px;align-items:center;margin-bottom:8px}' +
      // Room labelling sheet (bottom sheet on the phone, centred modal
      // on desktop — ui-redesign-spec §3.4: the picker is a sheet, never
      // another page of lists). Fixed overlay, never pushes content.
      '.a2s-sheet-overlay{position:fixed;inset:0;background:rgba(51,48,45,.6);display:flex;align-items:flex-end;justify-content:center;z-index:9998}' +
      '@media(min-width:900px){.a2s-sheet-overlay{align-items:center;padding:16px}}' +
      // Stage 2 — Stitch modal chrome: surface-container-lowest,
      // 1px outline-variant border (never the darker outline), 6px
      // radius, dark scrim. A drawer sheet docks to the right edge
      // on desktop and stays a bottom sheet on the phone.
      '.a2s-sheet{background:#FFFFFF;border:1px solid #E4BEB9;border-radius:6px 6px 0 0;padding:20px;width:100%;max-width:560px;max-height:88vh;overflow:auto}' +
      // Stage 3 Item 4 — finding 7: sheets open as COMPACT bottom
      // sheets on the phone (the 88vh sheets were the "very large"
      // sheets the live check saw). 42vh is the Item 2 member
      // pop-up's size — the reference for every sheet/modal at
      // 390px; a sheet's content scrolls inside itself.
      '@media(max-width:899px){.a2s-sheet{max-height:42vh}}' +
      // Compact density (31 Dec, owner): a dialog's buttons are
      // compact, not large — 32px, like every other chrome control.
      '.a2s-sheet .a2s-btn,.a2s-sheet-drawer .a2s-btn{min-height:32px;padding:6px 14px;font-size:12px}' +
      '@media(min-width:900px){.a2s-sheet{border-radius:6px}}' +
      '@media(min-width:900px){.a2s-sheet-overlay.a2s-overlay-drawer{align-items:stretch;justify-content:flex-end;padding:0}}' +
      '.a2s-sheet-drawer{border-radius:6px 0 0 6px;max-width:440px;max-height:100vh;height:100%}' +
      '@media(max-width:899px){.a2s-sheet-drawer{border-radius:6px 6px 0 0;max-width:560px;height:auto;max-height:42vh}}' +
      '.a2s-stage2-row{border:1px solid #E4BEB9;border-radius:4px;padding:12px;margin-bottom:12px;background:#FFFFFF}' +
      '.a2s-stage2-row h3{margin:0 0 4px}' +
      '.a2s-label-type{display:block;width:100%;min-height:48px;text-align:left;padding:10px 12px;border:1px solid #E4BEB9;border-radius:4px;background:#fff;font:inherit;cursor:pointer;margin-bottom:8px}' +
      '.a2s-label-type[aria-pressed="true"]{background:#93000B;color:#fff;border-color:#93000B}' +
      '.a2s-label-type .a2s-muted{display:block;font-size:13px;margin-top:2px}' +
      '.a2s-label-type[aria-pressed="true"] .a2s-muted{color:#FFCDC7}' +
      '.a2s-label-row{display:flex;gap:8px;align-items:center;padding:10px 4px;border-bottom:1px solid #E4BEB9;min-height:48px}' +
      '.a2s-label-room{flex:1;min-width:0}' +
      '.a2s-layer-list{display:flex;flex-direction:column;gap:4px}' +
      '.a2s-layer-row{display:flex;gap:8px;align-items:flex-start;min-height:44px;padding:6px 0;cursor:pointer}' +
      '.a2s-layer-row input{width:20px;height:20px;flex:none;margin-top:2px}' +
      '.a2s-stepper{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 16px;padding:0;list-style:none}' +
      '.a2s-step{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:8px 12px;border:1px solid #E4BEB9;border-radius:999px;background:#fff;font-size:13px}' +
      '.a2s-step[aria-current="step"]{background:#93000B;color:#fff;border-color:#93000B;font-weight:700}' +
      '.a2s-step-next{color:#5B403D;background:#FAF2EE}' +
      '.a2s-step-arrow{color:#8F6F6C;font-size:13px}' +
      '.a2s-step a{color:inherit;text-decoration:none}' +
      '.a2s-verdict{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;font-size:13px;font-weight:700;white-space:nowrap}' +
      '.a2s-verdict-pass{background:#DCFCE7;color:#15803D}' +
      '.a2s-verdict-fail{background:#FFDAD6;color:#BA1A1A}' +
      '.a2s-verdict-accepted{background:#FEF3C7;color:#B45309}' +
      '.a2s-verdict-nogeo{background:#E4BEB9;color:#5B403D}' +
      '.a2s-member{border:1px solid #E4BEB9;border-radius:4px;margin-bottom:12px;overflow:hidden}' +
      '.a2s-member-fail{border-color:#BA1A1A}' +
      '.a2s-member-head{padding:12px 16px;background:#FAF2EE;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}' +
      '.a2s-member-body{padding:12px 16px;border-top:1px solid #E4BEB9}' +
      '.a2s-checks{width:100%;border-collapse:collapse;font-size:14px}' +
      '.a2s-checks th,.a2s-checks td{border-bottom:1px solid #E4BEB9;padding:8px;text-align:left;vertical-align:top}' +
      '.a2s-checks th{color:#5B403D;font-size:12px}' +
      '.a2s-check-pass{color:#15803D;font-weight:700}' +
      '.a2s-check-fail{color:#BA1A1A;font-weight:700}' +
      '.a2s-section{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}' +
      '.a2s-section svg{flex:0 0 auto;max-width:100%;height:auto}' +
      '.a2s-section-cap{font-size:13px;color:#5B403D}' +
      '.a2s-fix-row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}' +
      '.a2s-edit-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
      '@media(max-width:480px){.a2s-edit-grid{grid-template-columns:1fr}}' +
      '.a2s-edit-grid input{width:100%;min-height:44px;padding:8px 10px;border:1px solid #E4BEB9;border-radius:4px;font:inherit;box-sizing:border-box}' +
      '.a2s-mustverify{background:#FEF3C7;border:1px solid #B45309;border-radius:4px;padding:10px 12px;color:#B45309;margin:8px 0;font-size:13px}' +
      '.a2s-status{display:flex;flex-wrap:wrap;gap:8px}' +
      '.a2s-status-item{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:8px 12px;border:1px solid #E4BEB9;border-radius:4px;background:#FAF2EE;font-size:13px}' +
      '.a2s-sheet-wide{max-width:720px}' +
      // Design conditions picker (Stage B): two approach cards side
      // by side on desktop, stacked on the phone; the card for the
      // approach in force carries a green left bar + an "In force"
      // badge (never colour alone — the badge says it in words).
      '.a2s-cond-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}' +
      '@media(max-width:760px){.a2s-cond-grid{grid-template-columns:1fr}}' +
      '.a2s-cond-card{border:1px solid #E4BEB9;border-radius:4px;padding:12px;background:#fff}' +
      '.a2s-cond-card-inforce{border-left:5px solid #15803D;background:#DCFCE7}' +
      '.a2s-cond-card h3{margin:0 0 6px;font-size:15px}' +
      '.a2s-cond-badge{display:inline-block;background:#15803D;color:#fff;border-radius:6px;padding:2px 8px;font-size:12px;font-weight:700;margin-left:8px}' +
      '.a2s-cond-card p{margin:6px 0;font-size:13px}' +
      '.a2s-cond-card .a2s-btn{margin-top:8px}' +
      // Loading feedback (Piece 1 foundation): indeterminate spinner
      // for busy buttons / progress modals, grey-bar skeleton for a
      // panel whose content is not ready yet. No fake percentages.
      '.a2s-spinner{display:inline-block;width:16px;height:16px;flex:none;border:2px solid #E4BEB9;border-top-color:#93000B;border-radius:50%;animation:a2s-spin .8s linear infinite;vertical-align:-3px}' +
      '@keyframes a2s-spin{to{transform:rotate(360deg)}}' +
      '.a2s-skeleton{display:flex;flex-direction:column;gap:10px;padding:4px 0}' +
      '.a2s-skeleton-bar{display:block;height:16px;border-radius:6px;background:#E4BEB9}' +
      // Editor workbench (ui-redesign-spec §3.5, Piece 1): canvas
      // toolbar row + overflow menu, and the properties panel — a
      // right column on desktop, a fixed bottom sheet on the phone
      // (never pushes content down; close it to get the canvas back).
      '.a2s-editor-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}' +
      '.a2s-overflow{position:relative}' +
      '.a2s-overflow-menu{position:absolute;right:0;top:48px;background:#fff;border:1px solid #E4BEB9;border-radius:4px;padding:4px;z-index:50;min-width:200px}' +
      '.a2s-overflow-menu .a2s-btn{width:100%;justify-content:flex-start}' +
      '.a2s-panel-close{display:none}' +
      // Fix round W6 (C8): the `.a2s-panel-fab` rules are DELETED
      // here — base `display:none`, the phone
      // `position:fixed;right:16px;bottom:16px;z-index:9990` and
      // the print mention. No element in the codebase ever
      // carried that class (the only Properties FAB is
      // `.a2s-wb-panel-fab`, an in-flow top-bar button — see
      // wbPanelFabStyle), so the floating rule was dead CSS that
      // a code read mistook for the live FAB floating over the
      // bottom nav. Deleting it removes the contradiction at the
      // source: no rule can float a Properties FAB any more.
      // `.a2s-editor-panel` stays: verify-design-ui.cjs asserts
      // its 42vh phone cap, and its rules are untouched.
      '@media(max-width:899px){.a2s-editor-panel{position:fixed;left:0;right:0;bottom:0;max-height:42vh;overflow:auto;background:#fff;border-top:1px solid #E4BEB9;border-radius:6px 6px 0 0;z-index:9990;padding:16px}.a2s-editor-panel-collapsed{display:none}.a2s-panel-close{display:inline-flex}}' +
      '@media print{.a2s-tabs,.a2s-btn,.a2s-stepper,.a2s-toast-fallback,.a2s-confirm-overlay,.a2s-editor-toolbar,.a2s-editor-panel{display:none!important}.a2s-wrap{max-width:none;padding:0}.a2s-card{border:1px solid #999;break-inside:avoid;margin-bottom:12px}.a2s-wrap h1{font-size:20px}}' +
      // Stage C print area: a single sheet (or the filtered
      // selection of sheets) is printed from here, not from the
      // page — the workbench shell and any open modal are hidden
      // while body.a2s-printing is set. The area is filled by
      // a2sPrintHTML and kept until the next print (test-visible).
      '#a2s-print-area{display:none}' +
      '@media print{body.a2s-printing #a2s-print-area{display:block}body.a2s-printing .a2s-wb,body.a2s-printing .a2s-sheet-overlay,body.a2s-printing #modal-root,body.a2s-printing .a2s-toast-fallback{display:none!important}}' +
      '.a2s-kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px 16px;font-size:14px}' +
      '.a2s-kv dt{color:#5B403D;font-size:12px}' +
      '.a2s-kv dd{margin:0;font-weight:600}' +
      '.a2s-col-card{border:1px solid #E4BEB9;border-radius:4px;margin-bottom:12px;overflow:hidden}' +
      '.a2s-col-head{padding:12px 16px;background:#FAF2EE}' +
      '.a2s-col-body{padding:12px 16px;border-top:1px solid #E4BEB9}' +
      '.a2s-formula{font-size:13px;color:#5B403D;margin:6px 0;overflow-wrap:break-word}' +
      '.a2s-table-wrap{overflow-x:auto}' +
      // Stage H — a traced value (formula + substituted numbers)
      // is one long token in places; without break-word it would
      // push the panel past 390px. Same for the kv values.
      '.a2s-kv dd{overflow-wrap:break-word;min-width:0}' +
      '.a2s-check-row{display:flex;gap:8px;align-items:flex-start;min-height:44px}' +
      '.a2s-check-row input{width:20px;height:20px;flex:none;margin-top:2px}' +
      '.a2s-details{border:1px solid #E4BEB9;border-radius:4px;padding:10px 12px;margin:8px 0}' +
      '.a2s-details summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:600}' +
      '.a2s-bbs-line{border-top:1px solid #E4BEB9;padding:8px 0;font-size:13px;line-height:1.5}' +
      '.a2s-detail-svg svg{max-width:100%;height:auto;display:block}' +
      '.a2s-loads-big{font-size:20px;font-weight:700}' +
      // Member list + modals (ui-redesign-spec §3.7, Piece 2): rows
      // are full-width tap targets (56px min-height, >=44px), never
      // colour alone — the verdict words travel with the badge.
      '.a2s-summary-line{font-size:16px;font-weight:700;margin:0 0 8px}' +
      '.a2s-page-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:12px}' +
      '.a2s-page-head h1{margin:0}' +
      '.a2s-filter-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px}' +
      '.a2s-filter[aria-pressed="true"]{background:#93000B;color:#fff;border-color:#93000B;box-shadow:0 0 0 2px #E4BEB9}' +
      '.a2s-member-row{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;justify-content:space-between;width:100%;min-height:56px;text-align:left;padding:12px 14px;border:1px solid #E4BEB9;border-radius:4px;background:#fff;font:inherit;cursor:pointer;margin-bottom:8px;color:#1E1B19}' +
      '.a2s-member-row:hover{border-color:#93000B}' +
      '.a2s-member-row:focus-visible{outline:2px solid #93000B;outline-offset:2px}' +
      // Failing rows are visually distinct, not just a text badge:
      // pale-red fill (#FFDAD6) + red left bar (#BA1A1A). Passing
      // rows keep the normal white. The FAIL/PASS words stay — never
      // colour alone. (Issue 4, owner 31 Dec: the filter "did
      // nothing" to his eye because failing rows looked identical
      // to passing ones — only a pale border differed.)
      '.a2s-member-row-fail{background:#FFDAD6;border-color:#BA1A1A;box-shadow:inset 4px 0 0 #BA1A1A}' +
      '.a2s-member-row-id{font-weight:700}' +
      '.a2s-member-row-sub{color:#5B403D;font-size:13px}' +
      '.a2s-member-row-why{flex-basis:100%;font-size:13px;color:#5B403D}' +
      '.a2s-worst-row{display:block;width:100%;text-align:left;min-height:44px;padding:10px 12px;border:1px solid #B45309;border-radius:4px;background:#FEF3C7;color:#B45309;font:inherit;cursor:pointer;margin-bottom:8px}';
      '.a2s-room-row .a2s-room-name{flex:1}' +
      '.a2s-room-row select{min-height:44px;border:1px solid #E4BEB9;border-radius:4px;padding:6px;font:inherit}';
    // ---- Workbench shell (Stage A; re-skinned to Stitch "Concrete & Vermilion" in Stage 1) ----
    // Light Stitch ribbon + icon-rail tree + properties panel + command line +
    // status bar. The shell wraps the existing project pages; it never
    // re-skins their content. Mobile (<=899px): the rail hides, the
    // tree and the properties panel become fixed bottom sheets that
    // never push content down; the ribbon tabs scroll horizontally.
    s.textContent +=
      // Stage 2 — the FIXED shell (AutoCAD / ProtaStructure
      // convention, 31 Dec): the workbench is a fixed viewport —
      // height 100dvh, no page scroll. The header, ribbon and
      // pipeline stay fixed at the top; the command line and status
      // bar stay fixed at the bottom (they are the last flex
      // children, flex:none). The body fills the middle; the tree,
      // the centre and the panel each scroll inside themselves
      // while the worksheet stays fixed. Only the drawing pans /
      // zooms inside the worksheet.
      '.a2s-wb{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden;background:#FFF8F5;font-family:"Geist",-apple-system,"Segoe UI",Roboto,Arial,sans-serif}' +
      '.a2s-ribbon{background:#FAF2EE;color:#1E1B19;flex:none;border-bottom:1px solid #E4BEB9}' +
      '.a2s-ribbon-tabs{display:flex;gap:2px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding:6px 8px 0;scrollbar-width:none}' +
      '.a2s-ribbon-tab{flex:0 0 auto;min-height:32px;padding:6px 12px;border:1px solid transparent;border-bottom:none;border-radius:4px 4px 0 0;background:transparent;color:#5B403D;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}' +
      '.a2s-ribbon-tab[aria-selected="true"]{background:#93000B;color:#fff;font-weight:700}' +
      // Compact density (31 Dec, owner): Stitch's sizes are the
      // ceiling. The ribbon is COLLAPSED by default — only the
      // category tabs show; the tool groups appear when a category
      // is clicked, so the worksheet is visible on first load. The
      // pipeline strip is ALWAYS visible (full-scan §3.11 keeps it
      // — the parent's verdict: it is in the Stitch design), and
      // the materials line sits at the right of the tabs row.
      '.a2s-ribbon-collapsed .a2s-ribbon-tools{display:none}' +
      // The materials glance at the right of the tabs row (real
      // grades/cover/finishes, never hardcoded): pushed right,
      // one line, scrolls with the tabs if it must.
      // Navigation (31 Dec) — the way back to the workspace, on
      // every non-workspace view: one compact line under the ribbon.
      '.a2s-wb-back{display:flex;align-items:center;gap:8px;padding:6px 12px;background:#FFF8F5;border-bottom:1px solid #E4BEB9}' +
      '.a2s-wb-back a{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#93000B;text-decoration:none;min-height:32px}' +
      '.a2s-wb-back a .material-symbols-outlined{font-size:16px}' +
      // Frame audit #5 — the status details sheet's CSS
      // (.a2s-status-details / .a2s-status-row) was deleted with
      // the sheet (1 Jan 2027, §3.24) — nothing uses it now.
      '.a2s-ribbon-tools{display:flex;flex-wrap:nowrap;gap:4px 20px;align-items:stretch;background:#FAF2EE;padding:4px 12px;overflow-x:auto;-webkit-overflow-scrolling:touch}' +
      '.a2s-ribbon-group{display:flex;flex-direction:column;gap:4px;padding:0 16px 0 0;border-right:1px solid #E4BEB9}' +
      '.a2s-ribbon-group:last-child{border-right:none;padding-right:0}' +
      '.a2s-ribbon-group-label{font-family:"Space Mono",ui-monospace,monospace;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#5B403D}' +
      '.a2s-ribbon-group-tools{display:flex;flex-wrap:wrap;gap:4px}' +
      '.a2s-ribbon-tool{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:4px 8px;border:1px solid #E4BEB9;border-radius:4px;background:#FFFFFF;color:#1E1B19;font:inherit;font-size:12px;cursor:pointer;text-decoration:none;white-space:nowrap}' +
      '.a2s-ribbon-tool .material-symbols-outlined{font-size:16px}' +
      '.a2s-ribbon-tool:hover{border-color:#8F6F6C}' +
      '.a2s-ribbon-tool[aria-pressed="true"]{background:#93000B;border-color:#93000B;color:#fff}' +
      '.a2s-ribbon-tool:disabled{opacity:.45;cursor:default}' +
      // Stage F — the keyboard-shortcut hint in the status bar.
      '.a2s-wb-status-keys{color:#5B403D}' +
      // Stage F — the active draw tool reads as pressed on the
      // editor toolbar (same navy-on-white pressed state as the
      // plan toolbar's own toggles).
      '.a2s-editor-toolbar [aria-pressed="true"]{background:#93000B;color:#fff;border-color:#93000B}' +
      // Stage E — Engineer / Checker role toggle (ribbon) and the
      // checker review box (properties panel). 44px targets, text
      // labels kept on both role buttons.
      '.a2s-role-toggle{display:flex;align-items:center;gap:8px}' +
      '.a2s-role-label{color:#5B403D;font-size:13px}' +
      '.a2s-role-btn{min-height:44px;padding:6px 14px;border:1px solid #E4BEB9;border-radius:4px;background:#1E1B19;color:#E4BEB9;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}' +
      '.a2s-role-btn-on{background:#93000B;border-color:#93000B;color:#fff}' +
      '.a2s-review textarea{width:100%;min-height:44px;font:inherit;padding:8px;border:1px solid #E4BEB9;border-radius:4px;box-sizing:border-box}' +
      '.a2s-ribbon-note{font-size:12px;color:#5B403D;align-self:center}' +
      // Full-scan §3.19 — the tree is the single toggle's panel:
      // open it is 252px; closed it is GONE (0px track, display
      // none on desktop), never a narrow strip of cut-off icons.
      // The top-bar pill is the one toggle. Desktop-only: on the
      // phone the tree is a fixed drawer (sheet-open), untouched
      // by this rule.
      '.a2s-wb-body{flex:1;display:grid;grid-template-columns:0 minmax(0,1fr) auto;align-items:stretch;min-height:0;overflow:hidden}' +
      '@media(min-width:900px){.a2s-wb-body:not(.a2s-wb-tree-open) .a2s-wb-tree{display:none}}' +
      '.a2s-wb-body.a2s-wb-tree-open{grid-template-columns:252px minmax(0,1fr) auto}' +
      '.a2s-wb-centre{min-width:0;min-height:0;overflow-y:auto;padding:0 0 16px}' +
      '.a2s-wb-centre .a2s-wrap{max-width:none;margin:0;padding:16px}' +
      // Worksheet routes: the centre is a fixed flex column (no
      // page scroll) and the wrap is the column the worksheet fills.
      '.a2s-wb-centre-ws{overflow:hidden;display:flex;flex-direction:column;padding:0}' +
      '.a2s-wb-centre-ws .a2s-wrap{flex:1;min-height:0;display:flex;flex-direction:column;padding:0}' +
      '.a2s-wb-stepper{margin:0 16px 4px;flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:4px}' +
      '.a2s-wb-stepper .a2s-step{flex:0 0 auto;min-height:36px;padding:6px 10px}' +
      // Fix round W5 (defect 7) — the tree never scrolls sideways:
      // the floor row's min-content (icon + "Ground floor (Storey
      // 1)" + count + toggle ≈ 289px) is wider than the 280px phone
      // drawer and the 252px desktop tree, so the drawer grew its
      // own horizontal scrollbar. overflow-x:hidden plus ellipsis
      // on the row labels (the full name stays in the title /
      // aria-label) keeps the count and toggle visible.
      '.a2s-wb-tree{background:#fff;border-right:1px solid #E4BEB9;min-height:0;overflow-y:auto;overflow-x:hidden}' +
      '.a2s-wb-tree-rail{display:flex;flex-direction:column;gap:2px;padding:8px 4px}' +
      '.a2s-wb-tree-rail .a2s-wb-tree-label{display:none}' +
      // Fix round W6 (phone tree drawer bug, found by Worker 2,
      // 1 Jan 2027): these three rules hid the children, the
      // toggles and the counts whenever the tree lacked
      // a2s-wb-tree-open — and on the phone the tree NEVER gets
      // that class (the drawer opens with
      // a2s-wb-tree-sheet-open instead), so the drawer showed the
      // storey rows but no member rows, no toggles, no counts:
      // members were unreachable on the phone. The drawer-open
      // class is now exempt too: on the phone the open/closed
      // state of each group is governed by its own `hidden`
      // attribute alone, exactly like the open desktop tree.
      '.a2s-wb-tree:not(.a2s-wb-tree-open):not(.a2s-wb-tree-sheet-open) .a2s-wb-tree-children{display:none}' +
      '.a2s-wb-tree:not(.a2s-wb-tree-open):not(.a2s-wb-tree-sheet-open) .a2s-wb-tree-toggle{display:none}' +
      '.a2s-wb-tree:not(.a2s-wb-tree-open):not(.a2s-wb-tree-sheet-open) .a2s-wb-tree-count{display:none}' +
      '.a2s-wb-tree-open .a2s-wb-tree-rail .a2s-wb-tree-label{display:inline}' +
      '.a2s-wb-tree-btn{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:6px 8px;border:1px solid transparent;border-radius:4px;background:#fff;color:#1E1B19;font:inherit;font-size:12px;cursor:pointer;text-align:left;text-decoration:none;white-space:nowrap;min-width:0}' +
      '.a2s-wb-tree-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}' +
      '.a2s-wb-tree-child>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}' +
      // Full-scan §3.19 — the storey name is a label, not a button
      // (it used to open the floor's tab): same row layout as the
      // tree buttons, without the button affordances.
      '.a2s-wb-tree-name{display:flex;align-items:center;gap:8px;flex:1;min-width:0;min-height:32px;padding:6px 8px;font-size:12px;white-space:nowrap}' +
      '.a2s-wb-tree-btn:hover{background:#FAF2EE}' +
      '.a2s-wb-tree-btn[aria-current="page"]{background:#93000B;color:#fff;font-weight:700}' +
      '.a2s-wb-tree-ico{flex:0 0 28px;width:28px;height:32px;display:inline-flex;align-items:center;justify-content:center;font-size:16px;color:#5B403D}' +
      '.a2s-wb-tree-ico .material-symbols-outlined{font-size:16px}' +
      '.a2s-wb-tree-group{border-top:1px solid #E4BEB9}' +
      '.a2s-wb-tree-group-head{display:flex;align-items:center;gap:4px}' +
      '.a2s-wb-tree-group-head .a2s-wb-tree-btn{flex:1}' +
      '.a2s-wb-tree-toggle{flex:0 0 32px;min-height:32px;border:none;background:transparent;font:inherit;cursor:pointer;color:#5B403D}' +
      '.a2s-wb-tree-children{padding-left:48px}' +
      '.a2s-wb-tree-open .a2s-wb-tree-children{padding-left:12px}' +
      '.a2s-wb-tree-child{display:flex;align-items:center;gap:6px;width:100%;min-height:32px;padding:6px 8px;border:none;border-radius:4px;background:#fff;color:#1E1B19;font:inherit;font-size:12px;cursor:pointer;text-align:left;text-decoration:none}' +
      '.a2s-wb-tree-child .material-symbols-outlined{font-size:16px;flex:0 0 auto}' +
      '.a2s-wb-tree-child:hover{background:#FAF2EE}' +
      '.a2s-wb-tree-child[aria-current="page"]{background:#93000B;color:#fff;font-weight:700}' +
      '.a2s-wb-tree-child-fail{color:#BA1A1A;font-weight:700}' +
      '.a2s-wb-tree-count{flex:0 0 auto;margin-left:auto;color:#5B403D;font-size:12px;white-space:nowrap}' +
      '.a2s-wb-tree-child .a2s-wb-tree-count{font-size:12px}' +
      // Compact density (31 Dec, owner): the right panel is
      // HIDDEN by default on every width — the worksheet is the
      // dominant area on first load. It opens when a member is
      // selected (or the Properties FAB is tapped) and collapses
      // back down on demand. Compact 12px rows inside.
      '.a2s-wb-panel{display:none;width:296px;flex:none;background:#fff;border-left:1px solid #E4BEB9;min-height:0;overflow-y:auto;padding:8px;font-size:12px}' +
      '.a2s-wb-panel.a2s-wb-panel-open{display:block}' +
      '.a2s-wb-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}' +
      '.a2s-wb-panel-head h2{margin:0}' +
      '.a2s-wb-panel-head .a2s-btn{min-height:32px;padding:4px 10px;font-size:12px}' +
      '.a2s-wb-panel-drag{display:none;width:48px;height:6px;border-radius:3px;background:#E4BEB9;margin:0 auto 8px}' +
      '.a2s-wb-panel .a2s-card{margin-bottom:12px}' +
      '.a2s-wb-cmd{flex:none;background:#fff;border-top:1px solid #E4BEB9;padding:4px 12px}' +
      '.a2s-wb-cmd-row{display:flex;gap:8px;align-items:center}' +
      '.a2s-wb-cmd-row label{font-weight:700;color:#1E1B19;flex:none}' +
      '.a2s-wb-cmd-row input{flex:1;min-width:0;min-height:32px;padding:6px 10px;border:1px solid #E4BEB9;border-radius:4px;font:inherit;font-size:12px;box-sizing:border-box}' +
      '.a2s-wb-cmd-row .a2s-btn{min-height:32px;padding:4px 12px;font-size:12px}' +
      '.a2s-wb-cmd-row .a2s-btn .material-symbols-outlined{font-size:16px}' +
      '.a2s-wb-cmd-msg{font-size:12px;margin:4px 0 0;white-space:pre-line}' +
      '.a2s-wb-cmd-msg:empty{margin:0}' +
      '.a2s-wb-cmd-msg-err{color:#BA1A1A}' +
      '.a2s-wb-cmd-msg-ok{color:#15803D}' +
      // Fix round W5 (defect 7) — the status bar WRAPS, like
      // Stitch's own ("flex flex-wrap"): one line cannot hold the
      // five Stitch items at 390px (~1300px of mono text), so the
      // old nowrap + horizontal scroll truncated "✗ FAIL — 16
      // members fail" off the right edge behind an invisible
      // scrollbar. Items stay nowrap individually; the bar grows
      // a second line when it must, and nothing in it is ever cut
      // off or needs a horizontal scroll to reach.
      '.a2s-wb-status{flex:none;display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;background:#FFFFFF;color:#5B403D;font-family:"Space Mono",ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;padding:6px 12px;min-height:32px;border-top:1px solid #E4BEB9}' +
      '.a2s-wb-status>*{flex:0 0 auto;white-space:nowrap}' +
      '.a2s-wb-status a{color:#93000B}' +
      '.a2s-wb-status .a2s-btn{min-height:28px;padding:2px 10px;font-size:12px}' +
      '.a2s-wb-status .a2s-btn .material-symbols-outlined{font-size:16px}' +
      '.a2s-wb-status .a2s-wb-status-next{margin-left:auto}' +
      // Worker 11 (M3/C2, 1 Jan 2027) — the status bar is ONE
      // line at 629 px and 390 px: the verdict / counts /
      // unresolved each carry a short form (shown at <=899 px
      // while the long form hides), the Keys hint hides at
      // <=899 px (keyboard hints are meaningless on touch), and
      // Continue hides at <=480 px (the mobile bottom nav
      // already carries the stages). The long forms stay in the
      // DOM, so the Stitch-5-items pins still read them; the
      // base flex-wrap:wrap stays (an oversized item wraps
      // rather than truncating — the short forms are measured
      // to fit one line instead).
      '.a2s-wb-status-verdict-short{display:none}' +
      '.a2s-wb-status-counts-short{display:none}' +
      '.a2s-wb-status-unres-short{display:none}' +
      '@media(max-width:899px){.a2s-wb-status{padding:4px 12px;min-height:28px;gap:4px 12px}' +
      '.a2s-wb-status-verdict{display:none}.a2s-wb-status-verdict-short{display:inline}' +
      '.a2s-wb-status-counts{display:none}.a2s-wb-status-counts-short{display:inline}' +
      '.a2s-wb-status-unres{display:none}.a2s-wb-status-unres-short{display:inline}' +
      '.a2s-wb-status-keys{display:none}}' +
      '@media(max-width:480px){.a2s-wb-status{font-size:11px;padding:4px 8px;min-height:26px;gap:4px 8px}.a2s-wb-status-next{display:none}}' +
      // Stage D — viewport tabs (one workspace: 2D Plan / 3D Frame /
      // Footings / Roof Truss). The row scrolls horizontally on a
      // phone; every tab is a 44px target with a text label.
      '.a2s-vp-tabs{display:flex;gap:4px;overflow-x:auto;-webkit-overflow-scrolling:touch;margin:0 0 12px;padding:2px;scrollbar-width:none}' +
      '.a2s-vp-tab{flex:0 0 auto;min-height:44px;padding:8px 16px;border:1px solid #E4BEB9;border-bottom:3px solid transparent;border-radius:4px 4px 0 0;background:#fff;color:#1E1B19;font:inherit;cursor:pointer;white-space:nowrap}' +
      '.a2s-vp-tab .material-symbols-outlined{font-size:16px;vertical-align:-4px}' +
      '.a2s-wb-tree-btn .material-symbols-outlined{font-size:16px;flex:0 0 auto}' +
      // LAYER VISIBILITY toggles in the properties panel (the
      // Worksheet Rule: the layer buttons left the canvas).
      '.a2s-layer-btn[aria-pressed="true"]{background:#93000B;color:#fff;border-color:#93000B}' +
      // Member search in the properties panel head.
      '.a2s-wb-panel-search{display:flex;gap:6px;margin-bottom:8px}' +
      '.a2s-wb-panel-search input{flex:1;min-width:0;min-height:32px;padding:6px 8px;border:1px solid #E4BEB9;border-radius:4px;font:inherit;font-size:12px}' +
      '.a2s-wb-panel-search .a2s-btn{min-height:32px;padding:4px 12px;font-size:12px}' +
      '.a2s-vp-tab[aria-selected="true"]{border-color:#93000B;background:#93000B;color:#fff;font-weight:700}' +
      '.a2s-vp-tab:disabled{opacity:.5;cursor:default}' +
      // Stage D — footing plan (the Footings viewport): pads are
      // tappable, failing pads draw red with words, never colour alone.
      '.a2s-footing-plan svg{width:100%;height:auto;display:block}' +
      '.a2s-footing-plan [data-wb-footing]{cursor:pointer}' +
      // Stage D — truss elevation (the Roof Truss viewport): members
      // are tappable; failing members draw red, the selected one blue.
      '.a2s-truss-svg [data-roof-member]{cursor:pointer}' +
      // Stage D — Quick Fix in the properties panel: one tap applies
      // the real Fix-it proposal; the button states the fix.
      '.a2s-quickfix{border:1px solid #B45309;background:#FEF3C7;border-radius:4px;padding:12px;margin:12px 0 0}' +
      '.a2s-quickfix .a2s-btn{width:100%}' +
      // Stage D — Issue Report gate: one row per issue / check.
      '.a2s-issue-row{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;padding:8px 0;border-top:1px solid #E4BEB9}' +
      '.a2s-issue-row:first-of-type{border-top:none}' +
      '.a2s-issue-row .a2s-issue-id{font-weight:700}' +
      '.a2s-issue-row .a2s-issue-why{flex:1;min-width:200px}' +
      '@media(max-width:899px){' +
      // Fixed layout on the phone too: the body is the fixed middle
      // (the tree/panel are bottom sheets when open); the centre is
      // the fixed viewport, scrolling inside itself.
      // Worker 1 follow-up, 1 Jan 2027 (M1) — the body is a flex
      // COLUMN (not display:block) and the centre links are
      // flex:1 with height:auto (not height:100%): the old
      // percentage-height chain collapsed to ~0 height at 629 px,
      // so the worksheet between the storey tabs and the drawing
      // tabs was blank and the plan canvas never appeared. Every
      // link in the chain is flex:1/min-height:0 now, so the body
      // gets real height at any narrow width. (The tree is a
      // position:fixed drawer and the panel fixed/none at this
      // width, so the centre is the body's only in-flow child.)
      '.a2s-wb-body{display:flex;flex-direction:column;overflow:hidden}' +
      '.a2s-wb-centre{flex:1 1 auto;min-height:0;height:auto}' +
      '.a2s-wb-centre-ws{flex:1 1 auto;min-height:0;height:auto;overflow:hidden}' +
      '.a2s-wb-tree{display:block;position:fixed;left:0;top:0;bottom:0;width:280px;max-width:85vw;max-height:none;z-index:9991;border-right:1px solid #E4BEB9;border-top:none;border-radius:0;overflow-y:auto;transform:translateX(-102%);transition:transform 200ms cubic-bezier(0.2,0,0,1)}' +
      '.a2s-wb-tree.a2s-wb-tree-sheet-open{transform:none}' +
      '.a2s-wb-tree-rail .a2s-wb-tree-label{display:inline}' +
      // Fix round W6 — the open drawer uses the open tree's
      // 12px child indent (the base 48px compounds to 96px for
      // member rows in a 280px drawer, squeezing the member id
      // and its pass/fail count off the edge).
      '.a2s-wb-tree.a2s-wb-tree-sheet-open .a2s-wb-tree-children{padding-left:12px}' +
      '.a2s-wb-panel{display:none;position:fixed;left:0;right:0;bottom:0;top:auto;width:auto;max-height:42vh;z-index:9990;border-top:1px solid #E4BEB9;border-radius:6px 6px 0 0;overflow-y:auto}' +
      '.a2s-wb-panel.a2s-wb-panel-open{display:block}' +
      '.a2s-wb-panel.a2s-wb-panel-tall{max-height:42vh}' +
      '.a2s-wb-panel-drag{display:block;touch-action:none;cursor:grab}' +
      '.a2s-wb .a2s-legend{display:none}' +
      // Fix round 3 Worker 4 (J1, 2 Jan 2027) — the phone rule
      // above hid the whole legend, so the overlay count was
      // invisible at 390px even though updateLegend wrote it.
      // While the overlay is on the legend carries
      // a2s-legend-overlay (set in planview updateLegend) and
      // shows — but only its count lines: the static key spans
      // stay hidden on the phone, so the legend is the counts
      // and nothing else at <=899px. Overlay off keeps the old
      // hidden legend (the phone space decision is unchanged).
      '.a2s-wb .a2s-legend.a2s-legend-overlay{display:flex}' +
      '.a2s-wb .a2s-legend.a2s-legend-overlay span:not(.a2s-ov-count){display:none}' +
      // Stage 3 — the tree pill and the Properties FAB live in
      // the fixed top bar now, never floating over the worksheet
      // or the status bar; no fixed positioning is left here.
      // (The phone top bar itself is one compact row — see the
      // max-width:900px rule with the top-bar styles.)
      // Stitch mobile worksheet (390px): no tool rail, no layer
      // toggles; pinch zoom and the compact corner zoom control
      // remain (owner 31 Dec ~23:40). The plan sheet is
      // full-width; storey pills carry the word-form name + the
      // live count (Ground / First / Second — Worker 6, C1/M2,
      // 1 Jan 2027; the old F1/F2/F3 pills were wrong) with the
      // live FAIL count beside them.
      // Fix round 3 Worker 5 (F5, 2 Jan 2027) — the rule that
      // used to sit here, `.a2s-ws-top .a2s-vp-tabs{display:none}`,
      // hid the whole Viewport views tablist at <=899px ("no view
      // controls" on the Stitch mobile worksheet), so on a phone
      // there was NO discoverable path to the 3D Frame view in a
      // fresh session: the tablist IS in the DOM at every width
      // (wbWorksheetTopRowHTML always emits it) but display:none
      // made it invisible and untappable, and no other mobile
      // entry exists — the open-drawings 3D tab only appears once
      // the drawing is already open, the landing 3D button only
      // previews, and the ribbons / tree / command line / bottom
      // nav hold no 3D entry. The tabs are shown now, in a
      // mobile-fitting form: the top row wraps, so the four tabs
      // take a full-width first row (they scroll internally if
      // they ever exceed the width) and the storey pills + FAIL
      // badge keep their own second row on the plan tab. Desktop
      // is unchanged (this block never applies there); the tabs
      // keep the 32px top-row form at every width. The top row
      // is two rows (80px) on the plan tab at <=899px now — the
      // W11 wsTop pin is updated for it, dated here.
      // The storey pills + FAIL badge share the second row: the
      // pills' flex-basis is 0 on the phone, so the row packs as
      // pills (growing, scrolling internally — as before) + badge
      // instead of wrapping the badge onto a third row (the
      // base flex:1 1 auto basis is the pills' content width,
      // ~305px + ~72px badge > 369px at 393px, so without this
      // the badge wrapped and the top row measured 106px, not
      // the 80px the W11 chrome model pins). The selector carries
      // .a2s-ws-top on purpose: the base .a2s-ws-storeys rule sits
      // LATER in this stylesheet than the <=899px block, so a
      // bare .a2s-ws-storeys override would lose the cascade.
      '.a2s-ws-top{flex-wrap:wrap}' +
      '.a2s-ws-top .a2s-vp-tabs{display:flex;flex:1 1 100%;min-width:0}' +
      '.a2s-ws-top .a2s-ws-storeys{flex:1 1 0}' +
      '.a2s-ws .a2s-tool-rail{display:none}' +
      '.a2s-ws-sheet{padding:12px}' +
      '.a2s-ws-sheet-card{max-width:none;padding:8px}' +
      '.a2s-tab-long{display:none}' +
      '.a2s-tab-short{display:inline}' +
      '.a2s-ws-fail{flex:0 0 auto;display:inline;font-family:"Space Mono",ui-monospace,monospace;font-size:12px;font-weight:700;color:#BA1A1A;white-space:nowrap}' +
      '.a2s-ws-standalone{height:440px}' +
      // 3D navigation widget: SMALL on the phone, not hidden — the
      // small-cube rules live after the base cube rules below (they
      // must win the cascade), so this block no longer hides it.
      // Stage 3 Item 2 (finding 5) — the ribbon WRAPS at laptop /
      // phone widths instead of scrolling: the category tabs wrap
      // (View and Export are reachable without horizontal scroll)
      // and the tool row wraps (every tool in the category is
      // visible). The desktop rules keep their scroll.
      // Clean pass (1 Jan 2027) — every chrome row is ONE line: the
      // ribbon tabs and the tool row never wrap, at any width
      // (they scroll horizontally instead). This overrides the Item
      // 4 phone wrap rules — the owner wants one compact line, not
      // wrapped tabs.
      '.a2s-ribbon-tabs{flex-wrap:nowrap;overflow-x:auto}' +
      '.a2s-ribbon-tools{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch}' +
      '.a2s-ribbon-group{flex:0 0 auto}' +
      '.a2s-wb-status .a2s-wb-status-next{margin-left:0}' +
      // Stage D: the viewport tab row scrolls edge-to-edge on a phone.
      '.a2s-vp-tabs{margin-left:-16px;margin-right:-16px;padding-left:16px;padding-right:16px}' +
      // Stage 3 — the mobile bottom nav: five stages in a 56px
      // grid, the last fixed child of the 100dvh shell (command
      // above status above nav). The active stage is red + bold;
      // every item is a 56px touch target with its Material Symbol.
      '.a2s-wb-mnav{flex:none;display:grid;grid-template-columns:repeat(5,1fr);height:56px;background:#fff;border-top:1px solid #E4BEB9}' +
      '.a2s-wb-mnav-item{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:56px;padding:4px 0;background:none;border:none;font:inherit;font-size:11px;line-height:1.2;color:#5B403D;text-decoration:none;cursor:pointer}' +
      '.a2s-wb-mnav-item .material-symbols-outlined{font-size:20px}' +
      '.a2s-wb-mnav-item[aria-current="page"]{color:#93000B;font-weight:700}' +
      // Stage 3 — the mobile back-link top bar: back link (flex-1,
      // truncated) + compact Eng/Chk role control + tree /
      // Properties / Export. The desktop logo, crumb, nav, role
      // toggle and header-collapse button hide on the phone.
      '.a2s-topbar-back{display:inline-flex;flex:1;min-width:0;align-items:center;gap:4px;font-size:12px;font-weight:700;color:#1E1B19;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.a2s-topbar-back .material-symbols-outlined{font-size:16px;flex:0 0 auto}' +
      '.a2s-topbar-back-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      // Fix round W5 (defect 7) — at phone width the name WRAPS
      // onto a second line instead of ellipsising mid-word: the
      // mobile short name is at most ~20 characters, so the bar
      // grows from 48px to at most ~56px — Stitch mobile's own
      // 56px header. The desktop crumb keeps its ellipsis (its
      // short name fits at 1280px).
      '@media(max-width:899px){.a2s-topbar-back-name{overflow:visible;text-overflow:clip;white-space:normal;line-height:1.25}}' +
      // Project scoping (1 Jan 2027) — the top-bar close (×):
      // the mobile variant shows with the phone back link, the
      // desktop variant with the crumb; the min-width:900px block
      // below swaps them.
      '.a2s-topbar-close{display:none}' +
      '.a2s-topbar-close-m{display:inline-flex}' +
      '.a2s-role-toggle-m{display:inline-flex;flex:0 0 auto;border:1px solid #E4BEB9;border-radius:4px;overflow:hidden}' +
      '.a2s-role-btn-m{flex:0 0 auto;min-height:32px;padding:4px 8px;border:none;background:#fff;color:#5B403D;font:inherit;font-size:11px;font-weight:700;cursor:pointer}' +
      '.a2s-role-btn-m.a2s-role-btn-on{background:#93000B;color:#fff}' +
      '.a2s-topbar .a2s-logo{display:none}' +
      '.a2s-topbar .a2s-role-toggle{display:none}' +
      '}' +
      // Stage G — import steps + 3-box report, takedown chain, BBS
      // chips, slab trial, export progress + stamp, check dock,
      // storey stack. Every control is a 44px target; the report
      // boxes stack and the chain wraps at phone width, and nothing
      // here scrolls the page sideways. The import progress
      // steps' CSS (.a2s-import-steps) was deleted with the steps
      // (1 Jan 2027, §3.7).
      '.a2s-import-boxes{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}' +
      '.a2s-import-box{border:1px solid #E4BEB9;border-radius:4px;padding:12px}' +
      '.a2s-import-box h3{margin:0 0 8px;font-size:14px}' +
      '.a2s-import-box ul{margin:0;padding-left:18px;font-size:13px}' +
      '.a2s-chain{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch;margin:8px 0}' +
      '.a2s-chain-step{flex:1 1 160px;min-height:44px;padding:10px 12px;border:1px solid #E4BEB9;border-radius:4px;background:#fff;color:#1E1B19;font:inherit;font-size:13px;cursor:pointer;text-align:left}' +
      '.a2s-chain-step:hover{border-color:#93000B}' +
      '.a2s-chain-step strong{display:block;font-size:13px}' +
      '.a2s-chain-arrow{align-self:center;color:#5B403D;font-weight:700}' +
      '.a2s-trial-select{min-height:44px;padding:8px 10px;border:1px solid #E4BEB9;border-radius:4px;font:inherit;box-sizing:border-box}' +
      '.a2s-trial-select{width:100%;max-width:320px}' +
      '.a2s-check-comment{width:100%;min-height:44px;font:inherit;padding:8px;border:1px solid #E4BEB9;border-radius:4px;box-sizing:border-box}' +
      '.a2s-check-row{display:block;padding:12px 0;border-top:1px solid #E4BEB9}' +
      '.a2s-check-row:first-of-type{border-top:none}' +
      '.a2s-export-progress{margin:8px 0 0}' +
      '.a2s-export-progress progress{width:100%;height:8px}' +
      '.a2s-stamp{font-size:13px;color:#5B403D;margin:8px 0 0}' +
      '.a2s-storey-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 0;border-top:1px solid #E4BEB9}' +
      '.a2s-storey-row:first-of-type{border-top:none}' +
      '.a2s-storey-row input[type="number"]{min-height:44px;padding:8px 10px;border:1px solid #E4BEB9;border-radius:4px;font:inherit;box-sizing:border-box;width:110px}' +
      '@media(max-width:760px){.a2s-import-boxes{grid-template-columns:1fr}.a2s-chain-step{flex:1 1 100%}.a2s-chain-arrow{transform:rotate(90deg)}}' +
      // Stage 1 (Stitch shell) — the project top bar, the
      // drawing-tool rail, section labels, mono figures, and the
      // Material Symbols ligature class. Same tokens as the rest of
      // the shell: 48px white top bar (Stitch h-12), vermilion
      // wordmark + Export, 48px rail with 32px icon buttons
      // (Stitch w-8 h-8), pressed = solid primary.
      '.a2s-topbar{display:flex;align-items:center;gap:16px;min-height:48px;background:#FFFFFF;border-bottom:1px solid #E4BEB9;padding:0 24px;flex:none}' +
      // Stage 3 — the mobile-only chrome: the back-link top bar,
      // the compact role control and the bottom nav are hidden on
      // desktop (their phone rules live in the max-width:899px
      // block ABOVE — so the desktop hide MUST be scoped to
      // min-width:900px. A bare display:none here sits later in the
      // stylesheet than the phone rules and wins the cascade at
      // every width: that is exactly finding 7 (1 Jan 2027) — the
      // bottom nav and the back-link top bar were in the DOM but
      // display:none at 390px. Same for the desktop logo, which
      // the phone block hides: its display lives here too.)
      '@media(min-width:900px){.a2s-topbar-back{display:none}.a2s-role-toggle-m{display:none}.a2s-wb-mnav{display:none}.a2s-topbar .a2s-logo{display:inline-flex}.a2s-tab-short{display:none}.a2s-ws-fail{display:none}.a2s-topbar-close{display:inline-flex}.a2s-topbar-close-m{display:none}}' +
      '.a2s-topbar .a2s-logo{align-items:center;gap:8px;font-family:"Space Grotesk","Geist",sans-serif;font-weight:700;font-size:18px;color:#1E1B19;text-decoration:none;white-space:nowrap;min-height:32px}' +
      '.a2s-topbar .a2s-logo .material-symbols-outlined{color:#93000B}' +
      '.a2s-topbar-crumb{font-family:"Space Mono",ui-monospace,monospace;font-size:12px;color:#5B403D;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}' +
      '.a2s-topbar-nav{display:flex;align-items:center;gap:4px;margin-left:auto}' +
      '.a2s-topbar-nav a{display:inline-flex;align-items:center;min-height:32px;padding:4px 10px;border-radius:4px;color:#5B403D;text-decoration:none;font-size:12px;font-weight:600;white-space:nowrap}' +
      '.a2s-topbar-nav a:hover{color:#1E1B19;background:#FAF2EE}' +
      '.a2s-topbar-nav a[aria-current="page"]{color:#93000B;font-weight:700;box-shadow:inset 0 -3px 0 #93000B}' +
      '.a2s-topbar .a2s-role-toggle{margin-left:8px}' +
      '.a2s-topbar .a2s-btn{flex:none;min-height:32px;padding:4px 12px;font-size:12px}' +
      '.a2s-topbar .a2s-btn .material-symbols-outlined{font-size:16px}' +
      // Chrome collapse (31 Dec, owner): EVERY chrome element has
      // a hide control, and the hidden state leaves a slim fixed
      // strip (never a floating button) to bring it back. The
      // header, command line and status bar stay visible by
      // default — only the ribbon and the panel start collapsed.
      // (Clean pass 1 Jan 2027: the topbar/cmd/status hide controls
      // and their expand strips are removed — §3.10/§3.21 — so the
      // .a2s-topbar-expand / .a2s-wb-*-hidden / .a2s-status-expand
      // rules that lived here are gone with them.)
      // Phone top bar (Stage 3): ONE compact row, never wrapped
      // — the tall wrapping header was half the buried-worksheet
      // problem. The nav links and the crumb hide (the ribbon,
      // tree and bottom nav own navigation on the phone); the
      // logo, role toggle, tree, Properties and Export stay in
      // fixed chrome, scrolling horizontally if they must.
      '@media(max-width:900px){.a2s-topbar{flex-wrap:nowrap;gap:8px;padding:0 16px;overflow-x:auto;scrollbar-width:none}.a2s-topbar-crumb{display:none}.a2s-topbar-nav{display:none}.a2s-topbar .a2s-role-label{display:none}}' +
      // Worker 11 (A5/C2/C3/C7 + C9, 1 Jan 2027) — the pipeline
      // strip is COLLAPSED by default behind the Steps toggle in
      // the ribbon tabs row (wbState.stepsOpen, off): the strip
      // was a second horizontally scrolling row (~1400-1600 px of
      // steps in a ~600 px container at 629 px), cut off at the
      // right edge. When open the steps WRAP (never scroll) in
      // compact 28 px pills, so every step is reachable without
      // scrolling at desktop, 629 px and 390 px.
      '.a2s-ribbon.a2s-steps-collapsed .a2s-pipeline{display:none}' +
      '.a2s-ribbon-steps-toggle{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:6px 12px;margin-left:auto;border:1px solid transparent;border-radius:4px 4px 0 0;background:#FAF2EE;color:#5B403D;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;position:sticky;right:0}' +
      '.a2s-ribbon-steps-toggle .material-symbols-outlined{font-size:16px}' +
      '.a2s-ribbon-steps-toggle[aria-expanded="true"]{background:#93000B;color:#fff;font-weight:700}' +
      // The 10-step pipeline strip with live pass counts.
      '.a2s-pipeline{overflow-x:visible;background:#FAF2EE;border-top:1px solid #E4BEB9;padding:4px 12px}' +
      '.a2s-pipeline .a2s-stepper{margin:0;flex-wrap:wrap;overflow-x:visible}' +
      '.a2s-pipeline .a2s-stepper .a2s-step{min-height:28px;padding:4px 8px;font-size:11px}' +
      // Drawing-tool rail (Stitch left rail, 48px): 32px icon
      // buttons, pressed = solid primary. The five Stitch tools come
      // first; Wall + Pan are the workbench's extra real tools.
      // The rail is collapsible (fixed-layout rule): the collapse
      // button sits at its foot; the expand button lives in the
      // worksheet top row and only shows while collapsed.
      '.a2s-tool-rail{display:flex;flex-direction:column;gap:4px;padding:8px;background:#FFFFFF;border-right:1px solid #E4BEB9;flex:none}' +
      '.a2s-tool-btn{width:32px;height:32px;display:flex;align-items:center;justify-content:center;border:1px solid transparent;border-radius:2px;background:#FFFFFF;color:#1E1B19;font:inherit;cursor:pointer;padding:0}' +
      '.a2s-tool-btn:hover{border-color:#E4BEB9}' +
      '.a2s-tool-btn .material-symbols-outlined{font-size:16px}' +
      '.a2s-tool-btn[aria-pressed="true"]{background:#93000B;color:#fff;border-color:#93000B}' +
      '.a2s-tool-btn:disabled{opacity:.55;cursor:default}' +
      '.a2s-editor-canvas{display:flex;align-items:stretch}' +
      '.a2s-editor-canvas-main{flex:1;min-width:0;position:relative}' +
      // Stitch worksheet (31 Dec): the grid-paper area between the
      // tool rail and the right panel. .cad-grid-bg is the 24px
      // coordinate grid, rgba(143,111,108,0.14) lines. ONE compact
      // row at the top holds the view tabs (left) and the storey
      // buttons (right, with live column counts); the drawing is a
      // white sheet centred below it, inset in the grid paper —
      // it does NOT fill the worksheet. Nothing floats over the
      // plan except the ONE compact zoom control in the corner
      // (owner 31 Dec ~23:40): no floating toolbar, no minimap,
      // no FAB.
      '.cad-grid-bg{background-image:linear-gradient(to right,rgba(143,111,108,0.14) 1px,transparent 1px),linear-gradient(to bottom,rgba(143,111,108,0.14) 1px,transparent 1px);background-size:24px 24px}' +
      '.a2s-ws{flex:1;min-height:0;display:flex;flex-direction:column;background-color:#FFF8F5}' +
      // Footings / roof: the worksheet is a fixed-height block in
      // the scrolling page (lists and inputs live below it).
      '.a2s-ws-standalone{flex:none;height:560px}' +
      '.a2s-ws-head{flex:none;padding:8px 16px 0}' +
      '.a2s-ws-head .a2s-card{margin:0 0 12px}' +
      '.a2s-ws-top{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 12px}' +
      '.a2s-ws-top .a2s-vp-tabs{margin:0;padding:0}' +
      '.a2s-ws-top .a2s-vp-tab{min-height:32px;padding:4px 10px;font-size:12px}' +
      '.a2s-ws-top .a2s-vp-tab .material-symbols-outlined{font-size:16px}' +
      // Fix round W5 (defect 7) — the storeys row claims the free
      // space (flex:1, min-width:0) and the FAIL badge never shrinks
      // (flex:0 0 auto): on a narrow row the badge used to squeeze
      // the storeys container, whose internal scroll then clipped
      // the last tab (F3) out of view. Now the tabs get every spare
      // pixel first; the row scrolls internally only when there are
      // more storeys than fit.
      '.a2s-ws-storeys{flex:1 1 auto;min-width:0;display:flex;gap:4px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}' +
      '.a2s-ws-storeys .a2s-tab{flex:0 0 auto;min-height:32px;padding:4px 10px;font-family:"Space Mono",ui-monospace,monospace;font-size:12px}' +
      '.a2s-ws-storeys .a2s-tab[aria-selected="true"]{background:#93000B;color:#fff;border-color:#93000B;font-weight:700}' +
      // (Stage 3 Item 4 — finding 7: .a2s-tab-short / .a2s-ws-fail
      // hide on DESKTOP only, so the rule lives in the
      // min-width:900px block with the other desktop hides above;
      // the bare rules that used to sit here overrode the phone
      // block and left the drawing tabs with no label at 390px.)
      '.a2s-ws-rail-expand{display:none}' +
      '.a2s-ws-body{flex:1;min-height:0;display:flex;align-items:stretch;position:relative}' +
      '.a2s-ws-sheet{flex:1;min-width:0;display:flex;flex-direction:column;padding:8px;overflow:auto}' +
      '.a2s-ws-sheet-card{margin:auto;width:100%;max-width:768px;background:#FFFFFF;border:1px solid #E4BEB9;border-radius:4px;padding:8px}' +
      // Follow-up round Worker 4 (A1/F2): the FRAME sheet card is
      // top-aligned (margin:0 auto), not vertically centred.
      // margin:auto in the column flex sheet centres the card —
      // and when the card is taller than the sheet (svg + legend +
      // inspector), the overflow splits above and below, pushing
      // the drawing's top above the visible area where the sheet
      // cannot scroll to it. A drawing sheet starts at the top of
      // its scroller. Scoped to the frame route only; the editor
      // keeps its centred card (Worker 1, A2).
      '.a2s-ws-frame .a2s-ws-sheet-card{margin:0 auto}' +
      // Fix round (defect 2) — on the editor the sheet card fills
      // the worksheet width: at desktop widths the 768 px cap
      // shrank the 27.1 m flagship plan ~30% even after the fit
      // was fixed. The other worksheets keep the cap.
      '.a2s-ws-plan .a2s-ws-sheet-card{max-width:none}' +
      // Drawing tabs (AutoCAD / ProtaStructure style, 31 Dec): one
      // tab per open drawing, at the bottom edge of the worksheet
      // (just above the command line). The active tab is vermilion;
      // every tab but the last has a close (×). On the phone the
      // strip scrolls horizontally.
      '.a2s-ws-tabs{flex:none;display:flex;gap:4px;overflow-x:auto;-webkit-overflow-scrolling:touch;background:#FFFFFF;border-top:1px solid #E4BEB9;padding:4px 8px;scrollbar-width:none}' +
      '.a2s-ws-tab-wrap{flex:0 0 auto;display:inline-flex;align-items:stretch}' +
      '.a2s-ws-tab{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:4px 10px;border:1px solid #E4BEB9;border-bottom:3px solid transparent;border-radius:4px 4px 0 0;background:#FAF2EE;color:#1E1B19;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}' +
      '.a2s-ws-tab .material-symbols-outlined{font-size:16px}' +
      '.a2s-ws-tab-active{background:#93000B;border-color:#93000B;color:#fff;font-weight:700}' +
      '.a2s-ws-tab-x{flex:0 0 auto;min-width:28px;min-height:32px;padding:4px 8px;border:1px solid #E4BEB9;border-left:none;border-radius:0 4px 0 0;background:#FAF2EE;color:#5B403D;font:inherit;cursor:pointer}' +
      '.a2s-ws-tab-active + .a2s-ws-tab-x{background:#93000B;border-color:#93000B;color:#fff}' +
      // 3D navigation widget (AutoCAD ViewCube-style, 31 Dec): the
      // ONE floating control allowed on the worksheet, and only in
      // 3D view. It sits in the top-right corner of the worksheet
      // body, clear of the drawing sheet. The cube is a real CSS 3D
      // cube: it turns as the model orbits, and clicking a face
      // snaps the view to that face. Hidden on the phone, where
      // there is no clear corner (the ribbon View tab still offers
      // the presets there).
      // Defect 2 (1 Jan 2027, owner: the cube is cut off at the
      // top-right): the scene was exactly the cube's 56px visual
      // size, but a 56px cube rotated to iso projects to ~79px
      // wide (56 x (cos45 + sin45)), so its corners hung ~8px
      // outside the scene on each side — and with right:28px the
      // cube still clipped at the viewport edge in the owner's
      // screenshot. The scene is now 88px (perspective 440px) with
      // right:48px, so the whole rotated cube fits inside its
      // scene with room to spare and clears the viewport edge and
      // the vertical scrollbar. The cube itself is unchanged
      // (56px, 4px margin); only its invisible scene box and its
      // edge clearance grow. Stitch has no cube dimension to copy
      // (the Stitch cad_editor_desktop screen has no nav cube) —
      // this is an improvement with a reason, not a Stitch match.
      // Follow-up round Worker 4 (A1/F2): the 4px margin did NOT
      // centre the cube — it sat at the scene's top-left, so the
      // rotated cube's corners still poked 9px left and 12px
      // above the 88px scene (Node probe), putting its top corner
      // flush against the worksheet body's top edge. The scene is
      // a flex box now and the cube's margin is 0: centred, the
      // projected cube spans ~4.5–83.5px of the 88px scene, inside
      // it on every side at desktop and at 390px.
      '.a2s-navcube{position:absolute;top:12px;right:48px;z-index:5;display:flex;flex-direction:column;align-items:center;gap:6px}' +
      '.a2s-navcube-scene{width:88px;height:88px;perspective:440px;display:flex;align-items:center;justify-content:center}' +
      '.a2s-navcube-cube{position:relative;width:56px;height:56px;margin:0;transform-style:preserve-3d;transition:transform 200ms cubic-bezier(0.2,0,0,1)}' +
      '.a2s-navcube-face{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;border:1px solid #8F6F6C;border-radius:2px;background:rgba(255,255,255,0.92);color:#1E1B19;font:inherit;font-size:11px;font-weight:700;cursor:pointer;padding:0}' +
      '.a2s-navcube-face:hover{background:#93000B;color:#fff}' +
      // Follow-up round Worker 4 (A1/F2): the visual faces (Back /
      // Left / Bottom — the cube's far side) are spans, not snap
      // targets: no data-navcube-face, no pointer events, so they
      // can never intercept a tap meant for a near face or snap
      // the view. Without them the cube fell apart when orbited
      // past 90° (only Top/Front painted, the far side a hole).
      '.a2s-navcube-face[aria-hidden="true"]{pointer-events:none;cursor:default}' +
      '.a2s-navcube-top{transform:rotateX(90deg) translateZ(28px)}' +
      '.a2s-navcube-bottom{transform:rotateX(-90deg) translateZ(28px)}' +
      '.a2s-navcube-front{transform:translateZ(28px)}' +
      '.a2s-navcube-back{transform:rotateY(180deg) translateZ(28px)}' +
      '.a2s-navcube-right{transform:rotateY(90deg) translateZ(28px)}' +
      '.a2s-navcube-left{transform:rotateY(-90deg) translateZ(28px)}' +
      '.a2s-navcube-iso{min-height:32px;padding:4px 12px;border:1px solid #E4BEB9;border-radius:4px;background:#FFFFFF;color:#1E1B19;font:inherit;font-size:12px;font-weight:600;cursor:pointer}' +
      '.a2s-navcube-iso:hover{border-color:#93000B;color:#93000B}' +
      // Cube correction (31 Dec) — the label is a tooltip, not a
      // stuck caption: hidden until hover (desktop) or tap
      // (:active) shows it, then it hides again.
      '.a2s-navcube-label{display:none;font-family:"Space Mono",ui-monospace,monospace;font-size:11px;color:#5B403D;background:#FFFFFF;border:1px solid #E4BEB9;border-radius:2px;padding:2px 6px;white-space:nowrap}' +
      '.a2s-navcube:hover .a2s-navcube-label{display:block}' +
      '.a2s-navcube:active .a2s-navcube-label{display:block}' +
      // Frame audit #4 — the visible Fit / Zoom +/− cluster, bottom
      // left of the frame worksheet (the one floating control the
      // frame adds beside the cube, top right).
      // Fix 1 (1 Jan, live browser): the orbit hint truncated at
      // the right edge on a narrow window — the cluster now wraps
      // and the hint wraps with it instead of running off-canvas.
      '.a2s-frame-controls{position:absolute;left:12px;bottom:12px;z-index:5;display:flex;align-items:center;flex-wrap:wrap;gap:4px;max-width:calc(100% - 24px);background:#FFFFFF;border:1px solid #E4BEB9;border-radius:4px;padding:4px 8px}' +
      '.a2s-frame-controls .a2s-btn{min-height:32px;padding:4px 8px;font-size:12px}' +
      '.a2s-frame-controls .a2s-btn .material-symbols-outlined{font-size:16px}' +
      '.a2s-frame-zoom{font-family:"Space Mono",ui-monospace,monospace;font-size:12px;min-width:44px;text-align:center}' +
      '.a2s-frame-hint{font-size:12px;color:#5B403D}' +
      // Stage 3 Item 1 — the 2D plan's zoom control: ONE compact
      // floating cluster in the bottom-right corner of the
      // worksheet (owner 31 Dec ~23:40 — overrides Stitch's "no
      // zoom controls" rule; the worksheet rule still holds: this
      // single corner cluster, nothing else on the drawing).
      // Bottom-right, not bottom-left like the frame's cluster:
      // the editor's tool rail owns the left edge. 32px buttons,
      // 12px mono readout — Stitch sizes are the ceiling.
      // Stage 3 Item 1 (owner 31 Dec ~23:40 — OVERRIDES Stitch's
      // "no zoom controls" rule): ONE compact floating zoom control
      // (+/−/Fit + live %) in a corner of the worksheet. Bottom-left
      // at left:60px: it clears the 48px tool rail, mirrors the
      // frame controls, and sits clear of the sheet's right
      // scrollbar (the live check showed the NavCube clipped by
      // that scrollbar at right:12px).
      // Fix round W6 (C6 — surface, do not add duplicates): the
      // the View tool set is the worksheet's VIEW tool set (Pan /
      // Fit / Zoom out / live % / Zoom in), not just a zoom
      // readout — it carries a visible "View" label, and Pan
      // joins it here because the drawing rail (Pan's other home)
      // is hidden on the phone, so this is the only Pan on a
      // 390px screen. flex-wrap: the set is one row on desktop
      // and wraps instead of overflowing the worksheet on the
      // phone (the X/Y readout is the wide item).
      // Worker 1 follow-up, 1 Jan 2027 (A2/M1/M4) — the set is a
      // STATIC footer row of the worksheet (see the HTML move):
      // NO position property at all, so nothing can float it over
      // the plan canvas or the storey tabs at any width. The old
      // absolute rule (left:60px, bottom:12px, max-width) is
      // gone with the ≤899px left:12px rule below it.
      '.a2s-plan-zoom{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:4px;background:#FFFFFF;border-top:1px solid #E4BEB9;padding:4px 12px}' +
      '.a2s-plan-zoom .a2s-btn{min-height:32px;padding:4px 8px;font-size:12px}' +
      '.a2s-plan-zoom .a2s-btn .material-symbols-outlined{font-size:16px}' +
      '.a2s-plan-zoom-pct{font-family:"Space Mono",ui-monospace,monospace;font-size:12px;min-width:44px;text-align:center}' +
      // Worker 11 (M4/C2 + C9, 1 Jan 2027) — the View toolbar is
      // ONE row at narrow widths: it never wraps (a wrapped
      // toolbar cost the worksheet a second 40 px row), it
      // scrolls sideways instead, and the "View" section label
      // hides (the row is the View tool set already). Same
      // pattern as the ribbon tabs row.
      '@media(max-width:899px){.a2s-plan-zoom{flex-wrap:nowrap;overflow-x:auto}.a2s-plan-zoom .a2s-section-label{display:none}}' +
      // Clean pass (1 Jan 2027) — the View set's X/Y readout:
      // same mono 12px as the %, muted, separated from the zoom
      // cluster. The compact "X n · Y n mm" form keeps the whole
      // set inside 390px.
      '.a2s-plan-cursor{font-family:"Space Mono",ui-monospace,monospace;font-size:12px;color:#5B403D;white-space:nowrap;margin-left:4px}' +
      // Cube correction (31 Dec) — SMALL on the phone: roughly
      // half the desktop cube, never wider than ~15% of a 390px
      // viewport (the whole widget stays under 58px wide). These
      // rules sit AFTER the base cube rules, so they win.
      // Defect 2 (1 Jan 2027): the mobile scene was exactly the
      // 28px cube's size, but a 28px cube rotated to iso projects
      // to ~40px wide, so it overflowed the 32px scene by ~4px
      // each side. The mobile scene is now 48px (perspective
      // 240px) and the mobile right edge is set explicitly to
      // 28px (it must NOT inherit the desktop 48px on a 390px
      // viewport) — the rotated cube fits its scene and clears
      // the edge. The cube itself is unchanged (28px, 2px margin).
      // Follow-up round Worker 4 (A1/F2): same centring fix as
      // desktop — the 2px margin left the cube at the scene's
      // top-left and its corners poked 4.5px left / 6.1px above
      // the 48px scene (Node probe). Margin 0 + the base flex
      // centring: the projected cube spans ~4.2–43.8px of the
      // 48px scene, inside it on every side.
      '@media(max-width:899px){.a2s-navcube{gap:4px;right:28px}.a2s-navcube-scene{width:48px;height:48px;perspective:240px}.a2s-navcube-cube{width:28px;height:28px;margin:0}.a2s-navcube-face{font-size:8px}.a2s-navcube-top{transform:rotateX(90deg) translateZ(14px)}.a2s-navcube-bottom{transform:rotateX(-90deg) translateZ(14px)}.a2s-navcube-front{transform:translateZ(14px)}.a2s-navcube-back{transform:rotateY(180deg) translateZ(14px)}.a2s-navcube-right{transform:rotateY(90deg) translateZ(14px)}.a2s-navcube-left{transform:rotateY(-90deg) translateZ(14px)}.a2s-navcube-iso{min-height:28px;padding:2px 8px;font-size:11px}}' +
      // Section labels: UPPERCASE mono/label, never sentence case.
      '.a2s-section-label{font-family:"Space Mono",ui-monospace,monospace;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#5B403D}' +
      // Figures: Space Mono tabular-nums with units.
      '.a2s-num{font-family:"Space Mono",ui-monospace,monospace;font-variant-numeric:tabular-nums}' +
      // Material Symbols Outlined (ligatures, outline style).
      '.material-symbols-outlined{font-family:"Material Symbols Outlined";font-weight:normal;font-style:normal;font-size:24px;line-height:1;letter-spacing:normal;text-transform:none;display:inline-block;white-space:nowrap;word-wrap:normal;direction:ltr;-webkit-font-smoothing:antialiased;font-variation-settings:"FILL" 0,"wght" 400,"GRAD" 0,"opsz" 24}' +
      '@media print{.a2s-topbar,.a2s-tool-rail,.a2s-ribbon,.a2s-wb-tree,.a2s-wb-panel,.a2s-wb-cmd,.a2s-wb-status,.a2s-tree-pill,.a2s-wb-panel-fab,.a2s-wb-stepper,.a2s-vp-tabs,.a2s-wb-mnav,.a2s-plan-zoom,.a2s-frame-controls,.a2s-navcube{display:none!important}.a2s-wb-body{display:block}.a2s-wb-centre .a2s-wrap{max-width:none;padding:0}}' +
      // Fixed-layout collapse (31 Dec): a collapsed panel hides
      // (the grid column closes, the worksheet grows); the
      // Properties FAB reopens it. A collapsed rail hides and the
      // expand button in the top row appears. These rules sit LAST
      // so they win over the phone bottom-sheet display rules.
      '.a2s-wb-panel-collapsed .a2s-wb-panel{display:none}' +
      '.a2s-wb-panel-collapsed .a2s-wb-panel-fab{display:inline-flex}' +
      // Full-scan §3.22 — the rail collapse is removed (the rail
      // is one clean column now), so its CSS is gone with it.
      // Stage 3 Item 2 — the member click pop-up: one small card,
      // 12px text, Stitch tokens (surface-container-lowest white,
      // 1px outline-variant #E7E5E4, 4px radius), compact density.
      // Positioned absolute inside .a2s-ws-body (the inline
      // left/top is the anchor); on the phone it becomes a
      // COMPACT bottom sheet (max 42vh), not the big panel.
      // Worker 7 (A4/H3, 1 Jan 2027) — the per-member edit form
      // is REMOVED from the pop-up (H3): the .a2s-member-pop-edit
      // rules are deleted with it. The form's `1fr 1fr` grid held
      // number inputs with no size attribute, so each input's
      // min-content width (~160px at 12px, default size=20) blew
      // the grid to ~326px against the 246px content box — that
      // is what made the 272px card scroll at ~350-400px live.
      // With the form gone the pop-up shows data only; the
      // one-tap Fix-it path (panel Quick Fix + member-modal
      // [data-fix]) is untouched.
      '.a2s-member-pop{position:absolute;z-index:30;width:272px;max-width:calc(100% - 16px);max-height:calc(100% - 16px);overflow:auto;background:#fff;border:1px solid #E7E5E4;border-radius:4px;box-shadow:0 4px 16px rgba(0,0,0,.14);font-size:12px;line-height:1.45;color:#1F1B19;padding:10px 12px;box-sizing:border-box}' +
      '.a2s-member-pop-head{display:flex;align-items:center;gap:6px;margin-bottom:6px}' +
      '.a2s-member-pop-head .material-symbols-outlined{font-size:18px;color:#5B403D;flex:none}' +
      '.a2s-member-pop-head strong{flex:1;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.a2s-member-pop-head .a2s-verdict{flex:none}' +
      '.a2s-member-pop-x{border:0;background:none;cursor:pointer;font-size:12px;color:#5B403D;padding:2px 4px;flex:none}' +
      '.a2s-member-pop-rows{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin:0 0 6px}' +
      '.a2s-member-pop-row{display:contents}' +
      '.a2s-member-pop-row dt{color:#5B403D}' +
      '.a2s-member-pop-row dd{margin:0;text-align:right;font-family:"Space Mono",ui-monospace,monospace}' +
      '.a2s-member-pop-key{margin:0 0 6px;font-weight:600;background:#F5F2F0;border-radius:4px;padding:4px 6px}' +
      '.a2s-member-pop-note{margin:0 0 6px;color:#5B403D;font-size:11px}' +
      '.a2s-member-pop-actions{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 0}' +
      '.a2s-member-pop-actions .a2s-btn{min-height:28px;padding:4px 10px;font-size:12px}' +
      // Fix round (defect 5, 1 Jan 2027) — the phone sheet was
      // capped at 42vh, but vh measures the LARGE viewport: with
      // the browser's dynamic toolbar showing, 42vh covered about
      // half the VISIBLE height (the live re-check's "about the
      // bottom half"). 42dvh caps it at 42% of the visible height;
      // 42vh stays as the fallback for browsers without dvh.
      '@media(max-width:899px){.a2s-member-pop{position:fixed;left:0!important;right:0;top:auto!important;bottom:0;width:auto;max-width:none;max-height:42vh;max-height:42dvh;border-radius:8px 8px 0 0;z-index:9990}}' +
      // Stage 3 Item 2 (finding 5) — the command line's Run button
      // is icon-only at laptop / phone widths, so the input gets
      // the room its placeholder needs.
      '@media(max-width:899px){.a2s-wb-cmd-row .a2s-btn-label{display:none}}' +
      // ---- Stage 3 Item 4 — the mobile screens re-skin ----
      // The mobile-only chrome below is display:none on desktop and
      // switches on at max-width:899px. Desktop layouts are
      // untouched: nothing here applies at 900px or wider.
      '.a2s-m-head{display:none}' +
      '.a2s-m-search{display:none}' +
      '.a2s-m-checks{display:none}' +
      '.a2s-m-banner{display:none}' +
      '@media(max-width:899px){' +
      '.a2s-m-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:56px;padding:0 4px;margin-bottom:12px;border-bottom:1px solid #E4BEB9}' +
      '.a2s-m-head-logo{display:inline-flex;align-items:center;gap:8px;font-family:"Space Grotesk","Geist",sans-serif;font-weight:700;font-size:18px;color:#1E1B19;text-decoration:none;min-height:32px}' +
      '.a2s-m-head-logo .material-symbols-outlined{color:#93000B}' +
      '.a2s-m-head-actions{display:flex;align-items:center;gap:8px}' +
      '.a2s-m-search{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 10px;margin-bottom:12px;border:1px solid #E4BEB9;border-radius:4px;background:#FFFFFF}' +
      '.a2s-m-search .material-symbols-outlined{color:#5B403D;font-size:20px}' +
      '.a2s-m-search input{flex:1;min-width:0;border:none;outline:none;font:inherit;font-size:14px;background:none}' +
      '.a2s-m-dash-top{display:none}' +
      '.a2s-m-wiz-h1{display:none}' +
      '.a2s-m-set-h1{display:none}' +
      '.a2s-m-card-counts{font-family:"Space Mono",ui-monospace,monospace;font-size:12px;color:#5B403D}' +
      '.a2s-m-set-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}' +
      '.a2s-m-checks{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}' +
      '.a2s-m-chip{display:inline-flex;align-items:center;min-height:32px;padding:4px 10px;border:1px solid #E4BEB9;border-radius:4px;background:#FAF2EE;font-family:"Space Mono",ui-monospace,monospace;font-size:12px;color:#1E1B19}' +
      'button.a2s-m-chip{cursor:pointer;font:inherit;font-family:"Space Mono",ui-monospace,monospace;font-size:12px}' +
      '.a2s-m-chip-warn{background:#FEF3C7;border-color:#F59E0B;color:#92400E}' +
      '.a2s-m-chip-fail{background:#FFDAD6;border-color:#BA1A1A;color:#BA1A1A}' +
      '.a2s-m-chip-pass{background:#DCFCE7;border-color:#15803D;color:#15803D}' +
      '.a2s-m-banner{display:block;padding:10px 12px;margin-bottom:12px;border:1px solid #BA1A1A;border-radius:4px;background:#FFDAD6;font-family:"Space Mono",ui-monospace,monospace;font-size:12px;color:#BA1A1A;text-align:center}' +
      '.a2s-m-export-card .a2s-btn-primary{flex:1;justify-content:center}' +
      '}' +
      // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
      // desktop dashboard carries the project search (the mobile
      // search above is the same input, already wired to filter the
      // cards live). Shown at desktop width too, capped at 480px;
      // the code-filter chips are NOT added — with one implemented
      // code (BS 8110) a filter is meaningless, and the Eurocode 2
      // chip would promise a code that does not exist (H4).
      '@media(min-width:900px){.a2s-m-search{display:flex;max-width:480px}}';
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
    return { name: '' };
    // Removal Worker A (1 Jan 2027, H4 VERIFY FIRST — Profile
    // Email): verified — nothing sends email with it (no mailto:,
    // no fetch/email API anywhere; it was only written by the
    // Settings input and read back to pre-fill it). The field,
    // its handler and this default are gone; profile.name stays
    // (the checker-decision gate). A stored email from an older
    // version just sits unread in localStorage.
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
    // Removal Worker A (1 Jan 2027, H4) — the design-code branch
    // is gone with the select: the engine is BS 8110-only, so
    // prefs.code is always the standard and the warning could
    // never fire honestly.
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

  // Fix round W5 (defect 11) — mirror the engine's buildBeams
  // (js/engine.js): group wall coverage by LINE (one entry per
  // axis-aligned wall line, its segments merged), then join
  // ADJACENT columns on the line when the merged intervals cover
  // the whole span. The old per-segment loop never formed a beam
  // whose ends sit on two collinear segments of one wall line (no
  // column at the joint): on the flagship ground floor it dropped
  // B25 (x 28.8, y 9.65–13.95, 4.3 m — the wall x=28.81 is split
  // at y=12.07 with no column there), so any override on the
  // ground floor showed 90 beams on the dashboard card instead of
  // the engine's 91. Tolerances stay the rebuild's own 0.06 m (a
  // moved/added column may sit slightly off its wall line — the
  // engine's 0.011 m is for its own exact columns). A beam is
  // deduped by geometry, so a column pair shared by two lines
  // a few cm apart is never listed twice.
  function rebuildBeams(floor, columns, prefs) {
    var beams = [];
    var walls = floor.walls || [];
    // Group wall coverage by line: 'h:y' or 'v:x' -> sorted intervals.
    var lines = {};
    walls.forEach(function (w) {
      var horiz = Math.abs(w.y1 - w.y2) < 1e-9;
      var vert = Math.abs(w.x1 - w.x2) < 1e-9;
      if (horiz && !vert) {
        var y = Math.round(w.y1 * 100) / 100;
        (lines['h:' + y] = lines['h:' + y] || []).push([Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)]);
      } else if (vert && !horiz) {
        var x = Math.round(w.x1 * 100) / 100;
        (lines['v:' + x] = lines['v:' + x] || []).push([Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)]);
      }
      // Non-axis-aligned walls are out of scope in v1 (no beams along them).
    });
    function covered(intervals, a, b) {
      var lo = Math.min(a, b), hi = Math.max(a, b);
      var cur = lo;
      var sorted = intervals.slice().sort(function (p, q) { return p[0] - q[0]; });
      for (var i = 0; i < sorted.length; i++) {
        if (sorted[i][0] > cur + 0.06) return false; // gap
        cur = Math.max(cur, sorted[i][1]);
        if (cur >= hi - 0.06) return true;
      }
      return cur >= hi - 0.06;
    }
    Object.keys(lines).forEach(function (key) {
      var parts = key.split(':');
      var isH = parts[0] === 'h';
      var at = parseFloat(parts[1]);
      var onLine = columns.filter(function (c) {
        return isH ? Math.abs(c.y - at) <= 0.06 : Math.abs(c.x - at) <= 0.06;
      });
      onLine.sort(function (a, b) { return isH ? (a.x - b.x) : (a.y - b.y); });
      for (var i = 0; i + 1 < onLine.length; i++) {
        var c1 = onLine[i], c2 = onLine[i + 1];
        var from = isH ? c1.x : c1.y;
        var to = isH ? c2.x : c2.y;
        if (to - from < 0.05) continue;
        if (!covered(lines[key], from, to)) continue;
        beams.push({
          id: '', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, floor: 0,
          size: (prefs && prefs.beamSize) || [225, 450],
          span: Math.round(Math.hypot(c2.x - c1.x, c2.y - c1.y) * 10) / 10
        });
      }
    });
    var seen = {};
    beams = beams.filter(function (bm) {
      var key = [bm.x1, bm.y1, bm.x2, bm.y2].join(',');
      if (seen[key]) return false;
      seen[key] = true;
      return true;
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

  // Stage H — beam-override remap (the Stage F renumbering
  // risk, now fixed): rebuildBeams numbers beams by sort order
  // (y1, x1, y2, x2), so inserting a beam — a hand wall on a new
  // line, a hand column splitting a span — shifts every later
  // beam's id, and a design override keyed 'floor:oldId' would
  // silently land on a DIFFERENT beam. Before the rebuild, match
  // each overridden beam to its new id by the COLUMN PAIR it joins
  // (column ids survive a move; geometry alone would not), with a
  // geometry fallback for beams whose ends moved with a column.
  // A beam that matches neither — a column split it into two
  // segments, so the old member no longer exists as one beam — is
  // left on its old key (today's behaviour, never silently
  // dropped); the engineer re-checks it, and the split is visible
  // in the layout. The shared selection follows the same remap.
  function wbRemapBeamOverrides(project, floorIdx, oldBeams, oldCols, newBeams, newCols) {
    var ov = project.analysis && project.analysis.designOverrides;
    if (!ov || !ov.beams) return;
    function endCols(beams, cols, bm) {
      function near(x, y) {
        var best = null, bestD = 0.06;
        (cols || []).forEach(function (c) {
          var d = Math.hypot(c.x - x, c.y - y);
          if (d <= bestD) { bestD = d; best = c; }
        });
        return best ? best.id : null;
      }
      var a = near(bm.x1, bm.y1), b = near(bm.x2, bm.y2);
      return (a && b) ? [a, b].sort().join('|') : null;
    }
    function geoKey(bm) {
      return Math.round(bm.x1 * 100) + ',' + Math.round(bm.y1 * 100) + ',' + Math.round(bm.x2 * 100) + ',' + Math.round(bm.y2 * 100);
    }
    var newByPair = {}, newByGeo = {};
    (newBeams || []).forEach(function (b) {
      var p = endCols(newBeams, newCols, b);
      if (p && !newByPair[p]) newByPair[p] = b;
      var g = geoKey(b);
      if (!newByGeo[g]) newByGeo[g] = b;
    });
    var moved = {};
    Object.keys(ov.beams).forEach(function (k) {
      var parts = k.split(':');
      if (parts.length < 2 || Number(parts[0]) !== floorIdx) return;
      var oldId = parts.slice(1).join(':');
      var old = null;
      (oldBeams || []).forEach(function (b) { if (b.id === oldId) old = b; });
      if (!old) return;
      var nb = null;
      var op = endCols(oldBeams, oldCols, old);
      if (op && newByPair[op]) nb = newByPair[op];
      else if (newByGeo[geoKey(old)]) nb = newByGeo[geoKey(old)];
      if (!nb || nb.id === oldId) return;
      moved[k] = floorIdx + ':' + nb.id;
    });
    // Move atomically: delete every source first, then write the
    // targets — the shifts chain (old B5 → B6, old B6 → B7), so a
    // one-by-one move would see its own target still occupied and
    // skip. A target already held by an override that is NOT
    // moving keeps its key instead of being clobbered (no data
    // loss either way — the source key is restored).
    var movingOut = {};
    Object.keys(moved).forEach(function (from) { movingOut[from] = ov.beams[from]; delete ov.beams[from]; });
    Object.keys(moved).forEach(function (from) {
      var to = moved[from];
      if (ov.beams[to]) { ov.beams[from] = movingOut[from]; return; }
      ov.beams[to] = movingOut[from];
    });
    if (Object.keys(moved).length) {
      [wbState.selection, wbState.pendingSelection].forEach(function (sel) {
        if (!sel || sel.kind !== 'beam' || sel.floorIndex !== floorIdx) return;
        var selKey = floorIdx + ':' + sel.id;
        if (moved[selKey]) sel.id = moved[selKey].split(':').slice(1).join(':');
      });
    }
  }

  function applyOverrides(project, floorIdx, lay) {
    var ov = project.overrides || {};
    // Stage H — snapshot the engine's beams + column positions
    // BEFORE the move mutation below rewrites them in place; the
    // remap needs the pre-move geometry to recognise a beam after
    // its end column moved.
    var oldBeamsSnap = (lay.beams || []).map(function (b) { return { id: b.id, x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2 }; });
    var oldColsSnap = (lay.columns || []).map(function (c) { return { id: c.id, x: c.x, y: c.y }; });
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
    // Stage F — a hand-drawn wall re-runs the beam rebuild too
    // (the same path an edited member takes, no silent bypass):
    // rebuildBeams runs on the EFFECTIVE floor, so a wall between
    // two existing columns creates the beam between them, and the
    // wall's load flows through the takedown below.
    if (wbAddedWalls(project, floorIdx).length) changed = true;
    lay.columns = cols;
    if (changed) {
      var floor = wbEffectiveFloor(project, floorIdx);
      var rebuiltBeams = rebuildBeams(floor, cols, project.prefs || {});
      // Stage H — renumbering remap (see wbRemapBeamOverrides):
      // a beam inserted before an overridden one shifts its id.
      wbRemapBeamOverrides(project, floorIdx, oldBeamsSnap, oldColsSnap, rebuiltBeams, cols);
      lay.beams = rebuiltBeams;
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
      // Mid-room check (room labelling): a moved or added column
      // sitting strictly inside a labelled High-weight room (living /
      // dining) warns by name. Warn, never block — deviations are
      // always allowed. generateLayout never proposes such a column
      // (candidates sit on wall lines); only a user move/add can
      // land one there, so only user-placed columns are checked.
      try {
        if (A2S.engine && A2S.engine.midRoomViolation) {
          var addedHere = (ov.addedColumns && ov.addedColumns[floorIdx]) || [];
          cols.forEach(function (c) {
            var userPlaced = !!c.moved || addedHere.some(function (a) { return a.id === c.id; });
            if (!userPlaced) return;
            var v = A2S.engine.midRoomViolation(c, floor.rooms, normPrefs(project.prefs));
            if (v && !lay.warnings.some(function (w) { return w.code === 'MID_ROOM_HIGH' && w.message.indexOf(c.id) !== -1; })) {
              lay.warnings.push({ level: 'warn', code: 'MID_ROOM_HIGH', message: 'Column ' + c.id + ' sits in the middle of the ' + v.roomName + ' — move it onto a wall or a corner.' });
            }
          });
        }
      } catch (e) { /* the mid-room check is advisory only */ }
    }
    // F4 (1 Jan 2027) — out-of-footprint check on the FINAL columns,
    // recomputed here on EVERY layout, not only when overrides changed:
    // a generated column can already stand outside the footprint when
    // the drawing carries a detached wall (the engine flags it at
    // generate time), and a move can bring a stray column back inside
    // — so any OUT_OF_FOOTPRINT warning already on the layout is
    // dropped and re-derived from the final columns against the
    // effective floor (stored walls + hand walls, stored rooms), with
    // the engine's columnOutsideFootprint — one definition, two call
    // sites. The warning lands in lay.warnings, the array the editor
    // Warnings button and the Issue gate already read; no new surface.
    // Moved columns already get OFF_WALL above; this check additionally
    // covers hand-ADDED columns (which OFF_WALL never saw — it only
    // runs for c.moved) and generated columns on detached walls.
    try {
      if (A2S.engine && A2S.engine.columnOutsideFootprint) {
        lay.warnings = (lay.warnings || []).filter(function (w) { return w.code !== 'OUT_OF_FOOTPRINT'; });
        var effFloor = wbEffectiveFloor(project, floorIdx);
        cols.forEach(function (c) {
          var chk = A2S.engine.columnOutsideFootprint(c, effFloor.walls || [], effFloor.rooms || []);
          if (chk.outside && !lay.warnings.some(function (w) { return w.code === 'OUT_OF_FOOTPRINT' && w.message.indexOf(c.id) !== -1; })) {
            lay.warnings.push({ level: 'warn', code: 'OUT_OF_FOOTPRINT', message: chk.message });
          }
        });
      }
    } catch (e) { /* the footprint check is advisory only */ }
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
  // A shallow project copy whose storeys carry the resolved
  // per-floor heights (per-floor override → project height → own
  // height → 3.0 m). The stored project is never rewritten — the
  // copy is for display/export only (3D frame, IFC), which read
  // project.storeys heights directly.
  function projectWithResolvedHeights(project) {
    var AN = A2S.analysis;
    var ls = null;
    try { ls = loadsSettings(project); } catch (e) { ls = null; }
    return Object.assign({}, project, {
      storeys: (project.storeys || []).map(function (f, i) {
        var c = Object.assign({}, f);
        c.height = (AN && AN.resolveStoreyHeightM)
          ? AN.resolveStoreyHeightM(ls, f, i)
          : ((typeof f.height === 'number' && isFinite(f.height)) ? f.height : 3.0);
        return c;
      })
    });
  }

  function computeLayouts(project) {
    var prefs = normPrefs(project.prefs);
    // Room labels: re-apply every stored label before any design
    // runs, so a label stored on the project always shows on the
    // rooms it names. Idempotent; never crashes, never invents.
    try {
      if (A2S.labels && A2S.labels.applyLabels) A2S.labels.applyLabels(project);
    } catch (e) { /* labels stay as stored on the rooms */ }
    var AN = A2S.analysis;
    var ls = null;
    try { ls = loadsSettings(project); } catch (e) { ls = null; }
    // Per-storey heights: every layout carries its resolved height
    // (per-floor override → project height → floor's own height →
    // 3.0 m default), so loads, columns, stairs and the BBS all read
    // the same height for a floor. Imported layouts keep their own
    // heights when nothing is entered on the Loads page.
    function resolvedHeight(floor, i) {
      if (AN && AN.resolveStoreyHeightM) return AN.resolveStoreyHeightM(ls, floor, i);
      return (floor && typeof floor.height === 'number' && isFinite(floor.height)) ? floor.height : 3.0;
    }
    // Imported projects (Phase G): the layouts ARE the imported
    // members — never regenerated from walls (there are none).
    if (project.importedLayouts && Array.isArray(project.importedLayouts) && project.importedLayouts.length) {
      return clone(project.importedLayouts).map(function (lay, i) {
        lay.columns = lay.columns || [];
        lay.beams = lay.beams || [];
        lay.warnings = lay.warnings || [];
        lay.stats = lay.stats || computeStats(lay.columns, lay.beams);
        lay.height = resolvedHeight(lay, i);
        return lay;
      });
    }
    var layouts = [];
    for (var i = 0; i < project.storeys.length; i++) {
      var lay = genLayout(project, prefs, i) || {};
      lay.height = resolvedHeight(project.storeys[i], i);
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

  // Stage 2 — the save indicator lives in the status bar and must
  // follow a real save immediately (not only on the next render).
  function wbSetSaved(project) {
    var el = wbState.statusEls && wbState.statusEls.save;
    if (!el) return;
    var saved = 'Not saved yet';
    try {
      if (project && project.updatedAt) {
        var sd = new Date(project.updatedAt);
        if (!isNaN(sd.getTime())) saved = 'Saved · ' + sd.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      }
    } catch (e) { saved = 'Not saved yet'; }
    el.textContent = saved;
  }
  function saveProject(project) {
    project.updatedAt = nowISO();
    storeAPI().saveProject(project);
    wbSetSaved(project);
  }

  /* ---------- workbench shell (Stage A, ui-redesign-spec §2 R1/R5/R9/R10) ----------
   * The shell is chrome, not content: a light Stitch ribbon (one tab's tool
   * groups at a time), a project tree (icon rail on desktop, bottom
   * sheet on the phone), a properties panel (right column / bottom
   * sheet), a command line, and a status bar. It wraps the EXISTING
   * project pages — their content, routes and behaviour stay; only
   * the 13-pill projectTabs row is retired (the tree replaces it)
   * and the per-page analysisStepper call moves into the shell (the
   * stepper itself is unchanged: same steps, same order, same labels,
   * now a compact strip at the top of the centre column).
   *
   * Rules the shell keeps:
   *  - Every ribbon tool navigates to a real route or runs a real
   *    action — no dead buttons. The Stage B placeholder ("Design
   *    conditions — Stage B") was wired in Stage B: the ribbon's
   *    Design and Loads tabs now open the real conditions picker
   *    (openConditionsModal), and the properties panel carries a
   *    Conditions section with the same picker.
   *  - Never default an unknown member to PASS: the tree and the
   *    status bar read the REAL design run (cached per project
   *    state); when the run is unavailable they show "—", not PASS.
   *  - Counts in the status bar use the mockup's slash form
   *    ("Beams 83/91") — never "X of Y", so the design pages' own
   *    one-line summaries stay the only "X of Y" on the page.
   *  - The harness stub has no classList / dataset / insertBefore
   *    and no descendant selectors: shell code uses className
   *    strings, getAttribute/setAttribute, and single-compound
   *    selectors only.
   *  - Mobile overlap (steer 1): the properties sheet (z 9990)
   *    sits below the modal overlay (z 9998) and above page
   *    content, and openA2sModal ALSO closes/docks the sheet on
   *    <=760px while a modal is open (see the patch there) — a
   *    section card / member modal and the properties sheet are
   *    never both usable at once on a narrow viewport.
   */
  var wbState = {
    ribbonTab: 'Home', ribbonPage: '',
    ribbonOpen: false, // Stage 3 — the ribbon is COLLAPSED by
    // default (category tabs only); a tab click or the toggle
    // opens it, so the worksheet is visible on first load.
    stepsOpen: false, // Worker 11 (A5/C2/C3/C7 + C9, 1 Jan 2027)
    // — the 10-step pipeline strip is COLLAPSED by default (0
    // px); the Steps toggle in the ribbon tabs row opens it, so
    // the worksheet dominates on first load. Per-session, never
    // reset by navigation (unlike ribbonOpen).
    ribbonDetails: false, // Frame audit #2 — the materials line +
    // the pipeline strip live behind a Details toggle (off by
    // default), so the expanded ribbon is tabs + tools only.
    treeTouched: false, // Frame audit #5 — the frame route opens
    // the tree on desktop until the user has touched it once.
    lastEditorFloor: null, // Navigation (31 Dec) — the last plan
    // floor the editor showed, so "Back to Editor" returns to the
    // exact floor the user left.
    lastEditorProjectId: null, // Fix round (defect 9, 1 Jan 2027)
    // — the project lastEditorFloor belongs to: the floor must
    // never leak across projects (opening another project after
    // leaving the flagship on floor 1 landed the new project on
    // floor 1 instead of Ground — the item1 stray-fit check caught
    // it). Every lastEditorFloor read is gated on this matching
    // the project being opened.
    lastEditorState: null, // Fix round (defect 9, 1 Jan 2027) —
    // snapshot of the editor workspace taken the moment the user
    // leaves it: {projectId, floor, ribbonTab, selection} —
    // selection is {kind, id, floorIndex} or null. "Back to
    // Editor" restores from it, because the away page can clear
    // the live selection (a background tap on the frame clears
    // wbState.selection by design) and the shell resets the
    // ribbon tab on every page change. Project-scoped: a snapshot
    // from another project never applies (member ids collide
    // across projects).
    role: 'engineer', // Stage E — per-session Engineer/Checker role (never stored on the project)
    selection: null, // {kind:'beam'|'column', id, floorIndex}
    // Stage 3 Item 2 — the Properties panel opens ONLY on demand
    // (the FAB, or the pop-up's "Full detail" button): a member
    // selection never opens it any more — the selection opens the
    // small member pop-up instead. panelCollapsed is the user's
    // explicit hide (Collapse); panelOpen is the explicit open.
    panelOpen: false,
    // Stage 3 Item 2 — the member pop-up: {kind, id, floorIndex,
    // ax, ay} where (ax, ay) is the click point in worksheet-body
    // pixels (the anchor the pop-up sits beside), plus roomIndex
    // for a slab tapped through its room. Per-session only.
    memberPop: null,
    pendingSelection: null, pendingFloor: null, pendingFrameView: null,
    pendingLoadsView: null, pendingMemberModal: null,
    pendingProposalModal: false,
    treeOpen: false, treeGroups: {},
    cmdMsg: '', cmdMsgKind: '',
    cursor: null, zoomPct: null, planOrigin: null, // Stage 3 Item 1 — the plan origin (A/1 grid corner), the datum for the status-bar X/Y
    frameHandle: null, statusEls: null,
    // Stage D — viewport tabs: the plan layer toggles and the picked
    // roof truss survive a tab switch (the same workspace, not a new
    // page), so switching tabs never loses the working context.
    planLayers: null, roofTruss: null,
    // Stage F — canvas patterns, all per-session (never stored on
    // the project): the active draw tool, the live plan handle
    // (registered by the editor render), and the current route
    // context for the keyboard shortcuts. (Stage 1: the whole site
    // is light drafting paper now — the old "Light drafting paper"
    // toggle is gone; the canvas is always white.)
    drawTool: 'select', planHandle: null, keyCtx: null,
    // Stage H — the plan pan/zoom, per project + floor, so a
    // viewport-tab switch never resets it (planview reports the
    // live view through onViewChange; the editor passes it back
    // as initialView). Per-session only, never stored on the
    // project — a saved view is a working position, not model data.
    planViews: {},
    // Stage 2 — in-workspace tools, all per-session: snap on/off
    // for the draw tools, fix proposals dismissed this session
    // (never a silent auto-fix, and never a stored decision), and
    // the undo/redo stacks (snapshots of the model + design
    // overrides, newest last, capped at 30).
    snapOn: true, dismissedFixes: {}, undoStack: [], redoStack: [],
    // Storey overlay (J1, 1 Jan 2027) — per-session VIEW setting
    // only (never stored on the project): when on, the 2D plan
    // ghosts the other storeys over the current one so column
    // positions can be compared across floors.
    overlayStoreys: false,
    // Stage 2 — drawing tabs (AutoCAD-style, 31 Dec): one tab per
    // open drawing, in the order opened; the tab bar is the
    // persistent record of what is open, the top row is the quick
    // switcher. Per-session, never stored on the project.
    wsTabs: [], wsActiveTab: null,
    // Structure-tree highlight (31 Dec): the member group the tree
    // is highlighting on the plan, per-session.
    // {kind:'column'|'beam'|'wall'|'slab'|'stair', floorIndex, ids}
    highlightGroup: null
  };
  var wbCache = { key: '', run: null };
  var wbModalDepth = 0; // openA2sModal nesting, for the <=760px rule

  // Stage H — plan-view store (see wbState.planViews): the view
  // is { ratio, cx, cy } (k/fitK + the model point at the viewport
  // centre), validated on the way in so a corrupt entry can never
  // throw a fit off-screen.
  function wbPlanViewKey(project, floorIdx) { return (project && project.id ? project.id : '?') + ':' + (floorIdx || 0); }
  function wbGetPlanView(project, floorIdx) {
    var v = (wbState.planViews || {})[wbPlanViewKey(project, floorIdx)];
    if (!v || !isFinite(v.ratio) || v.ratio < 0.25 || v.ratio > 8 || !isFinite(v.cx) || !isFinite(v.cy)) return null;
    return v;
  }
  function wbSavePlanView(project, floorIdx, v) {
    if (!v || !isFinite(v.ratio) || v.ratio < 0.25 || v.ratio > 8 || !isFinite(v.cx) || !isFinite(v.cy)) return;
    wbState.planViews = wbState.planViews || {};
    wbState.planViews[wbPlanViewKey(project, floorIdx)] = { ratio: v.ratio, cx: v.cx, cy: v.cy };
  }

  // className helpers (no classList in the harness stub).
  function wbHasClass(el, cls) {
    return !!el && (' ' + (el.className || '') + ' ').indexOf(' ' + cls + ' ') !== -1;
  }
  function wbAddClass(el, cls) {
    if (!el || wbHasClass(el, cls)) return;
    el.className = ((el.className || '') + ' ' + cls).replace(/^\s+/, '');
  }
  function wbRemoveClass(el, cls) {
    if (!el) return;
    el.className = (' ' + (el.className || '') + ' ').replace(' ' + cls + ' ', ' ').replace(/^\s+|\s+$/g, '');
  }

  // Cached design run for the shell (tree counts, status bar,
  // properties panel, command-line member lookup). One entry,
  // keyed by the project inputs that change the run — so the
  // editor's per-click re-renders reuse it, and any saved change
  // (which stamps updatedAt) recomputes it once. Errors are NOT
  // cached: a failed run is retried on the next render.
  function wbDesignRun(project) {
    var key = '';
    try {
      key = (project.id || '') + '|' + (project.updatedAt || '') + '|' +
        JSON.stringify((project.analysis && project.analysis.settings) || null) + '|' +
        JSON.stringify((project.analysis && project.analysis.designSettings) || null) + '|' +
        JSON.stringify((project.analysis && project.analysis.transferProposal) || null) + '|' +
        JSON.stringify((project.analysis && project.analysis.designOverrides) || null) + '|' +
        JSON.stringify(project.overrides || null) + '|' +
        JSON.stringify(project.prefs || null);
    } catch (e) { key = ''; }
    if (key && wbCache.key === key && wbCache.run) return wbCache.run;
    var out = { run: null, error: '' };
    try { out.run = computeDesignFor(project); }
    catch (e) { out.error = e.message || String(e); }
    if (key) wbCache = { key: key, run: out };
    return out;
  }

  // Guided-flow order (spec §3.1 / steer 1): Editor → Loads → Beams
  // → Columns → Slabs → Footings → Lateral → Stairs → Roof → Frame
  // → Detailing → Review → Export.
  var WB_FLOW = [
    { key: 'editor', label: 'Editor', route: 'editor' },
    { key: 'loads', label: 'Loads', route: 'loads' },
    { key: 'beams', label: 'Beams', route: 'beams' },
    { key: 'columns', label: 'Columns', route: 'columns' },
    { key: 'slabs', label: 'Slabs', route: 'slabs' },
    { key: 'footings', label: 'Footings', route: 'footings' },
    { key: 'lateral', label: 'Lateral', route: 'lateral' },
    { key: 'stairs', label: 'Stairs', route: 'stairs' },
    { key: 'roof', label: 'Roof', route: 'roof' },
    { key: 'frame', label: 'Frame', route: 'frame' },
    { key: 'detailing', label: 'Detailing', route: 'detailing' },
    { key: 'report', label: 'Report', route: 'report' },
    { key: 'export', label: 'Export', route: 'export' }
  ];
  function wbNextStep(active) {
    var idx = -1;
    WB_FLOW.forEach(function (f, i) { if (f.key === active) idx = i; });
    if (idx === -1 || idx + 1 >= WB_FLOW.length) return null;
    return WB_FLOW[idx + 1];
  }
  function wbDefaultTab(active) {
    if (active === 'editor') return 'Model';
    if (active === 'loads') return 'Loads';
    if (active === 'beams' || active === 'columns' || active === 'slabs' || active === 'footings' || active === 'stairs' || active === 'roof' || active === 'lateral') return 'Design';
    if (active === 'frame') return 'Design';
    // Full-scan §3.17 — the Export tab is removed, so its old
    // routes default elsewhere: detailing / report to Design
    // (its Detailing + Report links), export / issue to
    // Home. No route defaults to a tab with no button.
    if (active === 'detailing' || active === 'report') return 'Design';
    if (active === 'export' || active === 'issue') return 'Home';
    return 'Home';
  }

  // ---- Stage D — viewport tabs (one workspace) ----
  // The Editor plan, the 3D Frame, the Footings plan and the Roof
  // truss elevation are TABS in the same viewport, not separate
  // pages: the same ribbon, tree, properties panel, status bar and
  // command line on every tab. A tab tap navigates to the sibling
  // route (the deep link for that view), but the selection, the
  // storey and the context travel with it through wbState — the
  // panel, the status bar and the command line never reset.
  var WB_VIEWPORT_TABS = [
    { key: 'plan', label: '2D Plan', route: 'editor', icon: 'map' },
    { key: 'frame', label: '3D Frame', route: 'frame', icon: 'view_in_ar' },
    { key: 'footings', label: 'Footings', route: 'footings', icon: 'foundation' },
    { key: 'roof', label: 'Roof Truss', route: 'roof', icon: 'roofing' }
  ];
  function wbViewportTabsHTML(activeKey) {
    return '<div class="a2s-vp-tabs" role="tablist" aria-label="Viewport views">' +
      WB_VIEWPORT_TABS.map(function (t) {
        return '<button type="button" class="a2s-vp-tab" role="tab" data-wb-vp-tab="' + t.key + '" aria-selected="' + (t.key === activeKey) + '" title="' + esc(t.label) + '"><span class="material-symbols-outlined" aria-hidden="true">' + t.icon + '</span>' + esc(t.label) + '</button>';
      }).join('') + '</div>';
  }
  // Stitch worksheet top row (31 Dec): ONE compact row on the grid
  // background, above the drawing — view buttons left, storey
  // buttons right (editor only) with LIVE column counts from the
  // layout (never Stitch's static counts), and the live FAIL count
  // as a phone-only badge (the mobile code shows the pills + FAIL,
  // no view controls). The rail expand button only shows while the
  // rail is collapsed.
  function wbWorksheetTopRowHTML(activeKey, project, layouts, currentFloor) {
    var storeys = '';
    var failBadge = '';
    if (activeKey === 'plan') {
      var counts = wbFloorCounts(layouts);
      storeys = '<div class="a2s-ws-storeys" role="tablist" aria-label="Storeys">' +
        (project.storeys || []).map(function (f, i) {
          var cols = (counts[i] && counts[i].cols) || 0;
          // Worker 6 (C1/M2, 1 Jan 2027): BOTH spans carry the
          // word-form name + the live count — the long/short CSS
          // toggle only decides which span is visible, so the
          // VISIBLE text is 'Ground (22)' / 'First (26)' /
          // 'Second (26)' at every width. The old long label was
          // shortFloorName ('2nd', '3rd') and the old short label
          // was 'F1'/'F2'/'F3' — both wrong at every width.
          var longLabel = floorShortName(i) + ' (' + cols + ')';
          var shortLabel = floorShortName(i) + ' (' + cols + ')';
          return '<button type="button" class="a2s-tab" role="tab" data-floor="' + i + '" aria-selected="' + (i === currentFloor) + '"' + (i === currentFloor ? ' aria-current="page"' : '') + ' title="' + esc(f.name || floorName(i)) + '" aria-label="' + esc((f.name || floorName(i)) + ' — ' + cols + ' columns') + '"><span class="a2s-tab-long">' + esc(longLabel) + '</span><span class="a2s-tab-short">' + esc(shortLabel) + '</span></button>';
        }).join('') + '</div>';
      var fails = 0;
      try {
        var sum = wbDesignRun(project).run.design.summary;
        if (sum) fails = (sum.beamsFail || 0) + (sum.columnsFail || 0) + (sum.slabsFail || 0) + (sum.footingsFail || 0);
      } catch (e) { fails = 0; }
      if (fails > 0) failBadge = '<span class="a2s-ws-fail">✗ ' + fails + ' FAIL</span>';
    }
    // Full-scan §3.18 — the top row is one compact line, always
    // visible: no "View" expand button, no collapse chevron, no
    // "› Tools" rail-expand button. The view tabs and storey
    // buttons are never hidden (Stitch shows them always), and
    // the 48px tool rail is never hidden either.
    return '<div class="a2s-ws-top">' +
      wbViewportTabsHTML(activeKey) +
      storeys + failBadge +
      '</div>';
  }
  // Bind the tab row on one of the four viewport routes. `floor` is
  // the storey the tab switch must land on (the editor's current
  // floor, the selection's floor on the frame, ground on footings,
  // the top floor on the roof) — it travels as pendingFloor, so the
  // next route opens on the same storey. The selection travels as
  // pendingSelection on the two routes that highlight it (editor /
  // frame); the panel shows wbState.selection on every route
  // without it.
  function wbBindViewportTabs(rootEl, project, activeKey, ctx, floor) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    rootEl.querySelectorAll('[data-wb-vp-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-wb-vp-tab');
        if (!key || key === activeKey) return;
        var tab = null;
        WB_VIEWPORT_TABS.forEach(function (t) { if (t.key === key) tab = t; });
        if (!tab) return;
        if (isFinite(floor)) wbState.pendingFloor = floor;
        if (tab.route === 'editor' || tab.route === 'frame') {
          wbState.pendingSelection = wbState.selection
            ? { kind: wbState.selection.kind, id: wbState.selection.id, floorIndex: wbState.selection.floorIndex }
            : null;
        } else {
          wbState.pendingSelection = null;
        }
        go(ctx, '#/app/project/' + project.id + '/' + tab.route);
      });
    });
  }

  // ---- drawing tabs (AutoCAD / ProtaStructure style, 31 Dec) ----
  // One tab per open drawing, at the bottom edge of the worksheet
  // (just above the command line). The tab bar is the persistent
  // record of what is open; the top row is the quick switcher.
  // The route render is the single sync point: every worksheet
  // route opens its own tab when it renders, so the tabs and the
  // top row can never drift. Opening a drawing from anywhere else
  // (the top-row storey buttons, the tree, the command line, a
  // member jump) navigates to its route, which opens the tab.
  function wbWsTabLabel(key) {
    if (key.indexOf('plan:') === 0) {
      var i = parseInt(key.slice(5), 10);
      // Worker 6 (C1/M2, 1 Jan 2027): word-form names, matching
      // the landing preview — 'First Floor', 'Second Floor'
      // (was shortFloorName: '2nd Floor', '3rd Floor').
      return i === 0 ? 'Ground Plan' : floorShortName(i) + ' Floor';
    }
    return { frame: '3D Frame', footings: 'Footings', roof: 'Roof Truss' }[key] || key;
  }
  // Stage 3 Item 2 (finding 5) — the short drawing-tab label for
  // laptop / phone widths (the long/short span pattern the storey
  // buttons already use): "Ground Plan" → "Ground", "First Floor" →
  // "First", "Roof Truss" → "Roof", so all six tabs fit without the
  // bar truncating to "3rd Flo…". (Worker 6, C1/M2, 1 Jan 2027:
  // the short label is the word-form name now, never '2nd'/'3rd'.)
  function wbWsTabShortLabel(key) {
    if (key.indexOf('plan:') === 0) {
      var i = parseInt(key.slice(5), 10);
      // Worker 6 (C1/M2, 1 Jan 2027): word-form names — 'First',
      // 'Second' (was shortFloorName: '2nd', '3rd').
      return i === 0 ? 'Ground' : floorShortName(i);
    }
    return { frame: '3D Frame', footings: 'Footings', roof: 'Roof' }[key] || key;
  }
  function wbOpenWsTab(key, activate) {
    wbState.wsTabs = wbState.wsTabs || [];
    var found = false;
    wbState.wsTabs.forEach(function (t) { if (t.key === key) found = true; });
    if (!found) wbState.wsTabs.push({ key: key });
    // Frame audit #5 — seeding every drawing opens them without
    // moving the active tab (activate:false); the default stays
    // "the opened tab becomes active".
    if (activate !== false) wbState.wsActiveTab = key;
  }
  function wbWsTabsHTML() {
    var tabs = wbState.wsTabs || [];
    if (!tabs.length) return '';
    function wsTabIcon(key) {
      if (key.indexOf('plan:') === 0) return 'map';
      if (key === 'frame') return 'view_in_ar';
      if (key === 'footings') return 'foundation';
      if (key === 'roof') return 'roofing';
      return 'description';
    }
    return '<div class="a2s-ws-tabs" role="tablist" aria-label="Open drawings">' +
      tabs.map(function (t) {
        var active = t.key === wbState.wsActiveTab;
        var label = wbWsTabLabel(t.key);
        var shortLabel = wbWsTabShortLabel(t.key);
        return '<span class="a2s-ws-tab-wrap" data-ws-tab-wrap="' + esc(t.key) + '">' +
          '<button type="button" class="a2s-ws-tab' + (active ? ' a2s-ws-tab-active' : '') + '" role="tab" data-ws-tab="' + esc(t.key) + '" aria-selected="' + active + '" title="' + esc(label) + '"><span class="material-symbols-outlined" aria-hidden="true">' + wsTabIcon(t.key) + '</span><span class="a2s-tab-long">' + esc(label) + '</span><span class="a2s-tab-short">' + esc(shortLabel) + '</span></button>' +
          (tabs.length > 1 ? '<button type="button" class="a2s-ws-tab-x" data-ws-tab-close="' + esc(t.key) + '" aria-label="Close ' + esc(label) + '">×</button>' : '') +
          '</span>';
      }).join('') + '</div>';
  }
  function wbSyncWsTabMarks(rootEl) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    rootEl.querySelectorAll('[data-ws-tab]').forEach(function (b) {
      var on = b.getAttribute('data-ws-tab') === wbState.wsActiveTab;
      b.setAttribute('aria-selected', String(on));
      if (on) wbAddClass(b, 'a2s-ws-tab-active'); else wbRemoveClass(b, 'a2s-ws-tab-active');
    });
  }
  // Switch to a tab: navigate unless already looking at that
  // drawing (then switch the storey in place — go() would be a
  // no-op, the hash does not change — or just move the active mark).
  function wbWsTabGo(key, rootEl, project, ctx, active) {
    wbOpenWsTab(key);
    var isPlan = key.indexOf('plan:') === 0;
    var target = isPlan ? 'editor' : key;
    if (target === active) {
      if (isPlan && rootEl) {
        var curBtn = rootEl.querySelector('[data-floor][aria-selected="true"]');
        var curFi = curBtn ? parseInt(curBtn.getAttribute('data-floor'), 10) : null;
        var wantFi = parseInt(key.slice(5), 10);
        if (curFi !== wantFi) {
          wbState.pendingFloor = wantFi;
          wbState.pendingSelection = null;
          // A selection on another floor must not yank the floor
          // back (the editor restores a selection only on its own
          // floor — see the route init).
          if (wbState.selection && wbState.selection.floorIndex !== wantFi) wbState.selection = null;
          if (A2S.routes && A2S.routes['app/project/:id/editor']) A2S.routes['app/project/:id/editor'](rootEl, ctx);
          return;
        }
      }
      wbSyncWsTabMarks(rootEl);
      return;
    }
    if (isPlan) {
      var fi = parseInt(key.slice(5), 10);
      wbState.pendingFloor = fi;
      wbState.pendingSelection = null;
      if (wbState.selection && wbState.selection.floorIndex !== fi) wbState.selection = null;
    }
    go(ctx, '#/app/project/' + project.id + '/' + target);
  }
  // Close a tab. The last open tab cannot be closed. Closing the
  // active tab activates the neighbour to the left (else the first);
  // closing a background tab drops it in place.
  function wbCloseWsTab(key, rootEl, project, ctx, active) {
    var tabs = wbState.wsTabs || [];
    if (tabs.length <= 1) return;
    var idx = -1;
    tabs.forEach(function (t, i) { if (t.key === key) idx = i; });
    if (idx === -1) return;
    tabs.splice(idx, 1);
    if (wbState.wsActiveTab === key) {
      var next = tabs[Math.max(0, idx - 1)];
      wbWsTabGo(next.key, rootEl, project, ctx, active);
      return;
    }
    if (rootEl) {
      var xBtn = rootEl.querySelector('[data-ws-tab-close="' + key + '"]');
      if (xBtn && xBtn.parentNode && xBtn.parentNode.parentNode) xBtn.parentNode.parentNode.removeChild(xBtn.parentNode);
      if (tabs.length <= 1) {
        rootEl.querySelectorAll('[data-ws-tab-close]').forEach(function (b) { b.style.display = 'none'; });
      }
    }
  }
  // Structure-tree highlight (31 Dec): the member group the tree
  // is highlighting on the plan. Columns/beams highlight by id;
  // walls and stairs highlight whole; slabs highlight their room
  // panels (a slab IS a room panel on the plan).
  function wbTreeHighlightFor(project, layouts, kind, fi) {
    var ids = [];
    if (kind === 'column' || kind === 'beam') {
      var lay = (layouts || [])[fi];
      var list = lay ? (kind === 'column' ? lay.columns : lay.beams) : null;
      (list || []).forEach(function (m) { ids.push(m.id); });
      return { kind: kind, floorIndex: fi, ids: ids };
    }
    if (kind === 'slab') {
      var floor = (project.storeys || [])[fi];
      (floor && floor.rooms ? floor.rooms : []).forEach(function (r, ri) { ids.push(ri); });
      return { kind: kind, floorIndex: fi, ids: ids };
    }
    return { kind: kind, floorIndex: fi, ids: [] };
  }

  // Navigation (31 Dec): "Back to Editor" returns to the exact
  // workspace state left — the selection's floor, else the last
  // plan floor the editor showed. The selection itself survives
  // in wbState (the editor restores it on its own floor).
  function wbGoEditor(project, ctx) {
    // Fix round (defect 9, 1 Jan 2027) — restore the exact editor
    // state: a live selection wins (it is the user's newest
    // choice, e.g. a member picked on the frame); when the away
    // page cleared it (a background tap clears the selection by
    // design), the snapshot taken when the editor was left stands
    // in, so the return still lands on the same member. The floor
    // follows the selection, else the snapshot floor, else the
    // last editor floor. Same-project only: a snapshot from
    // another project never applies. The ribbon category is
    // restored by wbShellOpen from the same snapshot.
    // H8 follow-up (1 Jan 2027) — the live selection is project-
    // scoped too: a selection from another project is cleared
    // here, not carried into this project's floor.
    if (wbState.selection && wbState.selection.projectId && wbState.selection.projectId !== project.id) wbState.selection = null;
    var snap = wbState.lastEditorState;
    if (!wbState.selection && snap && snap.projectId === project.id && snap.selection) {
      wbState.selection = { kind: snap.selection.kind, id: snap.selection.id, floorIndex: snap.selection.floorIndex, projectId: project.id };
    }
    var fi = 0;
    if (wbState.selection) fi = wbState.selection.floorIndex || 0;
    else if (snap && snap.projectId === project.id && snap.floor != null) fi = snap.floor;
    else if (wbState.lastEditorFloor != null && wbState.lastEditorProjectId === project.id) fi = wbState.lastEditorFloor;
    else if (wbState.pendingFloor != null) fi = wbState.pendingFloor;
    wbState.pendingFloor = fi;
    if (wbState.selection && wbState.selection.floorIndex !== fi) wbState.selection = null;
    go(ctx, '#/app/project/' + project.id + '/editor');
  }

  // 3D navigation widget (31 Dec): turn the cube to the live view
  // and name the view. A preset shows its name; any orbit away
  // from a preset shows "Orbit".
  // Follow-up round Worker 4 (A1/F2): the general transform is
  // rotateX(-phi) rotateY(-theta) — the MINUS on theta is the fix.
  // The old rotateY(+theta) turned the cube the wrong way round
  // the vertical axis, so in Isometric it showed Top / Front /
  // LEFT and the Side (right) face sat round the back, invisible
  // and untappable — the live "Side is not visible as a cube
  // face". The Front / Side / Top special cases below already
  // used the corrected sign (rotateY(-90deg) for Side); the
  // general orbit formula was the only one with the wrong sign.
  // (Cube axes: +z is the Front face, +x the Side face, -y the
  // Top face; the model's iso camera sits at +x/+y, so the cube
  // must show its +x face, not its -x face.)
  function wbNavCubeUpdate(rootEl, v) {
    if (!rootEl || !v) return;
    var cube = rootEl.querySelector('[data-navcube]');
    var label = rootEl.querySelector('[data-navcube-label]');
    var theta = v.theta || 0, phi = v.phi || 0;
    function near(a, b) { return Math.abs(a - b) < 0.5; }
    var name = 'Orbit';
    var transform = 'rotateX(' + (-phi) + 'deg) rotateY(' + (-theta) + 'deg)';
    if (v.mode === 'top') { name = 'Top'; transform = 'rotateX(-90deg)'; }
    else if (v.mode === 'front' && near(theta, 0) && near(phi, 0)) { name = 'Front'; transform = 'rotateX(0deg) rotateY(0deg)'; }
    else if (v.mode === 'side' && near(theta, 90) && near(phi, 0)) { name = 'Side'; transform = 'rotateY(-90deg)'; }
    else if (v.mode === 'iso' && near(theta, 45) && near(phi, 35)) { name = 'Isometric'; }
    if (cube) cube.style.transform = transform;
    if (label) label.textContent = name;
  }

  // Ribbon tool groups (steer 1 layout contract). kind: 'nav' =
  // plain link to a real route; 'act' = shell action id handled in
  // bindWorkbench (save, loads views, frame views, conditions).
  function wbRibbonGroups(project, tab, active) {
    var id = project.id;
    var P = '#/app/project/' + id + '/';
    function nav(label, route) { return { label: label, kind: 'nav', target: route }; }
    function act(label, action, pressed) { return { label: label, kind: 'act', target: action, pressed: pressed }; }
    if (tab === 'Home') return [
      // Full-scan §3.12 — Open (4th way to #/app), the whole
      // Project group (one duplicate Dashboard link) and the whole
      // Workspace group (Switch project / Import plan open hidden
      // sheets, §3.24; Keyboard shortcuts duplicates the
      // status-bar Keys hint) are removed.
      // Removal Worker A (1 Jan 2027, H4 VERIFY FIRST — Save):
      // verified before removal — every edit path saves
      // synchronously at the point of mutation (panel / pop-up
      // edits via saveDesignOverrides, fix-it via the same,
      // hand place / remove, room labels, loads + conditions
      // applies via saveLoadsSettings / saveDesignSettings,
      // transfer decisions via wbSaveTransferProposal, checker
      // reviews, the issue stamp, storey-stack changes, undo /
      // redo, slab trial + stair waist, import fixes, wizard
      // Generate, dashboard rename / open-copy — all call
      // saveProject; the rest is session-only state that is
      // never project data). No edit path leaves unsaved state,
      // so the ribbon Save button goes with it.
      // Project scoping (1 Jan 2027) — Close project lives here
      // too (the project menu): it clears the open record and
      // lands on the Projects list. Close is not delete.
      { label: 'File', tools: [nav('＋ New', '#/app/new'), act('Close project', 'close-project')] },
      // The Worksheet Rule — Undo / Redo moved off the canvas
      // toolbar into the ribbon (the same undo stack, the same
      // Ctrl+Z / Ctrl+Shift+Z shortcuts).
      { label: 'Edit', tools: [act('Undo', 'undo'), act('Redo', 'redo')] }
    ];
    if (tab === 'Model') {
      var modelGroups = [
        // Full-scan §3.13 — Walls is a self-link to the editor
        // (the current page); Grids and Layers are the same.
        { label: 'Members', tools: [nav('Columns', P + 'columns'), nav('Beams', P + 'beams'), nav('Slabs', P + 'slabs'), nav('Stairs', P + 'stairs')] },
        // Stage G — the storey stack dock (heights + Add storey above).
        { label: 'Drawing', tools: [act('Storey stack', 'storey-stack')] }
      ];
      // Stitch (31 Dec): Regenerate lives in the ribbon (editor
      // only; it runs through the editor's delegate registry,
      // same handler as before). "Rooms" is NOT a button here —
      // it is text in the right panel ("Rooms Labelled — X of Y")
      // and a layer toggle. Full-scan §3.13 — Layout settings
      // is a second settings modal (merged into Design
      // conditions, §3.24, 1 Jan 2027) and Reset layout is a
      // foot-gun (Undo + Regenerate already cover mistakes);
      // Regenerate alone stays.
      if (active === 'editor') {
        modelGroups.push({ label: 'Layout', tools: [act('Regenerate', 'regenerate')] });
      }
      return modelGroups;
    }
    if (tab === 'Loads') return [
      // Full-scan §3.14 — Imposed / Finishes / Wall load / Confirm
      // loads are four buttons for one action (go to the Loads
      // inputs); Canvas loads opens the hidden Loads sheet
      // (§3.24); the Design conditions entry here is gone (the
      // top-bar Conditions button is the single entry, 1 Jan
      // 2027 §5.1). Takedown alone stays — the only entry to
      // the load-path proof.
      { label: 'Analysis', tools: [act('Takedown', 'loads-takedown')] }
    ];
    if (tab === 'Design') return [
      // Full-scan §3.15 — the Members and Other groups duplicate
      // the Model tab one tab away; BBS duplicates the Detailing
      // link next to it; Warnings opens the Warnings sheet
      // (§3.24, third surface for one list); the Design conditions
      // entry here is gone (the top-bar Conditions button is the
      // single entry, 1 Jan 2027 §5.1).
      { label: 'Detailing', tools: [nav('Detailing', P + 'detailing'), nav('Report', P + 'report')] },
      // Stage 2 — run the analysis in the workspace and open the
      // Failures sheet (proposals, not decisions — nothing is
      // auto-fixed). The conditions picker is NOT on this tab —
      // the top-bar Conditions button is the single entry.
      { label: 'Analysis', tools: [act('Run analysis', 'run-analysis'), act('Failures', 'failures-sheet')] }
    ];
    // Full-scan §3.17 — the whole Export tab is removed (its ten
    // tools all link to pages already reached elsewhere; the
    // top-bar Export button is the single export entry). The View
    // tab is removed the same way (Removal Worker A, 1 Jan 2027,
    // §3.16 + §5.1 SURFACE): its only remaining group was the
    // frame display toggles, which now live on the frame canvas
    // itself, in the corner cluster with Fit / Zoom — so the tab
    // would render no tools. An unknown tab renders no tools.
    return [];
  }
  // Ribbon tool icons (31 Dec, owner — AutoCAD / ProtaStructure
  // style): every ribbon tool is icon + short label, Material
  // Symbols Outlined, Stitch's exact names where it names one
  // (crop_square, horizontal_rule, grid_on, straighten,
  // file_export). No text-only tool button remains.
  var WB_RIBBON_ICONS = {
    '＋ New': 'note_add', 'Open': 'folder_open',
    'Close project': 'close',
    'Dashboard': 'dashboard', 'Switch project': 'swap_horiz',
    'Import plan': 'upload_file', 'Keyboard shortcuts': 'keyboard',
    'Undo': 'undo', 'Redo': 'redo',
    'Columns': 'crop_square', 'Beams': 'horizontal_rule',
    'Walls': 'fence', 'Slabs': 'grid_on', 'Stairs': 'stairs',
    'Grids': 'grid_on', 'Layers': 'layers', 'Storey stack': 'stacks',
    'Regenerate': 'autorenew',
    'Imposed': 'weight', 'Finishes': 'format_paint',
    'Wall load': 'crop_square', 'Canvas loads': 'analytics',
    'Takedown': 'account_tree', 'Confirm loads': 'check',
    'Footings': 'foundation',
    'Lateral': 'air', 'Roof': 'roofing',
    'Run analysis': 'play_arrow', 'Failures': 'warning',
    'Warnings': 'report', 'Detailing': 'architecture',
    'BBS': 'table_rows', 'Report': 'description',
    '2D Plan': 'map', '3D Frame': 'view_in_ar',
    'Roof Truss': 'roofing',
    'Top': 'keyboard_arrow_up', 'Isometric': 'view_in_ar',
    'Front': 'keyboard_arrow_right', 'Side': 'keyboard_arrow_left',
    'Wireframe': 'grid_on', 'Fit': 'fit_screen', 'Zoom': 'zoom_in',
    'Grid': 'grid_on', 'Dimensions': 'straighten',
    'Prota DXF': 'file_export', 'IFC 2x3': 'file_export',
    'SAF (.xlsx)': 'table_chart', 'Drawing DXF': 'file_export',
    'BBS CSV': 'table_rows', 'Report PDF': 'description',
    'Issue report': 'fact_check', 'Checker review': 'verified',
    'Export…': 'file_export'
  };
  function wbRibbonIcon(label) {
    if (WB_RIBBON_ICONS[label]) return WB_RIBBON_ICONS[label];
    if (/^T\d+$/.test(label)) return 'roofing'; // truss picker T1..TN
    return 'arrow_forward'; // every tool gets an icon — never none
  }
  function wbRibbonToolsHTML(project, tab, active) {
    return wbRibbonGroups(project, tab, active).map(function (g) {
      var tools = g.tools.map(function (t) {
        var ico = '<span class="material-symbols-outlined" aria-hidden="true">' + wbRibbonIcon(t.label) + '</span>';
        if (t.kind === 'nav') return '<a class="a2s-ribbon-tool" href="' + esc(t.target) + '" title="' + esc(t.label) + '">' + ico + esc(t.label) + '</a>';
        return '<button type="button" class="a2s-ribbon-tool" data-wb-act="' + esc(t.target) + '"' + (t.pressed != null ? ' aria-pressed="' + (t.pressed ? 'true' : 'false') + '"' : '') + ' title="' + esc(t.label) + '">' + ico + esc(t.label) + '</button>';
      }).join('');
      return '<div class="a2s-ribbon-group"><span class="a2s-ribbon-group-label">' + esc(g.label) + '</span><span class="a2s-ribbon-group-tools">' + tools + '</span></div>';
    }).join('');
  }
  // ---- Stage 1 (Stitch shell) — project top bar ----
  // The one Stitch bar (56px, white): wordmark + breadcrumb (real
  // project name · BS 8110 · real W × D from the model) + nav
  // (Dashboard / CAD Editor / Analysis / Detailing) + the
  // Engineer|Checker role toggle + the red Export button. The role
  // toggle lives here now, not in the ribbon (Stage E's binding
  // queries [data-wb-role] anywhere in the shell, so it still works).
  // Stage 3 — the Properties FAB lives in the top bar (fixed
  // chrome), not floating over the worksheet: visible exactly
  // when the panel is closed, so there is always a way back in.
  // Fix round W6 (C8 — placement decision): the top bar IS the
  // placement. The FAB is an in-flow top-bar button (an
  // `.a2s-btn` inside `header.a2s-topbar`, the shell's first
  // flex child), so it sits above the worksheet and can never
  // cover the bottom nav (the shell's last flex child) or the
  // status bar — no `position:fixed`, no bottom offset on this
  // class anywhere. The old floating
  // `right:16px;bottom:16px;z-index:9990` rule belonged to the
  // dead `.a2s-panel-fab` class (no element ever carried it) and
  // is deleted, not moved: `bottom:72px` would have covered the
  // status bar's Continue link, and top-bar flow was already the
  // placement — it only needed the contradiction removed.
  // Stage 3 Item 2 — the FAB follows panelOpen, not the
  // selection: a selection opens the small pop-up, not the panel,
  // so the FAB stays visible with a member selected.
  function wbPanelFabStyle() {
    return (wbState.panelOpen && !wbState.panelCollapsed) ? ' style="display:none"' : ' style="display:inline-flex"';
  }
  // Stage 3 — the phone's back link shows the short project
  // name: the " with …" suffix is dropped ("2-Storey Apartment
  // Block with Ground-Floor Parking" → "2-Storey Apartment
  // Block"). The desktop crumb uses the same short name — Stitch
  // desktop reads "2-Storey Apartment Block · BS 8110 · 27.1 m ×
  // 9.01 m", never the full name. The full name stays on the
  // dashboard card and the project page title.
  function wbShortName(name) {
    var n = String(name || '');
    var i = n.indexOf(' with ');
    if (i > 0) n = n.slice(0, i);
    return n.trim() || 'Project';
  }
  // Fix round W5 (defect 7) — the PHONE back link is shorter
  // still: Stitch mobile (cad_editor_mobile/code.html) shows the
  // flagship as "2-Storey Block". Any "<N>-Storey …" name shortens
  // the same way; any other name is cut at a word boundary to 20
  // characters, never mid-word ("First-Floor Hall over Open Ground
  // Floor" → "First-Floor Hall…"), and the CSS lets it wrap onto
  // a second line instead of ellipsising.
  function wbMobileShortName(name) {
    var n = String(name || '');
    var m = /^\s*(\d+)\s*-\s*storey\b/i.exec(n);
    if (m) return m[1] + '-Storey Block';
    var s = wbShortName(n);
    if (s.length > 20) {
      var cut = s.slice(0, 20);
      var sp = cut.lastIndexOf(' ');
      if (sp > 0) s = cut.slice(0, sp) + '…';
      else s = cut + '…';
    }
    return s;
  }
  function wbRoleToggleMobileHTML() {
    var role = wbState.role || 'engineer';
    return '<div class="a2s-role-toggle-m" role="group" aria-label="Role">' +
      '<button type="button" class="a2s-role-btn-m' + (role === 'engineer' ? ' a2s-role-btn-on' : '') + '" data-wb-role-m="engineer" aria-pressed="' + (role === 'engineer') + '" title="Engineer">Eng</button>' +
      '<button type="button" class="a2s-role-btn-m' + (role === 'checker' ? ' a2s-role-btn-on' : '') + '" data-wb-role-m="checker" aria-pressed="' + (role === 'checker') + '" title="Checker">Chk</button>' +
      '</div>';
  }
  function wbTopBarHTML(project, active) {
    var id = project.id;
    var P = '#/app/project/' + id + '/';
    var ext = wbProjectExtents(project);
    var crumb = '/ ' + wbShortName(project.name) + ' · BS 8110' +
      (ext ? ' · ' + fmtNum(ext.w, 2) + ' m × ' + fmtNum(ext.d, 2) + ' m' : '');
    var navKey = { editor: 'editor', loads: 'analysis', beams: 'analysis', columns: 'analysis', slabs: 'analysis', footings: 'analysis', lateral: 'analysis', stairs: 'analysis', roof: 'analysis', frame: 'analysis', detailing: 'detailing' }[active] || '';
    function navItem(key, label, href, attrs) {
      return '<a href="' + href + '"' + (navKey === key ? ' aria-current="page"' : '') + (attrs ? ' ' + attrs : '') + '>' + label + '</a>';
    }
    return '<header class="a2s-topbar">' +
      '<a class="a2s-logo" href="#/app"><span class="material-symbols-outlined" aria-hidden="true">architecture</span>Arch2Struct</a>' +
      // Stage 3 — the mobile back-link top bar (Stitch mobile):
      // back to Projects + the short project name, shown on the
      // phone only (CSS); the desktop logo + crumb + nav stay.
      '<a class="a2s-topbar-back" href="#/app" data-wb-back title="Back to Projects"><span class="material-symbols-outlined" aria-hidden="true">arrow_back</span><span class="a2s-topbar-back-name">' + esc(wbMobileShortName(project.name)) + '</span></a>' +
      // Project scoping (1 Jan 2027) — the explicit close, phone
      // variant: an × next to the short project name. Going to
      // Projects does NOT close; this button does (clears the open
      // record, lands on the Projects list). Close is not delete.
      '<button type="button" class="a2s-btn a2s-topbar-close-m" data-wb-close-project title="Close project" aria-label="Close project"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>' +
      '<span class="a2s-topbar-crumb">' + esc(crumb) + '</span>' +
      // Project scoping (1 Jan 2027) — the explicit close, desktop
      // variant: an × next to the full project name in the crumb.
      '<button type="button" class="a2s-btn a2s-topbar-close" data-wb-close-project title="Close project" aria-label="Close project"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>' +
      '<nav class="a2s-topbar-nav" aria-label="Project">' +
      navItem('dashboard', 'Dashboard', '#/app') +
      // Navigation (31 Dec): the CAD Editor link is the workspace
      // home — one click, and it returns to the exact workspace
      // state (same project, storey, tab, selection) via
      // wbGoEditor, never a bare link that drops the floor.
      navItem('editor', 'CAD Editor', P + 'editor', 'data-wb-nav-editor') +
      navItem('analysis', 'Analysis', P + 'loads') +
      navItem('detailing', 'Detailing', P + 'detailing') +
      '</nav>' +
      wbRoleToggleHTML() +
      // Stage 3 — the phone's compact role control (Eng/Chk,
      // data-wb-role-m — a different attribute from the desktop
      // data-wb-role, so the desktop count check still reads 2).
      wbRoleToggleMobileHTML() +
      // Stage 3 — the tree pill and the Properties FAB are compact
      // icon buttons in the fixed top bar, never floating over the
      // worksheet or the status bar (the live site's floating red
      // buttons covered text). The pill toggles the tree (desktop)
      // or opens its drawer (phone); the FAB reopens the panel.
      // Full-scan §3.19: the pill is the ONE tree toggle (the
      // tree rail's own expand button is removed), so the pill
      // stays visible on desktop — it is not hidden there.
      '<button type="button" class="a2s-btn" data-wb-tree-pill title="Project tree" aria-label="Project tree"><span class="material-symbols-outlined" aria-hidden="true">menu</span></button>' +
      '<button type="button" class="a2s-btn a2s-wb-panel-fab" data-wb-panel-open' + wbPanelFabStyle() + ' title="Properties" aria-label="Properties"><span class="material-symbols-outlined" aria-hidden="true">tune</span></button>' +
      // Removal Worker A (1 Jan 2027, §5.1 SURFACE) — Run analysis
      // and Design conditions live here now, always visible next
      // to Export: Run analysis was buried in the collapsed
      // ribbon's 4th tab, and Design conditions had three entries
      // none of which was obvious (the ribbon entries are gone,
      // §3.14/§3.15; the panel entry is gone too — the panel is
      // hidden until a member is selected). Both are plain
      // data-wb-act buttons, so the shell's existing ribbon
      // binding runs them; on the phone they sit in the top
      // bar's horizontal scroll, like Export, and the mobile
      // bottom nav's Settings stage still opens conditions.
      '<button type="button" class="a2s-btn" data-wb-act="run-analysis" title="Run analysis"><span class="material-symbols-outlined" aria-hidden="true">play_arrow</span>Run analysis</button>' +
      '<button type="button" class="a2s-btn" data-wb-act="design-conditions" title="Design conditions"><span class="material-symbols-outlined" aria-hidden="true">settings</span>Conditions</button>' +
      '<a class="a2s-btn a2s-btn-primary" href="' + P + 'export"><span class="material-symbols-outlined" aria-hidden="true">file_export</span>Export</a>' +
      '</header>';
  }
  // Worker 11 (A5/C2/C3/C7, 1 Jan 2027) — the Steps toggle's
  // live aggregate: pass/total across every counted stage of the
  // same design run the pipeline strip shows per stage. Null
  // when no design run exists yet (the toggle then reads "Steps").
  function wbStepsSummary(project) {
    try {
      var cached = wbDesignRun(project);
      var sum = cached.run ? cached.run.design.summary : null;
      if (!sum) return null;
      var pass = (sum.beamsPass || 0) + (sum.columnsPass || 0) + (sum.slabsPass || 0) + (sum.footingsPass || 0);
      var total = (sum.beams || 0) + (sum.columns || 0) + (sum.slabs || 0) + (sum.footings || 0);
      if (sum.stairs > 0) { pass += sum.stairsPass || 0; total += sum.stairs || 0; }
      if (sum.roofMembers > 0) { pass += sum.roofPass || 0; total += sum.roofMembers || 0; }
      return { pass: pass, total: total };
    } catch (e) { return null; }
  }
  function wbRibbonHTML(project, active) {
    // Full-scan §3.17 — the whole Export tab is removed: its ten
    // tools all link to pages already reached elsewhere (the
    // top-bar Export button is the single export entry). The View
    // tab is removed the same way (Removal Worker A, 1 Jan 2027,
    // §3.16 + §5.1 SURFACE — the frame toggles live on the frame
    // canvas now, so the tab would render no tools). The tab row
    // is Home / Model / Loads / Design only.
    var tabs = ['Home', 'Model', 'Loads', 'Design'];
    // Frame audit #2 — the ribbon tabs are compact icon + short
    // label (Stitch sizes), never tall text-only tabs.
    var tabIcons = { Home: 'home', Model: 'architecture', Loads: 'weight', Design: 'tune' };
    // Stitch (31 Dec): the viewport tabs (2D Plan / 3D Frame /
    // Footings / Roof Truss) live in the worksheet's single compact
    // top row, above the drawing — NOT in the ribbon.
    return '<div class="a2s-ribbon-tabs" role="tablist" aria-label="Workbench ribbon">' +
      tabs.map(function (t) {
        return '<button type="button" class="a2s-ribbon-tab" role="tab" data-wb-tab="' + t + '" aria-selected="' + (t === wbState.ribbonTab) + '"><span class="material-symbols-outlined" aria-hidden="true">' + tabIcons[t] + '</span>' + t + '</button>';
      }).join('') +
      // Worker 11 (A5/C2/C3/C7 + C9, 1 Jan 2027) — the Steps
      // toggle: the pipeline strip lives collapsed behind it
      // (0 px on first load), one tap away, with the live
      // aggregate pass/total always visible. Sticky-right in the
      // scrolling tabs row, so it is never scrolled out of reach.
      (function () {
        var sum = wbStepsSummary(project);
        var label = 'Steps' + (sum ? ' · ' + sum.pass + '/' + sum.total : '');
        var full = 'Analysis steps' + (sum ? ' — ' + sum.pass + ' of ' + sum.total + ' members pass' : '') + ' — show or hide the 10 analysis steps';
        return '<button type="button" class="a2s-ribbon-steps-toggle" data-wb-steps-toggle aria-expanded="' + (!!wbState.stepsOpen) + '" title="' + esc(full) + '" aria-label="' + esc(full) + '"><span class="material-symbols-outlined" aria-hidden="true">list</span><span>' + esc(label) + '</span><span aria-hidden="true">' + (wbState.stepsOpen ? '▾' : '▸') + '</span></button>';
      })() +
      // Clean pass (1 Jan 2027) + full-scan §3.11 — the Tools and
      // Details toggles are removed (a tab click opens the tools).
      // Removal Worker A (1 Jan 2027, §3.11) — the settings
      // glance line goes too: read-only fine print duplicating
      // the Conditions card, the tree Materials section and the
      // conditions modal; Stitch has no such line. The tabs row
      // is the tabs only now.
      '</div>' +
      '<div class="a2s-ribbon-tools" data-wb-tools>' + wbRibbonToolsHTML(project, wbState.ribbonTab, active) + '</div>';
  }

  // ---- project tree ----
  function wbFloorCounts(layouts) {
    var out = [];
    (layouts || []).forEach(function (lay) {
      var st = lay.stats || computeStats(lay.columns || [], lay.beams || []);
      out.push({ cols: st.columns, beams: st.beams });
    });
    return out;
  }
  function wbTreeMemberRows(project, kind, members) {
    // Failing members first (all of them, worst first), then the
    // worst 3 passing — labelled honestly, never defaulted to PASS.
    function byWorst(a, b) { return (b.design.worstRatio || 0) - (a.design.worstRatio || 0); }
    var failing = members.filter(function (m) { return !m.pass; }).sort(byWorst);
    var passing = members.filter(function (m) { return m.pass; }).sort(byWorst).slice(0, 3);
    var rows = '';
    failing.forEach(function (m) {
      rows += '<button type="button" class="a2s-wb-tree-child a2s-wb-tree-child-fail" data-wb-member="' + kind + ':' + m.floorIndex + ':' + esc(m.id) + '"><span>' + esc(m.id) + '</span><span class="a2s-wb-tree-count">✗ FAIL · ' + (m.design.worstRatio >= 99 ? '—' : fmtNum(m.design.worstRatio, 2)) + '</span></button>';
    });
    passing.forEach(function (m) {
      rows += '<button type="button" class="a2s-wb-tree-child" data-wb-member="' + kind + ':' + m.floorIndex + ':' + esc(m.id) + '"><span>' + esc(m.id) + '</span><span class="a2s-wb-tree-count">✓ worst passing · ' + fmtNum(m.design.worstRatio, 2) + '</span></button>';
    });
    return rows;
  }
  // Group open rule (31 Dec, structure tree): a group the
  // engineer opened stays open; a group never touched opens when
  // it holds failing members (the failures are the priority),
  // else it stays closed.
  function wbTreeGroupOpen(key, hasFailing) {
    if (wbState.treeGroups[key] != null) return !!wbState.treeGroups[key];
    return !!hasFailing;
  }
  // Structure tree (31 Dec, ProtaStructure-style): the model
  // hierarchy, storey by storey — members and other information
  // under each storey, with REAL counts from the engine. Clicking
  // a storey opens its tab; clicking a member group highlights
  // those members on the plan; clicking a single member selects
  // it into the properties panel. The old nav groups (Model /
  // Analysis / Design / Output) are gone — the ribbon and the
  // pipeline stepper already carry that navigation.
  function wbTreeHTML(project, active, cached, layouts) {
    // Full-scan §3.19 — the tree is for members only: no P (the
    // Footings / 3D Frame links are gone) and no sum (the Check
    // status section is gone).
    var run = cached.run;
    var fc = wbFloorCounts(layouts);
    function floorCount(i) {
      var c = fc[i];
      return c ? (c.cols + 'C\u00b7' + c.beams + 'B') : '';
    }
    function toggleBtn(key, open, label, hasFailing) {
      return '<button type="button" class="a2s-wb-tree-toggle" data-wb-tree-toggle="' + key + '" data-wb-tree-failing="' + (hasFailing ? '1' : '0') + '" aria-expanded="' + open + '" aria-label="Expand ' + esc(label) + '">' + (open ? '\u25be' : '\u25b8') + '</button>';
    }
    // A member group under a storey: a highlight button (opens the
    // floor's tab and highlights the group on the plan) + a toggle
    // that expands the group's members (failing first, then the
    // worst 3 passing). Groups with failing members open by
    // default, so the failures are always visible. `members` null
    // means no member rows (walls, stairs) — the button alone.
    function memberGroup(kind, floorIdx, count, label, members) {
      var safe = members ? members.filter(function (m) { return m && m.design; }) : null;
      var failing = (safe || []).some(function (m) { return !m.pass; });
      var key = 'floor:' + floorIdx + ':' + kind;
      var open = wbTreeGroupOpen(key, failing);
      var hl = wbTreeHighlightFor(project, layouts, kind, floorIdx);
      // Stage 3 — an icon per node type (Material Symbols, same
      // names as the ribbon: columns crop_square, beams
      // horizontal_rule, slabs grid_on, walls fence, stairs
      // stairs, roof roofing).
      var kindIcon = { column: 'crop_square', beam: 'horizontal_rule', slab: 'grid_on', wall: 'fence', stair: 'stairs', roof: 'roofing' }[kind] || 'description';
      var out = '<div class="a2s-wb-tree-group-head">' +
        '<button type="button" class="a2s-wb-tree-btn" data-wb-tree-group="' + kind + ':' + floorIdx + '" data-wb-tree-ids="' + esc(hl.ids.join(',')) + '"><span class="material-symbols-outlined" aria-hidden="true">' + kindIcon + '</span><span class="a2s-wb-tree-label">' + esc(label) + '</span></button>' +
        '<span class="a2s-wb-tree-count">' + count + '</span>';
      if (safe) {
        out += toggleBtn(key, open, label + ' on ' + floorName(floorIdx), failing) +
          '</div><div class="a2s-wb-tree-children" data-wb-tree-children="' + key + '"' + (open ? '' : ' hidden') + '>' +
          wbTreeMemberRows(project, kind, safe) + '</div>';
      } else {
        out += '</div>';
      }
      return out;
    }
    var html = '<nav class="a2s-wb-tree' + (wbState.treeOpen ? ' a2s-wb-tree-open' : '') + '" data-wb-tree aria-label="Structure tree">' +
      '<div class="a2s-wb-tree-rail">';
    // Storeys, storey by storey — the model hierarchy.
    (project.storeys || []).forEach(function (f, i) {
      var floorFailing = run ? (run.design.beams.concat(run.design.columns).some(function (m) { return m.floorIndex === i && !m.pass; })) : false;
      var floorKey = 'floor:' + i;
      var floorOpen = wbTreeGroupOpen(floorKey, floorFailing);
      html += '<div class="a2s-wb-tree-group">' +
        '<div class="a2s-wb-tree-group-head">' +
        // Full-scan §3.19 — the floor name is a label, not a button:
        // it used to open the floor's tab, duplicating the storey
        // switcher buttons. The storey name stays visible; the tab
        // opens from the switcher.
        // Worker 11 (C7/A5, 1 Jan 2027) — the visible label is
        // the bare floor name: "Ground floor (Storey 1)" is
        // ~130 px of text in a 252 px panel (with the 40 px icon,
        // count and toggle the row needed ~306 px), so it
        // ellipsised. The full name stays in the title (hover)
        // and in the toggle's aria-label, so nothing is lost.
        '<span class="a2s-wb-tree-name"><span class="a2s-wb-tree-ico" aria-hidden="true"><span class="material-symbols-outlined">layers</span></span><span class="a2s-wb-tree-label" title="' + esc(floorName(i)) + ' (Storey ' + (i + 1) + ')">' + esc(floorName(i)) + '</span></span>' +
        '<span class="a2s-wb-tree-count">' + esc(floorCount(i)) + '</span>' +
        toggleBtn(floorKey, floorOpen, floorName(i), floorFailing) +
        '</div>' +
        '<div class="a2s-wb-tree-children" data-wb-tree-children="' + floorKey + '"' + (floorOpen ? '' : ' hidden') + '>';
      var cols = fc[i] ? fc[i].cols : 0, beams = fc[i] ? fc[i].beams : 0;
      var floorBeams = run ? run.design.beams.filter(function (m) { return m.floorIndex === i; }) : null;
      var floorCols = run ? run.design.columns.filter(function (m) { return m.floorIndex === i; }) : null;
      html += memberGroup('column', i, String(cols), 'Columns', floorCols);
      html += memberGroup('beam', i, String(beams), 'Beams', floorBeams);
      // Slabs — the design run's slabs on this floor (never
      // invented: no run, no count).
      var floorSlabs = run ? run.design.slabs.filter(function (m) { return m.floorIndex === i && !m.groundBearing && !m.undesigned; }) : null;
      html += memberGroup('slab', i, floorSlabs ? String(floorSlabs.length) : '\u2014', 'Slabs', floorSlabs);
      // Walls — the drawing's walls on this floor.
      html += memberGroup('wall', i, String((f.walls || []).length), 'Walls', null);
      // Stairs — only where the floor has flights.
      if ((f.stairs || []).length) html += memberGroup('stair', i, (f.stairs || []).length + ' flights', 'Stairs', null);
      // Roof Truss — only under the top floor.
      if (i === project.storeys.length - 1) {
        html += '<div class="a2s-wb-tree-group-head">' +
          '<button type="button" class="a2s-wb-tree-btn" data-wb-tree-group="roof:' + i + '"><span class="material-symbols-outlined" aria-hidden="true">roofing</span><span class="a2s-wb-tree-label">Roof Truss</span></button></div>';
      }
      html += '</div></div>';
    });
    // Full-scan §3.19 — the tree is for members only. The bottom
    // rows are removed: Storey stack… (the ribbon Model tab is the
    // one entry), the Footings / 3D Frame links (the viewport tabs
    // already go there), and the Materials / Loads / Approach /
    // Check status sections (read-only duplicates of the
    // Conditions card, the Loads page, the conditions modal and
    // the status bar). The tree ends after the last storey.
    html += '</div></nav>';
    return html;
  }
  // ---- properties panel ----
  // Stage C — the workbench selection. A tap on ANY member row
  // (loads takedown, beams, columns, slabs, footings, lateral
  // walls, stairs, roof members / purlins / slabs) opens that
  // member in the properties panel first; the modal is the
  // expanded view ("Open full calculation"), where Fix-it and Edit
  // live. The panel carries the member's key figures and its
  // checks table (formula + substituted values + clause on every
  // number, as in the modal), so the traced calculation is visible
  // without opening the modal. Detailing sheet rows are the one
  // exception: a sheet is read one at a time in its modal (§3.10).
  //
  // Route each selection kind opens for its full calculation, and
  // the modal kind the target route's pendingMemberModal expects
  // (loads takedown rows open the column / beam / panel takedown
  // modal of the same member).
  var WB_MEMBER_ROUTE = {
    beam: 'beams', column: 'columns', transfer: 'beams',
    slab: 'slabs', footing: 'footings', stair: 'stairs',
    'roof-member': 'roof', 'roof-purlin': 'roof', 'roof-slab': 'roof',
    'shear-wall': 'lateral',
    'load-column': 'loads', 'load-beam': 'loads', 'load-panel': 'loads'
  };
  var WB_MEMBER_MODAL_KIND = {
    beam: 'beam', column: 'column', transfer: 'transfer',
    slab: 'slab', footing: 'footing', stair: 'stair',
    'roof-member': 'roof-member', 'roof-purlin': 'roof-purlin', 'roof-slab': 'roof-slab',
    'shear-wall': 'shear-wall',
    'load-column': 'column', 'load-beam': 'beam', 'load-panel': 'panel'
  };

  // Select a member into the properties panel. Tapping a row that
  // is already selected deselects it (the panel goes back to the
  // page summary) — the list pages have no empty canvas to tap, so
  // the row itself is the deselect gesture.
  function wbToggleMember(rootEl, project, active, ctx, kind, floorIndex, id) {
    var sel = wbState.selection;
    if (sel && sel.kind === kind && sel.floorIndex === floorIndex && sel.id === id) {
      wbState.selection = null;
    } else {
      wbState.selection = { kind: kind, floorIndex: floorIndex, id: id, projectId: project.id };
    }
    wbRefreshPanel(rootEl, project, active, ctx);
  }
  function wbSelectMember(rootEl, project, active, ctx, kind, floorIndex, id) {
    wbState.selection = { kind: kind, floorIndex: floorIndex, id: id, projectId: project.id };
    wbRefreshPanel(rootEl, project, active, ctx);
  }

  function wbVerdictBox(pass, worstRatio, failReasons) {
    if (!pass && failReasons && failReasons.length) {
      return '<div class="a2s-error"><strong>✗ FAIL</strong> — ' + esc(failReasons.join('; ')) + '</div>';
    }
    if (pass) {
      return '<div class="a2s-info"><strong>✓ PASS</strong> — worst ratio ' + (worstRatio >= 99 ? '—' : fmtNum(worstRatio, 2)) + '.</div>';
    }
    return '';
  }

  // Panel buttons, shared by every member kind: the modal is the
  // expanded view, Show in plan only where the member is drawn on
  // the plan (beam / column), and Design conditions so the Stage B
  // picker stays reachable from the panel even with a member
  // selected (the task requires it from the ribbon AND the panel
  // on every page — with a member selected the Conditions card is
  // replaced by the member).
  function wbPanelButtons(showInPlan) {
    var h = '';
    if (showInPlan) h += '<p style="margin:12px 0 0"><button type="button" class="a2s-btn" data-wb-show-plan>Show in plan</button></p>';
    h += '<p style="margin:8px 0 0"><button type="button" class="a2s-btn a2s-btn-primary" data-wb-open-member>Open full calculation</button></p>';
      // Full-scan §3.20 — Trace and BBS preview are removed: the
      // panel already shows the checks table (formula + values +
      // clause), and the BBS lives on the Detailing page.
      // Removal Worker A (1 Jan 2027, §5.1 SURFACE) — the Design
      // conditions entry moves to the top bar, the one
      // always-visible home; the panel is hidden until a member
      // is selected, so a panel-only entry is never obvious.
    return h;
  }

  // ---- Stage D — Quick Fix in the properties panel ----
  // The panel is the first place a failing member opens; the modal
  // is the expanded view. The Quick Fix is the modal Fix-it's
  // one-tap shortcut: it takes the FIRST real Fix-it proposal for
  // the member (never 'Accept as-is' — that is a sign-off, not a
  // fix), states it on the button, and applies it through the SAME
  // code path the modal uses (DS.applyFixToOverrides + the same
  // loadsChange / designChange handling the slab and roof routes
  // use), then re-runs the design and refreshes the panel in place.
  // The proposal is trial-applied on a CLONE first, so the button
  // only ever appears when the fix genuinely applies — a no-op
  // proposal (e.g. larger bars at the largest diameter) never gets
  // a button. If a failing member has no applying proposal, no
  // Quick Fix button is shown at all — never an invented one.
  function wbFindPanelMember(sel, run) {
    if (!run || !run.design || !sel) return null;
    var d = run.design;
    function findIn(list) {
      var f = null;
      (list || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) f = m; });
      return f;
    }
    if (sel.kind === 'beam') { var b = findIn(d.beams); return b ? { kind: 'beam', id: b.id, floorIndex: b.floorIndex, design: b.design, h: b.design && b.design.h, b: b.design && b.design.b } : null; }
    if (sel.kind === 'column') { var c = findIn(d.columns); return c ? { kind: 'column', id: c.id, floorIndex: c.floorIndex, design: c.design } : null; }
    if (sel.kind === 'transfer') {
      var tb = null;
      (d.transferBeams || []).forEach(function (t) { if (t.floorIndex === sel.floorIndex && t.id === sel.id) tb = t; });
      if (!tb || !tb.design || !tb.design.spans || !tb.design.spans[0]) return null;
      var sp = tb.design.spans[0];
      return { kind: 'transfer', id: tb.id, floorIndex: tb.floorIndex, design: tb.design, h: sp.h, b: sp.b };
    }
    if (sel.kind === 'slab') { var s = findIn(d.slabs); return s && !s.groundBearing && !s.undesigned ? { kind: 'slab', id: s.id, floorIndex: s.floorIndex, design: s.design } : null; }
    if (sel.kind === 'roof-slab') { var rs = findIn(d.roof && d.roof.slabs); return rs && !rs.undesigned ? { kind: 'roof-slab', id: rs.id, floorIndex: rs.floorIndex, design: rs.design } : null; }
    if (sel.kind === 'footing') {
      var f = null;
      (d.footings && d.footings.footings || []).forEach(function (m) { if (m.id === sel.id) f = m; });
      if (f) return { kind: 'footing', id: f.id, floorIndex: 0, L: f.L, B: f.B, h: f.h, xFlex: f.xFlex, yFlex: f.yFlex };
      if (sel.id.indexOf('NC') === 0) {
        var fPt = null;
        (d.transferProposal.points || []).forEach(function (pp) { if (pp.colId === sel.id) fPt = pp; });
        // The override key for a proposed footing is the new column
        // id ('NCn') — the footing record's own id is 'F-NCn'.
        if (fPt && fPt.footing) return { kind: 'footing', id: fPt.colId, floorIndex: 0, L: fPt.footing.L, B: fPt.footing.B, h: fPt.footing.h, xFlex: fPt.footing.xFlex, yFlex: fPt.footing.yFlex };
      }
      return null;
    }
    if (sel.kind === 'stair') { var st = findIn(d.stairs && d.stairs.stairs); return st && !st.undesigned ? { kind: 'stair', id: st.id, floorIndex: st.floorIndex, design: st.design } : null; }
    if (sel.kind === 'roof-member') { var rm = findIn(d.roof && d.roof.members); return rm ? { kind: 'roof-member', id: rm.id, floorIndex: rm.floorIndex, design: rm.design, bMm: rm.bMm, hMm: rm.hMm, gradeKey: rm.gradeKey } : null; }
    if (sel.kind === 'roof-purlin') {
      var p = null;
      (d.roof && d.roof.purlins || []).forEach(function (m) { if (m.id === sel.id) p = m; });
      return p ? { kind: 'roof-purlin', id: p.id, floorIndex: p.floorIndex, atJoint: p.atJoint } : null;
    }
    return null; // loads takedown rows and shear walls have no Fix-it
  }
  function wbQuickFixFor(sel, cached, project) {
    var DS = A2S.design;
    if (!DS || !DS.fixProposalsFor || !cached || !cached.run) return null;
    var member = wbFindPanelMember(sel, cached.run);
    if (!member) return null;
    // Only failing members get a Quick Fix — a passing member has
    // nothing to fix, and an accepted member is already signed off
    // (the run counts it as passing).
    var pass = null;
    try {
      var run = cached.run, d = run.design;
      if (sel.kind === 'beam') (d.beams || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) pass = m.pass; });
      else if (sel.kind === 'column') (d.columns || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) pass = m.pass; });
      else if (sel.kind === 'transfer') (d.transferBeams || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) pass = m.status === 'pass'; });
      else if (sel.kind === 'slab') (d.slabs || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) pass = m.pass; });
      else if (sel.kind === 'roof-slab') (d.roof && d.roof.slabs || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) pass = m.pass; });
      else if (sel.kind === 'footing') {
        var found = false;
        (d.footings && d.footings.footings || []).forEach(function (m) { if (m.id === sel.id) { pass = m.pass; found = true; } });
        if (!found && sel.id.indexOf('NC') === 0) (d.transferProposal.points || []).forEach(function (pp) { if (pp.colId === sel.id && pp.footing) pass = pp.footing.pass; });
      }
      else if (sel.kind === 'stair') (d.stairs && d.stairs.stairs || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) pass = m.pass; });
      else if (sel.kind === 'roof-member') (d.roof && d.roof.members || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) pass = m.pass; });
      else if (sel.kind === 'roof-purlin') (d.roof && d.roof.purlins || []).forEach(function (m) { if (m.id === sel.id) pass = m.pass; });
    } catch (e) { pass = null; }
    if (pass !== false) return null;
    var settings = designSettingsFor(project);
    var props = DS.fixProposalsFor(member, settings).filter(function (p) { return p.id !== 'accept'; });
    if (!props.length) return null;
    // Trial-apply each proposal on a clone of the overrides: the
    // first one that genuinely applies is the Quick Fix. A proposal
    // that would change nothing never becomes the button.
    var base = getDesignOverrides(project);
    for (var i = 0; i < props.length; i++) {
      var trial = null;
      try { trial = DS.applyFixToOverrides(clone(base), member, props[i].id, 'Quick fix check', settings); } catch (e) { trial = null; }
      if (trial && trial.applied) return { member: member, fix: props[i], appliedPreview: trial.applied };
    }
    return null;
  }
  function wbQuickFixHTML(qf) {
    return '<div class="a2s-quickfix"><p style="margin:0 0 8px"><strong>Quick fix</strong> — one tap, then the design re-runs:</p>' +
      '<p><button type="button" class="a2s-btn a2s-btn-primary" data-wb-quick-fix>Quick fix: ' + esc(qf.fix.label) + '</button></p>' +
      '<p class="a2s-muted" style="font-size:13px;margin:8px 0 0">' + esc(qf.fix.detail) + '</p>' +
      '<p class="a2s-muted" data-wb-quick-fix-status style="font-size:13px;margin:8px 0 0"></p></div>';
  }
  // The Quick Fix tap: the same code path the modal Fix-it uses
  // (applyFixToOverrides + the slab/roof loadsChange and
  // designChange handling), with the spinner + status line and the
  // button disabled while it runs, then the design re-runs and the
  // panel refreshes on the same member (the verdict change is
  // visible in place). The engineer-name gate is the same message
  // as the modal Fix-it.
  function wbApplyQuickFix(rootEl, project, active, ctx, btn) {
    var name = wbEngineerName(project);
    if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
    var sel = wbState.selection;
    if (!sel) return;
    var statusEl = rootEl ? rootEl.querySelector('[data-wb-quick-fix-status]') : null;
    if (statusEl) statusEl.textContent = 'Applying fix…';
    if (btn) setBusy(btn, true, 'Applying…');
    setTimeout(function () {
      try {
        project = wbFreshProject(project);
        var cached = wbDesignRun(project);
        var qf = wbQuickFixFor(sel, cached, project);
        if (!qf) { toast(ctx, 'No quick fix applies to this member — open the full calculation for the Fix-it options.'); return; }
        var applied = null;
        try {
          applied = A2S.design.applyFixToOverrides(getDesignOverrides(project), qf.member, qf.fix.id, name, designSettingsFor(project));
        } catch (e) {
          toast(ctx, 'Quick fix failed: ' + e.message);
          return;
        }
        if (!applied || !applied.applied) { toast(ctx, 'That fix does not apply here.'); return; }
        saveDesignOverrides(project, applied.overrides, wbFixAuditText(qf.member, applied.applied));
        // A slab / stair thickening changes the loads setting (the
        // self-weight changes) — same handling as the slab and
        // stair modals. A roof spacing / grade / pitch fix changes
        // the design settings — same handling as the roof modal.
        if (applied.loadsChange) {
          var ls = loadsSettings(project);
          if (ls) {
            if (applied.loadsChange.slabThicknessMm != null) ls.slabThicknessMm = applied.loadsChange.slabThicknessMm;
            if (applied.loadsChange.stairWaistMm != null) ls.stairWaistMm = applied.loadsChange.stairWaistMm;
            if (applied.loadsChange.roofDeadBuildUp != null) { ls.roof = ls.roof || {}; ls.roof.deadBuildUp = applied.loadsChange.roofDeadBuildUp; }
            saveLoadsSettings(project, ls);
          }
        }
        if (applied.designChange) {
          var s2 = designSettingsFor(project) || {};
          Object.keys(applied.designChange).forEach(function (k) { s2[k] = applied.designChange[k]; });
          saveDesignSettings(project, s2);
        }
        toast(ctx, applied.applied + ' — design re-run.');
        // Re-render the same page, on the same floor, with the same
        // member selected — the panel refreshes in place on the new
        // verdict. The storey travels as pendingFloor; the member
        // travels as pendingSelection on the editor / frame.
        if (isFinite(sel.floorIndex)) wbState.pendingFloor = sel.floorIndex;
        var route = 'editor';
        WB_FLOW.forEach(function (f) { if (f.key === active) route = f.route; });
        if (active === 'issue') route = 'issue';
        if (route === 'editor' || route === 'frame') {
          wbState.pendingSelection = { kind: sel.kind, id: sel.id, floorIndex: sel.floorIndex };
        }
        go(ctx, '#/app/project/' + project.id + '/' + route);
      } finally {
        if (btn) setBusy(btn, false);
      }
    }, 60);
  }

  // Stage 2 — the editable section in the properties panel. The
  // Same data as the member modals (checks table, clauses,
  // verdict) — just the panel form of it. Figures come from the
  // design run. Returns null when the selection is not in the
  // current run (wbPanelContent falls back to "No design result").
  function wbSelectionPanelHTML(sel, cached, project) {
    var run = cached.run;
    var AN = A2S.analysis;
    var title = '', rows = '', checks = null, pass = null, worst = null, fails = null;
    var extra = '', showInPlan = false, badge = '';
    function findIn(list) {
      var f = null;
      (list || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) f = m; });
      return f;
    }
    function dlRow(k, v) { return '<dt class="a2s-muted">' + esc(k) + '</dt><dd>' + v + '</dd>'; }
    if (sel.kind === 'beam' || sel.kind === 'column') {
      var m = findIn(sel.kind === 'beam' ? run.design.beams : run.design.columns);
      if (!m) return null;
      var d = m.design || {};
      title = (sel.kind === 'beam' ? 'Beam ' : 'Column ') + m.id;
      rows = dlRow('Section', d.b + ' × ' + d.h + ' mm') +
        (sel.kind === 'beam'
          ? dlRow('Span', fmtNum(m.L, 2) + ' m')
          : dlRow('Position', wbPosText(m.x, m.y, wbFloorOriginRun(run, m.floorIndex)))) +
        dlRow('Floor', esc(floorName(m.floorIndex))) + dlRow('Code', 'BS 8110');
      checks = d.checks; pass = m.pass; worst = d.worstRatio; fails = d.failReasons;
      badge = verdictBadge(m); showInPlan = true;
      if (m.override) extra = '<p class="a2s-muted" style="font-size:13px">Edited by ' + esc(m.override.by || 'engineer') + '.</p>';
    } else if (sel.kind === 'transfer') {
      var tb = null;
      (run.design.transferBeams || []).forEach(function (t) { if (t.floorIndex === sel.floorIndex && t.id === sel.id) tb = t; });
      if (!tb) return null;
      var sp = tb.design && tb.design.spans ? tb.design.spans[0] : null;
      title = 'Transfer beam ' + tb.id;
      badge = tb.status === 'pass' ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' :
        tb.status === 'fail' ? '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>' :
        '<span class="a2s-verdict a2s-verdict-nogeo">NO GEOMETRY</span>';
      rows = dlRow('Section', sp ? sp.b + ' × ' + sp.h + ' mm' : '—') +
        dlRow('Span', fmtNum(tb.L, 2) + ' m between ' + esc(tb.aId || '') + ' and ' + esc(tb.bId || '')) +
        dlRow('Position', wbPosText(tb.x, tb.y, wbFloorOriginRun(run, tb.floorIndex))) +
        dlRow('Floor', esc(floorName(tb.floorIndex))) + dlRow('Code', 'BS 8110');
      if (sp) { checks = sp.checks; worst = sp.worstRatio; fails = sp.failReasons; }
      pass = tb.status === 'pass';
      if (tb.status === 'no-geometry') extra = '<div class="a2s-warn"><strong>No transfer beam can be drawn.</strong> ' + esc(tb.reason || '') + '</div>';
      else if (tb.status === 'fail') extra = '<div class="a2s-warn"><strong>Problem:</strong> ' + esc(tb.reason || '') + '</div>';
      else extra = '<p class="a2s-info">✓ ' + esc(tb.reason || '') + '</p>';
    } else if (sel.kind === 'slab' || sel.kind === 'roof-slab') {
      var sl = findIn(sel.kind === 'slab' ? run.design.slabs : (run.design.roof && run.design.roof.slabs));
      if (!sl) return null;
      var sd = sl.design || {};
      title = 'Slab ' + sl.id + (sl.roomName ? ' · ' + sl.roomName : '');
      rows = dlRow('Type', esc(sd.type || '—')) +
        dlRow('Size', fmtNum(sd.lx, 2) + ' × ' + fmtNum(sd.ly, 2) + ' m') +
        dlRow('Thickness', sd.h + ' mm') +
        dlRow('Floor', esc(floorName(sl.floorIndex))) + dlRow('Code', 'BS 8110');
      checks = sd.checks; pass = sl.pass; worst = sd.worstRatio; fails = sd.failReasons;
      badge = verdictBadge(sl);
      if (sl.groundBearing) {
        // Ground-bearing panels are not designed as suspended
        // slabs — no PASS/FAIL badge, the note says why.
        badge = ''; pass = null; checks = null;
        extra = '<div class="a2s-info">Ground-bearing panel — bears on the ground, not designed as a suspended slab.</div>';
      } else if (sl.undesigned) {
        badge = ''; pass = null; checks = null;
        extra = '<div class="a2s-warn">' + esc(sl.reason || 'This slab was not designed.') + '</div>';
      }
    } else if (sel.kind === 'footing') {
      // Footings carry no floorIndex (every footing is ground floor)
      // — match on id only, the same rule the Footings route's
      // findFooting uses.
      var f = null;
      (run.design.footings && run.design.footings.footings || []).forEach(function (m) { if (m.id === sel.id) f = m; });
      var fPt = null;
      if (!f && sel.id.indexOf('NC') === 0) {
        // A proposed column's footing (transfer proposal point):
        // the footing lives on the point, the loads on the point
        // itself — the same split openFootingModal uses.
        (run.design.transferProposal.points || []).forEach(function (pp) { if (pp.colId === sel.id) fPt = pp; });
        if (fPt && fPt.footing) f = fPt.footing;
      }
      if (!f) return null;
      var fx = f.x != null ? f.x : (fPt ? fPt.x : 0);
      var fy = f.y != null ? f.y : (fPt ? fPt.y : 0);
      var fService = f.serviceN != null ? f.serviceN : (fPt ? fPt.serviceN : null);
      var fUlt = f.ultN != null ? f.ultN : (fPt ? fPt.ultN : null);
      title = 'Footing ' + sel.id;
      rows = dlRow('Size', fmtNum(f.L, 2) + ' × ' + fmtNum(f.B, 2) + ' m · ' + f.h + ' mm deep') +
        dlRow('Column at', wbPosText(fx, fy, wbFloorOriginRun(run, 0))) +
        dlRow('Service', fService != null ? fmtNum(fService, 1) + ' kN' : '—') +
        dlRow('Ultimate', fUlt != null ? fmtNum(fUlt, 1) + ' kN' : '—') +
        dlRow('Bearing', fmtNum(f.bearingMax, 1) + ' / ' + fmtNum(f.bearingAllowable, 1) + ' kN/m²') +
        dlRow('Floor', 'Ground');
      checks = f.checks; pass = f.pass; worst = f.worstRatio; fails = f.failReasons;
      badge = verdictBadge(f);
      if (f.override) extra = '<p class="a2s-muted" style="font-size:13px">Edited by ' + esc(f.override.by || 'engineer') + '.</p>';
    } else if (sel.kind === 'stair') {
      var st = findIn(run.design.stairs && run.design.stairs.stairs);
      if (!st) return null;
      var std = st.design || {};
      title = 'Stair ' + st.id;
      rows = dlRow('Riser', std.riserMm + ' mm') + dlRow('Going', std.goingMm + ' mm') +
        dlRow('Run', fmtNum(std.runMm / 1000, 2) + ' m') + dlRow('Width', std.widthMm + ' mm') +
        dlRow('Treads', String(std.treads == null ? '—' : std.treads)) +
        dlRow('Floor', esc(st.floorName || floorName(st.floorIndex))) + dlRow('Code', 'BS 8110');
      checks = std.checks; pass = st.pass; worst = std.worstRatio; fails = std.failReasons;
      badge = verdictBadge(st);
      if (st.undesigned) {
        badge = ''; pass = null; checks = null;
        extra = '<div class="a2s-warn">' + esc(st.reason || 'This stair was not designed.') + '</div>';
      }
    } else if (sel.kind === 'wall') {
      // Stage 3 Item 2 — walls are not designed members: length,
      // thickness and the wall weight from the live loads
      // settings — never a PASS/FAIL. Same data as the wall
      // pop-up (and the editor's wallPanelHTML).
      var effW = null;
      try { effW = wbEffectiveFloor(project, sel.floorIndex); } catch (e) { effW = null; }
      var ww2 = effW && effW.walls ? effW.walls[sel.wallIndex] : null;
      if (!ww2) return null;
      var wLen2 = Math.hypot(ww2.x2 - ww2.x1, ww2.y2 - ww2.y1);
      var wwgt = null;
      try { wwgt = A2S.analysis.wallWeight(loadsSettings(project)); } catch (e) { wwgt = null; }
      title = 'Wall — ' + fmtNum(wLen2, 2) + ' m';
      rows = dlRow('Length', fmtNum(wLen2, 2) + ' m') +
        dlRow('Thickness', (ww2.thicknessMm || 225) + ' mm') +
        dlRow('Position', wbPosText(ww2.x1, ww2.y1, wbFloorOriginRun(run, sel.floorIndex)) + ' → ' + wbPosText(ww2.x2, ww2.y2, wbFloorOriginRun(run, sel.floorIndex))) +
        dlRow('Wall weight', wwgt && wwgt.weight != null ? fmtNum(wwgt.weight, 2) + ' kN/m²' + (wwgt.type && wwgt.type.label ? ' · ' + esc(wwgt.type.label) : '') : '— enter on the Loads page') +
        dlRow('Floor', esc(floorName(sel.floorIndex)));
      checks = null; pass = null; worst = null; fails = null;
      badge = '';
      extra = '<p class="a2s-muted" style="font-size:13px">Not a designed member — no PASS/FAIL. Thickness is set where the wall is drawn.</p>';
    } else if (sel.kind === 'roof-member') {
      var rm = findIn(run.design.roof && run.design.roof.members);
      if (!rm) return null;
      var rd = rm.design || {};
      var roleWord = rm.role === 'top' ? 'Top chord' : (rm.role === 'bottom' ? 'Bottom chord (ceiling tie)' : 'Web member');
      title = 'Truss member ' + rm.id;
      rows = dlRow('Role', esc(roleWord)) +
        dlRow('Section', rm.bMm + ' × ' + rm.hMm + ' mm ' + esc(rm.gradeKey || '')) +
        dlRow('Length', fmtNum(rm.lengthM, 2) + ' m') +
        dlRow('Floor', esc(floorName(rm.floorIndex))) + dlRow('Code', 'BS 5268-2');
      checks = rd.checks; pass = rm.pass; worst = rd.worstRatio; fails = rd.failReasons;
      badge = verdictBadge(rm);
      if (rm.override) extra = '<p class="a2s-muted" style="font-size:13px">Edited by ' + esc(rm.override.by || 'engineer') + '.</p>';
    } else if (sel.kind === 'roof-purlin') {
      // Purlins carry no floorIndex (the roof sits on the top floor)
      // — match on id only.
      var p = null;
      (run.design.roof && run.design.roof.purlins || []).forEach(function (m) { if (m.id === sel.id) p = m; });
      if (!p) return null;
      title = 'Purlin at joint ' + p.atJoint;
      rows = dlRow('Section', p.bMm + ' × ' + p.hMm + ' mm') +
        dlRow('Span between trusses', fmtNum(p.spanM, 2) + ' m') +
        dlRow('Tributary slope', fmtNum(p.tribSlopeM, 2) + ' m') +
        dlRow('Load', fmtNum(p.wMedKNm, 3) + ' kN/m') +
        dlRow('Floor', esc(floorName(p.floorIndex))) + dlRow('Code', 'BS 5268-2');
      checks = roofPurlinChecks(p); pass = p.pass; worst = p.worstRatio;
      fails = p.failReason ? [p.failReason] : null;
      badge = verdictBadge(p);
      if (p.override) extra = '<p class="a2s-muted" style="font-size:13px">Edited by ' + esc(p.override.by || 'engineer') + '.</p>';
    } else if (sel.kind === 'shear-wall') {
      var w = findIn(run.design.h3 && run.design.h3.shearWalls);
      if (!w) return null;
      title = 'Shear wall ' + w.id;
      rows = dlRow('Length', w.lengthMm + ' mm') + dlRow('Thickness', w.thicknessMm + ' mm') +
        dlRow('Shear V', fmtNum(w.V, 1) + ' kN') + dlRow('Moment M', fmtNum(w.M, 1) + ' kN·m') +
        dlRow('Axial N', fmtNum(w.N, 1) + ' kN') +
        dlRow('Floor', esc(floorName(w.floorIndex)));
      checks = w.checks; pass = w.pass; worst = w.worstRatio; fails = w.failReasons;
      badge = verdictBadge(w);
      if (w.blocked) extra = '<div class="a2s-error"><strong>Blocked.</strong> ' + esc(w.blockedReason || '') + '</div>';
      else if (w.outsideScope) extra = '<div class="a2s-warn"><strong>Outside scope — design in ProtaStructure.</strong> ' + esc(w.outsideScope) + '</div>';
    } else if (sel.kind === 'load-column' || sel.kind === 'load-beam' || sel.kind === 'load-panel') {
      // Takedown rows: compact traced figures in the panel; the
      // full 15-row breakdown stays in the takedown modal.
      // The lookup is already scoped to this floor's list (fl), so
      // it matches on id only — beam and panel takedown rows carry
      // no floorIndex in the engine output.
      var fl = run.loads && run.loads.perFloor ? run.loads.perFloor[sel.floorIndex] : null;
      if (!fl || !AN) return null;
      function findInFloor(list) {
        var f = null;
        (list || []).forEach(function (m) { if (m.id === sel.id) f = m; });
        return f;
      }
      if (sel.kind === 'load-column') {
        var col = findInFloor(fl.columns);
        if (!col) return null;
        title = 'Column ' + col.id + ' — Loads';
        rows = dlRow('Status', col.status === 'new' ? 'New — starts here' : 'Continuing') +
          dlRow('Position', wbPosText(col.x, col.y, wbFloorOriginRun(run, sel.floorIndex))) +
          dlRow('Floor', esc(fl.name || floorName(col.floorIndex))) +
          dlRow('Service load', esc(AN.renderTraced(col.serviceLoad))) +
          dlRow('Ultimate load', esc(AN.renderTraced(col.ultimateLoad))) +
          dlRow('Ultimate load (reduced)', esc(AN.renderTraced(col.ultimateLoadReduced)));
        if (col.status === 'new' && col.floorIndex > 0) {
          var belowFl = run.loads.perFloor[col.floorIndex - 1];
          var unres = belowFl && (belowFl.unresolvedTransfers || []).some(function (t) { return t.source.indexOf('Column ' + col.id + ' ') === 0; });
          extra = unres
            ? '<div class="a2s-warn">⚠ Transfer unresolved — no beam within 0.15 m on the floor below. This load does NOT reach the footing.</div>'
            : '<div class="a2s-info">✓ Transfers to a beam on the floor below (within 0.15 m).</div>';
        }
      } else if (sel.kind === 'load-beam') {
        var bm = findInFloor(fl.beams);
        if (!bm) return null;
        title = 'Beam ' + bm.id + ' — Loads';
        rows = dlRow('Length', esc(AN.renderTraced(bm.length))) +
          dlRow('Floor', esc(fl.name || floorName(bm.floorIndex))) +
          dlRow('Reaction L (service)', esc(AN.renderTraced(bm.reactionLeft.service))) +
          dlRow('Reaction R (service)', esc(AN.renderTraced(bm.reactionRight.service))) +
          dlRow('Reaction L (ultimate)', esc(AN.renderTraced(bm.reactionLeft.ultimate))) +
          dlRow('Reaction R (ultimate)', esc(AN.renderTraced(bm.reactionRight.ultimate)));
      } else {
        var pn = findInFloor(fl.panels);
        if (!pn) return null;
        title = 'Panel ' + pn.id + ' — Loads';
        rows = dlRow('Type', esc(pn.type || '—')) +
          dlRow('Size', fmtNum(pn.lx, 2) + ' × ' + fmtNum(pn.ly, 2) + ' m · ' + fmtNum(pn.area, 2) + ' m²') +
          dlRow('Floor', esc(fl.name || floorName(pn.floorIndex))) +
          dlRow('Slab Gk', esc(AN.renderTraced(pn.gk))) +
          dlRow('Imposed Qk', esc(AN.renderTraced(pn.qkTraced))) +
          dlRow('Panel service load', esc(AN.renderTraced(pn.loadService)));
      }
    } else {
      return null;
    }
    var qf = null;
    // Stage E — the Checker never gets a Quick Fix: review-only
    // means no design edit from the panel (the note in the review
    // section says so). Engineer mode is unchanged.
    try { qf = (wbState.role || 'engineer') === 'checker' ? null : wbQuickFixFor(sel, cached, project); } catch (e) { qf = null; }
    // Stage E — the checker review section, on every reviewable
    // member (loads takedown rows are loads, not members — no
    // review box there).
    var reviewable = sel.kind !== 'load-column' && sel.kind !== 'load-beam' && sel.kind !== 'load-panel';
    return '<div class="a2s-card"><h2 style="margin-top:0">' + esc(title) + '</h2>' +
      (badge ? '<p style="margin:0 0 8px">' + badge + '</p>' : '') +
      '<dl style="display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:0 0 12px">' + rows + '</dl>' +
      (checks && checks.length ? checksTable(checks) : '') +
      wbVerdictBox(pass, worst, fails) +
      extra +
      // Full-scan §3.20 — the panel's Edit section is removed
      // (manual member-by-member edit; Quick Fix is the remaining
      // path). Worker 7 (A4/H3, 1 Jan 2027) — the member pop-up's
      // inline edit is removed too, with its Apply handlers
      // (wbApplyPanelEdit / wbApplyMemberEdit) — the pop-up shows
      // data only now.
      (qf ? wbQuickFixHTML(qf) : '') +
      (reviewable ? wbReviewHTML(sel, project, title) : '') +
      wbPanelButtons(showInPlan) + '</div>';
  }
  function wbWorstListHTML(title, worst) {
    if (!worst || !worst.length) return '';
    return '<p class="a2s-muted" style="font-size:13px;margin:8px 0 4px">' + esc(title) + '</p><ul style="margin:0;padding-left:18px;font-size:13px">' +
      worst.slice(0, 3).map(function (w) {
        return '<li><strong>' + esc(w.id) + '</strong> — ratio ' + (w.ratio >= 99 ? '—' : fmtNum(w.ratio, 2)) + '</li>';
      }).join('') + '</ul>';
  }
  function wbPageSummaryHTML(project, active) {
    var cached = wbDesignRun(project);
    var run = cached.run, sum = run ? run.design.summary : null;
    var next = wbNextStep(active);
    var body = '<p class="a2s-muted">Nothing selected — tap a beam or column on the plan or frame, or pick a member from the tree.</p>';
    if (sum) {
      if (active === 'beams') {
        body += '<p><strong>Beams: ' + sum.beamsPass + ' of ' + sum.beams + ' pass — ' + sum.beamsFail + ' fail</strong></p>' +
          wbWorstListHTML('Worst beams', sum.worstBeams);
      } else if (active === 'columns') {
        body += '<p><strong>Columns: ' + sum.columnsPass + ' of ' + sum.columns + ' pass — ' + sum.columnsFail + ' fail</strong></p>' +
          wbWorstListHTML('Worst columns', sum.worstColumns);
      } else if (active === 'slabs') {
        body += '<p><strong>Slabs: ' + sum.slabsPass + ' of ' + sum.slabs + ' pass — ' + sum.slabsFail + ' fail · ' + sum.slabsGroundBearing + ' ground-bearing</strong></p>';
      } else if (active === 'footings') {
        body += '<p><strong>Footings: ' + sum.footingsPass + ' of ' + sum.footings + ' pass</strong></p>';
      } else if (active === 'stairs') {
        body += '<p><strong>Stairs: ' + sum.stairsPass + ' of ' + sum.stairs + ' pass</strong></p>';
      } else if (active === 'roof') {
        body += '<p><strong>Roof: ' + (sum.roofType === 'slab' ? sum.roofSlabsPass + ' of ' + sum.roofSlabs + ' roof slabs pass' : sum.roofPass + ' of ' + sum.roofMembers + ' truss members pass') + '</strong></p>';
      } else {
        body += '<p><strong>Beams ' + sum.beamsPass + ' of ' + sum.beams + ' pass · Columns ' + sum.columnsPass + ' of ' + sum.columns + ' pass · Footings ' + sum.footingsPass + ' of ' + sum.footings + ' pass</strong></p>';
      }
    } else {
      body += '<p class="a2s-muted">The design has not run yet, so no counts are shown — open the Loads page to run it.</p>';
    }
    if (next) body += '<p style="margin:12px 0 0"><a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/' + next.route + '">Continue to ' + esc(next.label) + ' →</a></p>';
    // Stage B — Conditions, at a glance, above the summary: the
    // approach in force and the current grades / cover / loads, with
    // the picker one tap away. (With a member selected the panel
    // shows that member instead — R3 — and the picker stays one tap
    // away on the ribbon. The Editor's own panel calls the same
    // helper — see panelHTML in the editor route.)
    return wbConditionsCardHTML(project) + '<div class="a2s-card"><h2 style="margin-top:0">Summary</h2>' + body + '</div>';
  }
  // Stage B — the Conditions card, shared by the default panel
  // (wbPageSummaryHTML above) and the Editor's own panel.
  function wbConditionsCardHTML(project) {
    var cond = wbConditionsState(project);
    return '<div class="a2s-card"><h2 style="margin-top:0">Conditions</h2>' +
      '<p style="margin:0 0 8px"><strong>Approach: ' + esc(wbApproachText(cond.tp)) + '</strong></p>' +
      (cond.run
        ? '<p class="a2s-muted" style="font-size:13px;margin:0 0 8px">Footing service ' + fmtNum(cond.serviceNow, 1) + ' kN now · ' + fmtNum(cond.serviceWith, 1) + ' kN with the proposal accepted · ' + fmtNum(cond.remaining, 1) + ' kN transfer still unresolved</p>'
        : '<p class="a2s-muted" style="font-size:13px;margin:0 0 8px">The design has not run yet — open the Loads page to run it.</p>') +
      '<p class="a2s-muted" style="font-size:13px;margin:0 0 8px">' + wbSettingsGlance(project) + '</p></div>';
      // Removal Worker A (1 Jan 2027, §5.1 SURFACE) — the Design
      // conditions button lived here; the single entry is now the
      // top-bar Conditions button, always visible. The glance
      // above stays: approach + footing totals + settings, in
      // context, with no second entry.
  }
  function wbPanelContent(project, active, ctx, opts) {
    opts = opts || {};
    if (opts.panelHTML != null) return opts.panelHTML;
    if (wbState.selection) {
      var cached = wbDesignRun(project);
      if (cached.run) {
        var panel = wbSelectionPanelHTML(wbState.selection, cached, project);
        if (panel) return panel;
      }
      return '<div class="a2s-card"><h2 style="margin-top:0">' + esc(wbState.selection.id || 'Selected member') + '</h2>' +
        '<p class="a2s-muted">No design result for this selection on the current run.</p>' +
        '<p><button type="button" class="a2s-btn" data-wb-show-plan>Show in plan</button></p></div>';
    }
    return wbPageSummaryHTML(project, active);
  }

  // ---- Stage 3 Item 2 — member click pop-up ----
  // The owner's instruction (31 Dec): clicking a beam, column,
  // slab, stair, footing or wall opens a SMALL pop-up BESIDE the
  // member — readable info about that member only, editable
  // inline — never the big Properties panel. The panel no longer
  // auto-opens on selection (see wbShellClose / wbRefreshPanel);
  // it opens on demand via the Properties FAB or the pop-up's
  // "Full detail" button. The pop-up is NOT a modal: no scrim,
  // no focus trap; it closes on a click elsewhere and moves to
  // the newly selected member. Every figure comes from the real
  // design / loads run — never invented, never Stitch's numbers.
  var wbMemberPopEl = null; // the live pop-up node (outside-click close)
  var wbPopDocBound = false; // the document pointerdown is bound once

  // Anchor math: the pop-up sits right of the click by default and
  // flips left near the right edge, above near the bottom, clamped
  // inside the worksheet body. (ax, ay) is the click point in
  // worksheet-body pixels; (bw, bh) is the body's live size.
  function wbMemberPopPlace(ax, ay, bw, bh) {
    var W = 272, H = 300; // the card's width + its estimated height
    var side = (ax + 14 + W <= bw) ? 'right' : 'left';
    var left = side === 'right' ? ax + 14 : ax - 14 - W;
    if (bw > W + 16) left = Math.max(8, Math.min(left, bw - W - 8));
    else left = 8;
    var top = (ay + 150 > bh) ? ay - H - 12 : ay - 28;
    top = Math.max(8, Math.min(top, Math.max(8, bh - 120)));
    return { left: Math.round(left), top: Math.round(top), side: side };
  }

  // The click point (client pixels) → worksheet-body pixels, for
  // the pop-up anchor. The body is the pop-up's positioned
  // ancestor, so the anchor survives a re-render at the same view.
  function wbPopAnchorFor(rootEl, pt) {
    var body = rootEl ? rootEl.querySelector('.a2s-ws-body') : null;
    var r = body && body.getBoundingClientRect ? body.getBoundingClientRect() : { left: 0, top: 0 };
    return { ax: (pt && pt.x != null ? pt.x : 0) - (r.left || 0), ay: (pt && pt.y != null ? pt.y : 0) - (r.top || 0) };
  }

  // Room → slab: the takedown panels carry roomIndex + id, and
  // the design slab id IS the panel id — so a room tap finds its
  // slab. Null when the room has no slab panel (unresolved room).
  function wbSlabIdForRoom(project, floorIndex, roomIndex) {
    var cached = wbDesignRun(project);
    var run = cached.run;
    if (!run || !run.loads || !run.loads.perFloor) return null;
    var fl = run.loads.perFloor[floorIndex];
    if (!fl) return null;
    var id = null;
    (fl.panels || []).forEach(function (p) { if (p.roomIndex === roomIndex) id = p.id; });
    return id;
  }
  // Defect 1 (3D click-to-inspect): a slab tap carries the tap's
  // model (x, y) — resolve it to a room by ray casting (the same
  // answer as planview.js's local point-in-polygon fallback), so
  // the frame's slab tap opens the same pop-up as the plan's room
  // tap. Returns the room's index in floor.rooms, or null when
  // the point is in no room (outside the building / in the
  // stairwell opening).
  function wbPointInRoom(floor, x, y) {
    var rooms = (floor && floor.rooms) || [];
    for (var i = 0; i < rooms.length; i++) {
      var poly = rooms[i].polygon || [];
      if (poly.length < 3) continue;
      var inside = false;
      for (var j = 0; j < poly.length; j++) {
        var c = poly[j], d = poly[(j + 1) % poly.length];
        if ((c[1] > y) !== (d[1] > y)) {
          var xInt = c[0] + (y - c[1]) * (d[0] - c[0]) / (d[1] - c[1]);
          if (xInt > x) inside = !inside;
        }
      }
      if (inside) return i;
    }
    return null;
  }
  // identity rows, the one/two numbers that matter (the key line),
  // and where "Full detail" goes (the panel, or the member modal).
  // Worker 7 (A4/H3, 1 Jan 2027) — the pop-up carries NO edit spec
  // any more: the per-member hand-edit form is removed, so there is
  // nothing to apply. Same lookups as wbSelectionPanelHTML — the
  // panel form of the same data — so the pop-up can never disagree
  // with the panel.
  function wbMemberPopData(sel, project) {
    if (!sel || !sel.kind) return null;
    var cached = wbDesignRun(project);
    var run = cached.run;
    if (!run) return null;
    var s = designSettingsFor(project);
    var mat = 'C' + (s.fcu != null ? s.fcu : 30) + ' · fy ' + (s.fy != null ? s.fy : 460);
    function ratioText(w) { return (w == null || w >= 99) ? '—' : fmtNum(w, 2); }
    function findIn(list) {
      var f = null;
      (list || []).forEach(function (m) { if (m.floorIndex === sel.floorIndex && m.id === sel.id) f = m; });
      return f;
    }
    function row(k, v) { return { k: k, v: v }; }
    var d = { title: '', icon: 'tune', status: null, rows: [], key: '', note: '', detail: 'panel' };
    if (sel.kind === 'beam' || sel.kind === 'column') {
      var m = findIn(sel.kind === 'beam' ? run.design.beams : run.design.columns);
      if (!m) return null;
      var bd = m.design || {};
      d.title = (sel.kind === 'beam' ? 'Beam ' : 'Column ') + m.id;
      d.icon = sel.kind === 'beam' ? 'horizontal_rule' : 'vertical_align_center';
      d.status = { pass: m.pass, worst: bd.worstRatio };
      if (sel.kind === 'beam') {
        // The beam's design IS its span design (designBeamLine
        // pushes one entry per span, each carrying its own mid
        // moment + As req) — there is no line-level .spans array
        // on it, so the key reads bd.midMoment / bd.mid.AsReq
        // directly (the old gov-spans lookup always came back
        // empty and the key read a bare "Worst …").
        d.rows = [row('Section', bd.b + ' × ' + bd.h + ' mm'), row('Span', fmtNum(m.L, 2) + ' m'), row('Floor', esc(floorName(m.floorIndex))), row('Material', mat)];
        d.key = 'Worst ' + ratioText(bd.worstRatio) + (bd.mid && bd.mid.AsReq != null ? ' · Midspan M ' + fmtNum(bd.midMoment, 1) + ' kNm · As req ' + fmtNum(bd.mid.AsReq, 0) + ' mm²' : '');
      } else {
        d.rows = [row('Section', bd.b + ' × ' + bd.h + ' mm'), row('Position', wbPosText(m.x, m.y, wbFloorOriginRun(run, m.floorIndex))), row('Floor', esc(floorName(m.floorIndex))), row('Material', mat)];
        d.key = 'Worst ' + ratioText(bd.worstRatio) + (bd.N != null ? ' · Axial N ' + fmtNum(bd.N, 1) + ' kN' : '');
      }
      if (m.override) d.note = 'Edited by ' + esc(m.override.by || 'engineer') + '.';
    } else if (sel.kind === 'transfer') {
      var tb = null;
      (run.design.transferBeams || []).forEach(function (t) { if (t.floorIndex === sel.floorIndex && t.id === sel.id) tb = t; });
      if (!tb) return null;
      var sp = tb.design && tb.design.spans ? tb.design.spans[0] : null;
      d.title = 'Transfer beam ' + tb.id;
      d.icon = 'swap_horiz';
      d.status = { pass: tb.status === 'pass', worst: sp ? sp.worstRatio : null };
      d.rows = [row('Section', sp ? sp.b + ' × ' + sp.h + ' mm' : '—'), row('Span', fmtNum(tb.L, 2) + ' m between ' + esc(tb.aId || '') + ' and ' + esc(tb.bId || '')), row('Floor', esc(floorName(tb.floorIndex))), row('Material', mat)];
      d.key = 'Worst ' + ratioText(sp ? sp.worstRatio : null) + (sp && sp.midMoment != null ? ' · Midspan M ' + fmtNum(sp.midMoment, 1) + ' kNm' : '');
      d.detail = 'modal';
      if (tb.status === 'no-geometry') d.note = esc(tb.reason || 'No transfer beam can be drawn.');
      else if (tb.status === 'fail') d.note = esc(tb.reason || '');
    } else if (sel.kind === 'slab' || sel.kind === 'roof-slab') {
      var sl = findIn(sel.kind === 'slab' ? run.design.slabs : (run.design.roof && run.design.roof.slabs));
      if (!sl) return null;
      var sd = sl.design || {};
      d.title = 'Slab ' + sl.id + (sl.roomName ? ' · ' + sl.roomName : '');
      d.icon = 'grid_view';
      d.status = (sl.groundBearing || sl.undesigned) ? null : { pass: sl.pass, worst: sd.worstRatio };
      d.rows = [row('Type', esc(sd.type || '—')), row('Size', fmtNum(sd.lx, 2) + ' × ' + fmtNum(sd.ly, 2) + ' m'), row('Thickness', (sd.h != null ? sd.h : '—') + ' mm'), row('Floor', esc(floorName(sl.floorIndex))), row('Material', mat)];
      d.key = 'Worst ' + ratioText(sd.worstRatio) + (sd.h != null ? ' · Thickness ' + sd.h + ' mm' : '');
      d.detail = 'modal';
      if (sl.groundBearing) d.note = 'Ground-bearing panel — bears on the ground, not designed as a suspended slab.';
      else if (sl.undesigned) d.note = esc(sl.reason || 'This slab was not designed.');
    } else if (sel.kind === 'footing') {
      // Footings carry no floorIndex — match on id only, the same
      // rule the Footings route's findFooting uses.
      var f = null;
      (run.design.footings && run.design.footings.footings || []).forEach(function (mm) { if (mm.id === sel.id) f = mm; });
      var fPt = null;
      if (!f && sel.id.indexOf('NC') === 0) {
        (run.design.transferProposal.points || []).forEach(function (pp) { if (pp.colId === sel.id) fPt = pp; });
        if (fPt && fPt.footing) f = fPt.footing;
      }
      if (!f) return null;
      var fService = f.serviceN != null ? f.serviceN : (fPt ? fPt.serviceN : null);
      d.title = 'Footing ' + sel.id;
      d.icon = 'foundation';
      d.status = { pass: f.pass, worst: f.worstRatio };
      d.rows = [row('Size', fmtNum(f.L, 2) + ' × ' + fmtNum(f.B, 2) + ' m · ' + f.h + ' mm deep'), row('Service', fService != null ? fmtNum(fService, 1) + ' kN' : '—'), row('Bearing', fmtNum(f.bearingMax, 1) + ' / ' + fmtNum(f.bearingAllowable, 1) + ' kN/m²'), row('Floor', 'Ground')];
      d.key = 'Worst ' + ratioText(f.worstRatio) + ' · Bearing ' + fmtNum(f.bearingMax, 1) + ' / ' + fmtNum(f.bearingAllowable, 1) + ' kN/m²';
      d.detail = 'modal';
      if (f.override) d.note = 'Edited by ' + esc(f.override.by || 'engineer') + '.';
    } else if (sel.kind === 'stair') {
      var st = findIn(run.design.stairs && run.design.stairs.stairs);
      if (!st) {
        // Stage 3 Item 2 — a stair whose design is blocked (no
        // storey height entered) is not in the design run, but it
        // IS drawn on the plan — the tap must still answer. Fall
        // back to the flight geometry from the effective floor:
        // run/width from the drawing, no riser/going (they need
        // the height), no PASS/FAIL, waist edit still offered.
        var effS = null;
        try { effS = wbEffectiveFloor(project, sel.floorIndex); } catch (e) { effS = null; }
        var fl = null;
        if (effS && effS.stairs) {
          var fIdx = parseInt(String(sel.id).split('-F')[1], 10) - 1;
          fl = effS.stairs[fIdx] || null;
        }
        if (!fl) return null;
        var runMmS = fl.orientation === 'h' ? Math.abs(fl.y1 - fl.y0) * 1000 : Math.abs(fl.x1 - fl.x0) * 1000;
        var widthMmS = fl.orientation === 'h' ? Math.abs(fl.x1 - fl.x0) * 1000 : Math.abs(fl.y1 - fl.y0) * 1000;
        d.title = 'Stair ' + sel.id;
        d.icon = 'stairs';
        d.status = null;
        d.rows = [row('Run', fmtNum(runMmS / 1000, 2) + ' m'), row('Width', Math.round(widthMmS) + ' mm'), row('Floor', esc(floorName(sel.floorIndex))), row('Material', mat)];
        d.key = 'Not designed yet — needs a storey height.';
        d.detail = null;
        d.note = 'Enter the floor-to-floor height on the Loads page — the site never invents a storey height, so the riser and going cannot be derived yet.';
      } else {
      var std = st.design || {};
      d.title = 'Stair ' + st.id;
      d.icon = 'stairs';
      d.status = st.undesigned ? null : { pass: st.pass, worst: std.worstRatio };
      d.rows = [row('Riser', std.riserMm + ' mm'), row('Going', std.goingMm + ' mm'), row('Width', std.widthMm + ' mm'), row('Floor', esc(st.floorName || floorName(st.floorIndex))), row('Material', mat)];
      d.key = 'Worst ' + ratioText(std.worstRatio);
      d.detail = 'modal';
      if (st.undesigned) d.note = esc(st.reason || 'This stair was not designed.');
      }
    } else if (sel.kind === 'wall') {
      // Walls are not designed members: length, thickness and the
      // wall weight from the live loads settings — never a PASS /
      // FAIL, never an invented load.
      var eff = null;
      try { eff = wbEffectiveFloor(project, sel.floorIndex); } catch (e) { eff = null; }
      var w = eff && eff.walls ? eff.walls[sel.wallIndex] : null;
      if (!w) return null;
      var wLen = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      var ww = null;
      try { ww = A2S.analysis.wallWeight(loadsSettings(project)); } catch (e) { ww = null; }
      d.title = 'Wall — ' + fmtNum(wLen, 2) + ' m';
      d.icon = 'brick_wall';
      d.status = null;
      d.rows = [row('Length', fmtNum(wLen, 2) + ' m'), row('Thickness', (w.thicknessMm || 225) + ' mm'), row('Floor', esc(floorName(sel.floorIndex))), row('Wall weight', ww && ww.weight != null ? fmtNum(ww.weight, 2) + ' kN/m²' + (ww.type && ww.type.label ? ' · ' + esc(ww.type.label) : '') : '— enter on the Loads page')];
      d.key = 'Length ' + fmtNum(wLen, 2) + ' m · ' + (w.thicknessMm || 225) + ' mm thick';
      d.note = 'Not a designed member — no PASS/FAIL. Thickness is set where the wall is drawn.';
    } else if (sel.kind === 'roof-member') {
      var rm = findIn(run.design.roof && run.design.roof.members);
      if (!rm) return null;
      var rd = rm.design || {};
      var roleWord = rm.role === 'top' ? 'Top chord' : (rm.role === 'bottom' ? 'Bottom chord (ceiling tie)' : 'Web member');
      d.title = 'Truss member ' + rm.id;
      d.icon = 'roofing';
      d.status = { pass: rm.pass, worst: rd.worstRatio };
      d.rows = [row('Role', esc(roleWord)), row('Section', rm.bMm + ' × ' + rm.hMm + ' mm ' + esc(rm.gradeKey || '')), row('Length', fmtNum(rm.lengthM, 2) + ' m'), row('Floor', esc(floorName(rm.floorIndex)))];
      d.key = 'Worst ' + ratioText(rd.worstRatio);
      d.detail = 'modal';
      if (rm.override) d.note = 'Edited by ' + esc(rm.override.by || 'engineer') + '.';
    } else if (sel.kind === 'roof-purlin') {
      var p = null;
      (run.design.roof && run.design.roof.purlins || []).forEach(function (mm) { if (mm.id === sel.id) p = mm; });
      if (!p) return null;
      d.title = 'Purlin at joint ' + p.atJoint;
      d.icon = 'roofing';
      d.status = { pass: p.pass, worst: p.worstRatio };
      d.rows = [row('Section', p.bMm + ' × ' + p.hMm + ' mm'), row('Span between trusses', fmtNum(p.spanM, 2) + ' m'), row('Tributary slope', fmtNum(p.tribSlopeM, 2) + ' m'), row('Floor', esc(floorName(p.floorIndex)))];
      d.key = 'Worst ' + ratioText(p.worstRatio) + ' · Load ' + fmtNum(p.wMedKNm, 3) + ' kN/m';
      d.detail = 'modal';
      if (p.override) d.note = 'Edited by ' + esc(p.override.by || 'engineer') + '.';
    } else if (sel.kind === 'shear-wall') {
      var sw = findIn(run.design.h3 && run.design.h3.shearWalls);
      if (!sw) return null;
      d.title = 'Shear wall ' + sw.id;
      d.icon = 'brick_wall';
      d.status = { pass: sw.pass, worst: sw.worstRatio };
      d.rows = [row('Length', sw.lengthMm + ' mm'), row('Thickness', sw.thicknessMm + ' mm'), row('Shear V', fmtNum(sw.V, 1) + ' kN'), row('Moment M', fmtNum(sw.M, 1) + ' kN·m'), row('Floor', esc(floorName(sw.floorIndex)))];
      d.key = 'Worst ' + ratioText(sw.worstRatio) + ' · V ' + fmtNum(sw.V, 1) + ' kN';
      d.detail = 'modal';
      if (sw.blocked) d.note = 'Blocked — ' + esc(sw.blockedReason || '');
      else if (sw.outsideScope) d.note = 'Outside scope — design in ProtaStructure.';
    } else if (sel.kind === 'room') {
      // A room with no slab panel (unresolved room): the pop-up
      // still opens on the room itself — name, use, floor — with
      // the Label button (no Full detail: there is no design
      // result to show for it).
      var room = null;
      try {
        var effR = wbEffectiveFloor(project, sel.floorIndex);
        room = effR && effR.rooms ? effR.rooms[sel.roomIndex] : null;
      } catch (e) { room = null; }
      if (!room) return null;
      d.title = esc(room.name || room.type || 'Room');
      d.icon = 'meeting_room';
      d.status = null;
      d.rows = [row('Name', esc(room.name || '—')), row('Use', esc(room.type || '—')), row('Floor', esc(floorName(sel.floorIndex)))];
      d.key = 'No slab panel in the design for this room.';
      d.detail = null;
      d.note = 'Label the room from the pop-up, or check the takedown on the Loads page.';
    } else {
      return null;
    }
    return d;
  }

  // The pop-up card itself: one small card, 12px text, Stitch
  // tokens (surface-container-lowest, 1px outline-variant, 4px
  // radius). Renders inside .a2s-ws-body (position:relative), so
  // the inline left/top is body-relative. SHOWS the member's data
  // only — it never hand-edits it. Worker 7 (A4/H3, 1 Jan 2027):
  // the per-member edit form (Width/Depth/Section/Thickness/
  // L/B/h/Waist fields + Apply/Cancel) is REMOVED from the pop-up
  // entirely, with its Apply handlers (wbApplyPanelEdit,
  // wbApplyFootingSize, wbApplyStairWaist) and the edit CSS. The
  // sanctioned correction path stays one tap away: "Full detail"
  // / "Open full calculation" leads to the panel Quick Fix and
  // the member-modal Fix-it buttons.
  function wbMemberPopHTML(project) {
    var pop = wbState.memberPop;
    if (!pop || !pop.kind) return '';
    var sel = { kind: pop.kind, id: pop.id, floorIndex: pop.floorIndex, wallIndex: pop.wallIndex, roomIndex: pop.roomIndex };
    var d = wbMemberPopData(sel, project);
    if (!d) return '';
    var bw = 800, bh = 520;
    try {
      var wsBody = (typeof document !== 'undefined' && document.querySelector) ? document.querySelector('.a2s-ws-body') : null;
      if (wsBody && wsBody.getBoundingClientRect) { var r = wsBody.getBoundingClientRect(); if (r.width) bw = r.width; if (r.height) bh = r.height; }
    } catch (e) { /* the estimate stands */ }
    var place = wbMemberPopPlace(pop.ax || 0, pop.ay || 0, bw, bh);
    var badge = '';
    if (d.status) badge = d.status.pass ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' : '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>';
    var rows = '';
    d.rows.forEach(function (rr) { rows += '<div class="a2s-member-pop-row"><dt>' + esc(rr.k) + '</dt><dd>' + rr.v + '</dd></div>'; });
    var detailBtn = d.detail === 'modal'
      ? '<button type="button" class="a2s-btn" data-wb-open-member>Open full calculation</button>'
      : (d.detail === 'panel' ? '<button type="button" class="a2s-btn" data-wb-pop-detail>Full detail</button>' : '');
    // A slab tapped through its room keeps the labelling door
    // open: the room tap used to open the label picker, and the
    // pop-up now owns that tap — the Label button is the way back.
    var labelBtn = (pop.roomIndex != null)
      ? ' <button type="button" class="a2s-btn" data-wb-pop-label>Label</button>' : '';
    var actions = (detailBtn || labelBtn) ? '<p class="a2s-member-pop-actions">' + detailBtn + labelBtn + '</p>' : '';
    return '<div class="a2s-member-pop" data-wb-member-pop data-wb-member-pop-side="' + place.side + '" style="left:' + place.left + 'px;top:' + place.top + 'px" role="dialog" aria-label="' + esc(d.title) + '">' +
      '<div class="a2s-member-pop-head"><span class="material-symbols-outlined" aria-hidden="true">' + d.icon + '</span><strong>' + esc(d.title) + '</strong>' + badge +
      '<button type="button" class="a2s-member-pop-x" data-wb-pop-close title="Close" aria-label="Close">✕</button></div>' +
      '<dl class="a2s-member-pop-rows">' + rows + '</dl>' +
      (d.key ? '<p class="a2s-member-pop-key">' + esc(d.key) + '</p>' : '') +
      (d.note ? '<p class="a2s-member-pop-note">' + d.note + '</p>' : '') +
      actions +
      '</div>';
  }

  // Shared with the slabs route's thickness trial (Stage G): the
  // slab thickness is ONE setting per project (loads), so the
  // trial Apply writes the same setting + audit — engineer-name
  // gate, audit entry, loads re-run. Returns true when applied.
  // (Worker 7, A4/H3: the pop-up thickness change that used to
  // call this is gone with the pop-up edit form; the trial path
  // in the slab modal is the remaining caller.)
  function wbApplySlabThickness(project, ctx, mm, label) {
    if (wbCheckerBlocksEdit(ctx)) return false;
    var name = wbEngineerName(project);
    if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return false; }
    if (!mm || mm < 100 || mm > 300) { toast(ctx, 'Slab thickness must be 100–300 mm.'); return false; }
    var ls = loadsSettings(project);
    ls.slabThicknessMm = mm;
    wbRecordAudit(project, 'settings', label === 'all slabs' ? 'Slab thickness set to ' + mm + ' mm for all slabs by ' + name : 'Slab thickness set to ' + mm + ' mm (trialled on slab ' + label + ') by ' + name);
    saveLoadsSettings(project, ls);
    toast(ctx, 'Slab thickness ' + mm + ' mm applied — the loads re-run; confirm the loads again on the Loads page.');
    return true;
  }
  // Worker 7 (A4/H3, 1 Jan 2027) — wbApplyFootingSize and
  // wbApplyStairWaist are deleted with the pop-up edit form:
  // their only caller was the pop-up's [data-wb-pop-apply]
  // handler. The footing size edit's override path and the stair
  // waist's loads-setting path both still exist for the Fix-it
  // and modal routes that use them (applyFixToOverrides /
  // saveLoadsSettings); only these two pop-up-only wrappers go.

  // Clicked elsewhere: the pop-up closes in place (the selection
  // stays — the plan's own background click clears that). The
  // plan / frame svgs are excluded: their own tap handlers own
  // those clicks (a member tap moves the pop-up, a background tap
  // clears it through onBackgroundClick). Modals are excluded too.
  function wbPopDocHandler(e) {
    if (!wbState.memberPop) return;
    var t = e && e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-wb-member-pop]')) return;
    if (t.closest('.a2s-sheet-overlay')) return;
    if (t.closest('[data-plan]') || t.closest('[data-frame]')) return;
    wbState.memberPop = null;
    if (wbMemberPopEl && wbMemberPopEl.parentNode) wbMemberPopEl.parentNode.removeChild(wbMemberPopEl);
    wbMemberPopEl = null;
  }

  // Pop-up buttons: Close (close in place — no re-render, no
  // save), "Full detail" (close the pop-up, open the Properties
  // panel), and "Open full calculation" (bound by the existing
  // bindWorkbenchPanel, data-wb-open-member). "Label" re-opens
  // the room label picker the room tap used to open. Worker 7
  // (A4/H3, 1 Jan 2027) — the Apply bindings are deleted with
  // the pop-up edit form: there is no staged edit left to apply
  // or discard, so Close just closes, with no toast.
  function wbBindMemberPop(rootEl, project, active, ctx) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    var popEl = rootEl.querySelector('[data-wb-member-pop]');
    wbMemberPopEl = popEl || null;
    if (!popEl) return;
    if (!wbPopDocBound && typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('pointerdown', wbPopDocHandler, true);
      wbPopDocBound = true;
    }
    popEl.querySelectorAll('[data-wb-pop-close]').forEach(function (b) {
      b.addEventListener('click', function () {
        wbState.memberPop = null;
        if (popEl.parentNode) popEl.parentNode.removeChild(popEl);
        wbMemberPopEl = null;
      });
    });
    popEl.querySelectorAll('[data-wb-pop-detail]').forEach(function (b) {
      b.addEventListener('click', function () {
        wbState.memberPop = null;
        wbState.panelOpen = true;
        wbState.panelCollapsed = false;
        go(ctx, '#/app/project/' + project.id + '/' + wbRouteFor(active));
      });
    });
    popEl.querySelectorAll('[data-wb-pop-label]').forEach(function (b) {
      b.addEventListener('click', function () {
        var pop = wbState.memberPop;
        if (!pop || pop.roomIndex == null) return;
        wbState.memberPop = null;
        openLabelForEditor(pop.roomIndex);
      });
    });
  }

  // Insert (or move) the pop-up in place, without re-rendering
  // the route — the frame route never re-renders on selection (a
  // fresh renderFrame would reset the orbit), so the pop-up is
  // placed by hand and bound by hand. The editor re-renders on
  // selection, so it gets the pop-up from its own HTML instead.
  function wbShowMemberPop(rootEl, project, active, ctx) {
    if (!rootEl || !rootEl.querySelector) return;
    var body = rootEl.querySelector('.a2s-ws-body');
    if (!body) return;
    var old = rootEl.querySelector('[data-wb-member-pop]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var html = wbMemberPopHTML(project);
    if (!html) { wbMemberPopEl = null; return; }
    if (typeof document !== 'undefined' && document.createElement) {
      var wrap = document.createElement('div');
      wrap.innerHTML = html;
      var node = wrap.firstChild;
      if (node) body.appendChild(node);
    } else {
      return; // no DOM to place it in
    }
    wbBindMemberPop(rootEl, project, active, ctx);
  }

  // ---- status bar (R10, mockup monospace form) ----
  // Status bar data (31 Dec, Frame audit #5): the live design run
  // + the live cursor/zoom, computed once for the bar — never two
  // sources of the same numbers.
  function wbStatusData(project, statusExtra) {
    var cached = wbDesignRun(project);
    var run = cached.run, sum = run ? run.design.summary : null;
    var verdict = '— Design not run yet';
    var counts = 'Beams —/— · Columns —/— · Footings —/—';
    var unres = '';
    // Worker 11 (M3/C2, 1 Jan 2027) — the short forms the status
    // bar shows at <=899 px, where the long forms cannot fit on
    // one line. Same numbers, never a second source.
    var verdictShort = '—';
    var countsShort = 'B —/— · C —/— · F —/—';
    var unresShort = '';
    if (sum) {
      var fails = (sum.beamsFail || 0) + (sum.columnsFail || 0) + (sum.slabsFail || 0) + (sum.footingsFail || 0);
      verdict = fails === 0 ? '✓ PASS — every member passes' : '✗ FAIL — ' + fails + ' member' + (fails === 1 ? '' : 's') + ' fail';
      counts = 'Beams ' + sum.beamsPass + '/' + sum.beams + ' · Columns ' + sum.columnsPass + '/' + sum.columns + ' · Footings ' + sum.footingsPass + '/' + sum.footings;
      verdictShort = fails === 0 ? '✓ PASS' : '✗ FAIL ' + fails;
      countsShort = 'B ' + sum.beamsPass + '/' + sum.beams + ' · C ' + sum.columnsPass + '/' + sum.columns + ' · F ' + sum.footingsPass + '/' + sum.footings;
      var un = 0;
      try { un = run.loads.totals.unresolvedTransfer.value + run.loads.totals.unresolvedStair.value; } catch (e) { un = 0; }
      if (un > 0) unres = 'Unresolved ' + fmtNum(un, 1) + ' kN';
      if (un > 0) unresShort = 'Unres ' + fmtNum(un, 1) + ' kN';
    }
    // Stage B: the approach in force is always visible (slash form,
    // like the other status-bar counts — never "X of Y" here).
    var approach = '';
    if (run && run.design.transferProposal) {
      var ap = wbApproachOf(run.design.transferProposal);
      if (ap.key !== 'none') approach = 'Approach ' + (ap.key === 'transfer' ? 'Transfer-beam ' : 'Main frame only ') + ap.accepted + '/' + ap.total;
    }
    var xy = wbState.cursor ? wbCursorText(wbState.cursor.x, wbState.cursor.y) : 'Cursor — move over the plan';
    // Stage 3 Item 1 — the zoom % is always real, never "—%".
    var zoom = wbState.zoomPct != null ? ('Zoom ' + wbState.zoomPct + '%') : 'Zoom 100%';
    // Stage 2 — save indicator: the store stamps updatedAt on
    // every save, so this is the last real save time, never a
    // guess. HH:MM local time.
    var saved = 'Not saved yet';
    try {
      if (project.updatedAt) {
        var sd = new Date(project.updatedAt);
        if (!isNaN(sd.getTime())) saved = 'Saved · ' + sd.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      }
    } catch (e) { saved = 'Not saved yet'; }
    return { storey: storeyLabel(project), saved: saved, xy: xy, zoom: zoom, verdict: verdict, counts: counts, unres: unres, verdictShort: verdictShort, countsShort: countsShort, unresShort: unresShort, approach: approach, extra: statusExtra || '' };
  }
  // Removal Worker A (1 Jan 2027, §3.24) — the status details
  // sheet is gone: wbStatusMetricsHTML (its content builder) is
  // deleted with its CSS; the bar itself carries the FAIL verdict,
  // member counts and unresolved load now.
  // Clean pass (1 Jan 2027) + full-scan §3.21 — the status bar is
  // the Stitch items in ONE line only: the FAIL verdict, the member
  // counts, the unresolved load, the Keys hint as TEXT, and the
  // Continue link. Nothing else: no storeys, no saved time, no
  // cursor X/Y, no zoom % (both live in the View tool set),
  // no Details button (the sheet it opened is a §3.24 removal —
  // the counts and unresolved load it held are in the bar now), no
  // Keys button (the hint lists the shortcuts inline), no command
  // expand button (the command line is always visible now), and no
  // hide-status chevron (the FAIL count must never be hideable).
  function wbStatusHTML(project, active, statusExtra) {
    var d = wbStatusData(project, statusExtra);
    var next = wbNextStep(active);
    return '<div class="a2s-wb-status" data-wb-status role="status">' +
      '<span class="a2s-wb-status-verdict">' + esc(d.verdict) + '</span>' +
      '<span class="a2s-wb-status-verdict-short">' + esc(d.verdictShort) + '</span>' +
      '<span class="a2s-wb-status-counts">' + esc(d.counts) + '</span>' +
      '<span class="a2s-wb-status-counts-short">' + esc(d.countsShort) + '</span>' +
      (d.unres ? '<span class="a2s-wb-status-unres">' + esc(d.unres) + '</span>' + '<span class="a2s-wb-status-unres-short">' + esc(d.unresShort) + '</span>' : '') +
      // The Keys hint is text, never a button: V select, H pan, W
      // wall, C column, B beams page, G grid — verified in
      // wbHandleKey. (Stitch says "B beam" but live B opens the
      // Beams page, so the hint says "B beams", never invented.)
      '<span class="a2s-wb-status-keys">Keys: V select · H pan · W wall · C col · B beams · G grid</span>' +
      (next ? '<span class="a2s-wb-status-next"><a href="#/app/project/' + project.id + '/' + next.route + '">Continue to ' + esc(next.label) + ' →</a></span>' : '') +
      '</div>';
  }

  // ---- design conditions picker (Stage B) ----
  // The picker is a new front door to EXISTING mechanisms — it
  // changes no engine, number, clause, standard or default:
  //  - the structural approach is the transfer proposal's own
  //    per-point decisions (project.analysis.transferProposal.
  //    decisions, Piece 3): "Accept all 19" / "Reject all 19" set
  //    all 19 decisions at once, recorded by engineer name (a
  //    rejection carries one recorded reason, as the per-point
  //    reject does); "Choose per point…" opens the existing
  //    transfer proposal modal on the Footings page.
  //  - the design settings are the loads settings
  //    (project.analysis.settings via loadsSettings /
  //    saveLoadsSettings): fcu, fy, exposure (cover follows from
  //    BS 8110 Table 3.3), finishes, per-floor imposed use. The
  //    same standards text as the Loads page sits beside every
  //    field; deviations are flagged by name (AN.validateSettings)
  //    and always allowed.
  // Nothing is applied silently: approach buttons save and re-run
  // at once (spinner + status line, button disabled while it runs);
  // settings are staged until "Apply settings" (R4), which saves
  // once, re-runs once and closes. The engineer-name gate (the
  // same message as the design settings / proposal modals) is
  // enforced on every apply. After an apply the page behind
  // re-renders (same-hash navigate), so the status bar, tree and
  // panel show the new state while the picker stays open.
  function wbGetTransferProposal(project) {
    return (project.analysis && project.analysis.transferProposal) || { decisions: {} };
  }
  function wbSaveTransferProposal(project, tp) {
    project.analysis = project.analysis || {};
    project.analysis.transferProposal = tp;
    saveProject(project);
  }
  function wbEngineerName(project) {
    var s = designSettingsFor(project);
    return s ? (s.engineerName || '').trim() : '';
  }
  // The approach in force, from the proposal's own counts: the
  // transfer-beam approach is in force whenever at least one point
  // is accepted; main-frame-only is 0 accepted.
  function wbApproachOf(tp) {
    if (!tp || !tp.totalCount) return { key: 'none', name: 'No transfer proposal', accepted: 0, total: 0, rejected: 0, proposed: 0 };
    var acc = tp.acceptedCount || 0;
    return {
      key: acc === 0 ? 'main' : 'transfer',
      name: acc === 0 ? 'Main frame only' : 'Transfer-beam',
      accepted: acc, total: tp.totalCount,
      rejected: tp.rejectedCount || 0, proposed: tp.proposedCount || 0
    };
  }
  function wbApproachText(tp) {
    var a = wbApproachOf(tp);
    if (a.key === 'none') return 'No transfer proposal — every transfer load already has a path to the footings';
    return a.name + ' — ' + a.accepted + ' of ' + a.total + ' accepted';
  }
  // Current conditions, from the live design run: footing service
  // total now, footing service total with the proposal accepted,
  // transfer service still unresolved, and the approach.
  function wbConditionsState(project) {
    var cached = wbDesignRun(project);
    var run = cached.run;
    if (!run) return { run: null, tp: null, approach: wbApproachOf(null), serviceNow: null, serviceWith: null, remaining: null, unresolved: null };
    var tp = run.design.transferProposal;
    return {
      run: run, tp: tp, approach: wbApproachOf(tp),
      serviceNow: run.loads.totals.footing.serviceTotal.value,
      serviceWith: tp.totalsWithProposal.serviceTotal.value,
      remaining: tp.remainingService,
      unresolved: run.loads.totals.unresolvedTransfer.value
    };
  }
  function wbSettingsGlance(project) {
    try {
      var s = loadsSettings(project);
      if (!s) return '';
      var AN = A2S.analysis;
      var cover = AN ? AN.coverFor(s.exposure, s.fcu) : null;
      var uses = (project.storeys || []).map(function (f, i) {
        var u = (s.floorUses || [])[i] || 'dwelling';
        var d = AN && AN.IMPOSED ? AN.IMPOSED[u] : null;
        return esc(f.name || floorName(i)) + ' ' + (d ? d.label + ' ' + (d.qk == null ? 'to be determined' : d.qk + ' kN/m²') : u);
      }).join(' · ');
      return 'C' + s.fcu + ' · fy ' + s.fy + ' N/mm² · cover ' + (cover && cover.permitted ? cover.coverMm + ' mm (' + esc(s.exposure) + ', BS 8110 Table 3.3)' : 'not permitted for C' + s.fcu + ' / ' + esc(s.exposure)) +
        ' · finishes ' + s.finishes + ' kN/m² · slab ' + s.slabThicknessMm + ' mm' +
        (uses ? ' · ' + uses : '');
    } catch (e) { return ''; }
  }

  // ---- Stage E — audit trail + Engineer/Checker roles ----
  // The audit trail is a per-project log of REAL events only
  // (import, frame generated, loads confirmed, settings applied,
  // fix applied, transfer decision, checker decision, export,
  // issue stamp). Entries are recorded when the action actually
  // happens — never seeded, never hardcoded, never back-filled.
  // A fresh project starts with its real import event only.
  // Stored on the project (project.audit, oldest first, capped
  // at 200 entries) so it survives save/reload like any other
  // project property. Rendered newest first.
  function wbAuditOf(project) {
    return (project && Array.isArray(project.audit)) ? project.audit : [];
  }
  function wbRecordAudit(project, kind, text) {
    if (!project || !text) return;
    var list = wbAuditOf(project);
    list.push({ at: nowISO(), by: wbEngineerName(project) || 'engineer', kind: kind, text: text });
    if (list.length > 200) list.splice(0, list.length - 200);
    project.audit = list;
  }
  // Record + save in one step, for actions that do not save the
  // project themselves (exports, downloads).
  function wbLogAudit(project, kind, text) {
    wbRecordAudit(project, kind, text);
    saveProject(project);
  }
  // An async action (60 ms timer) may fire after another render
  // saved a newer copy of the same project: re-read the stored
  // project first, or the save at the end of this callback would
  // silently overwrite the newer state (a checker decision, a fix,
  // an export stamp) with this callback's stale clone. In the
  // normal case the stored copy is identical, so this changes
  // nothing — it only stops the last writer from winning.
  function wbFreshProject(project) {
    try {
      var fresh = storeAPI().getProject && storeAPI().getProject(project.id);
      return fresh || project;
    } catch (e) { return project; }
  }
  // "31 Dec 2026, 18:20" — date + time, local time.
  function wbAuditWhen(at) {
    try {
      var d = new Date(at);
      if (isNaN(d.getTime())) return String(at || '');
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
        d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return String(at || ''); }
  }
  // The stable key for one member's checker review — the same
  // 'kind:floor:id' form the Issue Report gate already uses as a
  // memberKey, so a review, a gate entry and an Open button all
  // agree on the member.
  function wbMemberKey(sel) {
    return sel.kind + ':' + sel.floorIndex + ':' + sel.id;
  }
  var WB_KIND_WORDS = {
    beam: 'Beam', column: 'Column', transfer: 'Transfer beam', slab: 'Slab',
    'roof-slab': 'Roof slab', footing: 'Footing', stair: 'Stair',
    'roof-member': 'Truss member', 'roof-purlin': 'Purlin', 'shear-wall': 'Shear wall'
  };
  function wbMemberLabel(key) {
    var parts = String(key || '').split(':');
    var kind = parts[0] || '', floor = parseInt(parts[1], 10), id = parts.slice(2).join(':');
    var word = WB_KIND_WORDS[kind] || kind;
    return word + ' ' + id + (isFinite(floor) ? ' · ' + floorName(floor) : '');
  }
  function wbCheckerReviews(project) {
    return (project.analysis && project.analysis.checkerReviews) || {};
  }
  // The role is per-session (wbState, never stored on the
  // project — a stored role could confuse the next user). Every
  // decision the checker makes IS stored with the project.
  // Checker is review-only: comment + accept/reject. Anything
  // that would edit the design refuses with this toast and
  // returns true (the caller returns without saving).
  function wbCheckerBlocksEdit(ctx) {
    if ((wbState.role || 'engineer') !== 'checker') return false;
    toast(ctx, 'Checker is review-only — switch back to Engineer to edit the design.');
    return true;
  }
  function wbRouteFor(active) {
    var route = 'editor';
    WB_FLOW.forEach(function (f) { if (f.key === active) route = f.route; });
    if (active === 'issue') route = 'issue';
    return route;
  }
  function wbRoleToggleHTML() {
    var role = wbState.role || 'engineer';
    return '<div class="a2s-role-toggle" role="group" aria-label="Role">' +
      '<span class="a2s-role-label">Role:</span>' +
      '<button type="button" class="a2s-role-btn' + (role === 'engineer' ? ' a2s-role-btn-on' : '') + '" data-wb-role="engineer" aria-pressed="' + (role === 'engineer') + '">Engineer</button>' +
      '<button type="button" class="a2s-role-btn' + (role === 'checker' ? ' a2s-role-btn-on' : '') + '" data-wb-role="checker" aria-pressed="' + (role === 'checker') + '">Checker</button>' +
      '</div>';
  }
  // The checker review section in the properties panel. In Checker
  // mode it is the comment box + Accept / Reject buttons; in
  // Engineer mode it is a read-only line when a review exists (so
  // the engineer sees the checker's verdict on the member), and a
  // one-line note when none exists yet.
  function wbReviewHTML(sel, project, title) {
    var key = wbMemberKey(sel);
    var r = wbCheckerReviews(project)[key] || null;
    var h = '<div class="a2s-review" data-wb-review><h3 style="margin:12px 0 8px">Checker review</h3>';
    if (r) {
      h += '<p>' + wbCheckStatusBadge(r.status) +
        ' by ' + esc(r.by || 'checker') + ' · ' + esc(wbAuditWhen(r.at)) +
        (r.comment ? ' — ' + esc(r.comment) : '') + '</p>';
    }
    if ((wbState.role || 'engineer') === 'checker') {
      h += '<p style="margin:8px 0"><label>Review comment<br><textarea data-wb-review-comment rows="2" placeholder="What did you check? A rejection needs a reason.">' + esc(r ? (r.comment || '') : '') + '</textarea></label></p>' +
        '<p style="margin:8px 0"><button type="button" class="a2s-btn a2s-btn-primary" data-wb-review-accept>Accept</button> ' +
        '<button type="button" class="a2s-btn" data-wb-review-reject>Reject</button></p>' +
        '<p class="a2s-muted" style="font-size:13px">Checker is review-only — comment + accept/reject only. Editing the design stays with the Engineer role.</p>' +
        '<p class="a2s-muted" data-wb-review-status style="font-size:13px"></p>';
    } else if (!r) {
      h += '<p class="a2s-muted" style="font-size:13px">No checker review yet — switch to the Checker role to review this member.</p>';
    }
    return h + '</div>';
  }
  // One checker decision on the selected member. A rejection
  // needs a comment (that is the reason the gate shows). The
  // decision is stored with the project and recorded in the audit
  // trail; the panel re-renders on the same member so the verdict
  // is visible at once. The name gate is the same as every other
  // decision — the name in Design settings is the reviewer.
  function wbApplyCheckerReview(rootEl, project, active, ctx, status, btn) {
    var name = wbEngineerName(project);
    if (!name) { toast(ctx, 'Enter your name in Design settings first — every checker decision is recorded with your name.'); return; }
    var sel = wbState.selection;
    if (!sel) return;
    var panel = rootEl ? rootEl.querySelector('[data-wb-panel-body]') : null;
    var commentEl = panel ? panel.querySelector('[data-wb-review-comment]') : null;
    var comment = commentEl ? (commentEl.value || '').trim() : '';
    if (status === 'rejected' && !comment) {
      toast(ctx, 'Give a reason for rejecting — the member stays blocked until it is fixed and accepted.');
      if (commentEl && commentEl.focus) commentEl.focus();
      return;
    }
    var statusEl = rootEl ? rootEl.querySelector('[data-wb-review-status]') : null;
    if (statusEl) statusEl.textContent = status === 'accepted' ? 'Recording acceptance…' : 'Recording rejection…';
    if (btn) setBusy(btn, true, 'Saving…');
    setTimeout(function () {
      try {
        var key = wbMemberKey(sel);
        // Stage G — the panel and the check dock share one writer.
        var err = wbWriteMemberReview(project, key, status, comment, name);
        if (err) { toast(ctx, err); return; }
        var label = wbMemberLabel(key);
        toast(ctx, 'Checker ' + status + ' ' + label + ' — recorded.');
        if (isFinite(sel.floorIndex)) wbState.pendingFloor = sel.floorIndex;
        var route = wbRouteFor(active);
        if (route === 'editor' || route === 'frame') {
          wbState.pendingSelection = { kind: sel.kind, id: sel.id, floorIndex: sel.floorIndex };
        }
        go(ctx, '#/app/project/' + project.id + '/' + route);
      } finally {
        if (btn) setBusy(btn, false);
      }
    }, 60);
  }
  // ---- Stage G — check-dock writers + badges (shared by the
  // properties panel and the Issue Report check dock) ----
  // One checker decision on one member, written the same way from
  // both places: the engineer-name gate, a rejection needs a
  // comment, the decision is stored with the project and recorded
  // in the audit trail. Statuses: accepted / under-review /
  // waitlisted / rejected. Anything but accepted blocks the issue
  // stamp through the SAME Stage D gate (checkerOpen counts every
  // non-accepted status) — there is no parallel gate.
  var WB_CHECK_STATUSES = ['accepted', 'under-review', 'waitlisted', 'rejected'];
  var WB_CHECK_STATUS_WORDS = { accepted: 'Accepted', 'under-review': 'Under review', waitlisted: 'Waitlisted', rejected: 'Rejected' };
  function wbCheckStatusBadge(status) {
    if (status === 'accepted') return '<span class="a2s-verdict a2s-verdict-pass">✓ ACCEPTED</span>';
    if (status === 'rejected') return '<span class="a2s-verdict a2s-verdict-fail">✗ REJECTED</span>';
    if (status === 'under-review') return '<span class="a2s-verdict a2s-verdict-nogeo">UNDER REVIEW</span>';
    if (status === 'waitlisted') return '<span class="a2s-verdict a2s-verdict-nogeo">WAITLISTED</span>';
    return '<span class="a2s-verdict a2s-verdict-nogeo">AWAITING DECISION</span>';
  }
  // The core member-review write. Returns '' on success or the
  // reason it refused (the caller shows it as a toast).
  function wbWriteMemberReview(project, key, status, comment, name) {
    if (!name) return 'Enter your name in Design settings first — every checker decision is recorded with your name.';
    if (WB_CHECK_STATUSES.indexOf(status) === -1) return 'Unknown review status.';
    if (status === 'rejected' && !(comment || '').trim()) return 'Give a reason for rejecting — the member stays blocked until it is fixed and accepted.';
    project = wbFreshProject(project);
    var reviews = wbCheckerReviews(project);
    reviews[key] = { status: status, by: name, at: nowISO(), comment: (comment || '').trim() };
    project.analysis = project.analysis || {};
    project.analysis.checkerReviews = reviews;
    wbRecordAudit(project, 'checker', 'Checker ' + (status === 'accepted' ? 'accepted ' : status === 'rejected' ? 'rejected ' : 'marked ' + status + ' ') + wbMemberLabel(key) + (comment ? ' — ' + comment : ''));
    saveProject(project);
    return '';
  }
  // The core transfer-point review write. The proposal itself only
  // knows accepted / rejected / proposed (the engine rebuilds the
  // points from the stored decisions), so Under review / Waitlisted
  // keep the point proposed (awaiting decision) and record the
  // checker's working status + comment on the stored decision — the
  // gate reads it back, so the point still blocks exactly like any
  // other unaccepted item. A rejection stores the comment as the
  // reject reason, exactly like the proposal modal.
  function wbWriteTransferReview(project, pointId, status, comment, name) {
    if (!name) return 'Enter your name in Design settings first — every checker decision is recorded with your name.';
    if (WB_CHECK_STATUSES.indexOf(status) === -1) return 'Unknown review status.';
    if (status === 'rejected' && !(comment || '').trim()) return 'Give a reason for rejecting — the point stays blocked until it is fixed and accepted.';
    project = wbFreshProject(project);
    var tp = wbGetTransferProposal(project);
    tp.decisions = tp.decisions || {};
    var dec = tp.decisions[pointId] || {};
    if (status === 'accepted') { dec.status = 'accepted'; delete dec.reviewStatus; dec.reason = ''; }
    else if (status === 'rejected') { dec.status = 'rejected'; dec.reason = (comment || '').trim(); delete dec.reviewStatus; }
    else { dec.status = 'proposed'; dec.reviewStatus = status; }
    dec.by = name;
    if (comment != null) dec.reviewComment = (comment || '').trim();
    tp.decisions[pointId] = dec;
    wbSaveTransferProposal(project, tp);
    wbRecordAudit(project, 'checker', 'Checker ' + (status === 'accepted' ? 'accepted transfer point ' : status === 'rejected' ? 'rejected transfer point ' : 'marked transfer point ') + pointId + ' ' + status + (comment ? ' — ' + comment : ''));
    saveProject(project);
    return '';
  }
  // The display status of a transfer point on the checklist: the
  // checker's working status when the point is still proposed, else
  // the proposal's own status.
  function wbTransferDisplayStatus(project, p) {
    var dec = null;
    try { dec = ((project.analysis || {}).transferProposal || {}).decisions || {}; dec = dec[p.id] || null; } catch (e) { dec = null; }
    if (p.status === 'proposed' && dec && dec.reviewStatus) return dec.reviewStatus;
    return p.status;
  }
  function wbTransferDisplayComment(project, p) {
    var dec = null;
    try { dec = ((project.analysis || {}).transferProposal || {}).decisions || {}; dec = dec[p.id] || null; } catch (e) { dec = null; }
    if (p.status === 'rejected') return p.rejectReason || '';
    if (dec && dec.reviewComment) return dec.reviewComment;
    return '';
  }

  // ---- Stage G — import progress steps + 3-box report ----
  // The reason a skipped entity type could not be read — the parser
  // counts skipped entities by type, and these are the real reasons
  // from the parser's own warnings, never invented per file.
  function wbSkippedReason(type) {
    if (type === 'INSERT') return 'Blocks / furniture / sanitary are not wall lines — not imported in v1';
    if (type === 'DIMENSION') return 'Dimensions are annotations, not walls';
    if (type === 'HATCH') return 'Hatches are fill, not walls';
    if (type === 'ARC' || type === 'CIRCLE' || type === 'SPLINE' || type === 'ELLIPSE') return 'Curved entities are not wall lines in v1';
    return 'Entity type not imported in v1';
  }
  // The 3-box import report, built from the real import/cleanup at
  // Generate time: what the drawing held, what cleanup changed, and
  // what could not be read — with the parser's own counts and
  // reasons. Returns null for the sample path (no file was imported).
  function wbBuildImportReport(floors, reuse, sampleId, project, layouts) {
    if (sampleId) return null;
    var out = { at: nowISO(), floors: [] };
    (project.storeys || []).forEach(function (fl, i) {
      var f = (floors || [])[i] || null;
      var src = f;
      if (i > 0 && reuse && reuse[i]) src = (floors || [])[0] || null;
      if (!src || (!src.parsed && !src.applied)) return;
      var rep = (src.cleanup && src.cleanup.report) || null;
      var rem = (src.cleanup && src.cleanup.removal) || null;
      var cat = rem ? rem.categories : null;
      var parsed = src.parsed || null;
      var skipped = (parsed && parsed.skipped) || {};
      var unread = [];
      Object.keys(skipped).forEach(function (k) {
        if (skipped[k] > 0) unread.push({ type: k, count: skipped[k], reason: wbSkippedReason(k) });
      });
      // Malformed entities carry their own warning text (a LINE with
      // no endpoints, a one-vertex polyline) — the per-type skip
      // warnings are already counted above, so they are excluded
      // here rather than double-counted.
      var seenWarn = {};
      (parsed && parsed.warnings || []).forEach(function (w) {
        if (String(w).indexOf('Entity type "') === 0) return;
        if (seenWarn[w]) return;
        seenWarn[w] = true;
        unread.push({ type: 'Malformed entity', count: 1, reason: String(w) });
      });
      var lay = (layouts || [])[i] || {};
      var stats = lay.stats || { columns: 0, beams: 0 };
      out.floors.push({
        name: fl.name || floorName(i),
        fileName: src.fileName || '',
        reused: !!(i > 0 && reuse && reuse[i]),
        found: {
          walls: (fl.walls || []).length, rooms: (fl.rooms || []).length,
          stairFlights: rep ? (rep.stairsKept || 0) : 0, stairTreads: rep ? (rep.stairTreads || 0) : 0,
          roomLabels: rem ? (rem.keptRoomLabels || 0) : 0,
          columns: stats.columns || 0, beams: stats.beams || 0
        },
        cleanup: rep ? {
          inputWalls: rep.inputWalls || 0, outputWalls: rep.outputWalls || 0,
          mergedPairs: rep.mergedPairs || 0, bridgedGaps: rep.bridgedGaps || 0,
          removed: cat ? {
            blocks: cat.blocks || 0, dimensions: cat.dimensions || 0, hatches: cat.hatches || 0,
            curves: cat.curves || 0, otherEntities: cat.otherEntities || 0, annotations: cat.annotations || 0,
            nonWallLines: cat.nonWallLines || 0
          } : null
        } : null,
        unread: unread
      });
    });
    return out.floors.length ? out : null;
  }
  // One floor's three boxes: Found on drawing / Cleanup — what
  // changed / Could not read. Counts are the report's own — this
  // renderer never computes a number.
  function wbImportReportHTML(report) {
    if (!report || !report.floors || !report.floors.length) return '';
    var h = '<div class="a2s-card" data-import-report><h2 style="margin-top:0">Import report</h2>' +
      '<p class="a2s-muted" style="font-size:13px">From the drawing file' + (report.at ? ' · ' + esc(String(report.at).slice(0, 10)) : '') + ' — every count below comes from the import and cleanup that just ran.</p>';
    report.floors.forEach(function (fl) {
      var f = fl.found, c = fl.cleanup;
      var removedTotal = 0;
      if (c && c.removed) Object.keys(c.removed).forEach(function (k) { removedTotal += c.removed[k] || 0; });
      h += '<h3 style="margin:16px 0 8px">' + esc(fl.name) + (fl.fileName ? ' · ' + esc(fl.fileName) : '') + (fl.reused ? ' (same plan reused)' : '') + '</h3>' +
        '<div class="a2s-import-boxes">' +
        '<div class="a2s-import-box" data-import-box="found"><h3>Found on drawing</h3><ul>' +
        '<li>' + f.walls + ' wall segments</li>' +
        '<li>' + f.rooms + ' rooms</li>' +
        '<li>' + f.stairFlights + ' stair flight(s) · ' + f.stairTreads + ' treads</li>' +
        '<li>' + f.roomLabels + ' room label(s) kept</li>' +
        '<li>' + f.columns + ' columns · ' + f.beams + ' beams placed</li>' +
        '</ul></div>' +
        '<div class="a2s-import-box" data-import-box="cleanup"><h3>Cleanup — what changed</h3>' +
        (c
          ? '<ul><li>' + c.inputWalls + ' wall segments in → ' + c.outputWalls + ' walls out</li>' +
            '<li>' + c.mergedPairs + ' face pair(s) merged</li>' +
            '<li>' + c.bridgedGaps + ' gap(s) bridged</li>' +
            '<li>' + removedTotal + ' entit' + (removedCount(removedTotal)) + ' removed (blocks ' + c.removed.blocks + ' · dimensions ' + c.removed.dimensions + ' · hatches ' + c.removed.hatches + ' · curves ' + c.removed.curves + ' · other ' + c.removed.otherEntities + ' · annotations ' + c.removed.annotations + ' · non-wall lines ' + c.removed.nonWallLines + ')</li></ul>'
          : '<p class="a2s-muted">No cleanup ran for this floor.</p>') +
        '</div>' +
        '<div class="a2s-import-box" data-import-box="unread"><h3>Could not read</h3>' +
        (fl.unread.length
          ? '<ul>' + fl.unread.map(function (u) { return '<li><strong>' + esc(u.type) + '</strong> × ' + u.count + ' — ' + esc(u.reason) + '</li>'; }).join('') + '</ul>'
          : '<p class="a2s-muted">Nothing — every entity in the file was read.</p>') +
        '</div></div>';
    });
    return h + '<p style="margin:12px 0 0"><button type="button" class="a2s-btn" data-import-report-dismiss>Dismiss this report</button></p></div>';
    function removedCount(n) { return n === 1 ? 'y' : 'ies'; }
  }

  // ---- Stage G — takedown as a visual path chain ----
  // One load path (slab → beam → column → footing) for one
  // ground-floor column stack, from the real takedown data. The
  // linkage is the engine's own: beams whose end lands within
  // 0.06 m of the column (the engine's match tolerance), panels
  // whose edges name those beams, the column's own accumulated
  // takedown row, and the footing designed for that column. Every
  // value is a traced takedown/design value — nothing is summed
  // from a different source than the row that carries it.
  function wbLoadPathChain(result, designRun, colId) {
    if (!result || !result.perFloor || !result.perFloor.length) return null;
    var ground = (result.perFloor[0] && result.perFloor[0].columns) || [];
    if (!ground.length) return null;
    var cols = ground.slice().sort(function (a, b) { return ((b.serviceLoad && b.serviceLoad.value) || 0) - ((a.serviceLoad && a.serviceLoad.value) || 0); });
    var sel = null;
    cols.forEach(function (c) { if (c.id === colId) sel = c; });
    if (!sel) sel = cols[0];
    function near(x1, y1, x2, y2) { return Math.hypot(x1 - x2, y1 - y2) <= 0.06; }
    var panels = [], beams = [], slabArea = 0, slabService = 0, beamReaction = 0;
    result.perFloor.forEach(function (fl, fi) {
      var row = null;
      (fl.columns || []).forEach(function (c) { if (near(c.x, c.y, sel.x, sel.y)) row = c; });
      if (!row) return;
      slabArea += (row.slabArea && row.slabArea.value) || 0;
      var frame = [];
      (fl.beams || []).forEach(function (b) {
        var end = null;
        if (near(b.x1, b.y1, row.x, row.y)) end = 'L';
        else if (near(b.x2, b.y2, row.x, row.y)) end = 'R';
        if (!end) return;
        frame.push({ beam: b, end: end });
        beamReaction += ((end === 'L' ? b.reactionLeft.service : b.reactionRight.service) || {}).value || 0;
      });
      var frameIds = {};
      frame.forEach(function (fr) { frameIds[fr.beam.id] = true; beams.push({ floorIndex: fi, beam: fr.beam, end: fr.end }); });
      (fl.panels || []).forEach(function (p) {
        var feeds = (p.edges || []).some(function (e) { return e.beamId && frameIds[e.beamId]; });
        if (!feeds) return;
        panels.push({ floorIndex: fi, panel: p });
        slabService += (p.loadService && p.loadService.value) || 0;
      });
    });
    var footing = null, footingBlocked = '';
    // The loads route passes the direct computeDesign result
    // (footings at the top level); other callers pass the wrapped
    // { design } run — read both forms, never invent a footing.
    var footSrc = designRun && (designRun.footings || (designRun.design && designRun.design.footings));
    if (footSrc && !footSrc.blocked) {
      (footSrc.footings || []).forEach(function (f) { if (f.id === sel.id) footing = f; });
    } else if (footSrc && footSrc.blocked) {
      footingBlocked = footSrc.blockedReason || 'footing design is blocked';
    }
    return {
      cols: cols, sel: sel, panels: panels, beams: beams,
      slabArea: Math.round(slabArea * 100) / 100, slabService: Math.round(slabService * 100) / 100,
      beamReaction: Math.round(beamReaction * 100) / 100,
      footing: footing, footingBlocked: footingBlocked
    };
  }
  function wbLoadPathChainHTML(result, designRun, colId, AN) {
    var chain = wbLoadPathChain(result, designRun, colId);
    if (!chain) return '';
    var sel = chain.sel;
    function stepBtn(kind, fi, id, title, lines) {
      return '<button type="button" class="a2s-chain-step" data-chain-step="' + kind + ':' + fi + ':' + esc(id) + '"><strong>' + esc(title) + '</strong>' + lines.map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('<br>') + '<br><span class="a2s-muted">Tap for the member →</span></button>';
    }
    function stepPlain(title, lines) {
      return '<span class="a2s-chain-step" aria-disabled="true"><strong>' + esc(title) + '</strong>' + lines.map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('<br>') + '</span>';
    }
    var h = '<div class="a2s-card" data-load-path><h2 style="margin-top:0">Load path — slab → beam → column → footing</h2>' +
      '<p class="a2s-muted" style="font-size:13px">One column stack, read top to bottom. Pick a ground-floor column — worst service load first — and the chain shows what actually carries its load. Tap any step to open that member.</p>' +
      '<p style="margin:8px 0"><label>Column stack <select class="a2s-trial-select" data-load-path>' +
      chain.cols.map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === sel.id ? ' selected' : '') + '>' + esc(c.id) + ' — service ' + fmtNum((c.serviceLoad && c.serviceLoad.value) || 0, 1) + ' kN</option>';
      }).join('') + '</select></label></p>' +
      '<div class="a2s-chain">';
    // Slab step — the panels feeding this stack's beams.
    if (chain.panels.length) {
      var firstP = chain.panels[0];
      h += stepBtn('panel', firstP.floorIndex, firstP.panel.id, 'Slab — ' + chain.panels.length + ' panel(s)', [fmtNum(chain.slabArea, 2) + ' m² carried', fmtNum(chain.slabService, 1) + ' kN service into the beams']);
    } else {
      h += stepPlain('Slab — no panels', ['No slab panel feeds this column', 'load arrives as wall / self-weight only']);
    }
    h += '<span class="a2s-chain-arrow" aria-hidden="true">→</span>';
    // Beam step — the beams framing into this stack.
    if (chain.beams.length) {
      var firstB = chain.beams[0];
      h += stepBtn('beam', firstB.floorIndex, firstB.beam.id, 'Beam — ' + chain.beams.length + ' beam(s) into the stack', [chain.beams.map(function (b) { return b.beam.id; }).slice(0, 4).join(', ') + (chain.beams.length > 4 ? '…' : ''), fmtNum(chain.beamReaction, 1) + ' kN end reactions (service)']);
    } else {
      h += stepPlain('Beam — none', ['No beam frames into this column']);
    }
    h += '<span class="a2s-chain-arrow" aria-hidden="true">→</span>';
    // Column step — the stack's own accumulated row.
    h += stepBtn('column', 0, sel.id, 'Column ' + sel.id, ['service ' + AN.renderTraced(sel.serviceLoad), 'ultimate (reduced) ' + AN.renderTraced(sel.ultimateLoadReduced)]);
    h += '<span class="a2s-chain-arrow" aria-hidden="true">→</span>';
    // Footing step — the pad designed for this column.
    if (chain.footing) {
      var f = chain.footing;
      h += stepBtn('footing', 0, f.id, 'Footing ' + f.id, [f.L + ' × ' + f.B + ' × ' + f.h + ' mm pad', 'bearing ' + fmtNum(f.bearingMax, 1) + ' / ' + fmtNum(f.bearingAllowable, 1) + ' kN/m²' + (f.pass ? ' · passes' : ' · FAILS')]);
    } else {
      h += stepPlain('Footing — not designed', [chain.footingBlocked ? chain.footingBlocked : 'No footing designed for this column yet']);
    }
    h += '</div>';
    // SLS + ULS build-up beside the chain, from the same row.
    h += '<dl class="a2s-kv">' +
      '<div><dt>SLS — service load</dt><dd>' + esc(AN.renderTraced(sel.serviceLoad)) + '</dd></div>' +
      '<div><dt>ULS — ultimate (reduced)</dt><dd>' + esc(AN.renderTraced(sel.ultimateLoadReduced)) + '</dd></div>' +
      '<div><dt>Build-up</dt><dd>beam reactions ' + esc(AN.renderTraced(sel.beamReactionService)) + ' + wall ' + esc(AN.renderTraced(sel.wallLoad)) + ' + self-weight ' + esc(AN.renderTraced(sel.selfWeight)) + '</dd></div>' +
      '</dl>' +
      '<p class="a2s-formula">' + esc(AN.traceLine(sel.serviceLoad)) + '</p>' +
      '<p class="a2s-formula">' + esc(AN.traceLine(sel.ultimateLoadReduced)) + '</p></div>';
    return h;
  }

  // ---- Stage G — export stamp line ----
  // The provenance every export carries: project · date · code ·
  // engineer. The date is the export date (today), the code is the
  // design code in force, the engineer is the name in Design
  // settings — "not named yet" when it is missing, never invented.
  function wbExportStampLine(project) {
    var prefs = null;
    try { prefs = normPrefs(project.prefs); } catch (e) { prefs = {}; }
    var name = wbEngineerName(project);
    return 'Stamp: ' + project.name + ' · ' + new Date().toISOString().slice(0, 10) + ' · ' + (prefs.code || 'BS 8110') + ' · ' + (name || 'engineer not named yet');
  }

  // ---- Stage G — storey stack dock ----
  // The storey stack: every floor with its resolved height (and
  // where that height came from), inline height editing, and "Add
  // storey above". Editing a height writes the same Loads-page
  // per-floor override (storeyHeightByFloor) and re-runs the model
  // the same way — no silent bypass, no invented geometry. Adding
  // a storey creates an empty floor above at the project's default
  // height; the engineer chooses what to copy (walls + rooms from
  // one floor, or nothing) — members are never copied silently.
  // An imported (Phase G) model cannot gain a storey this way: its
  // layouts are the imported members, so Add is refused plainly.
  function openStoreyStackModal(project, ctx, active) {
    var AN = A2S.analysis;
    var layouts = null;
    try { layouts = computeLayouts(project); } catch (e) { layouts = []; }
    function bodyHTML() {
      var s = loadsSettings(project);
      var imported = !!(project.importedLayouts && project.importedLayouts.length);
      var h = '<p class="a2s-muted" style="font-size:13px">Floors from the ground up. A height is the resolved height — per-floor entry beats the project height, which beats the floor\u2019s own height, with the 3.0 m standard as the fallback. Editing a height re-runs the model exactly like the Loads page.</p>';
      (project.storeys || []).forEach(function (f, i) {
        var info = (AN && AN.storeyHeightInfo) ? AN.storeyHeightInfo(s, f, i) : { height: (typeof f.height === 'number' ? f.height : 3.0), source: 'floor' };
        var lay = (layouts || [])[i] || {};
        var st = lay.stats || { columns: 0, beams: 0 };
        var srcWord = info.source === 'per-floor' ? 'entered for this floor' : info.source === 'project' ? 'project height' : info.source === 'floor' ? 'floor\u2019s own height' : '3.0 m standard';
        h += '<div class="a2s-storey-row" data-storey-row="' + i + '"><span style="flex:1;min-width:140px"><strong>' + esc(f.name || floorName(i)) + '</strong><br><span class="a2s-muted">' + (st.columns || 0) + ' columns · ' + (st.beams || 0) + ' beams · ' + ((f.rooms || []).length) + ' rooms · ' + srcWord + '</span></span>' +
          '<label>Height (m) <input type="number" data-storey-height="' + i + '" value="' + info.height + '" step="0.1" min="0.5" inputmode="decimal" aria-label="Height of ' + esc(f.name || floorName(i)) + ' in metres"></label></div>';
      });
      h += '<p class="a2s-muted" data-storey-status style="font-size:13px"></p>';
      if (imported) {
        h += '<p class="a2s-warn">This project was imported as a model (Phase G) — its layouts are the imported members, so a storey cannot be added here. Import the extra floor instead.</p>';
      } else {
        h += '<div class="a2s-fix-row"><label>Copy from <select class="a2s-trial-select" data-storey-copy style="max-width:220px"><option value="">Empty floor — copy nothing</option>' +
          (project.storeys || []).map(function (f, i) { return '<option value="' + i + '">Walls + rooms from ' + esc(f.name || floorName(i)) + '</option>'; }).join('') + '</select></label>' +
          '<button type="button" class="a2s-btn a2s-btn-primary" data-storey-add>Add storey above</button></div>';
      }
      return h;
    }
    function refreshBehind() {
      var route = wbRouteFor(active);
      go(ctx, '#/app/project/' + project.id + '/' + route);
    }
    openA2sModal({
      title: 'Storey stack — ' + project.name,
      wide: true,
      bodyHTML: '<div data-storey-body>' + bodyHTML() + '</div>',
      actions: [{ label: 'Close', kind: 'primary' }],
      onOpen: function (sheet, close) {
        function paint() {
          var host = sheet.querySelector('[data-storey-body]');
          if (!host) return;
          host.innerHTML = bodyHTML();
          bindBody(host);
        }
        function bindBody(scope) {
          (scope.querySelectorAll ? scope.querySelectorAll('[data-storey-height]') : []).forEach(function (el) {
            el.addEventListener('change', function () {
              if (wbCheckerBlocksEdit(ctx)) { paint(); return; }
              var i = parseInt(el.getAttribute('data-storey-height'), 10);
              var v = parseFloat(el.value);
              if (!isFinite(v) || v <= 0) { toast(ctx, 'Enter a height above 0 m.'); paint(); return; }
              var statusEl = sheet.querySelector('[data-storey-status]');
              if (statusEl) statusEl.textContent = 'Saving the new height and re-running…';
              setTimeout(function () {
                try {
                  project = wbFreshProject(project);
                  var s2 = loadsSettings(project);
                  var arr = (s2.storeyHeightByFloor || []).slice();
                  while (arr.length < project.storeys.length) arr.push(null);
                  arr[i] = v;
                  s2.storeyHeightByFloor = arr;
                  saveLoadsSettings(project, s2);
                  wbRecordAudit(project, 'settings', 'Storey height of ' + (project.storeys[i].name || floorName(i)) + ' set to ' + v + ' m');
                  saveProject(project);
                  toast(ctx, 'Height saved — the model re-ran at ' + v + ' m.');
                  paint();
                  refreshBehind();
                } catch (e) { toast(ctx, 'Could not save the height: ' + e.message); paint(); }
              }, 60);
            });
          });
          var addBtn = scope.querySelector ? scope.querySelector('[data-storey-add]') : null;
          if (addBtn) addBtn.addEventListener('click', function () {
            if (wbCheckerBlocksEdit(ctx)) return;
            var copySel = scope.querySelector('[data-storey-copy]');
            var copyIdx = copySel && copySel.value !== '' ? parseInt(copySel.value, 10) : null;
            setBusy(addBtn, true, 'Adding…');
            setTimeout(function () {
              try {
                project = wbFreshProject(project);
                var s3 = loadsSettings(project);
                var defH = (s3 && s3.storeyHeightM) || 3.0;
                var n = project.storeys.length;
                var nf = { name: floorName(n), level: n, height: defH, walls: [], rooms: [], stairs: [] };
                var note = 'empty';
                if (copyIdx != null && project.storeys[copyIdx]) {
                  var srcF = project.storeys[copyIdx];
                  nf.walls = clone(srcF.walls || []);
                  nf.rooms = clone(srcF.rooms || []);
                  note = 'walls + rooms copied from ' + (srcF.name || floorName(copyIdx));
                }
                project.storeys.push(nf);
                wbRecordAudit(project, 'model', 'Added storey ' + nf.name + ' above (' + note + ') at ' + defH + ' m');
                saveProject(project);
                toast(ctx, 'Storey ' + nf.name + ' added (' + note + ').');
                paint();
                refreshBehind();
              } catch (e) { toast(ctx, 'Could not add the storey: ' + e.message); }
              setBusy(addBtn, false);
            }, 60);
          });
        }
        var host = sheet.querySelector('[data-storey-body]');
        if (host) bindBody(host);
      }
    });
  }

  // ---- Stage D — pre-submission gate ("Issue Report") ----
  // Everything here is read off the live engine run — never
  // hardcoded counts or hardcoded issues. Critical = a real engine
  // failure (a failing member, an undesigned member, a blocked
  // design, an unresolved transfer or stair load). Warnings = real
  // engine warnings (layout warnings, loads-setting deviations,
  // footing overlap, transfer points awaiting decision, unresolved
  // wall/panel loads). Passing = the real per-kind counts from the
  // design summary. Checker = the transfer proposal's own
  // per-point statuses (accepted / awaiting decision / rejected,
  // with the deciding engineer and reason) — the project's real
  // review workflow. A member signed off as accepted counts as
  // passing, exactly as the design summary counts it.
  function wbIssueGate(project, run, layouts) {
    var gate = { critical: [], warnings: [], passing: [], checker: [], ready: false, issued: project.issued || null };
    if (!run || !run.design) return gate;
    var d = run.design, sum = d.summary, AN = A2S.analysis;
    function crit(kind, id, floorIndex, why, ratio, route, memberKey) {
      gate.critical.push({ kind: kind, id: id, floorIndex: floorIndex, why: why, ratio: ratio, route: route, memberKey: memberKey || null });
    }
    function worstFirst(a, b) { return (b.ratio || 0) - (a.ratio || 0); }
    // Failing designed members (worst first). Accepted members are
    // not here: the run already counts them as passing.
    (d.beams || []).forEach(function (m) {
      if (!m.pass && m.design) crit('Beam', m.id, m.floorIndex, (m.design.failReasons || []).join('; ') || 'Fails a design check', m.design.worstRatio, 'beams', 'beam:' + m.floorIndex + ':' + m.id);
    });
    (d.columns || []).forEach(function (m) {
      if (!m.pass && m.design) crit('Column', m.id, m.floorIndex, (m.design.failReasons || []).join('; ') || 'Fails a design check', m.design.worstRatio, 'columns', 'column:' + m.floorIndex + ':' + m.id);
    });
    (d.slabs || []).forEach(function (m) {
      if (m.undesigned) crit('Slab', m.id, m.floorIndex, m.reason || 'Not designed — no imposed load value for the room use', null, 'slabs', 'slab:' + m.floorIndex + ':' + m.id);
      else if (!m.pass && m.design) crit('Slab', m.id, m.floorIndex, (m.design.failReasons || []).join('; ') || 'Fails a design check', m.design.worstRatio, 'slabs', 'slab:' + m.floorIndex + ':' + m.id);
    });
    ((d.footings && d.footings.footings) || []).forEach(function (m) {
      if (!m.pass) crit('Footing', m.id, 0, (m.failReasons || []).join('; ') || 'Fails a design check', m.worstRatio, 'footings', 'footing:0:' + m.id);
    });
    ((d.stairs && d.stairs.stairs) || []).forEach(function (m) {
      if (m.undesigned) crit('Stair', m.id, m.floorIndex, m.reason || 'Not designed', null, 'stairs', 'stair:' + m.floorIndex + ':' + m.id);
      else if (!m.pass && m.design) crit('Stair', m.id, m.floorIndex, (m.design.failReasons || []).join('; ') || 'Fails a design check', m.design.worstRatio, 'stairs', 'stair:' + m.floorIndex + ':' + m.id);
    });
    ((d.roof && d.roof.members) || []).forEach(function (m) {
      if (!m.pass && m.design) crit('Truss member', m.id, m.floorIndex, (m.design.failReasons || []).join('; ') || 'Fails a design check', m.design.worstRatio, 'roof', 'roof-member:' + m.floorIndex + ':' + m.id);
    });
    ((d.roof && d.roof.purlins) || []).forEach(function (m) {
      if (!m.pass) crit('Purlin', m.id, m.floorIndex, m.failReason || 'Fails a design check', m.worstRatio, 'roof', 'roof-purlin:' + m.floorIndex + ':' + m.id);
    });
    ((d.roof && d.roof.slabs) || []).forEach(function (m) {
      if (m.undesigned) crit('Roof slab', m.id, m.floorIndex, m.reason || 'Not designed', null, 'roof', 'roof-slab:' + m.floorIndex + ':' + m.id);
      else if (!m.pass && m.design) crit('Roof slab', m.id, m.floorIndex, (m.design.failReasons || []).join('; ') || 'Fails a design check', m.design.worstRatio, 'roof', 'roof-slab:' + m.floorIndex + ':' + m.id);
    });
    // Transfer beams: a FAIL or a NO GEOMETRY is a critical issue —
    // the load has no beam to carry it.
    (d.transferBeams || []).forEach(function (t) {
      if (t.status === 'fail') crit('Transfer beam', t.id, t.floorIndex, t.reason || 'Transfer beam fails', (t.design && t.design.spans && t.design.spans[0] && t.design.spans[0].worstRatio) || null, 'beams', 'transfer:' + t.floorIndex + ':' + t.id);
      else if (t.status === 'no-geometry') crit('Transfer beam', t.id, t.floorIndex, t.reason || 'No transfer beam can be drawn — a column below is needed', null, 'beams', 'transfer:' + t.floorIndex + ':' + t.id);
    });
    // Accepted transfer points are real members once accepted: the
    // new column and its footing are built, so if either fails the
    // point is a critical issue. A merely proposed point is not —
    // the Reviewer checklist already blocks it until it is accepted.
    ((d.transferProposal && d.transferProposal.points) || []).forEach(function (p) {
      if (p.status === 'accepted' && !p.pass) crit('Transfer column', p.colId, p.floorIndex || 0, (p.failReasons || []).join('; ') || 'Accepted transfer column fails', null, 'footings', 'footing:0:' + p.colId);
    });
    // Blocked designs: nothing was checked, so nothing can be issued.
    if (sum.footingsBlocked) crit('Footings', 'all', 0, 'Footing design is blocked — ' + (d.footings.blockedReason || 'no bearing pressure entered'), null, 'footings', null);
    if (sum.stairsBlocked) crit('Stairs', 'all', 0, 'Stair design is blocked — ' + (d.stairs.blockedReason || 'no storey height'), null, 'stairs', null);
    if (sum.roofBlocked) crit('Roof', 'all', 0, 'Roof design is blocked — ' + (d.roof.blockedReason || 'a required input is missing'), null, 'roof', null);
    if (sum.h3LateralBlocked) crit('Lateral', 'all', 0, 'Lateral design is blocked — ' + ((d.h3 && d.h3.lateral && d.h3.lateral.blockedReason) || 'see the Lateral page'), null, 'lateral', null);
    // Unresolved loads, with the exact figures.
    var unTrans = 0, unStair = 0;
    try { unTrans = run.loads.totals.unresolvedTransfer.value; } catch (e) { unTrans = 0; }
    try { unStair = run.loads.totals.unresolvedStair.value; } catch (e) { unStair = 0; }
    if (unTrans > 0) crit('Transfer load', 'unresolved', 0, fmtNum(unTrans, 1) + ' kN of transfer load has no path to the footings (' + (sum.unresolvedCount || 0) + ' unresolved transfer point' + ((sum.unresolvedCount || 0) === 1 ? '' : 's') + ')', null, 'loads', null);
    if (unStair > 0) crit('Stair load', 'unresolved', 0, fmtNum(unStair, 1) + ' kN of stair load has no beam within 0.6 m of the stair end', null, 'loads', null);
    gate.critical.sort(worstFirst);
    // Warnings — real engine warnings only.
    (layouts || []).forEach(function (lay, fi) {
      (lay.warnings || []).forEach(function (w) {
        gate.warnings.push({ text: (project.storeys[fi] ? (project.storeys[fi].name || floorName(fi)) : floorName(fi)) + ': ' + w.message, level: w.level === 'warn' ? 'fail' : 'warn' });
      });
    });
    try {
      var ls = loadsSettings(project);
      if (ls && AN && AN.validateSettings) AN.validateSettings(ls).forEach(function (w) { gate.warnings.push({ text: w, level: 'warn' }); });
    } catch (e) { /* loads warnings are best-effort */ }
    var un = run.loads.unresolved || {};
    if ((un.walls || []).length) gate.warnings.push({ text: (un.walls || []).length + ' wall load(s) with no beam below — excluded from the column totals (see the Loads page)', level: 'warn' });
    if ((un.panels || []).length) gate.warnings.push({ text: (un.panels || []).length + ' panel(s) with no load path — see the Loads page', level: 'warn' });
    var footingById = {};
    ((d.footings && d.footings.footings) || []).forEach(function (f) { footingById[f.id] = f; });
    ((d.footings && d.footings.overlapPairs) || []).forEach(function (pr) {
      // The engine writes the full sentence on each footing's own
      // overlap record — use it verbatim, never recompose the figure.
      var note = null;
      var fa = footingById[pr.a];
      if (fa && fa.overlap) fa.overlap.forEach(function (o) { if (o.with === pr.b && o.note) note = o.note; });
      gate.warnings.push({ text: 'Footings ' + pr.a + ' and ' + pr.b + ' — ' + (note || (pr.overlap ? 'the pads overlap' : 'the pads come within 100 mm')), level: 'warn' });
    });
    var tp = d.transferProposal;
    if (tp && tp.proposedCount) gate.warnings.push({ text: tp.proposedCount + ' transfer point(s) awaiting a decision — ' + fmtNum(tp.remainingService, 1) + ' kN service still unresolved', level: 'warn' });
    // Loads confirmation is a warning, not a blocker: the design
    // itself is checked either way, but an unconfirmed takedown
    // should not be issued without the engineer knowing.
    try {
      var conf = (project.analysis && project.analysis.confirmation) || null;
      var cs = conf ? AN.isConfirmationStale(run.loads, conf) : { confirmed: false, stale: false };
      if (!cs.confirmed) gate.warnings.push({ text: 'Loads not confirmed yet — confirm the takedown on the Loads page before issuing', level: 'warn' });
      else if (cs.stale) gate.warnings.push({ text: 'Loads confirmation is stale — a load changed since confirmation; confirm again on the Loads page', level: 'warn' });
    } catch (e) { /* confirmation state is best-effort */ }
    // Passing checks — the real counts from the design summary.
    function passRow(label, pass, total) {
      if (total == null || total <= 0) return;
      gate.passing.push({ label: label, pass: pass, total: total, text: label + ' ' + pass + ' of ' + total + ' pass' });
    }
    passRow('Beams', sum.beamsPass, sum.beams);
    passRow('Columns', sum.columnsPass, sum.columns);
    passRow('Slabs', sum.slabsPass, sum.slabs);
    if (!sum.footingsBlocked) passRow('Footings', sum.footingsPass, sum.footings);
    if (!sum.stairsBlocked) passRow('Stairs', sum.stairsPass, sum.stairs);
    if (d.roof && d.roof.type === 'timber' && !sum.roofBlocked) {
      passRow('Truss members', sum.roofPass, sum.roofMembers);
      passRow('Purlins', sum.roofPurlinPass, sum.roofPurlins);
    } else if (d.roof && d.roof.type === 'slab' && !sum.roofBlocked) {
      passRow('Roof slabs', sum.roofSlabsPass, sum.roofSlabs);
    }
    if (sum.transferBeams) passRow('Transfer beams', sum.transferPass, sum.transferBeams);
    // Reviewer checklist — the transfer proposal's own per-point
    // statuses. A point is a blocker until it is accepted: awaiting
    // a decision, or rejected (the load stays unresolved).
    if (tp && tp.points) {
      tp.points.forEach(function (p) {
        // Stage G — the checker's working status (under review /
        // waitlisted) and comment live on the stored decision; the
        // gate reads them back so the point still blocks exactly
        // like any other unaccepted item.
        var dispStatus = wbTransferDisplayStatus(project, p);
        var dispReason = wbTransferDisplayComment(project, p);
        gate.checker.push({
          id: p.id, kind: 'transfer', label: 'Transfer point ' + p.id + ' — new column ' + p.colId + ' under ' + (p.sourceColId || p.source || '') + ' · service ' + fmtNum(p.serviceN, 1) + ' kN',
          status: dispStatus, by: p.decidedBy || '', reason: dispReason
        });
      });
    }
    // Stage E — per-member checker reviews use the SAME gate, not
    // a parallel one: a rejected member blocks the stamp exactly
    // like a rejected transfer point, and an accepted member is
    // listed as accepted. Only members the checker has actually
    // reviewed appear — there is no "awaiting" list for members,
    // so an unreviewed member never blocks.
    var cr = (project.analysis && project.analysis.checkerReviews) || {};
    Object.keys(cr).forEach(function (k) {
      var r = cr[k];
      gate.checker.push({
        id: k, kind: 'member', memberKey: k, route: WB_MEMBER_ROUTE[(String(k).split(':')[0])] || 'beams',
        label: 'Member review — ' + wbMemberLabel(k),
        status: r.status, by: r.by || '', reason: r.comment || ''
      });
    });
    var checkerOpen = gate.checker.filter(function (c) { return c.status !== 'accepted'; }).length;
    gate.checkerOpen = checkerOpen;
    gate.ready = gate.critical.length === 0 && checkerOpen === 0;
    return gate;
  }
  // The issue stamp: recorded on the project (engineer + date), and
  // shown on the Export page and the Issue Report page. A stamp is
  // only a stamp while the gate still passes — if a later change
  // re-opens a critical issue, the stamp line says plainly that it
  // no longer holds. Nothing is ever stamped while blocked.
  function wbIssueSignoffHTML(project, gate) {
    var name = wbEngineerName(project);
    var h = '';
    if (gate.issued && gate.ready) {
      h += '<div class="a2s-info"><strong>✓ ISSUED — ' + esc(gate.issued.by || 'engineer') + ' · ' + esc(String(gate.issued.at || '').slice(0, 10)) + '.</strong> The gate passed when this was stamped. Re-check the gate after any design change — a new failure withdraws the stamp.</div>';
    } else if (gate.issued && !gate.ready) {
      h += '<div class="a2s-warn"><strong>Issue stamp no longer holds.</strong> Issued by ' + esc(gate.issued.by || 'engineer') + ' on ' + esc(String(gate.issued.at || '').slice(0, 10)) + ', but ' + gate.critical.length + ' critical issue(s) and ' + gate.checkerOpen + ' open checker item(s) have appeared since. Fix them and stamp again.</div>';
    }
    if (gate.ready) {
      h += '<p style="margin:8px 0 0"><strong>Ready to submit.</strong> No critical issues and every checker item is accepted.</p>';
    } else {
      h += '<p style="margin:8px 0 0"><strong>Not ready to submit.</strong> ' + gate.critical.length + ' critical issue(s) · ' + gate.checkerOpen + ' checker item(s) still open.</p>';
      if (gate.critical.length) h += '<ul style="margin:8px 0">' + gate.critical.slice(0, 5).map(function (c) { return '<li><strong>' + esc(c.kind) + ' ' + esc(c.id) + '</strong> — ' + esc(c.why) + '</li>'; }).join('') + (gate.critical.length > 5 ? '<li>…and ' + (gate.critical.length - 5) + ' more — see the Critical issues above.</li>' : '') + '</ul>';
      if (gate.checkerOpen) h += '<p class="a2s-muted" style="font-size:13px;margin:4px 0 0">' + gate.checkerOpen + ' checker item(s) still awaiting a decision or rejected — see the Reviewer checklist.</p>';
    }
    if (!name) h += '<p class="a2s-warn" style="margin:8px 0 0">Enter your name in Design settings first — every issue stamp is recorded with the engineer\u2019s name.</p>';
    h += '<p style="margin:12px 0 0"><button type="button" class="a2s-btn a2s-btn-primary" data-wb-issue-stamp' + (gate.ready && name ? '' : ' disabled') + '>' + (gate.issued && gate.ready ? 'Re-stamp as issued' : 'Mark as issued') + '</button> ' +
      '<a class="a2s-btn" href="#/app/project/' + project.id + '/issue">Open the Issue report →</a></p>' +
      '<p class="a2s-muted" data-wb-issue-stamp-status style="font-size:13px">' + (gate.ready && name ? 'The gate is clear — stamping records your name and today\u2019s date on the project.' : 'The stamp stays refused until every critical issue is fixed and every checker item is accepted.') + '</p>';
    return h;
  }
  // One shared stamp action for the Export page and the Issue
  // Report page: re-check the gate live (never trust the rendered
  // copy), enforce the engineer-name gate, stamp, save, re-render.
  function wbApplyIssueStamp(rootEl, project, active, ctx, btn) {
    var name = wbEngineerName(project);
    if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
    var statusEl = rootEl ? rootEl.querySelector('[data-wb-issue-stamp-status]') : null;
    if (statusEl) statusEl.textContent = 'Checking the gate…';
    if (btn) setBusy(btn, true, 'Checking…');
    setTimeout(function () {
      try {
        project = wbFreshProject(project);
        var run = null;
        try { run = computeDesignFor(project); } catch (e) { run = null; }
        var layouts = null;
        try { layouts = computeLayouts(project); } catch (e) { layouts = []; }
        var gate = wbIssueGate(project, run, layouts);
        if (!gate.ready) {
          toast(ctx, 'The issue stamp is refused — ' + gate.critical.length + ' critical issue(s) and ' + gate.checkerOpen + ' open checker item(s) remain. See the Issue report.');
          if (statusEl) statusEl.textContent = 'Stamp refused — ' + gate.critical.length + ' critical issue(s) · ' + gate.checkerOpen + ' checker item(s) open.';
          if (btn) setBusy(btn, false);
          return;
        }
        project.issued = { by: name, at: nowISO() };
        // Stage E — a real event: the stamp itself.
        wbRecordAudit(project, 'issue', 'Marked as issued by ' + name);
        saveProject(project);
        toast(ctx, 'Marked as issued by ' + name + ' — ' + String(project.issued.at).slice(0, 10) + '.');
        var route = 'editor';
        WB_FLOW.forEach(function (f) { if (f.key === active) route = f.route; });
        if (active === 'issue') route = 'issue';
        go(ctx, '#/app/project/' + project.id + '/' + route);
      } finally {
        if (btn) setBusy(btn, false);
      }
    }, 60);
  }
  function wbBindIssueStamp(rootEl, project, active, ctx) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    rootEl.querySelectorAll('[data-wb-issue-stamp]').forEach(function (b) {
      b.addEventListener('click', function () { wbApplyIssueStamp(rootEl, project, active, ctx, b); });
    });
  }

  function openConditionsModal(project, ctx, active) {
    var AN = A2S.analysis;
    if (!AN) { toast(ctx, 'Loads analysis is unavailable — js/analysis.js did not load.'); return; }
    var id = project.id;
    var route = '#/app/project/' + id + '/' + (active || 'editor');
    // Re-render the page behind the modal (same-hash navigate
    // re-renders in the browser; the modal lives in #modal-root,
    // so it stays open over the fresh page).
    function rerenderBehind() { go(ctx, route); }

    function condBodyHTML() {
      var st = wbConditionsState(project);
      var tp = st.tp;
      var a = st.approach;
      var s = loadsSettings(project) || AN.normalizeSettings(null, project.storeys.length);
      var ds = designSettingsFor(project) || {};
      // Removal Worker A (1 Jan 2027, §3.13/§3.24 MERGE) — the
      // Layout settings modal is gone; its fields live here, in
      // the one settings surface. No design-code select: the
      // engine is BS 8110-only (H4 verified), so the fake
      // Eurocode 2 / ACI 318 choice is not merged.
      var lp = normPrefs(project.prefs);
      function coverLine(fcu, exposure) {
        var c = AN.coverFor(exposure, fcu);
        if (c.permitted) return 'Nominal cover: <strong>' + c.coverMm + ' mm</strong> for C' + fcu + ' / ' + esc(exposure) + ' exposure (BS 8110 Table 3.3).';
        return '<strong>' + esc(c.message || 'That grade is not permitted for this exposure.') + '</strong>';
      }
      function floorUseOptions(sel) {
        return AN.FLOOR_USES.map(function (u) {
          var d = AN.IMPOSED[u];
          return '<option value="' + esc(u) + '"' + (u === sel ? ' selected' : '') + '>' + esc(d.label) + ' — ' + (d.qk == null ? 'to be determined' : d.qk + ' kN/m²') + '</option>';
        }).join('');
      }
      var noRun = !st.run;
      var html = '<p style="margin-top:0"><strong>Approach: ' + esc(wbApproachText(tp)) + '</strong>' +
        (a.key === 'none' ? '' : ' · ' + a.rejected + ' rejected · ' + a.proposed + ' awaiting decision') + '</p>';
      if (noRun) {
        html += '<div class="a2s-error">The design has not run yet, so the current effect cannot be shown — open the Loads page to run it.</div>';
      } else {
        html += '<div class="a2s-cond-grid">' +
          '<div class="a2s-cond-card' + (a.key === 'main' ? ' a2s-cond-card-inforce' : '') + '">' +
          '<h3>Main frame only' + (a.key === 'main' ? '<span class="a2s-cond-badge">In force</span>' : '') + '</h3>' +
          '<p>The 19 transfer columns are <strong>not</strong> built. Their loads stay unresolved and excluded from the footing totals.</p>' +
          '<p><strong>Trade-off:</strong> no new columns in the parking floor — but ' + fmtNum(st.remaining, 1) + ' kN has no path to the footings and the affected first-floor columns stay discontinuous.</p>' +
          '<p>Footing service total now: <strong>' + fmtNum(st.serviceNow, 1) + ' kN</strong> · transfer service still unresolved: <strong>' + fmtNum(st.remaining, 1) + ' kN</strong></p>' +
          '<div class="a2s-field"><label for="a2s-cond-reason">Reason for rejecting (recorded on every point)</label>' +
          '<input id="a2s-cond-reason" type="text" data-cond-reason value="" placeholder="e.g. Keep the parking floor clear — revisit after the grid is re-spaced">' +
          '<div class="a2s-std">Required — a rejection without a reason is not recorded. Accepted points return to unresolved with this reason.</div></div>' +
          '<p><button type="button" class="a2s-btn" data-cond-reject-all>Reject all ' + (tp ? tp.totalCount : 19) + '</button></p>' +
          '</div>' +
          '<div class="a2s-cond-card' + (a.key === 'transfer' ? ' a2s-cond-card-inforce' : '') + '">' +
          '<h3>Transfer-beam approach — the tutor\u2019s approach' + (a.key === 'transfer' ? '<span class="a2s-cond-badge">In force</span>' : '') + '</h3>' +
          '<p>Accept the transfer proposal — new 225 × 225 ground columns under the transfer points, on their own pad footings, so the transfer loads flow to the footings.</p>' +
          '<p><strong>Trade-off:</strong> 19 new columns in the parking floor — but every transfer load reaches a footing.</p>' +
          '<p>Footing service total with the points accepted so far: <strong>' + fmtNum(st.serviceWith, 1) + ' kN</strong> · with all ' + tp.totalCount + ' accepted: <strong>' + fmtNum(st.serviceNow + st.remaining, 1) + ' kN</strong> · transfer service still unresolved then: <strong>0 kN</strong></p>' +
          '<p><button type="button" class="a2s-btn a2s-btn-primary" data-cond-accept-all>Accept all ' + (tp ? tp.totalCount : 19) + '</button></p>' +
          '</div></div>' +
          '<p><button type="button" class="a2s-btn" data-cond-per-point>Choose per point…</button> <span class="a2s-muted" style="font-size:13px">Opens the transfer proposal on the Footings page — accept or reject each of the 19 points with its own reason.</span></p>';
      }
      html += '<h3>Design settings</h3>' +
        '<p class="a2s-muted" style="font-size:13px">The same settings as the Loads page, with the same standards beside them. A deviation is flagged by name and always allowed. Nothing re-runs until you tap Apply settings.</p>' +
        '<div class="a2s-field"><label for="a2s-cond-name">Engineer name (recorded on every change)</label>' +
        '<input id="a2s-cond-name" type="text" data-cond-name value="' + esc(ds.engineerName || '') + '" placeholder="e.g. B. K. Ayomide">' +
        '<div class="a2s-std">Required before any accept, reject or settings change</div></div>' +
        '<div class="a2s-edit-grid">' +
        '<div class="a2s-field"><label for="a2s-cond-fcu">Concrete grade fcu (N/mm²)</label>' +
        '<input id="a2s-cond-fcu" type="number" step="any" data-cond-set="fcu" value="' + s.fcu + '" inputmode="decimal">' +
        '<div class="a2s-std">Standard: C30 (BS 8110-1:1997)</div></div>' +
        '<div class="a2s-field"><label for="a2s-cond-fy">Steel fy (N/mm²)</label>' +
        '<input id="a2s-cond-fy" type="number" step="any" data-cond-set="fy" value="' + s.fy + '" inputmode="decimal">' +
        '<div class="a2s-std">Standard: 460 N/mm² (BS 8110-1:1997)</div></div>' +
        '<div class="a2s-field"><label for="a2s-cond-exposure">Exposure</label>' +
        '<select id="a2s-cond-exposure" data-cond-set="exposure">' +
        AN.EXPOSURES.map(function (e) { return '<option value="' + esc(e) + '"' + (e === s.exposure ? ' selected' : '') + '>' + esc(e) + '</option>'; }).join('') +
        '</select><div class="a2s-std">Standard: Mild (BS 8110 Table 3.3)</div></div>' +
        '<div class="a2s-field"><label>Nominal cover (from grade + exposure)</label>' +
        '<div data-cond-cover style="min-height:44px;padding:8px 0">' + coverLine(s.fcu, s.exposure) + '</div>' +
        '<div class="a2s-std">Standard: BS 8110 Table 3.3 — cover is set by the exposure and grade, not typed directly</div></div>' +
        '<div class="a2s-field"><label for="a2s-cond-finishes">Finishes + partitions (kN/m²)</label>' +
        '<input id="a2s-cond-finishes" type="number" step="any" data-cond-set="finishes" value="' + s.finishes + '" inputmode="decimal">' +
        '<div class="a2s-std">Standard: 1.0 kN/m²</div></div>' +
        '<div class="a2s-field"><label for="a2s-cond-slab">Slab thickness (mm)</label>' +
        '<input id="a2s-cond-slab" type="number" step="any" data-cond-set="slabThicknessMm" value="' + s.slabThicknessMm + '" inputmode="decimal">' +
        '<div class="a2s-std">Standard: 150 mm (starting default)</div></div>' +
        // Stage 2 — the soil bearing pressure lives in the design
        // settings (footings are blocked without it); the modal is
        // the Settings sheet now, so it is entered here, not only
        // on the Footings page. Empty = not entered yet.
        '<div class="a2s-field"><label for="a2s-cond-bearing">Allowable bearing pressure (kN/m²)</label>' +
        '<input id="a2s-cond-bearing" type="number" step="any" data-cond-bearing value="' + ((ds && ds.bearingPressure != null) ? ds.bearingPressure : '') + '" inputmode="decimal" placeholder="e.g. 150">' +
        '<div class="a2s-std">Standard: from the soil report — no default is assumed. Footings stay blocked until this is entered.</div></div>' +
        '<div class="a2s-field"><label for="a2s-cond-maxspan">Max span (m)</label>' +
        '<input id="a2s-cond-maxspan" type="number" step="0.1" min="0" data-cond-layout="maxSpan" value="' + fmtNum(lp.maxSpan, 1) + '" inputmode="decimal">' +
        '<div class="a2s-std">Standard: 6.0 m (BS 8110).</div></div>' +
        '<div class="a2s-field"><label for="a2s-cond-minspan">Min span (m)</label>' +
        '<input id="a2s-cond-minspan" type="number" step="0.1" min="0" data-cond-layout="minSpan" value="' + fmtNum(lp.minSpan, 1) + '" inputmode="decimal">' +
        '<div class="a2s-std">Standard: 2.5 m.</div></div>' +
        '<div class="a2s-field"><label>Column size (mm)</label><div class="a2s-size-row">' +
        '<input type="number" min="0" data-cond-layout="colSize0" value="' + (lp.colSize ? lp.colSize[0] : 225) + '" aria-label="Column width in millimetres"> × ' +
        '<input type="number" min="0" data-cond-layout="colSize1" value="' + (lp.colSize ? lp.colSize[1] : 225) + '" aria-label="Column depth in millimetres"></div>' +
        '<div class="a2s-std">Standard: 225×225 mm.</div></div>' +
        '<div class="a2s-field"><label>Beam size (mm)</label><div class="a2s-size-row">' +
        '<input type="number" min="0" data-cond-layout="beamSize0" value="' + (lp.beamSize ? lp.beamSize[0] : 225) + '" aria-label="Beam width in millimetres"> × ' +
        '<input type="number" min="0" data-cond-layout="beamSize1" value="' + (lp.beamSize ? lp.beamSize[1] : 450) + '" aria-label="Beam depth in millimetres"></div>' +
        '<div class="a2s-std">Standard: 225×450 mm.</div></div>' +
        '</div>' +
        '<h3 style="margin-top:12px">Imposed load by floor — BS 6399-1 Table 1</h3>' +
        (project.storeys || []).map(function (f, i) {
          var u = (s.floorUses || [])[i] || 'dwelling';
          return '<div class="a2s-field"><label for="a2s-cond-use-' + i + '">' + esc(f.name || floorName(i)) + ' use</label>' +
            '<select id="a2s-cond-use-' + i + '" data-cond-set="floorUses:' + i + '">' + floorUseOptions(u) + '</select>' +
            '<div class="a2s-std">Standard: BS 6399-1 Table 1 — the use sets the imposed load for the whole floor</div></div>';
        }).join('') +
        // Stage 2 — room-importance weights, the same High 3 /
        // Medium 2 / Low 1 weights as Settings, scoped to this
        // project (project.prefs — the engine reads them from
        // there). Staged until Apply settings, like the rest.
        '<h3 style="margin-top:12px">Room-importance weights</h3>' +
        '<p class="a2s-muted" style="font-size:13px">How much each room type matters when the framing is proposed.</p>' +
        Object.keys(STANDARDS.roomWeights || {}).map(function (rt) {
          var cur = ((project.prefs && project.prefs.roomWeights && project.prefs.roomWeights[rt] != null) ? project.prefs.roomWeights[rt] : STANDARDS.roomWeights[rt]);
          return '<div class="a2s-field"><label for="a2s-cond-rw-' + esc(rt) + '">' + esc(rt) + '</label>' +
            '<select id="a2s-cond-rw-' + esc(rt) + '" data-cond-room-weight="' + esc(rt) + '">' +
            [3, 2, 1].map(function (v) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + (v === 3 ? 'High (3)' : v === 2 ? 'Medium (2)' : 'Low (1)') + '</option>'; }).join('') +
            '</select></div>';
        }).join('') +
        '<div data-cond-warnings></div>' +
        '<p><button type="button" class="a2s-btn a2s-btn-primary" data-cond-apply-settings' + ((wbState.role || 'engineer') === 'checker' ? ' disabled' : '') + '>Apply settings</button> ' +
        '<button type="button" class="a2s-btn" data-cond-reset>Reset Defaults</button> <span class="a2s-muted" style="font-size:13px">' + ((wbState.role || 'engineer') === 'checker' ? 'Checker is review-only — switch back to Engineer to change settings.' : 'Saves once and re-runs the design once. Reset restores the standard grades, cover, loads, bearing pressure, room weights and layout (spans, sizes).') + '</span></p>';
      return html;
    }

    function readName(sheet) {
      var el = sheet.querySelector('[data-cond-name]');
      return el ? (el.value || '').trim() : '';
    }
    // The engineer-name gate, enforced on every apply — the same
    // message as the design settings and proposal modals. A name
    // typed here is saved into the design settings first, so it is
    // recorded on the change and survives the re-render.
    function ensureName(sheet) {
      var name = readName(sheet);
      if (!name) {
        toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.');
        var el = sheet.querySelector('[data-cond-name]');
        if (el && el.focus) el.focus();
        return null;
      }
      var s = designSettingsFor(project) || {};
      if ((s.engineerName || '') !== name) {
        var next = clone(s);
        next.engineerName = name;
        saveDesignSettings(project, next);
      }
      return name;
    }
    function readStaged(sheet) {
      var s = clone(loadsSettings(project) || AN.normalizeSettings(null, project.storeys.length));
      function numVal(key) {
        var el = sheet.querySelector('[data-cond-set="' + key + '"]');
        if (!el || el.value === '') return undefined;
        var v = parseFloat(el.value);
        return isNaN(v) ? undefined : v;
      }
      function strVal(key) {
        var el = sheet.querySelector('[data-cond-set="' + key + '"]');
        return el ? el.value : undefined;
      }
      var fcu = numVal('fcu'); if (fcu !== undefined) s.fcu = fcu;
      var fy = numVal('fy'); if (fy !== undefined) s.fy = fy;
      var ex = strVal('exposure'); if (ex) s.exposure = ex;
      var fin = numVal('finishes'); if (fin !== undefined) s.finishes = fin;
      var th = numVal('slabThicknessMm'); if (th !== undefined) s.slabThicknessMm = th;
      (project.storeys || []).forEach(function (f, i) {
        var u = strVal('floorUses:' + i);
        if (u && AN.IMPOSED[u]) { s.floorUses = s.floorUses || []; s.floorUses[i] = u; }
      });
      return s;
    }
    function refreshWarnings(sheet) {
      var box = sheet.querySelector('[data-cond-warnings]');
      if (!box) return;
      var s = readStaged(sheet);
      var warns = [];
      try { warns = AN.validateSettings(s) || []; } catch (e) { warns = []; }
      // Layout deviations (merged from the removed Layout settings
      // modal): same wording as the old modal, flagged by name.
      function layNum(key) {
        var el = sheet.querySelector('[data-cond-layout="' + key + '"]');
        if (!el || el.value === '') return undefined;
        var v = parseFloat(el.value);
        return isNaN(v) ? undefined : v;
      }
      var lmax = layNum('maxSpan');
      if (lmax !== undefined && lmax > STANDARDS.maxSpan) warns.push('Max span ' + fmtNum(lmax) + ' m is beyond the BS 8110 standard of 6.0 m.');
      var lmin = layNum('minSpan');
      if (lmin !== undefined && lmin < STANDARDS.minSpan) warns.push('Min span ' + fmtNum(lmin) + ' m is below the standard of 2.5 m.');
      var lc0 = layNum('colSize0'), lc1 = layNum('colSize1');
      if ((lc0 !== undefined && lc0 < 225) || (lc1 !== undefined && lc1 < 225)) warns.push('Column size is smaller than the standard 225×225 mm.');
      var lb0 = layNum('beamSize0'), lb1 = layNum('beamSize1');
      if ((lb0 !== undefined && lb0 < 225) || (lb1 !== undefined && lb1 < 450)) warns.push('Beam size is smaller than the standard 225×450 mm.');
      var coverEl = sheet.querySelector('[data-cond-cover]');
      if (coverEl) {
        var c = AN.coverFor(s.exposure, s.fcu);
        coverEl.innerHTML = c.permitted
          ? 'Nominal cover: <strong>' + c.coverMm + ' mm</strong> for C' + s.fcu + ' / ' + esc(s.exposure) + ' exposure (BS 8110 Table 3.3).'
          : '<strong>' + esc(c.message || 'That grade is not permitted for this exposure.') + '</strong>';
      }
      box.innerHTML = warns.length
        ? warns.map(function (w) { return '<div class="a2s-mustverify"><strong>Deviation — still allowed:</strong> ' + esc(w) + '</div>'; }).join('')
        : '';
    }

    openA2sModal({
      title: 'Design conditions',
      wide: true,
      bodyHTML: '<div data-cond-body></div>',
      actions: [{ label: 'Close' }],
      onOpen: function (sheet, close) {
        var body = sheet.querySelector('[data-cond-body]');
        function paint() {
          if (!body) return;
          body.innerHTML = condBodyHTML();
          bindBody();
        }
        function bindBody() {
          if (!body) return;
          body.querySelectorAll('[data-cond-set]').forEach(function (el) {
            el.addEventListener('change', function () { refreshWarnings(sheet); });
            el.addEventListener('input', function () { refreshWarnings(sheet); });
          });
          // Layout fields (merged in) refresh the same warnings.
          body.querySelectorAll('[data-cond-layout]').forEach(function (el) {
            el.addEventListener('change', function () { refreshWarnings(sheet); });
            el.addEventListener('input', function () { refreshWarnings(sheet); });
          });
          refreshWarnings(sheet);
          var acceptBtn = body.querySelector('[data-cond-accept-all]');
          if (acceptBtn) acceptBtn.addEventListener('click', function () {
            if (acceptBtn._a2sBusy) return;
            var name = ensureName(sheet);
            if (!name) return;
            var st = wbConditionsState(project);
            if (!st.tp || !st.tp.totalCount) { toast(ctx, 'There is no transfer proposal on this project.'); return; }
            var tp = wbGetTransferProposal(project);
            tp.decisions = tp.decisions || {};
            var n = 0;
            st.tp.points.forEach(function (p) {
              if (!tp.decisions[p.id] || tp.decisions[p.id].status !== 'accepted') {
                tp.decisions[p.id] = { status: 'accepted', by: name, reason: '' };
                n++;
              }
            });
            if (!n) { toast(ctx, 'All ' + st.tp.totalCount + ' transfer points are already accepted.'); return; }
            setBusy(acceptBtn, true, 'Applying…');
            // Stage E — the decision is a real event: record it
            // before the save, so the audit trail carries it.
            try {
              wbRecordAudit(project, 'transfer', 'Accepted ' + n + ' transfer point' + (n > 1 ? 's' : '') + ' — new 225 × 225 ground columns with pad footings');
              wbSaveTransferProposal(project, tp);
            } finally { setBusy(acceptBtn, false); }
            toast(ctx, n + ' transfer column' + (n > 1 ? 's' : '') + ' accepted by ' + name + ' — footing totals updated.');
            paint();
            rerenderBehind();
          });
          var rejectBtn = body.querySelector('[data-cond-reject-all]');
          if (rejectBtn) rejectBtn.addEventListener('click', function () {
            if (rejectBtn._a2sBusy) return;
            var name = ensureName(sheet);
            if (!name) return;
            var reasonEl = body.querySelector('[data-cond-reason]');
            var reason = reasonEl ? (reasonEl.value || '').trim() : '';
            if (!reason) {
              toast(ctx, 'Give a reason for rejecting the transfer points — the loads stay unresolved with that reason.');
              if (reasonEl && reasonEl.focus) reasonEl.focus();
              return;
            }
            var st = wbConditionsState(project);
            if (!st.tp || !st.tp.totalCount) { toast(ctx, 'There is no transfer proposal on this project.'); return; }
            var tp = wbGetTransferProposal(project);
            tp.decisions = tp.decisions || {};
            var n = 0;
            st.tp.points.forEach(function (p) {
              if (!tp.decisions[p.id] || tp.decisions[p.id].status !== 'rejected') {
                tp.decisions[p.id] = { status: 'rejected', by: name, reason: reason };
                n++;
              }
            });
            if (!n) { toast(ctx, 'All ' + st.tp.totalCount + ' transfer points are already rejected.'); return; }
            setBusy(rejectBtn, true, 'Applying…');
            try {
              wbRecordAudit(project, 'transfer', 'Rejected ' + n + ' transfer point' + (n > 1 ? 's' : '') + ' — ' + reason);
              wbSaveTransferProposal(project, tp);
            } finally { setBusy(rejectBtn, false); }
            toast(ctx, n + ' transfer point' + (n > 1 ? 's' : '') + ' rejected by ' + name + ' — the loads stay unresolved.');
            paint();
            rerenderBehind();
          });
          var perPointBtn = body.querySelector('[data-cond-per-point]');
          if (perPointBtn) perPointBtn.addEventListener('click', function () {
            wbState.pendingProposalModal = true;
            close();
            go(ctx, '#/app/project/' + id + '/footings');
          });
          var applyBtn = body.querySelector('[data-cond-apply-settings]');
          if (applyBtn) applyBtn.addEventListener('click', function () {
            if (applyBtn._a2sBusy) return;
            // Stage E — Checker is review-only: settings are a
            // design edit (the button is also disabled in the
            // markup; this is the defence in depth).
            if (wbCheckerBlocksEdit(ctx)) return;
            var name = ensureName(sheet);
            if (!name) return;
            var next = readStaged(sheet);
            setBusy(applyBtn, true, 'Applying…');
            try {
              // Layout fields (merged in from the removed Layout
              // settings modal): staged here with the room
              // weights, in the same prefs write. An empty field
              // keeps the stored value — nothing is clobbered.
              var prefs2 = normPrefs(project.prefs);
              var prefsChanged = false;
              function readLay(key) {
                var el = sheet.querySelector('[data-cond-layout="' + key + '"]');
                if (!el || el.value === '') return undefined;
                var v = parseFloat(el.value);
                return isNaN(v) ? undefined : v;
              }
              var lmax = readLay('maxSpan');
              if (lmax !== undefined && lmax !== prefs2.maxSpan) { prefs2.maxSpan = lmax; prefsChanged = true; }
              var lmin = readLay('minSpan');
              if (lmin !== undefined && lmin !== prefs2.minSpan) { prefs2.minSpan = lmin; prefsChanged = true; }
              var lc0 = readLay('colSize0'), lc1 = readLay('colSize1');
              if ((lc0 !== undefined && lc0 !== prefs2.colSize[0]) || (lc1 !== undefined && lc1 !== prefs2.colSize[1])) {
                prefs2.colSize = [lc0 !== undefined ? lc0 : prefs2.colSize[0], lc1 !== undefined ? lc1 : prefs2.colSize[1]];
                prefsChanged = true;
              }
              var lb0 = readLay('beamSize0'), lb1 = readLay('beamSize1');
              if ((lb0 !== undefined && lb0 !== prefs2.beamSize[0]) || (lb1 !== undefined && lb1 !== prefs2.beamSize[1])) {
                prefs2.beamSize = [lb0 !== undefined ? lb0 : prefs2.beamSize[0], lb1 !== undefined ? lb1 : prefs2.beamSize[1]];
                prefsChanged = true;
              }
              wbRecordAudit(project, 'setting', 'Design settings applied — C' + next.fcu + ', fy ' + next.fy + ' N/mm², ' + next.exposure + ' exposure, slab ' + next.slabThicknessMm + ' mm' + (prefsChanged ? ', layout max ' + fmtNum(prefs2.maxSpan, 1) + ' m / min ' + fmtNum(prefs2.minSpan, 1) + ' m, columns ' + prefs2.colSize[0] + '×' + prefs2.colSize[1] + ', beams ' + prefs2.beamSize[0] + '×' + prefs2.beamSize[1] : ''));
              // Stage 2 — the bearing pressure (design settings)
              // and the room weights (project prefs) are staged in
              // this modal too, and saved with the same Apply.
              var bearingEl = sheet.querySelector('[data-cond-bearing]');
              if (bearingEl) {
                var bp = parseFloat(bearingEl.value);
                var ds2 = clone(designSettingsFor(project) || {});
                ds2.bearingPressure = (!isNaN(bp) && bp > 0) ? bp : null;
                saveDesignSettings(project, ds2);
              }
              var rwChanged = false;
              sheet.querySelectorAll('[data-cond-room-weight]').forEach(function (sel) {
                var rt = sel.getAttribute('data-cond-room-weight');
                var v = parseInt(sel.value, 10);
                if (rt && (v === 1 || v === 2 || v === 3)) {
                  prefs2.roomWeights = prefs2.roomWeights || {};
                  if (prefs2.roomWeights[rt] !== v) { prefs2.roomWeights[rt] = v; rwChanged = true; }
                }
              });
              if (prefsChanged || rwChanged) project.prefs = prefs2;
              saveLoadsSettings(project, next);
            } finally { setBusy(applyBtn, false); }
            toast(ctx, 'Design settings applied by ' + name + ' — design re-run.');
            close();
            rerenderBehind();
          });
          // Stage 2 — Reset Defaults: the standard grades, cover,
          // loads, bearing pressure (cleared — no default is ever
          // assumed) and room weights, recorded with the name.
          var resetBtn = body.querySelector('[data-cond-reset]');
          if (resetBtn) resetBtn.addEventListener('click', function () {
            if (resetBtn._a2sBusy) return;
            if (wbCheckerBlocksEdit(ctx)) return;
            var name = ensureName(sheet);
            if (!name) return;
            setBusy(resetBtn, true, 'Resetting…');
            try {
              var def = AN.normalizeSettings(null, project.storeys.length);
              wbRecordAudit(project, 'setting', 'Design settings reset to defaults by ' + name + ' — C' + def.fcu + ', fy ' + def.fy + ' N/mm², ' + def.exposure + ' exposure');
              var ds3 = clone(designSettingsFor(project) || {});
              ds3.bearingPressure = null;
              saveDesignSettings(project, ds3);
              project.prefs = normPrefs(project.prefs);
              project.prefs.roomWeights = clone(STANDARDS.roomWeights || {});
              // Layout fields (merged in): normPrefs alone keeps
              // the stored values, so reset them explicitly to
              // the standards — the old layout modal's Reset did.
              project.prefs.maxSpan = STANDARDS.maxSpan;
              project.prefs.minSpan = STANDARDS.minSpan;
              project.prefs.colSize = clone(STANDARDS.colSize);
              project.prefs.beamSize = clone(STANDARDS.beamSize);
              saveLoadsSettings(project, def);
            } finally { setBusy(resetBtn, false); }
            toast(ctx, 'Settings reset to the standards — design re-run.');
            close();
            rerenderBehind();
          });
        }
        paint();
      }
    });
  }

  // ---- command line ----
  var WB_COMMANDS = 'beam, loads, columns, slabs, footings, stairs, roof, lateral, detailing, bbs, review, report, export, editor, plan, dashboard, home, frame, 3d, ground, first, second, top, iso, front, side, wireframe, fit, save, layers, help — or a member id such as B17 or C5.';
  function wbCommandHTML() {
    var msg = wbState.cmdMsg
      ? '<p class="a2s-wb-cmd-msg ' + (wbState.cmdMsgKind === 'err' ? 'a2s-wb-cmd-msg-err' : 'a2s-wb-cmd-msg-ok') + '" data-wb-cmd-msg>' + esc(wbState.cmdMsg) + '</p>'
      : '<p class="a2s-wb-cmd-msg" data-wb-cmd-msg></p>';
    return '<div class="a2s-wb-cmd">' +
      '<div class="a2s-wb-cmd-row"><label for="a2s-wb-cmd-input">&gt;</label>' +
      '<input id="a2s-wb-cmd-input" data-wb-cmd-input type="text" autocomplete="off" spellcheck="false" placeholder="Type a command — beam, loads, B17, help…" aria-label="Command line">' +
      '<button type="button" class="a2s-btn a2s-btn-primary" data-wb-cmd-run title="Run command"><span class="material-symbols-outlined" aria-hidden="true">play_arrow</span><span class="a2s-btn-label">Run</span></button></div>' +
      // Full-scan §3.21 — the command line is always visible (the
      // owner asked for it, one compact row); no hide chevron.
      msg + '</div>';
  }
  function wbSetCmdMsg(msg, kind) {
    wbState.cmdMsg = msg || '';
    wbState.cmdMsgKind = kind || '';
    var el = wbState.statusEls && wbState.statusEls.cmdMsg;
    if (el) {
      el.textContent = msg || '';
      el.className = 'a2s-wb-cmd-msg' + (kind === 'err' ? ' a2s-wb-cmd-msg-err' : kind === 'ok' ? ' a2s-wb-cmd-msg-ok' : '');
    }
  }
  function wbRunCommand(raw, project, active, ctx) {
    var text = String(raw || '').trim();
    if (!text) return { ok: false, msg: '' };
    var lower = text.toLowerCase();
    var id = project.id;
    function nav(route) { go(ctx, route); return { ok: true, msg: '', nav: route }; }
    if (lower === 'help' || lower === '?') {
      return { ok: true, msg: 'Commands: ' + WB_COMMANDS };
    }
    // Member id, case-insensitive (B17, c5). The id repeats on
    // every floor, so prefer a FAILING instance, else the lowest
    // floor — B17 lands on the failing ground-floor beam.
    var m = /^([bc])(\d+)$/.exec(lower);
    if (m) {
      var kind = m[1] === 'b' ? 'beam' : 'column';
      var want = m[1].toUpperCase() + parseInt(m[2], 10);
      var cached = wbDesignRun(project);
      if (!cached.run) {
        return { ok: false, msg: 'The design has not run yet, so member lookup is unavailable — open the Loads page first.' };
      }
      var list = kind === 'beam' ? cached.run.design.beams : cached.run.design.columns;
      var cands = list.filter(function (x) { return x.id === want; });
      cands.sort(function (a, b) { return (a.pass === b.pass ? a.floorIndex - b.floorIndex : (a.pass ? 1 : -1)); });
      var found = cands[0] || null;
      if (!found) return { ok: false, msg: 'Unknown member ' + want + ' — no such ' + kind + ' on this project. Type help for the list of commands.' };
      wbState.pendingSelection = { kind: kind, id: found.id, floorIndex: found.floorIndex };
      wbState.pendingFloor = found.floorIndex;
      return nav('#/app/project/' + id + '/editor');
    }
    var sections = { beam: 'beams', beams: 'beams', loads: 'loads', column: 'columns', columns: 'columns', slab: 'slabs', slabs: 'slabs', footing: 'footings', footings: 'footings', stair: 'stairs', stairs: 'stairs', roof: 'roof', lateral: 'lateral', detailing: 'detailing', bbs: 'detailing', review: 'report', report: 'report', export: 'export', editor: 'editor', plan: 'editor', dashboard: 'app', home: 'app', frame: 'frame', '3d': 'frame' };
    if (sections[lower]) {
      var dest = sections[lower];
      return nav(dest === 'app' ? '#/app' : '#/app/project/' + id + '/' + dest);
    }
    var floors = { ground: 0, first: 1, second: 2 };
    if (floors[lower] != null) {
      wbState.pendingFloor = floors[lower];
      return nav('#/app/project/' + id + '/editor');
    }
    var views = { top: 'top', iso: 'iso', isometric: 'iso', front: 'front', side: 'side', wireframe: 'wireframe', fit: 'fit' };
    if (views[lower]) {
      wbState.pendingFrameView = views[lower];
      return nav('#/app/project/' + id + '/frame');
    }
    if (lower === 'save') {
      saveProject(project);
      toast(ctx, 'Project saved.');
      return { ok: true, msg: 'Project saved.' };
    }
    if (lower === 'layers') {
      return nav('#/app/project/' + id + '/editor');
    }
    return { ok: false, msg: 'Unknown command "' + text + '" — type help for the list of commands.' };
  }

  // Live status-bar fields, updated by the editor / frame routes
  // without re-rendering the page.
  // Stage 3 Item 1 — the status-bar X/Y are measured from the
  // plan origin (the A/1 grid corner), never from the model's
  // (0,0): the cursor at A/1 reads X 0 mm · Y 0 mm. The origin
  // arrives from the plan renderer (onOrigin) and is stored in
  // wbState.planOrigin; until it arrives the readout is absolute.
  function wbCursorText(x, y) {
    var ox = 0, oy = 0;
    if (wbState.planOrigin && isFinite(wbState.planOrigin.x) && isFinite(wbState.planOrigin.y)) {
      ox = wbState.planOrigin.x; oy = wbState.planOrigin.y;
    }
    return 'X ' + fmtNum((x - ox) * 1000, 0) + ' mm · Y ' + fmtNum((y - oy) * 1000, 0) + ' mm';
  }
  // Clean pass (1 Jan 2027) — the X/Y readout lives in the CORNER
  // ZOOM CONTROL, not as permanent status-bar fine print. The
  // compact form carries "mm" once ("X 14450 · Y 3050 mm", ~21
  // chars) so the control still fits at 390px; the unit is the
  // same mm the rest of the app uses, never a second format.
  function wbCursorTextShort(x, y) {
    var ox = 0, oy = 0;
    if (wbState.planOrigin && isFinite(wbState.planOrigin.x) && isFinite(wbState.planOrigin.y)) {
      ox = wbState.planOrigin.x; oy = wbState.planOrigin.y;
    }
    return 'X ' + fmtNum((x - ox) * 1000, 0) + ' · Y ' + fmtNum((y - oy) * 1000, 0) + ' mm';
  }
  function wbSetCursor(x, y) {
    wbState.cursor = { x: x, y: y };
    var el = wbState.statusEls && wbState.statusEls.cursor;
    if (el) el.textContent = wbCursorTextShort(x, y);
  }
  function wbSetZoom(pct) {
    // Stage 3 Item 1 — the zoom % is ALWAYS a real value, never
    // "—%": a non-finite input falls back to the live plan handle,
    // then the live frame handle, then 100%.
    if (pct == null || !isFinite(pct)) {
      try { if (wbState.planHandle && wbState.planHandle.zoomPct) pct = wbState.planHandle.zoomPct(); } catch (e) { /* fall through */ }
    }
    if (pct == null || !isFinite(pct)) {
      try { if (wbState.frameHandle && wbState.frameHandle.zoomPct) pct = wbState.frameHandle.zoomPct(); } catch (e) { /* fall through */ }
    }
    if (pct == null || !isFinite(pct)) pct = 100;
    wbState.zoomPct = Math.round(pct);
    var el = wbState.statusEls && wbState.statusEls.zoom;
    if (el) el.textContent = 'Zoom ' + wbState.zoomPct + '%';
  }
  // Refresh the properties panel (and only the panel) in place —
  // for routes that do not re-render on selection (the frame).
  // Stage 3 Item 2 — the panel NEVER force-opens here: a member
  // selection opens the small pop-up, and the panel stays closed
  // until the user opens it (FAB / "Full detail"). The content
  // still refreshes, so it is current when it does open.
  function wbRefreshPanel(rootEl, project, active, ctx) {
    var body = rootEl.querySelector('[data-wb-panel-body]');
    if (!body) return;
    body.innerHTML = wbPanelContent(project, active, ctx);
    bindWorkbenchPanel(rootEl, project, active, ctx);
  }

  // ---- shell open / close ----
  // Stage 3 (31 Dec, owner) — the mode banner is REMOVED: it was
  // a caption bar above every page, and the worksheet must be the
  // dominant area on first load. What it said lives where it
  // belongs: the ribbon categories, the panel Conditions section
  // and the Shortcuts sheet. (WB_MODE_BANNERS + wbModeBannerHTML
  // deleted with it; the Stage F tests now assert its absence.)
  function wbShellOpen(project, active, ctx, opts) {
    opts = opts || {};
    // The ribbon tab resets to the page default when the PAGE
    // changes; re-renders of the same page keep the user's tab.
    // The ribbon itself is COLLAPSED on every page change (31
    // Dec, owner) — the worksheet must be visible on first load.
    // Stage 3 Item 2 — a page change also closes the member
    // pop-up: its anchor belongs to the drawing it was opened on.
    if (wbState.ribbonPage !== active) {
      // Fix round (defect 9, 1 Jan 2027) — leaving the editor
      // snapshots the exact workspace state (ribbon category +
      // selection; the floor already lives in lastEditorFloor),
      // so "Back to Editor" can restore it even when the away
      // page cleared the live selection (a background tap on the
      // frame clears wbState.selection by design) and the shell
      // used to reset the ribbon tab to the page default here.
      if (wbState.ribbonPage === 'editor') {
        wbState.lastEditorState = {
          projectId: project.id,
          floor: wbState.lastEditorFloor,
          ribbonTab: wbState.ribbonTab,
          selection: wbState.selection
            ? { kind: wbState.selection.kind, id: wbState.selection.id, floorIndex: wbState.selection.floorIndex }
            : null
        };
      }
      wbState.ribbonPage = active;
      // Returning to the editor restores the ribbon category the
      // user left it on (same project only); every other page
      // keeps its default.
      wbState.ribbonTab = (active === 'editor' && wbState.lastEditorState && wbState.lastEditorState.projectId === project.id && wbState.lastEditorState.ribbonTab)
        ? wbState.lastEditorState.ribbonTab
        : wbDefaultTab(active);
      wbState.ribbonOpen = false;
      wbState.memberPop = null;
    }
    // Stage 3 Item 2 (finding 6) — the tree opens by default on
    // desktop on EVERY route, not only the frame: the frame route
    // used to be the only one that set this, so the editor opened
    // with the tree collapsed behind the hamburger even at full
    // desktop width. At phone widths (<=899px) the tree stays a
    // drawer by design. treeTouched is the user's explicit choice.
    // (window.innerWidth undefined — the test stub — counts as
    // desktop, the same || 10000 fallback the shell uses.)
    var wbVw = (typeof window !== 'undefined' && window.innerWidth) || 10000;
    if (wbVw > 899 && !wbState.treeTouched) wbState.treeOpen = true;
    wbState.frameHandle = null; // the frame route re-registers it
    wbState.planHandle = null; // the editor route re-registers it
    // The Worksheet Rule — the editor's ribbon delegates are
    // re-registered by the editor route each render; a new route
    // starts with none, so a stale handler can never fire elsewhere.
    wbState.editorActions = null;
    var cached = wbDesignRun(project);
    var layouts = opts.layouts || (cached.run ? cached.run.layouts : null);
    var stepperCurrent = { loads: 'Loads', beams: 'Beams', columns: 'Columns', slabs: 'Slabs', footings: 'Footings', lateral: 'Lateral', stairs: 'Stairs', roof: 'Roof', detailing: 'Detailing', report: 'Report' }[active] || '';
    var stepper = analysisStepper(project, stepperCurrent);
    stepper = stepper.replace('class="a2s-stepper"', 'class="a2s-stepper a2s-wb-stepper"');
    // Fixed layout (31 Dec): the editor and the frame are true
    // fixed worksheets (the centre is a fixed flex column). The
    // footings and roof routes show a drawing too, but they carry
    // lists and inputs below it — their worksheet is a fixed-height
    // block (.a2s-ws-standalone) in the scrolling page instead.
    var wsRoute = ['editor', 'frame'].indexOf(active) >= 0;
    return '<div class="a2s-wb' + (wbState.panelCollapsed ? ' a2s-wb-panel-collapsed' : '') + (wbState.railCollapsed ? ' a2s-wb-rail-collapsed' : '') + (wbState.topbarHidden ? ' a2s-wb-topbar-hidden' : '') + (wbState.cmdHidden ? ' a2s-wb-cmd-hidden' : '') + (wbState.statusHidden ? ' a2s-wb-status-hidden' : '') + '">' +
      // Stage 1 — the Stitch top bar, then the ribbon with the
      // 10-step pipeline strip (live pass counts) under its menus.
      // Stage 3 — the ribbon is collapsed by default (tabs only);
      // the mode banner is gone (it was a caption, not a control),
      // so the worksheet is the dominant area on first load.
      wbTopBarHTML(project, active) +
      '<div class="a2s-ribbon' + (wbState.ribbonOpen ? '' : ' a2s-ribbon-collapsed') + (wbState.stepsOpen ? '' : ' a2s-steps-collapsed') + '">' + wbRibbonHTML(project, active) + '<div class="a2s-pipeline">' + stepper + '</div></div>' +
      // Navigation (31 Dec) + Fix 3 (1 Jan, live browser): every
      // non-workspace view carries a visible way back to the
      // Editor — the workspace is home. The editor is the
      // workspace, so no bar there; the FRAME carries the bar too
      // (the old code suppressed it for the frame as well, so the
      // Frame page had no way back except the Ground Plan tab).
      ((active === 'editor') ? '' : '<div class="a2s-wb-back"><a href="#/app/project/' + project.id + '/editor" data-wb-nav-editor title="Back to the CAD Editor workspace"><span class="material-symbols-outlined" aria-hidden="true">arrow_back</span>Back to Editor</a></div>') +
      '<div class="a2s-wb-body' + (wbState.treeOpen ? ' a2s-wb-tree-open' : '') + '">' +
      wbTreeHTML(project, active, cached, layouts) +
      '<div class="a2s-wb-centre' + (wsRoute ? ' a2s-wb-centre-ws' : '') + '">' +
      '<div class="a2s-wrap' + (wsRoute ? ' a2s-wrap-ws' : '') + '">';
  }
  // Stage 3 — the mobile bottom nav switches the STAGE within
  // the same fixed workspace (never a page reload of the
  // worksheet): Projects / Editor / Checks / Detail (or Report
  // on the report routes) / Settings. On the report routes the
  // fourth stage is Report (Stitch's report mobile nav); everywhere
  // else it is Detail. Settings is a button — it opens the
  // Settings (conditions) modal in place, no stage switch.
  function wbMobileNavHTML(project, active) {
    var id = project.id;
    var P = '#/app/project/' + id + '/';
    var stage = { editor: 'editor', frame: 'editor', loads: 'checks', beams: 'checks', columns: 'checks', slabs: 'checks', footings: 'checks', lateral: 'checks', stairs: 'checks', roof: 'checks', detailing: 'detail', report: 'report', export: 'report', issue: 'report' }[active] || '';
    var showReport = ['report', 'export', 'issue'].indexOf(active) >= 0;
    function item(key, icon, label, href, extra) {
      var on = stage === key;
      return '<a class="a2s-wb-mnav-item" href="' + href + '" data-wb-mnav="' + key + '"' + (extra || '') + (on ? ' aria-current="page"' : '') + '><span class="material-symbols-outlined" aria-hidden="true">' + icon + '</span>' + label + '</a>';
    }
    var fourth = showReport
      ? item('report', 'description', 'Report', P + 'report')
      : item('detail', 'view_in_ar', 'Detail', P + 'detailing');
    return '<nav class="a2s-wb-mnav" aria-label="Workspace stages">' +
      item('projects', 'folder', 'Projects', '#/app') +
      // Fix round (defect 9, 1 Jan 2027) — the phone's Editor
      // stage returns through wbGoEditor (exact workspace state),
      // like the top-bar CAD Editor link and the back bar: a bare
      // href would drop the storey and the selection.
      item('editor', 'architecture', 'Editor', P + 'editor', ' data-wb-nav-editor') +
      item('checks', 'analytics', 'Checks', P + 'beams') +
      fourth +
      '<button type="button" class="a2s-wb-mnav-item" data-wb-mnav="settings" title="Project settings"><span class="material-symbols-outlined" aria-hidden="true">settings</span>Settings</button>' +
      '</nav>';
  }
  // Stage 3 Item 4 — the shared mobile bottom nav for every
  // NON-project page (dashboard, wizard, settings, import, and the
  // public pages). Same five stages, same 56px, same icons as the
  // project shell's .a2s-wb-mnav — but fixed to the viewport bottom
  // (.a2s-mnav, css/main.css), because these pages scroll. Finding 7
  // (1 Jan 2027): the nav must be present AND visible at 390px on
  // every page, without scrolling — the project shell's nav was
  // display:none (cascade bug, fixed above) and these pages had no
  // workspace nav at all (only the retired three-link .bottombar).
  // Stage 3 Item 4 — the shared mobile bottom nav for every
  // NON-project page (dashboard, wizard, settings, import, and the
  // public pages). Same five stages, same 56px, same icons as the
  // project shell's .a2s-wb-mnav — but fixed to the viewport bottom
  // (.a2s-mnav, css/main.css), because these pages scroll. Finding 7
  // (1 Jan 2027): the nav must be present AND visible at 390px on
  // every page, without scrolling — the project shell's nav was
  // display:none (cascade bug, fixed above) and these pages had no
  // workspace nav at all (only the retired three-link .bottombar).
  //
  // Project scoping (1 Jan 2027): the stage links are BARE stage
  // routes (#/app/editor, #/app/checks, #/app/detail,
  // #/app/project-settings). A bare route restores the OPEN project
  // when one is recorded, and renders the "No project open" empty
  // state when none is — it NEVER opens a project on its own. The
  // old behaviour (stage links resolving to the most recently
  // updated user project, and opening the flagship example on tap
  // when there was none) was the leak: the nav talked about the
  // 2-storey building before the user ever opened it. Deleted.
  function wbPublicMnavHTML(active) {
    function item(key, icon, label, href) {
      var on = active === key;
      return '<a class="a2s-mnav-item" href="' + href + '" data-wb-mnav="' + key + '"' + (on ? ' aria-current="page"' : '') + '><span class="material-symbols-outlined" aria-hidden="true">' + icon + '</span>' + label + '</a>';
    }
    return '<nav class="a2s-mnav" aria-label="Workspace stages">' +
      item('projects', 'folder', 'Projects', '#/app') +
      item('editor', 'architecture', 'Editor', '#/app/editor') +
      item('checks', 'analytics', 'Checks', '#/app/checks') +
      item('detail', 'view_in_ar', 'Detail', '#/app/detail') +
      item('settings', 'settings', 'Settings', '#/app/project-settings') +
      '</nav>';
  }
  function wbBindPublicMnav(rootEl, ctx) {
    // The stage items are plain links to the bare stage routes
    // (nothing to bind — the routes themselves resolve the open
    // project or render the empty state). Kept so the public
    // routes' shared call still resolves.
    if (!rootEl || !rootEl.querySelectorAll) return;
  }
  // Stage 3 Item 4 — the mobile-only KPI chip strip for the checks
  // routes (Beams / Columns / Slabs / Footings / Lateral / Stairs /
  // Roof / Loads). Stitch's analysis mobile screen leads with the
  // same strip; every figure here is live from wbDesignRun — the
  // beams/columns pass counts, the unresolved transfer load, and the
  // total fail count (which opens the Failures sheet, the same action
  // as the ribbon's Failures tool). Hidden on desktop (CSS).
  function wbMobileChecksStripHTML(project) {
    var cached = wbDesignRun(project);
    var run = cached && cached.run, sum = run ? run.design.summary : null;
    if (!run || !sum) return '<div class="a2s-m-checks" role="group" aria-label="Design check summary"><span class="a2s-m-chip">Design run unavailable</span></div>';
    var unTrans = 0;
    try { unTrans = run.loads.totals.unresolvedTransfer.value; } catch (e) { unTrans = 0; }
    var fails = (sum.beamsFail || 0) + (sum.columnsFail || 0) + (sum.slabsFail || 0) + (sum.footingsFail || 0);
    var html = '<div class="a2s-m-checks" role="group" aria-label="Design check summary">' +
      '<span class="a2s-m-chip">Beams ' + (sum.beamsPass || 0) + '/' + (sum.beams || 0) + '</span>' +
      '<span class="a2s-m-chip">Cols ' + (sum.columnsPass || 0) + '/' + (sum.columns || 0) + '</span>';
    if (unTrans > 0) html += '<span class="a2s-m-chip a2s-m-chip-warn">Transfer ' + fmtNum(unTrans, 1) + ' kN</span>';
    if (fails > 0) html += '<button type="button" class="a2s-m-chip a2s-m-chip-fail" data-wb-act="failures-sheet">✗ ' + fails + ' FAIL</button>';
    else html += '<span class="a2s-m-chip a2s-m-chip-pass">✓ All pass</span>';
    return html + '</div>';
  }
  // Stage 3 Item 4 — the mobile-only report banner (Stitch's
  // report mobile screen leads with it): the proposal status, the
  // fail count and the unresolved transfer load, all live from
  // wbDesignRun. Rendered on Report / Issue / Audit / Export;
  // hidden on desktop (CSS).
  function wbMobileReportBannerHTML(project) {
    var cached = wbDesignRun(project);
    var run = cached && cached.run, sum = run ? run.design.summary : null;
    if (!run || !sum) return '';
    var un = 0;
    try { un = run.loads.totals.unresolvedTransfer.value + run.loads.totals.unresolvedStair.value; } catch (e) { un = 0; }
    var fails = (sum.beamsFail || 0) + (sum.columnsFail || 0) + (sum.slabsFail || 0) + (sum.footingsFail || 0);
    var parts = ['PROPOSAL ONLY'];
    if (fails > 0) parts.push('✗ ' + fails + ' FAIL');
    else parts.push('✓ ALL PASS');
    if (un > 0) parts.push(fmtNum(un, 1) + ' kN UNRESOLVED');
    return '<div class="a2s-m-banner" role="status">' + parts.join(' · ') + '</div>';
  }
  function wbShellClose(project, active, ctx, opts) {
    opts = opts || {};
    // Frame audit #5 — the status bar carries statusExtra
    // (the continuity chip) directly now; the status details
    // sheet that used to read it is gone (1 Jan 2027, §3.24).
    wbState.statusExtra = opts.statusExtra || '';
    // Stage 3 — the panel is hidden by default (no selection, or
    // the user collapsed it); it opens on demand only — the
    // Properties FAB, or the member pop-up's "Full detail" button.
    // Stage 3 Item 2 — a member selection NO LONGER opens it:
    // the selection opens the small pop-up instead. The FAB is
    // visible exactly when the panel is closed, so there is
    // always a way back in.
    var panelOpen = (wbState.panelOpen && !wbState.panelCollapsed) ? ' a2s-wb-panel-open' : '';
    return '</div>' + // .a2s-wb-centre
      '<aside class="a2s-wb-panel' + panelOpen + '" data-wb-panel aria-label="Properties">' +
      '<div class="a2s-wb-panel-drag" data-wb-panel-drag></div>' +
      '<div class="a2s-wb-panel-head"><h2 class="a2s-section-label">Properties · Conditions</h2>' +
      // Full-scan §3.20 — one way to dismiss the panel (Close +
      // the Properties FAB is enough); the Collapse button and the
      // member search are removed — the search duplicates the
      // command line's identical member lookup, which is the
      // owner-mandated finder.
      '<span><button type="button" class="a2s-btn" data-wb-panel-close>✕ Close</button></span></div>' +
      '<div data-wb-panel-body>' + wbPanelContent(project, active, ctx, opts) + '</div>' +
      '</aside>' +
      '</div>' + // .a2s-wb-body
      wbCommandHTML() + wbStatusHTML(project, active, opts.statusExtra) +
      // Stage 3 — the mobile bottom nav: the last fixed child of
      // the 100dvh shell (command above status above nav on the
      // phone). Hidden on desktop by CSS.
      wbMobileNavHTML(project, active) +
      '</div>'; // .a2s-wb
  }
  // ---- binding ----
  function wbApplyFrameView(project, active, ctx, mode) {
    // The Worksheet Rule — the frame canvas corner cluster drives
    // the frame: wireframe/slabs/stairs toggles, fit, zoom (the
    // ribbon View tab is gone, 1 Jan 2027 §5.1 SURFACE). The nav
    // cube drives the presets. Toggles flip (the old
    // frame-toolbar buttons toggled too) and the state lives in
    // wbState so the canvas buttons' aria-pressed stays honest.
    // Returns the new toggle state, or null.
    // Fix 2 (1 Jan, live browser): on the EDITOR, Fit and Zoom
    // are PLAN actions — they fit / zoom the plan in place and
    // NEVER navigate to the frame (the old code fell through to
    // the frame navigation for every frame-view:* action, so the
    // editor had no working Fit at all). The projection tools and
    // the wireframe / slabs / stairs toggles are frame-only, so
    // they still navigate to the frame.
    if (active === 'editor' && wbState.planHandle) {
      if (mode === 'fit') { try { wbState.planHandle.fit(); } catch (e) { /* the plan redraws on the next render */ } return null; }
      if (mode === 'zoom') { try { wbState.planHandle.zoomIn(); } catch (e) { /* as above */ } return null; }
    }
    if (active === 'frame' && wbState.frameHandle) {
      var h = wbState.frameHandle;
      try {
        // Frame audit #1 — Iso re-fits (zoom reset + isometric
        // angles), so it never restores the small, low framing.
        if (mode === 'iso') h.fit();
        else if (mode === 'top' || mode === 'front' || mode === 'side') h.setPreset(mode);
        else if (mode === 'wireframe') { wbState.frameWireframe = !(wbState.frameWireframe === true); h.setWireframe(wbState.frameWireframe); return wbState.frameWireframe; }
        else if (mode === 'slabs') { wbState.frameSlabsOn = !(wbState.frameSlabsOn !== false); h.setSlabs(wbState.frameSlabsOn); return wbState.frameSlabsOn; }
        else if (mode === 'stairs') { wbState.frameStairsOn = !(wbState.frameStairsOn !== false); h.setStairs(wbState.frameStairsOn); return wbState.frameStairsOn; }
        else if (mode === 'fit') h.fit();
        else if (mode === 'zoom') h.zoomBy(1.25);
      } catch (e) { /* the frame redraws on the next render */ }
      return null;
    }
    wbState.pendingFrameView = mode;
    go(ctx, '#/app/project/' + project.id + '/frame');
    return null;
  }
  // ---- Stage F — canvas patterns: hand-placed members, layers, light paper, shortcuts ----
  // Hand-placed members (the draw tools) live in
  // project.overrides.addedWalls / addedColumns, exactly like the
  // existing hand-added columns: the engine's generateLayout never
  // sees them — its C/B ids are assigned by selection order, so a
  // new wall must not renumber the members the overrides are keyed
  // by — but every downstream consumer does. The plan draws them
  // (wbEffectiveFloor), rebuildBeams re-runs on them, the takedown
  // carries their wall load (wbEffectiveProject), and the exports
  // write them. A hand wall is 225 mm blockwork, the project's wall
  // type (Loads settings, sandcrete-225 by default); a hand column
  // is the project's column size, 225×225 mm by default.
  function wbAddedWalls(project, floorIdx) {
    return (project.overrides && project.overrides.addedWalls && project.overrides.addedWalls[floorIdx]) || [];
  }
  function wbEffectiveFloor(project, floorIdx) {
    var floor = (project.storeys || [])[floorIdx] || {};
    var walls = (floor.walls || []).slice();
    wbAddedWalls(project, floorIdx).forEach(function (w) {
      walls.push({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, handPlaced: true, placedBy: w.placedBy || '', thicknessMm: w.thicknessMm || 225 });
    });
    var out = Object.assign({}, floor);
    out.walls = walls;
    return out;
  }
  function wbEffectiveProject(project) {
    var out = Object.assign({}, project);
    out.storeys = (project.storeys || []).map(function (f, i) { return wbEffectiveFloor(project, i); });
    return out;
  }
  // Storey overlay (J1, 1 Jan 2027) — the OTHER storeys' real
  // data for the 2D plan overlay: each other floor's EFFECTIVE
  // floor (added walls included) + its layout (engine + overrides
  // — the same layout the plan draws for that floor, so a moved
  // column shows moved in the ghost too). Per-session only:
  // wbState.overlayStoreys is a view setting, never stored on the
  // project. Null when the overlay is off or there is no other
  // storey. The ghost colours are assigned by planview per floor
  // index, so a colour always means the same storey.
  function wbStoreyOverlay(project, layouts, floorIdx) {
    if (!wbState.overlayStoreys) return null;
    var storeys = [];
    (layouts || []).forEach(function (lay, fi) {
      if (fi === floorIdx) return;
      var floor = (project.storeys || [])[fi] || {};
      storeys.push({ floorIndex: fi, name: floor.name || shortFloorName(fi), floor: wbEffectiveFloor(project, fi), layout: lay });
    });
    if (!storeys.length) return null;
    return { currentFloor: floorIdx, storeys: storeys };
  }
  // Per-room imposed loads for the plan's Room Loads layer, from
  // the REAL settings — the same resolution the Loads page uses: a
  // per-room override, else the room label's use, else the floor's
  // use. A use with no default (parking-G, other with no entered
  // value) says so in words — never a made-up number.
  function wbRoomLoads(project, floorIdx) {
    var AN = A2S.analysis;
    if (!AN || !AN.IMPOSED) return [];
    var s = null;
    try { s = loadsSettings(project); } catch (e) { s = null; }
    if (!s) return [];
    var floor = (project.storeys || [])[floorIdx] || {};
    var out = [];
    (floor.rooms || []).forEach(function (r, ri) {
      if (!r || !r.labelAt) return;
      var use = (s.roomUses && s.roomUses[String(floorIdx)] && s.roomUses[String(floorIdx)][String(ri)]) || '';
      if (!use && A2S.labels && r.type && r.type !== 'Unlabelled') {
        try { use = A2S.labels.useKeyForType(r.type, s.stairUse) || ''; } catch (e) { use = ''; }
      }
      if (!use) use = (s.floorUses || [])[floorIdx] || 'dwelling';
      var d = AN.IMPOSED[use] || null;
      var qk = d ? d.qk : null;
      if (use === 'other' && s.customQk && s.customQk[String(floorIdx)] != null) qk = s.customQk[String(floorIdx)];
      out.push({ x: r.labelAt[0], y: r.labelAt[1], text: qk == null ? 'imposed — to be determined' : fmtNum(qk, 2) + ' kN/m²' });
    });
    return out;
  }
  // Bending-moment anchors for the plan's Moment Curves layer: the
  // selected beam's left-support, midspan and right-support moments
  // (kNm) straight from the live design run. Null when the beam is
  // not in the design (undesigned / transfer) — the layer then
  // draws nothing, never a placeholder curve.
  function wbMomentCurveFor(project, beam, floorIdx) {
    if (!beam) return null;
    var cached = null;
    try { cached = wbDesignRun(project); } catch (e) { cached = null; }
    var run = cached && cached.run;
    if (!run || !run.design) return null;
    var m = null;
    (run.design.beams || []).forEach(function (b) {
      if (b.floorIndex === floorIdx && b.id === beam.id) m = b;
    });
    if (!m || !m.design) return null;
    var d = m.design;
    if (!isFinite(d.leftMoment) || !isFinite(d.midMoment) || !isFinite(d.rightMoment)) return null;
    return { x1: beam.x1, y1: beam.y1, x2: beam.x2, y2: beam.y2, left: d.leftMoment, mid: d.midMoment, right: d.rightMoment };
  }
  // The active draw tool, shared by the toolbar buttons and the
  // keyboard shortcuts: one writer (wbState.drawTool), so the two
  // can never disagree. The plan handle (when the editor is live)
  // and the toolbar buttons update in place — no re-render, so the
  // pan/zoom the engineer is working in survives the switch.
  function wbApplyDrawTool(tool, ctx) {
    var t = (tool === 'pan' || tool === 'wall' || tool === 'column') ? tool : 'select';
    if ((wbState.role || 'engineer') === 'checker' && (t === 'wall' || t === 'column')) {
      if (ctx) toast(ctx, 'Checker is review-only — switch back to Engineer to draw members.');
      return false;
    }
    wbState.drawTool = t;
    if (wbState.planHandle && wbState.planHandle.setDrawTool) {
      try { wbState.planHandle.setDrawTool(t); } catch (e) { /* the next render picks it up */ }
    }
    wbSyncDrawButtons();
    if (ctx) {
      if (t === 'wall') toast(ctx, 'Draw wall: tap the first end, then tap (or drag to) the second end. 225 mm blockwork.');
      else if (t === 'column') toast(ctx, 'Add column: tap a wall intersection on the plan.');
      else if (t === 'pan') toast(ctx, 'Pan: drag the plan to move it.');
    }
    return true;
  }
  function wbSyncDrawButtons() {
    var root = wbState.wbRootEl;
    if (!root || !root.querySelectorAll) return;
    var t = wbState.drawTool || 'select';
    // Stage 1: the rail buttons are icon buttons — their text is
    // the Material Symbols ligature, never replaced by the old
    // toolbar wording. Only a text button gets its label swapped.
    function syncText(btn, text) {
      if (!btn) return;
      if (!btn.querySelector || !btn.querySelector('.material-symbols-outlined')) btn.textContent = text;
    }
    var addBtn = root.querySelector('[data-act="add-col"]');
    if (addBtn) {
      syncText(addBtn, t === 'column' ? 'Click a wall intersection…' : 'Add column');
      addBtn.setAttribute('aria-pressed', String(t === 'column'));
    }
    var wallBtn = root.querySelector('[data-act="draw-wall"]');
    if (wallBtn) {
      syncText(wallBtn, t === 'wall' ? 'Tap the second end…' : 'Draw wall');
      wallBtn.setAttribute('aria-pressed', String(t === 'wall'));
    }
    var panBtn = root.querySelector('[data-act="pan-tool"]');
    if (panBtn) panBtn.setAttribute('aria-pressed', String(t === 'pan'));
    // Fix round W6 (C6): the View set's Pan button tracks the
    // same tool, so the rail and the View tool set never disagree.
    var pan2Btn = root.querySelector('[data-plan-pan]');
    if (pan2Btn) pan2Btn.setAttribute('aria-pressed', String(t === 'pan'));
    var selBtn = root.querySelector('[data-act="select-tool"]');
    if (selBtn) selBtn.setAttribute('aria-pressed', String(t === 'select'));
  }
  function wbDefaultPlanLayers() {
    return { walls: true, columns: true, beams: true, rooms: true, stairs: true, ghosts: true, dimensions: true, gridlabels: true, roomloads: true, momentcurves: false };
  }
  function wbApplyPlanLayer(key, ctx) {
    var layers = Object.assign({}, wbState.planLayers || wbDefaultPlanLayers());
    layers[key] = !layers[key];
    wbState.planLayers = layers;
    if (wbState.planHandle && wbState.planHandle.setLayers) {
      try { wbState.planHandle.setLayers(layers); } catch (e) { /* the next render picks it up */ }
    }
    // The Worksheet Rule — the layer toggles live in the
    // properties panel now (the More tools sheet that also held
    // them is gone, 1 Jan 2027 §3.24): keep every [data-layer]
    // button for this layer honest when the layer changes from
    // anywhere (panel, shortcut).
    if (wbState.wbRootEl && wbState.wbRootEl.querySelectorAll) {
      wbState.wbRootEl.querySelectorAll('[data-layer="' + key + '"]').forEach(function (lb) {
        lb.setAttribute('aria-pressed', String(layers[key]));
      });
    }
    // Stage 1: keep the rail's Measure button in step with the
    // Dimensions layer (the D shortcut toggles it without a render).
    if (key === 'dimensions' && wbState.wbRootEl && wbState.wbRootEl.querySelector) {
      var mb = wbState.wbRootEl.querySelector('[data-act="measure-tool"]');
      if (mb) mb.setAttribute('aria-pressed', String(layers[key]));
    }
    if (ctx) {
      var word = { dimensions: 'dimensions', gridlabels: 'grid labels', roomloads: 'room loads', momentcurves: 'moment curves', beams: 'beams', stairs: 'stairs', rooms: 'rooms', walls: 'walls', columns: 'columns', ghosts: 'ghosts' }[key] || key;
      toast(ctx, (layers[key] ? 'Showing ' : 'Hiding ') + word + '.');
    }
    return layers[key];
  }
  // G toggles the grid as a whole: the 1 m background grid and the
  // grid-label bubbles together. The plan's own Grid button feeds
  // the same state back through onGridChange (wired in the editor),
  // so the two can never disagree about which way G goes.
  function wbApplyGrid(ctx) {
    var on = !(wbState.gridOn === false);
    wbState.gridOn = !on;
    var layers = Object.assign({}, wbState.planLayers || wbDefaultPlanLayers());
    layers.gridlabels = wbState.gridOn;
    wbState.planLayers = layers;
    if (wbState.planHandle) {
      try {
        if (wbState.planHandle.setGrid) wbState.planHandle.setGrid(wbState.gridOn);
        if (wbState.planHandle.setLayers) wbState.planHandle.setLayers(layers);
      } catch (e) { /* the next render picks it up */ }
    }
    // The Worksheet Rule — keep the panel's Grid toggle honest
    // when the grid changes from anywhere (panel, sheet, G key).
    // Grid also drives the grid-labels layer, so that toggle
    // re-syncs here too.
    if (wbState.wbRootEl && wbState.wbRootEl.querySelectorAll) {
      wbState.wbRootEl.querySelectorAll('[data-wb-grid-toggle]').forEach(function (gb) {
        gb.setAttribute('aria-pressed', String(wbState.gridOn));
      });
      wbState.wbRootEl.querySelectorAll('[data-layer="gridlabels"]').forEach(function (lb) {
        lb.setAttribute('aria-pressed', String(wbState.gridOn));
      });
    }
    if (ctx) toast(ctx, wbState.gridOn ? 'Grid on.' : 'Grid off.');
    return wbState.gridOn;
  }
  function wbZoomStep(factor, kc) {
    if (wbState.planHandle && wbState.planHandle.zoomIn && wbState.planHandle.zoomOut) {
      try {
        if (factor > 1) wbState.planHandle.zoomIn(); else wbState.planHandle.zoomOut();
        if (wbState.planHandle.zoomPct) wbSetZoom(wbState.planHandle.zoomPct());
      } catch (e) { /* the zoom buttons still work */ }
      return;
    }
    if (wbState.frameHandle && wbState.frameHandle.zoomBy) {
      try {
        wbState.frameHandle.zoomBy(factor);
        if (wbState.frameHandle.zoomPct) wbSetZoom(wbState.frameHandle.zoomPct());
      } catch (e) { /* the zoom buttons still work */ }
    }
  }
  // ---- STAGE 2 — in-workspace tools (Stitch redesign, the improvement) ----
  // Every page switch from the Stitch spec is replaced by a sheet,
  // drawer or popover over the canvas, through the SAME mechanisms
  // the pages already use (same gate, same fix path, same checker
  // reviews, same export writers, same import parse/cleanup). No
  // new page, no new route, no invented figure: every number is
  // read off the live design run, the drawing, or the engineer.
  // Every sheet opens through wbOpenStage2Sheet, which closes
  // whatever sheet is already open first — never two sheets at
  // once, on desktop or on the phone (bottom sheet there).

  // The failing members, from the SAME Stage D gate the Issue
  // Report uses — worst first, with the first genuinely-applying
  // fix proposal for each (the Quick Fix trial-apply, never an
  // invented fix). Entries without a member key (unresolved loads,
  // blocked designs) are not members and are not listed here.
  function wbFailingList(project, run) {
    if (!run || !run.design) return [];
    var gate = wbIssueGate(project, run, null);
    var out = [];
    gate.critical.forEach(function (c) {
      if (!c.memberKey) return;
      var parts = String(c.memberKey).split(':');
      var kind = parts[0], fi = parseInt(parts[1], 10), id = parts.slice(2).join(':');
      var qf = null;
      try { qf = wbQuickFixFor({ kind: kind, floorIndex: fi, id: id }, { run: run }, project); } catch (e) { qf = null; }
      out.push({
        kind: kind, id: id, floorIndex: fi, key: c.memberKey,
        label: wbMemberLabel(c.memberKey), why: c.why, ratio: c.ratio, route: c.route,
        fix: qf ? { id: qf.fix.id, label: qf.fix.label, detail: qf.fix.detail } : null
      });
    });
    return out;
  }

  // One fix proposal applied through the SAME code path as the
  // modal Fix-it and the panel Quick Fix (applyFixToOverrides +
  // the slab/stair loadsChange and roof designChange handling).
  // Returns {applied} or {error} — the caller shows the error as a
  // toast and never pretends the fix landed.
  function wbApplyFixById(project, sel, fixId, name) {
    project = wbFreshProject(project);
    var cached = wbDesignRun(project);
    var member = wbFindPanelMember(sel, cached.run);
    if (!member) return { error: 'That member is no longer in the design.' };
    var applied;
    try {
      applied = A2S.design.applyFixToOverrides(getDesignOverrides(project), member, fixId, name, designSettingsFor(project));
    } catch (e) { return { error: e.message }; }
    if (!applied || !applied.applied) return { error: 'That fix does not apply here.' };
    saveDesignOverrides(project, applied.overrides, wbFixAuditText(member, applied.applied));
    if (applied.loadsChange) {
      var ls = loadsSettings(project);
      if (ls) {
        if (applied.loadsChange.slabThicknessMm != null) ls.slabThicknessMm = applied.loadsChange.slabThicknessMm;
        if (applied.loadsChange.stairWaistMm != null) ls.stairWaistMm = applied.loadsChange.stairWaistMm;
        if (applied.loadsChange.roofDeadBuildUp != null) { ls.roof = ls.roof || {}; ls.roof.deadBuildUp = applied.loadsChange.roofDeadBuildUp; }
        saveLoadsSettings(project, ls);
      }
    }
    if (applied.designChange) {
      var s2 = designSettingsFor(project) || {};
      Object.keys(applied.designChange).forEach(function (k) { s2[k] = applied.designChange[k]; });
      saveDesignSettings(project, s2);
    }
    return { applied: applied.applied, member: member };
  }

  // Worker 7 (A4/H3, 1 Jan 2027) — wbApplyMemberEdit and
  // wbApplyPanelEdit are deleted with the pop-up edit form:
  // their only caller was the pop-up's beam/column Apply
  // (data-wb-apply-edit). The panel's own Edit section is already
  // gone (§3.20) and the member-modal forms are gone (§3.26),
  // so no inline-edit path remains to call them; the Fix-it
  // path (applyFixToOverrides) is the remaining correction path
  // and is untouched.

  // Run the analysis in the workspace: fresh run (the cache is
  // dropped, so the numbers are the ones the engine produces
  // now), progress modal + disabled button while it runs, then
  // the Failures sheet — or the plain word that it passes.
  function wbRunAnalysis(project, ctx, active, btn) {
    if (btn) setBusy(btn, true, 'Running…');
    var prog = openProgressModal({ title: 'Running analysis', status: 'Re-running the design…' });
    setTimeout(function () {
      try {
        wbCache = { key: '', run: null };
        var cached = wbDesignRun(project);
        prog.close();
        if (!cached.run) { toast(ctx, 'The design could not run: ' + (cached.error || 'unknown error')); return; }
        var sum = cached.run.design.summary;
        var fails = (sum.beamsFail || 0) + (sum.columnsFail || 0) + (sum.slabsFail || 0) + (sum.footingsFail || 0);
        toast(ctx, fails === 0 ? 'Analysis complete — every member passes.' : 'Analysis complete — ' + fails + ' member' + (fails === 1 ? '' : 's') + ' fail.');
        wbOpenFailuresSheet(project, ctx, active);
      } finally {
        if (btn) setBusy(btn, false);
      }
    }, 60);
  }

  // ---- Stage 2 — undo / redo ----
  // Snapshots of the model + design overrides, taken before every
  // override save (saveDesignOverrides is the choke point for
  // fixes and edits) and before every hand placement. Session
  // only, capped at 30, per project — an undo never touches
  // another project's model. Restoring re-saves and re-renders;
  // the cache key carries the overrides, so the run refreshes.
  function wbPushUndo(project) {
    if (!project) return;
    wbState.undoStack = wbState.undoStack || [];
    wbState.undoStack.push({
      projectId: project.id,
      overrides: JSON.stringify(project.overrides || {}),
      designOverrides: JSON.stringify((project.analysis && project.analysis.designOverrides) || {})
    });
    if (wbState.undoStack.length > 30) wbState.undoStack.splice(0, wbState.undoStack.length - 30);
    wbState.redoStack = [];
  }
  function wbUndoRedo(project, ctx, active, dir) {
    var stack = dir > 0 ? (wbState.redoStack || []) : (wbState.undoStack || []);
    var snap = null;
    while (stack.length) {
      var top = stack.pop();
      if (top && top.projectId === project.id) { snap = top; break; }
    }
    if (!snap) { toast(ctx, dir > 0 ? 'Nothing to redo.' : 'Nothing to undo.'); return; }
    project = wbFreshProject(project);
    var other = dir > 0 ? (wbState.undoStack = wbState.undoStack || []) : (wbState.redoStack = wbState.redoStack || []);
    other.push({
      projectId: project.id,
      overrides: JSON.stringify(project.overrides || {}),
      designOverrides: JSON.stringify((project.analysis && project.analysis.designOverrides) || {})
    });
    project.overrides = JSON.parse(snap.overrides);
    project.analysis = project.analysis || {};
    project.analysis.designOverrides = JSON.parse(snap.designOverrides);
    wbRecordAudit(project, 'model', (dir > 0 ? 'Redo' : 'Undo') + ' — model and design overrides restored to the previous step');
    saveProject(project);
    toast(ctx, dir > 0 ? 'Redone — the previous step is back.' : 'Undone — the last model change is reverted.');
    go(ctx, '#/app/project/' + project.id + '/' + wbRouteFor(active));
  }

  // Find a member by id across beams, columns, slabs and
  // footings (case-insensitive, B17 / c5) — the search box in the
  // editor toolbar. A failing instance wins, else the lowest
  // floor, the same preference the command line uses.
  function wbFindMemberById(project, run, text) {
    var t = String(text || '').trim().toLowerCase();
    if (!t || !run || !run.design) return null;
    var d = run.design;
    var lists = [
      { kind: 'beam', list: d.beams || [] },
      { kind: 'column', list: d.columns || [] },
      { kind: 'slab', list: d.slabs || [] },
      { kind: 'footing', list: (d.footings && d.footings.footings) || [] }
    ];
    var found = null;
    lists.forEach(function (entry) {
      (entry.list || []).forEach(function (m) {
        if (String(m.id || '').toLowerCase() !== t) return;
        var cand = { kind: entry.kind, id: m.id, floorIndex: m.floorIndex || 0, pass: m.pass };
        if (!found) { found = cand; return; }
        if (found.pass && !cand.pass) found = cand;
        else if (found.pass === cand.pass && cand.floorIndex < found.floorIndex) found = cand;
      });
    });
    return found;
  }

  // ---- Stage 2 — Loads sheet (on the canvas) ----

  // ---- Stage 2 — Failures sheet ----
  // The failing members with a fix proposal each and Accept /
  // Reject — proposals, not decisions. Accept applies the proposal
  // through wbApplyFixById (the modal Fix-it path) and reopens
  // the sheet on the fresh run, so the member visibly leaves the
  // list when the fix works — and stays, honestly, when it does
  // not (deepening B17 does not fix its width problem). Reject
  // records the rejection in the audit trail and dismisses that
  // proposal for this session only — it is not a stored decision
  // and it never blocks the gate. Multi-select applies the fix to
  // every ticked member with a proposal.
  function wbOpenFailuresSheet(project, ctx, active) {
    var cached = wbDesignRun(project);
    var run = cached.run;
    var list = wbFailingList(project, run).filter(function (m) {
      var dk = m.key + ':' + (m.fix ? m.fix.id : 'none');
      return !(wbState.dismissedFixes || {})[dk];
    });
    function bodyHTML() {
      var h = '<p style="margin-top:0"><button type="button" class="a2s-btn a2s-btn-primary" data-fail-rerun>Run analysis</button> ' +
        '<button type="button" class="a2s-btn" data-fail-bulk>Apply fix to selected</button></p>' +
        '<p class="a2s-muted" data-fail-status style="font-size:13px"></p>';
      if (!run) return h + '<div class="a2s-error">The design has not run yet — tap Run analysis to run it.</div>';
      if (!list.length) return h + '<div class="a2s-info"><strong>✓ No failing members.</strong> Every designed member passes on this run.</div>';
      h += '<p style="margin:0 0 12px"><strong>' + list.length + ' failing member' + (list.length === 1 ? '' : 's') + '</strong> — worst first. A fix is a proposal: Accept applies it, Reject records the rejection and dismisses it for this session.</p>';
      list.forEach(function (m) {
        h += '<div class="a2s-stage2-row" data-fail-row="' + esc(m.key) + '">' +
          '<h3>' + esc(m.label) + (m.ratio != null && m.ratio < 99 ? ' · ratio ' + fmtNum(m.ratio, 2) : '') + '</h3>' +
          '<p style="margin:0 0 8px">' + esc(m.why) + '</p>';
        if (m.fix) {
          h += '<p style="margin:0 0 8px"><strong>Proposal:</strong> ' + esc(m.fix.label) + ' — ' + esc(m.fix.detail) + '</p>' +
            '<p style="margin:0"><label><input type="checkbox" data-fail-check="' + esc(m.key) + '"> Select</label> ' +
            '<button type="button" class="a2s-btn a2s-btn-primary" data-fail-accept="' + esc(m.key) + '" data-fix-id="' + esc(m.fix.id) + '">Accept fix</button> ' +
            '<button type="button" class="a2s-btn" data-fail-reject="' + esc(m.key) + '" data-fix-id="' + esc(m.fix.id) + '">Reject</button></p>';
        } else {
          h += '<p style="margin:0">No fix proposal applies to this member — open the full calculation for the Fix-it options.</p>';
        }
        h += '</div>';
      });
      return h;
    }
    wbOpenStage2Sheet({
      title: 'Failing members — fix proposals',
      wide: true,
      bodyHTML: '<div data-fail-body>' + bodyHTML() + '</div>',
      actions: [{ label: 'Close' }],
      onOpen: function (sheet, close) {
        var body = sheet.querySelector('[data-fail-body]');
        function status(text) {
          var el = body.querySelector('[data-fail-status]');
          if (el) el.textContent = text;
        }
        function applyOne(key, fixId, btn, done) {
          if (wbCheckerBlocksEdit(ctx)) { if (done) done(); return; }
          var name = wbEngineerName(project);
          if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); if (done) done(); return; }
          var parts = String(key).split(':');
          var sel = { kind: parts[0], floorIndex: parseInt(parts[1], 10), id: parts.slice(2).join(':') };
          status('Applying fix…');
          if (btn) setBusy(btn, true, 'Applying…');
          setTimeout(function () {
            try {
              var res = wbApplyFixById(project, sel, fixId, name);
              if (res.error) { toast(ctx, res.error); return; }
              toast(ctx, res.applied + ' — design re-run.');
            } finally {
              if (btn) setBusy(btn, false);
              if (done) done();
            }
          }, 60);
        }
        function reopen() {
          close();
          wbOpenFailuresSheet(project, ctx, active);
        }
        var rerunBtn = body.querySelector('[data-fail-rerun]');
        if (rerunBtn) rerunBtn.addEventListener('click', function () { close(); wbRunAnalysis(project, ctx, active, rerunBtn); });
        body.querySelectorAll('[data-fail-accept]').forEach(function (b) {
          b.addEventListener('click', function () {
            applyOne(b.getAttribute('data-fail-accept'), b.getAttribute('data-fix-id'), b, reopen);
          });
        });
        body.querySelectorAll('[data-fail-reject]').forEach(function (b) {
          b.addEventListener('click', function () {
            var key = b.getAttribute('data-fail-reject');
            var fixId = b.getAttribute('data-fix-id');
            var name = wbEngineerName(project);
            wbState.dismissedFixes = wbState.dismissedFixes || {};
            wbState.dismissedFixes[key + ':' + fixId] = true;
            project = wbFreshProject(project);
            wbRecordAudit(project, 'fix', 'Fix proposal rejected for ' + wbMemberLabel(key) + ' (' + fixId + ')' + (name ? ' by ' + name : ''));
            saveProject(project);
            toast(ctx, 'Proposal rejected for ' + wbMemberLabel(key) + ' — recorded, dismissed for this session.');
            reopen();
          });
        });
        var bulkBtn = body.querySelector('[data-fail-bulk]');
        if (bulkBtn) bulkBtn.addEventListener('click', function () {
          var checked = body.querySelectorAll('[data-fail-check]');
          var jobs = [];
          checked.forEach(function (c) {
            if (!c.checked) return;
            var key = c.getAttribute('data-fail-check');
            list.forEach(function (m) { if (m.key === key && m.fix) jobs.push(m); });
          });
          if (!jobs.length) { toast(ctx, 'Tick at least one member with a fix proposal first.'); return; }
          if (wbCheckerBlocksEdit(ctx)) return;
          var name = wbEngineerName(project);
          if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
          status('Applying ' + jobs.length + ' fix' + (jobs.length === 1 ? '' : 'es') + '…');
          setBusy(bulkBtn, true, 'Applying…');
          var i = 0, applied = 0, failed = 0;
          (function next() {
            if (i >= jobs.length) {
              toast(ctx, applied + ' fix' + (applied === 1 ? '' : 'es') + ' applied' + (failed ? ', ' + failed + ' did not apply' : '') + ' — design re-run.');
              setBusy(bulkBtn, false);
              reopen();
              return;
            }
            var m = jobs[i++];
            setTimeout(function () {
              var res = wbApplyFixById(project, { kind: m.kind, floorIndex: m.floorIndex, id: m.id }, m.fix.id, name);
              if (res.error) failed++; else applied++;
              next();
            }, 60);
          })();
        });
      }
    });
  }


  // ---- Stage 2 — Export modal (whole-project downloads) ----
  // The pre-export checklist first, then the five formats as
  // whole-project downloads through the SAME writers the Export
  // page uses (IFC2x3, SAF .xlsx, Prota DXF, BBS CSV) — per-floor
  // scope stays on the Export page, linked from here. Report PDF
  // is what it has always been: the printable Report page, saved
  // as PDF from the browser's print dialog — no HTML file is ever
  // served with a .pdf name.
  function wbRunExportWhole(project, kind, ctx, btn, statusEl) {
    var label = kind === 'ifc' ? 'IFC' : kind === 'saf' ? 'SAF' : kind === 'prota' ? 'Prota DXF' : kind === 'bbs' ? 'BBS CSV' : kind;
    if (statusEl) statusEl.textContent = 'Preparing ' + label + '…';
    if (btn) setBusy(btn, true, 'Preparing…');
    setTimeout(function () {
      try {
        project = wbFreshProject(project);
        var cached = wbDesignRun(project);
        var run = cached.run;
        var layouts = computeLayouts(project);
        var prefs = null;
        try { prefs = normPrefs(project.prefs); } catch (e) { prefs = {}; }
        var base = slug(project.name);
        var name, text;
        if (kind === 'ifc') {
          if (!A2S.ifc || !A2S.ifc.exportIFC) throw new Error('The IFC writer is not loaded.');
          name = base + '-whole.ifc';
          text = A2S.ifc.exportIFC(projectWithResolvedHeights(wbEffectiveProject(project)), layouts, prefs, { design: run ? run.design : null, loads: run ? run.loads : null, floorIndex: null });
          downloadFile(name, text, 'application/octet-stream');
        } else if (kind === 'saf') {
          if (!A2S.saf || !A2S.saf.buildSAF) throw new Error('The SAF writer is not loaded.');
          if (!run) throw new Error('SAF needs the design to run first — open the Report page and check the design error.');
          name = base + '-whole.saf.xlsx';
          var saf = A2S.saf.buildSAF(wbEffectiveProject(project), layouts, run.loads, run.design, { prefs: prefs, floorIndex: null, safVersion: '2.0.0' });
          downloadBytes(name, saf.bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          toast(ctx, 'Downloaded ' + name + ' (SAF 2.0.0, ' + saf.counts.nodes + ' nodes, ' + (saf.counts.columns + saf.counts.beams + saf.counts.trussMembers) + ' curve members, ' + saf.counts.slabs + ' slabs). ' + saf.omitted.length + ' omission(s) listed on the Export page.');
        } else if (kind === 'prota') {
          if (!A2S.dxfexport || !A2S.dxfexport.exportProtaDXF) throw new Error('The DXF writer is not loaded.');
          name = base + '-whole-prota.dxf';
          text = A2S.dxfexport.exportProtaDXF(wbEffectiveProject(project), layouts, prefs, { floorIndex: null });
          downloadFile(name, text, 'application/dxf');
        } else if (kind === 'bbs') {
          if (!A2S.bbs || !A2S.bbs.buildBBS || !A2S.bbs.bbsToCSV) throw new Error('The BBS builder is not loaded.');
          if (!run) throw new Error('The BBS needs the design to run first — open the Report page and check the design error.');
          var wholeBBS = buildBBSForRun(run);
          if (!wholeBBS) throw new Error('The BBS could not be built from this design.');
          name = base + '-whole-bbs.csv';
          downloadFile(name, A2S.bbs.bbsToCSV(wholeBBS, project.name), 'text/csv');
        } else {
          throw new Error('Unknown export "' + kind + '".');
        }
        project.status = 'Exported';
        wbRecordAudit(project, 'export', 'Exported ' + label + ' (whole project) — ' + name);
        saveProject(project);
        if (kind !== 'saf') toast(ctx, 'Downloaded ' + name + '.');
        if (statusEl) statusEl.textContent = 'Downloaded ' + name + '.';
      } catch (e) {
        toast(ctx, 'Export failed: ' + e.message);
        if (statusEl) statusEl.textContent = 'Export failed: ' + e.message;
      }
      if (btn) setBusy(btn, false);
    }, 60);
  }

  /* Worker 7 (landing retouch, 1 Jan 2027, D2) — the landing
     "Preview Export" modal downloads the flagship's real exports
     without leaving the landing page: it opens the flagship as
     the visitor's project (openExampleOnce, views-public.js) and
     hands the stored project id here. Each kind runs through the
     same wbRunExportWhole the Export page uses (fresh project,
     design run, real writers, audit, status) — nothing is
     re-implemented. The kinds are staggered 300ms apart so the
     downloads do not collide; the button stays disabled until the
     last one lands (the inner per-kind call gets no button, so it
     cannot re-enable it early). */
  function exportBundle(projectId, kinds, ctx, btn, statusEl) {
    var project = null;
    try { var s = storeAPI(); project = s && s.getProject ? s.getProject(projectId) : null; } catch (e) { project = null; }
    if (!project) {
      if (statusEl) statusEl.textContent = '';
      if (btn) btn.disabled = false;
      if (ctx && ctx.toast) ctx.toast('Could not open the flagship to export.', 'error');
      return;
    }
    if (!kinds || !kinds.length) {
      if (btn) btn.disabled = false;
      if (ctx && ctx.toast) ctx.toast('Tick at least one format first.');
      return;
    }
    var done = 0;
    kinds.forEach(function (kind, i) {
      setTimeout(function () {
        wbRunExportWhole(project, kind, ctx, null, statusEl);
        done += 1;
        if (done === kinds.length && btn) setTimeout(function () { btn.disabled = false; }, 700);
      }, i * 300);
    });
  }








  // ---- Stage F — keyboard shortcuts ----
  // V select · H pan · W wall · C column · B beams · S slabs ·
  // T stairs · R room · D dimensions · G grid · Esc cancel ·
  // +/− zoom. Bound once on document (a module guard — every route
  // render calls bindWorkbench). Never fires while typing (input /
  // select / textarea / contenteditable), while a modal sheet is
  // open (its own Esc handling owns the keys), or with a modifier
  // held. Every shortcut has a visible on-screen equivalent: the
  // draw tools on the editor toolbar, the layers in the plan
  // toolbar, the pages in the tree/stepper.
  var wbKeysBound = false;
  function wbHandleKey(e) {
    if (!e || !e.key) return;
    // Stage 2 — Ctrl+Z undo / Ctrl+Shift+Z / Ctrl+Y redo. These
    // are the only shortcuts that take a modifier, so they are
    // handled before the modifier early-return below — and never
    // while typing in a field or while a sheet is open.
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      var t2 = e.target;
      if (t2) {
        var tag2 = (t2.tagName || '').toUpperCase();
        if (tag2 === 'INPUT' || tag2 === 'SELECT' || tag2 === 'TEXTAREA' || t2.isContentEditable) return;
      }
      if (wbModalDepth > 0) return;
      var kc2 = wbState.keyCtx;
      if (!kc2 || !kc2.project) return;
      var kk = String(e.key).toLowerCase();
      if (kk === 'z' && !e.shiftKey) { wbUndoRedo(kc2.project, kc2.ctx, kc2.active, -1); return; }
      if ((kk === 'z' && e.shiftKey) || kk === 'y') { wbUndoRedo(kc2.project, kc2.ctx, kc2.active, 1); return; }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    if (t) {
      var tag = (t.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || t.isContentEditable) return;
    }
    if (wbModalDepth > 0) return;
    var kc = wbState.keyCtx;
    if (!kc || !kc.project) return;
    var k = String(e.key);
    var lower = k.toLowerCase();
    if (k === 'Escape') {
      if ((wbState.drawTool || 'select') !== 'select') { wbApplyDrawTool('select', kc.ctx); return; }
      // Stage 3 Item 2 — Escape closes the Properties panel too
      // (and the pop-up, with the selection): one Escape returns
      // the workspace to unselected, panel closed.
      var hadPanel = !!wbState.panelOpen;
      wbState.panelOpen = false;
      wbState.memberPop = null;
      if (wbState.selection || hadPanel) {
        wbState.selection = null;
        // Fix round (defect 9, 1 Jan 2027) — Escape is a
        // deliberate "nothing selected": the editor snapshot must
        // not resurrect the selection on the next return to the
        // editor. (A background tap on an away page is incidental
        // — it happens while panning / orbiting / inspecting —
        // and the snapshot DOES restore that selection; see
        // wbShellOpen. The panel Close does not clear the
        // selection at all, so it needs nothing here.)
        if (wbState.lastEditorState) wbState.lastEditorState.selection = null;
        go(kc.ctx, '#/app/project/' + kc.project.id + '/' + wbRouteFor(kc.active));
      }
      return;
    }
    if (lower === 'v') { wbApplyDrawTool('select', kc.ctx); return; }
    if (lower === 'h') { wbApplyDrawTool('pan', kc.ctx); return; }
    if (lower === 'w' || lower === 'c') {
      if ((wbState.role || 'engineer') === 'checker') {
        if (kc.ctx) toast(kc.ctx, 'Checker is review-only — switch back to Engineer to draw members.');
        return;
      }
      var tool = lower === 'w' ? 'wall' : 'column';
      if (kc.active === 'editor') wbApplyDrawTool(tool, kc.ctx);
      else { wbState.drawTool = tool; go(kc.ctx, '#/app/project/' + kc.project.id + '/editor'); }
      return;
    }
    if (lower === 'b') { go(kc.ctx, '#/app/project/' + kc.project.id + '/beams'); return; }
    if (lower === 's') { go(kc.ctx, '#/app/project/' + kc.project.id + '/slabs'); return; }
    if (lower === 't') { go(kc.ctx, '#/app/project/' + kc.project.id + '/stairs'); return; }
    if (lower === 'r') {
      if (kc.active === 'editor') {
        var layers = wbState.planLayers || {};
        if (!layers.rooms) wbApplyPlanLayer('rooms', null);
        if (kc.ctx) toast(kc.ctx, 'Tap a room on the plan to label it. Unlabelled rooms are dashed.');
      } else {
        go(kc.ctx, '#/app/project/' + kc.project.id + '/editor');
      }
      return;
    }
    if (lower === 'd') {
      if (kc.active === 'editor') wbApplyPlanLayer('dimensions', kc.ctx);
      else if (kc.ctx) toast(kc.ctx, 'Dimensions are a plan layer — open the 2D Plan tab first.');
      return;
    }
    if (lower === 'g') {
      if (kc.active === 'editor') wbApplyGrid(kc.ctx);
      else if (kc.ctx) toast(kc.ctx, 'The grid is a plan layer — open the 2D Plan tab first.');
      return;
    }
    if (k === '+' || k === '=') { wbZoomStep(1.25, kc); return; }
    if (k === '-' || k === '_') { wbZoomStep(1 / 1.25, kc); return; }
  }
  function wbBindRibbonActions(scopeEl, project, active, ctx) {
    if (!scopeEl || !scopeEl.querySelectorAll) return;
    scopeEl.querySelectorAll('[data-wb-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-wb-act');
        // The Worksheet Rule — the editor's canvas actions live in
        // the ribbon now; the editor route registers their handlers
        // in wbState.editorActions each render (same handlers the
        // toolbar used), so a ribbon tab-switch re-render still
        // finds them. Delegates win over the top-level dispatches.
        if (wbState.editorActions && wbState.editorActions[act]) {
          wbState.editorActions[act]();
          return;
        }
        if (act === 'undo') {
          wbUndoRedo(project, ctx, active, -1);
        } else if (act === 'redo') {
          wbUndoRedo(project, ctx, active, 1);
        } else if (act && act.indexOf('roof-truss:') === 0) {
          // The Worksheet Rule — the truss picker lives in the
          // ribbon View tab now; picking re-renders the roof route
          // on the chosen truss.
          wbState.roofTruss = act.slice('roof-truss:'.length);
          go(ctx, '#/app/project/' + project.id + '/roof');
        } else if (act && act.indexOf('view:') === 0) {
          // 31 Dec — the ribbon View tab switches drawings, the
          // same drawings the top row and the tabs switch: 2D Plan
          // (the editor, on the selection's floor), 3D Frame,
          // Footings, Roof Truss. The route render opens the tab.
          var viewRoute = act.slice(5);
          if (viewRoute === 'plan') {
            wbState.pendingFloor = wbState.selection ? (wbState.selection.floorIndex || 0) : (wbState.pendingFloor != null ? wbState.pendingFloor : 0);
            go(ctx, '#/app/project/' + project.id + '/editor');
          } else {
            go(ctx, '#/app/project/' + project.id + '/' + viewRoute);
          }
        } else if (act === 'layer:grid') {
          // 31 Dec — the ribbon View tab toggles the plan grid
          // (the same toggle the panel and the G key drive).
          wbApplyGrid(ctx);
          b.setAttribute('aria-pressed', String(wbState.gridOn !== false));
        } else if (act === 'layer:dimensions') {
          // 31 Dec — the ribbon View tab toggles the Dimensions
          // layer (the same toggle the panel and the D key drive).
          wbApplyPlanLayer('dimensions', ctx);
          b.setAttribute('aria-pressed', String(!!(wbState.planLayers && wbState.planLayers.dimensions)));
        } else if (act === 'close-project') {
          // Project scoping (1 Jan 2027) — the File menu's Close:
          // clears the open record, lands on the Projects list.
          // Close is not delete.
          closeOpenProject(ctx);
        } else if (act === 'loads-inputs') {
          wbState.pendingLoadsView = 'inputs';
          go(ctx, '#/app/project/' + project.id + '/loads');
        } else if (act === 'loads-takedown') {
          wbState.pendingLoadsView = 'takedown';
          go(ctx, '#/app/project/' + project.id + '/loads');
        } else if (act === 'design-conditions') {
          openConditionsModal(project, ctx, active);
        } else if (act === 'storey-stack') {
          // Stage G — the storey stack dock (heights + Add storey).
          openStoreyStackModal(project, ctx, active);
        } else if (act === 'run-analysis') {
          // Stage 2 — run the analysis in the workspace, then open
          // the Failures sheet (or say plainly that it passes).
          wbRunAnalysis(project, ctx, active, b);
        } else if (act === 'failures-sheet') {
          wbOpenFailuresSheet(project, ctx, active);
        } else if (act && act.indexOf('frame-view:') === 0) {
          var fv = wbApplyFrameView(project, active, ctx, act.slice('frame-view:'.length));
          // Toggles report their new state — keep the ribbon
          // button's aria-pressed honest without a re-render.
          if (fv != null) b.setAttribute('aria-pressed', String(fv));
        }
      });
    });
  }
  // Panel buttons: "Show in plan" and "Open full calculation".
  // Bound separately so wbRefreshPanel can rebind a refreshed panel.
  function bindWorkbenchPanel(rootEl, project, active, ctx) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    rootEl.querySelectorAll('[data-wb-show-plan]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (wbState.selection) wbState.pendingFloor = wbState.selection.floorIndex;
        go(ctx, '#/app/project/' + project.id + '/editor');
      });
    });
    // Stage C — "Open full calculation": the panel is the first
    // place a member opens; the modal is the expanded view. The
    // target route consumes pendingMemberModal and opens the modal
    // after it renders (the design route's existing pattern).
    rootEl.querySelectorAll('[data-wb-open-member]').forEach(function (b) {
      b.addEventListener('click', function () {
        var sel = wbState.selection;
        if (!sel) return;
        wbState.pendingMemberModal = (WB_MEMBER_MODAL_KIND[sel.kind] || sel.kind) + ':' + sel.floorIndex + ':' + sel.id;
        wbState.pendingFloor = sel.floorIndex;
        go(ctx, '#/app/project/' + project.id + '/' + (WB_MEMBER_ROUTE[sel.kind] || 'beams'));
      });
    });
    // Stage D — Quick Fix: the one-tap Fix-it shortcut in the
    // properties panel. Bound here (with the other panel buttons)
    // so wbRefreshPanel rebinds it on every panel refresh.
    rootEl.querySelectorAll('[data-wb-quick-fix]').forEach(function (b) {
      b.addEventListener('click', function () {
        wbApplyQuickFix(rootEl, project, active, ctx, b);
      });
    });
    // Stage E — Checker review: Accept / Reject on the selected
    // member. Bound here so wbRefreshPanel rebinds them on every
    // panel refresh, like the Quick Fix above.
    rootEl.querySelectorAll('[data-wb-review-accept]').forEach(function (b) {
      b.addEventListener('click', function () {
        wbApplyCheckerReview(rootEl, project, active, ctx, 'accepted', b);
      });
    });
    rootEl.querySelectorAll('[data-wb-review-reject]').forEach(function (b) {
      b.addEventListener('click', function () {
        wbApplyCheckerReview(rootEl, project, active, ctx, 'rejected', b);
      });
    });
  }
  function bindWorkbench(rootEl, project, active, ctx) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    // Live status-bar fields for the editor / frame routes.
    // Clean pass (1 Jan 2027): the cursor X/Y lives in the corner
    // zoom control ([data-plan-cursor]), not the status bar — the
    // status bar keeps only the Stitch items. The zoom % is the
    // View tool set's [data-plan-zoom] (syncPlanZoom); the status
    // bar carries no zoom span any more, so statusEls.zoom is null
    // and wbSetZoom's element write is a no-op (it still records
    // wbState.zoomPct for the status bar readouts).
    wbState.statusEls = {
      cursor: rootEl.querySelector('[data-plan-cursor]'),
      zoom: rootEl.querySelector('[data-wb-zoom]'),
      save: rootEl.querySelector('[data-wb-save]'),
      cmdMsg: rootEl.querySelector('[data-wb-cmd-msg]')
    };
    // Stage F — the keyboard shortcuts read the current route from
    // here (updated on every render); the document listener itself
    // is bound once, so re-renders never stack handlers.
    wbState.keyCtx = { project: project, active: active, ctx: ctx };
    wbState.wbRootEl = rootEl;
    if (!wbKeysBound && typeof document !== 'undefined' && document.addEventListener) {
      wbKeysBound = true;
      document.addEventListener('keydown', wbHandleKey);
    }
    // Ribbon tabs: client-side only — swap the tool groups, never
    // re-render the page. Stage 3 — the ribbon is collapsed by
    // default (tabs only): clicking a category opens it on that
    // category; clicking the open category again collapses it. The
    // worksheet stays dominant either way. (The Tools toggle that
    // used to do this is removed — §3.11 — a tab click is the
    // only opener now.)
    function setRibbonOpen(open) {
      wbState.ribbonOpen = !!open;
      var rib = rootEl.querySelector('.a2s-ribbon');
      if (rib) { if (open) wbRemoveClass(rib, 'a2s-ribbon-collapsed'); else wbAddClass(rib, 'a2s-ribbon-collapsed'); }
    }
    // Worker 11 (A5/C2/C3/C7 + C9, 1 Jan 2027) — the Steps
    // toggle flips the pipeline strip in place (no re-render):
    // the collapsed class, aria-expanded, and the chevron all
    // follow the same state the shell renders from.
    function setStepsOpen(open) {
      wbState.stepsOpen = !!open;
      var rib = rootEl.querySelector('.a2s-ribbon');
      if (rib) { if (open) wbRemoveClass(rib, 'a2s-steps-collapsed'); else wbAddClass(rib, 'a2s-steps-collapsed'); }
      rootEl.querySelectorAll('[data-wb-steps-toggle]').forEach(function (b) {
        b.setAttribute('aria-expanded', String(!!open));
        var parts = b.children || [];
        var chev = parts[parts.length - 1];
        if (chev) chev.textContent = open ? '▾' : '▸';
      });
    }
    // Frame audit #5 — the status details popover: the metrics
    // the bar no longer crams in, recomputed at click time.
    // Full-scan §3.21/§3.24 — the status-bar Details button is
    // removed (its sheet is queued for removal whole); the bar
    // shows the metrics inline now.
    // Navigation (31 Dec): the top-bar CAD Editor link and the
    // shell back bar return to the workspace with its state, never
    // a bare link that drops the floor.
    rootEl.querySelectorAll('[data-wb-nav-editor]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        if (e && e.preventDefault) e.preventDefault();
        wbGoEditor(project, ctx);
      });
    });
    // Project scoping (1 Jan 2027) — the top-bar close (×),
    // desktop and phone variants: clears the open record and
    // lands on the Projects list. Close is not delete.
    rootEl.querySelectorAll('[data-wb-close-project]').forEach(function (b) {
      b.addEventListener('click', function () { closeOpenProject(ctx); });
    });
    rootEl.querySelectorAll('[data-wb-tab]').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        var tab = tabBtn.getAttribute('data-wb-tab');
        if (!tab) return;
        if (tab === wbState.ribbonTab) { setRibbonOpen(!wbState.ribbonOpen); return; }
        wbState.ribbonTab = tab;
        rootEl.querySelectorAll('[data-wb-tab]').forEach(function (t) {
          t.setAttribute('aria-selected', String(t.getAttribute('data-wb-tab') === tab));
        });
        var tools = rootEl.querySelector('[data-wb-tools]');
        if (tools) {
          tools.innerHTML = wbRibbonToolsHTML(project, tab, active);
          wbBindRibbonActions(tools, project, active, ctx);
        }
        setRibbonOpen(true);
      });
    });
    rootEl.querySelectorAll('[data-wb-steps-toggle]').forEach(function (togBtn) {
      togBtn.addEventListener('click', function () {
        setStepsOpen(!wbState.stepsOpen);
      });
    });
    wbBindRibbonActions(rootEl, project, active, ctx);
    // Clean pass (1 Jan 2027) + full-scan §3.10/§3.18/§3.21 — the
    // header, command line, status bar and worksheet top row have
    // NO hide controls any more (the old "chrome collapse" IIFE
    // lived here): the header is core chrome, the command line
    // stays as one compact row, the FAIL count must never be
    // hideable, and the view/storey tabs are never hidden. The
    // slim expand strips are gone with the buttons.
    // Full-scan §3.20 — the panel member search is removed too
    // (it duplicated the command line's identical member lookup,
    // the owner-mandated finder), so the doPanelMemberSearch IIFE
    // that lived here is gone with the panel search input.
    // Stage E — the Engineer / Checker role toggle: switching
    // roles re-renders the current page, so the properties panel
    // swaps its controls (Quick Fix + editing in Engineer mode,
    // comment + Accept/Reject in Checker mode) at once. Stage 3 —
    // the phone has its own compact segmented control
    // (data-wb-role-m, Eng/Chk) in the mobile top bar; both
    // controls stay in sync through the one setRole.
    function wbSetRole(role) {
      if (!role || role === (wbState.role || 'engineer')) return;
      wbState.role = role;
      rootEl.querySelectorAll('[data-wb-role]').forEach(function (t) {
        var on = t.getAttribute('data-wb-role') === role;
        t.setAttribute('aria-pressed', String(on));
        if (on) wbAddClass(t, 'a2s-role-btn-on'); else wbRemoveClass(t, 'a2s-role-btn-on');
      });
      rootEl.querySelectorAll('[data-wb-role-m]').forEach(function (t) {
        var on = t.getAttribute('data-wb-role-m') === role;
        t.setAttribute('aria-pressed', String(on));
        if (on) wbAddClass(t, 'a2s-role-btn-on'); else wbRemoveClass(t, 'a2s-role-btn-on');
      });
      toast(ctx, role === 'checker' ? 'Checker role — review-only: comment + accept/reject. Editing stays with the Engineer role.' : 'Engineer role — editing controls restored.');
      go(ctx, '#/app/project/' + project.id + '/' + wbRouteFor(active));
    }
    rootEl.querySelectorAll('[data-wb-role]').forEach(function (b) {
      b.addEventListener('click', function () { wbSetRole(b.getAttribute('data-wb-role')); });
    });
    rootEl.querySelectorAll('[data-wb-role-m]').forEach(function (b) {
      b.addEventListener('click', function () { wbSetRole(b.getAttribute('data-wb-role-m')); });
    });
    // Stage 3 — the mobile bottom nav switches the STAGE within
    // the same fixed workspace (never a reload of the worksheet):
    // the member stays selected, the storey stays put
    // (pendingFloor), and the plan pan/zoom survives in
    // wbState.planViews. Route items are plain anchors — the hash
    // navigation proceeds after the pending state is set. Settings
    // opens the Settings (conditions) modal in place, no switch.
    // Any tap also closes the tree drawer on the phone.
    rootEl.querySelectorAll('[data-wb-mnav]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        var treeEl2 = rootEl.querySelector('[data-wb-tree]');
        if (treeEl2) wbRemoveClass(treeEl2, 'a2s-wb-tree-sheet-open');
        if (wbState.selection) {
          wbState.pendingSelection = { kind: wbState.selection.kind, id: wbState.selection.id, floorIndex: wbState.selection.floorIndex };
          if (isFinite(wbState.selection.floorIndex)) wbState.pendingFloor = wbState.selection.floorIndex;
        } else if (wbState.wsActiveTab && wbState.wsActiveTab.indexOf('plan:') === 0) {
          var fi = parseInt(wbState.wsActiveTab.slice(5), 10);
          if (isFinite(fi)) wbState.pendingFloor = fi;
          wbState.pendingSelection = null;
        }
        var mstage = b.getAttribute('data-wb-mnav');
        if (mstage === 'settings') {
          if (e) e.preventDefault();
          openConditionsModal(project, ctx, active);
        } else if (b.getAttribute('href')) {
          // Route items are real links (middle-click / new-tab
          // still work), but the primary tap goes through the app
          // router — the same go() the tree and the ribbon use —
          // so the stage switch is one workspace transition and
          // the harness can observe it.
          if (e) e.preventDefault();
          go(ctx, b.getAttribute('href'));
        }
      });
    });
    // Tree: group expand/collapse, member rows. Full-scan §3.19 —
    // the rail expand button is removed (the top-bar pill is the
    // one tree toggle), so its binding and the "first tap expands
    // the collapsed rail" group-head handler are gone with it:
    // the tree is display:none when closed on desktop, so no
    // group head can be tapped while closed.
    var bodyEl = rootEl.querySelector('.a2s-wb-body');
    var treeEl = rootEl.querySelector('[data-wb-tree]');
    function setTreeOpen(open) {
      wbState.treeOpen = open;
      // Frame audit #5 — the frame route default-opens the tree
      // only until the user has touched it once.
      wbState.treeTouched = true;
      if (bodyEl) { if (open) wbAddClass(bodyEl, 'a2s-wb-tree-open'); else wbRemoveClass(bodyEl, 'a2s-wb-tree-open'); }
      if (treeEl) { if (open) wbAddClass(treeEl, 'a2s-wb-tree-open'); else wbRemoveClass(treeEl, 'a2s-wb-tree-open'); }
    }
    rootEl.querySelectorAll('[data-wb-tree-toggle]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-wb-tree-toggle');
        // The open default is the same rule the tree renders with:
        // groups holding failing members open by default.
        var open = wbTreeGroupOpen(key, b.getAttribute('data-wb-tree-failing') === '1');
        wbState.treeGroups[key] = !open;
        b.setAttribute('aria-expanded', String(!open));
        b.textContent = !open ? '▾' : '▸';
        var kids = rootEl.querySelector('[data-wb-tree-children="' + key + '"]');
        if (kids) { if (!open) kids.removeAttribute('hidden'); else kids.setAttribute('hidden', ''); }
      });
    });
    // Full-scan §3.19 — the tree's Storey stack button and floor
    // name buttons are removed, so their bindings are gone with
    // them (the storey stack opens from the ribbon Model tab; the
    // floor tabs open from the storey switcher).
    // Structure-tree member groups (31 Dec): tapping a group opens
    // the floor's tab and highlights the group on the plan (amber);
    // tapping the highlighted group again clears the highlight.
    // The Roof Truss group opens the roof drawing instead.
    rootEl.querySelectorAll('[data-wb-tree-group]').forEach(function (b) {
      b.addEventListener('click', function () {
        var parts = (b.getAttribute('data-wb-tree-group') || '').split(':');
        var kind = parts[0], fi = parseInt(parts[1], 10);
        if (kind === 'roof') {
          wbOpenWsTab('roof');
          go(ctx, '#/app/project/' + project.id + '/roof');
          return;
        }
        var cur = wbState.highlightGroup;
        if (cur && cur.kind === kind && cur.floorIndex === fi) {
          wbState.highlightGroup = null;
        } else {
          var ids = (b.getAttribute('data-wb-tree-ids') || '').split(',').filter(Boolean).map(function (x) {
            return kind === 'slab' ? parseInt(x, 10) : x;
          });
          wbState.highlightGroup = { kind: kind, floorIndex: fi, ids: ids };
        }
        wbState.pendingFloor = fi;
        wbOpenWsTab('plan:' + fi);
        if (active === 'editor') {
          var curBtn = rootEl.querySelector('[data-floor][aria-selected="true"]');
          var curFi = curBtn ? parseInt(curBtn.getAttribute('data-floor'), 10) : null;
          if (curFi === fi && A2S.routes && A2S.routes['app/project/:id/editor']) {
            // Already on this floor: re-render in place (go() would
            // be a no-op — the hash does not change).
            A2S.routes['app/project/:id/editor'](rootEl, ctx);
            return;
          }
        }
        go(ctx, '#/app/project/' + project.id + '/editor');
      });
    });
    rootEl.querySelectorAll('[data-wb-member]').forEach(function (b) {
      b.addEventListener('click', function () {
        // Stage C: a tree tap selects the member into the
        // properties panel (the Stage A pattern) — the modal is
        // one tap further, from the panel's "Open full calculation".
        var parts = (b.getAttribute('data-wb-member') || '').split(':');
        var kind = parts[0], fi = parseInt(parts[1], 10), id = parts.slice(2).join(':');
        wbState.selection = { kind: kind, floorIndex: fi, id: id, projectId: project.id };
        wbState.pendingFloor = fi;
        // The member's floor plan tab opens with the member.
        wbOpenWsTab('plan:' + fi);
        go(ctx, '#/app/project/' + project.id + '/' + (WB_MEMBER_ROUTE[kind] || 'beams'));
      });
    });
    // Tree pill (top bar): on desktop it toggles the tree open /
    // collapsed (the rail is always there); on the phone the tree
    // is a left slide-in drawer.
    rootEl.querySelectorAll('[data-wb-tree-pill]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!treeEl) return;
        var vw0 = (typeof window !== 'undefined' && window.innerWidth) || 10000;
        if (vw0 > 899) { setTreeOpen(!wbState.treeOpen); return; }
        if (wbHasClass(treeEl, 'a2s-wb-tree-sheet-open')) wbRemoveClass(treeEl, 'a2s-wb-tree-sheet-open');
        else {
          wbAddClass(treeEl, 'a2s-wb-tree-sheet-open');
          // Stage H — the Stage A rule, enforced (it was only a
          // comment until now): the tree sheet and the properties
          // sheet never open at once on a narrow viewport. Both
          // are fixed bottom sheets and the tree sits above the
          // panel (z 9991 vs 9990), so a panel left open under the
          // tree would be unreachable. Opening the tree docks the
          // panel; the Properties FAB brings it back (and closes
          // the tree — see showPanel below).
          var vw = (typeof window !== 'undefined' && window.innerWidth) || 10000;
          if (vw <= 899) hidePanel();
        }
      });
    });
    // Phone (31 Dec): the tree is a left slide-in drawer — tapping
    // the worksheet outside it closes it.
    var wbCentreEl = rootEl.querySelector('.a2s-wb-centre');
    if (wbCentreEl) wbCentreEl.addEventListener('click', function () {
      var vw = (typeof window !== 'undefined' && window.innerWidth) || 10000;
      if (vw <= 899 && treeEl && wbHasClass(treeEl, 'a2s-wb-tree-sheet-open')) wbRemoveClass(treeEl, 'a2s-wb-tree-sheet-open');
    });
    // Drawing tabs (31 Dec): switch drawings, close a tab. The
    // tab bar is the persistent record of what is open; the top
    // row is the quick switcher — both stay in sync through the
    // route render, which opens its own tab.
    rootEl.querySelectorAll('[data-ws-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-ws-tab');
        if (!key || key === wbState.wsActiveTab) return;
        wbWsTabGo(key, rootEl, project, ctx, active);
      });
    });
    rootEl.querySelectorAll('[data-ws-tab-close]').forEach(function (b) {
      b.addEventListener('click', function () {
        wbCloseWsTab(b.getAttribute('data-ws-tab-close'), rootEl, project, ctx, active);
      });
    });
    // Fix round W5 (defect 7) — the open-drawings strip scrolls
    // horizontally (up to 6 tabs ≈ 550px+), so on a phone the ACTIVE
    // tab could sit off the right edge, invisible behind an
    // invisible scrollbar. Scroll it into view on every render
    // (nearest in both directions: the strip scrolls, the page does
    // not). The same for the active storey tab in the worksheet
    // top row. Reachable = the active tab is always visible, and
    // the strip stays scrollable for the rest.
    (function wbScrollActiveTabsIntoView() {
      function scrollEl(el) {
        if (!el || typeof el.scrollIntoView !== 'function') return;
        try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { try { el.scrollIntoView(); } catch (e2) {} }
      }
      if (wbState.wsActiveTab) scrollEl(rootEl.querySelector('[data-ws-tab="' + wbState.wsActiveTab + '"]'));
      var storeysEl = rootEl.querySelector('.a2s-ws-storeys');
      if (storeysEl) scrollEl(storeysEl.querySelector('[aria-selected="true"]'));
    })();
    // Properties panel: close / reopen, drag to expand (phone sheet).
    var panelEl = rootEl.querySelector('[data-wb-panel]');
    var fabEl = rootEl.querySelector('[data-wb-panel-open]');
    function hidePanel() {
      // Stage 3 Item 2 — closing clears the explicit open, so a
      // re-render does not bring the panel back with it.
      wbState.panelOpen = false;
      if (panelEl) { wbRemoveClass(panelEl, 'a2s-wb-panel-open'); panelEl.style.display = 'none'; }
      if (fabEl) fabEl.style.display = 'inline-flex';
    }
    function showPanel() {
      // Reopening clears a collapse too (the FAB is the reopen
      // control for both Close and Collapse).
      wbState.panelCollapsed = false;
      // Stage 3 Item 2 — opening is explicit: the re-render keeps
      // it open until Close / Collapse.
      wbState.panelOpen = true;
      var wb0 = rootEl.querySelector('.a2s-wb');
      if (wb0) wbRemoveClass(wb0, 'a2s-wb-panel-collapsed');
      if (panelEl) { panelEl.style.display = ''; wbAddClass(panelEl, 'a2s-wb-panel-open'); }
      if (fabEl) fabEl.style.display = 'none';
      // Stage H — the other half of the tree/panel rule (see the
      // tree pill above): reopening the panel closes the tree
      // sheet, so the two bottom sheets never overlap.
      var vw = (typeof window !== 'undefined' && window.innerWidth) || 10000;
      if (vw <= 899 && treeEl) wbRemoveClass(treeEl, 'a2s-wb-tree-sheet-open');
    }
    rootEl.querySelectorAll('[data-wb-panel-close]').forEach(function (b) {
      b.addEventListener('click', hidePanel);
    });
    // Full-scan §3.20/§3.22 — the panel Collapse button, the rail
    // collapse button and the worksheet-top-row rail-expand button
    // are removed (one way to dismiss the panel — Close + FAB —
    // and the 48px rail is never hidden), so their bindings are
    // gone with them. The panelCollapsed / railCollapsed flags stay
    // false and their classes never apply.
    if (fabEl) fabEl.addEventListener('click', showPanel);
    var dragEl = rootEl.querySelector('[data-wb-panel-drag]');
    if (dragEl) dragEl.addEventListener('pointerdown', function (e) {
      var vw = (typeof window !== 'undefined' && window.innerWidth) || 10000;
      if (vw > 899 || !panelEl || !e) return;
      var startY = e.clientY;
      var startH = 0;
      try { startH = panelEl.getBoundingClientRect ? panelEl.getBoundingClientRect().height : 0; } catch (err) { startH = 0; }
      var vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
      function onMove(ev) {
        if (!ev) return;
        var h = startH + (startY - ev.clientY);
        h = Math.max(vh * 0.25, Math.min(vh * 0.92, h));
        panelEl.style.maxHeight = Math.round(h) + 'px';
      }
      function onUp(ev) {
        if (dragEl.removeEventListener) {
          try { dragEl.removeEventListener('pointermove', onMove); dragEl.removeEventListener('pointerup', onUp); } catch (err) { /* already gone */ }
        }
        var h = 0;
        try { h = panelEl.getBoundingClientRect ? panelEl.getBoundingClientRect().height : 0; } catch (err) { h = 0; }
        panelEl.style.maxHeight = '';
        if (h < vh * 0.35) { hidePanel(); return; }
        if (h > vh * 0.7) wbAddClass(panelEl, 'a2s-wb-panel-tall');
        else wbRemoveClass(panelEl, 'a2s-wb-panel-tall');
      }
      try { if (dragEl.setPointerCapture && e.pointerId != null) dragEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      dragEl.addEventListener('pointermove', onMove);
      dragEl.addEventListener('pointerup', onUp);
    });
    // Panel buttons (Show in plan / Open full calculation /
    // Design conditions…).
    bindWorkbenchPanel(rootEl, project, active, ctx);
    // Stage 3 Item 2 — the member pop-up's own buttons (Close /
    // Full detail); "Open full calculation" is bound above by
    // bindWorkbenchPanel (data-wb-open-member). Worker 7 (A4/H3):
    // the pop-up's Cancel / Apply buttons are gone with the edit
    // form, so only Close / Full detail / Label bind here now.
    wbBindMemberPop(rootEl, project, active, ctx);
    // Command line: Enter or the Run button.
    var cmdInput = rootEl.querySelector('[data-wb-cmd-input]');
    function runCmd() {
      if (!cmdInput) return;
      var res = wbRunCommand(cmdInput.value, project, active, ctx);
      if (res.msg) wbSetCmdMsg(res.msg, res.ok ? 'ok' : 'err');
      else wbSetCmdMsg('', '');
    }
    if (cmdInput) cmdInput.addEventListener('keydown', function (e) {
      if (e && e.key === 'Enter') {
        if (e.preventDefault) e.preventDefault();
        runCmd();
      }
    });
    rootEl.querySelectorAll('[data-wb-cmd-run]').forEach(function (b) {
      b.addEventListener('click', runCmd);
    });
    // Project scoping (1 Jan 2027) — the bare #/app/project-settings
    // route lands on the editor with this flag set: open the
    // project settings (conditions) modal over the workspace, once.
    // A modal failure never breaks the shell (the editor is still
    // the project the user asked for).
    if (wbState.openConditionsOnLoad) {
      wbState.openConditionsOnLoad = false;
      try { openConditionsModal(project, ctx, active); } catch (e) { /* settings stay one tap away on the bottom nav */ }
    }
  }

  /* ---------- shared chrome ----------
   * projectTabs (the 13-pill row) is RETIRED in Stage A — the
   * workbench tree (wbTreeHTML) replaces it, and the stepper lives
   * in the shell (wbShellOpen). The function is deleted, not kept
   * for compatibility: every project route goes through the shell. */

  /* ---------- project scoping (1 Jan 2027) ----------
   * Exactly one "open project", recorded in the store. Set ONLY by
   * an explicit open (see the header note); read here so every
   * working route resolves to the open project or to nothing.
   * A stale record (deleted project, or a built-in template id)
   * clears itself and reads as no open project. */
  function getOpenProjectId() {
    try {
      var s = storeAPI();
      if (s && s.getOpenProjectId) return s.getOpenProjectId();
    } catch (e) { /* no store: no open project */ }
    return null;
  }

  function getOpenProject() {
    var id = getOpenProjectId();
    if (!id) return null;
    var p = null;
    try { p = storeAPI().getProject(id); } catch (e) { p = null; }
    if (!p || p.builtin) {
      try { var s = storeAPI(); if (s && s.clearOpenProjectId) s.clearOpenProjectId(); } catch (e2) { /* record stays stale; still reads as none */ }
      return null;
    }
    return p;
  }

  function setOpenProjectId(id) {
    try {
      var s = storeAPI();
      if (s && s.setOpenProjectId) s.setOpenProjectId(id);
    } catch (e) { /* the record is best-effort; the route still renders */ }
  }

  function clearOpenProjectId() {
    try {
      var s = storeAPI();
      if (s && s.clearOpenProjectId) s.clearOpenProjectId();
    } catch (e) { /* nothing to clear */ }
  }

  // Explicit close: clear the record and land on the Projects
  // list. No confirmation — closing is reversible (re-open the
  // project). Close is NOT delete: the project and all its data
  // stay in the list.
  function closeOpenProject(ctx) {
    clearOpenProjectId();
    toast(ctx, 'Project closed.');
    go(ctx, '#/app');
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
    // copy, and the route continues on the copy. If a copy already
    // exists, the existing copy opens instead (openExampleOnce).
    if (project.builtin) {
      try {
        var opened = openExampleOnce(project.id);
        if (opened && opened.id) {
          if (opened.existing) toast(ctx, 'Already open — opened your existing copy.');
          go(ctx, '#/app/project/' + opened.id + '/' + (routeSuffix || 'editor'));
          return null;
        }
      } catch (e) { /* fall through: show the template read-only below */ }
      toast(ctx, 'This is a built-in example — open a copy from My projects to edit it.');
    }
    // Explicit open: a direct navigation to this project's route
    // (card tap, example open, wizard/import finish, pasted link)
    // makes it the open project, so it is restored on reload and
    // the working routes keep showing ITS data until it is closed.
    setOpenProjectId(project.id);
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
    copy.sourceExampleId = sample.id;
    return copy;
  }

  /* ---------- examples: dedupe + stale-name migration ----------
   * Dashboard bug (owner, 31 Dec 2026): listProjects() returns user
   * projects CONCATENATED with every built-in example, so the
   * built-in flagship appeared as a card beside his own copy of it
   * — the same building shown twice. And a copy cloned before the
   * 30 Dec rename still carries the stale name "3-Storey Apartment
   * Block with Ground-Floor Parking" in storage. Two fixes, both
   * here in views-app (store.js is untouched):
   *  (a) openExampleOnce(): opening an example that already has a
   *      user copy returns the EXISTING copy (renaming it to the
   *      example's current name and stamping sourceExampleId) instead
   *      of creating another identical copy. A fresh copy is stamped
   *      sourceExampleId and named from the example record, so the
   *      "3-Storey" string is never reachable from the example id.
   *  (b) migrateStaleExampleNames(): a one-time, idempotent pass
   *      over stored user projects, run when the dashboard loads,
   *      that renames a stored stale flagship name to the current
   *      name and stamps the source example id. Nothing is deleted.
   * The legacy match (name + floor count + ground-floor wall count)
   * only fires for copies made before sourceExampleId existed. */
  var STALE_FLAGSHIP_NAME = '3-Storey Apartment Block with Ground-Floor Parking';

  function exampleFingerprintMatches(p, ex) {
    if (!p || !ex) return false;
    if ((p.storeys || []).length !== (ex.storeys || []).length) return false;
    var pw = ((p.storeys[0] || {}).walls || []).length;
    var ew = ((ex.storeys[0] || {}).walls || []).length;
    return pw === ew && pw > 0;
  }

  function findExistingExampleCopy(store, ex) {
    if (!store || !store.listProjects || !ex) return null;
    var list = [];
    try { list = store.listProjects() || []; } catch (e) { return null; }
    var found = null;
    list.forEach(function (p) {
      if (!p || p.builtin) return;
      if (p.sourceExampleId === ex.id) { found = p; return; }
      if (!found && (p.name === ex.name || p.name === STALE_FLAGSHIP_NAME) && exampleFingerprintMatches(p, ex)) found = p;
    });
    return found;
  }

  function openExampleOnce(id) {
    var store = storeAPI();
    var ex = findSample(id);
    if (!ex) return null;
    var existing = findExistingExampleCopy(store, ex);
    if (existing) {
      var changed = false;
      if (existing.name !== ex.name) { existing.name = ex.name; changed = true; }
      if (existing.sourceExampleId !== id) { existing.sourceExampleId = id; changed = true; }
      if (changed) { try { store.saveProject(existing); } catch (e) { /* name stays stale in storage; display still corrects below */ } }
      return { id: existing.id, existing: true };
    }
    var newId = null;
    try { newId = store.openExample ? store.openExample(id) : null; } catch (e) { newId = null; }
    if (!newId) return null;
    try {
      var cp = store.getProject ? store.getProject(newId) : null;
      if (cp) {
        cp.sourceExampleId = id;
        if (cp.name !== ex.name) cp.name = ex.name;
        // Stage E — a real event: the copy was just opened.
        wbRecordAudit(cp, 'import', 'Opened a copy of \u201c' + ex.name + '\u201d');
        store.saveProject(cp);
      }
    } catch (e) { /* copy exists; stamping is best-effort */ }
    return { id: newId, existing: false };
  }

  function migrateStaleExampleNames() {
    var store = storeAPI();
    if (!store.listProjects || !store.saveProject) return 0;
    var list = [];
    try { list = store.listProjects() || []; } catch (e) { return 0; }
    var fixed = 0;
    list.forEach(function (p) {
      if (!p || p.builtin) return;
      var ex = null;
      if (p.sourceExampleId) ex = findSample(p.sourceExampleId);
      if (!ex) {
        getSamples().forEach(function (s) {
          if (!ex && (p.name === s.name || p.name === STALE_FLAGSHIP_NAME) && exampleFingerprintMatches(p, s)) ex = s;
        });
      }
      if (!ex) return;
      var changed = false;
      if (p.name !== ex.name && (p.name === STALE_FLAGSHIP_NAME || p.sourceExampleId === ex.id)) { p.name = ex.name; changed = true; }
      if (p.sourceExampleId !== ex.id) { p.sourceExampleId = ex.id; changed = true; }
      if (changed) {
        try { store.saveProject(p); fixed++; } catch (e) { /* leave it; the dashboard still separates it */ }
      }
    });
    return fixed;
  }

  // Full flagship migration (1 Jan 2027, owner decision ~21:55
  // WAT — "do the migration"): a one-time, idempotent pass over
  // EVERY stored flagship copy that refreshes rooms + roomLabels
  // + walls from the live example and clears ONLY the
  // moved-column override for C40 (restoring it to (20.7, 11.05)).
  // C40 itself is never deleted. Runs on the dashboard load, next
  // to migrateStaleExampleNames. It never throws: any failure
  // leaves the stored copy untouched and the dashboard still
  // loads. Before writing, each pre-migration copy is backed up
  // under arch2struct.v1.projects.backup-<id> — once per id; an
  // existing backup is never overwritten, so the migration can be
  // undone by hand. Refusals (hand labels, per-room load
  // overrides, a non-flagship copy) are reports, not crashes: the
  // copy is left exactly as it was. The module itself
  // (js/migrate-flagship-full.js) is pure — no storage, no DOM.
  // SCOPE (2 Jan 2027, fix round 3, Worker 2 — GENERAL
  // MIGRATION): the 1 Jan wiring read ONE hardcoded id
  // (p-mybfeh5v-eguj01) with store.getProject(). The 2 Jan ~00:49
  // live re-check proved that copy does not exist in the browser
  // Chief uses — the copy he uses is p-mydlhhud-4a0ibk, never
  // migrated. The runner now lists every stored project and
  // migrates EVERY matching copy (mig.findTargets: same example
  // id / same flagship content signature / old data shape), one
  // backup per id, and returns a summary naming the migrated,
  // already-current and refused ids — so a refused copy is named,
  // never silently skipped. The dashboard and the route
  // dispatcher both call it; the return value is a report only.
  function migrateFlagshipStoredCopy() {
    try {
      var store = storeAPI();
      var mig = (typeof window !== 'undefined' && window.A2S && window.A2S.migrateFlagship) || null;
      if (!mig || !mig.findTargets || !store.listProjects || !store.saveProject) return null;
      var ex = findSample('apartment-3storey');
      if (!ex) return null;
      var list = [];
      try { list = store.listProjects() || []; } catch (e) { return null; }
      var targets = [];
      try { targets = mig.findTargets(list, ex) || []; } catch (e) { return null; }
      var summary = { migrated: [], alreadyCurrent: [], refused: [] };
      targets.forEach(function (t) {
        var stored = t && t.project;
        if (!stored || stored.builtin) return;
        var dry = null;
        try { dry = mig.dryRun(stored, ex); } catch (e) {
          summary.refused.push({ id: stored.id, blocked: ['dry run failed: ' + (e && e.message ? e.message : 'unknown error')] });
          return;
        }
        if (!dry || (dry.blocked && dry.blocked.length)) {
          summary.refused.push({ id: stored.id, blocked: (dry && dry.blocked) ? dry.blocked.slice() : ['dry run failed'] });
          return;
        }
        if (dry.alreadyCurrent) { summary.alreadyCurrent.push(stored.id); return; }
        // Backup FIRST, once per id: the pre-migration copy under
        // its own key. An existing backup is never overwritten —
        // it is the original. If the backup cannot be written, do
        // NOT migrate that copy.
        try {
          var bkey = mig.backupKeyFor(stored.id);
          if (!window.localStorage || window.localStorage.getItem(bkey) === null) {
            window.localStorage.setItem(bkey, JSON.stringify(stored));
          }
        } catch (e) {
          summary.refused.push({ id: stored.id, blocked: ['backup failed: ' + (e && e.message ? e.message : 'unknown error')] });
          return;
        }
        var res = null;
        try { res = mig.migrate(stored, ex, {}); } catch (e) { return; }
        if (!res || !res.changed || !res.project) return;
        try { store.saveProject(res.project); } catch (e) { return; }
        summary.migrated.push(stored.id);
      });
      return summary;
    } catch (e) { return null; }
  }

  // Worker 2b (deep-link fix, 1 Jan 2027): expose the runner on
  // A2S so the central route dispatcher (js/app.js route()) can
  // run the migration on ANY app route. The dashboard-only wiring
  // never ran on a direct deep-link into the Editor, Frame or
  // Report — those routes bypass the dashboard — so the Editor
  // showed the un-migrated copy (rooms 'Unlabelled', stray C40,
  // 87 beams). Plain function reference: no storage or DOM access
  // at assignment time. The dashboard call stays (the second run
  // is a no-op via the migration's alreadyCurrent guard).
  A2S.runFlagshipMigration = migrateFlagshipStoredCopy;

  /* ---------- Dashboard ---------- */
  A2S.routes['app'] = function (rootEl, ctx) {
    injectStyle();
    var projects = [];
    var loadError = '';
    try { projects = storeAPI().listProjects() || []; } catch (e) { loadError = 'Could not load your projects: ' + e.message; }

    // Stale-name migration (31 Dec 2026): a stored copy cloned
    // before the 30 Dec flagship rename still carries "3-Storey…"
    // in storage — rename it to the example's current name now.
    // Nothing is deleted; the pass is idempotent. The full
    // flagship migration (1 Jan 2027, generalised 2 Jan 2027 to
    // EVERY matching stored copy — the copy Chief uses is
    // p-mydlhhud-4a0ibk, not the old single id) runs right after
    // it, once per copy: rooms + walls + the moved-C40 override
    // on each stored flagship copy, with a backup first. Either
    // pass failing leaves the first project read in place.
    try { migrateStaleExampleNames(); migrateFlagshipStoredCopy(); projects = storeAPI().listProjects() || []; } catch (e) { /* keep the first read */ }
    // Dashboard sections (31 Dec 2026): user projects and built-in
    // examples are SEPARATE lists. The old single grid rendered the
    // built-in flagship beside the owner's own copy of it, so the
    // same building appeared twice and read as a duplicate project.
    var userProjects = projects.filter(function (p) { return !p.builtin; });
    var exampleProjects = projects.filter(function (p) { return !!p.builtin; });
    // Project scoping (1 Jan 2027): the open project's card shows
    // its Current state and a Close action. Going to the Projects
    // list does NOT close anything — the record is untouched here.
    var openId = getOpenProjectId();

    function projectCardHTML(p) {
      var date = p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '';
      var isBuiltin = !!p.builtin;
      var card = '<article class="a2s-card" data-project="' + esc(p.id) + '">' +
        '<svg class="a2s-thumb" data-thumb="' + esc(p.id) + '" height="160" aria-label="Plan thumbnail for ' + esc(p.name) + '"></svg>' +
        '<h2 style="margin:12px 0 4px;font-size:18px">' + esc(p.name) + '</h2>' +
        '<p class="a2s-muted" style="margin:0 0 8px">' + esc(date) + ' · ' + esc(storeyLabel(p)) + (isBuiltin ? ' · Example template' : '') + '</p>' +
        // Stage 3 Item 4 — the mobile dashboard card's figures line:
        // real layout counts (columns · beams, summed over all
        // floors) and the ground-floor extents. Computed live;
        // omitted when the layout cannot be generated — never
        // typed, never Stitch's static numbers.
        (function () {
          try {
            var lays = computeLayouts(p);
            var cols = 0, beams = 0;
            (lays || []).forEach(function (lay) {
              cols += (lay && lay.columns ? lay.columns.length : 0);
              beams += (lay && lay.beams ? lay.beams.length : 0);
            });
            var ext = wbProjectExtents(p);
            var t = '';
            if (cols || beams) t = cols + ' cols · ' + beams + ' beams';
            if (ext) t += (t ? ' · ' : '') + ext.w + ' × ' + ext.d + ' m';
            return t ? '<p class="a2s-m-card-counts" style="margin:0 0 8px">' + esc(t) + '</p>' : '';
          } catch (e) { return ''; }
        })() +
        '<p style="margin:0 0 12px"><span class="a2s-badge a2s-badge-' + esc(p.status || 'Draft') + '">' + esc(p.status || 'Draft') + '</span>' + ((!isBuiltin && p.id === openId) ? ' <span class="a2s-badge" style="background:#E6EEF5;color:#00497F">Current</span>' : '') + '</p>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px">';
      if (isBuiltin) {
        card += '<button type="button" class="a2s-btn a2s-btn-primary" data-act="open-sample" data-id="' + esc(p.id) + '">Open a copy</button>';
        // Full-scan §3.6 — the example card's "Frame view" button
        // is removed (two near-identical buttons; "Open a copy"
        // is the one). The frame is one tap away inside the copy.
      } else {
        card += '<a class="a2s-btn a2s-btn-primary" href="#/app/project/' + esc(p.id) + '/editor">Open editor</a>' +
          '<a class="a2s-btn" href="#/app/project/' + esc(p.id) + '/frame">Frame view</a>' +
          '<button type="button" class="a2s-btn" data-act="delete" data-id="' + esc(p.id) + '">Delete</button>' +
          // Project scoping (1 Jan 2027): Close is shown ONLY on
          // the open project's card, and it only clears the open
          // record — the project stays, with all its data.
          (p.id === openId ? '<button type="button" class="a2s-btn" data-act="close-project" data-id="' + esc(p.id) + '">Close</button>' : '');
      }
      return card + '</div></article>';
    }

    var html = '<div class="a2s-wrap">' +
      // Stage 3 Item 4 — the Stitch mobile dashboard header (logo +
      // "Projects" + the project search). The logo is a span, not
      // a link — it is not a way home (the bottom nav has Home).
      // Full-scan §3.6 — the mobile Import + "+ New" actions are
      // removed (duplicates of the desktop row, one tap away in
      // the bottom nav). The desktop top row below is hidden at
      // phone width (CSS); the search filters the cards by name
      // in the DOM, live.
      '<div class="a2s-m-head"><span class="a2s-m-head-logo"><span class="material-symbols-outlined" aria-hidden="true">architecture</span><span>Projects</span></span></div>' +
      '<label class="a2s-m-search"><span class="material-symbols-outlined" aria-hidden="true">search</span><input type="search" data-m-dash-search placeholder="Search projects" aria-label="Search projects"></label>' +
      '<div class="a2s-m-dash-top" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">' +
      '<h1 style="margin:0">My projects</h1>' +
      // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
      // dashboard header carries a "Local Saved" badge (laptop_mac):
      // honest here — projects live in this browser's localStorage,
      // there is no account and no cloud sync.
      '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><span class="a2s-muted" style="display:inline-flex;align-items:center;gap:4px;font-size:13px"><span class="material-symbols-outlined" aria-hidden="true" style="font-size:18px">laptop_mac</span>Local Saved</span><a class="a2s-btn" href="#/app/import">Import from ProtaStructure</a><a class="a2s-btn a2s-btn-primary" href="#/app/new">+ New project</a></div></div>';
    if (loadError) html += '<div class="a2s-error">' + esc(loadError) + '</div>';
    if (!userProjects.length) {
      html += '<div class="a2s-info">No projects yet. Start a new project from a DXF plan, or open a sample below.</div>';
    }
    html += '<div class="a2s-project-grid" style="margin-top:16px">' +
      // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
      // dashboard's "Upload a DXF / DWG plan" card: the upload entry
      // beside the project cards (same destination as "+ New
      // project" — the wizard — not a second upload flow).
      '<a class="a2s-card" href="#/app/new" style="display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:8px;text-decoration:none;color:inherit;min-height:160px"><span class="material-symbols-outlined" aria-hidden="true" style="color:#93000B">upload_file</span><strong style="font-size:18px">Upload a DXF / DWG plan</strong><span class="a2s-muted">Start a new structural framing project</span></a>';
    userProjects.forEach(function (p) { html += projectCardHTML(p); });
    html += '</div>' +
      // Full-scan §3.6 — "Shared with you" and "Recent activity"
      // are removed (a feature that does not exist; a feed
      // duplicating the audit page). The audit trail is the one
      // activity record, linked from each project card's route.
      '<h2 style="margin-top:24px">Examples</h2>' +
      '<p class="a2s-muted">Templates — opening one creates your own copy to edit. They are not your projects, and they never change when you edit a copy.</p>' +
      '<div class="a2s-project-grid" style="margin-top:16px">';
    exampleProjects.forEach(function (p) { html += projectCardHTML(p); });
    html += '</div>' +
      // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
      // dashboard's ACTIVE DEFAULTS card, from the REAL saved
      // defaults (getSavedPrefs, with the BS 8110 standards as
      // fallback). Two Stitch lines are deliberately NOT copied:
      // "Soil Bearing 150 kN/m²" — bearing pressure has NO saved
      // default on this site (it is a required per-project input,
      // never invented) — and "Edit Defaults →": it would link to
      // #/app/settings, which has no in-app link by owner decision
      // (H7, BLOCKED). The values shown are the defaults new
      // projects and the editor pre-fill from.
      (function () {
        var dp = null;
        try { dp = getSavedPrefs(); } catch (e) { dp = null; }
        dp = dp || {};
        var col = dp.colSize || STANDARDS.colSize, beam = dp.beamSize || STANDARDS.beamSize;
        return '<h2 style="margin-top:24px">Active defaults</h2>' +
          '<div class="a2s-card"><dl class="a2s-kv">' +
          '<div><dt>Design Code</dt><dd>BS 8110-1:1997</dd></div>' +
          '<div><dt>Default Column</dt><dd>' + esc(String(col[0])) + ' × ' + esc(String(col[1])) + ' mm</dd></div>' +
          '<div><dt>Default Beam</dt><dd>' + esc(String(beam[0])) + ' × ' + esc(String(beam[1])) + ' mm</dd></div>' +
          '<div><dt>Max Span</dt><dd>' + esc(fmtNum(dp.maxSpan != null ? dp.maxSpan : STANDARDS.maxSpan, 1)) + ' m</dd></div>' +
          '<div><dt>Min Span</dt><dd>' + esc(fmtNum(dp.minSpan != null ? dp.minSpan : STANDARDS.minSpan, 1)) + ' m</dd></div>' +
          '</dl><p class="a2s-muted" style="margin:8px 0 0">These pre-fill New Project and the editor. Soil bearing has no saved default — it is entered per project, never assumed.</p></div>';
      })() +
      '</div>';
    // Stage 3 Item 4 — the mobile bottom nav (Projects active).
    html += wbPublicMnavHTML('projects');
    rootEl.innerHTML = html;
    wbBindPublicMnav(rootEl, ctx);
    // The mobile search filters the rendered cards by name, live.
    var mSearch = rootEl.querySelector('[data-m-dash-search]');
    if (mSearch) {
      mSearch.addEventListener('input', function () {
        var q = String(mSearch.value || '').trim().toLowerCase();
        rootEl.querySelectorAll('[data-project]').forEach(function (card) {
          var name = '';
          var h = card.querySelector('h2');
          if (h) name = String(h.textContent || '').toLowerCase();
          card.style.display = (!q || name.indexOf(q) !== -1) ? '' : 'none';
        });
      });
    }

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
    rootEl.querySelectorAll('[data-act="close-project"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        // Project scoping (1 Jan 2027): closing from the card
        // clears the open record only — the project stays in the
        // list with all its data, and the user stays on the
        // Projects list (they are already there).
        clearOpenProjectId();
        toast(ctx, 'Project closed.');
        A2S.routes['app'](rootEl, ctx);
      });
    });
    rootEl.querySelectorAll('[data-act="open-sample"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-id');
        var opened = null;
        try { opened = openExampleOnce(id); } catch (e) { opened = null; }
        if (!opened) {
          // Fallback: clone the sample directly.
          var s = findSample(id);
          if (!s) { toast(ctx, 'Sample not found.'); return; }
          var copy = createUserCopy(s);
          // Stage E — a real event: the copy was just opened.
          wbRecordAudit(copy, 'import', 'Opened a copy of \u201c' + s.name + '\u201d');
          try { storeAPI().saveProject(copy); opened = { id: copy.id, existing: false }; } catch (e) { toast(ctx, 'Could not open the sample: ' + e.message); return; }
        }
        toast(ctx, opened.existing ? 'Already open — opened your existing copy.' : 'Opened a copy — you can edit it freely.');
        go(ctx, '#/app/project/' + opened.id + '/editor');
      });
    });
    // Full-scan §3.6 — the example card's "Frame view" button is
    // removed with its handler (the button above is the one way
    // to open a sample); its handler opened the frame of the
    // same copy.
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
    if (/\bstair/.test(t)) return 'Stairwell';
    if (/corridor|passage/.test(t)) return 'Corridor';
    if (/\bstore\b/.test(t)) return 'Store';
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
  // `extra.rooms` (optional) carries rooms already derived from the
  // same walls + texts — the labelling step derives them once at
  // upload time, and the built floor must use THOSE rooms (same
  // indices) so a label picked on the preview lands on the same
  // room in the project.
  function buildFloorFromWalls(walls, texts, idx, extra) {
    if (!walls.length) throw new Error('No walls found for ' + floorName(idx) + '. Pick the layers that hold the wall lines.');
    var rooms = (extra && Array.isArray(extra.rooms) && extra.rooms.length) ? extra.rooms : deriveRooms(walls, texts || []);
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
      '<button type="button" class="a2s-btn" data-act="dwg-change" data-i="' + i + '">Change selection</button></div></div>';
      // Full-scan §3.7 — the "Download converted DXF" button is
      // removed with its handler (a dead end: the converted file
      // is an intermediate, and the flow continues in-app).
  }

  function freeDwgSession(f) {
    if (f && f.session && f.session.free) { try { f.session.free(); } catch (e) { /* ignore */ } }
  }

  /* ---------- New project ---------- */
  A2S.routes['app/new'] = function (rootEl, ctx) {
    injectStyle();
    var state = {
      name: '', storeys: 1, // storeys ABOVE the ground; default 1 (Ground + First)
      floors: [], // { fileName, parsed, layer, error } — grows with floors (storeys + 1)
      reuse: [], // grows with floors (storeys + 1); see ensureFloorSlots
      labels: {}, // { floorIndex: { roomIndex: { type, custom } } } — applied to the project in buildProject. The wizard labelling step is gone (1 Jan 2027, §3.7), so this stays empty here; drawing-derived labels flow via cleanup.roomLabels, and rooms are labelled in the editor.
      sampleId: null
    };
    var samples = getSamples();
    // H8 (1 Jan 2027): the six non-flagship samples were deleted by
    // owner decision — the only sample left is the flagship example,
    // so the wizard's sample button now offers the flagship.
    var sample = samples.length ? samples[0] : null;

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
          walls: result.walls, stairs: result.stairs, roomLabels: result.roomLabels || [],
          report: result.report, removal: removal, confirmed: false, layer: f.layer || null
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
        if (rem.keptRoomLabels) {
          html += '<p class="a2s-std" style="margin:0 0 4px"><strong>Room labels kept (' + rem.keptRoomLabels + '):</strong> the names written on the drawing (e.g. SITTING ROOM, KITCHEN) are kept and will label their rooms — they are never counted as removed.</p>';
        }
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
      ensureFloorSlots(state);
      // Stage 3 Item 4 — the Stitch mobile wizard header (back to
      // Projects + "New Project"). The desktop h1 below is hidden
      // at phone width (CSS class a2s-m-wiz-h1); the header
      // carries the title on the phone instead. Full-scan §3.7 —
      // the header "Try sample" button is removed (duplicate of
      // the card's "Try the flagship example" below).
      var html = '<div class="a2s-wrap">' +
        '<div class="a2s-m-head"><a class="a2s-m-head-logo" href="#/app"><span class="material-symbols-outlined" aria-hidden="true">arrow_back</span><span>New Project</span></a></div>' +
        // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
        // wizard header: "Back to Projects", the "STEP 1 OF 2 ·
        // FLOOR PLAN SETUP" kicker and the full "New Structural
        // Project" title (the mobile header above keeps the short
        // title on the phone, as before). The back link is
        // desktop-only (a2s-desktop-only): the mobile header above
        // already carries the back arrow on the phone.
        '<p class="a2s-desktop-only"><a class="a2s-btn" href="#/app">← Back to My projects</a></p>' +
        '<p class="a2s-kicker a2s-kicker-m-hide">Step 1 of 2 · Floor Plan Setup</p>' +
        '<h1 class="a2s-m-wiz-h1">New Structural Project</h1>' +
        '<div class="a2s-card">' +
        '<div class="a2s-field"><label for="np-name">Project name</label>' +
        '<input id="np-name" type="text" value="' + esc(state.name) + '" placeholder="e.g. 3-bedroom bungalow, Akure">' +
        '<p class="a2s-std">No standard set for the project name.</p></div>' +
        '<div class="a2s-field"><label for="np-storeys">Storeys (above the ground floor)</label>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
        '<button type="button" class="a2s-btn" data-act="storeys-minus" aria-label="One fewer storey"' + (state.storeys <= 0 ? ' disabled' : '') + '>−</button>' +
        '<input id="np-storeys" type="number" min="0" step="1" inputmode="numeric" value="' + state.storeys + '" data-storeys-input aria-label="Number of storeys above the ground floor" style="width:88px;min-height:44px;padding:8px 10px;border:1px solid #E4BEB9;border-radius:4px;font:inherit;box-sizing:border-box;text-align:center">' +
        '<button type="button" class="a2s-btn" data-act="storeys-plus" aria-label="One more storey">+</button>' +
        // Full-scan §3.7 — the 0 / 1 / 2 storey preset buttons are
        // removed: the − / input / + stepper is the one control.
        '</div><p class="a2s-std">Ground floor is always included — picking 2 gives Ground, First and Second floors (3 floors, 2 storeys). No standard set for the number of storeys. Any number — type it, or tap − / +.</p></div>' +
        (sample ? '<p><button type="button" class="a2s-btn" data-act="sample">Try the flagship example</button> <span class="a2s-muted">Uses the built-in flagship plan — no file needed.</span></p>' : '') +
        (state.sampleId ? '<div class="a2s-info">Using the flagship example plan. Uploads below are ignored.</div>' : '');

      for (var i = 0; i < floorCountForStoreys(state.storeys); i++) {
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
            // Removal Worker A (1 Jan 2027, §3.7) — the import
            // progress steps are gone (decoration): the single
            // status line below (data-dwg-progress, "Converting…")
            // plus the progress modal carry the live state.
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
          // Removal Worker A (1 Jan 2027, §3.7) — the wizard
          // labelling step is gone: rooms are labelled in the
          // editor (the drawing-derived names flow through
          // cleanup, and state.labels still applies at
          // buildProject). The cleaned-plan confirm above is the
          // last step before Generate.
        }
        html += '</div>';
      }

      // Generate stays disabled until every uploaded floor's cleaned
      // preview is confirmed ("go ahead"). Floors with no upload, the
      // reuse path and the sample path do not block.
      var unconfirmed = [];
      if (!state.sampleId) {
        for (var ui = 0; ui < floorCountForStoreys(state.storeys); ui++) {
          if (ui > 0 && state.reuse[ui]) continue;
          var uf = state.floors[ui];
          if (!uf || (!uf.parsed && !uf.applied)) continue;
          if (!uf.cleanup || !uf.cleanup.confirmed) unconfirmed.push(floorName(ui));
        }
      }

      html += '<div class="a2s-error" data-error hidden></div>' +
        // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
        // wizard's footer line under the Generate button: the real
        // limits (50 MB, browser-local conversion) and the code in
        // force (BS 8110-1:1997 — the engine's only code, H4).
        '<p class="a2s-std" style="margin-top:8px">50 MB limit · Browser-local conversion · Code: BS 8110-1:1997</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
        '<button type="button" class="a2s-btn a2s-btn-primary" data-act="generate"' + (unconfirmed.length ? ' disabled' : '') + '>Generate layout</button>' +
        '<a class="a2s-btn" href="#/app">Cancel</a></div>' +
        (unconfirmed.length ? '<p class="a2s-std">Confirm the cleaned plan for ' + esc(unconfirmed.join(', ')) + ' before generating — press “Go ahead” under each preview.</p>' : '') +
        '</div></div>';
      // Stage 3 Item 4 — the mobile bottom nav.
      html += wbPublicMnavHTML(null);
      rootEl.innerHTML = html;
      wbBindPublicMnav(rootEl, ctx);

      var nameInput = rootEl.querySelector('#np-name');
      nameInput.addEventListener('input', function () { state.name = nameInput.value; });
      function setStoreys(n) {
        n = Math.floor(Number(n));
        if (!isFinite(n) || n < 0) n = 0;
        state.storeys = n;
        ensureFloorSlots(state);
        render();
      }
      var minusBtn = rootEl.querySelector('[data-act="storeys-minus"]');
      if (minusBtn) minusBtn.addEventListener('click', function () { setStoreys(state.storeys - 1); });
      var plusBtn = rootEl.querySelector('[data-act="storeys-plus"]');
      if (plusBtn) plusBtn.addEventListener('click', function () { setStoreys(state.storeys + 1); });
      var storeysInput = rootEl.querySelector('[data-storeys-input]');
      if (storeysInput) storeysInput.addEventListener('change', function () { setStoreys(storeysInput.value); });
      // Stage 3 Item 4 — one sample button remains (the card's
      // "Try the flagship example"); the mobile header's "Try
      // sample" is removed (1 Jan 2027, §3.7).
      rootEl.querySelectorAll('[data-act="sample"]').forEach(function (sampleBtn) { sampleBtn.addEventListener('click', function () {
        state.sampleId = sample.id;
        render();
        toast(ctx, 'Flagship example selected. Press Generate layout.');
      }); });
      rootEl.querySelectorAll('[data-act="reuse"]').forEach(function (cb) {
        cb.addEventListener('change', function () { state.reuse[Number(cb.getAttribute('data-i'))] = cb.checked; render(); });
      });
      rootEl.querySelectorAll('[data-layer]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var i = Number(sel.getAttribute('data-layer'));
          if (state.floors[i]) {
            state.floors[i].layer = sel.value;
            // A different wall layer is a different drawing: re-clean
            // and ask for confirmation again. The rooms may differ,
            // so that floor's labels and derived rooms are cleared.
            runCleanupForFloor(i);
            delete state.labels[i];
            state.floors[i].labelRooms = null;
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
      // Removal Worker A (1 Jan 2027, §3.7) — the wizard
      // labelling bindings are gone with the step (tap-a-room +
      // "See all rooms"); labelling lives in the editor now.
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
          // A different view is a different drawing: labels for the
          // old view no longer name the right rooms.
          delete state.labels[i];
          f.labelRooms = null;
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
              // New trimmed walls mean new rooms: clear the labels.
              runCleanupForFloor(i);
              delete state.labels[i];
              f.labelRooms = null;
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
      rootEl.querySelectorAll('[data-act="dwg-change"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-i'));
          var f = state.floors[i];
          if (!f) return;
          f.applied = null;
          delete state.labels[i];
          render();
        });
      });
      for (var k = 0; k < floorCountForStoreys(state.storeys); k++) {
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
      // Worker 7 (landing retouch, 1 Jan 2027, D2) — the landing
      // "Upload a DXF plan" modal hands its file here on
      // A2S.pendingUploadFile: consume it as floor 0's file through
      // the wizard's own parse + cleanup path (handleFile), then
      // clear it so a later visit to the wizard does not re-consume
      // a stale file. With no pending file the wizard opens as
      // normal.
      if (A2S.pendingUploadFile) {
        var pf = A2S.pendingUploadFile;
        A2S.pendingUploadFile = null;
        handleFile(pf, 0);
      }
      rootEl.querySelector('[data-act="generate"]').addEventListener('click', onGenerate);
    }

    function handleFile(file, idx) {
      // A new file is a new drawing: that floor's labels are cleared
      // (the rooms they named may not exist in the new file).
      delete state.labels[idx];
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
      state.floors[idx] = { fileName: file.name, parsed: null, layer: '' };
      render();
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
          // Default view for THIS storey: the idx-th floor plan left
          // to right (ground = leftmost plan), not the global default
          // — the global default is the same plan for every storey
          // and gave the ground floor the first-floor plan (26/32
          // instead of 22/26 on the owner's drawing). The user can
          // still pick a different view in the picker.
          var defView = (A2S.dwg.defaultViewForStorey
            ? A2S.dwg.defaultViewForStorey(session.views, idx)
            : session.defaultView) || session.defaultView;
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
      // builtWithLabels[i]: this floor was built from the rooms the
      // labelling step derived (cleaned walls + labelRooms), so the
      // labels picked on the preview name the same rooms here. The
      // sample path and the no-cleanup fallback have no labelRooms,
      // so their rooms stay as the drawing left them.
      var builtWithLabels = [];
      for (var i = 0; i < floorCountForStoreys(state.storeys); i++) {
        if (i > 0 && state.reuse[i]) {
          var copy = clone(floors[0]);
          copy.name = floorName(i);
          copy.level = i;
          floors.push(copy);
          builtWithLabels.push(builtWithLabels[0]);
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
            floors.push(buildFloorFromWalls(f.cleanup.walls, f.applied.texts, i, { stairs: f.cleanup.stairs, cleanup: f.cleanup.report, rooms: f.labelRooms }));
            builtWithLabels.push(!!(f.labelRooms && f.labelRooms.length));
          } else {
            floors.push(buildFloorFromWalls(f.applied.walls, f.applied.texts, i));
            builtWithLabels.push(false);
          }
          continue;
        }
        // DXF: prefer the already-cleaned walls for the current layer.
        if (f.cleanup && f.cleanup.layer === f.layer && f.cleanup.walls) {
          floors.push(buildFloorFromWalls(f.cleanup.walls, f.parsed.texts, i, { stairs: f.cleanup.stairs, cleanup: f.cleanup.report, rooms: f.labelRooms }));
          builtWithLabels.push(!!(f.labelRooms && f.labelRooms.length));
        } else {
          floors.push(buildFloorFromParsed(f.parsed, f.layer, i));
          builtWithLabels.push(false);
        }
      }
      var project = {
        id: uid(), name: name, createdAt: nowISO(), updatedAt: nowISO(), status: 'Draft',
        storeys: floors, prefs: getSavedPrefs(), overrides: {}
      };
      // Apply the room labels picked on the cleaned plans. A reuse
      // floor copies floor 0's labels (same plan, same rooms, same
      // uses — changeable per floor later in the editor). Labels are
      // stored on project.roomLabels, so they persist with the
      // project and never leak into another project or an example.
      if (A2S.labels) {
        floors.forEach(function (floor, fi) {
          if (!builtWithLabels[fi]) return;
          var byFloor = (fi > 0 && state.reuse[fi]) ? (state.labels[0] || {}) : (state.labels[fi] || {});
          Object.keys(byFloor).forEach(function (ri) {
            var lab = byFloor[ri];
            if (!lab || !lab.type) return;
            A2S.labels.setLabel(project, fi, Number(ri), lab.type, lab.custom || '');
          });
          // Drawing labels: rooms the drawing already named (buildRooms
          // set their name/type from the DWG/DXF texts) are stored as
          // roomLabels entries too — with `prev` equal to the drawing
          // state, so a hand label over one wins and clearing the hand
          // label restores the drawing label, and so the labelled
          // counter and the loads see them exactly like hand-picked
          // labels. Rooms a hand label already covers are left alone.
          (floor.rooms || []).forEach(function (room, ri) {
            if (byFloor[String(ri)]) return; // hand label wins
            if (!room || !room.name || room.name === 'Unlabelled') return;
            if (A2S.labels.getLabel(project, fi, ri)) return;
            if (room.type && room.type !== 'Unlabelled') {
              A2S.labels.setLabel(project, fi, ri, room.type, room.name === room.type ? '' : room.name);
            } else {
              // Named but no known type (HELPER'S ROOM, GYM, TERRACE):
              // store the drawing name directly; applyLabels skips
              // Unlabelled-type entries, the room already carries it.
              project.roomLabels = project.roomLabels || {};
              project.roomLabels[String(fi)] = project.roomLabels[String(fi)] || {};
              project.roomLabels[String(fi)][String(ri)] = {
                type: 'Unlabelled', custom: room.name,
                prev: { type: 'Unlabelled', name: room.name }
              };
            }
          });
        });
      }
      return project;
    }

    function onGenerate(e) {
      var btn = e.currentTarget;
      var errEl = rootEl.querySelector('[data-error]');
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Generating…';
      // Stage G — Generate runs behind a progress modal that names
      // each real stage (Placing storeys → Detecting rooms /
      // columns / stairs), and the import report (Found / Cleanup /
      // Could not read) is built from the real import and stored on
      // the project, so the Editor can show it.
      var prog = openProgressModal({ title: 'Generating layout', status: 'Placing storeys…' });
      setTimeout(function () {
        try {
          for (var i = 0; i < floorCountForStoreys(state.storeys); i++) {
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
            for (var gi = 0; gi < floorCountForStoreys(state.storeys); gi++) {
              if (gi > 0 && state.reuse[gi]) continue;
              var gf = state.floors[gi];
              if (!gf || (!gf.parsed && !gf.applied)) continue;
              if (!gf.cleanup || !gf.cleanup.confirmed) {
                throw new Error('Confirm the cleaned plan for ' + floorName(gi) + ' first — press “Go ahead” under its preview.');
              }
            }
          }
          var project = buildProject();
          prog.setStatus('Detecting rooms, columns and stairs…');
          // Run the engine once now so a broken plan fails here, next to the problem.
          var lays0 = computeLayouts(project);
          prog.setStatus('Writing the import report…');
          var report = wbBuildImportReport(state.floors, state.reuse, state.sampleId, project, lays0);
          if (report) project.importReport = report;
          // Stage E — the audit trail starts here, with the real
          // events: the import (what file, what was found) and the
          // frame generation (real column/beam counts). Never
          // seeded, never back-filled.
          (function () {
            var totC = 0, totB = 0;
            (lays0 || []).forEach(function (l) {
              var s = l.stats || computeStats(l.columns || [], l.beams || []);
              totC += s.columns; totB += s.beams;
            });
            if (state.sampleId) {
              var s0 = findSample(state.sampleId);
              wbRecordAudit(project, 'import', 'Opened the sample \u201c' + (s0 ? s0.name : state.sampleId) + '\u201d as a new project');
            } else {
              (state.floors || []).forEach(function (f, i) {
                if (!f || (!f.parsed && !f.applied)) return;
                var fl = project.storeys[i] || {};
                wbRecordAudit(project, 'import', 'Imported ' + (f.fileName || 'plan') + ' — ' + ((fl.walls || []).length) + ' walls, ' + ((fl.rooms || []).length) + ' rooms on ' + floorName(i));
              });
            }
            wbRecordAudit(project, 'frame', 'Frame generated — ' + totC + ' columns, ' + totB + ' beams');
          })();
          storeAPI().saveProject(project);
          for (var j = 0; j < state.floors.length; j++) freeDwgSession(state.floors[j]);
          prog.close();
          toast(ctx, 'Project created — layout generated.');
          go(ctx, '#/app/project/' + project.id + '/editor');
        } catch (err) {
          prog.close();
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
      floor: 0, selected: null, selectedBeam: null,
      // Stage D: the layer toggles live in wbState, so a tab switch
      // (plan → frame → plan) never resets what the engineer hid.
      // Stage F: the draw tool lives in wbState too, so the toolbar
      // buttons and the keyboard shortcuts share one writer.
      layers: Object.assign(wbDefaultPlanLayers(), wbState.planLayers || {}),
      highlightNew: false,
      layouts: null, draftPrefs: normPrefs(project.prefs),
      loadError: ''
    };
    try { state.layouts = computeLayouts(project); }
    catch (e) { state.loadError = e.message; state.layouts = project.storeys.map(function () { return { columns: [], beams: [], warnings: [], stats: { columns: 0, beams: 0, longestSpan: 0, shortestSpan: 0 }, ghosts: [] }; }); }

    // Workbench pending navigation (command line / tree / "Show in
    // plan"): a floor and/or a member to select on first render.
    // The selection is also written to wbState.selection so the
    // properties panel — and the next page — keep showing it.
    // Restore the shared selection onto a floor, when the member
    // is really there — false otherwise (a stale selection from
    // another project or floor never yanks the floor).
    function wbRestoreSel(fi) {
      var wbSel = wbState.selection;
      if (!wbSel) return false;
      var wbLay = state.layouts[fi] || {};
      if (wbSel.kind === 'beam') {
        var wbBm = (wbLay.beams || []).filter(function (b) { return b.id === wbSel.id; })[0] || null;
        if (!wbBm) return false;
        state.selectedBeam = wbBm; state.selected = null;
        return true;
      }
      if (wbSel.kind === 'column') {
        var wbCc = (wbLay.columns || []).filter(function (c) { return c.id === wbSel.id; })[0] || null;
        if (!wbCc) return false;
        state.selected = wbCc; state.selectedBeam = null;
        return true;
      }
      return false;
    }
    // Precedence (31 Dec, drawing tabs): an explicit member jump
    // first, then an explicit floor jump (tab, tree, command line),
    // then the shared selection — which only restores on its own
    // floor and never overrides an explicit floor jump.
    if (wbState.pendingSelection) {
      var wbPs = wbState.pendingSelection;
      wbState.pendingSelection = null;
      state.floor = Math.max(0, Math.min(project.storeys.length - 1, wbPs.floorIndex || 0));
      var wbLay = state.layouts[state.floor] || {};
      if (wbPs.kind === 'beam') {
        var wbBm = (wbLay.beams || []).filter(function (b) { return b.id === wbPs.id; })[0] || null;
        if (wbBm) { state.selectedBeam = wbBm; state.selected = null; }
      } else if (wbPs.kind === 'column') {
        var wbCc = (wbLay.columns || []).filter(function (c) { return c.id === wbPs.id; })[0] || null;
        if (wbCc) { state.selected = wbCc; state.selectedBeam = null; }
      }
      wbState.selection = state.selectedBeam ? { kind: 'beam', id: state.selectedBeam.id, floorIndex: state.floor, projectId: project.id }
        : state.selected ? { kind: 'column', id: state.selected.id, floorIndex: state.floor, projectId: project.id } : null;
      // The command sets both pendingFloor and pendingSelection
      // (same floor) — clear the floor too, or it would leak into
      // the next editor visit.
      wbState.pendingFloor = null;
    } else if (wbState.pendingFloor != null) {
      state.floor = Math.max(0, Math.min(project.storeys.length - 1, wbState.pendingFloor));
      wbState.pendingFloor = null;
      wbRestoreSel(state.floor);
    } else if (wbState.selection) {
      // Stage H — a selection made on another page (tree, list,
      // frame, command line) shows in the Editor's plan-selection
      // panel even when the editor is opened directly (deep link /
      // hash / stepper), not only when it arrives via a tab click
      // (pendingSelection — the Stage D gap). The floor only moves
      // when the member is found on it.
      // H8 follow-up (1 Jan 2027) — the live selection is project-
      // scoped, like the snapshot below: a selection made in one
      // project must never appear in another (member ids collide
      // across projects — two copies of the flagship share C1..C74).
      // A selection from another project is cleared, not restored.
      if (wbState.selection.projectId && wbState.selection.projectId !== project.id) {
        wbState.selection = null;
      } else {
        var wbSelFloor = Math.max(0, Math.min(project.storeys.length - 1, wbState.selection.floorIndex || 0));
        if (wbRestoreSel(wbSelFloor)) state.floor = wbSelFloor;
      }
    } else if (wbState.lastEditorState && wbState.lastEditorState.projectId === project.id && wbState.lastEditorState.selection) {
      // Fix round (defect 9, 1 Jan 2027) — a bare return to the
      // editor (dashboard "Open editor", deep link, any plain
      // href) with the selection cleared while away: restore the
      // editor's snapshot selection on its own floor (same project
      // only; a stale member that is not on the floor restores
      // nothing and the floor falls back below).
      var wbSnapSel = wbState.lastEditorState.selection;
      var wbSnapFloor = Math.max(0, Math.min(project.storeys.length - 1, wbSnapSel.floorIndex || 0));
      // wbRestoreSel reads wbState.selection: seed it from the
      // snapshot first, and clear it again when the member is not
      // on the floor (a stale selection must never linger).
      wbState.selection = { kind: wbSnapSel.kind, id: wbSnapSel.id, floorIndex: wbSnapSel.floorIndex, projectId: project.id };
      if (wbRestoreSel(wbSnapFloor)) state.floor = wbSnapFloor;
      else {
        wbState.selection = null;
        if (wbState.lastEditorFloor != null && wbState.lastEditorProjectId === project.id) state.floor = Math.max(0, Math.min(project.storeys.length - 1, wbState.lastEditorFloor));
      }
    } else if (wbState.lastEditorFloor != null && wbState.lastEditorProjectId === project.id) {
      // Fix round (defect 9, 1 Jan 2027) — a bare return to the
      // editor (mobile bottom nav, deep link, any plain href)
      // carries no pending floor and no selection: land on the
      // floor the editor last showed, not Ground. Clamped to this
      // project's floors, so a stale floor from another project
      // can never strand the plan.
      state.floor = Math.max(0, Math.min(project.storeys.length - 1, wbState.lastEditorFloor));
    }

    // Navigation (31 Dec): remember the plan floor, so "Back to
    // Editor" from any other view returns to the exact floor.
    wbState.lastEditorFloor = state.floor;
    wbState.lastEditorProjectId = project.id;

    var planHandle = null;

    function currentLayout() { return state.layouts[state.floor]; }
    function currentFloor() { return project.storeys[state.floor]; }

    // Room labelling in the editor: tap a room on the plan to open
    // its picker sheet. A changed label re-runs the design —
    // placement now (the label sets the room's weight), loads when
    // the Loads page computes — and the loads confirmation goes stale
    // through the fingerprint, which carries the room types.
    function openLabelForEditor(ri) {
      var floor = currentFloor();
      var room = (floor.rooms || [])[ri];
      if (!room || !A2S.labels) return;
      var ls = null;
      try { ls = loadsSettings(project); } catch (e) { ls = null; }
      openLabelPicker({
        room: room,
        current: A2S.labels.getLabel(project, state.floor, ri),
        stairUse: (ls && ls.stairUse) || 'dwelling',
        onPick: function (type, custom) {
          A2S.labels.setLabel(project, state.floor, ri, type, custom);
          saveProject(project);
          try { state.layouts = computeLayouts(project); } catch (e) { /* keep the old layout */ }
          toast(ctx, 'Room labelled ' + (custom || type) + ' — layout and loads re-run with the new use.');
          render();
        },
        onClear: function () {
          A2S.labels.clearLabel(project, state.floor, ri);
          saveProject(project);
          try { state.layouts = computeLayouts(project); } catch (e) { /* keep the old layout */ }
          toast(ctx, 'Room label removed — layout and loads re-run.');
          render();
        }
      });
    }

    // Mid-room warning for a user-moved / user-added column (room
    // labelling): the message takes precedence over the off-wall
    // toast — a column in the middle of the living room is the
    // worse problem. The move/add is still recorded; the warning
    // is the record, never a block.
    function midRoomToast(colId, x, y) {
      try {
        if (A2S.engine && A2S.engine.midRoomViolation) {
          var v = A2S.engine.midRoomViolation({ x: x, y: y }, currentFloor().rooms, normPrefs(project.prefs));
          if (v) return 'Column ' + colId + ' is in the middle of the ' + v.roomName + ' — move it onto a wall or a corner.';
        }
      } catch (e) { /* advisory only */ }
      return null;
    }

    // Regenerate, shared by the toolbar button and by the Layout
    // settings modal's Apply (spec R4: Apply re-runs ONCE and closes).
    // The button goes busy with an honest status line while the run
    // is in flight — no double-tap, no hanging look — and the panel
    // shows a skeleton instead of stale numbers until the new layout
    // lands. The canvas itself is never blanked: re-rendering keeps
    // the plan on screen.
    function doRegenerate(btn) {
      if (wbCheckerBlocksEdit(ctx)) return;
      var regenBtn = btn || rootEl.querySelector('[data-act="regenerate"]');
      if (regenBtn && regenBtn._a2sBusy) return; // already running
      if (regenBtn) setBusy(regenBtn, true, 'Regenerating…');
      // Skeleton in the shell properties panel while the new layout
      // lands (the canvas itself is never blanked).
      var panelEl = rootEl.querySelector('[data-wb-panel-body]');
      if (panelEl) panelEl.innerHTML = skeletonHTML(4);
      setTimeout(function () {
        project = wbFreshProject(project);
        project.prefs = clone(state.draftPrefs);
        try {
          state.layouts = computeLayouts(project);
          var l = currentLayout();
          var st = l.stats || computeStats(l.columns, l.beams);
          // Stage E — a real event: the frame was regenerated.
          wbRecordAudit(project, 'frame', 'Frame regenerated — ' + st.columns + ' columns, ' + st.beams + ' beams on ' + currentFloor().name);
          saveProject(project);
          toast(ctx, 'Layout regenerated — ' + st.columns + ' columns, ' + st.beams + ' beams, longest span ' + fmtNum(st.longestSpan) + ' m.');
        } catch (e) {
          toast(ctx, 'Regenerate failed: ' + e.message);
        }
        if (regenBtn) setBusy(regenBtn, false);
        render();
      }, 60);
    }

    // Properties panel (spec §3.5, R3): nothing selected → project
    // summary (counts, longest span, warnings count) + the next step.
    // A selection shows that element's properties only.
    // Stage 3 Item 2 — the wall card for the Properties panel:
    // walls are not designed members, so this is length /
    // thickness / the wall weight from the live loads settings —
    // never a PASS/FAIL. Same data as the wall pop-up.
    function wallPanelHTML(sel) {
      var eff = null;
      try { eff = wbEffectiveFloor(project, sel.floorIndex); } catch (e) { eff = null; }
      var w = eff && eff.walls ? eff.walls[sel.wallIndex] : null;
      if (!w) return '<div class="a2s-card"><h2 style="margin-top:0">Wall</h2><p class="a2s-muted">That wall is no longer in the layout.</p></div>' + wbLayerVisibilityHTML();
      var len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      var ww = null;
      try { ww = A2S.analysis.wallWeight(loadsSettings(project)); } catch (e) { ww = null; }
      return '<div class="a2s-card"><h2 style="margin-top:0">Wall — ' + fmtNum(len, 2) + ' m</h2>' +
        '<dl style="display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:0 0 12px">' +
        '<dt class="a2s-muted">Length</dt><dd>' + fmtNum(len, 2) + ' m</dd>' +
        '<dt class="a2s-muted">Thickness</dt><dd>' + (w.thicknessMm || 225) + ' mm</dd>' +
        '<dt class="a2s-muted">Position</dt><dd>' + wbPosText(w.x1, w.y1, wbFloorOriginCols((state.layouts[sel.floorIndex] || {}).columns)) + ' → ' + wbPosText(w.x2, w.y2, wbFloorOriginCols((state.layouts[sel.floorIndex] || {}).columns)) + '</dd>' +
        '<dt class="a2s-muted">Wall weight</dt><dd>' + (ww && ww.weight != null ? fmtNum(ww.weight, 2) + ' kN/m²' + (ww.type && ww.type.label ? ' · ' + esc(ww.type.label) : '') : '— enter on the Loads page') + '</dd>' +
        '<dt class="a2s-muted">Floor</dt><dd>' + esc(floorName(sel.floorIndex)) + '</dd></dl>' +
        '<p class="a2s-muted" style="font-size:13px">Not a designed member — no PASS/FAIL. Thickness is set where the wall is drawn.</p></div>' + wbLayerVisibilityHTML();
    }

    function panelHTML() {
      // The shell renders the panel chrome (title + Close); this
      // function only supplies the CONTENT: the selection, or the
      // floor summary + whole-building totals + next step. Every
      // variant carries the LAYER VISIBILITY section (the
      // Worksheet Rule: the layer toggles left the canvas).
      if (state.selectedBeam) return beamPanelHTML(state.selectedBeam) + wbLayerVisibilityHTML();
      if (state.selected) return inspectorHTML() + wbLayerVisibilityHTML();
      // Stage 3 Item 2 — a tapped wall has no plan highlight
      // (setSelected covers columns / beams only), so the wall
      // selection lives on wbState alone — the panel reads it here.
      if (wbState.selection && wbState.selection.kind === 'wall') return wallPanelHTML(wbState.selection);
      if (wbState.selection && (wbState.selection.kind === 'slab' || wbState.selection.kind === 'stair')) {
        var cached = wbDesignRun(project);
        if (cached.run) {
          var panel = wbSelectionPanelHTML(wbState.selection, cached, project);
          if (panel) return panel + wbLayerVisibilityHTML();
        }
      }
      var lay = currentLayout();
      var stats = lay.stats || computeStats(lay.columns, lay.beams);
      // Room labels on this floor, for the Rooms Labelled button.
      var labelCount = { labelled: 0, total: 0 };
      try {
        if (A2S.labels && A2S.labels.labelledCount) labelCount = A2S.labels.labelledCount(project, state.floor);
      } catch (e) { /* counts stay 0 */ }
      // Whole-building totals, so the one-floor plan never reads as
      // an incomplete drawing: this canvas shows ONE floor only —
      // the storey tabs above switch floors. (Issue 2/5: the owner
      // opened the flagship and saw 22 columns on the ground floor
      // against 74 in the building, and read the plan as unfinished.
      // The plan itself draws every wall, column and beam on the
      // floor shown — verified per floor per example.)
      var totCols = 0, totBeams = 0;
      state.layouts.forEach(function (l) {
        var st = l.stats || computeStats(l.columns, l.beams);
        totCols += st.columns; totBeams += st.beams;
      });
      // Stage H — hand-placed members on this floor, each with
      // its own Remove (the Stage F gap: a hand wall could only
      // go via Reset layout, which also undoes every other
      // hand-placed member on the floor). Removal Worker A
      // (1 Jan 2027, §3.13) — Reset layout is gone now; this
      // list is the only way to REMOVE a hand item. Stage 3
      // Item 2 — walls ARE tappable on the plan now (the
      // pop-up), but this list is still the only way to REMOVE
      // one; hand columns are listed here too (the inspector's
      // Delete column needs the column selected on the plan
      // first).
      var addedHTML = '';
      var addedWallsH = wbAddedWalls(project, state.floor);
      var addedColsH = ((project.overrides && project.overrides.addedColumns && project.overrides.addedColumns[state.floor]) || []);
      if (addedWallsH.length || addedColsH.length) {
        addedHTML = '<div class="a2s-card"><h2 style="margin-top:0">Added on this floor</h2>' +
          addedWallsH.map(function (w, i) {
            return '<div class="a2s-room-row"><span class="a2s-room-name">Wall — ' + fmtNum(Math.hypot(w.x2 - w.x1, w.y2 - w.y1), 2) + ' m, ' + (w.thicknessMm || 225) + ' mm · ' + wbPosText(w.x1, w.y1, wbFloorOriginCols(currentLayout().columns)) + ' → ' + wbPosText(w.x2, w.y2, wbFloorOriginCols(currentLayout().columns)) + '</span>' +
              '<button type="button" class="a2s-btn" data-remove-hand-wall="' + i + '">Remove</button></div>';
          }).join('') +
          addedColsH.map(function (c) {
            return '<div class="a2s-room-row"><span class="a2s-room-name">Column ' + esc(c.id) + ' — ' + wbPosText(c.x, c.y, wbFloorOriginCols(currentLayout().columns)) + '</span>' +
              '<button type="button" class="a2s-btn" data-remove-hand-col="' + esc(c.id) + '">Remove</button></div>';
          }).join('') +
          '<p class="a2s-muted" style="font-size:13px;margin:8px 0 0">Removing re-runs the layout and the loads — a beam the wall or column carried goes with it.</p></div>';
      }
      return wbConditionsCardHTML(project) + '<div class="a2s-card"><h2 style="margin-top:0">Summary — ' + esc(currentFloor().name) + '</h2>' +
        '<p style="margin:0"><strong>' + stats.columns + '</strong> columns · <strong>' + stats.beams + '</strong> beams · longest span <strong>' + fmtNum(stats.longestSpan) + ' m</strong></p>' +
        '<p class="a2s-muted" style="font-size:13px;margin:8px 0 0">Whole building: <strong>' + totCols + '</strong> columns · <strong>' + totBeams + '</strong> beams across ' + state.layouts.length + ' floors. This plan shows ' + esc(currentFloor().name) + ' only — use the storey buttons above the drawing for the other floors.</p>' +
        // Stitch (31 Dec): "Rooms" is text in the right panel, not
        // a button on the drawing — tap it to label rooms.
        '<p style="margin:12px 0 0"><button type="button" class="a2s-btn" data-act="rooms-list">Rooms Labelled — ' + labelCount.labelled + ' of ' + labelCount.total + ' labelled</button></p>' +
        // Full-scan §3.20 — the Warnings button (third warnings
        // surface: the Failures page and the status bar already
        // carry them) and the panel's "Continue to Loads →" are
        // removed; the status bar keeps the one Continue link.
        '<p class="a2s-muted" style="font-size:13px;margin:12px 0 0">Regenerate never invents a column: if the governing span cannot be shortened, it warns plainly and adds nothing.</p></div>' + addedHTML + wbLayerVisibilityHTML();
    }

    // The Worksheet Rule — LAYER VISIBILITY in the properties
    // panel: Grid + every plan layer, driven by the same
    // wbApplyPlanLayer / wbApplyGrid writers as the shortcuts
    // (the plan handle applies them live; the writers re-sync
    // every toggle's aria-pressed).
    // Appended to every panel variant, so the layers are always
    // one tap away on the editor.
    function wbLayerVisibilityHTML() {
      var layers = Object.assign(wbDefaultPlanLayers(), wbState.planLayers || state.layers || {});
      function layerBtn(key, label) {
        return '<button type="button" class="a2s-btn a2s-layer-btn" data-layer="' + key + '" aria-pressed="' + (!!layers[key]) + '">' + esc(label) + '</button>';
      }
      return '<div class="a2s-card"><h2 style="margin-top:0">Layer visibility</h2>' +
        '<p style="margin:0 0 8px"><button type="button" class="a2s-btn a2s-layer-btn" data-wb-grid-toggle aria-pressed="' + (wbState.gridOn !== false) + '">Grid</button></p>' +
        '<p style="display:flex;flex-wrap:wrap;gap:6px;margin:0">' +
        layerBtn('walls', 'Walls') + layerBtn('columns', 'Columns') + layerBtn('beams', 'Beams') +
        layerBtn('rooms', 'Rooms') + layerBtn('stairs', 'Stairs') + layerBtn('ghosts', 'Ghosts') +
        layerBtn('dimensions', 'Dimensions') + layerBtn('gridlabels', 'Grid labels') +
        layerBtn('roomloads', 'Room loads') + layerBtn('momentcurves', 'Moment curves') +
        '</p>' +
        '<p class="a2s-muted" style="font-size:13px;margin:8px 0 0">Layers hide drawing elements only — the design, loads and exports are unchanged.</p></div>';
    }

    function beamPanelHTML(bm) {
      var size = bm.size || (project.prefs && project.prefs.beamSize) || [225, 450];
      function endCol(x, y) {
        var best = null, bestD = 0.15;
        (currentLayout().columns || []).forEach(function (c) {
          var d = Math.hypot(c.x - x, c.y - y);
          if (d <= bestD) { bestD = d; best = c; }
        });
        return best;
      }
      var c1 = endCol(bm.x1, bm.y1), c2 = endCol(bm.x2, bm.y2);
      var joins = [c1 && c1.id, c2 && c2.id].filter(Boolean).join(' — ') || '—';
      return '<div class="a2s-card"><h2 style="margin-top:0">Beam ' + esc(bm.id) + '</h2>' +
        '<dl style="display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:0 0 12px">' +
        '<dt class="a2s-muted">Span</dt><dd>' + fmtNum(bm.span) + ' m</dd>' +
        '<dt class="a2s-muted">Size</dt><dd>' + size[0] + ' × ' + size[1] + ' mm</dd>' +
        '<dt class="a2s-muted">Joins</dt><dd>' + esc(joins) + '</dd>' +
        '<dt class="a2s-muted">Position</dt><dd>' + wbPosText(bm.x1, bm.y1, wbFloorOriginCols(currentLayout().columns)) + ' → ' + wbPosText(bm.x2, bm.y2, wbFloorOriginCols(currentLayout().columns)) + '</dd></dl></div>';
    }

    function openWarningsModal() {
      var lay = currentLayout();
      var body = (lay.warnings || []).length
        ? (lay.warnings || []).map(function (w) {
          return '<div class="' + (w.level === 'warn' ? 'a2s-warn' : 'a2s-info') + '">' + esc(w.message) + '</div>';
        }).join('')
        : '<p class="a2s-muted">No warnings on this floor.</p>';
      openA2sModal({ title: 'Warnings — ' + currentFloor().name, bodyHTML: body, actions: [{ label: 'Close', kind: 'primary' }] });
    }

    // Rooms — importance drawer (spec §3.5): the per-room weight
    // selects leave the main page; they live in this sheet. A change
    // only edits the draft prefs and marks Regenerate — nothing
    // re-runs until Regenerate (or Layout settings Apply) is pressed.
    // Once labelling ships, this drawer becomes the override list.
    function openRoomsDrawer() {
      var floor = currentFloor();
      var p = state.draftPrefs;
      var rows = '';
      (floor.rooms || []).forEach(function (room, ri) {
        var std = STANDARDS.roomWeights[room.type] || 2;
        var cur = (p.roomWeights && p.roomWeights[room.type] != null) ? p.roomWeights[room.type] : std;
        rows += '<div class="a2s-room-row"><span class="a2s-room-name">' + esc(room.name) + ' <span class="a2s-muted">(' + esc(room.type) + ')</span></span>' +
          '<select data-room="' + ri + '" data-type="' + esc(room.type) + '" aria-label="Importance of ' + esc(room.name) + '">' +
          [3, 2, 1].map(function (w) {
            return '<option value="' + w + '"' + (cur === w ? ' selected' : '') + '>' + WEIGHT_LABEL[w] + '</option>';
          }).join('') + '</select></div>' +
          (cur < std ? '<p class="a2s-field-warn">Below the standard ' + WEIGHT_LABEL[std] + ' (' + std + ') for ' + esc(room.type) + ' — still allowed.</p>' : '');
      });
      if (!rows) rows = '<p class="a2s-muted">No rooms labelled on this floor.</p>';
      openA2sModal({
        title: 'Rooms — importance',
        bodyHTML: rows +
          '<p class="a2s-muted" style="font-size:13px">Changing importance and pressing Regenerate re-runs the proposal. Standard weights: Sitting Room / Dining High (3), Bedroom / Hall Medium (2), Kitchen / Toilet / Corridor / Stairwell / Store Low (1). A room\u2019s weight follows its label — tap a room on the plan to label it.</p>',
        actions: [{ label: 'Done', kind: 'primary' }],
        onOpen: function (sheet) {
          sheet.querySelectorAll('[data-room]').forEach(function (sel) {
            sel.addEventListener('change', function () {
              var type = sel.getAttribute('data-type');
              state.draftPrefs.roomWeights = state.draftPrefs.roomWeights || {};
              state.draftPrefs.roomWeights[type] = Number(sel.value);
              var regen = rootEl.querySelector('[data-act="regenerate"]');
              if (regen) regen.textContent = 'Regenerate *';
            });
          });
        }
      });
    }

    // Continuity filter chip (spec §3.5): ONE chip on the canvas,
    // not one chip per new column. Tapping it highlights the new
    // columns on the plan and lists them in a modal; closing the
    // modal clears the highlight.
    function openContinuityModal() {
      var lay = currentLayout();
      var rows = '';
      (lay.columns || []).forEach(function (c) {
        if (c.status !== 'new') return;
        var verified = verifiedIds(project).indexOf(c.id) !== -1;
        if (c.onBeamBelow) {
          rows += '<p>' + esc(c.id) + ' starts here — supported by beam below' + (verified ? ' — verified' : '') + '</p>';
        } else {
          rows += '<p>' + esc(c.id) + ' starts here — no beam below found, needs review</p>';
        }
      });
      (lay.ghosts || []).forEach(function (g) {
        rows += '<p>' + esc(g.id) + ' stops below — shown as ghost</p>';
      });
      if (!rows) rows = '<p class="a2s-muted">All columns continue through this floor.</p>';
      state.highlightNew = true;
      if (planHandle) planHandle.setHighlightNew(true);
      openA2sModal({
        title: 'New columns — ' + floorName(state.floor),
        bodyHTML: rows +
          '<p class="a2s-muted" style="font-size:13px;margin:8px 0 0">A new column is never a warning when a beam below supports it — and it is never “fixed” by adding a column in the room below. New columns are highlighted on the plan while this is open.</p>',
        actions: [{ label: 'Close', kind: 'primary' }],
        onClose: function () {
          state.highlightNew = false;
          if (planHandle) planHandle.setHighlightNew(false);
        }
      });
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
        '<dt class="a2s-muted">Position</dt><dd>' + wbPosText(col.x, col.y, wbFloorOriginCols(currentLayout().columns)) + '</dd></dl>';
      if (col.status === 'new' && !verified) {
        html += '<p><button type="button" class="a2s-btn a2s-btn-primary" data-act="verify">Verify beam below</button></p>';
      }
      // Full-scan §3.20 — Trace, BBS preview, the Edit section
      // and Delete column are removed (Trace/BBS are the shared
      // panel's removals; the Edit section is the manual-edit
      // path; Delete column was the only way to delete a generated
      // column — the audit directs its removal, and Regenerate /
      // Fix-it are the remaining paths. Flagged in the build log.)
      // "Verify beam below" stays (§5.2 — correct the model by
      // hand).
      return html + '</div>';
    }

    // Stage F — hand-placed members. A placement runs the SAME
    // path an edited member takes: the override is saved, the
    // layout/design re-run (computeLayouts + the cached design run,
    // which invalidates through the overrides in its key), the
    // audit trail records who placed it, and the page re-renders on
    // the same floor. The button goes busy with an honest status
    // line while the re-run is in flight — no double-tap.
    function placeColumn(x, y) {
      if (wbCheckerBlocksEdit(ctx)) { wbApplyDrawTool('select', ctx); return; }
      // A column already stands here — placing another on top of
      // it would split a zero-length beam. Say so, stay in the tool.
      var dup = (currentLayout().columns || []).some(function (c) { return Math.hypot(c.x - x, c.y - y) <= 0.15; });
      if (dup) { toast(ctx, 'A column already stands there — tap an empty wall intersection.'); return; }
      var btn = rootEl.querySelector('[data-act="add-col"]');
      if (btn) setBusy(btn, true, 'Adding column…');
      setTimeout(function () {
        project = wbFreshProject(project);
        // Stage 2 — undo: snapshot before the placement.
        wbPushUndo(project);
        var id = nextColumnId();
        project.overrides = project.overrides || {};
        project.overrides.addedColumns = project.overrides.addedColumns || {};
        project.overrides.addedColumns[state.floor] = project.overrides.addedColumns[state.floor] || [];
        var below = state.floor > 0 ? state.layouts[state.floor - 1] : null;
        var name = wbEngineerName(project);
        project.overrides.addedColumns[state.floor].push({
          id: id, x: x, y: y, floor: state.floor, status: 'new',
          size: (project.prefs && project.prefs.colSize) || [225, 225],
          onBeamBelow: below ? beamUnderPoint(below, x, y) : false,
          placedBy: name || 'engineer', placedAt: nowISO()
        });
        wbRecordAudit(project, 'model', 'Column ' + id + ' placed by ' + (name || 'engineer') + ' at ' + fmtNum(x, 2) + ' m, ' + fmtNum(y, 2) + ' m on ' + currentFloor().name);
        saveProject(project);
        try { state.layouts = computeLayouts(project); } catch (e) { /* keep the old layout */ }
        // Stage H — the re-run may have remapped design overrides
        // (a split beam shifts later ids); persist the remapped
        // keys now, or the stored copy would keep the stale ones.
        saveProject(project);
        wbState.drawTool = 'select';
        var midMsg = midRoomToast(id, x, y);
        if (midMsg) toast(ctx, midMsg);
        else toast(ctx, 'Column ' + id + ' added at ' + fmtNum(x, 2) + ' m, ' + fmtNum(y, 2) + ' m — layout and loads re-run.');
        if (btn) setBusy(btn, false);
        render();
      }, 60);
    }
    function placeWall(x1, y1, x2, y2) {
      if (wbCheckerBlocksEdit(ctx)) { wbApplyDrawTool('select', ctx); return; }
      var btn = rootEl.querySelector('[data-act="draw-wall"]');
      if (btn) setBusy(btn, true, 'Adding wall…');
      var len = Math.hypot(x2 - x1, y2 - y1);
      setTimeout(function () {
        project = wbFreshProject(project);
        // Stage 2 — undo: snapshot before the placement.
        wbPushUndo(project);
        // The wall thickness follows the project's wall type
        // (Loads settings): 150 mm only when the type is the 150 mm
        // sandcrete wall; every other type is 225 mm blockwork.
        var ls = null;
        try { ls = loadsSettings(project); } catch (e) { ls = null; }
        var thk = (ls && ls.wallType === 'sandcrete-150') ? 150 : 225;
        var name = wbEngineerName(project);
        project.overrides = project.overrides || {};
        project.overrides.addedWalls = project.overrides.addedWalls || {};
        project.overrides.addedWalls[state.floor] = project.overrides.addedWalls[state.floor] || [];
        project.overrides.addedWalls[state.floor].push({
          x1: x1, y1: y1, x2: x2, y2: y2, thicknessMm: thk,
          placedBy: name || 'engineer', placedAt: nowISO()
        });
        wbRecordAudit(project, 'model', 'Wall placed by ' + (name || 'engineer') + ' — ' + fmtNum(x1, 2) + ' m, ' + fmtNum(y1, 2) + ' m → ' + fmtNum(x2, 2) + ' m, ' + fmtNum(y2, 2) + ' m (' + fmtNum(len, 2) + ' m, ' + thk + ' mm blockwork) on ' + currentFloor().name);
        saveProject(project);
        var before = 0;
        try { before = (currentLayout().beams || []).length; } catch (e) { before = 0; }
        try { state.layouts = computeLayouts(project); } catch (e) { /* keep the old layout */ }
        // Stage H — persist any override remap from the re-run
        // (a new beam shifts later ids), as in placeColumn.
        saveProject(project);
        var after = 0;
        try { after = (currentLayout().beams || []).length; } catch (e) { after = 0; }
        wbState.drawTool = 'select';
        toast(ctx, 'Wall placed — ' + fmtNum(len, 2) + ' m, ' + thk + ' mm blockwork. Layout and loads re-run' + (after > before ? ' — ' + (after - before) + ' new beam' + (after - before === 1 ? '' : 's') + ' on this floor' : '') + '.');
        if (btn) setBusy(btn, false);
        render();
      }, 60);
    }

    function render() {
      // Drawing tabs (31 Dec): this drawing opens (or activates)
      // its tab on every render — the route is the single sync
      // point, so the tabs and the top row can never drift.
      wbOpenWsTab('plan:' + state.floor);
      // Navigation (31 Dec): remember the plan floor on EVERY
      // render, not only in the route body above — a storey-button
      // tap re-renders in place (the outer body does not re-run),
      // so without this "Back to Editor" returned to the floor the
      // route was first opened on, not the floor the user is on.
      wbState.lastEditorFloor = state.floor;
      wbState.lastEditorProjectId = project.id;
      // Stage F — the layer toggles live in wbState (the keyboard
      // shortcuts write them too), so re-sync on every render or a
      // shortcut change would be wiped by the next re-render.
      state.layers = Object.assign(wbDefaultPlanLayers(), wbState.planLayers || state.layers);
      var lay = currentLayout();
      // Room labels on this floor, for the counter under the plan.
      var labelCount = { labelled: 0, total: 0 };
      try {
        if (A2S.labels && A2S.labels.labelledCount) labelCount = A2S.labels.labelledCount(project, state.floor);
      } catch (e) { /* counts stay 0 */ }
      var newCols = (lay.columns || []).filter(function (c) { return c.status === 'new'; });
      var contHTML = newCols.length
        ? '<button type="button" class="a2s-btn" data-act="continuity">New columns: ' + newCols.length + '</button>'
        : '<span class="a2s-muted" style="font-size:13px">All columns continue through this floor.</span>';
      var html = wbShellOpen(project, 'editor', ctx, { layouts: state.layouts }) +
        // Stitch worksheet (31 Dec): the grid-paper area holds the
        // drawing and nothing else — ONE compact top row (view tabs
        // left, storey buttons right, both above the drawing), the
        // tool rail pinned to the left edge, and the plan as a white
        // sheet centred below. Stage 3 — NO title block on the
        // Editor: the project name lives only as the small crumb
        // in the header; the head holds only warnings / errors /
        // the one-time import report, and renders nothing at all
        // when there is nothing to say.
        // Fix round (defect 2) — the plan sheet fills the
        // worksheet width: a2s-ws-plan marks this worksheet as the
        // editor's, so the sheet-card rule below can drop the
        // 768 px cap here only (the frame / footings / roof sheets
        // keep it — their drawings are not 27 m wide).
        '<div class="a2s-ws a2s-ws-plan cad-grid-bg' + (wbState.wsTopHidden ? ' a2s-ws-top-hidden' : '') + '">' +
        (function () {
          var headHTML = warningsBanner(project.prefs) +
            (state.loadError ? '<div class="a2s-error">' + esc(state.loadError) + '</div>' : '') +
            // Stage G — the import report (Found / Cleanup / Could not
            // read) from the import that created this project, shown
            // once until dismissed.
            (project.importReport && !project.importReportDismissed ? wbImportReportHTML(project.importReport) : '');
          return headHTML ? '<div class="a2s-ws-head">' + headHTML + '</div>' : '';
        })() +
        wbWorksheetTopRowHTML('plan', project, state.layouts, state.floor) +
        '<div class="a2s-ws-body">' +
        // Stage 1 — the Stitch drawing-tool rail (48px, 32px icon
        // buttons) pinned to the left edge of the worksheet: five
        // tools (Select / Add Column / Draw Wall / Pan / Snap).
        // Draw Beam / Slab Panel navigate to the Beams / Slabs
        // pages (the B / S shortcuts); there is no beam or slab
        // drawing tool in this version. (The rail used to carry
        // More tools and a Storeys… dock opener too — both sheet
        // openers, removed 1 Jan 2027 §3.22/§3.24.)
        (function () {
          var tool = wbState.drawTool || 'select';
          function railBtn(act, icon, label, pressed) {
            return '<button type="button" class="a2s-tool-btn" data-act="' + act + '" aria-pressed="' + (pressed ? 'true' : 'false') + '" title="' + esc(label) + '" aria-label="' + esc(label) + '"><span class="material-symbols-outlined" aria-hidden="true">' + icon + '</span></button>';
          }
          return '<div class="a2s-tool-rail" role="toolbar" aria-label="Drawing tools">' +
            railBtn('select-tool', 'near_me', 'Select (V)', tool === 'select') +
            railBtn('add-col', 'crop_square', 'Add column (C)', tool === 'column') +
            railBtn('draw-wall', 'fence', 'Draw wall (W)', tool === 'wall') +
            railBtn('pan-tool', 'pan_tool', 'Pan (H)', tool === 'pan') +
            // Full-scan §3.22 — the rail is 5 tools: Select, Add
            // column, Draw wall, Pan, Snap. Beams / Slabs were
            // page links, not tools (B / S keys still open the
            // pages); Measure duplicated the panel's Dimensions
            // layer; More tools and Storeys were sheet openers
            // (their genuine controls live elsewhere — Snap here,
            // Grid / zoom / layers in the panel and the corner
            // control, the storey stack in the ribbon Model tab);
            // the collapse button is gone (the rail is one clean
            // column now; nothing to collapse to).
            // Snap is surfaced here (§5.1 SURFACE): it was inside
            // the More-tools sheet, and removing that sheet must
            // not delete a genuine control. Same toggle the sheet
            // had — flips wbState.snapOn, next render applies it.
            railBtn('snap-tool', 'magnet', 'Snap on/off', wbState.snapOn !== false) +
            '</div>';
        })() +
        '<div class="a2s-ws-sheet"><div class="a2s-ws-sheet-card">' +
        '<svg data-plan height="520" aria-label="Structural plan"></svg>' +
        '</div></div>' +
        // Stage 3 Item 2 — the member click pop-up, anchored
        // beside the clicked member (a direct child of
        // .a2s-ws-body, so its absolute left/top is body-relative).
        wbMemberPopHTML(project) +
        '</div>' + // .a2s-ws-body
        // Worker 1 follow-up, 1 Jan 2027 (A2/M1/M4) — the View
        // tool set is a STATIC footer row of the worksheet, below
        // the worksheet body and above the drawing tabs: it used
        // to be absolutely positioned inside .a2s-ws-body, where
        // it floated over the plan canvas (and, at 629 px, over
        // the storey tabs when the body collapsed). In normal
        // flow it can never cover the drawing or the tabs. Same
        // buttons, same classes and data attributes — the Fit /
        // zoom / overlay bindings and every selector still match.
        // (The member click pop-up stays inside .a2s-ws-body:
        // its absolute left/top is body-relative.)
        '<div class="a2s-plan-zoom" role="toolbar" aria-label="View tools">' +
        '<span class="a2s-section-label">View</span>' +
        '<button type="button" class="a2s-btn" data-plan-pan title="Pan (H)" aria-label="Pan (H)" aria-pressed="' + (((wbState.drawTool || 'select') === 'pan') ? 'true' : 'false') + '"><span class="material-symbols-outlined" aria-hidden="true">pan_tool</span>Pan</button>' +
        '<button type="button" class="a2s-btn" data-plan-fit title="Fit the plan to the canvas" aria-label="Fit the plan to the canvas"><span class="material-symbols-outlined" aria-hidden="true">fit_screen</span>Fit</button>' +
        '<button type="button" class="a2s-btn" data-plan-zoom-out title="Zoom out" aria-label="Zoom out"><span class="material-symbols-outlined" aria-hidden="true">remove</span></button>' +
        '<span class="a2s-plan-zoom-pct" data-plan-zoom aria-live="polite">100%</span>' +
        '<button type="button" class="a2s-btn" data-plan-zoom-in title="Zoom in" aria-label="Zoom in"><span class="material-symbols-outlined" aria-hidden="true">add</span></button>' +
        // Storey overlay (J1, 1 Jan 2027, owner-explicit addition —
        // an allowed exception to "follow Stitch as it is", like
        // the command line): a visible toggle in the labelled View
        // tool set, not hidden in a menu. When on, the other
        // storeys ghost over this plan and columns with no column
        // below are ringed. Per-session view setting, never saved
        // into the project. Same 12px .a2s-btn as the rest of the
        // set (the cluster's existing Stitch-token styling).
        '<button type="button" class="a2s-btn" data-plan-overlay title="Overlay the other storeys (ghosted) to compare column positions" aria-label="Overlay storeys" aria-pressed="' + (wbState.overlayStoreys ? 'true' : 'false') + '"><span class="material-symbols-outlined" aria-hidden="true">layers</span>Overlay storeys</button>' +
        '<span class="a2s-plan-cursor" data-plan-cursor aria-live="polite"></span>' +
        '</div>' +
        // Drawing tabs (31 Dec): the tab bar is the bottom edge of
        // the worksheet, just above the command line.
        wbWsTabsHTML() +
        '</div>' + // .a2s-ws
        // Stitch (31 Dec): the continuity line lives in the status
        // bar, passed as statusExtra; "Rooms Labelled" is text in
        // the right panel, not a status-bar span.
        '</div>' + wbShellClose(project, 'editor', ctx, { panelHTML: panelHTML(), statusExtra: contHTML });
      rootEl.innerHTML = html;

      // Plan canvas
      var svg = rootEl.querySelector('[data-plan]');
      // Structure-tree highlight for this floor (31 Dec).
      var hg = wbState.highlightGroup;
      // Stage 3 Item 1 — the View tool set's live %: one
      // sync point for the readout, fed by every zoom path (wheel,
      // pinch, keys, buttons, ribbon Fit/Zoom). Always a real
      // finite value, never "—%".
      function syncPlanZoom(pct) {
        var el = rootEl.querySelector('[data-plan-zoom]');
        if (!el) return;
        var p = (pct != null && isFinite(pct)) ? Math.round(pct) : null;
        if (p == null) {
          try { if (planHandle && planHandle.zoomPct) p = Math.round(planHandle.zoomPct()); } catch (e) { /* fall through */ }
        }
        if (p == null || !isFinite(p)) p = 100;
        el.textContent = p + '%';
      }
      try {
        planHandle = A2S.planview.renderPlan(svg, wbEffectiveFloor(project, state.floor), lay, {
          selectedId: state.selected ? state.selected.id : null,
          selectedBeamId: state.selectedBeam ? state.selectedBeam.id : null,
          highlightNew: state.highlightNew,
          // Structure tree (31 Dec): the group the tree is
          // highlighting on this floor draws amber.
          highlightColIds: hg && hg.kind === 'column' && hg.floorIndex === state.floor ? hg.ids : null,
          highlightBeamIds: hg && hg.kind === 'beam' && hg.floorIndex === state.floor ? hg.ids : null,
          highlightWalls: !!(hg && hg.kind === 'wall' && hg.floorIndex === state.floor),
          highlightRoomIdxs: hg && hg.kind === 'slab' && hg.floorIndex === state.floor ? hg.ids : null,
          highlightStairs: !!(hg && hg.kind === 'stair' && hg.floorIndex === state.floor),
          layers: state.layers,
          onLayerChange: function (layers) { state.layers = layers; wbState.planLayers = layers; },
          onGridChange: function (on) { wbState.gridOn = !!on; },
          drawTool: wbState.drawTool || 'select',
          // Stage 2 — the snap toggle (More tools): off means the
          // tap places exactly where tapped (0.05 m grid only).
          snap: wbState.snapOn !== false,
          // Stage H — the plan pan/zoom survives a tab switch and
          // every editor re-render: planview reports the live view
          // through onViewChange and this render passes it back as
          // initialView (per project + floor, session only).
          initialView: wbGetPlanView(project, state.floor),
          // Stage 3 — the plan REPORTS its fitted zoom to the
          // status bar (the live site showed "Zoom —%" forever:
          // the editor saved the view but never told the status
          // bar). The crosshair starts at the viewport centre,
          // so the X/Y readout shows that real centre point until
          // the mouse moves over the plan.
          onViewChange: function (v) {
            wbSavePlanView(project, state.floor, v);
            if (v && isFinite(v.ratio)) { wbSetZoom(v.ratio * 100); syncPlanZoom(v.ratio * 100); }
            if (v && isFinite(v.cx) && isFinite(v.cy) && !wbState.cursor) wbSetCursor(v.cx, v.cy);
          },
          // Stage 3 Item 1 — the plan origin (the A/1 grid corner):
          // the status-bar X/Y are measured from it, so store it
          // and re-display the cursor the moment it arrives.
          onOrigin: function (o) {
            if (o && isFinite(o.x) && isFinite(o.y)) {
              wbState.planOrigin = { x: o.x, y: o.y };
              if (wbState.cursor) wbSetCursor(wbState.cursor.x, wbState.cursor.y);
            }
          },
          // Stage F — Room Loads (real imposed loads per room) and
          // Moment Curves (the selected beam's real support +
          // midspan moments) are plan layers, fed from the live
          // run — never hardcoded, never invented.
          roomLoads: wbRoomLoads(project, state.floor),
          momentCurve: state.selectedBeam ? wbMomentCurveFor(project, state.selectedBeam, state.floor) : null,
          // Storey overlay (J1): the other storeys' real data, or
          // null when the toggle is off (single-storey plan).
          overlay: wbStoreyOverlay(project, state.layouts, state.floor),
          labelMode: true,
          // Workbench status bar: live cursor X/Y + zoom %.
          onCursorMove: function (m) {
            wbSetCursor(m.x, m.y);
            if (planHandle && planHandle.zoomPct) { var zp = planHandle.zoomPct(); wbSetZoom(zp); syncPlanZoom(zp); }
          },
          onRoomClick: function (ri, pt) {
            // Stage 3 Item 2 — a room tap now selects the slab and
            // opens the small pop-up (the slab IS the room panel on
            // the plan); the label picker moved to the pop-up's
            // Label button, and the Rooms list modal still labels
            // directly. A room with no slab panel opens the pop-up
            // on the room itself, with the Label button.
            var a = wbPopAnchorFor(rootEl, pt);
            var slabId = wbSlabIdForRoom(project, state.floor, ri);
            wbState.highlightGroup = null;
            state.selected = null; state.selectedBeam = null;
            if (slabId) {
              wbState.selection = { kind: 'slab', id: slabId, floorIndex: state.floor, projectId: project.id };
              wbState.memberPop = { kind: 'slab', id: slabId, floorIndex: state.floor, ax: a.ax, ay: a.ay, roomIndex: ri };
            } else {
              wbState.selection = { kind: 'room', id: 'room:' + ri, floorIndex: state.floor, roomIndex: ri, projectId: project.id };
              wbState.memberPop = { kind: 'room', id: 'room:' + ri, floorIndex: state.floor, ax: a.ax, ay: a.ay, roomIndex: ri };
            }
            render();
          },
          onColumnClick: function (col, pt) {
            wbState.highlightGroup = null; state.selected = col; state.selectedBeam = null;
            wbState.selection = { kind: 'column', id: col.id, floorIndex: state.floor, projectId: project.id };
            // Stage 3 Item 2 — the tap opens the small pop-up
            // beside the column (anchored at the click point), not
            // the Properties panel.
            var a = wbPopAnchorFor(rootEl, pt);
            wbState.memberPop = { kind: 'column', id: col.id, floorIndex: state.floor, ax: a.ax, ay: a.ay };
            render();
          },
          onBeamClick: function (bm, pt) {
            wbState.highlightGroup = null; state.selectedBeam = bm; state.selected = null;
            wbState.selection = { kind: 'beam', id: bm.id, floorIndex: state.floor, projectId: project.id };
            // Stage 3 Item 2 — the tap opens the small pop-up
            // beside the beam, not the Properties panel.
            var a = wbPopAnchorFor(rootEl, pt);
            wbState.memberPop = { kind: 'beam', id: bm.id, floorIndex: state.floor, ax: a.ax, ay: a.ay };
            render();
          },
          onWallClick: function (wi, pt) {
            // Stage 3 Item 2 — walls are tappable now: the tap
            // opens the small pop-up with the wall's length,
            // thickness and wall weight (walls are not designed
            // members — no PASS/FAIL, no section edit).
            wbState.highlightGroup = null; state.selected = null; state.selectedBeam = null;
            wbState.selection = { kind: 'wall', id: 'wall:' + wi, floorIndex: state.floor, wallIndex: wi, projectId: project.id };
            var a = wbPopAnchorFor(rootEl, pt);
            wbState.memberPop = { kind: 'wall', id: 'wall:' + wi, floorIndex: state.floor, wallIndex: wi, ax: a.ax, ay: a.ay };
            render();
          },
          onStairClick: function (fi2, pt) {
            // Stage 3 Item 2 — a stair flight (or its landing)
            // opens the small pop-up. The stair id follows the
            // design run's convention: ST{fi+1}-F{idx+1}, where
            // idx is the flight's index in floor.stairs.
            var sid = 'ST' + (state.floor + 1) + '-F' + (fi2 + 1);
            wbState.highlightGroup = null; state.selected = null; state.selectedBeam = null;
            wbState.selection = { kind: 'stair', id: sid, floorIndex: state.floor, projectId: project.id };
            var a = wbPopAnchorFor(rootEl, pt);
            wbState.memberPop = { kind: 'stair', id: sid, floorIndex: state.floor, ax: a.ax, ay: a.ay };
            render();
          },
          onColumnDragEnd: function (col, x, y, offWall) {
            project.overrides = project.overrides || {};
            project.overrides.movedColumns = project.overrides.movedColumns || {};
            project.overrides.movedColumns[col.id] = { x: x, y: y };
            saveProject(project);
            var midMsg = midRoomToast(col.id, x, y);
            if (midMsg) toast(ctx, midMsg);
            else if (offWall) toast(ctx, 'Column ' + col.id + ' moved off the wall — move it back onto a wall or an intersection.');
            else toast(ctx, 'Column ' + col.id + ' moved to ' + fmtNum(x, 2) + ' m, ' + fmtNum(y, 2) + ' m.');
            state.layouts = computeLayouts(project);
            state.selected = null;
            state.selectedBeam = null;
            wbState.selection = null;
            render();
          },
          onDrawColumn: function (x, y) { placeColumn(x, y); },
          onDrawWall: function (x1, y1, x2, y2) { placeWall(x1, y1, x2, y2); },
          onDrawStart: function (kind) {
            if (kind === 'wall') toast(ctx, 'Wall: first end set — tap the second end (or drag to it).');
          },
          onDrawInvalid: function (reason) {
            if (reason === 'wall-too-short') toast(ctx, 'Wall too short — tap two points at least 0.5 m apart.');
          },
          onBackgroundClick: function () { wbState.highlightGroup = null; wbState.memberPop = null; if (state.selected || state.selectedBeam || wbState.selection) { state.selected = null; state.selectedBeam = null; wbState.selection = null; render(); } }
        });
        // Stage F — the keyboard shortcuts and the ribbon talk to
        // this handle (draw tool, layers, light paper, zoom).
        if (planHandle) wbState.planHandle = planHandle;
      } catch (e) {
        svg.outerHTML = '<div class="a2s-error">Plan could not be drawn: ' + esc(e.message) + '</div>';
      }
      // Fix round (defect 2) — the svg fills the worksheet: measure
      // the worksheet body after layout (and whenever it resizes —
      // ribbon / tree / panel toggles change it with no window
      // resize) and size the plan to fit, the frame's setHeight
      // pattern. 140px leaves room for the sheet + card padding and
      // the legend below the drawing; the plan re-fits, keeping the
      // user's view across the resize (setHeight). Called
      // synchronously after render (no 520px flash on first paint),
      // then on rAF + ResizeObserver.
      // Fix round 3 Worker 4 (J1, 2 Jan 2027) — while the storey
      // overlay is on, the legend is taller than the static key
      // (three count lines: ~129 px at 393 px, ~121 px at desktop),
      // so the 140 px allowance left its last line ~15 px below
      // the fold of the scrollable sheet at 393 px — visible only
      // after scrolling the sheet, i.e. hunting. Leave 180 px
      // instead while the overlay is on, so the whole legend fits
      // without scrolling at desktop and 393 px (measured in
      // headless Chromium after the change: at 393 px the legend
      // bottom is 609.5 against the sheet bottom 631, and every
      // count line's centre hits the line itself; at desktop the
      // legend bottom is 630.8, in-viewport). Overlay off keeps
      // 140 (the plan returns to full height). The fit itself is
      // untouched — only the room left for the legend changes.
      // Many-storey caveat: each extra ghost floor adds one count
      // line (~20 px at 393 px), so a 5+-storey legend can still
      // need a small sheet scroll for its last line; the lead (this
      // floor's count) is always fully visible.
      function fitPlanHeight() {
        if (wbState.planHandle !== planHandle || !planHandle || !planHandle.setHeight) return;
        var wsBody = rootEl.querySelector('.a2s-ws-body');
        var h = wsBody ? wsBody.clientHeight : 0;
        if (h > 200) planHandle.setHeight(h - (wbState.overlayStoreys ? 180 : 140));
      }
      fitPlanHeight();
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(function () { fitPlanHeight(); });
      }
      if (typeof ResizeObserver !== 'undefined') {
        try {
          var wsBodyObs = rootEl.querySelector('.a2s-ws-body');
          if (wsBodyObs) {
            var planRO = new ResizeObserver(function () { fitPlanHeight(); });
            planRO.observe(wsBodyObs);
          }
        } catch (e) { /* ResizeObserver is best-effort */ }
      }

      // Storey tabs
      rootEl.querySelectorAll('[data-floor]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.floor = Number(b.getAttribute('data-floor'));
          state.selected = null;
          state.selectedBeam = null;
          wbState.selection = null;
          state.highlightNew = false;
          wbState.drawTool = 'select';
          render();
        });
      });
      // Stage G — dismiss the import report (stored, so it stays
      // dismissed on reload).
      rootEl.querySelectorAll('[data-import-report-dismiss]').forEach(function (b) {
        b.addEventListener('click', function () {
          project.importReportDismissed = true;
          try { storeAPI().saveProject(project); } catch (e) { /* dismissal is best-effort */ }
          render();
        });
      });
      // The tablist scrolls horizontally for many storeys — keep the
      // active tab in view after every render.
      var activeTab = rootEl.querySelector('[data-floor="' + state.floor + '"]');
      if (activeTab && activeTab.scrollIntoView) {
        try { activeTab.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) { /* older browsers */ }
      }

      // The Worksheet Rule — Regenerate, Rooms and Label rooms
      // moved to the ribbon Model tab. They run through the editor
      // delegate registry (same handlers the toolbar used); the
      // ribbon dispatch calls them, so a ribbon tab-switch
      // re-render still finds them. Removal Worker A (1 Jan 2027,
      // §3.13/§3.24 MERGE) — Layout settings and Reset layout are
      // gone: the layout fields (spans, sizes) live in Design
      // conditions now, and Reset layout's bulk undo is redundant
      // — Stage H per-wall / per-column removal covers hand
      // items, and a moved column is dragged back.
      // The continuity chip lives in the status bar now, still
      // bound here (it is inside the same root).
      var roomsListFn = function () {
        var floor = currentFloor();
        var ls = null;
        try { ls = loadsSettings(project); } catch (e) { ls = null; }
        openRoomListModal({
          title: 'Rooms — ' + floor.name,
          note: 'Tap a room to label it. Only closed rooms are listed.',
          rooms: (floor.rooms || []).map(function (r, ri) { return { index: ri, name: r.name, type: r.type }; }),
          stairUse: (ls && ls.stairUse) || 'dwelling',
          currentLabel: function (ri) { return A2S.labels ? A2S.labels.getLabel(project, state.floor, ri) : null; },
          onSelect: function (ri) { openLabelForEditor(ri); }
        });
      };
      wbState.editorActions = {
        'regenerate': function () { doRegenerate(rootEl.querySelector('[data-wb-act="regenerate"]')); }
      };
      // Stitch (31 Dec): "Rooms" is text in the right panel — the
      // Rooms Labelled button opens the room-list labelling modal.
      // The ribbon no longer carries Rooms / Label rooms.
      var roomsBtn = rootEl.querySelector('[data-act="rooms-list"]');
      if (roomsBtn) roomsBtn.addEventListener('click', roomsListFn);
      var contBtn = rootEl.querySelector('[data-act="continuity"]');
      if (contBtn) contBtn.addEventListener('click', openContinuityModal);
      // Full-scan §3.20 — the panel's Warnings button is removed
      // (its binding is gone with it; the warnings modal itself
      // is a §3.24 sheet, queued for removal whole).
      // The Worksheet Rule — LAYER VISIBILITY in the panel: every
      // layer toggle and the Grid toggle, bound here (the panel is
      // inside this root; the writers re-sync aria-pressed).
      rootEl.querySelectorAll('[data-layer]').forEach(function (b) {
        b.addEventListener('click', function () {
          wbApplyPlanLayer(b.getAttribute('data-layer'), ctx);
        });
      });
      rootEl.querySelectorAll('[data-wb-grid-toggle]').forEach(function (b) {
        b.addEventListener('click', function () { wbApplyGrid(ctx); });
      });
      // Stage H — per-wall / per-column removal, from the panel's
      // "Added on this floor" list (the Stage F gap).
      rootEl.querySelectorAll('[data-remove-hand-wall]').forEach(function (b) {
        b.addEventListener('click', function () { removeHandWall(Number(b.getAttribute('data-remove-hand-wall'))); });
      });
      rootEl.querySelectorAll('[data-remove-hand-col]').forEach(function (b) {
        b.addEventListener('click', function () { removeHandColumn(b.getAttribute('data-remove-hand-col')); });
      });
      // The shell owns the properties panel now (its Close button
      // and the floating Properties button live in wbShellClose and
      // are bound by bindWorkbench below) — nothing to bind here.

      // Actions
      // Stage 1 — the drawing-tool rail. Select / Add column /
      // Draw wall / Pan are the draw tools (one writer,
      // wbState.drawTool); Beams / Slabs navigate (the B / S
      // shortcuts); Measure toggles the Dimensions plan layer (D).
      var selectBtn = rootEl.querySelector('[data-act="select-tool"]');
      if (selectBtn) selectBtn.addEventListener('click', function () { wbApplyDrawTool('select', ctx); });
      // Full-scan §3.22 — the rail's Beams / Slabs page links and
      // Measure button are removed (B / S keys still open the pages;
      // Dimensions lives in the panel's layer list), so their
      // bindings are gone with them.
      var addBtn = rootEl.querySelector('[data-act="add-col"]');
      if (addBtn) addBtn.addEventListener('click', function () {
        wbApplyDrawTool((wbState.drawTool || 'select') === 'column' ? 'select' : 'column', ctx);
      });
      var wallBtn = rootEl.querySelector('[data-act="draw-wall"]');
      if (wallBtn) wallBtn.addEventListener('click', function () {
        wbApplyDrawTool((wbState.drawTool || 'select') === 'wall' ? 'select' : 'wall', ctx);
      });
      var panBtn = rootEl.querySelector('[data-act="pan-tool"]');
      if (panBtn) panBtn.addEventListener('click', function () {
        wbApplyDrawTool((wbState.drawTool || 'select') === 'pan' ? 'select' : 'pan', ctx);
      });
      // Snap, surfaced on the rail (§5.1 SURFACE — it was inside
      // the More-tools sheet). The same toggle the sheet had: flip
      // wbState.snapOn and toast the state; the next plan render
      // applies it (the sheet's toggle did not re-render either).
      var snapBtn = rootEl.querySelector('[data-act="snap-tool"]');
      if (snapBtn) snapBtn.addEventListener('click', function () {
        wbState.snapOn = wbState.snapOn === false;
        snapBtn.setAttribute('aria-pressed', String(wbState.snapOn !== false));
        toast(ctx, wbState.snapOn !== false ? 'Snap on — taps pull to wall ends and intersections.' : 'Snap off — taps place exactly where you tap (0.05 m grid only).');
      });
      // The Worksheet Rule — the canvas toolbar is gone: Run
      // analysis / Failures / Warnings live in the ribbon Design
      // tab, Loads in the ribbon Loads tab, Shortcuts + Undo /
      // Redo in the ribbon Home tab, the member search in the
      // panel head, and zoom in the View tool set in the
      // worksheet (bound where it lives, below). They are all bound
      // where they live now (wbBindRibbonActions, bindWorkbench,
      // the plan handle) — nothing to bind here.
      // Full-scan §3.22 — the More-tools sheet and Storey stack
      // buttons are removed from the rail (Snap is above; the
      // storey stack opens from the ribbon Model tab), so their
      // bindings are gone with them. Removal Worker A (1 Jan
      // 2027, §3.13) — Reset layout is gone too, with the
      // layout-settings modal; the overflow menu went with the
      // toolbar.
      var verifyBtn = rootEl.querySelector('[data-act="verify"]');
      if (verifyBtn) verifyBtn.addEventListener('click', function () {
        // Fast, but still busy-guarded: a double-tap cannot verify
        // twice. The re-render destroys the button, so no restore
        // is needed on the success path.
        setBusy(verifyBtn, true, 'Verifying…');
        verifyColumn(project, state.selected.id, ctx);
        state.layouts = computeLayouts(project);
        render();
      });
      // Full-scan §3.20 — the Delete column button is removed
      // (its binding is gone with it; deleteColumn stays as a
      // function for Regenerate / layout paths that use it).

      // Workbench: the status-bar zoom % is seeded now (zoom
      // changes via keyboard / wheel / pinch report through
      // onCursorMove + onViewChange). The View tool set
      // (+/−/Fit) steps the same plan handle, and its % readout
      // syncs from the same source — one sync point, syncPlanZoom.
      if (planHandle && planHandle.zoomPct) { wbSetZoom(planHandle.zoomPct()); syncPlanZoom(planHandle.zoomPct()); }
      (function () {
        // Fix round W6 (C6): the View set's Pan button is the
        // same toggle as the rail's Pan — same writer
        // (wbApplyDrawTool), same toast, same pressed state.
        var pan2 = rootEl.querySelector('[data-plan-pan]');
        if (pan2) pan2.addEventListener('click', function () { wbApplyDrawTool((wbState.drawTool || 'select') === 'pan' ? 'select' : 'pan', ctx); });
        var zi = rootEl.querySelector('[data-plan-zoom-in]');
        if (zi) zi.addEventListener('click', function () { if (planHandle) { planHandle.zoomIn(); var zp = planHandle.zoomPct(); wbSetZoom(zp); syncPlanZoom(zp); } });
        var zo = rootEl.querySelector('[data-plan-zoom-out]');
        if (zo) zo.addEventListener('click', function () { if (planHandle) { planHandle.zoomOut(); var zp = planHandle.zoomPct(); wbSetZoom(zp); syncPlanZoom(zp); } });
        var zf = rootEl.querySelector('[data-plan-fit]');
        if (zf) zf.addEventListener('click', function () { if (planHandle) { planHandle.fit(); var zp = planHandle.zoomPct(); wbSetZoom(zp); syncPlanZoom(zp); } });
        // Storey overlay (J1): the toggle flips the per-session
        // view setting and re-renders the editor, so the plan
        // rebuilds with (or without) the ghosted storeys. Nothing
        // is written to the project — the toggle is a view setting,
        // not model data.
        var ov = rootEl.querySelector('[data-plan-overlay]');
        if (ov) ov.addEventListener('click', function () {
          wbState.overlayStoreys = !wbState.overlayStoreys;
          toast(ctx, wbState.overlayStoreys ? 'Storey overlay on — the other floors show ghosted; columns with no column below are ringed.' : 'Storey overlay off — single-storey plan.');
          render();
        });
      })();
      // The shell (ribbon, tree, panel, command line, status bar)
      // is bound last.
      // Stage D — viewport tabs (2D Plan is this tab; the others
      // open the same workspace on that view, same storey).
      wbBindViewportTabs(rootEl, project, 'plan', ctx, state.floor);
      bindWorkbench(rootEl, project, 'editor', ctx);
      // Stage 3 — the first paint reports the view before the
      // status elements are bound, so refresh the live readouts
      // from the fitted plan now (Zoom % + the viewport centre as
      // the crosshair start — never blanks on first load).
      if (planHandle && planHandle.zoomPct) {
        var zp3 = planHandle.zoomPct();
        if (isFinite(zp3)) { wbSetZoom(zp3); syncPlanZoom(zp3); }
      }
      // Stage 3 — the status elements are fresh in this render,
      // so re-assert the cursor readout into them: the saved value
      // (or the viewport centre when there is none yet). Without
      // this a re-render keeps the span's empty initial text.
      if (wbState.cursor) wbSetCursor(wbState.cursor.x, wbState.cursor.y);
      else {
        var pv3 = wbGetPlanView(project, state.floor);
        if (pv3 && isFinite(pv3.cx) && isFinite(pv3.cy)) wbSetCursor(pv3.cx, pv3.cy);
      }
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

    // Stage H — per-wall / per-column removal (the Stage F gap:
    // a hand wall could only go via Reset layout — removed
    // 1 Jan 2027, §3.13). The confirm is the in-app one, as for
    // Delete column; the removal re-runs the layout and is
    // audit-recorded with the engineer's name, like the
    // placement was.
    function removeHandWall(idx) {
      if (wbCheckerBlocksEdit(ctx)) return;
      var w = (wbAddedWalls(project, state.floor) || [])[idx];
      if (!w) return;
      var len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      confirmDlg(ctx, 'Remove this hand-drawn wall (' + fmtNum(len, 2) + ' m)? The layout and loads re-run without it.', 'Remove wall').then(function (ok) {
        if (!ok) return;
        project = wbFreshProject(project);
        var list = (project.overrides && project.overrides.addedWalls && project.overrides.addedWalls[state.floor]) || [];
        var at = -1;
        list.forEach(function (lw, i) { if (at === -1 && lw.x1 === w.x1 && lw.y1 === w.y1 && lw.x2 === w.x2 && lw.y2 === w.y2) at = i; });
        if (at === -1) { toast(ctx, 'That wall is already gone.'); render(); return; }
        list.splice(at, 1);
        wbRecordAudit(project, 'model', 'Hand-drawn wall removed by ' + (wbEngineerName(project) || 'engineer') + ' — ' + fmtNum(w.x1, 2) + ' m, ' + fmtNum(w.y1, 2) + ' m → ' + fmtNum(w.x2, 2) + ' m, ' + fmtNum(w.y2, 2) + ' m (' + fmtNum(len, 2) + ' m) on ' + currentFloor().name);
        saveProject(project);
        try { state.layouts = computeLayouts(project); } catch (e) { /* keep the old layout */ }
        saveProject(project); // persist any override remap from the re-run
        toast(ctx, 'Wall removed — layout and loads re-run.');
        render();
      });
    }
    function removeHandColumn(id) {
      if (wbCheckerBlocksEdit(ctx)) return;
      var col = null;
      (currentLayout().columns || []).forEach(function (c) { if (c.id === id) col = c; });
      if (!col) return;
      confirmDlg(ctx, 'Remove hand-placed column ' + col.id + '? The layout and loads re-run without it.', 'Remove column').then(function (ok) {
        if (!ok) return;
        project = wbFreshProject(project);
        deleteColumn(col);
        if (wbState.selection && wbState.selection.id === id) wbState.selection = null;
        state.selected = null;
        try { state.layouts = computeLayouts(project); } catch (e) { /* keep the old layout */ }
        saveProject(project); // persist any override remap from the re-run
        toast(ctx, 'Column ' + col.id + ' removed — layout and loads re-run.');
        render();
      });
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
      // Stage H — a deletion is a model event: record it, as the
      // placement is recorded (the inspector's Delete column used
      // to leave no trail at all).
      wbRecordAudit(project, 'model', 'Column ' + col.id + ' deleted by ' + (wbEngineerName(project) || 'engineer') + ' on ' + currentFloor().name);
      saveProject(project);
    }

    render();
  };

  /* ---------- Frame view ---------- */
  A2S.routes['app/project/:id/frame'] = function (rootEl, ctx) {
    injectStyle();
    var project = loadProjectOrError(rootEl, ctx, 'frame');
    if (!project) return;
    // Drawing tabs (31 Dec): the 3D Frame opens (or activates) its
    // tab — the route is the single sync point.
    // Frame audit #5 — a tab for EVERY storey drawing, not just
    // the two that happen to be open: Ground, 2nd, 3rd, 3D Frame,
    // Footings, Roof Truss, in that order, with the frame active.
    (project.storeys || []).forEach(function (f, i) { wbOpenWsTab('plan:' + i, false); });
    wbOpenWsTab('frame');
    wbOpenWsTab('footings', false);
    wbOpenWsTab('roof', false);
    // Stage 3 Item 2 (finding 6) — the tree default-open moved
    // to wbShellOpen, so it applies to every route (the frame was
    // the only one that set it, and the editor opened with the
    // tree collapsed even at full desktop width).
    var layouts = null, loadError = '';
    try { layouts = computeLayouts(project); } catch (e) { loadError = e.message; layouts = []; }
    var html = wbShellOpen(project, 'frame', ctx, { layouts: layouts }) +
      // Stitch worksheet (31 Dec): grid paper, ONE compact top row
      // (view tabs only — the frame shows all floors), the frame as
      // a white sheet centred below. No toolbar row, nothing
      // floating over the drawing — except the 3D navigation widget
      // and the compact Fit/Zoom cluster, the two floating controls
      // allowed, and only in this view. Stage 3 — no title block and no help
      // paragraph above the frame either: the rotate help lives in
      // the Shortcuts sheet and the ribbon View tab.
      '<div class="a2s-ws a2s-ws-frame cad-grid-bg' + (wbState.wsTopHidden ? ' a2s-ws-top-hidden' : '') + '">' +
      (function () {
        var headHTML = warningsBanner(project.prefs) +
          (loadError ? '<div class="a2s-error">' + esc(loadError) + '</div>' : '');
        return headHTML ? '<div class="a2s-ws-head">' + headHTML + '</div>' : '';
      })() +
      wbWorksheetTopRowHTML('frame', project, layouts, 0) +
      '<div class="a2s-ws-body">' +
      '<div class="a2s-ws-sheet"><div class="a2s-ws-sheet-card"><div data-frame></div></div></div>' +
      // Stage 3 Item 2 — the member click pop-up, anchored beside
      // the clicked frame member (rendered here when the route
      // loads with a pop-up already set, e.g. after an Apply).
      wbMemberPopHTML(project) +
      // 3D navigation widget (31 Dec, AutoCAD ViewCube-style): the
      // ONE floating control on the worksheet, only in 3D view. The
      // cube turns as the model orbits; clicking a face snaps the
      // view to Top / Front / Side / Isometric. Hidden on the phone.
      '<div class="a2s-navcube" role="toolbar" aria-label="3D navigation">' +
      '<div class="a2s-navcube-scene"><div class="a2s-navcube-cube" data-navcube>' +
      '<button type="button" class="a2s-navcube-face a2s-navcube-top" data-navcube-face="top">Top</button>' +
      '<button type="button" class="a2s-navcube-face a2s-navcube-front" data-navcube-face="front">Front</button>' +
      '<button type="button" class="a2s-navcube-face a2s-navcube-right" data-navcube-face="side">Side</button>' +
      // Follow-up round Worker 4 (A1/F2): the cube is a COMPLETE
      // cube — its far faces (Back / Left / Bottom) exist as
      // visual faces only. They carry no data-navcube-face, so a
      // tap on them never snaps (the tap reads the face under the
      // pointer, and these have none), and the CSS gives them no
      // pointer events. Without them the cube fell apart when
      // orbited past 90°: only Top/Front painted and the far side
      // was a hole showing the sheet behind it.
      '<span class="a2s-navcube-face a2s-navcube-back" aria-hidden="true"></span>' +
      '<span class="a2s-navcube-face a2s-navcube-left" aria-hidden="true"></span>' +
      '<span class="a2s-navcube-face a2s-navcube-bottom" aria-hidden="true"></span>' +
      '</div></div>' +
      // Full-scan §3.23 — Bottom / Back / Left were aliases of Top
      // / Front / Side (same preset); the cube keeps Top / Front /
      // Side + Iso.
      '<button type="button" class="a2s-navcube-iso" data-navcube-face="iso">Iso</button>' +
      '<div class="a2s-navcube-label" data-navcube-label>Isometric</div>' +
      '</div>' +
      // Frame audit #4 — visible Fit / Zoom +/− and a hint: the
      // orbit/zoom affordances, with the live zoom % (the cube is
      // no longer the only affordance).
      // Fix round W6 (C6): the frame's corner control carries
      // the same visible "View" label as the plan's, so the view
      // tool set reads as one labelled set on both worksheets.
      // (No Pan button here: the frame pans by drag; the plan's
      // Pan is a draw-tool mode and lives on the plan only.)
      '<div class="a2s-frame-controls" role="toolbar" aria-label="View tools">' +
      '<span class="a2s-section-label">View</span>' +
      '<button type="button" class="a2s-btn" data-frame-fit title="Fit the frame to the canvas"><span class="material-symbols-outlined" aria-hidden="true">fit_screen</span>Fit</button>' +
      '<button type="button" class="a2s-btn" data-frame-zoom-out title="Zoom out" aria-label="Zoom out"><span class="material-symbols-outlined" aria-hidden="true">remove</span></button>' +
      '<span class="a2s-frame-zoom" data-frame-zoom aria-live="polite">100%</span>' +
      '<button type="button" class="a2s-btn" data-frame-zoom-in title="Zoom in" aria-label="Zoom in"><span class="material-symbols-outlined" aria-hidden="true">add</span></button>' +
      // Removal Worker A (1 Jan 2027, §5.1 SURFACE) — the frame
      // display toggles live here now, in the corner cluster with
      // Fit / Zoom (they were the ribbon View tab's only group;
      // the tab is gone). Pressed state from wbState, same as
      // the ribbon had it.
      '<button type="button" class="a2s-btn" data-frame-wireframe aria-pressed="' + (wbState.frameWireframe === true) + '" title="Toggle wireframe"><span class="material-symbols-outlined" aria-hidden="true">grid_3x3</span>Wireframe</button>' +
      '<button type="button" class="a2s-btn" data-frame-slabs aria-pressed="' + (wbState.frameSlabsOn !== false) + '" title="Toggle slabs"><span class="material-symbols-outlined" aria-hidden="true">grid_on</span>Slabs</button>' +
      '<button type="button" class="a2s-btn" data-frame-stairs aria-pressed="' + (wbState.frameStairsOn !== false) + '" title="Toggle stairs"><span class="material-symbols-outlined" aria-hidden="true">stairs</span>Stairs</button>' +
      '<span class="a2s-frame-hint">Drag to orbit · Scroll to zoom</span>' +
      '</div>' +
      '</div>' + // .a2s-ws-body
      // Drawing tabs (31 Dec): the tab bar is the bottom edge of
      // the worksheet, just above the command line.
      wbWsTabsHTML() +
      '</div>' + // .a2s-ws
      '</div>' + wbShellClose(project, 'frame', ctx);
    rootEl.innerHTML = html;
    var host = rootEl.querySelector('[data-frame]');
    // Per-storey heights: the frame draws storey elevations from
    // the project heights, so pass a copy whose storeys carry the
    // resolved per-floor heights (per-floor override → project
    // height → own height → 3.0 m).
    var frameProject = projectWithResolvedHeights(wbEffectiveProject(project));
    // Failing members draw vermilion in the frame (#93000B) — the design
    // run is best-effort here: if the gated inputs are missing the
    // frame still draws, just without the red.
    var failBeamIds = [], failColumnIds = [];
    try {
      var dr = computeDesignFor(project);
      if (dr && dr.design) {
        (dr.design.beams || []).forEach(function (m) { if (!m.pass) { failBeamIds.push(m.id); failBeamIds.push(m.floorIndex + ':' + m.id); } });
        (dr.design.columns || []).forEach(function (m) { if (!m.pass) { failColumnIds.push(m.id); failColumnIds.push(m.floorIndex + ':' + m.id); } });
      }
    } catch (e) { /* frame draws without the red */ }
    var frameHandle = null;
    // Selecting a member in the frame fills the properties panel
    // (same selection → properties behaviour as the plan). The
    // frame route does not re-render on selection — the panel is
    // refreshed in place and the frame handle re-draws the highlight.
    function onFrameSelect(kind, member, floorIdx, pt) {
      wbState.selection = { kind: kind, id: member.id, floorIndex: floorIdx || 0 };
      if (member.strip != null) wbState.selection.strip = member.strip;
      if (member.roomIndex != null) wbState.selection.roomIndex = member.roomIndex;
      if (member.flightIdx != null) wbState.selection.flightIdx = member.flightIdx;
      if (frameHandle) {
        try {
          // Defect 1 (3D click-to-inspect): highlight the member
          // actually tapped — a slab tap must NOT fall through to
          // the column select() (the old code called select() for
          // every non-beam kind, which only no-opped because no
          // column matched the slab id).
          if (kind === 'beam') frameHandle.selectBeam(member.id, floorIdx || 0);
          else if (kind === 'column') frameHandle.select(member.id, floorIdx || 0);
          else if (kind === 'slab' && member.strip != null) frameHandle.selectSlab(floorIdx || 0, member.strip);
          else if (kind === 'stair' && member.flightIdx != null) frameHandle.selectStair(floorIdx || 0, member.flightIdx);
          else if (frameHandle.deselect) frameHandle.deselect();
          if (frameHandle.zoomPct) wbSetZoom(frameHandle.zoomPct());
        } catch (e) { /* the panel still updates below */ }
      }
      // Stage 3 Item 2 — the tap opens the small pop-up beside
      // the member (placed in place: this route never re-renders
      // on selection, or the orbit would reset). The panel stays
      // closed until the user opens it.
      var a = wbPopAnchorFor(rootEl, pt);
      wbState.memberPop = { kind: kind, id: member.id, floorIndex: floorIdx || 0, ax: a.ax, ay: a.ay };
      if (member.roomIndex != null) wbState.memberPop.roomIndex = member.roomIndex;
      wbShowMemberPop(rootEl, project, 'frame', ctx);
      wbRefreshPanel(rootEl, project, 'frame', ctx);
    }
    function onFrameBackground() {
      // Stage 3 Item 2 — a tap on empty frame space closes the
      // pop-up and clears the selection (same as the plan's
      // background click).
      wbState.memberPop = null;
      wbState.selection = null;
      if (frameHandle && frameHandle.deselect) { try { frameHandle.deselect(); } catch (e) { /* highlight stays until the next render */ } }
      var pop = rootEl.querySelector('[data-wb-member-pop]');
      if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
      wbMemberPopEl = null;
      wbRefreshPanel(rootEl, project, 'frame', ctx);
    }
    try {
      frameHandle = A2S.frame3d.renderFrame(host, frameProject, layouts, {
        // Stitch (31 Dec) — the frame's own toolbar row is off:
        // the frame's own Fit/Zoom cluster lives in the
        // worksheet corner (see .a2s-frame-controls), with the
        // Wireframe / Slabs / Stairs toggles beside it (moved
        // there 1 Jan 2027, §5.1 SURFACE — the ribbon View tab
        // is gone). Only the drawing, its legend and the
        // inspector stay in the sheet.
        toolbar: false,
        failBeamIds: failBeamIds,
        failColumnIds: failColumnIds,
        verifiedIds: verifiedIds(project),
        onColumnClick: function (col, floorIdx, pt) { onFrameSelect('column', col, floorIdx, pt); },
        onBeamClick: function (beam, floorIdx, pt) { onFrameSelect('beam', beam, floorIdx, pt); },
        // Defect 1 (3D click-to-inspect): a slab tap carries the
        // tap's model (x, y) — resolve it to the room and the slab
        // panel, and open the SAME slab pop-up as the plan's room
        // tap (or the room pop-up when the room has no panel).
        // The frame draws the resolved-heights copy's floors, so
        // the room lookup reads frameProject's floor.
        onSlabClick: function (slabInfo, pt) {
          var fi = slabInfo.floorIdx || 0;
          var fl = (frameProject.storeys || [])[fi] || {};
          var roomIdx = wbPointInRoom(fl, slabInfo.x, slabInfo.y);
          if (roomIdx == null) return; // outside every room: no panel
          var slabId = wbSlabIdForRoom(project, fi, roomIdx);
          if (slabId) onFrameSelect('slab', { id: slabId, strip: slabInfo.strip, roomIndex: roomIdx }, fi, pt);
          else onFrameSelect('room', { id: 'room:' + roomIdx, roomIndex: roomIdx }, fi, pt);
        },
        // Defect 1 (3D click-to-inspect): a stair tap carries the
        // flight index — the design run names the stair
        // ST{fi+1}-F{idx+1}, the same id the plan's stair tap
        // uses, so the same stair pop-up opens.
        onStairClick: function (stairInfo, pt) {
          onFrameSelect('stair', { id: 'ST' + (stairInfo.floorIdx + 1) + '-F' + (stairInfo.flightIdx + 1), flightIdx: stairInfo.flightIdx }, stairInfo.floorIdx, pt);
        },
        onBackgroundClick: function () { onFrameBackground(); },
        // 3D navigation widget (31 Dec): the cube follows the live
        // view — mode, orbit angles and zoom, after every render —
        // and the status bar's zoom text follows the wheel zoom.
        onViewChange: function (v) { wbNavCubeUpdate(rootEl, v); if (v && isFinite(v.zoom)) wbSetZoom(v.zoom * 100); var zr = rootEl.querySelector('[data-frame-zoom]'); if (zr && v && isFinite(v.zoom)) zr.textContent = Math.round(v.zoom * 100) + '%'; },
        onVerifyBeam: function (col) {
          verifyColumn(project, col.id, ctx);
          A2S.routes['app/project/:id/frame'](rootEl, ctx); // re-render so the status updates everywhere
        }
      });
      wbState.frameHandle = frameHandle;
      // The Worksheet Rule — the canvas cluster's
      // wireframe/slabs/stairs toggles persist in wbState across
      // renders; re-apply them to the fresh handle (it is built
      // with the defaults on).
      try {
        if (wbState.frameWireframe === true) frameHandle.setWireframe(true);
        if (wbState.frameSlabsOn === false) frameHandle.setSlabs(false);
        if (wbState.frameStairsOn === false) frameHandle.setStairs(false);
      } catch (e) { /* defaults stand */ }
      // Bind the shell first so the status-bar elements exist for
      // the zoom / pending updates below.
      bindWorkbench(rootEl, project, 'frame', ctx);
      // Stage D — viewport tabs: the storey travels with the tab
      // switch (the selection's floor, else the floor the last tab
      // switch landed on, else ground).
      var vpFloor = wbState.selection ? (wbState.selection.floorIndex || 0)
        : (wbState.pendingFloor != null ? wbState.pendingFloor : 0);
      wbBindViewportTabs(rootEl, project, 'frame', ctx, vpFloor);
      if (frameHandle && frameHandle.zoomPct) wbSetZoom(frameHandle.zoomPct());
      // Frame audit #1 — the svg fills the worksheet: measure the
      // worksheet body after layout (and whenever it resizes —
      // ribbon / tree / panel toggles change it with no window
      // resize) and size the frame to fit. 140px leaves room for
      // the sheet + card padding and the legend / inspector below
      // the drawing; 560 stays the height when no size is known.
      function fitFrameHeight() {
        if (wbState.frameHandle !== frameHandle || !frameHandle || !frameHandle.setHeight) return;
        var wsBody = rootEl.querySelector('.a2s-ws-body');
        var h = wsBody ? wsBody.clientHeight : 0;
        if (h > 200) frameHandle.setHeight(h - 140);
      }
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(function () { fitFrameHeight(); });
      }
      if (typeof ResizeObserver !== 'undefined') {
        try {
          var wsBodyObs = rootEl.querySelector('.a2s-ws-body');
          if (wsBodyObs) {
            var frameRO = new ResizeObserver(function () { fitFrameHeight(); });
            frameRO.observe(wsBodyObs);
          }
        } catch (e) { /* ResizeObserver is best-effort */ }
      }
      // 3D navigation widget (31 Dec): clicking a cube face snaps
      // the view to that face; Iso resets to the isometric view.
      // wbApplyFrameView applies to the live handle on this route
      // (and carries the preset when called from another route).
      // Defect 2 (face snap, 1 Jan 2027): the per-face click
      // handlers stay for keyboard activation and synthetic
      // clicks, but a REAL tap never reaches them (see below) —
      // the snap runs on pointerup instead, and a click that
      // follows a pointerup snap on the same face is ignored for
      // 500ms so Iso (no pointer capture to retarget its click)
      // never snaps twice.
      var cubeSnapGuard = null;
      rootEl.querySelectorAll('[data-navcube-face]').forEach(function (b) {
        b.addEventListener('click', function () {
          var f = b.getAttribute('data-navcube-face');
          if (cubeSnapGuard && cubeSnapGuard.face === f && Date.now() - cubeSnapGuard.at < 500) return;
          wbApplyFrameView(project, 'frame', ctx, f);
        });
      });
      // Frame audit #4 — Fit / Zoom +/− cluster.
      rootEl.querySelectorAll('[data-frame-fit]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!frameHandle || !frameHandle.fit) return;
          frameHandle.fit();
          try { if (frameHandle.view) wbNavCubeUpdate(rootEl, frameHandle.view()); } catch (e) { /* the cube starts at Isometric */ }
          if (frameHandle.zoomPct) wbSetZoom(frameHandle.zoomPct());
        });
      });
      rootEl.querySelectorAll('[data-frame-zoom-in]').forEach(function (b) {
        b.addEventListener('click', function () { if (frameHandle && frameHandle.zoomBy) frameHandle.zoomBy(1.25); });
      });
      rootEl.querySelectorAll('[data-frame-zoom-out]').forEach(function (b) {
        b.addEventListener('click', function () { if (frameHandle && frameHandle.zoomBy) frameHandle.zoomBy(0.8); });
      });
      // Removal Worker A (1 Jan 2027, §5.1 SURFACE) — the frame
      // display toggles, bound here with Fit / Zoom. Toggles flip
      // through wbApplyFrameView (live handle on this route) and
      // return the new state, which re-syncs aria-pressed.
      ['wireframe', 'slabs', 'stairs'].forEach(function (mode) {
        rootEl.querySelectorAll('[data-frame-' + mode + ']').forEach(function (b) {
          b.addEventListener('click', function () {
            var on = wbApplyFrameView(project, 'frame', ctx, mode);
            b.setAttribute('aria-pressed', String(on));
          });
        });
      });
      // Cube correction (31 Dec): the cube itself drags to orbit —
      // left-drag AND right-click-drag rotate the model like
      // Prota's ViewCube; a plain click still snaps to the face
      // (the face buttons keep their click handlers). Right-click
      // never opens a browser menu on the cube.
      (function () {
        var cubeEl = rootEl.querySelector('[data-navcube]');
        if (!cubeEl || !frameHandle || !frameHandle.orbit) return;
        var cubeDrag = null, cubeSuppressClick = false;
        cubeEl.addEventListener('contextmenu', function (e) { if (e && e.preventDefault) e.preventDefault(); });
        cubeEl.addEventListener('click', function (e) {
          if (cubeSuppressClick) {
            cubeSuppressClick = false;
            if (e && e.preventDefault) e.preventDefault();
            if (e && e.stopPropagation) e.stopPropagation();
          }
        }, true);
        cubeEl.addEventListener('pointerdown', function (e) {
          if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
          cubeDrag = { x: e.clientX, y: e.clientY, moved: false };
          try { if (cubeEl.setPointerCapture) cubeEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
          // Defect 2 (face snap): NO preventDefault here — the old
          // one cancelled pointerdown, which suppresses the
          // compatibility click, and with pointer capture the
          // pointerup retargets to the cube, so the face button's
          // click listener never fired: tapping Front did nothing
          // while drag-to-orbit still worked (it reads pointermove
          // deltas, which capture does not affect). The harness
          // never caught it — synthetic .click() calls bypass
          // pointerdown / preventDefault / capture entirely.
        });
        cubeEl.addEventListener('pointermove', function (e) {
          if (!cubeDrag) return;
          var dx = e.clientX - cubeDrag.x, dy = e.clientY - cubeDrag.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) cubeDrag.moved = true;
          if (!cubeDrag.moved) return;
          cubeDrag.x = e.clientX; cubeDrag.y = e.clientY;
          try { frameHandle.orbit(dx, dy); } catch (err) { /* the cube still snaps */ }
        });
        function cubeEnd() {
          if (cubeDrag && cubeDrag.moved) cubeSuppressClick = true;
          cubeDrag = null;
        }
        cubeEl.addEventListener('pointerup', cubeEnd);
        cubeEl.addEventListener('pointercancel', function () { cubeDrag = null; });
        // Defect 2 (face snap): tap-to-orient runs on pointerup
        // on the outer .a2s-navcube container — it holds the cube
        // AND the Iso button (Iso is outside [data-navcube], so it
        // never had the capture problem, but it snaps through the
        // same path now). pointerdown records the face under the
        // pointer and the position; pointerup snaps when the
        // pointer did not move (<=4px) — a drag orbits instead and
        // never snaps. In a real browser the face buttons' click
        // never fires after a tap (capture retargets pointerup to
        // the cube, and the old preventDefault killed the click
        // too), so the snap cannot wait for click.
        var cubeBox = rootEl.querySelector('.a2s-navcube');
        var cubeTap = null;
        if (cubeBox) {
          cubeBox.addEventListener('pointerdown', function (e) {
            var f = (e.target && e.target.closest) ? e.target.closest('[data-navcube-face]') : null;
            cubeTap = { face: f ? f.getAttribute('data-navcube-face') : null, x: e.clientX, y: e.clientY };
          });
          cubeBox.addEventListener('pointerup', function (e) {
            if (!cubeTap || !cubeTap.face) { cubeTap = null; return; }
            var moved = Math.abs(e.clientX - cubeTap.x) + Math.abs(e.clientY - cubeTap.y);
            var face = cubeTap.face;
            cubeTap = null;
            if (moved > 4) return; // a drag: orbit, never snap
            wbApplyFrameView(project, 'frame', ctx, face);
            cubeSnapGuard = { face: face, at: Date.now() };
          });
        }
      })();
      if (frameHandle && frameHandle.view) {
        try { wbNavCubeUpdate(rootEl, frameHandle.view()); } catch (e) { /* the cube starts at Isometric */ }
      }
      // Pending navigation (ribbon View tab / command line): a view
      // preset to apply, and/or a member to select, on first paint.
      if (wbState.pendingFrameView) {
        var pv = wbState.pendingFrameView;
        wbState.pendingFrameView = null;
        wbApplyFrameView(project, 'frame', ctx, pv);
      }
      if (wbState.pendingSelection) {
        var ps = wbState.pendingSelection;
        wbState.pendingSelection = null;
        var lay = layouts[ps.floorIndex || 0] || {};
        if (ps.kind === 'beam') {
          var bm = (lay.beams || []).filter(function (b) { return b.id === ps.id; })[0] || null;
          if (bm) onFrameSelect('beam', bm, ps.floorIndex || 0);
        } else if (ps.kind === 'column') {
          var cc = (lay.columns || []).filter(function (c) { return c.id === ps.id; })[0] || null;
          if (cc) onFrameSelect('column', cc, ps.floorIndex || 0);
        }
      } else if (wbState.selection) {
        // Keep a selection made on another page (plan, tree) visible
        // when the user opens the frame.
        var sel = wbState.selection;
        var slay = layouts[sel.floorIndex || 0] || {};
        if (sel.kind === 'beam') {
          var sbm = (slay.beams || []).filter(function (b) { return b.id === sel.id; })[0] || null;
          if (sbm && frameHandle) { try { frameHandle.selectBeam(sbm.id, sel.floorIndex || 0); } catch (e) { /* highlight is best-effort */ } }
        } else {
          var scol = (slay.columns || []).filter(function (c) { return c.id === sel.id; })[0] || null;
          if (scol && frameHandle) { try { frameHandle.select(scol.id, sel.floorIndex || 0); } catch (e) { /* highlight is best-effort */ } }
        }
      }
    } catch (e) {
      host.innerHTML = '<div class="a2s-error">Frame could not be drawn: ' + esc(e.message) + '</div>';
      bindWorkbench(rootEl, project, 'frame', ctx);
      // Stage D — the viewport tabs still work when the frame itself
      // fails to draw (the plan, footings and truss tabs are usable).
      wbBindViewportTabs(rootEl, project, 'frame', ctx, wbState.selection ? (wbState.selection.floorIndex || 0) : 0);
    }
  };

  /* ---------- Phase G: full project report (spec §6) ---------- */
  // Builds the report section for the report page: verdict, per-phase
  // summary, assumptions, must-verify, unresolved items, and the
  // downloads (JSON whole + per-floor, print-to-PDF). The printable
  // report is the print stylesheet (window.print) — the page says
  // plainly "Save as PDF from your browser's print dialog"; no HTML
  // file is ever served with a .pdf name.
  function verdictWords(v) {
    if (v === 'pass') return '✓ PASS — every designed member passes';
    if (v === 'close') return '⚠ CLOSE — no failures, but a member is over the 0.85 close threshold';
    return '✗ FAIL — one or more members fail; see the worst members below';
  }

  function reportSectionHTML(project, layouts) {
    var run = null, runError = '';
    try { run = computeDesignFor(project); } catch (e) { runError = e.message; run = null; }
    if (!run) {
      return '<div class="a2s-card"><h2 style="margin-top:0">Full report (Phase G)</h2>' +
        '<div class="a2s-error">The design could not be run, so the full report is not available: ' + esc(runError) + '</div></div>';
    }
    if (!A2S.report || !A2S.report.buildReport) {
      return '<div class="a2s-card"><h2 style="margin-top:0">Full report (Phase G)</h2><div class="a2s-error">The report builder is not loaded (js/report.js).</div></div>';
    }
    var rep = A2S.report.buildReport(project, layouts, run.loads, run.design, null, buildBBSForRun(run));
    var sum = run.design.summary;
    var methodName = (rep.methods && rep.methods.analysisMethod === 'solver') ? 'Frame solver — matrix stiffness (Phase H1)' : 'BS 8110 Table 3.5 coefficients (default — substitute frame where the conditions do not hold)';
    var html = '<div class="a2s-card"><h2 style="margin-top:0">Full report (Phase G)</h2>' +
      '<p style="margin:0"><strong>' + esc(verdictWords(rep.verdict)) + '</strong></p>' +
      '<p class="a2s-muted" style="margin:8px 0 0">PROPOSAL — design proposal for the engineer of record to check and sign. Not stamped, not permit-ready, not construction-ready. Code: BS 8110-1:1997 · loads BS 6399-1/-2 · timber BS 5268-2 (WITHDRAWN — see must-verify). Design stress 0.87·fy = ' + (0.87 * (run.loads.settings.fy || 460)) + ' N/mm² (BS 8110 Amendment 3, γm = 1.15).</p>' +
      '<p style="margin:8px 0 0"><strong>Analysis method:</strong> ' + esc(methodName) + ' — ' + esc(rep.methods.beams) + ' ' + esc(rep.methods.columns) + '</p>' +
      '<p style="margin:8px 0 0"><strong>Design approach in force:</strong> ' + esc(wbApproachText(run.design.transferProposal)) + (sum.transferProposalAccepted ? ' — the accepted transfer loads reach the footings on new 225 × 225 ground columns with their own pad footings; ' + fmtNum(run.design.transferProposal.remainingService, 1) + ' kN transfer service still unresolved.' : ' — the transfer loads stay unresolved and excluded from the footing totals.') + '</p>' +
      (rep.methods.frameSolverNote ? '<div class="a2s-mustverify"><strong>Must verify:</strong> ' + esc(rep.methods.frameSolverNote) + '</div>' : '') +
      // Stage C (§3.11): the per-phase detail sections collapse
      // behind section headers (one tap to expand a phase) instead
      // of printing every phase in full. The verdict, the method,
      // the approach in force, the traceability box and the
      // downloads stay visible.
      '<details class="a2s-details" data-report-phase><summary>Per-phase summary</summary>' +
      // Stage H — the table scrolls inside its own wrapper on a
      // phone (a bare table's min-content width would push the
      // whole page sideways at 390px). Same wrap for every table
      // on the Report + Detailing pages below.
      '<div class="a2s-table-wrap"><table class="a2s-table"><thead><tr><th>Phase</th><th>Result</th><th>Worst</th></tr></thead><tbody>' +
      '<tr><td>Loads</td><td>Footing service total <strong>' + esc(A2S.analysis.renderTraced(run.loads.totals.footing.serviceTotal)) + '</strong> · ultimate (reduced) <strong>' + esc(A2S.analysis.renderTraced(run.loads.totals.footing.ultimateReducedTotal)) + '</strong> · wind ' + esc(run.loads.wind.state) + '</td><td>—</td></tr>' +
      '<tr><td>Beams</td><td>' + sum.beamsPass + ' of ' + sum.beams + ' pass</td><td>' + (sum.worstBeams[0] ? esc(sum.worstBeams[0].id) + ' — ratio ' + sum.worstBeams[0].ratio : '—') + '</td></tr>' +
      '<tr><td>Columns</td><td>' + sum.columnsPass + ' of ' + sum.columns + ' pass</td><td>' + (sum.worstColumns[0] ? esc(sum.worstColumns[0].id) + ' — ratio ' + sum.worstColumns[0].ratio : '—') + '</td></tr>' +
      '<tr><td>Slabs</td><td>' + sum.slabsPass + ' of ' + sum.slabs + ' pass · ' + sum.slabsGroundBearing + ' ground-bearing · ' + sum.slabsUndesigned + ' undesigned</td><td>' + (sum.worstSlabs[0] ? esc(sum.worstSlabs[0].id) + ' — ratio ' + sum.worstSlabs[0].ratio : '—') + '</td></tr>' +
      '<tr><td>Footings</td><td>' + (sum.footingsBlocked ? 'Blocked — needs bearing pressure' : sum.footingsPass + ' of ' + sum.footings + ' pass') + (sum.footingsOverlap ? ' · ' + sum.footingsOverlap + ' overlap warning(s)' : '') + '</td><td>' + (sum.worstFootings[0] ? esc(sum.worstFootings[0].id) + ' — ratio ' + sum.worstFootings[0].ratio : '—') + '</td></tr>' +
      '<tr><td>Foundations (H3)</td><td>' + (sum.h3FootingsByType ? (sum.h3FootingsByType.pad + ' pad · ' + sum.h3FootingsByType.combined + ' combined · ' + sum.h3FootingsByType.raft + ' raft · ' + sum.h3FootingsByType.piles + ' pile caps') : '—') + '</td><td>' + (sum.h3Combined || sum.h3Raft || sum.h3PileCaps ? 'see the Footings page' : '—') + '</td></tr>' +
      '<tr><td>Lateral (H3)</td><td>' + (rep.phases && rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0] && rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0].summary.blocked ? 'Blocked — ' + esc(rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0].summary.blockedReason || '') : 'Base shear x ' + (rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0].summary.baseShearX || 0) + ' kN · y ' + (rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0].summary.baseShearY || 0) + ' kN' + (rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0].summary.frameOnly ? ' · frame-only (no shear walls)' : '')) + '</td><td>' + (rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0].summary.shearWalls ? rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0].summary.shearWallsPass + ' of ' + rep.phases.filter(function (ph) { return ph.phase === 'Lateral (H3)'; })[0].summary.shearWalls + ' walls pass' : '—') + '</td></tr>' +
      '<tr><td>Stairs</td><td>' + (sum.stairsBlocked ? 'Blocked — needs storey height' : sum.stairsPass + ' of ' + sum.stairs + ' pass') + (sum.stairsUndesigned ? ' · ' + sum.stairsUndesigned + ' undesigned' : '') + '</td><td>' + (sum.worstStairs[0] ? esc(sum.worstStairs[0].id) + ' — ratio ' + sum.worstStairs[0].ratio : '—') + '</td></tr>' +
      '<tr><td>Roof</td><td>' + (sum.roofBlocked ? 'Blocked — ' + esc(sum.roofBlockedReason || '') : (sum.roofType === 'slab' ? sum.roofSlabsPass + ' of ' + sum.roofSlabs + ' roof slabs pass' : sum.roofPass + ' of ' + sum.roofMembers + ' truss members pass · ' + sum.roofTrussCount + ' trusses')) + '</td><td>' + (sum.worstRoof[0] ? esc(sum.worstRoof[0].id) + ' — ratio ' + sum.worstRoof[0].ratio : '—') + '</td></tr>' +
      '<tr><td>Transfer proposal</td><td>' + esc(wbApproachText(run.design.transferProposal)) + ' · ' + sum.transferProposalRejected + ' rejected</td><td>' + (rep.transferProposal && rep.transferProposal.total ? 'Proposal only — never assumed accepted' : '—') + '</td></tr>' +
      '</tbody></table></div></details>';

    // Bar bending schedule summary (Phase H2) — Detailing is its
    // home (§3.28): the schedule lives there, not as a second copy
    // on this page. The same BBS feeds the Detailing page and the
    // CSV export, from the same run.
    if (rep.bbsSummary) {
      var bsum = rep.bbsSummary;
      html += '<p style="margin:8px 0 0">Bar bending schedule: <strong>' + bsum.totalWeightKg + ' kg</strong> of reinforcement in ' + bsum.lines + ' bar lines across ' + bsum.members + ' members — <a href="#/app/project/' + project.id + '/detailing">open Detailing for the full schedule →</a></p>';
    } else {
      html += '<p class="a2s-muted" style="margin:8px 0 0">The bar bending schedule could not be built — js/bbs.js did not load. See the <a href="#/app/project/' + project.id + '/detailing">Detailing page</a>.</p>';
    }

    // Assumptions box.
    html += '<details class="a2s-details" data-report-phase><summary>Assumptions</summary><dl class="a2s-kv">';
    rep.assumptions.forEach(function (a) {
      html += '<div><dt>' + esc(a.item) + '</dt><dd>' + esc(a.value) + ' · ' + esc(a.source) + (a.assumed ? ' · <strong>ASSUMED</strong>' : '') + '</dd></div>';
    });
    html += '</dl></details>';

    // Must-verify.
    html += '<details class="a2s-details" data-report-phase><summary>Must-verify</summary>';
    if (!rep.mustVerify.length) html += '<p>None.</p>';
    else {
      html += '<ul>';
      rep.mustVerify.forEach(function (mv) { html += '<li><strong>' + esc(mv.key) + ':</strong> ' + esc(mv.note) + '</li>'; });
      html += '</ul>';
    }
    html += '</details>';

    // Unresolved items with exact figures.
    html += '<details class="a2s-details" data-report-phase><summary>Unresolved items</summary>';
    var un = rep.unresolved;
    html += '<p>Transfer points unresolved: <strong>' + un.transfers.length + '</strong>' +
      (un.transferLoadTotal ? ' · transfer load <strong>' + esc(A2S.analysis.renderTraced(un.transferLoadTotal)) + '</strong>' : '') +
      (un.stairLoadTotal ? ' · unresolved stair load <strong>' + esc(A2S.analysis.renderTraced(un.stairLoadTotal)) + '</strong>' : '') + '.</p>';
    if (rep.footingTotalsAfterProposal) {
      html += '<p>Footing totals after the accepted transfer proposal: service <strong>' + esc(A2S.analysis.renderTraced(rep.footingTotalsAfterProposal.serviceTotal)) + '</strong> · ultimate (reduced) <strong>' + esc(A2S.analysis.renderTraced(rep.footingTotalsAfterProposal.ultimateReducedTotal)) + '</strong>. Before the proposal: service <strong>' + esc(A2S.analysis.renderTraced(rep.totals.serviceTotal)) + '</strong> · ultimate (reduced) <strong>' + esc(A2S.analysis.renderTraced(rep.totals.ultimateReducedTotal)) + '</strong>.</p>';
    }
    html += '<p class="a2s-muted">' + esc(un.stairReconciliation) + '</p>';
    if (un.walls || un.panels || un.stairs) {
      html += '<p>Other unresolved: ' + un.walls + ' wall load(s), ' + un.panels + ' panel(s), ' + un.stairs + ' stair load(s) — see the Loads page.</p>';
    }
    html += '</details>';

    // Trace check.
    var violations = A2S.report.walkTraced(rep);
    if (violations.length) html += '<div class="a2s-error"><strong>Traceability problem:</strong> ' + violations.length + ' report value(s) lack a formula, clause or inputs. ' + esc(violations.slice(0, 3).join('; ')) + '</div>';

    // Downloads — the printable report is on this page via Print
    // → Save as PDF. The traced JSON and every other download live
    // on Export (§3.28).
    html += '<h3>Download the report</h3>' +
      '<p class="a2s-muted" style="font-size:13px">The printable report is the same report on this page — use Print, then "Save as PDF" in your browser\u2019s print dialog. No HTML file is ever served with a .pdf name. The traced JSON (every number with value + source + formula + clause + inputs) and the IFC / SAF / DXF exports live on the <a href="#/app/project/' + project.id + '/export">Export page</a>.</p>' +
      '<div class="a2s-fix-row">' +
      '<button type="button" class="a2s-btn a2s-btn-primary" data-print="1">Print / Save as PDF</button></div></div>';
    return html;
  }

  /* ---------- Review & report ---------- */
  A2S.routes['app/project/:id/report'] = function (rootEl, ctx) {
    injectStyle();
    var project = loadProjectOrError(rootEl, ctx, 'report');
    if (!project) return;
    var layouts = null, loadError = '';
    try { layouts = computeLayouts(project); } catch (e) { loadError = e.message; layouts = []; }
    var prefs = normPrefs(project.prefs);
    // §3.28 — the warnings filter is gone: every warning shows.
    var state = {};

    function render() {
    var html = wbShellOpen(project, 'report', ctx, { layouts: layouts }) +
      wbMobileReportBannerHTML(project) +
      '<h1>' + esc(project.name) + ' — Review &amp; report</h1>' +
      warningsBanner(prefs) +
      (loadError ? '<div class="a2s-error">' + esc(loadError) + '</div>' : '') +
      '<div class="a2s-card"><p style="margin:0"><strong>Member sizes are PRELIMINARY — final design and analysis happen in ProtaStructure.</strong></p></div>' +
      (function () {
        // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
        // report screen's STEP 10 header: the "PROPOSAL ONLY · N
        // MEMBERS REQUIRE ENGINEER REVISION" banner, the four stat
        // figures (beams/cols/slabs pass, transfer loads, total BBS
        // steel, unresolved load) and the Engineer Sign-Off &
        // Disclaimer card. Every figure is the live design run's —
        // never Stitch's static numbers (Stitch: 19 fail, 3892.86
        // kN transfer, 8633.13 kg steel, 4049.9 kN unresolved).
        // The steel factor is settled: 0.87·fy, BS 8110 Amendment 3
        // (γm,steel = 1.15) — 0.87·fy confirmed by the owner 1 Jan 2027.
        try {
          var c = wbDesignRun(project);
          if (!c.run) return '';
          var sum = c.run.design.summary, ld = c.run.loads;
          var n = function (v) { return (typeof v === 'number' && isFinite(v)) ? v : 0; };
          var fails = (n(sum.beams) - n(sum.beamsPass)) + (n(sum.columns) - n(sum.columnsPass)) +
            (n(sum.slabs) - n(sum.slabsPass)) + (n(sum.footings) - n(sum.footingsPass)) +
            (n(sum.stairs) - n(sum.stairsPass)) + (n(sum.roofMembers) - n(sum.roofPass));
          var transferKN = ld && ld.totals && ld.totals.unresolvedTransfer ? n(ld.totals.unresolvedTransfer.value) : 0;
          var unresKN = 0;
          if (ld && ld.totals) {
            unresKN = n(ld.totals.unresolvedWall && ld.totals.unresolvedWall.value) +
              n(ld.totals.unresolvedStair && ld.totals.unresolvedStair.value) + transferKN;
          }
          var bbsKg = '';
          try { var bb = buildBBSForRun(c.run); bbsKg = bb ? bb.totalWeightKg + ' kg' : '—'; } catch (e) { bbsKg = '—'; }
          return '<div class="a2s-card"><p class="a2s-kicker">Step 10 · Review Report &amp; ProtaStructure Export</p>' +
            '<p style="margin:0"><strong>PROPOSAL ONLY · ' + fails + ' MEMBER' + (fails === 1 ? '' : 'S') + ' REQUIRE' + (fails === 1 ? 'S' : '') + ' ENGINEER REVISION</strong></p>' +
            '<dl class="a2s-kv" style="margin-top:12px">' +
            '<div><dt>Beams / Cols / Slabs</dt><dd>' + n(sum.beamsPass) + '/' + n(sum.beams) + ' · ' + n(sum.columnsPass) + '/' + n(sum.columns) + ' · ' + n(sum.slabsPass) + '/' + n(sum.slabs) + '</dd></div>' +
            '<div><dt>Transfer Loads</dt><dd>' + fmtNum(transferKN, 1) + ' kN</dd></div>' +
            '<div><dt>Total BBS Steel</dt><dd>' + esc(String(bbsKg)) + '</dd></div>' +
            '<div><dt>Unresolved Load</dt><dd>' + fmtNum(unresKN, 1) + ' kN</dd></div>' +
            '</dl></div>' +
            '<div class="a2s-card"><h2 style="margin-top:0">Engineer Sign-Off &amp; Disclaimer</h2>' +
            '<p style="margin:0">Arch2Struct does not stamp a design or replace the engineer. Every proposal must be reviewed and signed by a qualified structural engineer before construction.</p></div>';
        } catch (e) { return ''; }
      })() +
      (function () {
        // Loads status (Phase A) — keeps the report's verdict in step with
        // the Loads page instead of claiming member design exists.
        try {
          if (!A2S.analysis) return '';
          var ls = A2S.analysis.normalizeSettings((project.analysis && project.analysis.settings) || null, project.storeys.length);
          var lr = A2S.analysis.computeLoads(wbEffectiveProject(project), layouts, ls, project.prefs);
          var lconf = (project.analysis && project.analysis.confirmation) || null;
          var lst = lconf ? A2S.analysis.isConfirmationStale(lr, lconf) : { confirmed: false, stale: false };
          var unresCount = lr.unresolved.transfers.length + lr.unresolved.walls.length + lr.unresolved.stairs.length + lr.unresolved.panels.length;
          return '<div class="a2s-card"><h2 style="margin-top:0">Loads &amp; takedown (Phase A)</h2>' +
            '<p style="margin:0">Footing service total <strong>' + esc(A2S.analysis.renderTraced(lr.totals.footing.serviceTotal)) + '</strong> · footing ultimate (reduced) <strong>' + esc(A2S.analysis.renderTraced(lr.totals.footing.ultimateReducedTotal)) + '</strong> · ' + unresCount + ' unresolved load items · wind ' + esc(lr.wind.state) + ' · loads ' + (lst.confirmed ? '✓ confirmed' : (lst.stale ? '⚠ confirmation stale — confirm again on the Loads page' : 'not confirmed yet')) + '.</p>' +
            '<p style="margin:8px 0 0"><a class="a2s-btn" href="#/app/project/' + project.id + '/loads">Open Loads →</a></p></div>';
        } catch (e) {
          return '<div class="a2s-card"><h2 style="margin-top:0">Loads &amp; takedown (Phase A)</h2><p style="margin:0">Loads could not be computed: ' + esc(e.message) + '</p></div>';
        }
      })() +
      (function () {
        // Stage D — the pre-submission gate, one line + the way in.
        // The full lists live on the Issue Report page; this card
        // says whether the gate is clear, from the live run.
        try {
          var c = wbDesignRun(project);
          if (!c.run) return '';
          var g = wbIssueGate(project, c.run, layouts);
          return '<div class="a2s-card"><h2 style="margin-top:0">Issue report — the pre-submission gate</h2>' +
            '<p style="margin:0"><strong>' + (g.ready ? '✓ Ready to submit — no critical issues, every checker item accepted.' : '✗ Not ready to submit — ' + g.critical.length + ' critical issue(s) · ' + g.checkerOpen + ' checker item(s) still open.') + '</strong> ' + g.passing.length + ' passing check(s) · ' + g.warnings.length + ' warning(s).</p>' +
            '<p style="margin:8px 0 0"><a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/issue">Open the Issue report →</a></p></div>';
        } catch (e) { return ''; }
      })() +
      reportSectionHTML(project, layouts) +
      '<div class="a2s-card"><h2 style="margin-top:0">Per-storey summary</h2>' +
      '<div class="a2s-table-wrap"><table class="a2s-table"><thead><tr><th>Storey</th><th>Columns</th><th>Beams</th><th>Longest span</th><th>Shortest span</th><th>Stairs</th><th>Warnings</th></tr></thead><tbody>';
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
    html += '</tbody></table></div></div>';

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

    // Warnings — all of them (§3.28: the filter is gone). The
    // engine only emits two levels: 'warn' (a rule failed — over-
    // span, a column with no beam below) and 'info' (a note — a new
    // column on a beam, a discontinued column).
    var allWarnings = [];
    layouts.forEach(function (lay, fi) {
      (lay.warnings || []).forEach(function (w) { allWarnings.push({ floor: fi, w: w }); });
    });
    html += '<div class="a2s-card"><h2 style="margin-top:0">Warnings (' + allWarnings.length + ')</h2>';
    if (!allWarnings.length) html += '<p>None — every span is within the limits.</p>';
    allWarnings.forEach(function (item) {
      html += '<div data-report-warn="' + (item.w.level === 'warn' ? 'fail' : 'warn') + '" class="' + (item.w.level === 'warn' ? 'a2s-warn' : 'a2s-info') + '"><strong>' + esc((project.storeys[item.floor] || {}).name || floorName(item.floor)) + ':</strong> ' + esc(item.w.message) + '</div>';
    });
    html += '</div>';

    // Yours vs standard
    html += '<div class="a2s-card"><h2 style="margin-top:0">Yours vs the standard</h2>' +
      '<div class="a2s-table-wrap"><table class="a2s-table"><thead><tr><th>Setting</th><th>Yours</th><th>Standard</th><th>Note</th></tr></thead><tbody>' +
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
    html += '</tbody></table></div></div></div>' + wbShellClose(project, 'report', ctx);
    rootEl.innerHTML = html;

    bindWorkbench(rootEl, project, 'report', ctx);
    rootEl.querySelectorAll('[data-print]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        // Stage C: the phase sections are collapsed by default —
        // expand them all so the printout has every phase.
        rootEl.querySelectorAll('details[data-report-phase]').forEach(function (d) { d.open = true; });
        if (typeof window !== 'undefined' && window.print) window.print();
      });
    });

    function yoursRow(setting, yours, standard, note) {
      return '<tr><td>' + setting + '</td><td>' + yours + '</td><td>' + standard + '</td><td>' + esc(note) + '</td></tr>';
    }
    }

    render();
  };

  /* ---------- Stage D — Issue Report (pre-submission gate) ---------- */
  // The gate before anything is stamped issued: Critical issues
  // (real engine failures), Warnings (real engine warnings),
  // Passing checks (real per-kind counts), the Reviewer checklist
  // (the transfer proposal's own per-point statuses) and the
  // Ready to submit / Engineer sign-off panel. Every figure comes
  // from wbIssueGate — the live engine run — never hardcoded.
  // Reachable from the ribbon (Export tab), the tree (Output) and
  // the Report page. The stamp lives here (§3.32 — Export no
  // longer carries a second copy).
  A2S.routes['app/project/:id/issue'] = function (rootEl, ctx) {
    injectStyle();
    var project = loadProjectOrError(rootEl, ctx, 'issue');
    if (!project) return;
    var layouts = null, loadError = '';
    try { layouts = computeLayouts(project); } catch (e) { loadError = e.message; layouts = []; }
    var cached = wbDesignRun(project);
    var run = cached.run, runError = cached.error || '';
    var gate = wbIssueGate(project, run, layouts);
    var html = wbShellOpen(project, 'issue', ctx, { layouts: layouts }) +
      wbMobileReportBannerHTML(project) +
      '<h1>' + esc(project.name) + ' — Issue report</h1>' +
      '<p class="a2s-muted" style="font-size:13px">The pre-submission gate: every critical issue and every open checker item must be cleared before anything is stamped issued. Nothing here is typed by hand — every count, every issue and every status is read off the live engine run.</p>' +
      (loadError ? '<div class="a2s-error">' + esc(loadError) + '</div>' : '') +
      (!run ? '<div class="a2s-error">The design could not be run, so the gate cannot be checked: ' + esc(runError) + '</div>' : '') +
      '<div class="a2s-card"><p style="margin:0"><strong>' + (gate.ready ? '✓ Ready to submit — no critical issues, every checker item accepted.' : '✗ Not ready to submit — ' + gate.critical.length + ' critical issue(s) · ' + gate.checkerOpen + ' checker item(s) still open.') + '</strong></p></div>';

    // Critical issues.
    html += '<div class="a2s-card"><h2 style="margin-top:0">Critical issues (' + gate.critical.length + ')</h2>';
    if (!gate.critical.length) html += '<p>None — no member fails, no design is blocked, and no transfer or stair load is unresolved.</p>';
    gate.critical.forEach(function (c) {
      html += '<div class="a2s-issue-row"><span class="a2s-issue-id">✗ ' + esc(c.kind) + ' ' + esc(c.id) + '</span>' +
        '<span class="a2s-issue-why">' + esc(c.why) + '</span>' +
        (c.ratio != null ? '<span class="a2s-muted">ratio ' + (c.ratio >= 99 ? '—' : fmtNum(c.ratio, 2)) + '</span>' : '') +
        (c.route ? '<button type="button" class="a2s-btn" data-issue-open="' + esc(c.route + '|' + (c.memberKey || '')) + '">Open →</button>' : '') +
        '</div>';
    });
    html += '</div>';

    // Warnings.
    html += '<div class="a2s-card"><h2 style="margin-top:0">Warnings (' + gate.warnings.length + ')</h2>';
    if (!gate.warnings.length) html += '<p>None.</p>';
    gate.warnings.forEach(function (w) {
      html += '<div class="a2s-issue-row"><span>⚠</span><span class="a2s-issue-why">' + esc(w.text) + '</span></div>';
    });
    html += '</div>';

    // Passing checks.
    html += '<div class="a2s-card"><h2 style="margin-top:0">Passing checks (' + gate.passing.length + ')</h2>';
    if (!gate.passing.length) html += '<p>No passing checks yet — every kind is blocked or undesigned.</p>';
    gate.passing.forEach(function (p) {
      html += '<div class="a2s-issue-row"><span>✓</span><span class="a2s-issue-why">' + esc(p.text) + '</span></div>';
    });
    html += '</div>';

    // Reviewer checklist — the transfer proposal's per-point statuses
    // plus the per-member checker reviews. Stage G — the check dock:
    // every item carries four visible decision buttons (Accepted /
    // Under review / Waitlisted / Rejected — §5.1, not a dropdown
    // that silently auto-saves), the checker comment, and a
    // "Respond & fix" button that jumps to the member. The buttons
    // write the real checker review through the same writer the
    // properties panel uses (member reviews) or the transfer
    // proposal's own decisions (transfer points) — and a rejected
    // item blocks the stamp through the SAME Stage D gate. The
    // engineer name is entered here, where the decision is made —
    // not hidden in Settings (§5.1).
    var checkerName = wbEngineerName(project);
    html += '<div class="a2s-card"><h2 style="margin-top:0">Reviewer checklist (' + gate.checker.length + ')</h2>' +
      '<p class="a2s-muted" style="font-size:13px">Tap a decision for each item — a rejection needs a comment, and anything but Accepted blocks the issue stamp. Every decision is recorded with the name below.</p>' +
      '<p style="margin:8px 0"><label>Your name (recorded on every checker decision)<br><input type="text" data-check-name value="' + esc(checkerName) + '" placeholder="e.g. B. K. Ayomide" style="width:100%;max-width:320px"></label></p>' +
      '<p class="a2s-muted" data-check-name-line style="font-size:13px"></p>';
    if (!gate.checker.length) html += '<p>No items awaiting review — there is no transfer proposal on this project, so every transfer load already has a path to the footings.</p>';
    gate.checker.forEach(function (c) {
      var cur = WB_CHECK_STATUSES.indexOf(c.status) !== -1 ? c.status : '';
      html += '<div class="a2s-check-row" data-check-row data-check-kind="' + esc(c.kind) + '" data-check-id="' + esc(c.id) + '" data-check-current="' + esc(cur) + '">' +
        '<div class="a2s-issue-row"><span class="a2s-issue-id">' + esc(c.id) + '</span>' +
        '<span class="a2s-issue-why">' + esc(c.label) + '</span>' + wbCheckStatusBadge(c.status) +
        (c.by ? '<span class="a2s-muted">by ' + esc(c.by) + '</span>' : '') +
        (c.reason ? '<span class="a2s-muted">— ' + esc(c.reason) + '</span>' : '') + '</div>' +
        '<p style="margin:8px 0;display:flex;flex-wrap:wrap;gap:8px" role="group" aria-label="Checker decision for ' + esc(c.id) + '">' +
        WB_CHECK_STATUSES.map(function (s) {
          return '<button type="button" class="a2s-btn' + (s === cur ? ' a2s-btn-primary' : '') + '" data-check-decision="' + s + '" aria-pressed="' + (s === cur) + '">' + WB_CHECK_STATUS_WORDS[s] + '</button>';
        }).join('') + '</p>' +
        '<p style="margin:8px 0"><label>Checker comment<br><textarea class="a2s-check-comment" data-check-comment rows="2" placeholder="What did you check? A rejection needs a reason.">' + esc(c.reason || '') + '</textarea></label></p>' +
        '<p style="margin:8px 0;display:flex;flex-wrap:wrap;gap:8px">' +
        (c.memberKey
          ? '<button type="button" class="a2s-btn a2s-btn-primary" data-issue-open="' + esc(c.route + '|' + c.memberKey) + '">Respond &amp; fix →</button>'
          : '<button type="button" class="a2s-btn a2s-btn-primary" data-check-respond="' + esc(c.id) + '">Respond &amp; fix →</button>') +
        '</p>' +
        '<p class="a2s-muted" data-check-status-line style="font-size:13px"></p></div>';
    });
    html += '</div>';

    // Sign-off panel.
    html += '<div class="a2s-card"><h2 style="margin-top:0">Ready to submit / Engineer sign-off</h2>' + wbIssueSignoffHTML(project, gate) + '</div>';

    // History — the audit trail, merged here (§3.30): the #/audit
    // route is gone. One line per real event, newest first: who
    // did what, and when. Nothing is seeded or back-filled.
    var entries = wbAuditOf(project).slice().reverse();
    html += '<div class="a2s-card"><h2 style="margin-top:0">History (' + entries.length + ')</h2>' +
      '<p class="a2s-muted" style="font-size:13px">Every entry below is a real event on this project — who did what, and when. Nothing here is typed by hand: imports, frame generations, loads confirmations, settings, fixes, transfer and checker decisions, exports and the issue stamp are recorded when they happen.</p>';
    if (!entries.length) {
      html += '<p>No activity recorded yet — activity is recorded from now on, starting with the next import, decision or export.</p>';
    } else {
      html += '<ul style="margin:0;padding-left:18px">';
      entries.forEach(function (e) {
        html += '<li data-audit-entry><strong>' + esc(wbAuditWhen(e.at)) + '</strong> — ' + esc(e.text || '') + ' <span class="a2s-muted">(' + esc(e.by || 'engineer') + ')</span></li>';
      });
      html += '</ul>';
    }
    html += '</div>';
    html += '<p><a class="a2s-btn" href="#/app/project/' + project.id + '/report">← Back to Report</a> <a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/export">Continue to Export →</a></p></div>' +
      wbShellClose(project, 'issue', ctx);
    rootEl.innerHTML = html;

    bindWorkbench(rootEl, project, 'issue', ctx);
    wbBindIssueStamp(rootEl, project, 'issue', ctx);
    rootEl.querySelectorAll('[data-issue-open]').forEach(function (b) {
      b.addEventListener('click', function () {
        var parts = (b.getAttribute('data-issue-open') || '').split('|');
        var route = parts[0], memberKey = parts[1] || '';
        if (route === 'loads') wbState.pendingLoadsView = 'takedown';
        if (memberKey) {
          var mp = memberKey.split(':');
          wbState.selection = { kind: mp[0], floorIndex: parseInt(mp[1], 10) || 0, id: mp.slice(2).join(':') };
        }
        go(ctx, '#/app/project/' + project.id + '/' + route);
      });
    });
    // Stage G — the check dock: the decision buttons write the
    // real checker review (same writers as the properties panel),
    // the comment saves with the current status, and "Respond & fix"
    // on a transfer point opens the proposal on the Footings page.
    function checkRowOf(el) {
      var n = el;
      while (n && !(n.getAttribute && n.getAttribute('data-check-row') !== null)) n = n.parentNode;
      return n;
    }
    function writeCheckRow(row, status, btn) {
      if (!row) return;
      var kind = row.getAttribute('data-check-kind');
      var id = row.getAttribute('data-check-id');
      var commentEl = row.querySelector('[data-check-comment]');
      var comment = commentEl ? (commentEl.value || '') : '';
      var lineEl = row.querySelector('[data-check-status-line]');
      var name = wbEngineerName(project);
      var decisionBtns = row.querySelectorAll('[data-check-decision]');
      if (!name) {
        var nameEl = rootEl.querySelector('[data-check-name]');
        toast(ctx, 'Enter your name above first — every checker decision is recorded with your name.');
        if (lineEl) lineEl.textContent = 'Enter your name above first — every checker decision is recorded with your name.';
        if (nameEl && nameEl.focus) nameEl.focus();
        if (btn) setBusy(btn, false);
        return;
      }
      if (lineEl) lineEl.textContent = 'Saving the review…';
      decisionBtns.forEach(function (b) { b.disabled = true; });
      setTimeout(function () {
        var err = '';
        try {
          if (kind === 'transfer') err = wbWriteTransferReview(project, id, status, comment, name);
          else err = wbWriteMemberReview(project, id, status, comment, name);
        } catch (e) { err = e.message; }
        if (err) {
          toast(ctx, err);
          if (lineEl) lineEl.textContent = err;
          decisionBtns.forEach(function (b) { b.disabled = false; });
          if (btn) setBusy(btn, false);
          return;
        }
        toast(ctx, 'Checker review saved for ' + id + ' — ' + WB_CHECK_STATUS_WORDS[status] + '.');
        go(ctx, '#/app/project/' + project.id + '/issue');
      }, 60);
    }
    // The name where the decision is made (§5.1): it writes to the
    // same design-settings engineer name the checker gate reads,
    // so the name on the decision is always the name shown here.
    var nameInput = rootEl.querySelector('[data-check-name]');
    if (nameInput) nameInput.addEventListener('change', function () {
      var next = designSettingsFor(project);
      var val = (nameInput.value || '').trim();
      if ((next.engineerName || '') === val) return;
      next.engineerName = val;
      saveDesignSettings(project, next);
      wbRecordAudit(project, 'setting', 'Checker name set to ' + (val || '(blank)'));
      var line = rootEl.querySelector('[data-check-name-line]');
      if (line) line.textContent = val ? 'Decisions will be recorded as ' + val + '.' : 'Name cleared — decisions need a name before they can be saved.';
    });
    rootEl.querySelectorAll('[data-check-decision]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var row = checkRowOf(btn);
        if (btn.disabled) return;
        setBusy(btn, true, 'Saving…');
        writeCheckRow(row, btn.getAttribute('data-check-decision'), btn);
      });
    });
    rootEl.querySelectorAll('[data-check-comment]').forEach(function (ta) {
      ta.addEventListener('change', function () {
        var row = checkRowOf(ta);
        var cur = row ? row.getAttribute('data-check-current') : '';
        if (!cur) { toast(ctx, 'Choose a decision first — the comment is saved with the review.'); return; }
        writeCheckRow(row, cur, null);
      });
    });
    rootEl.querySelectorAll('[data-check-respond]').forEach(function (b) {
      b.addEventListener('click', function () {
        wbState.pendingProposalModal = true;
        go(ctx, '#/app/project/' + project.id + '/footings');
      });
    });
  };

  /* ---------- Loads & takedown (analysis Phase A) ---------- */
  function loadsSettings(project) {
    var AN = A2S.analysis;
    if (!AN) return null;
    var saved = (project.analysis && project.analysis.settings) || null;
    return AN.normalizeSettings(saved, project.storeys.length);
  }

  function saveLoadsSettings(project, settings) {
    project.analysis = project.analysis || {};
    project.analysis.settings = settings;
    saveProject(project);
  }

  // Visible stepper: Loads → Beams → Columns → Slabs → Footings →
  // Lateral → Stairs → Roof → Detailing → Report. All ten steps are
  // live (Phase H2 adds Detailing, a real page, after Roof and before
  // Report); Report is the final step.
  function analysisStepper(project, current) {
    var id = project.id;
    // Stage 1 — the pipeline strip carries LIVE pass counts from
    // the real design run (slash form, like the status bar — never
    // "X of Y"). Loads has no pass count (it is the input stage);
    // Stairs / Roof show a count only when the stage has members.
    var counts = {};
    try {
      var cached = wbDesignRun(project);
      var sum = cached.run ? cached.run.design.summary : null;
      if (sum) {
        counts = {
          Beams: sum.beamsPass + '/' + sum.beams,
          Columns: sum.columnsPass + '/' + sum.columns,
          Slabs: sum.slabsPass + '/' + sum.slabs,
          Footings: sum.footingsPass + '/' + sum.footings
        };
        if (sum.stairs > 0) counts.Stairs = sum.stairsPass + '/' + sum.stairs;
        if (sum.roofMembers > 0) counts.Roof = sum.roofPass + '/' + sum.roofMembers;
      }
    } catch (e) { counts = {}; }
    var steps = [
      { name: 'Loads', live: true, href: '#/app/project/' + id + '/loads' },
      { name: 'Beams', live: true, href: '#/app/project/' + id + '/beams' },
      { name: 'Columns', live: true, href: '#/app/project/' + id + '/columns' },
      { name: 'Slabs', live: true, href: '#/app/project/' + id + '/slabs' },
      { name: 'Footings', live: true, href: '#/app/project/' + id + '/footings' },
      { name: 'Lateral', live: true, href: '#/app/project/' + id + '/lateral' },
      { name: 'Stairs', live: true, href: '#/app/project/' + id + '/stairs' },
      { name: 'Roof', live: true, href: '#/app/project/' + id + '/roof' },
      { name: 'Detailing', live: true, href: '#/app/project/' + id + '/detailing' },
      { name: 'Report', live: true, href: '#/app/project/' + id + '/report' }
    ];
    var out = '<ol class="a2s-stepper" aria-label="Analysis steps">';
    steps.forEach(function (s, i) {
      if (i > 0) out += '<li class="a2s-step-arrow" aria-hidden="true">→</li>';
      var label = (s.live ? '✓ ' : '') + esc(s.name) + (s.live ? ' — live' : ' — coming next') + (counts[s.name] ? ' · ' + counts[s.name] : '');
      if (s.name === current) out += '<li class="a2s-step" aria-current="step">' + label + '</li>';
      else if (s.live) out += '<li class="a2s-step"><a href="' + s.href + '">' + label + '</a></li>';
      else out += '<li class="a2s-step a2s-step-next">' + label + '</li>';
    });
    return out + '</ol>';
  }

  function loadsStatusItem(icon, text) {
    return '<span class="a2s-status-item"><span aria-hidden="true">' + icon + '</span>' + esc(text) + '</span>';
  }

  A2S.routes['app/project/:id/loads'] = function (rootEl, ctx) {
    injectStyle();
    var AN = A2S.analysis;
    var project = loadProjectOrError(rootEl, ctx, 'loads');
    if (!project) return;
    if (!AN) {
      rootEl.innerHTML = '<div class="a2s-wrap"><div class="a2s-error">Loads analysis is unavailable — js/analysis.js did not load.</div>' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p></div>';
      return;
    }
    var state = { floor: 0, view: 'inputs', takedownFilter: 'all', pathCol: wbState.loadPathCol || null };
    // Workbench pending navigation (ribbon Loads tab / command
    // line): which of the two views to show on first render.
    if (wbState.pendingLoadsView) {
      state.view = wbState.pendingLoadsView;
      wbState.pendingLoadsView = null;
    }
    // Stage C — pending member modal (properties panel's "Open
    // full calculation") and selection sync: both consumed once, on
    // the first render. The modal kind is the takedown kind
    // (column / beam / panel); the selection kind is load-*.
    var pendingKey = wbState.pendingMemberModal || null;
    wbState.pendingMemberModal = null;
    var pendingOpenKey = null;
    var pendingSelSync = null;
    if (wbState.selection) {
      var selKindL = wbState.selection.kind;
      if (selKindL === 'load-column' || selKindL === 'load-beam' || selKindL === 'load-panel') pendingSelSync = wbState.selection;
    }
    var layouts = null, loadError = '';
    try { layouts = computeLayouts(project); } catch (e) { loadError = e.message; layouts = []; }
    var nFloors = project.storeys.length;

    function getSettings() { return loadsSettings(project); }

    function compute() {
      try { return { result: AN.computeLoads(wbEffectiveProject(project), layouts, getSettings(), project.prefs), error: '' }; }
      catch (e) { return { result: null, error: e.message }; }
    }

    function setPath(s, key, val) {
      var parts = key.split('.');
      var o = s;
      for (var i = 0; i < parts.length - 1; i++) { o = o[parts[i]] = o[parts[i]] || {}; }
      o[parts[parts.length - 1]] = val;
    }

    function onSettingChange(ev) {
      var el = ev.target;
      if (wbCheckerBlocksEdit(ctx)) { render(); return; }
      var key = el.getAttribute('data-set');
      if (!key) return;
      var s = getSettings();
      var val;
      if (el.type === 'checkbox') val = el.checked;
      else if (key === 'roof.access') val = el.value === 'true';
      else if (el.type === 'number') val = el.value === '' ? null : parseFloat(el.value);
      else val = el.value;
      setPath(s, key, val);
      saveLoadsSettings(project, s);
      render();
    }

    function numField(label, key, value, std, hint) {
      return '<div class="a2s-field"><label>' + esc(label) + '</label>' +
        '<input type="number" step="any" data-set="' + esc(key) + '" value="' + (value == null ? '' : value) + '" inputmode="decimal">' +
        '<div class="a2s-std">Standard: ' + esc(std) + '</div>' +
        (hint ? '<div class="a2s-muted" style="font-size:13px">' + esc(hint) + '</div>' : '') + '</div>';
    }

    function selectField(label, key, value, options, std, hint) {
      return '<div class="a2s-field"><label>' + esc(label) + '</label>' +
        '<select data-set="' + esc(key) + '">' +
        options.map(function (o) {
          return '<option value="' + esc(String(o[0])) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
        }).join('') + '</select>' +
        '<div class="a2s-std">Standard: ' + esc(std) + '</div>' +
        (hint ? '<div class="a2s-muted" style="font-size:13px">' + esc(hint) + '</div>' : '') + '</div>';
    }

    function useOptions() {
      return AN.FLOOR_USES.map(function (u) {
        var d = AN.IMPOSED[u];
        var qk = d.qk == null ? 'to be determined' : d.qk + ' kN/m²';
        return [u, d.label + ' — ' + qk];
      });
    }

    function floorTabs() {
      return '<div class="a2s-tabs a2s-storey-tabs" role="tablist" aria-label="Storeys">' +
        project.storeys.map(function (f, i) {
          return '<button type="button" class="a2s-tab" role="tab" aria-selected="' + (i === state.floor) + '" data-take-floor="' + i + '"' + (i === state.floor ? ' aria-current="page"' : '') + '>' + esc(f.name || floorName(i)) + '</button>';
        }).join('') + '</div>';
    }

    function kvRow(label, traced) {
      return '<div><dt>' + esc(label) + '</dt><dd>' + esc(AN.renderTraced(traced)) + '</dd></div>';
    }

    function confirmLoads() {
      var c = compute();
      if (!c.result) return;
      var r = c.result;
      var unresRooms = 0;
      r.perFloor.forEach(function (f) { unresRooms += f.unresolvedRooms.length; });
      project.analysis = project.analysis || {};
      project.analysis.confirmation = {
        fingerprint: r.fingerprint,
        unresolvedWall: r.totals.unresolvedWall.value,
        unresolvedStair: r.totals.unresolvedStair.value,
        unresolvedTransfer: r.totals.unresolvedTransfer.value,
        unresolvedRooms: unresRooms,
        windState: r.wind.state,
        note: 'Confirmed with the unresolved items listed on this page.',
        confirmedAt: nowISO()
      };
      // Stage E — a real event: the analysis (takedown) was
      // confirmed, with the unresolved figures as they stand.
      wbRecordAudit(project, 'analysis', 'Loads confirmed — ' + fmtNum(r.totals.unresolvedTransfer.value, 1) + ' kN transfer unresolved, ' + fmtNum(r.totals.unresolvedStair.value, 1) + ' kN stair unresolved');
      saveProject(project);
      toast(ctx, 'Loads confirmed.');
      render();
    }

    // ---- Loads split (ui-redesign-spec §3.6, Piece 3) ----
    // One route, two views under a segmented control: Inputs (the
    // settings the engineer enters) and Takedown (the results, one
    // member at a time). The full 15-row column / 11-row beam
    // breakdowns live in modals opened from the takedown rows —
    // same traced numbers, one member at a time. The three
    // read-only code tables (imposed loads, combinations, Table 2
    // reduction) have no buttons or cards on this page (full-scan
    // §3.25) — they are fixed by the code, never edited.

    // The full traced breakdown of one takedown member — the same
    // card the old page printed for every member at once. Now it is
    // built on demand for the modal opened from the takedown row.
    function panelTakedownHTML(p) {
      var cont = 0, simp = 0;
      (p.edges || []).forEach(function (e) { if (e.condition === 'continuous') cont++; else simp++; });
      return '<div class="a2s-col-card"><div class="a2s-col-head"><strong>' + esc(p.id) + '</strong> · ' + esc(p.type) + ' · ' + fmtNum(p.lx, 2) + ' × ' + fmtNum(p.ly, 2) + ' m · ' + fmtNum(p.area, 2) + ' m²' +
        (p.groundBearing ? ' · ground-bearing' : '') +
        ((p.rectangular === false && !p.groundBearing) ? ' · non-rectangular (distribution by edge length — approximate)' : '') + '</div>' +
        '<div class="a2s-col-body"><dl class="a2s-kv">' +
        '<div><dt>Use</dt><dd>' + esc((AN.IMPOSED[p.use] || {}).label || p.use) + '</dd></div>' +
        '<div><dt>Ratio ly/lx</dt><dd>' + fmtNum(p.ratio, 2) + '</dd></div>' +
        '<div><dt>Slab Gk</dt><dd>' + esc(AN.renderTraced(p.gk)) + '</dd></div>' +
        '<div><dt>Imposed Qk</dt><dd>' + esc(AN.renderTraced(p.qkTraced)) + '</dd></div>' +
        '<div><dt>Panel service load</dt><dd>' + esc(AN.renderTraced(p.loadService)) + '</dd></div>' +
        '<div><dt>Edge conditions</dt><dd>' + cont + ' continuous · ' + simp + ' simply supported</dd></div>' +
        '</dl><p class="a2s-formula">' + esc(AN.traceLine(p.gk)) + '</p></div></div>';
    }

    function columnTakedownHTML(col, result) {
      var transferNote = '';
      if (col.status === 'new' && col.floorIndex > 0) {
        var belowFl = result.perFloor[col.floorIndex - 1];
        var unres = (belowFl.unresolvedTransfers || []).some(function (t) { return t.source.indexOf('Column ' + col.id + ' ') === 0; });
        transferNote = unres
          ? '<div class="a2s-warn">⚠ Transfer unresolved — no beam within 0.15 m on the floor below. This load does NOT reach the footing.</div>'
          : '<div class="a2s-info">✓ Transfers to a beam on the floor below (within 0.15 m).</div>';
      }
      return '<div class="a2s-col-card"><div class="a2s-col-head"><strong>' + esc(col.id) + '</strong> · ' + esc(col.status === 'new' ? 'New — starts here' : 'Continuing') +
        ' · ' + wbPosText(col.x, col.y, wbFloorOriginCols((result.perFloor[col.floorIndex] || {}).columns)) + ' · service <span class="a2s-loads-big">' + esc(AN.renderTraced(col.serviceLoad)) + '</span></div>' +
        '<div class="a2s-col-body"><dl class="a2s-kv">' +
        kvRow('Slab area carried', col.slabArea) +
        kvRow('Beam reactions (service)', col.beamReactionService) +
        kvRow('Beam reactions (ultimate)', col.beamReactionUltimate) +
        kvRow('Wall load', col.wallLoad) +
        kvRow('Self-weight', col.selfWeight) +
        kvRow('Gk', col.gk) +
        kvRow('Qk (unreduced)', col.qk) +
        kvRow('Qk non-reducible (parking / storage / plant)', col.qkNonReducible) +
        kvRow('Roof Qk (never reduced)', col.qkRoof) +
        kvRow('Floors carried', { value: col.floorsCarried, unit: '', source: 'computed', formula: 'floors carried = ' + project.storeys.length + ' − max(' + col.floorIndex + ', 1)', clause: 'BS 6399-1 Table 2', inputs: [] }) +
        kvRow('Table 2 reduction', col.reductionPct) +
        kvRow('Qk reduced', col.qkReduced) +
        kvRow('Service load', col.serviceLoad) +
        kvRow('Ultimate load', col.ultimateLoad) +
        kvRow('Ultimate load (reduced)', col.ultimateLoadReduced) +
        '</dl>' + transferNote +
        '<p class="a2s-muted" style="font-size:13px">' + esc(col.note) + '</p>' +
        '<details class="a2s-details"><summary>How was this worked out?</summary>' +
        '<p class="a2s-formula">' + esc(AN.traceLine(col.serviceLoad)) + '</p>' +
        '<p class="a2s-formula">' + esc(AN.traceLine(col.ultimateLoad)) + '</p>' +
        '<p class="a2s-formula">' + esc(AN.traceLine(col.ultimateLoadReduced)) + '</p>' +
        '<p class="a2s-formula">' + esc(AN.traceLine(col.gk)) + ' · ' + esc(AN.traceLine(col.qk)) + '</p>' +
        '</details></div></div>';
    }

    function beamTakedownHTML(b) {
      return '<div class="a2s-col-card"><div class="a2s-col-head"><strong>' + esc(b.id) + '</strong> · ' + esc(AN.renderTraced(b.length)) +
        ' · end reactions ' + esc(AN.renderTraced(b.reactionLeft.service)) + ' / ' + esc(AN.renderTraced(b.reactionRight.service)) + ' (service)</div>' +
        '<div class="a2s-col-body"><dl class="a2s-kv">' +
        kvRow('Slab dead', b.slabDead) +
        kvRow('Slab imposed', b.slabImp) +
        kvRow('Slab imposed — qualifying (A–D)', b.slabImpReducible) +
        kvRow('Slab imposed — non-qualifying', b.slabImpNonReducible) +
        kvRow('Roof dead', b.roofDead) +
        kvRow('Wall dead', b.wallDead) +
        kvRow('Self-weight', b.selfWeight) +
        kvRow('Reaction L (service)', b.reactionLeft.service) +
        kvRow('Reaction R (service)', b.reactionRight.service) +
        kvRow('Reaction L (ultimate)', b.reactionLeft.ultimate) +
        kvRow('Reaction R (ultimate)', b.reactionRight.ultimate) +
        '</dl>' +
        (b.stairPointLoads && b.stairPointLoads.length ? '<p class="a2s-formula">' + b.stairPointLoads.map(function (pt) {
          return esc(pt.source) + ' at ' + fmtNum(pt.at, 2) + ' m: ' + esc(AN.renderTraced(pt.dead)) + ' dead, ' + esc(AN.renderTraced(pt.imp)) + ' imposed';
        }).join('<br>') + '</p>' : '') +
        '<p class="a2s-formula">Pattern loading — left: all ' + esc(AN.renderTraced(b.patternCases.left.all)) + ' · odd ' + esc(AN.renderTraced(b.patternCases.left.odd)) + ' · even ' + esc(AN.renderTraced(b.patternCases.left.even)) + ' · governs: ' + esc(b.patternCases.left.governing) + '<br>' +
        'Pattern loading — right: all ' + esc(AN.renderTraced(b.patternCases.right.all)) + ' · odd ' + esc(AN.renderTraced(b.patternCases.right.odd)) + ' · even ' + esc(AN.renderTraced(b.patternCases.right.even)) + ' · governs: ' + esc(b.patternCases.right.governing) + '</p>' +
        '</div></div>';
    }

    function openTakedownModal(kind, fi, id) {
      var c = compute();
      if (!c.result) { toast(ctx, 'The loads could not be computed.'); return; }
      var fl = c.result.perFloor[fi];
      if (!fl) return;
      var title = '', bodyHTML = '';
      if (kind === 'column') {
        var col = null;
        fl.columns.forEach(function (x) { if (x.id === id) col = x; });
        if (!col) return;
        title = 'Column ' + col.id + ' — ' + fl.name;
        bodyHTML = columnTakedownHTML(col, c.result);
      } else if (kind === 'beam') {
        var bm = null;
        fl.beams.forEach(function (x) { if (x.id === id) bm = x; });
        if (!bm) return;
        title = 'Beam ' + bm.id + ' — ' + fl.name;
        bodyHTML = beamTakedownHTML(bm);
      } else {
        var pn = null;
        fl.panels.forEach(function (x) { if (x.id === id) pn = x; });
        if (!pn) return;
        title = 'Panel ' + pn.id + ' — ' + fl.name;
        bodyHTML = panelTakedownHTML(pn);
      }
      openA2sModal({ title: title, wide: true, bodyHTML: bodyHTML, actions: [{ label: 'Close', kind: 'primary' }] });
    }

    function unresolvedListHTML(result) {
      var unres = result.unresolved;
      var html = '<p class="a2s-muted" style="font-size:13px">Nothing here is silently dropped or guessed. Each item is excluded from the totals until the plan or the settings give it a path.</p>';
      if (unres.walls.length) {
        html += '<h3>Wall loads (' + unres.walls.length + ')</h3>' +
          unres.walls.map(function (w) {
            return '<div class="a2s-warn"><strong>' + esc(w.floorName) + '</strong> — ' + (w.load ? esc(AN.renderTraced(w.load)) : 'no value — wall weight not entered') + ' — ' + esc(w.reason) + '</div>';
          }).join('');
      }
      if (unres.stairs.length) {
        html += '<h3>Stair loads (' + unres.stairs.length + ')</h3>' +
          unres.stairs.map(function (st) {
            return '<div class="a2s-warn"><strong>' + esc(st.floorName) + '</strong> — ' + esc(st.source) + ' — dead ' + esc(AN.renderTraced(st.dead)) + ', imposed ' + esc(AN.renderTraced(st.imp)) + ' — ' + esc(st.reason) + '</div>';
          }).join('');
      }
      if (unres.transfers.length) {
        html += '<h3>Transfer loads (' + unres.transfers.length + ')</h3>' +
          unres.transfers.map(function (t) {
            return '<div class="a2s-warn"><strong>' + esc(t.floorName) + '</strong> — ' + esc(t.source) + ' — dead ' + esc(AN.renderTraced(t.dead)) + ', imposed ' + esc(AN.renderTraced(t.imp)) + ' — no beam within 0.15 m on the floor below.</div>';
          }).join('');
      }
      if (unres.panels.length) {
        html += '<h3>Unresolved panels / rooms (' + unres.panels.length + ')</h3>' +
          unres.panels.map(function (p) {
            return '<div class="a2s-warn"><strong>' + esc(p.floorName) + ' — ' + esc(p.room) + '</strong> — ' + fmtNum(p.area, 2) + ' m² — ' + esc(p.reason) + '</div>';
          }).join('');
      }
      if (unres.roof.length) {
        html += '<h3>Roof loads (' + unres.roof.length + ')</h3>' +
          unres.roof.map(function (r) {
            return '<div class="a2s-warn"><strong>' + esc(r.floorName) + '</strong> — ' + fmtNum(r.area, 2) + ' m² of unresolved roof area — estimated ' + esc(AN.renderTraced(r.estimatedLoad)) + ' — ' + esc(r.reason || 'estimate only, not in the takedown') + '</div>';
          }).join('');
      }
      if (!unres.walls.length && !unres.stairs.length && !unres.transfers.length && !unres.panels.length && !unres.roof.length) {
        html += '<p>None — every load has a path to the footings.</p>';
      }
      return html;
    }

    function unresolvedCount(result) {
      var unres = result.unresolved;
      return unres.walls.length + unres.stairs.length + unres.transfers.length + unres.panels.length;
    }

    // Full-scan §5.1 SURFACE — "Try another thickness", beside
    // the slab-thickness setting: the trial re-runs the real slab
    // design at 125 / 150 / 175 / 200 mm and shows the
    // project-wide verdict (how many slabs pass at that
    // thickness, worst slab) — preview only until Apply, which
    // goes through the same path as the slab modal's trial Apply
    // (engineer-name gate, audit entry, loads re-run).
    function slabTrialVerdictHTML(design, thicknessMm) {
      var slabs = (design.slabs || []).filter(function (m) { return !m.groundBearing && !m.undesigned && m.design; });
      var passing = slabs.filter(function (m) { return m.pass; }).length;
      var worst = null;
      slabs.forEach(function (m) { if (!m.pass && (!worst || (m.design.worstRatio || 0) > (worst.design.worstRatio || 0))) worst = m; });
      return '<p style="margin:0">At <strong>' + thicknessMm + ' mm</strong>: <strong>' + passing + ' of ' + slabs.length + ' slabs pass</strong>' +
        (worst ? ' · worst: ' + esc(worst.id) + ' (ratio ' + (worst.design.worstRatio >= 99 ? '—' : fmtNum(worst.design.worstRatio, 2)) + ')' : ' — every slab passes') + '.</p>';
    }

    function openSlabTrialModal() {
      var curH = getSettings().slabThicknessMm;
      var curVerdict = '';
      if (A2S.design) {
        try {
          // A fresh loads run, like the design run above the
          // takedown table: computeDesign mutates column rows, so
          // the rendered takedown must never see it.
          var fresh0 = wbFreshProject(project);
          var loads0 = AN.computeLoads(wbEffectiveProject(fresh0), computeLayouts(fresh0), loadsSettings(fresh0), fresh0.prefs);
          var curDesign = A2S.design.computeDesign(loads0, computeLayouts(fresh0), fresh0, null);
          curVerdict = slabTrialVerdictHTML(curDesign, curH);
        } catch (e) { curVerdict = '<p class="a2s-warn">The design could not run for the current thickness: ' + esc(e.message) + '</p>'; }
      }
      openA2sModal({
        title: 'Try another thickness',
        wide: true,
        bodyHTML: '<p class="a2s-muted" style="font-size:13px">Preview only — nothing is saved until you apply it. The trial re-runs the real slab design at that thickness (the loads re-run too, because the self-weight changes). One thickness for the whole project.</p>' +
          '<p><label>Thickness <select data-trial-thickness aria-label="Trial slab thickness">' +
          [125, 150, 175, 200].map(function (t) {
            return '<option value="' + t + '"' + (t === curH ? ' selected' : '') + '>' + t + ' mm</option>';
          }).join('') + '</select></label></p>' +
          '<div data-trial-verdict>' + curVerdict + '</div>' +
          '<p><button type="button" class="a2s-btn a2s-btn-primary" data-trial-apply>Apply this thickness</button> <span class="a2s-muted" data-trial-status></span></p>',
        actions: [{ label: 'Close' }],
        onOpen: function (sheet, close) {
          var sel = sheet.querySelector('[data-trial-thickness]');
          var applyBtn = sheet.querySelector('[data-trial-apply]');
          var statusEl = sheet.querySelector('[data-trial-status]');
          var verdictEl = sheet.querySelector('[data-trial-verdict]');
          if (!sel) return;
          sel.addEventListener('change', function () {
            var t = parseInt(sel.value, 10);
            if (!t) return;
            if (applyBtn) applyBtn.disabled = true;
            if (statusEl) statusEl.textContent = 'Re-running the slab design at ' + t + ' mm…';
            if (verdictEl) verdictEl.innerHTML = '<p class="a2s-muted"><span class="a2s-spinner" aria-hidden="true"></span> Running the design at ' + t + ' mm…</p>';
            setTimeout(function () {
              try {
                var fresh = wbFreshProject(project);
                var ls2 = clone(loadsSettings(fresh));
                ls2.slabThicknessMm = t;
                var lays2 = computeLayouts(fresh);
                var loads2 = AN.computeLoads(wbEffectiveProject(fresh), lays2, ls2, fresh.prefs);
                var design2 = A2S.design.computeDesign(loads2, lays2, fresh, null);
                if (verdictEl) verdictEl.innerHTML = slabTrialVerdictHTML(design2, t);
                if (statusEl) statusEl.textContent = 'Trial at ' + t + ' mm — preview only, nothing saved.';
              } catch (e) {
                if (verdictEl) verdictEl.innerHTML = '<p class="a2s-warn">Trial could not run: ' + esc(e.message) + '</p>';
                if (statusEl) statusEl.textContent = '';
              } finally {
                if (applyBtn) applyBtn.disabled = false;
              }
            }, 60);
          });
          if (applyBtn) applyBtn.addEventListener('click', function () {
            if (wbCheckerBlocksEdit(ctx)) return;
            var t = parseInt(sel.value, 10);
            if (!t) return;
            if (statusEl) statusEl.textContent = 'Applying ' + t + ' mm…';
            setBusy(applyBtn, true, 'Applying…');
            setTimeout(function () {
              try {
                project = wbFreshProject(project);
                if (wbApplySlabThickness(project, ctx, t, 'all slabs')) { close(); render(); }
              } catch (e) {
                toast(ctx, 'Could not apply the thickness: ' + e.message);
                if (statusEl) statusEl.textContent = '';
              } finally { setBusy(applyBtn, false); }
            }, 60);
          });
        }
      });
    }

    function render() {
      var s = getSettings();
      var c = compute();
      var result = c.result;
      // Stage C — pending takedown modal / selection sync (see
      // above): switch to the takedown view on the member's floor
      // with its kind filter, so its row is visible behind the
      // panel. The member must exist on that floor, or the view
      // stays as it is.
      if (pendingKey || pendingSelSync) {
        var pkParts = (pendingKey || '').split(':');
        var pkKind = pendingKey ? pkParts[0] : (pendingSelSync.kind === 'load-column' ? 'column' : pendingSelSync.kind === 'load-beam' ? 'beam' : 'panel');
        var pkFloor = pendingKey ? parseInt(pkParts[1], 10) : pendingSelSync.floorIndex;
        var pkId = pendingKey ? pkParts.slice(2).join(':') : pendingSelSync.id;
        var pkFl = result && result.perFloor ? result.perFloor[pkFloor] : null;
        var pkFound = false;
        if (pkFl) {
          var pkList = pkKind === 'column' ? pkFl.columns : pkKind === 'beam' ? pkFl.beams : pkFl.panels;
          (pkList || []).forEach(function (x) { if (x.id === pkId) pkFound = true; });
        }
        if (pkFound) {
          state.view = 'takedown';
          if (isFinite(pkFloor)) state.floor = pkFloor;
          state.takedownFilter = pkKind === 'column' ? 'columns' : pkKind === 'beam' ? 'beams' : 'panels';
          if (pendingKey) pendingOpenKey = pendingKey;
        }
        pendingKey = null; pendingSelSync = null;
      }
      var cover = AN.coverFor(s.exposure, s.fcu);
      var ww = AN.wallWeight(s);
      var conf = (project.analysis && project.analysis.confirmation) || null;
      var confState = conf && result ? AN.isConfirmationStale(result, conf) : { confirmed: false, stale: false };

      var html = wbShellOpen(project, 'loads', ctx, { layouts: layouts }) +
        wbMobileChecksStripHTML(project) +
        '<h1>' + esc(project.name) + ' — Loads &amp; takedown</h1>' +
        '<p class="a2s-muted" style="font-size:13px">Phase A: loads and the load path down to the footings. No member is designed here — the engineer confirms the loads first, and member design (Phase B) comes after.</p>' +
        (loadError ? '<div class="a2s-error">' + esc(loadError) + '</div>' : '') +
        (c.error ? '<div class="a2s-error">Could not compute the loads: ' + esc(c.error) + '</div>' : '');

      if (result) {
        // Segmented control (spec §3.6): one route, two views.
        html += '<div class="a2s-filter-row" role="tablist" aria-label="Loads view">' +
          '<button type="button" class="a2s-tab a2s-filter" role="tab" data-loads-view="inputs" aria-pressed="' + (state.view === 'inputs') + '">Inputs</button>' +
          '<button type="button" class="a2s-tab a2s-filter" role="tab" data-loads-view="takedown" aria-pressed="' + (state.view === 'takedown') + '">Takedown</button>' +
          '</div>';

        if (state.view === 'inputs') {
          // ---- status ----
          var totalRooms = 0, unresRooms = 0, totalPanels = 0, roomFacePanels = 0;
          result.perFloor.forEach(function (f) {
            totalPanels += f.panels.length;
            unresRooms += f.unresolvedRooms.length;
            f.panels.forEach(function (p) { if (p.roomFace) roomFacePanels++; });
          });
          project.storeys.forEach(function (fl) { totalRooms += (fl.rooms || []).length; });
          var resolvedRooms = totalRooms - unresRooms;
          var panelsText = 'Panels: ' + resolvedRooms + ' of ' + totalRooms + ' rooms in panels (' + totalPanels + ' panels';
          panelsText += roomFacePanels
            ? ' — ' + (totalPanels - roomFacePanels) + ' beam-closed, ' + roomFacePanels + ' ground-bearing room areas)'
            : ' — beam-closed)';
          var windText = result.wind.state === 'missing' ? 'Wind: not entered — wind checks blocked (gravity takedown runs)' :
            result.wind.state === 'not-governing' ? 'Wind: not governing — engineer assumption recorded' :
            'Wind: ' + result.wind.message;
          var confText = !conf ? 'Confirmation: not confirmed yet' :
            confState.confirmed ? 'Confirmation: ✓ confirmed' :
            'Confirmation: ⚠ stale — loads changed since confirmation';
          html += '<div class="a2s-card"><h2 style="margin-top:0">Status</h2><div class="a2s-status">' +
            loadsStatusItem(unresRooms ? '⚠' : '✓', panelsText) +
            loadsStatusItem(result.totals.unresolvedTransfer.value > 0 ? '⚠' : '✓', 'Transfer loads with no path: ' + result.unresolved.transfers.length + ' items · ' + AN.renderTraced(result.totals.unresolvedTransfer)) +
            loadsStatusItem(result.totals.unresolvedWall.value > 0 ? '⚠' : '✓', 'Wall loads with no path: ' + AN.renderTraced(result.totals.unresolvedWall)) +
            loadsStatusItem(result.totals.unresolvedStair.value > 0 ? '⚠' : '✓', 'Stair loads with no path: ' + AN.renderTraced(result.totals.unresolvedStair)) +
            loadsStatusItem(result.wind.blocked ? '⚠' : '✓', windText) +
            loadsStatusItem('✓', 'Storey height: ' + result.perFloor.map(function (pf) { return pf.name + ' ' + pf.height + ' m'; }).join(' · ') + (((s.storeyHeightM != null) || ((s.storeyHeightByFloor || []).some(function (v) { return v != null; }))) ? ' (entered)' : ' (3.0 m default — enter the real heights below)')) +
            loadsStatusItem(confState.confirmed ? '✓' : (confState.stale ? '⚠' : '—'), confText) +
            '</div>' +
            (result.totals.unresolvedTransfer.value > 0
              ? '<div class="a2s-warn"><strong>Read this first:</strong> ' + AN.renderTraced(result.totals.unresolvedTransfer) + ' of column load has no path to the footings — upper columns land where no column and no beam below carries them. The footing total below EXCLUDES this load. Resolve the transfer beams or the grid alignment before member design; the load is not invented away.</div>'
              : '') + '</div>';

          // ---- warnings ----
          if (result.warnings.length) {
            html += '<div class="a2s-card"><h2 style="margin-top:0">Warnings (' + result.warnings.length + ')</h2>' +
              result.warnings.map(function (w) { return '<div class="a2s-warn">' + esc(w) + '</div>'; }).join('') + '</div>';
          }

          // ---- materials & preferences ----
          html += '<div class="a2s-card"><h2 style="margin-top:0">Materials &amp; preferences</h2>' +
            '<p class="a2s-muted" style="font-size:13px">Every setting is editable. The standard sits beside it; a deviation warns by name and is always allowed.</p>' +
            numField('Concrete grade fcu (N/mm²)', 'fcu', s.fcu, 'C30 (BS 8110-1:1997)') +
            numField('Steel fy (N/mm²)', 'fy', s.fy, '460 N/mm² (BS 8110-1:1997)') +
            '<p class="a2s-formula">Design stress = 0.87 × fy = 0.87 × ' + s.fy + ' = <strong>' + (0.87 * s.fy) + ' N/mm²</strong> (BS 8110 Amendment 3, γm,steel = 1.15). Do not confuse with the lever-arm cap z ≤ 0.95d.</p>' +
            '<p class="a2s-formula">' + (cover.permitted
              ? 'Nominal cover: <strong>' + cover.coverMm + ' mm</strong> for C' + s.fcu + ' / ' + esc(s.exposure) + ' exposure (BS 8110 Table 3.3).'
              : '⚠ ' + esc(cover.message)) + '</p>' +
            numField('Slab thickness (mm)', 'slabThicknessMm', s.slabThicknessMm, '150 mm (starting default)') +
            '<p><button type="button" class="a2s-btn" data-act="slab-trial">Try another thickness</button> <span class="a2s-muted" style="font-size:13px">Preview the slab design at 125 / 150 / 175 / 200 mm before changing it — one thickness for the whole project.</span></p>' +
            numField('Finishes + partitions (kN/m²)', 'finishes', s.finishes, '1.0 kN/m²') +
            selectField('Wall construction', 'wallType', s.wallType, Object.keys(AN.WALL_TYPES).map(function (k) { return [k, AN.WALL_TYPES[k].label]; }), '225 mm hollow sandcrete block wall — 3.0 kN/m² (verified)') +
            '<p class="a2s-formula">Wall weight: <strong>' + ww.weight + ' kN/m² of wall face</strong>. ' + esc(ww.type ? ww.type.derivation : '') + ' Source: ' + esc(ww.type ? ww.type.source : '') + '</p>' +
            selectField('Stair use', 'stairUse', s.stairUse, [['dwelling', 'Within one dwelling — 1.5 kN/m²'], ['shared-stair', 'Shared stair in a block of flats — 3.0 kN/m²']], '1.5 kN/m² dwelling / 3.0 kN/m² shared (BS 6399-1 Table 1)') +
            numField('Floor-to-floor height for every floor (m)', 'storeyHeightM', s.storeyHeightM, '3.0 m (default when blank)', 'The project height — sets every floor. Wall loads, column slenderness and stairs all use it. Enter the real height from the drawings.') +
            numField('Stair waist thickness (mm) — assumption, confirm from the drawing', 'stairWaistMm', s.stairWaistMm, '150 mm (assumption)') +
            '</div>';

          // ---- ground-floor slab: carried by the frame, or ground-bearing? ----
          // Full-scan §5.1 SURFACE — this choice changes every
          // column total, so it is its own card with a plain
          // heading, not a checkbox at the bottom of the long
          // Materials card.
          html += '<div class="a2s-card"><h2 style="margin-top:0">Ground-floor slab — carried by the frame?</h2>' +
            '<label class="a2s-check-row"><input type="checkbox" data-set="groundSlabCarried"' + (s.groundSlabCarried ? ' checked' : '') + '><span>Ground-floor slab is carried by the frame (not ground-bearing).</span></label>' +
            '<p class="a2s-muted" style="font-size:13px">By default the ground slab is ground-bearing: its load is computed and shown but excluded from the column totals. Tick the box only when the ground slab is genuinely suspended on the frame.</p></div>';

          // ---- floor uses ----
          html += '<div class="a2s-card"><h2 style="margin-top:0">Floor uses</h2>' +
            '<p class="a2s-muted" style="font-size:13px">Set the use of every floor — the imposed load follows it. A labelled room follows its label\u2019s use; an unlabelled room follows its floor\u2019s use.</p>' +
            project.storeys.map(function (f, i) {
              var u = s.floorUses[i] || 'dwelling';
              var custom = (s.customQk && s.customQk[String(i)] != null) ? s.customQk[String(i)] : '';
              var out = '<div class="a2s-field"><label>' + esc(f.name || floorName(i)) + '</label>' +
                '<select data-floor-use="' + i + '">' + useOptions().map(function (o) {
                  return '<option value="' + esc(o[0]) + '"' + (o[0] === u ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
                }).join('') + '</select></div>';
              if (u === 'other') {
                out += '<div class="a2s-field"><label>Imposed load for this floor (kN/m²) — required, no default</label>' +
                  '<input type="number" step="any" data-custom-qk="' + i + '" value="' + custom + '" inputmode="decimal"></div>';
              }
              if (u === 'parking-G') {
                out += '<div class="a2s-warn">Parking category G (vehicles over 2500 kg) is "to be determined" in BS 6399-1 Table 1 — there is no default. Ask the engineer; the imposed load on this floor is excluded until a value is entered.</div>';
              }
              return out;
            }).join('') + '</div>';

          // ---- wind ----
          html += '<div class="a2s-card"><h2 style="margin-top:0">Wind — BS 6399-2</h2>' +
            '<p class="a2s-muted" style="font-size:13px">A basic wind speed is REQUIRED, or an explicit "not governing" assumption. No wind speed is ever invented. Wind checks stay blocked until one of the two is entered; the gravity takedown is not blocked.</p>' +
            numField('Basic wind speed (m/s)', 'wind.speedMs', s.wind.speedMs, 'none — enter a value with its source') +
            '<div class="a2s-field"><label>Source of the wind speed</label>' +
            '<input type="text" data-set="wind.source" value="' + esc(s.wind.source || '') + '" placeholder="e.g. BS 6399-2 map, site anemometer">' +
            '<div class="a2s-std">Standard: a named source, not a remembered number</div></div>' +
            '<label class="a2s-check-row"><input type="checkbox" data-set="wind.notGoverning"' + (s.wind.notGoverning ? ' checked' : '') + '><span>Wind is not governing — engineer to confirm (recorded as an assumption).</span></label>' +
            '<p class="a2s-formula">' + esc(result.wind.message) + '</p></div>';

          // ---- roof ----
          var topFloor = result.perFloor[nFloors - 1];
          html += '<div class="a2s-card"><h2 style="margin-top:0">Roof — top storey only</h2>' +
            '<p class="a2s-muted" style="font-size:13px">The roof load is taken as the entered build-up value, stated plainly. The timber truss / concrete slab design is Phase F.</p>' +
            numField('Roof dead build-up (kN/m²) — required, no default', 'roof.deadBuildUp', s.roof.deadBuildUp, 'none — enter the build-up') +
            selectField('Roof access', 'roof.access', s.roof.access, [[false, 'No access — imposed 0.75 kN/m²'], [true, 'With access — imposed 1.5 kN/m²']], '0.75 kN/m² no access / 1.5 kN/m² with access (BS 6399-1 Table 1)') +
            (topFloor.roofMissing ? '<div class="a2s-warn">Roof dead load has not been entered — the top-storey takedown excludes roof dead load until the build-up is entered (no default is invented).</div>' : '') +
            '</div>';

          // ---- confirmation gate (footer of the Inputs view) ----
          html += '<div class="a2s-card"><h2 style="margin-top:0">Confirm the loads</h2>' +
            '<p>The takedown above is the loads the member design will be built on. Confirm it only when you have checked it — the confirmation records the fingerprint of these exact loads, the unresolved counts, and the wind state.</p>' +
            (conf
              ? '<p><strong>' + (confState.confirmed ? '✓ Confirmed' : '⚠ Stale') + '</strong> — confirmed ' + esc(conf.confirmedAt || '') +
                ' · unresolved at confirmation: wall ' + fmtNum(conf.unresolvedWall, 1) + ' kN, stair ' + fmtNum(conf.unresolvedStair, 1) + ' kN, transfer ' + fmtNum(conf.unresolvedTransfer, 1) + ' kN, rooms ' + conf.unresolvedRooms +
                ' · wind: ' + esc(conf.windState) + '. ' +
                (confState.confirmed ? 'The loads have not changed since.' : 'The loads have changed since — confirm again before member design.') + '</p>'
              : '<p><strong>Not confirmed yet.</strong></p>') +
            '<p><button type="button" class="a2s-btn a2s-btn-primary" data-act="confirm-loads">Confirm loads</button></p>' +
            '<p class="a2s-muted" style="font-size:13px">Member design (Beams, Columns, Slabs, Footings, Stairs, Roof) starts after this confirmation — Phase B and later. Confirming with unresolved items records them; it does not make them disappear.</p></div>';
        } else {
          // ---- Takedown view ----
          var fl = result.perFloor[state.floor];
          var t = result.totals;
          // Totals stay as a compact card at the top of this view.
          html += '<div class="a2s-card"><h2 style="margin-top:0">Totals — footings</h2><dl class="a2s-kv">' +
            kvRow('Footing service total', t.footing.serviceTotal) +
            kvRow('Footing ultimate total', t.footing.ultimateTotal) +
            kvRow('Footing ultimate (reduced)', t.footing.ultimateReducedTotal) +
            kvRow('Introduced dead', t.introduced.dead) +
            kvRow('Introduced imposed', t.introduced.imposed) +
            kvRow('Introduced roof imposed', t.introduced.roofImposed) +
            kvRow('Column self-weight', t.columnSelfWeight) +
            kvRow('Ground slab excluded', t.groundSlabExcluded) +
            kvRow('Balance residual', t.balanceResidual) +
            '</dl>' +
            '<p class="a2s-muted" style="font-size:13px">Balance residual should be ~0 kN: introduced load minus the load routed to the footings and the unresolved transfers. The footing totals exclude the unresolved transfer load — see the warning on the Inputs view.</p></div>';

          // ---- transfer beams (Phase B) — the design run, hoisted
          // here so the load-path chain below can use its footings.
          // A second, fresh loads run feeds the design:
          // resolveTransferLoads mutates column rows, so the
          // takedown above must never see it — the fresh loads are a
          // separate object, so hoisting changes nothing the table
          // reads.
          var designRun = null;
          if (A2S.design) {
            try {
              var freshLoads = AN.computeLoads(wbEffectiveProject(project), layouts, getSettings(), project.prefs);
              designRun = A2S.design.computeDesign(freshLoads, layouts, project, null);
            } catch (e) { designRun = null; }
          }

          // Stage G — the load path as a chain (slab → beam →
          // column → footing) for one column stack, from the real
          // takedown data. The table below stays the detail.
          html += wbLoadPathChainHTML(result, designRun, state.pathCol || wbState.loadPathCol || null, AN);

          // Filterable table — one row per column / beam / panel.
          // Tap a row for that member's full traced breakdown.
          html += '<div class="a2s-card"><h2 style="margin-top:0">Slab panels &amp; takedown — ' + esc(fl.name) + '</h2>' + floorTabs();
          html += '<div class="a2s-filter-row" role="group" aria-label="Filter takedown rows">' +
            '<button type="button" class="a2s-tab a2s-filter" data-takedown-filter="all" aria-pressed="' + (state.takedownFilter === 'all') + '">All (' + (fl.columns.length + fl.beams.length + fl.panels.length) + ')</button>' +
            '<button type="button" class="a2s-tab a2s-filter" data-takedown-filter="columns" aria-pressed="' + (state.takedownFilter === 'columns') + '">Columns (' + fl.columns.length + ')</button>' +
            '<button type="button" class="a2s-tab a2s-filter" data-takedown-filter="beams" aria-pressed="' + (state.takedownFilter === 'beams') + '">Beams (' + fl.beams.length + ')</button>' +
            '<button type="button" class="a2s-tab a2s-filter" data-takedown-filter="panels" aria-pressed="' + (state.takedownFilter === 'panels') + '">Panels (' + fl.panels.length + ')</button>' +
            '</div>' +
            '<p class="a2s-muted" style="font-size:13px">Load just below this floor: beam reactions + wall load + column self-weight. The reduced ultimate is the column/footing design load; column moments in Phase B use the unreduced load. Tap a row for the full traced breakdown.</p>';
          var takeRows = [];
          if (state.takedownFilter === 'all' || state.takedownFilter === 'columns') {
            fl.columns.forEach(function (col) {
              var transferFlag = '';
              if (col.status === 'new' && col.floorIndex > 0) {
                var belowFl2 = result.perFloor[col.floorIndex - 1];
                var unresT = (belowFl2.unresolvedTransfers || []).some(function (x) { return x.source.indexOf('Column ' + col.id + ' ') === 0; });
                transferFlag = unresT ? ' · ⚠ Transfer unresolved' : ' · ✓ Transfers below';
              }
              takeRows.push('<button type="button" class="a2s-member-row" data-take="column:' + col.floorIndex + ':' + esc(col.id) + '">' +
                '<span class="a2s-member-row-id">' + esc(col.id) + '</span>' +
                '<span class="a2s-member-row-sub">' + esc(col.status === 'new' ? 'New — starts here' : 'Continuing') + ' · ' + wbPosText(col.x, col.y, wbFloorOriginCols(fl.columns)) + transferFlag + '</span>' +
                '<span>service ' + esc(AN.renderTraced(col.serviceLoad)) + ' · ult ' + esc(AN.renderTraced(col.ultimateLoad)) + ' · ult red ' + esc(AN.renderTraced(col.ultimateLoadReduced)) + '</span>' +
                '</button>');
            });
          }
          if (state.takedownFilter === 'all' || state.takedownFilter === 'beams') {
            fl.beams.forEach(function (b) {
              takeRows.push('<button type="button" class="a2s-member-row" data-take="beam:' + state.floor + ':' + esc(b.id) + '">' +
                '<span class="a2s-member-row-id">' + esc(b.id) + '</span>' +
                '<span class="a2s-member-row-sub">' + esc(AN.renderTraced(b.length)) + '</span>' +
                '<span>reactions ' + esc(AN.renderTraced(b.reactionLeft.service)) + ' / ' + esc(AN.renderTraced(b.reactionRight.service)) + ' (service)</span>' +
                '</button>');
            });
          }
          if (state.takedownFilter === 'all' || state.takedownFilter === 'panels') {
            fl.panels.forEach(function (p) {
              takeRows.push('<button type="button" class="a2s-member-row" data-take="panel:' + state.floor + ':' + esc(p.id) + '">' +
                '<span class="a2s-member-row-id">' + esc(p.id) + '</span>' +
                '<span class="a2s-member-row-sub">' + esc(p.type) + ' · ' + fmtNum(p.lx, 2) + ' × ' + fmtNum(p.ly, 2) + ' m · ' + fmtNum(p.area, 2) + ' m²' + (p.groundBearing ? ' · ground-bearing' : '') + '</span>' +
                '<span>service ' + esc(AN.renderTraced(p.loadService)) + '</span>' +
                '</button>');
            });
          }
          if (!takeRows.length) html += '<p>No rows in this filter on this floor.</p>';
          else html += takeRows.join('');
          html += '</div>';

          // ---- unresolved, listed inline (full-scan §3.25) ----
          // The unresolved items are listed here, where they can
          // be acted on — not behind a chip that opens a modal.
          html += '<div class="a2s-card"><h2 style="margin-top:0">Unresolved — loads with no path (' + unresolvedCount(result) + ' items)</h2>' + unresolvedListHTML(result) + '</div>';

          // Full-scan §3.25 — the Transfer beams card (Phase B
          // content), the Transfer columns card (Phase D content)
          // and the Method note card are gone from this page: the
          // transfer-beam summary lives on the Beams page, the
          // transfer-column proposal on the Footings page, and the
          // method note in help/documentation. The design run above
          // stays: the load-path chain uses its footings.
        }
      }

      html += '</div>' + wbShellClose(project, 'loads', ctx);
      rootEl.innerHTML = html;

      // ---- bind ----
      bindWorkbench(rootEl, project, 'loads', ctx);
      rootEl.querySelectorAll('[data-set]').forEach(function (el) {
        el.addEventListener('change', onSettingChange);
      });
      rootEl.querySelectorAll('[data-floor-use]').forEach(function (el) {
        el.addEventListener('change', function () {
          var s2 = getSettings();
          if (wbCheckerBlocksEdit(ctx)) { render(); return; }
          var i = parseInt(el.getAttribute('data-floor-use'), 10);
          s2.floorUses[i] = el.value;
          saveLoadsSettings(project, s2);
          render();
        });
      });
      rootEl.querySelectorAll('[data-custom-qk]').forEach(function (el) {
        el.addEventListener('change', function () {
          var s2 = getSettings();
          if (wbCheckerBlocksEdit(ctx)) { render(); return; }
          var i = el.getAttribute('data-custom-qk');
          s2.customQk = s2.customQk || {};
          if (el.value === '') delete s2.customQk[i];
          else s2.customQk[i] = parseFloat(el.value);
          saveLoadsSettings(project, s2);
          render();
        });
      });
      rootEl.querySelectorAll('[data-take-floor]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.floor = parseInt(b.getAttribute('data-take-floor'), 10);
          render();
        });
      });
      rootEl.querySelectorAll('[data-loads-view]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.view = b.getAttribute('data-loads-view');
          render();
        });
      });
      rootEl.querySelectorAll('[data-takedown-filter]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.takedownFilter = b.getAttribute('data-takedown-filter');
          render();
        });
      });
      rootEl.querySelectorAll('[data-take]').forEach(function (b) {
        b.addEventListener('click', function () {
          // Full-scan §5.1 SURFACE — the row opens the full
          // traced breakdown directly; the properties panel is
          // the extra step, not the way in.
          var parts = b.getAttribute('data-take').split(':');
          openTakedownModal(parts[0], parseInt(parts[1], 10), parts.slice(2).join(':'));
        });
      });
      // Stage G — the load-path chain: the picker switches the
      // stack; a chain step opens that member (properties panel,
      // plus the takedown modal on this page). Stage H — the
      // footing step used to open the panel only: the footing has
      // no takedown row, so it never got a modal. The Footings
      // page already opens a footing modal from
      // pendingMemberModal, so the footing step now goes there
      // with the modal pending — the same one-tap full
      // calculation as the other steps.
      rootEl.querySelectorAll('[data-load-path]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          state.pathCol = sel.value || null;
          wbState.loadPathCol = state.pathCol;
          render();
        });
      });
      rootEl.querySelectorAll('[data-chain-step]').forEach(function (b) {
        b.addEventListener('click', function () {
          var parts = (b.getAttribute('data-chain-step') || '').split(':');
          var kind = parts[0], fi = parseInt(parts[1], 10), id = parts.slice(2).join(':');
          if (kind === 'footing') {
            wbState.selection = { kind: 'footing', floorIndex: 0, id: id };
            wbState.pendingMemberModal = 'footing:0:' + id;
            go(ctx, '#/app/project/' + project.id + '/footings');
            return;
          }
          wbState.selection = { kind: kind === 'panel' ? 'slab' : kind, floorIndex: fi, id: id };
          wbState.pendingMemberModal = kind + ':' + fi + ':' + id;
          wbState.pendingLoadsView = 'takedown';
          go(ctx, '#/app/project/' + project.id + '/loads');
        });
      });
      var confirmBtn = rootEl.querySelector('[data-act="confirm-loads"]');
      if (confirmBtn) confirmBtn.addEventListener('click', function () {
        setBusy(confirmBtn, true, 'Confirming…');
        try { confirmLoads(); } finally { setBusy(confirmBtn, false); }
      });
      var trialBtn = rootEl.querySelector('[data-act="slab-trial"]');
      if (trialBtn) trialBtn.addEventListener('click', openSlabTrialModal);
      // Stage C — pending takedown modal (panel's "Open full
      // calculation"): open it on first paint, after the list is bound.
      if (pendingOpenKey) {
        var ok = pendingOpenKey;
        pendingOpenKey = null;
        var okParts = ok.split(':');
        openTakedownModal(okParts[0], parseInt(okParts[1], 10), okParts.slice(2).join(':'));
      }
    }

    render();
  };

  /* ---------- Beams & Columns (analysis Phase B) ---------- */
  function designSettingsFor(project) {
    var DS = A2S.design;
    if (!DS) return null;
    var saved = (project.analysis && project.analysis.designSettings) || null;
    return DS.normalizeDesignSettings(saved);
  }

  function saveDesignSettings(project, settings) {
    project.analysis = project.analysis || {};
    project.analysis.designSettings = settings;
    saveProject(project);
  }

  // Shared Design settings modal (ui-redesign-spec §3.7, R4 + Q2).
  // ONE component for the design-phase fields (analysis method, base
  // fixity, max beam depth / column size / slab thickness, link
  // diameter, engineer name, braced) — the same fields, the same
  // standards text, the same engineer-name gate wherever they are
  // edited. The four layout fields (max/min span, column/beam
  // size) do NOT live here — they live in Design conditions
  // (merged there 1 Jan 2027, §3.13/§3.24); there is no
  // design-code field anywhere — the engine is BS 8110-only
  // (H4 verified). Opening never re-runs anything; Apply saves
  // once and re-runs once (opts.rerender); Cancel leaves the
  // design untouched.
  //   opts = { design, isBeams, rerender, extraHTML, extraRead }
  //   design: the run's design object (must-verify + wind note).
  //   extraHTML / extraRead(sheet, next): a route's extra fields
  //     (e.g. the stairs storey-height override) — read on Apply.
  function designSettingsModal(project, ctx, opts) {
    opts = opts || {};
    var s = designSettingsFor(project);
    var d = opts.design || null;
    var bodyHTML =
      '<p class="a2s-muted" style="font-size:13px">Every setting is editable. The standard sits beside it; a deviation is flagged by name and always allowed. The analysis method is stored per project — switching it re-runs the design.</p>' +
      '<div class="a2s-field"><label for="a2s-ds-method">Analysis method</label><select id="a2s-ds-method" data-dset="analysisMethod"><option value="coefficients"' + (s.analysisMethod === 'coefficients' ? ' selected' : '') + '>Table 3.5 coefficients (default)</option><option value="solver"' + (s.analysisMethod === 'solver' ? ' selected' : '') + '>Frame solver — matrix stiffness (Phase H1)</option></select><div class="a2s-std">Standard: coefficients (the shipped method until the solver is validated). The solver is validated against hand calculations; a live ProtaStructure cross-check is still owed — see the must-verify note below.</div></div>' +
      '<div class="a2s-field"><label for="a2s-ds-fixity">Base fixity (frame solver only)</label><select id="a2s-ds-fixity" data-dset="baseFixity"><option value="pinned"' + (s.baseFixity === 'pinned' ? ' selected' : '') + '>Pinned base (default)</option><option value="fixed"' + (s.baseFixity === 'fixed' ? ' selected' : '') + '>Fixed base</option></select><div class="a2s-std">Standard: pinned (pad footing on soil, BS 8110 §4.1). Only the frame solver uses this — the coefficients method is unaffected.</div></div>' +
      '<div class="a2s-field"><label for="a2s-ds-maxdepth">Maximum beam depth (mm)</label><input id="a2s-ds-maxdepth" type="number" data-dset="maxBeamDepthMm" value="' + s.maxBeamDepthMm + '"><div class="a2s-std">Standard: 600 mm (site limit for Fix-it deepening)</div></div>' +
      '<div class="a2s-field"><label for="a2s-ds-maxcol">Maximum column size (mm)</label><input id="a2s-ds-maxcol" type="number" data-dset="maxColSizeMm" value="' + s.maxColSizeMm + '"><div class="a2s-std">Standard: 300 mm square (site limit for Fix-it enlargement)</div></div>' +
      '<div class="a2s-field"><label for="a2s-ds-maxslab">Maximum slab thickness (mm)</label><input id="a2s-ds-maxslab" type="number" data-dset="maxSlabThicknessMm" value="' + s.maxSlabThicknessMm + '"><div class="a2s-std">Standard: 250 mm (site limit for Fix-it thickening — one thickness for all slabs)</div></div>' +
      '<div class="a2s-field"><label for="a2s-ds-linkdia">Link diameter (mm)</label><input id="a2s-ds-linkdia" type="number" data-dset="linkDiaMm" value="' + s.linkDiaMm + '"><div class="a2s-std">Standard: 8 mm (BS 8110 cl. 3.12.7) — minimum diameter must-verify</div></div>' +
      '<div class="a2s-field"><label for="a2s-ds-name">Engineer name (recorded on every change)</label><input id="a2s-ds-name" type="text" data-dset="engineerName" value="' + esc(s.engineerName || '') + '" placeholder="e.g. B. K. Ayomide"><div class="a2s-std">Required before any Fix-it or edit</div></div>' +
      '<label class="a2s-check-row"><input type="checkbox" data-dset="braced"' + (s.braced ? ' checked' : '') + '><span>Frame is braced (Table 3.19 β). Unbraced uses Table 3.20 β — must-verify.</span></label>' +
      (opts.extraHTML || '') +
      (d && d.mustVerify ? d.mustVerify.map(function (mv) {
        return '<div class="a2s-mustverify"><strong>Must verify:</strong> ' + esc(mv.note) + '</div>';
      }).join('') : '') +
      (opts.isBeams ? '' : '<p class="a2s-formula">' + esc((d && d.windNote) || '') + '</p>');
      // Removal Worker A (1 Jan 2027, §3.13/§3.24 MERGE) — the
      // Layout settings button + note are gone with the modal:
      // the layout fields (max/min span, column/beam size) live
      // in Design conditions now; the design-code select is not
      // merged (the engine is BS 8110-only, H4 verified).
    openA2sModal({
      title: 'Design settings',
      wide: true,
      bodyHTML: bodyHTML,
      actions: [
        { label: 'Cancel' },
        // Apply is wired in onOpen below (it must read the live
        // field values, go busy while it saves + re-runs, and
        // close only when that run is done) — close:false here so
        // the generic action handler never closes it first.
        { label: 'Apply', kind: 'primary', close: false }
      ],
      onOpen: function (sheet, close) {
        // The Apply button is wired here (not in the actions
        // array) because it must read the live field values, go
        // busy while the caller re-runs, and close only when that
        // run is done.
        var applyBtn = sheet.querySelector('[data-modal-act="1"]');
        if (applyBtn) applyBtn.addEventListener('click', function () {
          if (applyBtn._a2sBusy) return;
          function readVal(key) {
            var el = sheet.querySelector('[data-dset="' + key + '"]');
            if (!el) return undefined;
            if (el.type === 'checkbox') return el.checked;
            if (el.type === 'number') return el.value === '' ? null : parseFloat(el.value);
            return el.value;
          }
          var next = clone(s);
          ['analysisMethod', 'baseFixity', 'maxBeamDepthMm', 'maxColSizeMm', 'maxSlabThicknessMm', 'linkDiaMm', 'engineerName', 'braced'].forEach(function (k) {
            var v = readVal(k);
            if (v !== undefined) next[k] = v;
          });
          if (opts.extraRead) opts.extraRead(sheet, next);
          // The engineer-name gate, enforced on Apply as well as
          // on a fix: the modal stays open until a name is given.
          if (!(next.engineerName || '').trim()) {
            toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.');
            return;
          }
          setBusy(applyBtn, true, 'Applying…');
          // Stage E — Checker is review-only: design settings are
          // a design edit.
          try {
            if (wbCheckerBlocksEdit(ctx)) return;
            wbRecordAudit(project, 'setting', 'Design settings saved');
            saveDesignSettings(project, next);
          }
          finally { setBusy(applyBtn, false); }
          if (opts.rerender) opts.rerender();
          close();
        });
      }
    });
  }

  function getDesignOverrides(project) {
    // A deep clone, never the live object: every edit site mutates
    // the returned overrides and then saves them, and the undo
    // snapshot (wbPushUndo, inside saveDesignOverrides) must see the
    // state BEFORE the edit — with the live object the edit had
    // already landed in it, so undo restored the edited state.
    try { return JSON.parse(JSON.stringify((project.analysis && project.analysis.designOverrides) || {})); } catch (e) { return {}; }
  }

  // Stage E — auditText (optional) records the fix/edit as a
  // real audit event before the save, so the trail carries it.
  // The engine's applied string alone never names the member
  // ('Depth 450 mm → 500 mm'), so the call sites label it.
  function wbFixAuditText(member, appliedText) {
    if (!member) return appliedText;
    var word = WB_KIND_WORDS[member.kind] || member.kind;
    return word + ' ' + member.id + ': ' + appliedText;
  }
  function saveDesignOverrides(project, overrides, auditText) {
    // Stage 2 — undo: snapshot the model + overrides before the
    // overwrite, so an applied fix or edit can be undone.
    wbPushUndo(project);
    project.analysis = project.analysis || {};
    project.analysis.designOverrides = overrides;
    if (auditText) wbRecordAudit(project, 'fix', auditText);
    saveProject(project);
  }

  // Fresh loads on every run: resolveTransferLoads mutates column rows,
  // so a design run must never reuse a loads object — UI Fix-it re-runs
  // included. The Loads page takedown is never fed a mutated object.
  function computeDesignFor(project) {
    var AN = A2S.analysis, DS = A2S.design;
    var layouts = computeLayouts(project);
    var settings = loadsSettings(project);
    var loads = AN.computeLoads(wbEffectiveProject(project), layouts, settings, project.prefs);
    var design = DS.computeDesign(loads, layouts, project, null);
    return { layouts: layouts, loads: loads, design: design };
  }

  // Phase H2 — the BBS context for a run. The storey heights are
  // the heights the design itself used: the layout height with the
  // AN.STANDARDS.storeyHeight fallback (computeDesign line 3128).
  // A column length from any other height would not match the
  // column that was designed.
  function bbsContextFor(layouts, design) {
    var AN = A2S.analysis;
    var stdH = (AN && AN.STANDARDS && AN.STANDARDS.storeyHeight) || 3.0;
    return {
      storeyHeightMm: layouts.map(function (l) {
        var h = (typeof l.height === 'number' && isFinite(l.height)) ? l.height : stdH;
        return h * 1000;
      }),
      fcu: design.settings.fcu, fy: design.settings.fy, coverMm: design.coverMm
    };
  }
  // Build the BBS for a fresh run (computeDesignFor). The BBS is
  // computed live from the design on every render and every export,
  // so a design change marks the whole-project and per-floor files
  // stale together by construction — there is no stored copy to
  // go stale. Returns null when js/bbs.js did not load.
  function buildBBSForRun(run) {
    if (!run || !A2S.bbs || !A2S.bbs.buildBBS) return null;
    try { return A2S.bbs.buildBBS(run.design, bbsContextFor(run.layouts, run.design)); }
    catch (e) { return null; }
  }

  // Worker 7 (A4/H3, 1 Jan 2027) — parseBars is deleted with
  // wbApplyMemberEdit: its only caller was the pop-up's
  // beam/column Apply (bottomBars/topBars/bars fields).

  // Slab bars are written "H10 @ 200" (diameter, spacing in mm).
  // Spacing is rounded to the nearest 25 mm; diameters 8/10/12/16 only.
  function slabBarsLabel(bars) {
    return bars ? 'H' + bars.dia + ' @ ' + bars.spacing : '—';
  }

  function verdictBadge(member) {
    if (member.accepted) return '<span class="a2s-verdict a2s-verdict-accepted">ACCEPTED — engineer sign-off</span>';
    if (member.pass) return '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>';
    return '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>';
  }

  function checksTable(checks) {
    return '<div class="a2s-table-wrap"><table class="a2s-checks"><thead><tr><th>Check</th><th>Demand</th><th>Capacity</th><th>Ratio</th><th>Result</th><th>Clause</th></tr></thead><tbody>' +
      checks.map(function (c) {
        return '<tr><td>' + esc(c.label) + '</td><td>' + esc(c.demand) + '</td><td>' + esc(c.capacity) + '</td><td>' + (c.ratio >= 99 ? '—' : fmtNum(c.ratio, 2)) + '</td><td class="' + (c.result === 'pass' ? 'a2s-check-pass' : 'a2s-check-fail') + '">' + (c.result === 'pass' ? '✓ PASS' : '✗ FAIL') + '</td><td>' + esc(c.clause) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function stepsDetails(steps, AN) {
    if (!steps || !steps.length) return '';
    var lines = [];
    steps.forEach(function (st) {
      var line = AN.traceLine(st);
      if (lines.indexOf(line) === -1) lines.push(line);
    });
    if (!lines.length) return '';
    return '<details class="a2s-details"><summary>Full steps — formula, substituted values, clause</summary>' +
      lines.map(function (l) { return '<p class="a2s-formula">' + esc(l) + '</p>'; }).join('') + '</details>';
  }

  function allSteps(design) {
    var out = (design.steps || []).slice();
    (design.checks || []).forEach(function (c) { (c.steps || []).forEach(function (s) { out.push(s); }); });
    return out;
  }

  function mustVerifyNotes(keys, DS) {
    if (!keys || !keys.length) return '';
    return keys.map(function (k) {
      var note = DS.MUST_VERIFY[k];
      if (!note) return '';
      return '<div class="a2s-mustverify"><strong>Must verify:</strong> ' + esc(note) + '</div>';
    }).join('');
  }

  function beamSectionSvg(d) {
    var b = d.b, h = d.h;
    var s = 110 / Math.max(b, h);
    var w = Math.max(30, b * s), hh = h * s;
    var ox = 16, oy = 10;
    var cover = 25 * s;
    var svgW = Math.ceil(ox * 2 + w), svgH = Math.ceil(oy * 2 + hh);
    function barRow(bars, y) {
      if (!bars) return '';
      var n = bars.count, dia = bars.dia;
      var r = Math.max(3, dia * s / 2);
      var inner = w - 2 * cover;
      var out = '';
      for (var i = 0; i < n; i++) {
        var cx = ox + cover + (n === 1 ? inner / 2 : inner * i / (n - 1));
        out += '<circle cx="' + cx.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="#0F172A" stroke="#fff" stroke-width="1"/>';
      }
      return out;
    }
    var mid = d.mid || {};
    var topBars = (d.left && d.left.compBars) || (d.right && d.right.compBars) || null;
    var botY = oy + hh - cover - (mid.bars ? Math.max(3, mid.bars.dia * s / 2) : 4);
    var topY = oy + cover + (topBars ? Math.max(3, topBars.dia * s / 2) : 4);
    var svg = '<svg width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="Reinforced beam cross-section ' + b + ' by ' + h + ' millimetres">' +
      '<rect x="' + ox + '" y="' + oy + '" width="' + w.toFixed(1) + '" height="' + hh.toFixed(1) + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>' +
      '<rect x="' + (ox + cover).toFixed(1) + '" y="' + (oy + cover).toFixed(1) + '" width="' + (w - 2 * cover).toFixed(1) + '" height="' + (hh - 2 * cover).toFixed(1) + '" fill="none" stroke="#6B7280" stroke-width="1" stroke-dasharray="3 2"/>' +
      barRow(topBars, topY) + barRow(mid.bars, botY) + '</svg>';
    var cap = b + ' × ' + h + ' mm · bottom ' + (mid.bars ? mid.bars.count + 'Y' + mid.bars.dia : '—') +
      ' · top ' + (topBars ? topBars.count + 'Y' + topBars.dia : '—') +
      ' · links R' + (d.links ? d.links.linkDia : 8) + ' @ ' + (d.links ? d.links.spacing : '—') + ' mm';
    return '<div class="a2s-section">' + svg + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  function columnSectionSvg(d) {
    var b = d.b, h = d.h;
    var s = 110 / Math.max(b, h);
    var w = b * s, hh = h * s;
    var ox = 16, oy = 10;
    var cover = 25 * s;
    var svgW = Math.ceil(ox * 2 + w), svgH = Math.ceil(oy * 2 + hh);
    var bars = d.bars || { count: 4, dia: 12 };
    var r = Math.max(3, bars.dia * s / 2);
    var xs = [ox + cover, ox + w - cover], ys = [oy + cover, oy + hh - cover];
    var pts = [[xs[0], ys[0]], [xs[1], ys[0]], [xs[0], ys[1]], [xs[1], ys[1]]];
    if (bars.count >= 6) pts.push([(xs[0] + xs[1]) / 2, ys[0]], [(xs[0] + xs[1]) / 2, ys[1]]);
    if (bars.count >= 8) pts.push([xs[0], (ys[0] + ys[1]) / 2], [xs[1], (ys[0] + ys[1]) / 2]);
    pts = pts.slice(0, bars.count);
    var circles = pts.map(function (p) {
      return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + r.toFixed(1) + '" fill="#0F172A" stroke="#fff" stroke-width="1"/>';
    }).join('');
    var svg = '<svg width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="Reinforced column cross-section ' + b + ' by ' + h + ' millimetres">' +
      '<rect x="' + ox + '" y="' + oy + '" width="' + w.toFixed(1) + '" height="' + hh.toFixed(1) + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>' +
      '<rect x="' + (ox + cover).toFixed(1) + '" y="' + (oy + cover).toFixed(1) + '" width="' + (w - 2 * cover).toFixed(1) + '" height="' + (hh - 2 * cover).toFixed(1) + '" fill="none" stroke="#6B7280" stroke-width="1" stroke-dasharray="3 2"/>' +
      circles + '</svg>';
    var cap = b + ' × ' + h + ' mm · ' + bars.count + 'Y' + bars.dia + ' · links R' + d.linkDia + ' @ ' + d.linkSpacing + ' mm';
    return '<div class="a2s-section">' + svg + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  function fixButtons(member, DS, settings) {
    var props = DS.fixProposalsFor(member, settings);
    return '<div><strong>Fix it — one tap, then the design re-runs:</strong><div class="a2s-fix-row">' +
      props.map(function (p) {
        return '<button type="button" class="a2s-btn" data-fix="' + esc(member.kind + ':' + member.floorIndex + ':' + member.id) + '" data-fix-id="' + esc(p.id) + '" title="' + esc(p.detail) + '">' + esc(p.label) + '</button>';
      }).join('') + '</div>' +
      '<p class="a2s-muted" style="font-size:13px">Every fix is re-verified before it can show as passing. Accepted members show as accepted, not passing.</p></div>';
  }

  function beamCard(member, DS, AN, settings) {
    var d = member.design;
    var methodLabel = (DS.METHOD_LABELS_SHORT && DS.METHOD_LABELS_SHORT[member.method]) || (member.method === 'coefficients' ? 'Table 3.5 coefficients (BS 8110 3.4.3)' : 'Substitute frame (BS 8110 3.2.1.2)');
    var html = '<article class="a2s-member' + (member.pass ? '' : ' a2s-member-fail') + '">' +
      '<div class="a2s-member-head"><div><strong>' + esc(member.id) + '</strong> · ' + fmtNum(member.L, 2) + ' m · ' + esc(methodLabel) +
      (member.override ? ' · <span class="a2s-muted">edited by ' + esc(member.override.by || 'engineer') + '</span>' : '') + '</div>' +
      '<div>' + verdictBadge(member) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + '</span></div></div>' +
      '<div class="a2s-member-body">' +
      beamSectionSvg(d) +
      '<p class="a2s-formula">Midspan M = ' + fmtNum(d.midMoment, 1) + ' kNm · left support ' + fmtNum(d.leftMoment, 1) + ' kNm · right support ' + fmtNum(d.rightMoment, 1) + ' kNm · shear ' + fmtNum(Math.max(d.shearLeft, d.shearRight), 1) + ' kN</p>' +
      (member.methodReasons && member.methodReasons.length ? '<p class="a2s-muted" style="font-size:13px">' + member.methodReasons.map(esc).join(' ') + '</p>' : '') +
      checksTable(d.checks);
    if (!member.pass) {
      html += '<div class="a2s-warn"><strong>Problem:</strong> ' + d.failReasons.map(esc).join('; ') + '</div>';
      html += fixButtons(member, DS, settings);
    }
    html += stepsDetails(allSteps(d), AN) +
      '</div></article>';
    return html;
  }

  function columnCard(member, DS, AN, settings, origin) {
    var d = member.design;
    var ax = d.perAxis || {};
    var methodLabel = (DS.METHOD_LABELS_SHORT && DS.METHOD_LABELS_SHORT[member.method]) || 'Substitute frame (BS 8110 3.2.1.2)';
    var html = '<article class="a2s-member' + (member.pass ? '' : ' a2s-member-fail') + '">' +
      '<div class="a2s-member-head"><div><strong>' + esc(member.id) + '</strong> · ' + wbPosText(member.x, member.y, origin) + ' · N = ' + fmtNum(d.N, 1) + ' kN · ' + esc(methodLabel) +
      (member.override ? ' · <span class="a2s-muted">edited by ' + esc(member.override.by || 'engineer') + '</span>' : '') + '</div>' +
      '<div>' + verdictBadge(member) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + '</span></div></div>' +
      '<div class="a2s-member-body">' +
      columnSectionSvg(d) +
      '<p class="a2s-formula">Clear height lo = ' + fmtNum(d.lo, 0) + ' mm · design moment M = ' + fmtNum(d.Mdesign, 2) + ' kNm (' + esc(d.govAxis) + '-axis' + (d.biaxial ? ', biaxial M′' : '') + ') · capacity ' + fmtNum(d.mCap, 2) + ' kNm</p>' +
      (ax.x ? '<p class="a2s-formula">x-axis: ' + (ax.x.slender ? 'slender' : 'short') + ', le/h = ' + fmtNum(ax.x.slenderness, 1) + ' (limit ' + ax.x.limit + '), Mdesign = ' + fmtNum(ax.x.Mdesign, 2) + ' kNm' + (ax.x.Madd ? ' (Madd ' + fmtNum(ax.x.Madd, 2) + ' kNm)' : '') + '<br>y-axis: ' + (ax.y.slender ? 'slender' : 'short') + ', le/h = ' + fmtNum(ax.y.slenderness, 1) + ' (limit ' + ax.y.limit + '), Mdesign = ' + fmtNum(ax.y.Mdesign, 2) + ' kNm' + (ax.y.Madd ? ' (Madd ' + fmtNum(ax.y.Madd, 2) + ' kNm)' : '') + '</p>' : '') +
      (d.biaxialNote ? '<p class="a2s-muted" style="font-size:13px">' + esc(d.biaxialNote) + '</p>' : '') +
      checksTable(d.checks);
    if (!member.pass) {
      html += '<div class="a2s-warn"><strong>Problem:</strong> ' + d.failReasons.map(esc).join('; ') + '</div>';
      html += fixButtons(member, DS, settings);
    }
    html += mustVerifyNotes(d.mustVerify, DS) +
      stepsDetails(allSteps(d), AN) +
      '</div></article>';
    return html;
  }

  function transferCard(tb, DS, AN, settings, origin) {
    var badge = tb.status === 'pass' ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' :
      tb.status === 'fail' ? '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>' :
      '<span class="a2s-verdict a2s-verdict-nogeo">NO GEOMETRY</span>';
    var html = '<article class="a2s-member' + (tb.status === 'pass' ? '' : ' a2s-member-fail') + '">' +
      '<div class="a2s-member-head"><div><strong>' + esc(tb.id) + '</strong> · ' + esc(tb.source || '') + ' · at ' + wbPosText(tb.x, tb.y, origin) + ' · dead ' + fmtNum(tb.dead, 1) + ' kN, imposed ' + fmtNum(tb.impReducible + tb.impNonReducible + tb.impRoof, 1) + ' kN</div><div>' + badge + '</div></div>' +
      '<div class="a2s-member-body">';
    if (tb.status === 'no-geometry') {
      html += '<div class="a2s-warn"><strong>No transfer beam can be drawn.</strong> ' + esc(tb.reason || '') + '</div>' +
        '<p class="a2s-muted" style="font-size:13px">Nearest ground-column line: ' + (tb.nearestLine == null ? '—' : fmtNum(tb.nearestLine, 2) + ' m') + '. Transfer beams are not drawn in the Frame view yet — locate this one by the coordinates above.</p>';
    } else {
      var sp = tb.design.spans[0];
      html += beamSectionSvg(sp) +
        '<p class="a2s-formula">Span ' + fmtNum(tb.L, 2) + ' m between ' + esc(tb.aId) + ' and ' + esc(tb.bId) + ' · midspan M = ' + fmtNum(sp.midMoment, 1) + ' kNm · shear ' + fmtNum(Math.max(sp.shearLeft, sp.shearRight), 1) + ' kN</p>' +
        checksTable(sp.checks);
      if (tb.status === 'fail') {
        html += '<div class="a2s-warn"><strong>Problem:</strong> ' + esc(tb.reason || '') + '</div>' +
          fixButtons({ kind: 'transfer', id: tb.id, floorIndex: tb.floorIndex, design: tb.design, h: sp.h, b: sp.b }, DS, settings);
      } else {
        html += '<p class="a2s-info">✓ ' + esc(tb.reason || '') + '</p>';
      }
      html += stepsDetails(allSteps(sp), AN);
    }
    return html + '</div></article>';
  }

  // Plan view of a slab panel: the polygon as drawn, with a dashed
  // square of side lx/5 at every corner that needs torsion steel.
  function slabPlanSvg(d) {
    var corners = (d.corners && d.corners.length >= 3) ? d.corners : [[0, 0], [d.ly, 0], [d.ly, d.lx], [0, d.lx]];
    var xs = corners.map(function (c) { return c[0]; }), ys = corners.map(function (c) { return c[1]; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var W = 200, H = 130, pad = 12;
    var sc = Math.min((W - 2 * pad) / Math.max(0.1, maxX - minX), (H - 2 * pad) / Math.max(0.1, maxY - minY));
    function pt(c) { return ((c[0] - minX) * sc + pad).toFixed(1) + ',' + (H - ((c[1] - minY) * sc + pad)).toFixed(1); }
    var poly = corners.map(pt).join(' ');
    var patches = (d.torsion || []).map(function (t) {
      var cx = (t.at[0] - minX) * sc + pad, cy = H - ((t.at[1] - minY) * sc + pad);
      var side = (d.lx * 1000 / 5 / 1000) * sc; // lx/5, in metres
      return '<rect x="' + (cx - side / 2).toFixed(1) + '" y="' + (cy - side / 2).toFixed(1) + '" width="' + side.toFixed(1) + '" height="' + side.toFixed(1) + '" fill="none" stroke="#B45309" stroke-width="1.5" stroke-dasharray="4 2"/>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (cy + 3).toFixed(1) + '" font-size="9" text-anchor="middle" fill="#B45309">T</text>';
    }).join('');
    var svg = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Slab plan ' + d.lx + ' by ' + d.ly + ' metres">' +
      '<polygon points="' + poly + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>' + patches + '</svg>';
    var cap = fmtNum(d.lx, 2) + ' × ' + fmtNum(d.ly, 2) + ' m · ' + esc(d.type) + ' · ' + esc(d.method) +
      ((d.torsion && d.torsion.length) ? ' · dashed T = torsion steel over lx/5 = ' + d.torsionExtentMm + ' mm' : '');
    return '<div class="a2s-section">' + svg + '<div class="a2s-section-cap">' + cap + '</div></div>';
  }

  // Cross-section of a 1 m strip across the span: bottom midspan bars
  // and top support bars drawn as dots, 1 m wide by h thick.
  function slabStripSvg(d, dir) {
    var isX = dir === 'x';
    var mid = isX ? d.positions.xMid : d.positions.yMid;
    var sup = isX ? d.positions.xSup : d.positions.ySup;
    var span = isX ? d.lx : d.ly;
    var W = 200, hPx = Math.max(26, Math.round(d.h / 5));
    function dots(bars, y) {
      if (!bars) return '';
      var count = Math.max(1, Math.min(8, Math.round(1000 / bars.spacing)));
      var out = '';
      for (var i = 0; i < count; i++) {
        var cx = 16 + (count === 1 ? (W - 32) / 2 : (W - 32) * i / (count - 1));
        out += '<circle cx="' + cx.toFixed(1) + '" cy="' + y + '" r="4" fill="#0F172A" stroke="#fff" stroke-width="1"/>';
      }
      return out;
    }
    var svg = '<svg width="' + W + '" height="' + (hPx + 16) + '" viewBox="0 0 ' + W + ' ' + (hPx + 16) + '" role="img" aria-label="Slab strip section, ' + (isX ? 'short' : 'long') + ' span">' +
      '<rect x="10" y="8" width="' + (W - 20) + '" height="' + hPx + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>' +
      dots(mid && mid.bars, 8 + hPx - 8) + dots(sup && sup.bars, 16) + '</svg>';
    var cap = '1 m strip · ' + (isX ? 'short' : 'long') + ' span ' + fmtNum(span, 2) + ' m · bottom ' + slabBarsLabel(mid && mid.bars) +
      (mid ? ' (' + fmtNum(mid.AsProv, 0) + ' mm²/m)' : '') + ' · top ' + slabBarsLabel(sup && sup.bars) + ' · ' + d.h + ' mm thick';
    return '<div class="a2s-section">' + svg + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  // Stage G — the slab-thickness trial verdict: the verdict of a
  // trial design run at another thickness, from the real engine.
  // Utilisation, steel, deflection — the same figures the card
  // shows, for the trial member.
  function wbSlabTrialVerdictHTML(m) {
    if (!m || m.groundBearing) return '<p class="a2s-muted">Ground-bearing panel — no suspended design at any thickness.</p>';
    if (m.undesigned || !m.design) return '<p class="a2s-warn"><strong>Not designed:</strong> ' + esc(m.reason || 'No design.') + '</p>';
    var d = m.design;
    var defl = null;
    (d.checks || []).forEach(function (c) { if (c.label && c.label.indexOf('Deflection') === 0) defl = c; });
    var h = '<p>' + verdictBadge(m) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + ' · ' + d.h + ' mm thick</span></p>' +
      '<p class="a2s-formula">Short-span bottom: ' + esc(slabBarsLabel(d.positions.xMid && d.positions.xMid.bars)) + ' · Long-span bottom: ' + esc(slabBarsLabel(d.positions.yMid && d.positions.yMid.bars)) + '</p>';
    if (defl) h += '<p class="a2s-formula">Deflection (' + esc(defl.clause) + '): ratio ' + (defl.ratio >= 99 ? '—' : fmtNum(defl.ratio, 2)) + ' — ' + (defl.result === 'pass' ? '✓ PASS' : '✗ FAIL') + '</p>';
    h += '<p class="a2s-formula">Midspan M ' + fmtNum(d.moments.mxMid, 1) + ' kNm/m' + (d.moments.mxSup != null ? ' · support M ' + fmtNum(d.moments.mxSup, 1) + ' kNm/m' : '') + '</p>';
    return h;
  }

  function slabCard(member, DS, AN, settings) {
    var head = '<div class="a2s-member-head"><div><strong>' + esc(member.id) + '</strong>' +
      (member.roomName ? ' · ' + esc(member.roomName) : '') +
      (member.use ? ' · ' + esc(member.use) : '') + '</div><div>';
    if (member.groundBearing) {
      return '<article class="a2s-member"><div class="a2s-member-head"><div><strong>' + esc(member.id) + '</strong>' +
        (member.roomName ? ' · ' + esc(member.roomName) : '') + '</div><div><span class="a2s-verdict a2s-verdict-nogeo">GROUND-BEARING</span></div></div>' +
        '<div class="a2s-member-body"><div class="a2s-info">' + esc(member.reason) + '</div></div></article>';
    }
    if (member.undesigned || !member.design) {
      return '<article class="a2s-member a2s-member-fail"><div class="a2s-member-head"><div><strong>' + esc(member.id) + '</strong>' +
        (member.roomName ? ' · ' + esc(member.roomName) : '') + '</div><div><span class="a2s-verdict a2s-verdict-fail">✗ UNDESIGNED</span></div></div>' +
        '<div class="a2s-member-body"><div class="a2s-warn"><strong>Not designed:</strong> ' + esc(member.reason || 'No design.') + '</div></div></article>';
    }
    var d = member.design;
    var noBars = (d.positions.xMid && d.positions.xMid.noBarsFit) || (d.positions.yMid && d.positions.yMid.noBarsFit);
    var html = '<article class="a2s-member' + (member.pass ? '' : ' a2s-member-fail') + '">' +
      head + verdictBadge(member) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + (noBars ? ' (no bars fit)' : '') + '</span></div></div>' +
      '<div class="a2s-member-body">' +
      '<p class="a2s-formula">' + fmtNum(d.lx, 2) + ' × ' + fmtNum(d.ly, 2) + ' m · ly/lx = ' + fmtNum(d.ratio, 2) + ' · ' + esc(d.caseLabel) + ' · Table ' + esc(d.table) + ' · n = ' + fmtNum(d.n, 2) + ' kN/m² · ' + d.h + ' mm thick, cover ' + d.coverMm + ' mm</p>' +
      '<p class="a2s-muted" style="font-size:13px">' + esc(d.tableReason) + '</p>' +
      slabPlanSvg(d) + slabStripSvg(d, 'x') + slabStripSvg(d, 'y');
    if (d.type === 'one-way') {
      html += '<p class="a2s-formula">One-way strip: midspan M = ' + fmtNum(d.moments.mxMid, 1) + ' kNm/m · support M = ' + fmtNum(d.moments.mxSup, 1) + ' kNm/m · shear V = ' + fmtNum(d.moments.Vmax, 1) + ' kN/m</p>';
    } else {
      html += '<p class="a2s-formula">Short span: midspan M = ' + fmtNum(d.moments.mxMid, 1) + ' kNm/m' + (d.moments.mxSup != null ? ' · support M = ' + fmtNum(d.moments.mxSup, 1) : '') + ' kNm/m · Long span: midspan M = ' + fmtNum(d.moments.myMid, 1) + ' kNm/m' + (d.moments.mySup != null ? ' · support M = ' + fmtNum(d.moments.mySup, 1) : '') + ' kNm/m</p>';
    }
    html += checksTable(d.checks);
    if (!member.pass) {
      html += '<div class="a2s-warn"><strong>Problem:</strong> ' + d.failReasons.map(esc).join('; ') + '</div>';
      html += fixButtons(member, DS, settings);
    }
    if (d.torsion && d.torsion.length) {
      html += '<p class="a2s-formula">Torsion steel (cl. 3.5.3.6): ' + d.torsion.map(function (t) {
        return 'corner ' + t.corner + ' — ' + esc(t.label) + ', ' + slabBarsLabel(t.bars) + ' (' + fmtNum(t.AsProv, 0) + ' mm²/m, needs ' + fmtNum(t.AsReq, 0) + ') over ' + t.extentMm + ' mm';
      }).join('; ') + '</p>';
    }
    if (d.notes && d.notes.length) {
      html += d.notes.map(function (n) { return '<p class="a2s-muted" style="font-size:13px">' + esc(n) + '</p>'; }).join('');
    }
    html += (member.override ? '<p class="a2s-muted" style="font-size:13px">Edited by ' + esc(member.override.by || 'engineer') + '.</p>' : '') +
      stepsDetails(allSteps(d), AN) +
      '</div></article>';
    return html;
  }

  function designRoute(rootEl, ctx, kind) {
    injectStyle();
    var AN = A2S.analysis, DS = A2S.design;
    var project = loadProjectOrError(rootEl, ctx, kind);
    if (!project) return;
    if (!AN || !DS) {
      rootEl.innerHTML = '<div class="a2s-wrap"><div class="a2s-error">Beam/column design is unavailable — js/analysis.js or js/design.js did not load.</div>' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p></div>';
      return;
    }
    // Piece 2 (ui-redesign-spec §3.7, Q1): the page is a list, not
    // a dump. Passing members are hidden by default — the engineer
    // is here for the failures — with counts always visible and the
    // passing ones one tap away. Nothing is removed: every member
    // opens in a modal with its full calculation.
    var isBeams = kind === 'beams';
    var state = { floor: 0, filter: 'failed' };
    var run = null, runError = '';
    // Workbench pending navigation (tree member row / command line /
    // properties panel): the member whose modal opens on first paint.
    // Consumed once — later renders (floor / filter changes) do not
    // re-open it.
    var pendingKey = wbState.pendingMemberModal || null;
    wbState.pendingMemberModal = null;
    var pendingOpenKey = null;
    // Stage C — selection sync: landing on this page with a member
    // selected (plan / frame / tree / another page) shows that
    // member's floor and filter so its row is visible behind the
    // panel. Consumed once, like pendingKey — later renders (floor
    // / filter changes) do not snap back to it.
    var pendingSelSync = null;
    if (wbState.selection) {
      var selKind0 = wbState.selection.kind;
      if ((isBeams && (selKind0 === 'beam' || selKind0 === 'transfer')) || (!isBeams && selKind0 === 'column')) {
        pendingSelSync = wbState.selection;
      }
    }

    function findMember(key) {
      // key: kind:floorIndex:id
      var parts = key.split(':');
      var k = parts[0], fi = parseInt(parts[1], 10), id = parts.slice(2).join(':');
      if (!run) return null;
      if (k === 'beam') {
        var found = null;
        run.design.beams.forEach(function (m) { if (m.floorIndex === fi && m.id === id) found = m; });
        return found;
      }
      if (k === 'column') {
        var foundC = null;
        run.design.columns.forEach(function (m) { if (m.floorIndex === fi && m.id === id) foundC = m; });
        return foundC;
      }
      if (k === 'transfer') {
        var tb = null;
        run.design.transferBeams.forEach(function (t) { if (t.id === id) tb = t; });
        if (!tb || !tb.design) return null;
        var sp = tb.design.spans[0];
        return { kind: 'transfer', id: tb.id, floorIndex: tb.floorIndex, design: tb.design, h: sp.h, b: sp.b, pass: tb.status === 'pass' };
      }
      return null;
    }

    function engineerName() {
      var s = designSettingsFor(project);
      return s ? (s.engineerName || '').trim() : '';
    }

    // Worst check in words, for the row's one-line summary: the
    // first fail reason when it fails, else the worst-ratio check.
    function worstCheckText(member) {
      var d = member.design;
      if (!d) return '';
      if (!member.pass && d.failReasons && d.failReasons.length) return d.failReasons[0];
      var worst = null;
      (d.checks || []).forEach(function (c) { if (!worst || (c.ratio || 0) > (worst.ratio || 0)) worst = c; });
      if (worst) return worst.label + ' — ratio ' + (worst.ratio >= 99 ? '—' : fmtNum(worst.ratio, 2));
      return '';
    }

    // Worst ratio for ordering a mixed list of members and transfer
    // beams. A transfer beam with no geometry has no ratio — it
    // sorts first among the failures (there is nothing to design).
    function rowRatio(m) {
      if (!m.design) return 99;
      if (typeof m.design.worstRatio === 'number') return m.design.worstRatio;
      if (m.design.spans && m.design.spans[0]) return m.design.spans[0].worstRatio || 0;
      return 0;
    }

    function memberRow(member, origin) {
      var d = member.design;
      var sub = member.kind === 'column'
        ? wbPosText(member.x, member.y, origin) + ' · N = ' + fmtNum(d.N, 1) + ' kN · ' + d.b + ' × ' + d.h + ' mm'
        : fmtNum(member.L, 2) + ' m · ' + d.b + ' × ' + d.h + ' mm';
      var why = worstCheckText(member);
      return '<button type="button" class="a2s-member-row' + (member.pass ? '' : ' a2s-member-row-fail') + '" data-member="' + esc(member.kind + ':' + member.floorIndex + ':' + member.id) + '">' +
        '<span class="a2s-member-row-id">' + esc(member.id) + (member.override ? ' · edited by ' + esc(member.override.by || 'engineer') : '') + '</span>' +
        '<span class="a2s-member-row-sub">' + esc(sub) + '</span>' +
        '<span>' + verdictBadge(member) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    function transferRow(tb, origin) {
      var sp = (tb.design && tb.design.spans) ? tb.design.spans[0] : null;
      var badge = tb.status === 'pass' ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' :
        tb.status === 'fail' ? '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>' :
        '<span class="a2s-verdict a2s-verdict-nogeo">NO GEOMETRY</span>';
      var ratio = sp ? sp.worstRatio : 99;
      var why = tb.status === 'no-geometry' ? (tb.reason || 'No transfer beam can be drawn.') :
        tb.status === 'fail' ? (tb.reason || '') :
        (sp ? worstCheckText({ kind: 'transfer', pass: true, design: sp }) : '');
      // A transfer beam with no geometry has no span — it was never
      // drawn, so it must not read "span 0 m" (fmtNum(undefined)
      // is '0'). It also carries no red FAIL tint: NO GEOMETRY is
      // its own badge, and the point is not a failing beam (fix
      // round 3, Worker 3, Q2).
      var spanText = tb.status === 'no-geometry' ? 'no span — no beam drawn' : 'span ' + fmtNum(tb.L, 2) + ' m';
      return '<button type="button" class="a2s-member-row' + (tb.status === 'fail' ? ' a2s-member-row-fail' : '') + '" data-member="transfer:' + tb.floorIndex + ':' + esc(tb.id) + '">' +
        '<span class="a2s-member-row-id">' + esc(tb.id) + ' · Transfer beam</span>' +
        '<span class="a2s-member-row-sub">at ' + wbPosText(tb.x, tb.y, origin) + ' · ' + spanText + '</span>' +
        '<span>' + badge + ' <span class="a2s-muted">worst ratio ' + (ratio >= 99 ? '—' : fmtNum(ratio, 2)) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    // The member modal (Piece 2): the row opens the FULL card —
    // beamCard / columnCard / transferCard, unchanged — inside the
    // shared bottom-sheet modal. Same steps, same clauses, same
    // Fix-it buttons and edit form; only the disclosure changed.
    function openMemberModal(key) {
      var member = findMember(key);
      if (!member) { toast(ctx, 'That member is no longer in the design.'); return; }
      var s = designSettingsFor(project);
      var title = member.id + (member.kind === 'transfer' ? ' — Transfer beam' : member.kind === 'column' ? ' — Column' : ' — Beam');
      var bodyHTML;
      if (member.kind === 'transfer') {
        var tb = null;
        run.design.transferBeams.forEach(function (t) { if (t.id === member.id) tb = t; });
        bodyHTML = tb ? transferCard(tb, DS, AN, s, wbFloorOriginRun(run, tb.floorIndex)) : '';
      } else {
        bodyHTML = member.kind === 'column' ? columnCard(member, DS, AN, s, wbFloorOriginRun(run, member.floorIndex)) : beamCard(member, DS, AN, s);
      }
      openA2sModal({
        title: title,
        wide: true,
        bodyHTML: bodyHTML,
        actions: [{ label: 'Close', kind: 'primary' }],
        onOpen: function (sheet, close) {
          sheet.querySelectorAll('[data-fix]').forEach(function (b) {
            b.addEventListener('click', function (ev) { onFix(ev, { container: sheet, closeModal: close, reopenKey: key }); });
          });
        }
      });
    }

    // Design settings live in the SHARED modal (top level,
    // spec §3.7 R4 + Q2) — this route passes its own design run
    // (must-verify + wind note) and its own render.
    function openDesignSettingsModal() {
      designSettingsModal(project, ctx, {
        design: run ? run.design : null,
        isBeams: isBeams,
        rerender: render
      });
    }

    function onFix(ev, opts) {
      opts = opts || {};
      if (wbCheckerBlocksEdit(ctx)) return;
      var btn = ev.currentTarget;
      var name = engineerName();
      if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
      var member = findMember(btn.getAttribute('data-fix'));
      if (!member) { toast(ctx, 'That member is no longer in the design.'); return; }
      var overrides = getDesignOverrides(project);
      // Busy while the fix applies and the design re-runs: no
      // double-tap. The run itself is synchronous, so the spinner
      // is brief — it is the disabled state that matters here.
      setBusy(btn, true, 'Applying…');
      var applied;
      try {
        applied = DS.applyFixToOverrides(overrides, member, btn.getAttribute('data-fix-id'), name, designSettingsFor(project));
        if (!applied.applied) { toast(ctx, 'That fix does not apply here.'); return; }
        saveDesignOverrides(project, applied.overrides, wbFixAuditText(member, applied.applied));
      } finally {
        setBusy(btn, false);
      }
      toast(ctx, applied.applied + ' — design re-run.');
      render();
      // Inside a member modal, show the re-run result in place:
      // close the stale modal and reopen it on the fresh member.
      if (opts.closeModal) { opts.closeModal(); openMemberModal(opts.reopenKey); }
    }

    function floorTabs() {
      return '<div class="a2s-tabs a2s-storey-tabs" role="tablist" aria-label="Storeys">' +
        project.storeys.map(function (f, i) {
          return '<button type="button" class="a2s-tab" role="tab" aria-selected="' + (i === state.floor) + '" data-design-floor="' + i + '"' + (i === state.floor ? ' aria-current="page"' : '') + '>' + esc(f.name || floorName(i)) + '</button>';
        }).join('') + '</div>';
    }

    function render() {
      try { run = computeDesignFor(project); runError = ''; } catch (e) { run = null; runError = e.message; }
      // Pending member modal (see above): land on the member's floor
      // and set the filter so its row is visible behind the modal.
      if (pendingKey && run) {
        var pkParts = pendingKey.split(':');
        var pkFloor = parseInt(pkParts[1], 10);
        if (isFinite(pkFloor)) state.floor = pkFloor;
        var pkMember = findMember(pendingKey);
        if (pkMember) { state.filter = pkMember.pass ? 'all' : 'failed'; pendingOpenKey = pendingKey; }
        pendingKey = null;
      }
      // Stage C — selection sync (see above): the selected member's
      // floor and filter, on the first render only.
      if (pendingSelSync && run) {
        var selMember = findMember(pendingSelSync.kind + ':' + pendingSelSync.floorIndex + ':' + pendingSelSync.id);
        if (selMember) {
          state.floor = pendingSelSync.floorIndex;
          state.filter = selMember.pass ? 'all' : 'failed';
        }
        pendingSelSync = null;
      }
      var s = designSettingsFor(project);
      var title = isBeams ? 'Beams' : 'Columns';
      var html = wbShellOpen(project, kind, ctx, { layouts: run ? run.layouts : null }) +
        wbMobileChecksStripHTML(project) +
        '<div class="a2s-page-head"><h1>' + esc(project.name) + ' — ' + title + '</h1>' +
        '<button type="button" class="a2s-btn" data-design-settings>Design settings</button></div>' +
        '<p class="a2s-muted" style="font-size:13px">Phase B: ' + (isBeams ? 'every beam span designed to BS 8110 — ' + (s.analysisMethod === 'solver' ? 'frame solver (matrix stiffness, Phase H1) — the solver is validated against hand calculations, but a live ProtaStructure cross-check is still owed.' : 'Table 3.5 coefficients where the conditions hold, else the substitute frame (cl. 3.2.1.2).') : 'every column segment designed to BS 8110 — moments from the ' + (s.analysisMethod === 'solver' ? 'frame solver (matrix stiffness, Phase H1) — the solver is validated against hand calculations, but a live ProtaStructure cross-check is still owed.' : 'substitute frame') + ', short/slender per axis, axial + moment by stress-block interaction.') + ' Design stress 0.87·fy = ' + (0.87 * (run && run.loads.settings.fy || 460)) + ' N/mm² (BS 8110 Amendment 3, γm = 1.15).</p>' +
        (runError ? '<div class="a2s-error">Could not run the design: ' + esc(runError) + '</div>' : '');

      if (run) {
        var d = run.design, sum = d.summary;
        // ---- one-line summary + worst 3 (spec §3.7) ----
        // The 9-row whole-project summary is gone (the status bar
        // covers it in Piece 4); this page states its own kind only.
        var total = isBeams ? sum.beams : sum.columns;
        var passed = isBeams ? sum.beamsPass : sum.columnsPass;
        html += '<div class="a2s-card"><p class="a2s-summary-line">' + esc(title) + ': ' + passed + ' of ' + total + ' pass — ' + (total - passed) + ' fail</p>';
        var worst = (isBeams ? sum.worstBeams : sum.worstColumns).slice(0, 3);
        if (worst.length) {
          // Labelled as unfiltered: these three stay the same
          // whichever filter is on — the list below is what changes.
          // (Issue 4: the identical top of the page in every filter
          // made the filter look dead, on top of the colour problem.)
          html += '<p class="a2s-muted" style="font-size:13px;margin:0 0 8px">Worst 3 overall — these stay the same whichever filter is on; the list below changes.</p><div>' + worst.map(function (w) {
            return '<button type="button" class="a2s-worst-row" data-member="' + esc((isBeams ? 'beam' : 'column') + ':' + w.floorIndex + ':' + w.id) + '"><strong>' + esc(w.id) + '</strong> (floor ' + w.floorIndex + ', ratio ' + (w.ratio >= 99 ? '—' : fmtNum(w.ratio, 2)) + ') — ' + w.reasons.map(esc).join('; ') + '</button>';
          }).join('') + '</div>';
        } else {
          html += '<p>✓ Every ' + (isBeams ? 'beam' : 'column') + ' passes.</p>';
        }
        // Phase C floor-leak migration: a beam override saved under a
        // bare beam id (before the fix) was dropped — it would have
        // changed the beam on EVERY floor. Name it so the engineer can
        // re-apply the fix on the right floor.
        if (isBeams && d.droppedBeamOverrides && d.droppedBeamOverrides.length) {
          html += '<div class="a2s-warn"><strong>Dropped beam override' + (d.droppedBeamOverrides.length > 1 ? 's' : '') + ':</strong> ' + d.droppedBeamOverrides.map(esc).join(', ') + ' — saved under a bare beam id, which used to change the beam on every floor. The override was dropped, not applied. Re-apply the fix on the right floor.</div>';
        }
        html += '</div>';

        // Design settings live in the modal opened by the
        // "Design settings" button in the page header (spec §3.7,
        // R4) — nothing inline here any more.

        // ---- members per floor, worst first, filterable ----
        // Q1: failing first, passing hidden until asked for. The
        // transfer beams are a filter in this list now, not a
        // separate section (spec §3.7).
        var members = isBeams ? d.beams : d.columns;
        var floorMembers = members.filter(function (m) { return m.floorIndex === state.floor; });
        floorMembers.sort(function (a, b) { return (b.design.worstRatio || 0) - (a.design.worstRatio || 0); });
        var floorFail = floorMembers.filter(function (m) { return !m.pass; });
        var floorPass = floorMembers.filter(function (m) { return m.pass; });
        // Transfer beams, floor-scoped: a transfer beam sits at the
        // top of the storey BELOW its source column, so it belongs
        // to that floor's list only — the same 19 points must not
        // reappear on every floor (fix round 3, Worker 3, Q2:
        // the unscoped list showed all 19 on floors 1 and 2 too).
        var tbs = isBeams ? d.transferBeams.filter(function (t) { return t.floorIndex === state.floor; }) : [];
        // Failed means a real member that fails a check — a
        // no-geometry transfer point is NOT a failing beam: no beam
        // was drawn, nothing was designed, and its load is already
        // listed honestly as an unresolved transfer (Checks page
        // critical issue + Report Unresolved items). Only a
        // transfer beam that was actually designed and FAILED
        // (status 'fail') joins the Failed filter; no-geometry
        // points live under the Transfer filter only (fix round 3,
        // Worker 3, Q2: the old status !== 'pass' test counted all
        // 19 no-geometry points as failures on every floor).
        var tbFail = tbs.filter(function (t) { return t.status === 'fail'; });
        var tbPass = tbs.filter(function (t) { return t.status === 'pass'; });
        var pf = sum.perFloor[state.floor] || { beams: 0, beamsPass: 0, columns: 0, columnsPass: 0 };
        html += '<div class="a2s-card"><h2 style="margin-top:0">' + esc(project.storeys[state.floor].name || floorName(state.floor)) + ' — ' + (isBeams ? pf.beamsPass + ' of ' + pf.beams + ' beams pass' : pf.columnsPass + ' of ' + pf.columns + ' columns pass') + '</h2>' + floorTabs();
        html += '<div class="a2s-filter-row" role="group" aria-label="Filter members">' +
          '<button type="button" class="a2s-tab a2s-filter" data-filter="failed" aria-pressed="' + (state.filter === 'failed') + '">Failed (' + (floorFail.length + tbFail.length) + ')</button>' +
          '<button type="button" class="a2s-tab a2s-filter" data-filter="all" aria-pressed="' + (state.filter === 'all') + '">All (' + (floorMembers.length + tbs.length) + ')</button>' +
          '<button type="button" class="a2s-tab a2s-filter" data-filter="passing" aria-pressed="' + (state.filter === 'passing') + '">Passing (' + (floorPass.length + tbPass.length) + ')</button>' +
          (isBeams ? '<button type="button" class="a2s-tab a2s-filter" data-filter="transfer" aria-pressed="' + (state.filter === 'transfer') + '">Transfer (' + tbs.length + ')</button>' : '') +
          '</div>';
        if (isBeams) {
          html += '<p class="a2s-muted" style="font-size:13px">Transfer beam: a beam introduced at the floor below an upper column so the column can rest on it. It must run axis-aligned between two columns on one grid line and pass within 0.15 m of the column. Once one passes, its load flows to the footings — see the Loads page.</p>';
        }
        var shown = [];
        function pushMembers(list) { list.forEach(function (m) { shown.push({ t: 'member', m: m }); }); }
        function pushTransfers(list) { list.forEach(function (t) { shown.push({ t: 'transfer', m: t }); }); }
        if (state.filter === 'failed') { pushMembers(floorFail); pushTransfers(tbFail); }
        else if (state.filter === 'passing') { pushMembers(floorPass); pushTransfers(tbPass); }
        else if (state.filter === 'transfer') { pushTransfers(tbs); }
        else { pushMembers(floorMembers); pushTransfers(tbs); }
        shown.sort(function (a, b) { return rowRatio(b.m) - rowRatio(a.m); });
        // The filter change, stated in words + count: the active
        // filter button is dark, and this line names the filter and
        // the row count, so the change is unmistakable even before
        // the rows are read. Failing rows are also tinted red
        // (#FFDAD6 + #BA1A1A bar) — see the stylesheet note.
        var filterLabel = state.filter === 'failed' ? 'Failed' : state.filter === 'passing' ? 'Passing' : state.filter === 'transfer' ? 'Transfer' : 'All';
        html += '<p class="a2s-muted" data-showing style="font-size:13px">Showing <strong>' + filterLabel + '</strong> — ' + shown.length + ' of ' + (floorMembers.length + tbs.length) + ' rows on this floor.</p>';
        if (!shown.length) {
          html += '<p>' + (state.filter === 'failed' ? '✓ Nothing failing on this floor.' : state.filter === 'passing' ? 'No passing members on this floor.' : state.filter === 'transfer' ? 'No transfer beams.' : 'No members on this floor.') + '</p>';
        }
        // Worker 3 follow-up, 1 Jan 2027 (E2): the row positions
        // are measured from this floor's plan origin (A/1), the
        // same datum as the plan's rulers — see wbFloorOriginCols.
        var floorOrigin = wbFloorOriginRun(run, state.floor);
        shown.forEach(function (r) {
          html += r.t === 'transfer' ? transferRow(r.m, floorOrigin) : memberRow(r.m, floorOrigin);
        });
        html += '</div>';

        // ---- continue ----
        html += '<p><a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/' + (isBeams ? 'columns' : 'loads') + '">' + (isBeams ? 'Continue to Columns →' : '← Back to Loads') + '</a></p>';
      }

      html += '</div>' + wbShellClose(project, kind, ctx);
      rootEl.innerHTML = html;

      // ---- bind ----
      bindWorkbench(rootEl, project, kind, ctx);
      rootEl.querySelectorAll('[data-design-floor]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.floor = parseInt(b.getAttribute('data-design-floor'), 10);
          render();
        });
      });
      rootEl.querySelectorAll('[data-filter]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.filter = b.getAttribute('data-filter');
          render();
          // Scroll to the top of the list, so the new rows — not the
          // unchanged worst-3 above them — are what the eye lands on.
          var fr = rootEl.querySelector('.a2s-filter-row');
          if (fr && fr.scrollIntoView) { try { fr.scrollIntoView({ block: 'nearest' }); } catch (e) { /* older browsers */ } }
        });
      });
      rootEl.querySelectorAll('[data-member]').forEach(function (b) {
        b.addEventListener('click', function () {
          // Full-scan §5.1 SURFACE — a row tap opens the full
          // calculation directly; the properties panel is the
          // extra step, not the way in. The worst-3 rows share
          // data-member, so they open the same modal.
          openMemberModal(b.getAttribute('data-member') || '');
        });
      });
      var dsBtn = rootEl.querySelector('[data-design-settings]');
      if (dsBtn) dsBtn.addEventListener('click', openDesignSettingsModal);
      // Pending member modal (tree / command line / panel): open it
      // on first paint, after the list is bound.
      if (pendingOpenKey) {
        var ok = pendingOpenKey;
        pendingOpenKey = null;
        openMemberModal(ok);
      }
    }

    render();
  }

  function slabRoute(rootEl, ctx) {
    injectStyle();
    var AN = A2S.analysis, DS = A2S.design;
    var project = loadProjectOrError(rootEl, ctx, 'slabs');
    if (!project) return;
    if (!AN || !DS) {
      rootEl.innerHTML = '<div class="a2s-wrap"><div class="a2s-error">Slab design is unavailable — js/analysis.js or js/design.js did not load.</div>' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p></div>';
      return;
    }
    // Piece 3 (ui-redesign-spec §3.8, Q1): the page is a list, not
    // a dump. Passing slabs are hidden by default — the engineer is
    // here for the failures — with counts always visible and the
    // passing ones one tap away. Ground-bearing panels are a filter,
    // not a separate dump. Each slab opens in a modal with its full
    // traced calculation; design settings live in the shared modal.
    var state = { floor: 0, filter: 'failed', init: false };
    var run = null, runError = '';
    // Stage C — pending member modal (properties panel's "Open
    // full calculation") and selection sync (landing with a slab
    // selected): both consumed once, on the first render.
    var pendingKey = wbState.pendingMemberModal || null;
    wbState.pendingMemberModal = null;
    var pendingOpenKey = null;
    var pendingSelSync = (wbState.selection && wbState.selection.kind === 'slab') ? wbState.selection : null;

    function findSlab(key) {
      // key: slab:floorIndex:id
      var parts = key.split(':');
      var fi = parseInt(parts[1], 10), id = parts.slice(2).join(':');
      if (!run) return null;
      var found = null;
      run.design.slabs.forEach(function (m) { if (m.floorIndex === fi && m.id === id) found = m; });
      return found;
    }

    function engineerName() {
      var s = designSettingsFor(project);
      return s ? (s.engineerName || '').trim() : '';
    }

    function onFix(ev, opts) {
      opts = opts || {};
      if (wbCheckerBlocksEdit(ctx)) return;
      var btn = ev.currentTarget;
      var name = engineerName();
      if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
      var member = findSlab(btn.getAttribute('data-fix'));
      if (!member) { toast(ctx, 'That slab is no longer in the design.'); return; }
      var overrides = getDesignOverrides(project);
      setBusy(btn, true, 'Applying…');
      var applied;
      try {
        applied = DS.applyFixToOverrides(overrides, member, btn.getAttribute('data-fix-id'), name, designSettingsFor(project));
        if (!applied.applied) { toast(ctx, 'That fix does not apply here.'); return; }
        saveDesignOverrides(project, applied.overrides, wbFixAuditText(member, applied.applied));
      } finally {
        setBusy(btn, false);
      }
      if (applied.loadsChange) {
        // Thicken the slab: one thickness per project, so the LOADS
        // setting changes — the loads re-run (self-weight changes) and
        // the loads confirmation goes stale by fingerprint.
        var ls = loadsSettings(project);
        ls.slabThicknessMm = applied.loadsChange.slabThicknessMm;
        saveLoadsSettings(project, ls);
        toast(ctx, applied.applied + ' — loads re-run; confirm the loads again on the Loads page.');
      } else {
        toast(ctx, applied.applied + ' — design re-run.');
      }
      render();
      if (opts.closeModal) { opts.closeModal(); openSlabModal(opts.reopenKey); }
    }

    // The slab modal: the row opens the FULL card — slabCard,
    // unchanged — inside the shared bottom-sheet modal. Same steps,
    // same clauses, same Fix-it buttons and edit form; only the
    // disclosure changed.
    function openSlabModal(key) {
      var member = findSlab(key);
      if (!member) { toast(ctx, 'That slab is no longer in the design.'); return; }
      var s = designSettingsFor(project);
      // Stage G — the thickness trial: a preview that re-runs the
      // real slab design at 125 / 150 / 175 / 200 mm. Applying it
      // goes through the existing edit path (engineer-name gate,
      // audit entry); closing without applying changes nothing.
      var trialHTML = '';
      if (member.design && !member.groundBearing && !member.undesigned) {
        var curH = member.design.h;
        trialHTML = '<div class="a2s-card" data-slab-trial><h3 style="margin-top:0">Try another thickness</h3>' +
          '<p class="a2s-muted" style="font-size:13px">Preview only — nothing is saved until you apply it. The trial re-runs the real slab design at that thickness (the loads re-run too, because the self-weight changes).</p>' +
          '<p><label>Thickness <select class="a2s-trial-select" data-trial-thickness aria-label="Trial slab thickness">' +
          [125, 150, 175, 200].map(function (t) {
            return '<option value="' + t + '"' + (t === curH ? ' selected' : '') + '>' + t + ' mm</option>';
          }).join('') + '</select></label></p>' +
          '<div data-trial-verdict>' + wbSlabTrialVerdictHTML(member) + '</div>' +
          '<p><button type="button" class="a2s-btn a2s-btn-primary" data-trial-apply>Apply this thickness</button> <span class="a2s-muted" data-trial-status></span></p></div>';
      }
      openA2sModal({
        title: member.id + ' — Slab' + (member.roomName ? ' · ' + member.roomName : ''),
        wide: true,
        bodyHTML: slabCard(member, DS, AN, s) + trialHTML,
        actions: [{ label: 'Close', kind: 'primary' }],
        onOpen: function (sheet, close) {
          sheet.querySelectorAll('[data-fix]').forEach(function (b) {
            b.addEventListener('click', function (ev) { onFix(ev, { container: sheet, closeModal: close, reopenKey: key }); });
          });
          // Stage G — trial wiring: every change re-runs the real
          // design (60 ms timer, spinner + status line, selector
          // left enabled but the Apply button disabled while the
          // run is in flight).
          var sel = sheet.querySelector('[data-trial-thickness]');
          if (!sel) return;
          var applyBtn = sheet.querySelector('[data-trial-apply]');
          var statusEl = sheet.querySelector('[data-trial-status]');
          var verdictEl = sheet.querySelector('[data-trial-verdict]');
          sel.addEventListener('change', function () {
            var t = parseInt(sel.value, 10);
            if (!t) return;
            if (applyBtn) applyBtn.disabled = true;
            if (statusEl) statusEl.textContent = 'Re-running the slab design at ' + t + ' mm…';
            if (verdictEl) verdictEl.innerHTML = '<p class="a2s-muted"><span class="a2s-spinner" aria-hidden="true"></span> Running the design at ' + t + ' mm…</p>';
            setTimeout(function () {
              try {
                var fresh = wbFreshProject(project);
                var ls2 = clone(loadsSettings(fresh));
                ls2.slabThicknessMm = t;
                var lays2 = computeLayouts(fresh);
                var loads2 = AN.computeLoads(wbEffectiveProject(fresh), lays2, ls2, fresh.prefs);
                var design2 = DS.computeDesign(loads2, lays2, fresh, null);
                var trial = null;
                (design2.slabs || []).forEach(function (m) { if (m.floorIndex === member.floorIndex && m.id === member.id) trial = m; });
                if (verdictEl) verdictEl.innerHTML = trial ? wbSlabTrialVerdictHTML(trial) : '<p class="a2s-warn">The slab is not in the trial design.</p>';
                if (statusEl) statusEl.textContent = trial ? 'Trial at ' + t + ' mm — preview only, nothing saved.' : '';
              } catch (e) {
                if (verdictEl) verdictEl.innerHTML = '<p class="a2s-warn">Trial could not run: ' + esc(e.message) + '</p>';
                if (statusEl) statusEl.textContent = '';
              } finally {
                if (applyBtn) applyBtn.disabled = false;
              }
            }, 60);
          });
          if (applyBtn) applyBtn.addEventListener('click', function () {
            if (wbCheckerBlocksEdit(ctx)) return;
            var name = engineerName();
            if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
            var t = parseInt(sel.value, 10);
            if (!t) return;
            if (statusEl) statusEl.textContent = 'Applying ' + t + ' mm…';
            setBusy(applyBtn, true, 'Applying…');
            setTimeout(function () {
              try {
                project = wbFreshProject(project);
                // Stage 3 Item 2 — the trial Apply and the member
                // pop-up's thickness Apply share one path
                // (wbApplySlabThickness): same gate, audit, save.
                if (wbApplySlabThickness(project, ctx, t, member.id)) { close(); render(); }
              } catch (e) {
                toast(ctx, 'Could not apply the thickness: ' + e.message);
                if (statusEl) statusEl.textContent = '';
              } finally { setBusy(applyBtn, false); }
            }, 60);
          });
        }
      });
    }

    function openDesignSettings() {
      designSettingsModal(project, ctx, {
        design: run ? run.design : null,
        isBeams: false,
        rerender: render
      });
    }

    function slabRow(m) {
      if (m.groundBearing) {
        return '<button type="button" class="a2s-member-row" data-member="slab:' + m.floorIndex + ':' + esc(m.id) + '">' +
          '<span class="a2s-member-row-id">' + esc(m.id) + (m.roomName ? ' · ' + esc(m.roomName) : '') + '</span>' +
          '<span class="a2s-member-row-sub">ground-bearing panel</span>' +
          '<span><span class="a2s-verdict a2s-verdict-nogeo">GROUND-BEARING</span></span>' +
          '<span class="a2s-member-row-why">' + esc(m.reason || '') + '</span>' +
          '</button>';
      }
      if (m.undesigned || !m.design) {
        return '<button type="button" class="a2s-member-row a2s-member-row-fail" data-member="slab:' + m.floorIndex + ':' + esc(m.id) + '">' +
          '<span class="a2s-member-row-id">' + esc(m.id) + (m.roomName ? ' · ' + esc(m.roomName) : '') + '</span>' +
          '<span class="a2s-member-row-sub">not designed</span>' +
          '<span><span class="a2s-verdict a2s-verdict-fail">✗ UNDESIGNED</span></span>' +
          '<span class="a2s-member-row-why">' + esc(m.reason || 'No design.') + '</span>' +
          '</button>';
      }
      var d = m.design;
      var why = '';
      if (!m.pass && d.failReasons && d.failReasons.length) why = d.failReasons[0];
      else {
        var worst = null;
        (d.checks || []).forEach(function (c) { if (!worst || (c.ratio || 0) > (worst.ratio || 0)) worst = c; });
        if (worst) why = worst.label + ' — ratio ' + (worst.ratio >= 99 ? '—' : fmtNum(worst.ratio, 2));
      }
      return '<button type="button" class="a2s-member-row' + (m.pass ? '' : ' a2s-member-row-fail') + '" data-member="slab:' + m.floorIndex + ':' + esc(m.id) + '">' +
        '<span class="a2s-member-row-id">' + esc(m.id) + (m.roomName ? ' · ' + esc(m.roomName) : '') + '</span>' +
        '<span class="a2s-member-row-sub">' + esc(d.type) + ' · ' + fmtNum(d.lx, 2) + ' × ' + fmtNum(d.ly, 2) + ' m · ' + d.h + ' mm</span>' +
        '<span>' + verdictBadge(m) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    function floorTabs() {
      return '<div class="a2s-tabs a2s-storey-tabs" role="tablist" aria-label="Storeys">' +
        project.storeys.map(function (f, i) {
          return '<button type="button" class="a2s-tab" role="tab" aria-selected="' + (i === state.floor) + '" data-design-floor="' + i + '"' + (i === state.floor ? ' aria-current="page"' : '') + '>' + esc(f.name || floorName(i)) + '</button>';
        }).join('') + '</div>';
    }

    function render() {
      try { run = computeDesignFor(project); runError = ''; } catch (e) { run = null; runError = e.message; }
      // Stage C — pending member modal / selection sync (see
      // above): land on the slab's floor and set the filter so its
      // row is visible; the auto-floor (below) must not override it.
      if ((pendingKey || pendingSelSync) && run) {
        var pkKey = pendingKey || (pendingSelSync.kind + ':' + pendingSelSync.floorIndex + ':' + pendingSelSync.id);
        var pkMember = findSlab(pkKey);
        if (pkMember) {
          state.floor = pkMember.floorIndex;
          state.filter = pkMember.groundBearing ? 'ground-bearing' : (pkMember.pass ? 'all' : 'failed');
          state.init = true;
          if (pendingKey) pendingOpenKey = pendingKey;
        }
        pendingKey = null; pendingSelSync = null;
      }
      var s = designSettingsFor(project);
      var html = wbShellOpen(project, 'slabs', ctx, { layouts: run ? run.layouts : null }) +
        wbMobileChecksStripHTML(project) +
        '<div class="a2s-page-head"><h1>' + esc(project.name) + ' — Slabs</h1>' +
        '<button type="button" class="a2s-btn" data-design-settings>Design settings</button></div>' +
        '<p class="a2s-muted" style="font-size:13px">Phase C: every slab panel designed to BS 8110 — two-way panels by Tables 3.13/3.14, one-way panels (ly/lx ≥ 2) as 1 m strips by Table 3.12, shear by Table 3.15, torsion steel at discontinuous corners (cl. 3.5.3.6). Slab thickness ' + (run ? run.design.slabThicknessMm : 150) + ' mm — one thickness for the whole project, change it on the Loads page. Design stress 0.87·fy = ' + (0.87 * (run && run.loads.settings.fy || 460)) + ' N/mm² (BS 8110 Amendment 3, γm = 1.15).</p>' +
        (runError ? '<div class="a2s-error">Could not run the design: ' + esc(runError) + '</div>' : '');

      if (run) {
        var d = run.design, sum = d.summary;
        // The loads confirmation goes stale when the thickness changes
        // (the fingerprint covers slabThicknessMm) — say so plainly.
        var conf = (project.analysis && project.analysis.confirmation) || null;
        var confState = conf ? AN.isConfirmationStale(run.loads, conf) : { confirmed: false, stale: false };
        if (confState.stale) {
          html += '<div class="a2s-warn"><strong>Loads changed since they were confirmed.</strong> The slab thickness changed, so the self-weight changed — confirm the loads again on the <a href="#/app/project/' + project.id + '/loads">Loads page</a>.</div>';
        }
        // ---- one-line summary + worst 3 (spec §3.8) ----
        html += '<div class="a2s-card"><p class="a2s-summary-line">Slabs: ' + sum.slabsPass + ' of ' + sum.slabs + ' pass — ' + (sum.slabs - sum.slabsPass) + ' fail</p>' +
          '<dl class="a2s-kv">' +
          '<div><dt>Ground-bearing</dt><dd>' + sum.slabsGroundBearing + ' panels (ground floor — they bear on the ground, not designed as suspended slabs)</dd></div>' +
          '<div><dt>Undesigned</dt><dd>' + sum.slabsUndesigned + ' (rooms with no beam-closed panel, or no imposed load — listed below, never guessed)</dd></div>' +
          '<div><dt>Slab thickness</dt><dd>' + d.slabThicknessMm + ' mm · <a href="#/app/project/' + project.id + '/loads">change on the Loads page</a></dd></div>' +
          '</dl>';
        if (sum.worstSlabs.length) {
          html += '<div>' + sum.worstSlabs.slice(0, 3).map(function (w) {
            return '<button type="button" class="a2s-worst-row" data-member="slab:' + w.floorIndex + ':' + esc(w.id) + '"><strong>' + esc(w.id) + '</strong> (floor ' + w.floorIndex + ', ratio ' + (w.ratio >= 99 ? '—' : fmtNum(w.ratio, 2)) + ') — ' + w.reasons.map(esc).join('; ') + '</button>';
          }).join('') + '</div>';
        } else {
          html += '<p>✓ Every slab passes.</p>';
        }
        html += '</div>';

        // ---- slabs per floor, worst first, filterable ----
        // Open on the first floor that has suspended slabs to design
        // (the ground floor of a flagship-type project has only
        // ground-bearing panels and undesigned rooms — nothing to design).
        if (!state.init) {
          state.init = true;
          for (var fi4 = 0; fi4 < project.storeys.length; fi4++) {
            if (((sum.perFloor[fi4] || {}).slabs || 0) > 0) { state.floor = fi4; break; }
          }
        }
        var floorSlabs = d.slabs.filter(function (m) { return m.floorIndex === state.floor; });
        var designed = floorSlabs.filter(function (m) { return !m.groundBearing && !m.undesigned; });
        designed.sort(function (a, b) { return (b.design.worstRatio || 0) - (a.design.worstRatio || 0); });
        var failing = designed.filter(function (m) { return !m.pass; });
        var passing = designed.filter(function (m) { return m.pass; });
        var groundBearing = floorSlabs.filter(function (m) { return m.groundBearing; });
        var undesigned = floorSlabs.filter(function (m) { return m.undesigned; });
        var pf = sum.perFloor[state.floor] || { slabs: 0, slabsPass: 0 };
        html += '<div class="a2s-card"><h2 style="margin-top:0">' + esc(project.storeys[state.floor].name || floorName(state.floor)) + ' — ' + pf.slabsPass + ' of ' + pf.slabs + ' slabs pass</h2>' + floorTabs();
        html += '<div class="a2s-filter-row" role="group" aria-label="Filter slabs">' +
          '<button type="button" class="a2s-tab a2s-filter" data-filter="failed" aria-pressed="' + (state.filter === 'failed') + '">Failed (' + (failing.length + undesigned.length) + ')</button>' +
          '<button type="button" class="a2s-tab a2s-filter" data-filter="all" aria-pressed="' + (state.filter === 'all') + '">All (' + floorSlabs.length + ')</button>' +
          '<button type="button" class="a2s-tab a2s-filter" data-filter="passing" aria-pressed="' + (state.filter === 'passing') + '">Passing (' + passing.length + ')</button>' +
          '<button type="button" class="a2s-tab a2s-filter" data-filter="ground-bearing" aria-pressed="' + (state.filter === 'ground-bearing') + '">Ground-bearing (' + groundBearing.length + ')</button>' +
          '</div>';
        var shown = [];
        if (state.filter === 'failed') { shown = failing.concat(undesigned); }
        else if (state.filter === 'passing') { shown = passing; }
        else if (state.filter === 'ground-bearing') { shown = groundBearing; }
        else { shown = designed.concat(groundBearing).concat(undesigned); }
        if (!shown.length) {
          html += '<p>' + (state.filter === 'failed' ? '✓ Nothing failing on this floor.' : state.filter === 'passing' ? 'No passing slabs on this floor.' : state.filter === 'ground-bearing' ? 'No ground-bearing panels on this floor.' : 'No slabs on this floor.') + '</p>';
        }
        shown.forEach(function (m) { html += slabRow(m); });
        html += '</div>';

        // ---- continue ----
        html += '<p><a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/columns">← Back to Columns</a></p>';
      }

      html += '</div>' + wbShellClose(project, 'slabs', ctx);
      rootEl.innerHTML = html;

      // ---- bind ----
      bindWorkbench(rootEl, project, 'slabs', ctx);
      rootEl.querySelectorAll('[data-design-floor]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.floor = parseInt(b.getAttribute('data-design-floor'), 10);
          render();
        });
      });
      rootEl.querySelectorAll('[data-filter]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.filter = b.getAttribute('data-filter');
          render();
        });
      });
      rootEl.querySelectorAll('[data-member]').forEach(function (b) {
        b.addEventListener('click', function () {
          // Full-scan §5.1 SURFACE — a row tap opens the full
          // calculation directly; the properties panel is the
          // extra step, not the way in.
          openSlabModal(b.getAttribute('data-member') || '');
        });
      });
      var dsBtn = rootEl.querySelector('[data-design-settings]');
      if (dsBtn) dsBtn.addEventListener('click', openDesignSettings);
      // Stage C — pending member modal (panel's "Open full
      // calculation"): open it on first paint, after the list is bound.
      if (pendingOpenKey) {
        var ok = pendingOpenKey;
        pendingOpenKey = null;
        openSlabModal(ok);
      }
    }

    render();
  }


  /* ---------- Footings (Phase D, spec §5.4) ---------- */
  function bearingBadge(bearing) {
    if (!bearing) return '';
    if (bearing.blocked) return '<span class="a2s-verdict a2s-verdict-fail">NO BEARING PRESSURE</span>';
    if (bearing.assumed) return '<span class="a2s-verdict a2s-verdict-nogeo">ASSUMED — treat as unverified</span>';
    return '<span class="a2s-verdict a2s-verdict-pass">' + esc((bearing.source || 'entered').replace(/-/g, ' ').toUpperCase()) + '</span>';
  }

  // Bar grid positions across a width (mm from the edge), mirroring the
  // picker's grid: first bar at cover + dia/2, then spacingBand inside
  // the central band, spacingOuter outside it. Returns [{pos, inBand}].
  function footingBarPositions(widthMm, coverMm, dia, spacingBand, spacingOuter, bandWMm) {
    var out = [];
    var lo = widthMm / 2 - bandWMm / 2, hi = widthMm / 2 + bandWMm / 2;
    var first = coverMm + dia / 2, last = widthMm - coverMm - dia / 2;
    var x = first;
    while (x <= last + 0.001) {
      var inBand = x >= lo - 0.001 && x <= hi + 0.001;
      out.push({ pos: x, inBand: inBand });
      x += inBand ? spacingBand : spacingOuter;
      // A step that lands exactly on the band edge must not stall.
      if (out.length > 200) break;
    }
    return out;
  }

  function footingPlanSvg(f) {
    var s = 200 / Math.max(f.L, f.B);
    var w = f.L * s, h = f.B * s;
    var ox = 14, oy = 14;
    var svgW = Math.ceil(ox * 2 + w), svgH = Math.ceil(oy * 2 + h);
    var cover = f.coverMm * s;
    var colW = f.colB * s, colH = f.colH * s;
    var cx = ox + (w - colW) / 2, cy = oy + (h - colH) / 2;
    var parts = ['<svg width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="Pad footing plan ' + f.L + ' by ' + f.B + ' millimetres">'];
    parts.push('<rect x="' + ox + '" y="' + oy + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>');
    // Central bands (dashed): x-bars spread across B, band = colH + 3dx;
    // y-bars spread across L, band = colB + 3dy.
    if (f.xFlex && f.xFlex.bars) {
      var bwX = f.xFlex.bars.bandWidthMm * s;
      parts.push('<rect x="' + ox + '" y="' + (oy + (h - bwX) / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + bwX.toFixed(1) + '" fill="none" stroke="#6B7280" stroke-width="1" stroke-dasharray="4 3"/>');
    }
    if (f.yFlex && f.yFlex.bars) {
      var bwY = f.yFlex.bars.bandWidthMm * s;
      parts.push('<rect x="' + (ox + (w - bwY) / 2).toFixed(1) + '" y="' + oy + '" width="' + bwY.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="none" stroke="#6B7280" stroke-width="1" stroke-dasharray="4 3"/>');
    }
    // Bars as lines: x-bars run along x (horizontal lines at their y
    // positions), y-bars run along y (vertical lines).
    if (f.xFlex && f.xFlex.bars) {
      var xb = f.xFlex.bars;
      footingBarPositions(f.B, f.coverMm, xb.dia, xb.spacingBand, xb.spacingOuter, xb.bandWidthMm).forEach(function (p) {
        parts.push('<line x1="' + (ox + cover).toFixed(1) + '" y1="' + (oy + p.pos * s).toFixed(1) + '" x2="' + (ox + w - cover).toFixed(1) + '" y2="' + (oy + p.pos * s).toFixed(1) + '" stroke="#0F172A" stroke-width="1.5"/>');
      });
    }
    if (f.yFlex && f.yFlex.bars) {
      var yb = f.yFlex.bars;
      footingBarPositions(f.L, f.coverMm, yb.dia, yb.spacingBand, yb.spacingOuter, yb.bandWidthMm).forEach(function (p) {
        parts.push('<line x1="' + (ox + p.pos * s).toFixed(1) + '" y1="' + (oy + cover).toFixed(1) + '" x2="' + (ox + p.pos * s).toFixed(1) + '" y2="' + (oy + h - cover).toFixed(1) + '" stroke="#0F172A" stroke-width="1.5"/>');
      });
    }
    parts.push('<rect x="' + cx.toFixed(1) + '" y="' + cy.toFixed(1) + '" width="' + colW.toFixed(1) + '" height="' + colH.toFixed(1) + '" fill="#0F172A" stroke="#fff" stroke-width="1"/>');
    parts.push('</svg>');
    var cap = f.L + ' × ' + f.B + ' mm · h ' + f.h + ' mm · column ' + f.colB + ' × ' + f.colH + ' mm · x-bars ' +
      (f.xFlex && f.xFlex.bars ? 'Y' + f.xFlex.bars.dia + ' @ ' + f.xFlex.bars.spacingBand + (f.xFlex.bars.concentrated ? ' in the band, @ ' + f.xFlex.bars.spacingOuter + ' outside' : '') : '—') +
      ' · y-bars ' + (f.yFlex && f.yFlex.bars ? 'Y' + f.yFlex.bars.dia + ' @ ' + f.yFlex.bars.spacingBand + (f.yFlex.bars.concentrated ? ' in the band, @ ' + f.yFlex.bars.spacingOuter + ' outside' : '') : '—') +
      ' · dashed = central band (two-thirds of the steel inside, cl. 3.11.3.2)';
    return '<div class="a2s-section">' + parts.join('') + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  function footingSectionSvg(f) {
    var s = 200 / Math.max(f.L, f.h * 2.2);
    var w = f.L * s, hh = f.h * s;
    var ox = 14, oy = 46;
    var colW = f.colB * s, colH = 34;
    var svgW = Math.ceil(ox * 2 + w), svgH = Math.ceil(oy + colH + hh + 14);
    var cover = f.coverMm * s;
    var parts = ['<svg width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="Pad footing section ' + f.L + ' millimetres long, ' + f.h + ' millimetres deep">'];
    parts.push('<rect x="' + (ox + (w - colW) / 2).toFixed(1) + '" y="' + (oy - colH).toFixed(1) + '" width="' + colW.toFixed(1) + '" height="' + colH + '" fill="#9CA3AF" stroke="#0F172A" stroke-width="1.5"/>');
    parts.push('<rect x="' + ox + '" y="' + oy + '" width="' + w.toFixed(1) + '" height="' + hh.toFixed(1) + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>');
    if (f.xFlex && f.xFlex.bars) {
      var xb = f.xFlex.bars;
      var r = Math.max(2.5, xb.dia * s / 2);
      var barY = oy + hh - cover - r;
      footingBarPositions(f.L, f.coverMm, xb.dia, xb.spacingBand, xb.spacingOuter, xb.bandWidthMm).forEach(function (p) {
        parts.push('<circle cx="' + (ox + p.pos * s).toFixed(1) + '" cy="' + barY.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="#0F172A" stroke="#fff" stroke-width="1"/>');
      });
    }
    parts.push('</svg>');
    var cap = 'Section: L ' + f.L + ' mm · h ' + f.h + ' mm · d ' + (f.dx || '—') + ' mm (x) / ' + (f.dy || '—') + ' mm (y) · cover ' + f.coverMm + ' mm · bottom bars shown (x-direction)';
    return '<div class="a2s-section">' + parts.join('') + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  function footingCard(f, DS, AN, settings, opts, origin) {
    opts = opts || {};
    var member = { kind: 'footing', id: opts.memberId || f.id, floorIndex: 0, L: f.L, B: f.B, h: f.h, xFlex: f.xFlex, yFlex: f.yFlex, pass: f.pass };
    var accepted = f.override && f.override.accepted ? f.override.accepted : null;
    var badge = accepted ? '<span class="a2s-verdict a2s-verdict-accepted">ACCEPTED — engineer sign-off</span>'
      : (f.pass ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' : '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>');
    var html = '<article class="a2s-member' + (f.pass ? '' : ' a2s-member-fail') + '">' +
      '<div class="a2s-member-head"><div><strong>Footing ' + esc(f.id) + '</strong> · column at ' + wbPosText(f.x, f.y, origin) + ' · service ' + fmtNum(f.serviceN, 1) + ' kN, ultimate ' + fmtNum(f.ultN, 1) + ' kN' +
      (f.override ? ' · <span class="a2s-muted">edited by ' + esc(f.override.by || 'engineer') + '</span>' : '') + '</div>' +
      '<div>' + badge + ' <span class="a2s-muted">worst ratio ' + (f.worstRatio >= 99 ? '—' : fmtNum(f.worstRatio, 2)) + '</span></div></div>' +
      '<div class="a2s-member-body">' +
      footingPlanSvg(f) + footingSectionSvg(f) +
      '<p class="a2s-formula">' + f.L + ' × ' + f.B + ' × ' + f.h + ' mm · pad weight ' + fmtNum(f.selfWeight, 1) + ' kN · bearing pmax = ' + fmtNum(f.bearingMax, 1) + ' kN/m² (average ' + fmtNum(f.bearingPressure, 1) + ') vs allowable ' + f.bearingAllowable + ' kN/m²' + (f.assumed ? ' (ASSUMED)' : '') + ' · eccentricity ex = ' + fmtNum(f.eccentricity.ex, 3) + ' m, ey = ' + fmtNum(f.eccentricity.ey, 3) + ' m</p>' +
      (f.planCapped ? '<div class="a2s-warn"><strong>Base at the size limit.</strong> The base reached the maximum footing size (' + (settings.maxFootingSizeMm || 4000) + ' mm) and still cannot satisfy bearing or eccentricity — a combined footing (Phase H) or a re-spaced grid is needed.</div>' : '');
    if (f.overlap && f.overlap.length) {
      html += f.overlap.map(function (o) {
        return '<div class="a2s-warn"><strong>Overlap with footing ' + esc(o.with) + ':</strong> ' + esc(o.note) + ' Combined/strip footing design is Phase H — this is a warning, not a fail of this pad.</div>';
      }).join('');
    }
    html += checksTable(f.checks);
    if (!f.pass) {
      html += '<div class="a2s-warn"><strong>Problem:</strong> ' + f.failReasons.map(esc).join('; ') + '</div>';
      html += fixButtons(member, DS, settings);
    }
    html += (accepted ? '<p class="a2s-muted" style="font-size:13px">Accepted as-is by ' + esc(accepted.by || 'engineer') + '.</p>' : '') +
      mustVerifyNotes(f.mustVerify, DS) +
      stepsDetails(f.steps, AN) +
      '</div></article>';
    return html;
  }

  function proposalPlanSvg(layout, points) {
    var cols = (layout && layout.columns) || [];
    var xs = [], ys = [];
    cols.forEach(function (c) { xs.push(c.x); ys.push(c.y); });
    points.forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    if (!xs.length) return '<p>No ground-floor plan to draw.</p>';
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var spanX = Math.max(0.5, maxX - minX), spanY = Math.max(0.5, maxY - minY);
    var s = 320 / Math.max(spanX, spanY);
    var W = Math.ceil(spanX * s) + 40, H = Math.ceil(spanY * s) + 40;
    function px(x) { return 20 + (x - minX) * s; }
    function py(y) { return 20 + (y - minY) * s; }
    var parts = ['<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Ground floor plan — existing columns in grey, proposed new columns marked NEW">'];
    parts.push('<rect x="1" y="1" width="' + (W - 2) + '" height="' + (H - 2) + '" fill="#F9FAFB" stroke="#9CA3AF" stroke-width="1"/>');
    cols.forEach(function (c) {
      var sz = 0.225 * s;
      parts.push('<rect x="' + (px(c.x) - sz / 2).toFixed(1) + '" y="' + (py(c.y) - sz / 2).toFixed(1) + '" width="' + Math.max(4, sz).toFixed(1) + '" height="' + Math.max(4, sz).toFixed(1) + '" fill="#9CA3AF" stroke="#0F172A" stroke-width="1"/>');
    });
    points.forEach(function (p) {
      var sz = Math.max(10, 0.225 * s);
      parts.push('<rect x="' + (px(p.x) - sz / 2).toFixed(1) + '" y="' + (py(p.y) - sz / 2).toFixed(1) + '" width="' + sz.toFixed(1) + '" height="' + sz.toFixed(1) + '" fill="#FFDAD6" stroke="#93000B" stroke-width="2"/>');
      parts.push('<text x="' + (px(p.x) + sz / 2 + 3).toFixed(1) + '" y="' + (py(p.y) + 4).toFixed(1) + '" font-size="10" fill="#93000B">' + esc(p.id) + ' NEW</text>');
    });
    parts.push('</svg>');
    return '<div class="a2s-section">' + parts.join('') +
      '<div class="a2s-section-cap">Ground floor plan — grey squares are the existing ground columns, red squares are the ' + points.length + ' proposed new columns (marked NEW with their point id). This is the parking floor: each new column takes a parking bay.</div></div>';
  }

  // ---- Stage D — footing plan (the Footings viewport) ----
  // The pad footings drawn on the ground-floor plan, each with its
  // real bearing pressure (max / allowable, kN/m²) from the engine.
  // Failing pads draw red with words, never colour alone; every pad
  // is tappable and opens in the properties panel. Accepted
  // transfer-proposal pads are real pads (they are in the footing
  // totals); points still awaiting a decision or rejected draw as
  // dashed outlines — never as built pads. When the footing design
  // is blocked (no bearing pressure), the plan still draws the
  // columns and says plainly that no pad can be checked yet.
  function wbFootingPlanSvg(project, run, layouts) {
    var ground = (layouts && layouts[0]) || {};
    // Stage F — the footing plan draws the ground floor's walls
    // (the layout never carried them, so this used to draw none);
    // the effective floor includes hand-drawn walls too.
    var walls = (wbEffectiveFloor(project, 0).walls || []);
    var cols = ground.columns || [];
    var d = run ? run.design : null;
    var fs = d ? d.footings : null;
    var pads = (fs && fs.footings) || [];
    var tp = d ? d.transferProposal : null;
    var xs = [], ys = [];
    walls.forEach(function (w) { xs.push(w.x1, w.x2); ys.push(w.y1, w.y2); });
    cols.forEach(function (c) { xs.push(c.x); ys.push(c.y); });
    pads.forEach(function (f) { xs.push(f.x); ys.push(f.y); });
    (tp && tp.points || []).forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    if (!xs.length) return '<p>No ground-floor plan to draw.</p>';
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var spanX = Math.max(0.5, maxX - minX), spanY = Math.max(0.5, maxY - minY);
    var s = 320 / Math.max(spanX, spanY);
    var W = Math.ceil(spanX * s) + 40, H = Math.ceil(spanY * s) + 40;
    function px(x) { return 20 + (x - minX) * s; }
    function py(y) { return 20 + (y - minY) * s; }
    var parts = ['<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Footing plan — pad footings with bearing pressures" class="a2s-footing-plan-svg">'];
    parts.push('<rect x="1" y="1" width="' + (W - 2) + '" height="' + (H - 2) + '" fill="#F9FAFB" stroke="#9CA3AF" stroke-width="1"/>');
    walls.forEach(function (w) {
      parts.push('<line x1="' + px(w.x1).toFixed(1) + '" y1="' + py(w.y1).toFixed(1) + '" x2="' + px(w.x2).toFixed(1) + '" y2="' + py(w.y2).toFixed(1) + '" stroke="#D1D5DB" stroke-width="1"/>');
    });
    cols.forEach(function (c) {
      var sz = 0.225 * s;
      parts.push('<rect x="' + (px(c.x) - sz / 2).toFixed(1) + '" y="' + (py(c.y) - sz / 2).toFixed(1) + '" width="' + Math.max(4, sz).toFixed(1) + '" height="' + Math.max(4, sz).toFixed(1) + '" fill="#9CA3AF" stroke="#0F172A" stroke-width="1"/>');
    });
    function padRect(f, id, label, dashed, fail) {
      var wM = (f.L || 0) / 1000, hM = (f.B || 0) / 1000;
      var x = px(f.x) - wM * s / 2, y = py(f.y) - hM * s / 2;
      var w = Math.max(6, wM * s), h = Math.max(6, hM * s);
      var stroke = fail ? '#93000B' : '#0F172A';
      var fill = fail ? '#FFDAD6' : (dashed ? 'none' : '#fff');
      parts.push('<g data-wb-footing="' + esc(id) + '"><rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (fail ? 2 : 1.5) + '"' + (dashed ? ' stroke-dasharray="4 3"' : '') + '/>' +
        '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" font-size="9" fill="' + stroke + '" text-anchor="middle">' + esc(label) + '</text></g>');
    }
    pads.forEach(function (f) {
      padRect(f, f.id, 'Footing ' + f.id + ' · ' + fmtNum(f.bearingMax, 1) + '/' + fmtNum(f.bearingAllowable, 1) + ' kN/m²' + (f.pass ? '' : ' · ✗ FAIL'), false, !f.pass);
    });
    (tp && tp.points || []).forEach(function (p) {
      if (p.status === 'accepted') {
        // Accepted points are built pads — but they are NOT in the
        // pads list (the engine keeps accepted proposal footings on
        // the points, not in footings.footings), so they must be
        // drawn here as solid pads or they vanish from the plan.
        if (p.footing) {
          padRect(p.footing, p.colId, p.colId + ' · accepted · ' + fmtNum(p.footing.bearingMax, 1) + '/' + fmtNum(p.footing.bearingAllowable, 1) + ' kN/m²', false, !p.footing.pass);
        } else {
          var asz = Math.max(10, 0.225 * s);
          parts.push('<g data-wb-footing="' + esc(p.colId) + '"><rect x="' + (px(p.x) - asz / 2).toFixed(1) + '" y="' + (py(p.y) - asz / 2).toFixed(1) + '" width="' + asz.toFixed(1) + '" height="' + asz.toFixed(1) + '" fill="none" stroke="#93000B" stroke-width="2" stroke-dasharray="4 3"/>' +
            '<text x="' + (px(p.x) + asz / 2 + 3).toFixed(1) + '" y="' + (py(p.y) + 4).toFixed(1) + '" font-size="9" fill="#93000B">' + esc(p.colId) + ' — accepted, no footing yet (bearing blocked)</text></g>');
        }
        return;
      }
      if (p.footing) {
        padRect(p.footing, p.colId, p.colId + ' · proposed · ' + fmtNum(p.footing.bearingMax, 1) + '/' + fmtNum(p.footing.bearingAllowable, 1) + ' kN/m²', true, !p.footing.pass);
      } else {
        var sz = Math.max(10, 0.225 * s);
        parts.push('<g data-wb-footing="' + esc(p.colId) + '"><rect x="' + (px(p.x) - sz / 2).toFixed(1) + '" y="' + (py(p.y) - sz / 2).toFixed(1) + '" width="' + sz.toFixed(1) + '" height="' + sz.toFixed(1) + '" fill="none" stroke="#93000B" stroke-width="2" stroke-dasharray="4 3"/>' +
          '<text x="' + (px(p.x) + sz / 2 + 3).toFixed(1) + '" y="' + (py(p.y) + 4).toFixed(1) + '" font-size="9" fill="#93000B">' + esc(p.colId) + ' — no footing yet (' + esc(p.status) + ')</text></g>');
      }
    });
    parts.push('</svg>');
    var cap = 'Footing plan — each pad shows its bearing pressure (max / allowable, kN/m²) from the design. ' +
      (fs && fs.blocked ? 'Footing design is blocked — no bearing pressure entered, so no pad can be checked yet. ' : '') +
      'Tap a pad to inspect it in the properties panel. Solid pads labelled “accepted” are transfer-proposal columns the engineer accepted — built pads. Dashed pads are transfer-proposal points awaiting a decision or rejected — not built pads.';
    return '<div class="a2s-section a2s-footing-plan">' + parts.join('') + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  function proposalPointCard(p, DS, AN, settings, origin) {
    var statusBadge = p.status === 'accepted' ? '<span class="a2s-verdict a2s-verdict-pass">✓ ACCEPTED</span>'
      : p.status === 'rejected' ? '<span class="a2s-verdict a2s-verdict-fail">✗ REJECTED</span>'
      : '<span class="a2s-verdict a2s-verdict-nogeo">PROPOSED — awaiting decision</span>';
    var col = p.column;
    var html = '<article class="a2s-member' + (p.pass ? '' : ' a2s-member-fail') + '">' +
      '<div class="a2s-member-head"><div><strong>' + esc(p.id) + '</strong> · new column under ' + esc(p.sourceColId || p.source || '') + ' at ' + wbPosText(p.x, p.y, origin) + ' · service ' + fmtNum(p.serviceN, 1) + ' kN, ultimate ' + fmtNum(p.ultN, 1) + ' kN (reduced ' + fmtNum(p.ultNRed, 1) + ' kN)</div>' +
      '<div>' + statusBadge + '</div></div>' +
      '<div class="a2s-member-body">' +
      '<p class="a2s-formula">Proposed column ' + esc(p.colId) + ': ' + col.b + ' × ' + col.h + ' mm · ' + (col.bars ? col.bars.count + 'Y' + col.bars.dia : '—') + ' · links R' + col.linkDia + ' @ ' + col.linkSpacing + ' mm · ' + (col.pass ? 'passes' : 'FAILS') + ' (worst ratio ' + (col.worstRatio >= 99 ? '—' : fmtNum(col.worstRatio, 2)) + ')' +
      (p.footing ? ' · footing ' + p.footing.L + ' × ' + p.footing.B + ' × ' + p.footing.h + ' mm, bearing ' + fmtNum(p.footing.bearingMax, 1) + ' kN/m², ' + (p.footing.pass ? 'passes' : 'FAILS') + ' (worst ratio ' + (p.footing.worstRatio >= 99 ? '—' : fmtNum(p.footing.worstRatio, 2)) + ')' : ' · footing not designed — no bearing pressure') + '</p>' +
      (p.nearestLine != null ? '<p class="a2s-muted" style="font-size:13px">Nearest ground-column line: ' + fmtNum(p.nearestLine, 2) + ' m away — no transfer beam can reach this point, which is why a column below is proposed.</p>' : '');
    if (!p.pass) {
      html += '<div class="a2s-warn"><strong>Problem:</strong> ' + p.failReasons.map(esc).join('; ') + '</div>';
    }
    if (p.status === 'proposed') {
      html += '<div class="a2s-fix-row">' +
        '<button type="button" class="a2s-btn a2s-btn-primary" data-proposal-accept="' + esc(p.id) + '">Accept this column</button>' +
        '<button type="button" class="a2s-btn" data-proposal-reject="' + esc(p.id) + '">Reject this column</button>' +
        '<input type="text" data-reject-reason="' + esc(p.id) + '" placeholder="Reason for rejection (required)" style="min-width:200px;flex:1">' +
        '</div>' +
        '<p class="a2s-muted" style="font-size:13px">Accepting adds this load to the footing totals and marks the point resolved. Rejecting keeps the load unresolved with your reason. Both are recorded with your name.</p>';
    } else if (p.status === 'accepted') {
      html += '<p><strong>Accepted by ' + esc(p.decidedBy || 'engineer') + '.</strong> This load is now in the footing totals.</p>' +
        '<p><button type="button" class="a2s-btn" data-proposal-reopen="' + esc(p.id) + '">Withdraw acceptance</button></p>';
    } else {
      html += '<p><strong>Rejected by ' + esc(p.decidedBy || 'engineer') + '.</strong> Reason: ' + esc(p.rejectReason || '—') + ' The load stays unresolved and excluded from the footing totals.</p>' +
        '<p><button type="button" class="a2s-btn" data-proposal-reopen="' + esc(p.id) + '">Re-open the proposal</button></p>';
    }
    if (p.footing) html += footingCard(p.footing, DS, AN, settings, { proposal: true, memberId: p.colId }, origin);
    html += mustVerifyNotes(col.mustVerify, DS) +
      stepsDetails((col.steps || []).concat(p.footing ? p.footing.steps : []), AN) +
      '</div></article>';
    return html;
  }

  function footingRoute(rootEl, ctx) {
    injectStyle();
    var AN = A2S.analysis, DS = A2S.design;
    var project = loadProjectOrError(rootEl, ctx, 'footings');
    if (!project) return;
    if (!AN || !DS) {
      rootEl.innerHTML = '<div class="a2s-wrap"><div class="a2s-error">Footing design is unavailable — js/analysis.js or js/design.js did not load.</div>' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p></div>';
      return;
    }
    // Piece 3 (ui-redesign-spec §3.8, Q1): the page is a list, not
    // a dump — one row per footing, worst first, passing hidden by
    // default with counts visible. Each footing opens in a modal
    // with its full traced calculation. The transfer proposal is a
    // decision, not a list item: it lives in its own modal opened
    // from a "Transfer proposal (19)" button, and nothing is applied
    // silently — every accept / reject is recorded with the
    // engineer's name. The bearing-pressure card stays on the page:
    // it is the required input for this page.
    var state = { filter: 'failed' };
    var run = null, runError = '';
    // Workbench pending navigation (conditions picker "Choose per
    // point…"): the transfer proposal modal opens on first paint.
    // Consumed once — later renders do not re-open it.
    var pendingProposal = wbState.pendingProposalModal || false;
    wbState.pendingProposalModal = false;
    // Stage C — pending member modal (properties panel's "Open full
    // calculation") and selection sync: both consumed once, on the
    // first render.
    var pendingKey = wbState.pendingMemberModal || null;
    wbState.pendingMemberModal = null;
    var pendingOpenKey = null;
    var pendingSelSync = (wbState.selection && wbState.selection.kind === 'footing') ? wbState.selection : null;

    function getTransferProposal() {
      return (project.analysis && project.analysis.transferProposal) || { decisions: {} };
    }
    function saveTransferProposal(tp) {
      project.analysis = project.analysis || {};
      project.analysis.transferProposal = tp;
      saveProject(project);
    }
    function engineerName() {
      var s = designSettingsFor(project);
      return s ? (s.engineerName || '').trim() : '';
    }

    function findFooting(key) {
      // key: footing:0:<column id> — or footing:0:NCn for a proposed
      // column's footing (override key NCn, not the footing id F-NCn).
      var parts = key.split(':');
      var id = parts.slice(2).join(':');
      if (!run) return null;
      if (id.indexOf('NC') === 0) {
        var pt = null;
        run.design.transferProposal.points.forEach(function (p) { if (p.colId === id) pt = p; });
        if (!pt || !pt.footing) return null;
        return { kind: 'footing', id: id, floorIndex: 0, L: pt.footing.L, B: pt.footing.B, h: pt.footing.h, xFlex: pt.footing.xFlex, yFlex: pt.footing.yFlex, pass: pt.footing.pass };
      }
      var found = null;
      run.design.footings.footings.forEach(function (f) { if (f.id === id) found = f; });
      if (!found) return null;
      return { kind: 'footing', id: found.id, floorIndex: 0, L: found.L, B: found.B, h: found.h, xFlex: found.xFlex, yFlex: found.yFlex, pass: found.pass };
    }

    function onFix(ev, opts) {
      opts = opts || {};
      if (wbCheckerBlocksEdit(ctx)) return;
      var btn = ev.currentTarget;
      var name = engineerName();
      if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
      var member = findFooting(btn.getAttribute('data-fix'));
      if (!member) { toast(ctx, 'That footing is no longer in the design.'); return; }
      var overrides = getDesignOverrides(project);
      setBusy(btn, true, 'Applying…');
      var applied;
      try {
        applied = DS.applyFixToOverrides(overrides, member, btn.getAttribute('data-fix-id'), name, designSettingsFor(project));
        if (!applied.applied) { toast(ctx, 'That fix does not apply here.'); return; }
        saveDesignOverrides(project, applied.overrides, wbFixAuditText(member, applied.applied));
      } finally {
        setBusy(btn, false);
      }
      toast(ctx, applied.applied + ' — design re-run.');
      render();
      if (opts.closeModal) { opts.closeModal(); if (opts.reopenModal) opts.reopenModal(); else openFootingModal(opts.reopenKey); }
    }

    function parseFootingBars(container, prefix) {
      function num(k) {
        var el = container.querySelector('[data-edit="' + prefix + ':' + k + '"]');
        if (!el || el.value === '') return null;
        var v = parseFloat(el.value);
        return isNaN(v) ? null : v;
      }
      var dia = num('xDia'), band = num('xBand'), outer = num('xOuter');
      var ydia = num('yDia'), yband = num('yBand'), youter = num('yOuter');
      function bars(d, b, o) {
        if (d == null) return null;
        if ([12, 16, 20, 25].indexOf(d) === -1) return 'bad-dia';
        return { dia: d, spacingBand: b != null ? Math.max(75, Math.min(300, Math.round(b / 25) * 25)) : 200, spacingOuter: o != null ? Math.max(75, Math.min(300, Math.round(o / 25) * 25)) : 200 };
      }
      var xb = bars(dia, band, outer), yb = bars(ydia, yband, youter);
      if (xb === 'bad-dia' || yb === 'bad-dia') return 'bad-dia';
      return { xBars: xb, yBars: yb };
    }

    function onDesignSettingChange(ev) {
      var el = ev.target;
      if (wbCheckerBlocksEdit(ctx)) return;
      var key = el.getAttribute('data-dset');
      if (!key) return;
      var s = designSettingsFor(project);
      var val;
      if (el.type === 'checkbox') val = el.checked;
      else if (el.type === 'number') val = el.value === '' ? null : parseFloat(el.value);
      else val = el.value;
      s[key] = val;
      saveDesignSettings(project, s);
      render();
    }

    // Design settings live in the SHARED modal — the five fields
    // that used to be duplicated in the bearing card (max beam
    // depth, max column size, link diameter, engineer name,
    // braced) live there now, §3.27. The bearing card keeps only
    // footing-specific fields.
    function openDesignSettingsModal() {
      designSettingsModal(project, ctx, {
        design: run ? run.design : null,
        rerender: render
      });
    }

    function onProposal(ev, opts) {
      opts = opts || {};
      var container = opts.container || rootEl;
      var btn = ev.currentTarget;
      var name = engineerName();
      if (!name) { toast(ctx, 'Enter your name in Design settings first — every decision is recorded with the engineer\u2019s name.'); return; }
      var tp = getTransferProposal();
      tp.decisions = tp.decisions || {};
      function setStatus(id, status, reason) {
        tp.decisions[id] = { status: status, by: name, reason: reason || '' };
      }
      if (btn.hasAttribute('data-proposal-accept-all')) {
        var n = 0;
        run.design.transferProposal.points.forEach(function (p) {
          if (p.status === 'proposed') { setStatus(p.id, 'accepted', ''); n++; }
        });
        if (!n) { toast(ctx, 'No proposal points are awaiting a decision.'); return; }
        setBusy(btn, true, 'Applying…');
        // Stage E — a real event: the decision.
        try { wbRecordAudit(project, 'transfer', 'Accepted ' + n + ' transfer point' + (n > 1 ? 's' : '') + ' — new 225 × 225 ground columns with pad footings'); saveTransferProposal(tp); } finally { setBusy(btn, false); }
        toast(ctx, n + ' transfer column' + (n > 1 ? 's' : '') + ' accepted by ' + name + ' — footing totals updated.');
        render();
        if (opts.closeModal) { opts.closeModal(); openProposalModal(); }
        return;
      }
      var id = btn.getAttribute('data-proposal-accept') || btn.getAttribute('data-proposal-reject') || btn.getAttribute('data-proposal-reopen');
      if (!id) return;
      if (btn.hasAttribute('data-proposal-accept')) {
        setBusy(btn, true, 'Applying…');
        try { setStatus(id, 'accepted', ''); wbRecordAudit(project, 'transfer', 'Transfer point ' + id + ' accepted — new 225 × 225 ground column with pad footing'); saveTransferProposal(tp); } finally { setBusy(btn, false); }
        toast(ctx, id + ' accepted by ' + name + ' — footing totals updated.');
      } else if (btn.hasAttribute('data-proposal-reject')) {
        var reasonEl = container.querySelector('[data-reject-reason="' + id + '"]');
        var reason = reasonEl ? reasonEl.value.trim() : '';
        if (!reason) { toast(ctx, 'Give a reason for rejecting ' + id + ' — the load stays unresolved with that reason.'); return; }
        setBusy(btn, true, 'Applying…');
        try { setStatus(id, 'rejected', reason); wbRecordAudit(project, 'transfer', 'Transfer point ' + id + ' rejected — ' + reason); saveTransferProposal(tp); } finally { setBusy(btn, false); }
        toast(ctx, id + ' rejected — the load stays unresolved.');
      } else {
        setBusy(btn, true, 'Applying…');
        try { delete tp.decisions[id]; wbRecordAudit(project, 'transfer', 'Transfer point ' + id + ' reopened — awaiting a decision'); saveTransferProposal(tp); } finally { setBusy(btn, false); }
        toast(ctx, id + ' is proposed again — awaiting a decision.');
      }
      render();
      if (opts.closeModal) { opts.closeModal(); openProposalModal(); }
    }

    // The footing modal: the row opens the FULL card — footingCard,
    // unchanged — inside the shared bottom-sheet modal.
    function openFootingModal(key) {
      if (!run) return;
      var f = null, cardOpts = null;
      var keyId = key.split(':')[2];
      if (keyId && keyId.indexOf('NC') === 0) {
        var pt = null;
        run.design.transferProposal.points.forEach(function (p) { if (p.colId === keyId) pt = p; });
        if (pt && pt.footing) { f = pt.footing; cardOpts = { proposal: true, memberId: pt.colId }; }
      } else {
        run.design.footings.footings.forEach(function (x) { if (x.id === keyId) f = x; });
      }
      if (!f) { toast(ctx, 'That footing is no longer in the design.'); return; }
      var s = designSettingsFor(project);
      openA2sModal({
        title: 'Footing ' + f.id,
        wide: true,
        bodyHTML: footingCard(f, DS, AN, s, cardOpts, wbFloorOriginRun(run, 0)),
        actions: [{ label: 'Close', kind: 'primary' }],
        onOpen: function (sheet, close) {
          sheet.querySelectorAll('[data-fix]').forEach(function (b) {
            b.addEventListener('click', function (ev) { onFix(ev, { container: sheet, closeModal: close, reopenKey: key }); });
          });
        }
      });
    }

    // The transfer proposal modal (spec §3.8): the proposal is a
    // decision, not a list item. Accept-all / per-point accept /
    // reject-with-reason all live here; nothing is applied until the
    // engineer accepts it, and every decision is recorded by name.
    function openProposalModal() {
      if (!run) return;
      var tp = run.design.transferProposal;
      var s = designSettingsFor(project);
      var bodyHTML =
        '<p>Each point below is a new 225 × 225 ground column under a first-floor column that has no beam below, on its own pad footing sized from that point\u2019s transfer load. This is a <strong>design change</strong> in the parking floor — 19 new columns where cars park — so it needs your confirmation. Nothing here is applied until you accept it.</p>' +
        '<p class="a2s-muted" style="font-size:13px">The alternative — a cantilever transfer beam — was not found viable: the nearest ground-column line is 0.6–1.8 m from every transfer point, and a cantilever would need its own design. It is not offered as a one-tap fix here.</p>' +
        proposalPlanSvg(run.layouts[0], tp.points) +
        '<dl class="a2s-kv">' +
        '<div><dt>Footing service total now</dt><dd>' + fmtNum(run.loads.totals.footing.serviceTotal.value, 1) + ' kN</dd></div>' +
        '<div><dt>Footing service total with the proposal accepted</dt><dd>' + fmtNum(tp.totalsWithProposal.serviceTotal.value, 1) + ' kN (+' + fmtNum(tp.added.service, 1) + ' kN accepted so far)</dd></div>' +
        '<div><dt>Footing ultimate (reduced) with the proposal accepted</dt><dd>' + fmtNum(tp.totalsWithProposal.ultimateReducedTotal.value, 1) + ' kN</dd></div>' +
        '<div><dt>Transfer service still unresolved</dt><dd>' + fmtNum(tp.remainingService, 1) + ' kN</dd></div>' +
        '</dl>' +
        '<p><button type="button" class="a2s-btn a2s-btn-primary" data-proposal-accept-all>Accept all ' + tp.proposedCount + ' awaiting points</button></p>';
      tp.points.forEach(function (p) { bodyHTML += proposalPointCard(p, DS, AN, s, wbFloorOriginRun(run, 0)); });
      openA2sModal({
        title: 'Transfer columns — proposed fix (' + tp.totalCount + ' points)',
        wide: true,
        bodyHTML: bodyHTML,
        actions: [{ label: 'Close', kind: 'primary' }],
        onOpen: function (sheet, close) {
          sheet.querySelectorAll('[data-proposal-accept], [data-proposal-reject], [data-proposal-reopen], [data-proposal-accept-all]').forEach(function (b) {
            b.addEventListener('click', function (ev) { onProposal(ev, { container: sheet, closeModal: close }); });
          });
          sheet.querySelectorAll('[data-fix]').forEach(function (b) {
            b.addEventListener('click', function (ev) { onFix(ev, { container: sheet, closeModal: close, reopenModal: openProposalModal }); });
          });
        }
      });
    }

    function footingRow(f) {
      var ratio = (f.bearingAllowable && f.bearingMax != null) ? f.bearingMax / f.bearingAllowable : 0;
      var accepted = f.override && f.override.accepted ? f.override.accepted : null;
      var badge = accepted ? '<span class="a2s-verdict a2s-verdict-accepted">ACCEPTED — engineer sign-off</span>'
        : (f.pass ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' : '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>');
      var why = '';
      if (!f.pass && f.failReasons && f.failReasons.length) why = f.failReasons[0];
      else {
        var worst = null;
        (f.checks || []).forEach(function (c) { if (!worst || (c.ratio || 0) > (worst.ratio || 0)) worst = c; });
        if (worst) why = worst.label + ' — ratio ' + (worst.ratio >= 99 ? '—' : fmtNum(worst.ratio, 2));
      }
      return '<button type="button" class="a2s-member-row' + (f.pass ? '' : ' a2s-member-row-fail') + '" data-member="footing:0:' + esc(f.id) + '">' +
        '<span class="a2s-member-row-id">Footing ' + esc(f.id) + '</span>' +
        '<span class="a2s-member-row-sub">' + f.L + ' × ' + f.B + ' × ' + f.h + ' mm · service ' + fmtNum(f.serviceN, 1) + ' kN, ultimate ' + fmtNum(f.ultN, 1) + ' kN</span>' +
        '<span>' + badge + ' <span class="a2s-muted">bearing ratio ' + fmtNum(ratio, 2) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    function render() {
      try { run = computeDesignFor(project); runError = ''; } catch (e) { run = null; runError = e.message; }
      // Stage C — pending member modal / selection sync (see
      // above): set the filter so the footing's row is visible.
      if ((pendingKey || pendingSelSync) && run) {
        var pkKey = pendingKey || ('footing:0:' + pendingSelSync.id);
        var pkFooting = findFooting(pkKey);
        if (pkFooting) {
          state.filter = pkFooting.pass ? 'all' : 'failed';
          if (pendingKey) pendingOpenKey = pendingKey;
        }
        pendingKey = null; pendingSelSync = null;
      }
      var s = designSettingsFor(project);
      // Drawing tabs (31 Dec): the Footings drawing opens (or
      // activates) its tab — the route is the single sync point.
      wbOpenWsTab('footings');
      var html = wbShellOpen(project, 'footings', ctx, { layouts: run ? run.layouts : null }) +
        wbMobileChecksStripHTML(project) +
        '<div class="a2s-page-head"><h1>' + esc(project.name) + ' — Footings</h1>' +
        '<button type="button" class="a2s-btn" data-design-settings>Design settings</button></div>' +
        '<p class="a2s-muted" style="font-size:13px">Phase D: pad footings to BS 8110 §3.11 — plan area from service loads (1.0Gk + 1.0Qk) over the allowable bearing pressure, thickness, bending and shear from ultimate loads (1.4Gk + 1.6Qk). Punching at 1.5d, then 0.75d steps (cl. 3.7.7); column-face shear min(0.8·√fcu, 5) N/mm² (cl. 3.7.7.2); line shear at 1.0d (cl. 3.11.3.3/3.11.3.4); two-thirds of the steel inside the central band (cl. 3.11.3.2). Design stress 0.87·fy = ' + (0.87 * (run && run.loads.settings.fy || 460)) + ' N/mm² (BS 8110 Amendment 3, γm = 1.15).</p>' +
        (runError ? '<div class="a2s-error">Could not run the design: ' + esc(runError) + '</div>' : '');

      if (run) {
        // Stitch worksheet discipline: the footing plan sits in the
        // grid-paper worksheet (top row, inset sheet, no controls
        // on the drawing); the summary, bearing inputs and list
        // below are page content that scrolls under it.
        html += '<div class="a2s-ws a2s-ws-standalone cad-grid-bg' + (wbState.wsTopHidden ? ' a2s-ws-top-hidden' : '') + '">' +
          wbWorksheetTopRowHTML('footings', project, run.layouts, 0) +
          '<div class="a2s-ws-body"><div class="a2s-ws-sheet"><div class="a2s-ws-sheet-card"><h2 style="margin-top:0">Footing plan</h2>' + wbFootingPlanSvg(project, run, run.layouts) + '</div></div>' +
          // Stage 3 Item 2 — the member click pop-up, anchored
          // beside the clicked pad.
          wbMemberPopHTML(project) + '</div>' +
          // Drawing tabs (31 Dec): the tab bar is the bottom edge
          // of the worksheet, just above the command line.
          wbWsTabsHTML() +
          '</div>';
        var d = run.design, sum = d.summary, fs = d.footings, tp = d.transferProposal;
        var bearing = fs.bearing;

        // ---- one-line summary + worst 3 (spec §3.8) ----
        html += '<div class="a2s-card"><p class="a2s-summary-line">' + (fs.blocked ? 'Footings: Blocked — needs bearing pressure' : 'Footings: ' + fs.passCount + ' of ' + fs.count + ' pass — ' + (fs.count - fs.passCount) + ' fail') + '</p>' +
          '<dl class="a2s-kv">' +
          (fs.blocked
            ? ''
            : '<div><dt>Pad self-weight (service)</dt><dd>' + fmtNum(fs.totals.padSelfWeightService, 1) + ' kN — the pads add this to the service load they carry</dd></div>' +
              '<div><dt>Footing service total with pads</dt><dd>' + fmtNum(fs.totals.serviceWithPads, 1) + ' kN</dd></div>') +
          '<div><dt>Overlap warnings</dt><dd>' + fs.overlapCount + (fs.overlapCount ? ' — pads overlap or come within 100 mm; a combined footing (Phase H) may be needed' : '') + '</dd></div>' +
          '<div><dt>Footings by type</dt><dd>' + (d.h3 ? d.h3.footingsByType.pad + ' pad · ' + d.h3.footingsByType.combined + ' combined · ' + d.h3.footingsByType.raft + ' raft · ' + d.h3.footingsByType.piles + ' pile caps' : '—') + '</dd></div>' +
          '<div><dt>Transfer-column proposal</dt><dd>' + tp.totalCount + ' points · ' + tp.acceptedCount + ' accepted · ' + tp.rejectedCount + ' rejected · ' + tp.proposedCount + ' awaiting decision · ' + fmtNum(tp.remainingService, 1) + ' kN service still unresolved</dd></div>' +
          '</dl>';
        if (sum.worstFootings && sum.worstFootings.length) {
          html += '<div>' + sum.worstFootings.slice(0, 5).map(function (w) {
            return '<button type="button" class="a2s-worst-row" data-member="footing:0:' + esc(w.id) + '"><strong>Footing ' + esc(w.id) + '</strong> (' + w.L + ' × ' + w.B + ' × ' + w.h + ' mm, ratio ' + (w.ratio >= 99 ? '—' : fmtNum(w.ratio, 2)) + ') — ' + w.reasons.map(esc).join('; ') + '</button>';
          }).join('') + '</div>';
        }
        if (!fs.blocked && !sum.worstFootings.length) html += '<p>✓ Every footing passes.</p>';
        if (tp.totalCount) {
          html += '<p><button type="button" class="a2s-btn a2s-btn-primary" data-proposal-open>Transfer proposal (' + tp.totalCount + ')</button></p>';
        } else {
          html += '<p>Transfer columns — proposed fix: none — every transfer load already has a path to the footings.</p>';
        }
        html += '</div>';

        // ---- bearing pressure (required input, no invented default) ----
        html += '<div class="a2s-card"><h2 style="margin-top:0">Bearing pressure — required</h2>' +
          (fs.blocked
            ? '<div class="a2s-error"><strong>Footing design is blocked.</strong> ' + esc(fs.blockedReason) + '</div>'
            : '<p>' + bearingBadge(bearing) + ' Allowable bearing pressure <strong>' + bearing.pressure + ' kN/m²</strong>' + (bearing.source ? ' — source: ' + esc(bearing.source.replace(/-/g, ' ')) : '') + (bearing.note ? ' (' + esc(bearing.note) + ')' : '') + '</p>') +
          '<p class="a2s-muted" style="font-size:13px">The site never invents a soil value — not even a "typical" one. Enter the allowable bearing pressure from the soil report, or mark it assumed and say so. An assumed value is flagged ASSUMED on every footing card, the report line and every export.</p>' +
          '<div class="a2s-edit-grid">' +
          '<div><label>Allowable bearing pressure (kN/m²)</label><input type="number" step="any" data-dset="bearingPressure" value="' + (s.bearingPressure == null ? '' : s.bearingPressure) + '" inputmode="decimal"><div class="a2s-std">Standard: none — the engineer enters it. Leave blank to block the footing design.</div></div>' +
          '<div><label>Source</label><select data-dset="bearingSource">' +
          '<option value=""' + (s.bearingSource === '' ? ' selected' : '') + '>— choose —</option>' +
          '<option value="soil-report"' + (s.bearingSource === 'soil-report' ? ' selected' : '') + '>Soil / site investigation report</option>' +
          '<option value="assumed"' + (s.bearingSource === 'assumed' ? ' selected' : '') + '>Assumed (no report)</option>' +
          '<option value="local-knowledge"' + (s.bearingSource === 'local-knowledge' ? ' selected' : '') + '>Local knowledge / nearby trial pits</option>' +
          '<option value="other"' + (s.bearingSource === 'other' ? ' selected' : '') + '>Other (see note)</option>' +
          '</select><div class="a2s-std">Standard: soil report. "Assumed" is flagged ASSUMED everywhere.</div></div>' +
          '<div><label>Source note (report reference, trial pit, date)</label><input type="text" data-dset="bearingSourceNote" value="' + esc(s.bearingSourceNote || '') + '" placeholder="e.g. Geotech report GT-2026-014, §4.2"><div class="a2s-std">Recorded on every footing card</div></div>' +
          '<div><label>Footing cover (mm)</label><input type="number" data-dset="footingCoverMm" value="' + s.footingCoverMm + '"><div class="a2s-std">Standard: 40 mm on blinding, 75 mm cast directly against earth (Table 3.3)</div></div>' +
          '<div><label>Maximum footing size (mm)</label><input type="number" data-dset="maxFootingSizeMm" value="' + s.maxFootingSizeMm + '"><div class="a2s-std">Standard: 4000 mm (site limit for Fix-it enlargement)</div></div>' +
          '<div><label>Maximum footing depth (mm)</label><input type="number" data-dset="maxFootingDepthMm" value="' + s.maxFootingDepthMm + '"><div class="a2s-std">Standard: 900 mm (site limit for Fix-it deepening)</div></div>' +
          '</div>' +
          '<p class="a2s-muted" style="font-size:13px">Maximum beam depth, maximum column size, link diameter, engineer name and braced live in Design settings (top of this page) — one home for them, not two.</p>' +
          (d.mustVerify || []).map(function (mv) {
            return '<div class="a2s-mustverify"><strong>Must verify:</strong> ' + esc(mv.note) + '</div>';
          }).join('') +
          '</div>';

        // ---- Phase H3 foundations: type choice + designed H3 footings ----
        var h3 = d.h3 || null;
        if (h3) {
          var h3Replaced = {};
          h3.combinedFootings.forEach(function (cf) { (cf.columns || []).forEach(function (c) { h3Replaced[c] = 'combined footing ' + cf.id; }); });
          if (h3.rafts.length) fs.footings.forEach(function (f) { h3Replaced[f.id] = 'raft RF1'; });
          h3.pileCaps.forEach(function (pc) { h3Replaced[pc.colId] = 'pile cap ' + pc.id; });
          var overlapWith = {};
          fs.overlapPairs.forEach(function (pr) { overlapWith[pr.a] = pr.b; overlapWith[pr.b] = pr.a; });
          html += '<div class="a2s-card"><h2 style="margin-top:0">Foundations (Phase H3) — footing type per column</h2>' +
            '<p class="a2s-muted" style="font-size:13px">Pad is the default. A combined footing is the answer where two pads overlap (not a fail of either pad); a raft replaces every pad; a pile cap needs the pile capacity entered below — the site never invents it. Changing a type re-runs the design.</p>' +
            '<div class="a2s-edit-grid">' +
            '<div><label>Pile capacity (kN) — required for pile caps</label><input type="number" step="any" data-dset="pileCapacityKN" value="' + (s.pileCapacityKN == null ? '' : s.pileCapacityKN) + '" inputmode="decimal"><div class="a2s-std">Standard: none — the piling engineer / load test / geotech report enters it. Leave blank to block pile-cap design.</div></div>' +
            '<div><label>Pile diameter (mm)</label><select data-dset="pileDiaMm"><option value="300"' + (s.pileDiaMm === 300 ? ' selected' : '') + '>300 mm</option><option value="450"' + (s.pileDiaMm === 450 ? ' selected' : '') + '>450 mm</option><option value="600"' + (s.pileDiaMm === 600 ? ' selected' : '') + '>600 mm</option></select><div class="a2s-std">Standard: 450 mm. Spacing 3D, centre-to-edge 1D (BS 8110 cl. 3.11.4 practice).</div></div>' +
            '<div><label>Pile capacity source</label><input type="text" data-dset="pileSource" value="' + esc(s.pileSource || '') + '" placeholder="e.g. Load test LT-2026-03"><div class="a2s-std">Recorded on every pile-cap card</div></div>' +
            '<div><label>Raft edge margin (mm)</label><input type="number" data-dset="raftEdgeMm" value="' + s.raftEdgeMm + '"><div class="a2s-std">Standard: 500 mm beyond the outer columns</div></div>' +
            '<div><label>Maximum combined-footing length (mm)</label><input type="number" data-dset="maxCombinedLengthMm" value="' + s.maxCombinedLengthMm + '"><div class="a2s-std">Standard: 8000 mm — longer is outside scope (ProtaStructure)</div></div>' +
            '</div>';
          html += '<h3>Footing type — ground-floor columns</h3><div class="a2s-edit-grid">';
          fs.footings.forEach(function (f) {
            var cur = (s.footingTypes && s.footingTypes[f.id]) || 'pad';
            var rec = 'Pad (default)';
            if (overlapWith[f.id]) rec = 'Combined recommended — this pad overlaps ' + overlapWith[f.id];
            else if (!f.pass && f.failReasons && f.failReasons.some(function (r) { return r.indexOf('bearing') !== -1; })) rec = 'Piles or raft recommended — bearing fails on the pad';
            html += '<div><label>Column ' + esc(f.id) + ' — ' + esc(rec) + '</label><select data-dset="footingType:' + esc(f.id) + '">' +
              '<option value="pad"' + (cur === 'pad' ? ' selected' : '') + '>Pad</option>' +
              '<option value="combined"' + (cur === 'combined' ? ' selected' : '') + '>Combined</option>' +
              '<option value="raft"' + (cur === 'raft' ? ' selected' : '') + '>Raft (whole building)</option>' +
              '<option value="piles"' + (cur === 'piles' ? ' selected' : '') + '>Piles (pile cap)</option></select></div>';
          });
          html += '</div>';
          function h3Card(title, rec, extra) {
            var badge = rec.pass ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' : '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>';
            var out = '<article class="a2s-member' + (rec.pass ? '' : ' a2s-member-fail') + '"><div class="a2s-member-head"><div><strong>' + esc(title) + '</strong></div><div>' + badge + ' <span class="a2s-muted">worst ratio ' + (rec.worstRatio >= 99 ? '—' : fmtNum(rec.worstRatio, 2)) + '</span></div></div><div class="a2s-member-body">';
            if (rec.blocked) out += '<div class="a2s-error"><strong>Blocked.</strong> ' + esc(rec.blockedReason || '') + '</div>';
            if (rec.outsideScope) out += '<div class="a2s-warn"><strong>Outside scope — design in ProtaStructure.</strong> ' + esc(rec.outsideScope) + '</div>';
            if (extra) out += extra;
            if (rec.failReasons && rec.failReasons.length) out += '<div class="a2s-warn"><strong>Problem:</strong> ' + rec.failReasons.map(esc).join('; ') + '</div>';
            if (rec.checks && rec.checks.length) out += checksTable(rec.checks);
            out += mustVerifyNotes((rec.mustVerify || []).map(function (mv) { return typeof mv === 'string' ? mv : mv.key; }), DS) + stepsDetails(rec.steps, AN) + '</div></article>';
            return out;
          }
          h3.combinedFootings.forEach(function (cf) {
            html += h3Card('Combined footing ' + cf.id + ' (columns ' + (cf.columns || []).join(' + ') + ')', cf,
              cf.outsideScope ? '' : '<p class="a2s-formula">' + Math.round(cf.L * 1000) + ' × ' + Math.round(cf.B * 1000) + ' × ' + cf.h + ' mm · pad weight ' + fmtNum(cf.selfWeight, 1) + ' kN · bearing ' + fmtNum(cf.bearingMax, 1) + ' kN/m² vs allowable ' + cf.bearingAllowable + ' kN/m²' + (cf.assumed ? ' (ASSUMED)' : '') + ' · bottom ' + (cf.xFlex && cf.xFlex.bars ? cf.xFlex.bars.count + 'Y' + cf.xFlex.bars.dia : '—') + ' · top ' + (cf.topFlex && cf.topFlex.bars ? cf.topFlex.bars.count + 'Y' + cf.topFlex.bars.dia + ' over ' + cf.topLengthMm + ' mm' : '—') + ' · transverse ' + (cf.yFlex && cf.yFlex.bars ? cf.yFlex.bars.dia + ' mm @ ' + cf.yFlex.bars.spacingBand + ' mm' : '—') + '</p>');
          });
          h3.combinedNoPartner.forEach(function (np) {
            html += '<div class="a2s-warn"><strong>Column ' + esc(np.colId) + ' is set to combined footing, but no other pad overlaps it.</strong> ' + esc(np.reason) + '</div>';
          });
          h3.rafts.forEach(function (rf) {
            html += h3Card('Raft RF1', rf,
              rf.outsideScope ? '' : '<p class="a2s-formula">' + Math.round(rf.L * 1000) + ' × ' + Math.round(rf.B * 1000) + ' × ' + rf.h + ' mm · self weight ' + fmtNum(rf.selfWeight, 1) + ' kN · bearing max ' + fmtNum(rf.bearingMax, 1) + ' kN/m², min ' + fmtNum(rf.bearingMin, 1) + ' kN/m² vs allowable ' + rf.bearingAllowable + ' kN/m²' + (rf.assumed ? ' (ASSUMED)' : '') + ' · rigid (conventional) strip method — the engineer must confirm the raft is rigid (see must-verify).</p>');
          });
          h3.pileCaps.forEach(function (pc) {
            html += h3Card('Pile cap ' + pc.id + ' (column ' + pc.colId + ')', pc,
              (pc.blocked || pc.outsideScope) ? '' : '<p class="a2s-formula">' + pc.nPiles + ' × ' + pc.pileDiaMm + ' mm piles · ' + Math.round(pc.L * 1000) + ' × ' + Math.round(pc.B * 1000) + ' × ' + pc.h + ' mm · cap weight ' + fmtNum(pc.selfWeight, 1) + ' kN · max pile reaction ' + fmtNum(pc.maxPileReactionSer, 1) + ' kN vs capacity ' + pc.pileCapacityKN + ' kN' + (pc.pileSource ? ' (' + esc(pc.pileSource) + ')' : '') + ' · tie steel x ' + (pc.xFlex && pc.xFlex.bars ? pc.xFlex.bars.count + 'Y' + pc.xFlex.bars.dia : '—') + ' · y ' + (pc.yFlex && pc.yFlex.bars ? pc.yFlex.bars.count + 'Y' + pc.yFlex.bars.dia : '—') + '</p>' + (pc.punchingNote ? '<p class="a2s-muted" style="font-size:13px">' + esc(pc.punchingNote) + '</p>' : ''));
          });
          if (!h3.combinedFootings.length && !h3.rafts.length && !h3.pileCaps.length && !h3.combinedNoPartner.length) {
            html += '<p>No combined footings, rafts or pile caps on this project — every column is on a pad. Choose a type above to design one.</p>';
          }
          html += '</div>';
        }

        // ---- pad footings: list, worst first, filterable ----
        if (fs.blocked) {
          html += '<div class="a2s-card"><h2 style="margin-top:0">Footings</h2><div class="a2s-error">Needs bearing pressure — enter the allowable bearing pressure above. The loads still run; the footing design is blocked, not guessed.</div></div>';
        } else {
          var sorted = fs.footings.slice().sort(function (a, b) { return (b.worstRatio || 0) - (a.worstRatio || 0); });
          var failingF = sorted.filter(function (f) { return !f.pass; });
          var passingF = sorted.filter(function (f) { return f.pass; });
          html += '<div class="a2s-card"><h2 style="margin-top:0">Pad footings (' + fs.count + ')</h2>';
          html += '<div class="a2s-filter-row" role="group" aria-label="Filter footings">' +
            '<button type="button" class="a2s-tab a2s-filter" data-filter="failed" aria-pressed="' + (state.filter === 'failed') + '">Failed (' + failingF.length + ')</button>' +
            '<button type="button" class="a2s-tab a2s-filter" data-filter="all" aria-pressed="' + (state.filter === 'all') + '">All (' + sorted.length + ')</button>' +
            '<button type="button" class="a2s-tab a2s-filter" data-filter="passing" aria-pressed="' + (state.filter === 'passing') + '">Passing (' + passingF.length + ')</button>' +
            '</div>';
          var shownF = state.filter === 'failed' ? failingF : state.filter === 'passing' ? passingF : sorted;
          if (!shownF.length) {
            html += '<p>' + (state.filter === 'failed' ? '✓ Nothing failing.' : state.filter === 'passing' ? 'No passing footings.' : 'No ground-floor columns.') + '</p>';
          }
          shownF.forEach(function (f) {
            if (h3 && h3Replaced[f.id]) {
              html += '<div class="a2s-warn"><strong>Footing ' + esc(f.id) + ' is replaced by the ' + esc(h3Replaced[f.id]) + ' above</strong> — the pad is not built and its steel is not scheduled. The pad design is still shown in the report totals for reference.</div>';
              return;
            }
            html += footingRow(f);
          });
          html += '</div>';
        }

        // ---- continue ----
        html += '<p><a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/slabs">← Back to Slabs</a> <a class="a2s-btn" href="#/app/project/' + project.id + '/frame">Frame view →</a></p>';
      }

      html += '</div>' + wbShellClose(project, 'footings', ctx);
      rootEl.innerHTML = html;

      // ---- bind ----
      bindWorkbench(rootEl, project, 'footings', ctx);
      // Stage D — viewport tabs (Footings is this tab; the plan,
      // frame and truss tabs open the same workspace on that view,
      // ground floor kept) and the footing-plan pads: a tap selects
      // the pad into the properties panel, like a list row.
      wbBindViewportTabs(rootEl, project, 'footings', ctx, 0);
      rootEl.querySelectorAll('[data-wb-footing]').forEach(function (b) {
        b.addEventListener('click', function (ev) {
          var fid = b.getAttribute('data-wb-footing');
          wbSelectMember(rootEl, project, 'footings', ctx, 'footing', 0, fid);
          // Stage 3 Item 2 — the pad tap opens the small pop-up
          // beside the pad (placed in place: this route does not
          // re-render on selection). The panel stays closed.
          var a = wbPopAnchorFor(rootEl, ev);
          wbState.memberPop = { kind: 'footing', id: fid, floorIndex: 0, ax: a.ax, ay: a.ay };
          wbShowMemberPop(rootEl, project, 'footings', ctx);
        });
      });
      // Stage 3 Item 2 — a tap on the footing plan that is NOT on
      // a pad closes the pop-up and clears the selection (the
      // plan / frame background click, for this drawing).
      var footingSheet = rootEl.querySelector('.a2s-footing-plan');
      if (footingSheet) footingSheet.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('[data-wb-footing]')) return;
        wbState.memberPop = null;
        wbState.selection = null;
        var pop = rootEl.querySelector('[data-wb-member-pop]');
        if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
        wbMemberPopEl = null;
        wbRefreshPanel(rootEl, project, 'footings', ctx);
      });
      rootEl.querySelectorAll('[data-filter]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.filter = b.getAttribute('data-filter');
          render();
        });
      });
      var dsBtn = rootEl.querySelector('[data-design-settings]');
      if (dsBtn) dsBtn.addEventListener('click', openDesignSettingsModal);
      rootEl.querySelectorAll('[data-member]').forEach(function (b) {
        b.addEventListener('click', function () {
          // Full-scan §5.1 SURFACE — a row tap opens the full
          // calculation directly; the properties panel is the
          // extra step, not the way in.
          openFootingModal(b.getAttribute('data-member') || '');
        });
      });
      rootEl.querySelectorAll('[data-fix]').forEach(function (b) {
        b.addEventListener('click', onFix);
      });
      rootEl.querySelectorAll('[data-dset]').forEach(function (el) {
        el.addEventListener('change', onDesignSettingChange);
      });
      var proposalBtn = rootEl.querySelector('[data-proposal-open]');
      if (proposalBtn) proposalBtn.addEventListener('click', openProposalModal);
      // Pending proposal modal (conditions picker "Choose per
      // point…"): open it on first paint, after the list is bound.
      if (pendingProposal) {
        pendingProposal = false;
        if (run && run.design.transferProposal.totalCount) openProposalModal();
      }
      // Stage C — pending member modal (panel's "Open full
      // calculation"): open it on first paint, after the list is bound.
      if (pendingOpenKey) {
        var ok = pendingOpenKey;
        pendingOpenKey = null;
        openFootingModal(ok);
      }
    }

    render();
  }


  /* ---------- stairs (Phase E) ---------- */
  // Side elevation of one flight with its landings, waist, steps,
  // main bottom steel, distribution steel and the top bars at the
  // waist–landing junctions. Schematic — the vertical scale is
  // compressed so the rise fits the card; every dimension is labelled.
  function stairSectionSvg(d) {
    var W = 360, H = 150, x0 = 15, yBase = 128;
    var sx = 330 / d.leffMm;
    var risePx = Math.min(78, d.riseMm * 0.045);
    var sy = risePx / d.riseMm;
    var waistPx = Math.max(6, Math.round(d.h * sx));
    var landLowPx = d.landLowMm * sx, landHighPx = d.landHighMm * sx, runPx = d.runMm * sx;
    var xLow = x0 + landLowPx, xHigh = xLow + runPx, yTop = yBase - risePx;
    var goPx = d.goingMm * sx, riPx = d.riserMm * sy;
    var out = '<svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Stair flight side elevation, ' + esc(d.id) + '" style="max-width:360px;display:block">';
    // Landings (flat slabs, same waist) or a beam support where there
    // is no landing.
    if (landLowPx > 2) out += '<rect x="' + x0.toFixed(1) + '" y="' + (yBase - waistPx) + '" width="' + landLowPx.toFixed(1) + '" height="' + waistPx + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>';
    else out += '<path d="M ' + x0 + ' ' + yBase + ' l -8 10 h 16 z" fill="#9CA3AF" stroke="#0F172A" stroke-width="1"/>';
    if (landHighPx > 2) out += '<rect x="' + xHigh.toFixed(1) + '" y="' + (yTop - waistPx) + '" width="' + landHighPx.toFixed(1) + '" height="' + waistPx + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>';
    else out += '<path d="M ' + (xHigh + landHighPx) + ' ' + yTop + ' l -8 10 h 16 z" fill="#9CA3AF" stroke="#0F172A" stroke-width="1"/>';
    // Waist band (inclined slab).
    out += '<polygon points="' + xLow.toFixed(1) + ',' + (yBase - waistPx) + ' ' + xHigh.toFixed(1) + ',' + (yTop - waistPx) + ' ' + xHigh.toFixed(1) + ',' + yTop + ' ' + xLow.toFixed(1) + ',' + yBase + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>';
    // Steps — sawtooth along the top of the waist.
    var stepPath = 'M ' + xLow.toFixed(1) + ' ' + (yBase - waistPx);
    for (var i = 0; i < d.treads; i++) stepPath += ' h ' + goPx.toFixed(1) + ' v ' + (-riPx).toFixed(1);
    out += '<path d="' + stepPath + '" fill="none" stroke="#0F172A" stroke-width="1.5"/>';
    // Distribution steel — short ticks across the waist, perpendicular
    // to the slope, at six stations along the flight.
    var len = Math.sqrt(runPx * runPx + risePx * risePx);
    var px = risePx / len, py = runPx / len;
    for (var s = 0; s < 6; s++) {
      var f = (s + 0.5) / 6;
      var tx = xLow + runPx * f, ty = (yBase - waistPx) - risePx * f;
      out += '<line x1="' + tx.toFixed(1) + '" y1="' + ty.toFixed(1) + '" x2="' + (tx + px * waistPx).toFixed(1) + '" y2="' + (ty + py * waistPx).toFixed(1) + '" stroke="#2563EB" stroke-width="1.5"/>';
    }
    // Main bottom steel — parallel to the soffit, running into the
    // landings; top bars at the waist–landing junctions.
    out += '<line x1="' + x0 + '" y1="' + (yBase - 4) + '" x2="' + (xHigh + landHighPx).toFixed(1) + '" y2="' + (yTop - 4) + '" stroke="#B91C1C" stroke-width="2"/>';
    if (landLowPx > 2) out += '<line x1="' + (xLow - 16).toFixed(1) + '" y1="' + (yBase - waistPx - 4) + '" x2="' + (xLow + 16).toFixed(1) + '" y2="' + (yBase - waistPx - 4) + '" stroke="#B91C1C" stroke-width="2"/>';
    if (landHighPx > 2) out += '<line x1="' + (xHigh - 16).toFixed(1) + '" y1="' + (yTop - waistPx - 4) + '" x2="' + (xHigh + 16).toFixed(1) + '" y2="' + (yTop - waistPx - 4) + '" stroke="#B91C1C" stroke-width="2"/>';
    // Dimension labels.
    function dimLabel(x, txt) {
      out += '<text x="' + x.toFixed(1) + '" y="145" font-size="9" fill="#0F172A" text-anchor="middle">' + esc(txt) + '</text>';
    }
    if (landLowPx > 30) dimLabel(x0 + landLowPx / 2, 'landing ' + Math.round(d.landLowMm) + ' mm');
    dimLabel(xLow + runPx / 2, 'flight ' + Math.round(d.runMm) + ' mm');
    if (landHighPx > 30) dimLabel(xHigh + landHighPx / 2, 'landing ' + Math.round(d.landHighMm) + ' mm');
    out += '<text x="8" y="' + (yBase - risePx / 2) + '" font-size="9" fill="#0F172A">R ' + d.riserMm + ' × ' + d.treads + '</text>';
    out += '</svg>';
    var cap = 'Side elevation (schematic — vertical scale compressed) · waist ' + d.h + ' mm · main ' + slabBarsLabel(d.mainBars) + ' along the flight (red line) · distribution ' + slabBarsLabel(d.distBars) + ' across (blue ticks) · top bars at the waist–landing junctions (red, short)';
    return '<div class="a2s-section">' + out + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  // Cross-section of the 1 m strip: main bars as dots along the
  // bottom (they run up the flight, into the page), distribution
  // steel as the line across the section (it runs across the flight).
  function stairWaistSvg(d) {
    var W = 200, hPx = Math.max(26, Math.round(d.h / 5));
    var coverPx = Math.max(4, Math.round((d.h - d.d - (d.mainBars ? d.mainBars.dia / 2 : 6)) / 5));
    function dots(bars, y) {
      if (!bars) return '';
      var count = Math.max(1, Math.min(8, Math.round(1000 / bars.spacing)));
      var out = '';
      for (var i = 0; i < count; i++) {
        var cx = 16 + (count === 1 ? (W - 32) / 2 : (W - 32) * i / (count - 1));
        out += '<circle cx="' + cx.toFixed(1) + '" cy="' + y + '" r="4" fill="#0F172A" stroke="#fff" stroke-width="1"/>';
      }
      return out;
    }
    var svg = '<svg width="' + W + '" height="' + (hPx + 16) + '" viewBox="0 0 ' + W + ' ' + (hPx + 16) + '" role="img" aria-label="Stair waist cross-section, 1 m strip">' +
      '<rect x="10" y="8" width="' + (W - 20) + '" height="' + hPx + '" fill="#E5E7EB" stroke="#0F172A" stroke-width="1.5"/>' +
      '<line x1="14" y1="' + (8 + hPx - coverPx - 10) + '" x2="' + (W - 14) + '" y2="' + (8 + hPx - coverPx - 10) + '" stroke="#2563EB" stroke-width="2"/>' +
      dots(d.mainBars, 8 + hPx - 8) + '</svg>';
    var cap = '1 m strip cross-section · bottom ' + slabBarsLabel(d.mainBars) + ' (' + fmtNum(d.main.AsProv, 0) + ' mm²/m, needs ' + fmtNum(d.main.AsReq, 0) + ') · distribution ' + slabBarsLabel(d.distBars) + ' across (' + fmtNum(d.distArea, 0) + ' mm²/m, needs ' + fmtNum(d.distMin, 0) + ') · ' + d.h + ' mm thick, cover ' + Math.max(0, Math.round(d.h - d.d - (d.mainBars ? d.mainBars.dia / 2 : 6))) + ' mm';
    return '<div class="a2s-section">' + svg + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  function stairCard(member, DS, AN, settings) {
    if (member.undesigned || !member.design) {
      return '<article class="a2s-member a2s-member-fail"><div class="a2s-member-head"><div><strong>' + esc(member.id) + '</strong>' +
        (member.floorName ? ' · ' + esc(member.floorName) : '') + '</div><div><span class="a2s-verdict a2s-verdict-fail">✗ UNDESIGNED</span></div></div>' +
        '<div class="a2s-member-body"><div class="a2s-warn"><strong>Not designed:</strong> ' + esc(member.reason || 'No design.') + '</div></div></article>';
    }
    var d = member.design;
    var html = '<article class="a2s-member' + (member.pass ? '' : ' a2s-member-fail') + '">' +
      '<div class="a2s-member-head"><div><strong>' + esc(member.id) + '</strong> · ' + esc(member.floorName) + ' · ' + fmtNum(d.runMm / 1000, 2) + ' × ' + fmtNum(d.widthMm / 1000, 2) + ' m · ' + d.treads + ' treads</div><div>' +
      verdictBadge(member) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + '</span></div></div>' +
      '<div class="a2s-member-body">' +
      '<p class="a2s-formula">Storey height ' + d.storeyHeightMm + ' mm · riser ' + d.riserMm + ' mm · going ' + d.goingMm + ' mm · 2R+T ' + d.twoRplusT + ' mm · effective span ' + fmtNum(d.leffM, 2) + ' m (run ' + fmtNum(d.runMm / 1000, 2) + ' m + landings ' + fmtNum(d.landMm / 1000, 2) + ' m + supports) · trial waist ' + d.trialH + ' mm · design waist ' + d.h + ' mm · n = ' + d.n + ' kN/m² · M = ' + d.M + ' kNm/m · V = ' + d.V + ' kN/m · reaction ' + d.reactionUlt + ' kN at each end</p>' +
      stairSectionSvg(d) + stairWaistSvg(d) +
      checksTable(d.checks);
    if (!member.pass) {
      html += '<div class="a2s-warn"><strong>Problem:</strong> ' + d.failReasons.map(esc).join('; ') + '</div>';
      html += fixButtons(member, DS, settings);
    }
    html += '<p class="a2s-muted" style="font-size:13px">' + esc(d.landNote || 'No landing in this strip — both ends bear on beams.') + '</p>' +
      '<p class="a2s-muted" style="font-size:13px">The landing is part of the effective span, so its steel is the same strip (the uniform flight load is carried over the flat landing, which is conservative — the landing has no steps and no slope). A landing that spans TRANSVERSE to its flight is NOT designed in this phase — must-verify. Top bars are detailed at the waist–landing junctions: the reinforcement must not straighten there and crush the concrete. The ×1.15 span/depth enhancement is NOT applied — must-verify.</p>' +
      (member.override ? '<p class="a2s-muted" style="font-size:13px">Edited by ' + esc(member.override.by || 'engineer') + '.</p>' : '') +
      stepsDetails(allSteps(d), AN) +
      '</div></article>';
    return html;
  }

  function stairRoute(rootEl, ctx) {
    injectStyle();
    var AN = A2S.analysis, DS = A2S.design;
    var project = loadProjectOrError(rootEl, ctx, 'stairs');
    if (!project) return;
    if (!AN || !DS) {
      rootEl.innerHTML = '<div class="a2s-wrap"><div class="a2s-error">Stair design is unavailable — js/analysis.js or js/design.js did not load.</div>' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p></div>';
      return;
    }
    // Piece 3 (ui-redesign-spec §3.8, Q1): the page is a list, not
    // a dump — one row per flight, worst first, passing hidden by
    // default with counts visible. Each flight opens in a modal with
    // its full traced calculation. The storey-height pre-fill stays
    // visible as a one-line status, not a settings block; the max
    // waist lives in the shared Design settings modal. Heights
    // live on the Loads page (§3.27 — the override is gone, and
    // the Phase A reconciliation card went with it).
    var state = { floor: 0, filter: 'failed' };
    var run = null, runError = '';
    // Stage C — pending member modal (properties panel's "Open
    // full calculation") and selection sync: both consumed once, on
    // the first render.
    var pendingKey = wbState.pendingMemberModal || null;
    wbState.pendingMemberModal = null;
    var pendingOpenKey = null;
    var pendingSelSync = (wbState.selection && wbState.selection.kind === 'stair') ? wbState.selection : null;

    function findStair(key) {
      // key: stair:floorIndex:id
      var parts = key.split(':');
      var fi = parseInt(parts[1], 10), id = parts.slice(2).join(':');
      if (!run) return null;
      var found = null;
      run.design.stairs.stairs.forEach(function (m) { if (m.floorIndex === fi && m.id === id) found = m; });
      return found;
    }

    function engineerName() {
      var s = designSettingsFor(project);
      return s ? (s.engineerName || '').trim() : '';
    }

    function onFix(ev, opts) {
      opts = opts || {};
      if (wbCheckerBlocksEdit(ctx)) return;
      var btn = ev.currentTarget;
      var name = engineerName();
      if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
      var member = findStair(btn.getAttribute('data-fix'));
      if (!member) { toast(ctx, 'That stair is no longer in the design.'); return; }
      var overrides = getDesignOverrides(project);
      setBusy(btn, true, 'Applying…');
      var applied;
      try {
        applied = DS.applyFixToOverrides(overrides, member, btn.getAttribute('data-fix-id'), name, designSettingsFor(project));
        if (!applied.applied) { toast(ctx, 'That fix does not apply here.'); return; }
        saveDesignOverrides(project, applied.overrides, wbFixAuditText(member, applied.applied));
      } finally {
        setBusy(btn, false);
      }
      if (applied.loadsChange) {
        // Thicken the waist: one waist per project, so the LOADS
        // setting changes — the loads re-run (self-weight changes) and
        // the loads confirmation goes stale by fingerprint.
        var ls = loadsSettings(project);
        ls.stairWaistMm = applied.loadsChange.stairWaistMm;
        saveLoadsSettings(project, ls);
        toast(ctx, applied.applied + ' — loads re-run; confirm the loads again on the Loads page.');
      } else {
        toast(ctx, applied.applied + ' — design re-run.');
      }
      render();
      if (opts.closeModal) { opts.closeModal(); openStairModal(opts.reopenKey); }
    }

    // The stair modal: the row opens the FULL card — stairCard,
    // unchanged — inside the shared bottom-sheet modal.
    function openStairModal(key) {
      var member = findStair(key);
      if (!member) { toast(ctx, 'That stair is no longer in the design.'); return; }
      var s = designSettingsFor(project);
      openA2sModal({
        title: member.id + ' — Stair flight' + (member.floorName ? ' · ' + member.floorName : ''),
        wide: true,
        bodyHTML: stairCard(member, DS, AN, s),
        actions: [{ label: 'Close', kind: 'primary' }],
        onOpen: function (sheet, close) {
          sheet.querySelectorAll('[data-fix]').forEach(function (b) {
            b.addEventListener('click', function (ev) { onFix(ev, { container: sheet, closeModal: close, reopenKey: key }); });
          });
        }
      });
    }

    // Per-storey heights: the override input is pre-filled from the
    // height of the floor shown on this page (the floor the flights
    // below rise from); the stored Stairs-page value stays null
    // unless the engineer types a different height (an explicit
    // override for every flight, flagged by the reconciliation
    // warning).
    function storeyHeightPrefill() {
      var projHmm = null, projHSource = '';
      try {
        var lsH = loadsSettings(project);
        if (lsH && AN && AN.storeyHeightInfo) {
          var hInfo = AN.storeyHeightInfo(lsH, project.storeys[state.floor] || {}, state.floor);
          projHmm = hInfo.height * 1000;
          projHSource = hInfo.source === 'per-floor' ? 'per-floor height' : (hInfo.source === 'project' ? 'project height' : (hInfo.source === 'floor' ? 'floor height in the project data' : '3.0 m default'));
        } else if (lsH && typeof lsH.storeyHeightM === 'number' && isFinite(lsH.storeyHeightM)) { projHmm = lsH.storeyHeightM * 1000; projHSource = 'project height'; }
      } catch (e) { projHmm = null; }
      var s = designSettingsFor(project);
      return { shown: (s.storeyHeightMm != null ? s.storeyHeightMm : projHmm), projHmm: projHmm, projHSource: projHSource };
    }

    // Design settings (shared modal) + the stairs-only field:
    // the max waist. The storey-height override is gone (§3.27)
    // — Loads owns heights; the one-line status above still shows
    // which height each flight was designed to.
    function openDesignSettings() {
      var s = designSettingsFor(project);
      designSettingsModal(project, ctx, {
        design: run ? run.design : null,
        isBeams: false,
        rerender: render,
        extraHTML:
          '<div class="a2s-field"><label for="a2s-ds-maxwaist">Maximum stair waist (mm)</label><input id="a2s-ds-maxwaist" type="number" data-dset="maxStairWaistMm" value="' + s.maxStairWaistMm + '"><div class="a2s-std">Standard: 400 mm (site limit for Fix-it thickening — one waist for all stairs)</div></div>',
        extraRead: function (sheet, next) {
          function readNum(key) {
            var el = sheet.querySelector('[data-dset="' + key + '"]');
            if (!el) return undefined;
            return el.value === '' ? null : parseFloat(el.value);
          }
          var mw = readNum('maxStairWaistMm');
          if (mw !== undefined) next.maxStairWaistMm = mw;
        }
      });
    }

    function stairRow(m) {
      if (m.undesigned || !m.design) {
        return '<button type="button" class="a2s-member-row a2s-member-row-fail" data-member="stair:' + m.floorIndex + ':' + esc(m.id) + '">' +
          '<span class="a2s-member-row-id">' + esc(m.id) + (m.floorName ? ' · ' + esc(m.floorName) : '') + '</span>' +
          '<span class="a2s-member-row-sub">not designed</span>' +
          '<span><span class="a2s-verdict a2s-verdict-fail">✗ UNDESIGNED</span></span>' +
          '<span class="a2s-member-row-why">' + esc(m.reason || 'No design.') + '</span>' +
          '</button>';
      }
      var d = m.design;
      var why = '';
      if (!m.pass && d.failReasons && d.failReasons.length) why = d.failReasons[0];
      else {
        var worst = null;
        (d.checks || []).forEach(function (c) { if (!worst || (c.ratio || 0) > (worst.ratio || 0)) worst = c; });
        if (worst) why = worst.label + ' — ratio ' + (worst.ratio >= 99 ? '—' : fmtNum(worst.ratio, 2));
      }
      return '<button type="button" class="a2s-member-row' + (m.pass ? '' : ' a2s-member-row-fail') + '" data-member="stair:' + m.floorIndex + ':' + esc(m.id) + '">' +
        '<span class="a2s-member-row-id">' + esc(m.id) + ' · ' + esc(m.floorName) + '</span>' +
        '<span class="a2s-member-row-sub">riser ' + d.riserMm + ' mm · going ' + d.goingMm + ' mm · ' + fmtNum(d.runMm / 1000, 2) + ' × ' + fmtNum(d.widthMm / 1000, 2) + ' m · ' + d.treads + ' treads</span>' +
        '<span>' + verdictBadge(m) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    function floorTabs() {
      return '<div class="a2s-tabs a2s-storey-tabs" role="tablist" aria-label="Storeys">' +
        project.storeys.map(function (f, i) {
          return '<button type="button" class="a2s-tab" role="tab" aria-selected="' + (i === state.floor) + '" data-design-floor="' + i + '"' + (i === state.floor ? ' aria-current="page"' : '') + '>' + esc(f.name || floorName(i)) + '</button>';
        }).join('') + '</div>';
    }

    function render() {
      try { run = computeDesignFor(project); runError = ''; } catch (e) { run = null; runError = e.message; }
      // Stage C — pending member modal / selection sync (see
      // above): land on the stair's floor and set the filter so its
      // row is visible.
      if ((pendingKey || pendingSelSync) && run) {
        var pkKey = pendingKey || (pendingSelSync.kind + ':' + pendingSelSync.floorIndex + ':' + pendingSelSync.id);
        var pkStair = findStair(pkKey);
        if (pkStair) {
          state.floor = pkStair.floorIndex;
          state.filter = pkStair.pass ? 'all' : 'failed';
          if (pendingKey) pendingOpenKey = pendingKey;
        }
        pendingKey = null; pendingSelSync = null;
      }
      var s = designSettingsFor(project);
      var pre = storeyHeightPrefill();
      var stairsHeightShown = pre.shown;
      var html = wbShellOpen(project, 'stairs', ctx, { layouts: run ? run.layouts : null }) +
        wbMobileChecksStripHTML(project) +
        '<div class="a2s-page-head"><h1>' + esc(project.name) + ' — Stairs</h1>' +
        '<button type="button" class="a2s-btn" data-design-settings>Design settings</button></div>' +
        '<p class="a2s-muted" style="font-size:13px">Phase E: every stair flight designed to BS 8110 §3.10 as a simply supported one-way slab strip, 1 m wide — effective span = flight run + landing(s) + support breadth/2 at each beam end; waist trial from span/d = 20 (Table 3.9); loads per m² of horizontal area (waist × √(R²+T²)/T + steps 0.5·R·24 + finishes + imposed ' + (run ? run.loads.settings.stairUse === 'shared-stair' ? '3.0' : '1.5' : '3.0') + ' kN/m², BS 6399-1 Table 1); M = wl²/8, V = wl/2; flexure K/z/As, shear Table 3.8, deflection Table 3.9/3.10. Design stress 0.87·fy = ' + (0.87 * (run && run.loads.settings.fy || 460)) + ' N/mm² (BS 8110 Amendment 3, γm = 1.15).</p>' +
        (runError ? '<div class="a2s-error">Could not run the design: ' + esc(runError) + '</div>' : '');

      if (run) {
        var d = run.design, sum = d.summary, sr = d.stairs;
        var conf = (project.analysis && project.analysis.confirmation) || null;
        var confState = conf ? AN.isConfirmationStale(run.loads, conf) : { confirmed: false, stale: false };
        function storeyHeightText() {
          if (sr.storeyHeightOverrideMm != null) return sr.storeyHeightOverrideMm + ' mm override (Stairs page — every flight)';
          var parts = (sr.storeyHeightMmByFloor || []).map(function (h, i) {
            return esc((project.storeys[i] && project.storeys[i].name) || floorName(i)) + ' ' + h + ' mm';
          });
          return (parts.length ? parts.join(' · ') : (sr.storeyHeightMm + ' mm')) + ' (entered by the engineer)';
        }
        if (confState.stale) {
          html += '<div class="a2s-warn"><strong>Loads changed since they were confirmed.</strong> The stair waist changed, so the self-weight changed — confirm the loads again on the <a href="#/app/project/' + project.id + '/loads">Loads page</a>.</div>';
        }
        // ---- one-line summary + worst 3 (spec §3.8) ----
        // The storey-height pre-fill stays visible as a one-line
        // status here, not a settings block.
        html += '<div class="a2s-card"><p class="a2s-summary-line">' + (sr.blocked ? 'Stairs: Blocked — needs storey height' : 'Stairs: ' + sr.passCount + ' of ' + sr.designedCount + ' flights pass — ' + (sr.designedCount - sr.passCount) + ' fail') + '</p>' +
          '<dl class="a2s-kv">' +
          (sr.blocked
            ? ''
            : '<div><dt>Waist</dt><dd>' + sr.waistMm + ' mm — one thickness for the whole project · <a href="#/app/project/' + project.id + '/loads">change on the Loads page</a></dd></div>' +
              '<div><dt>Storey height</dt><dd>' + storeyHeightText() + '</dd></div>' +
              '<div><dt>Undesigned</dt><dd>' + sr.undesignedCount + ' flight(s) with missing geometry — listed below, never guessed</dd></div>') +
          '</dl>' +
          '<p class="a2s-muted" style="font-size:13px">Storey height ' + (stairsHeightShown == null ? 'not entered' : stairsHeightShown + ' mm') + ' — pre-filled from the height of the floor shown on this page' + (pre.projHmm != null ? ' (' + pre.projHmm + ' mm, ' + pre.projHSource + ')' : '') + '. The site never invents a storey height — the drawing is 2D plans, so the floor-to-floor height cannot be read from it.</p>';
        if (!sr.blocked && sum.worstStairs && sum.worstStairs.length) {
          html += '<div>' + sum.worstStairs.slice(0, 3).map(function (w) {
            return '<button type="button" class="a2s-worst-row" data-member="stair:' + w.floorIndex + ':' + esc(w.id) + '"><strong>' + esc(w.id) + '</strong> (floor ' + w.floorIndex + ', ratio ' + (w.ratio >= 99 ? '—' : fmtNum(w.ratio, 2)) + ') — ' + w.reasons.map(esc).join('; ') + '</button>';
          }).join('') + '</div>';
        }
        if (!sr.blocked && !sum.worstStairs.length && !sr.undesignedCount) html += '<p>✓ Every stair passes.</p>';
        html += '</div>';

        // ---- stair flights per floor, worst first, filterable ----
        if (sr.blocked) {
          html += '<div class="a2s-card"><h2 style="margin-top:0">Stairs</h2><div class="a2s-error">Needs storey height — enter the floor-to-floor height on the <a href="#/app/project/' + project.id + '/loads">Loads page</a>. The loads still run; the stair design is blocked, not guessed.</div></div>';
        } else {
          var floorStairs = sr.stairs.filter(function (m) { return m.floorIndex === state.floor; });
          var designed = floorStairs.filter(function (m) { return !m.undesigned; });
          designed.sort(function (a, b) { return (b.design.worstRatio || 0) - (a.design.worstRatio || 0); });
          var failing = designed.filter(function (m) { return !m.pass; });
          var passing = designed.filter(function (m) { return m.pass; });
          var und = floorStairs.filter(function (m) { return m.undesigned; });
          var pf = sum.perFloor[state.floor] || { stairs: 0, stairsPass: 0 };
          html += '<div class="a2s-card"><h2 style="margin-top:0">' + esc(project.storeys[state.floor].name || floorName(state.floor)) + ' — ' + pf.stairsPass + ' of ' + pf.stairs + ' flights pass</h2>' + floorTabs();
          html += '<div class="a2s-filter-row" role="group" aria-label="Filter stairs">' +
            '<button type="button" class="a2s-tab a2s-filter" data-filter="failed" aria-pressed="' + (state.filter === 'failed') + '">Failed (' + (failing.length + und.length) + ')</button>' +
            '<button type="button" class="a2s-tab a2s-filter" data-filter="all" aria-pressed="' + (state.filter === 'all') + '">All (' + floorStairs.length + ')</button>' +
            '<button type="button" class="a2s-tab a2s-filter" data-filter="passing" aria-pressed="' + (state.filter === 'passing') + '">Passing (' + passing.length + ')</button>' +
            '</div>';
          var shown = state.filter === 'failed' ? failing.concat(und) : state.filter === 'passing' ? passing : designed.concat(und);
          if (!shown.length) {
            html += '<p>' + (state.filter === 'failed' ? '✓ Nothing failing on this floor.' : state.filter === 'passing' ? 'No passing flights on this floor.' : 'No stair flights on this floor.') + '</p>';
          }
          shown.forEach(function (m) { html += stairRow(m); });
          html += '</div>';
        }

        // ---- continue ----
        html += '<p><a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/footings">← Back to Footings</a></p>';
      }

      html += '</div>' + wbShellClose(project, 'stairs', ctx);
      rootEl.innerHTML = html;

      // ---- bind ----
      bindWorkbench(rootEl, project, 'stairs', ctx);
      rootEl.querySelectorAll('[data-design-floor]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.floor = parseInt(b.getAttribute('data-design-floor'), 10);
          render();
        });
      });
      rootEl.querySelectorAll('[data-filter]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.filter = b.getAttribute('data-filter');
          render();
        });
      });
      rootEl.querySelectorAll('[data-member]').forEach(function (b) {
        b.addEventListener('click', function () {
          // Full-scan §5.1 SURFACE — a row tap opens the full
          // calculation directly; the properties panel is the
          // extra step, not the way in.
          openStairModal(b.getAttribute('data-member') || '');
        });
      });
      var dsBtn = rootEl.querySelector('[data-design-settings]');
      if (dsBtn) dsBtn.addEventListener('click', openDesignSettings);
      // Stage C — pending member modal (panel's "Open full
      // calculation"): open it on first paint, after the list is bound.
      if (pendingOpenKey) {
        var ok = pendingOpenKey;
        pendingOpenKey = null;
        openStairModal(ok);
      }
    }

    render();
  }


  /* ---------- roof (Phase F) ---------- */
  // Truss elevation: members drawn to scale along the span, joints
  // numbered, supports shown (pin at the left wall plate, roller at
  // the right), every member labelled with its force and
  // TENSION/COMPRESSION in words — never colour alone. Forces shown
  // are the medium-term (dead + imposed) case; each member card
  // lists all four cases.
  // Stage D — the elevation is the Roof Truss viewport: with
  // opts.selectable, every member is tappable (data-roof-member)
  // and opens in the properties panel; failing members draw red,
  // the selected one blue, always with words as well.
  function roofTrussSvg(roof, opts) {
    opts = opts || {};
    var g = roof.trusses[0].geometry;
    var W = 360, H = 190, x0 = 25, x1 = 335, yBase = 150;
    var sx = (x1 - x0) / g.spanM;
    var sy = Math.min(sx, 85 / Math.max(0.5, g.riseM));
    function px(x) { return x0 + x * sx; }
    function py(y) { return yBase - y * sy; }
    var failIds = {};
    (opts.failIds || []).forEach(function (id) { failIds[id] = true; });
    var out = '<svg width="100%" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Timber truss elevation, ' + esc(roof.trussType) + ' truss, span ' + g.spanM + ' metres" style="max-width:360px;display:block" class="a2s-truss-svg">';
    // Wall plates under the eaves.
    out += '<line x1="' + (px(0) - 14) + '" y1="' + yBase + '" x2="' + (px(0) + 14) + '" y2="' + yBase + '" stroke="#0F172A" stroke-width="3"/>';
    out += '<line x1="' + (px(g.spanM) - 14) + '" y1="' + yBase + '" x2="' + (px(g.spanM) + 14) + '" y2="' + yBase + '" stroke="#0F172A" stroke-width="3"/>';
    // Members.
    g.members.forEach(function (m) {
      var a = g.joints.filter(function (j) { return j.id === m.from; })[0];
      var b = g.joints.filter(function (j) { return j.id === m.to; })[0];
      var w = m.role === 'web' ? 1.5 : 2.5;
      var stroke = failIds[m.id] ? '#93000B' : (opts.selectedId === m.id ? '#2563EB' : '#0F172A');
      var attr = opts.selectable ? ' data-roof-member="' + esc(m.id) + '"' : '';
      var line = '<line x1="' + px(a.x).toFixed(1) + '" y1="' + py(a.y).toFixed(1) + '" x2="' + px(b.x).toFixed(1) + '" y2="' + py(b.y).toFixed(1) + '" stroke="' + stroke + '" stroke-width="' + w + '"' + attr + '/>';
      if (opts.selectable) {
        // A wide transparent hit line over the member, so a finger
        // can tap a 1.5px web member on a phone.
        line += '<line x1="' + px(a.x).toFixed(1) + '" y1="' + py(a.y).toFixed(1) + '" x2="' + px(b.x).toFixed(1) + '" y2="' + py(b.y).toFixed(1) + '" stroke="transparent" stroke-width="14"' + attr + '/>';
      }
      out += line;
    });
    // Supports: pin triangle at A, roller at B.
    out += '<path d="M ' + (px(0) - 9) + ' ' + (yBase + 2) + ' L ' + px(0) + ' ' + (yBase - 8) + ' L ' + (px(0) + 9) + ' ' + (yBase + 2) + ' Z" fill="#9CA3AF" stroke="#0F172A" stroke-width="1"/>';
    out += '<path d="M ' + (px(g.spanM) - 9) + ' ' + (yBase + 2) + ' L ' + px(g.spanM) + ' ' + (yBase - 8) + ' L ' + (px(g.spanM) + 9) + ' ' + (yBase + 2) + ' Z" fill="#E5E7EB" stroke="#0F172A" stroke-width="1"/>';
    out += '<circle cx="' + (px(g.spanM) - 5) + '" cy="' + (yBase + 6) + '" r="2.5" fill="none" stroke="#0F172A" stroke-width="1"/><circle cx="' + (px(g.spanM) + 5) + '" cy="' + (yBase + 6) + '" r="2.5" fill="none" stroke="#0F172A" stroke-width="1"/>';
    // Joints.
    g.joints.forEach(function (j) {
      out += '<circle cx="' + px(j.x).toFixed(1) + '" cy="' + py(j.y).toFixed(1) + '" r="3" fill="#fff" stroke="#0F172A" stroke-width="1.5"/>';
      out += '<text x="' + (px(j.x) + 5).toFixed(1) + '" y="' + (py(j.y) - 5).toFixed(1) + '" font-size="9" fill="#0F172A">' + esc(j.id) + '</text>';
    });
    // Member labels: force + TENSION/COMPRESSION in words, at the
    // midpoint, offset perpendicular (alternating sides so Fink
    // labels do not collide).
    var memberById = {};
    roof.members.forEach(function (m) { memberById[m.id] = m; });
    g.members.forEach(function (m, i) {
      var a = g.joints.filter(function (j) { return j.id === m.from; })[0];
      var b = g.joints.filter(function (j) { return j.id === m.to; })[0];
      var mx = (px(a.x) + px(b.x)) / 2, my = (py(a.y) + py(b.y)) / 2;
      var dx = px(b.x) - px(a.x), dy = py(b.y) - py(a.y);
      var len = Math.hypot(dx, dy) || 1;
      var side = (i % 2 === 0 ? 1 : -1);
      var ox = -dy / len * 11 * side, oy = dx / len * 11 * side;
      var rec = memberById[m.id];
      var f = rec ? rec.forces.medium : 0;
      var word = Math.abs(f) < 0.05 ? 'ZERO FORCE' : (f < 0 ? 'COMPRESSION' : 'TENSION');
      var txt = m.id + ' ' + fmtNum(Math.abs(f), 1) + ' kN ' + word;
      out += '<text x="' + (mx + ox).toFixed(1) + '" y="' + (my + oy).toFixed(1) + '" font-size="7.5" fill="#0F172A" text-anchor="middle">' + esc(txt) + '</text>';
    });
    out += '<text x="' + ((x0 + x1) / 2).toFixed(1) + '" y="178" font-size="9" fill="#0F172A" text-anchor="middle">span ' + g.spanM + ' m · rise ' + g.riseM + ' m · pitch ' + g.pitchDeg + '° · ' + roof.trussCount + ' trusses at ' + roof.actualSpacingMm + ' mm centres</text>';
    out += '<text x="' + px(0).toFixed(1) + '" y="' + (yBase + 20) + '" font-size="8" fill="#0F172A" text-anchor="middle">pin</text>';
    out += '<text x="' + px(g.spanM).toFixed(1) + '" y="' + (yBase + 20) + '" font-size="8" fill="#0F172A" text-anchor="middle">roller</text>';
    out += '</svg>';
    var cap = 'Truss elevation (to scale along the span) · pin support at the left wall plate, roller at the right · forces are the medium-term (dead + imposed) case — each member card lists all four cases · member sizes are in the cards below';
    return '<div class="a2s-section">' + out + '<div class="a2s-section-cap">' + esc(cap) + '</div></div>';
  }

  function roofForceWords(f) {
    if (Math.abs(f) < 0.05) return fmtNum(0, 1) + ' kN (zero force)';
    return fmtNum(Math.abs(f), 1) + ' kN ' + (f < 0 ? 'COMPRESSION' : 'TENSION');
  }

  function roofMemberCard(member, DS, AN, settings) {
    var d = member.design;
    var roleWord = member.role === 'top' ? 'Top chord' : (member.role === 'bottom' ? 'Bottom chord (ceiling tie)' : 'Web member');
    var html = '<article class="a2s-member' + (member.pass ? '' : ' a2s-member-fail') + '">' +
      '<div class="a2s-member-head"><div><strong>' + esc(member.id) + '</strong> · ' + roleWord + ' · ' + member.bMm + '×' + member.hMm + ' mm ' + esc(member.gradeKey) + ' · ' + fmtNum(member.lengthM, 2) + ' m long' +
      (member.override ? ' · <span class="a2s-muted">edited by ' + esc(member.override.by || 'engineer') + '</span>' : '') + '</div>' +
      '<div>' + verdictBadge(member) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + '</span></div></div>' +
      '<div class="a2s-member-body">' +
      '<p class="a2s-formula">Member forces (pin-jointed truss analysis — joint equilibrium): long ' + roofForceWords(member.forces.long) + ' · medium ' + roofForceWords(member.forces.medium) + ' · short ' + roofForceWords(member.forces.short) + (member.forces['very-short'] != null ? ' · very-short ' + roofForceWords(member.forces['very-short']) : ' · very-short case blocked (no wind speed)') + ' · governing: ' + esc(d.worstLabel || '—') + ' in the ' + esc(d.worstCase || '—') + ' case</p>' +
      checksTable(d.checks);
    if (!member.pass) {
      html += '<div class="a2s-warn"><strong>Problem:</strong> ' + d.failReasons.map(esc).join('; ') + '</div>';
      html += fixButtons(member, DS, settings);
    }
    html += (member.override ? '<p class="a2s-muted" style="font-size:13px">Edited by ' + esc(member.override.by || 'engineer') + '.</p>' : '') +
      stepsDetails(member.steps, AN) +
      '</div></article>';
    return html;
  }

  // Stage C: the purlin's raw checks (one row per load case) as a
  // checksTable-shaped array — shared by the purlin card and the
  // properties panel, so both show the same table.
  function roofPurlinChecks(p) {
    var checks = [];
    (p.checks || []).forEach(function (c) {
      checks.push({ label: 'Bending (' + c.caseKey + ' case)', demand: c.sigmaM, capacity: c.sigmaMAdm, ratio: c.sigmaMAdm > 0 ? c.sigmaM / c.sigmaMAdm : 99, result: c.sigmaM <= c.sigmaMAdm ? 'pass' : 'fail', clause: 'BS 5268-2 cl. 2.10.6 (K7 depth; K8 = 1.0 — purlins are at panel spacing, over 610 mm)' });
      checks.push({ label: 'Shear (' + c.caseKey + ' case)', demand: c.tau, capacity: c.tauAdm, ratio: c.tauAdm > 0 ? c.tau / c.tauAdm : 99, result: c.tau <= c.tauAdm ? 'pass' : 'fail', clause: 'BS 5268-2 Table 8 (shear)' });
      checks.push({ label: 'Deflection (' + c.caseKey + ' case)', demand: c.defl, capacity: c.deflAdm, ratio: c.deflAdm > 0 ? c.defl / c.deflAdm : 99, result: c.defl <= c.deflAdm ? 'pass' : 'fail', clause: 'BS 5268-2 cl. 2.10.7 (0.003 × span)' });
    });
    if (p.bearingRatio != null) {
      checks.push({ label: 'Bearing on the top chord', demand: p.bearingSigma, capacity: p.bearingAdm, ratio: p.bearingRatio, result: p.bearingRatio <= 1 ? 'pass' : 'fail', clause: 'BS 5268-2 Table 8 (compression perpendicular, wane permitted)' });
    }
    return checks;
  }

  function roofPurlinCard(p, DS, AN, settings) {
    var checks = roofPurlinChecks(p);
    var html = '<article class="a2s-member' + (p.pass ? '' : ' a2s-member-fail') + '">' +
      '<div class="a2s-member-head"><div><strong>Purlin at joint ' + esc(p.atJoint) + '</strong> · ' + p.bMm + '×' + p.hMm + ' mm · spans ' + fmtNum(p.spanM, 2) + ' m between trusses · tributary slope ' + fmtNum(p.tribSlopeM, 2) + ' m' +
      (p.override ? ' · <span class="a2s-muted">edited by ' + esc(p.override.by || 'engineer') + '</span>' : '') + '</div>' +
      '<div>' + verdictBadge(p) + ' <span class="a2s-muted">worst ratio ' + (p.worstRatio >= 99 ? '—' : fmtNum(p.worstRatio, 2)) + '</span></div></div>' +
      '<div class="a2s-member-body">' +
      '<p class="a2s-formula">Simply supported beam between trusses · load ' + fmtNum(p.wMedKNm, 3) + ' kN/m (medium case: covering + imposed on the tributary slope width + self-weight) · reaction ' + fmtNum(p.bearingReactionKN || 0, 2) + ' kN at each end</p>' +
      checksTable(checks);
    if (!p.pass) {
      html += '<div class="a2s-warn"><strong>Problem:</strong> ' + esc(p.failReason || 'Purlin fails — see the checks above.') + '</div>';
      html += fixButtons(p, DS, settings);
    }
    if (p.upliftKN != null) {
      html += '<p class="a2s-muted" style="font-size:13px">Wind uplift on this purlin: ' + fmtNum(p.upliftKN, 2) + ' kN per truss bay (suction less dead load, very-short case) — the fixing to the top chord must resist it. The site sizes the purlin; it does not design the fixing.</p>';
    }
    html += '</div></article>';
    return html;
  }

  function roofRoute(rootEl, ctx) {
    injectStyle();
    var AN = A2S.analysis, DS = A2S.design;
    var project = loadProjectOrError(rootEl, ctx, 'roof');
    if (!project) return;
    if (!AN || !DS) {
      rootEl.innerHTML = '<div class="a2s-wrap"><div class="a2s-error">Roof design is unavailable — js/analysis.js or js/design.js did not load.</div>' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p></div>';
      return;
    }
    // Piece 3 (ui-redesign-spec §3.8, Q1): the truss diagram stays
    // on the page — it is the working view — but the members are
    // rows now, not cards: one row per truss member / purlin / roof
    // slab, worst first, passing hidden by default with counts
    // visible. Each row opens in a modal with its full traced
    // calculation. Roof settings live in a modal (the same Apply /
    // Cancel + engineer-name gate pattern as Design settings).
    var state = { filter: 'failed' };
    var run = null, runError = '';
    // Stage C — pending member modal (properties panel's "Open
    // full calculation") and selection sync: both consumed once, on
    // the first render.
    var pendingKey = wbState.pendingMemberModal || null;
    wbState.pendingMemberModal = null;
    var pendingOpenKey = null;
    var pendingSelSync = (wbState.selection && (wbState.selection.kind === 'roof-member' || wbState.selection.kind === 'roof-purlin' || wbState.selection.kind === 'roof-slab')) ? wbState.selection : null;

    function engineerName() {
      var s = designSettingsFor(project);
      return s ? (s.engineerName || '').trim() : '';
    }

    function findRoofMember(key) {
      // key: kind:floorIndex:id — roof-member, roof-purlin, or roof (T1)
      var parts = key.split(':');
      var kind = parts[0], fi = parseInt(parts[1], 10), id = parts.slice(2).join(':');
      if (!run) return null;
      var roof = run.design.roof;
      if (kind === 'roof-member') {
        var found = null;
        (roof.members || []).forEach(function (m) { if (m.floorIndex === fi && m.id === id) found = m; });
        return found;
      }
      if (kind === 'roof-purlin') {
        // Purlins carry no floorIndex in the design output (the
        // route assigns it later in render, after the pending-key
        // handling) — match on id only; purlin ids are unique.
        var foundP = null;
        (roof.purlins || []).forEach(function (p) { if (p.id === id) foundP = p; });
        return foundP;
      }
      if (kind === 'roof') {
        return { kind: 'roof', id: 'T1', floorIndex: fi, buildup: roof.buildup };
      }
      if (kind === 'roof-slab') {
        var foundS = null;
        (roof.slabs || []).forEach(function (m) { if (m.floorIndex === fi && m.id === id) foundS = m; });
        return foundS;
      }
      return null;
    }

    function onFix(ev, opts) {
      opts = opts || {};
      if (wbCheckerBlocksEdit(ctx)) return;
      var btn = ev.currentTarget;
      var name = engineerName();
      if (!name) { toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.'); return; }
      var member = findRoofMember(btn.getAttribute('data-fix'));
      if (!member) { toast(ctx, 'That roof member is no longer in the design.'); return; }
      var overrides = getDesignOverrides(project);
      setBusy(btn, true, 'Applying…');
      var applied;
      try {
        applied = DS.applyFixToOverrides(overrides, member, btn.getAttribute('data-fix-id'), name, designSettingsFor(project));
        if (!applied.applied) { toast(ctx, 'That fix does not apply here.'); return; }
        saveDesignOverrides(project, applied.overrides, wbFixAuditText(member, applied.applied));
      } finally {
        setBusy(btn, false);
      }
      var msg = applied.applied + ' — design re-run.';
      if (applied.loadsChange) {
        var ls = loadsSettings(project);
        if (applied.loadsChange.roofDeadBuildUp != null) {
          ls.roof = ls.roof || {};
          ls.roof.deadBuildUp = applied.loadsChange.roofDeadBuildUp;
          msg = applied.applied + ' — loads re-run; confirm the loads again on the Loads page.';
        }
        if (applied.loadsChange.slabThicknessMm != null) {
          ls.slabThicknessMm = applied.loadsChange.slabThicknessMm;
          msg = applied.applied + ' — loads re-run; confirm the loads again on the Loads page.';
        }
        saveLoadsSettings(project, ls);
      }
      if (applied.designChange) {
        var s2 = designSettingsFor(project);
        Object.keys(applied.designChange).forEach(function (k) { s2[k] = applied.designChange[k]; });
        saveDesignSettings(project, s2);
        msg = applied.applied + ' — design re-run.';
      }
      toast(ctx, msg);
      render();
      if (opts.closeModal) { opts.closeModal(); openRoofModal(opts.reopenKey); }
    }

    // The roof member modal: the row opens the FULL card —
    // roofMemberCard / roofPurlinCard / slabCard, unchanged — inside
    // the shared bottom-sheet modal.
    function openRoofModal(key) {
      var member = findRoofMember(key);
      if (!member) { toast(ctx, 'That roof member is no longer in the design.'); return; }
      var s = designSettingsFor(project);
      var title = '', bodyHTML = '';
      if (member.kind === 'roof-member') {
        title = member.id + ' — Truss member';
        bodyHTML = roofMemberCard(member, DS, AN, s);
      } else if (member.kind === 'roof-purlin') {
        title = 'Purlin at joint ' + member.atJoint;
        bodyHTML = roofPurlinCard(member, DS, AN, s);
      } else if (member.kind === 'roof-slab') {
        title = member.id + ' — Roof slab' + (member.roomName ? ' · ' + member.roomName : '');
        bodyHTML = slabCard(member, DS, AN, s);
      } else {
        return;
      }
      openA2sModal({
        title: title,
        wide: true,
        bodyHTML: bodyHTML,
        actions: [{ label: 'Close', kind: 'primary' }],
        onOpen: function (sheet, close) {
          sheet.querySelectorAll('[data-fix]').forEach(function (b) {
            b.addEventListener('click', function (ev) { onFix(ev, { container: sheet, closeModal: close, reopenKey: key }); });
          });
        }
      });
    }

    // Roof settings modal (spec §3.8, R4): opening never re-runs
    // anything; Apply saves once and re-runs once; Cancel leaves
    // the design untouched. The wind speed is a Phase A (loads)
    // setting — shown here read-only with a link, never edited.
    // The slab build-up is a loads setting too, saved on Apply.
    function openRoofSettingsModal() {
      var s = designSettingsFor(project);
      var d = run ? run.design : null;
      var ls = run ? run.loads.settings : loadsSettings(project);
      var wind = ls.wind || {};
      var roof = d ? d.roof : null;
      var covOptions = Object.keys(DS.TIMBER_COVERINGS).map(function (k) {
        var c = DS.TIMBER_COVERINGS[k];
        return [k, c.label + ' — ' + c.weight + ' kN/m²' + (c.origin === 'UK' ? ' (UK reference)' : '')];
      });
      var bodyHTML =
        '<p class="a2s-muted" style="font-size:13px">Every setting is editable. The standard sits beside it; a deviation is flagged by name and always allowed. Switching timber / slab re-runs the roof; the report is marked stale until re-confirmed (see the Report page).</p>' +
        '<div class="a2s-edit-grid">' +
        '<div><label>Roof type</label><select data-dset="roofType"><option value="timber"' + (s.roofType === 'timber' ? ' selected' : '') + '>Timber truss (default)</option><option value="slab"' + (s.roofType === 'slab' ? ' selected' : '') + '>Concrete slab (flat roof)</option></select><div class="a2s-std">Standard: timber truss. Only the chosen option is designed and shown.</div></div>' +
        '<div><label>Pitch (degrees) — required</label><input type="number" data-dset="pitchDeg" value="' + (s.pitchDeg == null ? '' : s.pitchDeg) + '" inputmode="decimal"><div class="a2s-std">Standard: 15–45° (BS 5268-3). No default — blank blocks the timber roof.' + (s.pitchDeg != null && (s.pitchDeg < 15 || s.pitchDeg > 45) ? ' <strong>Pitch ' + s.pitchDeg + '° is outside 15–45° — flagged, still allowed.</strong>' : '') + '</div></div>' +
        '<div><label>Truss spacing (mm)</label><input type="number" data-dset="roofSpacingMm" value="' + s.roofSpacingMm + '"><div class="a2s-std">Standard: 600 mm centres (BS 5268-3); 400 mm for heavy coverings. The count is floor(length/spacing)+1; the actual spacing is shown above.</div></div>' +
        '<div><label>Covering</label><select data-dset="coveringKey">' + covOptions.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === s.coveringKey ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select><div class="a2s-std">Standard: long-span aluminium 0.55 mm, 0.019 kN/m² (Nigerian-typical, verified). UK tile/slate weights are UK references — never a Nigerian default.</div></div>' +
        '<div><label>Covering weight override (kN/m² of slope) — blank = use the option above</label><input type="number" step="any" data-dset="coveringWeightOverride" value="' + (s.coveringWeightOverride == null ? '' : s.coveringWeightOverride) + '" inputmode="decimal"><div class="a2s-std">Standard: none — the engineer enters their own figure with its source.</div></div>' +
        '<div><label>Override source</label><input type="text" data-dset="coveringWeightSource" value="' + esc(s.coveringWeightSource || '') + '" placeholder="e.g. supplier datasheet"><div class="a2s-std">Recorded with the override figure.</div></div>' +
        '<div><label>Timber grade</label><select data-dset="timberGrade"><option value="TR26"' + (s.timberGrade === 'TR26' ? ' selected' : '') + '>TR26 — trussed-rafter grade (default)</option><option value="C24"' + (s.timberGrade === 'C24' ? ' selected' : '') + '>C24</option><option value="C16"' + (s.timberGrade === 'C16' ? ' selected' : '') + '>C16</option></select><div class="a2s-std">Standard: TR26 (BS 5268-3). Grade stresses: BS 5268-2 Table 8.</div></div>' +
        '<div><label>Service class</label><select data-dset="serviceClass"><option value="1"' + (s.serviceClass === 1 ? ' selected' : '') + '>1 — dry, heated interior</option><option value="2"' + (s.serviceClass === 2 ? ' selected' : '') + '>2 — covered, unheated (default)</option><option value="3"' + (s.serviceClass === 3 ? ' selected' : '') + '>3 — exposed to weather (stresses reduced, Table 16)</option></select><div class="a2s-std">Standard: class 2. Class 3 reduces the grade stresses (K2, Table 16).</div></div>' +
        '<div><label>Eaves overhang (mm)</label><input type="number" data-dset="roofOverhangMm" value="' + s.roofOverhangMm + '"><div class="a2s-std">Standard: 0 mm — the overhang strip loads the eave joint and the rafter cantilever is checked as bending.</div></div>' +
        '<div><label>Wall plate width (mm)</label><input type="number" data-dset="wallPlateWidthMm" value="' + s.wallPlateWidthMm + '"><div class="a2s-std">Standard: 100 mm bearing width at the wall plate.</div></div>' +
        '<div><label>Ceiling load on the tie (kN/m² on plan)</label><input type="number" step="any" data-dset="ceilingLoad" value="' + s.ceilingLoad + '" inputmode="decimal"><div class="a2s-std">Standard: 0.25 kN/m² (IEM 7 m standard truss — ceiling + services).</div></div>' +
        '<div><label>Engineer name (recorded on every change)</label><input type="text" data-dset="engineerName" value="' + esc(s.engineerName || '') + '" placeholder="e.g. B. K. Ayomide"><div class="a2s-std">Required before any Fix-it or edit</div></div>' +
        '</div>' +
        '<h3>Wind — shared with the Phase A wind setting</h3>' +
        (wind.speedMs
          ? '<p>Wind speed <strong>' + wind.speedMs + ' m/s</strong> (source: ' + esc(wind.source || 'not stated') + ') — one value, shown here and on the <a href="#/app/project/' + project.id + '/loads">Loads page</a>. ' + esc((roof && roof.windNote) || '') + '</p>'
          : '<div class="a2s-warn"><strong>No wind speed entered.</strong> The very-short-term wind case is BLOCKED — gravity cases still run. Enter the wind speed on the <a href="#/app/project/' + project.id + '/loads">Loads page</a>; the site never invents one.</div>') +
        (roof && roof.type === 'slab'
          ? '<h3>Concrete slab — build-up (loads setting)</h3>' +
            '<div class="a2s-edit-grid"><div><label>Roof dead build-up (kN/m²) — required, no default</label><input type="number" step="any" data-set="roof.deadBuildUp" value="' + (ls.roof && ls.roof.deadBuildUp != null ? ls.roof.deadBuildUp : '') + '" inputmode="decimal"><div class="a2s-std">Standard: none — enter the build-up. The 4.6 kN/m² flagship figure is a test input, never a default.</div></div></div>'
          : '') +
        (d && d.mustVerify ? d.mustVerify.filter(function (mv) { return mv.key === 'bs5268Withdrawn' || mv.key === 'trussJoints'; }).map(function (mv) {
          return '<div class="a2s-mustverify"><strong>Must verify:</strong> ' + esc(mv.note) + '</div>';
        }).join('') : '');
      openA2sModal({
        title: 'Roof settings',
        wide: true,
        bodyHTML: bodyHTML,
        actions: [
          { label: 'Cancel' },
          { label: 'Apply', kind: 'primary', close: false }
        ],
        onOpen: function (sheet, close) {
          var applyBtn = sheet.querySelector('[data-modal-act="1"]');
          if (applyBtn) applyBtn.addEventListener('click', function () {
            if (applyBtn._a2sBusy) return;
            function readVal(key) {
              var el = sheet.querySelector('[data-dset="' + key + '"]');
              if (!el) return undefined;
              if (el.type === 'checkbox') return el.checked;
              if (key === 'serviceClass') return parseInt(el.value, 10);
              if (el.type === 'number') return el.value === '' ? null : parseFloat(el.value);
              return el.value;
            }
            var next = clone(s);
            ['roofType', 'pitchDeg', 'roofSpacingMm', 'coveringKey', 'coveringWeightOverride', 'coveringWeightSource', 'timberGrade', 'serviceClass', 'roofOverhangMm', 'wallPlateWidthMm', 'ceilingLoad', 'engineerName'].forEach(function (k) {
              var v = readVal(k);
              if (v !== undefined) next[k] = v;
            });
            if (!(next.engineerName || '').trim()) {
              toast(ctx, 'Enter your name in Design settings first — every change is recorded with the engineer\u2019s name.');
              return;
            }
            setBusy(applyBtn, true, 'Applying…');
            try {
              saveDesignSettings(project, next);
              var buildEl = sheet.querySelector('[data-set="roof.deadBuildUp"]');
              if (buildEl) {
                var ls2 = loadsSettings(project);
                ls2.roof = ls2.roof || {};
                ls2.roof.deadBuildUp = buildEl.value === '' ? null : parseFloat(buildEl.value);
                saveLoadsSettings(project, ls2);
              }
            } finally {
              setBusy(applyBtn, false);
            }
            render();
            close();
          });
        }
      });
    }

    function worstCheckText(member) {
      var d = member.design;
      if (!d) return '';
      if (!member.pass && d.failReasons && d.failReasons.length) return d.failReasons[0];
      var worst = null;
      (d.checks || []).forEach(function (c) { if (!worst || (c.ratio || 0) > (worst.ratio || 0)) worst = c; });
      if (worst) return worst.label + ' — ratio ' + (worst.ratio >= 99 ? '—' : fmtNum(worst.ratio, 2));
      return '';
    }

    function roofMemberRow(m) {
      var roleWord = m.role === 'top' ? 'Top chord' : (m.role === 'bottom' ? 'Bottom chord (ceiling tie)' : 'Web member');
      var why = worstCheckText(m);
      return '<button type="button" class="a2s-member-row' + (m.pass ? '' : ' a2s-member-row-fail') + '" data-member="roof-member:' + m.floorIndex + ':' + esc(m.id) + '">' +
        '<span class="a2s-member-row-id">' + esc(m.id) + (m.override ? ' · edited by ' + esc(m.override.by || 'engineer') : '') + '</span>' +
        '<span class="a2s-member-row-sub">' + roleWord + ' · ' + m.bMm + '×' + m.hMm + ' mm ' + esc(m.gradeKey) + ' · ' + fmtNum(m.lengthM, 2) + ' m long</span>' +
        '<span>' + verdictBadge(m) + ' <span class="a2s-muted">worst ratio ' + (m.design.worstRatio >= 99 ? '—' : fmtNum(m.design.worstRatio, 2)) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    function roofPurlinRow(p) {
      var why = worstCheckText(p);
      return '<button type="button" class="a2s-member-row' + (p.pass ? '' : ' a2s-member-row-fail') + '" data-member="roof-purlin:' + p.floorIndex + ':' + esc(p.id) + '">' +
        '<span class="a2s-member-row-id">Purlin at joint ' + esc(p.atJoint) + (p.override ? ' · edited by ' + esc(p.override.by || 'engineer') : '') + '</span>' +
        '<span class="a2s-member-row-sub">' + p.bMm + '×' + p.hMm + ' mm · spans ' + fmtNum(p.spanM, 2) + ' m between trusses · tributary slope ' + fmtNum(p.tribSlopeM, 2) + ' m</span>' +
        '<span>' + verdictBadge(p) + ' <span class="a2s-muted">worst ratio ' + (p.worstRatio >= 99 ? '—' : fmtNum(p.worstRatio, 2)) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    function roofSlabRow(m) {
      if (m.groundBearing) {
        return '<button type="button" class="a2s-member-row" data-member="roof-slab:' + m.floorIndex + ':' + esc(m.id) + '">' +
          '<span class="a2s-member-row-id">' + esc(m.id) + (m.roomName ? ' · ' + esc(m.roomName) : '') + '</span>' +
          '<span class="a2s-member-row-sub">ground-bearing panel</span>' +
          '<span><span class="a2s-verdict a2s-verdict-nogeo">GROUND-BEARING</span></span>' +
          '<span class="a2s-member-row-why">' + esc(m.reason || '') + '</span>' +
          '</button>';
      }
      if (m.undesigned || !m.design) {
        return '<button type="button" class="a2s-member-row a2s-member-row-fail" data-member="roof-slab:' + m.floorIndex + ':' + esc(m.id) + '">' +
          '<span class="a2s-member-row-id">' + esc(m.id) + (m.roomName ? ' · ' + esc(m.roomName) : '') + '</span>' +
          '<span class="a2s-member-row-sub">not designed</span>' +
          '<span><span class="a2s-verdict a2s-verdict-fail">✗ UNDESIGNED</span></span>' +
          '<span class="a2s-member-row-why">' + esc(m.reason || 'No design.') + '</span>' +
          '</button>';
      }
      var d = m.design;
      var why = worstCheckText(m);
      return '<button type="button" class="a2s-member-row' + (m.pass ? '' : ' a2s-member-row-fail') + '" data-member="roof-slab:' + m.floorIndex + ':' + esc(m.id) + '">' +
        '<span class="a2s-member-row-id">' + esc(m.id) + (m.roomName ? ' · ' + esc(m.roomName) : '') + '</span>' +
        '<span class="a2s-member-row-sub">' + esc(d.type) + ' · ' + fmtNum(d.lx, 2) + ' × ' + fmtNum(d.ly, 2) + ' m · ' + d.h + ' mm</span>' +
        '<span>' + verdictBadge(m) + ' <span class="a2s-muted">worst ratio ' + (d.worstRatio >= 99 ? '—' : fmtNum(d.worstRatio, 2)) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    function filterRowHTML(counts) {
      return '<div class="a2s-filter-row" role="group" aria-label="Filter roof members">' +
        '<button type="button" class="a2s-tab a2s-filter" data-filter="failed" aria-pressed="' + (state.filter === 'failed') + '">Failed (' + counts.failed + ')</button>' +
        '<button type="button" class="a2s-tab a2s-filter" data-filter="all" aria-pressed="' + (state.filter === 'all') + '">All (' + counts.all + ')</button>' +
        '<button type="button" class="a2s-tab a2s-filter" data-filter="passing" aria-pressed="' + (state.filter === 'passing') + '">Passing (' + counts.passing + ')</button>' +
        '</div>';
    }

    function render() {
      try { run = computeDesignFor(project); runError = ''; } catch (e) { run = null; runError = e.message; }
      // Stage C — pending member modal / selection sync (see
      // above): set the filter so the roof member's row is visible
      // (ground-bearing / undesigned roof slabs only show under
      // "All", so they land on All).
      if ((pendingKey || pendingSelSync) && run) {
        var pkKey = pendingKey || (pendingSelSync.kind + ':' + pendingSelSync.floorIndex + ':' + pendingSelSync.id);
        var pkRoof = findRoofMember(pkKey);
        if (pkRoof) {
          state.filter = (pkRoof.pass === false && !pkRoof.groundBearing && !pkRoof.undesigned) ? 'failed' : 'all';
          if (pendingKey) pendingOpenKey = pendingKey;
        }
        pendingKey = null; pendingSelSync = null;
      }
      var s = designSettingsFor(project);
      // Drawing tabs (31 Dec): the Roof Truss drawing opens (or
      // activates) its tab — the route is the single sync point.
      wbOpenWsTab('roof');
      var html = wbShellOpen(project, 'roof', ctx, { layouts: run ? run.layouts : null }) +
        wbMobileChecksStripHTML(project) +
        '<div class="a2s-page-head"><h1>' + esc(project.name) + ' — Roof</h1>' +
        '<button type="button" class="a2s-btn" data-roof-settings>Roof settings</button></div>' +
        '<div class="a2s-warn"><strong>BS 5268-2:2002 and BS 5268-3:2006 were WITHDRAWN in 2009/2010 and replaced by BS EN 1995-1-1 (Eurocode 5).</strong> This roof is designed to BS 5268-2 because Nigerian practice still uses it — it is NOT the current code. Truss joints (punched metal plates, nail plates, gussets) are NOT designed here: they are fabricator-designed per BS 5268-3. The site sizes members only; the truss designer details the joints, the bracing diagram and the fixings.</div>' +
        '<p class="a2s-muted" style="font-size:13px">Phase F: the truss span is derived from the top-floor drawn walls (wall-plate to wall-plate); the pitch is the engineer\u2019s required input (standard range 15–45°); member forces come from a real pin-jointed truss analysis (joint equilibrium — never coefficients); members are checked to BS 5268-2 (tension, compression with buckling K12, bending between panel points, combined axial + bending, bearing at the wall plate, truss deflection 0.003 × span). Purlins sit at the panel points and span between trusses. The concrete-slab option is the Phase C slab design on the roof plan.</p>' +
        (runError ? '<div class="a2s-error">Could not run the design: ' + esc(runError) + '</div>' : '');

      if (run) {
        var d = run.design, sum = d.summary, roof = d.roof;
        var ls = run.loads.settings;
        var wind = ls.wind || {};
        var topIdx = project.storeys.length - 1;
        (roof.purlins || []).forEach(function (p) { p.floorIndex = topIdx; });
        var conf = (project.analysis && project.analysis.confirmation) || null;
        var confState = conf ? AN.isConfirmationStale(run.loads, conf) : { confirmed: false, stale: false };
        if (confState.stale) {
          html += '<div class="a2s-warn"><strong>Loads changed since they were confirmed.</strong> A roof setting changed the loads (build-up or slab thickness) — confirm the loads again on the <a href="#/app/project/' + project.id + '/loads">Loads page</a>.</div>';
        }
        // ---- summary ----
        html += '<div class="a2s-card"><h2 style="margin-top:0">Summary</h2><dl class="a2s-kv">';
        if (roof.type === 'slab') {
          html += '<div><dt>Roof type</dt><dd>Concrete slab (flat roof)</dd></div>' +
            (roof.blocked
              ? '<div><dt>Roof slabs</dt><dd>Blocked — needs build-up (see below)</dd></div>'
              : '<div><dt>Roof slabs</dt><dd>' + roof.passCount + ' of ' + roof.designedCount + ' pass · n = ' + roof.nSlab + ' kN/m² (build-up ' + roof.buildUp + ' + imposed ' + roof.imposed + ')</dd></div>');
        } else {
          html += '<div><dt>Roof type</dt><dd>Timber truss — ' + esc(roof.trussType || 'not chosen') + '</dd></div>' +
            (roof.blocked
              ? '<div><dt>Trusses</dt><dd>Blocked — ' + esc(roof.blockedReason) + '</dd></div>'
              : '<div><dt>Trusses</dt><dd>' + roof.trussCount + ' trusses at ' + roof.actualSpacingMm + ' mm centres · ' + roof.passCount + ' of ' + roof.members.length + ' members pass · purlins ' + roof.purlinPassCount + ' of ' + roof.purlins.length + ' pass</dd></div>' +
                '<div><dt>Span</dt><dd>' + roof.spanM + ' m wall-plate to wall-plate · roof length ' + roof.lengthM + ' m · pitch ' + roof.pitchDeg + '° · rise ' + (roof.trusses[0] ? roof.trusses[0].geometry.riseM : '—') + ' m</dd></div>' +
                '<div><dt>Covering</dt><dd>' + esc(roof.coveringLabel) + ' · ' + roof.coveringWeight + ' kN/m² of slope' + (roof.coveringOrigin === 'UK' ? ' (UK reference — not a Nigerian default)' : '') + ' · source: ' + esc(roof.coveringWeightSource) + '</dd></div>' +
                '<div><dt>Timber</dt><dd>' + esc(roof.gradeKey) + ' · service class ' + roof.serviceClass + ' · K8 load-sharing ' + roof.k8 + (roof.k8 < 1.1 ? ' (actual spacing ' + roof.actualSpacingMm + ' mm is over 610 mm, so the 1.10 factor does not apply)' : ' (≥4 trusses at ≤610 mm centres)') + '</dd></div>' +
                '<div><dt>Bearing at the wall plate</dt><dd>' + fmtNum(roof.bearing.sigmaPerp, 2) + ' vs ' + fmtNum(roof.bearing.sigmaPerpAdm, 2) + ' N/mm² (ratio ' + fmtNum(roof.bearing.ratio, 2) + ' — ' + (roof.bearing.pass ? 'PASS' : 'FAIL') + ') · reaction ' + fmtNum(roof.bearing.reactionKN, 2) + ' kN (' + esc(roof.bearing.caseKey) + ' case) · no-wane value ' + fmtNum(roof.bearing.sigmaPerpNoWane, 2) + ' N/mm² (applies only where wane is specifically prohibited at bearings)</dd></div>' +
                '<div><dt>Truss deflection</dt><dd>' + fmtNum(roof.deflection.valueMm, 2) + ' mm vs limit ' + fmtNum(roof.deflection.limitMm, 2) + ' mm (ratio ' + fmtNum(roof.deflection.ratio, 2) + ' — ' + (roof.deflection.pass ? 'PASS' : 'FAIL') + ') · ' + esc(roof.deflection.note) + '</dd></div>' +
                '<div><dt>Computed dead build-up</dt><dd>' + roof.buildup.total + ' kN/m² on plan (covering ' + roof.buildup.coveringPlan + ' + purlins ' + roof.buildup.purlinPlan + ' + truss self-weight ' + roof.buildup.timberPlan + ' + ceiling ' + roof.buildup.ceiling + ')</dd></div>');
        }
        html += '</dl>';
        if (roof.flagged && roof.flagReason) html += '<div class="a2s-warn"><strong>Stepped outline — confirm the eaves.</strong> ' + esc(roof.flagReason) + '</div>';
        if (!roof.blocked && roof.type === 'timber' && sum.worstRoof && sum.worstRoof.length) {
          html += '<h3>Worst truss members</h3><div>' + sum.worstRoof.slice(0, 3).map(function (w) {
            return '<button type="button" class="a2s-worst-row" data-member="roof-member:' + w.floorIndex + ':' + esc(w.id) + '"><strong>' + esc(w.id) + '</strong> (ratio ' + (w.ratio >= 99 ? '—' : fmtNum(w.ratio, 2)) + ') — ' + w.reasons.map(esc).join('; ') + '</button>';
          }).join('') + '</div>';
        }
        if (!roof.blocked && roof.type === 'timber' && !sum.worstRoof.length) html += '<p>✓ Every truss member and purlin passes.</p>';
        if (!roof.blocked && roof.type === 'timber') {
          html += '<p class="a2s-muted" style="font-size:13px">' + esc(roof.reconciliationNote) + '</p>' +
            '<p><button type="button" class="a2s-btn" data-fix="roof:' + topIdx + ':T1" data-fix-id="apply-buildup">Apply the computed build-up (' + roof.buildup.total + ' kN/m²) to the loads</button></p>' +
            '<p class="a2s-muted" style="font-size:13px">' + esc(roof.bracingNote) + '</p>' +
            '<p class="a2s-muted" style="font-size:13px">' + esc(roof.holdingDownNote) + '</p>';
        }
        html += '</div>';

        // ---- one filter row at the top (§3.27) ----
        // The three section-level rows are gone: this single row
        // filters whichever section is shown — roof slabs, or
        // truss members + purlins combined for timber.
        if (!roof.blocked) {
          var topCounts;
          if (roof.type === 'slab') {
            var dSlabs = (roof.slabs || []).filter(function (m) { return !m.groundBearing && !m.undesigned; });
            var rSlabs = (roof.slabs || []).filter(function (m) { return m.groundBearing || m.undesigned; });
            topCounts = { failed: dSlabs.filter(function (m) { return !m.pass; }).length + rSlabs.filter(function (m) { return m.undesigned; }).length, all: (roof.slabs || []).length, passing: dSlabs.filter(function (m) { return m.pass; }).length };
          } else {
            var allRoofMembers = (roof.members || []).concat(roof.purlins || []);
            topCounts = { failed: allRoofMembers.filter(function (m) { return !m.pass; }).length, all: allRoofMembers.length, passing: allRoofMembers.filter(function (m) { return m.pass; }).length };
          }
          html += filterRowHTML(topCounts);
        }

        // ---- roof content ----
        if (roof.blocked) {
          html += '<div class="a2s-card"><h2 style="margin-top:0">Roof</h2><div class="a2s-error"><strong>Roof design is blocked.</strong> ' + esc(roof.blockedReason) + '</div><p>Enter the missing input in Roof settings above — the loads still run; the roof is blocked, not guessed.</p></div>';
        } else if (roof.type === 'slab') {
          html += '<div class="a2s-card"><h2 style="margin-top:0">Roof slabs — concrete slab option</h2>' +
            '<p class="a2s-muted" style="font-size:13px">Phase C slab design on the roof plan (Tables 3.13/3.14) with the roof loads: n = 1.4 × (' + run.loads.settings.slabThicknessMm + ' mm × 24 + build-up ' + roof.buildUp + ') + 1.6 × ' + roof.imposed + ' = ' + roof.nSlab + ' kN/m². Imposed ' + roof.imposed + ' kN/m² (' + (ls.roof && ls.roof.access ? 'with access' : 'no access') + ', BS 6399-1 Table 1).</p>';
          var designedSlabs = (roof.slabs || []).filter(function (m) { return !m.groundBearing && !m.undesigned; });
          designedSlabs.sort(function (a, b) { return (b.design.worstRatio || 0) - (a.design.worstRatio || 0); });
          var restSlabs = (roof.slabs || []).filter(function (m) { return m.groundBearing || m.undesigned; });
          if (!roof.slabs.length) html += '<p>No roof panels on the top floor.</p>';
          var shownSlabs = state.filter === 'failed' ? designedSlabs.filter(function (m) { return !m.pass; }).concat(restSlabs.filter(function (m) { return m.undesigned; })) : state.filter === 'passing' ? designedSlabs.filter(function (m) { return m.pass; }) : designedSlabs.concat(restSlabs);
          if (roof.slabs.length && !shownSlabs.length) html += '<p>' + (state.filter === 'failed' ? '✓ Nothing failing.' : 'No passing roof slabs.') + '</p>';
          shownSlabs.forEach(function (m) { html += roofSlabRow(m); });
          html += '</div>';
        } else {
          // Stage D — the Roof Truss viewport: a truss picker (the
          // engine holds ONE member set, so every truss is identical
          // — the picker says so plainly and never invents a
          // different truss) above the elevation, and the elevation
          // itself is tappable: a member opens in the panel.
          var pickedTruss = wbState.roofTruss || 'T1';
          var trussIds = [];
          for (var ti = 1; ti <= (roof.trussCount || 1); ti++) trussIds.push('T' + ti);
          if (trussIds.indexOf(pickedTruss) === -1) pickedTruss = 'T1';
          var failMemberIds = (roof.members || []).filter(function (m) { return !m.pass; }).map(function (m) { return m.id; });
          var selMemberId = (wbState.selection && wbState.selection.kind === 'roof-member') ? wbState.selection.id : null;
          // Stitch worksheet discipline: the truss elevation sits
          // in the grid-paper worksheet (top row, inset sheet, no
          // controls on the drawing); the member list below is page
          // content that scrolls under it.
          html += '<div class="a2s-ws a2s-ws-standalone cad-grid-bg' + (wbState.wsTopHidden ? ' a2s-ws-top-hidden' : '') + '">' +
            wbWorksheetTopRowHTML('roof', project, run.layouts, project.storeys.length - 1) +
            '<div class="a2s-ws-body"><div class="a2s-ws-sheet"><div class="a2s-ws-sheet-card"><h2 style="margin-top:0">Truss ' + esc(pickedTruss) + ' — ' + esc(roof.trussType) + ' truss (one member set, ' + roof.trussCount + ' trusses)</h2>' +
            '<p class="a2s-muted" style="font-size:13px">One member set — all ' + roof.trussCount + ' trusses are identical, so the elevation below shows the selected truss with the same members and forces. Tap a member on the elevation to inspect it in the properties panel.</p>' +
            roofTrussSvg(roof, { selectable: true, selectedId: selMemberId, failIds: failMemberIds }) +
            '</div></div>' +
            // Stage 3 Item 2 — the member click pop-up, anchored
            // beside the clicked truss member.
            wbMemberPopHTML(project) + '</div>' +
            // Drawing tabs (31 Dec): the tab bar is the bottom edge
            // of the worksheet, just above the command line.
            wbWsTabsHTML() +
            '</div>';
          html += '<div class="a2s-card">';
          var members = roof.members.slice().sort(function (a, b) { return (b.worstRatio || 0) - (a.worstRatio || 0); });
          var shownMembers = state.filter === 'failed' ? members.filter(function (m) { return !m.pass; }) : state.filter === 'passing' ? members.filter(function (m) { return m.pass; }) : members;
          if (!shownMembers.length) html += '<p>' + (state.filter === 'failed' ? '✓ Nothing failing.' : 'No passing truss members.') + '</p>';
          shownMembers.forEach(function (m) { html += roofMemberRow(m); });
          html += '</div>';
          if (roof.purlins.length) {
            html += '<div class="a2s-card"><h2 style="margin-top:0">Purlins — at the panel points, spanning between trusses</h2>' +
              '<p class="a2s-muted" style="font-size:13px">Purlins sit at the panel points (not at the eaves — the eaves sit on the wall plate) and span the truss spacing as simply supported beams. K8 = 1.0 for purlins: they are at panel spacing (over 610 mm), so the load-sharing factor does not apply.</p>';
            var shownPurlins = state.filter === 'failed' ? roof.purlins.filter(function (p) { return !p.pass; }) : state.filter === 'passing' ? roof.purlins.filter(function (p) { return p.pass; }) : roof.purlins;
            if (!shownPurlins.length) html += '<p>' + (state.filter === 'failed' ? '✓ Nothing failing.' : 'No passing purlins.') + '</p>';
            shownPurlins.forEach(function (p) { html += roofPurlinRow(p); });
            html += '</div>';
          }
          // Reactions per case.
          html += '<div class="a2s-card"><h2 style="margin-top:0">Reactions at the wall plates (per truss, kN)</h2><dl class="a2s-kv">' +
            Object.keys(roof.reactionsByCase || {}).map(function (ck) {
              var r = roof.reactionsByCase[ck];
              return '<div><dt>' + esc(ck) + '</dt><dd>left ' + fmtNum(r.ryLeft, 2) + ' kN up · right ' + fmtNum(r.ryRight, 2) + ' kN up' + (Math.abs(r.rx) > 0.01 ? ' · horizontal ' + fmtNum(r.rx, 2) + ' kN' : '') + '</dd></div>';
            }).join('') + '</dl>' +
            '<p class="a2s-muted" style="font-size:13px">' + esc(roof.holdingDownNote) + '</p></div>';
        }

        html += '<p><a class="a2s-btn" href="#/app/project/' + project.id + '/stairs">← Back to Stairs</a> <a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/report">Continue to Report →</a></p>';
      }

      html += '</div>' + wbShellClose(project, 'roof', ctx);
      rootEl.innerHTML = html;

      bindWorkbench(rootEl, project, 'roof', ctx);
      // Stage D — viewport tabs (Roof Truss is this tab; the plan,
      // frame and footings tabs open the same workspace on that
      // view, top floor kept), and the elevation itself: a tap on
      // a member selects it into the panel. (The truss picker
      // moved to the ribbon View tab.)
      wbBindViewportTabs(rootEl, project, 'roof', ctx, project.storeys.length - 1);
      rootEl.querySelectorAll('[data-roof-member]').forEach(function (b) {
        b.addEventListener('click', function (ev) {
          var mid = b.getAttribute('data-roof-member');
          var fi = project.storeys.length - 1;
          if (run && run.design.roof) {
            (run.design.roof.members || []).forEach(function (m) { if (m.id === mid) fi = m.floorIndex; });
          }
          wbSelectMember(rootEl, project, 'roof', ctx, 'roof-member', fi, mid);
          // Stage 3 Item 2 — the member tap opens the small
          // pop-up beside the member (placed in place: this route
          // does not re-render on selection). The panel stays closed.
          var a = wbPopAnchorFor(rootEl, ev);
          wbState.memberPop = { kind: 'roof-member', id: mid, floorIndex: fi, ax: a.ax, ay: a.ay };
          wbShowMemberPop(rootEl, project, 'roof', ctx);
        });
      });
      // Stage 3 Item 2 — a tap on the truss elevation that is NOT
      // on a member closes the pop-up and clears the selection.
      var trussSvg = rootEl.querySelector('.a2s-truss-svg');
      if (trussSvg) trussSvg.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('[data-roof-member]')) return;
        wbState.memberPop = null;
        wbState.selection = null;
        var pop = rootEl.querySelector('[data-wb-member-pop]');
        if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
        wbMemberPopEl = null;
        wbRefreshPanel(rootEl, project, 'roof', ctx);
      });
      rootEl.querySelectorAll('[data-fix]').forEach(function (b) {
        b.addEventListener('click', onFix);
      });
      rootEl.querySelectorAll('[data-filter]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.filter = b.getAttribute('data-filter');
          render();
        });
      });
      rootEl.querySelectorAll('[data-member]').forEach(function (b) {
        b.addEventListener('click', function () {
          // Full-scan §5.1 SURFACE — a row tap opens the full
          // calculation directly; the properties panel is the
          // extra step, not the way in.
          openRoofModal(b.getAttribute('data-member') || '');
        });
      });
      var rsBtn = rootEl.querySelector('[data-roof-settings]');
      if (rsBtn) rsBtn.addEventListener('click', openRoofSettingsModal);
      // Stage C — pending member modal (panel's "Open full
      // calculation"): open it on first paint, after the list is bound.
      if (pendingOpenKey) {
        var ok = pendingOpenKey;
        pendingOpenKey = null;
        openRoofModal(ok);
      }
    }

    render();
  }


  /* ---------- Lateral (Phase H3) ---------- */
  // Shear walls + wind/lateral analysis + the seismic note.
  // Walls are ENGINEER-designated: the engineer ticks the walls on
  // the plan that act as shear walls — ordinary walls are never
  // treated as shear walls. Wind uses the project's entered wind
  // speed (Phase A) and the site factor Sb entered here; neither is
  // ever invented, so a missing value blocks the check with the
  // reason, it does not guess.
  function lateralRoute(rootEl, ctx) {
    injectStyle();
    var AN = A2S.analysis, DS = A2S.design;
    var project = loadProjectOrError(rootEl, ctx, 'lateral');
    if (!project) return;
    if (!AN || !DS) {
      rootEl.innerHTML = '<div class="a2s-wrap"><div class="a2s-error">Lateral analysis is unavailable — js/analysis.js or js/design.js did not load.</div>' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p></div>';
      return;
    }
    // Piece 3 (ui-redesign-spec §3.8): the 101 shear-wall
    // checkboxes leave the page. Designation happens in a
    // "Designate shear walls" modal with a search box — ticking a
    // wall there saves it at once and the modal list refreshes in
    // place; the page re-renders when the modal closes. Wind inputs
    // stay as a compact card (they are required inputs). Results
    // stay as a summary card; each shear wall opens in a modal.
    var run = null, runError = '';
    // Stage C — pending member modal (properties panel's "Open full
    // calculation"): consumed once, on the first render. (No
    // selection sync: every shear-wall row is always shown.)
    var pendingKey = wbState.pendingMemberModal || null;
    wbState.pendingMemberModal = null;
    var pendingOpenKey = null;

    function getShearWalls() {
      return (project.analysis && project.analysis.shearWalls) || [];
    }
    function saveShearWalls(walls) {
      project.analysis = project.analysis || {};
      project.analysis.shearWalls = walls;
      saveProject(project);
    }
    function wallId(fi, wi) { return 'WALL-' + fi + '-' + wi; }
    function findWall(fi, wi) {
      var found = null;
      getShearWalls().forEach(function (w) { if (w.floorIndex === fi && w.wallIndex === wi) found = w; });
      return found;
    }

    function onDesignSettingChange(ev) {
      var el = ev.target;
      if (wbCheckerBlocksEdit(ctx)) return;
      var key = el.getAttribute('data-dset');
      if (!key) return;
      var st = designSettingsFor(project);
      var val;
      if (el.type === 'checkbox') val = el.checked;
      else if (el.type === 'number') val = el.value === '' ? null : parseFloat(el.value);
      else val = el.value;
      st[key] = val;
      saveDesignSettings(project, st);
      render();
    }

    function onWallToggle(ev, opts) {
      opts = opts || {};
      var el = ev.currentTarget;
      var parts = el.getAttribute('data-wall').split(':');
      var fi = parseInt(parts[0], 10), wi = parseInt(parts[1], 10);
      var walls = getShearWalls();
      var existing = findWall(fi, wi);
      if (el.checked && !existing) {
        var src = (project.storeys[fi] && project.storeys[fi].walls && project.storeys[fi].walls[wi]) || null;
        if (!src) { toast(ctx, 'That wall is no longer on the plan.'); return; }
        walls.push({ id: wallId(fi, wi), floorIndex: fi, wallIndex: wi, x1: src.x1, y1: src.y1, x2: src.x2, y2: src.y2, thicknessMm: 225, axialKN: 0 });
        saveShearWalls(walls);
        toast(ctx, wallId(fi, wi) + ' designated as a shear wall — lateral design re-run.');
      } else if (!el.checked && existing) {
        saveShearWalls(walls.filter(function (w) { return !(w.floorIndex === fi && w.wallIndex === wi); }));
        toast(ctx, wallId(fi, wi) + ' is no longer a shear wall.');
      }
      if (opts.after) opts.after();
      if (!opts.silent) render();
    }

    function onWallInput(ev, opts) {
      opts = opts || {};
      var el = ev.target;
      var parts = el.getAttribute('data-wall-field').split(':');
      var fi = parseInt(parts[0], 10), wi = parseInt(parts[1], 10), field = parts[2];
      var walls = getShearWalls();
      var w = null;
      walls.forEach(function (ww) { if (ww.floorIndex === fi && ww.wallIndex === wi) w = ww; });
      if (!w) return;
      var v = el.value === '' ? null : parseFloat(el.value);
      if (field === 'thicknessMm') w.thicknessMm = (v != null && !isNaN(v)) ? Math.max(100, Math.round(v)) : 225;
      if (field === 'axialKN') w.axialKN = (v != null && !isNaN(v)) ? v : 0;
      saveShearWalls(walls);
      if (!opts.silent) render();
    }

    // The designation modal: every wall on the plan, searchable,
    // with a checkbox each; a ticked wall shows its thickness and
    // axial-load inputs in place. Toggles save at once; the list
    // refreshes in place and the page re-renders on close.
    function openDesignateModal() {
      var walls = [];
      (project.storeys || []).forEach(function (floor, fi) {
        (floor.walls || []).forEach(function (w, wi) {
          var lenM = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
          var along = Math.abs(w.y2 - w.y1) < 0.01 ? 'along x' : 'along y';
          walls.push({ fi: fi, wi: wi, id: wallId(fi, wi), floorName: floor.name || floorName(fi), lenM: lenM, along: along, x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 });
        });
      });
      // Worker 3 follow-up, 1 Jan 2027 (E2): the wall endpoints
      // below are measured from each floor's plan origin (A/1).
      // Computed once here — computeLayouts is the same layout the
      // plan draws (state.layouts is the editor closure's copy and
      // is not in scope in this modal).
      var desLayouts = [];
      try { desLayouts = computeLayouts(project); } catch (e) { desLayouts = []; }
      function rowHTML(w) {
        var des = findWall(w.fi, w.wi);
        var searchText = (w.id + ' ' + w.floorName + ' ' + fmtNum(w.lenM, 2) + ' ' + w.along).toLowerCase();
        return '<div data-search="' + esc(searchText) + '">' +
          '<label class="a2s-check-row"><input type="checkbox" data-wall="' + w.fi + ':' + w.wi + '"' + (des ? ' checked' : '') + '><span>Wall ' + esc(w.id) + ' · ' + fmtNum(w.lenM, 2) + ' m long, ' + w.along + ', ' + esc(w.floorName) + ', from (' + wbPosText(w.x1, w.y1, wbFloorOriginCols(((desLayouts[w.fi]) || {}).columns)) + ') to (' + wbPosText(w.x2, w.y2, wbFloorOriginCols(((desLayouts[w.fi]) || {}).columns)) + ')</span></label>' +
          (des ? '<div class="a2s-edit-grid"><div><label>Thickness (mm)</label><input type="number" data-wall-field="' + w.fi + ':' + w.wi + ':thicknessMm" value="' + (des.thicknessMm || 225) + '"><div class="a2s-std">Standard: 225 mm</div></div>' +
            '<div><label>Axial load on the wall (kN, optional)</label><input type="number" step="any" data-wall-field="' + w.fi + ':' + w.wi + ':axialKN" value="' + (des.axialKN || 0) + '"><div class="a2s-std">Service axial load, if known — walls are not in the Phase A takedown, so this is entered, not computed. Leave 0 if unknown.</div></div></div>' : '') +
          '</div>';
      }
      var bodyHTML = '<p class="a2s-muted" style="font-size:13px">Tick the walls that act as shear walls. Only ticked walls are designed and take lateral load — ordinary walls are never treated as shear walls. A wall must be longer than 4 × its thickness (BS 8110 cl. 1.2.4). Walls run the full building height: designate them on the ground floor; the same wall is used at every floor.</p>' +
        '<div class="a2s-field"><label for="a2s-wall-search">Search walls</label><input id="a2s-wall-search" type="text" placeholder="e.g. WALL-0-3, Ground floor, along x" data-wall-search></div>' +
        '<div data-wall-list>' + walls.map(rowHTML).join('') + '</div>';
      openA2sModal({
        title: 'Designate shear walls (' + walls.length + ' walls)',
        wide: true,
        bodyHTML: bodyHTML,
        actions: [{ label: 'Done', kind: 'primary' }],
        onOpen: function (sheet, close) {
          var search = sheet.querySelector('[data-wall-search]');
          function applySearch() {
            var q = search ? search.value.trim().toLowerCase() : '';
            sheet.querySelectorAll('[data-search]').forEach(function (row) {
              row.style.display = (!q || (row.getAttribute('data-search') || '').indexOf(q) !== -1) ? '' : 'none';
            });
          }
          function bindList() {
            sheet.querySelectorAll('[data-wall]').forEach(function (el) {
              el.addEventListener('change', function (ev) {
                onWallToggle(ev, {
                  silent: true,
                  after: function () {
                    var list = sheet.querySelector('[data-wall-list]');
                    list.innerHTML = walls.map(rowHTML).join('');
                    bindList();
                    applySearch();
                  }
                });
              });
            });
            sheet.querySelectorAll('[data-wall-field]').forEach(function (el) {
              el.addEventListener('change', function (ev) { onWallInput(ev, { silent: true }); });
            });
          }
          if (search) search.addEventListener('input', applySearch);
          bindList();
        },
        onClose: function () { render(); }
      });
    }

    // The shear-wall modal: the row opens the FULL card — the same
    // checks table, steps and must-verify notes as the old page.
    function shearWallCardHTML(w) {
      var badge = w.pass ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' : '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>';
      var html = '<article class="a2s-member' + (w.pass ? '' : ' a2s-member-fail') + '"><div class="a2s-member-head"><div><strong>Shear wall ' + esc(w.id) + '</strong> · ' + w.lengthMm + ' mm long × ' + w.thicknessMm + ' mm thick</div><div>' + badge + ' <span class="a2s-muted">worst ratio ' + (w.worstRatio >= 99 ? '—' : fmtNum(w.worstRatio, 2)) + '</span></div></div><div class="a2s-member-body">';
      if (w.blocked) html += '<div class="a2s-error"><strong>Blocked.</strong> ' + esc(w.blockedReason || '') + '</div>';
      if (w.outsideScope) html += '<div class="a2s-warn"><strong>Outside scope — design in ProtaStructure.</strong> ' + esc(w.outsideScope) + '</div>';
      if (!w.blocked && !w.outsideScope) {
        html += '<p class="a2s-formula">V = ' + w.V + ' kN · M = ' + w.M + ' kNm · N = ' + w.N + ' kN · end-zone steel ' + (w.endBars ? w.endBars.count + 'Y' + w.endBars.dia + ' each end (' + w.endZoneMm + ' mm zones)' : '—') + ' · distributed vertical ' + (w.distBars ? w.distBars.count + 'Y' + w.distBars.dia + ' @ ' + w.distBars.spacingMm + ' mm' : '—') + ' · horizontal ' + (w.horizBars ? w.horizBars.dia + ' mm @ ' + w.horizBars.spacingMm + ' mm' : '—') + '</p>';
        if (w.outOfPlaneNote) html += '<p class="a2s-muted" style="font-size:13px">' + esc(w.outOfPlaneNote) + '</p>';
      }
      if (w.failReasons && w.failReasons.length) html += '<div class="a2s-warn"><strong>Problem:</strong> ' + w.failReasons.map(esc).join('; ') + '</div>';
      if (!w.pass && !w.blocked && !w.outsideScope) {
        // Full-scan §5.1 SURFACE — shear walls have no one-tap
        // Fix-it (the engine has no shear-wall fix proposals), so
        // the card says so and names the correction path instead
        // of leaving the engineer to guess.
        html += '<p class="a2s-muted" style="font-size:13px">There is no one-tap Fix-it for shear walls yet. To fix this wall, open “Designate shear walls” above and change its thickness, or untick the wall to undesignate it — the lateral design re-runs.</p>';
      }
      if (w.checks && w.checks.length) html += checksTable(w.checks);
      html += mustVerifyNotes((w.mustVerify || []).map(function (mv) { return typeof mv === 'string' ? mv : mv.key; }), DS) + stepsDetails(w.steps, AN) + '</div></article>';
      return html;
    }

    function openShearWallModal(id) {
      if (!run || !run.design.h3) return;
      var w = null;
      (run.design.h3.shearWalls || []).forEach(function (x) { if (x.id === id) w = x; });
      if (!w) { toast(ctx, 'That shear wall is no longer in the design.'); return; }
      openA2sModal({
        title: 'Shear wall ' + w.id,
        wide: true,
        bodyHTML: shearWallCardHTML(w),
        actions: [{ label: 'Close', kind: 'primary' }]
      });
    }

    function shearWallRow(w) {
      var badge = w.pass ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' : '<span class="a2s-verdict a2s-verdict-fail">✗ FAIL</span>';
      var why = '';
      if (!w.pass && w.failReasons && w.failReasons.length) why = w.failReasons[0];
      else {
        var worst = null;
        (w.checks || []).forEach(function (c) { if (!worst || (c.ratio || 0) > (worst.ratio || 0)) worst = c; });
        if (worst) why = worst.label + ' — ratio ' + (worst.ratio >= 99 ? '—' : fmtNum(worst.ratio, 2));
      }
      return '<button type="button" class="a2s-member-row' + (w.pass ? '' : ' a2s-member-row-fail') + '" data-wall-card="' + esc(w.id) + '">' +
        '<span class="a2s-member-row-id">Shear wall ' + esc(w.id) + '</span>' +
        '<span class="a2s-member-row-sub">' + w.lengthMm + ' mm long × ' + w.thicknessMm + ' mm thick · V = ' + w.V + ' kN · M = ' + w.M + ' kNm</span>' +
        '<span>' + badge + ' <span class="a2s-muted">worst ratio ' + (w.worstRatio >= 99 ? '—' : fmtNum(w.worstRatio, 2)) + '</span></span>' +
        (why ? '<span class="a2s-member-row-why">' + esc(why) + '</span>' : '') +
        '</button>';
    }

    function render() {
      try { run = computeDesignFor(project); runError = ''; } catch (e) { run = null; runError = e.message; }
      // Stage C — pending member modal (see above).
      if (pendingKey && run) { pendingOpenKey = pendingKey; pendingKey = null; }
      var st = designSettingsFor(project);
      var html = wbShellOpen(project, 'lateral', ctx, { layouts: run ? run.layouts : null }) +
        wbMobileChecksStripHTML(project) +
        '<h1>' + esc(project.name) + ' — Lateral (wind + shear walls)</h1>' +
        '<p class="a2s-muted" style="font-size:13px">Phase H3: wind loads to BS 6399-2 (basic wind speed from the Loads page, site factor Sb entered below), distributed to the shear walls you designate by stiffness; whole-building overturning; storey shear per floor. Where no shear walls are designated the check says so plainly — the frame-only demand is shown, but the frame\u2019s lateral resistance is NOT checked here. Seismic is a note, not a design.</p>' +
        (runError ? '<div class="a2s-error">Could not run the design: ' + esc(runError) + '</div>' : '');

      if (run) {
        var d = run.design, h3 = d.h3 || {}, lat = h3.lateral || {};
        if (!d.h3) {
          html += '<div class="a2s-card"><div class="a2s-error">Lateral analysis is unavailable — js/lateral.js did not load. The gravity design above still ran; only the Phase H3 lateral checks are missing.</div></div>';
        }
        var wind = run.loads.settings.wind || {};

        // ---- wind inputs (compact card — required inputs stay) ----
        html += '<div class="a2s-card"><h2 style="margin-top:0">Wind inputs — required</h2>' +
          '<p>Basic wind speed <strong>' + (wind.speedMs != null ? wind.speedMs + ' m/s' : 'NOT ENTERED') + '</strong>' + (wind.source ? ' — source: ' + esc(wind.source) : '') + ' (set on the <a href="#/app/project/' + project.id + '/loads">Loads page</a>). The site never invents a wind speed.</p>' +
          '<div class="a2s-edit-grid">' +
          '<div><label>Site wind factor Sb — required</label><input type="number" step="any" data-dset="windSb" value="' + (st.windSb == null ? '' : st.windSb) + '" inputmode="decimal"><div class="a2s-std">Standard: none — BS 6399-2 Table 4 (site altitude and distance from the sea). Leave blank to block the lateral check.</div></div>' +
          '<div><label>Site altitude above sea level (m)</label><input type="number" data-dset="windAltitudeM" value="' + (st.windAltitudeM || 0) + '"><div class="a2s-std">Standard: 0 m. Sa = 1 + 0.001·ΔS.</div></div>' +
          '<div><label>Pressure coefficient, windward Cpe</label><input type="number" step="any" data-dset="windCpeW" value="' + st.windCpeW + '"><div class="a2s-std">Standard: +0.7 (simplified — see must-verify windCpTable5).</div></div>' +
          '<div><label>Pressure coefficient, leeward Cpe</label><input type="number" step="any" data-dset="windCpeL" value="' + st.windCpeL + '"><div class="a2s-std">Standard: −0.3 (simplified — see must-verify windCpTable5).</div></div>' +
          '</div>' +
          '<p class="a2s-muted" style="font-size:13px">Sd = Ss = Sp = 1.0 (no direction, season or probability factor applied). Ca = 1.0. Net pressure = 0.85·qs·(CpeW − CpeL)·Ca·(1 + Cr), BS 6399-2 Eq. 7.</p>' +
          '</div>';

        // ---- shear-wall designation (modal, not 101 checkboxes) ----
        var designated = getShearWalls();
        var totalWalls = 0;
        (project.storeys || []).forEach(function (floor) { totalWalls += (floor.walls || []).length; });
        html += '<div class="a2s-card"><h2 style="margin-top:0">Shear walls — engineer-designated</h2>' +
          '<p class="a2s-muted" style="font-size:13px">Tick the walls that act as shear walls. Only ticked walls are designed and take lateral load — ordinary walls are never treated as shear walls. A wall must be longer than 4 × its thickness (BS 8110 cl. 1.2.4). Walls run the full building height: designate them on the ground floor; the same wall is used at every floor.</p>' +
          (designated.length
            ? '<p><strong>' + designated.length + ' shear wall(s) designated</strong> — ' + designated.map(function (w) { return esc(w.id); }).join(', ') + '.</p>'
            : '<p>No shear walls designated — the lateral check below is frame-only.</p>') +
          '<p><button type="button" class="a2s-btn a2s-btn-primary" data-designate-walls>Designate shear walls (' + totalWalls + ' walls)</button></p></div>';

        // ---- lateral results ----
        html += '<div class="a2s-card"><h2 style="margin-top:0">Lateral results</h2>';
        if (lat.blocked) {
          html += '<div class="a2s-error"><strong>Lateral check blocked.</strong> ' + esc(lat.blockedReason || '') + '</div>';
        } else {
          html += '<p>Vs = ' + lat.Vs + ' m/s · Ve = ' + lat.Ve + ' m/s · qs = ' + lat.qs + ' kN/m² · net pressure = ' + lat.pNet + ' kN/m² · Cr = ' + lat.Cr + '.</p>';
          ['x', 'y'].forEach(function (dir) {
            var dd = lat.directions[dir];
            html += '<h3>Wind in the ' + dir + ' direction</h3>' +
              '<dl class="a2s-kv">' +
              '<div><dt>Base shear</dt><dd>' + dd.baseShearKN + ' kN</dd></div>' +
              '<div><dt>Overturning moment</dt><dd>' + dd.overturningKNm + ' kNm</dd></div>' +
              '<div><dt>Resisting moment (W·B/2)</dt><dd>' + dd.resistingKNm + ' kNm</dd></div>' +
              '<div><dt>Overturning ratio</dt><dd>' + dd.ratio + ' — ' + (dd.pass ? '✓ PASS (≤ 1.0)' : '✗ FAIL (> 1.0 — the building would overturn)') + '</dd></div>' +
              '</dl>' +
              '<div class="a2s-table-wrap"><table class="a2s-checks"><thead><tr><th>Floor</th><th>Height (m)</th><th>Tributary (m)</th><th>Wind force (kN)</th><th>Storey shear (kN)</th></tr></thead><tbody>' +
              dd.forces.map(function (f, i) {
                return '<tr><td>' + esc((project.storeys[f.floorIndex] || {}).name || floorName(f.floorIndex)) + '</td><td>' + f.z + '</td><td>' + f.tributaryM + '</td><td>' + f.forceKN + '</td><td>' + dd.storeyShears[i].shearKN + '</td></tr>';
              }).join('') + '</tbody></table></div>';
            if (dd.walls.length) {
              html += '<p>Shear taken by the walls (shares by stiffness, I = t·L³/12):</p><div class="a2s-table-wrap"><table class="a2s-checks"><thead><tr><th>Wall</th><th>Share</th><th>Shear V (kN)</th><th>Moment M (kNm)</th></tr></thead><tbody>' +
                dd.walls.map(function (w) { return '<tr><td>' + esc(w.wallId) + '</td><td>' + w.share + '</td><td>' + w.V + '</td><td>' + w.M + '</td></tr>'; }).join('') + '</tbody></table></div>';
            }
          });
          html += '<p class="a2s-muted" style="font-size:13px">' + esc(lat.frameNote || '') + '</p>';
        }
        html += '</div>';

        // ---- shear walls: list of rows, each opens in a modal ----
        if ((h3.shearWalls || []).length) {
          html += '<div class="a2s-card"><h2 style="margin-top:0">Shear walls (' + h3.shearWalls.length + ')</h2>';
          h3.shearWalls.forEach(function (w) { html += shearWallRow(w); });
          html += '</div>';
        }

        // ---- seismic note ----
        var sn = h3.seismic || {};
        html += '<div class="a2s-card"><h2 style="margin-top:0">' + esc(sn.title || 'Seismic — note only') + '</h2>' +
          (sn.lines || []).map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') +
          ((sn.sources || []).length ? '<p class="a2s-muted" style="font-size:13px">Sources: ' + sn.sources.map(esc).join(' ') + '</p>' : '') +
          mustVerifyNotes((sn.mustVerify || []).map(function (mv) { return typeof mv === 'string' ? mv : mv.key; }), DS) +
          '</div>';

        // ---- H3 must-verify ----
        if ((h3.mustVerify || []).length) {
          html += '<div class="a2s-card"><h2 style="margin-top:0">Must-verify (Phase H3)</h2>' +
            h3.mustVerify.map(function (mv) { return '<div class="a2s-mustverify"><strong>' + esc(mv.key) + ':</strong> ' + esc(mv.note) + '</div>'; }).join('') + '</div>';
        }
      }

      html += '<p><a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/footings">← Back to Footings</a> <a class="a2s-btn" href="#/app/project/' + project.id + '/report">Report →</a></p></div>' + wbShellClose(project, 'lateral', ctx);
      rootEl.innerHTML = html;

      bindWorkbench(rootEl, project, 'lateral', ctx);
      rootEl.querySelectorAll('[data-dset]').forEach(function (el) {
        el.addEventListener('change', onDesignSettingChange);
      });
      var desBtn = rootEl.querySelector('[data-designate-walls]');
      if (desBtn) desBtn.addEventListener('click', openDesignateModal);
      rootEl.querySelectorAll('[data-wall-card]').forEach(function (b) {
        b.addEventListener('click', function () {
          // Full-scan §5.1 SURFACE — a row tap opens the full
          // calculation directly; the properties panel is the
          // extra step, not the way in.
          openShearWallModal(b.getAttribute('data-wall-card'));
        });
      });
      // Stage C — pending member modal (panel's "Open full
      // calculation"): open it on first paint, after the list is bound.
      if (pendingOpenKey) {
        var ok = pendingOpenKey;
        pendingOpenKey = null;
        openShearWallModal(ok.split(':').slice(2).join(':'));
      }
    }

    render();
  }


  A2S.routes['app/project/:id/lateral'] = function (rootEl, ctx) { lateralRoute(rootEl, ctx); };
  A2S.routes['app/project/:id/beams'] = function (rootEl, ctx) { designRoute(rootEl, ctx, 'beams'); };
  A2S.routes['app/project/:id/columns'] = function (rootEl, ctx) { designRoute(rootEl, ctx, 'columns'); };
  A2S.routes['app/project/:id/slabs'] = function (rootEl, ctx) { slabRoute(rootEl, ctx); };
  A2S.routes['app/project/:id/footings'] = function (rootEl, ctx) { footingRoute(rootEl, ctx); };
  A2S.routes['app/project/:id/stairs'] = function (rootEl, ctx) { stairRoute(rootEl, ctx); };
  A2S.routes['app/project/:id/roof'] = function (rootEl, ctx) { roofRoute(rootEl, ctx); };

  /* ---------- Detailing (Phase H2): BBS + detail sheets ---------- */
  A2S.routes['app/project/:id/detailing'] = function (rootEl, ctx) {
    injectStyle();
    var project = loadProjectOrError(rootEl, ctx, 'detailing');
    if (!project) return;
    var state = { floor: null, type: 'all' }; // floor null = whole project
    var run = null, runError = '', bbs = null, details = [];

    var TYPE_LABELS = { all: 'All members', beam: 'Beams', column: 'Columns', slab: 'Slabs', footing: 'Footings', stair: 'Stairs' };
    function typeOf(m) {
      if (m.kind === 'transfer-beam') return 'beam';
      if (m.kind === 'roof-slab') return 'slab';
      return m.kind;
    }
    function memberWeight(m) {
      var w = 0;
      m.lines.forEach(function (l) { if (l.weightKg != null) w += l.weightKg; });
      return Math.round(w * 100) / 100;
    }
    function lineCard(l) {
      var status = (l.failed ? '✗ FAILED' : '✓ PASS') + (l.toConfirm ? ' · TO CONFIRM' : '');
      return '<div class="a2s-bbs-line"><strong>' + esc(l.mark) + '</strong> · ' + esc(l.sizeLabel) + ' · shape ' + esc(l.shape) +
        ' (' + esc(l.shapeName) + ') · ' +
        (l.lengthMm == null ? '<strong>length to confirm</strong>' : esc(String(l.lengthMm)) + ' mm') + ' × ' + l.count + ' · ' +
        (l.weightKg == null ? 'weight not known' : l.weightKg + ' kg') + ' · ' + esc(status) +
        (l.note ? '<br><span class="a2s-muted">' + esc(l.note) + '</span>' : '') + '</div>';
    }
    function floorTabs() {
      var tabs = '<button type="button" class="a2s-tab" role="tab" aria-selected="' + (state.floor == null) + '" data-detail-floor="whole"' + (state.floor == null ? ' aria-current="page"' : '') + '>Whole project</button>';
      tabs += project.storeys.map(function (f, i) {
        return '<button type="button" class="a2s-tab" role="tab" aria-selected="' + (state.floor === i) + '" data-detail-floor="' + i + '"' + (state.floor === i ? ' aria-current="page"' : '') + '>' + esc(f.name || floorName(i)) + '</button>';
      }).join('');
      return '<div class="a2s-tabs a2s-storey-tabs" role="tablist" aria-label="Floors">' + tabs + '</div>';
    }
    function typeTabs(counts) {
      return '<div class="a2s-tabs" role="tablist" aria-label="Member types">' + Object.keys(TYPE_LABELS).map(function (t) {
        return '<button type="button" class="a2s-tab" role="tab" aria-selected="' + (state.type === t) + '" data-detail-type="' + t + '"' + (state.type === t ? ' aria-current="page"' : '') + '>' + esc(TYPE_LABELS[t]) + ' (' + (counts[t] || 0) + ')</button>';
      }).join('') + '</div>';
    }

    // Stage C — one sheet's full content (bar lines, SVG drawing,
    // notes), shared by the sheet modal and the print area. The
    // list page shows rows only; the sheet is read one at a time,
    // like a drawing sheet in CAD (§3.10).
    function detailSheetHTML(m, sheet) {
      var html = '<h2 style="margin-top:0">' + esc(m.title) + ' — ' + (m.pass ? '✓ PASS' : '✗ FAILED') + '</h2>' +
        '<p class="a2s-muted" style="font-size:13px">' + m.lines.length + ' bar line(s)' + (m.lines.length ? ' · ' + memberWeight(m) + ' kg' : '') + (m.pass ? '' : ' — ' + esc(m.failReasons[0] || '')) + '</p>';
      if (m.noSteelReason) html += '<p class="a2s-muted">' + esc(m.noSteelReason) + '</p>';
      m.lines.forEach(function (l) { html += lineCard(l); });
      if (sheet) {
        html += '<h3 style="margin:16px 0 8px">Detail sheet</h3><div class="a2s-detail-svg">' + sheet.svg + '</div>';
        sheet.notes.forEach(function (n) { html += '<p class="a2s-muted" style="font-size:13px">' + esc(n) + '</p>'; });
      } else if (m.lines.length && (m.kind === 'footing' || m.kind === 'stair')) {
        html += '<p class="a2s-muted" style="font-size:13px">No drawn detail sheet for ' + esc(m.kind) + 's in Phase H2 — the bars above are the schedule; the detail is drawn on the general arrangement.</p>';
      }
      return html;
    }
    function openSheetModal(key) {
      var parts = (key || '').split('|');
      var kind = parts[0], fi = parseInt(parts[parts.length - 1], 10), id = parts.slice(1, -1).join('|');
      var m = null;
      (bbs ? bbs.members : []).forEach(function (x) { if (x.kind === kind && x.id === id && x.floorIndex === fi) m = x; });
      if (!m) { toast(ctx, 'That sheet is no longer in the schedule.'); return; }
      var sheet = null;
      (details || []).forEach(function (d) { if (d.kind === kind && d.id === id && d.floorIndex === fi) sheet = d; });
      var body = detailSheetHTML(m, sheet);
      openA2sModal({
        title: m.title + ' — Detail sheet',
        wide: true,
        bodyHTML: body,
        actions: [
          { label: 'Print this sheet', close: false, onClick: function () { a2sPrintHTML(body); } },
          { label: 'Close', kind: 'primary' }
        ]
      });
    }

    function render() {
      try { run = computeDesignFor(project); runError = ''; } catch (e) { run = null; runError = e.message; }
      bbs = run ? buildBBSForRun(run) : null;
      details = (bbs && A2S.detailing && A2S.detailing.buildDetails) ? A2S.detailing.buildDetails(bbs, run.design) : [];

      var html = wbShellOpen(project, 'detailing', ctx, { layouts: run ? run.layouts : null }) +
        '<h1>' + esc(project.name) + ' — Detailing</h1>' +
        warningsBanner(normPrefs(project.prefs)) +
        '<p class="a2s-muted" style="font-size:13px">Phase H2: the bar bending schedule (BBS) and the RC detail sheets — beam elevations, column elevations + sections, slab plans. Bar marks are unique per floor and member and are the same marks used in the report and in the CSV export. A member whose design FAILED is shown as FAILED with the reason — never drawn as if it passed. Lap lengths: BS 8110 Table 3.27. The BBS is computed live from the design on every render, so it can never go stale.</p>' +
        (runError ? '<div class="a2s-error">Could not run the design: ' + esc(runError) + '</div>' : '') +
        (!bbs ? '<div class="a2s-error">The BBS could not be built — js/bbs.js did not load.</div>' : '');

      if (bbs) {
        var scoped = bbs;
        if (state.floor != null && A2S.bbs.bbsForFloor) scoped = A2S.bbs.bbsForFloor(bbs, state.floor);
        var counts = { all: scoped.members.length };
        scoped.members.forEach(function (m) { var t = typeOf(m); counts[t] = (counts[t] || 0) + 1; });
        // ---- totals ----
        html += '<div class="a2s-card"><h2 style="margin-top:0">Bar bending schedule — ' + (state.floor == null ? 'whole project' : esc(project.storeys[state.floor].name || floorName(state.floor))) + '</h2>' +
          '<dl class="a2s-kv">' +
          '<div><dt>Total steel</dt><dd>' + scoped.totalWeightKg + ' kg</dd></div>' +
          '<div><dt>Bar lines</dt><dd>' + scoped.lines.length + '</dd></div>' +
          '<div><dt>Bars</dt><dd>' + scoped.totalBars + '</dd></div>' +
          '<div><dt>Members</dt><dd>' + scoped.members.length + '</dd></div>' +
          '<div><dt>In FAILED members</dt><dd>' + scoped.failedWeightKg + ' kg</dd></div>' +
          '<div><dt>Length to confirm</dt><dd>' + scoped.toConfirmCount + ' lines (' + scoped.toConfirmBars + ' bars)</dd></div>' +
          '</dl>' +
          '<div class="a2s-table-wrap"><table class="a2s-table"><thead><tr><th>Bar size</th><th>Bars</th><th>Total length</th><th>Weight</th></tr></thead><tbody>' +
          scoped.totalsBySize.map(function (t) {
            return '<tr><td>' + esc(t.label) + '</td><td>' + t.barCount + '</td><td>' + t.totalLengthM + ' m</td><td>' + t.totalWeightKg + ' kg</td></tr>';
          }).join('') +
          '</tbody></table></div>' +
          // §3.31 — the totals table above IS the totals; the chips
          // duplicated it, and the BBS CSV download lives on Export.
          '</div>' +
          // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the
          // Stitch detailing screen's on-page section drawing
          // ("SECTION A-A · BEAM B14, 225 × 450, Bottom Main 3Y16,
          // Links R8 @ 175"): the first sheet, shown on the page
          // itself — failing members first, else the first member —
          // drawn by the same detailSheetHTML the sheet modal uses,
          // so the section, bar lines and notes are the live
          // design's, never Stitch's static B14. Stitch's "Download
          // AutoCAD Detail DXF" is NOT added: no detail-DXF writer
          // exists (grep-verified); the BBS CSV download lives on
          // Export (§3.31) and the sheet modal's "Print this sheet"
          // is the page's export for one sheet.
          (function () {
            if (!scoped.members.length) return '';
            var first = null;
            scoped.members.forEach(function (m) { if (!first && !m.pass) first = m; });
            if (!first) first = scoped.members[0];
            var sheet = null;
            (details || []).forEach(function (d) { if (d.kind === first.kind && d.id === first.id && d.floorIndex === first.floorIndex) sheet = d; });
            return '<div class="a2s-card"><h2 style="margin-top:0">Section — ' + esc(first.title) + '</h2>' + detailSheetHTML(first, sheet) + '</div>';
          })();
        // ---- notes ----
        html += '<div class="a2s-card"><h2 style="margin-top:0">Notes — read before cutting steel</h2><ul>' +
          scoped.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') +
          '</ul></div>';
        // ---- filters + print ----
        html += floorTabs() + typeTabs(counts) +
          '<div class="a2s-fix-row"><button type="button" class="a2s-btn a2s-btn-primary" data-print="1">Print / Save as PDF</button></div>' +
          '<p class="a2s-muted" style="font-size:13px">Printing prints the filtered selection below — the full sheet for each member listed, one sheet per page. To print one sheet only, open it and use “Print this sheet”. No HTML file is ever served with a .pdf name.</p>';
        // ---- members: one row per sheet (§3.10) ----
        // A row opens ONE sheet in a modal (full-width, SVG drawing,
        // bar lines, notes) — the sheet is read one at a time, like
        // a drawing sheet in CAD. Nothing expands on this page.
        var shown = scoped.members.filter(function (m) { return state.type === 'all' || typeOf(m) === state.type; });
        if (!shown.length) html += '<div class="a2s-card"><p style="margin:0">No members of this type' + (state.floor == null ? '' : ' on this floor') + '.</p></div>';
        shown.forEach(function (m) {
          html += '<button type="button" class="a2s-member-row' + (m.pass ? '' : ' a2s-member-row-fail') + '" data-detail-sheet="' + esc(m.kind + '|' + m.id + '|' + m.floorIndex) + '">' +
            '<span class="a2s-member-row-id">' + esc(m.title) + '</span>' +
            '<span class="a2s-member-row-sub">' + m.lines.length + ' bar line(s)' + (m.lines.length ? ' · ' + memberWeight(m) + ' kg' : '') + '</span>' +
            '<span>' + (m.pass ? '<span class="a2s-verdict a2s-verdict-pass">✓ PASS</span>' : '<span class="a2s-verdict a2s-verdict-fail">✗ FAILED</span>') + '</span>' +
            (m.pass ? '' : '<span class="a2s-member-row-why">' + esc(m.failReasons[0] || '') + '</span>') +
            '</button>';
        });
        html += '<p><a class="a2s-btn" href="#/app/project/' + project.id + '/roof">← Back to Roof</a> <a class="a2s-btn a2s-btn-primary" href="#/app/project/' + project.id + '/report">Continue to Report →</a></p>';
      }
      html += '</div>' + wbShellClose(project, 'detailing', ctx);
      rootEl.innerHTML = html;

      bindWorkbench(rootEl, project, 'detailing', ctx);
      rootEl.querySelectorAll('[data-detail-floor]').forEach(function (b) {
        b.addEventListener('click', function () {
          var v = b.getAttribute('data-detail-floor');
          state.floor = v === 'whole' ? null : parseInt(v, 10);
          render();
        });
      });
      rootEl.querySelectorAll('[data-detail-type]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.type = b.getAttribute('data-detail-type');
          render();
        });
      });
      rootEl.querySelectorAll('[data-detail-sheet]').forEach(function (b) {
        b.addEventListener('click', function () {
          openSheetModal(b.getAttribute('data-detail-sheet'));
        });
      });
      rootEl.querySelectorAll('[data-print]').forEach(function (b) {
        b.addEventListener('click', function () {
          // Stage C: print the filtered selection — the full sheet
          // for each member listed, one sheet per page.
          var sheets = shown.map(function (m) {
            var sheet = null;
            (details || []).forEach(function (d) { if (d.kind === m.kind && d.id === m.id && d.floorIndex === m.floorIndex) sheet = d; });
            return '<div style="break-after:page">' + detailSheetHTML(m, sheet) + '</div>';
          }).join('');
          a2sPrintHTML(sheets);
        });
      });
    }
    render();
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
    var floors = project.storeys || [];
    var multiFloor = floors.length > 1;

    // The design (for slabs/footings/stairs/trusses in IFC/SAF and
    // the footing layer in the drawing DXF). Exports still work
    // without it — columns/beams only — but the page says so.
    var run = null, runError = '';
    try { run = computeDesignFor(project); } catch (e) { runError = e.message; run = null; }

    // Stage C (§3.12) — the export picker. One card per format:
    // one line of description + a ⓘ button for the Contains /
    // Does NOT contain text + ONE primary "Download…" button that
    // opens a SCOPE modal (whole project / one floor). The
    // per-card download buttons and the SAF version select move
    // into the scope modal; the two page-link cards keep a single
    // navigation button (there is no download to scope — the scope
    // is chosen on the target page, and no HTML is ever served
    // with a .pdf name).
    function exportCard(kind, title, desc, filesLine) {
      return '<article class="a2s-card a2s-m-export-card"><h2 style="margin-top:0">' + esc(title) + '</h2>' +
        '<p>' + esc(desc) + '</p>' +
        '<p class="a2s-muted">Files: ' + filesLine + '</p>' +
        '<div class="a2s-fix-row"><button type="button" class="a2s-btn a2s-btn-primary" data-export-open="' + kind + '">Download…</button> <button type="button" class="a2s-btn" data-export-info="' + kind + '" aria-label="About the ' + esc(title) + ' export">ⓘ</button></div>' +
        // Stage G — a progress area (shown while this export
        // prepares; an indeterminate bar + status line, never a
        // faked percentage) and the stamp line: what the file
        // carries (project · date · code · engineer).
        '<div class="a2s-export-progress" data-export-progress="' + kind + '" hidden></div>' +
        '<p class="a2s-stamp" data-export-stamp="' + kind + '">' + esc(wbExportStampLine(project)) + '</p></article>';
    }
    // The Contains / Does NOT contain paragraphs, verbatim from
    // the old cards — now behind the ⓘ button. The run-dependent
    // notes read the current run at open time, as before.
    function exportInfoHTML(kind) {
      if (kind === 'ifc') return '<p>IFC2x3 model for BIM tools. <strong>Contains:</strong> columns and beams by storey' + (run ? '; slabs (one IfcSlab per designed panel); footings (one IfcFooting per designed pad); stairs (IfcStair + IfcStairFlight per flight, with riser/tread counts); roof truss members as IfcMember; accepted transfer-proposal columns/footings only.' : ' (design not run — slabs, footings, stairs and trusses are not in this file).') + '</p>' +
        '<p><strong>Does NOT contain:</strong> reinforcement (IfcReinforcingBar — whether ProtaStructure imports it usefully is still must-verify, so it is not promised); rejected or undecided transfer-proposal columns (never exported as real columns); discontinued ghosts.</p>';
      if (kind === 'saf') return '<p>Structural Analysis Format 2.0.0 (saf.guide) — the analytical handoff for ProtaStructure to re-analyse. <strong>Contains:</strong> nodes, curve members (columns, beams, truss chords/diagonals), surface members (slabs), cross-sections, materials (C30 concrete, timber grades), fixed supports at footing bases.</p>' +
        '<p><strong>Does NOT contain:</strong> loads (load cases not verified in this pass — carry the report JSON alongside); stairs; footings as members (their bases are the support nodes); RelConnectsStructuralMember (connectivity is carried by shared node names). <strong>Must-verify:</strong> the concrete E value — check on import into ProtaStructure before relying on it (listed on this page and in the report). Sheet headers are verified against the official SAF example and saf.guide 2.1.0.</p>';
      if (kind === 'prota') return '<p>Axes + column rectangles on one COLUMNS layer, ready for ProtaStructure import. Gridlines run through every column centre-line. <strong>Contains:</strong> axes, columns, beam centrelines on BEAMS-REF (reference only — model beams natively in ProtaStructure). <strong>Does NOT contain:</strong> beams as importable members; slabs, footings or stairs.</p>';
      if (kind === 'drawing') return '<p>Walls, columns, beams and labels (column ids, sizes) plus room names and stair treads with UP labels, for visual checking. <strong>Contains:</strong> footing outlines on the FOOTINGS layer' + (run ? '' : ' (design not run — no footing outlines in this file)') + '. Discontinued columns appear only as labelled ghost annotations.</p>';
      if (kind === 'report-json') return '<p>The traced design: every number with value + source + formula + clause + inputs, per-phase pass/fail, worst members, loads + footing totals, assumptions, must-verify list, unresolved items.</p>';
      if (kind === 'bbs') return '<p>The bar bending schedule (Phase H2): bar mark, member, shape (BS 8666), size, length, count and weight per bar, plus totals by bar size. Bar marks are the same marks used on the detail sheets and in the report. ' + (run ? 'Lap lengths: BS 8110 Table 3.27. Lines marked “length to confirm” carry no invented length.' : 'The design must run first — open the Report page and check the design error.') + '</p>';
      return '';
    }
    function openExportInfoModal(kind) {
      var titles = { ifc: 'IFC model', saf: 'SAF model (.xlsx)', prota: 'Prota-friendly DXF', drawing: 'Structural drawing DXF', 'report-json': 'Calculation report (JSON)', bbs: 'Bar bending schedule (CSV)' };
      openA2sModal({ title: (titles[kind] || kind) + ' — what is in the file', bodyHTML: exportInfoHTML(kind), actions: [{ label: 'Close', kind: 'primary' }] });
    }
    function openExportScopeModal(kind) {
      var titles = { ifc: 'Download IFC model', saf: 'Download SAF model (.xlsx)', prota: 'Download Prota-friendly DXF', drawing: 'Download structural drawing DXF', 'report-json': 'Download calculation report (JSON)', bbs: 'Download bar bending schedule (CSV)' };
      var body = '<p class="a2s-muted" style="font-size:13px">' + (multiFloor ? 'Every download offers the whole project AND one floor on its own — the ProtaStructure workflow is floor by floor.' : 'Single-floor project — whole-project downloads only.') + '</p>' +
        (kind === 'saf' ? '<p style="margin:8px 0 0"><label>SAF version <select data-export-saf-version><option value="2.0.0" selected>2.0.0 — ProtaStructure and older readers</option><option value="2.1.0">2.1.0</option></select></label> <span class="a2s-muted">The file content is identical in both versions — only the declared version changes.</span></p>' : '') +
        '<div class="a2s-fix-row"><button type="button" class="a2s-btn a2s-btn-primary" data-export-scope="whole">Whole project</button>' +
        (multiFloor ? floors.map(function (f, i) {
          return '<button type="button" class="a2s-btn" data-export-scope="' + i + '">' + esc(f.name || floorName(i)) + ' only</button>';
        }).join('') : '') + '</div>' +
        '<p class="a2s-muted" data-export-status style="font-size:13px">Choose a scope to download.</p>';
      openA2sModal({
        title: titles[kind] || kind,
        bodyHTML: body,
        actions: [{ label: 'Cancel' }],
        onOpen: function (sheet, close) {
          sheet.querySelectorAll('[data-export-scope]').forEach(function (b) {
            b.addEventListener('click', function () {
              var floorAttr = b.getAttribute('data-export-scope');
              var floorIdx = floorAttr === 'whole' ? null : parseInt(floorAttr, 10);
              var safVersionEl = sheet.querySelector('[data-export-saf-version]');
              var statusEl = sheet.querySelector('[data-export-status]');
              runExport(kind, floorIdx, { btn: b, statusEl: statusEl, safVersion: safVersionEl ? safVersionEl.value : '2.0.0', close: close });
            });
          });
        }
      });
    }
    // One export, run from the scope modal. The download code is
    // the existing per-kind implementation, moved here unchanged:
    // every download is real, no stub toasts. Loading feedback is
    // the Piece 1 setBusy helper (spinner + status line, button
    // disabled while it runs); on success the modal closes, on
    // failure it stays open with the error in the status line.
    function runExport(kind, floorIdx, opts) {
      opts = opts || {};
      var btn = opts.btn, statusEl = opts.statusEl;
      var floorPart = floorIdx == null ? 'whole' : floorSlug(floorIdx);
      var label = kind === 'ifc' ? 'IFC' : kind === 'saf' ? 'SAF' : kind === 'prota' ? 'Prota DXF' : kind === 'drawing' ? 'drawing DXF' : kind === 'report-json' ? 'report JSON' : 'BBS CSV';
      if (statusEl) statusEl.textContent = 'Preparing ' + label + '…';
      if (btn) setBusy(btn, true, 'Preparing…');
      // Stage G — the card shows the same preparation on the page
      // behind the modal (indeterminate bar + status line; the
      // modal stays open on failure, so the card keeps the error).
      var cardProg = rootEl.querySelector('[data-export-progress="' + kind + '"]');
      if (cardProg) {
        cardProg.hidden = false;
        cardProg.innerHTML = '<progress aria-label="Preparing ' + esc(label) + ' export"></progress><p class="a2s-muted" style="margin:4px 0 0">Preparing ' + esc(label) + '…</p>';
      }
      setTimeout(function () {
        try {
          project = wbFreshProject(project);
          var name, text, mime;
          if (kind === 'ifc') {
            if (!A2S.ifc || !A2S.ifc.exportIFC) throw new Error('The IFC writer is not loaded.');
            name = base + '-' + floorPart + '.ifc';
            // IFC storey elevations read project.storeys heights —
            // pass a copy whose storeys carry the resolved
            // per-floor heights, so a taller ground floor exports
            // at its real elevation.
            text = A2S.ifc.exportIFC(projectWithResolvedHeights(wbEffectiveProject(project)), layouts, prefs, { design: run ? run.design : null, loads: run ? run.loads : null, floorIndex: floorIdx });
            mime = 'application/octet-stream';
            downloadFile(name, text, mime);
          } else if (kind === 'saf') {
            if (!A2S.saf || !A2S.saf.buildSAF) throw new Error('The SAF writer is not loaded.');
            if (!run) throw new Error('SAF needs the design to run first — open the Report page and check the design error.');
            name = base + '-' + floorPart + '.saf.xlsx';
            var safVersion = opts.safVersion || '2.0.0';
            var saf = A2S.saf.buildSAF(wbEffectiveProject(project), layouts, run.loads, run.design, { prefs: prefs, floorIndex: floorIdx, safVersion: safVersion });
            downloadBytes(name, saf.bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            toast(ctx, 'Downloaded ' + name + ' (SAF ' + safVersion + ', ' + saf.counts.nodes + ' nodes, ' + (saf.counts.columns + saf.counts.beams + saf.counts.trussMembers) + ' curve members, ' + saf.counts.slabs + ' slabs). ' + saf.omitted.length + ' omission(s) listed on this page.');
          } else if (kind === 'prota') {
            if (!A2S.dxfexport || !A2S.dxfexport.exportProtaDXF) throw new Error('The DXF writer is not loaded.');
            name = base + '-' + floorPart + '-prota.dxf';
            text = A2S.dxfexport.exportProtaDXF(wbEffectiveProject(project), layouts, prefs, { floorIndex: floorIdx });
            mime = 'application/dxf';
            downloadFile(name, text, mime);
          } else if (kind === 'drawing') {
            if (!A2S.dxfexport || !A2S.dxfexport.exportDrawingDXF) throw new Error('The DXF writer is not loaded.');
            name = base + '-' + floorPart + '-drawing.dxf';
            text = A2S.dxfexport.exportDrawingDXF(wbEffectiveProject(project), layouts, prefs, { design: run ? run.design : null, floorIndex: floorIdx });
            mime = 'application/dxf';
            downloadFile(name, text, mime);
          } else if (kind === 'report-json') {
            if (!A2S.report || !A2S.report.buildReport) throw new Error('The report builder is not loaded.');
            if (!run) throw new Error('The report needs the design to run first — open the Report page and check the design error.');
            name = base + '-' + floorPart + '-report.json';
            var rep = A2S.report.buildReport(project, layouts, run.loads, run.design, floorIdx, buildBBSForRun(run));
            downloadFile(name, JSON.stringify(rep, null, 2), 'application/json');
          } else if (kind === 'bbs') {
            // Phase H2 — the BBS as a real CSV file (never a .pdf
            // name for anything that is not a PDF). Whole-project
            // and per-floor files come from the same BBS built in
            // this run, so they always agree.
            if (!A2S.bbs || !A2S.bbs.buildBBS || !A2S.bbs.bbsToCSV) throw new Error('The BBS builder is not loaded.');
            if (!run) throw new Error('The BBS needs the design to run first — open the Report page and check the design error.');
            var wholeBBS = buildBBSForRun(run);
            if (!wholeBBS) throw new Error('The BBS could not be built from this design.');
            var scopedBBS = floorIdx == null ? wholeBBS : A2S.bbs.bbsForFloor(wholeBBS, floorIdx);
            name = base + '-' + floorPart + '-bbs.csv';
            downloadFile(name, A2S.bbs.bbsToCSV(scopedBBS, project.name), 'text/csv');
          } else {
            throw new Error('Unknown export "' + kind + '".');
          }
          project.status = 'Exported';
          // Stage E — a real event: the export that just downloaded.
          wbRecordAudit(project, 'export', 'Exported ' + label + ' (' + (floorIdx == null ? 'whole project' : floorName(floorIdx) + ' only') + ') — ' + name);
          saveProject(project);
          if (kind !== 'saf') toast(ctx, 'Downloaded ' + name + '.');
          if (statusEl) statusEl.textContent = 'Downloaded ' + name + '.';
          if (cardProg) cardProg.innerHTML = '<p class="a2s-muted" style="margin:0">✓ Downloaded ' + esc(name) + '.</p>';
          if (opts.close) opts.close();
        } catch (e) {
          toast(ctx, 'Export failed: ' + e.message);
          if (statusEl) statusEl.textContent = 'Export failed: ' + e.message;
          if (cardProg) cardProg.innerHTML = '<p class="a2s-warn" style="margin:0">Export failed: ' + esc(e.message) + '</p>';
        }
        if (btn) setBusy(btn, false);
      }, 60);
    }

    var html = wbShellOpen(project, 'export', ctx, { layouts: layouts }) +
      wbMobileReportBannerHTML(project) +
      '<h1>' + esc(project.name) + ' — Export</h1>' +
      warningsBanner(prefs) +
      (loadError ? '<div class="a2s-error">' + esc(loadError) + '</div>' : '') +
      '<div class="a2s-card"><p style="margin:0"><strong>Member sizes are PRELIMINARY — final design and analysis happen in ProtaStructure.</strong> Exports are real files downloaded to your device. ' + (multiFloor ? 'Every download offers the whole project AND one floor on its own — the ProtaStructure workflow is floor by floor.' : 'Single-floor project — whole-project downloads only.') + '</p>' +
      (runError ? '<p class="a2s-warn" style="margin:8px 0 0"><strong>Design not available for the extended exports:</strong> ' + esc(runError) + ' IFC/SAF carry columns and beams only until the design runs.</p>' : '') +
      // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
      // export screen's Pre-Export Validation content, as a line on
      // this page (the validation MODAL is not rebuilt: the gate
      // lives on the Issue page, §3.32). The fail count is the live
      // design run's; the ghost-column note is the real export rule.
      (function () {
        try {
          if (!run || !run.design || !run.design.summary) return '';
          var s = run.design.summary;
          var n = function (v) { return (typeof v === 'number' && isFinite(v)) ? v : 0; };
          var fails = (n(s.beams) - n(s.beamsPass)) + (n(s.columns) - n(s.columnsPass)) +
            (n(s.slabs) - n(s.slabsPass)) + (n(s.footings) - n(s.footingsPass)) +
            (n(s.stairs) - n(s.stairsPass)) + (n(s.roofMembers) - n(s.roofPass));
          return '<p class="a2s-muted" style="margin:8px 0 0"><strong>Before you download:</strong> ' + fails + ' member' + (fails === 1 ? '' : 's') + ' fail' + (fails === 1 ? 's' : '') + ' BS 8110 checks. Discontinued ghost columns are excluded from the IfcColumn export.</p>';
        } catch (e) { return ''; }
      })() + '</div>' +
      // §3.32 — the Issue stamp card, the pre-export checklist
      // card and the two link cards are gone: the stamp lives on
      // the Issue page, the gate lives there too, and Detailing /
      // Report are reached from the ribbon, not from here. This
      // page is the six real downloads, nothing else.
      '<div class="a2s-project-grid">' +
      exportCard('ifc', 'IFC model', 'IFC2x3 model for BIM tools.', esc(base) + '-whole.ifc' + (multiFloor ? ' · ' + esc(base) + '-ground-floor.ifc …' : '')) +
      exportCard('saf', 'SAF model (.xlsx)', 'Structural Analysis Format — the analytical handoff for ProtaStructure to re-analyse.', esc(base) + '-whole.saf.xlsx' + (multiFloor ? ' · ' + esc(base) + '-ground-floor.saf.xlsx …' : '')) +
      exportCard('prota', 'Prota-friendly DXF', 'Axes + column rectangles on one COLUMNS layer, ready for ProtaStructure import.', esc(base) + '-whole-prota.dxf' + (multiFloor ? ' · ' + esc(base) + '-ground-floor-prota.dxf …' : '')) +
      exportCard('drawing', 'Structural drawing DXF', 'Walls, columns, beams and labels for visual checking.', esc(base) + '-whole-drawing.dxf' + (multiFloor ? ' · ' + esc(base) + '-ground-floor-drawing.dxf …' : '')) +
      exportCard('report-json', 'Calculation report (JSON)', 'The traced design: every number with value + source + formula + clause + inputs.', esc(base) + '-whole-report.json' + (multiFloor ? ' · ' + esc(base) + '-ground-floor-report.json …' : '')) +
      exportCard('bbs', 'Bar bending schedule (CSV)', 'The bar bending schedule (Phase H2): bar mark, member, shape, size, length, count and weight per bar.', esc(base) + '-whole-bbs.csv' + (multiFloor ? ' · ' + esc(base) + '-ground-floor-bbs.csv …' : '')) +
      '</div></div>' + wbShellClose(project, 'export', ctx);
    rootEl.innerHTML = html;

    bindWorkbench(rootEl, project, 'export', ctx);
    rootEl.querySelectorAll('[data-export-open]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openExportScopeModal(btn.getAttribute('data-export-open'));
      });
    });
    rootEl.querySelectorAll('[data-export-info]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openExportInfoModal(btn.getAttribute('data-export-info'));
      });
    });
  };

  /* ---------- Phase G: import from ProtaStructure (spec §15) ---------- */
  A2S.routes['app/import'] = function (rootEl, ctx) {
    injectStyle();
    var state = { model: null, checks: null, fileName: '', error: '', busy: false, fixedLog: [] };

    function render() {
      var html = '<div class="a2s-wrap">' +
        '<p><a class="a2s-btn" href="#/app">← Back to My projects</a></p>' +
        '<h1>Import from ProtaStructure</h1>' +
        '<div class="a2s-card"><p style="margin:0"><strong>Export IFC or SAF from ProtaStructure, then upload that file here.</strong></p>' +
        '<p style="margin:8px 0 0">ProtaStructure exports a model as <strong>IFC</strong> (2x3 Coordination View) and as <strong>SAF</strong> (Structural Analysis Format — an Excel .xlsx file), and imports both back. The native ProtaStructure project file (.pst) is proprietary — no other software can read it, so this site cannot import it. In ProtaStructure: File → Export → IFC, or Export → SAF, then upload the file below.</p>' +
        '<p class="a2s-muted" style="margin:8px 0 0">SAF is the better import where loads matter (it carries the analytical model — nodes, members, sections, loads); IFC carries the physical model (solids and properties). The imported model lives in its own project — it is never merged into another project.</p></div>' +
        '<div class="a2s-card"><div class="a2s-field"><label>IFC (.ifc) or SAF (.xlsx) file</label>' +
        '<input type="file" id="a2s-import-file" accept=".ifc,.xlsx" style="min-height:44px">' +
        '<div class="a2s-std">A .pst file, or any file that is not IFC/SAF, is rejected with a plain error naming the problem — never a silent partial import.</div></div>' +
        (state.busy ? '<p>Reading the file…</p>' : '') +
        (state.error ? '<div class="a2s-error">' + esc(state.error) + '</div>' : '') +
        '</div>';

      if (state.model) {
        var m = state.model;
        var counts = 'Columns ' + m.columns.length + ' · beams ' + m.beams.length + ' · slabs ' + m.slabs.length +
          ' · footings ' + m.footings.length + ' · stairs ' + m.stairs.length + ' · truss members ' + m.trussMembers.length +
          ' · storeys ' + m.storeys.length;
        html += '<div class="a2s-card"><h2 style="margin-top:0">Model read: ' + esc(state.fileName) + ' (' + esc(m.format.toUpperCase()) + ')</h2>' +
          '<p style="margin:0">' + esc(counts) + '</p>';
        if (m.unmapped.length) {
          html += '<div class="a2s-warn"><strong>' + m.unmapped.length + ' item(s) not imported:</strong><ul>';
          m.unmapped.forEach(function (u) { html += '<li>' + esc(u.type) + ' ' + esc(u.id) + ' — ' + esc(u.reason) + '</li>'; });
          html += '</ul></div>';
        } else html += '<p class="a2s-muted">Every member in the file was mapped — nothing was dropped silently.</p>';
        html += '</div>';

        if (state.checks) {
          var s = state.checks.summary;
          html += '<div class="a2s-card"><h2 style="margin-top:0">Model checks (mirroring ProtaStructure\u2019s Building Model Check)</h2>' +
            '<p style="margin:0"><strong>' + s.pass + ' pass · ' + s.fail + ' fail · ' + s.notChecked + ' not checked</strong> — every check is listed with its result below.</p>';
          state.checks.checks.forEach(function (c) {
            var word = c.status === 'pass' ? '✓ PASS' : (c.status === 'fail' ? '✗ FAIL' : '— NOT CHECKED');
            html += '<div class="' + (c.status === 'fail' ? 'a2s-warn' : 'a2s-info') + '"><strong>' + esc(c.check) + ' — ' + word + '.</strong> ' + esc(c.reason || '') +
              (c.items.length ? '<ul>' + c.items.slice(0, 5).map(function (it) { return '<li>' + esc(JSON.stringify(it)) + '</li>'; }).join('') + (c.items.length > 5 ? '<li>…and ' + (c.items.length - 5) + ' more</li>' : '') + '</ul>' : '') +
              (c.fix ? '<div class="a2s-fix-row"><button type="button" class="a2s-btn" data-fix="' + esc(c.fix.id) + '">' + esc(c.fix.label) + '</button></div>' : (c.status === 'fail' ? '<p class="a2s-muted" style="margin:4px 0 0">Needs the engineer — here is what is wrong and what to check; there is no safe automatic fix.</p>' : '')) +
              '</div>';
          });
          html += '</div>';
        }
        html += '<div class="a2s-card"><h2 style="margin-top:0">Design checks on the imported model</h2>' +
          '<p style="margin:0">Create the project, then run the site\u2019s own design checks on it (Loads → Beams → … → Report). Loads need the same gated inputs as any project — bearing pressure, wind speed, storey height — entered on the Loads/Footings/Stairs pages. The site re-runs its own checks (coefficient method + substitute frame, or the frame solver where the project selects it); it does not reproduce ProtaStructure\u2019s analysis results, so a model that passes here still needs its ProtaStructure analysis re-run after re-import.</p>' +
          '<div class="a2s-fix-row"><button type="button" class="a2s-btn a2s-btn-primary" data-create-project="1">Create project from this model</button></div></div>';
      }
      html += '</div>';
      // Stage 3 Item 4 — the mobile bottom nav.
      html += wbPublicMnavHTML(null);
      rootEl.innerHTML = html;
      wbBindPublicMnav(rootEl, ctx);

      var fileInput = rootEl.querySelector('#a2s-import-file');
      if (fileInput) {
        fileInput.addEventListener('change', function () {
          var file = fileInput.files && fileInput.files[0];
          if (!file) return;
          state.fileName = file.name;
          state.error = '';
          state.model = null;
          state.checks = null;
          state.fixedLog = [];
          var lower = file.name.toLowerCase();
          if (lower.endsWith('.pst')) {
            state.error = '“' + file.name + '” is a native ProtaStructure project file (.pst). It is proprietary and cannot be read by any other software. Export IFC or SAF from ProtaStructure and upload that file instead.';
            render();
            return;
          }
          if (!lower.endsWith('.ifc') && !lower.endsWith('.xlsx')) {
            state.error = '“' + file.name + '” is not an IFC or SAF file. Export IFC (.ifc) or SAF (.xlsx) from ProtaStructure and upload that file.';
            render();
            return;
          }
          state.busy = true;
          render();
          var reader = new FileReader();
          reader.onerror = function () { state.busy = false; state.error = 'Could not read “' + file.name + '”. Try the file again.'; render(); };
          reader.onload = function () {
            try {
              var model;
              if (lower.endsWith('.ifc')) {
                if (!A2S.modelimport || !A2S.modelimport.parseIFC) throw new Error('The importer is not loaded (js/modelimport.js).');
                model = A2S.modelimport.parseIFC(String(reader.result), file.name);
                finish(model);
              } else {
                if (!A2S.modelimport || !A2S.modelimport.parseSAFAsync) throw new Error('The importer is not loaded (js/modelimport.js).');
                var bytes = new Uint8Array(reader.result);
                A2S.modelimport.parseSAFAsync(bytes, file.name).then(finish).catch(function (e) {
                  state.busy = false;
                  state.error = e.message;
                  render();
                });
              }
            } catch (e) {
              state.busy = false;
              state.error = e.message;
              render();
            }
            function finish(model) {
              state.busy = false;
              state.model = model;
              try { state.checks = A2S.modelimport.modelChecks(model); }
              catch (e) { state.error = 'Model checks failed: ' + e.message; }
              render();
            }
          };
          if (lower.endsWith('.ifc')) reader.readAsText(file);
          else reader.readAsArrayBuffer(file);
        });
      }
      rootEl.querySelectorAll('[data-fix]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var fixId = btn.getAttribute('data-fix');
          try {
            var res = A2S.modelimport.applyModelFix(state.model, fixId);
            state.model = res.model;
            state.fixedLog.push(res.message);
            state.checks = A2S.modelimport.modelChecks(state.model);
            toast(ctx, res.message);
          } catch (e) { toast(ctx, 'Fix failed: ' + e.message); }
          render();
        });
      });
      rootEl.querySelectorAll('[data-create-project]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          try {
            var made = A2S.modelimport.toProject(state.model, 'Imported — ' + state.fileName);
            var project = made.project;
            storeAPI().saveProject(project);
            toast(ctx, 'Project created — opening the Loads page. Enter the bearing pressure, wind speed and storey height to run the design checks.');
            go(ctx, '#/app/project/' + project.id + '/loads');
          } catch (e) { toast(ctx, 'Could not create the project: ' + e.message); }
        });
      });
    }
    render();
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
      // Stage 3 Item 4 — the Stitch mobile settings header
      // ("Settings" + Reset) and the note that no account exists.
      // The desktop h1 is hidden at phone width (a2s-m-set-h1).
      var html = '<div class="a2s-wrap">' +
        '<div class="a2s-m-head"><a class="a2s-m-head-logo" href="#/app"><span class="material-symbols-outlined" aria-hidden="true">settings</span><span>Settings</span></a>' +
        '<span class="a2s-m-head-actions"><button type="button" class="a2s-btn" data-act="reset">Reset</button></span></div>' +
        // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
        // settings header: the "WORKSPACE PREFERENCES ·
        // LOCALSTORAGE" kicker and the full "Settings &
        // Engineering Defaults" title. The Design Code select,
        // Email field and Room Weights section are NOT restored
        // (H4 / §3.9 removals — EC2/ACI unimplemented, email
        // unused, room weights live in Design conditions).
        '<p class="a2s-kicker a2s-kicker-m-hide">Workspace Preferences · LocalStorage</p>' +
        '<h1 class="a2s-m-set-h1">Settings &amp; Engineering Defaults</h1>' +
        '<div class="a2s-card"><h2 style="margin-top:0">Profile</h2>' +
        '<p class="a2s-muted" style="margin-top:-4px">Engineer profile — stored in this browser only. No account or sign-in required.</p>' +
        '<div class="a2s-field"><label for="st-name">Name</label>' +
        '<input id="st-name" type="text" value="' + esc(profile.name) + '">' +
        '<p class="a2s-std">No standard set for the profile name.</p></div></div>' +
        // Removal Worker A (1 Jan 2027, H4 VERIFY FIRST) — the
        // Email field is gone (verified unused: no mailto:, no
        // email API). The Name field above stays (checker gate).
        '<div class="a2s-card"><h2 style="margin-top:0">Saved defaults</h2>' +
        '<p class="a2s-muted">These pre-fill New Project and the editor. Beyond-standard values warn by name but are always allowed.</p>' +
        // The 2-col compact grid at phone width (a2s-m-set-grid).
        '<div class="a2s-m-set-grid">' +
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
        // Removal Worker A (1 Jan 2027, H4 VERIFY FIRST — Design
        // code): verified — the engine/design is BS 8110-only
        // (no Eurocode 2 / ACI 318 anywhere in engine, analysis
        // or design; all clauses BS 8110). The select was a fake
        // choice and is gone; prefs.code stays 'BS 8110' from
        // the defaults, and the report page still shows it.
        '</div>';
      // Removal Worker A (1 Jan 2027, §3.9) — the Room weights
      // section (10 selects) is gone: the per-project room
      // weights live in Design conditions, where they are set
      // against the real rooms; the Settings page kept a second
      // copy with no rooms in view. STANDARDS.roomWeights and
      // the conditions modal are untouched.
      html += '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="a2s-btn a2s-btn-primary" data-act="save">Save settings</button>' +
        // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
        // settings page's "Reset Defaults" button, visible on
        // desktop too (it lived only in the mobile header). Same
        // the mobile button above. The desktop button is
        // desktop-only (a2s-desktop-only): the mobile header Reset
        // already covers the phone.
        '<button type="button" class="a2s-btn a2s-desktop-only" data-act="reset">Reset Defaults</button></div></div></div>';
      // Full-scan §3.9 — the bottom "Back to My projects" link
      // is removed (duplicate; the mobile header back link and
      // the bottom nav both go there).
      // Stage 3 Item 4 — the mobile bottom nav (Settings active).
      html += wbPublicMnavHTML('settings');
      rootEl.innerHTML = html;
      wbBindPublicMnav(rootEl, ctx);

      // Reset: back to the BS 8110 standards, saved immediately.
      rootEl.querySelectorAll('[data-act="reset"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          confirmDlg(ctx, 'Reset all saved defaults to the BS 8110 standards?', 'Reset').then(function (ok) {
            if (!ok) return;
            prefs = clone(STANDARDS);
            try { storeAPI().savePrefs(prefs); } catch (e) { toast(ctx, 'Could not reset settings: ' + e.message); return; }
            render();
            toast(ctx, 'Settings reset to the BS 8110 standards.');
          });
        });
      });

      rootEl.querySelector('#st-name').addEventListener('input', function (e) { profile.name = e.target.value; });
      rootEl.querySelectorAll('[data-pref]').forEach(function (input) {
        input.addEventListener('change', function () {
          var key = input.getAttribute('data-pref');
          if (key === 'maxSpan' || key === 'minSpan') prefs[key] = parseFloat(input.value) || 0;
          else if (key === 'colSize0') prefs.colSize[0] = parseInt(input.value, 10) || 225;
          else if (key === 'colSize1') prefs.colSize[1] = parseInt(input.value, 10) || 225;
          else if (key === 'beamSize0') prefs.beamSize[0] = parseInt(input.value, 10) || 225;
          else if (key === 'beamSize1') prefs.beamSize[1] = parseInt(input.value, 10) || 450;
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

  /* ---------- Bare stage routes + the "No project open" empty state ----------
   * Project scoping (1 Jan 2027): the mobile bottom nav and the
   * desktop nav point at BARE stage routes (#/app/editor,
   * #/app/checks, …), never at a project. A bare route restores the
   * OPEN project when one is recorded (continuity, not a leak —
   * the user chose that project) and renders the empty state when
   * none is open. No plan, no members, no counts, no FAIL status,
   * no tree, no tabs, no status-bar project figures — and the
   * flagship's name and figures never appear here. The only way
   * out of the empty state is an EXPLICIT choice: Projects, or the
   * labelled "Open the flagship example" button below.
   *
   * NOTE — #/app/settings is NOT a bare stage route: it is the
   * global Settings page (profile + saved defaults) and carries no
   * project data, so it needs no empty state. The project-scoped
   * settings surface is the conditions modal inside the project
   * shell, reached through #/app/project-settings below. */
  function wbNoProjectHTML(stageLabel, stageRoute) {
    return '<div class="a2s-wrap">' +
      '<div class="a2s-card" data-a2s-no-project>' +
      '<h1 style="margin-top:0">No project open</h1>' +
      '<p>Open a project to use the ' + esc(stageLabel) + ' — nothing is open right now, so there is no plan, no members and no checks to show.</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px">' +
      '<a class="a2s-btn a2s-btn-primary" href="#/app">Open Projects</a>' +
      '<button type="button" class="a2s-btn" data-act="open-flagship" data-stage="' + esc(stageRoute) + '">Open the flagship example</button>' +
      '<a class="a2s-btn" href="#/app/new">＋ New project</a>' +
      '</div></div></div>';
  }

  function wbBindNoProject(rootEl, ctx) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    rootEl.querySelectorAll('[data-act="open-flagship"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        // Explicit choice: opening the flagship from the empty
        // state is the user choosing it, so the project route it
        // lands on records it as the open project.
        var opened = null;
        try { opened = openExampleOnce('apartment-3storey'); } catch (e) { opened = null; }
        if (!opened) { toast(ctx, 'Could not open the example project.', 'error'); return; }
        go(ctx, '#/app/project/' + opened.id + '/' + (btn.getAttribute('data-stage') || 'editor'));
      });
    });
  }

  function bareStageRoute(stageRoute, stageLabel, mnavKey) {
    return function (rootEl, ctx) {
      injectStyle();
      var open = getOpenProject();
      if (open) {
        go(ctx, '#/app/project/' + open.id + '/' + stageRoute);
        return;
      }
      rootEl.innerHTML = wbNoProjectHTML(stageLabel, stageRoute) + wbPublicMnavHTML(mnavKey);
      wbBindPublicMnav(rootEl, ctx);
      wbBindNoProject(rootEl, ctx);
    };
  }

  // Every working route has a bare form: Editor, Checks, Detail,
  // Report, Issue, Export, Footings, Roof Truss, 3D Frame,
  // and the stage routes the shell links between (Loads, Beams,
  // Columns, Slabs, Stairs, Lateral, Detailing). There is no bare
  // audit form — the audit trail lives on the Issue page (§3.30).
  A2S.routes['app/editor'] = bareStageRoute('editor', 'Editor', 'editor');
  A2S.routes['app/checks'] = bareStageRoute('beams', 'Checks', 'checks');
  A2S.routes['app/detail'] = bareStageRoute('detailing', 'Detail', 'detail');
  A2S.routes['app/report'] = bareStageRoute('report', 'Report', null);
  A2S.routes['app/issue'] = bareStageRoute('issue', 'Issue report', null);
  A2S.routes['app/export'] = bareStageRoute('export', 'Export', null);
  A2S.routes['app/footings'] = bareStageRoute('footings', 'Footings', 'checks');
  A2S.routes['app/roof'] = bareStageRoute('roof', 'Roof Truss', 'checks');
  A2S.routes['app/frame'] = bareStageRoute('frame', '3D Frame', 'editor');
  A2S.routes['app/loads'] = bareStageRoute('loads', 'Loads', 'checks');
  A2S.routes['app/beams'] = bareStageRoute('beams', 'Beams', 'checks');
  A2S.routes['app/columns'] = bareStageRoute('columns', 'Columns', 'checks');
  A2S.routes['app/slabs'] = bareStageRoute('slabs', 'Slabs', 'checks');
  A2S.routes['app/stairs'] = bareStageRoute('stairs', 'Stairs', 'checks');
  A2S.routes['app/lateral'] = bareStageRoute('lateral', 'Lateral', 'checks');
  A2S.routes['app/detailing'] = bareStageRoute('detailing', 'Detailing', 'detail');
  // Project settings (the conditions modal in the shell): with a
  // project open, land on its editor and open the modal there;
  // with none open, the empty state.
  A2S.routes['app/project-settings'] = function (rootEl, ctx) {
    injectStyle();
    var open = getOpenProject();
    if (open) {
      wbState.openConditionsOnLoad = true;
      go(ctx, '#/app/project/' + open.id + '/editor');
      return;
    }
    rootEl.innerHTML = wbNoProjectHTML('Settings', 'editor') + wbPublicMnavHTML('settings');
    wbBindPublicMnav(rootEl, ctx);
    wbBindNoProject(rootEl, ctx);
  };

  A2S.viewsApp = {
    STANDARDS: STANDARDS,
    computeLayouts: computeLayouts,
    prefWarnings: prefWarnings,
    roomTypeFromText: roomTypeFromText,
    floorCountForStoreys: floorCountForStoreys,
    storeyCountOf: storeyCountOf,
    storeyLabel: storeyLabel,
    // Stage 3 Item 4 — shared by the public routes (views-public.js):
    // the mobile bottom nav (HTML + binding) and the real design run
    // for the landing preview card's longest-span trace. The trace
    // lookup returns the design entry for the longest-span beam in
    // the project (the real beam — B30 · 6.7 m on the flagship, not
    // Stitch's invented "B14 · 6.7 m"), or null when the run fails.
    // Worker 7 (landing retouch, 1 Jan 2027, D2) — exportBundle:
    // the landing "Preview Export" modal's real downloads (see
    // exportBundle above wbRunExportWhole).
    exportBundle: exportBundle,
    publicMnavHTML: wbPublicMnavHTML,
    bindPublicMnav: wbBindPublicMnav,
    designFor: computeDesignFor,
    longestBeamTrace: function (project) {
      try {
        var cached = wbDesignRun(project);
        var run = cached && cached.run;
        if (!run || !run.design || !run.design.beams) return null;
        var best = null;
        run.design.beams.forEach(function (b) {
          if (typeof b.L !== 'number') return;
          if (!best || b.L > best.L) best = b;
        });
        if (!best || !best.design) return null;
        return { id: best.id, floorIndex: best.floorIndex, L: best.L, b: best.b, h: best.h, pass: !!best.pass, design: best.design };
      } catch (e) { return null; }
    },
    // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the FAQ's
    // "View B14 Trace": the design entry for one named beam, or
    // null when the run fails or the beam is not in the design.
    // Same shape as longestBeamTrace; the figures are the engine's.
    beamTraceById: function (project, beamId) {
      try {
        var cached = wbDesignRun(project);
        var run = cached && cached.run;
        if (!run || !run.design || !run.design.beams) return null;
        var found = null;
        run.design.beams.forEach(function (b) { if (b.id === beamId) found = b; });
        if (!found || !found.design) return null;
        return { id: found.id, floorIndex: found.floorIndex, L: found.L, b: found.b, h: found.h, pass: !!found.pass, design: found.design };
      } catch (e) { return null; }
    },
    // Worker 3 follow-up, 1 Jan 2027 (E2) — the plan-origin datum
    // for user-facing member positions (wbFloorOriginCols above),
    // exported so the harness can check the Position readouts
    // against the same numbers the renderer uses. memberPopData
    // is the pop-up's data (wbMemberPopData); selectionPanelHTML
    // is the panel form of the same data (wbSelectionPanelHTML,
    // with its design run looked up inside).
    floorOriginCols: wbFloorOriginCols,
    floorOriginRun: wbFloorOriginRun,
    posText: wbPosText,
    memberPopData: wbMemberPopData,
    selectionPanelHTML: function (sel, project) {
      var cached = wbDesignRun(project);
      return wbSelectionPanelHTML(sel, cached, project);
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = A2S.viewsApp;
})();
