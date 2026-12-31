import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Purpose, PURPOSES, purposesShown } from '../core/purpose';
import { radius, useTheme } from '../theme';
import { Row, T } from './ui';
import { CloseWithPage } from './CloseWithPage';

/** Bottom sheet to tag a journey with what it was for. */
export function PurposeSheet({ visible, current, onPick, onClose }: { visible: boolean; current: Purpose | null; onPick: (p: Purpose | null) => void; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {visible ? <CloseWithPage onClose={onClose} /> : null}
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} />
      <View style={{ backgroundColor: t.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: insets.bottom + 20, gap: 10 }}>
        <T variant="displaySm">What kind of trip was this?</T>
        <T variant="small">Tags stay on this phone. They help you see how much of your driving is real adventure.</T>
        {purposesShown((k) => k === current).map((k) => {
          const p = PURPOSES[k];
          const on = current === k;
          return (
            <Pressable key={k} onPress={() => onPick(k)} accessibilityState={{ selected: on }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: radius.md, borderWidth: 2, borderColor: on ? p.color : t.border, backgroundColor: on ? p.color + '14' : 'transparent' }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: p.color, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={p.icon as any} size={20} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '800' }}>{p.label}</T>
                <T variant="small">{p.blurb}</T>
              </View>
              {on ? <Ionicons name="checkmark-circle" size={24} color={p.color} /> : null}
            </Pressable>
          );
        })}
        {current ? (
          <Pressable onPress={() => onPick(null)} style={{ padding: 10, alignItems: 'center' }}>
            <Row gap={6}><Ionicons name="close-circle-outline" size={18} color={t.muted} /><T variant="small">Remove tag</T></Row>
          </Pressable>
        ) : null}
      </View>
    </Modal>
  );
}
