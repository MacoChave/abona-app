import type { Metadata } from "next";
import { Contact, PublicPage, PublicSection } from "@/components/layout/public-page";

export const metadata: Metadata = { title: "Política de privacidad" };

export default function PrivacyPage(): React.ReactElement {
  return (
    <PublicPage title="Política de privacidad" description="Vigente desde el 29 de diciembre de 2026.">
      <PublicSection title="Qué datos guardamos">
        <ul>
          <li>Tu nombre y usuario, y tu correo y teléfono si los das. La contraseña se guarda cifrada y no se puede leer.</li>
          <li>La dirección IP y el navegador con que inicias sesión, para proteger tu cuenta.</li>
          <li>Las cuentas en común, los cargos, las cuotas y los depósitos, con su banco y número de referencia.</li>
          <li>Un registro de los cambios hechos en usuarios, cuentas y depósitos.</li>
        </ul>
        <p>Un acreedor también puede registrar tu nombre y datos de contacto para agregarte a una cuenta.</p>
      </PublicSection>
      <PublicSection title="Google Drive">
        <p>Solo se usa si el acreedor conecta su cuenta de Google.</p>
        <ul>
          <li>
            <strong>A qué accede:</strong> al correo de esa cuenta, a las carpetas que el acreedor autoriza y a los
            comprobantes que Abona guarda en ellas. No ve el resto de su Drive.
          </li>
          <li>
            <strong>Para qué:</strong> para guardar los comprobantes en la carpeta de cada cuenta y mostrarlos al
            acreedor y al deudor de cada depósito.
          </li>
          <li>
            <strong>Qué guarda:</strong> el correo, un permiso cifrado y los identificadores de la carpeta y los
            archivos. Los comprobantes quedan en el Drive del acreedor, no en nuestra base de datos.
          </li>
          <li>
            <strong>Cómo se quita:</strong> con Desconectar en Abona, que borra el permiso, o en{" "}
            <a
              href="https://myaccount.google.com/permissions"
              className="font-medium text-primary underline underline-offset-4"
            >
              tu cuenta de Google
            </a>
            . Los archivos se quedan en el Drive.
          </li>
        </ul>
        <p>
          El uso y la transferencia de la información recibida de las API de Google cumplen la{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            className="font-medium text-primary underline underline-offset-4"
          >
            Política de Datos del Usuario de los Servicios de las API de Google
          </a>
          , incluidos los requisitos de uso limitado. No se usa para publicidad ni para entrenar modelos de
          inteligencia artificial.
        </p>
      </PublicSection>
      <PublicSection title="Quién puede verlos">
        <ul>
          <li>El acreedor ve sus cuentas, sus deudores y sus depósitos.</li>
          <li>El deudor ve su saldo, sus cargos y sus depósitos. También los ve quien tenga su enlace personal.</li>
          <li>Los administradores ven los usuarios, pero la aplicación no les muestra montos ni comprobantes.</li>
          <li>
            Usamos proveedores para operar: Vercel (servidor), MongoDB Atlas (base de datos), Google (comprobantes) y
            Sentry (errores, sin correos ni formularios).
          </li>
        </ul>
        <p>No vendemos tus datos ni mostramos publicidad.</p>
      </PublicSection>
      <PublicSection title="Cookies">
        <p>Solo usamos las necesarias para mantener tu sesión y conectar Google Drive.</p>
      </PublicSection>
      <PublicSection title="Cuánto tiempo y cómo borrarlos">
        <p>
          Guardamos los datos mientras tu cuenta exista. Puedes pedir una copia, una corrección o que los borremos.
          Si una cuenta en común tiene movimientos, el acreedor puede necesitar conservar ese historial.
        </p>
      </PublicSection>
      <PublicSection title="Contacto">
        <Contact />
      </PublicSection>
    </PublicPage>
  );
}
