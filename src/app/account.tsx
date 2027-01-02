import { SHOW } from '../config/release';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button, Card, Input, Row, Section, T, ToggleRow } from '../components/ui';
import { BUILT_IN, getCloudConfig, setCloudConfig, resetPassword, sendResetCode, signIn, signOut, signUp, stopSigningIn, STOPPED } from '../services/cloud';
import { EMAIL_READY } from '../config/server';
import { BACKED_UP_NOW, NOT_YET_BACKED_UP, backupWords } from '../core/backupWords';
import { keptThere, photosOnMobile, setPhotosOnMobile } from '../services/keepOnline';
import { countBackup, deletionsWaiting, fullSync } from '../services/sync';
import { store, useApp } from '../state/store';
import { fmtDate, useTheme } from '../theme';
import { fmtCount } from '../core/units';

export default function Account() {
  const t = useTheme();
  const cloud = useApp((s) => s.cloud);
  const onboarded = useApp((s) => s.onboarded);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState<string | null>(null); // the code being typed; null = not resetting
  const [showServer, setShowServer] = useState(false);
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  // With the server built into the app, its details are hidden away under "Advanced".
  const [custom, setCustom] = useState(false);
  const builtIn = !!BUILT_IN && !custom;

  const words = cloud.backup ? backupWords(cloud.backup) : null;
  // walks, notes, trip photos and pins have a place online: only once it is switched on, and the server has said so
  const [there, setThere] = useState(false), [mobile, setMobile] = useState(false);
  useEffect(() => { keptThere().then(setThere).catch(() => {}); photosOnMobile().then(setMobile).catch(() => {}); }, [cloud.lastSync, cloud.signedIn]);
  useEffect(() => { if (cloud.signedIn) countBackup().catch(() => {}); }, [cloud.signedIn]);
  useEffect(() => {
    getCloudConfig().then((c) => {
      setUrl(c?.url ?? '');
      setKey(c?.anonKey ?? '');
      setShowServer(!c);
      setCustom(!!c && !!BUILT_IN && c.url !== BUILT_IN.url);
    });
  }, [cloud.configured]);

  const [slow, setSlow] = useState(false);
  const run = async (fn: () => Promise<void>, ifStopped?: string) => {
    setBusy(true);
    const timer = setTimeout(() => setSlow(true), 10_000);
    try {
      await fn();
    } catch (e: any) {
      if (e?.message !== STOPPED) Alert.alert('Something went wrong', e?.message ?? String(e));
      else if (ifStopped) Alert.alert('Stopped', ifStopped);
    } finally {
      clearTimeout(timer);
      setSlow(false);
      setBusy(false);
    }
  };

  const askSignOut = () => run(async () => {
    const cancel = { text: 'Cancel', style: 'cancel' as const };
    if (!(await deletionsWaiting())) return Alert.alert('Sign out?', 'Your data stays on this phone and in your backup.', [cancel, { text: 'Sign out', onPress: () => signOut() }]);
    Alert.alert('Connect first?', 'Some things you deleted haven’t been removed from your backup yet. If you sign out now, they stay in your backup until you sign in on this phone again.', [
      cancel, { text: 'Sign out anyway', style: 'destructive', onPress: () => signOut() },
      { text: 'Connect and sign out', onPress: () => run(async () => {
        await fullSync();
        if (await deletionsWaiting()) Alert.alert('Still not removed', 'Your backup couldn’t be reached, so you’re still signed in. Try again when you have reception.');
        else await signOut();
      }) }]);
  });

  const afterAuth = () => {
    // restoring onto a new phone skips onboarding
    if (!onboarded) setTimeout(() => router.dismissTo('/'), 200);
    // came here from a family invitation and joined: show the family
    else if (store.get().cloud.familyId && router.canGoBack()) router.back();
  };

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <T color={t.muted}>
        Sign in to back up your drives, explored roads and saved places, get them back on a new phone, and share with your family. Without an account everything stays on this phone only.
      </T>
      {there ? <Card style={{ gap: 6, marginTop: 16 }}><T style={{ fontWeight: '800' }}>What’s saved online</T><T>{BACKED_UP_NOW}</T></Card>
        : cloud.configured && !cloud.signedIn ? <Card style={{ gap: 6, marginTop: 16 }}><T style={{ fontWeight: '800' }}>What it doesn’t hold yet</T><T>{NOT_YET_BACKED_UP}</T></Card> : null}

      {cloud.configured ? (
        cloud.signedIn ? (
          <Section title="Signed in">
            <Card style={{ gap: 12 }}>
              <T style={{ fontWeight: '700' }}>{cloud.email}</T>
              <T variant="small">
                {cloud.syncing ? 'Backing up…' : cloud.lastSync ? `Last backed up ${fmtDate(cloud.lastSync, true)}` : 'Not backed up yet'}
              </T>
              {cloud.backup && words ? (
                <T variant="small" color={cloud.backup.waiting ? t.danger : t.muted}>
                  On this phone: {fmtCount(cloud.backup.journeys)} journeys, {fmtCount(cloud.backup.roads)} road pieces, {fmtCount(cloud.backup.discoveries)} discoveries, {fmtCount(cloud.backup.photos)} photos and videos.{' '}{words.line}
                </T>
              ) : null}
              {words?.notes.map((n) => <T key={n} style={{ fontWeight: '600' }}>{n}</T>)}
              {words?.say ? <T style={{ fontWeight: '600' }}>{words.say}</T> : null}
              {words?.say ? <Button title="Say what it was for" icon="pricetag" kind="secondary" onPress={() => router.push({ pathname: '/journey/[id]', params: { id: cloud.backup!.unsaid!.first, purpose: '1' } })} /> : null}
              {words?.notes.length ? <Button title="Export all my data" icon="download" kind="secondary" onPress={() => router.push('/privacy')} /> : null}
              {there ? <ToggleRow icon="cellular" title="Photos on mobile data too" subtitle="Off: only on Wi-Fi." value={mobile} onChange={(v) => { setMobile(v); setPhotosOnMobile(v).catch(() => {}); }} /> : null}
              {cloud.error ? <T variant="small" color={t.danger}>Last attempt: {cloud.error}</T> : null}
              <Row>
                <Button title="Back up now" icon="cloud-upload" style={{ flex: 1 }} loading={cloud.syncing} onPress={() => fullSync({ asked: true })} />
                <Button title="Sign out" kind="secondary" style={{ flex: 1 }} onPress={askSignOut} />
              </Row>
            </Card>
          </Section>
        ) : (
          <Section title="Sign in or create an account">
            <Card style={{ gap: 12 }}>
              <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />
              <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" placeholder="At least 8 characters" />
              <Row>
                <Button title="Sign in" style={{ flex: 1 }} loading={busy} disabled={!email || password.length < 6} onPress={() => run(async () => { await signIn(email, password); afterAuth(); })} />
                <Button title="Create account" kind="secondary" style={{ flex: 1 }} disabled={busy || !email || password.length < 8} onPress={() => run(async () => {
                  const r = await signUp(email, password);
                  if (r.needsConfirm) Alert.alert('Check your email', 'Tap the confirmation link we sent you. It brings you back to the app, or just come back and sign in.');
                  else afterAuth();
                }, 'Your account may already be made. Try Sign in with the same email and password first.')} />
              </Row>
              {slow ? (
                <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
                  <T>Still trying. Your connection may be slow.</T>
                  <Button title="Stop" kind="secondary" onPress={stopSigningIn} />
                </View>
              ) : null}
              {EMAIL_READY ? reset === null ? (
                <Button title="Forgot password?" kind="ghost" size="sm" disabled={busy} onPress={() => (/\S+@\S+\.\S+/.test(email)
                  ? run(async () => { await sendResetCode(email); setPassword(''); setReset(''); })
                  : Alert.alert('Which account?', 'Type your email address above first.'))} />
              ) : (
                <View style={{ gap: 12 }}>
                  <T variant="small">If there’s an account for {email.trim()}, we’ve emailed it a 6-digit code. Type it here, and choose a new password above.</T>
                  <Input label="Code" value={reset} onChangeText={setReset} keyboardType="number-pad" autoComplete="one-time-code" maxLength={8} placeholder="123456" />
                  <Button title="Save new password" loading={busy} disabled={reset.replace(/\D/g, '').length < 6 || password.length < 8}
                    onPress={() => run(async () => { await resetPassword(email, reset, password); setReset(null); afterAuth(); }, 'Your new password may already be saved. Try signing in with it. If that doesn’t work, ask for a new code.')} />
                  <Button title="Cancel" kind="ghost" size="sm" disabled={busy} onPress={() => setReset(null)} />
                </View>
              ) : null}
              <T variant="small">Restoring onto a new phone? Just sign in with the same email, and what’s in your backup comes back.{there ? ' Videos aren’t in it: bring those with Export all my data.' : ' Walks, trip notes, pins and trip stories aren’t in it: bring those with Export all my data.'}</T>
            </Card>
          </Section>
        )
      ) : null}

      {!SHOW.testTools && BUILT_IN ? null : builtIn && !showServer ? (
        <View style={{ marginTop: 28, alignItems: 'center' }}>
          <Button title="Advanced: use a different server" kind="ghost" size="sm" onPress={() => setShowServer(true)} />
        </View>
      ) : (
        <Section title="Backup server" right={cloud.configured ? <Button title={showServer ? 'Hide' : 'Change'} kind="ghost" size="sm" onPress={() => setShowServer(!showServer)} /> : null}>
          {showServer ? (
            <Card style={{ gap: 12 }}>
              <T variant="small">
                {BUILT_IN
                  ? 'The app comes set up with the family’s server. Only change this if you run your own Supabase project.'
                  : 'Uses a free Supabase project (see the setup guide in the app’s README). Family members don’t need to do this — the family invite link sets it up for them.'}
              </T>
              <Input label="Project URL" value={url} onChangeText={setUrl} autoCapitalize="none" placeholder="https://xxxx.supabase.co" />
              <Input label="Anon (public) key" value={key} onChangeText={setKey} autoCapitalize="none" placeholder="eyJ…" multiline />
              <Button title="Save server" icon="save" disabled={!/^https:\/\/.+/.test(url.trim()) || key.trim().length < 20} onPress={() => run(async () => { await setCloudConfig({ url: url.trim(), anonKey: key.trim() }); setShowServer(false); })} />
              {BUILT_IN && custom ? (
                <Button title="Use the built-in server" kind="ghost" onPress={() => run(async () => { await setCloudConfig(null); setCustom(false); setShowServer(false); })} />
              ) : null}
            </Card>
          ) : (
            <View><T variant="small">{cloud.configured ? 'Connected to your family’s backup server.' : ''}</T></View>
          )}
        </Section>
      )}
    </ScrollView>
  );
}
