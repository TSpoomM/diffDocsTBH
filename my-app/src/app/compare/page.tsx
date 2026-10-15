"use client";

import type { SiBlResult } from "@/core/models/compare/siBl.model";
import { Component } from "react";
import { ArrowLeftRight } from "lucide-react";

import { FilePicker } from "@/components/compare/filePicker";
import { SiBlPdfViewer } from "@/components/compare/siBlPdfViewer";
import { SiBlResults } from "@/components/compare/siBlResults";
import { Alert, Button } from "@/components/ui";
import { CompareService } from "@/core/services/compare/compare.service";
import { sessionApiService } from "@/core/services/client/session-api.service";
import { downloadTextFile } from "@/lib/download";

type ComparePageState = {
  mainFile: File | null;
  otherFile: File | null;
  isBusy: boolean;
  status: string;
  error: string;
  siBlResult: SiBlResult | null;
  /** File names the current results were produced from (used in the report). */
  comparedNames: { main: string; other: string };
};

class ComparePage extends Component<object, ComparePageState> {
  private readonly service = new CompareService();
  private sessionTimer: ReturnType<typeof setInterval> | null = null;

  state: ComparePageState = {
    mainFile: null,
    otherFile: null,
    isBusy: false,
    status: "",
    error: "",
    siBlResult: null,
    comparedNames: { main: "", other: "" },
  };

  componentWillUnmount() {
    if (this.sessionTimer) clearInterval(this.sessionTimer);
    void this.service.cancel();
  }

  private setMainFile = (mainFile: File | null) => {
    this.setState({ mainFile, siBlResult: null, comparedNames: { main: "", other: "" }, error: "", status: "" });
  };

  private setOtherFile = (otherFile: File | null) => {
    this.setState({ otherFile, siBlResult: null, comparedNames: { main: "", other: "" }, error: "", status: "" });
  };

  private swapFiles = () => {
    this.setState(({ mainFile, otherFile }) => ({
      mainFile: otherFile, otherFile: mainFile, siBlResult: null,
      comparedNames: { main: "", other: "" }, error: "", status: "",
    }));
  };

  private run = async () => {
    const { mainFile, otherFile, isBusy } = this.state;
    if (!mainFile || !otherFile || isBusy) return;

    this.setState({
      isBusy: true,
      error: "",
      siBlResult: null,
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

    const lines = ["# SI → BL comparison", "", `- SI: ${comparedNames.main}`, `- BL: ${comparedNames.other}`, ""];
    for (const check of siBlResult.checks) {
      lines.push(`- **${check.label} — ${check.status}**: SI "${check.expected}" (p. ${check.siPage})` +
        (check.actual ? `; BL "${check.actual}"` : "") +
        (check.blPage ? ` (p. ${check.blPage})` : "") +
        (check.note ? `; ${check.note}` : ""));
    }
    downloadTextFile("comparison-report.md", lines.join("\n"), "text/markdown");
  };

  render() {
    const { mainFile, otherFile, isBusy, status, error, siBlResult } = this.state;

    return <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-8 px-4 pb-12 pt-7 sm:px-6 lg:pt-10">
      <section className="mx-auto w-full max-w-6xl" aria-labelledby="compare-title">
        <div className="mb-8 text-center">
          <h1 id="compare-title" className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            เปรียบเทียบเอกสาร SI กับ BL
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-muted sm:text-base">
            อัปโหลด PDF ทั้งสองไฟล์เพื่อตรวจเนื้อหาตามหัวข้อ โดยใช้ SI เป็นเอกสารหลัก
          </p>
        </div>

        <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_3.25rem_minmax(0,1fr)] md:gap-4">
          <FilePicker disabled={isBusy} file={mainFile} label="SI · ไฟล์ต้นฉบับ" onChange={this.setMainFile} />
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
      {siBlResult && <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-2" aria-label="สรุปผลการตรวจ">
        <span className="rounded-full bg-green-100 px-3 py-1.5 text-xs font-semibold text-green-800">
          ตรงกัน {siBlResult.checks.filter(check => check.status === "matched").length} รายการ
        </span>
        <span className="rounded-full bg-red-100 px-3 py-1.5 text-xs font-semibold text-red-800">
          ขัดแย้ง {siBlResult.checks.filter(check => check.status === "conflict").length} รายการ
        </span>
        <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800">
          ไม่พบ {siBlResult.checks.filter(check => check.status === "missing").length} รายการ
        </span>
        <span className="rounded-full bg-sky-100 px-3 py-1.5 text-xs font-semibold text-sky-800">
          ตรวจด้วยคน {siBlResult.checks.filter(check => check.status === "review").length} รายการ
        </span>
      </div>}
      {siBlResult && mainFile && otherFile && <SiBlPdfViewer siFile={mainFile} blFile={otherFile} checks={siBlResult.checks} />}
      {siBlResult && <SiBlResults result={siBlResult} onDownload={this.downloadReport} />}
    </main>;
  }
}

export default ComparePage;
