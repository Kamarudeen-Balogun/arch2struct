/* Arch2Struct MVP — js/data.js
 * Sample projects: WALLS + ROOMS ONLY. Columns and beams are NEVER stored
 * here — the engine (js/engine.js) computes them from these walls+rooms.
 * Every figure the UI shows comes from generateLayout() output.
 *
 * Room dims follow the project brief where the wall layout allows; where a
 * loop differs slightly (e.g. Kitchen 2.5 x 3.4 m in the bungalow) the room
 * polygon is the honest loop, not the brief figure.
 *
 * UMD-style: window.A2S.data in the browser, module.exports in Node.
 */
(function () {
  'use strict';

  // BS 8110 standards (never invented — see ARCHITECTURE.md).
  var STANDARDS = {
    maxSpan: 6.0,          // m, BS 8110
    minSpan: 2.5,          // m
    colSize: [225, 225],   // mm
    beamSize: [225, 450],  // mm
    code: 'BS 8110',
    spanDepth: { cantilever: 7, simplySupported: 20, continuous: 26 },
    roomWeights: {
      'Sitting Room': 3, 'Dining': 3, 'Bedroom': 2, 'Kitchen': 1,
      'Toilet': 1, 'Corridor': 1, 'Hall': 2, 'Unlabelled': 2
    }
  };

  function defaultPrefs() {
    return {
      maxSpan: STANDARDS.maxSpan,
      minSpan: STANDARDS.minSpan,
      colSize: STANDARDS.colSize.slice(),
      beamSize: STANDARDS.beamSize.slice(),
      code: STANDARDS.code,
      roomWeights: {
        'Sitting Room': 3, 'Dining': 3, 'Bedroom': 2, 'Kitchen': 1,
        'Toilet': 1, 'Corridor': 1, 'Hall': 2, 'Unlabelled': 2
      }
    };
  }

  // -- helpers -------------------------------------------------------------
  function W(x1, y1, x2, y2) { return { x1: x1, y1: y1, x2: x2, y2: y2 }; }
  function R(name, type, polygon, labelAt) {
    return { name: name, type: type, polygon: polygon, labelAt: labelAt };
  }
  function rect(x1, y1, x2, y2) {
    return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  }

  // -- 3-bedroom bungalow (12 x 9 m) ---------------------------------------
  // Engine reproduces: 18 columns, 26 beam spans, longest span 5.6 m.
  // The 5.6 m span is the right-hand wall, (12, 3.4) - (12, 9): no wall
  // meets the right edge between y = 3.4 and y = 9, so nothing splits it.
  // Wall positions reworked 30 Dec 2026 so no span is under the 2.5 m min
  // (shortest span 2.5 m): the old 1.0 m passage wall (x = 11, 1.0 m from
  // the corner) and 1.1 m corridor (y 3.4-4.5) are gone. The sitting room
  // is 4.0 x 5.9 m — the brief's 5.0 x 4.5 did not fit the min-span rule.
  var BUNGALOW_WALLS = [
    W(0, 0, 12, 0), W(12, 0, 12, 9), W(12, 9, 0, 9), W(0, 9, 0, 0),
    W(4, 0, 4, 9),        // sitting / dining divider
    W(6.5, 0, 6.5, 9),    // dining / kitchen divider
    W(9, 0, 9, 6.5),      // passage wall (stops at y = 6.5, so the
                          // right edge keeps its 5.6 m span)
    W(0, 3.4, 12, 3.4),   // dining / kitchen top (full width)
    W(0, 5.9, 4, 5.9),    // sitting-room top
    W(6.5, 6.5, 9, 6.5)   // upper band divider
  ];
  var BUNGALOW_ROOMS = [
    R('Sitting Room', 'Sitting Room', rect(0, 0, 4, 5.9), [2, 2.95]),
    R('Dining', 'Dining', rect(4, 0, 6.5, 3.4), [5.25, 1.7]),
    R('Kitchen', 'Kitchen', rect(6.5, 0, 9, 3.4), [7.75, 1.7]),
    R('Toilet', 'Toilet', rect(9, 0, 12, 3.4), [10.5, 1.7]),
    R('Corridor', 'Corridor', rect(4, 3.4, 12, 5.9), [8, 4.65]),
    R('Bedroom 1', 'Bedroom', rect(0, 5.9, 4, 9), [2, 7.45]),
    R('Bedroom 2', 'Bedroom', rect(4, 5.9, 6.5, 9), [5.25, 7.45]),
    R('Bedroom 3', 'Bedroom', rect(6.5, 6.5, 12, 9), [9.25, 7.75])
  ];
  var BUNGALOW_FLOOR = {
    name: 'Ground floor', level: 0, height: 3.0,
    walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS
  };

  // -- Duplex (12 x 9 m, 2 storeys) ----------------------------------------
  // Open-plan ground floor: sitting and dining flow together with no
  // column inside either room. Same structural walls both floors, so all
  // 14 columns continue. Engine reproduces: 14/14 columns.
  // Walls reworked 30 Dec 2026 so no span is under the 2.5 m min
  // (shortest span 2.5 m; longest is now 5.5 m): the old stair divider
  // at x = 11 sat 1.0 m from the corner.
  var DUPLEX_WALLS = [
    W(0, 0, 12, 0), W(12, 0, 12, 9), W(12, 9, 0, 9), W(0, 9, 0, 0),
    W(4, 0, 4, 9), W(6.5, 0, 6.5, 9), W(0, 4, 12, 4),
    W(9.5, 6.5, 9.5, 9)   // stair / toilet divider, upper band only
  ];
  var DUPLEX_GROUND_ROOMS = [
    R('Sitting Room', 'Sitting Room', rect(0, 0, 4, 4), [2, 2]),
    R('Dining', 'Dining', rect(4, 0, 6.5, 4), [5.25, 2]),
    R('Kitchen', 'Kitchen', rect(6.5, 0, 12, 4), [9.25, 2]),
    R('Guest Bedroom', 'Bedroom', rect(0, 4, 4, 9), [2, 6.5]),
    R('Bedroom', 'Bedroom', rect(4, 4, 6.5, 9), [5.25, 6.5]),
    R('Toilet', 'Toilet', rect(6.5, 4, 9.5, 6.5), [8, 5.25]),
    R('Stair', 'Corridor', rect(9.5, 4, 12, 9), [10.75, 6.5])
  ];
  var DUPLEX_FIRST_ROOMS = [
    R('Bedroom 1', 'Bedroom', rect(0, 0, 4, 4), [2, 2]),
    R('Bedroom 2', 'Bedroom', rect(4, 0, 6.5, 4), [5.25, 2]),
    R('Bedroom 3', 'Bedroom', rect(6.5, 0, 12, 4), [9.25, 2]),
    R('Landing', 'Corridor', rect(0, 4, 12, 9), [6, 6.5]),
    R('Bathroom', 'Toilet', rect(6.5, 4, 9.5, 6.5), [8, 5.25])
  ];

  // -- Terrace house (6 x 10 m, 2 storeys, party walls) --------------------
  // Narrow plan; the long side walls (x = 0 and x = 6) are party walls
  // shared with the neighbouring houses. Same walls both floors.
  // Engine reproduces: 11/11 columns.
  var TERRACE_WALLS = [
    W(0, 0, 6, 0), W(6, 0, 6, 10), W(6, 10, 0, 10), W(0, 10, 0, 0),
    W(0, 4, 6, 4), W(0, 7, 6, 7), W(3, 4, 3, 10)
  ];
  var TERRACE_GROUND_ROOMS = [
    R('Sitting Room', 'Sitting Room', rect(0, 0, 6, 4), [3, 2]),
    R('Dining', 'Dining', rect(0, 4, 6, 7), [3, 5.5]),
    R('Kitchen', 'Kitchen', rect(0, 7, 3, 10), [1.5, 8.5]),
    R('Toilet', 'Toilet', rect(3, 7, 6, 9), [4.5, 8])
  ];
  var TERRACE_FIRST_ROOMS = [
    R('Bedroom 1', 'Bedroom', rect(0, 0, 6, 4), [3, 2]),
    R('Bedroom 2', 'Bedroom', rect(0, 4, 6, 7), [3, 5.5]),
    R('Bathroom', 'Toilet', rect(0, 7, 3, 10), [1.5, 8.5]),
    R('Bedroom 3', 'Bedroom', rect(3, 7, 6, 10), [4.5, 8.5])
  ];

  // -- L-shaped bungalow ----------------------------------------------------
  // Footprint: 12 m x 5 m foot plus a 5.6 m wide tower to 9 m deep.
  // Engine reproduces: 15 columns, longest span 5.6 m (bottom edge
  // (0, 0) - (5.6, 0), left edge (0, 3.4) - (0, 9), and the tower
  // divider (3, 3.4) - (3, 9) are all 5.6 m).
  var LSHAPE_WALLS = [
    W(0, 0, 12, 0), W(12, 0, 12, 5), W(12, 5, 5.6, 5),
    W(5.6, 5, 5.6, 9), W(5.6, 9, 0, 9), W(0, 9, 0, 0),
    W(5.6, 0, 5.6, 5),   // tower / foot divider
    W(0, 3.4, 3, 3.4),   // sitting top
    W(3, 3.4, 3, 9),     // tower bedroom divider
    W(8.5, 0, 8.5, 5),   // dining / kitchen divider
    W(5.6, 2.5, 12, 2.5) // foot band divider
  ];
  var LSHAPE_ROOMS = [
    R('Sitting Room', 'Sitting Room', rect(0, 0, 5.6, 3.4), [2.8, 1.7]),
    R('Dining', 'Dining', rect(5.6, 0, 12, 2.5), [8.8, 1.25]),
    R('Kitchen', 'Kitchen', rect(5.6, 2.5, 12, 5), [8.8, 3.75]),
    R('Bedroom 1', 'Bedroom', rect(0, 3.4, 3, 7), [1.5, 5.2]),
    R('Toilet', 'Toilet', rect(0, 7, 2, 9), [1, 8]),
    R('Bedroom 2', 'Bedroom', rect(3, 3.4, 5.6, 9), [4.3, 6.2])
  ];

  // -- First-floor hall over open ground floor (12 x 9 m, 2 storeys) -------
  // The first-floor hall (12 x 3.5 m) sits over the open ground floor. Its
  // north beam runs (2.5, 3.5) - (9.5, 3.5): 7.0 m with no intermediate
  // column on the ground floor, so a new column C18 starts at first floor
  // at (6, 3.5), splitting it 3.5 + 3.5 m. C18 is valid only because the
  // ground-floor spine beam on x = 6 passes directly under it (the beam
  // (6, 0) - (6, 6) covers y = 3.5). C2 (2.5, 0) stops where the hall
  // opens above: upstairs the hall runs clear across the front, so the
  // ground-floor front column has no column above it — shown as a ghost.
  // Reworked 30 Dec 2026: the old 8.0 m figures could not be clean — the
  // end stubs sat 2.0 m from the outer walls and the corridor band was
  // 1.0 m deep, so spans under the 2.5 m min were forced (exhaustive
  // search, 2,304 combos, 0 pass). The new 7.0 m beam sits 2.5 m from
  // each outer wall and the corridor band is 2.5 m deep, so every span
  // is within 2.5–6.0 m on both floors. Engine reproduces: 17/17
  // columns, 22 beams ground / 24 first, longest 6.0 m, shortest 2.5 m,
  // one new (C18), one discontinued (C2).
  var HALL_GROUND_WALLS = [
    W(0, 0, 12, 0), W(12, 0, 12, 9), W(12, 9, 0, 9), W(0, 9, 0, 0),
    W(6, 0, 6, 9),        // corridor spine — the transfer beam under C18
    W(2.5, 0, 2.5, 3.5), W(9.5, 0, 9.5, 3.5),  // hall-beam end stubs
    W(0, 6, 12, 6),      // upper band divider (corridor / bedrooms)
    W(2.5, 6, 2.5, 9), W(9.5, 6, 9.5, 9)       // bedroom dividers
  ];
  var HALL_FIRST_WALLS = [
    W(0, 0, 12, 0), W(12, 0, 12, 9), W(12, 9, 0, 9), W(0, 9, 0, 0),
    W(6, 0, 6, 9),
    W(9.5, 0, 9.5, 3.5),  // down-stub: hall-beam end (ground has the pair)
    W(2.5, 3.5, 2.5, 6),  // up-stub: no column at (2.5, 0) up here, so C2 stops below
    W(0, 6, 12, 6),
    W(2.5, 6, 2.5, 9), W(9.5, 6, 9.5, 9),
    W(2.5, 3.5, 9.5, 3.5) // hall north beam: 7.0 m, split 3.5 + 3.5 by C18
  ];
  var HALL_GROUND_ROOMS = [
    R('Sitting Room', 'Sitting Room', rect(0, 0, 6, 3.5), [3, 1.75]),
    R('Dining', 'Dining', rect(6, 0, 12, 3.5), [9, 1.75]),
    R('Corridor', 'Corridor', rect(0, 3.5, 12, 6), [6, 4.75]),
    R('Kitchen', 'Kitchen', rect(0, 6, 2.5, 9), [1.25, 7.5]),
    R('Bedroom 1', 'Bedroom', rect(2.5, 6, 6, 9), [4.25, 7.5]),
    R('Bedroom 2', 'Bedroom', rect(6, 6, 9.5, 9), [7.75, 7.5]),
    R('Toilet', 'Toilet', rect(9.5, 6, 12, 9), [10.75, 7.5])
  ];
  var HALL_FIRST_ROOMS = [
    R('Hall', 'Hall', rect(0, 0, 12, 3.5), [6, 1.75]),
    R('Corridor', 'Corridor', rect(0, 3.5, 12, 6), [6, 4.75]),
    R('Bedroom 1', 'Bedroom', rect(0, 6, 2.5, 9), [1.25, 7.5]),
    R('Bedroom 2', 'Bedroom', rect(2.5, 6, 6, 9), [4.25, 7.5]),
    R('Bedroom 3', 'Bedroom', rect(6, 6, 9.5, 9), [7.75, 7.5]),
    R('Toilet', 'Toilet', rect(9.5, 6, 12, 9), [10.75, 7.5])
  ];

  var EXAMPLES = [
    {
      id: 'bungalow',
      name: '3-Bedroom Bungalow',
      blurb: '12 x 9 m single-storey family house. 18 columns, 26 beam spans, longest span 5.6 m.',
      storeys: [Object.assign({}, BUNGALOW_FLOOR)]
    },
    {
      id: 'alagbaka',
      name: '3-Storey Block — Alagbaka',
      blurb: 'Same 12 x 9 m plan repeated over three floors. 18 columns per floor, 54 total.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS },
        { name: 'First floor', level: 1, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS },
        { name: 'Second floor', level: 2, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS }
      ]
    },
    {
      id: 'duplex',
      name: '2-Storey Duplex — Open Plan',
      blurb: 'Open-plan ground floor: sitting and dining flow together with no column inside either room. 14 columns per floor.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: DUPLEX_WALLS, rooms: DUPLEX_GROUND_ROOMS },
        { name: 'First floor', level: 1, height: 3.0, walls: DUPLEX_WALLS, rooms: DUPLEX_FIRST_ROOMS }
      ]
    },
    {
      id: 'terrace',
      name: 'Terrace House (Party Walls)',
      blurb: 'Narrow 6 x 10 m two-storey house; the long side walls are party walls shared with neighbours. 11 columns per floor.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: TERRACE_WALLS, rooms: TERRACE_GROUND_ROOMS },
        { name: 'First floor', level: 1, height: 3.0, walls: TERRACE_WALLS, rooms: TERRACE_FIRST_ROOMS }
      ]
    },
    {
      id: 'lshape',
      name: 'L-Shaped Bungalow',
      blurb: 'L-shaped single-storey house: 12 m foot with a 5.6 m tower. 15 columns, longest span 5.6 m.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: LSHAPE_WALLS, rooms: LSHAPE_ROOMS }
      ]
    },
    {
      id: 'hall',
      name: 'First-Floor Hall over Open Ground Floor',
      blurb: 'The first-floor hall needs a 7.0 m beam, so a new column C18 starts at first floor over the ground-floor corridor beam, splitting it 3.5 + 3.5 m. C2 stops where the hall opens above. 17 columns per floor, 34 total.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: HALL_GROUND_WALLS, rooms: HALL_GROUND_ROOMS },
        { name: 'First floor', level: 1, height: 3.0, walls: HALL_FIRST_WALLS, rooms: HALL_FIRST_ROOMS }
      ]
    }
  ];

  var data = { EXAMPLES: EXAMPLES, STANDARDS: STANDARDS, defaultPrefs: defaultPrefs };

  if (typeof window !== 'undefined') {
    window.A2S = window.A2S || {};
    window.A2S.data = data;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = data;
  }
})();
