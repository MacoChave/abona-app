import { Badge } from "@/components/ui/badge";
import { DEPOSIT_STATUS_LABELS, type DepositStatus } from "@/features/deposits/constants";
import { cn } from "@/lib/utils";

const CLASSES: Record<DepositStatus, string> = {
  pending: "",
  approved: "border-primary/40 text-primary",
  rejected: "border-destructive/40 text-destructive",
  voided: "text-muted-foreground",
};

export function DepositStatusBadge({ status }: { status: DepositStatus }): React.ReactElement {
  return (
    <Badge variant="outline" className={cn("bg-card", CLASSES[status])}>
      {DEPOSIT_STATUS_LABELS[status]}
    </Badge>
  );
}
