import { BRAND } from "@/core/brand";

type Line = [string, string, string];
type Tile = { name: string; initials: string; tone: string | null; sub: string; now: string; detail: string; foot: string; asks?: boolean };
type Entry = { day: number; at: string; title: string; who: string; state: "done" | "notable" | "running" | "planned"; repeats: string; skill: string; summary: string; notable?: string };

/**
 * The drawn company on the "with <AI>" pages, beside and under the drawn chat: the phone with its one decision, and the
 * office as the app shows it (the office tiles, the schedule as a calendar, the journal, and the archive's lists). One
 * invented company (Brennweite, a photography channel with a newsletter, never a shop with orders and stock) with one morning, so the chat, the phone, the calendar and the journal tell the same story.
 * `{ai}` is the AI's name. English is the source; `with-office-de.ts` must satisfy `WithOfficeTexts`.
 */
export const withOfficeEn = {
  phone: {
    working: "1 working",
    by: "Community",
    rows: [["06:00", "Editorial", "Sent newsletter #142"], ["06:10", "Partnerships", "Held Tragwerk's offer"], ["07:52", "Community", "Answered 31 comments"], ["08:15", "Partnerships", "Sent Tragwerk's contract"]] as [string, string, string][],
    more: [["09:06", "Research", "Rented the test lens"], ["09:20", "Community", "Put a question to you"], ["10:02", "Partnerships", "Began Tragwerk's media kit"], ["10:40", "Partnerships", "Finished Tragwerk's media kit"]] as [string, string, string][],
    question: "Refund Mr Arslan's membership after 41 days?",
    why: "11 days past your 30-day limit. Prepared by Community.",
    whyYou: "Why you? Refunds past the limit are your rule.",
    sent: "Refund sent",
    pending: "One decision is yours: Mr Arslan's refund.",
    gone: "The refund is out.",
    talk: [["you", "How was the night?"], ["ai", "Newsletter out, one sponsor deal held, all in the journal."], ["you", "Thanks."]] as [string, string][],
    figures: [["Newsletter opened", "52 %"], ["New subscribers", "+214"], ["Open sponsor requests", "2"]] as [string, string][],
  },
  office: {
    kicker: "Underneath",
    h2: "Your office, which {ai} works from",
    lead: `{ai} brings the thinking. Everything else is in your office at ${BRAND}: before it starts, it fetches its schedule, rules and knowledge; what it does, it writes back to the journal. Switch AIs and all of it stays.`,
    up: "fetches schedule, rules, knowledge",
    down: "writes back to the journal",
    window: "Brennweite · your office",
    you: "You",
    tryIt: "Click through it: the desk, the office, the schedule, the journal.",
    table: {
      headline: "1 thing needs you. Your figures are on target.",
      calm: "Nothing needs you. Your figures are on target.",
      tabs: ["Decide", "Pulse", "Talk", "Tasks"],
      tag: "Sign-off",
      title: "Refund Mr Arslan's membership after 41 days?",
      by: "Community · {ai} · today, 09:20",
      body: "He cancelled his yearly membership (€59) after 41 days: no time for the workshops this year. Your limit is 30 days. He has been a member for three years.",
      yes: "Yes, do it",
      no: "No",
      change: "Change",
      doneYes: "You approved it. Community sends the refund; it is in the journal.",
      doneNo: "You declined it. Community writes to him; it is in the journal.",
      journalYes: "Approved: Mr Arslan's refund after 41 days",
      journalNo: "Declined: Mr Arslan's refund after 41 days",
      now: "now",
      decided: "What you decided",
      decidedItems: [["Accepted Tragwerk's offer for €2,400", "today, 08:14"]] as [string, string][],
      composer: "Write to your AI: a task or a question …",
      figuresLabel: "Figures",
      figures: [["Newsletter opened", "52 %", ""], ["New subscribers", "+214", "target +150"], ["Views yesterday", "38,200", ""], ["Next video", "Thu", "script ready"]] as [string, string, string][],
      scheduleLabel: "Schedule · now",
      schedule: [["10:00", "Media kit for Tragwerk", "running"], ["18:00", "Tomorrow's newsletter", "planned"]] as [string, string, string][],
      pulseTitle: "Since last evening · all your agents",
      pulseLegend: "Every beat is work, taller the more at once · red asks you · grey you answered · green dot: at work now · right: steps in the last hour",
      rate: "Pulse / h",
      quiet: "quiet",
      since: "{n} since 6 pm",
      /** The conversation: who (you or the AI), what, when. */
      talk: [
        ["you", "How did the night go?", "yesterday, 22:10"],
        ["ai", "Newsletter #142 goes out at 06:00. Sponsor requests come at 06:00, comments at 07:30. Good night.", "yesterday, 22:11"],
        ["you", "Anything from Tragwerk?", "today, 08:02"],
        ["ai", "Yes: €2,400 for a video, over your limit of €1,000, so I held it. Shall I accept?", "today, 08:03"],
        ["you", "Yes, accept. They fit us.", "today, 08:14"],
        ["ai", "Accepted and contract sent. The media kit is under way, done before noon.", "today, 08:15"],
      ] as [string, string, string][],
      /** The open tasks: what, who, how far, and whether it is being worked on now. */
      tasksMine: "Open with your AI",
      tasks: [
        ["Media kit for Tragwerk", "Partnerships", "running since 10:02", "run"],
        ["Shoot the lens test", "Research", "waits for the test lens, Tue", ""],
        ["Thumbnail for Thursday's video", "Editorial", "script ready, tomorrow", ""],
      ] as [string, string, string, string][],
    },
    desk: {
      hint: "Who is working on what, who waits for whom and what needs you. A click on a tile shows that agent's day.",
      status: "1 working right now. 1 thing needs you.",
      tiles: [
        { name: "You", initials: "You", tone: null, sub: "Your desk", now: "1 thing needs you", detail: "Mr Arslan's refund after 41 days", foot: "Nothing else open from you" },
        { name: "Partnerships", initials: "P", tone: "#2f9e62", sub: "{ai}", now: "Working on: Tragwerk's media kit", detail: "since 10:02", foot: "Next: sponsor requests, tomorrow 06:00" },
        { name: "Community", initials: "C", tone: "#ef8a1d", sub: "{ai}", now: "Off for now", detail: "31 of 34 comments answered today", foot: "Asks you: Mr Arslan's refund after 41 days", asks: true },
        { name: "Research", initials: "R", tone: "#3b82f6", sub: "{ai}", now: "Off for now", detail: "Test lens rented", foot: "Next: topics, Monday 09:00" },
        { name: "Editorial", initials: "E", tone: "#d6457f", sub: "{ai}", now: "Off for now", detail: "Newsletter #142 sent", foot: "Next: tomorrow's newsletter, today 18:00" },
      ] as Tile[],
    },
    schedule: {
      hint: "What is planned when, who does it and what came of it.",
      team: "Team",
      days: ["Mon · today", "Tue", "Wed"],
      states: { done: "done", notable: "notable", running: "running", planned: "planned" },
      labels: { repeats: "Repeats", by: "Done by", skill: "Skill", summary: "Summary", notable: "Notable", close: "Close" },
      entries: [
        { day: 0, at: "06:00", title: "Sponsor requests", who: "Partnerships", state: "notable", repeats: "Every day at 06:00", skill: "Check a sponsor offer", summary: "Read 9 requests, answered 7.", notable: "Held 2: Tragwerk offers €2,400, over your limit; Bildwerk 24 wants to see the video first, against your rule." },
        { day: 0, at: "07:30", title: "Comments and mails", who: "Community", state: "notable", repeats: "Every day at 07:30", skill: "Refund a membership", summary: "34 comments, 31 answered. Two workshop questions answered by mail.", notable: "One refund after 41 days is waiting for you." },
        { day: 0, at: "09:00", title: "Topics for next week", who: "Research", state: "done", repeats: "Mondays at 09:00", skill: "Find topics", summary: "3 topics trending, the strongest: the new 35 mm lenses. Rented a test lens for €80, under your limit." },
        { day: 0, at: "10:00", title: "Media kit for Tragwerk", who: "Partnerships", state: "running", repeats: "Once", skill: "Check a sponsor offer", summary: "Running since 10:02." },
        { day: 0, at: "18:00", title: "Tomorrow's newsletter", who: "Editorial", state: "planned", repeats: "Every day at 18:00", skill: "Write the newsletter", summary: "" },
        { day: 1, at: "06:00", title: "Sponsor requests", who: "Partnerships", state: "planned", repeats: "Every day at 06:00", skill: "Check a sponsor offer", summary: "" },
        { day: 1, at: "07:30", title: "Comments and mails", who: "Community", state: "planned", repeats: "Every day at 07:30", skill: "Refund a membership", summary: "" },
        { day: 1, at: "10:00", title: "Shoot the lens test", who: "Research", state: "planned", repeats: "Once, when the test lens is in", skill: "Find topics", summary: "" },
        { day: 1, at: "18:00", title: "Tomorrow's newsletter", who: "Editorial", state: "planned", repeats: "Every day at 18:00", skill: "Write the newsletter", summary: "" },
        { day: 2, at: "06:00", title: "Sponsor requests", who: "Partnerships", state: "planned", repeats: "Every day at 06:00", skill: "Check a sponsor offer", summary: "" },
        { day: 2, at: "07:30", title: "Comments and mails", who: "Community", state: "planned", repeats: "Every day at 07:30", skill: "Refund a membership", summary: "" },
        { day: 2, at: "18:00", title: "Tomorrow's newsletter", who: "Editorial", state: "planned", repeats: "Every day at 18:00", skill: "Write the newsletter", summary: "" },
      ] as Entry[],
    },
    journal: {
      title: "Business journal",
      hint: "What happens, in the journal's words. A click on a line shows its whole story.",
      rows: [
        ["10:02", "Began: media kit for Tragwerk", "Partnerships"],
        ["09:20", "Question for you: Mr Arslan's refund after 41 days", "Community"],
        ["09:06", "Done: topics for next week. 3 topics, test lens rented for €80", "Research"],
        ["08:15", "Sent Tragwerk's contract", "Partnerships"],
        ["08:14", "Accepted: Tragwerk's offer for €2,400", "You"],
        ["07:52", "Done: comments and mails. 31 of 34 answered", "Community"],
        ["06:10", "Held: Tragwerk's offer, over your limit of €1,000", "Partnerships"],
        ["06:00", "Sent: newsletter #142 to 18,412 readers", "Editorial"],
        ["Yesterday 18:24", "Done: tomorrow's newsletter. #142 scheduled for 06:00", "Editorial"],
      ] as Line[],
    },
    lists: {
      rules: [["Sponsor deals without sign-off up to €1,000", "Above that it asks you", "Partnerships"], ["Sponsors never see a video before release", "It declines politely", "Partnerships"], ["Refunds within 30 days", "Later ones it asks you", "Community"], ["Spending without sign-off up to €150", "Above that it asks you", "Research"]] as Line[],
      brain: [["How we talk to our community", "Warm, short, always with a name.", "Community"], ["Our channel", "Photography, 2 videos a week, newsletter every morning", ""], ["Brands we never work with", "Gambling, crypto, fast fashion", "Partnerships"], ["Thumbnails", "One subject, a face where it helps, no more than 4 words", "Editorial"]] as Line[],
      skills: [["Check a sponsor offer", "Check the brand, the limit and the rules, ask you, send the contract · 5 steps", "Partnerships"], ["Refund a membership", "Check the limit, refund, write to them · 4 steps", "Community"], ["Find topics", "Read the trends, check our videos, rank three · 3 steps", "Research"], ["Write the newsletter", "Pick the story, write, schedule for 06:00 · 4 steps", "Editorial"]] as Line[],
      files: [["Contract Tragwerk.pdf", "Today, 08:15", "Partnerships"], ["Newsletter #142.html", "Today, 06:00", "Editorial"], ["Script Thursday.md", "Yesterday", "Editorial"], ["Media kit 2026.pdf", "March", "Partnerships"]] as Line[],
    },
  },
};

export type WithOfficeTexts = typeof withOfficeEn;
