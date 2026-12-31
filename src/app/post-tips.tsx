import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusTag } from '../components/brand';
import { Avatar, Button, Card, Empty, Row, T } from '../components/ui';
import * as C from '../core/communityPosts';
import { COMMENT_MAX, CommentView, Thread, commentProblems, deleteComment, reportComment, threadsFor } from '../core/postComments';
import { whereOf } from '../core/feedWords';
import { regionLine } from '../core/postRegions';
import { isSecret, keptLine } from '../core/postWords';
import { addTip, useCommunity } from '../services/communityTest';
import { actOnPost } from '../services/postGone';
import { toast } from '../state/store';
import { radius, useTheme } from '../theme';

/**
 * Tips on a community post: short, useful notes about the public place (access, parking, conditions,
 * the best time to go), one level of replies, no private messages. In this test build they stay on
 * the phone under the two test explorers; the author can delete, others can report or block.
 */
export default function PostTips() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { s, actor } = useCommunity();
  const who: C.AccountId = actor === 'moderator' ? 'explorer-a' : actor;
  const post = useMemo(() => C.feedFor(s, who).find((p) => p.id === id) ?? null, [s, who, id]);
  const threads = useMemo(() => (post ? threadsFor(s, who, post.id) : []), [s, who, post]);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentView | null>(null);
  const [busy, setBusy] = useState(false);

  const run = (fn: (st: C.CommunityState) => C.CommunityState, done: string) => actOnPost(fn).then(() => toast(done)).catch((e) => Alert.alert('Not done', e.message));
  const menu = (c: CommentView) => {
    if (c.mine) {
      Alert.alert('Your tip', 'Delete it? It disappears for everyone straight away.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => run((st) => deleteComment(st, who, c.id), 'Tip deleted') },
      ]);
      return;
    }
    Alert.alert(c.authorName, 'What would you like to do?', [
      { text: 'Report this tip', onPress: () => Alert.alert('Report', 'Why should a moderator look at this?', [
        ...(['unsafe', 'inappropriate', 'private', 'other'] as C.ReportReason[]).map((r) => ({ text: C.REPORT_REASONS[r], onPress: () => run((st) => reportComment(st, who, c.id, r), 'Reported: hidden for you and sent to a moderator') })),
      ], { cancelable: true }) },
      { text: `Block ${c.authorName}`, style: 'destructive', onPress: () => run((st) => C.block(st, who, c.authorPublicId), `You won’t see ${c.authorName}’s posts or tips`) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  const send = async () => {
    if (!post) return;
    setBusy(true);
    try {
      await addTip(post.id, text, replyTo?.id);
      setText('');
      setReplyTo(null);
    } catch (e: any) {
      Alert.alert('Not added', e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!post) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Stack.Screen options={{ title: 'Tips' }} />
        <Empty icon="chatbubbles-outline" title="This post isn’t in your feed" text={actor === 'moderator' ? 'Switch to a test explorer to read and add tips.' : 'It may have been withdrawn, hidden after reports, or you blocked its author.'} />
      </View>
    );
  }
  const problems = text.trim() ? commentProblems(text) : [];
  const tipRow = (c: CommentView, reply: boolean) => (
    <View key={c.id} style={{ flexDirection: 'row', gap: 10, paddingLeft: reply ? 40 : 0 }}>
      {c.deleted ? <View style={{ width: reply ? 28 : 34 }} /> : <Avatar mine={c.mine} name={c.authorName} color={t.primary} size={reply ? 28 : 34} />}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {c.deleted ? <T variant="small" style={{ fontStyle: 'italic' }}>Tip deleted by its author</T> : (
          <>
            <Row gap={6}>
              <T style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>{c.authorName}{c.mine ? ' · you' : ''}</T>
              {c.test ? <StatusTag kind="test" label="Test" /> : null}
              <T variant="small">{c.month}</T>
            </Row>
            <T>{c.text}</T>
            <Row gap={16} style={{ marginTop: 2 }}>
              {!reply ? (
                <Pressable onPress={() => setReplyTo(c)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Reply to ${c.authorName}`}>
                  <T variant="small" style={{ fontWeight: '800' }}>Reply</T>
                </Pressable>
              ) : null}
              <Pressable onPress={() => menu(c)} hitSlop={8} accessibilityRole="button" accessibilityLabel={c.mine ? 'Delete your tip' : `More: report or block ${c.authorName}`}>
                <T variant="small" style={{ fontWeight: '800' }}>{c.mine ? 'Delete' : 'Report or block'}</T>
              </Pressable>
            </Row>
          </>
        )}
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: `Tips · ${post.place.name}` }} />
      <FlatList<Thread> data={threads} keyExtractor={(x) => x.id} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <Card style={{ gap: 6, backgroundColor: t.paper }}>
            <Row gap={8}><Ionicons name="location" size={16} color={C.postKindInfo(post.place.kind).color} /><T style={{ fontWeight: '800', flex: 1 }}>{post.place.name}</T>{post.test ? <StatusTag kind="test" label="Test post" /> : null}</Row>
            <T variant="small">{isSecret(post.place) ? keptLine(whereOf(post.place.name, post.region), post.place.name) : regionLine(post.region)} · posted by {post.authorName}</T>
            <T variant="small">Tips are short, useful notes about this public place: access, parking, conditions, the best time to go. No private messages, contact details or links. Test tips stay on this phone.</T>
          </Card>
        }
        ListEmptyComponent={<Empty icon="chatbubbles-outline" title="No tips yet" text="Been here? Add something that would help the next explorer." />}
        renderItem={({ item }) => <View style={{ gap: 10 }}>{tipRow(item, false)}{item.replies.map((r) => tipRow(r, true))}</View>} />
      <View style={{ borderTopWidth: 1, borderColor: t.border, backgroundColor: t.card, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 10, gap: 6 }}>
        {replyTo ? (
          <Row gap={6}>
            <T variant="small" style={{ flex: 1 }} numberOfLines={1}>Replying to {replyTo.authorName}</T>
            <Pressable onPress={() => setReplyTo(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancel reply"><T variant="small" style={{ fontWeight: '800' }}>Cancel</T></Pressable>
          </Row>
        ) : null}
        <Row gap={8} style={{ alignItems: 'flex-end' }}>
          <TextInput value={text} onChangeText={setText} placeholder={replyTo ? 'Your reply' : 'Add a useful tip'} placeholderTextColor={t.muted} multiline maxLength={COMMENT_MAX}
            accessibilityLabel={replyTo ? 'Your reply' : 'Add a useful tip'}
            style={{ flex: 1, maxHeight: 120, backgroundColor: t.cardAlt, color: t.text, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, borderWidth: 1, borderColor: t.border }} />
          <Button title="Send" icon="send" size="sm" onPress={send} disabled={!text.trim() || !!problems.length || busy} loading={busy} />
        </Row>
        <T variant="small">{problems[0] ?? `${text.trim().length}/${COMMENT_MAX} · posting as ${s.profiles[who]?.name ?? C.TEST_ACCOUNTS[who].defaultName}`}</T>
      </View>
    </KeyboardAvoidingView>
  );
}
