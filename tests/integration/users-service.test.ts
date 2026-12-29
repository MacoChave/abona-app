import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { listAuditEntries, type AuditEntry } from "@/features/audit/service";
import { listUsersSchema } from "@/features/users/schemas";
import {
  activateInvitedUser,
  createUser,
  listUsers,
  prepareAccessReset,
  setUserStatus,
  updateUser,
  USERS_PAGE_SIZE,
  type UserListItem,
  type UserPage,
} from "@/features/users/service";
import { AuditLogModel } from "@/models/audit-log";
import { UserModel } from "@/models/user";

let admin: UserListItem;

beforeEach(async (): Promise<void> => {
  admin = await createUser(null, { name: "Marta Admin", username: "marta", roles: ["admin"] });
  await activateInvitedUser(admin.id);
});

function inviteAna(): Promise<UserListItem> {
  return createUser(admin.id, {
    name: "Ana López",
    username: "ana",
    email: "ana@abona.gt",
    phone: "5555 1234",
    roles: ["deudor"],
  });
}

async function auditActions(): Promise<string[]> {
  const { entries }: { entries: AuditEntry[] } = await listAuditEntries(1);
  return entries.map((entry: AuditEntry): string => entry.action);
}

describe("createUser", (): void => {
  it("crea a la persona como invitada y lo anota en la bitácora", async (): Promise<void> => {
    const ana: UserListItem = await inviteAna();
    expect(ana.status).toBe("invited");

    const { entries }: { entries: AuditEntry[] } = await listAuditEntries(1);
    expect(entries[0]).toMatchObject({
      action: "user.invited",
      actorName: "Marta Admin",
      targetName: "Ana López",
    });
  });

  it("rechaza un usuario o correo repetido sin dejar rastro en la bitácora", async (): Promise<void> => {
    await inviteAna();
    const before: number = await AuditLogModel.countDocuments();
    await expect(inviteAna()).rejects.toMatchObject({ code: "USERNAME_TAKEN" });
    await expect(
      createUser(admin.id, { name: "Otra", username: "otra", email: "ana@abona.gt", roles: ["deudor"] }),
    ).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
    expect(await AuditLogModel.countDocuments()).toBe(before);
  });
});

describe("sin correo", (): void => {
  it("admite varias personas sin correo y no expone el marcador", async (): Promise<void> => {
    for (const username of ["sin1", "sin2"]) {
      const user: UserListItem = await createUser(admin.id, { name: "Sin Correo", username, roles: ["deudor"] });
      expect(user.email).toBeNull();
    }
    expect((await listUsers(listUsersSchema.parse({ q: "invalid" }))).total).toBe(0);
  });

  it("permite quitar y poner el correo al editar", async (): Promise<void> => {
    const ana: UserListItem = await inviteAna();
    const base: { id: string; name: string; phone: string; roles: UserListItem["roles"] } = {
      id: ana.id,
      name: ana.name,
      phone: "5555 1234",
      roles: ana.roles,
    };
    expect((await updateUser(admin.id, { ...base, email: undefined })).email).toBeNull();
    expect((await updateUser(admin.id, { ...base, email: "nueva@abona.gt" })).email).toBe("nueva@abona.gt");
  });
});

describe("updateUser", (): void => {
  it("guarda los cambios y anota solo los campos modificados", async (): Promise<void> => {
    const ana: UserListItem = await inviteAna();
    await updateUser(admin.id, {
      id: ana.id,
      name: "Ana López",
      email: "ana@abona.gt",
      phone: undefined,
      roles: ["acreedor", "deudor"],
    });

    const saved: UserPage = await listUsers(listUsersSchema.parse({ q: "ana@" }));
    expect(saved.users[0]).toMatchObject({ phone: null, roles: ["acreedor", "deudor"] });
    const { entries }: { entries: AuditEntry[] } = await listAuditEntries(1);
    expect(entries[0]?.changedFields).toEqual(["phone", "roles"]);
  });

  it("no anota nada si no hubo cambios", async (): Promise<void> => {
    const ana: UserListItem = await inviteAna();
    await updateUser(admin.id, {
      id: ana.id,
      name: ana.name,
      email: "ana@abona.gt",
      phone: "5555 1234",
      roles: ana.roles,
    });
    expect(await auditActions()).not.toContain("user.updated");
  });

  it("impide que un admin se quite su propio rol", async (): Promise<void> => {
    await expect(
      updateUser(admin.id, {
        id: admin.id,
        name: "Marta",
        email: undefined,
        phone: undefined,
        roles: ["deudor"],
      }),
    ).rejects.toMatchObject({ code: "SELF_DEMOTE" });
  });

  it("falla si el usuario no existe", async (): Promise<void> => {
    await expect(
      updateUser(admin.id, {
        id: "0".repeat(24),
        name: "Nadie",
        email: undefined,
        phone: undefined,
        roles: ["deudor"],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("setUserStatus", (): void => {
  it("impide que un admin se desactive", async (): Promise<void> => {
    await expect(setUserStatus(admin.id, admin.id, false)).rejects.toMatchObject({
      code: "SELF_DISABLE",
    });
  });

  it("al reactivar a quien nunca entró, vuelve a quedar invitado", async (): Promise<void> => {
    const ana: UserListItem = await inviteAna();
    expect((await setUserStatus(admin.id, ana.id, false)).status).toBe("disabled");
    expect((await setUserStatus(admin.id, ana.id, true)).status).toBe("invited");
    expect((await auditActions()).slice(0, 2)).toEqual(["user.enabled", "user.disabled"]);
  });

  it("repetir la misma acción no duplica la bitácora", async (): Promise<void> => {
    const ana: UserListItem = await inviteAna();
    await setUserStatus(admin.id, ana.id, false);
    await setUserStatus(admin.id, ana.id, false);
    const disabled: string[] = (await auditActions()).filter(
      (action: string): boolean => action === "user.disabled",
    );
    expect(disabled).toHaveLength(1);
  });

  it("no genera enlaces para un usuario desactivado", async (): Promise<void> => {
    const ana: UserListItem = await inviteAna();
    await setUserStatus(admin.id, ana.id, false);
    await expect(prepareAccessReset(admin.id, ana.id)).rejects.toMatchObject({
      code: "USER_DISABLED",
    });
  });
});

describe("listUsers", (): void => {
  it("busca sin tildes y combina filtros de rol y estado", async (): Promise<void> => {
    await inviteAna();
    const byName: UserPage = await listUsers(listUsersSchema.parse({ q: "lopez" }));
    expect(byName.users.map((user: UserListItem): string => user.username)).toEqual(["ana"]);

    const none: UserPage = await listUsers(listUsersSchema.parse({ q: "lopez", estado: "active" }));
    expect(none.total).toBe(0);
    const admins: UserPage = await listUsers(listUsersSchema.parse({ rol: "admin" }));
    expect(admins.users.map((user: UserListItem): string => user.id)).toEqual([admin.id]);
  });

  it("pagina y corrige una página fuera de rango", async (): Promise<void> => {
    await UserModel.insertMany(
      Array.from({ length: USERS_PAGE_SIZE + 1 }, (_: unknown, index: number): object => ({
        name: `Persona ${index}`,
        username: `persona${index}`,
        email: `persona${index}@abona.gt`,
        roles: ["deudor"],
      })),
    );
    const last: UserPage = await listUsers(listUsersSchema.parse({ pagina: "99" }));
    expect(last).toMatchObject({ page: 2, pageCount: 2, total: USERS_PAGE_SIZE + 2 });
    expect(last.users).toHaveLength(2);
  });
});

describe("índices", (): void => {
  it("el usuario es único en la base", async (): Promise<void> => {
    await UserModel.init();
    const indexes: { key: object; unique?: boolean }[] = await mongoose.connection
      .collection("users")
      .indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { username: 1 }, unique: true }));
  });

  it("el correo es único en la base", async (): Promise<void> => {
    const indexes: { key: object; unique?: boolean }[] = await mongoose.connection
      .collection("users")
      .indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { email: 1 }, unique: true }));
  });
});
