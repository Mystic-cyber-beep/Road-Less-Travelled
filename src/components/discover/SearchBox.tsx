import { Ionicons } from '@expo/vector-icons';
import React, { ComponentRef, RefObject } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, TextInput, View } from 'react-native';
import { LonLat } from '../../core/geo';
import { fmtKm } from '../../core/units';
import { PlaceSearch } from '../../hooks/usePlaceSearch';
import { FoundPlace, whereIs } from '../../services/placeSearch';
import { useTheme } from '../../theme';
import { SearchHelp } from '../SearchHelp';
import { Divider, T } from '../ui';

/** The one search box: any place in the world. Beside it, the way back to the places near them. */
export function SearchBox({ box, q, name, busy, typing, finding, onType, onFocus, onSearch, onClear, onHere }: { box: RefObject<ComponentRef<typeof TextInput> | null>; q: string; /** where the map is looking, when they chose somewhere */ name: string | null; busy: boolean; typing: boolean; finding: boolean; onType: (s: string) => void; onFocus: () => void; onSearch: () => void; onClear: () => void; onHere: () => void }) {
  const t = useTheme(), full = typing || !!name;
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 60, borderRadius: 18, backgroundColor: t.card, paddingLeft: 14, gap: 8 }}>
      <Ionicons name="search" size={21} color={t.primary} />
      <TextInput ref={box} testID="discover-search" value={typing ? q : name ?? ''} onChangeText={onType} onFocus={onFocus} onSubmitEditing={() => { Keyboard.dismiss(); onSearch(); }}
        placeholder="Search the world" placeholderTextColor={t.muted} accessibilityLabel="Search any place in the world" autoCorrect={false} returnKeyType="search" maxFontSizeMultiplier={1.12}
        style={{ flex: 1, minWidth: 0, color: t.text, fontSize: 17, fontWeight: '600', paddingVertical: 10 }} />
      {busy || finding ? <View style={{ width: 48, alignItems: 'center' }}><ActivityIndicator color={t.primary} accessibilityLabel={busy ? 'Searching' : 'Finding where you are'} /></View> : (
        <Pressable onPress={full ? onClear : onHere} accessibilityRole="button" accessibilityLabel={full ? 'Clear, and show places near me' : 'Show places near me'} style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Ionicons name={full ? 'close' : 'locate'} size={23} color={t.primary} />
        </Pressable>
      )}
    </View>
  );
}

/** What was found, over the rest of the page while they type. */
export function Results({ s, me, foot, onPick, onSpelling }: { s: PlaceSearch; me: LonLat | null; foot: number; onPick: (p: FoundPlace) => void; onSpelling: (w: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.bg }}>
      <SearchHelp pad={16} note={s.note} offline={s.state === 'offline'} spellings={s.found.spellings} onRetry={s.press} onSpelling={onSpelling} />
      <FlatList data={s.found.list} keyExtractor={(p) => p.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 6, paddingBottom: foot }} ItemSeparatorComponent={() => <View style={{ marginHorizontal: 16 }}><Divider /></View>}
        renderItem={({ item: p }) => {
          const where = whereIs(p, me && p.distance != null ? `${fmtKm(p.distance)} away` : null);
          return (
            <Pressable onPress={() => { if (!s.justChanged()) onPick(p); }} accessibilityRole="button" accessibilityLabel={`${p.name}${where ? `, ${where.replace(/ · /g, ', ')}` : ''}${p.close ? '. Similar name' : ''}`} style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 11, minHeight: 56, justifyContent: 'center', backgroundColor: pressed ? t.cardAlt : undefined })}>
              <T variant="displaySm">{p.name}</T>
              {where ? <T variant="small">{where}</T> : null}
            </Pressable>
          );
        }} />
    </View>
  );
}
