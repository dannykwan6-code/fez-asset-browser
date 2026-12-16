# Changelog

## Unreleased — P1 security & trust-boundary repair (2026-12-16)

- **P1-A trust boundary:** external catalog/manifest data can no longer create
  human-confirmed states. `identityStatus: CONFIRMED` / `pairingStatus: VERIFIED`
  claims in an imported file are downgraded to CANDIDATE with a surfaced warning;
  they are retained only when they match an existing locally-confirmed entry
  (same id, no identity conflict, same paired texture for VERIFIED). Import
  never lowers a local human confirmation. Documented limitation: importing an
  export into a fresh empty catalog cannot retain CONFIRMED/VERIFIED (a marker
  inside the JSON would be forgeable) — a human must re-confirm.
- **P1-B XSS:** all externally-controlled strings rendered into HTML
  (id, name, source, filename, format, dxtFormat, tags, version metadata,
  select options, comparison/autotest text) are escaped via the new
  `src/html.ts` builders, in text and attribute context.
- Adjacent hardening on the same boundary: external version `blobKey` values
  are regenerated (cannot point at another entry's IndexedDB blob),
  `currentVersion`/version numerics are clamped to valid values, persisted
  localStorage catalogs are validated on load (enums default safely; the
  local CONFIRMED/VERIFIED record and `hasFile` are preserved), and CSV export
  neutralises spreadsheet formula injection.
- Tests: +22 unit tests (`tests/trust-boundary.test.ts`,
  `tests/html-escape.test.ts`), new browser regression
  `scripts/verify-security.mjs` (`npm run verify:security`), autotest extended
  with forged-status and XSS-payload checks. Pending independent review; the
  P1 items are not declared formally closed.

- Round 2 (director REQUEST CHANGES, PR #1 review 7761607418): VERIFIED
  retention in `mergeCatalog()` is now gated on no identity conflict as well
  as the same paired texture; a conflicting incoming record no longer falls
  back to the local paired texture or inherits local file attachment,
  versions, or hashes. +4 unit tests (67/67), browser verify-security 13/13
  and verify 27/27 rerun. Still pending independent re-review.

## 0.1.0 — 2026-12-16 (initial public archive)

- Initial archive entry for MUSE-06 Asset Browser (`fez-asset-browser`), version 0.1.0 as declared in `package.json`.
- Archive preparation only (MUSE-ARCHIVE-01): added archive documentation under `docs/`, `.gitignore`, and an archive section in `README.md`. No tool features, code, or tests were changed.
- The commit SHA cannot be recorded inside its own commit; it will be recorded in the separate publication report.
