/** The terms: said yes to once before there is an account, kept with their version, and the public texts belonging to them. */
import { expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/db";
import { safeNext } from "@/lib/next";
import { proxy } from "@/proxy";
import { NextRequest } from "next/server";
import * as ops from "../ops";
import { TERMS } from "../terms";

test("The account is made with the yes to the terms, which is kept with its version and journalled", async () => {
  const user = { id: "u-terms", email: "terms@b.c", name: "Tess" };
  expect(await ops.termsAccepted(user.id)).toBe(false);
  const ws = await ops.termsAccept(user, { locale: "de", story: "heartbeat" });
  expect(ws).toMatchObject({ ownerId: user.id, story: "heartbeat", locale: "de" });
  expect(await ops.termsAccepted(user.id)).toBe(true);
  const db = await getDb();
  const [row] = await db.select().from(s.users).where(eq(s.users.id, user.id));
  expect(row.termsVersion).toBe(TERMS.version);
  expect(row.termsAcceptedAt).toBeInstanceOf(Date);
  const entries = await db.select().from(s.journal).where(and(eq(s.journal.workspaceId, ws.id), eq(s.journal.type, "terms.accepted")));
  expect(entries).toHaveLength(1);
  // An older version no longer counts once a newer one is required.
  await db.update(s.users).set({ termsVersion: "2020-01-01" }).where(eq(s.users.id, user.id));
  expect(await ops.termsAccepted(user.id)).toBe(false);
  // Someone who had an account before keeps it.
  expect((await ops.termsAccept(user)).id).toBe(ws.id);
});

test("The legal pages have an address per language, and a story leaves no cookie", () => {
  for (const path of ["/de/terms", "/en/terms", "/de/dpa", "/en/dpa", "/de/data-act", "/en/data-act"]) expect(proxy(new NextRequest(`http://localhost${path}`)).headers.get("location"), path).toBeNull();
  expect(proxy(new NextRequest("http://localhost/login?from=heartbeat")).headers.get("set-cookie")).toBeNull();
  expect(safeNext("/oauth/authorize?client_id=x")).toBe("/oauth/authorize?client_id=x");
  for (const bad of ["https://evil.example", "//evil.example", "/desk", undefined]) expect(safeNext(bad)).toBeNull();
});
