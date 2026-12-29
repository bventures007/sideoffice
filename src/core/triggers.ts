/** What makes a skill run: the clock, something arriving, or someone asking for it. */
import { z } from "zod";
import { recurrence } from "./schedule";

export const trigger = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("schedule"), recurrence }),
  z.object({ kind: z.literal("event"), sources: z.array(z.string().min(1).max(40)).max(10).nullable().describe("raw data sources this skill handles, e.g. [\"email\"]; null = everything that arrives") }),
  z.object({ kind: z.literal("manual") }),
]);
export type Trigger = z.infer<typeof trigger>;

/** Does a skill with this trigger handle raw data from the given source? */
/** A source named after its system with a number ("shopify-2") is handled by a skill that names the system. */
export const handles = (t: Trigger | null | undefined, source: string) => t?.kind === "event" && (t.sources === null || t.sources.some((s) => s === source || source.startsWith(`${s}-`)));
