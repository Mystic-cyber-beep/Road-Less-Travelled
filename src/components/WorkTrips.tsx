import React, { useState } from 'react';
import { View } from 'react-native';
import { dayAt } from '../core/tripTime';
import { HomePaid, SharedRule, homeKnown } from '../core/workClients';
import { Clash, SORTED, clashDays, clashWords, dur, shortDay, timeAt } from '../core/workReport';
import { setPurpose } from '../services/journal';
import { Offer, answersOf, changeTrip, sortDrives, startsOn, switchOf } from '../services/workReport';
import { fmtKm, radius, useTheme } from '../theme';
import { Button, Chip, Row, T, ToggleRow } from './ui';

const both = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]), S = (who: string) => `${who}’s`;

/** Asked once, the first time a drive to or from home is offered. It can be changed under "What it shows". */
export function HomePaidAsk({ value, onChange }: { value?: HomePaid; onChange: (v: HomePaid) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <T style={{ fontWeight: '700' }}>Does your work pay for driving to and from home?</T>
      <View accessibilityRole="radiogroup"><Row gap={8} style={{ flexWrap: 'wrap' }}>{([['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']] as const).map(([k, l]) => <Chip big key={k} label={l} spoken={`${l}. Does your work pay for driving to and from home?`} selected={value === k} onPress={() => onChange(k)} />)}</Row></View>
    </View>
  );
}

/** Asked once, the first time two clients overlap. Nobody is taken for one or the other. It can be changed under "What it shows". */
/** Two spellings of a name were saved before we took them for one person. Asked, never joined for them. */
export function TwinAsk({ names, onSame, onApart }: { names: string[]; onSame: () => void; onApart: () => void }) {
  return (
    <View style={{ gap: 10 }}>
      <T style={{ fontWeight: '700' }}>{`Are ${both(names.map((n) => `“${n}”`))} the same person?`}</T>
      <T variant="small">Same person puts their times together under one number. Until you say, time they share isn’t paid twice.</T>
      <Row gap={8} style={{ flexWrap: 'wrap' }}><Button title="Same person" kind="secondary" style={{ flexGrow: 1 }} onPress={onSame} /><Button title="Different people" kind="secondary" style={{ flexGrow: 1 }} onPress={onApart} /></Row>
    </View>
  );
}

/** Hours that can't both be right. Which is, only they know: nothing here chooses. */
export function ClashAsk({ clash, onDay, here }: { clash: Clash; onDay?: (day: string) => void; /** the hours themselves are on this page */ here?: boolean }) {
  const t = useTheme(), days = clashDays({ clash });
  return days.length ? (
    <View style={{ padding: 16, gap: 10, borderRadius: radius.lg, borderWidth: 2, borderColor: t.accentText }}>
      <T style={{ fontWeight: '700' }}>Please check these hours</T>
      {clashWords({ clash }).map((w) => <T key={w}>{w}</T>)}
      <T variant="small">{`Only you know which is right. Change or remove one before you send this.${onDay || here ? '' : ' Open that day in your work report to fix it.'}`}</T>
      {onDay ? days.map((d) => <Button key={d} title={`Look at ${shortDay(d)}`} icon="time-outline" kind="secondary" onPress={() => onDay(d)} />) : null}
    </View>
  ) : null;
}
export function OverlapAsk({ value, onChange }: { value?: SharedRule; onChange: (v: SharedRule) => void }) {
  const ask = 'When two clients overlap, are you paid for both?';
  return (
    <View style={{ gap: 8 }}>
      <T style={{ fontWeight: '700' }}>{ask}</T>
      <View accessibilityRole="radiogroup"><Row gap={8} style={{ flexWrap: 'wrap' }}>{([['each', 'Yes, for both'], ['once', 'No, once']] as const).map(([k, l]) => <Chip big key={k} label={l} spoken={`${l}. ${ask}`} selected={value === k} onPress={() => onChange(k)} />)}</Row></View>
    </View>
  );
}

/**
 * The trips that look like a client's, matched for the person to look over: one press keeps them all, any can be
 * switched off first, and none of it counts before that press.
 */
export function TripOffer({ offer: o, tz, homePaid, onHomePaid, onDone, onLater }: { offer: Offer; tz: string; homePaid?: HomePaid; onHomePaid: (v: HomePaid) => void; onDone: (words: string) => void; onLater: () => void }) {
  const t = useTheme(), names = [...new Set(o.times.map((c) => c.who))].sort(), known = [...new Set([...names, ...o.drives.flatMap((x) => x.who)])].sort();
  // a trip outside the hours they entered, or one never marked as work, is only on if they switch it on
  const [on, setOn] = useState<Record<string, boolean>>({}), [rest, setRest] = useState<Record<string, string[]>>({}), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const [asked] = useState(!homePaid), id = (d: Offer['rest'][number]) => switchOf(d, ''), is = (x: Offer['drives'][number], who: string) => on[switchOf(x.d, who)] ?? startsOn(x, homePaid);
  const home = (x: Offer['drives'][number], who: string) => (x.sort !== 'home' ? '' : `To or from home${is(x, who) || on[switchOf(x.d, who)] != null ? '' : homeKnown(homePaid) ? ', which your work doesn’t pay for' : '. Off until you know if it’s paid'}`);
  const words = (at: number, meters: number) => `${timeAt(at, tz)}, ${fmtKm(meters, 1).replace(/ /g, '\u00a0')}`, night = (at: number) => (dayAt(at, tz) !== dayAt(o.at, tz) ? shortDay(dayAt(at, tz)) : '');
  const mine = (who: string) => o.drives.filter((x) => x.fresh.includes(who));
  const save = async () => {
    setBusy(true); setFailed(false);
    try {
      const { sorted, looked, open } = answersOf(o, homePaid, on, rest);
      for (const x of o.unmarked) if (on[x.row.id]) { if (x.job) await changeTrip(x.row.id, { job: x.job }); await setPurpose(x.row.id, 'work'); }
      await sortDrives(sorted, looked, open);
      onDone(Object.values(open).includes('unsure') ? 'Saved. Drives to and from home aren’t sorted yet.' : 'Saved. You can change any in “Sort my driving”.');
    } catch { setFailed(true); setBusy(false); }
  };
  return (
    <View style={{ padding: 16, gap: 12, borderRadius: 18, borderWidth: 2, borderColor: t.primary }}>
      <T variant="h2">{shortDay(dayAt(o.at, tz))}</T>
      {asked && o.drives.some((x) => x.sort === 'home') ? <HomePaidAsk value={homePaid} onChange={onHomePaid} /> : null}
      {names.map((who) => { const list = mine(who); return list.length ? (
        <View key={who}>
          <T style={{ fontWeight: '700' }}>{list.length === 1 ? `This trip looks like ${S(who)}` : `These ${list.length} trips look like ${S(who)}`}</T>
          {list.map((x) => { const others = x.who.filter((w) => w !== who && (!x.fresh.includes(w) || is(x, w))); return (
            <ToggleRow key={id(x.d)} title={words(x.d.span[0], x.d.meters)} subtitle={[night(x.d.span[0]), dur(x.d.ms), others.length ? `Also ${both(others.map(S))}` : '', home(x, who), x.d.outside ? 'Outside your hours' : ''].filter(Boolean).join(' · ')} value={is(x, who)} onChange={(v) => setOn((y) => ({ ...y, [switchOf(x.d, who)]: v }))} />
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
