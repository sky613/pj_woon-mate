import { StyleSheet } from 'react-native';

export const paper = '#fbf6e9';
export const cardPaper = '#fffbf2';
export const ink = '#352d25';
export const mutedInk = '#71634f';
export const forest = '#375843';
export const leaf = '#e1e9d5';
export const line = '#e6deca';
export const amber = '#f1dbaf';

export const type = StyleSheet.create({
  display: { fontWeight: '800', fontSize: 35, lineHeight: 42, color: ink },
  headline: { fontWeight: '800', fontSize: 23, lineHeight: 29, color: ink },
  title: { fontWeight: '800', fontSize: 20, lineHeight: 26, color: ink },
  subtitle: { fontWeight: '700', fontSize: 16, lineHeight: 22, color: ink },
  body: { fontSize: 14, lineHeight: 20, color: ink },
  bodyLarge: { fontSize: 16, lineHeight: 23, color: ink },
  small: { fontSize: 12, lineHeight: 17, color: mutedInk },
  center: { textAlign: 'center' },
});

export function elapsedLabel(ms: number) {
  const seconds = Math.trunc(ms / 1000);
  if (seconds < 60) return `${seconds}초`;
  return `${Math.trunc(seconds / 60)}분 ${String(seconds % 60).padStart(2, '0')}초`;
}
