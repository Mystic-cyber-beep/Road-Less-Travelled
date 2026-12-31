import React from 'react';
import { useAccountTimes } from '../state/accountChange';

/** A tab stays open underneath while somebody else signs in: it begins again for them, with nothing of the one before. */
export function perAccount(Screen: React.ComponentType) {
  return function PerAccount() { return <Screen key={useAccountTimes()} />; };
}
