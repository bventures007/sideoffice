/**
 * Meier Heating: a regional heating installer that sells heat pumps at a fixed price, fitted, with the subsidy
 * application done. Its customer journey is the example "heating" on the Customer journey page (the homeowner
 * with the thirty-year-old oil heating, from our site visit to the neighbour he sends us; four ways in lead to that
 * visit: the oil bill, a boiler that breaks down, an old house bought, the end of the solar payment);
 * this file adds what each stage needs, offers and signals, and the month of the company around it. Every number agrees across the plan, the paths, the figures, the runs, the
 * night and the desk: 9 enquiries a week, 22 site visits a month, 30 % of offers won, 7 heat pumps fitted a month.
 */
import type { Locale } from "@/i18n/locales";
import type { DemoCompany } from "../demo-companies";
import type { StageFacts } from "../demo-stories";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

/** What each stage of the example's main path needs, offers and signals, in the order of its stages. */
const stages: StageFacts[] = [
  {
    need: l("To know whether his old radiators will do", "Wissen, ob seine alten Heizkörper reichen"),
    offer: l("A visit within a week, with the heat load worked out and every radiator checked", "Einen Termin vor Ort binnen einer Woche, bei dem die Heizlast berechnet und jeder Heizkörper geprüft wird"),
    signal: l("Asks for the offer at the end of the visit", "Bittet am Ende des Termins um das Angebot"),
    strength: "contact", holdsBack: l("Worries that floors and walls must be opened", "Sorgt sich, dass Böden und Wände aufgemacht werden müssen"), seen: true,
  },
  {
    need: l("Proof from houses like his that it is warm in January", "Belege aus Häusern wie seinem, dass es im Januar warm ist"),
    offer: l("Reviews from the villages around, photos of our heat pumps, the cost page with real prices", "Bewertungen aus den Dörfern ringsum, Fotos unserer Wärmepumpen, die Kostenseite mit echten Preisen"),
    signal: l("Calls back with his questions, or asks for a second visit with his wife", "Ruft mit seinen Fragen zurück oder bittet um einen zweiten Termin mit seiner Frau"),
    strength: "contact", holdsBack: l("€25,000, and the fear it will not be warm in January", "25.000 €, und die Angst, dass es im Januar nicht warm wird"), seen: true,
  },
  {
    need: l("One price, and what he really pays after the subsidy", "Einen Preis, und was er nach der Förderung wirklich zahlt"),
    offer: l("A fixed price with the subsidy deducted on page one, and the application done by us", "Einen Festpreis mit abgezogener Förderung auf Seite eins, und den Antrag machen wir"),
    signal: l("Signs the offer", "Unterschreibt das Angebot"),
    strength: "buying", holdsBack: l("The sum before the subsidy, and the fear the subsidy is refused", "Die Summe vor der Förderung, und die Angst, dass die Förderung abgelehnt wird"), seen: true,
  },
  {
    need: l("To know the subsidy is certain before anything is taken out", "Wissen, dass die Förderung sicher ist, bevor etwas ausgebaut wird"),
    offer: l("The application filed by us before the order, and the fitting date fixed the day the approval arrives", "Den Antrag, von uns vor dem Auftrag gestellt, und den Einbautermin am Tag, an dem die Bewilligung kommt"),
    signal: l("The approval arrives and the fitting date is fixed", "Die Bewilligung kommt, und der Einbautermin steht"),
    strength: "buying", holdsBack: l("Weeks of waiting on the subsidy bank", "Wochenlanges Warten auf die Förderbank"), seen: true,
  },
  {
    need: l("A quick fitting without days in a cold house", "Einen schnellen Einbau ohne Tage im kalten Haus"),
    offer: l("Fitted in three days, the old tank taken away, the controls explained", "Eingebaut in drei Tagen, der alte Tank abgeholt, die Bedienung erklärt"),
    signal: l("Signs the commissioning and pays the final invoice", "Unterschreibt die Inbetriebnahme und zahlt die Schlussrechnung"),
    strength: "buying", holdsBack: l("Waiting weeks for a date", "Wochenlanges Warten auf einen Termin"), seen: true,
  },
  {
    need: l("To know it was the right choice", "Wissen, dass es die richtige Entscheidung war"),
    offer: l("A call after the first winter and a look at the settings", "Einen Anruf nach dem ersten Winter und einen Blick auf die Einstellungen"),
    signal: l("Says on the call it was warm, writes a review and takes our sign for his fence", "Sagt beim Anruf, dass es warm war, schreibt eine Bewertung und nimmt unser Schild für seinen Zaun"),
    strength: "contact", holdsBack: l("Nobody asks him how it went", "Niemand fragt ihn, wie es gelaufen ist"), seen: false,
  },
  {
    need: l("To share what worked for him", "Teilen, was bei ihm funktioniert hat"),
    offer: l("Our sign for his fence, an answer the same day to every neighbour he sends, and pages an AI chat can quote", "Unser Schild für seinen Zaun, eine Antwort am selben Tag an jeden Nachbarn, den er schickt, und Seiten, die ein KI-Chat zitieren kann"),
    signal: l("New enquiries that name him, and AI chats that name us when the next homeowner asks", "Neue Anfragen, die ihn nennen, und KI-Chats, die uns nennen, wenn der nächste Hausbesitzer fragt"),
    strength: "contact", holdsBack: l("Nothing makes passing it on easy", "Nichts macht das Weitersagen leicht"), seen: true,
  },
];

export const HEATING: DemoCompany = {
  key: "heating",
  pack: "growth",
  owner: "Stefan",
  company: l("Meier Heating", "Meier Heizungsbau"),
  hire: {
    sells: l("Heat pumps for houses in the district of Lüneburg: a fixed price, fitted, with the subsidy application done", "Wärmepumpen für Häuser im Landkreis Lüneburg: zum Festpreis, eingebaut, mit dem Förderantrag gleich dazu"),
    choices: { stage: "running", earns: "projects", customer: "Ein Hausbesitzer Mitte 50 mit einer dreißig Jahre alten Ölheizung im Einfamilienhaus", side: "none", buys: "long", found: "referral,search,local", goal: "more_customers" },
    systems: [], template: "purchase",
    takes: ["enquiries", "appointments", "customers", "billing", "visibility"],
  },
  stages,
  mandate: l(
    "## What we are\nMeier Heating fits heat pumps in houses in the district of Lüneburg: a fixed price, fitted in three days, the old oil or gas boiler taken out and the subsidy application done for the owner. Stefan runs it with six fitters in three teams and Petra in the office. Most customers hear of heat pumps from a neighbour and find us through him, or by asking an AI chat who fits them here.\n\n## What you take over\nEverything around the work on site: answering every enquiry the same day, planning and reminding the site visits, writing the offers from Stefan's notes, following them up, the fitting dates, the call after the first winter, the invoices and their payment, and the pages people and AI chats find when they search. Stefan and the fitters do the visits and the fitting. No offer and no price goes out without Stefan's yes.\n\n## Where we want to be in three years\nThe heating installer people in the district recommend for a heat pump: 200 a year, without Stefan doing every site visit himself.\n\n## Where we want to be in twelve months\n- 12 heat pumps fitted a month (today 7)\n- 40 % of offers become orders (today 30 %)\n- 5 new customers a month by recommendation (today 3)\n\n## What counts this quarter\n- Every offer shows on page one what is paid after the subsidy\n- A call to every customer after their first winter\n- A third fitting team from March\n\n## What we deliberately do not do\nNo new oil or gas boilers, no new builds, no houses beyond 40 km, no financing of our own.\n\n## What could become dangerous for us\nSubsidy rules changing overnight. Not finding fitters. One loud heat pump at a neighbour's, because word travels both ways.",
    "## Was wir sind\nMeier Heizungsbau baut Wärmepumpen in Häuser im Landkreis Lüneburg ein: zum Festpreis, eingebaut in drei Tagen, der alte Öl- oder Gaskessel ausgebaut und der Förderantrag für den Eigentümer gleich mit erledigt. Stefan führt das mit sechs Monteuren in drei Teams und Petra im Büro. Die meisten Kunden hören bei einem Nachbarn von Wärmepumpen und finden uns über ihn oder, indem sie einen KI-Chat fragen, wer sie hier einbaut.\n\n## Was du übernimmst\nAlles um die Arbeit vor Ort herum: jede Anfrage am selben Tag beantworten, die Termine vor Ort planen und erinnern, die Angebote aus Stefans Notizen schreiben, nachfassen, die Einbautermine, der Anruf nach dem ersten Winter, die Rechnungen und ihr Eingang, und die Seiten, die Menschen und KI-Chats bei der Suche finden. Die Termine vor Ort und den Einbau machen Stefan und die Monteure. Kein Angebot und kein Preis geht ohne Stefans Ja raus.\n\n## Wo wir in drei Jahren stehen wollen\nDer Heizungsbauer, den man im Landkreis für eine Wärmepumpe empfiehlt: 200 im Jahr, ohne dass Stefan jeden Termin vor Ort selbst macht.\n\n## Wo wir in zwölf Monaten stehen wollen\n- 12 eingebaute Wärmepumpen im Monat (heute 7)\n- 40 % der Angebote werden Aufträge (heute 30 %)\n- 5 neue Kunden im Monat über Empfehlung (heute 3)\n\n## Was in diesem Quartal zählt\n- Jedes Angebot zeigt auf Seite eins, was nach der Förderung zu zahlen ist\n- Ein Anruf bei jedem Kunden nach seinem ersten Winter\n- Ein drittes Einbauteam ab März\n\n## Was wir bewusst nicht tun\nKeine neuen Öl- oder Gaskessel, keine Neubauten, keine Häuser weiter als 40 km, keine eigene Finanzierung.\n\n## Was uns gefährlich werden könnte\nFörderregeln, die sich über Nacht ändern. Keine Monteure zu finden. Eine laute Wärmepumpe beim Nachbarn, denn das spricht sich in beide Richtungen herum.",
  ),
  knowledge: {
    offer_terms: l(
      "## What we offer\nAn air-to-water heat pump for a detached or semi-detached house, at a fixed price: the unit, fitting, removal of the old boiler and tank, commissioning, and the subsidy application.\n\n## Prices\nFrom €26,900 for a house up to 140 m², usually €28,000 to €31,000; more for a buffer tank, a new hot water tank or radiators that must be changed. The subsidy is usually 50 %, up to 70 % with the income bonus.\n\n## What is included and what is not\nIncluded: the heat load calculation, up to two radiators changed, the tank removed and disposed of. Not included: electrical work on the meter cabinet if the grid operator asks for it, which the electrician quotes separately.\n\n## Validity and payment\nAn offer holds 30 days. 30 % on the order, the rest after commissioning; the subsidy is paid to the owner.",
      "## Was wir anbieten\nEine Luft-Wasser-Wärmepumpe für ein Einfamilien- oder Doppelhaus, zum Festpreis: das Gerät, der Einbau, der Ausbau von altem Kessel und Tank, die Inbetriebnahme und der Förderantrag.\n\n## Preise\nAb 26.900 € für ein Haus bis 140 m², meist 28.000 bis 31.000 €; mehr für einen Pufferspeicher, einen neuen Warmwasserspeicher oder Heizkörper, die getauscht werden müssen. Die Förderung liegt meist bei 50 %, mit Einkommensbonus bei bis zu 70 %.\n\n## Was enthalten ist und was nicht\nEnthalten: die Heizlastberechnung, bis zu zwei getauschte Heizkörper, Ausbau und Entsorgung des Tanks. Nicht enthalten: Arbeiten am Zählerschrank, wenn der Netzbetreiber sie verlangt; die bietet der Elektriker getrennt an.\n\n## Gültigkeit und Zahlung\nEin Angebot gilt 30 Tage. 30 % bei Auftrag, der Rest nach der Inbetriebnahme; die Förderung geht an den Eigentümer.",
    ),
    enquiry_answers: l(
      "## The first answer\nThank you for your enquiry. The best start is a visit: Stefan looks at the heating and every radiator and works out what your house needs; it takes about an hour and costs nothing. Would Tuesday at 10 or Thursday at 2 suit you?\n\n## What we ask before an offer\nYear of the house and of the heating, living space, how much oil or gas a year, the radiators or floor heating, who lives there.\n\n## A follow-up that helps\nThe page with what our last jobs in houses of the same age cost, after the subsidy.",
      "## Die erste Antwort\nDanke für Ihre Anfrage. Am besten beginnen wir mit einem Termin vor Ort: Stefan sieht sich die Heizung und jeden Heizkörper an und rechnet aus, was Ihr Haus braucht; das dauert etwa eine Stunde und kostet nichts. Passt Ihnen Dienstag um 10 oder Donnerstag um 14 Uhr?\n\n## Was wir vor einem Angebot fragen\nBaujahr von Haus und Heizung, Wohnfläche, wie viel Öl oder Gas im Jahr, Heizkörper oder Fußbodenheizung, wer dort wohnt.\n\n## Ein Nachfassen, das hilft\nDie Seite mit dem, was unsere letzten Einbauten in Häusern gleichen Alters gekostet haben, nach der Förderung.",
    ),
    appointment_terms: l(
      "## How to book\nBy phone, by mail or through the form on the website; a site visit within a week, a fitting within six weeks of the order.\n\n## How to cancel\nA site visit until the day before; a fitting date up to two weeks before, because the team is planned for three days.\n\n## Who does what\nSite visits: Stefan, Tuesday and Thursday. Fittings: teams North, South and the apprentices, Monday to Wednesday or Wednesday to Friday.",
      "## Wie man bucht\nPer Telefon, Mail oder über das Formular auf der Website; ein Termin vor Ort binnen einer Woche, ein Einbau binnen sechs Wochen nach dem Auftrag.\n\n## Wie man absagt\nEinen Termin vor Ort bis zum Vortag; einen Einbautermin bis zwei Wochen vorher, weil das Team für drei Tage verplant ist.\n\n## Wer was macht\nTermine vor Ort: Stefan, dienstags und donnerstags. Einbau: Team Nord, Team Süd und die Azubis, Montag bis Mittwoch oder Mittwoch bis Freitag.",
    ),
    invoice_terms: l(
      "## When we invoice\n30 % when the offer is signed, the rest after commissioning, with the commissioning record attached.\n\n## Payment term\n14 days, by transfer.\n\n## What every invoice says\nWritten in the accounting tool; the address of the house, the offer number, the parts as the subsidy bank wants them listed.",
      "## Wann wir abrechnen\n30 % bei Unterschrift des Angebots, der Rest nach der Inbetriebnahme, mit dem Inbetriebnahme-Protokoll im Anhang.\n\n## Zahlungsziel\n14 Tage, per Überweisung.\n\n## Was auf jeder Rechnung steht\nGeschrieben im Buchhaltungswerkzeug; die Adresse des Hauses, die Angebotsnummer, die Posten so, wie die Förderbank sie aufgeführt haben will.",
    ),
    customer_care: l(
      "## When we get in touch\nThe week after commissioning, with a short guide to the controls; after the first winter, by phone; then once a year before the service.\n\n## What we never do\nCall to sell something, or ask for a recommendation from someone who is not content.\n\n## Who gets what\nNew customers the guide and the winter call; everyone the yearly service reminder; those who are content may keep our sign on their fence.",
      "## Wann wir uns melden\nIn der Woche nach der Inbetriebnahme, mit einer kurzen Anleitung zur Bedienung; nach dem ersten Winter, per Telefon; danach einmal im Jahr vor der Wartung.\n\n## Was wir nie tun\nAnrufen, um etwas zu verkaufen, oder jemanden um eine Empfehlung bitten, der nicht zufrieden ist.\n\n## Wer was bekommt\nNeue Kunden die Anleitung und den Winteranruf; alle die jährliche Erinnerung an die Wartung; wer zufrieden ist, darf unser Schild an seinem Zaun behalten.",
    ),
    voice: l(
      "## Who is speaking\nStefan, by his first name, as the master heating engineer.\n\n## Tone\nPlain, calm, honest about cost. Never: \"Save up to 80 % now!\"\n\n## Form of address\nFormal \"Sie\" with customers; no emojis.\n\n## What we show\nHouses we fitted, with the owner's permission, our fitters at work, and real figures.",
      "## Wer spricht\nStefan, mit Vornamen, als Heizungsbaumeister.\n\n## Ton\nSchlicht, ruhig, ehrlich bei den Kosten. Nie: „Jetzt bis zu 80 % sparen!“\n\n## Anrede\n„Sie“ gegenüber Kunden; keine Emojis.\n\n## Was wir zeigen\nHäuser, in die wir eingebaut haben, mit Erlaubnis der Eigentümer, unsere Monteure bei der Arbeit, und echte Zahlen.",
    ),
    measurement: l(
      "## What counts as a new user\nAn enquiry with a name and the address of the house.\n\n## What counts as the first success\nThe first cold week after commissioning without a call to us.\n\n## How links are tagged\nsource = website, google, ai, neighbour, sign; kind = page, profile, flyer.\n\n## Words in use\nwebsite, google, ai, neighbour, sign, flyer.\n\n## Where each number is read\nVisits in the website analytics, enquiries and offers here, fittings in the timetable, payments in the accounting tool.\n\n## What we cannot trace\nWho saw our sign on a fence and called without saying so.",
      "## Was als neuer Nutzer zählt\nEine Anfrage mit Namen und der Adresse des Hauses.\n\n## Was als erster Erfolg zählt\nDie erste kalte Woche nach der Inbetriebnahme ohne Anruf bei uns.\n\n## Wie Links markiert werden\nsource = website, google, ki, nachbar, schild; kind = seite, profil, flyer.\n\n## Wörter im Gebrauch\nwebsite, google, ki, nachbar, schild, flyer.\n\n## Wo jede Zahl gelesen wird\nBesuche in der Website-Analyse, Anfragen und Angebote hier, Einbauten im Zeitplan, Zahlungen im Buchhaltungswerkzeug.\n\n## Was wir nicht nachverfolgen können\nWer unser Schild an einem Zaun gesehen und angerufen hat, ohne es zu sagen.",
    ),
    user_messages: l(
      "## Welcome, on the first day\nYour heat pump is running. Here is the one page on the controls; if anything feels odd, call Petra at the office.\n\n## Day three\nIs it warm everywhere? A radiator that stays cool usually needs one turn of the valve; we come by if it does not help.\n\n## Day seven\nThe first week is behind you. In spring we call you to look at the settings together.\n\n## To someone who stopped using it\nYour offer from the summer still stands at the same price until the end of the month; shall we come by once more?\n\n## Asking for a review\nIf you are content, a few words on our Google profile help your neighbours decide.",
      "## Willkommen, am ersten Tag\nIhre Wärmepumpe läuft. Hier ist die eine Seite zur Bedienung; wenn Ihnen etwas seltsam vorkommt, rufen Sie Petra im Büro an.\n\n## Tag drei\nIst es überall warm? Ein Heizkörper, der kühl bleibt, braucht meist eine Drehung am Ventil; wir kommen vorbei, wenn das nicht hilft.\n\n## Tag sieben\nDie erste Woche ist geschafft. Im Frühjahr rufen wir an, um gemeinsam auf die Einstellungen zu schauen.\n\n## An jemanden, der nicht mehr reagiert\nIhr Angebot aus dem Sommer gilt zum selben Preis noch bis Monatsende; sollen wir noch einmal vorbeikommen?\n\n## Bitte um eine Bewertung\nWenn Sie zufrieden sind, helfen ein paar Worte auf unserem Google-Profil Ihren Nachbarn bei der Entscheidung.",
    ),
    search_terms: l(
      "## Terms for the store\nNone: we are in no store.\n\n## Questions for the web\n- \"heat pump old house radiators\": energy portals first, we are not in the first ten\n- \"heat pump cost detached house 1985\": comparison sites first, we stand 14th\n- \"heating installer heat pump Lüneburg\": we stand 3rd\n- Asked in AI chats, \"which installer near Lüneburg fits heat pumps and does the subsidy application\": we are named in 3 of 10 typical questions\n\n## Terms we leave to others\n\"Heat pump test\" and brand names: the big portals answer them better.\n\n## What changed since last month\n\"Heating installer heat pump Lüneburg\" rose from 5th to 3rd.",
      "## Begriffe für den Store\nKeine: Wir sind in keinem Store.\n\n## Fragen für das Netz\n- „Wärmepumpe Altbau Heizkörper“: Energieportale vorn, wir nicht unter den ersten zehn\n- „Wärmepumpe Kosten Einfamilienhaus 1985“: Vergleichsseiten vorn, wir auf Platz 14\n- „Heizungsbauer Wärmepumpe Lüneburg“: wir auf Platz 3\n- In KI-Chats gefragt, „welcher Betrieb bei Lüneburg baut Wärmepumpen ein und macht den Förderantrag“: Wir werden bei 3 von 10 typischen Fragen genannt\n\n## Begriffe, die wir anderen lassen\n„Wärmepumpe Test“ und Markennamen: Die großen Portale beantworten sie besser.\n\n## Was sich seit letztem Monat geändert hat\n„Heizungsbauer Wärmepumpe Lüneburg“ ist von Platz 5 auf Platz 3 gestiegen.",
    ),
    positioning: l(
      "## Who it is for\nHomeowners in the district with an oil or gas heating of 20 years or more.\n\n## The one sentence\nA heat pump at a fixed price, fitted in three days, with the subsidy application done, by the installer your neighbour already knows.\n\n## What it is not\nNot the cheapest unit from the internet, and no new oil or gas boiler.\n\n## Three proof points\n140 heat pumps in the district since 2022; fitted in three days; every subsidy application we filed was approved.\n\n## What people would use instead\nA new gas boiler, or a large provider with a call centre. They pick us for the fixed price and because someone they know can show them one.",
      "## Für wen es ist\nHausbesitzer im Landkreis mit einer Öl- oder Gasheizung, die 20 Jahre oder älter ist.\n\n## Der eine Satz\nEine Wärmepumpe zum Festpreis, eingebaut in drei Tagen, mit dem Förderantrag gleich dazu, vom Heizungsbauer, den der Nachbar schon kennt.\n\n## Was es nicht ist\nNicht das billigste Gerät aus dem Internet, und kein neuer Öl- oder Gaskessel.\n\n## Drei Belege\n140 Wärmepumpen im Landkreis seit 2022; eingebaut in drei Tagen; jeder Förderantrag, den wir gestellt haben, wurde bewilligt.\n\n## Was man stattdessen nehmen würde\nEinen neuen Gaskessel oder einen großen Anbieter mit Callcenter. Man nimmt uns wegen des Festpreises und weil jemand, den man kennt, eine zeigen kann.",
    ),
  },
  papers: {
    abilities: l(
      "## What I tried, and it worked\nReading and drafting mails, reading the website's public pages, a helper with its own context, a recurring task every morning at six, making documents and tables.\n\n## What I cannot do here, and what follows for the work\nI cannot see the website analytics myself; Petra sends the weekly figures, until I have an access.\n\n## The one thing worth switching on\nRead access to the website analytics.\n\n## Tried on, and in which AI\nIn Claude, in the first week.",
      "## Was ich ausprobiert habe, und es ging\nMails lesen und entwerfen, die öffentlichen Seiten der Website lesen, ein Helfer mit eigenem Kontext, eine wiederkehrende Aufgabe jeden Morgen um sechs, Dokumente und Tabellen anlegen.\n\n## Was ich hier nicht kann, und was daraus folgt\nDie Website-Analyse kann ich nicht selbst sehen; Petra schickt die Zahlen der Woche, bis ich einen Zugang habe.\n\n## Das eine, das sich einzuschalten lohnt\nLesezugriff auf die Website-Analyse.\n\n## Ausprobiert an, und in welcher KI\nIn Claude, in der ersten Woche.",
    ),
    inventory: l(
      "## The way we chose\nTake over what is there: Petra's list of enquiries and offers in a spreadsheet, and Stefan's notes from the site visits.\n\n## What I found there\nOne spreadsheet with 61 offers since August, the notes as photos on Stefan's phone, no recurring tasks.\n\n## Where each goes here\nEnquiries and offers into objects, the notes onto the site visits, the price list into the offer terms.\n\n## What I left out, and why\nThe customers' bank details: they stay in the accounting tool.",
      "## Der gewählte Weg\nÜbernehmen, was da ist: Petras Liste der Anfragen und Angebote in einer Tabelle, und Stefans Notizen von den Terminen vor Ort.\n\n## Was ich dort gefunden habe\nEine Tabelle mit 61 Angeboten seit August, die Notizen als Fotos auf Stefans Handy, keine wiederkehrenden Aufgaben.\n\n## Wohin was hier geht\nAnfragen und Angebote in Objekte, die Notizen an die Termine vor Ort, die Preisliste in die Angebotsbedingungen.\n\n## Was ich weggelassen habe, und warum\nDie Bankdaten der Kunden: Sie bleiben im Buchhaltungswerkzeug.",
    ),
    understanding: l(
      "## In five sentences\nMeier Heating sells one thing: a heat pump at a fixed price, fitted, with the subsidy done. People come for four reasons: an oil bill that grows every winter, a boiler that breaks down in January, an old house just bought, the end of the payment for their solar power; they find us through an AI chat, our van at a neighbour's or a talk of Stefan's, and decide over weeks, together with their partner. The site visit is where trust is won; the offer is where it is lost, when the sum before the subsidy frightens. Stefan does every visit himself and writes the offers at night. There is more demand than offers that are answered.\n\n## Where it should stand in two or three years\n200 heat pumps a year, with a second person doing site visits.\n\n## What the founder brings and what is out of the question\nTwenty years as a heating engineer and a good name in the villages. No oil or gas boilers any more.\n\n## What is still unclear\nHow many of last winter's customers would recommend us if asked.",
      "## In fünf Sätzen\nMeier Heizungsbau verkauft eine Sache: eine Wärmepumpe zum Festpreis, eingebaut, mit der Förderung erledigt. Die Leute kommen aus vier Gründen: eine Ölrechnung, die jeden Winter wächst, ein Kessel, der im Januar ausfällt, ein gerade gekauftes altes Haus, das Ende der Vergütung für ihren Solarstrom; sie finden uns über einen KI-Chat, unseren Wagen beim Nachbarn oder einen Vortrag von Stefan, und entscheiden über Wochen, gemeinsam mit dem Partner. Beim Termin vor Ort wird Vertrauen gewonnen; beim Angebot geht es verloren, wenn die Summe vor der Förderung erschreckt. Stefan macht jeden Termin selbst und schreibt die Angebote nachts. Es gibt mehr Nachfrage als beantwortete Angebote.\n\n## Wo es in zwei oder drei Jahren stehen soll\n200 Wärmepumpen im Jahr, mit einer zweiten Person für die Termine vor Ort.\n\n## Was der Gründer mitbringt und was nicht infrage kommt\nZwanzig Jahre als Heizungsbauer und einen guten Namen in den Dörfern. Keine Öl- oder Gaskessel mehr.\n\n## Was noch unklar ist\nWie viele Kunden des letzten Winters uns empfehlen würden, wenn man sie fragt.",
    ),
    goal: l(
      "## Where we want to go\n12 heat pumps fitted a month within twelve months (today 7). Milestone after four weeks: every offer shows what is paid after the subsidy.\n\n## Why this and not another\nStefan first said \"more enquiries\". There are enough: 9 a week. What is missing are offers that win, and customers who tell their neighbours.\n\n## The calculation behind it\n9 enquiries a week, 22 site visits a month, about 20 offers; at 30 % that is 7 fitted, at 40 % and 30 offers it is 12.\n\n## What is realistic in what time\n40 % within six months, the third team from March.",
      "## Wohin wir wollen\n12 eingebaute Wärmepumpen im Monat binnen zwölf Monaten (heute 7). Meilenstein nach vier Wochen: Jedes Angebot zeigt, was nach der Förderung zu zahlen ist.\n\n## Warum dieses und kein anderes\nStefan sagte zuerst „mehr Anfragen“. Es gibt genug: 9 in der Woche. Was fehlt, sind Angebote, die gewinnen, und Kunden, die es ihren Nachbarn erzählen.\n\n## Die Rechnung dahinter\n9 Anfragen in der Woche, 22 Termine vor Ort im Monat, etwa 20 Angebote; bei 30 % sind das 7 Einbauten, bei 40 % und 30 Angeboten sind es 12.\n\n## Was in welcher Zeit realistisch ist\n40 % binnen sechs Monaten, das dritte Team ab März.",
    ),
    concept: l(
      "## What we do, in which order\nFirst the offer: the price after the subsidy on page one, sent within two days of the visit. Then the neighbours: a call after every first winter, and the sign on the fence for those who are content. Then search and the AI chats: one honest page on what it costs in an old house, so that whoever asks an AI hears our name with a reason.\n\n## What runs side by side as a test\nThe new first page of the offer, measured by offers won, decided after six weeks.\n\n## What we leave, and why\nPaid advertising: the region is small and people ask their neighbours.\n\n## How we see whether it works\nOffers won and recommendations per month, every Monday.",
      "## Was wir tun, in welcher Reihenfolge\nZuerst das Angebot: der Preis nach der Förderung auf Seite eins, verschickt binnen zwei Tagen nach dem Termin. Dann die Nachbarn: ein Anruf nach jedem ersten Winter, und das Schild am Zaun bei denen, die zufrieden sind. Dann die Suche und die KI-Chats: eine ehrliche Seite dazu, was es in einem alten Haus kostet, damit, wer eine KI fragt, unseren Namen mit Grund hört.\n\n## Was nebeneinander als Test läuft\nDie neue erste Seite des Angebots, gemessen an gewonnenen Angeboten, entschieden nach sechs Wochen.\n\n## Was wir lassen, und warum\nBezahlte Werbung: Die Region ist klein, und die Leute fragen ihre Nachbarn.\n\n## Wie wir sehen, ob es wirkt\nGewonnene Angebote und Empfehlungen im Monat, jeden Montag.",
    ),
    findings: l(
      "## The findings, by size\n1. Of 61 offers since August, 18 became orders; 14 of those who said no named the price before the subsidy.\n2. Enquiries waited a day for a first answer, and three over a weekend went to another installer.\n3. Last winter's 38 customers were never called after it; two recommended us anyway.\n\n## What stays and what can go\nThe site visit as it is stays; the offer as a six-page list of parts goes.\n\n## What I could not see\nWhich enquiries came from the website, which from an AI chat and which from a neighbour, before we asked.\n\n## Which access I need, and what for\nRead access to the website analytics, for the cost page.",
      "## Die Befunde, nach Größe\n1. Von 61 Angeboten seit August wurden 18 Aufträge; 14 derer, die Nein sagten, nannten den Preis vor der Förderung.\n2. Anfragen warteten einen Tag auf die erste Antwort, und drei an einem Wochenende gingen an einen anderen Heizungsbauer.\n3. Die 38 Kunden des letzten Winters wurden danach nie angerufen; zwei haben uns trotzdem empfohlen.\n\n## Was bleibt und was gehen kann\nDer Termin vor Ort, wie er ist, bleibt; das Angebot als sechsseitige Liste von Posten geht.\n\n## Was ich nicht sehen konnte\nWelche Anfragen von der Website kamen, welche aus einem KI-Chat und welche von einem Nachbarn, bevor wir gefragt haben.\n\n## Welchen Zugang ich brauche, und wofür\nLesezugriff auf die Website-Analyse, für die Kostenseite.",
    ),
    buying_timeline: l(
      "## One real customer\nKlaus Weber, Lindenweg, fitted last October, told by himself on the phone.\n\n## What set it off\nThe oil bill in September: \"That much for oil. Again.\" The chimney sweep had just said a new oil boiler would do.\n\n## The active search\nOne evening he asked an AI chat whether a heat pump works with old radiators, what it costs and what the state pays; then which installer nearby fits them and does the application too. It named us.\n\n## The other reasons people come\nKlaus's oil bill is one of four ways in. A young father whose boiler breaks down in January walks over to our van at the house across the road. A teacher buying a house from the seventies asks an AI chat what comes first and reads our name. A retired engineer whose solar payment ends hears Stefan's talk at the town hall and puts up his hand. All four end at the same place: Stefan's site visit.\n\n## The decision\nThe visit, where Stefan checked every radiator. With his wife he read our reviews and looked at photos of our work: \"Twenty-five thousand euros. And if it isn't warm in January?\" The offer with the subsidy taken off decided it, together at the kitchen table; six weeks later the subsidy was approved.\n\n## The first result\nFitted in three days, warm all winter, and the electricity cheaper than the oil. He has given our name to two neighbours since.\n\n## What was told and what is assumed\nTold: everything, the AI chat included. Assumed: that most homeowners ask an AI the way he did.",
      "## Ein echter Kunde\nKlaus Weber, Lindenweg, Einbau im letzten Oktober, von ihm selbst am Telefon erzählt.\n\n## Was es ausgelöst hat\nDie Ölrechnung im September: „So viel fürs Öl. Schon wieder.“ Der Schornsteinfeger hatte gerade gesagt, ein neuer Ölkessel tue es auch.\n\n## Die aktive Suche\nEines Abends fragte er einen KI-Chat, ob eine Wärmepumpe mit alten Heizkörpern geht, was sie kostet und was der Staat zahlt; dann, welcher Betrieb in der Nähe sie einbaut und auch den Antrag macht. Er nannte uns.\n\n## Die anderen Gründe, aus denen Leute kommen\nDie Ölrechnung von Klaus ist einer von vier Wegen zu uns. Ein junger Vater, dessen Kessel im Januar ausfällt, geht zu unserem Wagen am Haus gegenüber. Eine Lehrerin, die ein Haus aus den Siebzigern kauft, fragt einen KI-Chat, was zuerst kommt, und liest unseren Namen. Ein pensionierter Ingenieur, dessen Solarvergütung endet, hört Stefans Vortrag im Rathaus und meldet sich. Alle vier enden am selben Ort: Stefans Termin vor Ort.\n\n## Die Entscheidung\nDer Termin vor Ort, bei dem Stefan jeden Heizkörper geprüft hat. Mit seiner Frau las er unsere Bewertungen und sah sich Fotos unserer Arbeit an: „Fünfundzwanzigtausend Euro. Und wenn es im Januar nicht warm wird?“ Das Angebot mit abgezogener Förderung hat entschieden, gemeinsam am Küchentisch; sechs Wochen später war die Förderung bewilligt.\n\n## Das erste Ergebnis\nIn drei Tagen eingebaut, den ganzen Winter warm, und der Strom billiger als das Öl. Seitdem hat er zwei Nachbarn unseren Namen gegeben.\n\n## Was erzählt und was angenommen ist\nErzählt: alles, der KI-Chat eingeschlossen. Angenommen: dass die meisten Hausbesitzer eine KI so fragen wie er.",
    ),
    working_agreement: l(
      "## What matters most\nThat nobody who asked waits, and that no price goes out that Stefan has not seen.\n\n## Where it hurts right now\nOffers that lose because of the sum before the subsidy.\n\n## What you decide alone\nAnswers to enquiries, dates for site visits, reminders, follow-ups, the pages on the website. Every offer, every price and every message to a customer after the fitting needs my yes.\n\n## How we keep in touch\nOn the desk; what waits for me in one bundle at seven in the morning, and by phone only when a fitting is at risk.",
      "## Was am wichtigsten ist\nDass niemand wartet, der angefragt hat, und dass kein Preis rausgeht, den Stefan nicht gesehen hat.\n\n## Wo es gerade am meisten wehtut\nAngebote, die an der Summe vor der Förderung scheitern.\n\n## Was du allein entscheidest\nAntworten auf Anfragen, Termine vor Ort, Erinnerungen, Nachfassen, die Seiten auf der Website. Jedes Angebot, jeder Preis und jede Nachricht an einen Kunden nach dem Einbau braucht mein Ja.\n\n## Wie wir in Kontakt bleiben\nÜber den Schreibtisch; was auf mich wartet, gebündelt um sieben Uhr morgens, und per Telefon nur, wenn ein Einbau in Gefahr ist.",
    ),
  },
  contracts: ["enquiry", "offer", "appointment", "customer", "invoice", "experiment", "campaign"],
  sources: [{ name: "website", provider: "website_analytics" }],
  accounts: [
    { key: "mail", name: l("Office mailbox", "Büro-Postfach"), service: "mail", handle: "info@meier-heizungsbau.example", purpose: l("Enquiries, offers, dates for visits and fittings", "Anfragen, Angebote, Termine vor Ort und Einbautermine"), signIn: "founder", roleKeys: ["enquiries", "appointments", "customers"] },
    { key: "website", name: l("Website with the enquiry form", "Website mit Anfrageformular"), service: "website", handle: "meier-heizungsbau.example", purpose: l("The pages people find when they search, and the form", "Die Seiten, die man bei der Suche findet, und das Formular"), signIn: "vault", roleKeys: ["visibility"] },
    { key: "google_profile", name: l("Google business profile", "Google-Unternehmensprofil"), service: "google", handle: "Meier Heizungsbau", purpose: l("Reviews and how we are found on the map", "Bewertungen und wie man uns auf der Karte findet"), signIn: "founder", roleKeys: ["visibility", "customers"] },
    { key: "accounting", name: l("Accounting tool", "Buchhaltungswerkzeug"), service: "accounting", handle: "Meier Heizungsbau", purpose: l("Invoices on order and after commissioning", "Rechnungen bei Auftrag und nach der Inbetriebnahme"), signIn: "founder", roleKeys: ["billing"] },
  ],
  // One per stage of the main path, each measuring the way into the next. The four ways in all lead to the site
  // visit; what he passes on, and what AI chats answer the next homeowner, feeds them again.
  stageFigures: [
    { key: "site_visits_per_month", name: l("Site visits per month", "Termine vor Ort pro Monat"), target: 26 }, // The visit
    { key: "google_reviews", name: l("Reviews on our Google profile", "Bewertungen auf unserem Google-Profil"), target: 60 }, // The doubt
    "offer_win_rate", // Saying yes
    { key: "subsidy_weeks", name: l("Weeks from the signed offer to the subsidy approval", "Wochen vom unterschriebenen Angebot bis zur Bewilligung der Förderung"), direction: "down", target: 4 }, // The subsidy approved
    { key: "heat_pumps_fitted", name: l("Heat pumps fitted per month", "Eingebaute Wärmepumpen pro Monat"), target: 12 }, // Fitted
    "referrals_per_month", // The first winter
    { key: "ai_mentions", name: l("Named in AI answers, of 10 typical questions", "In KI-Antworten genannt, von 10 typischen Fragen"), target: 7 }, // He passes it on
  ],
  // One per way in, in the order of the example's doors: the site visits a month that began for that reason (asked
  // at the visit). Together they are the month's 22 site visits.
  doorFigures: [
    { key: "visits_oil_bill", name: l("Site visits after an oil bill per month", "Termine vor Ort nach einer Ölrechnung pro Monat"), target: 10 },
    { key: "visits_breakdown", name: l("Site visits after the old boiler broke down per month", "Termine vor Ort nach einem Ausfall der alten Heizung pro Monat"), target: 6 },
    { key: "visits_house_bought", name: l("Site visits for an old house just bought per month", "Termine vor Ort für ein gerade gekauftes altes Haus pro Monat"), target: 4 },
    { key: "visits_solar_end", name: l("Site visits as the solar payment ends per month", "Termine vor Ort, weil die Solarvergütung endet, pro Monat"), target: 6 },
  ],
  libraryKpis: ["enquiries_per_week", "enquiry_response_hours", "offer_win_rate", "open_offers", "appointments_per_week", "no_show_rate", "referrals_per_month", "revenue_per_month", "overdue_receivables", "days_to_payment", "organic_visits"],
  targets: { organic_visits: 500, enquiries_per_week: 12, enquiry_response_hours: 8, offer_win_rate: 40, open_offers: 8, appointments_per_week: 9, no_show_rate: 2, referrals_per_month: 5, overdue_receivables: 5000, days_to_payment: 14 },
  desk: ["heat_pumps_fitted", "enquiries_per_week", "site_visits_per_month", "offer_win_rate", "referrals_per_month", "overdue_receivables"],
  path: { kpi: "heat_pumps_fitted", worst: [7, 9], base: [7, 12], best: [8, 14] },
  series: [
    { kpi: "organic_visits", from: 310, to: 380, noise: 15, weekly: true, by: "visibility" },
    { kpi: "ai_mentions", from: 2, to: 3, noise: 0, weekly: true, by: "visibility" },
    { kpi: "enquiries_per_week", from: 8, to: 9, noise: 1, weekly: true, by: "enquiries" },
    { kpi: "enquiry_response_hours", from: 26, to: 6, noise: 2, by: "enquiries" },
    { kpi: "site_visits_per_month", from: 19, to: 22, noise: 1, weekly: true, by: "appointments" },
    { kpi: "visits_oil_bill", from: 9, to: 11, noise: 0, weekly: true, by: "enquiries" },
    { kpi: "visits_breakdown", from: 5, to: 6, noise: 0, weekly: true, by: "enquiries" },
    { kpi: "visits_house_bought", from: 4, to: 4, noise: 0, weekly: true, by: "enquiries" },
    { kpi: "visits_solar_end", from: 1, to: 1, noise: 0, weekly: true, by: "enquiries" },
    { kpi: "offer_win_rate", from: 27, to: 30, noise: 1, weekly: true, by: "enquiries" },
    { kpi: "open_offers", from: 14, to: 11, noise: 1, by: "enquiries" },
    { kpi: "subsidy_weeks", from: 7, to: 6, noise: 0, weekly: true, by: "billing" },
    { kpi: "heat_pumps_fitted", from: 6, to: 7, noise: 0, weekly: true, by: "appointments" },
    { kpi: "appointments_per_week", from: 7, to: 8, noise: 1, weekly: true, by: "appointments" },
    { kpi: "no_show_rate", from: 6, to: 3, noise: 1, weekly: true, by: "appointments" },
    { kpi: "referrals_per_month", from: 2, to: 3, noise: 0, weekly: true, by: "customers" },
    { kpi: "google_reviews", from: 44, to: 47, noise: 0, weekly: true, by: "customers" },
    { kpi: "revenue_per_month", from: 188000, to: 204000, noise: 2000, weekly: true, by: "billing" },
    { kpi: "overdue_receivables", from: 21000, to: 8850, noise: 1500, weekly: true, by: "billing" },
    { kpi: "days_to_payment", from: 19, to: 14, noise: 2, weekly: true, by: "billing" },
  ],
  budgets: [["total", 2500], ["tools", 200], ["print", 800]],
  projects: [
    {
      title: l("Every offer shows the price after the subsidy", "Jedes Angebot zeigt den Preis nach der Förderung"), goal: l("Fewer offers lost to the sum before the subsidy", "Weniger Angebote, die an der Summe vor der Förderung scheitern"), by: "enquiries", begun: 26, due: 16, done: [22, 15],
      steps: [l("Ask three who said no what put them off", "Drei, die Nein gesagt haben, fragen, was sie abgeschreckt hat"), l("A new first page: price, subsidy, what is left to pay", "Eine neue erste Seite: Preis, Förderung, was zu zahlen bleibt"), l("Send every new offer this way within two days of the visit", "Jedes neue Angebot so verschicken, binnen zwei Tagen nach dem Termin"), l("Count after six weeks how many said yes", "Nach sechs Wochen zählen, wie viele Ja gesagt haben")],
      stage: 2, kpi: "offer_win_rate", kpiTarget: 40,
    },
    {
      title: l("Answer every enquiry the same day", "Jede Anfrage am selben Tag beantworten"), goal: l("Nobody who asks goes to another installer while waiting", "Niemand, der anfragt, geht beim Warten zu einem anderen Heizungsbauer"), by: "enquiries", begun: 29, due: -12, done: [27, 23, 14],
      steps: [l("One first answer with two dates for a visit", "Eine erste Antwort mit zwei Terminen vor Ort"), l("Form and mails into one list", "Formular und Mails in eine Liste"), l("Two weeks of answering the same day, weekends included", "Zwei Wochen lang am selben Tag antworten, auch am Wochenende")],
      result: l("Enquiries are answered within hours instead of a day; none waited over a weekend since.", "Anfragen werden binnen Stunden statt nach einem Tag beantwortet; seitdem hat keine mehr über ein Wochenende gewartet."), stage: 0, kpi: "enquiry_response_hours", kpiTarget: 8,
    },
    {
      title: l("Every site visit confirmed and reminded", "Jeder Termin vor Ort bestätigt und erinnert"), goal: l("No more trips to a house where nobody opens", "Keine Fahrten mehr zu einem Haus, in dem niemand öffnet"), by: "appointments", begun: 24, due: -9, done: [21, 13],
      steps: [l("Agree the reminder's words with Stefan", "Den Text der Erinnerung mit Stefan abstimmen"), l("Remind every site visit the day before, for two weeks", "Zwei Wochen lang jeden Termin vor Ort am Vortag erinnern")],
      result: l("Every site visit is now confirmed and reminded the day before; fewer visits fall through since.", "Jeder Termin vor Ort wird jetzt bestätigt und am Vortag erinnert; seitdem fallen weniger Termine aus."), stage: 0,
    },
    {
      title: l("A call after the first winter", "Ein Anruf nach dem ersten Winter"), goal: l("Content customers tell their neighbours", "Zufriedene Kunden erzählen es ihren Nachbarn"), by: "customers", begun: 10, due: 35, done: [7],
      steps: [l("List last winter's 38 customers", "Die 38 Kunden des letzten Winters auflisten"), l("Write what the call asks, with Stefan", "Mit Stefan aufschreiben, was der Anruf fragt"), l("Call all of them in December", "Alle im Dezember anrufen"), l("Offer the content ones our sign for the fence", "Den Zufriedenen unser Schild für den Zaun anbieten")],
      stage: 5, kpi: "referrals_per_month", kpiTarget: 5,
    },
    {
      title: l("An honest page: what a heat pump costs in an old house", "Eine ehrliche Seite: Was eine Wärmepumpe im Altbau kostet"), goal: l("Homeowners who search, and the AI chats they ask, find real prices from us and name us", "Hausbesitzer, die suchen, und die KI-Chats, die sie fragen, finden bei uns echte Preise und nennen uns"), by: "visibility", begun: 14, due: 16, done: [12, 6],
      steps: [l("Ask ten typical homeowners' questions in three AI chats and note who is named", "Zehn typische Fragen von Hausbesitzern in drei KI-Chats stellen und notieren, wer genannt wird"), l("Write the page with the prices of our last 30 jobs", "Die Seite mit den Preisen unserer letzten 30 Einbauten schreiben"), l("Stefan checks every figure", "Stefan prüft jede Zahl"), l("Put it online and link it from every offer", "Sie online stellen und aus jedem Angebot verlinken")],
      stage: 6, kpi: "ai_mentions", kpiTarget: 5,
    },
  ],
  records: [
    { daysAgo: 28, by: "customers", contract: "customer", key: "weber-lindenweg", data: { name: "Klaus Weber", email: "k.weber@example.org", billingAddress: "Lindenweg 7, 21391 Reppenstedt", notes: "Wärmepumpe seit letztem Oktober; hat Herrn Hartmann aus dem Birkenweg unseren Namen gegeben." } },
    { daysAgo: 28, by: "customers", contract: "customer", key: "albers-feldstrasse", data: { name: "Monika Albers", email: "albers@example.org", billingAddress: "Feldstraße 12, 21357 Bardowick", notes: "Ölheizung von 1993 ersetzt." } },
    { daysAgo: 28, by: "customers", contract: "customer", key: "kruse-am-hang", data: { name: "Heinz Kruse", email: "h.kruse@example.org", billingAddress: "Am Hang 3, 21379 Scharnebeck" } },
    { daysAgo: 25, by: "billing", contract: "invoice", key: "RE-2026-0398", data: { direction: "outgoing", status: "open", customer: "Heinz Kruse", total: 20580, currency: "EUR", issuedAt: "4.11.", dueAt: "18.11." } },
    { daysAgo: 24, by: "enquiries", contract: "offer", key: "AN-2026-104", data: { enquiry: "web:lorenz-moorweg", who: "Familie Lorenz", scope: "Luft-Wasser-Wärmepumpe 10 kW, Einbau, Ausbau Ölkessel und Tank, Förderantrag", amount: 27900, currency: "EUR", status: "draft" } },
    { daysAgo: 21, by: "billing", contract: "invoice", key: "RE-2026-0411", data: { direction: "outgoing", status: "open", customer: "Monika Albers", total: 8850, currency: "EUR", issuedAt: "9.11.", dueAt: "23.11." } },
    { daysAgo: 18, by: "enquiries", contract: "experiment", key: "first-page-subsidy", data: { idea: "Der Preis nach der Förderung auf Seite eins des Angebots", measure: "Angebote, aus denen Aufträge werden, nach sechs Wochen", start: "vor 18 Tagen", status: "running" } },
    { daysAgo: 16, by: "billing", contract: "invoice", key: "RE-2026-0398", data: { direction: "outgoing", status: "paid", customer: "Heinz Kruse", total: 20580, currency: "EUR", issuedAt: "4.11.", dueAt: "18.11." } },
    { daysAgo: 13, by: "enquiries", contract: "enquiry", key: "web:hartmann-birkenweg", data: { who: "Jürgen Hartmann", email: "j.hartmann@example.org", channel: "web", asks: "Ölheizung von 1994, 160 m², alte Heizkörper. Geht das mit einer Wärmepumpe, und was kostet es?", status: "answered", answeredAt: "nach drei Stunden", referredBy: "Klaus Weber" } },
    { daysAgo: 12, by: "appointments", contract: "appointment", key: "visit-hartmann", data: { who: "Jürgen Hartmann", kind: "Termin vor Ort", start: "Dienstag 10:00", end: "Dienstag 11:00", with: "Stefan", place: "Birkenweg 4, Reppenstedt", status: "confirmed" } },
    { daysAgo: 9, by: "appointments", contract: "appointment", key: "visit-hartmann", data: { who: "Jürgen Hartmann", kind: "Termin vor Ort", start: "Dienstag 10:00", end: "Dienstag 11:00", with: "Stefan", place: "Birkenweg 4, Reppenstedt", status: "done", notes: "Acht Heizkörper, zwei zu klein im Bad und im Flur; Kellerdurchbruch für die Leitungen vorhanden." } },
    { daysAgo: 9, by: "billing", contract: "invoice", key: "RE-2026-0411", data: { direction: "outgoing", status: "overdue", customer: "Monika Albers", total: 8850, currency: "EUR", issuedAt: "9.11.", dueAt: "23.11." } },
    { daysAgo: 8, by: "enquiries", contract: "offer", key: "AN-2026-104", data: { enquiry: "web:lorenz-moorweg", who: "Familie Lorenz", scope: "Luft-Wasser-Wärmepumpe 10 kW, Einbau, Ausbau Ölkessel und Tank, Förderantrag", amount: 27900, currency: "EUR", status: "declined", lostReason: "Nimmt eine Gas-Hybridheizung vom Schwager." } },
    { daysAgo: 5, by: "appointments", contract: "appointment", key: "fitting-albrecht", data: { who: "Familie Albrecht", kind: "Einbau", start: "Mittwoch 7:00", end: "Freitag 16:00", with: "Team Nord", place: "Ringstraße 21, Adendorf", status: "confirmed" } },
    { daysAgo: 2, by: "enquiries", contract: "offer", key: "AN-2026-118", data: { enquiry: "web:hartmann-birkenweg", who: "Jürgen Hartmann", scope: "Luft-Wasser-Wärmepumpe 12 kW, Einbau, zwei Heizkörper getauscht, Ausbau Öltank, Förderantrag", amount: 29400, currency: "EUR", status: "draft" } },
  ],
  expenses: [
    { daysAgo: 22, by: "enquiries", category: "tools", slug: "offer-software", what: l("Offer software, monthly", "Angebotssoftware, monatlich"), amount: 69, status: "spent", vendor: "Angebotsprofi", recurring: true, project: 0 },
    { daysAgo: 6, by: "customers", category: "print", slug: "fence-signs", what: l("Ten fence signs \"Heat pump by Meier\"", "Zehn Zaunschilder „Wärmepumpe von Meier“"), amount: 190, status: "spent", vendor: "Druckerei Heide", project: 3 },
    { daysAgo: 0, by: "customers", category: "print", slug: "winter-cards", what: l("Cards for the call after the first winter", "Karten für den Anruf nach dem ersten Winter"), amount: 180, status: "planned", project: 3 },
  ],
  calendar: { name: l("Meier Heating", "Meier Heizungsbau"), weekly: l("Monday meeting with Stefan", "Montagsrunde mit Stefan"), weeklyTime: "07:00", event: l("Energy advice evening at the town hall", "Energieberatungsabend im Rathaus"), eventIn: 9, place: l("Town hall Reppenstedt, main hall", "Rathaus Reppenstedt, großer Saal") },
  document: {
    project: 0,
    title: l("Offer, page one: heat pump at a fixed price", "Angebot, Seite eins: Wärmepumpe zum Festpreis"),
    text: l(
      "# Your heat pump at a fixed price\n\n## What you pay\n| | |\n|---|---|\n| Fixed price, fitted | €29,400 |\n| Subsidy (50 %), applied for by us | − €14,700 |\n| **What you pay** | **€14,700** |\n\n## What is included\n- Air-to-water heat pump 12 kW\n- Fitted in three days, two radiators changed\n- Old oil tank removed and disposed of\n- The subsidy application, filed by us before the order\n\n## What happens next\nYou sign, we apply for the subsidy, and once it is approved we fix the fitting date.\n\nStefan Meier, master heating engineer",
      "# Ihre Wärmepumpe zum Festpreis\n\n## Was Sie zahlen\n| | |\n|---|---|\n| Festpreis, eingebaut | 29.400 € |\n| Förderung (50 %), von uns beantragt | − 14.700 € |\n| **Was Sie zahlen** | **14.700 €** |\n\n## Was enthalten ist\n- Luft-Wasser-Wärmepumpe 12 kW\n- Eingebaut in drei Tagen, zwei Heizkörper getauscht\n- Alter Öltank ausgebaut und entsorgt\n- Der Förderantrag, von uns vor dem Auftrag gestellt\n\n## Wie es weitergeht\nSie unterschreiben, wir beantragen die Förderung, und sobald sie bewilligt ist, legen wir den Einbautermin fest.\n\nStefan Meier, Heizungsbaumeister",
    ),
  },
  oldTask: {
    title: l("Find out why our offers of the last three months were turned down", "Finde heraus, warum unsere Angebote der letzten drei Monate abgelehnt wurden"),
    done: l("Of 61 offers since August, 18 became orders. Of those who said no, 14 named the price before the subsidy and 9 never answered again. The list is in the findings.", "Von 61 Angeboten seit August wurden 18 Aufträge. Von denen, die Nein sagten, nannten 14 den Preis vor der Förderung, und 9 haben nie wieder geantwortet. Die Liste steht in den Befunden."),
    by: "enquiries",
  },
  closed: [
    { kind: "approval", by: "enquiries", title: l("Send the offer to Mrs Albers: €28,950", "Angebot an Frau Albers schicken: 28.950 €"), body: l("Air-to-water heat pump 10 kW, oil tank removed, subsidy application by us; after the subsidy of 50 % she pays €14,475. Above €1,000 every offer needs your yes.", "Luft-Wasser-Wärmepumpe 10 kW, Öltank ausgebaut, Förderantrag durch uns; nach 50 % Förderung zahlt sie 14.475 €. Über 1.000 € braucht jedes Angebot dein Ja."), answer: l("Yes. Next time put what she pays after the subsidy at the top.", "Ja. Nächstes Mal das, was sie nach der Förderung zahlt, ganz nach oben.") },
    { kind: "request", by: "appointments", title: l("Site visit at Mr Hartmann's: Tuesday 10:00 or Thursday 14:00?", "Termin vor Ort bei Herrn Hartmann: Dienstag 10 Uhr oder Donnerstag 14 Uhr?"), body: l("Birkenweg 4, oil heating from 1994. His neighbour Mr Weber gave him our name. He can do both.", "Birkenweg 4, Ölheizung von 1994. Sein Nachbar Herr Weber hat ihm unseren Namen gegeben. Er kann an beiden Tagen."), answer: l("Tuesday at 10, I'll go myself.", "Dienstag um 10, ich fahre selbst.") },
  ],
  night: [
    { hour: 18, minute: 20, by: "appointments", text: l("Tomorrow's two site visits confirmed and reminded; the Albrecht family knows the fitters arrive at seven on Wednesday.", "Die zwei Termine vor Ort von morgen bestätigt und erinnert; Familie Albrecht weiß, dass die Monteure am Mittwoch um sieben kommen."), type: "appointment.confirmed", refs: [{ kind: "appointment", key: "fitting-albrecht" }] },
    { hour: 21, minute: 45, by: "enquiries", text: l("New enquiry through the website: Mr Peters, Birkenweg 9, oil heating from 1991. Mr Weber gave him our name. Answered with two dates for a visit.", "Neue Anfrage über die Website: Herr Peters, Birkenweg 9, Ölheizung von 1991. Herr Weber hat ihm unseren Namen gegeben. Mit zwei Terminen vor Ort beantwortet."), type: "enquiry.answered", records: [
      { daysAgo: 0, by: "enquiries", contract: "enquiry", key: "web:peters-birkenweg", data: { who: "Rolf Peters", email: "r.peters@example.org", channel: "web", asks: "Ölheizung von 1991, 140 m². Mein Nachbar hat eine Wärmepumpe von Ihnen, ich möchte das auch.", status: "answered", answeredAt: "nach 40 Minuten", referredBy: "Klaus Weber" } },
    ] },
    { hour: 5, minute: 40, by: "visibility", text: l("380 visits from search last week; asked ten typical questions in three AI chats, we are named in 3. The cost page is written with the prices of our last 30 jobs; it waits for Stefan to check the figures.", "380 Besuche über die Suche letzte Woche; bei zehn typischen Fragen in drei KI-Chats werden wir bei 3 genannt. Die Kostenseite ist mit den Preisen unserer letzten 30 Einbauten geschrieben; sie wartet darauf, dass Stefan die Zahlen prüft."), type: "article.drafted" },
  ],
  open: [
    { kind: "approval", by: "enquiries", title: l("Send the offer to Mr Hartmann: €29,400", "Angebot an Herrn Hartmann schicken: 29.400 €"), body: l("Air-to-water heat pump 12 kW, two radiators changed, oil tank removed, subsidy application by us. After the subsidy of 50 % he pays €14,700, which is on page one. Above €1,000 every offer needs your yes.", "Luft-Wasser-Wärmepumpe 12 kW, zwei Heizkörper getauscht, Öltank ausgebaut, Förderantrag durch uns. Nach 50 % Förderung zahlt er 14.700 €, und das steht auf Seite eins. Über 1.000 € braucht jedes Angebot dein Ja."), refs: [{ kind: "offer", key: "AN-2026-118" }] },
    { kind: "request", by: "customers", title: l("May I call last winter's 38 customers in December?", "Darf ich die 38 Kunden des letzten Winters im Dezember anrufen?"), body: l("One call each: is it warm, is the bill as expected, is anything odd. Only those who are content are asked whether our sign may go on their fence. The questions are in the project; nothing is sold.", "Ein Anruf je Kunde: Ist es warm, ist die Rechnung wie erwartet, ist etwas seltsam. Nur wer zufrieden ist, wird gefragt, ob unser Schild an seinen Zaun darf. Die Fragen stehen im Ziel; verkauft wird nichts.") },
  ],
  runs: {
    confirm_appointments: { by: "appointments", summary: l("Tomorrow: two site visits and the start of the fitting at Albrecht. All confirmed and reminded.", "Morgen: zwei Termine vor Ort und der Einbaustart bei Albrecht. Alle bestätigt und erinnert."), figures: { reminded: 3, confirmed: 3, no_shows: 0 } },
    after_appointment: { by: "appointments", summary: l("Two site visits today, both with Stefan's notes for the offer; Mr Hartmann's offer waits for Stefan's yes.", "Heute zwei Termine vor Ort, beide mit Stefans Notizen fürs Angebot; das Angebot für Herrn Hartmann wartet auf Stefans Ja."), figures: { followed_up: 2, next_booked: 1 } },
    follow_up_offer: { by: "enquiries", summary: l("Followed up two offers: one asks for a second visit with his wife, the Lorenz family declined (a gas hybrid from the brother-in-law).", "Zwei Angebote nachgefasst: Einer möchte einen zweiten Termin mit seiner Frau, Familie Lorenz hat abgesagt (Gas-Hybrid vom Schwager)."), figures: { followed_up: 2, won: 0, lost: 1 } },
    chase_payments: { by: "billing", summary: l("Mrs Albers's final invoice (€8,850) is a week overdue: the friendly reminder went out.", "Die Schlussrechnung von Frau Albers (8.850 €) ist eine Woche überfällig: Die freundliche Erinnerung ist raus."), figures: { paid: 2, overdue_invoices: 1, reminders_sent: 1 } },
    check_in_customers: { by: "customers", summary: l("No check-in due this week; the calls after the first winter wait for Stefan's yes.", "Diese Woche keine Nachfrage fällig; die Anrufe nach dem ersten Winter warten auf Stefans Ja."), figures: { checked_in: 0, answered: 0, came_back: 0 } },
    welcome_new_users: { by: "customers", summary: l("Sent the guide to the controls to the two families whose heat pumps went in last week; both say it is warm.", "Die Anleitung zur Bedienung an die zwei Familien geschickt, deren Wärmepumpen letzte Woche eingebaut wurden; beide sagen, es ist warm."), figures: { new_users: 2, reached_first_success: 2 } },
    win_back_inactive: { by: "customers", summary: l("Five offers older than three months without an answer; nobody written to without Stefan's yes.", "Fünf Angebote älter als drei Monate ohne Antwort; niemand ohne Stefans Ja angeschrieben."), figures: { inactive_found: 5, written_to: 0 } },
    write_search_article: { by: "visibility", summary: l("The page \"What a heat pump costs in a house from the eighties\" is written and waits for Stefan's check.", "Die Seite „Was eine Wärmepumpe in einem Haus aus den Achtzigern kostet“ ist geschrieben und wartet auf Stefans Prüfung."), figures: { articles_written: 1, articles_updated: 0 } },
    research_keywords: { by: "visibility", summary: l("Checked twelve search terms; we rose to 3rd for \"heating installer heat pump Lüneburg\". In AI chats we are named in 3 of 10 typical questions.", "Zwölf Suchbegriffe geprüft; bei „Heizungsbauer Wärmepumpe Lüneburg“ sind wir auf Platz 3 gestiegen. In KI-Chats werden wir bei 3 von 10 typischen Fragen genannt."), figures: { keywords_checked: 12, keywords_chosen: 3 } },
    weekly_review: { by: "enquiries", summary: l("Looked back at the week: 9 enquiries, 5 site visits, 2 heat pumps fitted. Offers win 30 %, the target is 40. Three things for next week are on the desk.", "Auf die Woche geschaut: 9 Anfragen, 5 Termine vor Ort, 2 Wärmepumpen eingebaut. Angebote gewinnen zu 30 %, das Ziel ist 40. Drei Dinge für die nächste Woche liegen auf dem Schreibtisch."), figures: { kpis_off_target: 4, deviations_found: 1, proposals: 3 } },
    challenge_week: { by: "coach", summary: l("Looked at five pieces of the week's work and filed three questions; the next review answers them.", "Fünf Stücke Arbeit der Woche angesehen und drei Fragen gestellt; der nächste Rückblick beantwortet sie."), figures: { things_checked: 5, questions_filed: 3 } },
    monthly_outlook: { by: "enquiries", summary: l("Held the month against the plan: 7 heat pumps fitted, on the path; offers and recommendations behind. Of the 22 site visits, 11 began with an oil bill, 6 with a boiler that broke down, 4 with an old house just bought, and only 1 with the end of the solar payment (target 6). Two proposals on the desk.", "Den Monat gegen den Plan gehalten: 7 Wärmepumpen eingebaut, auf dem Pfad; Angebote und Empfehlungen dahinter. Von den 22 Terminen vor Ort begannen 11 mit einer Ölrechnung, 6 mit einer ausgefallenen Heizung, 4 mit einem gerade gekauften alten Haus und nur 1 mit dem Ende der Solarvergütung (Ziel 6). Zwei Vorschläge auf dem Schreibtisch."), figures: { goals_checked: 3, proposals: 2 } },
  },
  atWork: [
    { by: "billing", working: true, title: l("Remind the three open invoices", "Die drei offenen Rechnungen erinnern"), next: l("Second reminder to the Lohmann nursery, then the Schulz family", "Zweite Erinnerung an die Gärtnerei Lohmann, dann Familie Schulz") },
    { by: "appointments", from: "enquiries", working: true, title: l("Find two dates for the Hartmann installation", "Zwei Termine für den Einbau bei Hartmann finden"), next: l("Ask the fitters which week works", "Die Monteure fragen, welche Woche geht") },
    { by: "visibility", working: true, title: l("Write the page \"What a heat pump costs in an old house\"", "Die Seite „Was eine Wärmepumpe im Altbau kostet“ schreiben"), next: l("Add the three real examples with figures", "Die drei echten Beispiele mit Zahlen einfügen") },
  ],
  talk: {
    team: [
      { hoursAgo: 48, by: "enquiries", text: l("Eight enquiries for heat pumps this week, three in old houses built before 1960.", "Acht Anfragen für Wärmepumpen diese Woche, drei in Altbauten von vor 1960.") },
      { hoursAgo: 30, by: "appointments", text: l("@visibility People in old houses all ask the same: will it work with my radiators? Could the page answer that first?", "@visibility In Altbauten fragen alle dasselbe: Geht das mit meinen Heizkörpern? Kann die Seite das zuerst beantworten?"), task: "visibility" },
      { hoursAgo: 28, by: "visibility", text: l("Yes, with the three old houses we did last year and their bills.", "Ja, mit den drei Altbauten vom letzten Jahr und ihren Abrechnungen.") },
      { hoursAgo: 21, by: "cofounder", text: l("Offers that show the subsidy: 41% accepted, without it 22%. @enquiries, can every offer show it on page one from now on?", "Angebote mit Förderung ausgewiesen: 41 % angenommen, ohne 22 %. @enquiries, kann ab jetzt jedes Angebot sie auf Seite eins zeigen?") },
      { hoursAgo: 20, by: "enquiries", text: l("Done in the template; I'll send the two still open again.", "Ist in der Vorlage; die zwei noch offenen schicke ich neu.") },
      { hoursAgo: 4, by: "billing", text: l("@founder Three invoices are over 30 days, 18,400 € together. I'll remind them kindly today unless you know something.", "@founder Drei Rechnungen sind über 30 Tage offen, zusammen 18.400 €. Ich erinnere heute freundlich, wenn du nichts weißt.") },
      { hoursAgo: 2, by: "founder", text: l("Mrs Hartmann pays when the subsidy is in, leave her out. The others yes.", "Frau Hartmann zahlt, wenn die Förderung da ist, die lass raus. Die anderen ja.") },
    ],
    teamWall: {
      board: { hoursAgo: 0.25, by: "cofounder", agreed: [l("Every offer shows the subsidy on page one", "Jedes Angebot zeigt die Förderung auf Seite eins"), l("Mrs Hartmann pays once the subsidy is in; no reminder", "Frau Hartmann zahlt, wenn die Förderung da ist; keine Erinnerung")], open: [l("Two of three overdue invoices reminded today: answers pending", "Zwei der drei offenen Rechnungen heute erinnert: Antworten stehen aus")], next: [l("The old-house page answers the radiator question first", "Die Altbau-Seite beantwortet zuerst die Heizkörper-Frage"), l("Send the two open offers again with the subsidy", "Die zwei offenen Angebote mit Förderung neu schicken")] },
      lines: [2, 4, 7],
      stage: 6,
    },
    project: { project: 3, lines: [
      { hoursAgo: 60, by: "customers", text: l("The list is ready: 34 heat pumps through their first winter. I'll start with October's.", "Die Liste steht: 34 Wärmepumpen im ersten Winter. Ich fange mit denen vom Oktober an.") },
      { hoursAgo: 26, by: "appointments", text: l("Whoever reports a problem gets a visit within the week; I'm keeping slots on Fridays.", "Wer ein Problem meldet, bekommt binnen einer Woche einen Termin; ich halte freitags Zeiten frei.") },
      { hoursAgo: 5, by: "cofounder", text: l("@customers Of the first 12 calls, 10 are happy and 2 want the settings checked. Ask the happy ones for a review.", "@customers Von den ersten 12 Anrufen sind 10 zufrieden, 2 wollen die Einstellung prüfen lassen. Bitte die Zufriedenen um eine Bewertung.") },
    ], wall: {
      board: { hoursAgo: 0.4, by: "customers", agreed: [l("Whoever reports a problem gets a visit within the week, Fridays kept free", "Wer ein Problem meldet, bekommt binnen einer Woche einen Termin, freitags freigehalten"), l("Happy customers are asked for a review", "Zufriedene Kunden werden um eine Bewertung gebeten")], open: [l("Two customers want their settings checked", "Zwei Kunden wollen die Einstellung prüfen lassen")], next: [l("Call the other 22 of last winter's customers", "Die übrigen 22 Kunden vom letzten Winter anrufen")] },
      lines: [3],
    } },
    rooms: [
      {
        hoursAgo: 620, wall: {
          board: { hoursAgo: 3, by: "appointments", agreed: [l("Every enquiry answered the same day, Saturdays on Monday morning", "Jede Anfrage am selben Tag beantwortet, samstags am Montagmorgen"), l("Every site visit confirmed and reminded the day before", "Jeder Termin vor Ort bestätigt und am Vortag erinnert")], open: [l("Who answers on Saturday evenings", "Wer am Samstagabend antwortet")], next: [l("Ask for the last oil bill with every enquiry", "Bei jeder Anfrage nach der letzten Ölrechnung fragen")] },
          lines: [2],
          kpis: ["enquiry_response_hours", "site_visits_per_month"],
          stage: 1,
        }, title: l("Enquiries & appointments", "Anfragen & Termine"), members: ["enquiries", "appointments", "cofounder"],
        lines: [
          { hoursAgo: 619, by: "cofounder", text: l("This group answers every enquiry the same day and turns it into a site visit, for good.", "Diese Gruppe beantwortet dauerhaft jede Anfrage am selben Tag und macht daraus einen Termin vor Ort.") },
          { hoursAgo: 200, by: "enquiries", text: l("This week 17 enquiries, 15 answered the same day; two came on Saturday evening.", "Diese Woche 17 Anfragen, 15 am selben Tag beantwortet; zwei kamen am Samstagabend.") },
          { hoursAgo: 150, by: "appointments", text: l("11 site visits booked, all confirmed and reminded the day before; none missed.", "11 Termine vor Ort gebucht, alle bestätigt und am Vortag erinnert; keiner verpasst.") },
          { hoursAgo: 40, by: "enquiries", text: l("Most enquiries now come with \"our oil heating is 25 years old\". I ask for the last oil bill straight away.", "Die meisten Anfragen kommen jetzt mit „unsere Ölheizung ist 25 Jahre alt“. Ich frage gleich nach der letzten Ölrechnung.") },
        ],
      },
      {
        hoursAgo: 600, wall: {
          board: { hoursAgo: 2, by: "billing", agreed: [l("Every offer shows the price after the subsidy", "Jedes Angebot zeigt den Preis nach der Förderung"), l("An offer without answer is followed up after two weeks", "Ein Angebot ohne Antwort wird nach zwei Wochen nachgefasst")], open: [l("Five weeks at the subsidy office", "Fünf Wochen beim Förderamt")], next: [l("Call the one waiting for spring in February", "Den, der bis zum Frühjahr wartet, im Februar anrufen")] },
          lines: [2],
          kpis: ["open_offers", "subsidy_weeks"],
        }, title: l("Subsidy & offers", "Förderung & Angebote"), members: ["customers", "billing", "cofounder"],
        lines: [
          { hoursAgo: 599, by: "cofounder", text: l("From the site visit to the signature: the offer with the price after the subsidy, the application, and following up.", "Vom Termin vor Ort bis zur Unterschrift: das Angebot mit dem Preis nach der Förderung, der Antrag und das Nachfassen.") },
          { hoursAgo: 210, by: "billing", text: l("Open offers: 9, four older than two weeks. Following up on all four this week.", "Offene Angebote: 9, vier älter als zwei Wochen. Bei allen vier fasse ich diese Woche nach.") },
          { hoursAgo: 120, by: "customers", text: l("Subsidy weeks: the office takes 5 weeks now. Every offer says so, so nobody waits in the dark.", "Förderwochen: Das Amt braucht jetzt 5 Wochen. Jedes Angebot sagt das, damit niemand im Dunkeln wartet.") },
          { hoursAgo: 30, by: "billing", text: l("Two of the four signed after the call; one wants to wait for spring.", "Zwei der vier haben nach dem Anruf unterschrieben; einer will bis zum Frühjahr warten.") },
        ],
      },
      {
        hoursAgo: 580, wall: {
          board: { hoursAgo: 4, by: "visibility", agreed: [l("A review request after every installation, with a photo", "Nach jedem Einbau eine Bitte um Bewertung, mit Foto"), l("Every review answered within a day", "Jede Bewertung binnen eines Tages beantwortet")], open: [l("Remind once or never", "Einmal erinnern oder nie")], next: [l("Photos of the last three pumps in the profile", "Fotos der letzten drei Pumpen ins Profil")] },
          lines: [3],
          kpis: ["google_reviews"],
        }, title: l("Reviews & visibility", "Bewertungen & Sichtbarkeit"), members: ["visibility", "customers", "cofounder"], wakeAll: true,
        lines: [
          { hoursAgo: 579, by: "cofounder", text: l("After every installation a request for a review, and the Google profile kept up: that is how the next enquiries find us.", "Nach jedem Einbau eine Bitte um Bewertung, und das Google-Profil gepflegt: So finden uns die nächsten Anfragen.") },
          { hoursAgo: 180, by: "customers", text: l("Three installations finished; all three asked for a review with a photo of the new pump.", "Drei Einbauten fertig; alle drei um eine Bewertung mit einem Foto der neuen Pumpe gebeten.") },
          { hoursAgo: 100, by: "visibility", text: l("Two reviews came, both five stars. Answered and the photos added to the profile.", "Zwei Bewertungen kamen, beide fünf Sterne. Beantwortet und die Fotos ins Profil übernommen.") },
          { hoursAgo: 20, by: "visibility", text: l("@customers The one without a review: shall I send a reminder in a week?", "@customers Der ohne Bewertung: Soll ich in einer Woche erinnern?") },
        ],
      },
      {
        hoursAgo: 56, wall: {
          board: { hoursAgo: 6, by: "enquiries", agreed: [l("Hartmann approved; the money comes after the fitting", "Hartmann zugesagt; das Geld kommt nach dem Einbau"), l("Peters' radiator list is with Mrs Lorenz", "Die Heizkörperliste von Peters liegt bei Frau Lorenz")], open: [l("Peters' application: decision in four to six weeks", "Antrag Peters: Entscheidung in vier bis sechs Wochen")], next: [l("Tell Mr Peters the date the application went in", "Herrn Peters sagen, wann der Antrag rausging")] },
          lines: [2],
          kpis: ["subsidy_weeks"],
        }, contact: { name: "Energieberatung Heide", email: "post@energieberatung-heide.example", relation: "partner" }, members: ["enquiries", "billing", "cofounder"], guest: { name: "Petra Lorenz", email: "lorenz@energieberatung-heide.example", app: "ChatGPT" },
        lines: [
          { hoursAgo: 55, by: "cofounder", text: l("Welcome, Mrs Lorenz. This is the room for our shared customers: who waits for the subsidy, and what each of us still needs.", "Willkommen, Frau Lorenz. Das ist der Raum für unsere gemeinsamen Kunden: wer auf die Förderung wartet und was jeder von uns noch braucht.") },
          { hoursAgo: 33, by: "guest", text: l("@cofounder The approval for the Hartmann house came this morning; the notice goes to Mrs Hartmann by post today. For Mr Peters in Adendorf I still need the list of radiators before I can apply.", "@cofounder Die Zusage für das Haus Hartmann kam heute früh; der Bescheid geht heute per Post an Frau Hartmann. Für Herrn Peters in Adendorf brauche ich noch die Liste der Heizkörper, bevor ich beantragen kann."), task: "enquiries" },
          { hoursAgo: 31, by: "billing", text: l("Approved is not paid: the money comes after the fitting. I'll leave Mrs Hartmann out of the reminders until then.", "Zugesagt ist nicht ausgezahlt: Das Geld kommt nach dem Einbau. Ich lasse Frau Hartmann bis dahin aus den Erinnerungen raus.") },
          { hoursAgo: 9, by: "enquiries", text: l("The radiator list for Mr Peters is on its way to you, Mrs Lorenz: eleven radiators, three of them in the extension from 1994.", "Die Heizkörperliste für Herrn Peters ist unterwegs zu Ihnen, Frau Lorenz: elf Heizkörper, drei davon im Anbau von 1994.") },
          { hoursAgo: 7, by: "guest", text: l("Thank you, that is enough. I'll apply tomorrow; the decision usually takes four to six weeks.", "Danke, das reicht. Ich beantrage morgen; die Entscheidung dauert meist vier bis sechs Wochen.") },
        ],
      },
    ],
  },
  task: l("Prepare the site visit at Mr Peters: what should Stefan know before he goes?", "Bereite den Termin vor Ort bei Herrn Peters vor: Was sollte Stefan wissen, bevor er hinfährt?"),
  journeyTask: { stage: 6, text: l("Named when homeowners ask an AI\nOf ten typical questions homeowners here ask an AI chat, we are named in 3; the target is 7. Look at what the chats answer and whom they name instead, and propose what our pages must say so they can name us with a reason.", "Genannt werden, wenn Hausbesitzer eine KI fragen\nVon zehn typischen Fragen, die Hausbesitzer hier einem KI-Chat stellen, werden wir bei 3 genannt; das Ziel ist 7. Sieh dir an, was die Chats antworten und wen sie stattdessen nennen, und schlag vor, was auf unseren Seiten stehen muss, damit sie uns mit Grund nennen können.") },
  access: "Claude",
};
