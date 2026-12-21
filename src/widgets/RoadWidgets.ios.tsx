import { HStack, Image, Link, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { aspectRatio, background, clipShape, containerBackground, font, foregroundStyle, frame, padding, resizable, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, widgetsDirectory as dir, type WidgetEnvironment } from 'expo-widgets';
import { EMPTY_WIDGET, type RoadWidgetProps } from './types';

/*
 * iPhone home-screen widgets (same data and look as Android). Taps open the app through a
 * roadlesstravelled:// link: iOS doesn't let a widget start GPS recording by itself.
 */

/** Small: status, distance, and the whole widget is the Start / Stop button. */
const RoadTracker = (p: RoadWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const bg = dark ? '#16221C' : '#F4EFE2';
  const ink = dark ? '#EEF2EF' : '#1F2A24';
  const muted = dark ? '#A9B5AE' : '#5B6760';
  const dot = p.mode === 'recording' ? '#D9483B' : p.mode === 'checking' ? '#E0A030' : p.mode === 'paused' ? '#9AA19C' : '#4E9C74';
  const button = p.mode === 'recording' || p.mode === 'checking' ? '#B9473B' : '#2F6B4F';
  return (
    <VStack alignment="leading" spacing={6} modifiers={[containerBackground(bg, 'widget'), widgetURL(p.actionUrl), padding({ all: 14 })]}>
      <HStack spacing={6}>
        <Text modifiers={[foregroundStyle(dot), font({ size: 10 })]}>●</Text>
        <Text modifiers={[foregroundStyle(muted), font({ size: 12, weight: 'semibold' })]}>{p.status}</Text>
      </HStack>
      <Spacer />
      <Text modifiers={[foregroundStyle(ink), font({ size: 26, weight: 'bold', design: 'rounded' })]}>{p.headline}</Text>
      <Text modifiers={[foregroundStyle(muted), font({ size: 12 })]}>{p.sub}</Text>
      <Text modifiers={[foregroundStyle('#FFFFFF'), font({ size: 15, weight: 'bold' }), frame({ maxWidth: 1000, minHeight: 36 }), background(button), clipShape('capsule')]}>
        {p.action}
      </Text>
    </VStack>
  );
};

/** Medium and large: mini map of your explored roads with status and controls. */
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
    <ZStack modifiers={[containerBackground(bg, 'widget')]}>
      {map ? <Image uiImage={map} modifiers={[resizable(), aspectRatio({ contentMode: 'fill' })]} /> : null}
      <VStack alignment="leading" modifiers={[padding({ all: 12 })]}>
        <HStack spacing={6} modifiers={[padding({ leading: 10, trailing: 12, top: 6, bottom: 6 }), background(card), clipShape('capsule')]}>
          <Text modifiers={[foregroundStyle(dot), font({ size: 10 })]}>●</Text>
          <Text modifiers={[foregroundStyle(ink), font({ size: 12, weight: 'semibold' })]}>{p.status}</Text>
        </HStack>
        <Spacer />
        <HStack alignment="bottom">
          <VStack alignment="leading" spacing={1} modifiers={[padding({ leading: 12, trailing: 12, top: 8, bottom: 8 }), background(card), clipShape('roundedRectangle', 16)]}>
            <Text modifiers={[foregroundStyle(ink), font({ size: 22, weight: 'bold', design: 'rounded' })]}>{p.headline}</Text>
            <Text modifiers={[foregroundStyle(muted), font({ size: 11 })]}>{p.sub}</Text>
          </VStack>
          <Spacer />
          <VStack alignment="trailing" spacing={6}>
            {p.secondary ? (
              <Link destination={p.secondaryUrl}>
                <Text modifiers={[foregroundStyle(ink), font({ size: 12, weight: 'semibold' }), padding({ leading: 14, trailing: 14, top: 8, bottom: 8 }), background(card), clipShape('capsule')]}>
                  {p.secondary}
                </Text>
              </Link>
            ) : null}
            <Link destination={p.actionUrl}>
              <Text modifiers={[foregroundStyle('#FFFFFF'), font({ size: 15, weight: 'bold' }), padding({ leading: 22, trailing: 22, top: 11, bottom: 11 }), background(button), clipShape('capsule')]}>
                {p.action}
              </Text>
            </Link>
          </VStack>
        </HStack>
      </VStack>
    </ZStack>
  );
};

const tracker = createWidget<RoadWidgetProps>('RoadTracker', RoadTracker, EMPTY_WIDGET);
const explorer = createWidget<RoadWidgetProps>('RoadExplorer', RoadExplorer, EMPTY_WIDGET);

export function updateRoadWidgets(props: RoadWidgetProps) {
  tracker.updateSnapshot(props);
  explorer.updateSnapshot(props);
}
export const widgetsDirectory: string | null = dir ?? null;
