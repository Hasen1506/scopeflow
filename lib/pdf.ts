import {deflateSync} from 'node:zlib';
import {hasRtl, keepDirection, mirrored, paragraphDirection, visualPieces} from './bidi';

// A small, dependency-free PDF 1.4 writer for server-generated receipts.
//
// Deterministic by construction: the same input always produces the same bytes (no
// creation date, no random ids, uncompressed content streams), so receipts can be
// golden-tested byte for byte and inspected with any text tool. Text uses the standard
// Type 1 fonts (Helvetica, Helvetica-Bold, Courier) with WinAnsiEncoding; characters
// outside WinAnsi are transliterated where a common equivalent exists, else shown as "?".

export type Font = 'regular' | 'bold' | 'mono';
/** An image XObject payload (see lib/image.ts). */
export type PdfImageData = {width: number; height: number; filter: 'DCTDecode' | 'FlateDecode'; colors: 1 | 3; data: Uint8Array; alpha: Uint8Array | null};
const FONT_RESOURCE: Record<Font, string> = {regular: 'F1', bold: 'F2', mono: 'F3'};
const FONT_NAME: Record<Font, string> = {regular: 'Helvetica', bold: 'Helvetica-Bold', mono: 'Courier'};

// Text outside WinAnsi (Devanagari, Tamil and other Indian scripts, Greek, Cyrillic, extended Latin)
// is drawn with embedded TrueType fonts when a shaper is registered (lib/pdf-fonts.ts, HarfBuzz):
// complex scripts are shaped into positioned glyphs, so conjuncts and vowel signs render correctly.
// Without a shaper (unit tests, or before fonts load) such characters fall back to "?". Plain
// WinAnsi text never uses the shaper, so those PDFs stay byte-for-byte the same.
export type ShapedGlyph = {gid: number; x: number; y: number; adv: number; text: string};
export type EmbeddedFont = {name: string; /** How many glyphs the font has. */ glyphs: number; data: Uint8Array; ascent: number; descent: number; capHeight: number; bbox: [number, number, number, number]};
export type Shaper = {fonts: EmbeddedFont[]; covers(font: number, cp: number): boolean; fontFor(cp: number): number; shape(text: string, font: number, rtl?: boolean): ShapedGlyph[]};
let shaper: Shaper | null = null;
/** Registers (or clears) the shaper used for non-WinAnsi text. */
export function setPdfShaper(s: Shaper | null) { shaper = s; }
type Run = {font: number; text: string; rtl?: boolean};
const encodable = (ch: string) => { const c = ch.codePointAt(0)!; return (c >= 0x20 && c <= 0x7e) || WIN_ANSI[ch] !== undefined || TRANSLITERATE[ch] !== undefined || ch === '\t'; };
/** The runs of one line from left to right on the page. Text that runs the other way (PDF-06) is put in its order here. */
function runs(text: string): Run[] {
  if (!shaper || !hasRtl(text)) return fontRuns(text);
  // In a right-to-left piece the first run stands last; HarfBuzz orders the letters inside a run, a built-in font cannot.
  return visualPieces(text.normalize('NFC')).flatMap(p => p.rtl ? fontRuns(p.text).reverse().map(r => r.font < 0 ? {...r, text: mirrored(r.text)} : {...r, rtl: true}) : fontRuns(p.text));
}
/** Splits text into WinAnsi runs (font -1) and runs for one embedded font. */
function fontRuns(text: string): Run[] {
  const out: Run[] = [];
  for (const ch of text.normalize('NFC')) {
    const cp = ch.codePointAt(0)!, last = out.at(-1);
    let font = -1;
    if (shaper) {
      if (last && last.font >= 0 && shaper.covers(last.font, cp) && (!encodable(ch) || /[\s\d.,;:!?()'"\u2013\u2014-]/.test(ch))) font = last.font;
      else if (!encodable(ch)) font = shaper.fontFor(cp);
    }
    if (last && last.font === font) last.text += ch; else out.push({font, text: ch});
  }
  return out;
}

// Helvetica advance widths (1/1000 em) for ASCII 32..126, from the standard AFM.
const HELVETICA = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

// Unicode → WinAnsi (cp1252) bytes for the characters that commonly appear in scopes.
const WIN_ANSI: Record<string, number> = {'€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99, '£': 0xa3, '¥': 0xa5, '©': 0xa9, '®': 0xae, '°': 0xb0, '·': 0xb7, '×': 0xd7, 'é': 0xe9, 'è': 0xe8, 'ê': 0xea, 'á': 0xe1, 'à': 0xe0, 'â': 0xe2, 'ä': 0xe4, 'ç': 0xe7, 'í': 0xed, 'ñ': 0xf1, 'ó': 0xf3, 'ö': 0xf6, 'ú': 0xfa, 'ü': 0xfc, 'ß': 0xdf, 'É': 0xc9, 'Ö': 0xd6, 'Ü': 0xdc, 'Ä': 0xc4, '\u00a0': 0x20};
const TRANSLITERATE: Record<string, string> = {'₹': 'Rs.', '→': '->', '←': '<-', '≈': '~', '✓': 'v', '−': '-', '\u202f': ' ', '\u2009': ' ', '\u200b': ''};

// PDF-05: characters that draw nothing (joiners, variation selectors as in "™️", direction marks,
// control codes): a font that has them may use them for shaping; otherwise they are left out, not "?".
const INVISIBLE = /\p{Cc}|\p{Default_Ignorable_Code_Point}/u;

/** Encode text as WinAnsi bytes (one byte per glyph). */
export function winAnsi(text: string): number[] {
  const out: number[] = [];
  for (const ch of text.normalize('NFC')) {
    const code = ch.codePointAt(0)!;
    if (code >= 0x20 && code <= 0x7e) out.push(code);
    else if (WIN_ANSI[ch] !== undefined) out.push(WIN_ANSI[ch]);
    else if (TRANSLITERATE[ch] !== undefined) for (const c of TRANSLITERATE[ch]) out.push(c.charCodeAt(0));
    else if (ch === '\t') out.push(0x20);
    else if (!INVISIBLE.test(ch)) out.push(0x3f); // "?"
  }
  return out;
}

function standardWidth(text: string, size: number, font: Font): number {
  if (font === 'mono') return winAnsi(text).length * 0.6 * size;
  const units = winAnsi(text).reduce((sum, b) => sum + (b >= 32 && b <= 126 ? HELVETICA[b - 32] : 556), 0);
  return (units / 1000) * size * (font === 'bold' ? 1.08 : 1);
}

/** True when this PDF cannot show some character of `text`: it is printed as "?" and the reader is told. */
export function hasUnprintable(text: string): boolean {
  return [...text.normalize('NFC')].some(ch => !encodable(ch) && !INVISIBLE.test(ch) && (!shaper || shaper.fontFor(ch.codePointAt(0)!) < 0));
}
export const UNPRINTABLE_NOTE = 'Some characters (for example emoji or Chinese) cannot be printed in this PDF and appear as "?". The page behind the verify link and the JSON copy of the record show the exact text.';
/** The same for papers with no verify link of their own (invoices, credit notes, vouchers, the audit report). */
export const UNPRINTABLE_NOTE_PROJECT = 'Some characters (for example emoji or Chinese) cannot be printed in this PDF and appear as "?". The project in ContractLock shows the exact text.';

/** Width of `text` in points at `size`. Bold is approximated conservatively for wrapping. */
export function textWidth(text: string, size: number, font: Font = 'regular'): number {
  if (shaper && [...text].some(ch => !encodable(ch))) {
    // LED-08: a run no embedded font covers (emoji, Chinese) is drawn as "?" and measured as such.
    // It used to be measured by calling this function again on the same text, without end.
    return runs(text).reduce((w, r) => w + (r.font < 0 ? standardWidth(r.text, size, font) : shaper!.shape(r.text, r.font, r.rtl).reduce((s, g) => s + g.adv, 0) / 1000 * size * (font === 'bold' ? 1.03 : 1)), 0);
  }
  return standardWidth(text, size, font);
}

// PDF-04: a long word is cut between whole letters, never inside one (a surrogate pair, or a consonant
// with its vowel sign or conjunct).
const letters = new Intl.Segmenter('en', {granularity: 'grapheme'});
/** Greedy word wrap to `width` points; very long tokens (hashes, URLs) are hard-split. */
export function wrap(text: string, width: number, size: number, font: Font = 'regular'): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    const from = lines.length;
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (textWidth(w, size, font) > width) {
        const ends = Array.from(letters.segment(w), s => s.index + s.segment.length);
        let lo = 0, hi = ends.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (textWidth(w.slice(0, ends[mid]), size, font) <= width) lo = mid; else hi = mid - 1;
        }
        const n = ends[lo];
        if (line) { lines.push(line); line = ''; }
        lines.push(w.slice(0, n));
        w = w.slice(n);
      }
      const next = line ? line + ' ' + w : w;
      if (textWidth(next, size, font) > width && line) { lines.push(line); line = w; } else line = next;
    }
    lines.push(line);
    if (hasRtl(paragraph)) { const way = paragraphDirection(paragraph); for (let i = from; i < lines.length; i++) lines[i] = keepDirection(lines[i], way); }
  }
  return lines;
}

function pdfString(text: string) {
  return '(' + winAnsi(text).map(b => (b === 0x28 || b === 0x29 || b === 0x5c ? '\\' + String.fromCharCode(b) : b > 0x7e ? '\\' + b.toString(8).padStart(3, '0') : String.fromCharCode(b))).join('') + ')';
}
const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** Page-by-page drawing surface in PDF points (origin bottom-left, A4 by default). */
export class PdfDocument {
  readonly width: number;
  readonly height: number;
  private pages: string[][] = [];
  private info: Record<string, string>;
  /** Glyphs used per embedded font, by the code they are written with (the glyph's own number for its first text). */
  private glyphs = new Map<number, UsedGlyphs>();
  constructor({width = 595.28, height = 841.89, info = {}}: {width?: number; height?: number; info?: Record<string, string>} = {}) {
    this.width = width; this.height = height; this.info = info;
    for (const v of Object.values(info)) this.unprintable ||= hasUnprintable(v);
  }
  addPage() { this.pages.push([]); return this.pages.length - 1; }
  private get ops() { if (!this.pages.length) this.addPage(); return this.pages[this.pages.length - 1]; }
  /** True once a "?" was drawn in place of a character: the renderer adds the note that says so. */
  unprintable = false;
  /** With `width`, a line of a right-to-left paragraph starts at the right edge of its column, as it is read. */
  text(x: number, y: number, text: string, {size = 10, font = 'regular' as Font, gray = 0, width = 0} = {}) {
    if (width && hasRtl(text) && paragraphDirection(text) === 'rtl') x += Math.max(0, width - textWidth(text, size, font));
    this.unprintable ||= hasUnprintable(text);
    if (!shaper || [...text].every(encodable)) { this.ops.push(`BT /${FONT_RESOURCE[font]} ${n(size)} Tf ${n(gray)} g ${n(x)} ${n(y)} Td ${pdfString(text)} Tj ET`); return; }
    let pen = x;
    for (const r of runs(text)) {
      if (r.font < 0) { this.ops.push(`BT /${FONT_RESOURCE[font]} ${n(size)} Tf ${n(gray)} g ${n(pen)} ${n(y)} Td ${pdfString(r.text)} Tj ET`); pen += textWidth(r.text, size, font); continue; }
      const used = this.glyphs.get(r.font) ?? new Map() as UsedGlyphs;
      this.glyphs.set(r.font, used);
      // Bold is drawn as fill plus a thin stroke (the embedded fonts are regular weight).
      const ops = [font === 'bold' ? `q ${n(size * 0.03)} w ${n(gray)} G BT 2 Tr` : 'BT', `/E${r.font} ${n(size)} Tf ${n(gray)} g`];
      for (const g of shaper.shape(r.text, r.font, r.rtl)) {
        const code = glyphCode(used, g, shaper.fonts[r.font].glyphs);
        ops.push(`1 0 0 1 ${n(pen + g.x / 1000 * size)} ${n(y + g.y / 1000 * size)} Tm <${code.toString(16).padStart(4, '0')}> Tj`);
        pen += g.adv / 1000 * size * (font === 'bold' ? 1.03 : 1);
      }
      ops.push(font === 'bold' ? 'ET Q' : 'ET');
      this.ops.push(ops.join(' '));
    }
  }
  line(x1: number, y1: number, x2: number, y2: number, {width = 0.5, gray = 0.75} = {}) {
    this.ops.push(`${n(gray)} G ${n(width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`);
  }
  rect(x: number, y: number, w: number, h: number, {gray = 0, rgb}: {gray?: number; rgb?: [number, number, number] | null} = {}) {
    this.ops.push(`${rgb ? rgb.map(n).join(' ') + ' rg' : n(gray) + ' g'} ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f`);
  }
  private images: PdfImageData[] = [];
  /** Draws an image (lib/image.ts PdfImage) scaled into the w×h box at (x, y), bottom-left. */
  image(x: number, y: number, w: number, h: number, img: PdfImageData) {
    let i = this.images.indexOf(img);
    if (i < 0) i = this.images.push(img) - 1;
    this.ops.push(`q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(y)} cm /Im${i} Do Q`);
  }
  /** Raw marker comment (e.g. to delimit the QR code for tests and tooling). */
  comment(text: string) { this.ops.push('% ' + text.replace(/[\r\n]/g, ' ')); }

  toBytes(): Uint8Array {
    if (!this.pages.length) this.addPage();
    const objects: string[] = [];
    const add = (body: string) => { objects.push(body); return objects.length; };
    const catalog = add(''), pagesId = add('');
    const fonts = (['regular', 'bold', 'mono'] as Font[]).map(f => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${FONT_NAME[f]} /Encoding /WinAnsiEncoding >>`));
    const embedded = [...this.glyphs.entries()].sort((a, b) => a[0] - b[0]).map(([i, used]) => `/E${i} ${embedFont(add, shaper!.fonts[i], used)} 0 R`).join(' ');
    const bin = (d: Uint8Array) => Buffer.from(d).toString('latin1');
    const xobjects = this.images.map((img, i) => {
      const mask = img.alpha ? add(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.alpha.length} >>\nstream\n${bin(img.alpha)}\nendstream`) : 0;
      const id = add(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /${img.colors === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /${img.filter}${mask ? ` /SMask ${mask} 0 R` : ''} /Length ${img.data.length} >>\nstream\n${bin(img.data)}\nendstream`);
      return `/Im${i} ${id} 0 R`;
    }).join(' ');
    const resources = `<< /Font << /F1 ${fonts[0]} 0 R /F2 ${fonts[1]} 0 R /F3 ${fonts[2]} 0 R${embedded ? ' ' + embedded : ''} >>${xobjects ? ` /XObject << ${xobjects} >>` : ''} >>`;
    const kids: number[] = [];
    for (const ops of this.pages) {
      const stream = ops.join('\n');
      const content = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(this.width)} ${n(this.height)}] /Resources ${resources} /Contents ${content} 0 R >>`));
    }
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    const infoEntries = Object.entries(this.info).map(([k, v]) => { this.unprintable ||= hasUnprintable(v); return `/${k.replace(/[^A-Za-z]/g, '')} ${pdfString(v)}`; }).join(' ');
    const info = add(`<< ${infoEntries} >>`);
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => { offsets.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Uint8Array(Buffer.from(out, 'latin1'));
  }
}

type UsedGlyphs = Map<number, {gid: number; adv: number; text: string}>;
/** One drawing can stand for several letters (in Arabic the dots are drawn apart, so b, t and th share one). Each letter
 *  then gets a code of its own after the font's last glyph, so that copied and searched text is what was written. */
function glyphCode(used: UsedGlyphs, g: ShapedGlyph, glyphs: number): number {
  const own = used.get(g.gid);
  if (!own) { used.set(g.gid, {gid: g.gid, adv: g.adv, text: g.text}); return g.gid; }
  if (own.text === g.text) return g.gid;
  let code = glyphs;
  for (; used.has(code); code++) { const u = used.get(code)!; if (u.gid === g.gid && u.text === g.text) return code; }
  if (code > 0xffff) return g.gid;
  used.set(code, {gid: g.gid, adv: g.adv, text: g.text});
  return code;
}

/** Writes a Type0 / CIDFontType2 font (Identity-H, full TrueType program, compressed) with widths and a ToUnicode map. */
function embedFont(add: (body: string) => number, f: EmbeddedFont, used: UsedGlyphs): number {
  const program = deflateSync(Buffer.from(f.data));
  const file = add(`<< /Length ${program.length} /Length1 ${f.data.length} /Filter /FlateDecode >>\nstream\n${program.toString('latin1')}\nendstream`);
  const name = f.name.replace(/[^A-Za-z0-9-]/g, '');
  const descriptor = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${f.bbox.map(v => Math.round(v)).join(' ')}] /ItalicAngle 0 /Ascent ${Math.round(f.ascent)} /Descent ${Math.round(f.descent)} /CapHeight ${Math.round(f.capHeight)} /StemV 80 /FontFile2 ${file} 0 R >>`);
  const gids = [...used.keys()].sort((a, b) => a - b);
  let toGid = '/Identity';
  if (gids.some(c => used.get(c)!.gid !== c)) {
    const map = Buffer.alloc((gids.at(-1)! + 1) * 2);
    for (const c of gids) map.writeUInt16BE(used.get(c)!.gid, c * 2);
    const packed = deflateSync(map);
    toGid = `${add(`<< /Length ${packed.length} /Filter /FlateDecode >>\nstream\n${packed.toString('latin1')}\nendstream`)} 0 R`;
  }
  const widths = gids.map(g => `${g} [${Math.round(used.get(g)!.adv)}]`).join(' ');
  const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /CIDToGIDMap ${toGid} /DW 1000 /W [${widths}] >>`);
  const utf16 = (t: string) => Array.from(t).map(ch => { const c = ch.codePointAt(0)!; if (c < 0x10000) return c.toString(16).padStart(4, '0'); const v = c - 0x10000; return ((0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 0x3ff)).toString(16)).padStart(8, '0'); }).join('');
  const mapped = gids.filter(g => used.get(g)!.text);
  const blocks: string[] = [];
  for (let i = 0; i < mapped.length; i += 100) {
    const chunk = mapped.slice(i, i + 100);
    blocks.push(`${chunk.length} beginbfchar\n${chunk.map(g => `<${g.toString(16).padStart(4, '0')}> <${utf16(used.get(g)!.text)}>`).join('\n')}\nendbfchar`);
  }
  const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
  const toUnicode = add(`<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`);
  return add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toUnicode} 0 R >>`);
}
