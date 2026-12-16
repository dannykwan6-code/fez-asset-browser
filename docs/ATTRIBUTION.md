# Attribution — MUSE-06 Asset Browser

## This repository's own code

No open-source licence is granted for this repository's own code. It is published
as a public archive for independent review only; all rights are reserved by the
author unless a licence file is added later.

## Dependencies

Versions below are the resolved versions in `package-lock.json` (lockfileVersion 3)
at archive time, 2026-12-16; licences are taken from the lockfile metadata.
`package.json` declares ranges (`three ^0.170.0`, etc.). For transitive
dependencies not listed here, see `package-lock.json`.

| Package | Resolved version | Licence (lockfile) | Role |
|---|---|---|---|
| three | 0.170.0 | MIT | 3D rendering (runtime dependency) |
| @types/three | 0.170.0 | MIT | TypeScript types (dev) |
| playwright-core | 1.66.0 | Apache-2.0 | Headless-browser verification scripts (dev) |
| typescript | 5.9.3 | Apache-2.0 | Type checking / build (dev) |
| vite | 6.4.6 | MIT | Dev server / production build (dev) |
| vitest | 2.1.9 | MIT | Unit tests (dev) |

## Third-party and sample assets

- No third-party art, model, texture, audio, or font assets are bundled.
- The two sample models and two sample textures are generated procedurally at
  runtime by `src/samples.ts` and labelled `SAMPLE_NOT_FEZ`; they are original
  to this tool and are not FEZ assets.
- No proprietary FEZ assets, PAK files, executables, or DLLs are included.
  Candidate names (e.g. `m_gswd08`) appear only as text seed entries.
- Screenshots and demo video from the original delivery are binary evidence and
  are NOT UPLOADED in this archive (see `docs/EVIDENCE.md`).
