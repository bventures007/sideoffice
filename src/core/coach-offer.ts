/**
 * Where a founder without a coach can get one (rule 41): an https page or a mailto address. The operator sets it under
 * /admin (`coachContactSet` in ops, kept in `operator_settings`); `COACH_CONTACT_URL` in the environment stands in while
 * nothing is set there. Empty, and the Sparring page only explains a sparring with a coach and offers no button.
 */
export function coachContactValid(v: string | null | undefined): string | null {
  const s = v?.trim();
  return s && (/^https:\/\/[^\s]+$/.test(s) || /^mailto:[^\s@]+@[^\s@]+$/.test(s)) ? s : null;
}

/** The environment's address, the stand-in while the operator set none. */
export function coachContactFromEnv(): string | null {
  return coachContactValid(process.env.COACH_CONTACT_URL);
}
