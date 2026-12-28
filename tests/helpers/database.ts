import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { connectDb } from "@/lib/db";

// Cada archivo de pruebas usa su propia base, así pueden correr en paralelo.
const uri: URL = new URL(
  process.env.TEST_MONGODB_URI ?? "mongodb://localhost:27018/?directConnection=true",
);
uri.pathname = `/abona_test_${randomUUID().slice(0, 8)}`;

process.env.MONGODB_URI = uri.toString();
process.env.BETTER_AUTH_SECRET = "secreto-solo-para-pruebas-0123456789";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";

beforeAll(async (): Promise<void> => {
  await connectDb();
});

beforeEach(async (): Promise<void> => {
  const collections: { collectionName: string }[] = await mongoose.connection.db!.collections();
  await Promise.all(
    collections.map(({ collectionName }: { collectionName: string }) =>
      mongoose.connection.collection(collectionName).deleteMany({}),
    ),
  );
});

afterAll(async (): Promise<void> => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
