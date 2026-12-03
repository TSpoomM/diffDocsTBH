import { describe, expect, it } from "vitest";
import { PhrasePattern } from "./phrasePattern";

const run = (text: string) => ({ text, spans: [] });

describe("PhrasePattern", () => {
  it("tells wordings with slots from plain ones", () => {
    expect(PhrasePattern.hasSlots("{เลข} DAYS FREE DEMURRAGE")).toBe(true);
    expect(PhrasePattern.hasSlots("{n} DAYS FREE")).toBe(true);
    expect(PhrasePattern.hasSlots("PRODUCT OF THAILAND")).toBe(false);
  });

  it("takes any figure in a {เลข} slot and reads it off the BL", () => {
    const found = PhrasePattern.find([run("21 DAYS FREE DEMURRAGE AND 10 DAYS FREE DETENTION AT DESTINATION")],
      "{เลข} DAYS FREE DEMURRAGE AND {เลข} DAYS FREE DETENTION AT DESTINATION");
    expect(found?.values).toEqual(["21", "10"]);
  });

  it("still wants every other word as written", () => {
    expect(PhrasePattern.find([run("21 DAYS FREE DEMURAGE AND 10 DAYS FREE DETENTION AT DESTINATION")],
      "{เลข} DAYS FREE DEMURRAGE AND {เลข} DAYS FREE DETENTION AT DESTINATION")).toBeNull();
    expect(PhrasePattern.find([run("FREE DAYS DEMURRAGE")], "{เลข} DAYS FREE DEMURRAGE")).toBeNull();
  });

  it("takes a few words in a {ข้อความ} slot", () => {
    const found = PhrasePattern.find([run("NOTIFY: ABC TRADING CO., LTD AS AGENT")], "NOTIFY: {ข้อความ} AS AGENT");
    expect(found?.values).toEqual(["ABC TRADING CO., LTD"]);
  });

  it("lets near matches count any figure as the slot, so only real misspellings differ", () => {
    const { wanted, got } = PhrasePattern.forNearMatch("{เลข} DAYS FREE", [{ key: "21", start: 0, end: 2 }, { key: "DAYS", start: 3, end: 7 }]);
    expect(wanted.map(token => token.key)).toEqual([PhrasePattern.NUMBER_KEY, "DAYS", "FREE"]);
    expect(got.map(token => token.key)).toEqual([PhrasePattern.NUMBER_KEY, "DAYS"]);
  });
});
