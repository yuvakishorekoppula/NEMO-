import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { triggerHaptic } from '../services/hapticsAndNotifications';
import { NemoExpression } from '../types';

interface NemoCharacterProps {
  expression?: NemoExpression;
  variant?: 'hero' | 'companion';
  size?: number;
  dark?: boolean;
  showCoinDrop?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}

export const NemoCharacter: React.FC<NemoCharacterProps> = ({
  expression = 'calm',
  variant = 'companion',
  size = 112,
  dark = false,
  showCoinDrop = false,
  onPress,
  accessibilityLabel = 'Nemo financial companion',
}) => {
  const floatAnim = useRef(new Animated.Value(0)).current;
  const scaleX = useRef(new Animated.Value(1)).current;
  const scaleY = useRef(new Animated.Value(1)).current;
  const tiltAnim = useRef(new Animated.Value(0)).current;
  const speakAnim = useRef(new Animated.Value(0)).current;
  const [isBlinking, setIsBlinking] = useState(false);

  // Continuous gentle breathing float
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: -5, duration: 1500, useNativeDriver: false }),
        Animated.timing(floatAnim, { toValue: 0, duration: 1500, useNativeDriver: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim]);

  // Natural blinking loop
  useEffect(() => {
    const id = setInterval(() => {
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 150);
    }, 3600);
    return () => clearInterval(id);
  }, []);

  // Mood-driven posture tilt & speaking pulse
  useEffect(() => {
    if (expression === 'thinking') {
      Animated.spring(tiltAnim, { toValue: -6, useNativeDriver: false }).start();
    } else if (expression === 'cautious') {
      Animated.spring(tiltAnim, { toValue: 4, useNativeDriver: false }).start();
    } else if (expression === 'celebrating') {
      Animated.sequence([
        Animated.spring(scaleY, { toValue: 1.12, useNativeDriver: false }),
        Animated.spring(scaleY, { toValue: 1, useNativeDriver: false }),
      ]).start();
      Animated.spring(tiltAnim, { toValue: 0, useNativeDriver: false }).start();
    } else {
      Animated.spring(tiltAnim, { toValue: 0, useNativeDriver: false }).start();
    }
  }, [expression, tiltAnim, scaleY]);

  useEffect(() => {
    if (expression === 'speaking') {
      const talkLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(speakAnim, { toValue: 1, duration: 160, useNativeDriver: false }),
          Animated.timing(speakAnim, { toValue: 0, duration: 160, useNativeDriver: false }),
        ])
      );
      talkLoop.start();
      return () => talkLoop.stop();
    } else {
      speakAnim.setValue(0);
    }
  }, [expression, speakAnim]);

  const handlePress = () => {
    void triggerHaptic('light');
    Animated.sequence([
      Animated.parallel([
        Animated.timing(scaleX, { toValue: 1.09, duration: 90, useNativeDriver: false }),
        Animated.timing(scaleY, { toValue: 0.91, duration: 90, useNativeDriver: false }),
      ]),
      Animated.parallel([
        Animated.spring(scaleX, { toValue: 1, friction: 4, useNativeDriver: false }),
        Animated.spring(scaleY, { toValue: 1, friction: 4, useNativeDriver: false }),
      ]),
    ]).start();
    onPress?.();
  };

  const rotateStr = tiltAnim.interpolate({
    inputRange: [-10, 10],
    outputRange: ['-10deg', '10deg'],
  });

  const auraColor =
    expression === 'celebrating'
      ? 'rgba(245, 158, 11, 0.22)'
      : expression === 'cautious'
      ? 'rgba(217, 119, 6, 0.18)'
      : expression === 'alert'
      ? 'rgba(225, 29, 72, 0.16)'
      : expression === 'thinking'
      ? 'rgba(13, 122, 111, 0.20)'
      : 'rgba(94, 234, 212, 0.24)';

  if (variant === 'hero') {
    return (
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[styles.centerWrap, { width: size + 24, height: size + 24 }]}
      >
        <View
          style={[
            styles.auraRing,
            {
              width: size + 16,
              height: size + 16,
              borderRadius: (size + 16) / 2,
              backgroundColor: auraColor,
            },
          ]}
        />
        <Animated.View
          style={{
            transform: [
              { translateY: floatAnim },
              { rotate: rotateStr },
              { scaleX },
              { scaleY },
            ],
          }}
        >
          <View
            style={[
              styles.heroImageFrame,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: '#FFF9F5',
                borderColor: dark ? 'rgba(79, 209, 197, 0.35)' : 'rgba(13, 122, 111, 0.14)',
              },
            ]}
          >
            <Image
              source={{ uri: '/assets/aistudio/image_2f1c117f.png' }}
              style={{ width: size * 0.96, height: size * 0.96, borderRadius: size / 2 }}
              resizeMode="contain"
              accessibilityLabel="Nemo character holding a piggy bank coin jar"
            />
          </View>
        </Animated.View>
        <View style={[styles.sparkTopRight, { top: 6, right: 8 }]} className="animate-nemo-sparkle">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M12 2L14 9L21 11L14 13L12 20L10 13L3 11L10 9L12 2Z" fill="#FBBF24" />
          </svg>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[styles.centerWrap, { width: size + 16, height: size + 16 }]}
    >
      <View
        style={[
          styles.auraRing,
          {
            width: size + 10,
            height: size + 10,
            borderRadius: (size + 10) / 2,
            backgroundColor: auraColor,
          },
        ]}
      />
      {showCoinDrop && (
        <View style={styles.coinDropOverlay} className="animate-coin-drop">
          <Text style={styles.coinEmoji}>●</Text>
        </View>
      )}
      <Animated.View
        style={{
          transform: [
            { translateY: floatAnim },
            { rotate: rotateStr },
            { scaleX },
            { scaleY },
          ],
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 180 180"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <radialGradient id="nemoBodyGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#B8FFF1" />
              <stop offset="55%" stopColor="#6CEAD3" />
              <stop offset="100%" stopColor="#35C9B2" />
            </radialGradient>
            <linearGradient id="jarGlass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#E2F4F1" stopOpacity="0.78" />
            </linearGradient>
          </defs>

          {/* Ground shadow */}
          <ellipse cx="90" cy="164" rx="46" ry="7" fill={dark ? 'rgba(0,0,0,0.4)' : 'rgba(15,23,42,0.08)'} />

          {/* Stubby feet */}
          <ellipse cx="66" cy="154" rx="14" ry="9" fill="#32BFA9" />
          <ellipse cx="114" cy="154" rx="14" ry="9" fill="#32BFA9" />

          {/* Main seafoam body */}
          <circle cx="90" cy="94" r="62" fill="url(#nemoBodyGrad)" />

          {/* Glossy highlight */}
          <ellipse cx="62" cy="52" rx="20" ry="9" transform="rotate(-28 62 52)" fill="#FFFFFF" opacity="0.58" />

          {/* Rosy cheeks */}
          <ellipse cx="52" cy="96" rx="12" ry="7.5" fill="#FDA4AF" opacity="0.78" />
          <ellipse cx="128" cy="96" rx="12" ry="7.5" fill="#FDA4AF" opacity="0.78" />

          {/* Eyebrows based on expression */}
          {expression === 'cautious' || expression === 'alert' ? (
            <>
              <path d="M58 64 Q67 60 74 66" stroke="#1E293B" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M122 64 Q113 60 106 66" stroke="#1E293B" strokeWidth="3.2" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M59 63 Q67 58 74 62" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
              <path d="M106 62 Q113 58 121 63" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
            </>
          )}

          {/* Eyes */}
          {isBlinking ? (
            <>
              <path d="M58 80 Q67 84 76 80" stroke="#1F2937" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M104 80 Q113 84 122 80" stroke="#1F2937" strokeWidth="3.5" strokeLinecap="round" />
            </>
          ) : expression === 'celebrating' ? (
            <>
              <path d="M58 82 Q67 70 76 82" stroke="#1F2937" strokeWidth="4" strokeLinecap="round" />
              <path d="M104 82 Q113 70 122 82" stroke="#1F2937" strokeWidth="4" strokeLinecap="round" />
            </>
          ) : (
            <>
              <circle cx={expression === 'thinking' ? 68 : 67} cy={expression === 'thinking' ? 77 : 79} r="10.5" fill="#231F20" />
              <circle cx={expression === 'thinking' ? 114 : 113} cy={expression === 'thinking' ? 77 : 79} r="10.5" fill="#231F20" />
              <circle cx={expression === 'thinking' ? 65 : 64} cy="75" r="3.6" fill="#FFFFFF" />
              <circle cx={expression === 'thinking' ? 111 : 110} cy="75" r="3.6" fill="#FFFFFF" />
            </>
          )}

          {/* Mouth */}
          {expression === 'celebrating' ? (
            <path d="M81 94 Q90 106 99 94 Z" fill="#1F2937" />
          ) : expression === 'speaking' ? (
            <ellipse cx="90" cy="96" rx="6.5" ry="5" fill="#1F2937" />
          ) : expression === 'cautious' ? (
            <path d="M83 97 Q90 93 97 97" stroke="#1F2937" strokeWidth="3.4" strokeLinecap="round" />
          ) : expression === 'alert' ? (
            <circle cx="90" cy="96" r="4.5" fill="#1F2937" />
          ) : (
            <path d="M81 93 Q90 102 99 93" stroke="#1F2937" strokeWidth="3.4" strokeLinecap="round" />
          )}

          {/* Coin jar held by Nemo */}
          <g transform="translate(65, 106)">
            <rect x="4" y="10" width="42" height="44" rx="14" fill="url(#jarGlass)" stroke="#CBD5E1" strokeWidth="2" />
            {/* Gold coins inside */}
            <ellipse cx="22" cy="44" rx="12" ry="5" fill="#F59E0B" />
            <ellipse cx="22" cy="39" rx="12" ry="5" fill="#FBBF24" />
            <ellipse cx="29" cy="34" rx="10" ry="4.5" fill="#FDE047" />
            {/* Piggy sticker */}
            <rect x="13" y="25" width="24" height="16" rx="6" fill="#FFFBEB" />
            <circle cx="25" cy="33" r="4.5" fill="#FB7185" opacity="0.75" />
            {/* Golden lid */}
            <rect x="8" y="3" width="34" height="10" rx="5" fill="#F59E0B" />
            <rect x="18" y="6" width="14" height="2.5" rx="1.2" fill="#92400E" />
          </g>

          {/* Stubby arms hugging the jar */}
          <ellipse cx="59" cy="130" rx="12" ry="9.5" fill="#4FDAC2" />
          <ellipse cx="121" cy="130" rx="12" ry="9.5" fill="#4FDAC2" />

          {/* Mood sparkles / thinking rays */}
          {(expression === 'thinking' || expression === 'celebrating') && (
            <g className="animate-nemo-sparkle">
              <path d="M148 34 L156 24" stroke="#FBBF24" strokeWidth="4.5" strokeLinecap="round" />
              <path d="M154 46 L166 42" stroke="#FBBF24" strokeWidth="4.5" strokeLinecap="round" />
              <path d="M153 58 L164 62" stroke="#FBBF24" strokeWidth="4.5" strokeLinecap="round" />
            </g>
          )}
          <path d="M24 128 L27 134 L33 137 L27 140 L24 146 L21 140 L15 137 L21 134 Z" fill="#FBBF24" />
        </svg>
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  centerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  auraRing: {
    position: 'absolute',
  },
  heroImageFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    overflow: 'hidden',
  },
  sparkTopRight: {
    position: 'absolute',
  },
  coinDropOverlay: {
    position: 'absolute',
    top: -6,
    zIndex: 10,
  },
  coinEmoji: {
    fontSize: 18,
    color: '#F59E0B',
  },
});
