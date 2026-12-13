import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CODE128_PATTERNS, encodeCode128, encodeEan13, ean13CheckDigit, isValidEan13, detectSymbology, barcodeSvg } from '../src/lib/barcode.js';
import { crc32, buildZip, buildXlsx, columnName, safeSheetName } from '../src/lib/xlsx.js';

/* ---------- Barcodes ---------- */

test('Code 128 pattern table is well-formed', () => {
  assert.equal(CODE128_PATTERNS.length, 107);
  CODE128_PATTERNS.slice(0, 106).forEach((p, i) => {
    assert.equal(p.length, 6, `pattern ${i}`);
    assert.equal([...p].reduce((a, d) => a + Number(d), 0), 11, `pattern ${i} width`);
  });
  assert.equal([...CODE128_PATTERNS[106]].reduce((a, d) => a + Number(d), 0), 13);
  assert.equal(new Set(CODE128_PATTERNS).size, 107, 'patterns are unique');
});

test('Code 128-B encoding: checksum and module count', () => {
  const { values, checksum, modules } = encodeCode128('PJJ123C');
  assert.deepEqual(values, [48, 42, 42, 17, 18, 19, 35]);
  // (104 + 48*1 + 42*2 + 42*3 + 17*4 + 18*5 + 19*6 + 35*7) % 103
  assert.equal(checksum, (104 + 48 + 84 + 126 + 68 + 90 + 114 + 245) % 103);
  assert.equal(modules.length, 11 * 7 + 35);
  assert.ok(modules.startsWith('11010010000'), 'Start B');
  assert.ok(modules.endsWith('1100011101011'), 'Stop');
  assert.throws(() => encodeCode128(''));
  assert.throws(() => encodeCode128('سمسم'));
});

test('EAN-13 check digits for known valid codes', () => {
  assert.equal(ean13CheckDigit('400638133393'), 1);
  assert.equal(ean13CheckDigit('590123412345'), 7);
  assert.equal(isValidEan13('4006381333931'), true);
  assert.equal(isValidEan13('4006381333932'), false);
});

test('EAN-13 encoding structure', () => {
  const { code, modules } = encodeEan13('590123412345');
  assert.equal(code, '5901234123457');
  assert.equal(modules.length, 95);
  assert.ok(modules.startsWith('101') && modules.endsWith('101'));
  assert.equal(modules.slice(45, 50), '01010');
  assert.throws(() => encodeEan13('123'));
});

test('symbology detection and SVG output', () => {
  assert.equal(detectSymbology('200000000011'), 'ean13');
  assert.equal(detectSymbology('FG-SES250'), 'code128');
  const svg = barcodeSvg('A&B<1>');
  assert.match(svg, /^<svg/);
  assert.match(svg, /A&amp;B&lt;1&gt;/);
  assert.doesNotMatch(svg, /<1>/);
});

/* ---------- ZIP / XLSX ---------- */

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('zip container has valid signatures and directory', () => {
  const zip = buildZip([{ name: 'a.txt', data: 'hello' }, { name: 'مجلد/ب.txt', data: 'مرحبا' }]);
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), 2);
  const cdOffset = view.getUint32(end + 16, true);
  assert.equal(view.getUint32(cdOffset, true), 0x02014b50);
});

test('xlsx workbook contains sheets, escaped text, numbers and RTL flag', () => {
  const bytes = buildXlsx([{ name: 'فواتير', rtl: true, rows: [['A', 'B'], ['<x & y>', 12.5]] }, { name: 'Two', rows: [['ok']] }]);
  const text = new TextDecoder().decode(bytes);
  assert.match(text, /\[Content_Types\]\.xml/);
  assert.match(text, /xl\/worksheets\/sheet2\.xml/);
  assert.match(text, /rightToLeft="1"/);
  assert.match(text, /&lt;x &amp; y&gt;/);
  assert.match(text, /<v>12\.5<\/v>/);
  assert.match(text, /name="فواتير"/);
  assert.throws(() => buildXlsx([]));
});

test('column names and safe sheet names', () => {
  assert.equal(columnName(0), 'A');
  assert.equal(columnName(25), 'Z');
  assert.equal(columnName(26), 'AA');
  assert.equal(columnName(701), 'ZZ');
  const used = new Set();
  assert.equal(safeSheetName('a/b:c?', used), 'a b c');
  assert.equal(safeSheetName('A B C', used), 'A B C 2');
  assert.equal(safeSheetName('x'.repeat(40), used).length, 31);
});
