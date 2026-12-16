import { describe, expect, it } from 'vitest';
import { buildSyntheticDds, decodeDds, parseDdsHeader, DdsParseError } from '../src/dds';
import { sha256Hex } from '../src/sha';
import { classifyFile } from '../src/adapters';

describe('DDS header parsing', () => {
  it.each(['DXT1', 'DXT3', 'DXT5'] as const)('parses %s header', (fourCC) => {
    const info = parseDdsHeader(buildSyntheticDds(fourCC, 256, 128, 9));
    expect(info.formatLabel).toBe(fourCC);
    expect(info.isDxt).toBe(true);
    expect(info.width).toBe(256);
    expect(info.height).toBe(128);
    expect(info.mipMapCount).toBe(9);
  });

  it('boundary sizes: 1×1 and non-multiple-of-4', () => {
    expect(parseDdsHeader(buildSyntheticDds('DXT1', 1, 1)).width).toBe(1);
    const odd = parseDdsHeader(buildSyntheticDds('DXT5', 63, 17));
    expect([odd.width, odd.height]).toEqual([63, 17]);
  });

  it('rejects invalid headers (negative controls)', () => {
    expect(() => parseDdsHeader(new ArrayBuffer(10))).toThrow(DdsParseError);
    const badMagic = buildSyntheticDds('DXT1', 4, 4);
    new DataView(badMagic).setUint32(0, 0x12345678, true);
    expect(() => parseDdsHeader(badMagic)).toThrow(/magic/);
    const badSize = buildSyntheticDds('DXT1', 4, 4);
    new DataView(badSize).setUint32(4, 100, true);
    expect(() => parseDdsHeader(badSize)).toThrow(/header size/);
  });

  it('unknown FourCC is reported as-is, never guessed as DXT', () => {
    const buf = buildSyntheticDds('DXT1', 4, 4);
    const view = new DataView(buf);
    'ATI2'.split('').forEach((c, i) => view.setUint8(84 + i, c.charCodeAt(0)));
    const info = parseDdsHeader(buf);
    expect(info.isDxt).toBe(false);
    expect(info.formatLabel).toContain('ATI2');
    expect(() => decodeDds(buf)).toThrow(/暫未支援/);
  });
});

describe('DXT decoding', () => {
  it('DXT1 solid red block decodes to red pixels', () => {
    const buf = buildSyntheticDds('DXT1', 4, 4);
    const view = new DataView(buf);
    // c0 = red (0xF800), c1 = blue (0x001F), all indices 0 → all c0.
    view.setUint16(128, 0xf800, true);
    view.setUint16(130, 0x001f, true);
    view.setUint32(132, 0, true);
    const decoded = decodeDds(buf);
    expect(decoded.width).toBe(4);
    expect([...decoded.rgba.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...decoded.rgba.slice(60, 64)]).toEqual([255, 0, 0, 255]);
  });

  it('DXT1 c0<=c1 index 3 is transparent', () => {
    const buf = buildSyntheticDds('DXT1', 4, 4);
    const view = new DataView(buf);
    view.setUint16(128, 0x0000, true);
    view.setUint16(130, 0xffff, true);
    view.setUint32(132, 0xffffffff, true); // all indices 3
    const decoded = decodeDds(buf);
    expect(decoded.rgba[3]).toBe(0);
  });

  it('DXT3 explicit alpha nibble scales to 0-255', () => {
    const buf = buildSyntheticDds('DXT3', 4, 4);
    const view = new DataView(buf);
    view.setUint8(128, 0xf0); // pixel0 alpha 0, pixel1 alpha 15→255
    view.setUint16(136, 0xffff, true);
    view.setUint16(138, 0x0000, true);
    view.setUint32(140, 0, true);
    const decoded = decodeDds(buf);
    expect(decoded.rgba[3]).toBe(0);
    expect(decoded.rgba[7]).toBe(255);
  });

  it('DXT5 alpha endpoints decode', () => {
    const buf = buildSyntheticDds('DXT5', 4, 4);
    const view = new DataView(buf);
    view.setUint8(128, 255); // a0
    view.setUint8(129, 0); // a1
    // indices all 0 → alpha = a0 = 255
    view.setUint16(136, 0xffff, true);
    view.setUint16(138, 0x0000, true);
    const decoded = decodeDds(buf);
    expect(decoded.rgba[3]).toBe(255);
  });

  it('truncated data throws instead of producing garbage', () => {
    const buf = buildSyntheticDds('DXT5', 64, 64).slice(0, 140);
    expect(() => decodeDds(buf)).toThrow(/截斷/);
  });
});

describe('SHA-256', () => {
  it('known vectors', async () => {
    expect(await sha256Hex(new TextEncoder().encode('')))
      .toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(await sha256Hex(new TextEncoder().encode('abc')))
      .toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('different bytes → different hash (version discrimination)', async () => {
    const a = await sha256Hex(new TextEncoder().encode('version-1'));
    const b = await sha256Hex(new TextEncoder().encode('version-2'));
    expect(a).not.toBe(b);
  });
});

describe('adapters / classification', () => {
  it('classifies decoded files', () => {
    expect(classifyFile('m_gswd08.glb')).toMatchObject({ kind: 'model', format: 'GLB' });
    expect(classifyFile('tex.PNG')).toMatchObject({ kind: 'texture', format: 'PNG' });
    expect(classifyFile('tex.dds')).toMatchObject({ kind: 'texture', format: 'DDS' });
    expect(classifyFile('manifest.json')).toMatchObject({ kind: 'manifest' });
  });
  it('refuses raw FEZ containers with explanation (no cracking)', () => {
    for (const name of ['a.pak', 'm_gswd08.mdl', 'tex.tex', 'anim.ans']) {
      const c = classifyFile(name);
      expect(c.kind).toBe('raw-fez');
      expect(c.refusal).toContain('不破解');
    }
  });
  it('unsupported extensions refused', () => {
    expect(classifyFile('notes.txt').kind).toBe('unsupported');
    expect(classifyFile('noext').kind).toBe('unsupported');
  });
});
