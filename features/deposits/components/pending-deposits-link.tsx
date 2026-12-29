import { InboxIcon } from "lucide-react";
import Link from "next/link";

/** Aviso de depósitos por revisar. No aparece si no hay. */
export function PendingDepositsLink({ count }: { count: number }): React.ReactElement | null {
  if (count === 0) return null;
  return (
    <Link
      href="/acreedor/depositos"
      className="flex min-h-12 items-center gap-3 rounded-lg border bg-card px-4 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <InboxIcon className="size-4 text-primary" aria-hidden="true" />
      {count === 1 ? "1 depósito por revisar" : `${count} depósitos por revisar`}
    </Link>
  );
}
