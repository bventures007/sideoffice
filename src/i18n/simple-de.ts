import { BRAND } from "@/core/brand";
import { planOf, TRIAL } from "@/core/plans";
import type { Simple } from "./simple-en";


export const simpleDe: Simple = {
  nav: { how: "So funktioniert’s", office: "Deine Daten", cta: "Kostenlos starten" },
  hero: { cta: "Kostenlos starten" },
  app: {
    tabs: ["Entscheiden", "Puls", "Gespräch", "Zahlen", "Kontakte"],
  },
  notFound: { title: "Diese Seite gibt es nicht.", text: "Vielleicht ist die Adresse vertippt, oder die Seite ist umgezogen. Alles über das Büro beginnt auf der Startseite.", home: "Zur Startseite", docs: "Hilfe" },
  faq: {
    h2: "Häufige Fragen",
    groups: [
      [`Warum ${BRAND}`, [
        ["Mit wie vielen Bots fange ich an?", "Mit einem: deinem Chief of Staff. Dann kommen zwei bis drei Bots dazu, die je einen ganzen Prozess übernehmen, etwa Produkt und Wachstum. Einen weiteren brauchst du erst, wenn ein Prozess dauerhaft so groß wird, dass er einen eigenen Kontext verdient."],
        ["Kann Grok Bot das nicht eh alles selbst?", "Wer nur Grok Bot nutzt und keine harten Regeln oder Nachweise braucht, bekommt viel davon in Grok Bot. Vier Dinge kann Grok Bot nicht, egal wie gut es wird. Es ist nicht neutral: Es wird nie die Arbeit von ChatGPT und Claude halten, ihnen Regeln setzen oder ihre Ergebnisse prüfen. Wer die Arbeit macht, sollte nicht die Bücher führen: Wenn dasselbe Modell, das Geld ausgibt, auch das Budget überwacht und das Protokoll schreibt, schaut niemand zweites hin; hier liegen Regeln und Journal außerhalb des Modells, das handelt. Das Gedächtnis von Grok Bot gehört Grok Bot: Es lebt in Chats und Projekten bei xAI, und wechselst du, bleibt es dort. Und ein Gedächtnis, das morgen auch mit der Konkurrenz funktioniert, baut kein Anbieter; das muss jemand dazwischen bauen."],
        ["Ich habe mir doch schon Notion, Sheets und Prompts gebaut. Warum extra?", "Deine Ablage hält niemand aktuell, und deine Regeln stehen in Prompts, die ein Bot vergisst. Hier legen die Bots selbst ab und melden jeden Einsatz, ein Budget gilt für alle, und was drüber geht, kommt zu dir. Deine Notion-Seiten kann deine KI übernehmen."],
        ["Muss ich alles umbauen?", "Nein. Deine Bots bleiben, wo sie sind. Deine KI trägt alles einmal ein, danach melden sich die Bots von selbst."],
        ["Wie bleibt das mit Grok Bot synchron?", `Jeder Bot meldet nach jedem Einsatz. Dazu gleicht der ${BRAND} Sync jeden Tag ab, was sich in Grok Bot geändert hat, freitags komplett Wort für Wort. Gelöscht wird nur nach deinem Ja.`],
        ["Brauche ich Grok Bot?", "Nein, aber dieser Bauplan ist dafür geschrieben, weil Grok Bots auch arbeiten, wenn dein Laptop zu ist. ChatGPT, Claude oder jede KI, die sich verbinden kann, geht auch als Haupt-KI."],
        ["Was, wenn ich die KI wechsle?", "Alles bleibt. Du verbindest die neue, und sie macht dort weiter, wo die alte aufgehört hat."],
      ]],
      ["Daten und Kosten", [
        ["Wo liegen meine Daten?", "Anwendung, Datenbank und Dateien liegen in einem Rechenzentrum in Amsterdam, betrieben von Railway, einem Anbieter aus den USA. Wir sind ein europäischer Anbieter mit Sitz in Deutschland. Eine Speicherung ausschließlich in der EU sagen wir nicht zu, denn einige Dienstleister sitzen in den USA. Alle Subprozessoren und die Grundlage für jede Übermittlung stehen im Auftragsverarbeitungsvertrag (AVV)."],
        ["Kann ein Bot einfach Geld ausgeben oder Mails rausschicken?", "Nur im Rahmen deiner Regeln: Budgets, Mail-Limits und ab wann du freigibst. Was darüber geht, kommt als Freigabe aufs Handy."],
        [`Liest ${BRAND} mit oder trainiert damit eine KI?`, "Nein. Denken tut deine KI, mit deinem eigenen Abo, und zu ihr geht nur, was sie abruft. Ein Modell nutzt das Büro selbst nur an zwei Stellen: den Berater neben jeder Seite, wenn du ihn etwas fragst oder eingeschaltet hast, dass er vordenkt, und einen Worker, den du selbst einrichtest. Der Berater bekommt, wie dein Büro eingerichtet ist, und beim Vordenken die Aufgaben und Berichte, an denen ein Problem hängt; in Mails, Kontakte, Dateien und Dokumente schaut er nie. Trainiert wird damit nichts."],
        ["Und der Datenschutz meiner Kundschaft?", "Persönliche Daten werden versiegelt gespeichert. Eine Person kann auf Wunsch einzeln gelöscht werden, auch aus dem Journal."],
        ["Was kostet es?", `Free kostet dauerhaft 0 €: 1 Workspace mit allen deinen KIs und ${planOf("start").historyDays} Tagen Verlauf. Pro kostet im Early Pricing ${planOf("pro").price} € im Monat (außerhalb des Euroraums ${planOf("pro").price} $), für frühe Nutzer dauerhaft, ggf. zzgl. USt., mit unbegrenzt vielen Workspaces und dem vollen Langzeitverlauf; du kannst es ${TRIAL.days} Tage kostenlos testen. Deine KI nutzt das Abo, das du schon hast.`],
      ]],
    ],
  },
  close: {
    lead: `Kostenlos für 1 Workspace mit allen deinen KIs (${planOf("start").historyDays} Tage Verlauf). Pro im Early Pricing: ${planOf("pro").price} € im Monat (außerhalb des Euroraums ${planOf("pro").price} $). Deine Daten gehören dir, der Export ist immer dabei.`,
    by: "",
  },
};
