import { memo, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import atlasData from '../../../assets/characters/bear/animations.json';

const sheet = require('../../../assets/characters/bear/bear.png');
const sheetWidth = 512;
const sheetHeight = 256;
const roomWidth = 160;
const roomHeight = 104;
const loopMs = 12000;

type Animation = { frames: number[]; phaseA?: number[]; hold?: number[]; phaseB?: number[] };
const animations = atlasData.animations as Record<string, Animation>;
const frameSize = atlasData.frameSize;
const columns = atlasData.columns;
const [anchorX, anchorY] = atlasData.anchor;

export type BearPhase = 'phaseA' | 'hold' | 'phaseB';

export function bearFrame(motion: string, phase: BearPhase | null | undefined, progress: number) {
  const map = animations[motion] ?? animations.Idle;
  const indices = (phase ? map[phase] : undefined) ?? map.frames;
  return indices[Math.min(indices.length - 1, Math.max(0, Math.floor(indices.length * progress)))];
}

type Box = [x: number, y: number, w: number, h: number, color: string];

const room: Box[] = [
  [-160, 0, 480, 78, '#f4dfb9'],
  [-160, 76, 480, 3, '#b98a5e'],
  [-160, 79, 480, 32, '#d9a879'],
];
for (let y = 84; y < 112; y += 7) room.push([-100, y, 360, 1, '#c79769']);
for (let x = -20; x < 180; x += 22) {
  room.push([x, 85, 1, 5, '#c79769'], [x + 8, 92, 1, 5, '#c79769']);
}
room.push(
  [13, 10, 37, 45, '#b78958'],
  [16, 13, 31, 38, '#c2dce1'],
  [16, 38, 31, 13, '#92a779'],
  [16, 44, 31, 7, '#7c9367'],
  [31, 13, 2, 39, '#dfbc8d'],
  [16, 28, 31, 2, '#dfbc8d'],
  [9, 53, 45, 3, '#a8794f'],
  [12, 14, 9, 23, '#eee9c9'],
  [44, 14, 8, 23, '#eee9c9'],
  [112, 16, 27, 20, '#b78958'],
  [114, 18, 23, 16, '#faf0d6'],
  [118, 28, 15, 2, '#7c9367'],
  [123, 23, 5, 5, '#d5a167'],
  [134, 68, 11, 10, '#9b694c'],
  [133, 67, 13, 3, '#b6815c'],
  [139, 54, 2, 13, '#658456'],
  [133, 54, 6, 4, '#92a779'],
  [141, 50, 6, 4, '#779663'],
  [136, 48, 5, 5, '#8ba274'],
  [43, 85, 74, 11, '#718660'],
  [40, 88, 80, 5, '#718660'],
  [45, 86, 70, 1, '#a3ad80'],
  [45, 94, 70, 1, '#a3ad80'],
  [59, 89, 42, 4, '#617452'],
);

const props: [level: number, box: Box][] = [
  [3, [100, 92, 8, 3, '#eee1bd']],
  [5, [102, 86, 4, 7, '#709cac']],
  [10, [51, 89, 6, 6, '#ce9361']],
  [15, [120, 75, 5, 4, '#9b7366']],
  [20, [123, 67, 4, 7, '#d7aa5c']],
];

function selectFrame(motion: string, phase: BearPhase | null | undefined, progress: number | null | undefined, loop: number) {
  let selected = motion;
  let fraction = progress ?? (loop * 6) % 1;
  if (progress == null && motion === 'Idle') {
    const order = ['Idle', 'Idle', 'Stretch', 'Idle', 'Wave', 'Idle'];
    selected = order[Math.min(5, Math.floor(loop * 6))];
  } else if (motion === 'Rest') {
    const order = ['Rest', 'DrinkWater', 'Wipe', 'Rest'];
    const position = (progress ?? loop) * order.length;
    selected = order[Math.min(order.length - 1, Math.floor(position))];
    fraction = position % 1;
  } else if (progress == null && motion === 'Wave') {
    fraction = (loop * 12) % 1;
  }
  return bearFrame(selected, phase, fraction);
}

function useLoop(enabled: boolean) {
  const [loop, setLoop] = useState(() => (Date.now() % loopMs) / loopMs);
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setLoop((Date.now() % loopMs) / loopMs), 120);
    return () => clearInterval(timer);
  }, [enabled]);
  return loop;
}

export const BearScene = memo(function BearScene({
  motion = 'Idle',
  phase,
  progress,
  level = 1,
  height = 220,
  onTap,
}: {
  motion?: string;
  phase?: BearPhase | null;
  progress?: number | null;
  level?: number;
  height?: number;
  onTap?: () => void;
}) {
  const [width, setWidth] = useState(0);
  const loop = useLoop(progress == null);
  const scale = Math.min(width / roomWidth, height / roomHeight);
  const left = (width - roomWidth * scale) / 2;
  const top = (height - roomHeight * scale) / 2;
  const frame = selectFrame(motion, phase, progress, loop);
  const box = ([x, y, w, h, color]: Box, key: number) => (
    <View
      key={key}
      style={{
        position: 'absolute',
        left: left + x * scale,
        top: top + y * scale,
        width: w * scale,
        height: h * scale,
        backgroundColor: color,
      }}
    />
  );

  const scene = (
    <View
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.scene, { height }]}
      accessibilityElementsHidden={!onTap}
      importantForAccessibility={onTap ? 'auto' : 'no-hide-descendants'}
    >
      {width > 0 ? (
        <>
          {room.map(box)}
          <View
            style={{
              position: 'absolute',
              left: left + (80 - anchorX) * scale,
              top: top + (92 - anchorY) * scale,
              width: frameSize * scale,
              height: frameSize * scale,
              overflow: 'hidden',
            }}
          >
            <Image
              source={sheet}
              fadeDuration={0}
              resizeMode="stretch"
              style={{
                position: 'absolute',
                width: sheetWidth * scale,
                height: sheetHeight * scale,
                left: -(frame % columns) * frameSize * scale,
                top: -Math.floor(frame / columns) * frameSize * scale,
              }}
            />
          </View>
          {props.filter(([required]) => level >= required).map(([, item], index) => box(item, room.length + index))}
        </>
      ) : null}
    </View>
  );
  return onTap ? (
    <Pressable accessibilityRole="button" accessibilityLabel="메이트에게 인사하기" onPress={onTap}>
      {scene}
    </Pressable>
  ) : (
    scene
  );
});

const styles = StyleSheet.create({
  scene: { width: '100%', borderRadius: 22, overflow: 'hidden', backgroundColor: '#edd6ad' },
});
