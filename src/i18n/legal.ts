/**
 * Texts of the imprint, the privacy policy, the Data Act page and the consents. They describe what the application
 * actually does; they are not legal advice. The terms and the data processing agreement are in `legal-texts/`.
 */
import { BRAND } from "@/core/brand";
import { planOf } from "@/core/plans";
import type { Locale } from "./locales";

type Section = { title: string; body: string[] };
type Legal = {
  imprint: { title: string; missing: string; labels: Record<"representedBy" | "contact" | "phone" | "email" | "register" | "vatId" | "contentResponsible", string>; disputes: Section };
  privacy: { title: string; updated: string; intro: string; controller: string; missing: string; contact: string; sections: Section[] };
  footer: { imprint: string; privacy: string; terms: string; dpa: string; dataAct: string };
  back: string;
  termsTitle: string;
  dpaTitle: string;
  dataAct: { title: string; updated: string; sections: Section[] };
  /** What a person says yes to, each beside a box that is never ticked beforehand. Links as in markdown (`Consent`). */
  consent: { title: string; lead: string; go: string; signOut: string; missing: string; account: string; pro: string; proButton: string; remove: string; removeExport: string };
};

/** Pro's price as the consent names it. A new price needs new terms too (`terms.test.ts`). */
const PRO = planOf("pro").price;

const en: Legal = {
  footer: { imprint: "Legal notice", privacy: "Privacy", terms: "Terms", dpa: "Data processing (DPA)", dataAct: "Switching (Data\u00a0Act)" },
  back: "Back to the start page",
  termsTitle: "Terms of Service",
  dpaTitle: "Data Processing Agreement",
  consent: {
    title: "Before you start",
    lead: `${BRAND} is for businesses. Please confirm this once.`,
    go: "Continue",
    signOut: "Sign out",
    missing: "Please tick the box first.",
    account: "I confirm that I am acting as a **business/entrepreneur (Unternehmer under Section 14 BGB)** and agree to the **[Terms of Service](/en/terms)** and the **[Data Processing Agreement (DPA)](/en/dpa)** incorporated therein. I acknowledge the **[Privacy Policy](/en/privacy)**.",
    pro: `I confirm that I am acting as a **business/entrepreneur (Section 14 BGB)** and subscribe to the monthly cancellable **Pro Plan** (EUR ${PRO.toFixed(2)}/month in the Eurozone or USD ${PRO.toFixed(2)}/month elsewhere, plus VAT, billed monthly in advance via Stripe) under the **[Terms of Service](/en/terms)** including the **[DPA](/en/dpa)**.`,
    proButton: "Subscribe with obligation to pay",
    remove: "I understand that all data in my workspace will be **deleted immediately and permanently without a grace period**. I expressly request immediate deletion (instead of a provider switch with a retrieval period) and have exported any required data beforehand.",
    removeExport: "Export the data first (ZIP)",
  },
  dataAct: {
    title: "Switching provider and data access (EU Data Act)",
    updated: "",
    sections: [{ title: "A text of your own", body: ["Whoever runs this service puts their own text here."] }],
  },
  imprint: {
    title: "Legal notice",
    missing: "The operator's details are being added.",
    labels: { representedBy: "Represented by", contact: "Contact", phone: "Phone", email: "Email", register: "Register entry", vatId: "VAT ID", contentResponsible: "Responsible for content" },
    disputes: {
      title: "Consumer dispute resolution",
      body: ["We are neither willing nor obliged to take part in dispute resolution proceedings before a consumer arbitration board."],
    },
  },
  privacy: {
    title: "Privacy policy",
    updated: "",
    intro: "",
    controller: "Controller",
    missing: "The controller's details are being added.",
    contact: "Contact for data protection requests",
    sections: [{ title: "A text of your own", body: ["Whoever runs this service puts their own text here."] }],
  },
};

const de: Legal = {
  footer: { imprint: "Impressum", privacy: "Datenschutz", terms: "AGB", dpa: "Auftragsverarbeitung (AVV)", dataAct: "Anbieterwechsel (Data\u00a0Act)" },
  back: "Zurück zur Startseite",
  termsTitle: "AGB",
  dpaTitle: "Auftragsverarbeitungsvertrag (AVV)",
  consent: {
    title: "Bevor es losgeht",
    lead: `${BRAND} ist für Unternehmen. Bitte bestätige das einmal.`,
    go: "Weiter",
    signOut: "Abmelden",
    missing: "Bitte setze zuerst das Häkchen.",
    account: "Ich bestätige, dass ich als **Unternehmer im Sinne des § 14 BGB** (für ein Unternehmen oder eine selbständige berufliche Tätigkeit) handle, und stimme den **[AGB](/de/terms)** sowie dem darin enthaltenen **[Auftragsverarbeitungsvertrag (AVV)](/de/dpa)** zu. Die **[Datenschutzerklärung](/de/privacy)** habe ich zur Kenntnis genommen.",
    pro: `Ich bestätige meine **Unternehmereigenschaft (§ 14 BGB)** und buche das monatlich kündbare **Pro-Abonnement** (${PRO.toFixed(2).replace(".", ",")} €/Monat im Euroraum bzw. ${PRO.toFixed(2).replace(".", ",")} $/Monat sonst, zzgl. USt., Abrechnung monatlich im Voraus über Stripe) zu den **[AGB](/de/terms)** einschließlich **[AVV](/de/dpa)**.`,
    proButton: "Zahlungspflichtig abonnieren",
    remove: "Mir ist bekannt, dass alle Daten meines Workspace **sofort und endgültig ohne Übergangsfrist gelöscht** werden. Ich möchte ausdrücklich die sofortige Löschung (statt eines Anbieterwechsels mit Abruffrist) und habe benötigte Daten zuvor exportiert.",
    removeExport: "Daten vorher exportieren (ZIP)",
  },
  dataAct: {
    title: "Anbieterwechsel und Datenzugang (EU Data Act)",
    updated: "",
    sections: [{ title: "Eigener Text", body: ["Wer diesen Dienst betreibt, setzt hier den eigenen Text ein."] }],
  },
  imprint: {
    title: "Impressum",
    missing: "Die Angaben zum Anbieter werden ergänzt.",
    labels: { representedBy: "Vertreten durch", contact: "Kontakt", phone: "Telefon", email: "E-Mail", register: "Registereintrag", vatId: "Umsatzsteuer-ID", contentResponsible: "Verantwortlich für den Inhalt" },
    disputes: {
      title: "Verbraucherstreitbeilegung",
      body: ["Wir sind nicht bereit oder verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen."],
    },
  },
  privacy: {
    title: "Datenschutzerklärung",
    updated: "",
    intro: "",
    controller: "Verantwortlicher",
    missing: "Die Angaben zum Verantwortlichen werden ergänzt.",
    contact: "Kontakt für Datenschutzanfragen",
    sections: [{ title: "Eigener Text", body: ["Wer diesen Dienst betreibt, setzt hier den eigenen Text ein."] }],
  },
};

export const legal = (l: Locale): Legal => ({ en, de })[l];
