import "@fontsource-variable/instrument-sans";
import "@fontsource/bowlby-one/latin-400.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { ServiceWorker } from "@/components/service-worker";

export const metadata: Metadata = {
  title: "Borracheiros App",
  description: "O app da viagem dos Borracheiros.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Borracheiros", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icones/favicon-48.png", sizes: "48x48", type: "image/png" }],
    apple: [{ url: "/icones/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#ffc700",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
