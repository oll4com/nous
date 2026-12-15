import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useT } from '@/lib/i18n';
import { hasInk, inkBox, strokePath, type Point } from '@/lib/signatures';
import { colors, radius, space } from '@/lib/theme';
import { Button, text } from '@/ui/kit';

/** Dark blue ink, as a pen on paper; the PNG keeps a transparent background so the stamp sits on the page, not a white box. */
const INK = '#0d1b4c';
const HEIGHT = 200;

/**
 * A finger signature pad (plan clipboard:2qSLIT_csvPm step 4): strokes in react-native-svg, Undo / Clear / Save. The PNG comes from a
 * second, invisible SVG cut to the ink (toDataURL, 2x), so the stamp is the signature's own size. `onDrawing` stops the screen scrolling
 * while a finger draws.
 */
export function SignaturePad({ onSave, onDrawing, busy = false, initial = [], saveLabel }: {
  onSave(png: string): void; onDrawing?(active: boolean): void; busy?: boolean; initial?: Point[][]; saveLabel?: string;
}) {
  const t = useT();
  const [strokes, setStrokes] = useState<Point[][]>(initial);
  const [width, setWidth] = useState(0);
  const exported = useRef<Svg>(null);
  const drawing = useRef(onDrawing);
  drawing.current = onDrawing;
  const at = (event: GestureResponderEvent): Point => ({ x: event.nativeEvent.locationX, y: event.nativeEvent.locationY });
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    // A scroll view never takes the finger away mid-stroke.
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => { drawing.current?.(true); const point = at(event); setStrokes((old) => [...old, [point]]); },
    onPanResponderMove: (event) => { const point = at(event); setStrokes((old) => [...old.slice(0, -1), [...(old.at(-1) ?? []), point]]); },
    onPanResponderRelease: () => drawing.current?.(false),
    onPanResponderTerminate: () => drawing.current?.(false),
  })).current;
  const box = inkBox(strokes, { width: width || 1, height: HEIGHT });
  const save = () => exported.current?.toDataURL((png) => onSave(png), { width: Math.round(box.width * 2), height: Math.round(box.height * 2) });
  const paths = strokes.map((stroke, index) => (
    <Path key={index} d={strokePath(stroke)} stroke={INK} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
  ));
  return (
    <View style={styles.wrap}>
      <Text style={text.muted}>{t('Sign in the box with your finger.')}</Text>
      <View style={styles.pad} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} {...responder.panHandlers}
        accessible accessibilityLabel={t('Signature pad')} accessibilityHint={t('Draw your signature with one finger.')}>
        <View pointerEvents="none" style={styles.line} />
        {/* pointerEvents none: the touch's location stays the pad's, never a path's under the finger (Android). */}
        {width ? <Svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} pointerEvents="none">{paths}</Svg> : null}
        {/* What is saved: the same strokes cut to the ink; drawn but never seen. */}
        {width ? (
          <View pointerEvents="none" style={styles.export}>
            <Svg ref={exported} width={box.width} height={box.height} viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}>{paths}</Svg>
          </View>
        ) : null}
      </View>
      <View style={styles.actions}>
        <Button label={t('Undo')} icon="rotate-ccw" disabled={!strokes.length || busy} onPress={() => setStrokes((old) => old.slice(0, -1))} />
        <Button label={t('Clear')} icon="x" disabled={!strokes.length || busy} onPress={() => setStrokes([])} />
        <Button label={saveLabel ?? t('Save signature')} icon="check" tone="primary" busy={busy} disabled={!hasInk(strokes) || busy} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  pad: { height: HEIGHT, borderRadius: radius.md, backgroundColor: '#ffffff', borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  // Where to sign, as on paper; outside the SVG, so it is never in the PNG.
  line: { position: 'absolute', left: space.lg, right: space.lg, top: HEIGHT * 0.72, height: 1, backgroundColor: '#c9ccd1' },
  export: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
