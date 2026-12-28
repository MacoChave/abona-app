"use client";

import { useState, useTransition } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_ROLE,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLES,
  type Role,
} from "@/features/users/constants";
import type { UserListItem } from "@/features/users/service";
import type { ActionResult, FieldErrors } from "@/lib/action-result";

export interface UserFormValues {
  name: string;
  email: string;
  phone: string;
  roles: Role[];
}

interface UserFormProps<T> {
  /** Sin usuario, el formulario crea uno nuevo con el rol por defecto. */
  user?: UserListItem;
  submitLabel: string;
  /** Un acreedor no elige roles: siempre crea deudores. */
  hasRoles?: boolean;
  /** Valida en el navegador con el mismo esquema que usa el servidor. */
  validate: (values: UserFormValues) => FieldErrors | null;
  save: (values: UserFormValues) => Promise<ActionResult<T>>;
  onSaved: (data: T) => void;
}

type FormState = { message: string | null; fieldErrors: FieldErrors };

const CLEAN_STATE: FormState = { message: null, fieldErrors: {} };

function readValues(form: HTMLFormElement): UserFormValues {
  const data: FormData = new FormData(form);
  return {
    name: String(data.get("name") ?? ""),
    email: String(data.get("email") ?? ""),
    phone: String(data.get("phone") ?? ""),
    roles: data.getAll("roles") as Role[],
  };
}

export function UserForm<T>({
  user,
  submitLabel,
  hasRoles = true,
  validate,
  save,
  onSaved,
}: UserFormProps<T>): React.ReactElement {
  const [state, setState]: [FormState, (value: FormState) => void] =
    useState<FormState>(CLEAN_STATE);
  const [isPending, startTransition]: [boolean, React.TransitionStartFunction] = useTransition();
  const { message, fieldErrors }: FormState = state;
  const initialRoles: Role[] = user?.roles ?? [DEFAULT_ROLE];

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const values: UserFormValues = readValues(event.currentTarget);
    const errors: FieldErrors | null = validate(values);
    if (errors) {
      setState({ message: null, fieldErrors: errors });
      return;
    }
    setState(CLEAN_STATE);
    startTransition(async (): Promise<void> => {
      const result: ActionResult<T> = await save(values);
      if (result.ok) onSaved(result.data);
      else setState({ message: result.message, fieldErrors: result.fieldErrors ?? {} });
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {message && Object.keys(fieldErrors).length === 0 ? (
        <Alert variant="destructive">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup className="gap-5">
        <Field data-invalid={Boolean(fieldErrors.name)}>
          <FieldLabel htmlFor="name">Nombre</FieldLabel>
          <Input
            id="name"
            name="name"
            autoComplete="off"
            defaultValue={user?.name}
            aria-invalid={Boolean(fieldErrors.name)}
          />
          <FieldError>{fieldErrors.name?.[0]}</FieldError>
        </Field>
        <Field data-invalid={Boolean(fieldErrors.email)}>
          <FieldLabel htmlFor="email">Correo</FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="off"
            defaultValue={user?.email}
            readOnly={Boolean(user)}
            className="read-only:bg-muted read-only:text-muted-foreground"
            aria-invalid={Boolean(fieldErrors.email)}
          />
          {user ? <FieldDescription>El correo identifica al usuario y no cambia.</FieldDescription> : null}
          <FieldError>{fieldErrors.email?.[0]}</FieldError>
        </Field>
        <Field data-invalid={Boolean(fieldErrors.phone)}>
          <FieldLabel htmlFor="phone">Teléfono (opcional)</FieldLabel>
          <Input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="off"
            defaultValue={user?.phone ?? ""}
            aria-invalid={Boolean(fieldErrors.phone)}
          />
          <FieldError>{fieldErrors.phone?.[0]}</FieldError>
        </Field>
        {hasRoles ? (
        <FieldSet className="gap-3">
          <FieldLegend variant="label" className="mb-3">
            Roles
          </FieldLegend>
          {ROLES.map((role: Role): React.ReactElement => (
            <Field key={role} orientation="horizontal">
              <Checkbox
                id={`role-${role}`}
                name="roles"
                value={role}
                defaultChecked={initialRoles.includes(role)}
              />
              <FieldContent className="gap-0.5">
                <FieldLabel htmlFor={`role-${role}`}>{ROLE_LABELS[role]}</FieldLabel>
                <FieldDescription>{ROLE_DESCRIPTIONS[role]}</FieldDescription>
              </FieldContent>
            </Field>
          ))}
          <FieldError>{fieldErrors.roles?.[0]}</FieldError>
        </FieldSet>
        ) : null}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Guardando…" : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
