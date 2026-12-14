import { describe, expect, it } from "vitest";
import type { RuleSetInput, RuleSetModel } from "@/core/models/compare/ruleSet.model";
import { DocumentRules } from "./documentRules";
import { RuleSets } from "./ruleSets";

// Made-up carriers and customers: no real document.
const set = (input: Partial<RuleSetInput>): RuleSetInput =>
  ({ scope: "carrier", name: "SAMPLE LINE", keywords: [], on: [], off: [], phrases: [], ...input });
const defaults = DocumentRules.defaults(DocumentRules.presets());

describe("RuleSets", () => {
  const carrier = set({ name: "Sample Line", on: ["ignore-thousands"] });
  const customer = set({ scope: "customer", name: "Acme", keywords: ["ACME TRADING"], on: ["shipper-no-contact"], off: ["ignore-case"],
    phrases: ["14 DAYS FREE TIME"] });
  const other = set({ scope: "customer", name: "Other", keywords: ["OTHER IMPORT"] });

  it("picks the BL carrier's set and each customer whose words are in the SI (spacing and case ignored)", () => {
    const sets = RuleSets.matching([customer, carrier, other], { siText: "CONSIGNEE:\nAcme  Trading co., ltd.", carrier: "SAMPLE LINE" });
    expect(sets.map(entry => entry.name)).toEqual(["Sample Line", "Acme"]);
    expect(RuleSets.matching([carrier], { siText: "", carrier: null })).toEqual([]);
  });

  it("does not take a customer word inside a longer word", () => {
    expect(RuleSets.matching([set({ scope: "customer", keywords: ["ACME"] })], { siText: "ACMEX LTD", carrier: null })).toEqual([]);
  });

  it("ticks the defaults, then the carrier's changes, then the customer's, keeping rules the SI suggested", () => {
    const ticks = RuleSets.ticks([carrier, customer], ["si-heading-0", "ignore-case"]);
    expect(ticks.selected).toEqual(expect.arrayContaining(["ignore-thousands", "shipper-no-contact", "si-heading-0"]));
    expect(ticks.selected).not.toContain("ignore-case");
    expect(ticks.phrases).toEqual(["14 DAYS FREE TIME"]);
    expect(RuleSets.ticks([]).selected).toEqual(defaults);
  });

  it("saves only how the ticks differ from the defaults", () => {
    const saved = RuleSets.fromTicks([...defaults.filter(id => id !== "agent"), "ignore-thousands", "si-heading-0"], "A\n\n B ");
    expect(saved).toEqual({ on: ["ignore-thousands"], off: ["agent"], phrases: ["A", "B"] });
  });

  it("checks a request: scope, name, customer words, known rules", () => {
    expect(RuleSets.parse({ scope: "carrier", name: " Sample  Line ", keywords: ["X"], on: ["ignore-thousands"] }))
      .toEqual({ scope: "carrier", name: "Sample Line", keywords: [], on: ["ignore-thousands"], off: [], phrases: [] });
    expect(() => RuleSets.parse({ scope: "customer", name: "Acme", keywords: [] })).toThrow(/คำที่อยู่ใน SI/);
    expect(() => RuleSets.parse({ scope: "carrier", name: "X", on: ["no-such-rule"] })).toThrow(/ไม่รู้จักกฎ/);
    expect(() => RuleSets.parse({ scope: "x", name: "X" })).toThrow();
  });

  it("finds the saved set a new one replaces", () => {
    const saved: RuleSetModel = { ...carrier, id: 4, updatedBy: "1", updatedAt: "" };
    expect(RuleSets.same([saved], set({ name: "SAMPLE  LINE" }))?.id).toBe(4);
    expect(RuleSets.same([saved], set({ scope: "customer", name: "Sample Line" }))).toBeUndefined();
  });
});
