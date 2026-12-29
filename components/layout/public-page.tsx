import Link from "next/link";
import { connection } from "next/server";
import { Brand } from "@/components/layout/brand";
import { getEnv } from "@/lib/env";

const LINKS: { href: string; label: string }[] = [
  { href: "/acerca", label: "Qué es Abona" },
  { href: "/privacidad", label: "Privacidad" },
  { href: "/terminos", label: "Términos" },
];

export function PublicLinks(): React.ReactElement {
  return (
    <nav aria-label="Información" className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
      {LINKS.map(({ href, label }: { href: string; label: string }): React.ReactElement => (
        <Link key={href} href={href} className="underline-offset-4 hover:underline">
          {label}
        </Link>
      ))}
    </nav>
  );
}

interface PublicPageProps {
  title: string;
  description: string;
  children: React.ReactNode;
}

/** Página que se abre sin iniciar sesión. Google las pide para mostrar su pantalla de permiso. */
export async function PublicPage({
  title,
  description,
  children,
}: PublicPageProps): Promise<React.ReactElement> {
  // La política de contenido usa un nonce por petición, así que no puede ser estática.
  await connection();
  return (
    <main className="mx-auto w-full max-w-xl flex-1 space-y-8 px-4 pt-10 pb-10">
      <Link href="/login" aria-label="Abona, iniciar sesión" className="inline-block">
        <Brand className="text-lg" />
      </Link>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {children}
      <PublicLinks />
    </main>
  );
}

export function PublicSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <section className="space-y-2 leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Contact(): React.ReactElement {
  const email: string | undefined = getEnv().CONTACT_EMAIL;
  if (!email) return <p>Escribe a quien administra Abona o a quien te invitó.</p>;
  return (
    <p>
      Escribe a{" "}
      <a href={`mailto:${email}`} className="font-medium break-words text-primary underline underline-offset-4">
        {email}
      </a>
      .
    </p>
  );
}
