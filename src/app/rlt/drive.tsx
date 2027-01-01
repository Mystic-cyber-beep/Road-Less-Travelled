import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { DRIVE_URL } from '../../config/links';
import { driveHref } from '../../services/driveLinks';
import { fragmentParams } from '../../services/invite';

/** A drive somebody passed on: https://…/rlt/drive#d=…. Mostly caught before it gets here (app/+native-intent.ts). */
export default function DriveFromWeb() {
  const p = useLocalSearchParams<{ d?: string; '#'?: string }>();
  return <Redirect href={(driveHref(`${DRIVE_URL}#d=${String(fragmentParams(p['#']).d ?? p.d ?? '')}`) ?? '/') as never} />;
}
