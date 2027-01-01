/* Arch2Struct MVP — js/data.js
 * The built-in example: WALLS + ROOMS ONLY. Columns and beams are NEVER
 * stored here — the engine (js/engine.js) computes them from these
 * walls+rooms. Every figure the UI shows comes from generateLayout()
 * output.
 *
 * Only one example remains (H8, owner decision 1 Jan 2027): the flagship,
 * the owner's own 2-storey apartment block with ground-floor parking.
 * The six other samples (bungalow, alagbaka, duplex, terrace, lshape,
 * hall) were deleted — the owner confirmed DELETE, so no sample data
 * for them lives anywhere in the app now.
 *
 * Room dims follow the drawing where the wall layout allows; where a
 * loop differs slightly the room polygon is the honest loop, not the
 * brief figure.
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
    var APARTMENT_ROOMS = [[{"name":"GYM","type":"Unlabelled","polygon":[[28.8,4.95],[32.65,4.95],[32.65,9.65],[28.8,9.65],[28.8,8.25]],"labelAt":[30.73,7.3]},{"name":"GENERAL LAUNDRY","type":"Unlabelled","polygon":[[22.15,4.95],[27.4,4.95],[27.4,8.25],[22.15,8.25]],"labelAt":[24.77,6.6]},{"name":"HELPER'S ROOM - 2","type":"Unlabelled","polygon":[[17.5,9.65],[17.5,13.95],[13.65,13.95],[13.65,13.85],[13.65,12.05],[13.65,9.65]],"labelAt":[15.57,11.8]},{"name":"HELPER'S ROOM - 4","type":"Unlabelled","polygon":[[28.8,9.65],[32.65,9.65],[32.65,13.95],[28.8,13.95],[28.8,13.85],[28.8,12.05]],"labelAt":[30.72,11.8]},{"name":"HELPER'S ROOM - 1","type":"Unlabelled","polygon":[[5.55,9.65],[9.4,9.65],[9.4,12.05],[9.4,13.85],[9.4,13.95],[5.55,13.95]],"labelAt":[7.48,11.8]},{"name":"HELPER'S ROOM - 3","type":"Unlabelled","polygon":[[20.7,9.65],[24.55,9.65],[24.55,12.05],[24.55,13.85],[24.55,13.95],[20.7,13.95]],"labelAt":[22.63,11.8]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[20.7,4.95],[22.15,4.95],[22.15,8.25],[27.4,8.25],[28.8,8.25],[28.8,9.65],[26.65,9.65],[24.55,9.65],[20.7,9.65]],"labelAt":[24.66,8.14]},{"name":"STAIRWELL","type":"Unlabelled","polygon":[[17.5,4.95],[20.7,4.95],[20.7,9.65],[17.5,9.65]],"labelAt":[19.1,7.3]},{"name":"TERRACE","type":"Unlabelled","polygon":[[24.55,12.05],[26.65,12.05],[28.8,12.05],[28.8,13.85],[24.55,13.85]],"labelAt":[26.67,12.95]},{"name":"TERRACE","type":"Unlabelled","polygon":[[9.4,12.05],[11.5,12.05],[13.65,12.05],[13.65,13.85],[9.4,13.85]],"labelAt":[11.53,12.95]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[28.8,9.65],[28.8,12.05],[26.65,12.05],[26.65,9.65]],"labelAt":[27.73,10.85]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[11.5,9.65],[13.65,9.65],[13.65,12.05],[11.5,12.05]],"labelAt":[12.58,10.85]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,9.65],[11.5,9.65],[11.5,12.05],[9.4,12.05]],"labelAt":[10.45,10.85]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.55,9.65],[26.65,9.65],[26.65,12.05],[24.55,12.05]],"labelAt":[25.6,10.85]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,4.95],[28.8,4.95],[28.8,8.25],[27.4,8.25]],"labelAt":[28.1,6.6]},{"name":"PARKING","type":"Unlabelled","polygon":[[5.55,4.95],[17.5,4.95],[17.5,9.65],[5.55,9.65]],"labelAt":[11.53,7.3]}],[{"name":"SITTING ROOM","type":"Sitting Room","polygon":[[20.7,5.7],[24.55,5.7],[24.55,7.15],[27.4,7.15],[27.4,9.6],[27.4,11.05],[24.55,11.05],[20.7,11.05],[20.7,7.15],[20.7,6.3]],"labelAt":[23.8,8.63]},{"name":"SITTING ROOM","type":"Sitting Room","polygon":[[13.65,5.7],[17.5,5.7],[17.5,6.3],[17.5,7.15],[17.5,11.05],[13.65,11.05],[10.8,11.05],[10.8,9.6],[10.8,7.15],[13.65,7.15]],"labelAt":[14.4,8.63]},{"name":"BEDROOM","type":"Bedroom","polygon":[[4.95,5.7],[9.4,5.7],[9.4,6.3],[9.4,9.6],[10.8,9.6],[10.8,11.05],[5.55,11.05],[4.95,11.05],[4.95,10.45]],"labelAt":[7.4,8.53]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[28.8,5.7],[33.25,5.7],[33.25,10.45],[33.25,11.05],[32.65,11.05],[27.4,11.05],[27.4,9.6],[28.8,9.6],[28.8,6.3]],"labelAt":[30.4,8.94]},{"name":"BEDROOM","type":"Bedroom","polygon":[[10.8,11.05],[10.8,12.15],[9.4,12.15],[9.4,15.3],[5.55,15.3],[5.55,11.05]],"labelAt":[7.7,13.04]},{"name":"BEDROOM","type":"Bedroom","polygon":[[27.4,11.05],[32.65,11.05],[32.65,15.3],[28.8,15.3],[28.8,12.15],[27.4,12.15]],"labelAt":[30.5,13.04]},{"name":"STAIRWELL","type":"Unlabelled","polygon":[[17.5,6.3],[20.7,6.3],[20.7,7.15],[20.7,11.05],[17.5,11.05],[17.5,7.15]],"labelAt":[19.1,8.17]},{"name":"STAIRWELL","type":"Unlabelled","polygon":[[17.5,11.05],[20.7,11.05],[20.7,15.75],[17.5,15.75]],"labelAt":[19.1,13.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,6.3],[28.8,6.3],[28.8,9.6],[27.4,9.6],[27.4,7.15]],"labelAt":[27.96,7.79]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,6.3],[10.8,6.3],[10.8,7.15],[10.8,9.6],[9.4,9.6]],"labelAt":[10.24,7.79]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,12.15],[28.8,12.15],[28.8,15.3],[27.4,15.3]],"labelAt":[28.1,13.73]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[10.8,12.15],[10.8,15.3],[9.4,15.3],[9.4,12.15]],"labelAt":[10.1,13.73]},{"name":"V/T","type":"Unlabelled","polygon":[[10.8,5.7],[13.65,5.7],[13.65,7.15],[10.8,7.15],[10.8,6.3]],"labelAt":[12.23,6.43]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.55,5.7],[27.4,5.7],[27.4,6.3],[27.4,7.15],[24.55,7.15]],"labelAt":[26.26,6.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,5.7],[28.8,5.7],[28.8,6.3],[27.4,6.3]],"labelAt":[28.1,6]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,5.7],[10.8,5.7],[10.8,6.3],[9.4,6.3]],"labelAt":[10.1,6]},{"name":"KITCHEN","type":"Kitchen","polygon":[[13.66,11.04],[17.49,11.04],[17.49,15.76],[13.66,15.76]],"labelAt":[15.57,13.4]},{"name":"DINING","type":"Dining","polygon":[[10.81,11.04],[13.66,11.04],[13.66,14.26],[10.81,14.26]],"labelAt":[12.24,12.65]},{"name":"TERRACE","type":"Unlabelled","polygon":[[10.81,14.26],[13.66,14.26],[13.66,15.76],[10.81,15.76]],"labelAt":[12.23,15.01]},{"name":"KITCHEN","type":"Kitchen","polygon":[[20.71,11.04],[24.54,11.04],[24.54,15.76],[20.71,15.76]],"labelAt":[22.63,13.4]},{"name":"DINING","type":"Dining","polygon":[[24.54,11.04],[27.39,11.04],[27.39,14.26],[24.54,14.26]],"labelAt":[25.97,12.65]},{"name":"TERRACE","type":"Unlabelled","polygon":[[24.54,14.26],[27.39,14.26],[27.39,15.76],[24.54,15.76]],"labelAt":[25.96,15.01]}],[{"name":"SITTING ROOM","type":"Sitting Room","polygon":[[20.7,5.7],[24.55,5.7],[24.55,7.15],[27.4,7.15],[27.4,9.6],[27.4,11.05],[24.55,11.05],[20.7,11.05],[20.7,7.15],[20.7,6.3]],"labelAt":[23.8,8.63]},{"name":"SITTING ROOM","type":"Sitting Room","polygon":[[13.65,5.7],[17.5,5.7],[17.5,6.3],[17.5,7.15],[17.5,11.05],[13.65,11.05],[10.8,11.05],[10.8,9.6],[10.8,7.15],[13.65,7.15]],"labelAt":[14.4,8.63]},{"name":"BEDROOM","type":"Bedroom","polygon":[[4.95,5.7],[9.4,5.7],[9.4,6.3],[9.4,9.6],[10.8,9.6],[10.8,11.05],[5.55,11.05],[4.95,11.05],[4.95,10.45]],"labelAt":[7.4,8.53]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[28.8,5.7],[33.25,5.7],[33.25,10.45],[33.25,11.05],[32.65,11.05],[27.4,11.05],[27.4,9.6],[28.8,9.6],[28.8,6.3]],"labelAt":[30.4,8.94]},{"name":"BEDROOM","type":"Bedroom","polygon":[[10.8,11.05],[10.8,12.15],[9.4,12.15],[9.4,15.3],[5.55,15.3],[5.55,11.05]],"labelAt":[7.7,13.04]},{"name":"BEDROOM","type":"Bedroom","polygon":[[27.4,11.05],[32.65,11.05],[32.65,15.3],[28.8,15.3],[28.8,12.15],[27.4,12.15]],"labelAt":[30.5,13.04]},{"name":"STAIRWELL","type":"Unlabelled","polygon":[[17.5,6.3],[20.7,6.3],[20.7,7.15],[20.7,11.05],[17.5,11.05],[17.5,7.15]],"labelAt":[19.1,8.17]},{"name":"STAIRWELL","type":"Unlabelled","polygon":[[17.5,11.05],[20.7,11.05],[20.7,15.75],[17.5,15.75]],"labelAt":[19.1,13.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,6.3],[28.8,6.3],[28.8,9.6],[27.4,9.6],[27.4,7.15]],"labelAt":[27.96,7.79]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,6.3],[10.8,6.3],[10.8,7.15],[10.8,9.6],[9.4,9.6]],"labelAt":[10.24,7.79]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,12.15],[28.8,12.15],[28.8,15.3],[27.4,15.3]],"labelAt":[28.1,13.73]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[10.8,12.15],[10.8,15.3],[9.4,15.3],[9.4,12.15]],"labelAt":[10.1,13.73]},{"name":"V/T","type":"Unlabelled","polygon":[[10.8,5.7],[13.65,5.7],[13.65,7.15],[10.8,7.15],[10.8,6.3]],"labelAt":[12.23,6.43]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[24.55,5.7],[27.4,5.7],[27.4,6.3],[27.4,7.15],[24.55,7.15]],"labelAt":[26.26,6.4]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[27.4,5.7],[28.8,5.7],[28.8,6.3],[27.4,6.3]],"labelAt":[28.1,6]},{"name":"Unlabelled","type":"Unlabelled","polygon":[[9.4,5.7],[10.8,5.7],[10.8,6.3],[9.4,6.3]],"labelAt":[10.1,6]},{"name":"KITCHEN","type":"Kitchen","polygon":[[13.65,11.04],[17.48,11.04],[17.48,15.76],[13.65,15.76]],"labelAt":[15.57,13.4]},{"name":"DINING","type":"Dining","polygon":[[10.8,11.04],[13.65,11.04],[13.65,14.26],[10.8,14.26]],"labelAt":[12.23,12.65]},{"name":"TERRACE","type":"Unlabelled","polygon":[[10.8,14.26],[13.65,14.26],[13.65,15.76],[10.8,15.76]],"labelAt":[12.23,15.01]},{"name":"KITCHEN","type":"Kitchen","polygon":[[20.7,11.04],[24.53,11.04],[24.53,15.76],[20.7,15.76]],"labelAt":[22.62,13.4]},{"name":"DINING","type":"Dining","polygon":[[24.53,11.04],[27.38,11.04],[27.38,14.26],[24.53,14.26]],"labelAt":[25.96,12.65]},{"name":"TERRACE","type":"Unlabelled","polygon":[[24.53,14.26],[27.38,14.26],[27.38,15.76],[24.53,15.76]],"labelAt":[25.96,15.01]}]];
    var APARTMENT_STAIRS = [[{"orientation":"h","x0":19.2,"x1":20.7,"y0":6.3,"y1":8.7,"treads":10,"lines":[{"x1":20.7,"y1":6.3,"x2":19.2,"y2":6.3},{"x1":20.7,"y1":6.54,"x2":19.2,"y2":6.54},{"x1":20.7,"y1":6.78,"x2":19.2,"y2":6.78},{"x1":20.7,"y1":7.02,"x2":19.2,"y2":7.02},{"x1":20.7,"y1":7.26,"x2":19.2,"y2":7.26},{"x1":20.7,"y1":7.5,"x2":19.2,"y2":7.5},{"x1":20.7,"y1":7.74,"x2":19.2,"y2":7.74},{"x1":20.7,"y1":7.98,"x2":19.2,"y2":7.98},{"x1":20.7,"y1":8.22,"x2":19.2,"y2":8.22},{"x1":20.7,"y1":8.46,"x2":19.2,"y2":8.46},{"x1":20.7,"y1":8.7,"x2":19.2,"y2":8.7}],"stairId":1,"riseShare":0.59,"direction":"+y","strings":[{"x1":19.2,"y1":6.3,"x2":19.2,"y2":8.7},{"x1":20.7,"y1":6.3,"x2":20.7,"y2":8.7}]},{"orientation":"h","x0":17.5,"x1":19,"y0":6.3,"y1":7.98,"treads":7,"lines":[{"x1":19,"y1":6.3,"x2":17.5,"y2":6.3},{"x1":19,"y1":6.54,"x2":17.5,"y2":6.54},{"x1":19,"y1":6.78,"x2":17.5,"y2":6.78},{"x1":19,"y1":7.02,"x2":17.5,"y2":7.02},{"x1":19,"y1":7.26,"x2":17.5,"y2":7.26},{"x1":19,"y1":7.5,"x2":17.5,"y2":7.5},{"x1":19,"y1":7.74,"x2":17.5,"y2":7.74},{"x1":19,"y1":7.98,"x2":17.5,"y2":7.98}],"stairId":1,"riseShare":0.41,"direction":"+y","strings":[{"x1":17.5,"y1":6.3,"x2":17.5,"y2":7.98},{"x1":19,"y1":6.3,"x2":19,"y2":7.98}]}],[{"orientation":"h","x0":19.2,"x1":20.7,"y0":6.3,"y1":8.46,"treads":9,"lines":[{"x1":20.7,"y1":6.3,"x2":19.2,"y2":6.3},{"x1":20.7,"y1":6.54,"x2":19.2,"y2":6.54},{"x1":20.7,"y1":6.78,"x2":19.2,"y2":6.78},{"x1":20.7,"y1":7.02,"x2":19.2,"y2":7.02},{"x1":20.7,"y1":7.26,"x2":19.2,"y2":7.26},{"x1":20.7,"y1":7.5,"x2":19.2,"y2":7.5},{"x1":20.7,"y1":7.74,"x2":19.2,"y2":7.74},{"x1":20.7,"y1":7.98,"x2":19.2,"y2":7.98},{"x1":20.7,"y1":8.22,"x2":19.2,"y2":8.22},{"x1":20.7,"y1":8.46,"x2":19.2,"y2":8.46}],"stairId":1,"riseShare":0.56,"direction":"+y","strings":[{"x1":19.2,"y1":6.3,"x2":19.2,"y2":8.46},{"x1":20.7,"y1":6.3,"x2":20.7,"y2":8.46}]},{"orientation":"h","x0":17.5,"x1":19,"y0":6.3,"y1":7.98,"treads":7,"lines":[{"x1":19,"y1":6.3,"x2":17.5,"y2":6.3},{"x1":19,"y1":6.54,"x2":17.5,"y2":6.54},{"x1":19,"y1":6.78,"x2":17.5,"y2":6.78},{"x1":19,"y1":7.02,"x2":17.5,"y2":7.02},{"x1":19,"y1":7.26,"x2":17.5,"y2":7.26},{"x1":19,"y1":7.5,"x2":17.5,"y2":7.5},{"x1":19,"y1":7.74,"x2":17.5,"y2":7.74},{"x1":19,"y1":7.98,"x2":17.5,"y2":7.98}],"stairId":1,"riseShare":0.44,"direction":"+y","strings":[{"x1":17.5,"y1":6.3,"x2":17.5,"y2":7.98},{"x1":19,"y1":6.3,"x2":19,"y2":7.98}]}],[{"orientation":"h","x0":19.2,"x1":20.7,"y0":6.3,"y1":8.46,"treads":9,"lines":[{"x1":20.7,"y1":6.3,"x2":19.2,"y2":6.3},{"x1":20.7,"y1":6.54,"x2":19.2,"y2":6.54},{"x1":20.7,"y1":6.78,"x2":19.2,"y2":6.78},{"x1":20.7,"y1":7.02,"x2":19.2,"y2":7.02},{"x1":20.7,"y1":7.26,"x2":19.2,"y2":7.26},{"x1":20.7,"y1":7.5,"x2":19.2,"y2":7.5},{"x1":20.7,"y1":7.74,"x2":19.2,"y2":7.74},{"x1":20.7,"y1":7.98,"x2":19.2,"y2":7.98},{"x1":20.7,"y1":8.22,"x2":19.2,"y2":8.22},{"x1":20.7,"y1":8.46,"x2":19.2,"y2":8.46}],"stairId":1,"riseShare":0.56,"direction":"+y","strings":[{"x1":19.2,"y1":6.3,"x2":19.2,"y2":8.46},{"x1":20.7,"y1":6.3,"x2":20.7,"y2":8.46}]},{"orientation":"h","x0":17.5,"x1":19,"y0":6.3,"y1":7.98,"treads":7,"lines":[{"x1":19,"y1":6.3,"x2":17.5,"y2":6.3},{"x1":19,"y1":6.54,"x2":17.5,"y2":6.54},{"x1":19,"y1":6.78,"x2":17.5,"y2":6.78},{"x1":19,"y1":7.02,"x2":17.5,"y2":7.02},{"x1":19,"y1":7.26,"x2":17.5,"y2":7.26},{"x1":19,"y1":7.5,"x2":17.5,"y2":7.5},{"x1":19,"y1":7.74,"x2":17.5,"y2":7.74},{"x1":19,"y1":7.98,"x2":17.5,"y2":7.98}],"stairId":1,"riseShare":0.44,"direction":"+y","strings":[{"x1":17.5,"y1":6.3,"x2":17.5,"y2":7.98},{"x1":19,"y1":6.3,"x2":19,"y2":7.98}]}]];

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
      // Room labels the drawing itself gave (derived from the DWG's
      // MTEXT room names, assigned by point-in-polygon — never
      // hand-typed). Stored as roomLabels entries with `prev` equal
      // to the drawing state, so a hand label wins and clearing it
      // restores the drawing label. Rooms the drawing did not name
      // stay Unlabelled. (1 Jan 2027, plan-drawing fix: the
      // Kitchen/Dining/Terrace rooms on the upper floors and the
      // ground-floor PARKING are now real rooms — their loops were
      // left open by cleanup dropping short closing segments, so
      // buildRooms never made them; their polygons follow the
      // stored wall centrelines extended to the intersections.
      // STAIRWELL is named from the stair flights the room
      // contains, not from a drawing text — its type stays
      // Unlabelled, and clearing it returns the room to
      // Unlabelled. labelAt is the polygon's area centroid: the
      // DXF insertion point is a text-block top-left corner and
      // the renderer centres labels, so an insertion point puts
      // a long name half outside its room. Existing room indices
      // are preserved — new rooms are appended at the end.)
      roomLabels: {"0":{"0":{"type":"Unlabelled","custom":"GYM","prev":{"type":"Unlabelled","name":"GYM"}},"1":{"type":"Unlabelled","custom":"GENERAL LAUNDRY","prev":{"type":"Unlabelled","name":"GENERAL LAUNDRY"}},"2":{"type":"Unlabelled","custom":"HELPER'S ROOM - 2","prev":{"type":"Unlabelled","name":"HELPER'S ROOM - 2"}},"3":{"type":"Unlabelled","custom":"HELPER'S ROOM - 4","prev":{"type":"Unlabelled","name":"HELPER'S ROOM - 4"}},"4":{"type":"Unlabelled","custom":"HELPER'S ROOM - 1","prev":{"type":"Unlabelled","name":"HELPER'S ROOM - 1"}},"5":{"type":"Unlabelled","custom":"HELPER'S ROOM - 3","prev":{"type":"Unlabelled","name":"HELPER'S ROOM - 3"}},"7":{"type":"Unlabelled","custom":"STAIRWELL","prev":{"type":"Unlabelled","name":"Unlabelled"}},"8":{"type":"Unlabelled","custom":"TERRACE","prev":{"type":"Unlabelled","name":"TERRACE"}},"9":{"type":"Unlabelled","custom":"TERRACE","prev":{"type":"Unlabelled","name":"TERRACE"}},"15":{"type":"Unlabelled","custom":"PARKING","prev":{"type":"Unlabelled","name":"PARKING"}}},"1":{"0":{"type":"Sitting Room","custom":"SITTING ROOM","prev":{"type":"Sitting Room","name":"SITTING ROOM"}},"1":{"type":"Sitting Room","custom":"SITTING ROOM","prev":{"type":"Sitting Room","name":"SITTING ROOM"}},"2":{"type":"Bedroom","custom":"BEDROOM","prev":{"type":"Bedroom","name":"BEDROOM"}},"4":{"type":"Bedroom","custom":"BEDROOM","prev":{"type":"Bedroom","name":"BEDROOM"}},"5":{"type":"Bedroom","custom":"BEDROOM","prev":{"type":"Bedroom","name":"BEDROOM"}},"6":{"type":"Unlabelled","custom":"STAIRWELL","prev":{"type":"Unlabelled","name":"Unlabelled"}},"7":{"type":"Unlabelled","custom":"STAIRWELL","prev":{"type":"Unlabelled","name":"Unlabelled"}},"12":{"type":"Unlabelled","custom":"V/T","prev":{"type":"Unlabelled","name":"V/T"}},"16":{"type":"Kitchen","custom":"KITCHEN","prev":{"type":"Kitchen","name":"KITCHEN"}},"17":{"type":"Dining","custom":"DINING","prev":{"type":"Dining","name":"DINING"}},"18":{"type":"Unlabelled","custom":"TERRACE","prev":{"type":"Unlabelled","name":"TERRACE"}},"19":{"type":"Kitchen","custom":"KITCHEN","prev":{"type":"Kitchen","name":"KITCHEN"}},"20":{"type":"Dining","custom":"DINING","prev":{"type":"Dining","name":"DINING"}},"21":{"type":"Unlabelled","custom":"TERRACE","prev":{"type":"Unlabelled","name":"TERRACE"}}},"2":{"0":{"type":"Sitting Room","custom":"SITTING ROOM","prev":{"type":"Sitting Room","name":"SITTING ROOM"}},"1":{"type":"Sitting Room","custom":"SITTING ROOM","prev":{"type":"Sitting Room","name":"SITTING ROOM"}},"2":{"type":"Bedroom","custom":"BEDROOM","prev":{"type":"Bedroom","name":"BEDROOM"}},"4":{"type":"Bedroom","custom":"BEDROOM","prev":{"type":"Bedroom","name":"BEDROOM"}},"5":{"type":"Bedroom","custom":"BEDROOM","prev":{"type":"Bedroom","name":"BEDROOM"}},"6":{"type":"Unlabelled","custom":"STAIRWELL","prev":{"type":"Unlabelled","name":"Unlabelled"}},"7":{"type":"Unlabelled","custom":"STAIRWELL","prev":{"type":"Unlabelled","name":"Unlabelled"}},"12":{"type":"Unlabelled","custom":"V/T","prev":{"type":"Unlabelled","name":"V/T"}},"16":{"type":"Kitchen","custom":"KITCHEN","prev":{"type":"Kitchen","name":"KITCHEN"}},"17":{"type":"Dining","custom":"DINING","prev":{"type":"Dining","name":"DINING"}},"18":{"type":"Unlabelled","custom":"TERRACE","prev":{"type":"Unlabelled","name":"TERRACE"}},"19":{"type":"Kitchen","custom":"KITCHEN","prev":{"type":"Kitchen","name":"KITCHEN"}},"20":{"type":"Dining","custom":"DINING","prev":{"type":"Dining","name":"DINING"}},"21":{"type":"Unlabelled","custom":"TERRACE","prev":{"type":"Unlabelled","name":"TERRACE"}}}},
      storeys: [
        { name: 'Ground floor', level: 0, height: 3.0, walls: APARTMENT_WALLS[0], rooms: APARTMENT_ROOMS[0], stairs: APARTMENT_STAIRS[0] },
        { name: 'First floor', level: 1, height: 3.0, walls: APARTMENT_WALLS[1], rooms: APARTMENT_ROOMS[1], stairs: APARTMENT_STAIRS[1] },
        { name: 'Second floor', level: 2, height: 3.0, walls: APARTMENT_WALLS[2], rooms: APARTMENT_ROOMS[2], stairs: APARTMENT_STAIRS[2] }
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
