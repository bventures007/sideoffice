"use client";

import { useRef } from "react";
import { ArrowUp, Mic, Square } from "lucide-react";
import type { ActionResult } from "@/app/(app)/actions";
import { toast, demoNotice } from "./ActionForm";
import { useDictation } from "./useDictation";

export type VoiceTexts = { start: string; stop: string; denied: string; unavailable: string; unheard: string; language: string };

export function LevelMeter({ levels, className = "" }: { levels: number[]; className?: string }) {
  return (
    <span aria-hidden className={`flex h-5 items-center gap-[2px] ${className}`}>
      {levels.map((v, i) => (
        <i key={i} className="w-[2px] rounded-full bg-accent" style={{ height: `${Math.max(12, v * 100)}%`, opacity: 0.35 + (i / levels.length) * 0.65 }} />
      ))}
    </span>
  );
}

/** Puts text into a field the way typing would, so that a field React controls takes it into its state too. */
function insert(el: HTMLTextAreaElement | HTMLInputElement, text: string) {
  const value = el.value ? `${el.value.replace(/\s+$/, "")} ${text}` : text.charAt(0).toUpperCase() + text.slice(1);
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function useFieldDictation(getField: () => HTMLTextAreaElement | HTMLInputElement | null, t: VoiceTexts) {
  return useDictation(
    (text) => {
      const el = getField();
      if (el && text) insert(el, text);
    },
    (reason) => toast(t[reason], "error"),
  );
}

/**
 * The microphone. While it listens it becomes the usual stop button of a recording: a filled circle in the accent
 * colour with a small filled square, so it reads as "stop" and not as an empty box. `bare` leaves out the frame
 * while idle, for a button that sits inside a field.
 */
function MicButton({ d, t, className = "", bare }: { d: ReturnType<typeof useDictation>; t: VoiceTexts; className?: string; bare?: boolean }) {
  if (!d.supported) return null;
  const look = d.listening
    ? "rounded-full border border-accent bg-accent text-on-accent hover:opacity-90"
    : `rounded-md border ${bare ? "border-transparent" : "border-line"} text-mute hover:text-ink`;
  return (
    <button
      type="button"
      onClick={() => (d.listening ? d.stop() : void d.start())}
      aria-pressed={d.listening}
      aria-label={d.listening ? t.stop : t.start}
      title={d.listening ? t.stop : t.start}
      className={`cursor-pointer ${bare ? "p-1" : "p-1.5"} ${look} ${className}`}
    >
      {d.listening ? <Square size={15} fill="currentColor" strokeWidth={0} className="scale-75" /> : <Mic size={15} />}
    </button>
  );
}

type ComposerProps = {
  action: (form: FormData) => Promise<ActionResult>;
  t: VoiceTexts & { placeholder: string; hint: string; send: string; sent: string };
};

/** The main prompt box: grows with the text, Enter sends, Shift+Enter breaks the line, the microphone dictates. */
export function Composer({ action, t, compact, hidden, extra }: ComposerProps & { /** Inside a panel: two lines high and no space above. */ compact?: boolean; /** Fields sent along, such as which room a line is for. */ hidden?: Record<string, string>; /** A choice that goes with the line, such as whom it wakes, beside the send button. */ extra?: React.ReactNode }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const grow = () => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  };
  const d = useFieldDictation(() => field.current, t);

  return (
    <form
      className={`rounded-xl border border-mute bg-bg p-3 shadow-sm focus-within:border-ink ${compact ? "" : "mt-8"}`}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (!field.current?.value.trim()) return;
        d.stop();
        const demo = demoNotice();
        if (demo) return toast(demo, "error");
        const result = await action(new FormData(form));
        if (result?.error) return toast(result.error, "error");
        form.reset();
        grow();
        toast(t.sent);
      }}
    >
      {hidden && Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <textarea
        ref={field}
        name="text"
        rows={compact ? 2 : 3}
        required
        onInput={grow}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder={t.placeholder}
        aria-label={t.placeholder}
        className="w-full resize-none bg-transparent text-sm outline-none placeholder:text-mute"
      />
      <div className="mt-1 flex items-center gap-2">
        {d.listening ? (
          <>
            <LevelMeter levels={d.levels} />
            <span className="min-w-0 flex-1 truncate text-xs text-mute">{d.interim}</span>
          </>
        ) : (
          <span className="flex-1 text-xs text-mute">{t.hint}</span>
        )}
        {extra}
        <MicButton d={d} t={t} />
        <button data-testid="send" aria-label={t.send} title={t.send} className="cursor-pointer rounded-full bg-accent p-1.5 text-on-accent hover:opacity-90">
          <ArrowUp size={15} strokeWidth={2.5} />
        </button>
      </div>
    </form>
  );
}

type FieldProps = { t: VoiceTexts; multiline?: boolean } & Omit<React.ComponentProps<"textarea">, "ref">;

/** A text field with a microphone in it, for every place where a human writes to the co-founder. */
export function VoiceField({ t, multiline, className = "field", ...rest }: FieldProps) {
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const d = useFieldDictation(() => field.current, t);
  return (
    <span className="relative block w-full">
      {multiline ? (
        <textarea ref={field} {...rest} className={`${className} pr-11`} />
      ) : (
        <input ref={field} {...(rest as React.ComponentProps<"input">)} className={`${className} pr-11`} />
      )}
      {d.listening && <LevelMeter levels={d.levels.slice(-16)} className="pointer-events-none absolute right-11 top-2 rounded bg-panel px-1" />}
      <MicButton d={d} t={t} bare className="absolute right-1.5 top-1.5" />
    </span>
  );
}

type ChatFieldProps = {
  t: VoiceTexts;
  /** The send button's label. */
  send: string;
  /** A line beside the buttons (what is used, or that an answer is on its way). */
  hint?: React.ReactNode;
} & Omit<React.ComponentProps<"textarea">, "ref" | "className">;

/**
 * The field of a chat, for use inside a form that does its own sending: it grows with the text, Enter sends,
 * Shift+Enter breaks the line, and the microphone and the send button sit in a row of their own below the
 * text, as in the Desk's `Composer`.
 */
export function ChatField({ t, send, hint, disabled, ...rest }: ChatFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const grow = () => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  };
  const d = useFieldDictation(() => field.current, t);
  return (
    <div className="rounded-xl border border-mute bg-bg p-3 shadow-sm focus-within:border-ink">
      <textarea
        ref={field}
        rows={2}
        {...rest}
        onInput={grow}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            d.stop();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        className="w-full resize-none bg-transparent text-sm outline-none placeholder:text-mute"
      />
      <div className="mt-1 flex items-center gap-2">
        {d.listening ? (
          <>
            <LevelMeter levels={d.levels} />
            <span className="min-w-0 flex-1 truncate text-xs text-mute">{d.interim}</span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-xs text-mute">{hint}</span>
        )}
        <MicButton d={d} t={t} />
        <button aria-label={send} title={send} disabled={disabled} onClick={() => d.stop()} className="cursor-pointer rounded-full bg-accent p-1.5 text-on-accent hover:opacity-90 disabled:opacity-50">
          <ArrowUp size={15} strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}
