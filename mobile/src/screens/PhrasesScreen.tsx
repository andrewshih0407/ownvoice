// One-tap phrases: tap = say it, hold = show it big. "Edit list" to add, change, delete, reorder.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { say } from '../speak';
import { newId, Phrase, useApp } from '../store';
import { Body, Btn, H1 } from '../ui';
import { ShowItem } from './ShowOverlay';

export function PhrasesScreen({ onShow }: { onShow: (item: ShowItem) => void }) {
  const { theme, t, phrases, setPhrases, settings } = useApp();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ id: string | null; text: string } | null>(null);

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= phrases.length) return;
    const next = [...phrases];
    [next[i], next[j]] = [next[j], next[i]];
    setPhrases(next);
  };

  const saveDraft = () => {
    if (!draft) return;
    const text = draft.text.trim();
    if (text) {
      setPhrases(
        draft.id ? phrases.map((p) => (p.id === draft.id ? { ...p, text } : p)) : [...phrases, { id: newId(), text }],
      );
    }
    setDraft(null);
  };

  const iconBtn = (name: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, color = theme.ink) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.icon, { borderColor: theme.line }]}>
      <Ionicons name={name} size={24} color={color} />
    </Pressable>
  );

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <View style={styles.head}>
        <H1>{t.phrasesTitle}</H1>
        <Btn label={editing ? t.done : t.reorder} variant={editing ? 'primary' : 'secondary'} onPress={() => { setEditing(!editing); setDraft(null); }} />
      </View>
      <Body muted>{t.phrasesHint}</Body>
      {draft && draft.id === null ? (
        <View style={[styles.item, { backgroundColor: theme.card, borderColor: theme.accent, borderWidth: 2 }]}>
          <PhraseInput value={draft.text} onChange={(text) => setDraft({ id: null, text })} onSave={saveDraft} onCancel={() => setDraft(null)} />
        </View>
      ) : (
        <Btn label={`+  ${t.addPhrase}`} variant="primary" big onPress={() => setDraft({ id: null, text: '' })} />
      )}

      {phrases.map((p: Phrase, i) => (
        <View key={p.id} style={[styles.item, { backgroundColor: theme.card, borderColor: theme.line, borderWidth: theme.lineWidth }]}>
          {draft?.id === p.id ? (
            <PhraseInput value={draft.text} onChange={(text) => setDraft({ id: p.id, text })} onSave={saveDraft} onCancel={() => setDraft(null)} />
          ) : (
            <View style={editing ? styles.itemCol : styles.itemRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={p.text}
                accessibilityHint={t.phrasesHint}
                onPress={() => say(p.text, settings.speechLang)}
                onLongPress={() => onShow({ text: p.text, label: t.showLabelMe })}
                style={({ pressed }) => [styles.phrase, pressed && { opacity: 0.6 }]}
              >
                <Text style={{ color: theme.ink, fontSize: theme.fs(22), fontWeight: '700' }}>{p.text}</Text>
              </Pressable>
              {editing ? (
                <View style={styles.tools}>
                  {iconBtn('arrow-up', t.moveUp, () => move(i, -1))}
                  {iconBtn('arrow-down', t.moveDown, () => move(i, 1))}
                  {iconBtn('create-outline', t.edit, () => setDraft({ id: p.id, text: p.text }))}
                  {iconBtn('trash-outline', t.delete, () => setPhrases(phrases.filter((x) => x.id !== p.id)), theme.danger)}
                </View>
              ) : (
                <View style={styles.tools}>
                  {iconBtn('volume-high', t.sayIt, () => say(p.text, settings.speechLang), theme.accent)}
                  {iconBtn('expand', t.show, () => onShow({ text: p.text, label: t.showLabelMe }), theme.accent)}
                </View>
              )}
            </View>
          )}
        </View>
      ))}

    </ScrollView>
  );
}

interface InputProps {
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

function PhraseInput({ value, onChange, onSave, onCancel }: InputProps) {
  const { theme, t } = useApp();
  return (
    <View style={styles.inputWrap}>
      <TextInput
        value={value}
        onChangeText={onChange}
        autoFocus
        multiline
        placeholder={t.phrasePlaceholder}
        placeholderTextColor={theme.muted}
        accessibilityLabel={t.editPhrase}
        style={[styles.input, { color: theme.ink, borderColor: theme.line, fontSize: theme.fs(20) }]}
      />
      <View style={styles.row}>
        <Btn label={t.cancel} onPress={onCancel} style={styles.flex} />
        <Btn label={t.save} variant="primary" onPress={onSave} style={styles.flex} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12, paddingBottom: 40 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  item: { borderRadius: 18, padding: 14 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemCol: { gap: 8 },
  phrase: { flex: 1, minHeight: 48, justifyContent: 'center' },
  tools: { flexDirection: 'row', gap: 6 },
  icon: { width: 48, height: 48, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  inputWrap: { gap: 10 },
  input: { minHeight: 60, borderWidth: 1, borderRadius: 12, padding: 12 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
