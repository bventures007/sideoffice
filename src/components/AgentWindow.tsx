"use client";

import { useState } from "react";
import { Folder, FolderOpen, MessageSquare, Plug, Plus, Search } from "lucide-react";

/**
 * A drawing of the human's AI app with the co-founder's team in it, for the public "with <AI>" pages. Each
 * look follows how that app is laid out (bots side by side, or projects with their chats), so the picture
 * is what the steps below lead to. It is an illustration with invented data, without any provider's logo;
 * the page says so underneath. In the bots look each bot opens with a click, with a conversation of its own from the
 * same morning as the phone and the office beside it.
 */
/** A line of a conversation. A question with `waits` instead of an answer is still open: it waits on the desk. */
type Line = { say?: string; you?: string; tool?: string; ask?: string; answer?: string; waits?: string; time?: string; doing?: string };
export type AgentWindowText = {
  /** The chats in the sidebar; in the bots look each may bring its own conversation (the first falls back to `thread`). */
  chats: { name: string; last: string; tone: string; thread?: Line[] }[];
  thread: Line[];
  /** Titles of earlier chats inside the open project (project looks only). */
  earlier?: string[];
  you: string;
  message: string;
  projects: string;
  newChat: string;
  search: string;
  connector: string;
};
export type AgentLook = "bots" | "claude" | "chatgpt";

export function AgentWindow({ t, look }: { t: AgentWindowText; look: AgentLook }) {
  return look === "bots" ? <Bots t={t} /> : <Projects t={t} look={look} />;
}

function Bots({ t }: { t: AgentWindowText }) {
  const [at, setAt] = useState(0);
  const chat = t.chats[at];
  const threadOf = (i: number) => t.chats[i].thread ?? (i === 0 ? t.thread : []);
  const face = (tone: string, small = false) => <span className={`aw-face ${small ? "small" : ""}`} style={{ background: tone }} aria-hidden><i /><i /></span>;
  return (
    <figure className="aw" aria-label={t.chats.map((c) => c.name).join(", ")}>
      <div className="aw-side">
        <div className="aw-dots" aria-hidden><i /><i /><i /></div>
        <ul>
          {t.chats.map((c, i) => (
            <li key={c.name} className={i === at ? "on" : ""}>
              <button type="button" onClick={() => setAt(i)} aria-pressed={i === at}>
                {face(c.tone)}
                <span className="aw-chat"><b>{c.name}</b><span>{c.last}</span></span>
              </button>
            </li>
          ))}
        </ul>
        <div className="aw-you">{t.you}</div>
      </div>
      <div className="aw-main">
        <div className="aw-title">{face(chat.tone, true)} {chat.name}</div>
        {/* Every conversation is laid in the same cell, the others hidden, so the window keeps the height of the longest. */}
        <div className="aw-stack">
          {t.chats.map((c, n) => (
            <div key={c.name} className="aw-thread" aria-hidden={n !== at} style={n === at ? undefined : { visibility: "hidden" }}>
              {threadOf(n).map((m, i) =>
                m.say ? <p key={i} className="aw-say">{m.say}</p>
                : m.ask ? <div key={i} className="aw-ask"><b>{m.ask}</b>{m.waits ? <span className="aw-waits">{m.waits}</span> : <span><i>A</i> {m.answer}</span>}</div>
                : m.time ? <p key={i} className="aw-time">{m.time}</p>
                : <p key={i} className="aw-doing">{face(c.tone, true)} {m.doing}</p>,
              )}
            </div>
          ))}
        </div>
        <div className="aw-input">{t.message} {chat.name}</div>
      </div>
    </figure>
  );
}

/** Projects in the sidebar, the open one with its earlier chats, and the conversation as that app shows one. */
function Projects({ t, look }: { t: AgentWindowText; look: "claude" | "chatgpt" }) {
  const open = t.chats[0];
  return (
    <figure className={`aw aw-p ${look}`} aria-label={t.chats.map((c) => c.name).join(", ")}>
      <div className="aw-side">
        <div className="aw-dots" aria-hidden><i /><i /><i /></div>
        <p className="aw-nav"><Plus size={15} aria-hidden /> {t.newChat}</p>
        <p className="aw-nav"><Search size={15} aria-hidden /> {t.search}</p>
        <p className="aw-label">{t.projects}</p>
        <ul>
          {t.chats.map((c, i) => (
            <li key={c.name}>
              <p className={`aw-project ${i === 0 ? "on" : ""}`}>{i === 0 ? <FolderOpen size={15} aria-hidden /> : <Folder size={15} aria-hidden />} <b>{c.name}</b></p>
              {i === 0 && (
                <ul className="aw-earlier">
                  <li className="on"><MessageSquare size={13} aria-hidden /> <span>{c.last}</span></li>
                  {(t.earlier ?? []).map((e) => <li key={e}><MessageSquare size={13} aria-hidden /> <span>{e}</span></li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <div className="aw-you">{t.you}</div>
      </div>
      <div className="aw-main">
        <div className="aw-crumb"><span>{open.name}</span> / {open.last}<em><Plug size={12} aria-hidden /> {t.connector} {open.name}</em></div>
        <div className="aw-thread">
          {t.thread.map((m, i) =>
            m.say ? <p key={i} className="aw-ai">{m.say}</p>
            : m.you ? <p key={i} className="aw-me">{m.you}</p>
            : m.tool ? <p key={i} className="aw-tool"><Plug size={12} aria-hidden /> {m.tool}</p>
            : m.time ? <p key={i} className="aw-time">{m.time}</p>
            : <p key={i} className="aw-doing"><i className="aw-spin" aria-hidden /> {m.doing}</p>,
          )}
        </div>
        <div className="aw-input"><Plus size={16} aria-hidden /> <span>{t.message} {open.name}</span><em><Plug size={12} aria-hidden /> {t.connector} {open.name}</em></div>
      </div>
    </figure>
  );
}
