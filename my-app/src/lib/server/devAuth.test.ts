import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("development auth bypass", () => {
  it("does not activate in production even if its flag is set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEV_AUTH_BYPASS", "true");
    vi.resetModules();
    const { isDevAuthBypassEnabled } = await import("./devAuth");
    expect(isDevAuthBypassEnabled).toBe(false);
  });

  it("can activate in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_AUTH_BYPASS", "true");
    vi.resetModules();
    const { isDevAuthBypassEnabled } = await import("./devAuth");
    expect(isDevAuthBypassEnabled).toBe(true);
  });
});
