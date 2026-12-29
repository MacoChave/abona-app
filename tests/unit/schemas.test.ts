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
  username: " Ana.Lopez ",
  email: " Ana@Correo.COM ",
  phone: "5555 1234",
  roles: ["deudor", "acreedor", "deudor"],
};

describe("createUserSchema", (): void => {
  it("normaliza nombre, usuario, correo y roles", (): void => {
    expect(createUserSchema.parse(validUser)).toEqual({
      name: "Ana López",
      username: "ana.lopez",
      email: "ana@correo.com",
      phone: "5555 1234",
      roles: ["acreedor", "deudor"],
    });
  });

  it("trata el teléfono vacío como ausente", (): void => {
    expect(createUserSchema.parse({ ...validUser, phone: "  " }).phone).toBeUndefined();
  });

  it("admite no dar correo y rechaza el marcador interno", (): void => {
    expect(createUserSchema.parse({ ...validUser, email: " " }).email).toBeUndefined();
    expect(createUserSchema.safeParse({ ...validUser, email: "x@sin-correo.invalid" }).success).toBe(false);
  });

  it.each([
    ["name", { name: "A" }],
    ["username", { username: "ab" }],
    ["username", { username: "ana lópez" }],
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
    expect(Object.keys(toFieldErrors(result.error!))[0]).toBe(field);
  });
});

describe("updateUserSchema", (): void => {
  const validUpdate: object = {
    id: "0".repeat(23) + "1",
    name: "Ana López",
    email: "ana@abona.gt",
    phone: "5555 1234",
    roles: ["deudor"],
  };

  it("rechaza identificadores que no son ObjectId", (): void => {
    const input: object = { ...validUser, id: { $ne: null } };
    expect(updateUserSchema.safeParse(input).success).toBe(false);
  });

  it.each(["email", "phone"])("rechaza si falta %s (omitirlo no es quitar el dato)", (field: string): void => {
    const input: Record<string, unknown> = { ...validUpdate };
    delete input[field];
    const result: ReturnType<typeof updateUserSchema.safeParse> = updateUserSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(Object.keys(toFieldErrors(result.error!))).toContain(field);
  });

  it("acepta cadena vacía para quitar correo y teléfono, y los deja en ausente", (): void => {
    const parsed: ReturnType<typeof updateUserSchema.parse> = updateUserSchema.parse({
      ...validUpdate,
      email: "",
      phone: "  ",
    });
    expect(parsed.email).toBeUndefined();
    expect(parsed.phone).toBeUndefined();
  });

  it("sigue validando el formato cuando el valor no está vacío", (): void => {
    expect(updateUserSchema.safeParse({ ...validUpdate, email: "ana@" }).success).toBe(false);
    expect(updateUserSchema.safeParse({ ...validUpdate, phone: "abc" }).success).toBe(false);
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
