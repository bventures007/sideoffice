/** The public pages "<brand> with <AI>": which exist. Their texts are in `landing.withAi` of the dictionaries. */
export const WITH_AGENTS = ["grok", "claude", "chatgpt"] as const;
export type WithAgent = (typeof WITH_AGENTS)[number];
export const isWithAgent = (v: string): v is WithAgent => (WITH_AGENTS as readonly string[]).includes(v);
/** How each AI's app lays out a team: bots side by side, or projects with their chats. Decides the drawing. */
export const WITH_LOOK: Record<WithAgent, "bots" | "claude" | "chatgpt"> = { grok: "bots", claude: "claude", chatgpt: "chatgpt" };
