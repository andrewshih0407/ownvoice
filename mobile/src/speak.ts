// System text-to-speech. A computer voice, never presented as the user's own voice.
import * as Speech from 'expo-speech';
import { SpeechLang } from './store';

export function say(text: string, lang: SpeechLang): void {
  if (!text.trim()) return;
  Speech.stop();
  Speech.speak(text, { language: lang === 'zh' ? 'zh-TW' : 'en-US', rate: 0.95 });
}

/** Split a sentence into tappable pieces: characters for Chinese, words for English. */
export function tokenize(text: string, lang: SpeechLang): string[] {
  if (lang === 'en') return text.split(/\s+/).filter(Boolean);
  // Keep runs of Latin letters/digits together inside Chinese text.
  return text.match(/[A-Za-z0-9']+|\S/g) ?? [];
}

export const joinTokens = (tokens: string[], lang: SpeechLang): string =>
  lang === 'en' ? tokens.join(' ') : tokens.join('');
