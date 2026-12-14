/** A Super Admin changing or removing their own role: another Super Admin must do it, so no one locks themselves out. */
export class SelfRoleChangeError extends Error {
  constructor() {
    super("เปลี่ยนหรือลบสิทธิ์ของตัวเองไม่ได้ ให้ Super Admin คนอื่นทำแทน");
  }
}
