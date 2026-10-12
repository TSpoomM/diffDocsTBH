"use client";

import { Component, type FormEvent } from "react";
import { Alert, Autocomplete, Button, Card, Modal, Select } from "@/components/ui";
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
  error: string;
  message: string;
};

export default class AdminsPage extends Component<object, AdminPageState> {
  state: AdminPageState = {
    admins: [], employees: [], checkingAccess: true, isSuperAdmin: false,
    loading: false, saving: false, deletingId: null, selectedFsId: "",
    role: "admin", error: "", message: "", deleteTarget: null,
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
    this.setState({ loading: true, error: "" });
    try {
      const [admins, employees] = await Promise.all([
        adminApiService.list(), adminApiService.listEmployees(),
      ]);
      this.setState({ admins, employees, loading: false });
    } catch (error) {
      this.setState({ error: error instanceof Error ? error.message : "โหลดข้อมูลไม่สำเร็จ", loading: false });
    }
  };

  private submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { selectedFsId, role, saving } = this.state;
    if (saving || !selectedFsId) return;
    this.setState({ saving: true, error: "", message: "" });
    try {
      await adminApiService.save(selectedFsId, role);
      this.setState({ selectedFsId: "", role: "admin", saving: false, message: "บันทึก admin เรียบร้อยแล้ว" });
      await this.refresh();
    } catch (error) {
      this.setState({ saving: false, error: error instanceof Error ? error.message : "บันทึกไม่สำเร็จ" });
    }
  };

  private remove = async () => {
    const admin = this.state.deleteTarget;
    if (!admin || this.state.deletingId !== null) return;
    this.setState({ deletingId: admin.idUser, error: "", message: "" });
    try {
      await adminApiService.remove(admin.idUser);
      this.setState({ deletingId: null, deleteTarget: null, message: "ลบ admin เรียบร้อยแล้ว" });
      await this.refresh();
    } catch (error) {
      this.setState({ deletingId: null, error: error instanceof Error ? error.message : "ลบไม่สำเร็จ" });
    }
  };

  render() {
    const { admins, employees, checkingAccess, isSuperAdmin, loading, saving, deletingId, deleteTarget, selectedFsId, role, error, message } = this.state;
    if (checkingAccess) return <main className="mx-auto max-w-6xl p-6">กำลังตรวจสอบสิทธิ์...</main>;
    if (!isSuperAdmin) return <main className="mx-auto max-w-6xl p-6">เฉพาะ Super Admin เท่านั้น</main>;

    return (
      <main className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6">
        <header className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold">จัดการสิทธิ์ Admin</h1>
          <Button type="button" onPress={() => void this.refresh()} isDisabled={loading} variant="outline">รีเฟรช</Button>
        </header>
        {error && <Alert status="danger">{error}</Alert>}
        {message && <Alert status="success">{message}</Alert>}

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

        <Card className="overflow-x-auto" contentClassName="!p-0">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-secondary"><tr><th className="p-4">พนักงาน</th><th className="p-4">รหัส</th><th className="p-4">สิทธิ์</th><th className="p-4">วันที่เพิ่ม</th><th className="p-4">จัดการ</th></tr></thead>
            <tbody>
              {loading ? <tr><td className="p-4" colSpan={5}>กำลังโหลด...</td></tr> : admins.length === 0 ? <tr><td className="p-4" colSpan={5}>ไม่พบรายชื่อ admin</td></tr> : admins.map((admin) => (
                <tr key={admin.idUser} className="border-t border-separator">
                  <td className="p-4">{admin.name}</td><td className="p-4">{admin.fsId}</td><td className="p-4">{admin.role}</td><td className="p-4">{admin.createdDate || "-"}</td>
                  <td className="p-4"><Button type="button" isDisabled={deletingId !== null} onPress={() => this.setState({ deleteTarget: admin })} variant="danger">{deletingId === admin.idUser ? "กำลังลบ..." : "ลบ"}</Button></td>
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
