import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/cron/charges/route";
import { createAccountAction } from "@/features/accounts/actions";
import { generateMonthlyCharges, type MonthlyRunResult } from "@/features/accounts/charges";
import { MAX_PAST_MONTHS } from "@/features/accounts/constants";
import { approvedTotals } from "@/features/accounts/payments";
import {
  getAccountDetail,
  listAccounts,
  type AccountDetail,
  type ChargeGroupView,
  type InstallmentView,
  type ParticipantView,
} from "@/features/accounts/queries";
import {
  createAccountSchema,
  listAccountsSchema,
  updateSharingSchema,
  type CreateAccountInput,
  type LoanInput,
  type SharingInput,
} from "@/features/accounts/schemas";
import {
  addLoan,
  archiveAccount,
  changePlan,
  createAccount,
  createCharge,
  deleteAccount,
  removeLoan,
  restoreAccount,
  updateAccount,
  updateSharing,
  voidCharge,
} from "@/features/accounts/service";
import { listAuditEntries } from "@/features/audit/service";
import {
  activateInvitedUser,
  addDebtor,
  createUser,
  setUserStatus,
  type AddedDebtor,
  type UserListItem,
} from "@/features/users/service";
import { getUserWithRole } from "@/lib/auth/session";
import { addDays, addMonths, dateInPeriod, periodOf, toIsoDate, type IsoDate, type Period } from "@/lib/dates";
import { ChargeModel } from "@/models/charge";
import type { Types } from "mongoose";

vi.mock("next/cache", (): object => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth/session", (): object => ({ getUserWithRole: vi.fn() }));
vi.mock("@/features/accounts/payments", (): object => ({ approvedTotals: vi.fn() }));

const TODAY: IsoDate = toIsoDate(new Date());
const THIS_MONTH: Period = periodOf(TODAY);
const NEXT_MONTH: Period = addMonths(THIS_MONTH, 1);

let carlos: UserListItem;
let lucia: UserListItem;
let ana: string;
let beto: string;
let caro: string;

async function createCreditor(name: string, username: string): Promise<UserListItem> {
  const user: UserListItem = await createUser(null, { name, username, roles: ["acreedor"] });
  await activateInvitedUser(user.id);
  return user;
}

async function createDebtor(creditor: UserListItem, name: string, username: string): Promise<string> {
  const { user }: AddedDebtor = await addDebtor(creditor.id, { name, username });
  return user.id;
}

/** Simula depósitos aprobados, que llegan en la fase 3. */
function mockPaid(total: number): void {
  vi.mocked(approvedTotals).mockImplementation(
    async (ids: readonly Types.ObjectId[]): Promise<Map<string, number>> =>
      new Map(ids.map((id: Types.ObjectId): [string, number] => [id.toString(), total])),
  );
}

async function create(input: CreateAccountInput): Promise<string> {
  return (await createAccount(carlos.id, createAccountSchema.parse(input))).id;
}

function expense(sharing: SharingInput, amount?: string): CreateAccountInput {
  return { type: "expense", name: "Cena", billing: { type: "once" }, sharing, amount };
}

function equal(...userIds: string[]): SharingInput {
  return { split: "equal", participants: userIds.map((userId: string) => ({ userId })) };
}

function monthly(day: number, firstPeriod: Period): CreateAccountInput {
  return {
    type: "expense",
    name: "Internet",
    billing: { type: "monthly", day, firstPeriod },
    sharing: equal(ana, beto, caro),
    amount: "100",
  };
}

function loan(userId: string, fields: Partial<LoanInput> = {}): LoanInput {
  return {
    userId,
    principal: "1,000.00",
    installments: 3,
    frequency: "monthly",
    disbursedAt: TODAY,
    firstDueDate: addDays(TODAY, 10),
    ...fields,
  };
}

async function detail(id: string): Promise<AccountDetail> {
  const account: AccountDetail | null = await getAccountDetail(carlos.id, id);
  if (!account) throw new Error("No se encontró la cuenta");
  return account;
}

function amountsOf(group: ChargeGroupView | undefined): number[] | undefined {
  return group?.parts.map(({ amount }: { amount: number }): number => amount);
}

function installmentsOf(account: AccountDetail): InstallmentView[] {
  return account.participants[0]?.loan?.installments ?? [];
}

beforeEach(async (): Promise<void> => {
  mockPaid(0);
  carlos = await createCreditor("Carlos Pérez", "carlos");
  lucia = await createCreditor("Lucía Díaz", "lucia");
  ana = await createDebtor(carlos, "Ana", "ana");
  beto = await createDebtor(carlos, "Beto", "beto");
  caro = await createDebtor(carlos, "Caro", "caro");
});

describe("gasto único", (): void => {
  it("reparte por igual con los centavos sobrantes en orden de alta", async (): Promise<void> => {
    const account: AccountDetail = await detail(await create(expense(equal(beto, ana, caro), "100")));
    expect(account.balance).toBe(10_000);
    expect(account.chargeGroups[0]?.parts).toMatchObject([
      { name: "Beto", amount: 3334 },
      { name: "Ana", amount: 3333 },
      { name: "Caro", amount: 3333 },
    ]);
  });

  it("reparte por monto fijo y por porcentaje", async (): Promise<void> => {
    const fixed: string = await create(
      expense({ split: "fixed", participants: [{ userId: ana, share: "10.5" }, { userId: beto, share: "20" }] }),
    );
    expect(amountsOf((await detail(fixed)).chargeGroups[0])).toEqual([1050, 2000]);
    const percent: string = await create(
      expense(
        { split: "percent", participants: [{ userId: ana, share: "33.33" }, { userId: beto, share: "66.67" }] },
        "0.10",
      ),
    );
    expect(amountsOf((await detail(percent)).chargeGroups[0])).toEqual([4, 6]);
  });

  it("si el acreedor participa, su parte no se le cobra a nadie", async (): Promise<void> => {
    const sharing: SharingInput = {
      split: "equal",
      includesCreditor: true,
      participants: [{ userId: ana }, { userId: beto }, { userId: caro }],
    };
    const id: string = await create(expense(sharing, "100"));
    const account: AccountDetail = await detail(id);
    expect(account).toMatchObject({ balance: 7500, includesCreditor: true });
    expect(account.chargeGroups[0]).toMatchObject({ total: 7500, creditorAmount: 2500 });

    const percent: SharingInput = {
      split: "percent",
      includesCreditor: true,
      participants: [{ userId: ana, share: "60" }],
    };
    await updateSharing(carlos.id, updateSharingSchema.parse({ accountId: id, sharing: percent }));
    await createCharge(carlos.id, { mode: "total", accountId: id, concept: "Postre", amount: 1000 });
    expect((await detail(id)).chargeGroups).toMatchObject([
      { concept: "Postre", total: 600, creditorAmount: 400 },
      { concept: "Cena", total: 7500, creditorAmount: 2500 },
    ]);
    const full: SharingInput = { ...percent, participants: [{ userId: ana, share: "100" }] };
    expect(updateSharingSchema.safeParse({ accountId: id, sharing: full }).success).toBe(false);
    expect(
      updateSharingSchema.safeParse({ accountId: id, sharing: { ...percent, includesCreditor: false } }).success,
    ).toBe(false);
  });

  it("cambiar el reparto solo afecta cargos nuevos", async (): Promise<void> => {
    const id: string = await create(expense(equal(ana, beto), "100"));
    await updateSharing(
      carlos.id,
      updateSharingSchema.parse({
        accountId: id,
        sharing: { split: "percent", participants: [{ userId: caro, share: "25" }, { userId: ana, share: "75" }] },
      }),
    );
    await createCharge(carlos.id, { mode: "total", accountId: id, concept: "Propina", amount: 1000 });

    const account: AccountDetail = await detail(id);
    // Beto salió, pero su deuda sigue. Ana conserva su lugar aunque venga después en la lista.
    expect(account.participants).toMatchObject([
      { name: "Ana", balance: 5750, isActive: true },
      { name: "Beto", balance: 5000, isActive: false },
      { name: "Caro", balance: 250, isActive: true },
    ]);
    expect(account.chargeGroups.map(({ concept }: ChargeGroupView): string => concept)).toEqual([
      "Propina",
      "Cena",
    ]);
  });

  it("anula un cargo completo una sola vez", async (): Promise<void> => {
    const id: string = await create(expense(equal(ana, beto), "100"));
    const groupId: string = (await detail(id)).chargeGroups[0]?.id ?? "";
    await voidCharge(carlos.id, id, groupId);
    expect(await detail(id)).toMatchObject({ balance: 0, chargeGroups: [{ voided: true, total: 10_000 }] });
    await expect(voidCharge(carlos.id, id, groupId)).rejects.toMatchObject({ code: "CHARGE_NOT_FOUND" });
  });

  it("un saldo a favor no reduce lo que deben los demás", async (): Promise<void> => {
    const id: string = await create(
      expense({ split: "fixed", participants: [{ userId: ana, share: "10" }, { userId: beto, share: "100" }] }),
    );
    mockPaid(3000);
    const account: AccountDetail = await detail(id);
    expect(account.participants.map(({ balance }: ParticipantView): number => balance)).toEqual([-2000, 7000]);
    expect(account.balance).toBe(7000);
  });
});

describe("gasto mensual", (): void => {
  it("ejecutar la tarea dos veces, o a la vez, no duplica cargos", async (): Promise<void> => {
    const id: string = await create(monthly(5, NEXT_MONTH));
    expect((await detail(id)).chargeGroups).toHaveLength(0);
    const dueDay: IsoDate = dateInPeriod(NEXT_MONTH, 5);
    expect(await generateMonthlyCharges(addDays(dueDay, -1))).toEqual({ accounts: 0, charges: 0, failed: 0 });

    const runs: MonthlyRunResult[] = await Promise.all([
      generateMonthlyCharges(dueDay),
      generateMonthlyCharges(dueDay),
    ]);
    expect(runs.map(({ charges }: MonthlyRunResult): number => charges).sort()).toEqual([0, 3]);
    expect((await generateMonthlyCharges(addDays(dueDay, 1))).charges).toBe(0);

    const { chargeGroups, monthly: billing }: AccountDetail = await detail(id);
    expect(chargeGroups).toHaveLength(1);
    expect(amountsOf(chargeGroups[0])).toEqual([3334, 3333, 3333]);
    expect(chargeGroups[0]?.dueDate).toBe(dueDay);
    expect(billing?.nextPeriod).toBe(addMonths(NEXT_MONTH, 1));
  });

  it("un mes anulado no se vuelve a generar", async (): Promise<void> => {
    const id: string = await create(monthly(1, THIS_MONTH));
    const groups: ChargeGroupView[] = (await detail(id)).chargeGroups;
    expect(groups).toHaveLength(1);
    await voidCharge(carlos.id, id, groups[0]?.id ?? "");
    expect((await generateMonthlyCharges()).charges).toBe(0);
  });

  it("recupera los meses que la tarea se saltó", async (): Promise<void> => {
    const id: string = await create(monthly(31, NEXT_MONTH));
    const later: Period = addMonths(NEXT_MONTH, 2);
    await generateMonthlyCharges(dateInPeriod(later, 31));
    expect((await detail(id)).chargeGroups).toHaveLength(3);
  });

  it("no cobra una cuenta archivada ni los meses que estuvo archivada", async (): Promise<void> => {
    const id: string = await create(monthly(1, NEXT_MONTH));
    await archiveAccount(carlos.id, id);
    expect((await generateMonthlyCharges(dateInPeriod(NEXT_MONTH, 2))).charges).toBe(0);
    await expect(updateAccount(carlos.id, { accountId: id, name: "Otro" })).rejects.toMatchObject({ code: "ARCHIVED" });
    await restoreAccount(carlos.id, id);
    expect((await detail(id)).monthly?.nextPeriod).toBe(NEXT_MONTH);
  });

  it("el índice único impide dos cargos vigentes del mismo mes", async (): Promise<void> => {
    await create(monthly(1, THIS_MONTH));
    const charge: object | null = await ChargeModel.findOne({ period: THIS_MONTH }).select("-_id").lean();
    await expect(ChargeModel.create(charge ?? {})).rejects.toMatchObject({ code: 11000 });
  });

  it("si empezó en un mes pasado, crea los cargos desde ese mes", async (): Promise<void> => {
    const first: Period = addMonths(THIS_MONTH, -23);
    const { chargeGroups, monthly: billing, overdue }: AccountDetail = await detail(await create(monthly(1, first)));
    // Del más reciente al más antiguo, uno por mes.
    expect(chargeGroups.map(({ dueDate }: ChargeGroupView): IsoDate | null => dueDate)).toEqual(
      Array.from({ length: 24 }, (_: unknown, index: number): IsoDate =>
        dateInPeriod(addMonths(THIS_MONTH, -index), 1),
      ),
    );
    expect(overdue).toBeGreaterThanOrEqual(23 * 10_000);
    expect(billing?.nextPeriod).toBe(NEXT_MONTH);
    expect((await generateMonthlyCharges()).charges).toBe(0);
  });

  it("limita qué tan atrás puede empezar", async (): Promise<void> => {
    const oldest: Period = addMonths(THIS_MONTH, -MAX_PAST_MONTHS);
    expect((await detail(await create(monthly(1, oldest)))).chargeGroups).toHaveLength(MAX_PAST_MONTHS + 1);
    await expect(create(monthly(1, addMonths(oldest, -1)))).rejects.toMatchObject({ code: "PERIOD_TOO_OLD" });
  });
});

describe("préstamo", (): void => {
  it("genera todas las cuotas y suman el monto prestado", async (): Promise<void> => {
    const id: string = await create({
      type: "loan",
      name: "Préstamos",
      loans: [loan(ana), loan(beto, { principal: "500", installments: 7, frequency: "weekly" })],
    });
    const account: AccountDetail = await detail(id);
    expect(installmentsOf(account).map(({ amount }: InstallmentView): number => amount)).toEqual([
      33_334, 33_333, 33_333,
    ]);
    expect(account.participants.map(({ balance }: ParticipantView): number => balance)).toEqual([100_000, 50_000]);
  });

  it("cambia el plan: anula lo no pagado y conserva lo abonado", async (): Promise<void> => {
    const id: string = await create({ type: "loan", name: "Moto", loans: [loan(ana)] });
    mockPaid(50_000);
    const before: AccountDetail = await detail(id);
    expect(installmentsOf(before).map(({ status }: InstallmentView): string => status)).toEqual([
      "paid", "partial", "pending",
    ]);
    const participantId: string = before.participants[0]?.id ?? "";
    const plan: { installments: number; frequency: "weekly"; firstDueDate: IsoDate } = {
      installments: 3,
      frequency: "weekly",
      firstDueDate: addDays(TODAY, 90),
    };
    await expect(
      changePlan(carlos.id, { accountId: id, participantId, ...plan, firstDueDate: TODAY }),
    ).rejects.toMatchObject({ code: "PLAN_TOO_EARLY" });
    // El intento fallido no dejó cambios a medias.
    expect(installmentsOf(await detail(id))).toEqual(installmentsOf(before));

    await changePlan(carlos.id, { accountId: id, participantId, ...plan });
    const after: AccountDetail = await detail(id);
    expect(
      installmentsOf(after).map(({ number, amount, paid }: InstallmentView): number[] => [number, amount, paid]),
    ).toEqual([
      [1, 33_334, 33_334],
      [2, 16_666, 16_666],
      [3, 16_667, 0],
      [4, 16_667, 0],
      [5, 16_666, 0],
    ]);
    expect(after.balance).toBe(50_000);

    mockPaid(100_000);
    await expect(changePlan(carlos.id, { accountId: id, participantId, ...plan })).rejects.toMatchObject({
      code: "NOTHING_TO_REPLAN",
    });
  });

  it("quita a un deudor y permite volver a agregarlo", async (): Promise<void> => {
    const id: string = await create({ type: "loan", name: "Moto", loans: [loan(ana), loan(beto)] });
    const participantId: string = (await detail(id)).participants[0]?.id ?? "";
    await expect(addLoan(carlos.id, { accountId: id, loan: parseLoan(loan(ana)) })).rejects.toMatchObject({
      code: "DEBTOR_REPEATED",
    });
    await removeLoan(carlos.id, id, participantId);
    expect((await detail(id)).participants.map(({ name }: ParticipantView): string => name)).toEqual(["Beto"]);
    await addLoan(carlos.id, { accountId: id, loan: parseLoan(loan(ana, { principal: "20" })) });
    expect((await detail(id)).participants[0]).toMatchObject({ name: "Ana", balance: 2000 });
  });
});

function parseLoan(input: LoanInput): Parameters<typeof addLoan>[1]["loan"] {
  const data: ReturnType<typeof createAccountSchema.parse> = createAccountSchema.parse({
    type: "loan",
    name: "Temporal",
    loans: [input],
  });
  if (data.type !== "loan" || !data.loans[0]) throw new Error("Préstamo no válido");
  return data.loans[0];
}

describe("permisos y ciclo de vida", (): void => {
  it("un acreedor no lee ni cambia cuentas de otro", async (): Promise<void> => {
    const id: string = await create(expense(equal(ana), "100"));
    expect(await getAccountDetail(lucia.id, id)).toBeNull();
    expect((await listAccounts(lucia.id, listAccountsSchema.parse({}))).total).toBe(0);
    const groupId: string = (await detail(id)).chargeGroups[0]?.id ?? "";
    const attempts: (() => Promise<unknown>)[] = [
      () => updateAccount(lucia.id, { accountId: id, name: "Robada" }),
      () => archiveAccount(lucia.id, id),
      () => deleteAccount(lucia.id, id),
      () => voidCharge(lucia.id, id, groupId),
      () => createCharge(lucia.id, { mode: "total", accountId: id, concept: "Extra", amount: 100 }),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("solo acepta deudores propios y activos", async (): Promise<void> => {
    const ajeno: string = await createDebtor(lucia, "Diego", "diego");
    await expect(create(expense(equal(ana, ajeno), "100"))).rejects.toMatchObject({ code: "DEBTOR_UNAVAILABLE" });
    await setUserStatus(carlos.id, beto, false);
    await expect(create(expense(equal(beto), "100"))).rejects.toMatchObject({ code: "DEBTOR_UNAVAILABLE" });
    expect((await listAccounts(carlos.id, listAccountsSchema.parse({}))).total).toBe(0);
  });

  it("elimina una cuenta sin movimientos y solo archiva las demás", async (): Promise<void> => {
    const empty: string = await create(monthly(5, addMonths(NEXT_MONTH, 1)));
    await deleteAccount(carlos.id, empty);
    expect(await getAccountDetail(carlos.id, empty)).toBeNull();

    const used: string = await create(expense(equal(ana, beto), "100"));
    await voidCharge(carlos.id, used, (await detail(used)).chargeGroups[0]?.id ?? "");
    await expect(deleteAccount(carlos.id, used)).rejects.toMatchObject({ code: "HAS_MOVEMENTS" });
    await archiveAccount(carlos.id, used);
    expect((await listAccounts(carlos.id, listAccountsSchema.parse({ estado: "archived" }))).accounts).toMatchObject([
      { id: used, debtorCount: 2, balance: 0 },
    ]);
  });

  it("la bitácora del admin no muestra movimientos de cuentas", async (): Promise<void> => {
    const before: number = (await listAuditEntries(1)).entries.length;
    await create(expense(equal(ana), "100"));
    expect((await listAuditEntries(1)).entries).toHaveLength(before);
  });

  it("la acción exige el rol acreedor y valida los datos", async (): Promise<void> => {
    vi.mocked(getUserWithRole).mockResolvedValueOnce(null);
    expect((await createAccountAction(expense(equal(ana), "100"))).ok).toBe(false);
    vi.mocked(getUserWithRole).mockResolvedValue({ id: carlos.id, name: "", username: "", roles: ["acreedor"] });
    expect(await createAccountAction(expense(equal(ana)))).toMatchObject({
      ok: false,
      fieldErrors: { amount: ["Escribe el monto total"] },
    });
    expect((await createAccountAction(expense(equal(ana), "100"))).ok).toBe(true);
  });
});

describe("GET /api/cron/charges", (): void => {
  function call(authorization?: string): Promise<Response> {
    return GET(
      new Request("http://localhost/api/cron/charges", { headers: authorization ? { authorization } : {} }),
    );
  }

  it("exige CRON_SECRET", async (): Promise<void> => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer otro")).status).toBe(401);
    expect((await call("Bearer undefined")).status).toBe(401);
    const response: Response = await call("Bearer secreto-del-cron-para-pruebas");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accounts: 0, charges: 0, failed: 0 });
  });
});
