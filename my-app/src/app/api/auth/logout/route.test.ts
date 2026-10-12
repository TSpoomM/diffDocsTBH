import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_SESSION_COOKIE_NAME, PHP_SESSION_COOKIE_NAME } from "@/lib/server/sessionCookieNames";
import { POST } from "./route";

afterEach(() => vi.unstubAllEnvs());

describe("logout", () => {
  it("expires both app and legacy PHP cookies", async () => {
    const response = await POST();
    expect(response.cookies.get(APP_SESSION_COOKIE_NAME)?.value).toBe("");
    expect(response.cookies.get(PHP_SESSION_COOKIE_NAME)?.value).toBe("");
  });

  it("uses the configured PHP cookie scope when clearing it", async () => {
    vi.stubEnv("PHP_SESSION_COOKIE_PATH", "/compile-docs");
    vi.stubEnv("PHP_SESSION_COOKIE_DOMAIN", "example.com");
    const response = await POST();
    expect(response.cookies.get(PHP_SESSION_COOKIE_NAME)).toMatchObject({
      value: "", path: "/compile-docs", domain: "example.com",
    });
  });
});
