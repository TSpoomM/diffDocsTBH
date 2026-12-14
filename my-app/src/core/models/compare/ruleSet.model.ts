/**
 * Rules set once for a carrier or a customer (by an admin), ticked by the system on every comparison
 * that matches, so the person checking a BL does not tick them. `on` are general rules (DocumentRules
 * presets) to tick, `off` are rules ticked by default to untick; `phrases` is wording the BL must carry.
 */
export type RuleSetScope = "carrier" | "customer";

export type RuleSetInput = {
  scope: RuleSetScope;
  /** The carrier's name as the reader names its form (MAERSK, ONE …), or the customer's name. */
  name: string;
  /** A customer's: words its SI carries (consignee / notify name); any one of them picks the set. Empty for a carrier. */
  keywords: string[];
  on: string[];
  off: string[];
  phrases: string[];
};

export type RuleSetModel = RuleSetInput & { id: number; updatedBy: string; updatedAt: string };

/** A set that was applied to the comparison on screen, for the line that says so. */
export type AppliedRuleSet = Pick<RuleSetModel, "id" | "scope" | "name">;
