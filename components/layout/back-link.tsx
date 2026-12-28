import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function BackLink({ href, label }: { href: string; label: string }): React.ReactElement {
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-3">
      <Link href={href}>
        <ArrowLeftIcon />
        {label}
      </Link>
    </Button>
  );
}
