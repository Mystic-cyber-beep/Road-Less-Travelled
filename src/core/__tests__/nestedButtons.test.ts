import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';

/**
 * The iPhone reads a pressable as one single thing, so a button inside another one can't be reached with
 * VoiceOver ("Let in" to a convoy was like that). A row holding other buttons must step back: {...holdsButtons}.
 */
const files: string[] = [];
(function walk(d: string) {
  for (const f of readdirSync(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.tsx')) files.push(p); }
})('src');
const BUTTONS = /^(Button|IconButton|Pressable|TouchableOpacity|Switch|Chip|TextInput|Input|Slider)$/;
/** These do exactly what the row around them does, so nothing is lost by reading the row as one. */
const SAME = ['pins/index.tsx <PinPhoto>', 'app/plan.tsx <PlacePhoto>', 'app/plan.tsx <Button>', 'AdventureHome.tsx <PlacePhoto>'];

test('no button is hidden inside another one on iPhone', () => {
  const bad: string[] = [];
  for (const f of files) {
    const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node, inside: string | null) => {
      let next = inside;
      if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
        const h = ts.isJsxElement(n) ? n.openingElement : n, tag = h.tagName.getText(), a = h.attributes.getText(), press = /\bonPress=/.test(a);
        if (inside && (BUTTONS.test(tag) || press) && !SAME.some((s) => { const [file, t] = s.split(' '); return f.endsWith(file) && t === `<${tag}>`; })) bad.push(`${f}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1} <${tag}> inside ${inside}`);
        const own = h.attributes.properties.map((p) => p.getText()); // not what sits inside a prop's own JSX
        const steps = own.some((p) => /holdsButtons|^accessible=\{false\}/.test(p));
        if ((/^(Pressable|Card|Touchable\w*)$/.test(tag) && press && !steps) || (own.includes('accessible') && tag === 'View' && !/\bonPress=/.test(a))) next = `<${tag}>`;
      }
      ts.forEachChild(n, (c) => visit(c, next));
    };
    visit(src, null);
  }
  expect(bad.filter((b) => !/PinBoard/.test(b))).toEqual([]);
});

test('Save stays where it is when "Discard" appears as the car stops', () => {
  const s = readFileSync('src/app/(tabs)/index.tsx', 'utf8');
  const ask = s.slice(s.indexOf("ask === 'finish' ?"), s.indexOf("ask === 'discard' ?"));
  expect(ask.indexOf('Discard this drive')).toBeGreaterThan(0);
  expect(ask.indexOf('Discard this drive')).toBeLessThan(ask.indexOf('Save drive'));
});
