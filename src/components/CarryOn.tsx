import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useDriverLocked } from '../hooks/useDriverLocked';
import { carryOn, leaveIt, unfinished, useGuidance } from '../services/guidance';
import { useTheme } from '../theme';
import { Button, Row, T } from './ui';

/**
 * The app was closed in the middle of directions (by the phone, or by hand): on the map, once, the offer to go on with them. Nothing opens by
 * itself, and for a driver on the move there is nothing to press.
 */
export function CarryOn({ top }: { top: number }) {
  const t = useTheme(), locked = useDriverLocked(), going = useGuidance(), [was, setWas] = useState<Awaited<ReturnType<typeof unfinished>>>(null);
  useEffect(() => { let on = true; unfinished().then((k) => { if (on) setWas(k); }).catch(() => {}); return () => { on = false; }; }, []);
  useEffect(() => { if (going) setWas(null); }, [going]);
  if (!was || going) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 12, right: 12 }}>
      <View testID="carry-on" style={{ backgroundColor: t.card, borderRadius: 20, padding: 14, gap: 10 }}>
        <Row gap={10}><Ionicons name="navigate" size={26} color={t.primary} /><T style={{ flex: 1, fontWeight: '800' }}>{`Still going to ${was.trip.name}?`}</T></Row>
        {locked ? <T variant="small">The directions stopped when the app closed. Carry on with them once you’ve pulled over.</T> : (
          <Row gap={8}>
            <Button title="Carry on" kind="cta" style={{ flex: 1 }} onPress={() => { carryOn(was); setWas(null); router.push('/nav/guide'); }} />
            <Button title="No, thanks" kind="secondary" style={{ flex: 1 }} onPress={() => { leaveIt(); setWas(null); }} />
          </Row>
        )}
      </View>
    </View>
  );
}
