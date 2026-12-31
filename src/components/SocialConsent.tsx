import React, { useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import type { FeedPost } from '../core/communityPosts';
import { SOCIAL_WORDS as W, ShownName, creditFor, needsAsking, readName, yesFor } from '../core/socialShare';
import { sayYes, takeBack, useSocial } from '../services/socialShare';
import { toast } from '../state/store';
import { useTheme } from '../theme';
import { Button, T, ToggleRow } from './ui';

export interface SocialChoice { on: boolean; adult: boolean; kind: ShownName['kind']; typed: string }
export const NO_CHOICE: SocialChoice = { on: false, adult: false, kind: 'none', typed: '' };
/** The choice as something that can be kept, or null while it isn't finished (then nobody shares it, and posting goes ahead as usual). */
export const finished = (c: SocialChoice): { name: ShownName; adult: true } | null => { const n = readName(c.kind, c.typed); return c.on && c.adult && 'name' in n ? { name: n.name, adult: true } : null; };

const NAMES: { kind: ShownName['kind']; label: string }[] = [{ kind: 'none', label: 'No name' }, { kind: 'first', label: 'First name' }, { kind: 'instagram', label: 'Instagram name' }];
/** Asked for one postcard, by itself, off until it is turned on (core/socialShare.ts). */
export function SocialConsent({ value: v, onChange }: { value: SocialChoice; onChange: (v: SocialChoice) => void }) {
  const t = useTheme(), n = readName(v.kind, v.typed);
  return (
    <View style={{ gap: 6 }}>
      <ToggleRow title={W.ask} value={v.on} onChange={(on) => onChange(on ? { ...v, on } : NO_CHOICE)} subtitle={v.on ? W.what : 'Only if you’d like. Your postcard is posted here either way.'} />
      {v.on ? (
        <View style={{ gap: 10, paddingBottom: 4 }}>
          <View accessibilityRole="radiogroup" accessibilityLabel="The name shown with it" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {NAMES.map((x) => {
              const on = v.kind === x.kind;
              return <Pressable key={x.kind} onPress={() => onChange({ ...v, kind: x.kind, typed: '' })} accessibilityRole="radio" accessibilityState={{ checked: on }} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 14, backgroundColor: on ? t.text : t.cardAlt }}><T style={{ fontWeight: '700' }} color={on ? t.bg : t.text}>{x.label}</T></Pressable>;
            })}
          </View>
          {v.kind !== 'none' ? <TextInput value={v.typed} onChangeText={(typed) => onChange({ ...v, typed })} maxLength={31} autoCapitalize={v.kind === 'first' ? 'words' : 'none'} autoCorrect={false} placeholder={v.kind === 'first' ? 'Your first name' : '@yourname'} placeholderTextColor={t.muted}
            accessibilityLabel={v.kind === 'first' ? 'Your first name' : 'Your Instagram name'} style={{ minHeight: 50, borderRadius: 14, paddingHorizontal: 14, fontSize: 17, color: t.text, backgroundColor: t.cardAlt }} /> : null}
          {v.typed && 'wrong' in n ? <T variant="small" color={t.danger}>{n.wrong}</T> : null}
          <ToggleRow title={W.adult} value={v.adult} onChange={(adult) => onChange({ ...v, adult })} />
          <T variant="small">{W.back}</T>
          {!finished(v) ? <T variant="small" style={{ fontWeight: '700' }}>{v.adult ? 'Add the name, or choose No name. Until then we won’t share it.' : 'We won’t share it until that’s on.'}</T> : null}
        </View>
      ) : null}
    </View>
  );
}

/** On your own post: say yes, see what you agreed, or take it back. */
export function SocialForPost({ post }: { post: FeedPost }) {
  const s = useSocial(), t = useTheme(), yes = yesFor(s, post), [choice, setChoice] = useState<SocialChoice>(NO_CHOICE), ok = finished(choice);
  if (!post.photo) return null;
  if (yes) return (
    <View style={{ gap: 6 }}>
      <T variant="small">You said yes to us sharing this on our social pages, {creditFor(yes.name) ? `with your name as “${yes.name.kind === 'none' ? '' : yes.name.text}”` : 'without your name'}.</T>
      <Button title="Take that back" icon="arrow-undo" kind="secondary" size="sm" onPress={() => takeBack(post.id).then(() => { setChoice(NO_CHOICE); toast(yes.upAt ? 'Taken back. We’ll take our post down.' : 'Taken back. We won’t share it.'); }).catch((e) => Alert.alert('Not done', e.message))} />
      <T variant="small" color={t.muted}>{W.back}</T>
    </View>
  );
  return (
    <View style={{ gap: 8 }}>
      {needsAsking(s, post) ? <T variant="small" style={{ fontWeight: '700' }}>This postcard has changed since you said yes, so we’re asking again.</T> : null}
      <SocialConsent value={choice} onChange={setChoice} />
      {ok ? <Button title="Yes, you can share it" kind="secondary" onPress={() => sayYes(post.id, ok).then(() => toast('Thank you!')).catch((e) => Alert.alert('Not done', e.message))} /> : null}
    </View>
  );
}
