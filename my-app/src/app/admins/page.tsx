"use client";

import { Component, type FormEvent } from "react";
import { History, RefreshCw, ShieldUser } from "lucide-react";
import { Autocomplete, Button, Card, Chip, EmptyState, Form, Modal, SearchField, SegmentedControl, Select, Spinner, Table, Toast } from "@/components/ui";
import { adminApiService } from "@/core/services/client/admin-api.service";
import { sessionApiService } from "@/core/services/client/session-api.service";
import type { AdminRole, AdminUser, EmployeeOption, RoleChange } from "@/core/models/admin";

/** A role as the page shows it: "user" is everyone without a row in tb_admin. */
type ShownRole = AdminRole | "user";
type RoleFilter = "all" | AdminRole;

/** What each role may do, as the APIs enforce it today. */
const ROLES: { id: ShownRole; label: string; color: "default" | "accent" | "success"; can: string[] }[] = [
  { id: "user", label: "ผู้ใช้ทั่วไป", color: "default", can: [
    "ตรวจ SI กับ BL", "แจ้งว่าระบบอ่านผิด", "ดูแม่แบบสายเรือและชุดกฎ"] },
  { id: "admin", label: "Admin", color: "success", can: [
    "ทุกอย่างของผู้ใช้ทั่วไป", "สอนและแก้แม่แบบสายเรือ", "บันทึก/ลบชุดกฎ และเช็กลิสต์ลูกค้า", "ดูรายงานระบบพลาด และ Action Log"] },
  { id: "super_admin", label: "Super Admin", color: "accent", can: [
    "ทุกอย่างของ Admin", "ให้หรือเอาสิทธิ์ออก (หน้านี้)"] },
];

const ROLE_OPTIONS = ROLES.filter(role => role.id !== "user").map(role => ({ id: role.id, label: role.label }));

/** A change waiting for the confirm dialog: a new role, or null to take the role away. */
type Pending = { admin: AdminUser; role: AdminRole | null };

type AdminPageState = {
  admins: AdminUser[];
  employees: EmployeeOption[];
  history: RoleChange[];
  checkingAccess: boolean;
  isSuperAdmin: boolean;
  /** The signed-in person's employee id: their own row cannot be changed here. */
  selfId: string;
  loading: boolean;
  saving: boolean;
  /** The row being changed or removed. */
  busyId: number | null;
  pending: Pending | null;
  selectedFsId: string;
  role: AdminRole;
  search: string;
  filter: RoleFilter;
};

/** Super Admins give and take roles here: who has which, what each role may do, and who changed what. */
export default class AdminsPage extends Component<object, AdminPageState> {
  state: AdminPageState = {
    admins: [], employees: [], history: [], checkingAccess: true, isSuperAdmin: false, selfId: "",
    loading: false, saving: false, busyId: null, pending: null, selectedFsId: "",
    role: "admin", search: "", filter: "all",
  };

  componentDidMount() {
    void this.initialize();
  }

  private async initialize() {
    const [isSuperAdmin, selfId] = await Promise.all([sessionApiService.isSuperAdmin(), sessionApiService.employeeId()]);
    this.setState({ isSuperAdmin, selfId, checkingAccess: false });
    if (isSuperAdmin) void this.refresh();
  }

  private refresh = async () => {
    this.setState({ loading: true });
    try {
      const [admins, employees, history] = await Promise.all([
        adminApiService.list(), adminApiService.listEmployees(),
        // The history is extra: the page still works without it.
        adminApiService.history().catch(() => [] as RoleChange[]),
      ]);
      this.setState({ admins, employees, history, loading: false });
    } catch (error) {
      this.setState({ loading: false });
      Toast.error(error, "โหลดรายชื่อสิทธิ์ไม่สำเร็จ");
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
      Toast.success(`ให้สิทธิ์ ${AdminsPage.roleLabel(role)} เรียบร้อยแล้ว`);
      await this.refresh();
    } catch (error) {
      this.setState({ saving: false });
      Toast.error(error, "ให้สิทธิ์ไม่สำเร็จ");
    }
  };

  private confirm = async () => {
    const { pending, busyId } = this.state;
    if (!pending || busyId !== null) return;
    const { admin, role } = pending;
    this.setState({ busyId: admin.idUser });
    try {
      if (role) await adminApiService.save(admin.fsId, role);
      else await adminApiService.remove(admin.idUser);
      this.setState({ busyId: null, pending: null });
      Toast.success(role ? `เปลี่ยน ${admin.name} เป็น ${AdminsPage.roleLabel(role)} แล้ว` : `เอาสิทธิ์ของ ${admin.name} ออกแล้ว`);
      await this.refresh();
    } catch (error) {
      this.setState({ busyId: null });
      Toast.error(error, role ? "เปลี่ยนสิทธิ์ไม่สำเร็จ" : "เอาสิทธิ์ออกไม่สำเร็จ");
    }
  };

  private static roleLabel(role: ShownRole | null | undefined) {
    return ROLES.find(item => item.id === (role ?? "user"))?.label ?? String(role);
  }

  private isSelf(fsId: string) {
    return Boolean(this.state.selfId) && fsId.trim() === this.state.selfId;
  }

  private shown(): AdminUser[] {
    const { admins, search, filter } = this.state;
    const words = search.trim().toLowerCase();
    return admins.filter(admin => (filter === "all" || admin.role === filter)
      && (!words || `${admin.name} ${admin.fsId}`.toLowerCase().includes(words)));
  }

  /** A person's name from the role list or the employee list, else their id. */
  private nameOf(fsId: string) {
    return this.state.admins.find(admin => admin.fsId === fsId)?.name
      ?? this.state.employees.find(employee => employee.fsId === fsId)?.name ?? fsId;
  }

  private static when(date: string) {
    const parsed = new Date(date);
    return Number.isNaN(parsed.getTime()) ? date
      : parsed.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
  }

  private renderRoles() {
    const { admins } = this.state;
    return (
      <section className="grid gap-3 sm:grid-cols-3" aria-label="สิทธิ์แต่ละระดับ">
        {ROLES.map(role => (
          <Card key={role.id}>
            <div className="flex items-center justify-between gap-2">
              <Chip variant="soft" color={role.color}>{role.label}</Chip>
              {role.id !== "user" ? <span className="text-sm tabular-nums text-muted">{admins.filter(admin => admin.role === role.id).length} คน</span> : null}
            </div>
            <ul className="mt-3 grid gap-1 text-sm text-muted">
              {role.can.map(item => <li key={item}>• {item}</li>)}
            </ul>
          </Card>
        ))}
      </section>
    );
  }

  private renderGrant() {
    const { employees, admins, saving, selectedFsId, role } = this.state;
    const taken = new Set(admins.map(admin => admin.fsId));
    return (
      <Card title="ให้สิทธิ์พนักงาน" description="คนที่มีสิทธิ์อยู่แล้ว เปลี่ยนได้ในตารางด้านล่าง">
        <Form onSubmit={this.submit} className="grid gap-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
          <Autocomplete
            isRequired
            isDisabled={saving}
            label="พนักงาน"
            placeholder="เลือกพนักงาน"
            searchPlaceholder="ค้นหาชื่อหรือรหัส"
            value={selectedFsId || null}
            options={employees.filter(employee => !taken.has(employee.fsId))
              .map(employee => ({ id: employee.fsId, label: `${employee.name} (${employee.fsId})` }))}
            onChange={(key) => this.setState({ selectedFsId: key === null ? "" : String(key) })}
          />
          <Select
            isDisabled={saving}
            label="สิทธิ์"
            value={role}
            options={ROLE_OPTIONS}
            onSelectionChange={(key) => { if (key === "admin" || key === "super_admin") this.setState({ role: key }); }}
          />
          <Button type="submit" isDisabled={!selectedFsId} isPending={saving} variant="primary">{saving ? <><Spinner size="sm" /> กำลังบันทึก...</> : "ให้สิทธิ์"}</Button>
        </Form>
      </Card>
    );
  }

  private renderTable() {
    const { loading, busyId, search, filter, admins } = this.state;
    const rows = this.shown();
    return (
      <Card className="overflow-hidden !p-0" contentClassName="!p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-separator p-3">
          <SearchField className="min-w-48 flex-1" label="ค้นหาคนที่มีสิทธิ์" placeholder="ค้นหาชื่อหรือรหัส"
            value={search} onChange={value => this.setState({ search: value })} />
          <SegmentedControl<RoleFilter> aria-label="กรองตามสิทธิ์" className="w-auto" value={filter}
            onChange={value => this.setState({ filter: value })}
            options={[{ id: "all", label: "ทั้งหมด" }, ...ROLE_OPTIONS.map(option => ({ id: option.id as AdminRole, label: option.label }))]} />
        </div>
        <Table<AdminUser> aria-label="คนที่มีสิทธิ์" items={loading ? [] : rows} getKey={admin => admin.idUser}
          emptyContent={loading ? <div className="flex justify-center py-8"><Spinner label="กำลังโหลด..." /></div>
            : <EmptyState icon={<ShieldUser size={20} strokeWidth={1.75} />}
              title={admins.length ? "ไม่พบคนที่ตรงกับคำค้น" : "ยังไม่มีใครมีสิทธิ์"}
              description={admins.length ? "ลองเปลี่ยนคำค้นหรือตัวกรอง" : "ให้สิทธิ์พนักงานจากฟอร์มด้านบน"} />}
          columns={[
            { id: "name", label: "พนักงาน", isRowHeader: true, className: "font-medium", render: admin =>
              <span className="flex items-center gap-2">{admin.name}{this.isSelf(admin.fsId) ? <Chip variant="soft">คุณ</Chip> : null}</span> },
            { id: "fsId", label: "รหัส", className: "font-mono text-xs text-muted", render: admin => admin.fsId },
            { id: "role", label: "สิทธิ์", render: admin => this.isSelf(admin.fsId)
              ? <Chip variant="soft" color={admin.role === "super_admin" ? "accent" : "success"}>{AdminsPage.roleLabel(admin.role)}</Chip>
              : <Select aria-label={`สิทธิ์ของ ${admin.name}`} className="w-40" value={admin.role} options={ROLE_OPTIONS}
                isDisabled={busyId !== null}
                onSelectionChange={key => {
                  if ((key === "admin" || key === "super_admin") && key !== admin.role) this.setState({ pending: { admin, role: key } });
                }} /> },
            { id: "createdDate", label: "วันที่ให้สิทธิ์", className: "tabular-nums text-muted", render: admin => admin.createdDate || "-" },
            { id: "actions", label: "จัดการ", hideHeader: true, className: "text-right", render: admin => this.isSelf(admin.fsId)
              ? <span className="text-xs text-muted">แก้สิทธิ์ตัวเองไม่ได้</span>
              : <Button type="button" size="sm" isDisabled={busyId !== null} variant="danger-soft"
                onPress={() => this.setState({ pending: { admin, role: null } })}>
                {busyId === admin.idUser ? "กำลังบันทึก..." : "เอาสิทธิ์ออก"}
              </Button> },
          ]} />
      </Card>
    );
  }

  private describe(change: RoleChange) {
    const who = this.nameOf(change.fsId);
    const from = change.previous !== undefined ? ` (เดิม ${AdminsPage.roleLabel(change.previous)})` : "";
    return change.role
      ? <>ตั้ง <b>{who}</b> เป็น {AdminsPage.roleLabel(change.role)}{from}</>
      : <>เอาสิทธิ์ของ <b>{who}</b> ออก{from}</>;
  }

  private renderHistory() {
    const { history, loading } = this.state;
    return (
      <Card title={<span className="flex items-center gap-2"><History size={16} aria-hidden="true" /> ประวัติการเปลี่ยนสิทธิ์</span>}
        description="50 ครั้งล่าสุด">
        {history.length === 0
          ? <p className="text-sm text-muted">{loading ? "กำลังโหลด..." : "ยังไม่มีการเปลี่ยนสิทธิ์"}</p>
          : <ul className="grid gap-2 text-sm">
            {history.map(change => (
              <li key={change.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-separator pb-2 last:border-0 last:pb-0">
                <span>{this.describe(change)}</span>
                <span className="text-xs text-muted">โดย {change.actorName} · <span className="tabular-nums">{AdminsPage.when(change.date)}</span></span>
              </li>
            ))}
          </ul>}
      </Card>
    );
  }

  private renderConfirm() {
    const { pending, busyId } = this.state;
    const promote = pending?.role === "super_admin";
    return (
      <Modal
        isOpen={pending !== null}
        isDismissable={busyId === null}
        title={pending?.role ? "ยืนยันการเปลี่ยนสิทธิ์" : "ยืนยันการเอาสิทธิ์ออก"}
        onOpenChange={(isOpen) => { if (!isOpen && busyId === null) this.setState({ pending: null }); }}
        footer={<>
          <Button isDisabled={busyId !== null} onPress={() => this.setState({ pending: null })}>ยกเลิก</Button>
          <Button isDisabled={busyId !== null} variant={pending?.role ? "primary" : "danger"} onPress={() => void this.confirm()}>
            {busyId !== null ? "กำลังบันทึก..." : pending?.role ? "เปลี่ยนสิทธิ์" : "เอาสิทธิ์ออก"}
          </Button>
        </>}
      >
        {pending ? <div className="grid gap-2">
          <p>{pending.role
            ? <>เปลี่ยน <b>{pending.admin.name}</b> จาก {AdminsPage.roleLabel(pending.admin.role)} เป็น <b>{AdminsPage.roleLabel(pending.role)}</b> ใช่ไหม?</>
            : <>เอาสิทธิ์ {AdminsPage.roleLabel(pending.admin.role)} ของ <b>{pending.admin.name}</b> ออก ให้เหลือเป็นผู้ใช้ทั่วไป ใช่ไหม?</>}</p>
          {promote ? <p className="text-sm text-muted">Super Admin ให้หรือเอาสิทธิ์ของคนอื่นออกได้ รวมถึงของคุณด้วย</p> : null}
        </div> : null}
      </Modal>
    );
  }

  render() {
    const { checkingAccess, isSuperAdmin, loading } = this.state;
    if (checkingAccess) return <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6"><Spinner label="กำลังตรวจสอบสิทธิ์..." /></main>;
    if (!isSuperAdmin) return <main className="mx-auto max-w-5xl px-4 py-10 text-sm text-muted sm:px-6">เฉพาะ Super Admin เท่านั้น</main>;

    return (
      <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 pb-12 pt-10 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="page-title">จัดการ role</h1>
            <p className="page-subtitle">ใครมีสิทธิ์อะไรในระบบ ให้สิทธิ์ เปลี่ยน หรือเอาออกได้ที่นี่ ทุกการเปลี่ยนจะถูกบันทึกไว้</p>
          </div>
          <Button type="button" size="sm" onPress={() => void this.refresh()} isDisabled={loading} variant="outline">
            <RefreshCw size={14} aria-hidden="true" className={loading ? "animate-spin" : ""} /> รีเฟรช
          </Button>
        </header>
        {this.renderRoles()}
        {this.renderGrant()}
        {this.renderTable()}
        {this.renderHistory()}
        {this.renderConfirm()}
      </main>
    );
  }
}
