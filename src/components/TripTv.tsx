import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { cardShadow, radius, useTheme } from '../theme';
import { IconButton, Row, T } from './ui';

/**
 * TV view: the trip as it should look from the sofa, when a phone's own screen mirroring puts it on a TV.
 * Nothing is cast from here. Big words, the map, and photos or videos at the stops; the few controls go
 * away while it plays.
 */
export const TV_EDGE = 24; // many TVs cut a little off each side

/** Where and when, big enough to read across a room. */
export function TvTitle({ title, when, note, demo, top, left, maxWidth }: { title: string; when: string; note?: string; demo: boolean; top: number; left: number; maxWidth: number }) {
  const t = useTheme();
  return (
    <View accessible pointerEvents="none" style={[{ position: 'absolute', top, left, maxWidth, backgroundColor: t.overlay, borderRadius: radius.lg, paddingHorizontal: 20, paddingVertical: 12, gap: 2 }, cardShadow(t)]}>
      <T cap={1.15} numberOfLines={2} style={{ fontFamily: 'Barlow_700Bold', fontSize: 34, lineHeight: 40 }}>{title}</T>
      {when ? <T cap={1.15} style={{ fontSize: 22, lineHeight: 28, fontWeight: '700' }}>{when}</T> : null}
      {note ? <T cap={1.15} style={{ fontSize: 18, lineHeight: 24 }}>{note}</T> : null}
      {demo ? <T cap={1.15} color={t.accentText} style={{ fontSize: 15, lineHeight: 20, fontWeight: '800' }}>Made up for testing. Not a real trip.</T> : null}
    </View>
  );
}

/** Shown only while paused, or for a moment after a touch. */
export function TvControls({ playing, over, fresh, bottom, onPlay, onBack, onNext, onLeave, onHeight }: { playing: boolean; over: boolean; /** not played since TV view was opened: say how to get it onto a TV */ fresh: boolean; bottom: number; onPlay: () => void; onBack: () => void; onNext: () => void; onLeave: () => void; onHeight: (h: number) => void }) {
  const t = useTheme();
  return (
    <View pointerEvents="box-none" onLayout={(e) => onHeight(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', left: TV_EDGE, right: TV_EDGE, bottom, alignItems: 'center' }}>
      <View style={[{ backgroundColor: t.card, borderRadius: radius.lg, padding: 12, gap: 10, maxWidth: 620 }, cardShadow(t)]}>
        {fresh ? <T variant="small" color={t.text} cap={1.5}>{Platform.OS === 'ios'
          ? 'To watch on a TV, turn on Screen Mirroring in Control Centre. The TV shows just what is on this iPhone, upright and with empty sides, and any notifications too.'
          : 'To watch on a TV, turn on your phone’s own screen mirroring (Smart View on a Samsung). The TV shows just what is on this phone, and any notifications too.'}</T> : null}
        <Row gap={12} style={{ justifyContent: 'center' }}>
          <IconButton icon="play-skip-back" label="Back a stop or day" size={60} bg={t.cardAlt} onPress={onBack} />
          <Pressable onPress={onPlay} accessibilityRole="button" accessibilityLabel={over ? 'Play again' : playing ? 'Pause' : 'Play'} style={({ pressed }) => ({ width: 76, height: 76, borderRadius: 38, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
            <Ionicons name={over ? 'refresh' : playing ? 'pause' : 'play'} size={38} color={t.ctaText} style={!over && !playing ? { marginLeft: 4 } : undefined} />
          </Pressable>
          <IconButton icon="play-skip-forward" label="On to the next stop or day" size={60} bg={t.cardAlt} onPress={onNext} />
          <IconButton icon="close" label="Leave TV view" size={60} bg={t.cardAlt} onPress={onLeave} />
        </Row>
      </View>
    </View>
  );
}
