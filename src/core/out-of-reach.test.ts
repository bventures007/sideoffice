import { afterEach, expect, test, vi } from "vitest";
import { noCloudAi, outOfReach } from "./out-of-reach";

afterEach(() => vi.unstubAllEnvs());

test("An AI in the cloud reaches only a public address with https", () => {
  for (const a of ["http://localhost:3000", "https://localhost", "http://office.example.com", "https://127.0.0.1", "https://10.1.2.3", "https://172.20.0.4:8443", "https://192.168.1.5", "https://100.100.1.1", "https://169.254.1.1", "https://[::1]:3000", "https://[fd00::1]", "https://[fe80::1]", "https://[::ffff:10.0.0.1]", "https://nas", "https://nas.local", "nothing"]) expect(outOfReach(a), a).toBe(true);
  for (const a of ["https://office.example.com", "https://quiet-river.trycloudflare.com", "https://172.32.0.1", "https://8.8.8.8", "https://100.20.1.1", "https://[2606:4700::1]", "https://fd-office.example"]) expect(outOfReach(a), a).toBe(false);
});

test("The guide says so on a self-hosted server alone, with a link where the source has one", () => {
  expect(noCloudAi("http://localhost:3000")).toBeNull();
  vi.stubEnv("SELF_HOST", "1");
  expect(noCloudAi("https://office.example.com")).toBeNull();
  expect(noCloudAi("http://localhost:3000")?.guide).toMatch(/\/blob\/HEAD\/docs\/SELF-HOSTING\.md#/);
  vi.stubEnv("SOURCE_URL", "https://code.example/office/");
  expect(noCloudAi("http://localhost:3000")).toEqual({ guide: "https://code.example/office" });
  vi.stubEnv("SOURCE_URL", "");
  expect(noCloudAi("http://localhost:3000")).toEqual({ guide: null });
});
