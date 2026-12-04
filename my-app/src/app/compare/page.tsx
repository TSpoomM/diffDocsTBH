"use client";

import type { ComparePageState, CustomerSelection } from "@/core/models/compare/comparePage.model";
import { Component } from "react";
import Link from "next/link";
import { ArrowLeftRight, ChevronDown, RotateCcw } from "lucide-react";

import { FilePicker } from "@/components/compare/filePicker";
import { SiBlWorkspace } from "@/components/compare/siBlWorkspace";
import { Button, Select, TextArea, Toast } from "@/components/ui";
import { describeError } from "@/core/services/client/errorMessage";
import { customerProfileApiService } from "@/core/services/client/customerProfile-api.service";
import { CompareService } from "@/core/services/compare/compare.service";
import { SiBlReportService } from "@/core/services/compare/siBlReport.service";
import { sessionApiService } from "@/core/services/client/session-api.service";
import { downloadTextFile } from "@/lib/download";

class ComparePage extends Component<object, ComparePageState> {
  private readonly service = new CompareService();
  private readonly reportService = new SiBlReportService();
  private sessionTimer: ReturnType<typeof setInterval> | null = null;

  state: ComparePageState = {
    profiles: [],
    customerSelection: "auto",
    mainFile: null,
    otherFile: null,
    expectedHeadingsText: "",
    isBusy: false,
    status: "",
    siBlResult: null,
    showAdvanced: false,
    comparedNames: { main: "", other: "" },
  };

  componentDidMount() {
    // Without the lists (e.g. table not migrated yet) comparisons still run every check.
    customerProfileApiService.list().then(profiles => this.setState({ profiles })).catch(error => {
      const { description } = describeError(error, "");
      Toast.warning("โหลดรายการตรวจของลูกค้าไม่ได้ ระบบจะตรวจทุกหัวข้อแทน", { description, timeout: 10000 });
    });
  }

  componentWillUnmount() {
    if (this.sessionTimer) clearInterval(this.sessionTimer);
    void this.service.cancel();
  }

  private setMainFile = (mainFile: File | null) => {
    this.setState({ mainFile, siBlResult: null, comparedNames: { main: "", other: "" }, status: "" });
  };

  private setOtherFile = (otherFile: File | null) => {
    this.setState({ otherFile, siBlResult: null, comparedNames: { main: "", other: "" }, status: "" });
  };

  private swapFiles = () => {
    this.setState(({ mainFile, otherFile }) => ({
      mainFile: otherFile, otherFile: mainFile, siBlResult: null,
      comparedNames: { main: "", other: "" }, status: "",
    }));
  };

  private run = async () => {
    const { mainFile, otherFile, isBusy, expectedHeadingsText, profiles, customerSelection } = this.state;
    if (!mainFile || !otherFile || isBusy) return;

    this.setState({
      isBusy: true,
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
        [...new Set(expectedHeadingsText.split(/\r?\n/).map(value => value.trim()).filter(Boolean))],
        { profiles, autoDetect: customerSelection === "auto",
          selected: profiles.find(profile => String(profile.id) === customerSelection) ?? null },
      );
      this.setState({ siBlResult });
    } catch (error) {
      Toast.error(error, "เปรียบเทียบไม่สำเร็จ");
    } finally {
      if (this.sessionTimer) clearInterval(this.sessionTimer);
      this.sessionTimer = null;
      this.setState({ isBusy: false, status: "" });
    }
  };

  /** A person's tick on a check the customer leaves to a person; it goes into the downloaded report too. */
  private toggleReviewed = (id: string) => {
    this.setState(({ siBlResult }) => ({ siBlResult: siBlResult ? { ...siBlResult, checks: siBlResult.checks.map(check =>
      check.id === id ? { ...check, reviewed: !check.reviewed } : check) } : siBlResult }));
  };

  private downloadReport = () => {
    const { siBlResult, comparedNames } = this.state;
    if (!siBlResult) return;
    downloadTextFile("comparison-report.md", this.reportService.toMarkdown(siBlResult, comparedNames), "text/markdown");
  };

  render() {
    const { mainFile, otherFile, expectedHeadingsText, isBusy, status, siBlResult,
      profiles, customerSelection, showAdvanced, comparedNames } = this.state;
    const showResult = Boolean(siBlResult && mainFile && otherFile);

    return <main className={`mx-auto flex w-full flex-col gap-4 px-4 pb-12 sm:px-6 ${showResult ? "max-w-[1800px] pt-4" : "max-w-4xl pt-10 lg:pt-14"}`}>
      {showResult ? <section aria-labelledby="compare-title"
        className="panel flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <h1 id="compare-title" className="text-[0.9375rem] font-semibold tracking-tight">เปรียบเทียบ SI กับ BL</h1>
        <span aria-hidden="true" className="hidden h-4 w-px bg-separator sm:block" />
        <p className="min-w-0 flex-1 truncate text-sm text-muted" title={`${comparedNames.main} ↔ ${comparedNames.other}`}>
          {comparedNames.main} <ArrowLeftRight size={13} className="mx-1 inline align-[-2px]" aria-hidden="true" /> {comparedNames.other}
        </p>
        <Button type="button" variant="outline" size="sm" onPress={() => this.setState({ siBlResult: null })}>
          <RotateCcw size={15} aria-hidden="true" /> ตรวจใหม่
        </Button>
      </section> : <section aria-labelledby="compare-title" className="grid gap-6">
        <header>
          <p className="eyebrow">SI · BL</p>
          <h1 id="compare-title" className="page-title mt-1">เปรียบเทียบ SI กับ BL</h1>
          <p className="page-subtitle max-w-2xl">
            ใส่ SI (หรือ BL ที่ยืนยันแล้ว) ทางซ้าย และ BL ที่ต้องการตรวจทางขวา ระบบจะชี้จุดที่ไม่ตรงกันให้
          </p>
        </header>

        <div className="panel overflow-hidden">
          <div className="grid gap-5 p-5 sm:p-6">
            <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)] md:gap-3">
              <FilePicker disabled={isBusy} file={mainFile} label="ต้นฉบับ" hint="SI หรือ BL ที่ยืนยันแล้ว" onChange={this.setMainFile} />
              <div className="flex justify-center md:pb-[3.75rem]">
                <Button type="button" variant="outline" isIconOnly
                  aria-label="สลับไฟล์ซ้ายและขวา"
                  isDisabled={isBusy || (!mainFile && !otherFile)} onPress={this.swapFiles}
                  className="size-9 min-w-0 rounded-full bg-surface text-muted hover:text-foreground">
                  <ArrowLeftRight size={15} aria-hidden="true" />
                </Button>
              </div>
              <FilePicker disabled={isBusy} file={otherFile} label="BL ที่ต้องการตรวจ" hint="ไฟล์ที่จะถูกตรวจ" onChange={this.setOtherFile} />
            </div>

            <Select label="ลูกค้า" isDisabled={isBusy} value={customerSelection}
              description={<>ระบบใช้รายการตรวจของลูกค้านั้น · ตั้งค่าได้ที่ <Link href="/customers" className="font-medium text-accent hover:underline">รายการตรวจตามลูกค้า</Link></>}
              options={[
                { id: "auto", label: "ให้ระบบหาลูกค้าจาก SI เอง" },
                { id: "all", label: "ไม่ระบุลูกค้า (ตรวจทุกหัวข้อ)" },
                ...profiles.map(profile => ({ id: String(profile.id), label: profile.name })),
              ]}
              onSelectionChange={key => {
                if (key) this.setState({ customerSelection: key as CustomerSelection, siBlResult: null });
              }} />

            <div className="grid gap-3">
              <Button type="button" variant="ghost" size="sm" className="-ml-2 justify-self-start text-muted hover:text-foreground"
                aria-expanded={showAdvanced} onPress={() => this.setState({ showAdvanced: !showAdvanced })}>
                <ChevronDown size={15} aria-hidden="true" className={`transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
                ตั้งค่าเพิ่มเติม{expectedHeadingsText.trim() ? " (มีหัวข้อที่ระบุไว้)" : ""}
              </Button>
              {showAdvanced && <TextArea label="หัวข้อ SI ที่ต้องการให้ระบบค้นหา"
                description="ใช้เมื่อระบบหาหัวข้อใน SI ไม่เจอ · หนึ่งหัวข้อต่อบรรทัด ชื่อใกล้เคียงกันได้ · ปกติเว้นว่างไว้"
                value={expectedHeadingsText} rows={3} isDisabled={isBusy}
                onChange={value => this.setState({ expectedHeadingsText: value, siBlResult: null })}
                placeholder={"เช่น MARKS\nDESCRIPTION\nWEIGHT"} />}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator bg-surface-secondary/50 px-5 py-3.5 sm:px-6">
            <span role="status" className="min-w-0 flex-1 truncate text-sm text-muted">
              {status || (!mainFile || !otherFile ? "เลือกไฟล์ให้ครบทั้งสองฝั่งก่อนเริ่มตรวจ" : "พร้อมตรวจ · ระบบอ่านไฟล์ในเครื่องนี้เท่านั้น")}
            </span>
            <Button type="button" isDisabled={!mainFile || !otherFile || isBusy}
              variant="primary" onPress={this.run} className="min-w-36 font-medium">
              {isBusy ? "กำลังเปรียบเทียบ…" : "เปรียบเทียบ"}
            </Button>
          </div>
        </div>
      </section>}

      {showResult && siBlResult && mainFile && otherFile && <SiBlWorkspace result={siBlResult} siFile={mainFile} blFile={otherFile}
        onDownload={this.downloadReport} onToggleReviewed={this.toggleReviewed}
        context={<>
          {siBlResult.referenceKind === "BL" ? "เทียบ BL ต้นฉบับกับ BL ที่ตรวจ" : "เทียบ SI กับ BL"}{" · "}
          {siBlResult.profile ? <>ใช้รายการตรวจของ <span className="font-semibold text-foreground">{siBlResult.profile.name}</span>
            {siBlResult.profile.source === "detected" ? " (ระบบหาเจอจาก SI)" : " (เลือกเอง)"}</> :
            customerSelection === "auto" && profiles.length ? "ไม่พบลูกค้าที่ตรงกับ SI จึงตรวจทุกหัวข้อ" : "ตรวจทุกหัวข้อ"}
        </>} />}
    </main>;
  }
}

export default ComparePage;
