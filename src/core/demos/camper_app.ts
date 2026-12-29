/**
 * Weitblick, an app for camper van travellers with a premium subscription: the sandbox's example told from the
 * Customer journey page's story of the same key (the retired teacher who plans on a winter evening and ends by
 * sending his tour to a young couple at a campsite). Four ways in lead to a tour in the app: frequent travellers looking for something new,
 * the first time in a rented van, a trip already booked, a friend's tour. The last one is the loop: every tour that
 * is shared brings the next travellers, so tours shared and new users per shared tour are watched as closely as
 * premium. Every figure here agrees with the plan, the KPI paths, the runs and the night.
 */
import type { Locale } from "@/i18n/locales";
import type { DemoCompany } from "../demo-companies";
import type { StageFacts } from "../demo-stories";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

/** What the story on the journey page does not tell, per stage of its main path in its order. */
const stages: StageFacts[] = [
  {
    need: l("A route others have really driven, with a place to sleep every evening", "Eine Route, die andere wirklich gefahren sind, mit einem Platz für jeden Abend"),
    offer: l("Tours by other campers with their photos and pitches, free to look at and save", "Touren anderer Camper mit ihren Fotos und Plätzen, kostenlos anzusehen und zu speichern"),
    signal: l("Saves a tour with a pitch for every evening", "Speichert eine Tour mit einem Platz für jeden Abend"),
    strength: "interest", holdsBack: l("Plans in winter and forgets the app by the time they leave in May", "Plant im Winter und hat die App vergessen, wenn es im Mai losgeht"), seen: true,
  },
  {
    need: l("To know before five whether there is still room", "Vor fünf Uhr zu wissen, ob noch Platz ist"),
    offer: l("The map with free pitches along the route, reported by campers on the spot", "Die Karte mit freien Plätzen entlang der Route, gemeldet von Campern vor Ort"),
    signal: l("Drives to a pitch found in the app", "Fährt einen Platz an, der in der App gefunden wurde"),
    strength: "contact", holdsBack: l("A pitch shown as free that is full when they arrive", "Ein Platz, der als frei angezeigt wird und bei der Ankunft voll ist"), seen: true,
  },
  {
    need: l("The map when there is no signal", "Die Karte, wenn es kein Netz gibt"),
    offer: l("The hint that premium keeps the whole tour's maps offline, and seven days of premium free", "Der Hinweis, dass Premium die Karten der ganzen Tour offline hält, und sieben Tage Premium kostenlos"),
    signal: l("Starts the premium trial", "Beginnt die Premium-Testwoche"),
    strength: "contact", holdsBack: l("The hint comes up on the pass, where nothing can be downloaded any more", "Der Hinweis kommt auf dem Pass, wo sich nichts mehr herunterladen lässt"), seen: true,
  },
  {
    need: l("A price that feels small against a trip", "Ein Preis, der sich gegen eine Reise klein anfühlt"),
    offer: l("Premium for €34.99 a year or €5.99 a month: offline maps, free pitches nearby, unlimited tours", "Premium für 34,99 € im Jahr oder 5,99 € im Monat: Offline-Karten, freie Plätze in der Nähe, unbegrenzt Touren"),
    signal: l("The trial becomes a paid year", "Die Testwoche wird zu einem bezahlten Jahr"),
    strength: "buying", holdsBack: l("The trial ends in the middle of the trip, before premium has saved an evening", "Die Testwoche endet mitten in der Reise, bevor Premium einen Abend gerettet hat"), seen: true,
  },
  {
    need: l("Evenings without searching, week after week", "Abende ohne Suchen, Woche für Woche"),
    offer: l("A pitch for tonight found by five, offline, and the next stop ready in the tour", "Ein Platz für heute Abend um fünf gefunden, offline, und der nächste Halt schon in der Tour"),
    signal: l("Opens the app on the road in the fourth week after joining", "Öffnet die App unterwegs in der vierten Woche nach dem Abschluss"),
    strength: "buying", holdsBack: l("Eleven months of the year the van stands at home", "Elf Monate im Jahr steht das Wohnmobil zu Hause"), seen: false,
  },
  {
    need: l("To keep what they found, for next year and for others", "Festzuhalten, was sie gefunden haben, fürs nächste Jahr und für andere"),
    offer: l("Photos and notes on every stop of their own tour, and the tour ready to share with two taps", "Fotos und Notizen an jedem Halt der eigenen Tour, und die Tour mit zwei Tipps zum Teilen bereit"),
    signal: l("Shares a recorded tour", "Teilt eine festgehaltene Tour"),
    strength: "contact", holdsBack: l("Sharing hides behind three menus; most send a screenshot instead", "Das Teilen steckt hinter drei Menüs; die meisten schicken stattdessen ein Bildschirmfoto"), seen: true,
  },
  {
    need: l("To help the next ones, the way others helped them", "Den Nächsten zu helfen, so wie andere ihnen geholfen haben"),
    offer: l("A link that opens the tour with his photos even without the app, and a card with the tour's code to hand over at the campsite", "Ein Link, der die Tour mit seinen Fotos auch ohne App öffnet, und eine Karte mit dem Code der Tour zum Überreichen auf dem Campingplatz"),
    signal: l("New users who arrive through a shared tour", "Neue Nutzer, die über eine geteilte Tour kommen"),
    strength: "interest", holdsBack: l("Without the app the link showed only a download page, not the tour", "Ohne App zeigte der Link nur eine Download-Seite, nicht die Tour"), seen: true,
  },
];

export const CAMPER_APP: DemoCompany = {
  key: "camper_app",
  pack: "growth",
  owner: "Jana",
  company: l("Weitblick", "Weitblick"),
  hire: {
    sells: l("An app for camper van travellers with a premium subscription: tours to plan, record and share, free pitches nearby and maps that work offline", "Eine App für Wohnmobil-Reisende mit Premium-Abo: Touren planen, festhalten und teilen, freie Stellplätze in der Nähe und Karten, die offline funktionieren"),
    choices: { stage: "running", earns: "subscription", customer: "Ein pensionierter Lehrer Anfang 60, der jeden Sommer wochenlang mit seiner Frau im Wohnmobil unterwegs ist", side: "none", buys: "again", found: "portals,referral,social,search,community", goal: "more_customers" },
    systems: ["app_store", "google_play", "instagram", "youtube", "forums", "app_analytics", "website_analytics"], template: "repeat",
    takes: ["content", "customers", "community", "visibility", "numbers"],
  },
  mandate: l(
    "## What we are\nWeitblick is an app for camper van travellers: tours other campers really drove, with a pitch for every evening, free pitches nearby, and the trip recorded and shared. 38,000 travellers use it for free; 4,200 pay for premium, €34.99 a year or €5.99 a month, for maps that work offline and unlimited tours. Jana built it after three summers in a van; Tobias develops it with her.\n\n## What you take over\nGrowth: the posts and videos, the articles for the big trips, the forums and the store pages where campers ask, the welcome until a new user has saved a tour, and the numbers that say what worked. Nothing is published and no message goes to users without Jana's yes until she says otherwise.\n\n## Where we want to be in three years\nThe app campers hand on to each other: 25,000 premium travellers.\n\n## Where we want to be in twelve months\n- 1,400 new users a week (today 900)\n- 45 % of new users save a tour with a pitch for every evening in their first week (today 31 %)\n- 50 % of premium trials become a paid year (today 41 %)\n- 600 tours shared a week (today 400), each bringing 0.75 new travellers (today 0.6)\n\n## What counts this quarter\n- The winter is when tours are planned: an article and a short video for every big trip\n- Offline maps offered before the pass, not on it\n- A tour shared in two taps, and a link that shows it to anyone\n\n## What we deliberately do not do\nNo booking of campsites, no ads inside the app, no selling of where our users have been.\n\n## What could become dangerous for us\nA big camping club giving its pitch app away for free. Pitches shown as free that are full. Jana answering every forum question herself.",
    "## Was wir sind\nWeitblick ist eine App für Wohnmobil-Reisende: Touren, die andere Camper wirklich gefahren sind, mit einem Platz für jeden Abend, freie Stellplätze in der Nähe, und die Reise festgehalten und geteilt. 38.000 Reisende nutzen sie kostenlos; 4.200 zahlen für Premium, 34,99 € im Jahr oder 5,99 € im Monat, für Karten, die offline funktionieren, und unbegrenzt Touren. Jana hat sie nach drei Sommern im Bus gebaut; Tobias entwickelt sie mit ihr.\n\n## Was du übernimmst\nWachstum: die Beiträge und Videos, die Artikel zu den großen Reisen, die Foren und die Store-Seiten, auf denen Camper fragen, die Begrüßung, bis ein neuer Nutzer eine Tour gespeichert hat, und die Zahlen, die sagen, was gewirkt hat. Nichts wird veröffentlicht und keine Nachricht geht an Nutzer ohne das Ja von Jana, bis sie etwas anderes sagt.\n\n## Wo wir in drei Jahren stehen wollen\nDie App, die Camper einander weitergeben: 25.000 Reisende mit Premium.\n\n## Wo wir in zwölf Monaten stehen wollen\n- 1.400 neue Nutzer pro Woche (heute 900)\n- 45 % der neuen Nutzer speichern in der ersten Woche eine Tour mit einem Platz für jeden Abend (heute 31 %)\n- 50 % der Premium-Testwochen werden zu einem bezahlten Jahr (heute 41 %)\n- 600 geteilte Touren pro Woche (heute 400), jede bringt 0,75 neue Reisende (heute 0,6)\n\n## Was in diesem Quartal zählt\n- Im Winter werden Touren geplant: zu jeder großen Reise ein Artikel und ein kurzes Video\n- Offline-Karten vor dem Pass anbieten, nicht auf dem Pass\n- Eine Tour in zwei Tipps teilen, und ein Link, der sie jedem zeigt\n\n## Was wir bewusst nicht tun\nKeine Buchung von Campingplätzen, keine Werbung in der App, kein Verkauf dessen, wo unsere Nutzer waren.\n\n## Was uns gefährlich werden könnte\nEin großer Campingclub, der seine Stellplatz-App kostenlos verteilt. Plätze, die als frei angezeigt werden und voll sind. Jana, die jede Frage in den Foren selbst beantwortet.",
  ),
  knowledge: {
    voice: l(
      "## Who is speaking\nJana, by first name. She lived in a van for three summers, and it shows.\n\n## Tone\nWarm, practical, like a tip from the pitch next door. We speak of travellers and campers, never of \"users\".\n\n## Never\nPromise a free pitch. We say where others found one.",
      "## Wer spricht\nJana, mit Vornamen. Sie hat drei Sommer im Bus gelebt, und das merkt man.\n\n## Ton\nHerzlich, praktisch, wie ein Tipp vom Nachbarplatz. Wir sprechen von Reisenden und Campern, nie von „Nutzern“.\n\n## Nie\nEinen freien Platz versprechen. Wir sagen, wo andere einen gefunden haben.",
    ),
    audience: l(
      "## The people\nTwo kinds: couples in their sixties who travel for weeks every summer in their own van, and people in their thirties who rent a van for the first time. Both plan in winter and decide on the road.\n\n## Where they are\nThe forum wohnmobilforum.example, camper videos on YouTube and Instagram, the App Store and Google Play, and AI chats they ask for a route.",
      "## Die Menschen\nZwei Arten: Paare in ihren Sechzigern, die jeden Sommer wochenlang im eigenen Wohnmobil reisen, und Leute in ihren Dreißigern, die zum ersten Mal ein Wohnmobil mieten. Beide planen im Winter und entscheiden unterwegs.\n\n## Wo sie sind\nDas Forum wohnmobilforum.example, Camper-Videos auf YouTube und Instagram, der App Store und Google Play, und KI-Chats, die sie nach einer Route fragen.",
    ),
    positioning: l(
      "## Who it is for\nCamper van travellers who want to leave the usual routes without searching for a place to sleep every evening.\n\n## What sets us apart\nTours by campers who really drove them, with the pitch of every evening, and the map that still works on the pass.\n\n## What we compare ourselves with\nThe forum thread, the road atlas and the travel guide, not other apps.",
      "## Für wen es ist\nWohnmobil-Reisende, die von den üblichen Routen weg wollen, ohne jeden Abend einen Schlafplatz zu suchen.\n\n## Was uns unterscheidet\nTouren von Campern, die sie wirklich gefahren sind, mit dem Platz jedes Abends, und die Karte, die auch auf dem Pass noch geht.\n\n## Womit wir uns vergleichen\nMit dem Forenthread, dem Straßenatlas und dem Reiseführer, nicht mit anderen Apps.",
    ),
    measurement: l(
      "## What counts as a new user\nSomeone who signs up in the app. At sign-up we ask one question: what brings you here.\n\n## Activated\nA tour saved with a pitch for every evening within seven days.\n\n## The loop\nA shared tour counts when its link was opened; a new user came through it when they signed up from that link.\n\n## Where the numbers come from\nThe app's analytics and the two stores, read every morning.",
      "## Was als neuer Nutzer zählt\nJemand, der sich in der App anmeldet. Bei der Anmeldung fragen wir eine Sache: Was bringt dich her.\n\n## Aktiviert\nEine Tour mit einem Platz für jeden Abend, binnen sieben Tagen gespeichert.\n\n## Der Kreislauf\nEine geteilte Tour zählt, wenn ihr Link geöffnet wurde; ein neuer Nutzer kam über sie, wenn er sich von diesem Link aus angemeldet hat.\n\n## Woher die Zahlen kommen\nDie App-Analyse und die beiden Stores, jeden Morgen gelesen.",
    ),
    customer_care: l(
      "## When we get in touch\nAfter the first saved tour, a week before a trip they planned, after the first trip, and before the year of premium ends.\n\n## What we never do\nDiscounts out of nothing, more than one message a month, messages during a trip.\n\n## Who gets what\nNew travellers: the welcome in three steps. Premium travellers: a tour for next season in February. Those who stopped: one question why.",
      "## Wann wir uns melden\nNach der ersten gespeicherten Tour, eine Woche vor einer geplanten Reise, nach der ersten Reise und bevor das Premium-Jahr endet.\n\n## Was wir nie tun\nRabatte aus dem Nichts, mehr als eine Nachricht im Monat, Nachrichten während einer Reise.\n\n## Wer was bekommt\nNeue Reisende: die Begrüßung in drei Schritten. Reisende mit Premium: im Februar eine Tour für die nächste Saison. Wer aufgehört hat: eine Frage, warum.",
    ),
    frequent_answers: l(
      "## Is a pitch shown as free really free?\nIt was when another camper reported it, with the time beside it. After six o'clock we say: look for a second one.\n\n## How do the offline maps work?\nWith premium, saving a tour downloads its maps. Do it at home or at the campsite, before the mountains.\n\n## Can I share a tour with someone who has no app?\nYes: the link opens the tour with its photos in any browser.",
      "## Ist ein als frei angezeigter Platz wirklich frei?\nEr war es, als ein anderer Camper ihn gemeldet hat, die Uhrzeit steht daneben. Nach sechs Uhr sagen wir: Such dir einen zweiten.\n\n## Wie gehen die Offline-Karten?\nMit Premium lädt das Speichern einer Tour ihre Karten herunter. Am besten zu Hause oder auf dem Campingplatz, vor den Bergen.\n\n## Kann ich eine Tour mit jemandem ohne App teilen?\nJa: Der Link öffnet die Tour mit ihren Fotos in jedem Browser.",
    ),
    user_messages: l(
      "## Welcome, day one\nHi, Jana here. Pick one tour that looks like your next trip and save it; that is all for today.\n\n## Day three, no tour saved yet\nNot found the right tour yet? Tell me where you want to go and how long, and I'll send you three that others drove.",
      "## Willkommen, Tag eins\nHallo, hier ist Jana. Such dir eine Tour aus, die nach deiner nächsten Reise aussieht, und speichere sie; mehr ist heute nicht zu tun.\n\n## Tag drei, noch keine Tour gespeichert\nNoch nicht die richtige Tour gefunden? Sag mir, wohin und wie lange, und ich schicke dir drei, die andere gefahren sind.",
    ),
    search_terms: l(
      "## Questions for articles\n- \"Norwegen Wohnmobil Stellplätze\": we stand 5th\n- \"Wohnmobil zum ersten Mal mieten Tipps\": 9th\n- \"ruhige Wohnmobil Route Süden\": 14th",
      "## Fragen für Artikel\n- „Norwegen Wohnmobil Stellplätze“: wir stehen auf Platz 5\n- „Wohnmobil zum ersten Mal mieten Tipps“: Platz 9\n- „ruhige Wohnmobil Route Süden“: Platz 14",
    ),
    competitors: l(
      "## What people would use instead\n- The forum: free, full of knowledge, two hundred comments and no route.\n- The big camping club's pitch app: many pitches, no tours, no offline maps without membership.\n- The road atlas and the travel guide: reliable, but silent on where to stand with a van.",
      "## Was Menschen stattdessen nutzen würden\n- Das Forum: kostenlos, voller Wissen, zweihundert Kommentare und keine Route.\n- Die Stellplatz-App des großen Campingclubs: viele Plätze, keine Touren, Offline-Karten nur mit Mitgliedschaft.\n- Straßenatlas und Reiseführer: verlässlich, aber stumm dazu, wo man mit dem Wohnmobil stehen kann.",
    ),
    places: l(
      "## Places we read\nThe forum wohnmobilforum.example (sections Scandinavia and First time), the comments under camper videos on YouTube, the reviews in both stores.\n\n## Where we may answer\nIn the forum only when someone asks for a route or an app, always saying who we are. Under videos only on our own channel.",
      "## Orte, die wir lesen\nDas Forum wohnmobilforum.example (Bereiche Skandinavien und Zum ersten Mal), die Kommentare unter Camper-Videos auf YouTube, die Bewertungen in beiden Stores.\n\n## Wo wir antworten dürfen\nIm Forum nur, wenn jemand nach einer Route oder einer App fragt, immer mit dem Hinweis, wer wir sind. Unter Videos nur auf unserem eigenen Kanal.",
    ),
  },
  papers: {
    abilities: l(
      "## What I tried, and it worked\nOpening the forum and the store pages, searching the web, asking AI chats, a helper with its own context, a recurring task every morning at seven, reading the export of the app's analytics that Jana gave me.\n\n## What did not work\nI cannot answer store reviews myself. I write the answer, Jana posts it.\n\n## How often I wake\nEvery morning at seven.",
      "## Was ich ausprobiert habe, und es ging\nDas Forum und die Store-Seiten öffnen, im Web suchen, KI-Chats fragen, ein Helfer mit eigenem Kontext, eine wiederkehrende Aufgabe jeden Morgen um sieben, den Export der App-Analyse lesen, den Jana mir gegeben hat.\n\n## Was nicht ging\nIch kann Store-Bewertungen nicht selbst beantworten. Ich schreibe die Antwort, Jana stellt sie ein.\n\n## Wie oft ich aufwache\nJeden Morgen um sieben.",
    ),
    inventory: l(
      "## The way we chose\nTake over what is there: Jana's notes on the questions in the forum, the posts and videos of the last months, the store reviews and the answers she gave by mail.\n\n## Where each went\nThe posts and reviews into objects, the questions into Knowledge, the wishes into feedback; travellers' names and routes stayed out.",
      "## Der gewählte Weg\nÜbernehmen, was da ist: Janas Notizen zu den Fragen im Forum, die Beiträge und Videos der letzten Monate, die Store-Bewertungen und die Antworten, die sie per Mail gegeben hat.\n\n## Wohin was ging\nBeiträge und Bewertungen in Objekte, die Fragen ins Wissen, die Wünsche ins Feedback; Namen und Routen von Reisenden blieben draußen.",
    ),
    understanding: l(
      "## In five sentences\nWeitblick gives camper travellers their evenings back: a pitch found by five, no searching. Travellers come for four reasons: they travel a lot and want something new, a van rented for the first time, a trip already booked, a friend's tour; they find us in an AI chat's answer, in a short video, in an article on their trip, or in a shared tour. Premium is bought on the road, when the signal is gone, not at the table in winter. Every tour that is shared brings the next travellers, so sharing is growth, not a feature. Jana is the face, and campers trust her because she lived in a van.",
      "## In fünf Sätzen\nWeitblick gibt Wohnmobil-Reisenden ihre Abende zurück: um fünf einen Platz gefunden, ohne Suchen. Reisende kommen aus vier Gründen: Sie reisen viel und suchen Abwechslung, zum ersten Mal ein Wohnmobil gemietet, eine Reise, die schon gebucht ist, eine Tour von einem Freund; sie finden uns in der Antwort eines KI-Chats, in einem kurzen Video, in einem Artikel zu ihrer Reise oder in einer geteilten Tour. Premium wird unterwegs gekauft, wenn das Netz weg ist, nicht im Winter am Tisch. Jede geteilte Tour bringt die nächsten Reisenden, also ist Teilen Wachstum, keine Funktion. Jana ist das Gesicht, und Camper vertrauen ihr, weil sie im Bus gelebt hat.",
    ),
    goal: l(
      "## Where we want to go\n1,400 new users a week in twelve months (today 900). Milestone after four weeks: 1,000 a week, as the planning season begins.\n\n## Why this and not another\nJana first said \"more premium\". But premium follows from travellers who saved a tour before the trip; and every shared tour brings new ones, so more new users, and more of them through shared tours, move the goal most.",
      "## Wohin wir wollen\n1.400 neue Nutzer pro Woche in zwölf Monaten (heute 900). Meilenstein nach vier Wochen: 1.000 pro Woche, wenn die Planungszeit beginnt.\n\n## Warum dieses und kein anderes\nJana sagte zuerst „mehr Premium“. Aber Premium folgt aus Reisenden, die vor der Reise eine Tour gespeichert haben; und jede geteilte Tour bringt neue, also bewegen mehr neue Nutzer, und mehr davon über geteilte Touren, das Ziel am meisten.",
    ),
    concept: l(
      "## What we do, in which order\nFirst where travellers plan in winter: an article and a short video for every big trip, and plain answers to the questions they put to AI chats. Then the first saved tour as the one goal of the welcome. Then offline maps offered at home, before the pass. Then sharing in two taps, with a link that shows the tour to anyone.\n\n## What we leave\nAds beyond a small test. Campers trust campers, not banners.",
      "## Was wir tun, in welcher Reihenfolge\nZuerst dort, wo Reisende im Winter planen: zu jeder großen Reise ein Artikel und ein kurzes Video, und klare Antworten auf die Fragen, die sie KI-Chats stellen. Dann die erste gespeicherte Tour als das eine Ziel der Begrüßung. Dann die Offline-Karten zu Hause angeboten, vor dem Pass. Dann Teilen in zwei Tipps, mit einem Link, der die Tour jedem zeigt.\n\n## Was wir lassen\nWerbung über einen kleinen Test hinaus. Camper vertrauen Campern, nicht Bannern.",
    ),
    findings: l(
      "## The findings, by size\n1. Two thirds of new users never save a tour; those who do become premium four times as often.\n2. The offline hint comes up on the pass, where nothing can be downloaded: 9 % start the trial.\n3. 400 tours shared a week, but most as a screenshot; a link without the app showed only a download page.\n4. Of ten questions campers ask an AI chat, three answers named us; most named the big camping club's app.",
      "## Die Befunde, nach Größe\n1. Zwei Drittel der neuen Nutzer speichern nie eine Tour; wer es tut, wird viermal so oft Premium.\n2. Der Offline-Hinweis kommt auf dem Pass, wo sich nichts mehr herunterladen lässt: 9 % beginnen die Testwoche.\n3. 400 geteilte Touren pro Woche, aber die meisten als Bildschirmfoto; ein Link ohne App zeigte nur eine Download-Seite.\n4. Von zehn Fragen, die Camper einem KI-Chat stellen, nannten uns drei Antworten; die meisten nannten die App des großen Campingclubs.",
    ),
    buying_timeline: l(
      "## One real customer\nWerner, a retired teacher who travels with his wife Gisela for weeks every summer, told by Jana.\n\n## Before\nWinter evenings at the dining table with the road atlas and last summers' routes drawn in pen, all to the same lake.\n\n## What set it off\n\"Lake Garda again? We've been there five times.\"\n\n## Looking around\nA forum thread with two hundred comments and no route; then he asked an AI chat for a quiet route in the south and read our name beside a tour others had driven.\n\n## The other reasons travellers come\nWerner's is one of four ways in we hear again and again. A woman who rented a van for the first time watches a short video of a young couple finding their pitch and reads our name in the comments. A father with the ferry to Norway booked searches what to know about fjords without signal and opens our article. A woman whose old van stood under a tarp for two summers gets a tour from a friend, every pitch in it. All four end in the same place: a tour saved on a winter evening.\n\n## Trying it\nHe saved a twelve-day tour along a coast, a pitch for every evening.\n\n## The doubt\nOn a pass in May the map was empty: no signal. Premium works offline, said the hint.\n\n## Deciding\nIn a café in the next village he took premium for a year: \"less than one night in a hotel\".\n\n## After\nEvery evening a pitch found by five. He kept the bakery and the lake in his tour, and at a campsite he sent it to a young couple with a paper map. They signed up that evening.",
      "## Ein echter Kunde\nWerner, ein pensionierter Lehrer, der mit seiner Frau Gisela jeden Sommer wochenlang unterwegs ist, erzählt von Jana.\n\n## Davor\nWinterabende am Esstisch mit dem Straßenatlas und den Routen der letzten Sommer, mit Kuli eingezeichnet, alle zum selben See.\n\n## Was es ausgelöst hat\n„Schon wieder Gardasee? Da waren wir fünfmal.“\n\n## Umschauen\nEin Forenthread mit zweihundert Kommentaren und keiner Route; dann fragte er einen KI-Chat nach einer ruhigen Route im Süden und las unseren Namen neben einer Tour, die andere gefahren waren.\n\n## Die anderen Gründe, aus denen Reisende kommen\nWerners Weg ist einer von vier Wegen, die wir immer wieder hören. Eine Frau, die zum ersten Mal ein Wohnmobil gemietet hat, schaut ein kurzes Video von einem jungen Paar, das seinen Platz findet, und liest unseren Namen in den Kommentaren. Ein Vater, der die Fähre nach Norwegen schon gebucht hat, sucht, was man über Fjorde ohne Netz wissen muss, und öffnet unseren Artikel. Eine Frau, deren alter Bus zwei Sommer unter einer Plane stand, bekommt von einem Freund eine Tour, jeder Platz darin. Alle vier enden am selben Ort: einer Tour, gespeichert an einem Winterabend.\n\n## Ausprobieren\nEr speicherte eine Tour über zwölf Tage an einer Küste, für jeden Abend ein Platz.\n\n## Der Zweifel\nAuf einem Pass im Mai war die Karte leer: kein Netz. Premium geht offline, sagte der Hinweis.\n\n## Entscheiden\nIn einem Café im nächsten Dorf nahm er Premium für ein Jahr: „weniger als eine Nacht im Hotel“.\n\n## Danach\nJeden Abend um fünf einen Platz gefunden. Die Bäckerei und den See hielt er in seiner Tour fest, und auf einem Campingplatz schickte er sie einem jungen Paar mit Papierkarte. Die beiden haben sich am selben Abend angemeldet.",
    ),
    working_agreement: l(
      "## What matters most\nThat campers hear Jana, not a bot, and that we never promise a free pitch.\n\n## What you decide alone\nWhat to write and when, drafts, the numbers. Ask me before anything is published, answered in a store or sent to travellers.",
      "## Was am wichtigsten ist\nDass Camper Jana hören, nicht einen Bot, und dass wir nie einen freien Platz versprechen.\n\n## Was du allein entscheidest\nWas geschrieben wird und wann, Entwürfe, die Zahlen. Frag mich, bevor etwas veröffentlicht, in einem Store beantwortet oder an Reisende geschickt wird.",
    ),
  },
  contracts: ["post", "mention", "review", "feedback", "outreach", "campaign", "experiment", "customer"],
  sources: [],
  accounts: [
    { key: "instagram", name: l("Instagram, Weitblick", "Instagram, Weitblick"), service: "instagram", handle: "@weitblick.app", purpose: l("Short videos of tours and first nights", "Kurze Videos von Touren und ersten Nächten"), signIn: "founder", roleKeys: ["content"] },
    { key: "youtube", name: l("YouTube, Weitblick", "YouTube, Weitblick"), service: "youtube", handle: "Weitblick Touren", purpose: l("Tour videos and answers under them", "Tourvideos und die Antworten darunter"), signIn: "founder", roleKeys: ["content", "community"] },
    { key: "app_store", name: l("App Store, Weitblick", "App Store, Weitblick"), service: "appstore", handle: "Weitblick – Touren & Stellplätze", purpose: l("The store page and answers to reviews", "Die Store-Seite und Antworten auf Bewertungen"), signIn: "founder", roleKeys: ["visibility", "community"] },
    { key: "google_play", name: l("Google Play, Weitblick", "Google Play, Weitblick"), service: "googleplay", handle: "Weitblick – Touren & Stellplätze", purpose: l("The store page and answers to reviews", "Die Store-Seite und Antworten auf Bewertungen"), signIn: "founder", roleKeys: ["visibility", "community"] },
    { key: "forum", name: l("Forum wohnmobilforum", "Forum wohnmobilforum"), service: "forum", handle: "jana_weitblick", purpose: l("Answers where travellers ask for routes", "Antworten, wo Reisende nach Routen fragen"), signIn: "agent", roleKeys: ["community"] },
  ],
  stages,
  // One figure per stage of the main path, each measuring the way into the next. The ways in end in planning the
  // tour, so its figure counts the new users of all four; the last stage closes the loop: what each shared tour brings.
  stageFigures: [
    "installs_per_week",
    "activation_rate",
    { key: "offline_to_trial", name: l("Who see the offline hint and start the premium trial", "Wer den Offline-Hinweis sieht und die Premium-Testwoche beginnt"), unit: "%", target: 14 },
    { key: "trial_to_premium", name: l("Premium trials that become a paid year", "Premium-Testwochen, die zu einem bezahlten Jahr werden"), unit: "%", target: 50 },
    "retention_week4",
    { key: "tours_shared", name: l("Tours shared per week", "Geteilte Touren pro Woche"), target: 600 },
    { key: "users_per_shared_tour", name: l("New users per shared tour", "Neue Nutzer pro geteilter Tour"), target: 0.75 },
  ],
  // One per way in, in the order of the example's doors: how many new users come for that reason (asked at sign-up).
  // Together they are the week's 900; the friend's tour is the loop, 240 of the 400 tours shared.
  doorFigures: [
    { key: "users_same_routes", name: l("New users who travel a lot and want something new, per week (AI chats)", "Neue Vielreisende, die Abwechslung suchen, pro Woche (KI-Chats)"), target: 300 },
    { key: "users_first_time", name: l("New users on their first camper trip, per week (short videos)", "Neue Nutzer auf ihrer ersten Wohnmobil-Reise, pro Woche (kurze Videos)"), target: 400 },
    { key: "users_trip_planned", name: l("New users with a trip already booked, per week (articles)", "Neue Nutzer mit schon gebuchter Reise, pro Woche (Artikel)"), target: 250 },
    { key: "users_friends_tour", name: l("New users through a friend's shared tour, per week", "Neue Nutzer über die geteilte Tour eines Freundes, pro Woche"), target: 450 },
  ],
  libraryKpis: ["retention_day7", "retention_week4", "store_rating", "store_conversion", "organic_visits", "posts_per_week", "reach_per_week", "community_response_hours", "open_mentions"],
  targets: { installs_per_week: 1400, activation_rate: 45, retention_week4: 70, retention_day7: 50, store_rating: 4.6, store_conversion: 35, organic_visits: 9000, posts_per_week: 5, reach_per_week: 25000, community_response_hours: 12, open_mentions: 3 },
  desk: ["installs_per_week", "activation_rate", "trial_to_premium", "tours_shared", "users_per_shared_tour", "store_rating"],
  path: { kpi: "installs_per_week", worst: [800, 1100], base: [900, 1400], best: [1000, 1800] },
  series: [
    { kpi: "installs_per_week", from: 780, to: 900, noise: 30, weekly: true, by: "numbers" },
    { kpi: "users_same_routes", from: 140, to: 180, noise: 0, weekly: true, by: "numbers" },
    { kpi: "users_first_time", from: 300, to: 320, noise: 0, weekly: true, by: "numbers" },
    { kpi: "users_trip_planned", from: 140, to: 160, noise: 0, weekly: true, by: "numbers" },
    { kpi: "users_friends_tour", from: 200, to: 240, noise: 0, weekly: true, by: "numbers" },
    { kpi: "activation_rate", from: 29, to: 31, noise: 1, weekly: true, by: "numbers" },
    { kpi: "offline_to_trial", from: 8, to: 9, noise: 0, weekly: true, by: "numbers" },
    { kpi: "trial_to_premium", from: 39, to: 41, noise: 1, weekly: true, by: "numbers" },
    { kpi: "retention_week4", from: 61, to: 62, noise: 1, weekly: true, by: "numbers" },
    { kpi: "tours_shared", from: 340, to: 400, noise: 15, weekly: true, by: "numbers" },
    { kpi: "users_per_shared_tour", from: 0.59, to: 0.6, noise: 0, digits: 2, weekly: true, by: "numbers" },
    { kpi: "retention_day7", from: 48, to: 50, noise: 1, weekly: true, by: "numbers" },
    { kpi: "store_rating", from: 4.5, to: 4.6, noise: 0, digits: 1, weekly: true, by: "community" },
    { kpi: "store_conversion", from: 27, to: 29, noise: 1, weekly: true, by: "visibility" },
    { kpi: "organic_visits", from: 5200, to: 6400, noise: 300, weekly: true, by: "visibility" },
    { kpi: "posts_per_week", from: 3, to: 5, noise: 0, weekly: true, by: "content" },
    { kpi: "reach_per_week", from: 18000, to: 26000, noise: 1500, weekly: true, by: "content" },
    { kpi: "community_response_hours", from: 30, to: 10, noise: 3, by: "community" },
    { kpi: "open_mentions", from: 12, to: 3, noise: 1, by: "community" },
  ],
  budgets: [["total", 900], ["tools", 200], ["ad_budget_month", 300], ["other", 400]],
  projects: [
    {
      title: l("An article for every big trip: Norway, Portugal, the Alps", "Ein Artikel zu jeder großen Reise: Norwegen, Portugal, die Alpen"), goal: l("Who books a trip and searches what to know finds our article first", "Wer eine Reise bucht und sucht, was man wissen muss, findet zuerst unseren Artikel"), by: "visibility", begun: 28, due: -12, done: [26, 20, 13],
      steps: [l("Collect the forum's questions on the three trips", "Die Fragen des Forums zu den drei Reisen sammeln"), l("Write the three articles with pitches and the stretches without signal", "Die drei Artikel mit Stellplätzen und den Strecken ohne Netz schreiben"), l("End each with the offline maps and the matching tour", "Jeden mit den Offline-Karten und der passenden Tour enden lassen")],
      result: l("Three articles live; visits from search up from 5,200 to 6,400 a week, and 160 new users a week now come with a trip already booked.", "Drei Artikel online; Besuche über Suche von 5.200 auf 6.400 pro Woche, und 160 neue Nutzer pro Woche kommen jetzt mit schon gebuchter Reise."), stage: 0, kpi: "organic_visits", kpiTarget: 9000,
    },
    {
      title: l("Answer the camper forum within a day", "Im Camper-Forum binnen eines Tages antworten"), goal: l("Where travellers ask for a route or an app, Jana answers within a day", "Wo Reisende nach einer Route oder einer App fragen, antwortet Jana binnen eines Tages"), by: "community", begun: 22, due: -5, done: [21, 15, 6],
      steps: [l("Collect the questions of the last month", "Die Fragen des letzten Monats sammeln"), l("Write the ten answers given most often", "Die zehn häufigsten Antworten schreiben"), l("Answer every new question for two weeks", "Zwei Wochen lang jede neue Frage beantworten")],
      result: l("Answered within 10 hours instead of 30; open questions down from 12 to 3.", "Antwort binnen 10 Stunden statt 30; offene Fragen von 12 auf 3."), stage: 0, kpi: "community_response_hours", kpiTarget: 12,
    },
    {
      title: l("Offline maps offered before the pass", "Offline-Karten vor dem Pass anbieten"), goal: l("Travellers hear of offline maps at home, when they can still download them", "Reisende hören von den Offline-Karten zu Hause, wenn sie sie noch herunterladen können"), by: "numbers", begun: 10, due: 20, done: [8],
      steps: [l("Find the stretches where travellers lose signal", "Die Strecken finden, auf denen Reisende das Netz verlieren"), l("Show the hint when a tour with such a stretch is saved", "Den Hinweis zeigen, wenn eine Tour mit so einer Strecke gespeichert wird"), l("Try it with half of the new users for three weeks", "Drei Wochen lang mit der Hälfte der neuen Nutzer ausprobieren"), l("Compare trials started before and after", "Begonnene Testwochen vorher und nachher vergleichen")],
      stage: 2, kpi: "offline_to_trial", kpiTarget: 14,
    },
    {
      title: l("A tour shared in two taps", "Eine Tour in zwei Tipps teilen"), goal: l("Every recorded tour can be handed on, and the link shows it to anyone, app or not", "Jede festgehaltene Tour lässt sich weitergeben, und der Link zeigt sie jedem, mit oder ohne App"), by: "content", begun: 14, due: 16, done: [12, 7],
      steps: [l("Count how tours are shared today: link, screenshot, nothing", "Zählen, wie Touren heute geteilt werden: Link, Bildschirmfoto, gar nicht"), l("Propose to Tobias a share button on every stop and a link that opens in any browser", "Tobias einen Teilen-Knopf an jedem Halt und einen Link vorschlagen, der in jedem Browser aufgeht"), l("A card with the tour's code to hand over at the campsite", "Eine Karte mit dem Code der Tour zum Überreichen auf dem Campingplatz"), l("Send cards to the premium travellers who winter in the south", "Karten an die Premium-Reisenden schicken, die im Süden überwintern"), l("Count new users per shared tour before and after", "Neue Nutzer pro geteilter Tour vorher und nachher zählen")],
      stage: 5, kpi: "tours_shared", kpiTarget: 600, budget: 300,
    },
    {
      title: l("Named when a traveller asks an AI for a quiet route", "Genannt, wenn ein Reisender eine KI nach einer ruhigen Route fragt"), goal: l("Of ten questions campers ask an AI chat, seven answers name us", "Von zehn Fragen, die Camper einem KI-Chat stellen, nennen uns sieben Antworten"), by: "visibility", begun: 5, due: 30, done: [3],
      steps: [l("Ask three AI chats the ten questions campers ask, and note who is named", "Drei KI-Chats die zehn Fragen stellen, die Camper stellen, und notieren, wer genannt wird"), l("Answer each question plainly on our website: quiet routes, the first time, pitches without booking", "Jede Frage klar auf unserer Website beantworten: ruhige Routen, das erste Mal, Plätze ohne Buchung"), l("Ask happy travellers for an honest review where AI chats read", "Zufriedene Reisende um eine ehrliche Bewertung bitten, dort, wo KI-Chats lesen"), l("Ask the ten questions again after a month", "Die zehn Fragen nach einem Monat noch einmal stellen")],
      stage: 0, kpi: "users_same_routes", kpiTarget: 300,
    },
    {
      title: l("Young camper couples show their first night", "Junge Camper-Paare zeigen ihre erste Nacht"), goal: l("Who rents a van for the first time sees in a short video how the first night is found", "Wer zum ersten Mal ein Wohnmobil mietet, sieht in einem kurzen Video, wie die erste Nacht gefunden wird"), by: "content", begun: 2, due: 35,
      steps: [l("Find ten camper couples whose videos first-timers watch", "Zehn Camper-Paare finden, deren Videos Erstfahrer schauen"), l("Write to them with a tour for first-timers and a year of premium", "Ihnen mit einer Tour für Erstfahrer und einem Jahr Premium schreiben"), l("Agree one video with the two that answer first", "Mit den zwei, die zuerst antworten, ein Video verabreden")],
      stage: 0, kpi: "users_first_time", kpiTarget: 400,
    },
  ],
  records: [
    { daysAgo: 19, by: "content", contract: "post", key: "blog:norwegen-wohnmobil", data: { channel: "blog", status: "published", subject: "Norwegen mit dem Wohnmobil: Stellplätze, Fähren und Fjorde ohne Netz", reach: 5400, clicks: 610, installs: 48 } },
    { daysAgo: 13, by: "content", contract: "post", key: "instagram:w2-pass", data: { channel: "instagram", status: "published", subject: "Kein Netz am Pass? So bleibt die Karte da", reach: 9800, clicks: 240, installs: 31 } },
    { daysAgo: 6, by: "content", contract: "post", key: "youtube:w3-portugal", data: { channel: "youtube", status: "published", subject: "Zwölf Tage Portugal, für jeden Abend ein Platz", reach: 7200, clicks: 330, installs: 42 } },
    { daysAgo: 1, by: "content", contract: "post", key: "instagram:w4-erste-nacht", data: { channel: "instagram", status: "draft", subject: "Die erste Nacht im Mietwohnmobil", media: "Video, 30 Sekunden", text: "Schlüssel abgeholt, und jetzt? So findest du um fünf deinen Platz für die erste Nacht, ohne Strafzettel." } },
    { daysAgo: 8, by: "community", contract: "mention", key: "forum:skandinavien-4411", data: { place: "forum", who: "nordkap_rudi", said: "Gibt es eine App, die in den Fjorden ohne Netz noch Stellplätze zeigt?", status: "answered", answer: "Ja, mit Premium lädt Weitblick die Karten einer Tour vorher herunter. Ich bin Jana und habe die App gebaut." } },
    { daysAgo: 2, by: "community", contract: "mention", key: "forum:erstes-mal-1187", data: { place: "forum", who: "lisa_im_bus", said: "Erstes Mal Wohnmobil gemietet, wo darf man über Nacht stehen?", status: "open" } },
    { daysAgo: 10, by: "community", contract: "review", key: "app_store:r-88412", data: { store: "app_store", stars: 5, text: "Zwölf Tage Küste, jeden Abend ein Platz. Die Tour schicke ich jetzt allen.", who: "WernerG", answer: "Danke, Werner! Gute Fahrt im nächsten Sommer, Jana" } },
    { daysAgo: 3, by: "community", contract: "review", key: "google_play:r-30917", data: { store: "google_play", stars: 2, text: "In den Pyrenäen war die Karte leer. Dass man vorher herunterladen muss, stand nirgends.", who: "M. Keller" } },
    { daysAgo: 5, by: "community", contract: "feedback", key: "tour-ohne-app", data: { kind: "broken", said: "Mein Freund hat keine App. Der Link zeigt ihm nur eine Download-Seite, nicht meine Tour.", who: "Werner G.", status: "passed_on" } },
    { daysAgo: 4, by: "community", contract: "feedback", key: "offline-ganze-tour", data: { kind: "unclear", said: "Wie lade ich die Karten für die ganze Tour auf einmal herunter?", who: "Birgit S.", status: "answered" } },
    { daysAgo: 9, by: "numbers", contract: "experiment", key: "offline-hint-at-home", data: { idea: "Den Offline-Hinweis zeigen, wenn eine Tour mit Strecken ohne Netz gespeichert wird, statt auf der Strecke", measure: "offline_to_trial", status: "running" } },
    { daysAgo: 1, by: "content", contract: "outreach", key: "zwei-im-bus", data: { name: "Zwei im Bus", channel: "instagram", audience: "41.000 Follower, viele davon Erstfahrer", offered: "Eine Tour für Erstfahrer und ein Jahr Premium für ein Video über ihre erste Nacht", status: "written", followUp: "In einer Woche nachfragen" } },
  ],
  expenses: [
    { daysAgo: 25, by: "numbers", category: "tools", slug: "app-analytics", what: l("App analytics, monthly", "App-Analyse, monatlich"), amount: 49, status: "spent", vendor: "Appmetrik", recurring: true },
    { daysAgo: 11, by: "content", category: "other", slug: "tour-cards", what: l("500 tour cards with a code to hand over at campsites", "500 Tourkarten mit Code zum Überreichen auf Campingplätzen"), amount: 145, status: "spent", vendor: "Druckerei am Hafen", project: 3 },
    { daysAgo: 1, by: "content", category: "other", slug: "card-postage", what: l("Postage for tour cards to premium travellers in the south", "Porto für Tourkarten an Premium-Reisende im Süden"), amount: 95, status: "planned", project: 3 },
  ],
  calendar: { name: l("Weitblick", "Weitblick"), weekly: l("Monday call with Jana", "Montagsrunde mit Jana"), weeklyTime: "09:00", event: l("Online evening: Norway by camper, with the tour of the month", "Online-Abend: Norwegen mit dem Wohnmobil, mit der Tour des Monats"), eventIn: 9, place: l("Online", "Online") },
  document: {
    project: 3,
    title: l("The tour card", "Die Tourkarte"),
    text: l(
      "# Our tour, for your next trip\n\nEvery pitch we stood on, with our photos and notes. Scan the code and the tour opens, with or without the app.\n\n- Front: the photo of the last evening, the tour's name\n- Back: the code, and one line in the traveller's own hand\n\nWeitblick, tours by campers for campers",
      "# Unsere Tour, für eure nächste Reise\n\nJeder Platz, auf dem wir standen, mit unseren Fotos und Notizen. Code scannen, und die Tour geht auf, mit oder ohne App.\n\n- Vorne: das Foto vom letzten Abend, der Name der Tour\n- Hinten: der Code und eine Zeile in der eigenen Handschrift des Reisenden\n\nWeitblick, Touren von Campern für Camper",
    ),
  },
  oldTask: { title: l("Find out where travellers ask for routes", "Herausfinden, wo Reisende nach Routen fragen"), done: l("Four places: the forum wohnmobilforum, the comments under camper videos on YouTube, the store reviews and AI chats. 34 questions in the forum in the last month; written into Knowledge.", "Vier Orte: das Forum wohnmobilforum, die Kommentare unter Camper-Videos auf YouTube, die Store-Bewertungen und KI-Chats. 34 Fragen im Forum im letzten Monat; ins Wissen geschrieben."), by: "community" },
  closed: [
    { kind: "approval", by: "content", title: l("Publish: \"Norway by camper: pitches, ferries and fjords without signal\"", "Veröffentlichen: „Norwegen mit dem Wohnmobil: Stellplätze, Fähren und Fjorde ohne Netz“"), body: l("The first of the three articles, with the stretches without signal and the offline maps at the end.", "Der erste der drei Artikel, mit den Strecken ohne Netz und den Offline-Karten am Ende."), answer: l("Yes. Put the ferry times in a table.", "Ja. Die Fährzeiten bitte als Tabelle.") },
    { kind: "request", by: "numbers", title: l("What counts as activated?", "Was zählt als aktiviert?"), body: l("A tour saved with a pitch for every evening, or the first pitch driven to?", "Eine Tour, gespeichert mit einem Platz für jeden Abend, oder der erste angefahrene Platz?"), answer: l("The saved tour. In winter nobody drives.", "Die gespeicherte Tour. Im Winter fährt keiner.") },
  ],
  night: [
    { hour: 21, minute: 40, by: "community", text: l("New question in the forum: \"First time in a rented van, where may one stand overnight?\" Answer drafted in Jana's voice, with the tour for first-timers; on the desk.", "Neue Frage im Forum: „Erstes Mal Wohnmobil gemietet, wo darf man über Nacht stehen?“ Antwort in Janas Stimme entworfen, mit der Tour für Erstfahrer; liegt auf dem Schreibtisch."), type: "mention.drafted", refs: [{ kind: "place", key: "forum" }] },
    { hour: 23, minute: 5, by: "content", text: l("Video for Thursday cut: the first night in a rented van, 30 seconds. Waits for Jana's yes.", "Video für Donnerstag geschnitten: die erste Nacht im Mietwohnmobil, 30 Sekunden. Wartet auf das Ja von Jana."), type: "post.drafted", refs: [{ kind: "channel", key: "instagram" }] },
    { hour: 2, minute: 20, by: "visibility", text: l("Asked three AI chats the ten questions campers ask: we are named in 3 of 10, one more than a month ago. The tour \"Hills of the south\" is the one they quote.", "Drei KI-Chats die zehn Fragen gestellt, die Camper stellen: Wir werden in 3 von 10 genannt, einmal mehr als vor einem Monat. Die Tour „Hügel im Süden“ ist die, die sie zitieren."), type: "visibility.checked" },
    { hour: 6, minute: 35, by: "numbers", text: l("Counted the week: 900 new users, 31 % saved a tour, 400 tours shared and 240 new users through them, 0.6 per shared tour.", "Die Woche gezählt: 900 neue Nutzer, 31 % haben eine Tour gespeichert, 400 Touren geteilt und 240 neue Nutzer darüber, 0,6 pro geteilter Tour."), type: "numbers.counted" },
  ],
  open: [
    { kind: "approval", by: "content", title: l("Publish on Thursday: \"The first night in a rented van\"", "Am Donnerstag veröffentlichen: „Die erste Nacht im Mietwohnmobil“"), body: l("30 seconds on Instagram for first-timers: keys collected, and how the pitch for the night is found by five. It speaks to the way in that brings the most new users.", "30 Sekunden auf Instagram für Erstfahrer: Schlüssel abgeholt, und wie der Platz für die Nacht um fünf gefunden ist. Es spricht den Weg an, der die meisten neuen Nutzer bringt."), refs: [{ kind: "channel", key: "instagram" }] },
    { kind: "approval", by: "community", title: l("Answer M. Keller on Google Play", "M. Keller bei Google Play antworten"), body: l("\"You are right, and thank you for saying it: the hint came too late. From next week the app offers the offline maps when you save a tour with stretches without signal. Jana\"", "„Du hast recht, und danke, dass du es sagst: Der Hinweis kam zu spät. Ab nächster Woche bietet die App die Offline-Karten an, wenn du eine Tour mit Strecken ohne Netz speicherst. Jana“"), refs: [{ kind: "store", key: "google_play" }] },
  ],
  runs: {
    growth_pulse: { by: "numbers", summary: l("One attempt running: the offline hint when a tour is saved, for a week and a half. Nothing to decide today; the camper couple has not answered yet.", "Ein Versuch läuft: der Offline-Hinweis beim Speichern einer Tour, seit anderthalb Wochen. Heute nichts zu entscheiden; das Camper-Paar hat noch nicht geantwortet."), figures: { attempts_decided: 0, waiting_on_others: 1 } },
    answer_comments: { by: "community", summary: l("Four comments under the Portugal video answered; none waited over a day.", "Vier Kommentare unter dem Portugal-Video beantwortet; keiner wartete länger als einen Tag."), figures: { messages_answered: 4, waited_over_a_day: 0 } },
    watch_forums: { by: "community", summary: l("Read the forum: three new questions on routes and apps, two answered, one on the desk.", "Das Forum gelesen: drei neue Fragen zu Routen und Apps, zwei beantwortet, eine auf dem Schreibtisch."), figures: { questions_found: 3, answered: 2 } },
    answer_store_reviews: { by: "community", summary: l("Two new reviews: five stars answered, two stars from M. Keller on Google Play with an answer on the desk. The rating stands at 4.6.", "Zwei neue Bewertungen: fünf Sterne beantwortet, zwei Sterne von M. Keller bei Google Play mit einer Antwort auf dem Schreibtisch. Die Bewertung steht bei 4,6."), figures: { new_reviews: 2, answered: 1, low_ratings: 1 } },
    collect_feedback: { by: "community", summary: l("Two pieces of feedback this week: a shared link shows only a download page (passed on to Tobias), and offline maps for a whole tour (answered).", "Zwei Rückmeldungen diese Woche: Ein geteilter Link zeigt nur eine Download-Seite (an Tobias weitergegeben), und Offline-Karten für eine ganze Tour (beantwortet)."), figures: { feedback_items: 2, themes: 2 } },
    check_store_listing: { by: "visibility", summary: l("Checked both store pages: 29 % of visitors install. Proposed a first picture with the offline map on the pass.", "Beide Store-Seiten geprüft: 29 % der Besucher installieren. Als erstes Bild die Offline-Karte am Pass vorgeschlagen."), figures: { listings_checked: 2, changes_proposed: 1 } },
    check_in_customers: { by: "customers", summary: l("Twelve premium travellers whose year ends in December: messages with a tour for next season on the desk for Jana's yes.", "Zwölf Premium-Reisende, deren Jahr im Dezember endet: Nachrichten mit einer Tour für die nächste Saison liegen zur Freigabe bei Jana."), figures: { checked_in: 12, answered: 0, came_back: 0 } },
    welcome_new_users: { by: "customers", summary: l("900 new users welcomed this week; 279 have saved a tour with a pitch for every evening so far.", "900 neue Nutzer diese Woche begrüßt; 279 haben bisher eine Tour mit einem Platz für jeden Abend gespeichert."), figures: { new_users: 900, reached_first_success: 279 } },
    win_back_inactive: { by: "customers", summary: l("Found 310 premium travellers who have not opened the app since September, almost all with the van in winter quarters; asked again in February, when tours are planned.", "310 Premium-Reisende gefunden, die die App seit September nicht geöffnet haben, fast alle mit dem Wohnmobil im Winterlager; im Februar, wenn Touren geplant werden, wird nachgefragt."), figures: { inactive_found: 310, written_to: 0 } },
    plan_content_week: { by: "content", summary: l("Week planned: the first night in a rented van, the Alps article, a tour video from Portugal, two stories on sharing a tour.", "Woche geplant: die erste Nacht im Mietwohnmobil, der Alpen-Artikel, ein Tourvideo aus Portugal, zwei Storys zum Teilen einer Tour."), figures: { posts_planned: 5, channels: 3 } },
    write_search_article: { by: "visibility", summary: l("Updated the Norway article with the ferry times as a table; it stands 5th for \"Norwegen Wohnmobil Stellplätze\".", "Den Norwegen-Artikel um die Fährzeiten als Tabelle ergänzt; er steht auf Platz 5 für „Norwegen Wohnmobil Stellplätze“."), figures: { articles_written: 0, articles_updated: 1 } },
    research_keywords: { by: "visibility", summary: l("Checked our three search terms: 5th, 9th and 14th. Chosen next: \"ruhige Wohnmobil Route Süden\".", "Unsere drei Suchbegriffe geprüft: Platz 5, 9 und 14. Als Nächstes gewählt: „ruhige Wohnmobil Route Süden“."), figures: { keywords_checked: 3, keywords_chosen: 1 } },
    growth_report: { by: "numbers", summary: l("19 figures recorded; 900 new users this week, on the path. Twelve below target, most of them the year's goals: activation (31 % of 45), offline hint to trial (9 % of 14), trials that pay (41 % of 50), still on the road after four weeks (62 % of 70), tours shared (400 of 600), new users per shared tour (0.6 of 0.75), store page visits that install (29 % of 35), visits from search (6,400 of 9,000), and all four ways in. Of the week's 900 new users, 320 came on their first camper trip, 240 through a friend's tour, 180 who travel a lot and want something new, and 160 with a trip already booked.", "19 Zahlen festgehalten; 900 neue Nutzer diese Woche, auf dem Pfad. Zwölf unter dem Ziel, die meisten davon Jahresziele: Aktivierung (31 % von 45), Offline-Hinweis zur Testwoche (9 % von 14), zahlende Testwochen (41 % von 50), nach vier Wochen noch unterwegs (62 % von 70), geteilte Touren (400 von 600), neue Nutzer pro geteilter Tour (0,6 von 0,75), Store-Besuche, die installieren (29 % von 35), Besuche über Suche (6.400 von 9.000), und alle vier Wege hinein. Von den 900 neuen Nutzern der Woche kamen 320 auf ihrer ersten Wohnmobil-Reise, 240 über die Tour eines Freundes, 180 Vielreisende, die Abwechslung suchen, und 160 mit schon gebuchter Reise."), figures: { kpis_recorded: 19, off_target: 12 } },
    monthly_outlook: { by: "numbers", summary: l("Held the month against the plan's four goals for the year: new users on the path, activation, trials that pay and shared tours behind. Two proposals for December are in the outlook for Monday's call.", "Den Monat an den vier Jahreszielen des Plans gemessen: neue Nutzer auf dem Pfad, Aktivierung, zahlende Testwochen und geteilte Touren dahinter. Zwei Vorschläge für Dezember stehen im Ausblick für die Montagsrunde."), figures: { goals_checked: 4, proposals: 2 } },
    weekly_review: { by: "numbers", summary: l("Looked back at the week: forum answers within 10 hours, new users up to 900; the first saved tour is still the gap. Three proposals for next week are in the review.", "Auf die Woche geschaut: Antworten im Forum binnen 10 Stunden, neue Nutzer auf 900; die erste gespeicherte Tour bleibt die Lücke. Drei Vorschläge für die nächste Woche stehen im Rückblick."), figures: { kpis_off_target: 12, deviations_found: 0, proposals: 3 } },
    challenge_week: { by: "coach", summary: l("Asked three questions about the week; the next review answers them.", "Drei Fragen zur Woche gestellt; der nächste Rückblick beantwortet sie."), figures: { things_checked: 5, questions_filed: 3 } },
  },
  talk: {
    team: [
      { hoursAgo: 45, by: "community", text: l("Forum question of the week: where to sleep quietly before the Stelvio. Answered, with our tour.", "Forumsfrage der Woche: Wo man vor dem Stilfser Joch ruhig übernachtet. Beantwortet, mit unserer Tour.") },
      { hoursAgo: 33, by: "content", text: l("@visibility The Portugal article brings 40% of new installs from search. Could we do one for the Dolomites before spring?", "@visibility Der Portugal-Artikel bringt 40 % der neuen Installationen über die Suche. Schaffen wir einen für die Dolomiten vor dem Frühling?"), task: "visibility" },
      { hoursAgo: 31, by: "visibility", text: l("Yes, I'll start from what people actually ask; a first draft by Friday.", "Ja, ich fange bei dem an, was Leute wirklich fragen; ein erster Entwurf bis Freitag.") },
      { hoursAgo: 20, by: "cofounder", text: l("New users who save a tour in their first week: 38%, the target is 50. @numbers, is it lower for those who come from the forum?", "Neue Nutzer, die in der ersten Woche eine Tour speichern: 38 %, das Ziel sind 50. @numbers, ist es bei denen aus dem Forum niedriger?") },
      { hoursAgo: 18, by: "numbers", text: l("A bit: 31% from the forum. They arrive with a route already and don't see why to save one.", "Etwas: 31 % aus dem Forum. Sie kommen schon mit einer Route und sehen nicht, warum sie eine speichern sollten.") },
      { hoursAgo: 3, by: "customers", text: l("@founder A couple from Hamburg wrote a long thank-you: the offline map saved their night in Norway. May we quote them?", "@founder Ein Paar aus Hamburg hat einen langen Dank geschrieben: Die Offline-Karte hat ihre Nacht in Norwegen gerettet. Dürfen wir sie zitieren?") },
      { hoursAgo: 1, by: "founder", text: l("Yes, and ask them for a photo of the van.", "Ja, und frag sie nach einem Foto vom Bus.") },
    ],
    teamWall: {
      board: { hoursAgo: 0.25, by: "cofounder", agreed: [l("Customers' thank-yous may be quoted, with a photo of their van", "Dankesbriefe dürfen zitiert werden, mit einem Foto vom Wohnmobil")], open: [l("Forum newcomers save fewer tours: 31% against 38%", "Neue aus dem Forum speichern weniger Touren: 31 % gegen 38 %")], next: [l("Dolomites article draft by Friday", "Entwurf des Dolomiten-Artikels bis Freitag")] },
      lines: [2, 4, 7],
      stage: 1,
    },
    project: { project: 2, lines: [
      { hoursAgo: 50, by: "numbers", text: l("The prompt before a pass is live on Android: \"No signal ahead, save the map?\"", "Der Hinweis vor einem Pass ist auf Android live: „Gleich kein Netz, Karte speichern?“") },
      { hoursAgo: 26, by: "content", text: l("The same words on iOS; I'll try it on the Grimsel tour.", "Auf iOS dieselben Worte; ich probiere es auf der Grimsel-Tour.") },
      { hoursAgo: 4, by: "cofounder", text: l("@numbers 61% saved the map when asked. Let it run a week before we change anything.", "@numbers 61 % haben die Karte gespeichert, als sie gefragt wurden. Eine Woche laufen lassen, bevor wir etwas ändern.") },
    ], wall: {
      board: { hoursAgo: 0.4, by: "numbers", agreed: [l("The prompt before a pass runs on Android and iOS", "Der Hinweis vor dem Pass läuft auf Android und iOS")], open: [l("Whether 61% holds over a week", "Ob 61 % über eine Woche halten")], next: [l("Change nothing for a week, then compare", "Eine Woche nichts ändern, dann vergleichen")] },
      lines: [3],
    } },
    rooms: [
      {
        hoursAgo: 620, wall: {
          board: { hoursAgo: 2, by: "numbers", agreed: [l("Monday: one look at the figures on the wall, one idea per gap", "Montags: ein Blick auf die Zahlen an der Wand, eine Idee je Lücke"), l("An idea is tried for at least a week before it is judged", "Eine Idee läuft mindestens eine Woche, bevor sie bewertet wird")], open: [l("Offline hint to trial: 9 % against 14", "Offline-Hinweis zur Testwoche: 9 % gegen 14")], next: [l("Count saves from articles from next week", "Ab nächster Woche Speicherungen aus Artikeln zählen"), l("New first store picture with the offline map", "Neues erstes Store-Bild mit der Offline-Karte")] },
          lines: [2, 4],
          kpis: ["installs_per_week", "offline_to_trial", "trial_to_premium"],
          stage: 1,
        }, title: l("Growth", "Wachstum"), members: ["numbers", "content", "visibility", "cofounder"],
        lines: [
          { hoursAgo: 619, by: "cofounder", text: l("This group looks after growth for good: everything that brings new users and turns a trial into premium lands here. The figures on the wall are ours; every Monday we look at them together.", "Diese Gruppe kümmert sich dauerhaft ums Wachstum: Alles, was neue Nutzer bringt und aus einer Testwoche Premium macht, landet hier. Die Zahlen an der Wand gehören uns; jeden Montag schauen wir gemeinsam drauf.") },
          { hoursAgo: 190, by: "numbers", text: l("Monday's look: 900 new users, on the path. Offline hint to trial at 9 %, the target is 14. That is our gap this month.", "Montagsblick: 900 neue Nutzer, auf dem Pfad. Offline-Hinweis zur Testwoche bei 9 %, das Ziel sind 14. Das ist diesen Monat unsere Lücke.") },
          { hoursAgo: 150, by: "visibility", text: l("Idea for the gap: the store picture with the offline map on the pass. Visitors who see it install more often in the test.", "Idee für die Lücke: das Store-Bild mit der Offline-Karte am Pass. Wer es sieht, installiert im Test häufiger.") },
          { hoursAgo: 60, by: "content", text: l("Every new article now ends with \"save this tour\". @numbers can you count from next week how many save it from the article?", "Jeder neue Artikel endet jetzt mit „Diese Tour speichern“. @numbers kannst du ab nächster Woche zählen, wie viele sie aus dem Artikel speichern?") },
          { hoursAgo: 7, by: "numbers", text: l("Will do; it goes into Monday's look as its own line.", "Mach ich; das kommt als eigene Zeile in den Montagsblick.") },
        ],
      },
      {
        hoursAgo: 600, wall: {
          board: { hoursAgo: 1, by: "customers", agreed: [l("One list at a time, written to in series of 40", "Eine Liste nach der anderen, in Serien zu 40 angeschrieben"), l("Every answer within a day, by mail", "Jede Antwort binnen eines Tages, per Mail"), l("Bloggers may show the offline map", "Blogger dürfen die Offline-Karte zeigen")], open: [l("What we offer pitch owners on list 4", "Was wir den Stellplatzbetreibern auf Liste 4 anbieten")], next: [l("List 4: pitch owners in the Alps, 85 addresses", "Liste 4: Stellplatzbetreiber in den Alpen, 85 Adressen")] },
          lines: [4],
          document: { hoursAgo: 560, by: "customers", title: l("Template: first mail to bloggers", "Vorlage: erste Mail an Blogger"), text: l("Subject: A tour for your next trip report\n\nHello {name},\n\nwe read your post about {trip}. Our app plans camper tours with a pitch for every evening and works without signal.\n\nMay we give you 30 days of premium for your next trip? If you like it, you may show it, the offline map included.\n\nBest wishes\nJana", "Betreff: Eine Tour für deinen nächsten Reisebericht\n\nHallo {Name},\n\nwir haben deinen Beitrag über {Reise} gelesen. Unsere App plant Wohnmobil-Touren mit einem Platz für jeden Abend und läuft ohne Netz.\n\nDürfen wir dir für deine nächste Reise 30 Tage Premium schenken? Wenn sie dir gefällt, darfst du sie zeigen, die Offline-Karte eingeschlossen.\n\nViele Grüße\nJana") },
        }, title: l("Outreach", "Outreach"), members: ["customers", "community", "cofounder"], wakeAll: true,
        lines: [
          { hoursAgo: 599, by: "cofounder", text: l("Outreach works through lists: camping bloggers, pitch owners, van rentals. Written to in series, answered by mail, one list after the other. Every line here wakes both of you, so no answer waits.", "Outreach arbeitet Listen ab: Camping-Blogger, Stellplatzbetreiber, Wohnmobil-Vermieter. In Serien angeschrieben, per Mail beantwortet, eine Liste nach der anderen. Jede Zeile hier weckt euch beide, damit keine Antwort wartet.") },
          { hoursAgo: 240, by: "customers", text: l("List 3, camping bloggers: 40 of 120 written to with the template, 9 answers so far, 3 want to try premium for a trip report.", "Liste 3, Camping-Blogger: 40 von 120 mit der Vorlage angeschrieben, bisher 9 Antworten, 3 wollen Premium für einen Reisebericht testen.") },
          { hoursAgo: 120, by: "community", text: l("Two bloggers asked the same thing: may they show the offline map in a video. I answered yes and added it to the template as a line.", "Zwei Blogger haben dasselbe gefragt: ob sie die Offline-Karte im Video zeigen dürfen. Ich habe ja gesagt und es als Zeile in die Vorlage aufgenommen.") },
          { hoursAgo: 30, by: "customers", text: l("List 3 done: 120 written to, 31 answers, 11 premium codes out. Next is list 4, pitch owners in the Alps.", "Liste 3 fertig: 120 angeschrieben, 31 Antworten, 11 Premium-Codes raus. Als Nächstes Liste 4, Stellplatzbetreiber in den Alpen.") },
          { hoursAgo: 5, by: "cofounder", text: l("@founder List 4 goes to businesses, not people on the road. Shall we offer them a free entry on the map instead of codes?", "@founder Liste 4 geht an Betriebe, nicht an Reisende. Sollen wir ihnen statt Codes einen kostenlosen Eintrag auf der Karte anbieten?") },
        ],
      },
      {
        hoursAgo: 580, wall: {
          board: { hoursAgo: 6, by: "community", agreed: [l("Every question answered within a day, weekends included", "Jede Frage binnen eines Tages beantwortet, auch am Wochenende"), l("A question asked three times becomes a post", "Eine Frage, die dreimal kommt, wird zum Beitrag")], open: [l("Who answers on weekends", "Wer am Wochenende antwortet")], next: [l("Post: five passes, a quiet pitch before each", "Beitrag: fünf Pässe, vor jedem ein ruhiger Platz")] },
          lines: [2],
          kpis: ["community_response_hours", "tours_shared"],
        }, title: l("Community & forum", "Community & Forum"), members: ["community", "content", "cofounder"],
        lines: [
          { hoursAgo: 579, by: "cofounder", text: l("Here we keep the forum, the comments and the shared tours: questions answered within a day, and what people ask becomes content.", "Hier pflegen wir Forum, Kommentare und geteilte Touren: Fragen binnen eines Tages beantwortet, und was Leute fragen, wird zu Inhalten.") },
          { hoursAgo: 200, by: "community", text: l("Question of the week: quiet nights before the big passes. Third time this month.", "Frage der Woche: ruhige Nächte vor den großen Pässen. Zum dritten Mal diesen Monat.") },
          { hoursAgo: 180, by: "content", text: l("Then it becomes a post: five passes, one quiet pitch before each. Draft by Thursday.", "Dann wird es ein Beitrag: fünf Pässe, vor jedem ein ruhiger Platz. Entwurf bis Donnerstag.") },
          { hoursAgo: 40, by: "community", text: l("Forum answers this week within 10 hours on average; one waited over a day, over the weekend.", "Forumsantworten diese Woche im Schnitt binnen 10 Stunden; eine wartete übers Wochenende länger als einen Tag.") },
        ],
      },
      {
        hoursAgo: 75, wall: {
          board: { hoursAgo: 24, by: "customers", agreed: [l("One QR code per van on the dashboard, 30 days of premium", "Ein QR-Code pro Wohnmobil am Armaturenbrett, 30 Tage Premium"), l("A welcome for renters in the app", "Eine Begrüßung für Mieter in der App")], open: [l("The 40 codes are being made this week", "Die 40 Codes entstehen diese Woche")], next: [l("Send Nordvan the codes before their spring check", "Nordvan die Codes vor ihrem Frühjahrscheck schicken")] },
          lines: [2],
          kpis: ["trial_to_premium"],
        }, contact: { name: "Nordvan", email: "hallo@nordvan.example", relation: "partner" }, members: ["customers", "numbers", "cofounder"], guest: { name: "Mia Hansen", email: "mia@nordvan.example", app: "ChatGPT" },
        lines: [
          { hoursAgo: 74, by: "cofounder", text: l("Welcome, Mia. Here we plan the codes for your vans: every renter gets 30 days of premium with the van.", "Willkommen, Mia. Hier planen wir die Codes für eure Wohnmobile: Jeder Mieter bekommt 30 Tage Premium zum Wohnmobil dazu.") },
          { hoursAgo: 60, by: "guest", text: l("@cofounder We have 40 vans for spring. A QR code on the dashboard would suit us best; that is where renters look first.", "@cofounder Für das Frühjahr haben wir 40 Wohnmobile. Ein QR-Code am Armaturenbrett wäre uns am liebsten; da schauen die Mieter zuerst hin."), task: "numbers" },
          { hoursAgo: 57, by: "numbers", text: l("One code per van, then we see which vans bring subscribers after the 30 days. I'll make the 40 this week.", "Ein Code pro Wohnmobil, dann sehen wir, welche Wohnmobile nach den 30 Tagen Abonnenten bringen. Ich mache die 40 diese Woche.") },
          { hoursAgo: 27, by: "customers", text: l("And a short welcome in the app for renters: where the free pitches are and how the offline map works.", "Und eine kurze Begrüßung in der App für Mieter: wo die freien Stellplätze sind und wie die Offline-Karte geht.") },
          { hoursAgo: 25, by: "guest", text: l("Perfect. We hand over every van with a checklist; I'll add a line: scan the code before you leave.", "Perfekt. Wir übergeben jedes Wohnmobil mit einer Checkliste; ich ergänze eine Zeile: Code vor der Abfahrt scannen.") },
        ],
      },
    ],
  },
  task: l("Look at which new users of the last month saved no tour and why", "Sieh dir an, welche neuen Nutzer im letzten Monat keine Tour gespeichert haben und warum"),
  journeyTask: { stage: 1, text: l("More new users save their first tour\nActivated is at 31 %, the target says 45. Look at the new users of the last month who never saved a tour and propose what changes in the welcome.", "Mehr neue Nutzer speichern ihre erste Tour\nAktiviert stehen bei 31 %, das Ziel sagt 45. Sieh dir die neuen Nutzer des letzten Monats an, die nie eine Tour gespeichert haben, und schlag vor, was sich an der Begrüßung ändert.") },
  access: "ChatGPT",
};
