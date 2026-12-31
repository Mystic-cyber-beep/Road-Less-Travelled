import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { drivesMissingRoads, stopRoadsAgain, workRoadsAgain } from '../services/roadsAgain';
import { useApp } from '../state/store';
import { Button, Card, Section, T } from './ui';

/** Only there when drives list roads that aren't lit: for nearly everybody it never is. */
export function RoadsAgain() {
  const [drives, setDrives] = useState(0), [doing, setDoing] = useState<string | null>(null), [said, setSaid] = useState<string | null>(null);
  const recording = useApp((s) => !!s.recording);
  useFocusEffect(useCallback(() => { drivesMissingRoads().then(setDrives).catch(() => {}); return stopRoadsAgain; }, []));
  const go = async () => {
    setSaid(null); setDoing('Starting…');
    try {
      const r = await workRoadsAgain(setDoing);
      const lit = r.roads ? 'Your roads are lit again.' : r.stopped || r.waiting ? '' : 'Nothing more could be found.';
      setSaid([lit, r.waiting ? `${r.waiting === 1 ? 'One drive waits' : `${r.waiting} drives wait`} for reception. Try again when you’re connected.` : '',
        r.lost ? 'A few roads have changed on the map since, and couldn’t be found.' : '', r.stopped === 'recording' ? 'It stopped because a trip is being recorded. Try again after it.' : r.stopped === 'asked' ? 'Stopped. It carries on from here next time.' : ''].filter(Boolean).join(' '));
      setDrives(await drivesMissingRoads());
    } catch { setSaid('Something went wrong. Nothing was lost: try again.'); } finally { setDoing(null); }
  };
  if (!drives && !said && !doing) return null;
  return (
    <Section title="Roads that aren’t lit">
      <Card style={{ gap: 10 }}>
        {drives ? <T variant="small">{drives === 1 ? 'One of your drives has' : `${drives} of your drives have`} roads that aren’t lit on your map. They can be worked out again from your backup and your drives. Nothing is removed, and your drives stay as they are.</T> : null}
        {said ? <T>{said}</T> : null}
        {doing ? <T>{doing} Keep the app open.</T> : recording && drives ? <T variant="small">You can do this once your trip has finished recording.</T> : null}
        {doing ? <Button title="Stop" kind="secondary" onPress={stopRoadsAgain} /> : drives ? <Button title="Work my roads out again" icon="refresh" disabled={recording} onPress={go} /> : null}
      </Card>
    </Section>
  );
}
