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

  // -- Duplex (12 x 9 m, 2 storeys) ----------------------------------------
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

  // -- First-floor hall over open ground floor (12 x 9 m, 2 storeys) -------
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

  // -- 3-storey apartment block with ground-floor parking --------
  // The owner’s real drawing (Complete_2_Storey_CAD_FILE_11_7gl2.dwg),
  // cleaned by js/cleanup.js and generated programmatically — see
  // acceptance/generate-flagship-example.cjs. It is ground + first +
  // second + roof plan: a 3-storey apartment block, never "2-storey".
  // Walls + rooms + stairs below are the ACTUAL cleaned geometry.
  // Columns and beams are NEVER stored — the engine computes them.
  var APARTMENT_WALLS = [[{"x1":0.81,"y1":7.02,"x2":2.6,"y2":7.02},{"x1":0.81,"y1":7.02,"x2":0.81,"y2":16.02},{"x1":12.73,"y1":7.02,"x2":27.88,"y2":7.02},{"x1":12.73,"y1":7.02,"x2":12.73,"y2":16.02},{"x1":15.96,"y1":7.02,"x2":15.96,"y2":16.02},{"x1":17.38,"y1":7.02,"x2":17.38,"y2":10.32},{"x1":22.63,"y1":7.02,"x2":22.63,"y2":10.32},{"x1":24.06,"y1":7.02,"x2":24.06,"y2":11.75},{"x1":27.88,"y1":7.02,"x2":27.88,"y2":16.02},{"x1":17.38,"y1":10.32,"x2":24.06,"y2":10.32},{"x1":0.81,"y1":11.75,"x2":27.88,"y2":11.75},{"x1":4.63,"y1":11.75,"x2":4.63,"y2":14.15},{"x1":6.77,"y1":11.75,"x2":6.77,"y2":14.15},{"x1":8.9,"y1":11.75,"x2":8.9,"y2":16.02},{"x1":19.78,"y1":11.75,"x2":19.78,"y2":16.02},{"x1":21.92,"y1":11.75,"x2":21.92,"y2":14.15},{"x1":24.06,"y1":11.75,"x2":24.06,"y2":14.15},{"x1":4.63,"y1":14.15,"x2":8.9,"y2":14.15},{"x1":4.63,"y1":14.15,"x2":4.63,"y2":15.95},{"x1":19.78,"y1":14.15,"x2":24.06,"y2":14.15},{"x1":24.06,"y1":14.15,"x2":24.06,"y2":15.95},{"x1":4.63,"y1":15.95,"x2":8.9,"y2":15.95},{"x1":19.78,"y1":15.95,"x2":24.06,"y2":15.95},{"x1":0.81,"y1":16.02,"x2":4.63,"y2":16.02},{"x1":8.9,"y1":16.02,"x2":12.73,"y2":16.02},{"x1":15.96,"y1":16.02,"x2":19.78,"y2":16.02},{"x1":24.06,"y1":16.02,"x2":27.88,"y2":16.02}],[{"x1":0.39,"y1":6.42,"x2":12.92,"y2":6.42},{"x1":0.39,"y1":6.42,"x2":0.39,"y2":11.75},{"x1":4.81,"y1":6.42,"x2":4.81,"y2":10.32},{"x1":6.24,"y1":6.42,"x2":6.24,"y2":16.02},{"x1":9.09,"y1":6.42,"x2":9.09,"y2":7.85},{"x1":12.92,"y1":6.42,"x2":12.92,"y2":16.47},{"x1":16.14,"y1":6.42,"x2":28.67,"y2":6.42},{"x1":16.14,"y1":6.42,"x2":16.14,"y2":16.47},{"x1":19.97,"y1":6.42,"x2":19.97,"y2":7.85},{"x1":22.82,"y1":6.42,"x2":22.82,"y2":16.02},{"x1":24.24,"y1":6.42,"x2":24.24,"y2":10.32},{"x1":28.67,"y1":6.42,"x2":28.67,"y2":11.75},{"x1":4.81,"y1":7.02,"x2":6.24,"y2":7.02},{"x1":12.92,"y1":7.02,"x2":16.14,"y2":7.02},{"x1":22.82,"y1":7.02,"x2":24.24,"y2":7.02},{"x1":6.24,"y1":7.85,"x2":9.09,"y2":7.85},{"x1":10.4,"y1":7.85,"x2":12.92,"y2":7.85},{"x1":16.14,"y1":7.85,"x2":18.65,"y2":7.85},{"x1":19.97,"y1":7.85,"x2":22.82,"y2":7.85},{"x1":4.81,"y1":10.32,"x2":6.24,"y2":10.32},{"x1":22.82,"y1":10.32,"x2":24.24,"y2":10.32},{"x1":0.39,"y1":11.15,"x2":3.35,"y2":11.15},{"x1":25.7,"y1":11.15,"x2":28.67,"y2":11.15},{"x1":0.39,"y1":11.75,"x2":28.67,"y2":11.75},{"x1":0.99,"y1":11.75,"x2":0.99,"y2":16.02},{"x1":9.09,"y1":11.75,"x2":9.09,"y2":15.98},{"x1":19.97,"y1":11.75,"x2":19.97,"y2":15.98},{"x1":28.07,"y1":11.75,"x2":28.07,"y2":16.02},{"x1":4.81,"y1":12.87,"x2":6.24,"y2":12.87},{"x1":4.81,"y1":12.87,"x2":4.81,"y2":16.02},{"x1":22.82,"y1":12.87,"x2":24.24,"y2":12.87},{"x1":24.24,"y1":12.87,"x2":24.24,"y2":16.02},{"x1":6.58,"y1":14.97,"x2":9.09,"y2":14.97},{"x1":19.97,"y1":14.97,"x2":22.48,"y2":14.97},{"x1":0.99,"y1":16.02,"x2":6.24,"y2":16.02},{"x1":22.82,"y1":16.02,"x2":28.07,"y2":16.02},{"x1":6.24,"y1":16.47,"x2":22.82,"y2":16.47}],[{"x1":0.38,"y1":6.42,"x2":12.91,"y2":6.42},{"x1":0.38,"y1":6.42,"x2":0.38,"y2":11.75},{"x1":4.81,"y1":6.42,"x2":4.81,"y2":10.32},{"x1":6.23,"y1":6.42,"x2":6.23,"y2":16.02},{"x1":9.08,"y1":6.42,"x2":9.08,"y2":7.85},{"x1":12.91,"y1":6.42,"x2":12.91,"y2":16.47},{"x1":16.13,"y1":6.42,"x2":28.66,"y2":6.42},{"x1":16.13,"y1":6.42,"x2":16.13,"y2":16.47},{"x1":19.95,"y1":6.42,"x2":19.95,"y2":7.85},{"x1":22.81,"y1":6.42,"x2":22.81,"y2":16.02},{"x1":24.23,"y1":6.42,"x2":24.23,"y2":10.32},{"x1":28.66,"y1":6.42,"x2":28.66,"y2":11.75},{"x1":4.81,"y1":7.02,"x2":6.23,"y2":7.02},{"x1":12.91,"y1":7.02,"x2":16.13,"y2":7.02},{"x1":22.81,"y1":7.02,"x2":24.23,"y2":7.02},{"x1":6.23,"y1":7.85,"x2":9.08,"y2":7.85},{"x1":10.39,"y1":7.85,"x2":12.91,"y2":7.85},{"x1":16.13,"y1":7.85,"x2":18.64,"y2":7.85},{"x1":19.95,"y1":7.85,"x2":22.81,"y2":7.85},{"x1":4.81,"y1":10.32,"x2":6.23,"y2":10.32},{"x1":22.81,"y1":10.32,"x2":24.23,"y2":10.32},{"x1":0.38,"y1":11.15,"x2":3.34,"y2":11.15},{"x1":25.69,"y1":11.15,"x2":28.66,"y2":11.15},{"x1":0.38,"y1":11.75,"x2":28.66,"y2":11.75},{"x1":0.98,"y1":11.75,"x2":0.98,"y2":16.02},{"x1":9.08,"y1":11.75,"x2":9.08,"y2":15.98},{"x1":19.95,"y1":11.75,"x2":19.95,"y2":15.98},{"x1":28.06,"y1":11.75,"x2":28.06,"y2":16.02},{"x1":4.81,"y1":12.87,"x2":6.23,"y2":12.87},{"x1":4.81,"y1":12.87,"x2":4.81,"y2":16.02},{"x1":22.81,"y1":12.87,"x2":24.23,"y2":12.87},{"x1":24.23,"y1":12.87,"x2":24.23,"y2":16.02},{"x1":6.57,"y1":14.97,"x2":9.08,"y2":14.97},{"x1":19.95,"y1":14.97,"x2":22.47,"y2":14.97},{"x1":0.98,"y1":16.02,"x2":6.23,"y2":16.02},{"x1":22.81,"y1":16.02,"x2":28.06,"y2":16.02},{"x1":6.23,"y1":16.47,"x2":22.81,"y2":16.47}]];
  var APARTMENT_ROOMS = [[{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.05,7],[27.9,7],[27.9,11.75],[24.05,11.75],[24.05,10.3]],"labelAt":[25.59,9.56]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[17.4,7],[22.65,7],[22.65,10.3],[17.4,10.3]],"labelAt":[20.02,8.65]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[15.95,7],[17.4,7],[17.4,10.3],[22.65,10.3],[24.05,10.3],[24.05,11.75],[21.9,11.75],[19.8,11.75],[15.95,11.75]],"labelAt":[19.91,10.21]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[15.95,11.75],[19.8,11.75],[19.8,14.15],[19.8,15.95],[19.8,16],[15.95,16]],"labelAt":[18.52,14.27]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[12.75,11.75],[12.75,16],[8.9,16],[8.9,15.95],[8.9,14.15],[8.9,11.75]],"labelAt":[10.18,14.27]},{"name":"UP","type":"Unlabelled","polygon":[[12.75,7],[15.95,7],[15.95,11.75],[12.75,11.75]],"labelAt":[13.31,10.77]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[4.65,14.15],[6.75,14.15],[8.9,14.15],[8.9,15.95],[4.65,15.95]],"labelAt":[6.77,14.87]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[19.8,14.15],[21.9,14.15],[24.05,14.15],[24.05,15.95],[19.8,15.95]],"labelAt":[21.92,14.87]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[6.75,11.75],[8.9,11.75],[8.9,14.15],[6.75,14.15]],"labelAt":[7.83,12.95]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.05,11.75],[24.05,14.15],[21.9,14.15],[21.9,11.75]],"labelAt":[22.98,12.95]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[4.65,11.75],[6.75,11.75],[6.75,14.15],[4.65,14.15]],"labelAt":[5.7,12.95]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[19.8,11.75],[21.9,11.75],[21.9,14.15],[19.8,14.15]],"labelAt":[20.85,12.95]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.65,7],[24.05,7],[24.05,10.3],[22.65,10.3]],"labelAt":[23.35,8.65]}],[{"name":"Unlabelled","type":"Unlabelled","polygon":[[16.15,6.4],[19.95,6.4],[19.95,7.85],[22.8,7.85],[22.8,10.3],[22.8,11.75],[19.95,11.75],[16.15,11.75],[16.15,7.85],[16.15,7]],"labelAt":[19.29,8.89]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.1,6.4],[12.9,6.4],[12.9,7],[12.9,7.85],[12.9,11.75],[9.1,11.75],[6.25,11.75],[6.25,10.3],[6.25,7.85],[9.1,7.85]],"labelAt":[9.76,8.89]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[0.4,6.4],[4.8,6.4],[4.8,7],[4.8,10.3],[6.25,10.3],[6.25,11.75],[1,11.75],[0.4,11.75],[0.4,11.15]],"labelAt":[3.23,9.64]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.25,6.4],[28.65,6.4],[28.65,11.15],[28.65,11.75],[28.05,11.75],[22.8,11.75],[22.8,10.3],[24.25,10.3],[24.25,7]],"labelAt":[25.82,9.64]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[6.25,11.75],[6.25,12.85],[4.8,12.85],[4.8,16],[1,16],[1,11.75]],"labelAt":[4.02,13.53]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.8,11.75],[28.05,11.75],[28.05,16],[24.25,16],[24.25,12.85],[22.8,12.85]],"labelAt":[25.03,13.53]},{"name":"UP","type":"Unlabelled","polygon":[[12.9,7],[16.15,7],[16.15,7.85],[16.15,11.75],[12.9,11.75],[12.9,7.85]],"labelAt":[13.49,10.77]},{"name":"UP","type":"Unlabelled","polygon":[[12.9,11.75],[16.15,11.75],[16.15,16.45],[12.9,16.45]],"labelAt":[13.45,15.29]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[4.8,7],[6.25,7],[6.25,7.85],[6.25,10.3],[4.8,10.3]],"labelAt":[5.67,8.49]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.8,7],[24.25,7],[24.25,10.3],[22.8,10.3],[22.8,7.85]],"labelAt":[23.38,8.49]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[6.25,12.85],[6.25,16],[4.8,16],[4.8,12.85]],"labelAt":[5.53,14.43]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.8,12.85],[24.25,12.85],[24.25,16],[22.8,16]],"labelAt":[23.53,14.43]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[19.95,6.4],[22.8,6.4],[22.8,7],[22.8,7.85],[19.95,7.85]],"labelAt":[21.66,7.1]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[6.25,6.4],[9.1,6.4],[9.1,7.85],[6.25,7.85],[6.25,7]],"labelAt":[7.39,7.1]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.8,6.4],[24.25,6.4],[24.25,7],[22.8,7]],"labelAt":[23.53,6.7]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[4.8,6.4],[6.25,6.4],[6.25,7],[4.8,7]],"labelAt":[5.53,6.7]}],[{"name":"Unlabelled","type":"Unlabelled","polygon":[[16.15,6.4],[19.95,6.4],[19.95,7.85],[22.8,7.85],[22.8,10.3],[22.8,11.75],[19.95,11.75],[16.15,11.75],[16.15,7.85],[16.15,7]],"labelAt":[19.29,8.89]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.1,6.4],[12.9,6.4],[12.9,7],[12.9,7.85],[12.9,11.75],[9.1,11.75],[6.25,11.75],[6.25,10.3],[6.25,7.85],[9.1,7.85]],"labelAt":[9.76,8.89]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[0.4,6.4],[4.8,6.4],[4.8,7],[4.8,10.3],[6.25,10.3],[6.25,11.75],[1,11.75],[0.4,11.75],[0.4,11.15]],"labelAt":[3.23,9.64]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.25,6.4],[28.65,6.4],[28.65,11.15],[28.65,11.75],[28.05,11.75],[22.8,11.75],[22.8,10.3],[24.25,10.3],[24.25,7]],"labelAt":[25.82,9.64]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[6.25,11.75],[6.25,12.85],[4.8,12.85],[4.8,16],[1,16],[1,11.75]],"labelAt":[4.02,13.53]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.8,11.75],[28.05,11.75],[28.05,16],[24.25,16],[24.25,12.85],[22.8,12.85]],"labelAt":[25.03,13.53]},{"name":"UP","type":"Unlabelled","polygon":[[12.9,7],[16.15,7],[16.15,7.85],[16.15,11.75],[12.9,11.75],[12.9,7.85]],"labelAt":[13.48,10.77]},{"name":"UP","type":"Unlabelled","polygon":[[12.9,11.75],[16.15,11.75],[16.15,16.45],[12.9,16.45]],"labelAt":[13.44,15.29]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[4.8,7],[6.25,7],[6.25,7.85],[6.25,10.3],[4.8,10.3]],"labelAt":[5.67,8.49]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.8,7],[24.25,7],[24.25,10.3],[22.8,10.3],[22.8,7.85]],"labelAt":[23.38,8.49]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[6.25,12.85],[6.25,16],[4.8,16],[4.8,12.85]],"labelAt":[5.53,14.43]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.8,12.85],[24.25,12.85],[24.25,16],[22.8,16]],"labelAt":[23.53,14.43]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[19.95,6.4],[22.8,6.4],[22.8,7],[22.8,7.85],[19.95,7.85]],"labelAt":[21.66,7.1]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[6.25,6.4],[9.1,6.4],[9.1,7.85],[6.25,7.85],[6.25,7]],"labelAt":[7.39,7.1]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[22.8,6.4],[24.25,6.4],[24.25,7],[22.8,7]],"labelAt":[23.53,6.7]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[4.8,6.4],[6.25,6.4],[6.25,7],[4.8,7]],"labelAt":[5.53,6.7]}]];
  var APARTMENT_STAIRS = [[{"orientation":"h","x0":14.34,"x1":15.84,"y0":13.06,"y1":15.46,"treads":10,"lines":[{"x1":15.84,"y1":13.06,"x2":14.72,"y2":13.06},{"x1":15.84,"y1":13.36,"x2":14.72,"y2":13.36},{"x1":15.84,"y1":13.66,"x2":14.72,"y2":13.66},{"x1":15.84,"y1":13.96,"x2":14.72,"y2":13.96},{"x1":15.84,"y1":14.56,"x2":14.72,"y2":14.56},{"x1":15.84,"y1":14.86,"x2":14.72,"y2":14.86},{"x1":15.84,"y1":15.16,"x2":14.64,"y2":15.16},{"x1":15.84,"y1":15.46,"x2":14.34,"y2":15.46}],"stairId":1,"riseShare":0.59,"direction":"+y","strings":[{"x1":14.72,"y1":15.16,"x2":14.72,"y2":12.98},{"x1":14.64,"y1":15.16,"x2":14.64,"y2":13.06},{"x1":14.04,"y1":14.93,"x2":14.04,"y2":13.06}]},{"orientation":"h","x0":12.84,"x1":15.84,"y0":8.33,"y1":10.13,"treads":7,"lines":[{"x1":15.84,"y1":8.33,"x2":14.72,"y2":8.33},{"x1":14.64,"y1":8.33,"x2":14.04,"y2":8.33},{"x1":13.97,"y1":8.33,"x2":12.84,"y2":8.33},{"x1":15.84,"y1":8.63,"x2":14.72,"y2":8.63},{"x1":13.97,"y1":8.63,"x2":12.84,"y2":8.63},{"x1":15.84,"y1":8.93,"x2":14.72,"y2":8.93},{"x1":13.97,"y1":8.93,"x2":12.84,"y2":8.93},{"x1":15.84,"y1":9.23,"x2":14.72,"y2":9.23},{"x1":13.97,"y1":9.23,"x2":12.84,"y2":9.23},{"x1":15.84,"y1":9.53,"x2":14.72,"y2":9.53},{"x1":13.97,"y1":9.53,"x2":12.84,"y2":9.53},{"x1":15.84,"y1":9.83,"x2":14.72,"y2":9.83},{"x1":13.97,"y1":9.83,"x2":12.84,"y2":9.83},{"x1":15.84,"y1":10.13,"x2":14.64,"y2":10.13},{"x1":13.97,"y1":10.13,"x2":12.84,"y2":10.13}],"stairId":1,"riseShare":0.41,"direction":"+y","strings":[{"x1":14.72,"y1":10.13,"x2":14.72,"y2":8.26},{"x1":14.64,"y1":10.13,"x2":14.64,"y2":8.33},{"x1":13.97,"y1":10.21,"x2":13.97,"y2":8.26},{"x1":14.04,"y1":10.21,"x2":14.04,"y2":8.33}]}],[{"orientation":"h","x0":13.03,"x1":16.03,"y0":12.46,"y1":15.16,"treads":9,"lines":[{"x1":15.43,"y1":12.46,"x2":13.63,"y2":12.46},{"x1":16.03,"y1":13.06,"x2":14.9,"y2":13.06},{"x1":14.83,"y1":13.06,"x2":14.23,"y2":13.06},{"x1":14.15,"y1":13.06,"x2":13.03,"y2":13.06},{"x1":16.03,"y1":13.36,"x2":14.9,"y2":13.36},{"x1":14.15,"y1":13.36,"x2":13.03,"y2":13.36},{"x1":16.03,"y1":13.66,"x2":14.9,"y2":13.66},{"x1":14.15,"y1":13.66,"x2":13.03,"y2":13.66},{"x1":16.03,"y1":13.96,"x2":14.9,"y2":13.96},{"x1":14.15,"y1":13.96,"x2":13.03,"y2":13.96},{"x1":16.03,"y1":14.26,"x2":14.9,"y2":14.26},{"x1":14.15,"y1":14.26,"x2":13.03,"y2":14.26},{"x1":16.03,"y1":14.56,"x2":14.9,"y2":14.56},{"x1":14.15,"y1":14.56,"x2":13.03,"y2":14.56},{"x1":16.03,"y1":15.16,"x2":14.9,"y2":15.16},{"x1":14.15,"y1":15.16,"x2":13.03,"y2":15.16},{"x1":14.83,"y1":15.16,"x2":14.23,"y2":15.16}],"stairId":1,"riseShare":0.56,"direction":"+y","strings":[{"x1":13.63,"y1":12.46,"x2":13.63,"y2":16.13},{"x1":15.43,"y1":12.46,"x2":15.43,"y2":16.13},{"x1":14.9,"y1":15.23,"x2":14.9,"y2":12.98},{"x1":14.83,"y1":15.16,"x2":14.83,"y2":13.06},{"x1":14.83,"y1":12.98,"x2":14.83,"y2":11.86},{"x1":14.15,"y1":15.23,"x2":14.15,"y2":12.98},{"x1":14.23,"y1":15.16,"x2":14.23,"y2":13.06},{"x1":14.23,"y1":12.98,"x2":14.23,"y2":11.86},{"x1":14.53,"y1":12.98,"x2":14.53,"y2":11.86}]},{"orientation":"h","x0":13.03,"x1":16.03,"y0":8.33,"y1":10.13,"treads":7,"lines":[{"x1":16.03,"y1":8.33,"x2":14.9,"y2":8.33},{"x1":14.83,"y1":8.33,"x2":14.23,"y2":8.33},{"x1":14.15,"y1":8.33,"x2":13.03,"y2":8.33},{"x1":16.03,"y1":8.63,"x2":14.9,"y2":8.63},{"x1":14.15,"y1":8.63,"x2":13.03,"y2":8.63},{"x1":16.03,"y1":8.93,"x2":14.9,"y2":8.93},{"x1":14.15,"y1":8.93,"x2":13.03,"y2":8.93},{"x1":16.03,"y1":9.23,"x2":14.9,"y2":9.23},{"x1":14.15,"y1":9.23,"x2":13.03,"y2":9.23},{"x1":16.03,"y1":9.53,"x2":14.9,"y2":9.53},{"x1":14.15,"y1":9.53,"x2":13.03,"y2":9.53},{"x1":16.03,"y1":9.83,"x2":14.9,"y2":9.83},{"x1":14.15,"y1":9.83,"x2":13.03,"y2":9.83},{"x1":16.03,"y1":10.13,"x2":14.9,"y2":10.13},{"x1":14.15,"y1":10.13,"x2":13.03,"y2":10.13}],"stairId":1,"riseShare":0.44,"direction":"+y","strings":[{"x1":14.9,"y1":10.51,"x2":14.9,"y2":8.26},{"x1":14.83,"y1":10.13,"x2":14.83,"y2":8.33},{"x1":14.15,"y1":10.51,"x2":14.15,"y2":8.26},{"x1":14.23,"y1":10.21,"x2":14.23,"y2":8.33}]}],[{"orientation":"h","x0":13.02,"x1":16.02,"y0":12.46,"y1":15.16,"treads":9,"lines":[{"x1":15.42,"y1":12.46,"x2":13.62,"y2":12.46},{"x1":16.02,"y1":13.06,"x2":14.89,"y2":13.06},{"x1":14.82,"y1":13.06,"x2":14.22,"y2":13.06},{"x1":14.14,"y1":13.06,"x2":13.02,"y2":13.06},{"x1":16.02,"y1":13.36,"x2":14.89,"y2":13.36},{"x1":14.14,"y1":13.36,"x2":13.02,"y2":13.36},{"x1":16.02,"y1":13.66,"x2":14.89,"y2":13.66},{"x1":14.14,"y1":13.66,"x2":13.02,"y2":13.66},{"x1":16.02,"y1":13.96,"x2":14.89,"y2":13.96},{"x1":14.14,"y1":13.96,"x2":13.02,"y2":13.96},{"x1":16.02,"y1":14.26,"x2":14.89,"y2":14.26},{"x1":14.14,"y1":14.26,"x2":13.02,"y2":14.26},{"x1":16.02,"y1":14.56,"x2":14.89,"y2":14.56},{"x1":14.14,"y1":14.56,"x2":13.02,"y2":14.56},{"x1":16.02,"y1":15.16,"x2":14.89,"y2":15.16},{"x1":14.14,"y1":15.16,"x2":13.02,"y2":15.16},{"x1":14.82,"y1":15.16,"x2":14.22,"y2":15.16}],"stairId":1,"riseShare":0.56,"direction":"+y","strings":[{"x1":13.62,"y1":12.46,"x2":13.62,"y2":16.13},{"x1":15.42,"y1":12.46,"x2":15.42,"y2":16.13},{"x1":14.89,"y1":15.23,"x2":14.89,"y2":12.98},{"x1":14.82,"y1":15.16,"x2":14.82,"y2":13.06},{"x1":14.82,"y1":12.98,"x2":14.82,"y2":11.86},{"x1":14.14,"y1":15.23,"x2":14.14,"y2":12.98},{"x1":14.22,"y1":15.16,"x2":14.22,"y2":13.06},{"x1":14.22,"y1":12.98,"x2":14.22,"y2":11.86},{"x1":14.52,"y1":12.98,"x2":14.52,"y2":11.86}]},{"orientation":"h","x0":13.02,"x1":16.02,"y0":8.33,"y1":10.13,"treads":7,"lines":[{"x1":16.02,"y1":8.33,"x2":14.89,"y2":8.33},{"x1":14.82,"y1":8.33,"x2":14.22,"y2":8.33},{"x1":14.14,"y1":8.33,"x2":13.02,"y2":8.33},{"x1":16.02,"y1":8.63,"x2":14.89,"y2":8.63},{"x1":14.14,"y1":8.63,"x2":13.02,"y2":8.63},{"x1":16.02,"y1":8.93,"x2":14.89,"y2":8.93},{"x1":14.14,"y1":8.93,"x2":13.02,"y2":8.93},{"x1":16.02,"y1":9.23,"x2":14.89,"y2":9.23},{"x1":14.14,"y1":9.23,"x2":13.02,"y2":9.23},{"x1":16.02,"y1":9.53,"x2":14.89,"y2":9.53},{"x1":14.14,"y1":9.53,"x2":13.02,"y2":9.53},{"x1":16.02,"y1":9.83,"x2":14.89,"y2":9.83},{"x1":14.14,"y1":9.83,"x2":13.02,"y2":9.83},{"x1":16.02,"y1":10.13,"x2":14.89,"y2":10.13},{"x1":14.14,"y1":10.13,"x2":13.02,"y2":10.13}],"stairId":1,"riseShare":0.44,"direction":"+y","strings":[{"x1":14.89,"y1":10.51,"x2":14.89,"y2":8.26},{"x1":14.82,"y1":10.13,"x2":14.82,"y2":8.33},{"x1":14.14,"y1":10.51,"x2":14.14,"y2":8.26},{"x1":14.22,"y1":10.21,"x2":14.22,"y2":8.33}]}]];

  // --- EXAMPLES entry (FIRST entry of the EXAMPLES array) ---
  // {
  //   id: 'apartment-3storey',
  //   name: '3-Storey Apartment Block with Ground-Floor Parking',
  //   blurb: "The owner’s own drawing, cleaned by Arch2Struct: a modern 3-storey apartment block with ground-floor parking. 74 columns and 90 beam spans across three floors, longest span 6.65 m. Stairs rise between every floor. Figures are computed by the engine from the cleaned walls — see the cleanup report on each floor.",
  //   storeys: [
  //     { name: 'Ground floor', level: 0, height: 3.0, walls: APARTMENT_WALLS[0], rooms: APARTMENT_ROOMS[0], stairs: APARTMENT_STAIRS[0] },
  //     { name: 'First floor', level: 1, height: 3.0, walls: APARTMENT_WALLS[1], rooms: APARTMENT_ROOMS[1], stairs: APARTMENT_STAIRS[1] },
  //     { name: 'Second floor', level: 2, height: 3.0, walls: APARTMENT_WALLS[2], rooms: APARTMENT_ROOMS[2], stairs: APARTMENT_STAIRS[2] }
  //   ]
  // }
  var EXAMPLES = [
    {
      id: 'apartment-3storey',
      name: '3-Storey Apartment Block with Ground-Floor Parking',
      blurb: "The owner’s own drawing, cleaned by Arch2Struct: a modern 3-storey apartment block with ground-floor parking. 74 columns and 90 beam spans across three floors, longest span 6.65 m. Stairs rise between every floor. Figures are computed by the engine from the cleaned walls — see the cleanup report on each floor.",
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: APARTMENT_WALLS[0], rooms: APARTMENT_ROOMS[0], stairs: APARTMENT_STAIRS[0] },
        { name: 'First floor', level: 1, height: 3.0, walls: APARTMENT_WALLS[1], rooms: APARTMENT_ROOMS[1], stairs: APARTMENT_STAIRS[1] },
        { name: 'Second floor', level: 2, height: 3.0, walls: APARTMENT_WALLS[2], rooms: APARTMENT_ROOMS[2], stairs: APARTMENT_STAIRS[2] }
      ]
    },
    {
      id: 'bungalow',
      name: '3-Bedroom Bungalow',
      blurb: '12 x 9 m single-storey family house. 15 columns, 21 beam spans, longest span 5.6 m.',
      storeys: [Object.assign({}, BUNGALOW_FLOOR)]
    },
    {
      id: 'alagbaka',
      name: '3-Storey Block — Alagbaka',
      blurb: 'Same 12 x 9 m plan repeated over three floors. 15 columns per floor, 45 total.',
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS },
        { name: 'First floor', level: 1, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS },
        { name: 'Second floor', level: 2, height: 3.0, walls: BUNGALOW_WALLS, rooms: BUNGALOW_ROOMS }
      ]
    },
    {
      id: 'duplex',
      name: '2-Storey Duplex — Open Plan',
      blurb: 'Open-plan ground floor: sitting and dining flow together with no column inside either room. 12 columns per floor.',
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
      blurb: 'L-shaped single-storey house: 12 m foot with a 5.6 m tower. 13 columns, longest span 5.6 m.',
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
