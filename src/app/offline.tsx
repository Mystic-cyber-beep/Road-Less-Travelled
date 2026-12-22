import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button, Card, Divider, Empty, Input, Progress, Row, Section, T } from '../components/ui';
import { roadCacheSize } from '../services/roadData';
import { Ionicons } from '@expo/vector-icons';
import { StatusTag } from '../components/brand';
import { OfflineRegion, deleteRegion, downloadRegion, listRegions, onOfflineChange, placesPackStatus, regionTooLarge } from '../services/offline';
import { useWanderer } from '../services/wanderer';
import { mapState } from '../state/mapState';
import { WANDER_AMBER, fmtDate, useTheme } from '../theme';

export default function Offline() {
  const t = useTheme();
  const [regions, setRegions] = useState<OfflineRegion[]>([]);
  const [name, setName] = useState('');
  const [cache, setCache] = useState<{ tiles: number; bytes: number } | null>(null);
  const b = mapState.bounds;
  const bbox = b ? { minLon: b[0], minLat: b[1], maxLon: b[2], maxLat: b[3] } : null;
  const tooBig = bbox ? regionTooLarge(bbox) : true;

  const wanderer = useWanderer();
  const [packs, setPacks] = useState<Record<string, { status: string; places: number } | null>>({});
  const refresh = useCallback(() => {
    listRegions().then(async (rs) => {
      setRegions(rs);
      const p: Record<string, { status: string; places: number } | null> = {};
      for (const r of rs) p[r.id] = await placesPackStatus(r.id).catch(() => null);
      setPacks(p);
    }).catch(() => {});
    roadCacheSize().then(setCache).catch(() => {});
  }, []);
  useFocusEffect(refresh);
  useEffect(() => {
    const off = onOfflineChange(refresh);
    return () => {
      off();
    };
  }, [refresh]);

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <T color={t.muted}>
        Heading somewhere without reception? Download the area first (on Wi-Fi). The map, Surprise Me and exploration routes then work offline. Drives are always recorded offline anyway — roads get coloured once the road data is available.
      </T>
      <Card style={{ marginTop: 14, gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8}><Ionicons name="sparkles" size={16} color={WANDER_AMBER} /><T style={{ fontWeight: '800' }}>Offline discovery packs</T></Row>
          <StatusTag kind="preview" />
        </Row>
        <T variant="small">{wanderer ? 'Wanderer preview is on: downloads also save the places worth exploring in the area, so Nearby and place pins work without reception.' : 'With Wanderer, downloads also save places worth exploring for the whole area. Switch on the free test preview in Profile › Wanderer.'}</T>
      </Card>
      <Section title="Download the area on the Explore map">
        <Card style={{ gap: 12 }}>
          {bbox ? (
            <T variant="small">
              Area: {((bbox.maxLon - bbox.minLon) * 91).toFixed(0)} × {((bbox.maxLat - bbox.minLat) * 111).toFixed(0)} km
              {tooBig ? ' — too big; zoom the Explore map in a little first.' : ''}
            </T>
          ) : (
            <T variant="small">Open the Explore map and move it to the area you want first.</T>
          )}
          <Input value={name} onChangeText={setName} placeholder="Name, e.g. Flinders Ranges trip" />
          <Button title="Download this area" icon="download" disabled={!bbox || tooBig || !name.trim()} onPress={async () => {
            try {
              await downloadRegion(name.trim(), bbox!);
              setName('');
              refresh();
            } catch (e: any) {
              Alert.alert('Offline maps', e?.message ?? String(e));
            }
          }} />
        </Card>
      </Section>
      <Section title="Downloaded areas">
        {regions.length ? (
          <Card style={{ paddingVertical: 4 }}>
            {regions.map((r, i) => {
              const roadPct = r.road_tiles ? r.road_tiles_done / r.road_tiles : 1;
              const mapPct = (r.mapPercent ?? 0) / 100;
              return (
                <View key={r.id}>
                  {i ? <Divider /> : null}
                  <View style={{ paddingVertical: 12, gap: 6 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <View style={{ flex: 1 }}>
                        <T style={{ fontWeight: '700' }}>{r.name}</T>
                        <T variant="small">{fmtDate(r.created_at)} · {r.status === 'ready' && mapPct >= 0.999 ? 'Ready offline' : r.status === 'failed' ? 'Download failed' : r.status === 'partial' ? 'Partly downloaded' : 'Downloading…'}</T>
                      </View>
                      <Button title="Delete" kind="ghost" size="sm" onPress={() => deleteRegion(r.id).then(refresh)} />
                    </Row>
                    <T variant="small">Map {Math.round(mapPct * 100)}%</T>
                    <Progress value={mapPct} />
                    <T variant="small">Roads {Math.round(roadPct * 100)}%</T>
                    <Progress value={roadPct} color={t.accent} />
                    {packs[r.id] ? (
                      <Row gap={6}><Ionicons name="sparkles" size={14} color={WANDER_AMBER} />
                        <T variant="small">{packs[r.id]!.status === 'ready' ? `${packs[r.id]!.places} places worth exploring saved` : packs[r.id]!.status === 'downloading' ? 'Saving places worth exploring…' : packs[r.id]!.status === 'partial' ? `${packs[r.id]!.places} places saved (some squares failed)` : 'Places download failed'}</T>
                      </Row>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Card>
        ) : (
          <Empty icon="cloud-download" title="No offline areas yet" text="Downloaded areas will appear here." />
        )}
      </Section>
      {cache ? <T variant="small" center style={{ marginTop: 20 }}>Road data stored on this phone: {cache.tiles} tiles · {(cache.bytes / 1e6).toFixed(1)} MB</T> : null}
    </ScrollView>
  );
}
