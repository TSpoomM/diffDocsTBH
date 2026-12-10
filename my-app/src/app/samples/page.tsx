"use client";

import { Component } from "react";
import { FileText, FlaskConical, RefreshCw } from "lucide-react";
import { Button, Card, Chip, EmptyState, Link, SearchField, Spinner } from "@/components/ui";
import type { SampleFileModel, SampleJobModel } from "@/core/models/compare/sample.model";
import { sampleApiService } from "@/core/services/client/sample-api.service";
import { PdfTextService } from "@/core/services/compare/pdfText.service";
import { SiFieldExtractorService } from "@/core/services/compare/siFieldExtractor.service";
import { SI_BL_FIELDS } from "@/core/services/compare/siBlFields";

type SamplesPageState = {
  jobs: SampleJobModel[];
  loading: boolean;
  error: string | null;
  query: string;
  carrier: string | null;
  /** The customer of each job ("<carrier>/<job>"), read from its SI's text layer; null while unknown. */
  customers: Record<string, string | null>;
  /** The files the person chose: the reference (left) and the BL being checked (right). */
  main: SampleFileModel | null;
  other: SampleFileModel | null;
};

const key = (job: SampleJobModel) => `${job.carrier}/${job.job}`;

/**
 * Every real job on this machine, by carrier and customer. The person picks the two files to compare (the
 * reference and the BL checked), sees both in full, and opens the compare page with them, without dropping
 * PDFs one by one. Nothing is paired automatically. Development only; the files never leave this machine.
 */
export default class SamplesPage extends Component<object, SamplesPageState> {
  state: SamplesPageState = { jobs: [], loading: true, error: null, query: "", carrier: null, customers: {}, main: null, other: null };
  private unmounted = false;

  componentDidMount() {
    void this.refresh();
  }

  componentWillUnmount() {
    this.unmounted = true;
  }

  private refresh = async () => {
    this.setState({ loading: true, error: null });
    try {
      const jobs = await sampleApiService.list();
      this.setState({ jobs });
      void this.readCustomers(jobs);
    } catch (error) {
      this.setState({ error: error instanceof Error ? error.message : "โหลดไฟล์ตัวอย่างไม่สำเร็จ" });
    } finally {
      this.setState({ loading: false });
    }
  };

  /** The company a job is for: the consignee, or the notify party when the consignee is "TO ORDER". */
  private static customerOf(consignee: string, notify: string): string {
    const pick = /^\s*TO\s+(THE\s+)?ORDER\b/i.test(consignee) || !consignee.trim() ? notify : consignee;
    const name = pick.replace(/\s+/g, " ").trim();
    const end = name.match(/^.*?\b(?:CO\.?,?\s*LTD\.?|LIMITED|LTD\.?|INC\.?|CORP(?:ORATION)?\.?|S\.?A\.?|GMBH)(?=\s|,|$)/i);
    return (end?.[0] ?? name.split(" ").slice(0, 5).join(" ")).replace(/[\s,]+$/, "");
  }

  /** Reads each SI's text layer only (no OCR: a scanned SI shows "-"), one after another. */
  private async readCustomers(jobs: SampleJobModel[]) {
    const reader = new PdfTextService();
    const extractor = new SiFieldExtractorService();
    const field = (id: string) => SI_BL_FIELDS.find(candidate => candidate.id === id)!;
    for (const job of jobs) {
      if (this.unmounted) return;
      const si = job.files.find(file => file.kind === "si");
      let customer: string | null = null;
      try {
        if (si) {
          const pages = await reader.read(await sampleApiService.file(si), async () => []);
          const doc = extractor.read(pages);
          const text = (id: string) => extractor.field(doc, field(id))?.run.text ?? "";
          customer = SamplesPage.customerOf(text("consignee"), text("notify")) || null;
        }
      } catch {
        // The name is a convenience: without it the job is still listed.
      }
      this.setState(({ customers }) => ({ customers: { ...customers, [key(job)]: customer ?? "-" } }));
    }
  }

  private static compareHref(main: SampleFileModel, other: SampleFileModel): string {
    return `/compare?main=${encodeURIComponent(main.path)}&other=${encodeURIComponent(other.path)}`;
  }

  private visibleJobs(): SampleJobModel[] {
    const { jobs, query, carrier, customers } = this.state;
    const words = query.trim().toUpperCase().split(/\s+/).filter(Boolean);
    return jobs.filter(job => (!carrier || job.carrier === carrier) && words.every(word =>
      [job.carrier, job.job, customers[key(job)] ?? "", ...job.files.map(file => file.fileName)].join(" ").toUpperCase().includes(word)));
  }

  /** The folder a file sits in, as the person filed it (si / bl / edit): no guess about which draft it is. */
  private static folderOf(file: SampleFileModel): string {
    return file.path.split("/").at(-2) ?? "";
  }

  private choose(side: "main" | "other", file: SampleFileModel) {
    this.setState(state => ({ ...state, [side]: state[side]?.path === file.path ? null : file }));
  }

  private renderJob(job: SampleJobModel) {
    const { customers, main, other } = this.state;
    const customer = customers[key(job)];
    // As filed: si, then bl, then edit; by file name inside each folder.
    const rank = { si: 0, bl: 1, edit: 2 } as Record<string, number>;
    const files = [...job.files].sort((a, b) => (rank[SamplesPage.folderOf(a)] ?? 3) - (rank[SamplesPage.folderOf(b)] ?? 3) ||
      a.fileName.localeCompare(b.fileName));
    return <Card key={key(job)}>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{job.carrier} · {job.job}</h2>
          <span className="text-sm text-muted">ลูกค้า: {customer === undefined ? <Spinner size="sm" /> : customer}</span>
        </div>
        {job.note && <p className="rounded-md bg-warning/10 px-3 py-2 text-sm">{job.note}</p>}
        <ul className="grid gap-1.5">
          {files.map(file => {
            const isMain = main?.path === file.path;
            const isOther = other?.path === file.path;
            return <li key={file.path} className={`flex flex-wrap items-center gap-2 rounded-md px-2 py-1 ${isMain || isOther ? "bg-accent/10" : ""}`}>
              <Chip size="sm" variant="soft">{SamplesPage.folderOf(file)}</Chip>
              <Link href={sampleApiService.url(file.path)} isExternal className="min-w-0 flex-1 truncate text-sm" aria-label={`เปิดดู ${file.fileName} ในแท็บใหม่`}>
                <FileText size={14} aria-hidden="true" className="mr-1 inline" />{file.fileName}
              </Link>
              <span className="flex gap-1">
                <Button size="sm" variant={isMain ? "primary" : "outline"} onPress={() => this.choose("main", file)}>
                  {isMain ? "✓ ต้นฉบับ" : "ต้นฉบับ (ซ้าย)"}</Button>
                <Button size="sm" variant={isOther ? "primary" : "outline"} onPress={() => this.choose("other", file)}>
                  {isOther ? "✓ ไฟล์ที่ตรวจ" : "ไฟล์ที่ตรวจ (ขวา)"}</Button>
              </span>
            </li>;
          })}
        </ul>
      </div>
    </Card>;
  }

  /** The two files chosen, in full, and the button that opens the comparison: nothing is compared before both are picked. */
  private renderChosen() {
    const { main, other } = this.state;
    const where = (file: SampleFileModel | null) => file ?
      <span className="break-all"><span className="text-muted">{file.path.split("/").slice(0, -1).join(" / ")} / </span>{file.fileName}</span> :
      <span className="text-muted">ยังไม่ได้เลือก</span>;
    const sameFile = main && other && main.path === other.path;
    const otherJob = main && other && main.path.split("/").slice(0, 2).join("/") !== other.path.split("/").slice(0, 2).join("/");
    return <Card className="sticky top-2 z-10">
      <div className="grid gap-2 text-sm">
        <div className="grid gap-1 sm:grid-cols-[8rem_1fr]"><span className="font-medium">ต้นฉบับ (ซ้าย)</span>{where(main)}</div>
        <div className="grid gap-1 sm:grid-cols-[8rem_1fr]"><span className="font-medium">ไฟล์ที่ตรวจ (ขวา)</span>{where(other)}</div>
        {otherJob && <p className="text-warning">สองไฟล์นี้มาจากคนละงาน ตรวจให้แน่ใจว่าตั้งใจเทียบแบบนี้</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" isDisabled={!main && !other} onPress={() => this.setState({ main: null, other: null })}>ล้างที่เลือก</Button>
          {main && other && !sameFile ?
            <Link href={SamplesPage.compareHref(main, other)} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground no-underline">
              เปรียบเทียบ</Link> :
            <Button size="sm" variant="primary" isDisabled>เปรียบเทียบ</Button>}
        </div>
      </div>
    </Card>;
  }

  render() {
    const { jobs, loading, error, query, carrier } = this.state;
    const carriers = [...new Set(jobs.map(job => job.carrier))];
    const visible = this.visibleJobs();
    return <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 pb-12 pt-10 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">ทดสอบกับงานจริง</h1>
          <p className="page-subtitle">งานตัวอย่างในเครื่องนี้ (src/FileFor100Per) เลือกไฟล์ต้นฉบับและไฟล์ที่ตรวจเอง แล้วกดเปรียบเทียบ
            · ไฟล์ไม่ถูกส่งออกนอกเครื่อง</p>
        </div>
        <Button size="sm" variant="outline" onPress={() => void this.refresh()} isDisabled={loading}>
          <RefreshCw size={14} aria-hidden="true" className={loading ? "animate-spin" : ""} /> รีเฟรช
        </Button>
      </header>
      {!error && jobs.length > 0 && this.renderChosen()}
      {!error && jobs.length > 0 && <div className="grid gap-3">
        <SearchField label="ค้นหา" showLabel={false} value={query} onChange={value => this.setState({ query: value })}
          placeholder="ค้นหาสายเรือ เลขงาน ลูกค้า หรือชื่อไฟล์" />
        <div className="flex flex-wrap gap-2">
          {[null, ...carriers].map(name => <Button key={name ?? "all"} size="sm" variant={carrier === name ? "primary" : "outline"}
            onPress={() => this.setState({ carrier: name })}>
            {name ?? "ทุกสายเรือ"} ({name ? jobs.filter(job => job.carrier === name).length : jobs.length})
          </Button>)}
        </div>
      </div>}
      {loading && !jobs.length ? <div className="flex justify-center py-8"><Spinner label="กำลังโหลด..." /></div> :
        error || !visible.length ? <EmptyState icon={<FlaskConical size={20} strokeWidth={1.75} />}
          title={error ? "เปิดไฟล์ตัวอย่างไม่ได้" : "ไม่พบงานที่ตรงกับที่ค้นหา"}
          description={error ?? "ลองเปลี่ยนคำค้นหรือเลือกทุกสายเรือ"} /> :
          <div className="grid gap-4">{visible.map(job => this.renderJob(job))}</div>}
    </main>;
  }
}
