"use client";

import { Component, type FormEvent } from "react";
import { RefreshCw, ShieldUser } from "lucide-react";
import { Autocomplete, Button, Card, Chip, EmptyState, Form, Modal, Select, Spinner, Table, Toast } from "@/components/ui";
import { adminApiService } from "@/core/services/client/admin-api.service";
import { sessionApiService } from "@/core/services/client/session-api.service";
import type { AdminRole, AdminUser, EmployeeOption } from "@/core/models/admin";

type AdminPageState = {
  admins: AdminUser[];
  employees: EmployeeOption[];
  checkingAccess: boolean;
  isSuperAdmin: boolean;
  loading: boolean;
  saving: boolean;
  deletingId: number | null;
  deleteTarget: AdminUser | null;
  selectedFsId: string;
  role: AdminRole;
};

export default class AdminsPage extends Component<object, AdminPageState> {
  state: AdminPageState = {
    admins: [], employees: [], checkingAccess: true, isSuperAdmin: false,
    loading: false, saving: false, deletingId: null, selectedFsId: "",
    role: "admin", deleteTarget: null,
  };

  componentDidMount() {
    void this.initialize();
  }

  private async initialize() {
    const isSuperAdmin = await sessionApiService.isSuperAdmin();
    this.setState({ isSuperAdmin, checkingAccess: false });
    if (isSuperAdmin) void this.refresh();
  }

  private refresh = async () => {
    this.setState({ loading: true });
    try {
      const [admins, employees] = await Promise.all([
        adminApiService.list(), adminApiService.listEmployees(),
      ]);
      this.setState({ admins, employees, loading: false });
    } catch (error) {
      this.setState({ loading: false });
      Toast.error(error, "โหลดรายชื่อ admin ไม่สำเร็จ");
    }
  };

  private submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { selectedFsId, role, saving } = this.state;
    if (saving || !selectedFsId) return;
    this.setState({ saving: true });
    try {
      await adminApiService.save(selectedFsId, role);
      this.setState({ selectedFsId: "", role: "admin", saving: false });
      Toast.success("บันทึก admin เรียบร้อยแล้ว");
      await this.refresh();
    } catch (error) {
      this.setState({ saving: false });
      Toast.error(error, "บันทึก admin ไม่สำเร็จ");
    }
  };

  private remove = async () => {
    const admin = this.state.deleteTarget;
    if (!admin || this.state.deletingId !== null) return;
    this.setState({ deletingId: admin.idUser });
    try {
      await adminApiService.remove(admin.idUser);
      this.setState({ deletingId: null, deleteTarget: null });
      Toast.success("ลบ admin เรียบร้อยแล้ว");
      await this.refresh();
    } catch (error) {
      this.setState({ deletingId: null });
      Toast.error(error, "ลบ admin ไม่สำเร็จ");
    }
  };

  render() {
    const { admins, employees, checkingAccess, isSuperAdmin, loading, saving, deletingId, deleteTarget, selectedFsId, role } = this.state;
    if (checkingAccess) return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6"><Spinner label="กำลังตรวจสอบสิทธิ์..." /></main>;
    if (!isSuperAdmin) return <main className="mx-auto max-w-5xl px-4 py-10 text-sm text-muted sm:px-6">เฉพาะ Super Admin เท่านั้น</main>;

    return (
      <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 pb-12 pt-10 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="page-title">จัดการสิทธิ์ Admin</h1>
            <p className="page-subtitle">เพิ่มหรือลบผู้ที่แก้ไขรายการตรวจและสิทธิ์ของระบบได้</p>
          </div>
          <Button type="button" size="sm" onPress={() => void this.refresh()} isDisabled={loading} variant="outline">
            <RefreshCw size={14} aria-hidden="true" className={loading ? "animate-spin" : ""} /> รีเฟรช
          </Button>
        </header>

        <Card>
          <Form onSubmit={this.submit} className="grid gap-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
            <Autocomplete
              isRequired
              isDisabled={saving}
              label="พนักงาน"
              placeholder="เลือกพนักงาน"
              searchPlaceholder="ค้นหาพนักงาน"
              value={selectedFsId || null}
              options={employees.map((employee) => ({ id: employee.fsId, label: `${employee.name} (${employee.fsId})` }))}
              onChange={(key) => this.setState({ selectedFsId: key === null ? "" : String(key) })}
            />
            <Select
              isDisabled={saving}
              label="สิทธิ์"
              value={role}
              options={[{ id: "admin", label: "admin" }, { id: "super_admin", label: "super_admin" }]}
              onSelectionChange={(key) => { if (key === "admin" || key === "super_admin") this.setState({ role: key }); }}
            />
            <Button type="submit" isDisabled={!selectedFsId} isPending={saving} variant="primary">{saving ? <><Spinner size="sm" /> กำลังบันทึก...</> : "บันทึก"}</Button>
          </Form>
        </Card>

        <Card className="overflow-hidden !p-0" contentClassName="!p-0">
          <Table<AdminUser> aria-label="รายชื่อ admin" items={loading ? [] : admins} getKey={admin => admin.idUser}
            emptyContent={loading ? <div className="flex justify-center py-8"><Spinner label="กำลังโหลด..." /></div> :
              <EmptyState icon={<ShieldUser size={20} strokeWidth={1.75} />} title="ไม่พบรายชื่อ admin" description="เพิ่มพนักงานจากฟอร์มด้านบน" />}
            columns={[
              { id: "name", label: "พนักงาน", isRowHeader: true, className: "font-medium", render: admin => admin.name },
              { id: "fsId", label: "รหัส", className: "font-mono text-xs text-muted", render: admin => admin.fsId },
              { id: "role", label: "สิทธิ์", render: admin => <Chip variant="soft" color={admin.role === "super_admin" ? "accent" : "default"}>{admin.role}</Chip> },
              { id: "createdDate", label: "วันที่เพิ่ม", className: "tabular-nums text-muted", render: admin => admin.createdDate || "-" },
              { id: "actions", label: "จัดการ", hideHeader: true, className: "text-right", render: admin =>
                <Button type="button" size="sm" isDisabled={deletingId !== null} onPress={() => this.setState({ deleteTarget: admin })} variant="danger-soft">
                  {deletingId === admin.idUser ? "กำลังลบ..." : "ลบ"}
                </Button> },
            ]} />
        </Card>
        <Modal
          isOpen={deleteTarget !== null}
          isDismissable={deletingId === null}
          title="ยืนยันการลบสิทธิ์"
          onOpenChange={(isOpen) => { if (!isOpen && deletingId === null) this.setState({ deleteTarget: null }); }}
          footer={<>
            <Button isDisabled={deletingId !== null} onPress={() => this.setState({ deleteTarget: null })}>ยกเลิก</Button>
            <Button isDisabled={deletingId !== null} variant="danger" onPress={() => void this.remove()}>{deletingId !== null ? "กำลังลบ..." : "ลบ"}</Button>
          </>}
        >
          <p>ลบสิทธิ์ admin ของ {deleteTarget?.name} ใช่ไหม?</p>
        </Modal>
      </main>
    );
  }
}
