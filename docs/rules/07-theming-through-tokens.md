# Rule 7: Theming through tokens.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

7. **Theming through tokens.** Colours only via the tokens in `src/app/globals.css` (`bg`, `panel`, `line`, `ink`,
`mute`, `accent` (ink: what to press is black on white; what is live or at work is `ok`, green), `on-accent`, `danger`, for a state `ok` and `warn`, `mine`/`on-mine` for what the human wrote in the conversation (a quiet surface a step off the background in both themes, never a block in the opposite colour), and `cal-1` to `cal-6` to tell team
members apart in the timetable), each defined for light and dark. The public wordmark and favicon use the pulse cut out of a mint square
(`PublicMark`, `icon.svg`). The signed-in web app keeps its green line on a dark tile. The phone uses the public cutout and light and dark tokens from `mobile/src/theme.ts`, following the system unless pinned in the profile. No hard-coded colours in components. The landing
page, the other story pages and "How it works" share `home.css`, with the story layout and its tokens in `story-site.css` (the other public pages in `landing.css`, the coaches page in
`coaches/base.css`); each has a light and a dark set, switched the same way as the app (system preference unless a theme
is pinned), and the drawn screens on it follow. The light set is not the dark one recoloured: nothing glows on white, so there mint is a surface (washes, icon tiles, the pale section ground) with ink on it, and cards are white with a soft shadow. The story demo phone stays dark and the AI chat examples keep their light look.
