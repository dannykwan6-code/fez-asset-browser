import { describe, expect, it } from 'vitest';
import {
  addTag,
  appendVersion,
  applyPairingSuggestions,
  catalogToCsv,
  exportCatalog,
  filterCatalog,
  mergeCatalog,
  namesLookSimilar,
  parseCatalogOrManifest,
  removeTag,
  seedCatalog,
  selectVersion,
  setPairingStatus,
  suggestPairing,
  toggleFavorite,
} from '../src/catalog';
import { blankEntry } from '../src/types';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);
const baseFilter = { query: '', tab: 'all', identityStatus: 'all' as const, source: 'all', onlyWithFile: false };

describe('seed catalog', () => {
  it('seeds the 5 known M009 candidates as CANDIDATE awaiting files', () => {
    const seeds = seedCatalog().filter((e) => e.id.startsWith('m009-'));
    expect(seeds.map((e) => e.name)).toEqual(['all11_m', 'm_face02_2H', 'm_gswd08', 'm_gswd09', 'm_gaxe44']);
    for (const s of seeds) {
      expect(s.identityStatus).toBe('CANDIDATE');
      expect(s.hasFile).toBe(false);
      // Original vs derivative hash: BOTH unknown until real data arrives.
      expect(s.originalSha256).toBeNull();
      expect(s.derivativeSha256).toBeNull();
      expect(s.source).toContain('M009');
    }
  });

  it('samples are labelled SAMPLE_NOT_FEZ and never CONFIRMED/VERIFIED', () => {
    const samples = seedCatalog().filter((e) => e.sample);
    expect(samples.length).toBe(4);
    for (const s of samples) {
      expect(s.source).toContain('SAMPLE_NOT_FEZ');
      expect(s.identityStatus).not.toBe('CONFIRMED');
      expect(s.pairingStatus).not.toBe('VERIFIED');
    }
  });
});

describe('search / filter', () => {
  const entries = seedCatalog();
  it('query matches name substring, case-insensitive', () => {
    expect(filterCatalog(entries, { ...baseFilter, query: 'GSWD' }).map((e) => e.name))
      .toEqual(['m_gswd08', 'm_gswd09']);
  });
  it('multi-token query requires all tokens', () => {
    expect(filterCatalog(entries, { ...baseFilter, query: 'gswd m_gswd09' }).length).toBe(1);
    expect(filterCatalog(entries, { ...baseFilter, query: 'gswd zzz' }).length).toBe(0);
  });
  it('tab + identity filters combine', () => {
    const weapons = filterCatalog(entries, { ...baseFilter, tab: 'weapon', identityStatus: 'CANDIDATE' });
    expect(weapons.length).toBe(3);
    expect(weapons.every((e) => e.type === 'weapon')).toBe(true);
  });
  it('favorite tab only shows favorites (boundary: none → empty)', () => {
    expect(filterCatalog(entries, { ...baseFilter, tab: 'favorite' }).length).toBe(0);
    const fav = toggleFavorite(entries, 'm009-m_gswd08');
    expect(filterCatalog(fav, { ...baseFilter, tab: 'favorite' }).map((e) => e.name)).toEqual(['m_gswd08']);
  });
  it('onlyWithFile excludes awaiting candidates but keeps samples', () => {
    const withFile = filterCatalog(entries, { ...baseFilter, onlyWithFile: true });
    expect(withFile.every((e) => e.sample)).toBe(true);
    expect(withFile.length).toBe(4);
  });
});

describe('favorites / tags', () => {
  it('toggleFavorite flips both ways', () => {
    const once = toggleFavorite(seedCatalog(), 'sample-sword');
    expect(once.find((e) => e.id === 'sample-sword')!.favorite).toBe(true);
    const twice = toggleFavorite(once, 'sample-sword');
    expect(twice.find((e) => e.id === 'sample-sword')!.favorite).toBe(false);
  });
  it('addTag trims, dedupes, ignores empty; removeTag removes', () => {
    let e = blankEntry({ name: 'x' });
    e = addTag(e, '  武器 ');
    e = addTag(e, '武器');
    e = addTag(e, '   ');
    expect(e.tags).toEqual(['武器']);
    e = removeTag(e, '武器');
    expect(e.tags).toEqual([]);
  });
});

describe('identity defaulting', () => {
  it('new entries default UNKNOWN, pairing UNKNOWN', () => {
    const e = blankEntry({ name: 'mystery' });
    expect(e.identityStatus).toBe('UNKNOWN');
    expect(e.pairingStatus).toBe('UNKNOWN');
    expect(e.originalSha256).toBeNull();
    expect(e.derivativeSha256).toBeNull();
    expect(e.conversionTool).toBeNull();
  });
});

describe('pairing status', () => {
  it('name similarity detects related names but not unrelated (negative control)', () => {
    expect(namesLookSimilar('m_gswd08', 'm_gswd08_tex')).toBe(true);
    expect(namesLookSimilar('gswd08.glb', 'gswd08.png')).toBe(true);
    expect(namesLookSimilar('m_gswd08', 'm_gaxe44')).toBe(false);
    expect(namesLookSimilar('all11_m', 'm_face02_2H')).toBe(false);
  });

  it('auto-suggested pairing is CANDIDATE, never VERIFIED', () => {
    const model = blankEntry({ id: 'm1', name: 'm_gswd08', type: 'weapon' });
    const tex = blankEntry({ id: 't1', name: 'm_gswd08_tex', type: 'texture' });
    const suggestion = suggestPairing([model, tex], model);
    expect(suggestion).toEqual({ textureId: 't1', status: 'CANDIDATE' });
    const { entries } = applyPairingSuggestions([model, tex]);
    expect(entries[0].pairingStatus).toBe('CANDIDATE');
    expect(entries[0].pairingStatus).not.toBe('VERIFIED');
  });

  it('only explicit setPairingStatus produces VERIFIED; the file alone cannot re-create it', () => {
    const model = blankEntry({ id: 'm1', name: 'm_gswd08', type: 'weapon', pairedTextureId: 't1', pairingStatus: 'CANDIDATE' });
    const tex = blankEntry({ id: 't1', name: 'm_gswd08_tex', type: 'texture' });
    const verified = setPairingStatus([model, tex], 'm1', 'VERIFIED');
    expect(verified[0].pairingStatus).toBe('VERIFIED');
    // P1-A trust boundary: parsing the export downgrades the VERIFIED
    // claim (a JSON field is forgeable); merging back into the catalog
    // that holds the local human verification retains it.
    const roundTripped = parseCatalogOrManifest(JSON.parse(JSON.stringify(exportCatalog(verified))));
    expect(roundTripped.ok).toBe(true);
    expect(roundTripped.entries.find((e) => e.id === 'm1')!.pairingStatus).toBe('CANDIDATE');
    const merged = mergeCatalog(verified, roundTripped.entries);
    expect(merged.find((e) => e.id === 'm1')!.pairingStatus).toBe('VERIFIED');
  });

  it('manifest-declared pairing without status becomes CANDIDATE, not VERIFIED', () => {
    const result = parseCatalogOrManifest({
      entries: [
        { name: 'm_gswd08', type: 'weapon', pairedTexture: 'gswd08_tex' },
        { name: 'gswd08_tex', type: 'texture' },
      ],
    });
    const model = result.entries.find((e) => e.name === 'm_gswd08')!;
    expect(model.pairedTextureId).toBe(result.entries[1].id);
    expect(model.pairingStatus).toBe('CANDIDATE');
  });
});

describe('versions — duplicate import never silently overwrites', () => {
  it('same entry, different bytes → v2, both hashes retained', () => {
    const entry = blankEntry({ id: 'e1', name: 'm_gswd08', type: 'weapon', identityStatus: 'CANDIDATE' });
    const v1 = appendVersion(entry, { filename: 'm_gswd08.glb', derivativeSha256: SHA_A, sizeBytes: 100, format: 'GLB' });
    expect(v1.duplicateOf).toBeNull();
    expect(v1.entry.currentVersion).toBe(1);
    const v2 = appendVersion(v1.entry, { filename: 'm_gswd08.glb', derivativeSha256: SHA_B, sizeBytes: 120, format: 'GLB' });
    expect(v2.entry.versions.length).toBe(2);
    expect(v2.entry.versions[0].derivativeSha256).toBe(SHA_A);
    expect(v2.entry.versions[1].derivativeSha256).toBe(SHA_B);
    expect(v2.entry.derivativeSha256).toBe(SHA_B);
    // Original hash untouched by converted-file versions.
    expect(v2.entry.originalSha256).toBeNull();
    // Selecting v1 restores its hash/size for preview.
    const back = selectVersion(v2.entry, 1);
    expect(back.currentVersion).toBe(1);
    expect(back.derivativeSha256).toBe(SHA_A);
    expect(back.sizeBytes).toBe(100);
  });

  it('identical bytes → duplicateOf, no new version (explicit dedupe)', () => {
    const entry = blankEntry({ id: 'e1', name: 'x' });
    const v1 = appendVersion(entry, { filename: 'x.glb', derivativeSha256: SHA_A, sizeBytes: 10, format: 'GLB' });
    const again = appendVersion(v1.entry, { filename: 'x.glb', derivativeSha256: SHA_A, sizeBytes: 10, format: 'GLB' });
    expect(again.duplicateOf?.version).toBe(1);
    expect(again.entry.versions.length).toBe(1);
  });
});

describe('export → import round-trip', () => {
  it('preserves UNKNOWN/CANDIDATE, source, both hashes, provenance, favorites, tags, versions', () => {
    let entries = seedCatalog();
    entries = toggleFavorite(entries, 'm009-m_gswd08');
    entries = entries.map((e) =>
      e.id === 'm009-m_gswd08'
        ? appendVersion(
            { ...addTag(e, '重點'), derivedFrom: 'm_gswd08', conversionTool: 'M009-extractor', conversionVersion: '1.2' },
            { filename: 'm_gswd08.glb', derivativeSha256: SHA_B, sizeBytes: 999, format: 'GLB' },
          ).entry
        : e,
    );
    const exported = exportCatalog(entries);
    const result = parseCatalogOrManifest(JSON.parse(JSON.stringify(exported)));
    expect(result.ok).toBe(true);
    expect(result.entries.length).toBe(entries.length);
    const gswd = result.entries.find((e) => e.name === 'm_gswd08')!;
    expect(gswd.identityStatus).toBe('CANDIDATE');
    expect(gswd.source).toContain('M009');
    expect(gswd.originalSha256).toBeNull();
    expect(gswd.derivativeSha256).toBe(SHA_B);
    expect(gswd.derivedFrom).toBe('m_gswd08');
    expect(gswd.conversionTool).toBe('M009-extractor');
    expect(gswd.favorite).toBe(true);
    expect(gswd.tags).toContain('重點');
    expect(gswd.versions.length).toBe(1);
    expect(gswd.versions[0].derivativeSha256).toBe(SHA_B);
    // Blobs are not in the JSON: hasFile resets, metadata survives.
    expect(gswd.hasFile).toBe(false);
  });

  it('merge re-import does not duplicate or lose local versions/favorites', () => {
    const local = seedCatalog().map((e) =>
      e.id === 'm009-m_gswd08'
        ? { ...appendVersion(e, { filename: 'm_gswd08.glb', derivativeSha256: SHA_B, sizeBytes: 5, format: 'GLB' }).entry, favorite: true }
        : e,
    );
    const incoming = parseCatalogOrManifest(JSON.parse(JSON.stringify(exportCatalog(seedCatalog())))).entries;
    const merged = mergeCatalog(local, incoming);
    expect(merged.length).toBe(local.length);
    const gswd = merged.find((e) => e.name === 'm_gswd08')!;
    expect(gswd.versions.length).toBe(1);
    expect(gswd.hasFile).toBe(true);
  });
});

describe('manifest validation', () => {
  it('accepts a valid M009 manifest with original hash + provenance', () => {
    const result = parseCatalogOrManifest({
      format: 'fez-m009-manifest', version: 1,
      entries: [{
        name: 'm_gaxe44', type: 'weapon', source: 'M009 (Antigravity)',
        identityStatus: 'CANDIDATE', originalSha256: SHA_A,
        derivedFrom: 'm_gaxe44.mdl', conversionTool: 'M009-extractor', conversionVersion: '0.9',
      }],
    });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    const e = result.entries[0];
    expect(e.originalSha256).toBe(SHA_A);
    expect(e.derivativeSha256).toBeNull(); // never conflated
    expect(e.conversionTool).toBe('M009-extractor');
  });

  it('legacy plain sha256 is treated as derivative, never original', () => {
    const result = parseCatalogOrManifest({ entries: [{ name: 'x', sha256: SHA_A }] });
    expect(result.entries[0].derivativeSha256).toBe(SHA_A);
    expect(result.entries[0].originalSha256).toBeNull();
  });

  it('rejects structurally invalid manifests (negative controls)', () => {
    expect(parseCatalogOrManifest(null).ok).toBe(false);
    expect(parseCatalogOrManifest({}).ok).toBe(false);
    expect(parseCatalogOrManifest({ entries: 'nope' }).ok).toBe(false);
    expect(parseCatalogOrManifest({ entries: [{ type: 'weapon' }] }).ok).toBe(false);
    expect(parseCatalogOrManifest({ entries: [] }).ok).toBe(false);
  });

  it('invalid fields are reported and safely defaulted, entry kept', () => {
    const result = parseCatalogOrManifest({
      entries: [{ name: 'x', type: 'banana', identityStatus: 'SURELY', pairingStatus: 'YES', originalSha256: 'xyz' }],
    });
    expect(result.ok).toBe(true);
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
    const e = result.entries[0];
    expect(e.type).toBe('unknown');
    expect(e.identityStatus).toBe('UNKNOWN');
    expect(e.pairingStatus).toBe('UNKNOWN');
    expect(e.originalSha256).toBeNull();
  });

  it('hash boundary: 63/65 hex chars rejected, 64 accepted', () => {
    const mk = (h: string) => parseCatalogOrManifest({ entries: [{ name: 'x', originalSha256: h }] });
    expect(mk('a'.repeat(63)).entries[0].originalSha256).toBeNull();
    expect(mk('a'.repeat(64)).entries[0].originalSha256).toBe(SHA_A);
    expect(mk('a'.repeat(65)).entries[0].originalSha256).toBeNull();
    expect(mk('g'.repeat(64)).entries[0].originalSha256).toBeNull();
  });
});

describe('CSV', () => {
  it('has separate original/derivative hash + pairing columns and escapes cells', () => {
    const entry = blankEntry({
      name: 'weird,"name"', type: 'weapon', identityStatus: 'CANDIDATE',
      originalSha256: SHA_A, derivativeSha256: SHA_B, pairingStatus: 'CANDIDATE',
      source: 'M009, test', tags: ['a', 'b'],
    });
    const csv = catalogToCsv([entry]);
    const [header, row] = csv.split('\r\n');
    expect(header).toContain('originalSha256');
    expect(header).toContain('derivativeSha256');
    expect(header).toContain('pairingStatus');
    expect(row).toContain('"weird,""name"""');
    expect(row).toContain(SHA_A);
    expect(row).toContain(SHA_B);
    expect(csv.endsWith('\r\n')).toBe(true);
  });
  it('empty catalog → header only', () => {
    expect(catalogToCsv([]).split('\r\n').filter(Boolean).length).toBe(1);
  });
});
