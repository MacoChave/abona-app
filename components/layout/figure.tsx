import { cn } from "@/lib/utils";

interface FigureProps {
  label: string;
  value: string;
  isAlert?: boolean;
}

/** Una cifra grande con su nombre, dentro de un `dl`. */
export function Figure({ label, value, isAlert = false }: FigureProps): React.ReactElement {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn("text-3xl font-semibold tracking-tight tabular-nums", isAlert && "text-destructive")}>
        {value}
      </dd>
    </div>
  );
}
