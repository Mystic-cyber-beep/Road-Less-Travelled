import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { joinPendingInvite, parseInvite, setCloudConfig } from '../services/cloud';
import { savePendingInvite } from '../services/invite';
import { store } from '../state/store';
import { useTheme } from '../theme';

/**
 * Where an invitation link lands. The code is kept on the phone first, so it survives setting
 * up the app and creating an account; signed-in people join straight away.
 */
export function OpenInvite({ code, url, keyParam }: { code?: string; url?: string; keyParam?: string }) {
  const t = useTheme();
  useEffect(() => {
    (async () => {
      const inv = code ? parseInvite(`code=${code}`) : null;
      if (url && keyParam && !store.get().cloud.configured) await setCloudConfig({ url, anonKey: keyParam }).catch(() => {});
      if (inv) await savePendingInvite(inv.code);
      const s = store.get();
      if (inv && s.cloud.signedIn && !s.cloud.familyId) await joinPendingInvite();
      // new to the app: set it up first; onboarding continues to the Family screen afterwards
      router.replace(s.onboarded ? '/family' : '/onboarding');
    })();
  }, [code, url, keyParam]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
      <ActivityIndicator color={t.primary} />
    </View>
  );
}
