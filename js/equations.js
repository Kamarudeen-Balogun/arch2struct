// Arch2Struct — equation rendering (js/equations.js).
//
// Pure module: no DOM, no I/O. Renders an engine formula string
// (the traced `formula` from js/analysis.js — e.g.
// 'K = M / (fcu·b·d²)', 'As = M / (0.87·fy·z)',
// 'vc = (0.79/1.25)·(100As/bd)^(1/3)·(400/d)^(1/4)·(fcu/25)^(1/3)')
// as structured equation HTML: fractions as a stacked numerator
// over a denominator with a vinculum, subscripts (As, fcu, fy,
// f yv, vc, fs), superscripts (d², ^(1/3)), square roots with an
// overline, and the symbols the engine already uses (≤, ≥, ′, γ,
// √, ·, −). Presentation only — it never changes a value: the
// numbers shown are the engine's traced values, rendered
// verbatim. A formula it cannot parse falls back to escaped plain
// text, never throws, and never invents a number.
//
// The parser respects precedence: '/' binds a single factor on
// each side (so 'h − cover − link − bar/2' renders bar over 2, and
// '0.55 + (477 − fs) / (120·(0.9 + M/bd²))' renders (477 − fs)
// over (120·(...))), while a bare prose division ('required plan
// area = 1.1 × service load / allowable bearing pressure') is left
// as text — words are not a fraction. Every other '/' in a
// symbolic formula becomes a stacked fraction.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.A2S = root.A2S || {}; root.A2S.equations = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  // Matching ')' for the '(' at index i (or -1).
  function matchParen(s, i) {
    var depth = 0;
    for (var j = i; j < s.length; j++) {
      if (s[j] === '(') depth++;
      else if (s[j] === ')') { depth--; if (depth === 0) return j; }
    }
    return -1;
  }
  // True when the whole string is one wrapped pair of parens.
  function isWrapped(s) {
    return s.length >= 2 && s[0] === '(' && matchParen(s, 0) === s.length - 1;
  }
  function stripOuterParens(s) {
    while (isWrapped(s)) s = s.slice(1, -1).trim();
    return s;
  }
  function isDigit(ch) { return ch >= '0' && ch <= '9'; }
  function isSymChar(ch) {
    return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') ||
      isDigit(ch) || ch === '²' || ch === '³' || ch === '¹' || ch === '⁴' ||
      ch === "'" || ch === '′' || ch === '.' || ch === ',';
  }

  // Symbol replacements on a plain-text run (no parens, no √, no ^,
  // no '/'). Longest patterns first so 'As,req' wins over 'As'.
  // Single letters (d, b, h, M, V, K, z) are left as-is.
  function renderSymbols(t) {
    var out = esc(t);
    out = out.replace(/(\d)As'/g, '$1A<sub>s</sub>′');
    out = out.replace(/\b100As\b/g, '100A<sub>s</sub>');
    out = out.replace(/\bAs,req\b/g, 'A<sub>s,req</sub>');
    out = out.replace(/\bAs,prov\b/g, 'A<sub>s,prov</sub>');
    out = out.replace(/\bAsv\b/g, 'A<sub>sv</sub>');
    out = out.replace(/\bAs'/g, 'A<sub>s</sub>′');
    out = out.replace(/\bAs′/g, 'A<sub>s</sub>′');
    out = out.replace(/\bAs\b/g, 'A<sub>s</sub>');
    out = out.replace(/\bfcu\b/g, 'f<sub>cu</sub>');
    out = out.replace(/\bfyv\b/g, 'f<sub>yv</sub>');
    out = out.replace(/\bfy\b/g, 'f<sub>y</sub>');
    out = out.replace(/\bvc\b/g, 'v<sub>c</sub>');
    out = out.replace(/\bfs\b/g, 'f<sub>s</sub>');
    out = out.replace(/\bMu\b/g, 'M<sub>u</sub>');
    out = out.replace(/\bVu\b/g, 'V<sub>u</sub>');
    out = out.replace(/\bMadd\b/g, 'M<sub>add</sub>');
    out = out.replace(/\bxe\b/g, 'x<sub>e</sub>');
    out = out.replace(/\ble\b/g, 'l<sub>e</sub>');
    out = out.replace(/\blo\b/g, 'l<sub>o</sub>');
    out = out.replace(/\bha\b/g, 'h<sub>a</sub>');
    out = out.replace(/\bAc\b/g, 'A<sub>c</sub>');
    out = out.replace(/\bAsc\b/g, 'A<sub>sc</sub>');
    out = out.replace(/K'/g, 'K′');
    out = out.replace(/d'/g, 'd′');
    out = out.replace(/²/g, '<sup>2</sup>');
    out = out.replace(/³/g, '<sup>3</sup>');
    out = out.replace(/⁴/g, '<sup>4</sup>');
    out = out.replace(/¹/g, '<sup>1</sup>');
    out = out.replace(/\*/g, '·');
    return out;
  }

  function frac(num, den) {
    return '<span class="a2s-frac"><span class="a2s-frac-num">' + num +
      '</span><span class="a2s-frac-den">' + den + '</span></span>';
  }

  // The factor immediately left of a '/' at index slash (product
  // operators ·/× extend it; +/−/=/≤/commas/parens stop it).
  function leftFactor(s, slash) {
    var i = slash - 1;
    while (i >= 0 && s[i] === ' ') i--;
    if (i < 0) return null;
    var end = i;
    if (s[i] === ')') {
      var open = -1;
      var depth = 0;
      for (var j = i; j >= 0; j--) {
        if (s[j] === ')') depth++;
        else if (s[j] === '(') { depth--; if (depth === 0) { open = j; break; } }
      }
      if (open === -1) return null;
      i = open - 1;
    } else {
      while (i >= 0 && isSymChar(s[i])) i--;
    }
    // Extend left across product operators (· × *) and the factor
    // before them.
    while (true) {
      var k = i;
      while (k >= 0 && s[k] === ' ') k--;
      if (k >= 0 && (s[k] === '·' || s[k] === '×' || s[k] === '*')) {
        i = k - 1;
        while (i >= 0 && s[i] === ' ') i--;
        if (i < 0) break;
        if (s[i] === ')') {
          var open2 = -1, depth2 = 0;
          for (var j2 = i; j2 >= 0; j2--) {
            if (s[j2] === ')') depth2++;
            else if (s[j2] === '(') { depth2--; if (depth2 === 0) { open2 = j2; break; } }
          }
          if (open2 === -1) break;
          i = open2 - 1;
        } else {
          while (i >= 0 && isSymChar(s[i])) i--;
        }
        continue;
      }
      break;
    }
    return { start: i + 1, end: end };
  }
  // The factor immediately right of a '/' at index slash.
  function rightFactor(s, slash) {
    var i = slash + 1;
    while (i < s.length && s[i] === ' ') i++;
    if (i >= s.length) return null;
    var start = i;
    if (s[i] === '(') {
      var close = matchParen(s, i);
      if (close === -1) return null;
      i = close + 1;
    } else {
      while (i < s.length && isSymChar(s[i])) i++;
    }
    while (true) {
      var k = i;
      while (k < s.length && s[k] === ' ') k++;
      if (k < s.length && (s[k] === '·' || s[k] === '×' || s[k] === '*')) {
        i = k + 1;
        while (i < s.length && s[i] === ' ') i++;
        if (i >= s.length) break;
        if (s[i] === '(') {
          var close2 = matchParen(s, i);
          if (close2 === -1) break;
          i = close2 + 1;
        } else {
          while (i < s.length && isSymChar(s[i])) i++;
        }
        continue;
      }
      break;
    }
    return { start: start, end: i - 1 };
  }
  // A bare prose word (letters only, 3+ long) — used by the
  // prose-division guard below.
  function isProseWord(t) { return /^[A-Za-z]{3,}$/.test(t); }

  // Render one expression (no '=' splitting — the caller keeps the
  // '= value' part separate). Recurses into parens, roots and
  // superscripts; fractions bind one factor each side.
  function renderExpr(s) {
    s = String(s == null ? '' : s).trim();
    if (!s) return '';
    // Fraction: the first '/' whose factors are symbolic. A '/'
    // between two bare prose words with more prose after it is
    // left as text ('service load / allowable bearing pressure').
    for (var p = 0; p < s.length; p++) {
      if (s[p] !== '/') continue;
      // Depth check: only a '/' at paren depth 0 divides here;
      // deeper ones are handled by recursing into the group.
      var depth = 0, topLevel = true;
      for (var q = 0; q < p; q++) {
        if (s[q] === '(') depth++;
        else if (s[q] === ')') depth--;
      }
      if (depth !== 0) { topLevel = false; }
      if (!topLevel) continue;
      var lf = leftFactor(s, p), rf = rightFactor(s, p);
      if (!lf || !rf) continue;
      var numRaw = s.slice(lf.start, lf.end + 1);
      var denRaw = s.slice(rf.start, rf.end + 1);
      var afterDen = s.slice(rf.end + 1);
      if (isProseWord(numRaw.trim()) && isProseWord(denRaw.trim()) &&
          /^\s+[A-Za-z]/.test(afterDen)) {
        continue; // prose division — leave this '/' as text
      }
      var num = renderExpr(stripOuterParens(numRaw.trim()));
      var den = renderExpr(stripOuterParens(denRaw.trim()));
      if (!num || !den) continue;
      var left = s.slice(0, lf.start), right = s.slice(rf.end + 1);
      // renderExpr trims its input, so the space that separated
      // the fraction from its neighbours is restored here (except
      // next to a bracket, comma or product sign, where no space
      // belongs).
      var leftOut = renderExpr(left);
      var rightOut = renderExpr(right);
      var gapL = (leftOut && !/[·×(]$/.test(leftOut.replace(/<[^>]*>/g, '').slice(-1))) ? ' ' : '';
      var gapR = (rightOut && !/^[·×),]/.test(rightOut.replace(/<[^>]*>/g, '').charAt(0))) ? ' ' : '';
      return leftOut + gapL + frac(num, den) + gapR + rightOut;
    }
    if (isWrapped(s)) return '(' + renderExpr(s.slice(1, -1)) + ')';
    var out = '', i = 0;
    while (i < s.length) {
      var ch = s[i];
      if (ch === '√') {
        if (s[i + 1] === '(') {
          var g = matchParen(s, i + 1);
          if (g === -1) { out += renderSymbols('√'); i++; continue; }
          out += '<span class="a2s-sqrt">√<span class="a2s-radicand">' +
            renderExpr(s.slice(i + 2, g)) + '</span></span>';
          i = g + 1;
        } else {
          var m = /^[A-Za-z][A-Za-z0-9]*/.exec(s.slice(i + 1));
          var id = m ? m[0] : '';
          if (!id) { out += renderSymbols('√'); i++; continue; }
          out += '√<span class="a2s-radicand">' + renderSymbols(id) + '</span>';
          i += 1 + id.length;
        }
      } else if (ch === '^') {
        if (s[i + 1] === '(') {
          var g2 = matchParen(s, i + 1);
          if (g2 === -1) { out += renderSymbols('^'); i++; continue; }
          out += '<sup>' + renderExpr(s.slice(i + 2, g2)) + '</sup>';
          i = g2 + 1;
        } else if (i + 1 < s.length) {
          out += '<sup>' + esc(s[i + 1]) + '</sup>';
          i += 2;
        } else { out += renderSymbols('^'); i++; }
      } else if (ch === '(') {
        var g3 = matchParen(s, i);
        if (g3 === -1) { out += renderSymbols('('); i++; continue; }
        out += '(' + renderExpr(s.slice(i + 1, g3)) + ')';
        i = g3 + 1;
      } else {
        var j = i;
        while (j < s.length && '√^('.indexOf(s[j]) === -1) j++;
        out += renderSymbols(s.slice(i, j));
        i = j;
      }
    }
    return out;
  }

  // renderFormula(str) — the public entry: a whole formula string
  // (with '=' / '≤' / ':' prose as written) to equation HTML.
  function renderFormula(str) {
    try {
      if (str == null) return '';
      var out = renderExpr(String(str));
      return out || esc(String(str));
    } catch (e) {
      return esc(String(str));
    }
  }

  return {
    renderFormula: renderFormula,
    renderExpr: renderExpr
  };
});
