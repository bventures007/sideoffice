import { expect, test } from "vitest";
import { GET } from "@/app/api/get-app/route";
import { APP_STORE_URL, PLAY_STORE_URL, storeFor, storeLinks } from "./mobile-apps";

test("the iPhone app is the App Store's, Android's only Google Play's public page", () => {
  expect(storeLinks().ios).toBe("https://apps.apple.com/app/id6843341892");
  expect([null, PLAY_STORE_URL]).toContain(storeLinks().android);
});

test("the QR address sends each phone to its store, and a computer nowhere", () => {
  const links = { ios: APP_STORE_URL, android: PLAY_STORE_URL };
  expect(storeFor("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)", links)).toBe(links.ios);
  expect(storeFor("Mozilla/5.0 (Linux; Android 16; Pixel 9)", links)).toBe(links.android);
  expect(storeFor("Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)", links)).toBeNull();
  // A phone whose store does not have it yet is not sent to the other one.
  expect(storeFor("Mozilla/5.0 (Linux; Android 16)", { ios: links.ios, android: null })).toBeNull();
});

test("the QR address never leads to the server's own local address", async () => {
  process.env.APP_URL = "https://office.example";
  const go = (ua: string) => GET(new Request("https://localhost:8080/api/get-app", { headers: { "user-agent": ua } })).headers.get("location");
  expect(go("iPhone")).toBe(APP_STORE_URL);
  expect(go("Android")).toBe(storeLinks().android ?? "https://office.example/how-it-works#app");
  expect(go("Macintosh")).toBe("https://office.example/how-it-works#app");
  delete process.env.APP_URL;
});
