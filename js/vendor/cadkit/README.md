# cadkit-wasm 0.5.8 (vendored loader; wasm from the CDN)

In-browser DWG → DXF converter used by `js/dwg.js`. No build step, no
server: the page dynamically imports `cadkit_wasm.js` (plain ES module,
no bundler, no COOP/COEP headers) and initialises it with the wasm
binary from the jsDelivr npm CDN —
`https://cdn.jsdelivr.net/npm/cadkit-wasm@0.5.8/web/cadkit_wasm_bg.wasm`
(2,686,432 B, SHA-256 pinned in `test/dwg-smoke.mjs`).

Why the CDN: the 2.7 MB wasm binary cannot be pushed to the repo — the
repo tooling rejects non-UTF-8 files and there are no git credentials
on the build VM — so the binary is not in the repo and the site must
not depend on the local copy. The local `cadkit_wasm_bg.wasm` in this
directory is kept only as a reference copy of the same binary (the
smoke test hash-checks it against the CDN copy); the page never loads
it. If the CDN cannot be reached, the page shows a clear message
(check the connection, or upload a DXF instead).

- Source: npm package `cadkit-wasm@0.5.8`
  (https://github.com/TNYCL/cadkit, `crates/cadkit-wasm`)
- License: **MIT OR Apache-2.0** (dual) — see `LICENSE-MIT`,
  `LICENSE-APACHE`, and `NOTICE` in this directory.
- Files: `cadkit_wasm.js` (65,705 B) + `cadkit_wasm_bg.wasm`
  (2,686,432 B, reference copy only — see above).

Do not replace this with dwgdxf: its live conversion was blocked by an
execution-risk check and remains unverified.
