/**
 * The three stories the public pages tell (rule 23): each has a page of its own, so an ad leads to the one story it
 * promised. `control` is the landing page. Signing up from one of them carries its key in the address
 * (`/login?from=<key>`, then `/accept?from=<key>`), never in a cookie, and the new account remembers it
 * (`workspaces.story`), so the operator sees which story brings people in.
 */
export const STORIES = { control: "/", heartbeat: "/heartbeat", decide: "/decide" } as const;
export type Story = keyof typeof STORIES;
export const STORY_KEYS = Object.keys(STORIES) as Story[];
export const STORY_PARAM = "from";

/** A story key from outside (a query, a form), or null when it is none. */
export const storyOf = (value?: string | null): Story | null => (value && (STORY_KEYS as string[]).includes(value) ? (value as Story) : null);
