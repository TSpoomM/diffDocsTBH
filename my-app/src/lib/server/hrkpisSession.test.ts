import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { HrkpisSessionService } from "./hrkpisSession";

describe("PHP session parsing", () => {
  it("counts UTF-8 bytes in PHP strings and continues to later fields", () => {
    const service = new HrkpisSessionService();
    const parse = service as unknown as { parsePhpSessionData(raw: Buffer): Record<string, unknown> };
    const session = Buffer.from('name|s:6:"สม";userId|s:2:"42";emp_id|s:2:"42";userInv|s:3:"bob";', "utf8");
    expect(parse.parsePhpSessionData(session)).toEqual({ name: "สม", userId: "42", emp_id: "42", userInv: "bob" });
  });

  it("rejects an incomplete scalar instead of looping over it", () => {
    const service = new HrkpisSessionService();
    const parse = service as unknown as { parsePhpSessionData(raw: Buffer): Record<string, unknown> };
    expect(() => parse.parsePhpSessionData(Buffer.from("userId|i:42"))).toThrow("Invalid PHP integer");
  });

  it("reads a PHP session file containing Thai text", async () => {
    const dir = await mkdtemp(join(tmpdir(), "hrkpis-test-"));
    const file = join(dir, "sess_test123");
    try {
      await writeFile(file, 'name|s:6:"สม";userId|s:2:"42";emp_id|s:2:"42";userInv|s:3:"bob";');
      vi.stubEnv("PHP_SESSION_SAVE_PATH", dir);
      vi.resetModules();
      const { HrkpisSessionService: SessionService } = await import("./hrkpisSession");
      expect(await new SessionService().readSession("test123")).toMatchObject({
        userId: "42", empId: "42", userInv: "bob",
      });
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
      await unlink(file);
      await rmdir(dir);
    }
  });
});
