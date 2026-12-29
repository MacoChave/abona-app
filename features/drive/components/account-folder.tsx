"use client";

import { ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, TextField } from "@/features/accounts/components/form-parts";
import { confirmFolderAction, linkFolderAction } from "@/features/drive/actions";
import { authorizeFolder } from "@/features/drive/picker";
import { linkFolderSchema } from "@/features/drive/schemas";
import type { DriveStatus, LinkFolderResult } from "@/features/drive/service";
import { toFieldErrors, type ActionResult } from "@/lib/action-result";

interface AccountFolderProps {
  accountId: string;
  isEditable: boolean;
  folderUrl: string | null;
  isMissing: boolean;
  status: DriveStatus;
  /** Cuenta de Google conectada. */
  email: string | null;
}

function describe({ status, folderUrl, isMissing }: AccountFolderProps): string {
  if (status === "unconfigured") {
    return "Google Drive todavía no está configurado. Por ahora los depósitos se registran sin comprobante.";
  }
  if (status === "revoked") {
    return "Google Drive se desconectó. Vuelve a conectarlo para recibir comprobantes.";
  }
  if (status === "disconnected") {
    return "Conecta tu Google Drive y pega el enlace de una carpeta tuya para recibir comprobantes.";
  }
  if (isMissing) {
    return "Ya no podemos guardar en la carpeta. Revisa que siga en tu Google Drive, o usa otra.";
  }
  return folderUrl
    ? "Los comprobantes de esta cuenta se guardan en su carpeta de Google Drive."
    : "Crea una carpeta en tu Google Drive y pega aquí su enlace para que tus deudores puedan subir comprobantes.";
}

export function AccountFolder(props: AccountFolderProps): React.ReactElement {
  const { accountId, isEditable, folderUrl, isMissing, status, email }: AccountFolderProps = props;
  const [isChanging, setIsChanging]: [boolean, (value: boolean) => void] = useState<boolean>(false);
  const canLink: boolean = status === "connected" && isEditable;
  const showsForm: boolean = canLink && (!folderUrl || isMissing || isChanging);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Carpeta de comprobantes</h2>
        <p className="text-sm text-muted-foreground">{describe(props)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {folderUrl ? (
          <Button asChild variant="outline">
            <a href={folderUrl} target="_blank" rel="noreferrer">
              <ExternalLinkIcon />
              Abrir en Drive
            </a>
          </Button>
        ) : null}
        {status === "disconnected" || status === "revoked" ? (
          <Button asChild variant="outline">
            <Link href="/acreedor/drive">Conectar Google Drive</Link>
          </Button>
        ) : null}
        {canLink && !showsForm ? (
          <Button variant="ghost" onClick={(): void => setIsChanging(true)}>
            Cambiar carpeta
          </Button>
        ) : null}
      </div>
      {showsForm ? (
        <FolderForm accountId={accountId} email={email} onSaved={(): void => setIsChanging(false)} />
      ) : null}
    </section>
  );
}

interface FolderFormProps {
  accountId: string;
  email: string | null;
  onSaved: () => void;
}

interface FormError {
  /** Error del enlace. */
  link?: string;
  message: string | null;
}

const NO_ERROR: FormError = { message: null };

function toFormError(result: Extract<ActionResult<unknown>, { ok: false }>): FormError {
  const link: string | undefined = result.fieldErrors?.link?.[0];
  return { link, message: link ? null : result.message };
}

/** Va en la página y no en un diálogo: uno modal bloquearía la ventana de Google. */
function FolderForm({ accountId, email, onSaved }: FolderFormProps): React.ReactElement {
  const [link, setLink]: [string, (value: string) => void] = useState<string>("");
  const [error, setError]: [FormError, (value: FormError) => void] = useState<FormError>(NO_ERROR);
  const [isPending, setIsPending]: [boolean, (value: boolean) => void] = useState<boolean>(false);

  /** null si quedó guardada. */
  async function save(): Promise<FormError | null> {
    const result: ActionResult<LinkFolderResult> = await linkFolderAction({ accountId, link });
    if (!result.ok) return toFormError(result);
    if (result.data.status === "saved") return null;

    const { folderId, picker }: Extract<LinkFolderResult, { status: "needs-access" }> = result.data;
    const isAuthorized: boolean = await authorizeFolder(picker, folderId);
    if (!isAuthorized) {
      return {
        message: `No se guardó porque faltó elegir la carpeta en la ventana de Google. Si salió vacía, la carpeta no es de ${email ?? "la cuenta conectada"}.`,
      };
    }
    const confirmed: ActionResult<void> = await confirmFolderAction({ accountId, folderId });
    return confirmed.ok ? null : toFormError(confirmed);
  }

  async function submit(): Promise<void> {
    const parsed: z.ZodSafeParseResult<unknown> = linkFolderSchema.safeParse({ accountId, link });
    if (!parsed.success) {
      setError({ link: toFieldErrors(parsed.error).link?.[0], message: null });
      return;
    }
    setError(NO_ERROR);
    setIsPending(true);
    const failure: FormError | null = await save().catch(
      (): FormError => ({ message: "No se pudo abrir la ventana de Google. Vuelve a intentarlo." }),
    );
    setIsPending(false);
    if (failure) {
      setError(failure);
      return;
    }
    toast.success("Carpeta guardada");
    onSaved();
  }

  return (
    <Form
      message={error.message}
      isPending={isPending}
      submitLabel="Guardar carpeta"
      onSubmit={(): void => void submit()}
    >
      <TextField
        label="Enlace de la carpeta"
        type="url"
        inputMode="url"
        placeholder="https://drive.google.com/drive/folders/…"
        value={link}
        error={error.link}
        hint={
          <>
            Usa una carpeta distinta para cada cuenta, del Google Drive de {email ?? "tu cuenta conectada"}. La
            primera vez, Google te pide elegirla para darle acceso a Abona.
          </>
        }
        onValueChange={(value: string): void => {
          setLink(value);
          setError(NO_ERROR);
        }}
      />
    </Form>
  );
}
