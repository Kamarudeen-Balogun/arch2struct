#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-flagship.mjs
 *
 * Node harness (minimal DOM stub). Proves the flagship example — the
 * owner's own drawing — is discoverable on the public site:
 *   - it is first in EXAMPLES (id 'apartment-3storey')
 *   - the landing page has a featured "Main example" section with the
 *     MAIN EXAMPLE badge, the source DWG filename, the journey stages
 *     and an "Open it" button that opens the flagship in the editor
 *   - the Examples page flagship card carries the same badge + source
 *     filename, and no other card does
 *   - the flagship's displayed name follows the counting rule (owner,
 *     31 Dec 2026): STOREYS count floors above the ground only, so
 *     ground + first + second = a 2-storey building. "Floors" counts
 *     all levels (3 floors). Floor names (Ground / First / Second)
 *     are unchanged.
 *   - the figures shown are computed by the layout engine from the
 *     flagship's walls (never hard-coded): the test recomputes the
 *     totals independently and checks the rendered HTML contains them.
 *   - the Design & analysis stage is "Done" — the analysis engine
 *     is live (Phases A–H), so it must render as done with an
 *     accurate note, never as "Coming next".
 *
 * The "Open it" button resolves exactly like the example cards: the
 * store clones the built-in example into a user project and the editor
 * opens at #/app/project/<newId>/editor.
 *
 * How to run:
 *   node test/verify-flagship.mjs
 * (run from ~/workspace/arch2struct/mvp — paths below are relative to
 * this file, so it also works from anywhere.)
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

globalThis.window = globalThis;
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};

const engine = require(join(ROOT, 'js', 'engine.js'));
const data = require(join(ROOT, 'js', 'data.js'));
require(join(ROOT, 'js', 'store.js'));
require(join(ROOT, 'js', 'views-public.js'));

const A2S = globalThis.A2S;
const failures = [];

function check(cond, msg) {
  if (cond) {
    console.log('  PASS  ' + msg);
  } else {
    console.log('  FAIL  ' + msg);
    failures.push(msg);
  }
}

/* Minimal root element: innerHTML storage plus a querySelectorAll that
   finds the [data-open-example] buttons in the rendered HTML and hands
   back fake buttons whose click() fires the registered handler. */
function makeRoot() {
  let html = '';
  const handlers = {};
  return {
    set innerHTML(v) { html = String(v); },
    get innerHTML() { return html; },
    querySelectorAll(sel) {
      if (sel !== '[data-open-example]') return [];
      const ids = [...html.matchAll(/data-open-example="([^"]+)"/g)].map((m) => m[1]);
      return ids.map((id) => ({
        getAttribute: (n) => (n === 'data-open-example' ? id : null),
        addEventListener: (ev, fn) => { handlers[id] = fn; },
        click: () => { if (handlers[id]) handlers[id](); }
      }));
    },
    clickExample(id) {
      const btn = this.querySelectorAll('[data-open-example]')
        .find((b) => b.getAttribute('data-open-example') === id);
      if (btn) btn.click();
      return !!btn;
    }
  };
}

function makeCtx() {
  const ctx = { store: A2S.store, navigated: [], toasted: [] };
  ctx.navigate = (url) => { ctx.navigated.push(url); };
  ctx.toast = (msg) => { ctx.toasted.push(msg); };
  return ctx;
}

const FLAGSHIP_ID = 'apartment-3storey';
const FLAGSHIP_NAME = '2-Storey Apartment Block with Ground-Floor Parking';
const SOURCE_FILE = 'Complete_2_Storey_CAD_FILE_11_7gl2.dwg';

/* --- Flagship is first in the data --- */
const examples = data.EXAMPLES || A2S.data.EXAMPLES;
check(Array.isArray(examples) && examples.length > 0, 'EXAMPLES loads');
check(examples[0].id === FLAGSHIP_ID, 'flagship is first in EXAMPLES (id apartment-3storey)');
const flagship = examples[0];
check(flagship.storeys.length === 3, 'flagship has 3 floors (ground, first, second)');
check(flagship.storeys.map((s) => s.name).join('|') === 'Ground floor|First floor|Second floor',
  'flagship floor names are Ground / First / Second (unchanged)');

/* --- Engine-computed totals, recomputed independently --- */
const prefs = data.defaultPrefs();
let expColumns = 0, expBeams = 0, expLongest = 0;
flagship.storeys.forEach((floor) => {
  const r = engine.generateLayout(floor, prefs);
  expColumns += r.columns.length;
  expBeams += r.beams.length;
  if (r.stats.longestSpan > expLongest) expLongest = r.stats.longestSpan;
});
console.log('  (engine totals for flagship: ' + expColumns + ' columns, ' + expBeams + ' beams, longest ' + expLongest.toFixed(2) + ' m)');

/* --- Landing page --- */
const landingRoot = makeRoot();
const landingCtx = makeCtx();
A2S.routes[''](landingRoot, landingCtx);
const landing = landingRoot.innerHTML;
check(landing.includes('MAIN EXAMPLE'), 'landing: MAIN EXAMPLE badge present');
check(landing.includes(FLAGSHIP_NAME), 'landing: flagship shown as "' + FLAGSHIP_NAME + '"');
check(!landing.includes('3-Storey Apartment Block'), 'landing: no "3-Storey" name for the flagship (counting rule)');
check(landing.includes('From your drawing: <code>' + SOURCE_FILE + '</code>'),
  'landing: source-filename line present');
check(landing.includes('Converted — Done'), 'landing: journey stage Converted is Done');
check(landing.includes('Cleaned — Done'), 'landing: journey stage Cleaned is Done');
check(landing.includes('Columns &amp; beams — Done'), 'landing: journey stage Columns & beams is Done');
check(landing.includes('Design &amp; analysis — Done'),
  'landing: journey stage Design & analysis is Done (analysis is live)');
check(!landing.includes('Design &amp; analysis — Coming next'), 'landing: Design & analysis is never shown as Coming next');
check(landing.includes('<span class="stat-value">' + expColumns + '</span>'),
  'landing: flagship column total comes from the engine (' + expColumns + ')');
check(landing.includes('<span class="stat-value">' + expBeams + '</span>'),
  'landing: flagship beam total comes from the engine (' + expBeams + ')');
check(landing.includes('data-open-example="' + FLAGSHIP_ID + '"'),
  'landing: "Open it" button targets the flagship');
check(/<button[^>]*class="btn btn-primary"[^>]*data-open-example="apartment-3storey"[^>]*>Open it<\/button>/.test(landing),
  'landing: "Open it" is a btn btn-primary button (44px min-height per css) with the exact label');
check(landing.indexOf('MAIN EXAMPLE') < landing.indexOf('How it works'),
  'landing: Main example section sits near the hero, before How it works');
check(landing.includes('Before / after — 3-Bedroom Bungalow'),
  'landing: bungalow before/after section still present');

/* --- "Open it" resolves to the flagship editor --- */
check(landingRoot.clickExample(FLAGSHIP_ID), 'landing: "Open it" button is wired');
check(landingCtx.navigated.length === 1 && /^#\/app\/project\/[^/]+\/editor$/.test(landingCtx.navigated[0]),
  'landing: "Open it" navigates to #/app/project/<newId>/editor (got ' + landingCtx.navigated[0] + ')');
const newId = (landingCtx.navigated[0] || '').split('/')[3];
const opened = newId ? A2S.store.getProject(newId) : null;
check(!!opened && opened.storeys.length === 3,
  '"Open it" opens a stored copy of the flagship (3 floors) in the editor');

/* --- Examples page --- */
const exRoot = makeRoot();
const exCtx = makeCtx();
A2S.routes['examples'](exRoot, exCtx);
const exHtml = exRoot.innerHTML;
const badgeCount = (exHtml.match(/MAIN EXAMPLE/g) || []).length;
check(badgeCount === 1, 'examples: exactly one MAIN EXAMPLE badge (got ' + badgeCount + ')');
check((exHtml.match(new RegExp(SOURCE_FILE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length === 1,
  'examples: source filename appears exactly once (on the flagship card)');
const firstCardEnd = exHtml.indexOf('</article>');
const firstCard = exHtml.slice(0, firstCardEnd);
check(firstCard.includes('MAIN EXAMPLE') && firstCard.includes(SOURCE_FILE),
  'examples: first card (flagship) carries the badge + source file');
check(firstCard.includes(FLAGSHIP_NAME), 'examples: flagship card shows the 2-storey name');
check(!firstCard.includes('3-Storey Apartment Block'), 'examples: flagship card has no "3-Storey" name');
check(exHtml.includes('led by the owner’s own 2-storey apartment block'),
  'examples: intro line uses the 2-storey name');
check(exHtml.indexOf('<article') < exHtml.indexOf('3-Bedroom Bungalow'),
  'examples: flagship card is still first');
const otherCards = exHtml.slice(firstCardEnd);
check(!otherCards.includes('MAIN EXAMPLE') && !otherCards.includes(SOURCE_FILE),
  'examples: no other card carries the badge or source file');
check(exRoot.clickExample(FLAGSHIP_ID), 'examples: flagship card button is wired');
check(exCtx.navigated.length === 1 && /^#\/app\/project\/[^/]+\/editor$/.test(exCtx.navigated[0]),
  'examples: flagship card opens the editor at #/app/project/<newId>/editor');

console.log(failures.length === 0 ? '\nALL FLAGSHIP CHECKS PASSED' : '\n' + failures.length + ' FAILURES');
process.exit(failures.length === 0 ? 0 : 1);
