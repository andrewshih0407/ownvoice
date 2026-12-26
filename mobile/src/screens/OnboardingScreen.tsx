// First-run guide: what it does, how to talk with it, privacy. Language choice on the first page.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../store';
import { BRAND } from '../theme';
import { Body, Btn, Segmented } from '../ui';

const ICONS = ['mic', 'people', 'lock-closed'] as const;

export function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const { theme, t, settings, updateSettings } = useApp();
  const [page, setPage] = useState(0);
  const pages = [
    [t.ob1Title, t.ob1Body],
    [t.ob2Title, t.ob2Body],
    [t.ob3Title, t.ob3Body],
  ];
  const [title, body] = pages[page];
  const last = page === pages.length - 1;

  return (
    <View style={[styles.flex, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.topRow}>
          <Text style={[styles.brand, { color: theme.ink, fontSize: theme.fs(20) }]}>
            Own<Text style={{ color: theme.accent }}>Voice</Text>
          </Text>
          {!last && <Btn label={t.skip} variant="ghost" onPress={onDone} />}
        </View>
        {page === 0 && (
          <Segmented label={t.appLang} value={settings.uiLang}
            onChange={(v) => updateSettings({ uiLang: v, speechLang: v })}
            options={[{ value: 'zh', label: '中文' }, { value: 'en', label: 'English' }]} />
        )}
        <View style={[styles.badge, { backgroundColor: theme.ink }]}>
          <Ionicons name={ICONS[page]} size={44} color={page === 0 ? BRAND.orange : '#fff'} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.ink, fontSize: theme.fs(36), lineHeight: theme.fs(42) }]}>{title}</Text>
        <Body style={{ fontSize: theme.fs(19), lineHeight: theme.fs(29) }}>{body}</Body>
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.dots} accessibilityLabel={`${page + 1} / ${pages.length}`}>
          {pages.map((_, i) => (
            <View key={i} style={[styles.dot, { backgroundColor: i === page ? theme.accent : theme.line }]} />
          ))}
        </View>
        <View style={styles.row}>
          {page > 0 && <Btn label={t.back} onPress={() => setPage(page - 1)} style={styles.flex} big />}
          <Btn label={last ? t.start : t.next} variant="primary" big style={styles.flex2} onPress={() => (last ? onDone() : setPage(page + 1))} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flex2: { flex: 2 },
  wrap: { padding: 24, gap: 22 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 52 },
  brand: { fontWeight: '900' },
  badge: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  title: { fontWeight: '900', letterSpacing: -0.5 },
  footer: { padding: 24, gap: 16 },
  dots: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  row: { flexDirection: 'row', gap: 12 },
});
