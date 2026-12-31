<h1 align="center">SideOffice</h1>

<p align="center"><b>The office for your AI agents. They do the work, you decide.</b></p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: AGPL-3.0" src="https://img.shields.io/badge/licence-AGPL--3.0-1f8a4c"></a>
  <a href="https://github.com/bventures007/sideoffice/actions/workflows/ci.yml"><img alt="Checks" src="https://github.com/bventures007/sideoffice/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="#start">Start</a> · <a href="docs/SELF-HOSTING.md">Guide</a> · <a href="https://sideoffice.ai">Hosted version</a> · <a href="https://github.com/bventures007/sideoffice/issues">Questions and ideas</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/desk-dark.webp">
  <img alt="The desk of an invented company: three decisions that wait, its figures and the heartbeat of its agents" src="docs/images/desk-light.webp">
</picture>

An office for a small company whose work is done by AI agents. You bring your own AI, such as Claude, ChatGPT or Grok; SideOffice
gives it a place to work and gives you the say.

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

It asks for your email address, builds and starts everything, and prints your password. Then open <http://localhost:3000>. On Linux Docker often wants
`sudo`; `docker/.env` and `docker/backups` then belong to root.

**Keep a copy of `docker/.env`.** Without the `SECRETS_KEY` in it, the sealed parts of your data cannot be read, not even from a backup.

Settings, https, connecting an AI, more accounts, updates, backup and restore: [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md).

## Hosted, or your own

| | [sideoffice.ai](https://sideoffice.ai) | Your server |
|---|---|---|
| Setting up | Sign in | Docker |
| Price and limits | By package, free to start | Free, no limits |
| Your data | With the service | On your server |
| Updates and backups | Done for you | One command each |
| Phone app | Yes | Yes, the same app |

A company can move between the two as one file, with its files and its whole journal.

## What runs on your server

The app and a PostgreSQL database, both in Docker. No limits by package, no visit statistics, no account anywhere else. It talks to
other services only where you set them up or connect them, such as your AI, a mailbox, WhatsApp, a tunnel or a key for the built-in advisor. Messages to the phone app
pass through Expo and Apple or Google; `APP_PUSH=off` ends that.

## Not there yet

- Several people signed in to one company. Each account has its own.
- Finished images: the first start builds SideOffice on your machine.

## Working on it

```bash
pnpm install
DEV_AUTH=1 pnpm dev
```

This needs Node.js 22 and pnpm, and no database: one is built in for development. Then `pnpm test`, `pnpm typecheck` and
`pnpm lint`. How the code is built and which rules it keeps: [CLAUDE.md](CLAUDE.md).

## Contributing

If SideOffice helps you, a star helps others find it. Reports and ideas are welcome. We do not take in code from others yet: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

SideOffice is free software under the GNU Affero General Public License, version 3: [LICENSE](LICENSE). If you change it and let others use
your version over a network, you must offer them its source code. The name and the logo are not part of the licence:
[TRADEMARK.md](TRADEMARK.md). What SideOffice uses from others: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
