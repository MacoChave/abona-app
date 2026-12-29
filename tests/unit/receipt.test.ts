import { describe, expect, it } from "vitest";
import { parseReceipt, type ReceiptData } from "@/features/deposits/receipt";
import type { IsoDate } from "@/lib/dates";

/** Fecha fija del sistema para la prueba: los comprobantes de abajo son anteriores. */
const TODAY: IsoDate = "2026-12-29";

/** Textos inventados con el formato que devuelve el OCR de cada banco. */
const BANRURAL: string = [
  "BANRURAL",
  "Cuenta origen:",
  "GTQ e1234",
  "Cuenta destino:",
  "Terceros e Monetaria",
  "Monto a transferir",
  "Q1,000.00",
  "Comentario",
  "regalo",
  "16/12/2026 01:50 pm. H Ref: 123456789",
].join("\n");

const PROMERICA: string = [
  "Envío realizado con éxito",
  "O",
  "Banco Promerica 4",
  "Titular",
  "Servicio Transferencia Interbancaria",
  "Beneficiario",
  "Banco Banco de Desarrollo Rural",
  "Monto Q 30.00",
  "Monto Total Q 30.00",
  "Numero Comprobante 12345678",
  "Fecha 25/11/2026 06:34 PM",
].join("\n");

const BAC: string = [
  "2 BAC",
  "Notificación de transferencia",
  "ACH Guatemala",
  "Hola,",
  "Fecha 15 julio 2026",
  "Monto Q100.00",
  "Detalle Quiniela",
  "Referencia 900000001",
].join("\n");

/** Un renglón "Monto" con su cantidad abajo, como sale del OCR de Banrural. */
function monto(...extra: string[]): string {
  return ["BAC", ...extra].join("\n");
}

function read(text: string, today: IsoDate = TODAY): ReceiptData {
  return parseReceipt(text, today);
}

describe("parseReceipt con los formatos reales de cada banco", (): void => {
  it("lee Banrural: el banco del encabezado, no el destino", (): void => {
    expect(read(BANRURAL)).toStrictEqual({
      bank: "Banrural",
      amount: 100_000,
      paidAt: "2026-12-16",
      reference: "123456789",
    });
  });

  it("lee Promerica: usa Monto y no Monto Total; el banco es el emisor, no el beneficiario", (): void => {
    expect(read(PROMERICA)).toStrictEqual({
      bank: "Banco Promerica",
      amount: 3_000,
      paidAt: "2026-11-25",
      reference: "12345678",
    });
  });

  it("lee BAC: el monto y la referencia de la notificación", (): void => {
    expect(read(BAC)).toStrictEqual({
      bank: "BAC Credomatic",
      amount: 10_000,
      paidAt: "2026-07-15",
      reference: "900000001",
    });
  });

  it("no devuelve claves vacías: un campo no leído no aparece", (): void => {
    expect(Object.keys(read("texto sin datos"))).toEqual([]);
    expect(Object.keys(read(""))).toEqual([]);
  });

  it("da el mismo resultado con saltos de línea de Windows y espacios de más", (): void => {
    expect(read(BANRURAL.replaceAll("\n", "\r\n"))).toStrictEqual(read(BANRURAL));
    expect(read(PROMERICA.replaceAll("Monto Q 30.00", "Monto    Q    30.00"))).toStrictEqual(read(PROMERICA));
  });
});

describe("monto", (): void => {
  it("convierte centavos exactos sin redondear", (): void => {
    expect(read(monto("Monto Q 0.10")).amount).toBe(10);
    expect(read(monto("Monto Q 0.01")).amount).toBe(1);
    expect(read(monto("Monto Q 1,234,567.89")).amount).toBe(123_456_789);
    expect(read(monto("Monto Q 33.33")).amount).toBe(3_333);
  });

  it("acepta el tope exacto de 9,999,999.99 y rechaza lo que pasa del tope", (): void => {
    expect(read(monto("Monto Q 9,999,999.99")).amount).toBe(999_999_999);
    expect(read(monto("Monto Q 10,000,000.00")).amount).toBeUndefined();
  });

  it("rechaza cero y negativos", (): void => {
    expect(read(monto("Monto Q 0.00")).amount).toBeUndefined();
    expect(read(monto("Monto Q -30.00")).amount).toBeUndefined();
  });

  it("lee los céntimos en letra chica de BAC separados por espacio", (): void => {
    expect(read(monto("Monto Q100 00")).amount).toBe(10_000);
  });

  it("no inventa centavos cuando no los hay", (): void => {
    expect(read(monto("Monto Q 30")).amount).toBeUndefined();
  });

  it("no lee separadores europeos como si fueran miles o decimales", (): void => {
    expect(read(monto("Monto Q1.000,00")).amount).toBeUndefined();
  });

  it("queda vacío si el monto viene en dólares", (): void => {
    expect(read(monto("Monto $ 30.00")).amount).toBeUndefined();
    expect(read(monto("Monto USD 30.00")).amount).toBeUndefined();
    expect(read(monto("Monto 30.00 dolares")).amount).toBeUndefined();
    expect(read(monto("Monto Q 30.00", "Monto $ 30.00")).amount).toBeUndefined();
  });

  it("queda vacío si solo aparece Monto Total, Comisión o Saldo", (): void => {
    expect(read(monto("Monto Total Q 30.00")).amount).toBeUndefined();
    expect(read(monto("Monto Comisión Q 5.00")).amount).toBeUndefined();
    expect(read(monto("Monto Saldo Q 500.00")).amount).toBeUndefined();
  });

  it("toma Monto y no Monto Total cuando ambos existen", (): void => {
    expect(read(monto("Monto Q 30.00", "Monto Total Q 35.00")).amount).toBe(3_000);
  });

  it("queda vacío si dos Monto distintos se contradicen", (): void => {
    expect(read(monto("Monto Q 30.00", "Monto Q 40.00")).amount).toBeUndefined();
  });

  it("acepta un Monto repetido con el mismo valor", (): void => {
    expect(read(monto("Monto Q 30.00", "Monto Q 30.00")).amount).toBe(3_000);
  });

  it("toma la cantidad de la línea de abajo o de la de arriba del rótulo", (): void => {
    expect(read("Monto a transferir\nQ250.50").amount).toBe(25_050);
    expect(read("Q250.50\nMonto a transferir").amount).toBe(25_050);
  });

  it("queda vacío si la cantidad de arriba y la de abajo del rótulo no coinciden", (): void => {
    expect(read("Q250.50\nMonto a transferir\nQ251.00").amount).toBeUndefined();
  });

  it("no toma como monto la cuenta GTQ de origen", (): void => {
    expect(read("Cuenta origen:\nGTQ 1234.00\nMonto a transferir")).not.toHaveProperty("amount");
  });
});

describe("fecha", (): void => {
  it("lee día/mes/año: 05/12/2026 es 5 de diciembre, no 12 de mayo", (): void => {
    expect(read("Fecha 05/12/2026").paidAt).toBe("2026-12-05");
  });

  it("acepta guiones y fechas de un solo dígito", (): void => {
    expect(read("Fecha 5-1-2026").paidAt).toBe("2026-01-05");
  });

  it("lee fechas escritas con mes en texto, con o sin 'de'", (): void => {
    expect(read("Fecha 15 de julio de 2026").paidAt).toBe("2026-07-15");
    expect(read("Fecha 3 de Setiembre 2026").paidAt).toBe("2026-09-03");
    expect(read("Fecha 1 diciembre 2026").paidAt).toBe("2026-12-01");
  });

  it("no lee un mes en texto que no existe", (): void => {
    expect(read("Fecha 15 juli 2026").paidAt).toBeUndefined();
    expect(read("Fecha 15 foo 2026").paidAt).toBeUndefined();
  });

  it("descarta fechas imposibles como 30 de febrero o mes 13", (): void => {
    expect(read("Fecha 30/02/2026").paidAt).toBeUndefined();
    expect(read("Fecha 10/13/2026").paidAt).toBeUndefined();
    expect(read("Fecha 00/05/2026").paidAt).toBeUndefined();
  });

  it("acepta 29 de febrero en año bisiesto y lo rechaza en otro año", (): void => {
    expect(read("Fecha 29/02/2028", "2028-03-01").paidAt).toBe("2028-02-29");
    expect(read("Fecha 29/02/2027", "2027-03-01").paidAt).toBeUndefined();
  });

  it("descarta una fecha futura respecto a hoy", (): void => {
    expect(read("Fecha 30/12/2026").paidAt).toBeUndefined();
    expect(read("Fecha 01/01/2027").paidAt).toBeUndefined();
  });

  it("acepta la fecha de hoy", (): void => {
    expect(read("Fecha 29/12/2026").paidAt).toBe("2026-12-29");
  });

  it("usa la fecha de hoy que recibe, no el reloj", (): void => {
    expect(read("Fecha 29/12/2026", "2026-12-28").paidAt).toBeUndefined();
  });

  it("si hay dos fechas distintas y ninguna dice Fecha, queda vacía", (): void => {
    expect(read("16/12/2026\n15/12/2026").paidAt).toBeUndefined();
  });

  it("si hay dos fechas distintas y solo una dice Fecha, usa la marcada", (): void => {
    expect(read("Fecha 15 julio 2026\n16/12/2026").paidAt).toBe("2026-07-15");
  });

  it("si dos fechas marcadas con Fecha se contradicen, queda vacía", (): void => {
    expect(read("Fecha 15/07/2026\nFecha 16/07/2026").paidAt).toBeUndefined();
  });

  it("la misma fecha repetida no es ambigua", (): void => {
    expect(read("Fecha 15/07/2026\n15/07/2026").paidAt).toBe("2026-07-15");
  });
});

describe("banco", (): void => {
  it("reconoce el emisor en el encabezado aunque el destino sea otro banco", (): void => {
    expect(read("BAC\nHola\nFecha 15/07/2026\nBeneficiario\nBanrural").bank).toBe("BAC Credomatic");
  });

  it("no toma el banco destino cuando está fuera del encabezado", (): void => {
    const text: string = "Comprobante\nEnvío\nDetalle\nDestino\nBanrural\nMonto Q 10.00";
    expect(read(text)).not.toHaveProperty("bank");
  });

  it("queda vacío si el encabezado nombra dos bancos", (): void => {
    expect(read("BAC\nBanrural\nMonto Q 10.00").bank).toBeUndefined();
  });

  it("solo devuelve bancos de la lista de la aplicación", (): void => {
    expect(read("Banco Industrial\nMonto Q 10.00")).not.toHaveProperty("bank");
  });
});

describe("referencia", (): void => {
  it("lee el número con rótulo Ref, Referencia, Autorización o Comprobante", (): void => {
    expect(read("Referencia 555666").reference).toBe("555666");
    expect(read("Autorización 777888").reference).toBe("777888");
    expect(read("Autorización: 777888").reference).toBe("777888");
    expect(read("Numero Comprobante 12345678").reference).toBe("12345678");
  });

  it("quita prefijos como No. o Número antes del valor", (): void => {
    expect(read("Referencia No. 4455667").reference).toBe("4455667");
    expect(read("Ref. Nro 4455667").reference).toBe("4455667");
    expect(read("Número de referencia 4455667").reference).toBe("4455667");
  });

  it("lee el número cuando el rótulo queda solo y el valor va en la línea de abajo", (): void => {
    expect(read("Ref:\n123456789").reference).toBe("123456789");
  });

  it("acepta guiones dentro de la referencia", (): void => {
    expect(read("Referencia AB-123-456").reference).toBe("AB-123-456");
  });

  it("no acepta una referencia sin dígitos", (): void => {
    expect(read("Referencia ABCDEF").reference).toBeUndefined();
  });

  it("no acepta una referencia de menos de 3 caracteres", (): void => {
    expect(read("Ref: 12").reference).toBeUndefined();
  });

  it("no acepta una referencia de más de 60 caracteres", (): void => {
    expect(read(`Referencia ${"1".repeat(61)}`).reference).toBeUndefined();
    expect(read(`Referencia ${"1".repeat(60)}`).reference).toBe("1".repeat(60));
  });

  it("queda vacía si dos referencias distintas aparecen", (): void => {
    expect(read("Referencia 111222\nComprobante 333444").reference).toBeUndefined();
  });

  it("acepta la misma referencia repetida", (): void => {
    expect(read("Referencia 111222\nComprobante 111222").reference).toBe("111222");
  });

  it("no confunde el número de fecha con la referencia", (): void => {
    expect(read("Fecha 15/07/2026").reference).toBeUndefined();
  });
});
