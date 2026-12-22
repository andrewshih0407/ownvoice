// OwnVoice phone app shell: three tabs (Talk, Phrases, Settings) plus How-to and Voice setup pages.
// shortcut: plain state navigation instead of Expo Router (5 screens, no deep links); move to Expo Router if screens grow.
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { HowToScreen } from './src/screens/HowToScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { PhrasesScreen } from './src/screens/PhrasesScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ShowItem, ShowOverlay } from './src/screens/ShowOverlay';
import { TalkScreen } from './src/screens/TalkScreen';
import { VoiceSetupScreen } from './src/screens/VoiceSetupScreen';
import { AppProvider, useApp } from './src/store';

type Tab = 'talk' | 'phrases' | 'settings';
type Page = Tab | 'howto' | 'setup';

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Main />
      </AppProvider>
    </SafeAreaProvider>
  );
}

function Main() {
  const { ready, settings, updateSettings, theme, t } = useApp();
  const [page, setPage] = useState<Page>('talk');
  const [show, setShow] = useState<ShowItem | null>(null);

  // Android back: sub-pages go back to Settings, other tabs back to Talk.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (page === 'howto' || page === 'setup') {
        setPage('settings');
        return true;
      }
      if (page !== 'talk') {
        setPage('talk');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [page]);

  if (!ready) return <View style={[styles.flex, { backgroundColor: theme.bg }]} />;

  if (!settings.onboarded) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: theme.bg }]}>
        <StatusBar style="dark" />
        <OnboardingScreen onDone={() => { updateSettings({ onboarded: true }); setPage('talk'); }} />
      </SafeAreaView>
    );
  }

  const tabs: { id: Tab; label: string; icon: 'chatbubbles' | 'albums' | 'settings' }[] = [
    { id: 'talk', label: t.tabTalk, icon: 'chatbubbles' },
    { id: 'phrases', label: t.tabPhrases, icon: 'albums' },
    { id: 'settings', label: t.tabSettings, icon: 'settings' },
  ];
  const activeTab: Tab = page === 'howto' || page === 'setup' ? 'settings' : page;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.bg }]}>
      <StatusBar style="dark" />
      {page === 'talk' && (
        <View style={styles.brandBar}>
          <Text style={[styles.brand, { color: theme.ink, fontSize: theme.fs(22) }]}>
            Own<Text style={{ color: theme.accent }}>Voice</Text>
          </Text>
          <Text style={{ color: theme.muted, fontSize: theme.fs(14), fontWeight: '600' }}>
            {settings.speechLang === 'zh' ? t.mandarin : t.english}
          </Text>
        </View>
      )}
      <View style={styles.flex}>
        {/* Talk stays mounted so the conversation survives a visit to another tab. */}
        <View style={page === 'talk' ? styles.flex : styles.hidden}>
          <TalkScreen onShow={setShow} onOpenSettings={() => setPage('settings')} />
        </View>
        {page === 'phrases' && <PhrasesScreen onShow={setShow} />}
        {page === 'settings' && <SettingsScreen onOpen={setPage} onReplayGuide={() => updateSettings({ onboarded: false })} />}
        {page === 'howto' && <HowToScreen onBack={() => setPage('settings')} />}
        {page === 'setup' && <VoiceSetupScreen onBack={() => setPage('settings')} />}
      </View>
      <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: theme.line, borderTopWidth: theme.lineWidth, backgroundColor: theme.card }]}>
        {tabs.map((tab) => {
          const on = tab.id === activeTab;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: on }}
              onPress={() => setPage(tab.id)}
              style={styles.tab}
            >
              <Ionicons name={on ? tab.icon : `${tab.icon}-outline`} size={26} color={on ? theme.accent : theme.muted} />
              <Text style={{ color: on ? theme.accent : theme.muted, fontSize: theme.fs(13), fontWeight: '700' }}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <ShowOverlay item={show} onClose={() => setShow(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  brandBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, minHeight: 48 },
  brand: { fontWeight: '900' },
  tabs: { flexDirection: 'row' },
  tab: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
