# Rule 44: A server of one's own.

Part of the architecture rules in `CLAUDE.md`. The agent reads it only when the work touches it.

44. **One code, and one switch: `SELF_HOST=1` (`selfHost`, `src/core/self-host.ts`).** Without it nothing differs from the
cloud. It is read on the server, at runtime, never as `NEXT_PUBLIC_…` and never in client code: a component gets what
follows from it as a prop. How it is run stands in `docs/SELF-HOSTING.md`.

**The image lives in `docker/`, never in the root.** Railway builds from a `Dockerfile` in the root by itself, and a
`.dockerignore` there could change what its build sees; either would change the cloud. `docker/start.sh` makes
`docker/.env` with fresh secrets (ignored by git; the root's `.env` is committed and holds the cloud's Firebase
configuration, so it never goes into the image).

**Sign-in** (`src/core/ops/logins.ts`, table `logins`): the owner's account, `LOGIN.owner`, comes from `SELF_HOST_ADMIN_EMAIL` and
`SELF_HOST_ADMIN_PASSWORD` and is made or brought in line by `loginSetup` before the server answers anybody
(`selfHostStart`, called by `src/instrumentation.ts`); a wrong setting stops the start. So does a database that does not answer within a minute
(`dbReady` tries again until then): the process ends, and Docker starts it anew. No open set-up page and no registration: anyone else
comes in by a link the owner makes under Settings › Company (`loginInvite`, a week, once, kept as a hash and shown once, as
there may be no mail server) and sets a password with it (`/login/set/<code>`, `loginAccept`). Each person has a company of
their own. `loginClose` voids password and link and pauses the person's companies (`accountPause`), so their AIs stop too;
nothing is deleted, and a new link opens it again. Only the owner makes, sees and closes them, journalled in the owner's
company (`login.invited`, `login.closed`). Passwords are
hashed with scrypt; a try is counted before the password is looked at (`loginCheck`), and after `LOGIN.free` wrong ones
one waits. A changed password ends the sessions from before (`loginHolds`, asked in `getUser`). `loginCheck` knows nothing
of cookies, so the phone app gets a token by the same check. **Firebase is refused outright**
(`userFromFirebaseToken`): whoever has an account in the cloud's project would otherwise get in. Cookies need https unless
`APP_URL` says http (`secureCookies`).

**The phone app** signs in with `/api/app/session` (`loginPhone`, table `login_tokens`, kept as a hash): one official app for the
cloud and every server, never one per server. The token ends with signing out, `LOGIN.phoneDays` without being opened, and
like every session with a new password or a closed account (`loginPhoneUser`), which also ends the pushes to that phone
(`loginPhonesHeld`). Its GET tells anyone that a SideOffice is here and what its door can do (`APP_API`; raise it when the app
needs something new, and `SERVER_NEEDS` in `mobile/` with it), so the app sends a password only to a SideOffice of someone's
own and says when it is too old. Deleting the account wants a sign-in of the last five minutes, as Firebase does in the
cloud. Pushes go straight from the server through Expo, which takes them without a key while "Enhanced security for push" stays
off in the Expo project: switched on, it would silence every self-hosted server. `APP_PUSH=off` sends none.

**No packages:** `effectivePlan` answers one without an end (`Infinity`, in JSON `null`: no limit), so every gate, the
credits, the advisor's allowance and the mail quota follow from one place; `proOffer` is null, credits are not booked, no
trial begins. A new limit reads its amount from the package, or it would hold here too. **Files** may lie on the local
disk (`FILES_DIR`). **The clock** (`src/core/clock.ts`) calls what the cloud's schedulers call from outside, a beat only
once the one before is over; a new tick goes into `platformTick`.

**Nothing of the cloud shows:** no `Analytics`, no terms to accept, no landing page, prices or legal texts (`src/proxy.ts`
leads there to the desk; the help and the library stay, without packages: `src/docs/index.ts`), no feedback, no link to the
phone app's stores yet, no advisor without a key. A new link to the operator, a store or a price asks `selfHost`.

**Backup of the whole server** (`docker/backup.sh`, `docker/restore.sh`): database and files in one archive, without
`SECRETS_KEY`, but with a mark of it, so a restore under another key is refused. A restore reads everything in beside what is
there, swaps, and swaps back when the server does not start with it. It is not a company's backup (rule 25).

**An AI in the cloud needs a public https address.** Where the page was opened under another (`outOfReach`, `src/core/out-of-reach.ts`),
the connect guide shows what is missing (tunnel, domain) and the agents on a computer of their own instead of its steps (`noCloudAi`).

**Version.** `docker/start.sh` hands the commit to the build, which writes `build-info.json` as the cloud's deploy job does (`src/lib/build.ts`).

**Settings** are explained in `docker/.env.example`; a new one a self-hosted server can use goes there as well as into the root's `.env.example`.

**Help.** A section true only in the cloud, or only on a server of one's own, carries `only` in `src/docs/` ("cloud", "own").

**Link to the source** (`sourceUrl`, `SOURCE_URL`; unset it is the public repository, set but empty there is none): shown on the sign-in page, in the account menu and in the footer once an address is
set, in the cloud as well, where it also opens the page `/open-source` (rule 22); nothing without one.
