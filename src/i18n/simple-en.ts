import { BRAND } from "@/core/brand";
import { planOf, TRIAL } from "@/core/plans";

/**
 * Shared texts of the public pages: the header and footer links, the way in, the phone app's tabs, the page for an address
 * that leads nowhere, and the questions and the close of "How it works". English is the source; `simple-de.ts` must
 * satisfy `Simple`.
 */


export const simpleEn = {
  nav: { how: "How it works", office: "Your data", cta: "Start free" },
  hero: { cta: "Start free" },
  app: {
    tabs: ["Decide", "Pulse", "Talk", "Figures", "Contacts"],
  },
  /** The page for an address that leads nowhere. */
  notFound: { title: "This page does not exist.", text: "Perhaps the address is mistyped, or the page has moved. Everything about the office starts on the home page.", home: "To the home page", docs: "Help" },
  faq: {
    h2: "Questions founders ask",
    groups: [
      [`Why ${BRAND}`, [
        ["How many bots do I start with?", "With one: your Chief of Staff. Then add two or three bots that each take over a whole process, such as product and growth. You need another one only when a process stays so big that it deserves a context of its own."],
        ["Can’t Grok Bot do all of this itself?", "If you only ever use Grok Bot and need no hard rules or proof, Grok Bot does a lot of it. Four things it cannot do, however good it gets. It is not neutral: it will never hold the work of ChatGPT and Claude, set them rules or check their results. Whoever does the work should not keep the books: when the model that spends the money also watches the budget and writes the record, there is no second pair of eyes; here rules and journal sit outside the model that acts. Grok Bot’s memory belongs to Grok Bot: it lives in chats and projects at xAI, and when you switch it stays behind. And no provider builds a memory that works with its competitors tomorrow; that has to come from someone in between."],
        ["I already built myself Notion, sheets and prompts. Why another thing?", "Nobody keeps your filing up to date, and your rules sit in prompts a bot forgets. Here the bots file it themselves and report every run, a budget holds for all of them, and what goes beyond it comes to you. Your AI can take your Notion pages over."],
        ["Do I have to rebuild everything?", "No. Your bots stay where they are. Your AI puts everything in once, and after that the bots report by themselves."],
        ["How does it stay in step with Grok Bot?", `Every bot reports after every run. On top of that, ${BRAND} Sync compares every day what changed in Grok Bot, and on Fridays everything word for word. Nothing is deleted without your yes.`],
        ["Do I need Grok Bot?", "No, but this playbook is written for it, because Grok Bots keep working when your laptop is closed. ChatGPT, Claude or any AI that can connect works as your main AI too."],
        ["What if I switch AI?", "Everything stays. You connect the new one, and it carries on where the old one left off."],
      ]],
      ["Data and cost", [
        ["Where is my data?", "The application, database and files are in a data centre in Amsterdam, run by Railway, a provider from the USA. We are a European provider based in Germany. We do not promise storage exclusively within the EU, because some service providers are based in the USA. The data processing agreement lists every subprocessor and the safeguard for each transfer."],
        ["Can a bot simply spend money or send mail?", "Only within your rules: budgets, mail limits and from when you approve. What goes beyond them comes to your phone as an approval."],
        [`Does ${BRAND} read along or train an AI with it?`, "No. Your AI does the thinking, on your own plan, and only what it asks for goes to it. The office runs a model itself in two places only: the guide beside each page, when you ask it something or have switched on that it thinks ahead, and a worker you set up yourself. The guide gets how your office is set up and, thinking ahead, the tasks and reports a problem hangs on; it never looks into mail, contacts, files or documents. Nothing is used for training."],
        ["And my customers’ privacy?", "Personal data is stored sealed. A single person can be erased on request, from the journal too."],
        ["What does it cost?", `Free is $0 for good: 1 workspace with all your AIs and a ${planOf("start").historyDays}-day history. Pro early pricing is $${planOf("pro").price} a month (€${planOf("pro").price} in the euro area), locked in for early users, plus VAT where applicable, for unlimited workspaces and the full long-term history; you can try it free for ${TRIAL.days} days. Your AI runs on the plan you already have.`],
      ]],
    ] as [string, [string, string][]][],
  },
  close: {
    lead: `Free for 1 workspace with all your AIs (${planOf("start").historyDays}-day history). Pro early pricing: $${planOf("pro").price}/month (€${planOf("pro").price} in the euro area). Your data is yours, the export is always included.`,
    by: "",
  },
};

export type Simple = typeof simpleEn;
