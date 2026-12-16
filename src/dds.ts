/**
 * DDS header parsing (metadata only — no decoding guesses).
 * Layout reference: Microsoft DDS_HEADER (124 bytes after the 4-byte magic).
 * We read width/height/mip count and the pixel-format FourCC to label
 * DXT1 / DXT3 / DXT5 (BC1/BC2/BC3). Anything we cannot identify is
 * reported as-is (raw FourCC or "uncompressed/unknown"), never guessed.
 */

export interface DdsInfo {
  width: number;
  height: number;
  mipMapCount: number;
  /** Raw FourCC string, e.g. "DXT1", or null when not a FourCC format. */
  fourCC: string | null;
  /** Human label: DXT1 / DXT3 / DXT5 / other FourCC / uncompressed. */
  formatLabel: string;
  /** True for the block-compressed formats FEZ-era textures typically use. */
  isDxt: boolean;
  /** Bit count for uncompressed formats, when present. */
  rgbBitCount: number | null;
}

export class DdsParseError extends Error {}

const DDS_MAGIC = 0x20534444; // "DDS " little-endian
const HEADER_SIZE = 124;
const PF_FOURCC = 0x4;
const PF_RGB = 0x40;

export function parseDdsHeader(buffer: ArrayBuffer): DdsInfo {
  if (buffer.byteLength < 4 + HEADER_SIZE) {
    throw new DdsParseError(
      `檔案太小 (${buffer.byteLength} bytes)，不足 DDS header 的 ${4 + HEADER_SIZE} bytes`,
    );
  }
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== DDS_MAGIC) {
    throw new DdsParseError('不是 DDS 檔案（magic 不是 "DDS "）');
  }
  const headerSize = view.getUint32(4, true);
  if (headerSize !== HEADER_SIZE) {
    throw new DdsParseError(`DDS header size 應為 ${HEADER_SIZE}，實際 ${headerSize}`);
  }
  const height = view.getUint32(12, true);
  const width = view.getUint32(16, true);
  const mipMapCount = view.getUint32(28, true);
  // DDS_PIXELFORMAT starts at offset 76: size(76) flags(80) fourCC(84) rgbBitCount(88)
  const pfSize = view.getUint32(76, true);
  if (pfSize !== 32) {
    throw new DdsParseError(`DDS pixel-format size 應為 32，實際 ${pfSize}`);
  }
  const pfFlags = view.getUint32(80, true);
  let fourCC: string | null = null;
  if (pfFlags & PF_FOURCC) {
    fourCC = String.fromCharCode(
      view.getUint8(84),
      view.getUint8(85),
      view.getUint8(86),
      view.getUint8(87),
    );
  }
  const rgbBitCount = pfFlags & PF_RGB ? view.getUint32(88, true) : null;

  let formatLabel: string;
  let isDxt = false;
  if (fourCC === 'DXT1' || fourCC === 'DXT3' || fourCC === 'DXT5') {
    formatLabel = fourCC;
    isDxt = true;
  } else if (fourCC) {
    formatLabel = `FourCC ${fourCC.trim()}`;
  } else if (rgbBitCount) {
    formatLabel = `未壓縮 ${rgbBitCount}-bit`;
  } else {
    formatLabel = '未知格式（header 無 FourCC / RGB 資訊）';
  }

  return { width, height, mipMapCount, fourCC, formatLabel, isDxt, rgbBitCount };
}

/** Build a synthetic DDS header — used by tests and the autotest demo file. */
export function buildSyntheticDds(
  fourCC: 'DXT1' | 'DXT3' | 'DXT5',
  width: number,
  height: number,
  mipMapCount = 1,
): ArrayBuffer {
  const bytesPerBlock = fourCC === 'DXT1' ? 8 : 16;
  const dataSize = Math.max(1, Math.ceil(width / 4)) * Math.max(1, Math.ceil(height / 4)) * bytesPerBlock;
  const buffer = new ArrayBuffer(4 + HEADER_SIZE + dataSize);
  const view = new DataView(buffer);
  view.setUint32(0, DDS_MAGIC, true);
  view.setUint32(4, HEADER_SIZE, true);
  view.setUint32(8, 0x1007, true); // CAPS|HEIGHT|WIDTH|PIXELFORMAT
  view.setUint32(12, height, true);
  view.setUint32(16, width, true);
  view.setUint32(28, mipMapCount, true);
  view.setUint32(76, 32, true);
  view.setUint32(80, PF_FOURCC, true);
  for (let i = 0; i < 4; i++) view.setUint8(84 + i, fourCC.charCodeAt(i));
  view.setUint32(108, 0x1000, true); // DDSCAPS_TEXTURE
  return buffer;
}

/* ---------------- DXT (BC1/BC2/BC3) decoding for preview ----------------
 * Straightforward block decompression to RGBA so imported .dds textures
 * actually display. Only the base mip level is decoded for preview.
 */

function rgb565(v: number): [number, number, number] {
  const r = (v >> 11) & 0x1f;
  const g = (v >> 5) & 0x3f;
  const b = v & 0x1f;
  return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)];
}

function decodeColorBlock(
  view: DataView,
  offset: number,
  forceFourColor: boolean,
): Array<[number, number, number, number]> {
  const c0 = view.getUint16(offset, true);
  const c1 = view.getUint16(offset + 2, true);
  const bits = view.getUint32(offset + 4, true);
  const [r0, g0, b0] = rgb565(c0);
  const [r1, g1, b1] = rgb565(c1);
  const palette: Array<[number, number, number, number]> = [
    [r0, g0, b0, 255],
    [r1, g1, b1, 255],
    [0, 0, 0, 255],
    [0, 0, 0, 255],
  ];
  if (c0 > c1 || forceFourColor) {
    palette[2] = [Math.round((2 * r0 + r1) / 3), Math.round((2 * g0 + g1) / 3), Math.round((2 * b0 + b1) / 3), 255];
    palette[3] = [Math.round((r0 + 2 * r1) / 3), Math.round((g0 + 2 * g1) / 3), Math.round((b0 + 2 * b1) / 3), 255];
  } else {
    palette[2] = [Math.round((r0 + r1) / 2), Math.round((g0 + g1) / 2), Math.round((b0 + b1) / 2), 255];
    palette[3] = [0, 0, 0, 0]; // transparent
  }
  const out: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 16; i++) out.push(palette[(bits >> (i * 2)) & 0x3]);
  return out;
}

export interface DecodedDds {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  formatLabel: string;
}

export function decodeDds(buffer: ArrayBuffer): DecodedDds {
  const info = parseDdsHeader(buffer);
  if (!info.isDxt) {
    throw new DdsParseError(`暫未支援預覽解碼此 DDS 格式：${info.formatLabel}（metadata 已記錄）`);
  }
  const view = new DataView(buffer);
  const { width, height } = info;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const blockBytes = info.fourCC === 'DXT1' ? 8 : 16;
  const blocksX = Math.ceil(width / 4);
  const blocksY = Math.ceil(height / 4);
  let offset = 4 + HEADER_SIZE;
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (offset + blockBytes > buffer.byteLength) {
        throw new DdsParseError('DDS 資料截斷：block 資料不足');
      }
      let alphas: number[] | null = null;
      let colorOffset = offset;
      if (info.fourCC === 'DXT3') {
        alphas = [];
        for (let i = 0; i < 8; i++) {
          const byte = view.getUint8(offset + i);
          alphas.push((byte & 0x0f) * 17, ((byte >> 4) & 0x0f) * 17);
        }
        colorOffset = offset + 8;
      } else if (info.fourCC === 'DXT5') {
        const a0 = view.getUint8(offset);
        const a1 = view.getUint8(offset + 1);
        const table = [a0, a1];
        if (a0 > a1) {
          for (let i = 1; i <= 6; i++) table.push(Math.round(((7 - i) * a0 + i * a1) / 7));
        } else {
          for (let i = 1; i <= 4; i++) table.push(Math.round(((5 - i) * a0 + i * a1) / 5));
          table.push(0, 255);
        }
        // 48 bits of 3-bit indices, little-endian.
        let lo = view.getUint32(offset + 2, true);
        let hi = view.getUint16(offset + 6, true);
        alphas = [];
        for (let i = 0; i < 16; i++) {
          const idx = lo & 0x7;
          alphas.push(table[idx]);
          lo = (lo >>> 3) | ((hi & 0x7) << 29);
          hi = hi >>> 3;
        }
        colorOffset = offset + 8;
      }
      const pixels = decodeColorBlock(view, colorOffset, info.fourCC !== 'DXT1');
      for (let i = 0; i < 16; i++) {
        const x = bx * 4 + (i % 4);
        const y = by * 4 + Math.floor(i / 4);
        if (x >= width || y >= height) continue;
        const p = (y * width + x) * 4;
        const [r, g, b, a] = pixels[i];
        rgba[p] = r;
        rgba[p + 1] = g;
        rgba[p + 2] = b;
        rgba[p + 3] = alphas ? alphas[i] : a;
      }
      offset += blockBytes;
    }
  }
  return { width, height, rgba, formatLabel: info.formatLabel };
}
