import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { FooterShield, StatusShield, useLightStatusBar } from '../components/brand';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Patch, Topo } from '../components/art';
import { Button, Card, Row, T } from '../components/ui';
import { MANAGE_URL } from '../config/billing';
import { LEGAL } from '../config/legal';
import { STORE } from '../config/release';
import { Plan, PlanId, statusLine, termsLine, yearlySaving } from '../core/entitlement';
import { practice } from '../services/billing/practice';
import {
  FREE_FEATURES, PLANNED_FEATURES, WANDERER_FEATURES, buyWanderer, plans as loadPlans, provider, restoreWanderer, setWandererPreview, storeName, useEntitlement, useWanderer,
} from '../services/wanderer';
import { toast, useApp } from '../state/store';
import { usePanelTheme } from '../components/nightPanels';
import { radius } from '../theme';

/** What Wanderer adds next to what stays free, and buying, restoring and managing it. */
export default function WandererScreen() {
  const t = usePanelTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const on = useWanderer();
  const selling = provider() !== 'none';
  const page = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useLightStatusBar();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
    <ScrollView ref={page} style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
      <View style={{ backgroundColor: t.header, paddingTop: insets.top + 12, paddingBottom: 26, paddingHorizontal: 20, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden' }}>
        <Topo width={width} height={420} seed={17} color={t.sage} opacity={0.14} hills={4} rings={8} />
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#ffffff22', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={22} color={t.headerText} />
        </Pressable>
        <View style={{ alignItems: 'center', marginTop: 4 }}>
          <Patch motif="compass" palette="gold" shape="hex" size={104} />
          <T style={{ color: t.headerText, fontFamily: 'Barlow_700Bold', fontSize: 38, lineHeight: 44, marginTop: 8 }}>Wanderer</T>
          <T center style={{ color: t.headerMuted, marginTop: 4, maxWidth: 330 }}>
            Days out planned around the time you have, and a richer picture of where you’ve been.
          </T>
        </View>
      </View>

      <View style={{ padding: 16, gap: 14 }}>
        {selling ? <Shop onHave={() => page.current?.scrollTo({ y: 0, animated: true })} /> : (
          <Card style={{ gap: 6 }}>
            <Row gap={10}><Ionicons name="gift-outline" size={20} color={t.primary} /><T style={{ fontWeight: '800', flex: 1 }}>Included for now</T></Row>
            <T variant="small">Wanderer isn’t on sale in this version, so everything below is open to you at no cost.</T>
          </Card>
        )}

        <T variant="label" style={{ marginTop: 6 }}>What Wanderer adds</T>
        {WANDERER_FEATURES.map((f) => (
          <Pressable key={f.title} onPress={() => router.push(f.route as any)} accessibilityRole="button" accessibilityLabel={`${f.title}. ${f.text}`}
            style={({ pressed }) => [{ flexDirection: 'row', gap: 14, backgroundColor: t.card, borderRadius: radius.lg, padding: 14, borderWidth: t.dark ? 1 : 0, borderColor: t.border }, pressed && { opacity: 0.7 }]}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#E8902A22', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={f.icon as any} size={22} color="#C46F12" />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <T style={{ fontWeight: '800' }}>{f.title}</T>
              <T variant="small">{f.text}</T>
              {on ? <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>Open ›</T> : null}
            </View>
          </Pressable>
        ))}

        <T variant="label" style={{ marginTop: 6 }}>Always free</T>
        <Card style={{ gap: 10 }}>
          {FREE_FEATURES.map((f) => (
            <Row key={f} gap={10}><Ionicons name="checkmark-circle" size={20} color={t.primary} /><T style={{ flex: 1 }}>{f}</T></Row>
          ))}
          <T variant="small" style={{ marginTop: 4 }}>
            If Wanderer ends, nothing you’ve made is locked away. Journeys, places, photos and stamps stay yours to see, back up and export.
          </T>
        </Card>
        {!STORE ? <TestTools /> : null}
      </View>
    </ScrollView>
    <StatusShield />
    <FooterShield />
    </View>
  );
}

/** `onHave`: just bought or restored; the card that says so is further up than the button that was pressed. */
function Shop({ onHave }: { onHave: () => void }) {
  const t = usePanelTheme();
  const e = useEntitlement();
  const has = useWanderer();
  const preview = useApp((s) => s.wandererPreview) && !STORE;
  const signedIn = useApp((s) => s.cloud.signedIn);
  const [list, setList] = useState<Plan[] | null | 'failed'>(null);
  const [pick, setPick] = useState<PlanId>('annual');
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const load = useCallback(() => {
    setList(null);
    loadPlans().then((p) => { setList(p.length ? p : 'failed'); if (p.length && !p.some((x) => x.id === 'annual')) setPick(p[0].id); }).catch(() => setList('failed'));
  }, []);
  useEffect(load, [load, e.active]);
  const mine = has && !(preview && !e.active);

  const buy = async () => {
    setBusy('buy');
    const r = await buyWanderer(pick);
    setBusy(null);
    if (r.kind === 'bought') { onHave(); toast('Wanderer is yours. Have a good one out there.', 'compass'); }
    else if (r.kind === 'pending') Alert.alert('Waiting for approval', 'The store is waiting for the payment to be approved. Wanderer switches on by itself once it is.');
    else if (r.kind === 'failed') Alert.alert('Not bought', r.reason);
  };
  const restore = async () => {
    setBusy('restore');
    try {
      const back = await restoreWanderer();
      if (back) onHave();
      Alert.alert(...(back ? ['Restored', 'Wanderer is back on.'] : ['Nothing to restore', `No current Wanderer subscription was found for the account you use with ${storeName()}.`]) as [string, string]);
    } catch { Alert.alert('Couldn’t check', 'The store didn’t answer. Try again when you’re online.'); }
    setBusy(null);
  };
  const manage = () => (provider() === 'practice'
    ? Alert.alert('Practice store', 'In the real app this opens your subscriptions in Google Play or the App Store. Here, use the practice controls at the bottom of this page.')
    : Linking.openURL(Platform.OS === 'ios' ? MANAGE_URL.ios : MANAGE_URL.android).catch(() => {}));

  if (mine) return (
    <Card style={{ gap: 10, borderWidth: 2, borderColor: t.primary }}>
      <Row gap={10}><Ionicons name="checkmark-circle" size={22} color={t.primary} /><T style={{ fontWeight: '800', flex: 1 }}>You have Wanderer{e.plan ? ` · ${e.plan === 'annual' ? 'yearly' : 'monthly'}` : ''}</T></Row>
      <T variant="small">{statusLine(e, Date.now())}</T>
      {e.gift ? null : <Button title="Change or cancel" icon="open-outline" kind="secondary" onPress={manage} />}
      {!signedIn && !e.gift ? <T variant="small">Got another phone? Sign in under Account & backup on both to use Wanderer on each.</T> : null}
    </Card>
  );

  const chosen = Array.isArray(list) ? list.find((p) => p.id === pick) : null;
  const save = Array.isArray(list) ? yearlySaving(list) : null;
  return (
    <Card style={{ gap: 12 }}>
      {provider() === 'practice' ? <T variant="small" color="#8B5CF6" style={{ fontWeight: '800' }}>Practice store: no money can be taken in this build. Prices are proposals.</T> : null}
      {list === null ? <ActivityIndicator color={t.primary} style={{ margin: 24 }} accessibilityLabel="Loading prices" /> : list === 'failed' ? (
        <View style={{ gap: 10 }}>
          <T>Prices aren’t available right now.</T>
          <Button title="Try again" icon="refresh" kind="secondary" onPress={load} />
        </View>
      ) : (
        <>
          <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
            {list.map((p) => {
              const sel = p.id === pick;
              const name = p.id === 'annual' ? 'Yearly' : 'Monthly';
              const note = p.id === 'annual' && save ? `Saves ${save}% on paying monthly` : null;
              return (
                <Pressable key={p.id} onPress={() => setPick(p.id)} accessibilityRole="radio" accessibilityState={{ checked: sel }}
                  accessibilityLabel={`${name}, ${p.price} a ${p.id === 'annual' ? 'year' : 'month'}${note ? `. ${note}` : ''}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 2, borderColor: sel ? t.cta : t.border, backgroundColor: t.cardAlt }}>
                  <Ionicons name={sel ? 'radio-button-on' : 'radio-button-off'} size={22} color={sel ? t.cta : t.muted} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '800' }}>{name}</T>
                    {note ? <T variant="small" color={t.primary}>{note}</T> : null}
                  </View>
                  <T style={{ fontWeight: '800' }}>{p.price}<T variant="small"> / {p.id === 'annual' ? 'year' : 'month'}</T></T>
                </Pressable>
              );
            })}
          </View>
          <Button title={chosen?.trialDays ? `Start ${chosen.trialDays} days free` : 'Get Wanderer'} icon="compass" kind="cta" size="lg" loading={busy === 'buy'} disabled={!chosen || !!busy} onPress={buy} />
          {chosen ? <T variant="small">{termsLine(chosen, storeName())}</T> : null}
        </>
      )}
      <Button title="Restore purchases" kind="ghost" size="sm" loading={busy === 'restore'} disabled={!!busy} onPress={restore} />
      <Row style={{ justifyContent: 'center' }} gap={18}>
        <Pressable accessibilityRole="link" hitSlop={10} onPress={() => Linking.openURL(LEGAL.terms).catch(() => {})}><T variant="small" style={{ textDecorationLine: 'underline' }}>Terms</T></Pressable>
        <Pressable accessibilityRole="link" hitSlop={10} onPress={() => Linking.openURL(LEGAL.privacy).catch(() => {})}><T variant="small" style={{ textDecorationLine: 'underline' }}>Privacy policy</T></Pressable>
      </Row>
    </Card>
  );
}

/** The founder's test build only: free preview, and the awkward things a real store does. */
function TestTools() {
  const t = usePanelTheme();
  const preview = useApp((s) => s.wandererPreview);
  const say = (p: Promise<unknown>, text: string) => p.then(() => toast(text)).catch(() => {});
  return (
    <Card style={{ gap: 10, borderWidth: 2, borderColor: '#8B5CF6', marginTop: 10 }}>
      <T style={{ fontWeight: '800' }}>Test build only</T>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="small" style={{ flex: 1 }}>Open every Wanderer feature without buying it. Switch this off to try the buying steps.</T>
        <Switch accessibilityLabel="Open every Wanderer feature" value={preview} onValueChange={setWandererPreview} trackColor={{ true: '#8B5CF6', false: t.border }} thumbColor="#fff" />
      </Row>
      {provider() === 'practice' ? (
        <>
          <T variant="small">Practice store. A practice month or trial lasts 5 minutes.</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Button size="sm" kind="secondary" title="Next: card declined" onPress={() => say(practice.next('declined'), 'The next purchase will be declined')} />
            <Button size="sm" kind="secondary" title="Next: backs out" onPress={() => say(practice.next('cancel'), 'The next purchase will be backed out of')} />
            <Button size="sm" kind="secondary" title="Next: needs approval" onPress={() => say(practice.next('pending'), 'The next purchase will wait for approval')} />
            <Button size="sm" kind="secondary" title="Cancel renewal" onPress={() => say(practice.cancelRenewal(), 'Renewal cancelled')} />
            <Button size="sm" kind="secondary" title="Payment problem" onPress={() => say(practice.failPayment(), 'The last payment failed')} />
            <Button size="sm" kind="secondary" title="End it now" onPress={() => say(practice.expireNow(), 'Wanderer has ended')} />
            <Button size="sm" kind="secondary" title="Start over" onPress={() => say(practice.reset(), 'Practice store emptied')} />
          </Row>
        </>
      ) : null}
      <T variant="small">Not built: {PLANNED_FEATURES.join(', ').toLowerCase()}.</T>
    </Card>
  );
}
