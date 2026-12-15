import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

// SpaceApp's NousBrain3D (scripts/nous-brain.mjs): one still frame at rest, the firing loop only while Nous thinks (a loop at rest kept
// the phone drawing ~30 frames a second for as long as the app was open).
const idle = require('@/assets/images/nous-brain.webp');
const busy = require('@/assets/images/nous-brain-thinking.webp');

/** Nous's emblem, `width` wide (4:3, drawn on colors.bg); still at rest (battery) and under reduced motion, playing only while Nous thinks. */
export function NousEmblem({ width, thinking = false }: { width: number; thinking?: boolean }) {
  const [still, setStill] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);
  const play = thinking && !still;
  // expo-image reads autoplay only when an image loads, so a change of it remounts the image
  return (
    <Image key={String(play)} source={thinking ? busy : idle} autoplay={play} style={{ width, height: width * 0.75 }} accessibilityIgnoresInvertColors
      accessible accessibilityRole="image" accessibilityLabel={thinking ? 'Nous, thinking' : 'Nous, the mind of SpaceApp'} />
  );
}
