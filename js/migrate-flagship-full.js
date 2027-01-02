/* Arch2Struct MVP — js/migrate-flagship-full.js
 *
 * FULL MIGRATION of the stored flagship copy — APPROVED by the
 * owner (1 Jan 2027 ~21:55 WAT: "do the migration"). This file is
 * INERT by itself: it touches no storage, no DOM, no network, and
 * nothing calls it except the one-time dashboard wiring
 * (migrateFlagshipStoredCopy, js/views-app.js). It exists so the
 * migration, when the site loads in the owner's browser, is a
 * reviewed, tested, once-only, idempotent pass — not a fresh
 * invention in his localStorage.
 *
 * THE PROBLEM IT SOLVES (confirmed from the code + fixtures —
 * see test/verify-fix-round2-w2.cjs, test/verify-fix-round2-w5.cjs,
 * test/verify-fix-round2-w10.cjs, test/verify-fix-round2-w2-full.cjs):
 *   - A stored flagship copy is a JSON deep clone made by
 *     store.openExample() at open time. Nothing ever refreshes a
 *     stored copy from the example data afterwards: getProject()
 *     reads the localStorage user project first, and
 *     openExampleOnce() returns the EXISTING copy instead of
 *     re-cloning. A copy therefore still carries the room data
 *     from BEFORE the Stage A room-label import fix and the
 *     1 Jan plan-drawing fix — every room 'Unlabelled', no
 *     project.roomLabels table at all (tracker E1).
 *   - A stored copy can also carry overrides.movedColumns
 *     { C40: { x: 23.15, y: -3.5 } } — C40 moved outside the
 *     footprint (tracker F3). applyOverrides re-runs rebuildBeams
 *     with C40 off its wall lines: each upper floor loses the 4
 *     beams incident to C40 and gains 2 merged beams (B8 10.1 m,
 *     B19 7.1 m), net −2 per upper floor, 91 → 87 beams
 *     (tracker A11/M7). The moved C40 also adds one x-line
 *     (23.15) and one y-line (−3.5) to the derived grid, so the
 *     grid reads A–K / rows 1–5 instead of A–J / 1–4.
 *   - The stored walls are byte-identical to the example walls
 *     (27/37/37) — the 87 comes from the moved override ONLY.
 *     The walls refresh below is belt-and-braces for any copy
 *     whose walls drifted; on the real copy it is a no-op.
 *   - C40 is a REAL continuing column at (20.7, 11.05) on First
 *     + Second floors in the example (225×225, PASS, worst
 *     0.868). This migration NEVER deletes C40 — it removes the
 *     MOVE (the override), restoring C40 to its real position.
 *
 * SCOPE — BY MATCH, NOT BY ONE ID (2 Jan 2027, fix round 3,
 * Worker 2 — GENERAL MIGRATION): the 1 Jan version of this
 * module targeted ONE hardcoded stored id, p-mybfeh5v-eguj01,
 * only. The 2 Jan ~00:49 WAT live re-check proved that copy
 * does NOT exist in the browser Chief actually uses
 * ("Project not found. It may have been deleted.") — the copy
 * he uses is p-mydlhhud-4a0ibk ("2-Storey Apartment Block with
 * Ground-Floor Parking", created 1 Jan 22:59:18 UTC), and it
 * was NEVER migrated: Editor rooms still 6/8/8 "Unlabelled",
 * C40 at (15.75, 5.35) on First/Second floors, NOT (20.7,
 * 11.05). This module now finds its targets at run time from
 * the stored data — every stored copy of the same flagship
 * content (same example id / same flagship content signature)
 * and every stored record with the old data shape — via
 * findTargets() + isFlagshipCopy() / hasOldFlagshipShape().
 * No stored id is hardcoded as a gate any more:
 * STORED_FLAGSHIP_ID survives only as the legacy known id of
 * the first copy, never as a refusal. See
 * test/verify-fix-round3-w2.cjs for the proof (fail-before on
 * the pre-fix tree: the old module refuses p-mydlhhud-4a0ibk).
 *
 * WHAT THE MIGRATION DOES (rooms + walls + C40 override):
 *   1. Reads EVERY stored flagship copy (findTargets: every
 *      stored project that matches the flagship by
 *      sourceExampleId, by name+fingerprint, or by the old data
 *      shape — see hasOldFlagshipShape) and the live
 *      EXAMPLES[0] ('apartment-3storey').
 *   2. Replaces ONLY, per floor: storeys[i].rooms,
 *      storeys[i].walls; and project.roomLabels — with deep
 *      clones of the example's. (Columns and grid are
 *      engine-derived from walls + overrides — storeys carry no
 *      columns/grid fields — so refreshing walls + clearing the
 *      move restores them: 74 columns, 91 beams, A–J / 1–4.)
 *   3. Deletes overrides.movedColumns.C40 ONLY. Any OTHER
 *      movedColumns entry is preserved exactly. If C40 was the
 *      only entry, the movedColumns key is removed.
 *   4. Preserves EVERYTHING else: id, name, createdAt/updatedAt,
 *      status, prefs, all other overrides (hand walls, hand
 *      columns, added columns, design overrides, removed ids),
 *      analysis settings, transfer decisions, checker reviews,
 *      audit trail.
 *   5. Appends one audit entry (kind 'model') describing the
 *      full migration.
 *   6. The wiring writes a backup of the pre-migration copy
 *      first (arch2struct.v1.projects.backup-<id>, one key per
 *      migrated copy), once — an existing backup is never
 *      overwritten — so the migration can be undone by hand.
 * It does NOT touch stairs (a stairs difference is reported as a
 * warning and left as stored — scope is rooms + walls + C40),
 * and it does NOT touch the 0.95 vs 0.87 steel question or bar
 * notation.
 *
 * WHAT IT REFUSES (default-deny — a refusal is a report, not a
 * crash; the caller decides, the module never silently destroys):
 *   - the stored project does not match the flagship at all
 *     (no sourceExampleId, no name+fingerprint match, no old
 *     data shape) → refuses; a non-flagship project is never
 *     touched. (2 Jan 2027 round 3: the old refusal on a
 *     non-matching stored ID is gone — the id was never the
 *     proof of flagship content, and it excluded the copy the
 *     owner actually uses.)
 *   - the project is not a flagship copy (no sourceExampleId and
 *     the legacy name+fingerprint match fails) → refuses;
 *   - the example is not 'apartment-3storey' → refuses;
 *   - the stored copy carries HAND LABELS (a roomLabels entry
 *     that differs from the example's entry at the same floor +
 *     room index) → refuses unless opts.allowHandLabelLoss;
 *   - the stored copy carries per-room imposed-load overrides
 *     (analysis.settings.roomUses) → refuses unless
 *     opts.dropRoomUseOverrides, because those overrides are
 *     keyed by room index and the new rooms are not at the old
 *     indices.
 *   - the copy already matches the example rooms + roomLabels +
 *     walls and carries no C40 move → no-op
 *     ({ changed: false, alreadyCurrent: true }).
 *
 * HOW IT RUNS (owner's browser, once, on next site load):
 *   - index.html loads this file BEFORE js/views-app.js.
 *   - The dashboard route runs migrateFlagshipStoredCopy() next
 *     to migrateStaleExampleNames(), inside try/catch: findTargets
 *     first, then dryRun per matching copy; if blocked or already
 *     current, nothing happens for that copy; if clear, the
 *     pre-migration copy is backed up (one key per id), migrate()
 *     runs, store.saveProject() writes the result. A failure
 *     anywhere leaves the stored copy untouched and never breaks
 *     load. The runner is also exposed as A2S.runFlagshipMigration
 *     and called from the central route dispatcher (js/app.js),
 *     so a deep-link migrates before its handler renders.
 *   - The push delivers code + wiring only. The migration runs
 *     in the owner's browser when he loads the site.
 *
 * UMD-style like js/migrate-flagship-rooms.js: window.A2S.
 * migrateFlagship in the browser, module.exports in Node. Pure
 * functions only — no localStorage, no DOM, no network, no Date
 * except the audit timestamp. Self-contained: it does not depend
 * on js/migrate-flagship-rooms.js (the rooms-only module stays
 * untouched as the record of the rooms-only step).
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  var FLAGSHIP_EXAMPLE_ID = 'apartment-3storey';
  // LEGACY known id (2 Jan 2027 round 3): the first stored flagship
  // copy, p-mybfeh5v-eguj01 (created 31 Dec 2026 10:33 UTC). It is
  // NOT a gate any more — the 2 Jan ~00:49 live re-check proved
  // that copy does not exist in the browser Chief uses, while the
  // copy he uses (p-mydlhhud-4a0ibk) was never migrated because
  // dryRun refused every other id. Scoping is by match now
  // (isFlagshipCopy / hasOldFlagshipShape / findTargets). The
  // export stays so existing callers and pins keep compiling.
  var STORED_FLAGSHIP_ID = 'p-mybfeh5v-eguj01';
  var STALE_FLAGSHIP_NAME = '3-Storey Apartment Block with Ground-Floor Parking';
  var CURRENT_FLAGSHIP_NAME = '2-Storey Apartment Block with Ground-Floor Parking';
  var BACKUP_KEY_PREFIX = 'arch2struct.v1.projects.backup-';
  var C40_HOME = { x: 20.7, y: 11.05 };

  function backupKeyFor(id) { return BACKUP_KEY_PREFIX + id; }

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

  // The OLD DATA SHAPE (2 Jan 2027 round 3): a stored record that
  // is the flagship content but carries none of the identity above
  // — e.g. a copy opened before sourceExampleId was stamped, then
  // renamed by hand, so neither the sourceExampleId nor the
  // name+fingerprint path matches. The anchor is the same legacy
  // fingerprint (storey count + ground-floor wall count) AND the
  // shape a pre-fix copy has: rooms never labelled (no roomLabels
  // table at all and every room on every floor still 'Unlabelled').
  // A moved C40 on its own is NOT enough to match: a renamed
  // flagship clone whose rooms are already named (or any other
  // 3-storey, 27-ground-wall project with a moved column called
  // C40) is not the old shape, and the migration must not claim
  // it — test/verify-fix-round2-w2-full.cjs section D pins exactly
  // that restraint (a renamed full clone with a moved C40 stays
  // untouched). A genuinely different project cannot match without
  // sharing the storey count, the exact ground-floor wall count,
  // AND the never-labelled rooms — and the hand label / room-use
  // refusals below still protect any user edits a match would
  // overwrite.
  function hasOldFlagshipShape(p, ex) {
    if (!p || !ex || ex.id !== FLAGSHIP_EXAMPLE_ID) return false;
    if (!fingerprintMatches(p, ex)) return false;
    var labels = p.roomLabels;
    var hasLabels = labels && typeof labels === 'object' && Object.keys(labels).length > 0;
    if (hasLabels) return false;
    var allUnlabelled = (p.storeys || []).length > 0 && (p.storeys || []).every(function (f) {
      return (f.rooms || []).every(function (r) { return !r || !r.name || r.name === 'Unlabelled'; });
    });
    return allUnlabelled;
  }

  // How a stored project matched, for the dry-run report:
  // 'sourceExampleId' | 'name+fingerprint' | 'old-shape' | null.
  function matchedBy(p, ex) {
    if (!p || !ex || ex.id !== FLAGSHIP_EXAMPLE_ID) return null;
    if (p.sourceExampleId === ex.id) return 'sourceExampleId';
    if ((p.name === ex.name || p.name === STALE_FLAGSHIP_NAME || p.name === CURRENT_FLAGSHIP_NAME) &&
      fingerprintMatches(p, ex)) return 'name+fingerprint';
    if (hasOldFlagshipShape(p, ex)) return 'old-shape';
    return null;
  }

  // Every stored project that is a flagship copy, by any match —
  // the migration's target list, found at run time from the stored
  // data. Built-ins are never targets. A match is returned even
  // when its dry run is blocked or already current: the caller
  // classifies (migrate / refuse-by-name / no-op) and reports
  // every matching instance, so a refused copy is named, never
  // silently skipped.
  function findTargets(projects, example) {
    var out = [];
    (Array.isArray(projects) ? projects : []).forEach(function (p) {
      if (!p || p.builtin) return;
      var dry = null;
      try { dry = dryRun(p, example); } catch (e) { return; }
      if (dry && dry.isMatch) out.push({ project: p, report: dry });
    });
    return out;
  }

  // Hand labels: a stored roomLabels entry the engineer changed
  // away from what the EXAMPLE gives that room. Same rule as the
  // rooms-only migration: an entry identical to the example's is
  // example-supplied, never hand work; an entry the example lacks,
  // or one that differs from it, is hand work a wholesale replace
  // would lose.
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

  // The moved-column overrides on the stored copy, split into the
  // C40 move (the defect) and everything else (hand work to keep).
  function findMovedColumns(project) {
    var mc = (project && project.overrides && project.overrides.movedColumns) || {};
    var c40 = null;
    var others = {};
    Object.keys(mc).forEach(function (id) {
      if (id === 'C40') c40 = clone(mc[id]);
      else others[id] = clone(mc[id]);
    });
    return { c40: c40, others: others };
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
      isMatch: false,
      matchedBy: null,
      exampleId: (example && example.id) || '',
      storedId: (stored && stored.id) || '',
      perFloor: [],
      handLabels: [],
      roomUseOverrides: [],
      wallsDiffer: false,
      stairsDiffer: false,
      c40Moved: false,
      c40Position: null,
      otherMovedColumns: {},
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
    report.matchedBy = matchedBy(stored, example);
    report.isMatch = report.isFlagshipCopy || report.matchedBy === 'old-shape';
    if (!report.isMatch) {
      report.blocked.push('stored project ' + (stored.id || '(no id)') + ' is not a flagship copy (no sourceExampleId, name+fingerprint do not match, no old data shape) — refusing to touch a non-flagship project');
      return report;
    }
    report.perFloor = perFloorDiff(stored, example);
    report.handLabels = findHandLabels(stored, example);
    report.roomUseOverrides = findRoomUseOverrides(stored);
    var moved = findMovedColumns(stored);
    report.c40Moved = !!moved.c40;
    report.c40Position = moved.c40 ? [moved.c40.x, moved.c40.y] : null;
    report.otherMovedColumns = moved.others;
    report.wallsDiffer = report.perFloor.some(function (f) { return f.wallsChanged; });
    report.stairsDiffer = report.perFloor.some(function (f) { return f.stairsChanged; });
    var roomsCurrent = report.perFloor.every(function (f) { return !f.roomsChanged; }) &&
      deepEqual(stored.roomLabels || {}, example.roomLabels || {});
    report.alreadyCurrent = roomsCurrent && !report.wallsDiffer && !report.c40Moved;
    if (report.handLabels.length) {
      report.blocked.push(report.handLabels.length + ' hand label(s) on the stored copy would be lost by a wholesale roomLabels replace — pass allowHandLabelLoss:true only if the owner accepts losing them (they are listed in handLabels)');
    }
    if (report.roomUseOverrides.length) {
      report.blocked.push(report.roomUseOverrides.length + ' per-room imposed-load override(s) are keyed by room index and would point at the wrong rooms after the replace — pass dropRoomUseOverrides:true only if the owner accepts dropping them (they are listed in roomUseOverrides)');
    }
    if (report.wallsDiffer) {
      report.warnings.push('walls differ between the stored copy and the example — this migration refreshes them from the example (columns and grid are engine-derived from walls + overrides, so the refresh restores them)');
    }
    if (report.c40Moved) {
      report.warnings.push('the stored copy carries a moved-column override for C40 at (' + moved.c40.x + ', ' + moved.c40.y + ') — this migration clears ONLY that move, restoring C40 to (' + C40_HOME.x + ', ' + C40_HOME.y + '); C40 itself is never deleted');
    }
    if (Object.keys(report.otherMovedColumns).length) {
      report.warnings.push(Object.keys(report.otherMovedColumns).length + ' other moved-column override(s) (' + Object.keys(report.otherMovedColumns).join(', ') + ') are preserved exactly — only C40 is cleared');
    }
    if (report.stairsDiffer) {
      report.warnings.push('stairs differ between the stored copy and the example — this migration does NOT refresh stairs (scope: rooms + walls + C40 override); they stay as stored');
    }
    if (report.alreadyCurrent) report.warnings.push('stored copy already carries the current example rooms + roomLabels + walls and no C40 move — nothing to migrate');
    return report;
  }

  // The migration itself. Pure: returns a NEW project object (the
  // stored one untouched) plus the report. The caller writes it back
  // with store.saveProject() — only after backing the old copy up.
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
      out.storeys[i].walls = clone(exFloor.walls || []);
    });
    out.roomLabels = clone(example.roomLabels || {});
    // Clear ONLY the C40 move. Any other movedColumns entry stays
    // exactly as stored; if C40 was the only entry, the key goes.
    if (out.overrides && out.overrides.movedColumns && out.overrides.movedColumns.C40) {
      delete out.overrides.movedColumns.C40;
      if (Object.keys(out.overrides.movedColumns).length === 0) delete out.overrides.movedColumns;
    }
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
      text: 'Migrated stored flagship copy to the current flagship example: rooms (' + named + '), walls refreshed' +
        (report.c40Moved ? ', moved-column override for C40 cleared — C40 restored to (' + C40_HOME.x + ', ' + C40_HOME.y + ')' : ', no C40 move to clear') +
        (Object.keys(report.otherMovedColumns).length ? ' — ' + Object.keys(report.otherMovedColumns).length + ' other moved-column override(s) preserved (' + Object.keys(report.otherMovedColumns).join(', ') + ')' : '') +
        (report.handLabels.length && opts.allowHandLabelLoss ? ' — ' + report.handLabels.length + ' hand label(s) lost by owner decision' : '') +
        (report.roomUseOverrides.length && opts.dropRoomUseOverrides ? ' — ' + report.roomUseOverrides.length + ' per-room load override(s) dropped by owner decision' : '')
    });
    if (out.audit.length > 200) out.audit.splice(0, out.audit.length - 200);
    return { changed: true, project: out, report: report };
  }

  var api = {
    FLAGSHIP_EXAMPLE_ID: FLAGSHIP_EXAMPLE_ID,
    STORED_FLAGSHIP_ID: STORED_FLAGSHIP_ID,
    BACKUP_KEY_PREFIX: BACKUP_KEY_PREFIX,
    C40_HOME: C40_HOME,
    backupKeyFor: backupKeyFor,
    isFlagshipCopy: isFlagshipCopy,
    hasOldFlagshipShape: hasOldFlagshipShape,
    matchedBy: matchedBy,
    findTargets: findTargets,
    findHandLabels: findHandLabels,
    findRoomUseOverrides: findRoomUseOverrides,
    findMovedColumns: findMovedColumns,
    dryRun: dryRun,
    migrate: migrate
  };

  if (typeof window !== 'undefined') {
    A2S.migrateFlagship = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
