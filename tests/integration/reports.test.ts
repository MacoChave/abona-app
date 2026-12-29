import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as downloadCsv } from "@/app/api/reports/accounts.csv/route";
import { GET as openLinkFile } from "@/app/api/r/[token]/deposits/[id]/file/route";
import { getAccountDetail, type ParticipantView } from "@/features/accounts/queries";
import { createAccountSchema, type CreateAccountInput } from "@/features/accounts/schemas";
import { archiveAccount, createAccount, removeLoan, rotateLink, setLinkEnabled } from "@/features/accounts/service";
import type { DepositData } from "@/features/deposits/schemas";
import { createDeposit, reviewDeposit, voidDeposit } from "@/features/deposits/service";
import { connectDrive, linkFolder } from "@/features/drive/service";
import { getDebtorStatement, getStatement, type Statement } from "@/features/reports/statement";
import { getCreditorSummary, type PortfolioRow } from "@/features/reports/summary";
import { activateInvitedUser, addDebtor, createUser } from "@/features/users/service";
import { getUserWithRole } from "@/lib/auth/session";
import { addDays, addMonths, periodOf, toIsoDate, type IsoDate } from "@/lib/dates";
import { createLinkToken, findLinkParticipant } from "@/lib/link-token";
import { AuditLogModel } from "@/models/audit-log";
import { ParticipantModel, type ParticipantRecord } from "@/models/participant";
import { UserModel } from "@/models/user";
import { installFakeGoogle, type FakeGoogle } from "../helpers/fake-google";

vi.mock("next/cache", (): object => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", (): object => ({ getCurrentUser: vi.fn(), getUserWithRole: vi.fn() }));

const TODAY: IsoDate = toIsoDate(new Date());
const PNG: string = "\x89PNG\r\n\x1a\ncomprobante";

let google: FakeGoogle;
let carlos: string;
let lucia: string;
let ana: string;
let beto: string;

async function createCreditor(name: string, username: string): Promise<string> {
  const { id }: { id: string } = await createUser(null, { name, username, roles: ["acreedor"] });
  await activateInvitedUser(id);
  return id;
}

async function create(input: CreateAccountInput, creditorId: string = carlos): Promise<string> {
  return (await createAccount(creditorId, createAccountSchema.parse(input))).id;
}

/** Ana y Beto deben Q100 cada uno desde ayer. */
function createExpense(name: string = "Cena"): Promise<string> {
  return create({
    type: "expense",
    name,
    billing: { type: "once", dueDate: addDays(TODAY, -1) },
    sharing: { split: "equal", participants: [{ userId: ana }, { userId: beto }] },
    amount: "200",
  });
}

/** Ana debe 3 cuotas semanales de Q100; las dos primeras ya vencieron. */
function createLoan(): Promise<string> {
  return create({
    type: "loan",
    name: "Moto",
    loans: [
      {
        userId: ana,
        principal: "300",
        installments: 3,
        frequency: "weekly",
        disbursedAt: addDays(TODAY, -20),
        firstDueDate: addDays(TODAY, -8),
      },
    ],
  });
}

function participantOf(accountId: string, userId: string): Promise<ParticipantRecord> {
  return ParticipantModel.findOne({ accountId, userId }).orFail().lean<ParticipantRecord>().orFail();
}

async function pay(
  participant: ParticipantRecord,
  amount: number,
  { paidAt = TODAY, withFile = false, approve = true }: { paidAt?: IsoDate; withFile?: boolean; approve?: boolean } = {},
): Promise<string> {
  const data: DepositData = { method: "manual", amount, paidAt, bank: undefined, reference: undefined } as DepositData;
  const { id }: { id: string } = await createDeposit({
    sender: { participant, submittedBy: "link", actorId: null },
    data,
    bytes: withFile ? new Uint8Array(Buffer.from(`${PNG}${participant._id.toString()}`, "latin1")) : null,
    allowDuplicate: false,
  });
  if (approve) await reviewDeposit(carlos, { depositId: id, decision: "approve" });
  return id;
}

async function statementOf(participant: ParticipantRecord): Promise<Statement> {
  const statement: Statement | null = await getStatement(participant);
  if (!statement) throw new Error("Falta la cuenta");
  return statement;
}

beforeEach(async (): Promise<void> => {
  vi.spyOn(console, "error").mockImplementation((): void => undefined);
  google = installFakeGoogle();
  carlos = await createCreditor("Carlos", "carlos");
  lucia = await createCreditor("Lucía", "lucia");
  ana = (await addDebtor(carlos, { name: "Ana Peña", username: "ana" })).user.id;
  beto = (await addDebtor(carlos, { name: "Beto", username: "beto" })).user.id;
});

afterEach((): void => {
  google.restore();
  vi.restoreAllMocks();
});

describe("estado de cuenta", (): void => {
  it("trae solo lo del deudor", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: ParticipantRecord = await participantOf(accountId, ana);
    await pay(mine, 3_000);
    await pay(await participantOf(accountId, beto), 7_000);
    const statement: Statement = await statementOf(mine);
    expect(statement).toMatchObject({
      accountName: "Cena",
      creditorName: "Carlos",
      debtorName: "Ana Peña",
      balance: 7_000,
      overdue: 7_000,
      paid: 3_000,
      canDeposit: true,
      charges: [{ amount: 10_000 }],
      deposits: [{ amount: 3_000, status: "approved" }],
    });
    expect(JSON.stringify(statement)).not.toContain("Beto");
  });

  it("en un préstamo muestra el avance de las cuotas", async (): Promise<void> => {
    const mine: ParticipantRecord = await participantOf(await createLoan(), ana);
    await pay(mine, 15_000);
    const { loan, charges }: Statement = await statementOf(mine);
    expect(charges).toEqual([]);
    expect(loan?.installments.map(({ status }: { status: string }): string => status)).toEqual([
      "paid",
      "overdue",
      "pending",
    ]);
  });

  it("con usuario solo se abre la cuenta propia", async (): Promise<void> => {
    const mine: string = (await participantOf(await createExpense(), ana))._id.toString();
    expect(await getDebtorStatement(ana, mine)).toMatchObject({ accountName: "Cena" });
    expect(await getDebtorStatement(beto, mine)).toBeNull();
    expect(await getDebtorStatement(ana, "x")).toBeNull();
  });

  it("no ofrece depositar en una cuenta archivada ni a quien salió sin deuda", async (): Promise<void> => {
    const accountId: string = await createExpense();
    await archiveAccount(carlos, accountId);
    expect(await statementOf(await participantOf(accountId, ana))).toMatchObject({ isArchived: true, canDeposit: false });
    const loanId: string = await createLoan();
    await removeLoan(carlos, loanId, (await participantOf(loanId, ana))._id.toString());
    expect(await statementOf(await participantOf(loanId, ana))).toMatchObject({ balance: 0, canDeposit: false });
  });
});

describe("enlace del deudor", (): void => {
  async function linkOf(accountId: string): Promise<ParticipantView["link"] | undefined> {
    return (await getAccountDetail(carlos, accountId))?.participants[0]?.link;
  }

  async function tokenOf(accountId: string): Promise<string> {
    return new URL((await linkOf(accountId))?.url ?? "").pathname.replace("/r/", "");
  }

  it("cambiarlo revoca el anterior, también en registros de la fase 2 sin versión", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const { _id }: ParticipantRecord = await participantOf(accountId, ana);
    await ParticipantModel.collection.updateOne({ _id }, { $unset: { linkVersion: 1, linkEnabled: 1 } });
    const before: string = await tokenOf(accountId);
    expect(await findLinkParticipant(before)).toMatchObject({ _id });

    await rotateLink(carlos, { accountId, participantId: _id.toString() });
    const after: string = await tokenOf(accountId);
    expect(after).not.toBe(before);
    expect(await findLinkParticipant(before)).toBeNull();
    expect(await findLinkParticipant(after)).toMatchObject({ _id });
  });

  it("se desactiva y se vuelve a activar, y queda en la bitácora", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const participantId: string = (await participantOf(accountId, ana))._id.toString();
    const token: string = await tokenOf(accountId);
    await setLinkEnabled(carlos, { accountId, participantId, isEnabled: false });
    expect(await findLinkParticipant(token)).toBeNull();
    expect(await linkOf(accountId)).toEqual({ isEnabled: false, url: null });
    await setLinkEnabled(carlos, { accountId, participantId, isEnabled: true });
    expect(await findLinkParticipant(token)).not.toBeNull();
    expect(await AuditLogModel.countDocuments({ action: { $in: ["account.link_disabled", "account.link_enabled"] } })).toBe(2);
  });

  it("otro acreedor no lo cambia, y un usuario desactivado no lo usa", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const participantId: string = (await participantOf(accountId, ana))._id.toString();
    const token: string = await tokenOf(accountId);
    await expect(rotateLink(lucia, { accountId, participantId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const otherAccount: string = await createExpense("Otra");
    await expect(
      rotateLink(carlos, { accountId: otherAccount, participantId }),
    ).rejects.toMatchObject({ code: "PARTICIPANT_NOT_FOUND" });
    expect(await findLinkParticipant(token)).not.toBeNull();
    await UserModel.updateOne({ _id: ana }, { $set: { status: "disabled" } });
    expect(await findLinkParticipant(token)).toBeNull();
  });

  it("abre los comprobantes propios de esa cuenta y ningún otro", async (): Promise<void> => {
    await connectDrive(carlos, "codigo");
    const accountId: string = await createExpense();
    await linkFolder(carlos, accountId, google.addFolder().id);
    const mine: ParticipantRecord = await participantOf(accountId, ana);
    const own: string = await pay(mine, 1_000, { withFile: true, approve: false });
    const others: string = await pay(await participantOf(accountId, beto), 1_000, { withFile: true, approve: false });
    const token: string = createLinkToken(mine) ?? "";
    const open = (id: string, using: string = token): Promise<Response> =>
      openLinkFile(new Request("http://localhost"), { params: Promise.resolve({ token: using, id }) });

    const file: Response = await open(own);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("image/png");
    expect(file.headers.get("cache-control")).toContain("no-store");
    expect((await open(others)).status).toBe(404);
    expect((await open("x")).status).toBe(404);
    expect((await open(own, `${token}x`)).status).toBe(404);
  });
});

describe("resumen del acreedor", (): void => {
  it("suma lo pendiente, lo vencido, los préstamos y lo cobrado en el mes", async (): Promise<void> => {
    const expense: string = await createExpense();
    const loan: string = await createLoan();
    const inExpense: ParticipantRecord = await participantOf(expense, ana);
    await pay(await participantOf(loan, ana), 5_000);
    // Le quedan Q20 a favor, que no reducen lo que deben los demás.
    await pay(inExpense, 12_000, { paidAt: `${addMonths(periodOf(TODAY), -1)}-15` });
    await pay(inExpense, 900, { approve: false });
    await voidDeposit(carlos, { depositId: await pay(inExpense, 800), reason: "Error" });

    const { late, ...summary }: Awaited<ReturnType<typeof getCreditorSummary>> = await getCreditorSummary(carlos);
    expect(summary).toMatchObject({
      balance: 35_000,
      overdue: 25_000,
      collected: 5_000,
      loanBalance: 25_000,
      overdueInstallments: 2,
      accounts: [
        { id: loan, balance: 25_000 },
        { id: expense, balance: 10_000 },
      ],
    });
    expect(late.map(({ debtorName, overdue }: PortfolioRow): [string, number] => [debtorName, overdue])).toEqual([
      ["Ana Peña", 15_000],
      ["Beto", 10_000],
    ]);
    expect(await getCreditorSummary(lucia)).toMatchObject({ hasAccounts: false, balance: 0, collected: 0, late: [] });
  });

  it("una cuenta archivada sale de lo pendiente, pero lo cobrado se conserva", async (): Promise<void> => {
    const accountId: string = await createExpense();
    await pay(await participantOf(accountId, ana), 4_000);
    await archiveAccount(carlos, accountId);
    expect(await getCreditorSummary(carlos)).toMatchObject({ balance: 0, collected: 4_000, accounts: [], late: [] });
  });
});

describe("CSV", (): void => {
  it("trae solo las cuentas del acreedor y pide sesión", async (): Promise<void> => {
    await createExpense();
    await createLoan();
    vi.mocked(getUserWithRole).mockResolvedValue(null);
    expect((await downloadCsv()).status).toBe(401);
    vi.mocked(getUserWithRole).mockResolvedValue({ id: lucia, name: "", username: "", roles: ["acreedor"] });
    expect((await (await downloadCsv()).text()).trim().split("\r\n")).toHaveLength(1);
    vi.mocked(getUserWithRole).mockResolvedValue({ id: carlos, name: "", username: "", roles: ["acreedor"] });
    const response: Response = await downloadCsv();
    expect(response.headers.get("content-disposition")).toContain(`abona-${TODAY}.csv`);
    const lines: string[] = (await response.text()).trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe("Cena,Gasto compartido,Activa,Ana Peña,Sí,100.00,0.00,100.00,100.00,,,");
    expect(lines[3]).toBe(
      `Moto,Préstamo a cuotas,Activa,Ana Peña,Sí,300.00,0.00,300.00,200.00,0,3,${addDays(TODAY, -8)}`,
    );
  });
});
