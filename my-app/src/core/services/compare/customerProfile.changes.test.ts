import { describe, expect, it } from "vitest";
import { CustomerProfileChanges, type ProfileContent } from "./customerProfile.changes";

const base: ProfileContent = {
  name: "YY - HAOHUA (VIETNAM)",
  keywords: ["HAOHUA (VIETNAM)"],
  checks: ["shipper", "gross", "freight"],
  requiredPhrases: ["PRODUCT OF THAILAND"],
  checklist: [],
  forbiddenPhrases: [{ field: "shipper", phrase: "TEL" }],
  methods: { gross: "numberExact" },
  headingRules: [{ title: "BRANCH REF", method: "present" }],
};

describe("CustomerProfileChanges", () => {
  it("finds nothing when only the order of items differs, or only the stored check list (every check always runs)", () => {
    expect(CustomerProfileChanges.diff(base, { ...base, checks: ["freight", "gross", "shipper"] })).toEqual([]);
    expect(CustomerProfileChanges.diff(base, { ...base, checks: ["shipper", "gross", "freight", "containerTotals"] })).toEqual([]);
  });

  it("summarises a whole list in one line", () => {
    expect(CustomerProfileChanges.summary(base)).toEqual(["วิธีตรวจพิเศษ 2 หัวข้อ · ต้องมี 1 ข้อความ · ห้ามมี 1 ข้อความ"]);
  });

  it("describes each kind of change in the words used on the page", () => {
    const changes = CustomerProfileChanges.diff(base, {
      ...base,
      name: "YY",
      keywords: ["HAOHUA (VIETNAM)", "HAOHUA"],
      checks: ["shipper", "gross", "consignee"],
      methods: { gross: "auto" as never, consignee: "exact" },
      headingRules: [{ title: "BRANCH REF", method: "manual" }, { title: "REMARKS", method: "present" }],
      requiredPhrases: ["STANDARD THAI RUBBER"],
      forbiddenPhrases: [{ field: "shipper", phrase: "TEL" }, { field: null, phrase: "RAIL (SHPR VGM)" }],
    });
    expect(changes[0]).toBe("เปลี่ยนชื่อลูกค้า: YY - HAOHUA (VIETNAM) → YY");
    expect(changes).toEqual(expect.arrayContaining([
      'เพิ่มชื่อที่ใช้จำลูกค้า: "HAOHUA"',
      expect.stringMatching(/^เปลี่ยนวิธีตรวจ .+: .+ → ต้องพิมพ์เหมือนกันทุกตัว$/),
      expect.stringMatching(/^เปลี่ยนวิธีตรวจ .+: ตัวเลขต้องพิมพ์เหมือนกัน → ตัวเลขเท่ากัน$/),
      "เปลี่ยนวิธีตรวจ BRANCH REF: ค่านี้ต้องมีอยู่ใน BL → ให้คนดูเอง",
      "เพิ่มหัวข้อจาก SI: REMARKS (ค่านี้ต้องมีอยู่ใน BL)",
      'เพิ่มข้อความที่ BL ต้องมี: "STANDARD THAI RUBBER"',
      'ลบข้อความที่ BL ต้องมี: "PRODUCT OF THAILAND"',
      'เพิ่มข้อความที่ BL ห้ามมี: "RAIL (SHPR VGM)"',
    ]));
    expect(changes).toHaveLength(9);
  });
});
