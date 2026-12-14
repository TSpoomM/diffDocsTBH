import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminRepository } from "./admin.repository";
import { LastSuperAdminError } from "@/core/errors/lastSuperAdminError";
import { SuperAdminRequiredError } from "@/core/errors/superAdminRequiredError";
import { SelfRoleChangeError } from "@/core/errors/selfRoleChangeError";

const { getConnection } = vi.hoisted(() => ({ getConnection: vi.fn() }));
vi.mock("@/lib/server/db", () => ({ pool: { getConnection } }));

const admin = {
  idUser: 1, fs_id: "101", emp_name: "Admin", role: "super_admin", createdDate: "2026-01-01",
};

describe("AdminRepository privilege changes", () => {
  const repository = new AdminRepository();
  let superIds: number[];
  let failAudit: boolean;
  let connection: {
    beginTransaction: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
    execute: ReturnType<typeof vi.fn>;
    commit: ReturnType<typeof vi.fn>;
    rollback: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    superIds = [1];
    failAudit = false;
    connection = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      query: vi.fn(async (sql: string) => [sql.startsWith("SELECT idUser, fs_id FROM tb_admin")
        ? superIds.map((idUser) => ({ idUser, fs_id: String(idUser + 100) })) : [admin]]),
      execute: vi.fn(async (sql: string) => {
        if (failAudit && sql.startsWith("INSERT INTO tb_action_log")) throw new Error("audit unavailable");
        return [{ insertId: 2 }];
      }),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
    };
    getConnection.mockResolvedValue(connection);
  });

  it("refuses to demote the last Super Admin", async () => {
    await expect(repository.upsert({ fsId: "101", role: "admin" }, "101"))
      .rejects.toBeInstanceOf(LastSuperAdminError);
    expect(connection.execute).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledOnce();
  });

  it("refuses to delete the last Super Admin", async () => {
    await expect(repository.deleteById(1, "101")).rejects.toBeInstanceOf(LastSuperAdminError);
    expect(connection.execute).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledOnce();
  });

  it("refuses an in-flight change after the actor loses Super Admin access", async () => {
    superIds = [1];
    await expect(repository.upsert({ fsId: "103", role: "super_admin" }, "102"))
      .rejects.toBeInstanceOf(SuperAdminRequiredError);
    expect(connection.execute).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledOnce();
  });

  it("refuses a Super Admin changing or removing their own role", async () => {
    superIds = [1, 2];
    await expect(repository.upsert({ fsId: "101", role: "admin" }, "101")).rejects.toBeInstanceOf(SelfRoleChangeError);
    await expect(repository.deleteById(1, "101")).rejects.toBeInstanceOf(SelfRoleChangeError);
    expect(connection.execute).not.toHaveBeenCalled();
  });

  it("rolls back a privilege change when the audit write fails", async () => {
    superIds = [1, 2];
    failAudit = true;
    await expect(repository.deleteById(1, "102")).rejects.toThrow("audit unavailable");
    expect(connection.execute).toHaveBeenCalledWith("DELETE FROM tb_admin WHERE idUser = ?", [1]);
    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledOnce();
  });

  it("commits the change and audit write together", async () => {
    superIds = [1, 2];
    await expect(repository.upsert({ fsId: "101", role: "admin" }, "102"))
      .resolves.toMatchObject({ fsId: "101", role: "admin" });
    expect(connection.execute).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO tb_action_log"),
      ["102", expect.stringContaining("101 (admin) เดิม: super_admin")],
    );
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.rollback).not.toHaveBeenCalled();
  });
});
