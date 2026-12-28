"use client";

import { useId, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface TextFieldProps extends Omit<React.ComponentProps<"input">, "onChange" | "value"> {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  error?: string;
  hint?: React.ReactNode;
  /** "Q" o "%" junto al campo. */
  prefix?: string;
  suffix?: string;
}

export function TextField({
  label,
  value,
  onValueChange,
  error,
  hint,
  prefix,
  suffix,
  className,
  ...props
}: TextFieldProps): React.ReactElement {
  const id: string = useId();
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        {prefix ? <Affix className="left-3">{prefix}</Affix> : null}
        <Input
          id={id}
          value={value}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          className={cn(prefix && "pl-8", suffix && "pr-8", className)}
          onChange={(event: React.ChangeEvent<HTMLInputElement>): void =>
            onValueChange(event.target.value)
          }
          {...props}
        />
        {suffix ? <Affix className="right-3">{suffix}</Affix> : null}
      </div>
      {hint ? <FieldDescription>{hint}</FieldDescription> : null}
      <FieldError>{error}</FieldError>
    </Field>
  );
}

function Affix({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-y-0 flex items-center text-sm text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function MoneyField(props: TextFieldProps): React.ReactElement {
  return <TextField prefix="Q" inputMode="decimal" placeholder="0.00" {...props} />;
}

export function FormMessage({ message }: { message: string | null }): React.ReactElement | null {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

interface FormDialogProps {
  trigger: React.ReactElement;
  title: string;
  description: string;
  /** Se monta al abrir, así cada apertura empieza con los datos guardados. */
  children: (close: () => void) => React.ReactNode;
}

export function FormDialog({
  trigger,
  title,
  description,
  children,
}: FormDialogProps): React.ReactElement {
  const [open, setOpen]: [boolean, (value: boolean) => void] = useState<boolean>(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children((): void => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

interface FormProps {
  message: string | null;
  isPending: boolean;
  submitLabel: string;
  onSubmit: () => void;
  children: React.ReactNode;
}

export function Form({
  message,
  isPending,
  submitLabel,
  onSubmit,
  children,
}: FormProps): React.ReactElement {
  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(event: React.FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
      <FormMessage message={message} />
      <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
        {isPending ? "Guardando…" : submitLabel}
      </Button>
    </form>
  );
}
