import React, { useState } from 'react';
import { View } from 'react-native';
import { dayAt } from '../core/tripTime';
import { DriveMark } from '../core/workClients';
import { SORTED, dur, shortDay, timeAt } from '../core/workReport';
import { setPurpose } from '../services/journal';
import { Offer, changeTrip, sortDrives } from '../services/workReport';
import { fmtKm, useTheme } from '../theme';
import { Button, Chip, Row, T, ToggleRow } from './ui';

const both = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]), S = (who: string) => `${who}’s`;

/**
 * The trips that look like a client's, matched for the person to look over: one press keeps them all, any can be
 * switched off first, and none of it counts before that press.
 */
export function TripOffer({ offer: o, tz, onDone, onLater }: { offer: Offer; tz: string; onDone: (words: string) => void; onLater: () => void }) {
  const t = useTheme(), names = [...new Set(o.times.map((c) => c.who))].sort(), known = [...new Set([...names, ...o.drives.flatMap((x) => x.who)])].sort();
  // a trip outside the hours they entered, or one never marked as work, is only on if they switch it on
  const [on, setOn] = useState<Record<string, boolean>>({}), [rest, setRest] = useState<Record<string, string[]>>({}), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const id = (x: { id: string; span: [number, number] }) => `${x.id}|${x.span[0]}`, is = (x: Offer['drives'][number], who: string) => on[`${id(x.d)}|${who}`] ?? !x.d.outside;
  const words = (at: number, meters: number) => `${timeAt(at, tz)}, ${fmtKm(meters, 1).replace(/ /g, '\u00a0')}`, night = (at: number) => (dayAt(at, tz) !== dayAt(o.at, tz) ? shortDay(dayAt(at, tz)) : '');
  const mine = (who: string) => o.drives.filter((x) => x.fresh.includes(who));
  const save = async () => {
    setBusy(true); setFailed(false);
    try {
      const sorted: Parameters<typeof sortDrives>[0] = [];
      for (const x of o.drives) {
        const who = x.who.filter((w) => !x.fresh.includes(w) || is(x, w));
        if (x.d.outside && !x.fresh.some((w) => is(x, w))) continue; // not said to be anybody's: left as it was
        const sort: DriveMark['sort'] = who.length || x.sort !== 'with' ? x.sort : 'between';
        sorted.push({ id: x.d.id, span: x.d.span, mark: { sort, ...(who.length ? { who } : {}) } });
      }
      for (const d of o.rest) { const who = rest[id(d)] ?? []; sorted.push({ id: d.id, span: d.span, mark: { sort: d.guess.sort, ...(who.length ? { who } : {}) } }); }
      for (const x of o.unmarked) if (on[x.row.id]) {
        if (x.job) await changeTrip(x.row.id, { job: x.job });
        await setPurpose(x.row.id, 'work'); sorted.push({ id: x.row.id, span: [x.row.started_at, x.row.ended_at!], mark: { sort: x.sort, who: x.who } });
      }
      await sortDrives(sorted, o.times.map((c) => c.id));
      onDone('Saved. You can change any in “Sort my driving”.');
    } catch { setFailed(true); setBusy(false); }
  };
  return (
    <View style={{ padding: 16, gap: 12, borderRadius: 18, borderWidth: 2, borderColor: t.primary }}>
      <T variant="h2">{shortDay(dayAt(o.at, tz))}</T>
      {names.map((who) => { const list = mine(who); return list.length ? (
        <View key={who}>
          <T style={{ fontWeight: '700' }}>{list.length === 1 ? `This trip looks like ${S(who)}` : `These ${list.length} trips look like ${S(who)}`}</T>
          {list.map((x) => { const others = x.who.filter((w) => w !== who && (!x.fresh.includes(w) || is(x, w))); return (
            <ToggleRow key={id(x.d)} title={words(x.d.span[0], x.d.meters)} subtitle={[night(x.d.span[0]), dur(x.d.ms), others.length ? `Also ${both(others.map(S))}` : '', x.sort === 'home' ? 'To or from home' : '', x.d.outside ? 'Outside your hours' : ''].filter(Boolean).join(' · ')} value={is(x, who)} onChange={(v) => setOn((y) => ({ ...y, [`${id(x.d)}|${who}`]: v }))} />
          ); })}
        </View>
      ) : null; })}
      {o.rest.length ? (
        <View style={{ gap: 10 }}>
          <T style={{ fontWeight: '700' }}>{o.rest.length === 1 ? 'This one doesn’t look like a client’s' : 'These don’t look like a client’s'}</T>
          {o.rest.map((d) => { const who = rest[id(d)] ?? []; return (
            <View key={id(d)} style={{ gap: 6 }}>
              <T>{words(d.span[0], d.meters)}</T><T variant="small">{[night(d.span[0]), dur(d.ms), SORTED[d.guess.sort]].filter(Boolean).join(' · ')}</T>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>{known.map((n) => <Chip big key={n} label={S(n)} spoken={`${words(d.span[0], d.meters)} was for ${n}`} selected={who.includes(n)} onPress={() => setRest((y) => ({ ...y, [id(d)]: who.includes(n) ? who.filter((w) => w !== n) : [...who, n].sort() }))} />)}</Row>
            </View>
          ); })}
        </View>
      ) : null}
      {o.unmarked.length ? (
        <View>
          <T style={{ fontWeight: '700' }}>{o.unmarked.length === 1 ? 'You haven’t said this trip was work. Was it?' : 'You haven’t said these trips were work. Were they?'}</T>
          {o.unmarked.map((x) => <ToggleRow key={x.row.id} title={words(x.row.started_at, x.meters)} subtitle={[night(x.row.started_at), dur(x.ms), `Marks it as work, for ${both(x.who)}`].filter(Boolean).join(' · ')} value={!!on[x.row.id]} onChange={(v) => setOn((y) => ({ ...y, [x.row.id]: v }))} />)}
        </View>
      ) : null}
      <T variant="small">{`Switch off any that are wrong. Nothing counts until you press this.${o.drives.some((x) => x.who.length > 1) ? ' A trip for two counts for each, and once in your total.' : ''}`}</T>
      {failed ? <T color={t.danger}>That didn’t save. Please try again.</T> : null}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Button title="Yes, that’s right" icon="checkmark" kind="secondary" style={{ flexGrow: 1 }} loading={busy} disabled={busy} onPress={save} />
        <Button title="Not now" kind="ghost" style={{ flexGrow: 1 }} disabled={busy} onPress={onLater} />
      </Row>
    </View>
  );
}
