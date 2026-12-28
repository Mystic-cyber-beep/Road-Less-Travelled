import { HStack, Image, Link, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { aspectRatio, background, clipShape, containerBackground, font, foregroundStyle, frame, lineLimit, padding, resizable, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, widgetsDirectory as dir, type WidgetEnvironment } from 'expo-widgets';
import { EMPTY_WIDGET, storable, type RoadWidgetProps } from './types';

/*
 * iPhone home-screen widgets: the same design as Android, adapting to the size chosen
 * (env.widgetFamily). Taps open the app through a roadlesstravelled:// link: iOS doesn't let
 * a widget start GPS recording by itself. The road badge and maps are files in the shared
 * app-group folder written by the app (services/widgets.ts).
 */

/** Small: the road badge, the numbers and a Start / Stop button. */
const RoadTracker = (p: RoadWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const bg = dark ? '#10231D' : '#F5F0E6';
  const ink = dark ? '#F5F0E6' : '#25332D';
  const muted = dark ? '#A8B7AD' : '#6A746C';
  const live = p.mode === 'recording' || p.mode === 'checking';
  const accent = live ? '#C4553F' : dark ? '#2E5A4B' : '#173B31';
  return (
    <VStack spacing={4} modifiers={[containerBackground(bg, 'widget'), widgetURL(p.actionUrl)]}>
      {p.badge ? (
        <Image uiImage={p.badge} modifiers={[resizable(), frame({ width: 54, height: 54 })]} />
      ) : (
        <Image systemName="road.lanes" modifiers={[font({ size: 34 }), foregroundStyle(accent)]} />
      )}
      <Spacer />
      <Text modifiers={[foregroundStyle(ink), font({ size: 20, weight: 'bold', design: 'rounded' }), lineLimit(1)]}>{p.headline}</Text>
      <Text modifiers={[foregroundStyle(muted), font({ size: 11 }), lineLimit(1)]}>{p.mode === 'idle' ? p.sub : `${p.status} · ${p.sub}`}</Text>
      <Spacer />
      <HStack spacing={6} modifiers={[padding({ leading: 16, trailing: 18, top: 8, bottom: 8 }), background(accent), clipShape('capsule')]}>
        <Image systemName={live ? 'stop.fill' : 'play.fill'} modifiers={[font({ size: 12 }), foregroundStyle('#FFFFFF')]} />
        <Text modifiers={[foregroundStyle('#FFFFFF'), font({ size: 15, weight: 'bold' })]}>{p.action}</Text>
      </HStack>
    </VStack>
  );
};

/** Small, medium and large: mostly map, with a status chip, kilometres explored and controls. */
const RoadExplorer = (p: RoadWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const bg = dark ? '#16241D' : '#EFE7D4';
  const chip = dark ? '#14211BE6' : '#FCF8EFEB';
  const ink = dark ? '#F5F0E6' : '#25332D';
  const muted = dark ? '#A8B7AD' : '#6A746C';
  const live = p.mode === 'recording' || p.mode === 'checking';
  const accent = live ? '#C4553F' : dark ? '#2E5A4B' : '#173B31';
  const dot = p.mode === 'recording' ? '#E0533F' : p.mode === 'checking' ? '#E2A84E' : p.mode === 'paused' ? '#9AA19C' : '#5DB07F';
  const family = String(env.widgetFamily ?? 'systemMedium');
  const small = family === 'systemSmall';
  const square = family !== 'systemMedium';
  const map = dark
    ? (square ? p.mapDarkSquare : p.mapDark) ?? p.mapDark ?? p.mapDarkSquare
    : (square ? p.mapLightSquare : p.mapLight) ?? p.mapLight ?? p.mapLightSquare;
  return (
    <ZStack modifiers={[containerBackground(bg, 'widget')]}>
      {map ? <Image uiImage={map} modifiers={[resizable(), aspectRatio({ contentMode: 'fill' })]} /> : null}
      <VStack alignment="leading" modifiers={[padding({ all: small ? 9 : 11 })]}>
        <HStack spacing={6} modifiers={[padding({ leading: 5, trailing: 11, top: 5, bottom: 5 }), background(chip), clipShape('capsule')]}>
          {p.badge ? <Image uiImage={p.badge} modifiers={[resizable(), frame({ width: 20, height: 20 })]} /> : null}
          {p.mode !== 'idle' ? <Text modifiers={[foregroundStyle(dot), font({ size: 9 })]}>●</Text> : null}
          <Text modifiers={[foregroundStyle(ink), font({ size: 12, weight: 'semibold' }), lineLimit(1)]}>{p.mode === 'idle' ? (small ? 'Explored' : 'Explored roads') : p.status}</Text>
        </HStack>
        <Spacer />
        {family === 'systemLarge' && !live ? (
          <Link destination={p.ideaUrl}>
            <VStack alignment="leading" spacing={1} modifiers={[padding({ leading: 12, trailing: 12, top: 8, bottom: 9 }), background(chip), clipShape('roundedRectangle', 16)]}>
              <Text modifiers={[foregroundStyle(dark ? '#E9B65C' : '#B8862F'), font({ size: 11, weight: 'bold' })]}>WHERE TO NEXT?</Text>
              <Text modifiers={[foregroundStyle(ink), font({ size: 16, weight: 'bold' }), lineLimit(2)]}>{p.idea}</Text>
              <Text modifiers={[foregroundStyle(muted), font({ size: 11 }), lineLimit(1)]}>{p.ideaSub}</Text>
            </VStack>
          </Link>
        ) : null}
        {family === 'systemLarge' && !live ? <Spacer /> : null}
        <HStack alignment="bottom">
          <VStack alignment="leading" spacing={0} modifiers={[padding({ leading: 12, trailing: 13, top: 7, bottom: 8 }), background(chip), clipShape('roundedRectangle', 16)]}>
            <Text modifiers={[foregroundStyle(ink), font({ size: small ? 16 : 20, weight: 'bold', design: 'rounded' }), lineLimit(1)]}>{p.headline}</Text>
            <Text modifiers={[foregroundStyle(muted), font({ size: 11 }), lineLimit(1)]}>{p.sub}</Text>
          </VStack>
          <Spacer />
          {p.secondary && !small ? (
            <Link destination={p.secondaryUrl}>
              <HStack spacing={5} modifiers={[padding({ leading: 11, trailing: 13, top: 9, bottom: 9 }), background(chip), clipShape('capsule')]}>
                <Image systemName={p.secondary === 'Pause' ? 'pause.fill' : 'play.fill'} modifiers={[font({ size: 10 }), foregroundStyle(ink)]} />
                <Text modifiers={[foregroundStyle(ink), font({ size: 12, weight: 'semibold' })]}>{p.secondary}</Text>
              </HStack>
            </Link>
          ) : null}
          <Link destination={p.actionUrl}>
            <HStack spacing={6} modifiers={[padding(small ? { all: 11 } : { leading: 15, trailing: 17, top: 10, bottom: 10 }), background(accent), clipShape('capsule')]}>
              <Image systemName={live ? 'stop.fill' : 'play.fill'} modifiers={[font({ size: 12 }), foregroundStyle('#FFFFFF')]} />
              {small ? null : <Text modifiers={[foregroundStyle('#FFFFFF'), font({ size: 14, weight: 'bold' })]}>{p.action}</Text>}
            </HStack>
          </Link>
        </HStack>
      </VStack>
    </ZStack>
  );
};

// This file runs before the first screen, so an error here would stop the whole app from opening
const made = <T,>(make: () => T): T | null => { try { return make(); } catch { return null; } };
const tracker = made(() => createWidget<RoadWidgetProps>('RoadTracker', RoadTracker, storable(EMPTY_WIDGET)));
const explorer = made(() => createWidget<RoadWidgetProps>('RoadExplorer', RoadExplorer, storable(EMPTY_WIDGET)));

export function updateRoadWidgets(props: RoadWidgetProps) {
  tracker?.updateSnapshot(storable(props));
  explorer?.updateSnapshot(storable(props));
}
export const widgetsDirectory: string | null = dir ?? null;
