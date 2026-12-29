import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage, PublicSection } from "@/components/layout/public-page";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Qué es Abona" };

/** Página principal que se registra en Google: explica la aplicación sin iniciar sesión. */
export default function AboutPage(): React.ReactElement {
  return (
    <PublicPage
      title="Cuentas en común, préstamos y depósitos en un solo lugar"
      description="Abona ayuda a quien presta o reparte gastos a saber cuánto le deben, y a cada deudor a saber cuánto le falta."
    >
      <PublicSection title="Qué puedes hacer">
        <ul>
          <li>Repartir un gasto entre varias personas, una vez o cada mes.</li>
          <li>Llevar préstamos por cuotas.</li>
          <li>Recibir depósitos con su comprobante, y aprobarlos o rechazarlos.</li>
          <li>Compartir con cada deudor un enlace con su saldo y su historial.</li>
        </ul>
      </PublicSection>
      <PublicSection title="Por qué se conecta con Google Drive">
        <p>
          Los comprobantes se guardan en el Google Drive del acreedor, en la carpeta que él elige para cada cuenta.
          Abona solo ve las carpetas que él autoriza y los archivos que guarda en ellas. Conectarlo es opcional.
        </p>
      </PublicSection>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/registro">Crear cuenta</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/login">Iniciar sesión</Link>
        </Button>
      </div>
    </PublicPage>
  );
}
