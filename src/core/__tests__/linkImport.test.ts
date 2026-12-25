import { parseShared, safeUrl, searchTextFor } from '../linkImport';

describe('Save to Road Less Travelled: reading a shared link', () => {
  test('a Google Maps place link: the place pin and name, not the map view', () => {
    const s = parseShared('https://www.google.com/maps/place/Tegenungan+Waterfall/@-8.5752,115.2878,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-8.5753556!4d115.2899169');
    expect(s.app).toBe('google-maps');
    expect(s.name).toBe('Tegenungan Waterfall');
    expect(s.lonlat).toEqual([115.2899169, -8.5753556]);
  });

  test('Google Maps short link shared with its usual text: name from the text, no invented position', () => {
    const s = parseShared('Piazzale Michelangelo\nPiazzale Michelangelo, 50125 Firenze FI, Italy\nhttps://maps.app.goo.gl/AbCdEf123');
    expect(s.app).toBe('google-maps');
    expect(s.name).toBe('Piazzale Michelangelo');
    expect(s.lonlat).toBeNull();
    expect(s.hints[0]).toMatch(/Firenze/);
    expect(searchTextFor(s)).toBe('Piazzale Michelangelo');
  });

  test('query links, Apple Maps and geo: URIs', () => {
    expect(parseShared('https://www.google.com/maps/search/?api=1&query=-35.55,138.62').lonlat).toEqual([138.62, -35.55]);
    expect(parseShared('https://maps.google.com/?q=Hallett+Cove+Conservation+Park').name).toBe('Hallett Cove Conservation Park');
    const a = parseShared('https://maps.apple.com/?ll=-34.9285,138.6007&q=Adelaide%20Botanic%20Garden');
    expect(a).toMatchObject({ app: 'apple-maps', name: 'Adelaide Botanic Garden', lonlat: [138.6007, -34.9285] });
    expect(parseShared('geo:-8.51,115.26?q=-8.51,115.26(Ubud)')).toMatchObject({ app: 'geo', name: 'Ubud', lonlat: [115.26, -8.51] });
  });

  test('an Instagram reel: kept as a link with no position (Find location), tracking removed', () => {
    const s = parseShared('https://www.instagram.com/reel/C1abcDEF/?igsh=MTc4MmM1YmI2Ng==');
    expect(s).toMatchObject({ app: 'instagram', lonlat: null, name: null });
    expect(s.url).toBe('https://www.instagram.com/reel/C1abcDEF/');
  });

  test('a blog link with a caption, and plain text with no link', () => {
    const b = parseShared('Check out this!\nSecret swimming hole near Ubud\nhttps://example-travel.blog/bali/hidden?utm_source=x');
    expect(b).toMatchObject({ app: 'web', name: 'Secret swimming hole near Ubud', url: 'https://example-travel.blog/bali/hidden' });
    expect(parseShared('Second Valley jetty')).toMatchObject({ app: 'text', url: null, name: 'Second Valley jetty' });
  });

  test('unsafe links are refused, never kept: private hosts, IPs, logins, other schemes, oversized', () => {
    for (const bad of ['http://localhost:8081/x', 'http://192.168.1.10/', 'http://[::1]/', 'https://user:pw@example.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'https://intranet.local/a', 'https://x.com/' + 'a'.repeat(1200)]) {
      expect(safeUrl(bad).ok).toBe(false);
    }
    const s = parseShared('http://10.0.0.1/admin');
    expect(s.url).toBeNull();
    expect(s.refused).toMatch(/IP address/);
    expect(parseShared('x'.repeat(5000)).name).toBeNull(); // long junk isn't a name
  });

  test('impossible coordinates are ignored, not used', () => {
    expect(parseShared('https://www.google.com/maps/search/?api=1&query=123,456').lonlat).toBeNull();
    expect(parseShared('https://www.google.com/maps/@0,0,3z').lonlat).toBeNull();
  });
});
