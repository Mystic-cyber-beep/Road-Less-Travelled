/** Where to meet: with the map left far out (the app just opened), there was nothing to press but the search (live run 126). */
import * as fs from 'fs';
import * as path from 'path';
import { spotRow } from '../spotRow';

const at: [number, number] = [138.63, -35.5];
test('close in, the middle of the map can be chosen, as before', () => {
  for (const zoom of [8, 12, 16]) for (const find of [true, false]) expect(spotRow({ center: at, zoom }, find)).toEqual({ row: 'map', at });
});
test('far out its middle means nothing: then where you are can be, on the pages that can look for it', () => {
  for (const zoom of [1.2, 5, 7.95]) { expect(spotRow({ center: at, zoom }, true)).toEqual({ row: 'here' }); expect(spotRow({ center: at, zoom }, false)).toBeNull(); }
});
test('both pages that choose a meeting place can look for it, and only when it is pressed', () => {
  for (const f of ['new.tsx', '[id].tsx']) expect(fs.readFileSync(path.join(__dirname, '../../app/live', f), 'utf8')).toMatch(/<EndSheet [^>]*findMe=\{whereIAm\}/);
  const sheet = fs.readFileSync(path.join(__dirname, '../../components/PlanEndsPicker.tsx'), 'utf8');
  expect(sheet.match(/findMe\(\)/g)).toHaveLength(1);
});
