import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound(): React.ReactElement {
  return (
    <main className="mx-auto flex max-w-sm flex-1 flex-col justify-center gap-4 px-4">
      <h1 className="text-2xl font-semibold">No encontramos esa página</h1>
      <p className="text-muted-foreground">Revisa la dirección o vuelve al inicio.</p>
      <Button asChild className="w-fit">
        <Link href="/">Ir al inicio</Link>
      </Button>
    </main>
  );
}
