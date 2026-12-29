# Rule 41: A coach prepares a company and keeps a seat in it.

Part of the architecture rules in `CLAUDE.md`. Moved here word for word so the agent reads it only when the work touches it.

41. **A coach prepares a company and keeps a seat in it.** A coach is a person the operator added on `/admin` (`coaches`,
`coachAdd`/`coachRemove`, by a vouched address, like support people; `coachOf`). On `/coach` the
coach prepares a company for someone who has no account yet (`coachClientCreate`: a company owned by nobody,
`pending-<seat>` like the sandbox's `play-`, a seat in `coach_seats` with the link's code hashed for lookup and sealed to
be shown again, never journalled, `COACH.inviteDays`; journalled `coach.prepared`) and works in it fully as
`human:<name>` (cookie `COACH_COOKIE`, `requireWorkspace` returns `coach`). The coach sends the link (`/join/<code>`)
themselves; only the address it was made for, vouched for, takes it over (`coachInviteRefusal`), and only into a new
account: an own company that holds nothing yet (`accountIsNew`) is erased first, one that holds something is never
replaced (`coachJoin`). Taking over (`coachTakeOver`, journalled `coach.taken_over`) makes it the person's (trial starts)
and is their yes to the coach keeping the areas shown on the page (`COACH_AREAS`: sparring to write, plan and rules,
tasks, KPIs and the journey to read): an invitation (rule 24) for the coach's address narrowed to those areas and
marked `coach: true`, whose access also writes the sparring tools (`COACH_WRITES` in `scopeWrites`), so the coach's own
AI connects through the ordinary consent flow. On the web the coach then reads read-only as `coach:<name>`, only on the
pages of those areas (`coachPages`, checked against the `x-path` header the proxy sets, the sidebar's `only`), and
writes sparring through `requireSparring`. Only the founder changes the areas (`coachSeatAreas`, journalled
`coach.areas_set` with `before`, the invitation and its access kept in step; the generic scope forms refuse a coach's)
or ends the seat (`coachSeatEnd`, `coach.ended`, the invitation revoked), under AI & access. A coach removes only a
company nobody took over (`coachClientRemove`). A founder who already has a company invites a coach they know under AI &
access (`coachSeatInvite`, human only, by the coach's address; only a coach the operator added who signed in here once):
the seat is active at once with `COACH_AREAS` and the same invitation (`invitedByFounder`, journalled `coach.invited`),
and no welcome card follows, since nothing was prepared; the coach is told by one mail from the office (`mail.platformSend` from `office@<domain>` through the email worker, after commit, in the language of the coach's own company, never from a sandbox; the entry says `mailed`), the one mail the office sends to a person on its own. The operator makes an account a coach with one click on its row
in /admin, or by address in the section Coaches. Seats are no workspace's data to back up (`coach_seats` is erased with
the company and left out of backups); never let a seat widen beyond what the founder saw or set.
Once taken over, the founder's desk (and the first day, while there is no plan) greets them with what the coach
prepared (`coachWelcome`: entries the coach wrote before the taking over, the plan, the next planned sparring, what the
coach keeps; read off, never stored) until they say they saw it (`coachWelcomeSeen`, `coach.welcome_seen`).
A company without a coach sees on Sparring what a sparring with one is, and a button to get one only where the
operator set an address under /admin › Coaches (`coachContactSet`, `operator_settings`, an https page or mailto; no
journal, it belongs to no workspace), else where `COACH_CONTACT_URL` is set (`coachContact`, `src/core/coach-offer.ts`); the same address is behind "Become a coach" on the public page for coaches (`/coaches`, texts in `src/i18n/coaches-*.ts`), which the landing page's band "You do not have to learn it alone" and the footer link to. It names no revenue share in numbers while there is no payment.
