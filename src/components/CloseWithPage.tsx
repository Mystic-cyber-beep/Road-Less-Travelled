import { useIsFocused, useLocalSearchParams, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';
import { holdWords, pageInFront, sheetStep, sheetUp, typingInSheet } from '../core/sheetClose';

type Leaf = { index?: number; routes: { key?: string; name: string; params?: object; state?: Leaf }[] };
/** The page in front, by its own key: the same kind of page for another place is another page. */
const front = (s: Leaf | undefined): string => { const r = s?.routes[s.index ?? s.routes.length - 1]; return !r ? '' : r.state ? front(r.state) : `${r.key ?? r.name} ${JSON.stringify(r.params ?? {})}`; };

/** Put beside every sheet or full-screen picture while it is showing (Sheet does it itself): it closes when another page opens under it. */
export function CloseWithPage({ onClose, everyPage }: { onClose: () => void; /** it belongs to no page: the ones in the root layout */ everyPage?: boolean }) {
  return everyPage ? <OverAll onClose={onClose} /> : <OverOne onClose={onClose} />;
}
function OverAll({ onClose }: { onClose: () => void }) { useCloses(front(useRootNavigationState() as Leaf), onClose); return null; }
function OverOne({ onClose }: { onClose: () => void }) {
  const here = JSON.stringify(useLocalSearchParams()), focused = useIsFocused();
  useCloses(focused ? here : null, onClose);
  return null;
}
function useCloses(where: string | null, onClose: () => void) {
  const at = useRef<string | null>(null), shut = useRef(onClose);
  shut.current = onClose;
  useEffect(() => sheetUp(), []);
  useEffect(() => { const s = sheetStep(at.current, where, typingInSheet()); at.current = s.at; if (s.close) shut.current(); }, [where]);
}

/** Once, in the root layout: a link that waited for a sheet is let go when another page is opened. */
export function PageInFront() { const p = front(useRootNavigationState() as Leaf); useEffect(() => pageInFront(p), [p]); return null; }

/** Said by whatever has a box to type in, or things to tick, inside a sheet: `on` while there is something in it that would be lost. */
export function useWords(on: boolean) { useEffect(() => (on ? holdWords() : undefined), [on]); }
