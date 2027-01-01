import fs from 'fs';
import path from 'path';

/**
 * On Android the map library closes the whole app when it is asked something ("what is drawn here?", "how close are we?") before
 * it has loaded (31 Dec: Home did, at every opening). So nothing asks the map directly: only through readyMap().
 */
const ASKS = /(getZoom|getCenter|getBounds|getBearing|getPitch|getViewState|project|unproject|queryRenderedFeatures|createStaticMapImage|showAttribution)\(/;
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? (f.name === '__tests__' ? [] : files(path.join(dir, f.name))) : /\.tsx?$/.test(f.name) ? [path.join(dir, f.name)] : []));

test('the map is asked nothing before it has loaded', () => {
  const bad: string[] = [];
  for (const f of files(path.join(__dirname, '../..'))) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/Ref\.current\??\./.test(line) && ASKS.test(line.slice(line.search(/Ref\.current\??\./)))) bad.push(`${f}:${i + 1}`);
    });
  }
  expect(bad).toEqual([]);
  const map = fs.readFileSync(path.join(__dirname, '../ExploreMap.tsx'), 'utf8');
  expect(map).toContain('readyMap = () => (mapReady.current ? mapRef.current : null)');
  expect(map).toMatch(/onDidFinishLoadingMap=\{\(\) => \{ mapReady\.current = true;/);
});

test('what is drawn is asked only once the picture is finished, and not from before the map, or the app, was left', () => {
  const map = fs.readFileSync(path.join(__dirname, '../ExploreMap.tsx'), 'utf8');
  for (const f of files(path.join(__dirname, '../..'))) if (!f.endsWith('ExploreMap.tsx')) expect({ f, asks: /\.queryRenderedFeatures\(/.test(fs.readFileSync(f, 'utf8')) }).toEqual({ f, asks: false });
  expect(map.match(/queryRenderedFeatures\(/g)).toHaveLength(1);
  expect(map).toMatch(/if \(!map \|\| !drawn\.current\) return null;\s*const \[found, zoom\] = await Promise\.all\(\[map\.queryRenderedFeatures/);
  expect(map).toMatch(/front\.current = true; drawn\.current = false;[\s\S]{0,120}'change', \(\) => \{ drawn\.current = false; \}[\s\S]{0,60}front\.current = false; drawn\.current = false;/);
  expect(map).toMatch(/onDidFinishRenderingFrameFully=\{finished\}/);
});
