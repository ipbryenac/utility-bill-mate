import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { COLORS } from '../theme';

interface AnimatedChevronProps {
  expanded: boolean;
  size?: number;
  color?: string;
}

/** Chevron that rotates smoothly whenever its dropdown expands or collapses. */
export function AnimatedChevron({
  expanded,
  size = 18,
  color = COLORS.textMuted,
}: AnimatedChevronProps) {
  const progress = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: expanded ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [expanded, progress]);

  const rotate = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <ChevronDown size={size} color={color} strokeWidth={2.4} />
    </Animated.View>
  );
}
