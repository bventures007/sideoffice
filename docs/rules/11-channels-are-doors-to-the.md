# Rule 11: Channels are doors to the desk, not chatbots.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

11. **Channels are doors to the desk, not chatbots.** WhatsApp (`src/core/channels.ts`, `src/core/whatsapp.ts`)
turns a human's message into a desk item and sends desk items and result reports back. The platform never
composes an answer itself; only fixed texts from `messages.ts`. All thinking stays with the connected agent.
