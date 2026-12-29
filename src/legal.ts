/**
 * Who operates this service. Shown on the imprint and privacy pages (German law requires a complete legal notice).
 * Fields that do not apply are left empty. While `company` or `street` is empty, the pages say that the details are
 * still to come.
 */
export const OPERATOR = {
  company: "", // legal name
  representedBy: "", // managing director(s); empty for a sole trader
  careOf: "", // a line above the street, when the address is someone else's
  street: "",
  postalCodeCity: "",
  country: "",
  email: "",
  phone: "", // German law expects a second, fast way of contact besides email
  register: "", // register court and number
  vatId: "", // e.g. "DE123456789"
  contentResponsible: "", // person responsible for content, with address if different
  privacyEmail: "", // contact for data protection requests; defaults to `email`
};

export const operatorComplete = () => Boolean(OPERATOR.company && OPERATOR.street && OPERATOR.postalCodeCity && OPERATOR.email);
