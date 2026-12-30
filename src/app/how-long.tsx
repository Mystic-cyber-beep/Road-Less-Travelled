import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLightStatusBar } from '../components/brand';
import { AddFirstPhoto, PictureBehind, Shown, WordShade, useBehind } from '../components/PlacePicture';
import { spotAbove } from '../core/placePoster';
import { Button, Row, T, BigTitle } from '../components/ui';
import { fmtBudget } from '../core/outings';
import { firstBackBy, minutesLeft, roughly, stepBackBy } from '../core/headBack';
import { clock } from '../core/live';
import { useDriverLocked } from '../hooks/useDriverLocked';
import { getHere, noLocationReason } from '../services/exploreActions';
import { EARLY, Fits, FitsAnswer, fitsNear, forgetReminder, headBack, remindMe, stillFits, useHeadBack } from '../services/howLong';
import { openDirections } from '../services/navigation';
import { directionsTo } from '../services/placeActions';
import { toast } from '../state/store';
import { Theme, useTheme } from '../theme';
import { placeParam } from '../services/placeGallery';

const TIMES = [{ m: 30, label: '30 min' }, { m: 60, label: '1 hour' }, { m: 120, label: '2 hours' }, { m: 240, label: '4 hours' }];

/** One question, then only what truly fits from here, there and back. */
export default function HowLong() {
  const t = useTheme(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  useLightStatusBar();
  const locked = useDriverLocked(), reminder = useHeadBack();
  const [picked, setPicked] = useState<number | 'by' | null>(null);
  const [by, setBy] = useState(() => firstBackBy(Date.now() + 90 * 60_000));
  const [deadline, setDeadline] = useState<number | null>(null);
  const [answer, setAnswer] = useState<FitsAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const asked = useRef(0);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 20_000); return () => { clearInterval(id); asked.current++; }; }, []);

  const find = useCallback(async (until: number) => {
    const mine = ++asked.current;
    setDeadline(until); setAnswer(null); setProblem(null); setNow(Date.now());
    try {
      const here = await getHere(), a = here ? await fitsNear(here, minutesLeft(until, Date.now())) : null;
      if (mine !== asked.current) return;
      if (a) setAnswer(a); else setProblem(`${await noLocationReason()} We need it to work out what’s in reach.`);
    } catch { if (mine === asked.current) setProblem('Something went wrong looking for places. Please try again.'); }
  }, []);
  const pick = (m: number) => { setPicked(m); find(Date.now() + m * 60_000); };
  const again = () => { asked.current++; setPicked(null); setDeadline(null); setAnswer(null); setProblem(null); };

  const left = deadline ? minutesLeft(deadline, now) : 0;
  const shown = deadline ? Math.ceil((deadline - now) / 60_000) : 0; // said as they said it; the fitting uses whole minutes, rounded down
  const list = (answer?.list ?? []).filter((f) => stillFits(f, left));
  const words = { color: t.headerText, fontSize: 17, lineHeight: 24 } as const;
  const title = locked ? 'Eyes on the road' : !deadline ? 'How long have you got?' : problem ? 'Where are you?' : !answer ? 'Looking close by' : list.length ? `Back by ${clock(deadline).replace(/\s/g, '\u00a0')}` : left < 20 ? 'Time’s nearly up' : 'Nothing we’d rush';

  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <ScrollView key={deadline ? 'answer' : 'ask'} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: insets.top + 76, paddingBottom: insets.bottom + 28, gap: 14, justifyContent: deadline && !locked ? 'flex-start' : 'flex-end' }}>
        <BigTitle color={t.headerText} max={64}>{title}</BigTitle>
        {locked ? <T style={words}>Have a look once you’re parked.</T> : !deadline ? (
          <>
            <T style={{ ...words, marginBottom: 6 }}>We’ll find places near you that fit, with time to get there, look around and get back.</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {TIMES.map((x) => <Tile key={x.m} testID={`time-${x.m}`} t={t} label={x.label} onPress={() => pick(x.m)} />)}
            </View>
            {picked === 'by' ? (
              <View style={{ borderRadius: 22, backgroundColor: t.card, padding: 14, gap: 12 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Step t={t} icon="remove" label="Earlier" onPress={() => setBy((x) => stepBackBy(x, -1, Date.now()))} />
                  <View style={{ flex: 1 }} accessible accessibilityLiveRegion="polite" accessibilityLabel={`Back by ${clock(by)}`}><T variant="small" center>Back by</T><T center cap={1.3} style={{ fontFamily: 'Barlow_700Bold', fontSize: 34, lineHeight: 40 }}>{clock(by)}</T></View>
                  <Step t={t} icon="add" label="Later" onPress={() => setBy((x) => stepBackBy(x, 1, Date.now()))} />
                </Row>
                <Button title="Find places" kind="cta" size="lg" onPress={() => find(Math.max(by, firstBackBy(Date.now())))} />
              </View>
            ) : <Tile t={t} wide label="Be back by a time" onPress={() => { setBy(firstBackBy(Date.now() + 90 * 60_000)); setPicked('by'); }} />}
          </>
        ) : problem ? <><T style={words}>{problem}</T><Button title="Try again" icon="refresh" kind="cta" size="lg" onPress={() => find(deadline)} /></>
          : !answer ? <ActivityIndicator color={t.headerText} style={{ alignSelf: 'flex-start' }} />
            : (
              <>
                <T style={words}>{list.length ? `${fmtBudget(shown)} from now. ${list.length === 1 ? 'This one fits' : `These ${list.length} fit`}, there and back, with a little to spare.`
                  : answer.next ? `We’ve nothing checked near here that fits ${fmtBudget(shown)} there and back. The closest is ${answer.next.gem.place.name}, and it needs about ${roughly(answer.next.gem.fit.totalMin)} in all.`
                    : 'We only show places somebody has read up on, and none near here fits yet. A street you’ve never been down might.'}</T>
                {answer.dark ? <T style={words}>It will be dark, so we’ve left out walks, parks and gardens.</T> : null}
                {list.map((f) => <FitCard key={f.gem.place.id} f={f} deadline={deadline} width={width - 40} tall={Math.round(Math.min(480, Math.max(340, height * 0.56)))}
                  on={reminder?.id === f.gem.place.id && reminder.at === headBack(f, deadline)} onRemind={async (on) => {
                    if (!on) { await forgetReminder(); return; }
                    const at = headBack(f, deadline);
                    if (await remindMe({ id: f.gem.place.id, name: f.gem.place.name ?? 'here', at })) toast(`We’ll remind you at ${clock(at - EARLY)}`, 'alarm');
                    else toast('Your phone won’t allow reminders from this app. You can change that in its settings.', 'alert-circle');
                  }} />)}
                <Pressable onPress={() => router.push('/new-street')} accessibilityRole="button" accessibilityLabel="A street you’ve never been down" style={({ pressed }) => [{ minHeight: 64, borderRadius: 22, backgroundColor: t.cta, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 12 }, pressed && { opacity: 0.88 }]}>
                  <Ionicons name="footsteps" size={24} color={t.ctaText} /><T cap={1.4} style={{ flex: 1, color: t.ctaText, fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 24 }}>A street you’ve never been down</T><Ionicons name="chevron-forward" size={22} color={t.ctaText} />
                </Pressable>
                <Link t={t} title="Change the time" onPress={again} />
                <Link t={t} title="Another area, or a 4WD" onPress={() => router.push('/gem-nearby')} />
                {list.length ? <T style={{ color: t.headerText }}>Times are worked out from distance, with some added, not from a route. Traffic, roadworks and how long you linger can change them, so check the drive home in your maps app before you set off, and check opening times, weather and tides.</T> : null}
              </>
            )}
      </ScrollView>
      <Row style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingTop: insets.top + 8, paddingBottom: 8, paddingHorizontal: 16, backgroundColor: t.header }} gap={10}>
        <Pressable onPress={() => (deadline && !locked ? again() : router.canGoBack() ? router.back() : router.dismissTo('/'))} accessibilityRole="button" accessibilityLabel={deadline ? 'Back to the times' : 'Back'} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        {reminder && !locked ? (
          <Pressable onPress={() => { forgetReminder(); toast('Reminder off', 'alarm-outline'); }} accessibilityRole="button" accessibilityLabel={`Head back from ${reminder.name} by ${clock(reminder.at)}. Reminder on. Turn it off`}
            style={{ flex: 1, minHeight: 48, borderRadius: 24, backgroundColor: t.card, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
            <Ionicons name="alarm" size={20} color={t.primary} /><T cap={1.4} style={{ flex: 1, fontWeight: '800' }}>{`Head back by ${clock(reminder.at)}`}</T><Ionicons name="close" size={20} color={t.muted} />
          </Pressable>
        ) : null}
      </Row>
    </View>
  );
}

const Tile = ({ t, label, onPress, wide, testID }: { testID?: string; t: Theme; label: string; onPress: () => void; wide?: boolean }) => (
  <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ minHeight: wide ? 60 : 84, borderRadius: 22, backgroundColor: wide ? t.card : t.cta, alignItems: 'center', justifyContent: 'center', padding: 10 }, wide ? null : { flexBasis: '45%', flexGrow: 1 }, pressed && { opacity: 0.85 }]}>
    <T cap={1.3} center style={{ color: wide ? t.text : t.ctaText, fontFamily: 'Barlow_700Bold', fontSize: wide ? 20 : 27, lineHeight: wide ? 25 : 32 }}>{label}</T>
  </Pressable>
);
const Step = ({ t, icon, label, onPress }: { t: Theme; icon: 'add' | 'remove'; label: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={26} color={t.text} /></Pressable>
);
const Link = ({ t, title, onPress }: { t: Theme; title: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><T center style={{ color: t.headerText, fontWeight: '800', textDecorationLine: 'underline' }}>{title}</T></Pressable>
);

function FitCard({ f, deadline, width, tall, on, onRemind }: { f: Fits; deadline: number; width: number; tall: number; on: boolean; onRemind: (on: boolean) => void }) {
  const t = useTheme(), [more, setMore] = useState(false), [shown, setShown] = useState<Shown>('drawn'), [broken, setBroken] = useState(false), photo = broken ? null : f.photo, [box, setBox] = useState(tall), [words, setWords] = useState(tall * 0.45), b = useBehind(photo, photo ? 'photo' : shown);
  const { gem } = f, name = gem.place.name ?? '', p = gem.fit.parts, at = clock(headBack(f, deadline));
  const parts = [`${fmtBudget(p.drive)} driving${gem.place.route ? ', the road itself included' : ''}`, p.walk ? `${fmtBudget(p.walk)} walking` : '', p.stay ? `${fmtBudget(p.stay)} to look around` : ''].filter(Boolean).join(', ');
  // on a poster these are across the picture; under a photo they are on the card, because nothing is written on photos
  const told = (ink: string, strong: string) => (
    <>
      <View accessible accessibilityRole="header" accessibilityLabel={`${name}. About ${roughly(gem.fit.totalMin)} in all. ${f.line}`} style={{ gap: 6 }}>
        <T cap={1.4} style={{ color: strong, fontWeight: '800', fontSize: 17 }}>{`About ${roughly(gem.fit.totalMin)} in all${f.dark ? ', in the dark' : ''}`}</T>
        <BigTitle color={ink} max={52} width={width - 36}>{name}</BigTitle>
        <T cap={1.7} style={{ color: ink, fontSize: 16, lineHeight: 22, fontWeight: '600' }}>{f.line}</T>
      </View>
      {photo ? null : <AddFirstPhoto place={gem.place} />}
      <Pressable disabled={!b.link} onPress={() => b.link && Linking.openURL(b.link).catch(() => {})} accessibilityRole={b.link ? 'link' : 'text'} accessibilityLabel={`${b.credit}${b.linkLabel}`} style={{ minHeight: 48, justifyContent: 'center' }}>
        <T cap={1.4} style={{ color: ink, fontSize: 11.5, lineHeight: 15 }}>{b.credit}</T>
      </Pressable>
    </>
  );
  return (
    <View style={{ borderRadius: 26, overflow: 'hidden', backgroundColor: t.card }}>
      {photo ? (
        <View>
          <Image source={photo.asset ?? { uri: photo.uri }} style={{ width, height: Math.round(tall * 0.62) }} contentFit="cover" cachePolicy="disk" transition={200} onError={() => setBroken(true)}
            accessible accessibilityRole="image" accessibilityLabel={`Photo of ${name}${photo.caption ? `. ${photo.caption}` : ''}`} />
          <View style={{ paddingHorizontal: 18, paddingTop: 16, gap: 8 }}>{told(t.text, t.primary)}</View>
        </View>
      ) : (
        <View onLayout={(e) => setBox(Math.round(e.nativeEvent.layout.height))} style={{ minHeight: tall, justifyContent: 'flex-end' }}>
          <PictureBehind place={gem.place} photo={null} width={width} height={box} spot={spotAbove(box, words)} onShown={setShown} />
          <WordShade shade={b.shade} shown={shown} height={box} words={words} />
          <View onLayout={(e) => setWords(Math.round(e.nativeEvent.layout.height))} style={{ marginTop: 170, padding: 18, gap: 8 }}>{told('#fff', '#fff')}</View>
        </View>
      )}
      <View style={{ padding: 14, gap: 6 }}>
        <Pressable onPress={() => (gem.arrival && !gem.place.route ? openDirections(gem.arrival.lonlat, { names: [name], arrival: gem.arrival.label, place: placeParam(gem.place) }) : directionsTo(gem.place))} accessibilityRole="button" accessibilityLabel={`Take me there: ${name}`} accessibilityHint="Opens directions in your maps app"
          style={({ pressed }) => [{ minHeight: 60, borderRadius: 18, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, padding: 10 }, pressed && { opacity: 0.88 }]}>
          <Ionicons name="navigate" size={22} color={t.ctaText} /><T cap={1.3} center style={{ color: t.ctaText, fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25, flexShrink: 1 }}>Take me there</T>
        </Pressable>
        <Pressable onPress={() => onRemind(!on)} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={`Head back by ${at}. Remind me`} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
          <View style={{ flex: 1 }}><T style={{ fontWeight: '800', fontSize: 17 }}>{`Head back by ${at}`}</T><T variant="small">{on ? 'We’ll remind you 5 minutes before' : 'Remind me'}</T></View>
          {/* drawn, not a real switch: a control inside a control can't be reached on iPhone */}
          <View pointerEvents="none" style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: on ? t.primary : t.muted, alignItems: on ? 'flex-end' : 'flex-start' }}><View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.card }} /></View>
        </Pressable>
        <Pressable onPress={() => setMore((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityLabel={`Before you go to ${name}`} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
          <T style={{ flex: 1, fontWeight: '700', color: t.primary }}>Before you go</T><Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={20} color={t.primary} />
        </Pressable>
        {more ? <View style={{ gap: 8, paddingHorizontal: 4, paddingBottom: 8 }}>
          <T>{`${parts}, and some to spare.`}</T>
          {f.dark ? <T>It will be dark while you’re there. Stay where it’s lit, and off the sand and rocks if you can’t see your way.</T> : f.sunset && f.sunset < headBack(f, deadline) ? <T>{`Sunset is about ${clock(f.sunset)}. Be back at the car before then.`}</T> : null}
          {f.notes.map((n) => <T key={n}>{n}</T>)}
          <T>{gem.arrival ? `Directions go to ${gem.arrival.label}.` : gem.place.route ? 'Directions go to the start of the road, then along it.' : 'Directions go to the place itself. We haven’t checked where to park.'}</T>
        </View> : null}
      </View>
    </View>
  );
}
