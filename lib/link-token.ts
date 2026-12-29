import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Types } from "mongoose";
import { connectDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { ParticipantModel, type ParticipantRecord } from "@/models/participant";
import { UserModel } from "@/models/user";

type LinkOwner = Pick<ParticipantRecord, "_id" | "linkVersion">;

function sign({ _id, linkVersion }: LinkOwner, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${_id.toString()}:${linkVersion ?? 1}`)
    .digest("base64url");
}

/** Token del enlace de un deudor en una cuenta. null si falta LINK_SIGNING_SECRET. */
export function createLinkToken(participant: LinkOwner): string | null {
  const secret: string | undefined = getEnv().LINK_SIGNING_SECRET;
  return secret ? `${participant._id.toString()}.${sign(participant, secret)}` : null;
}

/** Dirección completa del enlace. null si falta LINK_SIGNING_SECRET. */
export function createLinkUrl(participant: LinkOwner): string | null {
  const token: string | null = createLinkToken(participant);
  return token ? new URL(`/r/${token}`, getEnv().BETTER_AUTH_URL).toString() : null;
}

/** null si el enlace no es válido, se revocó o está desactivado, o si el usuario del deudor lo está. */
export async function findLinkParticipant(token: string): Promise<ParticipantRecord | null> {
  const secret: string | undefined = getEnv().LINK_SIGNING_SECRET;
  const [id = "", signature = ""]: string[] = token.split(".");
  if (!secret || !/^[a-f\d]{24}$/.test(id)) return null;
  await connectDb();
  const participant: ParticipantRecord | null = await ParticipantModel.findById(
    new Types.ObjectId(id),
  ).lean<ParticipantRecord>();
  if (!participant || participant.linkEnabled === false) return null;
  const expected: Buffer = Buffer.from(sign(participant, secret));
  const received: Buffer = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  const isDisabled: boolean =
    participant.userId !== undefined &&
    (await UserModel.exists({ _id: participant.userId, status: "disabled" })) !== null;
  return isDisabled ? null : participant;
}
