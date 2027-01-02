import { router } from 'expo-router';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { finishHere, toFinish } from '../services/finishHere';
import { useApp } from '../state/store';
import { feel } from './motion';
import { Button, Row, T } from './ui';

export interface Finishing { /** what there is to finish, by its kind only: nothing is drawn again with every position */ what: 'trip' | 'walk' | null; paused: boolean; is: 'no' | 'saving' | 'failed'; slow: boolean; save: () => void; toMap: () => void }
/**
 * One finish for the two things that were running: the trip is saved as it is on the map, and that is where they then are. Held by
 * the page itself: while it saves, the trip stops being "recorded" a moment before it is done, and the page must not change under them.
 * `gone`: the directions are put away first.
 */
export function useFinish(gone: () => void): Finishing {
  const now = useApp((s) => toFinish(s.recording)), paused = useApp((s) => s.recording?.state === 'paused');
  const [is, setIs] = useState<Finishing['is']>('no'), [slow, setSlow] = useState(false), held = useRef(now), here = useRef(true), done = useRef(false);
  if (is !== 'saving') held.current = now;
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => { if (is !== 'saving') { setSlow(false); return; } const id = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(id); }, [is]);
  const toMap = () => { gone(); router.dismissTo('/'); };
  const save = () => {
    feel.thud(); setIs('saving');
    // "Try again" can be answered twice: the first is the one. And nobody who has gone elsewhere meanwhile is taken from there
    finishHere().then((id) => { if (done.current || !here.current) return; done.current = true; toMap(); if (id) router.push(`/lit/${id}`); }, () => { if (!done.current) setIs('failed'); });
  };
  return { what: held.current, paused, is: is === 'failed' && !now ? 'no' : is, slow, save, toMap };
}
export function FinishTrip({ f, color, beside }: { f: Finishing; /** of words on this page */ color: string; /** next to "Keep recording" */ beside?: ReactNode }) {
  if (f.is === 'saving') return (
    <View accessibilityLiveRegion="polite" style={{ gap: 10, minHeight: 72, justifyContent: 'center' }}>
      <Row style={{ justifyContent: 'center' }}><ActivityIndicator color={color} /><T variant="h2" color={color}>Saving…</T></Row>
      {f.slow ? <><T variant="small" center color={color}>This is taking longer than it should. Everything recorded so far is already on this phone.</T><Button title="Try again" kind="secondary" onPress={f.save} /></> : null}
    </View>
  );
  return (
    <View style={{ gap: 8 }}>
      {f.is === 'failed' ? <View accessibilityLiveRegion="assertive"><T center color={color}>That didn’t save, so it’s still recording and nothing is lost. If your phone’s storage is full, free some space, then try again.</T></View> : null}
      <Button testID="nav-finish" title={f.is === 'failed' ? 'Try again' : `Finish and save ${f.what ?? 'trip'}`} icon="flag" size="xl" kind="cta" onPress={f.save} />
      <Row gap={8}>
        <Button testID="nav-keep" title={f.paused ? 'Leave it paused' : 'Keep recording'} kind="paper" size="lg" style={{ flex: 1, paddingHorizontal: 6 }} onPress={f.toMap} />
        {beside}
      </Row>
    </View>
  );
}
