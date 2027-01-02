// Kept with the phone's other things (`__phoneStorage`, when a test makes several phones), and gone with them.
const g = globalThis as any, kept: Map<string, string> = g.__phoneStorage ?? new Map();
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1, AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 2;
export const getItemAsync = async (k: string) => kept.get(`secure:${k}`) ?? null;
export const setItemAsync = async (k: string, v: string) => { kept.set(`secure:${k}`, v); };
