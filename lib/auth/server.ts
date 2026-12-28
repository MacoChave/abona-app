import "server-only";
import type { Mongoose } from "mongoose";
import { createAuth, type Auth } from "@/lib/auth/options";
import { connectDb } from "@/lib/db";
import { getEnv } from "@/lib/env";

let authInstance: Auth | undefined;

export async function getAuth(): Promise<Auth> {
  const mongoose: Mongoose = await connectDb();
  authInstance ??= createAuth(mongoose, getEnv());
  return authInstance;
}
