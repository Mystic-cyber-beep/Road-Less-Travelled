import * as fs from 'fs';
import * as path from 'path';

/**
 * Metro tries every `.ts` file before any `.tsx` file, so `Foo.ts` next to `Foo.android.tsx`
 * silently wins on phones. That once stopped the home-screen widgets from ever updating.
 */
it('no plain .ts file shadows a platform-specific .tsx file', () => {
  const clashes: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      const m = e.name.match(/^(.*)\.(android|ios|native)\.tsx$/);
      if (m && fs.existsSync(path.join(dir, `${m[1]}.ts`))) clashes.push(p);
    }
  };
  walk(path.join(__dirname, '..'));
  expect(clashes).toEqual([]);
});
