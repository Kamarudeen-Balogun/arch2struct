/* Arch2Struct — room labels (js/labels.js)
 *
 * Pure module, zero dependencies, no DOM, no Date, no randomness.
 * A room label is the engineer's answer to "what is this room for?"
 * — picked by tapping the room on the cleaned plan (new project) or
 * on the editor plan, or GIVEN BY THE DRAWING itself. The owner's
 * drawing DOES carry room-name labels: it writes them as MTEXT on
 * the "dimension" layer (SITTING ROOM, KITCHEN, DINING, BEDROOM,
 * TERRACE, HELPER'S ROOM, GYM, PARKING, GENERAL LAUNDRY), and they
 * reach the rooms through the parser and engine.buildRooms, which
 * assigns each one to the room whose polygon contains it. A label
 * the drawing gave is stored like a hand-picked one (setLabel), so
 * it drives the same loads and survives save/reload/regenerate; a
 * hand label over it wins, and clearing the hand label restores the
 * drawing label. Rooms the drawing did not name stay 'Unlabelled' —
 * never guessed from size, shape, position or the DXF.
 *
 * A label feeds three things, all from this one table:
 *   1. imposed load — `use` is the BS 6399-1 Table 1 use key the
 *      analysis module already carries (see js/analysis.js IMPOSED).
 *      Every room within a self-contained dwelling is category A,
 *      1.5 kN/m² — sitting, dining, bedroom, kitchen, toilet and a
 *      store room inside the dwelling are all part of the dwelling
 *      unit. A corridor / hall WITHIN a dwelling is the same
 *      category A value (1.5); a SHARED corridor in a block of flats
 *      is C3, 3.0 kN/m² — a label never assumes shared; the Loads
 *      page room-use override is the correction path, and the picker
 *      says so. A stairwell follows the project's stair-use setting
 *      ('shared-stair' 3.0 for the flagship's shared stairs, else
 *      'dwelling' 1.5 for a stair within one dwelling — BS 6399-1
 *      Table 1, a stair within a dwelling takes the floor value).
 *      No label maps to 'parking-G' or 'other': those have no
 *      verified default and must never be guessed.
 *   2. column placement — `weight` is the aesthetic weight the
 *      placement engine already uses (3 High / 2 Medium / 1 Low).
 *      Stairwell and Store are Low (1), like Corridor and
 *      Kitchen/Toilet: circulation and small service rooms. A
 *      labelled room's type drives the engine's room weight; an
 *      unlabelled room keeps weight 2 (Medium), never a guessed
 *      weight.
 *   3. readable drawings — the room's name (the label, or a typed
 *      custom name) is what the plan view and the drawing DXF show.
 *
 * Storage: project.roomLabels = { [floorIndex]: { [roomIndex]:
 * { type, custom, prev } } } — `custom` is '' for a standard label
 * (the name IS the type); `prev` is the room's pre-label state
 * (drawing-derived type + name), saved on first write so clearing a
 * label restores what the drawing said. Labels live on the project
 * object, so store.js persistence + per-project isolation come free:
 * a label never leaks into another project or into the examples.
 * Room indices are stable for a project's life — buildRooms runs
 * once at upload and sorts largest-first — so an index stays the
 * same room.
 *
 * UMD-style like js/engine.js: window.A2S.labels in the browser,
 * module.exports in Node.
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  // The room types a room can be labelled with. `use` is the
  // BS 6399-1 Table 1 use key ('stairUse' is not a use key — see
  // useKeyForType); `picker` is the button text in the picker.
  var ROOM_TYPES = {
    'Sitting Room': { weight: 3, use: 'dwelling', picker: 'Sitting Room (living room)' },
    'Dining': { weight: 3, use: 'dwelling', picker: 'Dining' },
    'Bedroom': { weight: 2, use: 'dwelling', picker: 'Bedroom' },
    'Kitchen': { weight: 1, use: 'dwelling', picker: 'Kitchen' },
    'Toilet': { weight: 1, use: 'dwelling', picker: 'Toilet' },
    'Corridor': { weight: 1, use: 'dwelling-corridor', picker: 'Corridor' },
    'Hall': { weight: 2, use: 'dwelling-corridor', picker: 'Hall' },
    'Stairwell': { weight: 1, use: 'stairUse', picker: 'Stairwell' },
    'Store': { weight: 1, use: 'dwelling', picker: 'Store' },
    'Unlabelled': { weight: 2, use: null, picker: 'Leave unlabelled' }
  };
  var PICKER_ORDER = ['Sitting Room', 'Dining', 'Bedroom', 'Kitchen', 'Toilet', 'Corridor', 'Hall', 'Stairwell', 'Store'];
  var WEIGHT_LABEL = { 3: 'High', 2: 'Medium', 1: 'Low' };

  function typeInfo(type) {
    return ROOM_TYPES[type] || ROOM_TYPES['Unlabelled'];
  }

  function weightLabel(w) { return WEIGHT_LABEL[w] || 'Medium'; }

  // BS 6399-1 Table 1 use key for a room type, or null when the type
  // carries no use (Unlabelled / unknown — the floor use applies).
  // A Stairwell follows the project's stair-use setting: 'shared-stair'
  // (3.0 kN/m², category C3) when the stairs are shared, else
  // 'dwelling' (1.5 kN/m², a stair within one dwelling).
  function useKeyForType(type, stairUse) {
    var info = ROOM_TYPES[type];
    if (!info || !info.use) return null;
    if (info.use === 'stairUse') return stairUse === 'shared-stair' ? 'shared-stair' : 'dwelling';
    return info.use;
  }

  // Room type from a label's words (a DXF TEXT or a typed name).
  // Same words as the engine's roomTypeFromLabel, plus stair and
  // store. Stair is checked before corridor/hall (a "stair hall" is
  // a stairwell); `\bstore\b` has a word boundary so "storey" never
  // matches. A name matching nothing keeps its name on the drawings
  // but its type stays 'Unlabelled' — no use is ever inferred from
  // a name.
  function typeFromName(text) {
    var t = String(text || '').toLowerCase();
    if (/(sitting|lounge|parlour|parlor|living)/.test(t)) return 'Sitting Room';
    if (/dining/.test(t)) return 'Dining';
    if (/(bedroom|\bbed\b|bed\s*\d)/.test(t)) return 'Bedroom';
    if (/kitchen/.test(t)) return 'Kitchen';
    if (/(toilet|bath|wc|restroom)/.test(t)) return 'Toilet';
    if (/\bstair/.test(t)) return 'Stairwell';
    if (/(corridor|passage|hallway|lobby)/.test(t)) return 'Corridor';
    if (/\bstore\b/.test(t)) return 'Store';
    if (/\bhall\b/.test(t)) return 'Hall';
    return 'Unlabelled';
  }

  function roomAt(project, fi, ri) {
    if (!project || !Array.isArray(project.storeys)) return null;
    var floor = project.storeys[fi];
    if (!floor || !Array.isArray(floor.rooms)) return null;
    return floor.rooms[ri] || null;
  }

  function labelsFor(project, fi) {
    if (!project) return null;
    project.roomLabels = project.roomLabels || {};
    var key = String(fi);
    project.roomLabels[key] = project.roomLabels[key] || {};
    return project.roomLabels[key];
  }

  function getLabel(project, fi, ri) {
    if (!project || !project.roomLabels) return null;
    var byFloor = project.roomLabels[String(fi)];
    if (!byFloor) return null;
    return byFloor[String(ri)] || null;
  }

  // Label a room. Returns true when the label was applied, false
  // when the floor/room does not exist or the type is unknown (never
  // throws, never invents). Type 'Unlabelled' clears the label.
  // Mutates the room's type/name and stores the label (with `prev`,
  // the drawing-derived state, saved on first write only).
  function setLabel(project, fi, ri, type, customName) {
    var room = roomAt(project, fi, ri);
    if (!room) return false;
    if (!ROOM_TYPES[type]) return false;
    if (type === 'Unlabelled') return clearLabel(project, fi, ri);
    var byFloor = labelsFor(project, fi);
    var existing = byFloor[String(ri)];
    var entry = existing || { type: type, custom: '', prev: { type: room.type || 'Unlabelled', name: room.name || 'Unlabelled' } };
    entry.type = type;
    entry.custom = String(customName || '');
    byFloor[String(ri)] = entry;
    room.type = type;
    room.name = entry.custom || type;
    return true;
  }

  // Clear a room's label: the stored entry is deleted and the room
  // goes back to what the drawing said (`prev`, or 'Unlabelled'
  // when nothing was recorded). A hand label over a drawing label
  // restores the DRAWING ENTRY as well as the room — deleting it
  // here would show the drawing label on screen but lose it on the
  // next Regenerate, which re-applies only stored entries. Returns
  // true when a room exists.
  function clearLabel(project, fi, ri) {
    var room = roomAt(project, fi, ri);
    if (!room) return false;
    var existing = getLabel(project, fi, ri);
    var prev = (existing && existing.prev) || null;
    // A drawing-derived label (the entry was never hand-modified:
    // it still says what the drawing said) clears to Unlabelled —
    // the engineer explicitly unlabelled it.
    var isDrawingLabel = !!existing && !!prev &&
      existing.type === prev.type &&
      (existing.custom || existing.type) === (prev.name || prev.type);
    if (isDrawingLabel) {
      if (project.roomLabels && project.roomLabels[String(fi)]) {
        delete project.roomLabels[String(fi)][String(ri)];
      }
      room.type = 'Unlabelled'; room.name = 'Unlabelled';
      return true;
    }
    if (prev && (prev.type !== 'Unlabelled' || (prev.name && prev.name !== 'Unlabelled'))) {
      // A hand label over a drawing label: restore the drawing label
      // and its entry.
      var byFloor = labelsFor(project, fi);
      byFloor[String(ri)] = {
        type: prev.type,
        custom: (prev.name && prev.name !== prev.type) ? prev.name : '',
        prev: { type: prev.type, name: prev.name || prev.type }
      };
      room.type = prev.type;
      room.name = prev.name || prev.type;
      return true;
    }
    // A hand label over an unlabelled room: delete the entry, the
    // room goes back to Unlabelled.
    if (project.roomLabels && project.roomLabels[String(fi)]) {
      delete project.roomLabels[String(fi)][String(ri)];
    }
    room.type = 'Unlabelled';
    room.name = 'Unlabelled';
    return true;
  }

  // Re-apply every stored label to the project's rooms. Idempotent:
  // only rooms with a stored label are touched, out-of-range indices
  // are skipped silently, and it never crashes or invents. Call it
  // defensively wherever a project is loaded for design, so a label
  // stored on the project always shows on the rooms it names.
  function applyLabels(project) {
    if (!project || !project.roomLabels) return project;
    Object.keys(project.roomLabels).forEach(function (fi) {
      var byFloor = project.roomLabels[fi] || {};
      Object.keys(byFloor).forEach(function (ri) {
        var entry = byFloor[ri];
        if (!entry || !entry.type) return;
        var room = roomAt(project, Number(fi), Number(ri));
        if (!room) return;
        if (entry.type === 'Unlabelled') {
          // A drawing name with no known type (GYM, HELPER'S ROOM,
          // TERRACE): the room keeps its name — only the type stays
          // Unlabelled. Without this a Regenerate would wipe the
          // name, because the rebuilt room has no label text to
          // re-derive it from.
          if (entry.custom) room.name = entry.custom;
          return;
        }
        room.type = entry.type;
        room.name = entry.custom || entry.type;
      });
    });
    return project;
  }

  function displayName(room) {
    if (!room) return 'Unlabelled';
    return room.name || room.type || 'Unlabelled';
  }

  // How many rooms on a floor carry a label (for the "Labelled N of
  // M rooms" counter). Counts stored labels whose room still exists.
  function labelledCount(project, fi) {
    var floor = project && Array.isArray(project.storeys) ? project.storeys[fi] : null;
    var rooms = (floor && floor.rooms) || [];
    var n = 0;
    rooms.forEach(function (room, ri) {
      if (getLabel(project, fi, ri)) n++;
    });
    return { labelled: n, total: rooms.length };
  }

  var labels = {
    ROOM_TYPES: ROOM_TYPES,
    PICKER_ORDER: PICKER_ORDER,
    typeInfo: typeInfo,
    weightLabel: weightLabel,
    useKeyForType: useKeyForType,
    typeFromName: typeFromName,
    getLabel: getLabel,
    setLabel: setLabel,
    clearLabel: clearLabel,
    applyLabels: applyLabels,
    displayName: displayName,
    labelledCount: labelledCount
  };

  if (typeof window !== 'undefined') {
    A2S.labels = labels;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = labels;
  }
})();
