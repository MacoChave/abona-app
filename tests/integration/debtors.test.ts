import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDebtorAction, createUserAction, type AddedDebtorResult } from "@/features/users/actions";
import type { Role } from "@/features/users/constants";
import { listDebtorsSchema } from "@/features/users/schemas";
import {
  activateInvitedUser,
  addDebtor,
  createUser,
  listDebtors,
  prepareDebtorInvitation,
  setUserStatus,
  type AddedDebtor,
  type DebtorPage,
  type UserListItem,
} from "@/features/users/service";
import type { ActionResult } from "@/lib/action-result";
import { getUserWithRole, type CurrentUser } from "@/lib/auth/session";
import { UserModel, type UserRecord } from "@/models/user";

vi.mock("next/cache", (): object => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", (): object => ({ getUserWithRole: vi.fn() }));

const ANA: { name: string; username: string } = { name: "Ana López", username: "ana" };

let carlos: UserListItem;
let lucia: UserListItem;

async function createCreditor(name: string, username: string): Promise<UserListItem> {
  const user: UserListItem = await createUser(null, { name, username, roles: ["acreedor"] });
  await activateInvitedUser(user.id);
  return user;
}

function debtorsOf(creditor: UserListItem): Promise<DebtorPage> {
  return listDebtors(creditor.id, listDebtorsSchema.parse({}));
}

beforeEach(async (): Promise<void> => {
  carlos = await createCreditor("Carlos Pérez", "carlos");
  lucia = await createCreditor("Lucía Díaz", "lucia");
});

describe("addDebtor", (): void => {
  it("crea un deudor invitado que solo ve su acreedor", async (): Promise<void> => {
    const { user, isNew }: AddedDebtor = await addDebtor(carlos.id, ANA);
    expect(isNew).toBe(true);
    expect(user).toMatchObject({ roles: ["deudor"], status: "invited" });

    const mine: DebtorPage = await debtorsOf(carlos);
    expect(mine.debtors).toEqual([
      { id: user.id, ...ANA, status: "invited", canInvite: true },
    ]);
    expect((await debtorsOf(lucia)).total).toBe(0);
  });

  it("si el usuario ya existe, pide confirmar antes de vincularlo", async (): Promise<void> => {
    const { user }: AddedDebtor = await addDebtor(carlos.id, ANA);
    const other: { name: string; username: string } = { name: "Otro nombre", username: ANA.username };
    await expect(addDebtor(lucia.id, other)).rejects.toMatchObject({ code: "USERNAME_EXISTS" });
    expect((await debtorsOf(lucia)).total).toBe(0);

    for (let attempt: number = 0; attempt < 2; attempt += 1) {
      const again: AddedDebtor = await addDebtor(lucia.id, { ...other, linkExisting: true });
      expect(again.isNew).toBe(false);
    }
    const saved: UserRecord | null = await UserModel.findById(user.id).lean<UserRecord>();
    expect(saved?.name).toBe("Ana López");
    expect(saved?.creditorIds).toHaveLength(2);
    expect((await debtorsOf(lucia)).debtors[0]).toMatchObject({ canInvite: false });
  });

  it("agrega el rol deudor a otro acreedor sin quitarle el suyo", async (): Promise<void> => {
    const { user }: AddedDebtor = await addDebtor(carlos.id, { name: "Lucía", username: lucia.username, linkExisting: true });
    expect(user.roles).toEqual(["acreedor", "deudor"]);
  });

  it("rechaza agregarse a sí mismo o a alguien desactivado", async (): Promise<void> => {
    await expect(addDebtor(carlos.id, { name: carlos.name, username: carlos.username })).rejects.toMatchObject({ code: "SELF_DEBTOR" });
    await setUserStatus(carlos.id, lucia.id, false);
    await expect(
      addDebtor(carlos.id, { name: "Lucía", username: lucia.username, linkExisting: true }),
    ).rejects.toMatchObject({ code: "DEBTOR_BLOCKED" });
  });
});

describe("prepareDebtorInvitation", (): void => {
  it("solo sirve para quien creó la invitación y mientras no se acepte", async (): Promise<void> => {
    const { user }: AddedDebtor = await addDebtor(carlos.id, ANA);
    await addDebtor(lucia.id, { ...ANA, linkExisting: true });
    await expect(prepareDebtorInvitation(carlos.id, user.id)).resolves.toMatchObject({ id: user.id });
    await expect(prepareDebtorInvitation(lucia.id, user.id)).rejects.toMatchObject({
      code: "INVITATION_UNAVAILABLE",
    });
    await activateInvitedUser(user.id);
    await expect(prepareDebtorInvitation(carlos.id, user.id)).rejects.toMatchObject({
      code: "INVITATION_UNAVAILABLE",
    });
  });
});

describe("permisos de las acciones", (): void => {
  function signInAs(user: UserListItem, roles: Role[]): void {
    vi.mocked(getUserWithRole).mockImplementation(
      async (role: Role): Promise<CurrentUser | null> =>
        roles.includes(role) ? { id: user.id, name: user.name, username: user.username, roles } : null,
    );
  }

  it("un acreedor no puede crear admins ni acreedores", async (): Promise<void> => {
    signInAs(carlos, ["acreedor"]);
    const result: ActionResult<unknown> = await createUserAction({ ...ANA, roles: ["admin"] });
    expect(result.ok).toBe(false);

    const forced: object = { ...ANA, roles: ["admin"] };
    const debtor: ActionResult<AddedDebtorResult> = await createDebtorAction(forced as typeof ANA);
    expect(debtor.ok).toBe(true);
    const saved: UserRecord | null = await UserModel.findOne({ username: ANA.username }).lean<UserRecord>();
    expect(saved?.roles).toEqual(["deudor"]);
  });

  it("un deudor no puede crear usuarios", async (): Promise<void> => {
    signInAs(carlos, ["deudor"]);
    expect((await createDebtorAction(ANA)).ok).toBe(false);
    expect(await UserModel.countDocuments({ username: ANA.username })).toBe(0);
  });

  it("no entrega un enlace si la persona ya tenía usuario", async (): Promise<void> => {
    await addDebtor(lucia.id, ANA);
    signInAs(carlos, ["acreedor"]);
    expect(await createDebtorAction(ANA)).toMatchObject({ ok: false, code: "USERNAME_EXISTS" });
    expect(await createDebtorAction({ ...ANA, linkExisting: true })).toMatchObject({
      ok: true,
      data: { link: null },
    });
  });
});
