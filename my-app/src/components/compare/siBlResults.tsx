"use client";

import type { DetectedHeading, SiBlResult, SiBlStatus } from "@/core/models/compare/siBl.model";
import { SI_BL_CHECK_OPTIONS } from "@/core/services/compare/siBlFields";
import { Component } from "react";
import { Button } from "@/components/ui";
import { SiBlSummaryService } from "@/core/services/compare/siBlSummary.service";

const labels: Record<SiBlStatus, string> = {
  matched: "ตรงกัน", conflict: "ไม่ตรงกัน", missing: "ไม่พบใน BL", review: "ต้องตรวจด้วยคน",
};
const tones: Record<SiBlStatus, string> = {
  matched: "bg-green-100 text-green-900", conflict: "bg-red-100 text-red-900",
  missing: "bg-amber-100 text-amber-900", review: "bg-blue-100 text-blue-900",
};

export class SiBlResults extends Component<{ result: SiBlResult; onDownload: () => void }> {
  private readonly summary = new SiBlSummaryService();

  render() {
    const { result, onDownload } = this.props;
    const counts = this.summary.count(result);
    return <section className="flex flex-col gap-4" aria-label="ผลการตรวจ SI เทียบ BL">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">ผลตรวจ {result.checks.length} หัวข้อ · ตรงกัน {counts.matched} · ขัดแย้ง {counts.conflict} · ไม่พบ {counts.missing} · ตรวจด้วยคน {counts.review}</h2>
      <Button variant="secondary" onPress={onDownload}>ดาวน์โหลดรายงาน (.md)</Button>
    </div>
    <p className="text-sm text-muted">ระบบแยกหัวข้อกับเนื้อหาของทั้งสองเอกสาร แล้วเทียบค่าใน SI กับช่องเดียวกันใน BL (ยึด BL เป็นหลัก) ผลอัตโนมัติอาจคลาดเคลื่อนจาก OCR ควรตรวจหัวข้อที่ไม่ตรงกัน ไม่พบ และต้องตรวจด้วยคนก่อนใช้งาน</p>
    {result.checks.length === 0 && <p>ไม่พบหัวข้อ SI ที่ระบบรู้จัก โปรดตรวจไฟล์หรือรูปแบบเอกสาร</p>}
    <ul className="flex flex-col gap-3">
      {result.checks.map(check => <li key={check.id} className="rounded-lg border border-separator bg-surface p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-semibold">{check.label}</h3>
          <span className={`rounded px-2 py-0.5 text-xs font-semibold ${tones[check.status]}`}>{labels[check.status]}</span>
        </div>
        <p className="mt-2 break-words text-sm"><span className="text-muted">SI หน้า {check.siPage}:</span> {check.expected}</p>
        <p className="mt-1 break-words text-sm"><span className="text-muted">BL{check.blPage ? ` หน้า ${check.blPage}` : ""}:</span> {check.actual || (check.status === "matched" ? "พบข้อความตรงกัน" : "ไม่พบค่าที่ตรงกัน")}</p>
        {check.diff?.some(part => part.kind !== "same") && <div className="mt-2 rounded-md bg-background p-2 text-sm">
          <p className="mb-1 text-xs text-muted">เทียบรายคำ: <del className="text-red-700">ขีดฆ่าสีแดง</del> = มีใน SI แต่ไม่มีใน BL · <ins className="text-green-800">ขีดเส้นใต้สีเขียว</ins> = มีใน BL แต่ไม่มีใน SI</p>
          <p className="break-words">{check.diff.map((part, index) => <span key={index}>
            {index > 0 && " "}
            {part.kind === "missing" ? <del className="rounded bg-red-100 px-0.5 text-red-800">{part.text}</del> :
              part.kind === "extra" ? <ins className="rounded bg-green-100 px-0.5 text-green-900">{part.text}</ins> : part.text}
          </span>)}</p>
        </div>}
        {check.note && <p className="mt-2 text-xs text-muted">{check.note}</p>}
      </li>)}
    </ul>
    {result.headings && <details className="rounded-lg border border-separator bg-surface p-4">
      <summary className="cursor-pointer font-semibold">หัวข้อที่ระบบจับได้ (สำหรับตรวจสอบ/debug)</summary>
      <p className="mt-2 text-sm text-muted">ทุกหัวข้อที่ระบบแยกได้จากแต่ละเอกสาร พร้อมข้อความที่อ่านได้ใต้หัวข้อนั้น ถ้าหัวข้อไหนไม่ใช่หัวข้อจริง หรือข้อความใต้หัวข้อไม่ครบ แปลว่าระบบอ่านผิดตรงนั้น</p>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <HeadingList title={`${result.referenceKind ?? "SI"} (เอกสารอ้างอิง)`} headings={result.headings.reference} />
        <HeadingList title="BL ที่ตรวจ" headings={result.headings.bl} />
      </div>
    </details>}
    </section>;
  }
}

const fieldLabels = new Map(SI_BL_CHECK_OPTIONS.map(option => [option.id, option.label]));

function HeadingList({ title, headings }: { title: string; headings: DetectedHeading[] }) {
  return <div className="min-w-0">
    <h3 className="mb-2 text-sm font-semibold">{title} · {headings.length} หัวข้อ</h3>
    {headings.length === 0 ? <p className="text-sm text-muted">ไม่พบหัวข้อ</p> :
      <ol className="flex flex-col divide-y divide-separator text-sm">
        {headings.map((heading, index) => <li key={index} className="py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">หน้า {heading.page}</span>
            <span className="font-medium break-words">{heading.title}</span>
            <span className={`rounded px-1.5 py-0.5 text-xs ${heading.fieldId ? "bg-green-100 text-green-900" : "bg-background text-muted"}`}>
              {heading.fieldId ? `→ ${fieldLabels.get(heading.fieldId) ?? heading.fieldId}` : "ไม่ได้ใช้เทียบ"}
            </span>
          </div>
          <p className="mt-1 break-words text-xs text-muted">{heading.value || "(ไม่มีข้อความใต้หัวข้อ)"}</p>
        </li>)}
      </ol>}
  </div>;
}
