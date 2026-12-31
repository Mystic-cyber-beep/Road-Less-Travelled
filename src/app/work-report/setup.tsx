import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { ZonePick } from '../../components/TripForms';
import { WorkWays } from '../../components/WorkChoice';
import { HomePaidAsk } from '../../components/WorkTrips';
import { Chip, Input, Row, Section, T, ToggleRow } from '../../components/ui';
import { isZone, phoneZone } from '../../core/tripTime';
import { CLIENT_RULES } from '../../core/workClients';
import { Places, ReportPrefs, limitsOn, placesOf } from '../../core/workReport';
import { changePrefs, reportPrefs } from '../../services/workReport';
import { useApp } from '../../state/store';
import { radius, useTheme } from '../../theme';

const PLACES: { key: Places; title: string; text: string }[] = [
  { key: 'none', title: 'No places', text: 'Nothing about where you went.' },
  { key: 'stops', title: 'Stop numbers only', text: '“Stop 1 to Stop 2”. No place names at all.' },
  { key: 'towns', title: 'Towns and suburbs', text: '“Unley to Norwood”. Never a street. Where your day starts and ends is never named, in case it’s home.' },
  { key: 'names', title: 'Towns, and the names I gave my trips', text: 'Check first that no trip’s name says who you visited or where they live.' },
];

/** What goes on every report: place names or none, the person's own name, and whose clock. */
export default function ReportSetup() {
  const t = useTheme(), [p, setP] = useState<ReportPrefs | null>(null), [name, setName] = useState('');
  const ways = useApp((s) => s.purposePrefs.ways);
  const load = useCallback(() => reportPrefs().catch(() => ({})).then((x: ReportPrefs) => { setP(x); return x; }), []);
  useEffect(() => { load().then((x) => setName(x.name ?? '')); }, [load]);
  if (!p) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const change = async (c: Partial<ReportPrefs>) => { await changePrefs((x) => ({ ...x, ...c })); load(); };
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Input label="Your name on the report" value={name} maxLength={60} placeholder="Leave empty for no name" autoCorrect={false} style={{ minHeight: 48 }}
        onChangeText={(v) => { setName(v); changePrefs((x) => ({ ...x, name: v })).catch(() => {}); }} />
      <Section title="Your work"><WorkWays /></Section>
      <Section title="Where you went">
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {PLACES.map((x) => {
            const on = placesOf(p, ways) === x.key;
            return (
              <Pressable key={x.key} onPress={() => change({ places: x.key })} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} accessibilityLabel={`${x.title}. ${x.text}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 14, borderRadius: radius.lg, borderWidth: 2, borderColor: on ? t.primary : t.card, backgroundColor: t.card }}>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? t.primary : t.muted} />
                <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{x.title}</T><T variant="small">{x.text}</T></View>
              </Pressable>
            );
          })}
        </View>
      </Section>
      <Section title="Clients">
        <ToggleRow icon="person-outline" title="List my clients" subtitle="The initials or nicknames you typed, and each one’s time. Off leaves them out." value={!p.noClients} onChange={(v) => change({ noClients: !v })} />
        <View style={{ gap: 8, marginTop: 12 }}>
          <T style={{ fontWeight: '700' }}>When you’re with two clients at once</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>{([['once', 'Count the time once'], ['each', 'Count it for each']] as const).map(([k, l]) => <Chip big key={k} label={l} selected={(p.shared ?? CLIENT_RULES.shared) === k} onPress={() => change({ shared: k })} />)}</Row>
          <T variant="small">Ask your work which they use. Your report says which one you chose.</T>
        </View>
        <View style={{ gap: 8, marginTop: 16 }}>
          <HomePaidAsk value={p.homePaid} onChange={(homePaid) => change({ homePaid })} />
          <T variant="small">{`${p.homePaid === 'yes' ? 'Drives to and from home start switched on for the client they’re nearest to.' : p.homePaid === 'no' ? 'Drives to and from home don’t count for a client unless you switch one on.' : 'Until you know, drives to and from home stay “Not sorted yet”.'} Drives you’ve sorted already stay as they are.`}</T>
        </View>
        <ToggleRow icon="hourglass-outline" title="Limits on hours" subtitle="Keep an eye on a client’s hours each week. Only you see it." value={limitsOn(p)} onChange={(v) => change({ showLimits: v })} />
      </Section>
      <Section title="The clock">
        <ZonePick big label="Days and times are in" tz={isZone(p.tz) ? p.tz : phoneZone()} onChange={(tz) => change({ tz })} />
      </Section>
    </KeyboardScroll>
  );
}
