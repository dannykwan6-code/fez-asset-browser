# Architecture — MUSE-06 Asset Browser

Independent TypeScript + Three.js + Vite single-page tool (dev port 5178, preview port 4178). It does not modify the FEZ Reborn main game or the M009/M010 / MUSE-04/05/07 tools, and shares no mutable code with them (per `README.md`).

## Layout (actual source tree, 2026-12-16)

```
index.html                  Page shell / UI markup
src/main.ts                 UI wiring, import pipeline, autotest (?autotest=1)
src/types.ts                Data model: AssetEntry, AssetVersion, IdentityStatus
                            (UNKNOWN/CANDIDATE/CONFIRMED), PairingStatus
                            (VERIFIED/CANDIDATE/UNKNOWN), catalog/manifest types
src/html.ts                 Escaped HTML builders for every innerHTML sink
                            (P1-B: external strings escaped in text + attribute context)
src/catalog.ts              Pure logic: seed candidates, search/filter, pairing
                            suggestion (name similarity caps at CANDIDATE),
                            version append/select, JSON export/import + merge,
                            manifest validation, CSV export
src/adapters.ts             AssetAdapter interface; GlbImageAdapter (GLB/glTF +
                            PNG/JPG/WebP/DDS) and FezM009Adapter (manifest-driven
                            extension point; rejects raw .pak/.mdl/.tex/.ans/.bsd)
src/dds.ts                  DDS header parsing + DXT1/DXT3/DXT5 (BC1/BC2/BC3)
                            decoding for preview; synthetic DDS builder for tests
src/sha.ts                  SHA-256 hex via WebCrypto
src/storage.ts              localStorage catalog metadata
                            (key fez-asset-browser-catalog-v1) +
                            IndexedDB blobs (db fez-asset-browser, store blobs)
src/samples.ts              Procedural sample models/textures, labelled
                            SAMPLE_NOT_FEZ (not FEZ assets)
src/viewer.ts               Three.js viewer: orbit, view presets, wireframe,
                            comparison dual view + camera sync, paired-texture apply
src/style.css               UI styling
tests/catalog.test.ts       Vitest: catalog/pairing/version/manifest/CSV logic
tests/trust-boundary.test.ts Vitest: P1-A forged CONFIRMED/VERIFIED, local retention
tests/html-escape.test.ts   Vitest: P1-B payload escaping for all HTML builders
tests/dds-sha-adapters.test.ts  Vitest: DDS, SHA-256 vectors, adapter classification
scripts/verify-security.mjs P1 browser regression: forged status + XSS payload
                            import, search/select, local-confirmation retention (port 4179)
scripts/verify.mjs          Headless-browser verification (screenshots, real
                            reload persistence, autotest) against production build
scripts/record-demo.mjs     Demo-video recording script
docs/catalog.schema.json    JSON Schema for catalog / M009 manifest format
verify-results.json         Recorded output of a prior verify.mjs run
```

## Data flow

1. Import (drag-drop or file picker) classifies the file via an `AssetAdapter`;
   raw FEZ containers are rejected with an explanation. SHA-256 is computed
   in-browser (WebCrypto) and recorded as the *derivative* hash, kept in a
   separate field from the *original* hash (`originalSha256` vs
   `derivativeSha256`); unknown values stay `null` / UNKNOWN, never invented.
2. Catalog mutations go through pure functions in `src/catalog.ts`; re-importing
   different content under the same entry appends a new version (old versions
   retained with hash/size/time), identical content is de-duplicated.
3. Metadata persists to `localStorage`; imported file blobs persist per-version
   in IndexedDB. Both are bound to browser + profile + origin.
4. Export produces catalog JSON (metadata only, no file bodies) and CSV;
   re-import merges without duplicating entries or dropping local versions.
5. Rendering is Three.js (`src/viewer.ts`); paired textures are applied to all
   materials as a recognition aid, not a restoration of original material assignment.
