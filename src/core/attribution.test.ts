import { expect, test } from "vitest";
import { attributionOf, attributionParams, hostOf, landingOf } from "./attribution";

const of = (query: string, story: Parameters<typeof attributionOf>[1] = null) => { const p = new URLSearchParams(query); return attributionOf((n) => p.get(n), story); };

test("An address carries where a visit came from, and only that", () => {
  const a = of("utm_source=Newsletter&utm_medium=email&utm_campaign=launch-1&referrer_host=www.News.example&landing_path=/de/heartbeat");
  expect(a).toEqual({ utmSource: "newsletter", utmMedium: "email", utmCampaign: "launch-1", referrerHost: "news.example", landingPath: "/heartbeat" });
  // Read back from its own parameters it is the same.
  expect(of(new URLSearchParams(attributionParams(a)).toString())).toEqual(a);
  expect(of("ref=producthunt").utmSource).toBe("producthunt");
  expect(of("ref=producthunt&utm_source=x").utmSource).toBe("x");
  expect(of("", "decide").landingPath).toBe("/decide");
  expect(of("landing_path=/pricing", "decide").landingPath).toBe("/pricing");
});

test("Personal data, tokens and IP addresses in an address are not taken over", () => {
  expect(of(`utm_source=pia@b.c&utm_medium=https://x.y/z&utm_campaign=${"x".repeat(101)}`)).toMatchObject({ utmSource: null, utmMedium: null, utmCampaign: null });
  expect(hostOf("https://user:pw@mail.example:8443/inbox?token=secret#x")).toBe("mail.example");
  for (const bad of ["203.0.113.7", "https://[2001:db8::1]/", "2130706433", "localhost", "pia@b", "", "::"]) expect(hostOf(bad), bad).toBeNull();
  expect(landingOf("/en/docs/rules?token=secret#x")).toBe("/docs/rules");
  expect(landingOf("/de")).toBe("/");
  for (const bad of ["", "/desk", "/join/abcdefghijklmnop", "//evil.example", "/docs/pia@b.c"]) expect(landingOf(bad), bad).toBeNull();
  // A parameter given twice arrives as a list, and is no text.
  expect(attributionOf(() => ["a", "b"])).toMatchObject({ utmSource: null, referrerHost: null });
});
