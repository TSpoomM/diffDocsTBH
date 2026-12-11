"use client";

import { Component } from "react";
import { CircleCheck, Download, Flag, RefreshCw, RotateCcw } from "lucide-react";
import { Button, Card, Chip, EmptyState, SegmentedControl, Spinner, Table, Toast } from "@/components/ui";
import type { MisreadReportSummary } from "@/core/models/compare/misreadReport.model";
import { misreadReportApiService } from "@/core/services/client/misreadReport-api.service";
import { sessionApiService } from "@/core/services/client/session-api.service";
import { downloadTextFile } from "@/lib/download";

type Show = "open" | "resolved";

type MisreadsPageState = {
  checkingAccess: boolean;
  isAdmin: boolean;
  reports: MisreadReportSummary[];
  loading: boolean;
  show: Show;
  /** The report being downloaded or changed. */
  busyId: number | null;
};

/**
 * Checks people reported as read wrongly ("ระบบอ่านผิด"), for admins: each downloads as a fixture
 * (both documents as the reader saw them) to replay in a test, then is marked resolved.
 */
export default class MisreadsPage extends Component<object, MisreadsPageState> {
  state: MisreadsPageState = { checkingAccess: true, isAdmin: false, reports: [], loading: false, show: "open", busyId: null };

  componentDidMount() {
    void this.initialize();
  }

  private async initialize() {
    const isAdmin = await sessionApiService.isAdmin();
    this.setState({ isAdmin, checkingAccess: false });
    if (isAdmin) void this.refresh();
  }

  private refresh = async () => {
    this.setState({ loading: true });
    try {
      this.setState({ reports: await misreadReportApiService.list() });
    } catch (error) {
      Toast.error(error, "โหลดรายงานไม่สำเร็จ");
    } finally {
      this.setState({ loading: false });
    }
  };

  /** The report and both documents as one JSON file: the shape the comparer's fixture tests read. */
  private async download(summary: MisreadReportSummary) {
    this.setState({ busyId: summary.id });
    try {
      const { pages, ...report } = await misreadReportApiService.get(summary.id);
      downloadTextFile(`misread-${report.id}-${report.checkId}.json`, JSON.stringify({ report, si: pages.si, bl: pages.bl }), "application/json");
    } catch (error) {
      Toast.error(error, "ดาวน์โหลดรายงานไม่สำเร็จ");
    } finally {
      this.setState({ busyId: null });
    }
  }

  private async setResolved(summary: MisreadReportSummary, resolved: boolean) {
    this.setState({ busyId: summary.id });
    try {
      const updated = await misreadReportApiService.setResolved(summary.id, resolved);
      this.setState(({ reports }) => ({ reports: reports.map(report => report.id === updated.id ? updated : report) }));
    } catch (error) {
      Toast.error(error, "แก้สถานะรายงานไม่สำเร็จ");
    } finally {
      this.setState({ busyId: null });
    }
  }

  render() {
    const { checkingAccess, isAdmin, reports, loading, show, busyId } = this.state;
    if (checkingAccess) return <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6"><Spinner label="กำลังตรวจสอบสิทธิ์..." /></main>;
    if (!isAdmin) return <main className="mx-auto max-w-6xl px-4 py-10 text-sm text-muted sm:px-6">เฉพาะ admin เท่านั้น</main>;
    const open = reports.filter(report => !report.resolved);
    const listed = show === "open" ? open : reports.filter(report => report.resolved);
    const clip = (text: string) => <span className="line-clamp-2 break-words" title={text}>{text || "—"}</span>;
    return <main className="mx-auto grid w-full max-w-6xl gap-6 px-4 pb-12 pt-10 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">รายงานระบบพลาด</h1>
          <p className="page-subtitle">ที่ผู้ใช้กด “ระบบอ่านผิด” หรือ “ระบบไม่ได้แจ้ง” · ดาวน์โหลดไปเป็นตัวอย่างทดสอบ
            (scripts/eval/export-reports.mjs) แก้ระบบ แล้วปิดรายงาน</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl aria-label="แสดง" value={show} onChange={id => this.setState({ show: id })}
            options={[{ id: "open", label: `ยังไม่แก้ (${open.length})` }, { id: "resolved", label: `แก้แล้ว (${reports.length - open.length})` }]} />
          <Button size="sm" variant="outline" onPress={() => void this.refresh()} isDisabled={loading}>
            <RefreshCw size={14} aria-hidden="true" className={loading ? "animate-spin" : ""} /> รีเฟรช
          </Button>
        </div>
      </header>
      <Card className="overflow-hidden !p-0" contentClassName="!p-0">
        <Table<MisreadReportSummary> aria-label="รายงานระบบอ่านผิด" items={loading ? [] : listed} getKey={report => report.id}
          emptyContent={loading ? <div className="flex justify-center py-8"><Spinner label="กำลังโหลด..." /></div> :
            <EmptyState icon={<Flag size={20} strokeWidth={1.75} />} title={show === "open" ? "ไม่มีรายงานค้าง" : "ยังไม่มีรายงานที่แก้แล้ว"} />}
          columns={[
            { id: "check", label: "หัวข้อ", isRowHeader: true, render: report => <span className="grid gap-1">
              <span className="font-medium">{report.checkLabel}</span>
              <span className="flex flex-wrap gap-1"><Chip size="sm" variant="soft">{report.carrier ?? "ฟอร์มไม่รู้จัก"}</Chip>
                <Chip size="sm" variant="soft">{report.checkId.startsWith("missed-") ? "ระบบไม่ได้แจ้ง" : "ระบบอ่านผิด"}</Chip>
                <Chip size="sm" variant="soft">{report.status}</Chip></span>
            </span> },
            { id: "read", label: "ระบบอ่านได้", className: "max-w-64 text-xs", render: report => clip(report.actual) },
            { id: "correct", label: "ที่ถูกต้อง / คำอธิบาย", className: "max-w-64 text-xs", render: report => <span className="grid gap-1">
              {clip(report.correctValue)}<span className="text-muted">{clip(report.comment)}</span></span> },
            { id: "file", label: "ไฟล์", className: "max-w-48 text-xs text-muted", render: report => clip(`${report.siFile} · ${report.blFile}`) },
            { id: "by", label: "แจ้งโดย", className: "whitespace-nowrap text-xs text-muted", render: report => <span className="grid">
              <span>{report.createdBy}</span>
              <span>{report.createdAt ? new Date(report.createdAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : ""}</span>
            </span> },
            { id: "actions", label: "จัดการ", hideHeader: true, render: report => <span className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" isIconOnly aria-label={`ดาวน์โหลดรายงาน #${report.id}`} isDisabled={busyId === report.id}
                onPress={() => void this.download(report)}><Download size={14} aria-hidden="true" /></Button>
              <Button size="sm" variant="ghost" isDisabled={busyId === report.id} onPress={() => void this.setResolved(report, !report.resolved)}>
                {report.resolved ? <><RotateCcw size={14} aria-hidden="true" />เปิดใหม่</> : <><CircleCheck size={14} aria-hidden="true" />แก้แล้ว</>}
              </Button>
            </span> },
          ]} />
      </Card>
    </main>;
  }
}
