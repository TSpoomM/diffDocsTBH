import type { CheckMethod, CustomerProfileInput, HeadingRule } from "@/core/models/compare/customerProfile.model";
import { CustomerProfileRules } from "./customerProfile.rules";
import { checkMethods, HEADING_RULE_METHODS, SI_BL_CHECK_OPTIONS } from "./siBlFields";

/** What a customer's check list holds, without its id. */
export type ProfileContent = Omit<CustomerProfileInput, "id">;

/** Describes a customer's check list, or what changed in it, in the words used on the customers page. */
export class CustomerProfileChanges {
  private static title(checkId: string): string {
    return SI_BL_CHECK_OPTIONS.find(option => option.id === checkId)?.label ?? checkId;
  }

  private static methodLabel(checkId: string, method: CheckMethod): string {
    return checkMethods(checkId).find(option => option.method === method)?.label ?? method;
  }

  private static headingLabel(method: HeadingRule["method"]): string {
    return HEADING_RULE_METHODS.find(option => option.method === method)?.label ?? method;
  }

  private static quoted(items: string[]): string {
    return items.map(item => `"${item}"`).join(", ");
  }

  private static list(changes: string[], what: string, before: string[], after: string[]) {
    const added = after.filter(item => !before.includes(item));
    const removed = before.filter(item => !after.includes(item));
    if (added.length) changes.push(`เพิ่ม${what}: ${this.quoted(added)}`);
    if (removed.length) changes.push(`ลบ${what}: ${this.quoted(removed)}`);
  }

  private static forbidden(profile: ProfileContent): string[] {
    return profile.forbiddenPhrases.map(rule => CustomerProfileRules.forbiddenToText([rule]));
  }

  /** Checks this customer has a way of its own for, and SI headings it adds: every other check runs the usual way. */
  static specialCount(profile: Pick<ProfileContent, "methods" | "headingRules">): number {
    return Object.values(profile.methods).filter(method => method !== "auto").length + profile.headingRules.length;
  }

  /** A new or deleted check list, in one line. */
  static summary(profile: ProfileContent): string[] {
    const checklist = profile.checklist?.length ? ` · ให้คนเช็ก ${profile.checklist.length} ข้อ` : "";
    return [`วิธีตรวจพิเศษ ${CustomerProfileChanges.specialCount(profile)} หัวข้อ · ต้องมี ${profile.requiredPhrases.length} ข้อความ · ` +
      `ห้ามมี ${profile.forbiddenPhrases.length} ข้อความ${checklist}`];
  }

  /** Every difference between two versions, one line each; empty when nothing changed. Order of items doesn't count. */
  static diff(before: ProfileContent, after: ProfileContent): string[] {
    const changes: string[] = [];
    if (before.name !== after.name) changes.push(`เปลี่ยนชื่อลูกค้า: ${before.name} → ${after.name}`);
    this.list(changes, "ชื่อที่ใช้จำลูกค้า", before.keywords, after.keywords);

    // Every check always runs, so only the way each one is checked can change (the stored check list cannot).
    for (const id of [...new Set([...Object.keys(before.methods), ...Object.keys(after.methods)])]) {
      const from = before.methods[id] ?? "auto";
      const to = after.methods[id] ?? "auto";
      if (from !== to) changes.push(`เปลี่ยนวิธีตรวจ ${this.title(id)}: ${this.methodLabel(id, from)} → ${this.methodLabel(id, to)}`);
    }

    const rule = (profile: ProfileContent, title: string) => profile.headingRules.find(candidate => candidate.title === title);
    const addedRules = after.headingRules.filter(candidate => !rule(before, candidate.title));
    const removedRules = before.headingRules.filter(candidate => !rule(after, candidate.title));
    if (addedRules.length) changes.push(`เพิ่มหัวข้อจาก SI: ${addedRules.map(item => `${item.title} (${this.headingLabel(item.method)})`).join(", ")}`);
    if (removedRules.length) changes.push(`เลิกตรวจหัวข้อจาก SI: ${removedRules.map(item => item.title).join(", ")}`);
    for (const item of after.headingRules) {
      const previous = rule(before, item.title);
      if (previous && previous.method !== item.method) {
        changes.push(`เปลี่ยนวิธีตรวจ ${item.title}: ${this.headingLabel(previous.method)} → ${this.headingLabel(item.method)}`);
      }
    }

    this.list(changes, "ข้อความที่ BL ต้องมี", before.requiredPhrases, after.requiredPhrases);
    this.list(changes, "ข้อความที่ BL ห้ามมี", this.forbidden(before), this.forbidden(after));
    this.list(changes, "ข้อที่ต้องให้คนเช็ก", CustomerProfileRules.checklistToText(before.checklist ?? []).split("\n").filter(Boolean),
      CustomerProfileRules.checklistToText(after.checklist ?? []).split("\n").filter(Boolean));
    return changes;
  }
}
