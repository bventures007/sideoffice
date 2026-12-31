import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type DB, dbReady } from ".";

const g = globalThis as { __db?: unknown };
let kept: unknown;
beforeEach(() => { kept = g.__db; g.__db = undefined; vi.useFakeTimers(); vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => { g.__db = kept; vi.useRealTimers(); vi.restoreAllMocks(); });

test("A database that is late is waited for, and the failed tries are not kept", async () => {
  const db = {} as DB;
  const connect = vi.fn<() => Promise<DB>>().mockRejectedValueOnce(new Error("CONNECT_TIMEOUT")).mockRejectedValueOnce(new Error("ECONNREFUSED")).mockResolvedValue(db);
  const ready = dbReady(60_000, connect);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await ready).toBe(db);
  expect(connect).toHaveBeenCalledTimes(3);
  expect(await dbReady(60_000, connect)).toBe(db);
  expect(connect, "an open one is used as it is").toHaveBeenCalledTimes(3);
});

test("One that never comes ends the waiting with its error", async () => {
  const connect = vi.fn(() => Promise.reject(new Error("CONNECT_TIMEOUT")));
  const ready = expect(dbReady(60_000, connect)).rejects.toThrow("CONNECT_TIMEOUT");
  await vi.advanceTimersByTimeAsync(60_000);
  await ready;
  expect(connect.mock.calls.length).toBeGreaterThan(4);
  expect(g.__db).toBeUndefined();
});
