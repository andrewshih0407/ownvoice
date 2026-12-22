// Microphone -> 16 kHz mono WAV file. Uses expo-audio's PCM stream so the server
// (soundfile) can read it; Android's normal recorder only writes AAC/3GP.
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { useRef, useState } from 'react';

export interface Recorder {
  isRecording: boolean;
  start: () => Promise<boolean>; // false if the microphone is not allowed
  stop: () => Promise<{ uri: string; duration: number } | null>;
}

export function useRecorder(): Recorder {
  const { stream } = useAudioStream({ sampleRate: 16000, channels: 1, encoding: 'int16' });
  const [isRecording, setRecording] = useState(false);
  const busy = useRef(false);

  const start = async (): Promise<boolean> => {
    if (busy.current) return true;
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return false;
    busy.current = true;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await stream.start();
    await stream.startFileRecordingAsync({ format: 'wav', directory: 'cache' });
    setRecording(true);
    return true;
  };

  const stop = async () => {
    if (!busy.current) return null;
    busy.current = false;
    setRecording(false);
    try {
      const res = await stream.stopFileRecordingAsync();
      return { uri: res.uri, duration: res.duration };
    } finally {
      stream.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    }
  };

  return { isRecording, start, stop };
}
