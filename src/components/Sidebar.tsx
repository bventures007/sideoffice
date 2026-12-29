"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Archive, ArchiveArrowDown, BookOpenText, ChevronRight, ChevronsUpDown, Code, Flag, CircleHelp, Scale, type LucideIcon, CalendarClock, ChartLine, FilePen, Files, GraduationCap,  Users, LibraryBig, LogOut, PanelLeftClose, PanelLeftOpen, Search, Settings2, Sparkle, ListChecks, ListTodo, Wallet, FlaskConical, KeyRound, Route, X, Menu, UserRound, Contact, Building2, Handshake, Table2 } from "lucide-react";
import { buildOut, logout, playground, stageCardSeen, stageUnlock } from "@/app/(app)/actions";
import { ActionForm } from "./ActionForm";
import { appIcon } from "./AppIcon";
import { OFFICE_TABS } from "./OfficeTabs";
import { SETTINGS_TABS } from "./SettingsTabs";
import { CompanySwitch, type CompanySwitchData } from "./CompanySwitch";
import { Mark } from "./Mark";
import { PlaygroundBusy } from "./PlaygroundBusy";
import { navShown } from "./nav-shown";
import { FeedbackButton, type FeedbackProps } from "./Feedback";
import { IosApp } from "./IosApp";

type LinkKey = "desk" | "office" | "mail" | "tasks" | "schedule" | "projects" | "sparring" | "documents" | "files" | "books" | "contacts" | "plan" | "journey" | "kpis" | "budget" | "team" | "rules" | "skills" | "brain" | "accounts" | "journal" | "archive" | "settings";
type GroupKey = "groupWork" | "groupGoals" | "groupSetup";
/** `deep`: a page the tool needs more than the founder does; it waits in the Archive unless the person asked for everything.
 * `compact`: shown only while the deep pages are folded into the Archive. */
/** `stage`: the stage of the company that brings this page (`companyStage`); before it, the page is not in the sidebar. */
type Entry = { href: string; key: LinkKey; icon: LucideIcon; deep?: true; compact?: true; stage?: 2 | 3 };

const groups: { label: GroupKey; links: Entry[] }[] = [
  // What is alive first (what needs you, who is at work, what ran and comes), then what one looks up.
  { label: "groupWork", links: [{ href: "/desk", key: "desk", icon: Sparkle }, { href: "/workplace", key: "office", icon: Building2 }, { href: "/schedule", key: "schedule", icon: CalendarClock }, { href: "/mail", key: "mail", icon: ArchiveArrowDown }, { href: "/tasks", key: "tasks", icon: ListTodo }, { href: "/contacts", key: "contacts", icon: Contact }] },
  { label: "groupGoals", links: [{ href: "/plan", key: "plan", icon: Flag, stage: 3 }, { href: "/projects", key: "projects", icon: ListChecks, stage: 2 }, { href: "/kpis", key: "kpis", icon: ChartLine, stage: 2 }, { href: "/journey", key: "journey", icon: Route, stage: 3 }, { href: "/budget", key: "budget", icon: Wallet, stage: 3 }, { href: "/sparring", key: "sparring", icon: Handshake }] },
  // No label: the Archive and Settings stand apart below a line. The deep pages wait in the Archive and stand here
  // only when the person asked for every page.
  { label: "groupSetup", links: [{ href: "/archive", key: "archive", icon: Archive, compact: true }, { href: "/documents", key: "documents", icon: FilePen, deep: true }, { href: "/files", key: "files", icon: Files, deep: true }, { href: "/books", key: "books", icon: Table2, deep: true }, { href: "/journal", key: "journal", icon: BookOpenText, deep: true }, { href: "/brain", key: "brain", icon: LibraryBig, deep: true }, { href: "/rules", key: "rules", icon: Scale, deep: true }, { href: "/skills", key: "skills", icon: GraduationCap, deep: true }, { href: "/team", key: "team", icon: Users, deep: true, stage: 3 }, { href: "/accounts", key: "accounts", icon: KeyRound, deep: true }, { href: "/settings", key: "settings", icon: Settings2 }] },
];
/** The pages the Archive stands for while they are folded into it: on one of them, the Archive is the page one is on. */
export const ARCHIVED = groups.flatMap((g) => g.links.filter((l) => l.deep).map((l) => l.href));

type NavLink = { href: string; key: string; icon: LucideIcon; label: string };

type Props = {
  labels: Record<LinkKey | GroupKey, string> & { apps: string; groupApps: string; expand: string; collapse: string; profile: string; search: string; account: string; more: string; close: string; help: string; admin: string | null; coach: string | null; findCoach: string | null; signOut: string };
  /** The ways into the person's demo company, or what can be done from inside it: back, build anew, remove.
   * A way marked `choose` opens the choice of examples instead of being sent at once, so the menu stays this short
   * however many examples there are. */
  playground: { label: string; value: string; choose?: boolean }[];
  /** The examples a sandbox can be built as, for that choice; `playing` is the one the person is in. */
  sandboxChoice: { intro: string; current: string; close: string; playing: string | null; examples: { key: string; name: string; kind: string; shows: string }[] };
  /** Inside a demo company: the word that marks it, what it means, and the way back. */
  badge: { label: string; hint: string; back: string } | null;
  /** A coach in a company taken over sees only the pages of the areas the founder agreed to (rule 41); null for everyone else. */
  only?: string[] | null;
  /** Pages left out of the sidebar for this company (Sparring until there is a coach or a sparring, rule 40). */
  hidden?: string[];
  /** The person's companies to switch between, and a new one (rule 43); null where there is no such choice. */
  companies: CompanySwitchData | null;
  /** What the screen says while one of those ways is under way, by the pressed button's value. */
  playgroundBusy: Record<string, string>;
  /** Null where it has nowhere to go (a self-hosted server), as the app below. */
  /** Where the source can be had, when this server says so. */
  source: { url: string; label: string } | null;
  feedback: FeedbackProps | null;
  /** What the quiet way to the iPhone app above Feedback says. */
  iosApp: string | null;
  openCount: number;
  openLabel: string | null;
  user: { name: string; email: string };
  workspace: string;
  initialOpen: boolean;
  /** The groups folded on this device, from the cookie. */
  initialFolded: string[];
  /** Apps switched on for this workspace; they get their own group. */
  apps: { key: string; href: string; label: string }[];
  /** Whether the person asked for every page in the sidebar (profile, kept in a cookie); else the deep ones wait in the Archive. */
  everything: boolean;
  /** The stage the company's pages are shown in (`companyStage`). */
  stage: 1 | 2 | 3;
  /** Before the last stage: one quiet line on what comes later, and where to see it now (the sandbox, or the full view of it). */
  /** Folded to one line once seen; `fresh` when its progress (`progress`, `stageProgressKey`) moved since, then the whole card until folded. */
  preview: { n: number; title: string; name: string; next: string; how: string; done: number; fresh: boolean; progress: string; hide: string; more: string; label: string; href?: string; value?: string;
    /** In the company itself: switch the weekly review on where it moves the stage, and unlock every stage at once (as in Profile). */
    review?: { label: string; saved: string } | null; unlock?: { label: string; saved: string } | null } | null;
};


/** What the bar at the foot of a phone's screen leads to; everything else is behind "More". */
const BAR = ["desk", "tasks", "projects", "kpis"] as const;

/** Narrow icon rail that expands to a labelled sidebar. The choice is kept in a cookie so the server renders it right.
 * On a phone there is no rail: a bar at the foot holds the daily pages, and "More" opens the same sidebar, labelled,
 * as a drawer over the page. */
export function Sidebar({ labels, source, feedback, iosApp, openCount, openLabel, user, workspace, initialOpen, initialFolded, apps, playground: playgroundWays, sandboxChoice, badge, companies, playgroundBusy, everything, stage, preview, only = null, hidden = [] }: Props) {
  const path = usePathname();
  const [open, setOpen] = useState(initialOpen);
  const [drawer, setDrawer] = useState(false);
  /** Groups the person folded, by key; kept in a cookie like the sidebar's width, so the server renders them folded. */
  const [folded, setFolded] = useState<string[]>(initialFolded);
  const fold = (key: string) =>
    setFolded((was) => {
      const next = was.includes(key) ? was.filter((k) => k !== key) : [...was, key];
      document.cookie = `sidebar-folded=${next.join(".")}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  const menu = useRef<HTMLDetailsElement>(null);
  const switcher = useRef<HTMLDetailsElement>(null);
  const chooser = useRef<HTMLDialogElement>(null);
  const choosing = playgroundWays.find((w) => w.choose);
  const toggle = () =>
    setOpen((was) => {
      document.cookie = `sidebar=${was ? "0" : "1"}; path=/; max-age=31536000; samesite=lax`;
      return !was;
    });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggle();
      }
    };
    const closeMenu = (e: Event) => {
      for (const m of [menu.current, switcher.current])
        if (e instanceof KeyboardEvent ? e.key === "Escape" : !m?.contains(e.target as Node)) m?.removeAttribute("open");
      if (e instanceof KeyboardEvent && e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", closeMenu);
    window.addEventListener("pointerdown", closeMenu);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", closeMenu);
      window.removeEventListener("pointerdown", closeMenu);
    };
  }, []);
  const row = "flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm transition";
  const text = open ? "truncate" : "truncate sm:sr-only";
  /** Shown where the sidebar is labelled: always in the phone's drawer, on wider screens while it is open. */
  const labelled = open ? "" : "sm:hidden";
  const close = () => setDrawer(false);
  const openSearch = () => { close(); window.dispatchEvent(new Event("open-palette")); };

  const fixed = groups
    .map((g) => ({ key: g.label as string, label: g.label === "groupSetup" ? "" : labels[g.label], links: g.links.filter((l) => (only ? only.includes(l.href) : !hidden.includes(l.href) && navShown(l, { everything, stage }))).map((l): NavLink => ({ ...l, label: labels[l.key] })) }))
    .filter((g) => g.links.length > 0);
  // The apps the founder added stand under Today, after its own pages, in every stage (`appsShown`); they are added
  // and removed under Settings › Apps.
  const appLinks = (only ? [] : apps).map((a): NavLink => ({ ...a, icon: appIcon(a.key) }));
  const nav = fixed.map((g) => (g.key === "groupWork" ? { ...g, links: [...g.links, ...appLinks] } : g));
  const bar = BAR.filter((key) => fixed.some((g) => g.links.some((l) => l.key === key)));

  const inBar = BAR.some((k) => path.startsWith(`/${k}`));
  const deskDot = openCount > 0;

  return (
    <>
    {drawer && <div aria-hidden onClick={close} className="fixed inset-0 z-40 bg-black/50 sm:hidden" />}
    <aside
      className={`shrink-0 flex-col gap-1 border-r border-line px-2 py-3 max-sm:fixed max-sm:inset-y-0 max-sm:left-0 max-sm:z-50 max-sm:h-dvh max-sm:w-72 max-sm:max-w-[85vw] max-sm:bg-bg max-sm:shadow-2xl sm:sticky sm:top-0 sm:flex sm:h-dvh sm:pb-5 sm:transition-[width] sm:duration-200 sm:ease-out ${drawer ? "flex" : "hidden"} ${open ? "sm:w-60" : "sm:w-14"}`}
    >
      <div className={`mb-3 flex h-9 items-center justify-between pl-2.5 ${open ? "" : "sm:justify-center sm:pl-0"}`}>
        <span className={`flex min-w-0 items-center gap-2.5 text-sm font-medium ${labelled}`}>
          {/* The company at the top says where one is and switches (rule 43); the account at the foot is the person's. */}
          {companies ? (
            <details ref={switcher} className="group/company relative min-w-0">
              <summary title={companies.t.switch} className="-ml-1.5 flex h-9 cursor-pointer list-none items-center gap-2.5 rounded-lg px-1.5 hover:bg-panel group-open/company:bg-panel [&::-webkit-details-marker]:hidden">
                <Mark size={20} /> <span className="truncate">{workspace}</span>
                <ChevronsUpDown size={14} className="shrink-0 text-mute" aria-hidden />
              </summary>
              <div className="absolute left-0 top-full z-20 mt-1 max-h-[70dvh] w-60 overflow-y-auto rounded-xl border border-line bg-panel p-1.5 font-normal shadow-xl">
                <CompanySwitch {...companies} />
              </div>
            </details>
          ) : <><Mark size={20} /> <span className="truncate">{workspace}</span></>}
          {badge && <span title={badge.hint} className="shrink-0 rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-on-accent">{badge.label}</span>}
        </span>
        <span className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={openSearch}
          aria-label={labels.search}
          title={`${labels.search} (⌘K)`}
          className={`cursor-pointer rounded-lg p-2 text-mute hover:bg-panel hover:text-ink ${labelled}`}
        >
          <Search size={17} />
        </button>
        <button type="button" onClick={close} aria-label={labels.close} title={labels.close} className="cursor-pointer rounded-lg p-2 text-mute hover:bg-panel hover:text-ink sm:hidden">
          <X size={17} />
        </button>
        <button
          onClick={toggle}
          title={open ? labels.collapse : labels.expand}
          aria-label={open ? labels.collapse : labels.expand}
          aria-expanded={open}
          className="group cursor-pointer rounded-lg p-2 text-mute hover:bg-panel hover:text-ink max-sm:hidden"
        >
          {open ? <PanelLeftClose size={17} /> : (
            <>
              <span className="group-hover:hidden group-focus-visible:hidden"><Mark size={20} /></span>
              <PanelLeftOpen size={17} className="hidden group-hover:block group-focus-visible:block" />
            </>
          )}
        </button>
        </span>
      </div>
      {badge && (
        <form action={playground} className={`-mt-2 mb-2 px-2.5 ${labelled}`}>
          <button name="do" value="leave" title={badge.hint} className="cursor-pointer text-xs text-accent underline-offset-4 hover:underline">← {badge.back}</button>
          <PlaygroundBusy texts={playgroundBusy} />
        </form>
      )}

      {!open && (
        <button
          type="button"
          onClick={openSearch}
          title={labels.search}
          aria-label={labels.search}
          className={`${row} mb-1 w-full cursor-pointer text-mute hover:bg-panel hover:text-ink max-sm:hidden`}
        >
          <Search size={16} className="shrink-0" />
        </button>
      )}

      <nav className="flex flex-col gap-1 overflow-y-auto">
        {nav.map((g, gi) => {
          // A group without a label cannot be folded, so a fold kept from before never hides it.
          const shut = Boolean(g.label) && folded.includes(g.key);
          return (
          <div key={g.key} className={`flex flex-col gap-1 ${gi ? "mt-3" : ""}`}>
            {g.label && (
              <button
                type="button"
                onClick={() => fold(g.key)}
                aria-expanded={!shut}
                className={`group/fold flex cursor-pointer items-center gap-1 px-2.5 pb-0.5 text-left text-[11px] uppercase tracking-wider text-mute/80 hover:text-ink ${labelled}`}
              >
                {g.label}
                <ChevronRight size={12} className={`shrink-0 transition-transform ${shut ? "" : "rotate-90 opacity-0 group-hover/fold:opacity-100 group-focus-visible/fold:opacity-100"}`} />
              </button>
            )}
            {g.label && gi > 0 && <span className={`mx-2.5 mb-1 h-px bg-line ${open ? "hidden" : "max-sm:hidden"}`} />}
            {!g.label && gi > 0 && <span className="mx-2.5 mb-1 h-px bg-line" />}
            {g.links.map(({ href, key, icon: Icon, label }) => {
              const active = key === "settings" ? SETTINGS_TABS.some((tab) => path.startsWith(tab.href)) : key === "archive" ? [href, ...ARCHIVED].some((h) => path.startsWith(h)) : key === "office" ? OFFICE_TABS.some((tab) => path.startsWith(tab.href)) : path.startsWith(href);
              const badge = key === "desk" && openCount > 0;
              /** A folded group still shows the page the person is on, so they never lose where they are; the rail shows all. */
              const hidden = shut && !active ? (open ? "hidden" : "max-sm:hidden") : "";
              return (
                <Link
                  key={href}
                  href={href}
                  title={open ? undefined : label}
                  aria-current={active ? "page" : undefined}
                  onClick={close}
                  className={`${row} relative ${hidden} ${active ? "bg-panel text-ink" : "text-mute hover:bg-panel/60 hover:text-ink"}`}
                >
                  <Icon size={17} className="shrink-0" />
                  <span className={text}>{label}</span>
                  {badge && <span className={`ml-auto rounded-full bg-accent px-1.5 text-[11px] font-medium text-on-accent ${labelled}`} aria-label={openLabel ?? undefined}>{openCount}</span>}
                  {badge && <span className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent ${open ? "hidden" : "max-sm:hidden"}`} aria-label={openLabel ?? undefined} />}
                </Link>
              );
            })}
          </div>
          );
        })}
      </nav>
      <div className="mt-auto">
      {preview && (() => {
        // One segment per stage: those reached are full, the next fills with how far the company is towards it.
        const bar = (h: string) => (
          <div className="flex flex-1 gap-1" aria-hidden>
            {[0, 1, 2].map((i) => {
              const reached = i < preview.n;
              const towards = i === preview.n;
              return (
                <span key={i} className={`${h} flex-1 overflow-hidden rounded-full bg-line`}>
                  <span className="block h-full rounded-full bg-accent" style={{ width: reached ? "100%" : towards ? `${Math.round(preview.done * 100)}%` : "0%" }} />
                </span>
              );
            })}
          </div>
        );
        const body = (
          <>
            <p className="mt-2 text-ink">{preview.next}</p>
            <p className="mt-0.5 text-mute">{preview.how}</p>
            {preview.review && (
              <ActionForm action={buildOut} success={preview.review.saved} className="mt-2">
                <input type="hidden" name="key" value="review" />
                <input type="hidden" name="how" value="click" />
                <button className="inline-flex cursor-pointer items-center gap-1 text-left text-accent hover:underline underline-offset-4">{preview.review.label} <ChevronRight size={12} /></button>
              </ActionForm>
            )}
            {preview.unlock && (
              <ActionForm action={stageUnlock} success={preview.unlock.saved} className="mt-2">
                <input type="hidden" name="on" value="1" />
                <button className="btn-primary w-full justify-center text-xs">{preview.unlock.label}</button>
              </ActionForm>
            )}
            {preview.href ? (
              <Link href={preview.href} onClick={close} className="mt-2 inline-flex items-center gap-1 text-accent hover:underline underline-offset-4">{preview.label} <ChevronRight size={12} /></Link>
            ) : (
              <form action={playground} className="mt-2">
                <button name="do" value={preview.value} className="inline-flex cursor-pointer items-center gap-1 text-left text-accent hover:underline underline-offset-4">{preview.label} <ChevronRight size={12} /></button>
                <PlaygroundBusy texts={playgroundBusy} />
              </form>
            )}
          </>
        );
        // Something moved since the founder last folded it: the whole card, until it is folded again.
        if (preview.fresh)
          return (
            <div className={`mb-2 rounded-xl border border-line bg-panel p-3 text-xs ${labelled}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-medium text-ink">{preview.name}</span>
                  <span className="ml-2 text-[11px] uppercase tracking-wider text-mute/80">{preview.title}</span>
                </div>
                <form action={async (f) => { await stageCardSeen(f); }}>
                  <input type="hidden" name="key" value={preview.progress} />
                  <button aria-label={preview.hide} title={preview.hide} className="-m-1 cursor-pointer rounded p-1 text-mute hover:bg-bg hover:text-ink"><X size={12} /></button>
                </form>
              </div>
              <div className="mt-2 flex">{bar("h-1")}</div>
              {body}
            </div>
          );
        // Otherwise one slim line; a click opens what it says above it.
        return (
          <details className={`group/stage relative mb-1 text-xs ${labelled}`}>
            <summary aria-label={preview.more} className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-1.5 py-1 text-mute hover:bg-panel/60 hover:text-ink [&::-webkit-details-marker]:hidden">
              <span className="shrink-0 text-[11px]">{preview.title}</span>
              {bar("h-0.5")}
            </summary>
            <div className="absolute bottom-full left-0 right-0 z-20 mb-1 rounded-xl border border-line bg-panel p-3 shadow-lg">
              <span className="font-medium text-ink">{preview.name}</span>
              <div className="mt-2 flex">{bar("h-1")}</div>
              {body}
            </div>
          </details>
        );
      })()}

      {iosApp && <div title={open ? undefined : iosApp}>
        <IosApp label={iosApp} className={`${row} w-full cursor-pointer text-mute hover:bg-panel/60 hover:text-ink`} textClass={text} />
      </div>}
      {feedback && <div title={open ? undefined : feedback.t.label}>
        <FeedbackButton {...feedback} className={`${row} mb-1 w-full cursor-pointer text-mute hover:bg-panel/60 hover:text-ink`} textClass={text} />
      </div>}

      <details ref={menu} className="group relative">
        <summary
          aria-label={labels.account}
          title={open ? undefined : user.email}
          className={`flex cursor-pointer list-none items-center gap-2.5 rounded-lg p-1.5 hover:bg-panel/60 group-open:bg-panel [&::-webkit-details-marker]:hidden ${open ? "" : "sm:justify-center"}`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-[11px] text-mute">
            {(user.name || user.email || "?").slice(0, 2).toUpperCase()}
          </span>
          <span className={`min-w-0 text-xs ${labelled}`}>
            <span className="block truncate text-ink">{user.name || user.email}</span>
            {user.name && <span className="block truncate text-mute">{user.email}</span>}
          </span>
        </summary>
        <div className="absolute bottom-full left-0 z-20 mb-2 w-56 rounded-xl border border-line bg-panel p-1.5 text-sm shadow-xl">
          <p className="truncate px-2.5 py-2 text-xs text-mute">{user.email || user.name}</p>
          <Link href="/profile" onClick={() => { menu.current?.removeAttribute("open"); close(); }} className={`${row} text-ink hover:bg-bg`}>
            <UserRound size={16} className="shrink-0" /> {labels.profile}
          </Link>
          <a href="/docs" target="_blank" rel="noreferrer" onClick={() => menu.current?.removeAttribute("open")} className={`${row} text-ink hover:bg-bg`}>
            <CircleHelp size={16} className="shrink-0" /> {labels.help}
          </a>
          {source && (
            <a href={source.url} target="_blank" rel="noreferrer" onClick={() => menu.current?.removeAttribute("open")} className={`${row} text-ink hover:bg-bg`}>
              <Code size={16} className="shrink-0" /> {source.label}
            </a>
          )}
          {labels.findCoach && (
            <Link href="/sparring" onClick={() => { menu.current?.removeAttribute("open"); close(); }} className={`${row} text-ink hover:bg-bg`}>
              <Handshake size={16} className="shrink-0" /> {labels.findCoach}
            </Link>
          )}
          {labels.coach && (
            <Link href="/coach" onClick={() => { menu.current?.removeAttribute("open"); close(); }} className={`${row} text-ink hover:bg-bg`}>
              <Handshake size={16} className="shrink-0" /> {labels.coach}
            </Link>
          )}
          {labels.admin && (
            <Link href="/admin" onClick={() => { menu.current?.removeAttribute("open"); close(); }} className={`${row} text-ink hover:bg-bg`}>
              <Users size={16} className="shrink-0" /> {labels.admin}
            </Link>
          )}
          {playgroundWays.length > 0 && (
            <form action={playground} className="mt-1 border-t border-line pt-1">
              {playgroundWays.map((w) => (
                <button
                  key={w.value}
                  name="do"
                  value={w.value}
                  type={w.choose ? "button" : "submit"}
                  onClick={w.choose ? () => { menu.current?.removeAttribute("open"); chooser.current?.showModal(); } : undefined}
                  className="flex min-h-9 w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm text-ink transition hover:bg-bg"
                >
                  <FlaskConical size={16} className="shrink-0" /> <span className="min-w-0">{w.label}</span>
                </button>
              ))}
              <PlaygroundBusy texts={playgroundBusy} />
            </form>
          )}
          <form action={logout} className="mt-1 border-t border-line pt-1">
            <button className={`${row} w-full cursor-pointer text-ink hover:bg-bg`}>
              <LogOut size={16} className="shrink-0" /> {labels.signOut}
            </button>
          </form>
        </div>
      </details>
      </div>
      {choosing && (
        <dialog
          ref={chooser}
          onClick={(e) => e.target === chooser.current && chooser.current?.close()}
          className="m-auto max-h-[88vh] w-[calc(100vw-2rem)] max-w-xl overflow-y-auto rounded-xl border border-line bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/50"
        >
          <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-panel px-5 py-3">
            <h2 className="text-base font-medium">{choosing.label}</h2>
            <button type="button" onClick={() => chooser.current?.close()} aria-label={sandboxChoice.close} title={sandboxChoice.close} className="cursor-pointer rounded-md p-1 text-mute hover:text-ink">
              <X size={17} />
            </button>
          </div>
          <form action={playground} className="flex flex-col gap-3 p-5 text-sm">
            <p className="text-mute">{sandboxChoice.intro}</p>
            <input type="hidden" name="do" value={choosing.value} />
            {sandboxChoice.examples.map((x) => (
              <button key={x.key} name="example" value={x.key} className="card flex cursor-pointer flex-col gap-1 text-left hover:border-mute">
                <span className="font-medium">
                  {x.name} <span className="font-normal text-mute">· {x.kind}</span>
                  {x.key === sandboxChoice.playing && <span className="ml-2 rounded-full border border-line px-1.5 text-[11px] font-normal text-mute">{sandboxChoice.current}</span>}
                </span>
                <span className="text-mute">{x.shows}</span>
              </button>
            ))}
            <PlaygroundBusy texts={playgroundBusy} />
          </form>
        </dialog>
      )}
    </aside>
    <nav aria-label={labels.more} className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] sm:hidden">
      {bar.map((key) => {
        const link = fixed.flatMap((g) => g.links).find((l) => l.key === key)!;
        const active = path.startsWith(link.href);
        const Icon = link.icon;
        return (
          <Link
            key={key}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${active ? "text-ink" : "text-mute"}`}
          >
            <Icon size={20} />
            <span className="max-w-full truncate px-1">{link.label}</span>
            {key === "desk" && deskDot && <span className="absolute left-1/2 top-2.5 ml-2 h-2 w-2 rounded-full bg-accent" aria-label={openLabel ?? undefined} />}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={() => setDrawer(true)}
        aria-expanded={drawer}
        className={`flex h-16 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] ${inBar ? "text-mute" : "text-ink"}`}
      >
        <Menu size={20} />
        <span>{labels.more}</span>
      </button>
    </nav>
    </>
  );
}
