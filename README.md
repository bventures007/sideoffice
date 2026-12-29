# SideOffice

An office for a small company whose work is done by AI agents. You bring your own AI; SideOffice gives it a place to work and
gives you the say.

- **A desk** with what needs your decision. Your agents do the work, and what is beyond your rules waits for your yes.
- **What the company knows:** plan, goals, tasks, contacts, knowledge, skills and documents, the same for every AI you connect.
- **Rules and budgets** that hold for every agent.
- **A journal** of everything that was done, by whom and why. It is only ever added to, and later changes to it show.

SideOffice does not contain an AI. Yours connects over [MCP](https://modelcontextprotocol.io) and works with its own subscription.
The web interface is in English and German.

## Start

You need Docker with Compose (2.24 or newer) and about 4 GB of memory for the build.

```bash
git clone https://github.com/bventures007/sideoffice sideoffice
cd sideoffice
./docker/start.sh
```

It asks for your email address, builds and starts everything, and prints your password. Then open <http://localhost:3000>.

**Keep a copy of `docker/.env`.** Without the `SECRETS_KEY` in it, the sealed parts of your data cannot be read, not even from a backup.

Settings, https, connecting an AI, more accounts, updates, backup and restore: [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md).

## What runs on your server

The app and a PostgreSQL database, both in Docker. No limits by package, no visit statistics, no account anywhere else. It talks to
other services only where you set them up or connect them, such as your AI, a mailbox, WhatsApp, a tunnel or a key for the built-in advisor.

## Not there yet

- Several people signed in to one company. Each account has its own.
- The phone app: it works with the hosted service only. Use the browser on your phone.
- Finished images: the first start builds SideOffice on your machine.

## Working on it

```bash
pnpm install
DEV_AUTH=1 pnpm dev
```

This needs Node.js 22 and pnpm, and no database: one is built in for development. Then `pnpm test`, `pnpm typecheck` and
`pnpm lint`. How the code is built and which rules it keeps: [CLAUDE.md](CLAUDE.md).

## Contributing

Reports and ideas are welcome. Code from others needs a short agreement first: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

SideOffice is free software under the GNU Affero General Public License, version 3: [LICENSE](LICENSE). If you change it and let others use
your version over a network, you must offer them its source code. The name and the logo are not part of the licence:
[TRADEMARK.md](TRADEMARK.md). What SideOffice uses from others: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
