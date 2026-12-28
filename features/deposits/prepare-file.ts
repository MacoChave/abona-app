import { FILE_MIME_TYPES, MAX_FILE_BYTES, type FileMimeType } from "@/features/deposits/constants";
import { detectFileType } from "@/features/deposits/rules";

export type PreparedFile = { ok: true; file: File } | { ok: false; message: string };

/** Lado mayor en píxeles y calidad. Se prueba en orden hasta que pese menos del límite. */
const ATTEMPTS: readonly (readonly [number, number])[] = [
  [3000, 0.85],
  [2400, 0.8],
  [1800, 0.75],
  [1200, 0.7],
];

function toJpeg(image: ImageBitmap, maxSide: number, quality: number): Promise<Blob | null> {
  const scale: number = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas: HTMLCanvasElement = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context: CanvasRenderingContext2D | null = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  // JPEG no tiene transparencia: sin fondo, un PNG transparente saldría negro.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve: (blob: Blob | null) => void): void =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
}

/**
 * Deja el archivo listo para subir. Los que ya caben van sin cambios, así el mismo comprobante
 * siempre se reconoce como repetido. Una imagen grande, o en un formato que solo el teléfono
 * sabe leer, se convierte a JPG.
 */
export async function prepareFile(file: File): Promise<PreparedFile> {
  const type: FileMimeType | null = detectFileType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (type && file.size <= MAX_FILE_BYTES) return { ok: true, file };
  if (type === "application/pdf") {
    return { ok: false, message: "El PDF pesa más de 4 MB. Sube una foto o captura." };
  }
  const image: ImageBitmap | null = await createImageBitmap(file).catch((): null => null);
  if (!image) return { ok: false, message: "Sube una imagen JPG, PNG o WebP, o un PDF." };
  try {
    for (const [maxSide, quality] of ATTEMPTS) {
      const blob: Blob | null = await toJpeg(image, maxSide, quality);
      if (blob && blob.size <= MAX_FILE_BYTES) {
        return { ok: true, file: new File([blob], "comprobante.jpg", { type: "image/jpeg" }) };
      }
    }
  } finally {
    image.close();
  }
  return { ok: false, message: "No se pudo reducir la imagen. Prueba con una captura de pantalla." };
}

export const FILE_ACCEPT: string = FILE_MIME_TYPES.join(",");
