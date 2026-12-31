import React, { ReactNode, useState } from 'react';
import { Pressable, useWindowDimensions } from 'react-native';
import { shortWords } from '../core/postWords';
import type { Paper } from './FeedCard';
import { T } from './ui';

const SIZE = 16.5, LINE = 23, CAP = 1.8;
/**
 * What somebody wrote with their post, just as they wrote it: all of it when it is short, or the first three lines and "more".
 * Always under the photo. Nothing at all when they wrote nothing. A link in it is only writing: it can't be pressed.
 */
export function PostWords({ words, w, p, all, first, onOpen }: { words: string; /** how wide it is */ w: number; p: Paper; /** never shortened: the post is open */ all?: boolean; /** goes in front, on the same line */ first?: ReactNode; onOpen?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false), { fontScale } = useWindowDimensions(), st = { fontSize: SIZE, lineHeight: LINE };
  if (!words && !first) return null;
  const short = shortWords(words, w / (SIZE * Math.min(CAP, fontScale || 1)));
  if (all || !short.more) return <T cap={CAP} color={p.ink} style={st}>{first}{words}</T>;
  const turn = () => { setOpen(!open); onOpen?.(!open); };
  return (
    <Pressable onPress={turn} accessibilityRole="button" accessibilityLabel={open ? words : short.text} accessibilityHint={open ? 'Shows less' : 'Shows all of it'} accessibilityState={{ expanded: open }} style={({ pressed }) => [{ minHeight: 48 }, pressed && { opacity: 0.7 }]}>
      <T cap={CAP} color={p.ink} style={st}>{first}{open ? words : short.text}<T cap={CAP} color={p.soft} style={{ ...st, fontWeight: '800' }}>{open ? '  less' : ' more'}</T></T>
    </Pressable>
  );
}
