import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Share, View } from 'react-native';
import { EmptyState } from '../components/EmptyState';
import { Avatar, Button, Card, Divider, Input, ListItem, Row, Section, T } from '../components/ui';
import { askToShare, createFamily, inviteLink, joinFamily, leaveFamily, loadFamily, parseInvite, regenerateInvite, removeMember, setCloudConfig } from '../services/cloud';
import { fullSync } from '../services/sync';
import { getPendingInvite } from '../services/invite';
import { useApp } from '../state/store';
import { useTheme } from '../theme';

export default function Family() {
  const t = useTheme();
  const params = useLocalSearchParams<{ code?: string; url?: string; key?: string }>();
  const cloud = useApp((s) => s.cloud);
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const [familyName, setFamilyName] = useState('Our family');
  const [invite, setInvite] = useState(params.code ?? '');
  const [busy, setBusy] = useState(false);

  // an invitation opened earlier (possibly before the app was set up) is kept until used
  useEffect(() => {
    getPendingInvite().then((c) => { if (c && !params.code) setInvite(c); });
  }, []);

  // Opened from an invite link: configure the server automatically.
  useEffect(() => {
    (async () => {
      if (params.url && params.key && !cloud.configured) await setCloudConfig({ url: params.url, anonKey: params.key });
    })();
  }, [params.url, params.key]);

  useEffect(() => {
    if (cloud.signedIn) loadFamily().catch(() => {}).then(() => fullSync()).catch(() => {});
  }, [cloud.signedIn]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e: any) {
      Alert.alert('Family', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!cloud.signedIn) {
    return (
      <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 16 }}>
        {invite ? (
          <Card style={{ gap: 6 }}>
            <T style={{ fontWeight: '700' }}>You’ve been invited to join a family group 🎉</T>
            <T>Create your account (or sign in), choose whether to share your roads, and you’re in. Your invitation is saved on this phone.</T>
            <T variant="small" color={t.muted}>Invite code {invite}</T>
          </Card>
        ) : null}
        <EmptyState title="See the roads you’ve all been down" text="Only people you invite can join, and each person chooses whether to share the roads they’ve explored. Nobody here can see where you are now." action={invite ? 'Create account and join' : 'Sign in or create account'} icon="person-add" onPress={() => router.push('/account')} />
      </ScrollView>
    );
  }

  if (!cloud.familyId) {
    return (
      <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <T color={t.muted}>Start a private family group and invite others, or join one with the invite you were sent.</T>
        <Section title="Join with an invite">
          <Card style={{ gap: 12 }}>
            <Input value={invite} onChangeText={setInvite} placeholder="Paste the invite link or code" autoCapitalize="characters" />
            <Button title="Join family" icon="enter" loading={busy} disabled={!parseInvite(invite)} onPress={() => run(async () => {
              const inv = parseInvite(invite)!;
              if (inv.config && !cloud.configured) await setCloudConfig(inv.config);
              await joinFamily(inv.code, await askToShare());
            })} />
          </Card>
        </Section>
        <Section title="Or start a new family group">
          <Card style={{ gap: 12 }}>
            <Input value={familyName} onChangeText={setFamilyName} placeholder="Family name" />
            <Button title="Create family group" icon="people" kind="secondary" loading={busy} disabled={!familyName.trim()} onPress={() => run(async () => createFamily(familyName.trim(), await askToShare()))} />
          </Card>
        </Section>
      </ScrollView>
    );
  }

  const shareInvite = async () => {
    const link = await inviteLink();
    if (!link) return;
    await Share.share({
      message:
        `Join our family “${cloud.familyName}” on Road Less Travelled! Tap this link:\n${link}\n\n` +
        `It opens the app, or shows how to install it. If you’re asked for a code: ${cloud.inviteCode}`,
    });
  };

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <T variant="title">{cloud.familyName}</T>
      <T variant="small">Private group · invited members only</T>
      <Section title="Members">
        <Card style={{ paddingVertical: 4 }}>
          {members.map((m, i) => (
            <View key={m.userId}>
              {i ? <Divider /> : null}
              <Row style={{ paddingVertical: 10 }}>
                <Avatar mine={m.userId === me.id} emoji={m.emoji} name={m.name} color={m.userId === me.id ? me.color : m.color} size={40} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '600' }}>{m.userId === me.id ? me.name ? `${me.name} (you)` : 'You' : m.name}</T>
                  <T variant="small">{(m.userId === me.id ? me.shareHistory : m.sharing) ? 'Sharing explored roads' : 'Not sharing'}</T>
                </View>
                {cloud.isFamilyOwner && m.userId !== me.id ? (
                  <Button title="Remove" kind="ghost" size="sm" onPress={() => Alert.alert(`Remove ${m.name}?`, 'They will no longer see the family’s roads.', [
                    { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run(() => removeMember(m.userId)) },
                  ])} />
                ) : null}
              </Row>
            </View>
          ))}
        </Card>
      </Section>
      <Section title="Invite">
        <Card style={{ gap: 12 }}>
          <T>Invite code: <T style={{ fontWeight: '800', letterSpacing: 2 }}>{cloud.inviteCode ?? 'fetching the new one…'}</T></T>
          <Button title="Send invite" icon="share" disabled={!cloud.inviteCode} onPress={shareInvite} />
          {cloud.isFamilyOwner ? (
            <Button title="Make a new code (old invites stop working)" kind="ghost" size="sm" onPress={() => run(regenerateInvite)} />
          ) : null}
        </Card>
      </Section>
      <Section>
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="exit" danger title="Leave family group" onPress={() => Alert.alert('Leave family?', 'You’ll stop seeing family members’ roads, and they’ll stop seeing yours.', [
            { text: 'Cancel', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: () => run(leaveFamily) },
          ])} />
        </Card>
      </Section>
    </ScrollView>
  );
}
