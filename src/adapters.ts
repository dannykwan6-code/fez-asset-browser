/**
 * Asset Adapter layer.
 *
 * An adapter knows how to *classify and describe* files it understands.
 * It never decodes proprietary containers and never guesses identity.
 *
 *  - GlbImageAdapter : real, working adapter for already-decoded files
 *                      (.glb/.gltf models, .png/.jpg/.webp/.dds textures).
 *  - FezM009Adapter  : manifest-driven extension point for M009 output.
 *                      It accepts ONLY (a) an M009 manifest JSON describing
 *                      already-decoded candidates and (b) the decoded
 *                      GLB/PNG/DDS files that manifest refers to.
 *                      Raw .pak/.mdl/.tex are refused with an explanation:
 *                      decoding those is M009's job, on the user's PC —
 *                      this tool does not crack PAK and does not modify
 *                      or guess at the M009 parser.
 */
import type { AssetType } from './types';

export type FileKind = 'model' | 'texture' | 'manifest' | 'raw-fez' | 'unsupported';

export interface ClassifiedFile {
  kind: FileKind;
  /** Format label stored on the entry, e.g. GLB / PNG / DDS. */
  format: string;
  /** Suggested catalog type — a filing hint only, identity stays UNKNOWN. */
  suggestedType: AssetType;
  /** Why a file is refused, when kind is raw-fez / unsupported. */
  refusal?: string;
}

export interface AssetAdapter {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  classify(filename: string): ClassifiedFile | null;
}

const MODEL_EXTS: Record<string, string> = { glb: 'GLB', gltf: 'glTF' };
const TEXTURE_EXTS: Record<string, string> = {
  png: 'PNG',
  jpg: 'JPG',
  jpeg: 'JPG',
  webp: 'WEBP',
  dds: 'DDS',
};
const RAW_FEZ_EXTS = new Set(['pak', 'mdl', 'tex', 'ans', 'bsd']);

export function fileExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : '';
}

export class GlbImageAdapter implements AssetAdapter {
  readonly id = 'glb-image';
  readonly name = 'GLB / 圖片 Adapter';
  readonly description = '已解碼檔案：GLB/glTF 模型與 PNG/JPG/WebP/DDS 貼圖。';

  classify(filename: string): ClassifiedFile | null {
    const ext = fileExtension(filename);
    if (MODEL_EXTS[ext]) {
      // Filing hint only: a model is filed as "unknown" until the user
      // classifies it as character/weapon. Identity is never guessed.
      return { kind: 'model', format: MODEL_EXTS[ext], suggestedType: 'unknown' };
    }
    if (TEXTURE_EXTS[ext]) {
      return { kind: 'texture', format: TEXTURE_EXTS[ext], suggestedType: 'texture' };
    }
    if (ext === 'json') {
      return { kind: 'manifest', format: 'JSON', suggestedType: 'unknown' };
    }
    return null;
  }
}

export class FezM009Adapter implements AssetAdapter {
  readonly id = 'fez-m009-manifest';
  readonly name = 'FEZ M009 Manifest Adapter';
  readonly description =
    '只接受 M009 已解碼輸出的 manifest JSON + 其引用的 GLB/PNG/DDS 檔案；' +
    '不破解 PAK、不猜解碼、不猜身份。原始 .pak/.mdl/.tex 會被拒絕並說明原因。';

  classify(filename: string): ClassifiedFile | null {
    const ext = fileExtension(filename);
    if (RAW_FEZ_EXTS.has(ext)) {
      return {
        kind: 'raw-fez',
        format: ext.toUpperCase(),
        suggestedType: 'unknown',
        refusal:
          `「${filename}」是原始 FEZ 容器/格式 (.${ext})。本工具不破解 PAK、也不猜測 M009 的解碼方式。` +
          '請先在電腦上用 M009 / Antigravity 解碼成 GLB + PNG（或 DDS），連同 manifest JSON 一起匯入；' +
          '或把解碼後的檔案直接附加到對應的 CANDIDATE 條目。',
      };
    }
    return null;
  }
}

const ADAPTERS: AssetAdapter[] = [new FezM009Adapter(), new GlbImageAdapter()];

/** Classify an incoming file through the adapter chain. */
export function classifyFile(filename: string): ClassifiedFile {
  for (const adapter of ADAPTERS) {
    const result = adapter.classify(filename);
    if (result) return result;
  }
  const ext = fileExtension(filename);
  return {
    kind: 'unsupported',
    format: ext ? ext.toUpperCase() : '未知',
    suggestedType: 'unknown',
    refusal: `不支援的檔案類型「${filename}」。支援：.glb / .gltf / .png / .jpg / .webp / .dds / manifest .json。`,
  };
}

export function listAdapters(): AssetAdapter[] {
  return [...ADAPTERS];
}
