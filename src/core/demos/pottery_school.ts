/**
 * Drehscheibe, an online pottery school with a community, sold as a membership: the sandbox's example told from
 * the Customer journey page's story of the same key (the nurse on shifts, from beginners' crooked bowls to her own
 * mugs and a colleague she sends to the free lesson). Four ways in lead to the free first lesson: screens after
 * every shift, a gift voucher, a video that caught her, no studio nearby. Beginners helping beginners is what keeps
 * members, and members' links bring the next ones. Every figure here agrees with the plan, the KPI paths, the runs
 * and the night.
 */
import type { Locale } from "@/i18n/locales";
import type { DemoCompany } from "../demo-companies";
import type { StageFacts } from "../demo-stories";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

/** What the story on the journey page does not tell, per stage of its main path in its order. */
const stages: StageFacts[] = [
  {
    need: l("To see that beginners like her really manage it", "Zu sehen, dass Einsteiger wie sie es wirklich schaffen"),
    offer: l("The community's wall of first crooked bowls, open to everyone, with the free first lesson above it", "Die Wand mit den ersten schiefen Schalen der Community, für alle offen, darüber die kostenlose erste Lektion"),
    signal: l("Signs up for the free first lesson", "Meldet sich zur kostenlosen ersten Lektion an"),
    strength: "interest", holdsBack: l("Thinks she needs a wheel, a kiln and talent before she may start", "Glaubt, sie braucht Scheibe, Brennofen und Talent, bevor sie anfangen darf"), seen: true,
  },
  {
    need: l("To get through the first collapse without giving up", "Den ersten Einsturz zu überstehen, ohne aufzugeben"),
    offer: l("The free lesson on centring, filmed from above on the teacher's hands, and a photo of her try in the beginners' corner", "Die kostenlose Lektion zum Zentrieren, von oben auf die Hände der Lehrerin gefilmt, und ein Foto ihres Versuchs in der Einsteigerecke"),
    signal: l("Finishes the free lesson and shows her first try", "Schließt die kostenlose Lektion ab und zeigt ihren ersten Versuch"),
    strength: "contact", holdsBack: l("Nobody answers her photo, and she thinks it is her", "Niemand antwortet auf ihr Foto, und sie denkt, es liegt an ihr"), seen: true,
  },
  {
    need: l("Someone who sees her hands, at a time that fits her shifts", "Jemanden, der ihre Hände sieht, zu einer Zeit, die zu ihren Schichten passt"),
    offer: l("Membership for €19 a month or €190 a year: every course, a live lesson every month with its recording, the community", "Mitgliedschaft für 19 € im Monat oder 190 € im Jahr: alle Kurse, jeden Monat eine Live-Stunde mit Aufzeichnung, die Community"),
    signal: l("Becomes a member within 30 days of the free lesson", "Wird binnen 30 Tagen nach der kostenlosen Lektion Mitglied"),
    strength: "buying", holdsBack: l("Another subscription beside the ones she does not use", "Noch ein Abo neben denen, die sie nicht nutzt"), seen: true,
  },
  {
    need: l("To be told what she cannot see herself", "Gesagt zu bekommen, was sie selbst nicht sieht"),
    offer: l("The monthly live lesson: twelve windows, the teacher watching each pair of hands, and a second date for those on shift", "Die monatliche Live-Stunde: zwölf Fenster, die Lehrerin schaut auf jedes Paar Hände, und ein zweiter Termin für alle im Dienst"),
    signal: l("Joins her first live lesson", "Ist bei ihrer ersten Live-Stunde dabei"),
    strength: "buying", holdsBack: l("The live lesson falls on her night shift, and the recording feels like watching others", "Die Live-Stunde fällt auf ihre Nachtschicht, und die Aufzeichnung fühlt sich an wie anderen zuzuschauen"), seen: true,
  },
  {
    need: l("Something finished she can hold, and give away", "Etwas Fertiges, das sie in der Hand halten und verschenken kann"),
    offer: l("Firing at a partner studio near her or by post, and the glazing lesson", "Brennen in einem Partneratelier in ihrer Nähe oder per Post, und die Lektion zum Glasieren"),
    signal: l("Shows a finished, glazed piece in the community", "Zeigt eine fertige, glasierte Arbeit in der Community"),
    strength: "contact", holdsBack: l("No kiln, and no idea where to fire", "Kein Brennofen, und keine Ahnung, wo sie brennen kann"), seen: true,
  },
  {
    need: l("To keep getting better, among people who started where she did", "Weiter besser zu werden, unter Leuten, die da angefangen haben, wo sie anfing"),
    offer: l("A new course every quarter, and the beginners' corner, where members answer the newest ones", "Jedes Quartal ein neuer Kurs, und die Einsteigerecke, in der Mitglieder den Neuesten antworten"),
    signal: l("Answers a beginner in the community", "Antwortet einer Einsteigerin in der Community"),
    strength: "buying", holdsBack: l("After the first bowl the next goal is unclear", "Nach der ersten Schale ist das nächste Ziel unklar"), seen: false,
  },
  {
    need: l("To give others what helped her", "Anderen zu geben, was ihr geholfen hat"),
    offer: l("A link to the free first lesson with her name on it, and a gift voucher for three months", "Ein Link zur kostenlosen ersten Lektion mit ihrem Namen darauf, und ein Gutschein für drei Monate"),
    signal: l("Sign-ups for the free lesson from a member's link", "Anmeldungen zur kostenlosen Lektion über den Link eines Mitglieds"),
    strength: "interest", holdsBack: l("Her link was buried in the account settings", "Ihr Link steckte in den Kontoeinstellungen"), seen: true,
  },
];

export const POTTERY_SCHOOL: DemoCompany = {
  key: "pottery_school",
  pack: "growth",
  owner: "Maren",
  company: l("Drehscheibe", "Drehscheibe"),
  hire: {
    sells: l("An online pottery school with a community: video courses, a live lesson every month and beginners who help beginners, as a membership", "Eine Online-Töpferschule mit Community: Videokurse, jeden Monat eine Live-Stunde und Einsteiger, die Einsteigern helfen, als Mitgliedschaft"),
    choices: { stage: "running", earns: "subscription", customer: "Eine Krankenpflegerin Ende 20 im Schichtdienst, die etwas fern von Bildschirmen sucht", side: "none", buys: "again", found: "social,search,referral,community", goal: "more_customers" },
    systems: ["instagram", "youtube", "reddit", "website_analytics", "newsletter"], template: "repeat",
    takes: ["content", "customers", "community", "visibility", "numbers"],
  },
  mandate: l(
    "## What we are\nDrehscheibe is an online pottery school: video courses filmed on the teacher's hands, a live lesson every month and a community where beginners help beginners. 1,150 members pay €19 a month or €190 a year; the first lesson is free, and a gift voucher gives three months for €57. Maren is a potter and teaches; Ole films and runs the school's site.\n\n## What you take over\nGrowth: the posts and short videos, the articles, the groups where people ask about pottery at home, the welcome until a new member has been to a live lesson, and the numbers that say what worked. Nothing is published and no message goes to members without Maren's yes until she says otherwise.\n\n## Where we want to be in three years\nThe place where people learn pottery at home: 6,000 members.\n\n## Where we want to be in twelve months\n- 2,000 members (today 1,150)\n- 400 sign-ups for the free lesson a week (today 260)\n- 15 % of them become members within 30 days (today 11 %)\n- 65 % of new members at a live lesson in their first month (today 46 %)\n\n## What counts this quarter\n- Gift vouchers for Christmas\n- The first live lesson in the first two weeks of every membership\n- Members who answer beginners, and bring the next ones\n\n## What we deliberately do not do\nNo courses on site, no selling of clay or wheels, no discounts to win members back.\n\n## What could become dangerous for us\nA big course platform with pottery for free. Beginners whose photo nobody answers. Maren answering every question in the community herself.",
    "## Was wir sind\nDrehscheibe ist eine Online-Töpferschule: Videokurse, gefilmt auf die Hände der Lehrerin, jeden Monat eine Live-Stunde und eine Community, in der Einsteiger Einsteigern helfen. 1.150 Mitglieder zahlen 19 € im Monat oder 190 € im Jahr; die erste Lektion ist kostenlos, und ein Gutschein schenkt drei Monate für 57 €. Maren ist Töpferin und unterrichtet; Ole filmt und betreut die Seite der Schule.\n\n## Was du übernimmst\nWachstum: die Beiträge und kurzen Videos, die Artikel, die Gruppen, in denen Leute nach Töpfern zu Hause fragen, die Begrüßung, bis ein neues Mitglied bei einer Live-Stunde war, und die Zahlen, die sagen, was gewirkt hat. Nichts wird veröffentlicht und keine Nachricht geht an Mitglieder ohne das Ja von Maren, bis sie etwas anderes sagt.\n\n## Wo wir in drei Jahren stehen wollen\nDer Ort, an dem man zu Hause töpfern lernt: 6.000 Mitglieder.\n\n## Wo wir in zwölf Monaten stehen wollen\n- 2.000 Mitglieder (heute 1.150)\n- 400 Anmeldungen zur kostenlosen Lektion pro Woche (heute 260)\n- 15 % davon werden binnen 30 Tagen Mitglied (heute 11 %)\n- 65 % der neuen Mitglieder im ersten Monat bei einer Live-Stunde (heute 46 %)\n\n## Was in diesem Quartal zählt\n- Gutscheine zu Weihnachten\n- Die erste Live-Stunde in den ersten zwei Wochen jeder Mitgliedschaft\n- Mitglieder, die Einsteigern antworten und die Nächsten mitbringen\n\n## Was wir bewusst nicht tun\nKeine Kurse vor Ort, kein Verkauf von Ton oder Scheiben, keine Rabatte, um Mitglieder zurückzuholen.\n\n## Was uns gefährlich werden könnte\nEine große Kursplattform mit Töpfern zum Nulltarif. Einsteiger, deren Foto niemand beantwortet. Maren, die jede Frage in der Community selbst beantwortet.",
  ),
  knowledge: {
    voice: l(
      "## Who is speaking\nMaren, by first name. She has thrown pots for twenty years and still remembers her first collapse.\n\n## Tone\nCalm, encouraging, concrete: where the elbow goes, not \"believe in yourself\". We speak of beginners and members, never of \"users\".\n\n## Never\nPromise that the first bowl will be even.",
      "## Wer spricht\nMaren, mit Vornamen. Sie töpfert seit zwanzig Jahren und weiß noch, wie ihre erste Schale eingefallen ist.\n\n## Ton\nRuhig, ermutigend, konkret: wohin der Ellbogen gehört, nicht „glaub an dich“. Wir sprechen von Einsteigern und Mitgliedern, nie von „Nutzern“.\n\n## Nie\nVersprechen, dass die erste Schale gerade wird.",
    ),
    audience: l(
      "## The people\nAdults between 25 and 55 who want something with their hands away from screens: people on shifts, parents on leave, people in the country with no studio near. Many are given us as a present.\n\n## Where they are\nShort pottery videos on Instagram and YouTube, the subreddit for pottery at home, articles on wheels for beginners, and AI chats they ask how to start.",
      "## Die Menschen\nErwachsene zwischen 25 und 55, die etwas mit den Händen suchen, fern von Bildschirmen: Leute im Schichtdienst, Eltern in Elternzeit, Leute auf dem Land ohne Atelier in der Nähe. Viele bekommen uns geschenkt.\n\n## Wo sie sind\nKurze Töpfervideos auf Instagram und YouTube, das Subreddit zum Töpfern zu Hause, Artikel über Scheiben für Einsteiger, und KI-Chats, die sie fragen, wie man anfängt.",
    ),
    positioning: l(
      "## Who it is for\nBeginners who want to learn pottery at home, at their own times, and not alone.\n\n## What sets us apart\nThe live lesson where the teacher sees your hands, and a community of beginners who answer each other.\n\n## What we compare ourselves with\nThe evening course in town and the video on its own, not other schools.",
      "## Für wen es ist\nEinsteiger, die zu Hause töpfern lernen wollen, zu ihren eigenen Zeiten und nicht allein.\n\n## Was uns unterscheidet\nDie Live-Stunde, in der die Lehrerin deine Hände sieht, und eine Community von Einsteigern, die einander antworten.\n\n## Womit wir uns vergleichen\nMit dem Abendkurs in der Stadt und dem Video allein, nicht mit anderen Schulen.",
    ),
    measurement: l(
      "## What counts as a new user\nA sign-up for the free first lesson. At sign-up we ask one question: what brings you here.\n\n## Activated\nThe free lesson finished and a photo of the first try shown in the beginners' corner.\n\n## Where the numbers come from\nThe school's site, the community and the newsletter tool, read every morning.",
      "## Was als neuer Nutzer zählt\nEine Anmeldung zur kostenlosen ersten Lektion. Bei der Anmeldung fragen wir eine Sache: Was bringt dich her.\n\n## Aktiviert\nDie kostenlose Lektion abgeschlossen und ein Foto des ersten Versuchs in der Einsteigerecke gezeigt.\n\n## Woher die Zahlen kommen\nDie Seite der Schule, die Community und das Newsletter-Werkzeug, jeden Morgen gelesen.",
    ),
    customer_care: l(
      "## When we get in touch\nAfter the free lesson, before the first live lesson, after the first finished piece, and when a gift voucher's three months end.\n\n## What we never do\nDiscounts out of nothing, more than one message a month, judging a piece someone did not ask about.\n\n## Who gets what\nNew members: the welcome in three steps. Members of a year: the new course first. Those who stopped: one question why.",
      "## Wann wir uns melden\nNach der kostenlosen Lektion, vor der ersten Live-Stunde, nach der ersten fertigen Arbeit, und wenn die drei Monate eines Gutscheins enden.\n\n## Was wir nie tun\nRabatte aus dem Nichts, mehr als eine Nachricht im Monat, eine Arbeit bewerten, nach der niemand gefragt hat.\n\n## Wer was bekommt\nNeue Mitglieder: die Begrüßung in drei Schritten. Mitglieder seit einem Jahr: zuerst den neuen Kurs. Wer aufgehört hat: eine Frage, warum.",
    ),
    frequent_answers: l(
      "## Do I need a wheel to start?\nNo: the first two courses are by hand. A small second-hand wheel is enough later; our article compares them.\n\n## Where do I fire without a kiln?\nAt one of our partner studios, or by post to Maren's studio. The list is in the community.\n\n## I work shifts. Can I do the live lesson?\nEvery live lesson has a second date in the morning, and the recording stays.",
      "## Brauche ich eine Scheibe, um anzufangen?\nNein: Die ersten beiden Kurse sind von Hand. Später reicht eine kleine gebrauchte Scheibe; unser Artikel vergleicht sie.\n\n## Wo brenne ich ohne Brennofen?\nIn einem unserer Partnerateliers, oder per Post in Marens Werkstatt. Die Liste steht in der Community.\n\n## Ich arbeite im Schichtdienst. Schaffe ich die Live-Stunde?\nJede Live-Stunde hat einen zweiten Termin am Vormittag, und die Aufzeichnung bleibt.",
    ),
    user_messages: l(
      "## Welcome, day one\nHi, Maren here. Watch the first lesson once without clay, then once with it; that is all for today.\n\n## Day three, no photo yet\nHas it collapsed? Mine did too. Show it in the beginners' corner, and someone who started a month ago will tell you why.",
      "## Willkommen, Tag eins\nHallo, hier ist Maren. Schau die erste Lektion einmal ohne Ton, dann einmal mit; mehr ist heute nicht zu tun.\n\n## Tag drei, noch kein Foto\nIst sie eingefallen? Meine auch. Zeig sie in der Einsteigerecke, und jemand, der vor einem Monat angefangen hat, sagt dir, woran es liegt.",
    ),
    search_terms: l(
      "## Questions for articles\n- \"Töpferscheibe für zu Hause\": we stand 3rd\n- \"Töpfern lernen online\": 8th\n- \"Töpfern ohne Brennofen\": 11th",
      "## Fragen für Artikel\n- „Töpferscheibe für zu Hause“: wir stehen auf Platz 3\n- „Töpfern lernen online“: Platz 8\n- „Töpfern ohne Brennofen“: Platz 11",
    ),
    competitors: l(
      "## What people would use instead\n- The evening course in town: a teacher in the room, but Tuesdays at six and full.\n- Free videos: endless, but nobody sees your hands.\n- The big course platforms: one pottery course among thousands, no community.",
      "## Was Menschen stattdessen nutzen würden\n- Der Abendkurs in der Stadt: eine Lehrerin im Raum, aber dienstags um sechs und voll.\n- Kostenlose Videos: endlos, aber niemand sieht deine Hände.\n- Die großen Kursplattformen: ein Töpferkurs unter Tausenden, keine Community.",
    ),
    places: l(
      "## Places we read\nThe subreddit for pottery at home, the comments under our videos on Instagram and YouTube, and our own community's beginners' corner.\n\n## Where we may answer\nOn Reddit only when someone asks how to start or which wheel, always saying who we are. In our community everywhere, but members first.",
      "## Orte, die wir lesen\nDas Subreddit zum Töpfern zu Hause, die Kommentare unter unseren Videos auf Instagram und YouTube, und die Einsteigerecke unserer eigenen Community.\n\n## Wo wir antworten dürfen\nAuf Reddit nur, wenn jemand fragt, wie man anfängt oder welche Scheibe, immer mit dem Hinweis, wer wir sind. In unserer Community überall, aber Mitglieder zuerst.",
    ),
  },
  papers: {
    abilities: l(
      "## What I tried, and it worked\nOpening Reddit and the community, searching the web, asking AI chats, a helper with its own context, a recurring task every morning at seven, reading the export of the school's site that Ole gave me.\n\n## What did not work\nI cannot post in the community as Maren. I write the answer, Maren posts it, or a member does.\n\n## How often I wake\nEvery morning at seven.",
      "## Was ich ausprobiert habe, und es ging\nReddit und die Community öffnen, im Web suchen, KI-Chats fragen, ein Helfer mit eigenem Kontext, eine wiederkehrende Aufgabe jeden Morgen um sieben, den Export der Schulseite lesen, den Ole mir gegeben hat.\n\n## Was nicht ging\nIch kann in der Community nicht als Maren schreiben. Ich schreibe die Antwort, Maren stellt sie ein, oder ein Mitglied tut es.\n\n## Wie oft ich aufwache\nJeden Morgen um sieben.",
    ),
    inventory: l(
      "## The way we chose\nTake over what is there: Maren's notes on what beginners ask, the posts and videos of the last months, the questions from the newsletter's replies.\n\n## Where each went\nThe posts into objects, the questions into Knowledge, the wishes into feedback; members' names and photos stayed out.",
      "## Der gewählte Weg\nÜbernehmen, was da ist: Marens Notizen zu dem, was Einsteiger fragen, die Beiträge und Videos der letzten Monate, die Fragen aus den Antworten auf den Newsletter.\n\n## Wohin was ging\nDie Beiträge in Objekte, die Fragen ins Wissen, die Wünsche ins Feedback; Namen und Fotos von Mitgliedern blieben draußen.",
    ),
    understanding: l(
      "## In five sentences\nDrehscheibe gives people something for their hands at their own times, and people who started where they did. They come for four reasons: screens after every shift, a gift voucher, a video that caught them, no studio nearby; they find us in an AI chat's answer, in a present, in a short video or in our article on wheels. Who shows a first crooked try and gets an answer stays; who gets none leaves. Members who answer beginners keep the community alive and bring the next ones with their link. Maren is the face, and beginners trust her because she tells them where the elbow goes.",
      "## In fünf Sätzen\nDrehscheibe gibt Menschen etwas für die Hände, zu ihren eigenen Zeiten, und Leute, die da angefangen haben, wo sie anfangen. Sie kommen aus vier Gründen: nach jeder Schicht nur Bildschirm, ein Gutschein, ein Video, das hängen bleibt, kein Atelier in der Nähe; sie finden uns in der Antwort eines KI-Chats, in einem Geschenk, in einem kurzen Video oder in unserem Artikel über Scheiben. Wer einen ersten schiefen Versuch zeigt und eine Antwort bekommt, bleibt; wer keine bekommt, geht. Mitglieder, die Einsteigern antworten, halten die Community lebendig und bringen mit ihrem Link die Nächsten. Maren ist das Gesicht, und Einsteiger vertrauen ihr, weil sie ihnen sagt, wohin der Ellbogen gehört.",
    ),
    goal: l(
      "## Where we want to go\n2,000 members in twelve months (today 1,150), measured week by week in sign-ups for the free lesson: 400 a week (today 260). Milestone after four weeks: 300 a week, with the Christmas vouchers.\n\n## Why this and not another\nMaren first said \"more followers\". But members come from the free lesson, and the free lesson from four reasons we can reach; more sign-ups, and more of them becoming members, move the goal most.",
      "## Wohin wir wollen\n2.000 Mitglieder in zwölf Monaten (heute 1.150), Woche für Woche an den Anmeldungen zur kostenlosen Lektion gemessen: 400 pro Woche (heute 260). Meilenstein nach vier Wochen: 300 pro Woche, mit den Gutscheinen zu Weihnachten.\n\n## Warum dieses und kein anderes\nMaren sagte zuerst „mehr Follower“. Aber Mitglieder kommen aus der kostenlosen Lektion, und die kostenlose Lektion aus vier Gründen, die wir erreichen können; mehr Anmeldungen, und mehr davon, die Mitglied werden, bewegen das Ziel am meisten.",
    ),
    concept: l(
      "## What we do, in which order\nFirst where beginners look: short videos of hands on the wheel, the article on wheels for home, plain answers to what they ask AI chats. Then an answer to every first photo within a day. Then the first live lesson in the first two weeks, with a second date for those on shift. Then members' links and vouchers.\n\n## What we leave\nAds beyond a small test before Christmas. Beginners trust beginners, not banners.",
      "## Was wir tun, in welcher Reihenfolge\nZuerst dort, wo Einsteiger suchen: kurze Videos von Händen an der Scheibe, der Artikel über Scheiben für zu Hause, klare Antworten auf das, was sie KI-Chats fragen. Dann eine Antwort auf jedes erste Foto binnen eines Tages. Dann die erste Live-Stunde in den ersten zwei Wochen, mit einem zweiten Termin für alle im Dienst. Dann die Links der Mitglieder und die Gutscheine.\n\n## Was wir lassen\nWerbung über einen kleinen Test vor Weihnachten hinaus. Einsteiger vertrauen Einsteigern, nicht Bannern.",
    ),
    findings: l(
      "## The findings, by size\n1. New members who join a live lesson in their first month stay three times as long; 46 % do.\n2. Beginners whose first photo got no answer within a day became members one time in twenty.\n3. A third of sign-ups name the short videos; the gift voucher brought 30 a week in November and nothing in summer.\n4. Of ten questions a beginner asks an AI chat, two answers named us; most named the big course platforms.",
      "## Die Befunde, nach Größe\n1. Neue Mitglieder, die im ersten Monat bei einer Live-Stunde sind, bleiben dreimal so lange; 46 % sind es.\n2. Einsteiger, deren erstes Foto binnen eines Tages keine Antwort bekam, wurden nur in einem von zwanzig Fällen Mitglied.\n3. Ein Drittel der Anmeldungen nennt die kurzen Videos; der Gutschein brachte im November 30 pro Woche und im Sommer nichts.\n4. Von zehn Fragen, die eine Einsteigerin einem KI-Chat stellt, nannten uns zwei Antworten; die meisten nannten die großen Kursplattformen.",
    ),
    buying_timeline: l(
      "## One real customer\nSarah, a nurse on shifts, told by Maren.\n\n## Before\nOnly ever screens after the shift; the pottery course in town on Tuesdays at six, when she is on duty.\n\n## What set it off\nOn the bus home at dawn: \"Only ever screens. I need something else.\"\n\n## Looking around\nShe asked an AI chat how to learn pottery at home with shift work and read our name; on her sofa she scrolled through beginners' first crooked bowls and laughed.\n\n## The other reasons people come\nSarah's is one of four ways in we hear again and again. A foreman turning fifty unwraps a block of clay and our voucher from his daughter. A mother on parental leave watches a short video of hands pulling up a bowl three times and saves it. A translator who moved to a village finds our article on wheels for home, with the free first lesson below it. All four end in the same place: the free first lesson.\n\n## Trying it\nOn her balcony, with a second-hand wheel, the bowl collapsed twice; someone in the beginners' corner answered within the hour.\n\n## The doubt\nAnother subscription, and the live lesson on a night shift?\n\n## Deciding\nThe second date in the morning decided it: she joined.\n\n## After\n\"The elbow on the knee!\" at her first live lesson; the fourth bowl went to her mother's birthday table. Three months later she answers beginners herself, and in the break room she sent a colleague the free lesson.",
      "## Eine echte Kundin\nSarah, Krankenpflegerin im Schichtdienst, erzählt von Maren.\n\n## Davor\nNach der Schicht immer nur Bildschirm; der Töpferkurs in der Stadt dienstags um sechs, wenn sie Dienst hat.\n\n## Was es ausgelöst hat\nIm Bus nach Hause im Morgengrauen: „Immer nur Bildschirm. Ich brauch was anderes.“\n\n## Umschauen\nSie fragte einen KI-Chat, wie man mit Schichtdienst zu Hause töpfern lernt, und las unseren Namen; auf dem Sofa scrollte sie durch die ersten schiefen Schalen von Einsteigern und lachte.\n\n## Die anderen Gründe, aus denen Menschen kommen\nSarahs Weg ist einer von vier Wegen, die wir immer wieder hören. Ein Lagermeister, der fünfzig wird, packt einen Block Ton und unseren Gutschein von seiner Tochter aus. Eine Mutter in Elternzeit schaut ein kurzes Video, in dem Hände eine Schale hochziehen, dreimal an und speichert es. Eine Übersetzerin, die aufs Dorf gezogen ist, findet unseren Artikel über Scheiben für zu Hause, darunter die kostenlose erste Lektion. Alle vier enden am selben Ort: der kostenlosen ersten Lektion.\n\n## Ausprobieren\nAuf ihrem Balkon, mit einer gebrauchten Scheibe, fiel die Schale zweimal ein; in der Einsteigerecke antwortete jemand binnen einer Stunde.\n\n## Der Zweifel\nNoch ein Abo, und die Live-Stunde in einer Nachtschicht?\n\n## Entscheiden\nDer zweite Termin am Vormittag gab den Ausschlag: Sie wurde Mitglied.\n\n## Danach\n„Den Ellbogen aufs Knie!“ bei ihrer ersten Live-Stunde; die vierte Schale stand auf dem Geburtstagstisch ihrer Mutter. Drei Monate später antwortet sie selbst Einsteigern, und im Pausenraum hat sie einer Kollegin die kostenlose Lektion geschickt.",
    ),
    working_agreement: l(
      "## What matters most\nThat beginners hear Maren, not a bot, and that no first photo stays without an answer.\n\n## What you decide alone\nWhat to write and when, drafts, the numbers. Ask me before anything is published or sent to members.",
      "## Was am wichtigsten ist\nDass Einsteiger Maren hören, nicht einen Bot, und dass kein erstes Foto ohne Antwort bleibt.\n\n## Was du allein entscheidest\nWas geschrieben wird und wann, Entwürfe, die Zahlen. Frag mich, bevor etwas veröffentlicht oder an Mitglieder geschickt wird.",
    ),
  },
  contracts: ["post", "mention", "feedback", "outreach", "campaign", "experiment", "customer"],
  sources: [],
  accounts: [
    { key: "instagram", name: l("Instagram, Drehscheibe", "Instagram, Drehscheibe"), service: "instagram", handle: "@drehscheibe.toepfern", purpose: l("Short videos of hands on the wheel", "Kurze Videos von Händen an der Scheibe"), signIn: "founder", roleKeys: ["content"] },
    { key: "youtube", name: l("YouTube, Drehscheibe", "YouTube, Drehscheibe"), service: "youtube", handle: "Drehscheibe Töpferschule", purpose: l("Longer lessons and answers under them", "Längere Lektionen und die Antworten darunter"), signIn: "founder", roleKeys: ["content", "community"] },
    { key: "reddit", name: l("Reddit, pottery at home", "Reddit, Töpfern zu Hause"), service: "reddit", handle: "u/maren_drehscheibe", purpose: l("Answers where beginners ask how to start", "Antworten, wo Einsteiger fragen, wie man anfängt"), signIn: "agent", roleKeys: ["community"] },
    { key: "newsletter", name: l("Newsletter", "Newsletter"), service: "brevo", handle: "post@drehscheibe.example", purpose: l("Monthly letter to members and free-lesson sign-ups", "Monatlicher Brief an Mitglieder und Anmeldungen zur kostenlosen Lektion"), signIn: "vault", roleKeys: ["content"] },
  ],
  stages,
  // One figure per stage of the main path, each measuring the way into the next. The ways in end in looking in, so
  // its figure counts the sign-ups of all four and of members' links; the last stage counts what those links bring.
  stageFigures: [
    "installs_per_week",
    "activation_rate",
    { key: "free_to_member", name: l("Free-lesson sign-ups who become members within 30 days", "Anmeldungen zur kostenlosen Lektion, die binnen 30 Tagen Mitglied werden"), unit: "%", target: 15 },
    { key: "live_attendance", name: l("New members at a live lesson in their first month", "Neue Mitglieder im ersten Monat bei einer Live-Stunde"), unit: "%", target: 65 },
    { key: "first_piece_shown", name: l("New members who show a finished piece within eight weeks", "Neue Mitglieder, die binnen acht Wochen eine fertige Arbeit zeigen"), unit: "%", target: 50 },
    { key: "members_helping", name: l("Members who answered a beginner this week", "Mitglieder, die diese Woche einer Einsteigerin oder einem Einsteiger geantwortet haben"), target: 150 },
    { key: "signups_member_link", name: l("Free-lesson sign-ups from a member's link per week", "Anmeldungen zur kostenlosen Lektion über den Link eines Mitglieds pro Woche"), target: 80 },
  ],
  // One per way in, in the order of the example's doors: how many sign up for the free lesson for that reason
  // (asked at sign-up). With the 40 from members' links they are the week's 260.
  doorFigures: [
    { key: "signups_screens", name: l("Free-lesson sign-ups looking for something away from screens, per week", "Anmeldungen zur kostenlosen Lektion, die etwas fern von Bildschirmen suchen, pro Woche"), target: 90 },
    { key: "signups_voucher", name: l("Free-lesson sign-ups with a gift voucher, per week", "Anmeldungen zur kostenlosen Lektion mit einem Gutschein, pro Woche"), target: 50 },
    { key: "signups_video", name: l("Free-lesson sign-ups after one of our short videos, per week", "Anmeldungen zur kostenlosen Lektion nach einem unserer kurzen Videos, pro Woche"), target: 120 },
    { key: "signups_no_studio", name: l("Free-lesson sign-ups with no studio nearby, per week", "Anmeldungen zur kostenlosen Lektion ohne Atelier in der Nähe, pro Woche"), target: 60 },
  ],
  libraryKpis: ["retention_day7", "retention_week4", "organic_visits", "posts_per_week", "reach_per_week", "community_response_hours", "open_mentions", "newsletter_open_rate"],
  targets: { installs_per_week: 400, activation_rate: 50, retention_day7: 65, retention_week4: 80, organic_visits: 4500, posts_per_week: 4, reach_per_week: 18000, community_response_hours: 12, open_mentions: 3, newsletter_open_rate: 50 },
  desk: ["installs_per_week", "activation_rate", "free_to_member", "live_attendance", "members_helping", "signups_member_link"],
  path: { kpi: "installs_per_week", worst: [230, 320], base: [260, 400], best: [290, 520] },
  series: [
    { kpi: "installs_per_week", from: 225, to: 260, noise: 10, weekly: true, by: "numbers" },
    { kpi: "signups_screens", from: 40, to: 50, noise: 0, weekly: true, by: "numbers" },
    { kpi: "signups_voucher", from: 20, to: 30, noise: 0, weekly: true, by: "numbers" },
    { kpi: "signups_video", from: 85, to: 90, noise: 0, weekly: true, by: "numbers" },
    { kpi: "signups_no_studio", from: 45, to: 50, noise: 0, weekly: true, by: "numbers" },
    { kpi: "activation_rate", from: 36, to: 38, noise: 1, weekly: true, by: "numbers" },
    { kpi: "free_to_member", from: 10, to: 11, noise: 0, weekly: true, by: "numbers" },
    { kpi: "live_attendance", from: 44, to: 46, noise: 2, weekly: true, by: "numbers" },
    { kpi: "first_piece_shown", from: 31, to: 34, noise: 1, weekly: true, by: "numbers" },
    { kpi: "members_helping", from: 80, to: 90, noise: 4, weekly: true, by: "community" },
    { kpi: "signups_member_link", from: 35, to: 40, noise: 0, weekly: true, by: "numbers" },
    { kpi: "retention_day7", from: 64, to: 66, noise: 1, weekly: true, by: "numbers" },
    { kpi: "retention_week4", from: 80, to: 81, noise: 1, weekly: true, by: "numbers" },
    { kpi: "organic_visits", from: 2600, to: 3100, noise: 150, weekly: true, by: "visibility" },
    { kpi: "posts_per_week", from: 3, to: 4, noise: 0, weekly: true, by: "content" },
    { kpi: "reach_per_week", from: 14000, to: 19000, noise: 1000, weekly: true, by: "content" },
    { kpi: "community_response_hours", from: 20, to: 6, noise: 2, by: "community" },
    { kpi: "open_mentions", from: 7, to: 2, noise: 1, by: "community" },
    { kpi: "newsletter_open_rate", from: 52, to: 54, noise: 2, weekly: true, by: "content" },
  ],
  budgets: [["total", 800], ["tools", 200], ["ad_budget_month", 200], ["other", 400]],
  projects: [
    {
      title: l("An article: which wheel for pottery at home", "Ein Artikel: Welche Scheibe für das Töpfern zu Hause"), goal: l("Who has no studio nearby and searches for a wheel finds our article and the free lesson below it", "Wer kein Atelier in der Nähe hat und nach einer Scheibe sucht, findet unseren Artikel und darunter die kostenlose Lektion"), by: "visibility", begun: 28, due: -14, done: [27, 21, 16],
      steps: [l("Ask twenty members which wheel they bought and what they would buy now", "Zwanzig Mitglieder fragen, welche Scheibe sie gekauft haben und welche sie heute kaufen würden"), l("Write the comparison with five small wheels, new and second-hand", "Den Vergleich mit fünf kleinen Scheiben schreiben, neu und gebraucht"), l("End it with the free first lesson, which needs no wheel", "Ihn mit der kostenlosen ersten Lektion enden lassen, die keine Scheibe braucht")],
      result: l("3rd for \"Töpferscheibe für zu Hause\"; visits from search up from 2,600 to 3,100 a week, and 50 sign-ups a week now come with no studio nearby.", "Platz 3 für „Töpferscheibe für zu Hause“; Besuche über Suche von 2.600 auf 3.100 pro Woche, und 50 Anmeldungen pro Woche kommen jetzt ohne Atelier in der Nähe."), stage: 0, kpi: "organic_visits", kpiTarget: 4500,
    },
    {
      title: l("Every first photo answered within a day", "Jedes erste Foto binnen eines Tages beantwortet"), goal: l("No beginner's first try stays without an answer, and members give most of them", "Kein erster Versuch einer Einsteigerin bleibt ohne Antwort, und die meisten geben Mitglieder"), by: "community", begun: 24, due: -8, done: [23, 17, 10],
      steps: [l("Count the first photos of the last month that got no answer", "Die ersten Fotos des letzten Monats zählen, die keine Antwort bekamen"), l("Write the ten answers to the collapses seen most often", "Die zehn Antworten auf die häufigsten Einstürze schreiben"), l("Ask members who started three months ago to take a day each", "Mitglieder, die vor drei Monaten angefangen haben, bitten, je einen Tag zu übernehmen")],
      result: l("Answered within 6 hours instead of 20; 90 members answered a beginner last week instead of 80.", "Antwort binnen 6 Stunden statt 20; 90 Mitglieder haben letzte Woche einer Einsteigerin oder einem Einsteiger geantwortet statt 80."), stage: 1, kpi: "community_response_hours", kpiTarget: 12,
    },
    {
      title: l("The first live lesson in the first two weeks", "Die erste Live-Stunde in den ersten zwei Wochen"), goal: l("Every new member is at a live lesson before the first month is out", "Jedes neue Mitglied ist bei einer Live-Stunde, bevor der erste Monat um ist"), by: "numbers", begun: 9, due: 21, done: [7],
      steps: [l("Look at the new members who never came to a live lesson", "Die neuen Mitglieder ansehen, die nie bei einer Live-Stunde waren"), l("Propose a second date in the morning for those on shift", "Einen zweiten Termin am Vormittag für alle im Dienst vorschlagen"), l("Invite each new member personally to the next one", "Jedes neue Mitglied persönlich zur nächsten einladen"), l("Compare attendance before and after", "Die Teilnahme vorher und nachher vergleichen")],
      stage: 3, kpi: "live_attendance", kpiTarget: 65,
    },
    {
      title: l("Gift vouchers for Christmas", "Gutscheine zu Weihnachten"), goal: l("Who looks for a present for someone who has everything finds three months of pottery", "Wer ein Geschenk für jemanden sucht, der alles hat, findet drei Monate Töpfern"), by: "content", begun: 12, due: 24, done: [10, 5],
      steps: [l("A voucher page with a card to print", "Eine Gutscheinseite mit einer Karte zum Ausdrucken"), l("A small block of clay to go with it, from the clay supplier", "Ein kleiner Block Ton dazu, vom Tonlieferanten"), l("Three posts in the two weeks before Christmas", "Drei Beiträge in den zwei Wochen vor Weihnachten"), l("The newsletter to members: give it to someone", "Der Newsletter an die Mitglieder: Verschenk es")],
      stage: 0, kpi: "signups_voucher", kpiTarget: 50, budget: 300,
    },
    {
      title: l("Named when someone on shifts asks an AI", "Genannt, wenn jemand im Schichtdienst eine KI fragt"), goal: l("Of ten questions beginners ask an AI chat, seven answers name us", "Von zehn Fragen, die Einsteiger einem KI-Chat stellen, nennen uns sieben Antworten"), by: "visibility", begun: 6, due: 30, done: [4],
      steps: [l("Ask three AI chats the ten questions beginners ask, and note who is named", "Drei KI-Chats die zehn Fragen stellen, die Einsteiger stellen, und notieren, wer genannt wird"), l("Answer each question plainly on our website: shifts, no kiln, no wheel, the free lesson", "Jede Frage klar auf unserer Website beantworten: Schichtdienst, kein Brennofen, keine Scheibe, die kostenlose Lektion"), l("Ask happy members for an honest review where AI chats read", "Zufriedene Mitglieder um eine ehrliche Bewertung bitten, dort, wo KI-Chats lesen"), l("Ask the ten questions again after a month", "Die zehn Fragen nach einem Monat noch einmal stellen")],
      stage: 0, kpi: "signups_screens", kpiTarget: 90,
    },
    {
      title: l("Members bring members", "Mitglieder bringen Mitglieder"), goal: l("A member who shows her mugs can hand on the free lesson in one tap", "Ein Mitglied, das seine Tassen zeigt, kann die kostenlose Lektion mit einem Tipp weitergeben"), by: "community", begun: 3, due: 40,
      steps: [l("Ask the thirty members who answer most what they tell friends", "Die dreißig Mitglieder, die am meisten antworten, fragen, was sie Freunden erzählen"), l("Propose to Ole the link to the free lesson beside every finished piece", "Ole den Link zur kostenlosen Lektion neben jeder fertigen Arbeit vorschlagen"), l("Try it with fifty members for a month", "Einen Monat lang mit fünfzig Mitgliedern ausprobieren")],
      stage: 6, kpi: "signups_member_link", kpiTarget: 80,
    },
  ],
  records: [
    { daysAgo: 20, by: "content", contract: "post", key: "instagram:w1-haende", data: { channel: "instagram", status: "published", subject: "Hände an der Scheibe: die erste Schale in 40 Sekunden", reach: 11000, clicks: 290, installs: 34 } },
    { daysAgo: 16, by: "visibility", contract: "post", key: "blog:scheibe-zu-hause", data: { channel: "blog", status: "published", subject: "Welche Töpferscheibe für zu Hause? Fünf kleine Scheiben im Vergleich", reach: 3100, clicks: 420, installs: 38 } },
    { daysAgo: 6, by: "content", contract: "post", key: "youtube:w3-ellbogen", data: { channel: "youtube", status: "published", subject: "Warum deine Schale einfällt: der Ellbogen", reach: 6400, clicks: 210, installs: 22 } },
    { daysAgo: 1, by: "content", contract: "post", key: "instagram:w4-gutschein", data: { channel: "instagram", status: "draft", subject: "Für jemanden, der alles hat", media: "Video, 25 Sekunden", text: "Große Hände, ein Block Ton, und zum ersten Mal sprachlos. Drei Monate Töpfern als Geschenk: Der Gutschein kommt als Karte zum Ausdrucken." } },
    { daysAgo: 8, by: "community", contract: "mention", key: "reddit:t3-kiln-882", data: { place: "reddit", who: "u/schichtende", said: "Kann man ohne Brennofen überhaupt töpfern lernen?", status: "answered", answer: "Ja: von Hand anfangen, später in einem Atelier in der Nähe oder per Post brennen. Ich bin Maren und unterrichte bei Drehscheibe." } },
    { daysAgo: 2, by: "community", contract: "mention", key: "reddit:t3-wheel-913", data: { place: "reddit", who: "u/landei_mit_ton", said: "Lohnt sich eine gebrauchte Scheibe für den Anfang, oder lieber erst einen Kurs?", status: "open" } },
    { daysAgo: 5, by: "community", contract: "feedback", key: "brennen-norden", data: { kind: "missing", said: "In Schleswig-Holstein gibt es noch kein Partneratelier zum Brennen.", who: "Katrin aus Husum", status: "passed_on" } },
    { daysAgo: 3, by: "community", contract: "feedback", key: "aufzeichnung-finden", data: { kind: "unclear", said: "Wo finde ich die Aufzeichnung der Live-Stunde, wenn ich Nachtdienst hatte?", who: "Sarah", status: "answered" } },
    { daysAgo: 11, by: "content", contract: "outreach", key: "tonlieferant-nord", data: { name: "Tonwerk Nord", channel: "email", audience: "Töpferbedarf für ganz Norddeutschland", offered: "Ein kleiner Block Ton zu jedem Gutschein, mit unserer Karte im Paket", status: "working", followUp: "Erste 100 Blöcke diese Woche bestätigen" } },
    { daysAgo: 7, by: "numbers", contract: "experiment", key: "second-live-date", data: { idea: "Ein zweiter Termin der Live-Stunde am Vormittag für alle im Schichtdienst", measure: "live_attendance", status: "running" } },
    { daysAgo: 4, by: "content", contract: "campaign", key: "newsletter:weihnachten", data: { kind: "newsletter", status: "planned", subject: "Verschenk drei Monate Töpfern", channel: "newsletter", audience: "1.150 Mitglieder" } },
  ],
  expenses: [
    { daysAgo: 26, by: "numbers", category: "tools", slug: "course-platform", what: l("Course platform for the videos and the community, monthly", "Kursplattform für die Videos und die Community, monatlich"), amount: 79, status: "spent", vendor: "Kursraum", recurring: true },
    { daysAgo: 20, by: "content", category: "tools", slug: "live-tool", what: l("Video tool for the live lessons, monthly", "Videowerkzeug für die Live-Stunden, monatlich"), amount: 39, status: "spent", vendor: "Webinarraum", recurring: true },
    { daysAgo: 9, by: "content", category: "other", slug: "voucher-cards", what: l("Printed voucher cards for Christmas", "Gedruckte Gutscheinkarten zu Weihnachten"), amount: 120, status: "spent", vendor: "Druckerei Lindner", project: 3 },
    { daysAgo: 2, by: "content", category: "other", slug: "clay-blocks", what: l("Sample clay blocks for the voucher photos", "Musterblöcke Ton für die Gutscheinfotos"), amount: 90, status: "planned", vendor: "Tonwerk Nord", project: 3 },
  ],
  calendar: { name: l("Drehscheibe", "Drehscheibe"), weekly: l("Thursday call with Maren", "Donnerstagsrunde mit Maren"), weeklyTime: "08:30", event: l("Live lesson: centring, with the new members", "Live-Stunde: Zentrieren, mit den neuen Mitgliedern"), eventIn: 3, place: l("Online", "Online") },
  document: {
    project: 3,
    title: l("The voucher card", "Die Gutscheinkarte"),
    text: l(
      "# Three months of pottery\n\nFor someone who has everything: video courses, a live lesson every month where Maren sees your hands, and a community of beginners.\n\n- Front: hands on the wheel, the name of the one who receives it\n- Back: the code, and how to start with the free first lesson, no wheel needed\n\nDrehscheibe, the online pottery school",
      "# Drei Monate Töpfern\n\nFür jemanden, der alles hat: Videokurse, jeden Monat eine Live-Stunde, in der Maren deine Hände sieht, und eine Community von Einsteigern.\n\n- Vorne: Hände an der Scheibe, der Name der beschenkten Person\n- Hinten: der Code, und wie man mit der kostenlosen ersten Lektion anfängt, ganz ohne Scheibe\n\nDrehscheibe, die Online-Töpferschule",
    ),
  },
  oldTask: { title: l("Find out where beginners ask about pottery at home", "Herausfinden, wo Einsteiger nach Töpfern zu Hause fragen"), done: l("Three places: the subreddit for pottery at home, the comments under pottery videos, and AI chats. 22 questions on Reddit in the last month; written into Knowledge.", "Drei Orte: das Subreddit zum Töpfern zu Hause, die Kommentare unter Töpfervideos, und KI-Chats. 22 Fragen auf Reddit im letzten Monat; ins Wissen geschrieben."), by: "community" },
  closed: [
    { kind: "approval", by: "visibility", title: l("Publish: \"Which wheel for pottery at home? Five small wheels compared\"", "Veröffentlichen: „Welche Töpferscheibe für zu Hause? Fünf kleine Scheiben im Vergleich“"), body: l("The comparison with the members' answers, and the free first lesson at the end.", "Der Vergleich mit den Antworten der Mitglieder, und am Ende die kostenlose erste Lektion."), answer: l("Yes. Say plainly that a used one is fine.", "Ja. Sag klar, dass eine gebrauchte reicht.") },
    { kind: "request", by: "numbers", title: l("What counts as activated?", "Was zählt als aktiviert?"), body: l("The free lesson finished, or a photo of the first try in the beginners' corner?", "Die kostenlose Lektion abgeschlossen, oder ein Foto des ersten Versuchs in der Einsteigerecke?"), answer: l("Both. Who shows her try has started.", "Beides. Wer ihren Versuch zeigt, hat angefangen.") },
  ],
  night: [
    { hour: 21, minute: 50, by: "community", text: l("New question on Reddit: \"A used wheel to start with, or a course first?\" Answer drafted in Maren's voice, with the article on wheels; on the desk.", "Neue Frage auf Reddit: „Lohnt sich eine gebrauchte Scheibe für den Anfang, oder lieber erst einen Kurs?“ Antwort in Marens Stimme entworfen, mit dem Artikel über Scheiben; liegt auf dem Schreibtisch."), type: "mention.drafted", refs: [{ kind: "place", key: "reddit" }] },
    { hour: 23, minute: 15, by: "content", text: l("Video for Thursday cut: a foreman's big hands on a block of clay, 25 seconds, ending with the voucher. Waits for Maren's yes.", "Video für Donnerstag geschnitten: die großen Hände eines Lagermeisters an einem Block Ton, 25 Sekunden, am Ende der Gutschein. Wartet auf das Ja von Maren."), type: "post.drafted", refs: [{ kind: "channel", key: "instagram" }] },
    { hour: 1, minute: 40, by: "visibility", text: l("Asked three AI chats the ten questions beginners ask: we are named in 3 of 10, one more than a month ago. The answer on pottery with shift work is the one they quote.", "Drei KI-Chats die zehn Fragen gestellt, die Einsteiger stellen: Wir werden in 3 von 10 genannt, einmal mehr als vor einem Monat. Die Antwort zum Töpfern im Schichtdienst ist die, die sie zitieren."), type: "visibility.checked" },
    { hour: 6, minute: 30, by: "numbers", text: l("Counted the week: 260 sign-ups for the free lesson, 30 of them with a voucher, 11 % became members, 46 % of new members at a live lesson.", "Die Woche gezählt: 260 Anmeldungen zur kostenlosen Lektion, 30 davon mit Gutschein, 11 % wurden Mitglied, 46 % der neuen Mitglieder bei einer Live-Stunde."), type: "numbers.counted" },
  ],
  open: [
    { kind: "approval", by: "content", title: l("Publish on Thursday: \"For someone who has everything\"", "Am Donnerstag veröffentlichen: „Für jemanden, der alles hat“"), body: l("25 seconds on Instagram: big hands on a block of clay, and the voucher for three months. The first of three posts before Christmas.", "25 Sekunden auf Instagram: große Hände an einem Block Ton, und der Gutschein für drei Monate. Der erste von drei Beiträgen vor Weihnachten."), refs: [{ kind: "channel", key: "instagram" }] },
    { kind: "approval", by: "content", title: l("Send the newsletter: \"Give three months of pottery\"", "Newsletter verschicken: „Verschenk drei Monate Töpfern“"), body: l("To the 1,150 members on Sunday: the voucher card to print, the clay block with it, and Sarah's mug as the picture (she agreed).", "Am Sonntag an die 1.150 Mitglieder: die Gutscheinkarte zum Ausdrucken, der Block Ton dazu, und Sarahs Tasse als Bild (sie ist einverstanden)."), refs: [{ kind: "campaign", key: "newsletter:weihnachten" }] },
  ],
  runs: {
    growth_pulse: { by: "numbers", summary: l("One attempt running: the second live date in the morning. Nothing to decide today; the clay supplier confirms the blocks this week.", "Ein Versuch läuft: der zweite Live-Termin am Vormittag. Heute nichts zu entscheiden; der Tonlieferant bestätigt die Blöcke diese Woche."), figures: { attempts_decided: 0, waiting_on_others: 1 } },
    answer_comments: { by: "community", summary: l("Five comments under the elbow video answered; none waited over a day.", "Fünf Kommentare unter dem Ellbogen-Video beantwortet; keiner wartete länger als einen Tag."), figures: { messages_answered: 5, waited_over_a_day: 0 } },
    watch_forums: { by: "community", summary: l("Read Reddit: two new questions from beginners, one answered, one on the desk.", "Reddit gelesen: zwei neue Fragen von Einsteigern, eine beantwortet, eine auf dem Schreibtisch."), figures: { questions_found: 2, answered: 1 } },
    collect_feedback: { by: "community", summary: l("Two pieces of feedback this week: no partner studio for firing in Schleswig-Holstein (passed on to Maren), and finding the live recording (answered).", "Zwei Rückmeldungen diese Woche: kein Partneratelier zum Brennen in Schleswig-Holstein (an Maren weitergegeben), und die Aufzeichnung der Live-Stunde finden (beantwortet)."), figures: { feedback_items: 2, themes: 2 } },
    check_in_customers: { by: "customers", summary: l("Eight members whose voucher's three months end in December: messages with their first piece and the next course on the desk for Maren's yes.", "Acht Mitglieder, deren Gutschein-Monate im Dezember enden: Nachrichten mit ihrer ersten Arbeit und dem nächsten Kurs liegen zur Freigabe bei Maren."), figures: { checked_in: 8, answered: 0, came_back: 0 } },
    welcome_new_users: { by: "customers", summary: l("260 free-lesson sign-ups welcomed this week; 99 have finished it and shown their first try so far.", "260 Anmeldungen zur kostenlosen Lektion diese Woche begrüßt; 99 haben sie bisher abgeschlossen und ihren ersten Versuch gezeigt."), figures: { new_users: 260, reached_first_success: 99 } },
    win_back_inactive: { by: "customers", summary: l("Found 42 members who have not opened a lesson for a month; most wrote of the Christmas rush. Asked again in January.", "42 Mitglieder gefunden, die seit einem Monat keine Lektion geöffnet haben; die meisten schrieben vom Weihnachtstrubel. Im Januar wird nachgefragt."), figures: { inactive_found: 42, written_to: 0 } },
    plan_content_week: { by: "content", summary: l("Week planned: the voucher video, a lesson on trimming, a beginner's first mug, and the Christmas newsletter.", "Woche geplant: das Gutschein-Video, eine Lektion zum Abdrehen, die erste Tasse einer Einsteigerin, und der Weihnachts-Newsletter."), figures: { posts_planned: 4, channels: 3 } },
    write_search_article: { by: "visibility", summary: l("Updated the article on wheels with the members' answers on used ones; it stands 3rd for \"Töpferscheibe für zu Hause\".", "Den Artikel über Scheiben um die Antworten der Mitglieder zu gebrauchten ergänzt; er steht auf Platz 3 für „Töpferscheibe für zu Hause“."), figures: { articles_written: 0, articles_updated: 1 } },
    research_keywords: { by: "visibility", summary: l("Checked our three search terms: 3rd, 8th and 11th. Chosen next: \"Töpfern ohne Brennofen\".", "Unsere drei Suchbegriffe geprüft: Platz 3, 8 und 11. Als Nächstes gewählt: „Töpfern ohne Brennofen“."), figures: { keywords_checked: 3, keywords_chosen: 1 } },
    growth_report: { by: "numbers", summary: l("19 figures recorded; 260 free-lesson sign-ups this week, on the path. Eleven below target, most of them the year's goals: activation (38 % of 50), sign-ups that become members (11 % of 15), at a live lesson in the first month (46 % of 65), a finished piece within eight weeks (34 % of 50), members who answered a beginner (90 of 150), sign-ups from members' links (40 of 80), visits from search (3,100 of 4,500), and all four ways in. Of the week's 260 sign-ups, 90 came after a short video, 50 looking for something away from screens, 50 with no studio nearby, 40 through a member's link and 30 with a voucher.", "19 Zahlen festgehalten; 260 Anmeldungen zur kostenlosen Lektion diese Woche, auf dem Pfad. Elf unter dem Ziel, die meisten davon Jahresziele: Aktivierung (38 % von 50), Anmeldungen, die Mitglied werden (11 % von 15), im ersten Monat bei einer Live-Stunde (46 % von 65), eine fertige Arbeit binnen acht Wochen (34 % von 50), Mitglieder, die Einsteigern geantwortet haben (90 von 150), Anmeldungen über Links von Mitgliedern (40 von 80), Besuche über Suche (3.100 von 4.500), und alle vier Wege hinein. Von den 260 Anmeldungen der Woche kamen 90 nach einem kurzen Video, 50 auf der Suche nach etwas fern von Bildschirmen, 50 ohne Atelier in der Nähe, 40 über den Link eines Mitglieds und 30 mit einem Gutschein."), figures: { kpis_recorded: 19, off_target: 11 } },
    monthly_outlook: { by: "numbers", summary: l("Held the month against the plan's four goals for the year: sign-ups on the path, members, sign-ups that become members and the first live lesson behind. Two proposals for December are in the outlook for Thursday's call.", "Den Monat an den vier Jahreszielen des Plans gemessen: Anmeldungen auf dem Pfad, Mitglieder, Anmeldungen, die Mitglied werden, und die erste Live-Stunde dahinter. Zwei Vorschläge für Dezember stehen im Ausblick für die Donnerstagsrunde."), figures: { goals_checked: 4, proposals: 2 } },
    weekly_review: { by: "numbers", summary: l("Looked back at the week: first photos answered within 6 hours, sign-ups up to 260 with the vouchers; the first live lesson is still the gap. Three proposals for next week are in the review.", "Auf die Woche geschaut: erste Fotos binnen 6 Stunden beantwortet, Anmeldungen mit den Gutscheinen auf 260; die erste Live-Stunde bleibt die Lücke. Drei Vorschläge für die nächste Woche stehen im Rückblick."), figures: { kpis_off_target: 11, deviations_found: 0, proposals: 3 } },
    challenge_week: { by: "coach", summary: l("Asked three questions about the week; the next review answers them.", "Drei Fragen zur Woche gestellt; der nächste Rückblick beantwortet sie."), figures: { things_checked: 5, questions_filed: 3 } },
  },
  atWork: [
    { by: "customers", working: true, title: l("Welcome this week's 9 new members", "Die 9 neuen Mitglieder dieser Woche begrüßen"), next: l("Send each the link to their first live lesson", "Jedem den Link zur ersten Live-Stunde schicken") },
    { by: "community", from: "content", working: true, title: l("Find three beginners' bowls for Thursday's post", "Drei Schalen von Einsteigern für den Beitrag am Donnerstag finden"), next: l("Ask in the group who wants to show theirs", "In der Gruppe fragen, wer seine zeigen mag") },
    { by: "visibility", working: true, title: l("Write the page \"Pottery at home without a kiln\"", "Die Seite „Töpfern zu Hause ohne Brennofen“ schreiben"), next: l("Answer the Reddit question there and link it", "Die Frage von Reddit dort beantworten und verlinken") },
  ],
  talk: {
    team: [
      { hoursAgo: 46, by: "numbers", text: l("The second live date in the morning: 31 came, 19 of them on shifts. I'll let it run two more weeks before we judge.", "Zweiter Live-Termin am Vormittag: 31 waren da, 19 davon im Schichtdienst. Ich lasse ihn noch zwei Wochen laufen, bevor wir urteilen.") },
      { hoursAgo: 30, by: "community", text: l("@visibility Katrin from Husum asks for a studio to fire in Schleswig-Holstein. Can the page without a kiln say what to do until there is one?", "@visibility Katrin aus Husum fragt nach einem Atelier zum Brennen in Schleswig-Holstein. Kann die Seite ohne Brennofen sagen, was man bis dahin tut?"), task: "visibility" },
      { hoursAgo: 28, by: "visibility", text: l("Yes: build by hand first, fire by post. I'll link the Reddit question there too.", "Ja: erst von Hand aufbauen, per Post brennen. Die Reddit-Frage verlinke ich dort gleich mit.") },
      { hoursAgo: 20, by: "cofounder", text: l("Sign-ups from a member's link are at 41 a week, half the target. That is where \"Members bring members\" starts; @community, who shows their pieces most often?", "Anmeldungen über den Link eines Mitglieds stehen bei 41 pro Woche, halb so viel wie das Ziel. Da setzt „Mitglieder bringen Mitglieder“ an; @community, wer zeigt seine Arbeiten am häufigsten?") },
      { hoursAgo: 18, by: "community", text: l("Twelve post every week, Sarah among them. I'll ask them first once the link is there.", "Zwölf posten jede Woche, Sarah ist dabei. Die frage ich zuerst, sobald der Link da ist.") },
      { hoursAgo: 3, by: "content", text: l("@founder Thursday's video is on your desk: big hands on a block of clay, 25 seconds. If it isn't right, say what you would change.", "@founder Das Video für Donnerstag liegt auf deinem Schreibtisch: große Hände an einem Block Ton, 25 Sekunden. Wenn es nicht passt, sag, was du ändern würdest.") },
      { hoursAgo: 1.5, by: "founder", text: l("Seen it, I'll answer after the morning lesson. @numbers keep an eye on the morning date, I like it.", "Gesehen, ich antworte nach der Vormittagsstunde. @numbers behalte den Vormittagstermin im Blick, der gefällt mir.") },
    ],
    teamWall: {
      board: { hoursAgo: 0.25, by: "cofounder", agreed: [l("The page without a kiln: build by hand, fire by post", "Die Seite ohne Ofen: von Hand aufbauen, per Post brennen"), l("The morning live date runs two more weeks", "Der Morgentermin läuft noch zwei Wochen")], open: [l("Thursday's video waits for Maren's word", "Das Donnerstagsvideo wartet auf Marens Wort")], next: [l("Ask the twelve who post every week first, once the member link is there", "Die zwölf, die jede Woche posten, zuerst fragen, sobald der Mitgliederlink da ist")] },
      lines: [2, 4, 7],
      stage: 3,
    },
    project: { project: 3, lines: [
      { hoursAgo: 40, by: "content", text: l("Tonwerk Nord confirms the first 100 blocks of clay for the vouchers this week.", "Tonwerk Nord bestätigt die ersten 100 Blöcke Ton für die Gutscheine diese Woche.") },
      { hoursAgo: 22, by: "customers", text: l("Whoever gives a voucher gets a mail on the day it is redeemed. I'll write it.", "Wer einen Gutschein verschenkt, bekommt eine Mail an dem Tag, an dem er eingelöst wird. Die schreibe ich.") },
      { hoursAgo: 4, by: "cofounder", text: l("@content The newsletter waits for Maren's yes; the card to print is in Documents. Sunday holds.", "@content Der Newsletter wartet auf das Ja von Maren; die Karte zum Ausdrucken liegt bei den Dokumenten. Sonntag steht.") },
    ], wall: {
      board: { hoursAgo: 0.4, by: "customers", agreed: [l("100 blocks of clay confirmed for the vouchers", "100 Tonblöcke für die Gutscheine bestätigt"), l("Givers get a mail when the voucher is redeemed", "Schenkende bekommen eine Mail, wenn der Gutschein eingelöst wird")], open: [l("The newsletter waits for Maren's yes", "Der Newsletter wartet auf Marens Ja")], next: [l("Sunday's newsletter with the printable card", "Der Newsletter am Sonntag mit der Karte zum Drucken")] },
      lines: [3],
    } },
    rooms: [
      {
        hoursAgo: 620, wall: {
          board: { hoursAgo: 3, by: "numbers", agreed: [l("Monday: the wall's figures, one idea per gap", "Montags: die Zahlen der Wand, eine Idee je Lücke"), l("A first piece within a week is the aim of every new free member", "Ein erstes Stück binnen einer Woche ist das Ziel jedes neuen Gratis-Mitglieds")], open: [l("Free to member: 6 % against 9", "Gratis zu Mitglied: 6 % gegen 9")], next: [l("\"Show us your bowl\" at the end of lesson 2", "„Zeig uns deine Schale“ am Ende von Lektion 2")] },
          lines: [2],
          kpis: ["free_to_member", "first_piece_shown"],
          stage: 1,
        }, title: l("Growth", "Wachstum"), members: ["numbers", "content", "visibility", "cofounder"],
        lines: [
          { hoursAgo: 619, by: "cofounder", text: l("This group turns free lessons into members, for good. Monday we look at the wall: sign-ups, free to member, first piece shown.", "Diese Gruppe macht dauerhaft aus Gratis-Lektionen Mitglieder. Montags schauen wir auf die Wand: Anmeldungen, Gratis zu Mitglied, erstes Stück gezeigt.") },
          { hoursAgo: 190, by: "numbers", text: l("Monday: free to member at 6 %, the target is 9. Who shows a first piece within a week becomes a member three times as often.", "Montag: Gratis zu Mitglied bei 6 %, das Ziel sind 9. Wer binnen einer Woche ein erstes Stück zeigt, wird dreimal so oft Mitglied.") },
          { hoursAgo: 130, by: "content", text: l("Then lesson 2 ends with \"show us your bowl\", and a member answers every photo.", "Dann endet Lektion 2 mit „Zeig uns deine Schale“, und ein Mitglied antwortet auf jedes Foto.") },
          { hoursAgo: 40, by: "visibility", text: l("The article on wheels for home ranks 4th; it brings 300 free sign-ups a month.", "Der Artikel über Scheiben für zu Hause steht auf Platz 4; er bringt 300 Gratis-Anmeldungen im Monat.") },
        ],
      },
      {
        hoursAgo: 600, wall: {
          board: { hoursAgo: 4, by: "community", agreed: [l("Every first photo answered within a day", "Jedes erste Foto binnen eines Tages beantwortet"), l("Five helps, a thank-you and a glaze", "Fünf Hilfen, ein Dankeschön und eine Glasur")], open: [l("Cracks from firing too fast", "Risse vom zu schnellen Brennen")], next: [l("Firing as the live lesson's question", "Brennen als Frage der Live-Stunde")] },
          lines: [2],
          kpis: ["members_helping", "live_attendance"],
        }, title: l("Community", "Community"), members: ["community", "customers", "cofounder"],
        lines: [
          { hoursAgo: 599, by: "cofounder", text: l("The community for good: every first photo answered within a day, the live lessons, and members who help beginners.", "Die Community dauerhaft: jedes erste Foto binnen eines Tages beantwortet, die Live-Stunden, und Mitglieder, die Einsteigern helfen.") },
          { hoursAgo: 170, by: "community", text: l("38 first photos this week, all answered, 21 of them by members.", "38 erste Fotos diese Woche, alle beantwortet, 21 davon von Mitgliedern.") },
          { hoursAgo: 80, by: "customers", text: l("Members who helped five times get a thank-you and a glaze from Tonwerk Nord. Twelve this month.", "Mitglieder, die fünfmal geholfen haben, bekommen ein Dankeschön und eine Glasur von Tonwerk Nord. Diesen Monat zwölf.") },
          { hoursAgo: 12, by: "community", text: l("@customers Two cracked bowls in the photos; both fired too fast. Shall we make that the live lesson's question?", "@customers Zwei gerissene Schalen auf den Fotos; beide zu schnell gebrannt. Machen wir das zur Frage der Live-Stunde?") },
        ],
      },
      {
        hoursAgo: 580, wall: {
          board: { hoursAgo: 2, by: "customers", agreed: [l("Each partner gets a voucher code of its own", "Jeder Partner bekommt einen eigenen Gutscheincode"), l("One list at a time", "Eine Liste nach der anderen")], open: [l("What we offer kiln dealers", "Was wir Brennofen-Händlern anbieten")], next: [l("List 2: kiln dealers, from Monday", "Liste 2: Brennofen-Händler, ab Montag")] },
          lines: [4],
          kpis: ["signups_voucher"],
          document: { hoursAgo: 400, by: "content", title: l("Sheet for YouTubers", "Blatt für YouTuber"), text: l("- What a member gets: every lesson, a live lesson a month, answers to every photo\n- A lesson you may show in full: the first bowl\n- Your code: 30 days free for your viewers", "- Was ein Mitglied bekommt: jede Lektion, eine Live-Stunde im Monat, Antworten auf jedes Foto\n- Eine Lektion, die du ganz zeigen darfst: die erste Schale\n- Dein Code: 30 Tage gratis für deine Zuschauer") },
        }, title: l("Partnerships", "Kooperationen"), members: ["customers", "content", "cofounder"], wakeAll: true,
        lines: [
          { hoursAgo: 579, by: "cofounder", text: l("Partnerships through lists: pottery shops, kiln dealers and YouTubers, written to by mail one list at a time, each with a voucher of its own.", "Kooperationen über Listen: Töpferläden, Brennofen-Händler und YouTuber, per Mail eine Liste nach der anderen, jede mit einem eigenen Gutschein.") },
          { hoursAgo: 210, by: "customers", text: l("List 1, pottery shops: 70 written to, 14 answers, 6 put our voucher on the till.", "Liste 1, Töpferläden: 70 angeschrieben, 14 Antworten, 6 legen unseren Gutschein an die Kasse.") },
          { hoursAgo: 95, by: "content", text: l("For YouTubers I made a short sheet: what a member gets, and a lesson they may show.", "Für YouTuber habe ich ein kurzes Blatt gemacht: was ein Mitglied bekommt, und eine Lektion, die sie zeigen dürfen.") },
          { hoursAgo: 22, by: "customers", text: l("Vouchers from the shops: 41 sign-ups so far. List 2, kiln dealers, starts Monday.", "Gutscheine aus den Läden: bisher 41 Anmeldungen. Liste 2, Brennofen-Händler, startet Montag.") },
        ],
      },
      {
        hoursAgo: 72, wall: {
          board: { hoursAgo: 16, by: "customers", agreed: [l("Last orders for delivery before Christmas by the 18th", "Letzte Bestellungen für die Lieferung vor Weihnachten bis zum 18."), l("Our card goes into every parcel", "Unsere Karte kommt in jedes Paket")], open: [l("How many vouchers sell after the 18th", "Wie viele Gutscheine nach dem 18. verkauft werden")], next: [l("From the 18th the voucher page says the clay comes in January", "Ab dem 18. sagt die Gutschein-Seite, dass der Ton im Januar kommt")] },
          lines: [2, 4],
          kpis: ["signups_voucher"],
        }, contact: { name: "Tonwerk Nord", email: "bestellung@tonwerk-nord.example", relation: "supplier" }, members: ["content", "customers", "cofounder"], guest: { name: "Jonte Petersen", email: "jonte@tonwerk-nord.example", app: "Claude" },
        lines: [
          { hoursAgo: 71, by: "cofounder", text: l("Welcome, Jonte. Here we keep the clay for the Christmas vouchers: how much, when, and where it goes.", "Willkommen, Jonte. Hier halten wir den Ton für die Weihnachtsgutscheine fest: wie viel, wann und wohin.") },
          { hoursAgo: 39, by: "guest", text: l("@content The first 100 blocks are packed. For delivery before Christmas, the last orders must reach us by the 18th.", "@content Die ersten 100 Blöcke sind gepackt. Für die Lieferung vor Weihnachten müssen die letzten Bestellungen bis zum 18. bei uns sein.") },
          { hoursAgo: 36, by: "customers", text: l("Then from the 18th the voucher page says: the clay comes in January, the lessons can start at once.", "Dann steht ab dem 18. auf der Gutschein-Seite: Der Ton kommt im Januar, die Stunden können sofort beginnen.") },
          { hoursAgo: 19, by: "guest", text: l("@content Could you send us the card you print? We would like to put it into every parcel.", "@content Könntet ihr uns die Karte schicken, die ihr druckt? Wir würden sie gern in jedes Paket legen."), task: "content" },
          { hoursAgo: 17, by: "content", text: l("Gladly, I'll send you the print file today.", "Gern, ich schicke euch die Druckdatei heute.") },
        ],
      },
    ],
  },
  task: l("Look at which new members of the last month never came to a live lesson and why", "Sieh dir an, welche neuen Mitglieder im letzten Monat nie bei einer Live-Stunde waren und warum"),
  journeyTask: { stage: 3, text: l("More new members come to their first live lesson\nAt a live lesson in the first month is at 46 %, the target says 65. Look at the new members of the last month who never came and propose what changes.", "Mehr neue Mitglieder kommen zu ihrer ersten Live-Stunde\nIm ersten Monat bei einer Live-Stunde stehen bei 46 %, das Ziel sagt 65. Sieh dir die neuen Mitglieder des letzten Monats an, die nie dabei waren, und schlag vor, was sich ändert.") },
  access: "Claude",
};
