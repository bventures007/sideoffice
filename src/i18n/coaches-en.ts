import { BRAND } from "@/core/brand";

/**
 * Texts of the public page `/coaches`: why a coach guides their clients into an AI-first company with the office, how
 * working together goes (rule 41), what a coach sees and what not, and what they get out of it. English is the source;
 * `coaches-de.ts` must satisfy `Coaches`. The page names no revenue share in numbers: there is no payment yet, so what
 * it promises is what the operator agrees with each coach.
 */
export const coachesEn = {
  meta: {
    title: `For coaches: guide your clients into an AI-first company · ${BRAND}`,
    description: `Your clients are switching to AI-first now. With ${BRAND} you guide them from the first sparring to an office their AI agents run, and you keep a seat in it that they control.`,
  },
  footer: "For coaches",
  hero: {
    eyebrow: "For coaches",
    h1: ["Your clients are building AI-first companies. ", "Show them how."],
    lead: `Right now many self-employed people are switching. They have Grok Bot, Claude or ChatGPT, but no structure: every AI starts from zero, nothing sticks. With ${BRAND} you guide them in turning their AIs into a team that carries a business.`,
    cta: "Become a coach",
  },
  question: {
    eyebrow: "The question everyone is asking",
    h2: "“Which tools? Where do I start? How does it become more than a chat?”",
    items: [
      ["Not another AI", `${BRAND} replaces no AI. It is a small add-on to the best there are: Grok Bot, Claude, ChatGPT, and tomorrow's next strong model.`],
      ["The structure that is missing", "An office with a plan, rules, tasks, rooms and a journal that forgets nothing. What makes a company out of single chats."],
      ["Tied to nothing", "Your clients keep the AI you show them. Their plan, knowledge and rules live in the office, whichever AI they plug in."],
    ] as [string, string][],
  },
  learn: {
    h2: ["What your clients ", "learn with you"],
    lead: "You do not need to make up a curriculum of your own. The office grows in stages and shows where your client stands.",
    items: [
      ["Move in", "The AI they already use moves into the office, with their knowledge, projects and open tasks."],
      ["Build a team", "Agents with work of their own, rooms, a board. How an AI-first company thinks."],
      ["Rules instead of check-backs", "Budgets, approvals, limits: so it runs without them."],
      ["Steer", "Plan, figures and the customer journey. They lead, the agents work."],
    ] as [string, string][],
  },
  together: {
    h2: "From the first sparring to an office that runs",
    items: [
      ["Prepare the office", "You set up your client's company before they have an account: you write the plan and schedule the first sparring."],
      ["Send the link", "Only the address you made the link for can take it. You send it yourself."],
      ["Your client takes over", "From then on the company is theirs. They see what you prepared and what you may go on seeing."],
      ["Sparring", "You meet, their AI sorts the conversation into decisions and tasks, and your own AI can read along. Next time you see what came of each task."],
    ] as [string, string][],
    already: "Your client already has an office? They invite you under Settings › AI & access, and your seat is there at once.",
  },
  sees: {
    h2: "Your client stays in charge",
    seesTitle: "You see",
    sees: ["Sparrings, which you also write", "The plan", "Rules", "Tasks", "Figures", "The customer journey"],
    notTitle: "You do not see",
    not: ["Mail", "Contacts", "Documents and files", "Money"],
    points: [
      ["They choose what you see", "Your client changes your areas whenever they like."],
      ["One click ends it", "They end your seat themselves, without asking anyone."],
      ["Every step in the journal", "What you do in their office is written down and cannot be changed afterwards."],
    ] as [string, string][],
  },
  business: {
    h2: ["What you ", "get out of it"],
    items: [
      ["A service in demand right now", "AI-first guidance instead of strategy on paper: you help people build what they would otherwise only read about."],
      ["More clients at once", "Nothing is lost between meetings. You see before each sparring where each client stands, without asking around."],
      ["A share of the revenue", "For every client who comes through you, you get an attractive share of what they pay. Talk to us, and we agree it with you."],
      ["Free for you", "Your coach account costs nothing. You prepare offices and keep your seats in them."],
    ] as [string, string][],
  },
  faq: {
    h2: "Questions",
    items: [
      ["Do I have to be a tech expert?", "No. If you use an AI yourself, you can show it. Best set up your own office before you guide clients: it is also your strongest argument."],
      ["Do my clients need technical knowledge?", "No. They connect their AI with one sentence. Everything else happens in the office, without code."],
      ["What happens when the coaching ends?", "The office stays with your client and keeps running. Your seat ends when they end it."],
      ["Can I invite clients I already have?", "Yes. You prepare an office for them, or they invite you into the one they have."],
      ["Which AI do I need?", "Any of Grok Bot, Claude or ChatGPT, on the plan you already pay for. Your clients may use a different one."],
    ] as [string, string][],
  },
  close: {
    h2: "The switch is happening now. Be the coach who guides it.",
    cta: "Become a coach",
    home: `What ${BRAND} is`,
  },
};

export type Coaches = typeof coachesEn;
