import { selfHost } from "@/core/self-host";
import { sourceUrl } from "@/core/source-code";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { APP_STORE_ID } from "@/core/mobile-apps";
import { CommandPalette } from "@/components/CommandPalette";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Toaster } from "@/components/Toaster";
import { Mark } from "@/components/Mark";
import { ActionForm } from "@/components/ActionForm";
import { RestoreBackup } from "@/components/RestoreBackup";
import { ProDialog } from "@/components/Pro";
import { proHere } from "@/lib/pro";
import { CompanySwitch, type CompanySwitchData } from "@/components/CompanySwitch";
import { Sidebar } from "@/components/Sidebar";
import { FeedbackButton } from "@/components/Feedback";
import { IosApp } from "@/components/IosApp";
import { feedbackProps } from "@/components/MobileApps";
import { CoachWelcome } from "@/components/CoachWelcome";
import { appsShown } from "@/components/nav-shown";
import { NAV_ALL, STAGE_VIEW, stageViewOf } from "@/components/nav-all";
import { APPS } from "@/core/apps";
import { advisorSetup, founderWaiting, companiesHeld, companyMayOpen, advisorHistory, coachOf, sparringInNav, coachWelcome, advisorView, companyNameFromEmail, companyStage, STAGE, stageCard, stageProgressKey, stageReview, connectorName, cofounderPresence, listAgentTokens, playgroundExample, playgroundGet, startState } from "@/core/ops";
import { DEMO_CHOICES, SANDBOX_CHOICES } from "@/core/demo-companies";
import { DockStart, FirstDayWays } from "@/components/FirstDayWays";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { BRAND } from "@/core/brand";
import { Advisor, type AdvisorData } from "@/components/Advisor";
import { deleteAccount, logout, playground, renameWorkspace, startSimple } from "./actions";
import { isAdmin } from "@/lib/session";
import { DOC_TEXT, docPaths } from "@/docs";
import { getI18n } from "@/i18n";
import { legal } from "@/i18n/legal";
import { PlaygroundBusy } from "@/components/PlaygroundBusy";
import { requireOwn, requireWorkspace } from "@/lib/session";

/** Safari on an iPhone offers the phone app in its own thin bar; not where the app cannot sign in (rule 44). */
export const generateMetadata = (): Metadata => (selfHost() ? {} : { itunes: { appId: APP_STORE_ID } });

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, workspace, demo, playground: inPlayground, support, own, coach, held } = await requireWorkspace();
  // A further company waits for this address (rule 43): a yes or no first, then on with the day.
  if ((await requireOwn()).offered) redirect("/join/mine");
  const hasPlayground = !demo && !inPlayground && !coach && Boolean((await playgroundGet(user.id))?.mandate);
  // Inside the sandbox, which example it is, so the choice of examples can mark it.
  const playing = inPlayground ? await playgroundExample(user.id) : null;
  const { t, locale } = await getI18n();
  // The person's companies to switch between (rule 43); someone still waiting, or in someone else's company, has no such list.
  const c = t.companies;
  const companies: CompanySwitchData | null = demo || coach ? null : {
    list: [{ id: "", name: own.name }, ...(await companiesHeld(user.id)).map((x) => ({ id: x.id, name: x.name }))],
    at: inPlayground ? null : held ? workspace.id : "",
    t: { switch: c.switch, new: c.new, hint: c.hint, name: c.name, email: c.email, emailHint: c.emailHint, add: c.add, close: t.common.close },
  };
  // Feedback goes to the operator of the cloud, and the phone app signs in there alone: neither stands on a self-hosted server (rule 44).
  const ownServer = selfHost();
  const source = sourceUrl();
  const feedback = ownServer ? null : feedbackProps(t);
  const iosApp = ownServer ? null : t.mobileApp.get;
  // A new account's first day: it begins with the founder's AI; nothing else is in the way yet.
  if (startState(workspace) === "new") {
    const f = t.firstDay;
    const x = t.connect;
    const connector = connectorName(workspace.name);
    // Whether the founder's AI is connected: an access approved on the consent page counts at once (an app like Grok
    // calls only once it is used in a chat), a key handed to an agent only once the agent has come with it.
    const agents = await listAgentTokens(workspace.id);
    const sandbox = hasPlayground ? await playgroundExample(user.id) : null;
    // How far the AI has come: approved or used (connected), the briefing fetched, a call within the last minutes.
    const presence = await cofounderPresence(workspace.id);
    // A company a coach prepared may still have no plan when its founder takes it over: the card greets them here too.
    const welcome = coach || demo ? null : await coachWelcome(workspace.id);
    const live = {
      connected: agents.some((a) => a.lastUsedAt || a.clientId),
      briefed: agents.some((a) => a.visits.length > 0),
      working: presence.activity === "working",
    };
    const dock = (
      // Starting with the founder's AI: one question, which AI; the one-sentence start, connected on the desk.
      <DockStart
        t={f.dock}
        name={connector === BRAND ? { t: { nameAsk: x.guide.nameAsk, nameHint: x.guide.nameHint, nameGuessed: x.guide.nameGuessed, namePlaceholder: x.guide.namePlaceholder, namePreview: x.guide.namePreview, nameNext: x.guide.nameNext, nameSkip: x.guide.nameSkip }, brand: BRAND, suggested: companyNameFromEmail(user.email), rename: renameWorkspace } : undefined}
        alongside={startSimple}
      />
    );
    const examples = (
      <form action={playground} className="flex flex-col gap-3 text-sm">
        <input type="hidden" name="do" value="enter" />
        {sandbox && (
          <button name="example" value={sandbox} className="btn-primary self-start">{f.exampleBack(DEMO_CHOICES[sandbox].name[locale])}</button>
        )}
        {SANDBOX_CHOICES.map((key) => (
          <button key={key} name="example" value={key} title={t.playground.busy} className="card flex cursor-pointer items-start justify-between gap-4 text-left hover:border-mute">
            <span>
              <span className="block font-medium">{DEMO_CHOICES[key].name[locale]} <span className="font-normal text-mute">· {DEMO_CHOICES[key].kind[locale]}</span></span>
              <span className="mt-1 block text-mute">{DEMO_CHOICES[key].shows[locale]}</span>
            </span>
            <span className="shrink-0 text-mute">{f.exampleOpen} →</span>
          </button>
        ))}
        <PlaygroundBusy texts={t.playground.working} />
      </form>
    );
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-xl flex-1 flex-col justify-center px-6 py-16">
        <div className="mb-8 flex flex-col items-center gap-4 text-center">
          <Mark size={44} />
          <h1 className="text-2xl font-medium">{f.hello}</h1>
          <p className="text-sm text-mute">{f.lead}</p>
        </div>
        {live.working && <div aria-hidden className="working-bar" />}
        {welcome && <div className="mb-6"><CoachWelcome w={welcome} t={t} locale={locale} timezone={workspace.timezone} /></div>}
        <FirstDayWays t={{ ways: f.ways, otherWay: f.otherWay }} ways={{ dock, examples: demo ? null : examples }} minor={["examples"]} initial="dock" />
        {/* A quiet link under the way out, centred like it; opened, its form stands in a card of its own. */}
        {/* A backup goes into an account of its own, never into a further company, which can be deleted here instead: it has no settings yet. */}
        {!held && <details className="mt-3 text-sm">
          <summary className="cursor-pointer list-none text-center text-mute underline underline-offset-4 hover:text-ink [&::-webkit-details-marker]:hidden">{t.settings.restore}</summary>
          <div className="card mt-3 w-full text-left">
            <p className="mb-3 text-mute">{t.settings.restoreHint}</p>
            <RestoreBackup next="/desk" t={{ button: t.settings.restoreButton, busy: t.settings.restoreBusy, done: t.settings.restoreDone, failed: t.settings.restoreFailed, password: t.settings.restorePassword, locked: t.settings.restoreLocked }} />
          </div>
        </details>}
        {held && !held.claimed && <details className="mt-3 text-sm">
          <summary className="cursor-pointer list-none text-center text-mute underline underline-offset-4 hover:text-ink [&::-webkit-details-marker]:hidden">{t.settings.delete}</summary>
          <ActionForm action={deleteAccount} className="card mt-3 flex flex-col gap-2 text-left">
            <label className="flex flex-col gap-1">{t.settings.deleteConfirm(workspace.name)}<input name="confirm" required autoComplete="off" className="field" /></label>
            <button className="btn self-start border-danger text-danger">{t.settings.deleteButton}</button>
          </ActionForm>
        </details>}
        {companies && companies.list.length > 1 && <div className="card mt-6 p-1.5"><CompanySwitch {...companies} /></div>}
        {/* The first day has no sidebar: the way out, and whose account this is, stand at its foot. */}
        <form action={logout} className="mt-10 flex flex-wrap items-center justify-center gap-x-2 text-xs text-mute">
          <span>{t.settings.signedInAs} {user.email ?? user.name}</span>
          <span aria-hidden>·</span>
          <button className="cursor-pointer underline underline-offset-4 hover:text-ink">{t.common.signOut}</button>
        </form>
        {/* The first day has no profile to reach: the account's language is chosen here, and the choice is stored. */}
        <LanguageSwitch current={locale} className="mt-3 justify-center text-mute" />
        <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2">
          {iosApp && <IosApp label={iosApp} className="flex cursor-pointer items-center gap-1.5 text-xs text-mute underline underline-offset-4 hover:text-ink" />}
          {feedback && <FeedbackButton {...feedback} className="flex cursor-pointer items-center gap-1.5 text-xs text-mute underline underline-offset-4 hover:text-ink" />}
        </div>
        <Toaster />
      </main>
    );
  }
  const d = Object.fromEntries(Object.entries(DOC_TEXT).map(([k, v]) => [k, v[locale]])) as Record<keyof typeof DOC_TEXT, string>;
  // Counted as the desk counts it: questions, handovers only the founder carries, and tasks that wait on them.
  const open = (await founderWaiting(workspace.id)).count;
  // The bar along the top belongs to the move: while the AI takes the company over.
  const working = !demo && startState(workspace) === "alongside" && (await cofounderPresence(workspace.id)).activity === "working";
  const jar = await cookies();
  // The stage the pages are shown in; a sandbox may be looked at in another one for a demo (`/demo?stage=`).
  const level = await companyStage(workspace.id, { view: inPlayground || demo ? stageViewOf(jar.get(STAGE_VIEW)?.value) : null });
  const sp = t.nav.stagePreview;
  // The stage card under the sidebar: where the company stands, what comes next and how far it is there.
  const way = inPlayground ? { label: sp.full, href: "/demo?stage=3" } : demo ? null : { label: sp.see, value: hasPlayground ? "enter" : `enter:${SANDBOX_CHOICES[0]}` };
  // In the company itself the card folds to one line once seen and opens by itself only when its progress moved;
  // the founder may hide it altogether (Profile). A sandbox and the demo always show the line.
  const ownCard = !inPlayground && !demo && level.shown < 3 && way ? await stageCard(workspace.id) : null;
  const progress = stageProgressKey(level);
  // In the company itself the card says what the founder can do now: switch the weekly review on where that moves the
  // stage, and unlock everything at once (the same switch as in Profile); the sandbox stays the way to look first.
  const review = ownCard && !ownCard.hidden && level.setUp ? await stageReview(workspace.id) : null;
  const day = (d: Date) => d.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short", timeZone: workspace.timezone });
  const preview = level.shown === 3 || !way || ownCard?.hidden ? null : {
    n: level.shown,
    title: sp.title(level.shown, STAGE.total),
    name: level.shown === 1 ? sp.name1 : sp.name2,
    next: level.shown === 1 ? sp.next1 : sp.next2,
    how: level.shown === 2 ? (review && !review.on ? sp.howReviewOff : review?.next ? sp.howReviewNext(day(review.next)) : sp.howReview) : level.setUp ? sp.howDays(level.days, STAGE.routineDays) : sp.howOpen,
    review: review && !review.on ? { label: level.shown === 1 ? sp.reviewOn1 : sp.reviewOn2, saved: sp.reviewSaved } : null,
    unlock: ownCard ? { label: sp.unlock, saved: sp.unlocked } : null,
    done: level.shown === 1 && level.setUp ? Math.min(1, level.days / STAGE.routineDays) : 0,
    fresh: ownCard !== null && ownCard.seen !== progress,
    progress,
    hide: sp.hide,
    more: sp.more,
    ...way,
    ...(ownCard ? { label: sp.seeFirst } : {}),
  };
  // The advisor's panel is loaded only while it is open, so a page costs nothing for it otherwise.
  const advisorOpen = jar.get("advisor")?.value === "1";
  const a = t.advisor;
  let advisor: AdvisorData | null = null;
  if (advisorOpen) {
    const [v, past] = await Promise.all([advisorView(workspace.id), advisorHistory(workspace.id)]);
    advisor = {
      available: v.available,
      blocked: !v.available ? a.off : v.usage.used >= v.usage.limit ? a.resting : null,
      chatId: v.chatId,
      code: v.code,
      history: past.map((h) => ({ id: h.id, title: h.title, coach: h.coach, when: h.updatedAt.toLocaleString(locale === "de" ? "de-DE" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }) })),
      coach: v.mode !== null,
      coachTitle: v.mode ? a.coachTitles[v.mode] : a.coachTitle,
      entries: v.entries,
      usage: a.usage(Math.min(100, Math.round((v.usage.used / Math.max(v.usage.limit, 0.0001)) * 100))),
      check: v.usage.checks.used < v.usage.checks.limit ? a.check(v.usage.checks.limit - v.usage.checks.used, v.usage.checks.limit) : null,
      findings: v.findings.map((f) => ({ text: a.findings[f.key](f.n), href: f.href })),
    };
  }

  // Sparring stands in the sidebar once there is a coach or a sparring; until then "Find a coach" waits in the account menu.
  const sparringNav = await sparringInNav(workspace.id);
  // Someone who can take Pro has its window on every page; "New company" then says before the form that it comes with Pro.
  const offer = await proHere();
  const asks = companies && offer && !(await companyMayOpen(user)) ? { ...companies, pro: true } : companies;
  return (
    <div className="flex min-h-screen flex-1" data-demo={demo ? (coach ? t.coach.readOnly : t.admin.view.readOnly) : undefined}>
      <Sidebar
        feedback={feedback}
        source={source ? { url: source, label: t.common.source } : null}
        iosApp={iosApp}
        labels={{ desk: t.nav.desk, office: t.nav.office, mail: t.nav.mail, tasks: t.nav.tasks, journal: t.nav.journal, kpis: t.nav.kpis, budget: t.nav.budget, brain: t.nav.brain, rules: t.nav.rules, journey: t.nav.journey, apps: t.nav.apps, groupApps: t.nav.groupApps, expand: t.nav.expand, collapse: t.nav.collapse, settings: t.nav.settings, profile: t.nav.profile, schedule: t.nav.schedule, projects: t.nav.projects, sparring: t.nav.sparring, documents: t.nav.documents, files: t.nav.files, books: t.nav.books, contacts: t.nav.contacts, skills: t.nav.skills, team: t.nav.team, accounts: t.nav.accounts, groupWork: t.nav.groupWork, groupGoals: t.nav.groupGoals, plan: t.nav.plan, archive: t.nav.archive, groupSetup: t.nav.groupSetup, search: t.nav.search, account: t.nav.account, more: t.nav.more, close: t.common.close, help: d.title, admin: isAdmin(user) ? t.admin.title : null, coach: (await coachOf(user)) ? t.coach.menu : null, findCoach: sparringNav.coach || demo || coach || inPlayground || support ? null : t.coach.find, signOut: t.common.signOut }}
        playground={
          demo || coach
            ? []
            : inPlayground
              ? [{ label: t.playground.back, value: "leave" }, { label: t.playground.reset, value: "reset", choose: true }, { label: t.playground.remove, value: "remove" }]
              : hasPlayground
                ? [{ label: t.playground.open, value: "enter" }]
                : [{ label: t.playground.create, value: "enter", choose: true }]
        }
        sandboxChoice={{
          intro: inPlayground ? t.playground.choose.reset : t.playground.choose.create,
          current: t.playground.choose.current,
          close: t.playground.choose.close,
          playing,
          examples: SANDBOX_CHOICES.map((k) => ({ key: k, name: DEMO_CHOICES[k].name[locale], kind: DEMO_CHOICES[k].kind[locale], shows: DEMO_CHOICES[k].shows[locale] })),
        }}
        companies={asks}
        playgroundBusy={t.playground.working}
        only={coach?.pages ?? null}
        hidden={sparringNav.shown ? [] : ["/sparring"]}
        badge={coach ? { label: t.coach.badge, hint: coach.claimed ? t.coach.bandActive(workspace.name) : t.coach.band(workspace.name), back: t.coach.back } : inPlayground ? { label: t.playground.badge, hint: t.playground.band(workspace.name), back: t.playground.back } : support ? { label: t.admin.view.badge, hint: t.admin.view.band(workspace.name), back: t.admin.view.back } : null}
        openCount={open}
        openLabel={open > 0 ? t.nav.open(open) : null}
        user={{ name: user.name ?? "", email: user.email ?? "" }}
        workspace={workspace.name}
        apps={appsShown(APPS, workspace.apps).map((a) => ({ key: a.key, href: a.href, label: t.apps.items[a.key].short }))}
        initialOpen={jar.get("sidebar")?.value === "1"}
        initialFolded={(jar.get("sidebar-folded")?.value ?? "").split(".").filter(Boolean)}
        everything={jar.get(NAV_ALL)?.value === "1"}
        stage={level.shown}
        preview={preview}
      />
      {/* A demo company is told apart by colour, not by a notice that takes the top of every page. */}
      {(inPlayground || support || coach) && <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-30 h-1 bg-accent" />}
      {/* While the AI takes the company over and is at it (a call within the last minutes), a bar runs along the top of every page. */}
      {working && <div aria-hidden className={`working-bar ${inPlayground ? "top-1" : ""}`} />}
      {/* On a phone the navigation is a bar at the foot of the screen; the page ends above it. */}
      <main className="min-w-0 flex-1 max-sm:pb-[calc(4rem+env(safe-area-inset-bottom))]">
        {children}
      </main>
      {/* Without a model of its own a self-hosted server has no advisor to show. */}
      {(!ownServer || advisorSetup()) && <Advisor
        pages={docPaths()}
        initialOpen={advisorOpen}
        data={advisor}
        t={{ open: a.open, title: a.title, lead: a.lead, close: a.close, fresh: a.fresh, placeholder: a.placeholder, send: a.send, thinking: a.thinking, checkLabel: a.checkLabel, checkPrompt: a.checkPrompt, empty: a.empty, counted: a.counted, nothing: a.nothing, proposal: a.proposal, run: a.run, decline: a.decline, ran: a.ran, failed: a.failed, notRun: a.notRun, looked: a.looked, areas: a.areas, coachTitle: a.coachTitle, coachStart: a.coachStart, coachPlaceholder: a.coachPlaceholder, report: a.report, reportNote: a.reportNote, reportSend: a.reportSend, reportCancel: a.reportCancel, reported: a.reported, code: a.code, history: a.history, historyEmpty: a.historyEmpty, historyCoach: a.historyCoach, historyCurrent: a.historyCurrent, argNames: a.argNames, guide: a.guide, guideBack: a.guideBack, suggestions: a.suggestions, suggestTab: a.suggestTab, docs: d, voice: t.voice }}
      />}
      {offer && <ProDialog pay={offer.pay} requested={offer.requestedAt ? t.pro.requested(day(offer.requestedAt)) : null} trial={Boolean(offer.trialUntil)} t={{ price: t.pro.price, priceNote: t.pro.priceNote, consent: legal(locale).consent.pro, activate: offer.pay ? legal(locale).consent.proButton : offer.trialUntil ? t.pro.keep : t.pro.activate, close: t.pro.close, now: t.pro.now, then: t.pro.then, gets: t.pro.gets, getsTitle: t.pro.getsTitle, how: offer.pay ? t.pro.howPay : t.pro.how, lost: t.pro.lost, sentTitle: t.pro.sentTitle, sent: t.pro.sent, reasons: t.pro.reasons }} />}
      <Toaster />
      <LiveRefresh />
      <CommandPalette
        t={t.palette}
        pages={(["desk", "mail", "plan", "archive", "schedule", "projects", "sparring", "files", "books", "skills", "team", "accounts", "journal", "kpis", "budget", "brain", "contracts", "connect", "channels", "sources", "apps", "rules", "journey", "settings", "profile"] as const).map((k) => ({ href: `/${k}`, label: t.nav[k] })).concat(APPS.filter((a) => workspace.apps.includes(a.key)).map((a) => ({ href: a.href, label: t.apps.items[a.key].name })), [{ href: "/docs", label: d.title }])}
        themes={(["system", "light", "dark"] as const).map((k) => ({ value: k, label: t.settings.theme[k] }))}
      />
    </div>
  );
}
