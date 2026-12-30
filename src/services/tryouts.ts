import { useEffect, useState } from 'react';
import { STORE } from '../config/release';
import { kvGet } from '../data/db';

/**
 * Page ideas waiting for Kara's choice. They can only be seen in a walkthrough's build (EXPO_PUBLIC_SAMPLE_DATA), where the
 * setting `try:<page>` picks one, so nobody's app changes before a choice is made. Take the losing ones out once it is.
 */
export type Try = { home: 'photo' | 'roads'; journeys: 'roads'; profile: 'road' };
const ON = process.env.EXPO_PUBLIC_SAMPLE_DATA === '1' && !STORE;

export function useTry<K extends keyof Try>(page: K): Try[K] | null {
  const [v, setV] = useState<Try[K] | null>(null);
  useEffect(() => { if (ON) kvGet<Try[K] | null>(`try:${page}`, null).then(setV, () => {}); }, [page]);
  return v;
}
