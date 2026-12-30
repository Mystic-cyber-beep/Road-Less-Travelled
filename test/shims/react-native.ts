/** Just enough of react-native for service modules under test. */
export const Platform = { OS: 'android', Version: 34, select: (o: any) => o.android ?? o.default };
export const PermissionsAndroid = { check: async () => true, request: async () => 'granted' };
export const Linking = { openSettings: async () => {}, openURL: async () => {} };
export const AppState = { addEventListener: () => ({ remove() {} }), currentState: 'active' };
/** Every question asked, with its buttons; `__answer` is the button that gets pressed (none: dismissed). */
(globalThis as any).__alerts ??= [];
export const Alert = { alert: (title: string, text?: string, buttons: { text: string; onPress?: () => void }[] = [], o: { onDismiss?: () => void } = {}) => {
  const g = globalThis as any;
  g.__alerts.push({ title, text, buttons: buttons.map((b) => b.text) });
  const b = buttons.find((x) => x.text === g.__answer);
  if (b) b.onPress?.(); else o.onDismiss?.();
} };
