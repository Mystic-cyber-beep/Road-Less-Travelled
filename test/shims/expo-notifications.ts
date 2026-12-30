/** Fake expo-notifications: remembers what would have been shown. */
const g = globalThis as any;
g.__notifications ??= [] as any[];
export const AndroidImportance = { HIGH: 4, DEFAULT: 3, LOW: 2, NONE: 0 };
export const setNotificationChannelAsync = async () => null;
export const requestPermissionsAsync = async () => ({ granted: true });
export const scheduleNotificationAsync = async (req: any) => {
  // the same identifier replaces the notification, as on the phone
  if (req.identifier) g.__notifications = g.__notifications.filter((n: any) => n.identifier !== req.identifier);
  g.__notifications.push(req);
  return req.identifier ?? String(g.__notifications.length);
};
export const dismissNotificationAsync = async (id: string) => { g.__notifications = g.__notifications.filter((n: any) => n.identifier !== id); };
export const getLastNotificationResponseAsync = async () => null;
export const addNotificationResponseReceivedListener = () => ({ remove() {} });
export const getPresentedNotificationsAsync = async () => g.__notifications.map((n: any) => ({ request: n }));
/** Channels a phone already has: tests set g.__channels. */
export const getNotificationChannelAsync = async (id: string) => g.__channels?.[id] ?? null;
export const deleteNotificationChannelAsync = async (id: string) => { delete g.__channels?.[id]; };
export const cancelScheduledNotificationAsync = dismissNotificationAsync;
