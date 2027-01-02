import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import { AdventureMap, THEME_LABEL, heroPlace, stopPlace } from '../../components/AdventureCard';
import { PlacePhoto } from '../../components/PlacePhoto';
import { PinButton } from '../../components/PinButton';
import { StatusTag } from '../../components/brand';
import { Button, Card, Row, T } from '../../components/ui';
import { SharedAdventure, directionLegs, directionPoints, estimate, routeCautions } from '../../core/adventures';
import { REGIONS, regionOf } from '../../core/community';
import { fmtDuration } from '../../core/outings';
import { PLACE_KINDS } from '../../core/places';
import { readable } from '../../core/posterMap';
import { openDirections } from '../../services/navigation';
import { deleteDraft, getAdventure, legReached, setLegReached, toggleSavedAdventure, useAdventures } from '../../services/adventures';
import { addStop, savedOutings } from '../../services/outings';
import { placeParam } from '../../services/placeGallery';
import { startJourney } from '../../services/tracking';
import { store, toast } from '../../state/store';
import { fmtKm, useTheme } from '../../theme';

/** One shared adventure: preview the route, choose optional stops, save it, and follow it in a maps app. */
export default function AdventureScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const nav = useNavigation();
  const { saved, version } = useAdventures();
  const [a, setA] = useState<SharedAdventure | null | undefined>(undefined);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [leg, setLeg] = useState(0);
  useEffect(() => { getAdventure(id).then(setA); legReached(id).then(setLeg); }, [id, version]);
  useEffect(() => { if (a) nav.setOptions({ title: a.draft ? 'Your draft adventure' : 'Shared adventure' }); }, [a, nav]);
  if (a === undefined) return null;
  if (!a) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, padding: 20 }}>
        <Card><T>This adventure is no longer here.</T></Card>
      </View>
    );
  }
  const e = estimate(a, skip);
  const legs = directionLegs(directionPoints(a, skip));
  const hero = heroPlace(a);
  const isSaved = saved.has(a.id);
  // words in a colour made for the map: where it can't be read on this page, the nearest that can
  const ink = (c: string) => readable(c, [t.card, t.bg]), road = ink('#4E7D5B');

  const openLeg = async (i: number) => {
    if (i === 0 && !store.get().recording) {
      // optional, private: never a second journey if one is already recording (automatic or not)
      await new Promise<void>((done) => Alert.alert('Record this trip?', 'Your journey stays private on your phone, like any other. You can also let automatic recording pick it up.', [
        { text: 'Not now', style: 'cancel', onPress: () => done() },
        { text: 'Record it', onPress: async () => { const r = await startJourney('driver'); if (r.ok) toast('Recording. You can lock your phone now.', 'radio-button-on'); done(); } },
      ]));
    }
    const l = legs[i];
    await setLegReached(a.id, i);
    setLeg(i);
    openDirections(l.destination, { waypoints: l.waypoints, names: [...l.waypoints.map((_, k) => `Along the road ${k + 1}`), i === legs.length - 1 ? 'The end of the drive' : `The end of part ${i + 1}`] });
  };
  const addToOuting = async () => {
    const list = (await savedOutings()).filter((s) => !s.completedAt);
    const first = a.stops.find((s) => !(s.optional && skip.has(s.id)));
    if (!list.length || !first) { Alert.alert('No saved outings', 'Save one from “Plan a day out” first.'); return; }
    if (await addStop(list[0].id, stopPlace(first))) toast(`${first.name} added to “${list[0].outing.title}”.`, 'add-circle');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: 48 }}>
      {hero ? <PlacePhoto place={hero} width={width} height={240} /> : null}
      <View style={{ padding: 16, gap: 12 }}>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {a.draft ? <StatusTag kind="test" label="Private draft" /> : <StatusTag kind="test" label="Sample adventure" />}
          <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>{THEME_LABEL[a.theme]} · {REGIONS[regionOf(a.start.lonlat)]}</T>
        </Row>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 26, lineHeight: 32 }}>{a.title}</T>
        {legs.length ? <Row gap={14} style={{ flexWrap: 'wrap' }}>
          <Row gap={4}><Ionicons name={a.activity === 'walk' ? 'walk-outline' : 'car-outline'} size={15} color={t.muted} /><T variant="small">{a.loop ? 'Loop' : 'One way'} · about {fmtKm(e.km * 1000)}</T></Row>
          <Row gap={4} style={{ flexShrink: 1 }}><Ionicons name="time-outline" size={15} color={t.muted} /><T variant="small" style={{ flexShrink: 1 }}>about {fmtDuration(e.totalMin)} ({fmtDuration(e.moveMin)} {a.activity === 'walk' ? 'walking' : 'driving'}, {fmtDuration(e.stopMin)} at stops)</T></Row>
        </Row> : null}
        <T>{a.summary}</T>
        <AdventureMap a={a} skip={skip} width={width - 32} />
        <T variant="small" color={t.muted}>Times and distances are estimates from the route’s shape: real roads, traffic and how long you linger will change them.</T>

        <Card style={{ gap: 6 }}>
          <Row gap={8}><Ionicons name="location" size={16} color={t.text} /><T style={{ fontWeight: '700', flex: 1 }}>Start: {a.start.name}</T></Row>
          <T variant="small">{a.road}</T>
        </Card>

        {a.stops.length ? <T style={{ fontWeight: '800', fontSize: 13, letterSpacing: 1, color: t.accent }}>THE STOPS</T> : null}
        {a.stops.map((s, i) => {
          const off = !!s.optional && skip.has(s.id);
          const p = stopPlace(s);
          return (
            <Card key={s.id} style={{ padding: 0, overflow: 'hidden', opacity: off ? 0.55 : 1 }}>
              <PlacePhoto place={p} width={width - 32} height={150} />
              <View style={{ padding: 12, gap: 6 }}>
                {s.viaName ? <Row gap={6}><Ionicons name="car-sport-outline" size={14} color={road} /><T variant="small" color={road} style={{ fontWeight: '700', flex: 1 }}>Getting there: {s.viaName}</T></Row> : null}
                <Row gap={8}>
                  <T style={{ fontWeight: '800', color: ink(PLACE_KINDS[s.kind].color) }}>{i + 1}</T>
                  <T style={{ fontWeight: '800', flex: 1 }}>{s.name}</T>
                  <T variant="small">{fmtDuration(s.stopMin)}{s.onFoot ? ' on foot' : ''}</T>
                </Row>
                <T variant="small">{s.note}</T>
                <Row gap={6} style={{ flexWrap: 'wrap' }}>
                  <Button title="Photos" icon="images-outline" size="sm" kind="ghost" onPress={() => router.push({ pathname: '/place-photos', params: { p: placeParam(p) } })} />
                  {s.optional ? (
                    <Row gap={6} style={{ marginLeft: 'auto' }}>
                      <T variant="small">Include</T>
                      <Switch value={!off} accessibilityLabel={`Include ${s.name}`} onValueChange={(v) => setSkip((cur) => { const n = new Set(cur); if (v) n.delete(s.id); else n.add(s.id); return n; })} />
                    </Row>
                  ) : null}
                </Row>
              </View>
            </Card>
          );
        })}
        {a.loop && a.returnViaName ? <Row gap={6}><Ionicons name="return-down-back" size={15} color={road} /><T variant="small" color={road} style={{ fontWeight: '700', flex: 1 }}>Back to the start {a.returnViaName}</T></Row> : null}

        {routeCautions(a).length ? (
          <Card style={{ gap: 6 }}>
            <Row gap={8}><Ionicons name="alert-circle-outline" size={16} color={t.accent} /><T style={{ fontWeight: '800' }}>Before you go</T></Row>
            {routeCautions(a).map((c) => <T key={c} variant="small">• {c}</T>)}
            <T variant="small">• Access, opening hours and road conditions can change. A shared route is a suggestion, not a guarantee that it is open or safe today.</T>
          </Card>
        ) : null}

        <Card style={{ gap: 10 }}>
          <T style={{ fontWeight: '800', fontSize: 17 }}>Take me on this adventure</T>
          {legs.length ? <T variant="small">Opens your maps app with the stops and scenic stretches in order (Waze takes them one at a time). It chooses its own roads between them, so it may not follow every bend of the route above.{legs.length > 1 ? ` This route is in ${legs.length} parts: start the next part when you’ve stopped.` : ''} Set it up before you drive, and never use the phone while driving.</T> : null}
          {!legs.length ? <T variant="small">This draft has no route on it any more. It was made before the app hid the start and the end of a trip as well as it does now, and its trip is gone or too short. Everything else you wrote is still here.</T> : null}
          {legs.map((l, i) => (
            <Button key={i} title={legs.length === 1 ? 'Take me on this adventure' : `${i < leg ? '✓ ' : ''}Part ${i + 1} of ${legs.length}${i === leg ? ' (next)' : ''}`}
              icon="navigate" kind={i === leg ? 'primary' : 'secondary'} onPress={() => openLeg(i)} />
          ))}
          {/* side by side only where the whole words fit */}
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {hero ? <PinButton source={{ kind: 'route', routeId: a.id, title: a.title, place: hero }} size="md" style={{ flexGrow: 1, flexShrink: 0, minWidth: '40%' }} /> : null}
            {/* saved before My Pins: still shown so it can be taken off the old list */}
            {isSaved || !hero ? <Button title={isSaved ? 'Saved' : 'Save'} icon={isSaved ? 'pin' : 'pin-outline'} kind="secondary" style={{ flexGrow: 1, flexShrink: 0, minWidth: '40%' }}
              onPress={async () => toast((await toggleSavedAdventure(a.id)) ? 'Saved to your adventures.' : 'Removed from saved.', 'pin')} /> : null}
            {!a.line ? <Button title="Add to outing" icon="add-circle-outline" kind="secondary" style={{ width: '100%' }} onPress={addToOuting} /> : null}
          </Row>
        </Card>

        <Row gap={6}><Ionicons name="person-circle-outline" size={15} color={t.muted} /><T variant="small" color={t.muted}>{a.draft ? 'Your private draft. It stays on this phone: sharing routes publicly isn’t switched on in this test build.' : `${a.credit}: real public places and reviewed photos, written up for testing. Not a member’s post.${a.checked ? ` Route checked by a person ${new Date(a.checked).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.` : ''}`}</T></Row>
        {a.draft ? <Button title="Delete this draft" icon="trash-outline" kind="ghost" onPress={() => Alert.alert('Delete this draft?', 'Your journey itself is not affected.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: async () => { await deleteDraft(a.id); router.back(); } },
        ])} /> : null}
      </View>
    </ScrollView>
  );
}
