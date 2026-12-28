import { AUDIT_ACTION_LABELS, type AuditAction } from "@/features/audit/constants";
import type { AuditEntry } from "@/features/audit/service";
import { formatDateTime } from "@/lib/format";

const FIELD_LABELS: Record<string, string> = {
  name: "nombre",
  phone: "teléfono",
  email: "correo",
  roles: "roles",
};

/** Acciones en las que la persona es a la vez autora y objeto. */
const SELF_ACTIONS: readonly AuditAction[] = ["user.registered", "user.activated"];

export function AuditList({ entries }: { entries: AuditEntry[] }): React.ReactElement {
  if (entries.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-4 py-10 text-center text-muted-foreground">
        No hay movimientos en esta página.
      </p>
    );
  }
  return (
    <ol className="divide-y rounded-lg border bg-card">
      {entries.map((entry: AuditEntry): React.ReactElement => (
        <li
          key={entry.id}
          className="flex flex-col gap-1 px-4 py-3 md:flex-row md:items-baseline md:justify-between md:gap-6"
        >
          <div className="min-w-0">
            <p className="break-words">
              <span className="font-medium">{entry.actorName}</span>{" "}
              {AUDIT_ACTION_LABELS[entry.action].toLowerCase()}
              {SELF_ACTIONS.includes(entry.action) ? null : (
                <>
                  {" "}
                  <span className="font-medium">
                    {entry.isSelf ? "su propio usuario" : entry.targetName}
                  </span>
                </>
              )}
            </p>
            {entry.changedFields.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                Cambió:{" "}
                {entry.changedFields
                  .map((field: string): string => FIELD_LABELS[field] ?? field)
                  .join(", ")}
              </p>
            ) : null}
          </div>
          <time
            dateTime={entry.createdAt.toISOString()}
            className="shrink-0 text-sm text-muted-foreground"
          >
            {formatDateTime(entry.createdAt)}
          </time>
        </li>
      ))}
    </ol>
  );
}
