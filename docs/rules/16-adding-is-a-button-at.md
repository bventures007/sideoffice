# Rule 16: Adding is a button at the top right, where a human has a reason to add (rule 39).

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

16. **Adding is a button at the top right, where a human has a reason to add (rule 39).** Where it is the human's
to add something, the page header carries a
`NewDialog` (`src/components/NewDialog.tsx`) with the form inside; no open forms at the bottom of pages.
Every page takes its header from `Page` (`src/components/ui.tsx`) instead of building one: the button
that adds is the only thing on the right. Whatever switches the view (a period, a month, week or month)
stands in a row below the header, moving through time on the left and the choice of view on the right.
That row is `Toolbar` (`src/components/ui.tsx`): what narrows the content on the left, `ViewSwitch`
(`src/components/ViewSwitch.tsx`) on the right. The views of one page share one frame (rule 28): the same width,
the same header and the same row, so title and switch stand still and only the content changes.
A page made of distinct parts (Connections) carries the button at the head of the part it adds to instead.
`ActionForm` closes the dialog on success; pass `stay` where several things are added in a row.
