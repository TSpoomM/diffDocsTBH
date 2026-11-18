"use client";

import type { ComparePageState, CustomerSelection } from "@/core/models/compare/comparePage.model";
import { Component } from "react";
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";

import { FilePicker } from "@/components/compare/filePicker";
import { SiBlPdfViewer } from "@/components/compare/siBlPdfViewer";
import { SiBlResults } from "@/components/compare/siBlResults";
import { Alert, Button, Modal, Select } from "@/components/ui";
import { customerProfileApiService } from "@/core/services/client/customerProfile-api.service";
import { CompareService } from "@/core/services/compare/compare.service";
import { SiBlReportService } from "@/core/services/compare/siBlReport.service";
import { SiBlSummaryService } from "@/core/services/compare/siBlSummary.service";
import { sessionApiService } from "@/core/services/client/session-api.service";
import { downloadTextFile } from "@/lib/download";

class ComparePage extends Component<object, ComparePageState> {
  private readonly service = new CompareService();
  private readonly reportService = new SiBlReportService();
  private readonly summaryService = new SiBlSummaryService();
  private sessionTimer: ReturnType<typeof setInterval> | null = null;

  state: ComparePageState = {
    profiles: [],
    customerSelection: "auto",
    mainFile: null,
    otherFile: null,
    expectedHeadingsText: "",
    isBusy: false,
    status: "",
    error: "",
    siBlResult: null,
    isResultsOpen: false,
    comparedNames: { main: "", other: "" },
  };

  componentDidMount() {
    // Without the lists (e.g. table not migrated yet) comparisons still run every check.
    customerProfileApiService.list().then(profiles => this.setState({ profiles })).catch(() => undefined);
  }

  componentWillUnmount() {
    if (this.sessionTimer) clearInterval(this.sessionTimer);
    void this.service.cancel();
  }

  private setMainFile = (mainFile: File | null) => {
    this.setState({ mainFile, siBlResult: null, isResultsOpen: false, comparedNames: { main: "", other: "" }, error: "", status: "" });
  };

  private setOtherFile = (otherFile: File | null) => {
    this.setState({ otherFile, siBlResult: null, isResultsOpen: false, comparedNames: { main: "", other: "" }, error: "", status: "" });
  };

  private swapFiles = () => {
    this.setState(({ mainFile, otherFile }) => ({
      mainFile: otherFile, otherFile: mainFile, siBlResult: null, isResultsOpen: false,
      comparedNames: { main: "", other: "" }, error: "", status: "",
    }));
  };

  private run = async () => {
    const { mainFile, otherFile, isBusy, expectedHeadingsText, profiles, customerSelection } = this.state;
    if (!mainFile || !otherFile || isBusy) return;

    this.setState({
      isBusy: true,
      error: "",
      siBlResult: null,
      isResultsOpen: false,
      comparedNames: { main: mainFile.name, other: otherFile.name },
    });
    this.sessionTimer = setInterval(() => {
      void sessionApiService.getSession({ fresh: true }).catch(() => {
        // The server keeps the existing expiry when the renewal fails.
      });
    }, 5 * 60 * 1000);

    try {
      const siBlResult = await this.service.compareSiBl(
        mainFile, otherFile, (status) => this.setState({ status }),
        [...new Set(expectedHeadingsText.split(/\r?\n/).map(value => value.trim()).filter(Boolean))],
        { profiles, autoDetect: customerSelection === "auto",
          selected: profiles.find(profile => String(profile.id) === customerSelection) ?? null },
      );
      this.setState({ siBlResult });
    } catch (error) {
      this.setState({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      if (this.sessionTimer) clearInterval(this.sessionTimer);
      this.sessionTimer = null;
      this.setState({ isBusy: false, status: "" });
    }
  };

  private downloadReport = () => {
    const { siBlResult, comparedNames } = this.state;
    if (!siBlResult) return;
    downloadTextFile("comparison-report.md", this.reportService.toMarkdown(siBlResult, comparedNames), "text/markdown");
  };

  render() {
    const { mainFile, otherFile, expectedHeadingsText, isBusy, status, error, siBlResult, isResultsOpen,
      profiles, customerSelection } = this.state;
    const counts = siBlResult ? this.summaryService.count(siBlResult) : null;

    return <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-8 px-4 pb-12 pt-7 sm:px-6 lg:pt-10">
      <section className="mx-auto w-full max-w-6xl" aria-labelledby="compare-title">
        <div className="mb-8 text-center">
          <h1 id="compare-title" className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            เปรียบเทียบเอกสาร SI กับ BL
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-muted sm:text-base">
            อัปโหลด PDF ทั้งสองไฟล์เพื่อตรวจเนื้อหาตามหัวข้อ ไฟล์ซ้ายเป็นต้นฉบับ: SI หรือ BL ที่ยืนยันแล้ว (ระบบดูให้เองว่าเป็นเอกสารแบบไหน)
          </p>
        </div>

        <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_3.25rem_minmax(0,1fr)] md:gap-4">
          <FilePicker disabled={isBusy} file={mainFile} label="ต้นฉบับ · SI หรือ BL ที่ยืนยันแล้ว" onChange={this.setMainFile} />
          <div className="flex justify-center pb-1 md:pb-15">
            <Button type="button" variant="outline" isIconOnly
              aria-label="สลับไฟล์ SI และ BL"
              isDisabled={isBusy || (!mainFile && !otherFile)} onPress={this.swapFiles}
              className="size-11 min-w-0 rounded-full border border-separator bg-surface text-accent shadow-none hover:border-accent hover:bg-accent-soft">
              <ArrowLeftRight size={18} aria-hidden="true" />
            </Button>
          </div>
          <FilePicker disabled={isBusy} file={otherFile} label="BL · ไฟล์ที่ต้องการตรวจ" onChange={this.setOtherFile} />
        </div>

        <div className="mt-5 rounded-xl border border-separator bg-surface p-4">
          <Select label="ลูกค้า (รายการที่ต้องตรวจ)" isDisabled={isBusy} value={customerSelection}
            description={<>เลือกลูกค้าเพื่อตรวจเฉพาะหัวข้อของลูกค้านั้น จัดการรายการได้ที่ <Link href="/customers" className="text-accent underline">รายการตรวจตามลูกค้า</Link></>}
            options={[
              { id: "auto", label: "ตรวจหาลูกค้าจาก SI อัตโนมัติ" },
              { id: "all", label: "ไม่ระบุลูกค้า (ตรวจทุกหัวข้อ)" },
              ...profiles.map(profile => ({ id: String(profile.id), label: profile.name })),
            ]}
            onSelectionChange={key => {
              if (key) this.setState({ customerSelection: key as CustomerSelection, siBlResult: null, isResultsOpen: false });
            }} />
        </div>

        <div className="mt-5 rounded-xl border border-separator bg-surface p-4">
          <label htmlFor="si-expected-headings" className="block text-sm font-semibold text-foreground">หัวข้อ SI ที่ต้องการให้ระบบค้นหา</label>
          <p className="mt-1 text-xs text-muted">ใส่หนึ่งหัวข้อต่อบรรทัด ชื่อใกล้เคียงกันได้ เว้นว่างไว้ให้ระบบค้นหาอัตโนมัติ</p>
          <textarea id="si-expected-headings" value={expectedHeadingsText} rows={3} disabled={isBusy}
            onChange={event => this.setState({ expectedHeadingsText: event.target.value, siBlResult: null, isResultsOpen: false })}
            placeholder={"เช่น MARKS\nDESCRIPTION\nWEIGHT"}
            className="mt-3 w-full resize-y rounded-lg border border-separator bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-60" />
        </div>

        <div className="mt-6 flex flex-col items-center gap-3">
          <Button type="button" isDisabled={!mainFile || !otherFile || isBusy}
            variant="primary" onPress={this.run}
            className="min-w-44 rounded-xl px-8 font-semibold shadow-sm">
            {isBusy ? "กำลังเปรียบเทียบ…" : "เปรียบเทียบ"}
          </Button>
          {status && <span role="status" className="text-center text-sm text-muted">{status}</span>}
        </div>
      </section>

      {error && <Alert status="danger">ข้อผิดพลาด: {error}</Alert>}
      {siBlResult && <p className="mx-auto w-full max-w-6xl text-sm text-muted">
        <span className="font-semibold text-foreground">
          {siBlResult.referenceKind === "BL" ? "เทียบ BL ต้นฉบับกับ BL ที่ตรวจ" : "เทียบ SI กับ BL"}
        </span>{" · "}
        {siBlResult.profile ? <>ใช้รายการตรวจของ <span className="font-semibold text-foreground">{siBlResult.profile.name}</span>
          {siBlResult.profile.source === "detected" ? " (ระบบพบจากข้อความในเอกสาร)" : " (เลือกเอง)"}</> :
          customerSelection === "auto" && profiles.length ? "ไม่พบลูกค้าที่ตรงกับเอกสาร จึงตรวจทุกหัวข้อ" : "ตรวจทุกหัวข้อ"}
      </p>}
      {counts && <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-2" aria-label="สรุปผลการตรวจ">
        <span className="rounded-full bg-green-100 px-3 py-1.5 text-xs font-semibold text-green-800">
          ตรงกัน {counts.matched} รายการ
        </span>
        <span className="rounded-full bg-red-100 px-3 py-1.5 text-xs font-semibold text-red-800">
          ขัดแย้ง {counts.conflict} รายการ
        </span>
        <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800">
          ไม่พบ {counts.missing} รายการ
        </span>
        <span className="rounded-full bg-sky-100 px-3 py-1.5 text-xs font-semibold text-sky-800">
          ตรวจด้วยคน {counts.review} รายการ
        </span>
        <Button type="button" variant="secondary" onPress={() => this.setState({ isResultsOpen: true })}
          className="ml-auto rounded-xl">
          ดูรายละเอียดผลตรวจ
        </Button>
      </div>}
      {siBlResult && mainFile && otherFile && <SiBlPdfViewer siFile={mainFile} blFile={otherFile}
        checks={siBlResult.checks} siSections={siBlResult.siSections}
        requestedSiHeadings={siBlResult.requestedSiHeadings}
        unmatchedSiHeadings={siBlResult.unmatchedSiHeadings} />}
      {siBlResult && <Modal isOpen={isResultsOpen} onOpenChange={(isOpen) => this.setState({ isResultsOpen: isOpen })}
        title="รายละเอียดผลตรวจ" size="lg">
        <div className="max-h-[70vh] overflow-y-auto pr-1">
          <SiBlResults result={siBlResult} onDownload={this.downloadReport} />
        </div>
      </Modal>}
    </main>;
  }
}

export default ComparePage;
