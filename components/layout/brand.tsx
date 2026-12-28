import { cn } from "@/lib/utils";

export function Brand({ className }: { className?: string }): React.ReactElement {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold", className)}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect width="32" height="32" rx="8" className="fill-primary" />
        <path
          d="M9 11h14M9 16h14M9 21h7"
          className="stroke-primary-foreground"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="21.5" cy="21.5" r="2.5" fill="#f2b84b" />
      </svg>
      Abona
    </span>
  );
}
