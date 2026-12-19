import { Download, Share, WifiOff } from 'lucide-react';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useOnlineStatus, usePWAInstall } from '../utils/usePWA';

interface OfflineIndicatorProps {
  dark?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ dark = false }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <View
      style={[
        styles.offlineBanner,
        {
          backgroundColor: dark ? '#3B2308' : '#FEF3C7',
          borderBottomColor: dark ? 'rgba(251, 191, 36, 0.35)' : 'rgba(217, 119, 6, 0.25)',
        },
      ]}
      accessibilityRole="alert"
    >
      <WifiOff size={14} color={dark ? '#FCD34D' : '#92400E'} />
      <Text style={[styles.offlineText, { color: dark ? '#FDE68A' : '#78350F' }]}>
        You are offline. Saved screens remain available; AI & cloud sync resume when reconnected.
      </Text>
    </View>
  );
};

interface PWAInstallCardProps {
  dark?: boolean;
}

export const PWAInstallCard: React.FC<PWAInstallCardProps> = ({ dark = false }) => {
  const { canPrompt, isInstalled, showIosHint, promptInstall } = usePWAInstall();

  if (isInstalled || (!canPrompt && !showIosHint)) {
    return null;
  }

  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderColor = dark ? 'rgba(79, 209, 197, 0.35)' : 'rgba(13, 122, 111, 0.35)';
  const bg = dark ? 'rgba(13, 122, 111, 0.14)' : 'rgba(13, 122, 111, 0.06)';

  if (canPrompt) {
    return (
      <Pressable
        onPress={() => void promptInstall()}
        style={[styles.installBtn, { borderColor, backgroundColor: bg }]}
      >
        <Download size={16} color={dark ? '#4FD1C5' : '#0D7A6F'} />
        <Text style={[styles.installBtnText, { color: dark ? '#4FD1C5' : '#0D7A6F' }]}>
          Install NEMO app to home screen
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={[styles.iosHintBox, { borderColor, backgroundColor: bg }]}>
      <View style={styles.iosHeader}>
        <Share size={15} color={dark ? '#4FD1C5' : '#0D7A6F'} />
        <Text style={[styles.iosTitle, { color: textPrimary }]}>Add NEMO to Home Screen</Text>
      </View>
      <Text style={[styles.iosDesc, { color: textMuted }]}>
        In Safari, tap Share and choose "Add to Home Screen" to launch NEMO like a native app.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  offlineText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    flexShrink: 1,
  },
  installBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  installBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  iosHintBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  iosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iosTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  iosDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
});
