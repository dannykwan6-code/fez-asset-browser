# Limitations and untested areas — MUSE-06 Asset Browser

Compiled 2026-12-16 from `README.md`, `TEST-REPORT.md`, and prior 2026-12-16
delivery evidence. Anything not established by those sources is labelled
unconfirmed; nothing here is invented.

## Known limitations (documented in README / TEST-REPORT)

- **No real FEZ assets have been imported.** The five candidates
  (`all11_m`, `m_face02_2H`, `m_gswd08`, `m_gswd09`, `m_gaxe44`) are CANDIDATE
  seed entries with UNKNOWN original/derivative SHA; 14 further M009 decoded
  MDL/TEX candidate pairings were expected from the user's computer /
  Antigravity and are not in this workspace. There are zero VERIFIED pairings
  and zero CONFIRMED identities; both can only be produced by explicit user action.
- The tool does not crack PAK files and rejects raw `.pak/.mdl/.tex/.ans/.bsd`
  imports; it only accepts already-decoded GLB/PNG/DDS plus an optional manifest.
- `.gltf` files referencing external `.bin`/texture files cannot be loaded
  together in the browser — use single-file `.glb`.
- DDS preview decoding supports DXT1/DXT3/DXT5 (base mip); other FourCC formats
  (e.g. ATI2/BC7) record metadata only and are explicitly shown as unsupported
  for preview.
- Paired-texture preview is applied to all materials (tint reset to white) as a
  recognition aid; it does not restore original material assignment.
- Persistence is local only: `localStorage` + IndexedDB, bound to the same
  browser, profile, and origin (dev port 5178 vs preview port 4178 are different
  origins). Clearing site data, switching browser, or switching port hides prior
  data. IndexedDB capacity is subject to browser quota. No cloud sync, no
  multi-user collaboration. Catalog JSON export contains metadata only, not
  file bodies; original GLB/PNG files must be backed up separately.

- **Import trust boundary (P1-A repair, 2026-12-16):** CONFIRMED/VERIFIED in an
  imported JSON file are claims, not proof. They are downgraded to CANDIDATE
  with a warning and retained only against a matching existing locally-confirmed
  entry. Importing an export into a fresh empty catalog / new browser profile
  therefore loses CONFIRMED/VERIFIED until a human re-confirms; this is
  unavoidable without a forgeable in-file marker. Local re-import into the
  catalog that holds the human confirmation retains both states, and import
  never lowers a local confirmation (only explicit in-app action does).
  Retention requires no identity conflict (same name, same sample flag, no
  conflicting `originalSha256`) and, for VERIFIED, the same paired texture;
  on identity conflict neither CONFIRMED nor VERIFIED is retained and local
  file attachment/versions/hashes are not inherited by the conflicting record.
  Note: `localStorage` is a same-origin trust store, not cryptographic proof
  against arbitrary same-origin script execution or manual storage tampering.
  This boundary defends against imported-manifest claims; it is not a
  security boundary against a compromised origin or browser profile.

## Untested / unconfirmed

- **Not verified on the user's Windows/Dell machine** (prior delivery evidence,
  2026-12-16): FPS and feel on real hardware were not measured; verification was
  headless Chromium (Playwright, SwiftShader software rendering) on a VM.
- Real M009-decoded GLB/PNG/DDS files and real manifests: untested, because none
  were available in this workspace (autotest used procedurally generated files).
- Behaviour with very large models/textures, IndexedDB quota exhaustion, and
  non-Chromium browsers: unconfirmed — no evidence in README/TEST-REPORT.
- Long-term storage durability across browser updates: unconfirmed.
- UI: **NOT TESTED MANUALLY** for the P1 repair (director review,
  2026-12-16). XSS payload coverage is representative, not an exhaustive
  corpus; the director's source review found no obvious unescaped
  `innerHTML` sink, which is a review finding, not proof of absence.
