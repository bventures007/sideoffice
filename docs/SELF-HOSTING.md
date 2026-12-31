# Running SideOffice yourself

One server, your own database and files. No package limits, no visit statistics, nothing of the cloud's.
This is the first version: see "Not there yet" before you rely on it.

## Start

You need Docker with Compose (2.24 or newer) and about 4 GB of memory for the build. In the repository:

```bash
./docker/start.sh
```

It asks for your email address, writes `docker/.env` with fresh secrets, builds the image, starts SideOffice and its
database, and prints your password. Then open <http://localhost:3000>. Is port 3000 taken? `WEB_PORT=3100 ./docker/start.sh`
the first time puts another one into `docker/.env`.

On Linux Docker often wants `sudo`. Then `docker/.env` and `docker/backups` belong to root: use `sudo` for `start.sh`,
`backup.sh` and `restore.sh` every time, and to read or edit those files.

**It did not start?** `docker compose logs web`, inside the folder `docker/`, says why. The password is in `docker/.env` from the
first moment on. If the database is late, SideOffice waits a minute for it and then starts over by itself.

Afterwards `docker compose up -d` and the other Compose commands work as well, inside the folder `docker/`.

## Settings (`docker/.env`)

| Variable | What it is |
|---|---|
| `SELF_HOST_ADMIN_EMAIL`, `SELF_HOST_ADMIN_PASSWORD` | The owner's account. The password needs at least 12 characters. |
| `APP_URL` | The address you open it under. |
| `SESSION_SECRET` | Signs the sessions. Changing it signs you out. |
| `SECRETS_KEY` | Opens what is sealed in the database: personal data and free text in the journal, stored keys. **Never change it.** |
| `POSTGRES_PASSWORD` | The database's. Set when the database is first made. |
| `DOMAIN`, `COMPOSE_PROFILES` | A public address with https, see below. |
| `SOURCE_URL` | Where your version's source can be had. Shows a link on the sign-in page, in the account menu and in the help's footer. |
| `APP_PUSH` | `off` sends nothing to phones, see "The phone app". |
| `WEB_PORT`, `WEB_BIND` | Port, and which network may reach it. By default only this machine. After a new port change `APP_URL` too. |

Everything else, such as `ADVISOR_KEY`, WhatsApp, Google or an S3 bucket, is optional and explained in `docker/.env.example`.
After a change run `./docker/start.sh` again: `docker compose restart` does not read the file anew.

**Keep a copy of `docker/.env` apart from your backups.** Without `SECRETS_KEY` the sealed parts of the database are
lost, also from a complete copy of it.

**Forgot the password?** Write a new one into `docker/.env` and run `./docker/start.sh`. This also ends every session
begun with the old one. Everyone else gets a new link from the owner (below). After five wrong tries one waits, up to a minute between two.

## Address and https

- **On this machine:** `http://localhost:3000`, as it comes.
- **In your own network:** `WEB_BIND=0.0.0.0` and `APP_URL=http://<address of the machine>:3000`. Without https the
  password travels readable through that network.
- **On the internet:** with a domain and https, as follows.

### Your own domain

You need a domain (or a subdomain) whose DNS entry points at this machine, and ports 80 and 443 open to it. In
`docker/.env`:

```
APP_URL=https://office.example.com
DOMAIN=office.example.com
COMPOSE_PROFILES=https
```

Then `./docker/start.sh`. A small web server (Caddy) comes up beside it, fetches the certificate, renews it, and sends
http on to https.

**You have a reverse proxy already?** Leave `DOMAIN` and `COMPOSE_PROFILES` out, set `APP_URL` alone and point the proxy at
`127.0.0.1:3000`. It has to pass on the address people opened, or an AI cannot sign in. For nginx:

```
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Host $host;
  proxy_set_header X-Forwarded-Proto https;
  proxy_buffering off;
  client_max_body_size 0;
}
```

`PUBLIC_HOST` is only for a server that answers under several names: with it, pages opened under another one move to this
one. Most need not set it.

## Connecting an AI

SideOffice has no AI of its own; you connect the one you use. After the first sign-in the desk asks which one and leads
you through it. This is what happens:

1. **The connector.** In Claude, ChatGPT or Grok add a custom connector (MCP) with the address
   `https://<your address>/api/mcp`. A page of your SideOffice opens; sign in and say yes. There is no key to copy.
2. **The first task.** The desk then gives you one sentence to paste into a chat with that AI. With it the AI sets up your
   desk: it puts in what it knows about you and your business and reports its work there from then on.

An AI in the cloud needs a public https address: your own domain (above), or the tunnel below. Open SideOffice under that
address before you connect; under `localhost` or an address of your own network it says so instead of showing the steps. An agent on a computer of
its own (Claude Code, Codex, OpenClaw) gets a prompt with address and key instead, under Settings › AI & access. On this
machine it reaches `http://localhost:3000/api/mcp` as well.

### Trying it out without a domain

```bash
./docker/start.sh --tunnel
```

This starts a free Cloudflare tunnel beside it and prints a public https address, and the one for your AI. While the
tunnel runs **anyone who knows the address reaches your sign-in page**, and everything passes through Cloudflare. The
address is a new one at every start, so it is for trying out and not for keeping. To end it, inside `docker/`:
`docker compose --profile tunnel rm -sf tunnel`.

## More accounts

Settings › Company, "Accounts on this server", seen by the owner alone. Type someone's email address, make a link and send
it to them; they set their password with it. It counts once, for 7 days, and leads to the address you have open yourself,
so open SideOffice under one they can reach before you make it.

Each person gets a company of their own. The app does not show you what is in it, but whoever runs the server holds its
database and keys and could read it. Two people cannot sign in to the same company.

Closing an account signs the person out and pauses their companies and AIs. Nothing is deleted; a new link opens it again.

## The phone app

The SideOffice app signs in here too: on its sign-in page "Sign in to your own server", then your address, email and
password. It needs a public address with https (the tunnel will do for trying it out). If the choice is missing, the app is
older than this: open it, close it and open it again, or update it in the store. The company is set up on the web first.

Signing out, a new password and closing the account end the app's sign-in; so does not opening it for 180 days. If a phone
is lost, change the password.

A phone that allows it is told about new decisions. That message goes from your server through Expo to Apple or Google:
its kind, its title, with several companies the company's name, and how many things wait, never the text or files. With
`APP_PUSH=off` in `docker/.env` nothing is sent; the app works the same and only stays quiet.

## Update

Take the new version of the code (`git pull`), then `./docker/start.sh`. The database is brought up to date at the start.
Make a backup before (below): there is no way back to an older version.

## Backup and restore

```bash
./docker/backup.sh                 # into docker/backups, or name a folder
./docker/restore.sh <archive>      # replaces everything with the archive
```

The archive holds the database and all files, of every account. SideOffice keeps running while it is made. **It does not
hold `SECRETS_KEY`**, without which its sealed parts are lost: keep a copy of `docker/.env` too, somewhere else. The rest
of the archive is readable for whoever has it. Old archives are not deleted for you. Copy them to another machine; for one
every night, `crontab -e`:

```
15 3 * * * /path/to/sideoffice/docker/backup.sh /path/to/backups
```

The restore reads and checks the archive before it touches anything, refuses one made with another `SECRETS_KEY`, and goes
back to what was there if SideOffice does not start with it. It needs room for both states at once. Whoever signs in as the
owner afterwards does so with the password of `docker/.env`; everyone else has the one they had then.

**On a new machine:** get the code, put your saved `docker/.env` into `docker/`, run `./docker/start.sh`, then
`./docker/restore.sh <archive>`.

**The restore was cut off in the middle** (the machine went down)? The state from before is then in the database
`sideoffice_before` and the folder `/data/files/.before`, and `restore.sh` refuses to run over it. If what runs now is what
you want, remove both, inside `docker/`; if not, ask before you remove anything:

```bash
docker compose exec db dropdb -U sideoffice sideoffice_before
docker compose exec web rm -r /data/files/.before
```

Data lies in the Docker volumes `sideoffice_db` and `sideoffice_files`. They outlive stopping, updating and
`docker compose down`. **`docker compose down -v` deletes them.**

## Moving a company here, or away

In the old place, Settings › Company: set a password under "Backup with a password, for another server" and download it.
In the new one: sign in to an account that has not been set up, open "I have a backup and want to put it back", enter the
password and choose the file (its name ends in `-with-password.zip`). A backup without a password is refused by any server but its own.

Everything of the company comes along, files and the whole journal too. Not in it, so do these again afterwards:

- connect your AI, and the accesses of guests and agents
- connect your mailboxes; mail archived before stays behind, so keep the old place until you no longer need it
- link WhatsApp, and connect the tools in the tool cupboard
- set up workers with their keys
- in what delivers to it, such as a form tool, a calendar or a payment service, change the address they deliver to: it lies on the new server now, and each
  source shows it under Settings › Sources

Then end the AI's connector to the old place, or it goes on working there. The company you left stays as it is until you
delete it.

The password protects the journal's sealed parts, not the rest of the file, and nobody can recover it.

## Not there yet

- **Several people in one company.** Each account has its own.
