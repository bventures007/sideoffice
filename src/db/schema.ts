import {
  bigint,
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import type { FormField } from "@/core/forms";
import type { Locale } from "@/i18n/locales";
import type { Recurrence } from "@/core/schedule";
import type { Story } from "@/core/story";
import type { FunnelEvent } from "@/core/ops/product";
import type { PasswordManager } from "@/core/password-managers";
import type { Trigger } from "@/core/triggers";
import type { AnyCheck, RuleValue } from "@/core/rule-templates";
import type { Expr, MappingDraft, Match } from "@/core/mapping";
import type { ContractIdentity, Ref, RefPaths } from "@/core/refs";
import type { CalendarSource } from "@/core/calendar";
import type { AccessScope } from "@/core/access-scope";
import type { ToolProfile } from "@/core/tool-profile";

const id = () => uuid("id").primaryKey().defaultRandom();
const ws = () => uuid("workspace_id").notNull();
const now = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: text("id").primaryKey(), // Firebase uid, or `LOGIN.owner` on a self-hosted server
  email: text("email"),
  name: text("name"),
  createdAt: now("created_at"),
  /** When this person last opened a page while signed in, to a few minutes. For the operator's overview only. */
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  /** When this person last agreed to the terms and the data processing agreement, and to which version (`core/terms.ts`). */
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  termsVersion: text("terms_version"),
});

/**
 * The built-in sign-in of a self-hosted server (rule 44, `ops/logins.ts`): an address and a hashed password. Empty in the
 * cloud, where the sign-in provider holds both. Belongs to no workspace, as `users` does, and is in no backup of a company.
 */
export const logins = pgTable("logins", {
  userId: text("user_id").primaryKey(),
  email: text("email").notNull().unique(),
  /** Null until the person invited sets it, and again once the owner closes the account. */
  passwordHash: text("password_hash"),
  /** The link to set a password with, as a hash: it counts once, and until then. */
  inviteHash: text("invite_hash").unique(),
  inviteUntil: timestamp("invite_until", { withTimezone: true }),
  /** Tries since the last right one, and when the last was: what the brake goes by. */
  failures: integer("failures").notNull().default(0),
  lastTryAt: timestamp("last_try_at", { withTimezone: true }),
  /** When the password was last set; a session from before no longer counts. */
  changedAt: now("changed_at"),
});

/** Phones signed in to a self-hosted server (rule 44): what they show instead of a cookie, kept as a hash. */
export const loginTokens = pgTable(
  "login_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id").notNull(),
    createdAt: now("created_at"),
    lastSeenAt: now("last_seen_at"),
  },
  (t) => [index("login_tokens_user").on(t.userId)],
);

export const workspaces = pgTable("workspaces", {
  id: id(),
  ownerId: text("owner_id").notNull().unique(), // one workspace per human for now
  name: text("name").notNull(),
  /** The human founder's expectation of the co-founder. */
  mandate: text("mandate"),
  /** Language of journal entries and of the agent. */
  locale: text("locale").$type<Locale>().notNull().default("en"),
  /** Local part of the workspace's inbound email address. Created on first use. */
  inboxSlug: text("inbox_slug").unique(),
  /** The collection this company's co-founder works from (src/core/packs.ts). Chosen on the first day, then fixed. */
  pack: text("pack").$type<"commerce" | "growth">().notNull().default("commerce"),
  /** The business model: who it sells to and who ships. Chooses the suggested skills, KPIs and expectation. */
  sells: text("sells").$type<"d2c" | "marketplace" | "b2b" | "mixed">(),
  ships: text("ships").$type<"own" | "3pl" | "dropship">(),
  /** Time zone in which the timetable is evaluated. */
  timezone: text("timezone").notNull().default("Europe/Berlin"),
  /** Apps switched on for this workspace (keys from `src/core/apps.ts`). */
  apps: jsonb("apps").$type<string[]>().notNull().default([]),
  /** The package this account is on (`src/core/plans.ts`; `solo` is an old key that `planOf` reads as Pro). Set by the server, never taken from a backup. */
  plan: text("plan").$type<"start" | "solo" | "pro">().notNull().default("start"),
  /** "waiting": left from the waiting list of before (nothing sets it any more); let in when the person comes back (`ensureWorkspace`). */
  access: text("access").$type<"waiting" | "active">().notNull().default("active"),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  /** Set while the operator has paused this account: its owner sees a notice instead of the app and its agents are refused. */
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  /** Until when the owner lets the operator's support read this company (`supportAccessSet`); null or past: not at all. */
  supportUntil: timestamp("support_until", { withTimezone: true }),
  /** The story page the owner signed up from (`src/core/story.ts`); null when they came another way. */
  story: text("story").$type<Story>(),
  /** Until when the account may try the trial package; after that its own `plan` holds again. */
  trialUntil: timestamp("trial_until", { withTimezone: true }),
  /** When the owner asked for Pro (`planRequest`); null once the operator answered (`planSet`), or never. */
  proRequestedAt: timestamp("pro_requested_at", { withTimezone: true }),
  /**
   * The AI the co-founder thinks with now (an access in `agent_tokens`), chosen by the human (`cofounderSwitch`).
   * The others stay connected and stand by. Null: every access of the co-founder is it, as before.
   */
  primaryAccessId: uuid("primary_access_id"),
  primarySince: timestamp("primary_since", { withTimezone: true }),
  /** No longer read or written: what an agent works for is read off its skills and projects (`agentKpisBrief`). */
  cofounderKpis: jsonb("cofounder_kpis").$type<string[]>().notNull().default([]),
  /** Since when the co-founder runs alongside the founder's AI and only takes over and mirrors (`shadowStart`); null once the human ended it, or never. */
  shadowSince: timestamp("shadow_since", { withTimezone: true }),
  /**
   * Begun with the one-sentence start (`simpleStartBegin`): its first takeover has the
   * three steps of `SIMPLE_STEPS`, and once it ends there are no settling-in steps, only the desk's build-outs.
   */
  simpleStart: timestamp("simple_start", { withTimezone: true }),
  /** Where the company keeps its sign-ins (`src/core/password-managers.ts`): which manager and the vault. Never a password. */
  passwordManager: jsonb("password_manager").$type<PasswordManager>(),
  /** What must never be written into the office (exact texts and addresses), sealed with secretbox; checked before every agent's writing tool. */
  blocklist: text("blocklist"),
  /** The person who opened this further company from their own account and switches to it (rule 43); null for an ordinary one. */
  heldBy: text("held_by"),
  /** Someone with an account of their own already who took this further company over: theirs beside it (rule 43); else null. */
  takenBy: text("taken_by"),
  /** The address that may sign in to this further company, until someone did (`companyTakeOver`). Several may wait for one. */
  signInEmail: text("sign_in_email"),
  /** Whether the advisor thinks ahead about what the office's check finds (`core/ops/ahead.ts`): "suggest" prepares a fix the human runs with a click. */
  advisorAhead: text("advisor_ahead").$type<"off" | "suggest" | "auto">().notNull().default("off"),
  /** Whether people the company writes with become contacts by themselves (`contactsFromMailRun`), are only suggested, or neither (rule 35). */
  contactsMail: text("contacts_mail").$type<"auto" | "suggest" | "off">().notNull().default("auto"),
  /** From when they do in a company that was there before this existed, told on the desk; null: at once, or answered. */
  contactsMailFrom: timestamp("contacts_mail_from", { withTimezone: true }),
  createdAt: now("created_at"),
}, (t) => [index("workspaces_held").on(t.heldBy), index("workspaces_taken").on(t.takenBy), index("workspaces_sign_in").on(t.signInEmail)]);

/** What someone on the waiting list of before said about their business; only read now, on `/admin`. One row per account; the account's, not the company's. */
export const waitlist = pgTable("waitlist", {
  workspaceId: uuid("workspace_id").primaryKey(),
  plan: text("plan").$type<"start" | "solo" | "pro">().notNull(),
  systems: text("systems").notNull().default(""),
  /** Orders a month, as the person estimates them. */
  orders: integer("orders"),
  note: text("note").notNull().default(""),
  answeredAt: timestamp("answered_at", { withTimezone: true }).notNull(),
});

/**
 * The credit account. A use is a negative amount, drawn from the month's allowance ("monthly", which lapses
 * with the month it names) or from bought credits ("bought", which do not lapse). A purchase or a grant is a
 * positive amount in "bought". Never part of a backup: a file must not be able to create credits.
 */
export const creditEntries = pgTable(
  "credit_entries",
  {
    id: id(),
    workspaceId: ws(),
    at: now("at"),
    amount: integer("amount").notNull(),
    pool: text("pool").$type<"monthly" | "bought">().notNull(),
    /** YYYY-MM, in UTC. */
    month: text("month").notNull(),
    /** What it was for: whatsapp, …; or where it came from: pack, grant. */
    what: text("what").notNull(),
  },
  (t) => [index("credit_entries_ws_pool_month").on(t.workspaceId, t.pool, t.month)],
);

/**
 * What an account pays for Pro, as the payment provider last said it (`src/core/ops/billing.ts`, rule 26). One row per
 * account that ever opened the payment page. Never a card, a name or an address: those stay with the provider. The
 * account's, not the company's, so never part of a backup.
 */
export const subscriptions = pgTable("subscriptions", {
  workspaceId: uuid("workspace_id").primaryKey(),
  /** The provider's keys for the customer, the last payment page and the subscription. */
  customerId: text("customer_id").notNull().unique(),
  sessionId: text("session_id"),
  subscriptionId: text("subscription_id"),
  /** The provider's word for how it stands: active, past_due, canceled, … Null until something was paid. */
  status: text("status"),
  paidUntil: timestamp("paid_until", { withTimezone: true }),
  /** When it ends, once the person ended it; null while it goes on. */
  endsAt: timestamp("ends_at", { withTimezone: true }),
  /** Whether this subscription switched Pro on, and so switches it off at its end. Pro given by hand is not touched. */
  gavePro: boolean("gave_pro").notNull().default(false),
  /** When the provider was asked for what stands here; an older answer never overwrites a newer one. */
  syncedAt: timestamp("synced_at", { withTimezone: true }),
});

/**
 * How accounts come along, for the operator (`ops.productEvent`, rule 27): each step once per company, the first time.
 * Never any company data. Like the waiting list it is the account's, not the company's: in no backup, gone with it.
 */
export const productEvents = pgTable(
  "product_events",
  {
    id: id(),
    workspaceId: ws(),
    /** The person whose account the company goes by. */
    userId: text("user_id").notNull(),
    eventName: text("event_name").notNull(),
    metadata: jsonb("metadata").$type<Record<string, string | boolean | null>>().notNull().default({}),
    createdAt: now("created_at"),
  },
  (t) => [uniqueIndex("product_events_ws_event").on(t.workspaceId, t.eventName)],
);

/**
 * What happens on the way from a visit to a paying account, for the operator's figures (`ops.funnelEvent`, rule 27). Only
 * ever added to. Neither a name, an address nor an IP address stands in it. It outlives the account without pointing to
 * it: `workspaceId` is emptied with the workspace, `userId` with the person's account. In no backup.
 */
export const funnelEvents = pgTable(
  "funnel_events",
  {
    id: id(),
    eventType: text("event_type").$type<FunnelEvent>().notNull(),
    workspaceId: uuid("workspace_id"),
    /** The person whose account the company goes by, by the sign-in's identifier. */
    userId: text("user_id"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    /** The host name alone, never an address. */
    referrerHost: text("referrer_host"),
    /** The public page the visit began on, without language and query. */
    landingPath: text("landing_path"),
    locale: text("locale"),
    createdAt: now("created_at"),
  },
  (t) => [
    index("funnel_events_type_at").on(t.eventType, t.createdAt),
    index("funnel_events_ws").on(t.workspaceId),
    index("funnel_events_user").on(t.userId),
    // A person signs up once, also when their company makes way for another; a company's first AI connects once.
    uniqueIndex("funnel_events_once_user").on(t.userId, t.eventType).where(sql`event_type in ('signup_completed', 'waitlist_joined', 'trial_started')`),
    uniqueIndex("funnel_events_once_ws").on(t.workspaceId, t.eventType).where(sql`event_type = 'mcp_connected'`),
  ],
);

/** What people tell the operator from inside the app (`ops.feedbackSend`). In no backup, gone with the account. */
export const productFeedback = pgTable(
  "product_feedback",
  {
    id: id(),
    workspaceId: ws(),
    userId: text("user_id").notNull(),
    email: text("email"),
    category: text("category").$type<"bug" | "feature" | "question">(),
    text: text("text").notNull(),
    /** The page the person was on. */
    url: text("url"),
    createdAt: now("created_at"),
  },
  (t) => [index("product_feedback_at").on(t.createdAt), index("product_feedback_user_at").on(t.userId, t.createdAt), index("product_feedback_ws").on(t.workspaceId)],
);

/** A bot, agent or role the founder already has, which becomes a member of the team under its own name on the first day. */
export type OwnMember = { name: string; does: string; covers: string[] };

export const agentTokens = pgTable("agent_tokens", {
  id: id(),
  workspaceId: ws(),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  /** "read" tokens can look at everything but change nothing. */
  access: text("access").$type<"read" | "write">().notNull().default("write"),
  createdAt: now("created_at"),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  /** The tool this access called last, beside `lastUsedAt`, so the desk can say what the co-founder is at. */
  lastTool: text("last_tool"),
  /** When this access last fetched its briefing, newest last and only the last few: the rhythm it comes in. */
  visits: jsonb("visits").$type<string[]>().notNull().default([]),
  /** Set when the access was approved through OAuth: the application that asked for it. Its tokens are in `oauth_tokens`. */
  clientId: text("client_id"),
  clientName: text("client_name"),
  /** Set when the human approved this access for one team member (its own address): the role it acts as. */
  roleKey: text("role_key"),
  /** What this access may see, set by the human alone (`src/core/access-scope.ts`); null = everything its `access` allows. A scoped access only reads. */
  scope: jsonb("scope").$type<AccessScope>(),
  /** Which tools it is offered (`src/core/tool-profile.ts`): null = all, else the core profile and the groups it opened with `tools_more`. */
  tools: jsonb("tools").$type<ToolProfile>(),
  /**
   * The recurring task that wakes the AI behind this access, as the AI reported it (`timetable_wake`): how often,
   * where and under what name. The platform cannot see it; it compares it with the visits it does see.
   */
  wakeEveryMinutes: integer("wake_every_minutes"),
  wakeWhere: text("wake_where"),
  wakeName: text("wake_name"),
  wakeReportedAt: timestamp("wake_reported_at", { withTimezone: true }),
  /**
   * Where the platform nudges the AI behind this access when the human writes to it or answers it (`core/nudge.ts`),
   * set by the human alone: a public https address (a routine's webhook) and, sealed with `secretbox`, its secret.
   */
  nudgeUrl: text("nudge_url"),
  nudgeSecret: text("nudge_secret"),
  nudgedAt: timestamp("nudged_at", { withTimezone: true }),
  /**
   * When the AI behind this access last asked what waits for it (`briefing` or `desk_wake_check`), the time it asked
   * before that, and the first such look after the last nudge: how the platform tells whether a nudge reaches it
   * (`nudgeReach`). Notes on the access like `lastUsedAt`, not changes anyone made.
   */
  lookedAt: timestamp("looked_at", { withTimezone: true }),
  lookedBefore: timestamp("looked_before", { withTimezone: true }),
  nudgeAnsweredAt: timestamp("nudge_answered_at", { withTimezone: true }),
  /** The secret an AI handed over with its proposed nudge address, sealed, until the founder answers. Never on the desk item. */
  nudgeOffer: text("nudge_offer"),
  /** The bot the nudge address wakes, as it is called in the AI's own app (a Grok bot, a Claude project), so the desk names it. */
  nudgeBot: text("nudge_bot"),
  /** Set when the access came from an invitation the founder made (`invitations`): whose yes it was. */
  invitationId: uuid("invitation_id"),
});

/**
 * The founder lets someone else's AI in ahead of time: a person by their email address and what their access may see.
 * The invited person connects at the invitation's own address (`/api/mcp/i/<code>`), signs in with that address, and
 * their yes makes the access with this scope. The code only names the invitation; without the sign-in it opens nothing.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    workspaceId: ws(),
    code: text("code").notNull().unique(),
    email: text("email").notNull(),
    /** What the access will be called under Connections and in the journal. */
    name: text("name").notNull(),
    scope: jsonb("scope").$type<AccessScope>().notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    /** The access the last yes made; a new yes replaces it. */
    accessId: uuid("access_id"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("invitations_workspace_idx").on(t.workspaceId)],
);

/**
 * An application that introduced itself for OAuth (dynamic client registration). It belongs to no workspace:
 * it exists before anyone has consented to anything, and one registration serves every person using that
 * application. What it may do is decided per workspace, on the consent page.
 */
export const oauthClients = pgTable("oauth_clients", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  createdAt: now("created_at"),
});

/**
 * The people the operator lets read companies opened to support (rule 27), by the address they sign in with. The
 * operators themselves (`ADMIN_EMAILS`) need no row. Belongs to no workspace; the row says who added them.
 */
export const supportPeople = pgTable("support_people", {
  email: text("email").primaryKey(),
  name: text("name").notNull(),
  addedBy: text("added_by").notNull(),
  addedAt: now("added_at"),
});

/**
 * The people the operator lets prepare companies for others and spar with them as their coach (rule 41), by the address
 * they sign in with (vouched for by the sign-in provider). Belongs to no workspace; the row says who added them.
 */
export const coaches = pgTable("coaches", {
  email: text("email").primaryKey(),
  name: text("name").notNull(),
  addedBy: text("added_by").notNull(),
  addedAt: now("added_at"),
});

/**
 * Settings of the operator for the whole server, by key (rule 41: `coach_contact`, where a founder without a coach gets
 * one). Belongs to no workspace; the row says who set it last.
 */
export const operatorSettings = pgTable("operator_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedBy: text("updated_by").notNull(),
  updatedAt: now("updated_at"),
});

/**
 * A coach's seat in one company. While `preparing`, the company belongs to nobody yet (its owner is `pending-<id>`):
 * the coach sets it up and sends the invitation's link to the person it is for. Taken over, it is `active`: the company
 * is that person's, and the coach keeps the areas they agreed to (`areas`), reading them and writing in sparring. The
 * founder changes or ends it. The link's code is kept hashed to find it and sealed to show it again, never journalled.
 */
export const coachSeats = pgTable(
  "coach_seats",
  {
    id: id(),
    workspaceId: ws(),
    coachUserId: text("coach_user_id").notNull(),
    coachEmail: text("coach_email").notNull(),
    coachName: text("coach_name").notNull(),
    status: text("status").$type<"preparing" | "active" | "ended">().notNull().default("preparing"),
    /** The address of the person the company is prepared for: only they can take it over. */
    inviteEmail: text("invite_email").notNull(),
    codeHash: text("code_hash").notNull().unique(),
    codeSealed: text("code_sealed").notNull(),
    areas: jsonb("areas").$type<string[]>().notNull().default([]),
    /** The invitation made on taking over, through which the coach's own AI connects (rule 24). */
    invitationId: uuid("invitation_id"),
    /** The founder invited this coach into a company of their own (`coachSeatInvite`), rather than the coach preparing it. */
    invitedByFounder: boolean("invited_by_founder").notNull().default(false),
    createdAt: now("created_at"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("coach_seats_coach").on(t.coachUserId), index("coach_seats_ws").on(t.workspaceId)],
);

/**
 * A personal key for the debug address, made by an operator or a support person for themselves on /admin. Only its
 * hash is kept; it runs out, can be revoked, and holds only while its person may still do support.
 */
export const supportKeys = pgTable("support_keys", {
  id: id(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  label: text("label").notNull(),
  hash: text("hash").notNull().unique(),
  createdAt: now("created_at"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedBy: text("revoked_by"),
  /** Made through the support connector's consent page: the application, and its code until it is exchanged once. */
  clientId: text("client_id"),
  codeHash: text("code_hash").unique(),
  challenge: text("challenge"),
  redirectUri: text("redirect_uri"),
  codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
});

/** A human's yes on the consent page, waiting a few minutes to be exchanged for tokens. Used once. */
export const oauthCodes = pgTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  workspaceId: ws(),
  clientId: text("client_id").notNull(),
  clientName: text("client_name").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  challenge: text("challenge").notNull(),
  access: text("access").$type<"read" | "write">().notNull(),
  /** The team member the human approved this access for, if the application asked at that member's address. */
  roleKey: text("role_key"),
  /** The scope the human chose on the consent page, carried to the access. */
  scope: jsonb("scope").$type<AccessScope>(),
  /** The tool profile the access starts with (`core` for a new one), carried to it. */
  tools: text("tools").$type<"core" | "full">(),
  /** Set when the yes accepted an invitation: the access is made for it. */
  invitationId: uuid("invitation_id"),
  /** Who said yes, as it goes into the journal. */
  actor: text("actor").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/**
 * The tokens of an access approved through OAuth: short-lived access tokens and the refresh token that renews
 * them. Only hashes. They go when the access (`agent_tokens`) is revoked.
 */
export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    workspaceId: ws(),
    accessId: uuid("access_id").notNull().references(() => agentTokens.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"access" | "refresh">().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("oauth_tokens_access").on(t.workspaceId, t.accessId)],
);

/** Business journal: append-only, every fact, decision and action. */
export const journal = pgTable(
  "journal",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    workspaceId: ws(),
    at: now("at"),
    actor: text("actor").notNull(), // "human:<name>" | "agent:<name>" | "system"
    kind: text("kind").notNull(), // fact | decision | action | observation
    /** What happened, as a free dotted name: order.saved, email.received, stock.moved. */
    type: text("type"),
    summary: text("summary").notNull(),
    details: jsonb("details"),
    /** The chain: each entry's hash covers its content and the hash of the workspace's entry before it. */
    prevHash: text("prev_hash"),
    hash: text("hash"),
  },
  (t) => [index("journal_ws_at").on(t.workspaceId, t.at), index("journal_ws_type_at").on(t.workspaceId, t.type, t.at), index("journal_ws_id").on(t.workspaceId, t.id)],
);

/**
 * The flight recorder's key index: which business keys an entry is about (order shopify:1001, sku KF-4, …).
 * Every lookup starts with workspace_id, so its speed depends on one workspace's data, not on the whole table,
 * and the table can later be split by workspace (hash partitions or separate databases) without changing queries.
 */
export const journalRefs = pgTable(
  "journal_refs",
  {
    workspaceId: ws(),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    journalId: bigint("journal_id", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.kind, t.key, t.at, t.journalId] }), index("journal_refs_entry").on(t.journalId)],
);

/**
 * The one exception to "the journal is never deleted": an account that was erased, with who did it, how many
 * entries went and the last hash of its chain. Kept outside the workspace, because the workspace is gone.
 */
export const erasures = pgTable("erasures", {
  id: id(),
  workspaceId: uuid("workspace_id").notNull(),
  erasedAt: now("erased_at"),
  actor: text("actor").notNull(),
  entries: integer("entries").notNull(),
  lastHash: text("last_hash"),
});

/**
 * The people erased in a workspace, by contact key, kept beside the workspace like `erasures`: a backup made before
 * an erasure still holds their key, so restoring it erases them again (`backupRestore`). Opaque keys only.
 */
export const subjectErasures = pgTable(
  "subject_erasures",
  {
    workspaceId: uuid("workspace_id").notNull(),
    subject: text("subject").notNull(),
    erasedAt: now("erased_at"),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.subject] })],
);

/** Raw data intake: everything arrives here unchanged, whatever the source. */
export const rawItems = pgTable(
  "raw_items",
  {
    id: id(),
    workspaceId: ws(),
    source: text("source").notNull(),
    receivedAt: now("received_at"),
    payload: jsonb("payload").notNull(),
    status: text("status").notNull().default("pending"), // pending | processed | rejected
    note: text("note"),
    /** Delivery id given by the sender, or a hash of the body: the same delivery arriving twice is stored once. */
    dedupeKey: text("dedupe_key"),
    /** Set when the person it was about was erased: the payload is gone, the checksum in its entry stays. */
    erasedAt: timestamp("erased_at", { withTimezone: true }),
  },
  (t) => [index("raw_ws_status").on(t.workspaceId, t.status), index("raw_ws_source_dedupe").on(t.workspaceId, t.source, t.dedupeKey)],
);

/**
 * A door for one sender (a shop, a payment provider, an automation). Its address contains a secret, because
 * most senders of webhooks cannot set a header. Only the hash is stored.
 */
export const sources = pgTable(
  "sources",
  {
    id: id(),
    workspaceId: ws(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** The secret once more, sealed, so the address can be shown again while the sender is being set up. */
    tokenSealed: text("token_sealed"),
    /** Which system from the catalogue this is (`src/core/source-catalog.ts`); empty for one of your own. */
    provider: text("provider"),
    /** What the human calls it, where several sources are the same kind of system ("Shop Austria"). */
    label: text("label"),
    /** What is particular about this source's data, for the agent that reads it. */
    note: text("note"),
    createdAt: now("created_at"),
    lastReceivedAt: timestamp("last_received_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("sources_ws_name").on(t.workspaceId, t.name)],
);

/** Contract: JSON schema plus plain-language rules. Replaces hand-written mapping code. */
export const contracts = pgTable(
  "contracts",
  {
    id: id(),
    workspaceId: ws(),
    name: text("name").notNull(),
    version: doublePrecision("version").notNull().default(1),
    schema: jsonb("schema").notNull(),
    rules: text("rules").notNull().default(""),
    /** Which fields of a record are business keys, e.g. { sku: ["lines[].sku"], customer: ["customer.email"] }. */
    refs: jsonb("refs").$type<Record<string, string[]>>(),
    /** Which fields say who someone is: handed to the contact on save and kept off the object (`ContractIdentity`). */
    identity: jsonb("identity").$type<import("@/core/refs").ContractIdentity>(),
    /** What kind of record its objects are for keeping (`src/core/retention.ts`): a booking record is kept for years, and a person it names is restricted, not erased, until then. */
    retention: text("retention"),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("contracts_ws_name").on(t.workspaceId, t.name)],
);

/**
 * A translation: how deliveries of one source become objects of one contract (`src/core/mapping.ts`). Data,
 * not code; the platform applies an active one by itself when a delivery arrives.
 */
export const mappings = pgTable(
  "mappings",
  {
    id: id(),
    workspaceId: ws(),
    source: text("source").notNull(),
    contract: text("contract").notNull(),
    match: jsonb("match").$type<Match>(),
    key: jsonb("key").$type<Expr>().notNull(),
    fields: jsonb("fields").$type<Record<string, Expr>>().notNull(),
    active: boolean("active").notNull().default(false),
    updatedBy: text("updated_by").notNull(),
    updatedAt: now("updated_at"),
  },
  (t) => [index("mappings_ws_source").on(t.workspaceId, t.source)],
);

/**
 * What this company decided for itself: values (a number with a unit) and behaviours (a sentence that holds).
 * Kept apart from skills, which say how work is done and may follow the library.
 */
export const rules = pgTable(
  "rules",
  {
    id: id(),
    workspaceId: ws(),
    key: text("key").notNull(),
    area: text("area").notNull(),
    kind: text("kind").$type<"value" | "behaviour">().notNull(),
    title: text("title").notNull(),
    text: text("text").notNull().default(""),
    value: jsonb("value").$type<number | number[]>(),
    unit: text("unit").notNull().default(""),
    /** Keys of the skills this rule comes along with; empty means it holds for all work. */
    skills: jsonb("skills").$type<string[]>().notNull().default([]),
    /** Set for values the platform enforces when objects are saved. */
    check: jsonb("check").$type<AnyCheck>(),
    /** A hard rule only acts while it is armed; one a human builds starts unarmed, to be tried first. */
    armed: boolean("armed").notNull().default(true),
    /** "With control": what the rule lets through runs, and a sample of the cases goes to the desk as a note (`RULE_CONTROL`). */
    control: jsonb("control").$type<{ first: number; every: number; since: string }>(),
    updatedBy: text("updated_by").notNull(),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("rules_ws_key").on(t.workspaceId, t.key)],
);

/**
 * Which objects carry which key, in their current version: the customer's open invoices, the orders of one
 * article. The journal's key index finds what happened; this one finds what is there now. Kept in step with
 * `records` and rebuilt with it.
 */
export const recordRefs = pgTable(
  "record_refs",
  {
    workspaceId: ws(),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    contract: text("contract").notNull(),
    recordKey: text("record_key").notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.kind, t.key, t.contract, t.recordKey] }), index("record_refs_record").on(t.workspaceId, t.contract, t.recordKey)],
);

/** Validated business objects. Only what satisfies the contract gets in. */
export const records = pgTable(
  "records",
  {
    id: id(),
    workspaceId: ws(),
    contract: text("contract").notNull(),
    key: text("key").notNull(),
    data: jsonb("data").notNull(),
    rawItemId: uuid("raw_item_id"),
    createdAt: now("created_at"),
    updatedAt: now("updated_at"),
  },
  (t) => [
    index("records_ws_created").on(t.workspaceId, t.createdAt),
    uniqueIndex("records_ws_contract_key").on(t.workspaceId, t.contract, t.key),
    index("records_ws_contract_updated").on(t.workspaceId, t.contract, t.updatedAt),
    // Whatever a contract's fields are, a list stays searchable and filterable as it grows: words anywhere in an
    // object or its key (trigrams, `ilike`), and contained values (`@>`), each led by the workspace and the contract.
    index("records_search").using("gin", t.workspaceId, t.contract, sql`(${t.data}::text) gin_trgm_ops`),
    index("records_key_search").using("gin", t.workspaceId, t.contract, sql`${t.key} gin_trgm_ops`),
    index("records_contains").using("gin", t.workspaceId, t.contract, sql`${t.data} jsonb_path_ops`),
  ],
);

export const kpis = pgTable(
  "kpis",
  {
    id: id(),
    workspaceId: ws(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    unit: text("unit").notNull().default(""),
    target: doublePrecision("target"),
    direction: text("direction").notNull().default("up"), // up = higher is better
    category: text("category"),
    /** Deselected KPIs keep their history. */
    active: boolean("active").notNull().default(true),
    /** Chosen by the human for the row of figures on the desk. */
    onDesk: boolean("on_desk").notNull().default(false),
    /** A figure the office counts itself: objects of one contract whose field has one of the values. */
    counts: jsonb("counts").$type<{ contract: string; field: string; is: string[] }>(),
  },
  (t) => [uniqueIndex("kpis_ws_key").on(t.workspaceId, t.key)],
);

export const kpiValues = pgTable(
  "kpi_values",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    workspaceId: ws(),
    kpiId: uuid("kpi_id").notNull(),
    at: now("at"),
    value: doublePrecision("value").notNull(),
    /** Where the value came from: counted by the office, imported in the move, or reported by someone (`actor`). */
    origin: text("origin").$type<"counted" | "imported" | "reported">().notNull().default("reported"),
    actor: text("actor"),
  },
  (t) => [index("kpi_values_kpi_at").on(t.kpiId, t.at)],
);

/** Desk between human and co-founder. */
export const items = pgTable(
  "items",
  {
    id: id(),
    workspaceId: ws(),
    direction: text("direction").notNull(), // to_human | to_agent
    kind: text("kind").notNull(), // task | request | approval | info
    /** A task between members of the team: who gave it and who it is for (role keys). Empty for the human's own tasks. */
    fromRole: text("from_role"),
    toRole: text("to_role"),
    /** A question to the human that a task waits on: the task's id. While it is open the task needs input. */
    taskId: uuid("task_id"),
    /** A handover's answer as the human pasted it: the raw item it was stored as. Set while the giver checks it. */
    handoverRaw: uuid("handover_raw"),
    /** The mail it came from: the archived message (`mail_messages.id`), so the task or question shows it and the mail what came of it. */
    sourceMail: uuid("source_mail"),
    /** A task's place in the work: the project it belongs to, the contact it is about, where the work is (a thread, a ticket). */
    projectId: uuid("project_id"),
    contactKey: text("contact_key"),
    link: text("link"),
    /** Where a task stands, kept by whoever works on it (`taskNote`): the next step in one sentence, and on whom it waits. */
    next: text("next"),
    waitsOn: text("waits_on").$type<"us" | "them" | "founder">(),
    /** While it waits on the founder: what whoever has it recommends they do, themselves or by handing it to someone (`to`: a member's key or "cofounder"), and exactly what. */
    advice: jsonb("advice").$type<{ do: "self" | "hand"; to?: string; text: string }>(),
    /** The one day a task needs attention next (YYYY-MM-DD in the company's time zone): due while it is ours, the day to follow up while it waits on others. */
    due: text("due"),
    /** Whether that day was the platform's default (`TASKS.defaultDays`) because nobody gave one. */
    dueDefault: boolean("due_default").notNull().default(false),
    /** How often the day was put later while it stayed ours (`taskNote`). */
    postponed: integer("postponed").notNull().default(0),
    notedAt: timestamp("noted_at", { withTimezone: true }),
    /** When whoever has the task said they are working on it now (`taskNote` with `working`); counts for `TASKS.workingHours` after the last note. */
    workingAt: timestamp("working_at", { withTimezone: true }),
    /** When the one it is for was handed it (`itemsDelivered`): a task or question through the briefing or the desk's tools, an answer once it was answered. The desk's "read" tick. */
    seenAt: timestamp("seen_at", { withTimezone: true }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    status: text("status").notNull().default("open"), // open | done | declined | cancelled (a task its giver took back)
    response: text("response"),
    /** Question as a form: list of fields (see core/forms.ts). */
    form: jsonb("form").$type<FormField[]>(),
    /** A question to the human the agent goes on without, its proposal taken as an assumption meanwhile: the desk shows it as one that can wait. */
    canWait: boolean("can_wait").notNull().default(false),
    answers: jsonb("answers").$type<Record<string, string | number | boolean>>(),
    /** A rule an agent proposes: set when the human approves the item. */
    proposal: jsonb("proposal").$type<{ key?: string; kind: "value" | "behaviour"; title: string; text?: string; value?: RuleValue; unit?: string; check?: AnyCheck; armed?: boolean; control?: boolean }>(),
    /** A translation an agent proposes: saved and switched on when the human approves the item. */
    mapping: jsonb("mapping").$type<MappingDraft>(),
    /** A change to an existing contract an agent proposes: applied when the human approves the item. */
    /** A new text of the plan the co-founder proposes; the human's yes sets it. */
    planChange: text("plan_change"),
    /** A budget the co-founder proposes for a project; the human's yes sets it. */
    budgetChange: jsonb("budget_change").$type<{ projectId: string; budget: number }>(),
    contractChange: jsonb("contract_change").$type<{ name: string; schema: Record<string, unknown>; rules: string; refs?: RefPaths; identity?: ContractIdentity | null }>(),
    /** A team member the co-founder proposes to remove; the human's yes removes it. */
    roleRemoval: jsonb("role_removal").$type<{ key: string }>(),
    /** A source to remove, or a translation to remove or switch, as the co-founder proposes it; the human's yes does it. */
    setupChange: jsonb("setup_change").$type<{ kind: "source.remove"; id: string; name: string } | { kind: "account.remove"; key: string; name: string } | { kind: "schedule.remove"; id: string; title: string } | { kind: "mail.link"; mail: string; target: { kind: string; key: string } } | { kind: "contact.remove"; key: string } | { kind: "contact.merge"; keep: string; drop: string } | { kind: "translation.remove"; id: string } | { kind: "translation.switch"; id: string; active: boolean } | { kind: "calendar.remove"; key: string } | { kind: "journey.remove"; key: string; name: string } | { kind: "subject.erase"; key: string; answerBy: string } | { kind: "access.nudge"; id: string; url: string; signed: boolean; host?: string; bot?: string } | { kind: "mirror.remove"; livesIn: string; piece: string; name: string; target: string | null; targetKey: string | null } | { kind: "kpi.targets"; targets: { kpi: string; period: string; scenario: "worst" | "base" | "best"; value: number | null }[] } | { kind: "agent.kpis"; agents: { agent: string; kpis: string[] }[] } | { kind: "blocklist.add"; sealed: string; count: number } | { kind: "team.add"; bot: string; name: string; description: string; later?: boolean } | { kind: "mail_route.save"; route: { from: string; to: string; subject: string; attachment: boolean | null; roleKey: string; active: boolean } }>(),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  // What the human decided, newest first, a page at a time (`decidedList`).
  (t) => [index("items_ws_dir_status").on(t.workspaceId, t.direction, t.status), index("items_ws_kind_status").on(t.workspaceId, t.kind, t.status), index("items_ws_dir_resolved").on(t.workspaceId, t.direction, t.resolvedAt)],
);

/** Brain: company knowledge as Markdown. */
export const docs = pgTable(
  "docs",
  {
    id: id(),
    workspaceId: ws(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    /** How it is used: guideline (handed over with a skill), facts (looked up), template (taken when writing), report (only filed). */
    kind: text("kind").$type<"guideline" | "facts" | "template" | "report">().notNull().default("facts"),
    area: text("area").notNull().default("custom"),
    /** Keys of the skills this document comes along with; empty means it is for all work. */
    skills: jsonb("skills").$type<string[]>().notNull().default([]),
    /** The library template it was started from (`src/core/knowledge-templates.ts`). */
    templateKey: text("template_key"),
    updatedBy: text("updated_by").notNull(),
    updatedAt: now("updated_at"),
  },
  (t) => [index("docs_ws").on(t.workspaceId)],
);

/** One step of a project: what is to be done by when, and how it ended. */
export type ProjectAccount = { budget: number | null; spent: number; committed: number; kpi?: { key: string; name: string; unit: string; target: number | null; atStart: number | null; atEnd: number | null } };
export type ProjectStep = { id: string; title: string; due?: string | null; status: "open" | "done" | "skipped"; note?: string; doneAt?: string };

/**
 * A project: work with a beginning, an end and steps in between (a launch, a campaign, a move). What recurs
 * is in the timetable, a single thing to do is a desk item; this is the third kind.
 */
export const projects = pgTable(
  "projects",
  {
    id: id(),
    workspaceId: ws(),
    title: text("title").notNull(),
    /** What it is for: what should be different when it is done. */
    goal: text("goal").notNull().default(""),
    /** The day it should be finished, as a date (YYYY-MM-DD). */
    due: text("due"),
    /** The day work on it begins (YYYY-MM-DD); empty means the day it was planned. */
    start: text("start"),
    /** What it may cost in all. Only a human sets it; expenses that name the project are added up against it. */
    budget: doublePrecision("budget"),
    /** What it should move: the key of a figure, and the value it should reach. */
    kpi: text("kpi"),
    kpiTarget: doublePrecision("kpi_target"),
    /** The stage of the customer journey the project works on, by key (see `journey_stages`). */
    stage: text("stage"),
    /** The contact the project is about, by key (a supplier to bring on, a partner's launch), see `contacts`. */
    contact: text("contact"),
    /** Fixed when it is closed: what it cost against its budget, and the figure at its start and at its end. */
    account: jsonb("account").$type<ProjectAccount>(),
    steps: jsonb("steps").$type<ProjectStep[]>().notNull().default([]),
    status: text("status").$type<"open" | "done" | "dropped">().notNull().default("open"),
    /** What came of it, said when it is closed. */
    result: text("result").notNull().default(""),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [index("projects_ws_status").on(t.workspaceId, t.status)],
);

/** A raw note from a sparring, as it was said: unsorted, kept so nothing is lost before it is sorted. */
export type SparringNote = { id: string; text: string; at: string; by: string };
/** One sorted point of a sparring: an insight, a decision (with why), an idea for the parking place, an open question or risk. */
export type SparringPoint = { id: string; kind: "insight" | "decision" | "idea" | "question"; text: string; why?: string };
/** What a sparring says must happen next: what, who (founder, coach, cofounder or a member's key), by when, how one sees it is done; its task once closed. */
export type SparringAction = { id: string; title: string; who: string; due: string | null; doneWhen: string; taskId?: string | null };
/** What became of an action of the sparring before, said in this one. */
export type SparringReview = { sparringId: string; actionId: string; title: string; outcome: "done" | "open" | "dropped"; note?: string };
/** When the next sparring is and what it is about, or that there is none, with why. `id`: the sparring made for it on closing. */
export type SparringNext = { at: string; focus: string; ready?: string; id?: string } | { none: true; why: string };

/**
 * A sparring: a meeting of the founder with a sparring partner (a coach, a mentor) about the business, always in one
 * fixed shape: planned (when, where, who, what about), notes taken while it runs, sorted into points and actions, and
 * closed only with a summary, every action of the one before answered, the actions of this one, and the next one.
 */
export const sparrings = pgTable(
  "sparrings",
  {
    id: id(),
    workspaceId: ws(),
    title: text("title").notNull(),
    /** When it takes place. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    /** Where: a place, or a call's link. */
    place: text("place").notNull().default(""),
    /** Who takes part, in words. */
    people: text("people").notNull().default(""),
    /** What it should be about. */
    focus: text("focus").notNull().default(""),
    status: text("status").$type<"planned" | "running" | "closed">().notNull().default("planned"),
    notes: jsonb("notes").$type<SparringNote[]>().notNull().default([]),
    points: jsonb("points").$type<SparringPoint[]>().notNull().default([]),
    actions: jsonb("actions").$type<SparringAction[]>().notNull().default([]),
    review: jsonb("review").$type<SparringReview[]>().notNull().default([]),
    /** In three sentences: what it came to. */
    summary: text("summary").notNull().default(""),
    next: jsonb("next").$type<SparringNext>(),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [index("sparrings_ws_at").on(t.workspaceId, t.at)],
);

/** Timetable: what should happen when, and which agent is responsible. */
export const schedules = pgTable(
  "schedules",
  {
    id: id(),
    workspaceId: ws(),
    title: text("title").notNull(),
    instructions: text("instructions").notNull().default(""),
    /** Free text: which (sub-)agent does this, e.g. "Bookkeeping agent". */
    agent: text("agent").notNull().default(""),
    recurrence: jsonb("recurrence").$type<Recurrence>().notNull(),
    /** The skill to follow and the role that does it, by key. Both optional. */
    skillKey: text("skill_key"),
    roleKey: text("role_key"),
    /** The company's accounts this entry works with, by key (see `accounts`). Its runs carry them as refs. */
    accountKeys: jsonb("account_keys").$type<string[]>().notNull().default([]),
    /**
     * Where this work still runs when it was taken over from elsewhere and not yet moved ("Grok, task Morning
     * report"): mirrored here, done there. Null when it runs through this timetable. Clearing it is the move.
     */
    runsIn: text("runs_in"),
    /** True for the one entry a skill's schedule trigger maintains; changed through the skill, not by hand. */
    managed: boolean("managed").notNull().default(false),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [index("schedules_ws").on(t.workspaceId)],
);

/**
 * A calendar of the company's own, shown in the timetable beside the work: its entries (objects of the
 * contract `calendar_entry` that name it) and what it shows of other objects (`shows`). Global, or for one
 * project. It holds no data of its own, so removing it loses nothing: its entries stay objects.
 */
export const calendars = pgTable(
  "calendars",
  {
    id: id(),
    workspaceId: ws(),
    /** Its identity in entries and the journal; never changes. */
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** Which of the timetable's colours (cal-1 … cal-6). */
    tone: integer("tone").notNull().default(1),
    /** The project it belongs to, or none for a calendar of the whole company. */
    projectId: uuid("project_id"),
    shows: jsonb("shows").$type<CalendarSource[]>().notNull().default([]),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [uniqueIndex("calendars_ws_key").on(t.workspaceId, t.key)],
);

/** One execution of a timetable entry, with the agent's report and the journal range it produced. */
export const scheduleRuns = pgTable(
  "schedule_runs",
  {
    id: id(),
    workspaceId: ws(),
    scheduleId: uuid("schedule_id").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("running"), // running | done | skipped | failed
    actor: text("actor").notNull(),
    summary: text("summary"),
    /** Anything out of the ordinary, or null. */
    notable: text("notable"),
    /** Counts the run produced, by name (checked, sent, late …), or null. */
    figures: jsonb("figures").$type<Record<string, number>>(),
    /** Where the run did not follow its skill or instructions, and why, or null. */
    deviation: text("deviation"),
    /** Set when the report named no routine and the office found which run it was (`routineGuess`): "only" or "title". */
    matchedBy: text("matched_by"),
    startedAt: now("started_at"),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** Journal entries with journalFrom < id <= journalTo by this actor belong to the run. */
    journalFrom: bigint("journal_from", { mode: "number" }).notNull(),
    journalTo: bigint("journal_to", { mode: "number" }),
  },
  (t) => [uniqueIndex("runs_schedule_due").on(t.scheduleId, t.dueAt), index("runs_ws_due").on(t.workspaceId, t.dueAt)],
);

/** A messaging channel through which a human reaches the co-founder's desk (WhatsApp). */
export const channels = pgTable(
  "channels",
  {
    id: id(),
    workspaceId: ws(),
    userId: text("user_id").notNull(),
    kind: text("kind").notNull(), // whatsapp
    /** The human's address on that channel (phone number). Empty until linked. */
    address: text("address"),
    linkCode: text("link_code"),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    linkedAt: timestamp("linked_at", { withTimezone: true }),
    /** WhatsApp only allows free-form messages within 24 hours of the human's last message. */
    lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("channels_kind_address").on(t.kind, t.address), uniqueIndex("channels_code").on(t.linkCode), index("channels_ws").on(t.workspaceId)],
);

/** Which desk item an outgoing channel message was about, so a reply to it can be matched. */
export const channelMessages = pgTable("channel_messages", {
  externalId: text("external_id").primaryKey(),
  workspaceId: ws(),
  itemId: uuid("item_id").notNull(),
});

/**
 * A phone with the app on which the owner wants to hear about new decisions: its Expo push token, for the person's own
 * company only. The token says nothing about the company and is never written to the journal.
 */
export const appDevices = pgTable(
  "app_devices",
  {
    id: id(),
    workspaceId: ws(),
    userId: text("user_id").notNull(),
    token: text("token").notNull(),
    platform: text("platform").notNull(), // ios, android
    createdAt: now("created_at"),
    lastSeenAt: now("last_seen_at"),
  },
  (t) => [uniqueIndex("app_devices_token").on(t.token), index("app_devices_ws").on(t.workspaceId)],
);

/** A mail account the co-founder works from (a dedicated Google account). The refresh token is stored encrypted. */
export const mailboxes = pgTable(
  "mailboxes",
  {
    id: id(),
    workspaceId: ws(),
    provider: text("provider").notNull(), // google
    email: text("email").notNull(),
    refreshTokenEnc: text("refresh_token_enc").notNull(),
    connectedBy: text("connected_by").notNull(),
    createdAt: now("created_at"),
    /** Where the live sync goes on from (Gmail: a history id). Taken before the past is listed, so nothing is missed. */
    liveCursor: text("live_cursor"),
    /** Whether the co-founder may send from it; otherwise it is an archive only. Set by the human under Connections. */
    sends: boolean("sends").notNull().default(false),
  },
  (t) => [uniqueIndex("mailboxes_ws_email").on(t.workspaceId, t.email)],
);

/**
 * Taking a mailbox's past over into the archive, and keeping it in step afterwards: one per mailbox. The past is
 * listed month by month backwards (`enumBefore`, `enumPage`) into `mail_import_queue`, then fetched from there.
 * Written by the mail functions in `ops.ts` and the tick (`src/core/mail-archive.ts`).
 */
export const mailImports = pgTable(
  "mail_imports",
  {
    id: id(),
    workspaceId: ws(),
    mailboxId: uuid("mailbox_id").notNull(),
    /** The account's address, so the import is known after the mailbox is gone. */
    account: text("account").notNull(),
    /** How much of the past: none (only from now on), days30, all. May be widened, never narrowed. */
    scope: text("scope").$type<"none" | "days30" | "all">().notNull(),
    /** running; paused by the human; waiting on the provider until `resumeAt`; reconnect; full (package storage). */
    state: text("state").$type<"running" | "paused" | "waiting" | "reconnect" | "full">().notNull().default("running"),
    reason: text("reason"),
    resumeAt: timestamp("resume_at", { withTimezone: true }),
    /** Listing goes on below this moment; the window is the month it falls in. */
    enumBefore: timestamp("enum_before", { withTimezone: true }).notNull(),
    enumPage: text("enum_page"),
    enumDone: boolean("enum_done").notNull().default(false),
    /** How often in a row the provider refused, for the growing wait. */
    strikes: integer("strikes").notNull().default(0),
    /** About how many messages the mailbox held when taking over everything began (the provider's count), for the estimate. */
    expected: integer("expected"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    startedAt: now("started_at"),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("mail_imports_ws_mailbox").on(t.workspaceId, t.mailboxId), index("mail_imports_due").on(t.state, t.leaseUntil)],
);

/** One message of a mailbox to take over, as listed: waiting, done, gone (deleted meanwhile), skipped (a draft, spam) or failed. */
export const mailImportQueue = pgTable(
  "mail_import_queue",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    workspaceId: ws(),
    mailboxId: uuid("mailbox_id").notNull(),
    providerId: text("provider_id").notNull(),
    /** The month it was listed under (YYYY-MM): newest are fetched first, and the year bar counts by it. */
    month: text("month").notNull(),
    state: text("state").$type<"waiting" | "done" | "gone" | "skipped" | "failed">().notNull().default("waiting"),
    attempts: integer("attempts").notNull().default(0),
    nextTry: timestamp("next_try", { withTimezone: true }),
    error: text("error"),
  },
  (t) => [uniqueIndex("mail_queue_ws_box_id").on(t.workspaceId, t.mailboxId, t.providerId), index("mail_queue_ws_box_state").on(t.workspaceId, t.mailboxId, t.state, t.month)],
);

/**
 * The archive: one row per message taken over from a mailbox. The message itself, unchanged, is in object storage
 * under `storageKey` (named by its checksum); here is what is needed to find it fast. `account` is the address,
 * not a mailbox id, so the archive stays readable after the mailbox is disconnected and in a restored backup.
 */
export const mailMessages = pgTable(
  "mail_messages",
  {
    id: id(),
    workspaceId: ws(),
    account: text("account").notNull(),
    providerId: text("provider_id").notNull(),
    messageId: text("message_id"),
    threadId: text("thread_id"),
    direction: text("direction").$type<"in" | "out">().notNull(),
    from: text("from").notNull().default(""),
    to: text("to").notNull().default(""),
    cc: text("cc").notNull().default(""),
    subject: text("subject").notNull().default(""),
    date: timestamp("date", { withTimezone: true }).notNull(),
    labels: jsonb("labels").$type<string[]>().notNull().default([]),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    storageKey: text("storage_key").notNull(),
    attachments: jsonb("attachments").$type<{ name: string; mime: string; size: number }[]>().notNull().default([]),
    /** The body as text, cut at `MAIL_ARCHIVE.textChars`. */
    text: text("text").notNull().default(""),
    /** A newsletter or an automatic message, as its headers say. */
    bulk: boolean("bulk").notNull().default(false),
    /** Whether its attachments were read out of the original: none (it has none), pending, done, failed. */
    attachmentsState: text("attachments_state").$type<"none" | "pending" | "done" | "failed">().notNull().default("pending"),
    archivedAt: now("archived_at"),
    /** Set when the person it was about was erased: the original and its text are gone, its checksum stays. */
    erasedAt: timestamp("erased_at", { withTimezone: true }),
    /** When the co-founder first read it in full (`mailRead`); until then the briefing names it as new mail (`mailNew`). */
    readAt: timestamp("read_at", { withTimezone: true }),
    /** The team member this mail is for (rule 12, mail distribution): set by a route, the thread, or an agent's `mail_assign`; null = the co-founder. */
    assignedRole: text("assigned_role"),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    /** What gave it: `route:<id>`, `thread`, `returned`, or the actor who assigned it. */
    assignedBy: text("assigned_by"),
    /** When the member was knocked again about it, unread (`MAIL_ROUTE.remindHours`). */
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    /**
     * A sent mail of the co-founder's own mailbox not yet in the journal is null (`mailSentFile` writes its `email.left`
     * entry, or finds its `email.sent`); everything else, received mail and mail of a source mailbox, is set on arrival.
     */
    sentFiledAt: timestamp("sent_filed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("mail_messages_ws_account_id").on(t.workspaceId, t.account, t.providerId),
    index("mail_messages_ws_date").on(t.workspaceId, t.date),
    index("mail_messages_ws_thread").on(t.workspaceId, t.threadId),
    index("mail_messages_ws_archived").on(t.workspaceId, t.account, t.archivedAt),
    index("mail_messages_sent_unfiled").on(t.workspaceId, t.account).where(sql`${t.sentFiledAt} is null`),
    index("mail_messages_attachments_pending").on(t.workspaceId, t.account).where(sql`${t.attachmentsState} = 'pending'`),
    // New mail for the briefing: received, no newsletter, not read yet.
    index("mail_messages_unread").on(t.workspaceId, t.account, t.date).where(sql`${t.readAt} is null and ${t.direction} = 'in' and not ${t.bulk}`),
    // Mail given to a member and not read yet: the tick knocks again and gives it back (`mailAssignedFollowUp`).
    index("mail_messages_assigned_open").on(t.assignedAt).where(sql`${t.assignedRole} is not null and ${t.readAt} is null`),
    // A date after the message was archived, or before 1980, is a broken header; the tick reads those originals again.
    index("mail_messages_date_odd").on(t.workspaceId, t.account).where(sql`${t.date} > ${t.archivedAt} or ${t.date} < '1980-01-01T00:00:00Z'::timestamptz`),
    // Full-text search over subject and body; the words are taken as they are ("simple"), whatever the language.
    index("mail_messages_text").using("gin", sql`to_tsvector('simple', ${t.subject} || ' ' || ${t.text})`),
  ],
);

/**
 * One attachment of an archived message, read out of the original once by the attachment pass. The bytes stay in
 * the original (`mail_messages.storageKey`) and are cut out of it on download; here are its name, its checksum and
 * the text found in it, so it can be listed and searched. Left out of backups like the archive.
 */
export const mailAttachments = pgTable(
  "mail_attachments",
  {
    id: id(),
    workspaceId: ws(),
    messageId: uuid("message_id").notNull(),
    account: text("account").notNull(),
    /** Its place among the original's attachments, as the parser counts them. */
    position: integer("position").notNull(),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    text: text("text"),
  },
  (t) => [
    uniqueIndex("mail_attachments_message_position").on(t.workspaceId, t.messageId, t.position),
    index("mail_attachments_ws_sha").on(t.workspaceId, t.sha256),
    index("mail_attachments_text").using("gin", sql`to_tsvector('simple', ${t.name} || ' ' || coalesce(${t.text}, ''))`),
  ],
);

/** The keys of archived messages (email address, domain, thread), both directions, so all mail with someone is one lookup. */
export const mailRefs = pgTable(
  "mail_refs",
  {
    workspaceId: ws(),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    messageId: uuid("message_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.kind, t.key, t.messageId] }), index("mail_refs_ws_message").on(t.workspaceId, t.messageId)],
);

/** A stored file. The bytes live in object storage; here are its description and the text found in it. */
export const files = pgTable(
  "files",
  {
    id: id(),
    workspaceId: ws(),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    sha256: text("sha256").notNull(),
    storageKey: text("storage_key").notNull(),
    /** Text extracted from the file (PDF, text formats), so search and agents can read it. */
    text: text("text"),
    origin: text("origin").notNull(), // email | upload | agent | mailbox
    /** What the file belongs to: a project, a desk item, an object, the delivery it came with. Kept in step by `fileStore`, `fileAttach` and `fileDetach`. */
    refs: jsonb("refs").$type<Ref[]>().notNull().default([]),
    /** Set when the person it was about was erased: the bytes and the text are gone, the checksum stays. */
    erasedAt: timestamp("erased_at", { withTimezone: true }),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [index("files_ws_created").on(t.workspaceId, t.createdAt)],
);

/**
 * A document: what the co-founder and the human make while working and use again (an ad text, a briefing, a
 * list of candidates), as a text in markdown or a table. Not knowledge (`docs`: what is true about the company)
 * and not a file (bytes that arrive finished). Its content is here because it is changed piece by piece; every
 * change goes to the journal with the state before it. Written only by the document functions in `ops.ts`.
 */
export const documents = pgTable(
  "documents",
  {
    id: id(),
    workspaceId: ws(),
    title: text("title").notNull(),
    kind: text("kind").$type<"text" | "table">().notNull(),
    /** The text of a text document, in markdown. Empty for a table. */
    body: text("body").notNull().default(""),
    /** The columns and rows of a table. Null for a text. */
    table: jsonb("table").$type<{ columns: string[]; rows: (string | number | boolean | null)[][] }>(),
    /** What the document belongs to: a project, a desk item, an object, a skill. Same shape as a file's. */
    refs: jsonb("refs").$type<Ref[]>().notNull().default([]),
    /** Counts the saves, so two agents writing at once can tell that the other one was faster. */
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
    updatedBy: text("updated_by").notNull(),
    updatedAt: now("updated_at"),
  },
  (t) => [index("documents_ws_updated").on(t.workspaceId, t.updatedAt)],
);

/** A skill: a written procedure the connected agents follow for one kind of work. */
export const skills = pgTable(
  "skills",
  {
    id: id(),
    workspaceId: ws(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(), // fulfilment | inventory | customers | purchasing | finance | custom
    /** One sentence: when to use it. This is what the agent sees in its briefing. */
    summary: text("summary").notNull(),
    /** The procedure itself, Markdown. */
    body: text("body").notNull(),
    /** Keys of the KPIs this skill is meant to move. */
    kpis: jsonb("kpis").$type<string[]>().notNull().default([]),
    /** What makes it run. A schedule trigger keeps one managed timetable entry in step. */
    trigger: jsonb("trigger").$type<Trigger>(),
    active: boolean("active").notNull().default(true),
    updatedBy: text("updated_by").notNull(),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("skills_ws_key").on(t.workspaceId, t.key)],
);

/** A role: a named member of the co-founder's team (a sub-agent) with its skills and its own access. */
export const roles = pgTable(
  "roles",
  {
    id: id(),
    workspaceId: ws(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    skillKeys: jsonb("skill_keys").$type<string[]>().notNull().default([]),
    /** The agent token this role works with, once an access was created. */
    tokenId: uuid("token_id"),
    /**
     * How the member gets its work: `connected` (its AI comes to the platform itself), `by_hand` (the human
     * copies each task into an AI of their choice and pastes the answer back: a handover) or `worker` (the
     * platform runs the handover with the human's own key, `workers`).
     */
    way: text("way").$type<"connected" | "by_hand" | "worker">().notNull().default("connected"),
    /** Which AI thinks for this member, in the human's words ("ChatGPT Plus"). Only said, never checked. */
    thinker: text("thinker").notNull().default(""),
    /**
     * Whom the member reports to, for the organigram (`teamTree`): another member's key, `cofounder` (directly under
     * the main AI), `founder` (it is the main AI itself under a name of its own, such as a chief of staff; at most
     * one), or null while nobody said. It only sorts the team and never limits who may give whom a task.
     */
    reportsTo: text("reports_to"),
    /** No longer read or written: what a member works for is read off its skills and projects (`memberKpiKeys`). */
    kpiKeys: jsonb("kpi_keys").$type<string[]>().notNull().default([]),
    createdAt: now("created_at"),
  },
  (t) => [uniqueIndex("roles_ws_key").on(t.workspaceId, t.key)],
);

/**
 * The company's own accounts at other services: a channel, a store, a tool. Never a password: only what the
 * account is, what it is for, which team members work with it, and where its sign-in is kept. The key is its
 * name in the journal and never changes.
 */
export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    workspaceId: ws(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    /** One lower-case word for the service: instagram, tiktok, shopify, google_ads, … Free, never a fixed list. */
    service: text("service").notNull(),
    /** What it is for, as the page groups it: channel, sales, tool, other (`ACCOUNT_KINDS`). Empty: read off the service (`accountKind`). */
    kind: text("kind").notNull().default(""),
    /** The handle, login name or address: what identifies the account at the service. Not secret. */
    handle: text("handle").notNull().default(""),
    url: text("url").notNull().default(""),
    /** What the account is for: audience, tone, what goes out there. */
    purpose: text("purpose").notNull().default(""),
    /** Where the sign-in is kept: agent (the co-founder's own AI holds it), vault (a password manager), founder, unknown. */
    signIn: text("sign_in").notNull().default("unknown"),
    /** A word on the sign-in: which vault, who else can get in. Never the password itself. */
    signInNote: text("sign_in_note").notNull().default(""),
    /** The name of its entry in the company's password manager, when signIn is vault. Not secret: it says where, never what. */
    vaultItem: text("vault_item").notNull().default(""),
    /** The team members who work with it, by role key. */
    roleKeys: jsonb("role_keys").$type<string[]>().notNull().default([]),
    status: text("status").notNull().default("active"), // active | planned | dormant
    createdAt: now("created_at"),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("accounts_ws_key").on(t.workspaceId, t.key)],
);

/**
 * Mail distribution (rule 12): a route gives new mail in the co-founder's own mailbox to one team member, by what the
 * platform can read without thinking: the sender (an address or a domain), the address it was sent to (an alias),
 * a word in the subject, whether it has attachments, and what the sender is to the company by the address book (a
 * relation of the contact its address or domain finds). Every condition given must hold; the first route that holds,
 * by position, wins. Set by the founder alone; the co-founder proposes.
 */
export const mailRoutes = pgTable(
  "mail_routes",
  {
    id: id(),
    workspaceId: ws(),
    position: integer("position").notNull().default(0),
    fromMatch: text("from_match").notNull().default(""),
    toMatch: text("to_match").notNull().default(""),
    subjectMatch: text("subject_match").notNull().default(""),
    /** true: only mail with attachments; null: either way. */
    hasAttachment: boolean("has_attachment"),
    /** A relation (`CONTACT_RELATIONS`) the sender's contact, or its organisation, has; empty: anyone. */
    relationMatch: text("relation_match").notNull().default(""),
    roleKey: text("role_key").notNull(),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [index("mail_routes_ws").on(t.workspaceId, t.position)],
);

/**
 * The tool cupboard (rule 38): a toolkit the founder connected at a tool provider (Composio), so agents use it
 * through the platform instead of holding it themselves. The sign-in stays at the provider; this row only names
 * it (the provider's id for the connection, which opens nothing without the platform's own key).
 */
export const toolConnections = pgTable(
  "tool_connections",
  {
    id: id(),
    workspaceId: ws(),
    provider: text("provider").notNull().default("composio"),
    /** The provider's word for the toolkit: notion, googledrive, … */
    toolkit: text("toolkit").notNull(),
    /** The toolkit's name as the provider's catalogue gave it when connecting (Notion, HubSpot, …). */
    name: text("name"),
    /** The provider's id for this connection. Not secret: it opens nothing without the platform's key. */
    externalId: text("external_id").notNull(),
    /** pending (the founder has not finished signing in), active, failed, removed. */
    status: text("status").notNull().default("pending"),
    connectedBy: text("connected_by").notNull(),
    createdAt: now("created_at"),
    connectedAt: timestamp("connected_at", { withTimezone: true }),
  },
  (t) => [index("tool_connections_ws").on(t.workspaceId), uniqueIndex("tool_connections_ext").on(t.workspaceId, t.externalId)],
);

/**
 * Who may use a connected toolkit, and how: set by the founder alone. scope `all` is every agent of the company
 * (team members included, narrowed and guest accesses never); `role` and `room` are kept for what comes next.
 * mode `read` offers only the provider's tools marked read-only.
 */
export const toolGrants = pgTable(
  "tool_grants",
  {
    id: id(),
    workspaceId: ws(),
    connectionId: uuid("connection_id").notNull(),
    scope: text("scope").notNull().default("all"),
    scopeKey: text("scope_key").notNull().default(""),
    mode: text("mode").notNull().default("read"),
    /** Tool slugs allowed; empty = every tool the mode allows. */
    actions: jsonb("actions").$type<string[]>().notNull().default([]),
    grantedBy: text("granted_by").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [index("tool_grants_ws").on(t.workspaceId), uniqueIndex("tool_grants_one").on(t.workspaceId, t.connectionId, t.scope, t.scopeKey)],
);

/**
 * The address book: every person and organisation the company deals with, once. Who they
 * are and how to reach them; what a relationship is about (a credit limit, a lead time) stays on the objects of
 * the contracts that are roles. The key is opaque and never made from a name or an address.
 */
export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    workspaceId: ws(),
    /** "c_" and random characters; stands in the journal, says nothing about the person. */
    key: text("key").notNull(),
    kind: text("kind").$type<"person" | "organization">().notNull().default("person"),
    name: text("name").notNull(),
    /** A person's organisation: the key of a contact of kind organization. */
    orgKey: text("org_key"),
    /** A person's role there ("buyer", "managing director"). */
    position: text("position").notNull().default(""),
    /** What they are to the company, from a fixed list (`CONTACT_RELATIONS`). */
    relations: jsonb("relations").$type<string[]>().notNull().default([]),
    address: text("address").notNull().default(""),
    website: text("website").notNull().default(""),
    /** The language to write to them in. */
    locale: text("locale").notNull().default(""),
    /** How they want to be reached: email, phone, whatsapp, letter, or empty. */
    channel: text("channel").notNull().default(""),
    note: text("note").notNull().default(""),
    /** The team members who look after them, by role key. */
    roleKeys: jsonb("role_keys").$type<string[]>().notNull().default([]),
    /** Fields set by a human or by contact_save: deliveries never overwrite them. */
    pinned: jsonb("pinned").$type<string[]>().notNull().default([]),
    createdAt: now("created_at"),
    /** Erased: the key stays so the journal still resolves it, nothing of the person does. */
    erasedAt: timestamp("erased_at", { withTimezone: true }),
    /** Restricted instead of erased while a period of keeping runs (YYYY-MM-DD): hidden, and erased when it ends. */
    restrictedUntil: text("restricted_until"),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("contacts_ws_key").on(t.workspaceId, t.key), index("contacts_ws_org").on(t.workspaceId, t.orgKey)],
);

/** What finds a contact: email, phone, domain, handle, or the key of a contact merged into it (alias). One per workspace. */
export const contactIds = pgTable(
  "contact_ids",
  {
    workspaceId: ws(),
    kind: text("kind").notNull(),
    value: text("value").notNull(),
    contactKey: text("contact_key").notNull(),
    /** The address and the number shown first. */
    primary: boolean("primary").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.kind, t.value] }), index("contact_ids_ws_contact").on(t.workspaceId, t.contactKey)],
);

/**
 * What stands for an email address or a phone number in the journal's key index: a random
 * token, found by a keyed digest of the identifier. The journal never holds the identifier as a key; erasing a
 * person takes their rows out of here, so their identifiers no longer find anything, not even for the workspace.
 */
export const refTokens = pgTable(
  "ref_tokens",
  {
    workspaceId: ws(),
    kind: text("kind").notNull(),
    digest: text("digest").notNull(),
    token: text("token").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.kind, t.digest] }), uniqueIndex("ref_tokens_ws_token").on(t.workspaceId, t.token)],
);

/**
 * One data key per person (a contact's key), made on first use: what the journal holds about them is sealed with
 * it. Erasing them destroys the key (`key` set to null, `erasedAt`), and the sealed text can never be read again,
 * while the chain over it still verifies.
 */
export const subjectKeys = pgTable(
  "subject_keys",
  {
    workspaceId: ws(),
    subject: text("subject").notNull(),
    /** The data key, sealed with the server's secret (`secretbox`). Null once erased. */
    key: text("key"),
    createdAt: now("created_at"),
    erasedAt: timestamp("erased_at", { withTimezone: true }),
    /** Restricted instead of erased while a period of keeping runs: hidden, and erased when it ends. */
    restrictedUntil: text("restricted_until"),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.subject] })],
);

/**
 * One data key per journal entry that carries free text (a reason, a message, a document's text): one text may name
 * several people, so it is not sealed per person. Shredding the key removes that one text and leaves the chain whole.
 */
export const entryKeys = pgTable(
  "entry_keys",
  {
    workspaceId: ws(),
    id: text("id").notNull(),
    /** The entry it belongs to; set right after the entry is written. */
    journalId: bigint("journal_id", { mode: "number" }),
    key: text("key"),
    createdAt: now("created_at"),
    shreddedAt: timestamp("shredded_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.id] }), index("entry_keys_ws_entry").on(t.workspaceId, t.journalId)],
);

/** The main character of one customer journey, the same in every scene of it (`journeys.cast`). */
export type JourneyCast = {
  who: string; look: string; world: string;
  /** The others who come back in several pictures (a partner, a colleague, a dog), each with how they always look. */
  others?: string;
};

/**
 * A customer journey: one side's story with the company, told by one main character. Most companies have one;
 * a marketplace or a business with partners has one per side (the guest, the restaurant, the courier). The
 * template only suggests stages; what is told is free. The key never changes.
 */
export const journeys = pgTable(
  "journeys",
  {
    id: id(),
    workspaceId: ws(),
    key: text("key").notNull(),
    /** Its place among the company's journeys, from 0. */
    position: integer("position").notNull(),
    /** Whose story it is, as the human calls it: "The customer", "The restaurant". */
    name: text("name").notNull(),
    /** The library template its stages are suggested from (`JOURNEY_TEMPLATES`), or "free". */
    template: text("template").notNull().default("free"),
    /** The main character every picture shows; null until someone described them. */
    cast: jsonb("cast").$type<JourneyCast>(),
    /**
     * A way in: the stage of another journey this short journey leads into (one reason people come, told up to
     * where they meet the company). Null for a journey of its own (a side of the business).
     */
    leadsInto: text("leads_into"),
    createdAt: now("created_at"),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("journeys_ws_key").on(t.workspaceId, t.key)],
);
/** One moment of a stage, as one would draw it: the questions a storyboard asks. Every field may be empty. */
export type JourneyScene = { where?: string; doing?: string; with?: string; says?: string; sees?: string };

/**
 * The stages a customer goes through before and after buying, in order: the customer journey ("Kundenweg",
 * a stage is a "Station"). The same structure for every kind of business: the scene (one moment, as one
 * would draw it), what the customer needs at this stage, what the company offers, the signal that shows they
 * moved on and how strong that signal is, what holds them back, and the KPI that measures the stage into the
 * next one. Its picture is the newest raster file with its key (`stage`). Objects of any contract belong to a
 * stage by carrying its key in a field `stage` (`SHARED_REF_PATHS`). The key is the stage's name in the
 * journal and never changes.
 */
export const journeyStages = pgTable(
  "journey_stages",
  {
    id: id(),
    workspaceId: ws(),
    key: text("key").notNull(),
    /** The journey it belongs to (`journeys.key`). A stage's key is unique across all of a company's journeys. */
    journeyKey: text("journey_key").notNull(),
    /** Its place in its journey, from 0; kept without gaps. */
    position: integer("position").notNull(),
    name: text("name").notNull(),
    /** The moment the customer is in at this stage, as a scene one could draw. */
    scene: jsonb("scene").$type<JourneyScene>().notNull().default({}),
    /** What the customer needs at this step. */
    need: text("need").notNull().default(""),
    /** What the company offers at this step. */
    offer: text("offer").notNull().default(""),
    /** What shows that the customer has moved on to the next step. */
    signal: text("signal").notNull().default(""),
    /** What that signal says to sales: interest, contact or buying. Empty while not said. */
    signalStrength: text("signal_strength").notNull().default(""),
    /** What holds the customer back here. */
    holdsBack: text("holds_back").notNull().default(""),
    /** The KPI that measures the step into the next one, by key: the one the paths are worked out with. */
    kpiKey: text("kpi_key"),
    /** Further KPIs watched at this step (reach, cost per lead, rate of a form), by key; as many as it needs. */
    kpiKeys: jsonb("kpi_keys").$type<string[]>().notNull().default([]),
    /** Whether the step is seen in real customers or only assumed so far. */
    evidence: text("evidence").notNull().default("assumed"), // assumed | seen
    /** When the human looked at the stage's scene and said it fits; null while nobody has. */
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: now("created_at"),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("journey_stages_ws_key").on(t.workspaceId, t.key)],
);

/**
 * Where a KPI should stand in a given month, in three scenarios: worst, base and best. Together they are its
 * path, worked out backwards from where the company wants to be. Set by the human, proposed by the co-founder.
 */
export const kpiTargets = pgTable(
  "kpi_targets",
  {
    id: id(),
    workspaceId: ws(),
    kpiId: uuid("kpi_id").notNull(),
    /** The month, as YYYY-MM. */
    period: text("period").notNull(),
    scenario: text("scenario").notNull(), // worst | base | best
    value: doublePrecision("value").notNull(),
  },
  (t) => [uniqueIndex("kpi_targets_ws_kpi_period").on(t.workspaceId, t.kpiId, t.period, t.scenario)],
);

/**
 * A team member the platform runs itself, with the human's own key at a model provider: how to reach the
 * model, what it costs, how far a run may go and which web hosts it may read. Set by the human alone. The key
 * is sealed (`secretbox`), never shown again and never leaves the server.
 */
export const workers = pgTable(
  "workers",
  {
    id: id(),
    workspaceId: ws(),
    roleKey: text("role_key").notNull(),
    /** The wire format: `openai` for every OpenAI-compatible API, `anthropic` for the Messages API. */
    api: text("api").$type<"openai" | "anthropic">().notNull(),
    baseUrl: text("base_url").notNull(),
    model: text("model").notNull(),
    /** Sealed with `secretbox`; empty for a worker on the platform's key, which never holds one of its own. */
    keySealed: text("key_sealed"),
    /**
     * Who pays: `own` (the human's key, booked as expenses of the category ai) or `platform` (the platform's key,
     * paid in credits at the level of `tier`).
     */
    source: text("source").$type<"own" | "platform">().notNull().default("own"),
    tier: text("tier").$type<"intern" | "specialist" | "senior">(),
    /** For a worker on credits: the most one run may cost, in credits. */
    maxCredits: integer("max_credits"),
    /** What a million tokens cost, in the workspace's money, as the human typed it. */
    priceIn: doublePrecision("price_in").notNull(),
    priceOut: doublePrecision("price_out").notNull(),
    maxSteps: integer("max_steps").notNull(),
    maxCost: doublePrecision("max_cost").notNull(),
    /** Hosts it may read with web_read; ["*"] for any public page. */
    webHosts: jsonb("web_hosts").$type<string[]>().notNull().default([]),
    updatedBy: text("updated_by").notNull(),
    createdAt: now("created_at"),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("workers_ws_role").on(t.workspaceId, t.roleKey)],
);

/**
 * One run of a worker on one handover: the conversation with the model, step by step, so a run can stop and
 * go on anywhere; what it cost; and while it waits, the question it waits on. A lease keeps two servers from
 * running the same step.
 */
export const workerRuns = pgTable(
  "worker_runs",
  {
    id: id(),
    workspaceId: ws(),
    roleKey: text("role_key").notNull(),
    taskId: uuid("task_id").notNull(),
    status: text("status").$type<"running" | "waiting" | "done" | "failed" | "stopped">().notNull(),
    messages: jsonb("messages").$type<unknown[]>().notNull().default([]),
    steps: integer("steps").notNull().default(0),
    questions: integer("questions").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    cost: doublePrecision("cost").notNull().default(0),
    /** The expense that holds what the run may cost, set to what it did cost when it ends. */
    expenseKey: text("expense_key"),
    /** How the run is paid: by an expense (own key) or in credits (the platform's key), and the credits it took. */
    paid: text("paid").$type<"expense" | "credits">().notNull().default("expense"),
    credits: integer("credits").notNull().default(0),
    /** The question it waits on, while it waits. */
    waitingOn: uuid("waiting_on"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    reason: text("reason"),
    startedAt: now("started_at"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("worker_runs_ws_task").on(t.workspaceId, t.taskId), index("worker_runs_status").on(t.status, t.leaseUntil)],
);

/**
 * A conversation with the advisor: the platform's own assistant that knows how the platform is meant to be
 * used, looks at what is set up, answers the human's questions and proposes corrections, each run only after
 * the human's yes (`core/advisor.ts`). It thinks on the platform's key, so what it costs is ours and is counted
 * per day in `advisor_usage`. While it waits for a yes, the call it wants to make is `pending`.
 */
export type AdvisorStepLog = { at: string; model: string; ms?: number; tokensIn?: number; tokensOut?: number; cost?: number; cut?: boolean; error?: string };

export const advisorChats = pgTable(
  "advisor_chats",
  {
    id: id(),
    workspaceId: ws(),
    messages: jsonb("messages").$type<unknown[]>().notNull().default([]),
    /** What the conversation is for: null for questions about the platform, "coach" for working out the customer journey. */
    mode: text("mode"),
    /** Each model step as it ran: when, which model, whether it was cut off, how long it took, what it cost, or the error. */
    steps: jsonb("steps").$type<AdvisorStepLog[]>().notNull().default([]),
    /** The human reported a problem with it: from then on the operator may read it, and only then. */
    reportedAt: timestamp("reported_at", { withTimezone: true }),
    reportNote: text("report_note"),
    /** The one change it wants to make, held until the human runs or declines it. */
    pending: jsonb("pending").$type<{ id: string; name: string; args: Record<string, unknown> } | null>(),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    /** What it cost us, in US dollars at the provider's prices. */
    cost: doublePrecision("cost").notNull().default(0),
    createdAt: now("created_at"),
    updatedAt: now("updated_at"),
  },
  (t) => [index("advisor_chats_ws").on(t.workspaceId, t.updatedAt)],
);

/** What the advisor cost per workspace and day, in tokens and in US dollars: the brake per package reads it. */
export const advisorUsage = pgTable(
  "advisor_usage",
  {
    workspaceId: ws(),
    day: text("day").notNull(),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    cost: doublePrecision("cost").notNull().default(0),
    calls: integer("calls").notNull().default(0),
    /** Thorough checks begun that day, braked per package (`Plan.advisorChecks`). */
    checks: integer("checks").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.day] })],
);

/** Where one thing the advisor thought ahead about stands. `none`: it found nothing worth proposing; `seen`: advice the human took note of; `broke`: run with the human's yes, and the change was refused. */
export type HintStatus = "thinking" | "ready" | "none" | "failed" | "running" | "done" | "broke" | "declined" | "seen" | "undone";

/**
 * What the advisor worked out ahead for one problem the office found (`core/ops/ahead.ts`): thought about once,
 * shown where the problem is, run only with the human's click. A row stays open while its problem stands
 * (`closedAt` null); `gone` says it closed because the problem went away. Kept to count what the thinking brings.
 */
export const advisorHints = pgTable(
  "advisor_hints",
  {
    id: id(),
    workspaceId: ws(),
    /** The problem (`OfficeFinding.key`), and what it looked like when it was thought about: a different look is thought about anew. */
    key: text("key").notNull(),
    look: text("look").notNull(),
    title: text("title").notNull(),
    finding: jsonb("finding").$type<Record<string, unknown>>().notNull(),
    status: text("status").$type<HintStatus>().notNull().default("thinking"),
    text: text("text").notNull().default(""),
    /** The one change it proposes, exactly as it will run; null for advice only the human can follow. */
    call: jsonb("call").$type<{ name: string; args: Record<string, unknown> } | null>(),
    /** Whether the advisor ran it by itself (`workspaces.advisorAhead` "auto"), and what is needed to take the change back; null when it cannot be. */
    auto: boolean("auto").notNull().default(false),
    undo: jsonb("undo").$type<Record<string, unknown> | null>(),
    /** What it cost us, in US dollars at the provider's prices. */
    cost: doublePrecision("cost").notNull().default(0),
    createdAt: now("created_at"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    gone: boolean("gone").notNull().default(false),
  },
  (t) => [uniqueIndex("advisor_hints_open").on(t.workspaceId, t.key).where(sql`${t.closedAt} is null`), index("advisor_hints_ws").on(t.workspaceId, t.createdAt)],
);

/**
 * A link for one handover by hand, which the human gives to the AI they carry it to: behind it that AI reads the
 * handover and its material and may hand in its answer. Its token is the secret (hashed for lookup, sealed to be
 * shown again); it holds only while the handover is open, until it runs out and until it is revoked.
 */
export const handoverLinks = pgTable(
  "handover_links",
  {
    id: id(),
    workspaceId: ws(),
    itemId: uuid("item_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    tokenSealed: text("token_sealed").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
    createdBy: text("created_by").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [index("handover_links_ws_item").on(t.workspaceId, t.itemId)],
);

/**
 * What the co-founder mirrored from the AI it runs in (or another tool the company's work lives in), one row per
 * piece there: where it lives, what it is there, what it became here, and how the two compared at the last check
 * (`mirrorCheck`). The hashes are the platform's own: SHA-256 over the normalised text the agent delivered from
 * there and over the text kept here, so "word for word" is measured, never taken on the agent's word. The texts
 * themselves are not kept here: what is mirrored lives in its object, and each check is one journal entry.
 */
export const mirrors = pgTable(
  "mirrors",
  {
    id: id(),
    workspaceId: ws(),
    /** Where it lives, as the agent names it: "Grok", "Notion". */
    livesIn: text("lives_in").notNull(),
    /** What it is there (`MIRROR_KINDS`): routine, bot, task, procedure, connector, memory, project, page, file, other. */
    kind: text("kind").notNull(),
    /** Its name there. */
    name: text("name").notNull(),
    /** Its own id there, as `import_batch` was given it: a second import of the same piece finds it by this. */
    externalId: text("external_id"),
    link: text("link").notNull().default(""),
    /** What it became here (`MIRROR_TARGETS`) and that object's id or key; null while it is not mirrored yet. */
    target: text("target"),
    targetKey: text("target_key"),
    sourceHash: text("source_hash"),
    localHash: text("local_hash"),
    /** in_step | differs | missing_here | present (no text compared) | gone_there (no longer named there) | truncated (delivered cut) | maybe_truncated (exactly a round length) | text_missing (a routine whose prompt could not be read). */
    state: text("state").notNull(),
    /** While it differs: the first line where there and here part, as the last mirror_check found it (cut short). */
    difference: jsonb("difference").$type<{ line: number; there: string; here: string }>(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    createdAt: now("created_at"),
    updatedAt: now("updated_at"),
  },
  (t) => [uniqueIndex("mirrors_ws_piece").on(t.workspaceId, t.livesIn, t.kind, t.name)],
);

/**
 * A room: where the team keeps each other up to date, hung on what the company already has.
 * One team room per company (`on_kind` team, `on_key` empty) and one per project; made on the first line written to
 * it, never by a button. Only who is mentioned is woken, unless the room is set to wake everyone (`wake` all).
 */
export const rooms = pgTable(
  "rooms",
  {
    id: id(),
    workspaceId: ws(),
    /**
     * What the room hangs on: the team, a project, a contact, or nothing (`free`, a room the founder or co-founder made,
     * its own id as key), or two members talking to each other (`pair`, "Unter euch": their keys in order joined by `+`;
     * only the two write there, the founder reads along).
     */
    onKind: text("on_kind").$type<"team" | "project" | "contact" | "free" | "pair">().notNull(),
    onKey: text("on_key").notNull().default(""),
    /** A name given when the room was made; a free room always has one. */
    title: text("title"),
    /** Who is in it, by key (members, `cofounder`); null for everyone. The founder is in every room. */
    members: jsonb("members").$type<string[]>(),
    wake: text("wake").$type<"mentions" | "all">().notNull().default("mentions"),
    /** The number of the last line: lines are numbered without gaps, the next is this plus one. */
    lastSeq: integer("last_seq").notNull().default(0),
    /** The room's board ("Tafel"): a text document of what was agreed, what is open and what comes next, made on first use (`roomBoard`). */
    boardId: uuid("board_id"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: now("created_at"),
  },
  (t) => [uniqueIndex("rooms_ws_on").on(t.workspaceId, t.onKind, t.onKey)],
);

/**
 * One line of a room: only its number and who it names. Its text is the journal entry it points at (`room.posted`,
 * sealed as free text), so erasure, shredding and backup treat it as every entry.
 */
export const roomLines = pgTable(
  "room_lines",
  {
    workspaceId: ws(),
    roomId: uuid("room_id").notNull(),
    seq: integer("seq").notNull(),
    journalId: bigint("journal_id", { mode: "number" }).notNull(),
    actor: text("actor").notNull(),
    /** The team member who wrote it, by key; empty for the co-founder and the founder. */
    roleKey: text("role_key"),
    /** Who it names: member keys, `cofounder`, `founder`. */
    mentions: jsonb("mentions").$type<string[]>().notNull().default([]),
    /** The line it answers: always the first line of its thread, so a thread is one level deep. */
    replyTo: integer("reply_to"),
    /** Whom the line woke, by key (members, `cofounder`): what the room shows as "woken, has read, answered". */
    woken: jsonb("woken").$type<string[]>().notNull().default([]),
    /** Who acknowledged it with a tick instead of a line, by key (`room_ack`). */
    acks: jsonb("acks").$type<string[]>().notNull().default([]),
    /** On the first line of a thread: when it was closed as done (`roomThreadClose`); no reply follows. */
    threadClosedAt: timestamp("thread_closed_at", { withTimezone: true }),
    /** The task made from this line, if one was. */
    taskId: uuid("task_id"),
    /** A guest's line (an invited person's AI, in a room on a contact): the delivery it was stored as first. */
    rawItemId: uuid("raw_item_id"),
    at: now("at"),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.roomId, t.seq] })],
);

/** How far each reader has read a room: an access by its id, the founder as `founder`. Never backed up: accesses are not. */
export const roomReads = pgTable(
  "room_reads",
  {
    workspaceId: ws(),
    roomId: uuid("room_id").notNull(),
    reader: text("reader").notNull(),
    seq: integer("seq").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.roomId, t.reader] })],
);

/**
 * What an AI's application subscribed to through MCP events (the `events/subscribe` of ChatGPT's profile and the
 * extension `io.modelcontextprotocol/events`): an access asks to be told of one kind of event at a callback address
 * of its own application, and the platform POSTs there when a nudge of that kind is due (`nudgeAfterCommit`). One row
 * per access, event name, arguments and address; its id is derived from them, so subscribing again is the same row
 * (refreshed). The signing secret is sealed. Left out of backups like the accesses it belongs to.
 */
export const eventSubscriptions = pgTable(
  "event_subscriptions",
  {
    id: text("id").primaryKey(),
    workspaceId: ws(),
    accessId: uuid("access_id").notNull().references(() => agentTokens.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    arguments: jsonb("arguments").$type<Record<string, unknown>>().notNull().default({}),
    url: text("url").notNull(),
    secretSealed: text("secret_sealed").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: now("created_at"),
    refreshedAt: now("refreshed_at"),
  },
  (t) => [index("event_subscriptions_ws_access").on(t.workspaceId, t.accessId)],
);
