// Small shared building blocks. Every control is at least 48 dp tall and labelled for screen readers.
import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useApp } from './store';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface BtnProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  hint?: string;
  style?: ViewStyle;
  big?: boolean;
}

export function Btn({ label, onPress, variant = 'secondary', disabled, hint, style, big }: BtnProps) {
  const { theme } = useApp();
  const filled = variant === 'primary';
  const color = variant === 'danger' ? theme.danger : filled ? theme.onAccent : theme.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        big && styles.btnBig,
        {
          backgroundColor: filled ? theme.accent : variant === 'ghost' ? 'transparent' : theme.card,
          borderColor: variant === 'ghost' ? 'transparent' : filled ? theme.accent : theme.line,
          borderWidth: Math.max(theme.lineWidth, 1),
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      <Text style={[styles.btnText, { color, fontSize: theme.fs(big ? 20 : 17) }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { theme } = useApp();
  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line, borderWidth: theme.lineWidth }, style]}>
      {children}
    </View>
  );
}

export function H1({ children }: { children: ReactNode }) {
  const { theme } = useApp();
  return <Text accessibilityRole="header" style={[styles.h1, { color: theme.ink, fontSize: theme.fs(30) }]}>{children}</Text>;
}

export function H2({ children }: { children: ReactNode }) {
  const { theme } = useApp();
  return <Text accessibilityRole="header" style={[styles.h2, { color: theme.ink, fontSize: theme.fs(19) }]}>{children}</Text>;
}

export function Body({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  const { theme } = useApp();
  return <Text style={[{ color: muted ? theme.muted : theme.ink, fontSize: theme.fs(16), lineHeight: theme.fs(24) }, style]}>{children}</Text>;
}

interface SegProps<V extends string | number> {
  label: string;
  value: V;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
}

/** Row of mutually exclusive choices (radio group). */
export function Segmented<V extends string | number>({ label, value, options, onChange }: SegProps<V>) {
  const { theme } = useApp();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.seg, { borderColor: theme.line, borderWidth: theme.lineWidth, backgroundColor: theme.card }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={[styles.segItem, on && { backgroundColor: theme.accent }]}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: on ? theme.onAccent : theme.ink, fontSize: theme.fs(16), fontWeight: '700' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 52, paddingHorizontal: 18, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  btnBig: { minHeight: 60 },
  btnText: { fontWeight: '700', textAlign: 'center' },
  card: { borderRadius: 18, padding: 18 },
  h1: { fontWeight: '800', letterSpacing: -0.5 },
  h2: { fontWeight: '700', marginBottom: 4 },
  seg: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  segItem: { flex: 1, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
