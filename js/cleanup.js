/* Arch2Struct MVP — js/cleanup.js
 * Wall cleanup for real-world DXF/DWG plans.
 *
 * Real drawings draw every wall as TWO parallel face lines (double
 * lines on generic layers, mixed with doors, windows, stairs, grids
 * and outlines), so the raw parser output proposes hundreds of
 * columns. cleanupWalls() reduces that to ONE centreline per wall
 * before rooms are derived — it never invents a wall, and every
 * output segment is traceable to its input segments in the report.
 *
 * Pure functions, no DOM, no randomness, no Date.
 * UMD-style: window.A2S.cleanup in the browser, module.exports in Node.
 *
 * Thresholds — each measured on the owner's real 2-storey DWG
 * (ODA-converted DXF, 33 MB, 32 layers, mm; 408/494/494 `line`
 * segments per floor in the plan band; see the acceptance run):
 *   FACE_MIN / FACE_MAX  0.20–0.25 m (centre 0.225 m) — the only
 *     clean face-pair cluster: of len>=0.5 segs with exactly one
 *     parallel neighbour, distances are 0.22 (51/79/79) and 0.23
 *     (46/55/55) per floor. 0.35–0.40 would admit stair treads
 *     (0.30), the perimeter outline (0.45–0.60) and window
 *     cross-pairs (0.14).
 *   MIN_OVERLAP  0.5 m — a face pair must overlap by at least this,
 *     OR the two faces must abut end-to-end (interval gap <= 0.30 m,
 *     see ABUT_GAP): faces are split at different points, so one
 *     face can end exactly where its partner begins (measured on the
 *     real file: a V wall face ends at y=12.61 where its partner
 *     begins — overlap 0, so overlap-only pairing loses a 0.75 m
 *     stub and the wall never reaches the corner). Abutting pairs
 *     take the UNION span; overlapping pairs take the OVERLAP span
 *     (the union of an overlapping pair would extend past the other
 *     face's end and wrongly fill door gaps / cross T-junctions).
 *   MIN_KEEP     0.5 m — zero face segments are <0.5 m on any floor;
 *     all 73–110 segments <0.3 m are jamb closers (0.22/0.23
 *     perpendicular cross-pieces at window/door ends).
 *   MAX_BRIDGE   2.0 m — max true opening 1.88 m, min inter-wall gap
 *     2.18 m (clean empty band 1.9–2.2 m). Bridging past 2.2 m would
 *     wrongly join separate walls; ~1.2 m would miss 37% of true
 *     openings on the ground floor (23% on the first).
 *   CONNECT      0.30 m — endpoint snap / T-junction extension.
 *     Nearest-other-endpoint distance p50 is 0.15/0.16/0.16 m;
 *     88%/79%/82% are within 0.30 m.
 *   MERGE_DIST   0.30 m — parallel centrelines this close with
 *     overlap >= 0.5 m are duplicates of one wall (faces split at
 *     different points produce overlapping runs on parallel lines).
 *   GRID_LEN     20 m — longer than any genuine face (longest true
 *     face 9.53 m on the ground floor); the only longer segments are
 *     the two full-depth grid lines per floor (23.80 / 25.17 m).
 *   ABUT_GAP     0.30 m — two faces of one wall may abut end-to-end
 *     with this much interval gap (same value as CONNECT: faces are
 *     split at corners/junctions, so split points differ by up to
 *     ~0.30 m). Larger gaps are separate walls or openings.
 *   CLOSER_MAX   1.0 m — a jamb closer spans the full window band
 *     (0.60 m on the real file: the two V closers at a window end,
 *     0.23 m apart, would otherwise pair into a false 0.60 m wall;
 *     the south wall's door/window jambs span 0.82 m to the 7.73 m
 *     frame line). A closer is a segment <= 1.0 m whose endpoints
 *     both lie on parallel lines of a >= 3-line bundle and whose
 *     length equals the bundle's outer-line distance (within 0.05 m).
 *   FACE / pair veto — TRIED AND REVERTED (2026-12-30). A wall face
 *     was defined as a line a perpendicular wall attaches to, and a
 *     pair was vetoed when either line had a FACE partner other than
 *     its pair-mate — meant to reject the (7.13, 7.36) glass pair.
 *     It failed: nearly every line is "a face" by that test (window
 *     jambs, landing edges and stringers all end on lines), so the
 *     veto rejected 90 of 101 true pairs and recovered only 25 m of
 *     the 168 m baseline. The south wall's 7.25 m glass stretch is
 *     handled instead by the unanchored-glass dedup in Pass 8c,
 *     which works on finished centrelines.
 *   TRIM_MAX     1.0 m — a centreline that crosses a perpendicular
 *     centreline and ends <= 1.0 m past the crossing, dangling, is a
 *     drafting overshoot (the cross-walls' faces are drawn down to
 *     the 0.60 m outline, so they overshoot the south wall by 0.71 m
 *     and invent columns at y=6.31). Trim it to the crossing.
 *     Short stubs (<= 2.0 m) are never trimmed — a short stub past a
 *     crossing may be a genuine nib.
 *   CORNER_MAX   0.50 m — corner completion (Pass 7b): two
 *     perpendicular centrelines whose lines intersect at P, with
 *     EACH segment's nearest endpoint within 0.50 m of P, meet at a
 *     corner the drawing never drew (measured: the west wall ends at
 *     y=7.51 and the south wall at x=1.17, both ~0.4 m from their
 *     corner at (0.81, 7.02)). Extend both endpoints to P. Only when
 *     BOTH end near P — a T-junction is already handled by Pass 7.
 *   CORNER_JOG_MAX 0.15 m — corner completion past a joined wall
 *     (Pass 7b guard, refined 2026-12-31): an endpoint that already
 *     lies on a third wall may still be extended to P, but ONLY when
 *     the extension is a centreline jog (<= 0.15 m) AND the moved
 *     segment still touches the joined wall (the join survives as a
 *     T-junction). Measured: the ground-floor north-east corner, where
 *     the wall x=28.81 ends at y=13.87 on the inner wall while the
 *     north wall runs at y=13.94 — a 0.07 m centreline jog of ONE wall
 *     (its faces step 0.07 m along its length), not a real step. The
 *     0.15 m bound sits in the clean gap between that 0.07 m jog and
 *     the real 0.45 m north-facade step on the upper floors (where the
 *     verticals end at y=15.31 and the north wall runs at y=15.76):
 *     extending those would invent a 0.45 m stub beam between the
 *     existing column pair, so they stay unextended.
 *   STAIR_MIN / STAIR_MAX  0.25–0.35 m — stair treads are parallel
 *     lines 0.30 m apart (measured: 7 and 9 treads per flight on the
 *     real file, 0.30 m spacing, 3.0 m wide). A run of >= 3 such
 *     lines is a stair flight, NOT a wall and NOT junk: it is
 *     classified into the `stairs` channel and preserved.
 *     A flight is vetoed when it sits inside a wall band (>= 2 of
 *     its positions have >= 3 FACE lines within 0.65 m) AND its
 *     common span is under 1.35 m — the south wall's window band
 *     chains into a false 3-tread "flight" at y 7.21–7.81, 1.20 m
 *     wide; the real flights are 1.50–3.00 m wide. The band test
 *     alone fires on real flights (a window's faces and the north
 *     wall face sit next to the upper flight's end treads), so the
 *     width condition is what saves them.
 *
 * STAIRS ARE NEVER REMOVED. A stair flight is a run of >= 3 parallel
 * lines at 0.25–0.35 m spacing (treads), or any segment on a layer
 * whose name matches /strs|stair/i (the S-STRS layer). Stair lines
 * are taken out of the wall pipeline BEFORE pairing (so treads can
 * never pair into wall centrelines and stairwell walls are unaffected)
 * and returned in `stairs` — one entry per flight, with the tread
 * lines, the flight footprint, the tread count and the direction of
 * rise (from the "UP" labels in `texts`; +axis when no label is
 * found). The wall engine must never consume stair lines as walls,
 * and the removal report never lists stairs as removed.
 *
 * Pairing is SYMMETRIC, not per-segment "exactly-1 neighbour": a
 * pair is accepted when either side's nearest in-band partner is the
 * other, then matched greedily (mutual-nearest first, then by
 * closeness to 0.225 m, then overlap) with each segment used once.
 * A naive exactly-1 test loses 60–66 long segments per floor
 * (external-wall face with the 0.60 m outline on the other side;
 * window-zone faces).
 *
 * Drop rules (first match wins, each reported with its reason):
 *   diagonal      — not axis-aligned (stair strings, diagonals)
 *   short         — length < 0.5 m (jamb closers)
 *   grid          — length > 20 m (grid line spanning the plan)
 *   jamb-closer   — <= 1.0 m segment spanning the full width of a
 *                   >= 3-line window bundle whose consecutive lines
 *                   are <= 0.35 m apart (window jamb/mullion — it
 *                   would otherwise pair with its twin into a
 *                   false 0.60 m wall; the south wall's door/window
 *                   jambs span 0.82 m to the 7.73 m frame line)
 *   no-partner    — no parallel neighbour at 0.20–0.25 m with
 *                   overlap >= 0.5 m or abutting (furniture,
 *                   dimensions, the 0.60 m perimeter outline,
 *                   window-glass lines, lone lines)
 *   unpaired      — had a candidate partner but its overlap was
 *                   already claimed by a nearer pair (usually a
 *                   window-glass line whose face was claimed by
 *                   the true pair)
 *   duplicate-parallel — a centreline piece whose interval is
 *                   already covered by a longer parallel centreline
 *                   <= 0.30 m away (window-glass centreline that
 *                   survives only where the true wall was bridged)
 *   fragment      — merged centreline shorter than 0.5 m
 *   duplicate     — exact duplicate of another centreline
 * Stair treads are NOT a drop reason any more: they are classified
 * into `stairs` (see above) and never appear in `dropped`.
 * There is deliberately NO "line between the faces" rejection:
 * measured windows are face / glass / face — e.g. faces at 15.91 /
 * 16.13 m with the glass line at 16.05 m between them — and the face
 * pair IS the wall; rejecting it loses 19 true pairs on the ground
 * floor alone. The glass line drops out as 'no-partner' instead.
 *
 * Gap bridging fills a gap of <= 2.0 m between two collinear
 * centrelines on the same wall line (a door/window opening), but
 * never across a corner (bridging only fills gaps between two
 * intervals on one line), never where a perpendicular wall crosses
 * the gap, and never where no wall exists (both sides must be real
 * centrelines). Endpoint snapping / T-extension (<= 0.30 m) then
 * closes corners and T-junctions so the wall network connects for
 * room detection.
 */
(function () {
  'use strict';

  var geometry = (typeof module !== 'undefined' && module.exports)
    ? require('./geometry.js')
    : (typeof window !== 'undefined' ? window.A2S.geometry : null);

  var THRESHOLDS = {
    faceMin: 0.20,
    faceMax: 0.25,
    faceCentre: 0.225,
    minOverlap: 0.5,
    minKeep: 0.5,
    maxBridge: 2.0,
    connect: 0.30,
    mergeDist: 0.30,
    mergeOverlap: 0.5,
    gridLen: 20,
    stairMin: 0.25,
    stairMax: 0.35,
    stairFlightMin: 3,
    abutGap: 0.30,
    closerMaxLen: 1.0,
    stairNarrowMax: 1.35,
    trimMax: 1.0,
    trimMinLen: 2.0,
    cornerJogMax: 0.15,
    dedupCover: 0.8,
    snapGrid: 0.05
  };

  function r2(v) { return Math.round(v * 100) / 100; }

  function isH(s) { return Math.abs(s.y2 - s.y1) < 0.011 && Math.abs(s.x2 - s.x1) > 0.001; }
  function isV(s) { return Math.abs(s.x2 - s.x1) < 0.011 && Math.abs(s.y2 - s.y1) > 0.001; }
  function len(s) { return Math.hypot(s.x2 - s.x1, s.y2 - s.y1); }

  // Overlap length of two 1-D intervals.
  function ov1(a1, a2, b1, b2) {
    var lo = Math.max(Math.min(a1, a2), Math.min(b1, b2));
    var hi = Math.min(Math.max(a1, a2), Math.max(b1, b2));
    return Math.max(0, hi - lo);
  }

  // Parallel distance between two same-orientation segments, or null.
  function parDist(a, b) {
    if (isH(a) && isH(b)) return Math.abs(a.y1 - b.y1);
    if (isV(a) && isV(b)) return Math.abs(a.x1 - b.x1);
    return null;
  }

  // Overlap of two parallel segments along their axis.
  function parOverlap(a, b) {
    if (isH(a) && isH(b)) return ov1(a.x1, a.x2, b.x1, b.x2);
    if (isV(a) && isV(b)) return ov1(a.y1, a.y2, b.y1, b.y2);
    return 0;
  }

  function axisOf(s) { return isH(s) ? 'h' : (isV(s) ? 'v' : null); }
  function linePos(s) { return isH(s) ? s.y1 : s.x1; } // coordinate across the axis
  function spanOf(s) {
    return isH(s)
      ? [Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)]
      : [Math.min(s.y1, s.y2), Math.max(s.y1, s.y2)];
  }

  /**
   * cleanupWalls(walls, texts) — walls: [{x1,y1,x2,y2,layer?}] (metres,
   * any layer already filtered by the caller; `layer` is used only to
   * recognise stair layers like S-STRS when present); texts:
   * [{text,x,y}] — the "UP" labels give stair rise direction, and
   * texts matching the room vocabulary are room labels the drawing
   * already gave: they are harvested (returned as `roomLabels`) for
   * the caller to assign to rooms, never dropped, and the removal
   * report counts them as kept, not removed.
   * Returns { walls: [{x1,y1,x2,y2}], stairs: [flight], roomLabels: [{text,x,y}], report }.
   * A flight is { orientation, x0,x1,y0,y1, treads, direction,
   * riseShare, stairId, lines: [{x1,y1,x2,y2}] } — plain JSON data.
   * The report is plain JSON data (survives a JSON-clone save).
   * Pure: no module-level mutable state; every call builds its own.
   */
  function cleanupWalls(walls, texts) {
    // NOTE: inputs are kept at the parser's 0.01 m rounding — they are
    // NOT snapped to the 0.05 m grid. Snapping to 0.05 moves each
    // coordinate by up to 0.025 m, which corrupts the 0.22/0.23 m
    // face distances and shrinks pair overlaps below 0.5 m: on the
    // owner's ground floor it kills 29 of 85 candidate pairs
    // (overlap sum 131.1 m -> 80.2 m). The 0.05 grid is used only as
    // a TOLERANCE for "same line" comparisons, never to move input
    // coordinates. (The engine snaps to 0.05 itself when it lays out.)
    var input = (walls || []).map(function (w, i) {
      return {
        index: i,
        x1: r2(w.x1), y1: r2(w.y1), x2: r2(w.x2), y2: r2(w.y2),
        layer: w.layer || ''
      };
    });

    var dropped = []; // { index, reason, x1,y1,x2,y2, length }
    var droppedCounts = {
      diagonal: 0, short: 0, grid: 0, 'jamb-closer': 0,
      'no-partner': 0, unpaired: 0, 'duplicate-parallel': 0,
      fragment: 0, duplicate: 0
    };
    function drop(seg, reason) {
      dropped.push({
        index: seg.index, reason: reason,
        x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2,
        length: r2(len(seg))
      });
      droppedCounts[reason] = (droppedCounts[reason] || 0) + 1;
    }

    // --- Pass 1: shape / length drops (reason-specific, cheapest first).
    var kept = [];
    input.forEach(function (s) {
      var L = len(s);
      if (L < 1e-9) { drop(s, 'short'); return; }
      if (!isH(s) && !isV(s)) { drop(s, 'diagonal'); return; }
      if (L < THRESHOLDS.minKeep) { drop(s, 'short'); return; }
      if (L > THRESHOLDS.gridLen) { drop(s, 'grid'); return; }
      kept.push(s);
    });

    // --- Pass 1b: STAIRS — classify before pairing, never drop.
    // A stair flight is a run of >= 3 parallel lines at 0.25–0.35 m
    // spacing (treads), or any segment on a stair layer (S-STRS).
    // Stair lines leave the wall pipeline here, so they can never
    // pair into wall centrelines, and they are never in `dropped`.
    // The stairwell WALLS (0.22 m face pairs around the stairwell)
    // are not treads and stay in the wall pipeline.
    var stairs = [];
    function isStairLayer(s) {
      return /strs|stair/i.test(s.layer || '');
    }
    function stairBundles(pool) {
      // Returns { members: {index: true}, flights: [flight] } where a
      // flight is a maximal run of >= 3 same-orientation lines at
      // 0.25–0.35 m spacing, whose per-position unions share a common
      // span of >= 0.5 m (a real flight's treads share the width,
      // even when a tread is split into pieces by a balustrade line).
      var members = {};
      var flights = [];
      ['h', 'v'].forEach(function (axis) {
        var byPos = {};
        pool.forEach(function (s) {
          if (axisOf(s) !== axis) return;
          var k = r2(linePos(s));
          (byPos[k] = byPos[k] || []).push(s);
        });
        var positions = Object.keys(byPos).map(Number).sort(function (a, b) { return a - b; });
        // Per-position union span (a tread split into pieces still
        // covers its full width once the gaps are bridged).
        function unionSpan(segs) {
          var lo = Infinity, hi = -Infinity;
          segs.forEach(function (s) {
            var sp = spanOf(s);
            if (sp[0] < lo) lo = sp[0];
            if (sp[1] > hi) hi = sp[1];
          });
          return [lo, hi];
        }
        // Longest chain of positions where consecutive gaps are in
        // [stairMin, stairMax]. A chain may SKIP intervening positions
        // (a window-glass line at 0.11 m between two treads 0.30 m
        // apart must not break the flight) — so this is a DP over the
        // sorted positions, not a scan of consecutive gaps.
        function longestChain(pool) {
          var best = []; // best[i] = length of the best chain ending at i
          var prev = []; // prev[i] = previous index in that chain
          var bestLen = 0, bestEnd = -1;
          for (var i = 0; i < pool.length; i++) {
            best[i] = 1; prev[i] = -1;
            for (var j = i - 1; j >= 0; j--) {
              var gap = pool[i] - pool[j];
              if (gap > THRESHOLDS.stairMax) break; // earlier j only larger
              if (gap < THRESHOLDS.stairMin) continue;
              if (best[j] + 1 > best[i]) { best[i] = best[j] + 1; prev[i] = j; }
            }
            if (best[i] > bestLen) { bestLen = best[i]; bestEnd = i; }
          }
          if (bestLen < THRESHOLDS.stairFlightMin) return null;
          var chain = [];
          var cur = bestEnd;
          while (cur !== -1) { chain.unshift(pool[cur]); cur = prev[cur]; }
          return chain;
        }
        function flushChain(chain) {
          if (!chain || chain.length < THRESHOLDS.stairFlightMin) return;
          // A position is a WALL FACE, not a tread, when one of its
          // segments has a parallel neighbour at 0.20–0.25 m with
          // overlap >= 0.5 m (the north wall's faces at 15.91/16.13 m
          // and the south wall's window band would otherwise chain
          // into false "flights" and steal the wall faces). Face
          // positions are dropped from the chain before it is a flight.
          function isFacePosition(pos) {
            var found = false;
            byPos[pos].forEach(function (s) {
              pool.forEach(function (o) {
                if (o === s || axisOf(o) !== axis) return;
                var d = Math.abs(linePos(o) - pos);
                if (d < THRESHOLDS.faceMin || d > THRESHOLDS.faceMax) return;
                if (parOverlap(s, o) >= THRESHOLDS.minOverlap) found = true;
              });
            });
            return found;
          }
          var treadPos = chain.filter(function (pos) { return !isFacePosition(pos); });
          if (treadPos.length < THRESHOLDS.stairFlightMin) return;
          // A position whose segments cover far less than the run's
          // median covered length is not a tread (a 0.60 m landing
          // edge 0.30 m past the last tread narrows the common span
          // and would cut the tread pieces off). Drop such positions.
          var covered = treadPos.map(function (pos) {
            return byPos[pos].reduce(function (t, s) { return t + len(s); }, 0);
          });
          var sortedCov = covered.slice().sort(function (a, b) { return a - b; });
          var medCov = sortedCov[Math.floor(sortedCov.length / 2)];
          var keptPos = [];
          treadPos.forEach(function (pos, k) {
            if (covered[k] >= 0.5 * medCov) keptPos.push(pos);
          });
          if (keptPos.length < THRESHOLDS.stairFlightMin) return;
          var unions = keptPos.map(function (pos) { return unionSpan(byPos[pos]); });
          var lo = Math.max.apply(null, unions.map(function (u) { return u[0]; }));
          var hi = Math.min.apply(null, unions.map(function (u) { return u[1]; }));
          if (hi - lo < THRESHOLDS.minOverlap) return;
          // Wall-band veto: a "flight" that sits inside a window /
          // wall band is window frame, not a stair — BUT only when
          // the flight is NARROW. A position sees a wall band when
          // >= 3 FACE lines (lines with a 0.20–0.25 m parallel
          // partner, overlap >= 0.5 m — the isFacePosition test) lie
          // within 0.65 m of it. The south wall's band puts 3–4 face
          // lines (6.91/7.13/7.36/7.51 m) next to the false flight's
          // positions at 7.21/7.51 m — but a window's faces elsewhere
          // (12.76/12.98 m) and the north wall face (15.91 m) put
          // 3 face lines next to the real upper flight's end treads
          // too, so the band test ALONE rejects real flights. The
          // discriminator that holds is width: the false flight's
          // common span is 1.20 m (one window wide), the real
          // flights' are 1.50 m (ground upper, balustrade-narrowed)
          // to 3.00 m. Reject only when >= 2 positions see a wall
          // band AND the common span is under 1.35 m.
          var bandHits = 0;
          keptPos.forEach(function (pos) {
            var faces = 0;
            positions.forEach(function (p) {
              if (p === pos) return;
              if (keptPos.indexOf(p) !== -1) return; // flight's own
              if (!isFacePosition(p)) return;
              if (Math.abs(p - pos) <= 0.65) faces++;
            });
            if (faces >= 3) bandHits++;
          });
          if (bandHits >= 2 && (hi - lo) < THRESHOLDS.stairNarrowMax) return;
          // Guard: a wall face that happens to sit 0.30 m from a tread
          // run must not be swallowed into the flight — treads in one
          // flight are all about the same length (the flight width),
          // a wall face is far longer. Drop any segment longer than
          // twice the run's median segment length (the common-span
          // test below already excludes lines that do not overlap the
          // flight at all, e.g. wall faces sharing the tread's line
          // but running elsewhere along it).
          var allLens = [];
          keptPos.forEach(function (pos) {
            byPos[pos].forEach(function (s) { allLens.push(len(s)); });
          });
          allLens.sort(function (a, b) { return a - b; });
          var medLen = allLens[Math.floor(allLens.length / 2)];
          var lines = [];
          keptPos.forEach(function (pos) {
            byPos[pos].forEach(function (s) {
              if (len(s) > 2 * medLen) return;
              if (ov1(lo, hi, spanOf(s)[0], spanOf(s)[1]) >= THRESHOLDS.minOverlap) {
                lines.push(s);
              }
            });
          });
          if (lines.length < THRESHOLDS.stairFlightMin) return;
          var xs = [], ys = [];
          lines.forEach(function (s) { xs.push(s.x1, s.x2); ys.push(s.y1, s.y2); });
          lines.forEach(function (s) { members[s.index] = true; });
          flights.push({
            orientation: axis,
            x0: r2(Math.min.apply(null, xs)), x1: r2(Math.max.apply(null, xs)),
            y0: r2(Math.min.apply(null, ys)), y1: r2(Math.max.apply(null, ys)),
            treads: keptPos.length,
            lines: lines.map(function (s) {
              return { x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 };
            })
          });
        }
        // Repeatedly take the longest chain, flush it as a flight,
        // and remove its positions — there can be several flights on
        // one axis (the two flights of one stair, or two staircases).
        var remaining = positions.slice();
        while (remaining.length >= THRESHOLDS.stairFlightMin) {
          var chain = longestChain(remaining);
          if (!chain) break;
          flushChain(chain);
          var used = {};
          chain.forEach(function (p) { used[p] = true; });
          remaining = remaining.filter(function (p) { return !used[p]; });
        }
      });
      return { members: members, flights: flights };
    }
    // Layer-named stair segments first (S-STRS and friends).
    var layerStairSegs = kept.filter(isStairLayer);
    if (layerStairSegs.length) {
      // Group them into flights by orientation + position cluster;
      // a lone stair-layer segment is still a stair, never a wall.
      var ls = stairBundles(layerStairSegs);
      ls.flights.forEach(function (f) { stairs.push(f); });
      layerStairSegs.forEach(function (s) {
        if (!ls.members[s.index]) {
          stairs.push({
            orientation: axisOf(s) || 'h',
            x0: r2(Math.min(s.x1, s.x2)), x1: r2(Math.max(s.x1, s.x2)),
            y0: r2(Math.min(s.y1, s.y2)), y1: r2(Math.max(s.y1, s.y2)),
            treads: 1,
            lines: [{ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }]
          });
          ls.members[s.index] = true;
        }
      });
      kept = kept.filter(function (s) { return !ls.members[s.index] && !isStairLayer(s); });
    }
    // Tread-bundle detection on the remaining (generic-layer) lines.
    var tb = stairBundles(kept);
    if (tb.flights.length) {
      tb.flights.forEach(function (f) { stairs.push(f); });
      kept = kept.filter(function (s) { return !tb.members[s.index]; });
    }
    // Rise direction per flight, from the "UP" labels in texts: the
    // label sits at the flight's top end, so the rise runs from the
    // far end toward the label. No label nearby: +axis.
    var upLabels = (texts || []).filter(function (t) {
      return t && typeof t.text === 'string' && /^\s*UP\s*$/i.test(t.text);
    });
    // Group flights into stairwells (flights whose footprints are
    // within 3.5 m of each other along the run axis share one rise).
    function stairwellKey(f) {
      // Flights of one stairwell share the run-axis span's neighbourhood.
      return f.orientation;
    }
    var stairGroups = {};
    stairs.forEach(function (f) {
      var key = stairwellKey(f);
      (stairGroups[key] = stairGroups[key] || []).push(f);
    });
    // Assign stairId + riseShare within each orientation group by
    // proximity: flights whose bboxes overlap or nearly touch along
    // the run axis belong to one stairwell.
    var stairIdCounter = 0;
    Object.keys(stairGroups).forEach(function (key) {
      var group = stairGroups[key];
      // Sort along the run axis, then cluster by gap <= 3.5 m.
      group.sort(function (a, b) {
        return (a.orientation === 'h' ? a.y0 - b.y0 : a.x0 - b.x0);
      });
      var clusters = [];
      group.forEach(function (f) {
        var last = clusters[clusters.length - 1];
        if (!last) { clusters.push([f]); return; }
        var prev = last[last.length - 1];
        var gap = f.orientation === 'h'
          ? f.y0 - prev.y1 : f.x0 - prev.x1;
        if (gap <= 3.5) last.push(f);
        else clusters.push([f]);
      });
      clusters.forEach(function (cluster) {
        var id = ++stairIdCounter;
        var total = cluster.reduce(function (t, f) { return t + f.treads; }, 0);
        cluster.forEach(function (f) {
          f.stairId = id;
          f.riseShare = total ? r2(f.treads / total) : 0;
          // Direction of rise from the nearest UP label.
          var dir = null;
          var bestD = Infinity;
          upLabels.forEach(function (t) {
            var inside = t.x >= f.x0 - 1.5 && t.x <= f.x1 + 1.5 &&
              t.y >= f.y0 - 1.5 && t.y <= f.y1 + 1.5;
            if (!inside) return;
            var d = Math.hypot(t.x - (f.x0 + f.x1) / 2, t.y - (f.y0 + f.y1) / 2);
            if (d < bestD) { bestD = d; dir = t; }
          });
          if (dir) {
            if (f.orientation === 'h') {
              f.direction = (dir.y >= (f.y0 + f.y1) / 2) ? '+y' : '-y';
            } else {
              f.direction = (dir.x >= (f.x0 + f.x1) / 2) ? '+x' : '-x';
            }
          } else {
            f.direction = f.orientation === 'h' ? '+y' : '+x';
          }
        });
      });
    });

    // --- Pass 1b (continued): stair stringers.
    // Lines perpendicular to a flight's treads, running along the
    // stair (balustrade / flight edges), are stair lines, not walls:
    // move them from the wall pipeline into the flight's `strings`.
    // A genuine wall face is never taken — it has a 0.20–0.25 m
    // partner (the stairwell walls at the flight's edges stay walls).
    function hasFacePartner(s, pool) {
      var found = false;
      pool.forEach(function (o) {
        if (o === s || axisOf(o) !== axisOf(s)) return;
        var d = parDist(s, o);
        if (d === null || d < THRESHOLDS.faceMin || d > THRESHOLDS.faceMax) return;
        if (parOverlap(s, o) >= THRESHOLDS.minOverlap) found = true;
      });
      return found;
    }
    var kept3 = [];
    kept.forEach(function (s) {
      var assigned = null;
      if (axisOf(s)) {
        stairs.forEach(function (f) {
          if (assigned) return;
          if (axisOf(s) === f.orientation) return;
          var pos = linePos(s);
          var wLo = f.orientation === 'h' ? f.x0 : f.y0;
          var wHi = f.orientation === 'h' ? f.x1 : f.y1;
          if (pos < wLo - 0.3 || pos > wHi + 0.3) return;
          var rLo = f.orientation === 'h' ? f.y0 : f.x0;
          var rHi = f.orientation === 'h' ? f.y1 : f.x1;
          if (ov1(rLo, rHi, spanOf(s)[0], spanOf(s)[1]) < THRESHOLDS.minOverlap) return;
          if (hasFacePartner(s, kept)) return;
          assigned = f;
        });
      }
      if (assigned) {
        assigned.strings = assigned.strings || [];
        assigned.strings.push({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 });
      } else {
        kept3.push(s);
      }
    });
    kept = kept3;

    // --- Pass 1c: jamb closers — a short segment spanning the full
    // width of a >= 3-line window bundle is a window jamb/mullion,
    // not a wall face: its twin 0.23 m away would otherwise pair
    // into a false 0.60 m wall. (Measured: the south wall's window
    // band is 6.91–7.51 m; the V closers at x=0.69/0.92, 1.02, 4.52,
    // 4.74, 5.94, 6.17, 8.79, 9.02 span the full 0.60 m.)
    function isJambCloser(s, pool) {
      var L = len(s);
      if (L > THRESHOLDS.closerMaxLen) return false;
      var axis = axisOf(s);
      if (!axis) return false;
      // The lines perpendicular to s at its two ends.
      var ends = [{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }];
      // For a V segment, the endpoint lines are H lines at y0, y1;
      // for an H segment, V lines at x0, x1.
      var perp = axis === 'h' ? 'v' : 'h';
      var lineAt = ends.map(function (e) {
        return axis === 'h' ? e.x : e.y;
      });
      // Find parallel lines (perp orientation) at each end with a
      // segment covering the endpoint.
      var cover = lineAt.map(function (lp, k) {
        var e = ends[k];
        var found = false;
        pool.forEach(function (o) {
          if (o === s || axisOf(o) !== perp) return;
          if (Math.abs(linePos(o) - lp) > THRESHOLDS.snapGrid) return;
          var sp = spanOf(o);
          var coord = perp === 'h' ? e.x : e.y;
          if (coord >= sp[0] - 0.05 && coord <= sp[1] + 0.05) found = true;
        });
        return found;
      });
      if (!cover[0] || !cover[1]) return false;
      // A segment that CONTINUES as a wall is a wall face, not a
      // closer: a collinear segment >= 0.5 m on the same line abuts
      // either end. The interior walls' faces run 11.75–15.95 m, so
      // the 0.90 m piece 14.26–15.16 m abuts the 11.75–14.26 m piece
      // at 14.26 m — it is the wall continuing north past the
      // 14.15 m cross-wall, not a jamb. (The stair treads fill the
      // bundle's gaps, so a gap test cannot tell them apart: the
      // 14.26–15.16 m piece's bundle has lines at 14.26/14.56/14.86/
      // 14.93/15.16 m, all <= 0.35 m apart.) A true jamb closer is
      // isolated in its band — the south wall's mullions at 1.02/
      // 2.75/4.52 m have no collinear neighbour. A closer that DOES
      // abut a wall face on its line (the west wall's outer face
      // piece 6.91–7.51 m abuts the 7.51–11.63 m face) is left in —
      // its false centreline merges with the real wall and the trim
      // pass cuts the overshoot back to the corner.
      var continues = false;
      pool.forEach(function (o) {
        if (o === s || axisOf(o) !== axis) return;
        if (Math.abs(linePos(o) - linePos(s)) > THRESHOLDS.snapGrid) return;
        if (len(o) < THRESHOLDS.minKeep) return;
        var so = spanOf(o), ss = spanOf(s);
        if (Math.abs(so[1] - ss[0]) <= THRESHOLDS.snapGrid ||
            Math.abs(so[0] - ss[1]) <= THRESHOLDS.snapGrid) continues = true;
      });
      if (continues) return false;
      // Same test through the TWIN: the wall's faces are split at
      // different points, so one face can have a gap where the other
      // continues. The 4.52 m face has no 14.26–15.16 m piece (its
      // pieces are 11.75–14.26 m and 15.16–15.91 m), but its twin at
      // 4.74 m does — so the wall continues and the 15.16–15.91 m
      // piece is a face, not a jamb.
      var twinContinues = false;
      pool.forEach(function (o) {
        if (o === s || axisOf(o) !== axis) return;
        var d = parDist(s, o);
        if (d === null || d < THRESHOLDS.faceMin || d > THRESHOLDS.faceMax) return;
        if (parOverlap(s, o) < THRESHOLDS.minOverlap) return;
        pool.forEach(function (q) {
          if (q === o || axisOf(q) !== axis) return;
          if (Math.abs(linePos(q) - linePos(o)) > THRESHOLDS.snapGrid) return;
          if (len(q) < THRESHOLDS.minKeep) return;
          var sq = spanOf(q), so2 = spanOf(o);
          if (Math.abs(sq[1] - so2[0]) <= THRESHOLDS.snapGrid ||
              Math.abs(sq[0] - so2[1]) <= THRESHOLDS.snapGrid) twinContinues = true;
        });
      });
      if (twinContinues) return false;
      // Count the parallel lines in the span (the bundle): >= 3,
      // and the bundle must be COHERENT — consecutive lines at most
      // 0.35 m apart. A window band's lines are 0.07–0.23 m apart
      // (south band 6.91/6.98/7.13/7.36/7.51 m); a short piece of a
      // wall face that happens to span between two perpendicular
      // lines is not a closer — the south wall's outer face is split
      // at the stairwell into a 0.83 m piece (15.24–16.07 m) whose
      // "bundle" (V lines 15.24/15.84/16.06 m) has a 0.60 m gap.
      // NOTE: a "both endpoints on face lines" test was tried and
      // reverted — the band's far line (7.51 m) has no 0.20–0.25 m
      // partner, so it rejected only 2 of 17 true closers.
      var lo = Math.min(lineAt[0], lineAt[1]), hi = Math.max(lineAt[0], lineAt[1]);
      var bundleLines = {};
      pool.forEach(function (o) {
        if (axisOf(o) !== perp) return;
        var lp = linePos(o);
        if (lp < lo - 0.05 || lp > hi + 0.05) return;
        bundleLines[r2(lp)] = true;
      });
      var sorted = Object.keys(bundleLines).map(Number).sort(function (a, b) { return a - b; });
      if (sorted.length < 3) return false;
      for (var g = 1; g < sorted.length; g++) {
        if (sorted[g] - sorted[g - 1] > THRESHOLDS.stairMax) return false;
      }
      // The segment must span the FULL bundle (its length equals the
      // outer-line distance within 0.05 m) — a genuine short wall
      // stub between two walls spans only the gap between them.
      return Math.abs(L - (hi - lo)) <= THRESHOLDS.snapGrid;
    }
    var kept2 = [];
    kept.forEach(function (s) {
      // The endpoint / bundle lines are read from the RAW input, not
      // from `kept`: the H pieces at a window pier are only 0.22 m
      // long, so Pass 1 already dropped them as 'short' — but they
      // are still the drawing's structure, and the closer test needs
      // to see them (a closer at x=4.52 sits between two 0.22 m H
      // pieces, while the closer at x=1.02 sits on a 1.73 m H line).
      if (isJambCloser(s, input)) drop(s, 'jamb-closer');
      else kept2.push(s);
    });
    kept = kept2;

    // --- Pass 3: candidate face pairs (symmetric nearest + greedy).
    // candidates[i] = [{ j, d, overlap }] for segment kept[i].
    var n = kept.length;
    var cand = []; // per kept index: [{ j, d, overlap }]
    for (var i = 0; i < n; i++) cand.push([]);
    for (var a = 0; a < n; a++) {
      for (var b = a + 1; b < n; b++) {
        var d = parDist(kept[a], kept[b]);
        if (d === null) continue;
        if (d < THRESHOLDS.faceMin || d > THRESHOLDS.faceMax) continue;
        var ov = parOverlap(kept[a], kept[b]);
        var abut = false;
        if (ov < THRESHOLDS.minOverlap) {
          // Faces split at different points can abut end-to-end with
          // zero overlap (measured: a V face ends at y=12.61 where its
          // partner begins). Such a pair is a candidate with the UNION
          // span; a pair whose intervals are further apart is not.
          var sA2 = spanOf(kept[a]), sB2 = spanOf(kept[b]);
          var gap = Math.max(sA2[0], sB2[0]) - Math.min(sA2[1], sB2[1]);
          if (gap > THRESHOLDS.abutGap) continue;
          abut = true;
        }
        cand[a].push({ j: b, d: d, overlap: ov, abut: abut });
        cand[b].push({ j: a, d: d, overlap: ov, abut: abut });
      }
    }
    // Nearest partner per segment (min distance, tie: max overlap).
    var nearest = [];
    for (var m = 0; m < n; m++) {
      var best = null;
      cand[m].forEach(function (c) {
        if (!best || c.d < best.d - 1e-9 ||
            (Math.abs(c.d - best.d) < 1e-9 && c.overlap > best.overlap)) best = c;
      });
      nearest.push(best ? best.j : -1);
    }
    // Accepted pairs: either side's nearest is the other (symmetric
    // recovery — a naive exactly-1 test loses outline/window faces).
    // NOTE (measured 2026-12-30): a "face-attachment veto" was tried
    // here and REVERTED — marking a line as a face whenever a long
    // perpendicular segment ends on it promotes nearly every line
    // (window jambs, landing edges, stringers all end on lines), so
    // the veto rejected 90 of 101 true pairs and recovered only
    // 25 m of the 168 m baseline. The south wall's 7.25 m glass
    // stretch is handled instead by the unanchored-glass dedup in
    // Pass 8c, which works on finished centrelines.
    var pairs = [];
    for (var p = 0; p < n; p++) {
      for (var q = 0; q < cand[p].length; q++) {
        var c = cand[p][q];
        if (c.j <= p) continue; // each unordered pair once
        var mutual = (nearest[p] === c.j && nearest[c.j] === p);
        var oneSided = (nearest[p] === c.j || nearest[c.j] === p);
        if (!oneSided) continue;
        pairs.push({ a: p, b: c.j, d: c.d, overlap: c.overlap, abut: c.abut, mutual: mutual });
      }
    }
    // Greedy single-use match: mutual-nearest first, then closest to
    // the 0.225 m centre, then largest overlap, then input order.
    pairs.sort(function (x, y) {
      if (x.mutual !== y.mutual) return x.mutual ? -1 : 1;
      var dx = Math.abs(x.d - THRESHOLDS.faceCentre) - Math.abs(y.d - THRESHOLDS.faceCentre);
      if (Math.abs(dx) > 1e-9) return dx;
      if (Math.abs(y.overlap - x.overlap) > 1e-9) return y.overlap - x.overlap;
      return (x.a - y.a) || (x.b - y.b);
    });
    // --- Pass 4: centrelines from the pairs.
    // Overlapping pairs take the OVERLAP span; abutting pairs take the
    // UNION span (the faces are continuous end-to-end — together they
    // are the wall). One face can pair with several short faces along
    // its length (faces are split at different points), so matching is
    // per interval, not per segment: a pair contributes the part of
    // its span not already claimed by an earlier pair.
    //   * a pair whose span is already covered (>= 0.5 m) by a
    //     centreline on a NEAR line (0.05–0.30 m away) is a parallel
    //     duplicate of that wall (face + window-glass) — skipped.
    //   * on the SAME line, already-claimed stretches are subtracted
    //     and each remaining piece >= 0.5 m becomes a centreline.
    // Mutual-nearest pairs claim first, so true faces win over glass.
    // (No "line between the faces" rejection: measured windows are
    // face / glass / face — e.g. faces at 15.91/16.13 m with the glass
    // line at 16.05 m between them — and the face pair IS the wall.
    // The glass line itself drops out as 'no-partner' / 'unpaired'.)
    var centres = [];
    var pairedSet = {};
    var mergedPairs = 0;
    pairs.forEach(function (pr) {
      var A = kept[pr.a], B = kept[pr.b];
      var axis = axisOf(A);
      var mid = r2((linePos(A) + linePos(B)) / 2);
      var sA = spanOf(A), sB = spanOf(B);
      var lo, hi;
      if (pr.abut) {
        lo = Math.min(sA[0], sB[0]); hi = Math.max(sA[1], sB[1]);
      } else {
        lo = Math.max(sA[0], sB[0]); hi = Math.min(sA[1], sB[1]);
      }
      if (hi - lo < THRESHOLDS.minOverlap) return;
      // Near-line duplicate: an already-claimed wall stretch on a
      // parallel line <= 0.30 m away covering >= 0.5 m of this pair.
      for (var k = 0; k < centres.length; k++) {
        var C = centres[k].seg;
        if (axisOf(C) !== axis) continue;
        var dp = Math.abs(linePos(C) - mid);
        if (dp > THRESHOLDS.snapGrid + 1e-9 && dp <= THRESHOLDS.mergeDist) {
          var cs = spanOf(C);
          if (ov1(cs[0], cs[1], lo, hi) >= THRESHOLDS.mergeOverlap) return;
        }
      }
      // Subtract same-line stretches already claimed.
      var pieces = [[lo, hi]];
      centres.forEach(function (cc) {
        var S = cc.seg;
        if (axisOf(S) !== axis) return;
        if (Math.abs(linePos(S) - mid) > THRESHOLDS.snapGrid + 1e-9) return;
        var cs2 = spanOf(S);
        var next = [];
        pieces.forEach(function (pc) {
          if (cs2[1] <= pc[0] || cs2[0] >= pc[1]) { next.push(pc); return; }
          if (cs2[0] > pc[0]) next.push([pc[0], Math.min(cs2[0], pc[1])]);
          if (cs2[1] < pc[1]) next.push([Math.max(cs2[1], pc[0]), pc[1]]);
        });
        pieces = next;
      });
      var emitted = false;
      pieces.forEach(function (pc) {
        if (pc[1] - pc[0] < THRESHOLDS.minOverlap) return;
        var seg = axis === 'h'
          ? { x1: r2(pc[0]), y1: mid, x2: r2(pc[1]), y2: mid }
          : { x1: mid, y1: r2(pc[0]), x2: mid, y2: r2(pc[1]) };
        centres.push({ seg: seg, from: [A.index, B.index] });
        emitted = true;
      });
      if (emitted) {
        mergedPairs++;
        pairedSet[pr.a] = true;
        pairedSet[pr.b] = true;
      }
    });
    // Segments in no accepted pair are glass / duplicate lines or
    // lone lines, never walls on their own. (Stair treads never reach
    // here — they were classified into `stairs` in Pass 1b.)
    for (var s = 0; s < n; s++) {
      if (pairedSet[s]) continue;
      drop(kept[s], cand[s].length ? 'unpaired' : 'no-partner');
    }
    var mergedLengthM = r2(centres.reduce(function (t, c) { return t + len(c.seg); }, 0));

    // --- Pass 5: merge parallel / collinear duplicate centrelines.
    // Same wall split at different points shows up as overlapping runs
    // on lines <= 0.30 m apart; distinct walls are never that close.
    function tryMergeCentres(list) {
      var changed = false;
      var out = [];
      var consumed = {};
      for (var i = 0; i < list.length; i++) {
        if (consumed[i]) continue;
        var cur = list[i];
        var merged = true;
        while (merged) {
          merged = false;
          for (var j = 0; j < list.length; j++) {
            if (j === i || consumed[j]) continue;
            var o = list[j];
            if (axisOf(cur.seg) !== axisOf(o.seg)) continue;
            var dp = Math.abs(linePos(cur.seg) - linePos(o.seg));
            var ov = parOverlap(cur.seg, o.seg);
            var spA = spanOf(cur.seg), spB = spanOf(o.seg);
            // Gap between the two intervals along the axis (<= 0 when
            // they overlap or touch). parOverlap alone cannot tell
            // "touching" from "10 m apart" — it is 0 for both.
            var gapAB = Math.max(spA[0], spB[0]) - Math.min(spA[1], spB[1]);
            var canMerge = false;
            if (dp <= THRESHOLDS.snapGrid + 1e-9) {
              // Same line: merge only when the runs overlap or touch.
              // A gap here is a door/window opening (or a separate
              // wall) — that is the bridge pass's job, with its
              // perpendicular-crossing guard, never this step's.
              canMerge = gapAB <= THRESHOLDS.snapGrid;
            } else if (dp <= THRESHOLDS.mergeDist) {
              // Near-parallel duplicate of one wall (faces split at
              // different points): merge only on real overlap.
              canMerge = ov >= THRESHOLDS.mergeOverlap;
            }
            if (!canMerge) continue;
            // Merge: length-weighted line position, union span.
            var l1 = len(cur.seg), l2 = len(o.seg);
            var pos = r2((linePos(cur.seg) * l1 + linePos(o.seg) * l2) / (l1 + l2));
            var sp1 = spanOf(cur.seg), sp2 = spanOf(o.seg);
            var lo2 = Math.min(sp1[0], sp2[0]), hi2 = Math.max(sp1[1], sp2[1]);
            var axis = axisOf(cur.seg);
            cur = {
              seg: axis === 'h'
                ? { x1: lo2, y1: pos, x2: hi2, y2: pos }
                : { x1: pos, y1: lo2, x2: pos, y2: hi2 },
              from: cur.from.concat(o.from)
            };
            consumed[j] = true;
            changed = true;
            merged = true;
          }
        }
        out.push(cur);
      }
      return { list: out, changed: changed };
    }
    var guard = 0;
    var res5 = tryMergeCentres(centres);
    centres = res5.list;
    while (res5.changed && guard < 10) {
      res5 = tryMergeCentres(centres);
      centres = res5.list;
      guard++;
    }

    // --- Pass 6: bridge door/window gaps (<= 2.0 m) on one wall line.
    // Never across a corner (only between two intervals on one line),
    // never where a perpendicular wall crosses the gap.
    var bridged = []; // { x1,y1,x2,y2, gap }
    function crossesGap(gapSeg, others) {
      // gapSeg is axis-aligned; a perpendicular segment crosses it when
      // its line coordinate lies strictly inside the gap span and its
      // own span covers the gap line's position.
      var axis = axisOf(gapSeg);
      var gSpan = spanOf(gapSeg);
      var gPos = linePos(gapSeg);
      for (var k = 0; k < others.length; k++) {
        var o = others[k].seg;
        if (axisOf(o) === axis) continue;
        var oPos = linePos(o);
        var oSpan = spanOf(o);
        if (oPos > gSpan[0] + 0.01 && oPos < gSpan[1] - 0.01 &&
            oSpan[0] - 0.05 <= gPos && gPos <= oSpan[1] + 0.05) return true;
      }
      return false;
    }
    function bridgePass(list) {
      // Group by orientation + snapped line position.
      var groups = {};
      list.forEach(function (c, idx) {
        var key = axisOf(c.seg) + '|' + linePos(c.seg).toFixed(2);
        (groups[key] = groups[key] || []).push({ c: c, idx: idx });
      });
      var added = [];
      var addFrom = [];
      Object.keys(groups).forEach(function (key) {
        var g = groups[key].slice().sort(function (a, b) {
          return spanOf(a.c.seg)[0] - spanOf(b.c.seg)[0];
        });
        for (var i = 0; i + 1 < g.length; i++) {
          var s1 = spanOf(g[i].c.seg), s2 = spanOf(g[i + 1].c.seg);
          var gap = s2[0] - s1[1];
          if (gap <= THRESHOLDS.snapGrid || gap > THRESHOLDS.maxBridge) continue;
          var axis = axisOf(g[i].c.seg);
          var pos = linePos(g[i].c.seg);
          var gapSeg = axis === 'h'
            ? { x1: s1[1], y1: pos, x2: s2[0], y2: pos }
            : { x1: pos, y1: s1[1], x2: pos, y2: s2[0] };
          if (crossesGap(gapSeg, list)) continue;
          added.push({ seg: gapSeg, from: g[i].c.from.concat(g[i + 1].c.from), bridged: true });
          addFrom.push(gapSeg);
          bridged.push({
            x1: gapSeg.x1, y1: gapSeg.y1, x2: gapSeg.x2, y2: gapSeg.y2,
            gap: r2(gap)
          });
        }
      });
      return added;
    }
    var newSegs = bridgePass(centres);
    if (newSegs.length) {
      centres = centres.concat(newSegs);
      var res6 = tryMergeCentres(centres);
      centres = res6.list;
      guard = 0;
      while (res6.changed && guard < 10) {
        res6 = tryMergeCentres(centres);
        centres = res6.list;
        guard++;
      }
    }

    // --- Pass 7: snap / extend endpoints (<= 0.30 m) so corners and
    // T-junctions meet exactly. Axis-aligned throughout: an H endpoint
    // moves only in x, a V endpoint only in y, so no wall ever tilts.
    var extendedEndpoints = 0;
    function footOnSegment(p, a, b) {
      // Closest point on segment ab to p (geometry helper).
      var d = geometry.distPointToSegment(p, a, b);
      var abx = b.x - a.x, aby = b.y - a.y;
      var len2 = abx * abx + aby * aby;
      var t = len2 < 1e-12 ? 0 : ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2;
      t = Math.max(0, Math.min(1, t));
      return { point: { x: r2(a.x + abx * t), y: r2(a.y + aby * t) }, dist: d, t: t };
    }
    for (var pass = 0; pass < 4; pass++) {
      var moved = false;
      for (var ci = 0; ci < centres.length; ci++) {
        var C = centres[ci];
        var ends = [
          { key: 'a', p: { x: C.seg.x1, y: C.seg.y1 } },
          { key: 'b', p: { x: C.seg.x2, y: C.seg.y2 } }
        ];
        for (var e = 0; e < ends.length; e++) {
          var P = ends[e].p;
          var bestT = null, bestFoot = null, bestIdx = -1;
          for (var ti = 0; ti < centres.length; ti++) {
            if (ti === ci) continue;
            var T = centres[ti].seg;
            if (axisOf(T) === axisOf(C.seg)) continue;
            var f = footOnSegment(P, { x: T.x1, y: T.y1 }, { x: T.x2, y: T.y2 });
            if (f.dist > THRESHOLDS.connect) continue;
            if (f.dist < 1e-9) continue; // already touching
            if (!bestFoot || f.dist < bestFoot.dist - 1e-9) {
              bestFoot = f; bestT = T; bestIdx = ti;
            }
          }
          if (!bestFoot || !bestT) continue;
          var F = bestFoot.point;
          var axisC = axisOf(C.seg);
          var newP = axisC === 'h' ? { x: F.x, y: P.y } : { x: P.x, y: F.y };
          // The move must not shorten this segment below 0.5 m, and
          // must not move the endpoint backwards past the other end.
          var other = ends[e].key === 'a'
            ? { x: C.seg.x2, y: C.seg.y2 } : { x: C.seg.x1, y: C.seg.y1 };
          var newSeg = ends[e].key === 'a'
            ? { x1: newP.x, y1: newP.y, x2: other.x, y2: other.y }
            : { x1: other.x, y1: other.y, x2: newP.x, y2: newP.y };
          if (len(newSeg) < THRESHOLDS.minKeep) continue;
          if (Math.abs(newP.x - P.x) < 1e-9 && Math.abs(newP.y - P.y) < 1e-9) continue;
          // Apply: move this endpoint; if the foot was the other
          // segment's endpoint, move that endpoint to the same point
          // so the corner meets exactly.
          if (ends[e].key === 'a') { C.seg.x1 = newP.x; C.seg.y1 = newP.y; }
          else { C.seg.x2 = newP.x; C.seg.y2 = newP.y; }
          extendedEndpoints++;
          moved = true;
          if (bestFoot.t <= 1e-9 || bestFoot.t >= 1 - 1e-9) {
            var OT = centres[bestIdx].seg;
            var q = bestFoot.t <= 1e-9
              ? { x: OT.x1, y: OT.y1 } : { x: OT.x2, y: OT.y2 };
            var axisT = axisOf(OT);
            var newQ = axisT === 'h' ? { x: q.x, y: newP.y } : { x: newP.x, y: q.y };
            var otherT = bestFoot.t <= 1e-9
              ? { x: OT.x2, y: OT.y2 } : { x: OT.x1, y: OT.y1 };
            var newTSeg = bestFoot.t <= 1e-9
              ? { x1: newQ.x, y1: newQ.y, x2: otherT.x, y2: otherT.y }
              : { x1: otherT.x, y1: otherT.y, x2: newQ.x, y2: newQ.y };
            if (len(newTSeg) >= THRESHOLDS.minKeep &&
                (Math.abs(newQ.x - q.x) > 1e-9 || Math.abs(newQ.y - q.y) > 1e-9)) {
              if (bestFoot.t <= 1e-9) { OT.x1 = newQ.x; OT.y1 = newQ.y; }
              else { OT.x2 = newQ.x; OT.y2 = newQ.y; }
              extendedEndpoints++;
            }
          }
        }
      }
      if (!moved) break;
    }

    // --- Pass 7b: corner completion. Two perpendicular centrelines
    // whose lines intersect at P, with EACH segment's nearest endpoint
    // within 0.50 m of P, meet at a corner the drawing never drew:
    // the faces stop at the window band / closer zone (measured: the
    // west wall ends at y=7.51 and the south wall at x=1.17, both
    // ~0.4 m from their corner at (0.81, 7.02)). Extend both endpoints
    // to P. Only when BOTH end near P — a T-junction, where one wall
    // runs through P, is already handled by Pass 7 and must not move.
    var CORNER_MAX = 0.50;
    for (var cp = 0; cp < 4; cp++) {
      var cmoved = false;
      for (var ci2 = 0; ci2 < centres.length; ci2++) {
        for (var cj2 = ci2 + 1; cj2 < centres.length; cj2++) {
          var A2 = centres[ci2].seg, B2 = centres[cj2].seg;
          if (axisOf(A2) === axisOf(B2)) continue;
          var P = axisOf(A2) === 'h'
            ? { x: linePos(B2), y: linePos(A2) }
            : { x: linePos(A2), y: linePos(B2) };
          // Nearest endpoint of each segment to P, and which end.
          function nearestEnd(seg) {
            var e1 = { x: seg.x1, y: seg.y1 }, e2 = { x: seg.x2, y: seg.y2 };
            var d1 = Math.hypot(e1.x - P.x, e1.y - P.y);
            var d2 = Math.hypot(e2.x - P.x, e2.y - P.y);
            return d1 <= d2
              ? { end: 'a', d: d1, p: e1, other: e2 }
              : { end: 'b', d: d2, p: e2, other: e1 };
          }
          var nA = nearestEnd(A2), nB = nearestEnd(B2);
          if (nA.d > CORNER_MAX || nB.d > CORNER_MAX) continue;
          if (nA.d < 1e-9 && nB.d < 1e-9) continue;
          // Never pull an endpoint OFF a wall it already joins.
          // Pass 7 (T-extension) already joined the cross-walls to
          // the true south wall at 7.02 m; the glass line at 7.25 m
          // also crosses them, and without this guard the corner
          // step moves their south ends from 7.02 m up to 7.25 m —
          // the walls stop touching the south wall, no column is
          // placed at the junction, and the south wall becomes one
          // 15.15 m beam. An endpoint is "already joined" when it
          // lies on a centreline other than these two AND the move
          // to P would detach it from that wall. The move does NOT
          // detach it when the moved segment (other end -> P) still
          // touches the joined wall — the join survives as a
          // T-junction — and the extension is a centreline jog
          // (<= CORNER_JOG_MAX). That is the ground-floor north-east
          // corner: the wall x=28.81 ends at y=13.87 on the inner
          // wall, but extending it 0.07 m to the north wall at
          // y=13.94 still crosses y=13.87, so the T-junction stands
          // and the north wall gets its edge beam back. The bound
          // matters: the upper floors' 0.45 m facade step is a real
          // step, not a jog, so those verticals stay unextended.
          // movedSegTouches: does the axis-aligned segment
          // other->P touch the axis-aligned segment o?
          function movedSegTouches(other, P, o) {
            var TOL = THRESHOLDS.snapGrid;
            var mSeg = { x1: other.x, y1: other.y, x2: P.x, y2: P.y };
            var mAxis = axisOf(mSeg);
            var oAxis = axisOf(o);
            if (!mAxis) {
              // Degenerate (other == P): a point touches o when it
              // lies on it.
              return geometry.distPointToSegment(other,
                { x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 }) <= TOL;
            }
            if (mAxis === oAxis) {
              if (Math.abs(linePos(mSeg) - linePos(o)) > TOL) return false;
              var mSpan = spanOf(mSeg), oSpan = spanOf(o);
              return mSpan[0] <= oSpan[1] + TOL && oSpan[0] <= mSpan[1] + TOL;
            }
            var crossPt = mAxis === 'v'
              ? { x: other.x, y: linePos(o) }
              : { x: linePos(o), y: other.y };
            var mSpan2 = spanOf(mSeg), oSpan2 = spanOf(o);
            var alongM = mAxis === 'v' ? crossPt.y : crossPt.x;
            var alongO = oAxis === 'h' ? crossPt.x : crossPt.y;
            return alongM >= mSpan2[0] - TOL && alongM <= mSpan2[1] + TOL &&
              alongO >= oSpan2[0] - TOL && alongO <= oSpan2[1] + TOL;
          }
          function alreadyJoined(pt, selfSeg, otherEnd, otherSeg, P, distToP) {
            var detached = false;
            centres.forEach(function (c) {
              if (detached) return;
              var o = c.seg;
              if (o === selfSeg || o === otherSeg) return;
              var onLine = axisOf(o) === 'h'
                ? Math.abs(pt.y - linePos(o)) <= THRESHOLDS.snapGrid
                : Math.abs(pt.x - linePos(o)) <= THRESHOLDS.snapGrid;
              if (!onLine) return;
              var sp = spanOf(o);
              var along = axisOf(o) === 'h' ? pt.x : pt.y;
              if (along < sp[0] - THRESHOLDS.snapGrid || along > sp[1] + THRESHOLDS.snapGrid) return;
              // pt joins o. The join survives the move only when the
              // moved segment still touches o AND the move is a
              // centreline jog, not a real step.
              if (distToP > THRESHOLDS.cornerJogMax) { detached = true; return; }
              if (!movedSegTouches(otherEnd, P, o)) detached = true;
            });
            return detached;
          }
          if (alreadyJoined(nA.p, A2, nA.other, B2, P, nA.d) ||
              alreadyJoined(nB.p, B2, nB.other, A2, P, nB.d)) continue;
          // Extending (or trimming) to P must keep both >= 0.5 m.
          var newALen = Math.hypot(P.x - nA.other.x, P.y - nA.other.y);
          var newBLen = Math.hypot(P.x - nB.other.x, P.y - nB.other.y);
          if (newALen < THRESHOLDS.minKeep || newBLen < THRESHOLDS.minKeep) continue;
          if (nA.end === 'a') { A2.x1 = P.x; A2.y1 = P.y; }
          else { A2.x2 = P.x; A2.y2 = P.y; }
          if (nB.end === 'a') { B2.x1 = P.x; B2.y1 = P.y; }
          else { B2.x2 = P.x; B2.y2 = P.y; }
          extendedEndpoints += 2;
          cmoved = true;
        }
      }
      if (!cmoved) break;
    }

    // --- Pass 7c: overshoot trim. A centreline that crosses a
    // perpendicular centreline and ends <= 1.0 m past the crossing,
    // dangling, is a drafting overshoot — the cross-walls' faces are
    // drawn down to the 0.60 m perimeter outline, so they overshoot
    // the south wall by 0.71 m and invent columns at y=6.31. Trim
    // the dangling end to the crossing. Only when the segment is
    // longer than 2.0 m (a short stub past a crossing may be a
    // genuine nib) and the endpoint is dangling (no other centreline
    // endpoint within 0.30 m of it — a corner endpoint is already at
    // the crossing, so it never trims).
    var trimmedEndpoints = 0;
    for (var tp = 0; tp < 2; tp++) {
      var tmoved = false;
      centres.forEach(function (c) {
        var s = c.seg;
        if (len(s) <= THRESHOLDS.trimMinLen) return;
        ['a', 'b'].forEach(function (end) {
          var ep = end === 'a' ? { x: s.x1, y: s.y1 } : { x: s.x2, y: s.y2 };
          // Dangling? (another centreline endpoint within 0.30 m)
          var dangling = true;
          centres.forEach(function (o) {
            if (o === c) return;
            var os = o.seg;
            [[os.x1, os.y1], [os.x2, os.y2]].forEach(function (q) {
              if (Math.hypot(q[0] - ep.x, q[1] - ep.y) <= THRESHOLDS.connect) dangling = false;
            });
          });
          // A T-junction endpoint is NOT dangling either: it lies ON
          // a perpendicular centreline (the cross-wall's south end
          // at 7.02 m sits on the south wall). Without this, the
          // trim sees the glass line at 7.25 m as the nearest
          // crossing 0.23 m away and cuts the wall OFF the south
          // wall — the junction is lost and the south wall becomes
          // one 15.15 m beam. Only a truly free end is trimmed.
          if (dangling) {
            centres.forEach(function (o) {
              if (o === c) return;
              var os = o.seg;
              if (axisOf(os) === axisOf(s)) return;
              var onLine = axisOf(os) === 'h'
                ? Math.abs(ep.y - linePos(os)) <= THRESHOLDS.snapGrid
                : Math.abs(ep.x - linePos(os)) <= THRESHOLDS.snapGrid;
              if (!onLine) return;
              var sp = spanOf(os);
              var along = axisOf(os) === 'h' ? ep.x : ep.y;
              if (along >= sp[0] - THRESHOLDS.snapGrid && along <= sp[1] + THRESHOLDS.snapGrid) dangling = false;
            });
          }
          if (!dangling) return;
          // Nearest perpendicular crossing strictly inside the
          // segment, within 1.0 m of this endpoint.
          var bestCross = null;
          centres.forEach(function (o) {
            if (o === c) return;
            var os = o.seg;
            if (axisOf(os) === axisOf(s)) return;
            var cross = axisOf(s) === 'h'
              ? { x: linePos(os), y: linePos(s) }
              : { x: linePos(s), y: linePos(os) };
            var d = Math.hypot(cross.x - ep.x, cross.y - ep.y);
            if (d < 1e-9 || d > THRESHOLDS.trimMax) return;
            // The crossing must lie strictly between the endpoints.
            var sp = spanOf(s);
            var along = axisOf(s) === 'h' ? cross.x : cross.y;
            if (along <= sp[0] + 1e-9 || along >= sp[1] - 1e-9) return;
            if (!bestCross || d < bestCross.d) bestCross = { d: d, p: cross };
          });
          if (!bestCross) return;
          if (end === 'a') { s.x1 = bestCross.p.x; s.y1 = bestCross.p.y; }
          else { s.x2 = bestCross.p.x; s.y2 = bestCross.p.y; }
          trimmedEndpoints++;
          tmoved = true;
        });
      });
      if (!tmoved) break;
    }

    // --- Pass 8: final tidy — drop fragments, dedupe, sort.
    var walls = [];
    var sources = [];
    var seenSeg = {};
    centres.forEach(function (c) {
      var s = {
        x1: r2(c.seg.x1), y1: r2(c.seg.y1),
        x2: r2(c.seg.x2), y2: r2(c.seg.y2)
      };
      if (len(s) < THRESHOLDS.minKeep) {
        drop({ index: -1, x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }, 'fragment');
        return;
      }
      var key = [s.x1, s.y1, s.x2, s.y2].join(',');
      var rev = [s.x2, s.y2, s.x1, s.y1].join(',');
      if (seenSeg[key] || seenSeg[rev]) {
        droppedCounts.duplicate++;
        dropped.push({
          index: -1, reason: 'duplicate',
          x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, length: r2(len(s))
        });
        return;
      }
      seenSeg[key] = true;
      // Normalise direction: H left-to-right, V bottom-to-top.
      if ((isH(s) && s.x1 > s.x2) || (isV(s) && s.y1 > s.y2)) {
        var tx = s.x1, ty = s.y1;
        s.x1 = s.x2; s.y1 = s.y2; s.x2 = tx; s.y2 = ty;
      }
      walls.push(s);
      var src = [];
      c.from.forEach(function (ix) { if (src.indexOf(ix) === -1) src.push(ix); });
      sources.push(src.sort(function (a, b) { return a - b; }));
    });
    var order = walls.map(function (w, i) { return i; });
    order.sort(function (a, b) {
      var A = walls[a], B = walls[b];
      return (A.y1 - B.y1) || (A.x1 - B.x1) || (A.y2 - B.y2) || (A.x2 - B.x2);
    });
    walls = order.map(function (i) { return walls[i]; });
    sources = order.map(function (i) { return sources[i]; });

    // --- Pass 8b: near-parallel duplicate dedup.
    // A centreline piece is redundant when a LONGER parallel
    // centreline <= 0.30 m away already covers >= 80% of its interval
    // (the true wall was bridged across the window gap in Pass 6, so
    // the surviving window-glass centreline now overlaps it). A piece
    // is NEVER dropped when the longer line does not cover it — the
    // south wall's window zone, where the true pair is absent for
    // 10 m, survives because the other line cannot cover it.
    // Dropping needs coverage, not mere proximity, so no wall is
    // ever deleted to make the numbers look tidy.
    var deduped = [];
    (function dedupParallel() {
      var byAxis = { h: [], v: [] };
      walls.forEach(function (w, i) {
        byAxis[axisOf(w)].push({ w: w, i: i, src: sources[i] });
      });
      var dropIdx = {};
      Object.keys(byAxis).forEach(function (axis) {
        var list = byAxis[axis];
        // Total length per line position (lines within 0.05 are one line).
        var lineTotals = {};
        list.forEach(function (e) {
          var k = linePos(e.w).toFixed(2);
          lineTotals[k] = (lineTotals[k] || 0) + len(e.w);
        });
        list.forEach(function (e) {
          var myTotal = lineTotals[linePos(e.w).toFixed(2)];
          var mySpan = spanOf(e.w);
          var myLen = len(e.w);
          var covered = 0;
          list.forEach(function (o) {
            if (o === e) return;
            var dp = Math.abs(linePos(o.w) - linePos(e.w));
            if (dp <= THRESHOLDS.snapGrid + 1e-9 || dp > THRESHOLDS.mergeDist) return;
            var oTotal = lineTotals[linePos(o.w).toFixed(2)];
            if (oTotal <= myTotal) return; // only a LONGER line covers
            var oSpan = spanOf(o.w);
            covered += ov1(mySpan[0], mySpan[1], oSpan[0], oSpan[1]);
          });
          if (myLen > 0 && covered / myLen >= THRESHOLDS.dedupCover) {
            dropIdx[e.i] = true;
            deduped.push(e.w);
          }
        });
      });
      if (Object.keys(dropIdx).length) {
        var keptWalls = [], keptSources = [];
        walls.forEach(function (w, i) {
          if (dropIdx[i]) {
            droppedCounts['duplicate-parallel']++;
            dropped.push({
              index: -1, reason: 'duplicate-parallel',
              x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, length: r2(len(w))
            });
          } else {
            keptWalls.push(w);
            keptSources.push(sources[i]);
          }
        });
        walls = keptWalls;
        sources = keptSources;
      }
    })();

    // --- Pass 8c: unanchored-glass dedup. A centreline is ANCHORED
    // when a perpendicular centreline has an endpoint ON it (within
    // 0.05 m — a T-junction or corner). A centreline that is NOT
    // anchored, lies 0.20–0.30 m from an anchored parallel
    // centreline, and does NOT overlap that line's pieces by >= 0.5 m
    // is a window-glass/frame line, not a wall, and is dropped. The
    // south wall's window zone: the true wall is at 7.02 m (the
    // perpendicular walls end ON it) and the glass line at 7.25 m
    // has no wall ending on it — it runs 2.42–12.73 m where the true
    // wall is open, so it overlaps the 7.02 m pieces by only 0.18 m
    // and is dropped instead of becoming a 10.31 m wall (which
    // produced a 10.35 m beam). A genuine parallel wall is kept:
    // it either is anchored itself, or it overlaps the anchored
    // line by >= 0.5 m (two walls side by side).
    (function dedupUnanchored() {
      function isAnchored(w) {
        var anchored = false;
        walls.forEach(function (o) {
          if (o === w || axisOf(o) === axisOf(w)) return;
          var ep = [[o.x1, o.y1], [o.x2, o.y2]];
          ep.forEach(function (q) {
            var d = axisOf(w) === 'h'
              ? Math.abs(q[1] - linePos(w))
              : Math.abs(q[0] - linePos(w));
            if (d > THRESHOLDS.snapGrid) return;
            // The endpoint must fall within this wall's span.
            var sp = spanOf(w);
            var along = axisOf(w) === 'h' ? q[0] : q[1];
            if (along >= sp[0] - THRESHOLDS.snapGrid && along <= sp[1] + THRESHOLDS.snapGrid) anchored = true;
          });
        });
        return anchored;
      }
      var anchoredByLine = {};
      walls.forEach(function (w) {
        if (isAnchored(w)) anchoredByLine[linePos(w).toFixed(2) + axisOf(w)] = true;
      });
      var dropIdx = {};
      walls.forEach(function (w, i) {
        if (isAnchored(w)) return;
        var mySpan = spanOf(w);
        var myLen = len(w);
        var best = null;
        walls.forEach(function (o) {
          if (o === w || axisOf(o) !== axisOf(w)) return;
          if (!anchoredByLine[linePos(o).toFixed(2) + axisOf(o)]) return;
          var dp = Math.abs(linePos(o) - linePos(w));
          if (dp < THRESHOLDS.faceMin || dp > THRESHOLDS.mergeDist) return;
          if (!best || dp < best.dp) best = { dp: dp, line: linePos(o) };
        });
        if (!best) return;
        // Total overlap with ALL pieces on the anchored line.
        var covered = 0;
        walls.forEach(function (o) {
          if (o === w || axisOf(o) !== axisOf(w)) return;
          if (Math.abs(linePos(o) - best.line) > THRESHOLDS.snapGrid) return;
          covered += ov1(mySpan[0], mySpan[1], spanOf(o)[0], spanOf(o)[1]);
        });
        if (myLen > 0 && covered < THRESHOLDS.minOverlap) {
          dropIdx[i] = true;
          droppedCounts['duplicate-parallel']++;
          dropped.push({
            index: -1, reason: 'duplicate-parallel',
            x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, length: r2(len(w))
          });
        }
      });
      if (Object.keys(dropIdx).length) {
        var keptWalls = [], keptSources = [];
        walls.forEach(function (w, i) {
          if (!dropIdx[i]) { keptWalls.push(w); keptSources.push(sources[i]); }
        });
        walls = keptWalls;
        sources = keptSources;
      }
    })();

    var recoveredLengthM = r2(walls.reduce(function (t, w) { return t + len(w); }, 0));
    var bridgedLengthM = r2(bridged.reduce(function (t, b) { return t + b.gap; }, 0));

    // --- Room labels (harvested, never removed). ---
    // A text matching the room vocabulary is a room label the
    // drawing already gave — returned for the caller to assign to
    // the room whose polygon contains its position (engine
    // buildRooms does this). Cleanup never drops it, and the removal
    // report counts it as kept, not removed.
    var roomLabels = [];
    (texts || []).forEach(function (t) {
      if (!t || typeof t.text !== 'string') return;
      if (ROOM_WORDS.test(t.text)) roomLabels.push({ text: String(t.text).trim(), x: t.x, y: t.y });
    });

    var report = {
      inputWalls: input.length,
      outputWalls: walls.length,
      mergedPairs: mergedPairs,
      mergedLengthM: mergedLengthM,
      recoveredLengthM: recoveredLengthM,
      dropped: droppedCounts,
      droppedLines: dropped,
      bridgedGaps: bridged.length,
      bridgedLengthM: bridgedLengthM,
      bridged: bridged,
      extendedEndpoints: extendedEndpoints,
      trimmedEndpoints: trimmedEndpoints,
      stairsKept: stairs.length,
      stairTreads: stairs.reduce(function (t, f) { return t + f.treads; }, 0),
      sources: sources
    };
    return { walls: walls, stairs: stairs, roomLabels: roomLabels, report: report };
  }

  // --- Removal report (for the preview's before/after). ----------
  // The parser drops INSERT blocks (cars, furniture, plants, WCs,
  // basins, showers, cookers), DIMENSION, HATCH and curves at parse
  // time — they never reach cleanupWalls, so they would be silently
  // lost. This names them by category from the parser's `skipped`
  // counts, plus the non-wall lines cleanup dropped and the
  // annotation texts that are not room labels or stair notes.
  // Stairs are NEVER listed as removed (they are kept, in `stairs`).
  var ROOM_WORDS = /sitting|bedroom|dining|kitchen|toilet|bath|corridor|hall|parking|gym|helper|store|lobby|lounge|office|study|veranda|balcony/i;
  var STAIR_WORDS = /^\s*up\s*$/i;
  function removalReport(parsed, result) {
    var skipped = (parsed && parsed.skipped) || {};
    var texts = (parsed && parsed.texts) || [];
    var rep = (result && result.report) || {};
    var dropped = rep.dropped || {};
    var nonWall = 0;
    Object.keys(dropped).forEach(function (k) { nonWall += dropped[k] || 0; });
    var roomLabels = 0, stairLabels = 0, annotations = 0;
    texts.forEach(function (t) {
      var s = String(t.text || '');
      if (STAIR_WORDS.test(s) || /riser|tread|stair/i.test(s)) stairLabels++;
      else if (ROOM_WORDS.test(s)) roomLabels++;
      else annotations++;
    });
    var curves = (skipped.ARC || 0) + (skipped.CIRCLE || 0) + (skipped.SPLINE || 0) + (skipped.ELLIPSE || 0);
    var other = 0;
    Object.keys(skipped).forEach(function (k) {
      if (k !== 'INSERT' && k !== 'DIMENSION' && k !== 'HATCH' &&
          k !== 'ARC' && k !== 'CIRCLE' && k !== 'SPLINE' && k !== 'ELLIPSE') other += skipped[k];
    });
    return {
      categories: {
        blocks: skipped.INSERT || 0,
        dimensions: skipped.DIMENSION || 0,
        hatches: skipped.HATCH || 0,
        curves: curves,
        otherEntities: other,
        annotations: annotations,
        nonWallLines: nonWall
      },
      keptWalls: rep.outputWalls || 0,
      keptStairs: rep.stairsKept || 0,
      keptStairTreads: rep.stairTreads || 0,
      keptRoomLabels: roomLabels,
      keptStairLabels: stairLabels,
      mergedPairs: rep.mergedPairs || 0,
      bridgedGaps: rep.bridgedGaps || 0,
      inputWalls: rep.inputWalls || 0
    };
  }

  var cleanup = { cleanupWalls: cleanupWalls, removalReport: removalReport, THRESHOLDS: THRESHOLDS };

  if (typeof window !== 'undefined') {
    window.A2S = window.A2S || {};
    window.A2S.cleanup = cleanup;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = cleanup;
  }
})();
