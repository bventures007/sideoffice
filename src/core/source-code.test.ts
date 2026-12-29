import { afterEach, expect, test, vi } from "vitest";
import { sourceUrl } from "./source-code";

afterEach(() => vi.unstubAllEnvs());

test("The link to the source is there only with a web address", () => {
  for (const none of ["", "  ", "github", "javascript:alert(1)", "/source"]) {
    vi.stubEnv("SOURCE_URL", none);
    expect(sourceUrl(), none).toBeNull();
  }
  vi.stubEnv("SOURCE_URL", " https://code.example/office ");
  expect(sourceUrl()).toBe("https://code.example/office");
});
