// Embedded fonts and HarfBuzz shaping in PDFs (lib/pdf-fonts.ts, lib/pdf.ts): Indian scripts, Greek
// and Cyrillic are drawn with embedded Noto fonts instead of "?", text stays extractable, and plain
// WinAnsi documents are byte-for-byte the same with or without the shaper.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import '../support/ts-resolve.mjs';

const pdf = await import('../../lib/pdf.ts');
const {ensurePdfFonts, ttfMetrics} = await import('../../lib/pdf-fonts.ts');
const dir = mkdtempSync(join(tmpdir(), 'pdffonts-'));
const doc = lines => { const d = new pdf.PdfDocument(); lines.forEach((l, i) => d.text(48, 780 - i * 24, l, {size: 14})); return Buffer.from(d.toBytes()); };

test('WinAnsi-only documents are identical with and without the shaper', async () => {
  pdf.setPdfShaper(null);
  const lines = ['Scope of work', 'Total with GST Rs.1,180', 'Café · über — “quoted”'];
  const before = doc(lines);
  await ensurePdfFonts();
  assert.ok(doc(lines).equals(before), 'same bytes');
  // A character outside WinAnsi was "?" before; now it is a real glyph.
  pdf.setPdfShaper(null);
  assert.match(doc(['naïve']).toString('latin1'), /\(na\?ve\)/);
  await ensurePdfFonts().then(s => pdf.setPdfShaper(s));
  assert.doesNotMatch(doc(['naïve']).toString('latin1'), /\(na\?ve\)/);
});

test('Indian scripts, Greek and Cyrillic are embedded, shaped and extractable', async () => {
  const shaper = await ensurePdfFonts();
  assert.ok(shaper && shaper.fonts.length >= 9);
  const lines = ['Client: स्टूडियो क्षत्रिय', 'தமிழ் ஸ்டுடியோ', 'ಕನ್ನಡ తెలుగు മലയാളം বাংলা ગુજરાતી ਪੰਜਾਬੀ', 'Ελληνικά Русский Łódź'];
  const bytes = doc(lines);
  const text = bytes.toString('latin1');
  assert.match(text, /\/Subtype \/Type0/); assert.match(text, /\/CIDFontType2/); assert.match(text, /\/ToUnicode/); assert.match(text, /\/FontFile2/);
  assert.doesNotMatch(text, /\(Client: \?/, 'no question marks for Devanagari');
  writeFileSync(join(dir, 'f.pdf'), bytes);
  const extracted = execFileSync('pdftotext', [join(dir, 'f.pdf'), '-'], {stdio: 'pipe'}).toString().replace(/\s+/g, '');
  for (const word of ['Русский', 'Ελληνικά', 'Łódź']) assert.ok(extracted.includes(word), word);
  assert.ok(extracted.includes('क्षत्रि') || extracted.includes('क्ष'), 'Devanagari conjuncts extract as text');
  // Conjunct shaping: क्ष is one ligature glyph, not three, in Noto Sans Devanagari.
  const dev = shaper.fontFor('क'.codePointAt(0));
  assert.ok(shaper.shape('क्ष', dev).length < 3);
  // Widths follow the shaped advances, so wrapping works for these scripts too.
  assert.ok(pdf.textWidth('स्टूडियो', 10) > 10);
  execFileSync('pdftoppm', ['-r', '20', '-f', '1', '-l', '1', '-png', join(dir, 'f.pdf'), join(dir, 'p')], {stdio: 'pipe'});
});

test('TrueType metrics come from the font tables; non-TrueType files are rejected', async () => {
  const {readFileSync} = await import('node:fs');
  const m = ttfMetrics(new Uint8Array(readFileSync(join(process.cwd(), 'assets/fonts/NotoSans-Regular.ttf'))));
  assert.equal(m.upem, 1000); assert.ok(m.ascent > 700 && m.descent < 0 && m.capHeight > 500);
  assert.throws(() => ttfMetrics(new Uint8Array(64)), /TrueType/);
});

test('PDF-06: Arabic, Hebrew and Urdu print in the order they are read, and copy out as written', async () => {
  const {visualPieces, paragraphDirection} = await import('../../lib/bidi.ts');
  pdf.setPdfShaper(await ensurePdfFonts());
  const lines = ['عقد تصميم موقع إلكتروني', 'מסמך היקף עבודה', 'ماہانہ خدمات کا معاہدہ', 'ثلاث صفحات بتسليم الموافقة', 'तत्व तत्व'];
  for (const l of lines) assert.equal(pdf.hasUnprintable(l), false, l);
  writeFileSync(join(dir, 'rtl.pdf'), doc(lines));
  const extracted = execFileSync('pdftotext', [join(dir, 'rtl.pdf'), '-'], {stdio: 'pipe'}).toString().replace(/[\u200e\u200f\u202a-\u202e\f]/g, '').split('\n').filter(Boolean);
  // Letters that share a drawing (ب ت ث, ف ق) keep their own text.
  for (const l of lines.slice(0, 4)) assert.ok(extracted.includes(l), `${l}\n${extracted.join('\n')}`);
  // A price inside Arabic keeps its digits in order, and its currency is read after it, from right to left.
  assert.deepEqual(visualPieces('السعر 12,500.00 AED فقط').map(p => p.text.trim()).filter(Boolean), ['فقط', 'AED', '12,500.00', 'السعر']);
  assert.deepEqual(visualPieces('Client: שלום (A)').map(p => [p.text, p.rtl]), [['Client: ', false], ['שלום', true], [' (A)', false]]);
  // Marks that would turn a text round (a known trick with file names and amounts) change nothing.
  assert.deepEqual(visualPieces('pay \u202e0001\u202c now'), [{text: 'pay 0001 now', rtl: false}]);
  assert.equal(paragraphDirection('1. شركة Al Noor'), 'rtl'); assert.equal(paragraphDirection('Al Noor شركة'), 'ltr');
});

test('PDF-06: a right-to-left paragraph keeps its direction on every line and stands at the right', async () => {
  pdf.setPdfShaper(await ensurePdfFonts());
  const {paragraphDirection} = await import('../../lib/bidi.ts');
  const lines = pdf.wrap('يلتزم المصمم بما يلي Figma Sketch Photoshop Illustrator InDesign ثم يسلم الملفات', 90, 12);
  assert.ok(lines.length > 3 && lines.some(l => /^\u200f[A-Z]/.test(l)), JSON.stringify(lines));
  for (const l of lines) { assert.equal(paragraphDirection(l), 'rtl', l); assert.ok(pdf.textWidth(l, 12) <= 90); }
  const x = (text, opts) => { const d = new pdf.PdfDocument(); d.text(50, 700, text, opts); return Number(/1 0 0 1 ([\d.]+) 700 Tm/.exec(Buffer.from(d.toBytes()).toString('latin1'))[1]); };
  assert.ok(x('سلام', {size: 12, width: 400}) > 400); assert.ok(x('سلام', {size: 12}) < 60);
  const d = new pdf.PdfDocument(); d.text(50, 700, 'Hello', {size: 12, width: 400});
  assert.match(Buffer.from(d.toBytes()).toString('latin1'), /50 700 Td \(Hello\)/, 'left-to-right text stays where it was');
});
