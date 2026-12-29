/**
 * Templates for a customer journey: the stages a kind of story usually has, offered as suggestions while it is
 * told (the workshop's "typically comes now"). A template never limits what is told; "free" suggests nothing.
 * A company picks one per journey; a marketplace or a business with partners tells one journey per side.
 */
import type { Locale } from "@/i18n/locales";
import type { Packed } from "./packs";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

export type JourneyTemplate = Packed & { key: string; name: L; hint: L; stages: L[] };

export const JOURNEY_TEMPLATES: JourneyTemplate[] = [
  {
    key: "purchase",
    pack: "all",
    name: l("A first purchase", "Ein erster Kauf"),
    hint: l("One person comes to buy from you for the first time, from the first thought to the first result.", "Eine Person kauft zum ersten Mal bei dir, vom ersten Gedanken bis zum ersten Ergebnis."),
    stages: [l("The trigger", "Der Auslöser"), l("Looking around", "Das Umschauen"), l("The active search", "Die aktive Suche"), l("The decision", "Die Entscheidung"), l("The first result", "Das erste Ergebnis"), l("Coming back", "Das Wiederkommen")],
  },
  {
    key: "repeat",
    pack: "all",
    name: l("Buying again, or a subscription", "Wiederkauf oder Abo"),
    hint: l("What matters is what happens after the first purchase: getting started, the habit, staying.", "Entscheidend ist, was nach dem ersten Kauf passiert: der Einstieg, die Gewohnheit, das Bleiben."),
    stages: [l("The trigger", "Der Auslöser"), l("Trying it", "Das Ausprobieren"), l("Getting started", "Der Einstieg"), l("The first result", "Das erste Ergebnis"), l("The habit", "Die Gewohnheit"), l("Staying or leaving", "Bleiben oder gehen")],
  },
  {
    key: "b2b",
    pack: "all",
    name: l("A purchase several people decide", "Ein Kauf, bei dem mehrere entscheiden"),
    hint: l("A business buys: one person carries the story, the others appear in the scenes (the buyer, the boss, IT).", "Eine Firma kauft: Eine Person trägt die Geschichte, die anderen kommen in den Szenen vor (Einkauf, Chefin, IT)."),
    stages: [l("The problem shows", "Das Problem zeigt sich"), l("Asking around", "Herumfragen"), l("Clearing it internally", "Intern klären"), l("Comparing offers", "Angebote vergleichen"), l("The approval", "Die Freigabe"), l("Putting it to use", "Die Einführung"), l("The first result", "Das erste Ergebnis")],
  },
  {
    key: "other_side",
    pack: "all",
    name: l("The other side: a partner, supplier or provider", "Die andere Seite: Partner, Lieferant oder Anbieter"),
    hint: l("For a marketplace or a business with partners: the story of someone who works with you rather than buys from you (the restaurant, the courier, the installer).", "Für einen Marktplatz oder ein Geschäft mit Partnern: die Geschichte von jemandem, der mit dir arbeitet, statt bei dir zu kaufen (das Restaurant, der Fahrer, der Monteur)."),
    stages: [l("Hearing of it", "Davon hören"), l("Signing up", "Sich anmelden"), l("The first job", "Der erste Auftrag"), l("Getting paid", "Das erste Geld"), l("Staying", "Dabeibleiben")],
  },
  {
    key: "entry",
    pack: "all",
    name: l("A way in: one reason people come", "Ein Eingang: ein Grund, warum Menschen kommen"),
    hint: l("A short story of one reason someone starts looking, told up to where they meet you; it leads into a stage of your main journey.", "Eine kurze Geschichte zu einem Anlass, aus dem jemand anfängt zu suchen, erzählt bis dahin, wo er auf dich trifft; sie mündet in eine Station deines Hauptwegs."),
    stages: [l("The occasion", "Der Anlass"), l("The usual way", "Der übliche Weg"), l("The search", "Die Suche")],
  },
  {
    key: "free",
    pack: "all",
    name: l("Free", "Frei"),
    hint: l("No suggestions: you tell the stages as they were.", "Keine Vorschläge: Du erzählst die Stationen so, wie sie waren."),
    stages: [],
  },
];

export const JOURNEY_TEMPLATE_KEYS = JOURNEY_TEMPLATES.map((t) => t.key);
export const journeyTemplate = (key: string) => JOURNEY_TEMPLATES.find((t) => t.key === key) ?? JOURNEY_TEMPLATES.find((t) => t.key === "free")!;
