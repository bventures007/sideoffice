/**
 * Brennweite, a small photography channel (two videos a week, a newsletter every morning, a yearly membership with
 * workshops and photo walks, and sponsors): the company the public pages draw, and the sandbox offered first. Told
 * from the Customer journey page's story of the same key (the bike mechanic who took his camera off auto, from the
 * whole video to his photo in the newsletter and a friend he sends the challenge). Four ways in lead to the whole
 * video: a short that caught him, sharp photos of the kids, a guest on another channel, a camera for Christmas.
 * Its team is called as the public pages call it: Partnerships, Community, Research, Editorial. Every figure here
 * agrees with the plan, the KPI paths, the runs and the night, and with the public pages (Tragwerk's €2,400 over the
 * €1,000 limit, Bildwerk 24 declined, Mr Arslan's refund after 41 days, newsletter #142, the test lens for €80).
 */
import type { Locale } from "@/i18n/locales";
import type { DemoCompany } from "../demo-companies";
import type { StageFacts } from "../demo-stories";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

/** What the story on the journey page does not tell, per stage of its main path in its order. */
const stages: StageFacts[] = [
  {
    need: l("To see that a good photo at night is a few settings, not a new camera", "Zu sehen, dass ein gutes Foto bei Nacht ein paar Einstellungen ist, keine neue Kamera"),
    offer: l("Two free videos a week, each on one thing, filmed where the photo is taken, and the morning newsletter below each", "Zwei kostenlose Videos pro Woche, jedes zu einer Sache, gedreht dort, wo das Foto entsteht, und unter jedem der Morgen-Newsletter"),
    signal: l("Signs up for the morning newsletter", "Meldet sich zum Morgen-Newsletter an"),
    strength: "interest", holdsBack: l("Thinks it is the camera, and that the next one will fix it", "Glaubt, es liegt an der Kamera, und die nächste richtet es"), seen: true,
  },
  {
    need: l("Something small every day he can try on the way", "Jeden Tag etwas Kleines, das er unterwegs ausprobieren kann"),
    offer: l("The newsletter at six every morning: one photo, one tip, three readers' photos", "Der Newsletter jeden Morgen um sechs: ein Foto, ein Tipp, drei Fotos von Lesern"),
    signal: l("Opens it most mornings", "Öffnet ihn an den meisten Morgen"),
    strength: "contact", holdsBack: l("Another mail among many, read on the tram or not at all", "Noch eine Mail unter vielen, in der Bahn gelesen oder gar nicht"), seen: true,
  },
  {
    need: l("A reason to go out with the camera, and someone who looks at what came of it", "Einen Grund, mit der Kamera rauszugehen, und jemanden, der anschaut, was dabei herauskam"),
    offer: l("A free challenge every month on one theme, a word on every photo sent in within a day, the best three in the newsletter", "Jeden Monat eine kostenlose Challenge zu einem Thema, ein Wort zu jedem eingesandten Foto binnen eines Tages, die besten drei im Newsletter"),
    signal: l("Sends in a photo to the challenge", "Schickt ein Foto zur Challenge"),
    strength: "contact", holdsBack: l("Thinks his photo is not good enough to send in", "Glaubt, sein Foto sei nicht gut genug zum Einschicken"), seen: true,
  },
  {
    need: l("To learn with others and with someone who sees his photos", "Mit anderen zu lernen, und mit jemandem, der seine Fotos sieht"),
    offer: l("Membership for €59 a year: a workshop every month, photo walks in six cities, a word on your photos, refunds within 30 days", "Mitgliedschaft für 59 € im Jahr: jeden Monat ein Workshop, Fotowalks in sechs Städten, ein Wort zu deinen Fotos, Erstattung binnen 30 Tagen"),
    signal: l("Becomes a member within 30 days of his first challenge photo", "Wird binnen 30 Tagen nach seinem ersten Challenge-Foto Mitglied"),
    strength: "buying", holdsBack: l("Free videos everywhere: why pay?", "Kostenlose Videos überall: Warum zahlen?"), seen: true,
  },
  {
    need: l("Someone beside him who points at what he does not see", "Jemanden neben sich, der auf das zeigt, was er nicht sieht"),
    offer: l("The photo walk: ten members, Nele or a member who leads, the blue hour, and a talk afterwards in a café", "Der Fotowalk: zehn Mitglieder, Nele oder ein Mitglied, das führt, die blaue Stunde, und danach ein Gespräch im Café"),
    signal: l("Comes to a workshop or photo walk in his first three months", "Kommt in seinen ersten drei Monaten zu einem Workshop oder Fotowalk"),
    strength: "buying", holdsBack: l("The walks are on Saturdays, when the workshop is open", "Die Walks sind samstags, wenn die Werkstatt offen hat"), seen: true,
  },
  {
    need: l("To be seen, and a reason to keep going", "Gesehen zu werden, und einen Grund, dranzubleiben"),
    offer: l("Three readers' photos in the newsletter every morning, named with their consent, and the next workshop", "Jeden Morgen drei Leserfotos im Newsletter, mit Einverständnis genannt, und der nächste Workshop"),
    signal: l("Renews his membership after the year", "Verlängert seine Mitgliedschaft nach dem Jahr"),
    strength: "buying", holdsBack: l("After the first good photos the next goal is unclear", "Nach den ersten guten Fotos ist das nächste Ziel unklar"), seen: false,
  },
  {
    need: l("To give friends what helped him", "Freunden zu geben, was ihm geholfen hat"),
    offer: l("A link to the video and the challenge with his name on it, beside his photo in the newsletter", "Ein Link zum Video und zur Challenge mit seinem Namen darauf, neben seinem Foto im Newsletter"),
    signal: l("Newsletter sign-ups from a reader's link", "Anmeldungen zum Newsletter über den Link eines Lesers"),
    strength: "interest", holdsBack: l("His link is buried in the newsletter's footer", "Sein Link steckt im Fuß des Newsletters"), seen: true,
  },
];

export const PHOTO_CHANNEL: DemoCompany = {
  key: "photo_channel",
  pack: "growth",
  owner: "Nele",
  company: l("Brennweite", "Brennweite"),
  hire: {
    sells: l("A photography channel: two videos a week, a newsletter every morning and a yearly membership with workshops and photo walks, paid for by members and sponsors", "Ein Fotografie-Kanal: zwei Videos pro Woche, jeden Morgen ein Newsletter und eine Jahresmitgliedschaft mit Workshops und Fotowalks, bezahlt von Mitgliedern und Sponsoren"),
    choices: { stage: "running", earns: "subscription", customer: "Ein Fahrradmechaniker Ende 20, der sich eine gebrauchte Kamera gekauft hat und alles auf Automatik fotografiert", side: "none", buys: "again", found: "social,search,referral,community", goal: "more_customers" },
    systems: ["youtube", "instagram", "website_analytics", "newsletter"], template: "repeat",
    takes: ["enquiries", "community", "visibility", "content"],
  },
  team: {
    enquiries: { name: l("Partnerships", "Partner"), description: l("Reads every sponsor request the same morning, checks it against our rules, makes the offer and keeps the media kit and the contracts.", "Liest jede Sponsor-Anfrage am selben Morgen, prüft sie an unseren Regeln, macht das Angebot und hält Mediakit und Verträge.") },
    community: { name: l("Community", "Community"), description: l("Answers comments and mails, gives a word on every challenge photo, looks after members, their walks and their refunds.", "Beantwortet Kommentare und Mails, sagt etwas zu jedem Challenge-Foto, kümmert sich um Mitglieder, ihre Walks und ihre Erstattungen.") },
    visibility: { name: l("Research", "Recherche"), description: l("Reads what photographers search for and ask, finds the topics, rents the gear for a test and counts what worked.", "Liest, wonach Fotografierende suchen und fragen, findet die Themen, mietet die Ausrüstung für einen Test und zählt, was gewirkt hat.") },
    content: { name: l("Editorial", "Redaktion"), description: l("Writes the newsletter every evening, the scripts and the descriptions, cuts the shorts and plans the week; the thumbnail is Nele's call.", "Schreibt jeden Abend den Newsletter, die Skripte und Beschreibungen, schneidet die Shorts und plant die Woche; das Thumbnail entscheidet Nele.") },
  },
  rules: [
    { kind: "behaviour", title: l("Sponsors never see a video before release", "Sponsoren sehen ein Video nie vor der Veröffentlichung"), text: l("Partnerships declines politely and offers a line in the newsletter instead.", "Partner lehnt höflich ab und bietet stattdessen eine Zeile im Newsletter an."), skills: ["answer_enquiry", "make_offer"] },
    { kind: "value", title: l("Membership refunds without sign-off within", "Erstattung der Mitgliedschaft ohne Freigabe binnen"), text: l("Later ones Community brings to Nele.", "Spätere legt die Community Nele vor."), value: 30, unit: l("days", "Tage") },
    { kind: "value", title: l("Refund for a walk or workshop without sign-off up to", "Erstattung für einen Walk oder Workshop ohne Freigabe bis"), text: l("Above that Community asks Nele.", "Darüber fragt die Community bei Nele."), value: 50, unit: l("€", "€") },
  ],
  // Sponsor deals above €1,000 need Nele's yes (the library's offer rule, at its €1,000); spending on one day above €150 too.
  ruleValues: { spend_day: 150 },
  mandate: l(
    "## What we are\nBrennweite is a photography channel: two videos a week (Monday and Thursday), each on one thing, filmed where the photo is taken; a newsletter every morning at six with one photo, one tip and three readers' photos; and a yearly membership for €59 with a workshop every month and photo walks in six cities. 212,000 subscribe on YouTube, 18,400 read the newsletter, 1,620 are members. Sponsors pay for a mention at minute 4, in Nele's words. Nele photographs, presents and decides the thumbnails; Jakob cuts the long videos.\n\n## What you take over\nThe work around the videos: sponsor requests, comments and mails, the challenge, the members and their walks, the topics and the test gear, the newsletter, the scripts and the shorts. Nothing is published and no deal is signed without Nele's yes where the rules say so.\n\n## Where we want to be in three years\nThe place where people learn to take their camera off auto: 5,000 members.\n\n## Where we want to be in twelve months\n- 900 newsletter sign-ups a week (today 620)\n- 2,500 members (today 1,620)\n- 12 % of challenge entrants become members within 30 days (today 8 %)\n- 60 % of new members on a walk or workshop in their first three months (today 41 %)\n\n## What counts this quarter\n- Everyone with a new camera at Christmas\n- The first walk in the first three months of every membership\n- Readers who bring readers\n\n## What we deliberately do not do\nNo shop, no presets for sale, no sponsor who sees a video before release, no brands from gambling, crypto or fast fashion.\n\n## What could become dangerous for us\nA video that only sells. Members who pay and never come to a walk. Nele answering every comment herself.",
    "## Was wir sind\nBrennweite ist ein Fotografie-Kanal: zwei Videos pro Woche (Montag und Donnerstag), jedes zu einer Sache, gedreht dort, wo das Foto entsteht; jeden Morgen um sechs ein Newsletter mit einem Foto, einem Tipp und drei Fotos von Lesern; und eine Jahresmitgliedschaft für 59 € mit einem Workshop jeden Monat und Fotowalks in sechs Städten. 212.000 haben den Kanal auf YouTube abonniert, 18.400 lesen den Newsletter, 1.620 sind Mitglied. Sponsoren zahlen für eine Erwähnung bei Minute 4, in Neles Worten. Nele fotografiert, moderiert und entscheidet die Thumbnails; Jakob schneidet die langen Videos.\n\n## Was du übernimmst\nDie Arbeit rund um die Videos: Sponsor-Anfragen, Kommentare und Mails, die Challenge, die Mitglieder und ihre Walks, die Themen und die Testausrüstung, den Newsletter, die Skripte und die Shorts. Nichts wird veröffentlicht und kein Deal unterschrieben ohne Neles Ja, wo die Regeln es sagen.\n\n## Wo wir in drei Jahren stehen wollen\nDer Ort, an dem man lernt, die Kamera von der Automatik zu holen: 5.000 Mitglieder.\n\n## Wo wir in zwölf Monaten stehen wollen\n- 900 Anmeldungen zum Newsletter pro Woche (heute 620)\n- 2.500 Mitglieder (heute 1.620)\n- 12 % der Challenge-Teilnehmer werden binnen 30 Tagen Mitglied (heute 8 %)\n- 60 % der neuen Mitglieder in den ersten drei Monaten bei einem Walk oder Workshop (heute 41 %)\n\n## Was in diesem Quartal zählt\n- Alle mit einer neuen Kamera zu Weihnachten\n- Der erste Walk in den ersten drei Monaten jeder Mitgliedschaft\n- Leser, die Leser mitbringen\n\n## Was wir bewusst nicht tun\nKein Shop, keine Presets zum Verkauf, kein Sponsor, der ein Video vor der Veröffentlichung sieht, keine Marken aus Glücksspiel, Krypto oder Fast Fashion.\n\n## Was uns gefährlich werden könnte\nEin Video, das nur verkauft. Mitglieder, die zahlen und nie zu einem Walk kommen. Nele, die jeden Kommentar selbst beantwortet.",
  ),
  knowledge: {
    voice: l(
      "## Who is speaking\nNele, by first name. She has photographed for fifteen years and still remembers her first grainy harbour.\n\n## Tone\nWarm, short, always with a name; concrete: which setting, not \"be creative\". We speak of readers and members, never of \"followers\" or \"users\".\n\n## Never\nPromise that a camera or a lens makes the photo.",
      "## Wer spricht\nNele, mit Vornamen. Sie fotografiert seit fünfzehn Jahren und weiß noch, wie verrauscht ihr erster Hafen war.\n\n## Ton\nWarm, kurz, immer mit Namen; konkret: welche Einstellung, nicht „sei kreativ“. Wir sprechen von Lesern und Mitgliedern, nie von „Followern“ oder „Nutzern“.\n\n## Nie\nVersprechen, dass eine Kamera oder ein Objektiv das Foto macht.",
    ),
    audience: l(
      "## The people\nAdults between 20 and 70 with a camera they do not yet master: the second-hand one, the one for the kids' matches, the one for travelling, the one given for Christmas.\n\n## Where they are\nShorts on YouTube and Instagram, the search on YouTube for one problem (\"sharp at night\", \"children running\"), other channels where Nele is a guest, and their friends.",
      "## Die Menschen\nErwachsene zwischen 20 und 70 mit einer Kamera, die sie noch nicht beherrschen: die gebrauchte, die für die Spiele der Kinder, die fürs Reisen, die zu Weihnachten geschenkte.\n\n## Wo sie sind\nShorts auf YouTube und Instagram, die Suche auf YouTube nach einem Problem („scharf bei Nacht“, „rennende Kinder“), andere Kanäle, bei denen Nele zu Gast ist, und ihre Freunde.",
    ),
    positioning: l(
      "## Who it is for\nPeople who want better photos with the camera they have, one setting at a time.\n\n## What sets us apart\nOne thing per video, filmed where the photo is taken, a tip every morning, and walks where someone points at what you do not see.\n\n## What we compare ourselves with\nThe manual on the shelf and the next lens in the basket, not other channels.\n\n## Brands we never work with\nGambling, crypto, fast fashion.",
      "## Für wen es ist\nMenschen, die mit der Kamera, die sie haben, bessere Fotos machen wollen, eine Einstellung nach der anderen.\n\n## Was uns unterscheidet\nEine Sache pro Video, gedreht dort, wo das Foto entsteht, jeden Morgen ein Tipp, und Walks, auf denen jemand auf das zeigt, was du nicht siehst.\n\n## Womit wir uns vergleichen\nMit der Anleitung im Regal und dem nächsten Objektiv im Warenkorb, nicht mit anderen Kanälen.\n\n## Marken, mit denen wir nie arbeiten\nGlücksspiel, Krypto, Fast Fashion.",
    ),
    measurement: l(
      "## What counts as a new reader\nA sign-up for the morning newsletter. At sign-up we ask one question: what brought you here.\n\n## Activated\nA first photo sent in to the challenge.\n\n## Where the numbers come from\nYouTube's statistics, the newsletter tool and the membership list, read every morning.",
      "## Was als neuer Leser zählt\nEine Anmeldung zum Morgen-Newsletter. Bei der Anmeldung fragen wir eine Sache: Was hat dich hergebracht.\n\n## Aktiviert\nEin erstes Foto, eingeschickt zur Challenge.\n\n## Woher die Zahlen kommen\nDie Statistik von YouTube, das Newsletter-Werkzeug und die Mitgliederliste, jeden Morgen gelesen.",
    ),
    customer_care: l(
      "## How we talk to our community\nWarm, short, always with a name. A word on every challenge photo within a day: one thing that works, one thing to try.\n\n## What we never do\nJudge a photo nobody asked about, discounts out of nothing, more than one mail a week besides the newsletter.\n\n## Refunds\nA membership within 30 days, a walk or workshop up to €50, without asking; everything after or above goes to Nele with the reason.",
      "## Wie wir mit unserer Community sprechen\nWarm, kurz, immer mit Namen. Ein Wort zu jedem Challenge-Foto binnen eines Tages: eine Sache, die gelingt, eine Sache zum Ausprobieren.\n\n## Was wir nie tun\nEin Foto bewerten, nach dem niemand gefragt hat, Rabatte aus dem Nichts, neben dem Newsletter mehr als eine Mail pro Woche.\n\n## Erstattungen\nEine Mitgliedschaft binnen 30 Tagen, ein Walk oder Workshop bis 50 €, ohne zu fragen; alles danach oder darüber geht mit dem Grund an Nele.",
    ),
    frequent_answers: l(
      "## Do I need a better camera?\nAlmost never. Every video is filmed with a camera that costs less than €600 second-hand.\n\n## Where are the walks?\nHamburg, Berlin, Leipzig, Cologne, Munich and Frankfurt, once a month each; the dates are in Monday's newsletter.\n\n## Can I get my membership back?\nWithin 30 days, at once. Later, write to us and say why; Nele decides.",
      "## Brauche ich eine bessere Kamera?\nFast nie. Jedes Video ist mit einer Kamera gedreht, die gebraucht weniger als 600 € kostet.\n\n## Wo sind die Walks?\nHamburg, Berlin, Leipzig, Köln, München und Frankfurt, je einmal im Monat; die Termine stehen im Newsletter am Montag.\n\n## Bekomme ich meine Mitgliedschaft zurück?\nBinnen 30 Tagen sofort. Später schreib uns und sag, warum; Nele entscheidet.",
    ),
    user_messages: l(
      "## Welcome, day one\nHi, Nele here. Tomorrow at six the first tip comes. Try it on your way, that is all.\n\n## After the first challenge photo\nThank you for sending it in. One thing that works, one thing to try next time; and the walk in your city is on the 14th.",
      "## Willkommen, Tag eins\nHallo, hier ist Nele. Morgen um sechs kommt der erste Tipp. Probier ihn auf deinem Weg aus, mehr ist es nicht.\n\n## Nach dem ersten Challenge-Foto\nDanke, dass du es geschickt hast. Eine Sache, die gelingt, eine Sache für das nächste Mal; und der Walk in deiner Stadt ist am 14.",
    ),
    search_terms: l(
      "## Questions for videos\n- \"Nachtfotografie Einstellungen\": we stand 1st\n- \"scharfe Fotos Kinder Fußball\": 2nd\n- \"35mm Objektiv Test\": not yet",
      "## Fragen für Videos\n- „Nachtfotografie Einstellungen“: wir stehen auf Platz 1\n- „scharfe Fotos Kinder Fußball“: Platz 2\n- „35mm Objektiv Test“: noch nicht",
    ),
    competitors: l(
      "## What people would use instead\n- The manual: everything, but three hundred pages.\n- The big gear channels: a new lens every week, little on the camera one has.\n- A course at the adult education centre: a teacher, but Tuesdays at seven.",
      "## Was Menschen stattdessen nutzen würden\n- Die Anleitung: alles drin, aber dreihundert Seiten.\n- Die großen Technik-Kanäle: jede Woche ein neues Objektiv, wenig zur Kamera, die man hat.\n- Ein Kurs an der Volkshochschule: ein Lehrer, aber dienstags um sieben.",
    ),
    places: l(
      "## Places we read\nThe comments under our videos and shorts, the replies to the newsletter, the challenge photos, and the photography forum where beginners ask.\n\n## Where we may answer\nUnder our videos everywhere. In the forum only when someone asks about a setting, always saying who we are.",
      "## Orte, die wir lesen\nDie Kommentare unter unseren Videos und Shorts, die Antworten auf den Newsletter, die Challenge-Fotos, und das Fotoforum, in dem Einsteiger fragen.\n\n## Wo wir antworten dürfen\nUnter unseren Videos überall. Im Forum nur, wenn jemand nach einer Einstellung fragt, immer mit dem Hinweis, wer wir sind.",
    ),
  },
  papers: {
    abilities: l(
      "## What I tried, and it worked\nReading the comments and the sponsor inbox, searching the web, asking AI chats, a helper with its own context, recurring tasks every morning, reading the export of the newsletter tool and the membership list that Nele gave me.\n\n## What did not work\nI cannot post on YouTube as Nele. I write the answer and the description, Nele or Jakob publish.\n\n## How often I wake\nEvery evening at six for the newsletter, every morning at six for the sponsors and at half past seven for the comments.",
      "## Was ich ausprobiert habe, und es ging\nDie Kommentare und das Sponsoren-Postfach lesen, im Web suchen, KI-Chats fragen, ein Helfer mit eigenem Kontext, wiederkehrende Aufgaben jeden Morgen, den Export des Newsletter-Werkzeugs und die Mitgliederliste lesen, die Nele mir gegeben hat.\n\n## Was nicht ging\nIch kann auf YouTube nicht als Nele posten. Ich schreibe die Antwort und die Beschreibung, Nele oder Jakob veröffentlichen.\n\n## Wie oft ich aufwache\nJeden Abend um sechs für den Newsletter, jeden Morgen um sechs für die Sponsoren und um halb acht für die Kommentare.",
    ),
    inventory: l(
      "## The way we chose\nTake over what is there: the last 141 newsletters, the sponsor mails of the year, the challenge photos, Nele's notes on what viewers ask.\n\n## Where each went\nThe videos and shorts into objects, the sponsor requests into enquiries, the questions into Knowledge, the wishes into feedback; readers' names and photos stayed out.",
      "## Der gewählte Weg\nÜbernehmen, was da ist: die letzten 141 Newsletter, die Sponsoren-Mails des Jahres, die Challenge-Fotos, Neles Notizen zu dem, was Zuschauer fragen.\n\n## Wohin was ging\nDie Videos und Shorts in Objekte, die Sponsor-Anfragen in Anfragen, die Fragen ins Wissen, die Wünsche ins Feedback; Namen und Fotos von Lesern blieben draußen.",
    ),
    understanding: l(
      "## In five sentences\nBrennweite helps people take their camera off auto, one setting at a time. They come for four reasons: a short that caught them, blurred photos of their kids, Nele as a guest on another channel, a camera given for Christmas; they all land in a whole video. Who reads the newsletter and sends a photo to the challenge stays; who gets a word on it becomes a member twice as often. Members who come to a walk renew; who never comes, leaves. Sponsors pay for the videos, but only as long as viewers trust that no brand saw a video first.",
      "## In fünf Sätzen\nBrennweite hilft Menschen, ihre Kamera von der Automatik zu holen, eine Einstellung nach der anderen. Sie kommen aus vier Gründen: ein Short, der hängen bleibt, verwackelte Fotos der Kinder, Nele zu Gast bei einem anderen Kanal, eine zu Weihnachten geschenkte Kamera; alle landen in einem ganzen Video. Wer den Newsletter liest und ein Foto zur Challenge schickt, bleibt; wer ein Wort dazu bekommt, wird doppelt so oft Mitglied. Mitglieder, die zu einem Walk kommen, verlängern; wer nie kommt, geht. Sponsoren bezahlen die Videos, aber nur, solange die Zuschauer darauf vertrauen, dass keine Marke ein Video vorher gesehen hat.",
    ),
    goal: l(
      "## Where we want to go\n2,500 members in twelve months (today 1,620), measured week by week in newsletter sign-ups: 900 a week (today 620). Milestone after four weeks: 700 a week, with everyone who gets a camera for Christmas.\n\n## Why this and not another\nNele first said \"more subscribers\". But members come from readers, and readers from four reasons we can reach; more readers, and more of them on the challenge, move the goal most.",
      "## Wohin wir wollen\n2.500 Mitglieder in zwölf Monaten (heute 1.620), Woche für Woche an den Anmeldungen zum Newsletter gemessen: 900 pro Woche (heute 620). Meilenstein nach vier Wochen: 700 pro Woche, mit allen, die zu Weihnachten eine Kamera bekommen.\n\n## Warum dieses und kein anderes\nNele sagte zuerst „mehr Abonnenten“. Aber Mitglieder kommen aus Lesern, und Leser aus vier Gründen, die wir erreichen können; mehr Leser, und mehr davon bei der Challenge, bewegen das Ziel am meisten.",
    ),
    concept: l(
      "## What we do, in which order\nFirst where people look: a short for every video, the search for one problem, Nele as a guest on other channels. Then a word on every challenge photo within a day. Then the first walk in the first three months, with a Sunday date for those who work Saturdays. Then readers' links beside their photos.\n\n## What we leave\nAds. Viewers trust a tip, not a banner.",
      "## Was wir tun, in welcher Reihenfolge\nZuerst dort, wo Menschen suchen: ein Short zu jedem Video, die Suche nach einem Problem, Nele zu Gast bei anderen Kanälen. Dann ein Wort zu jedem Challenge-Foto binnen eines Tages. Dann der erste Walk in den ersten drei Monaten, mit einem Sonntagstermin für alle, die samstags arbeiten. Dann die Links der Leser neben ihren Fotos.\n\n## Was wir lassen\nWerbung. Zuschauer vertrauen einem Tipp, nicht einem Banner.",
    ),
    findings: l(
      "## The findings, by size\n1. New members who come to a walk in their first three months renew twice as often; 41 % do.\n2. Challenge entrants who got a word on their photo within a day became members twice as often as those who got none.\n3. A third of newsletter sign-ups name a short; the search brings a quarter, and the videos on night photography most.\n4. Of 31 sponsor requests a month, 22 do not fit our rules; the ones that fit pay for the videos.",
      "## Die Befunde, nach Größe\n1. Neue Mitglieder, die in den ersten drei Monaten zu einem Walk kommen, verlängern doppelt so oft; 41 % tun es.\n2. Challenge-Teilnehmer, die binnen eines Tages ein Wort zu ihrem Foto bekamen, wurden doppelt so oft Mitglied wie die ohne.\n3. Ein Drittel der Newsletter-Anmeldungen nennt einen Short; die Suche bringt ein Viertel, die Videos zur Nachtfotografie am meisten.\n4. Von 31 Sponsor-Anfragen im Monat passen 22 nicht zu unseren Regeln; die passenden bezahlen die Videos.",
    ),
    buying_timeline: l(
      "## One real member\nMalte, a bike mechanic, told by Nele.\n\n## Before\nA second-hand camera on auto, grainy photos of the harbour at night, a manual of three hundred pages.\n\n## What set it off\nOn a bridge at night: \"In real life it looks so much better.\"\n\n## Looking around\nA 40-second short of ours caught him late at night; he watched the whole video and took the camera off auto.\n\n## The other reasons people come\nMalte's is one of four ways in. A carpenter whose daughter's first goal is a blur searches for shutter speed and finds our video. A student whose travel photos look flat sees Nele as a guest on a travel channel. A retired train driver gets a camera for Christmas and his grandson puts our channel on the television. All four end in the same place: a whole video, and the newsletter below it.\n\n## Trying it\nThe newsletter on the tram, one tip a morning; his first photo without auto for the challenge, light trails at the harbour.\n\n## The doubt\nFree videos everywhere: why pay?\n\n## Deciding\nNele's word on his challenge photo, and a walk in his city: he joined.\n\n## After\n\"Focus on the lamp, not the street!\" on his first walk; his photo among the three in the newsletter, shown to his boss. At a friend's birthday he sent the video and the challenge on.",
      "## Ein echtes Mitglied\nMalte, Fahrradmechaniker, erzählt von Nele.\n\n## Davor\nEine gebrauchte Kamera auf Automatik, verrauschte Fotos vom Hafen bei Nacht, eine Anleitung mit dreihundert Seiten.\n\n## Was es ausgelöst hat\nNachts auf einer Brücke: „In echt sieht das so viel besser aus.“\n\n## Umschauen\nEin 40-Sekunden-Short von uns blieb spät abends bei ihm hängen; er sah das ganze Video und holte die Kamera von der Automatik.\n\n## Die anderen Gründe, aus denen Menschen kommen\nMaltes Weg ist einer von vier. Ein Tischler, dessen Tochter ihr erstes Tor nur als Wischer hat, sucht nach der Belichtungszeit und findet unser Video. Eine Studentin, deren Reisefotos flach aussehen, sieht Nele zu Gast bei einem Reisekanal. Ein Lokführer im Ruhestand bekommt zu Weihnachten eine Kamera, und sein Enkel holt unseren Kanal auf den Fernseher. Alle vier enden am selben Ort: einem ganzen Video, und darunter dem Newsletter.\n\n## Ausprobieren\nDer Newsletter in der Bahn, ein Tipp pro Morgen; sein erstes Foto ohne Automatik für die Challenge, Lichtspuren am Hafen.\n\n## Der Zweifel\nKostenlose Videos überall: Warum zahlen?\n\n## Entscheiden\nNeles Wort zu seinem Challenge-Foto, und ein Walk in seiner Stadt: Er wurde Mitglied.\n\n## Danach\n„Auf die Laterne scharfstellen, nicht auf die Straße!“ auf seinem ersten Walk; sein Foto unter den dreien im Newsletter, seiner Chefin gezeigt. Auf dem Geburtstag eines Freundes hat er das Video und die Challenge weitergeschickt.",
    ),
    working_agreement: l(
      "## What matters most\nThat viewers trust us: no sponsor sees a video before release, and every mention is said in Nele's words.\n\n## What you decide alone\nWhat to write and when, drafts, the numbers, sponsor deals up to €1,000, refunds within the rules, spending up to €150. Ask me for everything above, and for every thumbnail.",
      "## Was am wichtigsten ist\nDass Zuschauer uns vertrauen: Kein Sponsor sieht ein Video vor der Veröffentlichung, und jede Erwähnung ist in Neles Worten gesagt.\n\n## Was du allein entscheidest\nWas geschrieben wird und wann, Entwürfe, die Zahlen, Sponsor-Deals bis 1.000 €, Erstattungen im Rahmen der Regeln, Ausgaben bis 150 €. Frag mich bei allem darüber, und bei jedem Thumbnail.",
    ),
  },
  contracts: ["post", "mention", "feedback", "outreach", "campaign", "experiment", "enquiry", "offer", "customer"],
  sources: [],
  accounts: [
    { key: "youtube", name: l("YouTube, Brennweite", "YouTube, Brennweite"), service: "youtube", handle: "@brennweite", purpose: l("Two videos a week, the shorts and the comments under them", "Zwei Videos pro Woche, die Shorts und die Kommentare darunter"), signIn: "founder", roleKeys: ["content", "community"] },
    { key: "instagram", name: l("Instagram, Brennweite", "Instagram, Brennweite"), service: "instagram", handle: "@brennweite.foto", purpose: l("Shorts and readers' photos", "Shorts und Fotos von Lesern"), signIn: "founder", roleKeys: ["content"] },
    { key: "newsletter", name: l("Morning newsletter", "Morgen-Newsletter"), service: "brevo", handle: "morgen@brennweite.example", purpose: l("The newsletter at six every morning to 18,400 readers", "Der Newsletter jeden Morgen um sechs an 18.400 Leser"), signIn: "vault", roleKeys: ["content"] },
  ],
  stages,
  // One figure per stage of the main path, each measuring the way into the next. The ways in end in the whole
  // video, so its figure counts the newsletter sign-ups of all four and of readers' links.
  stageFigures: [
    { key: "newsletter_signups", name: l("Newsletter sign-ups per week", "Anmeldungen zum Newsletter pro Woche"), target: 900 },
    "newsletter_open_rate",
    { key: "challenge_entries", name: l("Photos sent in to the challenge, last four weeks", "Eingeschickte Fotos zur Challenge, letzte vier Wochen"), target: 1000 },
    { key: "challenge_to_member", name: l("Challenge entrants who become members within 30 days", "Challenge-Teilnehmer, die binnen 30 Tagen Mitglied werden"), unit: "%", target: 12 },
    { key: "member_at_walk", name: l("New members at a walk or workshop in their first three months", "Neue Mitglieder in den ersten drei Monaten bei einem Walk oder Workshop"), unit: "%", target: 60 },
    { key: "membership_renewed", name: l("Members who renew after their year", "Mitglieder, die nach ihrem Jahr verlängern"), unit: "%", target: 80 },
    { key: "signups_reader_link", name: l("Newsletter sign-ups from a reader's link per week", "Anmeldungen zum Newsletter über den Link eines Lesers pro Woche"), target: 160 },
  ],
  // One per way in, in the order of the example's doors: how many sign up for the newsletter for that reason
  // (asked at sign-up). With the 90 from readers' links they are the week's 620.
  doorFigures: [
    { key: "signups_short", name: l("Newsletter sign-ups after one of our shorts, per week", "Anmeldungen zum Newsletter nach einem unserer Shorts, pro Woche"), target: 320 },
    { key: "signups_search", name: l("Newsletter sign-ups who searched for one problem, per week", "Anmeldungen zum Newsletter, die nach einem Problem gesucht haben, pro Woche"), target: 240 },
    { key: "signups_guest", name: l("Newsletter sign-ups after Nele was a guest on another channel, per week", "Anmeldungen zum Newsletter, nachdem Nele bei einem anderen Kanal zu Gast war, pro Woche"), target: 120 },
    { key: "signups_gift", name: l("Newsletter sign-ups with a camera given as a present, per week", "Anmeldungen zum Newsletter mit einer geschenkten Kamera, pro Woche"), target: 100 },
  ],
  libraryKpis: ["followers", "reach_per_week", "posts_per_week", "community_response_hours", "open_mentions", "enquiries_per_week", "enquiry_response_hours", "offer_win_rate"],
  targets: { newsletter_open_rate: 55, followers: 250000, reach_per_week: 300000, posts_per_week: 10, community_response_hours: 12, open_mentions: 3, enquiries_per_week: 40, enquiry_response_hours: 24, offer_win_rate: 35 },
  // Four: one row of tiles, so the heartbeat still shows below them on the landing page's picture of the desk.
  desk: ["newsletter_signups", "newsletter_open_rate", "member_at_walk", "followers"],
  path: { kpi: "newsletter_signups", worst: [560, 700], base: [620, 900], best: [680, 1200] },
  series: [
    { kpi: "newsletter_signups", from: 540, to: 620, noise: 12, weekly: true, by: "visibility" },
    { kpi: "signups_short", from: 200, to: 230, noise: 0, weekly: true, by: "visibility" },
    { kpi: "signups_search", from: 150, to: 170, noise: 0, weekly: true, by: "visibility" },
    { kpi: "signups_guest", from: 60, to: 70, noise: 0, weekly: true, by: "visibility" },
    { kpi: "signups_gift", from: 50, to: 60, noise: 0, weekly: true, by: "visibility" },
    { kpi: "signups_reader_link", from: 80, to: 90, noise: 0, weekly: true, by: "visibility" },
    { kpi: "newsletter_open_rate", from: 50, to: 52, noise: 1, weekly: true, by: "content" },
    { kpi: "challenge_entries", from: 640, to: 780, noise: 10, weekly: true, by: "community" },
    { kpi: "challenge_to_member", from: 7, to: 8, noise: 0, weekly: true, by: "visibility" },
    { kpi: "member_at_walk", from: 38, to: 41, noise: 1, weekly: true, by: "community" },
    { kpi: "membership_renewed", from: 71, to: 72, noise: 0, weekly: true, by: "community" },
    { kpi: "followers", from: 205000, to: 212000, noise: 300, weekly: true, by: "content" },
    { kpi: "reach_per_week", from: 236000, to: 262000, noise: 6000, weekly: true, by: "content" },
    { kpi: "posts_per_week", from: 9, to: 10, noise: 0, weekly: true, by: "content" },
    { kpi: "community_response_hours", from: 26, to: 7, noise: 2, by: "community" },
    { kpi: "open_mentions", from: 9, to: 3, noise: 1, by: "community" },
    { kpi: "enquiries_per_week", from: 34, to: 41, noise: 2, weekly: true, by: "enquiries" },
    { kpi: "enquiry_response_hours", from: 30, to: 9, noise: 2, by: "enquiries" },
    { kpi: "offer_win_rate", from: 28, to: 31, noise: 1, weekly: true, by: "enquiries" },
  ],
  budgets: [["total", 1200], ["tools", 250], ["equipment", 300, l("Equipment", "Ausrüstung")], ["ad_budget_month", 150], ["other", 500]],
  projects: [
    {
      title: l("A short for every long video", "Ein Short zu jedem langen Video"), goal: l("Who scrolls past finds a 40-second short of every video, and the whole video one tap away", "Wer vorbeiscrollt, findet zu jedem Video einen 40-Sekunden-Short, und das ganze Video einen Tipp entfernt"), by: "content", begun: 28, due: -14, done: [27, 22, 16],
      steps: [l("Cut a 40-second short from each of the last ten videos", "Aus jedem der letzten zehn Videos einen 40-Sekunden-Short schneiden"), l("End every short with the one setting that made the photo", "Jeden Short mit der einen Einstellung enden lassen, die das Foto gemacht hat"), l("Put the link to the whole video and the newsletter under each", "Unter jeden den Link zum ganzen Video und zum Newsletter setzen")],
      result: l("Every video now has its short; views up from 236,000 to 262,000 a week, and 230 newsletter sign-ups a week name a short instead of 200.", "Jedes Video hat jetzt seinen Short; Aufrufe von 236.000 auf 262.000 pro Woche, und 230 Anmeldungen zum Newsletter pro Woche nennen einen Short statt 200."), stage: 0, kpi: "reach_per_week", kpiTarget: 300000,
    },
    {
      title: l("A word on every challenge photo within a day", "Ein Wort zu jedem Challenge-Foto binnen eines Tages"), goal: l("No photo sent in to the challenge stays without a word, and members give many of them", "Kein Foto, das zur Challenge kommt, bleibt ohne ein Wort, und viele davon geben Mitglieder"), by: "community", begun: 24, due: -8, done: [23, 17, 10],
      steps: [l("Count the challenge photos of last month that got no word back", "Die Challenge-Fotos des letzten Monats zählen, die kein Wort zurückbekamen"), l("Write the ten short answers to the mistakes seen most often", "Die zehn kurzen Antworten auf die häufigsten Fehler schreiben"), l("Ask members who have been on a walk to take one evening each", "Mitglieder, die schon auf einem Walk waren, bitten, je einen Abend zu übernehmen")],
      result: l("A word within 7 hours instead of 26; 780 photos sent in over four weeks instead of 640.", "Ein Wort binnen 7 Stunden statt 26; 780 eingeschickte Fotos in vier Wochen statt 640."), stage: 2, kpi: "community_response_hours", kpiTarget: 12,
    },
    {
      title: l("The first walk in the first three months", "Der erste Walk in den ersten drei Monaten"), goal: l("Every new member is on a walk or at a workshop before their third month is out", "Jedes neue Mitglied ist bei einem Walk oder Workshop, bevor der dritte Monat um ist"), by: "community", begun: 9, due: 21, done: [7],
      steps: [l("Look at the new members who never came to a walk", "Die neuen Mitglieder ansehen, die nie bei einem Walk waren"), l("Propose a Sunday-morning walk for those who work on Saturdays", "Einen Walk am Sonntagmorgen für alle vorschlagen, die samstags arbeiten"), l("Invite each new member personally to the next walk in their city", "Jedes neue Mitglied persönlich zum nächsten Walk in seiner Stadt einladen"), l("Compare attendance before and after", "Die Teilnahme vorher und nachher vergleichen")],
      stage: 4, kpi: "member_at_walk", kpiTarget: 60,
    },
    {
      title: l("Lens test: the new 35 mm lenses", "Objektivtest: die neuen 35-mm-Objektive"), goal: l("Who searches for the new 35 mm lenses finds our test, and the newsletter below it", "Wer nach den neuen 35-mm-Objektiven sucht, findet unseren Test, und darunter den Newsletter"), by: "visibility", begun: 6, due: 16, done: [3],
      steps: [l("Collect the 40 questions viewers asked about the new lenses", "Die 40 Fragen sammeln, die Zuschauer zu den neuen Objektiven gestellt haben"), l("Rent a test lens for a week", "Ein Testobjektiv für eine Woche mieten"), l("Shoot the test by day and at night", "Den Test bei Tag und bei Nacht drehen"), l("Publish it with the answers to the five questions asked most", "Ihn mit den Antworten auf die fünf meistgestellten Fragen veröffentlichen")],
      stage: 0, kpi: "signups_search", kpiTarget: 240, budget: 150,
    },
    {
      title: l("For everyone with a new camera at Christmas", "Für alle mit einer neuen Kamera zu Weihnachten"), goal: l("Who unwraps a camera on Christmas Eve finds a first week that works, one setting a morning", "Wer an Heiligabend eine Kamera auspackt, findet eine erste Woche, die gelingt, eine Einstellung pro Morgen"), by: "content", begun: 12, due: 14, done: [10, 5],
      steps: [l("The video for the first week with a new camera", "Das Video für die erste Woche mit der neuen Kamera"), l("Seven newsletter mornings, one setting each", "Sieben Newsletter-Morgen, je eine Einstellung"), l("A short for Christmas Eve", "Ein Short für Heiligabend"), l("The newsletter to readers: give a membership", "Der Newsletter an die Leser: Verschenk eine Mitgliedschaft")],
      stage: 0, kpi: "signups_gift", kpiTarget: 100, budget: 200,
    },
    {
      title: l("Readers bring readers", "Leser bringen Leser"), goal: l("A reader whose photo is in the newsletter can pass on the video and the challenge in one tap", "Ein Leser, dessen Foto im Newsletter steht, kann das Video und die Challenge mit einem Tipp weitergeben"), by: "community", begun: 3, due: 40,
      steps: [l("Ask the forty readers whose photos were in the newsletter what they tell friends", "Die vierzig Leser, deren Fotos im Newsletter standen, fragen, was sie Freunden erzählen"), l("Propose to Nele a link to the challenge beside every reader's photo", "Nele einen Link zur Challenge neben jedem Leserfoto vorschlagen"), l("Try it for a month with the readers' photos", "Einen Monat lang mit den Leserfotos ausprobieren")],
      stage: 6, kpi: "signups_reader_link", kpiTarget: 160,
    },
  ],
  records: [
    { daysAgo: 20, by: "content", contract: "post", key: "youtube:nacht-hafen", data: { channel: "youtube", status: "published", subject: "Nachts am Hafen: scharf in drei Einstellungen", reach: 61000, clicks: 1900, installs: 140 } },
    { daysAgo: 18, by: "content", contract: "post", key: "shorts:hafen-40s", data: { channel: "youtube shorts", status: "published", subject: "Der Hafen bei Nacht in 40 Sekunden", reach: 182000, clicks: 2400, installs: 90 } },
    { daysAgo: 13, by: "visibility", contract: "post", key: "youtube:scharf-in-bewegung", data: { channel: "youtube", status: "published", subject: "Scharf in Bewegung: Belichtungszeit am Fußballplatz erklärt", reach: 48000, clicks: 1300, installs: 60 } },
    { daysAgo: 1, by: "content", contract: "post", key: "youtube:nachtshooting-hamburg", data: { channel: "youtube", status: "draft", subject: "Nachtshooting in Hamburg: elf Minuten, ein Objektiv", media: "Video, 11 Minuten", text: "Skript fertig. Thumbnail offen: A der Hafen bei Nacht, B Nele mit der Kamera." } },
    { daysAgo: 15, by: "enquiries", contract: "enquiry", key: "mail:lichtkasten", data: { who: "Lichtkasten", email: "partner@lichtkasten.example", channel: "mail", asks: "Eine Erwähnung unserer Videoleuchte im Video zur Porträtfotografie.", status: "won", answeredAt: "am selben Tag", value: 900 } },
    { daysAgo: 8, by: "community", contract: "mention", key: "youtube:kommentar-iso", data: { place: "youtube", who: "@lichtfaenger", said: "Welche ISO nehmt ihr bei Nacht ohne Stativ?", status: "answered", answer: "So niedrig, wie deine Hand es zulässt: Unter 1/30 s wird es wackelig, dann lieber ISO hoch statt länger belichten. Nele" } },
    { daysAgo: 2, by: "community", contract: "mention", key: "youtube:kommentar-35mm", data: { place: "youtube", who: "@k.weitwinkel", said: "Macht ihr mal einen Test zu den neuen 35-mm-Objektiven?", status: "open" } },
    { daysAgo: 5, by: "community", contract: "feedback", key: "walks-kiel", data: { kind: "missing", said: "Gibt es auch Fotowalks weiter im Norden, etwa in Kiel?", who: "Svenja aus Kiel", status: "passed_on" } },
    { daysAgo: 3, by: "community", contract: "feedback", key: "aufzeichnung-workshop", data: { kind: "unclear", said: "Wo finde ich die Aufzeichnung des Workshops zur Bildbearbeitung?", who: "Timo", status: "answered" } },
    { daysAgo: 11, by: "enquiries", contract: "outreach", key: "fernweh-mit-rucksack", data: { name: "Fernweh mit Rucksack", channel: "email", audience: "Reisekanal mit 340.000 Abonnenten", offered: "Nele als Gast bei einer Bergwanderung, ein Video für beide Kanäle", status: "working", followUp: "Drehtermin im Januar festlegen" } },
    { daysAgo: 7, by: "community", contract: "experiment", key: "walk-sonntag", data: { idea: "Ein Fotowalk am Sonntagmorgen für alle, die samstags arbeiten", measure: "member_at_walk", status: "running" } },
    { daysAgo: 4, by: "content", contract: "campaign", key: "newsletter:erste-woche", data: { kind: "newsletter", status: "planned", subject: "Deine erste Woche mit der neuen Kamera", channel: "newsletter", audience: "18.400 Leser" } },
  ],
  expenses: [
    { daysAgo: 26, by: "content", category: "tools", slug: "newsletter-tool", what: l("Newsletter tool for 18,400 readers, monthly", "Newsletter-Werkzeug für 18.400 Leser, monatlich"), amount: 89, status: "spent", vendor: "Postfach Pro", recurring: true },
    { daysAgo: 22, by: "content", category: "tools", slug: "editing", what: l("Editing software, monthly", "Schnittprogramm, monatlich"), amount: 35, status: "spent", vendor: "Schnittplatz", recurring: true },
    { daysAgo: 8, by: "community", category: "other", slug: "walk-cafe", what: l("A café room for the talk after the Leipzig photo walk", "Ein Raum im Café für das Gespräch nach dem Fotowalk in Leipzig"), amount: 60, status: "spent", vendor: "Café Lindenhof", project: 2 },
    { daysAgo: 2, by: "content", category: "other", slug: "music-licence", what: l("Music licence for the Christmas Eve short", "Musiklizenz für den Short an Heiligabend"), amount: 40, status: "planned", vendor: "Klangarchiv", project: 4 },
    { daysAgo: 0, by: "visibility", category: "equipment", slug: "test-lens", what: l("35 mm test lens, rented for a week", "35-mm-Testobjektiv, für eine Woche gemietet"), amount: 80, status: "spent", vendor: "Leihlinse", project: 3 },
  ],
  calendar: { name: l("Brennweite", "Brennweite"), weekly: l("Monday planning with Nele", "Montagsrunde mit Nele"), weeklyTime: "09:30", event: l("Photo walk: blue hour at the harbour, with the new members", "Fotowalk: blaue Stunde am Hafen, mit den neuen Mitgliedern"), eventIn: 5, place: l("Hamburg, at the harbour", "Hamburg, am Hafen") },
  document: {
    project: 4,
    title: l("Your first week with a new camera", "Deine erste Woche mit der neuen Kamera"),
    text: l(
      "# Your first week with a new camera\n\nSeven mornings, one setting each, for everyone who unwrapped a camera at Christmas.\n\n1. Hold it steady: elbows in, breathe out\n2. Off auto: the aperture setting, and only that\n3. Light from the side, never from behind you\n4. Sharp where it matters: one focus point\n5. Shutter speed: faster than what moves\n6. At night: longer, and something to lean on\n7. Send us your best photo of the week: this month's challenge\n\nBrennweite, the morning newsletter",
      "# Deine erste Woche mit der neuen Kamera\n\nSieben Morgen, je eine Einstellung, für alle, die zu Weihnachten eine Kamera ausgepackt haben.\n\n1. Ruhig halten: Ellbogen an den Körper, ausatmen\n2. Weg von der Automatik: die Blendenvorwahl, und nur die\n3. Licht von der Seite, nie von hinten\n4. Scharf, wo es zählt: ein Fokuspunkt\n5. Belichtungszeit: schneller als das, was sich bewegt\n6. Bei Nacht: länger, und etwas zum Anlehnen\n7. Schick uns dein bestes Foto der Woche: die Challenge des Monats\n\nBrennweite, der Morgen-Newsletter",
    ),
  },
  oldTask: { title: l("Find out which videos bring the most newsletter readers", "Herausfinden, welche Videos die meisten Newsletter-Leser bringen"), done: l("The videos on night photography: a third of all sign-ups name one, most of them after a short. Written into Knowledge.", "Die Videos zur Nachtfotografie: Ein Drittel aller Anmeldungen nennt eines, die meisten nach einem Short. Ins Wissen geschrieben."), by: "visibility" },
  closed: [
    { kind: "approval", by: "community", title: l("Refund Ms Lindner's €89 for the Leipzig photo walk", "Frau Lindner 89 € für den Fotowalk in Leipzig erstatten"), body: l("She booked the walk in Leipzig, which we moved twice, and cannot make the new date. €89 is above your limit of €50 for refunds without sign-off.", "Sie hat den Walk in Leipzig gebucht, den wir zweimal verschoben haben, und kann zum neuen Termin nicht. 89 € liegen über deiner Grenze von 50 € für Erstattungen ohne Freigabe."), answer: l("Yes, refund and apologise.", "Ja, erstatten und entschuldigen.") },
    { kind: "request", by: "visibility", title: l("What counts as a new reader?", "Was zählt als neuer Leser?"), body: l("A newsletter sign-up, or a new subscriber on YouTube?", "Eine Anmeldung zum Newsletter, oder ein neues Abo auf YouTube?"), answer: l("The newsletter. A subscriber may never see us again; a reader hears from us every morning.", "Der Newsletter. Ein Abonnent sieht uns vielleicht nie wieder; ein Leser hört jeden Morgen von uns.") },
  ],
  night: [
    { hour: 18, minute: 24, by: "content", text: l("Newsletter #142 written: the night shoot in Hamburg, and three readers' photos. Scheduled for 06:00 to 18,412 readers; Thursday's script is ready too, with a mention at minute 4 if a sponsor is agreed.", "Newsletter #142 geschrieben: das Nachtshooting in Hamburg, und drei Fotos von Lesern. Für 06:00 an 18.412 Leser eingeplant; das Skript für Donnerstag ist auch fertig, mit einer Erwähnung bei Minute 4, falls ein Sponsor zusagt."), type: "campaign.scheduled", refs: [{ kind: "channel", key: "newsletter" }] },
    { hour: 23, minute: 10, by: "community", text: l("Gave a word on 26 challenge photos of the evening, light trails most of them; the best three are marked for Friday's newsletter.", "26 Challenge-Fotos des Abends kommentiert, die meisten Lichtspuren; die besten drei sind für den Newsletter am Freitag vorgemerkt."), type: "mention.answered" },
    { hour: 6, minute: 0, by: "content", text: l("Newsletter #142 sent to 18,412 readers.", "Newsletter #142 an 18.412 Leser verschickt."), type: "campaign.sent", refs: [{ kind: "channel", key: "newsletter" }] },
    {
      hour: 6, minute: 10, by: "enquiries", text: l("Read 9 sponsor requests, answered 7. Held 2: Tragwerk offers €2,400 for a mention in Thursday's video, above the €1,000 limit, so it is on Nele's desk; Bildwerk 24 wants to see the video before release, against our rule, so I declined politely and offered a line in the newsletter.", "9 Sponsor-Anfragen gelesen, 7 beantwortet. 2 angehalten: Tragwerk bietet 2.400 € für eine Erwähnung im Video am Donnerstag, über der Grenze von 1.000 €, also liegt es bei Nele; Bildwerk 24 will das Video vor der Veröffentlichung sehen, gegen unsere Regel, also habe ich höflich abgesagt und eine Zeile im Newsletter angeboten."), type: "enquiry.checked",
      records: [
        { daysAgo: 0, by: "enquiries", contract: "enquiry", key: "mail:tragwerk", data: { who: "Tragwerk", email: "partner@tragwerk.example", channel: "mail", asks: "Eine Erwähnung unserer Kamerataschen im Video am Donnerstag, dazu eine Zeile im Newsletter. Wir bieten 2.400 €.", status: "offered", value: 2400, offer: "SP-2026-031" } },
        { daysAgo: 0, by: "enquiries", contract: "offer", key: "SP-2026-031", data: { enquiry: "mail:tragwerk", who: "Tragwerk", scope: "Erwähnung bei Minute 4 im Video am Donnerstag, in Neles Worten, und eine Zeile im Newsletter am selben Morgen", amount: 2400, currency: "EUR", status: "draft" } },
        { daysAgo: 0, by: "enquiries", contract: "enquiry", key: "mail:bildwerk-24", data: { who: "Bildwerk 24", email: "kooperation@bildwerk24.example", channel: "mail", asks: "Eine Erwähnung unseres Fotobuch-Angebots; wir würden das Video gern vor der Veröffentlichung sehen.", status: "not_a_fit", answeredAt: "heute früh" } },
      ],
    },
    { hour: 6, minute: 20, by: "visibility", text: l("Topic scan: three topics trend this week, the strongest the new 35 mm lenses, asked for 40 times. Rented a test lens at Leihlinse for €80, under the €150 limit; it arrives tomorrow.", "Themen-Scan: Drei Themen laufen diese Woche, am stärksten die neuen 35-mm-Objektive, 40-mal gefragt. Ein Testobjektiv bei Leihlinse für 80 € gemietet, unter der Grenze von 150 €; es kommt morgen."), type: "topics.checked" },
    { hour: 6, minute: 45, by: "community", text: l("34 comments came in overnight, 31 answered; three are questions for Thursday's video. Mr Arslan's refund after 41 days is on Nele's desk.", "Über Nacht kamen 34 Kommentare, 31 beantwortet; drei sind Fragen zum Video am Donnerstag. Die Erstattung für Herrn Arslan nach 41 Tagen liegt bei Nele."), type: "mention.answered", refs: [{ kind: "channel", key: "youtube" }] },
  ],
  open: [
    { kind: "approval", by: "enquiries", title: l("Accept Tragwerk's offer: €2,400 for a mention in Thursday's video", "Angebot von Tragwerk annehmen: 2.400 € für eine Erwähnung im Video am Donnerstag"), body: l("Tragwerk makes camera bags and is new to us; their bags fit the channel. €2,400 is above your limit of €1,000 for sponsor deals without sign-off. The mention comes at minute 4, in your words, and one line in the newsletter that morning.", "Tragwerk macht Kamerataschen und ist neu bei uns; die Taschen passen zum Kanal. 2.400 € liegen über deiner Grenze von 1.000 € für Sponsor-Deals ohne Freigabe. Die Erwähnung kommt bei Minute 4, in deinen Worten, und eine Zeile im Newsletter an dem Morgen."), refs: [{ kind: "offer", key: "SP-2026-031" }] },
    { kind: "approval", by: "community", title: l("Refund Mr Arslan's membership after 41 days?", "Mitgliedschaft von Herrn Arslan nach 41 Tagen erstatten?"), body: l("He cancelled his yearly membership (€59) after 41 days: no time for the workshops this year. Your limit is 30 days. He has been a member for three years.", "Er hat seine Jahresmitgliedschaft (59 €) nach 41 Tagen gekündigt: Dieses Jahr fehlt ihm die Zeit für die Workshops. Deine Frist sind 30 Tage. Er ist seit drei Jahren Mitglied.") },
    { kind: "request", by: "content", title: l("Thursday's thumbnail: A or B?", "Thumbnail für Donnerstag: A oder B?"), body: l("A shows the harbour at night, B you with the camera. On the last three videos the one with a face did 20 % better. Thumbnails are your call.", "A zeigt den Hafen bei Nacht, B dich mit der Kamera. Bei den letzten drei Videos lief das mit Gesicht 20 % besser. Thumbnails sind deine Entscheidung."), refs: [{ kind: "channel", key: "youtube" }] },
  ],
  runs: {
    follow_up_offer: { by: "enquiries", summary: l("Followed up two sponsor offers of last week: Lichtkasten books a second mention for January, the other brand has not answered and was asked once more.", "Zwei Sponsor-Angebote der letzten Woche nachgefasst: Lichtkasten bucht eine zweite Erwähnung für Januar, die andere Marke hat nicht geantwortet und wurde noch einmal gefragt."), figures: { followed_up: 2, won: 1, lost: 0 } },
    answer_comments: { by: "community", summary: l("34 comments came in overnight, 31 answered; three are questions for Thursday's video and are answered once it is out.", "Über Nacht kamen 34 Kommentare, 31 beantwortet; drei sind Fragen zum Video am Donnerstag und werden beantwortet, sobald es draußen ist."), figures: { messages_answered: 31, waited_over_a_day: 0 } },
    collect_feedback: { by: "community", summary: l("Two pieces of feedback this week: walks further north, in Kiel (passed on to Nele), and where the editing workshop's recording is (answered).", "Zwei Rückmeldungen diese Woche: Walks weiter im Norden, in Kiel (an Nele weitergegeben), und wo die Aufzeichnung des Bildbearbeitungs-Workshops ist (beantwortet)."), figures: { feedback_items: 2, themes: 2 } },
    plan_content_week: { by: "content", summary: l("Week planned: Thursday's night-shoot video, the lens test, two shorts and the seven Christmas mornings of the newsletter.", "Woche geplant: das Video vom Nachtshooting am Donnerstag, der Objektivtest, zwei Shorts und die sieben Weihnachtsmorgen des Newsletters."), figures: { posts_planned: 5, channels: 3 } },
    write_search_article: { by: "visibility", summary: l("Updated the description and chapters of \"Sharp in motion\" with what parents ask; it stands 2nd for \"scharfe Fotos Kinder Fußball\".", "Beschreibung und Kapitel von „Scharf in Bewegung“ um die Fragen der Eltern ergänzt; das Video steht auf Platz 2 für „scharfe Fotos Kinder Fußball“."), figures: { articles_written: 0, articles_updated: 1 } },
    research_keywords: { by: "visibility", summary: l("Topic scan: three topics trend this week; the strongest, the new 35 mm lenses, was asked for 40 times. Chosen next: \"35mm Objektiv Test\".", "Themen-Scan: Drei Themen laufen diese Woche; das stärkste, die neuen 35-mm-Objektive, wurde 40-mal gefragt. Als Nächstes gewählt: „35mm Objektiv Test“."), figures: { keywords_checked: 3, keywords_chosen: 1 } },
    monthly_outlook: { by: "visibility", summary: l("Held the month against the plan's four goals for the year: newsletter sign-ups on the path, members, challenge to member and the first walk behind. Two proposals for January are in the outlook for Monday's planning.", "Den Monat an den vier Jahreszielen des Plans gemessen: Anmeldungen zum Newsletter auf dem Pfad, Mitglieder, Challenge zu Mitglied und der erste Walk dahinter. Zwei Vorschläge für Januar stehen im Ausblick für die Montagsrunde."), figures: { goals_checked: 4, proposals: 2 } },
    weekly_review: { by: "visibility", summary: l("Looked back at the week: comments and challenge photos answered within 7 hours, newsletter sign-ups at 620; the first walk of new members is still the gap. 15 figures below target, most of them the year's goals. Three proposals for next week are in the review.", "Auf die Woche geschaut: Kommentare und Challenge-Fotos binnen 7 Stunden beantwortet, Anmeldungen zum Newsletter bei 620; der erste Walk neuer Mitglieder bleibt die Lücke. 15 Zahlen unter dem Ziel, die meisten davon Jahresziele. Drei Vorschläge für die nächste Woche stehen im Rückblick."), figures: { kpis_off_target: 15, deviations_found: 0, proposals: 3 } },
    challenge_week: { by: "coach", summary: l("Asked three questions about the week; the next review answers them.", "Drei Fragen zur Woche gestellt; der nächste Rückblick beantwortet sie."), figures: { things_checked: 5, questions_filed: 3 } },
  },
  placed: true,
  timetable: [
    // Never reported, though the AI came by later that morning: what the office shows when something did not happen.
    { by: "content", time: "05:00", title: l("Check the backup of the raw footage", "Backup der Rohaufnahmen prüfen") },
    { by: "content", time: "06:00", title: l("Send the morning newsletter", "Morgen-Newsletter verschicken"), summary: l("Newsletter #142 sent to 18,412 readers.", "Newsletter #142 an 18.412 Leser verschickt.") },
    { by: "enquiries", time: "07:00", title: l("Read the sponsor requests", "Sponsor-Anfragen lesen"), summary: l("9 requests read, 7 answered, 1 declined. Tragwerk's €2,400 are above the limit and wait on your desk.", "9 Anfragen gelesen, 7 beantwortet, 1 abgelehnt. Die 2.400 € von Tragwerk liegen über der Grenze und warten auf deinem Schreibtisch.") },
    { by: "visibility", time: "08:00", title: l("Scan for new topics", "Nach neuen Themen suchen"), summary: l("Three topics trend; the new 35 mm lenses lead, asked for 40 times. Test lens rented for €80.", "Drei Themen laufen; vorn die neuen 35-mm-Objektive, 40-mal gefragt. Testobjektiv für 80 € gemietet.") },
    { by: "content", time: "10:30", title: l("Cut the next video's shorts", "Shorts zum nächsten Video schneiden"), summary: l("Two shorts cut from the night shoot, both ready for Thursday.", "Zwei Shorts aus dem Nachtshooting geschnitten, beide fertig für Donnerstag.") },
    { by: "visibility", time: "14:00", title: l("Check how the videos rank", "Prüfen, wo die Videos stehen"), summary: l("\"Sharp in motion\" stands 2nd, up from 4th.", "„Scharf in Bewegung“ steht auf Platz 2, vorher Platz 4.") },
    { by: "community", time: "18:00", title: l("Give a word on the challenge photos", "Challenge-Fotos kommentieren"), summary: l("26 photos of the evening, the best three marked for Friday's newsletter.", "26 Fotos des Abends, die besten drei für den Newsletter am Freitag vorgemerkt.") },
  ],
  mails: {
    account: "hallo@brennweite.example",
    log: {
      enquiries: l("Answered the sponsors' mail: Lichtkasten is booked for January, Bildwerk 24 declined with thanks, Stativwerk asked once more.", "Die Mails der Sponsoren beantwortet: Lichtkasten ist für Januar gebucht, Bildwerk 24 dankend abgelehnt, Stativwerk noch einmal gefragt."),
      visibility: l("Rented the test lens by mail at Leihlinse for a week, €80.", "Das Testobjektiv per Mail bei Leihlinse für eine Woche gemietet, 80 €."),
      community: l("Answered the readers' mail: the walk in Kiel, the workshop's recording, Ms Lindner's refund.", "Die Mails der Leser beantwortet: der Walk in Kiel, die Aufzeichnung des Workshops, die Erstattung für Frau Lindner."),
      content: l("Confirmed the music licence for the Christmas Eve short.", "Die Musiklizenz für den Short an Heiligabend bestätigt."),
    },
    threads: [
      { key: "leihlinse", name: "Leihlinse", email: "verleih@leihlinse.example", subject: l("Rent the new 35 mm lens for a week", "Neues 35-mm-Objektiv für eine Woche mieten"), mails: [
        { daysAgo: 0, time: "06:16", by: "visibility", text: l("Good morning,\n\nwe would like to rent the new 35 mm f/1.8 for a week, from tomorrow, for a test on our channel. €80 as on your site. Please send it to the studio in Hamburg.\n\nBrennweite", "Guten Morgen,\n\nwir möchten das neue 35 mm f/1.8 ab morgen für eine Woche mieten, für einen Test auf unserem Kanal. 80 € wie auf eurer Seite. Bitte ins Studio nach Hamburg schicken.\n\nBrennweite") },
        { daysAgo: 0, time: "06:31", by: "them", text: l("Good morning! The lens goes out today and is with you tomorrow before noon. The invoice is attached. Do you need the filter as well?", "Guten Morgen! Das Objektiv geht heute raus und ist morgen vor zwölf bei euch. Die Rechnung hängt an. Braucht ihr den Filter auch?"), file: { name: "Rechnung-Leihlinse-2214.pdf", text: l("Leihlinse, invoice 2214: 35 mm f/1.8, one week, EUR 80.00", "Leihlinse, Rechnung 2214: 35 mm f/1.8, eine Woche, 80,00 EUR") } },
      ] },
      { key: "lichtkasten", name: "Lichtkasten", email: "partner@lichtkasten.example", subject: l("A second mention in January?", "Eine zweite Erwähnung im Januar?"), mails: [
        { daysAgo: 6, time: "09:10", by: "enquiries", text: l("Hello,\n\nyour video light did well with our viewers. In January Nele films portraits by window light; a second mention would fit there. €900 as last time?", "Hallo,\n\neure Videoleuchte kam bei unseren Zuschauern gut an. Im Januar dreht Nele Porträts mit Fensterlicht, da würde eine zweite Erwähnung passen. 900 € wie beim letzten Mal?") },
        { daysAgo: 1, time: "16:45", by: "them", text: l("January suits us very well, please book it. Same terms as last time.", "Januar passt uns sehr gut, bitte bucht das ein. Gleiche Bedingungen wie beim letzten Mal.") },
        { daysAgo: 0, time: "06:12", by: "enquiries", text: l("Booked: the portrait video in January, in Nele's words, €900. You get the date as soon as filming is fixed.", "Eingebucht: das Porträtvideo im Januar, in Neles Worten, 900 €. Den Termin bekommt ihr, sobald der Dreh steht.") },
      ] },
      { key: "bildwerk", name: "Bildwerk 24", email: "kooperation@bildwerk24.example", subject: l("Mention of our photo books", "Erwähnung unserer Fotobücher"), mails: [
        { daysAgo: 1, time: "19:30", by: "them", text: l("We would like a mention of our photo books. We would want to see the video before it is released.", "Wir hätten gern eine Erwähnung unserer Fotobücher. Das Video würden wir vor der Veröffentlichung gern sehen.") },
        { daysAgo: 0, time: "06:08", by: "enquiries", text: l("Thank you for asking. We never show a video before release, so a mention does not work out. A line in the morning newsletter would be possible, marked as an ad.", "Danke für die Anfrage. Wir zeigen Videos nie vor der Veröffentlichung, eine Erwähnung geht deshalb nicht. Möglich wäre eine Zeile im Morgen-Newsletter, als Anzeige gekennzeichnet.") },
      ] },
      { key: "tragwerk", name: "Tragwerk", email: "partner@tragwerk.example", read: true, subject: l("€2,400 for a mention on Thursday", "2.400 € für eine Erwähnung am Donnerstag"), mails: [
        { daysAgo: 1, time: "22:14", by: "them", text: l("Hello Nele, we make camera bags and would love to be in Thursday's video, with a line in the newsletter. We offer €2,400. Our new bags are attached.", "Hallo Nele, wir machen Kamerataschen und wären gern im Video am Donnerstag dabei, dazu eine Zeile im Newsletter. Wir bieten 2.400 €. Unsere neuen Taschen hängen an."), file: { name: "Tragwerk-Taschen-2027.pdf", text: l("Tragwerk camera bags 2027", "Tragwerk Kamerataschen 2027") } },
      ] },
      { key: "arslan", name: "Kemal Arslan", email: "k.arslan@example.org", read: true, subject: l("Cancelling my membership", "Kündigung meiner Mitgliedschaft"), mails: [
        { daysAgo: 1, time: "21:02", by: "them", text: l("I am cancelling my yearly membership, I have no time for the workshops this year. I know the 30 days are over. Could I still have the €59 back?", "Ich kündige meine Jahresmitgliedschaft, mir fehlt dieses Jahr die Zeit für die Workshops. Ich weiß, die 30 Tage sind vorbei. Bekomme ich die 59 € trotzdem zurück?") },
      ] },
      { key: "klangarchiv", name: "Klangarchiv", email: "lizenzen@klangarchiv.example", subject: l("Music licence for your short", "Musiklizenz für euren Short"), mails: [
        { daysAgo: 2, time: "11:20", by: "them", text: l("The licence for the piece is €40, for one short, without an end date. The offer is attached.", "Die Lizenz für das Stück kostet 40 €, für einen Short, ohne Ablauf. Das Angebot hängt an."), file: { name: "Angebot-Klangarchiv.pdf", text: l("Klangarchiv, offer: one short, EUR 40.00", "Klangarchiv, Angebot: ein Short, 40,00 EUR") } },
        { daysAgo: 1, time: "10:05", by: "content", text: l("That suits us, we take it. The short comes out on Christmas Eve.", "Das passt, wir nehmen es. Der Short erscheint an Heiligabend.") },
      ] },
      { key: "stativwerk", name: "Stativwerk", email: "marketing@stativwerk.example", subject: l("Our offer for February", "Unser Angebot für Februar"), mails: [
        { daysAgo: 8, time: "10:30", by: "enquiries", text: l("Here is our offer for a mention in the video on long exposures: €800, in Nele's words.", "Hier unser Angebot für eine Erwähnung im Video über Langzeitbelichtung: 800 €, in Neles Worten.") },
        { daysAgo: 1, time: "09:15", by: "enquiries", text: l("Did you get round to our offer? We hold February for you until the end of the year.", "Seid ihr schon zu unserem Angebot gekommen? Wir halten euch den Februar bis Jahresende frei.") },
      ] },
      { key: "svenja", name: "Svenja Petersen", email: "svenja.petersen@example.org", subject: l("Photo walks in Kiel?", "Fotowalks in Kiel?"), mails: [
        { daysAgo: 5, time: "20:12", by: "them", text: l("I read you every morning. Are there photo walks further north too, in Kiel for example?", "Ich lese euch jeden Morgen. Gibt es auch Fotowalks weiter im Norden, etwa in Kiel?") },
        { daysAgo: 4, time: "08:40", by: "community", text: l("Dear Svenja, Kiel is on the list for next year. The dates are in Friday's newsletter.", "Liebe Svenja, Kiel steht für nächstes Jahr auf der Liste. Die Termine stehen am Freitag im Newsletter.") },
      ] },
      { key: "timo", name: "Timo Wirth", email: "timo.wirth@example.org", subject: l("Where is the workshop's recording?", "Wo ist die Aufzeichnung des Workshops?"), mails: [
        { daysAgo: 3, time: "18:22", by: "them", text: l("Where do I find the recording of the workshop on editing?", "Wo finde ich die Aufzeichnung des Workshops zur Bildbearbeitung?") },
        { daysAgo: 3, time: "19:05", by: "community", text: l("It is in the members' area under Workshops, December.", "Sie liegt im Mitgliederbereich unter Workshops, Dezember.") },
      ] },
      { key: "lindenhof", name: "Café Lindenhof", email: "hallo@cafe-lindenhof.example", subject: l("The room after our walk", "Der Raum nach unserem Walk"), mails: [
        { daysAgo: 9, time: "14:10", by: "founder", text: l("Thank you for Saturday, everyone felt at home. May we come again in spring?", "Danke für den Samstag, alle haben sich wohlgefühlt. Dürfen wir im Frühjahr wiederkommen?") },
        { daysAgo: 8, time: "09:32", by: "them", text: l("Any time! Tell us two weeks ahead and we keep the back room free.", "Jederzeit! Sagt uns zwei Wochen vorher Bescheid, dann halten wir den hinteren Raum frei.") },
        { daysAgo: 8, time: "12:00", by: "founder", text: l("Wonderful, we will.", "Wunderbar, machen wir.") },
      ] },
      { key: "lindner", name: "Petra Lindner", email: "p.lindner@example.org", subject: l("Photo walk in Leipzig", "Fotowalk in Leipzig"), mails: [
        { daysAgo: 13, time: "17:48", by: "them", text: l("The walk was moved twice and I cannot make the new date. May I have my €89 back?", "Der Walk wurde zweimal verschoben, und zum neuen Termin kann ich nicht. Bekomme ich meine 89 € zurück?") },
        { daysAgo: 12, time: "11:15", by: "community", text: l("Dear Ms Lindner, we are sorry about the two changes. The €89 are on their way back to you.", "Liebe Frau Lindner, die beiden Verschiebungen tun uns leid. Die 89 € sind auf dem Weg zurück zu Ihnen.") },
      ] },
      { key: "postfach", name: "Postfach Pro", email: "news@postfach-pro.example", newsletter: true, subject: l("What is new in December", "Neu im Dezember"), mails: [
        { daysAgo: 2, time: "07:00", by: "them", text: l("Three new templates for your newsletter.", "Drei neue Vorlagen für deinen Newsletter.") },
      ] },
    ],
  },
  atWork: [
    { by: "enquiries", working: true, title: l("Update the media kit with December's figures", "Das Mediakit mit den Zahlen vom Dezember aktualisieren"), next: l("Send it to the two brands that asked for it", "Es an die zwei Marken schicken, die danach gefragt haben") },
    { by: "community", from: "content", working: true, title: l("Pick three readers' photos for Friday's newsletter", "Drei Leserfotos für den Newsletter am Freitag auswählen"), next: l("Ask the three whether we may name them", "Die drei fragen, ob wir sie nennen dürfen") },
    { by: "visibility", working: true, title: l("Write the questions for the lens test", "Die Fragen für den Objektivtest schreiben"), next: l("Sort the 40 viewer questions into the five asked most", "Die 40 Fragen der Zuschauer zu den fünf meistgestellten ordnen") },
  ],
  talk: {
    team: [
      { hoursAgo: 46, by: "visibility", text: l("Topics for next week: the new 35 mm lenses lead, asked for 40 times under our videos. I'd rent one for the test; €80 for a week, under the limit.", "Themen für nächste Woche: Die neuen 35-mm-Objektive liegen vorn, 40-mal unter unseren Videos gefragt. Ich würde eins für den Test mieten; 80 € für eine Woche, unter der Grenze.") },
      { hoursAgo: 30, by: "community", text: l("@content Svenja from Kiel asks for a photo walk in the north. Can Friday's newsletter say where the walks go next year?", "@content Svenja aus Kiel fragt nach einem Fotowalk im Norden. Kann der Newsletter am Freitag sagen, wohin die Walks nächstes Jahr gehen?"), task: "content" },
      { hoursAgo: 28, by: "content", text: l("Yes, with the dates for Kiel and Leipzig. I'll put it under the readers' photos.", "Ja, mit den Terminen für Kiel und Leipzig. Ich setze es unter die Leserfotos.") },
      { hoursAgo: 20, by: "cofounder", text: l("Sign-ups from a reader's link are at 90 a week, not much over half the target. That is where \"Readers bring readers\" starts; @community, whose photos were in the newsletter most often?", "Anmeldungen über den Link eines Lesers stehen bei 90 pro Woche, kaum mehr als das halbe Ziel. Da setzt „Leser bringen Leser“ an; @community, wessen Fotos standen am häufigsten im Newsletter?") },
      { hoursAgo: 18, by: "community", text: l("Fourteen readers, more than twice each. I'll ask them first once the link is there.", "Vierzehn Leser, jeder mehr als zweimal. Die frage ich zuerst, sobald der Link da ist.") },
      { hoursAgo: 3, by: "content", text: l("@founder Thursday's thumbnail is on your desk: A the harbour at night, B you with the camera. If neither is right, say what you would change.", "@founder Das Thumbnail für Donnerstag liegt auf deinem Schreibtisch: A der Hafen bei Nacht, B du mit der Kamera. Wenn keins passt, sag, was du ändern würdest.") },
      { hoursAgo: 1.5, by: "founder", text: l("Seen it, I'll decide after the morning call. @enquiries keep Tragwerk warm until then, I like their bags.", "Gesehen, ich entscheide nach der Morgenrunde. @enquiries halte Tragwerk bis dahin warm, mir gefallen ihre Taschen.") },
    ],
    teamWall: {
      board: { hoursAgo: 0.25, by: "cofounder", agreed: [l("Friday's newsletter names next year's walks, Kiel and Leipzig", "Der Newsletter am Freitag nennt die Walks im nächsten Jahr, Kiel und Leipzig"), l("The test lens is rented, the test is shot by day and at night", "Das Testobjektiv ist gemietet, der Test wird bei Tag und bei Nacht gedreht")], open: [l("Thursday's thumbnail waits for Nele's word", "Das Thumbnail für Donnerstag wartet auf Neles Wort")], next: [l("Ask the fourteen readers first, once the reader link is there", "Die vierzehn Leser zuerst fragen, sobald der Leserlink da ist")] },
      lines: [2, 4, 7],
      stage: 4,
    },
    project: { project: 2, lines: [
      { hoursAgo: 40, by: "community", text: l("Of last month's 64 new members, 26 have been on a walk; most of the others work on Saturdays.", "Von den 64 neuen Mitgliedern des letzten Monats waren 26 bei einem Walk; die meisten anderen arbeiten samstags.") },
      { hoursAgo: 22, by: "content", text: l("The Sunday-morning walk goes into Friday's newsletter, with Nele's photo from the last one.", "Der Walk am Sonntagmorgen kommt in den Newsletter am Freitag, mit Neles Foto vom letzten.") },
      { hoursAgo: 4, by: "cofounder", text: l("@community The invitations to the next walk wait for Nele's yes; the list of new members is in Documents. Sunday holds.", "@community Die Einladungen zum nächsten Walk warten auf Neles Ja; die Liste der neuen Mitglieder liegt bei den Dokumenten. Sonntag steht.") },
    ], wall: {
      board: { hoursAgo: 0.4, by: "community", agreed: [l("A Sunday-morning walk for those who work on Saturdays", "Ein Walk am Sonntagmorgen für alle, die samstags arbeiten"), l("Every new member gets a personal invitation", "Jedes neue Mitglied bekommt eine persönliche Einladung")], open: [l("The invitations wait for Nele's yes", "Die Einladungen warten auf Neles Ja")], next: [l("Friday's newsletter with the Sunday walk", "Der Newsletter am Freitag mit dem Sonntagswalk")] },
      lines: [3],
    } },
    rooms: [
      {
        hoursAgo: 620, wall: {
          board: { hoursAgo: 3, by: "visibility", agreed: [l("Monday: the wall's figures, one idea per gap", "Montags: die Zahlen der Wand, eine Idee je Lücke"), l("A word on every challenge photo within a day", "Ein Wort zu jedem Challenge-Foto binnen eines Tages")], open: [l("Challenge to member: 8 % against 12", "Challenge zu Mitglied: 8 % gegen 12")], next: [l("The best three challenge photos in Friday's newsletter", "Die besten drei Challenge-Fotos im Newsletter am Freitag")] },
          lines: [2],
          kpis: ["challenge_to_member", "challenge_entries"],
          stage: 2,
        }, title: l("Growth", "Wachstum"), members: ["visibility", "content", "community", "cofounder"],
        lines: [
          { hoursAgo: 619, by: "cofounder", text: l("This group turns viewers into readers and readers into members, for good. Monday we look at the wall: sign-ups, challenge photos, challenge to member.", "Diese Gruppe macht dauerhaft aus Zuschauern Leser und aus Lesern Mitglieder. Montags schauen wir auf die Wand: Anmeldungen, Challenge-Fotos, Challenge zu Mitglied.") },
          { hoursAgo: 190, by: "visibility", text: l("Monday: challenge to member at 7 %, the target is 12. Who got a word on their challenge photo becomes a member twice as often.", "Montag: Challenge zu Mitglied bei 7 %, das Ziel sind 12. Wer ein Wort zu seinem Challenge-Foto bekam, wird doppelt so oft Mitglied.") },
          { hoursAgo: 130, by: "content", text: l("Then every challenge photo gets a word, and the best three go into the newsletter.", "Dann bekommt jedes Challenge-Foto ein Wort, und die besten drei kommen in den Newsletter.") },
          { hoursAgo: 40, by: "visibility", text: l("\"Sharp in motion\" stands 2nd in the search for sharp photos of children; it brings 170 sign-ups a week.", "„Scharf in Bewegung“ steht auf Platz 2 bei der Suche nach scharfen Fotos von Kindern; es bringt 170 Anmeldungen pro Woche.") },
        ],
      },
      {
        hoursAgo: 600, wall: {
          board: { hoursAgo: 4, by: "community", agreed: [l("Every comment and challenge photo answered within a day", "Jeder Kommentar und jedes Challenge-Foto binnen eines Tages beantwortet"), l("Ten helps, a thank-you and a workshop place", "Zehn Hilfen, ein Dankeschön und ein Workshop-Platz")], open: [l("What happens when a walk is moved", "Was passiert, wenn ein Walk verschoben wird")], next: [l("The rule for moved walks in the newsletter", "Die Regel für verschobene Walks in den Newsletter")] },
          lines: [2],
          kpis: ["community_response_hours", "member_at_walk"],
        }, title: l("Community", "Community"), members: ["community", "content", "cofounder"],
        lines: [
          { hoursAgo: 599, by: "cofounder", text: l("The community for good: every comment and challenge photo answered within a day, the walks, and members who help each other.", "Die Community dauerhaft: jeder Kommentar und jedes Challenge-Foto binnen eines Tages beantwortet, die Walks, und Mitglieder, die einander helfen.") },
          { hoursAgo: 170, by: "community", text: l("780 challenge photos in four weeks, all answered, 240 of them by members.", "780 Challenge-Fotos in vier Wochen, alle beantwortet, 240 davon von Mitgliedern.") },
          { hoursAgo: 80, by: "content", text: l("Members who helped ten times get a thank-you and a free place at a workshop. Nine this month.", "Mitglieder, die zehnmal geholfen haben, bekommen ein Dankeschön und einen freien Platz in einem Workshop. Diesen Monat neun.") },
          { hoursAgo: 12, by: "community", text: l("@content Three questions this week about walks that were moved. Shall the newsletter say plainly what happens when a walk moves?", "@content Diese Woche drei Fragen zu verschobenen Walks. Soll der Newsletter klar sagen, was passiert, wenn ein Walk verschoben wird?") },
        ],
      },
      {
        hoursAgo: 580, wall: {
          board: { hoursAgo: 2, by: "enquiries", agreed: [l("Every mention at minute 4, in Nele's words", "Jede Erwähnung bei Minute 4, in Neles Worten"), l("Sponsors never see a video before release", "Sponsoren sehen ein Video nie vor der Veröffentlichung")], open: [l("Which brands get the new media kit first", "Welche Marken das neue Mediakit zuerst bekommen")], next: [l("The media kit with December's figures", "Das Mediakit mit den Zahlen vom Dezember")] },
          lines: [4],
          kpis: ["enquiries_per_week"],
          document: { hoursAgo: 400, by: "content", title: l("Media kit", "Mediakit"), text: l("- Who watches: 205,000 subscribers, two videos a week, photography with the camera one has\n- The newsletter: 18,000 readers every morning at six, half of them open it\n- What we offer: one mention at minute 4, in Nele's words, and a line in the newsletter\n- What we never do: show a video before release, work with gambling, crypto or fast fashion", "- Wer zuschaut: 205.000 Abonnenten, zwei Videos pro Woche, Fotografie mit der Kamera, die man hat\n- Der Newsletter: 18.000 Leser jeden Morgen um sechs, die Hälfte öffnet ihn\n- Was wir anbieten: eine Erwähnung bei Minute 4, in Neles Worten, und eine Zeile im Newsletter\n- Was wir nie tun: ein Video vor der Veröffentlichung zeigen, mit Glücksspiel, Krypto oder Fast Fashion arbeiten") },
        }, title: l("Sponsors", "Sponsoren"), members: ["enquiries", "content", "cofounder"], wakeAll: true,
        lines: [
          { hoursAgo: 579, by: "cofounder", text: l("Sponsors through one door: every request read the same morning and checked against our rules; what fits goes into a video, above €1,000 only with Nele's yes.", "Sponsoren durch eine Tür: jede Anfrage am selben Morgen gelesen und an unseren Regeln geprüft; was passt, kommt in ein Video, über 1.000 € nur mit Neles Ja.") },
          { hoursAgo: 210, by: "enquiries", text: l("Last month: 31 requests, 22 declined (gambling, crypto, fast fashion), 6 answered with the media kit, 3 deals under the limit.", "Letzten Monat: 31 Anfragen, 22 abgesagt (Glücksspiel, Krypto, Fast Fashion), 6 mit dem Mediakit beantwortet, 3 Deals unter der Grenze.") },
          { hoursAgo: 95, by: "content", text: l("Every mention goes at minute 4 and is said in Nele's words, never read from the brand's text.", "Jede Erwähnung kommt bei Minute 4 und ist in Neles Worten gesagt, nie vom Text der Marke abgelesen.") },
          { hoursAgo: 22, by: "enquiries", text: l("Lichtkasten books a second mention for January, €900, under the limit. The media kit with December's figures follows.", "Lichtkasten bucht eine zweite Erwähnung für Januar, 900 €, unter der Grenze. Das Mediakit mit den Zahlen vom Dezember folgt.") },
        ],
      },
      {
        hoursAgo: 72, wall: {
          board: { hoursAgo: 16, by: "visibility", agreed: [l("Booked by six in the morning, out the same day", "Bis sechs Uhr morgens gebucht, am selben Tag raus"), l("Where the gear came from goes into the description", "Woher die Ausrüstung kam, steht in der Beschreibung")], open: [l("Whether we rent the 50 mm in January too", "Ob wir im Januar auch das 50 mm mieten")], next: [l("The lens back within the week", "Das Objektiv binnen der Woche zurück")] },
          lines: [2, 4],
          kpis: ["signups_search"],
        }, contact: { name: "Leihlinse", email: "verleih@leihlinse.example", relation: "supplier" }, members: ["visibility", "content", "cofounder"], guest: { name: "Dana Albers", email: "dana@leihlinse.example", app: "Claude" },
        lines: [
          { hoursAgo: 71, by: "cofounder", text: l("Welcome, Dana. Here we keep the test gear for our videos: what, when, and back by when.", "Willkommen, Dana. Hier halten wir die Testausrüstung für unsere Videos fest: was, wann, und bis wann zurück.") },
          { hoursAgo: 39, by: "guest", text: l("@visibility The new 35 mm lens is held for you. Booked by six in the morning, it goes out the same day.", "@visibility Das neue 35-mm-Objektiv ist für euch zurückgelegt. Bis sechs Uhr morgens gebucht, geht es am selben Tag raus.") },
          { hoursAgo: 36, by: "visibility", text: l("Then I book it at six on the morning we need it; we shoot by day and at night.", "Dann buche ich es um sechs an dem Morgen, an dem wir es brauchen; wir drehen bei Tag und bei Nacht.") },
          { hoursAgo: 19, by: "guest", text: l("@content Could you say in the video where the lens came from? Our customers ask whether rented gear is any good.", "@content Könntet ihr im Video sagen, woher das Objektiv kam? Unsere Kunden fragen, ob gemietete Ausrüstung etwas taugt."), task: "content" },
          { hoursAgo: 17, by: "content", text: l("Gladly, in the description, as for every piece of gear we use; not as an advertisement.", "Gern, in der Beschreibung, wie bei jedem Teil, das wir benutzen; nicht als Werbung.") },
        ],
      },
    ],
  },
  task: l("Look at which new members of the last three months were never on a walk or at a workshop, and why", "Sieh dir an, welche neuen Mitglieder der letzten drei Monate nie bei einem Walk oder Workshop waren und warum"),
  journeyTask: { stage: 4, text: l("More new members come to their first walk\nAt a walk or workshop in the first three months is at 41 %, the target says 60. Look at the new members who never came and propose what changes.", "Mehr neue Mitglieder kommen zu ihrem ersten Walk\nIn den ersten drei Monaten bei einem Walk oder Workshop stehen bei 41 %, das Ziel sagt 60. Sieh dir die neuen Mitglieder an, die nie dabei waren, und schlag vor, was sich ändert.") },
  access: "Claude",
};
