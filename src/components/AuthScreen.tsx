import { signInWithPopup } from 'firebase/auth';
import { ArrowLeft, Compass, Lock, LogIn } from 'lucide-react';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { auth, googleProvider } from '../services/firebase';
import { triggerHaptic } from '../services/hapticsAndNotifications';
import { NemoCharacter } from './NemoCharacter';

interface AuthScreenProps {
  onBack: () => void;
  onStartDemo: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onBack, onStartDemo }) => {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleAuth = async () => {
    void triggerHaptic('medium');
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
      void triggerHaptic('success');
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
        setErrorMsg('Sign-in popup was closed before completing. Tap below to try again, or try the sample profile.');
      } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setErrorMsg('Your browser blocked the sign-in popup. Please allow popups for this site and tap Continue with Google again.');
      } else if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        setErrorMsg('This domain is not yet authorized for Google Sign-In. Add it in Firebase Console → Authentication → Settings → Authorized domains.');
      } else if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        setErrorMsg('Network error during sign-in. Check your internet connection and try again.');
      } else if (code === 'auth/cancelled-popup-request') {
        setErrorMsg('Another sign-in popup was opened. Complete or close it and try again.');
      } else {
        setErrorMsg(msg);
      }
      void triggerHaptic('warning');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} style={styles.pageBg}>
      <View style={styles.container}>
        <Pressable
          onPress={() => {
            void triggerHaptic('light');
            onBack();
          }}
          style={styles.backBtn}
        >
          <ArrowLeft size={18} color="#334155" />
          <Text style={styles.backText}>Back</Text>
        </Pressable>

        <View style={styles.nemoTop}>
          <NemoCharacter
            variant="companion"
            expression={loading ? 'thinking' : 'calm'}
            size={124}
          />
        </View>

        <View style={styles.card}>
          {/* Simple Sign Up / Login Segmented Switch */}
          <View style={styles.segmentWrap}>
            <Pressable
              onPress={() => {
                void triggerHaptic('light');
                setMode('signup');
              }}
              style={[styles.segmentBtn, mode === 'signup' && styles.segmentActive]}
            >
              <Text style={[styles.segmentText, mode === 'signup' && styles.segmentTextActive]}>
                Create account
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void triggerHaptic('light');
                setMode('login');
              }}
              style={[styles.segmentBtn, mode === 'login' && styles.segmentActive]}
            >
              <Text style={[styles.segmentText, mode === 'login' && styles.segmentTextActive]}>
                Log in
              </Text>
            </Pressable>
          </View>

          <Text style={styles.title} className="font-display">
            {mode === 'signup' ? 'Set up your NEMO space' : 'Welcome back to NEMO'}
          </Text>
          <Text style={styles.desc}>
            {mode === 'signup'
              ? 'Sign up in one tap with Google to save your financial profile, statement insights, and chats with Nemo.'
              : 'Log in with Google to pick up right where you left off with Nemo.'}
          </Text>

          {errorMsg && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          <Pressable
            onPress={handleGoogleAuth}
            disabled={loading}
            style={[styles.googleBtn, loading && styles.disabledBtn]}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <LogIn size={18} color="#FFFFFF" />
                <Text style={styles.googleBtnText}>
                  {mode === 'signup' ? 'Continue with Google' : 'Sign in with Google'}
                </Text>
              </>
            )}
          </Pressable>

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.dividerLine} />
          </View>

          <Pressable
            onPress={() => {
              void triggerHaptic('light');
              onStartDemo();
            }}
            style={styles.demoBtn}
          >
            <Compass size={18} color="#0D7A6F" />
            <Text style={styles.demoBtnText}>Explore sample profile (no sign-in)</Text>
          </Pressable>

          <View style={styles.privacyNote}>
            <Lock size={14} color="#64748B" />
            <Text style={styles.privacyText}>
              Your financial data stays private to your account and is never shared.
            </Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  pageBg: {
    flex: 1,
    backgroundColor: '#FAF8F5',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  container: {
    width: '100%',
    maxWidth: 440,
    gap: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    alignSelf: 'flex-start',
    paddingRight: 12,
  },
  backText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#334155',
  },
  nemoTop: {
    alignItems: 'center',
    marginBottom: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    padding: 22,
    gap: 16,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#F1EFEA',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: '#FFFFFF',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#0F172A',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
  },
  desc: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
  },
  errorBox: {
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.25)',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#BE123C',
  },
  googleBtn: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: '#0D7A6F',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  disabledBtn: {
    opacity: 0.7,
  },
  googleBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
  },
  dividerText: {
    fontSize: 12,
    color: '#64748B',
  },
  demoBtn: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(13, 122, 111, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(13, 122, 111, 0.2)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  demoBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0D7A6F',
  },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
  },
  privacyText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#64748B',
    flex: 1,
  },
});
