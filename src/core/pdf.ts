/**
 * A small PDF writer: words, lines and boxes on A4, in the two fonts every PDF reader already has. Pure, so a
 * document can be made on the phone with nothing sent anywhere and nothing installed. The file is plain ASCII.
 */
const WIDTHS = [
  [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
  [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556],
];
/** What WinAnsi keeps between 128 and 159. */
const HIGH: Record<string, number> = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
/** The same mark under another number: a minus sign, a narrow or fixed space, a tab. */
const SAME: Record<string, string> = { '−': '–', '\u202f': ' ', '\u2009': ' ', '\u00a0': ' ', '\t': ' ', '\r': '', '‑': '-' };
const code = (c: string): number | null => { const n = c.codePointAt(0)!; return (n >= 32 && n < 127) || (n >= 161 && n < 256) ? n : HIGH[c] ?? null; };
const codes = (s: string): (number | null)[] => [...s.normalize('NFC')].flatMap((c) => { const x = SAME[c] ?? c; return x ? [code(x)] : []; });

/** False when the words hold a letter these fonts don't have (Vietnamese, Greek, Chinese, an emoji): it would print wrong. */
export const pdfCanShow = (s: string) => codes(s.replace(/\n/g, ' ')).every((c) => c != null);
export const textWidth = (s: string, size: number, bold = false) => codes(s).reduce<number>((w, c) => w + WIDTHS[bold ? 1 : 0][(c ?? 63) - 32], 0) * size / 1000;

/** Words onto lines no wider than `width`; a word too long by itself is cut. */
export function wrap(s: string, size: number, width: number, bold = false): string[] {
  const out: string[] = [];
  for (const para of s.split('\n')) {
    let line = '';
    for (let word of para.split(/ +/)) {
      if (line && textWidth(`${line} ${word}`, size, bold) > width) { out.push(line); line = ''; }
      while (textWidth(word, size, bold) > width && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && textWidth(word.slice(0, n), size, bold) > width) n--;
        out.push(word.slice(0, n)); word = word.slice(n);
      }
      line = line ? `${line} ${word}` : word;
    }
    out.push(line);
  }
  return out;
}

export const A4 = { w: 595.28, h: 841.89 };
export type Ink = [number, number, number];
export const ink = (hex: string): Ink => [1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) / 255) * 1000) / 1000) as Ink;
const n = (x: number) => String(Math.round(x * 100) / 100);
const quoted = (s: string) => codes(s).map((c) => { const x = c ?? 63; return x === 40 || x === 41 || x === 92 ? `\\${String.fromCharCode(x)}` : x > 126 ? `\\${x.toString(8)}` : String.fromCharCode(x); }).join('');

/** `parts`: 1 grey, 3 colour */
export interface Picture { bytes: Uint8Array; w: number; h: number; parts: 1 | 3 }
/** Pages measured from the top left, in points. */
export class Pdf {
  private pages: string[][] = [[]];
  private pictures: Picture[] = [];
  get count() { return this.pages.length; }
  page() { this.pages.push([]); }
  private put(s: string, page = this.pages.length - 1) { this.pages[page].push(s); }
  text(s: string, x: number, y: number, size: number, o: { bold?: boolean; ink?: Ink; right?: boolean; page?: number } = {}) {
    const at = o.right ? x - textWidth(s, size, o.bold) : x;
    this.put(`BT /F${o.bold ? 2 : 1} ${n(size)} Tf ${(o.ink ?? [0, 0, 0]).join(' ')} rg ${n(at)} ${n(A4.h - y)} Td (${quoted(s)}) Tj ET`, o.page);
  }
  box(x: number, y: number, w: number, h: number, fill: Ink) { this.put(`${fill.join(' ')} rg ${n(x)} ${n(A4.h - y - h)} ${n(w)} ${n(h)} re f`); }
  line(x: number, y: number, to: number, colour: Ink, thick = 0.6) { this.put(`${colour.join(' ')} RG ${n(thick)} w ${n(x)} ${n(A4.h - y)} m ${n(to)} ${n(A4.h - y)} l S`); }
  /** A JPEG as it is, on this page. */
  jpeg(p: Picture, x: number, y: number, w: number, h: number) { let i = this.pictures.indexOf(p); if (i < 0) i = this.pictures.push(p) - 1; this.put(`q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(A4.h - y - h)} cm /I${i + 1} Do Q`); }

  file(title: string): string {
    const objects = ['<< /Type /Catalog /Pages 2 0 R /Lang (en-AU) /ViewerPreferences << /DisplayDocTitle true >> >>',
      `<< /Type /Pages /Count ${this.count} /Kids [${this.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
      ...['Helvetica', 'Helvetica-Bold'].map((f) => `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`),
      `<< /Title (${quoted(title)}) >>`];
    const first = 6 + this.pages.length * 2, pictures = this.pictures.length ? ` /XObject << ${this.pictures.map((_, i) => `/I${i + 1} ${first + i} 0 R`).join(' ')} >>` : '';
    this.pages.forEach((p, i) => {
      const body = p.join('\n');
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${pictures} >> /Contents ${7 + i * 2} 0 R >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    });
    for (const p of this.pictures) { const hex = `${[...p.bytes].map((b) => (b + 256).toString(16).slice(1)).join('')}>`; objects.push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /Device${p.parts === 1 ? 'Gray' : 'RGB'} /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${hex.length} >>\nstream\n${hex}\nendstream`); }
    let out = '%PDF-1.4\n';
    const at = objects.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return start; });
    const xref = out.length;
    return `${out}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  }
}
