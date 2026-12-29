import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { Brand } from "@/components/layout/brand";
import { PageHeader } from "@/components/layout/page-header";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounts/constants";
import { StatementView } from "@/features/reports/components/statement-view";
import { getStatement, type Statement } from "@/features/reports/statement";
import { findLinkParticipant } from "@/lib/link-token";
import type { ParticipantRecord } from "@/models/participant";

// Sin manifest: al agregarla a la pantalla de inicio se guarda este enlace y no la portada, que pide usuario.
export const metadata: Metadata = {
  title: "Tu cuenta",
  robots: { index: false, follow: false },
  manifest: null,
  appleWebApp: null,
};

/** Estado de cuenta de un deudor en una cuenta, sin iniciar sesión. */
export default async function LinkPage({ params }: PageProps<"/r/[token]">): Promise<React.ReactElement> {
  const { token }: { token: string } = await params;
  const participant: ParticipantRecord | null = await findLinkParticipant(token);
  const statement: Statement | null = participant && (await getStatement(participant));

  if (!statement) {
    return (
      <AuthShell
        title="Este enlace ya no sirve"
        description="Puede estar incompleto o la persona que te lo envió lo cambió. Pídele el enlace actual."
      />
    );
  }

  return (
    <>
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 w-full max-w-xl items-center gap-4 px-4">
          <Brand />
          <p className="ml-auto min-w-0 truncate text-sm text-muted-foreground">{statement.debtorName}</p>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 space-y-6 px-4 pt-6 pb-10">
        <PageHeader
          title={statement.accountName}
          description={`${ACCOUNT_TYPE_LABELS[statement.type]} con ${statement.creditorName}`}
        />
        <StatementView statement={statement} apiUrl={`/api/r/${token}/deposits`} />
      </main>
    </>
  );
}
