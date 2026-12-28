"use client";

import { Button } from "@/components/ui/button";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps): React.ReactElement {
  return (
    <main className="mx-auto flex max-w-sm flex-1 flex-col justify-center gap-4 px-4">
      <h1 className="text-2xl font-semibold">Algo falló al cargar</h1>
      <p className="text-muted-foreground">
        Vuelve a intentarlo. Si sigue igual, avisa al administrador
        {error.digest ? ` con el código ${error.digest}` : ""}.
      </p>
      <Button className="w-fit" onClick={reset}>
        Reintentar
      </Button>
    </main>
  );
}
