import React from 'react';
import { Pressable, View } from 'react-native';
import { radius, useTheme } from '../theme';
import { T } from './ui';

/** Under a place search: "Is it one of these?", what went wrong, and other spellings to look up if the person asks. */
export function SearchHelp({ note, offline, spellings, onRetry, onSpelling, pad = 0 }: {
  note: string | null; offline?: boolean; spellings: string[]; onRetry: () => void; onSpelling: (s: string) => void; pad?: number;
}) {
  return (
    <View>
      <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: pad, paddingTop: note ? 10 : 0 }}>
        {note ? <T variant="small">{note}</T> : null}
      </View>
      {offline || spellings.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: pad, paddingTop: 10 }}>
          {offline ? <Try label="Try again" onPress={onRetry} /> : null}
          {spellings.map((s) => <Try key={s} label={`Search ${s}`} onPress={() => onSpelling(s)} />)}
        </View>
      ) : null}
    </View>
  );
}

function Try({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1, borderColor: t.border, backgroundColor: t.card }, pressed && { opacity: 0.7 }]}>
      <T variant="small" style={{ fontWeight: '800', color: t.text }}>{label}</T>
    </Pressable>
  );
}
