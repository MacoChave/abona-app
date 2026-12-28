import { Brand } from "@/components/layout/brand";

interface AuthShellProps {
  title: string;
  description: string;
  children?: React.ReactNode;
}

export function AuthShell({ title, description, children }: AuthShellProps): React.ReactElement {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-8 px-4 pt-12 pb-10 sm:justify-center sm:pt-10">
      <Brand className="text-lg" />
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {children}
    </main>
  );
}
