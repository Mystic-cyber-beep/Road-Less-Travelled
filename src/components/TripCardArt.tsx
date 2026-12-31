import React, { Ref, useEffect, useId, useMemo, useState } from 'react';
import Svg, { Circle, ClipPath, Defs, G, Image, Line, LinearGradient, Path, Rect, Stop, Text } from 'react-native-svg';
import { LonLat } from '../core/geo';
import { lookOf } from '../core/posterMap';
import { CARD_W, MAP_CREDIT, MapSize, StampView, fitHand, fitName, onStamp, textWidth } from '../core/postcard';
import { clearView, drawnPath } from '../core/tripCard';
import { Stamp, mapOf } from '../services/stamp';
import { BIG_FONT, HAND_FONT } from '../theme';
import { INK, MapArt, PAPER_WHITE, PostmarkArt, StampLook } from './PostcardArt';

/**
 * The postcard somebody makes from their own trip or photo, as one drawing: what is on the screen is what is sent.
 * It is a card opened out, so both sides are there to be seen. Nothing is written on the photo.
 *   photo first: the photo, the words, then the map.   map first: a poster of the map, the photo standing on it.
 */
export interface CardWords { /** "11 km" */ figure: string | null; /** under the figure, or under the name */ tail: string | null; name: string | null; line: string; /** null: when it was isn't known, so there is no postmark */ day: [string, string, string] | null; credit?: string | null }
export interface CardMap { way: LonLat[][]; fresh: LonLat[][]; pin: { name: string; lonlat: LonLat } | null }
export interface CardPhoto { uri: string; /** width over height */ ratio: number }
/** Where the map sits on the picture and what it is drawn in: what a check of the finished picture needs to find a place on it. */
export interface MapFacts { view: StampView; size: MapSize; x: number; y: number; fresh: string; faint: string; edge: string; land: string }
interface Props { look: StampLook; lead: 'photo' | 'map'; words: CardWords; map: CardMap | null; photos: CardPhoto[]; width: number; drawing?: Ref<Svg>; onPhoto?: (uri: string) => void; onPhotoFailed?: (uri: string) => void; onMap?: (m: MapFacts | null) => void }

const M = 36, W = CARD_W - M * 2, FOOT = 74;
const shape = (p: CardPhoto) => Math.max(0.8, Math.min(1.78, p.ratio || 1.5)); // the whole photo, but for the very tall and the very wide
const PLAN = { photo: { w: W, h: 760 }, map: { w: W, h: 1960 } } as const;
const ROW = 300, GAP = 18;
const INKS = { gulf: { faint: '#2B5B58', edge: '#FFFDF8', fresh: '#D43516' }, dark: { faint: '#BFD8C6', edge: '#04120F', fresh: '#FFC24A' }, red: { faint: '#FFE7CF', edge: '#5A1508', fresh: '#FFD23F' } } as const;

const wordsH = (line: boolean) => (line ? 430 : 350);
/** The photo standing on the map, and how much of the map's foot it takes. */
const standing = (p?: CardPhoto) => { const r = p ? shape(p) : 1.5, w = r >= 1 ? 700 : 460; return { w, h: Math.round(w / r) }; };

/** How tall the drawing is (it is always 1500 wide). */
export function tripCardHeight(lead: 'photo' | 'map', map: boolean, photos: CardPhoto[], line: boolean): number {
  if (lead === 'map') return M + PLAN.map.h + FOOT;
  return M + (photos[0] ? Math.round(W / shape(photos[0])) : 0) + (photos.length > 1 ? GAP + ROW : 0) + wordsH(line) + (map ? PLAN.photo.h + FOOT : 50);
}
/** The map with the way on it, first-time roads bright. */
function Plan({ id, look, size, got, map, named, round }: { id: string; look: StampLook; size: MapSize; got: Stamp | null | undefined; map: CardMap | null; named?: boolean; round?: boolean }) {
  const c = INKS[look], sky = lookOf(look), path = (ls: LonLat[][]) => (got ? drawnPath(ls, got.view, size) : '');
  const pin = got && map?.pin ? onStamp(got.view, map.pin.lonlat, size) : null, label = named ? map?.pin?.name.slice(0, 30) ?? '' : '', left = pin ? pin[0] + 40 + textWidth(label, 'big', 46) > size.w - 24 : false;
  return (
    <>
      <Defs><ClipPath id={id}><Rect x={0} y={0} width={size.w} height={size.h} rx={round ? 8 : 0} /></ClipPath></Defs>
      <G clipPath={`url(#${id})`}>
        <Rect x={0} y={0} width={size.w} height={size.h} fill={sky.land} />
        {got ? <MapArt look={look} stamp={{ ...got, spot: [], line: false }} size={size} /> : null}
        <Path d={path(map?.way ?? [])} stroke={c.faint} strokeOpacity={0.75} strokeWidth={10} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Path d={path(map?.fresh ?? [])} stroke={c.edge} strokeWidth={26} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Path d={path(map?.fresh ?? [])} stroke={c.fresh} strokeWidth={15} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {pin ? (
          <G>
            <Circle cx={pin[0]} cy={pin[1]} r={19} fill={c.fresh} stroke={PAPER_WHITE} strokeWidth={7} />
            {label ? [true, false].map((halo) => <Text key={String(halo)} x={left ? pin[0] - 36 : pin[0] + 36} y={pin[1] + 16} textAnchor={left ? 'end' : 'start'} fontFamily={BIG_FONT} fontSize={46} fill={halo ? sky.halo : sky.text} stroke={halo ? sky.halo : 'none'} strokeWidth={halo ? 14 : 0} strokeLinejoin="round">{label}</Text>) : null}
          </G>
        ) : null}
      </G>
    </>
  );
}
/** Only the map, filling any shape: a post's second page in the Feed. Nothing is fetched until it is on the screen. The map's credit is the page's to print. */
export function TripMapArt({ look, map, width, height }: { look: StampLook; map: CardMap; width: number; height: number }) {
  const id = `tm${useId().replace(/[^\w]/g, '')}`, size = { w: W, h: Math.max(400, Math.round((W * height) / width / 20) * 20) };
  const got = useMap(map, size, { top: 130, right: 150, bottom: 130, left: 150 });
  return <Svg width={width} height={height} viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="xMidYMid slice"><Plan id={id} look={look} size={size} got={got} map={map} /></Svg>;
}
/** The map under it, when it comes. Undefined while it is being fetched, null with no reception. */
function useMap(map: CardMap | null, size: MapSize, clear: { top: number; right: number; bottom: number; left: number }): Stamp | null | undefined {
  const key = map ? JSON.stringify([size, clear, map.pin?.lonlat, map.way.map((l) => [l.length, l[0]])]) : '';
  const [s, set] = useState<{ key: string; got: Stamp | null } | null>(null);
  const view = useMemo(() => {
    const all = map ? [...map.way.flat(), ...map.fresh.flat(), ...(map.pin ? [map.pin.lonlat] : [])] : [];
    return all.length ? clearView(all, size, clear) : null;
  }, [key]);
  useEffect(() => { let on = true; if (view) mapOf(view, size).then((got) => { if (on) set({ key, got }); }); return () => { on = false; }; }, [key]);
  if (!view) return null;
  // with no reception the way is still drawn, on plain ground
  return s?.key === key ? s.got ?? { view, map: { water: '', wood: '', roads: '', big: '' } } : undefined;
}
const clearOf = (lead: 'photo' | 'map', photo?: CardPhoto) => (lead === 'photo' ? { top: 90, right: 120, bottom: 70, left: 120 } : { top: 790, right: 130, bottom: photo ? standing(photo).h + 240 : 330, left: 130 });

export function TripCardArt({ look, lead, words, map, photos, width, drawing, onPhoto, onPhotoFailed, onMap }: Props) {
  const uid = `tc${useId().replace(/[^\w]/g, '')}`; // two cards on a page must never share a name
  const sky = lookOf(look), H = tripCardHeight(lead, !!map, photos, !!words.line), first = photos[0], size: MapSize = PLAN[lead], got = useMap(map, size, clearOf(lead, first));
  useEffect(() => { if (got !== undefined) onMap?.(got ? { view: got.view, size, x: M, y: lead === 'map' ? M : H - PLAN.photo.h - FOOT, fresh: INKS[look].fresh, faint: INKS[look].faint, edge: INKS[look].edge, land: lookOf(look).land } : null); }, [got]);
  const plan = (id: string, x: number, y: number) => <G transform={`translate(${x} ${y})`}><Plan id={id} look={look} size={size} got={got} map={map} named round /></G>;
  const pic = (p: CardPhoto, id: string, x: number, y: number, w: number, h: number) => (
    <G key={id}>
      <Defs><ClipPath id={id}><Rect x={x} y={y} width={w} height={h} rx={6} /></ClipPath></Defs>
      <Rect x={x} y={y} width={w} height={h} rx={6} fill="#D9CDB8" />
      <Image href={{ uri: p.uri } as any} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} onLoad={() => onPhoto?.(p.uri)} {...({ onError: () => onPhotoFailed?.(p.uri) } as object)} />
    </G>
  );
  const key = !!map?.fresh.length && !!map.way.length;
  const foot = (y: number) => (
    <G>
      {key ? (
        <G>
          <Line x1={M + 8} y1={y - 10} x2={M + 62} y2={y - 10} stroke={look === 'dark' ? '#D98A12' : '#D43516'} strokeWidth={13} strokeLinecap="round" />
          <Text x={M + 80} y={y} fontFamily={BIG_FONT} fontSize={30} fill={INK}>first time</Text>
          <Line x1={M + 268} y1={y - 10} x2={M + 322} y2={y - 10} stroke="#8A8272" strokeWidth={8} strokeLinecap="round" />
          <Text x={M + 340} y={y} fontFamily={BIG_FONT} fontSize={30} fill={INK}>been before</Text>
        </G>
      ) : null}
      <Text x={CARD_W - M - 4} y={y} textAnchor="end" fontSize={26} fill="#5F4A40">{['Road Less Travelled', words.credit, map ? MAP_CREDIT : null].filter(Boolean).join(' · ')}</Text>
    </G>
  );
  const mark = (x: number, y: number, k: number) => words.day ? <G transform={`translate(${x} ${y}) rotate(-9) scale(${k})`}><PostmarkArt day={words.day} /></G> : null;
  const lead1 = words.figure ?? words.name ?? '';

  if (lead === 'map') {
    const big = fitName(lead1, W - 120, words.figure ? 360 : 250), tail = words.tail ? fitName(words.tail, W - 130, 118) : null, { w: pw, h: ph } = standing(first), px = M + W - pw - 90, py = M + size.h - ph - 170;
    const hand = words.line ? fitHand(words.line, first ? pw : W - 320, 82) : 0;
    return (
      <Svg ref={drawing} width={width} height={(width * H) / CARD_W} viewBox={`0 0 ${CARD_W} ${H}`}>
        <Rect x={0} y={0} width={CARD_W} height={H} fill={PAPER_WHITE} />
        {plan(`${uid}-plan`, M, M)}
        <Defs><LinearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={sky.sky[0]} /><Stop offset="0.42" stopColor={sky.sky[1]} /><Stop offset="0.74" stopColor={sky.sky[2]} /><Stop offset="1" stopColor={sky.sky[2]} stopOpacity={0} /></LinearGradient></Defs>
        <Rect x={M} y={M} width={W} height={880} fill={`url(#${uid}-sky)`} />
        {big.lines.map((l, i) => <Text key={i} x={M + 56} y={M + 70 + big.size * (0.8 + i * 0.98)} fontFamily={BIG_FONT} fontSize={big.size} fill={sky.skyText}>{l}</Text>)}
        {tail?.lines.map((l, i) => <Text key={i} x={M + 62} y={M + 96 + big.size * (0.8 + (big.lines.length - 1) * 0.98) + tail.size * (0.95 + i)} fontFamily={BIG_FONT} fontSize={tail.size} fill={sky.skyText}>{l}</Text>)}
        {first ? (
          <G transform={`rotate(-3 ${px + pw / 2} ${py + ph / 2})`}>
            <Rect x={px - 24} y={py - 10} width={pw + 60} height={ph + 150} rx={8} fill="#000000" opacity={0.22} />
            <Rect x={px - 30} y={py - 30} width={pw + 60} height={ph + 150} rx={8} fill={PAPER_WHITE} />
            {pic(first, `${uid}-p0`, px, py, pw, ph)}
            {words.line ? <Text x={px + 6} y={py + ph + 84} fontFamily={HAND_FONT} fontSize={hand} fill={INK}>{words.line}</Text> : null}
          </G>
        ) : words.line ? (
          <G transform={`translate(${M + 60} ${M + size.h - 190}) rotate(-2)`}><Rect x={0} y={0} width={W - 340} height={130} rx={8} fill={PAPER_WHITE} /><Text x={36} y={88} fontFamily={HAND_FONT} fontSize={Math.min(hand, 82)} fill={INK}>{words.line}</Text></G>
        ) : null}
        {mark(first ? M + 160 : M + W - 150, M + size.h - 170, 1.1)}
        {foot(M + size.h + 50)}
      </Svg>
    );
  }
  const ph = first ? Math.round(W / shape(first)) : 0, few = photos.slice(1, 4), rowY = M + ph + GAP, cell = (W - GAP * (few.length - 1)) / Math.max(1, few.length), top = M + ph + (few.length ? GAP + ROW : 0);
  const room = W - 290, big = fitName(lead1, room, words.figure ? 190 : 150), tail = words.tail ? { lines: [words.tail], size: Math.floor(Math.min(100, (room * 100) / textWidth(words.tail, 'big', 100))) } : null, hand = words.line ? fitHand(words.line, room, 92) : 0;
  const y1 = top + 34 + big.size * 0.8, y2 = y1 + (big.lines.length - 1) * big.size + (tail ? tail.size * 1.18 : 0), y3 = y2 + (tail ? (tail.lines.length - 1) * tail.size : 0) + 30 + hand * 0.72;
  return (
    <Svg ref={drawing} width={width} height={(width * H) / CARD_W} viewBox={`0 0 ${CARD_W} ${H}`}>
      <Rect x={0} y={0} width={CARD_W} height={H} fill={PAPER_WHITE} />
      {first ? pic(first, `${uid}-p0`, M, M, W, ph) : null}
      {few.map((p, i) => pic(p, `${uid}-p${i + 1}`, M + i * (cell + GAP), rowY, cell, ROW))}
      {big.lines.map((l, i) => <Text key={i} x={M + 8} y={y1 + i * big.size} fontFamily={BIG_FONT} fontSize={big.size} fill={INK}>{l}</Text>)}
      {tail?.lines.map((l, i) => <Text key={i} x={M + 12} y={y2 + i * tail.size} fontFamily={BIG_FONT} fontSize={tail.size} fill={INK}>{l}</Text>)}
      {words.line ? <Text x={M + 12} y={y3} fontFamily={HAND_FONT} fontSize={hand} fill="#A92C10">{words.line}</Text> : null}
      {mark(CARD_W - M - 130, top + wordsH(!!words.line) / 2 - 5, 1.18)}
      {map ? plan(`${uid}-plan`, M, top + wordsH(!!words.line)) : null}
      {map ? foot(top + wordsH(!!words.line) + size.h + 50) : foot(H - 24)}
    </Svg>
  );
}
