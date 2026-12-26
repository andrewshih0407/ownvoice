// Fix one wrong word. Alternatives are words this user picked before for the same heard word
// (stored on the phone). The server does not return alternatives, so none are invented.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../store';
import { Btn, H2 } from '../ui';

interface Props {
  word: string | null;
  onSave: (replacement: string) => void;
  onClose: () => void;
}

export function FixSheet({ word, onSave, onClose }: Props) {
  const { theme, t, corrections } = useApp();
  const [typed, setTyped] = useState(word ?? ''); // parent remounts via key per word
  if (word === null) return null;

  const past = [...new Set(corrections.filter((c) => c.from === word).map((c) => c.to))].slice(-6).reverse();
  const save = (v: string) => {
    const s = v.trim();
    if (s && s !== word) onSave(s);
    else onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel={t.cancel} />
      <View style={[styles.sheet, { backgroundColor: theme.bg, borderColor: theme.line, borderWidth: theme.lineWidth }]}>
        <H2>{t.fixTitle}</H2>
        <Text style={[styles.word, { color: theme.ink, fontSize: theme.fs(40) }]}>{word}</Text>
        {past.length > 0 && (
          <>
            <Text style={[styles.label, { color: theme.muted, fontSize: theme.fs(15) }]}>{t.fixPast}</Text>
            <View style={styles.chips}>
              {past.map((p) => (
                <Btn key={p} label={p} onPress={() => save(p)} style={styles.chip} />
              ))}
            </View>
          </>
        )}
        <Text style={[styles.label, { color: theme.muted, fontSize: theme.fs(15) }]}>{t.fixType}</Text>
        <TextInput
          value={typed}
          onChangeText={setTyped}
          autoFocus
          selectTextOnFocus
          accessibilityLabel={t.fixType}
          onSubmitEditing={() => save(typed)}
          style={[styles.input, { color: theme.ink, borderColor: theme.accent, fontSize: theme.fs(26), backgroundColor: theme.card }]}
        />
        <View style={styles.row}>
          <Btn label={t.cancel} onPress={onClose} style={styles.flex} />
          <Btn label={t.save} variant="primary" onPress={() => save(typed)} style={styles.flex} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#0d163666' },
  sheet: { padding: 22, paddingBottom: 34, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 10 },
  word: { fontWeight: '800' },
  label: { fontWeight: '600', marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minWidth: 64 },
  input: { minHeight: 60, borderWidth: 2, borderRadius: 14, paddingHorizontal: 14 },
  row: { flexDirection: 'row', gap: 12, marginTop: 8 },
  flex: { flex: 1 },
});
