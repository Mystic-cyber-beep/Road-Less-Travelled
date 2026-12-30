import { Ionicons } from '@expo/vector-icons';
import { TRACING, touchWait, trace } from '../services/trace';
import React, { ReactNode, createContext, useContext } from 'react';
import {
  ActivityIndicator, Platform, Pressable, StyleProp, StyleSheet, Switch, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle,
} from 'react-native';
import { Theme, cardShadow, radius, useTheme } from '../theme';

export type IconName = keyof typeof Ionicons.glyphMap;

/**
 * How far text may grow with the phone's text size setting. Reading text doubles; headings are already
 * big, so they grow less and whole words still fit across a small phone.
 */
export const textCap = (size: number) => (size >= 30 ? 1.25 : size >= 19 ? 1.4 : 2);

export function T({ children, style, variant = 'body', color, numberOfLines, center, adjustsFontSizeToFit, cap }: {
  /** the most this text may grow with the text size setting, where there is no room for the usual (a badge, a photo credit) */
  cap?: number;
  adjustsFontSizeToFit?: boolean;
  children: ReactNode; style?: StyleProp<TextStyle>; variant?: 'hero' | 'title' | 'h2' | 'body' | 'small' | 'label' | 'stat' | 'display' | 'displaySm' | 'displayLg' | 'eyebrow' | 'serifNum' | 'place';
  color?: string; numberOfLines?: number; center?: boolean;
}) {
  const t = useTheme();
  const onHeader = useContext(HeaderCtx);
  const v = VARIANTS[variant];
  const muted = onHeader ? t.headerMuted : t.muted;
  const size = StyleSheet.flatten([v, style])?.fontSize ?? 16;
  return (
    <Text maxFontSizeMultiplier={cap ?? textCap(size)} numberOfLines={numberOfLines} adjustsFontSizeToFit={adjustsFontSizeToFit} style={[{ color: color ?? (variant === 'small' || variant === 'label' ? muted : variant === 'eyebrow' ? (onHeader ? t.headerMuted : t.accentText) : onHeader ? t.headerText : t.text) }, v, center && { textAlign: 'center' }, style]}>
      {children}
    </Text>
  );
}

const HeaderCtx = createContext(false);
/** Text inside defaults to the brand header colours (ivory on forest). Cards inside reset it with OffHeader. */
export const OnHeader = ({ children }: { children: ReactNode }) => <HeaderCtx.Provider value>{children}</HeaderCtx.Provider>;
export const OffHeader = ({ children }: { children: ReactNode }) => <HeaderCtx.Provider value={false}>{children}</HeaderCtx.Provider>;

const VARIANTS: Record<string, TextStyle> = {
  hero: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  /** Strong contemporary sans for headings ("Where to next?") */
  display: { fontFamily: 'Barlow_700Bold', fontSize: 25, lineHeight: 30, letterSpacing: -0.2 },
  /** Brand display: bold condensed capitals, as in the wordmark */
  displayLg: { fontFamily: 'BarlowCondensed_700Bold', fontSize: 34, lineHeight: 38, letterSpacing: 0.6, textTransform: 'uppercase' },
  /** A place's name, as big as its photo deserves (size it with nameSize in core/feedWords.ts) */
  place: { fontFamily: 'Barlow_700Bold', fontSize: 54, letterSpacing: -1 },
  /** Small spaced capitals above headings */
  eyebrow: { fontSize: 12, fontWeight: '800', letterSpacing: 1.6, textTransform: 'uppercase' },
  /** Big condensed numbers in stats and the passport */
  serifNum: { fontFamily: 'BarlowCondensed_700Bold', fontSize: 32, lineHeight: 36, letterSpacing: 0.2 },
  displaySm: { fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 24, letterSpacing: -0.1 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.3 },
  h2: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  stat: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
};

/** `label`: what a screen reader says for a card that can be pressed, when its own words (and icons) don't make a clear name. */
export function Card({ children, style, onPress, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  const t = useTheme();
  const base: ViewStyle = { backgroundColor: t.card, borderRadius: radius.md, padding: 16, borderWidth: t.dark ? 1 : 0, borderColor: t.border };
  if (onPress)
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [base, cardShadowLite(t), pressed && { opacity: 0.85 }, style]}>
        <OffHeader>{children}</OffHeader>
      </Pressable>
    );
  return <View style={[base, cardShadowLite(t), style]}><OffHeader>{children}</OffHeader></View>;
}

const cardShadowLite = (t: Theme): ViewStyle => ({
  shadowColor: t.shadow, shadowOpacity: t.dark ? 0 : 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: t.dark ? 0 : 2,
});

export function Button({ title, onPress, icon, kind = 'primary', size = 'md', disabled, loading, style, color }: {
  title: string; onPress?: (e?: any) => void; icon?: IconName; kind?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent' | 'cta';
  size?: 'md' | 'lg' | 'xl' | 'sm'; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; color?: string;
}) {
  const t = useTheme();
  const bg = color ?? { primary: t.primary, secondary: t.cardAlt, ghost: 'transparent', danger: t.danger, accent: t.accent, cta: t.cta }[kind];
  const fg = kind === 'secondary' || kind === 'ghost' ? (kind === 'ghost' ? t.primary : t.text) : kind === 'cta' ? t.ctaText : kind === 'primary' && !color ? t.primaryText : kind === 'accent' && !color ? t.ctaText : kind === 'danger' && !color && t.dark ? '#1B1206' : '#FFFFFF';
  const h = { sm: 36, md: 48, lg: 56, xl: 72 }[size];
  const fs = { sm: 14, md: 16, lg: 17, xl: 20 }[size];
  return (
    <Pressable
      hitSlop={size === 'sm' ? { top: 4, bottom: 4 } : undefined}
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || loading}
      onPressIn={TRACING ? (e) => trace('press-in', { title, waited: touchWait(e) }) : undefined}
      onPressOut={TRACING ? () => trace('press-out', { title }) : undefined}
      onPress={TRACING && onPress ? (e) => { trace('press', { title }); onPress(e); } : onPress}
      style={({ pressed }) => [
        { minHeight: h, paddingVertical: 4, borderRadius: size === 'xl' ? radius.lg : radius.pill, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: size === 'sm' ? 14 : 20, gap: 8, maxWidth: '100%' },
        kind === 'ghost' && { borderWidth: 1.5, borderColor: t.border },
        (disabled || loading) && { opacity: 0.5 },
        pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={fs + 4} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: fs, fontWeight: '700', letterSpacing: kind === 'cta' ? 0.4 : 0, flexShrink: 1, textAlign: 'center' }} numberOfLines={/\s/.test(title) ? 2 : 1} adjustsFontSizeToFit={!/\s/.test(title)} minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, size = 48, color, bg, style, badge }: {
  icon: IconName; onPress?: () => void; label: string; size?: number; color?: string; bg?: string; style?: StyleProp<ViewStyle>; badge?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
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

export function Chip({ label, selected, onPress, color, icon, dot }: { label: string; selected?: boolean; onPress?: () => void; color?: string; icon?: IconName; dot?: string }) {
  const t = useTheme();
  const active = color ?? t.primary;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 4, minHeight: 36, borderRadius: radius.pill, backgroundColor: selected ? active : t.overlay, borderWidth: 1, borderColor: selected ? active : t.border },
        pressed && { opacity: 0.85 },
      ]}
    >
      {dot ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot, borderWidth: selected ? 1.5 : 0, borderColor: '#fff' }} /> : null}
      {icon ? <Ionicons name={icon} size={16} color={selected ? (color ? '#fff' : t.primaryText) : t.text} /> : null}
      <Text style={{ color: selected ? (color ? '#fff' : t.primaryText) : t.text, fontWeight: '600', fontSize: 14, flexShrink: 1 }} maxFontSizeMultiplier={1.5}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, style, gap = 10 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Section({ title, children, right, style }: { title?: string; children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: 22 }, style]}>
      {title ? (
        <Row style={{ justifyContent: 'space-between', marginBottom: 10, paddingHorizontal: 4 }}>
          <T variant="label">{title}</T>
          {right}
        </Row>
      ) : null}
      {children}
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
  const t = useTheme();
  const inner = !!right && !!onPress && checked === undefined; // another button at the end of the row
  return (
    <Pressable {...(inner ? holdsButtons : {})} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={right ? undefined : subtitle ? `${title}, ${subtitle}` : title}
      {...(checked !== undefined && Platform.OS === 'ios' ? { accessibilityRole: 'switch' as const, accessibilityState: { checked }, accessibilityLabel: subtitle ? `${title}, ${subtitle}` : title } : {})} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 14 }, pressed && { opacity: 0.6 }]}>
      {icon ? (
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: (iconColor ?? (danger ? t.danger : t.primary)) + '22', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={19} color={iconColor ?? (danger ? t.danger : t.primary)} />
        </View>
      ) : null}
      <View style={{ flex: 1 }} {...(inner ? rowWords(subtitle ? `${title}, ${subtitle}` : title) : {})}>
        <T style={{ fontWeight: '600', color: danger ? t.danger : t.text }}>{title}</T>
        {subtitle ? <T variant="small">{subtitle}</T> : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={18} color={t.muted} /> : null}
    </Pressable>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border }} />;
}

export function ToggleRow({ title, subtitle, value, onChange, icon }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; icon?: IconName }) {
  const t = useTheme();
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
  const t = useTheme();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <TextInput
        placeholderTextColor={t.muted}
        {...rest}
        style={[{ backgroundColor: t.cardAlt, color: t.text, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, borderWidth: 1, borderColor: t.border }, style]}
      />
    </View>
  );
}

export function Stat({ value, label, color, icon }: { value: string; label: string; color?: string; icon?: IconName }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 140, backgroundColor: t.card, borderRadius: radius.md, padding: 14, gap: 2, borderWidth: t.dark ? 1 : 0, borderColor: t.border }}>
      {icon ? <Ionicons name={icon} size={18} color={color ?? t.primary} style={{ marginBottom: 4 }} /> : null}
      <T variant="stat" color={color}>{value}</T>
      <T variant="small">{label}</T>
    </View>
  );
}

export function Progress({ value, color, height = 8 }: { value: number; color?: string; height?: number }) {
  const t = useTheme();
  return (
    <View style={{ height, borderRadius: height, backgroundColor: t.cardAlt, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, height: '100%', borderRadius: height, backgroundColor: color ?? t.primary }} />
    </View>
  );
}

export function Avatar({ emoji, color, size = 44 }: { emoji?: string | null; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#ffffffaa' }}>
      <Text style={{ fontSize: size * 0.5 }}>{emoji ?? '🚗'}</Text>
    </View>
  );
}

export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: ReactNode }) {
  const t = useTheme();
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
