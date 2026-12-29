import "server-only";
import { connectDb } from "@/lib/db";
import { RateWindowModel, type RateWindowRecord } from "@/models/rate-window";

export interface RateLimit {
  max: number;
  windowMs: number;
}

function isDuplicateKey(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === 11000;
}

/** Cuenta un intento y dice si todavía cabe en la ventana actual. */
export async function takeAttempt(
  scope: string,
  { max, windowMs }: RateLimit,
  now: number = Date.now(),
): Promise<boolean> {
  await connectDb();
  const window: number = Math.floor(now / windowMs);
  const increment = (): Promise<RateWindowRecord | null> =>
    RateWindowModel.findOneAndUpdate(
      { _id: `${scope}:${window}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 1) * windowMs) } },
      { upsert: true, returnDocument: "after" },
    ).lean<RateWindowRecord>();
  const record: RateWindowRecord | null = await increment().catch(
    (error: unknown): Promise<RateWindowRecord | null> => {
      // Dos primeros intentos a la vez: uno crea la ventana y el otro repite.
      if (isDuplicateKey(error)) return increment();
      throw error;
    },
  );
  return (record?.count ?? 1) <= max;
}
