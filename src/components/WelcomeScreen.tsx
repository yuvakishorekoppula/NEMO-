import { ArrowRight, CheckCircle2, Compass, ShieldCheck, Sparkles } from 'lucide-react';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { triggerHaptic } from '../services/hapticsAndNotifications';
import { NemoCharacter } from './NemoCharacter';

interface WelcomeScreenProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

const INTRO_BEATS = [
  {
    title: 'Know what is safe to spend today',
    body: 'Nemo turns your monthly income, recurring bills, and savings target into one calm daily number—so you never have to guess.',
    icon: Compass,
  },
  {
    title: 'Ask before you buy, without guilt',
    body: 'Wondering if a purchase fits your month? Ask Nemo for honest math and gentle trade-offs before you tap pay.',
    icon: Sparkles,
  },
  {
    title: 'Keep your money story in one place',
    body: 'Log expenses in plain language, upload bank statements in seconds, and watch your savings jar grow step by step.',
    icon: ShieldCheck,
  },
];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onGetStarted, onSignIn }) => {
  const [beatIndex, setBeatIndex] = useState(0);
  const [nemoTapMsg, setNemoTapMsg] = useState('Hi! I am Nemo—ready to make money feel calm and clear.');

  const activeBeat = INTRO_BEATS[beatIndex];
  const BeatIcon = activeBeat.icon;

  const handleNemoTap = () => {
    const greetings = [
      'Tap Get Started whenever you are ready!',
      'Every small coin in your jar adds up fast.',
      'We can set up your month by voice, manual steps, or PDF statement.',
    ];
    setNemoTapMsg(greetings[Math.floor(Math.random() * greetings.length)]);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      style={styles.pageBg}
    >
      <View style={styles.container}>
        {/* Brand header */}
        <View style={styles.topRow}>
          <Text style={styles.brandWordmark} className="font-display">
            NEMO
          </Text>
          <Pressable
            onPress={() => {
              void triggerHaptic('light');
              onSignIn();
            }}
            style={styles.signInGhostBtn}
          >
            <Text style={styles.signInGhostText}>Sign in</Text>
          </Pressable>
        </View>

        {/* Living Nemo Hero Stage */}
        <View style={styles.heroStage}>
          <NemoCharacter
            variant="hero"
            expression="calm"
            size={188}
            onPress={handleNemoTap}
            accessibilityLabel="Tap Nemo for a friendly greeting"
          />
          <View style={styles.speechBubble}>
            <Text style={styles.speechText}>{nemoTapMsg}</Text>
          </View>
        </View>

        {/* Headline */}
        <View style={styles.headlineWrap}>
          <Text style={styles.headline} className="font-display">
            Your calm, everyday money companion.
          </Text>
          <Text style={styles.subtitle}>
            Understand your finances, stay ahead of monthly bills, and make confident daily choices with Nemo.
          </Text>
        </View>

        {/* Interactive 3-beat Purpose Story Card */}
        <View style={styles.storyCard}>
          <View style={styles.storyHeader}>
            <View style={styles.storyIconBox}>
              <BeatIcon size={20} color="#0D7A6F" />
            </View>
            <Text style={styles.storyTitle} className="font-display">
              {activeBeat.title}
            </Text>
          </View>
          <Text style={styles.storyBody}>{activeBeat.body}</Text>

          <View style={styles.dotsRow}>
            <View style={styles.dotsGroup}>
              {INTRO_BEATS.map((beat, idx) => (
                <Pressable
                  key={beat.title}
                  onPress={() => {
                    void triggerHaptic('light');
                    setBeatIndex(idx);
                  }}
                  style={styles.dotHitbox}
                  accessibilityLabel={`Show highlight ${idx + 1}`}
                >
                  <View
                    style={[
                      styles.dot,
                      idx === beatIndex ? styles.dotActive : styles.dotInactive,
                    ]}
                  />
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={() => {
                void triggerHaptic('light');
                setBeatIndex((prev) => (prev + 1) % INTRO_BEATS.length);
              }}
              style={styles.nextBeatBtn}
            >
              <Text style={styles.nextBeatText}>Next highlight</Text>
            </Pressable>
          </View>
        </View>

        {/* Trust bullets (unboxed clean metadata) */}
        <View style={styles.trustRow}>
          <CheckCircle2 size={15} color="#0D7A6F" />
          <Text style={styles.trustText}>Voice or manual setup · PDF statement ready · Private to your account</Text>
        </View>

        {/* Primary CTA */}
        <View style={styles.ctaGroup}>
          <Pressable
            onPress={() => {
              void triggerHaptic('medium');
              onGetStarted();
            }}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Get started with Nemo</Text>
            <ArrowRight size={18} color="#FFFFFF" />
          </Pressable>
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
    paddingVertical: 24,
    paddingHorizontal: 20,
  },
  container: {
    width: '100%',
    maxWidth: 460,
    gap: 20,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  brandWordmark: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: '#0F172A',
  },
  signInGhostBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 12,
  },
  signInGhostText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0D7A6F',
  },
  heroStage: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  speechBubble: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 16,
    maxWidth: 340,
  },
  speechText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#334155',
    textAlign: 'center',
  },
  headlineWrap: {
    gap: 8,
    alignItems: 'center',
  },
  headline: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: '#475569',
    textAlign: 'center',
    maxWidth: 380,
  },
  storyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    padding: 18,
    gap: 10,
  },
  storyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  storyIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(13, 122, 111, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    flex: 1,
  },
  storyBody: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  dotsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  dotHitbox: {
    minWidth: 28,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    height: 7,
    borderRadius: 4,
  },
  dotActive: {
    width: 22,
    backgroundColor: '#0D7A6F',
  },
  dotInactive: {
    width: 7,
    backgroundColor: '#CBD5E1',
  },
  nextBeatBtn: {
    minHeight: 36,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  nextBeatText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0D7A6F',
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  trustText: {
    fontSize: 12,
    color: '#64748B',
  },
  ctaGroup: {
    gap: 10,
  },
  primaryBtn: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: '#0D7A6F',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 24,
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
