/**
 * What the flow tests share: one workspace with an agent connected over MCP, made fresh for every test file.
 * Import what a file needs; importing it registers the beforeAll that sets the workspace up.
 */
import type { Client } from "@modelcontextprotocol/client";
import { beforeAll, expect } from "vitest";
import { mcpClient } from "../mcp";
import * as ops from "../ops";

export let ws: string;
export let agent: Client;

export const call = async (name: string, args: Record<string, unknown> = {}) => {
  const res = (await agent.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  const text = res.content[0].text;
  return { isError: Boolean(res.isError), text, json: res.isError ? null : JSON.parse(text) };
};
/** timetable_due comes a page at a time: every page, put together (late in the day more is due than fits one). */
export const dueAll = async () => {
  const all = { dueNow: [] as unknown[], upcoming: [] as unknown[], unfinished: [] as unknown[] };
  let cursor: string | undefined;
  do {
    const page = (await call("timetable_due", cursor ? { cursor } : {})).json;
    for (const k of ["dueNow", "upcoming", "unfinished"] as const) all[k].push(...(page[k] ?? []));
    cursor = page.nextCursor;
  } while (cursor);
  return { json: JSON.parse(JSON.stringify(all)) };
};

beforeAll(async () => {
  const w = await ops.ensureWorkspace({ id: "u1", email: "a@b.c" }, "de");
  ws = w.id;
  await ops.setMandate({ workspaceId: ws, actor: "human:Test" }, "Betreibe Operations.");
  const token = await ops.createAgentToken({ workspaceId: ws, actor: "human:Test" }, "Grok");
  const ctx = await ops.resolveAgentToken(token);
  expect(ctx).toEqual({ workspaceId: ws, actor: "agent:Grok", locale: "de", accessId: expect.any(String) });
  expect(await ops.resolveAgentToken("cf_falsch")).toBeNull();

  agent = (await mcpClient(ctx!)).client;
});

export const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
