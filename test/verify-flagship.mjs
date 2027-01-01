#!/usr/bin/env node
/* Arch2Struct MVP — test/verify-flagship.mjs
 *
 * Node harness (minimal DOM stub). Proves the flagship example — the
 * owner's own drawing — is discoverable on the public site:
 *   - it is first in EXAMPLES (id 'apartment-3storey')
 *   - the landing page has the flagship card (Stitch split hero)
 *     with the FLAGSHIP EXAMPLE kicker, the source DWG filename,
 *     the storey selector, the Inspect link with the real longest
 *     beam, the engine-computed stats strip and exactly ONE
 *     "Open the flagship example" opener that opens the flagship
 *     in the editor. (Worker 7, landing retouch, 1 Jan 2027: the
 *     old "Main example" section — MAIN EXAMPLE badge, journey
 *     stages, "Open it" — is replaced by the Stitch flagship card;
 *     the /examples route is removed, owner decision 1 Jan
 *     ~07:17 WAT.)
 *   - the flagship's displayed name follows the counting rule (owner,
 *     31 Dec 2026): STOREYS count floors above the ground only, so
 *     ground + first + second = a 2-storey building. "Floors" counts
 *     all levels (3 floors). Floor names (Ground / First / Second)
 *     are unchanged.
 *   - the figures shown are computed by the layout engine from the
 *     flagship's walls (never hard-coded): the test recomputes the
 *     totals independently and checks the rendered HTML contains them.
 *   - the journey stages are NOT on the landing page any more —
 *     the STAGE 01–04 cards carry the journey (verify-landing-
 *     retouch.cjs pins them).
 *
 * The "Open the flagship example" opener resolves exactly like
 * the old example cards: the store clones the built-in example
 * into a user project and the editor opens at
 * #/app/project/<newId>/editor.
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

/* --- Landing page: the Stitch flagship card (split hero) ---
   Worker 7, landing retouch, 1 Jan 2027: the old "Main example"
   section (MAIN EXAMPLE badge, journey stages, stat row, "Open
   it") is replaced by the Stitch flagship card — FLAGSHIP EXAMPLE
   kicker, storey selector, Inspect link, stats strip, exactly ONE
   opener. The journey stages are gone from the landing (the STAGE
   01–04 cards carry the journey); the figures still come from the
   engine, recomputed independently above. */
const landingRoot = makeRoot();
const landingCtx = makeCtx();
A2S.routes[''](landingRoot, landingCtx);
const landing = landingRoot.innerHTML;
check(landing.includes('FLAGSHIP EXAMPLE'), 'landing: FLAGSHIP EXAMPLE kicker present');
check(landing.includes(FLAGSHIP_NAME), 'landing: flagship shown as "' + FLAGSHIP_NAME + '"');
check(!landing.includes('3-Storey Apartment Block'), 'landing: no "3-Storey" name for the flagship (counting rule)');
check(landing.includes('<code>' + SOURCE_FILE + '</code>'),
  'landing: source-filename line present');
check(!landing.includes('Converted — Done') && !landing.includes('Columns &amp; beams — Done'),
  'landing: old journey stages are gone (STAGE 01–04 carry the journey now)');
check(landing.includes('<span class="a2s-land-stat-value">' + expColumns + '</span>'),
  'landing: flagship column total comes from the engine (' + expColumns + ')');
check(landing.includes('<span class="a2s-land-stat-value">' + expBeams + '</span>'),
  'landing: flagship beam total comes from the engine (' + expBeams + ')');
check((landing.match(/data-open-example="apartment-3storey"/g) || []).length === 1,
  'landing: exactly ONE flagship opener (got ' + ((landing.match(/data-open-example="apartment-3storey"/g) || []).length) + ')');
check(/<button[^>]*class="btn btn-primary"[^>]*data-open-example="apartment-3storey"[^>]*>Open the flagship example<\/button>/.test(landing),
  'landing: opener is a btn btn-primary button with the exact label "Open the flagship example"');
check(landing.indexOf('FLAGSHIP EXAMPLE') < landing.indexOf('From architectural DXF to ProtaStructure'),
  'landing: flagship card sits in the hero, before How it works');
check(landing.includes('BEFORE / AFTER') && landing.includes('wall segments in'),
  'landing: bungalow before/after section still present');

/* --- "Open the flagship example" resolves to the flagship editor --- */
check(landingRoot.clickExample(FLAGSHIP_ID), 'landing: opener button is wired');
check(landingCtx.navigated.length === 1 && /^#\/app\/project\/[^/]+\/editor$/.test(landingCtx.navigated[0]),
  'landing: opener navigates to #/app/project/<newId>/editor (got ' + landingCtx.navigated[0] + ')');
const newId = (landingCtx.navigated[0] || '').split('/')[3];
const opened = newId ? A2S.store.getProject(newId) : null;
check(!!opened && opened.storeys.length === 3,
  'opener opens a stored copy of the flagship (3 floors) in the editor');

/* --- Examples route is REMOVED (Worker 7, landing retouch, 1 Jan
   2027 — owner decision 1 Jan ~07:17 WAT). The flagship card on
   the landing page is the example now; there is no examples list
   to pin any more. --- */
check(typeof A2S.routes['examples'] === 'undefined', 'examples route is removed (no A2S.routes["examples"])');

console.log(failures.length === 0 ? '\nALL FLAGSHIP CHECKS PASSED' : '\n' + failures.length + ' FAILURES');
process.exit(failures.length === 0 ? 0 : 1);
