import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactNode, useState } from 'react';
import { Alert, Linking, Platform, Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LIVE_URL } from '../config/links';
import { LonLat, haversine } from '../core/geo';
import { LiveKind, LiveMember, LiveSession, aboutMinutes, appleMapsUrl, clock, goTo, inviteText, leftLabel, memberLine, sharingWith } from '../core/live';
import { googleMapsUrl } from '../core/router';
import { MarkerId, isMarker } from '../core/vehicleMarkers';
import { admit, block, confirmAdult, liveProblem, liveState, newInvite, newWebInvite, stopAll, useLive } from '../services/live';
import { useLiveKeeper, useNow } from '../services/liveUi';
import { mapState } from '../state/mapState';
import { toast } from '../state/store';
import { cardShadow, fmtKm, fmtShort, radius, useTheme } from '../theme';
import { MARKER_ART } from './MapPeople';
import { Sheet } from './PinButton';
import { tabBarTop, TAB_BAR } from './tabBar';
import { Button, Row, T } from './ui';

export const KIND_ICON: Record<LiveKind, keyof typeof Ionicons.glyphMap> = { share: 'navigate', meet: 'people', convoy: 'car-sport' };
export const sessionTitle = (s: LiveSession) => {
  const host = s.members.find((m) => m.host), other = s.members.find((m) => !m.me);
  if (s.title) return s.title;
  if (s.kind === 'share') return s.host ? 'Your shared journey' : `${host?.name ?? 'Someone'}’s journey`;
  return s.kind === 'meet' ? (other ? `Meeting ${other.name}` : 'Meet up') : 'Convoy';
};
export const said = (e: any) => Alert.alert('That didn’t work', liveProblem(e));

/** The round coloured marker, as on the map. */
export function MarkerBadge({ marker, color, size = 44 }: { marker: string; color: string; size?: number }) {
  const id: MarkerId = isMarker(marker) ? marker : 'dot';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 2.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
      {id === 'dot' ? null : <Image source={MARKER_ART[id]} style={{ width: size * 0.68, height: size * 0.68 }} contentFit="contain" />}
    </View>
  );
}

/**
 * Always in view while anything is shared: who can see you, until when, and Stop. One tap stops at
 * once, on the move or not. (It sits on top of the tab bar on every main screen.)
 */
export function LiveStrip() {
  useLiveKeeper();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const s = useLive();
  if (!s.sessions.length && !s.stopping) return null;
  const mine = s.sessions.filter((x) => x.members.some((m) => m.me && m.sharing));
  const on = mine.length > 0;
  const until = on ? Math.max(...mine.map((x) => Math.min(x.endsAt, x.members.find((m) => m.me)!.until ?? x.endsAt))) : 0;
  const first = s.sessions[0];
  const title = on ? `Sharing with ${sharingWith(mine)}` : first ? sessionTitle(first) : 'Stopped sharing';
  const sub = !on && !first ? 'Telling the server as soon as there’s reception'
    : on && s.hidden ? 'Hidden near a private place'
    : s.offline ? 'No reception · they see your last spot'
    : on ? `${mine.some((x) => x.untilFinish) ? 'Until you finish' : leftLabel(until, now)}${s.mode === 'preview' ? ' · preview' : ''}`
    : `You’re not sharing · ${leftLabel(first!.endsAt, now)}`;
  return (
    <View style={[{ position: 'absolute', left: TAB_BAR.side, right: TAB_BAR.side, bottom: tabBarTop(insets.bottom) + 8, height: 54, borderRadius: 27, backgroundColor: on ? t.header : t.card, borderWidth: on ? 0 : 1, borderColor: t.border, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, gap: 10 }, cardShadow(t)]}>
      <Pressable onPress={() => router.push(s.sessions.length === 1 ? { pathname: '/live/[id]', params: { id: first!.id } } : '/live')} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}. Open`} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? (s.hidden || s.offline ? t.muted : '#4ADE80') : t.border }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T numberOfLines={1} style={{ fontWeight: '800', fontSize: 15 }} color={on ? t.headerText : t.text}>{title}</T>
          <T numberOfLines={1} style={{ fontSize: 12.5 }} color={on ? t.headerMuted : t.muted}>{sub}</T>
        </View>
      </Pressable>
      {on ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Stop sharing" onPress={() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); stopAll().then(() => toast('Stopped. Nobody can see where you are.', 'eye-off'), () => {}); }}
          style={({ pressed }) => [{ height: 42, paddingHorizontal: 18, borderRadius: 21, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]}>
          <T color={t.ctaText} style={{ fontWeight: '800', fontSize: 15 }}>Stop</T>
        </Pressable>
      ) : null}
    </View>
  );
}

export function PreviewNote() {
  const t = useTheme();
  if (useLive().mode !== 'preview') return null;
  return (
    <Row gap={10} style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 12, alignItems: 'flex-start' }}>
      <Ionicons name="flask-outline" size={18} color={t.primary} style={{ marginTop: 1 }} />
      <T variant="small" style={{ flex: 1 }} color={t.text}>Preview: the other people are made up and nothing leaves this phone. Sharing with real people isn’t switched on yet.</T>
    </Row>
  );
}

export const inviteUrl = (code: string) => `${LIVE_URL}#code=${code}`;
export async function sendInvite(s: LiveSession, code: string | undefined) {
  if (liveState().mode === 'preview') {
    Alert.alert('Preview', 'This is where you’d choose who to send the private link to, in Messages or any other app. In the preview, made-up people join instead.');
    return;
  }
  try {
    const c = code ?? (await newInvite(s.id));
    await Share.share({ message: inviteText(s.kind, inviteUrl(c), Math.min(s.endsAt, Date.now() + 4 * 3600_000), s.meeting?.name) });
  } catch (e) { said(e); }
}

/** For someone without the app: a link that opens once, and a number to tell them another way. */
export async function sendWebInvite(s: LiveSession) {
  try {
    const { code, pin } = await newWebInvite(s.id);
    Alert.alert(`Their number is ${pin}`, 'Tell them this number yourself, not in the same message as the link. The link opens once, on one phone, and shows only this journey.', [
      { text: 'Send the link', onPress: () => { Share.share({ message: `Follow my drive on a private map. It opens once, until ${clock(s.endsAt)}. Ask me for the 6-digit number:\n${LIVE_URL}#view=${code}` }).catch(() => {}); } },
    ]);
  } catch (e) { said(e); }
}

export function PersonRow({ s, m, now, onPress }: { s: LiveSession; m: LiveMember; now: number; onPress?: () => void }) {
  const t = useTheme();
  const l = memberLine(m, now);
  const left = s.meeting && m.pos && l.fresh !== 'old' ? haversine([m.pos.lon, m.pos.lat], [s.meeting.lon, s.meeting.lat]) : null;
  const line = [l.state, l.when, l.rough ? 'rough' : null].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${m.me ? 'You' : m.name}. ${line}`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }, pressed && { opacity: 0.6 }]}>
      <View style={{ opacity: l.fresh === 'old' || (!m.pos && m.status === 'in') ? 0.5 : 1 }}><MarkerBadge marker={m.marker} color={m.color} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T style={{ fontWeight: '800' }} numberOfLines={1}>{m.me ? `${m.name} (you)` : m.name}{m.host && s.kind === 'convoy' ? ' · host' : ''}</T>
        <T variant="small" numberOfLines={2}>{line}{left != null && left > 150 ? `\n${fmtKm(left)} to go, very roughly ${aboutMinutes(left)} min` : ''}</T>
      </View>
      {m.status === 'asked' && s.host ? (
        <Row gap={6}>
          <Button title="No" kind="secondary" size="sm" onPress={() => admit(s.id, m.id, false).catch(said)} />
          <Button title="Let in" size="sm" onPress={() => admit(s.id, m.id, true).catch(said)} />
        </Row>
      ) : onPress ? <Ionicons name="chevron-forward" size={18} color={t.muted} /> : null}
    </Pressable>
  );
}

/** Someone on the map: how sure and how old, and "Take me to them" (only when it is safe to say). */
export function PersonSheet({ s, m, here, onClose, onMap }: { s: LiveSession | null; m: LiveMember | null; here?: LonLat | null; onClose: () => void; onMap?: (p: LonLat) => void }) {
  const t = useTheme();
  const now = useNow(5000);
  const [more, setMore] = useState(false);
  if (!s || !m) return null;
  const l = memberLine(m, now), g = goTo(m, s, now), first = m.name.split(' ')[0];
  const at: LonLat | null = m.pos ? [m.pos.lon, m.pos.lat] : null, me = here ?? mapState.userPos;
  const open = (url: string) => { onClose(); Linking.openURL(url).catch(() => Alert.alert('Maps', 'Couldn’t open the maps app.')); };
  const leave = (reason?: string) => Alert.alert(`Block ${first}?`, 'You both disappear from each other’s sharing now, and invitations between you stop working. They aren’t told why.', [
    { text: 'Cancel', style: 'cancel' }, { text: reason ? 'Report and block' : 'Block', style: 'destructive', onPress: () => { onClose(); block(m.id, reason).then(() => toast(`${first} is blocked`, 'shield-checkmark'), said); } },
  ]);
  return (
    <Sheet visible onClose={onClose} title={m.name} subtitle={[l.state, l.when].filter(Boolean).join(' · ')}>
      <View style={{ paddingHorizontal: 20, gap: 14, paddingBottom: 6 }}>
        <Row gap={14}>
          <MarkerBadge marker={m.marker} color={m.color} size={56} />
          <T variant="small" style={{ flex: 1 }}>
            {m.pos ? `${m.pos.acc != null ? `Accurate to about ${fmtShort(Math.max(5, m.pos.acc))}. ` : ''}${at && me ? `${fmtKm(haversine(me, at))} from you in a straight line.` : ''}${l.fresh === 'old' ? ' No news since then: they may have no reception, or have moved.' : ''}`
              : m.status === 'arrived' && s.meeting ? `Parked at ${s.meeting.name ?? 'the meeting place'}.` : 'No location to show.'}
          </T>
        </Row>
        {g.ok ? (
          <View style={{ gap: 10 }}>
            <Row gap={12} style={{ backgroundColor: t.card, borderRadius: radius.md, padding: 14, borderWidth: 1, borderColor: t.border, alignItems: 'flex-start' }}>
              <Ionicons name={g.warn ? 'warning-outline' : 'checkmark-circle'} size={22} color={g.warn ? t.accentText : t.primary} />
              <View style={{ flex: 1, gap: 3 }}>
                <T style={{ fontWeight: '800' }}>{g.from === 'access' ? `${first} confirmed this spot` : g.from === 'meeting' ? g.pin.name ?? 'The meeting place' : 'Unconfirmed spot'}</T>
                {g.pin.note ? <T>“{g.pin.note}”</T> : null}
                {g.warn ? <T variant="small">{g.warn}</T> : null}
              </View>
            </Row>
            <Button title={`Take me to ${first}`} icon="navigate" kind="cta" size="lg" onPress={() => open(googleMapsUrl([g.pin.lon, g.pin.lat], { navigate: true }))} />
            {Platform.OS === 'ios' ? <Button title="Open in Apple Maps" icon="map-outline" kind="secondary" onPress={() => open(appleMapsUrl(g.pin))} /> : null}
          </View>
        ) : (
          <Row gap={10} style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 14, alignItems: 'flex-start' }}>
            <Ionicons name="information-circle-outline" size={20} color={t.primary} />
            <T style={{ flex: 1 }}>{g.why}</T>
          </Row>
        )}
        {onMap && at ? <Button title="Show on the map" icon="locate" kind="secondary" onPress={() => { onClose(); onMap(at); }} /> : null}
        {more ? (
          <Row gap={8}>
            {s.host && s.kind !== 'meet' ? <Button title="Remove" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => { onClose(); admit(s.id, m.id, false).catch(said); }} /> : null}
            <Button title="Block" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => leave()} />
            <Button title="Report" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => leave('unwanted')} />
          </Row>
        ) : <Pressable onPress={() => setMore(true)} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center', padding: 6 }}><T variant="small" style={{ fontWeight: '700' }}>Remove, block or report</T></Pressable>}
      </View>
    </Sheet>
  );
}

/** While driving, these screens step aside: Stop stays within reach. */
export function EyesOnRoad({ children }: { children?: ReactNode }) {
  const t = useTheme();
  const s = useLive();
  const on = s.sessions.some((x) => x.members.some((m) => m.me && m.sharing));
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 }}>
      <Ionicons name="car-sport" size={52} color={t.primary} />
      <T variant="h2" center>Eyes on the road</T>
      <T center>This is for passengers, or once you’re parked.{on ? ' Your sharing carries on by itself.' : ''}</T>
      {on ? <Button title="Stop sharing" kind="cta" size="xl" icon="eye-off" onPress={() => { stopAll().catch(() => {}); }} /> : null}
      <Button title="Back to the map" kind="secondary" size="lg" onPress={() => router.navigate('/')} />
      {children}
    </View>
  );
}

/** Asked once, before the first use. Younger accounts keep the no-live-sharing rule. */
export function AdultGate() {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, padding: 24, gap: 16, justifyContent: 'center' }}>
      <Ionicons name="shield-checkmark" size={52} color={t.primary} style={{ alignSelf: 'center' }} />
      <T variant="display" center>You’re in control</T>
      <T center>Only people you invite can see you, only while it’s on. It ends by itself, Stop works at once, and old locations aren’t kept.</T>
      <T variant="small" center>For now, live sharing is for people 18 or over. It isn’t an emergency service.</T>
      <Button title="I’m 18 or over" kind="cta" size="lg" loading={busy} disabled={busy} onPress={() => { setBusy(true); confirmAdult().catch(said).finally(() => setBusy(false)); }} />
      <Button title="Not for me" kind="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </View>
  );
}
