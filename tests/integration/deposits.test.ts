import { Types } from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as openFile } from "@/app/api/deposits/[id]/file/route";
import { POST as postDeposit } from "@/app/api/deposits/route";
import { POST as postLinkDeposit } from "@/app/api/r/[token]/deposits/route";
import { getAccountDetail, type AccountDetail, type InstallmentView } from "@/features/accounts/queries";
import { createAccountSchema, type CreateAccountInput } from "@/features/accounts/schemas";
import {
  archiveAccount,
  changePlan,
  createAccount,
  createCharge,
  deleteAccount,
  removeLoan,
  updateSharing,
} from "@/features/accounts/service";
import { listAuditEntries } from "@/features/audit/service";
import type { DepositStatus } from "@/features/deposits/constants";
import {
  listDebtorAccounts,
  listDebtorDeposits,
  listDeposits,
  type DepositView,
} from "@/features/deposits/queries";
import { listDepositsSchema } from "@/features/deposits/schemas";
import { reviewDeposit, voidDeposit, type CreatedDeposit } from "@/features/deposits/service";
import {
  confirmFolder,
  connectDrive,
  disconnectDrive,
  getDriveConnection,
  linkFolder,
} from "@/features/drive/service";
import {
  activateInvitedUser,
  addDebtor,
  createUser,
  type UserListItem,
} from "@/features/users/service";
import type { ActionResult } from "@/lib/action-result";
import { getCurrentUser, getUserWithRole, type CurrentUser } from "@/lib/auth/session";
import { addDays, toIsoDate, type IsoDate } from "@/lib/dates";
import { createLinkToken } from "@/lib/link-token";
import { DepositModel, type DepositRecord } from "@/models/deposit";
import { ParticipantModel } from "@/models/participant";
import { UserModel } from "@/models/user";
import { installFakeGoogle, receiptsOf, type FakeFile, type FakeGoogle } from "../helpers/fake-google";

vi.mock("next/cache", (): object => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", (): object => ({ getCurrentUser: vi.fn(), getUserWithRole: vi.fn() }));

const TODAY: IsoDate = toIsoDate(new Date());
const PNG: string = "\x89PNG\r\n\x1a\ncomprobante";

let google: FakeGoogle;
let carlos: UserListItem;
let lucia: UserListItem;
let ana: string;
let beto: string;

async function createCreditor(name: string, username: string): Promise<UserListItem> {
  const user: UserListItem = await createUser(null, { name, username, roles: ["acreedor"] });
  await activateInvitedUser(user.id);
  return user;
}

function signIn(id: string | null, role: CurrentUser["roles"][number] = "deudor"): void {
  const user: CurrentUser | null = id ? { id, name: "", username: "", roles: [role] } : null;
  vi.mocked(getCurrentUser).mockResolvedValue(user);
  vi.mocked(getUserWithRole).mockResolvedValue(user);
}

async function create(input: CreateAccountInput): Promise<string> {
  return (await createAccount(carlos.id, createAccountSchema.parse(input))).id;
}

/** Ana y Beto deben Q100 cada uno. */
function createExpense(): Promise<string> {
  return create({
    type: "expense",
    name: "Cena",
    billing: { type: "once", dueDate: addDays(TODAY, -1) },
    sharing: { split: "equal", participants: [{ userId: ana }, { userId: beto }] },
    amount: "200",
  });
}

/** El gasto de `createExpense`, con su carpeta de Drive. */
async function createExpenseWithFolder(): Promise<string> {
  const accountId: string = await createExpense();
  await linkFolder(carlos.id, accountId, google.addFolder().id);
  return accountId;
}

/** Ana debe 3 cuotas de Q100; la primera ya venció. */
function createLoan(): Promise<string> {
  return create({
    type: "loan",
    name: "Préstamo",
    loans: [
      {
        userId: ana,
        principal: "300",
        installments: 3,
        frequency: "weekly",
        disbursedAt: addDays(TODAY, -10),
        firstDueDate: addDays(TODAY, -3),
      },
    ],
  });
}

async function detail(accountId: string): Promise<AccountDetail> {
  const account: AccountDetail | null = await getAccountDetail(carlos.id, accountId);
  if (!account) throw new Error("La cuenta no existe");
  return account;
}

async function participantId(accountId: string, userId: string): Promise<string> {
  return (await ParticipantModel.findOne({ accountId, userId }).orFail())._id.toString();
}

async function balanceOf(accountId: string, userId: string): Promise<number | undefined> {
  return (await detail(accountId)).participants.find((item: { userId: string | null }) => item.userId === userId)
    ?.balance;
}

async function installments(accountId: string): Promise<[string, number][]> {
  return ((await detail(accountId)).participants[0]?.loan?.installments ?? []).map(
    ({ status, paid }: InstallmentView): [string, number] => [status, paid],
  );
}

interface Fields {
  participantId?: string;
  method?: string;
  amount?: string;
  paidAt?: string;
  bank?: string;
  reference?: string;
  allowDuplicate?: string;
  file?: string;
}

function depositRequest({ file, ...fields }: Fields): Request {
  const form: FormData = new FormData();
  const values: Record<string, string> = {
    method: file === undefined ? "manual" : "screenshot",
    amount: "50",
    paidAt: TODAY,
    bank: "Banrural",
    reference: new Types.ObjectId().toString(),
    ...fields,
  };
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  if (file !== undefined) form.set("file", new File([Buffer.from(file, "latin1")], "foto.png", { type: "image/png" }));
  return new Request("http://localhost:3000/api/deposits", { method: "POST", body: form });
}

interface Answer {
  status: number;
  result: ActionResult<CreatedDeposit>;
}

async function read(response: Response): Promise<Answer> {
  return { status: response.status, result: (await response.json()) as ActionResult<CreatedDeposit> };
}

async function send(fields: Fields): Promise<Answer> {
  return read(await postDeposit(depositRequest(fields)));
}

/** Envía un depósito que debe aceptarse y devuelve su id. */
async function deposit(fields: Fields): Promise<string> {
  const { result }: Answer = await send(fields);
  if (!result.ok) throw new Error(result.message);
  return result.data.id;
}

async function approved(fields: Fields): Promise<string> {
  const depositId: string = await deposit(fields);
  await reviewDeposit(carlos.id, { depositId, decision: "approve" });
  return depositId;
}

async function inbox(creditor: UserListItem = carlos, estado: DepositStatus = "pending"): Promise<DepositView[]> {
  return (await listDeposits(creditor.id, listDepositsSchema.parse({ estado }))).deposits;
}

function code({ result }: Answer): string | undefined {
  return result.ok ? undefined : result.code;
}

beforeEach(async (): Promise<void> => {
  vi.spyOn(console, "error").mockImplementation((): void => undefined);
  google = installFakeGoogle();
  carlos = await createCreditor("Carlos", "carlos");
  lucia = await createCreditor("Lucía", "lucia");
  ana = (await addDebtor(carlos.id, { name: "Ana Peña", username: "ana" })).user.id;
  beto = (await addDebtor(carlos.id, { name: "Beto", username: "beto" })).user.id;
  signIn(ana);
});

afterEach((): void => {
  google.restore();
  vi.restoreAllMocks();
});

describe("saldo y aprobación", (): void => {
  it("solo un depósito aprobado reduce el saldo", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    const depositId: string = await deposit({ participantId: mine, amount: "30.25" });
    expect(await balanceOf(accountId, ana)).toBe(10_000);

    await reviewDeposit(carlos.id, { depositId, decision: "approve" });
    expect(await balanceOf(accountId, ana)).toBe(6_975);
    expect(await balanceOf(accountId, beto)).toBe(10_000);
    expect((await detail(accountId)).overdue).toBe(16_975);
  });

  it("un rechazo guarda el motivo y no cambia el saldo", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const depositId: string = await deposit({ participantId: await participantId(accountId, ana) });
    await reviewDeposit(carlos.id, { depositId, decision: "reject", reason: "No aparece en el banco" });
    expect(await balanceOf(accountId, ana)).toBe(10_000);
    expect(await listDebtorDeposits(ana)).toMatchObject([
      { status: "rejected", reason: "No aparece en el banco" },
    ]);
  });

  it("anular devuelve el monto al saldo y solo aplica a aprobados", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const depositId: string = await deposit({ participantId: await participantId(accountId, ana) });
    await expect(voidDeposit(carlos.id, { depositId, reason: "Error" })).rejects.toMatchObject({ code: "NOT_APPROVED" });
    await reviewDeposit(carlos.id, { depositId, decision: "approve" });
    await voidDeposit(carlos.id, { depositId, reason: "Cheque sin fondos" });
    expect(await balanceOf(accountId, ana)).toBe(10_000);
    expect(await inbox(carlos, "voided")).toMatchObject([{ reason: "Cheque sin fondos" }]);
  });

  it("dos revisiones a la vez: solo cuenta una", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const depositId: string = await deposit({ participantId: await participantId(accountId, ana) });
    const results: PromiseSettledResult<void>[] = await Promise.allSettled([
      reviewDeposit(carlos.id, { depositId, decision: "approve" }),
      reviewDeposit(carlos.id, { depositId, decision: "reject", reason: "Repetido" }),
    ]);
    expect(results.filter(({ status }: { status: string }) => status === "fulfilled")).toHaveLength(1);
    expect(results.find(({ status }: { status: string }) => status === "rejected")).toMatchObject({
      reason: { code: "ALREADY_REVIEWED" },
    });
  });

  it("lo que paga de más queda a favor para el siguiente cargo", async (): Promise<void> => {
    const accountId: string = await createExpense();
    await approved({ participantId: await participantId(accountId, ana), amount: "120" });
    expect(await balanceOf(accountId, ana)).toBe(-2_000);
    expect((await detail(accountId)).balance).toBe(10_000);
    await createCharge(carlos.id, { accountId, mode: "total", concept: "Postre", amount: 10_000, dueDate: undefined });
    expect(await balanceOf(accountId, ana)).toBe(3_000);
  });

  it("lo que registra el acreedor queda aprobado y puede ir sin banco", async (): Promise<void> => {
    const accountId: string = await createExpense();
    signIn(carlos.id, "acreedor");
    const answer: Answer = await send({ participantId: await participantId(accountId, beto), bank: "", reference: "" });
    expect(answer).toMatchObject({ status: 201, result: { data: { status: "approved" } } });
    expect(await balanceOf(accountId, beto)).toBe(5_000);
  });

  it("cuenta los adelantos hechos antes del primer cargo", async (): Promise<void> => {
    const accountId: string = await create({
      type: "expense",
      name: "Internet",
      billing: { type: "monthly", day: 1, firstPeriod: "2099-01" },
      sharing: { split: "equal", participants: [{ userId: ana }] },
      amount: "100",
    });
    await approved({ participantId: await participantId(accountId, ana) });
    expect(await balanceOf(accountId, ana)).toBe(-5_000);
    expect(await listDebtorAccounts(ana)).toMatchObject([{ balance: -5_000 }]);
    await expect(deleteAccount(carlos.id, accountId)).rejects.toMatchObject({ code: "HAS_MOVEMENTS" });
  });
});

describe("préstamos", (): void => {
  it("cubre la cuota más antigua primero, con abonos parciales y adelantos", async (): Promise<void> => {
    const accountId: string = await createLoan();
    const mine: string = await participantId(accountId, ana);
    await approved({ participantId: mine, amount: "40" });
    expect(await installments(accountId)).toEqual([["overdue", 4_000], ["pending", 0], ["pending", 0]]);
    await approved({ participantId: mine, amount: "110" });
    expect(await installments(accountId)).toEqual([["paid", 10_000], ["partial", 5_000], ["pending", 0]]);
    expect(await balanceOf(accountId, ana)).toBe(15_000);
    await approved({ participantId: mine, amount: "150" });
    expect(await installments(accountId)).toEqual([["paid", 10_000], ["paid", 10_000], ["paid", 10_000]]);
  });

  it("al cambiar el plan se conserva lo abonado, y anular después lo vuelve a cobrar", async (): Promise<void> => {
    const accountId: string = await createLoan();
    const mine: string = await participantId(accountId, ana);
    const depositId: string = await approved({ participantId: mine, amount: "150" });
    await changePlan(carlos.id, {
      accountId,
      participantId: mine,
      installments: 2,
      frequency: "monthly",
      firstDueDate: addDays(TODAY, 30),
    });
    expect(await installments(accountId)).toEqual([["paid", 10_000], ["paid", 5_000], ["pending", 0], ["pending", 0]]);
    expect(await balanceOf(accountId, ana)).toBe(15_000);
    await voidDeposit(carlos.id, { depositId, reason: "Rebotó" });
    expect(await balanceOf(accountId, ana)).toBe(30_000);
  });

  it("un cambio de plan y una aprobación simultáneos no pierden dinero", async (): Promise<void> => {
    const accountId: string = await createLoan();
    const mine: string = await participantId(accountId, ana);
    const depositId: string = await deposit({ participantId: mine, amount: "150" });
    await Promise.all([
      reviewDeposit(carlos.id, { depositId, decision: "approve" }),
      changePlan(carlos.id, {
        accountId,
        participantId: mine,
        installments: 2,
        frequency: "monthly",
        firstDueDate: addDays(TODAY, 30),
      }),
    ]);
    expect(await balanceOf(accountId, ana)).toBe(15_000);
  });
});

describe("permisos", (): void => {
  it("cada quien deposita solo donde le toca", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    const others: string = await participantId(accountId, beto);
    expect(await send({ participantId: others })).toMatchObject({ status: 404 });
    expect(await send({ participantId: "x" })).toMatchObject({ status: 404 });
    signIn(lucia.id, "acreedor");
    expect(await send({ participantId: mine })).toMatchObject({ status: 404 });
    signIn(carlos.id, "admin");
    expect(await send({ participantId: mine })).toMatchObject({ status: 404 });
    signIn(null);
    expect(await send({ participantId: mine })).toMatchObject({ status: 401 });
    expect(await DepositModel.countDocuments()).toBe(0);
  });

  it("otro acreedor no ve ni revisa el depósito", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const depositId: string = await deposit({ participantId: await participantId(accountId, ana) });
    expect(await inbox(lucia)).toEqual([]);
    expect(await inbox()).toMatchObject([{ debtorName: "Ana Peña", accountName: "Cena" }]);
    const missing: object = { code: "NOT_FOUND" };
    await expect(reviewDeposit(lucia.id, { depositId, decision: "approve" })).rejects.toMatchObject(missing);
    await expect(voidDeposit(lucia.id, { depositId, reason: "Mío" })).rejects.toMatchObject(missing);
  });

  it("el deudor ve solo sus saldos y depósitos", async (): Promise<void> => {
    const accountId: string = await createExpense();
    await deposit({ participantId: await participantId(accountId, ana) });
    expect(await listDebtorDeposits(beto)).toEqual([]);
    expect(await listDebtorAccounts(ana)).toMatchObject([{ name: "Cena", balance: 10_000, creditorName: "Carlos" }]);
  });

  it("quien salió puede pagar lo que debe, pero no adelantar", async (): Promise<void> => {
    const accountId: string = await createExpense();
    await updateSharing(carlos.id, { accountId, sharing: { split: "equal", includesCreditor: false, participants: [{ userId: beto }] } });
    const mine: string = await participantId(accountId, ana);
    await approved({ participantId: mine, amount: "100" });
    expect(await send({ participantId: mine })).toMatchObject({ status: 404 });
    expect(await listDebtorAccounts(ana)).toEqual([]);

    const loanId: string = await createLoan();
    const inLoan: string = await participantId(loanId, ana);
    await removeLoan(carlos.id, loanId, inLoan);
    expect(await send({ participantId: inLoan })).toMatchObject({ status: 404 });
  });

  it("una cuenta archivada no recibe depósitos, pero se revisan los que tenía", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    const depositId: string = await deposit({ participantId: mine });
    await archiveAccount(carlos.id, accountId);
    expect(code(await send({ participantId: mine }))).toBe("ARCHIVED");
    await reviewDeposit(carlos.id, { depositId, decision: "approve" });
    expect(await balanceOf(accountId, ana)).toBe(5_000);
  });

  it("los depósitos no aparecen en la bitácora del admin", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const before: number = (await listAuditEntries(1)).entries.length;
    await approved({ participantId: await participantId(accountId, ana) });
    expect((await listAuditEntries(1)).entries).toHaveLength(before);
  });

  it("limita los envíos seguidos", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    const statuses: number[] = [];
    for (let attempt: number = 0; attempt < 11; attempt += 1) {
      statuses.push((await send({ participantId: mine, amount: "1" })).status);
    }
    expect(statuses.slice(0, 10)).toEqual(new Array<number>(10).fill(201));
    expect(statuses[10]).toBe(429);
  });
});

describe("enlace del deudor", (): void => {
  async function sendWithLink(token: string, fields: Fields = {}): Promise<Answer> {
    return read(await postLinkDeposit(depositRequest(fields), { params: Promise.resolve({ token }) }));
  }

  it("registra en su cuenta aunque el formulario diga otra", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    const token: string = createLinkToken({ _id: new Types.ObjectId(mine) }) ?? "";
    signIn(null);
    expect(await sendWithLink(token, { participantId: await participantId(accountId, beto) })).toMatchObject({
      status: 201,
      result: { data: { status: "pending" } },
    });
    expect(await inbox()).toMatchObject([{ debtorName: "Ana Peña", submittedBy: "link" }]);
  });

  it("no sirve alterado, revocado ni desactivado", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    const token: string = createLinkToken({ _id: new Types.ObjectId(mine) }) ?? "";
    const others: string = await participantId(accountId, beto);
    for (const bad of ["", mine, `${token}x`, `${others}.${token.split(".")[1]}`]) {
      expect(await sendWithLink(bad)).toMatchObject({ status: 404 });
    }
    await ParticipantModel.updateOne({ _id: mine }, { $set: { linkEnabled: false } });
    expect(await sendWithLink(token)).toMatchObject({ status: 404 });
    await ParticipantModel.updateOne({ _id: mine }, { $set: { linkEnabled: true, linkVersion: 2 } });
    expect(await sendWithLink(token)).toMatchObject({ status: 404 });
  });

  it("vale para participantes de la fase 2, sin versión guardada", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    const token: string = createLinkToken({ _id: new Types.ObjectId(mine), linkVersion: 1 }) ?? "";
    await ParticipantModel.collection.updateOne(
      { _id: new Types.ObjectId(mine) },
      { $unset: { linkVersion: 1, linkEnabled: 1 } },
    );
    expect(await sendWithLink(token)).toMatchObject({ status: 201 });
  });
});

describe("repetidos", (): void => {
  it("avisa por banco y referencia, y se puede enviar igual", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const fields: Fields = { participantId: await participantId(accountId, ana), bank: "Banrural", reference: "00-123" };
    await deposit(fields);
    const again: Answer = await send({ ...fields, bank: "BANRURAL", reference: "00123" });
    expect(again.status).toBe(409);
    expect(code(again)).toBe("DUPLICATE");
    await deposit({ ...fields, allowDuplicate: "true" });
    expect((await inbox()).map(({ isDuplicate }: DepositView) => isDuplicate)).toEqual([true, true]);
  });

  it("no avisa si el anterior se rechazó", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const fields: Fields = { participantId: await participantId(accountId, ana), reference: "123" };
    const depositId: string = await deposit(fields);
    await reviewDeposit(carlos.id, { depositId, decision: "reject", reason: "Monto distinto" });
    expect((await send(fields)).status).toBe(201);
    expect((await inbox())[0]?.isDuplicate).toBe(false);
  });

  it("no le revela a un deudor los depósitos de otro, pero sí avisa al acreedor", async (): Promise<void> => {
    const accountId: string = await createExpense();
    await deposit({ participantId: await participantId(accountId, ana), reference: "123" });
    signIn(beto);
    expect((await send({ participantId: await participantId(accountId, beto), reference: "123" })).status).toBe(201);
    expect((await inbox()).every(({ isDuplicate }: DepositView) => isDuplicate)).toBe(true);
  });

  it("reconoce el mismo archivo sin subirlo otra vez", async (): Promise<void> => {
    await connectDrive(carlos.id, "codigo");
    const accountId: string = await createExpenseWithFolder();
    const mine: string = await participantId(accountId, ana);
    await deposit({ participantId: mine, file: PNG });
    expect(code(await send({ participantId: mine, file: PNG }))).toBe("DUPLICATE");
    expect(receiptsOf(google)).toHaveLength(1);
  });
});

describe("comprobantes en Google Drive", (): void => {
  beforeEach(async (): Promise<void> => {
    await connectDrive(carlos.id, "codigo");
  });

  it("guarda el token cifrado y no lo entrega en las consultas normales", async (): Promise<void> => {
    expect((await UserModel.findById(carlos.id).lean())?.drive).toBeUndefined();
    const stored: string = JSON.stringify(await UserModel.findById(carlos.id).select("+drive").lean());
    expect(stored).toContain("acreedor@example.com");
    expect(stored).not.toContain("refresco-simulado");
  });

  it("sube a la carpeta de la cuenta con el nombre acordado y permite abrirlo", async (): Promise<void> => {
    const folder: FakeFile = google.addFolder();
    const accountId: string = await createExpense();
    await linkFolder(carlos.id, accountId, folder.id);
    const mine: string = await participantId(accountId, ana);
    const depositId: string = await deposit({ participantId: mine, file: PNG });
    expect(receiptsOf(google)).toMatchObject([
      { name: `${TODAY}_Ana-Pena_${depositId}.png`, mimeType: "image/png", parents: [folder.id] },
    ]);

    const open = (): Promise<Response> =>
      openFile(new Request("http://localhost/"), { params: Promise.resolve({ id: depositId }) });
    const response: Response = await open();
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await response.arrayBuffer()).toString("latin1")).toBe(PNG);
    signIn(carlos.id, "acreedor");
    expect((await open()).status).toBe(200);
    for (const [id, role] of [
      [beto, "deudor"],
      [lucia.id, "acreedor"],
      [carlos.id, "admin"],
    ] as const) {
      signIn(id, role);
      expect((await open()).status).toBe(404);
    }
    signIn(null);
    expect((await open()).status).toBe(401);
  });

  it("si Drive falla no se crea el depósito y se puede reintentar", async (): Promise<void> => {
    const accountId: string = await createExpenseWithFolder();
    const fields: Fields = { participantId: await participantId(accountId, ana), file: PNG };
    google.uploadFails = true;
    expect(await send(fields)).toMatchObject({ status: 502 });
    expect(await DepositModel.countDocuments()).toBe(0);
    google.uploadFails = false;
    expect(await send(fields)).toMatchObject({ status: 201 });
  });

  it("si no se puede guardar el depósito, borra el archivo que ya subió", async (): Promise<void> => {
    const accountId: string = await createExpenseWithFolder();
    const mine: string = await participantId(accountId, ana);
    vi.spyOn(DepositModel, "insertMany").mockRejectedValueOnce(new Error("Sin base de datos"));
    expect(await send({ participantId: mine, file: PNG })).toMatchObject({ status: 500 });
    expect(receiptsOf(google)).toEqual([]);
  });

  it("rechaza un archivo que no es lo que dice, o demasiado grande", async (): Promise<void> => {
    const accountId: string = await createExpenseWithFolder();
    const mine: string = await participantId(accountId, ana);
    expect(code(await send({ participantId: mine, file: "<html>hola</html>" }))).toBe("FILE_TYPE");
    expect(await send({ participantId: mine, file: PNG.padEnd(4 * 1024 * 1024 + 1) })).toMatchObject({ status: 413 });
    expect(await send({ participantId: mine, file: PNG.padEnd(6 * 1024 * 1024) })).toMatchObject({ status: 413 });
    expect(receiptsOf(google)).toEqual([]);
  });

  it("si el acreedor quitó el permiso, pide reconectar y acepta depósitos sin comprobante", async (): Promise<void> => {
    const accountId: string = await createExpenseWithFolder();
    const mine: string = await participantId(accountId, ana);
    google.revoked = true;
    expect(code(await send({ participantId: mine, file: PNG }))).toBe("DISCONNECTED");
    expect(await getDriveConnection(carlos.id)).toMatchObject({ status: "revoked" });
    expect(await listDebtorAccounts(ana)).toMatchObject([{ canAttach: false }]);
    expect(await send({ participantId: mine })).toMatchObject({ status: 201 });
    google.revoked = false;
    await connectDrive(carlos.id, "codigo");
    expect(await send({ participantId: mine, file: PNG })).toMatchObject({ status: 201 });
  });

  it("sin carpeta solo acepta depósitos sin comprobante", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    expect(await listDebtorAccounts(ana)).toMatchObject([{ canAttach: false }]);
    expect(await send({ participantId: mine, file: PNG })).toMatchObject({ status: 409, result: { code: "NO_FOLDER" } });
    expect(await send({ participantId: mine })).toMatchObject({ status: 201 });
    await linkFolder(carlos.id, accountId, google.addFolder().id);
    expect(await listDebtorAccounts(ana)).toMatchObject([{ canAttach: true }]);
  });

  it("si borró la carpeta o dejó de ser suya, avisa hasta que haya otra", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const mine: string = await participantId(accountId, ana);
    for (const change of [{ trashed: true }, { ownedByMe: false }]) {
      const folder: FakeFile = google.addFolder();
      await linkFolder(carlos.id, accountId, folder.id);
      Object.assign(folder, change);
      expect(code(await send({ participantId: mine, file: PNG }))).toBe("FOLDER_MISSING");
      expect(await detail(accountId)).toMatchObject({ driveFolderMissing: true });
    }
    const folder: FakeFile = google.addFolder();
    await linkFolder(carlos.id, accountId, folder.id);
    expect(await send({ participantId: mine, file: PNG })).toMatchObject({ status: 201 });
    expect(receiptsOf(google)[0]?.parents).toEqual([folder.id]);
  });

  it("pide acceso a Google la primera vez, y guarda la carpeta al tenerlo", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const folder: FakeFile = google.addFolder({ granted: false });
    expect(await linkFolder(carlos.id, accountId, folder.id)).toMatchObject({
      status: "needs-access",
      folderId: folder.id,
      picker: { apiKey: "clave-de-picker" },
    });
    await expect(confirmFolder(carlos.id, accountId, folder.id)).rejects.toMatchObject({ code: "INVALID_FOLDER" });
    expect((await detail(accountId)).driveFolderUrl).toBeNull();
    folder.granted = true;
    await confirmFolder(carlos.id, accountId, folder.id);
    expect((await detail(accountId)).driveFolderUrl).toContain(folder.id);
  });

  it("solo acepta una carpeta del Drive del acreedor, y en su propia cuenta", async (): Promise<void> => {
    const accountId: string = await createExpense();
    const shared: FakeFile = google.addFolder({ ownedByMe: false });
    const notOwn: object = { code: "NOT_OWN_FOLDER", field: "link" };
    await expect(linkFolder(carlos.id, accountId, shared.id)).rejects.toMatchObject(notOwn);
    await expect(confirmFolder(carlos.id, accountId, shared.id)).rejects.toMatchObject(notOwn);
    const document: FakeFile = google.addFolder({ mimeType: "application/pdf" });
    await expect(confirmFolder(carlos.id, accountId, document.id)).rejects.toMatchObject({ code: "INVALID_FOLDER" });
    const folder: FakeFile = google.addFolder();
    await expect(linkFolder(lucia.id, accountId, folder.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("cada cuenta usa una carpeta distinta, y guardar la misma otra vez no falla", async (): Promise<void> => {
    const folder: FakeFile = google.addFolder();
    const first: string = await createExpense();
    const second: string = await createExpense();
    await linkFolder(carlos.id, first, folder.id);
    await linkFolder(carlos.id, first, folder.id);
    await expect(linkFolder(carlos.id, second, folder.id)).rejects.toMatchObject({ code: "FOLDER_IN_USE" });
    expect((await detail(second)).driveFolderUrl).toBeNull();
  });

  it("no conecta si faltó marcar el permiso, y al desconectar borra el token", async (): Promise<void> => {
    google.scope = "openid";
    expect(await connectDrive(lucia.id, "codigo")).toBe(false);
    expect(await getDriveConnection(lucia.id)).toMatchObject({ status: "disconnected" });
    await disconnectDrive(carlos.id);
    expect(await getDriveConnection(carlos.id)).toEqual({ status: "disconnected", email: null });
    const deposits: DepositRecord[] = await DepositModel.find().lean<DepositRecord[]>();
    expect(deposits).toEqual([]);
  });
});
