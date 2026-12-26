// "How to use" page, reachable from Settings.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../store';
import { Body, Card, H1, H2 } from '../ui';

export function HowToScreen({ onBack }: { onBack: () => void }) {
  const { theme, t } = useApp();
  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={styles.back}>
        <Ionicons name="chevron-back" size={26} color={theme.accent} />
        <Text style={{ color: theme.accent, fontSize: theme.fs(17), fontWeight: '700' }}>{t.back}</Text>
      </Pressable>
      <H1>{t.howToTitle}</H1>
      {t.howToSections.map(([title, body], i) => (
        <Card key={title}>
          <View style={styles.row}>
            <Text style={[styles.num, { backgroundColor: theme.accent, color: theme.onAccent, fontSize: theme.fs(15) }]}>{i + 1}</Text>
            <View style={styles.flex}>
              <H2>{title}</H2>
              <Body>{body}</Body>
            </View>
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12, paddingBottom: 40 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 48, alignSelf: 'flex-start' },
  row: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
  num: { width: 30, height: 30, borderRadius: 15, textAlign: 'center', textAlignVertical: 'center', fontWeight: '800', overflow: 'hidden' },
});
