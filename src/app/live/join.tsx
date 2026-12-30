import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { AdultGate, EyesOnRoad, KIND_ICON, TesterGate, said, useNeedsTester } from '../../components/LiveParts';
import { Button, Card, Empty, T } from '../../components/ui';
import { LIVE_TEST } from '../../config/liveTest';
import { LiveKind, clock } from '../../core/live';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { Peek, checkLive, joinInvite, liveProblem, peekInvite, useLive } from '../../services/live';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

const WORDS: Record<LiveKind, { is: (n: string) => string; then: string; go: string }> = {
  share: { is: (n) => `${n} wants to show you their drive`, then: 'You’ll see where they are until they stop. You share nothing.', go: 'See where they are' },
  meet: { is: (n) => `${n} would like to meet up`, then: 'Opening it shares nothing. You choose on the next screen whether to show where you are.', go: 'Open the meet up' },
  convoy: { is: (n) => `${n} invited you to a convoy`, then: 'They’ll let you in. After that, you choose whether to show where you are.', go: 'Ask to join' },
};

export default function JoinLive() {
  const t = useTheme();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const locked = useDriverLocked();
  const adult = useLive().adult;
  const outside = useNeedsTester(), family = useApp((s) => s.cloud.signedIn);
  const signedIn = LIVE_TEST ? !outside : family;
  const [p, setP] = useState<Peek | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { checkLive(true).catch(() => {}).finally(() => setReady(true)); }, [signedIn]);
  useEffect(() => {
    if (!ready || !adult || !signedIn || locked) return;
    setWrong(null);
    peekInvite(code ?? '').then(setP, (e) => setWrong(liveProblem(e)));
  }, [ready, adult, signedIn, code, locked]);
  if (locked) return <EyesOnRoad />;
  if (outside) return <TesterGate />;
  if (!signedIn) return <Empty icon="person-circle-outline" title="Sign in to open this" text="Private invitations are tied to your account, so nobody else can use them." action={<Button title="Sign in" onPress={() => router.push('/account')} />} />;
  if (ready && !adult) return <AdultGate />;
  if (wrong) return <Empty icon="link-outline" title="This invitation can’t be opened" text={wrong} action={<Button title="OK" kind="secondary" onPress={() => router.replace('/live')} />} />;
  if (!p) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: t.bg }}><ActivityIndicator color={t.primary} /></View>;
  const w = p.pickup ? {
    ...WORDS.meet, is: (n: string) => (p.pickup === 'host_rides' ? `${n} is asking for a pick-up` : `${n} can pick you up`), go: 'See where',
  } : WORDS[p.kind];
  const join = async () => {
    setBusy(true);
    try { const id = await joinInvite(code ?? ''); router.replace({ pathname: '/live/[id]', params: { id } }); }
    catch (e) { said(e); } finally { setBusy(false); }
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 20, gap: 18, alignItems: 'stretch' }}>
      <View style={{ alignSelf: 'center', marginTop: 24, width: 88, height: 88, borderRadius: 44, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={KIND_ICON[p.kind]} size={40} color={t.headerText} /></View>
      <T variant="display" center>{w.is(p.from)}</T>
      {p.title ? <T center style={{ fontWeight: '700' }}>{p.title}</T> : null}
      <Card style={{ gap: 6 }}>
        <T>{w.then}</T>
        <T variant="small">Ends by {clock(p.endsAt)}. You can leave, or block them, at any time.</T>
      </Card>
      <Button title={w.go} kind="cta" size="lg" loading={busy} disabled={busy} onPress={join} />
      <Button title="Not now" kind="ghost" onPress={() => router.dismissTo('/')} />
    </ScrollView>
  );
}
