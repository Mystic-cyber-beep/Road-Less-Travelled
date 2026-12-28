import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { tabPath } from '../core/tabPath';

/** Tapping "Are you driving?" opens roadlesstravelled://track?action=start. */
export function useDriveNotificationTaps() {
  useEffect(() => {
    const open = (r: Notifications.NotificationResponse | null) => {
      const url = r?.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('roadlesstravelled://')) {
        const tab = tabPath(url), path = `/${url.slice('roadlesstravelled://'.length)}`;
        if (tab) router.dismissTo(tab as any); else router.push(path as any);
      }
    };
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);
}
