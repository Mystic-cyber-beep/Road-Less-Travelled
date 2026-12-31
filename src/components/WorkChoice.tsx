import React from 'react';
import { View } from 'react-native';
import { SHOW } from '../config/release';
import { usesWork } from '../core/purpose';
import { WORK_WAYS, WorkWay } from '../core/workWays';
import { savePurposePrefs } from '../services/journal';
import { useApp } from '../state/store';
import { Chip, T, ToggleRow } from './ui';

/** Work is off until somebody turns it on here. Off again hides it and deletes nothing. */
export function WorkChoice() {
  const on = useApp((s) => usesWork(s.purposePrefs));
  return (
    <View>
      <ToggleRow icon="briefcase-outline" title="I use this for work too" value={on} onChange={(work) => savePurposePrefs({ work })}
        subtitle={on ? (SHOW.workReport ? 'Your report is in Journeys, under More. Turn this off any time: nothing is deleted.' : 'You can mark trips as Work. Turn this off any time: nothing is deleted.') : 'Off unless you want it'} />
      {on && SHOW.workReport ? <WorkWays /> : null}
    </View>
  );
}

export function WorkWays() {
  const ways = useApp((s) => s.purposePrefs.ways) ?? [];
  const turn = (k: WorkWay) => savePurposePrefs({ ways: ways.includes(k) ? ways.filter((x) => x !== k) : [...ways, k] });
  return (
    <View style={{ gap: 10, paddingBottom: 12 }}>
      <T style={{ fontWeight: '700' }}>How do you work? Pick any that fit.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{WORK_WAYS.map((w) => <Chip big key={w.key} label={w.label} selected={ways.includes(w.key)} onPress={() => turn(w.key)} />)}</View>
      {ways.includes('move') ? <T variant="small">For a ride, record it as a walk. The app can’t tell the two apart yet, so the report says “on foot or by bike”.</T> : null}
    </View>
  );
}
