import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";
import mongoose from "mongoose";
import { z } from "zod";
import { createUserSchema, type CreateUserData } from "@/features/users/schemas";
import { createUser, prepareAccessReset, type UserListItem } from "@/features/users/service";
import { createAccessLink, type AccessLink } from "@/lib/auth/access-link";
import { connectDb } from "@/lib/db";
import { UserModel, type UserRecord } from "@/models/user";

/** Crea el primer admin, o genera otro enlace si ese admin ya existe. */
async function main(): Promise<void> {
  const { values }: { values: { email?: string; name?: string } } = parseArgs({
    options: { email: { type: "string" }, name: { type: "string" } },
  });
  const parsed: z.ZodSafeParseResult<CreateUserData> = createUserSchema.safeParse({
    ...values,
    roles: ["admin"],
  });
  if (!parsed.success) {
    throw new Error(
      `Uso: npm run admin:create -- --email correo --name "Nombre"\n${z.prettifyError(parsed.error)}`,
    );
  }

  await connectDb();
  const existing: UserRecord | null = await UserModel.findOne({
    email: parsed.data.email,
  }).lean<UserRecord>();
  if (existing && !existing.roles.includes("admin")) {
    throw new Error("Ese correo ya pertenece a un usuario sin rol de admin.");
  }

  const admin: UserListItem = existing
    ? await prepareAccessReset(null, existing._id.toString())
    : await createUser(null, parsed.data);
  const link: AccessLink = await createAccessLink(admin.id, admin.status);
  console.log(`Admin: ${admin.email}\nAbre este enlace para crear la contraseña:\n${link.url}`);
  // Better Auth crea sus índices en segundo plano y no avisa cuando termina.
  await wait(1_000);
}

main()
  .catch((error: unknown): void => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally((): Promise<void> => mongoose.disconnect());
