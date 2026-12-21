import { Box, Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, padding, paddingAll, size, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, widgetsDirectory as dir, type WidgetEnvironment } from 'expo-widgets';
import { EMPTY_WIDGET, type RoadWidgetProps } from './types';

/*
 * Android home-screen widgets. Code inside a 'widget' function runs in the widget's own small
 * runtime: everything it uses (colours included) must be declared inside it.
 */

/** Small (2×2): status, distance and a big Start / Stop button. */
const RoadTracker = (p: RoadWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const bg = dark ? '#16221C' : '#F4EFE2';
  const ink = dark ? '#EEF2EF' : '#1F2A24';
  const muted = dark ? '#A9B5AE' : '#5B6760';
  const dot = p.mode === 'recording' ? '#D9483B' : p.mode === 'checking' ? '#E0A030' : p.mode === 'paused' ? '#9AA19C' : '#4E9C74';
  const button = p.mode === 'recording' || p.mode === 'checking' ? '#B9473B' : '#2F6B4F';
  return (
    <Column verticalArrangement="spaceBetween" modifiers={[fillMaxSize(), background(bg), cornerRadius(26), paddingAll(14), openURL('roadlesstravelled://')]}>
      <Row verticalAlignment="center">
        <Box modifiers={[size(9, 9), background(dot), cornerRadius(5)]} />
        <Spacer modifiers={[width(6)]} />
        <Text color={muted} maxLines={1} style={{ fontSize: 12, fontWeight: '600' }}>{p.status}</Text>
      </Row>
      <Column>
        <Text color={ink} maxLines={1} style={{ fontSize: 26, fontWeight: '700' }}>{p.headline}</Text>
        <Text color={muted} maxLines={1} style={{ fontSize: 12 }}>{p.sub}</Text>
      </Column>
      <Box contentAlignment="center" modifiers={[fillMaxWidth(), height(42), background(button), cornerRadius(21), openURL(p.actionUrl)]}>
        <Text color="#FFFFFF" style={{ fontSize: 15, fontWeight: '700' }}>{p.action}</Text>
      </Box>
    </Column>
  );
};

/** Larger (4×2 and up): your explored roads on a mini map, status and controls. */
const RoadExplorer = (p: RoadWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const bg = dark ? '#16221C' : '#F4EFE2';
  const card = dark ? '#16221CE6' : '#FBF8F0E6';
  const ink = dark ? '#EEF2EF' : '#1F2A24';
  const muted = dark ? '#A9B5AE' : '#5B6760';
  const dot = p.mode === 'recording' ? '#D9483B' : p.mode === 'checking' ? '#E0A030' : p.mode === 'paused' ? '#9AA19C' : '#4E9C74';
  const button = p.mode === 'recording' || p.mode === 'checking' ? '#B9473B' : '#2F6B4F';
  const map = dark ? p.mapDark : p.mapLight;
  return (
    <Box modifiers={[fillMaxSize(), background(bg), cornerRadius(26), openURL('roadlesstravelled://')]}>
      {map ? <Image source={{ uri: map }} contentScale="crop" modifiers={[fillMaxSize()]} /> : null}
      <Column verticalArrangement="spaceBetween" modifiers={[fillMaxSize(), paddingAll(12)]}>
        <Row verticalAlignment="center" modifiers={[background(card), cornerRadius(14), padding(10, 6, 12, 6)]}>
          <Box modifiers={[size(9, 9), background(dot), cornerRadius(5)]} />
          <Spacer modifiers={[width(6)]} />
          <Text color={ink} maxLines={1} style={{ fontSize: 12, fontWeight: '600' }}>{p.status}</Text>
        </Row>
        <Row verticalAlignment="bottom" modifiers={[fillMaxWidth()]}>
          <Column modifiers={[background(card), cornerRadius(16), padding(12, 8, 12, 8)]}>
            <Text color={ink} maxLines={1} style={{ fontSize: 22, fontWeight: '700' }}>{p.headline}</Text>
            <Text color={muted} maxLines={1} style={{ fontSize: 11 }}>{p.sub}</Text>
          </Column>
          <Spacer modifiers={[fillMaxWidth(0.01)]} />
          <Column horizontalAlignment="end">
            {p.secondary ? (
              <Box contentAlignment="center" modifiers={[background(card), cornerRadius(17), padding(14, 8, 14, 8), openURL(p.secondaryUrl)]}>
                <Text color={ink} style={{ fontSize: 12, fontWeight: '600' }}>{p.secondary}</Text>
              </Box>
            ) : null}
            <Spacer modifiers={[height(6)]} />
            <Box contentAlignment="center" modifiers={[background(button), cornerRadius(21), padding(22, 11, 22, 11), openURL(p.actionUrl)]}>
              <Text color="#FFFFFF" style={{ fontSize: 15, fontWeight: '700' }}>{p.action}</Text>
            </Box>
          </Column>
        </Row>
      </Column>
    </Box>
  );
};

const tracker = createWidget<RoadWidgetProps>('RoadTracker', RoadTracker, EMPTY_WIDGET);
const explorer = createWidget<RoadWidgetProps>('RoadExplorer', RoadExplorer, EMPTY_WIDGET);

export function updateRoadWidgets(props: RoadWidgetProps) {
  tracker.updateSnapshot(props);
  explorer.updateSnapshot(props);
}
export const widgetsDirectory: string | null = dir ?? null;
