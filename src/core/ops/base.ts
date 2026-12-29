import { isDeepStrictEqual } from "node:util";
import { type FormField, parseAnswers as parseFormAnswers, FormError } from "../forms";
import { type Locale } from "@/i18n/locales";
import { messages } from "../messages";
import { type ToolProfile } from "../tool-profile";
import { type Ref } from "../refs";
import { type AccessScope } from "../access-scope";
import { atomic } from "@/db";
import Ajv from "ajv";
import { createHash } from "node:crypto";

function parseAnswers(fields: FormField[], raw: Record<string, unknown>, locale?: Locale) {
  try {
    return parseFormAnswers(fields, raw, messages(locale));
  } catch (e) {
    throw e instanceof FormError ? new OpsError(e.message) : e;
  }
}

/**
 * Who acts, for which workspace. `reason` is why, in the actor's words; `because` is what the action follows
 * from (the approval a human gave). Both are written into every journal entry the action produces.
 */
/** `accessId` is set for an agent: the access (`agent_tokens`) it called with. */
export type Ctx = { workspaceId: string; actor: string; locale?: Locale; readOnly?: boolean; roleKey?: string; /** The core profile and the groups it opened (`src/core/tool-profile.ts`); none = every tool. */ tools?: ToolProfile; reason?: string; because?: Ref; accessId?: string; /** A worker the platform runs: offered only `WORKER_TOOLS`. */ worker?: boolean; /** The handover a worker runs on: what it may read and change is what hangs on it. */ task?: string; /** The advisor: offered only what `advisorOffers` allows. */ advisor?: boolean; /** The operator's support, reading a company its owner opened: offered only what `supportOffers` allows. */ support?: boolean; /** An access the human narrowed to some areas: offered only their tools, and only reading (`access-scope.ts`). */ scope?: AccessScope };
const msg = (ctx: Ctx) => messages(ctx.locale);

export class OpsError extends Error {}

/**
 * An action of the business layer: what it changes and the journal entries it writes are committed together, or
 * nothing is (`atomic`). A refusal (`OpsError`) keeps what was written before it, because a refusal may itself be
 * a fact for the journal (a rule that stopped the work); any other error rolls the whole action back. An action
 * called by another one takes part in its transaction. Work that waits on the outside world (a mail provider, a
 * download, file storage) is not done inside one, so no transaction is held open while it waits.
 */
const act =
  <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
  (...args: A): Promise<R> =>
    atomic(() => fn(...args), (e) => e instanceof OpsError);

const ajv = new Ajv({ allErrors: true, strict: false });
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

// Used by the other parts of the business layer; not part of what ops.ts exports.
/** Whether two stored values say the same; the order of their fields and fields left undefined do not count. */
export const sameData = (a: unknown, b: unknown) => isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)));

export { act, ajv, hash, msg, parseAnswers };
