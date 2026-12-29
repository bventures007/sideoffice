import { BRAND } from "@/core/brand";

/**
 * Texts of the three story pages (rule 23): control (the landing page), heartbeat and decide, each a page of its own so an
 * ad leads to the one story it promised. One thought, one film, one way in per page; how it works is a page of its own.
 * English is the source; `story-de.ts` must satisfy `StoryTexts`. The phone shows an invented company (Brennweite, the same as on the "with <AI>" pages) and says so.
 */
const story = (s: {
  meta: { title: string; description: string };
  eyebrow: string;
  h1: [string, string];
  lead: string;
  /** The line under the buttons, where a story has its own; the AIs' names in it become links. */
  note?: string;
  film: { alt: string };
}) => s;

export const storyEn = {
  control: story({
    meta: { title: `${BRAND} — Build with Grok Bot. Run the business by numbers.`, description: `Works with the AI plan you already pay for. Build your one-person business with Grok Bot as usual and bolt ${BRAND} underneath as your permanent, LLM-independent desk for figures, decisions, and outcomes.` },
    eyebrow: "Works with the AI plan you already pay for · Built for Grok Bot",
    h1: ["Build with Grok Bot.", "Run the business by numbers"],
    lead: `Build your one-person business with Grok Bot as usual. Bolt ${BRAND} underneath as your permanent desk—so you see your real figures, decisions, and outcomes without scrolling through miles of chats.`,
    note: "LLM-independent via MCP (also works with Claude & ChatGPT). Web & iPhone—no Mac download, no extra AI credits.",
    film: { alt: "Film, 30 seconds: a chat says \"All done\", then the journal shows each step of the night." },
  }),
  heartbeat: story({
    meta: { title: `See your company breathe · ${BRAND}`, description: "Your company gets a heartbeat. On your phone you see which agents are working, what they do and where they need you. Live, day and night." },
    eyebrow: "For founders who want to know at night whether it runs",
    h1: ["Your office is alive.", "Even at night"],
    lead: `${BRAND} gives your company a heartbeat. On your phone you see which agents are working, what they do and where they need you. Live, day and night.`,
    film: { alt: "Film, 30 seconds: a pulse line runs through a night, every beat an action of an agent, in the morning the phone shows what happened." },
  }),
  decide: story({
    meta: { title: `Your agents work. You decide. · ${BRAND}`, description: "Agents do the work: mails, offers, tasks, contacts. What touches rules, money, access or contracts they bring to you as a decision. One tap on your phone." },
    eyebrow: "For everyone who carries the responsibility",
    h1: ["Your AI works.", "You decide"],
    lead: "In your office agents do the work: mails, offers, tasks, contacts. What touches rules, money, access or contracts they bring to you as a decision. One tap on your phone and it goes ahead.",
    film: { alt: "Film, 30 seconds: a decision pops up, one tap approves it, the journal records what follows." },
  }),
  common: {
    add: { button: "Add to Grok Bot" },
    footer: { heartbeat: "Your company's heartbeat", decide: "Sign-off: you decide" },
    film: "Watch the film, 30 s",
    filmLength: "30 s",
    connect: "Connect your AI",
    try: "Try it: tap the tabs below.",
    example: "Example of an invented company.",
  },
  howPage: {
    meta: { title: `How to build an autonomous business with Grok Bot · ${BRAND}`, description: `The playbook for solo founders: build three or four strong agents in Grok Bot and put ${BRAND} underneath as their shared business desk for figures, calendar, mailbox, journal and decisions.` },
    kicker: `The Playbook · Grok Bot + ${BRAND}`,
    h1: "How to build an autonomous business with Grok Bot.",
    lead: `You build your agents in Grok Bot, just as you always do. Underneath, you dock ${BRAND} as the business desk they all share: for figures, calendar, mailbox, flight recorder and clear decisions.`,
    toSteps: "See the 5 steps",
    /** The drawn picture beside the headline: you, the bots in Grok Bot, the desk underneath. */
    stack: {
      label: "How it fits together",
      you: "You",
      lead: ["Chief of Staff", "Strategy, figures, coordination"],
      bots: [["Product & Tech", "Code, releases, fixes"], ["Growth & Reach", "Outreach, content, figures"]] as [string, string][],
      desk: "The shared business desk",
      parts: ["Figures", "Calendar", "Mailbox", "Journal", "Decisions"],
    },
    trap: {
      kicker: "Avoid the biggest trap",
      h2: "The sweet spot, not the chaos.",
      side: "Most autonomous businesses fail at how the work is cut, not at the AI. There are two ways to get it wrong.",
      cards: [
        ["Trap A", "One bot that does everything", "Strategy, code, mail and bookkeeping in a single bot. Every topic pushes the last one aside, and it loses its focus."],
        ["Trap B", "A corporate org chart of 15 to 20 mini bots", "Head of Marketing, Head of Sales, Head of Finance. Every handover loses half the context, your usage limit burns away, and coordinating your own bots becomes your full-time job."],
        ["The sweet spot", "3 to 4 strong end-to-end bots", "A single Grok Bot agent has enormous capacity and memory. So give each one a whole process instead of a job title, and let a Chief of Staff lead them."],
      ] as [string, string, string][],
    },
    own: {
      kicker: "Think end to end",
      h2: "Stop thinking in org charts.",
      side: "Departments exist because one person can only keep so much in mind. Your agent is an extremely smart generalist with a huge memory. Give it the whole process.",
      parts: ["Research", "Outreach", "Follow-up", "Meetings", "Review"],
      people: ["Built for people", "5 heads, 4 handovers. Each knows only its own piece."],
      agent: ["Built for agents", "1 head, no handover. It knows every contact from the start."],
      doubts: [
        ["“Isn’t that too much at once?”", "Writing to many people, arranging dates, knowing where every contact stands: for an agent that is normal work."],
        ["“Doesn’t that take specialists?”", "It researches, writes, calculates and codes. What is special about your business is in the office, as knowledge and skills."],
        ["“Won’t it get too much at some point?”", "It doesn’t get tired, doesn’t burn out, and still follows up kindly the tenth time."],
      ] as [string, string][],
      examplesH: "Processes a single bot can own completely",
      examples: [
        ["Car rental", "From the enquiry to the return", ["Answer the enquiry", "Send the offer", "Arrange the handover", "Remind about the return", "Ask for a review"]],
        ["YouTube channel", "From the idea to the figures", ["Find topics", "Write the script", "Schedule the release", "Answer comments", "Review the figures"]],
        ["Agency", "From first contact to the offer", ["Find companies that fit", "Write to them personally", "Follow up", "Arrange a meeting", "Prepare the offer"]],
        ["App or SaaS", "From the bug report to the release", ["Read the report", "Reproduce the bug", "Fix and test it", "Prepare the release", "Tell the user"]],
      ] as [string, string, string[]][],
      closeH: "Trust it with a lot. You set the limits.",
      close: "Money, contracts and whatever you keep for yourself come to you as a decision. Split a process only when it really gets stuck in practice, not out of caution.",
    },
    steps: {
      kicker: "The founder’s playbook",
      h2: "Your setup in 5 steps.",
      side: "In this order. Each step works on its own, and each makes the next one easier.",
      label: "Step",
      example: "Example with invented figures.",
      staff: {
        h: "Start with your Chief of Staff",
        text: "Your sparring partner, and the only one you talk to regularly. You discuss strategy and priorities with this one bot. Status, figures and open decisions reach you through it, in one piece, instead of as pings from six separate bots.",
        card: "Your morning, in one message",
        rows: [["Done", "Release checked, 12 replies sent"], ["Figures", "New accounts: 38 of 50, visitors rising"], ["Next", "Thursday’s outreach wave is ready"], ["You decide", "1 thing: publish release 2.4?"]] as [string, string][],
        starter: {
          label: "1-Click Starter for Grok Bot",
          h: "Start with our Chief of Staff template",
          text: `Import our ready-made ${BRAND} Chief of Staff into Grok Bot. It includes the guided business onboarding, the 3–4 end-to-end bot playbook, and connects straight to your ${BRAND} desk via MCP.`,
          button: "Import Chief of Staff in Grok Bot",
        },
      },
      process: {
        h: "Hand over complete end-to-end processes",
        text: "Three bots are enough to start a digital product. Here is the blueprint, with the work of a real one: vanmigo.app, an app for camper tours.",
        bots: [
          ["Chief of Staff", "Holds it together", ["Strategy, figures and coordination", "Brings you decisions in one bundle", "Takes on small running jobs at first, such as basic bookkeeping"], "No finance bot needed on day one."],
          ["Product & Tech", "From the bug to the store", ["Git repository, CI/CD and deployments", "App Store Connect and Google Play", "Monitoring and bug fixes"], "Worth a bot of its own for any digital product."],
          ["Growth & Reach", "From first contact to the weekly figures", ["Outreach, for example to campsites", "Content, social media and directories", "The weekly look at the figures"], "Many single tasks, but one context from end to end."],
        ] as [string, string, string[], string][],
        link: "See how vanmigo works in production",
        tipLabel: "Tip from practice",
        tipH: "By hand, then a skill, then a routine.",
        tip: [["Play it through by hand", "until the result is right."], ["Save it as a skill", "so it works the same way every time."], ["Only then make it a routine", "started by an event rather than every 5 minutes, and silent when nothing happened."]] as [string, string][],
      },
      mail: {
        h: "Connect the mailbox and the flight recorder",
        text: `Your business mail comes in through ${BRAND}, your agents work through it, and every step lands automatically in the immutable journal, your flight recorder.`,
        more: "That closes the known gap of a setup with nothing but a Chief of Staff: you see not only who was given a task, you have proof of what really happened.",
        card: "Journal",
        rows: [["09:12", "Mail received: question about the trial"], ["09:14", "Growth: read, matched to the contact"], ["09:16", "Growth: reply sent, full text kept"], ["09:16", "Task closed, with its result"]] as [string, string][],
      },
      numbers: {
        h: "Lead by figures and one shared calendar",
        text: "In the office you set the 3 to 5 figures that really matter, each with a target. Every agent reads where they stand before it starts, and reports progress back.",
        more: "Appointments and routines run through one company calendar. You see at a glance which agent does what and when, and the work runs in step instead of all at once.",
        figuresCard: "Figures",
        figures: [["Visitors per week", "1,240", "Target 1,500"], ["New accounts", "38", "Target 50"], ["Replies to outreach", "14", "Target 20"], ["Paying customers", "21", "Target 30"]] as [string, string, string][],
        calendarCard: "Company calendar",
        calendar: [["Mon", "Weekly review", "Chief of Staff"], ["Tue", "Outreach wave", "Growth"], ["Wed", "Content dates", "Growth"], ["Thu", "Release check", "Product"], ["Monthly", "Bookkeeping", "Chief of Staff"]] as [string, string, string][],
      },
      journey: {
        h: "Put your customer journey in the office",
        tag: "Advanced",
        text: "Once daily business runs, write down your customer journey in the office: from first contact through the trial to paying customer. From then on all agents understand the same whole, see the real bottleneck and pull in the same direction.",
        card: "Customer journey",
        stages: [["First contact", "sees a post or a mail"], ["Trial", "creates an account"], ["First success", "gets the first result"], ["Paying customer", "stays and recommends"]] as [string, string][],
        /** The word on the stage drawn as the bottleneck. */
        narrow: "Bottleneck",
      },
    },
    coach: {
      kicker: "No menus to learn",
      h2: `Coach your agents on how to use ${BRAND}.`,
      text: "You don’t have to configure your office click by click. Tell your agent in the chat, in plain sentences, what you want done differently.",
      more: "You will be surprised how quickly it understands, remembers and sets things up in the office for you. New rules and budgets it puts to you first: those stay your decision.",
      label: "What you could write",
      says: ["Enter new accounts and visitors every Monday.", "File mails from partners with their contact.", "Put every release date in the calendar.", "Ask me before you promise anyone a discount."],
      reply: "Got it. The first three are set up. The discount rule is waiting for your yes.",
    },
    desk: {
      kicker: "Underneath",
      h2: `What ${BRAND} does as your desk.`,
      side: "The bots think and work in Grok Bot. What has to last and hold for all of them is kept in your office.",
      cards: [
        ["One MCP address for all your bots", "Grok Bot is connected right away. It depends on no LLM: switch to Claude or ChatGPT later, or combine them, and everything stays."],
        ["One shared layer", "Knowledge, figures, calendar, rules and budgets: defined once, binding for every bot. What goes beyond a limit becomes a decision for you."],
        ["A chained journal", "Every mail and every step in the office, with who, what and when. Each entry is chained to the one before it; change one, and the chain breaks."],
        ["Pulse and decisions on your phone", "The pulse shows who is working and who needs you. Decisions wait there until you answer. They do not expire after 30 minutes, as approval cards from background routines do."],
      ] as [string, string][],
      copy: "Copy",
      copied: "Copied",
      link: "Step by step with Grok Bot",
      example: "Example of an invented software company.",
      data: {
        h: "Your data",
        text: "A European provider based in Germany, with hosting focused on the EU: application, database and files are in Amsterdam. Some of our service providers are based in the USA. The data processing agreement lists every subprocessor.",
        dpa: "Data processing agreement",
        privacy: "Privacy policy",
      },
    },
    /** The phone on this page: a small software company, invented, over the shared phone texts. */
    phone: {
      by: "Product",
      sent: "Release 2.4 published",
      rows: [["06:30", "Growth", "Prepared 12 outreach mails"], ["07:10", "Product", "Fixed a sign-in bug"], ["07:45", "Growth", "Scheduled two posts"], ["08:05", "Product", "Decision prepared for you"]] as [string, string, string][],
      more: [["08:20", "Chief of Staff", "Updated the weekly figures"], ["08:34", "Growth", "Answered a trial question"], ["08:41", "Product", "All tests green"], ["08:55", "Chief of Staff", "Filed two receipts"]] as [string, string, string][],
      ask: "Decision needed · 1 hour ago",
      question: "Publish release 2.4 today?",
      why: "All tests are green, the notes are written. Prepared by Product.",
      whyYou: "Why you? Releases are your rule. The question waits until you answer.",
      talk: [["you", "How was the night?"], ["ai", "Sign-in bug fixed, outreach is ready, all in the journal."], ["you", "Thanks."]] as [string, string][],
      pending: "One decision is waiting for you: release 2.4.",
      gone: "Release 2.4 is out.",
      figures: [["Visitors per week", "1,240"], ["New accounts", "38"], ["Paying customers", "21"]] as [string, string][],
      contacts: [["Lea Hoffmann", "Testing since Monday"], ["Tom Becker", "Paying customer"], ["Nora Lind", "Runs a directory"], ["Sam Vogt", "Beta tester"]] as [string, string][],
    },
    close: "Start with your Chief of Staff. The desk is ready.",
    closeCta: `Open your ${BRAND}`,
  },
  phone: {
    today: "Today",
    working: "3 at work",
    needsYou: "1 needs you",
    journal: "Journal",
    you: "You",
    approved: "approved",
    declined: "declined",
    by: "Community",
    sent: "Refund sent",
    rows: [["03:12", "Community", "Answered 12 comments"], ["03:20", "Research", "Found three topics"], ["03:40", "Editorial", "Scheduled newsletter #142"], ["03:52", "Community", "Decision prepared for you"]] as [string, string, string][],
    more: [["04:05", "Partnerships", "Read a sponsor request"], ["04:18", "Community", "Welcomed a new member"], ["04:31", "Research", "Compared two lenses"], ["04:47", "Partnerships", "Held Tragwerk's offer"]] as [string, string, string][],
    ask: "Decision needed · 1 min ago",
    question: "Refund Mr Arslan's membership after 41 days?",
    why: "11 days past your 30-day limit. Prepared by Community.",
    approve: "Approve",
    decline: "Decline",
    whyYou: "Why you? Refunds past the limit are your rule.",
    nothing: "Nothing to decide",
    doneYes: "You approved. It is in the journal.",
    doneNo: "You declined. It is in the journal.",
    reset: "Start over",
    talk: [["you", "How was the night?"], ["ai", "Newsletter planned, one refund waits for you, all in the journal."], ["you", "Thanks."]] as [string, string][],
    pending: "One decision is waiting for you: Mr Arslan's refund.",
    gone: "The refund is out.",
    figures: [["Newsletter opened", "52%"], ["New subscribers", "+214"], ["Open sponsor requests", "2"]] as [string, string][],
    contacts: [["Deniz Arslan", "Member for three years"], ["Jana Brandt", "Sponsoring · Tragwerk"], ["Mika Lorenz", "Lens rental"], ["Sofia Winter", "Newsletter reader"]] as [string, string][],
  },
};

export type StoryTexts = typeof storyEn;
