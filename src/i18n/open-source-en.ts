import { BRAND } from "@/core/brand";

/** The page about running it oneself, the landing page's band and the links to the repository. Shown only while `SOURCE_URL` is set (rule 22). */
export const openSourceEn = {
  nav: "Open source",
  star: "Star on GitHub",
  meta: { title: `${BRAND} is open source`, description: "Run your office on your own server: free, without limits, with your own AI. Under the AGPL-3.0." },
  band: { title: "Your office. Your server", lead: "The whole office is open source. Use it here, or run it yourself, free and without limits. And if you ever want to leave, your company comes along.", more: "Run it yourself" },
  h1: "Your office. On your own server.",
  lead: `${BRAND} is open source. Run the whole office yourself, free and without limits, and connect the AI you already use. If it helps you, a star on GitHub helps others find it.`,
  toStart: "How to start it",
  start: {
    kicker: "Start", h2: "Three lines, and it runs", side: "You need a computer or a small server with Docker and about 4 GB of memory.",
    steps: [
      ["Get it and start it", "It asks for your email address, builds everything and prints your password."],
      ["Open it", "Sign in at localhost:3000. For a public address there is a tunnel to try it out, or your own domain with a certificate that renews itself."],
      ["Connect your AI", "Claude, ChatGPT or Grok, with your own plan. The desk leads you through it, and your AI sets up the rest."],
    ],
    guide: "Read the full guide", copy: "Copy", copied: "Copied",
  },
  compare: {
    kicker: "Compare", h2: "Hosted, or your own", side: "The same office, from the same code.", here: "Here with us", own: "On your server",
    rows: [
      ["Setting up", "Sign in, and it is there", "Docker and one command"],
      ["Price", "Free to start, Pro for more", "Free. You pay for your server"],
      ["Limits", "By package", "None"],
      ["Your data", "With us and our service providers", "On your server"],
      ["Updates and backups", "We take care of them", "You do, with one command each"],
      ["Phone app", "Yes", "Yes, the same app"],
      ["Your AI", "You bring it", "You bring it"],
    ],
  },
  move: { h2: "You can always leave.", text: "Take your company with you as one file, with its files and its whole journal, and put it into an office of your own. Or the other way round. Only the connections to your AI and your mailboxes are made anew." },
  faq: { h2: "Questions", items: [
    ["What does the licence allow?", "It is the GNU AGPL, version 3. You may use, change and pass on the code, also in a company. If you change it and let others use your version over a network, you offer them its source code. The name and the logo are not part of it."],
    ["Is something held back?", "No feature of the office. What is missing belongs to our own service, such as our contracts and our advertising films. The phone app is ready to install from us and works with your server."],
    ["Does my server report anything to you?", "No. There are no visit statistics and no account with us. It talks to other services only where you connect them, and messages to the phone app pass through Expo and Apple or Google, which you can switch off."],
    ["Can I help?", "Yes. A star, a report of what does not work and an idea all help. We do not take in code from others yet; we are still settling the terms for it."],
  ] },
  close: { h2: "Have a look inside.", issues: "Report or suggest something" },
};
type Texts<T> = T extends string ? string : T extends readonly (infer U)[] ? Texts<U>[] : { [K in keyof T]: Texts<T[K]> };
export type OpenSource = Texts<typeof openSourceEn>;
