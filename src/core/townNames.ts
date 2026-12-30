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

/** The suburbs and towns around Adelaide, where the app is being tried first (OpenStreetMap, 30 December 2026). Only asked when the list above has nothing like it. */
const AROUND_ADELAIDE = `Modbury,Aberfoyle Park,Adelaide Airport,Albert Park,Alberton,Aldgate,Aldinga,Allenby Gardens,Altona,Andrews Farm,Angle Park,Angle Vale,Ascot Park,Ashbourne,Ashford,Ashton,Athelstone,Athol Park,Auldana,Banksia Park,Basket Range,Beaumont,Bedford Park,Belair,Bellevue Heights,Bethany,Beverley,Birkenhead,Black Forest,Blackwood,Blair Athol,Blakeview,Bolivar,Bowden,Bradbury,Brahma Lodge,Brighton,Broadview,Brompton,Brooklyn Park,Brukunga,Buchfelde,Bugle Ranges,Burnside,Burton,Callington,Calomba,Camden Park,Campbelltown,Carey Gully,Cavan,Chain of Ponds,Chandlers Hill,Charleston,Cheltenham,Cherry Gardens,Cherryville,Christie Downs,Christies Beach,Clapham,Clarence Gardens,Clarence Park,Clarendon,Clayton Bay,Clearview,Clovelly Park,Colonel Light Gardens,Coromandel East,Coromandel Valley,Cowandilla,Crafers West,Craigburn Farm,Craigmore,Croydon,Croydon Park,Cumberland Park,Currency Creek,Darlington,Daveyston,Davoren Park,Daw Park,Dawesley,Delamere,Dernancourt,Devon Park,Direk,Dover Gardens,Dry Creek,Dublin,Dudley Park,Dulwich,Eastwood,Eden Hills,Edinburgh North,Edwardstown,Elizabeth,Elizabeth Downs,Elizabeth East,Elizabeth Grove,Elizabeth North,Elizabeth Park,Elizabeth South,Elizabeth Vale,Enfield,Erindale,Ethelton,Evandale,Evanston,Evanston Gardens,Evanston Park,Evanston South,Everard Park,Exeter,Fairview Park,Felixstow,Ferryden Park,Findon,Firle,Fischer,Fitzroy,Flagstaff Hill,Flinders Park,Forest Range,Forestville,Forreston,Freeling,Frewville,Fulham,Fulham Gardens,Fullarton,Garden Island,Gawler Belt,Gawler East,Gawler South,Gawler West,Gepps Cross,Gilberton,Gilles Plains,Gillman,Glandore,Glanville,Glen Osmond,Glenalta,Glenelg East,Glenelg North,Glenelg South,Glengowrie,Glenside,Glenunga,Globe Derby Park,Glynde,Gnadenfrei,Golden Grove,Goodwood,Grange,Green Fields,Greenacres,Greenhill,Greenock,Greenwith,Gulfview Heights,Hackham,Hackham West,Hackney,Hampstead Gardens,Happy Valley,Harrogate,Hawthorn,Hawthorndene,Hay Valley,Hazelwood Park,Heathfield,Heathpool,Hectorville,Hendon,Henley Beach,Henley Beach South,Hewett,Highbury,Highgate,Hillbank,Hillcrest,Hilton,Hindmarsh,Hindmarsh Valley,Hoffnungsthal,Holden Hill,Hope Valley,Houghton,Hove,Huntfield Heights,Hyde Park,Ingle Farm,Inglewood,Inman Valley,Inverbrackie,Ironbank,Joslin,Kanmantoo,Kensington,Kensington Gardens,Kensington Park,Kent Town,Kenton Valley,Kersbrook,Keswick,Kidman Park,Kilburn,Kilkenny,Kings Park,Kingston Park,Kingswood,Klemzig,Korunye,Kudla,Kurralta Park,Langhorne Creek,Largs Bay,Largs North,Leabrook,Lenswood,Lewiston,Light Pass,Lightsview,Linden Park,Littlehampton,Lockleys,Longwood,Lonsdale,Lower Hermitage,Lower Light,Lower Mitcham,Lynton,MacDonald Park,Magill,Mallala,Malvern,Manningham,Mansfield Park,Marble Hill,Marden,Marino,Marion,Marleston,Marryatville,Mawson Lakes,Maylands,McLaren Flat,Medindie,Melrose Park,Middle Beach,Middleton,Milang,Mile End,Millbrook,Millswood,Mitcham,Mitchell Park,Moana,Moculta,Modbury Heights,Modbury North,Monarto South,Montacute,Morphett Vale,Morphettville,Mount Compass,Mount George,Mount Osmond,Mount Pleasant,Mount Torrens,Munno Para,Munno Para West,Myponga Beach,Myrtle Bank,Nailsworth,Nain,Nairne,Netherby,Netley,New Port,Newton,Noarlunga Downs,North Brighton,North Haven,North Plympton,Northfield,Northgate,Norton Summit,Norwood,Novar Gardens,O'Halloran Hill,O'Sullivan Beach,Oakden,Oaklands Park,Old Noarlunga,Old Reynella,One Tree Hill,Osborne,Ottoway,Outer Harbor,Ovingham,Panorama,Para Hills,Para Hills West,Para Vista,Paracombe,Paradise,Parafield,Parafield Gardens,Paralowie,Parham,Park Holme,Parkside,Pasadena,Payneham,Penfield,Pennington,Penrice,Peterhead,Piccadilly,Plympton,Plympton Park,Pooraka,Port Adelaide,Port Noarlunga South,Prospect,Prospect Hill,Redbanks,Redwood Park,Regency Park,Reid,Renown Park,Reynella,Reynella East,Richmond,Ridgehaven,Ridleyton,Rose Park,Rosedale,Rosewater,Roseworthy,Rosslyn Park,Rostrevor,Rowland Flat,Royal Park,Salisbury,Salisbury Downs,Salisbury East,Salisbury Heights,Salisbury North,Salisbury Park,Salisbury Plain,Salisbury South,Sandy Creek,Schoenthal,Seacliff,Seacliff Park,Seacombe Gardens,Seacombe Heights,Seaford,Seaford Meadows,Seaford Rise,Seaton,Seaview Downs,Sefton Park,Sellicks Beach,Semaphore Park,Semaphore South,Shea-Oak Log,Sheidow Park,Skye,Smithfield,Smithfield Plains,Somerton Park,South Brighton,South Plympton,Southwark,Springfield,Springton,St Agnes,St Clair,St Georges,St Kilda,St Marys,St Morris,St Peters,Stepney,Stockwell,Stonyfell,Sturt,Summertown,Surrey Downs,Taperoo,Tatachilla,Tea Tree Gully,Templers,Tennyson,Teringie,Thebarton,Thompson Beach,Thorngate,Tonsley,Torrens Island,Torrens Park,Torrensville,Tranmere,Trott Park,Truro,Tungkillo,Tusmore,Two Wells,Underdale,Unley,Unley Park,Upper Hermitage,Upper Sturt,Urrbrae,Vale Park,Valley View,Verdun,Virginia,Vista,Walkley Heights,Warradale,Wasleys,Waterloo Corner,Wattle Park,Wayville,Webb Beach,Welland,West Beach,West Croydon,West Hindmarsh,West Lakes,West Lakes Shore,West Richmond,Westbourne Park,Willaston,Williamstown,Willyaroo,Windsor,Windsor Gardens,Wingfield,Wirrina Cove,Wistow,Woodchester,Woodcroft,Woodforde,Woodville,Woodville Gardens,Woodville North,Woodville Park,Woodville South,Woodville West,Wynn Vale,Yatala Vale`;
let around: PlaceIndex<string[]> | null = null;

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
  let found = matchPlaces(names(), typed, 12).filter((m) => m.close || m.score >= EXACT);
  // a suburb spelt right, or nearly, beats a town on the other side of the world that is only a little like it
  if (!found.some((m) => m.score >= EXACT)) {
    const near = matchPlaces((around ??= indexPlaces(AROUND_ADELAIDE.split(',').map((x) => [x]), (x) => x)), typed, 6).filter((m) => m.close || m.score >= EXACT);
    if (near.some((m) => m.score >= EXACT)) found = near;
    else if (near.length) found = [...found, ...near].sort((a, b) => b.score - a.score);
  }
  // a name that is simply right can only be itself; typed another way ("Victor Harbour") its usual spelling is worth asking for
  const right = found.find((m) => foldName(m.item[0]) === q)?.item[0];
  if (right) return right.toLowerCase() === typed.trim().toLowerCase() ? [] : [right];
  return found.slice(0, limit).map((m) => m.item[0]);
}

/** A town's name, spelt right or in one of its usual ways. */
export function isTown(typed: string): boolean {
  const q = foldName(typed);
  if (q.length < 3) return false;
  spellingsFor('warm'); // both lists are read on first use
  return [names(), around!].some((l) => matchPlaces(l, typed, 1).some((m) => m.score >= EXACT));
}
