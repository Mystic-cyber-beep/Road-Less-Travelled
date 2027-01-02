import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';
import { Ionicons } from '@expo/vector-icons';
import React, { useRef } from 'react';
import { View } from 'react-native';
import { LonLat } from '../core/geo';
import { useMapStyle } from '../services/mapStyle';
import { useTheme } from '../theme';
import { MapCredit } from './Sky';

/** Streets, with a little house on them. A tap puts the house there. */
export function HomeMap({ at, onMove }: { at: LonLat; onMove: (p: LonLat) => void }) {
  const t = useTheme(), { mapStyle, onDidFailLoadingMap, ink } = useMapStyle(true), first = useRef({ center: at, zoom: 16.2 }).current;
  return (
    <View style={{ flex: 1, minHeight: 220, backgroundColor: ink.land }} accessibilityLabel="Map. Tap it to move home">
      <Map testID="home-map" style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false} onPress={(e) => onMove(e.nativeEvent.lngLat as LonLat)}>
        <Camera initialViewState={first} />
        <Marker id="home-here" lngLat={at} anchor="center"><View accessible accessibilityLabel="Home" style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.primary, borderWidth: 3, borderColor: '#FFFFFF' }}><Ionicons name="home" size={20} color={t.primaryText} /></View></Marker>
      </Map>
      <MapCredit bottom={4} />
    </View>
  );
}
