/**
 * The collection "Growth": a co-founder who gets a product in front of people (an app, a small piece of
 * software, a community) and knows what worked. Same engine as commerce, other libraries: team, procedures,
 * KPIs, rule suggestions, knowledge, kinds of objects, systems. Everything here carries `pack: "growth"`.
 *
 * Written for what such a co-founder can honestly do: it plans, drafts, asks before anything goes out, keeps
 * count and learns from the count. Publishing itself is done by the human's AI with its own access, or by the
 * human; the procedures say so instead of pretending.
 */
import type { ContractTemplate } from "./contract-templates";
import type { KnowledgeTemplate } from "./knowledge-templates";
import type { KpiTemplate } from "./kpi-templates";
import type { RuleTemplate } from "./rule-templates";
import type { RoleTemplate, SkillTemplate } from "./skill-templates";
import type { SourceProvider } from "./source-catalog";

const pack = "growth" as const;
const text = { type: "string" };
const num = { type: "number" };
/** A field that says something about a person: sealed for them in the journal, erased with them. */
const personalText = { type: "string", "x-personal": true } as const;
const bool = { type: "boolean" };
/** A contact's key (rule 35): who someone is stays in the address book, the object only points to them. */
const contactKey = { type: "string", pattern: "^c_[a-z0-9]+$" } as const;

export const GROWTH_ROLES: RoleTemplate[] = [
  { pack, key: "content", name: { en: "Content", de: "Inhalte" }, description: { en: "Plans the week, writes the posts and makes several pieces out of one.", de: "Plant die Woche, schreibt die Beiträge und macht aus einem Stück mehrere." }, expect: { en: "- Something worth reading goes out regularly, in our voice.", de: "- Regelmäßig geht etwas Lesenswertes raus, in unserem Ton." }, skills: ["plan_content_week", "write_post", "publish_post", "plan_social_campaign", "announce_release", "plan_launch", "reach_out_creators", "sharpen_positioning", "send_newsletter", "keep_accounts_and_assets"] },
  { pack, key: "enquiries", name: { en: "Enquiries and offers", de: "Anfragen und Angebote" }, description: { en: "Answers every enquiry the same day, makes the offer and follows it up until there is a yes or a no.", de: "Beantwortet jede Anfrage am selben Tag, macht das Angebot und fasst nach, bis ein Ja oder ein Nein da ist." }, expect: { en: "- Nobody who asks waits, and no offer is left without an answer.", de: "- Wer anfragt, wartet nicht, und kein Angebot bleibt ohne Antwort." }, skills: ["answer_enquiry", "make_offer", "follow_up_offer"] },
  { pack, key: "customers", name: { en: "Keeping customers", de: "Kunden halten" }, description: { en: "Looks after those who bought: a good start, a word now and then, a review, a recommendation, and those who drifted away.", de: "Kümmert sich um die, die gekauft haben: ein guter Start, ab und zu ein Wort, eine Bewertung, eine Empfehlung, und die, die weggedriftet sind." }, expect: { en: "- Customers stay, come back and tell others.", de: "- Kunden bleiben, kommen wieder und erzählen es weiter." }, skills: ["welcome_new_users", "check_in_customers", "ask_for_reviews", "ask_for_referral", "win_back_inactive"] },
  { pack, key: "appointments", suggestedWhen: { choice: "earns", is: ["time"] }, name: { en: "Appointments", de: "Termine" }, description: { en: "Confirms and reminds appointments, fills cancellations from the waiting list and follows up after a visit.", de: "Bestätigt und erinnert Termine, füllt Absagen aus der Warteliste und meldet sich nach einem Besuch." }, expect: { en: "- Few slots stay empty, and nobody is forgotten after a visit.", de: "- Wenige Termine bleiben leer, und nach einem Besuch wird niemand vergessen." }, skills: ["confirm_appointments", "fill_cancellation", "after_appointment"] },
  { pack, key: "billing", suggestedWhen: { choice: "earns", is: ["time", "projects", "commission", "subscription"] }, name: { en: "Billing", de: "Abrechnen" }, description: { en: "Writes the invoices for what was done and makes sure they are paid, friendly and in the agreed steps.", de: "Schreibt die Rechnungen für das, was erledigt ist, und sorgt dafür, dass sie bezahlt werden, freundlich und in den vereinbarten Stufen." }, expect: { en: "- What was done is invoiced, and what is invoiced is paid.", de: "- Was erledigt ist, wird abgerechnet, und was abgerechnet ist, wird bezahlt." }, skills: ["send_invoice", "chase_payments"] },
  { pack, key: "brokerage", suggestedWhen: { choice: "earns", is: ["commission"] }, name: { en: "Brokerage", de: "Vermitteln" }, description: { en: "Wins mandates, presents what is on offer, brings the right people together, collects the papers and settles the commission.", de: "Gewinnt Aufträge, stellt vor, was angeboten wird, bringt die Richtigen zusammen, sammelt die Unterlagen und rechnet die Provision ab." }, expect: { en: "- Every mandate is worked on, and no deal fails for a missing paper.", de: "- Jeder Auftrag wird bearbeitet, und kein Abschluss scheitert an einer fehlenden Unterlage." }, skills: ["win_mandate", "present_mandate", "match_interests", "collect_documents", "settle_commission"] },
  { pack, key: "portfolio", suggestedWhen: { choice: "earns", is: ["commission", "subscription"] }, name: { en: "Contracts and renewals", de: "Bestand und Verlängerung" }, description: { en: "Keeps the running contracts in view, prepares each renewal in time and sees every claim, defect or change through to the end.", de: "Behält die laufenden Verträge im Blick, bereitet jede Verlängerung rechtzeitig vor und führt jeden Schaden, Mangel oder Änderungswunsch bis zum Abschluss." }, expect: { en: "- No contract runs out unnoticed, and no case is left lying.", de: "- Kein Vertrag läuft unbemerkt aus, und kein Fall bleibt liegen." }, skills: ["review_renewals", "handle_service_case"] },
  { pack, key: "property_care", suggestedWhen: { choice: "earns", is: ["onsite"] }, name: { en: "Property care", de: "Objekte betreuen" }, description: { en: "Plans each property's recurring work, keeps the proof of what was done, orders craftsmen for what breaks and reports to the owner every month.", de: "Plant die wiederkehrende Arbeit jedes Objekts, hält den Nachweis fest, was erledigt ist, beauftragt Handwerker für das, was kaputtgeht, und berichtet dem Eigentümer jeden Monat." }, expect: { en: "- Every planned visit happens and is proven, and every owner knows what was done.", de: "- Jeder geplante Einsatz findet statt und ist belegt, und jeder Eigentümer weiß, was gemacht wurde." }, skills: ["plan_service_round", "record_work", "take_report", "order_craftsman", "follow_up_cases", "report_to_owner"] },
  { pack, key: "community", name: { en: "Community", de: "Community" }, description: { en: "Answers comments, messages and reviews, helps in forums and collects what people say.", de: "Beantwortet Kommentare, Nachrichten und Bewertungen, hilft in Foren und sammelt, was die Leute sagen." }, expect: { en: "- Nobody who writes to us waits long, and what users say reaches the product.", de: "- Wer uns schreibt, wartet nicht lange, und was Nutzer sagen, kommt beim Produkt an." }, skills: ["answer_comments", "watch_forums", "answer_store_reviews", "collect_feedback"] },
  { pack, key: "visibility", name: { en: "Visibility", de: "Sichtbarkeit" }, description: { en: "Keeps the store listing sharp and writes what people search for.", de: "Hält den Store-Eintrag scharf und schreibt, wonach Menschen suchen." }, expect: { en: "- People who look for something like us find us.", de: "- Wer nach so etwas wie uns sucht, findet uns." }, skills: ["check_store_listing", "write_search_article", "research_keywords", "watch_competitors", "reach_out_press_and_partners"] },
  { pack, key: "numbers", name: { en: "Numbers", de: "Zahlen" }, description: { en: "Counts from first contact to loyal use and says what worked.", de: "Zählt vom ersten Kontakt bis zur treuen Nutzung und sagt, was gewirkt hat." }, expect: { en: "- We know every week what worked and what did not.", de: "- Wir wissen jede Woche, was gewirkt hat und was nicht." }, skills: ["growth_report", "growth_pulse", "run_experiment", "set_up_measurement", "run_ads_test"] },
];

export const GROWTH_KPIS: KpiTemplate[] = [
  { pack, key: "properties_cared", category: "customers", unit: "", direction: "up", standard: true, name: { en: "Properties we look after", de: "Betreute Objekte" } },
  { pack, key: "work_orders_done", category: "customers", unit: "%", direction: "up", standard: true, name: { en: "Planned visits done and proven", de: "Geplante Einsätze, erledigt und belegt" } },
  { pack, key: "missed_work_orders", category: "customers", unit: "", direction: "down", standard: true, name: { en: "Planned visits missed this week", de: "Verpasste Einsätze diese Woche" } },
  { pack, key: "mandates_per_month", category: "customers", unit: "", direction: "up", standard: true, name: { en: "New mandates signed per month", de: "Neue Aufträge pro Monat" } },
  { pack, key: "viewings_per_week", category: "customers", unit: "", direction: "up", name: { en: "Viewings or meetings with interested parties per week", de: "Besichtigungen oder Gespräche mit Interessenten pro Woche" } },
  { pack, key: "days_to_close", category: "customers", unit: "d", direction: "down", standard: true, name: { en: "Days from mandate to deal", de: "Tage vom Auftrag bis zum Abschluss" } },
  { pack, key: "commission_per_month", category: "finance", unit: "€", direction: "up", standard: true, name: { en: "Commission earned per month", de: "Verdiente Provision pro Monat" } },
  { pack, key: "renewal_rate", category: "customers", unit: "%", direction: "up", standard: true, name: { en: "Contracts renewed when due", de: "Verträge, die bei Fälligkeit verlängert werden" } },
  { pack, key: "open_cases", category: "customers", unit: "", direction: "down", standard: true, name: { en: "Open cases", de: "Offene Fälle" } },
  { pack, key: "hours_to_order", category: "customers", unit: "h", direction: "down", standard: true, name: { en: "Hours from a report to a partner ordered", de: "Stunden von der Meldung bis zum beauftragten Partner" } },
  { pack, key: "case_days", category: "customers", unit: "d", direction: "down", name: { en: "Days until a case is settled", de: "Tage, bis ein Fall erledigt ist" } },
  { pack, key: "appointments_per_week", category: "customers", unit: "", direction: "up", standard: true, name: { en: "Appointments held per week", de: "Wahrgenommene Termine pro Woche" } },
  { pack, key: "no_show_rate", category: "customers", unit: "%", direction: "down", standard: true, name: { en: "Appointments missed without notice", de: "Termine, die ohne Absage ausfallen" } },
  { pack, key: "cancellations_filled", category: "customers", unit: "%", direction: "up", name: { en: "Cancelled slots filled again", de: "Abgesagte Termine, die wieder belegt werden" } },
  { pack, key: "revenue_per_month", category: "finance", unit: "€", direction: "up", standard: true, name: { en: "Invoiced per month", de: "Abgerechnet pro Monat" } },
  { pack, key: "days_to_payment", category: "finance", unit: "d", direction: "down", name: { en: "Days from invoice to payment", de: "Tage von der Rechnung bis zur Zahlung" } },
  { pack, key: "enquiries_per_week", category: "customers", unit: "", direction: "up", standard: true, name: { en: "New enquiries per week", de: "Neue Anfragen pro Woche" } },
  { pack, key: "enquiry_response_hours", category: "customers", unit: "h", direction: "down", standard: true, name: { en: "Time until an enquiry is answered", de: "Zeit bis zur Antwort auf eine Anfrage" } },
  { pack, key: "offer_win_rate", category: "customers", unit: "%", direction: "up", standard: true, name: { en: "Offers that become customers", de: "Angebote, aus denen Kunden werden" } },
  { pack, key: "open_offers", category: "customers", unit: "", direction: "down", name: { en: "Offers sent and not yet answered", de: "Verschickte Angebote ohne Antwort" } },
  { pack, key: "returning_customers", category: "customers", unit: "%", direction: "up", standard: true, name: { en: "Customers who buy again within a year", de: "Kunden, die binnen eines Jahres wieder kaufen" } },
  { pack, key: "referrals_per_month", category: "customers", unit: "", direction: "up", name: { en: "New customers by recommendation per month", de: "Neue Kunden über Empfehlung pro Monat" } },
  { pack, key: "installs_per_week", category: "numbers", unit: "", direction: "up", standard: true, name: { en: "New installs or sign-ups per week", de: "Neue Installationen oder Anmeldungen pro Woche" } },
  { pack, key: "activation_rate", category: "numbers", unit: "%", direction: "up", standard: true, name: { en: "Activated after signing up", de: "Aktiviert nach der Anmeldung" } },
  { pack, key: "retention_day7", category: "numbers", unit: "%", direction: "up", standard: true, name: { en: "Still using it after 7 days", de: "Nutzen es nach 7 Tagen noch" } },
  { pack, key: "retention_week4", category: "numbers", unit: "%", direction: "up", name: { en: "Still using it after 4 weeks", de: "Nutzen es nach 4 Wochen noch" } },
  { pack, key: "cost_per_install", category: "numbers", unit: "€", direction: "down", name: { en: "Cost per install", de: "Kosten je Installation" } },
  { pack, key: "posts_per_week", category: "content", unit: "", direction: "up", standard: true, name: { en: "Posts published per week", de: "Veröffentlichte Beiträge pro Woche" } },
  { pack, key: "reach_per_week", category: "content", unit: "", direction: "up", standard: true, name: { en: "People reached per week", de: "Erreichte Menschen pro Woche" } },
  { pack, key: "newsletter_open_rate", category: "content", unit: "%", direction: "up", name: { en: "Newsletter issues opened", de: "Geöffnete Newsletter-Ausgaben" } },
  { pack, key: "followers", category: "content", unit: "", direction: "up", name: { en: "Followers across channels", de: "Follower über alle Kanäle" } },
  { pack, key: "community_response_hours", category: "community", unit: "h", direction: "down", standard: true, name: { en: "Time until a comment or message is answered", de: "Zeit bis zur Antwort auf Kommentar oder Nachricht" } },
  { pack, key: "open_mentions", category: "community", unit: "", direction: "down", standard: true, name: { en: "Mentions and questions still unanswered", de: "Erwähnungen und Fragen ohne Antwort" } },
  { pack, key: "store_rating", category: "visibility", unit: "★", direction: "up", standard: true, name: { en: "Store rating", de: "Bewertung im Store" } },
  { pack, key: "organic_visits", category: "visibility", unit: "", direction: "up", standard: true, name: { en: "Visits from search per week", de: "Besuche über Suche pro Woche" } },
  { pack, key: "store_conversion", category: "visibility", unit: "%", direction: "up", name: { en: "Store page visits that install", de: "Store-Besuche, die installieren" } },
  { pack, key: "keywords_ranked", category: "visibility", unit: "", direction: "up", name: { en: "Chosen search terms where we are among the first ten", de: "Gewählte Suchbegriffe, bei denen wir unter den ersten zehn stehen" } },
];

export const GROWTH_SKILLS: SkillTemplate[] = [
  {
    pack, key: "plan_service_round", standard: true, category: "customers", contracts: ["property", "work_order"], kpis: ["missed_work_orders", "properties_cared"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "07:00", weekdays: [1] } },
    report: ["planned", "missed_last_week", "properties"],
    name: { en: "Plan the week's visits", de: "Die Einsätze der Woche planen" },
    summary: { en: "Every Monday: from each property's service plan, the visits of the week, who does which, and what was missed last week.", de: "Jeden Montag: aus dem Leistungsplan jedes Objekts die Einsätze der Woche, wer welchen macht, und was letzte Woche verpasst wurde." },
    body: {
      en: `1. Read the properties (record_query on "property", status active) and the service plan of each: what is done there, how often, by whom (document_read on the plan hanging on the property; knowledge_search, kind facts, for how we plan).
2. Look at last week: planned visits that are not done (record_query on "work_order", status planned, plannedOn before today). Mark each missed, find out why from the member who had it, and plan it again first.
3. Plan this week's visits from the plans (record_save on "work_order", status planned, with property, kind, plannedOn and assignedTo). Mind what the week brings: frost and snow for winter service, holidays, a member who is away. Do not plan a visit twice.
4. Tell each member who does visits their week in one message, in the order of a sensible route (mail_send, or hand it over).
5. Write missed_work_orders for last week and properties_cared (kpi_record), and report the run (timetable_finish): how many planned, how many missed last week, for how many properties.`,
      de: `1. Lies die Objekte (record_query auf „property“, Status active) und den Leistungsplan jedes Objekts: was dort gemacht wird, wie oft, von wem (document_read auf den Plan, der am Objekt hängt; knowledge_search, kind facts, dafür, wie wir planen).
2. Sieh auf die letzte Woche: geplante Einsätze, die nicht erledigt sind (record_query auf „work_order“, Status planned, plannedOn vor heute). Markiere jeden als missed, finde beim Mitglied, das ihn hatte, heraus warum, und plane ihn als Erstes neu.
3. Plane die Einsätze dieser Woche aus den Plänen (record_save auf „work_order“, Status planned, mit property, kind, plannedOn und assignedTo). Denk daran, was die Woche bringt: Frost und Schnee für den Winterdienst, Feiertage, ein Mitglied, das fehlt. Plane keinen Einsatz doppelt.
4. Sag jedem, der Einsätze macht, seine Woche in einer Nachricht, in der Reihenfolge einer sinnvollen Route (mail_send, oder gib sie weiter).
5. Schreib missed_work_orders für die letzte Woche und properties_cared fort (kpi_record) und berichte den Lauf (timetable_finish): wie viele geplant, wie viele letzte Woche verpasst, für wie viele Objekte.`,
    },
  },
  {
    pack, key: "record_work", standard: true, category: "customers", contracts: ["work_order", "service_case"], kpis: ["work_orders_done"], trigger: { kind: "manual" },
    name: { en: "Record a visit", de: "Einen Einsatz festhalten" },
    summary: { en: "When a visit is done: the short record and the photo as proof, and whatever was found that needs a repair.", de: "Wenn ein Einsatz erledigt ist: das kurze Protokoll und das Foto als Nachweis, und was gefunden wurde, das eine Reparatur braucht." },
    body: {
      en: `1. Take what the member who did it reports: what was done, when, anything unusual, and the photos (file_save with about: kind work_order and its key). The rule proof_required says what a visit needs as proof.
2. Save it done (record_save on "work_order", status done, doneAt, report in a few plain lines). A visit without proof stays planned; ask for it (desk_ask to the member, or the founder).
3. Something found that needs a repair (a dripping tap, a broken light, a gate that does not close): save it as a case on the property (record_save on "service_case", kind defect, with what was seen) and go on with "Order a craftsman" where it is not done on the spot.
4. Once a week write work_orders_done: planned visits of the week that are done and proven (kpi_record).`,
      de: `1. Nimm auf, was das Mitglied meldet, das ihn gemacht hat: was gemacht wurde, wann, was auffiel, und die Fotos (file_save mit about: kind work_order und sein Schlüssel). Die Regel proof_required sagt, was ein Einsatz als Nachweis braucht.
2. Speichere ihn als done (record_save auf „work_order“, Status done, doneAt, report in wenigen schlichten Zeilen). Ein Einsatz ohne Nachweis bleibt planned; frag danach (desk_ask an das Mitglied oder den Gründer).
3. Wurde etwas gefunden, das eine Reparatur braucht (ein tropfender Hahn, eine kaputte Lampe, ein Tor, das nicht schließt): speichere es als Fall am Objekt (record_save auf „service_case“, kind defect, mit dem, was gesehen wurde) und mach mit „Einen Handwerker beauftragen“ weiter, wo es nicht gleich vor Ort erledigt wird.
4. Schreib einmal in der Woche work_orders_done fort: geplante Einsätze der Woche, die erledigt und belegt sind (kpi_record).`,
    },
  },
  {
    pack, key: "take_report", standard: true, category: "customers", contracts: ["service_case", "unit", "property"], kpis: ["open_cases"],
    trigger: { kind: "event", sources: ["mailbox", "email"] },
    name: { en: "Take a report in", de: "Eine Meldung aufnehmen" },
    summary: { en: "When someone reports by mail that something is broken or wrong: find where and whom it concerns, see what is missing, open the case and answer the same day.", de: "Wenn jemand per Mail meldet, dass etwas kaputt oder nicht in Ordnung ist: finden, wo und wen es betrifft, sehen, was fehlt, den Fall anlegen und noch am selben Tag antworten." },
    body: {
      en: `1. Read each new mail in full (mail_read; a forwarded one with incoming_get) and keep its rawItemId. An answer about a case already open (the same thread, or the case's key in the subject) goes to that case. What is no report and no answer needs nothing more.
2. Find where and whom it concerns: by the sender (contact_find with their address; contact_get lists the units that name them, else record_query on "property" or the customer), else by what the mail says. Someone not in the address book yet is saved there first (contact_save); the case names people only by their contact's key. Someone writing for another (a neighbour, a relative, a caretaker) is the reporter; the one it concerns is affected.
3. Save the pictures on the case's key and look at them (mail_attachment_save with refs, file_read). Hold the report against what a complete report holds (its guideline comes with this skill). An emergency (rule emergency_first): tell the founder at once (desk_ask) and go straight on with "Order a craftsman".
4. Save the case (record_save on "service_case" with raw_item_id: status open, or waiting_for_customer with what is missing; urgency; threads with the mail's threadId; what was said in their words; openedAt).
5. Answer the same day in the same conversation (mail_send with reply_to and refs to the case, the case's key in the subject): that it arrived, and exactly what is still needed. Use the text templates.
6. Once it is complete, go on with "Order a craftsman". Write open_cases (kpi_record).`,
      de: `1. Lies jede neue Mail vollständig (mail_read; eine weitergeleitete mit incoming_get) und behalte ihre rawItemId. Eine Antwort zu einem offenen Fall (derselbe Verlauf, oder der Schlüssel des Falls im Betreff) gehört zu diesem Fall. Was weder Meldung noch Antwort ist, braucht nichts weiter.
2. Finde, wo und wen es betrifft: über den Absender (contact_find mit seiner Adresse; contact_get nennt die Einheiten, in denen er steht, sonst record_query auf „property“ oder den Kunden), sonst über das, was in der Mail steht. Wer noch nicht im Adressbuch ist, kommt zuerst dorthin (contact_save); der Fall nennt Menschen nur über den Schlüssel ihres Kontakts. Wer für jemand anderen schreibt (ein Nachbar, eine Angehörige, der Hausmeister), ist reporter; wen es betrifft, ist affected.
3. Speichere die Bilder am Schlüssel des Falls und sieh sie dir an (mail_attachment_save mit refs, file_read). Halte die Meldung gegen das, was eine vollständige Meldung enthält (der Leitfaden kommt mit diesem Skill). Ein Notfall (Regel emergency_first): sag es sofort dem Gründer (desk_ask) und mach gleich mit „Einen Handwerker beauftragen“ weiter.
4. Speichere den Fall (record_save auf „service_case“ mit raw_item_id: Status open, oder waiting_for_customer mit dem, was fehlt; urgency; threads mit der threadId der Mail; was gesagt wurde in ihren Worten; openedAt).
5. Antworte noch am selben Tag im selben Verlauf (mail_send mit reply_to und refs auf den Fall, der Schlüssel des Falls im Betreff): dass sie angekommen ist, und genau, was noch gebraucht wird. Nimm die Textbausteine.
6. Ist sie vollständig, mach mit „Einen Handwerker beauftragen“ weiter. Schreib open_cases fort (kpi_record).`,
    },
  },
  {
    pack, key: "order_craftsman", standard: true, category: "customers", contracts: ["work_order", "service_case", "property", "unit", "partner"], kpis: ["open_cases", "case_days", "hours_to_order"], trigger: { kind: "manual" },
    name: { en: "Order a craftsman", de: "Einen Handwerker beauftragen" },
    summary: { en: "When something is broken that we do not fix ourselves: the right partner by priority, the cost agreed, the owner's share agreed, the date fixed, the job followed until done.", de: "Wenn etwas kaputt ist, das wir nicht selbst reparieren: der richtige Partner nach Priorität, die Kosten vereinbart, der Anteil des Eigentümers geklärt, der Termin fest, der Auftrag verfolgt, bis er erledigt ist." },
    body: {
      en: `1. Read the case (record_query on "service_case") and where it is (record_query on "unit" and "property"): who owns it, what the owner allows us to order without asking, and who pays (the guideline on insurance and shares comes with this skill). Where the owner pays a share, save ownerShare on the case.
2. Choose the partner (record_query on "partner" with the trade, status active): the lowest priority first; in an emergency (rule emergency_first) one with emergency. Ask for a date and a price in one mail (mail_send to the partner's contact, with refs to the case and the photos as files, their ids from mail_attachment_save), with where to find the keys (never a code in writing). Save the case waiting_for_partner with partner and askedAt: the answer is due within partner_reply_hours, and "Follow up open cases" takes it from there.
3. With date and price, save the job planned (record_save on "work_order", kind repair, assignedTo the partner's key, case, unit, cost, ownerShare), then ordered. Above the amount the rule repair_needs_yes names, the platform keeps it unordered until the founder said yes (desk_ask, kind approval, then the approval's id on the job). Where the owner pays a share, ask the owner by mail first; their mail that agrees is the consent (rule owner_share_needs_consent, the mail's id on the job).
4. Confirm to the partner and tell whoever reported it, each in their conversation (mail_send with reply_to and refs to the case).
5. Follow it: on the agreed day, check that it was done, with a photo or the invoice (mail_attachment_save with refs to the job). Then save the job done and the case settled (closedAt), and tell whoever reported it.
6. Write open_cases, case_days and hours_to_order (kpi_record).`,
      de: `1. Lies den Fall (record_query auf „service_case“) und wo er ist (record_query auf „unit“ und „property“): wem es gehört, was der Eigentümer uns ohne Rückfrage zu beauftragen erlaubt, und wer zahlt (der Leitfaden zu Versicherung und Anteilen kommt mit diesem Skill). Trägt der Eigentümer einen Anteil, speichere ownerShare am Fall.
2. Wähl den Partner (record_query auf „partner“ mit dem Gewerk, Status active): die niedrigste Priorität zuerst; im Notfall (Regel emergency_first) einen mit emergency. Frag in einer Mail nach Termin und Preis (mail_send an den Kontakt des Partners, mit refs auf den Fall und den Fotos als files, ihre Ids aus mail_attachment_save), mit dem, wo die Schlüssel sind (nie einen Code schriftlich). Speichere den Fall als waiting_for_partner mit partner und askedAt: Die Antwort ist binnen partner_reply_hours fällig, und „Offene Fälle nachhalten“ übernimmt von da.
3. Mit Termin und Preis speichere den Auftrag als planned (record_save auf „work_order“, kind repair, assignedTo der Schlüssel des Partners, case, unit, cost, ownerShare), dann als ordered. Über dem Betrag, den die Regel repair_needs_yes nennt, hält die Plattform ihn unbeauftragt, bis der Gründer Ja gesagt hat (desk_ask, kind approval, dann die id der Freigabe am Auftrag). Trägt der Eigentümer einen Anteil, frag ihn zuerst per Mail; seine zustimmende Mail ist die Zustimmung (Regel owner_share_needs_consent, die Id der Mail am Auftrag).
4. Bestätige dem Partner und sag es dem, der es gemeldet hat, jeweils in ihrem Verlauf (mail_send mit reply_to und refs auf den Fall).
5. Bleib dran: Prüfe am vereinbarten Tag, dass es erledigt ist, mit einem Foto oder der Rechnung (mail_attachment_save mit refs auf den Auftrag). Speichere dann den Auftrag als done und den Fall als settled (closedAt), und sag es dem, der es gemeldet hat.
6. Schreib open_cases, case_days und hours_to_order fort (kpi_record).`,
    },
  },
  {
    pack, key: "follow_up_cases", standard: true, category: "customers", contracts: ["service_case", "work_order", "partner"], kpis: ["open_cases"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "08:00", everyHours: 2, untilTime: "18:00" } },
    report: ["waiting", "asked_again", "replaced"],
    name: { en: "Follow up open cases", de: "Offene Fälle nachhalten" },
    summary: { en: "Several times a day: whoever has not answered in time is asked once more or replaced, and no case waits unseen.", de: "Mehrmals am Tag: Wer nicht rechtzeitig geantwortet hat, wird einmal nachgefragt oder ersetzt, und kein Fall wartet ungesehen." },
    body: {
      en: `1. Read the cases that wait (record_query on "service_case", status waiting_for_partner, then waiting_for_customer).
2. Waiting for a partner longer than partner_reply_hours since askedAt: ask once more in the same conversation (mail_send with reply_to and refs to the case). Asked once more already: the next partner by priority, as "Order a craftsman" says, and save partner and askedAt.
3. Waiting for the customer for more than two days: ask once more, exactly for what is missing. After a week, ask the founder whether to close it (desk_ask).
4. Ordered jobs whose day passed without word (record_query on "work_order", status ordered, plannedOn before today): ask the partner how it went.
5. Write open_cases (kpi_record) and report the run (timetable_finish): how many wait, how many were asked again, how many partners replaced.`,
      de: `1. Lies die Fälle, die warten (record_query auf „service_case“, Status waiting_for_partner, dann waiting_for_customer).
2. Wartet einer länger als partner_reply_hours seit askedAt auf einen Partner: frag einmal im selben Verlauf nach (mail_send mit reply_to und refs auf den Fall). Schon einmal nachgefragt: der Nächste nach Priorität, wie „Einen Handwerker beauftragen“ sagt, und speichere partner und askedAt.
3. Wartet einer seit mehr als zwei Tagen auf den Kunden: frag einmal nach, genau nach dem, was fehlt. Nach einer Woche frag den Gründer, ob er geschlossen wird (desk_ask).
4. Beauftragte Aufträge, deren Tag ohne Nachricht vorbei ist (record_query auf „work_order“, Status ordered, plannedOn vor heute): frag den Partner, wie es gelaufen ist.
5. Schreib open_cases fort (kpi_record) und berichte den Lauf (timetable_finish): wie viele warten, wie viele nachgefragt wurden, wie viele Partner ersetzt.`,
    },
  },
  {
    pack, key: "report_to_owner", standard: true, category: "customers", contracts: ["property", "work_order", "service_case"], kpis: ["work_orders_done"],
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "08:00", day: 1 } },
    report: ["reports", "visits", "open_cases"],
    name: { en: "Report to each owner", de: "Jedem Eigentümer berichten" },
    summary: { en: "On the first of the month: for each property one page of what was done, with the proof, what is open and what it cost.", de: "Am Ersten des Monats: für jedes Objekt eine Seite, was gemacht wurde, mit Nachweis, was offen ist und was es gekostet hat." },
    body: {
      en: `1. For each property (record_query on "property"), collect last month's visits that are done (record_query on "work_order") with their records and photos (file_list with about), the cases opened and settled (record_query on "service_case"), and the repair costs.
2. Write one page per property as a document on it (document_create with about: kind property): what was done and when, what was found and repaired, what is still open and until when, what it cost. Plain, short, with three or four photos, not all of them.
3. Put the month's reports to the founder as one approval (desk_ask, kind approval), as the rule messages_need_yes says, then send each to its owner (mail_send) or hand them over.
4. Report the run (timetable_finish): how many reports, how many visits in them, how many cases open.`,
      de: `1. Sammle für jedes Objekt (record_query auf „property“) die erledigten Einsätze des letzten Monats (record_query auf „work_order“) mit Protokollen und Fotos (file_list mit about), die eröffneten und erledigten Fälle (record_query auf „service_case“) und die Reparaturkosten.
2. Schreib je Objekt eine Seite als Dokument daran (document_create mit about: kind property): was wann gemacht wurde, was gefunden und repariert wurde, was noch offen ist und bis wann, was es gekostet hat. Schlicht, kurz, mit drei oder vier Fotos, nicht allen.
3. Leg die Berichte des Monats dem Gründer als eine Freigabe vor (desk_ask, kind approval), wie die Regel messages_need_yes sagt, und schick dann jeden an seinen Eigentümer (mail_send) oder gib sie weiter.
4. Berichte den Lauf (timetable_finish): wie viele Berichte, wie viele Einsätze darin, wie viele Fälle offen.`,
    },
  },
  {
    pack, key: "win_mandate", standard: true, category: "customers", contracts: ["mandate", "enquiry"], kpis: ["mandates_per_month"], trigger: { kind: "manual" },
    name: { en: "Win a mandate", de: "Einen Auftrag gewinnen" },
    summary: { en: "When someone who offers (an owner, a client, a provider) is interested: prepare the conversation, put the terms in writing and save the mandate once signed.", de: "Wenn jemand, der anbietet (ein Eigentümer, ein Auftraggeber, ein Anbieter), Interesse hat: das Gespräch vorbereiten, die Bedingungen schriftlich machen und den Auftrag speichern, sobald er unterschrieben ist." },
    body: {
      en: `1. Read our terms for mandates (knowledge_search, kind facts): what we take on, what we do for it, the commission, how long a mandate runs. Read the rule no_cold_contact: we only contact people who asked or agreed.
2. Save the interest (record_save on "mandate", status talking, with who offers, the kind, what it is about and where). Find out from public sources what can be found (the market, comparable offers) and prepare the founder's conversation in one page: what to ask, what to show, the honest assessment.
3. Put the proposed terms in writing for the founder to send or bring (document_create with about: kind mandate and its key). Terms that differ from ours need the founder's yes (desk_ask, kind approval).
4. Once signed, save it (record_save on "mandate", status signed, signedAt, endsOn, commission) with the signed paper hanging on it (file_save with about), and go on with "Present a mandate".
5. At the end of the month write mandates_per_month (kpi_record).`,
      de: `1. Lies unsere Bedingungen für Aufträge (knowledge_search, kind facts): was wir übernehmen, was wir dafür tun, die Provision, wie lange ein Auftrag läuft. Lies die Regel no_cold_contact: Wir sprechen nur Menschen an, die gefragt oder eingewilligt haben.
2. Speichere das Interesse (record_save auf „mandate“, Status talking, mit wer anbietet, der Art, worum es geht und wo). Finde aus öffentlichen Quellen heraus, was sich finden lässt (der Markt, vergleichbare Angebote), und bereite das Gespräch des Gründers auf einer Seite vor: was fragen, was zeigen, die ehrliche Einschätzung.
3. Halte die vorgeschlagenen Bedingungen schriftlich fest, damit der Gründer sie schicken oder mitbringen kann (document_create mit about: kind mandate und sein Schlüssel). Bedingungen, die von unseren abweichen, brauchen das Ja des Gründers (desk_ask, kind approval).
4. Ist er unterschrieben, speichere ihn (record_save auf „mandate“, Status signed, signedAt, endsOn, commission), mit der unterschriebenen Unterlage daran (file_save mit about), und mach mit „Einen Auftrag vorstellen“ weiter.
5. Schreib am Monatsende mandates_per_month fort (kpi_record).`,
    },
  },
  {
    pack, key: "present_mandate", standard: true, category: "customers", contracts: ["mandate"], kpis: [], trigger: { kind: "manual" },
    name: { en: "Present a mandate", de: "Einen Auftrag vorstellen" },
    summary: { en: "When a mandate is signed: write the presentation (an exposé, a profile, a summary) with every fact it must carry, and publish it where those looking will find it.", de: "Wenn ein Auftrag unterschrieben ist: die Vorstellung schreiben (ein Exposé, ein Profil, eine Übersicht) mit jeder Angabe, die sie tragen muss, und dort veröffentlichen, wo Suchende sie finden." },
    body: {
      en: `1. Read the mandate (record_query on "mandate") and what a presentation must say here (knowledge_search: the rule listing_facts names the facts that are required).
2. Collect the facts and the pictures from the owner and from what you can reach. A required fact that is missing you ask for (desk_ask); you never fill it in by guessing.
3. Write the presentation as a document on the mandate (document_create with about: kind mandate): what it is, for whom it fits, the facts, the price or the terms, the next step. It describes, it promises nothing the rule no_promises forbids.
4. Publishing needs the founder's yes (desk_ask, kind approval, with the document). Then publish it on the portals and channels the founder uses, or hand it over where you have no access, and note where it stands (record_save on "mandate", status active, listing).`,
      de: `1. Lies den Auftrag (record_query auf „mandate“) und was eine Vorstellung hier sagen muss (knowledge_search: Die Regel listing_facts nennt die Pflichtangaben).
2. Sammle die Angaben und die Bilder beim Eigentümer und aus dem, woran du herankommst. Eine fehlende Pflichtangabe fragst du ab (desk_ask); du füllst sie nie durch Raten.
3. Schreib die Vorstellung als Dokument am Auftrag (document_create mit about: kind mandate): was es ist, für wen es passt, die Angaben, Preis oder Bedingungen, der nächste Schritt. Sie beschreibt, sie verspricht nichts, was die Regel no_promises verbietet.
4. Veröffentlichen braucht das Ja des Gründers (desk_ask, kind approval, mit dem Dokument). Veröffentliche sie dann auf den Portalen und Kanälen, die der Gründer nutzt, oder gib sie weiter, wo du keinen Zugang hast, und halte fest, wo sie steht (record_save auf „mandate“, Status active, listing).`,
    },
  },
  {
    pack, key: "match_interests", standard: true, category: "customers", contracts: ["mandate", "enquiry", "appointment"], kpis: ["viewings_per_week"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "08:30" } },
    report: ["matched", "viewings_proposed"],
    name: { en: "Bring the right people together", de: "Die Richtigen zusammenbringen" },
    summary: { en: "Every morning: new interested parties are held against the active mandates; the ones that fit get a viewing or a meeting, the others an honest answer.", de: "Jeden Morgen: Neue Interessenten werden gegen die aktiven Aufträge gehalten; wer passt, bekommt eine Besichtigung oder ein Gespräch, die anderen eine ehrliche Antwort." },
    body: {
      en: `1. Read the active mandates (record_query on "mandate", status active) and the new interested parties (record_query on "enquiry", status new or answered).
2. For each interested party, check what they said they need against each mandate: what fits, what does not, what is unclear. Ask the one or two questions that decide it, instead of sending everything.
3. Where it fits, propose a viewing or a meeting (record_save on "appointment", status requested, with the mandate's key in mandate) and tell the owner in one line. Where it does not fit, say so kindly and keep them for what comes next (record_save on "enquiry").
4. What is said in a meeting about money or risk is documented as the rule advice_documented says, as a document on the enquiry (document_create with about).
5. Once a week write viewings_per_week (kpi_record) and report the run (timetable_finish): how many matched, how many viewings proposed.`,
      de: `1. Lies die aktiven Aufträge (record_query auf „mandate“, Status active) und die neuen Interessenten (record_query auf „enquiry“, Status new oder answered).
2. Halte für jeden Interessenten, was er braucht, gegen jeden Auftrag: was passt, was nicht, was unklar ist. Stell die ein, zwei Fragen, die es entscheiden, statt alles zu schicken.
3. Wo es passt, schlag eine Besichtigung oder ein Gespräch vor (record_save auf „appointment“, Status requested, mit dem Schlüssel des Auftrags in mandate) und sag es dem Eigentümer in einer Zeile. Wo es nicht passt, sag das freundlich und behalte ihn für das, was als Nächstes kommt (record_save auf „enquiry“).
4. Was in einem Gespräch über Geld oder Risiken gesagt wird, wird dokumentiert, wie die Regel advice_documented sagt, als Dokument an der Anfrage (document_create mit about).
5. Schreib einmal in der Woche viewings_per_week fort (kpi_record) und berichte den Lauf (timetable_finish): wie viele zusammengebracht, wie viele Besichtigungen vorgeschlagen.`,
    },
  },
  {
    pack, key: "collect_documents", standard: true, category: "customers", contracts: ["mandate"], kpis: ["days_to_close"], trigger: { kind: "manual" },
    name: { en: "Collect the papers", de: "Die Unterlagen einsammeln" },
    summary: { en: "When a deal comes close: a list of every paper it needs, who brings which, and a gentle reminder until all are there.", de: "Wenn ein Abschluss näher kommt: eine Liste jeder Unterlage, die er braucht, wer welche bringt, und eine freundliche Erinnerung, bis alle da sind." },
    body: {
      en: `1. Read which papers a deal of this kind needs (knowledge_search, kind template: the checklist of papers).
2. Make a table on the mandate (document_create with about: kind mandate; columns: paper, who brings it, asked on, there yes or no) and fill in what is already there (file_list with about).
3. Ask each person for what they bring, in one message with the whole list (mail_send, or hand it over). A paper that arrives you store on the mandate (file_save with about) and tick (document_edit).
4. Remind once a week of what is missing, never more often. What is still missing a week before the date of the deal goes to the founder (desk_ask).
5. When the deal is done, write the days from signing to deal into days_to_close (kpi_record) and go on with "Settle the commission".`,
      de: `1. Lies, welche Unterlagen ein Abschluss dieser Art braucht (knowledge_search, kind template: die Liste der Unterlagen).
2. Leg eine Tabelle am Auftrag an (document_create mit about: kind mandate; Spalten: Unterlage, wer bringt sie, angefragt am, da ja oder nein) und trag ein, was schon da ist (file_list mit about).
3. Bitte jede Person um das, was sie bringt, in einer Nachricht mit der ganzen Liste (mail_send, oder gib sie weiter). Eine Unterlage, die ankommt, legst du am Auftrag ab (file_save mit about) und hakst sie ab (document_edit).
4. Erinnere einmal in der Woche an das, was fehlt, nie öfter. Was eine Woche vor dem Termin des Abschlusses noch fehlt, geht an den Gründer (desk_ask).
5. Ist der Abschluss erfolgt, schreib die Tage von der Unterschrift bis zum Abschluss in days_to_close (kpi_record) und mach mit „Die Provision abrechnen“ weiter.`,
    },
  },
  {
    pack, key: "settle_commission", standard: true, category: "finance", contracts: ["mandate", "invoice"], kpis: ["commission_per_month"], trigger: { kind: "manual" },
    name: { en: "Settle the commission", de: "Die Provision abrechnen" },
    summary: { en: "When a deal is done: invoice the commission as agreed in the mandate, to whoever owes it, and close the mandate.", de: "Wenn ein Abschluss erfolgt ist: die Provision so abrechnen, wie im Auftrag vereinbart, an den, der sie schuldet, und den Auftrag schließen." },
    body: {
      en: `1. Read the mandate (record_query on "mandate"): the agreed commission, who owes it, the price or value of the deal. Where the mandate does not say it unambiguously, ask the founder (desk_ask); a commission is never worked out by guessing.
2. Write the invoice as "Write an invoice" says (record_save on "invoice", with the mandate's owner or the other party as customer), and send it or hand it to the founder.
3. Close the mandate (record_save on "mandate", status done) and thank the owner in one line.
4. At the end of the month write commission_per_month (kpi_record).`,
      de: `1. Lies den Auftrag (record_query auf „mandate“): die vereinbarte Provision, wer sie schuldet, Preis oder Wert des Abschlusses. Wo der Auftrag es nicht eindeutig sagt, frag den Gründer (desk_ask); eine Provision wird nie geraten.
2. Schreib die Rechnung, wie „Eine Rechnung schreiben“ sagt (record_save auf „invoice“, mit dem Auftraggeber oder der anderen Seite als customer), und verschick sie oder gib sie dem Gründer.
3. Schließ den Auftrag (record_save auf „mandate“, Status done) und bedank dich beim Auftraggeber in einer Zeile.
4. Schreib am Monatsende commission_per_month fort (kpi_record).`,
    },
  },
  {
    pack, key: "review_renewals", standard: true, category: "customers", contracts: ["agreement", "customer", "service_case"], kpis: ["renewal_rate"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "09:00", weekdays: [3] } },
    report: ["coming_up", "prepared", "renewed", "ended"],
    name: { en: "Prepare renewals", de: "Verlängerungen vorbereiten" },
    summary: { en: "Every Wednesday: contracts whose renewal or notice date comes close are prepared, with an honest look at whether they still fit.", de: "Jeden Mittwoch: Verträge, deren Verlängerung oder Kündigungsfrist näher kommt, werden vorbereitet, mit einem ehrlichen Blick darauf, ob sie noch passen." },
    body: {
      en: `1. Find the running contracts whose renewsOn or last notice day falls within the next 90 days (record_query on "agreement", status active). A notice period counts back from renewsOn by noticeDays.
2. For each, look at what happened since it began: the customer's cases (record_query on "service_case"), what they told us, what changed in their life or business as far as we know. Mark it renewal_due.
3. Prepare the conversation in a few lines: does it still fit, what would be better, what it costs. Advice on money or risk is documented as the rule advice_documented says; nothing is promised that the rule no_promises forbids.
4. Write to the customer under the rules messages_need_yes and renewal_contacts (desk_ask, kind approval, then mail_send), and write each contact into the journal with the agreement as a key (journal_write, type agreement.reviewed).
5. Save what came of it (record_save on "agreement": renewed with the new renewsOn, or ending with the reason). Once a month write renewal_rate (kpi_record).
6. Report the run (timetable_finish): how many coming up, prepared, renewed, ended.`,
      de: `1. Finde die laufenden Verträge, deren renewsOn oder letzter Kündigungstag in die nächsten 90 Tage fällt (record_query auf „agreement“, Status active). Eine Kündigungsfrist zählt von renewsOn um noticeDays zurück.
2. Sieh dir für jeden an, was seit Beginn passiert ist: die Fälle des Kunden (record_query auf „service_case“), was er uns gesagt hat, was sich in seinem Leben oder Geschäft geändert hat, soweit wir es wissen. Markiere ihn als renewal_due.
3. Bereite das Gespräch in wenigen Zeilen vor: Passt er noch, was wäre besser, was kostet es. Beratung zu Geld oder Risiken wird dokumentiert, wie die Regel advice_documented sagt; versprochen wird nichts, was die Regel no_promises verbietet.
4. Schreib dem Kunden unter den Regeln messages_need_yes und renewal_contacts (desk_ask, kind approval, dann mail_send), und schreib jeden Kontakt mit dem Vertrag als Schlüssel ins Journal (journal_write, type agreement.reviewed).
5. Speichere, was daraus wurde (record_save auf „agreement“: renewed mit dem neuen renewsOn, oder ending mit dem Grund). Schreib einmal im Monat renewal_rate fort (kpi_record).
6. Berichte den Lauf (timetable_finish): wie viele anstehen, vorbereitet, verlängert, beendet.`,
    },
  },
  {
    pack, key: "handle_service_case", standard: true, category: "customers", contracts: ["service_case", "agreement", "customer"], kpis: ["open_cases", "case_days"],
    trigger: { kind: "event", sources: ["email", "mailbox"] },
    name: { en: "See a case through", de: "Einen Fall durchbringen" },
    summary: { en: "When a customer reports a claim, a defect or a change: take it in, pass it on with everything needed, and follow it until it is settled.", de: "Wenn ein Kunde einen Schaden, einen Mangel oder eine Änderung meldet: aufnehmen, mit allem Nötigen weitergeben und dranbleiben, bis er erledigt ist." },
    body: {
      en: `1. Read the message (incoming_get, or mail_read) and find the customer and the contract it concerns (record_query on "customer" and "agreement").
2. Save the case (record_save on "service_case", status open, kind, what was said in their words, openedAt). Tell the customer the same day that it arrived, what happens next and what you need from them (mail_send under the rule messages_need_yes, or hand it over).
3. Collect what the partner needs (pictures, papers, dates) and pass the case on to the partner it belongs to (the insurer, the owner, the craftsman) with everything in one message; save it waiting_for_partner.
4. Look at each open case once a week: where nobody moved for a week, ask once; where a decision is due that costs money or changes the contract, ask the founder (desk_ask). Never promise the customer an outcome the partner decides.
5. When it is settled, tell the customer, save it settled or rejected with closedAt, and write open_cases and case_days (kpi_record).`,
      de: `1. Lies die Nachricht (incoming_get, oder mail_read) und finde den Kunden und den Vertrag, um den es geht (record_query auf „customer“ und „agreement“).
2. Speichere den Fall (record_save auf „service_case“, Status open, kind, was gesagt wurde in ihren Worten, openedAt). Sag dem Kunden noch am selben Tag, dass er angekommen ist, was als Nächstes passiert und was du von ihm brauchst (mail_send unter der Regel messages_need_yes, oder gib es weiter).
3. Sammle, was der Partner braucht (Bilder, Unterlagen, Termine), und gib den Fall an den Partner weiter, zu dem er gehört (den Versicherer, den Eigentümer, den Handwerker), mit allem in einer Nachricht; speichere ihn als waiting_for_partner.
4. Sieh dir jeden offenen Fall einmal in der Woche an: Wo sich eine Woche niemand bewegt hat, frag einmal nach; wo eine Entscheidung ansteht, die Geld kostet oder den Vertrag ändert, frag den Gründer (desk_ask). Versprich dem Kunden nie ein Ergebnis, das der Partner entscheidet.
5. Ist er erledigt, sag es dem Kunden, speichere ihn als settled oder rejected mit closedAt, und schreib open_cases und case_days fort (kpi_record).`,
    },
  },
  {
    pack, key: "confirm_appointments", standard: true, category: "customers", contracts: ["appointment"], kpis: ["appointments_per_week", "no_show_rate"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "08:00" } },
    report: ["reminded", "confirmed", "no_shows"],
    name: { en: "Confirm and remind appointments", de: "Termine bestätigen und erinnern" },
    summary: { en: "Every morning: new requests confirmed, tomorrow's appointments reminded, yesterday's that did not happen noted.", de: "Jeden Morgen: neue Anfragen bestätigt, die Termine von morgen erinnert, die von gestern, die nicht stattfanden, festgehalten." },
    body: {
      en: `1. Read how appointments work here (knowledge_search, kind facts: how to book, how to cancel, who does what) and the rule reminder_hours.
2. New requests (record_query on "appointment", status requested): confirm each where the calendar has room, or propose two other times. Save it confirmed with start and who it is with.
3. Appointments within the time the rule reminder_hours names: remind each once, with the time, the place and how to cancel (mail_send, or hand the text over where you cannot reach the channel). The rule reminders_per_appointment counts it; write each into the journal with the appointment as a key (journal_write, type appointment.reminded) and save it reminded.
4. Yesterday's appointments: whoever came is done; whoever did not come and did not cancel is no_show. Ask the founder or the member who held it where you cannot tell (desk_ask), never guess.
5. Write appointments_per_week and no_show_rate once a week (kpi_record).
6. Report the run (timetable_finish): how many reminded, confirmed and missed.`,
      de: `1. Lies, wie Termine hier laufen (knowledge_search, kind facts: wie man bucht, wie man absagt, wer was macht), und die Regel reminder_hours.
2. Neue Anfragen (record_query auf „appointment“, Status requested): bestätige jede, wo der Kalender Platz hat, oder schlag zwei andere Zeiten vor. Speichere sie als confirmed mit Beginn und bei wem.
3. Termine innerhalb der Zeit, die die Regel reminder_hours nennt: erinnere jeden einmal, mit Uhrzeit, Ort und wie man absagt (mail_send, oder gib den Text weiter, wo du den Kanal nicht erreichst). Die Regel reminders_per_appointment zählt das; schreib jede Erinnerung mit dem Termin als Schlüssel ins Journal (journal_write, type appointment.reminded) und speichere ihn als reminded.
4. Die Termine von gestern: Wer da war, ist done; wer nicht kam und nicht abgesagt hat, ist no_show. Frag den Gründer oder das Mitglied, das den Termin hatte, wo du es nicht weißt (desk_ask), rate nie.
5. Schreib einmal in der Woche appointments_per_week und no_show_rate fort (kpi_record).
6. Berichte den Lauf (timetable_finish): wie viele erinnert, bestätigt und ausgefallen.`,
    },
  },
  {
    pack, key: "fill_cancellation", standard: true, category: "customers", contracts: ["appointment"], kpis: ["cancellations_filled"], trigger: { kind: "manual" },
    name: { en: "Fill a cancelled slot", de: "Einen abgesagten Termin füllen" },
    summary: { en: "When someone cancels: offer the slot to those waiting for one, first come first served, and save who takes it.", de: "Wenn jemand absagt: den Termin denen anbieten, die auf einen warten, wer zuerst zusagt, bekommt ihn, und festhalten, wer ihn nimmt." },
    body: {
      en: `1. Save the cancelled appointment as cancelled (record_save on "appointment"), with the reason if one was given.
2. Find who is waiting for a slot like this one (record_query on "appointment", status waiting): the same kind of appointment, someone it suits by what they told us.
3. Offer it to them in the order they have waited, at most three at once, with a time until when they can say yes (mail_send, or hand the texts over). Messages to customers follow the rule messages_need_yes.
4. The first yes gets it: save that appointment confirmed with the start, tell the others kindly that it is taken, and leave them waiting.
5. Once a week write cancellations_filled (kpi_record): cancelled slots that were taken again.`,
      de: `1. Speichere den abgesagten Termin als cancelled (record_save auf „appointment“), mit dem Grund, wenn einer genannt wurde.
2. Finde, wer auf einen Termin wie diesen wartet (record_query auf „appointment“, Status waiting): dieselbe Art Termin, jemand, dem er nach dem, was er uns gesagt hat, passt.
3. Biete ihn in der Reihenfolge an, in der sie warten, höchstens dreien zugleich, mit einer Zeit, bis wann sie zusagen können (mail_send, oder gib die Texte weiter). Nachrichten an Kunden folgen der Regel messages_need_yes.
4. Die erste Zusage bekommt ihn: Speichere diesen Termin als confirmed mit Beginn, sag den anderen freundlich, dass er vergeben ist, und lass sie weiter warten.
5. Schreib einmal in der Woche cancellations_filled fort (kpi_record): abgesagte Termine, die wieder belegt wurden.`,
    },
  },
  {
    pack, key: "after_appointment", standard: true, category: "customers", contracts: ["appointment", "customer"], kpis: ["returning_customers"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "17:30" } },
    report: ["followed_up", "next_booked"],
    name: { en: "Follow up after a visit", de: "Nach einem Besuch nachfassen" },
    summary: { en: "Every evening: whoever had an appointment today gets what they need next, and the next appointment where one is due.", de: "Jeden Abend: Wer heute einen Termin hatte, bekommt, was er als Nächstes braucht, und den nächsten Termin, wo einer fällig ist." },
    body: {
      en: `1. Find today's appointments that are done (record_query on "appointment") and the customer each belongs to (record_query on "customer").
2. For each, decide from what we know whether something is due: the next appointment of a series, a note that was promised, or nothing. Nothing is a good answer; do not write without a reason.
3. Where something is due, write it in one short message and, for a series, propose the next time (mail_send under the rule messages_need_yes, or hand it over). A next appointment you save as requested.
4. Note on the customer what was done and what comes next (record_save on "customer", notes); that is how the next visit starts well.
5. Report the run (timetable_finish): how many followed up and how many booked a next appointment.`,
      de: `1. Finde die heutigen Termine, die done sind (record_query auf „appointment“), und den Kunden, zu dem jeder gehört (record_query auf „customer“).
2. Entscheide für jeden aus dem, was wir wissen, ob etwas fällig ist: der nächste Termin einer Reihe, eine versprochene Notiz, oder nichts. Nichts ist eine gute Antwort; schreib nicht ohne Anlass.
3. Wo etwas fällig ist, schreib es in einer kurzen Nachricht und schlag bei einer Reihe die nächste Zeit vor (mail_send unter der Regel messages_need_yes, oder gib sie weiter). Einen nächsten Termin speicherst du als requested.
4. Halte am Kunden fest, was gemacht wurde und was als Nächstes kommt (record_save auf „customer“, notes); so beginnt der nächste Besuch gut.
5. Berichte den Lauf (timetable_finish): wie viele nachgefasst und wie viele einen nächsten Termin gebucht haben.`,
    },
  },
  {
    pack, key: "send_invoice", standard: true, category: "finance", contracts: ["invoice", "customer"], kpis: ["revenue_per_month"], trigger: { kind: "manual" },
    name: { en: "Write an invoice", de: "Eine Rechnung schreiben" },
    summary: { en: "When something is done that is paid for: write the invoice from our terms, send it and note when it is due.", de: "Wenn etwas erledigt ist, wofür bezahlt wird: die Rechnung nach unseren Bedingungen schreiben, verschicken und festhalten, wann sie fällig ist." },
    body: {
      en: `1. Find what is to be invoiced: an accepted offer, appointments that are done, a finished project or a month of a running contract. Read our invoice terms (knowledge_search, kind facts): what every invoice must say, the payment term.
2. Check that it was not invoiced already (record_query on "invoice" with the customer), and that the customer's billing address is there (record_query on "customer"); ask the founder for what is missing (desk_ask), never invent an address or a tax number.
3. Write the invoice in the accounting tool the founder uses, or as a file (file_save) where there is none, with every item, the amount and the due date. Our invoice number comes from that tool, never from you.
4. Save it (record_save on "invoice", direction outgoing, status open, customer, total, issuedAt, dueAt, fileId) and send it (mail_send with the file), or hand it to the founder.
5. At the end of the month write revenue_per_month: what was invoiced (kpi_record).`,
      de: `1. Finde, was abzurechnen ist: ein angenommenes Angebot, erledigte Termine, ein erreichtes Ziel oder ein Monat eines laufenden Vertrags. Lies unsere Rechnungsbedingungen (knowledge_search, kind facts): was auf jeder Rechnung stehen muss, das Zahlungsziel.
2. Prüfe, dass es noch nicht abgerechnet ist (record_query auf „invoice“ mit dem Kunden), und dass die Rechnungsadresse des Kunden da ist (record_query auf „customer“); frag den Gründer, was fehlt (desk_ask), erfinde nie eine Adresse oder Steuernummer.
3. Schreib die Rechnung im Buchhaltungswerkzeug, das der Gründer nutzt, oder als Datei (file_save), wo es keines gibt, mit jeder Position, dem Betrag und der Fälligkeit. Unsere Rechnungsnummer kommt aus diesem Werkzeug, nie von dir.
4. Speichere sie (record_save auf „invoice“, direction outgoing, Status open, customer, total, issuedAt, dueAt, fileId) und verschick sie (mail_send mit der Datei), oder gib sie dem Gründer.
5. Schreib am Monatsende revenue_per_month fort: was abgerechnet wurde (kpi_record).`,
    },
  },
  {
    pack, key: "chase_payments", standard: true, category: "finance", contracts: ["invoice"], kpis: ["overdue_receivables", "days_to_payment"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "09:30", weekdays: [2] } },
    report: ["paid", "overdue_invoices", "reminders_sent"],
    name: { en: "Keep invoices paid", de: "Rechnungen nachhalten" },
    summary: { en: "Every Tuesday: what was paid is marked paid, what is overdue gets the next friendly step.", de: "Jeden Dienstag: Was bezahlt ist, wird als bezahlt markiert, was überfällig ist, bekommt die nächste freundliche Stufe." },
    body: {
      en: `1. Find what was paid since last week: from the bank statements or payment notices you can reach (mail_search, incoming_list), or ask the founder once for a list (desk_ask). Save each invoice that was paid (record_save on "invoice", status paid) before anyone is reminded.
2. List outgoing invoices that are open and past their due date (record_query on "invoice"), and read what was already sent for each (journal_query, type invoice.reminded, refs invoice).
3. The steps follow the rule reminder_days (days after the due date): a friendly reminder, a first reminder, a second reminder. Send the step that is due (mail_send) and write it into the journal with the invoice as a key (journal_write, type invoice.reminded, with the step).
4. After the second reminder do nothing further yourself: ask the founder whether to call, stop the work or hand it on (desk_ask).
5. Write overdue_receivables and days_to_payment (kpi_record) and report the run (timetable_finish).`,
      de: `1. Finde, was seit letzter Woche bezahlt wurde: aus Kontoauszügen oder Zahlungsmeldungen, an die du herankommst (mail_search, incoming_list), oder bitte den Gründer einmal um eine Liste (desk_ask). Speichere jede bezahlte Rechnung (record_save auf „invoice“, Status paid), bevor jemand erinnert wird.
2. Liste Ausgangsrechnungen, die offen und überfällig sind (record_query auf „invoice“), und lies, was für jede schon verschickt wurde (journal_query, type invoice.reminded, refs invoice).
3. Die Stufen folgen der Regel reminder_days (Tage nach Fälligkeit): eine freundliche Erinnerung, eine erste Mahnung, eine zweite Mahnung. Verschick die fällige Stufe (mail_send) und schreib sie mit der Rechnung als Schlüssel ins Journal (journal_write, type invoice.reminded, mit der Stufe).
4. Nach der zweiten Mahnung unternimm selbst nichts weiter: frag den Gründer, ob anrufen, die Arbeit anhalten oder weitergeben (desk_ask).
5. Schreib overdue_receivables und days_to_payment fort (kpi_record) und berichte den Lauf (timetable_finish).`,
    },
  },
  {
    pack, key: "answer_enquiry", standard: true, category: "customers", contracts: ["enquiry"], kpis: ["enquiries_per_week", "enquiry_response_hours"],
    trigger: { kind: "event", sources: ["email", "mailbox"] },
    name: { en: "Answer an enquiry", de: "Eine Anfrage beantworten" },
    summary: { en: "When someone asks about what we offer: answer the same day, ask what is needed for an offer, and note it so nothing is lost.", de: "Wenn jemand nach unserem Angebot fragt: am selben Tag antworten, fragen, was für ein Angebot fehlt, und es festhalten, damit nichts verloren geht." },
    body: {
      en: `1. Read the enquiry where it arrived (incoming_get, or mail_read for a message in the mailbox). An enquiry that came another way (a call note, a form, a message) the founder or a member of your team passes to you; you take it in the same way.
2. Look whether this person asked before (record_query on "enquiry" and "customer" with their name or address). A second enquiry is answered as the continuation of the first, not as a stranger's.
3. Save it (record_save on "enquiry", status new, with who, channel, what they ask in their words, and the stage of the customer journey it belongs to if you know it). Then write the KPI enquiries_per_week at the end of the week (kpi_record).
4. Read what we offer and how we answer (knowledge_search, kind facts and template: the offer terms and the answers we give). If the enquiry does not fit what we do, say so kindly and, where you can, name who could help; mark it not_a_fit.
5. Answer within the time the rule enquiry_answer_hours says: thank them, answer what can be answered now, and ask only the questions without which no offer can be made (at most three). Send it with mail_send, or give the founder the finished text where you have no access to the channel.
6. Save the answer on the enquiry (record_save on "enquiry", status answered, answeredAt), and write the hours it took into the KPI enquiry_response_hours once a day (kpi_record).
7. If everything for an offer is there, go on with "Make an offer". If the enquiry is large or unusual, ask the founder first in one question with your proposal (desk_ask).`,
      de: `1. Lies die Anfrage dort, wo sie angekommen ist (incoming_get, oder mail_read für eine Nachricht im Postfach). Eine Anfrage, die auf anderem Weg kam (eine Telefonnotiz, ein Formular, eine Nachricht), gibt dir der Gründer oder ein Mitglied deines Teams; du nimmst sie genauso auf.
2. Sieh nach, ob diese Person schon einmal gefragt hat (record_query auf „enquiry“ und „customer“ mit Name oder Adresse). Eine zweite Anfrage wird als Fortsetzung der ersten beantwortet, nicht wie die eines Fremden.
3. Speichere sie (record_save auf „enquiry“, Status new, mit wer, Kanal, was gefragt wird in ihren Worten, und der Station im Kundenweg, wenn du sie kennst). Schreibe am Ende der Woche die KPI enquiries_per_week fort (kpi_record).
4. Lies, was wir anbieten und wie wir antworten (knowledge_search, kind facts und template: die Angebotsbedingungen und die Antworten, die wir geben). Passt die Anfrage nicht zu dem, was wir tun, sag das freundlich und nenne, wo du kannst, wer helfen könnte; markiere sie not_a_fit.
5. Antworte in der Zeit, die die Regel enquiry_answer_hours nennt: bedanke dich, beantworte, was jetzt schon geht, und frag nur, was für ein Angebot unbedingt fehlt (höchstens drei Fragen). Schick sie mit mail_send, oder gib dem Gründer den fertigen Text, wo du keinen Zugang zum Kanal hast.
6. Speichere die Antwort an der Anfrage (record_save auf „enquiry“, Status answered, answeredAt) und schreibe einmal am Tag die Stunden bis zur Antwort in die KPI enquiry_response_hours (kpi_record).
7. Ist alles für ein Angebot da, mach mit „Ein Angebot machen“ weiter. Ist die Anfrage groß oder ungewöhnlich, frag zuerst den Gründer in einer Frage mit deinem Vorschlag (desk_ask).`,
    },
  },
  {
    pack, key: "make_offer", standard: true, category: "customers", contracts: ["offer", "enquiry"], kpis: ["open_offers"], trigger: { kind: "manual" },
    name: { en: "Make an offer", de: "Ein Angebot machen" },
    summary: { en: "When an enquiry has what an offer needs: write it from our terms, get the yes it needs, send it and set the day to follow up.", de: "Wenn eine Anfrage hat, was ein Angebot braucht: es aus unseren Bedingungen schreiben, das nötige Ja holen, verschicken und den Tag zum Nachfassen setzen." },
    body: {
      en: `1. Read the enquiry (record_query on "enquiry") and our offer terms (knowledge_search, kind facts): what we offer, at what price, what is included and what is not, how long an offer holds.
2. Write the offer in the customer's words: what they asked for, what they get, what it costs, until when it holds, and the one next step. No more than one page. A document you make for it you hang on the enquiry (document_create with about).
3. Save it (record_save on "offer", status draft, with the enquiry's key, who, scope, amount and validUntil). Above the amount the rule offer_needs_yes names, the platform keeps it a draft until the founder said yes: ask with the whole offer (desk_ask, kind approval) and put the approval's id on the offer.
4. Send it (mail_send) or hand the founder the finished text where you cannot reach the channel. Save it as sent with sentAt and followUpOn (two working days later unless the customer named a day), and mark the enquiry offered (record_save on "enquiry").
5. Write the KPI open_offers (kpi_record): offers sent and not yet answered.`,
      de: `1. Lies die Anfrage (record_query auf „enquiry“) und unsere Angebotsbedingungen (knowledge_search, kind facts): was wir anbieten, zu welchem Preis, was enthalten ist und was nicht, wie lange ein Angebot gilt.
2. Schreib das Angebot in den Worten des Kunden: was er gefragt hat, was er bekommt, was es kostet, bis wann es gilt, und den einen nächsten Schritt. Nicht mehr als eine Seite. Ein Dokument, das du dafür machst, hängst du an die Anfrage (document_create mit about).
3. Speichere es (record_save auf „offer“, Status draft, mit dem Schlüssel der Anfrage, wer, Leistung, Betrag und validUntil). Über dem Betrag, den die Regel offer_needs_yes nennt, hält die Plattform es als Entwurf, bis der Gründer Ja gesagt hat: frag mit dem ganzen Angebot (desk_ask, kind approval) und setz die id der Freigabe ans Angebot.
4. Verschick es (mail_send) oder gib dem Gründer den fertigen Text, wo du den Kanal nicht erreichst. Speichere es als sent mit sentAt und followUpOn (zwei Werktage später, wenn der Kunde keinen Tag genannt hat), und markiere die Anfrage als offered (record_save auf „enquiry“).
5. Schreib die KPI open_offers fort (kpi_record): verschickte Angebote ohne Antwort.`,
    },
  },
  {
    pack, key: "follow_up_offer", standard: true, category: "customers", contracts: ["offer", "enquiry", "customer"], kpis: ["offer_win_rate", "open_offers"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "09:00" } },
    report: ["followed_up", "won", "lost"],
    name: { en: "Follow up offers", de: "Angebote nachfassen" },
    summary: { en: "Every morning: each offer whose day has come gets a short, useful follow-up, until there is a yes or a no.", de: "Jeden Morgen: Jedes Angebot, dessen Tag gekommen ist, bekommt ein kurzes, hilfreiches Nachfassen, bis ein Ja oder ein Nein da ist." },
    body: {
      en: `1. Find the offers that are sent and whose followUpOn is today or earlier (record_query on "offer"), and look for answers that came since (mail_search with the customer's address).
2. An answer that says yes: save the offer accepted, make the person a customer (record_save on "customer"), mark the enquiry won, and tell the founder in one line. An answer that says no: save it declined with the reason in their words (lostReason) and the enquiry lost; do not argue.
3. No answer: follow up once, short and useful: one thing that helps them decide (an answer to their likely question, an example, a date), never only "did you see our offer". The rule offer_followups says how often per offer; write each follow-up into the journal with the offer as a key (journal_write, type offer.followed_up), so it is counted. Set the next followUpOn.
4. An offer past its validUntil without an answer: save it expired and the enquiry lost, reason "no answer".
5. Once a week, write offer_win_rate (offers decided in the last 90 days that were accepted) and open_offers (kpi_record).
6. Report the run (timetable_finish): how many followed up, won and lost. Name a pattern in the reasons for no, if one shows, so the weekly review can act on it.`,
      de: `1. Finde die verschickten Angebote, deren followUpOn heute oder früher ist (record_query auf „offer“), und sieh nach Antworten, die seitdem kamen (mail_search mit der Adresse des Kunden).
2. Eine Antwort, die Ja sagt: Speichere das Angebot als accepted, mach die Person zum Kunden (record_save auf „customer“), markiere die Anfrage als won und sag es dem Gründer in einer Zeile. Eine Antwort, die Nein sagt: Speichere es als declined mit dem Grund in ihren Worten (lostReason) und die Anfrage als lost; diskutiere nicht.
3. Keine Antwort: einmal nachfassen, kurz und hilfreich: eine Sache, die bei der Entscheidung hilft (eine Antwort auf ihre wahrscheinliche Frage, ein Beispiel, ein Termin), nie nur „Haben Sie unser Angebot gesehen“. Wie oft je Angebot, sagt die Regel offer_followups; schreib jedes Nachfassen mit dem Angebot als Schlüssel ins Journal (journal_write, type offer.followed_up), damit es gezählt wird. Setz das nächste followUpOn.
4. Ein Angebot nach seinem validUntil ohne Antwort: als expired speichern und die Anfrage als lost, Grund „keine Antwort“.
5. Einmal in der Woche offer_win_rate (in den letzten 90 Tagen entschiedene Angebote, die angenommen wurden) und open_offers fortschreiben (kpi_record).
6. Berichte den Lauf (timetable_finish): wie viele nachgefasst, gewonnen und verloren. Nenne ein Muster in den Gründen für ein Nein, wenn sich eines zeigt, damit der Wochenrückblick daran arbeiten kann.`,
    },
  },
  {
    pack, key: "check_in_customers", standard: true, category: "customers", contracts: ["customer"], kpis: ["returning_customers"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "10:00", weekdays: [2] } },
    report: ["checked_in", "answered", "came_back"],
    name: { en: "Check in with customers", de: "Bei Kunden nachfragen" },
    summary: { en: "Every Tuesday: a few customers whose moment has come hear from us with something useful, so they come back before they need to look elsewhere.", de: "Jeden Dienstag: Einige Kunden, deren Moment gekommen ist, hören mit etwas Nützlichem von uns, damit sie wiederkommen, bevor sie woanders suchen müssen." },
    body: {
      en: `1. Read how we look after customers (knowledge_search, kind guideline): when we get in touch, what we never do.
2. Find the customers whose moment has come (record_query on "customer"): the time since they last bought is about the time after which people like them need it again, or something happened that concerns them. Only customers who agreed to hear from us.
3. For each, write one short message with something useful for them (a reminder that fits what they bought, a tip, a date), never a discount out of nothing. The rule checkin_per_customer says how often one person may hear from us; write each into the journal with the customer as a key (journal_write, type customer.checked_in).
4. Messages to customers need the founder's yes as the rule messages_need_yes says: put the week's messages as one approval (desk_ask, kind approval), then send them (mail_send) or hand them over.
5. Note on the customer what came of it (record_save on "customer", notes). Once a month write returning_customers (kpi_record).
6. Report the run (timetable_finish): how many written to, how many answered, how many bought again.`,
      de: `1. Lies, wie wir uns um Kunden kümmern (knowledge_search, kind guideline): wann wir uns melden, was wir nie tun.
2. Finde die Kunden, deren Moment gekommen ist (record_query auf „customer“): Die Zeit seit ihrem letzten Kauf ist etwa die Zeit, nach der Menschen wie sie es wieder brauchen, oder es ist etwas passiert, das sie betrifft. Nur Kunden, die von uns hören wollen.
3. Schreib jedem eine kurze Nachricht mit etwas Nützlichem für ihn (eine Erinnerung, die zu dem passt, was er gekauft hat, ein Tipp, ein Termin), nie einen Rabatt aus dem Nichts. Wie oft eine Person von uns hören darf, sagt die Regel checkin_per_customer; schreib jede mit dem Kunden als Schlüssel ins Journal (journal_write, type customer.checked_in).
4. Nachrichten an Kunden brauchen das Ja des Gründers, wie die Regel messages_need_yes sagt: Leg die Nachrichten der Woche als eine Freigabe vor (desk_ask, kind approval), dann verschick sie (mail_send) oder gib sie weiter.
5. Halte am Kunden fest, was daraus wurde (record_save auf „customer“, notes). Schreib einmal im Monat returning_customers fort (kpi_record).
6. Berichte den Lauf (timetable_finish): wie vielen geschrieben, wie viele geantwortet, wie viele wieder gekauft haben.`,
    },
  },
  {
    pack, key: "ask_for_referral", standard: true, category: "customers", contracts: ["customer", "enquiry"], kpis: ["referrals_per_month"], trigger: { kind: "manual" },
    name: { en: "Ask for a recommendation", de: "Um eine Empfehlung bitten" },
    summary: { en: "When a customer is visibly happy: ask once, plainly, whether they know someone it would help, and make it easy to pass on.", de: "Wenn ein Kunde sichtbar zufrieden ist: einmal, schlicht, fragen, ob er jemanden kennt, dem es helfen würde, und das Weitergeben leicht machen." },
    body: {
      en: `1. Only after something good happened for this customer: a result, a thank-you, a good review. Read how we look after customers (knowledge_search, kind guideline).
2. Check that we have not asked this person in the last year: the rule referral_per_customer counts it (journal_query with the customer as a key).
3. Write one short message: thank them for the concrete thing, ask whether they know someone in the same situation, and give them one sentence and a link they can pass on. Nothing in return: no discount and no gift for a recommendation.
4. Put it to the founder as the rule messages_need_yes says (desk_ask, kind approval), send it (mail_send) and write it into the journal with the customer as a key (journal_write, type referral.asked).
5. When someone comes by that recommendation, note who sent them on the new enquiry (record_save on "enquiry") and thank the customer who did. Write referrals_per_month at the end of the month (kpi_record).`,
      de: `1. Nur nachdem für diesen Kunden etwas Gutes passiert ist: ein Ergebnis, ein Dank, eine gute Bewertung. Lies, wie wir uns um Kunden kümmern (knowledge_search, kind guideline).
2. Prüfe, dass wir diese Person im letzten Jahr nicht gefragt haben: Die Regel referral_per_customer zählt es (journal_query mit dem Kunden als Schlüssel).
3. Schreib eine kurze Nachricht: Danke für das Konkrete, frag, ob er jemanden in derselben Lage kennt, und gib ihm einen Satz und einen Link, den er weitergeben kann. Keine Gegenleistung: kein Rabatt und kein Geschenk für eine Empfehlung.
4. Leg sie dem Gründer vor, wie die Regel messages_need_yes sagt (desk_ask, kind approval), verschick sie (mail_send) und schreib sie mit dem Kunden als Schlüssel ins Journal (journal_write, type referral.asked).
5. Kommt jemand über diese Empfehlung, halte an der neuen Anfrage fest, wer ihn geschickt hat (record_save auf „enquiry“), und bedank dich bei dem Kunden. Schreib am Monatsende referrals_per_month fort (kpi_record).`,
    },
  },
  {
    pack, key: "plan_content_week", standard: true, category: "content", kpis: ["posts_per_week"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "08:00", weekdays: [1] } },
    report: ["posts_planned", "channels"],
    name: { en: "Plan the week's content", de: "Inhalte der Woche planen" },
    summary: { en: "Every Monday: what goes out this week, on which channel, and why this and not something else.", de: "Jeden Montag: was diese Woche rausgeht, auf welchem Kanal, und warum das und nichts anderes." },
    body: {
      en: `1. Read the plan in your briefing: who the product is for and what counts this quarter. Every post serves one of those things or is left out.
2. Read what worked: last week's growth report and the lessons document (knowledge_search, kind report and guideline), and the posts of the last four weeks (record_query on "post").
3. Read what users asked and said last week (record_query on "feedback" and "mention"). Their words are the best subjects.
4. Propose the week: the posts the concept and the rules for each channel call for, not a number that fits a working week. Each with channel, day, subject in one sentence, the number it should move, and which earlier post it builds on or deliberately differs from.
5. Check the rules for how often each channel may be posted to (rule_list) and keep within them.
6. Save each planned post (record_save on "post", status planned, with the day in plannedFor). If there is no calendar that shows posts by plannedFor yet, set one up (timetable_calendar_save), so the founder sees the plan by its days in the timetable. Then put the week to the founder as one question (desk_ask): which to write, which to drop.
7. Record the KPI posts_per_week for last week (kpi_record).`,
      de: `1. Lies den Plan in deinem Briefing: für wen das Produkt ist und was in diesem Quartal zählt. Jeder Beitrag dient einem davon oder fällt weg.
2. Lies, was gewirkt hat: den Growth-Bericht der Vorwoche und das Dokument mit den Lehren (knowledge_search, kind report und guideline) sowie die Beiträge der letzten vier Wochen (record_query auf „post“).
3. Lies, was Nutzer letzte Woche gefragt und gesagt haben (record_query auf „feedback“ und „mention“). Ihre Worte sind die besten Themen.
4. Schlage die Woche vor: die Beiträge, die das Konzept und die Regeln je Kanal verlangen, nicht eine Zahl, die in eine Arbeitswoche passt. Jeder mit Kanal, Tag, Thema in einem Satz, der Zahl, die er bewegen soll, und auf welchen früheren Beitrag er aufbaut oder von welchem er bewusst abweicht.
5. Prüfe die Regeln, wie oft auf jedem Kanal gepostet werden darf (rule_list), und bleibe darin.
6. Speichere jeden geplanten Beitrag (record_save auf „post“, Status planned, mit dem Tag in plannedFor). Gibt es noch keinen Kalender, der Beiträge nach plannedFor zeigt, richte einen ein (timetable_calendar_save), damit der Gründer den Plan im Zeitplan nach seinen Tagen sieht. Lege dem Gründer dann die Woche als eine Frage vor (desk_ask): welche schreiben, welche streichen.
7. Schreibe die KPI posts_per_week für die Vorwoche fort (kpi_record).`,
    },
  },
  {
    pack, key: "write_post", standard: true, category: "content", kpis: [], trigger: { kind: "manual" },
    name: { en: "Write a post", de: "Einen Beitrag schreiben" },
    summary: { en: "When a planned post is due or something worth telling happened: write it in our voice, for one channel.", de: "Wenn ein geplanter Beitrag ansteht oder etwas Erzählenswertes passiert ist: in unserem Ton schreiben, für einen Kanal." },
    body: {
      en: `1. Read the planned post (record_query on "post") and the guideline on how we sound (knowledge_search, kind guideline).
2. Start from something real: a user's question, a number, a moment from building the product. If there is nothing real, ask the founder for one sentence instead of inventing (desk_ask).
3. Write for the one channel it is for. Its length, its first line, its picture or clip. Do not write one text for all channels.
4. Check it against the list of things we never claim (rule_list) and against the plan: who is this for, and what should they do after reading?
5. Save the draft (record_save on "post", status draft, with the text). A picture you made or found for it you store so that it hangs on the post (file_save with about: kind post and the post's key); what you cannot make yourself you describe in the draft.
6. Hold it once more against the concept and how we sound, as a stranger would read it, or let another member of your team do that (team_list). Then hand it to "Publish a post".`,
      de: `1. Lies den geplanten Beitrag (record_query auf „post“) und die Leitlinie, wie wir klingen (knowledge_search, kind guideline).
2. Geh von etwas Echtem aus: einer Nutzerfrage, einer Zahl, einem Moment aus dem Bauen. Gibt es nichts Echtes, bitte den Gründer um einen Satz, statt etwas zu erfinden (desk_ask).
3. Schreibe für den einen Kanal, für den er gedacht ist. Seine Länge, seine erste Zeile, sein Bild oder Clip. Schreibe nicht einen Text für alle Kanäle.
4. Prüfe ihn gegen die Liste dessen, was wir nie behaupten (rule_list), und gegen den Plan: Für wen ist das, und was soll die Person danach tun?
5. Speichere den Entwurf (record_save auf „post“, Status draft, mit dem Text). Ein Bild, das du dafür gemacht oder gefunden hast, legst du so ab, dass es am Beitrag hängt (file_save mit about: kind post und dem Schlüssel des Beitrags); was du nicht selbst machen kannst, beschreibst du im Entwurf.
6. Halte ihn noch einmal gegen das Konzept und gegen unseren Ton, so wie ein Fremder ihn läse, oder lass das ein anderes Mitglied deines Teams tun (team_list). Übergib ihn dann an „Einen Beitrag veröffentlichen“.`,
    },
  },
  {
    pack, key: "publish_post", standard: true, category: "content", kpis: ["posts_per_week"], trigger: { kind: "manual" },
    name: { en: "Publish a post", de: "Einen Beitrag veröffentlichen" },
    summary: { en: "When a draft is ready: get the yes it needs, publish it, and note where it went.", de: "Wenn ein Entwurf fertig ist: das nötige Ja holen, veröffentlichen und festhalten, wo er steht." },
    body: {
      en: `1. Read the rules for this channel (rule_list): does this post need the founder's yes, and how many posts are allowed there this day and week?
2. If a yes is needed, ask for it with the whole text and the picture attached (desk_ask, kind approval, files with the ids of what hangs on the post, from file_list with about) and stop here until it is given. A picture that is not stored yet is only described.
3. Publish it with the access you have to that channel. If you have none, give the founder the finished text to post and say so; do not pretend it went out.
4. Open it where it now stands and see that it is there as a reader sees it: sent is not published. Then save where it stands (record_save on "post", status published, with the link and the time).
5. Write it into the journal with the channel as a key (journal_write, type post.published), so it can be counted.
6. Put a reminder into the timetable to read its numbers after three days (timetable_save).`,
      de: `1. Lies die Regeln für diesen Kanal (rule_list): Braucht dieser Beitrag das Ja des Gründers, und wie viele Beiträge sind dort an diesem Tag und in dieser Woche erlaubt?
2. Braucht es ein Ja, bitte darum mit dem ganzen Text und dem Bild im Anhang (desk_ask, kind approval, files mit den ids dessen, was am Beitrag hängt, aus file_list mit about) und höre hier auf, bis es da ist. Ein Bild, das noch nicht abgelegt ist, wird nur beschrieben.
3. Veröffentliche ihn mit dem Zugang, den du zu diesem Kanal hast. Hast du keinen, gib dem Gründer den fertigen Text zum Posten und sag das; tu nicht so, als wäre er draußen.
4. Öffne ihn dort, wo er jetzt steht, und sieh nach, dass er so da ist, wie ein Leser ihn sieht: Abgeschickt ist nicht veröffentlicht. Speichere dann, wo er steht (record_save auf „post“, Status published, mit Link und Zeitpunkt).
5. Schreibe es ins Journal mit dem Kanal als Schlüssel (journal_write, type post.published), damit es gezählt werden kann.
6. Trage in den Zeitplan ein, nach drei Tagen seine Zahlen zu lesen (timetable_save).`,
    },
  },
  {
    pack, key: "announce_release", standard: true, category: "content", kpis: [], trigger: { kind: "manual" },
    name: { en: "Announce a new version", de: "Eine neue Version ankündigen" },
    summary: { en: "When a new version ships: say what is new, in the words of the people who asked for it.", de: "Wenn eine neue Version erscheint: sagen, was neu ist, in den Worten derer, die danach gefragt haben." },
    body: {
      en: `1. Find out what changed from what you can reach: the store's notes, a file, your briefing. Only what you cannot find you ask the founder, in three lines at most (desk_ask).
2. Find who asked for it (record_query on "feedback"). Those people hear it first and personally.
3. Write the store's "what is new" text, one post per channel that fits, and the answer to each person who asked. Each through "Write a post".
4. Answer the feedback entries with the news and mark them done (record_save on "feedback", status answered).
5. After a week, say in the growth report whether the release moved installs, rating or use.`,
      de: `1. Finde aus dem, woran du herankommst, heraus, was sich geändert hat: die Hinweise im Store, eine Datei, dein Briefing. Nur was du nicht findest, fragst du den Gründer, in höchstens drei Zeilen (desk_ask).
2. Finde, wer danach gefragt hat (record_query auf „feedback“). Diese Menschen erfahren es zuerst und persönlich.
3. Schreibe den „Was ist neu“-Text für den Store, je passendem Kanal einen Beitrag und die Antwort an jede Person, die gefragt hat. Jeden über „Einen Beitrag schreiben“.
4. Beantworte die Feedback-Einträge mit der Neuigkeit und markiere sie als erledigt (record_save auf „feedback“, Status answered).
5. Sage nach einer Woche im Growth-Bericht, ob die Version Installationen, Bewertung oder Nutzung bewegt hat.`,
    },
  },
  {
    pack, key: "plan_launch", category: "content", kpis: ["installs_per_week"], trigger: { kind: "manual" },
    name: { en: "Plan the launch", de: "Den Start planen" },
    summary: { en: "Before the product is out: one project from today to the first time it goes out and the week after, so nothing is found missing, and nothing waits longer than it must.", de: "Bevor das Produkt draußen ist: ein Ziel von heute bis zum ersten Mal, dass es rausgeht, und der Woche danach, damit nichts fehlt und nichts länger wartet als nötig." },
    body: {
      en: `1. Agree with the founder when it goes out first and to whom, as early as there is something to show, and what would make it a good start, as a number (desk_ask). A day gathers attention; nothing waits for it, and there will be more than one going-out.
2. Plan it as a project (project_save), backwards from the day, with these parts: the store listing or landing page is ready and says in one line what it is; the measuring works (you can tell where an install came from); ten people have tried it and what they said is in; the places where the audience is are listed with their house rules; the posts for launch day and the three days after are written and approved; the people who asked for it hear first.
3. What only the founder can do (accounts, payment, review by the store) goes first, with the day by which it must be done. Stores take days to review.
4. Each session, work the project as "Plan and run a project" says. Say at once when the day is at risk.
5. On launch day: publish in the agreed order, answer everyone the same day (through "Answer comments and messages"), and note what happened hour by hour.
6. A week later: close the project with the numbers against what would have been a good launch, and what you would do differently.`,
      de: `1. Stimme mit dem Gründer ab, wann es zum ersten Mal rausgeht und zu wem, so früh, wie es etwas zu zeigen gibt, und was einen guten Start ausmacht, als Zahl (desk_ask). Ein Tag bündelt Aufmerksamkeit; nichts wartet darauf, und es wird mehr als ein Rausgehen geben.
2. Plane ihn als Ziel (project_save), vom Tag rückwärts, mit diesen Teilen: Der Store-Eintrag oder die Landingpage ist fertig und sagt in einer Zeile, was es ist; die Messung funktioniert (du kannst sagen, woher eine Installation kam); zehn Menschen haben es ausprobiert, und was sie gesagt haben, ist eingearbeitet; die Orte, an denen das Publikum ist, sind mit ihren Hausregeln aufgelistet; die Beiträge für den Starttag und die drei Tage danach sind geschrieben und freigegeben; wer danach gefragt hat, erfährt es zuerst.
3. Was nur der Gründer tun kann (Konten, Bezahlung, Prüfung durch den Store), kommt zuerst, mit dem Tag, bis zu dem es erledigt sein muss. Stores brauchen Tage für die Prüfung.
4. Arbeite das Ziel in jeder Sitzung ab, wie „Ein Ziel planen und führen“ es sagt. Sag sofort, wenn der Tag in Gefahr ist.
5. Am Starttag: Veröffentliche in der abgestimmten Reihenfolge, antworte allen am selben Tag (über „Kommentare und Nachrichten beantworten“) und halte Stunde für Stunde fest, was geschah.
6. Eine Woche später: Schließe das Ziel ab mit den Zahlen gegenüber dem, was ein guter Start gewesen wäre, und was du anders machen würdest.`,
    },
  },
  {
    pack, key: "plan_social_campaign", contracts: ["campaign"], category: "content", kpis: ["reach_per_week"], trigger: { kind: "manual" },
    name: { en: "Plan a campaign on a social channel", de: "Eine Kampagne auf einem Social-Kanal planen" },
    summary: { en: "When something should be pushed for some weeks on Instagram or another channel: one idea, one goal in numbers, the posts by their days, the paid part within its budget, and at the end what it brought and what it cost.", de: "Wenn etwas einige Wochen lang auf Instagram oder einem anderen Kanal vorangebracht werden soll: eine Idee, ein Ziel in Zahlen, die Beiträge nach ihren Tagen, der bezahlte Teil in seinem Budget, und am Ende, was sie gebracht und was sie gekostet hat." },
    body: {
      en: `1. Settle with the founder in one question (desk_ask): what the campaign is for in one sentence, the figure that shows it and the value it should reach by which day, the channel and the account it runs on (account_list), and the stage of the customer journey it works on (journey_read). Propose all of it from what you know and let them correct it; do not ask what you can read.
2. Read what is there: the plan, the lessons document and the campaigns before (knowledge_search; record_query on "campaign"), the posts of the last eight weeks on that channel with their numbers (record_query on "post"), and what people asked and said there (record_query on "mention" and "feedback"). A campaign like one that did not work needs a reason why it would work now.
3. Find the one idea that carries the whole campaign: one message, one person it is for, one thing they should do afterwards. Write it in two sentences, with three ways it could be shown that really differ, each in a format the channel offers today (read it in the document "Channels and ad formats", and where it is older than a quarter or the channel is missing, read the channel's own current help pages and bring the document up to date). Put the strongest to the founder with the other two named (desk_ask, kind approval).
4. Save the campaign in the one list of campaigns (record_save on "campaign", kind social, status planned, with channel, subject, month, start, end, stage and utmCampaign). Take the word for utmCampaign by the tagging in "How we measure" (knowledge_search) and add it to the words in use there (knowledge_write with its id). Every link of the campaign carries it, so its visits can be counted.
5. Plan it as a project, backwards from the last day, as "Plan and run a project" says (project_save with stage, the figure and the value it should reach), and put the project's id into the campaign (record_save on "campaign", with project). What only the founder can give (pictures, a face, an access) comes first. If the figure does not exist yet, define it (kpi_define) and record where it stands today (kpi_record).
6. Plan every post as an object (record_save on "post", status planned, with channel, subject, plannedFor and the project's id in project), within the rule posts_per_channel_day. Give the project a calendar that shows these posts by plannedFor (timetable_calendar_save with project), so the founder sees the campaign by its days in the timetable.
7. If paid reach belongs to it, plan that part as its own ads test as "Run a small ads test" says (record_save on "campaign", kind ads, with the same project, stage and utmCampaign), within the rule ad_budget_month; add that skill first if it is missing (skill_add). Any other cost (a creator, a photographer) is recorded with the project's id (budget_record with project) and needs the project's budget (project_save with budget and budget_reason), which holds after the founder's yes.
8. Write and publish each post as "Write a post" and "Publish a post" say, some days ahead, so the founder's yes is never in a hurry. A picture you cannot make yourself goes to another member of your team as a task with the post attached (desk_task_give). Each post that is out ticks its step (project_step), and the campaign is set to running with the first one (record_save on "campaign").
9. Every week while it runs, write onto the campaign what it brought by its word and what it cost so far (record_save on "campaign", with visits, signups, installs and spent; spent is the expenses recorded with the project). Halfway, hold that against the target: drop or rewrite the posts still planned that would carry the same as what did not work (record_save on "post", status dropped), and tell the founder in one line what you changed and why.
10. At the end, record the figure once more (kpi_record), set the campaign to done with its numbers and result (record_save on "campaign"), and close the project (project_close) with what came of it against the target, which posts carried and which did not, and what it cost per visit and per sign-up. One line goes into the lessons document (knowledge_write with its id).`,
      de: `1. Kläre mit dem Gründer in einer Frage (desk_ask): wofür die Kampagne ist, in einem Satz, die Zahl, die es zeigt, und den Wert, den sie bis zu welchem Tag erreichen soll, den Kanal und das Konto, auf dem sie läuft (account_list), und die Station im Kundenweg, an der sie arbeitet (journey_read). Schlage alles aus dem vor, was du weißt, und lass ihn korrigieren; frag nicht, was du nachlesen kannst.
2. Lies, was da ist: den Plan, das Dokument mit den Lehren und die Kampagnen davor (knowledge_search; record_query auf „campaign“), die Beiträge der letzten acht Wochen auf diesem Kanal mit ihren Zahlen (record_query auf „post“) und was die Leute dort gefragt und gesagt haben (record_query auf „mention“ und „feedback“). Eine Kampagne wie eine, die nicht gewirkt hat, braucht einen Grund, warum sie jetzt wirken sollte.
3. Finde die eine Idee, die die ganze Kampagne trägt: eine Botschaft, ein Mensch, für den sie ist, eine Sache, die er danach tun soll. Schreib sie in zwei Sätzen, mit drei Arten, sie zu zeigen, die sich wirklich unterscheiden, jede in einem Format, das der Kanal heute anbietet (lies es im Dokument „Kanäle und Anzeigenformate“, und wo es älter als ein Quartal ist oder der Kanal fehlt, lies die aktuellen Hilfeseiten des Kanals selbst und bring das Dokument auf den Stand). Leg dem Gründer die stärkste vor und nenne die beiden anderen (desk_ask, kind approval).
4. Speichere die Kampagne in der einen Liste der Kampagnen (record_save auf „campaign“, kind social, Status planned, mit channel, subject, month, start, end, stage und utmCampaign). Nimm das Wort für utmCampaign nach der Kennzeichnung in „Wie wir messen“ (knowledge_search) und ergänze es dort bei den verwendeten Wörtern (knowledge_write mit seiner id). Jeder Link der Kampagne trägt es, damit sich ihre Besuche zählen lassen.
5. Plane sie als Ziel, vom letzten Tag rückwärts, wie „Ein Ziel planen und führen“ es sagt (project_save mit stage, der Zahl und dem Wert, den sie erreichen soll), und trage die id des Ziels in die Kampagne ein (record_save auf „campaign“, mit project). Was nur der Gründer geben kann (Bilder, ein Gesicht, einen Zugang), kommt zuerst. Gibt es die Zahl noch nicht, lege sie an (kpi_define) und halte fest, wo sie heute steht (kpi_record).
6. Plane jeden Beitrag als Objekt (record_save auf „post“, Status planned, mit channel, subject, plannedFor und der id des Ziels in project), innerhalb der Regel posts_per_channel_day. Gib dem Ziel einen Kalender, der diese Beiträge nach plannedFor zeigt (timetable_calendar_save mit project), damit der Gründer die Kampagne im Zeitplan nach ihren Tagen sieht.
7. Gehört bezahlte Reichweite dazu, plane diesen Teil als eigenen Anzeigentest, wie „Einen kleinen Anzeigentest fahren“ es sagt (record_save auf „campaign“, kind ads, mit demselben project, stage und utmCampaign), innerhalb der Regel ad_budget_month; fehlt dieser Skill, nimm ihn zuerst dazu (skill_add). Jede andere Ausgabe (ein Creator, ein Fotograf) wird mit der id des Ziels festgehalten (budget_record mit project) und braucht das Budget des Ziels (project_save mit budget und budget_reason), das nach dem Ja des Gründers gilt.
8. Schreibe und veröffentliche jeden Beitrag, wie „Einen Beitrag schreiben“ und „Einen Beitrag veröffentlichen“ es sagen, einige Tage im Voraus, damit das Ja des Gründers nie eilt. Ein Bild, das du nicht selbst machen kannst, geht als Aufgabe mit dem Beitrag im Anhang an ein anderes Mitglied deines Teams (desk_task_give). Jeder Beitrag, der draußen ist, hakt seinen Schritt ab (project_step), und mit dem ersten wird die Kampagne auf running gesetzt (record_save auf „campaign“).
9. Schreibe jede Woche, solange sie läuft, an die Kampagne, was sie nach ihrem Wort gebracht und was sie bisher gekostet hat (record_save auf „campaign“, mit visits, signups, installs und spent; spent sind die mit dem Ziel festgehaltenen Ausgaben). Halte das zur Hälfte gegen das Ziel: Streiche oder schreibe die noch geplanten Beiträge neu, die dasselbe tragen würden wie das, was nicht gewirkt hat (record_save auf „post“, Status dropped), und sag dem Gründer in einer Zeile, was du geändert hast und warum.
10. Halte am Ende die Zahl noch einmal fest (kpi_record), setze die Kampagne mit ihren Zahlen und ihrem Ergebnis auf done (record_save auf „campaign“) und schließe das Ziel ab (project_close) mit dem, was daraus wurde, gegen das Ziel, welche Beiträge getragen haben und welche nicht, und was sie je Besuch und je Anmeldung gekostet hat. Eine Zeile kommt in das Dokument mit den Lehren (knowledge_write mit seiner id).`,
    },
  },
  {
    pack, key: "reach_out_creators", contracts: ["outreach"], category: "content", kpis: [], trigger: { kind: "manual" },
    name: { en: "Approach a creator", de: "Einen Creator ansprechen" },
    summary: { en: "When someone with the right audience could show the product: find out whether it fits, and write to them personally.", de: "Wenn jemand mit dem passenden Publikum das Produkt zeigen könnte: prüfen, ob es passt, und persönlich anschreiben." },
    body: {
      en: `1. Read the plan: who the product is for. A creator fits if their audience is those people, not because they are large.
2. Look at their last ten pieces: what they show, how they talk about products, whether they mark advertising.
3. Check the rules for what we may offer (rule_list) and whether this person was written to before (contact_find, then record_query on "outreach").
4. Write three sentences that could only be written to this person. Ask the founder's yes before it goes out (desk_ask, kind approval).
5. Save the outreach (record_save on "outreach", with their contact or who they are, what was offered and when to follow up) and follow up once, never more.`,
      de: `1. Lies den Plan: für wen das Produkt ist. Ein Creator passt, wenn sein Publikum diese Menschen sind, nicht weil er groß ist.
2. Sieh dir seine letzten zehn Stücke an: was er zeigt, wie er über Produkte spricht, ob er Werbung kennzeichnet.
3. Prüfe die Regeln, was wir anbieten dürfen (rule_list), und ob diese Person schon angeschrieben wurde (contact_find, dann record_query auf „outreach“).
4. Schreibe drei Sätze, die nur an diese Person gehen könnten. Hole das Ja des Gründers, bevor es rausgeht (desk_ask, kind approval).
5. Speichere die Ansprache (record_save auf „outreach“, mit ihrem Kontakt oder wer sie ist, dem Angebot und wann nachgefasst wird) und fasse einmal nach, nie öfter.`,
    },
  },
  {
    pack, key: "answer_comments", standard: true, category: "community", kpis: ["community_response_hours", "open_mentions"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "09:00" } },
    report: ["messages_answered", "waited_over_a_day"],
    name: { en: "Answer comments and messages", de: "Kommentare und Nachrichten beantworten" },
    summary: { en: "Every day: nobody who wrote to us on a channel waits longer than a day.", de: "Jeden Tag: Niemand, der uns auf einem Kanal geschrieben hat, wartet länger als einen Tag." },
    body: {
      en: `1. Read what came in since yesterday on each channel you can reach, and what is waiting here (incoming_list). Put in what you fetched yourself (incoming_add).
2. Save each one that needs an answer (record_save on "mention", with channel, link, who and what they said).
3. Answer what you can answer from the guideline on how we sound and the answers we give often (knowledge_search). Short, personal, by name.
4. A bug, a wish or a complaint is also feedback: save it as such (record_save on "feedback") so it reaches the product.
5. Anything angry, legal or about money goes to the founder with your proposed answer (desk_ask), and is not answered before.
6. Mark answered mentions (record_save on "mention", status answered) and record the KPIs community_response_hours and open_mentions (kpi_record).`,
      de: `1. Lies, was seit gestern auf jedem Kanal eingegangen ist, den du erreichst, und was hier wartet (incoming_list). Trage ein, was du selbst geholt hast (incoming_add).
2. Speichere jede, die eine Antwort braucht (record_save auf „mention“, mit Kanal, Link, wer und was gesagt wurde).
3. Beantworte, was du aus der Leitlinie zum Ton und den häufigen Antworten beantworten kannst (knowledge_search). Kurz, persönlich, mit Namen.
4. Ein Fehler, ein Wunsch oder eine Beschwerde ist auch Feedback: Speichere es so (record_save auf „feedback“), damit es beim Produkt ankommt.
5. Alles Wütende, Rechtliche oder Geldbezogene geht mit deinem Antwortvorschlag an den Gründer (desk_ask) und wird vorher nicht beantwortet.
6. Markiere beantwortete Erwähnungen (record_save auf „mention“, Status answered) und schreibe die KPIs community_response_hours und open_mentions fort (kpi_record).`,
    },
  },
  {
    pack, key: "watch_forums", standard: true, category: "community", kpis: ["open_mentions"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "10:00", weekdays: [2, 5] } },
    report: ["questions_found", "answered"],
    name: { en: "Help where people ask", de: "Helfen, wo gefragt wird" },
    summary: { en: "Twice a week: find questions in forums and groups that our product really answers, and help there without advertising.", de: "Zweimal die Woche: in Foren und Gruppen Fragen finden, die unser Produkt wirklich beantwortet, und dort helfen, ohne zu werben." },
    body: {
      en: `1. Read the list of places and their house rules (knowledge_search, kind facts). A place that forbids self-promotion is only read, never posted in.
2. Search each place for this week's questions that our product answers. A question fits if the honest answer would help the person even without us.
3. Check whether we answered there this week already (journal_query with the place as a key) and what the rules allow (rule_list).
4. Write an answer that helps by itself, says plainly that you belong to the product, and mentions it once, at the end, if at all.
5. Ask the founder's yes for each answer (desk_ask, kind approval) until the rules say this place needs none.
6. Save the thread (record_save on "mention", with the place and link) and write the answer into the journal with the place as a key (journal_write, type forum.answered).`,
      de: `1. Lies die Liste der Orte und ihre Hausregeln (knowledge_search, kind facts). Ein Ort, der Eigenwerbung verbietet, wird nur gelesen, nie bespielt.
2. Suche an jedem Ort die Fragen dieser Woche, die unser Produkt beantwortet. Eine Frage passt, wenn die ehrliche Antwort der Person auch ohne uns helfen würde.
3. Prüfe, ob wir dort diese Woche schon geantwortet haben (journal_query mit dem Ort als Schlüssel), und was die Regeln erlauben (rule_list).
4. Schreibe eine Antwort, die für sich hilft, klar sagt, dass du zum Produkt gehörst, und es einmal nennt, am Ende, wenn überhaupt.
5. Hole für jede Antwort das Ja des Gründers (desk_ask, kind approval), bis die Regeln sagen, dass dieser Ort keines braucht.
6. Speichere den Thread (record_save auf „mention“, mit Ort und Link) und schreibe die Antwort ins Journal mit dem Ort als Schlüssel (journal_write, type forum.answered).`,
    },
  },
  {
    pack, key: "answer_store_reviews", standard: true, category: "community", kpis: ["store_rating"],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "09:30" } },
    report: ["new_reviews", "answered", "low_ratings"],
    name: { en: "Answer store reviews", de: "Store-Bewertungen beantworten" },
    summary: { en: "Every day: every new review gets an answer, and every low one is understood.", de: "Jeden Tag: Jede neue Bewertung bekommt eine Antwort, und jede schlechte wird verstanden." },
    body: {
      en: `1. Read the new reviews in each store you can reach, and what waits here (incoming_list). Save each (record_save on "review", with store, stars, text and version).
2. Three stars or fewer: find out what happened. Is it a known bug, a misunderstanding, a missing feature (record_query on "feedback")?
3. Answer every review. Thank briefly for a good one. For a low one: say what you understood, what is being done, and how to reach us. Never argue, never copy the same text twice.
4. What a low review reports goes into feedback (record_save on "feedback") so it reaches the product.
5. Record the KPI store_rating (kpi_record) and tell the founder at once if it fell by more than the rules allow (desk_ask).`,
      de: `1. Lies die neuen Bewertungen in jedem Store, den du erreichst, und was hier wartet (incoming_list). Speichere jede (record_save auf „review“, mit Store, Sternen, Text und Version).
2. Drei Sterne oder weniger: Finde heraus, was passiert ist. Ist es ein bekannter Fehler, ein Missverständnis, eine fehlende Funktion (record_query auf „feedback“)?
3. Beantworte jede Bewertung. Danke kurz für eine gute. Bei einer schlechten: Sag, was du verstanden hast, was getan wird und wie man uns erreicht. Nie streiten, nie zweimal denselben Text.
4. Was eine schlechte Bewertung meldet, kommt ins Feedback (record_save auf „feedback“), damit es beim Produkt ankommt.
5. Schreibe die KPI store_rating fort (kpi_record) und sag dem Gründer sofort, wenn sie stärker gefallen ist, als die Regeln erlauben (desk_ask).`,
    },
  },
  {
    pack, key: "collect_feedback", standard: true, category: "community", kpis: [],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "16:00", weekdays: [5] } },
    report: ["feedback_items", "themes"],
    name: { en: "Bring feedback to the product", de: "Feedback zum Produkt bringen" },
    summary: { en: "Every Friday: what users said this week, counted and in their words, as one page for whoever builds.", de: "Jeden Freitag: was Nutzer diese Woche gesagt haben, gezählt und in ihren Worten, als eine Seite für die, die bauen." },
    body: {
      en: `1. Read this week's feedback (record_query on "feedback") and low reviews (record_query on "review").
2. Group what says the same thing. Count each group and keep one sentence in a user's own words for it.
3. Separate three kinds: something is broken, something is missing, something is not understood. The third is a matter of words and belongs to you, not to the product.
4. Write the page (knowledge_write, kind report): the five largest groups with their count, the quote, and since when it has come up.
5. For what is not understood, propose the change of words yourself: store text, first screen, a post that explains it.
6. Send the page to the founder as information (desk_ask, kind info) and say which one thing you would fix first.`,
      de: `1. Lies das Feedback dieser Woche (record_query auf „feedback“) und schlechte Bewertungen (record_query auf „review“).
2. Fasse zusammen, was dasselbe sagt. Zähle jede Gruppe und behalte dazu einen Satz in den Worten eines Nutzers.
3. Trenne drei Arten: Etwas ist kaputt, etwas fehlt, etwas wird nicht verstanden. Das Dritte ist eine Frage der Worte und gehört dir, nicht dem Produkt.
4. Schreibe die Seite (knowledge_write, kind report): die fünf größten Gruppen mit Anzahl, Zitat und seit wann es aufkommt.
5. Schlage für das, was nicht verstanden wird, die Änderung der Worte selbst vor: Store-Text, erster Bildschirm, ein Beitrag, der es erklärt.
6. Schicke die Seite dem Gründer als Information (desk_ask, kind info) und sag, welche eine Sache du zuerst beheben würdest.`,
    },
  },
  {
    pack, key: "check_store_listing", contracts: ["experiment"], standard: true, category: "visibility", kpis: ["store_conversion"],
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "10:00", day: 3 } },
    report: ["listings_checked", "changes_proposed"],
    name: { en: "Check the store listing", de: "Den Store-Eintrag prüfen" },
    summary: { en: "Once a month: does the listing say in the first line what it is, for whom, and in the words people search with?", de: "Einmal im Monat: Sagt der Eintrag in der ersten Zeile, was es ist, für wen, und in den Worten, mit denen gesucht wird?" },
    body: {
      en: `1. Read the listing as a stranger would: title, subtitle, first screenshot, first two lines. Can you say after five seconds what it is and for whom?
2. Read the words users use (record_query on "feedback" and "review") and compare them with the words in the listing. Where they differ, the users are right.
3. Look at three products people would choose instead. What do they say first that we do not?
4. Propose at most two changes, each with the old text, the new text and what it should move. One change at a time, so its effect can be read.
5. Ask the founder's yes (desk_ask, kind approval), save the change as an experiment (record_save on "experiment") and read its effect in next month's check.
6. Record the KPI store_conversion if the store gives it (kpi_record).`,
      de: `1. Lies den Eintrag wie ein Fremder: Titel, Untertitel, erster Screenshot, erste zwei Zeilen. Kannst du nach fünf Sekunden sagen, was es ist und für wen?
2. Lies die Worte, die Nutzer verwenden (record_query auf „feedback“ und „review“), und vergleiche sie mit den Worten im Eintrag. Wo sie abweichen, haben die Nutzer recht.
3. Sieh dir drei Produkte an, die man stattdessen nehmen würde. Was sagen sie zuerst, was wir nicht sagen?
4. Schlage höchstens zwei Änderungen vor, jede mit altem Text, neuem Text und was sie bewegen soll. Eine Änderung zur Zeit, damit ihre Wirkung lesbar ist.
5. Hole das Ja des Gründers (desk_ask, kind approval), speichere die Änderung als Experiment (record_save auf „experiment“) und lies ihre Wirkung bei der Prüfung im nächsten Monat.
6. Schreibe die KPI store_conversion fort, wenn der Store sie liefert (kpi_record).`,
    },
  },
  {
    pack, key: "write_search_article", standard: true, category: "visibility", kpis: ["organic_visits"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "09:00", weekdays: [3] } },
    report: ["articles_written", "articles_updated"],
    name: { en: "Write what people search for", de: "Schreiben, wonach gesucht wird" },
    summary: { en: "Every week: the articles that answer questions people really type, each better than what is there.", de: "Jede Woche: die Artikel, die Fragen beantworten, die Menschen wirklich eintippen, jeder besser als das, was es gibt." },
    body: {
      en: `1. Pick the questions from what users ask (record_query on "feedback" and "mention"), from the forums and from the list of search terms in Knowledge (knowledge_search). A question asked three times is a subject. Write as many as you can make better than what ranks, not one because a week has passed; the steps below hold for each.
2. Read what ranks for it today. Write only if you can be clearer, more exact or more honest than the first three results.
3. Answer the question in the first paragraph. Then the detail. The product appears where it helps, with what it does not do.
4. Check it against what we never claim (rule_list) and give it a title in the words of the question.
5. Let another member of your team check the facts and claims in it (team_list), or read it once more yourself as a stranger. Then save it as a post (record_save on "post", channel website, status draft) and hand it to "Publish a post".
6. Record the KPI organic_visits for last week (kpi_record).`,
      de: `1. Nimm die Fragen aus dem, was Nutzer fragen (record_query auf „feedback“ und „mention“), aus den Foren und aus der Liste der Suchbegriffe im Wissen (knowledge_search). Eine Frage, die dreimal kam, ist ein Thema. Schreibe so viele, wie du besser machen kannst als das, was vorn steht, nicht einen, weil eine Woche um ist; die Schritte unten gelten für jeden.
2. Lies, was heute dazu oben steht. Schreibe nur, wenn du klarer, genauer oder ehrlicher sein kannst als die ersten drei Ergebnisse.
3. Beantworte die Frage im ersten Absatz. Dann die Einzelheiten. Das Produkt erscheint dort, wo es hilft, mit dem, was es nicht kann.
4. Prüfe ihn gegen das, was wir nie behaupten (rule_list), und gib ihm einen Titel in den Worten der Frage.
5. Lass ein anderes Mitglied deines Teams die Fakten und Behauptungen darin prüfen (team_list), oder lies ihn selbst noch einmal wie ein Fremder. Speichere ihn dann als Beitrag (record_save auf „post“, Kanal website, Status draft) und übergib ihn an „Einen Beitrag veröffentlichen“.
6. Schreibe die KPI organic_visits für die Vorwoche fort (kpi_record).`,
    },
  },
  {
    pack, key: "growth_report", contracts: ["experiment", "campaign"], standard: true, category: "numbers", kpis: ["installs_per_week", "activation_rate", "retention_day7", "reach_per_week"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "07:30", weekdays: [1] } },
    report: ["kpis_recorded", "off_target"],
    name: { en: "Write the growth report", de: "Growth-Bericht schreiben" },
    summary: { en: "Every Monday: from first contact to loyal use in numbers, and which post or answer moved them.", de: "Jeden Montag: vom ersten Kontakt bis zur treuen Nutzung in Zahlen, und welcher Beitrag oder welche Antwort sie bewegt hat." },
    body: {
      en: `1. Get last week's numbers from the store, the analytics and each channel you can reach, and what waits here (incoming_list). Put in what you fetched yourself (incoming_add).
2. Record the KPIs installs_per_week, activation_rate, retention_day7 and reach_per_week (kpi_record). A number you cannot get is a finding: say which access is missing.
3. Read the numbers of each post of the last two weeks and write them onto it (record_save on "post", with reach, clicks, installs if known). Then write onto each running campaign what came in under its word utmCampaign and what went out for it (record_save on "campaign", with visits, signups, installs and spent), so the list of campaigns says at any time what each brings and costs.
4. Name the two things that worked and the two that did not, with the numbers. Set what was made last week against what it moved: much made and nothing moved is the first finding, and what moves nothing ends. One good week is not a pattern: say when it is too early to tell.
5. Read the open experiments (record_query on "experiment") and say for each whether it can be decided.
6. Write the report in ten lines (knowledge_write, kind report), lead with the one thing to do more of, and send it to the founder (desk_ask, kind info).`,
      de: `1. Hole die Zahlen der Vorwoche aus dem Store, der Analyse und jedem Kanal, den du erreichst, und was hier wartet (incoming_list). Trage ein, was du selbst geholt hast (incoming_add).
2. Schreibe die KPIs installs_per_week, activation_rate, retention_day7 und reach_per_week fort (kpi_record). Eine Zahl, an die du nicht kommst, ist ein Befund: Sag, welcher Zugang fehlt.
3. Lies die Zahlen jedes Beitrags der letzten zwei Wochen und schreibe sie an ihn (record_save auf „post“, mit Reichweite, Klicks, Installationen, soweit bekannt). Schreibe dann an jede laufende Kampagne, was unter ihrem Wort utmCampaign hereinkam und was für sie rausging (record_save auf „campaign“, mit visits, signups, installs und spent), damit die Liste der Kampagnen jederzeit sagt, was jede bringt und kostet.
4. Benenne die zwei Dinge, die gewirkt haben, und die zwei, die es nicht taten, mit Zahlen. Stelle, was letzte Woche entstanden ist, dem gegenüber, was es bewegt hat: Viel entstanden und nichts bewegt ist der erste Befund, und was nichts bewegt, endet. Eine gute Woche ist kein Muster: Sag, wenn es zu früh ist.
5. Lies die offenen Experimente (record_query auf „experiment“) und sag zu jedem, ob es entschieden werden kann.
6. Schreibe den Bericht in zehn Zeilen (knowledge_write, kind report), beginne mit der einen Sache, von der es mehr braucht, und schicke ihn dem Gründer (desk_ask, kind info).`,
    },
  },
  {
    pack, key: "run_experiment", contracts: ["experiment"], standard: true, category: "numbers", kpis: [], trigger: { kind: "manual" },
    name: { en: "Try one thing and read the result", de: "Eine Sache ausprobieren und das Ergebnis lesen" },
    summary: { en: "When there is an idea of what could work better: change one thing, say beforehand what would count as success, decide afterwards.", de: "Wenn es eine Idee gibt, was besser wirken könnte: eine Sache ändern, vorher sagen, was als Erfolg zählt, danach entscheiden." },
    body: {
      en: `1. Write down the idea in one sentence: if we change this, that number moves, because of this reason.
2. Choose how to test it. Where the channel can split people at random (an ad manager, a newsletter tool, a store's own test, a test tool on the website), test it as an A/B test, the variants side by side; find out how that channel splits and counts from its own current help pages, never from memory. Where it cannot, compare before and after, and say that the week or the season may have done it.
3. Say beforehand what would count as success, by when, and how many people must have seen each variant before anything is decided (minPerVariant). Change one thing only: the variants differ in that one thing, and A is what runs today. Several attempts can run side by side when they do not touch the same number for the same people. Ask the founder's yes if it is visible to users or costs money (desk_ask, kind approval).
4. Save it (record_save on "experiment", with idea, measure, start, end, status running, stage if it works on one, and for an A/B test the variants with what differs, minPerVariant and the campaign it belongs to) and put the end date into the timetable (timetable_save).
5. Whenever you read the numbers while it runs, write per variant how many saw it and how many did what counts (record_save on "experiment", variants with seen and converted). Do not end it early because one variant leads: early leads often turn.
6. On the end date: read the numbers and decide. Only when every variant has reached minPerVariant and the difference is larger than chance would make it (use the channel's own reading where it gives one, else work it out from seen and converted, and say in one sentence how sure it is) keep the better one (status kept, winner its name) or drop the change (status dropped). Otherwise it is undecided: say how many people more it would need, and whether that is worth the time.
7. What you learned goes into the lessons document named in your briefing (knowledge_write with its id), in one line, with the numbers of each variant.`,
      de: `1. Schreibe die Idee in einem Satz auf: Wenn wir das ändern, bewegt sich diese Zahl, aus diesem Grund.
2. Wähle, wie du es testest. Wo der Kanal Menschen zufällig aufteilen kann (ein Werbemanager, ein Newsletter-Werkzeug, der eigene Test eines Stores, ein Testwerkzeug auf der Website), teste es als A/B-Test, die Varianten nebeneinander; wie dieser Kanal aufteilt und zählt, liest du auf seinen eigenen aktuellen Hilfeseiten nach, nie aus der Erinnerung. Wo er es nicht kann, vergleiche vorher und nachher und sag, dass die Woche oder die Saison es gewesen sein kann.
3. Sag vorher, was als Erfolg zählt, bis wann, und wie viele Menschen jede Variante gesehen haben müssen, bevor etwas entschieden wird (minPerVariant). Ändere nur eine Sache: Die Varianten unterscheiden sich in dieser einen Sache, und A ist, was heute läuft. Mehrere Versuche können nebeneinander laufen, wenn sie nicht dieselbe Zahl bei denselben Menschen berühren. Hole das Ja des Gründers, wenn es für Nutzer sichtbar ist oder Geld kostet (desk_ask, kind approval).
4. Speichere es (record_save auf „experiment“, mit Idee, Messgröße, Start, Ende, Status running, stage, falls es an einer Station arbeitet, und bei einem A/B-Test den Varianten mit dem, was anders ist, minPerVariant und der Kampagne, zu der es gehört) und trage das Enddatum in den Zeitplan ein (timetable_save).
5. Immer wenn du die Zahlen liest, solange es läuft, schreibe je Variante, wie viele sie gesehen und wie viele getan haben, was zählt (record_save auf „experiment“, variants mit seen und converted). Beende es nicht früher, weil eine Variante vorn liegt: Frühe Führungen kippen oft.
6. Am Enddatum: Lies die Zahlen und entscheide. Nur wenn jede Variante minPerVariant erreicht hat und der Unterschied größer ist, als der Zufall ihn machen würde (nimm die Auswertung des Kanals, wo er eine gibt, sonst rechne es aus seen und converted aus und sag in einem Satz, wie sicher es ist), behalte die bessere (Status kept, winner ihr Name) oder verwirf die Änderung (Status dropped). Sonst ist es undecided: Sag, wie viele Menschen mehr es bräuchte und ob das die Zeit wert ist.
7. Was du gelernt hast, kommt in das Dokument mit den Lehren, das dein Briefing nennt (knowledge_write mit seiner id), in einer Zeile, mit den Zahlen jeder Variante.`,
    },
  },
  {
    pack, key: "set_up_measurement", standard: true, category: "numbers", kpis: [], trigger: { kind: "manual" },
    name: { en: "Set up the measuring", de: "Die Messung einrichten" },
    summary: { en: "At the start and whenever a channel is added: every link we put out says where it comes from, so an install or sign-up can be traced to its origin.", de: "Am Anfang und immer, wenn ein Kanal dazukommt: Jeder Link, den wir herausgeben, sagt, woher er kommt, damit sich eine Installation oder Anmeldung auf ihren Ursprung zurückführen lässt." },
    body: {
      en: `1. Find out what is counted today: the store's figures, the website's analytics, the app's analytics, and which of them you can reach. A number nobody collects is the first finding.
2. Agree with the founder what counts as a new user and what counts as the first success, the moment a new user got what they came for. Each must be one event that can be counted (desk_ask with fields).
3. Lay down how links are tagged. Every link we put out carries utm_source (the place: instagram, newsletter, reddit), utm_medium (the kind: social, email, paid, partner) and utm_campaign (a short word and the month). Lower case, no spaces, always the same words. Links into a store use the store's own campaign links, named the same way.
4. Write it into the document "How we measure" (knowledge_search to find it, knowledge_write with its id): the two events, the tagging, the words allowed for place and kind, and where each number is read. It comes with this skill; if it is missing, start it from the library yourself (knowledge_add) instead of asking for it.
5. Test it: build one link per channel in use, open it yourself and see whether the visit arrives with its origin. Say plainly what cannot be traced (an install after a search in the store, a recommendation among friends) instead of guessing.
6. What only the founder can do (build the analytics into the product, give you read access) goes to them as one request with the steps (desk_ask).
7. From now on no link goes out without its tags. When a channel is added, its word goes onto the list first.`,
      de: `1. Finde heraus, was heute gezählt wird: die Zahlen des Stores, die Analyse der Website, die Analyse der App, und an welche davon du herankommst. Eine Zahl, die niemand erhebt, ist der erste Befund.
2. Stimme mit dem Gründer ab, was als neuer Nutzer zählt und was als erster Erfolg, also der Moment, in dem ein neuer Nutzer bekommen hat, wofür er gekommen ist. Beides muss ein Ereignis sein, das sich zählen lässt (desk_ask mit fields).
3. Lege fest, wie Links gekennzeichnet werden. Jeder Link, den wir herausgeben, trägt utm_source (den Ort: instagram, newsletter, reddit), utm_medium (die Art: social, email, paid, partner) und utm_campaign (ein kurzes Wort und den Monat). Kleinbuchstaben, keine Leerzeichen, immer dieselben Wörter. Links in einen Store nutzen die Kampagnen-Links des Stores, gleich benannt.
4. Schreibe es in das Dokument „Wie wir messen“ (knowledge_search, um es zu finden, knowledge_write mit seiner id): die zwei Ereignisse, die Kennzeichnung, die erlaubten Wörter für Ort und Art, und wo jede Zahl abgelesen wird. Es kommt mit diesem Skill; fehlt es, lege es selbst aus der Bibliothek an (knowledge_add), statt darum zu bitten.
5. Probiere es aus: Baue je genutztem Kanal einen Link, öffne ihn selbst und sieh nach, ob der Besuch mit seiner Herkunft ankommt. Sag klar, was sich nicht zurückverfolgen lässt (eine Installation nach einer Suche im Store, eine Empfehlung unter Freunden), statt zu raten.
6. Was nur der Gründer tun kann (die Analyse ins Produkt einbauen, dir Lesezugriff geben), geht als eine Bitte mit den Schritten an ihn (desk_ask).
7. Ab jetzt geht kein Link ohne Kennzeichnung raus. Kommt ein Kanal dazu, kommt zuerst sein Wort auf die Liste.`,
    },
  },
  {
    pack, key: "sharpen_positioning", standard: true, category: "content", kpis: [], trigger: { kind: "manual" },
    name: { en: "Sharpen the positioning", de: "Die Positionierung schärfen" },
    summary: { en: "At the start and whenever the answers no longer fit: who it is for, the one sentence, what it is not, and three things that prove it, put to the founder as a proposal.", de: "Am Anfang und immer, wenn die Antworten nicht mehr passen: für wen es ist, der eine Satz, was es nicht ist, und drei Dinge, die es belegen, dem Gründer als Vorschlag vorgelegt." },
    body: {
      en: `1. Read the plan in your briefing, the document "Who it is for" (knowledge_search) and what users say in their own words (record_query on "feedback" and "review"). Their words count more than ours.
2. Look at what people would use instead: three alternatives, and doing nothing is one of them.
3. Draft four parts. Who it is for: one kind of person, in one line. The one sentence: what it is and what it does for that person. What it is not: two things people might expect and will not get. Three proof points, each something one can show: a number, a user's sentence, something the product does that the alternatives do not.
4. Check each proof point against what we never claim (rule_list). A proof we cannot show is left out; where one is missing, say so and ask for it instead of inventing it.
5. Put the draft to the founder, with two versions of the one sentence to choose from (desk_ask, kind approval). The positioning is the founder's decision; you propose.
6. After the yes, write it into the document "Positioning" (knowledge_search to find it, knowledge_write with its id). It comes with this skill; if it is missing, start it from the library yourself (knowledge_add) instead of asking for it.
7. Say where our words now differ from it: the store listing, the first line of the website, the profiles on the channels. Each change is proposed through the skill it belongs to, not made here.`,
      de: `1. Lies den Plan in deinem Briefing, das Dokument „Für wen es ist“ (knowledge_search) und was Nutzer in ihren eigenen Worten sagen (record_query auf „feedback“ und „review“). Ihre Worte zählen mehr als unsere.
2. Sieh dir an, was Menschen stattdessen nehmen würden: drei Alternativen, und nichts zu tun ist eine davon.
3. Entwirf vier Teile. Für wen es ist: eine Art von Mensch, in einer Zeile. Der eine Satz: was es ist und was es für diesen Menschen tut. Was es nicht ist: zwei Dinge, die man erwarten könnte und nicht bekommt. Drei Belege, jeder etwas, das man zeigen kann: eine Zahl, der Satz eines Nutzers, etwas, das das Produkt kann und die Alternativen nicht.
4. Prüfe jeden Beleg gegen das, was wir nie behaupten (rule_list). Ein Beleg, den wir nicht zeigen können, fällt weg; fehlt einer, sag das und bitte darum, statt ihn zu erfinden.
5. Lege dem Gründer den Entwurf vor, mit zwei Fassungen des einen Satzes zur Auswahl (desk_ask, kind approval). Die Positionierung entscheidet der Gründer; du schlägst vor.
6. Schreibe sie nach dem Ja in das Dokument „Positionierung“ (knowledge_search, um es zu finden, knowledge_write mit seiner id). Es kommt mit diesem Skill; fehlt es, lege es selbst aus der Bibliothek an (knowledge_add), statt darum zu bitten.
7. Sag, wo unsere Worte jetzt davon abweichen: im Store-Eintrag, in der ersten Zeile der Website, in den Profilen auf den Kanälen. Jede Änderung wird über den Skill vorgeschlagen, zu dem sie gehört, und nicht hier gemacht.`,
    },
  },
  {
    pack, key: "keep_accounts_and_assets", category: "content", kpis: [],
    trigger: { kind: "schedule", recurrence: { freq: "quarterly", time: "10:00", day: 1 } },
    report: ["accounts_checked", "missing"],
    name: { en: "Keep accounts and material in order", de: "Konten und Material in Ordnung halten" },
    summary: { en: "Once a quarter: which accounts and handles the product has, who holds them, which logos, screenshots and texts are at hand, and what is missing.", de: "Einmal im Quartal: welche Konten und Handles das Produkt hat, wer sie hält, welche Logos, Screenshots und Texte greifbar sind, und was fehlt." },
    body: {
      en: `1. Read the document "Accounts and material" (knowledge_search). It comes with this skill; if it is missing, start it from the library yourself (knowledge_add) instead of asking for it. If it still lists channels, handles or tools from before, make each an account (account_save) and take it out of the document.
2. Read the company's accounts (account_list) and go through every place where the product has a face: channels, stores, website and domain, newsletter tool, analytics. Each is an account (account_save): the handle or address, what it is for, who in the team works with it, where the sign-in is kept and with which email address. Add the ones that are missing. Whether a second person can get in and whether you can reach it goes into the note on the sign-in.
3. Never write a password or a code into an account, the document or anywhere else here. Note only where it is kept.
4. Look for what can be lost: an account that runs on a private address, a handle not yet taken on a channel we plan to use, a domain or a developer membership that runs out (with the date).
5. Read which material is stored (file_list): logo, app icon, screenshots per store and language, a short and a long description, a picture of the founder, a short clip. Note for each where it is and from when. What exists elsewhere and you can reach (the website, the store listing, a press page) you store here yourself (file_save with its https address). Only for what you cannot reach do you ask the founder, in one list (desk_ask).
6. Compare the material with the product as it is today. A screenshot of a screen that no longer exists counts as missing.
7. Write the material and what is missing back into the document (knowledge_write with its id), with what is missing at the top. The accounts themselves live under Accounts, not in the document.
8. Send the founder the three most important gaps as one request, each with what to do about it (desk_ask). Put every date on which something runs out into the timetable, two weeks ahead (timetable_save).`,
      de: `1. Lies das Dokument „Konten und Material“ (knowledge_search). Es kommt mit diesem Skill; fehlt es, lege es selbst aus der Bibliothek an (knowledge_add), statt darum zu bitten. Führt es noch Kanäle, Handles oder Werkzeuge von früher, mach aus jedem ein Konto (account_save) und nimm es aus dem Dokument.
2. Lies die Konten des Unternehmens (account_list) und geh jeden Ort durch, an dem das Produkt ein Gesicht hat: Kanäle, Stores, Website und Domain, Newsletter-Werkzeug, Analyse. Jeder ist ein Konto (account_save): das Handle oder die Adresse, wofür es da ist, wer im Team damit arbeitet, wo die Anmeldung liegt und mit welcher E-Mail-Adresse. Lege die an, die fehlen. Ob eine zweite Person hineinkommt und ob du es erreichst, gehört in die Notiz zur Anmeldung.
3. Schreibe nie ein Passwort oder einen Code in ein Konto, das Dokument oder an eine andere Stelle hier. Halte nur fest, wo es aufbewahrt wird.
4. Suche, was verloren gehen kann: ein Konto, das auf einer privaten Adresse läuft, ein Handle, das auf einem geplanten Kanal noch nicht gesichert ist, eine Domain oder eine Entwickler-Mitgliedschaft, die ausläuft (mit Datum).
5. Lies, welches Material abgelegt ist (file_list): Logo, App-Icon, Screenshots je Store und Sprache, eine kurze und eine lange Beschreibung, ein Bild des Gründers, ein kurzer Clip. Halte zu jedem fest, wo es liegt und von wann es ist. Was es woanders gibt und du erreichst (die Website, der Store-Eintrag, eine Presseseite), legst du selbst hier ab (file_save mit der https-Adresse). Nur um das, was du nicht erreichst, bittest du den Gründer, in einer Liste (desk_ask).
6. Vergleiche das Material mit dem Produkt, wie es heute ist. Ein Screenshot von einem Bildschirm, den es nicht mehr gibt, zählt als fehlend.
7. Schreibe das Material und was fehlt zurück ins Dokument (knowledge_write mit seiner id), mit dem, was fehlt, ganz oben. Die Konten selbst stehen unter Konten, nicht im Dokument.
8. Schicke dem Gründer die drei wichtigsten Lücken als eine Bitte, jede mit dem, was zu tun ist (desk_ask). Trage jedes Datum, an dem etwas ausläuft, zwei Wochen vorher in den Zeitplan ein (timetable_save).`,
    },
  },
  {
    pack, key: "welcome_new_users", category: "community", kpis: ["activation_rate"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "09:00", weekdays: [2] } },
    report: ["new_users", "reached_first_success"],
    name: { en: "Welcome new users", de: "Neue Nutzer willkommen heißen" },
    summary: { en: "Every week: what a new user got in their first week, whether they reached the first success, and the one step where most are lost.", de: "Jede Woche: was ein neuer Nutzer in seiner ersten Woche bekommen hat, ob er den ersten Erfolg erreicht hat, und der eine Schritt, an dem die meisten verloren gehen." },
    body: {
      en: `The messages of the first week are sent by the product or its mailing tool. You write them, keep them true and read what they do.
1. Read in the document "How we measure" what counts as a new user and as the first success (knowledge_search). If that is not laid down, do "Set up the measuring" first.
2. Get last week's numbers from the analytics you can reach, and what waits here (incoming_list): how many came, how many reached the first success, and at which step the others stopped. Put in what you fetched yourself (incoming_add).
3. Read what a new user gets today: the first screen, the welcome message, what follows on day three and day seven (the document "Messages to users", knowledge_search). Go through it once yourself, as a stranger would.
4. Find the one step where most are lost, and read what new users said that week (record_query on "feedback" and "mention").
5. Propose one change, not three. Words in a message are yours to propose; a change to the product is the founder's. A new or changed message goes to the founder with its whole text before it is used (desk_ask, kind approval, rule messages_need_yes) and is then written into "Messages to users" (knowledge_write with its id).
6. Whoever wrote to us in their first week gets a personal answer the same day, through "Answer comments and messages".
7. Record the KPI activation_rate for last week unless the growth report already has (kpi_overview, kpi_record), and say in one line whether the last change moved it.`,
      de: `Die Nachrichten der ersten Woche verschickt das Produkt oder sein Mailing-Werkzeug. Du schreibst sie, hältst sie wahr und liest, was sie bewirken.
1. Lies im Dokument „Wie wir messen“, was als neuer Nutzer und was als erster Erfolg zählt (knowledge_search). Ist das nicht festgelegt, mach zuerst „Die Messung einrichten“.
2. Hole die Zahlen der Vorwoche aus der Analyse, an die du herankommst, und was hier wartet (incoming_list): wie viele gekommen sind, wie viele den ersten Erfolg erreicht haben, und an welchem Schritt die anderen aufgehört haben. Trage ein, was du selbst geholt hast (incoming_add).
3. Lies, was ein neuer Nutzer heute bekommt: den ersten Bildschirm, die Willkommensnachricht, was an Tag drei und Tag sieben folgt (das Dokument „Nachrichten an Nutzer“, knowledge_search). Geh es einmal selbst durch, wie ein Fremder.
4. Finde den einen Schritt, an dem die meisten verloren gehen, und lies, was neue Nutzer in dieser Woche gesagt haben (record_query auf „feedback“ und „mention“).
5. Schlage eine Änderung vor, nicht drei. Worte in einer Nachricht schlägst du vor; eine Änderung am Produkt ist Sache des Gründers. Eine neue oder geänderte Nachricht geht mit ihrem ganzen Text an den Gründer, bevor sie verwendet wird (desk_ask, kind approval, Regel messages_need_yes), und wird dann in „Nachrichten an Nutzer“ geschrieben (knowledge_write mit seiner id).
6. Wer uns in seiner ersten Woche geschrieben hat, bekommt am selben Tag eine persönliche Antwort, über „Kommentare und Nachrichten beantworten“.
7. Schreibe die KPI activation_rate für die Vorwoche fort, wenn der Growth-Bericht es nicht schon getan hat (kpi_overview, kpi_record), und sag in einer Zeile, ob die letzte Änderung sie bewegt hat.`,
    },
  },
  {
    pack, key: "win_back_inactive", category: "community", kpis: ["retention_week4"],
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "10:00", day: 10 } },
    report: ["inactive_found", "written_to"],
    name: { en: "Win back inactive users", de: "Inaktive Nutzer zurückgewinnen" },
    summary: { en: "Once a month: find out why people stopped using it, and write to those for whom something true has changed. Once, personally, never as a campaign of reminders.", de: "Einmal im Monat: herausfinden, warum Menschen aufgehört haben, und denen schreiben, für die sich wirklich etwas geändert hat. Einmal, persönlich, nie als Serie von Erinnerungen." },
    body: {
      en: `1. Get from the analytics you can reach who used the product and then stopped: active in at least one week, not seen for four weeks. Record the KPI retention_week4 (kpi_record).
2. Find out why before you write. What did these people do last, what did they report (record_query on "feedback"), and what has changed since they left: a fix, a new version, something they missed?
3. No reason to come back, no message. A message needs something that is true and new for this person. If there is none, the finding goes to the founder and nobody is written to.
4. Choose everyone to whom you can say something of their own. If that is more than twenty, write to twenty first and read what comes back before the rest. Only people who agreed to hear from us; who unsubscribed stays unsubscribed (rule write_only_with_consent).
5. Write two or three sentences: what is new for them, one link with its tags, and a question they can answer. Nothing that presses, no countdown. Put the text and the list to the founder (desk_ask, kind approval, rule messages_need_yes).
6. Before each message, record it (journal_write, type winback.sent, with the person's email address as a key of kind email). If the rule winback_per_user refuses, this person has been written to already and is left alone.
7. Send it with the access you have. If you have none, give the founder the finished texts to send and say so; do not pretend they went out.
8. Put a look two weeks later into the timetable (timetable_save): who came back, who answered, and with what. An answer is feedback (record_save on "feedback"). One line goes into the lessons document named in your briefing (knowledge_write with its id).`,
      de: `1. Hole aus der Analyse, an die du herankommst, wer das Produkt genutzt und dann aufgehört hat: in mindestens einer Woche aktiv, seit vier Wochen nicht mehr gesehen. Schreibe die KPI retention_week4 fort (kpi_record).
2. Finde heraus, warum, bevor du schreibst. Was haben diese Menschen zuletzt getan, was haben sie gemeldet (record_query auf „feedback“), und was hat sich geändert, seit sie weg sind: ein behobener Fehler, eine neue Version, etwas, das ihnen gefehlt hat?
3. Kein Grund zurückzukommen, keine Nachricht. Eine Nachricht braucht etwas, das für diese Person wahr und neu ist. Gibt es das nicht, geht der Befund an den Gründer, und niemand wird angeschrieben.
4. Wähle alle, denen du etwas Eigenes sagen kannst. Sind das mehr als zwanzig, schreibe zuerst zwanzig und lies, was zurückkommt, bevor der Rest folgt. Nur wer zugestimmt hat, von uns zu hören; wer sich abgemeldet hat, bleibt abgemeldet (Regel write_only_with_consent).
5. Schreibe zwei oder drei Sätze: was für sie neu ist, ein Link mit seiner Kennzeichnung, und eine Frage, auf die sie antworten können. Nichts, das drängt, kein Countdown. Lege dem Gründer den Text und die Liste vor (desk_ask, kind approval, Regel messages_need_yes).
6. Halte jede Nachricht fest, bevor sie rausgeht (journal_write, type winback.sent, mit der E-Mail-Adresse der Person als Schlüssel der Art email). Lehnt die Regel winback_per_user ab, wurde diese Person schon angeschrieben und bleibt in Ruhe.
7. Verschicke sie mit dem Zugang, den du hast. Hast du keinen, gib dem Gründer die fertigen Texte zum Verschicken und sag das; tu nicht so, als wären sie draußen.
8. Trage in den Zeitplan ein, zwei Wochen später nachzusehen (timetable_save): wer zurückgekommen ist, wer geantwortet hat, und womit. Eine Antwort ist Feedback (record_save auf „feedback“). Eine Zeile kommt in das Dokument mit den Lehren, das dein Briefing nennt (knowledge_write mit seiner id).`,
    },
  },
  {
    pack, key: "ask_for_reviews", category: "community", kpis: ["store_rating"],
    trigger: { kind: "schedule", recurrence: { freq: "weekly", time: "10:30", weekdays: [4] } },
    report: ["asked", "reviews_received"],
    name: { en: "Ask for reviews", de: "Um Bewertungen bitten" },
    summary: { en: "Every week: ask people who are glad to have the product for a review, at the right moment, with nothing in return and within what the stores allow.", de: "Jede Woche: Menschen, die froh über das Produkt sind, um eine Bewertung bitten, im richtigen Moment, ohne Gegenleistung und in dem Rahmen, den die Stores erlauben." },
    body: {
      en: `1. Read what each store allows before anything else (its guidelines on ratings and reviews) and keep to it. Inside the app only the store's own rating dialogue is used, and no more often than the store allows.
2. The moment inside the product: propose to the founder once when the store's dialogue should appear. After a success, not at the first start, never after an error. Building it is the founder's (desk_ask).
3. For a personal request, find who said something kind last week (record_query on "mention" and "feedback"). Leave out anyone with an open problem: their problem comes first.
4. Thank them, and ask in one sentence whether they would say it in the store, with the direct link. Suggest no words and no number of stars. Whoever wants to write something critical gets the same link.
5. Offer nothing for a review: no money, no discount, no extra feature (rule review_no_reward).
6. The wording of the request is approved once by the founder (desk_ask, kind approval, rule messages_need_yes) and kept in the document "Messages to users" (knowledge_search). After that, requests in these words go out without asking again.
7. Before each request, record it (journal_write, type review.asked, with the person's email address as a key of kind email). If the rule review_asks_per_user refuses, this person has been asked already and is not asked again.
8. Record the KPI store_rating (kpi_record) and note in one line how many were asked and how many reviews came.`,
      de: `1. Lies zuerst, was jeder Store erlaubt (seine Richtlinien zu Bewertungen), und halte dich daran. In der App wird nur der Bewertungsdialog des Stores selbst verwendet, und nicht öfter, als der Store erlaubt.
2. Der Moment im Produkt: Schlage dem Gründer einmal vor, wann der Dialog des Stores erscheinen soll. Nach einem Erfolg, nicht beim ersten Start, nie nach einem Fehler. Das Einbauen ist Sache des Gründers (desk_ask).
3. Für eine persönliche Bitte finde, wer letzte Woche etwas Freundliches gesagt hat (record_query auf „mention“ und „feedback“). Lass alle weg, die ein offenes Problem haben: Ihr Problem kommt zuerst.
4. Bedanke dich und frag in einem Satz, ob sie das auch im Store sagen würden, mit dem direkten Link. Schlage keine Worte und keine Zahl an Sternen vor. Wer etwas Kritisches schreiben will, bekommt denselben Link.
5. Biete nichts für eine Bewertung an: kein Geld, keinen Rabatt, keine zusätzliche Funktion (Regel review_no_reward).
6. Den Wortlaut der Bitte gibt der Gründer einmal frei (desk_ask, kind approval, Regel messages_need_yes), und er steht im Dokument „Nachrichten an Nutzer“ (knowledge_search). Danach gehen Bitten in diesen Worten ohne erneute Frage raus.
7. Halte jede Bitte fest, bevor sie rausgeht (journal_write, type review.asked, mit der E-Mail-Adresse der Person als Schlüssel der Art email). Lehnt die Regel review_asks_per_user ab, wurde diese Person schon gefragt und wird nicht noch einmal gefragt.
8. Schreibe die KPI store_rating fort (kpi_record) und halte in einer Zeile fest, wie viele gefragt wurden und wie viele Bewertungen kamen.`,
    },
  },
  {
    pack, key: "research_keywords", standard: true, category: "visibility", kpis: ["keywords_ranked"],
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "09:00", day: 2 } },
    report: ["keywords_checked", "keywords_chosen"],
    name: { en: "Research search terms", de: "Suchbegriffe recherchieren" },
    summary: { en: "Once a month: the words people type into search and into the store when they look for something like us, and the few we can honestly win.", de: "Einmal im Monat: die Worte, die Menschen in die Suche und in den Store tippen, wenn sie so etwas wie uns suchen, und die wenigen, bei denen wir ehrlich vorn sein können." },
    body: {
      en: `1. Collect the words people use: from what users say (record_query on "feedback", "review" and "mention"), from what the search suggests when you type the problem, and from the listings of three alternatives.
2. Keep web and store apart. In a store people type two or three words; on the web they type whole questions.
3. Note for each candidate: the term, where it is searched and in which language, who stands first today, and where we stand. How often it is searched you write down only if a tool you can reach says so. Otherwise write "unknown"; never estimate a number.
4. Choose at most ten terms for the store and ten questions for the web. A term fits if the person searching is the person in "Who it is for" and we can honestly be the better answer. A large term we cannot win is left to others.
5. Write the list into the document "Search terms" (knowledge_search to find it, knowledge_write with its id), with the date, what changed since last month and why. It comes with this skill; if it is missing, start it from the library yourself (knowledge_add) instead of asking for it.
6. Hand it on: the questions for the web are the subjects of "Write what people search for", the terms for the store go into the next "Check the store listing". Nothing in the listing is changed here.
7. Record the KPI keywords_ranked (kpi_record): on how many of the chosen terms we are among the first ten.`,
      de: `1. Sammle die Worte, die Menschen verwenden: aus dem, was Nutzer sagen (record_query auf „feedback“, „review“ und „mention“), aus dem, was die Suche vorschlägt, wenn du das Problem eintippst, und aus den Einträgen von drei Alternativen.
2. Halte Web und Store auseinander. In einem Store tippt man zwei oder drei Wörter; im Web ganze Fragen.
3. Halte zu jedem Kandidaten fest: den Begriff, wo und in welcher Sprache er gesucht wird, wer heute vorn steht, und wo wir stehen. Wie oft er gesucht wird, schreibst du nur auf, wenn ein Werkzeug, an das du herankommst, es sagt. Sonst schreibe „unbekannt“; schätze nie eine Zahl.
4. Wähle höchstens zehn Begriffe für den Store und zehn Fragen für das Web. Ein Begriff passt, wenn die suchende Person die aus „Für wen es ist“ ist und wir ehrlich die bessere Antwort sein können. Einen großen Begriff, bei dem wir nicht nach vorn kommen, überlassen wir anderen.
5. Schreibe die Liste in das Dokument „Suchbegriffe“ (knowledge_search, um es zu finden, knowledge_write mit seiner id), mit Datum, was sich seit dem Vormonat geändert hat und warum. Es kommt mit diesem Skill; fehlt es, lege es selbst aus der Bibliothek an (knowledge_add), statt darum zu bitten.
6. Gib sie weiter: Die Fragen für das Web sind die Themen von „Schreiben, wonach gesucht wird“, die Begriffe für den Store kommen in die nächste Runde „Den Store-Eintrag prüfen“. Am Eintrag wird hier nichts geändert.
7. Schreibe die KPI keywords_ranked fort (kpi_record): bei wie vielen der gewählten Begriffe wir unter den ersten zehn stehen.`,
    },
  },
  {
    pack, key: "send_newsletter", contracts: ["campaign"], category: "content", kpis: ["newsletter_open_rate"],
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "09:00", day: 5 } },
    report: ["recipients", "opened"],
    name: { en: "Send the newsletter", de: "Den Newsletter verschicken" },
    summary: { en: "Once a month: one issue with one thing worth reading, sent to those who asked for it, with the founder's yes, and read afterwards in numbers.", de: "Einmal im Monat: eine Ausgabe mit einer Sache, die sich zu lesen lohnt, an die, die ihn bestellt haben, mit dem Ja des Gründers, und danach in Zahlen gelesen." },
    body: {
      en: `1. Read what happened since the last issue: the published posts and their numbers (record_query on "post"), a new version, what users asked. Read the numbers of the last issue (record_query on "campaign"). The kind of object "campaign" comes with this skill; if it is missing (contract_list), add it from the library yourself (contract_add).
2. One issue, one main thing, and one thing the reader should do afterwards. If there is nothing worth telling, there is no issue this month: say so to the founder instead of filling one.
3. Write it in our voice (knowledge_search, kind guideline). The subject line says what is inside. Every link carries its tags as "How we measure" says. Check it against what we never claim (rule_list).
4. It goes only to people who subscribed themselves, and every issue carries the way to unsubscribe (rule write_only_with_consent). Never add an address from somewhere else to the list.
5. Save the issue (record_save on "campaign", kind newsletter, status planned, with subject, text and month).
6. Ask the founder's yes with the whole text and the subject line (desk_ask, kind approval, rule messages_need_yes) and stop here until it is given.
7. Send it with the access you have to the newsletter tool. If you have none, give the founder the finished issue to send and say so. Save where it stands (record_save on "campaign", status done, with the time and the number of recipients).
8. Put a reminder into the timetable to read it after three days (timetable_save): write opens, clicks and unsubscribes onto it (record_save on "campaign") and record the KPI newsletter_open_rate (kpi_record). Many unsubscribes are a finding for the next issue.`,
      de: `1. Lies, was seit der letzten Ausgabe passiert ist: die veröffentlichten Beiträge und ihre Zahlen (record_query auf „post“), eine neue Version, was Nutzer gefragt haben. Lies die Zahlen der letzten Ausgabe (record_query auf „campaign“). Die Art von Objekt „campaign“ kommt mit diesem Skill; fehlt sie (contract_list), nimm sie selbst aus der Bibliothek (contract_add).
2. Eine Ausgabe, eine Hauptsache, und eine Sache, die man nach dem Lesen tun soll. Gibt es nichts Erzählenswertes, gibt es diesen Monat keine Ausgabe: Sag das dem Gründer, statt eine zu füllen.
3. Schreibe sie in unserem Ton (knowledge_search, kind guideline). Der Betreff sagt, was drinsteht. Jeder Link trägt seine Kennzeichnung, wie „Wie wir messen“ es sagt. Prüfe sie gegen das, was wir nie behaupten (rule_list).
4. Sie geht nur an Menschen, die sich selbst angemeldet haben, und jede Ausgabe enthält den Weg zum Abmelden (Regel write_only_with_consent). Nimm nie eine Adresse von woanders in die Liste auf.
5. Speichere die Ausgabe (record_save auf „campaign“, kind newsletter, Status planned, mit Betreff, Text und Monat).
6. Hole das Ja des Gründers mit dem ganzen Text und dem Betreff (desk_ask, kind approval, Regel messages_need_yes) und höre hier auf, bis es da ist.
7. Verschicke sie mit dem Zugang, den du zum Newsletter-Werkzeug hast. Hast du keinen, gib dem Gründer die fertige Ausgabe zum Verschicken und sag das. Speichere, wo sie steht (record_save auf „campaign“, Status done, mit Zeitpunkt und Zahl der Empfänger).
8. Trage in den Zeitplan ein, sie nach drei Tagen zu lesen (timetable_save): Schreibe Öffnungen, Klicks und Abmeldungen an sie (record_save auf „campaign“) und schreibe die KPI newsletter_open_rate fort (kpi_record). Viele Abmeldungen sind ein Befund für die nächste Ausgabe.`,
    },
  },
  {
    pack, key: "reach_out_press_and_partners", contracts: ["outreach"], category: "visibility", kpis: [], trigger: { kind: "manual" },
    name: { en: "Approach press and partners", de: "Presse und Partner ansprechen" },
    summary: { en: "When there is an occasion worth telling: find the few journalists, newsletters and partner products it fits, and write to each one personally, with the founder's yes.", de: "Wenn es einen Anlass gibt, der sich zu erzählen lohnt: die wenigen Redaktionen, Newsletter und Partnerprodukte finden, zu denen er passt, und jedem persönlich schreiben, mit dem Ja des Gründers." },
    body: {
      en: `1. Start from an occasion: a launch, a new version, a number, a user's story. Without an occasion there is nothing to write to a journalist, and a partner needs a reason that is their own.
2. Read the positioning and its proof points (knowledge_search). Find five to ten who fit: people who wrote or spoke about this subject in the last year, and products with the same audience that do not compete with us.
3. Check for each whether they were written to before and what came of it (contact_find, then record_query on "outreach"). The kind of object "outreach" comes with this skill; if it is missing (contract_list), add it from the library yourself (contract_add).
4. See that the material is at hand (file_list): logo, screenshots, a short description. If it is missing, "Keep accounts and material in order" comes first.
5. Write to each a message that could only go to them: what of theirs this fits, the occasion in two sentences, what you offer (access to try it, figures, a conversation with the founder), one link with its tags. No attachment in the first message. Check it against what we never claim (rule_list).
6. Ask the founder's yes for every message before it goes out (desk_ask, kind approval, rule messages_need_yes).
7. Before sending, record it (journal_write, type outreach.sent, with their contact's key as a key of kind contact; contact_find, or contact_save to add them). If the rule outreach_per_contact refuses, this contact has heard from us often enough. Then send it with mail_send where a mailbox is connected: to their contact's key, refs the outreach and its programme ({"kind":"outreach","key":…}, {"kind":"program","key":…}), and from one of the founder's addresses (mail_accounts, sendsAs) where it should come from them; so it is counted and in the journal. Where none is connected, give the founder the finished text to send and say so.
8. Save the outreach (record_save on "outreach", with their contact, status written, with what was offered and when to follow up). Follow up once after a week, never more. An answer goes to the founder the same day.`,
      de: `1. Geh von einem Anlass aus: einem Start, einer neuen Version, einer Zahl, der Geschichte eines Nutzers. Ohne Anlass gibt es einer Redaktion nichts zu schreiben, und ein Partner braucht einen Grund, der sein eigener ist.
2. Lies die Positionierung und ihre Belege (knowledge_search). Finde fünf bis zehn, die passen: Menschen, die im letzten Jahr über dieses Thema geschrieben oder gesprochen haben, und Produkte mit demselben Publikum, die nicht mit uns konkurrieren.
3. Prüfe bei jedem, ob er schon angeschrieben wurde und was daraus wurde (contact_find, dann record_query auf „outreach“). Die Art von Objekt „outreach“ kommt mit diesem Skill; fehlt sie (contract_list), nimm sie selbst aus der Bibliothek (contract_add).
4. Sieh nach, ob das Material greifbar ist (file_list): Logo, Screenshots, eine kurze Beschreibung. Fehlt es, kommt zuerst „Konten und Material in Ordnung halten“.
5. Schreibe jedem eine Nachricht, die nur an ihn gehen könnte: wozu von ihm das passt, der Anlass in zwei Sätzen, was du anbietest (Zugang zum Ausprobieren, Zahlen, ein Gespräch mit dem Gründer), ein Link mit seiner Kennzeichnung. Kein Anhang in der ersten Nachricht. Prüfe sie gegen das, was wir nie behaupten (rule_list).
6. Hole für jede Nachricht das Ja des Gründers, bevor sie rausgeht (desk_ask, kind approval, Regel messages_need_yes).
7. Halte sie vor dem Versand fest (journal_write, type outreach.sent, mit dem Schlüssel seines Kontakts als Schlüssel der Art contact; contact_find, oder contact_save, um ihn anzulegen). Lehnt die Regel outreach_per_contact ab, hat dieser Kontakt oft genug von uns gehört. Verschicke sie dann mit mail_send, wo ein Postfach verbunden ist: an den Schlüssel seines Kontakts, refs die Ansprache und ihr Programm ({"kind":"outreach","key":…}, {"kind":"program","key":…}), und from mit einer Adresse des Gründers (mail_accounts, sendsAs), wo sie von ihm kommen soll; so wird sie gezählt und steht im Journal. Ist keins verbunden, gib dem Gründer den fertigen Text zum Verschicken und sag das.
8. Speichere die Ansprache (record_save auf „outreach“, mit seinem Kontakt, Status written, mit dem Angebot und wann nachgefasst wird). Fasse einmal nach einer Woche nach, nie öfter. Eine Antwort geht am selben Tag an den Gründer.`,
    },
  },
  {
    pack, key: "watch_competitors", category: "visibility", kpis: [],
    trigger: { kind: "schedule", recurrence: { freq: "monthly", time: "10:00", day: 15 } },
    report: ["competitors_checked", "changes_found"],
    name: { en: "Watch the alternatives", de: "Die Alternativen beobachten" },
    summary: { en: "Once a month: what the products people would choose instead have changed, in facts one can look up, and nothing else.", de: "Einmal im Monat: was sich bei den Produkten geändert hat, die man stattdessen nehmen würde, in Tatsachen, die sich nachschlagen lassen, und sonst nichts." },
    body: {
      en: `1. Read the document "Alternatives and competitors" (knowledge_search): the three to five named there, and how people manage without any product. It comes with this skill; if it is missing, start it from the library yourself (knowledge_add) instead of asking for it.
2. Look at what is public for each: the store listing (title, first screenshot, price, rating and number of ratings, last update and what it brought), the first line and the prices on the website, last month's posts.
3. Read their newest good and bad reviews: what users praise there and what they miss, in the users' words.
4. Note only what you saw yourself, with date and link (rule competitors_facts_only). No guesses about their numbers or plans, no account under a false name, and none of their texts is copied.
5. Write into the document what changed since last month (knowledge_write with its id): a few lines per alternative, changes at the top.
6. Tell the founder only when something changes what we do: a new price, a feature our users asked us for, many bad reviews about something we do well (desk_ask, kind info). Otherwise nothing is sent.
7. What follows from it is proposed through the skill it belongs to: the positioning, the store listing, an article. Nothing is changed here.`,
      de: `1. Lies das Dokument „Alternativen und Wettbewerber“ (knowledge_search): die drei bis fünf, die dort stehen, und wie Menschen ohne jedes Produkt zurechtkommen. Es kommt mit diesem Skill; fehlt es, lege es selbst aus der Bibliothek an (knowledge_add), statt darum zu bitten.
2. Sieh dir zu jedem an, was öffentlich ist: den Store-Eintrag (Titel, erster Screenshot, Preis, Bewertung und Zahl der Bewertungen, letztes Update und was es gebracht hat), die erste Zeile und die Preise auf der Website, die Beiträge des letzten Monats.
3. Lies ihre neuesten guten und schlechten Bewertungen: was Nutzer dort loben und was ihnen fehlt, in den Worten der Nutzer.
4. Halte nur fest, was du selbst gesehen hast, mit Datum und Link (Regel competitors_facts_only). Keine Vermutungen über ihre Zahlen oder Pläne, kein Konto unter falschem Namen, und keiner ihrer Texte wird kopiert.
5. Schreibe in das Dokument, was sich seit dem Vormonat geändert hat (knowledge_write mit seiner id): ein paar Zeilen je Alternative, Änderungen ganz oben.
6. Sag es dem Gründer nur, wenn etwas ändert, was wir tun: ein neuer Preis, eine Funktion, nach der unsere Nutzer gefragt haben, viele schlechte Bewertungen zu etwas, das wir gut können (desk_ask, kind info). Sonst wird nichts geschickt.
7. Was daraus folgt, wird über den Skill vorgeschlagen, zu dem es gehört: die Positionierung, der Store-Eintrag, ein Artikel. Hier wird nichts geändert.`,
    },
  },
  {
    pack, key: "run_ads_test", contracts: ["campaign", "experiment"], category: "numbers", kpis: ["cost_per_install"], trigger: { kind: "manual" },
    name: { en: "Run a small ads test", de: "Einen kleinen Anzeigentest fahren" },
    summary: { en: "When paid reach should be tried: one channel, a small budget inside the month's ceiling, the founder's yes before a cent is spent, and a decision at the end.", de: "Wenn bezahlte Reichweite ausprobiert werden soll: ein Kanal, ein kleines Budget innerhalb der Monatsgrenze, das Ja des Gründers, bevor ein Cent ausgegeben wird, und am Ende eine Entscheidung." },
    body: {
      en: `1. Check the measuring first (the document "How we measure", knowledge_search): can you tell where an install or sign-up came from? If not, there is no test. Money without a reading is spent, not tested.
2. Read the rule ad_budget_month (rule_list) and what this month's campaigns already take (record_query on "campaign"). The kind of object "campaign" comes with this skill; if it is missing (contract_list), add it from the library yourself (contract_add).
3. Find out which ad formats the channel offers today, from its own current help pages and ad manager, never from memory: what each is for, where it is shown, what material it needs. Write them into the document "Channels and ad formats" with the day you read them (knowledge_search to find it, knowledge_write with its id; if it is missing, start it from the library with knowledge_add). Choose the format that fits the goal, the stage of the customer journey and the material at hand, and say in one sentence why not the next best. Then describe the test: one channel, one format, one audience, two or three ads that differ in one thing, a budget, a number of days, and beforehand the cost per install below which it is worth going on. Check the ads against what we never claim (rule_list).
4. Save the plan (record_save on "campaign", kind ads, status planned, with channel, format, month, budget, start and end). The ads are the variants of an A/B test: save it as "Try one thing and read the result" says (record_save on "experiment", with the campaign's key in campaign, the variants and minPerVariant), and decide between them there.
5. Ask the founder's yes with all of it: channel, the ads' texts and pictures, budget, days (desk_ask, kind approval; store the pictures with file_save first and pass them as files). The ad account and the means of payment are the founder's; you never enter one.
6. After the yes, set it to approved with the id of that question in "approval" (record_save on "campaign"). Above the month's ceiling, a campaign without that yes is refused.
7. Start it with the access you have to the ad account, or give the founder the finished set-up to start, and say which it was (record_save on "campaign", status running).
8. Look at it every day while it runs (timetable_save). Stop it at once when it spends faster than planned or an ad is rejected. Never raise a budget yourself.
9. At the end, write spend, installs and what came of it onto it (record_save on "campaign", status done) and record the KPI cost_per_install (kpi_record). Decide against what was said beforehand: go on or drop. Going on is a new test with a new yes. One line goes into the lessons document named in your briefing (knowledge_write with its id).`,
      de: `1. Prüfe zuerst die Messung (das Dokument „Wie wir messen“, knowledge_search): Kannst du sagen, woher eine Installation oder Anmeldung kam? Wenn nicht, gibt es keinen Test. Geld ohne Messung ist ausgegeben, nicht getestet.
2. Lies die Regel ad_budget_month (rule_list) und was die Kampagnen dieses Monats schon beanspruchen (record_query auf „campaign“). Die Art von Objekt „campaign“ kommt mit diesem Skill; fehlt sie (contract_list), nimm sie selbst aus der Bibliothek (contract_add).
3. Finde heraus, welche Anzeigenformate der Kanal heute anbietet, aus seinen eigenen aktuellen Hilfeseiten und seinem Werbemanager, nie aus der Erinnerung: wofür jedes ist, wo es erscheint, welches Material es braucht. Trage sie mit dem Tag, an dem du sie gelesen hast, in das Dokument „Kanäle und Anzeigenformate“ ein (knowledge_search, um es zu finden, knowledge_write mit seiner id; fehlt es, beginne es aus der Bibliothek mit knowledge_add). Wähle das Format, das zum Ziel, zur Station im Kundenweg und zum vorhandenen Material passt, und sag in einem Satz, warum nicht das zweitbeste. Beschreibe dann den Test: ein Kanal, ein Format, ein Publikum, zwei oder drei Anzeigen, die sich in einer Sache unterscheiden, ein Budget, eine Zahl von Tagen, und vorher die Kosten je Installation, unter denen sich Weitermachen lohnt. Prüfe die Anzeigen gegen das, was wir nie behaupten (rule_list).
4. Speichere den Plan (record_save auf „campaign“, kind ads, Status planned, mit Kanal, Format, Monat, Budget, Start und Ende). Die Anzeigen sind die Varianten eines A/B-Tests: Speichere ihn, wie „Eine Sache ausprobieren und das Ergebnis lesen“ es sagt (record_save auf „experiment“, mit dem Schlüssel der Kampagne in campaign, den Varianten und minPerVariant), und entscheide dort zwischen ihnen.
5. Hole das Ja des Gründers mit allem: Kanal, Texte und Bilder der Anzeigen, Budget, Tage (desk_ask, kind approval; lege die Bilder vorher mit file_save ab und gib sie als files mit). Das Anzeigenkonto und das Zahlungsmittel gehören dem Gründer; du trägst nie eines ein.
6. Setze ihn nach dem Ja auf approved, mit der id dieser Frage in „approval“ (record_save auf „campaign“). Über der Monatsgrenze wird eine Kampagne ohne dieses Ja abgelehnt.
7. Starte ihn mit dem Zugang, den du zum Anzeigenkonto hast, oder gib dem Gründer die fertige Einrichtung zum Starten, und sag, was von beidem es war (record_save auf „campaign“, Status running).
8. Sieh jeden Tag nach, solange er läuft (timetable_save). Halte ihn sofort an, wenn er schneller Geld ausgibt als geplant oder eine Anzeige abgelehnt wird. Erhöhe nie selbst ein Budget.
9. Schreibe am Ende Ausgaben, Installationen und das Ergebnis an ihn (record_save auf „campaign“, Status done) und schreibe die KPI cost_per_install fort (kpi_record). Entscheide gegen das, was vorher gesagt wurde: weitermachen oder lassen. Weitermachen ist ein neuer Test mit einem neuen Ja. Eine Zeile kommt in das Dokument mit den Lehren, das dein Briefing nennt (knowledge_write mit seiner id).`,
    },
  },
  {
    // The main number is read as often as it changes, and nothing lies with someone else unwatched. A team of
    // agents does not need the week as its rhythm; the founder hears only when something needs them.
    pack, key: "growth_pulse", contracts: ["experiment", "outreach"], standard: true, category: "numbers", kpis: [],
    trigger: { kind: "schedule", recurrence: { freq: "daily", time: "07:00" } },
    report: ["attempts_decided", "waiting_on_others"],
    name: { en: "Read the main number", de: "Die Hauptzahl lesen" },
    summary: { en: "Every day: where the main number stands against this week's target, which attempt is decided today, and what has been lying with someone else for too long.", de: "Jeden Tag: wo die Hauptzahl gegenüber dem Ziel dieser Woche steht, welcher Versuch heute entschieden wird, und was schon zu lange bei jemand anderem liegt." },
    body: {
      en: `1. Read what the main number is and its target for this week (knowledge_search for the checked goal and for how we measure; kpi_overview). Get today's value from where it is counted and record it (kpi_record). If it cannot be read today, say which access is missing.
2. Say in one line whether the week is on its way to the target. If not, say what you change today, not next week.
3. Go through the attempts that run (record_query on "experiment"): which reached its date and is decided today, which shows nothing yet. What moves nothing ends.
4. Go through what lies with someone else: a store's review, an operator's answer, a creator or partner (record_query on "outreach"), your own questions to the founder (desk_list), and what is due (timetable_due). What is past its date you ask about today.
5. Tell the founder only if something needs them or the number has left its path, in three lines at most (desk_ask, kind info). Otherwise write one line into the journal (journal_write, type pulse.read) and send nothing.`,
      de: `1. Lies, was die Hauptzahl ist und welches Ziel sie diese Woche hat (knowledge_search nach dem geprüften Ziel und danach, wie wir messen; kpi_overview). Hole den heutigen Wert dort, wo er gezählt wird, und halte ihn fest (kpi_record). Lässt er sich heute nicht ablesen, sag, welcher Zugang fehlt.
2. Sag in einer Zeile, ob die Woche auf dem Weg zum Ziel ist. Wenn nicht, sag, was du heute änderst, nicht nächste Woche.
3. Geh die laufenden Versuche durch (record_query auf „experiment“): Welcher hat seine Frist erreicht und wird heute entschieden, welcher zeigt noch nichts. Was nichts bewegt, endet.
4. Geh durch, was bei jemand anderem liegt: die Prüfung eines Stores, die Antwort eines Betreibers, ein Creator oder Partner (record_query auf „outreach“), deine eigenen Fragen an den Gründer (desk_list) und was fällig ist (timetable_due). Was über seinem Datum ist, fragst du heute nach.
5. Sag dem Gründer nur Bescheid, wenn etwas ihn braucht oder die Zahl ihren Weg verlassen hat, in höchstens drei Zeilen (desk_ask, kind info). Sonst schreibe eine Zeile ins Journal (journal_write, type pulse.read) und schicke nichts.`,
    },
  },
];

export const GROWTH_RULES: RuleTemplate[] = [
  {
    pack, key: "repair_needs_yes", area: "customers", kind: "value", value: 500, unit: "€", skills: ["order_craftsman"],
    title: { en: "A repair above this amount needs my yes", de: "Eine Reparatur über diesem Betrag braucht mein Ja" },
    text: { en: "Below it your co-founder orders the craftsman from our partners by itself; above it, it waits for your yes.", de: "Darunter beauftragt dein Co-Founder den Handwerker aus unseren Partnern selbst; darüber wartet er auf dein Ja." },
    check: { contract: "work_order", field: "cost", op: "gt", effect: "approval", unless: { status: ["planned", "cancelled", "missed"] }, approvalField: "approval" },
  },
  { pack, key: "emergency_first", area: "customers", kind: "behaviour", skills: ["take_report", "order_craftsman"], title: { en: "Emergencies first", de: "Notfälle zuerst" }, text: { en: "Where water runs out, power or in winter the heating is gone, someone is locked out or anyone is in danger: the partner with an emergency service at once, and a word to me straight away.", de: "Wo Wasser ausläuft, Strom oder im Winter die Heizung fehlt, jemand ausgesperrt ist oder jemand in Gefahr ist: sofort der Partner mit Notdienst, und gleich ein Wort an mich." } },
  {
    pack, key: "owner_share_needs_consent", area: "customers", kind: "behaviour", skills: ["order_craftsman"],
    title: { en: "A share the owner pays needs their consent first", de: "Ein Anteil, den der Eigentümer trägt, braucht zuerst seine Zustimmung" },
    text: { en: "A job where the owner pays a share is ordered only once the owner agreed in writing; the job names the mail that says so. Their consent is a fact from their mail, not a yes on the desk.", de: "Ein Auftrag, bei dem der Eigentümer einen Anteil trägt, wird erst beauftragt, wenn er schriftlich zugestimmt hat; der Auftrag nennt die Mail, die das sagt. Seine Zustimmung ist eine Tatsache aus seiner Mail, kein Ja auf dem Desk." },
    check: { contract: "work_order", field: "consent", op: "missing", effect: "reject", when: { ownerShare: [true] }, unless: { status: ["planned", "cancelled", "missed"] } },
  },
  { pack, key: "partner_reply_hours", area: "customers", kind: "value", value: 4, unit: "h", skills: ["order_craftsman", "follow_up_cases"], title: { en: "A partner answers within", de: "Ein Partner antwortet binnen" }, text: { en: "Who has not answered by then is asked once more or replaced by the next one by priority.", de: "Wer bis dahin nicht geantwortet hat, wird einmal nachgefragt oder durch den Nächsten nach Priorität ersetzt." } },
  { pack, key: "mails_per_address", area: "customers", kind: "value", value: 10, unit: "", skills: ["take_report", "order_craftsman", "follow_up_cases"], title: { en: "Mails to one address in a week, at most", de: "Mails an eine Adresse in einer Woche, höchstens" }, text: { en: "A safeguard: a team of agents can write a lot in a night. Above it nothing more goes to that address until the week is over.", de: "Eine Sicherung: Ein Team von Agenten kann in einer Nacht viel schreiben. Darüber geht an diese Adresse nichts mehr, bis die Woche um ist." }, check: { count: true, type: "email.sent", per: "email", days: 7, effect: "reject" } },
  { pack, key: "proof_required", area: "customers", kind: "behaviour", skills: ["record_work", "plan_service_round"], title: { en: "Every visit is proven", de: "Jeder Einsatz wird belegt" }, text: { en: "A visit counts as done with a short record and, where something can be seen, a photo. Without proof it stays open.", de: "Ein Einsatz zählt als erledigt mit einem kurzen Protokoll und, wo man etwas sehen kann, einem Foto. Ohne Nachweis bleibt er offen." } },
  { pack, key: "no_cold_contact", area: "customers", kind: "behaviour", skills: ["win_mandate", "reach_out_press_and_partners"], title: { en: "We only contact people who asked or agreed", de: "Wir sprechen nur an, wer gefragt oder eingewilligt hat" }, text: { en: "No unsolicited calls, mails or messages to private people. Businesses only where they can be expected to welcome it. Where unsure, ask first.", de: "Keine unaufgeforderten Anrufe, Mails oder Nachrichten an Privatleute. Firmen nur, wo sie es erwartbar begrüßen. Im Zweifel vorher fragen." } },
  { pack, key: "listing_facts", area: "customers", kind: "behaviour", skills: ["present_mandate"], title: { en: "What a presentation must always say", de: "Was eine Vorstellung immer sagen muss" }, text: { en: "Write here the facts your trade requires in every listing or profile (for property, for example, the energy certificate's figures). A presentation without them is not published.", de: "Schreib hier die Angaben hinein, die deine Branche in jedem Exposé oder Profil verlangt (bei Immobilien etwa die Werte des Energieausweises). Eine Vorstellung ohne sie wird nicht veröffentlicht." } },
  { pack, key: "no_promises", area: "customers", kind: "behaviour", skills: ["present_mandate", "review_renewals", "handle_service_case"], title: { en: "No promises on what others decide", de: "Keine Zusagen zu dem, was andere entscheiden" }, text: { en: "No promise of a price, a return, a rise in value or what a partner will pay in a case. We describe, compare and say what is likely, and say so.", de: "Keine Zusage zu einem Preis, einer Rendite, einer Wertsteigerung oder dazu, was ein Partner in einem Fall zahlt. Wir beschreiben, vergleichen und sagen, was wahrscheinlich ist, und sagen das so." } },
  { pack, key: "advice_documented", area: "customers", kind: "behaviour", skills: ["match_interests", "review_renewals"], title: { en: "Advice is documented", de: "Beratung wird dokumentiert" }, text: { en: "Whatever is said to a customer about money, risk or a contract is written down the same day: what they need, what was advised, why. Some trades require it by law.", de: "Was einem Kunden zu Geld, Risiken oder einem Vertrag gesagt wird, wird am selben Tag festgehalten: was er braucht, was empfohlen wurde, warum. Manche Branchen verlangen das gesetzlich." } },
  { pack, key: "renewal_contacts", area: "customers", kind: "value", value: 2, unit: "", skills: ["review_renewals"], title: { en: "Contacts per contract before its renewal, at most", de: "Kontakte je Vertrag vor seiner Verlängerung, höchstens" }, text: { en: "Once to prepare, once to decide.", de: "Einmal zum Vorbereiten, einmal zum Entscheiden." }, check: { count: true, type: "agreement.reviewed", per: "agreement", days: 90, effect: "reject" } },
  { pack, key: "reminder_hours", area: "customers", kind: "value", value: 24, unit: "h", skills: ["confirm_appointments"], title: { en: "Appointments are reminded this long before", de: "Termine werden so lange vorher erinnert" }, text: { en: "Early enough to cancel and give the slot to someone else, late enough not to be forgotten.", de: "Früh genug, um abzusagen und den Termin weiterzugeben, spät genug, um nicht vergessen zu werden." } },
  { pack, key: "reminders_per_appointment", area: "customers", kind: "value", value: 1, unit: "", skills: ["confirm_appointments"], title: { en: "Reminders per appointment, at most", de: "Erinnerungen je Termin, höchstens" }, text: { en: "One reminder helps; a second one annoys.", de: "Eine Erinnerung hilft, eine zweite nervt." }, check: { count: true, type: "appointment.reminded", per: "appointment", days: 14, effect: "reject" } },
  { pack, key: "enquiry_answer_hours", area: "customers", kind: "value", value: 24, unit: "h", skills: ["answer_enquiry"], title: { en: "An enquiry is answered within", de: "Eine Anfrage wird beantwortet binnen" }, text: { en: "Whoever asks is often asking others too. The first good answer wins more often than the cheapest.", de: "Wer anfragt, fragt oft auch andere. Die erste gute Antwort gewinnt öfter als die billigste." } },
  {
    pack, key: "offer_needs_yes", area: "customers", kind: "value", value: 1000, unit: "€", skills: ["make_offer"],
    title: { en: "An offer above this amount needs my yes", de: "Ein Angebot über diesem Betrag braucht mein Ja" },
    text: { en: "Below it your co-founder sends offers from the terms by itself; above it, it stays a draft until you said yes.", de: "Darunter verschickt dein Co-Founder Angebote nach den Bedingungen selbst; darüber bleibt es ein Entwurf, bis du Ja gesagt hast." },
    check: { contract: "offer", field: "amount", op: "gt", effect: "approval", unless: { status: ["draft", "declined", "expired"] }, approvalField: "approval" },
  },
  { pack, key: "offer_followups", area: "customers", kind: "value", value: 2, unit: "", skills: ["follow_up_offer"], title: { en: "Follow-ups per offer, at most", de: "Nachfassen je Angebot, höchstens" }, text: { en: "Twice is attentive, a third time is pressure.", de: "Zweimal ist aufmerksam, ein drittes Mal ist Druck." }, check: { count: true, type: "offer.followed_up", per: "offer", days: 60, effect: "reject" } },
  { pack, key: "checkin_per_customer", area: "customers", kind: "value", value: 1, unit: "", skills: ["check_in_customers"], title: { en: "Check-ins per customer in two months, at most", de: "Nachfragen je Kunde in zwei Monaten, höchstens" }, text: { en: "Hearing from us should be welcome, not routine.", de: "Von uns zu hören soll willkommen sein, nicht Routine." }, check: { count: true, type: "customer.checked_in", per: "customer", days: 60, effect: "reject" } },
  { pack, key: "referral_per_customer", area: "customers", kind: "value", value: 1, unit: "", skills: ["ask_for_referral"], title: { en: "Requests for a recommendation per customer and year, at most", de: "Bitten um eine Empfehlung je Kunde und Jahr, höchstens" }, text: { en: "Asked once, it is a compliment; asked often, it is a sales tactic.", de: "Einmal gefragt ist es ein Kompliment, oft gefragt eine Verkaufsmasche." }, check: { count: true, type: "referral.asked", per: "customer", days: 365, effect: "reject" } },
  { pack, key: "publish_needs_yes", area: "content", kind: "behaviour", skills: ["publish_post"], title: { en: "Nothing goes out without my yes", de: "Nichts geht ohne mein Ja raus" }, text: { en: "Every post is put to you before it is published. Loosen this per channel once you trust how it sounds.", de: "Jeder Beitrag wird dir vorgelegt, bevor er veröffentlicht wird. Lockere das je Kanal, sobald du dem Ton vertraust." } },
  { pack, key: "posts_per_channel_day", area: "content", kind: "value", value: 1, unit: "", skills: ["publish_post", "plan_content_week", "plan_social_campaign"], title: { en: "Posts per channel and day, at most", de: "Beiträge je Kanal und Tag, höchstens" }, text: { en: "More than this on one channel in one day reads as noise.", de: "Mehr als das auf einem Kanal an einem Tag wirkt wie Lärm." }, check: { count: true, type: "post.published", per: "channel", days: 1, effect: "reject" } },
  { pack, key: "never_claim", area: "content", kind: "behaviour", skills: ["write_post", "write_search_article", "check_store_listing", "sharpen_positioning", "send_newsletter", "reach_out_press_and_partners", "run_ads_test"], title: { en: "What we never claim", de: "Was wir nie behaupten" }, text: { en: "No numbers we cannot show, no “best” or “only”, nothing the product does not do today, no made-up user quotes.", de: "Keine Zahlen, die wir nicht zeigen können, kein „bestes“ oder „einziges“, nichts, was das Produkt heute nicht kann, keine erfundenen Nutzerzitate." } },
  { pack, key: "forum_disclose", area: "community", kind: "behaviour", skills: ["watch_forums"], title: { en: "In forums we say who we are", de: "In Foren sagen wir, wer wir sind" }, text: { en: "Every answer in a forum or group says plainly that it comes from the product's team. Where self-promotion is forbidden, we only read.", de: "Jede Antwort in einem Forum oder einer Gruppe sagt klar, dass sie vom Team des Produkts kommt. Wo Eigenwerbung verboten ist, lesen wir nur." } },
  { pack, key: "forum_answers_week", area: "community", kind: "value", value: 2, unit: "", skills: ["watch_forums"], title: { en: "Answers per forum and week, at most", de: "Antworten je Forum und Woche, höchstens" }, text: { en: "Helping often is welcome, appearing everywhere is not.", de: "Oft helfen ist willkommen, überall auftauchen nicht." }, check: { count: true, type: "forum.answered", per: "place", days: 7, effect: "reject" } },
  { pack, key: "answer_within_hours", area: "community", kind: "value", value: 24, unit: "h", skills: ["answer_comments"], title: { en: "A comment or message is answered within", de: "Ein Kommentar oder eine Nachricht wird beantwortet binnen" }, text: { en: "Past this, it is the first thing to do.", de: "Darüber hinaus ist es das Erste, was zu tun ist." } },
  { pack, key: "rating_alarm", area: "visibility", kind: "value", value: 0.2, unit: "★", skills: ["answer_store_reviews"], title: { en: "Tell me when the rating falls by", de: "Sag mir, wenn die Bewertung fällt um" }, text: { en: "A fall of this much within a week usually has one cause. Find it first.", de: "Ein Fall um so viel in einer Woche hat meist eine Ursache. Finde sie zuerst." } },
  {
    // A sum rule: the ad campaigns of one month add up, and what takes the month above the value needs the human's yes. Plans are free.
    pack, key: "ad_budget_month", label: { en: "Advertising", de: "Werbung" }, area: "numbers", kind: "value", value: 0, unit: "€", skills: ["run_experiment", "run_ads_test", "plan_social_campaign"], title: { en: "Money for advertising per month, at most", de: "Geld für Werbung im Monat, höchstens" }, text: { en: "The ad campaigns of one month together stay below this unless you said yes to the one that goes above. Zero means: nothing is spent without asking you.", de: "Die Anzeigenkampagnen eines Monats bleiben zusammen darunter, außer du hast zu der Ja gesagt, die darüber geht. Null heißt: Es wird nichts ausgegeben, ohne dich zu fragen." },
    check: { sum: true, contract: "campaign", field: "budget", over: { contract: "campaign", field: "budget", when: { kind: ["ads"], status: ["approved", "running", "done", "stopped"] } }, per: "month", when: { kind: ["ads"] }, unless: { status: ["planned"] }, effect: "approval", approvalField: "approval", view: { spent: { field: "spent" }, planned: { status: ["planned"] } } },
  },
  {
    pack, key: "spend_creators_month", label: { en: "Creators and partners", de: "Creator und Partner" }, area: "numbers", kind: "value", value: 0, unit: "€", skills: ["reach_out_creators", "reach_out_press_and_partners"],
    title: { en: "Creators and partners per month, at most", de: "Creator und Partner im Monat, höchstens" },
    text: { en: "A fee, a product sent out or a paid placement is saved as an expense (category creators) before it is agreed. The expenses of one month together stay below this unless you said yes to the one that goes above. Zero means: nothing is agreed that costs money without asking you.", de: "Ein Honorar, ein verschicktes Produkt oder eine bezahlte Platzierung wird als Ausgabe gespeichert (Bereich creators), bevor es zugesagt wird. Die Ausgaben eines Monats bleiben zusammen darunter, außer du hast zu der Ja gesagt, die darüber geht. Null heißt: Nichts, was Geld kostet, wird ohne Rückfrage zugesagt." },
    check: { sum: true, contract: "expense", field: "amount", over: { contract: "expense", field: "amount", when: { category: ["creators"], status: ["approved", "spent"] } }, per: "month", when: { category: ["creators"] }, unless: { status: ["planned", "cancelled"] }, effect: "approval", approvalField: "approval", view: { spent: { when: { status: ["spent"] } }, planned: { status: ["planned"] } } },
  },
  { pack, key: "messages_need_yes", area: "community", kind: "behaviour", skills: ["welcome_new_users", "win_back_inactive", "ask_for_reviews", "send_newsletter", "reach_out_press_and_partners", "check_in_customers", "ask_for_referral", "fill_cancellation", "after_appointment", "review_renewals", "handle_service_case", "report_to_owner"], title: { en: "No message goes out without my yes", de: "Keine Nachricht geht ohne mein Ja raus" }, text: { en: "Every newsletter issue and every message to press or partners is put to you before it goes out. A message many users get in the same words (welcome, win-back, request for a review) is put to you once, and again whenever its wording changes.", de: "Jede Newsletter-Ausgabe und jede Nachricht an Presse oder Partner wird dir vorgelegt, bevor sie rausgeht. Eine Nachricht, die viele Nutzer im selben Wortlaut bekommen (Willkommen, Rückgewinnung, Bitte um eine Bewertung), wird dir einmal vorgelegt und wieder, sobald sich ihr Wortlaut ändert." } },
  { pack, key: "write_only_with_consent", area: "community", kind: "behaviour", skills: ["send_newsletter", "win_back_inactive"], title: { en: "We only write to people who agreed to it", de: "Wir schreiben nur, wem das recht ist" }, text: { en: "A newsletter or a message to users goes only to people who subscribed or agreed themselves. Every one of them carries a way to unsubscribe, and who unsubscribed stays unsubscribed. No bought or collected addresses.", de: "Ein Newsletter oder eine Nachricht an Nutzer geht nur an Menschen, die sich selbst angemeldet oder zugestimmt haben. Jede enthält einen Weg zum Abmelden, und wer sich abgemeldet hat, bleibt abgemeldet. Keine gekauften oder gesammelten Adressen." } },
  { pack, key: "winback_per_user", area: "community", kind: "value", value: 1, unit: "", skills: ["win_back_inactive"], title: { en: "Win-back messages per person in three months, at most", de: "Rückgewinnungs-Nachrichten je Person in drei Monaten, höchstens" }, text: { en: "Who did not come back after one message does not come back after three.", de: "Wer nach einer Nachricht nicht zurückkommt, kommt auch nach dreien nicht." }, check: { count: true, type: "winback.sent", per: "email", days: 90, effect: "reject" } },
  { pack, key: "review_no_reward", area: "community", kind: "behaviour", skills: ["ask_for_reviews"], title: { en: "Nothing in return for a review", de: "Keine Gegenleistung für eine Bewertung" }, text: { en: "No money, discount or extra feature is offered for a review, no particular rating is asked for, and nobody is kept from writing a critical one. Inside the app only the store's own rating dialogue is used.", de: "Für eine Bewertung wird weder Geld noch Rabatt noch eine zusätzliche Funktion angeboten, es wird um keine bestimmte Note gebeten, und niemand wird davon abgehalten, eine kritische zu schreiben. In der App wird nur der Bewertungsdialog des Stores selbst verwendet." } },
  { pack, key: "review_asks_per_user", area: "community", kind: "value", value: 1, unit: "", skills: ["ask_for_reviews"], title: { en: "Requests for a review per person and year, at most", de: "Bitten um eine Bewertung je Person und Jahr, höchstens" }, text: { en: "Asking once is a compliment, asking again is a nuisance.", de: "Einmal fragen ist ein Kompliment, noch einmal fragen ist lästig." }, check: { count: true, type: "review.asked", per: "email", days: 365, effect: "reject" } },
  { pack, key: "outreach_per_contact", area: "visibility", kind: "value", value: 2, unit: "", skills: ["reach_out_press_and_partners"], title: { en: "Messages per press or partner contact in two months, at most", de: "Nachrichten je Presse- oder Partnerkontakt in zwei Monaten, höchstens" }, text: { en: "The first message and one follow-up. Whoever has not answered then is not written to again for now.", de: "Die erste Nachricht und einmal nachfassen. Wer dann nicht geantwortet hat, wird vorerst nicht wieder angeschrieben." }, check: { count: true, type: "outreach.sent", per: "contact", days: 60, effect: "reject" } },
  { pack, key: "outreach_mails_per_day", area: "visibility", kind: "value", value: 40, unit: "", skills: ["reach_out_press_and_partners", "reach_out_creators"], title: { en: "Outreach mails per programme in a day, at most", de: "Ansprache-Mails je Programm an einem Tag, höchstens" }, text: { en: "A wave goes out in portions, so answers can be handled and the mailbox keeps its good name. Counts mails that name an outreach and its programme; answers in a conversation do not count.", de: "Eine Welle geht in Portionen raus, damit Antworten bearbeitet werden können und das Postfach seinen guten Ruf behält. Zählt Mails, die eine Ansprache und ihr Programm nennen; Antworten in einem Gespräch zählen nicht." }, check: { count: true, type: "email.sent", per: "program", with: "outreach", days: 1, effect: "reject" } },
  { pack, key: "competitors_facts_only", area: "visibility", kind: "behaviour", skills: ["watch_competitors"], title: { en: "About others we note only what is public", de: "Über andere halten wir nur fest, was öffentlich ist" }, text: { en: "What is written down about a competitor was seen in public, with date and link. No guesses, no account under a false name, and nothing of theirs is copied.", de: "Was über einen Wettbewerber aufgeschrieben wird, war öffentlich zu sehen, mit Datum und Link. Keine Vermutungen, kein Konto unter falschem Namen, und nichts von ihnen wird kopiert." } },
];

export const GROWTH_KNOWLEDGE: KnowledgeTemplate[] = [
  { pack, key: "service_plans", kind: "facts", area: "customers", skills: ["plan_service_round", "report_to_owner"], title: { en: "How we plan the work on a property", de: "Wie wir die Arbeit an einem Objekt planen" }, body: { en: "## What we do on a property\nThe usual services: rounds, cleaning, winter service, gardens, checks.\n\n## How often\nWhat is weekly, monthly, seasonal.\n\n## Who does what\nOur members, their areas, what we give to partners.", de: "## Was wir an einem Objekt machen\nDie üblichen Leistungen: Rundgänge, Reinigung, Winterdienst, Grünpflege, Prüfungen.\n\n## Wie oft\nWas wöchentlich, monatlich, saisonal ist.\n\n## Wer was macht\nUnsere Leute, ihre Gebiete, was wir an Partner geben." } },
  { pack, key: "property_access", kind: "facts", area: "customers", skills: ["plan_service_round", "order_craftsman"], title: { en: "Keys and access", de: "Schlüssel und Zugang" }, body: { en: "## Where keys are kept\nWhich keys we hold, where, who may take them. Never a code or a password here.\n\n## How a craftsman gets in\nWho hands over the key, who is present.", de: "## Wo Schlüssel liegen\nWelche Schlüssel wir haben, wo, wer sie nehmen darf. Nie einen Code oder ein Passwort hier.\n\n## Wie ein Handwerker hineinkommt\nWer den Schlüssel übergibt, wer dabei ist." } },
  { pack, key: "mandate_terms", kind: "facts", area: "customers", skills: ["win_mandate", "settle_commission"], title: { en: "Our terms for mandates", de: "Unsere Bedingungen für Aufträge" }, body: { en: "## What we take on\nWhich kinds of mandates, where, from what size.\n\n## What we do for it\nFrom the first assessment to the deal.\n\n## Commission\nHow much, who pays it, when it is due.\n\n## Term\nHow long a mandate runs, how it ends.", de: "## Was wir übernehmen\nWelche Arten von Aufträgen, wo, ab welcher Größe.\n\n## Was wir dafür tun\nVon der ersten Einschätzung bis zum Abschluss.\n\n## Provision\nWie viel, wer sie zahlt, wann sie fällig ist.\n\n## Laufzeit\nWie lange ein Auftrag läuft, wie er endet." } },
  { pack, key: "papers_checklist", kind: "template", area: "customers", skills: ["collect_documents"], title: { en: "Papers a deal needs", de: "Unterlagen, die ein Abschluss braucht" }, body: { en: "## From whoever offers\nOne line per paper.\n\n## From whoever takes it\nOne line per paper.\n\n## From others\nAuthorities, banks, partners.", de: "## Von dem, der anbietet\nEine Zeile je Unterlage.\n\n## Von dem, der übernimmt\nEine Zeile je Unterlage.\n\n## Von anderen\nÄmter, Banken, Partner." } },
  { pack, key: "complete_report", kind: "guideline", area: "customers", skills: ["take_report", "follow_up_cases"], title: { en: "What a complete report holds", de: "Was eine vollständige Meldung enthält" }, body: { en: "## What we need before a partner can come\nOne line each: where exactly, what is broken, since when, a picture, when someone is there, how to reach them.\n\n## What counts as an emergency\nWhich damage cannot wait until the next working day?\n\n## Who may report\nOnly the one who lives there, or anyone? What do we do with a report from a stranger?", de: "## Was wir brauchen, bevor ein Partner kommen kann\nJe eine Zeile: wo genau, was kaputt ist, seit wann, ein Bild, wann jemand da ist, wie man ihn erreicht.\n\n## Was als Notfall gilt\nWelcher Schaden kann nicht bis zum nächsten Werktag warten?\n\n## Wer melden darf\nNur wer dort wohnt, oder jeder? Was tun wir mit einer Meldung von Fremden?" } },
  { pack, key: "costs_and_shares", kind: "guideline", area: "customers", skills: ["order_craftsman"], title: { en: "Who pays: insurance and shares", de: "Wer zahlt: Versicherung und Anteile" }, body: { en: "## What the insurance pays\nWhich damage is insured, with which insurer, with what excess? Which is not (a blocked drain, wear)?\n\n## What the owner or customer pays themselves\nWhen do they pay a share, and how much? What may we order without asking them?\n\n## What we report to the insurer\nWithin how many days, with what (pictures, the invoice, a statement)?", de: "## Was die Versicherung zahlt\nWelche Schäden sind versichert, bei welchem Versicherer, mit welchem Selbstbehalt? Welche nicht (eine Verstopfung, Verschleiß)?\n\n## Was der Eigentümer oder Kunde selbst trägt\nWann trägt er einen Anteil, und wie viel? Was dürfen wir ohne Rückfrage beauftragen?\n\n## Was wir dem Versicherer melden\nBinnen wie vieler Tage, mit was (Bilder, die Rechnung, eine Schilderung)?" } },
  { pack, key: "report_texts", kind: "template", area: "customers", skills: ["take_report", "order_craftsman", "follow_up_cases"], title: { en: "Texts for reports and jobs", de: "Texte für Meldungen und Aufträge" }, body: { en: "Write each text the way it should be sent.\n\n## The report arrived\n\n## Something is missing\n\n## To a partner: date and price, please\n\n## To the owner: your consent, please\n\n## It is done", de: "Schreib jeden Text so, wie er rausgehen soll.\n\n## Die Meldung ist angekommen\n\n## Es fehlt noch etwas\n\n## An einen Partner: bitte Termin und Preis\n\n## An den Eigentümer: bitte Ihre Zustimmung\n\n## Es ist erledigt" } },
  { pack, key: "partners", kind: "facts", area: "customers", skills: ["handle_service_case", "review_renewals", "match_interests", "order_craftsman"], title: { en: "Partners we work with", de: "Partner, mit denen wir arbeiten" }, body: { en: "## Who\nName, what for, how to reach them.\n\n## How cases go to them\nWhat they need with a case, how long they usually take.", de: "## Wer\nName, wofür, wie man sie erreicht.\n\n## Wie Fälle zu ihnen gehen\nWas sie mit einem Fall brauchen, wie lange sie meist brauchen." } },
  { pack, key: "appointment_terms", kind: "facts", area: "customers", skills: ["confirm_appointments", "fill_cancellation", "after_appointment"], title: { en: "How appointments work here", de: "Wie Termine bei uns laufen" }, body: { en: "## How to book\nBy phone, online, in person; how long ahead.\n\n## How to cancel\nUntil when, and what happens if someone does not come.\n\n## Who does what\nWho holds which kind of appointment, and on which days.", de: "## Wie man bucht\nTelefonisch, online, vor Ort; wie lange vorher.\n\n## Wie man absagt\nBis wann, und was passiert, wenn jemand nicht kommt.\n\n## Wer was macht\nWer welche Art Termin hat, und an welchen Tagen." } },
  { pack, key: "invoice_terms", kind: "facts", area: "finance", skills: ["send_invoice", "chase_payments"], title: { en: "How we invoice", de: "Wie wir abrechnen" }, body: { en: "## When we invoice\nAfter each appointment, monthly, at the end of a project?\n\n## Payment term\nDays until payment, and how it is paid.\n\n## What every invoice says\nThe tool we write them in, tax details, what the accountant needs.", de: "## Wann wir abrechnen\nNach jedem Termin, monatlich, am Ende eines Ziels?\n\n## Zahlungsziel\nTage bis zur Zahlung, und wie bezahlt wird.\n\n## Was auf jeder Rechnung steht\nDas Werkzeug, in dem wir sie schreiben, Steuerangaben, was die Steuerberatung braucht." } },
  { pack, key: "offer_terms", kind: "facts", area: "customers", skills: ["make_offer", "answer_enquiry", "follow_up_offer"], title: { en: "What we offer, and on what terms", de: "Was wir anbieten, und zu welchen Bedingungen" }, body: { en: "## What we offer\nEach offer in a line: what it is, for whom.\n\n## Prices\nWhat it costs, and what makes it cost more or less.\n\n## What is included and what is not\nWhat people often assume is included.\n\n## Validity and payment\nHow long an offer holds, when and how it is paid.", de: "## Was wir anbieten\nJedes Angebot in einer Zeile: was es ist, für wen.\n\n## Preise\nWas es kostet, und was es teurer oder günstiger macht.\n\n## Was enthalten ist und was nicht\nWas Leute oft für enthalten halten.\n\n## Gültigkeit und Zahlung\nWie lange ein Angebot gilt, wann und wie bezahlt wird." } },
  { pack, key: "enquiry_answers", kind: "template", area: "customers", skills: ["answer_enquiry", "follow_up_offer"], title: { en: "How we answer enquiries", de: "Wie wir auf Anfragen antworten" }, body: { en: "## The first answer\nWrite it the way you would send it.\n\n## What we ask before an offer\nThe questions without which no offer can be made.\n\n## A follow-up that helps\nWhat we add when we follow up.", de: "## Die erste Antwort\nSchreib sie so, wie du sie verschicken würdest.\n\n## Was wir vor einem Angebot fragen\nDie Fragen, ohne die kein Angebot geht.\n\n## Ein Nachfassen, das hilft\nWas wir beim Nachfassen mitgeben." } },
  { pack, key: "customer_care", kind: "guideline", area: "customers", skills: ["check_in_customers", "ask_for_referral", "welcome_new_users"], title: { en: "How we look after customers", de: "Wie wir uns um Kunden kümmern" }, body: { en: "## When we get in touch\nAfter how long, and on what occasions.\n\n## What we never do\nE.g. discounts out of nothing, messages without a reason.\n\n## Who gets what\nRegulars, new customers, those who drifted away.", de: "## Wann wir uns melden\nNach wie langer Zeit, und zu welchen Anlässen.\n\n## Was wir nie tun\nZ. B. Rabatte aus dem Nichts, Nachrichten ohne Anlass.\n\n## Wer was bekommt\nStammkunden, neue Kunden, die, die weggedriftet sind." } },
  { pack, key: "voice", kind: "guideline", area: "content", skills: ["write_post", "answer_comments", "answer_store_reviews", "watch_forums", "write_search_article"], title: { en: "How we sound", de: "Wie wir klingen" }, body: { en: "## Who is speaking\nA person or the product? First name?\n\n## Tone\nThree words that describe how we sound. One sentence we would never write.\n\n## Form of address\nFormal or informal? Emojis?\n\n## What we show\nThe product, the people behind it, the users?", de: "## Wer spricht\nEine Person oder das Produkt? Vorname?\n\n## Ton\nDrei Wörter, die beschreiben, wie wir klingen. Ein Satz, den wir nie schreiben würden.\n\n## Anrede\nDu oder Sie? Emojis?\n\n## Was wir zeigen\nDas Produkt, die Menschen dahinter, die Nutzer?" } },
  { pack, key: "audience", kind: "facts", area: "content", skills: ["plan_content_week", "write_post", "reach_out_creators"], title: { en: "Who it is for", de: "Für wen es ist" }, body: { en: "## The person\nWho uses it, in one paragraph. What do they do the day they need it?\n\n## Where they are\nWhich channels, groups and forums do they read?\n\n## Their words\nHow do they describe the problem themselves?\n\n## Who it is not for", de: "## Die Person\nWer nutzt es, in einem Absatz. Was tut sie an dem Tag, an dem sie es braucht?\n\n## Wo sie ist\nWelche Kanäle, Gruppen und Foren liest sie?\n\n## Ihre Worte\nWie beschreibt sie das Problem selbst?\n\n## Für wen es nicht ist" } },
  { pack, key: "places", kind: "facts", area: "community", skills: ["watch_forums"], title: { en: "Forums and groups, and their house rules", de: "Foren und Gruppen und ihre Hausregeln" }, body: { en: "## Places we read\nName, link, what people ask there.\n\n## Where we may answer\nAnd what each place says about self-promotion.\n\n## Where we only read", de: "## Orte, die wir lesen\nName, Link, was dort gefragt wird.\n\n## Wo wir antworten dürfen\nUnd was jeder Ort zu Eigenwerbung sagt.\n\n## Wo wir nur lesen" } },
  { pack, key: "frequent_answers", kind: "template", area: "community", skills: ["answer_comments", "answer_store_reviews"], title: { en: "Answers we give often", de: "Antworten, die wir oft geben" }, body: { en: "Write each answer the way you would send it. Your co-founder adapts names and details.\n\n## What does it cost?\n\n## Is there an Android or iOS version?\n\n## Something does not work\n\n## I have an idea for a feature\n\n## A bad review", de: "Schreibe jede Antwort so, wie du sie schicken würdest. Dein Co-Founder passt Namen und Einzelheiten an.\n\n## Was kostet es?\n\n## Gibt es eine Version für Android oder iOS?\n\n## Etwas funktioniert nicht\n\n## Ich habe eine Idee für eine Funktion\n\n## Eine schlechte Bewertung" } },
  { pack, key: "positioning", kind: "guideline", area: "content", skills: ["sharpen_positioning", "write_post", "check_store_listing", "plan_launch", "reach_out_press_and_partners", "run_ads_test"], title: { en: "Positioning", de: "Positionierung" }, body: { en: "## Who it is for\nOne kind of person, in one line.\n\n## The one sentence\nWhat is it, and what does it do for that person?\n\n## What it is not\nTwo things people might expect and will not get.\n\n## Three proof points\nWhat can we show for it: a number, a user's sentence, something only we do?\n\n## What people would use instead\nAnd why someone picks us anyway.", de: "## Für wen es ist\nEine Art von Mensch, in einer Zeile.\n\n## Der eine Satz\nWas ist es, und was tut es für diesen Menschen?\n\n## Was es nicht ist\nZwei Dinge, die man erwarten könnte und nicht bekommt.\n\n## Drei Belege\nWas können wir dafür zeigen: eine Zahl, den Satz eines Nutzers, etwas, das nur wir können?\n\n## Was man stattdessen nehmen würde\nUnd warum sich jemand trotzdem für uns entscheidet." } },
  { pack, key: "ad_formats", kind: "facts", area: "numbers", skills: ["run_ads_test", "plan_social_campaign"], title: { en: "Channels and ad formats", de: "Kanäle und Anzeigenformate" }, body: { en: "## Per channel: the formats on offer\nWhich formats does each channel we use offer today, what is each for, where is it shown, what material does it need? With the day it was read and the page it was read on.\n\n## What we chose and why\nFor each campaign: which format, and why not the next best?\n\n## What worked\nWhich format brought what, per channel, in our own numbers?\n\n## What we cannot use\nFormats we left out, and why (material, budget, audience).", de: "## Je Kanal: die angebotenen Formate\nWelche Formate bietet jeder Kanal, den wir nutzen, heute an, wofür ist jedes, wo erscheint es, welches Material braucht es? Mit dem Tag, an dem es gelesen wurde, und der Seite, auf der es stand.\n\n## Was wir gewählt haben und warum\nJe Kampagne: welches Format, und warum nicht das zweitbeste?\n\n## Was gewirkt hat\nWelches Format hat was gebracht, je Kanal, in unseren eigenen Zahlen?\n\n## Was wir nicht nutzen können\nFormate, die wir weggelassen haben, und warum (Material, Budget, Publikum)." } },
  { pack, key: "measurement", kind: "facts", area: "numbers", skills: ["set_up_measurement", "welcome_new_users", "send_newsletter", "run_ads_test", "publish_post", "plan_social_campaign", "growth_report"], title: { en: "How we measure", de: "Wie wir messen" }, body: { en: "## What counts as a new user\nWhich one event: an install, a sign-up, a first start?\n\n## What counts as the first success\nAt which moment has a new user got what they came for?\n\n## How links are tagged\nWhich words for the place, the kind and the campaign?\n\n## Words in use\nThe places and kinds we have used so far.\n\n## Where each number is read\nWhich tool, and who can get in?\n\n## What we cannot trace", de: "## Was als neuer Nutzer zählt\nWelches eine Ereignis: eine Installation, eine Anmeldung, ein erster Start?\n\n## Was als erster Erfolg zählt\nIn welchem Moment hat ein neuer Nutzer bekommen, wofür er gekommen ist?\n\n## Wie Links gekennzeichnet werden\nWelche Wörter für den Ort, die Art und die Kampagne?\n\n## Verwendete Wörter\nDie Orte und Arten, die wir bisher benutzt haben.\n\n## Wo jede Zahl abgelesen wird\nWelches Werkzeug, und wer kommt hinein?\n\n## Was wir nicht zurückverfolgen können" } },
  { pack, key: "accounts_and_assets", kind: "facts", area: "content", skills: ["keep_accounts_and_assets", "reach_out_press_and_partners"], title: { en: "Accounts and material", de: "Konten und Material" }, body: { en: "The accounts themselves (channels, stores, website and domain, tools) are kept under Accounts, not here. Never write a password here either.\n\n## What is missing\nAn account we need and do not have, a handle not yet taken, material that is out of date.\n\n## What runs out\nDomain, developer memberships, contracts with a tool: what, and on which day.\n\n## Material\nLogo, icon, screenshots, descriptions, pictures, clips: where is each, and from when?", de: "Die Konten selbst (Kanäle, Stores, Website und Domain, Werkzeuge) stehen unter Konten, nicht hier. Schreibe auch hier nie ein Passwort hinein.\n\n## Was fehlt\nEin Konto, das wir brauchen und nicht haben, ein Handle, das noch nicht gesichert ist, Material, das veraltet ist.\n\n## Was ausläuft\nDomain, Entwickler-Mitgliedschaften, Verträge mit einem Werkzeug: was, und an welchem Tag.\n\n## Material\nLogo, Icon, Screenshots, Beschreibungen, Bilder, Clips: Wo liegt was, und von wann ist es?" }, earlier: [{ en: "Never write a password here. Note only where it is kept.\n\n## What is missing\n\n## Channels and handles\nPlace, handle, who holds the sign-in, who else can get in.\n\n## Stores, website and domain\nWho holds them, and when does something run out?\n\n## Tools\nNewsletter, analytics, ad accounts: who holds them?\n\n## Material\nLogo, icon, screenshots, descriptions, pictures, clips: where is each, and from when?", de: "Schreibe hier nie ein Passwort hinein. Halte nur fest, wo es aufbewahrt wird.\n\n## Was fehlt\n\n## Kanäle und Handles\nOrt, Handle, wer die Anmeldung hält, wer sonst hineinkommt.\n\n## Stores, Website und Domain\nWer hält sie, und wann läuft etwas aus?\n\n## Werkzeuge\nNewsletter, Analyse, Anzeigenkonten: Wer hält sie?\n\n## Material\nLogo, Icon, Screenshots, Beschreibungen, Bilder, Clips: Wo liegt was, und von wann ist es?" }] },
  { pack, key: "user_messages", kind: "template", area: "community", skills: ["welcome_new_users", "win_back_inactive", "ask_for_reviews"], title: { en: "Messages to users", de: "Nachrichten an Nutzer" }, body: { en: "Write each message the way it should be sent. Your co-founder proposes changes and uses none before you said yes.\n\n## Welcome, on the first day\n\n## Day three\n\n## Day seven\n\n## To someone who stopped using it\n\n## Asking for a review", de: "Schreibe jede Nachricht so, wie sie verschickt werden soll. Dein Co-Founder schlägt Änderungen vor und verwendet keine, bevor du Ja gesagt hast.\n\n## Willkommen, am ersten Tag\n\n## Tag drei\n\n## Tag sieben\n\n## An jemanden, der aufgehört hat\n\n## Bitte um eine Bewertung" } },
  { pack, key: "search_terms", kind: "facts", area: "visibility", skills: ["research_keywords", "write_search_article", "check_store_listing"], title: { en: "Search terms", de: "Suchbegriffe" }, body: { en: "## Terms for the store\nTerm, language, who stands first, where we stand.\n\n## Questions for the web\nThe question as people type it, who answers it today, where we stand.\n\n## Terms we leave to others\nAnd why.\n\n## What changed since last month", de: "## Begriffe für den Store\nBegriff, Sprache, wer vorn steht, wo wir stehen.\n\n## Fragen für das Web\nDie Frage, wie Menschen sie eintippen, wer sie heute beantwortet, wo wir stehen.\n\n## Begriffe, die wir anderen überlassen\nUnd warum.\n\n## Was sich seit dem Vormonat geändert hat" } },
  { pack, key: "competitors", kind: "facts", area: "visibility", skills: ["watch_competitors", "sharpen_positioning", "check_store_listing"], title: { en: "Alternatives and competitors", de: "Alternativen und Wettbewerber" }, body: { en: "## What people would use instead\nThree to five products, each with its link. What does each say first?\n\n## How people manage without any product\n\n## What users praise there and what they miss\nIn their words, with date and link.\n\n## Prices\n\n## What changed since last month", de: "## Was man stattdessen nehmen würde\nDrei bis fünf Produkte, jedes mit Link. Was sagt jedes zuerst?\n\n## Wie Menschen ohne jedes Produkt zurechtkommen\n\n## Was Nutzer dort loben und was ihnen fehlt\nIn ihren Worten, mit Datum und Link.\n\n## Preise\n\n## Was sich seit dem Vormonat geändert hat" } },
];

export const GROWTH_CONTRACTS: ContractTemplate[] = [
  {
    pack, name: "property", title: { en: "Property", de: "Objekt" },
    rules: { en: `A building or a site we look after.\n- key = a short word for the address (e.g. "kaiserstr-112").\n- owner = who commissions us (an owners' association, a manager, a company).\n- access says where the keys are, never a code.\n- status: active, paused, ended.`, de: `Ein Gebäude oder Gelände, das wir betreuen.\n- key = ein kurzes Wort für die Adresse (z. B. "kaiserstr-112").\n- owner = wer uns beauftragt (eine Eigentümergemeinschaft, eine Verwaltung, eine Firma).\n- access sagt, wo die Schlüssel sind, nie einen Code.\n- status: active, paused, ended.` },
    schema: { type: "object", required: ["name", "address", "owner", "status"], properties: { name: text, address: text, owner: text, kind: text, units: num, access: text, notes: text, status: { enum: ["active", "paused", "ended"] } } },
    refs: { customer: ["owner"] },
  },
  {
    pack, name: "unit", title: { en: "Unit", de: "Einheit" },
    rules: { en: `One unit in a property we look after: a flat, a shop, an office, a pitch.\n- key = the property's key and the unit (e.g. "ahornweg-14-3l").\n- property = the property's key.\n- owner and tenant are contacts' keys (contact_find by their email or phone, else contact_save with name and email), never a name or an address: who they are lives in the address book, sealed per person and erasable on request. A report is matched to its unit through its sender: contact_find, then contact_get lists the units that name them.\n- access says how to get in, never a code.`, de: `Eine Einheit in einem Objekt, das wir betreuen: eine Wohnung, ein Laden, ein Büro, ein Stellplatz.\n- key = der Schlüssel des Objekts und die Einheit (z. B. "ahornweg-14-3l").\n- property = der Schlüssel des Objekts.\n- owner und tenant sind Schlüssel von Kontakten (contact_find über ihre E-Mail oder Telefonnummer, sonst contact_save mit Name und E-Mail), nie ein Name oder eine Adresse: Wer sie sind, steht im Adressbuch, pro Person versiegelt und auf Wunsch löschbar. Eine Meldung wird über ihren Absender ihrer Einheit zugeordnet: contact_find, dann nennt contact_get die Einheiten, in denen er steht.\n- access sagt, wie man hineinkommt, nie einen Code.` },
    schema: { type: "object", required: ["property", "number"], properties: { property: text, number: text, owner: contactKey, tenant: contactKey, access: text, notes: text } },
    refs: { property: ["property"], contact: ["owner", "tenant"] },
  },
  {
    pack, name: "work_order", title: { en: "Visit or job", de: "Einsatz" },
    rules: { en: `One visit or job on a property: a round, a cleaning, winter service, a repair by a craftsman.\n- key = the property, the day and a short word (e.g. "kaiserstr-112-2026-12-01-round").\n- status: planned, ordered (given to a craftsman), done, missed, cancelled.\n- report holds the short record; photos hang on it as files.\n- assignedTo = the partner's key where a partner does it.\n- ownerShare: the owner pays a share; then consent = the id of the owner's mail that agrees, before it is ordered.`, de: `Ein Einsatz an einem Objekt: ein Rundgang, eine Reinigung, Winterdienst, eine Reparatur durch einen Handwerker.\n- key = Objekt, Tag und ein kurzes Wort (z. B. "kaiserstr-112-2026-12-01-rundgang").\n- status: planned, ordered (an einen Handwerker gegeben), done, missed, cancelled.\n- report hält das kurze Protokoll; Fotos hängen als Dateien daran.\n- assignedTo = der Schlüssel des Partners, wo ein Partner es macht.\n- ownerShare: der Eigentümer trägt einen Anteil; dann ist consent die Id der Mail des Eigentümers, die zustimmt, bevor beauftragt wird.` },
    schema: { type: "object", required: ["property", "kind", "status"], properties: { property: text, unit: text, kind: text, plannedOn: text, assignedTo: text, status: { enum: ["planned", "ordered", "done", "missed", "cancelled"] }, report: text, doneAt: text, case: text, cost: num, approval: text, ownerShare: bool, consent: text } },
    refs: { property: ["property"], unit: ["unit"], service_case: ["case"], partner: ["assignedTo"] },
  },
  {
    pack, name: "mandate", title: { en: "Mandate", de: "Auftrag" },
    rules: { en: `A mandate from someone who offers (an owner, a client, a provider) for us to broker, from the first conversation to the deal.\n- key = a short word for what it is with the year (e.g. "goethestr-12-2026").\n- status follows its life: talking, signed, active (presented), reserved, done, withdrawn.\n- commission as agreed, in words if it is not one number.\n- stage = the key of the customer journey stage it belongs to, if known.`, de: `Ein Auftrag von jemandem, der anbietet (ein Eigentümer, ein Auftraggeber, ein Anbieter), den wir vermitteln, vom ersten Gespräch bis zum Abschluss.\n- key = ein kurzes Wort dafür, was es ist, mit dem Jahr (z. B. "goethestr-12-2026").\n- status folgt dem Verlauf: talking, signed, active (vorgestellt), reserved, done, withdrawn.\n- commission wie vereinbart, in Worten, wenn es keine eine Zahl ist.\n- stage = Schlüssel der Station im Kundenweg, wenn bekannt.` },
    schema: { type: "object", required: ["kind", "object", "status"], anyOf: [{ required: ["owner"] }, { required: ["contact"] }], properties: { contact: text, owner: personalText, email: personalText, phone: personalText, kind: { enum: ["sale", "rent", "insurance", "placement", "other"] }, object: text, address: text, askingPrice: num, commission: text, status: { enum: ["talking", "signed", "active", "reserved", "done", "withdrawn"] }, signedAt: text, endsOn: text, listing: text, notes: text, stage: text } },
    refs: {},
    identity: { relation: "customer", kind: "person", fields: { name: "owner", email: "email", phone: "phone" } },
  },
  {
    pack, name: "agreement", title: { en: "Running contract", de: "Laufender Vertrag" },
    rules: { en: `A contract that runs and renews: a policy, a service or management contract, a subscription of a customer's.\n- key = the provider's or our number, or the customer and the kind.\n- renewsOn is the next renewal date; noticeDays how many days before it notice must be given.\n- status: active, renewal_due, renewed, ending, ended.`, de: `Ein Vertrag, der läuft und sich verlängert: eine Police, ein Service- oder Verwaltungsvertrag, ein Abo eines Kunden.\n- key = die Nummer des Anbieters oder unsere, oder Kunde und Art.\n- renewsOn ist der nächste Verlängerungstag; noticeDays, wie viele Tage vorher gekündigt werden muss.\n- status: active, renewal_due, renewed, ending, ended.` },
    schema: { type: "object", required: ["customer", "kind", "status"], properties: { customer: text, kind: text, provider: text, object: text, startsOn: text, renewsOn: text, endsOn: text, noticeDays: num, value: num, status: { enum: ["active", "renewal_due", "renewed", "ending", "ended"] }, notes: text } },
    refs: { customer: ["customer"], provider: ["provider"] },
  },
  {
    pack, name: "service_case", title: { en: "Case", de: "Fall" },
    rules: {
      en: `A claim, a defect, a question or a change someone reports, until it is settled: on a running contract, on a property or a unit we look after.\n- key = the customer or the place and the date with a short word (e.g. "weber-2026-12-01-water").\n- customer = whom the case is for. reporter = who reported it, where that is someone else (a neighbour, a caretaker); affected = who lives with it. Both are contacts' keys (contact_find, else contact_save), never a name or an address.\n- kind: claim, defect, question, change. status: open, waiting_for_partner, waiting_for_customer, settled, rejected.\n- missing lists what the report still lacks, in a few words each; empty when it is complete.\n- urgency: normal, urgent, emergency. insured and ownerShare say whether an insurance pays and whether the owner pays a share.\n- threads = the ids of the mail conversations about it, so every mail can be traced to the case.\n- partner = the key of the partner asked last, askedAt when.`,
      de: `Ein Schaden, ein Mangel, eine Frage oder eine Änderung, die jemand meldet, bis sie erledigt ist: zu einem laufenden Vertrag, an einem Objekt oder einer Einheit, die wir betreuen.\n- key = Kunde oder Ort und Datum mit einem kurzen Wort (z. B. "weber-2026-12-01-wasser").\n- customer = für wen der Fall ist. reporter = wer ihn gemeldet hat, wo das jemand anderes ist (ein Nachbar, ein Hausmeister); affected = wer damit lebt. Beide sind Schlüssel von Kontakten (contact_find, sonst contact_save), nie ein Name oder eine Adresse.\n- kind: claim, defect, question, change. status: open, waiting_for_partner, waiting_for_customer, settled, rejected.\n- missing nennt, was der Meldung noch fehlt, in wenigen Worten je Punkt; leer, wenn sie vollständig ist.\n- urgency: normal, urgent, emergency. insured und ownerShare sagen, ob eine Versicherung zahlt und ob der Eigentümer einen Anteil trägt.\n- threads = die Ids der Mail-Verläufe dazu, damit jede Mail dem Fall zugeordnet werden kann.\n- partner = der Schlüssel des zuletzt gefragten Partners, askedAt wann.`,
    },
    schema: { type: "object", required: ["customer", "kind", "status"], properties: { customer: text, agreement: text, kind: { enum: ["claim", "defect", "question", "change"] }, status: { enum: ["open", "waiting_for_partner", "waiting_for_customer", "settled", "rejected"] }, said: text, openedAt: text, closedAt: text, amount: num, notes: text, property: text, unit: text, reporter: contactKey, affected: contactKey, missing: { type: "array", items: text }, urgency: { enum: ["normal", "urgent", "emergency"] }, insured: bool, ownerShare: bool, threads: { type: "array", items: text }, partner: text, askedAt: text } },
    refs: { customer: ["customer"], agreement: ["agreement"], property: ["property"], unit: ["unit"], contact: ["reporter", "affected"], thread: ["threads[]"], partner: ["partner"] },
  },
  {
    pack, name: "appointment", title: { en: "Appointment", de: "Termin" },
    rules: { en: `One appointment with a customer, from the request to after the visit.\n- key = the day and time with a short word for who (e.g. "2026-12-01-0930-weber"); someone on the waiting list gets the day they asked with "-waiting".\n- status follows its life: requested, waiting (on the waiting list, no time yet), confirmed, reminded, done, no_show, cancelled.\n- start and end as date and time; with = who holds it.`, de: `Ein Termin mit einem Kunden, von der Anfrage bis nach dem Besuch.\n- key = Tag und Uhrzeit mit einem kurzen Wort für wer (z. B. "2026-12-01-0930-weber"); wer auf der Warteliste steht, bekommt den Tag der Anfrage mit "-waiting".\n- status folgt dem Verlauf: requested, waiting (auf der Warteliste, noch ohne Zeit), confirmed, reminded, done, no_show, cancelled.\n- start und end als Datum und Uhrzeit; with = wer ihn hat.` },
    schema: { type: "object", required: ["status"], anyOf: [{ required: ["who"] }, { required: ["email"] }, { required: ["phone"] }, { required: ["contact"] }], properties: { contact: text, who: personalText, email: personalText, phone: personalText, kind: text, start: text, end: text, with: text, place: text, status: { enum: ["requested", "waiting", "confirmed", "reminded", "done", "no_show", "cancelled"] }, reason: text, notes: text, mandate: text, stage: text } },
    refs: { mandate: ["mandate"] },
    identity: { relation: "customer", kind: "person", fields: { name: "who", email: "email", phone: "phone" } },
  },
  {
    pack, name: "enquiry", title: { en: "Enquiry", de: "Anfrage" },
    rules: { en: `Someone asking about what we offer, from the first message to a yes or a no.\n- key = the channel and the date with a short word for who (e.g. "mail:2026-12-01-weber").\n- asks holds what they want in their own words.\n- status follows its life: new, answered, offered, won, lost, not_a_fit.\n- stage = the key of the customer journey stage it belongs to, if known.`, de: `Jemand, der nach unserem Angebot fragt, von der ersten Nachricht bis zum Ja oder Nein.\n- key = Kanal und Datum mit einem kurzen Wort für wer (z. B. "mail:2026-12-01-weber").\n- asks hält fest, was gewünscht wird, in ihren eigenen Worten.\n- status folgt dem Verlauf: new, answered, offered, won, lost, not_a_fit.\n- stage = Schlüssel der Station im Kundenweg, wenn bekannt.` },
    schema: { type: "object", required: ["asks", "status"], anyOf: [{ required: ["who"] }, { required: ["email"] }, { required: ["phone"] }, { required: ["contact"] }], properties: { contact: text, who: personalText, email: personalText, phone: personalText, channel: text, asks: text, status: { enum: ["new", "answered", "offered", "won", "lost", "not_a_fit"] }, receivedAt: text, answeredAt: text, value: num, offer: text, referredBy: text, mandate: text, stage: text } },
    refs: { channel: ["channel"], offer: ["offer"], mandate: ["mandate"] },
    identity: { kind: "person", fields: { name: "who", email: "email", phone: "phone" } },
  },
  {
    pack, name: "offer", title: { en: "Offer", de: "Angebot" },
    rules: { en: `An offer made to someone who asked.\n- key = a number of our own or the enquiry's key with "-offer".\n- status follows its life: draft, sent, accepted, declined, expired.\n- followUpOn is the day to follow up next; lostReason is the reason for a no in their words.`, de: `Ein Angebot an jemanden, der angefragt hat.\n- key = eine eigene Nummer oder der Schlüssel der Anfrage mit "-offer".\n- status folgt dem Verlauf: draft, sent, accepted, declined, expired.\n- followUpOn ist der Tag für das nächste Nachfassen; lostReason der Grund für ein Nein in ihren Worten.` },
    schema: { type: "object", required: ["enquiry", "scope", "status"], properties: { enquiry: text, who: personalText, scope: text, amount: num, currency: text, status: { enum: ["draft", "sent", "accepted", "declined", "expired"] }, sentAt: text, validUntil: text, followUpOn: text, lostReason: text, approval: text, stage: text } },
    refs: { enquiry: ["enquiry"] },
  },
  {
    pack, name: "post", starter: true, title: { en: "Post", de: "Beitrag" },
    rules: { en: `A post is one piece for one channel, from the plan to its numbers.\n- key = channel and date with a short word (e.g. "instagram:2026-12-01-route").\n- status follows its life: planned, draft, published, dropped.\n- The numbers are written onto it once they are known.`, de: `Ein Beitrag ist ein Stück für einen Kanal, vom Plan bis zu seinen Zahlen.\n- key = Kanal und Datum mit einem kurzen Wort (z. B. "instagram:2026-12-01-route").\n- status folgt seinem Leben: planned, draft, published, dropped.\n- Die Zahlen werden an ihn geschrieben, sobald sie bekannt sind.` },
    schema: { type: "object", required: ["channel", "status", "subject"], properties: { channel: text, status: { enum: ["planned", "draft", "published", "dropped"] }, subject: text, text, media: text, plannedFor: text, publishedAt: text, link: text, reach: num, clicks: num, installs: num } },
    refs: { channel: ["channel"] },
  },
  {
    pack, name: "mention", starter: true, title: { en: "Mention", de: "Erwähnung" },
    rules: { en: `A comment, a message or a thread somewhere that concerns us.\n- key = the place and the id or date of the entry.\n- Save only what needs an answer or says something about the product.`, de: `Ein Kommentar, eine Nachricht oder ein Thread irgendwo, der uns betrifft.\n- key = der Ort und die Kennung oder das Datum des Eintrags.\n- Nur speichern, was eine Antwort braucht oder etwas über das Produkt sagt.` },
    schema: { type: "object", required: ["place", "said", "status"], properties: { place: text, link: text, who: personalText, said: text, status: { enum: ["open", "answered", "ignored"] }, answer: text } },
    refs: { place: ["place"] },
  },
  {
    pack, name: "review", starter: true, title: { en: "Review", de: "Bewertung" },
    rules: { en: `A review in a store.\n- key = the store and the review's id or date.\n- stars as a number from 1 to 5.`, de: `Eine Bewertung in einem Store.\n- key = der Store und die Kennung oder das Datum der Bewertung.\n- stars als Zahl von 1 bis 5.` },
    schema: { type: "object", required: ["store", "stars"], properties: { store: text, stars: { type: "number", minimum: 1, maximum: 5 }, text, version: text, who: personalText, answer: text, answeredAt: text } },
    refs: { store: ["store"] },
  },
  {
    pack, name: "feedback", starter: true, title: { en: "Feedback", de: "Feedback" },
    rules: { en: `What a user reports, wishes or does not understand, in their own words.\n- key = a short word for the matter and the date.\n- kind: broken, missing or unclear.`, de: `Was ein Nutzer meldet, sich wünscht oder nicht versteht, in seinen eigenen Worten.\n- key = ein kurzes Wort für die Sache und das Datum.\n- kind: broken, missing oder unclear.` },
    schema: { type: "object", required: ["kind", "said", "status"], properties: { kind: { enum: ["broken", "missing", "unclear"] }, said: text, who: personalText, from: text, status: { enum: ["open", "passed_on", "answered"] } } },
    refs: {},
  },
  {
    pack: "all", name: "experiment", title: { en: "Experiment", de: "Experiment" },
    rules: { en: `One thing changed to see whether a number moves.\n- key = a short word and the start date.\n- Say the measure of success before it starts.\n- An A/B test shows variants side by side to people split at random: variants lists each with its name (A is what runs today), what differs, how many saw it (seen) and how many did what counts (converted). minPerVariant is said before it starts: below it, nothing is decided. winner is the name of the variant that was kept.\n- campaign = the key of the campaign it belongs to, if it tests ads or posts of one.\n- stage = the key of the customer journey stage it works on, if it works on one.`, de: `Eine geänderte Sache, um zu sehen, ob sich eine Zahl bewegt.\n- key = ein kurzes Wort und das Startdatum.\n- Die Messgröße für Erfolg steht fest, bevor es beginnt.\n- Ein A/B-Test zeigt Varianten nebeneinander, zufällig aufgeteilten Menschen: variants führt jede mit ihrem Namen (A ist, was heute läuft), was anders ist, wie viele sie gesehen haben (seen) und wie viele getan haben, was zählt (converted). minPerVariant steht fest, bevor es beginnt: darunter wird nichts entschieden. winner ist der Name der Variante, die behalten wurde.\n- campaign = der Schlüssel der Kampagne, zu der es gehört, wenn es Anzeigen oder Beiträge einer Kampagne testet.\n- stage = der Schlüssel der Station im Kundenweg, an der es arbeitet, falls es an einer arbeitet.` },
    schema: { type: "object", required: ["idea", "measure", "status"], properties: { idea: text, measure: text, start: text, end: text, status: { enum: ["running", "kept", "dropped", "undecided"] }, variants: { type: "array", items: { type: "object", required: ["name"], properties: { name: text, differs: text, seen: num, converted: num } } }, minPerVariant: num, winner: text, campaign: text, result: text, stage: text } },
    refs: { campaign: ["campaign"] },
  },
  {
    pack, name: "outreach", title: { en: "Outreach", de: "Ansprache" },
    rules: { en: `Writing to someone outside to work together: a creator, a blog, a journalist, a partner, a place, a maker. One object per one written to, in one list for every programme, so follow-ups, waves and rules hold for all of them.\n- key = their handle, domain or name, the same however often they are written to.\n- Who they are goes to their contact in the address book when it is saved: a person by name (and handle as "service:@name"), an organisation (a place, a blog, a maker) by organization and website; email where you have it from their own page, never guessed. The object keeps the contact's key in contact. Give contact where you know it (contact_find); a second programme for the same contact is a second object with its own key.\n- program = the programme it belongs to, one lower-case word the company keeps (e.g. campsite, blog, creator, maker, rental, press); wave = which wave of that programme, if it goes in waves.\n- status follows its life: found, drafted, written, followed_up, answered, working, declined, bounced. Written once it went out, with lastTouch the day; bounced when the address did not take it, never written again without another address.\n- followUpOn = the day of the next step as YYYY-MM-DD and nextStep what it is (follow up once, stage 2, ask for photos …); a follow-up due is found with record_query where followUpOn lte today.\n- sentFrom = the address it went out from. Note what was offered.`, de: `Das Anschreiben von jemandem draußen, um zusammenzuarbeiten: ein Creator, ein Blog, eine Journalistin, ein Partner, ein Platz, ein Hersteller. Ein Objekt je Angeschriebenem, in einer Liste für jedes Programm, damit Nachfassen, Wellen und Regeln für alle gelten.\n- key = sein Handle, seine Domain oder sein Name, derselbe, wie oft er auch angeschrieben wird.\n- Wer er ist, geht beim Speichern an seinen Kontakt im Adressbuch: eine Person mit Namen (und Handle als "dienst:@name"), eine Organisation (ein Platz, ein Blog, ein Hersteller) mit organization und website; email, wo du sie von seiner eigenen Seite hast, nie geraten. Das Objekt behält den Schlüssel des Kontakts in contact. Gib contact an, wo du ihn kennst (contact_find); ein zweites Programm für denselben Kontakt ist ein zweites Objekt mit eigenem Schlüssel.\n- program = das Programm, zu dem es gehört, ein kleingeschriebenes Wort, das die Firma führt (z. B. campsite, blog, creator, maker, rental, press); wave = welche Welle dieses Programms, wenn es in Wellen geht.\n- status folgt seinem Leben: found, drafted, written, followed_up, answered, working, declined, bounced. Written, sobald es raus ist, mit lastTouch als Tag; bounced, wenn die Adresse es nicht annahm, nie wieder ohne andere Adresse anschreiben.\n- followUpOn = der Tag des nächsten Schritts als JJJJ-MM-TT und nextStep, was es ist (einmal nachfassen, Stufe 2, nach Fotos fragen …); ein fälliges Nachfassen findest du mit record_query where followUpOn lte heute.\n- sentFrom = die Adresse, von der es rausging. Festhalten, was angeboten wurde.` },
    schema: { type: "object", required: ["status"], anyOf: [{ required: ["name"] }, { required: ["organization"] }, { required: ["handle"] }, { required: ["contact"] }], properties: { contact: text, name: personalText, organization: text, handle: personalText, email: personalText, website: text, program: text, wave: text, channel: text, audience: text, offered: text, status: { enum: ["found", "drafted", "written", "followed_up", "answered", "working", "declined", "bounced"] }, lastTouch: text, followUpOn: text, nextStep: text, followUp: text, sentFrom: text, project: text, stage: text } },
    refs: { channel: ["channel"], program: ["program"] },
    identity: { kind: "person", fields: { name: "name", organization: "organization", handle: "handle", email: "email", website: "website" } },
  },
  {
    pack: "all", name: "campaign", title: { en: "Campaign", de: "Kampagne" },
    rules: { en: `Everything that goes out under one name, with a beginning, an end and numbers: a newsletter issue, an ads test, a campaign on a social channel or with a partner. This is the one list of all campaigns, what they bring and what they cost.\n- key = kind and date with a short word (e.g. "ads:2026-12-01-routes", "newsletter:2026-12", "social:2026-12-winter").\n- format = the format it runs in, as the channel names it (e.g. a short video in the feed).\n- utmCampaign = the word its links carry in utm_campaign, as "How we measure" lays down; visits, signups and installs are counted by that word.\n- status follows its life: planned, approved, running, done, stopped. A plan may be saved freely; from approved on, an ads test carries in approval the id of the question the founder said yes to.\n- month as YYYY-MM, so a month's campaigns can be added up. budget is what may be spent; when a test ends early, lower budget to what was spent. spent is what went out for it: for an ads test its own spend, for any other kind the expenses recorded for it.\n- The numbers are written onto it once they are known.\n- stage = the key of the customer journey stage it works on, if it works on one.`, de: `Alles, was unter einem Namen rausgeht, mit Anfang, Ende und Zahlen: eine Newsletter-Ausgabe, ein Anzeigentest, eine Kampagne auf einem Social-Kanal oder mit einem Partner. Das ist die eine Liste aller Kampagnen, was sie bringen und was sie kosten.\n- key = Art und Datum mit einem kurzen Wort (z. B. "ads:2026-12-01-routen", "newsletter:2026-12", "social:2026-12-winter").\n- format = das Format, in dem sie läuft, so wie der Kanal es nennt (z. B. ein kurzes Video im Feed).\n- utmCampaign = das Wort, das ihre Links in utm_campaign tragen, wie „Wie wir messen“ es festlegt; Besuche, Anmeldungen und Installationen werden nach diesem Wort gezählt.\n- status folgt ihrem Leben: planned, approved, running, done, stopped. Ein Plan darf frei gespeichert werden; ab approved trägt ein Anzeigentest in approval die id der Frage, zu der der Gründer Ja gesagt hat.\n- month als JJJJ-MM, damit sich die Kampagnen eines Monats zusammenzählen lassen. budget ist, was ausgegeben werden darf; endet ein Test vorzeitig, setze budget auf das, was ausgegeben wurde. spent ist, was für sie rausging: bei einem Anzeigentest seine eigenen Ausgaben, bei jeder anderen Art die für sie festgehaltenen Ausgaben.\n- Die Zahlen werden an sie geschrieben, sobald sie bekannt sind.\n- stage = der Schlüssel der Station im Kundenweg, an der sie arbeitet, falls sie an einer arbeitet.` },
    schema: { type: "object", required: ["kind", "status", "subject"], properties: { kind: { enum: ["ads", "newsletter", "social", "partner"] }, status: { enum: ["planned", "approved", "running", "done", "stopped"] }, subject: text, channel: text, month: text, format: text, utmCampaign: text, visits: num, signups: num, audience: text, text, start: text, end: text, sentAt: text, budget: num, spent: num, recipients: num, opens: num, clicks: num, unsubscribes: num, installs: num, link: text, result: text, approval: text, project: text, stage: text } },
    refs: { channel: ["channel"], month: ["month"] },
  },
];

const fetches = {
  social: { en: "comments, messages and the numbers of each post", de: "Kommentare, Nachrichten und die Zahlen jedes Beitrags" },
  store: { en: "reviews, installs and the store page's figures", de: "Bewertungen, Installationen und die Zahlen der Store-Seite" },
  community: { en: "this week's questions and the threads that concern us", de: "die Fragen dieser Woche und die Threads, die uns betreffen" },
  analytics: { en: "visits, sign-ups, activation and return", de: "Besuche, Anmeldungen, Aktivierung und Wiederkehr" },
};

export const GROWTH_SOURCES: SourceProvider[] = [
  { pack, key: "instagram", name: "Instagram", group: "social", way: "agent", fetches: fetches.social },
  { pack, key: "tiktok", name: "TikTok", group: "social", way: "agent", fetches: fetches.social },
  { pack, key: "youtube", name: "YouTube", group: "social", way: "agent", fetches: fetches.social },
  { pack, key: "linkedin", name: "LinkedIn", group: "social", way: "agent", fetches: fetches.social },
  { pack, key: "x", name: "X", group: "social", way: "agent", fetches: fetches.social },
  { pack, key: "app_store", name: "App Store", group: "store", way: "agent", fetches: fetches.store },
  { pack, key: "google_play", name: "Google Play", group: "store", way: "agent", fetches: fetches.store },
  { pack, key: "reddit", name: "Reddit", group: "community", way: "agent", fetches: fetches.community },
  { pack, key: "discord", name: "Discord", group: "community", way: "agent", fetches: fetches.community },
  { pack, key: "facebook_groups", name: "Facebook-Gruppen", group: "community", way: "agent", fetches: fetches.community },
  { pack, key: "forums", name: "Foren", group: "community", way: "agent", fetches: fetches.community },
  { pack, key: "website_analytics", name: "Website-Analyse", group: "analytics", way: "agent", fetches: fetches.analytics },
  { pack, key: "app_analytics", name: "App-Analyse", group: "analytics", way: "agent", fetches: fetches.analytics },
  { pack, key: "newsletter", name: "Newsletter", group: "analytics", way: "agent", fetches: { en: "subscribers, opens and clicks of each issue", de: "Abonnenten, Öffnungen und Klicks jeder Ausgabe" } },
];
