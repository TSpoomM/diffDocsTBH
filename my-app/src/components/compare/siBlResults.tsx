"use client";

import type { SiBlResult, SiBlStatus } from "@/core/models/compare/siBl.model";
import { Component } from "react";
import { Button } from "@/components/ui";
import { SiBlSummaryService } from "@/core/services/compare/siBlSummary.service";

const labels: Record<SiBlStatus, string> = {
  matched: "ตรงกัน", conflict: "ขัดแย้ง", missing: "ไม่พบใน BL", review: "ต้องตรวจด้วยคน",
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
    <p className="text-sm text-muted">ระบบตรวจหัวข้อ SI ที่รู้จักในรูปแบบนี้ ผลอัตโนมัติอาจคลาดเคลื่อนจากข้อความใน PDF หรือ OCR ควรตรวจหัวข้อที่ขัดแย้ง ไม่พบ และต้องตรวจด้วยคนก่อนใช้งาน</p>
    {result.checks.length === 0 && <p>ไม่พบหัวข้อ SI ที่ระบบรู้จัก โปรดตรวจไฟล์หรือรูปแบบเอกสาร</p>}
    <ul className="flex flex-col gap-3">
      {result.checks.map(check => <li key={check.id} className="rounded-lg border border-separator bg-surface p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-semibold">{check.label}</h3>
          <span className={`rounded px-2 py-0.5 text-xs font-semibold ${tones[check.status]}`}>{labels[check.status]}</span>
        </div>
        <p className="mt-2 break-words text-sm"><span className="text-muted">SI หน้า {check.siPage}:</span> {check.expected}</p>
        <p className="mt-1 break-words text-sm"><span className="text-muted">BL{check.blPage ? ` หน้า ${check.blPage}` : ""}:</span> {check.actual || (check.status === "matched" ? "พบข้อความตรงกัน" : "ไม่พบค่าที่ตรงกัน")}</p>
        {check.note && <p className="mt-2 text-xs text-muted">{check.note}</p>}
      </li>)}
    </ul>
    </section>;
  }
}
