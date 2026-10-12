"use client";

import type { PageResultModel } from "@/core/models/compare/pageResult.model";

import { Component } from "react";

import { FilePicker } from "@/components/compare/filePicker";
import { PageDifferences } from "@/components/compare/pageDifferences";
import { PdfMarkupEditor } from "@/components/compare/pdfMarkupEditor";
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
  results: PageResultModel[] | null;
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
    results: null,
    comparedNames: { main: "", other: "" },
  };

  componentWillUnmount() {
    if (this.sessionTimer) clearInterval(this.sessionTimer);
    void this.service.cancel();
  }

  private setMainFile = (mainFile: File | null) => {
    this.setState({ mainFile, results: null, comparedNames: { main: "", other: "" }, error: "", status: "" });
  };

  private setOtherFile = (otherFile: File | null) => {
    this.setState({ otherFile, results: null, comparedNames: { main: "", other: "" }, error: "", status: "" });
  };

  private run = async () => {
    const { mainFile, otherFile, isBusy } = this.state;

    if (!mainFile || !otherFile || isBusy) return;

    this.setState({
      isBusy: true,
      error: "",
      results: null,
      comparedNames: { main: mainFile.name, other: otherFile.name },
    });
    this.sessionTimer = setInterval(() => {
      void sessionApiService.getSession({ fresh: true }).catch(() => {
        // The server keeps the existing expiry when the renewal fails.
      });
    }, 5 * 60 * 1000);

    try {
      const results = await this.service.compare(
        mainFile,
        otherFile,
        (status) => this.setState({ status }),
      );

      this.setState({ results });
    } catch (error) {
      this.setState({
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (this.sessionTimer) clearInterval(this.sessionTimer);
      this.sessionTimer = null;
      this.setState({ isBusy: false, status: "" });
    }
  };

  private downloadReport = () => {
    const { results, comparedNames } = this.state;

    if (!results) return;

    downloadTextFile(
      "comparison-report.md",
      this.service.report(comparedNames.main, comparedNames.other, results),
      "text/markdown",
    );
  };

  private renderResults(results: PageResultModel[]) {
    const withDifferences = results.filter((r) => r.differences.length > 0);
    const total = withDifferences.reduce(
      (sum, r) => sum + r.differences.length,
      0,
    );
    const summary =
      total === 0
        ? "ไม่พบความแตกต่าง"
        : `พบ ${total} จุดที่ต่างกัน ใน ${withDifferences.length} จาก ${results.length} หน้า`;

    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <p className="font-semibold">{summary}</p>
          {total > 0 ? (
            <Button variant="secondary" onPress={this.downloadReport}>
              ดาวน์โหลดรายงาน (.md)
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted">
          จับคู่หน้าตามลำดับ (หน้า N เทียบกับหน้า N) OCR อาจอ่านตัวอักษรผิดได้
          ควรตรวจสอบรายการที่ถูกทำเครื่องหมายกับไฟล์สแกนต้นฉบับอีกครั้ง
        </p>
        {withDifferences.map((result) => (
          <PageDifferences key={result.page} result={result} />
        ))}
      </div>
    );
  }

  render() {
    const { mainFile, otherFile, isBusy, status, error, results } = this.state;

    return (
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-10 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">
            เปรียบเทียบเอกสาร
          </h1>
          <p className="mt-1 text-muted">
            OCR (ภาษาอังกฤษ) ทำงานในเบราว์เซอร์ของคุณเอง
            ไฟล์จะไม่ถูกอัปโหลดไปที่ใด
          </p>
        </div>

        <div className="flex flex-col gap-4 md:flex-row">
          <FilePicker
            disabled={isBusy}
            file={mainFile}
            label="ไฟล์หลัก (ต้นฉบับ)"
            onChange={this.setMainFile}
          />
          <FilePicker
            disabled={isBusy}
            file={otherFile}
            label="ไฟล์ที่ต้องการเทียบ"
            onChange={this.setOtherFile}
          />
        </div>

        <div className="flex items-center gap-4">
          <Button
            isDisabled={!mainFile || !otherFile || isBusy}
            variant="primary"
            onPress={this.run}
          >
            {isBusy ? "กำลังทำงาน…" : "เปรียบเทียบ"}
          </Button>
          {status ? <span className="text-sm text-muted">{status}</span> : null}
        </div>

        {error ? <Alert status="danger">ข้อผิดพลาด: {error}</Alert> : null}
        {results && mainFile && otherFile ? <PdfMarkupEditor mainFile={mainFile} file={otherFile} results={results} /> : null}
        {results ? this.renderResults(results) : null}
      </div>
    );
  }
}

export default ComparePage;
