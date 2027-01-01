/* Arch2Struct MVP — js/engine.js
 * Placement engine. PURE and deterministic: same input -> same output.
 * No randomness, no Date, no DOM.
 *   generateLayout(floor, prefs) -> { columns, beams, warnings, rejected, stats }
 *     Columns carry .reason / .reasonText (why each kept column is
 *     needed); `rejected` lists every candidate NOT placed, with its
 *     reason. See selectColumns() for the necessity rule.
 *   checkContinuity(layoutsByFloor) -> layouts with column status
 *     (continuing / new / discontinued) and per-floor ghosts.
 *   roomTypeFromLabel(text) -> room type string.
 *   roomWeight(room, prefs) -> aesthetic weight 1/2/3 for a room.
 *   midRoomViolation(col, rooms, prefs) -> the High-weight room a
 *     column sits strictly inside, or null (editor moved/added
 *     columns only — generateLayout never proposes a mid-room column).
 *   columnOutsideFootprint(col, walls, rooms) -> { outside, reason,
 *     distM, message } (F4 footprint test — see the function).
 *   buildRooms(walls, texts) -> rooms from closed wall loops + labels.
 * UMD-style: window.A2S.engine in the browser, module.exports in Node.
 */
(function () {
  'use strict';

  var geometry = (typeof module !== 'undefined' && module.exports)
    ? require('./geometry.js')
    : (typeof window !== 'undefined' ? window.A2S.geometry : null);

  var GRID = 0.05;          // candidate snap grid (m)
  var CONTINUITY_TOL = 0.15; // m: same-position tolerance across floors
  var BEAM_SUPPORT_TOL = 0.15; // m: beam passes under a new column
  var SECONDARY_OFFSET = 0.60; // m: a door/window line sits this far off its wall
  var SECONDARY_OVERLAP = 1.0; // m: min overlap of a secondary line with its wall line
  var TOL = 0.011;           // m: exact-match tolerance on the 0.05 m grid

  // BS 8110 standards (never invented — see ARCHITECTURE.md).
  var STANDARDS = {
    maxSpan: 6.0,
    minSpan: 2.5,
    colSize: [225, 225],
    beamSize: [225, 450],
    code: 'BS 8110',
    roomWeights: {
      'Sitting Room': 3, 'Dining': 3, 'Bedroom': 2, 'Kitchen': 1,
      'Toilet': 1, 'Corridor': 1, 'Hall': 2, 'Stairwell': 1, 'Store': 1,
      'Unlabelled': 2
    }
  };

  var ROOM_WEIGHT_LABEL = { 3: 'High', 2: 'Medium', 1: 'Low' };

  function defaultPrefs() {
    return {
      maxSpan: STANDARDS.maxSpan,
      minSpan: STANDARDS.minSpan,
      colSize: STANDARDS.colSize.slice(),
      beamSize: STANDARDS.beamSize.slice(),
      code: STANDARDS.code,
      roomWeights: {
        'Sitting Room': 3, 'Dining': 3, 'Bedroom': 2, 'Kitchen': 1,
        'Toilet': 1, 'Corridor': 1, 'Hall': 2, 'Stairwell': 1, 'Store': 1,
        'Unlabelled': 2
      }
    };
  }

  function roomWeight(room, prefs) {
    var w = prefs.roomWeights && prefs.roomWeights[room.type];
    if (typeof w === 'number') return w;
    var std = STANDARDS.roomWeights[room.type];
    return typeof std === 'number' ? std : 2;
  }

  // Mid-room check (room labelling): a column strictly INSIDE a
  // High-weight room (weight >= 3 — a labelled living/dining room)
  // violates the aesthetics rule — columns belong in walls, corners
  // and party walls, never mid-room. A point ON a wall is 'boundary',
  // never a violation; Medium/Low rooms never violate. Returns
  // { room, roomIndex, weight, roomName } or null.
  // NOTE: the placement engine only ever proposes candidates on wall
  // lines (see findCandidates), so generateLayout can never produce
  // a mid-room column under rule D2 — this check exists for the two
  // paths where a column CAN land mid-room: a user-moved column and
  // a user-added column in the editor. Those paths warn, never block
  // (deviations warn by name but are always allowed).
  function midRoomViolation(col, rooms, prefs) {
    if (!col || !rooms || !rooms.length) return null;
    var p = prefs || defaultPrefs();
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      if (!r || !r.polygon || r.polygon.length < 3) continue;
      var w = roomWeight(r, p);
      if (w < 3) continue;
      var where = geometry.pointInPolygon({ x: col.x, y: col.y }, r.polygon);
      if (where === 'inside') {
        return { room: r, roomIndex: i, weight: w, roomName: r.name || r.type || ('Room ' + (i + 1)) };
      }
    }
    return null;
  }

  // Footprint test (F4, 1 Jan 2027).
  // A column is OUTSIDE the floor footprint when it lies outside every
  // room polygon AND farther than FOOTPRINT_TOL (0.05 m — the same
  // tolerance the editor's OFF_WALL check uses) from every wall of the
  // MAIN wall fabric. The main fabric is the proximity component —
  // walls joined when their minimum segment distance is at most
  // FOOTPRINT_GAP (2.0 m, cleanup's own maxBridge: gaps up to 2 m are
  // bridged into one wall line, so walls within 2 m are one fabric; a
  // wall group farther than 2 m from every other wall is detached) —
  // that touches a room; when no component touches a room, the largest
  // component by wall length is the fabric.
  //
  // Why this shape, not rooms alone or walls alone (measured 1 Jan 2027):
  //  - Rooms alone false-positives when room formation fails: on the
  //    Crescent Court bypass (single-centreline walls) rooms collapse
  //    to 1 per floor (the lift shaft) while 24-29 real columns per
  //    floor stand on walls outside it — a room-only check would flag
  //    the whole structure.
  //  - Walls alone never flags a column standing on a detached wall
  //    the drawing should not have turned into structure: a stray
  //    face-pair wall 5 m from a 12x8 m building yields 2 generated
  //    columns at its ends that are on a wall but outside the plan —
  //    the extraction CAN produce those, and only the proximity test
  //    catches them.
  //  - Per-floor: the test reads only the floor's own walls and rooms,
  //    so a P6 datum shift (a whole floor translated 0.5 m by a
  //    different view origin) cannot false-positive — the column moves
  //    with its own floor's walls.
  // Returns { outside: false } or { outside: true,
  //   reason: 'detached' | 'remote', distM, message } where distM is the
  // distance to the nearest main-fabric wall (null when the floor has
  // no walls). 'remote' = off every wall; 'detached' = on a wall, but
  // only a detached-group wall. Deterministic: no randomness, no Date.
  var FOOTPRINT_TOL = 0.05;
  var FOOTPRINT_GAP = 2.0;
  function segSegDist(a, b) {
    var pa = { x: a.x1, y: a.y1 }, pb = { x: a.x2, y: a.y2 };
    var qa = { x: b.x1, y: b.y1 }, qb = { x: b.x2, y: b.y2 };
    if (geometry.segIntersectionPoints(pa, pb, qa, qb).length) return 0;
    return Math.min(
      geometry.distPointToSegment(pa, qa, qb),
      geometry.distPointToSegment(pb, qa, qb),
      geometry.distPointToSegment(qa, pa, pb),
      geometry.distPointToSegment(qb, pa, pb));
  }
  function columnOutsideFootprint(col, walls, rooms) {
    var ws = walls || [], rs = rooms || [];
    var p = { x: col.x, y: col.y };
    var inRoom = rs.some(function (r) {
      if (!r || !r.polygon || r.polygon.length < 3) return false;
      var s = geometry.pointInPolygon(p, r.polygon);
      return s === 'inside' || s === 'boundary';
    });
    if (inRoom) return { outside: false };
    // Proximity components at FOOTPRINT_GAP (union-find over walls).
    var n = ws.length, parent = [];
    var i, j;
    for (i = 0; i < n; i++) parent.push(i);
    function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }
    for (i = 0; i < n; i++) {
      for (j = i + 1; j < n; j++) {
        if (segSegDist(ws[i], ws[j]) <= FOOTPRINT_GAP) {
          var fa = find(i), fb = find(j);
          if (fa !== fb) parent[fa] = fb;
        }
      }
    }
    var comps = {};
    ws.forEach(function (w, idx) {
      var r = find(idx);
      (comps[r] = comps[r] || { walls: [], len: 0 }).walls.push(w);
      comps[r].len += Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    });
    var list = Object.keys(comps).map(function (k) { return comps[k]; });
    function touchesRoom(comp) {
      return comp.walls.some(function (w) {
        return [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }].some(function (ep) {
          return rs.some(function (r) {
            if (!r || !r.polygon || r.polygon.length < 3) return false;
            var s = geometry.pointInPolygon(ep, r.polygon);
            return s === 'inside' || s === 'boundary';
          });
        });
      });
    }
    var main = list.filter(touchesRoom);
    if (!main.length && list.length) {
      main = [list.slice().sort(function (a, b) { return b.len - a.len; })[0]];
    }
    function nearestDist(compList) {
      var d = Infinity;
      compList.forEach(function (comp) {
        comp.walls.forEach(function (w) {
          d = Math.min(d, geometry.distPointToSegment(p, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }));
        });
      });
      return d;
    }
    var dMain = nearestDist(main);
    if (dMain <= FOOTPRINT_TOL) return { outside: false };
    var dAny = nearestDist(list);
    var distM = isFinite(dMain) ? geometry.round2(dMain) : null;
    if (dAny <= FOOTPRINT_TOL) {
      return { outside: true, reason: 'detached', distM: distM,
        message: 'Column ' + col.id + ' sits outside the plan footprint — it stands on a wall group detached from the main plan (nearest main wall ' + (distM == null ? '—' : distM + ' m') + ' away). Check whether that wall belongs to this floor.' };
    }
    return { outside: true, reason: 'remote', distM: isFinite(dAny) ? geometry.round2(dAny) : null,
      message: 'Column ' + col.id + ' sits outside the plan footprint' +
        (isFinite(dAny) ? ' — ' + geometry.round2(dAny) + ' m from the nearest wall' : ' — no wall on this floor') +
        '. Move it back onto the plan or an intersection.' };
  }

  /** Room type from a label's words (DXF TEXT or a typed name). */
  function roomTypeFromLabel(text) {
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

  // ---------------------------------------------------------------- rooms
  /**
   * Rooms from closed wall loops containing a label point.
   * walls: [{x1,y1,x2,y2}], texts: [{text,x,y}].
   * Returns [{ name, type, polygon: [[x,y],...], labelAt: [x,y] }].
   * Loops with no label -> type 'Unlabelled' (Medium weight), editable.
   */
  function buildRooms(walls, texts) {
    var faces = findFaces(walls);
    var rooms = [];
    var usedTexts = {};
    faces.forEach(function (face) {
      var area = geometry.polygonArea(face);
      if (area < 0.5) return; // slivers are not rooms
      // Several label texts can fall inside one room (the owner's
      // drawing writes TERRACE at a room's edge and SITTING ROOM at
      // its centre). Prefer a text that names a known room type;
      // among those, the one nearest the room centroid — never DXF
      // order, which would let an edge note rename the room.
      var label = null;
      var labelIdx = -1;
      var bestScore = null;
      var cen = geometry.polygonCentroid(face);
      for (var i = 0; i < (texts || []).length; i++) {
        if (usedTexts[i]) continue;
        var tp = { x: texts[i].x, y: texts[i].y };
        var where = geometry.pointInPolygon(tp, face);
        if (where !== 'inside' && where !== 'boundary') continue;
        var known = roomTypeFromLabel(texts[i].text) !== 'Unlabelled' ? 0 : 1;
        var d = Math.hypot(tp.x - cen.x, tp.y - cen.y);
        var score = known * 1e6 + d;
        if (bestScore === null || score < bestScore) { bestScore = score; label = texts[i]; labelIdx = i; }
      }
      var type, name, labelAt;
      if (label) {
        usedTexts[labelIdx] = true;
        type = roomTypeFromLabel(label.text);
        name = type === 'Unlabelled' ? String(label.text) : label.text;
        labelAt = [label.x, label.y];
      } else {
        type = 'Unlabelled';
        name = 'Unlabelled';
        var c = geometry.polygonCentroid(face);
        labelAt = [geometry.round2(c.x), geometry.round2(c.y)];
      }
      rooms.push({
        name: name, type: type,
        polygon: face.map(function (p) { return [geometry.round2(p[0]), geometry.round2(p[1])]; }),
        labelAt: labelAt
      });
    });
    // Largest room first — the order the greedy cover walks.
    rooms.sort(function (a, b) { return geometry.polygonArea(b.polygon) - geometry.polygonArea(a.polygon); });
    return rooms;
  }

  /**
   * Interior faces of the planar wall graph (left-face traversal).
   * Returns arrays of [x, y] vertices (CCW, positive area).
   */
  function findFaces(walls) {
    // Nodes: endpoints + intersections, snapped.
    var nodeMap = {};
    var nodes = [];
    function nodeId(p) {
      var q = geometry.snapPoint(p, GRID);
      var k = q.x.toFixed(2) + ',' + q.y.toFixed(2);
      if (!(k in nodeMap)) { nodeMap[k] = nodes.length; nodes.push(q); }
      return nodeMap[k];
    }
    var segs = (walls || []).map(function (w) {
      return { a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 } };
    });
    // Split every segment at every point lying on it.
    var splitPts = segs.map(function () { return []; });
    segs.forEach(function (s, i) {
      splitPts[i].push(s.a, s.b);
      segs.forEach(function (o) {
        if (o === s) return;
        geometry.segIntersectionPoints(s.a, s.b, o.a, o.b).forEach(function (p) {
          splitPts[i].push(p);
        });
      });
    });
    // Directed edges between adjacent split points.
    var adj = {}; // nodeIdx -> [{ to, angle }]
    function addEdge(u, v) {
      if (u === v) return;
      var a = nodes[u], b = nodes[v];
      var ang = Math.atan2(b.y - a.y, b.x - a.x);
      (adj[u] = adj[u] || []).push({ to: v, angle: ang });
    }
    splitPts.forEach(function (pts, i) {
      var s = segs[i];
      var dir = geometry.sub(s.b, s.a);
      var len2 = geometry.dot(dir, dir);
      var uniq = {};
      var ordered = [];
      pts.forEach(function (p) {
        var k = geometry.keyOf(p, GRID);
        if (uniq[k]) return;
        uniq[k] = true;
        var t = len2 < 1e-12 ? 0 : geometry.dot(geometry.sub(p, s.a), dir) / len2;
        ordered.push({ p: p, t: t });
      });
      ordered.sort(function (x, y) { return x.t - y.t; });
      for (var k = 0; k + 1 < ordered.length; k++) {
        var u = nodeId(ordered[k].p), v = nodeId(ordered[k + 1].p);
        addEdge(u, v);
        addEdge(v, u);
      }
    });
    Object.keys(adj).forEach(function (u) {
      adj[u].sort(function (a, b) { return a.angle - b.angle; });
    });

    // Left-face walk: at vertex v, having arrived along edge u->v, leave by
    // the outgoing edge that is next clockwise from the reversed arrival
    // direction (keeps the face on the left).
    function nextEdge(u, v) {
      var out = adj[v] || [];
      if (!out.length) return -1;
      var revAngle = Math.atan2(nodes[u].y - nodes[v].y, nodes[u].x - nodes[v].x);
      // Outgoing edges are sorted CCW by angle. Pick the predecessor of
      // revAngle in that circular order: the largest angle STRICTLY less
      // than revAngle (the reverse edge itself must never be picked —
      // that would backtrack). If none, wrap to the largest angle
      // overall. At a dead end (single outgoing edge) that IS the
      // reverse edge, so a spur is correctly walked out and back.
      var best = -1, bestAng = -Infinity;
      for (var i = 0; i < out.length; i++) {
        var a = out[i].angle;
        if (a < revAngle - 1e-12 && a > bestAng) { bestAng = a; best = i; }
      }
      if (best === -1) best = out.length - 1; // wrap: largest angle overall
      return out[best].to;
    }

    var visited = {};
    var faces = [];
    Object.keys(adj).forEach(function (uStr) {
      var u = parseInt(uStr, 10);
      (adj[u] || []).forEach(function (e) {
        var v = e.to;
        var edgeKey = u + '>' + v;
        if (visited[edgeKey]) return;
        // Walk the face starting with directed edge u -> v.
        var path = [u, v];
        visited[edgeKey] = true;
        var prev = u, cur = v, guard = 0;
        while (cur !== u && guard < 10000) {
          var nxt = nextEdge(prev, cur);
          if (nxt === -1) break;
          visited[cur + '>' + nxt] = true;
          path.push(nxt);
          prev = cur; cur = nxt; guard++;
        }
        if (cur === u && path.length >= 4) {
          var poly = path.slice(0, -1).map(function (idx) { return [nodes[idx].x, nodes[idx].y]; });
          // Strip spurs: a spur is walked out and back (A -> B -> A), so
          // remove spike tips (vertex whose neighbours are equal) and
          // consecutive duplicates, leaving a clean simple polygon.
          var cleaned = poly;
          var changed = true;
          while (changed && cleaned.length > 3) {
            changed = false;
            var next = [];
            for (var s = 0; s < cleaned.length; s++) {
              var prev = cleaned[(s - 1 + cleaned.length) % cleaned.length];
              var nxt = cleaned[(s + 1) % cleaned.length];
              var curPt = cleaned[s];
              var isSpike = (prev[0] === nxt[0] && prev[1] === nxt[1]);
              var isDup = (curPt[0] === nxt[0] && curPt[1] === nxt[1]);
              if (isSpike || isDup) { changed = true; continue; }
              next.push(curPt);
            }
            cleaned = next;
          }
          poly = cleaned;
          var area = geometry.polygonSignedArea(poly);
          if (area > 0.25) faces.push(poly); // CCW = interior face
        }
      });
    });
    // Dedupe identical faces.
    var seen = {};
    return faces.filter(function (f) {
      var k = f.map(function (p) { return p[0].toFixed(2) + ',' + p[1].toFixed(2); }).sort().join('|');
      if (seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  // ------------------------------------------------------------- candidates
  /**
   * Candidate column positions: wall intersections + wall corners + wall
   * endpoints, snapped to the 0.05 m grid, deduplicated.
   * Each candidate carries the wall directions meeting there (for the
   * corner/junction test) and a cost: 0 on a wall line, Infinity inside a
   * High-weight room interior (forbidden), weight x depth inside
   * Medium/Low rooms (penalised — never chosen unless it is also a
   * junction, which a mid-room point cannot be).
   */
  function findCandidates(walls, rooms, prefs) {
    var pts = [];
    var n = walls.length;
    for (var i = 0; i < n; i++) {
      var w = walls[i];
      var a = { x: w.x1, y: w.y1 }, b = { x: w.x2, y: w.y2 };
      pts.push(a, b);
      for (var j = i + 1; j < n; j++) {
        var o = walls[j];
        geometry.segIntersectionPoints(a, b, { x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 })
          .forEach(function (p) { pts.push(p); });
      }
    }
    var uniq = geometry.dedupePoints(pts, GRID);
    // Incident wall directions per candidate (after splitting walls at
    // every candidate lying on them).
    var cands = uniq.map(function (p) {
      var dirs = [];
      walls.forEach(function (w) {
        var a = { x: w.x1, y: w.y1 }, b = { x: w.x2, y: w.y2 };
        if (geometry.pointOnSegment(p, a, b, 1e-6)) {
          var d = geometry.sub(b, a);
          var len = Math.sqrt(geometry.dot(d, d));
          if (len > 1e-9) {
            var ux = d.x / len, uy = d.y / len;
            // Direction away from p.
            var toA = geometry.dist(p, a) > 1e-9 ? { x: -ux, y: -uy } : null;
            var toB = geometry.dist(p, b) > 1e-9 ? { x: ux, y: uy } : null;
            if (toA) dirs.push(toA);
            if (toB) dirs.push(toB);
          }
        }
      });
      // Dedupe directions (axis-aligned in v1, but keep it general).
      var dd = [];
      dirs.forEach(function (d) {
        var dup = dd.some(function (e) { return Math.abs(e.x - d.x) < 1e-6 && Math.abs(e.y - d.y) < 1e-6; });
        if (!dup) dd.push(d);
      });
      return { x: p.x, y: p.y, dirs: dd, cost: 0, forbidden: false };
    });

    // Room cost: a candidate strictly inside a room polygon (not on a wall
    // line through it) is forbidden in High rooms, penalised otherwise.
    cands.forEach(function (c) {
      var onWall = c.dirs.length > 0;
      if (onWall) { c.cost = 0; return; } // on a wall line: preferred, cost 0
      (rooms || []).forEach(function (room) {
        var where = geometry.pointInPolygon(c, room.polygon);
        if (where === 'inside') {
          var wgt = roomWeight(room, prefs);
          if (wgt >= 3) { c.forbidden = true; c.cost = Infinity; }
          else {
            // Penalise by weight x distance into the room (to nearest wall).
            var dmin = Infinity;
            var poly = room.polygon;
            for (var i = 0; i < poly.length; i++) {
              var a = { x: poly[i][0], y: poly[i][1] };
              var b = { x: poly[(i + 1) % poly.length][0], y: poly[(i + 1) % poly.length][1] };
              dmin = Math.min(dmin, geometry.distPointToSegment(c, a, b));
            }
            c.cost = Math.max(c.cost, wgt * dmin);
          }
        }
      });
    });
    return cands;
  }

  function candidateClass(c) {
    if (c.dirs.length === 0) return 'none';
    if (c.dirs.length === 1) return 'free-end';
    if (c.dirs.length >= 3) return 'junction';
    var d = geometry.dot(c.dirs[0], c.dirs[1]);
    return Math.abs(d) < 1 - 1e-6 ? 'corner' : 'pass-through';
  }

  // ------------------------------------------------------- necessity rule
  /**
   * PLACEMENT RULE (necessity, not every-junction) — measured on the
   * owner's real drawing (2-storey apartment block, ground-floor
   * parking) and checked against Eelish/Mondal (columns at wall
   * intersections/corners), BS 8110 span limits and the owner's
   * aesthetics rule (columns in walls, corners and party walls, never
   * mid-room; no beam in a High-weight room).
   *
   * A column is placed ONLY where it is needed to carry the spans and
   * support the frame. Every kept column carries a reason
   * (frame-node / beam-line-end / span-support / jog-corner); every
   * rejected candidate carries a reason too (see `rejected`).
   *
   * 1. WALL RUNS. A wall run is a maximal collinear connected interval
   *    on one axis line. A run is STRUCTURAL when its length is at
   *    least maxSpan (6.0 m): it is at least one maximum beam span long
   *    and must be treated as a frame/beam line needing support. On the
   *    real drawing the measured break in run lengths is 5.35 m -> 9.6 m,
   *    so the 6.0 m threshold is not knife-edge.
   * 2. FRAME NODES. Intersections of two structural runs.
   * 3. BEAM-LINE ENDS. Ends of structural runs (a beam line needs end
   *    support) and outer-wall corners/ends on the building outline.
   * 4. JOG CORNERS. A junction ON a structural run whose cross wall
   *    runs to a building-outline vertex: the outer wall steps there,
   *    the edge beam changes line and needs an end column.
   * 5. SPAN SUPPORTS. Walk each structural run between selected
   *    columns; a gap over maxSpan takes the best existing candidate
   *    on that run (junction first, nearest the gap midpoint). If no
   *    candidate exists the over-max span is WARNED, never fixed by
   *    inventing a position. A support's reason states the FINAL spans
   *    beside it: the greedy loop can split the same gap twice, so the
   *    reason is rewritten after selection from the final neighbour
   *    columns (e.g. ground (17.4, 7) first splits an 8.1 m gap into
   *    1.45 m + 6.65 m, but (22.65, 7) then splits the 6.65 m side, so
   *    the final reason reads 1.45 m + 5.25 m).
   * 6. DOOR/OPENING CLASH (tutor's move). A short run parallel to a
   *    structural wall LINE, within 0.60 m of it and overlapping it by
   *    at least 1.0 m, is a secondary line — the door/window zone of
   *    that wall, not an independent wall (the strip between the lines
   *    is 0.60 m wide; it even cuts 0.87 m^2 slivers that are not
   *    rooms). A column landing on it is MOVED onto the primary wall
   *    line, exactly as Dubeke Consultz moves a column that clashes
   *    with a door on the first floor: he cantilevers a beam to the
   *    edge so it can receive the column at the first floor, marks the
   *    original discontinuous (red) and the moved one new (blue).
   *    The same move covers a new column upstairs: it is valid only
   *    where a beam below is designed to receive it (see
   *    checkContinuity — a new column with a beam below is an info
   *    state, never an error to delete).
   *    LIMIT, stated plainly: the engine sees door/window lines only
   *    geometrically (as secondary lines in the cleaned walls). It has
   *    no door-swing or block geometry — the parser skips door blocks.
   *    A true door-clash check against actual door positions needs the
   *    parser to expose them; that is a follow-up, not claimed here.
   * 7. NOTHING ELSE creates a column. A junction between a structural
   *    run and a short partition stub, an interior free end, or an
   *    opening edge is not a column: it carries no beam and no span
   *    needs it.
   *
   * Alternatives measured on the real drawing (see ARCHITECTURE.md for
   * the full table; the owner picks): D1 (this rule without jog
   * corners, 24/24 upper floors) leaves two outer wall segments with
   * no edge beam; F (D2 + bridging the 0.45 m north-jog gap, 28/28)
   * clears the over-max spans but adds columns at positions the
   * cleaned plan does not contain; the tutor's redistribution approach
   * gives the same columns as D2 on this drawing and differs only in
   * process (each move recorded discontinued -> new, engineer decides
   * where no receiver exists); column-at-every-junction (62/62) and
   * the 0.60 m minimum-spacing merge (44/44) were measured and
   * rejected — the first puts 38 redundant columns per upper floor,
   * the second hides the 6.65 m spans by deleting their beams.
   */
  function r2(n) { return Math.round(n * 100) / 100; }
  function keyOf(x, y) { return r2(x).toFixed(2) + ',' + r2(y).toFixed(2); }

  function wallRuns(walls) {
    var lines = {};
    walls.forEach(function (w) {
      var horiz = Math.abs(w.y1 - w.y2) < 1e-9;
      var vert = Math.abs(w.x1 - w.x2) < 1e-9;
      if (horiz && !vert) {
        var y = r2(w.y1);
        (lines['h:' + y] = lines['h:' + y] || []).push([Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)]);
      } else if (vert && !horiz) {
        var x = r2(w.x1);
        (lines['v:' + x] = lines['v:' + x] || []).push([Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)]);
      }
    });
    var runs = [];
    Object.keys(lines).forEach(function (k) {
      var parts = k.split(':');
      var isH = parts[0] === 'h';
      var at = parseFloat(parts[1]);
      var ivs = lines[k].slice().sort(function (a, b) { return a[0] - b[0]; });
      var cur = null;
      ivs.forEach(function (iv) {
        if (!cur) { cur = iv.slice(); return; }
        if (iv[0] <= cur[1] + TOL) { cur[1] = Math.max(cur[1], iv[1]); }
        else {
          runs.push({ orient: isH ? 'h' : 'v', at: at, from: r2(cur[0]), to: r2(cur[1]), len: r2(cur[1] - cur[0]) });
          cur = iv.slice();
        }
      });
      if (cur) runs.push({ orient: isH ? 'h' : 'v', at: at, from: r2(cur[0]), to: r2(cur[1]), len: r2(cur[1] - cur[0]) });
    });
    return runs;
  }

  function runLabel(run) {
    return (run.orient === 'h' ? 'h:' + run.at : 'v:' + run.at) + ' ' +
      run.from + '-' + run.to + ' (' + run.len + 'm)';
  }

  function pointOnRun(c, run, tol) {
    tol = (tol === undefined) ? TOL : tol;
    if (run.orient === 'h') return Math.abs(c.y - run.at) <= tol && c.x >= run.from - tol && c.x <= run.to + tol;
    return Math.abs(c.x - run.at) <= tol && c.y >= run.from - tol && c.y <= run.to + tol;
  }

  // Convex hull (monotone chain, collinear edge points dropped): the
  // building outline's vertices. Concave step points (e.g. a side wall
  // jog) are NOT hull vertices — see the jog-corner test below.
  function convexHull(pts) {
    var p = pts.slice().sort(function (a, b) { return (a.x - b.x) || (a.y - b.y); });
    function cross(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
    var lower = [];
    p.forEach(function (pt) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 1e-9) lower.pop();
      lower.push(pt);
    });
    var upper = [];
    for (var i = p.length - 1; i >= 0; i--) {
      var pt = p[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 1e-9) upper.pop();
      upper.push(pt);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  /**
   * selectColumns(walls, cands, prefs) — the necessity rule.
   * walls are snapped (0.05 m grid); cands are non-forbidden candidates
   * from findCandidates. Returns { selected, rejected } where each entry
   * is { x, y, reason, reasonText }.
   */
  function selectColumns(walls, cands, prefs) {
    var runs = wallRuns(walls);
    var structRuns = runs.filter(function (r) { return r.len >= prefs.maxSpan; });
    // Structural LINE spans: min(from)..max(to) across all structural
    // runs on the same axis line (a wall split by an entrance gap is
    // still one wall line).
    var structLines = {};
    structRuns.forEach(function (s) {
      var k = s.orient + ':' + s.at;
      if (!structLines[k]) structLines[k] = { orient: s.orient, at: s.at, from: s.from, to: s.to };
      else {
        structLines[k].from = Math.min(structLines[k].from, s.from);
        structLines[k].to = Math.max(structLines[k].to, s.to);
      }
    });
    // Secondary runs: short run parallel to a structural LINE, within
    // 0.60 m, overlapping the line's span by at least 1.0 m.
    var secondary = [];
    runs.forEach(function (r) {
      if (r.len >= prefs.maxSpan) return;
      Object.keys(structLines).forEach(function (k) {
        var s = structLines[k];
        if (s.orient !== r.orient) return;
        if (Math.abs(s.at - r.at) > SECONDARY_OFFSET + 1e-9) return;
        var ov = Math.min(r.to, s.to) - Math.max(r.from, s.from);
        if (ov >= SECONDARY_OVERLAP) secondary.push({ run: r, primary: s });
      });
    });
    function secondaryInfo(c) {
      for (var i = 0; i < secondary.length; i++) {
        if (pointOnRun(c, secondary[i].run, TOL)) return secondary[i];
      }
      return null;
    }
    function moveTarget(c, sec) {
      if (sec.primary.orient === 'h') return { x: r2(c.x), y: sec.primary.at };
      return { x: sec.primary.at, y: r2(c.y) };
    }
    function lineLabel(s) {
      return (s.orient === 'h' ? 'h:' + s.at : 'v:' + s.at) + ' ' + s.from + '-' + s.to + ' (wall line)';
    }

    var hull = convexHull(walls.reduce(function (acc, w) {
      acc.push({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
      return acc;
    }, []));
    var hullSet = {};
    hull.forEach(function (pt) { hullSet[keyOf(pt.x, pt.y)] = true; });
    function isHullVertex(c) { return !!hullSet[keyOf(c.x, c.y)]; }

    function isStructuralEnd(c) {
      // Exact endpoint match (TOL): a looser tolerance lets a 0.05 m jog
      // twin of the true end count as an end too, creating a duplicate pair.
      return structRuns.some(function (r) {
        if (r.orient === 'h') return Math.abs(c.y - r.at) <= TOL && (Math.abs(c.x - r.from) <= TOL || Math.abs(c.x - r.to) <= TOL);
        return Math.abs(c.x - r.at) <= TOL && (Math.abs(c.y - r.from) <= TOL || Math.abs(c.y - r.to) <= TOL);
      });
    }
    function isFrameNode(c) {
      var onH = structRuns.some(function (r) { return r.orient === 'h' && pointOnRun(c, r, TOL); });
      var onV = structRuns.some(function (r) { return r.orient === 'v' && pointOnRun(c, r, TOL); });
      return onH && onV;
    }
    function isTurn(c) {
      if (c.dirs.length !== 2) return false;
      var d = geometry.dot(c.dirs[0], c.dirs[1]);
      return Math.abs(d) < 1 - 1e-6;
    }
    // Step-corner test: a junction ON a structural run whose cross wall
    // (a non-structural direction) runs to a building-outline vertex.
    // A direction runs ALONG a structural run when orientations match
    // (horizontal direction <-> horizontal run); those directions are
    // skipped, or every spine junction would qualify. The on-a-structural-
    // run requirement matters: without it a partition junction on the
    // outer wall, e.g. (4.8,16) on the real drawing, would qualify and
    // split the outer beam into a 1.45 m stub.
    function reachesOutline(c) {
      var onStruct = structRuns.some(function (r) { return pointOnRun(c, r, TOL); });
      if (!onStruct) return false;
      return c.dirs.some(function (d) {
        var alongStruct = structRuns.some(function (r) {
          return (r.orient === 'h' && Math.abs(d.x) > 0.9 && pointOnRun(c, r, TOL)) ||
            (r.orient === 'v' && Math.abs(d.y) > 0.9 && pointOnRun(c, r, TOL));
        });
        if (alongStruct) return false;
        var run = null;
        for (var i = 0; i < runs.length; i++) {
          var r = runs[i];
          if ((r.orient === 'h' && Math.abs(d.x) > 0.9 && pointOnRun(c, r, TOL)) ||
            (r.orient === 'v' && Math.abs(d.y) > 0.9 && pointOnRun(c, r, TOL))) { run = r; break; }
        }
        if (!run) return false;
        var end;
        if (run.orient === 'h') end = { x: d.x > 0 ? run.to : run.from, y: run.at };
        else end = { x: run.at, y: d.y > 0 ? run.to : run.from };
        return !!hullSet[keyOf(end.x, end.y)];
      });
    }

    var selected = {};
    var reasons = {};
    var reasonTexts = {};
    var supportRun = {}; // key -> { run, gap } for span supports (final-split pass)
    var rejected = [];
    function sel(c, reason, reasonText) {
      var k = keyOf(c.x, c.y);
      if (!selected[k]) { selected[k] = { x: c.x, y: c.y }; reasons[k] = reason; reasonTexts[k] = reasonText; }
    }

    cands.forEach(function (c) {
      var sec = secondaryInfo(c);
      if (sec) {
        var m = moveTarget(c, sec);
        rejected.push({ x: c.x, y: c.y, reason: 'secondary-move',
          reasonText: 'Secondary-line column (door/window line ' + runLabel(sec.run) +
            ') — moved onto primary wall ' + lineLabel(sec.primary) + ' at (' + m.x + ',' + m.y + ')' });
        return; // never selected at its own position
      }
      if (isFrameNode(c)) {
        sel(c, 'frame-node', 'Frame node: intersection of two structural runs (≥' + prefs.maxSpan + ' m)');
        return;
      }
      if (isStructuralEnd(c)) {
        sel(c, 'beam-line-end', 'Beam-line end: end of a structural run (≥' + prefs.maxSpan + ' m) — a beam line needs end support');
        return;
      }
      if (isHullVertex(c) && (isTurn(c) || candidateClass(c) === 'free-end')) {
        sel(c, 'beam-line-end', 'Beam-line end: outer-wall corner/end on the building outline');
        return;
      }
      if (candidateClass(c) === 'junction' && reachesOutline(c)) {
        sel(c, 'jog-corner', 'Jog corner: outer wall steps here — the edge beam changes line and needs an end column');
        return;
      }
    });

    // Span supports: walk each structural run; a gap over maxSpan takes
    // the best unselected candidate on the run (junction first, nearest
    // the gap midpoint). Never invents a position; a gap with no
    // candidate stays warned (SPAN_OVER_MAX).
    structRuns.forEach(function (run) {
      var guard = 0;
      while (guard++ < 20) {
        var onRun = Object.keys(selected).map(function (k) { return selected[k]; })
          .filter(function (c) { return pointOnRun(c, run, TOL); })
          .sort(function (a, b) { return run.orient === 'h' ? (a.x - b.x) : (a.y - b.y); });
        var worst = null;
        for (var i = 0; i + 1 < onRun.length; i++) {
          var a = onRun[i], b = onRun[i + 1];
          var gap = run.orient === 'h' ? (b.x - a.x) : (b.y - a.y);
          if (gap > prefs.maxSpan && (!worst || gap > worst.gap)) {
            worst = { a: a, b: b, gap: gap, mid: run.orient === 'h' ? (a.x + b.x) / 2 : (a.y + b.y) / 2 };
          }
        }
        if (!worst) break;
        var lo = run.orient === 'h' ? worst.a.x : worst.a.y;
        var hi = run.orient === 'h' ? worst.b.x : worst.b.y;
        var pool = cands.filter(function (c) {
          if (selected[keyOf(c.x, c.y)]) return false;
          if (secondaryInfo(c)) return false; // door-line point: never a support
          if (!pointOnRun(c, run, TOL)) return false;
          var along = run.orient === 'h' ? c.x : c.y;
          return along > lo + 0.06 && along < hi - 0.06;
        });
        if (!pool.length) break; // honest over-max remainder
        pool.sort(function (x, y) {
          var px = candidateClass(x) === 'junction' ? 0 : candidateClass(x) === 'corner' ? 1 : 2;
          var py = candidateClass(y) === 'junction' ? 0 : candidateClass(y) === 'corner' ? 1 : 2;
          var dx = Math.abs((run.orient === 'h' ? x.x : x.y) - worst.mid);
          var dy = Math.abs((run.orient === 'h' ? y.x : y.y) - worst.mid);
          return (px - py) || (dx - dy);
        });
        var pick = pool[0];
        supportRun[keyOf(pick.x, pick.y)] = { run: run, gap: worst.gap };
        var aSpan = r2(Math.abs((run.orient === 'h' ? pick.x : pick.y) - lo));
        var bSpan = r2(Math.abs(hi - (run.orient === 'h' ? pick.x : pick.y)));
        sel(pick, 'span-support', 'Span support: splits ' + r2(worst.gap) + ' m gap on ' +
          runLabel(run) + ' into ' + aSpan + ' m + ' + bSpan + ' m');
      }
    });

    // Final-split pass: a span support's reason must describe the FINAL
    // spans beside it, not the greedy intermediate state — a later
    // support can split the same gap again (ground (17.4, 7) was first
    // written as "into 1.45 m + 6.65 m"; (22.65, 7) then splits the
    // 6.65 m side, so the final spans are 1.45 m + 5.25 m). Recompute
    // from the final neighbour columns on the support's own run.
    Object.keys(supportRun).forEach(function (k) {
      var info = supportRun[k];
      var c = selected[k];
      if (!c) return;
      var onRun = Object.keys(selected).map(function (kk) { return selected[kk]; })
        .filter(function (s) { return pointOnRun(s, info.run, TOL); })
        .sort(function (a, b) { return info.run.orient === 'h' ? (a.x - b.x) : (a.y - b.y); });
      var idx = -1;
      for (var i = 0; i < onRun.length; i++) {
        if (keyOf(onRun[i].x, onRun[i].y) === k) { idx = i; break; }
      }
      if (idx <= 0 || idx >= onRun.length - 1) return;
      var along = function (s) { return info.run.orient === 'h' ? s.x : s.y; };
      var left = r2(Math.abs(along(c) - along(onRun[idx - 1])));
      var right = r2(Math.abs(along(onRun[idx + 1]) - along(c)));
      reasonTexts[k] = 'Span support: splits ' + r2(info.gap) + ' m gap on ' +
        runLabel(info.run) + ' into ' + left + ' m + ' + right + ' m';
    });

    // Rejected list: every non-selected, non-secondary candidate, with reason.
    cands.forEach(function (c) {
      if (selected[keyOf(c.x, c.y)]) return;
      if (secondaryInfo(c)) return; // already recorded as a move
      var cls = candidateClass(c);
      var why, whyText;
      if (cls === 'free-end') {
        why = 'interior-free-end';
        whyText = 'Interior free end of a short run — no beam line ends here';
      } else if (cls === 'corner') {
        why = 'partition-corner';
        whyText = 'Partition corner — no structural run meets here, spans within limit without it';
      } else if (cls === 'junction') {
        why = 'partition-junction';
        whyText = 'Partition-stub junction — joins a short run to a structural run but carries no beam and no span needs it';
      } else {
        why = 'not-needed';
        whyText = 'Not a wall feature needing a column';
      }
      rejected.push({ x: c.x, y: c.y, reason: why, reasonText: whyText });
    });

    var selList = Object.keys(selected).map(function (k) {
      return { x: selected[k].x, y: selected[k].y, reason: reasons[k], reasonText: reasonTexts[k] };
    });
    selList.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
    rejected.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
    return { selected: selList, rejected: rejected };
  }

  // ---------------------------------------------------------- generateLayout
  /**
   * generateLayout(floor, prefs) — floor = { walls, rooms } (rooms optional;
   * built from walls alone if absent and texts supplied is not possible
   * here, so rooms default to []), prefs = Prefs (defaults applied).
   */
  function generateLayout(floor, prefs) {
    prefs = Object.assign(defaultPrefs(), prefs || {});
    prefs.roomWeights = Object.assign(defaultPrefs().roomWeights, (prefs || {}).roomWeights || {});
    var walls = (floor.walls || []).map(function (w) {
      return {
        x1: geometry.snap(w.x1, GRID), y1: geometry.snap(w.y1, GRID),
        x2: geometry.snap(w.x2, GRID), y2: geometry.snap(w.y2, GRID)
      };
    });
    var rooms = (floor.rooms || []).slice();
    var warnings = [];

    // Preference-vs-standard warnings (allowed, never blocked — but named).
    if (prefs.maxSpan > STANDARDS.maxSpan) {
      warnings.push({ level: 'warn', code: 'PREF_MAXSPAN_OVER',
        message: 'Max span ' + prefs.maxSpan + ' m exceeds the BS 8110 guidance of 6.0 m.' });
    }
    if (prefs.minSpan < STANDARDS.minSpan) {
      warnings.push({ level: 'warn', code: 'PREF_MINSPAN_UNDER',
        message: 'Min span ' + prefs.minSpan + ' m is below the 2.5 m standard.' });
    }
    if (prefs.colSize && (prefs.colSize[0] < 225 || prefs.colSize[1] < 225)) {
      warnings.push({ level: 'warn', code: 'PREF_COL_UNDER',
        message: 'Column ' + prefs.colSize[0] + 'x' + prefs.colSize[1] + ' mm is smaller than the 225x225 mm standard.' });
    }
    if (prefs.beamSize && (prefs.beamSize[0] < 225 || prefs.beamSize[1] < 450)) {
      warnings.push({ level: 'warn', code: 'PREF_BEAM_UNDER',
        message: 'Beam ' + prefs.beamSize[0] + 'x' + prefs.beamSize[1] + ' mm is smaller than the 225x450 mm standard.' });
    }
    Object.keys(prefs.roomWeights).forEach(function (type) {
      var std = STANDARDS.roomWeights[type];
      if (typeof std === 'number' && prefs.roomWeights[type] < std) {
        warnings.push({ level: 'warn', code: 'PREF_ROOM_WEIGHT_UNDER',
          message: type + ' weight ' + prefs.roomWeights[type] + ' is below its standard weight ' + std + '.' });
      }
    });

    // --- Candidates ------------------------------------------------------
    var cands = findCandidates(walls, rooms, prefs)
      .filter(function (c) { return !c.forbidden; });

    // --- Necessity selection (see selectColumns) ------------------------
    // A column only where it is needed to carry the spans and support
    // the frame: frame nodes, beam-line ends, jog corners, span
    // supports. Partition-stub junctions, interior free ends and
    // door/window-line columns are rejected (moved onto the primary
    // wall where they clash) — each with its reason in `rejected`.
    var picked = selectColumns(walls, cands, prefs);
    var rejected = picked.rejected;
    var columns = picked.selected.map(function (c, i) {
      return {
        id: 'C' + (i + 1), x: c.x, y: c.y,
        floor: (typeof floor.level === 'number' ? floor.level : 0),
        status: 'continuing', size: prefs.colSize.slice(), onBeamBelow: false,
        reason: c.reason, reasonText: c.reasonText
      };
    });

    // --- Footprint check (F4): flag any generated column outside the
    // floor footprint. The engine never invents a position off a wall
    // line, but a stray wall in the drawing (a detached face pair)
    // yields real generated columns outside the plan — those must be
    // flagged where the engineer sees them, not silently built. Warn,
    // never block: deviations are always allowed. (The final
    // out-of-footprint state for the app is re-derived in
    // views-app.js applyOverrides, which also covers moved/added
    // columns and drops a stale warning when a move brings a column
    // back inside.)
    columns.forEach(function (c) {
      var chk = columnOutsideFootprint(c, walls, rooms);
      if (chk.outside) {
        warnings.push({ level: 'warn', code: 'OUT_OF_FOOTPRINT', message: chk.message });
      }
    });

    // --- Beams: adjacent columns along wall lines, no wall gap ------------
    var beams = buildBeams(walls, columns, prefs);
    beams.sort(function (a, b) {
      return (a.y1 - b.y1) || (a.x1 - b.x1) || (a.y2 - b.y2) || (a.x2 - b.x2);
    });
    beams.forEach(function (b, i) { b.id = 'B' + (i + 1); });

    // --- Span checks: warn, NEVER silently add a column ------------------
    var spans = beams.map(function (b) { return b.span; });
    beams.forEach(function (b) {
      if (b.span > prefs.maxSpan) {
        warnings.push({ level: 'warn', code: 'SPAN_OVER_MAX',
          message: 'Beam ' + b.id + ' spans ' + b.span + ' m, over the ' + prefs.maxSpan +
            ' m max (BS 8110) — consider an intermediate column.' });
      } else if (b.span < prefs.minSpan) {
        // A short segment with a jog-corner endpoint is part of a
        // continuous beam across a wall jog (e.g. the 0.6 m spine
        // segment where the side wall steps), not a standalone span.
        var jog = columns.some(function (c) {
          return c.reason === 'jog-corner' &&
            ((Math.abs(c.x - b.x1) < TOL && Math.abs(c.y - b.y1) < TOL) ||
             (Math.abs(c.x - b.x2) < TOL && Math.abs(c.y - b.y2) < TOL));
        });
        warnings.push({ level: 'warn', code: 'SPAN_UNDER_MIN',
          message: 'Beam ' + b.id + ' spans ' + b.span + ' m, under the ' + prefs.minSpan + ' m min span.' +
            (jog ? ' Short segment of a continuous beam across a wall jog, not a standalone span.' : '') });
      }
    });

    var longest = spans.length ? Math.max.apply(null, spans) : 0;
    var shortest = spans.length ? Math.min.apply(null, spans) : 0;
    return {
      columns: columns,
      beams: beams,
      warnings: warnings,
      rejected: rejected,
      stats: {
        columns: columns.length,
        beams: beams.length,
        longestSpan: geometry.round2(longest),
        shortestSpan: geometry.round2(shortest)
      }
    };
  }

  /**
   * Beams between adjacent columns on the same wall line. A beam exists
   * only where wall segments cover the whole interval between the columns
   * (no gap). Works for axis-aligned walls (v1).
   */
  function buildBeams(walls, columns, prefs) {
    var beams = [];
    var floor = columns.length ? columns[0].floor : 0;

    // Group wall coverage by line: 'h:y' or 'v:x' -> sorted intervals.
    var lines = {};
    walls.forEach(function (w) {
      var horiz = Math.abs(w.y1 - w.y2) < 1e-9;
      var vert = Math.abs(w.x1 - w.x2) < 1e-9;
      if (horiz && !vert) {
        var y = geometry.round2(w.y1);
        (lines['h:' + y] = lines['h:' + y] || []).push([Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)]);
      } else if (vert && !horiz) {
        var x = geometry.round2(w.x1);
        (lines['v:' + x] = lines['v:' + x] || []).push([Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)]);
      }
      // Non-axis-aligned walls are out of scope in v1 (no beams along them).
    });

    function covered(intervals, a, b) {
      var lo = Math.min(a, b), hi = Math.max(a, b);
      var cur = lo;
      var sorted = intervals.slice().sort(function (x, y) { return x[0] - y[0]; });
      for (var i = 0; i < sorted.length; i++) {
        if (sorted[i][0] > cur + 0.011) return false; // gap
        cur = Math.max(cur, sorted[i][1]);
        if (cur >= hi - 0.011) return true;
      }
      return cur >= hi - 0.011;
    }

    Object.keys(lines).forEach(function (key) {
      var parts = key.split(':');
      var isH = parts[0] === 'h';
      var at = parseFloat(parts[1]);
      var onLine = columns.filter(function (c) {
        return isH ? Math.abs(c.y - at) < 0.011 : Math.abs(c.x - at) < 0.011;
      });
      onLine.sort(function (a, b) { return isH ? (a.x - b.x) : (a.y - b.y); });
      for (var i = 0; i + 1 < onLine.length; i++) {
        var c1 = onLine[i], c2 = onLine[i + 1];
        var from = isH ? c1.x : c1.y;
        var to = isH ? c2.x : c2.y;
        if (to - from < 0.05) continue;
        if (!covered(lines[key], from, to)) continue;
        beams.push({
          id: '', // assigned by caller after sorting
          x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y,
          floor: floor, size: prefs.beamSize.slice(),
          span: geometry.round2(isH ? (c2.x - c1.x) : (c2.y - c1.y))
        });
      }
    });
    return beams;
  }

  // ------------------------------------------------------------ continuity
  /**
   * checkContinuity(layoutsByFloor) — layouts ordered ground floor first.
   * Each layout is a generateLayout() result (columns carry .floor or the
   * array index is used). Returns NEW layout objects (inputs untouched)
   * with globally consistent column ids and statuses:
   *  - column above a column below (within 0.15 m) -> "continuing", keeps
   *    the lower column's id.
   *  - column with no column below -> "new": valid ONLY if a beam on the
   *    floor below passes under it (within the column footprint) — info
   *    "starts here — supported by beam below", never a warning.
   *    With no beam below it is a warning ("no beam below").
   *  - column below with no column above -> "discontinued": the lower
   *    column's status becomes "discontinued" and the upper floor gains a
   *    ghost { id, x, y, status:'discontinued' } — shown, never a column.
   * NEVER adds a column below to "fix" a new column.
   */
  function checkContinuity(layoutsByFloor) {
    var out = layoutsByFloor.map(function (layout) {
      return {
        columns: layout.columns.map(function (c) { return Object.assign({}, c); }),
        beams: layout.beams.map(function (b) { return Object.assign({}, b); }),
        warnings: (layout.warnings || []).slice(),
        rejected: (layout.rejected || []).slice(),
        stats: Object.assign({}, layout.stats),
        ghosts: []
      };
    });
    var maxId = 0;
    out.forEach(function (layout) {
      layout.columns.forEach(function (c) {
        var n = parseInt(String(c.id).replace(/^C/, ''), 10);
        if (!isNaN(n)) maxId = Math.max(maxId, n);
      });
    });

    function beamPassesUnder(beams, x, y) {
      for (var i = 0; i < beams.length; i++) {
        var b = beams[i];
        var d = geometry.distPointToSegment({ x: x, y: y },
          { x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 });
        if (d <= BEAM_SUPPORT_TOL) return b;
      }
      return null;
    }

    function fmt1(n) { return (Math.round(n * 10) / 10).toFixed(1); }

    // Span reason for a new column, computed from the two collinear beam
    // segments on THIS floor that the column splits — never hard-coded.
    // Returns { a, b, total } (the two spans and their sum) or null when
    // the column does not split a straight beam (e.g. it lands at a
    // corner, with only one adjacent beam).
    function splitBeamReason(beams, c) {
      var TOL = 0.011;
      function at(p, x, y) { return Math.abs(p[0] - x) < TOL && Math.abs(p[1] - y) < TOL; }
      var horiz = beams.filter(function (b) {
        return Math.abs(b.y1 - b.y2) < TOL && Math.abs(b.y1 - c.y) < TOL &&
          (at([b.x1, b.y1], c.x, c.y) || at([b.x2, b.y2], c.x, c.y));
      });
      var left = null, right = null;
      horiz.forEach(function (b) {
        if (at([b.x2, b.y2], c.x, c.y) && b.x1 < c.x - TOL) left = b;
        if (at([b.x1, b.y1], c.x, c.y) && b.x2 > c.x + TOL) right = b;
      });
      if (left && right) {
        return { a: left.span, b: right.span, total: geometry.round2(left.span + right.span) };
      }
      var vert = beams.filter(function (b) {
        return Math.abs(b.x1 - b.x2) < TOL && Math.abs(b.x1 - c.x) < TOL &&
          (at([b.x1, b.y1], c.x, c.y) || at([b.x2, b.y2], c.x, c.y));
      });
      var below = null, above = null;
      vert.forEach(function (b) {
        if (at([b.x2, b.y2], c.x, c.y) && b.y1 < c.y - TOL) below = b;
        if (at([b.x1, b.y1], c.x, c.y) && b.y2 > c.y + TOL) above = b;
      });
      if (below && above) {
        return { a: below.span, b: above.span, total: geometry.round2(below.span + above.span) };
      }
      return null;
    }

    for (var f = 1; f < out.length; f++) {
      var below = out[f - 1];
      var cur = out[f];
      var usedBelow = {};
      cur.columns.forEach(function (c) {
        // Nearest unused column below within tolerance.
        var best = null, bestD = Infinity;
        below.columns.forEach(function (bc) {
          if (usedBelow[bc.id]) return;
          var d = geometry.dist(c, bc);
          if (d <= CONTINUITY_TOL && d < bestD) { bestD = d; best = bc; }
        });
        if (best) {
          usedBelow[best.id] = true;
          c.id = best.id;
          c.status = 'continuing';
          c.onBeamBelow = true;
        } else {
          maxId += 1;
          c.id = 'C' + maxId;
          c.status = 'new';
          var beam = beamPassesUnder(below.beams, c.x, c.y);
          c.onBeamBelow = !!beam;
          if (beam) {
            var split = splitBeamReason(cur.beams, c);
            var reason = split
              ? ' Without it the beam above would span ' + fmt1(split.total) +
                ' m; with it, ' + fmt1(split.a) + ' m + ' + fmt1(split.b) + ' m.'
              : '';
            cur.warnings.push({ level: 'info', code: 'NEW_COLUMN_ON_BEAM',
              message: c.id + ' starts here — supported by beam ' + beam.id +
                ' below.' + reason + ' No column is added in the room below.' });
          } else {
            cur.warnings.push({ level: 'warn', code: 'NEW_COLUMN_NO_BEAM',
              message: c.id + ' starts here with no beam below — it needs a transfer beam or a column below.' });
          }
        }
      });
      // Discontinued: columns below with no column above.
      below.columns.forEach(function (bc) {
        if (!usedBelow[bc.id]) {
          bc.status = 'discontinued';
          cur.ghosts.push({ id: bc.id, x: bc.x, y: bc.y, status: 'discontinued' });
          cur.warnings.push({ level: 'info', code: 'COLUMN_DISCONTINUED',
            message: bc.id + ' stops below — discontinued on this floor (shown as a ghost, not a column).' });
        }
      });
      // Renumber beams per floor (ids may have shifted order — keep stable).
      cur.beams.forEach(function (b, i) { b.id = 'B' + (i + 1); });
      // Stats unchanged by continuity (ghosts are not columns).
      cur.stats.columns = cur.columns.length;
    }

    // Ground floor: a column with a column above is "continuing"; one with
    // no column above (and a floor above exists) is "discontinued" — the
    // loop above already set that. Single-storey: all "continuing".
    return out;
  }

  var engine = {
    STANDARDS: STANDARDS,
    defaultPrefs: defaultPrefs,
    roomTypeFromLabel: roomTypeFromLabel,
    roomWeight: roomWeight,
    midRoomViolation: midRoomViolation,
    columnOutsideFootprint: columnOutsideFootprint,
    buildRooms: buildRooms,
    findFaces: findFaces,
    findCandidates: findCandidates,
    selectColumns: selectColumns,
    generateLayout: generateLayout,
    checkContinuity: checkContinuity
  };

  if (typeof window !== 'undefined') {
    window.A2S = window.A2S || {};
    window.A2S.engine = engine;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = engine;
  }
})();
