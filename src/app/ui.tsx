import { Component, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cardPaper, forest, ink, leaf, line, mutedInk, paper, type } from './theme';

export function Panel({
  children,
  color = cardPaper,
  padding = 16,
  style,
}: {
  children: ReactNode;
  color?: string;
  padding?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.panel, { backgroundColor: color, padding }, style]}>{children}</View>;
}

export function PageList({ children }: { children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.pageList} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Gap({ size }: { size: number }) {
  return <View style={{ height: size }} />;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Wrap({ children, gap = 8, center }: { children: ReactNode; gap?: number; center?: boolean }) {
  return (
    <View style={[styles.wrap, { gap }, center && { justifyContent: 'center' }]}>{children}</View>
  );
}

type ButtonVariant = 'filled' | 'outlined' | 'text';

export function Button({
  label,
  onPress,
  variant = 'filled',
  disabled,
  selected,
  icon,
  align = 'center',
  style,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  selected?: boolean;
  icon?: string;
  align?: 'center' | 'left';
  style?: StyleProp<ViewStyle>;
}) {
  const inactive = disabled || !onPress;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, selected }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        variant === 'outlined' && { backgroundColor: selected ? leaf : cardPaper },
        align === 'left' && { justifyContent: 'flex-start' },
        inactive && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {icon ? <Text style={[styles.buttonText, variant === 'filled' && styles.filledText]}>{icon}</Text> : null}
      <Text style={[styles.buttonText, variant === 'filled' && styles.filledText]}>{label}</Text>
    </Pressable>
  );
}

export function SwitchRow({
  title,
  subtitle,
  value,
  onChange,
  disabled,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <Text style={type.bodyLarge}>{title}</Text>
        {subtitle ? <Text style={type.small}>{subtitle}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: forest, false: line }}
        thumbColor={cardPaper}
      />
    </View>
  );
}

export function ListItem({
  title,
  subtitle,
  trailing,
  leading,
  onPress,
}: {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  leading?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.listItem, pressed && styles.pressed]}
    >
      {leading}
      <View style={styles.flex}>
        <Text style={type.bodyLarge}>{title}</Text>
        {subtitle ? <Text style={type.small}>{subtitle}</Text> : null}
      </View>
      {typeof trailing === 'string' ? <Text style={type.body}>{trailing}</Text> : trailing}
    </Pressable>
  );
}

export function ProgressBar({ value, height = 7 }: { value: number; height?: number }) {
  const width = `${Math.round(Math.min(1, Math.max(0, value)) * 1000) / 10}%` as const;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={[styles.track, { height, borderRadius: height }]}
    >
      <View style={{ width, height, borderRadius: height, backgroundColor: forest }} />
    </View>
  );
}

export function Field({
  label,
  helper,
  error,
  ...input
}: TextInputProps & { label: string; helper?: string; error?: string | null }) {
  return (
    <View>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={mutedInk}
        {...input}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? (
        <Text style={[type.small, styles.error]}>{error}</Text>
      ) : helper ? (
        <Text style={type.small}>{helper}</Text>
      ) : null}
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={forest} size="large" />
    </View>
  );
}

export function Screen({
  title,
  onBack,
  actions,
  children,
  bottomInset = true,
}: {
  title: string;
  onBack?: () => void;
  actions?: ReactNode;
  children: ReactNode;
  bottomInset?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: bottomInset ? insets.bottom : 0 }]}>
      <View style={styles.appBar}>
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel="뒤로" onPress={onBack} style={styles.back} hitSlop={8}>
            <Text style={type.title}>←</Text>
          </Pressable>
        ) : null}
        <Text style={[type.title, styles.flex]} numberOfLines={1}>
          {title}
        </Text>
        {actions}
      </View>
      <View style={styles.flex}>{children}</View>
    </View>
  );
}

export function DialogFrame({
  title,
  children,
  actions,
}: {
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <View style={styles.dialog}>
      {title ? <Text style={type.title}>{title}</Text> : null}
      {children ? <View style={styles.dialogBody}>{children}</View> : null}
      {actions ? <View style={styles.dialogActions}>{actions}</View> : null}
    </View>
  );
}

export function SheetFrame({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.sheet, { paddingBottom: 22 + insets.bottom }]}>
      <View style={styles.handle} />
      {children}
    </View>
  );
}

export function Checkbox({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={styles.checkRow}
    >
      <View style={[styles.checkbox, value && styles.checked]}>
        {value ? <Text style={styles.filledText}>✓</Text> : null}
      </View>
      <Text style={type.bodyLarge}>{label}</Text>
    </Pressable>
  );
}

/* Overlay host: dialogs, sheets and snack bars reachable from anywhere. */

type Close<T> = (value?: T) => void;
interface Overlay {
  id: number;
  sheet: boolean;
  dismissible: boolean;
  render: (close: Close<any>) => ReactNode;
  resolve: (value: any) => void;
}

let host: OverlayHost | null = null;
let nextId = 1;

export function showDialog<T>(
  render: (close: Close<T>) => ReactNode,
  options: { sheet?: boolean; dismissible?: boolean } = {},
): Promise<T | undefined> {
  return new Promise((resolve) => {
    if (!host) {
      resolve(undefined);
      return;
    }
    host.open({ id: nextId++, sheet: options.sheet ?? false, dismissible: options.dismissible ?? true, render, resolve });
  });
}

export async function confirm(title: string, message: string, action = '확인') {
  const result = await showDialog<boolean>((close) => (
    <DialogFrame
      title={title}
      actions={
        <>
          <Button variant="text" label="취소" onPress={() => close(false)} />
          <Button label={action} onPress={() => close(true)} />
        </>
      }
    >
      <Text style={type.body}>{message}</Text>
    </DialogFrame>
  ));
  return result === true;
}

export function toast(message: string) {
  host?.toast(message);
}

export class OverlayHost extends Component<object, { overlays: Overlay[]; message: string | null }> {
  state = { overlays: [] as Overlay[], message: null as string | null };
  private timer: ReturnType<typeof setTimeout> | undefined;

  componentDidMount() {
    host = this;
  }

  componentWillUnmount() {
    if (host === this) host = null;
    clearTimeout(this.timer);
    this.state.overlays.forEach((overlay) => overlay.resolve(undefined));
  }

  open(overlay: Overlay) {
    this.setState(({ overlays }) => ({ overlays: [...overlays, overlay] }));
  }

  private close(overlay: Overlay, value: unknown) {
    this.setState(({ overlays }) => ({ overlays: overlays.filter((item) => item.id !== overlay.id) }));
    overlay.resolve(value);
  }

  toast(message: string) {
    clearTimeout(this.timer);
    this.setState({ message });
    this.timer = setTimeout(() => this.setState({ message: null }), 3200);
  }

  render() {
    return (
      <>
        {this.state.overlays.map((overlay) => {
          const close = (value?: unknown) => this.close(overlay, value);
          return (
            <Modal
              key={overlay.id}
              transparent
              statusBarTranslucent
              navigationBarTranslucent
              animationType={overlay.sheet ? 'slide' : 'fade'}
              onRequestClose={() => {
                if (overlay.dismissible) close(undefined);
              }}
            >
              <Pressable
                style={[styles.scrim, overlay.sheet && styles.scrimSheet]}
                onPress={() => {
                  if (overlay.dismissible) close(undefined);
                }}
              >
                <Pressable onPress={() => undefined} style={overlay.sheet ? styles.sheetHolder : styles.dialogHolder}>
                  {overlay.render(close)}
                </Pressable>
              </Pressable>
            </Modal>
          );
        })}
        {this.state.message ? <SnackBar message={this.state.message} /> : null}
      </>
    );
  }
}

function SnackBar({ message }: { message: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="none" style={[styles.snack, { bottom: insets.bottom + 84 }]}>
      <Text accessibilityLiveRegion="polite" style={styles.snackText}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  screen: { flex: 1, backgroundColor: paper },
  appBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 },
  back: { minWidth: 40, minHeight: 40, justifyContent: 'center' },
  panel: { width: '100%', borderWidth: 1, borderColor: line, borderRadius: 20 },
  pageList: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  button: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 17,
    paddingVertical: 12,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  filled: { backgroundColor: forest, minHeight: 52 },
  outlined: { borderWidth: 1, borderColor: line, borderRadius: 15, minHeight: 50 },
  text: { backgroundColor: 'transparent', paddingHorizontal: 12 },
  disabled: { opacity: 0.42 },
  pressed: { opacity: 0.75 },
  buttonText: { color: forest, fontWeight: '700', fontSize: 15 },
  filledText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 12 },
  listItem: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, gap: 14 },
  track: { width: '100%', backgroundColor: leaf, overflow: 'hidden' },
  fieldLabel: { ...type.small, marginBottom: 4 },
  input: {
    backgroundColor: cardPaper,
    borderWidth: 1,
    borderColor: line,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: ink,
  },
  inputError: { borderColor: '#b3402e' },
  error: { color: '#b3402e' },
  scrim: { flex: 1, backgroundColor: 'rgba(30,24,18,0.45)', justifyContent: 'center', padding: 24 },
  scrimSheet: { justifyContent: 'flex-end', padding: 0 },
  dialogHolder: { width: '100%' },
  sheetHolder: { width: '100%' },
  dialog: { backgroundColor: paper, borderRadius: 26, padding: 22, gap: 14 },
  dialogBody: { gap: 10 },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
  sheet: { backgroundColor: paper, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 22, paddingTop: 10, gap: 10 },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: line, marginBottom: 8 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: { backgroundColor: forest },
  snack: { position: 'absolute', left: 16, right: 16, backgroundColor: ink, borderRadius: 12, padding: 14 },
  snackText: { color: '#ffffff', fontSize: 14 },
});
