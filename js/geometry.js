/* Arch2Struct MVP — js/geometry.js
 * Pure geometry utils. No DOM, no randomness, no Date.
 * UMD-style: window.A2S.geometry in the browser, module.exports in Node.
 */
(function () {
  'use strict';

  var EPS = 1e-9;

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  /** Snap a value to the nearest multiple of grid (default 0.05 m). */
  function snap(v, grid) {
    grid = grid || 0.05;
    var s = Math.round(v / grid) * grid;
    // Kill float noise (e.g. 5.6000000000000005 -> 5.6).
    return Math.round(s * 100) / 100;
  }

  function snapPoint(p, grid) {
    return { x: snap(p.x, grid), y: snap(p.y, grid) };
  }

  function keyOf(p, grid) {
    var q = snapPoint(p, grid);
    return q.x.toFixed(2) + ',' + q.y.toFixed(2);
  }

  /** Remove duplicate points (after snapping to grid). Keeps first order. */
  function dedupePoints(points, grid) {
    grid = grid || 0.05;
    var seen = {};
    var out = [];
    for (var i = 0; i < points.length; i++) {
      var k = keyOf(points[i], grid);
      if (!seen[k]) { seen[k] = true; out.push(snapPoint(points[i], grid)); }
    }
    return out;
  }

  function dist(a, b) {
    var dx = a.x - b.x, dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function dist2(a, b) {
    var dx = a.x - b.x, dy = a.y - b.y;
    return dx * dx + dy * dy;
  }

  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
  function cross(a, b) { return a.x * b.y - a.y * b.x; }
  function dot(a, b) { return a.x * b.x + a.y * b.y; }

  /** True if p lies on segment ab (within tol metres). */
  function pointOnSegment(p, a, b, tol) {
    tol = (tol === undefined) ? 1e-7 : tol;
    var ab = sub(b, a);
    var ap = sub(p, a);
    var len2 = dot(ab, ab);
    if (len2 < EPS) return dist(p, a) <= tol;
    if (Math.abs(cross(ab, ap)) > tol * Math.sqrt(len2)) return false;
    var t = dot(ap, ab) / len2;
    return t >= -1e-9 && t <= 1 + 1e-9;
  }

  /** Shortest distance from point p to segment ab. */
  function distPointToSegment(p, a, b) {
    var ab = sub(b, a);
    var len2 = dot(ab, ab);
    if (len2 < EPS) return dist(p, a);
    var t = dot(sub(p, a), ab) / len2;
    t = Math.max(0, Math.min(1, t));
    return dist(p, { x: a.x + ab.x * t, y: a.y + ab.y * t });
  }

  /**
   * Intersection of segments p1-p2 and p3-p4.
   * Returns null (no touch), { type:'point', x, y } (single crossing /
   * touching point), or { type:'overlap', a, b } (collinear overlap
   * endpoints, the shared stretch).
   */
  function segIntersect(p1, p2, p3, p4) {
    var r = sub(p2, p1);
    var s = sub(p4, p3);
    var denom = cross(r, s);
    var qp = sub(p3, p1);

    if (Math.abs(denom) < EPS) {
      // Parallel. Collinear?
      if (Math.abs(cross(qp, r)) > 1e-9) return null;
      // Collinear: project onto r and find overlap interval.
      var rLen2 = dot(r, r);
      var sLen2 = dot(s, s);
      if (rLen2 < EPS && sLen2 < EPS) {
        return dist(p1, p3) < 1e-9 ? { type: 'point', x: p1.x, y: p1.y } : null;
      }
      if (rLen2 < EPS) return pointOnSegment(p1, p3, p4) ? { type: 'point', x: p1.x, y: p1.y } : null;
      if (sLen2 < EPS) return pointOnSegment(p3, p1, p2) ? { type: 'point', x: p3.x, y: p3.y } : null;
      var t0 = dot(qp, r) / rLen2;
      var t1 = t0 + dot(s, r) / rLen2;
      var lo = Math.max(0, Math.min(t0, t1));
      var hi = Math.min(1, Math.max(t0, t1));
      if (hi < lo - 1e-9) return null;
      var a = { x: p1.x + r.x * lo, y: p1.y + r.y * lo };
      var b = { x: p1.x + r.x * hi, y: p1.y + r.y * hi };
      if (dist(a, b) < 1e-9) return { type: 'point', x: a.x, y: a.y };
      return { type: 'overlap', a: a, b: b };
    }

    var t = cross(qp, s) / denom;
    var u = cross(qp, r) / denom;
    if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
    return { type: 'point', x: p1.x + r.x * t, y: p1.y + r.y * t };
  }

  /** All intersection points between two segments (0, 1 or 2 points). */
  function segIntersectionPoints(p1, p2, p3, p4) {
    var hit = segIntersect(p1, p2, p3, p4);
    if (!hit) return [];
    if (hit.type === 'point') return [{ x: hit.x, y: hit.y }];
    return [hit.a, hit.b];
  }

  /**
   * Point in polygon. Returns 'inside' | 'outside' | 'boundary'.
   * Polygon is an array of [x, y] (or {x,y}) vertices, not necessarily closed.
   */
  function pointInPolygon(p, polygon) {
    var pts = polygon.map(function (v) {
      return Array.isArray(v) ? { x: v[0], y: v[1] } : v;
    });
    var n = pts.length;
    if (n < 3) return 'outside';
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      if (pointOnSegment(p, a, b, 1e-7)) return 'boundary';
    }
    // Ray casting to +x.
    var inside = false;
    for (var j = 0; j < n; j++) {
      var c = pts[j], d = pts[(j + 1) % n];
      if ((c.y > p.y) !== (d.y > p.y)) {
        var xInt = c.x + (p.y - c.y) * (d.x - c.x) / (d.y - c.y);
        if (xInt > p.x) inside = !inside;
      }
    }
    return inside ? 'inside' : 'outside';
  }

  /** Signed area (positive = CCW). Absolute value / 2 is the area. */
  function polygonSignedArea(polygon) {
    var pts = polygon.map(function (v) {
      return Array.isArray(v) ? { x: v[0], y: v[1] } : v;
    });
    var sum = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      sum += a.x * b.y - b.x * a.y;
    }
    return sum / 2;
  }

  function polygonArea(polygon) {
    return Math.abs(polygonSignedArea(polygon));
  }

  function polygonCentroid(polygon) {
    var pts = polygon.map(function (v) {
      return Array.isArray(v) ? { x: v[0], y: v[1] } : v;
    });
    var cx = 0, cy = 0;
    for (var i = 0; i < pts.length; i++) { cx += pts[i].x; cy += pts[i].y; }
    return { x: cx / pts.length, y: cy / pts.length };
  }

  /** Round a span/length to 2 decimals (metres) to kill float noise. */
  function round2(v) { return Math.round(v * 100) / 100; }

  var geometry = {
    EPS: EPS,
    isNum: isNum,
    snap: snap,
    snapPoint: snapPoint,
    keyOf: keyOf,
    dedupePoints: dedupePoints,
    dist: dist,
    dist2: dist2,
    sub: sub,
    cross: cross,
    dot: dot,
    pointOnSegment: pointOnSegment,
    distPointToSegment: distPointToSegment,
    segIntersect: segIntersect,
    segIntersectionPoints: segIntersectionPoints,
    pointInPolygon: pointInPolygon,
    polygonSignedArea: polygonSignedArea,
    polygonArea: polygonArea,
    polygonCentroid: polygonCentroid,
    round2: round2
  };

  if (typeof window !== 'undefined') {
    window.A2S = window.A2S || {};
    window.A2S.geometry = geometry;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = geometry;
  }
})();
