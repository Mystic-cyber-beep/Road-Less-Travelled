import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { fragmentParams } from '../../services/invite';

/** Live-sharing invitations: https://…/rlt/live#code=… (the code stays on the phone, after the #). */
export default function LiveFromWeb() {
  const p = useLocalSearchParams<{ code?: string; '#'?: string }>();
  return <Redirect href={{ pathname: '/live/join', params: { code: String(fragmentParams(p['#']).code ?? p.code ?? '') } }} />;
}
