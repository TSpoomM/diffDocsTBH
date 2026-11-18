"use client";

import { Component } from "react";
import type { PdfSide, SiBlPdfViewerProps, SiBlPdfViewerState } from "@/core/models/compare/pdfViewer.model";
import { PdfFrame } from "@/components/compare/pdfFrame";
import { Button, Modal } from "@/components/ui";
import { SiBlHighlightService } from "@/core/services/compare/siBlHighlight.service";

export class SiBlPdfViewer extends Component<SiBlPdfViewerProps, SiBlPdfViewerState> {
  private readonly highlights = new SiBlHighlightService();

  state: SiBlPdfViewerState = {
    activeCheckId: null, activeSource: null, isSectionReviewOpen: false,
  };

  private selectHighlight = (checkId: string, source: PdfSide) => {
    const selected = this.state.activeCheckId === checkId && this.state.activeSource === source;
    this.setState({ activeCheckId: selected ? null : checkId, activeSource: selected ? null : source });
  };

  render() {
    const { siFile, blFile, checks, siSections, requestedSiHeadings, unmatchedSiHeadings } = this.props;
    const siHighlights = this.highlights.forSide(checks, "SI");
    const blHighlights = this.highlights.forSide(checks, "BL");
    const sections = siSections ?? [];
    const sectionGroups = this.highlights.sectionGroups(siHighlights, sections);
    const groupsById = new Map(sectionGroups.map(group => [group.id, group]));
    const assignedIds = new Set(sectionGroups.flatMap(group => group.checkIds));
    const locatedIds = new Set(siHighlights.map(highlight => highlight.checkId));
    const ungrouped = checks.filter(check => locatedIds.has(check.id) && !assignedIds.has(check.id));
    const unlocated = checks.filter(check => !locatedIds.has(check.id));
    return <section aria-label="เอกสาร SI และ BL">
      {(sections.length > 0 || requestedSiHeadings?.length) ? <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-separator bg-surface px-4 py-3">
        <p className="text-sm text-muted">พบหัวข้อ SI {sections.length} หัวข้อ · จัดผลตรวจเข้าหัวข้อ {assignedIds.size} รายการ
          {unmatchedSiHeadings?.length ? <span className="ml-2 font-semibold text-amber-700">· ไม่พบ {unmatchedSiHeadings.length} หัวข้อที่ระบุ</span> : null}
        </p>
        <Button type="button" variant="outline" onPress={() => this.setState({ isSectionReviewOpen: true })}>
          ตรวจการจับหัวข้อ SI
        </Button>
      </div> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <PdfFrame file={siFile} title="SI" highlights={siHighlights} sections={siSections}
          activeCheckId={this.state.activeCheckId} activeSource={this.state.activeSource}
          onHighlightSelect={this.selectHighlight} />
        <PdfFrame file={blFile} title="BL" highlights={blHighlights} editable
          activeCheckId={this.state.activeCheckId} activeSource={this.state.activeSource}
          onHighlightSelect={this.selectHighlight} />
      </div>
      <p className="mt-2 text-center text-xs text-green-800">สีเขียว: ข้อความที่ตรวจพบว่าตรงกัน แสดงตำแหน่งทั้ง SI และ BL</p>
      <p className="mt-2 text-center text-xs text-muted">สีแดง: ไม่ตรงกัน ชี้คำที่ต่างกันทั้งสองฝั่ง · สีเหลือง: ไม่พบใน BL จึงชี้ต้นทางบน SI · สีฟ้า: ตรวจด้วยคน</p>
      {siSections?.length ? <p className="mt-2 text-center text-xs text-muted">กรอบใหญ่ใน SI คือหัวข้อของเอกสาร สีกรอบแสดงผลที่ต้องตรวจมากที่สุดในหัวข้อนั้น</p> : null}
      <p className="mt-2 text-center text-xs text-muted">คลิกกรอบข้อความเพื่อเลือกและแสดงตำแหน่งที่เกี่ยวข้องในเอกสารอีกฝั่ง คลิกซ้ำเพื่อยกเลิก</p>
      <Modal isOpen={this.state.isSectionReviewOpen}
        onOpenChange={(isOpen) => this.setState({ isSectionReviewOpen: isOpen })}
        title="ตรวจการจับหัวข้อ SI" size="lg"
        footer={<Button type="button" onPress={() => this.setState({ isSectionReviewOpen: false })}>ปิด</Button>}>
        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1 text-sm">
          <p className="text-muted">เทียบข้อความที่อ่านได้จาก SI กับรายการที่ระบบนำไปตรวจ หากข้อความอยู่ผิดหัวข้อหรือหายไป แสดงว่าการจับหัวข้อยังไม่ถูกต้อง</p>
          {unmatchedSiHeadings?.length ? <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
            <h3 className="font-semibold">หัวข้อที่ระบุแต่หาไม่พบใน SI</h3>
            <p className="mt-1 text-xs">{unmatchedSiHeadings.join(" · ")}</p>
          </div> : null}
          {sections.map(section => {
            const group = groupsById.get(section.id);
            const sectionChecks = checks.filter(check => group?.checkIds.includes(check.id));
            return <article key={section.id} className="rounded-xl border border-separator bg-surface p-4">
              <h3 className="font-semibold text-foreground">{section.label} <span className="font-normal text-muted">· SI หน้า {section.page}</span></h3>
              {section.expectedLabel && section.expectedLabel.toUpperCase() !== section.label.toUpperCase() ?
                <p className="mt-1 text-xs text-muted">จับคู่กับหัวข้อที่ระบุ: {section.expectedLabel}</p> : null}
              <p className="mt-3 text-xs font-semibold text-muted">ข้อความทั้งหมดใต้หัวข้อที่อ่านได้</p>
              {section.contentLines.length ?
                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-3 font-sans text-xs leading-5">{section.contentLines.join("\n")}</pre> :
                <p className="mt-1 text-xs text-amber-700">ไม่พบข้อความใต้หัวข้อนี้</p>}
              <p className="mt-3 text-xs font-semibold text-muted">รายการที่ระบบนำไปเปรียบเทียบ ({sectionChecks.length})</p>
              {sectionChecks.length ? <ul className="mt-1 space-y-1">
                {sectionChecks.map(check => <li key={check.id} className="break-words text-xs">
                  <span className="font-medium">{check.label}:</span> {check.expected}
                </li>)}
              </ul> : <p className="mt-1 text-xs text-muted">ยังไม่มีรายการตรวจในหัวข้อนี้</p>}
            </article>;
          })}
          {ungrouped.length > 0 && <div className="rounded-xl border border-separator p-4">
            <h3 className="font-semibold">รายการตรวจที่อยู่นอกกรอบหัวข้อ ({ungrouped.length})</h3>
            <ul className="mt-2 space-y-1 text-xs">{ungrouped.map(check =>
              <li key={check.id} className="break-words"><span className="font-medium">{check.label}:</span> {check.expected}</li>)}</ul>
          </div>}
          {unlocated.length > 0 && <p className="text-xs text-muted">อีก {unlocated.length} รายการไม่มีตำแหน่งไฮไลต์บน SI จึงยืนยันหัวข้อจากตำแหน่งไม่ได้</p>}
        </div>
      </Modal>
    </section>;
  }
}
