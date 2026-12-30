# cadkit-wasm 0.5.8 (vendored)

In-browser DWG → DXF converter used by `js/dwg.js`. No build step, no
server: the page dynamically imports `cadkit_wasm.js` (plain ES module,
no bundler, no COOP/COEP headers) and it loads `cadkit_wasm_bg.wasm`
from this same directory.

- Source: npm package `cadkit-wasm@0.5.8`
  (https://github.com/TNYCL/cadkit, `crates/cadkit-wasm`)
- License: **MIT OR Apache-2.0** (dual) — see `LICENSE-MIT`,
  `LICENSE-APACHE`, and `NOTICE` in this directory.
- Files: `cadkit_wasm.js` (65,705 B) + `cadkit_wasm_bg.wasm`
  (2,686,432 B). They must stay side by side — the loader resolves
  the wasm as `new URL('cadkit_wasm_bg.wasm', import.meta.url)`.

Do not replace this with dwgdxf: its live conversion was blocked by an
execution-risk check and remains unverified.
