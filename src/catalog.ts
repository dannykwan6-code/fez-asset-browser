/**
 * Pure catalog logic: seeding, search/filter, favorites/tags, pairing,
 * JSON export/import round-trip, CSV generation, manifest validation.
 * No DOM, no Three.js — fully unit-testable.
 */
import {
  AssetEntry,
  AssetType,
  CatalogFile,
  CatalogFilter,
  IdentityStatus,
  ManifestEntry,
  PairingStatus,
  AssetVersion,
  PAIRING_STATUSES,
  blankEntry,
  newId,
  ASSET_TYPES,
  IDENTITY_STATUSES,
} from './types';

export const M009_SOURCE = 'M009 (Antigravity) — file not yet imported';
export const SAMPLE_SOURCE = '程序範例（非 FEZ 素材）SAMPLE_NOT_FEZ';

/**
 * Known M009 candidate names (from the mission brief). These are seeded as
 * CANDIDATE entries awaiting their decoded files from the user's PC.
 * We do NOT know what they are — no identity is guessed here. The type
 * hints below come only from the filename shape the team already uses
 * (m_gswd/m_gaxe look like weapon files, m_face like a face part); even so
 * the identity stays CANDIDATE and the user can reclassify freely.
 */
export const SEED_CANDIDATES: Array<{ name: string; type: AssetType; note: string }> = [
  { name: 'all11_m', type: 'character', note: 'M009 已解碼候選；身份未確認，等待檔案匯入後由用戶辨認。' },
  { name: 'm_face02_2H', type: 'character', note: 'M009 已解碼候選；名稱含 face/2H 僅為檔名線索，身份未確認。' },
  { name: 'm_gswd08', type: 'weapon', note: 'M009 已解碼候選；檔名形似武器，身份未確認。' },
  { name: 'm_gswd09', type: 'weapon', note: 'M009 已解碼候選；檔名形似武器，身份未確認。' },
  { name: 'm_gaxe44', type: 'weapon', note: 'M009 已解碼候選；檔名形似武器，身份未確認。' },
];

export const M009_PENDING_NOTE =
  '另有 14 組已由 M009 解碼的 MDL / TEX 候選配對，預期由 Antigravity / 用戶電腦提供；' +
  '其名稱與檔案目前不在此工作區，故未逐一建檔。檔案到達後可用「匯入 M009 manifest」或逐個拖放匯入，' +
  '再附加到候選條目；身份一律保持 UNKNOWN / CANDIDATE，直至用戶親自確認。';

export function seedCatalog(): AssetEntry[] {
  const seeds = SEED_CANDIDATES.map((c) =>
    blankEntry({
      id: `m009-${c.name}`,
      name: c.name,
      type: c.type,
      source: M009_SOURCE,
      identityStatus: 'CANDIDATE',
      note: c.note,
      tags: ['M009', 'awaiting-file'],
    }),
  );
  const samples: AssetEntry[] = [
    blankEntry({
      id: 'sample-character',
      name: '範例角色（膠囊人）SAMPLE',
      type: 'character',
      source: SAMPLE_SOURCE,
      identityStatus: 'UNKNOWN',
      sample: true,
      sampleKind: 'character',
      format: 'SAMPLE',
      tags: ['sample'],
      note: '程序生成的範例模型，只用來證明預覽/比較/配對功能。不是 FEZ 素材。',
    }),
    blankEntry({
      id: 'sample-sword',
      name: '範例武器（長劍）SAMPLE',
      type: 'weapon',
      source: SAMPLE_SOURCE,
      identityStatus: 'UNKNOWN',
      sample: true,
      sampleKind: 'sword',
      format: 'SAMPLE',
      tags: ['sample'],
      note: '程序生成的範例模型，只用來證明預覽/比較/配對功能。不是 FEZ 素材。',
    }),
    blankEntry({
      id: 'sample-tex-checker',
      name: '範例貼圖（棋盤）SAMPLE',
      type: 'texture',
      source: SAMPLE_SOURCE,
      identityStatus: 'UNKNOWN',
      sample: true,
      sampleKind: 'tex-checker',
      format: 'SAMPLE',
      width: 256,
      height: 256,
      tags: ['sample'],
      note: '程序生成的範例貼圖。不是 FEZ 素材。',
    }),
    blankEntry({
      id: 'sample-tex-rune',
      name: '範例貼圖（符文）SAMPLE',
      type: 'texture',
      source: SAMPLE_SOURCE,
      identityStatus: 'UNKNOWN',
      sample: true,
      sampleKind: 'tex-rune',
      format: 'SAMPLE',
      width: 256,
      height: 256,
      tags: ['sample'],
      note: '程序生成的範例貼圖。不是 FEZ 素材。',
    }),
  ];
  // Pre-pair the sample sword with the sample rune texture so pairing is
  // visible out of the box (samples only — no FEZ claim).
  samples[1].pairedTextureId = 'sample-tex-rune';
  samples[1].pairingStatus = 'CANDIDATE'; // even samples are not auto-VERIFIED
  return [...seeds, ...samples];
}

/* ---------------- search / filter ---------------- */

export function matchesQuery(entry: AssetEntry, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    entry.name,
    entry.originalFilename ?? '',
    entry.source,
    entry.type,
    entry.identityStatus,
    entry.format ?? '',
    entry.dxtFormat ?? '',
    entry.originalSha256 ?? '',
    entry.derivativeSha256 ?? '',
    entry.derivedFrom ?? '',
    entry.conversionTool ?? '',
    entry.pairingStatus,
    entry.note,
    ...entry.tags,
  ]
    .join(' ')
    .toLowerCase();
  return q.split(/\s+/).every((token) => haystack.includes(token));
}

export function filterCatalog(entries: AssetEntry[], filter: CatalogFilter): AssetEntry[] {
  return entries.filter((e) => {
    if (filter.tab === 'favorite') {
      if (!e.favorite) return false;
    } else if (filter.tab !== 'all') {
      if (e.type !== filter.tab) return false;
    }
    if (filter.identityStatus !== 'all' && e.identityStatus !== filter.identityStatus) return false;
    if (filter.source !== 'all' && e.source !== filter.source) return false;
    if (filter.onlyWithFile && !e.hasFile && !e.sample) return false;
    return matchesQuery(e, filter.query);
  });
}

export function distinctSources(entries: AssetEntry[]): string[] {
  return [...new Set(entries.map((e) => e.source))].sort();
}

/* ---------------- favorites / tags / identity ---------------- */

export function toggleFavorite(entries: AssetEntry[], id: string): AssetEntry[] {
  return entries.map((e) =>
    e.id === id ? { ...e, favorite: !e.favorite, updatedAt: new Date().toISOString() } : e,
  );
}

export function addTag(entry: AssetEntry, rawTag: string): AssetEntry {
  const tag = rawTag.trim();
  if (!tag || entry.tags.includes(tag)) return entry;
  return { ...entry, tags: [...entry.tags, tag], updatedAt: new Date().toISOString() };
}

export function removeTag(entry: AssetEntry, tag: string): AssetEntry {
  return { ...entry, tags: entry.tags.filter((t) => t !== tag), updatedAt: new Date().toISOString() };
}

export function setIdentityStatus(entry: AssetEntry, status: IdentityStatus): AssetEntry {
  if (!IDENTITY_STATUSES.includes(status)) return entry;
  return { ...entry, identityStatus: status, updatedAt: new Date().toISOString() };
}

/* ---------------- pairing ---------------- */

export function pairTexture(
  entries: AssetEntry[],
  modelId: string,
  textureId: string | null,
  status: PairingStatus = 'UNKNOWN',
): AssetEntry[] {
  return entries.map((e) =>
    e.id === modelId
      ? {
          ...e,
          pairedTextureId: textureId,
          pairingStatus: textureId === null ? 'UNKNOWN' : status,
          updatedAt: new Date().toISOString(),
        }
      : e,
  );
}

/** Only an explicit user action may call this — never name matching. */
export function setPairingStatus(entries: AssetEntry[], modelId: string, status: PairingStatus): AssetEntry[] {
  if (!PAIRING_STATUSES.includes(status)) return entries;
  return entries.map((e) =>
    e.id === modelId && e.pairedTextureId
      ? { ...e, pairingStatus: status, updatedAt: new Date().toISOString() }
      : e,
  );
}

/* ---- name-similarity pairing suggestion (CANDIDATE at most) ---- */

export function normalizeAssetName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/^(m_|f_|tex_|texture_|model_)/, '')
    .replace(/(_tex|_texture|_diffuse|_albedo|_d|_col|_color)$/, '')
    .replace(/[^a-z0-9]/g, '');
}

/** True when two names look related. This is a hint, never proof. */
export function namesLookSimilar(a: string, b: string): boolean {
  const na = normalizeAssetName(a);
  const nb = normalizeAssetName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const [short, long] = na.length <= nb.length ? [na, nb] : [nb, na];
  return short.length >= 4 && long.startsWith(short);
}

/**
 * Suggest a pairing by name similarity. The result is ALWAYS CANDIDATE —
 * this function has no path to VERIFIED (negative control in tests).
 */
export function suggestPairing(
  entries: AssetEntry[],
  model: AssetEntry,
): { textureId: string; status: PairingStatus } | null {
  if (model.type === 'texture' || model.pairedTextureId) return null;
  const match = entries.find(
    (e) => e.type === 'texture' && e.id !== model.id && namesLookSimilar(model.name, e.name),
  );
  return match ? { textureId: match.id, status: 'CANDIDATE' } : null;
}

/** Apply name-similarity suggestions to all unpaired models (CANDIDATE only). */
export function applyPairingSuggestions(entries: AssetEntry[]): { entries: AssetEntry[]; suggested: string[] } {
  const suggested: string[] = [];
  let result = entries;
  for (const model of entries) {
    const s = suggestPairing(result, model);
    if (s) {
      result = pairTexture(result, model.id, s.textureId, 'CANDIDATE');
      suggested.push(model.name);
    }
  }
  return { entries: result, suggested };
}

/* ---- versions (duplicate import never silently overwrites) ---- */

export function currentVersionOf(entry: AssetEntry): AssetVersion | null {
  return entry.versions.find((v) => v.version === entry.currentVersion) ?? entry.versions[entry.versions.length - 1] ?? null;
}

export function blobKeyFor(entryId: string, version: number): string {
  return version <= 1 ? entryId : `${entryId}@v${version}`;
}

/**
 * Append a new file version to an entry, retaining all previous versions.
 * Returns the updated entry; caller stores the blob under version.blobKey.
 * Identical bytes (same derivative SHA as an existing version) do NOT
 * create a new version — caller should surface a dedupe notice instead.
 */
export function appendVersion(
  entry: AssetEntry,
  file: { filename: string; derivativeSha256: string; sizeBytes: number; format: string;
          partCount?: number | null; vertexCount?: number | null; triangleCount?: number | null;
          width?: number | null; height?: number | null; dxtFormat?: string | null },
): { entry: AssetEntry; version: AssetVersion; duplicateOf: AssetVersion | null } {
  const duplicateOf = entry.versions.find((v) => v.derivativeSha256 === file.derivativeSha256) ?? null;
  if (duplicateOf) return { entry, version: duplicateOf, duplicateOf };
  const versionNumber = entry.versions.length + 1;
  const version: AssetVersion = {
    version: versionNumber,
    filename: file.filename,
    derivativeSha256: file.derivativeSha256,
    sizeBytes: file.sizeBytes,
    format: file.format,
    importedAt: new Date().toISOString(),
    blobKey: blobKeyFor(entry.id, versionNumber),
    partCount: file.partCount ?? null,
    vertexCount: file.vertexCount ?? null,
    triangleCount: file.triangleCount ?? null,
    width: file.width ?? null,
    height: file.height ?? null,
    dxtFormat: file.dxtFormat ?? null,
  };
  const updated = applyVersionToEntry(
    { ...entry, versions: [...entry.versions, version] },
    version,
  );
  return { entry: updated, version, duplicateOf: null };
}

/** Make a stored version the entry's current/previewed file. */
export function applyVersionToEntry(entry: AssetEntry, version: AssetVersion): AssetEntry {
  return {
    ...entry,
    currentVersion: version.version,
    originalFilename: version.filename,
    derivativeSha256: version.derivativeSha256,
    sizeBytes: version.sizeBytes,
    format: version.format,
    partCount: version.partCount ?? entry.partCount,
    vertexCount: version.vertexCount ?? entry.vertexCount,
    triangleCount: version.triangleCount ?? entry.triangleCount,
    width: version.width ?? entry.width,
    height: version.height ?? entry.height,
    dxtFormat: version.dxtFormat ?? entry.dxtFormat,
    hasFile: true,
    updatedAt: new Date().toISOString(),
  };
}

export function selectVersion(entry: AssetEntry, versionNumber: number): AssetEntry {
  const v = entry.versions.find((x) => x.version === versionNumber);
  return v ? applyVersionToEntry(entry, v) : entry;
}

/** Models paired with a given texture (reverse lookup). */
export function modelsPairedWith(entries: AssetEntry[], textureId: string): AssetEntry[] {
  return entries.filter((e) => e.pairedTextureId === textureId);
}

/* ---------------- export / import ---------------- */

export function exportCatalog(entries: AssetEntry[]): CatalogFile {
  return {
    format: 'fez-asset-browser-catalog',
    version: 1,
    exportedAt: new Date().toISOString(),
    note:
      'MUSE-06 FEZ Asset Browser catalog. identityStatus UNKNOWN/CANDIDATE means the identity ' +
      'has NOT been confirmed by a human; source, originalSha256 (original MDL/TEX/PAK) and ' +
      'derivativeSha256 (converted GLB/PNG) are separate fields, preserved verbatim — never conflate them. ' +
      'Entries with sample=true are procedural samples, NOT FEZ assets. ' +
      'File blobs are not embedded; re-attach files by matching derivativeSha256/originalFilename. ' +
      'Pairing status VERIFIED means a human verified it; CANDIDATE/UNKNOWN do not. ' +
      'Trust boundary: CONFIRMED/VERIFIED in this file are CLAIMS, not proof — on import they are ' +
      'downgraded to CANDIDATE unless they match an existing locally-confirmed entry in the ' +
      'receiving catalog (same id, no identity conflict, same paired texture). Importing into a ' +
      'fresh empty catalog therefore requires a human to re-confirm.',
    entries: entries.map((e) => ({ ...e, tags: [...e.tags], versions: e.versions.map((v) => ({ ...v })) })),
  };
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  entries: AssetEntry[];
}

const SHA256_RE = /^[0-9a-f]{64}$/i;

export function isValidSha256(value: unknown): value is string {
  return typeof value === 'string' && SHA256_RE.test(value);
}

/**
 * Validate + normalize one raw entry (from catalog JSON or M009 manifest).
 * Unknown/missing identity defaults to UNKNOWN — never guessed.
 * Invalid sha256 / type / identityStatus are reported, not silently fixed,
 * except that a bad sha256 is dropped to null with an error note so one bad
 * field does not nuke the whole import.
 */
export interface NormalizeOptions {
  /**
   * 'external' (default): data from a file/manifest — CONFIRMED/VERIFIED
   * claims are downgraded to CANDIDATE with a warning, because a JSON field
   * cannot prove a human confirmed anything.
   * 'local': this browser's own persisted catalog (localStorage), which is
   * the human-confirmation record itself — statuses and hasFile are kept.
   * Never use 'local' for file/manifest data.
   */
  trust?: 'external' | 'local';
}

export function normalizeEntry(
  raw: unknown,
  index: number,
  errors: string[],
  options: NormalizeOptions = {},
): AssetEntry | null {
  const trustLocal = options.trust === 'local';
  if (typeof raw !== 'object' || raw === null) {
    errors.push(`entries[${index}]: not an object`);
    return null;
  }
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' && r.name.trim() ? r.name : null;
  if (!name) {
    errors.push(`entries[${index}]: missing non-empty "name"`);
    return null;
  }
  let type: AssetType = 'unknown';
  if (r.type !== undefined) {
    if (typeof r.type === 'string' && (ASSET_TYPES as string[]).includes(r.type)) {
      type = r.type as AssetType;
    } else {
      errors.push(`entries[${index}] "${name}": invalid type ${JSON.stringify(r.type)} (kept as unknown)`);
    }
  }
  let identityStatus: IdentityStatus = 'UNKNOWN';
  if (r.identityStatus !== undefined) {
    if (typeof r.identityStatus === 'string' && (IDENTITY_STATUSES as string[]).includes(r.identityStatus)) {
      identityStatus = r.identityStatus as IdentityStatus;
      if (identityStatus === 'CONFIRMED' && !trustLocal) {
        identityStatus = 'CANDIDATE';
        errors.push(
          `entries[${index}] "${name}": identityStatus CONFIRMED from an external file is not trusted ` +
            '(a JSON field cannot prove human confirmation); downgraded to CANDIDATE. It is retained ' +
            'only if it matches an existing locally-confirmed entry, otherwise a human must re-confirm.',
        );
      }
    } else {
      errors.push(
        `entries[${index}] "${name}": invalid identityStatus ${JSON.stringify(r.identityStatus)} (kept UNKNOWN)`,
      );
    }
  }
  const readHash = (field: string): string | null => {
    const v = r[field];
    if (v === undefined || v === null) return null;
    if (isValidSha256(v)) return (v as string).toLowerCase();
    errors.push(`entries[${index}] "${name}": ${field} is not 64 hex chars (dropped to null)`);
    return null;
  };
  const originalSha256 = readHash('originalSha256');
  // Legacy plain "sha256" is treated as the DERIVATIVE hash (it described an
  // imported/converted file), never as the original's hash.
  const derivativeSha256 = readHash('derivativeSha256') ?? readHash('sha256');
  let pairingStatus: PairingStatus = 'UNKNOWN';
  if (r.pairingStatus !== undefined) {
    if (typeof r.pairingStatus === 'string' && (PAIRING_STATUSES as string[]).includes(r.pairingStatus)) {
      pairingStatus = r.pairingStatus as PairingStatus;
      if (pairingStatus === 'VERIFIED' && !trustLocal) {
        pairingStatus = 'CANDIDATE';
        errors.push(
          `entries[${index}] "${name}": pairingStatus VERIFIED from an external file is not trusted ` +
            '(a JSON field cannot prove human verification); downgraded to CANDIDATE. It is retained ' +
            'only if it matches an existing locally-verified pairing with the same texture.',
        );
      }
    } else {
      errors.push(`entries[${index}] "${name}": invalid pairingStatus ${JSON.stringify(r.pairingStatus)} (kept UNKNOWN)`);
    }
  }
  const entryId = typeof r.id === 'string' && r.id ? r.id : newId();
  const versions: AssetVersion[] = [];
  if (Array.isArray(r.versions)) {
    for (const rawV of r.versions as unknown[]) {
      if (typeof rawV !== 'object' || rawV === null) continue;
      const v = rawV as Record<string, unknown>;
      if (!isValidSha256(v.derivativeSha256) || typeof v.filename !== 'string') {
        errors.push(`entries[${index}] "${name}": a version record was invalid and skipped`);
        continue;
      }
      const vnum = typeof v.version === 'number' && v.version >= 1 ? Math.floor(v.version) : versions.length + 1;
      versions.push({
        version: vnum,
        filename: v.filename,
        derivativeSha256: (v.derivativeSha256 as string).toLowerCase(),
        sizeBytes: typeof v.sizeBytes === 'number' && Number.isFinite(v.sizeBytes) && v.sizeBytes >= 0 ? v.sizeBytes : 0,
        format: typeof v.format === 'string' ? v.format : '未知',
        importedAt: typeof v.importedAt === 'string' ? v.importedAt : new Date().toISOString(),
        // External data must not point at another entry's IndexedDB blob:
        // regenerate the conventional key. Legitimate exports use exactly
        // this convention (appendVersion/blobKeyFor), so round-trips keep
        // working; only the trusted local record keeps its stored key.
        blobKey: trustLocal && typeof v.blobKey === 'string' ? v.blobKey : blobKeyFor(entryId, vnum),
        partCount: typeof v.partCount === 'number' && Number.isFinite(v.partCount) && v.partCount >= 0 ? v.partCount : null,
        vertexCount: typeof v.vertexCount === 'number' && Number.isFinite(v.vertexCount) && v.vertexCount >= 0 ? v.vertexCount : null,
        triangleCount: typeof v.triangleCount === 'number' && Number.isFinite(v.triangleCount) && v.triangleCount >= 0 ? v.triangleCount : null,
        width: typeof v.width === 'number' && Number.isFinite(v.width) && v.width >= 0 ? v.width : null,
        height: typeof v.height === 'number' && Number.isFinite(v.height) && v.height >= 0 ? v.height : null,
        dxtFormat: typeof v.dxtFormat === 'string' ? v.dxtFormat : null,
      });
    }
  }
  const num = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  const tags = Array.isArray(r.tags)
    ? r.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];

  const claimedCurrent = num(r.currentVersion);
  const currentVersion =
    claimedCurrent !== null && versions.some((v) => v.version === claimedCurrent)
      ? claimedCurrent
      : versions.length
        ? versions[versions.length - 1].version
        : 0;
  return blankEntry({
    id: entryId,
    name,
    originalFilename: str(r.originalFilename),
    type,
    source: str(r.source) ?? '匯入目錄 (imported catalog)',
    identityStatus,
    favorite: r.favorite === true,
    tags,
    originalSha256,
    derivativeSha256,
    derivedFrom: str(r.derivedFrom),
    conversionTool: str(r.conversionTool),
    conversionVersion: str(r.conversionVersion),
    pairingStatus,
    versions,
    currentVersion,
    sizeBytes: num(r.sizeBytes),
    format: str(r.format),
    pairedTextureId: str(r.pairedTextureId),
    width: num(r.width),
    height: num(r.height),
    dxtFormat: str(r.dxtFormat),
    partCount: num(r.partCount),
    vertexCount: num(r.vertexCount),
    triangleCount: num(r.triangleCount),
    // A catalog file carries metadata only; blobs live in IndexedDB on the
    // machine that imported them. hasFile is therefore reset on import
    // unless this is a procedural sample (which needs no file).
    hasFile: trustLocal && r.hasFile === true,
    sample: r.sample === true,
    sampleKind: str(r.sampleKind),
    note: typeof r.note === 'string' ? r.note : '',
    createdAt: str(r.createdAt) ?? undefined,
    updatedAt: str(r.updatedAt) ?? undefined,
  });
}

/**
 * Parse a catalog JSON (our export) or an M009 manifest JSON.
 * Both are `{ entries: [...] }`; manifest entries may use `pairedTexture`
 * (a name) instead of `pairedTextureId`, resolved after all entries load.
 */
export function parseCatalogOrManifest(data: unknown): ValidationResult {
  const errors: string[] = [];
  if (typeof data !== 'object' || data === null) {
    return { ok: false, errors: ['root is not a JSON object'], entries: [] };
  }
  const root = data as Record<string, unknown>;
  if (!Array.isArray(root.entries)) {
    return { ok: false, errors: ['missing "entries" array'], entries: [] };
  }
  const entries: AssetEntry[] = [];
  const rawList = root.entries as unknown[];
  rawList.forEach((raw, i) => {
    const entry = normalizeEntry(raw, i, errors);
    if (entry) entries.push(entry);
  });
  // Resolve manifest-style pairedTexture (name or id) → pairedTextureId.
  rawList.forEach((raw, i) => {
    if (typeof raw !== 'object' || raw === null) return;
    const paired = (raw as ManifestEntry).pairedTexture;
    if (!paired) return;
    const self = entries.find((e) => e.name === (raw as ManifestEntry).name);
    const target = entries.find((e) => e.id === paired || e.name === paired);
    if (self && target) {
      self.pairedTextureId = target.id;
      // A manifest-declared pairing is a claim, not verification: keep an
      // explicit status if given, otherwise CANDIDATE (never auto-VERIFIED).
      if ((raw as ManifestEntry).pairingStatus === undefined && self.pairingStatus === 'UNKNOWN') {
        self.pairingStatus = 'CANDIDATE';
      }
    }
    else if (self) errors.push(`entries[${i}] "${self.name}": pairedTexture "${paired}" not found in file`);
  });
  // De-duplicate ids (keep first, suffix later collisions).
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.id)) e.id = newId();
    seen.add(e.id);
  }
  return { ok: entries.length > 0, errors, entries };
}

/**
 * Merge imported entries into the current catalog by id, then by
 * (name + sha256), then by name for seeded candidates — so re-importing an
 * exported catalog restores favorites/tags/identity without duplicating,
 * and an M009 manifest can enrich the seeded candidate entries.
 * Existing local file attachment (hasFile) is preserved on merge.
 *
 * TRUST BOUNDARY (P1-A): `incoming` is untrusted. CONFIRMED / VERIFIED are
 * human-confirmation states and can never be created by imported data:
 *  - An incoming CONFIRMED/VERIFIED claim is capped at CANDIDATE here as
 *    defense in depth (parseCatalogOrManifest already caps it), with a
 *    warning appended to `warnings`.
 *  - The ONLY way a merged entry ends up CONFIRMED is that the EXISTING
 *    local entry already was CONFIRMED and the incoming record does not
 *    conflict with its identity (same name, same sample flag, and no
 *    conflicting originalSha256). Import never lowers a local human
 *    confirmation; only an explicit in-app user action can do that.
 *  - The ONLY way a merged entry ends up VERIFIED is that the existing
 *    local entry already was VERIFIED for the SAME pairedTextureId AND
 *    the incoming record does not conflict with its identity.
 *    Verification never transfers to a different texture, and never
 *    survives a name/sample/originalSha256 conflict — including when
 *    pairedTextureId is omitted and would otherwise fall back to the
 *    local texture. On identity conflict the merged entry also does
 *    not inherit local file attachment, versions, or hashes: local
 *    evidence must not be re-attributed to a conflicting identity.
 * Consequence (documented limitation): importing an export into a fresh
 * empty catalog cannot retain CONFIRMED/VERIFIED — there is no local
 * human-confirmation record to match against, and a marker inside the
 * JSON would be forgeable. A human must re-confirm in that case.
 */
export function mergeCatalog(
  current: AssetEntry[],
  incoming: AssetEntry[],
  warnings: string[] = [],
): AssetEntry[] {
  const result = current.map((e) => ({ ...e, tags: [...e.tags], versions: e.versions.map((v) => ({ ...v })) }));
  for (const inc of incoming) {
    // Cap untrusted human-confirmation claims regardless of caller.
    let incIdentity = inc.identityStatus;
    if (incIdentity === 'CONFIRMED') {
      incIdentity = 'CANDIDATE';
      warnings.push(
        `"${inc.name}": incoming identityStatus CONFIRMED is not trusted; capped at CANDIDATE ` +
          'unless it matches an existing locally-confirmed entry.',
      );
    }
    let incPairing = inc.pairingStatus;
    if (incPairing === 'VERIFIED') {
      incPairing = 'CANDIDATE';
      warnings.push(
        `"${inc.name}": incoming pairingStatus VERIFIED is not trusted; capped at CANDIDATE ` +
          'unless it matches an existing locally-verified pairing with the same texture.',
      );
    }
    const byId = result.findIndex((e) => e.id === inc.id);
    const byNameSha =
      byId >= 0
        ? byId
        : result.findIndex(
            (e) => e.name === inc.name && inc.derivativeSha256 !== null && e.derivativeSha256 === inc.derivativeSha256,
          );
    const byName =
      byNameSha >= 0 ? byNameSha : result.findIndex((e) => e.name === inc.name && e.sample === inc.sample);
    if (byName >= 0) {
      const existing = result[byName];
      const identityConflict =
        existing.name !== inc.name ||
        existing.sample !== inc.sample ||
        (existing.originalSha256 !== null &&
          inc.originalSha256 !== null &&
          existing.originalSha256 !== inc.originalSha256);
      if (
        (existing.identityStatus === 'CONFIRMED' || existing.pairingStatus === 'VERIFIED') &&
        identityConflict
      ) {
        warnings.push(
          `"${inc.name}": incoming record conflicts with the locally confirmed entry "${existing.name}" ` +
            '(name/sample/originalSha256 mismatch); CONFIRMED/VERIFIED were NOT transferred.',
        );
      }
      const identityStatus: IdentityStatus =
        existing.identityStatus === 'CONFIRMED' && !identityConflict ? 'CONFIRMED' : incIdentity;
      // On identity conflict, do not fall back to the local paired texture:
      // the local pairing (and its VERIFIED state) belongs to the local
      // identity, not to this conflicting incoming record.
      const pairedTextureId =
        inc.pairedTextureId ?? (identityConflict ? null : existing.pairedTextureId);
      let pairingStatus: PairingStatus;
      if (!pairedTextureId) {
        pairingStatus = 'UNKNOWN';
      } else if (
        !identityConflict &&
        existing.pairingStatus === 'VERIFIED' &&
        pairedTextureId === existing.pairedTextureId
      ) {
        pairingStatus = 'VERIFIED';
      } else if (
        !identityConflict &&
        inc.pairedTextureId === null &&
        pairedTextureId === existing.pairedTextureId
      ) {
        // Incoming record says nothing about pairing: keep the local state.
        pairingStatus = existing.pairingStatus;
      } else {
        pairingStatus = incPairing;
      }
      result[byName] = {
        ...inc,
        id: existing.id,
        identityStatus,
        // Local file evidence is not inherited by a conflicting identity.
        hasFile: identityConflict ? false : existing.hasFile,
        // Keep the more specific provenance: an attached-file source beats
        // the generic "awaiting file" seed source, and vice versa.
        source:
          !identityConflict && existing.hasFile && inc.source === M009_SOURCE
            ? existing.source
            : inc.source,
        pairedTextureId,
        pairingStatus,
        // Never lose local versions or a known original hash on merge —
        // unless the incoming identity conflicts, in which case local
        // versions/hashes must not be re-attributed to it.
        versions: identityConflict
          ? inc.versions
          : existing.versions.length >= inc.versions.length
            ? existing.versions
            : inc.versions,
        currentVersion:
          !identityConflict && existing.hasFile ? existing.currentVersion : inc.currentVersion,
        originalSha256: identityConflict
          ? inc.originalSha256
          : (inc.originalSha256 ?? existing.originalSha256),
        derivativeSha256:
          !identityConflict && existing.hasFile ? existing.derivativeSha256 : inc.derivativeSha256,
      };
    } else {
      result.push({
        ...inc,
        identityStatus: incIdentity,
        pairingStatus: inc.pairedTextureId ? incPairing : 'UNKNOWN',
        tags: [...inc.tags],
        versions: inc.versions.map((v) => ({ ...v })),
      });
    }
  }
  return result;
}

/* ---------------- CSV ---------------- */

const CSV_COLUMNS: Array<keyof AssetEntry> = [
  'id',
  'name',
  'originalFilename',
  'type',
  'identityStatus',
  'source',
  'favorite',
  'tags',
  'originalSha256',
  'derivativeSha256',
  'derivedFrom',
  'conversionTool',
  'conversionVersion',
  'pairingStatus',
  'currentVersion',
  'sizeBytes',
  'format',
  'dxtFormat',
  'width',
  'height',
  'partCount',
  'vertexCount',
  'triangleCount',
  'pairedTextureId',
  'hasFile',
  'sample',
  'note',
];

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = Array.isArray(value) ? value.join(';') : String(value);
  // Spreadsheet formula injection: a manifest-supplied cell starting with
  // =, +, -, @ (or tab/CR) must not execute when the CSV is opened.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function catalogToCsv(entries: AssetEntry[]): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const e of entries) {
    lines.push(CSV_COLUMNS.map((col) => csvCell(col === 'currentVersion' ? `${e.currentVersion}/${e.versions.length}` : e[col])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

/* ---------------- formatting helpers ---------------- */

export function formatBytes(bytes: number | null): string {
  if (bytes === null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatCount(n: number | null): string {
  return n === null ? '—' : n.toLocaleString('en-US');
}
