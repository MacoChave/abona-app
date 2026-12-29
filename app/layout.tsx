import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/ui/sonner";
import { PwaSetup } from "@/features/pwa/components/pwa-setup";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Abona", template: "%s · Abona" },
  description: "Cuentas en común, préstamos y depósitos en un solo lugar.",
  appleWebApp: { capable: true, title: "Abona", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-180.png" },
};

export const viewport: Viewport = { themeColor: "#0b5d4b", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">): React.ReactElement {
  return (
    <html lang="es-GT" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        {children}
        <Toaster position="top-center" />
        <PwaSetup />
      </body>
    </html>
  );
}
