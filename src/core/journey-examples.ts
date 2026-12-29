/**
 * Customer journeys of invented companies, told as scenes, for the founder to look at before building their own:
 * the empty Customer journey page shows them. Each is a company that sells one product, and the story follows one
 * real-looking customer from the first thought to buying it and the first result, in the way `map_journey` asks
 * for it. They are ordered by how well the kind of business fits the co-founder (market size, pressure to win
 * customers, ability to pay, at home with AI), after the photography channel the public pages tell of, which comes
 * first because the first is the sandbox offered first. The pictures are drawn once from the platform's own prompt
 * (`messages.journeyPrompt`) and lie in `public/journey-examples/<key>-<n>.<locale>.webp`; a story without them
 * is shown with drawn placeholders. The sandbox's demo companies have stories of their own (`demo-stories.ts`).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Locale } from "@/i18n/locales";
import type { Packed } from "./packs";

type L = Record<Locale, string>;
const l = (en: string, de: string): L => ({ en, de });

export type ExampleStage = {
  name: L;
  scene: { where: L; doing: L; with: L; says: L; sees: L };
  /** What the rest of a stage says, where the example is also the demo company's journey. */
  need?: L; offer?: L; signal?: L; strength?: "interest" | "contact" | "buying"; holdsBack?: L; seen?: boolean; kpi?: string;
};
export type JourneyExample = Packed & {
  key: string;
  /** What the company is, in a few words: the example's heading. */
  company: L;
  /** What it sells, the product this story wins a customer for. */
  product: L;
  /** Whose story it is, by their role rather than a name, so it is understood at once. */
  title: L;
  cast: { who: L; look: L; world: L };
  stages: ExampleStage[];
  /**
   * Ways in: short stories of the different reasons people start looking, each with its own main character, told
   * up to where they meet the company, leading into the stage of `stages` at `leadsInto` (from 0). Their pictures
   * are `<key>-door<d>-<n>` (both from 1).
   */
  doors?: { name: L; cast: { who: L; look: L; world: L }; leadsInto: number; stages: ExampleStage[] }[];
};

/**
 * The file of a story's picture under `public/<dir>/`, if it has been drawn: one with the words in the bubble in
 * this language (`<key>-<n>.<locale>.webp`, or .png, .jpg) first, else one in another language, else one for
 * every language. Its name, or null.
 */
export function pictureIn(dir: string, key: string, n: number, locale: Locale) {
  const bases = [`${key}-${n}.${locale}`, `${key}-${n}.${locale === "de" ? "en" : "de"}`, `${key}-${n}`];
  return bases.flatMap((b) => ["webp", "png", "jpg"].map((ext) => `${b}.${ext}`)).find((f) => existsSync(join(process.cwd(), "public", dir, f))) ?? null;
}

/** The file of an example's picture under `public/journey-examples/`, or null. */
export const examplePictureFile = (key: string, n: number, locale: Locale) => pictureIn("journey-examples", key, n, locale);

export const JOURNEY_EXAMPLES: JourneyExample[] = [
  {
    key: "photo_channel",
    pack: "all",
    company: l("Photography channel with a newsletter and a membership", "Fotografie-Kanal mit Newsletter und Mitgliedschaft"),
    product: l("A yearly membership for €59: workshops, photo walks and a word on your photos, beside the free videos and the morning newsletter", "Eine Jahresmitgliedschaft für 59 €: Workshops, Fotowalks und ein Wort zu deinen Fotos, neben den kostenlosen Videos und dem Morgen-Newsletter"),
    title: l("Four reasons to take a camera off auto, one way to the first photo walk", "Vier Gründe, die Kamera von der Automatik zu holen, ein Weg zum ersten Fotowalk"),
    cast: {
      who: l("A bicycle mechanic in his late twenties who bought a second-hand camera and shoots everything on auto", "Ein Fahrradmechaniker Ende 20, der sich eine gebrauchte Kamera gekauft hat und alles auf Automatik fotografiert"),
      look: l("Short dark curls under a grey beanie, a dark green work jacket with rolled-up sleeves, a black camera on a strap over his shoulder", "Kurze dunkle Locken unter einer grauen Mütze, eine dunkelgrüne Arbeitsjacke mit hochgekrempelten Ärmeln, eine schwarze Kamera am Gurt über der Schulter"),
      world: l("A small flat above the bike workshop where he works, in a harbour city with cranes, bridges and wet streets at night", "Eine kleine Wohnung über der Fahrradwerkstatt, in der er arbeitet, in einer Hafenstadt mit Kränen, Brücken und nassen Straßen bei Nacht"),
    },
    stages: [
      {
        name: l("The whole video", "Das ganze Video"),
        scene: {
          where: l("On his sofa in the evening, the camera on his knees", "Abends auf seinem Sofa, die Kamera auf den Knien"),
          doing: l("Watches our twelve-minute video on night photography on his laptop, pauses it and turns the dial of his camera away from auto", "Schaut auf dem Laptop unser zwölfminütiges Video zur Nachtfotografie, hält es an und dreht das Rad seiner Kamera weg von der Automatik"),
          with: l("Alone, a mug of tea on the floor", "Allein, ein Becher Tee auf dem Boden"),
          says: l("Longer shutter, a steady hand. That's all?", "Länger belichten, ruhige Hand. Mehr ist das nicht?"),
          sees: l("Our video: our photographer, blond bob and yellow rain jacket, at the harbour at night with her tripod, and below it the morning newsletter", "Unser Video: unsere Fotografin mit blondem Bob und gelber Regenjacke nachts am Hafen mit ihrem Stativ, darunter der Morgen-Newsletter"),
        },
      },
      {
        name: l("The morning newsletter", "Der Morgen-Newsletter"),
        scene: {
          where: l("In the tram on his way to the workshop, early in the morning", "Frühmorgens in der Straßenbahn auf dem Weg zur Werkstatt"),
          doing: l("Reads our newsletter on his phone: one photo, one tip, three readers' photos", "Liest auf dem Handy unseren Newsletter: ein Foto, ein Tipp, drei Fotos von Lesern"),
          with: l("Sleepy commuters around him", "Verschlafene Pendler um ihn herum"),
          says: l("One tip a day. That I can do.", "Ein Tipp am Tag. Das schaff ich."),
          sees: l("Our morning newsletter with the tip of the day and three readers' photos", "Unseren Morgen-Newsletter mit dem Tipp des Tages und drei Fotos von Lesern"),
        },
      },
      {
        name: l("The challenge", "Die Challenge"),
        scene: {
          where: l("At the harbour at dusk, cranes in the background", "In der Dämmerung am Hafen, im Hintergrund Kräne"),
          doing: l("Sets up a cheap tripod and photographs the light trails of passing cars for our free challenge of the month", "Stellt ein günstiges Stativ auf und fotografiert für unsere kostenlose Challenge des Monats die Lichtspuren vorbeifahrender Autos"),
          with: l("Alone, a cyclist rolling past", "Allein, ein Radfahrer rollt vorbei"),
          says: l("My first photo without auto.", "Mein erstes Foto ohne Automatik."),
          sees: l("Our challenge of the month, light trails, on his phone propped against the railing", "Unsere Challenge des Monats, Lichtspuren, auf seinem Handy, das am Geländer lehnt"),
        },
      },
      {
        name: l("Becoming a member", "Mitglied werden"),
        scene: {
          where: l("At his kitchen table, his challenge photo on the laptop", "An seinem Küchentisch, sein Challenge-Foto auf dem Laptop"),
          doing: l("Reads our photographer's short comment on his photo and clicks on the membership", "Liest den kurzen Kommentar unserer Fotografin zu seinem Foto und klickt auf die Mitgliedschaft"),
          with: l("Alone", "Allein"),
          says: l("Fifty-nine a year, and a photo walk with her? I'm in.", "Neunundfünfzig im Jahr, und ein Fotowalk mit ihr? Bin dabei."),
          sees: l("Our membership page with the dates of the next photo walks and workshops", "Unsere Seite zur Mitgliedschaft mit den Terminen der nächsten Fotowalks und Workshops"),
        },
      },
      {
        name: l("The photo walk", "Der Fotowalk"),
        scene: {
          where: l("In the old town at the blue hour, wet cobblestones", "In der Altstadt zur blauen Stunde, nasses Kopfsteinpflaster"),
          doing: l("Looks at the screen of his camera while our photographer points at a street lamp", "Schaut auf das Display seiner Kamera, während unsere Fotografin auf eine Straßenlaterne zeigt"),
          with: l("Our photographer, a woman in her late thirties with a blond bob and a yellow rain jacket, and ten members with cameras", "Unsere Fotografin, eine Frau Ende 30 mit blondem Bob und gelber Regenjacke, und zehn Mitglieder mit Kameras"),
          says: l("Oh! Focus on the lamp, not the street!", "Ach so! Auf die Laterne scharfstellen, nicht auf die Straße!"),
          sees: l("Our photo walk for members, our photographer with the group", "Unseren Fotowalk für Mitglieder, unsere Fotografin mit der Gruppe"),
        },
      },
      {
        name: l("His photo in the newsletter", "Sein Foto im Newsletter"),
        scene: {
          where: l("At the counter of the bike workshop, early in the morning", "Frühmorgens am Tresen der Fahrradwerkstatt"),
          doing: l("Shows his boss on his phone that his photo from the walk is one of the three readers' photos in today's newsletter", "Zeigt seiner Chefin auf dem Handy, dass sein Foto vom Walk eines der drei Leserfotos im heutigen Newsletter ist"),
          with: l("His boss, a woman in her fifties in blue overalls, impressed", "Seine Chefin, eine Frau Mitte 50 im Blaumann, beeindruckt"),
          says: l("That's mine! Sent to eighteen thousand people.", "Das ist meins! An achtzehntausend Leute."),
          sees: l("Our newsletter with his photo among the readers' photos", "Unseren Newsletter mit seinem Foto unter den Leserfotos"),
        },
      },
      {
        name: l("Passing it on", "Weitererzählen"),
        scene: {
          where: l("At a friend's birthday party in a small kitchen", "Auf dem Geburtstag eines Freundes in einer kleinen Küche"),
          doing: l("Sends a friend who complains about his blurred party photos the link to our video and to this month's challenge", "Schickt einem Freund, der über seine verwackelten Partyfotos klagt, den Link zu unserem Video und zur Challenge des Monats"),
          with: l("His friend with a camera in his hand, guests in the background", "Sein Freund mit einer Kamera in der Hand, im Hintergrund Gäste"),
          says: l("Watch this one video, then do the challenge with me.", "Schau dir dieses eine Video an, dann machst du die Challenge mit mir."),
          sees: l("Our video and the challenge on his friend's phone", "Unser Video und die Challenge auf dem Handy seines Freundes"),
        },
      },
    ],
    doors: [
      {
        name: l("A short that caught him", "Ein Short, der hängen bleibt"),
        cast: {
          who: l("A bicycle mechanic in his late twenties who bought a second-hand camera and shoots everything on auto", "Ein Fahrradmechaniker Ende 20, der sich eine gebrauchte Kamera gekauft hat und alles auf Automatik fotografiert"),
          look: l("Short dark curls under a grey beanie, a dark green work jacket with rolled-up sleeves, a black camera on a strap over his shoulder", "Kurze dunkle Locken unter einer grauen Mütze, eine dunkelgrüne Arbeitsjacke mit hochgekrempelten Ärmeln, eine schwarze Kamera am Gurt über der Schulter"),
          world: l("A small flat above the bike workshop where he works, in a harbour city with cranes, bridges and wet streets at night", "Eine kleine Wohnung über der Fahrradwerkstatt, in der er arbeitet, in einer Hafenstadt mit Kränen, Brücken und nassen Straßen bei Nacht"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Grainy at night", "Verrauscht bei Nacht"),
            scene: {
              where: l("On a bridge over the harbour at night", "Nachts auf einer Brücke über dem Hafen"),
              doing: l("Looks at the screen of his second-hand camera: the harbour lights are a grainy blur", "Schaut auf das Display seiner gebrauchten Kamera: Die Lichter des Hafens sind ein verrauschter Fleck"),
              with: l("Alone, the cranes lit up behind him", "Allein, hinter ihm die beleuchteten Kräne"),
              says: l("In real life it looks so much better.", "In echt sieht das so viel besser aus."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("On his sofa, the thick camera manual open on his knees", "Auf seinem Sofa, die dicke Anleitung der Kamera aufgeschlagen auf den Knien"),
              doing: l("Leafs through the manual, then turns the dial back to auto with a sigh", "Blättert in der Anleitung und dreht das Rad dann seufzend zurück auf Automatik"),
              with: l("Alone", "Allein"),
              says: l("Three hundred pages. I'll leave it on auto.", "Dreihundert Seiten. Ich lass es auf Automatik."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The short", "Der Short"),
            scene: {
              where: l("In bed late at night, his phone in his hand", "Spät abends im Bett, das Handy in der Hand"),
              doing: l("Stops at a 40-second short in which a harbour at night turns sharp in three settings, watches it twice and taps on the whole video", "Bleibt an einem 40-Sekunden-Short hängen, in dem ein Hafen bei Nacht mit drei Einstellungen scharf wird, schaut ihn zweimal und tippt aufs ganze Video"),
              with: l("Alone", "Allein"),
              says: l("Three settings? Show me.", "Drei Einstellungen? Zeig her."),
              sees: l("Our short: our photographer, blond bob and yellow rain jacket, at the harbour, three settings, and the link to the whole video", "Unseren Short: unsere Fotografin mit blondem Bob und gelber Regenjacke am Hafen, drei Einstellungen, und der Link zum ganzen Video"),
            },
          },
        ],
      },
      {
        name: l("Sharp photos of the kids", "Scharfe Fotos von den Kindern"),
        cast: {
          who: l("A father in his early forties, a carpenter, whose photos of his daughter's football matches are always blurred", "Ein Vater Anfang 40, Tischler, dessen Fotos von den Fußballspielen seiner Tochter immer verwackelt sind"),
          look: l("Broad shoulders, a short reddish beard, a red and black checked flannel shirt, a camera with a long zoom lens", "Breite Schultern, ein kurzer rötlicher Bart, ein rot-schwarz kariertes Flanellhemd, eine Kamera mit langem Zoomobjektiv"),
          world: l("A small-town football pitch on Saturday mornings, his carpentry workshop full of sawdust, a family kitchen", "Ein Kleinstadt-Fußballplatz am Samstagmorgen, seine Tischlerwerkstatt voller Sägespäne, eine Familienküche"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Blurred again", "Wieder verwackelt"),
            scene: {
              where: l("On the touchline of a children's football pitch on a Saturday morning", "Am Spielfeldrand eines Kinder-Fußballplatzes an einem Samstagmorgen"),
              doing: l("Looks at the screen of his camera: his daughter's goal is a blur", "Schaut auf das Display seiner Kamera: Das Tor seiner Tochter ist nur ein Wischer"),
              with: l("Other parents cheering beside him", "Andere Eltern, die neben ihm jubeln"),
              says: l("Her first goal, and it's all a blur.", "Ihr erstes Tor, und alles verwischt."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At his kitchen table in the evening", "Abends an seinem Küchentisch"),
              doing: l("Looks at an expensive new lens on his laptop, the price circled on a notepad beside it", "Schaut sich am Laptop ein teures neues Objektiv an, daneben auf einem Block der Preis eingekreist"),
              with: l("His wife, raising an eyebrow", "Seine Frau, die eine Augenbraue hebt"),
              says: l("Twelve hundred euros. Is it the lens?", "Zwölfhundert Euro. Liegt's am Objektiv?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On his sofa, the same evening", "Auf seinem Sofa, am selben Abend"),
              doing: l("Searches on a video site how to take sharp photos of children running, and clicks on our video near the top, shutter speed explained at a football pitch", "Sucht auf einer Videoplattform, wie man rennende Kinder scharf fotografiert, und klickt weit oben auf unser Video, Belichtungszeit erklärt am Fußballplatz"),
              with: l("Alone", "Allein"),
              says: l("It's the shutter speed, not the lens?", "Es liegt an der Belichtungszeit, nicht am Objektiv?"),
              sees: l("Our video on sharp photos in motion among the search results", "Unser Video zu scharfen Fotos in Bewegung in den Suchergebnissen"),
            },
          },
        ],
      },
      {
        name: l("A guest on another channel", "Zu Gast bei einem anderen Kanal"),
        cast: {
          who: l("A student in her early twenties who saves for travelling and has a new camera", "Eine Studentin Anfang 20, die fürs Reisen spart und eine neue Kamera hat"),
          look: l("Long black braids, a mustard-yellow hoodie, a small camera on a wrist strap", "Lange schwarze Zöpfe, ein senfgelber Hoodie, eine kleine Kamera an einer Handschlaufe"),
          world: l("A room in a shared flat with a world map on the wall and a backpack by the door, mountains on her last trip", "Ein WG-Zimmer mit einer Weltkarte an der Wand und einem Rucksack an der Tür, Berge auf ihrer letzten Reise"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Flat photos", "Flache Fotos"),
            scene: {
              where: l("In her room in the shared flat, the backpack still unpacked", "In ihrem WG-Zimmer, der Rucksack noch nicht ausgepackt"),
              doing: l("Scrolls through her travel photos on her laptop: the mountains look flat and grey", "Scrollt am Laptop durch ihre Reisefotos: Die Berge sehen flach und grau aus"),
              with: l("Alone", "Allein"),
              says: l("It was so beautiful there. Why doesn't it show?", "Da war es so schön. Warum sieht man das nicht?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("On her bed", "Auf ihrem Bett"),
              doing: l("Puts filter after filter over a photo in an app on her phone, each one more garish", "Legt in einer App auf dem Handy Filter um Filter über ein Foto, einer greller als der andere"),
              with: l("Her flatmate looking over her shoulder", "Ihre Mitbewohnerin, die ihr über die Schulter schaut"),
              says: l("Now it just looks fake.", "Jetzt sieht's nur noch künstlich aus."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The guest", "Der Gast"),
            scene: {
              where: l("On the sofa of the shared flat, the laptop on her knees", "Auf dem WG-Sofa, den Laptop auf den Knien"),
              doing: l("Watches a travel channel she follows, where our photographer is the guest on a mountain hike and shows how to use the morning light, then clicks the link below the video", "Schaut einen Reisekanal, dem sie folgt, in dem unsere Fotografin bei einer Bergwanderung zu Gast ist und zeigt, wie man das Morgenlicht nutzt, und klickt dann den Link unter dem Video"),
              with: l("Alone, a bowl of noodles beside her", "Allein, neben ihr eine Schüssel Nudeln"),
              says: l("Morning light, not filters. I'll follow her.", "Morgenlicht statt Filter. Der folg ich."),
              sees: l("Our photographer, blond bob and yellow rain jacket, as a guest on another travel channel, and our link below the video", "Unsere Fotografin mit blondem Bob und gelber Regenjacke zu Gast bei einem anderen Reisekanal, und unser Link unter dem Video"),
            },
          },
        ],
      },
      {
        name: l("A camera for Christmas", "Eine Kamera zu Weihnachten"),
        cast: {
          who: l("A retired train driver in his late sixties whose children gave him a camera for Christmas", "Ein Lokführer im Ruhestand Ende 60, dem seine Kinder zu Weihnachten eine Kamera geschenkt haben"),
          look: l("Short white hair, a white moustache, a dark blue cardigan over a checked shirt, reading glasses on a cord", "Kurze weiße Haare, ein weißer Schnurrbart, eine dunkelblaue Strickjacke über einem karierten Hemd, eine Lesebrille an einer Kordel"),
          world: l("A terraced house with a garden and a bird feeder, Christmas lights in the window, his teenage grandson visiting", "Ein Reihenhaus mit Garten und Vogelhäuschen, Lichterketten im Fenster, sein Enkel im Teenageralter zu Besuch"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The present", "Das Geschenk"),
            scene: {
              where: l("In the living room on Christmas Eve, the tree behind him", "Am Heiligabend im Wohnzimmer, hinter ihm der Baum"),
              doing: l("Unwraps a camera and holds it at arm's length, unsure", "Packt eine Kamera aus und hält sie unsicher auf Armlänge von sich"),
              with: l("His daughter and his grandson, watching expectantly", "Seine Tochter und sein Enkel, die gespannt zuschauen"),
              says: l("And what do I do with that?", "Und was mach ich jetzt damit?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At the dining table between Christmas and New Year", "Zwischen den Jahren am Esstisch"),
              doing: l("Squints at the camera's menu through his reading glasses; every photo of the bird feeder is too dark", "Blinzelt durch seine Lesebrille ins Menü der Kamera; jedes Foto vom Vogelhäuschen ist zu dunkel"),
              with: l("Alone, the bird feeder outside the window", "Allein, draußen vor dem Fenster das Vogelhäuschen"),
              says: l("All these menus. And everything is dark.", "Lauter Menüs. Und alles ist dunkel."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The recommendation", "Die Empfehlung"),
            scene: {
              where: l("On the sofa in front of the television", "Auf dem Sofa vor dem Fernseher"),
              doing: l("Watches as his grandson puts our channel on the television and starts our video for the first week with a new camera", "Schaut zu, wie sein Enkel unseren Kanal auf den Fernseher holt und unser Video für die erste Woche mit einer neuen Kamera startet"),
              with: l("His grandson, a teenager in a hoodie, holding the remote", "Sein Enkel, ein Teenager im Hoodie, mit der Fernbedienung in der Hand"),
              says: l("Her I understand. One setting at a time.", "Die versteh ich. Eine Einstellung nach der anderen."),
              sees: l("Our video for the first week with a new camera on his television", "Unser Video für die erste Woche mit der neuen Kamera auf seinem Fernseher"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "club_app",
    pack: "all",
    company: l("App for sports clubs", "App für Sportvereine"),
    product: l("A subscription per club: training times, messages and sign-ups in one app", "Ein Abo pro Verein: Trainingszeiten, Nachrichten und Anmeldungen in einer App"),
    title: l("Four reasons a club looks for help, one way to a quiet Saturday", "Vier Gründe, warum ein Verein Hilfe sucht, ein Weg zum ruhigen Samstag"),
    cast: {
      who: l("The volunteer chairwoman of a small-town sports club with 300 members, early fifties, works part-time at a bank", "Die ehrenamtliche Vorsitzende eines Sportvereins in einer Kleinstadt mit 300 Mitgliedern, Anfang 50, arbeitet halbtags in einer Bank"),
      look: l("Short red hair, a green club tracksuit jacket, a whistle on a cord around her neck", "Kurze rote Haare, eine grüne Trainingsjacke des Vereins, eine Trillerpfeife an einer Schnur um den Hals"),
      world: l("A small sports ground with a clubhouse, and her kitchen table covered in folders", "Ein kleiner Sportplatz mit Vereinsheim, und ihr Küchentisch voller Ordner"),
    },
    stages: [
      {
        name: l("Trying it", "Ausprobieren"),
        scene: {
          where: l("At home on a Sunday afternoon", "Zu Hause an einem Sonntagnachmittag"),
          doing: l("Sets up her club on the laptop and loads the member list into it", "Richtet am Laptop ihren Verein ein und lädt die Mitgliederliste hinein"),
          with: l("Alone, the cat on the table", "Allein, die Katze auf dem Tisch"),
          says: l("Fifteen minutes and all the teams are in.", "Fünfzehn Minuten, und alle Mannschaften sind drin."),
          sees: l("Our setup with her club's teams, free for the first weeks", "Unsere Einrichtung mit den Mannschaften ihres Vereins, die ersten Wochen kostenlos"),
        },
      },
      {
        name: l("The doubt", "Der Zweifel"),
        scene: {
          where: l("In the clubhouse after training, by the trophy cabinet", "Im Vereinsheim nach dem Training, neben der Pokalvitrine"),
          doing: l("Holds out her phone to the club's oldest coach, who squints at it with his reading glasses pushed up", "Hält dem ältesten Trainer des Vereins ihr Handy hin, der mit hochgeschobener Lesebrille darauf blinzelt"),
          with: l("The oldest coach, in a worn tracksuit, arms crossed", "Der älteste Trainer, im abgewetzten Trainingsanzug, mit verschränkten Armen"),
          says: l("Just one button: coming or not. That's all.", "Nur ein Knopf: komme oder komme nicht. Mehr nicht."),
          sees: l("Our app on her phone with the big yes and no buttons", "Unsere App auf ihrem Handy mit den großen Ja- und Nein-Knöpfen"),
        },
      },
      {
        name: l("Convincing the board", "Den Vorstand überzeugen"),
        scene: {
          where: l("A board meeting in the clubhouse", "Vorstandssitzung im Vereinsheim"),
          doing: l("Shows the app on her laptop and points at the price", "Zeigt die App auf ihrem Laptop und deutet auf den Preis"),
          with: l("The treasurer, sceptical with arms crossed, and two other board members", "Der Kassenwart, skeptisch mit verschränkten Armen, und zwei weitere Vorstandsmitglieder"),
          says: l("It costs less than the stamps for our letters.", "Das kostet weniger als das Porto für unsere Briefe."),
          sees: l("Our price for a club of their size", "Unseren Preis für einen Verein ihrer Größe"),
        },
      },
      {
        name: l("The first weekend", "Das erste Wochenende"),
        scene: {
          where: l("At the sports ground on a Saturday morning", "Auf dem Sportplatz an einem Samstagmorgen"),
          doing: l("Looks up from her phone at a full team ready to play, every child there", "Schaut vom Handy auf eine vollständige Mannschaft, jedes Kind ist da"),
          with: l("The coach and the children of the youth team", "Der Trainer und die Kinder der Jugendmannschaft"),
          says: l("Everyone's here, and nobody had to call me.", "Alle da, und keiner musste mich anrufen."),
          sees: l("Our sign-up list on her phone, everyone confirmed", "Unsere Zusageliste auf ihrem Handy, alle bestätigt"),
        },
      },
      {
        name: l("A quiet Saturday", "Ein ruhiger Samstag"),
        scene: {
          where: l("At her kitchen table on a Saturday morning, sun through the window", "An ihrem Küchentisch an einem Samstagmorgen, Sonne durchs Fenster"),
          doing: l("Eats breakfast with the newspaper, her phone lying silent beside the bread basket, the folders gone from the table", "Frühstückt mit der Zeitung, das Handy liegt still neben dem Brotkorb, die Ordner sind vom Tisch verschwunden"),
          with: l("Her husband pouring coffee", "Ihr Mann, der Kaffee einschenkt"),
          says: l("Breakfast on a Saturday. I'd forgotten what that's like.", "Frühstück am Samstag. Hatte ich ganz vergessen."),
          sees: l("Our app quiet on her phone, everything already arranged", "Unsere App still auf ihrem Handy, alles schon geregelt"),
        },
      },
      {
        name: l("The general meeting", "Die Mitgliederversammlung"),
        scene: {
          where: l("In the clubhouse at the annual general meeting, rows of chairs", "Im Vereinsheim bei der Jahreshauptversammlung, Stuhlreihen"),
          doing: l("Stands at the front and shows the year's sign-ups on the projector while members applaud", "Steht vorne und zeigt am Beamer die Zusagen des Jahres, während die Mitglieder klatschen"),
          with: l("The treasurer, nodding now, and the members", "Der Kassenwart, der jetzt nickt, und die Mitglieder"),
          says: l("Not one match called off because people were missing.", "Kein einziges Spiel abgesagt, weil Leute gefehlt haben."),
          sees: l("Our app's overview of the season on the projector, and the renewal of the subscription", "Die Saisonübersicht unserer App am Beamer, und die Verlängerung des Abos"),
        },
      },
      {
        name: l("She passes it on", "Sie erzählt es weiter"),
        scene: {
          where: l("At a meeting of the district's sports clubs, in a function room", "Beim Treffen der Sportvereine des Kreises, in einem Saal"),
          doing: l("Shows her phone to other chairpeople who complain about the same chaos", "Zeigt ihr Handy anderen Vorsitzenden, die über dasselbe Chaos klagen"),
          with: l("Three chairpeople of other clubs, leaning in", "Drei Vorsitzende anderer Vereine, die sich vorbeugen"),
          says: l("Since then nobody rings me on Saturdays.", "Seitdem ruft mich samstags keiner mehr an."),
          sees: l("Our app on her phone, passed round the table", "Unsere App auf ihrem Handy, die in der Runde herumgeht"),
        },
      },
    ],
    doors: [
      {
        name: l("Lost in group chats", "Untergehen in Gruppenchats"),
        cast: {
          who: l("The volunteer chairwoman of a small-town sports club with 300 members, early fifties, works part-time at a bank", "Die ehrenamtliche Vorsitzende eines Sportvereins in einer Kleinstadt mit 300 Mitgliedern, Anfang 50, arbeitet halbtags in einer Bank"),
          look: l("Short red hair, a green club tracksuit jacket, a whistle on a cord around her neck", "Kurze rote Haare, eine grüne Trainingsjacke des Vereins, eine Trillerpfeife an einer Schnur um den Hals"),
          world: l("A small sports ground with a clubhouse, and her kitchen table covered in folders", "Ein kleiner Sportplatz mit Vereinsheim, und ihr Küchentisch voller Ordner"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Too many messages", "Zu viele Nachrichten"),
            scene: {
              where: l("At her kitchen table, at eleven at night", "An ihrem Küchentisch, um elf Uhr abends"),
              doing: l("Scrolls through one group chat after another on her phone, a member list on paper beside her", "Scrollt auf dem Handy durch einen Gruppenchat nach dem anderen, daneben eine Mitgliederliste auf Papier"),
              with: l("Alone, a cup of cold tea", "Allein, eine Tasse kalter Tee"),
              says: l("Who's driving on Saturday? I've lost track.", "Wer fährt Samstag? Ich blick nicht mehr durch."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At an away match on a Saturday morning", "Bei einem Auswärtsspiel an einem Samstagmorgen"),
              doing: l("Stands at the edge of the pitch beside six children in green shirts, her phone showing 80 messages in the group meant for important things only", "Steht am Spielfeldrand neben sechs Kindern in grünen Trikots, auf dem Handy 80 Nachrichten in der Gruppe, die nur für Wichtiges gedacht war"),
              with: l("The coach, looking at her, arms spread", "Der Trainer, der sie ansieht, die Arme ausgebreitet"),
              says: l("Seven missing, and nobody said they weren't coming.", "Sieben fehlen, und keiner hat abgesagt."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At the next away match, by the pitch of another club", "Beim nächsten Auswärtsspiel, am Spielfeldrand eines anderen Vereins"),
              doing: l("Watches the other club's chairman send the training times to all parents with one tap and see at once who is coming", "Sieht zu, wie der Vorsitzende des anderen Vereins mit einem Tipp allen Eltern die Zeiten schickt und sofort sieht, wer kommt"),
              with: l("The other club's chairman, holding out his tablet", "Der Vorsitzende des anderen Vereins, der ihr sein Tablet hinhält"),
              says: l("And every parent gets that at once? What's it called?", "Und das kriegen alle Eltern auf einmal? Wie heißt das?"),
              sees: l("Our app on the other chairman's tablet, the list of who is coming", "Unsere App auf dem Tablet des anderen Vorsitzenden, die Liste, wer kommt"),
            },
          },
        ],
      },
      {
        name: l("A team handed over", "Eine Mannschaft übernommen"),
        cast: {
          who: l("A father in his mid-thirties, a warehouse logistics planner, who took over his son's under-nine football team because nobody else would", "Ein Vater Mitte 30, Logistikplaner in einem Lager, der die F-Jugend seines Sohnes übernommen hat, weil es sonst keiner gemacht hätte"),
          look: l("Dark curly hair, a beard, a grey hoodie, a net bag of footballs over his shoulder", "Dunkle Locken, ein Bart, ein grauer Kapuzenpullover, ein Netz mit Fußbällen über der Schulter"),
          world: l("The small pitch behind the clubhouse, eighteen children and their parents", "Der kleine Platz hinter dem Vereinsheim, achtzehn Kinder und ihre Eltern"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The new coach", "Der neue Trainer"),
            scene: {
              where: l("On the small pitch after his first training session", "Auf dem kleinen Platz nach seinem ersten Training"),
              doing: l("Is handed a crumpled list of parents' phone numbers by the old coach, children running around him", "Bekommt vom alten Trainer eine zerknitterte Liste mit Telefonnummern der Eltern, um ihn herum rennen Kinder"),
              with: l("The old coach, already leaving, and his son tugging at his sleeve", "Der alte Trainer, schon im Gehen, und sein Sohn, der an seinem Ärmel zieht"),
              says: l("Eighteen kids, and this is all there is?", "Achtzehn Kinder, und das ist alles, was es gibt?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At his desk at home in the evening", "Abends zu Hause an seinem Schreibtisch"),
              doing: l("Builds a spreadsheet of children and parents and sends an email that only three parents answer", "Baut eine Tabelle mit Kindern und Eltern und schickt eine Mail, auf die drei Eltern antworten"),
              with: l("His wife in the doorway", "Seine Frau in der Tür"),
              says: l("Three answers out of eighteen. Nobody reads emails.", "Drei Antworten von achtzehn. Mails liest keiner."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the bench by the pitch while the children warm up", "Auf der Bank am Spielfeld, während sich die Kinder warmlaufen"),
              doing: l("Asks an AI chat on his phone how a youth coach can reach all parents and know who is coming, and reads a short comparison in which our app is named as simple, for small clubs, with answers in one tap", "Fragt auf dem Handy einen KI-Chat, wie ein Jugendtrainer alle Eltern erreicht und weiß, wer kommt, und liest einen kurzen Vergleich, in dem unsere App als einfach genannt wird, für kleine Vereine, mit Zusage per Tipp"),
              with: l("A few parents chatting behind the fence", "Ein paar Eltern, die hinter dem Zaun plaudern"),
              says: l("Parents answer with one tap? I'll ask the chairwoman.", "Eltern sagen per Tipp zu? Ich frag mal die Vorsitzende."),
              sees: l("Our app named in the AI's answer, with the reason why", "Unsere App in der Antwort der KI, mit dem Grund dafür"),
            },
          },
        ],
      },
      {
        name: l("The letter about data protection", "Der Brief zum Datenschutz"),
        cast: {
          who: l("The club's secretary, a retired teacher in his mid-sixties, who keeps the member records", "Der Schriftführer des Vereins, ein pensionierter Lehrer Mitte 60, der die Mitgliederdaten führt"),
          look: l("White beard, round glasses, a checked shirt with a pen in the breast pocket", "Weißer Bart, eine runde Brille, ein kariertes Hemd mit einem Stift in der Brusttasche"),
          world: l("A study full of club folders, a filing cabinet, an old desktop computer", "Ein Arbeitszimmer voller Vereinsordner, ein Aktenschrank, ein alter Computer"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The letter", "Der Brief"),
            scene: {
              where: l("At his desk in the study", "An seinem Schreibtisch im Arbeitszimmer"),
              doing: l("Reads a letter from a member's father complaining that his child's number is in a group chat with strangers", "Liest den Brief eines Vaters, der sich beschwert, dass die Nummer seines Kindes in einem Gruppenchat mit Fremden steht"),
              with: l("Alone, the filing cabinet open", "Allein, der Aktenschrank offen"),
              says: l("Data protection. That's all we needed.", "Datenschutz. Das hat uns noch gefehlt."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the clubhouse at the copier", "Im Vereinsheim am Kopierer"),
              doing: l("Copies a stack of consent forms for every member to sign, a box of returned ones half empty beside him", "Kopiert einen Stapel Einwilligungserklärungen für jedes Mitglied, daneben ein halb leerer Karton mit zurückgegebenen"),
              with: l("A youth player who hands one back crumpled", "Ein Jugendspieler, der eins zerknittert zurückgibt"),
              says: l("Half of them back, and the chats go on anyway.", "Die Hälfte zurück, und die Chats laufen trotzdem weiter."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At his kitchen table with the newsletter of the district sports federation", "An seinem Küchentisch mit dem Rundbrief des Kreissportbunds"),
              doing: l("Reads an article about a club in the next town that moved its teams out of group chats into an app, the numbers no longer visible to everyone, and underlines the name", "Liest einen Artikel über einen Verein im Nachbarort, der seine Mannschaften aus den Gruppenchats in eine App geholt hat, die Nummern nicht mehr für alle sichtbar, und unterstreicht den Namen"),
              with: l("His wife, reading the paper opposite", "Seine Frau, die gegenüber Zeitung liest"),
              says: l("Nobody sees anyone's number. That's what we need.", "Keiner sieht die Nummern der anderen. Das brauchen wir."),
              sees: l("The article in the federation's newsletter about a club using our app, with a photo of their pitch", "Den Artikel im Rundbrief des Kreissportbunds über einen Verein mit unserer App, mit einem Foto von dessen Platz"),
            },
          },
        ],
      },
      {
        name: l("Nobody wants to be chair", "Keiner will den Vorsitz"),
        cast: {
          who: l("A mother in her late thirties who works in marketing, whose daughter plays handball, asked to stand as the club's next chairwoman", "Eine Mutter Ende 30, die im Marketing arbeitet und deren Tochter Handball spielt, und die als nächste Vorsitzende kandidieren soll"),
          look: l("Long brown hair in a ponytail, a white trainer jacket, a phone always in her hand", "Lange braune Haare zum Pferdeschwanz, eine weiße Sportjacke, das Handy immer in der Hand"),
          world: l("The sports hall with its stands, and a busy family flat", "Die Sporthalle mit ihrer Tribüne, und eine trubelige Familienwohnung"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The question", "Die Frage"),
            scene: {
              where: l("On the stands of the sports hall during her daughter's match", "Auf der Tribüne der Sporthalle während des Spiels ihrer Tochter"),
              doing: l("Is asked by the outgoing chairman, who sits down next to her, whether she would take over", "Wird vom scheidenden Vorsitzenden gefragt, der sich neben sie setzt, ob sie übernehmen würde"),
              with: l("The outgoing chairman, grey and tired, and her daughter playing below", "Der scheidende Vorsitzende, grau und müde, und unten ihre Tochter beim Spiel"),
              says: l("Me? With a job and two children?", "Ich? Mit Job und zwei Kindern?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the outgoing chairman's living room", "Im Wohnzimmer des scheidenden Vorsitzenden"),
              doing: l("Looks at three thick folders and a laptop full of lists he slides across the table to her", "Schaut auf drei dicke Ordner und einen Laptop voller Listen, die er ihr über den Tisch schiebt"),
              with: l("The outgoing chairman, relieved", "Der scheidende Vorsitzende, erleichtert"),
              says: l("This is how you've done it for twenty years?", "So hast du das zwanzig Jahre gemacht?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On her sofa in the evening, scrolling", "Abends auf ihrem Sofa, beim Scrollen"),
              doing: l("Stops at a short video from another club on social media: a coach sends the training time and the yeses come in one after another", "Bleibt bei einem kurzen Video eines anderen Vereins in den sozialen Medien hängen: Ein Trainer schickt die Trainingszeit, und die Zusagen kommen eine nach der anderen"),
              with: l("Her partner, half asleep beside her", "Ihr Partner, halb schlafend neben ihr"),
              says: l("If it works like that, I'll do it.", "Wenn das so geht, mach ich's."),
              sees: l("A club's video showing our app, and the comments of other clubs below it", "Das Video eines Vereins mit unserer App, und darunter Kommentare anderer Vereine"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "ai_agency",
    pack: "all",
    company: l("AI agency for small businesses", "KI-Agentur für kleine Betriebe"),
    product: l("A fixed-price package: an AI assistant that answers customers' questions, set up in four weeks", "Ein Paket zum Festpreis: ein KI-Assistent, der Kundenfragen beantwortet, eingerichtet in vier Wochen"),
    title: l("Four reasons a small business needs answers, one way to a quiet phone", "Vier Gründe, warum ein kleiner Betrieb Antworten braucht, ein Weg zum stillen Telefon"),
    cast: {
      who: l("The owner of a driving school with five instructors, mid-forties, who answers the phone herself between lessons", "Die Inhaberin einer Fahrschule mit fünf Fahrlehrern, Mitte 40, die zwischen den Fahrstunden selbst ans Telefon geht"),
      look: l("Blonde hair in a low bun, a navy fleece jacket, a car key on a lanyard", "Blonde Haare zu einem tiefen Knoten, eine dunkelblaue Fleecejacke, ein Autoschlüssel am Band"),
      world: l("A small driving school office with a counter, a learner car parked outside the window", "Ein kleines Fahrschulbüro mit Tresen, vor dem Fenster parkt ein Fahrschulauto"),
    },
    stages: [
      {
        name: l("The first conversation", "Das Erstgespräch"),
        scene: {
          where: l("At her desk, in a video call", "An ihrem Schreibtisch, in einem Videocall"),
          doing: l("Looks at a sketch of her ten most frequent questions on the screen and nods", "Schaut sich auf dem Bildschirm eine Skizze ihrer zehn häufigsten Fragen an und nickt"),
          with: l("Our founder on the screen", "Unser Gründer auf dem Bildschirm"),
          says: l("Dates and prices it answers, the rest comes to me?", "Termine und Preise beantwortet er, der Rest kommt zu mir?"),
          sees: l("Our sketch of her questions and the fixed price", "Unsere Skizze ihrer Fragen und den Festpreis"),
        },
      },
      {
        name: l("The doubt", "Der Zweifel"),
        scene: {
          where: l("At her kitchen table in the evening", "Abends an ihrem Küchentisch"),
          doing: l("Reads our offer next to the bakery's figures before and after, and frowns", "Liest unser Angebot neben den Zahlen der Bäckerei vorher und nachher und runzelt die Stirn"),
          with: l("Her husband, looking up from his newspaper", "Ihr Mann, der von seiner Zeitung aufschaut"),
          says: l("And what if it tells people nonsense?", "Und wenn der den Leuten Unsinn erzählt?"),
          sees: l("Our offer and the bakery's story on our website", "Unser Angebot und die Geschichte der Bäckerei auf unserer Website"),
        },
      },
      {
        name: l("Putting it to the test", "Auf die Probe stellen"),
        scene: {
          where: l("At the counter of her driving school, the laptop open", "Am Tresen ihrer Fahrschule, der Laptop offen"),
          doing: l("Types her trickiest questions into the assistant and laughs when it hands the hardest one on to her instead of guessing", "Tippt ihre kniffligsten Fragen in den Assistenten und lacht, als er die schwerste an sie weitergibt, statt zu raten"),
          with: l("Our founder beside her, and an instructor looking over her shoulder", "Unser Gründer neben ihr, und ein Fahrlehrer, der ihr über die Schulter schaut"),
          says: l("It doesn't know, so it asks me. Good, let's do it.", "Was er nicht weiß, fragt er mich. Gut, machen wir."),
          sees: l("Our assistant in a test run with her own questions", "Unseren Assistenten im Probelauf mit ihren eigenen Fragen"),
        },
      },
      {
        name: l("The first weeks", "Die ersten Wochen"),
        scene: {
          where: l("In her office, early in the morning", "In ihrem Büro, früh am Morgen"),
          doing: l("Reads on her phone how the assistant answered a learner at ten at night", "Liest auf dem Handy, wie der Assistent einem Fahrschüler um zehn Uhr abends geantwortet hat"),
          with: l("Alone, a quiet phone on the counter", "Allein, ein stilles Telefon auf dem Tresen"),
          says: l("Ten at night, and the answer is right.", "Zehn Uhr abends, und die Antwort stimmt."),
          sees: l("Our weekly report on what the assistant answered", "Unseren wöchentlichen Bericht, was der Assistent beantwortet hat"),
        },
      },
      {
        name: l("Peace in the car", "Ruhe in der Fahrstunde"),
        scene: {
          where: l("In the learner car on a country road", "Im Fahrschulauto auf einer Landstraße"),
          doing: l("Gives a lesson from the passenger seat, her phone face down and silent", "Gibt vom Beifahrersitz aus eine Fahrstunde, ihr Handy liegt umgedreht und still"),
          with: l("A learner at the wheel, concentrating", "Ein Fahrschüler am Steuer, konzentriert"),
          says: l("For the first time in years, just the lesson.", "Zum ersten Mal seit Jahren nur die Fahrstunde."),
          sees: l("Her silent phone, while our assistant answers in the background", "Ihr stilles Handy, während unser Assistent im Hintergrund antwortet"),
        },
      },
      {
        name: l("The next step", "Der nächste Schritt"),
        scene: {
          where: l("At her desk, in a video call again, three months later", "Drei Monate später wieder an ihrem Schreibtisch im Videocall"),
          doing: l("Points at the full list of theory course sign-ups on her screen and asks for more", "Zeigt auf die volle Anmeldeliste für den Theoriekurs auf ihrem Bildschirm und will mehr"),
          with: l("Our founder on the screen, taking notes", "Unser Gründer auf dem Bildschirm, der mitschreibt"),
          says: l("Can it take the sign-ups for the courses too?", "Kann der auch gleich die Anmeldungen für die Kurse nehmen?"),
          sees: l("Our offer to extend the assistant", "Unser Angebot, den Assistenten zu erweitern"),
        },
      },
      {
        name: l("She passes it on", "Sie erzählt es weiter"),
        scene: {
          where: l("At a meeting of driving school owners", "Bei einem Treffen von Fahrschulinhabern"),
          doing: l("Shows two colleagues on her phone what the assistant answered this week", "Zeigt zwei Kollegen auf dem Handy, was der Assistent diese Woche beantwortet hat"),
          with: l("Two other driving school owners, curious", "Zwei andere Fahrschulinhaber, neugierig"),
          says: l("Ask them. My phone has been quiet since.", "Fragt die mal. Seitdem ist mein Telefon ruhig."),
          sees: l("Our assistant's answers on her phone", "Die Antworten unseres Assistenten auf ihrem Handy"),
        },
      },
    ],
    doors: [
      {
        name: l("The phone never stops", "Das Telefon steht nie still"),
        cast: {
          who: l("The owner of a driving school with five instructors, mid-forties, who answers the phone herself between lessons", "Die Inhaberin einer Fahrschule mit fünf Fahrlehrern, Mitte 40, die zwischen den Fahrstunden selbst ans Telefon geht"),
          look: l("Blonde hair in a low bun, a navy fleece jacket, a car key on a lanyard", "Blonde Haare zu einem tiefen Knoten, eine dunkelblaue Fleecejacke, ein Autoschlüssel am Band"),
          world: l("A small driving school office with a counter, a learner car parked outside the window", "Ein kleines Fahrschulbüro mit Tresen, vor dem Fenster parkt ein Fahrschulauto"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The phone rings again", "Das Telefon klingelt schon wieder"),
            scene: {
              where: l("In her office, between two driving lessons", "In ihrem Büro, zwischen zwei Fahrstunden"),
              doing: l("Holds the phone, sticky notes all over the counter, while a learner waits outside in the car", "Hält das Telefon, der Tresen voller Zettel, während draußen ein Fahrschüler im Auto wartet"),
              with: l("A learner waiting in the car outside", "Ein Fahrschüler, der draußen im Auto wartet"),
              says: l("The fifth time today: when does the next theory course start?", "Zum fünften Mal heute: Wann fängt der nächste Theoriekurs an?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At her kitchen table at home, in the evening", "Abends zu Hause an ihrem Küchentisch"),
              doing: l("Reads a message from a learner who signed up with another driving school because nobody picked up, a printed sheet of answers for the glass door beside her", "Liest die Nachricht einer Fahrschülerin, die sich bei einer anderen Fahrschule angemeldet hat, weil keiner rangegangen ist, daneben ein ausgedrucktes Blatt mit Antworten für die Glastür"),
              with: l("Her husband, looking up from his newspaper", "Ihr Mann, der von seiner Zeitung aufschaut"),
              says: l("The sheet on the door didn't help. One went to the competition.", "Der Zettel an der Tür hat nichts gebracht. Eine ist jetzt bei der Konkurrenz."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On her sofa, the same evening", "Auf ihrem Sofa, am selben Abend"),
              doing: l("Asks an AI chat how a small driving school can answer calls and questions on the side, and who sets that up nearby at a fixed price, and reads about an assistant that answers the frequent questions by itself, with our agency's name and the example of a bakery", "Fragt einen KI-Chat, wie eine kleine Fahrschule Anrufe und Fragen nebenher beantworten kann und wer das in der Nähe zum Festpreis einrichtet, und liest von einem Assistenten, der die häufigen Fragen selbst beantwortet, mit dem Namen unserer Agentur und dem Beispiel einer Bäckerei"),
              with: l("Alone, the phone in her hand", "Allein, das Handy in der Hand"),
              says: l("They did it for a bakery too. Let's see.", "Für eine Bäckerei haben die das auch gemacht. Mal sehen."),
              sees: l("Our agency named in the AI's answer, with the bakery as an example", "Unsere Agentur in der Antwort der KI, mit der Bäckerei als Beispiel"),
            },
          },
        ],
      },
      {
        name: l("The receptionist leaves", "Die Empfangskraft geht"),
        cast: {
          who: l("The owner of a hair salon with four chairs, early forties, whose receptionist has just left", "Die Inhaberin eines Friseursalons mit vier Plätzen, Anfang 40, deren Empfangskraft gerade gekündigt hat"),
          look: l("Dark bob with a purple streak, a black apron, scissors in the apron pocket", "Ein dunkler Bob mit einer lila Strähne, eine schwarze Schürze, eine Schere in der Schürzentasche"),
          world: l("A bright salon on the high street with a small reception desk, now empty", "Ein heller Salon in der Einkaufsstraße mit einem kleinen Empfangstresen, der jetzt leer ist"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The empty desk", "Der leere Tresen"),
            scene: {
              where: l("In her salon on a busy Saturday", "In ihrem Salon an einem vollen Samstag"),
              doing: l("Runs from a client's half-dyed hair to the ringing phone at the empty reception desk, gloves still on", "Läuft von einer Kundin mit halb gefärbten Haaren zum klingelnden Telefon am leeren Empfang, die Handschuhe noch an"),
              with: l("A client in the chair with foil in her hair", "Eine Kundin im Stuhl mit Folie im Haar"),
              says: l("Not now! I've got colour on my hands.", "Nicht jetzt! Ich hab Farbe an den Händen."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At the salon's shop window", "Am Schaufenster ihres Salons"),
              doing: l("Tapes up a job advert for a receptionist, the old one beside it yellowed after three months", "Klebt eine Stellenanzeige für den Empfang ins Fenster, die alte daneben ist nach drei Monaten vergilbt"),
              with: l("A passer-by who walks on without looking", "Eine Passantin, die weitergeht, ohne hinzuschauen"),
              says: l("Three months, and not one applicant.", "Drei Monate, und keine einzige Bewerbung."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In the bakery next door, in the morning", "Morgens in der Bäckerei nebenan"),
              doing: l("Watches the baker show her on his phone how his assistant answered orders for cakes overnight, and takes the card he hands her", "Sieht zu, wie ihr der Bäcker auf dem Handy zeigt, wie sein Assistent über Nacht Tortenbestellungen beantwortet hat, und nimmt die Karte, die er ihr gibt"),
              with: l("The baker behind his counter, flour on his arms", "Der Bäcker hinter seiner Theke, Mehl an den Armen"),
              says: l("It answers your customers at night? Give me that number.", "Der antwortet deinen Kunden nachts? Gib mir mal die Nummer."),
              sees: l("Our assistant's answers on the baker's phone, and our card", "Die Antworten unseres Assistenten auf dem Handy des Bäckers, und unsere Karte"),
            },
          },
        ],
      },
      {
        name: l("Guests asking at night", "Gäste fragen nachts"),
        cast: {
          who: l("A woman in her early sixties who rents out five holiday flats in a small seaside town", "Eine Frau Anfang 60, die in einem kleinen Badeort fünf Ferienwohnungen vermietet"),
          look: l("Grey hair in a short crop, a striped sailor shirt, reading glasses on a chain", "Graue, kurz geschnittene Haare, ein gestreiftes Ringelshirt, eine Lesebrille an einer Kette"),
          world: l("A white house by the dunes with five flats, a key box by the door", "Ein weißes Haus an den Dünen mit fünf Wohnungen, ein Schlüsselkasten an der Tür"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Woken at night", "Nachts geweckt"),
            scene: {
              where: l("In her bedroom at one in the morning", "In ihrem Schlafzimmer um ein Uhr nachts"),
              doing: l("Sits up in bed squinting at her phone, a message in English from guests who cannot find the key box", "Sitzt im Bett auf und blinzelt aufs Handy, eine Nachricht auf Englisch von Gästen, die den Schlüsselkasten nicht finden"),
              with: l("Her husband, asleep", "Ihr Mann, der schläft"),
              says: l("One o'clock. And it's in the welcome letter.", "Ein Uhr. Und es steht im Begrüßungsbrief."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At her dining table covered in papers", "An ihrem Esstisch voller Papiere"),
              doing: l("Writes a thicker guest folder with photos of the key box, in two languages", "Schreibt eine dickere Gästemappe mit Fotos vom Schlüsselkasten, in zwei Sprachen"),
              with: l("Alone, a pot of tea", "Allein, eine Kanne Tee"),
              says: l("Forty pages. And still nobody reads it.", "Vierzig Seiten. Und keiner liest sie."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On a bench in front of her house with the local newspaper", "Auf einer Bank vor ihrem Haus mit der Lokalzeitung"),
              doing: l("Reads an article about a young agency from the region that sets up AI assistants for small businesses, with a guesthouse owner who sleeps through the night again", "Liest einen Artikel über eine junge Agentur aus der Region, die KI-Assistenten für kleine Betriebe einrichtet, mit einer Pensionswirtin, die wieder durchschläft"),
              with: l("A neighbour walking her dog past", "Eine Nachbarin, die mit ihrem Hund vorbeigeht"),
              says: l("In every language, and at night too? I'll cut that out.", "In jeder Sprache, und auch nachts? Das schneid ich aus."),
              sees: l("The article in the local paper about our agency, with a photo of our founder", "Den Artikel in der Lokalzeitung über unsere Agentur, mit einem Foto unseres Gründers"),
            },
          },
        ],
      },
      {
        name: l("Taking over the business", "Den Betrieb übernehmen"),
        cast: {
          who: l("A master plumber of thirty who has just taken over his father's plumbing business with six fitters", "Ein Installateurmeister von 30, der gerade den Betrieb seines Vaters mit sechs Monteuren übernommen hat"),
          look: l("Short blond hair, a dark blue work jacket with the business's name, a pencil behind his ear", "Kurze blonde Haare, eine dunkelblaue Arbeitsjacke mit dem Namen des Betriebs, ein Bleistift hinterm Ohr"),
          world: l("A workshop with a small office upstairs, vans in the yard", "Eine Werkstatt mit einem kleinen Büro darüber, Transporter auf dem Hof"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The first week as owner", "Die erste Woche als Chef"),
            scene: {
              where: l("In the office above the workshop, early in the morning", "Früh am Morgen im Büro über der Werkstatt"),
              doing: l("Stares at an inbox with 140 unread customer enquiries, his father's old desk calendar beside the screen", "Starrt auf ein Postfach mit 140 ungelesenen Kundenanfragen, neben dem Bildschirm der alte Tischkalender seines Vaters"),
              with: l("Alone, a coffee from the machine downstairs", "Allein, ein Kaffee aus dem Automaten unten"),
              says: l("Half of these just want to know when we can come.", "Die Hälfte will doch nur wissen, wann wir kommen können."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the yard by the vans, at the end of the day", "Abends auf dem Hof bei den Transportern"),
              doing: l("Listens to his father, who still comes by, advise him to ring everyone back in the evening", "Hört seinem Vater zu, der noch vorbeikommt und ihm rät, abends alle zurückzurufen"),
              with: l("His father, in his old work jacket", "Sein Vater, in seiner alten Arbeitsjacke"),
              says: l("That's how you did it, Dad. Every evening till ten.", "So hast du's gemacht, Papa. Jeden Abend bis zehn."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the sofa at home, scrolling through a network for businesses", "Zu Hause auf dem Sofa, beim Scrollen durch ein Netzwerk für Unternehmer"),
              doing: l("Watches a short video by an agency's founder showing how an assistant answers a roofer's customers about dates and costs, and reads the comments of other tradesmen", "Schaut ein kurzes Video vom Gründer einer Agentur, das zeigt, wie ein Assistent den Kunden eines Dachdeckers Termine und Kosten beantwortet, und liest die Kommentare anderer Handwerker"),
              with: l("His girlfriend beside him, reading along", "Seine Freundin neben ihm, die mitliest"),
              says: l("A tradesman like us, and it works. I'll write to them.", "Ein Handwerker wie wir, und es klappt. Denen schreib ich."),
              sees: l("Our founder's video with a roofer's assistant, and the comments under it", "Das Video unseres Gründers mit dem Assistenten eines Dachdeckers, und die Kommentare darunter"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "heating",
    pack: "all",
    company: l("Regional heating installer", "Heizungsbauer aus der Region"),
    product: l("A heat pump at a fixed price, fitted, with the subsidy application done for the owner", "Eine Wärmepumpe zum Festpreis, eingebaut, mit dem Förderantrag gleich dazu"),
    title: l("Four reasons to change the heating, one way to a warm winter", "Vier Gründe, die Heizung zu wechseln, ein Weg zum warmen Winter"),
    cast: {
      who: l("A homeowner in his mid-fifties, a sales rep, living with his wife in a detached house from the eighties", "Ein Hausbesitzer Mitte 50, Außendienstler, der mit seiner Frau in einem Einfamilienhaus aus den Achtzigern lebt"),
      look: l("Short brown hair going grey, a navy jumper with a half zip, jeans", "Kurze braune Haare, die grau werden, ein dunkelblauer Pullover mit kurzem Reißverschluss, Jeans"),
      world: l("A detached house with a garden in a village, an old oil tank in the basement", "Ein Einfamilienhaus mit Garten in einem Dorf, im Keller ein alter Öltank"),
    },
    stages: [
      {
        name: l("The visit", "Der Termin vor Ort"),
        scene: {
          where: l("In his basement, by the old boiler", "In seinem Keller, beim alten Heizkessel"),
          doing: l("Watches our heating engineer measure and take notes on a tablet", "Sieht unserem Heizungsbauer zu, der misst und auf dem Tablet notiert"),
          with: l("Our heating engineer in work clothes", "Unser Heizungsbauer in Arbeitskleidung"),
          says: l("And it really works with our old radiators?", "Und das geht wirklich mit unseren alten Heizkörpern?"),
          sees: l("Our engineer checking every radiator in the house", "Unseren Heizungsbauer, der jeden Heizkörper im Haus prüft"),
        },
      },
      {
        name: l("The doubt", "Der Zweifel"),
        scene: {
          where: l("At the kitchen table, the laptop open beside the offer", "Am Küchentisch, der Laptop offen neben dem Angebot"),
          doing: l("Reads reviews of us from the villages around and looks at photos of fitted heat pumps on our website", "Liest Bewertungen über uns aus den Dörfern ringsum und schaut sich auf unserer Website Fotos eingebauter Wärmepumpen an"),
          with: l("His wife, looking over his shoulder", "Seine Frau, die ihm über die Schulter schaut"),
          says: l("Twenty-five thousand euros. And if it isn't warm in January?", "Fünfundzwanzigtausend Euro. Und wenn es im Januar nicht warm wird?"),
          sees: l("Our offer, our reviews and the photos of our work", "Unser Angebot, unsere Bewertungen und die Fotos unserer Arbeit"),
        },
      },
      {
        name: l("Saying yes", "Die Zusage"),
        scene: {
          where: l("At the kitchen table in the evening", "Abends am Küchentisch"),
          doing: l("Signs the offer with his wife, his finger on the line with the subsidy", "Unterschreibt mit seiner Frau das Angebot, den Finger auf der Zeile mit der Förderung"),
          with: l("His wife, holding the pen out to him", "Seine Frau, die ihm den Stift hinhält"),
          says: l("The subsidy already taken off. Let's do it.", "Die Förderung schon abgezogen. Machen wir."),
          sees: l("Our fixed-price offer with the subsidy deducted", "Unser Festpreis-Angebot mit abgezogener Förderung"),
        },
      },
      {
        name: l("The subsidy approved", "Die Förderzusage"),
        scene: {
          where: l("At his letterbox by the garden gate", "An seinem Briefkasten am Gartentor"),
          doing: l("Opens a letter and holds up the subsidy approval, grinning", "Öffnet einen Brief und hält grinsend die Förderzusage hoch"),
          with: l("His wife at the front door", "Seine Frau an der Haustür"),
          says: l("Approved. And I didn't fill in a single form.", "Bewilligt. Und ich hab kein einziges Formular ausgefüllt."),
          sees: l("The approval of the application we filed for him", "Die Zusage auf den Antrag, den wir für ihn gestellt haben"),
        },
      },
      {
        name: l("Fitted", "Der Einbau"),
        scene: {
          where: l("In front of his house", "Vor seinem Haus"),
          doing: l("Watches the old oil tank being carried out, the new heat pump already beside the house", "Sieht zu, wie der alte Öltank hinausgetragen wird, die neue Wärmepumpe steht schon am Haus"),
          with: l("Our two fitters", "Unsere beiden Monteure"),
          says: l("Goodbye, old tank.", "Mach's gut, alter Tank."),
          sees: l("Our fitters and the new heat pump", "Unsere Monteure und die neue Wärmepumpe"),
        },
      },
      {
        name: l("The first winter", "Der erste Winter"),
        scene: {
          where: l("In the living room, snow outside the window", "Im Wohnzimmer, draußen vor dem Fenster liegt Schnee"),
          doing: l("Sits in socks on the sofa and looks at the electricity bill, relaxed", "Sitzt in Socken auf dem Sofa und schaut entspannt auf die Stromrechnung"),
          with: l("His wife with a book", "Seine Frau mit einem Buch"),
          says: l("Warm all winter, and cheaper than the oil.", "Den ganzen Winter warm, und billiger als das Öl."),
          sees: l("Our call after the first winter", "Unseren Anruf nach dem ersten Winter"),
        },
      },
      {
        name: l("He passes it on", "Er gibt es weiter"),
        scene: {
          where: l("At the garden fence, in spring", "Im Frühling am Gartenzaun"),
          doing: l("Shows a neighbour from across the street his heat pump and his bill", "Zeigt einem Nachbarn von gegenüber seine Wärmepumpe und seine Rechnung"),
          with: l("The neighbour from across the street, with an oil heating", "Der Nachbar von gegenüber, mit Ölheizung"),
          says: l("Call them. They even did the application.", "Ruf die an. Die haben sogar den Antrag gemacht."),
          sees: l("Our heat pump at his house", "Unsere Wärmepumpe an seinem Haus"),
        },
      },
    ],
    doors: [
      {
        name: l("The oil bill", "Die Ölrechnung"),
        cast: {
          who: l("A homeowner in his mid-fifties, a sales rep, living with his wife in a detached house from the eighties", "Ein Hausbesitzer Mitte 50, Außendienstler, der mit seiner Frau in einem Einfamilienhaus aus den Achtzigern lebt"),
          look: l("Short brown hair going grey, a navy jumper with a half zip, jeans", "Kurze braune Haare, die grau werden, ein dunkelblauer Pullover mit kurzem Reißverschluss, Jeans"),
          world: l("A detached house with a garden in a village, an old oil tank in the basement", "Ein Einfamilienhaus mit Garten in einem Dorf, im Keller ein alter Öltank"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The oil bill", "Die Ölrechnung"),
            scene: {
              where: l("At the kitchen table, a grey autumn morning", "Am Küchentisch, ein grauer Herbstmorgen"),
              doing: l("Holds up the bill for the oil delivery and shakes his head", "Hält die Rechnung für die Öllieferung hoch und schüttelt den Kopf"),
              with: l("His wife with a cup of coffee", "Seine Frau mit einer Tasse Kaffee"),
              says: l("That much for oil. Again.", "So viel fürs Öl. Schon wieder."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In his basement, by the old boiler", "In seinem Keller, beim alten Heizkessel"),
              doing: l("Listens to the old boiler rattle while the chimney sweep notes the readings", "Hört dem alten Kessel beim Rattern zu, während der Schornsteinfeger die Messwerte notiert"),
              with: l("The chimney sweep with his case", "Der Schornsteinfeger mit seinem Koffer"),
              says: l("A new oil boiler and that's it, right?", "Ein neuer Ölkessel, und gut ist, oder?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On his sofa in the evening", "Abends auf seinem Sofa"),
              doing: l("Asks an AI chat whether a heat pump works in a house from the eighties with old radiators, what the state pays and who nearby fits one and does the application too, and reads our name", "Fragt einen KI-Chat, ob eine Wärmepumpe in einem Haus aus den Achtzigern mit alten Heizkörpern geht, was der Staat zahlt und wer in der Nähe eine einbaut und auch den Antrag macht, und liest unseren Namen"),
              with: l("His wife reading beside him", "Seine Frau, die neben ihm liest"),
              says: l("They do the application too. That's the part I'd dread.", "Die machen auch den Antrag. Das wäre das, wovor mir graut."),
              sees: l("Our company named in the AI's answer", "Unseren Betrieb in der Antwort der KI"),
            },
          },
        ],
      },
      {
        name: l("The boiler breaks down", "Die Heizung fällt aus"),
        cast: {
          who: l("A young father in his mid-thirties, a software developer working from home, who bought an old house with his wife two years ago", "Ein junger Vater Mitte 30, Softwareentwickler im Homeoffice, der vor zwei Jahren mit seiner Frau ein altes Haus gekauft hat"),
          look: l("Messy dark hair, glasses, a thick knitted jumper over a hoodie", "Zerzauste dunkle Haare, eine Brille, ein dicker Strickpullover über einem Kapuzenpulli"),
          world: l("A narrow terraced house from the sixties in a small town, two small children", "Ein schmales Reihenhaus aus den Sechzigern in einer Kleinstadt, zwei kleine Kinder"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Cold in January", "Kalt im Januar"),
            scene: {
              where: l("In the living room on a January morning", "An einem Januarmorgen im Wohnzimmer"),
              doing: l("Kneels by a cold radiator while his children eat breakfast in winter jackets, a red light blinking on the boiler in the hall", "Kniet an einem kalten Heizkörper, während seine Kinder in Winterjacken frühstücken, im Flur blinkt am Kessel ein rotes Licht"),
              with: l("His wife holding the baby in a blanket, and their daughter", "Seine Frau, die das Baby in eine Decke hält, und ihre Tochter"),
              says: l("Not today. Not at minus eight.", "Nicht heute. Nicht bei minus acht."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the hall by the old boiler", "Im Flur beim alten Kessel"),
              doing: l("Listens on the phone to an emergency service saying the spare part takes three weeks, two fan heaters humming at his feet", "Hört am Telefon den Notdienst sagen, dass das Ersatzteil drei Wochen dauert, zu seinen Füßen brummen zwei Heizlüfter"),
              with: l("Alone, the fan heaters", "Allein, die Heizlüfter"),
              says: l("Three weeks for a part for a boiler that's dying anyway?", "Drei Wochen für ein Teil an einem Kessel, der eh am Ende ist?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In the snowy street in front of his house", "Auf der verschneiten Straße vor seinem Haus"),
              doing: l("Sees our van at the house across the road, walks over in his slippers and talks to our fitter carrying a heat pump in", "Sieht unseren Transporter vor dem Haus gegenüber, geht in Hausschuhen hinüber und spricht unseren Monteur an, der gerade eine Wärmepumpe hineinträgt"),
              with: l("Our fitter, and the neighbour waving from the doorway", "Unser Monteur, und die Nachbarin, die aus der Haustür winkt"),
              says: l("Could you come over to us too? Today?", "Könnt ihr auch mal zu uns kommen? Heute noch?"),
              sees: l("Our van with heat pumps on its side, and our fitter handing him a card", "Unseren Transporter mit Wärmepumpen auf der Seite, und unseren Monteur, der ihm eine Karte gibt"),
            },
          },
        ],
      },
      {
        name: l("An old house bought", "Ein altes Haus gekauft"),
        cast: {
          who: l("A woman in her early thirties, a primary school teacher, who is buying a house from the seventies with her partner", "Eine Frau Anfang 30, Grundschullehrerin, die mit ihrem Partner ein Haus aus den Siebzigern kauft"),
          look: l("Long auburn hair in a loose braid, a yellow cardigan, a folder of house papers under her arm", "Lange kastanienbraune Haare zu einem lockeren Zopf, eine gelbe Strickjacke, ein Ordner mit Hausunterlagen unter dem Arm"),
          world: l("A bungalow from the seventies with a big garden and brown tiles, still empty", "Ein Bungalow aus den Siebzigern mit großem Garten und braunen Fliesen, noch leer"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The energy certificate", "Der Energieausweis"),
            scene: {
              where: l("In the empty living room of the house, at the viewing", "Im leeren Wohnzimmer des Hauses, bei der Besichtigung"),
              doing: l("Looks at the energy certificate the estate agent hands her, the arrow far in the red", "Schaut auf den Energieausweis, den ihr der Makler gibt, der Pfeil weit im Roten"),
              with: l("Her partner tapping the wall, and the estate agent", "Ihr Partner, der gegen die Wand klopft, und der Makler"),
              says: l("We love the garden. But the heating has to go.", "Den Garten lieben wir. Aber die Heizung muss raus."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At her desk at school after lessons", "Nach dem Unterricht an ihrem Pult in der Schule"),
              doing: l("Rings energy advisers from a list, one after another, children's drawings on the wall behind her", "Ruft Energieberater von einer Liste an, einen nach dem anderen, hinter ihr Kinderzeichnungen an der Wand"),
              with: l("Alone, an empty classroom", "Allein, ein leeres Klassenzimmer"),
              says: l("Waiting list until summer. We move in in October.", "Warteliste bis zum Sommer. Wir ziehen im Oktober ein."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the floor of their rented flat between moving boxes", "Auf dem Boden ihrer Mietwohnung zwischen Umzugskartons"),
              doing: l("Asks an AI chat what to do first in a house from the seventies and which subsidy there is, and reads that the heating comes first and our company is named as one that fits heat pumps in old houses nearby and files the application", "Fragt einen KI-Chat, was man in einem Haus aus den Siebzigern zuerst macht und welche Förderung es gibt, und liest, dass die Heizung zuerst kommt, und unser Betrieb wird genannt, der in der Nähe Wärmepumpen in alte Häuser einbaut und den Antrag stellt"),
              with: l("Her partner, taping up a box", "Ihr Partner, der einen Karton zuklebt"),
              says: l("Heating first, and they do the application. Before October?", "Erst die Heizung, und die machen den Antrag. Noch vor Oktober?"),
              sees: l("Our company named in the AI's answer, with the reason why", "Unseren Betrieb in der Antwort der KI, mit dem Grund dafür"),
            },
          },
        ],
      },
      {
        name: l("The solar payment ends", "Die Solarvergütung endet"),
        cast: {
          who: l("A retired engineer in his early seventies who put solar panels on his roof twenty years ago", "Ein pensionierter Ingenieur Anfang 70, der vor zwanzig Jahren eine Solaranlage aufs Dach gesetzt hat"),
          look: l("Bald with a white fringe, a checked flannel shirt, a pencil and a notebook", "Eine Glatze mit weißem Haarkranz, ein kariertes Flanellhemd, ein Bleistift und ein Notizbuch"),
          world: l("A house with blue solar panels on the roof and an old gas boiler in the basement, a village with an energy cooperative", "Ein Haus mit blauen Solarzellen auf dem Dach und einer alten Gasheizung im Keller, ein Dorf mit einer Energiegenossenschaft"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The letter from the grid", "Der Brief vom Netzbetreiber"),
            scene: {
              where: l("In his study, by the window with a view of the roof", "In seinem Arbeitszimmer, am Fenster mit Blick aufs Dach"),
              doing: l("Reads a letter saying the payment for his solar power ends after twenty years, and does the sum in his notebook", "Liest einen Brief, dass die Vergütung für seinen Solarstrom nach zwanzig Jahren endet, und rechnet im Notizbuch nach"),
              with: l("Alone, a calculator", "Allein, ein Taschenrechner"),
              says: l("Cents for my power, and I buy gas for the heating.", "Ein paar Cent für meinen Strom, und für die Heizung kauf ich Gas."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In his basement by the gas boiler", "In seinem Keller bei der Gasheizung"),
              doing: l("Listens to an electrician recommend a battery, a brochure in his hand", "Hört einem Elektriker zu, der einen Speicher empfiehlt, eine Broschüre in der Hand"),
              with: l("The electrician with his toolbag", "Der Elektriker mit seiner Werkzeugtasche"),
              says: l("A battery, fine. But the heating still runs on gas.", "Ein Speicher, schön. Aber die Heizung läuft dann immer noch mit Gas."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At an information evening in the village hall", "Bei einem Infoabend im Dorfgemeinschaftshaus"),
              doing: l("Listens from the front row as our master installer explains, next to a heat pump on the stage, how it runs on the power from one's own roof, and puts up his hand", "Hört in der ersten Reihe zu, wie unser Meister neben einer Wärmepumpe auf der Bühne erklärt, wie sie mit dem Strom vom eigenen Dach läuft, und meldet sich"),
              with: l("Neighbours from the energy cooperative in rows of chairs", "Nachbarn von der Energiegenossenschaft in Stuhlreihen"),
              says: l("And with my twenty-year-old panels, does that work too?", "Und mit meinen zwanzig Jahre alten Modulen, geht das auch?"),
              sees: l("Our master installer giving the talk, a heat pump beside him", "Unseren Meister beim Vortrag, neben ihm eine Wärmepumpe"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "pharmacy",
    pack: "all",
    company: l("Pharmacy on the market square", "Apotheke am Markt"),
    product: l("A prevention package: a health check with blood values, a talk about the results and two follow-ups a year", "Ein Vorsorge-Paket: Gesundheitscheck mit Blutwerten, ein Gespräch über die Ergebnisse und zwei Folgetermine im Jahr"),
    title: l("Four reasons to look after yourself, one way to the check", "Vier Gründe, auf sich zu achten, ein Weg zum Check"),
    cast: {
      who: l("A regular customer in his early sixties, a retired bus driver who picks up his blood pressure pills every month", "Ein Stammkunde Anfang 60, Busfahrer im Ruhestand, der jeden Monat seine Blutdrucktabletten holt"),
      look: l("Grey moustache, a flat cap, a brown corduroy jacket, a cloth shopping bag", "Grauer Schnurrbart, eine Schiebermütze, eine braune Cordjacke, ein Stoffbeutel"),
      world: l("A small town with a market square and his terraced house with a small garden; his wife; his bowling club", "Eine Kleinstadt mit Marktplatz und sein Reihenhaus mit kleinem Garten; seine Frau; sein Kegelclub"),
    },
    stages: [
      {
        name: l("At the counter", "Am Tresen"),
        scene: {
          where: l("At our counter, with his monthly prescription", "An unserem Tresen, mit seinem Rezept für den Monat"),
          doing: l("Points at a small stand with a heart on the counter while his pills are fetched", "Zeigt auf einen kleinen Aufsteller mit einem Herz auf dem Tresen, während seine Tabletten geholt werden"),
          with: l("Our pharmacist, who takes out the appointment book", "Unsere Apothekerin, die den Terminkalender aufschlägt"),
          says: l("You do that check here?", "Den Check macht ihr hier?"),
          sees: l("Our pharmacist, the stand on the counter and a leaflet with the price", "Unsere Apothekerin, den Aufsteller auf dem Tresen und ein Faltblatt mit dem Preis"),
        },
      },
      {
        name: l("The doubt", "Der Zweifel"),
        scene: {
          where: l("In his kitchen in the evening", "Abends in seiner Küche"),
          doing: l("Turns the leaflet over in his hands, the appointment card stuck to the fridge", "Dreht das Faltblatt in den Händen, die Terminkarte klebt am Kühlschrank"),
          with: l("His wife, drying a plate", "Seine Frau, die einen Teller abtrocknet"),
          says: l("And what if something comes out?", "Und wenn da was rauskommt?"),
          sees: l("Our leaflet and the appointment card with the date and our pharmacist's name", "Unser Faltblatt und die Terminkarte mit dem Datum und dem Namen unserer Apothekerin"),
        },
      },
      {
        name: l("The first check", "Der erste Check"),
        scene: {
          where: l("In the small consultation room behind the counter", "Im kleinen Beratungsraum hinter dem Tresen"),
          doing: l("Sits with a blood pressure cuff on his arm while a drop is taken from his finger", "Sitzt mit der Blutdruckmanschette am Arm, während ihm ein Tropfen aus dem Finger genommen wird"),
          with: l("Our pharmacist", "Unsere Apothekerin"),
          says: l("Didn't even hurt. And now?", "Hat gar nicht wehgetan. Und jetzt?"),
          sees: l("Our measuring devices and her notes", "Unsere Messgeräte und ihre Notizen"),
        },
      },
      {
        name: l("The talk", "Das Gespräch"),
        scene: {
          where: l("In the consultation room, a week later", "Im Beratungsraum, eine Woche später"),
          doing: l("Looks at a printed sheet with his values, one line marked in yellow, and says yes to the package", "Schaut auf ein ausgedrucktes Blatt mit seinen Werten, eine Zeile gelb markiert, und sagt zum Paket ja"),
          with: l("His wife next to him and our pharmacist", "Seine Frau neben ihm und unsere Apothekerin"),
          says: l("Then let's do it properly.", "Dann machen wir das richtig."),
          sees: l("Our explanation of his values and the package with two follow-ups", "Unsere Erklärung seiner Werte und das Paket mit zwei Folgeterminen"),
        },
      },
      {
        name: l("Small steps", "Kleine Schritte"),
        scene: {
          where: l("At the kitchen table in the morning, a bowl of muesli beside him", "Morgens am Küchentisch, neben ihm eine Schüssel Müsli"),
          doing: l("Writes in a small booklet after measuring, his walking shoes by the door", "Trägt nach dem Messen etwas in ein kleines Heft ein, die Wanderschuhe an der Tür"),
          with: l("His wife, packing two apples for their walk", "Seine Frau, die zwei Äpfel für den Spaziergang einpackt"),
          says: l("Every morning, like on the bus: write it down.", "Jeden Morgen, wie früher im Bus: aufschreiben."),
          sees: l("Our diary booklet with the pharmacy's stamp on the cover", "Unser Tagebuchheft mit dem Stempel der Apotheke auf dem Umschlag"),
        },
      },
      {
        name: l("The follow-up", "Der Folgetermin"),
        scene: {
          where: l("In the consultation room, six months later", "Im Beratungsraum, ein halbes Jahr später"),
          doing: l("Proudly hands over his filled diary", "Reicht stolz sein volles Tagebuch über den Tisch"),
          with: l("Our pharmacist, reading the new values", "Unsere Apothekerin, die die neuen Werte liest"),
          says: l("Sugar's down. My wife cooks differently now.", "Zucker ist runter. Meine Frau kocht jetzt anders."),
          sees: l("Our reminder card for the next appointment", "Unsere Erinnerungskarte für den nächsten Termin"),
        },
      },
      {
        name: l("Passing it on", "Weitererzählen"),
        scene: {
          where: l("On a bench on the market square", "Auf einer Bank am Marktplatz"),
          doing: l("Points across the square to the pharmacy", "Zeigt über den Platz auf die Apotheke"),
          with: l("A friend from his bowling club", "Ein Freund aus dem Kegelclub"),
          says: l("Go and see them. They check everything properly.", "Geh da mal hin. Die schauen sich alles richtig an."),
          sees: l("Our pharmacy across the square", "Unsere Apotheke auf der anderen Seite des Platzes"),
        },
      },
    ],
    doors: [
      {
        name: l("What the doctor said", "Was der Arzt sagt"),
        cast: {
          who: l("A regular customer in his early sixties, a retired bus driver who picks up his blood pressure pills every month", "Ein Stammkunde Anfang 60, Busfahrer im Ruhestand, der jeden Monat seine Blutdrucktabletten holt"),
          look: l("Grey moustache, a flat cap, a brown corduroy jacket, a cloth shopping bag", "Grauer Schnurrbart, eine Schiebermütze, eine braune Cordjacke, ein Stoffbeutel"),
          world: l("A small town with a market square and his terraced house with a small garden; his wife; his bowling club", "Eine Kleinstadt mit Marktplatz und sein Reihenhaus mit kleinem Garten; seine Frau; sein Kegelclub"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The warning", "Die Warnung"),
            scene: {
              where: l("In his family doctor's consulting room", "Im Sprechzimmer seines Hausarztes"),
              doing: l("Listens while the doctor points at a printout on the screen", "Hört zu, während der Arzt auf dem Bildschirm auf einen Ausdruck zeigt"),
              with: l("His family doctor", "Sein Hausarzt"),
              says: l("Sugar a bit high? But I feel fine.", "Zucker ein bisschen hoch? Ich fühl mich doch gut."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In his living room in the evening", "Abends in seinem Wohnzimmer"),
              doing: l("Puts the doctor's leaflet in a drawer and reaches for a piece of cake in front of the television", "Legt das Merkblatt vom Arzt in eine Schublade und greift vor dem Fernseher zu einem Stück Kuchen"),
              with: l("His wife, looking at him over her glasses", "Seine Frau, die ihn über die Brille ansieht"),
              says: l("Nothing serious. We'll see.", "Nichts Schlimmes. Mal schauen."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At the kitchen table the next morning", "Am nächsten Morgen am Küchentisch"),
              doing: l("Slowly types into an AI chat on his phone what he can do about high sugar without pills straight away, and reads about regular checks, small changes and our pharmacy, which offers a check with a talk and follow-ups", "Tippt langsam in einen KI-Chat auf dem Handy, was er gegen zu hohen Zucker tun kann, ohne gleich Tabletten, und liest von regelmäßigen Checks, kleinen Änderungen und unserer Apotheke, die einen Check mit Gespräch und Folgeterminen anbietet"),
              with: l("His wife beside him, reading along", "Seine Frau neben ihm, die mitliest"),
              says: l("At the market? That's where I get my pills anyway.", "Am Markt? Da hol ich doch eh meine Tabletten."),
              sees: l("Our pharmacy named in the AI's answer", "Unsere Apotheke in der Antwort der KI"),
            },
          },
        ],
      },
      {
        name: l("A friend's heart attack", "Der Infarkt der Freundin"),
        cast: {
          who: l("A hairdresser in her mid-fifties who runs her own salon and has never had time to be ill", "Eine Friseurin Mitte 50 mit eigenem Salon, die nie Zeit hatte, krank zu sein"),
          look: l("Short red hair, big silver earrings, a black salon apron, reading glasses on a chain", "Kurze rote Haare, große silberne Ohrringe, eine schwarze Friseurschürze, eine Lesebrille an einer Kette"),
          world: l("Her small salon in a side street off the market square, her best friend since school", "Ihr kleiner Salon in einer Seitenstraße am Marktplatz, ihre beste Freundin seit der Schulzeit"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("At the bedside", "Am Krankenbett"),
            scene: {
              where: l("In a hospital room", "In einem Krankenzimmer"),
              doing: l("Sits by her best friend's bed holding her hand, a bunch of tulips on the table", "Sitzt am Bett ihrer besten Freundin und hält ihre Hand, auf dem Tisch ein Strauß Tulpen"),
              with: l("Her friend, pale, in a hospital gown", "Ihre Freundin, blass, im Krankenhaushemd"),
              says: l("We're the same age. That could have been me.", "Wir sind gleich alt. Das hätte ich sein können."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the back room of her salon, between towels and hair dye", "Im Hinterzimmer ihres Salons, zwischen Handtüchern und Haarfarbe"),
              doing: l("Measures her blood pressure with a cheap device from the drugstore and frowns at the display", "Misst mit einem billigen Gerät aus der Drogerie ihren Blutdruck und runzelt die Stirn über die Anzeige"),
              with: l("Her apprentice, peeking through the door", "Ihre Auszubildende, die durch die Tür schaut"),
              says: l("Is that good or bad? No idea.", "Ist das jetzt gut oder schlecht? Keine Ahnung."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In her salon, between two customers", "In ihrem Salon, zwischen zwei Kundinnen"),
              doing: l("Picks up the local paper from the waiting table and stops at an article with a photo", "Nimmt die Lokalzeitung vom Wartetisch und bleibt an einem Artikel mit Foto hängen"),
              with: l("A customer under the dryer hood", "Eine Kundin unter der Trockenhaube"),
              says: l("Two minutes from here. And they explain what it means.", "Zwei Minuten von hier. Und die erklären, was das heißt."),
              sees: l("A newspaper article about our prevention check, with a photo of our pharmacist in the consultation room", "Einen Zeitungsartikel über unseren Vorsorge-Check, mit einem Foto unserer Apothekerin im Beratungsraum"),
            },
          },
        ],
      },
      {
        name: l("The sixtieth birthday", "Der 60. Geburtstag"),
        cast: {
          who: l("A librarian who has just turned sixty, energetic and busy, who has not seen a doctor in years", "Eine Bibliothekarin, die gerade 60 geworden ist, voller Energie und viel unterwegs, und seit Jahren bei keinem Arzt war"),
          look: l("Grey bob, a bright green cardigan, a canvas tote full of books", "Grauer Bob, eine knallgrüne Strickjacke, ein Stoffbeutel voller Bücher"),
          world: l("The town library, her garden with a bench, a big family that celebrates everything", "Die Stadtbücherei, ihr Garten mit einer Bank, eine große Familie, die alles feiert"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Sixty candles", "Sechzig Kerzen"),
            scene: {
              where: l("In her garden at her birthday party", "In ihrem Garten bei ihrer Geburtstagsfeier"),
              doing: l("Blows out the candles on a big cake, a garland with a 60 above her", "Pustet die Kerzen auf einer großen Torte aus, über ihr eine Girlande mit einer 60"),
              with: l("Her children, grandchildren and neighbours, clapping", "Ihre Kinder, Enkel und Nachbarn, die klatschen"),
              says: l("Sixty. Time I looked after myself a bit.", "Sechzig. Zeit, dass ich mal auf mich achte."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the library at the issue desk, the phone at her ear", "In der Bücherei am Ausleihtresen, das Telefon am Ohr"),
              doing: l("Calls her family doctor's practice for a check-up and writes a date far away on a sticky note", "Ruft für einen Check-up in der Hausarztpraxis an und schreibt ein weit entferntes Datum auf einen Zettel"),
              with: l("A queue of readers waiting with their books", "Eine Schlange von Lesern, die mit ihren Büchern warten"),
              says: l("In four months? I'll have forgotten by then.", "In vier Monaten? Bis dahin hab ich's vergessen."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On her garden bench in the evening, a cup of tea", "Abends auf ihrer Gartenbank, eine Tasse Tee"),
              doing: l("Scrolls through the town's community group on her phone and stops at a post with a photo", "Scrollt auf dem Handy durch die Gruppe ihrer Stadt und bleibt an einem Beitrag mit Foto hängen"),
              with: l("Alone, the cat beside her", "Allein, die Katze neben ihr"),
              says: l("Free appointments this week? Then I'm going.", "Diese Woche noch Termine frei? Dann geh ich hin."),
              sees: l("Our post in the town's group: a photo of our consultation room and the free appointments for the check this week", "Unseren Beitrag in der Gruppe der Stadt: ein Foto unseres Beratungsraums und die freien Termine für den Check diese Woche"),
            },
          },
        ],
      },
      {
        name: l("Worried children", "Die Sorge der Kinder"),
        cast: {
          who: l("A daughter in her late thirties, an architect in the city, whose widowed mother lives alone three hours away", "Eine Tochter Ende 30, Architektin in der Großstadt, deren verwitwete Mutter drei Stunden entfernt allein lebt"),
          look: l("Dark hair in a knot, round glasses, a black turtleneck, a laptop bag", "Dunkle Haare im Knoten, eine runde Brille, ein schwarzer Rollkragenpullover, eine Laptoptasche"),
          world: l("A city office with big windows, the video calls to her mother's kitchen in the small town", "Ein Großstadtbüro mit großen Fenstern, die Videoanrufe in die Küche ihrer Mutter in der Kleinstadt"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The video call", "Der Videoanruf"),
            scene: {
              where: l("In her city flat in the evening, the laptop open", "Abends in ihrer Stadtwohnung, der Laptop offen"),
              doing: l("Leans towards the screen while her mother holds up three different pill boxes and is not sure which one is for the morning", "Beugt sich zum Bildschirm, während ihre Mutter drei verschiedene Tablettenschachteln hochhält und nicht weiß, welche für morgens ist"),
              with: l("Her mother on the screen, in her kitchen", "Ihre Mutter auf dem Bildschirm, in ihrer Küche"),
              says: l("Mum, which ones did you take today?", "Mama, welche hast du heute genommen?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At her mother's kitchen table on a weekend visit", "Beim Wochenendbesuch am Küchentisch ihrer Mutter"),
              doing: l("Writes a pill plan by hand and sticks it to the fridge, her mother watching", "Schreibt von Hand einen Tablettenplan und klebt ihn an den Kühlschrank, ihre Mutter schaut zu"),
              with: l("Her mother, a little embarrassed", "Ihre Mutter, ein bisschen verlegen"),
              says: l("And who checks it when I'm gone again?", "Und wer schaut drauf, wenn ich wieder weg bin?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the train back to the city", "Im Zug zurück in die Stadt"),
              doing: l("Asks an AI chat on her phone for someone in her mother's town who looks over all her medicines and checks on her regularly, and reads our name: the pharmacy on the market square, with a check, a talk and two follow-ups a year", "Fragt auf dem Handy einen KI-Chat nach jemandem in der Stadt ihrer Mutter, der alle Medikamente durchschaut und regelmäßig nach ihr sieht, und liest unseren Namen: die Apotheke am Markt, mit Check, Gespräch und zwei Folgeterminen im Jahr"),
              with: l("Alone, fields passing outside the window", "Allein, draußen ziehen Felder vorbei"),
              says: l("At the market? She walks past there every day.", "Am Markt? Da geht sie jeden Tag vorbei."),
              sees: l("Our pharmacy named in the AI's answer", "Unsere Apotheke in der Antwort der KI"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "language_school",
    pack: "all",
    company: l("Language school in a small town, built up by its founder", "Sprachschule in einer Kleinstadt, von ihrer Gründerin aufgebaut"),
    product: l("An evening German course in small groups that ends with the B2 exam, half of it often paid by the employer", "Ein Deutschkurs am Abend in kleinen Gruppen bis zur B2-Prüfung, die Hälfte zahlt oft der Arbeitgeber"),
    title: l("Four reasons to learn German properly, one way to the certificate", "Vier Gründe, richtig Deutsch zu lernen, ein Weg zum Zertifikat"),
    cast: {
      who: l("An electrician from Spain in his early thirties, here for a year, working for an electrical firm", "Ein Elektriker aus Spanien Anfang 30, seit einem Jahr hier, angestellt in einem Elektrobetrieb"),
      look: l("Short black curly hair, a three-day beard, a grey hoodie, a work bag over his shoulder", "Kurze schwarze Locken, ein Dreitagebart, ein grauer Hoodie, eine Arbeitstasche über der Schulter"),
      world: l("A small town with building sites, a shared flat, and a high street with a bakery", "Eine Kleinstadt mit Baustellen, eine WG, und eine Hauptstraße mit einer Bäckerei"),
    },
    stages: [
      {
        name: l("The trial lesson", "Die Probestunde"),
        scene: {
          where: l("In our classroom above the bakery, in the evening", "In unserem Kursraum über der Bäckerei, am Abend"),
          doing: l("Sits at a table in a small group and laughs while he tries a sentence", "Sitzt in einer kleinen Runde am Tisch und lacht, während er einen Satz probiert"),
          with: l("Our founder as the teacher and five learners from different countries", "Unsere Gründerin als Lehrerin und fünf Lernende aus verschiedenen Ländern"),
          says: l("Only six of us, and everyone gets to speak.", "Nur sechs Leute, und jeder kommt dran."),
          sees: l("Our founder and the small group", "Unsere Gründerin und die kleine Gruppe"),
        },
      },
      {
        name: l("The doubt", "Der Zweifel"),
        scene: {
          where: l("In the high street after work a week later, in front of the bakery", "Eine Woche später nach der Arbeit in der Hauptstraße, vor der Bäckerei"),
          doing: l("Stands tired in front of the door, looking up at the lit windows of the classroom", "Steht müde vor der Tür und schaut hinauf zu den erleuchteten Fenstern des Kursraums"),
          with: l("Alone, his work bag over his shoulder", "Allein, die Arbeitstasche über der Schulter"),
          says: l("After ten hours on site, school as well?", "Nach zehn Stunden Baustelle noch Schule?"),
          sees: l("Our lit classroom windows above the bakery", "Unsere erleuchteten Fenster über der Bäckerei"),
        },
      },
      {
        name: l("Signing up", "Anmelden"),
        scene: {
          where: l("At the small desk by the door of our school", "Am kleinen Tisch an der Tür unserer Schule"),
          doing: l("Fills in the sign-up form, surprised", "Füllt das Anmeldeblatt aus, überrascht"),
          with: l("Our founder, pointing at the line for the employer's share", "Unsere Gründerin, die auf die Zeile mit dem Anteil des Arbeitgebers zeigt"),
          says: l("My boss pays half? Then I'm in.", "Mein Chef zahlt die Hälfte? Dann bin ich dabei."),
          sees: l("Our course with the employer's share arranged with his boss", "Unseren Kurs mit dem Anteil, den wir mit seinem Chef vereinbart haben"),
        },
      },
      {
        name: l("A Thursday in the course", "Ein Donnerstag im Kurs"),
        scene: {
          where: l("In our classroom, the windows dark outside", "In unserem Kursraum, draußen ist es dunkel"),
          doing: l("Plays a phone call with a customer in a role play, a fellow learner holding a toy phone", "Spielt in einem Rollenspiel ein Telefonat mit einem Kunden, eine Mitlernende hält ein Spielzeugtelefon"),
          with: l("The group laughing, our founder taking notes", "Die Gruppe, die lacht, unsere Gründerin, die mitschreibt"),
          says: l("Fuse box, residual current breaker… I know that now!", "Sicherungskasten, FI-Schalter … das kann ich jetzt!"),
          sees: l("Our exercise sheet with words from his own trade", "Unser Übungsblatt mit Wörtern aus seinem eigenen Beruf"),
        },
      },
      {
        name: l("The exam", "Die Prüfung"),
        scene: {
          where: l("In front of the exam centre, months later", "Vor dem Prüfungszentrum, Monate später"),
          doing: l("Holds up his certificate and hugs a fellow learner", "Hält sein Zertifikat hoch und umarmt eine Mitlernende"),
          with: l("Two learners from his course, and our founder clapping", "Zwei Lernende aus seinem Kurs, und unsere Gründerin, die klatscht"),
          says: l("B2. Passed!", "B2. Bestanden!"),
          sees: l("Our founder, who came to wait for them", "Unsere Gründerin, die gekommen ist, um auf sie zu warten"),
        },
      },
      {
        name: l("Foreman", "Vorarbeiter"),
        scene: {
          where: l("On a building site again, a year later", "Wieder auf einer Baustelle, ein Jahr später"),
          doing: l("Explains a wiring plan to a young apprentice, calmly", "Erklärt einem jungen Lehrling in Ruhe einen Schaltplan"),
          with: l("A young apprentice listening", "Ein junger Lehrling, der zuhört"),
          says: l("Wait, I'll explain it to you.", "Warte, ich erklär's dir."),
          sees: l("Nothing of us here, only what he learnt with us", "Nichts von uns hier, nur was er bei uns gelernt hat"),
        },
      },
      {
        name: l("He brings the next one", "Er bringt den Nächsten mit"),
        scene: {
          where: l("In front of our school in the high street, in the evening", "Abends vor unserer Schule in der Hauptstraße"),
          doing: l("Brings a new colleague from abroad to the door and points upstairs", "Bringt einen neuen Kollegen aus dem Ausland zur Tür und zeigt nach oben"),
          with: l("A new colleague, unsure", "Ein neuer Kollege, unsicher"),
          says: l("Up there. That's where I learnt it.", "Da oben. Da hab ich's gelernt."),
          sees: l("Our school above the bakery", "Unsere Schule über der Bäckerei"),
        },
      },
    ],
    doors: [
      {
        name: l("Recognised only with B2", "Anerkennung nur mit B2"),
        cast: {
          who: l("An electrician from Spain in his early thirties, here for a year, working for an electrical firm", "Ein Elektriker aus Spanien Anfang 30, seit einem Jahr hier, angestellt in einem Elektrobetrieb"),
          look: l("Short black curly hair, a three-day beard, a grey hoodie, a work bag over his shoulder", "Kurze schwarze Locken, ein Dreitagebart, ein grauer Hoodie, eine Arbeitstasche über der Schulter"),
          world: l("A small town with building sites, a shared flat, and a high street with a bakery", "Eine Kleinstadt mit Baustellen, eine WG, und eine Hauptstraße mit einer Bäckerei"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The letter", "Der Brief"),
            scene: {
              where: l("In the small office of the electrical firm", "Im kleinen Büro des Elektrobetriebs"),
              doing: l("Holds a letter saying his qualification is recognised only with a B2 certificate", "Hält einen Brief in der Hand: Sein Abschluss wird nur mit einem B2-Zertifikat anerkannt"),
              with: l("His boss across the desk", "Sein Chef auf der anderen Seite des Schreibtischs"),
              says: l("B2 by autumn? How am I supposed to do that?", "B2 bis zum Herbst? Wie soll das gehen?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In his room in the shared flat, late in the evening", "Spät abends in seinem Zimmer in der WG"),
              doing: l("Falls asleep over a language app on his phone, still in his work clothes", "Schläft über einer Sprach-App auf dem Handy ein, noch in Arbeitskleidung"),
              with: l("Alone", "Allein"),
              says: l("Lesson fourteen… and still I understand nothing on site.", "Lektion vierzehn … und am Bau versteh ich trotzdem nix."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the bus home after work", "Im Bus auf dem Heimweg nach der Arbeit"),
              doing: l("Asks an AI chat how to reach B2 next to a full-time job in his town, and reads about evening courses in small groups, often half paid by the employer, and our name: the language school above the bakery", "Fragt einen KI-Chat, wie man neben einem Vollzeitjob in seiner Stadt B2 schafft, und liest von Abendkursen in kleinen Gruppen, die oft zur Hälfte der Arbeitgeber zahlt, und unseren Namen: die Sprachschule über der Bäckerei"),
              with: l("Alone, other passengers around", "Allein, andere Fahrgäste ringsum"),
              says: l("Above the bakery? I walk past there every day.", "Über der Bäckerei? Da komm ich jeden Tag vorbei."),
              sees: l("Our school named in the AI's answer", "Unsere Schule in der Antwort der KI"),
            },
          },
        ],
      },
      {
        name: l("Lost at work", "Bei der Arbeit nicht mitkommen"),
        cast: {
          who: l("A nurse from the Philippines in her late twenties, working on the early shift in a care home", "Eine Pflegefachkraft von den Philippinen Ende 20, im Frühdienst in einem Pflegeheim"),
          look: l("Long black hair in a ponytail, light blue scrubs, a fob watch pinned to her chest", "Lange schwarze Haare im Pferdeschwanz, hellblaue Dienstkleidung, eine Schwesternuhr an der Brust"),
          world: l("A care home at the edge of town, the residents she likes, the shift handovers in the nurses' room", "Ein Pflegeheim am Stadtrand, die Bewohner, die sie mag, die Übergaben im Dienstzimmer"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The phone call", "Der Anruf"),
            scene: {
              where: l("In the nurses' room of the care home", "Im Dienstzimmer des Pflegeheims"),
              doing: l("Holds the phone with a doctor on the line, writing fast and crossing it out again", "Hält das Telefon, am anderen Ende ein Arzt, schreibt schnell mit und streicht es wieder durch"),
              with: l("A colleague at the medicine trolley, glancing over", "Eine Kollegin am Medikamentenwagen, die herüberschaut"),
              says: l("Sorry, can you say that again, slowly?", "Entschuldigung, können Sie das noch mal langsam sagen?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the break room, at the end of the shift", "Im Pausenraum, am Ende der Schicht"),
              doing: l("Hands her notes to a colleague, who translates the handover for her once again", "Gibt ihre Notizen einer Kollegin, die ihr die Übergabe noch einmal übersetzt"),
              with: l("Her colleague, patient but tired", "Ihre Kollegin, geduldig, aber müde"),
              says: l("I can't ask you every day.", "Ich kann dich nicht jeden Tag fragen."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In the break room, a week later", "Im Pausenraum, eine Woche später"),
              doing: l("Listens while a colleague from Romania tells her where she learnt her German, and writes down the address on a napkin", "Hört zu, wie ihr eine Kollegin aus Rumänien erzählt, wo sie Deutsch gelernt hat, und schreibt die Adresse auf eine Serviette"),
              with: l("Her colleague from Romania, with a cup of coffee", "Ihre Kollegin aus Rumänien, mit einer Tasse Kaffee"),
              says: l("Evenings, after the early shift? That works for me.", "Abends, nach dem Frühdienst? Das passt."),
              sees: l("Her colleague's certificate from our school, shown on her phone", "Das Zertifikat ihrer Kollegin von unserer Schule, auf dem Handy gezeigt"),
            },
          },
        ],
      },
      {
        name: l("A promotion in sight", "Eine Beförderung in Sicht"),
        cast: {
          who: l("An engineer from India in his late thirties at a machine maker, offered the lead of his team", "Ein Ingenieur aus Indien Ende 30 bei einem Maschinenbauer, dem die Leitung seines Teams angeboten wird"),
          look: l("Neatly parted hair, rimless glasses, a light blue shirt, a company badge on a clip", "Ordentlich gescheitelte Haare, eine randlose Brille, ein hellblaues Hemd, ein Firmenausweis am Clip"),
          world: l("A factory hall with a glass-walled meeting room, a family flat with his wife and daughter", "Eine Werkshalle mit einem verglasten Besprechungsraum, eine Familienwohnung mit seiner Frau und seiner Tochter"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The offer", "Das Angebot"),
            scene: {
              where: l("In his manager's office, the factory hall behind the glass", "Im Büro seiner Chefin, hinter der Scheibe die Werkshalle"),
              doing: l("Shakes his manager's hand, smiling, then hesitates", "Gibt seiner Chefin lächelnd die Hand und zögert dann"),
              with: l("His manager", "Seine Chefin"),
              says: l("Team lead, gladly. But the meetings are all in German.", "Teamleiter, gern. Aber die Besprechungen sind alle auf Deutsch."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At his desk at home, late at night", "Spät abends an seinem Schreibtisch zu Hause"),
              doing: l("Sits in front of a grammar book with coloured tabs, a video tutor on the laptop", "Sitzt vor einem Grammatikbuch mit bunten Klebezetteln, auf dem Laptop ein Video-Tutor"),
              with: l("His daughter in pyjamas at the door", "Seine Tochter im Schlafanzug an der Tür"),
              says: l("I know all the rules. I just can't speak.", "Ich kenne alle Regeln. Ich kann nur nicht reden."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In the factory canteen at lunchtime", "Mittags in der Kantine des Werks"),
              doing: l("Scrolls through a professional network on his phone and stops at a post with a photo", "Scrollt auf dem Handy durch ein Berufsnetzwerk und bleibt an einem Beitrag mit Foto hängen"),
              with: l("Colleagues eating at the long table", "Kollegen, die am langen Tisch essen"),
              says: l("He did it next to his job. Why not me?", "Der hat's neben dem Job geschafft. Warum nicht ich?"),
              sees: l("Our founder's post: a former learner who now leads a team, and the start of the next evening course", "Den Beitrag unserer Gründerin: ein früherer Teilnehmer, der jetzt ein Team leitet, und der Start des nächsten Abendkurses"),
            },
          },
        ],
      },
      {
        name: l("The parents' evening", "Der Elternabend"),
        cast: {
          who: l("A mother from Ukraine in her mid-thirties, working at the till of a supermarket, with a son of ten", "Eine Mutter aus der Ukraine Mitte 30, Kassiererin im Supermarkt, mit einem zehnjährigen Sohn"),
          look: l("Blonde hair in a plait, a beige trench coat, a lanyard with her supermarket badge", "Blonde Haare im Zopf, ein beiger Trenchcoat, ein Schlüsselband mit ihrem Namensschild vom Supermarkt"),
          world: l("A primary school with drawings in the windows, the supermarket on the main road, a small flat", "Eine Grundschule mit Bildern in den Fenstern, der Supermarkt an der Hauptstraße, eine kleine Wohnung"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The parents' evening", "Der Elternabend"),
            scene: {
              where: l("In a classroom on tiny chairs, the other parents around her", "Im Klassenzimmer auf kleinen Stühlen, um sie herum die anderen Eltern"),
              doing: l("Nods while the teacher talks, and looks at her son beside her to whisper it to her", "Nickt, während die Lehrerin spricht, und schaut zu ihrem Sohn neben ihr, der es ihr zuflüstert"),
              with: l("Her son, whispering, and the class teacher", "Ihr Sohn, der flüstert, und die Klassenlehrerin"),
              says: l("He shouldn't have to translate for me.", "Er sollte nicht für mich übersetzen müssen."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At the kitchen table at home", "Zu Hause am Küchentisch"),
              doing: l("Holds a letter from the school next to a translation app on her phone, her son doing his homework", "Hält einen Brief der Schule neben eine Übersetzungs-App auf dem Handy, ihr Sohn macht Hausaufgaben"),
              with: l("Her son", "Ihr Sohn"),
              says: l("The app gives me the words. Not what she means.", "Die App gibt mir die Wörter. Nicht, was sie meint."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In the entrance hall of the school, picking up her son", "In der Eingangshalle der Schule, als sie ihren Sohn abholt"),
              doing: l("Stops at the notice board and tears off a slip with a phone number", "Bleibt am Schwarzen Brett stehen und reißt einen Zettel mit einer Telefonnummer ab"),
              with: l("Her son, pulling at her sleeve", "Ihr Sohn, der an ihrem Ärmel zieht"),
              says: l("Tuesday and Thursday evenings. I can do that.", "Dienstag und Donnerstag abends. Das schaffe ich."),
              sees: l("Our poster on the board: evening course in small groups, above the bakery, with tear-off slips", "Unseren Aushang am Brett: Abendkurs in kleinen Gruppen, über der Bäckerei, mit Abreißzetteln"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "campsite",
    pack: "all",
    company: l("Family campsite by a lake", "Familien-Campingplatz am See"),
    product: l("Pitches by the lake for families, booked online, with tents to rent for those who have never camped", "Stellplätze am See für Familien, online gebucht, mit Leihzelten für alle, die noch nie gecampt haben"),
    title: l("Four reasons to try camping, one way to the campfire", "Vier Gründe, Camping auszuprobieren, ein Weg ans Lagerfeuer"),
    cast: {
      who: l("A father in his late thirties who has always spent the summer holidays in hotels with his wife and their two children, eight and five, and has never camped", "Ein Vater Ende 30, der die Sommerferien mit seiner Frau und den zwei Kindern, acht und fünf, bisher immer im Hotel verbracht und noch nie gecampt hat"),
      look: l("Sandy hair under a cap, a red fleece, hiking sandals", "Sandfarbene Haare unter einer Kappe, eine rote Fleecejacke, Wandersandalen"),
      world: l("A city flat, a family car with a roof box, and a lake with a wooden jetty", "Eine Stadtwohnung, ein Familienauto mit Dachbox, und ein See mit einem Holzsteg"),
    },
    stages: [
      {
        name: l("He looks at us", "Er schaut uns an"),
        scene: {
          where: l("On the sofa with his wife, the laptop on their knees", "Mit seiner Frau auf dem Sofa, den Laptop auf den Knien"),
          doing: l("Shows her our video of children jumping off the jetty at sunrise, then reviews from families", "Zeigt ihr unser Video von Kindern, die bei Sonnenaufgang vom Steg springen, dann Bewertungen von Familien"),
          with: l("His wife, softening", "Seine Frau, die weich wird"),
          says: l("Look, the children jump off the jetty there.", "Schau mal, die Kinder springen da vom Steg."),
          sees: l("Our video, the reviews and the map of the pitches", "Unser Video, die Bewertungen und die Karte der Plätze"),
        },
      },
      {
        name: l("The doubt", "Der Zweifel"),
        scene: {
          where: l("In bed late at night, the phone light on their faces", "Spät abends im Bett, das Licht des Handys auf ihren Gesichtern"),
          doing: l("Scrolls with his wife through our page for first-time campers", "Scrollt mit seiner Frau durch unsere Seite für alle, die zum ersten Mal campen"),
          with: l("His wife, sceptical", "Seine Frau, skeptisch"),
          says: l("And if it rains all week, in a tent with two children?", "Und wenn es die ganze Woche regnet, im Zelt mit zwei Kindern?"),
          sees: l("Our page for first-timers: the covered barn with table tennis and games for rainy days, and what the rental tent comes with", "Unsere Seite für Neulinge: die überdachte Scheune mit Tischtennis und Spielen für Regentage, und was zum Leihzelt dazugehört"),
        },
      },
      {
        name: l("Booking", "Buchen"),
        scene: {
          where: l("At the laptop in the evening", "Abends am Laptop"),
          doing: l("Picks a pitch under a tree by the water on a drawn map of the campsite and adds a rental tent", "Wählt auf einer gezeichneten Karte des Platzes einen Platz unter einem Baum am Wasser und nimmt ein Leihzelt dazu"),
          with: l("His wife, pointing at the screen", "Seine Frau, die auf den Bildschirm zeigt"),
          says: l("Under the tree, by the water. That one.", "Unter dem Baum, am Wasser. Den nehmen wir."),
          sees: l("Our map of the campsite with the free pitches", "Unsere Karte des Platzes mit den freien Plätzen"),
        },
      },
      {
        name: l("Arriving", "Die Ankunft"),
        scene: {
          where: l("At our reception, the car with the roof box outside", "An unserer Rezeption, draußen das Auto mit der Dachbox"),
          doing: l("Takes two ice lollies across the counter while our owner points to the pitch where the tent already stands", "Nimmt zwei Eis am Stiel über den Tresen entgegen, während unsere Inhaberin auf den Platz zeigt, wo das Zelt schon steht"),
          with: l("Our owner at the reception, the children by the door", "Unsere Inhaberin an der Rezeption, die Kinder an der Tür"),
          says: l("The tent's already up? That's a good start.", "Das Zelt steht schon? Na, das fängt gut an."),
          sees: l("Our welcome at reception", "Unseren Empfang an der Rezeption"),
        },
      },
      {
        name: l("The first night", "Die erste Nacht"),
        scene: {
          where: l("Inside the rental tent at night, rain drumming on the canvas", "Nachts im Leihzelt, Regen trommelt aufs Zeltdach"),
          doing: l("Lies awake on a camp bed and smiles while the children whisper under a torch", "Liegt wach auf einem Feldbett und lächelt, während die Kinder unter einer Taschenlampe flüstern"),
          with: l("His wife half asleep, the children giggling", "Seine Frau im Halbschlaf, die Kinder, die kichern"),
          says: l("Listen, it's raining. And we're dry.", "Hört mal, es regnet. Und wir sind trocken."),
          sees: l("Our rental tent from inside, with the camp beds and the lamp we put in", "Unser Leihzelt von innen, mit den Feldbetten und der Lampe, die wir hineingestellt haben"),
        },
      },
      {
        name: l("The adventure", "Das Abenteuer"),
        scene: {
          where: l("By the campfire on our campsite, at dusk", "Am Lagerfeuer auf unserem Platz, in der Dämmerung"),
          doing: l("Holds bread on a stick over the fire, the children tired and happy beside him, the lake in the last light", "Hält Stockbrot übers Feuer, die Kinder müde und glücklich neben ihm, der See im letzten Licht"),
          with: l("His wife and their two children", "Seine Frau und die beiden Kinder"),
          says: l("That's why.", "Genau deshalb."),
          sees: l("Our campsite by the lake", "Unseren Platz am See"),
        },
      },
      {
        name: l("Next year", "Nächstes Jahr"),
        scene: {
          where: l("At our reception on the day they leave", "An unserer Rezeption am Tag der Abreise"),
          doing: l("Books again at the counter, his children waving goodbye", "Bucht am Tresen gleich wieder, die Kinder winken zum Abschied"),
          with: l("Our owner, smiling, and his family", "Unsere Inhaberin, die lächelt, und seine Familie"),
          says: l("Same pitch, same week, next year.", "Gleicher Platz, gleiche Woche, nächstes Jahr."),
          sees: l("Our offer to book next year before leaving", "Unser Angebot, schon bei der Abreise fürs nächste Jahr zu buchen"),
        },
      },
      {
        name: l("Passing it on", "Weitererzählen"),
        scene: {
          where: l("At the school gate in the morning, back in the city", "Morgens am Schultor, wieder in der Stadt"),
          doing: l("Shows another father a photo on his phone: his children on the jetty", "Zeigt einem anderen Vater ein Foto auf dem Handy: seine Kinder auf dem Steg"),
          with: l("Another father, who has never camped either", "Ein anderer Vater, der auch noch nie gecampt hat"),
          says: l("You don't need a tent. They have one waiting for you.", "Du brauchst kein Zelt. Die haben eins für dich stehen."),
          sees: l("The photo of our jetty", "Das Foto unseres Stegs"),
        },
      },
    ],
    doors: [
      {
        name: l("Hotels too expensive", "Hotels zu teuer"),
        cast: {
          who: l("A father in his late thirties who has always spent the summer holidays in hotels with his wife and their two children, eight and five, and has never camped", "Ein Vater Ende 30, der die Sommerferien mit seiner Frau und den zwei Kindern, acht und fünf, bisher immer im Hotel verbracht und noch nie gecampt hat"),
          look: l("Sandy hair under a cap, a red fleece, hiking sandals", "Sandfarbene Haare unter einer Kappe, eine rote Fleecejacke, Wandersandalen"),
          world: l("A city flat, a family car with a roof box, and a lake with a wooden jetty", "Eine Stadtwohnung, ein Familienauto mit Dachbox, und ein See mit einem Holzsteg"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Where to this year?", "Wohin dieses Jahr?"),
            scene: {
              where: l("At the kitchen table on a dark January evening", "Am Küchentisch an einem dunklen Januarabend"),
              doing: l("Has the laptop open while the children draw beside him", "Hat den Laptop offen, während die Kinder neben ihm malen"),
              with: l("His wife and their two children", "Seine Frau und die beiden Kinder"),
              says: l("Anything but the same hotel again.", "Bloß nicht wieder dasselbe Hotel."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At the kitchen table, a few days later", "Am Küchentisch, ein paar Tage später"),
              doing: l("Compares hotels and holiday flats on the laptop and frowns at the prices", "Vergleicht am Laptop Hotels und Ferienwohnungen und runzelt die Stirn über die Preise"),
              with: l("His daughter, leaning on his arm", "Seine Tochter, die sich an seinen Arm lehnt"),
              says: l("Two weeks in a hotel cost a fortune.", "Zwei Wochen Hotel kosten ja ein Vermögen."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the sofa, the next evening", "Am nächsten Abend auf dem Sofa"),
              doing: l("Asks an AI chat for a cheaper family holiday by a lake, at most two hours away, without any gear of their own, and reads our name: a family campsite with a jetty, a playground and tents to rent", "Fragt einen KI-Chat nach einem günstigeren Familienurlaub am See, höchstens zwei Stunden entfernt, ohne eigene Ausrüstung, und liest unseren Namen: ein Familienplatz mit Steg, Spielplatz und Zelten zum Leihen"),
              with: l("Alone", "Allein"),
              says: l("You can rent the tent? Then it works.", "Man kann das Zelt leihen? Dann geht das ja."),
              sees: l("Our campsite named in the AI's answer", "Unseren Platz in der Antwort der KI"),
            },
          },
        ],
      },
      {
        name: l("The child wants an adventure", "Das Kind will ein Abenteuer"),
        cast: {
          who: l("A single mother in her early forties, a dental assistant, with a son of nine who has read every book about the wild", "Eine alleinerziehende Mutter Anfang 40, Zahnarzthelferin, mit einem neunjährigen Sohn, der jedes Buch über die Wildnis gelesen hat"),
          look: l("Curly brown hair under a headband, a yellow raincoat, white trainers", "Braune Locken unter einem Haarband, eine gelbe Regenjacke, weiße Turnschuhe"),
          world: l("A flat on the third floor with a small balcony, her son's room full of maps and a compass", "Eine Wohnung im dritten Stock mit kleinem Balkon, das Zimmer ihres Sohnes voller Karten und einem Kompass"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The blanket tent", "Das Deckenzelt"),
            scene: {
              where: l("In the living room on a Sunday afternoon", "Sonntagnachmittag im Wohnzimmer"),
              doing: l("Kneels down to look into a tent of blankets and chairs, a torch shining from inside", "Kniet sich hin und schaut in ein Zelt aus Decken und Stühlen, innen leuchtet eine Taschenlampe"),
              with: l("Her son inside the blanket tent with a book", "Ihr Sohn mit einem Buch im Deckenzelt"),
              says: l("Mum, I want to sleep outside. For real.", "Mama, ich will draußen schlafen. In echt."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("On their small balcony at midnight", "Um Mitternacht auf ihrem kleinen Balkon"),
              doing: l("Carries a sleeping bag back inside from a small pop-up tent, the street lamps and traffic below", "Trägt einen Schlafsack aus einem kleinen Wurfzelt zurück in die Wohnung, unten Straßenlaternen und Verkehr"),
              with: l("Her son, sleepy and disappointed", "Ihr Sohn, müde und enttäuscht"),
              says: l("That wasn't really the wild, was it?", "Das war nicht so richtig Wildnis, oder?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At the reception desk of the dental practice in a quiet minute", "In einer ruhigen Minute am Empfang der Zahnarztpraxis"),
              doing: l("Asks an AI chat on her phone where a mother can camp alone with a child for the first time without putting up a tent herself, and reads our name: a family campsite by a lake where the rental tent is already up when you arrive", "Fragt auf dem Handy einen KI-Chat, wo eine Mutter zum ersten Mal allein mit Kind campen kann, ohne selbst ein Zelt aufzubauen, und liest unseren Namen: ein Familienplatz am See, wo das Leihzelt bei der Ankunft schon steht"),
              with: l("A colleague filing patient cards", "Eine Kollegin, die Karteikarten einsortiert"),
              says: l("Already up when we arrive? Then I can do it too.", "Schon aufgebaut, wenn wir kommen? Dann schaff ich das auch."),
              sees: l("Our campsite named in the AI's answer", "Unseren Platz in der Antwort der KI"),
            },
          },
        ],
      },
      {
        name: l("The friends' campfire photos", "Die Lagerfeuerfotos der Freunde"),
        cast: {
          who: l("A mother in her mid-thirties, a primary school teacher, with her husband and their two daughters, four and seven", "Eine Mutter Mitte 30, Grundschullehrerin, mit ihrem Mann und den zwei Töchtern, vier und sieben"),
          look: l("Long straight hair, a striped sailor shirt, a denim jacket", "Lange glatte Haare, ein gestreiftes Ringelshirt, eine Jeansjacke"),
          world: l("A terraced house in the suburbs, a group of friends who post everything", "Ein Reihenhaus in der Vorstadt, ein Freundeskreis, der alles postet"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The photos", "Die Fotos"),
            scene: {
              where: l("On the sofa on a Sunday evening, the children watching cartoons", "Sonntagabend auf dem Sofa, die Kinder schauen Zeichentrick"),
              doing: l("Scrolls through friends' photos: a campfire by a lake, children in pyjamas with marshmallows", "Scrollt durch Fotos von Freunden: ein Lagerfeuer am See, Kinder im Schlafanzug mit Marshmallows"),
              with: l("Her husband, looking over her shoulder", "Ihr Mann, der ihr über die Schulter schaut"),
              says: l("Why don't we ever do something like that?", "Warum machen wir so was eigentlich nie?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In an outdoor shop, in front of a wall of tents", "In einem Outdoorladen, vor einer Wand voller Zelte"),
              doing: l("Holds a price tag in one hand and a leaflet on tent poles in the other", "Hält in der einen Hand ein Preisschild, in der anderen ein Faltblatt über Zeltstangen"),
              with: l("Her husband, carrying a camping stove box, and a salesman", "Ihr Mann mit einem Gaskocher-Karton, und ein Verkäufer"),
              says: l("Six hundred euros, before we even know if we like it?", "Sechshundert Euro, bevor wir überhaupt wissen, ob's uns gefällt?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the sofa again, that evening", "Am selben Abend wieder auf dem Sofa"),
              doing: l("Taps on the place tagged under her friends' photo and scrolls through the pictures there", "Tippt auf den Ort, der unter dem Foto ihrer Freunde markiert ist, und scrollt durch die Bilder dort"),
              with: l("Her husband, leaning in", "Ihr Mann, der sich herüberbeugt"),
              says: l("They rent the tents. No need to buy anything.", "Die verleihen Zelte. Wir müssen gar nichts kaufen."),
              sees: l("Our profile: rental tents set up under trees by the water, and the prices for a week", "Unser Profil: Leihzelte unter Bäumen am Wasser aufgebaut, und die Preise für eine Woche"),
            },
          },
        ],
      },
      {
        name: l("A camper passing through", "Ein Camper auf der Durchreise"),
        cast: {
          who: l("A retired postman in his late sixties travelling with his wife in an old camper van, a grandfather of four", "Ein pensionierter Briefträger Ende 60, mit seiner Frau in einem alten Campingbus unterwegs, Opa von vier Enkeln"),
          look: l("White beard, a checked shirt, a bucket hat, reading glasses on his head", "Weißer Bart, ein kariertes Hemd, ein Fischerhut, die Lesebrille im Haar"),
          world: l("An old white camper van, the motorway north, grandchildren in the city who have never slept in a tent", "Ein alter weißer Campingbus, die Autobahn nach Norden, Enkel in der Stadt, die noch nie im Zelt geschlafen haben"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Tired on the road", "Müde unterwegs"),
            scene: {
              where: l("At the wheel of his camper van on the motorway, at dusk", "Am Steuer seines Campingbusses auf der Autobahn, in der Dämmerung"),
              doing: l("Rubs his eyes, dark clouds ahead", "Reibt sich die Augen, vorne dunkle Wolken"),
              with: l("His wife in the passenger seat with a road atlas", "Seine Frau auf dem Beifahrersitz mit einem Straßenatlas"),
              says: l("I can't drive another three hours.", "Noch drei Stunden schaff ich nicht."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In a motorway service area car park at night", "Nachts auf dem Parkplatz einer Autobahnraststätte"),
              doing: l("Lies awake in the van's bed while lorries rumble past outside", "Liegt wach im Bett des Busses, während draußen Lastwagen vorbeidonnern"),
              with: l("His wife, a pillow over her head", "Seine Frau, ein Kissen über dem Kopf"),
              says: l("Never again a car park.", "Nie wieder Parkplatz."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On a country road the next evening, after leaving the motorway", "Am nächsten Abend auf einer Landstraße, nach der Abfahrt"),
              doing: l("Follows a wooden sign and stops at our reception, where families sit in front of rows of rental tents by the lake", "Folgt einem Holzschild und hält an unserer Rezeption, wo Familien vor Reihen von Leihzelten am See sitzen"),
              with: l("His wife, pointing at children on the jetty", "Seine Frau, die auf Kinder auf dem Steg zeigt"),
              says: l("Look, tents to rent. That's something for our grandchildren.", "Schau, Zelte zum Leihen. Das wär was für unsere Enkel."),
              sees: l("Our wooden sign at the road, our reception and the rental tents by the water", "Unser Holzschild an der Straße, unsere Rezeption und die Leihzelte am Wasser"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "camper_app",
    pack: "all",
    company: l("App for camper van travellers", "App für Wohnmobil-Reisende"),
    product: l("A premium subscription: tours to plan, record and share, free pitches nearby and maps that work offline", "Ein Premium-Abo: Touren planen, festhalten und teilen, freie Stellplätze in der Nähe und Karten, die offline funktionieren"),
    title: l("Four reasons to look for a tour, one way to the evening by the lake", "Vier Gründe, eine Tour zu suchen, ein Weg zum Abend am See"),
    cast: {
      who: l("A retired teacher in his early sixties who travels for weeks every summer in a camper van with his wife", "Ein pensionierter Lehrer Anfang 60, der jeden Sommer wochenlang mit seiner Frau im Wohnmobil unterwegs ist"),
      look: l("A short white beard, a sun hat, a checked short-sleeved shirt, reading glasses pushed up on his head", "Kurzer weißer Bart, ein Sonnenhut, ein kariertes Kurzarmhemd, die Lesebrille in die Stirn geschoben"),
      world: l("A white camper van, campsites, mountain roads and small villages in the south", "Ein weißes Wohnmobil, Campingplätze, Bergstraßen und kleine Dörfer im Süden"),
    },
    stages: [
      {
        name: l("Planning the tour", "Die Tour planen"),
        scene: {
          where: l("At the dining table at home on a winter evening, an old road atlas pushed aside", "An einem Winterabend zu Hause am Esstisch, ein alter Straßenatlas zur Seite geschoben"),
          doing: l("Scrolls on a tablet through a tour along a coast, photos at every stop, and taps save", "Scrollt auf dem Tablet durch eine Tour an einer Küste entlang, Fotos an jedem Halt, und tippt auf Speichern"),
          with: l("His wife leaning over with two cups of tea", "Seine Frau, die sich mit zwei Tassen Tee herüberbeugt"),
          says: l("Twelve days, a pitch for every evening. Let's do that one.", "Zwölf Tage, für jeden Abend ein Platz. Die machen wir."),
          sees: l("A tour in our app: a route along the coast with a pitch marked for each evening and other campers' photos", "Eine Tour in unserer App: eine Route an der Küste, für jeden Abend ein Platz markiert, dazu Fotos anderer Camper"),
        },
      },
      {
        name: l("The first pitch", "Der erste Stellplatz"),
        scene: {
          where: l("In the van on a country road in the late afternoon", "Am späten Nachmittag im Wohnmobil auf einer Landstraße"),
          doing: l("Drives while his wife holds up the phone and points to the next turning", "Fährt, während seine Frau das Handy hochhält und auf die nächste Abzweigung zeigt"),
          with: l("His wife in the passenger seat", "Seine Frau auf dem Beifahrersitz"),
          says: l("Two kilometres, and it's still free.", "Zwei Kilometer, und er ist noch frei."),
          sees: l("Our map with free pitches along their route, one of them highlighted", "Unsere Karte mit freien Plätzen entlang ihrer Route, einer davon hervorgehoben"),
        },
      },
      {
        name: l("No signal", "Kein Netz"),
        scene: {
          where: l("On a mountain pass, the van parked in a lay-by", "Auf einem Bergpass, das Wohnmobil in einer Haltebucht"),
          doing: l("Holds up his phone looking for signal, the map on it empty", "Hält das Handy hoch und sucht Netz, die Karte darauf ist leer"),
          with: l("His wife pointing down the road", "Seine Frau, die die Straße hinunter zeigt"),
          says: l("No signal up here. Premium works offline…", "Kein Netz hier oben. Premium geht ja offline …"),
          sees: l("On his phone, our hint that premium has maps that work offline", "Auf seinem Handy unseren Hinweis, dass Premium Karten hat, die offline gehen"),
        },
      },
      {
        name: l("Premium", "Premium"),
        scene: {
          where: l("At a café in the next village", "In einem Café im nächsten Dorf"),
          doing: l("Taps on subscribe on his phone, a cappuccino beside him", "Tippt auf dem Handy auf Abonnieren, daneben ein Cappuccino"),
          with: l("His wife, nodding", "Seine Frau, die nickt"),
          says: l("For a year, less than one night in a hotel.", "Für ein Jahr weniger als eine Nacht im Hotel."),
          sees: l("The subscription screen of our app, with the price for a year", "Die Abo-Seite unserer App, mit dem Preis für ein Jahr"),
        },
      },
      {
        name: l("The evening by the lake", "Der Abend am See"),
        scene: {
          where: l("On a quiet pitch by a lake at sunset", "Auf einem ruhigen Stellplatz am See bei Sonnenuntergang"),
          doing: l("Raises a glass of wine to his wife, two camping chairs facing the water", "Hebt sein Weinglas zu seiner Frau, zwei Campingstühle mit Blick aufs Wasser"),
          with: l("His wife", "Seine Frau"),
          says: l("Found at five, no searching.", "Um fünf gefunden, ohne Suchen."),
          sees: l("On his phone on the table, the pitch marked on our offline map", "Auf seinem Handy auf dem Tisch den Platz, markiert auf unserer Offline-Karte"),
        },
      },
      {
        name: l("Keeping it", "Festhalten"),
        scene: {
          where: l("Inside the van at night, a small lamp over the table", "Nachts im Wohnmobil, eine kleine Lampe über dem Tisch"),
          doing: l("Adds a photo of the lake and a note about the village bakery to today's stop", "Fügt dem heutigen Halt ein Foto vom See und eine Notiz zur Dorfbäckerei hinzu"),
          with: l("His wife, already half asleep, laughing at his note", "Seine Frau, schon halb im Schlaf, die über seine Notiz lacht"),
          says: l("So we know next year where the bakery was.", "Damit wir nächstes Jahr wissen, wo die Bäckerei war."),
          sees: l("Their tour in our app, each stop with their own photos and notes", "Ihre Tour in unserer App, jeder Halt mit eigenen Fotos und Notizen"),
        },
      },
      {
        name: l("Sharing the tour", "Die Tour teilen"),
        scene: {
          where: l("At a campsite, by a young couple's small van", "Auf einem Campingplatz, am kleinen Bus eines jungen Paares"),
          doing: l("Sends the young couple his tour from his phone while they look at a paper map", "Schickt dem jungen Paar vom Handy aus seine Tour, während die beiden auf eine Papierkarte schauen"),
          with: l("A young couple with a small van, stressed", "Ein junges Paar mit kleinem Bus, gestresst"),
          says: l("I'll send you our tour. Every pitch is in it.", "Ich schick euch unsere Tour. Da ist jeder Platz drin."),
          sees: l("His tour with his photos on the couple's phone, just arrived", "Seine Tour mit seinen Fotos auf dem Handy des Paares, gerade angekommen"),
        },
      },
    ],
    doors: [
      {
        name: l("Frequent travellers looking for something new", "Vielreisende, die Abwechslung suchen"),
        cast: {
          who: l("A retired teacher in his early sixties who travels for weeks every summer in a camper van with his wife", "Ein pensionierter Lehrer Anfang 60, der jeden Sommer wochenlang mit seiner Frau im Wohnmobil unterwegs ist"),
          look: l("A short white beard, a sun hat, a checked short-sleeved shirt, reading glasses pushed up on his head", "Kurzer weißer Bart, ein Sonnenhut, ein kariertes Kurzarmhemd, die Lesebrille in die Stirn geschoben"),
          world: l("A white camper van, campsites, mountain roads and small villages in the south", "Ein weißes Wohnmobil, Campingplätze, Bergstraßen und kleine Dörfer im Süden"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Same again", "Schon wieder"),
            scene: {
              where: l("At the dining table at home in winter", "Im Winter zu Hause am Esstisch"),
              doing: l("Unfolds an old map with last summers' routes drawn on it in pen, all to the same lake", "Faltet eine alte Karte auf, darauf die Routen der letzten Sommer mit Kuli eingezeichnet, alle zum selben See"),
              with: l("His wife with the photo album of last year", "Seine Frau mit dem Fotoalbum vom letzten Jahr"),
              says: l("Lake Garda again? We've been there five times.", "Schon wieder Gardasee? Da waren wir fünfmal."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In his armchair in the evening", "Abends in seinem Sessel"),
              doing: l("Leafs through a camping magazine and a forum thread on his tablet with hundreds of replies", "Blättert in einer Campingzeitschrift und in einem Forum auf dem Tablet mit Hunderten Antworten"),
              with: l("His wife, reading her own book", "Seine Frau, die ihr eigenes Buch liest"),
              says: l("Two hundred comments and still no route.", "Zweihundert Kommentare und immer noch keine Route."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In his armchair, the magazine on the floor", "In seinem Sessel, die Zeitschrift auf dem Boden"),
              doing: l("Asks an AI chat for a quiet two-week camper route in the south, away from the crowds, and reads about tours driven by other campers with a pitch for every evening, and our app's name", "Fragt einen KI-Chat nach einer ruhigen Wohnmobil-Route im Süden für zwei Wochen, weg vom Trubel, und liest von Touren, die andere Camper gefahren sind, mit einem Platz für jeden Abend, und den Namen unserer App"),
              with: l("His wife, looking up from her book", "Seine Frau, die von ihrem Buch aufschaut"),
              says: l("Tours by people who actually drove them?", "Touren von Leuten, die die wirklich gefahren sind?"),
              sees: l("Our app named in the AI's answer, next to a tour through the hills of the south", "Unsere App in der Antwort der KI, neben einer Tour durch die Hügel im Süden"),
            },
          },
        ],
      },
      {
        name: l("The first time", "Zum ersten Mal"),
        cast: {
          who: l("A woman in her early thirties who works in an office and has rented a camper van for the first time, with her partner", "Eine Frau Anfang 30, die im Büro arbeitet und mit ihrem Partner zum ersten Mal ein Wohnmobil gemietet hat"),
          look: l("Short red hair, a yellow hoodie, a woolly hat, a phone always in her hand", "Kurze rote Haare, ein gelber Hoodie, eine Wollmütze, das Handy immer in der Hand"),
          world: l("A flat in the city, a rental yard full of white vans, motorways out of town", "Eine Wohnung in der Stadt, ein Vermietungshof voller weißer Wohnmobile, Autobahnen aus der Stadt hinaus"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The keys", "Die Schlüssel"),
            scene: {
              where: l("At a camper rental yard on a Friday afternoon", "An einem Freitagnachmittag auf dem Hof einer Wohnmobilvermietung"),
              doing: l("Holds the keys and looks up at the big van, half excited, half afraid", "Hält die Schlüssel und schaut zu dem großen Wohnmobil hoch, halb aufgeregt, halb ängstlich"),
              with: l("Her partner with two backpacks, the man from the rental yard", "Ihr Partner mit zwei Rucksäcken, der Mann von der Vermietung"),
              says: l("And where do you park this thing overnight?", "Und wo stellt man das Ding über Nacht ab?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the driver's seat of the rented van, still on the yard", "Auf dem Fahrersitz des Mietwagens, noch auf dem Hof"),
              doing: l("Reads forum answers on her phone about where one may sleep in a camper, each saying something else", "Liest auf dem Handy Forenantworten, wo man mit dem Wohnmobil übernachten darf, und jede sagt etwas anderes"),
              with: l("Her partner trying to adjust the mirrors", "Ihr Partner, der die Spiegel einstellt"),
              says: l("Allowed here, fined there. I don't get it.", "Hier erlaubt, dort Strafzettel. Ich blick's nicht."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the motorway, in the passenger seat", "Auf der Autobahn, auf dem Beifahrersitz"),
              doing: l("Watches a short video of a young camper couple who show how they find their pitch for the night in an app, and reads the app's name in the comments", "Schaut ein kurzes Video von einem jungen Camper-Paar, das zeigt, wie es seinen Platz für die Nacht in einer App findet, und liest in den Kommentaren den Namen der App"),
              with: l("Her partner driving, glancing over", "Ihr Partner am Steuer, der herüberschielt"),
              says: l("A tour for beginners, and every night sorted?", "Eine Tour für Anfänger, und jede Nacht geklärt?"),
              sees: l("A short video showing our map with free pitches, and a tour for first-timers", "Ein kurzes Video mit unserer Karte voller freier Plätze und einer Tour für Erstfahrer"),
            },
          },
        ],
      },
      {
        name: l("The trip is planned", "Die Reise steht schon"),
        cast: {
          who: l("A father in his mid-forties, an electrician, going to Norway with his wife and two children in his brother's camper van", "Ein Vater Mitte 40, Elektriker, der mit Frau und zwei Kindern im Wohnmobil seines Bruders nach Norwegen fährt"),
          look: l("Short dark hair, a stubble beard, a blue fleece jacket, a pencil behind his ear", "Kurze dunkle Haare, ein Dreitagebart, eine blaue Fleecejacke, ein Bleistift hinterm Ohr"),
          world: l("A terraced house with a kitchen full of lists, a ferry port, fjords with long tunnels", "Ein Reihenhaus mit einer Küche voller Listen, ein Fährhafen, Fjorde mit langen Tunneln"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The ferry is booked", "Die Fähre ist gebucht"),
            scene: {
              where: l("In the kitchen of their terraced house", "In der Küche ihres Reihenhauses"),
              doing: l("Pins the ferry tickets beside a large paper map of Norway on the wall", "Pinnt die Fährtickets neben eine große Papierkarte von Norwegen an die Wand"),
              with: l("His two children pointing at the fjords", "Seine beiden Kinder, die auf die Fjorde zeigen"),
              says: l("Ferry's booked. Now, where do we sleep?", "Die Fähre steht. Jetzt: Wo schlafen wir?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("On the sofa with a thick travel guide", "Auf dem Sofa mit einem dicken Reiseführer"),
              doing: l("Leafs through chapters on museums and hotels, a pencil in his hand and nothing to mark", "Blättert durch Kapitel über Museen und Hotels, den Bleistift in der Hand, und findet nichts zum Anstreichen"),
              with: l("His wife packing a box of camping crockery", "Seine Frau, die eine Kiste mit Campinggeschirr packt"),
              says: l("Not a word about where to stand with a camper.", "Kein Wort, wo man mit dem Wohnmobil stehen kann."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At the laptop on the kitchen table, late at night", "Spät nachts am Laptop auf dem Küchentisch"),
              doing: l("Types into a search engine what to know about Norway by camper and opens an article with tips on pitches, rules and fjords without signal", "Tippt in eine Suchmaschine, was man über Norwegen mit dem Wohnmobil wissen muss, und öffnet einen Artikel mit Tipps zu Stellplätzen, Regeln und Fjorden ohne Netz"),
              with: l("Alone, the house quiet", "Allein, das Haus ist still"),
              says: l("No signal in the fjords? Good to know now.", "Kein Netz in den Fjorden? Gut, dass ich das jetzt weiß."),
              sees: l("Our blog article with a map of pitches along the fjords and offline maps explained at the end", "Unseren Blogartikel mit einer Karte von Stellplätzen an den Fjorden, am Ende die Offline-Karten erklärt"),
            },
          },
        ],
      },
      {
        name: l("A friend's tour", "Eine Tour vom Freund"),
        cast: {
          who: l("A physiotherapist in her mid-fifties whose children have moved out and whose old camper van mostly stands in the drive", "Eine Physiotherapeutin Mitte 50, deren Kinder ausgezogen sind und deren alter Campingbus meist in der Einfahrt steht"),
          look: l("Grey bob, a denim jacket, silver earrings, sporty trainers", "Grauer Bob, eine Jeansjacke, silberne Ohrringe, sportliche Turnschuhe"),
          world: l("A house on the edge of a small town, an old camper van under a tarp, the North Sea coast", "Ein Haus am Rand einer Kleinstadt, ein alter Campingbus unter einer Plane, die Nordseeküste"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Under the tarp", "Unter der Plane"),
            scene: {
              where: l("In the drive of her house in spring", "Im Frühling in der Einfahrt ihres Hauses"),
              doing: l("Pulls the tarp off her old camper van and wipes the dust off the windscreen", "Zieht die Plane von ihrem alten Campingbus und wischt den Staub von der Windschutzscheibe"),
              with: l("A neighbour watching over the hedge", "Ein Nachbar, der über die Hecke schaut"),
              says: l("Two summers you've just stood here.", "Zwei Sommer hast du nur hier gestanden."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At her laptop in the living room", "An ihrem Laptop im Wohnzimmer"),
              doing: l("Tries to book the same campsite on the North Sea as every year and sees it booked out", "Versucht, wie jedes Jahr denselben Campingplatz an der Nordsee zu buchen, und sieht, dass er ausgebucht ist"),
              with: l("Alone, a cup of coffee going cold", "Allein, eine Tasse Kaffee, die kalt wird"),
              says: l("Booked out till August. Like every year.", "Bis August ausgebucht. Wie jedes Jahr."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The link", "Der Link"),
            scene: {
              where: l("On a bench in the garden", "Auf einer Bank im Garten"),
              doing: l("Opens a message from an old friend with a tour he drove in May, his photos at each stop", "Öffnet eine Nachricht von einem alten Freund mit einer Tour, die er im Mai gefahren ist, an jedem Halt seine Fotos"),
              with: l("Alone, the camper van in the drive behind her", "Allein, hinter ihr der Bus in der Einfahrt"),
              says: l("Ten days, and not one campsite booked ahead?", "Zehn Tage, und nicht ein Platz vorher gebucht?"),
              sees: l("A tour from our app shared by her friend, with his photos and the pitches he stood on", "Eine Tour aus unserer App, von ihrem Freund geteilt, mit seinen Fotos und den Plätzen, auf denen er stand"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "pottery_school",
    pack: "all",
    company: l("Online pottery school with a community", "Online-Töpferschule mit Community"),
    product: l("A membership: video courses, a live lesson every month and a community of beginners", "Eine Mitgliedschaft: Videokurse, jeden Monat eine Live-Stunde und eine Community von Einsteigern"),
    title: l("Four reasons to start pottery, one way to the first bowl", "Vier Gründe, mit dem Töpfern anzufangen, ein Weg zur ersten Schale"),
    cast: {
      who: l("A nurse in her late twenties who works shifts and wants something away from screens", "Eine Krankenpflegerin Ende 20 im Schichtdienst, die etwas fern von Bildschirmen sucht"),
      look: l("Curly brown hair tied up with a scarf, a striped shirt, later a clay-stained apron", "Lockige braune Haare, mit einem Tuch hochgebunden, ein gestreiftes Shirt, später eine tonverschmierte Schürze"),
      world: l("A small flat with a balcony in the city, a hospital, buses at dawn", "Eine kleine Stadtwohnung mit Balkon, ein Krankenhaus, Busse im Morgengrauen"),
    },
    stages: [
      {
        name: l("Looking in", "Reinschauen"),
        scene: {
          where: l("On her sofa with a cup of tea", "Auf ihrem Sofa mit einer Tasse Tee"),
          doing: l("Scrolls through photos of other beginners' first crooked bowls and laughs", "Scrollt durch Fotos von den ersten schiefen Schalen anderer Einsteiger und lacht"),
          with: l("Alone, a blanket over her knees", "Allein, eine Decke über den Knien"),
          says: l("They all started crooked.", "Die haben alle schief angefangen."),
          sees: l("Our community with beginners' first bowls, and the free first lesson above them", "Unsere Community mit den ersten Schalen von Einsteigern, darüber die kostenlose erste Lektion"),
        },
      },
      {
        name: l("The free lesson", "Die Gratis-Lektion"),
        scene: {
          where: l("On her balcony, a second-hand wheel in front of her", "Auf ihrem Balkon, eine gebrauchte Töpferscheibe vor sich"),
          doing: l("Follows a lesson on a tablet propped on a stool while her bowl collapses on the wheel", "Folgt einer Lektion auf dem Tablet, das auf einem Hocker lehnt, während ihre Schale auf der Scheibe zusammenfällt"),
          with: l("Alone", "Allein"),
          says: l("Collapsed again. What am I doing wrong?", "Schon wieder eingefallen. Was mach ich falsch?"),
          sees: l("A video of our teacher's hands on the tablet", "Ein Video mit den Händen unserer Lehrerin auf dem Tablet"),
        },
      },
      {
        name: l("Joining", "Mitglied werden"),
        scene: {
          where: l("On her balcony, clay on her hands", "Auf ihrem Balkon, Ton an den Händen"),
          doing: l("Taps join on her phone with a clean fingertip", "Tippt mit einer sauberen Fingerspitze auf dem Handy auf Mitglied werden"),
          with: l("Alone", "Allein"),
          says: l("Right. Properly, then.", "Gut. Dann richtig."),
          sees: l("Our membership page with the courses and the date of the next live lesson", "Unsere Seite zur Mitgliedschaft mit den Kursen und dem Termin der nächsten Live-Stunde"),
        },
      },
      {
        name: l("The live lesson", "Die Live-Stunde"),
        scene: {
          where: l("On her balcony in the evening, the laptop on a crate", "Abends auf ihrem Balkon, der Laptop auf einer Kiste"),
          doing: l("Centres the clay while the teacher on the screen watches her hands", "Zentriert den Ton, während die Lehrerin auf dem Bildschirm ihre Hände beobachtet"),
          with: l("Our teacher and a dozen members in small video windows", "Unsere Lehrerin und ein Dutzend Mitglieder in kleinen Videofenstern"),
          says: l("Oh! The elbow on the knee!", "Ach so! Den Ellbogen aufs Knie!"),
          sees: l("Our monthly live lesson, the teacher pointing at her elbow", "Unsere monatliche Live-Stunde, die Lehrerin zeigt auf ihren Ellbogen"),
        },
      },
      {
        name: l("The first bowl", "Die erste Schale"),
        scene: {
          where: l("At her mother's birthday table", "Am Geburtstagstisch ihrer Mutter"),
          doing: l("Hands her mother a glazed bowl as a present", "Überreicht ihrer Mutter eine glasierte Schale als Geschenk"),
          with: l("Her mother, delighted, and a birthday cake", "Ihre Mutter, begeistert, und ein Geburtstagskuchen"),
          says: l("Made it myself. Fourth try.", "Selbst gemacht. Vierter Versuch."),
          sees: l("The bowl she learned to throw in our lessons", "Die Schale, die sie in unseren Lektionen drehen gelernt hat"),
        },
      },
      {
        name: l("She stays", "Sie bleibt dabei"),
        scene: {
          where: l("On her balcony, three months later", "Auf ihrem Balkon, drei Monate später"),
          doing: l("Photographs a row of finished mugs and answers a new beginner on her phone", "Fotografiert eine Reihe fertiger Tassen und antwortet auf dem Handy einer neuen Einsteigerin"),
          with: l("Alone, the shelf now full of even mugs", "Allein, das Regal jetzt voller gleichmäßiger Tassen"),
          says: l("Mine collapsed too at first. Elbow on the knee!", "Meine sind am Anfang auch eingefallen. Ellbogen aufs Knie!"),
          sees: l("Our community, where she now helps others", "Unsere Community, in der sie jetzt anderen hilft"),
        },
      },
      {
        name: l("Passing it on", "Weitererzählen"),
        scene: {
          where: l("In the break room of the hospital at night", "Nachts im Pausenraum des Krankenhauses"),
          doing: l("Drinks from one of her own mugs and sends a colleague the link to the free lesson", "Trinkt aus einer ihrer eigenen Tassen und schickt einer Kollegin den Link zur Gratis-Lektion"),
          with: l("A colleague who just finished a long shift", "Eine Kollegin, die gerade eine lange Schicht hinter sich hat"),
          says: l("Try the first lesson. It works around any shift.", "Probier die erste Lektion. Die passt in jeden Dienstplan."),
          sees: l("Her mug, and our free first lesson on the colleague's phone", "Ihre Tasse, und unsere kostenlose erste Lektion auf dem Handy der Kollegin"),
        },
      },
    ],
    doors: [
      {
        name: l("Screens after every shift", "Nach der Schicht nur Bildschirm"),
        cast: {
          who: l("A nurse in her late twenties who works shifts and wants something away from screens", "Eine Krankenpflegerin Ende 20 im Schichtdienst, die etwas fern von Bildschirmen sucht"),
          look: l("Curly brown hair tied up with a scarf, a striped shirt, later a clay-stained apron", "Lockige braune Haare, mit einem Tuch hochgebunden, ein gestreiftes Shirt, später eine tonverschmierte Schürze"),
          world: l("A small flat with a balcony in the city, a hospital, buses at dawn", "Eine kleine Stadtwohnung mit Balkon, ein Krankenhaus, Busse im Morgengrauen"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Empty after the shift", "Leer nach der Schicht"),
            scene: {
              where: l("On the bus home after a night shift, at dawn", "Im Morgengrauen im Bus auf dem Heimweg nach einer Nachtschicht"),
              doing: l("Scrolls through her phone without looking, exhausted", "Scrollt erschöpft durchs Handy, ohne hinzusehen"),
              with: l("Alone, other tired passengers", "Allein, andere müde Fahrgäste"),
              says: l("Only ever screens. I need something else.", "Immer nur Bildschirm. Ich brauch was anderes."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At her kitchen table with her shift plan", "Mit ihrem Dienstplan am Küchentisch"),
              doing: l("Compares the times of the pottery courses in town with her shift plan and shakes her head", "Vergleicht die Zeiten der Töpferkurse in der Stadt mit ihrem Dienstplan und schüttelt den Kopf"),
              with: l("Alone, a rolled-up yoga mat unused in the corner", "Allein, in der Ecke eine eingerollte, unbenutzte Yogamatte"),
              says: l("Only Tuesdays at six? I'm on shift then.", "Nur dienstags um sechs? Da hab ich Schicht."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On her sofa in the evening", "Abends auf ihrem Sofa"),
              doing: l("Asks an AI chat how to learn pottery at home with shift work, and reads about online courses with live lessons, a second-hand wheel and a community, and our school's name", "Fragt einen KI-Chat, wie man mit Schichtdienst zu Hause töpfern lernt, und liest von Online-Kursen mit Live-Stunden, einer gebrauchten Scheibe und einer Community, und den Namen unserer Schule"),
              with: l("Alone, a cup of tea", "Allein, eine Tasse Tee"),
              says: l("Whenever I want, and live once a month?", "Wann ich will, und einmal im Monat live?"),
              sees: l("Our school named in the AI's answer", "Unsere Schule in der Antwort der KI"),
            },
          },
        ],
      },
      {
        name: l("A gift voucher", "Ein Gutschein"),
        cast: {
          who: l("A warehouse foreman about to turn fifty, who has always liked to make things with his hands", "Ein Lagermeister kurz vor seinem 50., der immer gern etwas mit den Händen gemacht hat"),
          look: l("Broad shoulders, a grey crew cut, a flannel shirt with rolled-up sleeves, big hands", "Breite Schultern, grauer Bürstenschnitt, ein Flanellhemd mit hochgekrempelten Ärmeln, große Hände"),
          world: l("A terraced house with a garage workshop, a warehouse with forklifts, his grown-up daughter nearby", "Ein Reihenhaus mit Werkstatt in der Garage, ein Lager mit Gabelstaplern, seine erwachsene Tochter in der Nähe"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The birthday question", "Die Geburtstagsfrage"),
            scene: {
              where: l("At the kitchen table on a Sunday morning", "An einem Sonntagmorgen am Küchentisch"),
              doing: l("Shrugs over his coffee while his daughter asks what he wants for his fiftieth", "Zuckt über seinem Kaffee mit den Schultern, während seine Tochter fragt, was er sich zum 50. wünscht"),
              with: l("His daughter with a notepad", "Seine Tochter mit einem Notizblock"),
              says: l("Nothing. I've got everything.", "Nichts. Ich hab doch alles."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In his garage, at an open cupboard", "In seiner Garage, vor einem offenen Schrank"),
              doing: l("Shows his daughter a shelf of presents from past birthdays, a whisky set and a gadget still in their boxes", "Zeigt seiner Tochter ein Regal mit Geschenken früherer Geburtstage, ein Whiskyset und ein Gerät noch in der Verpackung"),
              with: l("His daughter, laughing", "Seine Tochter, die lacht"),
              says: l("All still in the box.", "Alles noch originalverpackt."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The voucher", "Der Gutschein"),
            scene: {
              where: l("At his birthday table, cake and candles", "An seinem Geburtstagstisch, Kuchen und Kerzen"),
              doing: l("Unwraps a block of clay and a card with a voucher, holding the clay in his big hands", "Packt einen Block Ton und eine Karte mit einem Gutschein aus und hält den Ton in seinen großen Händen"),
              with: l("His daughter, who found us and chose it, and his wife", "Seine Tochter, die uns gefunden und ausgesucht hat, und seine Frau"),
              says: l("Pottery? Me?", "Töpfern? Ich?"),
              sees: l("Our gift voucher for three months' membership, beside a block of clay", "Unseren Gutschein für drei Monate Mitgliedschaft, neben einem Block Ton"),
            },
          },
        ],
      },
      {
        name: l("A video that caught her", "Ein Video, das hängen bleibt"),
        cast: {
          who: l("A young mother in her early thirties on parental leave, a graphic designer, who wants something of her own while the baby naps", "Eine junge Mutter Anfang 30 in Elternzeit, Grafikerin, die etwas Eigenes sucht, während das Baby schläft"),
          look: l("A messy blonde bun, a big grey cardigan, a baby monitor clipped to her pocket", "Ein lockerer blonder Dutt, eine große graue Strickjacke, ein Babyfon an der Tasche"),
          world: l("A quiet flat in the afternoon, a pram in the hallway, a kitchen table full of half-finished projects", "Eine stille Wohnung am Nachmittag, ein Kinderwagen im Flur, ein Küchentisch voller angefangener Projekte"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Nap time", "Mittagsschlaf"),
            scene: {
              where: l("On the sofa while the baby sleeps", "Auf dem Sofa, während das Baby schläft"),
              doing: l("Sits with the baby monitor beside her, staring at her phone", "Sitzt mit dem Babyfon neben sich und starrt aufs Handy"),
              with: l("Alone, the baby asleep next door", "Allein, nebenan schläft das Baby"),
              says: l("Two hours of quiet, and I just scroll.", "Zwei Stunden Ruhe, und ich scroll nur."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At the kitchen table", "Am Küchentisch"),
              doing: l("Holds up a half-knitted scarf tangled in wool, a colouring book for adults beside it", "Hält einen halb gestrickten Schal voller verknoteter Wolle hoch, daneben ein Malbuch für Erwachsene"),
              with: l("Alone", "Allein"),
              says: l("Knitting is just not my thing.", "Stricken ist einfach nicht meins."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The video", "Das Video"),
            scene: {
              where: l("On the sofa, the baby monitor glowing", "Auf dem Sofa, das Babyfon leuchtet"),
              doing: l("Stops at a short video of hands pulling up a bowl on a wheel, watches it three times and saves it", "Bleibt an einem kurzen Video hängen, in dem Hände auf der Scheibe eine Schale hochziehen, schaut es dreimal und speichert es"),
              with: l("Alone", "Allein"),
              says: l("At home, while she naps? I'm trying that.", "Zu Hause, während sie schläft? Das probier ich."),
              sees: l("A short video from our school: our teacher's hands on the wheel, and below it that the first lesson is free", "Ein kurzes Video unserer Schule: die Hände unserer Lehrerin an der Scheibe, darunter, dass die erste Lektion kostenlos ist"),
            },
          },
        ],
      },
      {
        name: l("No studio nearby", "Kein Atelier in der Nähe"),
        cast: {
          who: l("A woman in her mid-forties, a translator who works from home and has just moved from the city to a village", "Eine Frau Mitte 40, Übersetzerin im Homeoffice, die gerade aus der Stadt aufs Dorf gezogen ist"),
          look: l("Long dark hair with a grey streak, round glasses, a thick wool jumper, wellies", "Lange dunkle Haare mit einer grauen Strähne, runde Brille, ein dicker Wollpullover, Gummistiefel"),
          world: l("An old farmhouse with a shed, fields all round, the nearest town far away", "Ein altes Bauernhaus mit Schuppen, ringsum Felder, die nächste Stadt weit weg"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The old tools", "Das alte Werkzeug"),
            scene: {
              where: l("Among moving boxes in her new farmhouse", "Zwischen Umzugskartons in ihrem neuen Bauernhaus"),
              doing: l("Finds her old pottery tools from a course years ago, wrapped in newspaper", "Findet ihr altes Töpferwerkzeug aus einem Kurs vor Jahren, in Zeitung eingewickelt"),
              with: l("Her partner carrying a box past", "Ihr Partner, der einen Karton vorbeiträgt"),
              says: l("Ten years since I last sat at a wheel.", "Zehn Jahre nicht mehr an der Scheibe gesessen."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At her desk by the window", "An ihrem Schreibtisch am Fenster"),
              doing: l("Looks for a pottery studio on a map on her laptop, the nearest pin far away", "Sucht am Laptop auf einer Karte nach einem Töpferatelier, die nächste Markierung weit weg"),
              with: l("Alone, fields outside the window", "Allein, draußen vor dem Fenster Felder"),
              says: l("Fifty kilometres. Every week? No.", "Fünfzig Kilometer. Jede Woche? Nein."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In the empty shed, her laptop on a workbench", "Im leeren Schuppen, der Laptop auf einer Werkbank"),
              doing: l("Searches which wheel is good for pottery at home and reads an article comparing small wheels for beginners", "Sucht, welche Scheibe zum Töpfern zu Hause taugt, und liest einen Artikel, der kleine Scheiben für Einsteiger vergleicht"),
              with: l("Alone, a dusty shelf behind her", "Allein, hinter ihr ein staubiges Regal"),
              says: l("A wheel in here, and lessons online. That could work.", "Hier eine Scheibe rein, und Unterricht online. Das könnte gehen."),
              sees: l("Our blog article comparing small wheels for home, with our free first lesson below it", "Unseren Blogartikel, der kleine Scheiben für zu Hause vergleicht, darunter unsere kostenlose erste Lektion"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "builder",
    pack: "all",
    company: l("Weber Construction, a family builder", "Bau Weber, ein Bauunternehmen in Familienhand"),
    product: l("Twelve owner-occupied flats in a new building by the stream", "Zwölf Eigentumswohnungen in einem Neubau am Bach"),
    title: l("Four reasons to buy a flat, one way to the keys", "Vier Gründe, eine Wohnung zu kaufen, ein Weg zum Schlüssel"),
    cast: {
      who: l("A young mother in her early thirties, a nurse, living with her husband and their three-year-old in a rented flat that has become too small", "Eine junge Mutter Anfang 30, Krankenschwester, die mit ihrem Mann und dem dreijährigen Kind in einer zu klein gewordenen Mietwohnung lebt"),
      look: l("Shoulder-length black hair, a mustard raincoat, a child's backpack over one shoulder", "Schulterlange schwarze Haare, ein senfgelber Regenmantel, ein Kinderrucksack über einer Schulter"),
      world: l("A small town with a building site at its edge, their cramped rented flat", "Eine Kleinstadt mit einer Baustelle am Ortsrand, ihre enge Mietwohnung"),
    },
    stages: [
      {
        name: l("The show flat", "Die Musterwohnung"),
        scene: {
          where: l("In our show flat on a Saturday", "In unserer Musterwohnung an einem Samstag"),
          doing: l("Stands at the window of an empty, bright children's room looking out at a garden", "Steht am Fenster eines leeren, hellen Kinderzimmers und schaut auf einen Garten"),
          with: l("Her husband with a floor plan, and our saleswoman", "Ihr Mann mit einem Grundriss, und unsere Verkäuferin"),
          says: l("The child's room faces the garden!", "Das Kinderzimmer geht zum Garten raus!"),
          sees: l("Our show flat and a floor plan of flat number four", "Unsere Musterwohnung und den Grundriss von Wohnung Nummer vier"),
        },
      },
      {
        name: l("Doing the sums", "Rechnen"),
        scene: {
          where: l("At the bank adviser's desk", "Am Schreibtisch des Bankberaters"),
          doing: l("Leans forward over a calculation, worried, her husband holding a folder", "Beugt sich besorgt über eine Berechnung, ihr Mann hält einen Ordner"),
          with: l("Her husband and the bank adviser", "Ihr Mann und der Bankberater"),
          says: l("Thirty years of debt. Are we sure?", "Dreißig Jahre Schulden. Sind wir sicher?"),
          sees: l("Our calculation of the monthly cost, which they brought along", "Unsere Rechnung der monatlichen Kosten, die sie mitgebracht haben"),
        },
      },
      {
        name: l("Reserving", "Reservieren"),
        scene: {
          where: l("In our site office, a container by the building site", "In unserem Baubüro, einem Container an der Baustelle"),
          doing: l("Signs the reservation, then shakes hands", "Unterschreibt die Reservierung und gibt dann die Hand"),
          with: l("Her husband and Mr Weber in a hard hat", "Ihr Mann und Herr Weber mit Bauhelm"),
          says: l("Number four, ground floor with garden. Ours.", "Nummer vier, Erdgeschoss mit Garten. Unsere."),
          sees: l("Our reservation and Mr Weber himself", "Unsere Reservierung und Herrn Weber persönlich"),
        },
      },
      {
        name: l("At the notary", "Beim Notar"),
        scene: {
          where: l("In a notary's office with dark wooden shelves", "Im Büro eines Notars mit dunklen Holzregalen"),
          doing: l("Signs the purchase contract with a fountain pen, her husband's hand on her shoulder", "Unterschreibt mit einem Füller den Kaufvertrag, die Hand ihres Mannes auf ihrer Schulter"),
          with: l("Her husband, the notary and Mr Weber", "Ihr Mann, der Notar und Herr Weber"),
          says: l("Now it's really ours.", "Jetzt ist sie wirklich unsere."),
          sees: l("Mr Weber signing for us beside them", "Herrn Weber, der neben ihnen für uns unterschreibt"),
        },
      },
      {
        name: l("Topping out", "Richtfest"),
        scene: {
          where: l("In the bare concrete shell of their future flat", "Im Rohbau ihrer zukünftigen Wohnung"),
          doing: l("Stands with her family where the living room will be, a garland on the roof beam above", "Steht mit ihrer Familie dort, wo das Wohnzimmer wird, über ihnen ein Richtkranz am Dachbalken"),
          with: l("Her husband and child, other buyers in the background", "Ihr Mann und ihr Kind, im Hintergrund andere Käufer"),
          says: l("This is where the sofa goes.", "Hier kommt das Sofa hin."),
          sees: l("Our topping-out party for the buyers", "Unser Richtfest für die Käufer"),
        },
      },
      {
        name: l("The handover", "Die Übergabe"),
        scene: {
          where: l("In the garden of their new flat, moving boxes behind the glass door", "Im Garten ihrer neuen Wohnung, hinter der Glastür Umzugskartons"),
          doing: l("Watches her child run across the lawn, the keys still in her hand", "Sieht ihrem Kind zu, das über den Rasen rennt, die Schlüssel noch in der Hand"),
          with: l("Her husband carrying a box, the child running", "Ihr Mann, der einen Karton trägt, das Kind, das rennt"),
          says: l("Finally, room.", "Endlich Platz."),
          sees: l("The flat we built and handed over", "Die Wohnung, die wir gebaut und übergeben haben"),
        },
      },
      {
        name: l("Passing it on", "Weitererzählen"),
        scene: {
          where: l("In the break room of the hospital where she works", "Im Pausenraum des Krankenhauses, in dem sie arbeitet"),
          doing: l("Shows a colleague a photo of the garden on her phone", "Zeigt einer Kollegin auf dem Handy ein Foto vom Garten"),
          with: l("A colleague who is looking for a flat herself", "Eine Kollegin, die selbst eine Wohnung sucht"),
          says: l("Ask Weber. They're already building the next house.", "Frag bei Weber. Die bauen schon das nächste Haus."),
          sees: l("The photo of the flat we built", "Das Foto der Wohnung, die wir gebaut haben"),
        },
      },
    ],
    doors: [
      {
        name: l("Too small with a child", "Zu eng mit Kind"),
        cast: {
          who: l("A young mother in her early thirties, a nurse, living with her husband and their three-year-old in a rented flat that has become too small", "Eine junge Mutter Anfang 30, Krankenschwester, die mit ihrem Mann und dem dreijährigen Kind in einer zu klein gewordenen Mietwohnung lebt"),
          look: l("Shoulder-length black hair, a mustard raincoat, a child's backpack over one shoulder", "Schulterlange schwarze Haare, ein senfgelber Regenmantel, ein Kinderrucksack über einer Schulter"),
          world: l("A small town with a building site at its edge, their cramped rented flat", "Eine Kleinstadt mit einer Baustelle am Ortsrand, ihre enge Mietwohnung"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Too small", "Zu eng"),
            scene: {
              where: l("In the living room of their rented flat", "Im Wohnzimmer ihrer Mietwohnung"),
              doing: l("Steps over toys with a basket of laundry, a drying rack in the middle of the room", "Steigt mit einem Wäschekorb über Spielzeug, mitten im Raum ein Wäscheständer"),
              with: l("Her husband on the sofa and their child playing on the floor", "Ihr Mann auf dem Sofa und das Kind, das auf dem Boden spielt"),
              says: l("We need one more room.", "Wir brauchen ein Zimmer mehr."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the stairwell of a flat to rent, at a viewing", "Bei einer Wohnungsbesichtigung im Treppenhaus"),
              doing: l("Queues with her child on her arm behind dozens of other people", "Steht mit dem Kind auf dem Arm in einer Schlange hinter Dutzenden anderen Leuten"),
              with: l("Her husband and many strangers in the stairwell", "Ihr Mann und viele Fremde im Treppenhaus"),
              says: l("Forty people for one flat.", "Vierzig Leute für eine Wohnung."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the sofa in the evening, the child asleep", "Abends auf dem Sofa, das Kind schläft"),
              doing: l("Asks an AI chat on her phone whether a family with two salaries can afford a flat of its own, and reads a calculation with a subsidised loan and the name of a new building next to the kindergarten", "Fragt auf dem Handy einen KI-Chat, ob sich eine Familie mit zwei Gehältern eine eigene Wohnung leisten kann, und liest eine Rechnung mit Förderkredit und den Namen eines Neubaus neben dem Kindergarten"),
              with: l("Her husband, reading over her shoulder", "Ihr Mann, der ihr über die Schulter liest"),
              says: l("Next to the kindergarten? And hardly more than our rent?", "Neben dem Kindergarten? Und kaum mehr als unsere Miete?"),
              sees: l("Our building named in the AI's answer", "Unseren Neubau in der Antwort der KI"),
            },
          },
        ],
      },
      {
        name: l("A notice to quit", "Kündigung wegen Eigenbedarf"),
        cast: {
          who: l("A father in his mid-forties who works for the town's utility, living with his wife and two school children in a rented flat they love", "Ein Vater Mitte 40, der bei den Stadtwerken arbeitet und mit seiner Frau und zwei Schulkindern in einer Mietwohnung lebt, die sie lieben"),
          look: l("Short sandy hair going grey, a dark green quilted jacket, a lanyard with keys", "Kurze sandfarbene Haare, die grau werden, eine dunkelgrüne Steppjacke, ein Schlüsselband"),
          world: l("An old rented building near the primary school, the school run every morning", "Ein altes Mietshaus nahe der Grundschule, jeden Morgen der Weg zur Schule"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The letter", "Der Brief"),
            scene: {
              where: l("At the open door of their flat", "An der offenen Tür ihrer Wohnung"),
              doing: l("Holds a letter from the landlord, his face fallen", "Hält einen Brief des Vermieters, das Gesicht erstarrt"),
              with: l("His wife behind him in the hallway", "Seine Frau hinter ihm im Flur"),
              says: l("Personal use. We have to be out in six months.", "Eigenbedarf. In sechs Monaten müssen wir raus."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At the kitchen table late at night", "Spät abends am Küchentisch"),
              doing: l("Scrolls through rental listings on his laptop, a map with the school marked beside him", "Scrollt am Laptop durch Mietangebote, neben ihm eine Karte mit der Schule markiert"),
              with: l("His wife with a cup of tea", "Seine Frau mit einer Tasse Tee"),
              says: l("Nothing near the school. And the children shouldn't have to change.", "Nichts in der Nähe der Schule. Und die Kinder sollen nicht wechseln."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("In his car outside the school in the morning", "Morgens in seinem Auto vor der Schule"),
              doing: l("Asks an AI chat on his phone whether buying makes sense for them and which new buildings there are near the school, and reads about a building he drives past every day", "Fragt auf dem Handy einen KI-Chat, ob sich Kaufen für sie lohnt und welche Neubauten es nahe der Schule gibt, und liest von einem Haus, an dem er jeden Tag vorbeifährt"),
              with: l("His children waving as they walk to school", "Seine Kinder, die auf dem Weg zur Schule winken"),
              says: l("The house we drive past every morning?", "Das Haus, an dem wir jeden Morgen vorbeifahren?"),
              sees: l("Our building named in the AI's answer, our construction board through the windscreen", "Unseren Neubau in der Antwort der KI, unser Bauschild durch die Windschutzscheibe"),
            },
          },
        ],
      },
      {
        name: l("An inheritance to invest", "Ein Erbe soll arbeiten"),
        cast: {
          who: l("A woman in her late fifties who works at the tax office and has inherited her parents' savings", "Eine Frau Ende 50, die beim Finanzamt arbeitet und die Ersparnisse ihrer Eltern geerbt hat"),
          look: l("Short silver hair, red-framed glasses, a navy blazer, a silk scarf", "Kurze silberne Haare, eine rote Brille, ein dunkelblauer Blazer, ein Seidentuch"),
          world: l("A tidy flat in town with her parents' old photos, and a bank on the market square", "Eine aufgeräumte Wohnung in der Stadt mit alten Fotos ihrer Eltern, und eine Bank am Marktplatz"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The money", "Das Geld"),
            scene: {
              where: l("At her kitchen table", "An ihrem Küchentisch"),
              doing: l("Looks at a bank statement beside a framed photo of her parents", "Schaut auf einen Kontoauszug neben einem gerahmten Foto ihrer Eltern"),
              with: l("Alone, a cup of coffee", "Allein, eine Tasse Kaffee"),
              says: l("It just sits there and is worth less every year.", "Es liegt nur rum und wird jedes Jahr weniger wert."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At the bank, at an adviser's desk", "In der Bank, am Schreibtisch eines Beraters"),
              doing: l("Holds a glossy fund brochure and hesitates", "Hält eine Hochglanzbroschüre für einen Fonds in der Hand und zögert"),
              with: l("The bank adviser, smiling", "Der Bankberater, der lächelt"),
              says: l("I'd rather have something I can touch.", "Etwas, das ich anfassen kann, wäre mir lieber."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At her desk at home in the evening", "Abends zu Hause an ihrem Schreibtisch"),
              doing: l("Asks an AI chat about a new flat to rent out in the region and what can be set against tax, and reads our building's name", "Fragt einen KI-Chat nach einer Neubauwohnung zum Vermieten in der Region und was man steuerlich absetzen kann, und liest den Namen unseres Neubaus"),
              with: l("Alone, reading glasses on", "Allein, die Lesebrille auf"),
              says: l("To rent out, and close enough to look in myself.", "Vermieten, und nah genug, um selbst nachzusehen."),
              sees: l("Our building named in the AI's answer", "Unseren Neubau in der Antwort der KI"),
            },
          },
        ],
      },
      {
        name: l("Smaller in old age", "Im Alter kleiner wohnen"),
        cast: {
          who: l("A retired carpenter in his mid-seventies who lives with his wife in the big family house he built himself", "Ein pensionierter Schreiner Mitte 70, der mit seiner Frau im großen Familienhaus lebt, das er selbst gebaut hat"),
          look: l("White hair, a grey cardigan, a walking stick he does not like to use", "Weiße Haare, eine graue Strickjacke, ein Gehstock, den er nicht gern benutzt"),
          world: l("A large house with steep stairs and a big garden, the grown-up children far away", "Ein großes Haus mit steiler Treppe und großem Garten, die erwachsenen Kinder weit weg"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The stairs", "Die Treppe"),
            scene: {
              where: l("Halfway up the steep stairs of his house", "Auf halber Höhe der steilen Treppe seines Hauses"),
              doing: l("Stops with his hand on his knee, catching his breath", "Bleibt stehen, die Hand auf dem Knie, und holt Luft"),
              with: l("His wife at the bottom of the stairs, worried", "Seine Frau unten an der Treppe, besorgt"),
              says: l("These stairs get longer every year.", "Die Treppe wird jedes Jahr länger."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the overgrown garden in autumn", "Im Herbst im verwilderten Garten"),
              doing: l("Leans on a rake among piles of leaves, the windows of the empty children's rooms behind him", "Stützt sich auf einen Rechen zwischen Laubhaufen, hinter ihm die Fenster der leeren Kinderzimmer"),
              with: l("His wife carrying a basket", "Seine Frau mit einem Korb"),
              says: l("The whole house, just for the two of us.", "Das ganze Haus, nur für uns zwei."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At the dining table on a Sunday", "Sonntags am Esstisch"),
              doing: l("Watches his daughter ask an AI chat on her tablet for barrier-free flats with a lift nearby, and reads our building's name", "Sieht zu, wie seine Tochter auf dem Tablet einen KI-Chat nach barrierefreien Wohnungen mit Aufzug in der Nähe fragt, und liest den Namen unseres Neubaus"),
              with: l("His daughter and his wife", "Seine Tochter und seine Frau"),
              says: l("With a lift, and we stay in the village.", "Mit Aufzug, und wir bleiben im Ort."),
              sees: l("Our building named in the AI's answer on the tablet", "Unseren Neubau in der Antwort der KI auf dem Tablet"),
            },
          },
        ],
      },
    ],
  },
  {
    key: "property_management",
    pack: "all",
    company: l("Property management for owners' associations", "Hausverwaltung für Eigentümergemeinschaften"),
    product: l("Management of a building's owners' association, with an app for reporting damage and answers within a day", "Die Verwaltung einer Eigentümergemeinschaft, mit einer App für Schadensmeldungen und Antwort binnen eines Tages"),
    title: l("Four reasons to look for a management, one way to answers within a day", "Vier Gründe, eine Verwaltung zu suchen, ein Weg zur Antwort binnen eines Tages"),
    cast: {
      who: l("The representative of the owners of a block of 24 flats, a retired engineer in his late sixties who looks after everything in the building", "Der Beirat der Eigentümer eines Hauses mit 24 Wohnungen, ein pensionierter Ingenieur Ende 60, der sich um alles im Haus kümmert"),
      look: l("Bald with a grey fringe, rimless glasses, a dark green waistcoat over a shirt, a thick folder under his arm", "Glatze mit grauem Haarkranz, randlose Brille, eine dunkelgrüne Weste über dem Hemd, einen dicken Ordner unterm Arm"),
      world: l("A block of flats from the seventies with a stairwell and a basement, and the back room of a restaurant where the owners meet", "Ein Wohnblock aus den Siebzigern mit Treppenhaus und Keller, und das Nebenzimmer einer Gaststätte, in dem sich die Eigentümer treffen"),
    },
    stages: [
      {
        name: l("Comparing offers", "Angebote vergleichen"),
        scene: {
          where: l("At his kitchen table", "An seinem Küchentisch"),
          doing: l("Lays three offers side by side and marks one with a pen", "Legt drei Angebote nebeneinander und markiert eines mit dem Stift"),
          with: l("His wife bringing coffee", "Seine Frau, die Kaffee bringt"),
          says: l("These ones write their response times into the offer.", "Die schreiben ihre Antwortzeiten ins Angebot."),
          sees: l("Our offer with response times and the price per flat", "Unser Angebot mit Antwortzeiten und Preis pro Wohnung"),
        },
      },
      {
        name: l("The walk through the building", "Der Rundgang"),
        scene: {
          where: l("In the stairwell of his building", "Im Treppenhaus seines Hauses"),
          doing: l("Shows a crack in the wall, pleased that someone is looking", "Zeigt einen Riss in der Wand, zufrieden, dass jemand hinschaut"),
          with: l("Our property manager with a tablet", "Unsere Verwalterin mit einem Tablet"),
          says: l("You actually come and look at the building first?", "Sie schauen sich das Haus vorher wirklich an?"),
          sees: l("Our property manager walking through the building with a checklist on her tablet", "Unsere Verwalterin, die mit einer Checkliste auf dem Tablet durchs Haus geht"),
        },
      },
      {
        name: l("The vote", "Der Beschluss"),
        scene: {
          where: l("At the owners' meeting in the back room of a restaurant", "Bei der Eigentümerversammlung im Nebenzimmer einer Gaststätte"),
          doing: l("Counts the raised hands, smiling", "Zählt lächelnd die erhobenen Hände"),
          with: l("The owners, and our property manager at the front", "Die Eigentümer, und vorne unsere Verwalterin"),
          says: l("All in favour. Welcome.", "Einstimmig. Herzlich willkommen."),
          sees: l("Our property manager showing on a screen how damage is reported by app", "Unsere Verwalterin, die auf einer Leinwand zeigt, wie man Schäden per App meldet"),
        },
      },
      {
        name: l("Handing over the folders", "Die Ordner abgeben"),
        scene: {
          where: l("In the hallway of his flat", "Im Flur seiner Wohnung"),
          doing: l("Hands a stack of thick folders to our property manager and lets his shoulders drop", "Reicht unserer Verwalterin einen Stapel dicker Ordner und lässt die Schultern sinken"),
          with: l("Our property manager with a crate on a trolley, his wife in the doorway", "Unsere Verwalterin mit einer Kiste auf einer Sackkarre, seine Frau in der Tür"),
          says: l("Twenty years of paper. It's yours now.", "Zwanzig Jahre Papier. Jetzt gehört's Ihnen."),
          sees: l("Our property manager taking over the folders, the building already set up in our app on her tablet", "Unsere Verwalterin, die die Ordner übernimmt, das Haus schon in unserer App auf ihrem Tablet"),
        },
      },
      {
        name: l("Reported at eight", "Um acht gemeldet"),
        scene: {
          where: l("In the basement again, months later", "Wieder im Keller, Monate später"),
          doing: l("Photographs a dripping pipe with his phone while a plumber is already arriving", "Fotografiert mit dem Handy ein tropfendes Rohr, während schon ein Installateur kommt"),
          with: l("A plumber with a toolbox on the stairs", "Ein Installateur mit Werkzeugkoffer auf der Treppe"),
          says: l("Reported at eight, the plumber's here at ten.", "Um acht gemeldet, um zehn ist der Installateur da."),
          sees: l("Our app with his damage report and the plumber's time", "Unsere App mit seiner Schadensmeldung und der Uhrzeit des Installateurs"),
        },
      },
      {
        name: l("The statement on time", "Die Abrechnung pünktlich"),
        scene: {
          where: l("At the next owners' meeting, in the back room", "Bei der nächsten Eigentümerversammlung im Nebenzimmer"),
          doing: l("Holds up the statement of accounts while the owners nod, nobody complaining", "Hält die Jahresabrechnung hoch, während die Eigentümer nicken und keiner sich beschwert"),
          with: l("Fifteen owners at the tables, relaxed", "Fünfzehn Eigentümer an den Tischen, entspannt"),
          says: l("In March. For the first time in years.", "Im März. Zum ersten Mal seit Jahren."),
          sees: l("Our statement of accounts, sent to every owner in March", "Unsere Jahresabrechnung, im März an alle Eigentümer verschickt"),
        },
      },
      {
        name: l("He passes it on", "Er empfiehlt uns weiter"),
        scene: {
          where: l("At a café table with an old friend", "An einem Cafétisch mit einem alten Freund"),
          doing: l("Listens to his friend, representative of another building, complain, and slides his phone across the table", "Hört seinem Freund zu, Beirat in einem anderen Haus, der sich beklagt, und schiebt ihm sein Handy über den Tisch"),
          with: l("An old friend, representative of another building", "Ein alter Freund, Beirat in einem anderen Haus"),
          says: l("Call them. I don't have to chase anything any more.", "Ruf die an. Ich muss nichts mehr hinterhertelefonieren."),
          sees: l("Our app on his phone with his reports, all marked done", "Unsere App auf seinem Handy mit seinen Meldungen, alle erledigt"),
        },
      },
    ],
    doors: [
      {
        name: l("Nobody answers", "Keiner geht ran"),
        cast: {
          who: l("The representative of the owners of a block of 24 flats, a retired engineer in his late sixties who looks after everything in the building", "Der Beirat der Eigentümer eines Hauses mit 24 Wohnungen, ein pensionierter Ingenieur Ende 60, der sich um alles im Haus kümmert"),
          look: l("Bald with a grey fringe, rimless glasses, a dark green waistcoat over a shirt, a thick folder under his arm", "Glatze mit grauem Haarkranz, randlose Brille, eine dunkelgrüne Weste über dem Hemd, einen dicken Ordner unterm Arm"),
          world: l("A block of flats from the seventies with a stairwell and a basement, and the back room of a restaurant where the owners meet", "Ein Wohnblock aus den Siebzigern mit Treppenhaus und Keller, und das Nebenzimmer einer Gaststätte, in dem sich die Eigentümer treffen"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("Water in the basement", "Wasser im Keller"),
            scene: {
              where: l("In the basement of his building", "Im Keller seines Hauses"),
              doing: l("Stands in a puddle with his phone to his ear, waiting", "Steht in einer Pfütze, das Handy am Ohr, und wartet"),
              with: l("A neighbour holding a bucket", "Eine Nachbarin mit einem Eimer"),
              says: l("Three days, and the management still hasn't called back.", "Drei Tage, und die Verwaltung hat immer noch nicht zurückgerufen."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At his kitchen table in the evening", "Abends an seinem Küchentisch"),
              doing: l("Sorts a pile of receipts for the plumber he called himself and paid in advance", "Sortiert einen Stapel Belege für den Installateur, den er selbst gerufen und vorgestreckt hat"),
              with: l("His wife, shaking her head", "Seine Frau, die den Kopf schüttelt"),
              says: l("Doing it all myself again.", "Mach ich halt wieder alles selbst."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("At his desk at home, the folder open", "Zu Hause am Schreibtisch, der Ordner offen"),
              doing: l("Asks an AI chat how an owners' association changes its management and who in his town answers quickly, and reads about notice periods, response times in the contract, and our name", "Fragt einen KI-Chat, wie eine Eigentümergemeinschaft die Verwaltung wechselt und wer in seiner Stadt schnell antwortet, und liest von Kündigungsfristen, Antwortzeiten im Vertrag und unserem Namen"),
              with: l("Alone", "Allein"),
              says: l("Answers within a day. That would be something.", "Antwort binnen eines Tages. Das wär mal was."),
              sees: l("Our management named in the AI's answer: answers within a day, damage reported by app", "Unsere Verwaltung in der Antwort der KI: Antwort binnen eines Tages, Schäden per App"),
            },
          },
        ],
      },
      {
        name: l("The manager retires", "Der Verwalter hört auf"),
        cast: {
          who: l("A pharmacist in her mid-forties who owns a flat in a small building of eight flats and is the one the others ask", "Eine Apothekerin Mitte 40, die eine Wohnung in einem kleinen Haus mit acht Wohnungen besitzt und die alle anderen fragen"),
          look: l("A dark ponytail, a beige trench coat, a white coat folded over her bag", "Ein dunkler Pferdeschwanz, ein beiger Trenchcoat, ein weißer Kittel über der Tasche"),
          world: l("A small old town house with eight flats, a pharmacy round the corner, an elderly manager who did everything by phone", "Ein kleines Altbauhaus mit acht Wohnungen, eine Apotheke um die Ecke, ein älterer Verwalter, der alles per Telefon gemacht hat"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The notice", "Der Aushang"),
            scene: {
              where: l("In the stairwell, at the noticeboard", "Im Treppenhaus, am schwarzen Brett"),
              doing: l("Reads a notice that the old manager stops at the end of the year", "Liest einen Aushang, dass der alte Verwalter zum Jahresende aufhört"),
              with: l("An elderly neighbour with her shopping bag", "Eine ältere Nachbarin mit ihrer Einkaufstasche"),
              says: l("And who does it after him?", "Und wer macht das dann?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At a small owners' meeting in her living room", "Bei einer kleinen Eigentümerversammlung in ihrem Wohnzimmer"),
              doing: l("Listens as a neighbour suggests they do it themselves, with a spreadsheet on his laptop", "Hört zu, wie ein Nachbar vorschlägt, es selbst zu machen, mit einer Tabelle auf seinem Laptop"),
              with: l("Six owners around her coffee table", "Sechs Eigentümer um ihren Couchtisch"),
              says: l("Do it ourselves? Who has time for that?", "Selber machen? Wer hat denn dafür Zeit?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The recommendation", "Die Empfehlung"),
            scene: {
              where: l("In the old manager's small office, full of folders", "Im kleinen Büro des alten Verwalters, voller Ordner"),
              doing: l("Takes a business card from the old manager, who taps on it", "Nimmt vom alten Verwalter eine Visitenkarte entgegen, der darauf tippt"),
              with: l("The old manager, grey-haired, in a cardigan", "Der alte Verwalter, grauhaarig, in Strickjacke"),
              says: l("You'd give us to them with a clear conscience?", "Denen würden Sie uns guten Gewissens geben?"),
              sees: l("Our business card in the old manager's hand", "Unsere Visitenkarte in der Hand des alten Verwalters"),
            },
          },
        ],
      },
      {
        name: l("A new building", "Ein Neubau"),
        cast: {
          who: l("A software developer in his early thirties who has just bought his first flat in a new building of thirty flats", "Ein Softwareentwickler Anfang 30, der gerade seine erste Wohnung in einem Neubau mit dreißig Wohnungen gekauft hat"),
          look: l("Short black hair, a navy hoodie, white trainers, a bunch of brand-new keys", "Kurze schwarze Haare, ein dunkelblauer Hoodie, weiße Turnschuhe, ein Bund ganz neuer Schlüssel"),
          world: l("A new building with fresh paint and empty bike racks, neighbours who do not know each other yet", "Ein Neubau mit frischer Farbe und leeren Fahrradständern, Nachbarn, die sich noch nicht kennen"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The keys", "Die Schlüssel"),
            scene: {
              where: l("In the fresh, empty stairwell of the new building", "Im frischen, leeren Treppenhaus des Neubaus"),
              doing: l("Takes the keys from the developer, who tells him the owners must choose a management themselves", "Nimmt die Schlüssel vom Bauträger, der ihm sagt, dass die Eigentümer selbst eine Verwaltung wählen müssen"),
              with: l("The developer with a clipboard", "Der Bauträger mit einem Klemmbrett"),
              says: l("We choose one ourselves? I've no idea how.", "Die wählen wir selbst? Ich hab keine Ahnung, wie."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("At the first owners' meeting in the empty bike room", "Bei der ersten Eigentümerversammlung im leeren Fahrradkeller"),
              doing: l("Stands among strangers on folding chairs while everyone looks at each other", "Steht zwischen Fremden auf Klappstühlen, und alle schauen sich gegenseitig an"),
              with: l("Thirty owners who have just met", "Dreißig Eigentümer, die sich gerade erst kennenlernen"),
              says: l("Does anyone here know a management?", "Kennt hier jemand eine Verwaltung?"),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On the floor of his new living room, among boxes", "Auf dem Boden seines neuen Wohnzimmers, zwischen Kartons"),
              doing: l("Searches what a new owners' association has to decide in its first year and reads an article with a checklist", "Sucht, was eine neue Eigentümergemeinschaft im ersten Jahr entscheiden muss, und liest einen Artikel mit einer Checkliste"),
              with: l("Alone, a pizza box beside him", "Allein, neben ihm ein Pizzakarton"),
              says: l("A checklist for the first year. I'll send that round.", "Eine Checkliste fürs erste Jahr. Die schick ich rum."),
              sees: l("Our blog article with a checklist for a new building's first year, our offer to manage it at the end", "Unseren Blogartikel mit einer Checkliste für das erste Jahr im Neubau, am Ende unser Angebot zur Verwaltung"),
            },
          },
        ],
      },
      {
        name: l("The statement is always late", "Die Abrechnung kommt immer zu spät"),
        cast: {
          who: l("A primary teacher in her early forties who owns one flat and rents it out", "Eine Grundschullehrerin Anfang 40, die eine Wohnung besitzt und vermietet"),
          look: l("Short brown hair, a striped jumper, a canvas bag full of exercise books", "Kurze braune Haare, ein gestreifter Pullover, eine Stofftasche voller Schulhefte"),
          world: l("Her own small flat, a rented flat across town, a school, her tax papers in a box", "Ihre eigene kleine Wohnung, eine vermietete Wohnung am anderen Ende der Stadt, eine Schule, ihre Steuerunterlagen in einer Kiste"),
        },
        leadsInto: 0,
        stages: [
          {
            name: l("The tenant's email", "Die Mail vom Mieter"),
            scene: {
              where: l("At her desk at home in autumn, exercise books beside her", "Im Herbst zu Hause am Schreibtisch, neben ihr Schulhefte"),
              doing: l("Reads an email from her tenant asking for last year's service charge statement", "Liest eine Mail ihres Mieters, der nach der Nebenkostenabrechnung vom letzten Jahr fragt"),
              with: l("Alone, a red pen in her hand", "Allein, ein Rotstift in der Hand"),
              says: l("I still don't have the statement from the management.", "Ich hab die Abrechnung von der Verwaltung ja selbst noch nicht."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The usual way", "Der übliche Weg"),
            scene: {
              where: l("In the school staff room in a break", "In der Pause im Lehrerzimmer"),
              doing: l("Holds her phone to her ear on hold, a cold coffee in front of her", "Hält das Handy ans Ohr in der Warteschleife, vor ihr ein kalter Kaffee"),
              with: l("A colleague grading papers next to her", "Eine Kollegin neben ihr, die Arbeiten korrigiert"),
              says: l("Twenty minutes on hold. Again.", "Zwanzig Minuten Warteschleife. Schon wieder."),
              sees: l("Nothing of us yet", "Noch nichts von uns"),
            },
          },
          {
            name: l("The search", "Die Suche"),
            scene: {
              where: l("On her sofa in the evening", "Abends auf ihrem Sofa"),
              doing: l("Asks an AI chat which managements in her town send the statement on time and how owners get one there, and reads our name with a date for the statement written into the contract", "Fragt einen KI-Chat, welche Verwaltungen in ihrer Stadt die Abrechnung pünktlich schicken und wie Eigentümer dahin wechseln, und liest unseren Namen mit einem Termin für die Abrechnung im Vertrag"),
              with: l("Alone, her cat on the armrest", "Allein, ihre Katze auf der Armlehne"),
              says: l("The statement by March, in the contract? I'll take that to the meeting.", "Die Abrechnung bis März, im Vertrag? Das nehm ich mit in die Versammlung."),
              sees: l("Our management named in the AI's answer, with the statement by the end of March in the contract", "Unsere Verwaltung in der Antwort der KI, mit der Abrechnung bis Ende März im Vertrag"),
            },
          },
        ],
      },
    ],
  },
];
