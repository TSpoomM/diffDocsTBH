"use client";

import { Component } from "react";
import type { PdfSide, SiBlPdfViewerProps, SiBlPdfViewerState } from "@/core/models/compare/pdfViewer.model";
import { PdfFrame } from "@/components/compare/pdfFrame";
import { SiBlHighlightService } from "@/core/services/compare/siBlHighlight.service";

export class SiBlPdfViewer extends Component<SiBlPdfViewerProps, SiBlPdfViewerState> {
  private readonly highlights = new SiBlHighlightService();

  state: SiBlPdfViewerState = {
    activeCheckId: null, activeSource: null,
  };

  private hoverHighlight = (activeCheckId: string | null, activeSource: PdfSide | null) => {
    if (this.state.activeCheckId === activeCheckId && this.state.activeSource === activeSource) return;
    this.setState({ activeCheckId, activeSource });
  };

  render() {
    const { siFile, blFile, checks } = this.props;
    const siHighlights = this.highlights.forSide(checks, "SI");
    const blHighlights = this.highlights.forSide(checks, "BL");
    return <section aria-label="เอกสาร SI และ BL">
      <div className="grid gap-4 lg:grid-cols-2">
        <PdfFrame file={siFile} title="SI" highlights={siHighlights}
          activeCheckId={this.state.activeCheckId} activeSource={this.state.activeSource}
          onHighlightHover={this.hoverHighlight} />
        <PdfFrame file={blFile} title="BL" highlights={blHighlights} editable
          activeCheckId={this.state.activeCheckId} activeSource={this.state.activeSource}
          onHighlightHover={this.hoverHighlight} />
      </div>
      <p className="mt-2 text-center text-xs text-green-800">สีเขียว: ข้อความที่ตรวจพบว่าตรงกัน แสดงตำแหน่งทั้ง SI และ BL</p>
      <p className="mt-2 text-center text-xs text-muted">สีแดง: ขัดแย้งใน BL · สีเหลือง: ไม่พบใน BL จึงชี้ต้นทางบน SI · สีฟ้า: ตรวจด้วยคนทั้งสองฝั่ง</p>
    </section>;
  }
}
