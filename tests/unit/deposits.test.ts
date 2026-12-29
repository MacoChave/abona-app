import { folderIdOf } from "@/features/drive/schemas";
import { describe, expect, it } from "vitest";
import { detectFileType, receiptFileName, referenceKey } from "@/features/deposits/rules";
import {
  creditorDepositSchema,
  debtorDepositSchema,
  type DepositInput,
} from "@/features/deposits/schemas";
import { addDays, toIsoDate, type IsoDate } from "@/lib/dates";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";

const TODAY: IsoDate = toIsoDate(new Date());

function input(change: Partial<DepositInput> = {}): DepositInput {
  return {
    method: "manual",
    amount: "150.50",
    paidAt: TODAY,
    bank: "Banrural",
    reference: "123",
    hasFile: false,
    ...change,
  };
}

function fieldsWithErrors(schema: typeof debtorDepositSchema, value: DepositInput): unknown[] {
  return schema.safeParse(value).error?.issues.map(({ path }: { path: PropertyKey[] }): unknown => path[0]) ?? [];
}

describe("tipo real del archivo", (): void => {
  it("reconoce los formatos aceptados por su contenido", (): void => {
    const bytes = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, "latin1"));
    expect(detectFileType(bytes("\xff\xd8\xff\xe0"))).toBe("image/jpeg");
    expect(detectFileType(bytes("\x89PNG\r\n\x1a\n"))).toBe("image/png");
    expect(detectFileType(bytes("RIFF\x00\x00\x00\x00WEBPVP8 "))).toBe("image/webp");
    expect(detectFileType(bytes("%PDF-1.7"))).toBe("application/pdf");
  });

  it("rechaza lo demás, aunque se parezca", (): void => {
    for (const text of ["", "<html>", "GIF89a", "RIFF\x00\x00\x00\x00WAVE", "PK\x03\x04", " %PDF-1.7"]) {
      expect(detectFileType(new Uint8Array(Buffer.from(text, "latin1")))).toBeNull();
    }
  });
});

describe("clave de banco y referencia", (): void => {
  it("ignora tildes, mayúsculas, espacios y guiones", (): void => {
    expect(referenceKey("Banco Industrial", "00-12 34")).toBe(referenceKey("banco  industríal", "001234"));
  });

  it("no compara si falta uno de los dos o el banco es otro", (): void => {
    expect(referenceKey("Banrural", undefined)).toBeUndefined();
    expect(referenceKey(undefined, "123")).toBeUndefined();
    expect(referenceKey("Banrural", " - ")).toBeUndefined();
    expect(referenceKey("Banrural", "123")).not.toBe(referenceKey("BAM", "123"));
  });
});

describe("nombre del comprobante", (): void => {
  it("lleva fecha, deudor e id sin caracteres especiales", (): void => {
    expect(receiptFileName("2026-12-28", "José / Peña ", "abc123", "jpg")).toBe(
      "2026-12-28_Jose-Pena_abc123.jpg",
    );
    expect(receiptFileName("2026-12-28", "../..", "abc123", "pdf")).toBe("2026-12-28_deudor_abc123.pdf");
  });
});

describe("formulario de depósito", (): void => {
  it("convierte el monto a centavos", (): void => {
    expect(debtorDepositSchema.parse(input()).amount).toBe(15_050);
  });

  it("pide banco y referencia al deudor que no adjunta comprobante", (): void => {
    const empty: DepositInput = input({ bank: " ", reference: "" });
    expect(fieldsWithErrors(debtorDepositSchema, empty)).toEqual(["bank", "reference"]);
    expect(fieldsWithErrors(debtorDepositSchema, { ...empty, hasFile: true })).toEqual([]);
    expect(fieldsWithErrors(creditorDepositSchema, empty)).toEqual([]);
  });

  it("pide el archivo cuando se eligió subir comprobante", (): void => {
    expect(fieldsWithErrors(debtorDepositSchema, input({ method: "screenshot" }))).toEqual(["file"]);
    expect(fieldsWithErrors(debtorDepositSchema, input({ method: "screenshot", hasFile: true }))).toEqual([]);
  });

  it("marca todo lo que falta de una vez", (): void => {
    const empty: DepositInput = input({ amount: "", bank: "", reference: "" });
    expect(fieldsWithErrors(debtorDepositSchema, empty)).toEqual(["amount", "bank", "reference"]);
    expect(fieldsWithErrors(debtorDepositSchema, { ...empty, method: "screenshot" })).toEqual(["amount", "file"]);
  });

  it("no acepta montos en cero ni fechas futuras o imposibles", (): void => {
    expect(fieldsWithErrors(debtorDepositSchema, input({ amount: "0" }))).toEqual(["amount"]);
    expect(fieldsWithErrors(debtorDepositSchema, input({ paidAt: addDays(TODAY, 1) }))).toEqual(["paidAt"]);
    expect(fieldsWithErrors(debtorDepositSchema, input({ paidAt: "2026-02-30" }))).toEqual(["paidAt"]);
  });
});

describe("enlace de la carpeta de Drive", (): void => {
  const ID: string = "1AbC_dEf-GhIjKlMnOp";

  it.each([
    `https://drive.google.com/drive/folders/${ID}`,
    `  https://drive.google.com/drive/folders/${ID}?usp=sharing `,
    `https://drive.google.com/drive/u/0/folders/${ID}`,
    `https://drive.google.com/drive/mobile/folders/${ID}`,
    `https://drive.google.com/open?id=${ID}`,
  ])("reconoce %s", (link: string): void => {
    expect(folderIdOf(link)).toBe(ID);
  });

  it.each([
    "",
    ID,
    "https://drive.google.com/drive/my-drive",
    `https://drive.google.com/file/d/${ID}/view`,
    `https://ejemplo.com/drive/folders/${ID}`,
    "https://drive.google.com/drive/folders/a b",
  ])("rechaza %s", (link: string): void => {
    expect(folderIdOf(link)).toBeNull();
  });
});

describe("cifrado del token de Drive", (): void => {
  it("se abre solo con la misma clave y para el mismo usuario", (): void => {
    const sealed: string = encryptSecret("refresco", "clave-a", "ana");
    expect(sealed).not.toContain("refresco");
    expect(decryptSecret(sealed, "clave-a", "ana")).toBe("refresco");
    expect(decryptSecret(sealed, "clave-b", "ana")).toBeNull();
    expect(decryptSecret(sealed, "clave-a", "beto")).toBeNull();
    expect(decryptSecret(`${sealed}x`.replace("v1", "v2"), "clave-a", "ana")).toBeNull();
    expect(encryptSecret("refresco", "clave-a", "ana")).not.toBe(sealed);
  });
});
