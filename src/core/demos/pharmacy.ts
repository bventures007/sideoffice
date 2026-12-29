/**
 * The sandbox's pharmacy: a small-town pharmacy that grows its prevention package, found where a customer asks an AI
 * and asked at the counter. Its customer journey is the example "pharmacy" on the Customer journey page (`journey-examples.ts`): a main path from
 * the counter to passing it on, and four ways in (what the doctor said, a friend's heart attack, a sixtieth birthday,
 * worried children) that all lead to the counter; this file adds what the company
 * knows per stage and a month of its work. Only the package is grown here, never the pharmacy's stock or
 * prescriptions, and no customer's values or names are kept: customers are counted, never named.
 */
import type { Locale } from "@/i18n/locales";
import type { DemoCompany } from "../demo-companies";
import type { StageFacts } from "../demo-stories";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

/** What each stage of the example's main path needs, offers and signals, in its order. */
const stages: StageFacts[] = [
  {
    need: l("To know what it costs and what happens if a value is off", "Wissen, was es kostet und was passiert, wenn ein Wert auffällig ist"),
    offer: l("The stand at the till, the price of €129 said plainly, the answer that a value that is off goes to his doctor, and a date for the health check", "Der Aufsteller an der Kasse, der Preis von 129 € klar gesagt, die Antwort, dass ein auffälliger Wert zum Hausarzt geht, und ein Termin für den Gesundheitscheck"),
    signal: l("Asks about the stand, or says yes when asked, and takes a date", "Fragt nach dem Aufsteller oder sagt Ja, wenn er gefragt wird, und nimmt einen Termin"),
    strength: "contact", holdsBack: l("The queue behind him, and nobody asks on a busy day", "Die Schlange hinter ihm, und an vollen Tagen fragt keiner"), seen: true,
  },
  {
    need: l("To know it is worth it, and that his values stay with us", "Wissen, dass es sich lohnt und dass seine Werte bei uns bleiben"),
    offer: l("The leaflet with the price, the appointment card with the date and the pharmacist's name, and a call the day before", "Das Faltblatt mit dem Preis, die Terminkarte mit Datum und dem Namen der Apothekerin und ein Anruf am Vortag"),
    signal: l("Keeps the date for the health check with blood values", "Kommt zum Termin für den Gesundheitscheck mit Blutwerten"),
    strength: "contact", holdsBack: l("Fear of what comes out, and the price", "Angst vor dem, was rauskommt, und der Preis"), seen: true,
  },
  {
    need: l("To get through it quickly and know what comes next", "Schnell durch sein und wissen, wie es weitergeht"),
    offer: l("The health check with blood values in the consultation room, and the date of the talk before he leaves", "Der Gesundheitscheck mit Blutwerten im Beratungsraum und der Termin für das Gespräch, bevor er geht"),
    signal: l("Comes to the talk a week later", "Kommt eine Woche später zum Gespräch"),
    strength: "contact", holdsBack: l("A week of waiting for the results", "Eine Woche Warten auf die Ergebnisse"), seen: true,
  },
  {
    need: l("To know what to do now, together with his wife", "Wissen, was jetzt zu tun ist, zusammen mit seiner Frau"),
    offer: l("A talk about the results, and the package with two follow-ups a year for €129", "Ein Gespräch über die Ergebnisse und das Paket mit zwei Folgeterminen im Jahr für 129 €"),
    signal: l("Takes the package", "Nimmt das Paket"),
    strength: "buying", holdsBack: l("Fear of hearing something bad, and the thought that this is the doctor's job", "Angst, etwas Schlechtes zu hören, und der Gedanke, das sei Sache des Arztes"), seen: true,
  },
  {
    need: l("To keep at it at home, a little every day", "Zu Hause dranbleiben, jeden Tag ein bisschen"),
    offer: l("A diary booklet with our stamp, a reminder card a week before the follow-up and a call the day before", "Ein Tagebuch-Heft mit unserem Stempel, eine Erinnerungskarte eine Woche vor dem Folgetermin und ein Anruf am Vortag"),
    signal: l("Keeps the follow-up, his diary filled", "Kommt zum Folgetermin, sein Tagebuch ausgefüllt"),
    strength: "buying", holdsBack: l("Forgets it as long as he feels well", "Vergisst es, solange es ihm gut geht"), seen: true,
  },
  {
    need: l("To see that what he changed works", "Sehen, dass wirkt, was er geändert hat"),
    offer: l("The follow-up with new values, the next one booked, and a card to pass on: a free quick check for a friend", "Der Folgetermin mit neuen Werten, der nächste gleich gebucht, und eine Karte zum Weitergeben: ein kostenloser Schnellcheck für einen Freund"),
    signal: l("Books the next follow-up and takes the card to pass on", "Bucht den nächsten Folgetermin und nimmt die Karte zum Weitergeben"),
    strength: "buying", holdsBack: l("Fears the values have not moved", "Fürchtet, dass sich die Werte nicht bewegt haben"), seen: true,
  },
  {
    need: l("To give a friend something that helped him", "Einem Freund etwas mitgeben, das ihm geholfen hat"),
    offer: l("The card to pass on, and a website and Google profile an AI can quote when his friend asks", "Die Karte zum Weitergeben, und eine Website und ein Google-Profil, die eine KI zitieren kann, wenn sein Freund fragt"),
    signal: l("A new customer says who sent them, and AI chats name us when someone in town asks", "Ein neuer Kunde sagt, wer ihn geschickt hat, und KI-Chats nennen uns, wenn jemand in der Stadt fragt"),
    strength: "interest", holdsBack: l("Health is private; he would not bring it up by himself", "Gesundheit ist privat; von selbst spricht er es nicht an"), seen: false,
  },
];

export const PHARMACY: DemoCompany = {
  key: "pharmacy",
  pack: "growth",
  owner: "Katrin",
  company: l("Market Pharmacy", "Apotheke am Markt"),
  hire: {
    sells: l("A pharmacy on the market square of a small town, with a prevention package: a health check with blood values, a talk about the results and two follow-ups a year", "Eine Apotheke am Marktplatz einer Kleinstadt, mit einem Vorsorge-Paket: Gesundheitscheck mit Blutwerten, ein Gespräch über die Ergebnisse und zwei Folgetermine im Jahr"),
    choices: { stage: "running", earns: "goods,time", customer: "Ein Stammkunde Anfang 60, Busfahrer im Ruhestand, der jeden Monat seine Blutdrucktabletten holt", side: "none", buys: "again", found: "local,referral,search", goal: "more_customers" },
    systems: ["instagram", "website_analytics"], template: "repeat",
    takes: ["appointments", "customers", "content", "visibility", "numbers"],
  },
  mandate: l(
    "## What we are\nThe Market Pharmacy is the pharmacy on the market square of Wiesental, a town of 14,000. Katrin runs it with a second pharmacist, Jonas, and three pharmaceutical assistants. Beside medicines we offer a prevention package for €129 a year: a health check with blood values, a talk about the results and two follow-ups. 130 customers have it; 14 new ones take it each month.\n\n## What you take over\nGrowing the prevention package: being found when someone asks about prevention (the website page on the check, the Google profile, what AI chats answer), counting what happens at the counter, the appointments for checks, talks and follow-ups with their reminders, the letters to package customers, the posts and the Google profile, and the numbers that say what worked. Not the medicines, not the stock, not prescriptions. Nothing goes out publicly and no message goes to a customer without Katrin's yes. No customer's values or name ever leave the pharmacy's own system: we count, we do not name.\n\n## Where we want to be in three years\nThe pharmacy Wiesental goes to for prevention: 600 people in the package.\n\n## Where we want to be in twelve months\n- 25 new packages a month (today 14)\n- Named in 7 of 10 typical questions to AI chats (today 3)\n- 40 regulars asked about prevention a week at the counter (today 22)\n- 90 % of follow-ups kept (today 86 %)\n\n## What counts this quarter\n- A page on our website that explains the prevention check, so search and AI chats can name us\n- Everyone at the counter asks the one question\n- 6 new customers a month by recommendation (today 3)\n- A prevention day on market day\n\n## What we deliberately do not do\nNo diagnoses and no advice that replaces the doctor: when a value is off, we send the customer to their doctor. No advertising for prescription medicines, no discounts on the package, no ads in the newspaper.\n\n## What could become dangerous for us\nIn the flu season nobody at the counter has time to ask. A value explained wrongly, by us or by an AI that names us. A customer's values ending up anywhere but in the pharmacy's system.",
    "## Was wir sind\nDie Apotheke am Markt ist die Apotheke am Marktplatz von Wiesental, einer Stadt mit 14.000 Einwohnern. Katrin führt sie mit einem zweiten Apotheker, Jonas, und drei PTA. Neben Arzneimitteln bieten wir ein Vorsorge-Paket für 129 € im Jahr an: Gesundheitscheck mit Blutwerten, ein Gespräch über die Ergebnisse und zwei Folgetermine. 130 Kunden haben es; jeden Monat nehmen es 14 neue.\n\n## Was du übernimmst\nDas Vorsorge-Paket wachsen lassen: gefunden werden, wenn jemand nach Vorsorge fragt (die Seite zum Check auf der Website, das Google-Profil, was KI-Chats antworten), zählen, was am Tresen passiert, die Termine für Checks, Gespräche und Folgetermine mit ihren Erinnerungen, die Briefe an Paketkunden, die Beiträge und das Google-Profil, und die Zahlen, die sagen, was gewirkt hat. Nicht die Arzneimittel, nicht das Lager, keine Rezepte. Nichts geht öffentlich raus und keine Nachricht geht an einen Kunden ohne Katrins Ja. Werte oder Namen von Kunden verlassen nie das eigene System der Apotheke: Wir zählen, wir nennen nicht.\n\n## Wo wir in drei Jahren stehen wollen\nDie Apotheke, zu der Wiesental zur Vorsorge geht: 600 Menschen im Paket.\n\n## Wo wir in zwölf Monaten stehen wollen\n- 25 neue Pakete im Monat (heute 14)\n- In 7 von 10 typischen Fragen an KI-Chats genannt (heute 3)\n- 40 Stammkunden pro Woche am Tresen auf Vorsorge angesprochen (heute 22)\n- 90 % der Folgetermine wahrgenommen (heute 86 %)\n\n## Was in diesem Quartal zählt\n- Eine Seite auf unserer Website, die den Vorsorge-Check erklärt, damit Suche und KI-Chats uns nennen\n- Jede am Tresen stellt die eine Frage\n- 6 neue Kunden im Monat über Empfehlung (heute 3)\n- Ein Vorsorge-Tag am Markttag\n\n## Was wir bewusst nicht tun\nKeine Diagnosen und keine Beratung, die den Arzt ersetzt: Ist ein Wert auffällig, schicken wir zum Hausarzt. Keine Werbung für verschreibungspflichtige Arzneimittel, keine Rabatte auf das Paket, keine Anzeigen in der Zeitung.\n\n## Was uns gefährlich werden könnte\nIn der Grippezeit hat am Tresen niemand Zeit zu fragen. Ein falsch erklärter Wert, von uns oder von einer KI, die uns nennt. Werte eines Kunden, die irgendwo anders landen als im System der Apotheke.",
  ),
  knowledge: {
    appointment_terms: l(
      "## How to book\nAt the counter, by phone or through the booking link on our website and our Google profile. The health check with blood values is on Tuesday and Thursday mornings between 8 and 10; come fasting. The talk follows a week later and takes 20 minutes.\n\n## How to cancel\nBy phone until the day before. Whoever misses an appointment gets one call and a new date; nothing is charged.\n\n## Who does what\nKatrin and Jonas hold the checks, the talks and the follow-ups. The quick check of blood pressure and sugar is done by anyone at the counter, at any time.",
      "## Wie man bucht\nAm Tresen, per Telefon oder über den Buchungslink auf unserer Website und in unserem Google-Profil. Der Gesundheitscheck mit Blutwerten ist dienstags und donnerstags zwischen 8 und 10 Uhr; nüchtern kommen. Das Gespräch folgt eine Woche später und dauert 20 Minuten.\n\n## Wie man absagt\nTelefonisch bis zum Vortag. Wer einen Termin verpasst, bekommt einen Anruf und einen neuen Termin; berechnet wird nichts.\n\n## Wer was macht\nKatrin und Jonas machen die Checks, die Gespräche und die Folgetermine. Den Schnellcheck von Blutdruck und Zucker macht jede am Tresen, jederzeit.",
    ),
    customer_care: l(
      "## When we get in touch\nA welcome letter after the talk with the dates of both follow-ups; a short note after three months; a reminder card a week before each follow-up and a call the day before.\n\n## What we never do\nWrite a customer's values in a message. Offer discounts. Write to anyone who has not agreed to it.\n\n## Who gets what\nPackage customers: everything above. Regulars without the package: only the question at the counter. Those who missed a follow-up: one call, never more.",
      "## Wann wir uns melden\nNach dem Gespräch ein Willkommensbrief mit den Terminen beider Folgetermine; nach drei Monaten eine kurze Nachricht; eine Woche vor jedem Folgetermin eine Erinnerungskarte und am Vortag ein Anruf.\n\n## Was wir nie tun\nWerte eines Kunden in eine Nachricht schreiben. Rabatte anbieten. Jemandem schreiben, der nicht eingewilligt hat.\n\n## Wer was bekommt\nPaketkunden: alles oben. Stammkunden ohne Paket: nur die Frage am Tresen. Wer einen Folgetermin verpasst hat: ein Anruf, nie mehr.",
    ),
    voice: l(
      "## Who is speaking\nKatrin, the pharmacist, with her first name.\n\n## Tone\nCalm, clear, warm. Never: \"Check your risk now!\"\n\n## Form of address\nFormal (Sie). No emojis.\n\n## What we show\nThe consultation room, the team, the market square. Never a customer, never a value.",
      "## Wer spricht\nKatrin, die Apothekerin, mit Vornamen.\n\n## Ton\nRuhig, klar, herzlich. Nie: „Jetzt Risiko checken!“\n\n## Anrede\nSie. Keine Emojis.\n\n## Was wir zeigen\nDen Beratungsraum, das Team, den Marktplatz. Nie einen Kunden, nie einen Wert.",
    ),
    audience: l(
      "## The person\nA regular over 55 who picks up medicine for blood pressure, sugar or cholesterol every month, often with their partner. The day they need us: when the doctor says \"keep an eye on it\", nothing happens, and then something shakes them, often a friend falling ill.\n\n## Where they are\nAt the kitchen table asking an AI chat on the phone, at our counter, at the weekly market, on Google when they look for opening hours, in the town's Facebook group.\n\n## Their words\n\"I want to know where I stand.\" \"Cholesterol? Years ago.\" \"The pharmacy does that?\"\n\n## Who it is not for\nWhoever wants a diagnosis, and athletes who want a performance test.",
      "## Die Person\nEin Stammkunde über 55, der jeden Monat Arzneimittel gegen Blutdruck, Zucker oder Cholesterin holt, oft mit Partnerin oder Partner. Der Tag, an dem er uns braucht: wenn der Arzt sagt „behalten wir im Auge“, nichts passiert und dann etwas aufrüttelt, oft ein Freund, der krank wird.\n\n## Wo sie sind\nAm Küchentisch mit einem KI-Chat auf dem Handy, an unserem Tresen, auf dem Wochenmarkt, bei Google, wenn sie die Öffnungszeiten suchen, in der Facebook-Gruppe der Stadt.\n\n## Ihre Worte\n„Ich will wissen, wo ich stehe.“ „Cholesterin? Ist Jahre her.“ „Das macht die Apotheke?“\n\n## Für wen es nicht ist\nWer eine Diagnose will, und Sportler, die einen Leistungstest suchen.",
    ),
    positioning: l(
      "## Who it is for\nRegulars over 55 who take medicine for blood pressure, sugar or cholesterol.\n\n## The one sentence\nOnce a year your values checked and explained, and twice a year someone who looks again with you: €129, at the pharmacy you go to anyway.\n\n## What it is not\nNo diagnosis and no replacement for the doctor's check-up.\n\n## Three proof points\n130 customers in the package. 86 % keep their follow-ups. A 20-minute talk about every result.\n\n## What people would use instead\nThe doctor's check-up every three years, self-tests from the drugstore. We are the ones who explain, and who remember the next appointment.",
      "## Für wen es ist\nStammkunden über 55, die Arzneimittel gegen Blutdruck, Zucker oder Cholesterin nehmen.\n\n## Der eine Satz\nEinmal im Jahr die Werte geprüft und erklärt, und zweimal im Jahr jemand, der mit dir nochmal draufschaut: 129 €, in der Apotheke, in die du sowieso gehst.\n\n## Was es nicht ist\nKeine Diagnose und kein Ersatz für den Check-up beim Arzt.\n\n## Drei Belege\n130 Kunden im Paket. 86 % kommen zu ihren Folgeterminen. Ein Gespräch von 20 Minuten über jedes Ergebnis.\n\n## Was die Leute stattdessen nehmen würden\nDen Check-up beim Arzt alle drei Jahre, Selbsttests aus der Drogerie. Wir sind die, die erklären, und die an den nächsten Termin denken.",
    ),
    measurement: l(
      "## What counts as a new user\nA package sold.\n\n## What counts as the first success\nThe talk about the results held.\n\n## How links are tagged\nThe booking link carries the place: website, google, instagram, card.\n\n## Words in use\nwebsite, google, instagram, card, counter, ai.\n\n## Where each number is read\nThe tally sheet at every till (regulars asked, quick checks), the booking calendar (checks, talks, follow-ups), the till system (packages sold), and once a week ten typical questions put to three AI chats (named or not). Katrin and the co-founder can get in.\n\n## What we cannot trace\nWord of mouth, unless the new customer says who sent them; and which AI answer someone read, unless they tell us.",
      "## Was als neuer Nutzer zählt\nEin verkauftes Paket.\n\n## Was als erster Erfolg zählt\nDas Gespräch über die Ergebnisse hat stattgefunden.\n\n## Wie Links markiert werden\nDer Buchungslink trägt den Ort: website, google, instagram, karte.\n\n## Wörter im Gebrauch\nwebsite, google, instagram, karte, tresen, ki.\n\n## Wo jede Zahl gelesen wird\nDie Strichliste an jeder Kasse (angesprochene Stammkunden, Schnellchecks), der Buchungskalender (Checks, Gespräche, Folgetermine), das Kassensystem (verkaufte Pakete), und einmal pro Woche zehn typische Fragen an drei KI-Chats (genannt oder nicht). Katrin und der Co-Founder kommen hinein.\n\n## Was wir nicht verfolgen können\nMundpropaganda, außer der neue Kunde sagt, wer ihn geschickt hat; und welche KI-Antwort jemand gelesen hat, außer er erzählt es.",
    ),
    user_messages: l(
      "## Welcome, on the first day\nThank you for your trust. Your follow-ups are on … and on …; we will remind you a week before. Katrin, Market Pharmacy\n\n## Day three\nNothing: the talk was enough.\n\n## Day seven\nNothing.\n\n## To someone who stopped using it\nYour follow-up passed without you; shall we find a new date? One call, never more.\n\n## Asking for a review\nWe do not ask.",
      "## Willkommen, am ersten Tag\nDanke für Ihr Vertrauen. Ihre Folgetermine sind am … und am …; wir erinnern Sie eine Woche vorher. Katrin, Apotheke am Markt\n\n## Tag drei\nNichts: Das Gespräch hat gereicht.\n\n## Tag sieben\nNichts.\n\n## An jemanden, der nicht mehr kommt\nIhr Folgetermin ist ohne Sie vergangen; sollen wir einen neuen finden? Ein Anruf, nie mehr.\n\n## Um eine Bewertung bitten\nWir bitten nicht darum.",
    ),
    search_terms: l(
      "## Terms for the store\nNone: we are in no store.\n\n## Questions for the web\n- \"Gesundheitscheck Apotheke Wiesental\": the Stadt-Apotheke first, we third\n- \"Cholesterin messen Apotheke\": large portals; we are not among the first ten\n- \"Blutzucker messen ohne Arzt\": portals\n- Asked in an AI chat, \"pharmacy with a prevention check in Wiesental\": we are named in 3 of 10 such questions, mostly with our name only\n\n## Terms we leave to others\nAnything about medicines and prices of medicines.\n\n## What changed since last month\nOur Google profile now shows the booking link; the page on the prevention check is being written.",
      "## Begriffe für den Store\nKeine: Wir sind in keinem Store.\n\n## Fragen fürs Web\n- „Gesundheitscheck Apotheke Wiesental“: die Stadt-Apotheke vorn, wir an dritter Stelle\n- „Cholesterin messen Apotheke“: große Portale; wir nicht unter den ersten zehn\n- „Blutzucker messen ohne Arzt“: Portale\n- Im KI-Chat gefragt, „Apotheke mit Vorsorge-Check in Wiesental“: Wir werden in 3 von 10 solchen Fragen genannt, meist nur mit Namen\n\n## Begriffe, die wir anderen lassen\nAlles über Arzneimittel und deren Preise.\n\n## Was sich seit letztem Monat geändert hat\nUnser Google-Profil zeigt jetzt den Buchungslink; die Seite zum Vorsorge-Check wird gerade geschrieben.",
    ),
    competitors: l(
      "## What people would use instead\n- The doctor's check-up, paid by health insurance every three years\n- The Stadt-Apotheke at the station: measures blood pressure, no package\n- Self-tests from the drugstore\n\n## How people manage without any product\nThey wait until the doctor finds something.\n\n## What users praise there and what they miss\nAt the doctor's: it is free; but nobody explains and nobody reminds.\n\n## Prices\nCholesterol test elsewhere about €15 each, without a talk.\n\n## What changed since last month\nNothing.",
      "## Was die Leute stattdessen nehmen würden\n- Den Check-up beim Hausarzt, alle drei Jahre von der Kasse bezahlt\n- Die Stadt-Apotheke am Bahnhof: misst Blutdruck, kein Paket\n- Selbsttests aus der Drogerie\n\n## Wie man ohne Produkt zurechtkommt\nMan wartet, bis der Arzt etwas findet.\n\n## Was Nutzer dort loben und was ihnen fehlt\nBeim Arzt: Es kostet nichts; aber keiner erklärt und keiner erinnert.\n\n## Preise\nCholesterintest anderswo etwa 15 € je Messung, ohne Gespräch.\n\n## Was sich seit letztem Monat geändert hat\nNichts.",
    ),
  },
  papers: {
    abilities: l("## What I tried, and it worked\nReading mails and the photos of the tally sheets Katrin sends, a helper with its own context, a recurring task every morning at six, making documents and tables, drafting posts and pictures.\n\n## What did not work\nI cannot see the till system or the booking calendar myself; the calendar sends new bookings here, the till's figures come from Katrin once a week.\n\n## How often I wake\nEvery morning at six, and Monday at seven for the week.", "## Was ich ausprobiert habe, und es ging\nMails lesen und die Fotos der Strichlisten, die Katrin schickt, ein Helfer mit eigenem Kontext, eine wiederkehrende Aufgabe jeden Morgen um sechs, Dokumente und Tabellen anlegen, Beiträge und Bilder entwerfen.\n\n## Was nicht ging\nDas Kassensystem und den Buchungskalender kann ich nicht selbst sehen; der Kalender schickt neue Buchungen hierher, die Zahlen der Kasse kommen einmal pro Woche von Katrin.\n\n## Wie oft ich aufwache\nJeden Morgen um sechs, und montags um sieben für die Woche."),
    inventory: l("## The way we chose\nTake over what is there: Katrin's list of package customers by customer card number, without names, and the appointment book of the last months.\n\n## Where each went\nThe counts into figures, the appointments into the booking calendar's objects by card number, the letters into knowledge.", "## Der gewählte Weg\nÜbernehmen, was da ist: Katrins Liste der Paketkunden nach Kundenkartennummer, ohne Namen, und das Terminbuch der letzten Monate.\n\n## Wohin was ging\nDie Zahlen in Kennzahlen, die Termine als Objekte nach Kartennummer, die Briefe ins Wissen."),
    understanding: l("## In five sentences\nThe Market Pharmacy sees its regulars every month, but that is not where the decision begins: it begins at home, for one of four reasons: the doctor says \"a bit high\", a friend falls ill, a birthday with a six in front, or children far away who worry. Then they ask, more and more often an AI chat at the kitchen table, and whoever is named there gets the visit; until now that was rarely us, although they get their pills here. At the counter they hesitate, over the price and the fear of what comes out; the package sells in the talk, almost never at the counter. A package customer who keeps the follow-ups stays for years and tells others. Everything that is counted lives on tally sheets and in Katrin's head.", "## In fünf Sätzen\nDie Apotheke am Markt sieht ihre Stammkunden jeden Monat, aber dort beginnt die Entscheidung nicht: Sie beginnt zu Hause, aus einem von vier Gründen: Der Arzt sagt „ein bisschen hoch“, ein Freund wird krank, ein Geburtstag mit einer Sechs vorn, oder Kinder in der Ferne, die sich sorgen. Dann fragen sie, immer öfter einen KI-Chat am Küchentisch, und wer dort genannt wird, bekommt den Besuch; bisher waren das selten wir, obwohl sie hier ihre Tabletten holen. Am Tresen zögern sie, wegen des Preises und der Angst vor dem, was rauskommt; das Paket verkauft sich im Gespräch, fast nie am Tresen. Ein Paketkunde, der zu den Folgeterminen kommt, bleibt jahrelang und erzählt es weiter. Alles, was gezählt wird, steht auf Strichlisten und in Katrins Kopf."),
    goal: l("## Where we want to go\n25 new packages a month within twelve months (when we began, 11). Milestones after four weeks: every regular with a prescription is asked once, and the page on the prevention check is online.\n\n## Why this and not another\nKatrin first said \"more customers in the pharmacy\". The pharmacy is full; what grows is the package, and it grows from the regulars who are already there, once they find out, at home or at the counter, that we do it.", "## Wohin wir wollen\n25 neue Pakete im Monat binnen zwölf Monaten (zu Beginn 11). Meilensteine nach vier Wochen: Jeder Stammkunde mit Rezept wird einmal angesprochen, und die Seite zum Vorsorge-Check ist online.\n\n## Warum dieses und kein anderes\nKatrin sagte zuerst „mehr Kunden in der Apotheke“. Die Apotheke ist voll; was wachsen kann, ist das Paket, und es wächst aus den Stammkunden, die schon da sind, sobald sie erfahren, zu Hause oder am Tresen, dass wir das machen."),
    concept: l("## What we do, in which order\nFirst being found where the question is asked: a page on our website that says plainly what the check measures, what it costs and how to book, the same on the Google profile, so search and AI chats can name us with a reason. At the same time the counter: one question to every regular with a prescription, the stand, the price said plainly, a date for the health check. Then the follow-ups kept, because a package customer who stays is the one who recommends. Then recommendation, with a card to pass on. Instagram one post a week, for those who already know us.\n\n## What we leave\nAdvertising, discounts, the newspaper, and any promise about health an AI could repeat wrongly.", "## Was wir tun, in welcher Reihenfolge\nZuerst gefunden werden, wo die Frage gestellt wird: eine Seite auf unserer Website, die klar sagt, was der Check misst, was er kostet und wie man bucht, dasselbe im Google-Profil, damit Suche und KI-Chats uns mit Grund nennen. Zugleich der Tresen: eine Frage an jeden Stammkunden mit Rezept, der Aufsteller, der Preis klar gesagt, ein Termin für den Gesundheitscheck. Dann die Folgetermine, die wahrgenommen werden, weil ein Paketkunde, der bleibt, der ist, der empfiehlt. Dann Empfehlung, mit einer Karte zum Weitergeben. Instagram ein Beitrag pro Woche, für die, die uns schon kennen.\n\n## Was wir lassen\nWerbung, Rabatte, die Zeitung, und jedes Versprechen über Gesundheit, das eine KI falsch weitergeben könnte."),
    findings: l("## The findings, by size\n1. Of ten typical questions to AI chats (\"pharmacy with a prevention check in Wiesental\", \"check blood sugar without a doctor\"), we were named in one; our website does not mention the check at all.\n2. Of about 85 regulars with a prescription a week, 14 were asked about prevention; on busy days nobody.\n3. Of those who asked about the check at the counter, about a third booked it; nobody followed up on the others.\n4. 21 of 130 package customers missed a follow-up this year; 15 of them had no reminder.", "## Die Befunde, nach Größe\n1. Bei zehn typischen Fragen an KI-Chats („Apotheke mit Vorsorge-Check in Wiesental“, „Blutzucker messen ohne Arzt“) wurden wir einmal genannt; unsere Website erwähnt den Check gar nicht.\n2. Von etwa 85 Stammkunden mit Rezept pro Woche wurden 14 auf Vorsorge angesprochen; an vollen Tagen niemand.\n3. Von denen, die am Tresen nach dem Check fragten, buchte ihn etwa ein Drittel; bei den anderen hat niemand nachgefragt.\n4. 21 von 130 Paketkunden haben dieses Jahr einen Folgetermin verpasst; 15 davon bekamen keine Erinnerung."),
    buying_timeline: l("## One real customer\nA regular, a retired bus driver, told by Katrin; without his name.\n\n## Before\nHis doctor said his sugar was a bit high. He felt fine, put the leaflet in a drawer and changed nothing; at our counter he picked up his pills every month, and nobody asked.\n\n## What set it off\nAt the next visit the doctor pointed at the printout again: still a bit higher.\n\n## Looking around\nThat evening he asked an AI chat what he could do without pills straight away. It spoke of regular checks and of pharmacies that offer them; asked for one in his town, it named us. \"That's where I get my pills anyway.\"\n\n## The other reasons people come\nHis is one of four ways in we see again and again. A hairdresser whose best friend had a heart attack reads about our check in the local paper. A librarian who has just turned sixty sees our post with free dates in the town's group. A daughter three hours away asks an AI chat who looks after her mother's medicines and reads our name. All four end at our counter.\n\n## Deciding\nAt the counter he pointed at the stand with the heart: was it expensive, and what if something came out? He took a date for the health check with blood values; the card hung on his fridge for a week before he went. He came back a week later for the talk with his wife beside him, and took the package at the end.\n\n## After\nAt home he wrote his values into our diary booklet every morning. At the first follow-up he brought it along; his sugar was down. A month later a friend from his bowling club came for a quick check, the card in his hand.", "## Ein echter Kunde\nEin Stammkunde, Busfahrer im Ruhestand, erzählt von Katrin; ohne seinen Namen.\n\n## Davor\nSein Arzt sagte, sein Zucker sei ein bisschen hoch. Er fühlte sich gut, legte das Merkblatt in eine Schublade und änderte nichts; an unserem Tresen holte er jeden Monat seine Tabletten, und keiner fragte.\n\n## Was es ausgelöst hat\nBeim nächsten Besuch zeigte der Arzt wieder auf den Ausdruck: noch ein bisschen höher.\n\n## Umschauen\nAm Abend fragte er einen KI-Chat, was er ohne gleich Tabletten tun kann. Die Antwort sprach von regelmäßigen Checks und von Apotheken, die sie anbieten; nach einer in seiner Stadt gefragt, nannte sie uns. „Da hol ich doch eh meine Tabletten.“\n\n## Die anderen Gründe, aus denen Leute kommen\nSein Weg ist einer von vier Wegen, die wir immer wieder sehen. Eine Friseurin, deren beste Freundin einen Herzinfarkt hatte, liest in der Lokalzeitung von unserem Check. Eine Bibliothekarin, die gerade sechzig geworden ist, sieht unseren Beitrag mit freien Terminen in der Gruppe der Stadt. Eine Tochter drei Stunden entfernt fragt einen KI-Chat, wer sich um die Medikamente ihrer Mutter kümmert, und liest unseren Namen. Alle vier enden an unserem Tresen.\n\n## Entscheiden\nAm Tresen zeigte er auf den Aufsteller mit dem Herz: Ist das teuer, und wenn da was rauskommt? Er nahm einen Termin für den Gesundheitscheck mit Blutwerten; die Karte hing eine Woche an seinem Kühlschrank, bevor er hinging. Er kam eine Woche später mit seiner Frau zum Gespräch und nahm am Ende das Paket.\n\n## Danach\nZu Hause schrieb er jeden Morgen seine Werte in unser Tagebuch-Heft. Zum ersten Folgetermin brachte er es mit; sein Zucker war runter. Einen Monat später kam ein Freund aus seinem Kegelclub zum Schnellcheck, die Karte in der Hand."),
    working_agreement: l("## What matters most\nThat no customer's value or name ever leaves the pharmacy's own system.\n\n## What you decide alone\nCounting, planning the appointments, reminders within the rules, drafts. Ask me for everything that goes out publicly, every message to a customer and any money.", "## Was am wichtigsten ist\nDass Werte oder Namen von Kunden nie das eigene System der Apotheke verlassen.\n\n## Was du allein entscheidest\nZählen, die Termine planen, Erinnerungen innerhalb der Regeln, Entwürfe. Frag mich bei allem, was öffentlich rausgeht, bei jeder Nachricht an einen Kunden und bei jedem Geld."),
  },
  contracts: ["appointment", "customer", "experiment", "campaign", "post"],
  sources: [{ name: "booking", provider: "make" }],
  accounts: [
    { key: "instagram", name: l("Instagram", "Instagram"), service: "instagram", handle: "@apotheke.am.markt", purpose: l("Posts about prevention and the prevention day", "Beiträge über Vorsorge und den Vorsorge-Tag"), signIn: "agent", roleKeys: ["content"] },
    { key: "google", name: l("Google business profile", "Google-Unternehmensprofil"), service: "google", handle: "Apotheke am Markt Wiesental", purpose: l("Opening hours, posts and the booking link: what people find when they search", "Öffnungszeiten, Beiträge und der Buchungslink: was man findet, wenn man sucht"), signIn: "founder", roleKeys: ["visibility", "content"] },
    { key: "booking", name: l("Online booking calendar", "Online-Terminkalender"), service: "booking", handle: "termine@apotheke-am-markt.example", purpose: l("Health checks, talks and follow-ups", "Gesundheitschecks, Gespräche und Folgetermine"), signIn: "vault", roleKeys: ["appointments", "customers"] },
  ],
  stages,
  // One figure per stage of the main path, each measuring the way into the next. The four ways in all end at the
  // counter; passing it on feeds them again, by the card and by what AI chats answer when someone in town asks.
  stageFigures: [
    { key: "prevention_asked", name: l("Regulars asked about prevention per week", "Stammkunden pro Woche auf Vorsorge angesprochen"), target: 40 },
    { key: "health_checks_booked", name: l("Health checks with blood values booked per week", "Gebuchte Gesundheitschecks mit Blutwerten pro Woche"), target: 8 },
    { key: "talks_kept", name: l("Health checks followed by the talk", "Gesundheitschecks, nach denen das Gespräch stattfindet"), unit: "%", target: 95 },
    { key: "packages_per_month", name: l("Prevention packages sold per month", "Verkaufte Vorsorge-Pakete pro Monat"), target: 25 },
    { key: "followups_kept", name: l("Follow-ups kept", "Wahrgenommene Folgetermine"), unit: "%", target: 90 },
    "referrals_per_month",
    { key: "ai_mentions", name: l("Named in AI answers, of 10 typical questions", "In KI-Antworten genannt, von 10 typischen Fragen"), target: 7 },
  ],
  // One per way in, in the order of the example's doors: the regulars asked at the counter a week for whom that was
  // the reason (a column on the tally sheet). Together they are the week's 22 asked.
  doorFigures: [
    { key: "asked_doctor_warning", name: l("Asked at the counter after the doctor's warning, per week", "Am Tresen angesprochen nach der Warnung vom Arzt, pro Woche"), target: 14 },
    { key: "asked_friend_ill", name: l("Asked at the counter after a friend's heart attack, per week", "Am Tresen angesprochen nach dem Infarkt im Freundeskreis, pro Woche"), target: 6 },
    { key: "asked_birthday", name: l("Asked at the counter around a sixtieth birthday, per week", "Am Tresen angesprochen rund um den 60. Geburtstag, pro Woche"), target: 6 },
    { key: "asked_children_worry", name: l("Asked at the counter because the children worry, per week", "Am Tresen angesprochen, weil die Kinder sich sorgen, pro Woche"), target: 14 },
  ],
  libraryKpis: ["appointments_per_week", "no_show_rate", "cancellations_filled", "returning_customers", "posts_per_week", "reach_per_week", "organic_visits"],
  targets: { referrals_per_month: 6, appointments_per_week: 20, no_show_rate: 5, cancellations_filled: 60, posts_per_week: 2, reach_per_week: 2000, organic_visits: 150 },
  desk: ["packages_per_month", "ai_mentions", "prevention_asked", "health_checks_booked", "followups_kept", "referrals_per_month"],
  path: { kpi: "packages_per_month", worst: [14, 18], base: [14, 25], best: [16, 32] },
  series: [
    { kpi: "prevention_asked", from: 14, to: 22, noise: 1, weekly: true, by: "numbers" },
    { kpi: "asked_doctor_warning", from: 7, to: 10, noise: 0, weekly: true, by: "numbers" },
    { kpi: "asked_friend_ill", from: 3, to: 5, noise: 0, weekly: true, by: "numbers" },
    { kpi: "asked_birthday", from: 3, to: 5, noise: 0, weekly: true, by: "numbers" },
    { kpi: "asked_children_worry", from: 1, to: 2, noise: 0, weekly: true, by: "numbers" },
    { kpi: "organic_visits", from: 60, to: 85, noise: 5, weekly: true, by: "visibility" },
    { kpi: "ai_mentions", from: 1, to: 3, noise: 0, weekly: true, by: "visibility" },
    { kpi: "health_checks_booked", from: 3, to: 5, noise: 0, weekly: true, by: "appointments" },
    { kpi: "talks_kept", from: 84, to: 88, noise: 1, weekly: true, by: "appointments" },
    { kpi: "packages_per_month", from: 11, to: 14, noise: 0, weekly: true, by: "numbers" },
    { kpi: "followups_kept", from: 80, to: 86, noise: 1, weekly: true, by: "appointments" },
    { kpi: "referrals_per_month", from: 2, to: 3, noise: 0, weekly: true, by: "customers" },
    { kpi: "appointments_per_week", from: 10, to: 13, noise: 1, weekly: true, by: "appointments" },
    { kpi: "no_show_rate", from: 12, to: 7, noise: 1, weekly: true, by: "appointments" },
    { kpi: "cancellations_filled", from: 30, to: 45, noise: 3, weekly: true, by: "appointments" },
    { kpi: "posts_per_week", from: 1, to: 2, noise: 0, weekly: true, by: "content" },
    { kpi: "reach_per_week", from: 900, to: 1400, noise: 80, weekly: true, by: "content" },
  ],
  budgets: [["total", 900], ["tools", 120], ["other", 300]],
  projects: [
    {
      title: l("A stand and a question at every till", "Ein Aufsteller und eine Frage an jeder Kasse"), goal: l("Every regular with a prescription sees the offer and is asked once", "Jeder Stammkunde mit Rezept sieht das Angebot und wird einmal gefragt"), by: "content", begun: 28, due: -12, done: [26, 21, 16],
      steps: [l("Design the stand with the heart", "Den Aufsteller mit dem Herz gestalten"), l("Put one at each of the three tills", "An jede der drei Kassen einen stellen"), l("Two weeks with a tally sheet at every till", "Zwei Wochen mit einer Strichliste an jeder Kasse")],
      result: l("All three tills have the stand and a tally sheet; regulars asked rose from 14 to 18 a week.", "Alle drei Kassen haben den Aufsteller und eine Strichliste; die angesprochenen Stammkunden stiegen von 14 auf 18 pro Woche."), stage: 0, kpi: "prevention_asked", kpiTarget: 40,
    },
    {
      title: l("A reminder before every follow-up", "Eine Erinnerung vor jedem Folgetermin"), goal: l("No package customer misses a follow-up for want of a reminder", "Kein Paketkunde verpasst einen Folgetermin, weil ihn keiner erinnert hat"), by: "appointments", begun: 25, due: -6, done: [23, 15, 7],
      steps: [l("Print reminder cards", "Erinnerungskarten drucken"), l("Every follow-up in the booking calendar", "Jeden Folgetermin in den Buchungskalender"), l("A call the day before, from the counter", "Ein Anruf am Vortag, vom Tresen aus")],
      result: l("Every follow-up is reminded by card a week before and by phone the day before; kept follow-ups rose from 80 to 85 %.", "Jeder Folgetermin wird eine Woche vorher per Karte und am Vortag per Telefon erinnert; die wahrgenommenen Folgetermine stiegen von 80 auf 85 %."), stage: 4, kpi: "followups_kept", kpiTarget: 90,
    },
    {
      title: l("Everyone at the counter asks", "Jede am Tresen fragt"), goal: l("40 regulars asked a week, by all five at the counter", "40 angesprochene Stammkunden pro Woche, von allen fünf am Tresen"), by: "customers", begun: 12, due: 16, done: [10, 5],
      steps: [l("Write the one question and three answers", "Die eine Frage und drei Antworten aufschreiben"), l("Ask the team what stops them", "Das Team fragen, was sie aufhält"), l("Practise with the team before opening", "Mit dem Team vor Ladenöffnung üben"), l("Look at the tally after four weeks", "Nach vier Wochen auf die Strichliste schauen")],
      stage: 0, kpi: "prevention_asked", kpiTarget: 40,
    },
    {
      title: l("Customers who recommend us", "Kunden, die uns empfehlen"), goal: l("6 new customers a month by recommendation", "6 neue Kunden im Monat über Empfehlung"), by: "customers", begun: 8, due: 40, done: [3],
      steps: [l("A card to pass on: a free quick check for a friend", "Eine Karte zum Weitergeben: ein kostenloser Schnellcheck für einen Freund"), l("Hand it out at every follow-up", "Sie bei jedem Folgetermin mitgeben"), l("Ask every new customer who sent them", "Jeden neuen Kunden fragen, wer ihn geschickt hat"), l("Thank whoever recommended us", "Allen danken, die uns empfohlen haben")],
      stage: 5, kpi: "referrals_per_month", kpiTarget: 6,
    },
    {
      title: l("A prevention day on market day", "Ein Vorsorge-Tag am Markttag"), goal: l("Quick checks at a stand on the square, for those who do not come in", "Schnellchecks an einem Stand auf dem Platz, für die, die nicht hereinkommen"), by: "content", begun: 1, due: 30,
      steps: [l("Ask the town for the stand", "Bei der Stadt den Stand anmelden"), l("Plan who stands there when", "Planen, wer wann dort steht"), l("Announce it on Instagram and Google", "Ihn auf Instagram und Google ankündigen")],
      stage: 0, kpi: "reach_per_week", kpiTarget: 2000,
    },
    {
      title: l("Named when someone asks an AI", "Genannt, wenn jemand eine KI fragt"), goal: l("Named in 7 of 10 typical questions to AI chats, with the reason: a check with blood values, a talk, follow-ups", "In 7 von 10 typischen Fragen an KI-Chats genannt, mit Grund: ein Check mit Blutwerten, ein Gespräch, Folgetermine"), by: "visibility", begun: 18, due: 24, done: [16, 9],
      steps: [l("Put ten typical questions to three AI chats and note who is named", "Zehn typische Fragen an drei KI-Chats stellen und notieren, wer genannt wird"), l("A page on the website: what the check measures, what it costs, how to book", "Eine Seite auf der Website: was der Check misst, was er kostet, wie man bucht"), l("The same facts on the Google profile", "Dieselben Angaben im Google-Profil"), l("Ask the ten questions again after four weeks", "Die zehn Fragen nach vier Wochen wieder stellen")],
      stage: 6, kpi: "ai_mentions", kpiTarget: 7,
    },
  ],
  records: [
    { daysAgo: 27, by: "content", contract: "experiment", key: "tresen-aufsteller", data: { idea: "Ein Aufsteller mit Herz an jeder Kasse und eine Frage an jeden Stammkunden mit Rezept", measure: "Angesprochene Stammkunden pro Woche, von 14 auf mindestens 18", start: "vor vier Wochen", status: "running" } },
    { daysAgo: 16, by: "content", contract: "experiment", key: "tresen-aufsteller", data: { idea: "Ein Aufsteller mit Herz an jeder Kasse und eine Frage an jeden Stammkunden mit Rezept", measure: "Angesprochene Stammkunden pro Woche, von 14 auf mindestens 18", start: "vor vier Wochen", end: "vor zwei Wochen", status: "kept", result: "Von 14 auf 18 pro Woche; bleibt, jetzt mit der einen Frage für das ganze Team." } },
    { daysAgo: 15, by: "content", contract: "post", key: "instagram:was-der-check-misst", data: { channel: "instagram", status: "published", subject: "Was der Gesundheitscheck in der Apotheke misst, und was nicht", publishedAt: "vor zwei Wochen", reach: 640 } },
    { daysAgo: 9, by: "appointments", contract: "appointment", key: "check-k0412", data: { who: "Kundenkarte 0412", kind: "Gesundheitscheck mit Blutwerten", start: "vor neun Tagen, 8:30", with: "Katrin", place: "Beratungsraum", status: "done" } },
    { daysAgo: 5, by: "appointments", contract: "appointment", key: "folgetermin-k0377", data: { who: "Kundenkarte 0377", kind: "Folgetermin", start: "vor fünf Tagen, 9:00", with: "Jonas", place: "Beratungsraum", status: "no_show", notes: "Einmal angerufen, neuer Termin vereinbart." } },
    { daysAgo: 5, by: "appointments", contract: "appointment", key: "folgetermin-k0377-neu", data: { who: "Kundenkarte 0377", kind: "Folgetermin", start: "nächste Woche, 9:00", with: "Jonas", place: "Beratungsraum", status: "confirmed" } },
    { daysAgo: 2, by: "appointments", contract: "appointment", key: "gespraech-k0412", data: { who: "Kundenkarte 0412", kind: "Gespräch über die Ergebnisse", start: "in zwei Tagen, 10:00", with: "Katrin", place: "Beratungsraum", status: "confirmed" } },
    { daysAgo: 1, by: "content", contract: "post", key: "instagram:vorsorge-tag", data: { channel: "instagram", status: "planned", subject: "Vorsorge-Tag am Markttag: Schnellcheck am Stand", plannedFor: "zum Markttag" } },
  ],
  expenses: [
    { daysAgo: 26, by: "content", category: "other", slug: "counter-stands", what: l("Three counter stands with the heart", "Drei Tresenaufsteller mit Herz"), amount: 145, status: "spent", vendor: "Druckerei Becker", project: 0 },
    { daysAgo: 24, by: "appointments", category: "other", slug: "reminder-cards", what: l("Reminder cards for follow-ups", "Erinnerungskarten für Folgetermine"), amount: 42, status: "spent", vendor: "Druckerei Becker", project: 1 },
    { daysAgo: 20, by: "appointments", category: "tools", slug: "booking-calendar", what: l("Online booking calendar, monthly", "Online-Terminkalender, monatlich"), amount: 29, status: "spent", vendor: "Terminkalender", recurring: true },
    { daysAgo: 1, by: "customers", category: "other", slug: "pass-on-cards", what: l("500 cards to pass on: a free quick check for a friend", "500 Karten zum Weitergeben: ein kostenloser Schnellcheck für einen Freund"), amount: 68, status: "planned", vendor: "Druckerei Becker", project: 3 },
  ],
  calendar: { name: l("Market Pharmacy", "Apotheke am Markt"), weekly: l("Team meeting before opening", "Teamrunde vor Ladenöffnung"), weeklyTime: "07:45", event: l("Market day with the prevention stand", "Markttag mit dem Vorsorge-Stand"), eventIn: 26, place: l("Market square, in front of the pharmacy", "Marktplatz, vor der Apotheke") },
  document: {
    project: 2,
    title: l("The one question at the counter", "Die eine Frage am Tresen"),
    text: l(
      "# The one question at the counter\n\n## The question\n\"When were your values last checked, cholesterol and sugar?\"\n\n## When someone is curious\nOffer the free quick check right now: blood pressure and sugar, five minutes in the consultation room.\n\n## When someone has no time\n\"Then I'll put a card in your bag. The quick check takes five minutes, any morning.\"\n\n## When someone says the doctor does that\n\"Good. Bring your values along next time, and we'll go through them with you.\"\n\n## The tally\nOne stroke per regular asked and one per quick check, on the sheet at the till.",
      "# Die eine Frage am Tresen\n\n## Die Frage\n„Wann wurden Ihre Werte zuletzt geprüft, Cholesterin und Zucker?“\n\n## Wenn jemand neugierig ist\nGleich den kostenlosen Schnellcheck anbieten: Blutdruck und Zucker, fünf Minuten im Beratungsraum.\n\n## Wenn jemand keine Zeit hat\n„Dann gebe ich Ihnen eine Karte mit. Der Schnellcheck dauert fünf Minuten, an jedem Vormittag.“\n\n## Wenn jemand sagt, das macht der Arzt\n„Gut. Bringen Sie Ihre Werte beim nächsten Mal mit, dann gehen wir sie mit Ihnen durch.“\n\n## Die Strichliste\nEin Strich je angesprochenem Stammkunden und einer je Schnellcheck, auf der Liste an der Kasse.",
    ),
  },
  oldTask: { title: l("Find out how many package customers missed a follow-up this year", "Finde heraus, wie viele Paketkunden dieses Jahr einen Folgetermin verpasst haben"), done: l("21 of 130 package customers missed a follow-up this year; 15 of them had no reminder. The count, without names, is in the findings.", "21 von 130 Paketkunden haben dieses Jahr einen Folgetermin verpasst; 15 davon bekamen keine Erinnerung. Die Zählung, ohne Namen, steht in den Befunden."), by: "appointments" },
  closed: [
    { kind: "approval", by: "appointments", title: l("Remind every follow-up by phone the day before", "Jeden Folgetermin am Vortag telefonisch erinnern"), body: l("One call from the counter, after the card a week before. One reminder per appointment, as the rules say.", "Ein Anruf vom Tresen aus, nach der Karte eine Woche vorher. Eine Erinnerung je Termin, wie es die Regeln sagen."), answer: l("Yes, by phone; a text message only for those who agreed to it.", "Ja, telefonisch; eine SMS nur an die, die eingewilligt haben.") },
    { kind: "request", by: "content", title: l("May the posts name the price of €129?", "Dürfen die Beiträge den Preis von 129 € nennen?"), body: l("People ask at the counter what it costs; the post on what the check measures would answer it.", "Am Tresen fragen die Leute, was es kostet; der Beitrag darüber, was der Check misst, würde es beantworten."), answer: l("Yes, the price yes. Never a value of a customer.", "Ja, den Preis ja. Nie einen Wert eines Kunden.") },
  ],
  night: [
    { hour: 21, minute: 40, by: "appointments", text: l("A health check with blood values was booked online for Thursday morning; confirmed with the note to come fasting.", "Ein Gesundheitscheck mit Blutwerten wurde online für Donnerstagvormittag gebucht; bestätigt mit dem Hinweis, nüchtern zu kommen."), type: "appointment.confirmed", refs: [{ kind: "appointment", key: "online-2291-check" }], deliveries: [
      { source: "booking", contract: "appointment", key: "online-2291-check", data: { who: "Online-Buchung 2291", kind: "Gesundheitscheck mit Blutwerten", start: "Donnerstag, 8:30", place: "Beratungsraum", status: "requested" } },
    ], records: [] },
    { hour: 21, minute: 45, by: "appointments", text: l("The online booking is in the calendar with Katrin, Thursday 8:30.", "Die Online-Buchung steht bei Katrin im Kalender, Donnerstag 8:30."), type: "appointment.saved", records: [
      { daysAgo: 0, by: "appointments", contract: "appointment", key: "online-2291-check", data: { who: "Online-Buchung 2291", kind: "Gesundheitscheck mit Blutwerten", start: "Donnerstag, 8:30", with: "Katrin", place: "Beratungsraum", status: "confirmed" } },
    ] },
    { hour: 23, minute: 15, by: "content", text: l("Draft for Friday ready: \"What your values say, and what they do not\". Waits for Katrin's yes.", "Entwurf für Freitag fertig: „Was Ihre Werte sagen, und was nicht“. Wartet auf Katrins Ja."), type: "post.drafted", refs: [{ kind: "channel", key: "instagram" }], records: [
      { daysAgo: 0, by: "content", contract: "post", key: "instagram:was-werte-sagen", data: { channel: "instagram", status: "draft", subject: "Was Ihre Werte sagen, und was nicht", plannedFor: "Freitag" } },
    ] },
    { hour: 6, minute: 40, by: "numbers", text: l("Counted yesterday's tally sheets: 4 regulars asked, 3 quick checks, 1 health check booked.", "Die Strichlisten von gestern gezählt: 4 Stammkunden angesprochen, 3 Schnellchecks, 1 Gesundheitscheck gebucht."), type: "numbers.counted" },
  ],
  open: [
    { kind: "approval", by: "content", title: l("Publish on Friday: \"What your values say, and what they do not\"", "Am Freitag veröffentlichen: „Was Ihre Werte sagen, und was nicht“"), body: l("On Instagram and the Google profile. It answers what holds people back at the counter: the fear of hearing something bad. General, no customer and no value; the price of €129 at the end.", "Auf Instagram und im Google-Profil. Er antwortet auf das, was am Tresen zögern lässt: die Angst, etwas Schlechtes zu hören. Allgemein, kein Kunde und kein Wert; am Ende der Preis von 129 €."), refs: [{ kind: "channel", key: "instagram" }] },
    { kind: "approval", by: "customers", title: l("Print 500 cards to pass on: €68", "500 Karten zum Weitergeben drucken: 68 €"), body: l("A free quick check for a friend, handed out at every follow-up. Within the €300 a month for other expenses.", "Ein kostenloser Schnellcheck für einen Freund, bei jedem Folgetermin mitgegeben. Im Rahmen der 300 € im Monat für Sonstiges.") },
    { kind: "request", by: "content", title: l("Prevention day: who stands at the stand?", "Vorsorge-Tag: Wer steht am Stand?"), body: l("Market day runs from 8 to 13. I propose two at a time in two shifts, with Jonas or you at each; the counter stays with three.", "Der Markttag geht von 8 bis 13 Uhr. Ich schlage zwei Leute gleichzeitig in zwei Schichten vor, jeweils mit Jonas oder dir; am Tresen bleiben drei.") },
  ],
  runs: {
    growth_pulse: { by: "numbers", summary: l("Counted yesterday: 4 regulars asked, 3 quick checks, 1 health check booked. The pass-on cards wait for Katrin's yes.", "Gestern gezählt: 4 Stammkunden angesprochen, 3 Schnellchecks, 1 Gesundheitscheck gebucht. Die Karten zum Weitergeben warten auf Katrins Ja."), figures: { attempts_decided: 0, waiting_on_others: 1 } },
    confirm_appointments: { by: "appointments", summary: l("Three appointments for tomorrow reminded by phone, two confirmed; nobody missed one yesterday.", "Drei Termine für morgen telefonisch erinnert, zwei bestätigt; gestern hat keiner einen verpasst."), figures: { reminded: 3, confirmed: 2, no_shows: 0 } },
    after_appointment: { by: "appointments", summary: l("Two follow-ups held: both booked the next one in six months.", "Zwei Folgetermine gehalten: Beide haben den nächsten in sechs Monaten gebucht."), figures: { followed_up: 2, next_booked: 2 } },
    plan_content_week: { by: "content", summary: l("Week planned: two Instagram posts, what the check measures and the prevention day, and the Google profile updated.", "Woche geplant: zwei Instagram-Beiträge, was der Check misst und der Vorsorge-Tag, und das Google-Profil aktualisiert."), figures: { posts_planned: 2, channels: 2 } },
    growth_report: { by: "numbers", summary: l("Week counted: named in 3 of 10 AI answers, 22 regulars asked, 5 health checks booked, 14 packages in the last month. Of the 22, the tally sheet says why: 10 after the doctor's warning, 5 after a friend's heart attack, 5 around a sixtieth birthday, 2 because their children worry (target 14). Furthest behind: worried children (2 of 14), AI answers (3 of 7) and recommendations (3 of 6).", "Woche gezählt: in 3 von 10 KI-Antworten genannt, 22 Stammkunden angesprochen, 5 Gesundheitschecks gebucht, 14 Pakete im letzten Monat. Bei den 22 sagt die Strichliste, warum: 10 nach der Warnung vom Arzt, 5 nach dem Infarkt im Freundeskreis, 5 rund um den 60. Geburtstag, 2, weil die Kinder sich sorgen (Ziel 14). Am weitesten zurück: die besorgten Kinder (2 von 14), KI-Antworten (3 von 7) und Empfehlungen (3 von 6)."), figures: { kpis_recorded: 17, off_target: 15 } },
    check_in_customers: { by: "customers", summary: l("Two package customers at their three months: a short note each, waiting for Katrin's yes.", "Zwei Paketkunden bei ihren drei Monaten: je eine kurze Nachricht, wartet auf Katrins Ja."), figures: { checked_in: 2, answered: 0, came_back: 0 } },
    welcome_new_users: { by: "customers", summary: l("Three new package customers this week: welcome letters with the dates of their follow-ups.", "Drei neue Paketkunden diese Woche: Willkommensbriefe mit den Terminen ihrer Folgetermine."), figures: { new_users: 3, reached_first_success: 3 } },
    write_search_article: { by: "visibility", summary: l("Page drafted for the website: \"The prevention check at the Market Pharmacy: what is measured, what it costs, how to book\", written so an AI asked about prevention in Wiesental can pass it on. Waits for a yes.", "Seite für die Website entworfen: „Der Vorsorge-Check in der Apotheke am Markt: was gemessen wird, was er kostet, wie man bucht“, so geschrieben, dass eine KI, die nach Vorsorge in Wiesental gefragt wird, sie weitergeben kann. Wartet auf ein Ja."), figures: { articles_written: 1, articles_updated: 0 } },
    weekly_review: { by: "numbers", summary: l("Looked back at the week: kept follow-ups at 86 %, named in AI answers up from 1 to 3 of 10; being found and asking at the counter are still the gaps. Three things for next week are on the desk.", "Auf die Woche geschaut: wahrgenommene Folgetermine bei 86 %, in KI-Antworten von 1 auf 3 von 10 genannt; gefunden werden und das Ansprechen am Tresen bleiben die Lücken. Drei Dinge für die nächste Woche liegen auf dem Schreibtisch."), figures: { kpis_off_target: 15, deviations_found: 0, proposals: 3 } },
    challenge_week: { by: "coach", summary: l("Asked three questions about the week; the next review answers them.", "Drei Fragen zur Woche gestellt; der nächste Rückblick beantwortet sie."), figures: { things_checked: 5, questions_filed: 3 } },
  },
  atWork: [
    { by: "appointments", working: true, title: l("Fill Thursday's free health check slots", "Die freien Termine für Gesundheitschecks am Donnerstag füllen"), next: l("Offer them to the 4 regulars who asked", "Sie den 4 Stammkunden anbieten, die gefragt haben") },
    { by: "numbers", from: "content", working: true, title: l("Which prevention topic drew the most questions this month?", "Welches Vorsorge-Thema hat diesen Monat die meisten Fragen gebracht?"), next: l("Count the tally sheets of the last two weeks", "Die Strichlisten der letzten zwei Wochen auszählen") },
    { by: "visibility", working: true, title: l("Update the Google profile for the prevention day", "Das Google-Profil für den Vorsorgetag aktualisieren"), next: l("New photos of the stand and the opening hours that day", "Neue Fotos vom Stand und die Öffnungszeiten an dem Tag") },
  ],
  talk: {
    team: [
      { hoursAgo: 46, by: "appointments", text: l("Thursday's health check: 6 of 10 slots taken, three with diabetes in the family.", "Gesundheitscheck am Donnerstag: 6 von 10 Terminen vergeben, drei mit Diabetes in der Familie.") },
      { hoursAgo: 32, by: "content", text: l("@visibility The Google profile still shows last year's prevention day. Can you update it for market day?", "@visibility Das Google-Profil zeigt noch den Präventionstag vom letzten Jahr. Kannst du es für den Markttag aktualisieren?"), task: "visibility" },
      { hoursAgo: 30, by: "visibility", text: l("Yes, with the date and the free blood pressure check.", "Ja, mit dem Datum und der kostenlosen Blutdruckmessung.") },
      { hoursAgo: 21, by: "cofounder", text: l("Health checks per week: 14, the target is 20. @customers, how many at the counter were asked about one?", "Gesundheitschecks pro Woche: 14, das Ziel sind 20. @customers, wie viele wurden am Tresen danach gefragt?") },
      { hoursAgo: 19, by: "customers", text: l("About a third. In the morning rush it gets lost.", "Etwa ein Drittel. Im Morgenandrang geht es unter.") },
      { hoursAgo: 3, by: "numbers", text: l("@founder Blood pressure was this month's top prevention topic: 38 of 91 questions. Shall we make it market day's theme?", "@founder Blutdruck war das häufigste Präventionsthema im Monat: 38 von 91 Fragen. Machen wir es zum Thema des Markttags?") },
      { hoursAgo: 1, by: "founder", text: l("Yes, blood pressure it is.", "Ja, Blutdruck.") },
    ],
    teamWall: {
      board: { hoursAgo: 0.25, by: "cofounder", agreed: [l("Market day's theme is blood pressure", "Thema am Markttag ist Blutdruck"), l("The Google profile shows the new date", "Das Google-Profil zeigt den neuen Termin")], open: [l("Only a third at the counter are asked about a check", "Nur ein Drittel am Tresen wird nach einem Check gefragt")], next: [l("Fill the last four slots of Thursday's check", "Die letzten vier Plätze vom Donnerstags-Check füllen")] },
      lines: [2, 4, 7],
      stage: 6,
    },
    project: { project: 2, lines: [
      { hoursAgo: 55, by: "customers", text: l("The question at the counter: \"Have you had your blood pressure checked this year?\" A card at every till.", "Die Frage am Tresen: „Haben Sie dieses Jahr schon Ihren Blutdruck messen lassen?“ Eine Karte an jeder Kasse.") },
      { hoursAgo: 25, by: "numbers", text: l("The cards carry a code, so we see who came because of the question: 11 so far.", "Die Karten tragen einen Code, so sehen wir, wer wegen der Frage kam: bisher 11.") },
      { hoursAgo: 4, by: "cofounder", text: l("@customers The till by the door asks least; that's where the rush is. Maybe a small sign there instead.", "@customers Die Kasse an der Tür fragt am wenigsten; dort ist der Andrang. Vielleicht stattdessen ein kleines Schild.") },
    ], wall: {
      board: { hoursAgo: 0.4, by: "customers", agreed: [l("One question at every till, with a card that carries a code", "Eine Frage an jeder Kasse, mit einer Karte mit Code")], open: [l("The till by the door asks least", "Die Kasse an der Tür fragt am wenigsten")], next: [l("Try a small sign at the door instead", "Stattdessen ein kleines Schild an der Tür ausprobieren")] },
      lines: [3],
    } },
    rooms: [
      {
        hoursAgo: 620, wall: {
          board: { hoursAgo: 3, by: "customers", agreed: [l("One question a month, the same at every till", "Eine Frage im Monat, an jeder Kasse dieselbe"), l("The card lies at the till, not in a drawer", "Die Karte liegt an der Kasse, nicht in der Schublade")], open: [l("Mornings ask less", "Vormittags wird weniger gefragt")], next: [l("Next month's question", "Die Frage des nächsten Monats")] },
          lines: [2],
          kpis: ["prevention_asked", "health_checks_booked"],
          stage: 0,
        }, title: l("Counter & prevention", "Tresen & Vorsorge"), members: ["customers", "content", "numbers", "cofounder"],
        lines: [
          { hoursAgo: 619, by: "cofounder", text: l("What is asked at the counter, for good: one question about prevention at every till, the checks and the packages.", "Was am Tresen gefragt wird, dauerhaft: eine Frage zur Vorsorge an jeder Kasse, die Checks und die Pakete.") },
          { hoursAgo: 200, by: "numbers", text: l("Prevention asked this week: 41 % of regulars; the target is 50. Mornings are lower than afternoons.", "Vorsorge gefragt diese Woche: 41 % der Stammkunden; das Ziel sind 50. Vormittags weniger als nachmittags.") },
          { hoursAgo: 140, by: "content", text: l("A card for the till with this month's one question: \"When was your blood pressure last measured?\"", "Eine Karte für die Kasse mit der einen Frage des Monats: „Wann wurde Ihr Blutdruck zuletzt gemessen?“") },
          { hoursAgo: 36, by: "customers", text: l("Health checks booked from the counter: 23 this week, 9 of them in the morning since the card.", "Gesundheitschecks vom Tresen gebucht: 23 diese Woche, 9 davon vormittags seit der Karte.") },
        ],
      },
      {
        hoursAgo: 600, wall: {
          board: { hoursAgo: 2, by: "appointments", agreed: [l("Every follow-up made before the customer leaves", "Jeder Folgetermin, bevor der Kunde geht"), l("Everyone is asked about a text reminder", "Jeder wird nach einer SMS-Erinnerung gefragt")], open: [l("Follow-ups kept: 78 %", "Folgetermine eingehalten: 78 %")], next: [l("Waiting list for cancellations kept daily", "Warteliste für Absagen täglich gepflegt")] },
          lines: [3],
          kpis: ["followups_kept", "cancellations_filled"],
        }, title: l("Appointments & follow-ups", "Termine & Folgetermine"), members: ["appointments", "customers", "cofounder"], wakeAll: true,
        lines: [
          { hoursAgo: 599, by: "cofounder", text: l("The calendar for good: checks booked, reminded, and every follow-up made before the customer leaves.", "Der Kalender dauerhaft: Checks gebucht, erinnert, und jeder Folgetermin gemacht, bevor der Kunde geht.") },
          { hoursAgo: 190, by: "appointments", text: l("Follow-ups kept: 78 %. The ones missed were mostly not reminded by text.", "Folgetermine eingehalten: 78 %. Die verpassten waren meist nicht per SMS erinnert.") },
          { hoursAgo: 130, by: "customers", text: l("Who is asked at the counter \"may we remind you by text?\" almost always says yes. From now on everyone is asked.", "Wer am Tresen gefragt wird „dürfen wir Sie per SMS erinnern?“, sagt fast immer ja. Ab jetzt wird jeder gefragt.") },
          { hoursAgo: 24, by: "appointments", text: l("Two cancellations for tomorrow filled from the waiting list within the hour.", "Zwei Absagen für morgen binnen einer Stunde von der Warteliste gefüllt.") },
        ],
      },
      {
        hoursAgo: 580, wall: {
          board: { hoursAgo: 5, by: "content", agreed: [l("Shop window, Instagram and profile say the same thing each month", "Schaufenster, Instagram und Profil sagen jeden Monat dasselbe"), l("Every post links to a booking", "Jeder Beitrag führt zu einer Buchung")], open: [l("Which channel brings bookings", "Welcher Kanal Buchungen bringt")], next: [l("January: the blood pressure week", "Januar: die Blutdruckwoche")] },
          lines: [2],
          kpis: ["reach_per_week"],
        }, title: l("Visible in town", "Sichtbarkeit vor Ort"), members: ["visibility", "content", "cofounder"],
        lines: [
          { hoursAgo: 579, by: "cofounder", text: l("How the town finds us, for good: Instagram, the Google profile and the campaigns in the shop window.", "Wie die Stadt uns findet, dauerhaft: Instagram, das Google-Profil und die Aktionen im Schaufenster.") },
          { hoursAgo: 180, by: "content", text: l("Post of the week: three questions before the flu jab. 2,100 seen, 14 bookings from the link.", "Beitrag der Woche: drei Fragen vor der Grippeimpfung. 2.100 gesehen, 14 Buchungen über den Link.") },
          { hoursAgo: 110, by: "visibility", text: l("Google profile: opening hours for the holidays added, the jab bookable from the profile.", "Google-Profil: Öffnungszeiten für die Feiertage ergänzt, die Impfung direkt im Profil buchbar.") },
          { hoursAgo: 16, by: "content", text: l("The shop window for January: the blood pressure week. @visibility same in the profile?", "Schaufenster für Januar: die Blutdruckwoche. @visibility dasselbe im Profil?") },
        ],
      },
      {
        hoursAgo: 70, wall: {
          board: { hoursAgo: 16, by: "content", agreed: [l("Place 4 by the fountain, with power, 8 to 12", "Platz 4 am Brunnen, mit Strom, 8 bis 12 Uhr"), l("Flyer text delivered; print on Monday", "Flyer-Text geliefert; Druck am Montag")], open: [l("Who brings the table and the tent", "Wer Tisch und Pavillon mitbringt")], next: [l("Post the date on Instagram once the flyer is out", "Den Termin auf Instagram posten, sobald der Flyer raus ist")] },
          lines: [2, 4],
        }, contact: { name: "Stadtmarketing Wiesental", email: "info@stadtmarketing-wiesental.example", relation: "partner" }, members: ["visibility", "appointments", "content", "cofounder"], guest: { name: "Jens Wolter", email: "wolter@stadtmarketing-wiesental.example", app: "Claude" },
        lines: [
          { hoursAgo: 69, by: "cofounder", text: l("Welcome, Mr Wolter. Here we plan the prevention day on market day: our stand, its place on the square and what you announce.", "Willkommen, Herr Wolter. Hier planen wir den Vorsorge-Tag am Markttag: unseren Stand, seinen Platz auf dem Markt und was Sie ankündigen.") },
          { hoursAgo: 48, by: "guest", text: l("@cofounder Place 4 by the fountain is free on market day, with a power socket. I need the text for the market flyer by Friday, at most 300 characters.", "@cofounder Platz 4 am Brunnen ist am Markttag frei, mit Steckdose. Den Text für den Markt-Flyer brauche ich bis Freitag, höchstens 300 Zeichen."), task: "content" },
          { hoursAgo: 45, by: "appointments", text: l("Place 4 suits us: the blood pressure check needs a table out of the wind and power for the device.", "Platz 4 passt: Der Blutdruck-Check braucht einen Tisch aus dem Wind und Strom fürs Gerät.") },
          { hoursAgo: 20, by: "content", text: l("The flyer text: \"Have your blood pressure measured free while you shop. Market Pharmacy, place 4 by the fountain, 8 to 12.\"", "Der Flyer-Text: „Blutdruck kostenlos messen, während Sie einkaufen. Apotheke am Markt, Platz 4 am Brunnen, 8 bis 12 Uhr.“") },
          { hoursAgo: 17, by: "guest", text: l("Received, it is in the flyer. It goes to print on Monday.", "Ist angekommen, steht im Flyer. Er geht am Montag in den Druck.") },
        ],
      },
    ],
  },
  task: l("Write down what the team can say when a regular has no time", "Schreib auf, was das Team sagen kann, wenn ein Stammkunde keine Zeit hat"),
  journeyTask: { stage: 6, text: l("Named more often when someone asks an AI\nWe are named in 3 of 10 typical questions to AI chats, the target is 7. Look at whom the chats name instead and why, and propose what our website and Google profile should say.", "Öfter genannt werden, wenn jemand eine KI fragt\nWir werden in 3 von 10 typischen Fragen an KI-Chats genannt, das Ziel ist 7. Sieh dir an, wen die Chats stattdessen nennen und warum, und schlag vor, was auf unserer Website und im Google-Profil stehen sollte.") },
  access: "Claude",
};
