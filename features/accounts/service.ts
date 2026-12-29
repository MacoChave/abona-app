import "server-only";
import { Types, type ClientSession, type UpdateQuery } from "mongoose";
import { MAX_PAST_MONTHS } from "@/features/accounts/constants";
import { AccountError } from "@/features/accounts/errors";
import {
  activeParticipants,
  generateAccountCharges,
  insertChargeGroup,
  partsFor,
  type ChargePart,
} from "@/features/accounts/charges";
import { approvedTotals } from "@/features/accounts/payments";
import {
  buildInstallments,
  closePlan,
  firstOpenPeriod,
  sum,
  type PlanInput,
  type PlannedInstallment,
  type ReplanChange,
} from "@/features/accounts/rules";
import type {
  AddLoanData,
  ChangePlanData,
  CreateAccountData,
  CreateChargeData,
  CreateExpenseData,
  LoanData,
  ParticipantIdInput,
  SetLinkEnabledInput,
  SharingData,
  UpdateAccountData,
  UpdateSharingData,
} from "@/features/accounts/schemas";
import type { AccountAuditAction } from "@/features/audit/constants";
import { recordAccountEvent } from "@/features/audit/service";
import { addMonths, fromIsoDate, periodOf, toIsoDate, type IsoDate, type Period } from "@/lib/dates";
import { withTransaction } from "@/lib/db";
import { ChargeModel, type ChargeRecord } from "@/models/charge";
import { DepositModel } from "@/models/deposit";
import { ParticipantModel, type LoanTerms, type ParticipantRecord } from "@/models/participant";
import {
  SharedAccountModel,
  type Billing,
  type ExpenseAccountRecord,
  type LoanAccountRecord,
  type SharedAccountRecord,
} from "@/models/shared-account";
import { UserModel, type UserRecord } from "@/models/user";

function today(): IsoDate {
  return toIsoDate(new Date());
}

/**
 * Verifica que la cuenta sea del acreedor y la escribe, para que dos cambios simultáneos a la
 * misma cuenta choquen y se apliquen uno después del otro.
 */
export async function lockAccount(
  creditorId: string,
  accountId: string,
  session: ClientSession,
  allowArchived: boolean = false,
): Promise<SharedAccountRecord> {
  const account: SharedAccountRecord | null = await SharedAccountModel.findOneAndUpdate(
    { _id: accountId, creditorId },
    { $set: { updatedAt: new Date() } },
    { session, returnDocument: "after" },
  ).lean<SharedAccountRecord>();
  if (!account) throw new AccountError("NOT_FOUND");
  if (!allowArchived && account.status === "archived") throw new AccountError("ARCHIVED");
  return account;
}

async function lockExpense(
  creditorId: string,
  accountId: string,
  session: ClientSession,
): Promise<ExpenseAccountRecord> {
  const account: SharedAccountRecord = await lockAccount(creditorId, accountId, session);
  if (account.type !== "expense") throw new AccountError("WRONG_TYPE");
  return account;
}

async function lockLoan(
  creditorId: string,
  accountId: string,
  session: ClientSession,
): Promise<LoanAccountRecord> {
  const account: SharedAccountRecord = await lockAccount(creditorId, accountId, session);
  if (account.type !== "loan") throw new AccountError("WRONG_TYPE");
  return account;
}

/** Nombres por id. Falla si alguno no es deudor del acreedor o está desactivado. */
async function findDebtorNames(
  creditorId: string,
  userIds: readonly string[],
  session: ClientSession,
): Promise<Map<string, string>> {
  const users: UserRecord[] = await UserModel.find({
    _id: { $in: userIds },
    creditorIds: new Types.ObjectId(creditorId),
    status: { $ne: "disabled" },
  })
    .select("name")
    .session(session)
    .lean<UserRecord[]>();
  if (users.length !== userIds.length) throw new AccountError("DEBTOR_UNAVAILABLE");
  return new Map(
    users.map((user: UserRecord): [string, string] => [user._id.toString(), user.name]),
  );
}

interface SharingEntry {
  userId: string;
  share?: number;
}

/**
 * Deja la cuenta con los deudores de la lista. Quien vuelve conserva su lugar y su historial;
 * quien sale conserva sus cargos y deja de recibir nuevos.
 */
async function applySharing(
  account: Pick<SharedAccountRecord, "_id" | "creditorId">,
  sharing: SharingData,
  session: ClientSession,
): Promise<void> {
  const creditorId: string = account.creditorId.toString();
  const existing: ParticipantRecord[] = await ParticipantModel.find({ accountId: account._id })
    .session(session)
    .lean<ParticipantRecord[]>();
  const byUser: Map<string | undefined, ParticipantRecord> = new Map(
    existing.map((item: ParticipantRecord): [string | undefined, ParticipantRecord] => [
      item.userId?.toString(),
      item,
    ]),
  );
  const entries: SharingEntry[] = sharing.participants;
  const added: string[] = entries
    .map(({ userId }: SharingEntry): string => userId)
    .filter((userId: string): boolean => byUser.get(userId)?.status !== "active");
  const names: Map<string, string> = await findDebtorNames(creditorId, added, session);
  let position: number = Math.max(
    0,
    ...existing.map((item: ParticipantRecord): number => item.position),
  );

  const kept: Types.ObjectId[] = [];
  for (const { userId, share } of entries) {
    const participant: ParticipantRecord | undefined = byUser.get(userId);
    if (participant) {
      const update: UpdateQuery<ParticipantRecord> =
        share === undefined
          ? { $set: { status: "active" }, $unset: { share: 1 } }
          : { $set: { status: "active", share } };
      await ParticipantModel.updateOne({ _id: participant._id }, update, { session });
      kept.push(participant._id);
    } else {
      position += 1;
      const [created]: { _id: Types.ObjectId }[] = await ParticipantModel.insertMany(
        [
          {
            accountId: account._id,
            creditorId: account.creditorId,
            userId,
            displayName: names.get(userId),
            position,
            share,
          },
        ],
        { session },
      );
      if (created) kept.push(created._id);
    }
  }
  await ParticipantModel.updateMany(
    { accountId: account._id, status: "active", _id: { $nin: kept } },
    { $set: { status: "removed" } },
    { session },
  );
}

/** Con monto fijo solo se ingresan las partes de los deudores. */
function includesCreditorOf(sharing: SharingData): boolean {
  return sharing.split !== "fixed" && sharing.includesCreditor;
}

/** Con monto fijo el total no se pide: es la suma de las partes. */
function fixedTotal(sharing: SharingData): number | null {
  if (sharing.split !== "fixed") return null;
  return sum(sharing.participants.map(({ share }: { share: number }): number => share));
}

async function insertAccount(
  fields: Partial<ExpenseAccountRecord> | Partial<LoanAccountRecord>,
  session: ClientSession,
): Promise<SharedAccountRecord> {
  const [created]: SharedAccountRecord[] = await SharedAccountModel.insertMany([fields], {
    session,
  });
  if (!created) throw new Error("MongoDB no devolvió la cuenta creada");
  return created;
}

async function createExpense(
  creditorId: Types.ObjectId,
  { name, description, billing, sharing, amount }: CreateExpenseData,
  session: ClientSession,
): Promise<Types.ObjectId> {
  const total: number = fixedTotal(sharing) ?? amount ?? 0;
  if (billing.type === "monthly" && billing.firstPeriod < addMonths(periodOf(today()), -MAX_PAST_MONTHS)) {
    throw new AccountError("PERIOD_TOO_OLD");
  }
  const rule: Pick<ExpenseAccountRecord, "split" | "includesCreditor"> = {
    split: sharing.split,
    includesCreditor: includesCreditorOf(sharing),
  };
  const account: SharedAccountRecord = await insertAccount(
    {
      creditorId,
      name,
      description,
      type: "expense",
      ...rule,
      billing:
        billing.type === "once"
          ? { type: "once" }
          : { type: "monthly", day: billing.day, amount: total, nextPeriod: billing.firstPeriod },
    },
    session,
  );
  await applySharing(account, sharing, session);
  if (billing.type === "monthly") {
    // Los meses cuyo día de cobro ya pasó o es hoy se crean de una vez, desde el primero.
    await generateAccountCharges(account._id, today(), session);
  } else {
    await insertChargeGroup(
      {
        accountId: account._id,
        concept: name,
        dueDate: billing.dueDate,
        total,
        parts: partsFor(rule, total, await activeParticipants(account._id, session)),
      },
      session,
    );
  }
  return account._id;
}

async function insertInstallments(
  accountId: Types.ObjectId,
  participantId: Types.ObjectId,
  plan: readonly PlannedInstallment[],
  session: ClientSession,
): Promise<void> {
  const groupId: Types.ObjectId = new Types.ObjectId();
  await ChargeModel.insertMany(
    plan.map(({ installment, amount, dueDate }: PlannedInstallment): object => ({
      accountId,
      participantId,
      groupId,
      concept: `Cuota ${installment}`,
      installment,
      amount,
      dueDate: fromIsoDate(dueDate),
    })),
    { session },
  );
}

/** Cuotas vigentes de un deudor, de la primera a la última. */
function liveInstallments(
  participantId: Types.ObjectId,
  session: ClientSession,
): Promise<ChargeRecord[]> {
  return ChargeModel.find({ participantId, voided: false })
    .sort({ installment: 1 })
    .session(session)
    .lean<ChargeRecord[]>();
}

async function insertLoan(
  account: Pick<SharedAccountRecord, "_id" | "creditorId">,
  loan: LoanData,
  displayName: string,
  session: ClientSession,
): Promise<void> {
  const terms: LoanTerms = {
    principal: loan.principal,
    installments: loan.installments,
    frequency: loan.frequency,
    firstDueDate: fromIsoDate(loan.firstDueDate),
    disbursedAt: fromIsoDate(loan.disbursedAt),
  };
  const participants: ParticipantRecord[] = await ParticipantModel.find({ accountId: account._id })
    .session(session)
    .lean<ParticipantRecord[]>();
  const previous: ParticipantRecord | undefined = participants.find(
    ({ userId }: ParticipantRecord): boolean => userId?.toString() === loan.userId,
  );
  if (previous?.status === "active") throw new AccountError("DEBTOR_REPEATED");

  const participantId: Types.ObjectId = previous?._id ?? new Types.ObjectId();
  let firstNumber: number = 1;
  if (previous) {
    // Vuelve alguien que ya había salido: lo que abonó antes queda en su historial.
    firstNumber = ((await liveInstallments(participantId, session)).at(-1)?.installment ?? 0) + 1;
    await ParticipantModel.updateOne(
      { _id: participantId },
      { $set: { status: "active", loan: terms } },
      { session },
    );
  } else {
    await ParticipantModel.insertMany(
      [
        {
          _id: participantId,
          accountId: account._id,
          creditorId: account.creditorId,
          userId: new Types.ObjectId(loan.userId),
          displayName,
          position:
            Math.max(0, ...participants.map((item: ParticipantRecord): number => item.position)) + 1,
          loan: terms,
        },
      ],
      { session },
    );
  }
  await insertInstallments(
    account._id,
    participantId,
    buildInstallments(loan.principal, loan, firstNumber),
    session,
  );
}

/** Crea la cuenta con sus deudores y sus primeros cargos, o todas las cuotas del préstamo. */
export async function createAccount(
  creditorId: string,
  data: CreateAccountData,
): Promise<{ id: string }> {
  return withTransaction(async (session: ClientSession): Promise<{ id: string }> => {
    const creditor: Types.ObjectId = new Types.ObjectId(creditorId);
    let accountId: Types.ObjectId;
    if (data.type === "expense") {
      accountId = await createExpense(creditor, data, session);
    } else {
      const names: Map<string, string> = await findDebtorNames(
        creditorId,
        data.loans.map(({ userId }: LoanData): string => userId),
        session,
      );
      const account: SharedAccountRecord = await insertAccount(
        { creditorId: creditor, name: data.name, description: data.description, type: "loan" },
        session,
      );
      for (const loan of data.loans) {
        await insertLoan(account, loan, names.get(loan.userId) ?? "", session);
      }
      accountId = account._id;
    }
    await recordAccountEvent(
      { actorId: creditorId, action: "account.created", accountId, meta: { type: data.type } },
      session,
    );
    return { id: accountId.toString() };
  });
}

/** Un cambio de monto o de día solo afecta los cargos que aún no se generan. */
export async function updateAccount(
  creditorId: string,
  { accountId, name, description, day, amount }: UpdateAccountData,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: SharedAccountRecord = await lockAccount(creditorId, accountId, session);
    const set: Record<string, unknown> = { name };
    if (account.type === "expense" && account.billing.type === "monthly") {
      if (day !== undefined) set["billing.day"] = day;
      if (amount !== undefined && account.split !== "fixed") set["billing.amount"] = amount;
    }
    await SharedAccountModel.updateOne(
      { _id: account._id },
      description ? { $set: { ...set, description } } : { $set: set, $unset: { description: 1 } },
      { session },
    );
    await recordAccountEvent(
      { actorId: creditorId, action: "account.updated", accountId: account._id, meta: set },
      session,
    );
  });
}

export async function archiveAccount(creditorId: string, accountId: string): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const { _id }: SharedAccountRecord = await lockAccount(creditorId, accountId, session);
    await SharedAccountModel.updateOne({ _id }, { $set: { status: "archived" } }, { session });
    await recordAccountEvent(
      { actorId: creditorId, action: "account.archived", accountId: _id },
      session,
    );
  });
}

/** Los meses que pasaron con la cuenta archivada no se cobran. */
export async function restoreAccount(creditorId: string, accountId: string): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: SharedAccountRecord = await lockAccount(creditorId, accountId, session, true);
    if (account.status === "active") return;
    const set: Record<string, unknown> = { status: "active" };
    const billing: Billing | undefined = account.billing;
    if (billing?.type === "monthly") {
      const open: Period = firstOpenPeriod(billing.day, today());
      set["billing.nextPeriod"] = billing.nextPeriod > open ? billing.nextPeriod : open;
    }
    await SharedAccountModel.updateOne({ _id: account._id }, { $set: set }, { session });
    await recordAccountEvent(
      { actorId: creditorId, action: "account.restored", accountId: account._id },
      session,
    );
  });
}

/** Solo si nunca tuvo cargos ni depósitos; los anulados también cuentan como movimientos. */
export async function deleteAccount(creditorId: string, accountId: string): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: SharedAccountRecord = await lockAccount(creditorId, accountId, session, true);
    const hasCharges: object | null = await ChargeModel.exists({ accountId: account._id }).session(session);
    const hasDeposits: object | null = await DepositModel.exists({ accountId: account._id }).session(session);
    if (hasCharges || hasDeposits) throw new AccountError("HAS_MOVEMENTS");
    await ParticipantModel.deleteMany({ accountId: account._id }, { session });
    await SharedAccountModel.deleteOne({ _id: account._id }, { session });
    await recordAccountEvent(
      {
        actorId: creditorId,
        action: "account.deleted",
        accountId: account._id,
        meta: { name: account.name },
      },
      session,
    );
  });
}

/** Cambia deudores y reparto de un gasto. Los cargos ya creados no se tocan. */
export async function updateSharing(
  creditorId: string,
  { accountId, sharing }: UpdateSharingData,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: ExpenseAccountRecord = await lockExpense(creditorId, accountId, session);
    await applySharing(account, sharing, session);
    const set: Record<string, unknown> = {
      split: sharing.split,
      includesCreditor: includesCreditorOf(sharing),
    };
    const total: number | null = fixedTotal(sharing);
    if (total !== null && account.billing.type === "monthly") set["billing.amount"] = total;
    await SharedAccountModel.updateOne({ _id: account._id }, { $set: set }, { session });
    await recordAccountEvent(
      {
        actorId: creditorId,
        action: "account.debtors_updated",
        accountId: account._id,
        meta: { split: sharing.split, count: sharing.participants.length },
      },
      session,
    );
  });
}

export async function createCharge(creditorId: string, data: CreateChargeData): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: ExpenseAccountRecord = await lockExpense(creditorId, data.accountId, session);
    const participants: ParticipantRecord[] = await activeParticipants(account._id, session);
    let parts: ChargePart[];
    if (data.mode === "total") {
      if (account.split === "fixed") throw new AccountError("SPLIT_CHANGED");
      parts = partsFor(account, data.amount, participants);
    } else {
      if (account.split !== "fixed") throw new AccountError("SPLIT_CHANGED");
      const amounts: Map<string, number> = new Map(
        data.parts.map(
          ({ participantId, amount }: { participantId: string; amount: number }): [string, number] => [
            participantId,
            amount,
          ],
        ),
      );
      parts = participants
        .filter(({ _id }: ParticipantRecord): boolean => amounts.has(_id.toString()))
        .map(
          ({ _id }: ParticipantRecord): ChargePart => ({
            participantId: _id,
            amount: amounts.get(_id.toString()) ?? 0,
          }),
        );
      if (parts.length !== data.parts.length) throw new AccountError("PARTICIPANT_NOT_FOUND");
    }
    await insertChargeGroup(
      {
        accountId: account._id,
        concept: data.concept,
        dueDate: data.dueDate,
        total: data.mode === "total" ? data.amount : undefined,
        parts,
      },
      session,
    );
    await recordAccountEvent(
      {
        actorId: creditorId,
        action: "account.charge_created",
        accountId: account._id,
        meta: { concept: data.concept },
      },
      session,
    );
  });
}

/** Anula el cargo completo, con la parte de cada deudor. */
export async function voidCharge(
  creditorId: string,
  accountId: string,
  groupId: string,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: ExpenseAccountRecord = await lockExpense(creditorId, accountId, session);
    const { modifiedCount }: { modifiedCount: number } = await ChargeModel.updateMany(
      { accountId: account._id, groupId, voided: false },
      { $set: { voided: true, voidedAt: new Date() } },
      { session },
    );
    if (modifiedCount === 0) throw new AccountError("CHARGE_NOT_FOUND");
    await recordAccountEvent(
      { actorId: creditorId, action: "account.charge_voided", accountId: account._id, meta: { groupId } },
      session,
    );
  });
}

export async function addLoan(
  creditorId: string,
  { accountId, loan }: AddLoanData,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: LoanAccountRecord = await lockLoan(creditorId, accountId, session);
    const names: Map<string, string> = await findDebtorNames(creditorId, [loan.userId], session);
    await insertLoan(account, loan, names.get(loan.userId) ?? "", session);
    await recordAccountEvent(
      { actorId: creditorId, action: "account.debtors_updated", accountId: account._id },
      session,
    );
  });
}

async function findActiveParticipant(
  accountId: Types.ObjectId,
  participantId: string,
  session: ClientSession,
): Promise<ParticipantRecord> {
  const participant: ParticipantRecord | null = await ParticipantModel.findOne({
    _id: participantId,
    accountId,
    status: "active",
  })
    .session(session)
    .lean<ParticipantRecord>();
  if (!participant) throw new AccountError("PARTICIPANT_NOT_FOUND");
  return participant;
}

interface ClosedPlan {
  /** Cuotas pagadas o parciales que se conservan. */
  kept: ChargeRecord[];
  remaining: number;
}

/** Anula las cuotas sin pagos y deja la parcial solo con lo abonado. */
async function closeInstallments(
  participantId: Types.ObjectId,
  session: ClientSession,
): Promise<ClosedPlan> {
  const installments: ChargeRecord[] = await liveInstallments(participantId, session);
  const paid: number = (await approvedTotals([participantId], session)).get(participantId.toString()) ?? 0;
  const { toVoid, toReduce, remaining }: ReplanChange<ChargeRecord> = closePlan(installments, paid);
  await ChargeModel.updateMany(
    { _id: { $in: toVoid.map(({ _id }: ChargeRecord): Types.ObjectId => _id) } },
    { $set: { voided: true, voidedAt: new Date() } },
    { session },
  );
  if (toReduce) {
    await ChargeModel.updateOne(
      { _id: toReduce.item._id },
      { $set: { amount: toReduce.amount } },
      { session },
    );
  }
  return {
    kept: installments.filter((item: ChargeRecord): boolean => !toVoid.includes(item)),
    remaining,
  };
}

export async function changePlan(
  creditorId: string,
  { accountId, participantId, installments, frequency, firstDueDate }: ChangePlanData,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: LoanAccountRecord = await lockLoan(creditorId, accountId, session);
    const participant: ParticipantRecord = await findActiveParticipant(
      account._id,
      participantId,
      session,
    );
    const { kept, remaining }: ClosedPlan = await closeInstallments(participant._id, session);
    if (remaining === 0) throw new AccountError("NOTHING_TO_REPLAN");
    if (remaining < installments) throw new AccountError("TOO_MANY_INSTALLMENTS");
    const last: ChargeRecord | undefined = kept.at(-1);
    if (last?.dueDate && firstDueDate < toIsoDate(last.dueDate)) {
      throw new AccountError("PLAN_TOO_EARLY");
    }

    const plan: PlanInput = { installments, frequency, firstDueDate };
    await insertInstallments(
      account._id,
      participant._id,
      buildInstallments(remaining, plan, (last?.installment ?? 0) + 1),
      session,
    );
    await ParticipantModel.updateOne(
      { _id: participant._id },
      {
        $set: {
          "loan.installments": kept.length + installments,
          "loan.frequency": frequency,
          "loan.firstDueDate": fromIsoDate(firstDueDate),
        },
      },
      { session },
    );
    await recordAccountEvent(
      {
        actorId: creditorId,
        action: "account.plan_changed",
        accountId: account._id,
        meta: { participantId, ...plan, remaining, before: participant.loan },
      },
      session,
    );
  });
}

/** Saca a un deudor de un préstamo: lo que faltaba por pagar se deja de cobrar. */
export async function removeLoan(
  creditorId: string,
  accountId: string,
  participantId: string,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const account: LoanAccountRecord = await lockLoan(creditorId, accountId, session);
    const participant: ParticipantRecord = await findActiveParticipant(
      account._id,
      participantId,
      session,
    );
    const { remaining }: ClosedPlan = await closeInstallments(participant._id, session);
    await ParticipantModel.updateOne(
      { _id: participant._id },
      { $set: { status: "removed" } },
      { session },
    );
    await recordAccountEvent(
      {
        actorId: creditorId,
        action: "account.debtor_removed",
        accountId: account._id,
        meta: { participantId, remaining },
      },
      session,
    );
  });
}

/** Cambia el enlace de un deudor, también en cuentas archivadas: quitar un acceso siempre se puede. */
async function changeLink(
  creditorId: string,
  { accountId, participantId }: ParticipantIdInput,
  action: AccountAuditAction,
  toUpdate: (participant: ParticipantRecord) => Partial<ParticipantRecord>,
): Promise<void> {
  await withTransaction(async (session: ClientSession): Promise<void> => {
    const { _id }: SharedAccountRecord = await lockAccount(creditorId, accountId, session, true);
    const participant: ParticipantRecord | null = await ParticipantModel.findOne({
      _id: participantId,
      accountId: _id,
    })
      .session(session)
      .lean<ParticipantRecord>();
    if (!participant) throw new AccountError("PARTICIPANT_NOT_FOUND");
    await ParticipantModel.updateOne(
      { _id: participant._id },
      { $set: toUpdate(participant) },
      { session },
    );
    await recordAccountEvent(
      { actorId: creditorId, action, accountId: _id, meta: { participantId: participant._id } },
      session,
    );
  });
}

/** El enlace anterior deja de servir de inmediato. */
export async function rotateLink(creditorId: string, data: ParticipantIdInput): Promise<void> {
  await changeLink(
    creditorId,
    data,
    "account.link_rotated",
    // No es $inc: en los registros de la fase 2, sin versión, dejaría 1 y el enlace no cambiaría.
    ({ linkVersion }: ParticipantRecord): Partial<ParticipantRecord> => ({ linkVersion: (linkVersion ?? 1) + 1 }),
  );
}

export async function setLinkEnabled(
  creditorId: string,
  { isEnabled, ...target }: SetLinkEnabledInput,
): Promise<void> {
  await changeLink(
    creditorId,
    target,
    isEnabled ? "account.link_enabled" : "account.link_disabled",
    (): Partial<ParticipantRecord> => ({ linkEnabled: isEnabled }),
  );
}
