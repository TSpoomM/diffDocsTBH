export class LastSuperAdminError extends Error {
  constructor() {
    super("ไม่สามารถลบหรือลดสิทธิ์ Super Admin คนสุดท้ายได้");
  }
}
