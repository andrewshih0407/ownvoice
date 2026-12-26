// Guided recording of short everyday sentences, saved on the phone only (documents/voice/<lang>/NN.wav).
// Training a personal adapter is not built yet; that step is shown as "coming soon", with no fake result.
import { createAudioPlayer } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRecorder } from '../recorder';
import { SpeechLang, useApp } from '../store';
import { Body, Btn, Card, H1, H2 } from '../ui';

// Everyday sentences written for this app (not taken from any dataset).
export const PROMPTS: Record<SpeechLang, string[]> = {
  zh: [
    '我想喝水。', '請幫我開燈。', '我今天覺得很好。', '我有一點累。', '請說慢一點。',
    '我要去洗手間。', '謝謝你的幫忙。', '現在幾點了？', '我想出去走走。', '請把電視關小聲。',
    '我肚子餓了。', '我的手機在哪裡？', '請打電話給我女兒。', '我不舒服，頭有點痛。', '今天天氣很好。',
    '我要吃藥了。', '請幫我拿眼鏡。', '我聽不清楚，請再說一次。', '明天幾點看醫生？', '我想休息一下。',
    '這個多少錢？', '我要一杯熱茶。', '請把窗戶打開。', '我很冷，請給我毯子。', '晚餐想吃麵。',
    '我們下午去公園。', '請等我一下。', '我愛你。', '早安，你好嗎？', '晚安，明天見。',
  ],
  en: [
    'I would like some water.', 'Please turn on the light.', 'I feel good today.', 'I am a little tired.', 'Please speak slowly.',
    'I need to use the bathroom.', 'Thank you for your help.', 'What time is it now?', 'I want to go for a walk.', 'Please turn the TV down.',
    'I am hungry.', 'Where is my phone?', 'Please call my daughter.', 'I do not feel well, my head hurts.', 'The weather is nice today.',
    'It is time for my medicine.', 'Please bring me my glasses.', 'I did not hear that, please say it again.', 'When is my doctor visit tomorrow?', 'I want to rest for a while.',
    'How much is this?', 'I would like a cup of hot tea.', 'Please open the window.', 'I am cold, please bring a blanket.', 'I would like noodles for dinner.',
    'Let us go to the park this afternoon.', 'Please wait for me.', 'I love you.', 'Good morning, how are you?', 'Good night, see you tomorrow.',
  ],
};

const dirFor = (lang: SpeechLang) => new Directory(Paths.document, 'voice', lang);
const fileFor = (lang: SpeechLang, i: number) => new File(dirFor(lang), `${String(i + 1).padStart(2, '0')}.wav`);

export function countRecorded(lang: SpeechLang): number {
  return PROMPTS[lang].filter((_, i) => fileFor(lang, i).exists).length;
}

export function VoiceSetupScreen({ onBack }: { onBack: () => void }) {
  const { theme, t, settings } = useApp();
  const lang = settings.speechLang;
  const prompts = PROMPTS[lang];
  const rec = useRecorder();
  const [index, setIndex] = useState<number | null>(null); // null = intro, prompts.length = done
  const [version, setVersion] = useState(0); // bumped after files change on disk
  const [micError, setMicError] = useState(false);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- version forces a re-read of the files
  const done = useMemo(() => prompts.map((_, i) => fileFor(lang, i).exists), [lang, prompts, version]);
  const refresh = () => setVersion((v) => v + 1);

  const count = done.filter(Boolean).length;
  const firstMissing = Math.max(0, done.findIndex((d) => !d));

  const toggleRecord = async () => {
    if (index === null || index >= prompts.length) return;
    if (!rec.isRecording) {
      setMicError(!(await rec.start().catch(() => false)));
      return;
    }
    const res = await rec.stop();
    if (!res) return;
    const dir = dirFor(lang);
    dir.create({ intermediates: true, idempotent: true });
    const dest = fileFor(lang, index);
    if (dest.exists) dest.delete();
    await new File(res.uri).move(dest);
    refresh();
  };

  const play = () => {
    if (index === null) return;
    const f = fileFor(lang, index);
    if (!f.exists) return;
    const player = createAudioPlayer(f.uri);
    player.play();
    setTimeout(() => player.remove(), 15000);
  };

  const deleteAll = () =>
    Alert.alert(t.deleteRecordings, t.deleteRecordingsConfirm, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.confirmDelete,
        style: 'destructive',
        onPress: () => {
          const d = dirFor(lang);
          if (d.exists) d.delete();
          refresh();
          setIndex(null);
        },
      },
    ]);

  const header = (
    <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={styles.back}>
      <Ionicons name="chevron-back" size={26} color={theme.accent} />
      <Text style={{ color: theme.accent, fontSize: theme.fs(17), fontWeight: '700' }}>{t.back}</Text>
    </Pressable>
  );

  if (index === null || index >= prompts.length) {
    const finished = index !== null || count === prompts.length;
    return (
      <ScrollView contentContainerStyle={styles.wrap}>
        {header}
        <H1>{t.setupTitle}</H1>
        {finished && count > 0 ? (
          <Card>
            <H2>{t.setupDoneTitle}</H2>
            <Body>{t.setupDoneBody(count)}</Body>
          </Card>
        ) : (
          <Body>{t.setupIntro(prompts.length)}</Body>
        )}
        <Progress value={count} total={prompts.length} />
        {count < prompts.length && (
          <Btn big variant="primary" label={count ? t.setupContinue : t.setupBegin} onPress={() => setIndex(firstMissing)} />
        )}
        <Card style={{ opacity: 0.85 }}>
          <View style={styles.soonRow}>
            <Ionicons name="time-outline" size={22} color={theme.muted} />
            <H2>{t.trainTitle}</H2>
          </View>
          <Body muted>{t.trainSoon}</Body>
          <Btn label={t.trainTitle} disabled onPress={() => undefined} style={{ marginTop: 10 }} />
        </Card>
        {count > 0 && <Btn label={t.deleteRecordings} variant="danger" onPress={deleteAll} />}
      </ScrollView>
    );
  }

  const recorded = done[index];
  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      {header}
      <Text style={{ color: theme.muted, fontSize: theme.fs(16), fontWeight: '700' }}>{t.setupProgress(index + 1, prompts.length)}</Text>
      <Progress value={count} total={prompts.length} />
      <Card style={styles.promptCard}>
        <Text style={{ color: theme.muted, fontSize: theme.fs(15) }}>{t.setupReadThis}</Text>
        <Text style={{ color: theme.ink, fontSize: theme.fs(34), fontWeight: '800', lineHeight: theme.fs(44) }}>{prompts[index]}</Text>
        {recorded && (
          <Text style={{ color: '#1f8a4c', fontSize: theme.fs(16), fontWeight: '700' }}>✓ {t.setupRecorded}</Text>
        )}
      </Card>
      {micError && <Body style={{ color: theme.danger }}>{t.micDenied}</Body>}
      <View style={styles.center}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={rec.isRecording ? t.stop : t.record}
          onPress={toggleRecord}
          style={[styles.mic, { backgroundColor: rec.isRecording ? theme.danger : theme.accent }]}
        >
          <Ionicons name={rec.isRecording ? 'stop' : 'mic'} size={44} color="#fff" />
        </Pressable>
        <Text accessibilityLiveRegion="polite" style={{ color: theme.ink, fontSize: theme.fs(16), fontWeight: '700' }}>
          {rec.isRecording ? t.recording : recorded ? t.setupRedo : t.record}
        </Text>
      </View>
      <View style={styles.row}>
        <Btn label={t.setupBack} disabled={index === 0 || rec.isRecording} onPress={() => setIndex(index - 1)} style={styles.flex} />
        <Btn label={t.setupPlay} disabled={!recorded || rec.isRecording} onPress={play} style={styles.flex} />
        <Btn
          label={recorded ? t.next : t.setupSkip}
          variant={recorded ? 'primary' : 'secondary'}
          disabled={rec.isRecording}
          onPress={() => setIndex(index + 1)}
          style={styles.flex}
        />
      </View>
    </ScrollView>
  );
}

function Progress({ value, total }: { value: number; total: number }) {
  const { theme } = useApp();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: value }}
      style={[styles.bar, { backgroundColor: theme.line }]}
    >
      <View style={[styles.fill, { width: `${(value / total) * 100}%`, backgroundColor: theme.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 14, paddingBottom: 40 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 48, alignSelf: 'flex-start' },
  promptCard: { gap: 10, paddingVertical: 28 },
  center: { alignItems: 'center', gap: 10 },
  mic: { width: 100, height: 100, borderRadius: 50, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1, paddingHorizontal: 6 },
  bar: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10 },
  soonRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
