"use client";

import { HardDriveIcon, LogOutIcon, UserRoundIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth/client";

interface UserMenuProps {
  name: string;
  username: string;
  /** Solo el acreedor conecta su Google Drive. */
  showDrive: boolean;
}

export function UserMenu({ name, username, showDrive }: UserMenuProps): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();

  async function handleSignOut(): Promise<void> {
    const { error }: { error: unknown } = await authClient.signOut();
    if (error) {
      toast.error("No se pudo cerrar la sesión. Vuelve a intentarlo.");
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-lg" aria-label="Tu cuenta">
          <UserRoundIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>
          <span className="block truncate">{name}</span>
          <span className="block truncate font-normal text-muted-foreground">@{username}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {showDrive ? (
          <DropdownMenuItem asChild>
            <Link href="/acreedor/drive">
              <HardDriveIcon />
              Google Drive
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={(): void => void handleSignOut()}>
          <LogOutIcon />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
