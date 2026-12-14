import type { AdminRole } from "./database";

export type { AdminRole };

export type AdminUser = {
  idUser: number;
  fsId: string;
  name: string;
  role: AdminRole;
  createdDate: string | null;
};

export type EmployeeOption = { fsId: string; name: string };

/**
 * One role change from the action log: who changed whose role, to what, and from what. `role` null means the
 * person went back to an ordinary user; `previous` is undefined for changes logged before it was recorded.
 */
export type RoleChange = {
  id: number;
  date: string;
  actorId: string;
  actorName: string;
  fsId: string;
  role: AdminRole | null;
  previous?: AdminRole | null;
};
