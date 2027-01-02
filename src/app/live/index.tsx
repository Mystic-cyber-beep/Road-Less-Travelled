import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { EyesOnRoad, HomeGate, KIND_ICON, MarkerBadge, PreviewNote, TesterGate, sessionTitle, useNeedsTester } from '../../components/LiveParts';
import { Button, Card, Input, Row, Section, T } from '../../components/ui';
import { LIVE_PILOT, SHOW } from '../../config/release';
import { LiveKind, cleanCode, leftLabel } from '../../core/live';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { checkLive, refreshLiveSessions, useLive } from '../../services/live';
import { useLook } from '../../services/mapLook';
import { useNow } from '../../services/liveUi';
import { trace } from '../../services/trace';
import { BIG_FONT, radius, useTheme } from '../../theme';

const CHOICES: { kind: LiveKind; title: string; sub: string }[] = [
  { kind: 'share', title: 'Share my journey', sub: 'One person follows your drive until you finish' },
  { kind: 'meet', title: 'Meet up', sub: 'Pick a spot, or ask for a pick-up' },
  { kind: 'convoy', title: 'Convoy', sub: 'Travel together with everyone on one map' },
];

export default function Live() {
  const t = useTheme();
  const now = useNow();
  const locked = useDriverLocked();
  const s = useLive();
  const [code, setCode] = useState<string | null>(null);
  const walker = useLook().walk;
  const outside = useNeedsTester(), [moving, setMoving] = useState(false);
  useEffect(() => { checkLive().then(() => refreshLiveSessions()).catch(() => {}); }, []);
  if (locked) return <EyesOnRoad />;
  if (outside) return <TesterGate />;
  if (moving) return <HomeGate onNot={() => setMoving(false)} onDone={() => setMoving(false)} />;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }} keyboardShouldPersistTaps="handled">
      <PreviewNote />
      {s.sessions.length ? (
        <Section title="Now" style={{ marginTop: 4 }}>
          <View style={{ gap: 10 }}>
            {s.sessions.map((x) => (
              <Card key={x.id} label={`Open ${sessionTitle(x)}. ${leftLabel(x.endsAt, now)}, ${x.members.some((m) => m.me && m.sharing) ? 'you’re sharing' : 'you’re not sharing'}`} onPress={() => router.push({ pathname: '/live/[id]', params: { id: x.id } })}>
                <Row gap={12}>
                  <Ionicons name={KIND_ICON[x.kind]} size={24} color={t.primary} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '800' }} numberOfLines={1}>{sessionTitle(x)}</T>
                    <T variant="small">{leftLabel(x.endsAt, now)} · {x.members.some((m) => m.me && m.sharing) ? 'you’re sharing' : 'you’re not sharing'}</T>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={t.muted} />
                </Row>
              </Card>
            ))}
          </View>
        </Section>
      ) : null}
      {SHOW.come ? (
        <Pressable onPress={() => router.push('/live/come')} accessibilityRole="button" accessibilityLabel="Come and get me. They see you standing at your spot, and come right to you"
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, minHeight: 116, borderRadius: radius.lg, backgroundColor: t.cta }, pressed && { opacity: 0.85 }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <T style={{ fontFamily: BIG_FONT, fontSize: 26, lineHeight: 32 }} color={t.ctaText}>Come and get me</T>
            <T variant="small" color={t.ctaText}>They see you standing at your spot, and come right to you</T>
          </View>
          <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: '#FBF9F3', alignItems: 'center', justifyContent: 'center' }}><MarkerBadge marker={walker === 'dot' ? 'walkhat' : walker} color={t.cta} size={54} who={false} /></View>
        </Pressable>
      ) : null}
      {CHOICES.map((c) => (
        <Pressable key={c.kind} onPressIn={() => trace('press-in', { title: c.title })} onPress={() => { trace('press', { title: c.title }); router.push({ pathname: '/live/new', params: { kind: c.kind } }); }} accessibilityRole="button" accessibilityLabel={`${c.title}. ${c.sub}`}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, borderRadius: radius.lg, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }, pressed && { opacity: 0.85 }]}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={KIND_ICON[c.kind]} size={25} color={t.headerText} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 20 }}>{c.title}</T>
            <T variant="small">{c.sub}</T>
          </View>
          <Ionicons name="chevron-forward" size={20} color={t.muted} />
        </Pressable>
      ))}
      {code == null ? <Button title="I have an invitation code" icon="key-outline" kind="ghost" onPress={() => setCode('')} /> : (
        <Card style={{ gap: 12 }}>
          <Input label="Invitation code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="ABCD EFGH JKLM NPQR" />
          <Button title="Open invitation" disabled={!cleanCode(code)} onPress={() => router.push({ pathname: '/live/join', params: { code: cleanCode(code)! } })} />
        </Card>
      )}
      {LIVE_PILOT && s.home ? <Button title="Change where home is" icon="home-outline" kind="ghost" onPress={() => setMoving(true)} /> : null}
      <Row gap={10} style={{ alignItems: 'flex-start', paddingHorizontal: 4, marginTop: 4 }}>
        <Ionicons name="lock-closed-outline" size={17} color={t.muted} style={{ marginTop: 2 }} />
        <T variant="small" style={{ flex: 1 }}>{LIVE_PILOT ? 'Off until you start it, and it ends by itself. Only people you invite see you, and only where you are now, never near home.' : 'Off until you start it, and it always ends by itself. Only people you invite can see you, only where you are now, never your history or your home.'} It isn’t an emergency service.</T>
      </Row>
    </ScrollView>
  );
}
