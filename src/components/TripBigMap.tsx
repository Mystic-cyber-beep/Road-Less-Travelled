import { Layer } from '@maplibre/maplibre-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { mergeToLines } from '../core/explore';
import type { LonLat } from '../core/geo';
import type { JourneyRow } from '../core/journeyDays';
import { SPOT_LOOKS } from '../core/spotMap';
import { getDb } from '../data/db';
import { tripWay } from '../services/dayLit';
import { UNDER_PLACES } from '../services/mapStyle';
import { rowToPiece } from '../services/stats';
import { useTheme } from '../theme';
import { CloseWithPage } from './CloseWithPage';
import { DriveMap } from './DriveMap';
import { MapSource } from './MapSource';
import { IconButton, T } from './ui';

/** The lit map of a trip over the whole screen, to move about on. Roads that were new that day have an edge in the person's own colour: read only now, so the page itself never waits for them. */
export function TripBigMap({ trip, walk, name, color, onClose }: { trip: JourneyRow & { user_id: string }; walk: boolean; name: string; color: string; onClose: () => void }) {
  const t = useTheme(), { width, height } = useWindowDimensions(), insets = useSafeAreaInsets(), [lines, setLines] = useState<LonLat[][]>([]), [fresh, setFresh] = useState<LonLat[][]>([]), { id, user_id: user } = trip;
  useEffect(() => { let on = true; tripWay(trip).then((l) => { if (on) setLines(l); }, () => {}); return () => { on = false; }; }, [trip]);
  useEffect(() => {
    if (walk) return;
    let on = true;
    getDb().then((db) => db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ? AND first_journey = ?', user, id)).then((rows) => { if (on) setFresh(mergeToLines(rows.map(rowToPiece))); }).catch(() => {});
    return () => { on = false; };
  }, [id, user, walk]);
  const data = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: fresh.filter((l) => l.length > 1).map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) }), [fresh]);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <CloseWithPage onClose={onClose} />
      {lines.length ? <DriveMap parts={lines} walk={walk} night width={width} height={height} label={`Map of ${name}`}>
        <MapSource id="trip-new" data={data}>
          <Layer id="trip-new-edge" beforeId={UNDER_PLACES} type="line" layout={{ 'line-cap': 'butt', 'line-join': 'round' }}
            paint={{ 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.4, 14, 2.6, 18, 6], 'line-gap-width': ['interpolate', ['linear'], ['zoom'], 8, 5, 14, 11, 16, 22, 18, 52] } as any} />
        </MapSource>
      </DriveMap> : <View style={{ flex: 1, backgroundColor: SPOT_LOOKS.dark.land }} />}
      {fresh.length ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 20, top: insets.top + 8, minHeight: 48, borderRadius: 24, paddingHorizontal: 16, backgroundColor: t.card, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 22, height: 10, borderTopWidth: 3, borderBottomWidth: 3, borderColor: color, backgroundColor: '#FFC24A' }} />
          <T style={{ fontWeight: '700' }}>New to you</T>
        </View>
      ) : null}
      <IconButton icon="close" label="Close" bg="#FFFFFF" color="#16262B" onPress={onClose} style={{ position: 'absolute', right: 20, top: insets.top + 8 }} />
    </Modal>
  );
}
