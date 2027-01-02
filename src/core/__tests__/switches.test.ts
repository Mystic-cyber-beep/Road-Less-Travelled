import { readFileSync } from 'fs';
import { slowSwitches } from '../switches';

const later = () => { let done!: () => void; const p = new Promise<void>((r) => { done = r; }); return { p, done }; };

it('a second switch pressed while the first is still being set up is not lost', async () => {
  const did: string[] = [], a = later();
  const s = slowSwitches<'drives' | 'walks'>(async (w, on) => { if (w === 'drives') await a.p; did.push(`${w} ${on}`); }, () => {});
  s.press('drives', true);
  const end = s.press('walks', true);
  expect([s.wished('drives'), s.wished('walks')]).toEqual([true, true]); // shown as pressed at once
  a.done(); await end;
  expect(did).toEqual(['drives true', 'walks true']);
  expect([s.wished('drives'), s.wished('walks')]).toEqual([undefined, undefined]);
});

it('on and off again before its turn: only the last one counts; a failure holds nothing up', async () => {
  const did: string[] = [], a = later();
  const s = slowSwitches<'drives' | 'walks'>(async (w, on) => { if (w === 'drives') { await a.p; throw new Error('no'); } did.push(`${w} ${on}`); }, () => {});
  s.press('drives', true); s.press('walks', true);
  const end = s.press('walks', false);
  expect(s.wished('walks')).toBe(false);
  a.done(); await end;
  expect(did).toEqual(['walks false']);
  expect(s.wished('drives')).toBeUndefined(); // back to what it really is
});

it('the page for automatic recording never ignores a press', () => {
  const page = readFileSync('src/app/auto-recording.tsx', 'utf8');
  expect(page).toContain('slowSwitches');
  expect(page).not.toMatch(/!busy\s*&&/);
});
