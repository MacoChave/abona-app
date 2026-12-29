"use server";

import {
  reviewDepositSchema,
  voidDepositSchema,
  type ReviewDepositInput,
  type VoidDepositInput,
} from "@/features/deposits/schemas";
import { reviewDeposit, voidDeposit } from "@/features/deposits/service";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/run-action";

export async function reviewDepositAction(input: ReviewDepositInput): Promise<ActionResult<void>> {
  return runAction("acreedor", reviewDepositSchema, input, reviewDeposit);
}

export async function voidDepositAction(input: VoidDepositInput): Promise<ActionResult<void>> {
  return runAction("acreedor", voidDepositSchema, input, voidDeposit);
}
