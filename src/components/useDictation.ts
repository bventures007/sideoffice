"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export type DictationError = "denied" | "unavailable" | "unheard" | "language";

const BARS = 40;
/** How long a stopped recognizer may take to hand over its last words before what was shown is kept as it is. */
const SETTLE_MS = 1500;
/**
 * Below this average confidence the recognizer mostly guessed, which is what speaking another language than
 * the one it listens for looks like. Browsers that report no confidence (0) are left out of the average.
 */
const UNSURE = 0.5;
/** Meter level that counts as someone speaking, to tell "nothing said" from "said, but not understood". */
const SPOKE = 0.3;
const noSubscription = () => () => {};

function recognitionClass(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type Session = {
  rec: Recognition;
  /** Words recognised but not yet final: kept when the recognizer stops without finishing them. */
  pending: string;
  heard: boolean;
  /** Confidence of each finished phrase, where the browser reports one. */
  confidence: number[];
  /** The loudest the meter showed. */
  peak: number;
  error?: string;
  closed?: boolean;
  stream?: MediaStream;
  ctx?: AudioContext;
  timer?: ReturnType<typeof setInterval>;
  settle?: ReturnType<typeof setTimeout>;
};

/**
 * Dictation with the browser's own speech recognition, plus a running level meter from the microphone.
 * `onText` receives each finished phrase. `supported` is false where the browser cannot do it.
 *
 * Stopping does not throw words away: the recognizer gets a moment to finish the last phrase, and whatever
 * was still shown as unfinished when it ends is handed over as it is.
 */
export function useDictation(onText: (text: string) => void, onError: (reason: DictationError) => void) {
  // False on the server and during hydration, the real answer afterwards.
  const supported = useSyncExternalStore(noSubscription, () => Boolean(recognitionClass()), () => false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const live = useRef<Session | null>(null);
  const handlers = useRef({ onText, onError });
  useEffect(() => {
    handlers.current = { onText, onError };
  });

  /** Ends the meter and the screen state at once; the recognizer itself is finished by `close`. */
  const quiet = useCallback((s: Session) => {
    clearInterval(s.timer);
    s.stream?.getTracks().forEach((t) => t.stop());
    void s.ctx?.close().catch(() => {});
    s.stream = undefined;
    s.ctx = undefined;
    if (live.current === s) live.current = null;
    setListening(false);
    setInterim("");
    setLevels(Array(BARS).fill(0));
  }, []);

  /** The recognizer is done: keep what was still unfinished, say so if nothing was heard at all. */
  const close = useCallback(
    (s: Session) => {
      if (s.closed) return;
      s.closed = true;
      clearTimeout(s.settle);
      s.rec.onresult = null;
      s.rec.onerror = null;
      s.rec.onend = null;
      quiet(s);
      const rest = s.pending.trim();
      s.pending = "";
      if (rest) {
        s.heard = true;
        handlers.current.onText(rest);
      }
      if (s.error === "not-allowed" || s.error === "service-not-allowed") handlers.current.onError("denied");
      else if (s.error && s.error !== "no-speech" && s.error !== "aborted") handlers.current.onError("unavailable");
      else if (!s.heard) handlers.current.onError(s.peak >= SPOKE ? "language" : "unheard");
      else if (s.confidence.length && s.confidence.reduce((a, b) => a + b, 0) / s.confidence.length < UNSURE) handlers.current.onError("language");
    },
    [quiet],
  );

  const stop = useCallback(() => {
    const s = live.current;
    if (!s) return;
    quiet(s);
    try {
      s.rec.stop();
    } catch {
      return close(s);
    }
    s.settle = setTimeout(() => {
      try {
        s.rec.abort();
      } catch {}
      close(s);
    }, SETTLE_MS);
  }, [quiet, close]);

  const start = useCallback(async () => {
    const Rec = recognitionClass();
    if (!Rec || live.current) return;
    const rec = new Rec();
    const s: Session = { rec, pending: "", heard: false, confidence: [], peak: 0 };
    rec.lang = document.documentElement.lang === "de" ? "de-DE" : "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let pending = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0]?.transcript ?? "";
        if (r.isFinal) {
          if (text.trim()) {
            s.heard = true;
            const c = r[0]?.confidence;
            if (typeof c === "number" && c > 0) s.confidence.push(c);
            handlers.current.onText(text.trim());
          }
        } else pending += text;
      }
      s.pending = pending;
      if (live.current === s) setInterim(pending);
    };
    rec.onerror = (e) => {
      s.error = e.error;
    };
    rec.onend = () => close(s);
    live.current = s;
    setListening(true);
    try {
      rec.start();
    } catch {
      s.error = "start";
      return close(s);
    }

    // The meter is a second, optional listener, opened after the recognizer so that it never takes the
    // microphone from it. Without it dictation still works, only the bars stay flat.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (live.current !== s) return stream.getTracks().forEach((t) => t.stop());
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      s.stream = stream;
      s.ctx = ctx;
      // The meter scrolls: every tick the newest loudness enters on the right.
      s.timer = setInterval(() => {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        const level = Math.min(1, peak / 50);
        s.peak = Math.max(s.peak, level);
        setLevels((prev) => [...prev.slice(1), level]);
      }, 60);
    } catch {}
  }, [close]);

  useEffect(
    () => () => {
      const s = live.current;
      if (!s) return;
      s.rec.onresult = s.rec.onerror = s.rec.onend = null;
      try {
        s.rec.abort();
      } catch {}
      quiet(s);
    },
    [quiet],
  );
  return { supported, listening, interim, levels, start, stop };
}
