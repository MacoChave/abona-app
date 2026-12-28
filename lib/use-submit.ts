"use client";

import { useState, useTransition } from "react";
import type { z } from "zod";
import { toFieldErrors, type ActionResult, type FieldErrors } from "@/lib/action-result";

interface SubmitState {
  message: string | null;
  errors: FieldErrors;
}

export interface Submit<Input> {
  isPending: boolean;
  /** Error general; los que son de un campo van en `errors`. */
  message: string | null;
  errors: FieldErrors;
  submit: (input: Input) => void;
}

const CLEAN: SubmitState = { message: null, errors: {} };

/** Valida en el navegador con el esquema del servidor y, si pasa, llama a la acción. */
export function useSubmit<Input, T>(
  schema: z.ZodType<unknown, Input>,
  action: (input: Input) => Promise<ActionResult<T>>,
  onSaved: (data: T) => void,
): Submit<Input> {
  const [state, setState]: [SubmitState, (value: SubmitState) => void] =
    useState<SubmitState>(CLEAN);
  const [isPending, startTransition]: [boolean, React.TransitionStartFunction] = useTransition();

  function submit(input: Input): void {
    const parsed: z.ZodSafeParseResult<unknown> = schema.safeParse(input);
    if (!parsed.success) {
      setState({ message: "Revisa los campos marcados.", errors: toFieldErrors(parsed.error) });
      return;
    }
    setState(CLEAN);
    startTransition(async (): Promise<void> => {
      const result: ActionResult<T> = await action(input);
      if (result.ok) onSaved(result.data);
      else setState({ message: result.message, errors: result.fieldErrors ?? {} });
    });
  }

  return { isPending, ...state, submit };
}
