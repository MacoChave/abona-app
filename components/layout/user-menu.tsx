"use client";

import { DownloadIcon, HardDriveIcon, LogOutIcon, UserRoundIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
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
import { IosInstallDialog } from "@/features/pwa/components/ios-install-dialog";
import { getInstallMode, promptInstall, subscribeInstall, type InstallMode } from "@/features/pwa/install";
import { clearSharedFile } from "@/features/pwa/shared-file";
import { authClient } from "@/lib/auth/client";

interface UserMenuProps {
  name: string;
  username: string;
  /** Solo el acreedor conecta su Google Drive. */
  showDrive: boolean;
}

export function UserMenu({ name, username, showDrive }: UserMenuProps): React.ReactElement {
  const router: ReturnType<typeof useRouter> = useRouter();
  const installMode: InstallMode = useSyncExternalStore(
    subscribeInstall,
    getInstallMode,
    (): InstallMode => "none",
  );
  const [isIosHelpOpen, setIosHelpOpen]: [boolean, (value: boolean) => void] = useState<boolean>(false);

  async function handleSignOut(): Promise<void> {
    const { error }: { error: unknown } = await authClient.signOut();
    if (error) {
      toast.error("No se pudo cerrar la sesión. Vuelve a intentarlo.");
      return;
    }
    await clearSharedFile();
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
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
          {installMode === "none" ? null : (
            <DropdownMenuItem
              onSelect={(): void => {
                if (installMode === "ios") setIosHelpOpen(true);
                else void promptInstall();
              }}
            >
              <DownloadIcon />
              Instalar aplicación
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={(): void => void handleSignOut()}>
            <LogOutIcon />
            Cerrar sesión
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <IosInstallDialog open={isIosHelpOpen} onOpenChange={setIosHelpOpen} />
    </>
  );
}
