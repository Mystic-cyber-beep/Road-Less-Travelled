import { router } from 'expo-router';
import React from 'react';
import { hasVoice, useChosenVoice } from '../services/voice';
import { ListItem } from './ui';

/** The way in to choosing the voice directions are spoken in (app/nav/voice.tsx). Nothing where this build has no voice. */
export function VoiceRow() {
  const mine = useChosenVoice();
  return hasVoice() ? <ListItem icon="volume-high" title="Voice for directions" subtitle={mine?.title ?? 'My phone’s voice'} onPress={() => router.push('/nav/voice')} /> : null;
}
