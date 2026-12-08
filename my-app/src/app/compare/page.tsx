"use client";

import type { ComparePageState, CustomerSelection } from "@/core/models/compare/comparePage.model";
import { Component } from "react";
import { ArrowLeftRight } from "lucide-react";

import { FilePicker } from "@/components/compare/filePicker";
import { SiBlWorkspace } from "@/components/compare/siBlWorkspace";
import { Button, Disclosure, Link, Select, Spinner, TextArea, Toast } from "@/components/ui";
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

    if (showResult && siBlResult && mainFile && otherFile) {
      return <main className="w-full">
        <h1 id="compare-title" className="sr-only">เปรียบเทียบ SI กับ BL: {comparedNames.main} กับ {comparedNames.other}</h1>
        <SiBlWorkspace result={siBlResult} siFile={mainFile} blFile={otherFile}
          onDownload={this.downloadReport} onToggleReviewed={this.toggleReviewed}
          onRestart={() => this.setState({ siBlResult: null })}
          context={<>
            {siBlResult.referenceKind === "BL" ? "เทียบ BL ต้นฉบับกับ BL ที่ตรวจ" : "เทียบ SI กับ BL"}{" · "}
            {siBlResult.profile ? <>ใช้รายการตรวจของ <span className="font-semibold text-foreground">{siBlResult.profile.name}</span>
              {siBlResult.profile.source === "detected" ? " (ระบบหาเจอจาก SI)" : " (เลือกเอง)"}</> :
              customerSelection === "auto" && profiles.length ? "ไม่พบลูกค้าที่ตรงกับ SI จึงตรวจทุกหัวข้อ" : "ตรวจทุกหัวข้อ"}
          </>} />
      </main>;
    }

    const ready = Boolean(mainFile && otherFile);
    return <main className="w-full">
      <section aria-labelledby="compare-title" className="flex flex-col bg-surface xl:h-[calc(100dvh-3.5rem)]">
        <header className="grid justify-items-center gap-1 border-b border-separator px-4 py-4 text-center">
          <p className="eyebrow">SI · BL</p>
          <h1 id="compare-title" className="page-title">เปรียบเทียบ SI กับ BL</h1>
          <p className="page-subtitle max-w-2xl">
            ใส่ SI (หรือ BL ที่ยืนยันแล้ว) ทางซ้าย และ BL ที่ต้องการตรวจทางขวา ระบบจะชี้จุดที่ไม่ตรงกันให้
          </p>
        </header>

        <div className="grid min-h-0 flex-1 xl:grid-cols-[21rem_minmax(0,1fr)]">
          <aside aria-label="ตั้งค่าการตรวจ" className="flex min-h-0 flex-col border-b border-separator xl:border-b-0 xl:border-r">
            <div className="grid content-start gap-5 overflow-y-auto p-4">
              <h2 className="text-sm font-semibold text-foreground">ตั้งค่าการตรวจ</h2>
              <Select label="ลูกค้า" isDisabled={isBusy} value={customerSelection}
                description={<>ระบบใช้รายการตรวจของลูกค้านั้น · ตั้งค่าได้ที่ <Link href="/customers" className="text-xs font-medium">รายการตรวจตามลูกค้า</Link></>}
                options={[
                  { id: "auto", label: "ให้ระบบหาลูกค้าจาก SI เอง" },
                  { id: "all", label: "ไม่ระบุลูกค้า (ตรวจทุกหัวข้อ)" },
                  ...profiles.map(profile => ({ id: String(profile.id), label: profile.name })),
                ]}
                onSelectionChange={key => {
                  if (key) this.setState({ customerSelection: key as CustomerSelection, siBlResult: null });
                }} />

              <Disclosure isExpanded={showAdvanced} onExpandedChange={isExpanded => this.setState({ showAdvanced: isExpanded })}
                title={<>ตั้งค่าเพิ่มเติม{expectedHeadingsText.trim() ? " (มีหัวข้อที่ระบุไว้)" : ""}</>}>
                <TextArea label="หัวข้อ SI ที่ต้องการให้ระบบค้นหา"
                  description="ใช้เมื่อระบบหาหัวข้อใน SI ไม่เจอ · หนึ่งหัวข้อต่อบรรทัด ชื่อใกล้เคียงกันได้ · ปกติเว้นว่างไว้"
                  value={expectedHeadingsText} rows={3} isDisabled={isBusy}
                  onChange={value => this.setState({ expectedHeadingsText: value, siBlResult: null })}
                  placeholder={"เช่น MARKS\nDESCRIPTION\nWEIGHT"} />
              </Disclosure>
            </div>

            <div className="mt-auto grid gap-3 border-t border-separator bg-surface-secondary/50 p-4">
              {isBusy ? <Spinner label={status || "กำลังเปรียบเทียบ…"} className="min-w-0 truncate" /> :
                <span role="status" className="text-sm text-muted">
                  {ready ? "พร้อมตรวจ · ระบบอ่านไฟล์ในเครื่องนี้เท่านั้น" : `เลือกไฟล์ให้ครบทั้งสองฝั่งก่อนเริ่มตรวจ (${Number(Boolean(mainFile)) + Number(Boolean(otherFile))}/2)`}
                </span>}
              <Button type="button" size="lg" fullWidth isDisabled={!ready} isPending={isBusy}
                variant="primary" onPress={this.run} className="font-medium">
                {isBusy ? <><Spinner size="sm" /> กำลังเปรียบเทียบ…</> : "เปรียบเทียบ"}
              </Button>
            </div>
          </aside>

          <div className="relative grid min-h-0 md:grid-cols-2">
            <div className="flex min-h-0 flex-col border-b border-separator md:border-b-0 md:border-r">
              <FilePicker paneTag="SI" disabled={isBusy} file={mainFile} label="ต้นฉบับ" hint="SI หรือ BL ที่ยืนยันแล้ว" onChange={this.setMainFile} />
            </div>
            <div className="flex min-h-0 flex-col">
              <FilePicker paneTag="BL" disabled={isBusy} file={otherFile} label="BL ที่ต้องการตรวจ" hint="ไฟล์ที่จะถูกตรวจ" onChange={this.setOtherFile} />
            </div>
            <Button type="button" variant="outline" isIconOnly
              aria-label="สลับไฟล์ซ้ายและขวา"
              isDisabled={isBusy || (!mainFile && !otherFile)} onPress={this.swapFiles}
              className="absolute left-1/2 top-1/2 z-10 hidden size-11 min-w-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface text-muted shadow-[var(--overlay-shadow)] hover:text-foreground md:flex">
              <ArrowLeftRight size={18} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>
    </main>;
  }
}

export default ComparePage;
