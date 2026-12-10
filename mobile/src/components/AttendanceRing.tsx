import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';

interface AttendanceRingProps {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  label?: string;
}

export function AttendanceRing({
  percentage,
  size = 104,
  strokeWidth = 9,
  color,
  label,
}: AttendanceRingProps) {
  const { colors } = useTheme();
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clamped / 100) * circumference;

  const autoColor =
    color ||
    (clamped >= 75 ? colors.safe : clamped >= 65 ? colors.warning : colors.danger);

  const circleRef = useRef<any>(null);
  const progress = useRef(new Animated.Value(circumference)).current;

  useEffect(() => {
    const subId = progress.addListener(({ value }) => {
      circleRef.current?.setNativeProps({ strokeDashoffset: value });
    });

    const anim = Animated.timing(progress, {
      toValue: targetOffset,
      duration: 620,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();

    return () => {
      progress.removeListener(subId);
      anim.stop();
    };
  }, [progress, targetOffset]);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colors.subtle}
          strokeWidth={strokeWidth}
        />
        <Circle
          ref={circleRef}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={autoColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference}
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text
          style={{
            fontSize: size * 0.21,
            fontWeight: '800',
            color: autoColor,
            fontVariant: ['tabular-nums'],
            letterSpacing: -0.5,
          }}
        >
          {clamped.toFixed(1)}%
        </Text>
        {label ? (
          <Text
            style={{
              fontSize: 10,
              fontWeight: '700',
              color: colors.textMuted,
              textTransform: 'uppercase',
              letterSpacing: 0.7,
              marginTop: 1,
            }}
          >
            {label}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
