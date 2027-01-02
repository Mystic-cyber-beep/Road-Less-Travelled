import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { between } from '../core/followLine';
import { LonLat, haversine } from '../core/geo';
import type { TurnKind } from '../core/sharedDrive';
import { useDriverLocked } from '../hooks/useDriverLocked';
import { FollowNow, isNear, stopFollowing, useFollowDrive } from '../services/followDrive';
import { openDirections } from '../services/navigation';
import { screenOn } from '../services/screenOn';
import { fmtKm, fmtShort, useTheme } from '../theme';
import { Button, T } from './ui';

const ARROW: Record<TurnKind, { icon: 'arrow-up' | 'return-up-back' | 'return-up-forward' | 'return-down-back' | 'return-down-forward'; word: string }> = {
  start: { icon: 'arrow-up', word: 'Start on' }, left: { icon: 'return-up-back', word: 'Left onto' }, right: { icon: 'return-up-forward', word: 'Right onto' }, 'sharp-left': { icon: 'return-down-back', word: 'Hard left onto' }, 'sharp-right': { icon: 'return-down-forward', word: 'Hard right onto' },
};
/** "400 m", "1.2 km": as somebody glancing can use it. */
const about = (m: number) => (m < 950 ? fmtShort(Math.max(50, Math.round(m / 50) * 50)) : fmtKm(Math.round(m / 100) * 100));
export interface Says { icon: React.ComponentProps<typeof Ionicons>['name']; big: string; small: string; /** the same in the one low line */ low?: string; /** the big words, where that line is too short for them */ brief?: string; quiet?: boolean }
/** The one thing worth saying now. Pure, so the words can be tested without a phone. */
export function saysOf(f: Pick<FollowNow, 'view' | 'way' | 'problem' | 'here' | 'is'>): Says {
  const v = f.view, left = `${about(v.left)} to go`, b = v.back;
  if (f.problem) return { icon: 'location-outline', big: 'No position', small: f.problem };
  if (v.phase === 'done') return { icon: 'checkmark-circle', big: 'That’s the whole drive', small: fmtKm(f.way.total) };
  if (v.phase === 'on') return v.turn ? { icon: ARROW[v.turn.turn].icon, big: `${ARROW[v.turn.turn].word} ${v.turn.road}`, small: v.turn.in < 60 ? 'Now' : `In ${about(v.turn.in)}`, low: about(v.turn.in) } : { icon: 'arrow-up', big: 'Follow the golden line', brief: 'Follow the gold', small: left };
  if (!b) return { icon: 'locate-outline', big: 'Finding where you are', small: left };
  if (b.round) return { icon: 'refresh', big: 'The drive goes the other way', small: left, quiet: true };
  const where = `${about(b.away)} ${b.word} of you`;
  if (v.phase === 'off') return { icon: 'git-merge-outline', big: 'Off the line', small: `It’s ${where}`, low: `${about(b.away)} ${b.word}`, quiet: true };
  if (v.phase === 'gap') return { icon: 'git-merge-outline', big: 'A piece is left out here', small: `The drive goes on ${where}`, low: `${about(b.away)} ${b.word}` };
  return { icon: 'flag-outline', big: f.is.along > 100 ? 'Join the drive' : 'To the start', small: where, low: `${about(b.away)} ${b.word}` };
}

const CLOSE = 600; // metres
/** Over the main map while a drive is followed: large, one thing at a time, and nothing to press while the car moves. */
export function FollowBar({ top, onStart }: { top: number; /** one has just begun: show them it, or where they are on it */ onStart: (see: LonLat[] | null) => void }) {
  const f = useFollowDrive(), t = useTheme(), locked = useDriverLocked() || !!f?.moving, began = useRef<unknown>(null), id = f?.way ?? null;
  useEffect(() => {
    if (!f || began.current === f.way) return;
    began.current = f.way;
    const b = f.view.back, near = f.here && b && b.away < 1500;
    // far away: all of it, and where they are when that isn't a long way off
    onStart(near ? null : [...between(f.way, 0, f.way.total).flat(), ...(f.here && b && b.away < 60_000 ? [f.here] : [])]);
  }, [id]);
  // on it for the first time, perhaps after a maps app brought them there: the map goes with them from here
  const there = f?.view.phase === 'on', met = useRef<unknown>(null);
  useEffect(() => { if (there && met.current !== id) { met.current = id; onStart(null); } }, [there, id]);
  // the screen stays on only while the map is in front and a drive is being followed
  const on = !!f && f.view.phase !== 'done';
  useFocusEffect(useCallback(() => (on ? screenOn(8 * 3_600_000) : undefined), [on]));
  if (!f) return null;
  const s = saysOf(f), v = f.view, go = () => { const at = v.back!.at, more = f.is.phase === 'to' && f.here && haversine(f.here, at) > 400 ? 'The start of the drive' : 'The line'; openDirections(at, { names: [more], person: true /* nothing else to do there: the drive goes on */ }); };
  // on the move it is one low line, so that the road ahead stays in sight, until a turn is close
  const low = locked && !(v.turn && v.turn.in <= CLOSE);
  return (
    <View testID="follow-bar" pointerEvents="box-none" style={{ position: 'absolute', top, left: 12, right: 12, gap: 8 }}>
      <View style={{ backgroundColor: t.card, borderRadius: 20, paddingVertical: low ? 8 : 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: low ? 10 : 12 }}>
        <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${s.big}. ${s.small}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: low ? 10 : 12 }}>
        <Ionicons name={s.icon} size={low ? 26 : v.turn ? 46 : 32} color={s.quiet ? t.muted : t.primary} />
        {low ? <><T cap={1.3} numberOfLines={1} style={{ flex: 1, fontSize: 19, lineHeight: 25, fontWeight: '800' }}>{v.turn ? v.turn.road : s.brief ?? s.big}</T><T cap={1.3} numberOfLines={1} style={{ fontSize: 19, lineHeight: 25, fontWeight: '800', flexShrink: 0 }} color={s.quiet ? t.muted : t.primary}>{s.low ?? s.small}</T></> : <View style={{ flex: 1 }}>
          <T cap={1.3} numberOfLines={2} style={{ fontSize: s.quiet ? 20 : 24, lineHeight: s.quiet ? 25 : 29, fontWeight: '800' }}>{s.big}</T>
          <T cap={1.3} style={{ fontSize: v.turn ? 24 : 18, lineHeight: v.turn ? 30 : 24, fontWeight: v.turn ? '800' : '600' }} color={v.turn ? t.primary : t.text}>{s.small}</T>
        </View>}
        </View>
        {locked ? null : <Pressable testID="follow-stop" onPress={stopFollowing} accessibilityRole="button" accessibilityLabel="Stop following this drive" style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt }}><Ionicons name="close" size={24} color={t.text} /></Pressable>}
      </View>
      {!locked && v.back && v.phase !== 'on' && !v.back.round && !isNear(f) ? <Button testID="follow-there" title={v.phase === 'to' ? (f.is.along > 100 ? 'Take me to it' : 'Take me to the start') : 'Take me back to it'} icon="navigate" kind="cta" onPress={go} /> : null}
    </View>
  );
}
