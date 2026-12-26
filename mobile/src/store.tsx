// App state kept on the phone (AsyncStorage). No account, no sync.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { STRINGS, T, UiLang } from './i18n';
import { makeTheme, Theme } from './theme';

export type SpeechLang = 'zh' | 'en';

export interface Settings {
  onboarded: boolean;
  uiLang: UiLang;
  speechLang: SpeechLang;
  textSize: number; // index into TEXT_SCALES
  highContrast: boolean;
  serverUrl: string;
}

export interface Phrase {
  id: string;
  text: string;
}

export interface Correction {
  from: string;
  to: string;
  before: string; // sentence as heard
  after: string; // sentence after the fix
  lang: SpeechLang;
  at: string; // ISO 8601
}

// 10.0.2.2 is the host computer's loopback as seen from the Android emulator.
export const DEFAULT_SERVER = 'http://10.0.2.2:7860';

const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  uiLang: 'zh',
  speechLang: 'zh',
  textSize: 1,
  highContrast: false,
  serverUrl: DEFAULT_SERVER,
};

const DEFAULT_PHRASES: Record<UiLang, string[]> = {
  zh: ['請等我一下，我說話比較慢。', '請再說一次。', '謝謝你。', '我需要幫忙。', '我想喝水。'],
  en: ['Please give me a moment, I speak slowly.', 'Could you say that again?', 'Thank you.', 'I need help.', 'I would like some water.'],
};

const KEYS = { settings: 'ov.settings', phrases: 'ov.phrases', corrections: 'ov.corrections' };

interface AppState {
  ready: boolean;
  settings: Settings;
  t: T;
  theme: Theme;
  phrases: Phrase[];
  corrections: Correction[];
  updateSettings: (patch: Partial<Settings>) => void;
  setPhrases: (p: Phrase[]) => void;
  addCorrection: (c: Correction) => void;
  clearCorrections: () => void;
}

const Ctx = createContext<AppState | null>(null);

export const newId = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function persist(key: string, value: unknown): void {
  // Failing to save must not crash the conversation; the in-memory state still works.
  AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => undefined);
}

async function load<V>(key: string): Promise<V | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as V) : null;
  } catch {
    return null;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [phrases, setPhrasesState] = useState<Phrase[]>([]);
  const [corrections, setCorrections] = useState<Correction[]>([]);

  useEffect(() => {
    (async () => {
      const s = { ...DEFAULT_SETTINGS, ...((await load<Partial<Settings>>(KEYS.settings)) ?? {}) };
      const p = await load<Phrase[]>(KEYS.phrases);
      setSettings(s);
      setPhrasesState(p ?? DEFAULT_PHRASES[s.uiLang].map((text) => ({ id: newId(), text })));
      setCorrections((await load<Correction[]>(KEYS.corrections)) ?? []);
      setReady(true);
    })();
  }, []);

  const value = useMemo<AppState>(
    () => ({
      ready,
      settings,
      t: STRINGS[settings.uiLang],
      theme: makeTheme(settings.highContrast, settings.textSize),
      phrases,
      corrections,
      updateSettings: (patch) =>
        setSettings((prev) => {
          const next = { ...prev, ...patch };
          persist(KEYS.settings, next);
          return next;
        }),
      setPhrases: (p) => {
        setPhrasesState(p);
        persist(KEYS.phrases, p);
      },
      addCorrection: (c) =>
        setCorrections((prev) => {
          const next = [...prev, c];
          persist(KEYS.corrections, next);
          return next;
        }),
      clearCorrections: () => {
        setCorrections([]);
        persist(KEYS.corrections, []);
      },
    }),
    [ready, settings, phrases, corrections],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}
