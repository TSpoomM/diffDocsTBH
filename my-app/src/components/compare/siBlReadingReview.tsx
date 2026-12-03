"use client";

import { Component } from "react";
import type { DetectedHeading, SiBlResult } from "@/core/models/compare/siBl.model";
import { Button, Modal } from "@/components/ui";
import { SI_BL_CHECK_OPTIONS } from "@/core/services/compare/siBlFields";

const fieldLabels = new Map(SI_BL_CHECK_OPTIONS.map(option => [option.id, option.label]));

type SiBlReadingReviewProps = { result: SiBlResult; isOpen: boolean; onOpenChange: (isOpen: boolean) => void };

/**
 * What the system read from each document: every heading and the text under it, and which BL box
 * it was compared with. When a result looks wrong, this shows whether the reading was the cause.
 */
export class SiBlReadingReview extends Component<SiBlReadingReviewProps> {
  private static renderHeadings(title: string, headings: DetectedHeading[]) {
    return <section className="min-w-0">
      <h3 className="mb-2 text-sm font-semibold">{title} · {headings.length} หัวข้อ</h3>
      {headings.length === 0 ? <p className="text-sm text-muted">ไม่พบหัวข้อ</p> :
        <ol className="divide-y divide-separator text-sm">
          {headings.map((heading, index) => <li key={index} className="py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium break-words">{heading.title}</span>
              <span className={`rounded px-1.5 py-0.5 text-xs ${heading.fieldId ? "bg-green-100 text-green-900" : "bg-surface-secondary text-muted"}`}>
                {heading.fieldId ? `เทียบกับ ${fieldLabels.get(heading.fieldId) ?? heading.fieldId}` : "ไม่ได้ใช้เทียบ"}
              </span>
              <span className="ml-auto text-xs text-muted">หน้า {heading.page}</span>
            </div>
            <p className="mt-1 break-words text-xs text-muted">{heading.value || "(ไม่มีข้อความใต้หัวข้อ)"}</p>
          </li>)}
        </ol>}
    </section>;
  }

  render() {
    const { result, isOpen, onOpenChange } = this.props;
    const ref = result.referenceKind === "BL" ? "BL ต้นฉบับ" : "SI";
    return <Modal isOpen={isOpen} onOpenChange={onOpenChange} title="ระบบอ่านหัวข้ออะไรได้บ้าง" size="lg" scroll="inside"
      footer={<Button type="button" variant="primary" onPress={() => onOpenChange(false)}>ปิด</Button>}>
      <div className="grid gap-4">
        <p className="text-sm text-muted">ทุกหัวข้อที่ระบบแยกได้จากแต่ละเอกสาร และข้อความที่อ่านได้ใต้หัวข้อนั้น
          ถ้าผลตรวจข้อไหนดูแปลก ให้ดูที่นี่ก่อนว่าระบบอ่านหัวข้อหรือข้อความผิดหรือไม่</p>
        {result.unmatchedSiHeadings?.length ? <p className="text-sm font-semibold text-amber-700">
          หัวข้อที่ระบุไว้แต่หาไม่พบใน {ref}: {result.unmatchedSiHeadings.join(" · ")}
        </p> : null}
        {result.headings ? <div className="grid gap-6 lg:grid-cols-2">
          {SiBlReadingReview.renderHeadings(ref, result.headings.reference)}
          {SiBlReadingReview.renderHeadings("BL ที่ตรวจ", result.headings.bl)}
        </div> : <p className="text-sm text-muted">ไม่มีข้อมูลหัวข้อของการตรวจครั้งนี้</p>}
        {result.siSections?.length ? <section>
          <h3 className="mb-2 text-sm font-semibold">หัวข้อที่ขอให้ค้นหาใน {ref}</h3>
          <ul className="grid gap-2">
            {result.siSections.map(section => <li key={section.id} className="rounded-lg border border-separator p-3 text-sm">
              <p className="font-medium">{section.label} <span className="font-normal text-muted">· หน้า {section.page}</span></p>
              <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted">{section.contentLines.join("\n") || "(ไม่พบข้อความใต้หัวข้อนี้)"}</p>
            </li>)}
          </ul>
        </section> : null}
      </div>
    </Modal>;
  }
}
