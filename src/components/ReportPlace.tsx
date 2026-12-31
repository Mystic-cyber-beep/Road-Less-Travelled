import { SHOW } from '../config/release';
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Place } from '../core/places';
import { REPORT_REASONS, ReportReason, reportPlace } from '../services/placeReports';
import { toast } from '../state/store';
import { radius, useTheme } from '../theme';
import { Sheet } from './PinButton';
import { BigRow, Button, T } from './ui';
import { useWords } from './CloseWithPage';

/**
 * "Report wrong place": on every recommended place. Hides it from this person's suggestions at once
 * and adds it to the review queue (test mode: on this phone). Sends nothing about where they are.
 */
export function ReportPlaceButton({ place, compact, row }: { place: Place; /** a line among others */ row?: boolean; compact?: boolean }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  useWords(open && !!(reason || note.trim()));
  const send = async () => {
    if (!reason) return;
    await reportPlace(place, reason, note);
    setOpen(false); setReason(null); setNote('');
    toast(SHOW.testTools ? 'Thanks. It’s hidden from your suggestions and in the review queue.' : 'Thanks. It’s hidden from your suggestions.', 'flag');
  };
  return (
    <>
      {row ? <BigRow icon="flag-outline" title="Report wrong place" label={`Report wrong place: ${place.name ?? 'this place'}`} onPress={() => setOpen(true)} /> : <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Report wrong place: ${place.name ?? 'this place'}`} hitSlop={6}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' }}>
        <Ionicons name="flag-outline" size={15} color={t.muted} />
        <T variant="small" style={{ fontWeight: '700', color: t.muted }}>Report wrong place</T>
      </Pressable>}
      <Sheet visible={open} onClose={() => setOpen(false)} title="What’s wrong with it?" subtitle={`${place.name ?? 'This place'} will be hidden from your suggestions straight away.`}>
        <View style={{ paddingHorizontal: 20, gap: 8 }}>
          {(Object.keys(REPORT_REASONS) as ReportReason[]).map((r) => (
            <Pressable key={r} onPress={() => setReason(r)} accessibilityRole="radio" accessibilityState={{ selected: reason === r }} accessibilityLabel={REPORT_REASONS[r]}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1.5, borderColor: reason === r ? t.cta : t.border }}>
              <Ionicons name={reason === r ? 'radio-button-on' : 'radio-button-off'} size={20} color={reason === r ? t.cta : t.muted} />
              <T style={{ flex: 1, fontWeight: '700' }}>{REPORT_REASONS[r]}</T>
            </Pressable>
          ))}
          <TextInput value={note} onChangeText={setNote} placeholder="Anything worth noting (optional)" placeholderTextColor={t.muted} multiline maxLength={500}
            accessibilityLabel="Note (optional)" style={{ minHeight: 64, padding: 12, borderRadius: radius.md, backgroundColor: t.cardAlt, color: t.text, fontSize: 15, textAlignVertical: 'top' }} />
          <T variant="small" color={t.muted}>Kept on this phone: the place and your note, never where you are or your journeys. Places you saved stay saved.</T>
          <Button title="Report and hide it" icon="flag" kind="cta" disabled={!reason} onPress={send} />
        </View>
      </Sheet>
    </>
  );
}
