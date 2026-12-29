/**
 * The password managers a company may keep its sign-ins in, and how to set one up for a co-founder. This is
 * guidance in words, never a connection: the platform reads no password manager and holds no password. An
 * account names its entry there (`accounts.vaultItem`), which is not a secret; the agent signs in itself.
 * Menu names follow the providers' own interfaces and change with them; keep the steps short and checkable.
 */
import type { Locale } from "@/i18n/locales";

type L = Record<Locale, string>;
export const PASSWORD_MANAGER_KINDS = ["1password", "bitwarden", "other", "none"] as const;
export type PasswordManagerKind = (typeof PASSWORD_MANAGER_KINDS)[number];
/** What a company said about its password manager: which one, and the vault the co-founder's sign-ins are in. */
export type PasswordManager = { kind: PasswordManagerKind; name: string; vault: string };
export type PasswordManagerGuide = {
  kind: PasswordManagerKind;
  /** The product's name as its maker writes it; empty for "other" and "none", where the company names it. */
  name: string;
  steps: L[];
  /** How to hand a password to a person without it passing through anyone else. */
  share: L;
  /** How the manager writes a reference to an entry, for those who use it in tools; not a secret. */
  reference?: (vault: string, item: string) => string;
};

const vaultStep: L = {
  en: "Make a vault of its own, e.g. “Co-founder”, with only what your co-founder and your team need, never your private passwords.",
  de: "Lege einen eigenen Tresor an, z. B. „Co-Founder“, nur mit dem, was dein Co-Founder und dein Team brauchen, nie mit deinen privaten Passwörtern.",
};
const nameStep: L = {
  en: "Name each entry like the account here, e.g. “Instagram brand A”, and write that name into the account. Then anyone finds it without asking.",
  de: "Benenne jeden Eintrag wie das Konto hier, z. B. „Instagram Marke A“, und trag diesen Namen beim Konto ein. Dann findet ihn jeder ohne Rückfrage.",
};
const ownUser: L = {
  en: "Better still: give your co-founder a user of its own at the service, with only the rights it needs. Then no password is shared at all, and you can take its access away alone.",
  de: "Noch besser: Gib deinem Co-Founder beim Dienst einen eigenen Nutzer mit nur den Rechten, die er braucht. Dann wird gar kein Passwort geteilt, und du kannst ihm den Zugang allein wieder nehmen.",
};

export const PASSWORD_MANAGER_GUIDES: PasswordManagerGuide[] = [
  {
    kind: "1password", name: "1Password",
    steps: [
      vaultStep,
      nameStep,
      { en: "Decide who sees into it: only you, or also your AI through a service account of its own that reaches only this vault. What your AI reads, its provider sees too.", de: "Entscheide, wer hineinsieht: nur du oder auch deine KI über ein eigenes Dienstkonto, das nur diesen Tresor erreicht. Was deine KI liest, sieht auch ihr Anbieter." },
      ownUser,
    ],
    share: { en: "To give a password to a person, use “Share” on the entry in 1Password: you get a link that expires. Here you only note that you shared it.", de: "Um einer Person ein Passwort zu geben, nutze „Teilen“ beim Eintrag in 1Password: Du bekommst einen Link, der abläuft. Hier hältst du nur fest, dass du geteilt hast." },
    reference: (vault, item) => `op://${vault}/${item}`,
  },
  {
    kind: "bitwarden", name: "Bitwarden",
    steps: [
      { en: "Make a collection or folder of its own, e.g. “Co-founder”, with only what your co-founder and your team need, never your private passwords.", de: "Lege eine eigene Sammlung oder einen Ordner an, z. B. „Co-Founder“, nur mit dem, was dein Co-Founder und dein Team brauchen, nie mit deinen privaten Passwörtern." },
      nameStep,
      { en: "Decide who sees into it: only you, or also your AI through an access of its own that reaches only this collection. What your AI reads, its provider sees too.", de: "Entscheide, wer hineinsieht: nur du oder auch deine KI über einen eigenen Zugang, der nur diese Sammlung erreicht. Was deine KI liest, sieht auch ihr Anbieter." },
      ownUser,
    ],
    share: { en: "To give a password to a person, use “Send” in Bitwarden: you get a link that expires. Here you only note that you shared it.", de: "Um einer Person ein Passwort zu geben, nutze „Send“ in Bitwarden: Du bekommst einen Link, der abläuft. Hier hältst du nur fest, dass du geteilt hast." },
  },
  {
    kind: "other", name: "",
    steps: [vaultStep, nameStep, { en: "Decide who sees into it: only you, or also your AI with an access of its own that reaches only this vault. What your AI reads, its provider sees too.", de: "Entscheide, wer hineinsieht: nur du oder auch deine KI mit einem eigenen Zugang, der nur diesen Tresor erreicht. Was deine KI liest, sieht auch ihr Anbieter." }, ownUser],
    share: { en: "To give a password to a person, use your password manager's own way of sharing, ideally a link that expires. Never by mail or chat.", de: "Um einer Person ein Passwort zu geben, nutze die Teilen-Funktion deines Passwortmanagers, am besten einen Link, der abläuft. Nie per Mail oder Chat." },
  },
  {
    kind: "none", name: "",
    steps: [
      { en: "A password manager keeps every sign-in in one place, encrypted, and shares them without mail or chat. 1Password and Bitwarden both work well for a small team.", de: "Ein Passwortmanager hält jede Anmeldung an einem Ort, verschlüsselt, und teilt sie ohne Mail oder Chat. 1Password und Bitwarden eignen sich beide gut für ein kleines Team." },
      { en: "Until you have one, say “Only with you” at the accounts whose sign-in you keep.", de: "Bis du einen hast, steht bei den Konten, deren Anmeldung du hältst, „Nur bei dir“." },
      ownUser,
    ],
    share: { en: "Never send a password by mail or chat; once there, it stays there.", de: "Schick nie ein Passwort per Mail oder Chat; was dort steht, bleibt dort." },
  },
];

export const passwordManagerGuide = (kind: PasswordManagerKind) => PASSWORD_MANAGER_GUIDES.find((g) => g.kind === kind)!;
/** The manager's name as the human sees it: the product's, or what the company typed for "other". */
export const passwordManagerName = (pm: PasswordManager) => passwordManagerGuide(pm.kind).name || pm.name;
/** Where an account's sign-in is, in one line: "1Password › Co-founder › Instagram brand A". */
export const vaultPath = (pm: PasswordManager | null, item: string) => [pm && pm.kind !== "none" ? passwordManagerName(pm) : "", pm?.vault ?? "", item].filter(Boolean).join(" › ");
/** The manager's own reference to an entry, where it has one (1Password's op://). */
export const vaultReference = (pm: PasswordManager | null, item: string) => {
  const ref = pm ? passwordManagerGuide(pm.kind).reference : undefined;
  return ref && pm!.vault && item ? ref(pm!.vault, item) : "";
};
