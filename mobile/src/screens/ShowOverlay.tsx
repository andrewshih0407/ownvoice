// Full-screen big text to hold up to the other person. Flip rotates it 180° for someone across the table.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../store';

export interface ShowItem {
  text: string;
  label: string;
}

export function ShowOverlay({ item, onClose }: { item: ShowItem | null; onClose: () => void }) {
  const { theme, t } = useApp();
  const [flipped, setFlipped] = useState(false);
  if (!item) return null;
  const close = () => {
    setFlipped(false); // next time opens upright
    onClose();
  };
  const size = item.text.length > 40 ? 40 : item.text.length > 16 ? 56 : 76;
  return (
    <Modal visible animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.text}. ${t.tapToGoBack}`}
        onPress={close}
        style={[styles.wrap, { backgroundColor: theme.showBg }]}
      >
        <View style={[styles.inner, flipped && styles.flipped]}>
          <Text style={[styles.label, { color: theme.showText }]}>{item.label}</Text>
          <Text adjustsFontSizeToFit minimumFontScale={0.4} style={[styles.big, { color: theme.showText, fontSize: size, lineHeight: size * 1.2 }]}>
            {item.text}
          </Text>
        </View>
        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.flip}
            onPress={() => setFlipped((f) => !f)}
            style={styles.flipBtn}
          >
            <Text style={styles.flipText}>↻ {t.flip}</Text>
          </Pressable>
          <Text style={styles.hint}>{t.tapToGoBack}</Text>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 28, justifyContent: 'center' },
  inner: { flex: 1, justifyContent: 'center' },
  flipped: { transform: [{ rotate: '180deg' }] },
  label: { fontSize: 16, fontWeight: '800', letterSpacing: 2, marginBottom: 12, opacity: 0.8 },
  big: { fontWeight: '900' },
  footer: { alignItems: 'center', gap: 14, paddingBottom: 24 },
  flipBtn: { minHeight: 52, paddingHorizontal: 24, borderRadius: 26, borderWidth: 2, borderColor: '#ffffff88', justifyContent: 'center' },
  flipText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  hint: { color: '#ffffffaa', fontSize: 15 },
});
