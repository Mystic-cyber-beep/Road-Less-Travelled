import { readFileSync } from 'fs';
import { join } from 'path';
const read = (f: string) => readFileSync(join(__dirname, '../..', f), 'utf8');

test('when recording can’t start, nobody is shown the phone’s own error: only the problem report has it', () => {
  const s = read('services/tracking.ts');
  expect(s).not.toMatch(/reason: e\?\.message|: e\?\.message \?\?/);
  const problem = s.slice(s.indexOf('const startProblem'), s.indexOf('const startProblem') + 420);
  expect(problem).toContain('Help with recording'); expect(problem).not.toContain('message');
});
test('the recording card has no technical words, and Finish is the same red as every main button', () => {
  const s = read('app/(tabs)/index.tsx');
  expect(s).not.toMatch(/GPS good|waiting for GPS|no GPS signal/);
  for (const id of ['"rec-finish"', "'rec-save-drive'", '"rec-try-again"']) { const line = s.split('\n').find((l) => l.includes('testID=') && l.includes(id))!; expect(line).toContain('kind="cta"'); expect(line).not.toContain('t.record'); }
});
test('the postcard offer sits in line on the map, never over a button', () => {
  expect(read('app/(tabs)/_layout.tsx')).not.toContain('PostcardOffer');
  expect(read('components/PostcardOffer.tsx')).not.toContain("position: 'absolute'");
});
