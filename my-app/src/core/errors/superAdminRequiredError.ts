export class SuperAdminRequiredError extends Error {
  constructor() {
    super("สิทธิ์ Super Admin ของคุณเปลี่ยนไป กรุณาโหลดหน้าใหม่");
  }
}
