import * as C from '../core/communityPosts';
import { SeedPost } from '../core/communitySeed';
import { Place } from '../core/places';
import { regionFromAddress } from '../core/postRegions';
import { catalogueGallery, curatedPhoto } from './placeGallery';
import { regionForTaggedPlace } from './postRegion';

/**
 * The regional TEST posts: South Australia, Bali (Indonesia), Croatia, Italy and Japan, written for the test by
 * the two test explorers. Real public places; photos only where the app already has a licensed,
 * credited photo of that exact place (a reviewed bundled photo or its Commons photo in the
 * catalogue), otherwise the post is map-only. Regions come from the same code that tags real posts.
 */
function photoOf(p: C.PostPlace): { photo?: 'place-photo'; photoCredit?: string } {
  const place: Place = { id: p.id, kind: p.kind === 'area' ? 'scenic' : p.kind, name: p.name, lonlat: p.lonlat, source: 'curated', info: {} };
  const g = curatedPhoto(place) ?? catalogueGallery(place)[0] ?? null;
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

export function testSeeds(): SeedPost[] {
  return [
    seed({
      key: 'second-valley', account: 'explorer-b', daysAgo: 3, locality: 'Second Valley',
      place: { id: 'curated:second-valley', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true },
      caption: 'Test post: the little cove and jetty at Second Valley. Calm, clear water on a still morning, with rock pools either side of the jetty.',
      tips: [
        { key: 't1', account: 'explorer-a', minutesAfter: 90, text: 'Test tip: go early on a summer weekend, the small car park near the jetty fills up quickly.' },
        { key: 't2', account: 'explorer-b', minutesAfter: 140, replyTo: 't1', text: 'Test reply: agreed, and bring reef shoes for the rocks.' },
      ],
    }),
    seed({
      key: 'morialta-first-falls', account: 'explorer-a', daysAgo: 9,
      place: { id: 'curated:morialta-first-falls', name: 'First Falls, Morialta Conservation Park', kind: 'waterfall', lonlat: [138.7215, -34.899], verified: true },
      caption: 'Test post: First Falls at Morialta after a wet week. An easy gorge walk from the car park, and the lookout gives the best view of the falls.',
      tips: [{ key: 't1', account: 'explorer-b', minutesAfter: 300, text: 'Test tip: the falls are much smaller in late summer, winter and spring are the time to go.' }],
    }),
    seed({
      key: 'semaphore-jetty', account: 'explorer-b', daysAgo: 20, locality: 'Semaphore',
      place: { id: 'osm:w29222191', name: 'Semaphore Jetty', kind: 'beach', lonlat: [138.47698, -34.83757], verified: false },
      caption: 'Test post: an evening walk along Semaphore Jetty and the foreshore. Flat and easy, good for a sunset over the gulf.',
    }),
    seed({
      key: 'monkey-forest', account: 'explorer-a', daysAgo: 35, locality: 'Ubud',
      place: { id: 'osm:r9732447', name: 'Mandala Wisata Wenara Wana', kind: 'reserve', lonlat: [115.25811, -8.51877], verified: true },
      caption: 'Test post: the Sacred Monkey Forest in Ubud. Shady paths, mossy temple statues and a ravine bridge. Keep bags zipped, the monkeys are quick.',
      tips: [{ key: 't1', account: 'explorer-b', minutesAfter: 60, text: 'Test tip: leave food and loose sunglasses in the car or hotel.' }],
    }),
    seed({
      key: 'banyumala', account: 'explorer-b', daysAgo: 41,
      place: { id: 'osm:n4423304495', name: 'Banyumala Waterfall', kind: 'waterfall', lonlat: [115.10166, -8.2173], verified: true },
      caption: 'Test post: Banyumala twin waterfalls in the northern Bali highlands. A steep path down, then a cool swimming pool under the falls.',
    }),
    seed({
      key: 'kebun-raya-bali', account: 'explorer-a', daysAgo: 47, locality: 'Bedugul',
      place: { id: 'osm:w460354842', name: 'Kebun Raya Bali', kind: 'reserve', lonlat: [115.15405, -8.27408], verified: true },
      caption: 'Test post: Bali Botanic Garden up in the cool hills at Bedugul. Big lawns for a picnic and misty forest walks.',
    }),
    seed({
      key: 'plitvice', account: 'explorer-b', daysAgo: 60, mapOnly: true,
      address: { countryCode: 'HR', country: 'Croatia', state: 'Lika-Senj County', town: 'Plitvička Jezera' },
      place: { id: 'test:plitvice-lakes-np', name: 'Plitvice Lakes National Park', kind: 'reserve', lonlat: [15.61, 44.88], verified: false },
      caption: 'Test post (map only, no photo): Plitvice Lakes National Park. Boardwalks over terraced lakes and waterfalls, best early before the tour buses.',
    }),
    seed({
      key: 'granite-island', account: 'explorer-a', daysAgo: 12, locality: 'Victor Harbor',
      place: { id: 'test:granite-island', name: 'Granite Island', kind: 'reserve', lonlat: [138.6268, -35.5644], verified: false },
      caption: 'Test post: the causeway walk out to Granite Island from Victor Harbor, then the loop path around the boulders. Windy, so bring a jacket.',
    }),
    seed({
      key: 'piazzale-michelangelo', account: 'explorer-b', daysAgo: 70, mapOnly: true,
      address: { countryCode: 'IT', country: 'Italy', state: 'Tuscany', city: 'Florence' },
      place: { id: 'test:piazzale-michelangelo', name: 'Piazzale Michelangelo', kind: 'lookout', lonlat: [11.2650, 43.7629], verified: false },
      caption: 'Test post (map only, no photo): the view over Florence from Piazzale Michelangelo at sunset. A steep walk up from the river, worth it.',
    }),
    seed({
      key: 'piazza-del-campo', account: 'explorer-a', daysAgo: 72, mapOnly: true,
      address: { countryCode: 'IT', country: 'Italy', state: 'Tuscany', city: 'Siena' },
      place: { id: 'test:piazza-del-campo', name: 'Piazza del Campo', kind: 'heritage', lonlat: [11.3317, 43.3184], verified: false },
      caption: 'Test post (map only, no photo): Siena’s shell-shaped square. Climb the Torre del Mangia early for the view over the Tuscan hills.',
    }),
    seed({
      key: 'fushimi-inari', account: 'explorer-b', daysAgo: 90, mapOnly: true,
      address: { countryCode: 'JP', country: 'Japan', state: 'Kyoto Prefecture', city: 'Kyoto' },
      place: { id: 'test:fushimi-inari', name: 'Fushimi Inari-taisha', kind: 'heritage', lonlat: [135.7727, 34.9671], verified: false },
      caption: 'Test post (map only, no photo): the torii gate paths of Fushimi Inari. Quiet beyond the halfway point, start before 8am.',
    }),
  ];
}
