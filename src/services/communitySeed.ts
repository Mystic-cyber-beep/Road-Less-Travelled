import * as C from '../core/communityPosts';
import { SeedPost } from '../core/communitySeed';
import { Place } from '../core/places';
import { regionFromAddress } from '../core/postRegions';
import { leadPhoto } from './placeGallery';
import { regionForTaggedPlace } from './postRegion';

/**
 * The regional TEST posts: South Australia, New Zealand, Bali (Indonesia), Croatia, Italy and Japan, written for the test by
 * the two test explorers. Real public places; photos only where the app already has a licensed,
 * credited photo of that exact place (a reviewed bundled photo or its Commons photo in the
 * catalogue), otherwise the post is map-only. Regions come from the same code that tags real posts.
 */
function photoOf(p: C.PostPlace): { photo?: 'place-photo'; photoCredit?: string } {
  const place: Place = { id: p.id, kind: p.kind === 'area' ? 'scenic' : p.kind, name: p.name, lonlat: p.lonlat, source: 'curated', info: {} };
  const g = leadPhoto(place);
  return g ? { photo: 'place-photo', photoCredit: `${g.short} · licensed photo of this place, used for a test post` } : {};
}

function seed(x: Omit<SeedPost, 'photo' | 'photoCredit' | 'region'> & { locality?: string; mapOnly?: boolean; address?: Parameters<typeof regionFromAddress>[0] }): SeedPost {
  const { locality, mapOnly, address, ...rest } = x;
  return {
    ...rest,
    ...(mapOnly ? {} : photoOf(x.place)),
    region: address ? regionFromAddress(address) : regionForTaggedPlace(x.place, null, locality),
  };
}

/** A drive's real road, end to end between public places (src/data/feedRoads.json, from OpenStreetMap). */
function road(id: string, from: string, to: string): SeedPost['route'] {
  const r = (require('../data/feedRoads.json') as Record<string, { km: number; line: [number, number][] }>)[id];
  return r ? { line: r.line, from, to, km: r.km } : undefined;
}

export function testSeeds(): SeedPost[] {
  return [
    seed({
      key: 'rapid-bay-drive', account: 'explorer-b', daysAgo: 1,
      place: { id: 'scenic:route-52-hills-seascapes', name: 'Rapid Bay', kind: 'scenic', lonlat: [138.1870, -35.5244], verified: true },
      route: road('scenic:route-52-hills-seascapes', 'Rapid Bay', 'Normanville'),
      caption: 'Test post: You come over the hill and just stop talking. Then it is coast all the way to Normanville.',
    }),
    seed({
      key: 'brighton-jetty', account: 'explorer-a', daysAgo: 2,
      place: { id: 'scenic:coast-glenelg-seacliff', name: 'Brighton Jetty', kind: 'scenic', lonlat: [138.5147, -35.0170], verified: true },
      route: road('scenic:coast-glenelg-seacliff', 'Glenelg', 'Seacliff'),
      caption: 'Test post: A Tuesday. Chips, this, and home by eight. You do not need a holiday to have a night out.',
    }),
    seed({
      key: 'norton-street', account: 'explorer-b', daysAgo: 6,
      place: { id: 'scenic:norton-summit-road', name: 'Norton Summit', kind: 'scenic', lonlat: [138.7257, -34.9225], verified: true },
      caption: 'Test post: Nothing special. Just never been down this one.',
    }),
    seed({
      key: 'left-or-right', account: 'explorer-b', daysAgo: 2, mapOnly: true,
      place: { id: 'osm:w56255423', name: 'Horsnell Gully', kind: 'reserve', lonlat: [138.70487, -34.93551], verified: true },
      caption: 'Test post: Played left or right with the kids. They picked every turn. We ended up here.',
    }),
    seed({
      key: 'sellicks-drive', account: 'explorer-b', daysAgo: 5,
      place: { id: 'scenic:route-31-coastal', name: 'Sellicks Beach', kind: 'scenic', lonlat: [138.4540, -35.3330], verified: true },
      route: road('scenic:route-31-coastal', 'Port Willunga', 'Sellicks Beach'),
      caption: 'Test post: Red cliffs, white sand, an hour from town. The coast road is short, so stop often.',
    }),
    seed({
      key: 'port-willunga', account: 'explorer-a', daysAgo: 7, locality: 'Port Willunga',
      place: { id: 'curated:port-willunga', name: 'Port Willunga', kind: 'beach', lonlat: [138.4617, -35.2609], verified: true },
      caption: 'Test post: The jetty’s gone. The sunset stayed. Bring something warm for after.',
    }),
    seed({
      key: 'summit-road-drive', account: 'explorer-a', daysAgo: 15,
      place: { id: 'scenic:summit-road', name: 'Mount Lofty', kind: 'scenic', lonlat: [138.7065, -34.9925], verified: true },
      route: road('scenic:summit-road', 'Crafers', 'Summertown'),
      caption: 'Test post: The whole city, laid out at your feet. Go at dusk and watch the lights come on.',
    }),
    seed({
      key: 'second-valley', account: 'explorer-b', daysAgo: 3, locality: 'Second Valley',
      place: { id: 'curated:second-valley', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true },
      caption: 'Test post: One tiny jetty, clear water, no plans. Rock pools either side when the tide is out.',
      tips: [
        { key: 't1', account: 'explorer-a', minutesAfter: 90, text: 'Test tip: go early on a summer weekend, the small car park near the jetty fills up quickly.' },
        { key: 't2', account: 'explorer-b', minutesAfter: 140, replyTo: 't1', text: 'Test reply: agreed, and bring reef shoes for the rocks.' },
      ],
    }),
    seed({
      key: 'morialta-first-falls', account: 'explorer-a', daysAgo: 9,
      place: { id: 'curated:morialta-first-falls', name: 'First Falls, Morialta Conservation Park', kind: 'waterfall', lonlat: [138.7215, -34.899], verified: true },
      caption: 'Test post: Go after rain. It is an easy gorge walk from the car park, and the lookout has the best view of the falls.',
      tips: [{ key: 't1', account: 'explorer-b', minutesAfter: 300, text: 'Test tip: the falls are much smaller in late summer, winter and spring are the time to go.' }],
    }),
    seed({
      key: 'semaphore-jetty', account: 'explorer-a', daysAgo: 4, locality: 'Semaphore',
      place: { id: 'osm:w29222191', name: 'Semaphore Jetty', kind: 'beach', lonlat: [138.47698, -34.83757], verified: false },
      caption: 'Test post: Just a little walk, and the sun going down. Flat and easy, with the sea beside you all the way.',
    }),
    seed({
      key: 'tautuku-bay', account: 'explorer-b', daysAgo: 28,
      address: { countryCode: 'NZ', country: 'New Zealand', state: 'Otago', town: 'Papatowai' },
      place: { id: 'scenic:nz-catlins', name: 'Tautuku Bay', kind: 'scenic', lonlat: [169.4300, -46.5930], verified: true },
      route: road('scenic:nz-catlins', 'Papatowai', 'Tautuku Bay'),
      caption: 'Test post: A whole bay, and nobody in it. Worth every bend of the Catlins road.',
    }),
    seed({
      key: 'monkey-forest', account: 'explorer-a', daysAgo: 35, locality: 'Ubud', mapOnly: true, // its photo showed visitors' faces
      place: { id: 'osm:r9732447', name: 'Ubud Monkey Forest', kind: 'reserve', lonlat: [115.25811, -8.51877], verified: true },
      caption: 'Test post: Mossy statues, shady paths, cheeky locals. Keep bags zipped, the monkeys are quick.',
      tips: [{ key: 't1', account: 'explorer-b', minutesAfter: 60, text: 'Test tip: leave food and loose sunglasses in the car or hotel.' }],
    }),
    seed({
      key: 'banyumala', account: 'explorer-b', daysAgo: 41,
      place: { id: 'osm:n4423304495', name: 'Banyumala Waterfall', kind: 'waterfall', lonlat: [115.10166, -8.2173], verified: true },
      caption: 'Test post: Twin falls, and you can swim under them. It is a steep path down.',
    }),
    seed({
      key: 'kebun-raya-bali', account: 'explorer-a', daysAgo: 47, locality: 'Bedugul',
      place: { id: 'osm:w460354842', name: 'Kebun Raya Bali', kind: 'reserve', lonlat: [115.15405, -8.27408], verified: true },
      caption: 'Test post: Cool air, big lawns, bring a picnic. The forest walks are lovely in the mist.',
    }),
    seed({
      key: 'plitvice', account: 'explorer-b', daysAgo: 60, mapOnly: true,
      address: { countryCode: 'HR', country: 'Croatia', state: 'Lika-Senj County', town: 'Plitvička Jezera' },
      place: { id: 'test:plitvice-lakes-np', name: 'Plitvice Lakes National Park', kind: 'reserve', lonlat: [15.61, 44.88], verified: false },
      caption: 'Test post: Lakes that pour into lakes that pour into lakes. All on boardwalks. I am still thinking about it.',
    }),
    seed({
      key: 'granite-island', account: 'explorer-a', daysAgo: 12, locality: 'Victor Harbor',
      place: { id: 'test:granite-island', name: 'Granite Island', kind: 'reserve', lonlat: [138.6268, -35.5644], verified: false },
      caption: 'Test post: Out over the causeway, once around the boulders. Windy, so bring a jacket.',
    }),
    seed({
      key: 'piazzale-michelangelo', account: 'explorer-b', daysAgo: 70, mapOnly: true,
      address: { countryCode: 'IT', country: 'Italy', state: 'Tuscany', city: 'Florence' },
      place: { id: 'test:piazzale-michelangelo', name: 'Piazzale Michelangelo', kind: 'lookout', lonlat: [11.2650, 43.7629], verified: false },
      caption: 'Test post: Walk up slowly. Sit on the steps. Watch Florence turn gold.',
    }),
    seed({
      key: 'piazza-del-campo', account: 'explorer-a', daysAgo: 72, mapOnly: true,
      address: { countryCode: 'IT', country: 'Italy', state: 'Tuscany', city: 'Siena' },
      place: { id: 'test:piazza-del-campo', name: 'Piazza del Campo', kind: 'heritage', lonlat: [11.3317, 43.3184], verified: false },
      caption: 'Test post: A square shaped like a shell, and everyone just lies down in it.',
    }),
    seed({
      key: 'fushimi-inari', account: 'explorer-b', daysAgo: 90, mapOnly: true,
      address: { countryCode: 'JP', country: 'Japan', state: 'Kyoto Prefecture', city: 'Kyoto' },
      place: { id: 'test:fushimi-inari', name: 'Fushimi Inari-taisha', kind: 'heritage', lonlat: [135.7727, 34.9671], verified: false },
      caption: 'Test post: Keep climbing. The crowds give up at the first lookout and then it is only you and the gates.',
    }),
  ];
}
