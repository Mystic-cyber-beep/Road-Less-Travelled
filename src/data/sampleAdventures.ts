import { SharedAdventure } from '../core/adventures';

/**
 * Editorial sample adventures for the test build (labelled "Sample" on screen). Real public places
 * and roads around Adelaide, each stop with a reviewed Wikimedia Commons photo; coordinates are the
 * same reviewed points as the sample Inspiration posts and the scenic-drive list. Times and
 * distances are estimates. Not a community post and not from anyone's recorded journey.
 * To be checked by Kara on a real outing before any are presented as more than samples.
 */
export const SAMPLE_ADVENTURES: SharedAdventure[] = [
  {
    id: 'adv:hills-summit-loop',
    title: 'Over the top: a hills summit loop',
    activity: 'drive',
    theme: 'hills',
    start: { name: 'Brownhill Creek, Mitcham', lonlat: [138.642, -34.987] },
    stops: [
      { id: 'summit', name: 'Mount Lofty Summit', kind: 'lookout', lonlat: [138.7085, -34.978], stopMin: 30, photoId: 'mount-lofty-summit',
        note: 'The highest point of the ranges: the Flinders Column and the view across Adelaide to the gulf.',
        via: [[138.66, -34.945], [138.727, -34.959]], viaName: 'up Greenhill Road, then along Summit Road' },
      { id: 'garden', name: 'Mount Lofty Botanic Garden', kind: 'garden', lonlat: [138.717, -34.984], stopMin: 60, optional: true, photoId: 'mount-lofty-botanic-garden',
        note: 'Cool-climate gardens on the eastern slope. The autumn colour is the famous part.' },
    ],
    loop: true,
    returnVia: [[138.724, -34.9235], [138.682, -34.915]],
    returnViaName: 'down Norton Summit Road through the foothills',
    summary: 'Climb into the hills on Greenhill Road, run along the top of the ranges to the summit lookout, wander the botanic garden, and wind back down Norton Summit Road.',
    road: 'Sealed roads; steep and winding in places',
    cautions: [
      'Mount Lofty Botanic Garden has set opening hours and charges for parking: check before you go.',
      'Parks and gardens can close on high fire danger days.',
      'Greenhill and Norton Summit Roads are popular with cyclists: give them room on the bends.',
    ],
    heroPhotoId: 'mount-lofty-summit',
    credit: 'Editorial sample',
    sample: true,
    checked: '2026-12-23',
  },
  {
    id: 'adv:coast-henley-maslin',
    title: 'Jetties and cliffs: Henley to Maslin Beach',
    activity: 'drive',
    theme: 'coast',
    start: { name: 'Henley Beach (Henley Square)', lonlat: [138.493, -34.92] },
    stops: [
      { id: 'brighton', name: 'Brighton Beach and jetty', kind: 'beach', lonlat: [138.515, -35.017], stopMin: 30, photoId: 'brighton-beach',
        note: 'A long sandy beach and jetty, a short walk from the train station.',
        via: [[138.512, -34.98]], viaName: 'along the coast road from Glenelg' },
      { id: 'hallett', name: 'Hallett Cove Conservation Park', kind: 'reserve', lonlat: [138.505, -35.076], stopMin: 60, photoId: 'hallett-cove-cp',
        note: 'A boardwalk along the cliffs past the Sugarloaf, with ancient glacial rock on show.',
        via: [[138.517, -35.033]] },
      { id: 'maslin', name: 'Maslin Beach', kind: 'beach', lonlat: [138.472, -35.229], stopMin: 45, photoId: 'maslin-beach',
        note: 'A long beach under coloured cliffs. The southern end is a clothing-optional beach.' },
    ],
    loop: false,
    summary: 'South along the coast from Henley: Brighton’s jetty, the cliff-top boardwalk at Hallett Cove, and a long beach under coloured cliffs to finish.',
    road: 'Sealed roads all the way; the Hallett Cove boardwalk has steps',
    cautions: [
      'The Hallett Cove boardwalk has many steps and no shade.',
      'Swim only at patrolled beaches, between the flags.',
      'The southern end of Maslin Beach is clothing-optional.',
    ],
    heroPhotoId: 'hallett-cove-cp',
    credit: 'Editorial sample',
    sample: true,
    checked: '2026-12-23',
  },
  {
    id: 'adv:foothills-falls',
    title: 'Two gorges and their waterfalls',
    activity: 'drive',
    theme: 'nature',
    start: { name: 'Morialta Conservation Park, Rostrevor', lonlat: [138.72, -34.896] },
    stops: [
      { id: 'first-falls', name: 'First Falls, Morialta', kind: 'waterfall', lonlat: [138.7215, -34.899], stopMin: 75, onFoot: true, photoId: 'morialta-first-falls',
        note: 'Walk up the gorge from the car park to the first of Morialta’s three falls. Best after rain.' },
      { id: 'second-falls', name: 'Second Falls, Waterfall Gully', kind: 'waterfall', lonlat: [138.6795, -34.9705], stopMin: 90, photoId: 'waterfall-gully-second-falls',
        note: 'Park at Waterfall Gully and climb past First Falls to Second Falls, up a steeper track.' },
      { id: 'brownhill', name: 'Brownhill Creek', kind: 'reserve', lonlat: [138.642, -34.987], stopMin: 45, optional: true, photoId: 'brownhill-creek',
        note: 'A shady creek-side path with picnic spots, for a gentle finish.' },
    ],
    loop: false,
    summary: 'Two of Adelaide’s foothill gorges in a day: Morialta’s First Falls, then the climb to Second Falls at Waterfall Gully, with an optional creek-side picnic to finish.',
    road: 'Sealed roads; the walks are on dirt tracks, steep in places',
    cautions: [
      'The falls run best after rain and can be a trickle in summer.',
      'Tracks close on catastrophic fire danger days and after storm damage: check National Parks SA before you go.',
      'The track to Second Falls is steep and rocky: wear proper shoes.',
    ],
    heroPhotoId: 'morialta-first-falls',
    credit: 'Editorial sample',
    sample: true,
    checked: '2026-12-23',
  },
];
