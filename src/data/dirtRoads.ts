import { LonLat, decodePolyline } from '../core/geo';
import type { ScenicDrive } from './scenicDrives';

/**
 * Dirt roads near Adelaide (Kara, 1 January 2027: six, none of them near Adelaide, wasn't good enough). Each was read off
 * OpenStreetMap itself, tile by tile along its whole length: what sort of road, its surface, and whether anybody is kept out
 * (docs/catalogue/CURATION.md says how, and what was left out). `dirt` is how much of it the map marks as unsealed, and
 * `unsaid` how much has no surface marked. Points are on the road, about 10 m. None has been driven with the app.
 */
export const ROADS_READ = '2026-12-31';
/** The day the map itself is from, and the copy of it that was opened. */
export const ROADS_MAP = '2026-12-27', ROADS_TILES = 'https://tiles.openfreemap.org/planet/20261227_080001_pt/14/{x}/{y}.pbf';
interface Dirt {
  id: string; name: string; region: string; terrain: ScenicDrive['terrain']; km: number;
  /** percent of its length */ dirt: number; unsaid?: number;
  /** OpenStreetMap's own word for it, in the map's classes: "minor" is unclassified or residential. Never a track or a service road */ road: 'minor' | 'tertiary' | 'minor and tertiary';
  /** the day one of us drove it: until then its page says nobody has */ driven?: string;
  from: LonLat; via: LonLat[]; to: LonLat; why: string;
  /** the road's real shape, for its picture and its map (core/geo.ts decodePolyline); within about 6 m */ line: string;
}
export const DIRT_ROADS: readonly Dirt[] = [
  { id: 'blockers-mawson', name: 'Blockers and Mawson Roads', region: 'Adelaide Hills', terrain: 'hills', km: 8, dirt: 87, road: 'minor and tertiary',
    from: [138.7690, -34.9272], via: [[138.7793, -34.9286], [138.7851, -34.9260], [138.7916, -34.9266], [138.7957, -34.9228], [138.7971, -34.9134]], to: [138.8016, -34.9035],
    why: 'Bend after bend from Basket Range to Forest Range, and close to the city.',
    line: 'pwdtE}h~mYg@?_DeAq@eARoAdFcGp@kCp@eA`CwGbBkCHoAScBeAqESg@yAg@q@eAp@aHvBiD\\}Df@g@dA?xAcBvByF?g@q@{@uCf@sDaHg@H]jCg@HcBmBSeA{@{@]p@kClBoAeAmBR?oAxAeAz@wBnAcBz@gE?q@f@oAHyASS]Ig@RiIzE{@\\q@?wBnA{@]SS?]bB{@pEgEbBgEdAyA`CyFf@}Df@oAhD{Ef@wBHyA`CeFSyAiDaC_DiDyAg@}DHeFbBoAjCqE`CwBg@mBRwG~CkCwBuHoAmBoAyAf@q@p@sDz@mBIuC\\yAiDmB{@Iq@g@g@sI\\oFyAmQRgEf@uCq@uHcGg@mBg@_I{@_D' },
  { id: 'frith-road', name: 'Frith Road', region: 'Adelaide Hills', terrain: 'hills', km: 5, dirt: 100, road: 'minor',
    from: [138.6719, -35.0737], via: [[138.6662, -35.0787], [138.6617, -35.0833], [138.6536, -35.0874], [138.6510, -35.0944], [138.6507, -35.0998]], to: [138.6471, -35.1034],
    why: 'Short and winding, through the hills from Cherry Gardens towards Clarendon.',
    line: '~hauEwnkmYdAvQlBpER~CjCrDp@f@|DdApJHbG\\zOvGp@p@nAhDRxAStCHnA`CvBbBrD\\zEzExUlBjCtHtHjRaCzEf@nFrDpEfEbB`HrDdFz@p@p@?p@]Rq@lBq@vBRnAeAz@mBz@g@bG\\xFiD`C{@dA?f@RxA|InAnA`CRdASf@HHf@sD`M' },
  { id: 'watts-gully-road', name: 'Watts Gully Road', region: 'Adelaide Hills', terrain: 'hills', km: 9, dirt: 100, road: 'minor',
    from: [138.9207, -34.7733], via: [[138.9226, -34.7599], [138.9266, -34.7510], [138.9142, -34.7443], [138.9067, -34.7351], [138.8932, -34.7346]], to: [138.8789, -34.7289],
    why: 'Winds past Watts Gully Forest Reserve, up to South Para Road.',
    line: 'btfsEk}{nYwrAqJg@SyFaHqJiIwG_N{@q@oFwBaC]kC\\q@\\oAlBq@vBgEjR{JrIeKvLyAjCeAzE?nAf@`CxA~CIxA]z@qElBcG`MqEf@kH{@{E\\sDrDcB?eFnFkClGdAnKoAxASxAmBnAoA\\_D]eAz@q@bB?hDRbB~CxKz@nFHdFdA|D]nFg@~CRxK]nAyAjCuHpJuHbL}I~a@SlBHvGg@rDq@vBqE|If@xF' },
  { id: 'glen-devon-road', name: 'Glen Devon Road', region: 'Adelaide Hills', terrain: 'hills', km: 10, dirt: 100, road: 'minor',
    from: [139.0003, -34.6936], via: [[139.0091, -34.7057], [139.0204, -34.7186], [139.0309, -34.7303], [139.0376, -34.7429], [139.0467, -34.7560]], to: [139.0540, -34.7693],
    why: 'The quiet way into Mount Pleasant, with trees along part of it.',
    line: 'tawrEeokoYz@S|DgEtC{@lB\\nAI~CuCnFwBhD_I|SyFhDyF`HiDtM}XrIeK`iAap@jHwG`MqEfE_DnKyK|DuChDcG`CoF~C{JxAcBzEqJxAeA`HoAlV]xKgJ~Rq@\\Sz@eFbB{ErDwB`HcGdAoAbBgE`HsIxFoAvBeA~HHhNwB`RoFnPsIpJsD~RcGbBeAdF{EbBg@`CSdAq@`CsD' },
  { id: 'black-heath-road', name: 'Black Heath Road', region: 'Adelaide Hills', terrain: 'country', km: 9, dirt: 100, road: 'tertiary',
    from: [139.0859, -34.9511], via: [[139.0782, -34.9399], [139.0698, -34.9329], [139.0706, -34.9195], [139.0599, -34.9111], [139.0560, -34.8987]], to: [139.0536, -34.8859],
    why: 'Wide open country on the far side of the hills, on the way down to the Murray plains.',
    line: 'jkitEef|oYaRbBmGlBsIrIoPbLgEbL{@nAoAf@cB\\kCSuM{E_Dg@wBRuCbB{@lBg@~CeAta@]fEq@vB{@xAiDvBwBRelAyF{E?uCz@uCjCcB|Dg@rDg@pO{@zEq@nA_NzJoPdPiIdKqJjCoZjC{TeAgERme@eA{O\\eFz@yAdAsIvL' },
  { id: 'old-bull-creek-road', name: 'Old Bull Creek Road', region: 'Adelaide Hills', terrain: 'hills', km: 12, dirt: 93, road: 'minor',
    from: [138.8895, -35.2538], via: [[138.8700, -35.2524], [138.8498, -35.2494], [138.8282, -35.2470], [138.8114, -35.2407], [138.7956, -35.2326]], to: [138.7803, -35.2367],
    why: 'Winds west into the hills from the old river town of Strathalbyn.',
    line: 'fodvEkzunYtHdUcGvj@HdAtChIHlBaCbQ{@lBoFbGeAfJ\\pOq@dA}ItHuClG?fJcBtMg@vBnAzE\\hDcGxKdAt\\f@dAzE~Cp@tCyAjWmLjW]bBeAbj@\\hDHzOmBpOoFpOcLfOwBxA_DbG{ExAeAp@iDrDg@lBIlBdAhI?~CoArIjHjMRz@?p@oA`HqEhDkCrDeA~HwGjMeAtCg@|DI|DkCpO{ErD]nA?lBSnA]RiDcBq@?cBdAeAbBaRlo@}DzOxAvBxKzEzJ`CvBHvLbGlBnA`C`C\\nF' },
  { id: 'back-callington-road', name: 'Back Callington Road', region: 'Adelaide Hills', terrain: 'country', km: 12, dirt: 88, road: 'minor',
    from: [138.9258, -35.0812], via: [[138.9430, -35.0889], [138.9625, -35.0956], [138.9809, -35.0963], [138.9980, -35.1002], [139.0185, -35.1055]], to: [139.0384, -35.1116],
    why: 'The back way from Mount Barker to little Callington, instead of the freeway.',
    line: 'dxbuEq}|nY\\mGbBsI?wLrD{TlG_IfJ{@dFiDdAwB~CoK\\aH\\cBzJg^bB_IIqEeAmBSoAH]xAyAxFwB\\q@f@_Dq@iIbBcGlByAnFaHbBuRz@oFhDqE`H_Dz@q@ReA?g@gEmQg@aM]kCmBwB]eAg@wLmBkMg@wGRgJRoA~CiDfEaHlBaCbBoAxA{Ef@q@jCyAdAyAbBuHHwG]oAeFkHg@aC?cGHcBf@yA?}DwBiN?mBdAaCz@]`CSxAg@xAeARoA?aC|Nq^jCkC~CcBdAiD\\kC?uHf@qJf@mBq@gESu\\~Cc[xAmL|IwVjC_Xf@wBbB_DzJ}b@I]' },
  { id: 'long-gully-road', name: 'Long Gully Road', region: 'Murraylands', terrain: 'country', km: 16, dirt: 92, road: 'minor',
    from: [139.2036, -34.8125], via: [[139.2233, -34.8306], [139.2365, -34.8506], [139.2602, -34.8632], [139.2835, -34.8753], [139.3016, -34.8898]], to: [139.3232, -34.9011],
    why: 'The long way down to the Murray, coming out just up from Mannum.',
    line: 'ncnsEgdspYjCSf@]fdBaqB`z@wj@nn@aa@v[eK~a@o_@p@qEReKdF_]dA}DxFqO`RiShDkMlBiXnFqJlLaHbBwB`CmGfEgOfEkMIuCmBuHp@_IvBmGpYe_@~\\ePlGSrImBxAq@fEsDpOgT\\{@jHuWHmGp@aC\\kHp@mBtC{@p@oASqER{ElBSz@q@p@mB\\aCz@eAvLuHfEg@~CoA`H{@rIwBf@q@xFgc@vB}SHiD{@eKHeAxA{Ef@uC?}DRuC' },
  { id: 'trial-hill-road', name: 'Trial Hill Road', region: 'Barossa', terrain: 'hills', km: 12, dirt: 87, road: 'minor and tertiary',
    from: [138.9201, -34.5969], via: [[138.9409, -34.5994], [138.9532, -34.6093], [138.9629, -34.6242], [138.9712, -34.6391], [138.9740, -34.6521]], to: [138.9710, -34.6686],
    why: 'Out of the Barossa and into the ranges, close by Pewsey Vale Peak.',
    line: 'redrEiy{nYRSdKcj@RwBIcQ{@i]?oFpEoi@lBcGSqEp@mBlBwB~MwGtHkCtWoPxAcBI]oAq@?SdAeAvBsDHoA\\{@xF_Ip@]`RiDrIiD~HsD`C_DnA?dK_DxF{EjMyFxAoAbBsDf@cG|DkHp@]lB\\dFaCvVcBnFq@fJwG|]_IbGgErDiDbGkMdAq@lLcBbBoAnAmBxAoAxASxA\\tMfO~MvLrSbBvL`Cj\\IxPzJnASlQwG' },
  { id: 'high-eden-road', name: 'High Eden Road', region: 'Barossa', terrain: 'hills', km: 12, dirt: 100, road: 'minor',
    from: [139.0433, -34.6936], via: [[139.0286, -34.6850], [139.0214, -34.6697], [139.0194, -34.6515], [139.0251, -34.6380], [139.0451, -34.6336]], to: [139.0650, -34.6348],
    why: 'A big bend through High Eden, in the hills above the Barossa.',
    line: '~awrEs{soYyAbViI|IoAvBuCfJtCdP?dA{@jHiIlBoKrDyKtC_IxAq@f@g@dAyFtCuCbGaH~HkM~HuCf@aMvG{OuCcBf@uMS{c@zEcBg@sDaCsIg@gJIgE\\_Dp@oKlG}D\\uCp@_DSiDReFg@mBg@aCHmBp@eA?q@SsIaHaCIyA\\iDHcB]cBoAcBg@yF`HyAnAiIsNyAmBq@mB]mBHqESmBHyAnAwGHuCkCoUoFuMwB_b@aCqJcGuRaHsNsDyUoAyK\\}DjHs]dA_D`C}NzEgT' },
  { id: 'mount-magnificent-road', name: 'Mount Magnificent Road', region: 'Fleurieu Peninsula', terrain: 'hills', km: 7, dirt: 69, unsaid: 31, road: 'minor',
    from: [138.7168, -35.2743], via: [[138.7170, -35.2848], [138.7122, -35.2930], [138.7019, -35.2996], [138.6914, -35.3055], [138.6815, -35.3121]], to: [138.6707, -35.3163],
    why: 'Runs right along beside Mount Magnificent and its conservation park.',
    line: '`ohvEictmYnKIlLrDdKkChD]bGRfJg@bGg@|DeAdFg@~H\\vGxAjClBp@bBhDvQlBpEtHnKhI~R|NhSdAhDjH~M|DnKdAbBzE~CvGxKnAjClBzOrDnF~CvG|DnKrSvQlBpEHdF\\p@jCdAnF~Cf@dAp@bBRpEyA~RnApEfJzTHp@' },
  { id: 'mosquito-hill-road', name: 'Mosquito Hill Road', region: 'Fleurieu Peninsula', terrain: 'hills', km: 9, dirt: 100, road: 'minor',
    from: [138.6423, -35.4460], via: [[138.6576, -35.4448], [138.6678, -35.4453], [138.6788, -35.4375], [138.6849, -35.4267], [138.6910, -35.4158]], to: [138.6953, -35.4031],
    why: 'Leave the Victor Harbor road for the winding one through the hills.',
    line: 'n`jwEkqemY?m[cGmQsDmG]oP\\aHtHeUtCsDbB}D~CoFrD{EvB{EgY_DhDcVI{@cBoA{EI{@S_IuHiDeFg@{@g@wB{@wQSeAqE{E}D{@_DaCmB{EsDsDiDSwBf@{ER{J{E{OIyFcBeAeAg@oAyFsb@SSmQ\\kRoAyA]}]mQ}D_DoASmGRoKmBsNSm[wL' },
  { id: 'myponga-beach-road', name: 'Myponga Beach Road', region: 'Fleurieu Peninsula', terrain: 'coast', km: 6, dirt: 100, road: 'tertiary',
    from: [138.3818, -35.4152], via: [[138.3810, -35.4066], [138.3803, -35.3986], [138.3772, -35.3910], [138.3789, -35.3820], [138.3838, -35.3749]], to: [138.3925, -35.3727],
    why: 'A dirt road that takes you to the sea, at Myponga Beach.',
    line: 'h`dwEevrkYkCdFoFfEwGeAsDaCaC]iNRmQq@aWReFf@_IvB{E~C{JbB_DxAwLjCgOzEmBRsD?oA]yPgJcQoAyPxAsDIq@SgEsDuCmLkCoFaHsIuCeAq@{E\\{@?eAg@uM?qEeAeFg@mG' },
  { id: 'james-track', name: 'James Track', region: 'Fleurieu Peninsula', terrain: 'hills', km: 8, dirt: 100, road: 'minor',
    from: [138.4624, -35.4425], via: [[138.4583, -35.4531], [138.4491, -35.4613], [138.4370, -35.4666], [138.4278, -35.4745], [138.4372, -35.4828]], to: [138.4487, -35.4888],
    why: 'Past Moon Hill to Inman Valley. It’s called a track, but the map has it as a road.',
    line: 'rjiwE_mblY|XdAvBq@vBoAnASlGfElGxA`C~CzTx_@jWbGvBvBbGpJ?~Hf@vBrIxKz@lG?bV`CtMp@vB\\p@~HdF|IxKdAz@p@RrD?jCf@~HbLp@xAz@rIf@vBjMvQ\\oAR_IRoAvGeK|Xk\\|DkCzJInASnA{@hNgO\\q@H{@H{ExKyZz@uCRcB]iDcBmGg@{@' },
  { id: 'kemmiss-hill-road', name: 'Kemmiss Hill Road', region: 'Fleurieu Peninsula', terrain: 'hills', km: 10, dirt: 100, road: 'minor',
    from: [138.3562, -35.4642], via: [[138.3701, -35.4637], [138.3795, -35.4558], [138.3912, -35.4625], [138.4073, -35.4587], [138.4229, -35.4639]], to: [138.4385, -35.4631],
    why: 'From beside Yankalilla up towards Moon Hill, with hardly a straight bit.',
    line: 'prmwEqumkY?g@dAoA`HmGRmQ`CuMnA_DImB]q@}ISg@S{EyF]yASib@}I}NwG{EyF\\eKHqE}D}DwG|DyKnA{EbBiDf@]f@HbBnARz@f@Hf@eKvBkMvG}IjCeKfEuC\\q@HoASoA}IiS?eAhDiNRmBSaHg@oAsDoFuCaMoAmBI{EwBmGIyAlBmGnAaCrD]f@]p@mB?wBdAaCf@wBz@yAp@yFg@oK~CcGvG{Y?iNeA}]nAmBReARcGcBuCRuCSq@uCmGf@wB]_IRkRf@g@jCg@' },
  { id: 'hay-flat-road', name: 'Hay Flat Road', region: 'Fleurieu Peninsula', terrain: 'hills', km: 13, dirt: 76, road: 'minor',
    from: [138.3219, -35.4505], via: [[138.3220, -35.4696], [138.3312, -35.4877], [138.3371, -35.5055], [138.3452, -35.5229], [138.3392, -35.5403]], to: [138.3333, -35.5579],
    why: 'From the coast at Normanville inland to Range Road, with trees for some of the way.',
    line: 'tvjwEi}fkYxFoArD]nAf@xFnF`CnAbBRxPiDxFSnAHvBp@rDvBfE\\nKmBxKSpOmGrD?tCz@zE\\zJSn_@_IlB{@nKgJdd@g^xZsNxA]hIRxZyAnKHrb@{Tp@SnFRp@SjMqTzTkRbBg@hIeAlBHnFlBp@ItHmGp@I`Mg@tCHtCf@tCeAtRSxAg@fJcG~Cq@rNf@rD\\p@f@`\\zYdAz@fElBdAnAtCvGvBnKdAvBlGfE`H|InKlGjCdAnFxAhIdAlGvB~Cg@hIsDnFeAfTwB' },
  { id: 'mount-scrub-road', name: 'Mount Scrub Road', region: 'Fleurieu Peninsula', terrain: 'hills', km: 7, dirt: 100, road: 'minor',
    from: [138.4452, -35.5767], via: [[138.4436, -35.5858], [138.4422, -35.5959], [138.4345, -35.6014], [138.4247, -35.6022], [138.4120, -35.6009]], to: [138.4026, -35.6040],
    why: 'More than half of it is through trees, in the quiet bottom corner of the Fleurieu.',
    line: 'pncxEyf_lYjHpOnKrI`Cz@fEf@zc@kRhSkCzYnPzO?nF~Mz@lGoAxASbBbG`RnAyA~Cp@Rz@nAg@`RhDhDrDoKhb@yFpE]|b@\\hb@kH`R`CvQcBzERxFcBrDSvBxAhDpEdFlBf@~H?' },
  { id: 'point-sturt-road', name: 'Point Sturt Road', region: 'Fleurieu Peninsula', terrain: 'coast', km: 13, dirt: 99, road: 'minor',
    from: [138.9124, -35.4721], via: [[138.9357, -35.4782], [138.9571, -35.4834], [138.9794, -35.4903], [139.0034, -35.4934], [139.0231, -35.5025]], to: [139.0433, -35.5018],
    why: 'Out along Point Sturt, with Lake Alexandrina either side of you.',
    line: '~bowEkfznYjHgh@|Dua@fOwe@xFqc@?o}@lBmGtR{h@ns@alBRaCg@}N?}b@cB}IrIylAtCaf@~Wqr@zEqJdAq@vBkCzE}SfEm[xFwGtMs]pEua@pEoK{EwQoAoA{TeKI]f@yF\\oAxAuM' },
];

const surface = (d: Dirt) => `${d.dirt === 100 ? 'Unsealed all the way' : d.unsaid ? `Mostly unsealed; the map doesn’t say for about ${d.unsaid}% of it` : `About ${d.dirt}% of it is unsealed`}.`;
/** Said first on the page of each one nobody has driven. */
export const NOT_DRIVEN = 'We haven’t driven this one yet. The map we used doesn’t say how steep or rough it is, or whether an ordinary car is fine.';
/** What to know first, the same for each: only what the map can and can't say. */
export const dirtCheck = (d: Dirt) => `${surface(d)} Dirt roads change with the weather and with how lately they were graded, so check conditions, and check again after rain. The map has it as a public road with nobody kept out. It can’t show a new gate or a closure, so follow the signs.`;
/** The real shape of one of these, start to finish; null for any other place. */
export function dirtLine(id: string): LonLat[] | null { const d = DIRT_ROADS.find((x) => `scenic:${x.id}` === id); return d ? decodePolyline(d.line) : null; }
/** As scenic drives, so they are found, pinned and driven like any other. */
export const dirtDrives = (): ScenicDrive[] => DIRT_ROADS.map((d) => { const mid = d.via[2]; return { id: `scenic:${d.id}`, name: d.name, region: d.region, country: 'AU', terrain: d.terrain, km: d.km, waypoints: 'road' as const, unsealed: true as const, from: d.from, via: d.via, to: d.to, why: d.why,
  source: { label: 'OpenStreetMap: this road on the map', url: `https://www.openstreetmap.org/#map=14/${mid[1].toFixed(4)}/${mid[0].toFixed(4)}` }, check: dirtCheck(d), ...(d.driven ? {} : { unseen: NOT_DRIVEN }), checked: ROADS_READ }; });
