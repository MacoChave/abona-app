import { ShareLink } from "@/components/share/share-link";
import type { UserAccessLink } from "@/features/users/actions";
import { formatDateTime } from "@/lib/format";

/** El enlace se ve una sola vez: en la base solo queda su hash. */
export function AccessLinkPanel({ link }: { link: UserAccessLink }): React.ReactElement {
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Comparte este enlace solo con {link.userName}. Sirve una vez y no se vuelve a mostrar. Vence:{" "}
        {formatDateTime(new Date(link.expiresAt))}
      </p>
      <ShareLink url={link.url} label="Enlace de acceso" title="Tu acceso a Abona" />
    </div>
  );
}
