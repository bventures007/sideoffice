-- One-time: bring "Check new orders" up to the library's current text (it now works by exception).
-- Skills are editable, so the library never overwrites one by itself; this was asked for by the owner.
UPDATE "skills" s SET
  "summary" = CASE WHEN w."locale" = 'de' THEN $t$Immer wenn Aufträge eingegangen sind: aus fremder Form Aufträge machen und sich um die kümmern, die nicht einfach rausgehen können.$t$ ELSE $t$Whenever orders have come in: turn what arrived in another shape into orders, and deal with the ones that cannot simply go out.$t$ END,
  "body" = CASE WHEN w."locale" = 'de' THEN $t$Aufträge, die ein Shop in der Form des Contracts anliefert, werden ohne dich gespeichert. Einen normalen Auftrag fasst du nicht an; du kümmerst dich um das, was übrig bleibt und was auffällt.
1. Lies die wartenden Rohdaten (raw_list). Was davon Aufträge in anderer Form sind: Lies den Contract „order“ (contract_get) und speichere sie mit record_save und der raw_item_id. Kein Auftrag: raw_reject mit Begründung. Rate nie eine fehlende Adresse oder Menge.
2. Lies die an der Tür abgelehnten Aufträge (raw_list mit Status rejected, Quelle für Quelle): Die Notiz nennt den Grund. Behebe, was du kannst, und speichere sie; melde dem Menschen einen Absender, der immer wieder scheitert.
3. Suche unter den Aufträgen, die seit deinem letzten Lauf neu sind (record_query auf „order“, Status open), nur nach Ausnahmen: Adresse unvollständig oder unplausibel, Menge oder Wert weit über dem Üblichen, derselbe Kunde bestellt dasselbe zweimal binnen Minuten, ein Artikel reicht nicht (record_query auf „stock“).
4. Halte jede Ausnahme an und protokolliere den Grund (type order.on_hold, refs order). Schreibe dem Kunden, oder ask_human, wenn du das nicht kannst oder es nach Betrug aussieht.
5. Reicht ein Artikel nicht, starte den Skill „Nachbestellung vorbereiten“ und sage dem Kunden ehrlich, wann geliefert werden kann.
6. Schreibe die KPI open_orders mit kpi_record fort.$t$ ELSE $t$Orders that a shop delivers in the contract's shape are stored without you. You do not touch a normal order; you handle what is left over and what stands out.
1. Read the pending raw items (raw_list). Those that are orders in another shape: read the "order" contract (contract_get) and save them with record_save and the raw_item_id. Not an order: raw_reject with the reason. Never guess a missing address or quantity.
2. Read the orders refused at the door (raw_list with status rejected, source by source): the note says why. Fix what you can and save them; report a sender that keeps failing to the human.
3. Among the orders new since your last run (record_query on "order", status open) look only for exceptions: address incomplete or implausible, quantity or value far above what is usual, the same customer ordering the same thing twice within minutes, an article that is short (record_query on "stock").
4. Put each exception on hold and record why (type order.on_hold, refs order). Contact the customer, or ask_human if you cannot or if it looks like fraud.
5. If an article is short, start the skill "Prepare a reorder" and tell the customer honestly when it can ship.
6. Record the KPI open_orders with kpi_record.$t$ END,
  "updated_by" = 'system', "updated_at" = now()
FROM "workspaces" w WHERE w."id" = s."workspace_id" AND s."key" = 'check_new_orders';
--> statement-breakpoint
WITH j AS (
  INSERT INTO "journal" ("workspace_id", "actor", "kind", "type", "summary", "details")
  SELECT s."workspace_id", 'system', 'decision', 'skill.saved',
    CASE WHEN w."locale" = 'de' THEN 'Skill „Neue Aufträge prüfen“ auf den aktuellen Text der Bibliothek gebracht' ELSE 'Skill "Check new orders" brought up to the library''s current text' END,
    jsonb_build_object('key', 'check_new_orders', 'source', 'library')
  FROM "skills" s JOIN "workspaces" w ON w."id" = s."workspace_id" WHERE s."key" = 'check_new_orders'
  RETURNING "id", "workspace_id", "at"
)
INSERT INTO "journal_refs" ("workspace_id", "kind", "key", "at", "journal_id")
SELECT "workspace_id", 'skill', 'check_new_orders', "at", "id" FROM j;
