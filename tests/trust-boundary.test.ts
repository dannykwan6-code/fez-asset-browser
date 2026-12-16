import { describe, expect, it, vi } from 'vitest';
import {
  exportCatalog,
  mergeCatalog,
  parseCatalogOrManifest,
  setIdentityStatus,
  setPairingStatus,
} from '../src/catalog';
import { blankEntry } from '../src/types';
import { loadCatalog } from '../src/storage';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

describe('P1-A: external manifest cannot forge human-confirmed status', () => {
  it('forged identityStatus CONFIRMED is downgraded to CANDIDATE with a warning', () => {
    const result = parseCatalogOrManifest({
      entries: [{ id: 'evil-1', name: 'm_gswd08', type: 'weapon', identityStatus: 'CONFIRMED' }],
    });
    expect(result.ok).toBe(true);
    expect(result.entries[0].identityStatus).toBe('CANDIDATE');
    expect(result.errors.join(' ')).toMatch(/CONFIRMED.*not trusted|not trusted.*CONFIRMED/i);
  });

  it('forged pairingStatus VERIFIED is downgraded to CANDIDATE with a warning', () => {
    const result = parseCatalogOrManifest({
      entries: [
        { id: 'evil-m', name: 'model', type: 'weapon', pairedTextureId: 'evil-t', pairingStatus: 'VERIFIED' },
        { id: 'evil-t', name: 'tex', type: 'texture' },
      ],
    });
    expect(result.entries[0].pairingStatus).toBe('CANDIDATE');
    expect(result.errors.join(' ')).toMatch(/VERIFIED.*not trusted|not trusted.*VERIFIED/i);
  });

  it('forging both CONFIRMED and VERIFIED downgrades both', () => {
    const result = parseCatalogOrManifest({
      entries: [
        {
          id: 'evil-m', name: 'model', type: 'weapon',
          identityStatus: 'CONFIRMED', pairedTextureId: 'evil-t', pairingStatus: 'VERIFIED',
        },
        { id: 'evil-t', name: 'tex', type: 'texture', identityStatus: 'CONFIRMED' },
      ],
    });
    expect(result.entries[0].identityStatus).toBe('CANDIDATE');
    expect(result.entries[0].pairingStatus).toBe('CANDIDATE');
    expect(result.entries[1].identityStatus).toBe('CANDIDATE');
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('normal candidate/unknown import is unchanged (negative control)', () => {
    const result = parseCatalogOrManifest({
      entries: [
        { name: 'm_gaxe44', type: 'weapon', identityStatus: 'CANDIDATE', originalSha256: SHA_A },
        { name: 'mystery', identityStatus: 'UNKNOWN' },
        { name: 'paired', type: 'weapon', pairedTexture: 'tex', pairingStatus: 'CANDIDATE' },
        { name: 'tex', type: 'texture' },
      ],
    });
    expect(result.errors).toEqual([]);
    expect(result.entries[0].identityStatus).toBe('CANDIDATE');
    expect(result.entries[0].originalSha256).toBe(SHA_A);
    expect(result.entries[1].identityStatus).toBe('UNKNOWN');
    expect(result.entries[2].pairingStatus).toBe('CANDIDATE');
  });

  it('mergeCatalog itself caps hand-built CONFIRMED/VERIFIED claims (defense in depth)', () => {
    const forged = blankEntry({
      id: 'new-1', name: 'forged', identityStatus: 'CONFIRMED',
      pairedTextureId: 't1', pairingStatus: 'VERIFIED',
    });
    const warnings: string[] = [];
    const merged = mergeCatalog([], [forged], warnings);
    expect(merged[0].identityStatus).toBe('CANDIDATE');
    expect(merged[0].pairingStatus).toBe('CANDIDATE');
    expect(warnings.length).toBeGreaterThanOrEqual(2);
  });
});

describe('P1-A: trusted local data is preserved', () => {
  function locallyConfirmed() {
    const model = blankEntry({
      id: 'm1', name: 'm_gswd08', type: 'weapon', originalSha256: SHA_A,
      pairedTextureId: 't1', pairingStatus: 'CANDIDATE',
    });
    const tex = blankEntry({ id: 't1', name: 'm_gswd08_tex', type: 'texture' });
    let entries = [setIdentityStatus(model, 'CONFIRMED'), tex];
    entries = setPairingStatus(entries, 'm1', 'VERIFIED');
    return entries;
  }

  it('local export re-imported into the same catalog keeps CONFIRMED/VERIFIED', () => {
    const local = locallyConfirmed();
    const parsed = parseCatalogOrManifest(JSON.parse(JSON.stringify(exportCatalog(local))));
    // The file alone is not trusted…
    expect(parsed.entries.find((e) => e.id === 'm1')!.identityStatus).toBe('CANDIDATE');
    expect(parsed.entries.find((e) => e.id === 'm1')!.pairingStatus).toBe('CANDIDATE');
    // …but merging against the existing locally-confirmed entry restores it.
    const merged = mergeCatalog(local, parsed.entries);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.identityStatus).toBe('CONFIRMED');
    expect(m1.pairingStatus).toBe('VERIFIED');
    expect(m1.originalSha256).toBe(SHA_A);
  });

  it('re-importing a candidate manifest never wipes existing confirmed data', () => {
    const local = locallyConfirmed();
    const parsed = parseCatalogOrManifest({
      entries: [{ id: 'm1', name: 'm_gswd08', type: 'weapon', identityStatus: 'CANDIDATE', tags: ['M009'] }],
    });
    const merged = mergeCatalog(local, parsed.entries);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.identityStatus).toBe('CONFIRMED');
    expect(m1.pairingStatus).toBe('VERIFIED');
    expect(m1.pairedTextureId).toBe('t1');
  });

  it('export into a fresh empty catalog cannot retain CONFIRMED/VERIFIED (documented limitation)', () => {
    const local = locallyConfirmed();
    const parsed = parseCatalogOrManifest(JSON.parse(JSON.stringify(exportCatalog(local))));
    const merged = mergeCatalog([], parsed.entries);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.identityStatus).toBe('CANDIDATE');
    expect(m1.pairingStatus).toBe('CANDIDATE');
  });

  it('VERIFIED does not transfer to a different paired texture', () => {
    const local = locallyConfirmed();
    const parsed = parseCatalogOrManifest({
      entries: [
        { id: 'm1', name: 'm_gswd08', type: 'weapon', pairedTextureId: 'evil-tex', pairingStatus: 'VERIFIED' },
        { id: 'evil-tex', name: 'evil', type: 'texture' },
      ],
    });
    const merged = mergeCatalog(local, parsed.entries);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.pairedTextureId).toBe('evil-tex');
    expect(m1.pairingStatus).toBe('CANDIDATE');
    // Identity confirmation for the same asset is untouched.
    expect(m1.identityStatus).toBe('CONFIRMED');
  });

  it('CONFIRMED does not transfer when the incoming original hash conflicts', () => {
    const local = locallyConfirmed();
    const warnings: string[] = [];
    const parsed = parseCatalogOrManifest({
      entries: [{ id: 'm1', name: 'm_gswd08', type: 'weapon', originalSha256: SHA_B }],
    });
    const merged = mergeCatalog(local, parsed.entries, warnings);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.identityStatus).not.toBe('CONFIRMED');
    expect(warnings.join(' ')).toMatch(/conflict/i);
  });

  it('conflicting original hash + omitted pairedTextureId retains neither CONFIRMED nor VERIFIED', () => {
    // Director reproducer (PR #1 review 7761607418): pairedTextureId falls
    // back to the local t1, so VERIFIED must be gated on !identityConflict,
    // not only on the same texture.
    const local = locallyConfirmed();
    const warnings: string[] = [];
    const parsed = parseCatalogOrManifest({
      entries: [{ id: 'm1', name: 'm_gswd08', type: 'weapon', originalSha256: SHA_B }],
    });
    const merged = mergeCatalog(local, parsed.entries, warnings);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.identityStatus).not.toBe('CONFIRMED');
    expect(m1.pairingStatus).not.toBe('VERIFIED');
    expect(warnings.join(' ')).toMatch(/conflict/i);
  });

  it('conflicting name identity + same id and texture retains neither CONFIRMED nor VERIFIED', () => {
    const local = locallyConfirmed();
    const parsed = parseCatalogOrManifest({
      entries: [
        {
          id: 'm1', name: 'm_totally_different', type: 'weapon',
          pairedTextureId: 't1', pairingStatus: 'VERIFIED', identityStatus: 'CONFIRMED',
        },
      ],
    });
    const merged = mergeCatalog(local, parsed.entries);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.identityStatus).not.toBe('CONFIRMED');
    expect(m1.pairingStatus).not.toBe('VERIFIED');
  });

  it('conflicting sample identity + same id and texture retains neither CONFIRMED nor VERIFIED', () => {
    const local = locallyConfirmed();
    const parsed = parseCatalogOrManifest({
      entries: [
        {
          id: 'm1', name: 'm_gswd08', type: 'weapon', sample: true,
          pairedTextureId: 't1', pairingStatus: 'VERIFIED', identityStatus: 'CONFIRMED',
        },
      ],
    });
    const merged = mergeCatalog(local, parsed.entries);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.identityStatus).not.toBe('CONFIRMED');
    expect(m1.pairingStatus).not.toBe('VERIFIED');
  });

  it('identity conflict does not inherit local file attachment, versions or hashes', () => {
    const local = locallyConfirmed().map((e) =>
      e.id === 'm1'
        ? {
            ...e, hasFile: true, currentVersion: 1, derivativeSha256: SHA_B,
            versions: [{
              version: 1, filename: 'm_gswd08.glb', derivativeSha256: SHA_B,
              sizeBytes: 10, format: 'GLB', importedAt: '2026-12-16T00:00:00.000Z',
              blobKey: 'm1@v1', partCount: null, vertexCount: null, triangleCount: null,
              width: null, height: null, dxtFormat: null,
            }],
          }
        : e,
    );
    const parsed = parseCatalogOrManifest({
      entries: [{ id: 'm1', name: 'm_gswd08', type: 'weapon', originalSha256: SHA_B }],
    });
    const merged = mergeCatalog(local, parsed.entries);
    const m1 = merged.find((e) => e.id === 'm1')!;
    expect(m1.identityStatus).not.toBe('CONFIRMED');
    expect(m1.pairingStatus).not.toBe('VERIFIED');
    expect(m1.pairedTextureId).toBeNull();
    expect(m1.hasFile).toBe(false);
    expect(m1.versions).toEqual([]);
    expect(m1.derivativeSha256).toBeNull();
  });

  it('localStorage restore (trusted local record) keeps CONFIRMED/VERIFIED/hasFile/versions', () => {
    const local = locallyConfirmed().map((e) =>
      e.id === 'm1'
        ? {
            ...e, hasFile: true, currentVersion: 1, derivativeSha256: SHA_B,
            versions: [{
              version: 1, filename: 'm_gswd08.glb', derivativeSha256: SHA_B, sizeBytes: 5,
              format: 'GLB', importedAt: '2026-12-16T00:00:00.000Z', blobKey: 'm1',
              partCount: null, vertexCount: null, triangleCount: null,
              width: null, height: null, dxtFormat: null,
            }],
          }
        : e,
    );
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify(local),
      setItem: () => {},
      removeItem: () => {},
    });
    try {
      const loaded = loadCatalog()!;
      const m1 = loaded.find((e) => e.id === 'm1')!;
      expect(m1.identityStatus).toBe('CONFIRMED');
      expect(m1.pairingStatus).toBe('VERIFIED');
      expect(m1.hasFile).toBe(true);
      expect(m1.versions.length).toBe(1);
      expect(m1.versions[0].blobKey).toBe('m1');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('poisoned localStorage enum values are safely defaulted on load', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify([{
        id: 'x', name: 'x', type: '"><svg onload=alert(1)>',
        identityStatus: '"><svg onload=alert(1)>', pairingStatus: '"><svg>',
      }]),
      setItem: () => {},
      removeItem: () => {},
    });
    try {
      const loaded = loadCatalog()!;
      expect(loaded[0].type).toBe('unknown');
      expect(loaded[0].identityStatus).toBe('UNKNOWN');
      expect(loaded[0].pairingStatus).toBe('UNKNOWN');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('adjacent import hardening (same trust boundary)', () => {
  it('external version blobKey cannot point at another entry blob; key is regenerated', () => {
    const result = parseCatalogOrManifest({
      entries: [{
        id: 'evil', name: 'evil',
        versions: [{ version: 1, filename: 'x.glb', derivativeSha256: SHA_A, blobKey: 'm009-m_gswd08' }],
        currentVersion: 99,
      }],
    });
    expect(result.entries[0].versions[0].blobKey).toBe('evil');
    // Claimed currentVersion that does not exist is clamped to a real version.
    expect(result.entries[0].currentVersion).toBe(1);
  });

  it('CSV cells from external data cannot become spreadsheet formulas', async () => {
    const { catalogToCsv } = await import('../src/catalog');
    const csv = catalogToCsv([blankEntry({ name: '=HYPERLINK("http://evil")', source: '@SUM(1+1)' })]);
    expect(csv).toContain(`"'=HYPERLINK`);
    expect(csv).toContain(`'@SUM(1+1)`);
    expect(csv).not.toMatch(/,=HYPERLINK/);
  });
});
