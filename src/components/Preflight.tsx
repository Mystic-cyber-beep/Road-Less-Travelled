import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, usePathname } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform, Pressable, Share, View } from 'react-native';
import { armNow } from '../services/autoTrack';
import { Check, CheckFix, preflight, problemReport, settling, verdict } from '../services/preflight';
import { askAllTheTime, openBatterySettings, openLocationSettings } from '../services/tracking';
import { useTheme } from '../theme';
import { Button, Card, Row, T } from './ui';

async function open(action: string) {
  try { await require('expo-intent-launcher').startActivityAsync(action); } catch { await Linking.openSettings(); }
}

async function fixIt(fix: CheckFix) {
  if (fix === 'permissions') {
    // said no in the app: leave it. Said yes, but the phone only asks a couple of times: its settings
    const p = await askAllTheTime();
    if (p.asked && (!p.foreground || !p.background)) await Linking.openSettings();
  } else if (fix === 'battery') await openBatterySettings();
  else if (fix === 'arm') await armNow();
  else if (fix === 'motion') { const M = require('../services/motion'); if (await M.requestMotion()) await M.ensureMotion(); else await Linking.openSettings(); }
  else if (fix === 'storage' && Platform.OS === 'android') await open('android.settings.INTERNAL_STORAGE_SETTINGS');
  else if (fix === 'location-settings') await openLocationSettings();
  else if (fix === 'trip') router.dismissTo('/');
  else if (fix === 'auto') router.navigate('/auto-recording');
  else await Linking.openSettings();
}

/** Everything that decides whether the next trip is recorded, in one list, with what to do about it. */
export function Preflight() {
  const t = useTheme(), here = usePathname();
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const run = useCallback(async () => {
    setBusy(true);
    try { setChecks(await preflight()); } catch { setChecks((c) => c ?? []); } finally { setBusy(false); }
  }, []);
  useFocusEffect(useCallback(() => { run(); }, [run]));
  // back from the phone's settings: look again
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') run(); });
    return () => sub.remove();
  }, [run]);

  // the test save didn't answer in time, or watching is only just starting: look again a few times without being asked
  const [again, setAgain] = useState(0);
  const { saving, watching } = settling(checks), late = saving || watching;
  useEffect(() => {
    if (!late) { setAgain(0); return; }
    if (busy || again >= 3) return;
    const timer = setTimeout(() => { setAgain((n) => n + 1); run(); }, watching ? 1500 : 3000);
    return () => clearTimeout(timer);
  }, [late, watching, busy, again, run]);

  if (!checks || (watching && again < 3)) return <Card><T>Checking your phone…</T></Card>;
  if (!checks.length) return <Card style={{ gap: 10 }}><T>The check didn’t finish.</T><Button title="Check again" icon="refresh" kind="secondary" size="sm" loading={busy} onPress={run} /></Card>;
  const v = verdict(checks);
  const look = { ok: ['checkmark-circle', t.primary, 'OK'], fix: ['close-circle', t.danger, 'Needs fixing'], warn: ['alert-circle', t.accent, 'At risk'], unknown: ['help-circle', t.muted, 'Not known'], note: ['information-circle', t.muted, 'As you chose'] } as const;
  const open_ = checks.filter((c) => c.state !== 'ok');
  const fine = checks.length - open_.length;
  return (
    <Card style={{ gap: 14 }}>
      <Row gap={12}>
        <Ionicons name={v.state === 'ready' ? 'checkmark-circle' : v.state === 'risk' ? 'alert-circle' : 'close-circle'} size={32} color={v.state === 'ready' ? t.primary : v.state === 'risk' ? t.accent : t.danger} />
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <T style={{ fontWeight: '800', fontSize: 18 }}>{v.title}</T>
          <T variant="small">{v.text}</T>
        </View>
      </Row>
      {(all ? checks : open_).map((c) => (
        <Row key={c.key} gap={10} style={{ alignItems: 'flex-start' }}>
          <Ionicons name={look[c.state][0]} size={20} color={look[c.state][1]} accessibilityLabel={look[c.state][2]} />
          <View style={{ flex: 1, gap: 2 }}>
            <T style={{ fontWeight: '700' }}>{c.title}</T>
            <T variant="small">{c.text}</T>
          </View>
          {c.fix && c.state !== 'ok' && !(c.fix === 'auto' && here === '/auto-recording') ? <Button title={c.state === 'fix' ? 'Fix' : 'Open'} size="sm" kind="secondary" onPress={() => { fixIt(c.fix!).catch(() => {}).finally(() => setTimeout(run, 800)); }} /> : null}
        </Row>
      ))}
      <Row gap={10} style={{ justifyContent: 'space-between' }}>
        {fine ? (
          <Pressable onPress={() => setAll(!all)} accessibilityRole="button" hitSlop={10} style={{ minHeight: 36, justifyContent: 'center' }}>
            <T style={{ color: t.primary, fontWeight: '700', fontSize: 14 }}>{all ? 'Hide what’s fine' : `Show ${fine} that ${fine === 1 ? 'is' : 'are'} fine`}</T>
          </Pressable>
        ) : <View />}
        <Button title="Check again" icon="refresh" kind="ghost" size="sm" loading={busy} onPress={run} />
      </Row>
    </Card>
  );
}

/** Read it first, then decide whether to share it. */
export function ProblemReport() {
  const t = useTheme();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try { setText(await problemReport()); } catch { setText('The report couldn’t be made. Try again in a moment.'); } finally { setBusy(false); }
  };
  return (
    <Card style={{ gap: 10 }}>
      <T variant="small">If a trip goes wrong, this shows what the app was doing: what happened, when, and how long it took. It has no places, routes, names or account details, and nothing is sent unless you share it.</T>
      {text ? (
        <>
          <View style={{ backgroundColor: t.cardAlt, borderRadius: 12, padding: 12 }}><T variant="small">{text}</T></View>
          <Button title="Share report" icon="share-outline" onPress={() => { Share.share({ message: text }).catch(() => {}); }} />
        </>
      ) : <Button title="Show problem report" icon="document-text-outline" kind="secondary" loading={busy} onPress={make} />}
    </Card>
  );
}
