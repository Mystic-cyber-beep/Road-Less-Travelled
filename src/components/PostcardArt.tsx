import React, { Ref, useId } from 'react';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Image, Line, LinearGradient, Path, Rect, Stop, Text } from 'react-native-svg';
import { CARD_W, CREDIT, MapSize, PHOTO, STAMP, SceneId, StampMap, StampView, cardHeight, fitHand, fitName, onStamp, ringLetters, softLine, stampEdge, textWidth } from '../core/postcard';
import type { LonLat } from '../core/geo';
import { printLook } from '../core/posterMap';
import { BIG_FONT } from '../theme';

/**
 * The parts of a postcard that are drawn, and the one card that is a single drawing: the one that becomes a
 * picture to send ("Let's go"). Everywhere else in the app shows components/Postcard.tsx, made with these. The card is the same in every look; only its stamp is printed in the colours the app is wearing.
 */
export const INK = '#2A1410', PAPER_WHITE = '#FFFDF8', RED = '#C2411F', SEA = '#123B45', SAND = '#FFF0DC', SUN = '#FFC24A';

/** Names inside a drawing are its own: two cards must never share one, or one can lose its edges. */
const useUid = () => `pc${useId().replace(/[^\w]/g, '')}`;

export type StampLook = 'red' | 'gulf' | 'dark';
const STAMPS: Record<StampLook, { land: string; wood: string; sea: string; road: string; way: string; pin: string; dot: string; hill: string; sun: string }> = {
  red: { land: RED, wood: '#A23216', sea: SEA, road: SAND, way: SUN, pin: SUN, dot: INK, hill: '#8E2C14', sun: SUN },
  gulf: { land: '#F6DFB2', wood: '#A9CFA9', sea: '#0A7A87', road: '#D98A2B', way: '#D43516', pin: '#D43516', dot: '#FFF8E8', hill: '#D43516', sun: '#D98A2B' },
  dark: { land: '#17382C', wood: '#0F2A20', sea: '#07181F', road: '#8FB59F', way: SUN, pin: SUN, dot: INK, hill: '#2C5A46', sun: SUN },
};
/** The stamp's colours for the look the app has on: the same choice as the map prints beside it, and the same by day and by night. */
export const stampLook = (palette: string | undefined): StampLook => printLook(palette);

export interface PostcardArtProps {
  look: StampLook;
  /** as it should be printed */ name: string; line: string; credit: string[]; photo: number | string | null; scene: SceneId;
  stamp: { view: StampView; map: StampMap; spot: LonLat[] } | null;
  width: number; onPhoto?: () => void; onPhotoFailed?: () => void; drawing?: Ref<Svg>;
}
export function PostcardArt({ look, name, line, credit, photo, scene, stamp, width, onPhoto, onPhotoFailed, drawing }: PostcardArtProps) {
  const uid = useUid(), H = cardHeight(credit.length), { x, y, w, h } = PHOTO, title = fitName(name, w - 104), hand = fitHand(line, w - 130);
  const base = y + h - 56 - hand * 0.32, up = base - hand * 0.82 - 26;
  return (
    <Svg ref={drawing} width={width} height={(width * H) / CARD_W} viewBox={`0 0 ${CARD_W} ${H}`}>
      <Defs>
        <ClipPath id={`${uid}-photo`}><Rect x={x} y={y} width={w} height={h} rx={8} /></ClipPath>
        <LinearGradient id={`${uid}-shade`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#0B1512" stopOpacity={0} /><Stop offset="0.45" stopColor="#0B1512" stopOpacity={0.3} /><Stop offset="1" stopColor="#0B1512" stopOpacity={0.8} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={CARD_W} height={H} fill={PAPER_WHITE} />
      <G clipPath={`url(#${uid}-photo)`}>
        {photo ? <Rect x={x} y={y} width={w} height={h} fill={SEA} /> : <G transform={`translate(${x} ${y})`}><CardScene id={scene} /></G>}
        {photo ? <Image href={(typeof photo === 'number' ? photo : { uri: photo }) as any} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" onLoad={onPhoto} {...({ onError: onPhotoFailed } as object)} /> : null}
        <Rect x={x} y={y + h * 0.36} width={w} height={h * 0.64} fill={`url(#${uid}-shade)`} />
      </G>
      {title.lines.map((l, i) => (
        <Text key={i} x={x + 52} y={up - (title.lines.length - 1 - i) * title.size * 0.98} fontFamily={BIG_FONT} fontSize={title.size} fill="#FFFFFF">{l}</Text>
      ))}
      <Text x={x + 58} y={base} fontFamily="Caveat_700Bold" fontSize={hand} fill="#FFFFFF">{line}</Text>
      <G transform={`translate(${x + w - STAMP.w - 78} ${y + 48}) rotate(4 ${STAMP.w / 2} ${STAMP.h / 2})`}><StampArt look={look} stamp={stamp} /></G>
      {credit.map((l, i) => <Text key={i} x={x + 6} y={y + h + 26 + CREDIT.size + i * CREDIT.line - 4} fontSize={CREDIT.size} fill={INK}>{l}</Text>)}
    </Svg>
  );
}

const EDGE = stampEdge(STAMP.w + 48, STAMP.h + 48, 11);
/** What a stamp or a map card shows: a real map with a pin or a dotted way on it (or neither, when it is only roughly where). */
export interface MapDrawing { view: StampView; map: StampMap; spot: LonLat[]; /** the points are a drive's line, not places */ line?: boolean }
export function MapArt({ look, stamp, size = STAMP }: { look: StampLook; stamp: MapDrawing; size?: MapSize }) {
  const c = STAMPS[look], pts = stamp.spot.map((p) => onStamp(stamp.view, p, size)), at = stamp.line ? null : pts[pts.length - 1], thick = size.w > 300 ? 11 : 13;
  const way = stamp.line ? `M${pts.map((p) => p.join(' ')).join('L')}` : pts.length > 1 ? softLine(pts) : null;
  return (
    <>
      <Rect x={0} y={0} width={size.w} height={size.h} fill={c.land} />
      {stamp.map.wood ? <Path d={stamp.map.wood} fill={c.wood} /> : null}
      {stamp.map.water ? <Path d={stamp.map.water} fill={c.sea} /> : null}
      {stamp.map.roads ? <Path d={stamp.map.roads} stroke={c.road} strokeOpacity={0.5} strokeWidth={2} fill="none" /> : null}
      {stamp.map.big ? <Path d={stamp.map.big} stroke={c.road} strokeOpacity={0.95} strokeWidth={4} fill="none" strokeLinejoin="round" /> : null}
      {way && stamp.line ? <Path d={way} stroke={PAPER_WHITE} strokeWidth={thick + 8} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
      {way ? <Path d={way} stroke={c.way} strokeWidth={stamp.line ? thick : 9} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={stamp.line ? undefined : '1 16'} /> : null}
      {at ? (
        <G transform={`translate(${at[0]} ${at[1]})`}>
          <Ellipse cx={0} cy={2} rx={13} ry={5} fill="#000000" opacity={0.35} />
          <Path d="M0 0 C-8 -17 -25 -27 -25 -46 A25 25 0 1 1 25 -46 C25 -27 8 -17 0 0 Z" fill={c.pin} stroke={PAPER_WHITE} strokeWidth={5} />
          <Circle cx={0} cy={-46} r={9} fill={c.dot} />
        </G>
      ) : null}
    </>
  );
}
/** The postage stamp, 250 by 304 inside a punched edge of 24: the place's own map, or a drawn sun. */
export function StampArt({ look, stamp, edge = PAPER_WHITE }: { look: StampLook; stamp: MapDrawing | null; /** its own paper: a shade darker where it is stuck on white */ edge?: string }) {
  const { w, h } = STAMP, c = STAMPS[look], uid = useUid();
  return (
    <G>
      <Path d={EDGE} transform="translate(-20 -16)" fill="#000000" opacity={0.28} />
      <Path d={EDGE} transform="translate(-24 -24)" fill={edge} />
      <Defs><ClipPath id={`${uid}-stamp`}><Rect x={0} y={0} width={w} height={h} /></ClipPath></Defs>
      <G clipPath={`url(#${uid}-stamp)`}>
        {stamp ? <MapArt look={look} stamp={stamp} /> : (
          <>
            <Rect x={0} y={0} width={w} height={h} fill={c.land} />
            {Array.from({ length: 9 }, (_, i) => { const a = Math.PI + ((i + 0.5) * Math.PI) / 9; return <Line key={i} x1={125 + Math.cos(a) * 82} y1={172 + Math.sin(a) * 82} x2={125 + Math.cos(a) * 112} y2={172 + Math.sin(a) * 112} stroke={c.sun} strokeWidth={9} strokeLinecap="round" />; })}
            <Circle cx={125} cy={172} r={62} fill={c.sun} />
            <Path d="M0 196 Q60 148 130 184 T250 172 V304 H0 Z" fill={c.hill} /><Path d="M0 240 Q80 204 150 232 T250 222 V304 H0 Z" fill={c.sea} />
            <Path d="M96 304 Q118 268 104 252 T138 226" stroke={c.road} strokeWidth={9} fill="none" strokeLinecap="round" />
          </>
        )}
      </G>
    </G>
  );
}

/**
 * The postmark: the day in the middle and the town round the top, in ink on the card's
 * paper. 200 across. `red`: this one was stamped by the person looking at it (they liked it, or have been).
 */
export function PostmarkArt({ day, town, red }: { day: [string, string, string]; town?: string | null; red?: boolean }) {
  const ring = town ? ringLetters(town, 72, 24) : null, w = red ? '#FFF6E6' : '#33444E', mid = Math.floor(Math.min(50, ((ring ? 142 : 152) * 100) / Math.max(1, textWidth(day[1], 'big', 100))));
  return (
    <G>
      <Circle cx={0} cy={0} r={97} fill={red ? '#A92C10' : PAPER_WHITE} fillOpacity={red ? 1 : 0.8} stroke={red ? '#A92C10' : w} strokeWidth={5} />
      {ring ? <Path d="M-62 -6 A62 62 0 0 1 62 -6" stroke={w} strokeWidth={2.5} strokeOpacity={0.7} fill="none" /> : <Circle cx={0} cy={0} r={84} stroke={w} strokeOpacity={0.7} strokeWidth={2.5} fill="none" />}
      {ring?.map((l, i) => <Text key={i} x={0} y={0} transform={`translate(${l.x} ${l.y}) rotate(${l.turn})`} textAnchor="middle" fontFamily={BIG_FONT} fontSize={24} fill={w}>{l.ch}</Text>)}
      <Text x={0} y={ring ? -19 : -30} textAnchor="middle" fontFamily={BIG_FONT} fontSize={ring ? 24 : 30} fill={w}>{day[0]}</Text>
      <Text x={0} y={ring ? 26 : day[0] || day[2] ? 18 : 17} textAnchor="middle" fontFamily={BIG_FONT} fontSize={mid} fill={w}>{day[1]}</Text>
      <Text x={0} y={ring ? 58 : 52} textAnchor="middle" fontFamily={BIG_FONT} fontSize={ring ? 25 : 30} fill={w}>{day[2]}</Text>
    </G>
  );
}

/** The pin that holds a kept card to the wall: 60 by 84, its point at the bottom left. */
export const PushPin = () => (
  <G>
    <Path d="M8 82 L27 52" stroke="#3B3F4C" strokeWidth={4} strokeLinecap="round" /><Ellipse cx={14} cy={80} rx={12} ry={4} fill="#000000" opacity={0.28} />
    <Path d="M14 40 Q32 38 44 62 Q28 66 14 40 Z" fill="#A92C10" /><Path d="M24 40 L33 22 L49 32 L40 54 Z" fill="#C2411F" /><Ellipse cx={42} cy={22} rx={18} ry={11} transform="rotate(32 42 22)" fill="#E2552F" /><Ellipse cx={39} cy={18} rx={7} ry={3.5} transform="rotate(32 39 18)" fill="#FFB8A2" />
  </G>
);

/** Two people going somewhere: the point of the whole thing. */
const Walkers = ({ x, y, k = 1 }: { x: number; y: number; k?: number }) => (
  <G transform={`translate(${x} ${y}) scale(${k})`}>
    <Ellipse cx={42} cy={2} rx={96} ry={9} fill="#000000" opacity={0.2} />
    <Path d="M-6 0 L6 -52 L24 -4" stroke="#22304A" strokeWidth={15} fill="none" strokeLinecap="round" strokeLinejoin="round" /><Path d="M7 -58 L9 -108" stroke="#F2B441" strokeWidth={36} strokeLinecap="round" /><Path d="M12 -106 L38 -68" stroke="#F2B441" strokeWidth={12} strokeLinecap="round" /><Circle cx={11} cy={-148} r={21} fill="#7A4A2E" /><Path d="M-10 -152 A21 21 0 0 1 32 -154 Q14 -164 -10 -152 Z" fill="#2A1410" />
    <Path d="M66 0 L80 -48 L98 -4" stroke="#5A2A1C" strokeWidth={15} fill="none" strokeLinecap="round" strokeLinejoin="round" /><Path d="M81 -54 L82 -98" stroke="#2F8F86" strokeWidth={36} strokeLinecap="round" /><Path d="M78 -96 L52 -120 L46 -140" stroke="#2F8F86" strokeWidth={12} fill="none" strokeLinecap="round" strokeLinejoin="round" /><Circle cx={84} cy={-137} r={20} fill="#EDB58C" /><Path d="M63 -136 A21 21 0 0 1 105 -140 L105 -132 Q84 -150 63 -136 Z" fill="#B0461F" />
  </G>
);
const Tree = ({ x, y, k = 1, c = '#1F5A46' }: { x: number; y: number; k?: number; c?: string }) => (
  <G transform={`translate(${x} ${y}) scale(${k})`}><Rect x={-9} y={-90} width={18} height={92} fill="#5A3324" /><Circle cx={-38} cy={-120} r={50} fill={c} /><Circle cx={40} cy={-126} r={54} fill={c} /><Circle cx={0} cy={-172} r={60} fill={c} /></G>
);
const House = ({ x, w, h, c, roof }: { x: number; w: number; h: number; c: string; roof: string }) => (
  <G><Rect x={x} y={560 - h} width={w} height={h} fill={c} /><Path d={`M${x - 20} ${562 - h} L${x + w / 2} ${450 - h} L${x + w + 20} ${562 - h} Z`} fill={roof} />
    <Rect x={x + w * 0.42} y={560 - h * 0.58} width={w * 0.2} height={h * 0.58} rx={6} fill={roof} />
    <Rect x={x + w * 0.12} y={560 - h * 0.66} width={w * 0.18} height={h * 0.3} rx={5} fill="#FFE3A0" /><Rect x={x + w * 0.72} y={560 - h * 0.66} width={w * 0.18} height={h * 0.3} rx={5} fill="#FFE3A0" /></G>
);

/** When there is no photo: a big, plain, happy drawing of the kind of outing it is. */
export function CardScene({ id }: { id: SceneId }) {
  const uid = useUid(), w = PHOTO.w, h = PHOTO.h, sky = id === 'lake' ? ['#FFD79A', '#F58A5B'] : id === 'park' ? ['#BFE6E2', '#FFE9B8'] : id === 'coffee' ? ['#FFE2B0', '#F6A56B'] : ['#FFC98A', '#F0714B'];
  const sun = (x: number, y: number, r: number) => <><Circle cx={x} cy={y} r={r * 1.5} fill="#FFF3CF" opacity={0.3} /><Circle cx={x} cy={y} r={r} fill="#FFF3CF" /></>;
  return (
    <G>
      <Defs><LinearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={sky[0]} /><Stop offset="0.7" stopColor={sky[1]} /></LinearGradient></Defs>
      <Rect x={0} y={0} width={w} height={h} fill={`url(#${uid}-sky)`} />
      {id === 'street' ? (
        <>
          {sun(700, 170, 88)}
          <Path d={`M0 360 Q360 220 760 320 T${w} 280 V${h} H0 Z`} fill="#B9503A" />
          <G transform="translate(0 -104)"><House x={50} w={250} h={170} c="#FFF0DC" roof="#8E2C14" /><Tree x={372} y={566} k={0.95} /><House x={452} w={220} h={210} c="#7FC4BC" roof="#123B45" /><House x={742} w={270} h={160} c="#FFD27A" roof="#8E2C14" /><Tree x={1088} y={566} k={1.1} c="#2E7358" /><House x={1172} w={230} h={190} c="#F7E7D2" roof="#123B45" /></G>
          <Rect x={0} y={452} width={w} height={64} fill="#5E9C63" /><Rect x={0} y={500} width={w} height={84} fill="#FFE9CC" /><Rect x={0} y={580} width={w} height={h} fill="#3B3F4C" />
          <Walkers x={330} y={562} k={1.45} />
        </>
      ) : id === 'lake' ? (
        <>
          {sun(720, 330, 104)}
          <Path d={`M0 440 Q220 270 470 390 T940 360 T${w} 400 V520 H0 Z`} fill="#8A4B66" /><Path d={`M0 480 Q330 390 700 460 T${w} 440 V540 H0 Z`} fill="#4D3560" />
          <Rect x={0} y={500} width={w} height={h} fill="#1F6673" />
          {[520, 556, 598, 646].map((y, i) => <Rect key={y} x={720 - 120 + i * 18} y={y} width={240 - i * 36} height={13} rx={6} fill="#FFDFA0" opacity={0.85 - i * 0.12} />)}
          <Path d={`M0 600 Q260 560 430 640 T860 720 T${w} 700 V${h} H0 Z`} fill="#3E7B54" /><Path d={`M0 700 Q240 640 440 706 T${w} 790 V880 Q700 800 420 770 T0 770 Z`} fill="#FFE9CC" />
          <Tree x={150} y={640} k={1.35} c="#24523F" /><Walkers x={1010} y={742} k={1.6} />
        </>
      ) : id === 'park' ? (
        <>
          {sun(560, 220, 84)}
          <Path d={`M0 470 Q330 340 720 430 T${w} 400 V${h} H0 Z`} fill="#8FC27A" /><Path d={`M0 560 Q420 480 820 550 T${w} 530 V${h} H0 Z`} fill="#5E9C63" />
          <Tree x={170} y={590} k={1.6} /><Tree x={420} y={540} k={1} c="#2E7358" /><Tree x={930} y={560} k={1.25} c="#2E7358" /><Tree x={1270} y={600} k={1.7} />
          <Path d={`M760 548 Q640 610 700 690 T420 ${h} H1010 Q960 780 860 690 T800 548 Z`} fill="#FFE9CC" /><Walkers x={1080} y={770} k={1.6} />
        </>
      ) : id === 'coffee' ? (
        <>
          {sun(330, 260, 96)}
          <Path d={`M0 500 Q360 390 760 470 T${w} 440 V${h} H0 Z`} fill="#C8623F" /><Rect x={0} y={610} width={w} height={h} fill="#7A3B22" /><Rect x={0} y={610} width={w} height={26} fill="#A25834" />
          {[[480, '#FFF6E6'], [820, '#2F8F86']].map(([x, c]) => (
            <G key={x} transform={`translate(${x} -36)`}>
              <Ellipse cx={120} cy={640} rx={190} ry={26} fill="#FFE9CC" /><Path d="M236 446 Q330 440 316 520 Q300 580 214 566" stroke={c as string} strokeWidth={28} fill="none" />
              <Path d="M0 410 H242 Q246 640 160 640 H82 Q-4 640 0 410 Z" fill={c as string} /><Ellipse cx={121} cy={412} rx={121} ry={25} fill="#4A2417" />
              {[60, 122, 184].map((s) => <Path key={s} d={`M${s} 366 q-26 -34 0 -66 t0 -66`} stroke="#FFFDF8" strokeWidth={12} fill="none" strokeLinecap="round" opacity={0.8} />)}
            </G>
          ))}
        </>
      ) : (
        <>
          {sun(760, 330, 112)}
          <Path d={`M0 420 Q200 250 430 380 T900 350 T${w} 330 V${h} H0 Z`} fill="#A23A2C" /><Path d={`M0 520 Q360 380 720 470 T${w} 430 V${h} H0 Z`} fill="#6E2A33" /><Path d={`M0 640 Q420 500 860 570 T${w} 560 V${h} H0 Z`} fill="#24443F" />
          <Path d={`M800 470 Q700 520 860 570 Q1010 620 760 700 Q480 790 520 ${h} H1080 Q960 800 1000 700 Q1060 610 900 550 Q800 510 818 470 Z`} fill="#3B3F4C" />
          <Path d={`M810 478 Q752 522 882 562 Q1030 616 880 704 Q720 800 800 ${h}`} stroke="#FFE9CC" strokeWidth={9} strokeDasharray="34 26" fill="none" />
        </>
      )}
    </G>
  );
}
