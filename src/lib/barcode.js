/**
 * Dependency-free barcode generation: Code 128 (set B) and EAN-13, rendered as SVG.
 * Code 128 suits internal SKUs and document numbers; EAN-13 is the retail
 * format (Egyptian GS1 prefixes are 622).
 */

// Code 128 bar/space widths for values 0..105, then STOP (106).
export const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const START_B = 104;
const STOP = 106;

/** Encode text as Code 128-B. Returns { values, checksum, modules } where modules is '1010…'. */
export function encodeCode128(text) {
  const str = String(text);
  if (!str.length) throw new RangeError('Barcode text is empty');
  const values = [...str].map((ch) => {
    const code = ch.charCodeAt(0);
    if (code < 32 || code > 126) throw new RangeError(`Character not supported by Code 128-B: "${ch}"`);
    return code - 32;
  });
  const checksum = (START_B + values.reduce((acc, v, i) => acc + v * (i + 1), 0)) % 103;
  const all = [START_B, ...values, checksum, STOP];
  let modules = '';
  for (const v of all) {
    const widths = CODE128_PATTERNS[v];
    [...widths].forEach((w, i) => {
      modules += (i % 2 === 0 ? '1' : '0').repeat(Number(w));
    });
  }
  return { values, checksum, modules };
}

const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const EAN_R = EAN_L.map((p) => [...p].map((b) => (b === '1' ? '0' : '1')).join(''));
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export function ean13CheckDigit(first12) {
  if (!/^\d{12}$/.test(first12)) throw new RangeError('EAN-13 needs 12 digits before the check digit');
  const s = [...first12].reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (s % 10)) % 10;
}

export function isValidEan13(code) {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/** Accepts 12 digits (check digit is appended) or a valid 13-digit code. */
export function encodeEan13(input) {
  const digits = String(input).replace(/\s/g, '');
  let code;
  if (/^\d{12}$/.test(digits)) code = digits + ean13CheckDigit(digits);
  else if (isValidEan13(digits)) code = digits;
  else throw new RangeError('Invalid EAN-13 code');
  const parity = EAN_PARITY[Number(code[0])];
  let modules = '101';
  for (let i = 1; i <= 6; i++) modules += (parity[i - 1] === 'L' ? EAN_L : EAN_G)[Number(code[i])];
  modules += '01010';
  for (let i = 7; i <= 12; i++) modules += EAN_R[Number(code[i])];
  modules += '101';
  return { code, modules };
}

/** Pick EAN-13 for 12/13-digit numeric codes, Code 128 for everything else. */
export function detectSymbology(text) {
  const t = String(text).trim();
  if (/^\d{12}$/.test(t) || isValidEan13(t)) return 'ean13';
  return 'code128';
}

const escapeXml = (s) =>
  String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

/** Render a barcode as an SVG string. */
export function barcodeSvg(text, { symbology = 'auto', moduleWidth = 2, height = 60, showText = true, quiet = 10 } = {}) {
  const kind = symbology === 'auto' ? detectSymbology(text) : symbology;
  const { modules, code } = kind === 'ean13' ? encodeEan13(text) : { ...encodeCode128(text), code: String(text) };
  const width = (modules.length + quiet * 2) * moduleWidth;
  const textH = showText ? 16 : 0;
  let rects = '';
  let x = 0;
  while (x < modules.length) {
    if (modules[x] === '1') {
      let w = 1;
      while (modules[x + w] === '1') w++;
      rects += `<rect x="${(x + quiet) * moduleWidth}" y="0" width="${w * moduleWidth}" height="${height}"/>`;
      x += w;
    } else x++;
  }
  const label = showText
    ? `<text x="${width / 2}" y="${height + 13}" text-anchor="middle" font-family="monospace" font-size="12">${escapeXml(code)}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height + textH}" width="${width}" height="${height + textH}" role="img" aria-label="${escapeXml(code)}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rects}</g>${label}</svg>`;
}
