# Email worker

The co-founder's own address (`<slug>@<EMAIL_DOMAIN>`), both ways.

**Receiving.** Mail for `<anything>@<EMAIL_DOMAIN>` arrives at Cloudflare and the worker hands the raw message to
SideOffice (`POST /api/email`), which parses it. In the Cloudflare dashboard, no terminal needed:

1. Open the domain, then **Email > Email Routing**, and enable it (Cloudflare adds the DNS records).
2. Tab **Email Workers**: create a worker named `sideoffice-email` and paste `src/index.js`.
3. In the worker's **Settings > Variables and Secrets** add the variable `SIDEOFFICE_URL` (where SideOffice runs, such as
   `https://office.example.com`) and the secret `EMAIL_INBOUND_SECRET` (the same value as on the server). Without
   `SIDEOFFICE_URL` no mail arrives: set it before you put a new version of the worker in place.
4. Tab **Routing rules**: set the **catch-all address** to "Send to a Worker" and pick `sideoffice-email`.
5. In the server's settings set `EMAIL_DOMAIN` to the domain.

**Sending** (optional; without it the co-founder sends only from a connected Google mailbox). SideOffice posts each
mail to the worker's own address, and the worker sends it through Cloudflare Email Service from `<slug>@<EMAIL_DOMAIN>`,
with replies directed to `<slug>+<mail id>@<EMAIL_DOMAIN>`, so an answer finds the mail it answers.

1. **Email > Email Sending** (Email Service): onboard the same domain for sending and add the DNS records it shows
   (SPF, DKIM). Sending to any address needs Workers Paid.
2. In the worker's **Settings > Bindings** add a **Send email** binding named `EMAIL` (no restriction on recipients).
3. Add the secret `EMAIL_SEND_SECRET` (a long random string).
4. Note the worker's address (`https://sideoffice-email.<account>.workers.dev`) and set on the server `EMAIL_SEND_URL` to it
   and `EMAIL_SEND_SECRET` to the same secret.

Or from this folder: `npx wrangler deploy` and `npx wrangler secret put EMAIL_INBOUND_SECRET` / `EMAIL_SEND_SECRET`.
