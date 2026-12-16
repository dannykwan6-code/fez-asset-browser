# Evidence — MUSE-06 Asset Browser

Prepared 2026-12-16 for MUSE-ARCHIVE-01. Today's rerun results are labelled as
such; earlier results are dated prior delivery evidence, not re-observed today.
Browser rerun was not required for this archive and was not performed.

## Implemented

Per `README.md` and the source tree: catalog browsing (character/weapon/texture/
favourites), Three.js 3D preview with view presets and wireframe, texture
browser with DDS DXT1/DXT3/DXT5 decoding, search/filter/tags/favourites, JSON +
CSV export and JSON/manifest re-import with merge, comparison mode (dual 3D
views, camera sync, comparison table), drag-drop/file-picker import of
GLB/glTF/PNG/JPG/WebP/DDS/manifest JSON with in-browser SHA-256, `AssetAdapter`
interface (`GlbImageAdapter`, `FezM009Adapter`), and the four hard rules:
separate original vs derivative SHA fields; pairing status
VERIFIED/CANDIDATE/UNKNOWN with name similarity capped at CANDIDATE; version
history on re-import (identical content de-duplicated); localStorage +
IndexedDB persistence. Five CANDIDATE seed entries; procedural SAMPLE_NOT_FEZ
samples; raw FEZ containers rejected.

## Unit-tested

Rerun today, 2026-12-16 (HKT), for this archive:

- `npm test` (Vitest `vitest run`, v2.1.9) — exit code 0;
  test files 2 passed (2); tests **41 passed (41)**
  (`tests/catalog.test.ts` 25, `tests/dds-sha-adapters.test.ts` 16).
- `npm run build` (`tsc --noEmit && vite build`, Vite 6.4.6) — exit code 0;
  18 modules transformed; main chunk 679.07 kB (gzip 181.27 kB) with the
  pre-existing chunk-size warning. See `docs/TEST-RESULTS-ARCHIVE.md`.

Coverage areas are listed in `TEST-REPORT.md` (pairing negative control,
versioning, manifest validation boundaries, DDS decoding, SHA-256 vectors,
adapter rejection of raw containers, etc.).

## Browser-tested

Prior delivery evidence dated 2026-12-16 (from `TEST-REPORT.md` /
`verify-results.json`; **not rerun for this archive**): headless Chromium
(Playwright, SwiftShader) against the production build — **24/24 checks passed,
zero console/page errors**, including a real `page.reload()` persistence check
(favourite + tag survived) and a 19-item in-page autotest (generated GLB/PNG/DDS
import, SHA separation, CANDIDATE pairing, versioning, export→clear→re-import,
raw `.pak` rejection, CSV columns). Six screenshots and a 30.2 s demo video were
produced; they are binary evidence and are NOT UPLOADED (inventory below).

## Manually verified

Prior delivery evidence dated 2026-12-16 (from `TEST-REPORT.md`): screenshots
were visually inspected (this caught and led to fixes for a CSS `hidden`
override, paired-texture blackening, and inspector field overlap), and the demo
video was frame-extracted and visually confirmed non-blank. No manual
verification was performed for this archive beyond reading the existing reports.

## Not tested

- User's Windows/Dell machine: not verified (FPS/feel unmeasured).
- Real M009-decoded FEZ files/manifests: none available; untested.
- Very large assets, IndexedDB quota exhaustion, non-Chromium browsers,
  long-term storage durability: unconfirmed, no evidence recorded.

## Known limitations

See `docs/LIMITATIONS-AND-UNTESTED.md`. In short: no real FEZ assets imported,
zero VERIFIED pairings / CONFIRMED identities, `.gltf` external resources
unsupported, DDS preview limited to DXT1/3/5, paired-texture preview is a
recognition aid only, persistence bound to browser/profile/origin, no cloud sync.

## P1 security repair evidence (2026-12-16, this change)

### Implemented

- P1-A: `normalizeEntry` (external trust) downgrades CONFIRMED→CANDIDATE and
  VERIFIED→CANDIDATE with warnings; `mergeCatalog` caps incoming claims as
  defense in depth and restores CONFIRMED/VERIFIED only from a matching
  existing local record (identity conflict or different paired texture blocks
  transfer); import warnings are surfaced in the UI status message.
  `loadCatalog` validates the persisted catalog (`trust:'local'` preserves the
  human record + `hasFile`, invalid enums default safely).
- P1-B: new `src/html.ts` escaped builders used by every `innerHTML` sink in
  `src/main.ts` (catalog cards incl. `data-id`, badges incl. format/dxtFormat,
  inspector meta, pairing/compare/source `<option>`s, tag chips, version rows,
  comparison table, autotest list). Remaining interpolations are numeric or
  internal enums, also escaped where they reach attributes.
- Adjacent: external `blobKey` regeneration, `currentVersion`/version numeric
  clamping, CSV formula-injection guard.

### Unit-tested (rerun for this change, 2026-12-16 HKT)

- Fail-before: new regression tests against the old code — 10 failed / 43 passed.
- `npm test` after the fix — exit 0, **63 passed (63)**, 4 files
  (41 pre-existing + 22 new: trust-boundary 14, html-escape 8). One pre-existing
  test was updated to the strengthened semantics (file alone downgrades
  VERIFIED; merge into the locally-verified catalog retains it).

### Browser-tested (rerun for this change, headless Chromium, production build)

- `npm run build` — exit 0.
- `node scripts/verify-security.mjs` (own preview port 4179) — **13/13 passed**:
  forged CONFIRMED/VERIFIED downgraded with warning; payload id/name/source/
  format/dxtFormat/tags created no element, no `on*` attribute, no execution;
  payload shown as literal text; search + click-selection work for the payload
  entry and for a normal candidate; locally CONFIRMED entry survives re-import;
  zero console/page errors.
- `node scripts/verify.mjs` (existing suite incl. extended autotest) —
  **27/27 passed**, zero console/page errors, incl. real reload persistence,
  forged-status downgrade, XSS-payload-as-text, same-catalog VERIFIED
  retention, and wipe→re-import VERIFIED→CANDIDATE downgrade.

### Manually verified

- None for this change (no human/browser-manual check performed).

### Not tested

- User's Windows/Dell machine; real M009 manifests/assets (none available);
  non-Chromium browsers. Payload coverage is representative (attribute
  breakout, tag, script, svg/iframe, event-handler), not an exhaustive
  XSS corpus.

### Limitations

- Fresh-empty-catalog import cannot retain CONFIRMED/VERIFIED (see
  `docs/LIMITATIONS-AND-UNTESTED.md`); human re-confirmation is required.
- Template HTML with systematic escaping is used instead of a full DOM-API
  rewrite, to avoid UI refactor; every interpolation is escaped and pinned
  by `tests/html-escape.test.ts`.

### Round 2 — director REQUEST CHANGES fix (2026-12-16, PR #1 review 7761607418)

- Implemented: `mergeCatalog()` VERIFIED retention is now gated on
  `!identityConflict` as well as the same paired texture. Adjacent-branch
  audit: the keep-local-pairing branch is gated the same way, the
  paired-texture fallback to the local texture no longer applies on identity
  conflict, and a conflicting incoming record no longer inherits local
  `hasFile`, versions, `currentVersion`, original/derivative hashes, or
  attached-file source provenance.
- Unit-tested (this round): fail-before — the 3 new conflict regression
  tests (conflicting originalSha256 + omitted pairedTextureId; conflicting
  name + same id/texture; conflicting sample + same id/texture) failed on
  the PR head code, **3 failed / 63 passed**, each retaining VERIFIED.
  After the fix `npm test` — exit 0, **67 passed (67)**, 4 files
  (63 prior + 4 new, incl. no-inheritance of local file/versions/hashes).
  Negative controls retained: no-conflict same-texture VERIFIED/CONFIRMED
  still preserved; normal candidate import unchanged.
- Browser-tested (this round, headless Chromium, production build):
  `npm run build` exit 0; `node scripts/verify-security.mjs` **13/13**;
  `node scripts/verify.mjs` **27/27**, zero console/page errors.
- Manually verified: none. UI **NOT TESTED MANUALLY**.
- Not tested: user's Windows/Dell machine; real M009 manifests/assets;
  non-Chromium browsers. Director source review found no obvious unescaped
  `innerHTML` sink (P1-B); payload coverage remains representative, not
  exhaustive.
- Limitations: `localStorage` is a same-origin trust store, not
  cryptographic proof against same-origin script execution or manual
  storage tampering; the boundary is against imported-manifest claims, not
  a compromised origin/profile. Fresh-empty-catalog limitation unchanged.

## NOT UPLOADED binary inventory

The following binary files exist in the local source directory but are excluded
from the archive push (excluding `node_modules/` and `dist/`, which are also
excluded). **NOT UPLOADED does not mean verified** — listing a file here records
its existence, size, and hash only; it is not evidence that its contents were
re-checked for this archive.

| Relative path | Size (bytes) | SHA-256 |
|---|---:|---|
| `screenshots/01-main-candidate-awaiting-file.png` | 302481 | `e5cd690e706a4915411c0326fcfd862e8733b1e6bcf9e7255b99025e6bc485c0` |
| `screenshots/02-sample-weapon-paired-texture.png` | 314181 | `fbe4f1c2b56e4b1d869c5595df62bda082428a041500e382f475bacb22d2c3b3` |
| `screenshots/03-texture-browser.png` | 396792 | `b6ffb351b2141887c7f6b6687be016a753e114e68ce6ce0953225c1f881e5fdc` |
| `screenshots/04-comparison-mode.png` | 372431 | `942d94f04d9e2601b6e932ffebdb5d17f6465caa62bb78374a8b9b2dc2d0b190` |
| `screenshots/05-search-candidate-inspector.png` | 233198 | `de97d97f6e62b5386a3c829c50f28036f7962b951b0ff3f143ed94938c8974c0` |
| `screenshots/06-autotest-results.png` | 423907 | `5bf108013b0b50d3fa76bfb6b45dbf21778d7d2f29e62d57427edc1c5fdbfee2` |
| `videos/fez-asset-browser-demo.mp4` | 1695545 | `69c18051566219824611dfb690775abc18f19c194bd118cfc4aabb807c1369e9` |
| `videos/raw/page@3c867f9fb246a903697dee8cf86352e3.webm` | 8763392 | `dca147c08f02102691b49cbe22f012b451bcb16901c2ad97fca27365d8d79ba7` |

Total: 8 binary files NOT UPLOADED.
