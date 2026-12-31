import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { whenTyped } from '../core/sheetClose';
import { tabPath } from '../core/tabPath';

export function openTapped(r: Notifications.NotificationResponse | null) {
  const url = r?.notification.request.content.data?.url;
  if (typeof url === 'string' && url.startsWith('roadlesstravelled://')) {
    const tab = tabPath(url), path = `/${url.slice('roadlesstravelled://'.length)}`;
    if (tab) whenTyped(() => router.dismissTo(tab as any)); else router.push(path as any);
  }
}

/** Tapping "Are you driving?" opens roadlesstravelled://track?action=start. */
export function useDriveNotificationTaps() {
  useEffect(() => {
    Notifications.getLastNotificationResponseAsync().then(openTapped).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(openTapped);
    return () => sub.remove();
  }, []);
}
