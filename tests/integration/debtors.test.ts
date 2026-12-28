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

const ANA: { name: string; email: string } = { name: "Ana López", email: "ana@abona.gt" };

let carlos: UserListItem;
let lucia: UserListItem;

async function createCreditor(name: string, email: string): Promise<UserListItem> {
  const user: UserListItem = await createUser(null, { name, email, roles: ["acreedor"] });
  await activateInvitedUser(user.id);
  return user;
}

function debtorsOf(creditor: UserListItem): Promise<DebtorPage> {
  return listDebtors(creditor.id, listDebtorsSchema.parse({}));
}

beforeEach(async (): Promise<void> => {
  carlos = await createCreditor("Carlos Pérez", "carlos@abona.gt");
  lucia = await createCreditor("Lucía Díaz", "lucia@abona.gt");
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

  it("si el correo ya existe, lo agrega sin cambiar sus datos ni repetirlo", async (): Promise<void> => {
    const { user }: AddedDebtor = await addDebtor(carlos.id, ANA);
    for (let attempt: number = 0; attempt < 2; attempt += 1) {
      const again: AddedDebtor = await addDebtor(lucia.id, { name: "Otro nombre", email: ANA.email });
      expect(again.isNew).toBe(false);
    }
    const saved: UserRecord | null = await UserModel.findById(user.id).lean<UserRecord>();
    expect(saved?.name).toBe("Ana López");
    expect(saved?.creditorIds).toHaveLength(2);
    expect((await debtorsOf(lucia)).debtors[0]).toMatchObject({ canInvite: false });
  });

  it("agrega el rol deudor a otro acreedor sin quitarle el suyo", async (): Promise<void> => {
    const { user }: AddedDebtor = await addDebtor(carlos.id, { name: "Lucía", email: lucia.email });
    expect(user.roles).toEqual(["acreedor", "deudor"]);
  });

  it("rechaza agregarse a sí mismo o a alguien desactivado", async (): Promise<void> => {
    await expect(addDebtor(carlos.id, { name: carlos.name, email: carlos.email })).rejects.toMatchObject({ code: "SELF_DEBTOR" });
    await setUserStatus(carlos.id, lucia.id, false);
    await expect(
      addDebtor(carlos.id, { name: "Lucía", email: lucia.email }),
    ).rejects.toMatchObject({ code: "DEBTOR_BLOCKED" });
  });
});

describe("prepareDebtorInvitation", (): void => {
  it("solo sirve para quien creó la invitación y mientras no se acepte", async (): Promise<void> => {
    const { user }: AddedDebtor = await addDebtor(carlos.id, ANA);
    await addDebtor(lucia.id, ANA);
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
        roles.includes(role) ? { id: user.id, name: user.name, email: user.email, roles } : null,
    );
  }

  it("un acreedor no puede crear admins ni acreedores", async (): Promise<void> => {
    signInAs(carlos, ["acreedor"]);
    const result: ActionResult<unknown> = await createUserAction({ ...ANA, roles: ["admin"] });
    expect(result.ok).toBe(false);

    const forced: object = { ...ANA, roles: ["admin"] };
    const debtor: ActionResult<AddedDebtorResult> = await createDebtorAction(forced as typeof ANA);
    expect(debtor.ok).toBe(true);
    const saved: UserRecord | null = await UserModel.findOne({ email: ANA.email }).lean<UserRecord>();
    expect(saved?.roles).toEqual(["deudor"]);
  });

  it("un deudor no puede crear usuarios", async (): Promise<void> => {
    signInAs(carlos, ["deudor"]);
    expect((await createDebtorAction(ANA)).ok).toBe(false);
    expect(await UserModel.countDocuments({ email: ANA.email })).toBe(0);
  });

  it("no entrega un enlace si la persona ya tenía usuario", async (): Promise<void> => {
    await addDebtor(lucia.id, ANA);
    signInAs(carlos, ["acreedor"]);
    expect(await createDebtorAction(ANA)).toMatchObject({ ok: true, data: { link: null } });
  });
});
