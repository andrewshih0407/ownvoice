// Conversation mode: record -> transcript in large type -> Show / Say it. Tap a word to fix it.
import { Ionicons } from '@expo/vector-icons';
import { File } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { ApiError, isApiError, listModels, transcribe } from '../api';
import { useRecorder } from '../recorder';
import { joinTokens, say, tokenize } from '../speak';
import { newId, SpeechLang, useApp } from '../store';
import { Btn, Card, Segmented } from '../ui';
import { FixSheet } from './FixSheet';
import { ShowItem } from './ShowOverlay';

type Who = 'me' | 'them';
interface Line {
  id: string;
  who: Who;
  text: string;
  lang: SpeechLang;
}

const MIN_SECONDS = 0.4;

interface Props {
  onShow: (item: ShowItem) => void;
  onOpenSettings: () => void;
}

export function TalkScreen({ onShow, onOpenSettings }: Props) {
  const { theme, t, settings, addCorrection } = useApp();
  const rec = useRecorder();
  const [who, setWho] = useState<Who>('me');
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | { kind: 'mic' } | { kind: 'empty' } | null>(null);
  const [fix, setFix] = useState<{ lineId: string; index: number; word: string } | null>(null);
  const [hasBase, setHasBase] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  // "Them" uses stock Whisper when the server offers it: it is made for typical speech.
  useEffect(() => {
    listModels(settings.serverUrl).then((ids) => setHasBase(ids.includes('base')));
  }, [settings.serverUrl]);

  const latest = lines[lines.length - 1];

  const onMic = async () => {
    setError(null);
    if (!rec.isRecording) {
      try {
        if (!(await rec.start())) setError({ kind: 'mic' });
      } catch {
        setError({ kind: 'mic' });
      }
      return;
    }
    const file = await rec.stop();
    if (!file) return;
    if (file.duration < MIN_SECONDS) {
      deleteQuietly(file.uri);
      setError({ kind: 'empty' });
      return;
    }
    setBusy(true);
    try {
      const model = who === 'them' && hasBase ? 'base' : 'tuned';
      const text = await transcribe(settings.serverUrl, file.uri, settings.speechLang, model);
      if (!text) {
        setError({ kind: 'empty' });
      } else {
        setLines((prev) => [...prev, { id: newId(), who, text, lang: settings.speechLang }]);
        AccessibilityInfo.announceForAccessibility(text);
        setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
      }
    } catch (e) {
      setError(isApiError(e) ? e : { kind: 'unreachable', detail: e instanceof Error ? e.message : String(e) });
    } finally {
      deleteQuietly(file.uri); // conversation audio is not kept on the phone
      setBusy(false);
    }
  };

  const applyFix = (replacement: string) => {
    if (!fix) return;
    const line = lines.find((l) => l.id === fix.lineId);
    if (line) {
      const tokens = tokenize(line.text, line.lang);
      const after = joinTokens(tokens.map((w, i) => (i === fix.index ? replacement : w)), line.lang);
      addCorrection({ from: fix.word, to: replacement, before: line.text, after, lang: line.lang, at: new Date().toISOString() });
      setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, text: after } : l)));
      AccessibilityInfo.announceForAccessibility(t.fixSaved);
    }
    setFix(null);
  };

  const status = busy ? t.working : rec.isRecording ? t.recording : who === 'me' ? t.tapToSpeak : t.tapToSpeakThem;

  return (
    <View style={styles.flex}>
      <View style={styles.top}>
        <Text style={[styles.small, { color: theme.muted, fontSize: theme.fs(14) }]}>{t.whoSpeaking}</Text>
        <Segmented label={t.whoSpeaking} value={who} onChange={setWho} options={[{ value: 'me', label: t.me }, { value: 'them', label: t.them }]} />
      </View>

      <ScrollView ref={scroll} style={styles.flex} contentContainerStyle={styles.list}>
        {lines.length === 0 && !error && (
          <Text style={[styles.empty, { color: theme.muted, fontSize: theme.fs(18) }]}>{t.emptyHint}</Text>
        )}
        {lines.map((l) => {
          const isLatest = l === latest;
          const size = theme.fs(isLatest ? 34 : 20);
          return (
            <Card key={l.id} style={{ ...styles.line, ...(l.who === 'them' ? styles.them : null), ...(isLatest ? { borderColor: theme.accent, borderWidth: 2 } : null) }}>
              <Text style={[styles.whoTag, { color: l.who === 'me' ? theme.accent : theme.muted, fontSize: theme.fs(13) }]}>
                {l.who === 'me' ? t.showLabelMe : t.showLabelThem}
              </Text>
              <View style={styles.words} accessible={false}>
                {tokenize(l.text, l.lang).map((w, i) => (
                  <Pressable
                    key={`${i}-${w}`}
                    accessibilityRole="button"
                    accessibilityLabel={w}
                    accessibilityHint={t.fixTitle}
                    hitSlop={4}
                    onPress={() => setFix({ lineId: l.id, index: i, word: w })}
                    style={({ pressed }) => [styles.word, pressed && { backgroundColor: theme.line }]}
                  >
                    <Text style={{ color: theme.ink, fontSize: size, lineHeight: size * 1.3, fontWeight: isLatest ? '800' : '600' }}>
                      {w}
                      {l.lang === 'en' ? ' ' : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          );
        })}
        {latest && <Text style={[styles.small, styles.center, { color: theme.muted, fontSize: theme.fs(14) }]}>{t.tapWordHint}</Text>}
        {error && <ErrorCard error={error} url={settings.serverUrl} onOpenSettings={onOpenSettings} onDismiss={() => setError(null)} />}
      </ScrollView>

      <View style={styles.dock}>
        <Text accessibilityLiveRegion="polite" style={[styles.status, { color: rec.isRecording ? theme.danger : theme.ink, fontSize: theme.fs(16) }]}>
          {status}
        </Text>
        <View style={styles.controls}>
          <Btn label={t.show} disabled={!latest} style={styles.side} onPress={() => latest && onShow({ text: latest.text, label: latest.who === 'me' ? t.showLabelMe : t.showLabelThem })} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={rec.isRecording ? t.stop : t.record}
            accessibilityState={{ busy }}
            disabled={busy}
            onPress={onMic}
            style={({ pressed }) => [
              styles.mic,
              { backgroundColor: rec.isRecording ? theme.danger : theme.accent, opacity: busy ? 0.5 : pressed ? 0.85 : 1 },
            ]}
          >
            {busy ? <ActivityIndicator color="#fff" size="large" /> : <Ionicons name={rec.isRecording ? 'stop' : 'mic'} size={48} color="#fff" />}
          </Pressable>
          <Btn label={t.sayIt} disabled={!latest} style={styles.side} onPress={() => latest && say(latest.text, latest.lang)} />
        </View>
      </View>

      <FixSheet key={fix ? `${fix.lineId}-${fix.index}` : 'none'} word={fix?.word ?? null} onSave={applyFix} onClose={() => setFix(null)} />
    </View>
  );
}

function deleteQuietly(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // already gone
  }
}

interface ErrProps {
  error: ApiError | { kind: 'mic' } | { kind: 'empty' };
  url: string;
  onOpenSettings: () => void;
  onDismiss: () => void;
}

function ErrorCard({ error, url, onOpenSettings, onDismiss }: ErrProps) {
  const { theme, t } = useApp();
  const title =
    error.kind === 'unreachable' ? t.serverDown : error.kind === 'server' ? t.serverError : error.kind === 'mic' ? t.micDenied : t.noSpeech;
  const body = error.kind === 'unreachable' ? t.serverDownHelp(url) + (error.detail ? `\n\n(${error.detail})` : '') : error.kind === 'server' ? error.message : null;
  return (
    <Card style={{ borderColor: theme.danger, borderWidth: 2, gap: 10 }}>
      <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: theme.fs(19), fontWeight: '800' }}>{title}</Text>
      {body && <Text style={{ color: theme.ink, fontSize: theme.fs(15), lineHeight: theme.fs(22) }}>{body}</Text>}
      <View style={styles.row}>
        {error.kind !== 'empty' && error.kind !== 'mic' && <Btn label={t.openSettings} onPress={onOpenSettings} style={styles.flex} />}
        <Btn label={t.tryAgain} variant="primary" onPress={onDismiss} style={styles.flex} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { paddingHorizontal: 20, paddingTop: 6, gap: 6 },
  small: { fontWeight: '600' },
  center: { textAlign: 'center' },
  list: { padding: 20, gap: 12, flexGrow: 1, justifyContent: 'flex-end' },
  empty: { textAlign: 'center', marginBottom: 40 },
  line: { gap: 6 },
  them: { marginLeft: 28 },
  whoTag: { fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  words: { flexDirection: 'row', flexWrap: 'wrap' },
  word: { borderRadius: 6 },
  dock: { paddingHorizontal: 20, paddingBottom: 12, gap: 10 },
  status: { textAlign: 'center', fontWeight: '700' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  side: { flex: 1 },
  mic: { width: 108, height: 108, borderRadius: 54, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  row: { flexDirection: 'row', gap: 10 },
});
