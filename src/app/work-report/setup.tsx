import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { ZonePick } from '../../components/TripForms';
import { WorkWays } from '../../components/WorkChoice';
import { HomePaidAsk, OverlapAsk } from '../../components/WorkTrips';
import { Choice, TravelAsk } from '../../components/WorkTravel';
import { BigRow, Button, Input, Row, Section, T, ToggleRow } from '../../components/ui';
import { wayFor, wayWords } from '../../core/workClients';
import { isZone, phoneZone } from '../../core/tripTime';
import { Places, ReportPrefs, limitsOn, placesOf } from '../../core/workReport';
import { changePrefs, reportPrefs, setTravelWay, restateSaved, visitsBehind } from '../../services/workReport';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

const PLACES: { key: Places; title: string; text: string }[] = [
  { key: 'none', title: 'No places', text: 'Nothing about where you went. Notes are left out.' },
  { key: 'stops', title: 'Stop numbers only', text: '“Stop 1 to Stop 2”. No place names. Notes are left out.' },
  { key: 'towns', title: 'Towns and suburbs', text: '“Unley to Norwood”. Never a street. Where your day starts and ends is never named, in case it’s home. Your notes are printed.' },
  { key: 'names', title: 'Towns, and the names I gave my trips', text: 'Your notes are printed too. Check first that no trip’s name says who you visited or where they live.' },
];

/** What goes on every report: place names or none, the person's own name, and whose clock. */
export default function ReportSetup() {
  const t = useTheme(), [p, setP] = useState<ReportPrefs | null>(null), [name, setName] = useState(''), [asking, setAsking] = useState<{ who?: string } | null>(null), [sure, setSure] = useState(false);
  const ways = useApp((s) => s.purposePrefs.ways);
  const load = useCallback(() => reportPrefs().catch(() => ({})).then((x: ReportPrefs) => { setP(x); return x; }), []);
  useEffect(() => { load().then((x) => setName(x.name ?? '')); }, [load]);
  if (!p) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const change = async (c: Partial<ReportPrefs>) => { await changePrefs((x) => ({ ...x, ...c })); load(); };
  const behind = p.travelPaid ? visitsBehind(p) : 0, visits = `${behind} saved ${behind === 1 ? 'visit' : 'visits'}`;
  const travel = async (f: () => Promise<void>) => { setAsking(null); setSure(false); await f().catch(() => {}); load(); };
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Input label="Your name on the report" value={name} maxLength={60} placeholder="Leave empty for no name" autoCorrect={false} style={{ minHeight: 48 }}
        onChangeText={(v) => { setName(v); changePrefs((x) => ({ ...x, name: v })).catch(() => {}); }} />
      <Section title="Your work"><WorkWays /></Section>
      <Section title="Where you went">
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {PLACES.map((x) => <Choice key={x.key} title={x.title} text={x.text} on={placesOf(p, ways) === x.key} onPress={() => change({ places: x.key })} />)}
        </View>
      </Section>
      <Section title="Clients">
        <ToggleRow icon="person-outline" title="List my clients" subtitle="Each one’s time. Off leaves them out." value={!p.noClients} onChange={(v) => change({ noClients: !v })} />
        {p.noClients ? null : <ToggleRow icon="text-outline" title="Show initials" subtitle={p.initials ? 'What you typed for each client is printed. Check nobody’s full name is there.' : 'Off says “Client 1”, “Client 2”. Each client keeps the same number in every report.'} value={!!p.initials} onChange={(v) => change({ initials: v })} />}
        <View style={{ gap: 8, marginTop: 12 }}>
          <OverlapAsk value={p.shared} onChange={(shared) => change({ shared })} />
          <T variant="small">{p.shared === 'each' ? 'The overlap is added again for each extra client. Your report shows the hours worked, the overlap and the total.' : p.shared === 'once' ? 'That time counts once.' : 'Until you say, that time counts once. If you’re not sure, ask your work.'}</T>
        </View>
        <View style={{ marginTop: 12 }}>
          <BigRow icon="car-outline" title="How is your travel paid?" sub={p.travelPaid ? wayWords(p.travelPaid) : 'You haven’t said yet'} onPress={() => setAsking({})} />
          {Object.keys(p.travelFor ?? {}).sort().map((who) => <BigRow key={who} icon="person-outline" title={`Travel for ${who}`} sub={wayWords(p.travelFor![who])} onPress={() => setAsking({ who })} />)}
          {behind && !sure ? <BigRow icon="time-outline" title="Use this for saved visits too" sub={`${visits} ${behind === 1 ? 'has' : 'have'} travel another way`} onPress={() => setSure(true)} /> : null}
          {behind && sure ? (
            <View style={{ gap: 8, padding: 16, borderRadius: 18, borderWidth: 2, borderColor: t.primary }}>
              <T style={{ fontWeight: '700' }}>{`Change ${visits}?`}</T>
              <T>Travel on past days and weeks changes, also where you set one visit on its own. A report you’ve already sent stays as it was.</T>
              <Row gap={8} style={{ flexWrap: 'wrap' }}><Button title="Change them" kind="secondary" style={{ flexGrow: 1 }} onPress={() => travel(restateSaved)} /><Button title="Leave them" kind="ghost" style={{ flexGrow: 1 }} onPress={() => setSure(false)} /></Row>
            </View>
          ) : null}
        </View>
        {asking ? <TravelAsk who={asking.who} scopes={[asking.who ? 'who' : 'all']} value={asking.who ? wayFor(p, asking.who) : p.travelPaid} onDone={(w) => travel(() => setTravelWay(w, asking.who))} onSame={asking.who ? () => travel(() => setTravelWay(null, asking.who)) : undefined} onClose={() => setAsking(null)} /> : null}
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
