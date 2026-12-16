/**
 * MUSE-06 — FEZ Asset Browser (independent tool; does not modify the
 * FEZ-Reborn main game, M009/M010, or MUSE-04/05/07).
 *
 * Workflow: M009 decodes on the user's PC → GLB/PNG/DDS + manifest JSON
 * arrive here → attach files to CANDIDATE entries → browse / compare /
 * pair textures / tag / favorite → export catalog. Identity is never
 * guessed: UNKNOWN/CANDIDATE until the user confirms.
 */
import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetEntry, AssetVersion, CatalogFilter, IdentityStatus, AssetType, PairingStatus } from './types';
import { blankEntry } from './types';
import {
  M009_PENDING_NOTE,
  addTag,
  catalogToCsv,
  distinctSources,
  exportCatalog,
  filterCatalog,
  formatBytes,
  formatCount,
  mergeCatalog,
  modelsPairedWith,
  pairTexture,
  appendVersion,
  applyPairingSuggestions,
  currentVersionOf,
  selectVersion,
  setPairingStatus,
  suggestPairing,
  parseCatalogOrManifest,
  removeTag,
  seedCatalog,
  setIdentityStatus,
  toggleFavorite,
} from './catalog';
import { classifyFile } from './adapters';
import { decodeDds, parseDdsHeader } from './dds';
import { sha256Hex } from './sha';
import {
  clearCatalogStorage,
  deleteBlob,
  getBlob,
  loadCatalog,
  putBlob,
  saveCatalog,
} from './storage';
import {
  buildSampleModel,
  buildSampleTextureCanvas,
  computeModelStats,
  sampleTexture,
} from './samples';
import { Viewer, texturePreviewPlane, type ViewPreset } from './viewer';
import {
  TYPE_LABEL,
  assetCardHtml,
  autotestItemHtml,
  badgesHtml,
  compareRowHtml,
  escapeHtml,
  metaRowHtml,
  optionHtml,
  tagChipHtml,
  versionRowHtml,
} from './html';

/* ---------------- state ---------------- */

let entries: AssetEntry[] = loadCatalog() ?? seedCatalog();
let selectedId: string | null = entries[0]?.id ?? null;
let compareOn = false;
let compareAId: string | null = null;
let compareBId: string | null = null;
const filter: CatalogFilter = {
  query: '',
  tab: 'all',
  identityStatus: 'all',
  source: 'all',
  onlyWithFile: false,
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const viewerA = new Viewer($('viewport-a'));
let viewerB: Viewer | null = null;

const thumbUrls = new Map<string, string>();

function entryById(id: string | null): AssetEntry | null {
  return entries.find((e) => e.id === id) ?? null;
}
function selected(): AssetEntry | null {
  return entryById(selectedId);
}
function persist(): void {
  saveCatalog(entries);
}
function setStatus(message: string, isError = false): void {
  const bar = $('status-bar');
  bar.textContent = message;
  bar.classList.toggle('error', isError);
}

/* ---------------- catalog list ---------------- */

function renderSourceFilter(): void {
  const select = $<HTMLSelectElement>('filter-source');
  const current = filter.source;
  select.innerHTML =
    '<option value="all">全部</option>' +
    distinctSources(entries).map((src) => optionHtml(src, src)).join('');
  select.value = distinctSources(entries).includes(current) ? current : 'all';
  filter.source = select.value;
}

function renderList(): void {
  renderSourceFilter();
  const visible = filterCatalog(entries, filter);
  $('catalog-count').textContent =
    `顯示 ${visible.length} / ${entries.length} 個素材` +
    `（已有檔案 ${entries.filter((e) => e.hasFile).length} · 等待檔案 ${
      entries.filter((e) => !e.hasFile && !e.sample).length
    } · 收藏 ${entries.filter((e) => e.favorite).length}）`;
  $('catalog-list').innerHTML = visible.map((e) => assetCardHtml(e, e.id === selectedId)).join('');
  document.querySelectorAll<HTMLButtonElement>('.asset-card').forEach((card) => {
    card.addEventListener('click', () => selectEntry(card.dataset.id!));
  });
}

/* ---------------- loading content into a viewport ---------------- */

interface LoadedContent {
  object: THREE.Object3D | null;
  emptyMessage: string | null;
  /** Texture to apply on top of a model (pairing), if any. */
  pairedTexture: THREE.Texture | null;
}

function blobKeyOf(entry: AssetEntry, version?: AssetVersion | null): string {
  return (version ?? currentVersionOf(entry))?.blobKey || entry.id;
}

async function loadTextureObject(entry: AssetEntry, version?: AssetVersion | null): Promise<THREE.Texture | null> {
  if (entry.sample && entry.sampleKind) return sampleTexture(entry.sampleKind);
  const blob = await getBlob(blobKeyOf(entry, version));
  if (!blob) return null;
  const buffer = await blob.arrayBuffer();
  if (entry.format === 'DDS') {
    const decoded = decodeDds(buffer); // throws with a clear message if unsupported
    const canvas = document.createElement('canvas');
    canvas.width = decoded.width;
    canvas.height = decoded.height;
    const ctx = canvas.getContext('2d')!;
    ctx.putImageData(
      new ImageData(decoded.rgba as Uint8ClampedArray<ArrayBuffer>, decoded.width, decoded.height),
      0,
      0,
    );
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }
  const url = URL.createObjectURL(blob);
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  } finally {
    // TextureLoader keeps its own image reference; safe to revoke after load.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function loadModelObject(entry: AssetEntry, version?: AssetVersion | null): Promise<THREE.Object3D | null> {
  if (entry.sample && entry.sampleKind) return buildSampleModel(entry.sampleKind);
  const blob = await getBlob(blobKeyOf(entry, version));
  if (!blob) return null;
  const buffer = await blob.arrayBuffer();
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buffer, '');
  return gltf.scene;
}

async function loadEntryContent(entry: AssetEntry, versionOverride?: AssetVersion | null): Promise<LoadedContent> {
  if (entry.type === 'texture') {
    if (!entry.sample && !entry.hasFile) {
      return { object: null, emptyMessage: awaitingMessage(entry), pairedTexture: null };
    }
    const tex = await loadTextureObject(entry, versionOverride);
    if (!tex) return { object: null, emptyMessage: '找不到已儲存的貼圖檔案（IndexedDB），請重新附加。', pairedTexture: null };
    return {
      object: texturePreviewPlane(tex, versionOverride?.width ?? entry.width ?? 256, versionOverride?.height ?? entry.height ?? 256),
      emptyMessage: null,
      pairedTexture: null,
    };
  }
  // model-ish (character / weapon / unknown)
  if (!entry.sample && !entry.hasFile) {
    return { object: null, emptyMessage: awaitingMessage(entry), pairedTexture: null };
  }
  const model = await loadModelObject(entry, versionOverride);
  if (!model) return { object: null, emptyMessage: '找不到已儲存的模型檔案（IndexedDB），請重新附加。', pairedTexture: null };
  let pairedTexture: THREE.Texture | null = null;
  const paired = entryById(entry.pairedTextureId);
  if (paired) {
    try {
      pairedTexture = await loadTextureObject(paired);
    } catch {
      pairedTexture = null;
    }
  }
  return { object: model, emptyMessage: null, pairedTexture };
}

function awaitingMessage(entry: AssetEntry): string {
  return (
    `「${entry.name}」等待檔案匯入\n` +
    `來源：${entry.source}\n身份：${entry.identityStatus}（未確認）\n\n` +
    '把 M009 解碼後的 GLB / PNG / DDS 拖放到此處，\n或用右邊「附加檔案到此條目」。'
  );
}

async function showInViewer(viewer: Viewer, pane: 'a' | 'b', entry: AssetEntry | null, versionOverride?: AssetVersion | null): Promise<void> {
  const label = $(`label-${pane}`);
  const empty = $(`empty-${pane}`);
  if (!entry) {
    label.textContent = '—';
    viewer.setContent(null);
    empty.hidden = false;
    empty.textContent = '未選擇素材';
    return;
  }
  label.textContent =
    `${pane === 'b' || compareOn ? `${pane.toUpperCase()} · ` : ''}${entry.name}` +
    `${versionOverride ? ` v${versionOverride.version}` : entry.versions.length > 1 ? ` v${entry.currentVersion}` : ''}` +
    `　[${entry.identityStatus}]${entry.sample ? '　SAMPLE_NOT_FEZ' : ''}`;
  try {
    const { object, emptyMessage, pairedTexture } = await loadEntryContent(entry, versionOverride);
    viewer.setContent(object);
    if (object && pairedTexture) viewer.applyTextureToContent(pairedTexture);
    viewer.setWireframe($<HTMLInputElement>('wireframe').checked);
    empty.hidden = object !== null;
    empty.textContent = emptyMessage ?? '';
    // Refresh stored stats from the real geometry when we have it.
    if (object && entry.type !== 'texture' && (entry.partCount === null || entry.sample)) {
      const stats = computeModelStats(object);
      const idx = entries.findIndex((e) => e.id === entry.id);
      if (idx >= 0) {
        entries[idx] = {
          ...entries[idx],
          partCount: stats.partCount,
          vertexCount: stats.vertexCount,
          triangleCount: stats.triangleCount,
        };
        persist();
        if (entry.id === selectedId) renderInspector();
        renderCompareStats();
      }
    }
  } catch (err) {
    viewer.setContent(null);
    empty.hidden = false;
    empty.textContent = `載入失敗：${err instanceof Error ? err.message : String(err)}`;
  }
}

/* ---------------- inspector ---------------- */

async function thumbnailUrl(entry: AssetEntry): Promise<string | null> {
  if (entry.type !== 'texture') return null;
  if (entry.sample && entry.sampleKind) {
    return buildSampleTextureCanvas(entry.sampleKind).toDataURL('image/png');
  }
  if (!entry.hasFile) return null;
  const cached = thumbUrls.get(entry.id);
  if (cached) return cached;
  const blob = await getBlob(blobKeyOf(entry));
  if (!blob) return null;
  let url: string;
  if (entry.format === 'DDS') {
    try {
      const decoded = decodeDds(await blob.arrayBuffer());
      const canvas = document.createElement('canvas');
      canvas.width = decoded.width;
      canvas.height = decoded.height;
      canvas
        .getContext('2d')!
        .putImageData(
          new ImageData(decoded.rgba as Uint8ClampedArray<ArrayBuffer>, decoded.width, decoded.height),
          0,
          0,
        );
      url = canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  } else {
    url = URL.createObjectURL(blob);
  }
  thumbUrls.set(entry.id, url);
  return url;
}

async function renderInspector(): Promise<void> {
  const e = selected();
  $('inspector-empty').hidden = e !== null;
  $('inspector').hidden = e === null;
  if (!e) return;
  $('insp-name').textContent = e.name;
  $('insp-badges').innerHTML = `<div class="badges">${badgesHtml(e)}</div>`;

  const rows: string[] = [];
  rows.push(metaRowHtml('原始檔名', e.originalFilename ?? '（等待檔案）'));
  rows.push(metaRowHtml('來源', e.source));
  rows.push(metaRowHtml('身份狀態', e.identityStatus + (e.identityStatus === 'CONFIRMED' ? '（用戶確認）' : '（未確認，勿當定案）')));
  rows.push(metaRowHtml('格式', e.format ?? '—'));
  if (e.dxtFormat) rows.push(metaRowHtml('DDS 壓縮', e.dxtFormat));
  if (e.width || e.height) rows.push(metaRowHtml('尺寸', `${e.width ?? '?'} × ${e.height ?? '?'} px`));
  rows.push(metaRowHtml('檔案大小', formatBytes(e.sizeBytes)));
  rows.push(metaRowHtml('原始 SHA-256', e.originalSha256 ?? 'UNKNOWN（未提供）', true));
  rows.push(metaRowHtml('轉換檔 SHA-256', e.derivativeSha256 ?? '（未有檔案）', true));
  rows.push(metaRowHtml('衍生自 derived-from', e.derivedFrom ?? 'UNKNOWN'));
  rows.push(metaRowHtml('轉換工具', e.conversionTool ? `${e.conversionTool}${e.conversionVersion ? ' ' + e.conversionVersion : ''}` : 'UNKNOWN'));
  if (e.pairedTextureId) rows.push(metaRowHtml('配對狀態', e.pairingStatus));
  if (e.versions.length) rows.push(metaRowHtml('目前版本', `v${e.currentVersion} / 共 ${e.versions.length} 版`));
  if (e.type !== 'texture') {
    rows.push(metaRowHtml('部件數 parts', formatCount(e.partCount)));
    rows.push(metaRowHtml('頂點 vertices', formatCount(e.vertexCount)));
    rows.push(metaRowHtml('三角面 triangles', formatCount(e.triangleCount)));
  }
  rows.push(metaRowHtml('本機檔案', e.sample ? '程序範例（無需檔案）' : e.hasFile ? '已儲存於 IndexedDB' : '未附加'));
  $('insp-meta').innerHTML = rows.join('');

  const thumb = await thumbnailUrl(e);
  $('insp-thumb-wrap').hidden = thumb === null;
  if (thumb) $<HTMLImageElement>('insp-thumb').src = thumb;

  $('btn-favorite').textContent = e.favorite ? '★ 已收藏（按此取消）' : '☆ 收藏';
  $<HTMLSelectElement>('insp-identity').value = e.identityStatus;
  $<HTMLSelectElement>('insp-type').value = e.type;
  $<HTMLTextAreaElement>('insp-note').value = e.note;

  // Pairing select (models pair a texture; textures show reverse lookup).
  const pairingField = $('pairing-field');
  const pairing = $<HTMLSelectElement>('insp-pairing');
  if (e.type === 'texture') {
    pairingField.hidden = true;
    const models = modelsPairedWith(entries, e.id);
    $('paired-models').textContent = models.length
      ? `已被配對到模型：${models.map((m) => m.name).join('、')}`
      : '未被任何模型配對。';
  } else {
    pairingField.hidden = false;
    $('paired-models').textContent = '';
    const textures = entries.filter((t) => t.type === 'texture');
    pairing.innerHTML =
      '<option value="">（無配對貼圖）</option>' +
      textures.map((t) => optionHtml(t.id, `${t.name} [${t.identityStatus}]`)).join('');
    pairing.value = e.pairedTextureId ?? '';
  }

  $('tag-list').innerHTML =
    e.tags.map((t) => tagChipHtml(t)).join('') ||
    '<span style="color:#77839c">（無標籤）</span>';
  document.querySelectorAll<HTMLButtonElement>('#tag-list button').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateEntry(e.id, (cur) => removeTag(cur, btn.dataset.tag!));
    });
  });

  // Pairing status + provenance fields.
  $('pairing-status-field').hidden = e.type === 'texture';
  $<HTMLSelectElement>('insp-pairing-status').value = e.pairingStatus;
  $<HTMLInputElement>('insp-original-sha').value = e.originalSha256 ?? '';
  $<HTMLInputElement>('insp-derived-from').value = e.derivedFrom ?? '';
  $<HTMLInputElement>('insp-conversion-tool').value = e.conversionTool ?? '';
  $<HTMLInputElement>('insp-conversion-version').value = e.conversionVersion ?? '';

  // Version history.
  const vlist = $('version-list');
  if (!e.versions.length) {
    vlist.innerHTML = '<span style="color:#77839c">（未有檔案版本；附加檔案後會建立 v1）</span>';
  } else {
    vlist.innerHTML = [...e.versions].reverse().map((v) => versionRowHtml(v, e.currentVersion, e.versions.length)).join('');
    vlist.querySelectorAll<HTMLButtonElement>('[data-version-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vn = Number(btn.dataset.versionPreview);
        entries = entries.map((x) => (x.id === e.id ? selectVersion(x, vn) : x));
        persist();
        thumbUrls.delete(e.id);
        renderAll(true);
        setStatus(`「${e.name}」切換預覽到 v${vn}（其他版本保留）。`);
      });
    });
    vlist.querySelectorAll<HTMLButtonElement>('[data-version-compare]').forEach((btn) => {
      btn.addEventListener('click', () => void compareVersions(e.id, Number(btn.dataset.versionCompare)));
    });
  }
}

/** Side-by-side: current version (A) vs another version (B) of same entry. */
let compareBVersion: AssetVersion | null = null;
async function compareVersions(entryId: string, otherVersion: number): Promise<void> {
  const entry = entryById(entryId);
  if (!entry) return;
  compareBVersion = entry.versions.find((v) => v.version === otherVersion) ?? null;
  compareAId = entryId;
  compareBId = entryId;
  if (!compareOn) await setCompareMode(true);
  compareAId = entryId;
  compareBId = entryId;
  renderComparePickers();
  renderCompareStats();
  await showInViewer(viewerA, 'a', entry);
  if (viewerB) await showInViewer(viewerB, 'b', entry, compareBVersion);
  setStatus(`版本比較：A = 「${entry.name}」v${entry.currentVersion}，B = v${otherVersion}。`);
}

function updateEntry(id: string, fn: (e: AssetEntry) => AssetEntry): void {
  entries = entries.map((e) => (e.id === id ? fn(e) : e));
  persist();
  renderAll(false);
}

function renderAll(reloadViewer = true): void {
  renderList();
  void renderInspector();
  renderComparePickers();
  renderCompareStats();
  if (reloadViewer) {
    void showInViewer(viewerA, 'a', compareOn ? entryById(compareAId) : selected());
    if (compareOn && viewerB) void showInViewer(viewerB, 'b', entryById(compareBId), compareBVersion);
  }
}

function selectEntry(id: string): void {
  selectedId = id;
  if (compareOn && !compareAId) compareAId = id;
  renderList();
  void renderInspector();
  if (!compareOn) void showInViewer(viewerA, 'a', selected());
}

/* ---------------- comparison ---------------- */

function ensureViewerB(): Viewer {
  if (!viewerB) {
    viewerB = new Viewer($('viewport-b'));
    wireSync(viewerA, viewerB);
    wireSync(viewerB, viewerA);
  }
  return viewerB;
}
function wireSync(from: Viewer, to: Viewer): void {
  const prev = from.onCameraChange;
  from.onCameraChange = () => {
    prev?.();
    if (compareOn && $<HTMLInputElement>('sync-camera').checked) to.copyCameraFrom(from);
  };
}

function modelEntries(): AssetEntry[] {
  return entries.filter((e) => e.type !== 'texture');
}

function renderComparePickers(): void {
  if (!compareOn) return;
  const models = modelEntries();
  for (const [id, current] of [
    ['compare-a', compareAId],
    ['compare-b', compareBId],
  ] as const) {
    const select = $<HTMLSelectElement>(id);
    select.innerHTML = models
      .map((m) => optionHtml(m.id, `${m.name} [${m.identityStatus}]${m.hasFile || m.sample ? '' : '（等待檔案）'}`))
      .join('');
    if (current && models.some((m) => m.id === current)) select.value = current;
  }
}

function renderCompareStats(): void {
  const wrap = $('compare-stats');
  wrap.hidden = !compareOn;
  if (!compareOn) return;
  const a = entryById(compareAId);
  const b = entryById(compareBId);
  if (!a || !b) {
    wrap.textContent = '選擇兩個模型進行比較。';
    return;
  }
  const row = compareRowHtml;
  const pairedName = (e: AssetEntry) => { const n = entryById(e.pairedTextureId)?.name; return n ? `${n} [${e.pairingStatus}]` : '（無）'; };
  wrap.innerHTML = `<table>
    <tr><th></th><td><strong>A · ${escapeHtml(a.name)}</strong></td><td><strong>B · ${escapeHtml(b.name)}</strong></td></tr>
    ${row('身份', a.identityStatus, b.identityStatus)}
    ${row('分類', TYPE_LABEL[a.type] ?? '未分類', TYPE_LABEL[b.type] ?? '未分類')}
    ${row('來源', a.source, b.source)}
    ${row('原始檔名', a.originalFilename ?? '（等待檔案）', b.originalFilename ?? '（等待檔案）')}
    ${row('格式', a.format ?? '—', b.format ?? '—')}
    ${row('部件數', formatCount(a.partCount), formatCount(b.partCount))}
    ${row('頂點', formatCount(a.vertexCount), formatCount(b.vertexCount))}
    ${row('三角面', formatCount(a.triangleCount), formatCount(b.triangleCount))}
    ${row('檔案大小', formatBytes(a.sizeBytes), formatBytes(b.sizeBytes))}
    ${row('配對貼圖', pairedName(a), pairedName(b))}
    ${row('原始 SHA-256', a.originalSha256 ? a.originalSha256.slice(0, 16) + '…' : 'UNKNOWN', b.originalSha256 ? b.originalSha256.slice(0, 16) + '…' : 'UNKNOWN')}
    ${row('轉換檔 SHA-256', a.derivativeSha256 ? a.derivativeSha256.slice(0, 16) + '…' : '—', b.derivativeSha256 ? b.derivativeSha256.slice(0, 16) + '…' : '—')}
    ${row('配對狀態', a.pairedTextureId ? a.pairingStatus : '（無配對）', b.pairedTextureId ? b.pairingStatus : '（無配對）')}
    ${row('版本', a.versions.length ? `v${a.currentVersion}/${a.versions.length}` : '—', b.versions.length ? `v${b.currentVersion}/${b.versions.length}` : '—')}
  </table>`;
}

async function setCompareMode(on: boolean): Promise<void> {
  compareOn = on;
  $('btn-compare').setAttribute('aria-pressed', String(on));
  $('pane-b').hidden = !on;
  $('compare-pickers').hidden = !on;
  $('sync-wrap').hidden = !on;
  if (on) {
    const models = modelEntries();
    const withContent = models.filter((m) => m.hasFile || m.sample);
    compareAId = (selected() && selected()!.type !== 'texture' ? selectedId : withContent[0]?.id) ?? models[0]?.id ?? null;
    compareBId =
      withContent.find((m) => m.id !== compareAId)?.id ??
      models.find((m) => m.id !== compareAId)?.id ??
      null;
    ensureViewerB();
  }
  // Let layout settle before measuring viewports.
  requestAnimationFrame(() => {
    viewerA.resize();
    viewerB?.resize();
    renderAll(true);
  });
  setStatus(on ? '比較模式：左右並排兩個模型，可同步鏡頭。' : '已離開比較模式。');
}

/* ---------------- import pipeline ---------------- */

export interface ImportSummary {
  added: AssetEntry[];
  updated: AssetEntry[];
  messages: string[];
  errors: string[];
}

async function imageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(blob);
  const dims = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return dims;
}

/**
 * The real import pipeline (file picker, drag-drop, attach, and autotest
 * all go through here). Computes SHA-256, parses model stats / texture
 * dimensions / DDS header, stores the blob in IndexedDB, and creates or
 * updates catalog entries. Identity is never guessed: new entries are
 * UNKNOWN; attaching to a CANDIDATE keeps CANDIDATE.
 */
async function importFiles(
  files: File[],
  options: { attachToId?: string; sourceLabel?: string } = {},
): Promise<ImportSummary> {
  const summary: ImportSummary = { added: [], updated: [], messages: [], errors: [] };
  for (const file of files) {
    const classified = classifyFile(file.name);
    if (classified.kind === 'raw-fez' || classified.kind === 'unsupported') {
      summary.errors.push(classified.refusal ?? `不支援：${file.name}`);
      continue;
    }
    try {
      const buffer = await file.arrayBuffer();
      if (classified.kind === 'manifest') {
        const data = JSON.parse(new TextDecoder().decode(buffer));
        const result = parseCatalogOrManifest(data);
        if (!result.ok) {
          summary.errors.push(`「${file.name}」不是有效的目錄/manifest：${result.errors.join('；')}`);
          continue;
        }
        const before = entries.length;
        const mergeWarnings: string[] = [];
        entries = mergeCatalog(entries, result.entries, mergeWarnings);
        const warnings = [...result.errors, ...mergeWarnings];
        summary.messages.push(
          `已匯入目錄/manifest「${file.name}」：${result.entries.length} 條（目錄 ${before} → ${entries.length} 條）` +
            (warnings.length ? `；警告：${warnings.join('；')}` : ''),
        );
        summary.updated.push(...result.entries);
        continue;
      }

      const sha = await sha256Hex(buffer);
      const baseName = file.name.replace(/\.[^.]+$/, '');

      // Parse the converted file (stats/dimensions) before touching catalog.
      const fileInfo: {
        partCount: number | null; vertexCount: number | null; triangleCount: number | null;
        width: number | null; height: number | null; dxtFormat: string | null;
      } = { partCount: null, vertexCount: null, triangleCount: null, width: null, height: null, dxtFormat: null };
      if (classified.kind === 'model') {
        const gltf = await new GLTFLoader().parseAsync(buffer.slice(0), '');
        const stats = computeModelStats(gltf.scene);
        fileInfo.partCount = stats.partCount;
        fileInfo.vertexCount = stats.vertexCount;
        fileInfo.triangleCount = stats.triangleCount;
      } else if (classified.kind === 'texture' && classified.format === 'DDS') {
        const info = parseDdsHeader(buffer);
        fileInfo.width = info.width;
        fileInfo.height = info.height;
        fileInfo.dxtFormat = info.isDxt ? info.formatLabel : null;
        if (!info.isDxt) {
          summary.messages.push(`「${file.name}」DDS 格式 ${info.formatLabel}：metadata 已記錄，預覽解碼暫只支援 DXT1/3/5。`);
        }
      } else if (classified.kind === 'texture') {
        const dims = await imageDimensions(file);
        fileInfo.width = dims.width;
        fileInfo.height = dims.height;
      }

      // Identical bytes already catalogued anywhere → explicit dedupe
      // notice, no silent overwrite and no duplicate version.
      const identical = entries.find(
        (e) => !e.sample && e.versions.some((v) => v.derivativeSha256 === sha),
      );
      if (identical && !options.attachToId) {
        selectedId = identical.id;
        summary.messages.push(
          `「${file.name}」與「${identical.name}」已儲存版本內容完全相同（轉換檔 SHA-256 ${sha.slice(0, 12)}…），已去重，唔建立新版本。`,
        );
        continue;
      }

      // Target entry: explicit attach > same original filename > same base
      // name (duplicate import becomes a NEW VERSION of that entry).
      const target =
        entryById(options.attachToId ?? null) ??
        entries.find((e) => !e.sample && e.originalFilename === file.name) ??
        entries.find((e) => !e.sample && e.name === baseName) ??
        null;

      let entry: AssetEntry;
      if (target) {
        const { entry: versioned, version, duplicateOf } = appendVersion(target, {
          filename: file.name,
          derivativeSha256: sha,
          sizeBytes: file.size,
          format: classified.format,
          ...fileInfo,
        });
        if (duplicateOf) {
          selectedId = target.id;
          summary.messages.push(
            `「${file.name}」與「${target.name}」v${duplicateOf.version} 內容完全相同（轉換檔 SHA-256 ${sha.slice(0, 12)}…），已去重，唔建立新版本。`,
          );
          continue;
        }
        entry = {
          ...versioned,
          // Identity + original hash are preserved; attaching a converted
          // file fills ONLY the derivative hash/version + provenance.
          source: target.source.includes('file not yet imported')
            ? `M009 (Antigravity) — 已附加轉換檔 ${file.name}`
            : target.source,
          derivedFrom: target.derivedFrom ?? (target.identityStatus === 'CANDIDATE' ? target.name : null),
          tags: target.tags.filter((t) => t !== 'awaiting-file'),
        };
        entries = entries.map((e) => (e.id === entry.id ? entry : e));
        await putBlob(version.blobKey, file);
        summary.updated.push(entry);
        summary.messages.push(
          version.version > 1
            ? `「${file.name}」已作為「${entry.name}」v${version.version} 匯入（舊版保留，唔覆蓋）[${entry.identityStatus}]，轉換檔 SHA-256 ${sha.slice(0, 12)}…`
            : `已附加轉換檔「${file.name}」到「${entry.name}」[${entry.identityStatus}]，轉換檔 SHA-256 ${sha.slice(0, 12)}…（原始 SHA-256 仍為 ${entry.originalSha256 ? 'manifest 提供值' : 'UNKNOWN'}）`,
        );
      } else {
        const created = blankEntry({
          name: baseName,
          type: classified.suggestedType,
          source: options.sourceLabel ?? '手動匯入 (manual import)',
          identityStatus: 'UNKNOWN',
          note: '手動匯入的轉換檔，身份未確認。原始 SHA-256 未提供（UNKNOWN），轉換工具 UNKNOWN。',
        });
        const { entry: versioned, version } = appendVersion(created, {
          filename: file.name,
          derivativeSha256: sha,
          sizeBytes: file.size,
          format: classified.format,
          ...fileInfo,
        });
        entry = versioned;
        entries = [...entries, entry];
        await putBlob(version.blobKey, file);
        summary.added.push(entry);
        summary.messages.push(
          `已匯入轉換檔「${file.name}」為新條目 [UNKNOWN]，轉換檔 SHA-256 ${sha.slice(0, 12)}…`,
        );
      }
      thumbUrls.delete(entry.id);
      selectedId = entry.id;

      // Name-similarity pairing suggestions: CANDIDATE at most, never
      // VERIFIED. Run for all unpaired models so a texture arriving after
      // its model still gets suggested (and vice versa).
      const suggestionResult = applyPairingSuggestions(entries);
      if (suggestionResult.suggested.length) {
        entries = suggestionResult.entries;
        summary.messages.push(
          `按名稱相似建議配對：${suggestionResult.suggested.join('、')} — 狀態 CANDIDATE（未驗證，請親自核對後先標 VERIFIED）。`,
        );
      }
    } catch (err) {
      const hint =
        classified.format === 'glTF'
          ? '（.gltf 若引用外部 .bin/貼圖，瀏覽器無法一併讀取；請改用單檔 .glb）'
          : '';
      summary.errors.push(
        `匯入「${file.name}」失敗：${err instanceof Error ? err.message : String(err)}${hint}`,
      );
    }
  }
  persist();
  renderAll(true);
  const all = [...summary.messages, ...summary.errors];
  if (all.length) setStatus(all.join('\n'), summary.errors.length > 0 && summary.messages.length === 0);
  return summary;
}

/* ---------------- export ---------------- */

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportJsonText(): string {
  return JSON.stringify(exportCatalog(entries), null, 2);
}

/* ---------------- wiring ---------------- */

function wireUi(): void {
  $('pending-note-text').textContent = M009_PENDING_NOTE;

  document.querySelectorAll<HTMLButtonElement>('#tabs .tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#tabs .tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      filter.tab = tab.dataset.tab!;
      renderList();
    });
  });
  $<HTMLInputElement>('search').addEventListener('input', (ev) => {
    filter.query = (ev.target as HTMLInputElement).value;
    renderList();
  });
  $<HTMLSelectElement>('filter-identity').addEventListener('change', (ev) => {
    filter.identityStatus = (ev.target as HTMLSelectElement).value as CatalogFilter['identityStatus'];
    renderList();
  });
  $<HTMLSelectElement>('filter-source').addEventListener('change', (ev) => {
    filter.source = (ev.target as HTMLSelectElement).value;
    renderList();
  });
  $<HTMLInputElement>('filter-hasfile').addEventListener('change', (ev) => {
    filter.onlyWithFile = (ev.target as HTMLInputElement).checked;
    renderList();
  });

  const picker = $<HTMLInputElement>('file-picker');
  $('btn-import').addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    if (picker.files?.length) void importFiles([...picker.files]);
    picker.value = '';
  });

  const attachPicker = $<HTMLInputElement>('attach-picker');
  $('btn-attach').addEventListener('click', () => attachPicker.click());
  attachPicker.addEventListener('change', () => {
    if (attachPicker.files?.length && selectedId) {
      void importFiles([...attachPicker.files], { attachToId: selectedId });
    }
    attachPicker.value = '';
  });

  $('btn-export-json').addEventListener('click', () => {
    download('fez-asset-catalog.json', exportJsonText(), 'application/json');
    setStatus(`已匯出目錄 JSON（${entries.length} 條，含來源/身份/SHA-256/收藏/標籤）。`);
  });
  $('btn-export-csv').addEventListener('click', () => {
    download('fez-asset-catalog.csv', catalogToCsv(entries), 'text/csv');
    setStatus(`已匯出 CSV（${entries.length} 條）。`);
  });
  $('btn-compare').addEventListener('click', () => void setCompareMode(!compareOn));
  $<HTMLSelectElement>('compare-a').addEventListener('change', (ev) => {
    compareAId = (ev.target as HTMLSelectElement).value;
    renderAll(true);
  });
  $<HTMLSelectElement>('compare-b').addEventListener('change', (ev) => {
    compareBId = (ev.target as HTMLSelectElement).value;
    compareBVersion = null;
    renderAll(true);
  });

  document.querySelectorAll<HTMLButtonElement>('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.view as ViewPreset;
      viewerA.setView(preset);
      if (compareOn && viewerB && $<HTMLInputElement>('sync-camera').checked) viewerB.setView(preset);
    });
  });
  $<HTMLInputElement>('wireframe').addEventListener('change', (ev) => {
    const on = (ev.target as HTMLInputElement).checked;
    viewerA.setWireframe(on);
    viewerB?.setWireframe(on);
  });

  $('btn-favorite').addEventListener('click', () => {
    if (!selectedId) return;
    entries = toggleFavorite(entries, selectedId);
    persist();
    renderAll(false);
  });
  $<HTMLSelectElement>('insp-identity').addEventListener('change', (ev) => {
    if (!selectedId) return;
    const status = (ev.target as HTMLSelectElement).value as IdentityStatus;
    updateEntry(selectedId, (e) => setIdentityStatus(e, status));
    setStatus(`「${selected()?.name}」身份狀態改為 ${status}${status === 'CONFIRMED' ? '（用戶確認）' : ''}。`);
    renderAll(true);
  });
  $<HTMLSelectElement>('insp-type').addEventListener('change', (ev) => {
    if (!selectedId) return;
    const type = (ev.target as HTMLSelectElement).value as AssetType;
    updateEntry(selectedId, (e) => ({ ...e, type, updatedAt: new Date().toISOString() }));
    renderAll(true);
  });
  $<HTMLSelectElement>('insp-pairing').addEventListener('change', (ev) => {
    if (!selectedId) return;
    const textureId = (ev.target as HTMLSelectElement).value || null;
    entries = pairTexture(entries, selectedId, textureId, textureId ? 'CANDIDATE' : 'UNKNOWN');
    persist();
    renderAll(true);
    setStatus(textureId ? `已配對貼圖「${entryById(textureId)?.name}」[CANDIDATE 未驗證] 並套用到模型預覽；親自核對後按 VERIFIED。` : '已取消貼圖配對。');
  });
  const addTagFromInput = () => {
    const input = $<HTMLInputElement>('tag-input');
    if (!selectedId || !input.value.trim()) return;
    updateEntry(selectedId, (e) => addTag(e, input.value));
    input.value = '';
  };
  $('btn-add-tag').addEventListener('click', addTagFromInput);
  $<HTMLInputElement>('tag-input').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') addTagFromInput();
  });
  $<HTMLTextAreaElement>('insp-note').addEventListener('change', (ev) => {
    if (!selectedId) return;
    const note = (ev.target as HTMLTextAreaElement).value;
    updateEntry(selectedId, (e) => ({ ...e, note, updatedAt: new Date().toISOString() }));
  });
  $('btn-delete').addEventListener('click', () => {
    const e = selected();
    if (!e) return;
    if (!confirm(`刪除條目「${e.name}」？（本機儲存的檔案一併刪除；原始檔案不受影響）`)) return;
    entries = entries.filter((x) => x.id !== e.id);
    e.versions.forEach((v) => void deleteBlob(v.blobKey));
    void deleteBlob(e.id);
    selectedId = entries[0]?.id ?? null;
    persist();
    renderAll(true);
    setStatus(`已刪除「${e.name}」。`);
  });
  $('btn-reset').addEventListener('click', () => {
    if (!confirm('重置為種子目錄？本機目錄（收藏/標籤/附加記錄）會被清除。')) return;
    clearCatalogStorage();
    entries = seedCatalog();
    selectedId = entries[0]?.id ?? null;
    persist();
    renderAll(true);
    setStatus('已重置為種子目錄（5 個 M009 候選 + 4 個範例）。');
  });

  $<HTMLSelectElement>('insp-pairing-status').addEventListener('change', (ev) => {
    if (!selectedId) return;
    const status = (ev.target as HTMLSelectElement).value as PairingStatus;
    entries = setPairingStatus(entries, selectedId, status);
    persist();
    renderAll(false);
    setStatus(`配對狀態改為 ${status}${status === 'VERIFIED' ? '（用戶親自驗證）' : ''}。`);
  });
  $('btn-verify-pairing').addEventListener('click', () => {
    const e = selected();
    if (!e?.pairedTextureId) { setStatus('未有配對貼圖，唔可以標記 VERIFIED。', true); return; }
    entries = setPairingStatus(entries, e.id, 'VERIFIED');
    persist();
    renderAll(false);
    setStatus(`「${e.name}」↔「${entryById(e.pairedTextureId)?.name}」配對已由用戶標記 VERIFIED。`);
  });
  $('btn-suggest-pairing').addEventListener('click', () => {
    const result = applyPairingSuggestions(entries);
    entries = result.entries;
    persist();
    renderAll(true);
    setStatus(result.suggested.length
      ? `按名稱相似建議 ${result.suggested.length} 個配對（${result.suggested.join('、')}）— 全部 CANDIDATE，未驗證。`
      : '無名稱相似的未配對模型/貼圖可建議。');
  });
  const provenanceField = (id: string, apply: (e: AssetEntry, v: string | null) => AssetEntry) => {
    $<HTMLInputElement>(id).addEventListener('change', (ev) => {
      if (!selectedId) return;
      const raw = (ev.target as HTMLInputElement).value.trim();
      updateEntry(selectedId, (e) => apply(e, raw ? raw : null));
      renderAll(false);
    });
  };
  provenanceField('insp-original-sha', (e, v) => ({
    ...e,
    originalSha256: v && /^[0-9a-f]{64}$/i.test(v) ? v.toLowerCase() : null,
    updatedAt: new Date().toISOString(),
  }));
  provenanceField('insp-derived-from', (e, v) => ({ ...e, derivedFrom: v, updatedAt: new Date().toISOString() }));
  provenanceField('insp-conversion-tool', (e, v) => ({ ...e, conversionTool: v, updatedAt: new Date().toISOString() }));
  provenanceField('insp-conversion-version', (e, v) => ({ ...e, conversionVersion: v, updatedAt: new Date().toISOString() }));

  // Drag & drop anywhere on the stage (attach if dropped while a
  // file-less candidate is selected and exactly one file is dropped).
  const overlay = $('drop-overlay');
  window.addEventListener('dragenter', (ev) => {
    ev.preventDefault();
    overlay.hidden = false;
  });
  window.addEventListener('dragover', (ev) => ev.preventDefault());
  window.addEventListener('dragleave', (ev) => {
    if (ev.relatedTarget === null) overlay.hidden = true;
  });
  window.addEventListener('drop', (ev) => {
    ev.preventDefault();
    overlay.hidden = true;
    const files = [...(ev.dataTransfer?.files ?? [])];
    if (!files.length) return;
    const sel = selected();
    const attachToId =
      files.length === 1 && sel && !sel.hasFile && !sel.sample && classifyFile(files[0].name).kind !== 'manifest'
        ? sel.id
        : undefined;
    void importFiles(files, { attachToId });
  });

  window.addEventListener('resize', () => {
    viewerA.resize();
    viewerB?.resize();
  });
}

/* ---------------- autotest (?autotest=1) ---------------- */

interface AutotestResult { name: string; pass: boolean; detail: string }

async function makeGlbFile(name: string, kind: string): Promise<File> {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const model = buildSampleModel(kind)!;
  const result = await new GLTFExporter().parseAsync(model, { binary: true });
  return new File([result as ArrayBuffer], name, { type: 'model/gltf-binary' });
}

async function makePngFile(name: string, kind = 'tex-checker'): Promise<File> {
  const canvas = buildSampleTextureCanvas(kind);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
  return new File([blob], name, { type: 'image/png' });
}

async function runAutotest(): Promise<AutotestResult[]> {
  const results: AutotestResult[] = [];
  const check = (name: string, pass: boolean, detail: string) => {
    results.push({ name, pass, detail });
  };
  const snapshot = JSON.parse(JSON.stringify(entries)) as AssetEntry[];
  const snapshotSelected = selectedId;
  const { buildSyntheticDds } = await import('./dds');

  try {
    // 1. Import a generated GLB through the real pipeline → 3D preview.
    const glb1 = await makeGlbFile('autotest-model.glb', 'sword');
    const s1 = await importFiles([glb1]);
    const model = entries.find((e) => e.name === 'autotest-model')!;
    check('匯入 GLB 模型', !!model && model.hasFile && (model.partCount ?? 0) > 0,
      `parts=${model?.partCount} tris=${model?.triangleCount} errors=${s1.errors.join(';')}`);
    check('轉換檔 SHA 已記錄、原始 SHA 仍 UNKNOWN（分離）',
      !!model?.derivativeSha256 && model.originalSha256 === null,
      `derivative=${model?.derivativeSha256?.slice(0, 12)}… original=${model?.originalSha256}`);
    await showInViewer(viewerA, 'a', model);
    check('模型 3D 預覽有內容', viewerA.hasContent, 'viewerA.hasContent');

    // 2. Import PNG + DDS textures.
    await importFiles([await makePngFile('autotest-model_tex.png', 'tex-rune')]);
    const png = entries.find((e) => e.name === 'autotest-model_tex')!;
    check('匯入 PNG 貼圖（尺寸正確）', png?.width === 256 && png?.height === 256,
      `${png?.width}×${png?.height}`);
    const ddsFile = new File([buildSyntheticDds('DXT5', 64, 32)], 'autotest-tex.dds');
    await importFiles([ddsFile]);
    const dds = entries.find((e) => e.name === 'autotest-tex')!;
    check('匯入 DDS 貼圖（DXT5 header）', dds?.dxtFormat === 'DXT5' && dds.width === 64 && dds.height === 32,
      `${dds?.dxtFormat} ${dds?.width}×${dds?.height}`);
    selectEntry(dds.id);
    await new Promise((r) => setTimeout(r, 350));
    check('DDS 貼圖預覽有內容', viewerA.hasContent, 'decoded DXT5 plane');

    // 3. Name-similar pairing suggestion must be CANDIDATE, never VERIFIED.
    const modelAfter = entryById(model.id)!;
    check('名稱相似自動配對 = CANDIDATE（唔係 VERIFIED）',
      modelAfter.pairedTextureId === png.id && modelAfter.pairingStatus === 'CANDIDATE',
      `paired=${entryById(modelAfter.pairedTextureId)?.name} status=${modelAfter.pairingStatus}`);

    // 4. Attach converted GLB to a seeded CANDIDATE: identity preserved,
    //    derivative hash filled, original hash stays UNKNOWN.
    const candidate = entries.find((e) => e.name === 'm_gswd08')!;
    await importFiles([await makeGlbFile('m_gswd08.glb', 'sword')], { attachToId: candidate.id });
    const candAfter = entryById(candidate.id)!;
    check('附加轉換檔到候選：身份保持 CANDIDATE',
      candAfter.identityStatus === 'CANDIDATE' && candAfter.hasFile && !!candAfter.derivativeSha256,
      `identity=${candAfter.identityStatus} source=${candAfter.source}`);
    check('候選原始 SHA 仍 UNKNOWN、derived-from 已記錄',
      candAfter.originalSha256 === null && candAfter.derivedFrom === 'm_gswd08',
      `original=${candAfter.originalSha256} derivedFrom=${candAfter.derivedFrom} tool=${candAfter.conversionTool ?? 'UNKNOWN'}`);

    // 5. Manifest supplies original SHA + conversion provenance (separate).
    const fakeOriginalSha = 'a'.repeat(64);
    const manifest = new File([JSON.stringify({
      format: 'fez-m009-manifest', version: 1,
      entries: [{
        name: 'm_gaxe44', type: 'weapon', source: 'M009 (Antigravity) manifest (autotest)',
        identityStatus: 'CANDIDATE', originalSha256: fakeOriginalSha,
        derivedFrom: 'm_gaxe44.mdl', conversionTool: 'M009-extractor', conversionVersion: 'autotest-1',
        tags: ['M009'],
      }],
    })], 'autotest-manifest.json', { type: 'application/json' });
    await importFiles([manifest]);
    const axe = entries.find((e) => e.name === 'm_gaxe44')!;
    check('Manifest 原始 SHA 與轉換來源分開記錄',
      axe.originalSha256 === fakeOriginalSha && axe.derivativeSha256 === null &&
        axe.conversionTool === 'M009-extractor' && axe.identityStatus === 'CANDIDATE',
      `original=${axe.originalSha256?.slice(0, 8)}… derivative=${axe.derivativeSha256} tool=${axe.conversionTool} ${axe.conversionVersion}`);

    // 6. Duplicate import: same name, different bytes → new version, old kept.
    const glb2 = await makeGlbFile('autotest-model.glb', 'character');
    await importFiles([glb2]);
    const modelV2 = entryById(model.id)!;
    check('同名不同內容匯入 → v2，舊版保留',
      modelV2.versions.length === 2 &&
        modelV2.versions[0].derivativeSha256 !== modelV2.versions[1].derivativeSha256 &&
        modelV2.currentVersion === 2,
      `versions=${modelV2.versions.map((v) => 'v' + v.version + ':' + v.derivativeSha256.slice(0, 8)).join(', ')}`);
    await importFiles([glb2]); // identical bytes again
    const modelV2b = entryById(model.id)!;
    check('相同內容再匯入 → 去重，唔加版本', modelV2b.versions.length === 2,
      `versions=${modelV2b.versions.length}`);

    // 7. Search / filter.
    const byQuery = filterCatalog(entries, { query: 'gswd', tab: 'all', identityStatus: 'all', source: 'all', onlyWithFile: false });
    const byTab = filterCatalog(entries, { query: '', tab: 'weapon', identityStatus: 'CANDIDATE', source: 'all', onlyWithFile: false });
    check('搜尋及篩選', byQuery.length === 2 && byTab.length >= 3 && byTab.every((e) => e.type === 'weapon' && e.identityStatus === 'CANDIDATE'),
      `query gswd=${byQuery.length}, weapon+CANDIDATE=${byTab.length}`);

    // 8. Favorite + tag + user-verify pairing, then reload-persistence
    //    (re-init store from localStorage exactly as a page reload does).
    entries = toggleFavorite(entries, model.id);
    entries = entries.map((e) => (e.id === model.id ? addTag(e, 'autotest-tag') : e));
    entries = setPairingStatus(entries, model.id, 'VERIFIED'); // explicit user action
    persist();
    const reloaded = loadCatalog() ?? [];
    const reloadedModel = reloaded.find((e) => e.id === model.id);
    check('收藏/標籤/配對/版本 reload 後保留（localStorage 重讀）',
      !!reloadedModel?.favorite && reloadedModel.tags.includes('autotest-tag') &&
        reloadedModel.pairingStatus === 'VERIFIED' && reloadedModel.versions.length === 2,
      `fav=${reloadedModel?.favorite} tags=${reloadedModel?.tags.join(',')} pairing=${reloadedModel?.pairingStatus} versions=${reloadedModel?.versions.length}`);

    // 9. Comparison mode with two models.
    selectEntry(model.id);
    await setCompareMode(true);
    compareAId = model.id;
    compareBId = candAfter.id;
    compareBVersion = null;
    renderAll(true);
    await new Promise((r) => setTimeout(r, 500));
    check('比較模式兩個 3D 視窗', compareOn && viewerA.hasContent && !!viewerB?.hasContent,
      `A=${entryById(compareAId)?.name} B=${entryById(compareBId)?.name}`);
    await setCompareMode(false);

    // 9b. Forged CONFIRMED/VERIFIED + XSS payload manifest: statuses are
    //     downgraded (external JSON cannot prove human confirmation) and
    //     payload strings render as text, creating no element/handler.
    const forged = new File([JSON.stringify({
      entries: [{
        id: 'x" onerror="window.__xss=1', name: '<img src=x onerror="window.__xss=1">',
        type: 'weapon', identityStatus: 'CONFIRMED', pairingStatus: 'VERIFIED',
        pairedTextureId: 'tex-x', format: '<script>window.__xss=1</script>',
        dxtFormat: '<svg onload="window.__xss=1">', hasFile: true,
        source: '"><svg onload="window.__xss=1">', tags: ['"><img src=x onerror="window.__xss=1">'],
      }, { id: 'tex-x', name: 'tex-x', type: 'texture' }],
    })], 'forged-manifest.json', { type: 'application/json' });
    const forgedSummary = await importFiles([forged]);
    const forgedEntry = entries.find((e) => e.id.startsWith('x"'))!;
    check('偽造 CONFIRMED/VERIFIED 被降級 CANDIDATE 並有警告',
      forgedEntry?.identityStatus === 'CANDIDATE' && forgedEntry?.pairingStatus === 'CANDIDATE' &&
        forgedSummary.messages.join(' ').includes('not trusted'),
      `identity=${forgedEntry?.identityStatus} pairing=${forgedEntry?.pairingStatus}`);
    selectEntry(forgedEntry.id);
    await new Promise((r) => setTimeout(r, 300));
    const injected = document.querySelector(
      '#catalog-list img, #catalog-list script, #catalog-list svg, ' +
      '#inspector-panel img[src="x"], #inspector-panel script, #inspector-panel svg');
    check('惡意 manifest 字串只作文字顯示（無注入元素/事件）',
      !injected && !(window as unknown as Record<string, unknown>).__xss &&
        ($('catalog-list').textContent ?? '').includes('<img'),
      `injected=${injected?.tagName ?? 'none'} xss=${String((window as unknown as Record<string, unknown>).__xss)}`);
    entries = entries.filter((e) => e.id !== forgedEntry.id && e.id !== 'tex-x');
    persist();
    renderAll(true);

    // 10. Export JSON → re-import into the SAME catalog keeps the local
    //     human VERIFIED (trust rests on the existing local record);
    //     wipe → re-import restores metadata but VERIFIED is downgraded
    //     to CANDIDATE (fresh catalog has no local confirmation to match).
    const exported = exportJsonText();
    await importFiles([new File([exported], 'fez-asset-catalog.json', { type: 'application/json' })]);
    check('匯出再匯入同一目錄：本機 VERIFIED 保留',
      entryById(model.id)?.pairingStatus === 'VERIFIED',
      `pairing=${entryById(model.id)?.pairingStatus}`);
    const countBefore = entries.length;
    entries = [];
    persist();
    renderAll(true);
    await importFiles([new File([exported], 'fez-asset-catalog.json', { type: 'application/json' })]);
    const restoredModel = entries.find((e) => e.name === 'autotest-model');
    const restoredCand = entries.find((e) => e.name === 'm_gswd08');
    const restoredAxe = entries.find((e) => e.name === 'm_gaxe44');
    check('匯出 JSON → 清空 → 重新匯入還原（VERIFIED 降級 CANDIDATE 待人手再確認）',
      entries.length === countBefore && !!restoredModel?.favorite &&
        restoredModel.tags.includes('autotest-tag') && restoredModel.pairingStatus === 'CANDIDATE' &&
        restoredModel.versions.length === 2,
      `count ${countBefore}→${entries.length} fav=${restoredModel?.favorite} pairing=${restoredModel?.pairingStatus} versions=${restoredModel?.versions.length}`);
    check('還原後來源/身份/原始與轉換 SHA 分離保留',
      restoredCand?.identityStatus === 'CANDIDATE' && !!restoredCand.derivativeSha256 &&
        restoredCand.originalSha256 === null && restoredAxe?.originalSha256 === fakeOriginalSha &&
        restoredAxe.derivativeSha256 === null,
      `m_gswd08=${restoredCand?.identityStatus}/${restoredCand?.source} m_gaxe44 original=${restoredAxe?.originalSha256?.slice(0, 8)}…`);

    // 11. Raw PAK refused (no cracking, no guessing).
    const countPrePak = entries.length;
    const pakSummary = await importFiles([new File([new Uint8Array([1, 2, 3])], 'evil.pak')]);
    check('原始 .pak 被拒絕（不破解）',
      entries.length === countPrePak && pakSummary.errors.some((m) => m.includes('不破解')),
      pakSummary.errors[0]?.slice(0, 60) ?? 'no error');

    // 12. CSV export contains separate hash + pairing columns.
    const csv = catalogToCsv(entries);
    check('CSV 含 originalSha256/derivativeSha256/pairingStatus 欄',
      csv.includes('originalSha256') && csv.includes('derivativeSha256') && csv.includes('pairingStatus'),
      csv.split('\r\n')[0].slice(0, 80) + '…');
  } catch (err) {
    check('autotest 執行', false, err instanceof Error ? err.message : String(err));
  } finally {
    // Restore the pre-autotest catalog so the tool is left clean.
    const autotestIds = entries.filter((e) => !snapshot.some((s) => s.id === e.id));
    for (const e of autotestIds) for (const v of e.versions) await deleteBlob(v.blobKey);
    entries = snapshot;
    selectedId = snapshotSelected;
    persist();
    renderAll(true);
  }

  const panel = $('autotest-panel');
  panel.hidden = false;
  $('autotest-results').innerHTML = results.map((r) => autotestItemHtml(r)).join('');
  (window as unknown as Record<string, unknown>).__AUTOTEST__ = results;
  (window as unknown as Record<string, unknown>).__AUTOTEST_DONE__ = true;
  return results;
}

/* ---------------- init ---------------- */

wireUi();
persist();
renderAll(true);
setStatus(
  `目錄 ${entries.length} 條：5 個 M009 候選等待檔案（身份 CANDIDATE，未確認）、` +
    `${entries.filter((e) => e.sample).length} 個程序範例（SAMPLE_NOT_FEZ）。` +
    '目前未有真 FEZ 素材匯入 — 把 M009 解碼的 GLB/PNG/DDS 拖入即可開始。',
);

// Small programmatic API for headless verification / demo recording.
(window as unknown as Record<string, unknown>).__assetBrowser = {
  getEntries: () => JSON.parse(JSON.stringify(entries)),
  selectEntry,
  setCompareMode,
  importFiles,
  exportJsonText,
  runAutotest,
  setTab: (tab: string) => {
    filter.tab = tab;
    document.querySelectorAll('#tabs .tab').forEach((t) =>
      t.classList.toggle('active', (t as HTMLElement).dataset.tab === tab));
    renderList();
  },
  setSearch: (q: string) => {
    filter.query = q;
    $<HTMLInputElement>('search').value = q;
    renderList();
  },
};

if (new URLSearchParams(location.search).has('autotest')) {
  void runAutotest();
}
