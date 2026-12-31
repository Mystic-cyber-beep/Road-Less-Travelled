import { Box, Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, padding, paddingAll, size, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, widgetsDirectory as dir, type WidgetEnvironment } from 'expo-widgets';
import { EMPTY_WIDGET, type RoadWidgetProps } from './types';

/*
 * Android home-screen widgets (Jetpack Glance).
 *
 * Code inside a 'widget' function runs in the widget's own small runtime: everything it uses
 * (colours included) must be declared inside it. `env.widthDp` / `env.heightDp` are the size the
 * launcher actually gives the widget (added by patches/expo-widgets*.patch), so each layout
 * adapts as the widget is resized. Glance can't share space proportionally, so pieces are
 * anchored to corners with full-size Boxes instead.
 *
 * Images: widget_badge and widget_ic_* are drawables built into the app (plugins/withRoadWidgets),
 * so they show even before the app has run; the maps are files the app draws.
 */

/** Small: the road badge and a Start / Stop button. 1×1, 2×1 (default), 3×1, 2×2 and up. */
const RoadTracker = (p: RoadWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const w = Number((env as any).widthDp) || 160;
  const h = Number((env as any).heightDp) || 80;
  const dark = env.colorScheme === 'dark';
  const bg = dark ? '#10231D' : '#F5F0E6';
  const ink = dark ? '#F5F0E6' : '#25332D';
  const muted = dark ? '#A8B7AD' : '#6A746C';
  const live = p.mode === 'recording' || p.mode === 'checking';
  const accent = live ? '#C4553F' : dark ? '#2E5A4B' : '#173B31';
  const dotColor = p.mode === 'recording' ? '#E0533F' : p.mode === 'checking' ? '#E2A84E' : p.mode === 'paused' ? '#9AA19C' : '#5DB07F';
  const glyph = live ? 'widget_ic_stop' : 'widget_ic_play';

  // the badge with a little status light on its shoulder
  const badge = (s: number) => (
    <Box contentAlignment="topEnd" modifiers={[size(s, s)]}>
      <Image source={{ uri: 'widget_badge' }} contentScale="fit" modifiers={[size(s, s)]} />
      {live || p.mode === 'auto' || p.mode === 'paused' ? (
        <Box contentAlignment="center" modifiers={[size(13, 13), background(bg), cornerRadius(7)]}>
          <Box modifiers={[size(9, 9), background(dotColor), cornerRadius(5)]} />
        </Box>
      ) : null}
    </Box>
  );
  const pill = (label: boolean, big: boolean) => (
    <Row verticalAlignment="center" modifiers={[background(accent), cornerRadius(big ? 20 : 18), label ? padding(big ? 16 : 13, big ? 10 : 8, big ? 18 : 15, big ? 10 : 8) : paddingAll(big ? 12 : 10), openURL(p.actionUrl)]}>
      <Image source={{ uri: glyph }} tint="#FFFFFF" modifiers={[size(big ? 14 : 12, big ? 14 : 12)]} />
      {label ? <Spacer modifiers={[width(7)]} /> : null}
      {label ? <Text color="#FFFFFF" maxLines={1} style={{ fontSize: big ? 15 : 14, fontWeight: 'bold' }}>{p.action}</Text> : null}
    </Row>
  );

  // 1×1: just the badge; tapping anywhere starts or stops
  if (w < 120 && h < 120) {
    const s = Math.max(36, Math.min(w, h) - 26);
    return (
      <Box contentAlignment="center" modifiers={[fillMaxSize(), background(bg), cornerRadius(22), openURL(p.actionUrl)]}>
        {badge(s)}
        <Box contentAlignment="bottomEnd" modifiers={[fillMaxSize(), paddingAll(6)]}>
          <Box contentAlignment="center" modifiers={[size(24, 24), background(accent), cornerRadius(12)]}>
            <Image source={{ uri: glyph }} tint="#FFFFFF" modifiers={[size(10, 10)]} />
          </Box>
        </Box>
      </Box>
    );
  }

  // one row high: badge on the left, button on the right, the numbers in between if there's room
  if (h < 130) {
    const s = Math.max(30, Math.min(46, h - 22));
    const showText = w >= 230;
    return (
      <Box modifiers={[fillMaxSize(), background(bg), cornerRadius(24), openURL('roadlesstravelled://')]}>
        <Row verticalAlignment="center" modifiers={[fillMaxSize(), padding(12, 0, 12, 0)]}>
          {badge(s)}
          {showText ? <Spacer modifiers={[width(10)]} /> : null}
          {showText ? (
            <Column>
              <Text color={ink} maxLines={1} style={{ fontSize: 17, fontWeight: 'bold' }}>{p.headline}</Text>
              {/* a narrow row has room for one word beside Stop: more ran under the button */}
              <Text color={muted} maxLines={1} style={{ fontSize: 11 }}>{p.mode === 'idle' ? p.sub : w < 300 && (p.mode === 'recording' || p.mode === 'checking') ? p.status : `${p.status} · ${p.sub}`}</Text>
            </Column>
          ) : null}
        </Row>
        <Box contentAlignment="centerEnd" modifiers={[fillMaxSize(), padding(0, 0, 12, 0)]}>
          {pill(w >= 150, false)}
        </Box>
      </Box>
    );
  }

  // two rows or more: badge, numbers, button, centred
  const s = Math.max(36, Math.min(72, Math.min(w * 0.42, h - 118)));
  return (
    <Box contentAlignment="center" modifiers={[fillMaxSize(), background(bg), cornerRadius(26), openURL('roadlesstravelled://')]}>
      <Column horizontalAlignment="center" verticalArrangement="center" modifiers={[paddingAll(10)]}>
        {badge(s)}
        <Spacer modifiers={[height(8)]} />
        <Text color={ink} maxLines={1} style={{ fontSize: 18, fontWeight: 'bold' }}>{p.headline}</Text>
        <Text color={muted} maxLines={1} style={{ fontSize: 11 }}>{p.mode === 'idle' ? p.sub : `${p.status} · ${p.sub}`}</Text>
        <Spacer modifiers={[height(10)]} />
        {pill(w >= 110, true)}
      </Column>
    </Box>
  );
};

/** Large: mostly map, with a status chip, kilometres explored and compact controls on top. */
const RoadExplorer = (p: RoadWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const w = Number((env as any).widthDp) || 330;
  const h = Number((env as any).heightDp) || 170;
  const dark = env.colorScheme === 'dark';
  const bg = dark ? '#16241D' : '#EFE7D4';
  const chip = dark ? '#14211BE6' : '#FCF8EFEB';
  const ink = dark ? '#F5F0E6' : '#25332D';
  const muted = dark ? '#A8B7AD' : '#6A746C';
  const live = p.mode === 'recording' || p.mode === 'checking';
  const accent = live ? '#C4553F' : dark ? '#2E5A4B' : '#173B31';
  const dotColor = p.mode === 'recording' ? '#E0533F' : p.mode === 'checking' ? '#E2A84E' : p.mode === 'paused' ? '#9AA19C' : '#5DB07F';
  const square = w / h < 1.55;
  const map = dark
    ? (square ? p.mapDarkSquare : p.mapDark) ?? p.mapDark ?? p.mapDarkSquare
    : (square ? p.mapLightSquare : p.mapLight) ?? p.mapLight ?? p.mapLightSquare;
  const roomy = w >= 300;
  const short = h < 150;
  const pad = w >= 260 ? 10 : 8;

  // Not recording and tall enough: an invitation. Map on top, "Where to next?" underneath.
  if (!live && h >= 170 && w >= 200) {
    const panel = h >= 230 ? 104 : 90;
    const panelBg = dark ? '#1C2E24' : '#FBF6EA';
    const gold = dark ? '#E9B65C' : '#B8862F';
    const btnW = w >= 300 ? 150 : 96;
    const autoDot = p.mode === 'auto' ? '#5DB07F' : '#9AA19C';
    return (
      <Column modifiers={[fillMaxSize(), background(panelBg), cornerRadius(24)]}>
        <Box modifiers={[fillMaxWidth(), height(h - panel), background(bg), openURL('roadlesstravelled://')]}>
          {map ? <Image source={{ uri: map }} contentScale="crop" modifiers={[fillMaxSize()]} /> : (
            <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
              <Text color={muted} maxLines={2} style={{ fontSize: 12, textAlign: 'center' }}>Open the app once to draw your map</Text>
            </Box>
          )}
          <Box contentAlignment="topStart" modifiers={[fillMaxSize(), paddingAll(pad)]}>
            <Row verticalAlignment="center" modifiers={[background(chip), cornerRadius(14), padding(5, 5, 11, 5)]}>
              <Image source={{ uri: 'widget_badge' }} contentScale="fit" modifiers={[size(20, 20)]} />
              <Spacer modifiers={[width(6)]} />
              <Text color={ink} maxLines={1} style={{ fontSize: 13, fontWeight: 'bold' }}>{p.explored}</Text>
              <Spacer modifiers={[width(4)]} />
              <Text color={muted} maxLines={1} style={{ fontSize: 11 }}>explored</Text>
            </Row>
          </Box>
          {p.autoLine && roomy ? (
            <Box contentAlignment="topEnd" modifiers={[fillMaxSize(), paddingAll(pad)]}>
              <Row verticalAlignment="center" modifiers={[background(chip), cornerRadius(14), padding(9, 6, 11, 6), openURL(p.secondaryUrl)]}>
                <Box modifiers={[size(7, 7), background(autoDot), cornerRadius(4)]} />
                <Spacer modifiers={[width(5)]} />
                <Text color={ink} maxLines={1} style={{ fontSize: 11, fontWeight: 'bold' }}>{p.autoLine}</Text>
              </Row>
            </Box>
          ) : null}
        </Box>
        <Box modifiers={[fillMaxWidth(), height(panel)]}>
          <Box contentAlignment="centerStart" modifiers={[fillMaxSize(), padding(14, 6, btnW + 18, 6), openURL(p.ideaUrl)]}>
            <Column>
              <Text color={gold} maxLines={1} style={{ fontSize: 11, fontWeight: 'bold' }}>WHERE TO NEXT?</Text>
              <Spacer modifiers={[height(2)]} />
              <Text color={ink} maxLines={h >= 230 ? 2 : 1} style={{ fontSize: 15, fontWeight: 'bold' }}>{p.idea}</Text>
              <Text color={muted} maxLines={1} style={{ fontSize: 11 }}>{p.ideaSub}</Text>
            </Column>
          </Box>
          <Box contentAlignment="centerEnd" modifiers={[fillMaxSize(), padding(0, 0, 12, 0)]}>
            <Row verticalAlignment="center" modifiers={[background(accent), cornerRadius(22), padding(14, 11, 16, 11), openURL(p.actionUrl)]}>
              <Image source={{ uri: 'widget_ic_play' }} tint="#FFFFFF" modifiers={[size(13, 13)]} />
              <Spacer modifiers={[width(7)]} />
              <Text color="#FFFFFF" maxLines={1} style={{ fontSize: 14, fontWeight: 'bold' }}>{w >= 300 ? 'Start adventure' : 'Start'}</Text>
            </Row>
          </Box>
        </Box>
      </Column>
    );
  }

  return (
    <Box modifiers={[fillMaxSize(), background(bg), cornerRadius(24), openURL('roadlesstravelled://')]}>
      {map ? <Image source={{ uri: map }} contentScale="crop" modifiers={[fillMaxSize()]} /> : null}
      {!map && h >= 150 ? (
        <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
          <Text color={muted} maxLines={2} style={{ fontSize: 12, textAlign: 'center' }}>Open the app once to draw your map</Text>
        </Box>
      ) : null}

      {/* top left: who we are and what's happening (on a short widget only while recording) */}
      {!short || p.mode !== 'idle' ? (
      <Box contentAlignment="topStart" modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Row verticalAlignment="center" modifiers={[background(chip), cornerRadius(14), padding(5, 5, 11, 5)]}>
          <Image source={{ uri: 'widget_badge' }} contentScale="fit" modifiers={[size(20, 20)]} />
          <Spacer modifiers={[width(6)]} />
          {p.mode !== 'idle' ? <Box modifiers={[size(7, 7), background(dotColor), cornerRadius(4)]} /> : null}
          {p.mode !== 'idle' ? <Spacer modifiers={[width(5)]} /> : null}
          <Text color={ink} maxLines={1} style={{ fontSize: 12, fontWeight: 'bold' }}>{p.mode === 'idle' ? 'Explored roads' : p.status}</Text>
        </Row>
      </Box>
      ) : null}

      {/* bottom left: kilometres */}
      <Box contentAlignment="bottomStart" modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Column modifiers={[background(chip), cornerRadius(16), short ? padding(10, 5, 12, 6) : padding(12, 7, 14, 8)]}>
          <Text color={ink} maxLines={1} style={{ fontSize: w >= 260 ? 20 : 17, fontWeight: 'bold' }}>{p.headline}</Text>
          {!short || p.mode === 'idle' ? <Text color={muted} maxLines={1} style={{ fontSize: 11 }}>{p.sub}</Text> : null}
        </Column>
      </Box>

      {/* bottom right: controls */}
      <Box contentAlignment="bottomEnd" modifiers={[fillMaxSize(), paddingAll(pad)]}>
        <Row verticalAlignment="center">
          {p.secondary && roomy ? (
            <Row verticalAlignment="center" modifiers={[background(chip), cornerRadius(18), padding(11, 9, 13, 9), openURL(p.secondaryUrl)]}>
              <Image source={{ uri: p.secondary === 'Pause' ? 'widget_ic_pause' : 'widget_ic_play' }} tint={ink} modifiers={[size(11, 11)]} />
              <Spacer modifiers={[width(6)]} />
              <Text color={ink} maxLines={1} style={{ fontSize: 12, fontWeight: 'bold' }}>{p.secondary}</Text>
            </Row>
          ) : null}
          {p.secondary && roomy ? <Spacer modifiers={[width(6)]} /> : null}
          <Row verticalAlignment="center" modifiers={[background(accent), cornerRadius(20), w >= 220 ? padding(15, 10, 17, 10) : paddingAll(12), openURL(p.actionUrl)]}>
            <Image source={{ uri: live ? 'widget_ic_stop' : 'widget_ic_play' }} tint="#FFFFFF" modifiers={[size(13, 13)]} />
            {w >= 220 ? <Spacer modifiers={[width(7)]} /> : null}
            {w >= 220 ? <Text color="#FFFFFF" maxLines={1} style={{ fontSize: 14, fontWeight: 'bold' }}>{p.action}</Text> : null}
          </Row>
        </Row>
      </Box>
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
