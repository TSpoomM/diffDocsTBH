import { describe, expect, it } from "vitest";
import { failureReason } from "./apiError";

describe("failureReason (server)", () => {
  it("names the kind of database failure without its internals", () => {
    expect(failureReason({ code: "ER_BAD_FIELD_ERROR", sqlMessage: "Unknown column 'forbidden_phrases'" })).toContain("migration");
    expect(failureReason({ code: "ECONNREFUSED", address: "10.3.8.222" })).toContain("เชื่อมต่อฐานข้อมูลไม่ได้");
    expect(failureReason({ code: "ECONNREFUSED", address: "10.3.8.222" })).not.toContain("10.3.8.222");
    expect(failureReason(new Error("something else"))).toBeUndefined();
  });
});
