"use client";

import { Component, createRef, type ChangeEvent } from "react";
import { Download, FileUp, Pencil, RefreshCw, ScanText, Trash2 } from "lucide-react";
import { BlFormEditor } from "@/components/compare/blFormEditor";
import { Button, Card, Chip, EmptyState, Link, Modal, Spinner, Table, Toast } from "@/components/ui";
import type { BlFormModel } from "@/core/models/compare/blForm.model";
import { blFormApiService } from "@/core/services/client/blForm-api.service";
import { TEACHABLE_FIELDS } from "@/core/services/compare/blForms";
import { downloadTextFile } from "@/lib/download";

type FormsPageState = {
  forms: BlFormModel[];
  loading: boolean;
  /** The form being taught or changed, on the BL file chosen for it. */
  editing: { file: File; form: BlFormModel | null } | null;
  /** The saved form a new BL file is being chosen for (edit), or null for a new form. */
  pickingFor: BlFormModel | null;
  deleteTarget: BlFormModel | null;
  deleting: boolean;
};

/**
 * BL forms people taught ("สอนฟอร์มสายเรือใหม่"): when a carrier's BL is read wrongly, someone draws
 * where its boxes are once, and every later comparison of that form reads them from there.
 */
export default class FormsPage extends Component<object, FormsPageState> {
  state: FormsPageState = { forms: [], loading: true, editing: null, pickingFor: null, deleteTarget: null, deleting: false };
  private readonly fileRef = createRef<HTMLInputElement>();

  componentDidMount() {
    void this.refresh();
  }

  private refresh = async () => {
    this.setState({ loading: true });
    try {
      this.setState({ forms: await blFormApiService.list() });
    } catch (error) {
      Toast.error(error, "โหลดฟอร์มสายเรือไม่สำเร็จ");
    } finally {
      this.setState({ loading: false });
    }
  };

  /** A BL file is needed to draw on, for a new form and for changing a saved one (PDFs are not kept). */
  private pickFile(form: BlFormModel | null) {
    this.setState({ pickingFor: form }, () => this.fileRef.current?.click());
  }

  private fileChosen = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) return void Toast.warning("ไฟล์นี้ไม่ใช่ PDF", { description: `“${file.name}” · เลือกไฟล์ BL ที่เป็น .pdf` });
    this.setState(({ pickingFor }) => ({ editing: { file, form: pickingFor } }));
  };

  private saved = (form: BlFormModel) => {
    this.setState(({ forms }) => ({ editing: null,
      forms: [...forms.filter(entry => entry.id !== form.id), form].sort((a, b) => a.carrier.localeCompare(b.carrier) || a.id - b.id) }));
  };

  private remove = async () => {
    const target = this.state.deleteTarget;
    if (!target) return;
    this.setState({ deleting: true });
    try {
      await blFormApiService.remove(target.id);
      Toast.success(`ลบฟอร์มสายเรือ ${target.carrier} แล้ว`);
      this.setState(({ forms }) => ({ forms: forms.filter(form => form.id !== target.id), deleteTarget: null }));
    } catch (error) {
      Toast.error(error, "ลบฟอร์มไม่สำเร็จ");
    } finally {
      this.setState({ deleting: false });
    }
  };

  /** The forms as forms.json, the file the sample-set evaluation (npm run eval) reads. */
  private export = () => {
    const forms = this.state.forms.map(({ carrier, keywords, page, boxes }) => ({ carrier, keywords, page, boxes }));
    downloadTextFile("forms.json", JSON.stringify(forms, null, 2), "application/json");
  };

  private renderList() {
    const { forms, loading } = this.state;
    const label = (id: string) => TEACHABLE_FIELDS.find(field => field.id === id)?.label ?? id;
    return <Card className="overflow-hidden !p-0" contentClassName="!p-0">
      <Table<BlFormModel> aria-label="ฟอร์มสายเรือที่สอนแล้ว" items={loading ? [] : forms} getKey={form => form.id}
        emptyContent={loading ? <div className="flex justify-center py-8"><Spinner label="กำลังโหลด..." /></div> :
          <EmptyState icon={<ScanText size={20} strokeWidth={1.75} />} title="ยังไม่มีฟอร์มที่สอน"
            description="ระบบอ่าน BL ได้ทุกสายเรือจากชื่อหัวข้อช่องอยู่แล้ว (Evergreen, ONE, OOCL มีฟอร์มในตัว) สอนเฉพาะสายที่ระบบอ่านช่องผิด" />}
        columns={[
          { id: "carrier", label: "สายเรือ", isRowHeader: true, className: "whitespace-nowrap font-medium", render: form => form.carrier },
          { id: "keywords", label: "คำที่ใช้จำฟอร์ม", render: form => <span className="flex flex-wrap gap-1">
            {form.keywords.map(keyword => <Chip key={keyword} size="sm" variant="soft">{keyword}</Chip>)}</span> },
          { id: "boxes", label: "หัวข้อที่วาดกรอบ", className: "text-xs text-muted",
            render: form => `${Object.keys(form.boxes).length} หัวข้อ (หน้า ${form.page}): ${Object.keys(form.boxes).map(label).join(", ")}` },
          { id: "updated", label: "แก้ล่าสุด", className: "whitespace-nowrap text-xs text-muted",
            render: form => form.updatedAt ? new Date(form.updatedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "-" },
          { id: "actions", label: "จัดการ", hideHeader: true, render: form => <span className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" onPress={() => this.pickFile(form)}><Pencil size={14} aria-hidden="true" />แก้</Button>
            <Button size="sm" variant="ghost" isIconOnly aria-label={`ลบฟอร์ม ${form.carrier}`}
              onPress={() => this.setState({ deleteTarget: form })}><Trash2 size={14} aria-hidden="true" /></Button>
          </span> },
        ]} />
    </Card>;
  }

  render() {
    const { editing, loading, forms, deleteTarget, deleting } = this.state;
    return <main className={`mx-auto grid w-full gap-6 px-4 pb-12 pt-10 sm:px-6 ${editing ? "max-w-[100rem]" : "max-w-5xl"}`}>
      <input ref={this.fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={this.fileChosen} />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">{editing ? `สอนฟอร์ม BL ${editing.form ? editing.form.carrier : "สายเรือใหม่"}` : "ฟอร์มสายเรือ"}</h1>
          <p className="page-subtitle">{editing ? `วาดกรอบบน ${editing.file.name}` :
            "สอนจากไฟล์ BL ของสายเรือ (ไม่ใช่ SI): เมื่อระบบอ่านช่องของ BL สายไหนผิด ให้วาดตำแหน่งช่องครั้งเดียว ทุกการตรวจต่อจากนี้จะอ่านตามนั้น"}</p>
        </div>
        {!editing && <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onPress={() => void this.refresh()} isDisabled={loading}>
            <RefreshCw size={14} aria-hidden="true" className={loading ? "animate-spin" : ""} /> รีเฟรช
          </Button>
          <Link href="/misreads" className="text-sm">รายงานระบบอ่านผิด</Link>
          <Button size="sm" variant="outline" onPress={this.export} isDisabled={!forms.length}>
            <Download size={14} aria-hidden="true" /> ส่งออก forms.json
          </Button>
          <Button size="sm" variant="primary" onPress={() => this.pickFile(null)}>
            <FileUp size={14} aria-hidden="true" /> สอนฟอร์มสายเรือใหม่
          </Button>
        </div>}
      </header>
      {editing ? <BlFormEditor key={`${editing.file.name}-${editing.form?.id ?? "new"}`} file={editing.file} form={editing.form}
        onSaved={this.saved} onCancel={() => this.setState({ editing: null })} /> : this.renderList()}
      <Modal isOpen={Boolean(deleteTarget)} onOpenChange={open => { if (!open) this.setState({ deleteTarget: null }); }}
        title={`ลบฟอร์มสายเรือ ${deleteTarget?.carrier ?? ""}?`}
        footer={<>
          <Button variant="ghost" onPress={() => this.setState({ deleteTarget: null })}>ยกเลิก</Button>
          <Button variant="danger" isPending={deleting} onPress={() => void this.remove()}>ลบฟอร์ม</Button>
        </>}>
        <p className="text-sm">BL ของสายเรือนี้จะกลับไปอ่านจากชื่อหัวข้อเหมือนเดิม</p>
      </Modal>
    </main>;
  }
}
