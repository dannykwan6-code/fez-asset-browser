/**
 * MUSE-06 — FEZ Asset Browser core types.
 *
 * Identity policy (mission-critical): an asset's identity is NEVER guessed.
 *  - UNKNOWN   : we have a file/entry but no claimed identity at all.
 *  - CANDIDATE : a name/identity has been suggested (e.g. by M009) but not
 *                confirmed by a human looking at the actual asset.
 *  - CONFIRMED : a human user explicitly confirmed the identity in this tool.
 * Only the user can move an entry to CONFIRMED.
 */

export type AssetType = 'character' | 'weapon' | 'texture' | 'unknown';
/** Pairing confidence. Name similarity can NEVER produce VERIFIED. */
export type PairingStatus = 'VERIFIED' | 'CANDIDATE' | 'UNKNOWN';
export const PAIRING_STATUSES: PairingStatus[] = ['VERIFIED', 'CANDIDATE', 'UNKNOWN'];

/** One imported file version of an entry. Old versions are never overwritten. */
export interface AssetVersion {
  version: number;
  filename: string;
  /** SHA-256 of THIS (converted/imported) file. Never the original's hash. */
  derivativeSha256: string;
  sizeBytes: number;
  format: string;
  importedAt: string;
  /** IndexedDB key holding this version's blob. */
  blobKey: string;
  partCount: number | null;
  vertexCount: number | null;
  triangleCount: number | null;
  width: number | null;
  height: number | null;
  dxtFormat: string | null;
}
export type IdentityStatus = 'UNKNOWN' | 'CANDIDATE' | 'CONFIRMED';

export const ASSET_TYPES: AssetType[] = ['character', 'weapon', 'texture', 'unknown'];
export const IDENTITY_STATUSES: IdentityStatus[] = ['UNKNOWN', 'CANDIDATE', 'CONFIRMED'];

export interface AssetEntry {
  /** Stable local id (not a FEZ identifier). */
  id: string;
  /** Display name. For seeded M009 candidates this is the original candidate name, verbatim. */
  name: string;
  /** Original filename exactly as imported, or null while awaiting a file. Never renamed. */
  originalFilename: string | null;
  type: AssetType;
  /** Provenance, preserved verbatim through export/import. */
  source: string;
  identityStatus: IdentityStatus;
  favorite: boolean;
  tags: string[];
  /**
   * SHA-256 of the ORIGINAL FEZ file (MDL/TEX/PAK), supplied only by a real
   * original file record or an M009 manifest. Null until then — a converted
   * file's hash must NEVER be presented as the original's hash.
   */
  originalSha256: string | null;
  /** SHA-256 of the currently attached converted/imported file (GLB/PNG/DDS). */
  derivativeSha256: string | null;
  /** Original entry/name this converted file was derived from, if known. */
  derivedFrom: string | null;
  /** Conversion tool name; null = UNKNOWN (never invented). */
  conversionTool: string | null;
  /** Conversion tool version; null = UNKNOWN (never invented). */
  conversionVersion: string | null;
  /** Confidence of the model↔texture pairing. Only the user sets VERIFIED. */
  pairingStatus: PairingStatus;
  /** All imported file versions, oldest first. Never silently overwritten. */
  versions: AssetVersion[];
  /** Currently previewed version number (1-based), 0 = no file yet. */
  currentVersion: number;
  sizeBytes: number | null;
  /** Container/format label: GLB, glTF, PNG, JPG, WEBP, DDS, SAMPLE… */
  format: string | null;
  /** For models: id of the paired texture entry. For textures: null (reverse lookup). */
  pairedTextureId: string | null;
  width: number | null;
  height: number | null;
  /** DDS FourCC-derived label, e.g. DXT1 / DXT3 / DXT5. */
  dxtFormat: string | null;
  partCount: number | null;
  vertexCount: number | null;
  triangleCount: number | null;
  /** True when a real file blob is stored (IndexedDB) for this entry. */
  hasFile: boolean;
  /** True for built-in procedural samples — these are NOT FEZ assets. */
  sample: boolean;
  /** Which procedural sample to build, when sample === true. */
  sampleKind: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogFile {
  format: 'fez-asset-browser-catalog';
  version: 1;
  exportedAt: string;
  note: string;
  entries: AssetEntry[];
}

/** M009 manifest entry — the interchange format Antigravity/M009 can emit. */
export interface ManifestEntry {
  name: string;
  type?: AssetType;
  source?: string;
  sha256?: string | null;
  identityStatus?: IdentityStatus;
  tags?: string[];
  /** Name (or id) of the paired texture entry. */
  pairedTexture?: string | null;
  pairingStatus?: PairingStatus;
  /** SHA-256 of the ORIGINAL MDL/TEX/PAK file (not the converted file). */
  originalSha256?: string | null;
  /** SHA-256 of the converted GLB/PNG/DDS derivative. */
  derivativeSha256?: string | null;
  derivedFrom?: string | null;
  conversionTool?: string | null;
  conversionVersion?: string | null;
  originalFilename?: string | null;
  note?: string;
}

export interface ManifestFile {
  format?: string;
  version?: number;
  entries: ManifestEntry[];
}

export interface CatalogFilter {
  query: string;
  /** 'all' | AssetType | 'favorite' */
  tab: string;
  identityStatus: 'all' | IdentityStatus;
  source: string; // 'all' or exact source string
  onlyWithFile: boolean;
}

export function newId(prefix = 'asset'): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function blankEntry(partial: Partial<AssetEntry> & { name: string }): AssetEntry {
  const now = new Date().toISOString();
  return {
    id: partial.id ?? newId(),
    name: partial.name,
    originalFilename: partial.originalFilename ?? null,
    type: partial.type ?? 'unknown',
    source: partial.source ?? '手動匯入 (manual import)',
    // Identity is never guessed: default UNKNOWN unless explicitly supplied.
    identityStatus: partial.identityStatus ?? 'UNKNOWN',
    favorite: partial.favorite ?? false,
    tags: partial.tags ? [...partial.tags] : [],
    originalSha256: partial.originalSha256 ?? null,
    derivativeSha256: partial.derivativeSha256 ?? null,
    derivedFrom: partial.derivedFrom ?? null,
    conversionTool: partial.conversionTool ?? null,
    conversionVersion: partial.conversionVersion ?? null,
    pairingStatus: partial.pairingStatus ?? 'UNKNOWN',
    versions: partial.versions ? partial.versions.map((v) => ({ ...v })) : [],
    currentVersion: partial.currentVersion ?? 0,
    sizeBytes: partial.sizeBytes ?? null,
    format: partial.format ?? null,
    pairedTextureId: partial.pairedTextureId ?? null,
    width: partial.width ?? null,
    height: partial.height ?? null,
    dxtFormat: partial.dxtFormat ?? null,
    partCount: partial.partCount ?? null,
    vertexCount: partial.vertexCount ?? null,
    triangleCount: partial.triangleCount ?? null,
    hasFile: partial.hasFile ?? false,
    sample: partial.sample ?? false,
    sampleKind: partial.sampleKind ?? null,
    note: partial.note ?? '',
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
  };
}
