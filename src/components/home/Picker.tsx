import React from 'react';
import { View } from 'react-native';
import { HOME_LOOKS, setHomeLook, useHomeLook } from '../../services/homeLook';
import { Chip, T } from '../ui';

/** Which Home to try: for test builds, until one is chosen. */
export function HomeLookPicker() {
  const look = useHomeLook();
  return (
    <View style={{ alignSelf: 'stretch', gap: 8, marginVertical: 18 }}>
      <T style={{ fontWeight: '800' }}>Home page to try</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{HOME_LOOKS.map(([k, name]) => <Chip key={k} label={name} selected={look === k} onPress={() => { setHomeLook(k).catch(() => {}); }} />)}</View>
    </View>
  );
}
