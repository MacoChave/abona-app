import { STATUS_LABELS, type UserStatus } from "@/features/users/constants";
import { cn } from "@/lib/utils";

const STATUS_DOTS: Record<UserStatus, string> = {
  invited: "bg-amber-500",
  active: "bg-primary",
  disabled: "bg-muted-foreground",
};

interface StatusLabelProps {
  status: UserStatus;
  className?: string;
}

export function StatusLabel({ status, className }: StatusLabelProps): React.ReactElement {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm", className)}>
      <span className={cn("size-2 rounded-full", STATUS_DOTS[status])} aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}
