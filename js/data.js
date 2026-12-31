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
  // Engine reproduces: 15 columns, 21 beam spans, longest span 5.6 m.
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

  // -- Duplex (12 x 9 m, 1 storey: ground + first) -------------------------
  // Open-plan ground floor: sitting and dining flow together with no
  // column inside either room. Same structural walls both floors, so all
  // 12 columns continue. Engine reproduces: 12/12 columns.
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

  // -- Terrace house (6 x 10 m, 1 storey: ground + first, party walls) -----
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
  // Engine reproduces: 13 columns, longest span 5.6 m (bottom edge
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

  // -- First-floor hall over open ground floor (12 x 9 m, 1 storey: ground + first) --
  // The first-floor hall (12 x 3.5 m) sits over the open ground floor. Its
  // north beam runs (2.5, 3.5) - (9.5, 3.5): 7.0 m with no counterpart
  // on the ground floor, so three new columns start at first floor on
  // the hall beam line. The middle one at (6, 3.5) splits it 3.5 + 3.5 m
  // and is valid only because the ground-floor spine beam on x = 6 passes
  // directly under it (the beam (6, 0) - (6, 6) covers y = 3.5). The two
  // end ones at (2.5, 3.5) and (9.5, 3.5) have no beam below and are
  // warned (they need transfer beams). No column is discontinued: the
  // ground floor has no column at (2.5, 0) — its south wall runs 0–6–12
  // as two 6.0 m spans with no intermediate support.
  // Reworked 30 Dec 2026: the old 8.0 m figures could not be clean — the
  // end stubs sat 2.0 m from the outer walls and the corridor band was
  // 1.0 m deep, so spans under the 2.5 m min were forced (exhaustive
  // search, 2,304 combos, 0 pass). The new 7.0 m beam sits 2.5 m from
  // each outer wall and the corridor band is 2.5 m deep, so every span
  // is within 2.5–6.0 m on both floors. Engine reproduces: 9/12
  // columns, 12 beams ground / 15 first, longest 6.0 m, shortest 3.0 m
  // ground / 2.5 m first, three new on the hall beam line (middle one
  // over the ground spine beam, end ones warned — no beam below), none
  // discontinued.
  var HALL_GROUND_WALLS = [
    W(0, 0, 12, 0), W(12, 0, 12, 9), W(12, 9, 0, 9), W(0, 9, 0, 0),
    W(6, 0, 6, 9),        // corridor spine — the transfer beam under the new middle hall column
    W(2.5, 0, 2.5, 3.5), W(9.5, 0, 9.5, 3.5),  // hall-beam end stubs
    W(0, 6, 12, 6),      // upper band divider (corridor / bedrooms)
    W(2.5, 6, 2.5, 9), W(9.5, 6, 9.5, 9)       // bedroom dividers
  ];
  var HALL_FIRST_WALLS = [
    W(0, 0, 12, 0), W(12, 0, 12, 9), W(12, 9, 0, 9), W(0, 9, 0, 0),
    W(6, 0, 6, 9),
    W(9.5, 0, 9.5, 3.5),  // down-stub: hall-beam end (ground has the pair)
    W(2.5, 3.5, 2.5, 6),  // up-stub: the hall-beam end column starts here (no beam below — warned)
    W(0, 6, 12, 6),
    W(2.5, 6, 2.5, 9), W(9.5, 6, 9.5, 9),
    W(2.5, 3.5, 9.5, 3.5) // hall north beam: 7.0 m, split 3.5 + 3.5 by the middle new column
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

  // -- 2-storey apartment block with ground-floor parking --------
  // The owner’s real drawing (Complete_2_Storey_CAD_FILE_11_7gl2.dwg),
  // cleaned by js/cleanup.js and generated programmatically — see
  // acceptance/generate-flagship-example.cjs. It is ground + first +
  // second + roof plan: a 2-storey apartment block, never "3-storey"
  // (storeys count floors above the ground only). Walls + rooms +
  // stairs below are the ACTUAL cleaned geometry from the LIVE upload
  // path (detectViews -> per-storey plan default -> trim -> cleanup).
  // Columns and beams are NEVER stored — the engine computes them.
    var APARTMENT_WALLS = [[{"x1":5.56,"y1":4.94,"x2":7.35,"y2":4.94},{"x1":5.56,"y1":4.94,"x2":5.56,"y2":13.94},{"x1":17.48,"y1":4.94,"x2":32.63,"y2":4.94},{"x1":17.48,"y1":4.94,"x2":17.48,"y2":13.94},{"x1":20.71,"y1":4.94,"x2":20.71,"y2":13.94},{"x1":22.13,"y1":4.94,"x2":22.13,"y2":8.24},{"x1":27.38,"y1":4.94,"x2":27.38,"y2":8.24},{"x1":28.81,"y1":4.94,"x2":28.81,"y2":9.66},{"x1":32.63,"y1":4.94,"x2":32.63,"y2":13.94},{"x1":22.13,"y1":8.24,"x2":28.81,"y2":8.24},{"x1":5.56,"y1":9.66,"x2":32.63,"y2":9.66},{"x1":9.38,"y1":9.66,"x2":9.38,"y2":12.07},{"x1":11.52,"y1":9.66,"x2":11.52,"y2":12.07},{"x1":13.66,"y1":9.66,"x2":13.66,"y2":13.94},{"x1":24.53,"y1":9.66,"x2":24.53,"y2":13.94},{"x1":26.67,"y1":9.66,"x2":26.67,"y2":12.07},{"x1":28.81,"y1":9.66,"x2":28.81,"y2":12.07},{"x1":9.38,"y1":12.07,"x2":13.66,"y2":12.07},{"x1":9.38,"y1":12.07,"x2":9.38,"y2":13.94},{"x1":24.53,"y1":12.07,"x2":28.81,"y2":12.07},{"x1":28.81,"y1":12.07,"x2":28.81,"y2":13.94},{"x1":9.38,"y1":13.87,"x2":13.66,"y2":13.87},{"x1":24.53,"y1":13.87,"x2":28.81,"y2":13.87},{"x1":5.56,"y1":13.94,"x2":9.38,"y2":13.94},{"x1":13.66,"y1":13.94,"x2":17.48,"y2":13.94},{"x1":20.71,"y1":13.94,"x2":24.53,"y2":13.94},{"x1":28.81,"y1":13.94,"x2":32.63,"y2":13.94}],[{"x1":4.96,"y1":5.71,"x2":17.49,"y2":5.71},{"x1":4.96,"y1":5.71,"x2":4.96,"y2":11.04},{"x1":9.39,"y1":5.71,"x2":9.39,"y2":9.61},{"x1":10.81,"y1":5.71,"x2":10.81,"y2":15.31},{"x1":13.66,"y1":5.71,"x2":13.66,"y2":7.14},{"x1":17.49,"y1":5.71,"x2":17.49,"y2":15.76},{"x1":20.71,"y1":5.71,"x2":33.24,"y2":5.71},{"x1":20.71,"y1":5.71,"x2":20.71,"y2":15.76},{"x1":24.54,"y1":5.71,"x2":24.54,"y2":7.14},{"x1":27.39,"y1":5.71,"x2":27.39,"y2":15.31},{"x1":28.81,"y1":5.71,"x2":28.81,"y2":9.61},{"x1":33.24,"y1":5.71,"x2":33.24,"y2":11.04},{"x1":9.39,"y1":6.31,"x2":10.81,"y2":6.31},{"x1":17.49,"y1":6.31,"x2":20.71,"y2":6.31},{"x1":27.39,"y1":6.31,"x2":28.81,"y2":6.31},{"x1":10.81,"y1":7.14,"x2":13.66,"y2":7.14},{"x1":14.97,"y1":7.14,"x2":17.49,"y2":7.14},{"x1":20.71,"y1":7.14,"x2":23.22,"y2":7.14},{"x1":24.54,"y1":7.14,"x2":27.39,"y2":7.14},{"x1":9.39,"y1":9.61,"x2":10.81,"y2":9.61},{"x1":27.39,"y1":9.61,"x2":28.81,"y2":9.61},{"x1":4.96,"y1":10.44,"x2":7.92,"y2":10.44},{"x1":30.27,"y1":10.44,"x2":33.24,"y2":10.44},{"x1":4.96,"y1":11.04,"x2":33.24,"y2":11.04},{"x1":5.56,"y1":11.04,"x2":5.56,"y2":15.31},{"x1":13.66,"y1":11.04,"x2":13.66,"y2":15.27},{"x1":24.54,"y1":11.04,"x2":24.54,"y2":15.27},{"x1":32.64,"y1":11.04,"x2":32.64,"y2":15.31},{"x1":9.39,"y1":12.16,"x2":10.81,"y2":12.16},{"x1":9.39,"y1":12.16,"x2":9.39,"y2":15.31},{"x1":27.39,"y1":12.16,"x2":28.81,"y2":12.16},{"x1":28.81,"y1":12.16,"x2":28.81,"y2":15.31},{"x1":11.15,"y1":14.26,"x2":13.66,"y2":14.26},{"x1":24.54,"y1":14.26,"x2":27.05,"y2":14.26},{"x1":5.56,"y1":15.31,"x2":10.81,"y2":15.31},{"x1":27.39,"y1":15.31,"x2":32.64,"y2":15.31},{"x1":10.81,"y1":15.76,"x2":27.39,"y2":15.76}],[{"x1":4.95,"y1":5.71,"x2":17.48,"y2":5.71},{"x1":4.95,"y1":5.71,"x2":4.95,"y2":11.04},{"x1":9.38,"y1":5.71,"x2":9.38,"y2":9.61},{"x1":10.8,"y1":5.71,"x2":10.8,"y2":15.31},{"x1":13.65,"y1":5.71,"x2":13.65,"y2":7.14},{"x1":17.48,"y1":5.71,"x2":17.48,"y2":15.76},{"x1":20.7,"y1":5.71,"x2":33.23,"y2":5.71},{"x1":20.7,"y1":5.71,"x2":20.7,"y2":15.76},{"x1":24.53,"y1":5.71,"x2":24.53,"y2":7.14},{"x1":27.38,"y1":5.71,"x2":27.38,"y2":15.31},{"x1":28.8,"y1":5.71,"x2":28.8,"y2":9.61},{"x1":33.23,"y1":5.71,"x2":33.23,"y2":11.04},{"x1":9.38,"y1":6.31,"x2":10.8,"y2":6.31},{"x1":17.48,"y1":6.31,"x2":20.7,"y2":6.31},{"x1":27.38,"y1":6.31,"x2":28.8,"y2":6.31},{"x1":10.8,"y1":7.14,"x2":13.65,"y2":7.14},{"x1":14.96,"y1":7.14,"x2":17.48,"y2":7.14},{"x1":20.7,"y1":7.14,"x2":23.21,"y2":7.14},{"x1":24.53,"y1":7.14,"x2":27.38,"y2":7.14},{"x1":9.38,"y1":9.61,"x2":10.8,"y2":9.61},{"x1":27.38,"y1":9.61,"x2":28.8,"y2":9.61},{"x1":4.95,"y1":10.44,"x2":7.91,"y2":10.44},{"x1":30.26,"y1":10.44,"x2":33.23,"y2":10.44},{"x1":4.95,"y1":11.04,"x2":33.23,"y2":11.04},{"x1":5.55,"y1":11.04,"x2":5.55,"y2":15.31},{"x1":13.65,"y1":11.04,"x2":13.65,"y2":15.27},{"x1":24.53,"y1":11.04,"x2":24.53,"y2":15.27},{"x1":32.63,"y1":11.04,"x2":32.63,"y2":15.31},{"x1":9.38,"y1":12.16,"x2":10.8,"y2":12.16},{"x1":9.38,"y1":12.16,"x2":9.38,"y2":15.31},{"x1":27.38,"y1":12.16,"x2":28.8,"y2":12.16},{"x1":28.8,"y1":12.16,"x2":28.8,"y2":15.31},{"x1":11.14,"y1":14.26,"x2":13.65,"y2":14.26},{"x1":24.53,"y1":14.26,"x2":27.04,"y2":14.26},{"x1":5.55,"y1":15.31,"x2":10.8,"y2":15.31},{"x1":27.38,"y1":15.31,"x2":32.63,"y2":15.31},{"x1":10.8,"y1":15.76,"x2":27.38,"y2":15.76}]];
    var APARTMENT_ROOMS = [[{"name":"Unlabelled","type":"Unlabelled","polygon":[[28.8,4.95],[32.65,4.95],[32.65,9.65],[28.8,9.65],[28.8,8.25]],"labelAt":[30.34,7.49]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.15,4.95],[27.4,4.95],[27.4,8.25],[22.15,8.25]],"labelAt":[24.78,6.6]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[17.5,9.65],[17.5,13.95],[13.65,13.95],[13.65,13.85],[13.65,12.05],[13.65,9.65]],"labelAt":[14.93,12.18]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[28.8,9.65],[32.65,9.65],[32.65,13.95],[28.8,13.95],[28.8,13.85],[28.8,12.05]],"labelAt":[30.08,12.18]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[5.55,9.65],[9.4,9.65],[9.4,12.05],[9.4,13.85],[9.4,13.95],[5.55,13.95]],"labelAt":[8.12,12.18]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[20.7,9.65],[24.55,9.65],[24.55,12.05],[24.55,13.85],[24.55,13.95],[20.7,13.95]],"labelAt":[23.27,12.18]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[20.7,4.95],[22.15,4.95],[22.15,8.25],[27.4,8.25],[28.8,8.25],[28.8,9.65],[26.65,9.65],[24.55,9.65],[20.7,9.65]],"labelAt":[24.66,8.14]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[17.5,4.95],[20.7,4.95],[20.7,9.65],[17.5,9.65]],"labelAt":[19.1,7.3]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.55,12.05],[26.65,12.05],[28.8,12.05],[28.8,13.85],[24.55,13.85]],"labelAt":[26.67,12.77]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,12.05],[11.5,12.05],[13.65,12.05],[13.65,13.85],[9.4,13.85]],"labelAt":[11.52,12.77]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[28.8,9.65],[28.8,12.05],[26.65,12.05],[26.65,9.65]],"labelAt":[27.73,10.85]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[11.5,9.65],[13.65,9.65],[13.65,12.05],[11.5,12.05]],"labelAt":[12.58,10.85]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,9.65],[11.5,9.65],[11.5,12.05],[9.4,12.05]],"labelAt":[10.45,10.85]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.55,9.65],[26.65,9.65],[26.65,12.05],[24.55,12.05]],"labelAt":[25.6,10.85]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,4.95],[28.8,4.95],[28.8,8.25],[27.4,8.25]],"labelAt":[28.1,6.6]}],[{"name":"Unlabelled","type":"Unlabelled","polygon":[[20.7,5.7],[24.55,5.7],[24.55,7.15],[27.4,7.15],[27.4,9.6],[27.4,11.05],[24.55,11.05],[20.7,11.05],[20.7,7.15],[20.7,6.3]],"labelAt":[23.87,8.19]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[13.65,5.7],[17.5,5.7],[17.5,6.3],[17.5,7.15],[17.5,11.05],[13.65,11.05],[10.8,11.05],[10.8,9.6],[10.8,7.15],[13.65,7.15]],"labelAt":[14.34,8.19]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[4.95,5.7],[9.4,5.7],[9.4,6.3],[9.4,9.6],[10.8,9.6],[10.8,11.05],[5.55,11.05],[4.95,11.05],[4.95,10.45]],"labelAt":[7.8,8.94]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[28.8,5.7],[33.25,5.7],[33.25,10.45],[33.25,11.05],[32.65,11.05],[27.4,11.05],[27.4,9.6],[28.8,9.6],[28.8,6.3]],"labelAt":[30.4,8.94]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[10.8,11.05],[10.8,12.15],[9.4,12.15],[9.4,15.3],[5.55,15.3],[5.55,11.05]],"labelAt":[8.58,12.83]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,11.05],[32.65,11.05],[32.65,15.3],[28.8,15.3],[28.8,12.15],[27.4,12.15]],"labelAt":[29.62,12.83]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[17.5,6.3],[20.7,6.3],[20.7,7.15],[20.7,11.05],[17.5,11.05],[17.5,7.15]],"labelAt":[19.1,8.17]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[17.5,11.05],[20.7,11.05],[20.7,15.75],[17.5,15.75]],"labelAt":[19.1,13.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,6.3],[28.8,6.3],[28.8,9.6],[27.4,9.6],[27.4,7.15]],"labelAt":[27.96,7.79]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,6.3],[10.8,6.3],[10.8,7.15],[10.8,9.6],[9.4,9.6]],"labelAt":[10.24,7.79]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,12.15],[28.8,12.15],[28.8,15.3],[27.4,15.3]],"labelAt":[28.1,13.73]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[10.8,12.15],[10.8,15.3],[9.4,15.3],[9.4,12.15]],"labelAt":[10.1,13.73]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[10.8,5.7],[13.65,5.7],[13.65,7.15],[10.8,7.15],[10.8,6.3]],"labelAt":[11.94,6.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.55,5.7],[27.4,5.7],[27.4,6.3],[27.4,7.15],[24.55,7.15]],"labelAt":[26.26,6.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,5.7],[28.8,5.7],[28.8,6.3],[27.4,6.3]],"labelAt":[28.1,6]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,5.7],[10.8,5.7],[10.8,6.3],[9.4,6.3]],"labelAt":[10.1,6]}],[{"name":"Unlabelled","type":"Unlabelled","polygon":[[20.7,5.7],[24.55,5.7],[24.55,7.15],[27.4,7.15],[27.4,9.6],[27.4,11.05],[24.55,11.05],[20.7,11.05],[20.7,7.15],[20.7,6.3]],"labelAt":[23.87,8.19]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[13.65,5.7],[17.5,5.7],[17.5,6.3],[17.5,7.15],[17.5,11.05],[13.65,11.05],[10.8,11.05],[10.8,9.6],[10.8,7.15],[13.65,7.15]],"labelAt":[14.34,8.19]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[4.95,5.7],[9.4,5.7],[9.4,6.3],[9.4,9.6],[10.8,9.6],[10.8,11.05],[5.55,11.05],[4.95,11.05],[4.95,10.45]],"labelAt":[7.8,8.94]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[28.8,5.7],[33.25,5.7],[33.25,10.45],[33.25,11.05],[32.65,11.05],[27.4,11.05],[27.4,9.6],[28.8,9.6],[28.8,6.3]],"labelAt":[30.4,8.94]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[10.8,11.05],[10.8,12.15],[9.4,12.15],[9.4,15.3],[5.55,15.3],[5.55,11.05]],"labelAt":[8.58,12.83]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,11.05],[32.65,11.05],[32.65,15.3],[28.8,15.3],[28.8,12.15],[27.4,12.15]],"labelAt":[29.62,12.83]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[17.5,6.3],[20.7,6.3],[20.7,7.15],[20.7,11.05],[17.5,11.05],[17.5,7.15]],"labelAt":[19.1,8.17]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[17.5,11.05],[20.7,11.05],[20.7,15.75],[17.5,15.75]],"labelAt":[19.1,13.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,6.3],[28.8,6.3],[28.8,9.6],[27.4,9.6],[27.4,7.15]],"labelAt":[27.96,7.79]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,6.3],[10.8,6.3],[10.8,7.15],[10.8,9.6],[9.4,9.6]],"labelAt":[10.24,7.79]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,12.15],[28.8,12.15],[28.8,15.3],[27.4,15.3]],"labelAt":[28.1,13.73]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[10.8,12.15],[10.8,15.3],[9.4,15.3],[9.4,12.15]],"labelAt":[10.1,13.73]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[10.8,5.7],[13.65,5.7],[13.65,7.15],[10.8,7.15],[10.8,6.3]],"labelAt":[11.94,6.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.55,5.7],[27.4,5.7],[27.4,6.3],[27.4,7.15],[24.55,7.15]],"labelAt":[26.26,6.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,5.7],[28.8,5.7],[28.8,6.3],[27.4,6.3]],"labelAt":[28.1,6]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,5.7],[10.8,5.7],[10.8,6.3],[9.4,6.3]],"labelAt":[10.1,6]}]];
    var APARTMENT_STAIRS = [[{"orientation":"h","x0":19.09,"x1":20.59,"y0":10.98,"y1":13.38,"treads":10,"lines":[{"x1":20.59,"y1":10.98,"x2":19.47,"y2":10.98},{"x1":20.59,"y1":11.28,"x2":19.47,"y2":11.28},{"x1":20.59,"y1":11.58,"x2":19.47,"y2":11.58},{"x1":20.59,"y1":11.88,"x2":19.47,"y2":11.88},{"x1":20.59,"y1":12.48,"x2":19.47,"y2":12.48},{"x1":20.59,"y1":12.78,"x2":19.47,"y2":12.78},{"x1":20.59,"y1":13.08,"x2":19.39,"y2":13.08},{"x1":20.59,"y1":13.38,"x2":19.09,"y2":13.38}],"stairId":1,"riseShare":0.59,"direction":"+y","strings":[{"x1":19.47,"y1":13.08,"x2":19.47,"y2":10.9},{"x1":19.39,"y1":13.08,"x2":19.39,"y2":10.98},{"x1":18.79,"y1":12.85,"x2":18.79,"y2":10.98}]},{"orientation":"h","x0":17.59,"x1":20.59,"y0":6.25,"y1":8.05,"treads":7,"lines":[{"x1":20.59,"y1":6.25,"x2":19.47,"y2":6.25},{"x1":19.39,"y1":6.25,"x2":18.79,"y2":6.25},{"x1":18.72,"y1":6.25,"x2":17.59,"y2":6.25},{"x1":20.59,"y1":6.55,"x2":19.47,"y2":6.55},{"x1":18.72,"y1":6.55,"x2":17.59,"y2":6.55},{"x1":20.59,"y1":6.85,"x2":19.47,"y2":6.85},{"x1":18.72,"y1":6.85,"x2":17.59,"y2":6.85},{"x1":20.59,"y1":7.15,"x2":19.47,"y2":7.15},{"x1":18.72,"y1":7.15,"x2":17.59,"y2":7.15},{"x1":20.59,"y1":7.45,"x2":19.47,"y2":7.45},{"x1":18.72,"y1":7.45,"x2":17.59,"y2":7.45},{"x1":20.59,"y1":7.75,"x2":19.47,"y2":7.75},{"x1":18.72,"y1":7.75,"x2":17.59,"y2":7.75},{"x1":20.59,"y1":8.05,"x2":19.39,"y2":8.05},{"x1":18.72,"y1":8.05,"x2":17.59,"y2":8.05}],"stairId":1,"riseShare":0.41,"direction":"+y","strings":[{"x1":19.47,"y1":8.05,"x2":19.47,"y2":6.18},{"x1":19.39,"y1":8.05,"x2":19.39,"y2":6.25},{"x1":18.72,"y1":8.13,"x2":18.72,"y2":6.18},{"x1":18.79,"y1":8.13,"x2":18.79,"y2":6.25}]}],[{"orientation":"h","x0":17.6,"x1":20.6,"y0":11.75,"y1":14.45,"treads":9,"lines":[{"x1":20,"y1":11.75,"x2":18.2,"y2":11.75},{"x1":20.6,"y1":12.35,"x2":19.47,"y2":12.35},{"x1":19.4,"y1":12.35,"x2":18.8,"y2":12.35},{"x1":18.72,"y1":12.35,"x2":17.6,"y2":12.35},{"x1":20.6,"y1":12.65,"x2":19.47,"y2":12.65},{"x1":18.72,"y1":12.65,"x2":17.6,"y2":12.65},{"x1":20.6,"y1":12.95,"x2":19.47,"y2":12.95},{"x1":18.72,"y1":12.95,"x2":17.6,"y2":12.95},{"x1":20.6,"y1":13.25,"x2":19.47,"y2":13.25},{"x1":18.72,"y1":13.25,"x2":17.6,"y2":13.25},{"x1":20.6,"y1":13.55,"x2":19.47,"y2":13.55},{"x1":18.72,"y1":13.55,"x2":17.6,"y2":13.55},{"x1":20.6,"y1":13.85,"x2":19.47,"y2":13.85},{"x1":18.72,"y1":13.85,"x2":17.6,"y2":13.85},{"x1":20.6,"y1":14.45,"x2":19.47,"y2":14.45},{"x1":18.72,"y1":14.45,"x2":17.6,"y2":14.45},{"x1":19.4,"y1":14.45,"x2":18.8,"y2":14.45}],"stairId":1,"riseShare":0.56,"direction":"+y","strings":[{"x1":18.2,"y1":11.75,"x2":18.2,"y2":15.42},{"x1":20,"y1":11.75,"x2":20,"y2":15.42},{"x1":19.47,"y1":14.52,"x2":19.47,"y2":12.27},{"x1":19.4,"y1":14.45,"x2":19.4,"y2":12.35},{"x1":19.4,"y1":12.27,"x2":19.4,"y2":11.15},{"x1":18.72,"y1":14.52,"x2":18.72,"y2":12.27},{"x1":18.8,"y1":14.45,"x2":18.8,"y2":12.35},{"x1":18.8,"y1":12.27,"x2":18.8,"y2":11.15},{"x1":19.1,"y1":12.27,"x2":19.1,"y2":11.15}]},{"orientation":"h","x0":17.6,"x1":20.6,"y0":7.62,"y1":9.42,"treads":7,"lines":[{"x1":20.6,"y1":7.62,"x2":19.47,"y2":7.62},{"x1":19.4,"y1":7.62,"x2":18.8,"y2":7.62},{"x1":18.72,"y1":7.62,"x2":17.6,"y2":7.62},{"x1":20.6,"y1":7.92,"x2":19.47,"y2":7.92},{"x1":18.72,"y1":7.92,"x2":17.6,"y2":7.92},{"x1":20.6,"y1":8.22,"x2":19.47,"y2":8.22},{"x1":18.72,"y1":8.22,"x2":17.6,"y2":8.22},{"x1":20.6,"y1":8.52,"x2":19.47,"y2":8.52},{"x1":18.72,"y1":8.52,"x2":17.6,"y2":8.52},{"x1":20.6,"y1":8.82,"x2":19.47,"y2":8.82},{"x1":18.72,"y1":8.82,"x2":17.6,"y2":8.82},{"x1":20.6,"y1":9.12,"x2":19.47,"y2":9.12},{"x1":18.72,"y1":9.12,"x2":17.6,"y2":9.12},{"x1":20.6,"y1":9.42,"x2":19.47,"y2":9.42},{"x1":18.72,"y1":9.42,"x2":17.6,"y2":9.42}],"stairId":1,"riseShare":0.44,"direction":"+y","strings":[{"x1":19.47,"y1":9.8,"x2":19.47,"y2":7.55},{"x1":19.4,"y1":9.42,"x2":19.4,"y2":7.62},{"x1":18.72,"y1":9.8,"x2":18.72,"y2":7.55},{"x1":18.8,"y1":9.5,"x2":18.8,"y2":7.62}]}],[{"orientation":"h","x0":17.59,"x1":20.59,"y0":11.75,"y1":14.45,"treads":9,"lines":[{"x1":19.99,"y1":11.75,"x2":18.19,"y2":11.75},{"x1":20.59,"y1":12.35,"x2":19.46,"y2":12.35},{"x1":19.39,"y1":12.35,"x2":18.79,"y2":12.35},{"x1":18.71,"y1":12.35,"x2":17.59,"y2":12.35},{"x1":20.59,"y1":12.65,"x2":19.46,"y2":12.65},{"x1":18.71,"y1":12.65,"x2":17.59,"y2":12.65},{"x1":20.59,"y1":12.95,"x2":19.46,"y2":12.95},{"x1":18.71,"y1":12.95,"x2":17.59,"y2":12.95},{"x1":20.59,"y1":13.25,"x2":19.46,"y2":13.25},{"x1":18.71,"y1":13.25,"x2":17.59,"y2":13.25},{"x1":20.59,"y1":13.55,"x2":19.46,"y2":13.55},{"x1":18.71,"y1":13.55,"x2":17.59,"y2":13.55},{"x1":20.59,"y1":13.85,"x2":19.46,"y2":13.85},{"x1":18.71,"y1":13.85,"x2":17.59,"y2":13.85},{"x1":20.59,"y1":14.45,"x2":19.46,"y2":14.45},{"x1":18.71,"y1":14.45,"x2":17.59,"y2":14.45},{"x1":19.39,"y1":14.45,"x2":18.79,"y2":14.45}],"stairId":1,"riseShare":0.56,"direction":"+y","strings":[{"x1":18.19,"y1":11.75,"x2":18.19,"y2":15.42},{"x1":19.99,"y1":11.75,"x2":19.99,"y2":15.42},{"x1":19.46,"y1":14.52,"x2":19.46,"y2":12.27},{"x1":19.39,"y1":14.45,"x2":19.39,"y2":12.35},{"x1":19.39,"y1":12.27,"x2":19.39,"y2":11.15},{"x1":18.71,"y1":14.52,"x2":18.71,"y2":12.27},{"x1":18.79,"y1":14.45,"x2":18.79,"y2":12.35},{"x1":18.79,"y1":12.27,"x2":18.79,"y2":11.15},{"x1":19.09,"y1":12.27,"x2":19.09,"y2":11.15}]},{"orientation":"h","x0":17.59,"x1":20.59,"y0":7.62,"y1":9.42,"treads":7,"lines":[{"x1":20.59,"y1":7.62,"x2":19.46,"y2":7.62},{"x1":19.39,"y1":7.62,"x2":18.79,"y2":7.62},{"x1":18.71,"y1":7.62,"x2":17.59,"y2":7.62},{"x1":20.59,"y1":7.92,"x2":19.46,"y2":7.92},{"x1":18.71,"y1":7.92,"x2":17.59,"y2":7.92},{"x1":20.59,"y1":8.22,"x2":19.46,"y2":8.22},{"x1":18.71,"y1":8.22,"x2":17.59,"y2":8.22},{"x1":20.59,"y1":8.52,"x2":19.46,"y2":8.52},{"x1":18.71,"y1":8.52,"x2":17.59,"y2":8.52},{"x1":20.59,"y1":8.82,"x2":19.46,"y2":8.82},{"x1":18.71,"y1":8.82,"x2":17.59,"y2":8.82},{"x1":20.59,"y1":9.12,"x2":19.46,"y2":9.12},{"x1":18.71,"y1":9.12,"x2":17.59,"y2":9.12},{"x1":20.59,"y1":9.42,"x2":19.46,"y2":9.42},{"x1":18.71,"y1":9.42,"x2":17.59,"y2":9.42}],"stairId":1,"riseShare":0.44,"direction":"+y","strings":[{"x1":19.46,"y1":9.8,"x2":19.46,"y2":7.55},{"x1":19.39,"y1":9.42,"x2":19.39,"y2":7.62},{"x1":18.71,"y1":9.8,"x2":18.71,"y2":7.55},{"x1":18.79,"y1":9.5,"x2":18.79,"y2":7.62}]}]];

  // --- EXAMPLES entry (FIRST entry of the EXAMPLES array) ---
  // {
  //   id: 'apartment-3storey',
  //   name: '2-Storey Apartment Block with Ground-Floor Parking',
  //   blurb: "The owner’s own drawing, cleaned by Arch2Struct: a modern 2-storey apartment block with ground-floor parking. 74 columns and 91 beam spans across three floors, longest span 6.70 m. Stairs rise between every floor. Figures are computed by the engine from the cleaned walls — see the cleanup report on each floor.",
  //   storeys: [
  //     { name: 'Ground floor', level: 0, height: 3.0, walls: APARTMENT_WALLS[0], rooms: APARTMENT_ROOMS[0], stairs: APARTMENT_STAIRS[0] },
  //     { name: 'First floor', level: 1, height: 3.0, walls: APARTMENT_WALLS[1], rooms: APARTMENT_ROOMS[1], stairs: APARTMENT_STAIRS[1] },
  //     { name: 'Second floor', level: 2, height: 3.0, walls: APARTMENT_WALLS[2], rooms: APARTMENT_ROOMS[2], stairs: APARTMENT_STAIRS[2] }
  //   ]
  // }

  var EXAMPLES = [
    {
      id: 'apartment-3storey',
      name: '2-Storey Apartment Block with Ground-Floor Parking',
      blurb: "The owner’s own drawing, cleaned by Arch2Struct: a modern 2-storey apartment block with ground-floor parking. 74 columns and 91 beam spans across three floors, longest span 6.70 m. Stairs rise between every floor. Figures are computed by the engine from the cleaned walls — see the cleanup report on each floor.",
      // Loads settings that are FACTS about this building, not test
      // inputs: the ground floor is open parking (PARKING is labelled
      // on the drawing) and the stairs serve a block of flats, so they
      // are shared stairs (BS 6399-1 category C3). A fresh copy opens
      // with these set — the engineer can still change them on the
      // Loads page. The roof dead build-up is deliberately NOT pinned:
      // it is an engineer input, and the Loads page must still require
      // it. (Before this pin a fresh copy computed with 'dwelling'
      // everywhere and 'dwelling' stairs, understating the footing
      // service load by 13.5 kN against the test settings; the roof
      // build-up accounts for the remaining 364.522 kN and stays
      // unentered until the engineer supplies it.)
      analysis: { settings: { floorUses: ['parking-F', 'dwelling', 'dwelling'], stairUse: 'shared-stair' } },
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: APARTMENT_WALLS[0], rooms: APARTMENT_ROOMS[0], stairs: APARTMENT_STAIRS[0] },
        { name: 'First floor', level: 1, height: 3.0, walls: APARTMENT_WALLS[1], rooms: APARTMENT_ROOMS[1], stairs: APARTMENT_STAIRS[1] },
        { name: 'Second floor', level: 2, height: 3.0, walls: APARTMENT_WALLS[2], rooms: APARTMENT_ROOMS[2], stairs: APARTMENT_STAIRS[2] }
      ]
    },
    {
      id: 'bungalow',
      name: '3-Bedroom Bungalow',
      blurb: '12 x 9 m ground-floor-only family house. 15 columns, 21 beam spans, longest span 5.6 m.',
      storeys: [Object.assign({}, BUNGALOW_FLOOR)]
    },
    {
      id: 'alagbaka',
      name: '2-Storey Block — Alagbaka',
      blurb: 'Same 12 x 9 m plan repeated over three floors. 15 columns per floor, 45 total.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS },
        { name: 'First floor', level: 1, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS },
        { name: 'Second floor', level: 2, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS }
      ]
    },
    {
      id: 'duplex',
      name: '1-Storey Duplex — Open Plan',
      blurb: 'Open-plan ground floor: sitting and dining flow together with no column inside either room. 12 columns per floor.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: DUPLEX_WALLS, rooms: DUPLEX_GROUND_ROOMS },
        { name: 'First floor', level: 1, height: 3.0, walls: DUPLEX_WALLS, rooms: DUPLEX_FIRST_ROOMS }
      ]
    },
    {
      id: 'terrace',
      name: 'Terrace House (Party Walls)',
      blurb: 'Narrow 6 x 10 m one-storey house; the long side walls are party walls shared with neighbours. 11 columns per floor.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: TERRACE_WALLS, rooms: TERRACE_GROUND_ROOMS },
        { name: 'First floor', level: 1, height: 3.0, walls: TERRACE_WALLS, rooms: TERRACE_FIRST_ROOMS }
      ]
    },
    {
      id: 'lshape',
      name: 'L-Shaped Bungalow',
      blurb: 'L-shaped house: 12 m foot with a 5.6 m tower. 13 columns, longest span 5.6 m.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: LSHAPE_WALLS, rooms: LSHAPE_ROOMS }
      ]
    },
    {
      id: 'hall',
      name: 'First-Floor Hall over Open Ground Floor',
      blurb: 'The first-floor hall needs a 7.0 m beam, so three new columns start at first floor on the hall beam line — the middle one over the ground-floor spine beam, splitting it 3.5 + 3.5 m. 9 columns ground, 12 first, 21 total.',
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
