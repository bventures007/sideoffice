import { BRAND } from "@/core/brand";
import type { OpenSource } from "./open-source-en";

export const openSourceDe: OpenSource = {
  nav: "Open Source",
  star: "Stern auf GitHub geben",
  meta: { title: `${BRAND} ist Open Source`, description: "Dein Büro auf deinem eigenen Server: kostenlos, ohne Limits, mit deiner eigenen KI. Unter der AGPL-3.0." },
  band: { title: "Dein Büro. Dein Server", lead: "Das ganze Büro ist Open Source. Nutze es hier, oder betreib es selbst, kostenlos und ohne Limits. Und wenn du irgendwann gehen willst, kommt deine Firma mit.", more: "Selbst betreiben" },
  h1: "Dein Büro. Auf deinem eigenen Server.",
  lead: `${BRAND} ist Open Source. Betreib das ganze Büro selbst, kostenlos und ohne Limits, und verbinde die KI, die du schon nutzt. Wenn es dir hilft, hilft ein Stern auf GitHub anderen, es zu finden.`,
  toStart: "So startest du es",
  start: {
    kicker: "Start", h2: "Drei Zeilen, und es läuft", side: "Du brauchst einen Rechner oder einen kleinen Server mit Docker und etwa 4 GB Arbeitsspeicher.",
    steps: [
      ["Holen und starten", "Es fragt nach deiner E-Mail-Adresse, baut alles und zeigt dir dein Passwort."],
      ["Öffnen", "Melde dich unter localhost:3000 an. Für eine öffentliche Adresse gibt es einen Tunnel zum Ausprobieren oder deine eigene Domain mit einem Zertifikat, das sich selbst erneuert."],
      ["Deine KI verbinden", "Claude, ChatGPT oder Grok, mit deinem eigenen Abo. Der Schreibtisch führt dich hindurch, und deine KI richtet den Rest ein."],
    ],
    guide: "Zur ganzen Anleitung (Englisch)", copy: "Kopieren", copied: "Kopiert",
  },
  compare: {
    kicker: "Vergleich", h2: "Bei uns oder selbst betrieben", side: "Dasselbe Büro, aus demselben Code.", here: "Hier bei uns", own: "Auf deinem Server",
    rows: [
      ["Einrichten", "Anmelden, und es ist da", "Docker und ein Befehl"],
      ["Preis", "Kostenlos starten, Pro für mehr", "Kostenlos. Du zahlst deinen Server"],
      ["Limits", "Je nach Paket", "Keine"],
      ["Deine Daten", "Bei uns und unseren Dienstleistern", "Auf deinem Server"],
      ["Updates und Sicherungen", "Darum kümmern wir uns", "Machst du, mit je einem Befehl"],
      ["Handy-App", "Ja", "Ja, dieselbe App"],
      ["Deine KI", "Bringst du mit", "Bringst du mit"],
    ],
  },
  move: { h2: "Du kannst jederzeit gehen.", text: "Nimm deine Firma als eine Datei mit, samt Dateien und dem ganzen Journal, und spiel sie in dein eigenes Büro ein. Oder umgekehrt. Nur die Verbindungen zu deiner KI und deinen Postfächern machst du neu." },
  faq: { h2: "Fragen", items: [
    ["Was erlaubt die Lizenz?", "Es ist die GNU AGPL, Version 3. Du darfst den Code nutzen, ändern und weitergeben, auch in einer Firma. Änderst du ihn und lässt andere deine Fassung über ein Netz nutzen, bietest du ihnen deren Quellcode an. Name und Logo gehören nicht dazu."],
    ["Haltet ihr etwas zurück?", "Keine Funktion des Büros. Was fehlt, gehört zu unserem eigenen Dienst, etwa unsere Verträge und unsere Werbefilme. Die Handy-App gibt es fertig von uns, und sie arbeitet mit deinem Server."],
    ["Meldet mein Server etwas an euch?", "Nein. Es gibt keine Besuchsstatistik und kein Konto bei uns. Er spricht mit anderen Diensten nur, wo du sie verbindest. Nachrichten an die Handy-App laufen über Expo und Apple oder Google; das kannst du abschalten."],
    ["Kann ich mithelfen?", "Ja. Ein Stern, eine Meldung, was nicht klappt, und eine Idee helfen alle. Auch Code ist willkommen; größere Änderungen beginnen mit einem Gespräch auf GitHub."],
  ] },
  close: { h2: "Schau hinein.", issues: "Etwas melden oder vorschlagen" },
};
