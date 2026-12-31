/**
 * Photos somebody has looked at and thought "I want to go there", with the one reason to go. Only these lead Discover.
 * The key is the Commons file name. `why` says only what is on the place's own record (curatedPlaces.json) or can be
 * seen in the photo. `top`: good enough to be the first thing on the page. `plain`: a fair record of it,
 * but not a photo that makes anyone want to go, so it isn't on the page at all. `sunset`: its record says to go at sunset.
 */
export interface Worth { why: string; top?: true; sunset?: true; plain?: true; /** the months it is worth it, when its record gives a season (the falls run after rain) */ months?: number[] }
export const WORTH_LEADING: Record<string, Worth> = {
  'Port Willunga Old Jetty Sunset.jpg': { why: 'The old jetty’s legs still stand in the sea, and the sun goes down behind them.', top: true, sunset: true },
  'Second Valley Beach (50074386452).jpg': { why: 'A tiny cove between two headlands, with rock pools and clear, sheltered water.', top: true },
  'Hallett Cove Sugarloaf (48927310358).jpg': { why: 'A boardwalk runs along the cliff top, right past a pink and white hill.', top: true },
  'Moana-Ochre-point-0857.jpg': { why: 'Bright orange boulders where the beach runs out, with surf right beside you.', top: true },
  'Semaphore Jetty, Adelaide (DSCF4231).jpg': { why: 'Low tide leaves warm pools to wade in, right beside a long timber jetty.', top: true },
  'Brighton Beach (50332680816).jpg': { why: 'Walk out over the shallows on a slim jetty, then get a coffee a few steps away.', top: true },
  'Henley-Beach-helicopter-2099.jpg': { why: 'A wide beach that faces the sunset, with cafés opening straight onto the sand.', sunset: true, top: true },
  'Palm house, Adelaide Botanic Gardens - oblique.JPG': { why: 'A glass palm house standing in its own green lawn.' },
  'Brownhill Creek path - panoramio.jpg': { why: 'A shady path along the creek, under the trees.' },
  'Giants cave - morialta falls park.jpg': { why: 'Wooden steps up to a lookout, right in front of a big cave in the rock.' },
  'Onkaparinga NP river.JPG': { why: 'A deep gorge with still pools at the bottom and lookouts along the rim.' },
  'Maslin-Beach-1264.jpg': { why: 'A long sweep of sand, with coloured cliffs at the far end.' },
  'Sellicks Beach.jpg': { why: 'Hills that come right down to a long curve of blue water.' },
  'Granite Island Nature Park - panoramio (1).jpg': { why: 'Big granite rocks sloping down to the open sea.' },
  'Horsnell Gully.JPG': { why: 'The stone ruins of an early farm, tucked in a steep-sided gully.' },
  'Afternoon light, Menglers Hill Lookout, Barossa Valley, South Australia (6178264796).jpg': { why: 'Look out over the Barossa’s vineyards, with carved stones on the lawn beside you.' },
  'Eden Valley Lookout.jpg': { why: 'Rolling hills and vineyards, from a lookout right by the road.', plain: true },
  'Ingalalla Waterfalls.jpg': { why: 'A short, easy walk to a waterfall in a small rocky gorge.', months: [5, 6, 7, 8, 9, 10, 11] },
  'Waitpinga Beach, early evening, looking east, Jan 2012.jpg': { why: 'Wild Southern Ocean surf and long dunes. One for looking at, not swimming.' },
};
