/**
 * HTML string builders for the catalog UI.
 *
 * SECURITY (P1-B): every externally-controlled string (anything that can
 * come from an imported manifest/catalog: id, name, source, filename,
 * format, dxtFormat, tags, version metadata, error/detail text…) MUST go
 * through escapeHtml before interpolation, in both text and attribute
 * context. escapeHtml escapes & < > " ' so a value cannot break out of a
 * double-quoted attribute or create elements/handlers. All attribute
 * values below are double-quoted. Do not add an interpolation here (or in
 * main.ts) without escaping it; tests/html-escape.test.ts pins this.
 */
import { formatBytes } from './catalog';
import type { AssetEntry, AssetType, AssetVersion } from './types';

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

export const TYPE_LABEL: Record<AssetType, string> = {
  character: '角色',
  weapon: '武器',
  texture: '貼圖',
  unknown: '未分類',
};

export function badgesHtml(e: AssetEntry): string {
  const parts: string[] = [];
  parts.push(`<span class="badge">${escapeHtml(TYPE_LABEL[e.type] ?? '未分類')}</span>`);
  parts.push(
    `<span class="badge ${escapeHtml(e.identityStatus.toLowerCase())}">${escapeHtml(e.identityStatus)}${
      e.identityStatus === 'CONFIRMED' ? '（用戶確認）' : ''
    }</span>`,
  );
  if (e.sample) parts.push('<span class="badge sample">SAMPLE_NOT_FEZ 範例</span>');
  else if (!e.hasFile) parts.push('<span class="badge nofile">等待檔案</span>');
  else parts.push(`<span class="badge">${escapeHtml(e.format ?? '檔案已附加')}</span>`);
  if (e.dxtFormat) parts.push(`<span class="badge">${escapeHtml(e.dxtFormat)}</span>`);
  if (e.pairedTextureId) {
    parts.push(
      `<span class="badge pairing-${escapeHtml(e.pairingStatus.toLowerCase())}">配對 ${escapeHtml(e.pairingStatus)}</span>`,
    );
  }
  if (e.versions.length > 1) parts.push(`<span class="badge">v${e.currentVersion}/${e.versions.length} 版</span>`);
  if (e.favorite) parts.push('<span class="badge fav">★ 收藏</span>');
  return parts.join('');
}

export function assetCardHtml(e: AssetEntry, selected: boolean): string {
  return `
      <button class="asset-card ${selected ? 'selected' : ''}" data-id="${escapeHtml(e.id)}">
        <div class="card-name">${e.favorite ? '★ ' : ''}${escapeHtml(e.name)}</div>
        <div class="card-sub">${escapeHtml(e.originalFilename ?? '（未有檔案）')} · ${escapeHtml(e.source)}</div>
        <div class="badges">${badgesHtml(e)}</div>
      </button>`;
}

export function optionHtml(value: string, label: string): string {
  return `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
}

export function metaRowHtml(label: string, value: string, mono = false): string {
  return `<tr><th>${escapeHtml(label)}</th><td class="${mono ? 'mono' : ''}">${escapeHtml(value)}</td></tr>`;
}

export function compareRowHtml(label: string, va: string, vb: string): string {
  return `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(va)}</td><td>${escapeHtml(vb)}</td></tr>`;
}

export function tagChipHtml(tag: string): string {
  return `<span class="tag-chip">${escapeHtml(tag)}<button data-tag="${escapeHtml(tag)}" title="移除標籤">×</button></span>`;
}

export function versionRowHtml(v: AssetVersion, currentVersion: number, totalVersions: number): string {
  const imported = new Date(v.importedAt);
  const importedLabel = Number.isNaN(imported.getTime())
    ? v.importedAt
    : imported.toLocaleString('zh-HK');
  return `
      <div class="version-row ${v.version === currentVersion ? 'current' : ''}">
        <strong>v${v.version}</strong>${v.version === currentVersion ? '（目前預覽）' : ''} · ${escapeHtml(v.filename)} · ${escapeHtml(v.format)} · ${escapeHtml(formatBytes(v.sizeBytes))}<br>
        匯入：${escapeHtml(importedLabel)}<br>
        <span class="mono">轉換檔 SHA-256 ${escapeHtml(v.derivativeSha256)}</span><br>
        <button data-version-preview="${v.version}">預覽此版</button>
        ${totalVersions > 1 && v.version !== currentVersion ? `<button data-version-compare="${v.version}">與目前版並排比較</button>` : ''}
      </div>`;
}

export function autotestItemHtml(r: { name: string; pass: boolean; detail: string }): string {
  return `<li class="${r.pass ? 'pass' : 'fail'}">${r.pass ? '✓' : '✗'} ${escapeHtml(r.name)} — ${escapeHtml(r.detail)}</li>`;
}
