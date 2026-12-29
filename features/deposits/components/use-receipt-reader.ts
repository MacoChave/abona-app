import { useEffect, useRef, useState } from "react";
import type Tesseract from "tesseract.js";
import { MAX_FILE_BYTES } from "@/features/deposits/constants";
import { prepareFile, type PreparedFile } from "@/features/deposits/prepare-file";
import { parseReceipt, type ReceiptData } from "@/features/deposits/receipt";
import type { IsoDate } from "@/lib/dates";

/** Tiempo máximo de lectura. Pasado, el formulario sigue como si no hubiera lector. */
const READ_TIMEOUT_MS: number = 30_000;
const PDF_TYPE: string = "application/pdf";
const LANGUAGE: string = "spa";
const OCR_PATHS: { readonly workerPath: string; readonly corePath: string; readonly langPath: string } = {
  workerPath: "/ocr/worker.min.js",
  corePath: "/ocr/core",
  langPath: "/ocr/lang",
};

type OcrWorker = Tesseract.Worker;

/** Una lectura en curso. Se descarta sola si la imagen cambia o el formulario se desmonta. */
interface ReadRun {
  readonly file: File;
  settled: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  worker: OcrWorker | null;
}

/** Resultado de la lectura de un archivo. `data` es null si no se pudo leer. */
interface ReadResult {
  readonly file: File;
  readonly data: ReceiptData | null;
}

export interface ReceiptReading {
  /** Hay una lectura en curso para la imagen elegida. */
  readonly reading: boolean;
  /** Datos leídos de la imagen elegida; null mientras lee o si no se pudo leer. */
  readonly receipt: ReceiptData | null;
}

/** Termina la lectura: cancela el temporizador y el worker. No avisa a nadie. */
function stopRun(run: ReadRun): void {
  run.settled = true;
  clearTimeout(run.timer);
  const worker: OcrWorker | null = run.worker;
  run.worker = null;
  if (worker) void worker.terminate().catch((): void => undefined);
}

/** Convierte la imagen a JPG cuando Tesseract no la puede leer o es demasiado grande. */
async function convert(file: File): Promise<File | null> {
  const prepared: PreparedFile = await prepareFile(file).catch(
    (): PreparedFile => ({ ok: false, message: "" }),
  );
  return prepared.ok ? prepared.file : null;
}

/** Texto de la imagen. null si falla o la lectura ya se canceló. */
async function recognize(source: File, run: ReadRun): Promise<string | null> {
  try {
    const { createWorker, PSM } = await import("tesseract.js");
    const worker: OcrWorker = await createWorker(LANGUAGE, 1, { ...OCR_PATHS, workerBlobURL: false });
    if (run.settled) {
      void worker.terminate().catch((): void => undefined);
      return null;
    }
    run.worker = worker;
    // El modo por defecto (bloque único) no lee el logo del encabezado del comprobante; el automático sí.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const result: Tesseract.RecognizeResult = await worker.recognize(source);
    return result.data.text;
  } catch {
    return null;
  } finally {
    // Solo se termina el worker: la lectura sigue viva para el intento de respaldo.
    const worker: OcrWorker | null = run.worker;
    run.worker = null;
    if (worker) void worker.terminate().catch((): void => undefined);
  }
}

/**
 * Lee el texto de la imagen. La original va sin retoques; si es muy grande, o Tesseract no la
 * lee (p. ej. HEIC), se convierte a JPG antes.
 */
async function readText(file: File, run: ReadRun): Promise<string | null> {
  const first: File | null = file.size > MAX_FILE_BYTES ? await convert(file) : file;
  if (first === null || run.settled) return null;
  const direct: string | null = await recognize(first, run);
  if (direct !== null || first !== file || run.settled) return direct;
  const converted: File | null = await convert(file);
  if (converted === null || run.settled) return null;
  return recognize(converted, run);
}

/**
 * Lee el comprobante de la imagen elegida, en el teléfono. Una imagen nueva cancela la lectura
 * anterior, así una lectura atrasada nunca pisa la de otra imagen. Los PDF no se leen.
 */
export function useReceiptReader(file: File | null, canRead: boolean, today: IsoDate): ReceiptReading {
  const [result, setResult]: [ReadResult | null, (value: ReadResult | null) => void] =
    useState<ReadResult | null>(null);
  const runRef: React.RefObject<ReadRun | null> = useRef<ReadRun | null>(null);

  useEffect((): void => {
    const current: ReadRun | null = runRef.current;
    if (current && current.file !== file) {
      stopRun(current);
      runRef.current = null;
    }
    if (!file || !canRead || file.type === PDF_TYPE || runRef.current?.file === file) return;

    const run: ReadRun = { file, settled: false, timer: undefined, worker: null };
    runRef.current = run;
    const settle: (data: ReceiptData | null) => void = (data: ReceiptData | null): void => {
      if (run.settled) return;
      stopRun(run);
      setResult({ file, data });
    };
    run.timer = setTimeout((): void => settle(null), READ_TIMEOUT_MS);
    readText(file, run)
      .then((text: string | null): void => settle(text === null ? null : parseReceipt(text, today)))
      .catch((): void => settle(null));
  }, [file, canRead, today]);

  // Al desmontar se termina el worker. La siguiente montada vuelve a leer la imagen elegida.
  useEffect(
    (): (() => void) =>
      (): void => {
        const run: ReadRun | null = runRef.current;
        runRef.current = null;
        if (run) stopRun(run);
      },
    [],
  );

  const finished: ReadResult | null = file !== null && result?.file === file ? result : null;
  return {
    reading: file !== null && canRead && file.type !== PDF_TYPE && finished === null,
    receipt: finished?.data ?? null,
  };
}
