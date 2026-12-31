import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, T } from '../../components/ui';
import { signInFromEmailLink } from '../../services/cloud';
import { fragmentParams } from '../../services/invite';
import { store } from '../../state/store';
import { useTheme } from '../../theme';

/** Links in sign-up confirmation emails: https://…/rlt/auth#access_token=…&refresh_token=… */
export default function EmailLink() {
  const t = useTheme();
  const p = useLocalSearchParams<{ '#'?: string; access_token?: string; refresh_token?: string }>();
  const [state, setState] = useState<'working' | 'error'>('working'), [why, setWhy] = useState<string | null>(null);
  // straight from the email: details after '#'; via the web page's "Open" button: in the query
  const params: Record<string, string> = { ...fragmentParams(p['#']) };
  if (p.access_token && p.refresh_token) Object.assign(params, { access_token: p.access_token, refresh_token: p.refresh_token });

  useEffect(() => {
    (async () => {
      const r = params.access_token ? await signInFromEmailLink(params).catch((e) => { setWhy(e?.message ?? null); return 'error' as const; }) : 'error';
      if (r === 'signed-in') router.replace(store.get().onboarded ? '/account' : '/onboarding');
      else setState('error');
    })();
  }, [p['#'], p.access_token]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: t.bg }}>
      {state === 'working' ? (
        <ActivityIndicator color={t.primary} />
      ) : (
        <>
          <T center>
            {why ?? `${params.error_description ? `That link didn’t work (${params.error_description}).` : 'That link has expired or was already used.'} Your email is probably confirmed already: just sign in with your email and password.`}
          </T>
          <Button title="Sign in" icon="log-in" onPress={() => router.replace('/account')} />
        </>
      )}
    </View>
  );
}
