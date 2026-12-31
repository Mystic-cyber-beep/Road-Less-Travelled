import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { Foot } from '../../components/WorkForms';
import { BigRow, Button, Card, Chip, Input, Row, T, ToggleRow } from '../../components/ui';
import { fileName, isAddress, subjectOf, weekFile } from '../../core/workEmail';
import { sheetOf } from '../../core/workReport';
import { weekFits, weekOf } from '../../core/workWeek';
import { Format, addresses, approvedReport, canPdf, emailReport, forgetAddress, keepAddress, shareReport } from '../../services/workReport';
import { useTheme } from '../../theme';

/** Who the report goes to. It opens the person's own email app, where they press Send: nothing goes through us. */
export default function EmailReport() {
  const t = useTheme(), [a] = useState(approvedReport);
  const [to, setTo] = useState(''), [keep, setKeep] = useState(false), [known, setKnown] = useState<string[]>([]), [busy, setBusy] = useState(false);
  useEffect(() => { addresses().then(setKnown, () => {}); }, []);
  if (!a) return <View style={{ padding: 24 }}><T>Read your report first, then email it from there.</T></View>;
  const r = a.seen, pdf = a.week ? weekFits(weekOf(r, 0)) : canPdf(sheetOf(r, 0)), format: Format = a.week ? 'week' : pdf ? 'pdf' : 'page', who = to.trim(), good = isAddress(who), saved = known.includes(who);
  const share = async () => {
    try {
      const done = await shareReport(r, a.kind, a.key, format);
      if (done === 'changed') { Alert.alert('Your report changed', 'Please read it again before you send it.'); router.back(); }
      if (done === 'unavailable') Alert.alert('Sharing isn’t available', 'This phone didn’t offer a way to share files.');
    } catch { Alert.alert('That didn’t work', 'The copy couldn’t be made. Your report is safe. Please try again.'); }
  };
  const open = async () => {
    setBusy(true);
    try {
      if (keep && !saved) { await keepAddress(who); setKnown(await addresses()); }
      const done = await emailReport(who, format);
      if (done === 'changed') { Alert.alert('Your report changed', 'Please read it again before you send it.'); router.back(); }
      if (done === 'unavailable') Alert.alert('No email app', 'This phone didn’t offer a way to send the file.');
    } catch { Alert.alert('That didn’t work', 'The email couldn’t be made. Your report is safe. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
        {known.length ? (
          <View style={{ gap: 8 }}>
            <T variant="label">Addresses you kept</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>{known.map((x) => <Chip big key={x} label={x} spoken={`Send to ${x}`} selected={x === who} onPress={() => setTo(x)} />)}</Row>
          </View>
        ) : null}
        <Input label="Send it to" value={to} onChangeText={setTo} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={200} style={{ minHeight: 52 }} />
        {saved ? <BigRow icon="trash-outline" title="Forget this address" right={null} onPress={async () => { await forgetAddress(who); setKnown(await addresses()); setTo(''); }} />
          : <Card style={{ paddingVertical: 4 }}><ToggleRow icon="bookmark-outline" title="Remember this address" subtitle="On this phone only" value={keep} onChange={setKeep} /></Card>}
        <Card style={{ gap: 4 }}>
          <T variant="small">Subject</T><T style={{ fontWeight: '700' }}>{subjectOf(r)}</T>
          <T variant="small" style={{ marginTop: 8 }}>Attached</T><T style={{ fontWeight: '700' }}>{`${a.week ? weekFile(r) : fileName(r)}.${pdf ? 'pdf' : 'html'}`}</T>
        </Card>
        <T variant="small">It opens your own email app with everything filled in. You press Send there. If it asks which app, or opens a list to share to, choose your email. Once somebody has a copy, it can’t be taken back.</T>
      </KeyboardScroll>
      <Foot><Button title="Open my email" icon="mail-outline" kind="cta" size="lg" disabled={!good} loading={busy} onPress={open} />{a.week ? <Button title="Share it another way" icon="share-outline" kind="ghost" onPress={share} /> : null}</Foot>
    </View>
  );
}
