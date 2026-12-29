"use client";

import { useId, useState } from "react";
import { Loader2Icon } from "lucide-react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FormMessage, MoneyField, TextField } from "@/features/accounts/components/form-parts";
import {
  BANKS,
  DEPOSIT_METHOD_LABELS,
  DEPOSIT_METHODS,
  type DepositMethod,
} from "@/features/deposits/constants";
import { FILE_ACCEPT, prepareFile, type PreparedFile } from "@/features/deposits/prepare-file";
import type { ReceiptData } from "@/features/deposits/receipt";
import {
  creditorDepositSchema,
  debtorDepositSchema,
  type DepositInput,
} from "@/features/deposits/schemas";
import { useReceiptReader, type ReceiptReading } from "@/features/deposits/components/use-receipt-reader";
import { toFieldErrors, type ActionResult, type FieldErrors } from "@/lib/action-result";
import type { IsoDate } from "@/lib/dates";
import { formatMoney, toInputAmount } from "@/lib/money";
import { cn } from "@/lib/utils";

/** A quién y a qué cuenta se abona. */
export interface DepositTarget {
  id: string;
  label: string;
  balance: number;
  /** El Drive del acreedor puede recibir el comprobante. */
  canAttach: boolean;
}

interface DepositFormProps {
  targets: DepositTarget[];
  /** "Cuenta" para el deudor, "Deudor" para el acreedor. */
  targetLabel: string;
  isCreditor: boolean;
  today: IsoDate;
  /** A dónde se envía. Con el enlace de un deudor lleva su token. */
  apiUrl?: string;
  /** Archivo que llegó desde otra aplicación, ya elegido. */
  initialFile?: File | null;
  onSaved: () => void;
}

interface FormState {
  message: string | null;
  errors: FieldErrors;
  /** El servidor avisó que parece repetido y espera confirmación. */
  isDuplicate: boolean;
}

const CLEAN: FormState = { message: null, errors: {}, isDuplicate: false };
const NO_CONNECTION: string = "No hay conexión. Tu depósito no se envió; vuelve a intentarlo.";
const READ_HINT: string = "Leído del comprobante";
const PDF_TYPE: string = "application/pdf";

type ReceiptField = "amount" | "paidAt" | "bank" | "reference";
type EditedFields = Record<ReceiptField, boolean>;
/** Campos que la persona ya escribió. Mientras no los toque, el lector puede llenarlos. */
const NO_EDITS: EditedFields = { amount: false, paidAt: false, bank: false, reference: false };
/** Campos que el lector llenó y la persona todavía no tocó. */
type ReceiptFills = Record<ReceiptField, boolean>;
/**
 * Estado visible de la lectura. null: no hay imagen que leer.
 * "kept": el lector reconoció datos, pero la persona ya escribió esos campos.
 */
type ReadStatus = "reading" | "pdf" | "filled" | "kept" | "failed";
const READ_STATUS_TEXT: Record<ReadStatus, string> = {
  reading: "Leyendo el comprobante…",
  pdf: "Los PDF no se leen. Escribe los datos a mano.",
  filled: "Revisa los datos leídos",
  kept: "Comprobante leído. Tus datos escritos se mantienen.",
  failed: "No se pudo leer el comprobante. Escribe los datos a mano.",
};

function describeBalance(balance: number): string {
  if (balance > 0) return `Saldo pendiente: ${formatMoney(balance)}`;
  return balance < 0 ? `Saldo a favor: ${formatMoney(-balance)}` : "Sin saldo pendiente";
}

/** El campo se vuelve a crear al cambiar de cuenta: le devuelve el archivo que ya se eligió. */
function showChosenFile(input: HTMLInputElement | null, file: File | null): void {
  if (!input || !file || input.files?.length) return;
  const transfer: DataTransfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
}

async function send(apiUrl: string, body: FormData): Promise<ActionResult<unknown>> {
  try {
    const response: Response = await fetch(apiUrl, { method: "POST", body });
    return (await response.json()) as ActionResult<unknown>;
  } catch {
    return { ok: false, message: NO_CONNECTION };
  }
}

export function DepositForm({
  targets,
  targetLabel,
  isCreditor,
  today,
  apiUrl = "/api/deposits",
  initialFile = null,
  onSaved,
}: DepositFormProps): React.ReactElement {
  const id: string = useId();
  const [targetId, setTargetId]: [string, (value: string) => void] = useState<string>(targets[0]?.id ?? "");
  const target: DepositTarget | undefined = targets.find((item: DepositTarget): boolean => item.id === targetId);
  const canAttach: boolean = target?.canAttach ?? false;
  const [chosenMethod, setMethod]: [DepositMethod, (value: DepositMethod) => void] =
    useState<DepositMethod>("screenshot");
  const method: DepositMethod = canAttach ? chosenMethod : "manual";
  // Lo que escribe la persona. Un campo que ella tocó ya no lo llena el lector.
  const [typedAmount, setTypedAmount]: [string, (value: string) => void] = useState<string>("");
  // La fecha trae hoy por defecto: cuenta como escrita solo si la persona la cambia.
  const [typedPaidAt, setTypedPaidAt]: [string, (value: string) => void] = useState<string>(today);
  const [typedBank, setTypedBank]: [string, (value: string) => void] = useState<string>("");
  const [typedReference, setTypedReference]: [string, (value: string) => void] = useState<string>("");
  const [edited, setEdited]: [EditedFields, (value: EditedFields) => void] = useState<EditedFields>(NO_EDITS);
  const [chosenFile, setFile]: [File | null, (value: File | null) => void] = useState<File | null>(initialFile);
  const file: File | null = canAttach ? chosenFile : null;
  const [state, setState]: [FormState, (value: FormState) => void] = useState<FormState>(CLEAN);
  const [progress, setProgress]: [string | null, (value: string | null) => void] = useState<string | null>(
    null,
  );

  // Lectura del comprobante. Si cambia o quita la imagen, la lectura anterior deja de existir.
  // Cambiar de cuenta no la relee ni la borra. Un campo que la persona tocó no se reemplaza.
  const reader: ReceiptReading = useReceiptReader(chosenFile, canAttach, today);
  const read: ReceiptData | null = reader.receipt;
  const readAmount: string | null =
    !edited.amount && read !== null && read.amount !== undefined ? toInputAmount(read.amount) : null;
  const readPaidAt: IsoDate | null =
    !edited.paidAt && read !== null && read.paidAt !== undefined ? read.paidAt : null;
  const readBank: string | null = !edited.bank && read !== null && read.bank !== undefined ? read.bank : null;
  const readReference: string | null =
    !edited.reference && read !== null && read.reference !== undefined ? read.reference : null;

  const amount: string = edited.amount ? typedAmount : (readAmount ?? "");
  const paidAt: IsoDate = edited.paidAt ? typedPaidAt : (readPaidAt ?? today);
  const bank: string = edited.bank ? typedBank : (readBank ?? "");
  const reference: string = edited.reference ? typedReference : (readReference ?? "");
  const fills: ReceiptFills = {
    amount: readAmount !== null,
    paidAt: readPaidAt !== null,
    bank: readBank !== null,
    reference: readReference !== null,
  };
  const hasFills: boolean = fills.amount || fills.paidAt || fills.bank || fills.reference;
  const recognized: boolean =
    read !== null &&
    (read.amount !== undefined ||
      read.paidAt !== undefined ||
      read.bank !== undefined ||
      read.reference !== undefined);
  const isPdf: boolean = chosenFile?.type === PDF_TYPE;
  let readStatus: ReadStatus | null = null;
  if (canAttach && chosenFile !== null) {
    if (isPdf) readStatus = "pdf";
    else if (reader.reading) readStatus = "reading";
    else if (hasFills) readStatus = "filled";
    else if (recognized) readStatus = "kept";
    else readStatus = "failed";
  }

  const needsDetails: boolean = !isCreditor && method === "manual" && !file;

  /** Marca el campo como escrito por la persona: desde ahora el lector ya no lo llena. */
  function markEdited(field: ReceiptField): void {
    if (!edited[field]) setEdited({ ...edited, [field]: true });
  }

  async function submit(allowDuplicate: boolean): Promise<void> {
    const input: DepositInput = { method, amount, paidAt, bank, reference, hasFile: file !== null };
    const parsed: z.ZodSafeParseResult<unknown> = (
      isCreditor ? creditorDepositSchema : debtorDepositSchema
    ).safeParse(input);
    if (!parsed.success) {
      setState({ ...CLEAN, message: "Revisa los campos marcados.", errors: toFieldErrors(parsed.error) });
      return;
    }
    setState(CLEAN);
    const body: FormData = new FormData();
    if (file) {
      setProgress("Preparando el archivo…");
      const prepared: PreparedFile = await prepareFile(file).catch(
        (): PreparedFile => ({ ok: false, message: "No se pudo leer el archivo. Elígelo otra vez." }),
      );
      if (!prepared.ok) {
        setProgress(null);
        setState({ ...CLEAN, errors: { file: [prepared.message] } });
        return;
      }
      body.set("file", prepared.file);
    }
    setProgress("Enviando…");
    for (const [name, value] of Object.entries({ participantId: targetId, method, amount, paidAt, bank, reference })) {
      body.set(name, value);
    }
    body.set("allowDuplicate", String(allowDuplicate));
    const result: ActionResult<unknown> = await send(apiUrl, body);
    setProgress(null);
    if (result.ok) {
      onSaved();
      return;
    }
    setState({
      message: result.message,
      errors: result.fieldErrors ?? {},
      isDuplicate: result.code === "DUPLICATE",
    });
  }

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(event: React.FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        void submit(false);
      }}
    >
      {targets.length > 1 ? (
        <Field>
          <FieldLabel htmlFor={`${id}-target`}>{targetLabel}</FieldLabel>
          <div className="*:w-full">
            <NativeSelect
              id={`${id}-target`}
              value={targetId}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>): void => setTargetId(event.target.value)}
            >
              {targets.map((item: DepositTarget): React.ReactElement => (
                <NativeSelectOption key={item.id} value={item.id}>
                  {item.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <FieldDescription>{describeBalance(target?.balance ?? 0)}</FieldDescription>
        </Field>
      ) : (
        <div>
          <p className="font-medium">{target?.label}</p>
          <p className="text-sm text-muted-foreground">{describeBalance(target?.balance ?? 0)}</p>
        </div>
      )}

      {canAttach ? (
        <RadioGroup
          value={method}
          aria-label="Cómo registrar el depósito"
          className="grid-cols-2 gap-2"
          onValueChange={(value: string): void => setMethod(value as DepositMethod)}
        >
          {DEPOSIT_METHODS.map((option: DepositMethod): React.ReactElement => (
            <label
              key={option}
              className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium has-data-[state=checked]:border-primary"
            >
              <RadioGroupItem value={option} />
              {DEPOSIT_METHOD_LABELS[option]}
            </label>
          ))}
        </RadioGroup>
      ) : (
        <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          {isCreditor
            ? "Para adjuntar comprobantes, conecta tu Google Drive y revisa la carpeta de esta cuenta."
            : "Por ahora esta cuenta no recibe comprobantes. Escribe los datos del depósito."}
        </p>
      )}

      {canAttach ? (
        <Field data-invalid={Boolean(state.errors.file)}>
          <FieldLabel htmlFor={`${id}-file`}>
            {method === "manual" ? "Comprobante (opcional)" : "Foto, captura o PDF"}
          </FieldLabel>
          <Input
            id={`${id}-file`}
            ref={(input: HTMLInputElement | null): void => showChosenFile(input, chosenFile)}
            type="file"
            accept={FILE_ACCEPT}
            className="h-11 py-2"
            aria-invalid={Boolean(state.errors.file)}
            onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
              setFile(event.target.files?.[0] ?? null)
            }
          />
          <FieldError>{state.errors.file?.[0]}</FieldError>
          {/* La región existe desde el inicio: así el lector de pantalla anuncia el cambio de texto. */}
          <div role="status" aria-live="polite">
            {readStatus !== null ? (
              <div
                className={cn(
                  "mt-2 flex items-center gap-3 rounded-lg border px-4 py-3 text-sm font-medium text-foreground",
                  readStatus === "filled" || readStatus === "reading" ? "border-primary" : "bg-muted/50",
                )}
              >
                {readStatus === "reading" ? (
                  <Loader2Icon
                    aria-hidden="true"
                    className="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none"
                  />
                ) : null}
                <span>{READ_STATUS_TEXT[readStatus]}</span>
              </div>
            ) : null}
          </div>
        </Field>
      ) : null}

      <MoneyField
        label="Monto"
        value={amount}
        error={state.errors.amount?.[0]}
        hint={fills.amount ? READ_HINT : undefined}
        className={fills.amount ? "border-primary" : undefined}
        onValueChange={(value: string): void => {
          setTypedAmount(value);
          markEdited("amount");
        }}
      />
      <TextField
        label="Fecha del depósito"
        type="date"
        max={today}
        value={paidAt}
        error={state.errors.paidAt?.[0]}
        hint={fills.paidAt ? READ_HINT : undefined}
        className={fills.paidAt ? "border-primary" : undefined}
        onValueChange={(value: string): void => {
          setTypedPaidAt(value);
          markEdited("paidAt");
        }}
      />
      <TextField
        label={needsDetails ? "Banco" : "Banco (opcional)"}
        list={`${id}-banks`}
        value={bank}
        error={state.errors.bank?.[0]}
        hint={fills.bank ? READ_HINT : undefined}
        className={fills.bank ? "border-primary" : undefined}
        onValueChange={(value: string): void => {
          setTypedBank(value);
          markEdited("bank");
        }}
      />
      <datalist id={`${id}-banks`}>
        {BANKS.map((name: string): React.ReactElement => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <TextField
        label={needsDetails ? "Número de referencia" : "Número de referencia (opcional)"}
        value={reference}
        error={state.errors.reference?.[0]}
        hint={fills.reference ? READ_HINT : undefined}
        className={fills.reference ? "border-primary" : undefined}
        onValueChange={(value: string): void => {
          setTypedReference(value);
          markEdited("reference");
        }}
      />

      <FormMessage message={state.message} />
      {state.isDuplicate ? (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          disabled={progress !== null}
          onClick={(): void => void submit(true)}
        >
          Es otro depósito, enviarlo igual
        </Button>
      ) : null}
      <Button type="submit" className="h-11 w-full" disabled={progress !== null}>
        {progress ?? (isCreditor ? "Registrar depósito" : "Enviar depósito")}
      </Button>
    </form>
  );
}
