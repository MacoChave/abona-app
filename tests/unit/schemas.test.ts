import { describe, expect, it } from "vitest";
import {
  createUserSchema,
  listUsersSchema,
  setPasswordSchema,
  updateUserSchema,
  type CreateUserInput,
} from "@/features/users/schemas";
import { toFieldErrors } from "@/lib/action-result";

const validUser: CreateUserInput = {
  name: "  Ana López ",
  email: " Ana@Correo.COM ",
  phone: "5555 1234",
  roles: ["deudor", "acreedor", "deudor"],
};

describe("createUserSchema", (): void => {
  it("normaliza nombre, correo y roles", (): void => {
    expect(createUserSchema.parse(validUser)).toEqual({
      name: "Ana López",
      email: "ana@correo.com",
      phone: "5555 1234",
      roles: ["acreedor", "deudor"],
    });
  });

  it("trata el teléfono vacío como ausente", (): void => {
    expect(createUserSchema.parse({ ...validUser, phone: "  " }).phone).toBeUndefined();
  });

  it.each([
    ["name", { name: "A" }],
    ["email", { email: "ana@" }],
    ["phone", { phone: "abc" }],
    ["roles", { roles: [] }],
    ["roles", { roles: ["superadmin"] }],
  ])("rechaza %s no válido", (field: string, change: object): void => {
    const result: ReturnType<typeof createUserSchema.safeParse> = createUserSchema.safeParse({
      ...validUser,
      ...change,
    });
    expect(result.success).toBe(false);
    expect(Object.keys(toFieldErrors(result.error!))).toEqual([field]);
  });
});

describe("updateUserSchema", (): void => {
  it("rechaza identificadores que no son ObjectId", (): void => {
    const input: object = { ...validUser, id: { $ne: null } };
    expect(updateUserSchema.safeParse(input).success).toBe(false);
  });
});

describe("listUsersSchema", (): void => {
  it("ignora filtros no válidos de la URL", (): void => {
    expect(
      listUsersSchema.parse({ q: ["a", "b"], rol: "otro", estado: "", pagina: "-3" }),
    ).toEqual({ q: "", rol: undefined, estado: undefined, pagina: 1 });
  });
});

describe("setPasswordSchema", (): void => {
  it("exige longitud mínima y confirmación igual", (): void => {
    expect(setPasswordSchema.safeParse({ password: "corta", confirmation: "corta" }).success).toBe(
      false,
    );
    expect(
      setPasswordSchema.safeParse({ password: "clave-segura-1", confirmation: "otra" }).success,
    ).toBe(false);
    expect(
      setPasswordSchema.safeParse({ password: "clave-segura-1", confirmation: "clave-segura-1" })
        .success,
    ).toBe(true);
  });
});
