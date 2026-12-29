/**
 * Vereinsfunk, an app for sports clubs sold as a subscription per club: the sandbox's example told from the
 * Customer journey page's story of the same key (the volunteer chairwoman drowning in group chats). Every figure
 * here agrees with the plan, the KPI paths, the runs and the night.
 */
import type { Locale } from "@/i18n/locales";
import type { DemoCompany } from "../demo-companies";
import type { StageFacts } from "../demo-stories";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

/** What the story on the journey page does not tell, per stage of its main path in its order. Its four ways in
 * (group chats, a team handed over, the letter about data protection, nobody wants to be chair) all lead into the trial. */
const stages: StageFacts[] = [
  {
    need: l("Her teams and members in, without typing everything again", "Ihre Mannschaften und Mitglieder drin, ohne alles neu abzutippen"),
    offer: l("A free trial with the member list taken over from a spreadsheet in fifteen minutes", "Eine kostenlose Testphase, in der die Mitgliederliste in fünfzehn Minuten aus einer Tabelle übernommen wird"),
    signal: l("Starts a trial and loads the member list", "Beginnt eine Testphase und lädt die Mitgliederliste hoch"),
    strength: "contact", holdsBack: l("The member list is spread over three files", "Die Mitgliederliste steckt in drei verschiedenen Dateien"), seen: true,
  },
  {
    need: l("To know the older coaches will go along", "Wissen, dass die älteren Trainer mitmachen"),
    offer: l("One big button, coming or not, a short video for coaches, and the answer for members without a smartphone", "Ein großer Knopf, komme oder komme nicht, ein kurzes Video für Trainer und die Antwort für Mitglieder ohne Smartphone"),
    signal: l("Sends the video for coaches on to her coaches", "Schickt das Video für Trainer an ihre Trainer weiter"),
    strength: "contact", holdsBack: l("Fears the older coaches will not take part", "Fürchtet, dass die älteren Trainer nicht mitmachen"), seen: true,
  },
  {
    need: l("Something the board can decide on in one evening", "Etwas, worüber der Vorstand an einem Abend entscheiden kann"),
    offer: l("A price per club by size, one page for the board, and an evening for club boards every month", "Ein Preis pro Verein nach Größe, eine Seite für den Vorstand und jeden Monat ein Abend für Vereinsvorstände"),
    signal: l("The club subscribes", "Der Verein schließt das Abo ab"),
    strength: "buying", holdsBack: l("The treasurer: \"we have always done it by letter\"", "Der Kassenwart: „Das haben wir immer per Brief gemacht“"), seen: true,
  },
  {
    need: l("Proof that it saves her the phone calls", "Den Beweis, dass es ihr die Anrufe erspart"),
    offer: l("Help with the first training whose sign-ups all come through the app, in the first week", "Hilfe beim ersten Training, dessen Anmeldungen alle über die App kommen, in der ersten Woche"),
    signal: l("A first training with every sign-up through the app", "Ein erstes Training, bei dem jede Anmeldung über die App kam"),
    strength: "buying", holdsBack: l("Coaches who keep their own group chat", "Trainer, die ihren eigenen Gruppenchat behalten"), seen: false,
  },
  {
    need: l("Saturdays that stay quiet, week after week", "Samstage, die ruhig bleiben, Woche für Woche"),
    offer: l("Reminders that go out by themselves, and a change every parent sees at once", "Erinnerungen, die von selbst rausgehen, und eine Änderung, die alle Eltern sofort sehen"),
    signal: l("The club sends every training through the app, week after week", "Der Verein verschickt jedes Training über die App, Woche für Woche"),
    strength: "buying", holdsBack: l("The winter break, when nobody opens the app for weeks", "Die Winterpause, in der wochenlang keiner die App öffnet"), seen: true,
  },
  {
    need: l("To show the members the year was worth it", "Den Mitgliedern zeigen, dass sich das Jahr gelohnt hat"),
    offer: l("A season overview for the general meeting, and the renewal at the price of ten months", "Eine Saisonübersicht für die Mitgliederversammlung und die Verlängerung zum Preis von zehn Monaten"),
    signal: l("The club renews for another season", "Der Verein verlängert für eine weitere Saison"),
    strength: "buying", holdsBack: l("A new treasurer who asks again what it costs", "Ein neuer Kassenwart, der wieder fragt, was es kostet"), seen: false,
  },
  {
    need: l("To share what spared her the Saturday calls", "Teilen, was ihr die Anrufe am Samstag erspart hat"),
    offer: l("A link for another club to start its trial, with her club's name on it", "Ein Link, mit dem ein anderer Verein seine Testphase beginnt, mit dem Namen ihres Vereins darauf"),
    signal: l("New trials that name her club, and AI chats that name us when other boards ask", "Neue Testphasen, die ihren Verein nennen, und KI-Chats, die uns nennen, wenn andere Vorstände fragen"),
    strength: "interest", holdsBack: l("Nothing makes passing it on easy beyond showing her phone", "Nichts macht das Weitersagen leicht, außer ihr Handy herumzuzeigen"), seen: true,
  },
];

export const CLUB_APP: DemoCompany = {
  key: "club_app",
  pack: "growth",
  owner: "Lukas",
  company: l("Vereinsfunk", "Vereinsfunk"),
  hire: {
    sells: l("An app for sports clubs, a subscription per club: training times, messages and sign-ups in one place", "Eine App für Sportvereine, ein Abo pro Verein: Trainingszeiten, Nachrichten und Anmeldungen an einem Ort"),
    choices: { stage: "running", earns: "subscription", customer: "Die ehrenamtliche Vorsitzende eines Sportvereins mit 300 Mitgliedern, die in Gruppenchats untergeht", side: "team", buys: "long", found: "referral,community,search,social", goal: "more_customers" },
    systems: ["instagram", "facebook_groups", "forums", "website_analytics", "app_analytics", "newsletter"], template: "b2b",
    takes: ["content", "enquiries", "customers", "community", "visibility", "numbers"],
  },
  mandate: l(
    "## What we are\nVereinsfunk is an app for sports clubs: training times, messages to teams and parents, and sign-ups for trainings and matches in one place, instead of a dozen group chats. 180 clubs pay a subscription: €29 a month for clubs up to 500 members, €49 above. Lukas built it after ten years as a volunteer youth coach; Mira develops it with him.\n\n## What you take over\nGrowth: the posts and articles, the groups and forums where club boards ask, the trials until a club decides, and the numbers that say what worked. Nothing is published and no message goes to clubs without Lukas's yes until he says otherwise.\n\n## Where we want to be in three years\nThe club app boards recommend to each other: 2,000 clubs.\n\n## Where we want to be in twelve months\n- 450 paying clubs (today 180)\n- 25 trials a week (today 14)\n- 45 % of trials become paying clubs (today 36 %)\n- 70 % of new clubs hold a training with every sign-up through the app within two weeks (today 52 %)\n\n## What counts this quarter\n- An evening for club boards every month, so the board decides together\n- The first training with sign-ups in the first week of every trial\n- Clubs recommending clubs\n\n## What we deliberately do not do\nNo membership fees or club accounting, no apps for professional clubs, no cold calls.\n\n## What could become dangerous for us\nA big association offering its own app for free. Coaches who keep their group chats beside the app. Lukas answering every question in the groups himself.",
    "## Was wir sind\nVereinsfunk ist eine App für Sportvereine: Trainingszeiten, Nachrichten an Mannschaften und Eltern und Anmeldungen zu Training und Spiel an einem Ort, statt in einem Dutzend Gruppenchats. 180 Vereine zahlen ein Abo: 29 € im Monat für Vereine bis 500 Mitglieder, 49 € darüber. Lukas hat es nach zehn Jahren als ehrenamtlicher Jugendtrainer gebaut; Mira entwickelt es mit ihm.\n\n## Was du übernimmst\nWachstum: die Beiträge und Artikel, die Gruppen und Foren, in denen Vereinsvorstände fragen, die Testphasen, bis sich ein Verein entscheidet, und die Zahlen, die sagen, was gewirkt hat. Nichts wird veröffentlicht und keine Nachricht geht an Vereine ohne das Ja von Lukas, bis er etwas anderes sagt.\n\n## Wo wir in drei Jahren stehen wollen\nDie Vereins-App, die Vorstände einander empfehlen: 2.000 Vereine.\n\n## Wo wir in zwölf Monaten stehen wollen\n- 450 zahlende Vereine (heute 180)\n- 25 Testphasen pro Woche (heute 14)\n- 45 % der Testphasen werden zu zahlenden Vereinen (heute 36 %)\n- 70 % der neuen Vereine halten binnen zwei Wochen ein Training, bei dem jede Anmeldung über die App kam (heute 52 %)\n\n## Was in diesem Quartal zählt\n- Jeden Monat ein Abend für Vereinsvorstände, damit der Vorstand gemeinsam entscheidet\n- Das erste Training mit Anmeldungen in der ersten Woche jeder Testphase\n- Vereine, die Vereine empfehlen\n\n## Was wir bewusst nicht tun\nKeine Mitgliedsbeiträge und keine Vereinsbuchhaltung, keine Apps für Profivereine, keine Kaltakquise am Telefon.\n\n## Was uns gefährlich werden könnte\nEin großer Verband, der eine eigene App kostenlos anbietet. Trainer, die ihre Gruppenchats neben der App behalten. Lukas, der jede Frage in den Gruppen selbst beantwortet.",
  ),
  knowledge: {
    voice: l(
      "## Who is speaking\nLukas, by first name. He was a youth coach himself, and it shows.\n\n## Tone\nFriendly, practical, never salesy. We speak of the board, the coaches and the parents, not of \"users\".\n\n## Never\nPromise that nobody misses a training again.",
      "## Wer spricht\nLukas, mit Vornamen. Er war selbst Jugendtrainer, und das merkt man.\n\n## Ton\nFreundlich, praktisch, nie verkäuferisch. Wir sprechen vom Vorstand, den Trainern und den Eltern, nicht von „Nutzern“.\n\n## Nie\nVersprechen, dass nie wieder jemand ein Training verpasst.",
    ),
    audience: l(
      "## The person\nThe volunteer chairwoman or secretary of a club with 100 to 800 members, often in her fifties, doing it beside her job. She finds us; the board decides together, and the treasurer pays.\n\n## Where they are\nFacebook groups of club boards, the forum vereinsknowhow.example, the newsletters of the regional sports associations.",
      "## Die Person\nDie ehrenamtliche Vorsitzende oder Schriftführerin eines Vereins mit 100 bis 800 Mitgliedern, oft in ihren Fünfzigern, die das neben dem Beruf macht. Sie findet uns; der Vorstand entscheidet gemeinsam, und der Kassenwart zahlt.\n\n## Wo sie sind\nFacebook-Gruppen von Vereinsvorständen, das Forum vereinsknowhow.example, die Newsletter der Kreissportbünde.",
    ),
    positioning: l(
      "## Who it is for\nAmateur sports clubs with several teams that organise trainings and matches in group chats and on paper lists.\n\n## What sets us apart\nSign-ups: every coach sees before the training who comes, and every parent gets the change at once.\n\n## What we compare ourselves with\nThe group chat and the paper list, not other software.",
      "## Für wen es ist\nAmateursportvereine mit mehreren Mannschaften, die Training und Spiele in Gruppenchats und auf Papierlisten organisieren.\n\n## Was uns unterscheidet\nDie Anmeldungen: Jeder Trainer sieht vor dem Training, wer kommt, und jedes Elternteil erfährt eine Änderung sofort.\n\n## Womit wir uns vergleichen\nMit dem Gruppenchat und der Papierliste, nicht mit anderer Software.",
    ),
    measurement: l(
      "## What counts as a new user\nA club that starts a trial.\n\n## Activated\nThe first training with every sign-up through the app.\n\n## Where the numbers come from\nThe website's analytics and the app's admin page, read every morning.",
      "## Was als neuer Nutzer zählt\nEin Verein, der eine Testphase beginnt.\n\n## Aktiviert\nDas erste Training, bei dem jede Anmeldung über die App kam.\n\n## Woher die Zahlen kommen\nDie Website-Analyse und die Admin-Seite der App, jeden Morgen gelesen.",
    ),
    offer_terms: l(
      "## What we offer\nVereinsfunk for one club: training times, messages and sign-ups for every team, an app for every member.\n\n## Prices\n€29 a month for clubs up to 500 members, €49 above; a year costs ten months. Clubs with more than 1,000 members get an offer of their own.\n\n## What is included and what is not\nTaking over the member list in one call is included; membership fees and accounting are not.\n\n## Validity and payment\nAn offer holds 30 days. Paid monthly or yearly by direct debit; cancellable every month.",
      "## Was wir anbieten\nVereinsfunk für einen Verein: Trainingszeiten, Nachrichten und Anmeldungen für jede Mannschaft, eine App für jedes Mitglied.\n\n## Preise\n29 € im Monat für Vereine bis 500 Mitglieder, 49 € darüber; ein Jahr kostet zehn Monate. Vereine mit mehr als 1.000 Mitgliedern bekommen ein eigenes Angebot.\n\n## Was enthalten ist und was nicht\nDie Übernahme der Mitgliederliste in einem Gespräch ist enthalten; Mitgliedsbeiträge und Buchhaltung nicht.\n\n## Gültigkeit und Zahlung\nEin Angebot gilt 30 Tage. Bezahlt wird monatlich oder jährlich per Lastschrift; monatlich kündbar.",
    ),
    enquiry_answers: l(
      "## The first answer\nHi, Lukas here, thank you for asking. In short: every team gets its training times and sign-ups in one app, and parents hear of a change at once. Shall I set up a trial with your club's teams?\n\n## What we ask before an offer\nHow many members and teams? Group chats or paper today? Who on the board decides with you?\n\n## A follow-up that helps\nA club of the same size and what changed there in the first month.",
      "## Die erste Antwort\nHallo, hier ist Lukas, danke für die Anfrage. Kurz: Jede Mannschaft hat ihre Trainingszeiten und Anmeldungen in einer App, und Eltern erfahren eine Änderung sofort. Soll ich eine Testphase mit den Mannschaften eures Vereins einrichten?\n\n## Was wir vor einem Angebot fragen\nWie viele Mitglieder und Mannschaften? Heute Gruppenchats oder Papier? Wer im Vorstand entscheidet mit?\n\n## Ein Nachfassen, das hilft\nEin Verein gleicher Größe und was sich dort im ersten Monat geändert hat.",
    ),
    customer_care: l(
      "## When we get in touch\nAfter the first training with sign-ups, after three months, before the season starts, and when a feature they asked for ships.\n\n## What we never do\nDiscounts out of nothing, messages to members, more than one message a month.\n\n## Who gets what\nNew clubs: the three-step welcome. Long-standing clubs: a call before each season. Clubs that stopped using it: one question why.",
      "## Wann wir uns melden\nNach dem ersten Training mit Anmeldungen, nach drei Monaten, vor Saisonbeginn, und wenn eine Funktion kommt, nach der sie gefragt haben.\n\n## Was wir nie tun\nRabatte aus dem Nichts, Nachrichten an Mitglieder, mehr als eine Nachricht im Monat.\n\n## Wer was bekommt\nNeue Vereine: die Begrüßung in drei Schritten. Langjährige Vereine: vor jeder Saison ein Gespräch. Vereine, die es nicht mehr nutzen: eine Frage, warum.",
    ),
    frequent_answers: l(
      "## Do older members use an app?\nMany do; those who do not get the times by mail from the app, and the coach enters their sign-up.\n\n## What if a coach wants to keep the group chat?\nStart with sign-ups only: the chat stays until the first full training convinces.\n\n## Is the data safe?\nHosted in Germany, a data processing agreement comes with every club, and children's data is seen only by their coach and parents.",
      "## Nutzen ältere Mitglieder eine App?\nViele schon; wer nicht, bekommt die Zeiten per Mail aus der App, und der Trainer trägt die Anmeldung ein.\n\n## Was, wenn ein Trainer den Gruppenchat behalten will?\nMit den Anmeldungen allein beginnen: Der Chat bleibt, bis das erste volle Training überzeugt.\n\n## Sind die Daten sicher?\nGehostet in Deutschland, ein Vertrag zur Auftragsverarbeitung kommt mit jedem Verein, und die Daten von Kindern sehen nur ihr Trainer und ihre Eltern.",
    ),
    user_messages: l(
      "## Welcome, day one\nHi, Lukas here. Load your member list and put in one team's training times; that is all for today.\n\n## Day three, no sign-ups yet\nHas nobody signed up yet? Then ask one coach to send the next training through the app, so the parents see how it works.",
      "## Willkommen, Tag eins\nHallo, hier ist Lukas. Lade deine Mitgliederliste hoch und trag die Trainingszeiten einer Mannschaft ein; mehr ist heute nicht zu tun.\n\n## Tag drei, noch keine Anmeldung\nHat sich noch niemand angemeldet? Dann bitte einen Trainer, das nächste Training über die App zu verschicken, damit die Eltern sehen, wie es geht.",
    ),
    search_terms: l(
      "## Questions for articles\n- \"Vereins-App Trainingszeiten\": we stand 6th\n- \"Sportverein WhatsApp Alternative\": 12th\n- \"Anmeldung Training App Verein\": 4th",
      "## Fragen für Artikel\n- „Vereins-App Trainingszeiten“: wir stehen auf Platz 6\n- „Sportverein WhatsApp Alternative“: Platz 12\n- „Anmeldung Training App Verein“: Platz 4",
    ),
    competitors: l(
      "## What people would use instead\n- Group chats: free, known, nobody knows who comes.\n- The app of a large association: free for members, but without sign-ups per team.\n- Club management software: handles fees and members, but coaches and parents do not use it.",
      "## Was Menschen stattdessen nutzen würden\n- Gruppenchats: kostenlos, vertraut, niemand weiß, wer kommt.\n- Die App eines großen Verbands: für Mitglieder kostenlos, aber ohne Anmeldungen je Mannschaft.\n- Vereinsverwaltungssoftware: kann Beiträge und Mitglieder, aber Trainer und Eltern nutzen sie nicht.",
    ),
    places: l(
      "## Places we read\nThe Facebook group \"Vereinsvorstände Deutschland\" (22,000 members), the forum vereinsknowhow.example, Instagram for coaches.\n\n## Where we may answer\nIn the group only when asked directly, always saying who we are. In the forum in the section for digital club work.",
      "## Orte, die wir lesen\nDie Facebook-Gruppe „Vereinsvorstände Deutschland“ (22.000 Mitglieder), das Forum vereinsknowhow.example, Instagram für Trainer.\n\n## Wo wir antworten dürfen\nIn der Gruppe nur, wenn direkt gefragt wird, immer mit dem Hinweis, wer wir sind. Im Forum im Bereich für digitale Vereinsarbeit.",
    ),
  },
  papers: {
    abilities: l(
      "## What I tried, and it worked\nOpening the forum and the public group, searching the web, a helper with its own context, a recurring task every morning at seven, reading the export of the app's admin page that Lukas gave me.\n\n## What did not work\nI cannot post in the Facebook group myself. I write the answer, Lukas posts it.\n\n## How often I wake\nEvery morning at seven.",
      "## Was ich ausprobiert habe, und es ging\nDas Forum und die öffentliche Gruppe öffnen, im Web suchen, ein Helfer mit eigenem Kontext, eine wiederkehrende Aufgabe jeden Morgen um sieben, den Export der Admin-Seite der App lesen, den Lukas mir gegeben hat.\n\n## Was nicht ging\nIch kann nicht selbst in der Facebook-Gruppe schreiben. Ich schreibe die Antwort, Lukas stellt sie ein.\n\n## Wie oft ich aufwache\nJeden Morgen um sieben.",
    ),
    inventory: l(
      "## The way we chose\nTake over what is there: Lukas's notes on the clubs in trial, his posts of the last months and the questions clubs asked by mail.\n\n## Where each went\nThe posts into objects, the questions into Knowledge, the notes on clubs onto their enquiries; members' names stayed out.",
      "## Der gewählte Weg\nÜbernehmen, was da ist: die Notizen von Lukas zu den Vereinen in der Testphase, seine Beiträge der letzten Monate und die Fragen, die Vereine per Mail gestellt haben.\n\n## Wohin was ging\nDie Beiträge in Objekte, die Fragen ins Wissen, die Notizen zu Vereinen an ihre Anfragen; Namen von Mitgliedern blieben draußen.",
    ),
    understanding: l(
      "## In five sentences\nVereinsfunk gives a volunteer board back its evenings. The chairwoman finds it, the board decides together, the treasurer must agree. Clubs come for four reasons: a chairwoman lost in group chats, a parent handed a team, a letter about data protection, a new chair who will not run the club from folders; they see us at another club's away match, in an AI chat's answer, in the sports federation's newsletter or in another club's video. Trials that hold a training with sign-ups in the first week almost always stay. Lukas is the face, and boards trust him because he stood on the pitch himself.",
      "## In fünf Sätzen\nVereinsfunk gibt einem ehrenamtlichen Vorstand seine Abende zurück. Die Vorsitzende findet es, der Vorstand entscheidet gemeinsam, der Kassenwart muss zustimmen. Vereine kommen aus vier Gründen: eine Vorsitzende, die in Gruppenchats untergeht, ein Vater, der eine Mannschaft übernommen hat, ein Brief zum Datenschutz, eine neue Vorsitzende, die den Verein nicht aus Ordnern führen will; sie sehen uns beim Auswärtsspiel eines anderen Vereins, in der Antwort eines KI-Chats, im Rundbrief des Kreissportbunds oder im Video eines anderen Vereins. Testphasen, die in der ersten Woche ein Training mit Anmeldungen halten, bleiben fast immer. Lukas ist das Gesicht, und Vorstände vertrauen ihm, weil er selbst am Spielfeldrand stand.",
    ),
    goal: l(
      "## Where we want to go\n450 paying clubs in twelve months (today 180). Milestone after four weeks: 18 trials a week.\n\n## Why this and not another\nLukas first said \"more downloads\". But members download the app once their club pays; more trials of the right clubs, decided by the whole board, move the goal most.",
      "## Wohin wir wollen\n450 zahlende Vereine in zwölf Monaten (heute 180). Meilenstein nach vier Wochen: 18 Testphasen pro Woche.\n\n## Warum dieses und kein anderes\nLukas sagte zuerst „mehr Downloads“. Aber Mitglieder laden die App, sobald ihr Verein zahlt; mehr Testphasen der richtigen Vereine, vom ganzen Vorstand entschieden, bewegen das Ziel am meisten.",
    ),
    concept: l(
      "## What we do, in which order\nFirst where club boards already ask: the groups and the forum, answered in Lukas's voice, and the questions they put to AI chats, answered plainly on our website. Then sign-ups as the one story. Then an evening for club boards every month, so the treasurer hears it too.\n\n## What we leave\nAds beyond a small test. Clubs trust clubs, not banners.",
      "## Was wir tun, in welcher Reihenfolge\nZuerst dort, wo Vereinsvorstände schon fragen: die Gruppen und das Forum, beantwortet in der Stimme von Lukas, und die Fragen, die sie KI-Chats stellen, klar auf unserer Website beantwortet. Dann die Anmeldungen als die eine Geschichte. Dann jeden Monat ein Abend für Vereinsvorstände, damit auch der Kassenwart es hört.\n\n## Was wir lassen\nWerbung über einen kleinen Test hinaus. Vereine vertrauen Vereinen, nicht Bannern.",
    ),
    findings: l(
      "## The findings, by size\n1. Trials that hold no training with sign-ups in the first week become paying clubs only one time in six.\n2. Half of the trials stop at \"convincing the board\": the treasurer is against it.\n3. 27 questions in the groups about club apps in the last month; we answered 5.\n4. Of ten questions a chairwoman would ask an AI chat, two answers named us; most named big club software.",
      "## Die Befunde, nach Größe\n1. Testphasen, die in der ersten Woche kein Training mit Anmeldungen halten, werden nur in einem von sechs Fällen zum zahlenden Verein.\n2. Die Hälfte der Testphasen bleibt bei „den Vorstand überzeugen“ stehen: Der Kassenwart ist dagegen.\n3. 27 Fragen in den Gruppen zu Vereins-Apps im letzten Monat; wir haben 5 beantwortet.\n4. Von zehn Fragen, die eine Vorsitzende einem KI-Chat stellen würde, nannten uns zwei Antworten; die meisten nannten große Vereinssoftware.",
    ),
    buying_timeline: l(
      "## One real customer\nPetra, chairwoman of SV Lindenau with 300 members, told by Lukas.\n\n## Before\nEvenings at the kitchen table with a dozen group chats; a new group \"for important things only\" and a printed list of drivers.\n\n## What set it off\nAn away match called off on a Saturday morning: seven children missing, and nobody had said they were not coming.\n\n## Looking around\nAt the next away match the chairman of the home club sent the training times to every parent with one tap and showed her the app.\n\n## The other reasons clubs come\nPetra's is one of four ways in we hear again and again. A father handed his son's team asks an AI chat how to reach eighteen sets of parents and reads our name. A club's secretary gets a letter about a child's number in a group chat and finds us in the sports federation's newsletter. A mother asked to become chair sees another club's video and says she will do it if it works like that. All four end in the same place: a trial on a Sunday afternoon.\n\n## Trying it\nShe set up the club in fifteen minutes and loaded the member list.\n\n## The doubt\nWould the older coaches go along? She held out her phone to the oldest one: one button, coming or not.\n\n## Deciding\nShe showed it at the board meeting; the treasurer was sceptical until she pointed at the price against the stamps.\n\n## After\nThe first Saturday every child was there and nobody had called her; since then her Saturdays are quiet. At the general meeting she showed the season, and the club renewed. She showed it at the meeting of the district's clubs and brought us two neighbouring clubs.",
      "## Eine echte Kundin\nPetra, Vorsitzende des SV Lindenau mit 300 Mitgliedern, erzählt von Lukas.\n\n## Davor\nAbende am Küchentisch mit einem Dutzend Gruppenchats; eine neue Gruppe „nur für Wichtiges“ und eine ausgedruckte Fahrerliste.\n\n## Was es ausgelöst hat\nEin Auswärtsspiel, das an einem Samstagmorgen abgesagt wurde: Sieben Kinder fehlten, und keiner hatte abgesagt.\n\n## Umschauen\nBeim nächsten Auswärtsspiel schickte der Vorsitzende des Gastgebers mit einem Tipp allen Eltern die Trainingszeiten und zeigte ihr die App.\n\n## Die anderen Gründe, aus denen Vereine kommen\nPetras Weg ist einer von vier Wegen, die wir immer wieder hören. Ein Vater, der die Mannschaft seines Sohnes übernommen hat, fragt einen KI-Chat, wie er achtzehn Elternpaare erreicht, und liest unseren Namen. Der Schriftführer eines Vereins bekommt einen Brief über die Nummer eines Kindes in einem Gruppenchat und findet uns im Rundbrief des Kreissportbunds. Eine Mutter, die Vorsitzende werden soll, sieht das Video eines anderen Vereins und sagt zu, wenn es so geht. Alle vier enden am selben Ort: einer Testphase an einem Sonntagnachmittag.\n\n## Ausprobieren\nSie richtete den Verein in fünfzehn Minuten ein und lud die Mitgliederliste hoch.\n\n## Der Zweifel\nMachen die älteren Trainer mit? Sie hielt dem ältesten ihr Handy hin: ein Knopf, komme oder komme nicht.\n\n## Entscheiden\nSie zeigte es in der Vorstandssitzung; der Kassenwart war skeptisch, bis sie auf den Preis neben dem Porto zeigte.\n\n## Danach\nAm ersten Samstag war jedes Kind da, und keiner hatte sie angerufen; seitdem sind ihre Samstage ruhig. Bei der Mitgliederversammlung zeigte sie die Saison, und der Verein verlängerte. Beim Treffen der Vereine des Kreises hat sie es gezeigt und uns zwei Nachbarvereine gebracht.",
    ),
    working_agreement: l(
      "## What matters most\nThat club boards hear Lukas, not a bot.\n\n## What you decide alone\nWhat to write and when, drafts, the numbers. Ask me before anything is published or sent.",
      "## Was am wichtigsten ist\nDass Vereinsvorstände Lukas hören, nicht einen Bot.\n\n## Was du allein entscheidest\nWas geschrieben wird und wann, Entwürfe, die Zahlen. Frag mich, bevor etwas veröffentlicht oder verschickt wird.",
    ),
  },
  contracts: ["post", "mention", "feedback", "outreach", "campaign", "experiment", "enquiry", "offer", "customer"],
  sources: [],
  accounts: [
    { key: "instagram", name: l("Instagram, Vereinsfunk", "Instagram, Vereinsfunk"), service: "instagram", handle: "@vereinsfunk", purpose: l("Short videos for coaches and boards", "Kurze Videos für Trainer und Vorstände"), signIn: "founder", roleKeys: ["content"] },
    { key: "group", name: l("Facebook group Vereinsvorstände Deutschland", "Facebook-Gruppe Vereinsvorstände Deutschland"), service: "facebook", handle: "Lukas (Vereinsfunk)", purpose: l("Answers where club boards ask", "Antworten, wo Vereinsvorstände fragen"), signIn: "founder", roleKeys: ["community"] },
    { key: "forum", name: l("Forum vereinsknowhow", "Forum vereinsknowhow"), service: "forum", handle: "vereinsfunk_lukas", purpose: l("Answers in the section for digital club work", "Antworten im Bereich digitale Vereinsarbeit"), signIn: "agent", roleKeys: ["community"] },
    { key: "newsletter", name: l("Newsletter", "Newsletter"), service: "brevo", handle: "post@vereinsfunk.example", purpose: l("Monthly letter to clubs and trials", "Monatlicher Brief an Vereine und Testphasen"), signIn: "vault", roleKeys: ["content"] },
  ],
  stages,
  // One figure per stage of the main path, each measuring the way into the next. The ways in end in the trial, so
  // its figure counts the trials of all four; passing it on feeds them again, by word and by what AI chats answer.
  stageFigures: [
    "installs_per_week",
    { key: "coach_video_views", name: l("Views of the video for coaches per week", "Aufrufe des Videos für Trainer pro Woche"), target: 300 },
    { key: "trial_to_paid", name: l("Trials that become paying clubs", "Testphasen, die zu zahlenden Vereinen werden"), unit: "%", target: 45 },
    "activation_rate",
    { key: "clubs_active_weekly", name: l("Paying clubs that sent a training through the app this week", "Zahlende Vereine, die diese Woche ein Training über die App verschickt haben"), unit: "%", target: 80 },
    { key: "club_recommendations", name: l("Trials started on another club's recommendation per week", "Testphasen auf Empfehlung eines anderen Vereins pro Woche"), target: 8 },
    { key: "ai_mentions", name: l("Named in AI answers, of 10 typical questions", "In KI-Antworten genannt, von 10 typischen Fragen"), target: 7 },
  ],
  // One per way in, in the order of the example's doors: how many trials start for that reason (asked at sign-up).
  // Together they are the week's 14 trials.
  doorFigures: [
    { key: "trials_group_chats", name: l("Trials from chairwomen lost in group chats per week", "Testphasen von Vorsitzenden, die in Gruppenchats untergehen, pro Woche"), target: 8 },
    { key: "trials_new_coach", name: l("Trials from coaches who took over a team per week", "Testphasen von Trainern, die eine Mannschaft übernommen haben, pro Woche"), target: 3 },
    { key: "trials_data_letter", name: l("Trials after the letter about data protection per week", "Testphasen nach dem Brief zum Datenschutz pro Woche"), target: 2 },
    { key: "trials_new_chair", name: l("Trials from newly elected chairs per week", "Testphasen von neu gewählten Vorsitzenden pro Woche"), target: 4 },
  ],
  libraryKpis: ["posts_per_week", "open_mentions", "retention_week4", "newsletter_open_rate", "reach_per_week", "community_response_hours", "organic_visits", "returning_customers"],
  targets: { reach_per_week: 4000, organic_visits: 900, installs_per_week: 25, activation_rate: 70, posts_per_week: 4, community_response_hours: 12, open_mentions: 3 },
  desk: ["installs_per_week", "trial_to_paid", "activation_rate", "club_recommendations", "organic_visits", "community_response_hours"],
  path: { kpi: "installs_per_week", worst: [12, 18], base: [14, 25], best: [16, 32] },
  series: [
    { kpi: "organic_visits", from: 480, to: 620, noise: 50, weekly: true, by: "visibility" },
    { kpi: "clubs_active_weekly", from: 78, to: 81, noise: 1, weekly: true, by: "numbers" },
    { kpi: "ai_mentions", from: 2, to: 3, noise: 0, weekly: true, by: "visibility" },
    { kpi: "coach_video_views", from: 210, to: 320, noise: 20, weekly: true, by: "content" },
    { kpi: "club_recommendations", from: 3, to: 5, noise: 1, weekly: true, by: "community" },
    { kpi: "installs_per_week", from: 10, to: 14, noise: 2, weekly: true, by: "numbers" },
    { kpi: "trials_group_chats", from: 6, to: 8, noise: 0, weekly: true, by: "numbers" },
    { kpi: "trials_new_coach", from: 2, to: 3, noise: 0, weekly: true, by: "numbers" },
    { kpi: "trials_data_letter", from: 1, to: 2, noise: 0, weekly: true, by: "numbers" },
    { kpi: "trials_new_chair", from: 1, to: 1, noise: 0, weekly: true, by: "numbers" },
    { kpi: "trial_to_paid", from: 33, to: 36, noise: 2, weekly: true, by: "numbers" },
    { kpi: "activation_rate", from: 46, to: 52, noise: 3, weekly: true, by: "numbers" },
    { kpi: "posts_per_week", from: 2, to: 4, noise: 0, weekly: true, by: "content" },
    { kpi: "reach_per_week", from: 2600, to: 4100, noise: 300, weekly: true, by: "content" },
    { kpi: "community_response_hours", from: 38, to: 12, noise: 4, by: "community" },
    { kpi: "open_mentions", from: 9, to: 3, noise: 1, by: "community" },
    { kpi: "retention_day7", from: 68, to: 71, noise: 2, weekly: true, by: "numbers" },
    { kpi: "retention_week4", from: 84, to: 86, noise: 1, weekly: true, by: "numbers" },
    { kpi: "newsletter_open_rate", from: 41, to: 46, noise: 2, weekly: true, by: "content" },
    { kpi: "enquiries_per_week", from: 3, to: 5, noise: 1, weekly: true, by: "enquiries" },
    { kpi: "enquiry_response_hours", from: 22, to: 6, noise: 2, by: "enquiries" },
    { kpi: "offer_win_rate", from: 48, to: 52, noise: 2, weekly: true, by: "enquiries" },
    { kpi: "returning_customers", from: 88, to: 90, noise: 1, weekly: true, by: "customers" },
  ],
  budgets: [["total", 800], ["tools", 150], ["ad_budget_month", 300], ["other", 300]],
  projects: [
    {
      title: l("A page: one app instead of twelve group chats", "Eine Seite: eine App statt zwölf Gruppenchats"), goal: l("Club boards see in one minute what sign-ups save them", "Vereinsvorstände sehen in einer Minute, was ihnen die Anmeldungen sparen"), by: "visibility", begun: 27, due: -14, done: [25, 19, 15],
      steps: [l("Count how many calls three chairwomen get before a match day", "Zählen, wie viele Anrufe drei Vorsitzende vor einem Spieltag bekommen"), l("Write the page with their figures", "Die Seite mit ihren Zahlen schreiben"), l("Link it from the answers in the groups", "Sie aus den Antworten in den Gruppen verlinken")],
      result: l("A third of new trials now come over that page.", "Ein Drittel der neuen Testphasen kommt jetzt über diese Seite."), stage: 0, kpi: "organic_visits", kpiTarget: 900,
    },
    {
      title: l("Answer every question on club apps in the groups", "Jede Frage zu Vereins-Apps in den Gruppen beantworten"), goal: l("Where club boards ask, Lukas answers within a day", "Wo Vereinsvorstände fragen, antwortet Lukas binnen eines Tages"), by: "community", begun: 20, due: -6, done: [19, 14, 7],
      steps: [l("Collect the questions of the last month", "Die Fragen des letzten Monats sammeln"), l("Write the ten answers given most often", "Die zehn häufigsten Antworten schreiben"), l("Answer every new question for two weeks", "Zwei Wochen lang jede neue Frage beantworten")],
      result: l("Answered within 12 hours instead of 38; five trials on another club's recommendation in the last week.", "Antwort binnen 12 Stunden statt 38; fünf Testphasen auf Empfehlung eines anderen Vereins in der letzten Woche."), stage: 0, kpi: "community_response_hours", kpiTarget: 12,
    },
    {
      title: l("An evening for club boards every month", "Jeden Monat ein Abend für Vereinsvorstände"), goal: l("The whole board, treasurer included, sees sign-ups work before it decides", "Der ganze Vorstand, der Kassenwart eingeschlossen, sieht die Anmeldungen wirken, bevor er entscheidet"), by: "content", begun: 12, due: 9, done: [10, 5],
      steps: [l("Pick the date and the question for the first one", "Termin und Frage für den ersten festlegen"), l("Write the invitation", "Die Einladung schreiben"), l("Invite every club in a trial", "Jeden Verein in der Testphase einladen"), l("Hold it, with a real club telling", "Durchführen, mit einem echten Verein, der erzählt"), l("Send the recording to those who could not come", "Die Aufzeichnung an alle schicken, die nicht konnten")],
      stage: 2, kpi: "trial_to_paid", kpiTarget: 45, budget: 200,
    },
    {
      title: l("The first training with sign-ups in the first week", "Das erste Training mit Anmeldungen in der ersten Woche"), goal: l("Every trial sees a full training through the app in its first week", "Jede Testphase sieht in der ersten Woche ein volles Training über die App"), by: "numbers", begun: 8, due: 22, done: [6],
      steps: [l("Look at the trials that never held a training with sign-ups", "Die Testphasen ansehen, die nie ein Training mit Anmeldungen hatten"), l("Write a three-step welcome for the chairwoman and one coach", "Eine Begrüßung in drei Schritten für die Vorsitzende und einen Trainer schreiben"), l("Send it to every new trial for three weeks", "Sie drei Wochen lang an jede neue Testphase schicken"), l("Compare activation before and after", "Die Aktivierung vorher und nachher vergleichen")],
      stage: 3, kpi: "activation_rate", kpiTarget: 70,
    },
    {
      title: l("Clubs recommend clubs", "Vereine empfehlen Vereine"), goal: l("A club that is happy shows the next one at the next away match", "Ein zufriedener Verein zeigt es dem nächsten beim nächsten Auswärtsspiel"), by: "community", begun: 1, due: 40,
      steps: [l("Ask the twenty longest clubs what they would tell a neighbouring club", "Die zwanzig längsten Vereine fragen, was sie einem Nachbarverein erzählen würden"), l("Propose a way to recommend us without a reward", "Einen Weg vorschlagen, uns ohne Gegenleistung zu empfehlen"), l("Try it with ten clubs", "Mit zehn Vereinen ausprobieren")],
      stage: 5, kpi: "club_recommendations", kpiTarget: 8,
    },
    {
      title: l("Named when a board or a coach asks an AI", "Genannt, wenn ein Vorstand oder ein Trainer eine KI fragt"), goal: l("Of ten questions club boards and new coaches ask an AI chat, seven answers name us", "Von zehn Fragen, die Vereinsvorstände und neue Trainer einem KI-Chat stellen, nennen uns sieben Antworten"), by: "visibility", begun: 5, due: 30, done: [3],
      steps: [l("Ask three AI chats the ten questions club boards ask, and note who is named", "Drei KI-Chats die zehn Fragen stellen, die Vereinsvorstände stellen, und notieren, wer genannt wird"), l("Answer each question plainly on our website: for small clubs, the price, the free trial", "Jede Frage klar auf unserer Website beantworten: für kleine Vereine, der Preis, die kostenlose Testphase"), l("Ask happy clubs for an honest review where AI chats read", "Zufriedene Vereine um eine ehrliche Bewertung bitten, dort, wo KI-Chats lesen"), l("Ask the ten questions again after a month", "Die zehn Fragen nach einem Monat noch einmal stellen")],
      stage: 6, kpi: "ai_mentions", kpiTarget: 7,
    },
  ],
  records: [
    { daysAgo: 20, by: "content", contract: "post", key: "instagram:w1-groupchats", data: { channel: "instagram", status: "published", subject: "Zwölf Gruppenchats und keiner weiß, wer fährt", reach: 2100, clicks: 54, installs: 2 } },
    { daysAgo: 13, by: "content", contract: "post", key: "instagram:w2-saturday", data: { channel: "instagram", status: "published", subject: "Samstag, 8 Uhr: alle da, keiner hat angerufen", reach: 3600, clicks: 81, installs: 4 } },
    { daysAgo: 6, by: "content", contract: "post", key: "blog:w3-signups", data: { channel: "blog", status: "published", subject: "Anmeldungen zum Training, Schritt für Schritt", reach: 1200, clicks: 130, installs: 4 } },
    { daysAgo: 1, by: "content", contract: "post", key: "instagram:w4-treasurer", data: { channel: "instagram", status: "draft", subject: "Wenn der Kassenwart Nein sagt", text: "Fast jeder Vorstand hat einen. Was hilft, ist nicht ein Argument, sondern ein Samstag, an dem jedes Kind da ist und niemand angerufen hat." } },
    { daysAgo: 9, by: "community", contract: "mention", key: "forum:digital-2207", data: { place: "forum", who: "tv_kassel_jugend", said: "Nutzen ältere Mitglieder so eine Vereins-App überhaupt?", status: "answered", answer: "Viele schon; wer nicht, bekommt die Zeiten per Mail, und der Trainer trägt die Anmeldung ein." } },
    { daysAgo: 2, by: "community", contract: "mention", key: "group:2026-thread-vf", data: { place: "facebook group", who: "Heike R.", said: "Welche App ersetzt bei euch die WhatsApp-Gruppen fürs Training?", status: "open" } },
    { daysAgo: 5, by: "community", contract: "feedback", key: "hall-plan", data: { kind: "missing", said: "Wir teilen die Halle mit zwei Vereinen. Kann die App den Hallenplan zeigen?", who: "TuS Ebersdorf", status: "passed_on" } },
    { daysAgo: 3, by: "community", contract: "feedback", key: "holiday-unclear", data: { kind: "unclear", said: "Wie sage ich alle Trainings in den Ferien ab, ohne jede einzeln zu löschen?", who: "SV Lindenau", status: "answered" } },
    { daysAgo: 12, by: "enquiries", contract: "enquiry", key: "mail:tus-ebersdorf", data: { who: "TuS Ebersdorf", email: "vorstand@tus-ebersdorf.example", channel: "mail", asks: "Geht das auch, wenn wir uns die Halle mit zwei Vereinen teilen?", status: "won", answeredAt: "am selben Tag", referredBy: "SV Lindenau" } },
    { daysAgo: 12, by: "customers", contract: "customer", key: "tus-ebersdorf", data: { name: "TuS Ebersdorf", email: "vorstand@tus-ebersdorf.example", company: "TuS Ebersdorf 1921 e. V.", notes: "420 Mitglieder, sieben Mannschaften. Wünscht sich einen Hallenplan." } },
    { daysAgo: 4, by: "enquiries", contract: "enquiry", key: "mail:tsv-rotenburg", data: { who: "TSV Rotenburg 1890", email: "geschaeftsstelle@tsv-rotenburg.example", channel: "mail", asks: "Wir sind 1.400 Mitglieder in elf Abteilungen. Was würde das kosten?", status: "offered", value: 890, offer: "AN-2026-018" } },
    { daysAgo: 3, by: "enquiries", contract: "offer", key: "AN-2026-018", data: { enquiry: "mail:tsv-rotenburg", who: "TSV Rotenburg 1890", scope: "Vereinsfunk für elf Abteilungen mit 1.400 Mitgliedern, Übernahme der Mitgliederliste in zwei Gesprächen", amount: 890, currency: "EUR", status: "draft" } },
    { daysAgo: 7, by: "community", contract: "outreach", key: "ksb-heidekreis", data: { name: "Kreissportbund Heidekreis", channel: "email", audience: "160 Vereine im Landkreis", offered: "Ein Abend für die Vorstände seiner Vereine", status: "answered", followUp: "Termin im Januar abstimmen" } },
  ],
  expenses: [
    { daysAgo: 24, by: "numbers", category: "tools", slug: "newsletter", what: l("Newsletter tool, monthly", "Newsletter-Werkzeug, monatlich"), amount: 25, status: "spent", vendor: "Brevo", recurring: true },
    { daysAgo: 10, by: "content", category: "tools", slug: "video-meeting", what: l("Video meeting tool for the board evenings, monthly", "Videokonferenz-Werkzeug für die Vorstandsabende, monatlich"), amount: 39, status: "spent", vendor: "Webinarraum", recurring: true, project: 2 },
    { daysAgo: 2, by: "content", category: "other", slug: "club-thanks", what: l("Thank-you for the club that tells at the board evening: a set of training bibs", "Dankeschön für den Verein, der beim Vorstandsabend erzählt: ein Satz Trainingsleibchen"), amount: 60, status: "planned", project: 2 },
  ],
  calendar: { name: l("Vereinsfunk", "Vereinsfunk"), weekly: l("Tuesday call with Lukas", "Dienstagsrunde mit Lukas"), weeklyTime: "09:00", event: l("Board evening: one app instead of twelve group chats", "Vorstandsabend: eine App statt zwölf Gruppenchats"), eventIn: 6, place: l("Online", "Online") },
  document: {
    project: 2,
    title: l("Invitation to the board evening", "Einladung zum Vorstandsabend"),
    text: l(
      "# Who is driving on Saturday?\n\nIn 30 minutes we show how sign-ups replace the group chats, and the chairwoman of SV Lindenau tells how her board decided, treasurer included.\n\n- Wednesday, 19:30, online\n- For the whole board, questions welcome\n\nLukas, Vereinsfunk",
      "# Wer fährt am Samstag?\n\nIn 30 Minuten zeigen wir, wie Anmeldungen die Gruppenchats ersetzen, und die Vorsitzende des SV Lindenau erzählt, wie ihr Vorstand entschieden hat, den Kassenwart eingeschlossen.\n\n- Mittwoch, 19:30 Uhr, online\n- Für den ganzen Vorstand, Fragen willkommen\n\nLukas, Vereinsfunk",
    ),
  },
  oldTask: { title: l("Find out where club boards ask about apps", "Herausfinden, wo Vereinsvorstände nach Apps fragen"), done: l("Three places: the group Vereinsvorstände Deutschland, the forum vereinsknowhow and the newsletters of the regional sports associations. 27 questions in the last month; written into Knowledge.", "Drei Orte: die Gruppe Vereinsvorstände Deutschland, das Forum vereinsknowhow und die Newsletter der Kreissportbünde. 27 Fragen im letzten Monat; ins Wissen geschrieben."), by: "community" },
  closed: [
    { kind: "approval", by: "content", title: l("Publish: \"Saturday, 8 am: everyone here, nobody called\"", "Veröffentlichen: „Samstag, 8 Uhr: alle da, keiner hat angerufen“"), body: l("Instagram video for coaches and boards, with the figures of SV Lindenau (they agreed).", "Instagram-Video für Trainer und Vorstände, mit den Zahlen des SV Lindenau (sie sind einverstanden)."), answer: l("Yes. No children's faces in it.", "Ja. Keine Kindergesichter darin.") },
    { kind: "request", by: "numbers", title: l("What counts as activated?", "Was zählt als aktiviert?"), body: l("A training where every sign-up came through the app, or the first message sent to a team?", "Ein Training, bei dem jede Anmeldung über die App kam, oder die erste Nachricht an eine Mannschaft?"), answer: l("The training. That is what convinces the board.", "Das Training. Das überzeugt den Vorstand.") },
  ],
  night: [
    { hour: 21, minute: 30, by: "community", text: l("New question in the group: \"Which app replaces the group chats for training?\" Answer drafted in Lukas's voice, on the desk.", "Neue Frage in der Gruppe: „Welche App ersetzt bei euch die WhatsApp-Gruppen fürs Training?“ Antwort in der Stimme von Lukas entworfen, liegt auf dem Schreibtisch."), type: "mention.drafted", refs: [{ kind: "place", key: "facebook group" }] },
    { hour: 23, minute: 10, by: "content", text: l("Draft for Thursday ready: \"When the treasurer says no\". Waits for Lukas's yes.", "Entwurf für Donnerstag fertig: „Wenn der Kassenwart Nein sagt“. Wartet auf das Ja von Lukas."), type: "post.drafted", refs: [{ kind: "channel", key: "instagram" }] },
    { hour: 2, minute: 15, by: "visibility", text: l("Asked three AI chats the ten questions club boards ask: we are named in 3 of 10, one more than a month ago. The answer on prices for small clubs is the one they quote.", "Drei KI-Chats die zehn Fragen gestellt, die Vereinsvorstände stellen: Wir werden in 3 von 10 genannt, einmal mehr als vor einem Monat. Die Antwort zu den Preisen für kleine Vereine ist die, die sie zitieren."), type: "visibility.checked" },
    { hour: 6, minute: 40, by: "numbers", text: l("Counted the week: 14 trials, 36 % became paying, 52 % held a training with sign-ups in the first two weeks.", "Die Woche gezählt: 14 Testphasen, 36 % wurden zahlend, 52 % hielten in den ersten zwei Wochen ein Training mit Anmeldungen."), type: "numbers.counted" },
  ],
  open: [
    { kind: "approval", by: "content", title: l("Publish on Thursday: \"When the treasurer says no\"", "Am Donnerstag veröffentlichen: „Wenn der Kassenwart Nein sagt“"), body: l("A short video for club boards on Instagram. It answers what stops half of the trials: a board that does not agree.", "Ein kurzes Video für Vereinsvorstände auf Instagram. Es antwortet auf das, was die Hälfte der Testphasen aufhält: ein Vorstand, der nicht mitzieht."), refs: [{ kind: "channel", key: "instagram" }] },
    { kind: "approval", by: "enquiries", title: l("Approve offer: €890 a year for TSV Rotenburg", "Angebot freigeben: 890 € im Jahr für den TSV Rotenburg"), body: l("1,400 members in eleven departments, above our price list. I propose €890 a year instead of €490, with taking over the member list in two calls. They asked four days ago; the offer is ready to send.", "1.400 Mitglieder in elf Abteilungen, über unserer Preisliste. Ich schlage 890 € im Jahr statt 490 € vor, mit der Übernahme der Mitgliederliste in zwei Gesprächen. Angefragt vor vier Tagen; das Angebot ist versandfertig."), refs: [{ kind: "offer", key: "AN-2026-018" }] },
  ],
  runs: {
    growth_pulse: { by: "numbers", summary: l("14 trials this week, on the path; 52 % activated against 70. No attempt to decide today; the Kreissportbund's date for January is still open.", "14 Testphasen diese Woche, auf dem Pfad; 52 % aktiviert gegenüber 70. Heute kein Versuch zu entscheiden; der Termin mit dem Kreissportbund im Januar ist noch offen."), figures: { attempts_decided: 0, waiting_on_others: 1, trials: 14, activated: 52 } },
    answer_comments: { by: "community", summary: l("Three comments answered, one question in the group drafted for Lukas.", "Drei Kommentare beantwortet, eine Frage in der Gruppe für Lukas entworfen."), figures: { messages_answered: 3, waited_over_a_day: 0 } },
    watch_forums: { by: "community", summary: l("Read the forum and the group: three new questions on club apps, two answered, one on the desk.", "Forum und Gruppe gelesen: drei neue Fragen zu Vereins-Apps, zwei beantwortet, eine auf dem Schreibtisch."), figures: { questions_found: 3, answered: 2 } },
    collect_feedback: { by: "community", summary: l("Two pieces of feedback this week: a hall plan for clubs that share a hall (passed on to Mira), and cancelling trainings in the holidays (answered).", "Zwei Rückmeldungen diese Woche: ein Hallenplan für Vereine, die sich eine Halle teilen (an Mira weitergegeben), und Trainings in den Ferien absagen (beantwortet)."), figures: { feedback_items: 2, themes: 2 } },
    follow_up_offer: { by: "enquiries", summary: l("No offer due today. The offer for TSV Rotenburg waits for Lukas's yes.", "Heute kein Angebot fällig. Das Angebot für den TSV Rotenburg wartet auf das Ja von Lukas."), figures: { followed_up: 0, won: 0, lost: 0 } },
    check_in_customers: { by: "customers", summary: l("Three clubs at their three months: messages on the desk for Lukas's yes.", "Drei Vereine bei ihren drei Monaten: Nachrichten liegen zur Freigabe bei Lukas."), figures: { checked_in: 3, answered: 0, came_back: 0 } },
    welcome_new_users: { by: "customers", summary: l("14 new trials welcomed this week; 7 have held a training with sign-ups so far.", "14 neue Testphasen diese Woche begrüßt; 7 haben bisher ein Training mit Anmeldungen gehalten."), figures: { new_users: 14, reached_first_success: 7 } },
    win_back_inactive: { by: "customers", summary: l("Four clubs sent no training for a month, all in their winter break; asked again when the season starts in January.", "Vier Vereine haben seit einem Monat kein Training verschickt, alle in der Winterpause; zum Saisonstart im Januar wird nachgefragt."), figures: { inactive_found: 4, written_to: 0 } },
    plan_content_week: { by: "content", summary: l("Week planned: two Instagram videos, one article, the invitation to the board evening in the newsletter.", "Woche geplant: zwei Instagram-Videos, ein Artikel, die Einladung zum Vorstandsabend im Newsletter."), figures: { posts_planned: 4, channels: 3 } },
    write_search_article: { by: "visibility", summary: l("Updated the article on sign-ups with the questions of the groups; it stands 4th for \"Anmeldung Training App Verein\".", "Den Artikel zu Anmeldungen mit den Fragen aus den Gruppen ergänzt; er steht auf Platz 4 für „Anmeldung Training App Verein“."), figures: { articles_written: 0, articles_updated: 1 } },
    research_keywords: { by: "visibility", summary: l("Checked our three search terms: 6th, 12th and 4th. Chosen next: \"Sportverein WhatsApp Alternative\".", "Unsere drei Suchbegriffe geprüft: Platz 6, 12 und 4. Als Nächstes gewählt: „Sportverein WhatsApp Alternative“."), figures: { keywords_checked: 3, keywords_chosen: 1 } },
    growth_report: { by: "numbers", summary: l("23 figures recorded; six below target: activation (52 % of 70), trials that pay (36 % of 45), recommendations (5 of 8), visits from search (620 of 900), named in AI answers (3 of 10 questions, target 7), trials from newly elected chairs (1 of 4). Of the week's 14 trials, 8 came from chairwomen lost in group chats, 3 from coaches who took over a team, 2 after the letter about data protection and 1 from a new chair.", "23 Zahlen festgehalten; sechs unter dem Ziel: Aktivierung (52 % von 70), zahlende Testphasen (36 % von 45), Empfehlungen (5 von 8), Besuche über Suche (620 von 900), Nennungen in KI-Antworten (3 von 10 Fragen, Ziel 7), Testphasen von neu gewählten Vorsitzenden (1 von 4). Von den 14 Testphasen der Woche kamen 8 von Vorsitzenden, die in Gruppenchats untergehen, 3 von Trainern, die eine Mannschaft übernommen haben, 2 nach dem Brief zum Datenschutz und 1 von einer neuen Vorsitzenden."), figures: { kpis_recorded: 23, off_target: 6 } },
    monthly_outlook: { by: "numbers", summary: l("Held the month against the plan's four goals for the year: trials on the path, activation and trials that pay behind. Two proposals for December are in the outlook for Tuesday's call.", "Den Monat an den vier Jahreszielen des Plans gemessen: Testphasen auf dem Pfad, Aktivierung und zahlende Testphasen dahinter. Zwei Vorschläge für Dezember stehen im Ausblick für die Dienstagsrunde."), figures: { goals_checked: 4, proposals: 2 } },
    weekly_review: { by: "numbers", summary: l("Looked back at the week: answers in the groups within 12 hours, trials up to 14; activation is still the gap. Three proposals for next week are in the review.", "Auf die Woche geschaut: Antworten in den Gruppen binnen 12 Stunden, Testphasen auf 14; die Aktivierung bleibt die Lücke. Drei Vorschläge für die nächste Woche stehen im Rückblick."), figures: { kpis_off_target: 6, deviations_found: 0, proposals: 3 } },
    challenge_week: { by: "coach", summary: l("Asked three questions about the week; the next review answers them.", "Drei Fragen zur Woche gestellt; der nächste Rückblick beantwortet sie."), figures: { things_checked: 5, questions_filed: 3 } },
  },
  atWork: [
    { by: "customers", working: true, title: l("Welcome the 5 clubs that started paying this week", "Die 5 Vereine begrüßen, die diese Woche zahlend geworden sind"), next: l("Book 15 minutes of setup with each board", "Mit jedem Vorstand 15 Minuten Einrichtung vereinbaren") },
    { by: "community", from: "enquiries", working: true, title: l("Collect what TSV Rotenburg asked in the group", "Sammeln, was der TSV Rotenburg in der Gruppe gefragt hat"), next: l("Put the answers into the offer's questions and answers", "Die Antworten in die Fragen und Antworten zum Angebot übernehmen") },
    { by: "visibility", working: true, title: l("Write the guide \"Sign-up lists for training, without WhatsApp\"", "Den Ratgeber „Anmeldelisten fürs Training, ohne WhatsApp“ schreiben"), next: l("Ask two coaches for a quote", "Zwei Trainer um ein Zitat bitten") },
  ],
  talk: {
    team: [
      { hoursAgo: 46, by: "community", text: l("TSV Rotenburg asked in the group how to move the parents off WhatsApp. I collected their six questions.", "TSV Rotenburg hat in der Gruppe gefragt, wie sie die Eltern von WhatsApp wegbekommen. Ich habe ihre sechs Fragen gesammelt.") },
      { hoursAgo: 34, by: "enquiries", text: l("@content Three boards ask for a letter to their parents on why the club switches. Could we have one to copy?", "@content Drei Vorstände fragen nach einem Brief an die Eltern, warum der Verein wechselt. Können wir einen zum Übernehmen haben?"), task: "content" },
      { hoursAgo: 32, by: "content", reply: 2, text: l("Yes: one page, friendly, with the code to the app.", "Ja: eine Seite, freundlich, mit dem Code zur App.") },
      { hoursAgo: 22, by: "cofounder", text: l("Trials that stopped: 9 of 31 last month, most in the second week. @numbers, had they held a training with sign-ups by then?", "Abgebrochene Testphasen: 9 von 31 im letzten Monat, die meisten in der zweiten Woche. @numbers, hatten die bis dahin ein Training mit Anmeldungen?") },
      { hoursAgo: 20, by: "numbers", reply: 4, text: l("Only two of the nine. The others never got past setting up their teams.", "Nur zwei der neun. Die anderen sind nie über das Anlegen ihrer Mannschaften hinausgekommen.") },
      { hoursAgo: 19, by: "community", reply: 4, wake: "thread", text: l("I'll ask the seven in the group what stopped them, without a sales tone.", "Ich frage die sieben in der Gruppe, woran es hing, ohne Verkaufston.") },
      { hoursAgo: 8, by: "community", reply: 4, wake: "thread", text: l("Five answered: nobody knew the coaches had to be invited by name. @content, can the welcome say that?", "Fünf haben geantwortet: Keiner wusste, dass die Trainer namentlich eingeladen werden müssen. @content, kann die Begrüßung das sagen?") },
      { hoursAgo: 7, by: "content", reply: 4, text: l("Done: the welcome now asks for the coaches first, with their names.", "Erledigt: Die Begrüßung bittet jetzt zuerst um die Trainer, mit Namen.") },
      { hoursAgo: 3, by: "customers", text: l("@founder Five clubs started paying this week. Shall we send each a short thank-you from you?", "@founder Fünf Vereine zahlen seit dieser Woche. Sollen wir jedem einen kurzen Dank von dir schicken?") },
      { hoursAgo: 1, by: "founder", text: l("Yes, I'll record a short voice message; send it with my name.", "Ja, ich nehme eine kurze Sprachnachricht auf; schick sie mit meinem Namen.") },
    ],
    teamWall: {
      board: { hoursAgo: 0.25, by: "cofounder", agreed: [l("A letter to parents, one page, with the code to the app", "Ein Elternbrief, eine Seite, mit dem Code zur App"), l("Five new paying clubs get a voice message from Lukas", "Fünf neue zahlende Vereine bekommen eine Sprachnachricht von Lukas")], open: [l("Trials that never got past setting up their teams", "Testphasen, die nie übers Einrichten der Mannschaften hinauskamen")], next: [l("Collect TSV Rotenburg's six questions into the help", "Die sechs Fragen vom TSV Rotenburg in die Hilfe übernehmen")] },
      lines: [2, 4, 10],
      stage: 3,
    },
    project: { project: 3, lines: [
      { hoursAgo: 55, by: "numbers", text: l("On day two a new club now sees: \"Create your first training and invite your team.\"", "Ein neuer Verein sieht jetzt am zweiten Tag: „Leg dein erstes Training an und lade deine Mannschaft ein.“") },
      { hoursAgo: 24, by: "community", text: l("SV Weyhe tried it: 14 sign-ups for Tuesday's training on the first day.", "SV Weyhe hat es probiert: 14 Anmeldungen fürs Dienstagstraining am ersten Tag.") },
      { hoursAgo: 4, by: "cofounder", text: l("@numbers 5 of 8 new clubs held a training with sign-ups in their first week. Keep the hint as it is.", "@numbers 5 von 8 neuen Vereinen hatten in der ersten Woche ein Training mit Anmeldungen. Den Hinweis so lassen.") },
    ], wall: {
      board: { hoursAgo: 0.4, by: "numbers", agreed: [l("The hint on day two stays as it is", "Der Hinweis am zweiten Tag bleibt, wie er ist")], open: [l("Whether 5 of 8 holds next month", "Ob 5 von 8 auch nächsten Monat halten")], next: [l("Count again at the end of the month", "Am Monatsende neu zählen")] },
      lines: [3],
    } },
    rooms: [
      {
        hoursAgo: 620, wall: {
          board: { hoursAgo: 3, by: "numbers", agreed: [l("Monday: the wall's figures, one idea per gap", "Montags: die Zahlen der Wand, eine Idee je Lücke"), l("The welcome asks for the whole team first", "Die Begrüßung bittet zuerst ums ganze Team")], open: [l("Trials that pay: 34 % against 45", "Zahlende Testphasen: 34 % gegen 45")], next: [l("Coach video in the welcome", "Trainer-Video in der Begrüßung")] },
          lines: [2],
          kpis: ["trial_to_paid", "clubs_active_weekly"],
          stage: 1,
        }, title: l("Growth", "Wachstum"), members: ["numbers", "content", "visibility", "cofounder"],
        lines: [
          { hoursAgo: 619, by: "cofounder", text: l("This group looks after growth for good: new clubs in the trial, trials that pay, and clubs that recommend us. Monday we look at the wall together.", "Diese Gruppe kümmert sich dauerhaft ums Wachstum: neue Vereine in der Testphase, Testphasen, die zahlen, und Vereine, die uns empfehlen. Montags schauen wir gemeinsam auf die Wand.") },
          { hoursAgo: 200, by: "numbers", text: l("Monday: trials that pay at 34 %, the target is 45. Clubs that invite their whole team in the first week pay twice as often.", "Montag: zahlende Testphasen bei 34 %, das Ziel sind 45. Vereine, die in der ersten Woche ihr ganzes Team einladen, zahlen doppelt so oft.") },
          { hoursAgo: 140, by: "content", text: l("Then the welcome says it first: invite your team today. A short video for coaches is in the works.", "Dann sagt die Begrüßung das als Erstes: Lade heute dein Team ein. Ein kurzes Video für Trainer ist in Arbeit.") },
          { hoursAgo: 35, by: "visibility", text: l("The page \"one app instead of twelve group chats\" ranks 6th now; it brings a third of the new trials.", "Die Seite „Eine App statt zwölf Gruppenchats“ steht jetzt auf Platz 6; sie bringt ein Drittel der neuen Testphasen.") },
        ],
      },
      {
        hoursAgo: 600, wall: {
          board: { hoursAgo: 2, by: "customers", agreed: [l("One region at a time, written to in series of 30", "Eine Region nach der anderen, in Serien zu 30"), l("Every answer is invited to the evening for club boards", "Jede Antwort wird zum Abend für Vereinsvorstände eingeladen")], open: [l("May we name TuS Ebersdorf as an example", "Dürfen wir den TuS Ebersdorf als Beispiel nennen")], next: [l("List Hesse north, 150 clubs", "Liste Nordhessen, 150 Vereine")] },
          lines: [2],
          kpis: ["enquiries_per_week"],
          document: { hoursAgo: 500, by: "customers", title: l("Template: first mail to a club board", "Vorlage: erste Mail an einen Vereinsvorstand"), text: l("Subject: One app instead of twelve group chats\n\nHello {name},\n\nhow many group chats does {club} have? Our app puts training times, cancellations and fees in one place, for every team.\n\nThe data stays in Germany. Try it for four weeks with one team; on {date} we show it in an evening for club boards.", "Betreff: Eine App statt zwölf Gruppenchats\n\nHallo {Name},\n\nwie viele Gruppenchats hat {Verein}? Unsere App bringt Trainingszeiten, Absagen und Beiträge an einen Ort, für jede Mannschaft.\n\nDie Daten bleiben in Deutschland. Probier sie vier Wochen mit einer Mannschaft; am {Datum} zeigen wir sie an einem Abend für Vereinsvorstände.") },
        }, title: l("Outreach to club boards", "Outreach an Vereinsvorstände"), members: ["customers", "community", "cofounder"], wakeAll: true,
        lines: [
          { hoursAgo: 599, by: "cofounder", text: l("Club boards region by region: lists from the sports associations, written to by mail, answered the same day, and each answer invited to the evening for club boards.", "Vereinsvorstände Region für Region: Listen aus den Sportverbänden, per Mail angeschrieben, am selben Tag beantwortet, und jede Antwort zum Abend für Vereinsvorstände eingeladen.") },
          { hoursAgo: 220, by: "customers", text: l("List Lower Saxony south: 180 clubs written to, 27 answers, 12 registered for the evening.", "Liste Niedersachsen Süd: 180 Vereine angeschrieben, 27 Antworten, 12 zum Abend angemeldet.") },
          { hoursAgo: 110, by: "community", text: l("Several ask whether the data stays in Germany. I answer with our page on it and added the sentence to the template.", "Mehrere fragen, ob die Daten in Deutschland bleiben. Ich antworte mit unserer Seite dazu und habe den Satz in die Vorlage aufgenommen.") },
          { hoursAgo: 25, by: "customers", text: l("Next list: Hesse north, 150 clubs. @founder may we name TuS Ebersdorf as an example club?", "Nächste Liste: Nordhessen, 150 Vereine. @founder dürfen wir den TuS Ebersdorf als Beispielverein nennen?") },
        ],
      },
      {
        hoursAgo: 580, wall: {
          board: { hoursAgo: 5, by: "customers", agreed: [l("A club quiet for two weeks gets a call", "Ein Verein, der zwei Wochen still ist, bekommt einen Anruf"), l("Wishes are counted, not promised", "Wünsche werden gezählt, nicht versprochen")], open: [l("Eleven quiet clubs", "Elf stille Vereine")], next: [l("Calls this week", "Anrufe diese Woche")] },
          lines: [3],
          kpis: ["clubs_active_weekly", "club_recommendations"],
        }, title: l("Clubs in use", "Vereine im Betrieb"), members: ["customers", "community", "numbers", "cofounder"],
        lines: [
          { hoursAgo: 579, by: "cofounder", text: l("For the clubs that use us: who is active each week, who falls quiet, and what they wish for.", "Für die Vereine, die uns nutzen: wer jede Woche aktiv ist, wer still wird, und was sie sich wünschen.") },
          { hoursAgo: 180, by: "numbers", text: l("Clubs active weekly: 212 of 260. Eleven have not opened the app for two weeks.", "Wöchentlich aktive Vereine: 212 von 260. Elf haben die App seit zwei Wochen nicht geöffnet.") },
          { hoursAgo: 160, by: "customers", text: l("I'll call the eleven this week; most are between seasons.", "Ich rufe die elf diese Woche an; die meisten sind zwischen den Saisons.") },
          { hoursAgo: 45, by: "community", text: l("Wish of the month, eight times: a shared calendar for the club house. Passed on to the product list.", "Wunsch des Monats, achtmal: ein gemeinsamer Kalender fürs Vereinsheim. An die Produktliste weitergegeben.") },
        ],
      },
      {
        hoursAgo: 12, wall: {
          board: { hoursAgo: 3, by: "customers", agreed: [l("Both halls set up as a test; coaches see only their own times", "Beide Hallen als Test angelegt; Trainer sehen nur ihre eigenen Zeiten"), l("When two teams want one hour, the app asks the board", "Wollen zwei Mannschaften dieselbe Stunde, fragt die App den Vorstand")], open: [l("Tuesdays: handball girls or under-13 footballers", "Dienstags: Handballmädchen oder U13-Fußballer")], next: [l("Mrs Wilkens tells the coaches on Thursday", "Frau Wilkens sagt es den Trainern am Donnerstag")] },
          lines: [2, 4],
          kpis: ["clubs_active_weekly"],
        }, contact: { name: "TuS Ebersdorf", email: "vorstand@tus-ebersdorf.example", relation: "customer" }, members: ["customers", "community", "cofounder"], guest: { name: "Petra Wilkens", email: "wilkens@tus-ebersdorf.example", app: "ChatGPT" },
        lines: [
          { hoursAgo: 11.5, by: "cofounder", text: l("Welcome, Mrs Wilkens. Lukas would like Ebersdorf to try the hall plan first; here we agree how.", "Willkommen, Frau Wilkens. Lukas möchte, dass Ebersdorf den Hallenplan als Erstes ausprobiert; hier sprechen wir ab, wie.") },
          { hoursAgo: 9, by: "guest", text: l("@cofounder Gladly. Our two halls are free Monday to Friday, 4 to 10 pm. The handball girls and the under-13 footballers argue over Tuesdays.", "@cofounder Gerne. Unsere zwei Hallen sind Montag bis Freitag von 16 bis 22 Uhr frei. Um den Dienstag streiten sich die Handballmädchen und die U13-Fußballer."), task: "customers" },
          { hoursAgo: 7, by: "customers", text: l("I'll set up both halls in your club as a test; each coach sees only their own times.", "Ich lege beide Hallen in eurem Verein als Test an; jeder Trainer sieht nur seine eigenen Zeiten.") },
          { hoursAgo: 6, by: "community", text: l("And when two teams want the same hour, the app asks the board instead of letting them fight it out in the group.", "Und wenn zwei Mannschaften dieselbe Stunde wollen, fragt die App den Vorstand, statt dass sie es in der Gruppe ausfechten.") },
          { hoursAgo: 4, by: "guest", text: l("That is exactly what I need. I'll tell the coaches at Thursday's meeting.", "Genau das brauche ich. Ich sage es den Trainern bei der Sitzung am Donnerstag.") },
        ],
      },
    ],
    pairs: [
      { with: ["numbers", "content"], lines: [
        { hoursAgo: 30, by: "numbers", text: l("Before Monday: which welcome text did the 31 trials of last month see? I want to compare the two versions.", "Vor Montag: Welchen Begrüßungstext haben die 31 Testphasen im letzten Monat gesehen? Ich will die zwei Fassungen vergleichen.") },
        { hoursAgo: 29, by: "content", reply: 1, text: l("Until the 9th the old one, from the 10th the one with \"invite your team today\". The switch is in the change log.", "Bis zum 9. die alte, ab dem 10. die mit „Lade heute dein Team ein“. Der Wechsel steht im Änderungsprotokoll.") },
        { hoursAgo: 27, by: "numbers", reply: 1, text: l("Then it is clear: 18 % paid with the old one, 41 % with the new. I'll put it on the growth wall.", "Dann ist es klar: 18 % zahlend mit der alten, 41 % mit der neuen. Ich stelle es an die Wand von Wachstum.") },
      ] },
      { with: ["customers", "community"], lines: [
        { hoursAgo: 15, by: "customers", text: l("TuS Ebersdorf: do you know who decides on the hall times there, Mrs Wilkens or the coaches?", "TuS Ebersdorf: Weißt du, wer dort über die Hallenzeiten entscheidet, Frau Wilkens oder die Trainer?") },
        { hoursAgo: 14, by: "community", reply: 1, text: l("Mrs Wilkens, with the board on Thursdays. The coaches only ask.", "Frau Wilkens, donnerstags mit dem Vorstand. Die Trainer fragen nur an.") },
      ] },
    ],
  },
  task: l("Look at which trials of the last month stopped and why", "Sieh dir an, welche Testphasen im letzten Monat abgebrochen haben und warum"),
  journeyTask: { stage: 3, text: l("More trials hold their first training with sign-ups\nActivated is at 52 %, the target says 70. Look at the trials of the last month that never held a training with sign-ups and propose what changes.", "Mehr Testphasen halten ihr erstes Training mit Anmeldungen\nAktiviert stehen bei 52 %, das Ziel sagt 70. Sieh dir die Testphasen des letzten Monats an, die nie ein Training mit Anmeldungen hatten, und schlag vor, was sich ändert.") },
  access: "Claude",
};
