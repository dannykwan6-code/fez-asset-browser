import { describe, expect, it } from 'vitest';
import {
  assetCardHtml,
  autotestItemHtml,
  badgesHtml,
  compareRowHtml,
  escapeHtml,
  metaRowHtml,
  optionHtml,
  tagChipHtml,
  versionRowHtml,
} from '../src/html';
import { blankEntry } from '../src/types';

const ID_PAYLOAD = 'x" onerror="window.__xss=1';
const TAG_PAYLOAD = '<img src=x onerror="window.__xss=1">';
const SCRIPT_PAYLOAD = '<script>window.__xss=1</script>';

function expectNoInjection(html: string) {
  expect(html).not.toContain('<img');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<svg');
  // No attribute breakout: a raw quote must never be followed by an
  // injected attribute assignment inside a tag we generated.
  expect(html).not.toMatch(/"\s+on\w+\s*=/);
}

describe('P1-B: HTML escaping helpers', () => {
  it('escapeHtml escapes all five special characters', () => {
    expect(escapeHtml(`a & b <c> "q" 's'`)).toBe('a &amp; b &lt;c&gt; &quot;q&quot; &#39;s&#39;');
  });

  it('legitimate special characters survive as literal text (negative control)', () => {
    const html = assetCardHtml(blankEntry({ id: 'ok-1', name: 'Tom & Jerry <3 "best"' }), false);
    expect(html).toContain('Tom &amp; Jerry &lt;3 &quot;best&quot;');
    expect(html).toContain('data-id="ok-1"');
  });

  it('asset card: id attribute payload cannot break out of data-id', () => {
    const html = assetCardHtml(blankEntry({ id: ID_PAYLOAD, name: TAG_PAYLOAD, source: SCRIPT_PAYLOAD }), true);
    expectNoInjection(html);
    expect(html).toContain('data-id="x&quot; onerror=&quot;window.__xss=1"');
    expect(html).toContain('&lt;img');
  });

  it('badges: format and dxtFormat payloads render as text', () => {
    const html = badgesHtml(blankEntry({
      name: 'x', format: TAG_PAYLOAD, dxtFormat: SCRIPT_PAYLOAD, hasFile: true,
    }));
    expectNoInjection(html);
    expect(html).toContain('&lt;img');
    expect(html).toContain('&lt;script&gt;');
  });

  it('option: value and label payloads are escaped', () => {
    const html = optionHtml(ID_PAYLOAD, TAG_PAYLOAD);
    expectNoInjection(html);
    expect(html).toContain('value="x&quot;');
    expect(html).toContain('&lt;img');
  });

  it('tag chip: tag payload escaped in text and data-tag', () => {
    const html = tagChipHtml(`a">${TAG_PAYLOAD}`);
    expectNoInjection(html);
    expect(html).toContain('data-tag="a&quot;&gt;');
  });

  it('version row: filename/format/sha/importedAt payloads escaped', () => {
    const html = versionRowHtml(
      {
        version: 2, filename: TAG_PAYLOAD, derivativeSha256: SCRIPT_PAYLOAD,
        sizeBytes: 10, format: ID_PAYLOAD, importedAt: 'not-a-date',
        blobKey: 'k', partCount: null, vertexCount: null, triangleCount: null,
        width: null, height: null, dxtFormat: null,
      },
      1,
      2,
    );
    expectNoInjection(html);
    expect(html).toContain('&lt;img');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('data-version-preview="2"');
    expect(html).toContain('data-version-compare="2"');
  });

  it('meta row, compare row and autotest item escape values', () => {
    expectNoInjection(metaRowHtml('來源', TAG_PAYLOAD));
    expectNoInjection(compareRowHtml('來源', SCRIPT_PAYLOAD, ID_PAYLOAD));
    expectNoInjection(autotestItemHtml({ name: TAG_PAYLOAD, pass: false, detail: SCRIPT_PAYLOAD }));
    expect(metaRowHtml('來源', 'a & b')).toContain('a &amp; b');
  });
});
