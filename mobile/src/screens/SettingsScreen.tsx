// Settings: language, text size, contrast, server address, guides, privacy, local data.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { cleanUrl, health, isApiError } from '../api';
import { DEFAULT_SERVER, useApp } from '../store';
import { Body, Btn, Card, H1, H2, Segmented } from '../ui';
import { countRecorded, PROMPTS } from './VoiceSetupScreen';

interface Props {
  onOpen: (screen: 'howto' | 'setup') => void;
  onReplayGuide: () => void;
}

export function SettingsScreen({ onOpen, onReplayGuide }: Props) {
  const { theme, t, settings, updateSettings, corrections, clearCorrections } = useApp();
  const [url, setUrl] = useState(settings.serverUrl);
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const saveUrl = () => {
    const v = cleanUrl(url) || DEFAULT_SERVER;
    setUrl(v);
    updateSettings({ serverUrl: v });
    return v;
  };

  const runTest = async () => {
    const v = saveUrl();
    setTesting(true);
    setTest(null);
    try {
      await health(v);
      setTest({ ok: true, msg: t.serverOk });
    } catch (e) {
      setTest({ ok: false, msg: isApiError(e) && e.kind === 'server' ? `${t.serverError}: ${e.message}` : t.serverDownHelp(v) });
    } finally {
      setTesting(false);
    }
  };

  const recorded = countRecorded(settings.speechLang);

  const row = (label: string, sub: string | null, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.link, { borderColor: theme.line }]}>
      <View style={styles.flex}>
        <Text style={{ color: theme.ink, fontSize: theme.fs(17), fontWeight: '700' }}>{label}</Text>
        {sub && <Text style={{ color: theme.muted, fontSize: theme.fs(14) }}>{sub}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={22} color={theme.muted} />
    </Pressable>
  );

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <H1>{t.settingsTitle}</H1>

      <Card style={styles.gap}>
        {row(t.howTo, null, () => onOpen('howto'))}
        {row(t.voiceSetup, t.voiceSetupSub(recorded, PROMPTS[settings.speechLang].length), () => onOpen('setup'))}
      </Card>

      <Card style={styles.gap}>
        <H2>{t.speechLang}</H2>
        <Segmented label={t.speechLang} value={settings.speechLang} onChange={(v) => updateSettings({ speechLang: v })}
          options={[{ value: 'zh', label: t.mandarin }, { value: 'en', label: t.english }]} />
        <H2>{t.appLang}</H2>
        <Segmented label={t.appLang} value={settings.uiLang} onChange={(v) => updateSettings({ uiLang: v })}
          options={[{ value: 'zh', label: '繁體中文' }, { value: 'en', label: 'English' }]} />
      </Card>

      <Card style={styles.gap}>
        <H2>{t.textSize}</H2>
        <Segmented label={t.textSize} value={settings.textSize} onChange={(v) => updateSettings({ textSize: v })}
          options={t.sizes.map((label, i) => ({ value: i, label }))} />
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={t.contrast}
          accessibilityHint={t.contrastHelp}
          accessibilityState={{ checked: settings.highContrast }}
          onPress={() => updateSettings({ highContrast: !settings.highContrast })}
          style={styles.switchRow}
        >
          <View style={styles.flex}>
            <Text style={{ color: theme.ink, fontSize: theme.fs(17), fontWeight: '700' }}>{t.contrast}</Text>
            <Text style={{ color: theme.muted, fontSize: theme.fs(14) }}>{t.contrastHelp}</Text>
          </View>
          <Switch
            importantForAccessibility="no"
            value={settings.highContrast}
            onValueChange={(v) => updateSettings({ highContrast: v })}
            trackColor={{ true: theme.accent, false: '#b8bfd3' }}
            style={styles.switch}
          />
        </Pressable>
      </Card>

      <Card style={styles.gap}>
        <H2>{t.server}</H2>
        <Body muted>{t.serverHelp}</Body>
        <TextInput
          value={url}
          onChangeText={setUrl}
          onEndEditing={saveUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel={t.server}
          style={[styles.input, { color: theme.ink, borderColor: theme.line, fontSize: theme.fs(17), backgroundColor: theme.bg }]}
        />
        <Btn label={testing ? '…' : t.testServer} disabled={testing} onPress={runTest} />
        {test && (
          <Text accessibilityLiveRegion="polite" style={{ color: test.ok ? '#1f8a4c' : theme.danger, fontSize: theme.fs(15), fontWeight: '600' }}>
            {test.ok ? `✓ ${test.msg}` : test.msg}
          </Text>
        )}
      </Card>

      <Card style={styles.gap}>
        <H2>{t.privacy}</H2>
        <Body>{t.privacyBody}</Body>
        <Body muted>{t.fixesStored(corrections.length)}</Body>
        {corrections.length > 0 && (
          <Btn label={t.deleteFixes} variant="danger" onPress={() =>
            Alert.alert(t.deleteFixes, '', [{ text: t.cancel, style: 'cancel' }, { text: t.confirmDelete, style: 'destructive', onPress: clearCorrections }])
          } />
        )}
      </Card>

      <Btn label={t.replayGuide} variant="ghost" onPress={onReplayGuide} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 14, paddingBottom: 40 },
  gap: { gap: 10 },
  flex: { flex: 1 },
  link: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  switch: { transform: [{ scale: 1.2 }] },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
});
