"use client";

import { Component, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import { Autocomplete, Button, Card, Chip, Modal, Select, Toast } from "@/components/ui";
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
    if (checkingAccess) return <main className="mx-auto max-w-5xl px-4 py-10 text-sm text-muted sm:px-6">กำลังตรวจสอบสิทธิ์...</main>;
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
          <form onSubmit={this.submit} className="grid gap-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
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
            <Button type="submit" isDisabled={saving || !selectedFsId} variant="primary">{saving ? "กำลังบันทึก..." : "บันทึก"}</Button>
          </form>
        </Card>

        <Card className="overflow-x-auto !p-0" contentClassName="!p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-separator bg-surface-secondary/60 text-xs font-medium text-muted"><tr><th className="px-4 py-2.5 font-medium">พนักงาน</th><th className="px-4 py-2.5 font-medium">รหัส</th><th className="px-4 py-2.5 font-medium">สิทธิ์</th><th className="px-4 py-2.5 font-medium">วันที่เพิ่ม</th><th className="px-4 py-2.5"><span className="sr-only">จัดการ</span></th></tr></thead>
            <tbody>
              {loading ? <tr><td className="px-4 py-8 text-center text-muted" colSpan={5}>กำลังโหลด...</td></tr> : admins.length === 0 ? <tr><td className="px-4 py-8 text-center text-muted" colSpan={5}>ไม่พบรายชื่อ admin</td></tr> : admins.map((admin) => (
                <tr key={admin.idUser} className="border-t border-separator transition-colors first:border-t-0 hover:bg-surface-secondary/50">
                  <td className="px-4 py-3 font-medium">{admin.name}</td><td className="px-4 py-3 font-mono text-xs text-muted">{admin.fsId}</td>
                  <td className="px-4 py-3"><Chip variant="soft" color={admin.role === "super_admin" ? "accent" : "default"}>{admin.role}</Chip></td>
                  <td className="px-4 py-3 tabular-nums text-muted">{admin.createdDate || "-"}</td>
                  <td className="px-4 py-3 text-right"><Button type="button" size="sm" isDisabled={deletingId !== null} onPress={() => this.setState({ deleteTarget: admin })} variant="danger-soft">{deletingId === admin.idUser ? "กำลังลบ..." : "ลบ"}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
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
