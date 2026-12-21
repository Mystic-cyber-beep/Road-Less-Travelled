/** Fake expo-notifications: remembers what would have been shown. */
const g = globalThis as any;
g.__notifications ??= [] as any[];
export const AndroidImportance = { HIGH: 4, DEFAULT: 3 };
export const setNotificationChannelAsync = async () => null;
export const requestPermissionsAsync = async () => ({ granted: true });
export const scheduleNotificationAsync = async (req: any) => { g.__notifications.push(req); return String(g.__notifications.length); };
export const getLastNotificationResponseAsync = async () => null;
export const addNotificationResponseReceivedListener = () => ({ remove() {} });
