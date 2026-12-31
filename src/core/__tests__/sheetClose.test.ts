import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';
import { afterSheets, holdWords, pageInFront, sheetStep, sheetUp, typingInSheet, whenTyped } from '../sheetClose';

const mockWent: string[] = [];
jest.mock('expo-router', () => ({ router: { push: (p: string) => { mockWent.push(`push ${p}`); }, dismissTo: (p: string) => { mockWent.push(`tab ${p}`); } } }));
const { redirectSystemPath } = require('../../app/+native-intent') as typeof import('../../app/+native-intent');
const { openTapped } = require('../../hooks/useDriveNotificationTaps') as typeof import('../../hooks/useDriveNotificationTaps');
const tap = (url: string) => openTapped({ notification: { request: { content: { data: { url } } } } } as any);

/** A sheet, told what is in front of it just as CloseWithPage is. */
function sheet(first: string | null) {
  let at: string | null = null; const down = sheetUp(), s = { closed: 0, show, down };
  function show(where: string | null) { const r = sheetStep(at, where, typingInSheet()); at = r.at; if (r.close) s.closed++; }
  show(first); return s;
}
beforeEach(() => { mockWent.length = 0; jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

test('a link that opens another page closes the sheet over the first one, once', () => {
  const s = sheet('{}');
  expect(redirectSystemPath({ path: 'roadlesstravelled://journey/sample-drive', initial: false })).toContain('journey/sample-drive'); // left to the router
  s.show(null); expect(s.closed).toBe(1);
  s.show(null); s.show('{}'); expect(s.closed).toBe(1); // even if it is still there when they come back
  s.down();
});

test('the same for a notification, and for the sheets that belong to no page', () => {
  const s = sheet('planner-1 {}');
  tap('roadlesstravelled://journey/7'); expect(mockWent).toEqual(['push /journey/7']);
  s.show('journey-2 {"id":"7"}'); expect(s.closed).toBe(1); s.down();
  // the same page asked for another place is another page
  const p = sheet('place-photos-1 {"p":"a"}'); p.show('place-photos-2 {"p":"b"}'); expect(p.closed).toBe(1); p.down();
});

test('nothing closes while the page stays, or before the sheet’s own page has come to the front', () => {
  const s = sheet(null); s.show('{}'); s.show('{}'); expect(s.closed).toBe(0); s.down();
});

test('a sheet that opens a page itself is closed by its own button, and not a second time', () => {
  let shown = true, closed = 0, at = sheetStep(null, '{}', false).at;
  const down = sheetUp(), onClose = () => { closed++; shown = false; down(); };
  onClose(); // then router.push(...)
  if (shown) { const r = sheetStep(at, null, false); at = r.at; if (r.close) onClose(); }
  expect(closed).toBe(1);
});

test('words typed and not saved keep the sheet, and a link to a tab waits for them', () => {
  const s = sheet('{}'), saved = holdWords();
  s.show(null); expect(s.closed).toBe(0); // a page opened behind it
  expect(redirectSystemPath({ path: 'roadlesstravelled://discoveries', initial: false })).toBe('');
  tap('roadlesstravelled://');
  expect(mockWent).toEqual([]); // going there would take the page away, and the words with it
  saved(); jest.runAllTimers(); expect(mockWent).toEqual([]); // rubbed out, but still at it
  s.down(); jest.runAllTimers(); expect(mockWent).toEqual(['tab /']); // the last one asked for, once
  jest.runAllTimers(); expect(mockWent).toHaveLength(1);
});

test('with nothing typed, or no sheet, a link to a tab goes at once', () => {
  whenTyped(() => mockWent.push('a'));
  const s = sheet('{}'); whenTyped(() => mockWent.push('b')); s.down();
  const w = holdWords(); whenTyped(() => mockWent.push('c')); w();
  jest.runAllTimers(); expect(mockWent).toEqual(['a', 'b', 'c']);
});

/** Something typed in a sheet, and a link to Discover tapped over it. */
const heldLink = () => { pageInFront('pins'); const s = sheet('{}'), w = holdWords(); whenTyped(() => mockWent.push('discover')); return () => { w(); s.down(); }; };

test('a link that waited is let go once another page has been opened, or after a minute', () => {
  let close = heldLink(); pageInFront('journey'); close(); jest.runAllTimers(); expect(mockWent).toEqual([]); // the journey tapped later stays
  close = heldLink(); pageInFront('journey'); pageInFront('pins'); close(); jest.runAllTimers(); expect(mockWent).toEqual([]); // and back again
  close = heldLink(); close(); pageInFront('board-new'); jest.runAllTimers(); expect(mockWent).toEqual([]); // the board just made
  close = heldLink(); jest.advanceTimersByTime(61_000); close(); jest.runAllTimers(); expect(mockWent).toEqual([]);
  close = heldLink(); jest.advanceTimersByTime(50_000); close(); jest.runAllTimers(); expect(mockWent).toEqual(['discover']);
});

test('a page that has to leave does, however late, and a link tapped since comes after it', () => {
  pageInFront('track'); const s = sheet('{}'), w = holdWords();
  afterSheets(() => mockWent.push('left')); const back = afterSheets(() => mockWent.push('never')); back();
  jest.advanceTimersByTime(3 * 3_600_000); whenTyped(() => mockWent.push('discover'));
  w(); s.down(); jest.runAllTimers(); expect(mockWent).toEqual(['left', 'discover']);
});

const files: string[] = [];
(function walk(d: string) { for (const f of readdirSync(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.tsx')) files.push(p); } })('src');
const each = (f: string, see: (tag: string, n: ts.JsxElement | ts.JsxSelfClosingElement) => void) => {
  const visit = (n: ts.Node) => { if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) see((ts.isJsxElement(n) ? n.openingElement : n).tagName.getText(), n); ts.forEachChild(n, visit); };
  visit(ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
};

test('everything that covers the page closes with it, and every box in a sheet says when it holds words', () => {
  const bad: string[] = [], root: string[] = [];
  for (const f of files) {
    const code = readFileSync(f, 'utf8');
    each(f, (tag, n) => {
      if (tag === 'Modal' && !/<CloseWithPage\b/.test(f.endsWith('PinButton.tsx') ? n.parent.getText() : n.getText())) bad.push(`${f}: a Modal without CloseWithPage`);
      if (/^(Modal|Sheet)$/.test(tag) && /<(TextInput|Input)\b/.test(n.getText()) && !/\buseWords\(/.test(code)) bad.push(`${f}: typing in a sheet without useWords`);
      if (tag === 'Sheet' && /\beveryPage\b/.test((ts.isJsxElement(n) ? n.openingElement : n).getText())) root.push(f.split('/').pop()!);
    });
  }
  expect(bad).toEqual([]);
  // the ones in the root layout have no page of their own to watch
  expect(root.sort()).toEqual(['ClosedNote.tsx', 'NavSheet.tsx', 'PinButton.tsx']);
});

test('Finish and Save are part of the map page, never in a sheet a link could close', () => {
  const inSheet: string[] = [], seen = new Set<string>();
  for (const f of files) each(f, (tag, n) => {
    const id = /^<\w+[^>]*?testID=(?:"|\{[^}]*?')(rec-[a-z-]+)/.exec(n.getText())?.[1];
    if (!id) return; seen.add(id);
    for (let p: ts.Node = n.parent; p; p = p.parent) if (ts.isJsxElement(p) && /^(Modal|Sheet)$/.test(p.openingElement.tagName.getText())) inSheet.push(id);
  });
  expect([...seen]).toEqual(expect.arrayContaining(['rec-finish', 'rec-save-walk']));
  each('src/app/(tabs)/index.tsx', (tag, n) => { if (/^(Modal|Sheet)$/.test(tag) && /<Recording(Bar|Card)\b/.test(n.getText())) inSheet.push('RecordingBar'); });
  expect(inSheet).toEqual([]);
});
