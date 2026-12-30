import { Stack, router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Image, ScrollView, View, useWindowDimensions } from 'react-native';
import { StatusTag } from '../components/brand';
import { Button, Card, Chip, Row, T } from '../components/ui';
import * as S from '../core/spotlight';
import { setActor, useCommunity } from '../services/communityTest';
import { moderatorView, removeSelection, selectForWeek, useSpotlight, useSpotlightState } from '../services/spotlight';
import { toast } from '../state/store';
import { useTheme } from '../theme';

/**
 * Photo of the week: moderator tools (TEST MODE, on this phone only). Open with
 * roadlesstravelled://spotlight-admin. Pick an approved post whose author asked for it and
 * confirmed the rights, for everyone's Home this week or for its region; take a pick down; preview
 * what the Home hero shows for each region. Which photos are offered, and in what order, is the one
 * rule WHO_PICKS in core/spotlight.ts. Nothing is published.
 */
export default function SpotlightAdmin() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { s: community, actor } = useCommunity();
  const st = useSpotlightState();
  const [region, setRegion] = useState<string | null>(null);
  const { spotlight } = useSpotlight(region);
  const [view, setView] = useState<Awaited<ReturnType<typeof moderatorView>> | null>(null);
  useEffect(() => { moderatorView().then(setView).catch(() => {}); }, [community, st]);
  const mod = actor === 'moderator';
  const week = S.weekKey();
  const run = (f: () => Promise<void>, ok: string) => f().then(() => toast(ok)).catch((e) => Alert.alert('Not done', e.message));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }}>
      <Stack.Screen options={{ title: 'Photo of the week (test)' }} />
      <Card style={{ gap: 6, backgroundColor: t.paper }}>
        <Row gap={8}><StatusTag kind="test" label="Test mode" /><T style={{ fontWeight: '800', flex: 1 }}>Photo of the week · {week}</T></Row>
        <T variant="small">Moderator tools for the test community on this phone. Only approved posts whose author asked to be considered and confirmed the photo’s rights can be picked. Withdrawn, rejected, reported or unconsented posts never show. Picks end with the week; without one, a reviewed editorial photo rotates.</T>
        {!mod ? <Button title="Act as the test moderator" icon="shield-checkmark-outline" size="sm" onPress={() => setActor('moderator')} /> : null}
      </Card>

      <Card style={{ gap: 8 }}>
        <T variant="eyebrow">Home hero preview</T>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <Chip label="Everyone" selected={!region} onPress={() => setRegion(null)} />
          {S.SPOTLIGHT_REGIONS.filter((r) => !r.id.startsWith('vic-')).map((r) => <Chip key={r.id} label={r.name} selected={region === r.id} onPress={() => setRegion(r.id)} />)}
        </Row>
        {spotlight ? (
          <View style={{ gap: 6 }}>
            <Image source={spotlight.asset != null ? spotlight.asset : { uri: spotlight.uri }} style={{ width: width - 64, height: (width - 64) * 0.62, borderRadius: 12, backgroundColor: t.cardAlt }} resizeMode="cover" accessibilityLabel={`Photo of ${spotlight.place.name}`} />
            <T style={{ fontWeight: '800' }}>{spotlight.place.name}</T>
            <T variant="small" color={t.muted}>{spotlight.regionLabel} · {spotlight.kind === 'member' ? 'Member photo' : 'Editorial photo'} · until {new Date(spotlight.expiresAt - 1).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}</T>
            <T variant="small" color={t.muted}>{spotlight.credit}</T>
          </View>
        ) : <T variant="small" color={t.muted}>No photo for this choice yet.</T>}
      </Card>

      <Card style={{ gap: 8 }}>
        <T variant="eyebrow">This week’s picks</T>
        {view?.selections.filter((x) => x.weekKey === week).length ? view.selections.filter((x) => x.weekKey === week).map((x) => {
          const p = community.posts.find((y) => y.id === x.postId);
          return (
            <Row key={`${x.scope}:${x.postId}`} gap={8}>
              <T style={{ flex: 1 }}>{scopeLabel(x.scope)}: {p ? `${p.place.name} by ${p.authorName}` : 'a withdrawn post (not shown)'}</T>
              <Button title="Remove" icon="close" size="sm" kind="secondary" disabled={!mod} onPress={() => run(() => removeSelection(week, x.scope, 'Removed by the moderator'), 'Removed: the editorial photo shows instead')} />
            </Row>
          );
        }) : <T variant="small" color={t.muted}>None: the editorial photo rotates.</T>}
      </Card>

      <Card style={{ gap: 10 }}>
        <T variant="eyebrow">{S.WHO_PICKS === 'we-pick-from-loved' && !view?.eligible.some((p) => p.loved) ? 'Pick from these (none loved yet)' : RULE[S.WHO_PICKS]}</T>
        {view?.eligible.length ? view.eligible.map((p) => {
          const r = S.postRegion(p);
          return (
            <View key={p.id} style={{ gap: 6, borderBottomWidth: 1, borderColor: t.border, paddingBottom: 8 }}>
              <T style={{ fontWeight: '800' }}>{p.place.name}</T>
              <T variant="small" color={t.muted}>{p.authorName} · {r?.name ?? 'No region'}{p.loved ? ` · loved by ${p.loved}` : ''} · “{p.caption.slice(0, 80)}”</T>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                <Button title="This week: everyone" icon="star-outline" size="sm" disabled={!mod} onPress={() => run(() => selectForWeek(p.id, 'global'), 'On everyone’s Home until Sunday')} />
                {r ? <Button title={`Only ${r.name}`} icon="map-outline" size="sm" kind="secondary" disabled={!mod} onPress={() => run(() => selectForWeek(p.id, r.id), `Photo of the week for ${r.name}`)} /> : null}
              </Row>
            </View>
          );
        }) : <T variant="small" color={t.muted}>No eligible posts. Post a photo as a test explorer with “Happy for this to be Photo of the week” on, then approve it in the Feed as the moderator.</T>}
      </Card>

      {view?.others.length ? (
        <Card style={{ gap: 6 }}>
          <T variant="eyebrow">Not eligible</T>
          {view.others.slice(0, 20).map(({ post, why }) => <T key={post.id} variant="small">{post.place.name} ({post.authorName}): {why.join('; ')}</T>)}
        </Card>
      ) : null}

      <Button title="Open the feed" icon="newspaper-outline" kind="secondary" onPress={() => router.dismissTo('/feed' as any)} />
    </ScrollView>
  );
}

const RULE: Record<S.WhoPicks, string> = { 'we-pick': 'Pick from these', 'we-pick-from-loved': 'Pick from the most loved', 'most-loved': 'The most loved takes the week' };
const scopeLabel = (sc: S.Scope) => sc === 'global' ? 'Everyone' : sc.startsWith('country:') ? S.COUNTRIES[sc.slice(8)] ?? sc : S.SPOTLIGHT_REGIONS.find((r) => r.id === sc)?.name ?? sc;
