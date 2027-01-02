import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { VoiceState } from '../../modules/rlt-voice';
import { heardWords, known, quiet } from '../core/voiceWords';
import { Where, hasVoice, hasWhere, hearIt, hush, placeFor, setWhere, useChosenVoice, useWhere, voiceState } from '../services/voice';
import { Button, Chip, ListItem, Row, T } from './ui';

/** The voice directions are spoken in (app/nav/voice.tsx), where it comes out, and a way to hear it before leaving. Nothing where this build has no voice. */
export function VoiceRow({ walk = false, onAnswer }: { walk?: boolean; /** what came of Hear it is there to read, under the button */ onAnswer?: () => void }) {
  const voice = useChosenVoice(), mine = useWhere(), [s, setS] = useState<VoiceState | null>(null), [told, setTold] = useState<string | null>(null), [busy, setBusy] = useState(false), mineNow = useRef(0);
  useFocusEffect(useCallback(() => {
    let on = true;
    const look = () => { voiceState().then((x) => { if (on) setS(x); }); };
    if (!hasWhere()) return;
    look();
    const t = setInterval(look, 3000); // plugged in, or turned up, while this page is open
    return () => { on = false; clearInterval(t); };
  }, []));
  useEffect(() => { if (told) onAnswer?.(); }, [told]);
  if (!hasVoice()) return null;
  const ios = Platform.OS === 'ios', at = placeFor(mine, s, walk, ios), low = known(at, s) ? quiet(s) : s?.silent ? quiet(s) : null;
  const hear = async () => {
    const n = ++mineNow.current;
    setBusy(true); setTold(null);
    const words = await hearIt(walk).then((r) => heardWords(r, ios), () => null);
    if (n === mineNow.current) { setBusy(false); setTold(words); }
  };
  const pick = (w: Where) => { mineNow.current++; hush(); setBusy(false); setTold(null); setWhere(w).catch(() => {}); };
  return (
    <View>
      <ListItem icon="volume-high" title="Voice for directions" subtitle={voice?.title ?? 'My phone’s voice'} onPress={() => router.push('/nav/voice')} />
      <View style={{ gap: 8, paddingBottom: 12 }}>
        {hasWhere() && !walk ? (
          <View style={{ gap: 8 }}>
            <T style={{ fontWeight: '700' }}>Where it speaks</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Chip big label="This phone" spoken="Speak from this phone" icon="phone-portrait" selected={at === 'phone'} onPress={() => pick('phone')} />
              <Chip big label="Car" spoken="Speak from the car" icon="car" selected={at === 'car'} onPress={() => pick('car')} />
            </Row>
            <T variant="small">{at === 'phone' ? 'From the phone’s own speaker, whatever the car is playing.' : 'Through the car’s speakers. Some cars stay silent while their radio is on.'}</T>
          </View>
        ) : null}
        <Button title={busy ? 'Speaking' : 'Hear it'} label="Hear it: says one direction" icon="play" kind="secondary" disabled={busy} style={{ alignSelf: 'flex-start' }} onPress={() => { hear(); }} />
        {told ?? low ? <View accessibilityLiveRegion="polite"><T>{told ?? low}</T></View> : null}
      </View>
    </View>
  );
}
