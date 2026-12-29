/**
 * The customer journeys of the sandbox's demo companies that are not among the examples on the Customer journey
 * page (`demo-companies.ts`, same key; the coffee roastery by `demoSeed` in `ops.ts`), so a demo's story, figures,
 * projects and desk speak of the same people. A demo whose key is an example's is built from that example
 * (`demoStory`). Pictures lie in `public/demo-stories/<key>-<n>.<locale>.webp`.
 */
import type { ExampleStage, JourneyExample } from "./journey-examples";
import { JOURNEY_EXAMPLES, pictureIn } from "./journey-examples";
import type { Locale } from "@/i18n/locales";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

export type DemoStory = Omit<JourneyExample, "product">;

/** The file of a demo story's picture under `public/demo-stories/`, or null. */
export const demoPictureFile = (key: string, n: number, locale: Locale) => pictureIn("demo-stories", key, n, locale);

/** What a demo company adds to a stage of the example its story is: what the customer needs, what is offered, the signal. */
export type StageFacts = Pick<ExampleStage, "need" | "offer" | "signal" | "strength" | "holdsBack" | "seen">;

/**
 * The story a demo company is built from, and where its pictures lie: a story of its own here, or the example of
 * the same key on the Customer journey page (`journey-examples.ts`), with the facts the company adds per stage.
 */
export function demoStory(key: string, facts: StageFacts[] = []) {
  const own = DEMO_STORIES.find((e) => e.key === key);
  const example = own ? null : JOURNEY_EXAMPLES.find((e) => e.key === key);
  const story = own ?? example;
  if (!story) return null;
  const dir = own ? "demo-stories" : "journey-examples";
  const at = (base: string, n: number, locale: Locale) => { const f = pictureIn(dir, base, n, locale); return f ? `${dir}/${f}` : null; };
  return {
    key, cast: story.cast,
    stages: story.stages.map((st, i) => ({ ...st, ...facts[i] })),
    /** The picture of stage n (from 1), as a path under `public/`, or null. */
    picture: (n: number, locale: Locale) => at(key, n, locale),
    /** The example's ways in, each with the pictures of its stages. */
    doors: (example?.doors ?? []).map((d, di) => ({ ...d, picture: (n: number, locale: Locale) => at(`${key}-door${di + 1}`, n, locale) })),
  };
}

export const DEMO_STORIES: DemoStory[] = [
  {
    key: "coffee",
    company: l("A local coffee roastery with a shop and an online shop", "Eine lokale Kaffeerösterei mit Laden und Onlineshop"),
    title: l("Jonas, whose coffee at home never tastes right", "Jonas, dem sein Kaffee zu Hause nie schmeckt"),
    cast: {
      who: l("Jonas, 34, works in an office and makes his own filter coffee every morning", "Jonas, 34, arbeitet im Büro und macht jeden Morgen seinen eigenen Filterkaffee"),
      look: l("Short dark hair, a short beard, round glasses, a mustard-yellow knitted jumper", "Kurze dunkle Haare, kurzer Bart, runde Brille, ein senfgelber Strickpullover"),
      world: l("A small city flat with a kitchen counter, a filter coffee machine and plants on the windowsill, and his partner; ten minutes away, our roastery with its shop, which he does not know yet", "Eine kleine Stadtwohnung mit Küchentheke, Filterkaffeemaschine und Pflanzen auf der Fensterbank, und seine Partnerin; zehn Minuten entfernt unsere Rösterei mit Laden, die er noch nicht kennt"),
    },
    stages: [
      {
        name: l("It doesn't taste right", "Er schmeckt nicht"),
        scene: {
          where: l("His kitchen on a Monday morning", "In seiner Küche an einem Montagmorgen"),
          doing: l("Takes a sip from his mug and pulls a face, the coffee machine still dripping", "Nimmt einen Schluck aus seiner Tasse und verzieht das Gesicht, die Kaffeemaschine tropft noch"),
          with: l("Alone", "Allein"),
          says: l("Bitter again. Why does it never taste like at the café?", "Schon wieder bitter. Warum schmeckt der nie wie im Café?"),
          sees: l("Nothing of us yet", "Noch nichts von uns"),
        },
        need: l("Coffee at home that tastes good", "Kaffee zu Hause, der schmeckt"), offer: l("Nothing yet: he does not know us", "Noch nichts: Er kennt uns nicht"), signal: l("None we can see", "Keines, das wir sehen"),
        strength: "interest", holdsBack: l("Thinks bitter coffee is normal at home", "Glaubt, bitterer Kaffee ist zu Hause normal"), seen: true,
      },
      {
        name: l("The usual way", "Der übliche Weg"),
        scene: {
          where: l("In the supermarket, in front of the coffee shelf", "Im Supermarkt vor dem Kaffeeregal"),
          doing: l("Takes the most expensive pack from the shelf and looks at the price", "Nimmt die teuerste Packung aus dem Regal und schaut auf den Preis"),
          with: l("Other shoppers passing by", "Andere Kunden, die vorbeigehen"),
          says: l("Twelve euros. This one has to be better.", "Zwölf Euro. Der muss ja besser sein."),
          sees: l("Nothing of us yet", "Noch nichts von uns"),
        },
        need: l("A better coffee without much effort", "Besseren Kaffee ohne viel Aufwand"), offer: l("Nothing yet", "Noch nichts"), signal: l("None we can see", "Keines, das wir sehen"),
        strength: "interest", holdsBack: l("The supermarket is on his way, we are not", "Der Supermarkt liegt auf dem Weg, wir nicht"), seen: true,
      },
      {
        name: l("A new machine?", "Eine neue Maschine?"),
        scene: {
          where: l("On his sofa in the evening, a few days later", "Abends auf seinem Sofa, ein paar Tage später"),
          doing: l("Looks at expensive coffee machines on his laptop, the expensive pack on the table beside him", "Schaut sich am Laptop teure Kaffeemaschinen an, die teure Packung neben sich auf dem Tisch"),
          with: l("His partner, looking sceptically at the screen", "Seine Partnerin, die skeptisch auf den Bildschirm schaut"),
          says: l("Still bitter. Maybe it's the machine…", "Immer noch bitter. Vielleicht liegt's an der Maschine …"),
          sees: l("Nothing of us yet", "Noch nichts von uns"),
        },
        need: l("To find out what is really wrong", "Herauszufinden, woran es wirklich liegt"), offer: l("Nothing yet", "Noch nichts"), signal: l("None we can see", "Keines, das wir sehen"),
        strength: "interest", holdsBack: l("About to spend 600 euros on the wrong thing", "Kurz davor, 600 Euro für das Falsche auszugeben"), seen: true,
      },
      {
        name: l("He asks the AI", "Er fragt die KI"),
        scene: {
          where: l("On his sofa, the same evening", "Auf seinem Sofa, am selben Abend"),
          doing: l("Types his question into an AI chat on his phone and reads the answer: roast date, grinding fresh, the right grind; the machine is rarely to blame", "Tippt seine Frage auf dem Handy in einen KI-Chat und liest die Antwort: Röstdatum, frisch mahlen, der richtige Mahlgrad; die Maschine ist selten schuld"),
          with: l("Alone, the laptop closed beside him", "Allein, der Laptop zugeklappt neben ihm"),
          says: l("It's not the machine at all?", "Es liegt gar nicht an der Maschine?"),
          sees: l("Nothing of us yet, only the idea: freshly roasted beans", "Noch nichts von uns, nur die Idee: frisch geröstete Bohnen"),
        },
        need: l("To understand why his coffee is bitter", "Zu verstehen, warum sein Kaffee bitter ist"), offer: l("Clear answers on our website that an AI can find and pass on", "Klare Antworten auf unserer Website, die eine KI findet und weitergibt"), signal: l("A question about fresh roasting", "Eine Frage nach frischer Röstung"),
        strength: "interest", holdsBack: l("Thinks fresh roasts are only for experts", "Hält frische Röstung für etwas für Kenner"), seen: false,
      },
      {
        name: l("Is there one nearby?", "Gibt's das hier?"),
        scene: {
          where: l("On his sofa, a minute later", "Auf seinem Sofa, eine Minute später"),
          doing: l("Asks the chat where to get freshly roasted coffee nearby and reads that a small roastery ten minutes away has tastings on Saturdays and helps with the grind", "Fragt den Chat, wo es in der Nähe frisch gerösteten Kaffee gibt, und liest, dass eine kleine Rösterei zehn Minuten entfernt samstags Probieren anbietet und beim Mahlgrad hilft"),
          with: l("Alone", "Allein"),
          says: l("Ten minutes from here? I had no idea.", "Zehn Minuten von hier? Wusste ich gar nicht."),
          sees: l("Our roastery named in the AI's answer", "Unsere Rösterei in der Antwort der KI"),
        },
        need: l("Fresh coffee close by", "Frischen Kaffee in der Nähe"), offer: l("Being named, with a reason: tasting on Saturdays, advice on the grind", "Genannt werden, mit Grund: samstags probieren, Beratung zum Mahlgrad"), signal: l("Named by AI chats for the questions our customers ask", "Von KI-Chats genannt bei den Fragen unserer Kunden"),
        strength: "interest", holdsBack: l("Never heard of us", "Hat noch nie von uns gehört"), seen: false,
      },
      {
        name: l("He looks at us", "Er schaut uns an"),
        scene: {
          where: l("At his desk at work, in the lunch break", "An seinem Schreibtisch im Büro, in der Mittagspause"),
          doing: l("Looks at photos of the roastery shop and reads reviews, a sandwich in his hand", "Schaut sich Fotos vom Röstereiladen an und liest Bewertungen, ein Brot in der Hand"),
          with: l("Alone", "Allein"),
          says: l("\"Takes time, explains everything.\" On Saturday I'll drop by.", "„Nimmt sich Zeit, erklärt alles.“ Samstag fahr ich vorbei."),
          sees: l("Our website, the reviews and the opening hours", "Unsere Website, die Bewertungen und die Öffnungszeiten"),
        },
        need: l("To know it is worth the trip", "Zu wissen, dass sich der Weg lohnt"), offer: l("Our story, honest reviews, opening hours, tasting every Saturday", "Unsere Geschichte, ehrliche Bewertungen, Öffnungszeiten, Probieren jeden Samstag"), signal: l("Visits to our website and our map profile", "Besuche auf unserer Website und unserem Kartenprofil"),
        strength: "contact", holdsBack: l("Out of his usual way", "Nicht auf seinem üblichen Weg"), seen: true,
      },
      {
        name: l("In the roastery", "In der Rösterei"),
        scene: {
          where: l("In our roastery shop on a Saturday morning, the roaster running in the back", "In unserem Röstereiladen an einem Samstagvormittag, hinten läuft die Röstmaschine"),
          doing: l("Tastes two coffees at the counter while our roaster shows him the right grind on a hand grinder", "Probiert an der Theke zwei Kaffees, während unser Röster ihm an einer Handmühle den richtigen Mahlgrad zeigt"),
          with: l("Our roaster behind the counter, friendly and taking his time", "Unser Röster hinter der Theke, freundlich und mit Zeit"),
          says: l("That's the difference? I'll take both, and the grinder.", "Das ist der Unterschied? Ich nehm beide, und die Mühle."),
          sees: l("Our counter with fresh bags, each with its roast date", "Unsere Theke mit frischen Tüten, jede mit ihrem Röstdatum"),
        },
        need: l("Advice he can follow at home", "Eine Beratung, die er zu Hause umsetzen kann"), offer: l("Tasting, advice on the grind, fresh beans, grinders and filters", "Probieren, Beratung zum Mahlgrad, frische Bohnen, Mühlen und Filter"), signal: l("Buys in the shop", "Kauft im Laden"),
        strength: "buying", holdsBack: l("A busy Saturday with no time for him", "Ein voller Samstag ohne Zeit für ihn"), seen: true, kpi: "revenue_per_day",
      },
      {
        name: l("The first cup", "Die erste Tasse"),
        scene: {
          where: l("His kitchen the next morning, sunlight on the counter", "Seine Küche am nächsten Morgen, Sonne auf der Theke"),
          doing: l("Grinds the beans himself, sets the grinder as he was shown and smells the first cup", "Mahlt die Bohnen selbst, stellt die Mühle ein, wie es ihm gezeigt wurde, und riecht an der ersten Tasse"),
          with: l("His partner, looking over his shoulder", "Seine Partnerin, die ihm über die Schulter schaut"),
          says: l("That's it. That's how it should taste.", "Das ist er. So muss der schmecken."),
          sees: l("Our bag on the counter with a small brewing card", "Unsere Tüte auf der Theke mit einer kleinen Brühkarte"),
        },
        need: l("To get it right on his own", "Es allein richtig hinzubekommen"), offer: l("A brewing card in every bag", "Eine Brühkarte in jeder Tüte"), signal: l("A message or a review after the first cups", "Eine Nachricht oder Bewertung nach den ersten Tassen"),
        strength: "contact", holdsBack: l("One wrong setting and it is bitter again", "Eine falsche Einstellung, und er ist wieder bitter"), seen: true,
      },
      {
        name: l("He tells everyone", "Er erzählt es allen"),
        scene: {
          where: l("His living room on a Sunday afternoon", "Sein Wohnzimmer an einem Sonntagnachmittag"),
          doing: l("Pours coffee for friends and proudly shows them the bag", "Schenkt Freunden Kaffee ein und zeigt stolz die Tüte"),
          with: l("Two friends at the table, delighted at the first sip", "Zwei Freunde am Tisch, begeistert vom ersten Schluck"),
          says: l("From the roastery round the corner. You have to go.", "Aus der Rösterei um die Ecke. Da müsst ihr hin."),
          sees: l("Our bag, passed from hand to hand", "Unsere Tüte, die von Hand zu Hand geht"),
        },
        need: l("To share what he found", "Zu teilen, was er gefunden hat"), offer: l("A card for a friend's first bag", "Eine Karte für die erste Tüte eines Freundes"), signal: l("New customers who name him", "Neue Kunden, die ihn nennen"),
        strength: "interest", holdsBack: l("Nothing makes passing it on easy", "Nichts macht das Weitersagen leicht"), seen: false,
      },
      {
        name: l("A regular", "Stammkunde"),
        scene: {
          where: l("At his kitchen counter, three weeks later", "An seiner Küchentheke, drei Wochen später"),
          doing: l("Scans the code on the almost empty bag and takes the subscription online", "Scannt den Code auf der fast leeren Tüte und schließt online das Abo ab"),
          with: l("Alone, the grinder beside him", "Allein, die Mühle neben sich"),
          says: l("Every three weeks, then I never run out.", "Alle drei Wochen, dann geht er mir nie aus."),
          sees: l("Our online shop: freshly roasted, out tomorrow, and the subscription", "Unseren Onlineshop: frisch geröstet, geht morgen raus, und das Abo"),
        },
        need: l("Fresh coffee without thinking of it", "Frischen Kaffee, ohne daran zu denken"), offer: l("Reordering by the code on the bag, a subscription every few weeks", "Nachbestellen über den Code auf der Tüte, ein Abo alle paar Wochen"), signal: l("Orders again within six weeks, or subscribes", "Bestellt innerhalb von sechs Wochen erneut oder schließt ein Abo ab"),
        strength: "buying", holdsBack: l("Forgets until the bag is empty", "Vergisst es, bis die Tüte leer ist"), seen: false,
      },
    ],
  },
];
