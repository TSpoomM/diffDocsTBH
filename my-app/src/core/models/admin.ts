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
