/* Arch2Struct MVP — js/migrate-flagship-rooms.js
 *
 * PREPARED MIGRATION — NOT APPLIED. BLOCKED on the owner's decision
 * (tracker E1/E2, 1 Jan 2027). Do NOT wire this into index.html, do
 * NOT call it from any route, do NOT run it, until the owner decides:
 * migrate the stored flagship copy to the new room data, or start
 * fresh from the example. This file is inert by itself: it touches
 * no storage, no DOM, no network, and nothing in the app imports or
 * calls it. It exists so the migration, when approved, is a reviewed
 * one-liner instead of a fresh invention.
 *
 * THE PROBLEM IT SOLVES (confirmed from the code, 1 Jan 2027 —
 * see test/verify-fix-round2-w2.cjs for the proof):
 *   - The Editor renders the OWNER'S STORED COPY of the flagship
 *     (id p-mybfeh5v-eguj01, created 31 Dec 2026 10:33 UTC — decoded
 *     from the id's base-36 timestamp), a JSON deep clone made by
 *     store.openExample() (js/store.js:199) at open time. Nothing
 *     ever refreshes a stored copy from the example data afterwards:
 *     store.getProject() (js/store.js:161) reads the localStorage
 *     user project first, and openExampleOnce() (js/views-app.js:
 *     7349) returns the EXISTING copy (renaming it only) instead of
 *     re-cloning. The copy therefore still carries the room data
 *     from BEFORE the Stage A room-label import fix (31 Dec ~15:52
 *     WAT) and the 1 Jan plan-drawing fix — every room 'Unlabelled',
 *     no project.roomLabels table at all.
 *   - The landing preview and the dashboard example card render the
 *     LIVE example data instead: views-public.js getExamples()
 *     returns A2S.data.EXAMPLES directly, and the preview renders
 *     EXAMPLES[0] with hideUnlabelledNames (views-public.js:517).
 *     That is why the preview shows the correct names while the
 *     Editor shows 'Unlabelled' on all three floors.
 *
 * WHAT THE MIGRATION DOES (rooms only — nothing else):
 *   1. Reads the stored flagship copy (p-mybfeh5v-eguj01) and the
 *      live EXAMPLES[0] ('apartment-3storey').
 *   2. Replaces ONLY project.storeys[i].rooms and project.roomLabels
 *      with deep clones of the example's (Ground 16 rooms, 10 named;
 *      First/Second 22 rooms, 14 named each).
 *   3. Preserves EVERYTHING else byte-for-byte in meaning: id, name,
 *      createdAt/updatedAt, status, prefs, overrides (hand walls,
 *      hand columns, moved columns, design overrides), analysis
 *      settings, transfer decisions, checker reviews, audit trail.
 *   4. Appends one audit entry (kind 'model'): "Migrated room data
 *      to the current flagship example …".
 *   5. Writes the result back with store.saveProject().
 * It does NOT touch walls, stairs, or any number/clause/standard/
 * default, and it does NOT touch the 0.95 vs 0.87 steel question.
 *
 * WHAT IT REFUSES (default-deny — a refusal is a report, not a
 * crash; the caller decides, the module never silently destroys):
 *   - the project is not a flagship copy (no sourceExampleId and
 *     the legacy name+fingerprint match fails) → refuses;
 *   - the example is not 'apartment-3storey' → refuses;
 *   - the stored copy carries HAND LABELS (a roomLabels entry
 *     that differs from the example's entry at the same floor +
 *     room index — an entry identical to the example's is
 *     example-supplied, never hand work) → refuses unless
 *     opts.allowHandLabelLoss is true, in which case the lost
 *     labels are listed in the report;
 *   - the stored copy carries per-room imposed-load overrides
 *     (analysis.settings.roomUses) → refuses unless
 *     opts.dropRoomUseOverrides is true, because those overrides
 *     are keyed by room index and the new rooms are not at the old
 *     indices (old copy: 14 ground / 17 first rooms per the live
 *     check; new data: 16 / 22). Dropped overrides are listed.
 *   - the copy already matches the example rooms + roomLabels →
 *     no-op ({ changed: false, alreadyCurrent: true }).
 *
 * WHAT IT REPORTS BUT DOES NOT FIX:
 *   - walls/stairs differ between the stored copy and the example
 *     (dryRun lists per-floor wall/stair counts). A rooms-only
 *     migration does NOT fix beam counts — the dashboard owner card
 *     showing 87 beams vs the engine's 91 (tracker A11) comes from
 *     the stored copy's WALLS, not its rooms, and stays until the
 *     owner separately decides a walls refresh. The migration must
 *     not be sold as fixing A11.
 *   - after migration the Editor still prints 'Unlabelled' on the
 *     rooms the drawing never named (Ground 6, First/Second 8 per
 *     floor). That is the drawing's own silence, not a defect —
 *     rooms the drawing did not name stay Unlabelled, never
 *     guessed — but the Editor, unlike the preview, does not hide
 *     the word (the Editor's renderPlan call passes no
 *     hideUnlabelledNames, js/views-app.js:9171). Whether the
 *     Editor should hide it too is a separate owner decision.
 *
 * HOW TO APPLY (only after the owner's decision — coordinator):
 *   1. Add <script src="js/migrate-flagship-rooms.js"></script>
 *      to index.html BEFORE js/views-app.js (it only defines
 *      A2S.migrateFlagshipRooms; it runs nothing on load).
 *   2. In the owner's browser, run ONCE (console, or a one-time
 *      dashboard-load call modelled on migrateStaleExampleNames):
 *        var store = A2S.store, ex = A2S.data.EXAMPLES[0];
 *        var stored = store.getProject('p-mybfeh5v-eguj01');
 *        var dry = A2S.migrateFlagshipRooms.dryRun(stored, ex);
 *        // read dry.blocked / dry.warnings; only proceed when empty
 *        var res = A2S.migrateFlagshipRooms.migrate(stored, ex, {});
 *        if (res.changed) store.saveProject(res.project);
 *   3. Verify (live browser, desktop AND 390px, all three floors):
 *      Editor room names match the example (Ground 10 named of 16;
 *      First/Second 14 named of 22); hand data intact (diff the
 *      before/after JSON on id/prefs/overrides/analysis); the
 *      engine still runs (74 columns / 91 beams on a FRESH copy —
 *      the stored copy's beam count is a separate, walls, question).
 *   4. Remove the script tag again, or leave the inert file: it
 *      never runs uncalled either way.
 *
 * UMD-style like js/labels.js: window.A2S.migrateFlagshipRooms in
 * the browser, module.exports in Node. Pure functions only — no
 * localStorage, no DOM, no Date except the audit timestamp.
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  var FLAGSHIP_EXAMPLE_ID = 'apartment-3storey';
  var STALE_FLAGSHIP_NAME = '3-Storey Apartment Block with Ground-Floor Parking';
  var CURRENT_FLAGSHIP_NAME = '2-Storey Apartment Block with Ground-Floor Parking';

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function deepEqual(a, b) {
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }

  function namedCount(rooms) {
    var n = 0;
    (rooms || []).forEach(function (r) { if (r && r.name && r.name !== 'Unlabelled') n++; });
    return n;
  }

  // Same legacy fingerprint as findExistingExampleCopy
  // (js/views-app.js): storey count + ground-floor wall count.
  function fingerprintMatches(p, ex) {
    if (!p || !ex) return false;
    if ((p.storeys || []).length !== (ex.storeys || []).length) return false;
    var pw = ((p.storeys[0] || {}).walls || []).length;
    var ew = ((ex.storeys[0] || {}).walls || []).length;
    return pw === ew && pw > 0;
  }

  function isFlagshipCopy(p, ex) {
    if (!p || !ex || ex.id !== FLAGSHIP_EXAMPLE_ID) return false;
    if (p.sourceExampleId === ex.id) return true;
    return (p.name === ex.name || p.name === STALE_FLAGSHIP_NAME || p.name === CURRENT_FLAGSHIP_NAME) &&
      fingerprintMatches(p, ex);
  }

  // Hand labels: a stored roomLabels entry the engineer changed
  // away from what the EXAMPLE gives that room. The comparison is
  // against the example's entry at the same floor + room index —
  // not against the entry's own `prev` — because the example
  // itself carries entries whose custom differs from prev.name
  // (STAIRWELL: custom 'STAIRWELL', prev.name 'Unlabelled' — named
  // from the stair flights, not from a drawing text). An entry
  // identical to the example's is example-supplied, never hand
  // work; an entry the example lacks, or one that differs from it,
  // is hand work that a wholesale replace would lose. (Room
  // indices may have shifted since the copy was cloned, so an
  // entry the example lacks at that index is treated as hand —
  // conservative: refuse, let the owner decide.)
  function findHandLabels(project, example) {
    var out = [];
    var byFloor = (project && project.roomLabels) || {};
    var exByFloor = (example && example.roomLabels) || {};
    Object.keys(byFloor).forEach(function (fi) {
      var floor = byFloor[fi] || {};
      Object.keys(floor).forEach(function (ri) {
        var e = floor[ri];
        if (!e || !e.type) return;
        var exEntry = (exByFloor[fi] || {})[ri];
        if (exEntry && deepEqual(e, exEntry)) return; // example-supplied
        var prevName = (e.prev && e.prev.name) || (e.prev && e.prev.type) || '';
        var shown = e.custom || e.type;
        var exShown = exEntry ? (exEntry.custom || exEntry.type) : '';
        out.push({ floor: Number(fi), room: Number(ri), shown: shown, drawingName: exShown || prevName || 'Unlabelled' });
      });
    });
    return out;
  }

  // Per-room imposed-load overrides, keyed by floor + room index
  // (analysis.settings.roomUses). Index-keyed: meaningless once the
  // rooms are replaced, because the new rooms sit at other indices.
  function findRoomUseOverrides(project) {
    var out = [];
    var ru = project && project.analysis && project.analysis.settings && project.analysis.settings.roomUses;
    if (!ru || typeof ru !== 'object') return out;
    Object.keys(ru).forEach(function (fi) {
      var byRoom = ru[fi] || {};
      Object.keys(byRoom).forEach(function (ri) {
        if (byRoom[ri] !== undefined && byRoom[ri] !== null && byRoom[ri] !== '') {
          out.push({ floor: Number(fi), room: Number(ri), use: byRoom[ri] });
        }
      });
    });
    return out;
  }

  function perFloorDiff(stored, example) {
    var out = [];
    var n = Math.max((stored.storeys || []).length, (example.storeys || []).length);
    for (var i = 0; i < n; i++) {
      var s = (stored.storeys || [])[i] || {};
      var e = (example.storeys || [])[i] || {};
      var sRooms = s.rooms || [], eRooms = e.rooms || [];
      out.push({
        floor: i,
        name: e.name || s.name || ('Floor ' + (i + 1)),
        roomsBefore: sRooms.length,
        roomsAfter: eRooms.length,
        namedBefore: namedCount(sRooms),
        namedAfter: namedCount(eRooms),
        roomsChanged: !deepEqual(sRooms, eRooms),
        wallsBefore: (s.walls || []).length,
        wallsAfter: (e.walls || []).length,
        wallsChanged: !deepEqual(s.walls || [], e.walls || []),
        stairsBefore: (s.stairs || []).length,
        stairsAfter: (e.stairs || []).length,
        stairsChanged: !deepEqual(s.stairs || [], e.stairs || [])
      });
    }
    return out;
  }

  // Dry run: the full diff + every refusal reason, without changing
  // anything. The caller reads this BEFORE deciding to migrate.
  function dryRun(stored, example) {
    var report = {
      isFlagshipCopy: false,
      exampleId: (example && example.id) || '',
      storedId: (stored && stored.id) || '',
      perFloor: [],
      handLabels: [],
      roomUseOverrides: [],
      wallsDiffer: false,
      stairsDiffer: false,
      alreadyCurrent: false,
      blocked: [],
      warnings: []
    };
    if (!stored || typeof stored !== 'object') { report.blocked.push('no stored project supplied'); return report; }
    if (!example || typeof example !== 'object') { report.blocked.push('no example supplied'); return report; }
    if (example.id !== FLAGSHIP_EXAMPLE_ID) {
      report.blocked.push('example is not the flagship (id ' + (example.id || '(none)') + ', want ' + FLAGSHIP_EXAMPLE_ID + ')');
      return report;
    }
    report.isFlagshipCopy = isFlagshipCopy(stored, example);
    if (!report.isFlagshipCopy) {
      report.blocked.push('stored project ' + (stored.id || '(no id)') + ' is not a flagship copy (no sourceExampleId, name+fingerprint do not match) — refusing to touch a non-flagship project');
      return report;
    }
    report.perFloor = perFloorDiff(stored, example);
    report.handLabels = findHandLabels(stored, example);
    report.roomUseOverrides = findRoomUseOverrides(stored);
    report.wallsDiffer = report.perFloor.some(function (f) { return f.wallsChanged; });
    report.stairsDiffer = report.perFloor.some(function (f) { return f.stairsChanged; });
    report.alreadyCurrent = report.perFloor.every(function (f) { return !f.roomsChanged; }) &&
      deepEqual(stored.roomLabels || {}, example.roomLabels || {});
    if (report.handLabels.length) {
      report.blocked.push(report.handLabels.length + ' hand label(s) on the stored copy would be lost by a wholesale roomLabels replace — pass allowHandLabelLoss:true only if the owner accepts losing them (they are listed in handLabels)');
    }
    if (report.roomUseOverrides.length) {
      report.blocked.push(report.roomUseOverrides.length + ' per-room imposed-load override(s) are keyed by room index and would point at the wrong rooms after the replace — pass dropRoomUseOverrides:true only if the owner accepts dropping them (they are listed in roomUseOverrides)');
    }
    if (report.wallsDiffer) {
      report.warnings.push('walls differ between the stored copy and the example — this rooms-only migration does NOT refresh walls, so beam counts (tracker A11: stored copy 87 beams vs engine 91) will NOT change; a walls refresh is a separate owner decision');
    }
    if (report.stairsDiffer) {
      report.warnings.push('stairs differ between the stored copy and the example — this migration does NOT refresh stairs');
    }
    if (report.alreadyCurrent) report.warnings.push('stored copy already carries the current example rooms + roomLabels — nothing to migrate');
    return report;
  }

  // The migration itself. Pure: returns a NEW project object (the
  // stored one untouched) plus the report. The caller writes it back
  // with store.saveProject() — only after the owner's decision.
  function migrate(stored, example, opts) {
    opts = opts || {};
    var report = dryRun(stored, example);
    if (report.blocked.length && !opts.allowHandLabelLoss && !opts.dropRoomUseOverrides) {
      return { changed: false, project: null, report: report };
    }
    // Opt-in overrides clear ONLY their own refusal; any other
    // refusal still blocks.
    var remaining = report.blocked.filter(function (b) {
      if (opts.allowHandLabelLoss && /hand label/.test(b)) return false;
      if (opts.dropRoomUseOverrides && /imposed-load override/.test(b)) return false;
      return true;
    });
    if (remaining.length) {
      report.blocked = remaining;
      return { changed: false, project: null, report: report };
    }
    if (report.alreadyCurrent) return { changed: false, project: null, report: report };
    var out = clone(stored);
    (example.storeys || []).forEach(function (exFloor, i) {
      if (!out.storeys[i]) out.storeys[i] = {};
      out.storeys[i].rooms = clone(exFloor.rooms || []);
    });
    out.roomLabels = clone(example.roomLabels || {});
    if (opts.dropRoomUseOverrides && out.analysis && out.analysis.settings) {
      delete out.analysis.settings.roomUses;
    }
    var by = opts.by || '';
    if (!by) {
      try {
        var s = out.analysis && out.analysis.settings;
        by = (s && s.engineerName) || '';
      } catch (e) { by = ''; }
    }
    var named = report.perFloor.map(function (f) { return f.namedAfter + ' named of ' + f.roomsAfter; }).join('; ');
    out.audit = Array.isArray(out.audit) ? out.audit.slice() : [];
    out.audit.push({
      at: new Date().toISOString(),
      by: (by || 'engineer'),
      kind: 'model',
      text: 'Migrated room data to the current flagship example rooms (' + named + ')' +
        (report.handLabels.length && opts.allowHandLabelLoss ? ' — ' + report.handLabels.length + ' hand label(s) lost by owner decision' : '') +
        (report.roomUseOverrides.length && opts.dropRoomUseOverrides ? ' — ' + report.roomUseOverrides.length + ' per-room load override(s) dropped by owner decision' : '')
    });
    if (out.audit.length > 200) out.audit.splice(0, out.audit.length - 200);
    return { changed: true, project: out, report: report };
  }

  var api = {
    FLAGSHIP_EXAMPLE_ID: FLAGSHIP_EXAMPLE_ID,
    isFlagshipCopy: isFlagshipCopy,
    findHandLabels: findHandLabels,
    findRoomUseOverrides: findRoomUseOverrides,
    dryRun: dryRun,
    migrate: migrate
  };

  if (typeof window !== 'undefined') {
    A2S.migrateFlagshipRooms = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
