# Test results — archive rerun, 2026-12-16 (HKT)

Rerun in the source directory for MUSE-ARCHIVE-01 local archive preparation.
No code or tests were changed for this archive. Browser verification was not
rerun (not required); prior browser evidence is recorded in `docs/EVIDENCE.md`
as dated prior delivery evidence.

## Unit tests

Command: `npm test` (runs `vitest run`, Vitest v2.1.9)

Exit code: 0

```
 ✓ tests/dds-sha-adapters.test.ts (16 tests)
 ✓ tests/catalog.test.ts (25 tests)

 Test Files  2 passed (2)
      Tests  41 passed (41)
```

Result: **41 passed, 0 failed** (2 test files).

## Production build

Command: `npm run build` (runs `tsc --noEmit && vite build`, Vite v6.4.6)

Exit code: 0

- 18 modules transformed; built successfully.
- `dist/index.html` 8.93 kB (gzip 3.01 kB);
  `dist/assets/index-*.css` 7.35 kB (gzip 2.21 kB);
  `dist/assets/GLTFExporter-*.js` 35.25 kB (gzip 10.50 kB);
  `dist/assets/index-*.js` 679.07 kB (gzip 181.27 kB).
- Warnings (pre-existing, non-failing): `src/dds.ts` is both dynamically and
  statically imported by `src/main.ts`; a chunk exceeds 500 kB after
  minification. `dist/` is build output and is excluded from the archive push
  via `.gitignore`.

## Secret / proprietary-file scan (archive preparation)

- Grep for API keys, tokens, passwords, private keys, and common credential
  patterns across the source tree (excluding `node_modules/`, `dist/`,
  `package-lock.json`, and binary screenshot/video files): **no credential hits**
  (the only match on re-scan is this descriptive sentence itself — a false positive).
- Scan for proprietary/raw FEZ container files (`.pak`, `.exe`, `.dll`, `.mdl`,
  `.tex`, `.ans`, `.bsd`) outside `node_modules/`/`dist/`: **none found**.
  (Those extensions appear only as text in source/docs describing rejection.)
