import Link from "next/link";
import { Button } from "@/components/ui/button";

interface PagerProps {
  label: string;
  previousHref: string | null;
  nextHref: string | null;
}

export function Pager({ label, previousHref, nextHref }: PagerProps): React.ReactElement | null {
  if (!previousHref && !nextHref) return null;
  return (
    <nav aria-label="Paginación" className="flex items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="flex gap-2">
        {previousHref ? (
          <Button asChild variant="outline">
            <Link href={previousHref}>Anterior</Link>
          </Button>
        ) : null}
        {nextHref ? (
          <Button asChild variant="outline">
            <Link href={nextHref}>Siguiente</Link>
          </Button>
        ) : null}
      </div>
    </nav>
  );
}
