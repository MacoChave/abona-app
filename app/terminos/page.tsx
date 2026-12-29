import type { Metadata } from "next";
import { Contact, PublicPage, PublicSection } from "@/components/layout/public-page";

export const metadata: Metadata = { title: "Términos del servicio" };

export default function TermsPage(): React.ReactElement {
  return (
    <PublicPage title="Términos del servicio" description="Vigentes desde el 29 de diciembre de 2026.">
      <PublicSection title="Qué hace Abona">
        <p>
          Abona lleva el registro de gastos compartidos, préstamos y depósitos entre personas. No es un banco: no
          recibe, guarda ni transfiere dinero, y no participa en los acuerdos entre acreedor y deudor.
        </p>
      </PublicSection>
      <PublicSection title="Tu cuenta">
        <ul>
          <li>Cuida tu contraseña y tus enlaces. Quien tenga el enlace de un deudor puede ver su saldo.</li>
          <li>Registra datos verdaderos y sube solo comprobantes que puedas compartir.</li>
          <li>Si agregas a otra persona, asegúrate de poder compartir sus datos.</li>
          <li>Podemos desactivar una cuenta que se use para engañar o dañar a otras personas.</li>
        </ul>
      </PublicSection>
      <PublicSection title="Depósitos y saldos">
        <p>
          El acreedor decide si aprueba un depósito. Los saldos dependen de lo que registran las personas, así que
          revísalos antes de pagar o cobrar.
        </p>
      </PublicSection>
      <PublicSection title="Disponibilidad">
        <p>
          El servicio se ofrece como está y puede fallar o cambiar. Conserva una copia de los comprobantes
          importantes. Si cambiamos estos términos, publicaremos aquí la nueva versión.
        </p>
      </PublicSection>
      <PublicSection title="Contacto">
        <Contact />
      </PublicSection>
    </PublicPage>
  );
}
