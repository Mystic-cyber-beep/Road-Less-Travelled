import fs from 'fs';
import path from 'path';

/**
 * The map refuses a marker, layer or source whose id changes ("`id` cannot be changed"), and the whole screen goes down.
 * It happens when React keeps one and swaps its id: a stop's dot becoming its photo stopped a trip's replay.
 * So an id made from something needs a key made from the same things, and an either-or pair needs a key each.
 */
const TAG = /<(Marker|Layer|MapSource|GeoJSONSource|ViewAnnotation) (?:key=(\{`[^`]*`\}|\{[^}]*\}|"[^"]*") )?id=(\{`[^`]*`\}|\{[^}]*\}|"[^"]*")/g;
const made = (id: string) => (id.startsWith('{`') ? [...id.matchAll(/\$\{([^}]+)\}/g)].map((m) => m[1]) : id.startsWith('{') ? [id.slice(1, -1)] : []);

function slips(code: string): string[] {
  const out: string[] = [], tags = [...code.matchAll(TAG)];
  tags.forEach((t, i) => {
    const [, , key, id] = t;
    if (key) for (const v of made(id)) if (!key.split(/[^\w.]+/).includes(v) && !key.includes(`\${${v}}`)) out.push(`${id} can change while its key ${key} stays`);
    const or = /(\?|:)\s*$/.exec(code.slice(0, t.index)), next = tags[i + 1];
    if (or?.[1] === '?' && next && next[1] === t[1] && /[>})]\s*:\s*$/.test(code.slice(0, next.index)) && (!key || !next[2] || key === next[2])) out.push(`${id} or ${next[3]} needs a key each`);
  });
  return out;
}

test('nothing on a map can have its id changed under it', () => {
  const root = path.join(__dirname, '../..');
  const files = (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx$/.test(f));
  // `strong(id)` in the two trip maps is only ever given a fixed name
  const found = files.flatMap((f) => slips(fs.readFileSync(path.join(root, f), 'utf8')).map((x) => `${path.basename(f)}: ${x}`)).filter((x) => !/^(Poster)?TripMap\.tsx: \{`\$\{id\}-/.test(x));
  expect(found).toEqual([]);
});

test('it knows the mistake when it sees it', () => {
  expect(slips('{x ? <Marker key={s.id} id={`a-${i}`} b /> : <Marker key={s.id} id={`b-${i}`} />}')).toHaveLength(3);
  expect(slips('{x ? <Layer id="a" />\n : <Layer id="b" />}')).toHaveLength(1);
  expect(slips('{x ? <Marker key={`a-${i}`} id={`a-${i}`} /> : <Marker key={`b-${i}`} id={`b-${i}`} />}')).toEqual([]);
});
