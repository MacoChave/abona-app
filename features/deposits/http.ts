import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { MAX_BODY_BYTES } from "@/features/deposits/constants";
import { DepositError } from "@/features/deposits/errors";
import type { ReceiptDownload } from "@/features/deposits/queries";
import {
  creditorDepositSchema,
  debtorDepositSchema,
  type DepositData,
} from "@/features/deposits/schemas";
import { createDeposit, type CreatedDeposit, type DepositSender } from "@/features/deposits/service";
import { toFieldErrors, type ActionResult } from "@/lib/action-result";
import { DomainError } from "@/lib/domain-error";
import { DriveError } from "@/lib/drive/errors";
import { takeAttempt, type RateLimit } from "@/lib/rate-limit";

/** Por persona o por enlace. */
const UPLOAD_LIMIT: RateLimit = { max: 10, windowMs: 10 * 60 * 1000 };

export function failure(status: number, result: Omit<Extract<ActionResult, { ok: false }>, "ok">): Response {
  return Response.json({ ok: false, ...result } satisfies ActionResult, { status });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof DomainError) {
    const status: number =
      error instanceof DepositError
        ? error.status
        : error instanceof DriveError && error.code === "UNAVAILABLE"
          ? 502
          : error instanceof DriveError && error.code === "FILE_MISSING"
            ? 404
            : 409;
    return failure(status, {
      message: error.message,
      code: error.code,
      fieldErrors: error.field ? { [error.field]: [error.message] } : undefined,
    });
  }
  console.error("Falló una petición de depósitos", error);
  return failure(500, { message: "No se pudo guardar. Vuelve a intentarlo." });
}

/** Entrega un comprobante sin dejar copia en cachés. */
export async function receiptResponse(open: () => Promise<ReceiptDownload>): Promise<Response> {
  try {
    const { body, mimeType }: ReceiptDownload = await open();
    return new Response(body, {
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    return errorResponse(error);
  }
}

export function invalidLink(): Response {
  return failure(404, { message: "Este enlace ya no sirve. Pide otro a tu acreedor." });
}

/** Lee el cuerpo sin pasar del límite, aunque la petición no diga su tamaño o mienta. */
async function readBody(request: Request): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw new DepositError("FILE_SIZE");
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size: number = 0;
  while (reader) {
    const { done, value }: ReadableStreamReadResult<Uint8Array> = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new DepositError("FILE_SIZE");
    }
    chunks.push(value);
  }
  const body: Uint8Array<ArrayBuffer> = new Uint8Array(size);
  let offset: number = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** null si no es un formulario multipart válido. */
async function readForm(request: Request): Promise<FormData | null> {
  const body: Uint8Array<ArrayBuffer> = await readBody(request);
  return new Response(body, {
    headers: { "Content-Type": request.headers.get("content-type") ?? "" },
  })
    .formData()
    .catch((): null => null);
}

function text(form: FormData, name: string): string | undefined {
  const value: FormDataEntryValue | null = form.get(name);
  return typeof value === "string" ? value : undefined;
}

/**
 * Parte común de los dos POST de depósitos. `limitKey` identifica a quien envía y `findSender`
 * verifica que pueda hacerlo.
 */
export async function handleDepositRequest(
  request: Request,
  limitKey: string,
  findSender: (participantId: string) => Promise<DepositSender>,
): Promise<Response> {
  try {
    if (!(await takeAttempt(`deposit:${limitKey}`, UPLOAD_LIMIT))) {
      return failure(429, { message: "Enviaste muchos depósitos seguidos. Espera 10 minutos." });
    }
    const form: FormData | null = await readForm(request);
    if (!form) return failure(400, { message: "No se pudo leer el formulario." });
    const sender: DepositSender = await findSender(text(form, "participantId") ?? "");

    const entry: FormDataEntryValue | null = form.get("file");
    const file: File | null = entry instanceof File && entry.size > 0 ? entry : null;
    const schema: typeof debtorDepositSchema =
      sender.submittedBy === "creditor" ? creditorDepositSchema : debtorDepositSchema;
    const parsed: z.ZodSafeParseResult<DepositData> = schema.safeParse({
      method: text(form, "method"),
      amount: text(form, "amount"),
      paidAt: text(form, "paidAt"),
      bank: text(form, "bank"),
      reference: text(form, "reference"),
      hasFile: file !== null,
    });
    if (!parsed.success) {
      return failure(400, {
        message: "Revisa los campos marcados.",
        fieldErrors: toFieldErrors(parsed.error),
      });
    }
    const data: CreatedDeposit = await createDeposit({
      sender,
      data: parsed.data,
      bytes: file ? new Uint8Array(await file.arrayBuffer()) : null,
      allowDuplicate: text(form, "allowDuplicate") === "true",
    });
    revalidatePath("/", "layout");
    return Response.json({ ok: true, data } satisfies ActionResult<CreatedDeposit>, { status: 201 });
  } catch (error: unknown) {
    return errorResponse(error);
  }
}
