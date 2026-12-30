import { COUNTRIES } from './postRegions';
import { EXACT, PlaceIndex, foldName, indexPlaces, matchPlaces } from './placeMatch';

/**
 * Names people often misspell, so a near miss can be looked up under its right spelling. Names only:
 * where a place is always comes from the map search, never from here. "a|b" are two spellings of one
 * place, the first being the one to look up. Being missing from this list only means no suggestion.
 */
const NAMES = `Adelaide,Aldinga Beach,Angaston,Ardrossan,Arkaroola,Balhannah,Barmera,Beachport,Berri,Birdwood,Blinman,Bridgewater,Burra,Ceduna,Clare,Coffin Bay,Coober Pedy,Coonawarra,Cowell,Crafers,Edithburgh,Encounter Bay,Gawler,Glenelg,Goolwa,Gumeracha,Hahndorf,Hawker,Kadina,Kapunda,Keith,Kingscote,Kingston SE,Leigh Creek,Lobethal,Loxton,Lyndoch,Macclesfield,Mannum,Marree,McLaren Vale,Meadows,Meningie,Moonta,Morialta,Mount Barker,Mount Gambier,Murray Bridge,Mylor,Myponga,Naracoorte,Normanville,Noarlunga,Nuriootpa,Onkaparinga,Oodnadatta,Parachilna,Parndana,Penneshaw,Penola,Peterborough,Port Augusta,Port Elliot,Port Lincoln,Port Noarlunga,Port Pirie,Port Willunga,Quorn,Renmark,Robe,Roxby Downs,Semaphore,Stirling,Strathalbyn,Streaky Bay,Tanunda,Tumby Bay,Uraidla,Victor Harbor,Waikerie,Wallaroo,Whyalla,Willunga,Wilpena Pound,Woodside,Yankalilla,Yorketown,
Andamooka,Bordertown,Cape Jervis,Carrickalinga,Cudlee Creek,Echunga,Elliston,Hallett Cove,Innamincka,Jamestown,Kimba,Maitland,Marion Bay,Maslin Beach,Melrose,Millicent,Minlaton,Morgan,Oakbank,Orroroo,Port Vincent,Rapid Bay,Second Valley,Stansbury,Tailem Bend,Wilmington,Wudinna,
Ballina,Bathurst,Bega,Bellingen,Bermagui,Berry,Blackheath,Bondi Beach,Bowral,Broken Hill,Cooma,Cronulla,Dorrigo,Dubbo,Eden,Forster,Gerringong,Goulburn,Grafton,Huskisson,Jenolan Caves,Jervis Bay,Jindabyne,Kangaroo Valley,Kiama,Kosciuszko,Leura,Lismore,Lithgow,Manly,Moss Vale,Mount Tomah,Nambucca Heads,Narooma,Orange,Parkes,Parramatta,Shellharbour,Tathra,Thredbo,Tumut,Wentworth Falls,Woolgoolga,
Albany,Alice Springs,Ballarat,Batemans Bay,Beechworth,Bendigo,Brisbane,Broome,Bundaberg,Byron Bay,Cairns,Canberra,Coffs Harbour,Coonabarabran,Daylesford,Echuca,Esperance,Exmouth,Fremantle,Geelong,Gundagai,Hervey Bay,Hobart,Kalgoorlie,Katoomba,Kununurra,Launceston,Lorne,Maroochydore,Melbourne,Merimbula,Mildura,Mooloolaba,Mudgee,Newcastle,Noosa Heads,Nowra,Port Macquarie,Queenscliff,Rockhampton,Strahan,Sydney,Tamworth,Toowoomba,Townsville,Uluru|Ayers Rock,Ulladulla,Wagga Wagga,Warrnambool,Wollongong,Woolloomooloo,Yamba,Yulara,
Aoraki|Mount Cook,Auckland,Christchurch,Coromandel,Dunedin,Kaikoura,Queenstown,Rotorua,Taupo,Tauranga,Te Anau,Wanaka,Wellington,Whakatane,Whangarei,Whitianga,
Akaroa,Arrowtown,Blenheim,Cardrona,Franz Josef,Gisborne,Glenorchy,Greymouth,Hanmer Springs,Hokitika,Invercargill,Kaitaia,Lake Tekapo,Matamata,Milford Sound,Napier,Nelson,New Plymouth,Oamaru,Paihia,Palmerston North,Picton,Punakaiki,Raglan,Tongariro,Twizel,Waiheke Island,Waitomo,Whanganui|Wanganui,
Canggu,Denpasar,Gili Trawangan,Jakarta,Jimbaran,Kuta,Labuan Bajo,Lombok,Munduk,Nusa Penida,Sanur,Seminyak,Sidemen,Singaraja,Ubud,Uluwatu,Yogyakarta|Jogjakarta,
Amed,Bedugul,Candidasa,Jatiluwih,Kintamani,Lovina,Nusa Ceningan,Nusa Dua,Nusa Lembongan,Padangbai,Pemuteran,Penglipuran,Tanah Lot,Tegallalang,Tirta Gangga,Ungasan,
Bangkok,Chiang Mai,Da Nang,Hanoi,Ho Chi Minh City|Saigon,Hoi An,Kathmandu,Krabi,Kuala Lumpur,Luang Prabang,Phnom Penh,Phuket,Pokhara,Siem Reap,Singapore,Hiroshima,Kanazawa,Kyoto,Nagasaki,Osaka,Sapporo,Takayama,Tokyo,Colombo,Jaipur,Kandy,Kolkata|Calcutta,Mumbai|Bombay,Varanasi,
Alexandria,Aswan,Cairo,Giza|Gizeh,Hurghada,Luxor,Sharm El Sheikh,Agadir,Casablanca,Chefchaouen,Essaouira,Fez|Fes,Marrakesh|Marrakech,Merzouga,Ouarzazate,Rabat,Tangier|Tangiers,Cape Town,Johannesburg,Nairobi,Stellenbosch,Zanzibar,Dubai,Istanbul,Jerusalem,Petra,Reykjavik,
Dubrovnik,Hvar,Korcula,Makarska,Plitvice,Pula,Rovinj,Sibenik,Split,Trogir,Zadar,Zagreb,Bled,Kotor,Ljubljana,Mostar,Sarajevo,
Amalfi,Bologna,Bolzano,Cinque Terre,Cortina d'Ampezzo,Florence,Lucca,Manarola,Matera,Milan,Naples,Ortisei,Palermo,Pisa,Portofino,Positano,Riomaggiore,Rome,Siena|Sienna,Sorrento,Syracuse,Taormina,Venice,Vernazza,Verona,
Alesund|Aalesund,Bergen,Flam,Geiranger,Lofoten,Oslo,Reine,Stavanger,Svolvaer,Tromso,Trondheim,Alta,Andalsnes,Balestrand,Bodo,Eidfjord,Gudvangen,Hammerfest,Haugesund,Henningsvaer,Kirkenes,Kristiansand,Kristiansund,Lillehammer,Longyearbyen,Molde,Narvik,Nordkapp|North Cape,Nusfjord,Odda,Preikestolen|Pulpit Rock,Roros,Senja,Sogndal,Trolltunga,Undredal,Voss,Copenhagen,Gothenburg,Helsinki,Rovaniemi,Stockholm,
Amsterdam,Athens,Barcelona,Berlin,Bruges,Brussels,Budapest,Cologne,Edinburgh,Gdansk,Granada,Hallstatt,Innsbruck,Interlaken,Inverness,Killarney,Krakow|Cracow,Lauterbrunnen,Leicester,Lisbon,London,Madrid,Marseille|Marseilles,Munich,Mykonos,Nuremberg,Paris,Porto,Prague,Salzburg,San Sebastian,Santorini,Seville,Sintra,Thessaloniki,Vienna,Warsaw,Worcester,Zurich,
Albuquerque,Boston,Cincinnati,Honolulu,Los Angeles,Miami,Nantucket,New Orleans,New York,Philadelphia,Pittsburgh,San Francisco,Savannah,Seattle,Tucson,Yosemite,Banff,Montreal,Quebec,Vancouver,Buenos Aires,Cartagena,Cusco|Cuzco,Machu Picchu,Mexico City,Oaxaca,Patagonia,Rio de Janeiro,Santiago`;

let index: PlaceIndex<string[]> | null = null;
function names(): PlaceIndex<string[]> {
  if (!index) {
    const list = NAMES.split(',').map((x) => x.trim().split('|'));
    index = indexPlaces([...list, ...Object.values(COUNTRIES).map((n) => [n])], (x) => x);
  }
  return index;
}

/** Well-known towns and countries that what's typed so far begins, holds or nearly spells: offered as the person types, from the phone alone. */
export function namesLike(typed: string, limit = 4): string[] {
  const found = matchPlaces(names(), typed, 24), sure = found.filter((m) => !m.close);
  return [...new Set((sure.length ? sure : typed.trim().length > 3 ? found : []).map((m) => m.item[0]))].slice(0, limit);
}

/** Spellings worth trying instead of what was typed, best first. Empty when it's already one of them, or like none. */
export function spellingsFor(typed: string, limit = 3): string[] {
  const q = foldName(typed);
  if (q.length < 4) return [];
  // a whole other name ("Marrakech"), or a slip in one; a word that merely begins a name isn't a slip
  const found = matchPlaces(names(), typed, 12).filter((m) => m.close || m.score >= EXACT);
  // a name that is simply right can only be itself; typed another way ("Victor Harbour") its usual spelling is worth asking for
  const right = found.find((m) => foldName(m.item[0]) === q)?.item[0];
  if (right) return right.toLowerCase() === typed.trim().toLowerCase() ? [] : [right];
  return found.slice(0, limit).map((m) => m.item[0]);
}
