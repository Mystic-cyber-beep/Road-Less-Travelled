import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';

/** Deep link target: roadlesstravelled://join?code=…&url=…&key=… */
export default function Join() {
  const p = useLocalSearchParams<{ code?: string; url?: string; key?: string }>();
  return <Redirect href={{ pathname: '/family', params: { code: p.code ?? '', url: p.url ?? '', key: p.key ?? '' } }} />;
}
