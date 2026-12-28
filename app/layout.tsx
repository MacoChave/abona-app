import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Abona", template: "%s · Abona" },
  description: "Cuentas en común, préstamos y depósitos en un solo lugar.",
};

export const viewport: Viewport = { themeColor: "#0b5d4b" };

export default function RootLayout({ children }: LayoutProps<"/">): React.ReactElement {
  return (
    <html lang="es-GT" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        {children}
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
