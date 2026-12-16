import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { AppTab } from '../types';

export async function triggerHaptic(style: 'light' | 'medium' | 'success' | 'warning' = 'light'): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        if (style === 'success') navigator.vibrate([12, 30, 18]);
        else if (style === 'warning') navigator.vibrate([20, 40, 20]);
        else navigator.vibrate(10);
      }
      return;
    }
    if (style === 'success') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (style === 'warning') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } else if (style === 'medium') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // Graceful no-op on unsupported browsers
  }
}

export async function requestNotificationPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const result = await window.Notification.requestPermission();
      return result === 'granted' ? 'granted' : 'denied';
    }
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

export function getNotificationPermissionState(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window !== 'undefined' && 'Notification' in window) {
    return window.Notification.permission;
  }
  return 'unsupported';
}

export async function showSystemNotification(params: {
  title: string;
  body: string;
  targetScreen: AppTab;
  targetFilter?: string;
  onTapFallback?: (screen: AppTab, filter?: string) => void;
}): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (window.Notification.permission !== 'granted') return false;

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(params.title, {
          body: params.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          data: {
            targetScreen: params.targetScreen,
            targetFilter: params.targetFilter || '',
          },
        });
        return true;
      }
    }

    const notif = new window.Notification(params.title, {
      body: params.body,
      icon: '/pwa-192x192.png',
    });
    notif.onclick = () => {
      window.focus();
      params.onTapFallback?.(params.targetScreen, params.targetFilter);
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
