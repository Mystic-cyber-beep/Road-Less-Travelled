import type { PlaceKind } from './places';
import { editsBetween, foldName } from './placeMatch';

/**
 * The everyday things people type that aren't the name of a place: "petrol", "toilets", "coffee near me",
 * "chemist in Hahndorf", "take me to Glenelg", "12 smith st". Worked out on the phone; nothing is sent from here.
 */
export interface Near {
  id: string; one: string; many: string;
  /** what people type, spelt as `foldName` leaves it */
  words: string[];
  /** how OpenStreetMap marks it (Overpass filters, any of them) */
  tags: string[];
  /** in a city there is one on every corner: ask about a smaller square first */
  dense?: boolean;
  /** what a day out can turn on: fetched together, and kept on the phone for where there is no reception */
  needed?: boolean;
  /** the app's own checked places of these kinds count too, with no connection */
  kinds?: PlaceKind[];
  icon: string;
  note?: string;
  /** somewhere to eat: what each says of somebody's food needs counts (core/eat.ts) */
  eat?: boolean;
}
const n = (id: string, one: string, many: string, words: string, tags: string[], icon: string, more: Partial<Near> = {}): Near => ({ id, one, many, words: [...new Set(words.split(',').map((w) => foldName(w)))], tags, icon, ...more });
const open = '["access"!~"^(private|no|customers|permit)$"]';

export const NEAR: Near[] = [
  n('fuel', 'Petrol station', 'petrol stations', 'petrol,petrol station,petrol pump,servo,fuel,fuel station,diesel,unleaded,gas,gas station,service station', ['["amenity"="fuel"]'], 'car', { needed: true }),
  n('charge', 'Car charger', 'car chargers', 'ev charger,ev charging,ev,charger,car charger,charging station,electric car charger,electric charger,ev station', ['["amenity"="charging_station"]["access"!~"^(private|no)$"]'], 'flash', { needed: true }),
  n('toilets', 'Toilets', 'public toilets', 'toilet,toilets,public toilet,public toilets,loo,loos,dunny,restroom,restrooms,bathroom,bathrooms,wc,washroom,disabled toilet,accessible toilet', [`["amenity"="toilets"]${open}`], 'water', { needed: true }),
  n('water', 'Drinking water', 'drinking water taps', 'drinking water,water,water tap,water fountain,drinking fountain,water refill,refill', ['["amenity"="drinking_water"]'], 'water', { needed: true }),
  n('hospital', 'Hospital', 'hospitals', 'hospital,hospitals,emergency,emergency department,emergency room,er,a and e', ['["amenity"="hospital"]'], 'medkit', { needed: true, note: 'If it’s an emergency, ring the emergency number now. Not every hospital here has an emergency department.' }),
  n('chemist', 'Chemist', 'chemists', 'chemist,chemists,pharmacy,pharmacies,drugstore,drug store', ['["amenity"="pharmacy"]'], 'medkit', { needed: true }),
  n('doctor', 'Doctor', 'doctors and clinics', 'doctor,doctors,gp,medical center,medical clinic,clinic', ['["amenity"~"^(doctors|clinic)$"]'], 'medkit'),
  n('dentist', 'Dentist', 'dentists', 'dentist,dentists', ['["amenity"="dentist"]'], 'medkit'),
  n('vet', 'Vet', 'vets', 'vet,vets,veterinary,animal hospital', ['["amenity"="veterinary"]'], 'paw'),
  n('coffee', 'Café', 'cafés', 'coffee,coffee shop,cafe,cafes,brunch,breakfast', ['["amenity"="cafe"]'], 'cafe', { dense: true, kinds: ['cafe'], eat: true }),
  n('food', 'Place to eat', 'places to eat', 'food,dinner,lunch,eat,eats,hungry,im hungry,i am hungry,place to eat,places to eat,somewhere to eat,something to eat,where to eat,where can i eat,where can we eat,where could we eat,where should we eat', ['["amenity"~"^(restaurant|cafe|fast_food|pub)$"]', '["shop"="bakery"]'], 'restaurant', { dense: true, kinds: ['cafe'], eat: true }),
  n('restaurant', 'Restaurant', 'restaurants', 'restaurant,restaurants', ['["amenity"="restaurant"]', '["amenity"="fast_food"]'], 'restaurant', { dense: true, eat: true }),
  n('takeaway', 'Takeaway', 'takeaways', 'takeaway,takeaways,take away,fast food', ['["amenity"="fast_food"]'], 'fast-food', { dense: true, eat: true }),
  n('chips', 'Fish and chips', 'fish and chip shops', 'fish and chips,fish n chips,fish chips,chippy,fish and chip shop', ['["amenity"~"^(fast_food|restaurant)$"]["cuisine"~"fish"]', '["amenity"~"^(fast_food|restaurant)$"]["name"~"[Ff]ish|[Ss]eafood"]'], 'fish', { eat: true }),
  n('pizza', 'Pizza', 'pizza places', 'pizza,pizzas,pizza shop,pizzeria', ['["amenity"~"^(fast_food|restaurant)$"]["cuisine"~"pizza"]', '["amenity"~"^(fast_food|restaurant)$"]["name"~"[Pp]izz"]'], 'pizza', { eat: true }),
  n('bakery', 'Bakery', 'bakeries', 'bakery,bakeries,baker,pie shop', ['["shop"="bakery"]'], 'cafe', { eat: true }),
  n('icecream', 'Ice cream', 'ice cream shops', 'ice cream,icecream,gelato,ice cream shop', ['["amenity"="ice_cream"]', '["shop"="ice_cream"]'], 'ice-cream', { eat: true }),
  n('pub', 'Pub', 'pubs and bars', 'pub,pubs,bar,bars,beer,tavern', ['["amenity"~"^(pub|bar)$"]'], 'beer', { dense: true, eat: true }),
  n('supermarket', 'Supermarket', 'supermarkets', 'supermarket,supermarkets,groceries,grocery,grocery store,grocery shop,food shopping', ['["shop"="supermarket"]'], 'cart'),
  n('deli', 'Corner shop', 'corner shops', 'deli,milk bar,corner shop,corner store,convenience store', ['["shop"~"^(convenience|deli)$"]'], 'cart'),
  n('bottleshop', 'Bottle shop', 'bottle shops', 'bottle shop,bottleshop,bottle o,bottlo,liquor store,off licence,off license', ['["shop"~"^(alcohol|wine)$"]'], 'wine'),
  n('shops', 'Shopping centre', 'shopping centres', 'shopping center,shopping centers,shops,shopping,mall,shopping mall', ['["shop"~"^(mall|department_store)$"]'], 'bag'),
  n('hardware', 'Hardware shop', 'hardware shops', 'hardware,hardware store,hardware shop', ['["shop"~"^(doityourself|hardware)$"]'], 'hammer'),
  n('opshop', 'Op shop', 'op shops', 'op shop,op shops,opshop,thrift store,thrift shop,charity shop,second hand shop', ['["shop"~"^(charity|second_hand)$"]'], 'shirt', { kinds: ['thrift'] }),
  n('atm', 'Cash machine', 'cash machines', 'atm,atms,cash,cash machine,cash point', ['["amenity"="atm"]', '["amenity"="bank"]["atm"="yes"]'], 'cash'),
  n('bank', 'Bank', 'banks', 'bank,banks', ['["amenity"="bank"]'], 'cash'),
  n('post', 'Post office', 'post offices', 'post office,post offices,australia post,auspost', ['["amenity"="post_office"]'], 'mail'),
  n('parking', 'Parking', 'car parks', 'parking,car park,car parks,carpark,carparks,somewhere to park,free parking', [`["amenity"="parking"]${open}`], 'car', { dense: true, note: 'Check the signs: the map may not know a time limit or a fee.' }),
  n('playground', 'Playground', 'playgrounds', 'playground,playgrounds,play ground', [`["leisure"="playground"]${open}`], 'happy', { dense: true }),
  n('rest', 'Rest stop', 'rest stops', 'rest stop,rest stops,rest area,rest areas,roadside stop,truck stop,place to pull over,somewhere to pull over', ['["highway"~"^(rest_area|services)$"]'], 'bed'),
  n('park', 'Park', 'parks', 'park,parks', ['["leisure"="park"]["name"]'], 'leaf', { dense: true }),
  n('dogpark', 'Dog park', 'dog parks', 'dog park,dog parks,off leash,off leash park', ['["leisure"="dog_park"]'], 'paw'),
  n('bbq', 'Picnic or barbecue spot', 'picnic and barbecue spots', 'bbq,bbqs,barbecue,barbeque,picnic,picnic spot,picnic area,picnic table', ['["amenity"="bbq"]', '["tourism"="picnic_site"]', '["leisure"="picnic_site"]'], 'restaurant', { kinds: ['picnic'] }),
  n('stay', 'Place to stay', 'places to stay', 'hotel,hotels,motel,motels,accommodation,accomodation,hostel,bnb,b and b,place to stay,somewhere to stay', ['["tourism"~"^(hotel|motel|hostel|guest_house)$"]'], 'bed'),
  n('camp', 'Campground', 'campgrounds', 'campground,campgrounds,camping,campsite,camp site,campsites,caravan park,caravan parks', ['["tourism"~"^(camp_site|caravan_site)$"]["name"]'], 'bonfire', { kinds: ['camp'] }),
  n('library', 'Library', 'libraries', 'library,libraries', ['["amenity"="library"]'], 'library'),
  n('pool', 'Swimming pool', 'swimming pools', 'swimming pool,swimming pools,pool,pools,swimming center,aquatic center', ['["leisure"~"^(sports_centre|swimming_pool|water_park)$"]["name"~"[Ss]wim|[Aa]quatic|[Pp]ool|[Ll]eisure"]'], 'water'),
  n('gym', 'Gym', 'gyms', 'gym,gyms,fitness center', ['["leisure"="fitness_centre"]'], 'barbell'),
  n('mechanic', 'Mechanic', 'mechanics and tyre shops', 'mechanic,mechanics,car repair,tyres,tires,tyre shop', ['["shop"~"^(car_repair|tyres)$"]'], 'build'),
  n('carwash', 'Car wash', 'car washes', 'car wash,carwash', ['["amenity"="car_wash"]'], 'car'),
  n('train', 'Train or tram stop', 'train and tram stops', 'train,train station,railway station,station,tram,tram stop', ['["railway"~"^(station|halt|tram_stop)$"]'], 'train'),
  n('bus', 'Bus stop', 'bus stops', 'bus,bus stop,bus stops', ['["highway"="bus_stop"]'], 'bus', { dense: true }),
  n('airport', 'Airport', 'airports', 'airport,airports', ['["aeroway"="aerodrome"]["iata"]'], 'airplane'),
  n('cinema', 'Cinema', 'cinemas', 'cinema,cinemas,movies,movie theater,the movies', ['["amenity"="cinema"]'], 'film'),
  n('museum', 'Museum', 'museums and galleries', 'museum,museums,gallery,art gallery', ['["tourism"~"^(museum|gallery)$"]'], 'library'),
  n('dump', 'Tip or recycling centre', 'tips and recycling centres', 'dump,tip,the tip,rubbish dump,recycling center,waste transfer station', ['["amenity"="waste_transfer_station"]', '["amenity"="recycling"]["recycling_type"="centre"]'], 'trash'),
  // the app's own, all on the phone
  n('beach', 'Beach', 'beaches', 'beach,beaches,the beach', ['["natural"="beach"]["name"]'], 'umbrella', { kinds: ['beach'] }),
  n('lookout', 'Lookout', 'lookouts', 'lookout,lookouts,viewpoint,views,scenic lookout', ['["tourism"="viewpoint"]["name"]'], 'eye', { kinds: ['lookout'] }),
  n('waterfall', 'Waterfall', 'waterfalls', 'waterfall,waterfalls', ['["waterway"="waterfall"]["name"]', '["natural"="waterfall"]["name"]'], 'water', { kinds: ['waterfall'] }),
];
/** "Where can I eat?" and the like are questions, never the name of somewhere. */
export const EAT = NEAR.find((k) => k.id === 'food')!;
const byWord = new Map(NEAR.flatMap((k) => k.words.map((w) => [w, k] as const)));

/** What the words ask for. `text`: the words to search by name, without the polite parts. */
export interface Asked {
  text: string;
  near?: {
    what: Near;
    /** they said so ("near me", "in Hahndorf") or it is nothing but the word; otherwise only worth trying when no place is called that */
    sure: boolean;
    /** near a place, by name, instead of near the person */
    where?: string;
    /** "near me": no name is meant at all */
    only: boolean;
  };
  own?: 'home' | 'work';
  /** wanted a price, which the map doesn't have */
  price?: boolean;
  at?: [number, number];
}

const OWN: Record<string, 'home' | 'work'> = { home: 'home', 'my home': 'home', 'my house': 'home', 'my place': 'home', 'home address': 'home', work: 'work', 'my work': 'work', 'the office': 'work', office: 'work', 'my office': 'work' };
/** Chains by the names they're called. */
const CALLED: Record<string, string> = { maccas: 'McDonald’s', macdonalds: 'McDonald’s', mcdonalds: 'McDonald’s', woolies: 'Woolworths', 'hungry jacks': 'Hungry Jack’s', hj: 'Hungry Jack’s', salvos: 'Salvos Stores', 'dan murphys': 'Dan Murphy’s', kmart: 'Kmart', dominos: 'Domino’s', 'red rooster': 'Red Rooster' };

export function readAsked(typed: string): Asked {
  const at = coordinates(typed);
  if (at) return { text: typed.trim(), at };
  let text = typed.trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' ');
  const polite = /^(?:(?:please )?(?:take me|navigate|directions?|drive|go|get me|walk|route|head)(?: to| home$)|how (?:do i|to) get to|where(?:’|')?s|where is|where are|where can i (?:get|find|buy)|find(?: me)?|show me|i need|looking for|search for)(?: (?:a|an|some|the))? /i;
  if (/^(take me|go|drive|navigate|get me) home$/i.test(text)) text = 'home';
  else text = text.replace(polite, '') || text;
  const price = /\b(cheap|cheapest)\b/i.test(text);
  const said = /\b(near ?me|near ?by|near here|around (?:me|here)|close ?by|close to me|nearest|closest)\b/i.test(text);
  const bare = text.replace(/\b(near ?me|near ?by|near here|around (?:me|here)|close ?by|close to me|(?:the )?(?:nearest|closest)|open now|open late|still open|cheap(?:est)?|good|best)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const q = foldName(bare);
  if (!q) return { text };
  if (OWN[q]) return { text: bare, own: OWN[q] };
  const what = byWord.get(q);
  // "best" and "good" may be in a real name; only words about where are taken away for a name search
  const name = CALLED[q] ?? tidyAddress(said ? bare : text);
  if (what) return { text: name, near: { what, sure: true, only: said || bare !== text || what === EAT }, ...(price ? { price } : {}) };
  // "chemist in Hahndorf", "petrol near the airport"
  const words = q.split(' '), put = /^(.+?) (?:in|near|at|around|by|close to) (.+)$/.exec(q);
  if (put && byWord.has(put[1])) return { text: name, near: { what: byWord.get(put[1])!, sure: true, where: put[2], only: true }, ...(price ? { price } : {}) };
  for (let k = Math.min(3, words.length - 1); k > 0; k--) {
    const front = byWord.get(words.slice(0, k).join(' ')), back = byWord.get(words.slice(-k).join(' '));
    // "Victoria Park" and "Hahndorf Bakery" are names first
    if (front) return { text: name, near: { what: front, sure: false, where: words.slice(k).join(' '), only: false }, ...(price ? { price } : {}) };
    if (back) return { text: name, near: { what: back, sure: false, where: words.slice(0, -k).join(' '), only: false }, ...(price ? { price } : {}) };
  }
  const slip = nearly(q);
  if (slip) return { text: name, near: { what: slip, sure: said, only: said }, ...(price ? { price } : {}) };
  return { text: name };
}

/** "toliets", "resturant", "chemst": one of the words, a letter or two out. */
function nearly(q: string): Near | null {
  if (q.length < 5) return null;
  const max = q.length < 8 ? 1 : 2;
  let best = max + 1, hit: Near | null = null;
  for (const [w, k] of byWord) if (w.length > 4 && w[0] === q[0]) { const d = editsBetween(q, w, max); if (d < best) { best = d; hit = k; } }
  return hit;
}

/** "-34.92, 138.6" as copied from somewhere else: [lon, lat]. */
export function coordinates(typed: string): [number, number] | null {
  const m = /^\s*\(?\s*(-?\d{1,2}\.\d{2,})\s*°?\s*([ns])?\s*[, ]\s*(-?\d{1,3}\.\d{2,})\s*°?\s*([ew])?\s*\)?\s*$/i.exec(typed);
  if (!m) return null;
  const lat = Number(m[1]) * (/s/i.test(m[2] ?? '') && !m[1].startsWith('-') ? -1 : 1), lon = Number(m[3]) * (/w/i.test(m[4] ?? '') && !m[3].startsWith('-') ? -1 : 1);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
}

const ROADS: Record<string, string> = { st: 'street', str: 'street', rd: 'road', ave: 'avenue', av: 'avenue', tce: 'terrace', ter: 'terrace', terr: 'terrace', hwy: 'highway', cres: 'crescent', cr: 'crescent', crt: 'court', ct: 'court', pl: 'place', dr: 'drive', drv: 'drive', pde: 'parade', blvd: 'boulevard', bvd: 'boulevard', ln: 'lane', gr: 'grove', gve: 'grove', cl: 'close', esp: 'esplanade', cct: 'circuit', sq: 'square', pkwy: 'parkway' };
/**
 * A street address as the map spells it: "3/12 smith st, prospect" is "12 smith street, prospect". Only
 * where the short word can't be the start of a name: "St Peters" and "12 St Vincent St" keep their first one.
 */
export function tidyAddress(typed: string): string {
  const t = typed.trim(), numbered = /^(?:(?:unit|flat|u)\s*)?\d+[a-z]?(?:\s*[/,-]\s*\d+[a-z]?)?\s+\S/i.test(t);
  let s = numbered ? t.replace(/^(?:(?:unit|flat|u)\s*)?\d+[a-z]?\s*[/,]\s*(?=\d+[a-z]?\s)/i, '').replace(/^unit\s+\S+\s+(?=\d)/i, '') : t;
  const words = s.split(' ');
  s = words.map((w, i) => {
    const bareWord = w.replace(/[.,]+$/, ''), long = ROADS[bareWord.toLowerCase()];
    if (!long || !i) return w;
    const last = i === words.length - 1 || /,$/.test(w), afterName = i > (numbered ? 1 : 0);
    // without a number only the end of the street's name is sure: "mt barker rd", "Lake St Clair" isn't one
    return afterName && (numbered || last) ? long + (/,$/.test(w) ? ',' : '') : w;
  }).join(' ');
  return s;
}
/** The number in a typed street address, and the rest: for saying so when the map has the street but not the house. */
export function houseIn(typed: string): { number: string; street: string } | null {
  const m = /^(\d{1,5}[a-z]?)\s+([^\d].{2,})$/i.exec(tidyAddress(typed));
  return m ? { number: m[1], street: m[2] } : null;
}
