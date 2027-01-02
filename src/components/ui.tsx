import { Ionicons } from '@expo/vector-icons';
import { TRACING, answers, touchWait, trace } from '../services/trace';
import React, { Children, ReactNode, createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Platform, Pressable, StyleProp, StyleSheet, Switch, Text, TextInput, TextInputProps, TextProps, TextStyle, View, ViewStyle, useWindowDimensions,
} from 'react-native';
import { PAPER, bigSize } from '../core/bigType';
import { fitSize } from '../core/fitWords';
import { figureWidth } from '../core/figures';
import { readable } from '../core/posterMap';
import { usePanelTheme } from './nightPanels';
import { BIG_FONT, Theme, cardShadow, radius } from '../theme';

export type IconName = keyof typeof Ionicons.glyphMap;

/**
 * How far text may grow with the phone's text size setting. Reading text doubles; headings are already
 * big, so they grow less and whole words still fit across a small phone.
 */
export const textCap = (size: number) => (size >= 30 ? 1.25 : size >= 19 ? 1.4 : 2);

export function T({ children, style, variant = 'body', color, numberOfLines, center, fit, cap, header }: {
  /** a screen reader's list of headings includes this */
  header?: boolean;
  /** the most this text may grow with the text size setting, where there is no room for the usual (a badge, a photo credit) */
  cap?: number;
  /** made smaller when it is too long for its lines, never too small to read (core/fitWords) */
  fit?: boolean;
  children: ReactNode; style?: StyleProp<TextStyle>; variant?: 'place' | 'hero' | 'title' | 'h2' | 'body' | 'small' | 'label' | 'stat' | 'display' | 'displaySm' | 'displayLg' | 'eyebrow' | 'serifNum';
  color?: string; numberOfLines?: number; center?: boolean;
}) {
  const t = usePanelTheme();
  const onHeader = useContext(HeaderCtx);
  const v = VARIANTS[variant];
  const muted = onHeader ? t.headerMuted : t.muted;
  const size = StyleSheet.flatten([v, style])?.fontSize ?? 16;
  const look: StyleProp<TextStyle> = [{ color: color ?? (variant === 'small' || variant === 'label' ? muted : variant === 'eyebrow' ? (onHeader ? t.headerMuted : t.accentText) : onHeader ? t.headerText : t.text) }, v, center && { textAlign: 'center' }, style], Words = fit ? FitText : Text;
  return <Words accessibilityRole={header ? 'header' : undefined} maxFontSizeMultiplier={cap ?? textCap(size)} numberOfLines={numberOfLines} style={look}>{children}</Words>;
}
/** Words made as small as their room asks for. The widest it has been given is its room: once smaller, it is itself narrower than that. */
function FitText({ style, children, numberOfLines = 1, maxFontSizeMultiplier, ...rest }: TextProps) {
  const { width, fontScale } = useWindowDimensions(), words = Children.toArray(children).join(''), key = `${width}|${fontScale}|${words}`;
  const [room, setRoom] = useState<{ key: string; w: number } | null>(null);
  const at = useRef<React.ComponentRef<typeof Text>>(null), seen = (w: number) => { if (w > 0) setRoom((r) => (r?.key === key && r.w >= w ? r : { key, w })); };
  // asked for when the words change: a phone says a width by itself only when it is a new one
  useLayoutEffect(() => { at.current?.measure?.((_x, _y, w) => seen(w)); }, [key]);
  const { fontSize = 16, lineHeight, fontFamily } = StyleSheet.flatten(style) ?? {}, grown = Math.min(fontScale, maxFontSizeMultiplier ?? fontScale);
  const size = fitSize(words, fontSize, room?.key === key ? room.w : null, numberOfLines, grown, fontFamily ? 1 : 0.93);
  return (
    <Text ref={at} {...rest} numberOfLines={numberOfLines} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[style, size < fontSize && { fontSize: size, ...(lineHeight ? { lineHeight: Math.ceil((lineHeight * size) / fontSize) } : null) }]}
      onLayout={(e) => seen(e.nativeEvent.layout.width)}>{children}</Text>
  );
}

const HeaderCtx = createContext(false);
/** Text inside defaults to the brand header colours (ivory on forest). Cards inside reset it with OffHeader. */
export const OnHeader = ({ children }: { children: ReactNode }) => <HeaderCtx.Provider value>{children}</HeaderCtx.Provider>;
export const OffHeader = ({ children }: { children: ReactNode }) => <HeaderCtx.Provider value={false}>{children}</HeaderCtx.Provider>;

const big = (fontSize: number, lineHeight: number): TextStyle => ({ fontFamily: BIG_FONT, fontSize, lineHeight, letterSpacing: -fontSize * 0.02 });
const VARIANTS: Record<string, TextStyle> = {
  hero: big(34, 38),
  /** A place's name, as big as its photo deserves (size it with nameSize in core/feedWords.ts) */
  place: big(54, 56),
  display: big(27, 31),
  displayLg: big(40, 43),
  displaySm: big(20, 25),
  title: big(26, 30),
  h2: big(19, 24),
  /** Big numbers */
  serifNum: big(34, 38),
  stat: big(27, 31),
  body: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 19 },
  /** Short words that name what follows: plain, never in capitals */
  eyebrow: { fontSize: 14, lineHeight: 19, fontWeight: '700' },
  label: { fontSize: 14, lineHeight: 19, fontWeight: '700' },
};

/**
 * The biggest words on a screen: a place's name, a page's name, a question. As big as the room allows without
 * breaking a word or running past `lines` lines (core/bigType.ts), at any text size setting.
 */
export function BigTitle({ children, width, max = 60, min, lines = 3, color, style, label }: { children: string; /** room for the words; the screen less 40 when left out */ width?: number; max?: number; min?: number; lines?: number; color?: string; style?: StyleProp<TextStyle>; label?: string }) {
  const t = usePanelTheme();
  const onHeader = useContext(HeaderCtx);
  const { width: screen, fontScale } = useWindowDimensions();
  const size = bigSize(children, width ?? screen - 40, { max, min, lines, scale: Math.min(fontScale, 1.25) });
  return (
    <Text accessibilityRole="header" accessibilityLabel={label} maxFontSizeMultiplier={1.25} numberOfLines={lines + 1}
      style={[big(size, Math.round(size * 1.02)), { color: color ?? (onHeader ? t.headerText : t.text), paddingBottom: Math.ceil(size * 0.07) }, style]}>{children}</Text>
  );
}

/** `label`: what a screen reader says for a card that can be pressed, when its own words (and icons) don't make a clear name. */
export function Card({ children, style, onPress, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  const t = usePanelTheme();
  const base: ViewStyle = { backgroundColor: t.card, borderRadius: radius.lg, padding: 16 };
  if (onPress)
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [base, pressed && { opacity: 0.85 }, style]}>
        <OffHeader>{children}</OffHeader>
      </Pressable>
    );
  return <View style={[base, style]}><OffHeader>{children}</OffHeader></View>;
}

const inkOn = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#1B1206' : '#FFFFFF'; };

export function Button({ title, onPress, icon, kind = 'primary', size = 'md', disabled, loading, style, color, testID, label, hint }: {
  title: string; /** said instead of the title, where the page has many of the same button */ label?: string; hint?: string; onPress?: (e?: any) => void; icon?: IconName; kind?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent' | 'cta' | /** solid and light: the main button on a photo or a coloured band */ 'paper';
  size?: 'md' | 'lg' | 'xl' | 'sm'; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; color?: string; /** the phone walkthroughs press it by this, whatever its words say (tools/live-test) */ testID?: string;
}) {
  const t = usePanelTheme();
  const bg = color ?? { primary: t.primary, secondary: t.cardAlt, ghost: 'transparent', danger: t.danger, accent: t.accent, cta: t.cta, paper: PAPER.bg }[kind];
  const fg = kind === 'paper' ? PAPER.ink : kind === 'secondary' || kind === 'ghost' ? (kind === 'ghost' ? t.primary : t.text) : kind === 'cta' ? t.ctaText : kind === 'primary' && !color ? t.primaryText : kind === 'accent' && !color ? (t.dark || t.accent === t.cta ? t.ctaText : inkOn(t.accent)) : kind === 'danger' && !color && t.dark ? '#1B1206' : '#FFFFFF';
  const h = { sm: 36, md: 48, lg: 60, xl: 72 }[size];
  const fs = { sm: 14, md: 16, lg: 19, xl: 21 }[size];
  const Label = /\s/.test(title) ? Text : FitText; // one long word can't go onto a second line
  return (
    <Pressable
      testID={testID}
      hitSlop={size === 'sm' ? { top: 4, bottom: 4 } : undefined}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityHint={hint}
      disabled={disabled || loading}
      onPressIn={TRACING ? (e) => { const waited = touchWait(e); trace('press-in', { title, waited }); if (testID) answers.press(testID, waited); } : undefined}
      onPressOut={TRACING ? () => trace('press-out', { title }) : undefined}
      onPress={TRACING && onPress ? (e) => { trace('press', { title }); onPress(e); } : onPress}
      style={({ pressed }) => [
        { minHeight: h, paddingVertical: 4, borderRadius: size === 'sm' ? 12 : 18, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: size === 'sm' ? 14 : 20, gap: 8, maxWidth: '100%' },
        (disabled || loading) && { opacity: 0.5 },
        pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={fs + 4} color={fg} /> : null}
      <Label style={{ color: fg, fontFamily: BIG_FONT, fontSize: fs, letterSpacing: -0.2, flexShrink: 1, textAlign: 'center' }} numberOfLines={/\s/.test(title) ? 2 : 1} maxFontSizeMultiplier={1.4}>{title}</Label>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, size = 48, color, bg, style, badge, testID }: {
  testID?: string; icon: IconName; onPress?: () => void; label: string; size?: number; color?: string; bg?: string; style?: StyleProp<ViewStyle>; badge?: boolean;
}) {
  const t = usePanelTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg ?? t.overlay, alignItems: 'center', justifyContent: 'center' },
        bg === undefined && cardShadow(t),
        pressed && { opacity: 0.8, transform: [{ scale: 0.95 }] },
        style,
      ]}
    >
      <Ionicons name={icon} size={size * 0.48} color={color ?? t.text} />
      {badge ? <View style={{ position: 'absolute', top: 8, right: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: t.accent }} /> : null}
    </Pressable>
  );
}

/** A square with a picture: "more", close or back at the top of a page. `tall`: beside a big button, as tall as it is. */
export function SquareButton({ icon, label, onPress, on, loading, kind = 'secondary', tall, tint, testID }: { /** its picture's own colour */ tint?: string; testID?: string; tall?: boolean; icon: IconName; label: string; onPress?: () => void; on?: boolean; loading?: boolean; kind?: 'secondary' | 'paper' }) {
  const t = usePanelTheme();
  const bg = on ? t.text : kind === 'paper' ? PAPER.bg : t.cardAlt, fg = on ? t.bg : kind === 'paper' ? PAPER.ink : t.text;
  return (
    <Pressable testID={testID} onPress={onPress} disabled={loading} accessibilityRole="button" accessibilityLabel={label} accessibilityState={on === undefined ? undefined : { selected: on }}
      style={({ pressed }) => [{ width: tall ? 60 : 48, minHeight: tall ? 60 : 48, borderRadius: 18, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]}>
      {loading ? <ActivityIndicator color={fg} /> : <Ionicons name={icon} size={tall ? 25 : 23} color={tint ?? fg} />}
    </Pressable>
  );
}

/** One way on, in big plain words with a line under it: no box, no border. For menus and "more" sheets. */
export function BigRow({ title, sub, onPress, icon, right, label, testID }: { testID?: string; title: string; sub?: string; onPress: () => void; icon?: IconName; right?: ReactNode; label?: string }) {
  const t = usePanelTheme();
  const onHeader = useContext(HeaderCtx);
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? (sub ? `${title}, ${sub}` : title)}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 9 }, pressed && { opacity: 0.6 }]}>
      {icon ? <Ionicons name={icon} size={25} color={onHeader ? t.headerText : t.primary} /> : null}
      <View style={{ flex: 1 }}>
        <T variant="displaySm">{title}</T>
        {sub ? <T variant="small">{sub}</T> : null}
      </View>
      {right === undefined ? <Ionicons name="chevron-forward" size={20} color={onHeader ? t.headerMuted : t.muted} /> : right}
    </Pressable>
  );
}

export function Chip({ label, spoken, selected, onPress, color, icon, dot, big }: { label: string; /** for a screen reader, when the words alone don't say what they are for */ spoken?: string; selected?: boolean; onPress?: () => void; color?: string; icon?: IconName; dot?: string; /** a full 48-point target */ big?: boolean }) {
  const t = usePanelTheme();
  const active = color ?? t.primary;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 4, minHeight: big ? 48 : 40, borderRadius: 14, backgroundColor: selected ? active : t.cardAlt },
        big && { maxWidth: '100%' },
        pressed && { opacity: 0.85 },
      ]}
    >
      {dot ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot, borderWidth: selected ? 1.5 : 0, borderColor: '#fff' }} /> : null}
      {icon ? <Ionicons name={icon} size={16} color={selected ? (color ? '#fff' : t.primaryText) : t.text} /> : null}
      <Text style={{ color: selected ? (color ? '#fff' : t.primaryText) : t.text, fontWeight: '700', fontSize: 15, flexShrink: 1 }} maxFontSizeMultiplier={1.5}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, style, gap = 10 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Section({ title, children, right, style }: { title?: string; children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: 30 }, style]}>
      {title ? (
        <Row style={{ justifyContent: 'space-between', marginBottom: 10, paddingHorizontal: 4 }}>
          <T variant="display">{title}</T>
          {right}
        </Row>
      ) : null}
      {children}
    </View>
  );
}

/** Words most people only need once: one line to tap, and the rest opens under it. Never put a switch or a setting in here. */
export function Fold({ title, children, open: first = false }: { title: string; children: ReactNode; open?: boolean }) {
  const t = usePanelTheme();
  const [open, setOpen] = useState(first);
  return (
    <View style={{ borderRadius: radius.lg, backgroundColor: t.card, overflow: 'hidden', borderWidth: t.dark ? 1 : 0, borderColor: t.border }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10 }, pressed && { opacity: 0.6 }]}>
        <T style={{ flex: 1, fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 24 }}>{title}</T>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={22} color={t.muted} />
      </Pressable>
      {open ? <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 10 }}>{children}</View> : null}
    </View>
  );
}

/**
 * A pressable row with another button inside it. The iPhone reads a pressable as one single thing, so with
 * VoiceOver the inner button couldn't be reached at all: there the row steps back, and its words become the
 * item that is read and pressed (a press on them still lands on the row).
 */
export const holdsButtons = Platform.OS === 'ios' ? { accessible: false as const } : {};
export const rowWords = (label: string) => (Platform.OS === 'ios' ? { accessible: true as const, accessibilityRole: 'button' as const, accessibilityLabel: label } : {});

export function ListItem({ icon, iconColor, title, subtitle, right, onPress, danger, chevron = !!onPress, checked }: {
  icon?: IconName; iconColor?: string; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; danger?: boolean; chevron?: boolean;
  /** a row that is one on/off switch */ checked?: boolean;
}) {
  const t = usePanelTheme();
  const inner = !!right && !!onPress && checked === undefined; // another button at the end of the row
  return (
    <Pressable {...(inner ? holdsButtons : {})} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={right ? undefined : subtitle ? `${title}, ${subtitle}` : title}
      {...(checked !== undefined && Platform.OS === 'ios' ? { accessibilityRole: 'switch' as const, accessibilityState: { checked }, accessibilityLabel: subtitle ? `${title}, ${subtitle}` : title } : {})} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 14 }, pressed && { opacity: 0.6 }]}>
      {icon ? (
        <View style={{ width: 28, alignItems: 'center' }}>
          <Ionicons name={icon} size={23} color={iconColor ?? (danger ? t.danger : t.primary)} />
        </View>
      ) : null}
      <View style={{ flex: 1 }} {...(inner ? rowWords(subtitle ? `${title}, ${subtitle}` : title) : {})}>
        <T style={{ fontSize: 17, fontWeight: '700', color: danger ? t.danger : t.text }}>{title}</T>
        {subtitle ? <T variant="small">{subtitle}</T> : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={18} color={t.muted} /> : null}
    </Pressable>
  );
}

export function Divider() {
  const t = usePanelTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border }} />;
}

export function ToggleRow({ title, subtitle, value, onChange, icon }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; icon?: IconName }) {
  const t = usePanelTheme();
  return (
    <ListItem
      icon={icon}
      title={title}
      subtitle={subtitle}
      chevron={false}
      checked={value}
      onPress={() => onChange(!value)}
      right={<Switch value={value} onValueChange={onChange} accessibilityLabel={title} trackColor={{ true: t.primary, false: t.border }} thumbColor="#fff" />}
    />
  );
}

export function Input(props: TextInputProps & { label?: string }) {
  const t = usePanelTheme();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <TextInput
        placeholderTextColor={t.muted}
        {...rest}
        style={[{ backgroundColor: t.cardAlt, color: t.text, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17 }, style]}
      />
    </View>
  );
}

export function Stat({ value, label, color, icon }: { value: string; label: string; color?: string; icon?: IconName }) {
  const t = usePanelTheme(), { fontScale } = useWindowDimensions(); // as wide as its figure: a long one takes the next line whole
  return (
    <View style={{ flex: 1, minWidth: Math.max(140, Math.ceil(figureWidth(value) * 27 * Math.min(fontScale, 1.4)) + 31), backgroundColor: t.card, borderRadius: radius.md, padding: 14, gap: 2 }}>
      {icon ? <Ionicons name={icon} size={18} color={color ?? t.primary} style={{ marginBottom: 4 }} /> : null}
      <T variant="stat" color={color && readable(color, [t.card])}>{value}</T>
      <T variant="small">{label}</T>
    </View>
  );
}

export function Progress({ value, color, height = 8 }: { value: number; color?: string; height?: number }) {
  const t = usePanelTheme();
  return (
    <View style={{ height, borderRadius: height, backgroundColor: t.cardAlt, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, height: '100%', borderRadius: height, backgroundColor: color ?? t.primary }} />
    </View>
  );
}

export { Avatar } from './Avatar';

export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: ReactNode }) {
  const t = usePanelTheme();
  return (
    <View style={{ alignItems: 'center', padding: 32, gap: 10 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: t.primary + '1A', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={34} color={t.primary} />
      </View>
      <T variant="h2" center>{title}</T>
      <T variant="small" center style={{ maxWidth: 300 }}>{text}</T>
      {action}
    </View>
  );
}
