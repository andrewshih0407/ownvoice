import { useEffect, useRef, useState } from "react";

/**
 * Record-yourself transcription that runs with no OwnVoice server, using the
 * browser's built-in speech recognition (Chrome, Edge, Safari). It is a stand-in
 * while the OwnVoice backend is offline: the text comes from the browser
 * vendor's general recognizer, not from our fine-tuned model, and the UI says so.
 */

type RecLang = "zh-TW" | "en-US";

// The Web Speech API is not in TypeScript's DOM lib; this is the slice we use.
type RecResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function makeRecognition(): Recognition | null {
  const w = window as unknown as Record<string, unknown>;
  const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => Recognition) | undefined;
  return Ctor ? new Ctor() : null;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone permission was denied. Allow it in the address bar and try again.",
  "no-speech": "No speech was heard. Try again a little closer to the microphone.",
  network: "The browser's speech service could not be reached. Check your connection.",
};

export function BrowserTranscribe() {
  const [isSupported, setIsSupported] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [lang, setLang] = useState<RecLang>("zh-TW");
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);

  useEffect(() => {
    setIsSupported(makeRecognition() !== null);
    return () => recRef.current?.stop();
  }, []);

  const handleStart = () => {
    const rec = makeRecognition();
    if (!rec) {
      setIsSupported(false);
      return;
    }
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let done = "";
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) done += r[0].transcript;
        else live += r[0].transcript;
      }
      if (done) setFinalText((t) => (t ? `${t} ${done}` : done));
      setInterim(live);
    };
    rec.onerror = (e) => setErr(ERRORS[e.error] ?? `Speech recognition stopped (${e.error}).`);
    rec.onend = () => {
      setIsRecording(false);
      setInterim("");
    };
    setErr(null);
    recRef.current = rec;
    rec.start();
    setIsRecording(true);
  };

  const handleStop = () => recRef.current?.stop();

  if (!isSupported) {
    return (
      <p className="muted">
        This browser has no built-in speech recognition. Open the page in Chrome, Edge or Safari to try it.
      </p>
    );
  }

  return (
    <div className="btx">
      <p className="eyebrow">Record yourself · runs in your browser</p>
      <div className="btx__controls">
        <label>
          Language{" "}
          <select value={lang} disabled={isRecording} onChange={(e) => setLang(e.target.value as RecLang)}>
            <option value="zh-TW">Mandarin (中文)</option>
            <option value="en-US">English</option>
          </select>
        </label>
        {isRecording ? (
          <button type="button" className="btn" onClick={handleStop}>■ Stop</button>
        ) : (
          <button type="button" className="btn" onClick={handleStart}>● Record</button>
        )}
        {finalText && !isRecording && (
          <button type="button" className="btn btn--ghost" onClick={() => setFinalText("")}>Clear</button>
        )}
      </div>
      <div className="btx__out" aria-live="polite">
        {finalText || interim ? (
          <>
            {finalText} <span className="muted">{interim}</span>
          </>
        ) : (
          <span className="muted">{isRecording ? "Listening…" : "Press Record and speak."}</span>
        )}
      </div>
      {err && <p className="btx__err" role="alert">{err}</p>}
      <p className="muted btx__note">
        Transcribed by your browser's built-in recognizer, not the OwnVoice model. The OwnVoice
        server is offline for now; the model's results on 29 real patients are reported on this page.
      </p>
      <style>{`
        .btx{display:grid;gap:14px}
        .btx__controls{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
        .btx__controls select{font:inherit;padding:6px 8px}
        .btx__out{min-height:4.5em;padding:18px;border:2px solid var(--ink);border-radius:14px;
          font-size:1.25rem;line-height:1.5;background:rgba(255,255,255,0.5)}
        .btx__err{color:#b3261e}
        .btx__note{font-size:0.9rem;max-width:64ch}
      `}</style>
    </div>
  );
}
