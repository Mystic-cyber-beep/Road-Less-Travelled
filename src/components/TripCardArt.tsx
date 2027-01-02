import React, { Ref, useEffect, useId, useMemo, useState } from 'react';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Image, LinearGradient, Path, Rect, Stop, Text } from 'react-native-svg';
import { pageWords } from '../config/publicPage';
import { LonLat } from '../core/geo';
import { Lie, OnRoad, XY, alongRoad, lieOf, onLie } from '../core/cardRoad';
import { lookOf } from '../core/posterMap';
import { CARD_W, MAP_CREDIT, MapSize, fitHand, fitName, textWidth } from '../core/postcard';
import { onFoot, spriteOf, walkerOf } from '../core/vehicleMarkers';
import { artOf, useFigures } from '../services/figures';
import { useLook as useMyMarkers } from '../services/mapLook';
import { Stamp, mapOf } from '../services/stamp';
import { BIG_FONT, HAND_FONT } from '../theme';
import { KEPT } from '../core/postWords';
import { Lamp } from './Lamp';
import { MAP_FEET } from './MapFigure';
import { INK, MapArt, PAPER_WHITE, PostmarkArt, StampLook } from './PostcardArt';
import { MARK_PIECES } from './brand';

/**
 * The postcard somebody makes from their own trip or photo, as one drawing: what is on the screen is what is sent.
 *   photo first: the photo at the top, the words in the middle, a little map at the bottom.
 *   map first: a poster of the map, the photo standing on it.
 * Two shapes, both Instagram's own: a post (4 to 5) is the card itself; a story (9 to 16) is the card standing in a scene, clear of
 * where Instagram puts its buttons. Nothing is written on the photo. Lamps are decoration: no words here may say a street is lit.
 */
export interface CardWords { /** "11 km" */ figure: string | null; /** under the figure, or under the name */ tail: string | null; name: string | null; line: string; /** null: when it was isn't known, so there is no postmark */ day: [string, string, string] | null; credit?: string | null; /** a secret spot: the town's name is small, and what it is not is said under it */ kept?: boolean }
export type Shape = 'post' | 'story';
export interface CardMap { way: LonLat[][]; fresh: LonLat[][]; pin: { name: string; lonlat: LonLat } | null; /** who is on the road: their car, or them on foot */ by?: 'car' | 'walk' | null }
export interface CardPhoto { uri: string; /** width over height */ ratio: number }
/** Where the map sits on the picture and what it is drawn in: what a check of the finished picture needs to find a place on it. `k`, `turn` and `ox`, `oy` say how the card stands in the picture. */
export interface MapFacts { lie: Lie; x: number; y: number; k: number; tilt: number; ox: number; oy: number; fresh: string; faint: string; edge: string; land: string; lamps: number; me: boolean }
interface Props { shape?: Shape; look: StampLook; lead: 'photo' | 'map'; words: CardWords; map: CardMap | null; photos: CardPhoto[]; width: number; drawing?: Ref<Svg>; onPhoto?: (uri: string) => void; onPhotoFailed?: (uri: string) => void; onMap?: (m: MapFacts | null) => void; /** their little car or walker is on it */ onFigure?: () => void; /** false: somebody else's postcard, so a plain car or walker */ mine?: boolean }

export const POST_H = 1875, STORY_H = 2667;
/** On a story, nothing that matters is higher or lower than this: Instagram's own name, buttons and reply box go there. */
export const STORY_SAFE = { top: 375, bottom: 528 } as const;
const M = 36, W = CARD_W - M * 2, FOOT = 124;
const STAND = { k: 0.9, x: 75, y: 414, tilt: -1.1 } as const; // the card in a story
const INKS = { gulf: { faint: '#2B5B58', edge: '#FFFDF8', fresh: '#D43516' }, dark: { faint: '#BFD8C6', edge: '#04120F', fresh: '#FFC24A' }, red: { faint: '#FFE7CF', edge: '#5A1508', fresh: '#FFD23F' } } as const;

/** How tall the drawing is (it is always 1500 wide). */
export const tripCardHeight = (shape: Shape = 'post') => (shape === 'story' ? STORY_H : POST_H);
/** What goes where on a card with the photo first. A tall photo has the words beside it instead of losing its top and bottom. */
export function photoFirst(photos: CardPhoto[], map: boolean, line: boolean, kept?: boolean) {
  const r = photos[0]?.ratio || 1.5, tall = map && r < 0.95, few = photos.slice(1, tall ? 3 : 4).length, row = few ? 226 : 0, words = tall ? 0 : kept ? (line ? 320 : 240) : line ? 400 : 300, all = POST_H - M - FOOT;
  const h = !map ? all - words - row : tall ? 1080 : Math.round(Math.min(few ? 650 : line ? 880 : 940, W / Math.min(1.9, Math.max(0.8, r))));
  const w = tall ? Math.round(Math.min(860, Math.max(620, h * r))) : W, mapTop = M + h + (tall ? 28 : row + words);
  return { tall, few, row, words, photo: { w, h }, map: map ? { y: mapTop, h: POST_H - FOOT - mapTop } : null };
}

/** The little car or walker, drawn in the picture itself so that it is on what is sent. */
function Me({ me, size, by, mine, onReady }: { me: NonNullable<OnRoad['me']>; size: number; by: 'car' | 'walk'; mine: boolean; onReady?: () => void }) {
  const my = useMyMarkers(), m = mine ? (by === 'walk' ? walkerOf(my) : my.drive) : by, marker = m === 'dot' ? by : m;
  useFigures(marker);
  const foot = onFoot(marker), pic = spriteOf(marker, me.heading, 0, foot ? 1 : 0), top = foot ? me.y - size * MAP_FEET : me.y - size / 2;
  return (
    <G transform={pic.turn ? `rotate(${pic.turn} ${me.x} ${me.y})` : undefined}>
      {foot ? <Ellipse cx={me.x} cy={me.y} rx={size * 0.16} ry={size * 0.11} fill="#14201A" fillOpacity={0.35} /> : null}
      <Image href={artOf(marker)[pic.n] as any} x={me.x - size / 2} y={top} width={size} height={size} onLoad={onReady} {...({ onError: onReady } as object)} />
    </G>
  );
}
/** The map with the way on it, first-time roads bright, street lamps along it, and them on it. */
function Plan({ id, look, win, got, map, named, round, lit = true, mine = true, onFigure }: { id: string; look: StampLook; win: MapSize; got: Laid | null | undefined; map: CardMap | null; named?: boolean; round?: boolean; lit?: boolean; mine?: boolean; onFigure?: () => void }) {
  const c = INKS[look], sky = lookOf(look), shown = (ls: LonLat[][]) => (got ? ls.map((l) => l.map((p) => onLie(got.lie, p))) : []), path = (ls: XY[][]) => ls.map((l) => `M${l.map((p) => p.join(' ')).join('L')}`).join('');
  const way = shown(map?.way ?? []), fresh = shown(map?.fresh ?? []), d = path(way), f = path(fresh), line = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const pin = got && map?.pin ? onLie(got.lie, map.pin.lonlat) : null, name = named ? map?.pin?.name.slice(0, 30) ?? '' : '', long = textWidth(name, 'big', 46), left = pin ? pin[0] + 40 + long > win.w - 24 : false;
  const keep = pin ? [{ x: pin[0], y: pin[1], r: 26 }, ...(name ? [0.15, 0.4, 0.65, 0.9].map((k) => ({ x: pin[0] + (left ? -1 : 1) * (36 + long * k), y: pin[1], r: Math.max(26, long * 0.14) })) : [])] : [];
  const road = got ? alongRoad(way.length ? way : fresh, { ...win, by: lit ? map?.by ?? null : null, keep }) : null, night = sky.night, turn = got?.lie.turn ?? 0, sq = got?.lie.size ?? win;
  return (
    <>
      <Defs><ClipPath id={id}><Rect x={0} y={0} width={win.w} height={win.h} rx={round ? 8 : 0} /></ClipPath></Defs>
      <G clipPath={`url(#${id})`}>
        <Rect x={0} y={0} width={win.w} height={win.h} fill={sky.land} />
        {got ? <G transform={turn ? `translate(${win.w / 2} ${win.h / 2}) rotate(${turn}) translate(${-sq.w / 2} ${-sq.h / 2})` : undefined}><MapArt look={look} stamp={{ ...got.stamp, spot: [], line: false }} size={sq} /></G> : null}
        {lit && night ? [110, 74, 44].map((w) => <Path key={w} d={d} stroke="#FFC24A" strokeOpacity={0.07} strokeWidth={w} {...line} strokeLinecap="butt" />) : null}
        <Path d={d} stroke={c.edge} strokeOpacity={night ? 0.8 : 0.9} strokeWidth={lit ? 24 : 18} {...line} />
        <Path d={d} stroke={lit && night ? '#FFE3A1' : c.faint} strokeOpacity={lit ? 0.9 : 0.5} strokeWidth={11} {...line} />
        {lit ? <><Path d={f} stroke={c.edge} strokeWidth={28} {...line} /><Path d={f} stroke={c.fresh} strokeWidth={16} {...line} /></> : null}
        {road?.prints.map((p, i) => <Ellipse key={i} cx={p.x} cy={p.y} rx={road.h * 0.055} ry={road.h * 0.1} fill={night ? '#FFF6D8' : '#0B2F34'} stroke={night ? '#04120F' : '#FFFDF8'} strokeWidth={3} opacity={p.o} transform={`rotate(${p.turn.toFixed(0)} ${p.x.toFixed(1)} ${p.y.toFixed(1)})`} />)}
        {[...(road?.lamps ?? [])].sort((a, b) => a.y - b.y).map((l, i) => <Lamp key={i} x={l.x} y={l.y} h={road!.h} as="small" lean={l.lean} on={lit ? 1 : 0} day={!night} />)}
        {road?.me && map?.by ? <Me me={road.me} size={road.h * (map.by === 'walk' ? 1.5 : 1.35)} by={map.by} mine={mine} onReady={onFigure} /> : null}
        {pin ? (
          <G>
            <Circle cx={pin[0]} cy={pin[1]} r={19} fill={c.fresh} stroke={PAPER_WHITE} strokeWidth={7} />
            {name ? [true, false].map((halo) => <Text key={String(halo)} x={left ? pin[0] - 36 : pin[0] + 36} y={pin[1] + 16} textAnchor={left ? 'end' : 'start'} fontFamily={BIG_FONT} fontSize={46} fill={halo ? sky.halo : sky.text} stroke={halo ? sky.halo : 'none'} strokeWidth={halo ? 14 : 0} strokeLinejoin="round">{name}</Text>) : null}
          </G>
        ) : null}
      </G>
    </>
  );
}
/**
 * Only the map, filling any shape down to a strip about 92 high: a post's map in the Feed. Nothing is fetched until it is on the
 * screen. The map's credit is the page's to print. `lit` false: a road nobody here has been down, its lamps off.
 */
export function TripMapArt({ look, map, width, height, lit = true, mine = false }: { look: StampLook; map: CardMap; width: number; height: number; lit?: boolean; mine?: boolean }) {
  const id = `tm${useId().replace(/[^\w]/g, '')}`, win = { w: W, h: Math.max(330, Math.round((W * height) / width / 10) * 10) }, low = win.h < 700;
  const got = useMap(map, win, low ? { top: Math.min(130, win.h * 0.36), right: 110, bottom: Math.min(80, win.h * 0.2), left: 110 } : { top: 170, right: 150, bottom: 130, left: 150 });
  return <Svg width={width} height={height} viewBox={`0 0 ${win.w} ${win.h}`} preserveAspectRatio="xMidYMid slice"><Plan id={id} look={look} win={win} got={got} map={map} lit={lit} mine={mine} /></Svg>;
}
interface Laid { lie: Lie; stamp: Stamp }
/** The map under it, when it comes. Undefined while it is being fetched, null with nothing to show. */
function useMap(map: CardMap | null, win: MapSize, clear: { top: number; right: number; bottom: number; left: number }): Laid | null | undefined {
  const key = map ? JSON.stringify([win, clear, map.pin?.lonlat, map.way.map((l) => [l.length, l[0]])]) : '';
  const [s, set] = useState<{ key: string; got: Stamp | null } | null>(null);
  const lie = useMemo(() => {
    const all = map ? [...(map.way.length ? map.way : map.fresh).flat(), ...(map.pin ? [map.pin.lonlat] : [])] : [];
    return all.length ? lieOf(all, win, clear) : null;
  }, [key]);
  useEffect(() => { let on = true; if (lie) mapOf(lie.view, lie.size).then((got) => { if (on) set({ key, got }); }); return () => { on = false; }; }, [key]);
  if (!lie) return null;
  // with no reception the way is still drawn, on plain ground
  return s?.key === key ? { lie, stamp: s.got ?? { view: lie.view, map: { water: '', wood: '', roads: '', big: '' } } } : undefined;
}
/** The photo standing on the map, and how much of the map's foot it takes. */
const standing = (p?: CardPhoto) => { const r = p ? Math.max(0.75, Math.min(1.78, p.ratio || 1.5)) : 1.5, w = r >= 1 ? 600 : 380; return { w, h: Math.round(w / r) }; };
/** Words in handwriting on as many lines as they need, up to three. */
function handLines(s: string, width: number, max: number): { lines: string[]; size: number } {
  for (let size = max; ; size -= 4) {
    const lines: string[] = []; let line = '';
    for (const w of s.split(/\s+/)) { const next = line ? `${line} ${w}` : w; if (line && textWidth(next, 'hand', size) > width) { lines.push(line); line = w; } else line = next; }
    if (line) lines.push(line);
    if ((lines.length <= 3 && lines.every((l) => textWidth(l, 'hand', size) <= width)) || size <= 30) return { lines: lines.slice(0, 4), size };
  }
}

export function TripCardArt({ shape = 'post', look, lead, words, map, photos, width, drawing, onPhoto, onPhotoFailed, onMap, onFigure, mine = true }: Props) {
  const uid = `tc${useId().replace(/[^\w]/g, '')}`; // two cards on a page must never share a name
  const sky = lookOf(look), H = tripCardHeight(shape), first = photos[0], story = shape === 'story', lay = photoFirst(photos, !!map, !!words.line, words.kept);
  const win: MapSize = lead === 'map' ? { w: W, h: POST_H - M - FOOT } : { w: W, h: lay.map?.h ?? 460 };
  const got = useMap(map, win, lead === 'photo' ? { top: Math.min(150, win.h * 0.33), right: 110, bottom: 74, left: 110 } : { top: 590, right: 140, bottom: first ? standing(first).h + 220 : 320, left: 140 });
  const road = got && map ? alongRoad((map.way.length ? map.way : map.fresh).map((l) => l.map((p) => onLie(got.lie, p))), { ...win, by: map.by ?? null }) : null;
  useEffect(() => {
    if (got === undefined) return;
    const s = story ? STAND : { k: 1, x: 0, y: 0, tilt: 0 };
    onMap?.(got ? { lie: got.lie, x: M, y: lead === 'map' ? M : lay.map!.y, k: s.k, tilt: s.tilt, ox: s.x, oy: s.y, ...INKS[look], land: sky.land, lamps: road?.lamps.length ?? 0, me: !!road?.me } : null);
    if (!road?.me) onFigure?.(); // nobody to wait for
  }, [got, shape]);
  const plan = (y: number) => <G transform={`translate(${M} ${y})`}><Plan id={`${uid}-plan`} look={look} win={win} got={got} map={map} named round mine={mine} onFigure={onFigure} /></G>;
  const pic = (p: CardPhoto, id: string, x: number, y: number, w: number, h: number) => (
    <G key={id}>
      <Defs><ClipPath id={id}><Rect x={x} y={y} width={w} height={h} rx={6} /></ClipPath></Defs>
      <Rect x={x} y={y} width={w} height={h} rx={6} fill="#D9CDB8" />
      <Image href={{ uri: p.uri } as any} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} onLoad={() => onPhoto?.(p.uri)} {...({ onError: () => onPhotoFailed?.(p.uri) } as object)} />
    </G>
  );
  // our name, big enough to read on a phone in somebody's story, and who made the map
  const page = pageWords(), credits = [words.credit, map ? MAP_CREDIT : null].filter((x): x is string => !!x), top = POST_H - FOOT;
  const foot = (
    <G>
      <G transform={`translate(${M + 6} ${top + 22}) scale(${84 / 213})`}>{MARK_PIECES.map((d, i) => <Path key={i} d={d} fill="#0F5A4A" />)}</G>
      <Text x={M + 112} y={top + (page ? 66 : 86)} fontFamily={BIG_FONT} fontSize={page ? 54 : 64} fill={INK}>Road Less Travelled</Text>
      {page ? <Text x={M + 114} y={top + 106} fontSize={34} fill={INK}>{page}</Text> : null}
      {credits.map((c, i) => <Text key={i} x={CARD_W - M - 6} y={top + 74 + (i - (credits.length - 1) / 2) * 42} textAnchor="end" fontSize={Math.min(c === words.credit ? 40 : 26, (560 * 26) / textWidth(c, 'big', 26))} fill="#5F4A40">{c}</Text>)}
    </G>
  );
  const mark = (x: number, y: number, k: number) => words.day ? <G transform={`translate(${x} ${y}) rotate(-9) scale(${k})`}><PostmarkArt day={words.day} /></G> : null;
  const lead1 = words.figure ?? words.name ?? '';
  /** A town named for a secret spot is a quiet line, never the big lettering. There is no map with it, so it is always under the photo. */
  const small = (room: number) => ({ lines: [lead1], size: Math.floor(Math.min(84, (room * 100) / textWidth(lead1, 'big', 100))) });

  const mapFirst = () => {
    const big = fitName(lead1, W - 120, words.figure ? 290 : 220), tail = words.tail ? { lines: [words.tail], size: Math.floor(Math.min(104, ((W - 130) * 100) / textWidth(words.tail, 'big', 100))) } : null, { w: pw, h: ph } = standing(first), px = M + W - pw - 84, py = M + win.h - ph - 156;
    const hand = words.line ? fitHand(words.line, first ? pw : W - 320, 78) : 0;
    return (
      <>
        {plan(M)}
        <Defs><LinearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={sky.sky[0]} /><Stop offset="0.42" stopColor={sky.sky[1]} /><Stop offset="0.72" stopColor={sky.sky[2]} /><Stop offset="1" stopColor={sky.sky[2]} stopOpacity={0} /></LinearGradient></Defs>
        <Rect x={M} y={M} width={W} height={640} fill={`url(#${uid}-sky)`} />
        {big.lines.map((l, i) => <Text key={i} x={M + 56} y={M + 50 + big.size * (0.8 + i * 0.98)} fontFamily={BIG_FONT} fontSize={big.size} fill={sky.skyText}>{l}</Text>)}
        {tail?.lines.map((l, i) => <Text key={i} x={M + 62} y={M + 70 + big.size * (0.8 + (big.lines.length - 1) * 0.98) + tail.size * (0.95 + i)} fontFamily={BIG_FONT} fontSize={tail.size} fill={sky.skyText}>{l}</Text>)}
        {first ? (
          <G transform={`rotate(-3 ${px + pw / 2} ${py + ph / 2})`}>
            <Rect x={px - 22} y={py - 8} width={pw + 56} height={ph + 140} rx={8} fill="#000000" opacity={0.22} />
            <Rect x={px - 28} y={py - 28} width={pw + 56} height={ph + 140} rx={8} fill={PAPER_WHITE} />
            {pic(first, `${uid}-p0`, px, py, pw, ph)}
            {words.line ? <Text x={px + 6} y={py + ph + 78} fontFamily={HAND_FONT} fontSize={hand} fill={INK}>{words.line}</Text> : null}
          </G>
        ) : words.line ? (
          <G transform={`translate(${M + 60} ${M + win.h - 190}) rotate(-2)`}><Rect x={0} y={0} width={W - 340} height={130} rx={8} fill={PAPER_WHITE} /><Text x={36} y={88} fontFamily={HAND_FONT} fontSize={hand} fill={INK}>{words.line}</Text></G>
        ) : null}
        {mark(first ? M + 160 : M + W - 150, M + win.h - 170, 1.1)}
      </>
    );
  };
  const photoLead = () => {
    const { w: pw, h: ph } = lay.photo, few = photos.slice(1, 1 + lay.few);
    if (lay.tall) { // the words beside a tall photo
      const x = M + pw + 40, room = W - pw - 44, big = fitName(lead1, room, words.figure ? 200 : 150), tail = words.tail ? bigLines(words.tail, room, 92) : null, hand = words.line ? handLines(words.line, room, 92) : null;
      const y1 = M + 20 + big.size * 0.8, y2 = y1 + (big.lines.length - 1) * big.size + (tail ? tail.size * 1.15 : 0), y3 = y2 + ((tail?.lines.length ?? 1) - 1) * (tail?.size ?? 0) + 40 + (hand?.size ?? 0) * 0.8, cell = (room - 16) / 2;
      return (
        <>
          {first ? pic(first, `${uid}-p0`, M, M, pw, ph) : null}
          {big.lines.map((l, i) => <Text key={i} x={x} y={y1 + i * big.size} fontFamily={BIG_FONT} fontSize={big.size} fill={INK}>{l}</Text>)}
          {tail?.lines.map((l, i) => <Text key={i} x={x + 2} y={y2 + i * tail.size} fontFamily={BIG_FONT} fontSize={tail.size} fill={INK}>{l}</Text>)}
          {hand?.lines.map((l, i) => <Text key={i} x={x + 2} y={y3 + i * hand.size * 0.98} fontFamily={HAND_FONT} fontSize={hand.size} fill="#A92C10">{l}</Text>)}
          {mark(x + room - 130, M + ph - 130 - (few.length ? cell + 10 : 0), 1.1)}
          {few.map((p, i) => pic(p, `${uid}-p${i + 1}`, x + i * (cell + 16), M + ph - cell, cell, cell))}
        </>
      );
    }
    const cell = (W - 16 * (few.length - 1)) / Math.max(1, few.length), t0 = M + ph + lay.row, room = W - 290, big = words.kept ? small(room) : fitName(lead1, room, words.figure ? 176 : 146), tail = words.tail ? Math.floor(Math.min(92, (room * 100) / textWidth(words.tail, 'big', 100))) : 0, hand = words.line ? fitHand(words.line, room, 86) : 0;
    const y1 = t0 + 30 + big.size * 0.8, y2 = y1 + (big.lines.length - 1) * big.size + (words.kept ? 62 : tail * 1.14), y3 = y2 + (words.kept ? 46 : 24) + hand * 0.72;
    return (
      <>
        {first ? pic(first, `${uid}-p0`, M, M, W, ph) : null}
        {few.map((p, i) => pic(p, `${uid}-p${i + 1}`, M + i * (cell + 16), M + ph + 16, cell, lay.row - 16))}
        {big.lines.map((l, i) => <Text key={i} x={M + 8} y={y1 + i * big.size} fontFamily={BIG_FONT} fontSize={big.size} fill={INK}>{l}</Text>)}
        {words.kept ? <Text x={M + 10} y={y2} fontSize={42} fill="#5F4A40">{KEPT}</Text> : null}
        {tail ? <Text x={M + 12} y={y2} fontFamily={BIG_FONT} fontSize={tail} fill={INK}>{words.tail}</Text> : null}
        {words.line ? <Text x={M + 12} y={y3} fontFamily={HAND_FONT} fontSize={hand} fill="#A92C10">{words.line}</Text> : null}
        {mark(CARD_W - M - 130, t0 + lay.words / 2 - 5, 1.14)}
      </>
    );
  };
  const card = <><Rect x={0} y={0} width={CARD_W} height={POST_H} rx={story ? 14 : 0} fill={PAPER_WHITE} />{lead === 'map' ? mapFirst() : photoLead()}{lead === 'photo' && lay.map ? plan(lay.map.y) : null}{foot}</>;
  return (
    <Svg ref={drawing} width={width} height={(width * H) / CARD_W} viewBox={`0 0 ${CARD_W} ${H}`}>
      {story ? (
        <>
          <Scene id={`${uid}-bg`} look={look} />
          <G transform={`translate(${STAND.x} ${STAND.y}) scale(${STAND.k}) rotate(${STAND.tilt} ${CARD_W / 2} ${POST_H / 2})`}><Rect x={14} y={26} width={CARD_W} height={POST_H} rx={16} fill="#000000" opacity={0.3} />{card}</G>
        </>
      ) : card}
    </Svg>
  );
}
/** The card's big words on up to three lines, for a narrow column. */
function bigLines(s: string, width: number, max: number): { lines: string[]; size: number } {
  for (let size = max; ; size -= 4) {
    const lines: string[] = []; let line = '';
    for (const w of s.split(' ')) { const next = line ? `${line} ${w}` : w; if (line && textWidth(next, 'big', size) > width) { lines.push(line); line = w; } else line = next; }
    lines.push(line);
    if (lines.length <= 3 || size <= 40) return { lines, size };
  }
}
/** Behind a story's card: the app's own sky and a road going off into it between street lamps. Nothing here matters if Instagram's buttons cover it. */
function Scene({ id, look }: { id: string; look: StampLook }) {
  const s = lookOf(look), y0 = 2060, road = s.night ? '#0A1F19' : '#0B2F34';
  return (
    <>
      <Defs><LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={s.sky[0]} /><Stop offset="0.5" stopColor={s.sky[1]} /><Stop offset="0.8" stopColor={s.sky[2]} /><Stop offset="1" stopColor={s.sky[2]} /></LinearGradient></Defs>
      <Rect x={0} y={0} width={CARD_W} height={STORY_H} fill={`url(#${id})`} />
      <Path d={`M0 ${y0 + 70}C300 ${y0 - 60} 620 ${y0 + 60} 900 ${y0 + 30}S1360 ${y0 - 70} 1500 ${y0 + 10}V${STORY_H}H0Z`} fill={s.wood} />
      <Path d={`M0 ${y0 + 250}C420 ${y0 + 130} 980 ${y0 + 200} 1500 ${y0 + 160}V${STORY_H}H0Z`} fill={s.land} />
      <Path d={`M330 ${STORY_H}C470 2440 640 2330 720 ${y0 + 170}H790C850 2330 1010 2440 1170 ${STORY_H}Z`} fill={road} />
      <Path d={`M750 ${STORY_H}V${y0 + 190}`} stroke={s.night ? '#FFC24A' : '#FFE9A8'} strokeWidth={14} strokeDasharray="54 46" fill="none" />
      {([[500, 2400, 220, 1], [1010, 2400, 220, -1], [250, 2610, 430, 1], [1250, 2610, 430, -1]] as const).map(([x, y, h, lean]) => <Lamp key={x} x={x} y={y} h={h} lean={lean} on={1} day={!s.night} />)}
    </>
  );
}
