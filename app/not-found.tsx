import Link from "next/link";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";

export default async function NotFound(): Promise<React.ReactElement> {
  // Una página compilada de antemano no puede llevar el nonce de la política de contenido.
  await connection();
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
