/* Arch2Struct MVP — js/dwg.js
 * In-browser .dwg upload via cadkit-wasm 0.5.8 (MIT OR Apache-2.0).
 * The JS loader is vendored in js/vendor/cadkit/ (see
 * js/vendor/cadkit/README.md), but the 2.7 MB wasm binary is NOT in
 * the repo — the repo tooling cannot push non-UTF-8 files and there
 * are no git credentials on the build VM — so at conversion time the
 * loader is initialised with the wasm from the jsDelivr npm CDN
 * (CDN_WASM_URL below, SHA-256 pinned in the smoke test). The drawing
 * itself still never leaves the device: only the converter binary is
 * downloaded, once, and the DWG is converted in the browser. If the
 * CDN cannot be reached, the user gets a clear message (check the
 * connection, or upload a DXF instead).
 * No server, no upload: the file never leaves the device. The wasm
 * module converts the DWG to DXF in the browser; the existing DXF
 * parser (js/dxf.js) and placement engine then run on the result
 * exactly as they do for a .dxf upload.
 *
 * Flow (per storey, in the New Project view):
 *   1. convertDwgBytes(bytes, onProgress) — read() + full toDxf(),
 *      parse, analyse layers, detect stacked views.
 *   2. The user ticks wall layers and picks ONE view (one floor's
 *      plan — a DWG often stacks several plans / elevations / sections
 *      in one model space) in the picker UI.
 *   3. applyDwgSelection(session, layers, view) — clone the document,
 *      retainLayers() the picked layers, purgeUnused() (this is what
 *      actually trims the file: block definitions such as the G-IMPT
 *      3D-plant junk are dropped with it), export the trimmed DXF,
 *      parse it, keep only the picked view's walls and normalise the
 *      origin to 0,0. The trimmed DXF is downloadable from the page.
 *
 * What this module does NOT do: it does not clean the drawing up for
 * the engine. Real-world DWGs draw walls as double lines on generic
 * layers, so the v1 engine will propose far too many columns on such
 * a file (hundreds per floor) — that is a separate cleanup step, not
 * a converter failure. The converter's job is only that the layers
 * and wall entities survive the conversion faithfully.
 *
 * UMD-style: window.A2S.dwg in the browser (classic script), and
 * module.exports in Node (the Node smoke test passes in the vendored
 * web build after initSync — the same files the page uses).
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  root.A2S = root.A2S || {};
  var A2S = root.A2S;

  var dxfMod = null;
  if (typeof module !== 'undefined' && module.exports) {
    try { dxfMod = require('./dxf.js'); } catch (e) { dxfMod = null; }
  } else if (A2S.dxf) {
    dxfMod = A2S.dxf;
  }
  function getDxf() {
    if (dxfMod) return dxfMod;
    if (A2S.dxf) { dxfMod = A2S.dxf; return dxfMod; }
    throw new Error('The DXF parser (js/dxf.js) is not loaded.');
  }

  var MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB — same cap as .dxf
  // (raised from 25 MB: the owner's converted DXF is 33 MB, so 25 MB
  // rejected it; 50 MB admits it with headroom).
  var CADKIT_VERSION = '0.5.8';
  // The wasm binary, loaded from the jsDelivr npm CDN at conversion
  // time — see the header comment: the binary is not in the repo.
  // Exact path inside the published package: web/cadkit_wasm_bg.wasm
  // (verified against the jsDelivr file listing for cadkit-wasm@0.5.8;
  // 2,686,432 B, SHA-256 pinned in test/dwg-smoke.mjs).
  var CDN_WASM_URL = 'https://cdn.jsdelivr.net/npm/cadkit-wasm@0.5.8/web/cadkit_wasm_bg.wasm';
  var CDN_WASM_SHA256 = '719fcae194a8a738ef406d9dcce53e63987938a2577cc9ba4a39b741364b59e4';
  var CDN_WASM_BYTES = 2686432;

  // Layers that are never wall layers: dimension lines, grid lines,
  // level markers, junk blocks. They are unticked by default (the user
  // can still tick them back on). G-IMPT holds block-internal 3D junk
  // (plant + car elevations) — excluded by default.
  var JUNK_LAYERS = {
    'G-IMPT': true, 'dimension': true, 'DIM': true, 'Defpoints': true,
    'Grids': true, 'Z-VP': true, 'NOTES': true, 'A-FLOR-LEVL': true
  };

  function round2(v) { return Math.round(v * 100) / 100; }
  function fmtMB(n) { return (n / 1048576).toFixed(2) + ' MB'; }

  /** Human reason for a failed conversion, plus the DXF fallback. */
  function friendlyDwgError(err) {
    var kind = (err && err.kind) || '';
    var fallback = ' Export a DXF from AutoCAD (or another CAD app) and upload the .dxf instead.';
    if (kind === 'cdn_unavailable') {
      return 'Could not load the DWG converter — check your internet connection and try again.' + fallback;
    }
    if (kind === 'unknown_format') {
      return 'This file does not look like a DWG file (unrecognised format).' + fallback;
    }
    if (kind === 'invalid' || kind === 'truncated') {
      return 'This .dwg file looks corrupt or truncated, so it could not be read.' + fallback;
    }
    if (kind === 'unsupported') {
      return 'This .dwg version is not supported by the in-browser converter.' + fallback;
    }
    if (kind === 'limit_exceeded') {
      return 'This .dwg file is too large or too complex for the in-browser converter.' + fallback;
    }
    if (err && err.message) {
      return 'Could not convert this .dwg file: ' + err.message + fallback;
    }
    return 'Could not convert this .dwg file.' + fallback;
  }

  /** Null when the size is fine, else the message to show. */
  function validateUploadSize(byteLength, fileName) {
    if (typeof byteLength === 'number' && byteLength > MAX_UPLOAD_BYTES) {
      return '“' + (fileName || 'This file') + '” is ' + fmtMB(byteLength) +
        ' — over the 50 MB upload limit. Export a smaller DXF from AutoCAD and upload that instead.';
    }
    return null;
  }

  /** Per-layer wall stats from a parsed DXF: [{name, walls, lengthM}]. */
  function analyseLayers(parsed) {
    var per = {};
    (parsed.walls || []).forEach(function (w) {
      var l = w.layer || '';
      if (!per[l]) per[l] = { name: l, walls: 0, lengthM: 0 };
      per[l].walls += 1;
      per[l].lengthM += Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    });
    var out = Object.keys(per).map(function (k) {
      return { name: per[k].name, walls: per[k].walls, lengthM: round2(per[k].lengthM) };
    });
    out.sort(function (a, b) { return (b.walls - a.walls) || (a.name < b.name ? -1 : 1); });
    return out;
  }

  // 1-D clustering: sorted values, split where the gap exceeds `gap`.
  function clusterRanges(values, gap) {
    var s = values.slice().sort(function (a, b) { return a - b; });
    if (!s.length) return [];
    var out = [];
    var lo = s[0], prev = s[0];
    for (var i = 1; i < s.length; i++) {
      if (s[i] - prev > gap) { out.push([lo, prev]); lo = s[i]; }
      prev = s[i];
    }
    out.push([lo, prev]);
    return out;
  }

  /**
   * Detect the stacked views in one model space. A real DWG lays several
   * drawings side by side / stacked: floor plans, elevations, sections.
   * The engine must receive ONE floor's geometry, so views are found by
   * gaps: Y-bands first (gap > 5 m), then X-clusters inside each band
   * (gap > 2 m). Clusters under 10 walls are fragments (a lone grid
   * line) and are dropped. Returns views sorted top-to-bottom,
   * left-to-right: { id, label, x0, y0, x1, y1, widthM, heightM, walls,
   * layers: {name: count}, hasDoors, hasLevels }.
   */
  function detectViews(walls) {
    walls = walls || [];
    if (!walls.length) return [];
    function midY(w) { return (w.y1 + w.y2) / 2; }
    function midX(w) { return (w.x1 + w.x2) / 2; }
    var views = [];
    var bands = clusterRanges(walls.map(midY), 5);
    bands.forEach(function (band) {
      var inBand = walls.filter(function (w) { var m = midY(w); return m >= band[0] - 0.01 && m <= band[1] + 0.01; });
      var cols = clusterRanges(inBand.map(midX), 2);
      cols.forEach(function (col) {
        var vw = inBand.filter(function (w) { var m = midX(w); return m >= col[0] - 0.01 && m <= col[1] + 0.01; });
        if (vw.length < 10) return; // fragment, not a view
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        var perLayer = {};
        vw.forEach(function (w) {
          x0 = Math.min(x0, w.x1, w.x2); x1 = Math.max(x1, w.x1, w.x2);
          y0 = Math.min(y0, w.y1, w.y2); y1 = Math.max(y1, w.y1, w.y2);
          perLayer[w.layer || ''] = (perLayer[w.layer || ''] || 0) + 1;
        });
        views.push({
          id: '', label: '',
          x0: round2(x0), y0: round2(y0), x1: round2(x1), y1: round2(y1),
          widthM: round2(x1 - x0), heightM: round2(y1 - y0),
          walls: vw.length, layers: perLayer,
          hasDoors: !!(perLayer.Door || perLayer['door 2']),
          hasLevels: !!perLayer['A-FLOR-LEVL']
        });
      });
    });
    // Spatial order: top band first (highest y first reads oddly in a
    // list, so use lowest y first, then lowest x) — stable labels.
    views.sort(function (a, b) { return (a.y0 - b.y0) || (a.x0 - b.x0); });
    // Plan order (left to right): the floor plans of one DWG sit side
    // by side in a single Y-band, so their left edges (x0) are the
    // drawing's floor order — ground, then first, then second. Sorting
    // by y0 does NOT give that order: a plan's lowest wall can sit
    // higher than its neighbour's (on the owner's drawing the ground
    // plan's y0 is 562.08 m against 560.71 m for first/second, so a
    // y0-first sort puts the ground plan LAST and the old default —
    // biggest view with doors — handed the FIRST-floor plan to the
    // ground floor: 26 columns / 32 beams instead of 22 / 26, and a
    // 523 → 37 cleanup instead of 437 → 27). Plan views carry their
    // left-to-right ordinal so the picker shows which plan is which.
    var plans = views.filter(function (v) { return v.hasDoors; })
      .sort(function (a, b) { return a.x0 - b.x0; });
    plans.forEach(function (v, i) {
      v.planIndex = i;
      v.planCount = plans.length;
    });
    views.forEach(function (v, i) {
      v.id = 'view-' + (i + 1);
      var hint = v.hasDoors ? ' — has door lines, likely a floor plan' +
        (v.planCount > 1 ? ' · plan ' + (v.planIndex + 1) + ' of ' + v.planCount + ' (left to right)' : '')
        : (v.hasLevels ? ' — has floor-level markers, likely an elevation/section' : '');
      v.label = 'View ' + (i + 1) + ' — ' + v.widthM + ' × ' + v.heightM +
        ' m · ' + v.walls + ' wall segments' + hint;
    });
    return views;
  }

  /** Floor plans (views with door lines) in drawing order, left to right. */
  function planViews(views) {
    return (views || []).filter(function (v) { return v.hasDoors; })
      .sort(function (a, b) { return a.x0 - b.x0; });
  }

  /**
   * Default view for one storey of an upload: the storeyIdx-th floor
   * plan left to right (ground = leftmost plan), clamped to the last
   * plan when the drawing holds fewer plans than storeys. Falls back
   * to defaultView() when the drawing has no door-bearing plan. The
   * old global default (biggest view with doors) is the same plan for
   * every storey, so it gave the ground floor the first-floor plan.
   */
  function defaultViewForStorey(views, storeyIdx) {
    var plans = planViews(views);
    if (plans.length) {
      var i = Math.max(0, Math.min(storeyIdx || 0, plans.length - 1));
      return plans[i];
    }
    return defaultView(views);
  }

  /** Default view: the biggest view with door lines (a plan), else the biggest view. */
  function defaultView(views) {
    if (!views || !views.length) return null;
    var withDoors = views.filter(function (v) { return v.hasDoors; });
    var pool = withDoors.length ? withDoors : views;
    var best = pool[0];
    pool.forEach(function (v) { if (v.walls > best.walls) best = v; });
    return best;
  }

  /** Default wall layers for a view: layers with walls in it, minus junk. */
  function defaultLayersForView(view) {
    if (!view) return [];
    return Object.keys(view.layers || {}).filter(function (name) {
      return view.layers[name] > 0 && !JUNK_LAYERS[name];
    }).sort();
  }

  /** Walls whose midpoint lies in the view and whose layer is selected. */
  function filterWallsToView(walls, view, layers) {
    var set = {};
    (layers || []).forEach(function (l) { set[l] = true; });
    return (walls || []).filter(function (w) {
      if (!set[w.layer || '']) return false;
      var mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
      return mx >= view.x0 - 0.01 && mx <= view.x1 + 0.01 &&
        my >= view.y0 - 0.01 && my <= view.y1 + 0.01;
    });
  }

  /** Shift walls + texts so the view's lower-left corner is 0,0. */
  function normaliseWalls(walls, texts, origin) {
    var ox = origin.x, oy = origin.y;
    return {
      walls: (walls || []).map(function (w) {
        return { x1: round2(w.x1 - ox), y1: round2(w.y1 - oy), x2: round2(w.x2 - ox), y2: round2(w.y2 - oy), layer: w.layer || '' };
      }),
      texts: (texts || []).map(function (t) {
        return { text: t.text, x: round2(t.x - ox), y: round2(t.y - oy) };
      })
    };
  }

  // ------------------------------------------------------------ conversion
  // Shared by the browser path (after init) and the Node smoke test
  // (caller passes the vendored web build after initSync).
  function convertWithCadkit(cadkit, bytes, onProgress) {
    function progress(stage, detail) {
      if (typeof onProgress === 'function') { try { onProgress(stage, detail); } catch (e) { /* UI only */ } }
    }
    progress('reading', 'Reading the DWG file…');
    var doc = cadkit.read(bytes);
    var info = null;
    try { info = doc.info(); } catch (e) { info = null; }
    progress('converting', 'Converting DWG to DXF in your browser… this can take a few seconds on large files.');
    var report = doc.toDxfWithReport();
    var dxfText = report.text != null ? report.text : report.dxf;
    if (typeof dxfText !== 'string') throw new Error('The converter returned no DXF text.');
    progress('parsing', 'Reading the converted plan…');
    var parsed = getDxf().parseDXF(dxfText);
    var layers = analyseLayers(parsed);
    var views = detectViews(parsed.walls);
    var defView = defaultView(views);
    return {
      doc: doc, cadkit: cadkit,
      format: info ? info.format : 'dwg',
      version: info ? info.version : '',
      layerCount: info ? info.layerCount : parsed.layers.length,
      entityCount: info && info.models && info.models[0] ? info.models[0].entities : 0,
      units: info ? info.units : parsed.units,
      warnings: (report.warnings || []).map(function (w) { return w.message || String(w); }),
      fullDxfText: dxfText,
      fullDxfBytes: dxfText.length,
      parsed: parsed, layers: layers, views: views, defaultView: defView,
      free: function () { try { doc.free(); } catch (e) { /* already freed */ } }
    };
  }

  /**
   * Apply the user's layer + view choice. Clones the document (the
   * original stays intact for a re-pick), keeps only the picked layers,
   * purges unused blocks — the step that drops the G-IMPT junk and
   * shrinks the DXF — exports the trimmed DXF, parses it, and returns
   * the single view's walls normalised to 0,0.
   */
  function applyDwgSelection(session, selectedLayers, view) {
    if (!session || !session.doc) throw new Error('No converted DWG to apply — convert the file first.');
    if (!selectedLayers || !selectedLayers.length) throw new Error('Tick at least one wall layer.');
    if (!view) throw new Error('Pick which view is this storey’s plan.');
    var clone = session.doc.clone();
    try {
      // Room labels live on text layers (the owner's drawing writes
      // them on "dimension") — layers with no walls, so they are not
      // in selectedLayers and retainLayers would drop them before the
      // parser ever sees them. Retain the layers of the texts inside
      // this view too, or the trimmed DXF loses every room name.
      var keepLayers = (selectedLayers || []).slice();
      ((session.parsed && session.parsed.texts) || []).forEach(function (t) {
        if (t.x >= view.x0 - 0.01 && t.x <= view.x1 + 0.01 &&
            t.y >= view.y0 - 0.01 && t.y <= view.y1 + 0.01 &&
            t.layer && keepLayers.indexOf(t.layer) === -1) keepLayers.push(t.layer);
      });
      clone.retainLayers(keepLayers);
      clone.purgeUnused();
      var report = clone.toDxfWithReport();
      var dxfText = report.text != null ? report.text : report.dxf;
      var parsed = getDxf().parseDXF(dxfText);
      var inView = filterWallsToView(parsed.walls, view, selectedLayers);
      var inViewTexts = (parsed.texts || []).filter(function (t) {
        return t.x >= view.x0 - 0.01 && t.x <= view.x1 + 0.01 &&
          t.y >= view.y0 - 0.01 && t.y <= view.y1 + 0.01;
      });
      var norm = normaliseWalls(inView, inViewTexts, { x: view.x0, y: view.y0 });
      return {
        dxfText: dxfText,
        dxfBytes: dxfText.length,
        parsed: parsed,
        walls: norm.walls,
        texts: norm.texts,
        view: view,
        layers: selectedLayers.slice(),
        warnings: (report.warnings || []).map(function (w) { return w.message || String(w); })
      };
    } finally {
      try { clone.free(); } catch (e) { /* ignore */ }
    }
  }

  // ------------------------------------------------------------- browser
  var cadkitPromise = null;
  function vendorUrl() {
    // Resolve js/vendor/cadkit/cadkit_wasm.js against this script's URL.
    var src = null;
    try {
      if (typeof document !== 'undefined') {
        var cur = document.currentScript;
        if (cur && cur.src) src = cur.src;
        if (!src) {
          var scripts = document.getElementsByTagName('script');
          for (var i = 0; i < scripts.length; i++) {
            if (scripts[i].src && /\/js\/dwg\.js(\?|#|$)/.test(scripts[i].src)) { src = scripts[i].src; break; }
          }
        }
      }
    } catch (e) { src = null; }
    var base = src || (typeof location !== 'undefined' ? location.href : 'http://localhost/js/dwg.js');
    return new URL('vendor/cadkit/cadkit_wasm.js', base).href;
  }

  function loadCadkit() {
    if (cadkitPromise) return cadkitPromise;
    cadkitPromise = (async function () {
      var mod;
      try {
        mod = await import(vendorUrl());
      } catch (e) {
        var loadErr = new Error('Converter loader failed to load: ' + (e && e.message ? e.message : e));
        loadErr.kind = 'cdn_unavailable';
        throw loadErr;
      }
      try {
        // Object form: the bare-string call logs a deprecation warning
        // in the loader. The wasm comes from the jsDelivr CDN, not
        // from beside the loader (it is not in the repo).
        await mod.default({ module_or_path: CDN_WASM_URL });
      } catch (e) {
        if (e && e.kind) throw e;
        var err = new Error('CDN wasm failed to load: ' + (e && e.message ? e.message : e));
        err.kind = 'cdn_unavailable';
        throw err;
      }
      return mod;
    })();
    cadkitPromise.catch(function () { cadkitPromise = null; });
    return cadkitPromise;
  }

  // Let the UI paint the progress line before the blocking read() runs.
  function yieldToUI() {
    return new Promise(function (resolve) { setTimeout(resolve, 30); });
  }

  async function convertDwgBytes(bytes, onProgress) {
    var cadkit = await loadCadkit();
    if (typeof onProgress === 'function') onProgress('loading', 'Converter ready — reading the file…');
    await yieldToUI();
    return convertWithCadkit(cadkit, bytes, onProgress);
  }

  var dwg = {
    MAX_UPLOAD_BYTES: MAX_UPLOAD_BYTES,
    CADKIT_VERSION: CADKIT_VERSION,
    CDN_WASM_URL: CDN_WASM_URL,
    CDN_WASM_SHA256: CDN_WASM_SHA256,
    CDN_WASM_BYTES: CDN_WASM_BYTES,
    JUNK_LAYERS: Object.keys(JUNK_LAYERS),
    friendlyDwgError: friendlyDwgError,
    validateUploadSize: validateUploadSize,
    analyseLayers: analyseLayers,
    detectViews: detectViews,
    defaultView: defaultView,
    planViews: planViews,
    defaultViewForStorey: defaultViewForStorey,
    defaultLayersForView: defaultLayersForView,
    filterWallsToView: filterWallsToView,
    normaliseWalls: normaliseWalls,
    convertWithCadkit: convertWithCadkit,
    applyDwgSelection: applyDwgSelection,
    loadCadkit: loadCadkit,
    convertDwgBytes: convertDwgBytes,
    fmtMB: fmtMB
  };

  if (typeof window !== 'undefined') {
    window.A2S = window.A2S || {};
    window.A2S.dwg = dwg;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = dwg;
  }
})();
