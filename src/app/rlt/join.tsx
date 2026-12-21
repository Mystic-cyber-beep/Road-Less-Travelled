import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { OpenInvite } from '../../components/OpenInvite';
import { fragmentParams } from '../../services/invite';

/** Invitation links: https://…/rlt/join#code=AB12CD34 (opens the app directly when installed) */
export default function JoinFromWeb() {
  const p = useLocalSearchParams<{ code?: string; '#'?: string }>();
  const f = fragmentParams(p['#']);
  return <OpenInvite code={f.code ?? p.code} url={f.url} keyParam={f.key} />;
}
