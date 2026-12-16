# Implementation report (summary) — MUSE-06 Asset Browser

Archive summary prepared 2026-12-16 (MUSE-ARCHIVE-01). This file only summarises
and points to the existing reports; it does not replace them.

- `README.md` — purpose, current state (no real FEZ assets imported, five
  CANDIDATE seeds), Windows setup/run instructions, M009 file-feeding workflow,
  the four hard rules (separate original/derivative SHA; pairing status with
  name-similarity capped at CANDIDATE; version history on re-import instead of
  silent overwrite; real localStorage + IndexedDB persistence), feature list,
  manifest format, storage/backup, known limitations, project structure.
- `TEST-REPORT.md` — dated 2026-12-16 test report: Vitest results and coverage,
  production build, headless-browser verification (including real-reload
  persistence and the 19-item autotest), screenshot/video inventory, statement
  that no real FEZ assets were imported, and unverified identity/pairing list.
- `verify-results.json` — machine-readable output recorded from a prior
  `scripts/verify.mjs` run.
- `docs/ARCHITECTURE.md` — module layout and data flow (archive addition).
- `docs/EVIDENCE.md` — evidence separated into implemented / unit-tested /
  browser-tested / manually verified / not tested / known limitations, plus the
  NOT UPLOADED binary inventory (archive addition).
- `docs/TEST-RESULTS-ARCHIVE.md` — exact commands rerun on 2026-12-16 for this
  archive, with exit codes and counts (archive addition).
- `docs/LIMITATIONS-AND-UNTESTED.md`, `docs/ATTRIBUTION.md` — limitations and
  dependency/licence attribution (archive additions).
